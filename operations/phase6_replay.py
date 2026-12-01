"""Build execution-only historical replays. No credentials, current prices or invented features."""
import argparse
import csv
import hashlib
import json
from collections import Counter
from decimal import Decimal as D
from pathlib import Path
from operations.phase6_audit import ROOT, lines, load, sha


def build():
    cases, manifests = [], []
    for phase, folder in [(1, 'final-analysis-2026-10-20'), (2, 'final-analysis-phase2-2026-10-29')]:
        path = ROOT/'exports'/folder/'simulated_orders.csv'
        with path.open(encoding='utf-8-sig', newline='') as stream:
            for row in csv.DictReader(stream):
                payload = json.loads(row['payload'])
                if payload.get('status') not in ('FILLED', 'PARTIAL'): continue
                fills = payload.get('execution', {}).get('fills', [])
                cost = sum((D(f['price'])*D(f['quantity'])+D(f['fee']) for f in fills), D(0))
                cases.append({'phase': phase, 'id': row['id'], 'at': payload['at'], 'book': payload.get('observed_book'),
                              'action': payload['action'], 'budget': str(cost), 'limit': max((f['price'] for f in fills), key=D) if fills else '0',
                              'expected_cost': str(cost), 'expected_quantity': str(sum((D(f['quantity']) for f in fills), D(0))),
                              'source': str(path.relative_to(ROOT))})
        manifests.append({'file': str(path.relative_to(ROOT)), 'sha256': sha(path)})
    for phase in [3, 4, 5]:
        base = ROOT/('exports/phase3-final-tables' if phase == 3 else 'exports/phase4/final-20261123' if phase == 4 else 'exports/phase5/final-20261201')
        manifest = load(base/'manifest.json') if phase != 3 else None
        def table(name):
            path = base/(manifest['tables'][name]['file'] if manifest else name+'.ndjson')
            if not path.exists(): return []
            if manifest and sha(path) != manifest['tables'][name]['sha256']: raise ValueError('ARCHIVE_HASH_MISMATCH')
            manifests.append({'file': str(path.relative_to(ROOT)), 'sha256': sha(path)})
            return lines(path)
        documents = table('documents'); books = {}
        for doc in documents:
            if doc['id'].startswith('book:'):
                try: books[doc['id']] = json.loads(doc['text'])
                except (KeyError, ValueError): pass
        # Phase 3 did not export its documents table. Do not recover a later dossier's book by price similarity.
        for p in table('positions'):
            payload = json.loads(p['payload']); proposal = payload['proposal']
            cases.append({'phase': phase, 'id': p['id'], 'at': p['created_at'], 'book': books.get(payload.get('book_proof')),
                          'book_reference': payload.get('book_proof'), 'action': 'BUY', 'budget': proposal['amount'], 'limit': proposal['max_price'],
                          'expected_cost': p['cost'], 'expected_quantity': p['quantity'], 'category': payload.get('category'),
                          'old_probability': payload.get('estimated_yes_probability'), 'outcome': payload.get('payout'),
                          'new_probability': None, 'new_probability_reason': 'NO_TIME_VALIDATED_FEATURE_DATASET', 'source': str(base.relative_to(ROOT))})
    return {'scope': 'Archived financial execution replay, not an out-of-sample predictive backtest.',
            'cases': sorted(cases, key=lambda x: (x['at'], x['id'])), 'source_files': manifests,
            'phase_counts': dict(Counter(c['phase'] for c in cases)),
            'missing_books': dict(Counter(c['phase'] for c in cases if not c['book'])),
            'new_strategy_ablation': {'status': 'NOT_MEASURED', 'reason': 'Historical feature availability and validated artifacts missing; never replace by current data.'}}


def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--output', type=Path, default=ROOT/'output/phase6-replay/inputs.json'); args = parser.parse_args()
    result = build(); args.output.parent.mkdir(exist_ok=True, parents=True); args.output.write_text(json.dumps(result, ensure_ascii=False), encoding='utf-8')
    print(json.dumps({k: v for k, v in result.items() if k not in ('cases', 'source_files')}))


if __name__ == '__main__': main()
