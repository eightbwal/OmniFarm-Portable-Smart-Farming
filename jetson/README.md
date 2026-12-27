# Infrastruktur Jetson Nano

Skrip operasional, unit `systemd`, dan template konfigurasi (tanpa kredensial) dari Jetson Nano produksi:

- `scripts/` — disalin dari `/usr/local/bin/omnifarm-*`
- `systemd/` — disalin dari `/etc/systemd/system/omnifarm*`
- `config/` — template `.example` untuk Telegram, Cloudflare Tunnel, dan environment backend

Dokumentasi lengkap tersedia di [`docs/06-infrastruktur-dan-operasional.md`](../docs/06-infrastruktur-dan-operasional.md).
