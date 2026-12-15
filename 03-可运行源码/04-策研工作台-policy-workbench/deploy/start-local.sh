#!/bin/sh
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
python=${BACKEND_PYTHON:-"$root/backend/.venv/bin/python"}
if [ ! -x "$python" ]; then
  echo '请将 BACKEND_PYTHON 指向已安装工作台依赖的 Python 环境。' >&2
  exit 1
fi
"$python" - "$root" <<'PY'
from pathlib import Path
import subprocess
import socket
import sys
import time
import urllib.request
root = Path(sys.argv[1])
logs = root / 'backend/logs'
logs.mkdir(parents=True, exist_ok=True)
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
def ready(url):
    try:
        with opener.open(url, timeout=2) as response:
            return response.status == 200
    except Exception:
        return False
services = [
    ('后端', 'http://127.0.0.1:8163/health', root / 'backend', [sys.executable, 'run.py'], 'local-backend.log'),
    ('前端', 'http://127.0.0.1:3163/studio/', root / 'frontend', ['npm', 'run', 'dev', '--', '--host', '127.0.0.1', '--port', '3163'], 'local-frontend.log'),
]
for name, url, cwd, command, filename in services:
    if ready(url):
        continue
    # App initialization reconciles journals. Do not start a second app against
    # an occupied port merely because the first process is still draining.
    from urllib.parse import urlsplit
    parsed = urlsplit(url)
    with socket.socket() as probe:
        probe.settimeout(1)
        if probe.connect_ex((parsed.hostname, parsed.port)) == 0:
            raise SystemExit(f'{name}端口 {parsed.port} 已被占用，服务尚未就绪；请核对已有进程后再启动。')
    with (logs / filename).open('ab') as output:
        process = subprocess.Popen(command, cwd=cwd, stdin=subprocess.DEVNULL, stdout=output, stderr=subprocess.STDOUT, start_new_session=True)
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        if ready(url):
            break
        if process.poll() is not None:
            raise SystemExit(f'{name}未启动，请检查 {logs / filename}')
        time.sleep(0.25)
    else:
        raise SystemExit(f'{name}启动超时，请检查 {logs / filename}')
print('本地工作台：http://127.0.0.1:3163/studio/')
PY
