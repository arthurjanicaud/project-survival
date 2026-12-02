"""Read-only historical audit. Never loads credentials, starts a host, or changes a fund."""
import argparse
import csv
import gzip
import hashlib
import json
import subprocess
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from decimal import Decimal as D, getcontext
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
getcontext().prec = 50


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load(path):
    return json.loads(path.read_text(encoding='utf-8'))


def lines(path):
    opener = gzip.open if path.suffix == '.gz' else open
    with opener(path, 'rt', encoding='utf-8') as stream:
        return [json.loads(line) for line in stream if line.strip()]


def old_phase(number, folder):
    base = ROOT/'exports'/folder
    state = load(base/'state.json')
    with (base/'ledger_entries.csv').open(encoding='utf-8-sig', newline='') as stream:
        ledger = list(csv.DictReader(stream))
    fx = D(state['fx']['usd_per_eur'])
    balances = defaultdict(lambda: D(0))
    for row in ledger:
        balances[row['agent_id']] += D(row['amount'])
    checks = {a['id']: balances[a['id']] == D(a['wallet']['cash']) for a in state['agents']}
    total = sum(balances.values(), D(0))/fx
    return {'phase': number, 'cash_eur': str(total), 'profit_eur': str(total-D(300 if number == 1 else 1000)),
            'ledger_rows': len(ledger), 'all_wallets_reconciled': all(checks.values()),
            'duplicate_ledger_ids': len(ledger)-len({x['id'] for x in ledger}), 'status': state['status'],
            'ledger_sha256': sha(base/'ledger_entries.csv'), 'fx': str(fx)}


def council_phase(number):
    if number == 3:
        base = ROOT/'exports/phase3-final-tables'
        ledger, positions = (lines(base/(name+'.ndjson')) for name in ['ledger', 'positions'])
        meta = {r['key']: json.loads(r['value']) for r in lines(base/'meta.ndjson')}
    else:
        base = ROOT/('exports/phase4/final-20261123' if number == 4 else 'exports/phase5/final-20261201')
        manifest = load(base/'manifest.json')
        for item in manifest['tables'].values():
            file = base/item['file']
            assert sha(file) == item['sha256'], f'Archive hash mismatch: {file.name}'
            assert len(lines(file)) == item['rows'], f'Archive count mismatch: {file.name}'
        def table(name): return lines(base/manifest['tables'][name]['file'])
        ledger, positions = table('ledger'), table('positions')
        meta = {r['key']: json.loads(r['value']) for r in table('meta')}
    state = meta['state']; fx = D(state['fx']['usd_per_eur'])
    parsed = [{**p, 'payload': json.loads(p['payload'])} for p in positions]
    cash = sum((D(x['amount']) for x in ledger), D(0))/fx
    pending = sum((D(p['cost']) for p in parsed if p['status'] != 'SETTLED'), D(0))/fx
    profit = sum((D(p['payload']['profit']) for p in parsed if p['status'] == 'SETTLED'), D(0))/fx
    buys = -sum((D(x['amount']) for x in ledger if x['kind'] == 'BUY'), D(0))
    costs = sum((D(p['cost']) for p in parsed), D(0))
    assert buys == costs
    assert abs(cash+pending-D(1000)-profit) < D('1e-35')
    result = {'phase': number, 'cash_eur': str(cash), 'settled_profit_eur': str(profit), 'open_cost_eur': str(pending),
              'positions': len(parsed), 'position_status': dict(Counter(p['status'] for p in parsed)),
              'ledger_rows': len(ledger), 'ledger_unique': len({x['id'] for x in ledger}) == len(ledger),
              'reconciled': True, 'status': state['status'], 'fx': str(fx)}
    if number == 3:
        fills = lines(base/'fills.ndjson'); grouped = defaultdict(list)
        for fill in fills: grouped[fill['position_id']].append(fill)
        cheap = [p for p in parsed if sum((D(f['price'])*D(f['quantity']) for f in grouped[p['id']]), D(0))/D(p['quantity']) < D('.01')]
        result['under_1pct'] = {'bets': len(cheap), 'wins': sum(D(p['payload'].get('payout', '0')) > 0 for p in cheap),
                               'cost_eur': str(sum((D(p['cost']) for p in cheap), D(0))/fx)}
    return result


