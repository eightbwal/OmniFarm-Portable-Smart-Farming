# 04 — Backend FastAPI, Basis Data, & API Reference

Backend berada di folder [`backend/`](../backend/) dan dijalankan sebagai service `omnifarm.service` (`uvicorn` pada `0.0.0.0:8000`).

---

## 1. Struktur Modul Backend

| File | Tanggung Jawab |
| :--- | :--- |
| `config.py` | Konstanta lingkungan (`OMNIFARM_*`), `REGISTER_MAP` (12 sensor), `PUMP_REGISTER_MAP` (`Y000`–`Y010`), kalibrasi ADC tanah (`ADC_DRY=700.0`, `ADC_WET=350.0`), `LIVE_POLL_SEC=0.2`, `DB_SAVE_INTERVAL_SEC=300`, `SESSION_TIMEOUT_SEC=1800`. |
| `main.py` | Aplikasi FastAPI, seluruh endpoint REST, CORS, GZip, cache headers, HTTP Range streaming (206 Partial Content) untuk video login mobile/iOS, serta task latar `poll_plc_loop()` & `grow_light_schedule_loop()`. |
| `plc_reader.py` | Polling **Modbus TCP `:502`** @ 5 Hz, decoding `INT16` / `FLOAT32 CDAB`, konversi ADC tanah terbalik, deteksi transisi aktivasi pompa (`0→1` / `1→0`), dan diagnostik kesehatan port sensor (`get_sensor_port_health()`). |
| `plc_manual_control.py` | Klien **MELSOFT/Easycon TCP `:5556`** dengan shared socket + lock: baca status bit `X/Y/M` (`E00`), tulis register `D` (`E10`), Force ON/OFF atomik (`7`/`8`), kontrol manual aktuator, mode `M11`/`M19`/`M21`/`M25`/`M100`/`M111`, baca/tulis setpoint, serta sinkronisasi jadwal lampu Grow Light. |
| `database.py` | SQLite mode **WAL**, trigger *append-only* pada `sensor_logs`, jurnal JSONL (`omnifarm_sensor_logs_backup.jsonl`), *auto-restore*, backup harian & per jam, manajemen pengguna, dan sesi tunggal (*single-device concurrency*). |
| `notifier.py` | Pencatatan `system_events` lokal dan *enqueue* notifikasi ke `/var/lib/omnifarm-notify/queue` (base64 atomic write) dengan pemicu `omnifarm-notify.sh --drain`. |
| `tunnel.py` | Supervisor `cloudflared` (`omnifarm.site` & `terminal.omnifarm.site`), *health check* metrics `127.0.0.1:20241/ready`, deteksi internet via `connectivitycheck.gstatic.com/generate_204`, dan *exponential backoff restart*. |

---

## 2. Daftar Lengkap Endpoint API

### Sistem & Telemetri
| Method | Endpoint | Keterangan |
| :--- | :--- | :--- |
| `GET` | `/health` | Health check backend (`{"status": "ok", "service": "omnifarm"}`). |
| `GET` | `/api/tunnel-url` | Mengembalikan URL publik aktif (`https://omnifarm.site`). |
| `GET` | `/api/sensors` | Nilai 12 parameter sensor terbaru (`no-store`). |
| `GET` | `/api/plc-status` | Status koneksi PLC, mode simulasi, state coil pompa, dan daftar pompa aktif. |
| `GET` | `/api/sensor-health` | Diagnostik kesehatan port untuk setiap sensor (`connected`, `suspect`, `disconnected`, `idle`, `offline`). |
| `GET` | `/api/state` | State terpusat: pengguna (tanpa password), sesi aktif, interval DB, `thresholds`, `flow_target`, `actuator_control_mode`, catatan operasional. |

