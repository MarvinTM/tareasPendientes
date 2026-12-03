#!/bin/bash
# Restarts the Pi's Wi-Fi when the router stops answering (2026-12-03: wlan0
# stayed "connected" but carried no data for almost two hours).
# Run once a minute by wifi-watchdog.timer. Never reboots the Pi.
# DRY_RUN=1 logs the action instead of doing it; GATEWAY/STATE override for tests.
GATEWAY=${GATEWAY:-$(ip -4 route show default dev wlan0 | awk '{print $3; exit}')}
GATEWAY=${GATEWAY:-192.168.1.1}
STATE=${STATE:-/run/wifi-watchdog.fails}
EVERY=3   # act after this many failed minutes, and again every EVERY after

log() { echo "$*"; }
run() { if [ -n "$DRY_RUN" ]; then log "dry run: $*"; else "$@"; fi; }

if ping -c 3 -W 2 -I wlan0 "$GATEWAY" >/dev/null 2>&1; then
  [ -s "$STATE" ] && log "router $GATEWAY answers again after $(cat "$STATE") failed checks"
  rm -f "$STATE"
  exit 0
fi

fails=$(( $(cat "$STATE" 2>/dev/null || echo 0) + 1 ))
echo "$fails" > "$STATE"
log "router $GATEWAY did not answer (failed check $fails)"
[ $((fails % EVERY)) -eq 0 ] || exit 0

# Odd attempts switch the radio off and on; even ones also reload the driver.
attempt=$((fails / EVERY))
log "restarting Wi-Fi, attempt $attempt"
run nmcli radio wifi off
run sleep 3
if [ $((attempt % 2)) -eq 0 ]; then
  run modprobe -r brcmfmac_wcc brcmfmac || run modprobe -r brcmfmac
  run sleep 3
  run modprobe brcmfmac
  run sleep 5
fi
# Always reached, whatever failed above: the radio must not be left off.
run nmcli radio wifi on
exit 0
