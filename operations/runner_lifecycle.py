"""Bounded, read-only reconnection and an atomic host completion receipt."""
import json
import time
import subprocess
from pathlib import Path

import httpx


class HostCompleted(Exception):
    """The matching host acknowledged its final durable checkpoint."""


def completion(directory, runner_id):
    try:
        value = json.loads((Path(directory)/'runner-status.json').read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return False
    return value.get('runner_id') == runner_id and value.get('status') == 'CHECKPOINTED'


def draining(directory, runner_id):
    try:
        value = json.loads((Path(directory)/'runner-status.json').read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return False
    return value.get('runner_id') == runner_id and value.get('status') == 'DRAINING'


def read_json(client, url, *, process, directory, runner_id, params=None, attempts=4, sleep=time.sleep):
    """Only GET is retried. Never replay a mutation on an uncertain response."""
    for attempt in range(attempts):
        if completion(directory, runner_id):
            code = process.wait(timeout=30)
            if code != 0:
                raise RuntimeError(f'Host failed after completion receipt: {code}')
            raise HostCompleted()
        try:
            response = client.get(url, params=params)
            if response.status_code == 503:
                if draining(directory, runner_id):
                    code = process.wait(timeout=90)
                    if code == 0 and completion(directory, runner_id):
                        raise HostCompleted()
                    raise RuntimeError('DRAIN_EXIT_WITHOUT_DURABLE_RECEIPT')
                sleep(min(2, .2*2**attempt))
                continue
            response.raise_for_status()
            return response.json()
        except httpx.TransportError:
            # A local keep-alive reset does not imply a dead Node process.
            if attempt+1 == attempts:
                raise
            sleep(min(2, .2*2**attempt))
    if completion(directory, runner_id) and process.wait(timeout=30) == 0:
        raise HostCompleted()
    raise RuntimeError('HOST_UNAVAILABLE_WITHOUT_DURABLE_RECEIPT')


def drain(process, client, base, *, timeout=120):
    """Ask a surviving child to drain; hard termination is a last-resort failure."""
    if process.poll() is not None:
        return
    deadline = time.monotonic()+timeout
    while process.poll() is None and time.monotonic() < deadline:
        try:
            response = client.post(base+'/admin/stop-runner')
            if response.is_success or response.status_code == 503:
                break
        except httpx.HTTPError:
            pass
        time.sleep(.2)
    try:
        process.wait(timeout=max(1, deadline-time.monotonic()))
    except (TimeoutError, subprocess.TimeoutExpired):
        process.terminate()
        try:
            process.wait(timeout=10)
        except (TimeoutError, subprocess.TimeoutExpired):
            process.kill(); process.wait(timeout=10)
