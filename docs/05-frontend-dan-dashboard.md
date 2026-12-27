# 05 — Frontend & Web Dashboard

Antarmuka web berada di folder [`frontend/`](../frontend/) dan disajikan langsung oleh FastAPI (`/` dan `/js/`). Aplikasi dirancang sebagai SPA ringan tanpa proses *build* yang berat (vanilla HTML/CSS/JS + HTML5 Canvas), responsif untuk desktop maupun ponsel.

---

## 1. Struktur File Frontend

| File | Fungsi Utama |
| :--- | :--- |
| `index.html` | Kerangka utama seluruh halaman dashboard, login overlay, modal kontrol manual, digital twin, riwayat, ekspor laporan, dan pengaturan. |
| `js/app.js` | Inisialisasi aplikasi, navigasi antar tab, polling berkala `/api/sensors`, `/api/sensor-health`, `/api/plc-status`, `/api/state`, serta manajemen interval penyimpanan DB. |
| `js/auth.js` | Autentikasi login/logout, *heartbeat* sesi, penanganan konflik `HTTP 409` (single-device), unggah/hapus foto profil, manajemen akun admin, dan *force-logout*. |
| `js/data.js` | Definisi metadata 12 parameter sensor, satuan, warna tema, dan batas default. |
| `js/charts.js` | Grafik tren HTML5 Canvas, indikator status deteksi port sensor (`/api/sensor-health`), dan sinkronisasi setpoint dari grafik/panel. |
| `js/digital_twin.js` | Visualisasi *Digital Twin* panel & instalasi OmniFarm serta pengaturan setpoint/jadwal lampu langsung ke `/api/manual-control/setpoints`. Dokumentasi lengkap tersedia di [`07-digital-twin.md`](07-digital-twin.md). |
| `js/manual_control.js` | Panel kontrol manual aktuator real-time (`Y000`–`Y010`), switch mode **Auto / Manual (`M25`)**, kontrol grup hidroponik/tanah/lampu, dan tombol **Emergency Off**. |
| `js/export.js` | Pembuatan & ekspor laporan data sensor dan riwayat aktivasi pompa berdasarkan rentang tanggal/jam/parameter. |
| `js/i18n.js` | Dukungan terjemahan / label antarmuka. |
| `logo*.png`, `login-*.mp4`, `js/assets/*` | Logo OmniFarm & Lab CTAI serta animasi video/WebP untuk transisi login/logout (desktop & mobile). |

---

## 2. Alur Integrasi Frontend ↔ Backend

- **Pemantauan Live:**
  - `GET /api/sensors` & `GET /api/sensor-health` untuk nilai 12 parameter + status port sensor (`Terpasang`, `Periksa Port`, `Port Lepas`, `Standby`, `PLC Terputus`).
  - `GET /api/plc-status` untuk indikator koneksi PLC & aktuator yang sedang menyala.
  - `GET /api/state` untuk sinkronisasi `thresholds`, interval log, dan daftar sesi aktif.
- **Kontrol Real-Time:**
  - `GET /api/manual-control/status` untuk membaca status aktual coil `Y` & mode `M`.
  - `POST /api/manual-control/actuator` untuk toggle pompa/valve/lampu dengan token sesi terverifikasi.
  - `POST /api/manual-control/mode` untuk mengubah mode kontrol (`manual_only_mode`, `hydro_auto_inhibit`, `soil_stop_all`, `light_auto_inhibit`, `system_emergency_off`, `all_manual_off`).
  - `GET/POST /api/manual-control/setpoints` untuk membaca dan menulis setpoint TDS, pH, target debit, jadwal lampu `HH:MM:SS`, dan kelembapan tanah.
- **Keamanan Sesi:**
  - Semua permintaan kontrol/setpoint menyertakan `session_token`.
  - Heartbeat berkala menjaga sesi aktif; jika perangkat lain login dengan akun yang sama, backend menolak dengan `HTTP 409`.
