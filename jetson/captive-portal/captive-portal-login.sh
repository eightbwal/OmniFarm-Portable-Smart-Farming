#!/usr/bin/env bash
# Jaga koneksi UnpadAccess tetap tersambung dan memiliki akses internet.
# Tidak membuka halaman captive portal dan tidak mengirim username/password.
set -uo pipefail

PREFERRED_WIFI="UnpadAccess"
CHECK_INTERVAL=10
NMCLI_WAIT=10
LOCK_FILE="/tmp/captive-portal-login.lock"

log() { printf '[%s] [WIFI] %s\n' "$(date +'%Y-%m-%d %H:%M:%S')" "$*"; }

touch "$LOCK_FILE" 2>/dev/null || true
exec 200<"$LOCK_FILE" 2>/dev/null || true
if ! flock -n 200 2>/dev/null; then
  exit 0
fi

if ! command -v nmcli >/dev/null 2>&1; then
  log "nmcli tidak tersedia; tidak dapat menjaga koneksi Wi-Fi."
  exit 1
fi

current_ssid() {
  if command -v iwgetid >/dev/null 2>&1; then
    iwgetid -r 2>/dev/null || true
  fi
}

has_internet() {
  local code
  code="$(curl -sS --connect-timeout 3 --max-time 5 -o /dev/null \
    -w '%{http_code}' http://connectivitycheck.gstatic.com/generate_204 2>/dev/null || true)"
  [ "$code" = "204" ] && return 0
  ping -c 1 -W 2 1.1.1.1 >/dev/null 2>&1 && return 0
  ping -c 1 -W 2 8.8.8.8 >/dev/null 2>&1 && return 0
  return 1
}

while true; do
  ssid="$(current_ssid)"

  if [ -n "$ssid" ] && [ "$ssid" != "$PREFERRED_WIFI" ]; then
    log "Wi-Fi lain aktif ('$ssid'); tidak mengubah jaringan."
    exit 0
  fi

  if [ "$ssid" != "$PREFERRED_WIFI" ]; then
    log "Mencoba menyambungkan ke $PREFERRED_WIFI..."
    nmcli --wait "$NMCLI_WAIT" connection up id "$PREFERRED_WIFI" >/dev/null 2>&1 || true
    sleep 2
    ssid="$(current_ssid)"
    if [ -n "$ssid" ] && [ "$ssid" != "$PREFERRED_WIFI" ]; then
      log "Wi-Fi lain aktif ('$ssid'); tidak mengubah jaringan."
      exit 0
    fi
  fi

  if [ "$ssid" = "$PREFERRED_WIFI" ] && has_internet; then
    log "$PREFERRED_WIFI tersambung dan akses internet tersedia."
    sleep "$CHECK_INTERVAL"
    continue
  fi

  log "$PREFERRED_WIFI belum memiliki akses internet; mencoba aktivasi ulang."
  if [ "$ssid" = "$PREFERRED_WIFI" ]; then
    nmcli --wait "$NMCLI_WAIT" connection up id "$PREFERRED_WIFI" >/dev/null 2>&1 || true
  fi
  sleep "$CHECK_INTERVAL"
done
