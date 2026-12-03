#!/bin/bash
# Restash Awake recovery helper. launchd runs this at login and once a minute.
# It turns sleep back on only when this install's journal says we turned it
# off and the session is missing, unreadable, or past its deadline.
# A future deadline is left alone, even if Restash itself is gone.
# While that deadline is still in the future it also keeps a display hold:
# one detached `caffeinate -d`, recorded in display.pid, so idle display
# sleep cannot lock the screen. The hold is signaled only at that pid, and
# only when the process is still caffeinate. It never force-kills pmset.
# Mirror of the decisions in awake/decide.js and awake/display.js.

set -u

DIR="${RESTASH_AWAKE_DIR:-$HOME/Library/Application Support/restash/awake}"
STATE="$DIR/state.json"
SESSION="$DIR/session.json"
LOG="$DIR/awake.log"
LOCK="$DIR/recovery.lock"
DISPLAY_PID="$DIR/display.pid"
DISPLAY_LOCK="$DIR/display.lock"
# Tests point this at a stub. launchd does not set it.
CAFFEINATE="${RESTASH_CAFFEINATE:-/usr/bin/caffeinate}"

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

# 0 held, 1 the claim is off, 2 leave an existing hold alone.
display_holder_alive() {
  local holder=""
  [[ -f "$DISPLAY_LOCK/pid" ]] || return 1
  holder="$(/bin/cat "$DISPLAY_LOCK/pid" 2>/dev/null || true)"
  [[ -n "$holder" ]] || return 1
  /bin/kill -0 "$holder" 2>/dev/null
}

display_lock_stale() {
  local now mtime
  now="$(/bin/date +%s)"
  mtime="$(/usr/bin/stat -f %m "$DISPLAY_LOCK" 2>/dev/null || echo 0)"
  [[ $((now - mtime)) -gt 10 ]]
}

take_display_lock() {
  local i
  for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
    if /bin/mkdir "$DISPLAY_LOCK" 2>/dev/null; then
      printf '%s' "$$" > "$DISPLAY_LOCK/pid"
      return 0
    fi
    if display_holder_alive && ! display_lock_stale; then
      /bin/sleep 0.2
      continue
    fi
    /bin/rm -rf "$DISPLAY_LOCK"
  done
  return 1
}

release_display_lock() {
  /bin/rm -rf "$DISPLAY_LOCK"
}

recorded_pid() {
  local pid=""
  [[ -f "$DISPLAY_PID" ]] || return 1
  pid="$(/bin/cat "$DISPLAY_PID" 2>/dev/null || true)"
  [[ "$pid" =~ ^[0-9]+$ ]] || return 1
  [[ "$pid" -gt 1 ]] || return 1
  printf '%s' "$pid"
}

caffeinate_pid_alive() {
  local pid="$1" comm
  /bin/kill -0 "$pid" 2>/dev/null || return 1
  comm="$(/bin/ps -p "$pid" -o comm= 2>/dev/null || true)"
  comm="${comm#"${comm%%[![:space:]]*}"}"
  comm="${comm%"${comm##*[![:space:]]}"}"
  case "$comm" in
    caffeinate|*/caffeinate|/usr/bin/caffein|/usr/bin/caffeinate*) return 0 ;;
    *) return 1 ;;
  esac
}

# Caller holds display.lock. Signals only a recorded caffeinate.
stop_display_unlocked() {
  local pid i
  pid="$(recorded_pid)" || return 0
  if caffeinate_pid_alive "$pid"; then
    /bin/kill -TERM "$pid" 2>/dev/null || true
    for i in 1 2 3 4 5; do
      caffeinate_pid_alive "$pid" || break
      /bin/sleep 0.2
    done
  fi
  if caffeinate_pid_alive "$pid"; then
    log "display hold still running pid=$pid"
    return 1
  fi
  /bin/rm -f "$DISPLAY_PID"
  return 0
}