### Autentikasi & Sesi Tunggal (Single-Device Concurrency)
| Method | Endpoint | Keterangan |
| :--- | :--- | :--- |
| `POST` | `/api/auth/login` | Login akun. Menolak login ganda dengan **`HTTP 409`** (`ACCOUNT_ALREADY_LOGGED_IN`) jika sesi lain masih aktif dalam batas `SESSION_TIMEOUT_SEC` (1800 s). |
| `POST` | `/api/auth/verify-session` | Memvalidasi `session_token` dan memperbarui `last_heartbeat`. |
| `POST` | `/api/auth/heartbeat` | Menjaga sesi tetap hidup. |
| `POST` | `/api/auth/logout` | Menghapus sesi aktif dan mencatat event `LOGOUT`. |
| `POST` | `/api/auth/force-logout` | Khusus **Admin**: memutus paksa sesi pengguna lain. |
| `GET` | `/api/auth/active-sessions` | Daftar sesi yang sedang aktif. |

### Pengaturan, Riwayat Sensor, & Riwayat Pompa
| Method | Endpoint | Keterangan |
| :--- | :--- | :--- |
| `POST` | `/api/state/users` | Memperbarui daftar akun pengguna (menjaga password lama jika tidak diubah). |
| `POST` | `/api/state/settings` | Memperbarui interval simpan DB, catatan operasional, dan `thresholds` (otomatis disinkronkan ke register PLC). |
| `GET` | `/api/history` | Query histori `sensor_logs` berdasarkan tanggal, jam, `param_id`, dan `limit`. |
| `GET` | `/api/history/dates` | Daftar tanggal unik yang tersedia beserta jumlah barisnya. |
| `GET` | `/api/history/count` | Menghitung total baris sesuai filter tanggal, jam, dan parameter. |
| `GET` | `/api/pump-history` | Query `pump_activation_logs` (waktu mulai/selesai, durasi, nilai awal/akhir, register). |

### Kontrol Manual Aktuator, Mode, & Setpoint PLC (`:5556`)
| Method | Endpoint | Keterangan |
| :--- | :--- | :--- |
| `GET` | `/api/manual-control/status` | Snapshot real-time seluruh aktuator (`hidroponik`, `tanah`, `lampu`), `safety`, dan `modes`. Mendukung `?refresh=1`. |
| `POST` | `/api/manual-control/actuator` | Menyalakan/mematikan aktuator (`session_token`, `actuator_id`, `state`). |
| `POST` | `/api/manual-control/mode` | Mengubah mode: `hydro_auto_inhibit` (`M11`), `soil_stop_all` (`M21`), `light_auto_inhibit` (`M19`), `manual_only_mode` (`M25`), `system_emergency_off` (`M100`+`M111`), `all_manual_off`. |
| `GET` | `/api/manual-control/setpoints` | Membaca setpoint & jadwal lampu aktif langsung dari register `D` PLC. |
| `POST` | `/api/manual-control/setpoints` | Menulis setpoint TDS, pH, target debit, jadwal lampu `HH:MM:SS`, dan ambang kelembapan tanah langsung ke PLC + menyinkronkan ke SQLite. |

### Profil & Aset Media
| Method | Endpoint | Keterangan |
| :--- | :--- | :--- |
| `POST` | `/api/profile/photo` | Unggah foto profil (PNG/JPG/WEBP, maks 3 MB). |
| `DELETE` | `/api/profile/photo` | Hapus foto profil. |
| `GET` | `/api/profile/photo/{user_id}` | Sajikan foto profil pengguna. |
| `GET/HEAD` | `/login-intro*.mp4`, `/login-outro*.mp4` | Video animasi login dengan dukungan `Range` (`206 Partial Content`). |

---

## 3. Skema Basis Data SQLite (`omnifarm_logs.db`)

- `sensor_logs` — *append-only* (dilindungi trigger `prevent_sensor_log_delete` & `prevent_sensor_log_update`) + unique index `(timestamp_iso, param_id)`.
- `pump_activation_logs` — waktu mulai/selesai, durasi, nilai sensor awal/akhir, `pump_register`, dan `valve_register`.
- `system_events` — audit insiden & kejadian (`PLC`, `TUNNEL`, `AUTH`, `SETTINGS`, `PLC_MANUAL`, `SERVER`, `JETSON`, `WIFI`).
- `app_users` — akun admin/operator.
- `app_settings` — konfigurasi key-value JSON (`thresholds`, `flow_target`, `actuator_control_mode`, interval DB, catatan operasional, status lampu pra-E-Stop).
- `active_sessions` — satu baris per `user_id` untuk penegakan *single-device login* (dibersihkan saat server startup).
