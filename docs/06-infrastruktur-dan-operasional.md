# 06 — Infrastruktur Jetson Nano, Layanan & Operasional

Seluruh layanan produksi berjalan di **NVIDIA Jetson Nano** melalui `systemd`. Salinan file unit dan skrip (tanpa kredensial/rahasia) tersedia di folder [`jetson/`](../jetson/).

---

## 1. Daftar Layanan `systemd`

| Unit Service / Timer | Fungsi |
| :--- | :--- |
| `omnifarm.service` | Menjalankan backend FastAPI, static frontend, polling PLC, dan supervisor Cloudflare Tunnel (`python3 backend/main.py`). |
| `omnifarm-bot.service` | Daemon **Bot Telegram OmniFarm** interaktif (`/status`, `/sensor`, `/pompa`, `/jaringan`, `/sistem`, `/insiden`, `/database`, `/sesi`, `/help`). |
| `omnifarm-notify-queue.service` + `.timer` | Mengirim ulang antrean notifikasi Telegram (`/var/lib/omnifarm-notify/queue`) setiap 5–10 detik bila jaringan pulih (*offline-resilient*). |
| `omnifarm-shutdown-notify.service` | Mencatat & mengirim notifikasi saat Jetson dimatikan/di-reboot secara terencana (membedakan dengan mati listrik mendadak). |
| `omnifarm-terminal.service` | Web Terminal jarak jauh berbasis `ttyd` (`127.0.0.1:7681`) yang diekspos aman ke `https://terminal.omnifarm.site` melalui Cloudflare Tunnel. |
| `omnifarm-watchdog.service` + `.timer` | Memeriksa kesehatan backend (`:8000`), terminal (`:7681`), Cloudflare Tunnel (`/tmp/cloudflared.log`), jaringan Wi-Fi/gateway, dan koneksi PLC (`192.168.1.10:502`) setiap 15 detik. |

---

## 2. File Konfigurasi & Keamanan (Tidak Di-commit ke Git)

Salin contoh file di [`jetson/config/`](../jetson/config/) ke lokasi produksi dan isi nilainya secara lokal:

1. **Telegram Bot:** `jetson/config/omnifarm-telegram.conf.example` → `/etc/omnifarm-telegram.conf` (`chmod 640 root:farming`).
2. **Cloudflare Tunnel:** `jetson/config/cloudflared.config.example.yml` → `~/.cloudflared/config.yml` (bersama file kredensial tunnel JSON).
3. **Web Terminal Password:** `/etc/omnifarm-terminal.pass` (dibaca oleh `omnifarm-terminal.service`).
4. **Environment Variables Backend:** lihat `jetson/config/omnifarm.env.example` (termasuk password default awal admin/operator & `OMNIFARM_TUNNEL_ID`).

---

## 3. Perintah Operasional Harian

```bash
# Cek status seluruh layanan OmniFarm
sudo systemctl status omnifarm omnifarm-bot omnifarm-terminal

# Restart backend setelah update kode
sudo systemctl restart omnifarm.service

# Pantau log backend secara real-time
journalctl -u omnifarm.service -f

# Pantau log watchdog & notifikasi
journalctl -t omnifarm-watchdog -n 50 --no-pager

# Cek status Cloudflare Tunnel lokal
curl -s http://127.0.0.1:20241/ready
```
