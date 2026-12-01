"""Auditable candidate models using only facts observed before the cutoff."""
from collections import defaultdict
from datetime import datetime
import math


def instant(value):
    result = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if result.tzinfo is None:
        raise ValueError('UTC_OFFSET_REQUIRED')
    return result


def eligible(rows, cutoff):
    at = instant(cutoff)
    found = {}
    for row in rows:
        if instant(row['available_at']) > at:
            continue
        if instant(row['event_at']) > instant(row['available_at']):
            raise ValueError('RESULT_BEFORE_EVENT')
        key = row['event_id']
        if key in found and found[key] != row:
            raise ValueError('CONTRADICTORY_EVENT')
        found[key] = row
    return sorted(found.values(), key=lambda r: (instant(r['event_at']), r['event_id']))


def unavailable(reason):
    return {'probability': None, 'status': 'INSUFFICIENT', 'reason': reason, 'registry_status': 'RESEARCH'}


def elo(rows, entity_a, entity_b, cutoff, *, domain, competition, surface=None, roster=None,
        minimum_matches=10, k=24.0, home_advantage=0.0):
    if entity_a == entity_b:
        raise ValueError('ENTITY_MISMATCH')
    ratings = defaultdict(lambda: 1500.0); counts = defaultdict(int); used = []
    for r in eligible(rows, cutoff):
        if r['domain'] != domain or r['competition'] != competition:
            continue
        if surface is not None and r.get('surface') != surface:
            continue
        if roster is not None and (r.get('roster_a') != roster.get(r['a']) or r.get('roster_b') != roster.get(r['b'])):
            continue
        if r['a'] == r['b'] or r['outcome_a'] not in (0, .5, 1):
            raise ValueError('INVALID_RESULT')
        expected = 1/(1+10**((ratings[r['b']]-ratings[r['a']])/400))
        delta = k*(r['outcome_a']-expected)
        ratings[r['a']] += delta; ratings[r['b']] -= delta
        counts[r['a']] += 1; counts[r['b']] += 1; used.append(r['event_id'])
    if min(counts[entity_a], counts[entity_b]) < minimum_matches:
        return unavailable('INSUFFICIENT_COMPARABLE_HISTORY')
    p = 1/(1+10**((ratings[entity_b]-ratings[entity_a]-home_advantage)/400))
    return {'probability': p, 'status': 'PARTIAL', 'registry_status': 'RESEARCH',
            'method': 'elo-candidate-v1', 'events': used, 'counts': dict(counts),
            'parameters': {'k': k, 'home_advantage': home_advantage},
            'limitations': ['Candidate parameters, not held-out validation.', 'No unsupported injury or lineup adjustment.']}


def tennis(rows, a, b, cutoff, competition, surface):
    if not surface or competition not in ('ATP', 'WTA', 'Challenger', 'ITF'):
        return unavailable('CIRCUIT_OR_SURFACE_UNKNOWN')
    # Walkovers do not count as played sporting wins.
    return elo([r for r in rows if r.get('finish') == 'PLAYED'], a, b, cutoff,
               domain='tennis', competition=competition, surface=surface)


def basketball(rows, a, b, cutoff, competition):
    return elo(rows, a, b, cutoff, domain='basketball', competition=competition)


