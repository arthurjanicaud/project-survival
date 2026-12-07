"""One real-clock research slot. Never an official START or a certificate generator."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import time

from operations.phase6_audit import ROOT


def campaign(path):
    with sqlite3.connect(path) as db:
        row = db.execute("SELECT payload FROM p6_meta WHERE key='frozen:research:survival-006-research'").fetchone()
    return json.loads(row[0]) if row else None


def next_cycle_time(now, first, end):
    # The final wake-up must reach the deadline. Running a few seconds before
    # it and then stopping the relay used to strand RUNNING forever.
    return max(now, min(max(first, (int(now)//600+1)*600), end))


def main():
    p = argparse.ArgumentParser(); p.add_argument('--db', type=Path, required=True); p.add_argument('--prepare', action='store_true')
    args = p.parse_args(); path = args.db.resolve()

    def run(*extra):
        subprocess.run(['node', '--import', 'tsx', 'src/phase6/cli.ts', '--db', str(path), *extra], cwd=ROOT/'council', check=True, timeout=420)

    if args.prepare:
        config = json.loads((ROOT/'config/phase6-validation.json').read_text())
        config['code_hash'] = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
        target = path.parent/'campaign-configuration.json'; target.write_text(json.dumps(config))
        run('--command', 'prepare-validation', '--input', str(target))
    state = campaign(path)
    if not state:
        raise RuntimeError('EXPLICIT_RESEARCH_PREPARATION_REQUIRED')
    end = datetime.fromisoformat(state['end_at'].replace('Z', '+00:00')).timestamp()
    first = datetime.fromisoformat(state['first_slot'].replace('Z', '+00:00')).timestamp()
    # Each new serialized runner waits for the next slot, not a random cron time.
    next_slot = next_cycle_time(time.time(), first, end)
    while time.time() < next_slot:
        time.sleep(min(20, max(0, next_slot-time.time())))
    # After the calendar closes, collection still follows pending official settlements.
    run('--command', 'collect', '--council', '--output', str(path.parent/'state.json'))
    run('--command', 'verify')
    print(json.dumps({'official_start': False, 'campaign_end_at': state['end_at'],
                      'code_hash': os.environ.get('GITHUB_SHA'), 'at': datetime.now(timezone.utc).isoformat()}))


if __name__ == '__main__':
    main()
