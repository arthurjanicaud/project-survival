"""Finite relay of the isolated research campaign; queued runners suppress duplicates."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import httpx


def active(state, at=None):
    now = at or datetime.now(timezone.utc)
    c = state.get('campaign')
    if not c or state.get('experiment', {}).get('mode') != 'RESEARCH':
        return False
    end = datetime.fromisoformat(c['campaign']['end_at'].replace('Z', '+00:00'))
    pending = sum(p.get('pending_settlements', 0) for p in state.get('portfolios', []))
    # An unfinalized campaign needs one closing run even if the last published
    # snapshot was just before end_at and no financial position is still open.
    needs_closure = state['experiment'].get('status') == 'RUNNING'
    return now < end or needs_closure or pending > 0 and (now-end).total_seconds() < 7*86400


def main():
    state = json.loads(Path('data/phase6/state.json').read_text())
    if not active(state):
        print(json.dumps({'relay': 'campaign_closed', 'official_start': False})); return
    base = 'https://api.github.com/repos/'+os.environ['GITHUB_REPOSITORY']
    headers = {'Authorization': 'Bearer '+os.environ['GH_TOKEN'], 'Accept': 'application/vnd.github+json'}
    with httpx.Client(timeout=30, headers=headers) as client:
        runs = client.get(base+'/actions/workflows/phase6-campaign.yml/runs', params={'per_page': 30})
        runs.raise_for_status()
        other = [r for r in runs.json()['workflow_runs'] if str(r['id']) != os.environ['GITHUB_RUN_ID'] and r['status'] in ('queued', 'in_progress', 'waiting', 'pending', 'requested')]
        if other:
            print(json.dumps({'relay': 'another_runner_already_pending'})); return
        response = client.post(base+'/actions/workflows/phase6-campaign.yml/dispatches', json={'ref': 'main', 'inputs': {'prepare': False}})
        response.raise_for_status()
    print(json.dumps({'relay': 'next_research_runner_dispatched', 'official_start': False}))


if __name__ == '__main__':
    main()
