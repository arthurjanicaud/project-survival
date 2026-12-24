"""JSON-in/JSON-out bridge; no credentials and no order-execution integration."""
import json
import sys
from . import models


def compute(request):
    if request.get('task') == 'historical_sport_results':
        from .historical import evaluate_archive
        return evaluate_archive(request['rows'])
    if request.get('task') == 'paired_scores':
        from .validation import paired
        return paired(request['rows'])
    if request.get('task') == 'validation':
        from .experiment import evaluate
        return evaluate(request['dataset'], request['train_end'], request['validation_end'], request['test_end'])
    domain = request['domain']; rows = request['history']; cutoff = request['cutoff']; args = request['parameters']
    functions = {'basketball': models.basketball, 'tennis': models.tennis, 'football': models.football,
                 'weather': models.weather, 'esport': models.esport}
    if domain not in functions: raise ValueError('UNKNOWN_DOMAIN')
    return functions[domain](rows, cutoff=cutoff, **args)


def main():
    try:
        request = json.load(sys.stdin)
        print(json.dumps({'ok': True, 'result': compute(request)}, allow_nan=False))
    except (ValueError, KeyError, TypeError) as error:
        print(json.dumps({'ok': False, 'code': str(error)})); raise SystemExit(2)


if __name__ == '__main__': main()
