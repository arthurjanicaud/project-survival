"""Local CLI wrapper: load backend secrets without printing them; never START."""
import os
from pathlib import Path
import subprocess
import sys
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]


def main():
    load_dotenv(ROOT/'.env', override=False)
    arguments = list(sys.argv[1:])
    for i, value in enumerate(arguments[:-1]):
        if value in ('--db', '--input', '--output', '--budget'): arguments[i+1] = str((ROOT/arguments[i+1]).resolve())
    result = subprocess.run(['node', '--import', 'tsx', 'src/phase6/cli.ts', *arguments], cwd=ROOT/'council', env=os.environ.copy())
    raise SystemExit(result.returncode)


if __name__ == '__main__': main()