def probe_sources():
    import httpx
    today = datetime.now(timezone.utc).strftime('%Y%m%d')
    urls = {
        'polymarket_gamma': 'https://gamma-api.polymarket.com/events?active=true&closed=false&limit=1',
        'noaa_awc': 'https://aviationweather.gov/api/data/metar?ids=EGLC&format=json&hours=2',
        'open_meteo': 'https://api.open-meteo.com/v1/forecast?latitude=51.5&longitude=0&daily=temperature_2m_max&timezone=Europe%2FLondon',
        'espn_nba': 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard',
        'espn_nba_dated': 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates='+today,
        'espn_football': 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard',
        'espn_football_dated': 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?dates='+today,
        'espn_tennis': 'https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard',
        'blast_dota': 'https://blast.tv/dota',
        'opendota': 'https://api.opendota.com/api/proMatches?limit=1',
        'fx': 'https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD',
    }
    def probe(item):
        name, url = item
        try:
            r = httpx.get(url, timeout=15, follow_redirects=False)
            return {'provider': name, 'url': url, 'status': r.status_code, 'bytes': len(r.content),
                    'at': datetime.now(timezone.utc).isoformat(), 'meaning': 'Connectivity only; not predictive qualification or a historical availability proof.'}
        except httpx.HTTPError as error:
            return {'provider': name, 'url': url, 'status': None, 'error_type': type(error).__name__}
    with ThreadPoolExecutor(max_workers=3) as pool:
        return list(pool.map(probe, urls.items()))


def historical_diagnostics():
    with (ROOT/'exports/final-analysis-phase2-2026-10-29/analysis_sessions.csv').open(encoding='utf-8-sig', newline='') as stream:
        sessions = list(csv.DictReader(stream))
    votes = lines(ROOT/'exports/phase3-final-tables/votes.ndjson')
    groups = defaultdict(list)
    for row in votes:
        groups[(row['proposal_id'], row['version'], row['round'])].append(json.loads(row['payload'])['vote'])
    base = ROOT/'exports/phase4/final-20261123'; manifest = load(base/'manifest.json')
    def table(name): return lines(base/manifest['tables'][name]['file'])
    packets = {p['id']: {**p, 'payload': json.loads(p['payload'])} for p in table('r4_packets')}
    meetings = {m['id']: json.loads(m['payload']) for m in table('r4_agendas')}
    ages = []
    for proposal in table('proposals'):
        for pid in meetings[proposal['meeting_id']].get('agenda', []):
            packet = packets.get(pid)
            if packet and packet['market_id'] == proposal['market_id']:
                created = json.loads(proposal['payload'])['created_at']
                observed = packet['payload']['market']['observed_at']
                ages.append((datetime.fromisoformat(created.replace('Z', '+00:00'))-datetime.fromisoformat(observed.replace('Z', '+00:00'))).total_seconds())
                break
    return {'phase2_sessions': dict(Counter(r['status'] for r in sessions)),
            'phase3_ballots': len(groups), 'phase3_unanimous': sum(len(set(v)) == 1 for v in groups.values()),
            'phase4_contexts_checked': len(ages), 'phase4_contexts_over_15_minutes': sum(t > 900 for t in ages)}


def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--probe', action='store_true'); args = parser.parse_args()
    output = ROOT/'output/phase6-audit'; output.mkdir(exist_ok=True)
    result = {'as_of': datetime.now(timezone.utc).isoformat(), 'application_commit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip(),
              'phases': [old_phase(1, 'final-analysis-2026-10-20'), old_phase(2, 'final-analysis-phase2-2026-10-29'), *[council_phase(n) for n in [3, 4, 5]]],
              'reports': [{'file': str(p.relative_to(ROOT)), 'sha256': sha(p)} for p in sorted((ROOT/'output/pdf').glob('*.pdf'))],
              'scope': 'Accounting reconstruction, not new-strategy backtest. Phase 3 is the archived report-time state, not an asserted final resolution.'}
    tracked = subprocess.check_output(['git', 'ls-files'], cwd=ROOT, text=True).splitlines()
    result['tracked_inventory'] = [{'path': p, 'sha256': sha(ROOT/p)} for p in tracked if (ROOT/p).is_file()]
    result['historical_diagnostics'] = historical_diagnostics()
    if args.probe: result['provider_probes'] = probe_sources()
    (output/'verification.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({k: v for k, v in result.items() if k not in ['tracked_inventory', 'reports']}, ensure_ascii=True))


if __name__ == '__main__': main()
