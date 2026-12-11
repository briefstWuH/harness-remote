#!/usr/bin/env bash
# Separate Harness Remote test instance. It never touches an installed/production service:
# own port, own state dir, own credentials. Run it from any clone or worktree.
#
#   scripts/harness-remote-test-instance.sh start|stop|status|logs|creds
#
# Environment (all optional):
#   HR_TEST_PORT   gateway port                (default 4198)
#   HR_TEST_HOST   bind address                (default 127.0.0.1; use 0.0.0.0 for a phone on the LAN)
#   HR_TEST_ROOT   workspace root for --root   (default $HOME)
#   HR_TEST_CORS   comma-separated exact browser origins to allow, e.g. http://localhost:5173 (default: none)
#   HR_TEST_HOME   directory for state/logs    (default ~/.harness-remote-test)
#   HR_TEST_ISOLATED_HOME=1  run the agents with a fresh HOME (no cached logins; harness sessions stay out of your history)
#
# The gateway state dir is separate, but agent CLIs (codex, claude, agy) still write their own session
# history under the real HOME unless HR_TEST_ISOLATED_HOME=1 is set.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${HR_TEST_PORT:-4198}"
HOST="${HR_TEST_HOST:-127.0.0.1}"
ROOT="${HR_TEST_ROOT:-$HOME}"
BASE="${HR_TEST_HOME:-$HOME/.harness-remote-test}"
STATE="$BASE/state"
PIDFILE="$BASE/daemon.pid"
LOGFILE="$BASE/daemon.log"
CREDS="$BASE/credentials"

die() { echo "error: $*" >&2; exit 1; }
running() { [[ -f "$PIDFILE" ]] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; }

case "${1:-}" in
  start)
    running && die "already running (pid $(cat "$PIDFILE")) on port $PORT"
    # Refuse to share a port with anything else, in particular a production gateway.
    if (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; then die "port $PORT is already in use; set HR_TEST_PORT"; fi
    mkdir -p "$STATE"; chmod 700 "$BASE"
    if [[ ! -f "$CREDS" ]]; then
      umask 077
      printf 'username=test\npassword=%s\n' "$(head -c 24 /dev/urandom | base64 | tr -d '/+=\n')" > "$CREDS"
    fi
    USERNAME="$(sed -n 's/^username=//p' "$CREDS")"; PASSWORD="$(sed -n 's/^password=//p' "$CREDS")"
    CORS_ARGS=()
    if [[ -n "${HR_TEST_CORS:-}" ]]; then
      IFS=',' read -ra ORIGINS <<< "$HR_TEST_CORS"
      for origin in "${ORIGINS[@]}"; do CORS_ARGS+=(--cors "$origin"); done
    fi
    ENVIRONMENT=()
    if [[ "${HR_TEST_ISOLATED_HOME:-}" == "1" ]]; then
      ENVIRONMENT=(HOME="$BASE/home" XDG_CONFIG_HOME="$BASE/home/config" XDG_DATA_HOME="$BASE/home/data"
                   XDG_STATE_HOME="$BASE/home/state" XDG_CACHE_HOME="$BASE/home/cache")
      mkdir -p "$BASE/home"
    fi
    # Credentials are always set, so binding beyond loopback is allowed and the API is never open.
    # --no-opencode keeps the managed OpenCode host (default port 4096) out of the way.
    env "${ENVIRONMENT[@]}" nohup node "$REPO/bridge/src/daemon-bin.js" \
      --host "$HOST" --port "$PORT" --root "$ROOT" --state-dir "$STATE" --no-opencode \
      --username "$USERNAME" --password "$PASSWORD" "${CORS_ARGS[@]}" ${HR_TEST_BACKEND:+--backend "$HR_TEST_BACKEND"} \
      >"$LOGFILE" 2>&1 &
    echo $! > "$PIDFILE"
    for _ in $(seq 1 40); do
      if curl -fsS -u "$USERNAME:$PASSWORD" "http://127.0.0.1:$PORT/v1/health" >/dev/null 2>&1; then
        echo "started pid $(cat "$PIDFILE") on $HOST:$PORT (state $STATE)"; exit 0
      fi
      running || { tail -20 "$LOGFILE" >&2; die "daemon exited during startup"; }
      sleep 0.5
    done
    tail -20 "$LOGFILE" >&2; die "daemon did not become healthy" ;;
  stop)
    running || { echo "not running"; rm -f "$PIDFILE"; exit 0; }
    kill "$(cat "$PIDFILE")"; rm -f "$PIDFILE"; echo "stopped" ;;
  status)
    if running; then echo "running pid $(cat "$PIDFILE") on $HOST:$PORT"; else echo "not running"; exit 1; fi ;;
  logs) tail -n "${2:-50}" "$LOGFILE" ;;
  creds) [[ -f "$CREDS" ]] && cat "$CREDS" || die "no credentials yet; run start first" ;;
  *) echo "usage: $0 start|stop|status|logs|creds" >&2; exit 2 ;;
esac