def football(rows, home, away, cutoff, competition, *, minimum_matches=10, shrink=5.0):
    history = [r for r in eligible(rows, cutoff) if r['domain'] == 'football' and r['competition'] == competition and r.get('scope') == '90_MINUTES']
    if home == away: raise ValueError('ENTITY_MISMATCH')
    per = defaultdict(list)
    for r in history:
        if any(not isinstance(r[k], int) or isinstance(r[k], bool) or r[k] < 0 for k in ('home_goals', 'away_goals')):
            raise ValueError('INVALID_SCORE')
        per[r['home']].append((r['home_goals'], r['away_goals']))
        per[r['away']].append((r['away_goals'], r['home_goals']))
    if min(len(per[home]), len(per[away])) < minimum_matches:
        return unavailable('INSUFFICIENT_LEAGUE_HISTORY')
    avg = sum(r['home_goals']+r['away_goals'] for r in history)/(2*len(history))
    if avg <= 0: return unavailable('NO_IDENTIFIABLE_GOAL_RATE')
    def mean(team, index): return (sum(x[index] for x in per[team])+shrink*avg)/(len(per[team])+shrink)
    lh = mean(home, 0)*mean(away, 1)/avg; la = mean(away, 0)*mean(home, 1)/avg
    if max(lh, la) > 10: return unavailable('GOAL_RATE_OUT_OF_DOMAIN')
    def pmf(rate):
        values = [math.exp(-rate)]
        for i in range(1, 81): values.append(values[-1]*rate/i)
        return values
    hp, ap = pmf(lh), pmf(la); masses = [0., 0., 0.]
    for h, ph in enumerate(hp):
        for a, pa in enumerate(ap): masses[0 if h > a else 1 if h == a else 2] += ph*pa
    total = sum(masses)
    if 1-total > 1e-10: return unavailable('SCORE_TAIL_NOT_COVERED')
    return {'probabilities': dict(zip(['HOME', 'DRAW', 'AWAY'], [p/total for p in masses])),
            'status': 'PARTIAL', 'registry_status': 'RESEARCH', 'method': 'poisson-candidate-v1',
            'rates': [lh, la], 'events': [r['event_id'] for r in history],
            'limitations': ['No xG, roster or home effect inferred without data; candidate is not Dixon-Coles.']}


def weather(rows, cutoff, *, station, model, lead_bucket, forecast_c, bins, observed_max_c=None):
    # Bins must partition the real line; all endpoints are [lower, upper).
    if not bins or bins[0][0] is not None or bins[-1][1] is not None:
        raise ValueError('INCOMPLETE_BINS')
    for i, (lower, upper) in enumerate(bins):
        if lower is not None and upper is not None and lower >= upper: raise ValueError('INVALID_BIN')
        if i and lower != bins[i-1][1]: raise ValueError('OVERLAPPING_OR_GAPPED_BINS')
    residuals = []; seen = set(); at = instant(cutoff)
    for r in rows:
        if r['station'] != station or r['model'] != model or r['lead_bucket'] != lead_bucket: continue
        if instant(r['available_at']) > at: continue
        if instant(r['forecast_issued_at']) >= instant(r['day_start_at']): raise ValueError('NOT_AN_ARCHIVED_FORECAST')
        if instant(r['observed_at']) < instant(r['day_end_at']): raise ValueError('INCOMPLETE_STATION_DAY')
        if instant(r['observed_at']) > instant(r['available_at']): raise ValueError('OBSERVATION_NOT_AVAILABLE')
        key = r['day_start_at']
        if key in seen: raise ValueError('DUPLICATE_STATION_DAY')
        seen.add(key); residuals.append(r['observed_max_c']-r['forecast_max_c'])
    if len(residuals) < 30: return unavailable('INSUFFICIENT_DISTINCT_STATION_DAYS')
    simulated = [forecast_c+r for r in residuals]
    if observed_max_c is not None: simulated = [x for x in simulated if x >= observed_max_c]
    if not simulated: return unavailable('OBSERVATION_OUTSIDE_RESIDUAL_SUPPORT')
    counts = [sum((lo is None or x >= lo) and (hi is None or x < hi) for x in simulated) for lo, hi in bins]
    total = sum(counts)
    return {'probabilities': [n/total for n in counts], 'status': 'PARTIAL', 'registry_status': 'RESEARCH',
            'method': 'station-residual-candidate-v1', 'events': sorted(seen),
            'limitations': ['Empirical distribution; station observation and rule matching must be independently qualified.']}


def esport(rows, a, b, cutoff, competition, *, rosters, best_of, scope, game_version=None):
    if best_of not in (1, 3, 5) or scope != 'SERIES': return unavailable('UNSUPPORTED_ESPORT_SCOPE')
    if not rosters.get(a) or not rosters.get(b): return unavailable('ROSTER_UNKNOWN')
    if not game_version: return unavailable('GAME_VERSION_UNKNOWN')
    result = elo([r for r in rows if r.get('best_of') == best_of and r.get('scope') == scope and r.get('game_version') == game_version], a, b, cutoff, domain='esport', competition=competition, roster=rosters)
    # History must already be series outcomes with the same format, not a map probability.
    if result['probability'] is not None: result['limitations'].append('Series Elo; no unverified map-independence assumption.')
    return result
