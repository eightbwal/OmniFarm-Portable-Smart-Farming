# OmniFarm: Portable Smart Farming

> **Sistem Kendali Dosing Nutrisi Hidroponik Portabel Berbasis Programmable Logic Controller (PLC)**
>
> Tugas Akhir *Capstone Design* — Program Studi Sarjana Teknik Elektro, Fakultas Matematika dan Ilmu Pengetahuan Alam (FMIPA), **Universitas Padjadjaran** (2026).

---

## Ringkasan Proyek

**OmniFarm: Portable Smart Farming** adalah purwarupa sistem kendali otomatis *dosing* nutrisi hidroponik portabel (*Nutrient Film Technique* / NFT) yang dirancang menggunakan arsitektur hibrida **PLC Easycon FX3U-32MR** dan *edge computing* **NVIDIA Jetson Nano**, lengkap dengan layar sentuh lokal **HMI Haiwell B7H (7 inci)** serta *dashboard* pemantauan & kontrol daring (**[omnifarm.site](https://omnifarm.site)**) dan notifikasi waktu nyata melalui **Bot Telegram OmniFarm Alert**.

Sistem ini memisahkan secara tegas **kendali lapangan deterministik** (PLC + HMI lokal, tetap berjalan penuh tanpa koneksi internet) dari **komputasi telemetri, kontrol jarak jauh, dan pencatatan basis data** (Jetson Nano + FastAPI + SQLite WAL + Cloudflare Tunnel), sehingga tahan terhadap interferensi elektromagnetik (EMI) beban pompa, pemadaman daya mendadak, maupun gangguan jaringan Wi-Fi.

Selain subsistem **Hidroponik NFT**, purwarupa OmniFarm juga direalisasikan secara terpadu bersama subsistem **Media Tanah** dalam satu panel kendali portabel beroda.

> [!IMPORTANT]
> **Sumber Kebenaran Repositori:** Seluruh kode website (`backend/`, `frontend/`), program ladder PLC aktif terbaru (**v7**), skrip operasional Jetson Nano (`jetson/`), dan pemetaan register pada repositori ini diambil langsung dari **sistem produksi yang berjalan di NVIDIA Jetson Nano** (diperbarui Desember 2026).

---

## Struktur Repositori

| Folder / File | Isi |
| :--- | :--- |
| [`docs/`](docs/) | Dokumentasi teknis lengkap per bagian (arsitektur, register, ladder v7, API, frontend, operasional). |
| [`plc/`](plc/) | Program **Ladder aktif terbaru (`easycon_fx3ue_v7_latest.txt`)**, riwayat evolusi `v1`–`v6`, dan panduan edit efisien. |
| [`backend/`](backend/) | Server **FastAPI** (polling Modbus TCP `:502` 5 Hz, kontrol MELSOFT/Easycon TCP `:5556`, SQLite WAL + jurnal JSONL, autentikasi *single-device*, supervisor Cloudflare Tunnel). |
| [`frontend/`](frontend/) | **Web Dashboard SPA** (`index.html`, modul `js/`, grafik Canvas, Digital Twin, kontrol manual real-time, ekspor laporan, aset logo & video). |
| [`jetson/`](jetson/) | Skrip operasional (`omnifarm-bot.py`, `omnifarm-watchdog.sh`, `omnifarm-notify.sh`, `omnifarm-event.py`), unit `systemd`, dan template konfigurasi `.example`. |

### Daftar Dokumentasi Teknis
1. [**01 — Arsitektur Sistem & Alur Komunikasi**](docs/01-arsitektur-dan-komunikasi.md) — Diagram arsitektur end-to-end, komunikasi **dua kanal PLC (`:502` & `:5556`)**, *sequence diagram*, dan topologi jaringan.
2. [**02 — Pemetaan Register PLC (Source of Truth)**](docs/02-pemetaan-register-plc.md) — Peta lengkap `X`, `Y`, `M`, `T`, `C`, dan `D` (sensor, setpoint, PID, filter, jadwal lampu `HH:MM:SS`, tanah).
3. [**03 — Logika Kontrol PLC & Ladder Terbaru (v7)**](docs/03-logika-kontrol-plc-ladder.md) — 14 blok logika ladder v7, tuning PID anti-overshoot, *auto-priming PI flow*, *post-dilution mixing lock*, dan riwayat v1→v7.
4. [**04 — Backend FastAPI, Basis Data, & API Reference**](docs/04-backend-dan-api.md) — Daftar seluruh endpoint REST, skema SQLite WAL *append-only*, dan mekanisme backup/restore.
5. [**05 — Frontend & Web Dashboard**](docs/05-frontend-dan-dashboard.md) — Modul JavaScript SPA dan alur integrasi ke API backend.
6. [**06 — Infrastruktur Jetson Nano, Layanan & Operasional**](docs/06-infrastruktur-dan-operasional.md) — Unit `systemd`, Bot Telegram, watchdog, web terminal (`ttyd`), dan panduan operasional.
7. [**07 — Live Digital Twin (Hidroponik NFT & Media Tanah)**](docs/07-digital-twin.md) — Arsitektur SVG interaktif, pemetaan elemen ↔ register PLC, animasi aliran/dosing, failsafe, layar penuh, dan modal jadwal Grow Light.

---

## Pemetaan Register PLC, HMI, dan Backend (Terkoreksi Sesuai Jetson Live)

> Format **32-bit float** pada Easycon FX3UE adalah **`FLOAT32` Little-Endian (CDAB)**.

| Parameter / Fungsi | Alamat PLC (FX3U-32MR) | Tipe Data | Keterangan Logika Aktif (Ladder v7 & Backend Live) |
| :--- | :--- | :--- | :--- |
| Emergency & Master | `X004`, `M10`, `M40`, `M100`, `M111` | Bit / Relay | `M10 = !X004 & !M100` (Hidro); `M40 = !X004 & !M111` (Tanah). Gating polling RS485-1/2. |
| Mode Manual-Only | `M25` (`M11`, `M19`, `M21`) | Bit Relay | `M25=ON`: sensor tetap membaca, semua feedback otomatis & jadwal mati. |
| Sensor pH Air (AD0) | `D800` → **`D840–D841`** | `FLOAT32` | `RD3A K0`; filter PID di `D1332` (slew ±0.15 + EMA 0.85/0.15); *glitch guard* `M174` (`2.5–11.5`). |
| Sensor TDS (RS485-2) | `D950` → **`D960`** | `INT16` | `ADPRW K1 H0003 H0000 K4 D950`; koreksi **`D960 = D950 - 125`** ppm; filter PID di `D1330`. |
| Sensor Suhu Air (AD2) | `D1000` → **`D1040–D1041`** | `FLOAT32` | `RD3A K2`, skala linear °C. |
| Flow Meter YF-S201 | `X000` (`C235`) → **`D1115–D1116`** | `FLOAT32` | `D1110 = max(0, C235 / 7.5)` tiap 1 s (`M280`); EMA 0.85/0.15 → `D1150` → `D1115`; interlock `M150` (`≥ 1.0 L/mnt`). |
| Float Switch Level | `X002` → `M256` / `M257` → `Y004` | Bit I/O | Debounce 5 s (`T14 K50`), pulsa isi ulang 3 s (`T15 K30`) / cooldown 20 s (`T16 K200`). |
| Pompa Sirkulasi (DA0) | `D1140`, `D1160`, `M131`, `M17` | INT / FLOAT | Auto-Priming Velocity PI (`SP=D1160=1.5 L/mnt`, `WR3A K0 D0 D1140`, `0..4095`). |
| Pompa AB Mix | **`Y000`** (Coil 0) | Bit Output | Time-Proportional PID (`T11` siklus 60 s, `T10` `0.5–3.0 s`, `M155`), manual `M14`, tahan `M11`. |
| Pompa pH Up | **`Y002`** (Coil 2) | Bit Output | Split-Range PID (`T21` siklus 75 s, `T20` `0.3–1.2 s`, `M175`), interlock `ANI Y003`, manual `M12`. |
| Pompa pH Down | **`Y003`** (Coil 3) | Bit Output | Split-Range PID (`T21` siklus 75 s, `T30` `0.3–1.2 s`, `M176`), interlock `ANI Y002`, manual `M13`. |
| Pompa Air / Pengenceran | **`Y004`** (Coil 4) | Bit Output | Pulsa pengenceran `M255` (2 s/60 s saat `D1330 > TDS_max + 20`), refill `M257`, mixing lock `M258` (45 s), manual `M16`. |
| Lampu Grow Light | **`Y001`** (Coil 1), `D1320–D1327` | Bit / INT16 | Jadwal **HH:MM:SS** (default `06:00:00–21:59:59`, dukung *overnight* `M242`), manual `M15`, tahan `M19` / `M2000`. |
| Setpoint TDS / pH | `D1300–D1301` (`D1200`), `D1310–D1313` (`D1240`) | INT16 / FLOAT | Disinkronkan live dua arah Web ↔ PLC via Easycon TCP `:5556`. |
| Subsistem Media Tanah | `D200/202/204` (`INT16`), `D340/440/540/640/740` (`FLOAT32`); `Y005–Y007`, `Y010` | INT / FLOAT / Bit | NPK & pH Tanah (RS485-1), Suhu Ruang (AD4), Pot 1–3 (`ADC_DRY=700`, `ADC_WET=350`, ambang `D544/644/744`), manual `M22–M24`, stop `M21`. |

Detail lengkap seluruh register internal, PID tuning, scratch register, dan timer ada di [`docs/02-pemetaan-register-plc.md`](docs/02-pemetaan-register-plc.md).

---

## Komunikasi & Tumpukan Perangkat Lunak (Software Stack)

- **PLC:** Easycon FX3U-32MR dengan **Ladder v7** (PID time-proportional anti-overshoot, *scan-synchronous pulse* `M280`/`M281`/`M282`, filter slew-rate + EMA terpisah untuk TDS & pH, *flow interlock* `M150`, *auto-priming PI flow*, jadwal lampu `HH:MM:SS`, dan *master manual-only mode* `M25`).
- **HMI Lokal:** Haiwell B7H 7 inci (1024×600) terhubung via serial SC-09, berfungsi penuh *offline*.
- **Edge Server & Backend (NVIDIA Jetson Nano):** FastAPI (port `8000`) dengan **dua kanal komunikasi ke PLC (`192.168.1.10`)**:
  - **Modbus TCP (`:502`)** — polling telemetri & coil pompa **5 Hz (0,2 detik)**.
  - **MELSOFT / Easycon TCP (`:5556`)** — baca/tulis bit kontrol manual (`Force ON/OFF`), mode `M`, setpoint `D`, dan sinkronisasi jadwal lampu.
- **Basis Data & Ketahanan Data:** SQLite mode **WAL** dengan trigger *append-only*, jurnal JSONL persisten, backup otomatis startup/per jam/harian, dan pemulihan otomatis pascamati daya.
- **Dashboard Web & Keamanan:** [omnifarm.site](https://omnifarm.site) via Cloudflare Tunnel dengan grafik tren HTML5 Canvas, Digital Twin, kontrol manual real-time, diagnostik kesehatan port sensor, ekspor laporan, autentikasi berbasis peran (admin & operator), pembatasan sesi tunggal (*single-device concurrency*, `HTTP 409`), batas inaktivitas 30 menit, dan *force-logout*.
- **Operasional & Notifikasi:** Bot Telegram **OmniFarm Alert** interaktif dengan antrean pesan persisten, watchdog otomatis tiap 15 detik, notifikasi shutdown terencana, dan web terminal `ttyd` (`terminal.omnifarm.site`).

---

## Identitas Tim & Pembimbing

| Peran | Nama | Identitas |
| :--- | :--- | :--- |
| Penulis / Subsistem Hidroponik & Panel Utama | Iqbal Lukmanul Khakim | NPM. 140910230012 |
| Anggota Tim / Subsistem Media Tanah | Teguh Wibisono | NPM. 140910230011 |
| Pembimbing 1 | Arjon Turnip, Ph.D. | NIP. 19740424 200312 1 007 |
| Pembimbing 2 | Nanang Rohadi, M.T., Ph.D. | NIP. 19671117 200012 1 002 |
| Ketua Program Studi Teknik Elektro | Prof. Dr. Eng. Darmawan Hidayat, M.T. | NIP. 19741215 200212 1 002 |

- **Institusi:** Program Studi Sarjana Teknik Elektro, FMIPA, Universitas Padjadjaran
- **Lokasi Pengujian:** Laboratorium Cogno-Technology and Artificial Intelligence, Universitas Padjadjaran
- **Tanggal Pengesahan Laporan:** Jatinangor, 17 Desember 2026
- **Komoditas Uji:** Pakcoy (*Brassica rapa* L. cv. Nauli F1) dengan formulasi AB Mix sayur daun komersial

---

## Hasil Pengujian & Evaluasi (Laporan Capstone)

### 1. Kalibrasi Sensor, Repeatability, dan Drift
| Parameter | Metode Pengujian | Galat Rata-Rata | Akurasi | Metrik Tambahan |
| :--- | :--- | :--- | :--- | :--- |
| **pH Air** | Kalibrasi 2 titik (buffer pH 4,00 & 6,86 pada 25 °C) | 0,1153 pH (2,39%) | **97,61%** | RMSE 0,1173 pH; U95 ±0,24 pH; drift +0,00004 pH/hari (R² ≈ 0) |
| **TDS** | Komparasi 6 titik (236–1.415 ppm) vs TDS meter standar | 17,0 ppm (1,91%) | **98,09%** | Linearitas R² = 0,9994; RMSE 24,14 ppm; U95 ±48,28 ppm |
| **Suhu Air** | Komparasi 5 titik vs termometer digital standar | 0,42 °C (1,94%) | **98,06%** | RMSE 0,51 °C; U95 ±1,18 °C; drift −0,0038 °C/hari |
| **Debit Air** | Pencacahan pulsa HSC `C235` tiap 1 detik (YF-S201) | — | — | Rata-rata 2,76 ± 0,27 L/mnt; drift +0,0026 L/mnt/hari |

### 2. Pengujian Lapangan 14 Hari (17–30 November 2026)
Total **4.084 sampel valid** per parameter (0 data hilang, 0 data dihapus): **Minggu 1** (2.064 sampel, target TDS 500–800 ppm) dan **Minggu 2** (2.020 sampel, target TDS 800–1.100 ppm). Target pH: 5,50–6,50; suhu air: 18,0–30,0 °C; debit air: 1,00–3,00 L/mnt.

- **Kepatuhan Suhu Air:** **100,00%** (rata-rata 25,56 ± 1,39 °C)
- **Kepatuhan Debit Air:** **98,14%** (rata-rata 2,76 ± 0,27 L/mnt)
- **Kepatuhan pH Air:** **88,81%** (rata-rata 6,08 ± 0,26 pH)
- **Kepatuhan TDS:** **83,74%** (Minggu 1: 683,61 ± 107,67 ppm / 84,40%; Minggu 2: 950,14 ± 118,11 ppm / 83,07%)

### 3. Kinerja Aktuator (49/49 Siklus Pompa Otomatis Berhasil)
| Aktuator (Register) | Siklus (Total Durasi) | Rise / Settling | Homogenisasi | Estimasi Konsumsi 14 Hari |
| :--- | --- | --- | --- | --- |
| AB Mix (`Y000`) | 18× (672 dtk) | 35,2 / 14,2 mnt | 13,59 mnt | ~504,0 mL (36,0 mL/hari) |
| pH Up (`Y002`) | 13× (205 dtk) | 45,4 / 25,1 mnt | 24,82 mnt | ~76,9 mL (5,5 mL/hari) |
| pH Down (`Y003`) | 9× (100 dtk) | 31,3 / 16,1 mnt | 15,96 mnt | ~37,5 mL (2,7 mL/hari) |
| Air Baku Tandon (`Y004`) | 9× (1.410 dtk) | 31,7 / 29,1 mnt | 26,47 mnt | 188,0–250,7 L efektif (13,4–17,9 L/hari) |

### 4. Keandalan Operasi & Integritas Data (159,54 Jam Log Produksi)
Diaudit dari basis data `omnifarm_logs.db` (**75.718 baris** data sensor dan **26.385 log** `system_events`, 25 November–2 Desember 2026):

| Subsistem / Layanan | Insiden | Downtime | Uptime | MTBF / MTTR |
| :--- | --- | --- | --- | --- |
| Modbus TCP (PLC–Jetson) | 2 kali | 24,47 mnt | **99,74%** | 79,57 jam / 12,23 mnt |
| Wi-Fi Captive Portal | 366 kali | 2,48 jam | **98,44%** | 25,75 mnt / 24,4 dtk |
| Cloudflare Tunnel | 3 restart | < 1 mnt | **> 99,90%** | 53,18 jam / < 15 dtk |
| SQLite (Uji 24 Jam, 4 Hari) | 1 hilang | 5 mnt | **99,91%** | 96,00 jam / otomatis |
| **Kendali Lokal PLC & HMI** | **0 gagal** | **0 mnt** | **100,00%** | **Mandiri tanpa jaringan** |
