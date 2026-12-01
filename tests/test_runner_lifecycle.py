import json
import socket
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import httpx
import pytest

from operations.runner_lifecycle import read_json, completion, HostCompleted


class Alive:
    def poll(self): return None
    def wait(self, timeout=None): return 0


def test_real_socket_reset_reconnects_without_terminating_child(tmp_path):
    class Handler(BaseHTTPRequestHandler):
        attempts = 0
        def do_GET(self):
            Handler.attempts += 1
            if Handler.attempts == 1:
                self.connection.shutdown(socket.SHUT_RDWR); self.connection.close(); return
            self.send_response(200); self.end_headers(); self.wfile.write(b'{"healthy":true}')
        def log_message(self, *_): pass
    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True); thread.start()
    try:
        with httpx.Client(timeout=2) as client:
            result = read_json(client, f'http://127.0.0.1:{server.server_port}/health', process=Alive(),
                               directory=tmp_path, runner_id='run', sleep=lambda _: None)
        assert result == {'healthy': True}
        assert Handler.attempts == 2
    finally: server.shutdown(); server.server_close(); thread.join()


def test_matching_receipt_and_real_child_exit_are_required(tmp_path):
    child = subprocess.Popen([sys.executable, '-c', 'pass'])
    (tmp_path/'runner-status.json').write_text(json.dumps({'runner_id': 'old', 'status': 'CHECKPOINTED'}))
    assert not completion(tmp_path, 'new')
    (tmp_path/'runner-status.json').write_text(json.dumps({'runner_id': 'new', 'status': 'CHECKPOINTED'}))
    with httpx.Client() as client, pytest.raises(HostCompleted):
        read_json(client, 'http://127.0.0.1:1', process=child, directory=tmp_path, runner_id='new')
    assert child.poll() == 0


def test_nonzero_child_is_not_success_even_with_receipt(tmp_path):
    child = subprocess.Popen([sys.executable, '-c', 'raise SystemExit(7)'])
    (tmp_path/'runner-status.json').write_text(json.dumps({'runner_id': 'r', 'status': 'CHECKPOINTED'}))
    with httpx.Client() as client, pytest.raises(RuntimeError, match='failed after'):
        read_json(client, 'http://127.0.0.1:1', process=child, directory=tmp_path, runner_id='r')


def test_configuration_errors_are_not_retried(tmp_path):
    requests = []
    def respond(request): requests.append(request); return httpx.Response(401)
    with httpx.Client(transport=httpx.MockTransport(respond)) as client, pytest.raises(httpx.HTTPStatusError):
        read_json(client, 'http://localhost/health', process=Alive(), directory=tmp_path, runner_id='r')
    assert len(requests) == 1


def test_unavailable_host_has_bounded_retries_and_never_mutates(tmp_path):
    requests = []
    def respond(request): requests.append(request); return httpx.Response(503)
    with httpx.Client(transport=httpx.MockTransport(respond)) as client, pytest.raises(RuntimeError, match='WITHOUT_DURABLE'):
        read_json(client, 'http://localhost/health', process=Alive(), directory=tmp_path, runner_id='r', sleep=lambda _: None)
    assert len(requests) == 4
    assert all(r.method == 'GET' for r in requests)
