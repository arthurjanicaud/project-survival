"""Small deterministic calibration candidates. No implicit training on future labels."""
import math
from .models import instant


def fit_logistic(rows, cutoff, steps=500, rate=.05, penalty=.01):
    if len({r['event_id'] for r in rows}) != len(rows): raise ValueError('DEPENDENT_TRAINING_ROWS')
    for r in rows:
        if r.get('partition') != 'TRAIN' or instant(r['label_available_at']) >= instant(cutoff): raise ValueError('TRAINING_LEAKAGE')
        if not 0 <= r['p_model'] <= 1 or r['outcome'] not in (0, 1): raise ValueError('INVALID_TRAINING_ROW')
    if len(rows) < 30: return {'status': 'INSUFFICIENT', 'kind': 'identity'}
    a, b = 1., 0.
    for _ in range(steps):
        da, db = 0., 0.
        for r in rows:
            p = min(1-1e-9, max(1e-9, r['p_model'])); x = math.log(p/(1-p)); z = max(-40, min(40, a*x+b)); error = 1/(1+math.exp(-z))-r['outcome']; da += error*x; db += error
        a = max(0., a-rate*(da/len(rows)+penalty*(a-1))); b -= rate*db/len(rows)
    return {'status': 'FITTED_NOT_VALIDATED', 'kind': 'logistic', 'a': a, 'b': b, 'cutoff': cutoff, 'events': [r['event_id'] for r in rows]}


def predict(model, probability):
    if not 0 <= probability <= 1: raise ValueError('INVALID_PROBABILITY')
    if model['kind'] == 'identity': return probability
    p = max(1e-9, min(1-1e-9, probability)); z = max(-40, min(40, model['a']*math.log(p/(1-p))+model['b']))
    return 1/(1+math.exp(-z))
