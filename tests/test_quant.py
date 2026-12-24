from datetime import datetime, timedelta, timezone
import math
import pytest
from quant import models
from quant.validation import metrics, paired, split, fit_market_weight
from quant.calibration import fit_logistic, predict
from quant.replay import replay

def history(domain='basketball', competition='NBA'):
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    return [{'event_id': str(i), 'event_at': (start+timedelta(days=i)).isoformat(),
             'available_at': (start+timedelta(days=i, hours=2)).isoformat(), 'domain': domain,
             'competition': competition, 'a': 'a', 'b': 'b', 'outcome_a': i % 2, 'surface': 'hard',
             'finish': 'PLAYED', 'home': 'a', 'away': 'b', 'home_goals': 2, 'away_goals': 1,
             'scope': '90_MINUTES'} for i in range(40)]

def test_elo_reproducibility_and_no_missing_data_coin_flip():
    rows = history(); result = models.basketball(rows, 'a', 'b', '2026-03-01T00:00:00Z', 'NBA')
    assert 0 < result['probability'] < 1 and result['registry_status'] == 'RESEARCH'
    assert result == models.basketball(rows, 'a', 'b', '2026-03-01T00:00:00Z', 'NBA')
    assert models.basketball(rows, 'unknown', 'b', '2026-03-01T00:00:00Z', 'NBA')['probability'] is None
    assert models.basketball(rows, 'a', 'b', '2025-01-01T00:00:00Z', 'NBA')['probability'] is None

def test_tennis_needs_comparable_circuit_surface_and_played_results():
    rows = history('tennis', 'ITF')
    assert models.tennis(rows, 'a', 'b', '2026-03-01T00:00:00Z', 'ATP', 'hard')['probability'] is None
    assert models.tennis(rows, 'a', 'b', '2026-03-01T00:00:00Z', 'ITF', 'clay')['probability'] is None
    assert models.tennis([{**r, 'finish': 'WALKOVER'} for r in rows], 'a', 'b', '2026-03-01T00:00:00Z', 'ITF', 'hard')['probability'] is None

def test_football_distribution_is_normalized_and_90_minutes_only():
    r = models.football(history('football', 'league'), 'a', 'b', '2026-03-01T00:00:00Z', 'league')
    assert abs(sum(r['probabilities'].values())-1) < 1e-12
    assert r['probabilities']['HOME'] > r['probabilities']['AWAY']
    assert models.football([{**x, 'scope': 'QUALIFICATION'} for x in history('football', 'league')], 'a', 'b', '2026-03-01T00:00:00Z', 'league')['probability'] is None

def test_weather_station_distribution_and_impossible_outcome():
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    rows = [{'station': 'EGLC', 'model': 'gfs', 'lead_bucket': 1,
             'forecast_issued_at': (start+timedelta(days=i-1)).isoformat(),
             'day_start_at': (start+timedelta(days=i)).isoformat(), 'day_end_at': (start+timedelta(days=i+1)).isoformat(),
             'observed_at': (start+timedelta(days=i+1, hours=1)).isoformat(),
             'available_at': (start+timedelta(days=i+1, hours=2)).isoformat(),
             'forecast_max_c': 10, 'observed_max_c': 9+i % 3} for i in range(40)]
    args = dict(station='EGLC', model='gfs', lead_bucket=1, forecast_c=10, bins=[(None, 9.5), (9.5, 10.5), (10.5, None)])
    r = models.weather(rows, '2026-03-01T00:00:00Z', **args, observed_max_c=10.6)
    assert r['probabilities'] == [0, 0, 1]
    assert models.weather(rows[:5], '2026-03-01T00:00:00Z', **args)['probability'] is None
    assert models.weather(rows, '2026-03-01T00:00:00Z', **{**args, 'station': 'OTHER'})['probability'] is None

def test_esport_does_not_borrow_other_rosters_or_map_outcomes():
    rows = [{**r, 'scope': 'SERIES', 'best_of': 3, 'roster_a': 'ra', 'roster_b': 'rb', 'game_version': 'fixture-patch'} for r in history('esport', 'dota')]
    args = dict(rosters={'a': 'ra', 'b': 'rb'}, best_of=3, scope='SERIES', game_version='fixture-patch')
    assert models.esport(rows, 'a', 'b', '2026-03-01T00:00:00Z', 'dota', **args)['probability'] is not None
    assert models.esport(rows, 'a', 'b', '2026-03-01T00:00:00Z', 'dota', **{**args, 'scope': 'MAP'})['probability'] is None
    assert models.esport(rows, 'a', 'b', '2026-03-01T00:00:00Z', 'dota', **{**args, 'rosters': {'a': 'new', 'b': 'rb'}})['probability'] is None
    assert models.esport(rows, 'a', 'b', '2026-03-01T00:00:00Z', 'dota', **{**args, 'game_version': 'other-patch'})['probability'] is None

