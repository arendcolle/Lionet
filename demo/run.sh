#!/usr/bin/env bash
# demo/run.sh up | record | down: seed and serve the demo on port 8766, record the take, stop the server.
set -euo pipefail
cd "$(dirname "$0")/.."
export LIONET_VAR="$PWD/demo/var" LIONET_PORT=8766 PYTHONPATH="$PWD:$PWD/demo"
PID="$PWD/demo/.server.pid"

case "${1:-}" in
  up)
    if lsof -iTCP:$LIONET_PORT -sTCP:LISTEN >/dev/null 2>&1; then
      echo "Port $LIONET_PORT is taken; run demo/run.sh down or stop what listens there." >&2; exit 1
    fi
    uv run --quiet python -m unittest tests.test_demo
    uv run --quiet python demo/seed.py
    nohup uv run --quiet python demo/serve.py > demo/server.log 2>&1 & echo $! > "$PID"
    for _ in $(seq 50); do curl -sf "http://127.0.0.1:$LIONET_PORT/" >/dev/null && { echo "Demo at http://127.0.0.1:$LIONET_PORT"; exit 0; }; sleep 0.2; done
    echo "The demo server did not start; see demo/server.log" >&2; exit 1 ;;
  record)
    APP_DEMO="${APP_DEMO:-$HOME/.claude/skills/app-demo}"
    if [ ! -f "$APP_DEMO/scripts/record.mjs" ]; then echo "record needs the app-demo skill; set APP_DEMO" >&2; exit 1; fi
    node "$APP_DEMO/scripts/check-script.mjs" demo/script.md
    node "$APP_DEMO/scripts/record.mjs" demo/scenes.mjs --url "http://127.0.0.1:$LIONET_PORT" --out demo/take
    node "$APP_DEMO/scripts/encode.mjs" demo/take -o demo/out/lionet-demo.mp4 --accent "#1f4d3a"
    node "$APP_DEMO/scripts/inspect.mjs" demo/take demo/out/lionet-demo.mp4 --script demo/script.md ;;
  down)
    [ -f "$PID" ] && pkill -P "$(cat "$PID")" 2>/dev/null; [ -f "$PID" ] && kill "$(cat "$PID")" 2>/dev/null; rm -f "$PID"
    for _ in $(seq 50); do lsof -iTCP:$LIONET_PORT -sTCP:LISTEN >/dev/null 2>&1 || { echo "Stopped"; exit 0; }; sleep 0.2; done
    echo "Port $LIONET_PORT is still taken" >&2; exit 1 ;;
  *)
    echo "usage: demo/run.sh up | record | down" >&2; exit 2 ;;
esac
