"""Chronological cohorts, paired scores and event-cluster uncertainty."""
import math
import random
from collections import defaultdict
from statistics import mean
from .models import instant


def metrics(rows, field='p_model'):
    if not rows: return {'n': 0, 'events': 0, 'brier': None, 'log_loss': None, 'bias': None, 'bins': []}
    for r in rows:
        if not math.isfinite(r[field]) or not 0 <= r[field] <= 1 or r['outcome'] not in (0, 1): raise ValueError('INVALID_FORECAST')
    loss = lambda r: -r['outcome']*math.log(max(1e-12, r[field]))-(1-r['outcome'])*math.log(max(1e-12, 1-r[field]))
    bins = []
    for i in range(10):
        group = [r for r in rows if min(9, int(r[field]*10)) == i]
        bins.append({'from': i/10, 'to': (i+1)/10, 'n': len(group), 'predicted': mean(r[field] for r in group) if group else None, 'observed': mean(r['outcome'] for r in group) if group else None})
    return {'n': len(rows), 'events': len({r['event_id'] for r in rows}), 'brier': mean((r[field]-r['outcome'])**2 for r in rows), 'log_loss': mean(loss(r) for r in rows), 'bias': mean(r[field]-r['outcome'] for r in rows), 'bins': bins}


def paired(rows, *, seed=6, samples=2000):
    if samples < 100: raise ValueError('INSUFFICIENT_BOOTSTRAP_DRAWS')
    groups = defaultdict(list); seen = set()
    for r in rows:
        key = (r['event_id'], r['at'], r.get('horizon'), r.get('market_id', r['event_id']))
        if key in seen: raise ValueError('DUPLICATE_PAIRED_OBSERVATION')
        seen.add(key)
        if instant(r['at']) >= instant(r['resolved_at']): raise ValueError('FORECAST_AFTER_RESOLUTION')
        groups[r['event_id']].append(r)
    quant, market = metrics(rows), metrics(rows, 'p_market')
    differences = [mean((r['p_market']-r['outcome'])**2-(r['p_model']-r['outcome'])**2 for r in group) for group in groups.values()]
    if len(differences) < 2: return {'model': quant, 'market': market, 'improvement': None, 'approved': False}
    rng = random.Random(seed); draws = sorted(mean(rng.choices(differences, k=len(differences))) for _ in range(samples))
    return {'model': quant, 'market': market, 'improvement': {'mean': mean(differences), 'lower95': draws[int(samples*.025)], 'upper95': draws[min(samples-1, int(samples*.975))], 'method': 'event-cluster bootstrap', 'seed': seed, 'draws': samples}, 'approved': False}


def split(rows, train_end, validation_end, test_end):
    boundaries = list(map(instant, [train_end, validation_end, test_end]))
    if not boundaries[0] < boundaries[1] < boundaries[2]: raise ValueError('NON_CHRONOLOGICAL_SPLIT')
    result = {'TRAIN': [], 'VALIDATION': [], 'TEST': [], 'EXCLUDED': []}; owners = {}
    for r in sorted(rows, key=lambda x: instant(x['at'])):
        at, available = instant(r['at']), instant(r['label_available_at'])
        partition = 'TRAIN' if at < boundaries[0] and available < boundaries[0] else 'VALIDATION' if boundaries[0] <= at < boundaries[1] and available < boundaries[1] else 'TEST' if boundaries[1] <= at < boundaries[2] and available < boundaries[2] else 'EXCLUDED'
        if instant(r['resolved_at']) <= at or available < instant(r['resolved_at']): raise ValueError('INVALID_LABEL_TIMING')
        owner = owners.get(r['event_id'])
        if partition != 'EXCLUDED' and owner and owner != partition: partition = 'EXCLUDED'
        if partition != 'EXCLUDED': owners[r['event_id']] = partition
        result[partition].append(r)
    return result


def walk_forward(rows, windows):
    for train_end, validation_end, test_end in windows:
        yield {'cutoffs': [train_end, validation_end, test_end], 'partitions': split(rows, train_end, validation_end, test_end)}


def fit_market_weight(validation_rows, cutoff=None):
    """Closed-form Brier residual coefficient fitted only on supplied VALIDATION rows."""
    if any(r.get('partition') != 'VALIDATION' for r in validation_rows): raise ValueError('VALIDATION_ONLY')
    if len({r['event_id'] for r in validation_rows}) < 30: return {'weight': 0., 'reason': 'INSUFFICIENT_VALIDATION_EVENTS'}
    if cutoff is None or any(instant(r['label_available_at']) >= instant(cutoff) for r in validation_rows): raise ValueError('VALIDATION_LABEL_LEAKAGE')
    events = defaultdict(list)
    for r in validation_rows: events[r['event_id']].append(r)
    numerator = sum(mean((r['p_model']-r['p_market'])*(r['outcome']-r['p_market']) for r in group) for group in events.values())
    denominator = sum(mean((r['p_model']-r['p_market'])**2 for r in group) for group in events.values())
    return {'weight': max(0., min(1., numerator/denominator)) if denominator else 0., 'reason': 'Fitted Brier coefficient, not test approval'}


def fit_hybrid_weights(rows, cutoff, steps=500, rate=.1):
    """Simplex-constrained Brier fit of market, quant and LLM; equal weight per event."""
    if any(r.get('partition') != 'VALIDATION' or instant(r['label_available_at']) >= instant(cutoff) for r in rows): raise ValueError('VALIDATION_LABEL_LEAKAGE')
    if len({r['event_id'] for r in rows}) < 30: return {'status': 'INSUFFICIENT', 'weights': None}
    fields = ('p_market', 'p_model', 'p_llm'); events = defaultdict(list)
    for r in rows:
        if any(not isinstance(r.get(f), (int, float)) or not math.isfinite(r[f]) or not 0 <= r[f] <= 1 for f in fields) or r['outcome'] not in (0, 1): raise ValueError('INVALID_HYBRID_ROW')
        events[r['event_id']].append(r)
    weights = [1., 0., 0.]
    for _ in range(steps):
        gradient = [mean(mean(2*(sum(weights[j]*r[f] for j, f in enumerate(fields))-r['outcome'])*r[field] for r in group) for group in events.values()) for field in fields]
        raw = [w-rate*g for w, g in zip(weights, gradient)]; ordered = sorted(raw, reverse=True)
        rho = max(i for i in range(1, 4) if ordered[i-1]-(sum(ordered[:i])-1)/i > 0)
        theta = (sum(ordered[:rho])-1)/rho; weights = [max(0., v-theta) for v in raw]
    return {'status': 'FITTED_NOT_VALIDATED', 'weights': weights, 'fields': fields, 'events': len(events), 'cutoff': cutoff}
