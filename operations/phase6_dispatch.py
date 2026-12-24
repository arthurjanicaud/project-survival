"""Owner-operated dispatch. Official experimental START must be explicit."""
import argparse
import json
import os
import subprocess
import httpx


def main():
    p = argparse.ArgumentParser(); p.add_argument('--prepare-validation', action='store_true'); p.add_argument('--start-experimental', action='store_true'); p.add_argument('--status', action='store_true'); args = p.parse_args()
    credential = subprocess.run(['git', 'credential', 'fill'], input='protocol=https\nhost=github.com\n\n', text=True, capture_output=True,
                                env={**os.environ, 'GIT_TERMINAL_PROMPT': '0', 'GCM_INTERACTIVE': 'Never'}, check=True)
    fields = dict(line.split('=', 1) for line in credential.stdout.splitlines() if '=' in line)
    if not fields.get('password'): raise RuntimeError('GITHUB_AUTHENTICATION_REQUIRED')
    workflow = 'phase6-live.yml' if args.start_experimental or args.status else 'phase6-campaign.yml'
    if args.status:
        response = httpx.get('https://api.github.com/repos/arthurjanicaud/project-survival/actions/workflows/'+workflow+'/runs', headers={'Authorization': 'Bearer '+fields['password'], 'Accept': 'application/vnd.github+json'}, params={'per_page':5}, timeout=30)
        response.raise_for_status()
        print(json.dumps([{k:r.get(k) for k in ['id','status','conclusion','html_url','head_sha','created_at']} for r in response.json()['workflow_runs']]))
        return
    response = httpx.post('https://api.github.com/repos/arthurjanicaud/project-survival/actions/workflows/'+workflow+'/dispatches',
                          headers={'Authorization': 'Bearer '+fields['password'], 'Accept': 'application/vnd.github+json'},
                          json={'ref': 'main', 'inputs': {'start': True} if args.start_experimental else {'prepare': args.prepare_validation}}, timeout=30)
    if response.status_code != 204: raise RuntimeError('RESEARCH_DISPATCH_HTTP_'+str(response.status_code))
    print(json.dumps({'workflow_dispatched': workflow, 'prepare': args.prepare_validation, 'official_start_requested': args.start_experimental}))


if __name__ == '__main__':
    main()
