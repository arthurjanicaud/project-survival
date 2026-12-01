"""Offline chronological evaluation; the output never grants live trading permission."""
import argparse
import hashlib
import json
from pathlib import Path
from .calibration import fit_logistic, predict
from .validation import split, metrics, paired, fit_hybrid_weights


def evaluate(dataset, train_end, validation_end, test_end):
    if dataset.get('historical_development_archives') is not False:
        raise ValueError('DEVELOPMENT_ARCHIVES_ARE_NOT_INDEPENDENT_TEST')
    partitions = split(dataset['rows'], train_end, validation_end, test_end)
    training = [{**r, 'partition': 'TRAIN'} for r in partitions['TRAIN']]
    calibration = fit_logistic(training, train_end)
    validation = [{**r, 'partition': 'VALIDATION'} for r in partitions['VALIDATION']]
    calibrated_validation = [{**r, 'p_model': predict(calibration, r['p_model'])} for r in validation]
    use_calibration = bool(validation) and metrics(calibrated_validation)['brier'] < metrics(validation)['brier']
    complete_hybrid = [r for r in validation if r.get('p_llm') is not None]
    hybrid = fit_hybrid_weights(complete_hybrid, validation_end)
    test = partitions['TEST']; calibrated = [{**r, 'p_model': predict(calibration, r['p_model']) if use_calibration else r['p_model']} for r in test]
    comparisons = {'quant_raw': paired(test), 'quant_selected_calibration': paired(calibrated)}
    common = [r for r in test if r.get('p_llm') is not None]
    if common:
        comparisons['llm_same_cohort'] = paired([{**r, 'p_model': r['p_llm']} for r in common])
        comparisons['quant_same_cohort'] = paired(common)
    if hybrid['weights'] is not None and common:
        comparisons['hybrid_same_cohort'] = paired([{**r, 'p_model': sum(w*r[f] for w, f in zip(hybrid['weights'], hybrid['fields']))} for r in common])
    return {'status': 'EVALUATED_NOT_APPROVED', 'partition_counts': {k: len(v) for k, v in partitions.items()},
            'distinct_events': {k: len({r['event_id'] for r in v}) for k, v in partitions.items()},
            'calibration': calibration, 'calibration_selected_on_validation': use_calibration, 'hybrid': hybrid,
            'comparisons': comparisons, 'main_authorized': False,
            'execution_net_return': None, 'execution_limit': 'This scoring report does not reconstruct missing order books or causal council ablations.'}


def main():
    p = argparse.ArgumentParser(); p.add_argument('--input', type=Path, required=True); p.add_argument('--output', type=Path, required=True)
    for field in ('train-end', 'validation-end', 'test-end'): p.add_argument('--'+field, required=True)
    args = p.parse_args(); raw = args.input.read_bytes(); result = evaluate(json.loads(raw), args.train_end, args.validation_end, args.test_end)
    result['dataset_sha256'] = hashlib.sha256(raw).hexdigest(); args.output.parent.mkdir(exist_ok=True, parents=True); args.output.write_text(json.dumps(result, indent=2, allow_nan=False), encoding='utf-8')
    print(json.dumps({'status': result['status'], 'partitions': result['partition_counts'], 'main_authorized': False}))


if __name__ == '__main__': main()
