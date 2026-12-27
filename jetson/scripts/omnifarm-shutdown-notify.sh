#!/bin/bash
# Menyimpan dan mengirim waktu mulai shutdown/restart terencana OmniFarm
set -u
STATE_DIR="/var/lib/omnifarm-watchdog"
mkdir -p "$STATE_DIR"

stamp=$(date +%s)
printf '%s\n' "$stamp" > "$STATE_DIR/last_clean_shutdown"
when=$(date -d "@$stamp" '+%d/%m/%Y %H:%M:%S WIB' 2>/dev/null || date)

# Catat event lokal ke database SQLite & antrean Telegram
/usr/local/bin/omnifarm-event.py record \
  --cat JETSON \
  --type SHUTDOWN \
  --status INFO \
  --title "Jetson Shutdown / Restart Terencana" \
  --details "Sistem hardware Jetson sedang dimatikan / di-reboot. Layanan web dan komunikasi berhenti." \
  --notify >/dev/null 2>&1 || true

# Mencoba flush cepat ke Telegram jika jaringan masih terhubung
/usr/local/bin/omnifarm-notify.sh --drain >/dev/null 2>&1 || true

exit 0
