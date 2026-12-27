# Infrastruktur Jetson Nano

Skrip operasional, auto-login captive portal, unit `systemd`, dan template konfigurasi (tanpa kredensial) dari Jetson Nano produksi:

- `scripts/` — disalin dari `/usr/local/bin/` (`omnifarm-bot.py`, `omnifarm-event.py`, `omnifarm-notify.sh`, `omnifarm-shutdown-notify.sh`, `omnifarm-watchdog.sh`, `wifi-keepalive.sh`, `wifi-switch`)
- `captive-portal/` — skrip auto-login Wi-Fi captive portal (`captive-portal-login.sh`) dan template `.env.example`
- `systemd/` — seluruh unit service/timer (`omnifarm*`, `captive-portal-login*`, `cloudflared-update*`)
- `config/` — template `.example` untuk Telegram, Cloudflare Tunnel, dan environment backend

Dokumentasi lengkap tersedia di [`docs/06-infrastruktur-dan-operasional.md`](../docs/06-infrastruktur-dan-operasional.md).
