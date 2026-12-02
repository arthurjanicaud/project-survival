"""Real Node process terminations around financial writes, with independent SQLite reconciliation."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from decimal import Decimal as D
import json
from pathlib import Path
import sqlite3
import subprocess
from operations.phase6_audit import ROOT

POINTS = ('buy-position', 'buy-debit', 'buy-fill', 'buy-committed', 'settlement-credit', 'settlement-position', 'settlement-committed')


def scenario(index, directory):
    point = POINTS[index % len(POINTS)]; path = directory/f'crash-{index}.sqlite'
    if path.exists(): raise ValueError('NEW_CAMPAIGN_DIRECTORY_REQUIRED')
    result = subprocess.run(['node', '--import', 'tsx', 'src/phase6/fault-worker.ts', str(path), point, str(index)],
                            cwd=ROOT/'council', capture_output=True, timeout=30)
    if result.returncode == 0 or ('FAULT_INJECTION_POINT:'+point).encode() not in result.stderr:
        raise ValueError('FAULT_NOT_TRIGGERED_AT_REQUESTED_POINT')
    with sqlite3.connect(f'{path.as_uri()}?mode=ro', uri=True) as db:
        db.row_factory = sqlite3.Row
        if db.execute('PRAGMA integrity_check').fetchone()[0] != 'ok': raise ValueError('SQLITE_CORRUPTION')
        experiment = db.execute('SELECT mode FROM p6_experiments').fetchone()
        if not experiment or experiment[0] != 'FIXTURE': raise ValueError('FIXTURE_MODE_REQUIRED')
        positions = [dict(p) for p in db.execute('SELECT * FROM p6_positions')]
        if len(positions) != int(point not in ('buy-position', 'buy-debit', 'buy-fill')): raise ValueError('PARTIAL_BUY_COMMITTED')
        paid = db.execute("SELECT COUNT(*) FROM p6_ledger WHERE kind='SETTLEMENT'").fetchone()[0]
        if paid != int(point == 'settlement-committed'): raise ValueError('PARTIAL_SETTLEMENT_COMMITTED')
        for wallet in db.execute('SELECT id FROM p6_portfolios'):
            cash = sum((D(x[0]) for x in db.execute('SELECT amount FROM p6_ledger WHERE portfolio=?', (wallet[0],))), D(0))
            expected = D(1000)
            for p in positions:
                if p['portfolio'] != wallet[0]: continue
                expected -= D(p['cost'])
                if p['status'] == 'SETTLED': expected += D(json.loads(p['payload'])['payout'])
                fills = [json.loads(r[0]) for r in db.execute('SELECT payload FROM p6_fills WHERE position=?', (p['id'],))]
                if sum((D(f['quantity'])*D(f['price'])+D(f['fee']) for f in fills), D(0)) != D(p['cost']): raise ValueError('FILL_MISMATCH')
            if cash != expected or cash < 0: raise ValueError('CASH_MISMATCH')
        return {'index': index, 'point': point, 'process_exit': result.returncode, 'ok': True}


def main():
    p = argparse.ArgumentParser(); p.add_argument('--cases', type=int, default=500); p.add_argument('--output', type=Path); args = p.parse_args()
    if not 7 <= args.cases <= 5000: raise ValueError('CASES_MUST_BE_7_TO_5000')
    directory = (args.output or ROOT/'output/phase6-faults'/datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')).resolve(); directory.mkdir(parents=True, exist_ok=True)
    results = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        for result in pool.map(lambda i: scenario(i, directory), range(args.cases)):
            results.append(result)
            if len(results) % 50 == 0: print(json.dumps({'completed': len(results), 'requested': args.cases}), flush=True)
    report = {'kind': 'Real SIGKILL subprocess faults, fictional portfolios only', 'cases': len(results), 'ok': all(r['ok'] for r in results), 'at': datetime.now(timezone.utc).isoformat(), 'results': results}
    (directory/'report.json').write_text(json.dumps(report, indent=2), encoding='utf-8'); print(json.dumps({k: v for k, v in report.items() if k != 'results'}))


if __name__ == '__main__': main()