# 0 = hold, 1 = claim is off, 2 = leave what is already running.
session_display_want() {
  local claim="" ends="" now="" version=""
  [[ -f "$STATE" ]] || return 2
  claim="$(/usr/bin/plutil -extract sleepDisabledByUs raw -o - "$STATE" 2>/dev/null)" || return 2
  version="$(/usr/bin/plutil -extract version raw -o - "$STATE" 2>/dev/null)" || return 2
  [[ "$version" == "1" ]] || return 2
  [[ "$claim" == "true" ]] || return 1
  [[ -f "$SESSION" ]] || return 2
  ends="$(/usr/bin/plutil -extract endsAt raw -o - "$SESSION" 2>/dev/null)" || return 2
  [[ "$ends" =~ ^[0-9]+$ ]] || return 2
  now="$(/bin/date +%s)"
  [[ "$ends" -gt "$now" ]] || return 2
  return 0
}

# New session, so launchd does not reap the hold when this helper exits.
spawn_caffeinate() {
  /usr/bin/perl -MPOSIX -e '
use POSIX qw(setsid);
my $pid = fork();
exit 1 if !defined $pid;
if ($pid == 0) {
  setsid();
  open STDIN, "<", "/dev/null";
  open STDOUT, ">", "/dev/null";
  open STDERR, ">", "/dev/null";
  exec @ARGV or POSIX::_exit(1);
}
my $missing = 0;
for (1 .. 20) {
  my $comm = `/bin/ps -p $pid -o comm= 2>/dev/null`;
  $comm =~ s/^\s+|\s+$//g;
  if ($comm eq "caffeinate" || $comm =~ m{/caffeinate$}) {
    print "$pid\n";
    exit 0;
  }
  $missing++ if $comm eq "";
  exit 1 if $missing >= 5;
  select(undef, undef, undef, 0.05);
}
exit 1;
' -- "$CAFFEINATE" -d
}

ensure_display() {
  local want pid new tmp
  take_display_lock || {
    log "display lock busy"
    return 0
  }
  session_display_want
  want=$?
  if [[ "$want" -eq 1 ]]; then
    stop_display_unlocked || log "could not drop the display hold"
    release_display_lock
    return 0
  fi
  if [[ "$want" -ne 0 ]]; then
    release_display_lock
    return 0
  fi
  if pid="$(recorded_pid)" && caffeinate_pid_alive "$pid"; then
    release_display_lock
    return 0
  fi
  /bin/rm -f "$DISPLAY_PID"
  new="$(spawn_caffeinate 2>/dev/null || true)"
  new="${new//[^0-9]/}"
  if [[ -z "$new" || "$new" -le 1 ]]; then
    release_display_lock
    log "display hold did not start"
    return 0
  fi
  tmp="$DISPLAY_PID.tmp-$$"
  printf '%s\n' "$new" > "$tmp"
  /bin/chmod 600 "$tmp"
  /bin/mv "$tmp" "$DISPLAY_PID"
  session_display_want
  want=$?
  if [[ "$want" -eq 1 ]]; then
    stop_display_unlocked || log "could not drop the display hold"
  fi
  release_display_lock
}

stop_display() {
  take_display_lock || {
    log "display lock busy; display hold not stopped"
    return 1
  }
  stop_display_unlocked
  local status=$?
  release_display_lock
  return "$status"
}

finish_undo() {
  local locked=0
  if take_display_lock; then
    locked=1
    stop_display_unlocked || log "could not drop the display hold"
  else
    log "display lock busy; sleep is back on with the display hold still recorded"
  fi
  local tmp="$DIR/state.json.tmp-$$"
  printf '%s' '{"version":1,"sleepDisabledByUs":false}' > "$tmp"
  /bin/chmod 600 "$tmp"
  /bin/mv "$tmp" "$STATE"
  if [[ "${1:-}" == "quarantine" && -f "$SESSION" ]]; then
    /bin/mv "$SESSION" "$SESSION.unreadable-$(/bin/date -u +%Y%m%dT%H%M%SZ)" || {
      log "could not move an unreadable session file aside"
      [[ "$locked" -eq 1 ]] && release_display_lock
      return 1
    }
  fi
  [[ "$locked" -eq 1 ]] && release_display_lock
  maybe_sleep
  log "sleep restored"
}

main() {
  [[ -d "$DIR" ]] || exit 0
  [[ -f "$STATE" ]] || exit 0

  local claim version session_kind ends now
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
      ensure_display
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
      ensure_display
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
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main
fi
