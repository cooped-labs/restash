#!/bin/bash
# Restash Awake recovery helper. launchd runs this at login and once a minute.
# It turns sleep back on only when this install's journal says we turned it
# off and the session is missing, unreadable, or past its deadline.
# A future deadline is left alone, even if Restash itself is gone.
# It never force-kills pmset. Mirror of the decisions in awake/decide.js.

set -u

DIR="${RESTASH_AWAKE_DIR:-$HOME/Library/Application Support/restash/awake}"
STATE="$DIR/state.json"
SESSION="$DIR/session.json"
LOG="$DIR/awake.log"
LOCK="$DIR/recovery.lock"

log() {
  printf '%s %s\n' "$(/bin/date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >> "$LOG" 2>/dev/null || true
}

# Busy, or a root pmset may still be in flight: try again next minute.
take_lock() {
  /bin/mkdir "$LOCK" 2>/dev/null && {
    printf '%s' "$$" > "$LOCK/pid"
    return 0
  }
  holder=""
  if [[ -f "$LOCK/pid" ]]; then
    holder="$(/bin/cat "$LOCK/pid" 2>/dev/null || true)"
  fi
  if [[ -n "$holder" ]] && /bin/kill -0 "$holder" 2>/dev/null; then
    exit 0
  fi
  if /usr/bin/pgrep -x pmset >/dev/null 2>&1; then
    exit 0
  fi
  /bin/rm -rf "$LOCK"
  /bin/mkdir "$LOCK" 2>/dev/null || exit 0
  printf '%s' "$$" > "$LOCK/pid"
}

release_lock() {
  /bin/rm -rf "$LOCK"
}

# 0 = ran and exited, 1 = failed, 99 = still running. Never force-kill it.
run_pmset() {
  /usr/bin/sudo -n /usr/bin/pmset "$@" &
  local pid=$!
  local i
  for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
    if ! /bin/kill -0 "$pid" 2>/dev/null; then
      wait "$pid"
      return $?
    fi
    /bin/sleep 1
  done
  /bin/kill -TERM "$pid" 2>/dev/null || true
  /bin/sleep 3
  if /bin/kill -0 "$pid" 2>/dev/null; then
    log "pmset still running after TERM pid=$pid; leaving the journal in place"
    return 99
  fi
  wait "$pid"
  return $?
}

maybe_sleep() {
  local io ext
  io="$(/usr/sbin/ioreg -r -k AppleClamshellState -d 1 2>/dev/null)" || return 0
  case "$io" in
    *'"AppleClamshellState" = Yes'*) ;;
    *) return 0 ;;
  esac
  ext="$(/usr/sbin/ioreg -rc AppleDisplay 2>/dev/null)" || return 0
  if [[ -n "${ext//[[:space:]]/}" ]]; then
    return 0
  fi
  /usr/bin/pmset sleepnow || log "sleepnow failed"
}

finish_undo() {
  local tmp="$DIR/state.json.tmp-$$"
  printf '%s' '{"version":1,"sleepDisabledByUs":false}' > "$tmp"
  /bin/chmod 600 "$tmp"
  /bin/mv "$tmp" "$STATE"
  if [[ "${1:-}" == "quarantine" && -f "$SESSION" ]]; then
    /bin/mv "$SESSION" "$SESSION.unreadable-$(/bin/date -u +%Y%m%dT%H%M%SZ)" || {
      log "could not move an unreadable session file aside"
      return 1
    }
  fi
  maybe_sleep
  log "sleep restored"
}

[[ -d "$DIR" ]] || exit 0
[[ -f "$STATE" ]] || exit 0

claim="$(/usr/bin/plutil -extract sleepDisabledByUs raw -o - "$STATE" 2>/dev/null)" || {
  log "state.json unreadable; changing nothing"
  exit 0
}
version="$(/usr/bin/plutil -extract version raw -o - "$STATE" 2>/dev/null)" || {
  log "state.json unreadable; changing nothing"
  exit 0
}
[[ "$version" == "1" ]] || {
  log "state.json version is not 1; changing nothing"
  exit 0
}
[[ "$claim" == "true" ]] || exit 0

session_kind="missing"
ends=""
if [[ -f "$SESSION" ]]; then
  if ends="$(/usr/bin/plutil -extract endsAt raw -o - "$SESSION" 2>/dev/null)" \
    && [[ "$ends" =~ ^[0-9]+$ ]]; then
    session_kind="ok"
  else
    session_kind="unreadable"
  fi
fi

if [[ "$session_kind" == "ok" ]]; then
  now="$(/bin/date +%s)"
  if [[ "$ends" -gt "$now" ]]; then
    exit 0
  fi
fi

take_lock
trap release_lock EXIT

# Re-read under the lock. The app may have finished an end while we waited.
claim="$(/usr/bin/plutil -extract sleepDisabledByUs raw -o - "$STATE" 2>/dev/null)" || exit 0
[[ "$claim" == "true" ]] || exit 0

session_kind="missing"
ends=""
if [[ -f "$SESSION" ]]; then
  if ends="$(/usr/bin/plutil -extract endsAt raw -o - "$SESSION" 2>/dev/null)" \
    && [[ "$ends" =~ ^[0-9]+$ ]]; then
    session_kind="ok"
  else
    session_kind="unreadable"
  fi
fi
if [[ "$session_kind" == "ok" ]]; then
  now="$(/bin/date +%s)"
  if [[ "$ends" -gt "$now" ]]; then
    exit 0
  fi
  /bin/rm -f "$SESSION" || {
    log "could not remove session.json; leaving sleep claimed"
    exit 0
  }
fi

log "undoing disablesleep ($session_kind)"
if ! run_pmset -a disablesleep 0; then
  log "undo failed; journal kept"
  exit 1
fi

if [[ "$session_kind" == "unreadable" ]]; then
  finish_undo quarantine
else
  finish_undo
fi