def test_event_bootstrap_and_temporal_partitions_do_not_inflate_evidence():
    rows = [{'event_id': str(i//2), 'market_id': str(i), 'at': '2026-01-01T00:00:00Z', 'resolved_at': '2026-01-02T00:00:00Z', 'p_model': .2, 'p_market': .5, 'outcome': 0} for i in range(40)]
    r = paired(rows, samples=200, seed=1)
    assert r['model']['events'] == 20 and r['approved'] is False
    assert math.isfinite(r['model']['log_loss'])
    with pytest.raises(ValueError, match='DUPLICATE'): paired(rows+rows, samples=200)
    source = [{**rows[0], 'label_available_at': '2026-01-02T01:00:00Z'}, {**rows[0], 'at': '2026-02-02T00:00:00Z', 'resolved_at': '2026-02-03T00:00:00Z', 'label_available_at': '2026-02-03T01:00:00Z'}]
    parts = split(source, '2026-02-01T00:00:00Z', '2026-03-01T00:00:00Z', '2026-04-01T00:00:00Z')
    assert len(parts['TRAIN']) == 1 and not parts['VALIDATION'] and len(parts['EXCLUDED']) == 1

def test_calibration_and_weight_never_consume_test_labels():
    row = {'event_id': 'e', 'partition': 'TEST', 'p_model': .5, 'p_market': .5, 'outcome': 1, 'label_available_at': '2026-01-01T00:00:00Z'}
    with pytest.raises(ValueError, match='LEAKAGE'): fit_logistic([row], '2026-03-01T00:00:00Z')
    with pytest.raises(ValueError, match='VALIDATION_ONLY'): fit_market_weight([row])
    assert predict({'kind': 'identity'}, .2) == .2
    assert fit_market_weight([{**row, 'partition': 'VALIDATION'}])['weight'] == 0

def test_replay_never_sees_future_resolution_and_never_fabricates_missing_book():
    def event(id, kind, hour, **extra): return {'id': id, 'kind': kind, 'market_id': 'm', 'published_at': f'2026-01-01T{hour:02}:00:00Z', 'available_at': f'2026-01-01T{hour:02}:00:00Z', **extra}
    events = [event('d0', 'DECISION', 8), event('b', 'BOOK', 9), event('d1', 'DECISION', 10), event('r', 'RESOLUTION', 12), event('d2', 'DECISION', 13)]
    calls = []
    def decide(view): calls.append(view); assert not view['known_outcomes']; return 'observation'
    result = replay(events, decide)
    assert [r['code'] for r in result] == ['NO_ARCHIVED_BOOK', 'RECONSTRUCTED_INPUTS', 'MARKET_ALREADY_DECIDED']
    assert len(calls) == 1


def test_offline_experiment_keeps_test_cohort_held_out_and_never_approves_main():
    from quant.experiment import evaluate
    rows = []
    for group, month in enumerate((1, 4, 7)):
        start = datetime(2026, month, 1, tzinfo=timezone.utc)
        for i in range(40):
            at = start+timedelta(days=i)
            rows.append({'event_id': f'{group}:{i}', 'market_id': f'm:{group}:{i}', 'at': at.isoformat(),
                         'resolved_at': (at+timedelta(hours=3)).isoformat(), 'label_available_at': (at+timedelta(hours=4)).isoformat(),
                         'p_model': .65, 'p_market': .55, 'p_llm': .6, 'outcome': int(i % 4 != 0)})
    result = evaluate({'historical_development_archives': False, 'rows': rows}, '2026-03-01T00:00:00Z', '2026-06-01T00:00:00Z', '2026-09-01T00:00:00Z')
    assert result['partition_counts'] == {'TRAIN': 40, 'VALIDATION': 40, 'TEST': 40, 'EXCLUDED': 0}
    assert result['main_authorized'] is False and result['execution_net_return'] is None
    assert result['comparisons']['quant_raw']['model']['events'] == 40
    assert abs(sum(result['hybrid']['weights'])-1) < 1e-10
    with pytest.raises(ValueError, match='NOT_INDEPENDENT_TEST'):
        evaluate({'historical_development_archives': True, 'rows': rows}, '2026-03-01T00:00:00Z', '2026-06-01T00:00:00Z', '2026-09-01T00:00:00Z')


def test_validation_weights_reject_labels_available_after_the_cutoff():
    from quant.validation import fit_hybrid_weights
    rows = [{'event_id': str(i), 'partition': 'VALIDATION', 'p_model': .6, 'p_market': .5, 'p_llm': .55, 'outcome': 1, 'label_available_at': '2027-01-01T00:00:00Z'} for i in range(40)]
    with pytest.raises(ValueError, match='LEAKAGE'): fit_market_weight(rows, '2026-12-01T00:00:00Z')
    with pytest.raises(ValueError, match='LEAKAGE'): fit_hybrid_weights(rows, '2026-12-01T00:00:00Z')
def test_historical_replay_waits_for_past_results_and_counts_each_game_once():
    from datetime import datetime, timedelta, timezone
    from quant.historical import evaluate_archive

    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    rows = [dict(event_id=str(i), event_at=(start + timedelta(days=i)).isoformat(),
                 domain='basketball', competition='league', a='home', b='away', outcome_a=i % 2)
            for i in range(13)]
    scores = evaluate_archive(list(reversed(rows)))['leagues'][0]['scores']
    # Exact-boundary results are excluded, so only two games have ten earlier results at 24h.
    assert [score['coverage'] for score in scores] == [2, 1, 0]
    assert scores[-1]['comparison']['model']['brier'] is None
