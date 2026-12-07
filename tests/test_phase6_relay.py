from datetime import datetime, timezone
from operations.phase6_relay import active
from operations.phase6_cloud_cycle import next_cycle_time


def test_research_relay_is_finite_and_never_activates_a_missing_or_official_fund():
    state = {'experiment': {'mode': 'RESEARCH'}, 'campaign': {'campaign': {'end_at': '2026-12-04T10:00:00Z'}}, 'portfolios': []}
    at = lambda day: datetime(2026, 12, day, 12, tzinfo=timezone.utc)
    assert active(state, at(3))
    assert not active(state, at(4))
    assert not active({}, at(3))
    assert not active({**state, 'experiment': {'mode': 'LIVE'}}, at(3))
    state['portfolios'] = [{'pending_settlements': 1}]
    assert active(state, at(5))
    assert not active(state, at(12))


def test_stale_running_snapshot_still_requires_a_closing_run_after_end():
    state = {'experiment': {'mode': 'RESEARCH', 'status': 'RUNNING'}, 'campaign': {'campaign': {'end_at': '2026-12-04T10:00:00Z'}}, 'portfolios': []}
    after_end = datetime(2026, 12, 7, 12, tzinfo=timezone.utc)
    assert active(state, after_end)
    state['experiment']['status'] = 'FINISHED'
    assert not active(state, after_end)


def test_last_runner_waits_until_actual_deadline_instead_of_exiting_seconds_early():
    first, end = 0, 48*3600
    assert next_cycle_time(end-5, first, end) == end
    assert next_cycle_time(end-600, first, end) == end
    assert next_cycle_time(end+300, first, end) == end+300
    assert next_cycle_time(10, first, end) == 600
