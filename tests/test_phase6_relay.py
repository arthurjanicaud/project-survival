from datetime import datetime, timezone
from operations.phase6_relay import active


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
