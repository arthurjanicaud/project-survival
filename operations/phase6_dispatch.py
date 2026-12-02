"""Owner-operated launch of the finite validation workflow, never official phase 6."""
import argparse
import json
import os
import subprocess
import httpx


def main():
    p = argparse.ArgumentParser(); p.add_argument('--prepare-validation', action='store_true'); args = p.parse_args()
    credential = subprocess.run(['git', 'credential', 'fill'], input='protocol=https\nhost=github.com\n\n', text=True, capture_output=True,
                                env={**os.environ, 'GIT_TERMINAL_PROMPT': '0', 'GCM_INTERACTIVE': 'Never'}, check=True)
    fields = dict(line.split('=', 1) for line in credential.stdout.splitlines() if '=' in line)
    if not fields.get('password'): raise RuntimeError('GITHUB_AUTHENTICATION_REQUIRED')
    response = httpx.post('https://api.github.com/repos/arthurjanicaud/project-survival/actions/workflows/phase6-campaign.yml/dispatches',
                          headers={'Authorization': 'Bearer '+fields['password'], 'Accept': 'application/vnd.github+json'},
                          json={'ref': 'main', 'inputs': {'prepare': args.prepare_validation}}, timeout=30)
    if response.status_code != 204: raise RuntimeError('RESEARCH_DISPATCH_HTTP_'+str(response.status_code))
    print(json.dumps({'research_workflow_dispatched': True, 'prepare': args.prepare_validation, 'official_start': False}))


if __name__ == '__main__':
    main()
