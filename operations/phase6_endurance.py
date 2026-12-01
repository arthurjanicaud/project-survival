"""Real-clock, unfunded research endurance. Not an official START or full financial/LLM load proof."""
import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import time
from operations.phase6_audit import ROOT


def now(): return datetime.now(timezone.utc)
def iso(at): return at.isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def command(path, experiment, name, output):
    return subprocess.run(['node', '--import', 'tsx', 'src/phase6/cli.ts', '--command', name, '--db', str(path), '--experiment', experiment, '--output', str(output)], cwd=ROOT/'council', timeout=300, capture_output=True, text=True)


def report(path, campaign):
    with sqlite3.connect(path) as db:
        rows = {r[0]: r for r in db.execute('SELECT expected_at,status,completed_at,cause FROM p6_cycles')}
    start = datetime.fromisoformat(campaign['first_slot'].replace('Z', '+00:00')); end = datetime.fromisoformat(campaign['end_at'].replace('Z', '+00:00'))
    due = []; at = start
    while at < end and at+timedelta(minutes=10) <= now():
        row = rows.get(iso(at)); timely = bool(row and row[1] == 'COMPLETE' and row[2] and datetime.fromisoformat(row[2].replace('Z', '+00:00')) <= at+timedelta(minutes=10))
        due.append({'expected_at': iso(at), 'status': row[1] if row else 'MISSED', 'complete_within_slot': timely, 'cause': row[3] if row else 'No recorded runner'})
        at += timedelta(minutes=10)
    complete = sum(r['complete_within_slot'] for r in due)
    return {'campaign': campaign, 'as_of': iso(now()), 'finished': now() >= end, 'elapsed_hours': (now()-start).total_seconds()/3600,
            'expected_elapsed_slots': len(due), 'complete_within_slot': complete, 'availability': complete/len(due) if due else None,
            'source_research_target_met': now() >= end and bool(due) and complete/len(due) >= .99,
            'full_representative_endurance_passed': False, 'main_authorized': False,
            'scope': 'Unfunded public-data collector and persistence only. Does not certify LLM or financial workload.', 'slots': due}


def main():
    p = argparse.ArgumentParser(); p.add_argument('--db', type=Path, required=True); p.add_argument('--experiment', default='survival-006-endurance')
    p.add_argument('--hours', type=int, choices=[48, 72], default=48); p.add_argument('--create', action='store_true'); p.add_argument('--once', action='store_true'); p.add_argument('--report-only', action='store_true'); p.add_argument('--output', type=Path, required=True)
    args = p.parse_args(); path = args.db.resolve(); output = args.output.resolve(); output.mkdir(parents=True, exist_ok=True)
    if args.create:
        if path.exists(): raise ValueError('NEW_ENDURANCE_DATABASE_REQUIRED')
        result = command(path, args.experiment, 'initialize', output/'state.json')
        if result.returncode: raise RuntimeError(result.stderr[:300])
        first = datetime.fromtimestamp((int(now().timestamp())//600+1)*600, timezone.utc)
        campaign = {'id': args.experiment, 'created_at': iso(now()), 'first_slot': iso(first), 'end_at': iso(first+timedelta(hours=args.hours)), 'hours': args.hours}
        with sqlite3.connect(path) as db: db.execute('INSERT INTO p6_meta VALUES(?,?)', ('endurance', json.dumps(campaign)))
    with sqlite3.connect(path) as db:
        row = db.execute("SELECT payload FROM p6_meta WHERE key='endurance'").fetchone()
        if not row: raise ValueError('NO_ENDURANCE_CAMPAIGN')
        campaign = json.loads(row[0])
    while True:
        at = now(); first = datetime.fromisoformat(campaign['first_slot'].replace('Z', '+00:00')); end = datetime.fromisoformat(campaign['end_at'].replace('Z', '+00:00'))
        if not args.report_only and first <= at < end:
            result = command(path, args.experiment, 'collect', output/'state.json')
            print(json.dumps({'at': iso(at), 'cycle_exit': result.returncode, 'official_start': False}), flush=True)
        value = report(path, campaign); (output/'endurance.json').write_text(json.dumps(value, indent=2), encoding='utf-8')
        if args.once or args.report_only or now() >= end: break
        # A finite real clock, not a virtual week or fabricated completion history.
        delay = min(30, max(1, 600-time.time()%600))
        time.sleep(delay)
    print(json.dumps({k: v for k, v in value.items() if k not in ('campaign', 'slots')}))


if __name__ == '__main__': main()
