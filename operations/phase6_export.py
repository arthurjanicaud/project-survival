"""Consistent read-only snapshot and exact CSV/JSON exports of the phase-6 database."""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import sqlite3


def export(source, destination):
    source, destination = Path(source).resolve(), Path(destination).resolve()
    if not source.is_file(): raise ValueError('DATABASE_NOT_FOUND')
    destination.mkdir(parents=True, exist_ok=True); backup = destination/'snapshot.sqlite'
    if backup.exists(): raise ValueError('NEW_EXPORT_DIRECTORY_REQUIRED')
    with sqlite3.connect(f'{source.as_uri()}?mode=ro', uri=True) as original, sqlite3.connect(backup) as copy: original.backup(copy)
    manifest = {'source': source.name, 'tables': {}, 'monetary_values': 'Exact decimal strings; no float conversion'}
    with sqlite3.connect(f'{backup.as_uri()}?mode=ro', uri=True) as db:
        db.row_factory = sqlite3.Row
        if db.execute('PRAGMA integrity_check').fetchone()[0] != 'ok': raise ValueError('INTEGRITY_CHECK_FAILED')
        tables = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name GLOB 'p6_*' ORDER BY name")]
        if not tables: raise ValueError('NOT_A_PHASE6_DATABASE')
        for table in tables:
            if not table.replace('_', '').isalnum(): raise ValueError('INVALID_TABLE_NAME')
            rows = [dict(r) for r in db.execute('SELECT * FROM '+table)]
            path = destination/(table+'.json'); path.write_text(json.dumps(rows, ensure_ascii=False), encoding='utf-8')
            if rows:
                with (destination/(table+'.csv')).open('w', encoding='utf-8-sig', newline='') as stream:
                    writer = csv.DictWriter(stream, fieldnames=rows[0]); writer.writeheader(); writer.writerows(rows)
            manifest['tables'][table] = {'rows': len(rows), 'json_sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
    manifest['snapshot_sha256'] = hashlib.sha256(backup.read_bytes()).hexdigest(); (destination/'manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    return manifest


def main():
    p = argparse.ArgumentParser(); p.add_argument('--db', type=Path, required=True); p.add_argument('--output', type=Path, required=True); a = p.parse_args(); result = export(a.db, a.output); print(json.dumps({'tables': len(result['tables']), 'snapshot_sha256': result['snapshot_sha256']}))


if __name__ == '__main__': main()
