# Backend OmniFarm (FastAPI)

Kode backend produksi yang berjalan di NVIDIA Jetson Nano (`/home/farming/Dokumen/Web_Data/backend/`).

## Menjalankan Secara Lokal / Simulasi
```bash
OMNIFARM_SIMULATION_MODE=true python3 main.py
```

## Catatan Keamanan Publik
Pada salinan repositori ini:
- `database.py`: password default awal memakai `OMNIFARM_DEFAULT_ADMIN_PASSWORD` / `OMNIFARM_DEFAULT_OPERATOR_PASSWORD`.
- `tunnel.py`: `TUNNEL_ID` memakai `OMNIFARM_TUNNEL_ID`.

Dokumentasi lengkap endpoint & arsitektur tersedia di [`docs/04-backend-dan-api.md`](../docs/04-backend-dan-api.md).
