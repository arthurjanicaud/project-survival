"""One durable official paper cycle, then a finite GitHub runner relay."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import time

ROOT = Path(__file__).resolve().parents[1]
EXPERIMENT = 'survival-006-live'


def active(state, at=None):
    e = state.get('experiment', {})
    if e.get('id') != EXPERIMENT or e.get('mode') != 'LIVE' or not e.get('started_at'):
        return False
    now = at or datetime.now(timezone.utc)
    end = datetime.fromisoformat(e['end_at'].replace('Z', '+00:00'))
    pending = sum(p.get('pending_settlements', 0) for p in state.get('portfolios', []))
    return e['status'] == 'RUNNING' or (e['status'] == 'CLOSING' and pending > 0 and (now-end).total_seconds() < 7*86400)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--db', type=Path)
    parser.add_argument('--immediate', action='store_true')
    parser.add_argument('--relay', action='store_true')
    args = parser.parse_args()
    if args.relay:
        import httpx
        state = json.loads((ROOT/'data/phase6-checkout/data/phase6/state.json').read_text(encoding='utf-8'))
        if not active(state):
            print(json.dumps({'relay': 'closed'})); return
        base = 'https://api.github.com/repos/'+os.environ['GITHUB_REPOSITORY']
        headers = {'Authorization': 'Bearer '+os.environ['GH_TOKEN'], 'Accept': 'application/vnd.github+json'}
        with httpx.Client(timeout=30, headers=headers) as client:
            runs = client.get(base+'/actions/workflows/phase6-live.yml/runs', params={'per_page': 30}); runs.raise_for_status()
            if any(str(r['id']) != os.environ['GITHUB_RUN_ID'] and r['status'] in ('queued','in_progress','waiting','pending','requested') for r in runs.json()['workflow_runs']):
                print(json.dumps({'relay': 'already_pending'})); return
            response = client.post(base+'/actions/workflows/phase6-live.yml/dispatches', json={'ref': 'main', 'inputs': {'start': False}})
            response.raise_for_status()
        print(json.dumps({'relay': 'next_live_runner_dispatched'})); return
    if not args.db:
        raise RuntimeError('DATABASE_REQUIRED')
    with sqlite3.connect(args.db) as db:
        row = db.execute('SELECT status,end_at FROM p6_experiments WHERE id=?', (EXPERIMENT,)).fetchone()
    if not row:
        raise RuntimeError('LIVE_EXPERIMENT_REQUIRED')
    end = datetime.fromisoformat(row[1].replace('Z', '+00:00')).timestamp()
    if not args.immediate:
        now = time.time()
        next_slot = min((int(now)//600+1)*600, end) if now < end else now+600
        while time.time() < next_slot:
            time.sleep(min(20, max(0,next_slot-time.time())))
    base = ['node','--import','tsx','src/phase6/cli.ts','--db',str(args.db.resolve()),'--experiment',EXPERIMENT]
    subprocess.run(base+['--command','collect','--council','--budget','../config/phase6-live-budget.json','--output','../data/phase6/state.json'], cwd=ROOT/'council', check=True, timeout=600)
    subprocess.run(base+['--command','verify'], cwd=ROOT/'council', check=True, timeout=60)


if __name__ == '__main__':
    main()
