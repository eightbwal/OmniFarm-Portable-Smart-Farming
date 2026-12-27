# OmniFarm: Portable Smart Farming

> **Sistem Kendali Dosing Nutrisi Hidroponik Portabel Berbasis Programmable Logic Controller (PLC)**
>
> Tugas Akhir *Capstone Design* — Program Studi Sarjana Teknik Elektro, Fakultas Matematika dan Ilmu Pengetahuan Alam (FMIPA), **Universitas Padjadjaran** (2026).

---

## Ringkasan Proyek

**OmniFarm: Portable Smart Farming** adalah purwarupa sistem kendali otomatis *dosing* nutrisi hidroponik portabel (*Nutrient Film Technique* / NFT) yang dirancang menggunakan arsitektur hibrida **PLC Easycon FX3U-32MR** dan *edge computing* **NVIDIA Jetson Nano**, lengkap dengan layar sentuh lokal **HMI Haiwell B7H (7 inci)** serta *dashboard* pemantauan daring (**[omnifarm.site](https://omnifarm.site)**) dan notifikasi waktu nyata melalui **Bot Telegram OmniFarm Alert**.

Sistem ini memisahkan secara tegas **kendali lapangan deterministik** (PLC + HMI lokal, tetap berjalan penuh tanpa koneksi internet) dari **komputasi telemetri dan pencatatan basis data** (Jetson Nano + FastAPI + SQLite WAL + Cloudflare Tunnel), sehingga tahan terhadap interferensi elektromagnetik (EMI) beban pompa, pemadaman daya mendadak, maupun gangguan jaringan Wi-Fi.

Selain subsistem **Hidroponik NFT** yang menjadi fokus utama laporan ini, purwarupa OmniFarm juga direalisasikan secara terpadu bersama subsistem **Media Tanah** dalam satu panel kendali portabel beroda.

---

## Identitas Tim & Pembimbing

| Peran | Nama | Identitas |
| --- | --- | --- |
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

## Latar Belakang & Tujuan

### Masalah yang Diselesaikan
Pertumbuhan populasi global menuntut peningkatan produksi pangan di tengah keterbatasan lahan produktif dan sumber daya air tawar. Hidroponik sirkulasi tertutup mampu menghemat air hingga ~90% dibanding budidaya tanah konvensional, tetapi kestabilan parameter larutan nutrisi (TDS, pH, suhu, dan debit) sering terganggu oleh serapan tanaman, evaporasi, serta perubahan cuaca. Banyak purwarupa terdahulu memakai mikrokontroler (ESP32) atau SBC tunggal (Raspberry Pi) yang rentan terhadap derau peralihan (*switching noise*) / EMI dari pompa dan relai serta bergantung pada koneksi internet.

### Tujuan Operasional
1. Mengendalikan pemberian nutrisi hidroponik secara otomatis dan presisi sesuai kondisi aktual larutan.
2. Mengefisienkan pemakaian air dan pekatan nutrisi sekaligus mengurangi intervensi manual operator.
3. Menghasilkan respons kendali yang konsisten dan andal untuk menjaga kestabilan kondisi budidaya.
4. Mewujudkan perangkat yang ringkas, aman, dan portabel untuk penerapan lapangan maupun sarana praktikum otomasi pertanian presisi.

---

## Arsitektur Sistem

Sistem dibangun dengan empat subsistem utama dalam satu rangkaian kendali lingkar tertutup:

1. **Subsistem Akuisisi Data Sensor** — Membaca pH air, TDS (Modbus RTU RS485), suhu air (RTD PT100), debit aliran sirkulasi (YF-S201), dan ketinggian air tandon (*float switch*).
2. **Subsistem Pengolahan Data & Kendali** — PLC Easycon FX3U-32MR mengevaluasi pembacaan sensor terhadap rentang target budidaya dan mengaktifkan pompa Nutrisi A, Nutrisi B, pH Up, pH Down, serta pompa air tandon melalui modul relai 12 V, sekaligus mengatur kecepatan pompa sirkulasi (analog 0–10 V).
3. **Subsistem Komunikasi** — Jaringan LAN berkabel melalui Ethernet *switch* (TP-Link LS1005) menghubungkan PLC, HMI, Jetson Nano, dan router Wi-Fi; Modbus RTU RS485 untuk sensor TDS; serial SC-09 untuk PLC–HMI; Modbus TCP (port 502) untuk PLC–Jetson Nano; serta Cloudflare Tunnel untuk akses publik.
4. **Subsistem Antarmuka Pengguna & Monitoring** — Layar sentuh lokal HMI Haiwell B7H (27 variabel SCADA, penuh *offline*), *dashboard* web real-time [omnifarm.site](https://omnifarm.site) dengan autentikasi *single-device* berbasis peran (admin/operator), dan Bot Telegram OmniFarm Alert.

### Pemilihan Platform Kendali
Berdasarkan matriks evaluasi 8 kriteria teknis terhadap mikrokontroler, SBC, dan PLC:
- **Mikrokontroler (ESP32):** 4/8 kriteria
- **Single-Board Computer (Raspberry Pi):** 3/8 kriteria
- **PLC (Easycon FX3U-32MR):** **6/8 kriteria** — unggul pada eksekusi deterministik, ketahanan EMI, isolasi optokopler bawaan pada I/O, ketahanan terhadap pemadaman daya mendadak, dan operasi kontinu 24/7. Keterbatasan komputasi basis data/web diatasi dengan arsitektur hibrida bersama NVIDIA Jetson Nano.

---

## Desain Perangkat Keras & Mekanis

- **Dimensi Panel Kendali:** Tinggi 400 mm × Lebar 300 mm × Kedalaman 150 mm, boks baja beroda putar berpengunci dan pegangan atas untuk portabilitas.
- **Konektor Lapangan:** Konektor *aviation plug* kedap air (2-pin, 3-pin, 4-pin) di sisi panel agar sensor dan aktuator mudah dilepas-pasang.
- **Pembagian 3 Zona Vertikal Internal (Reduksi EMI):**
  - **Zona Atas:** Blok terminal, *buck converter* LM2596, catu daya DIN rail 24 VDC & 12 VDC, serta MCB 2 A.
  - **Zona Tengah:** NVIDIA Jetson Nano, adaptor Wi-Fi USB, transmiter RS485 TDS, dan PLC Easycon FX3U-32MR.
  - **Zona Bawah:** *Switch* Ethernet TP-Link LS1005, modul DMS sensor pH, konverter 4–20 mA, transmiter PT100, serta 9 relai Omron MY2N 12 V 5 A, dilengkapi kipas pendingin samping.
- **Instalasi Hidroponik NFT:** Rangka baja ringan 4 tingkat talang bertingkat (*cascading*) dengan kanopi polikarbonat transparan, 4 lampu LED pertumbuhan 50 W (jadwal otomatis RTC 06.00–21.59 WIB), reservoir 70 L (volume kerja 50–60 L), serta 4 botol pekatan (Nutrisi A, Nutrisi B, pH Up, pH Down) dengan selang silikon *food-grade* 2×4 mm.
- **Catu Daya & Proteksi:** Suplai AC 220 V melewati MCB 2 A menuju PSU 24 VDC (PLC), PSU 12 VDC 10 A (pompa), dan PSU 12 VDC 5 A (instrumentasi & Jetson Nano) dengan sekring 1 A/2 A terpisah serta tombol *emergency stop* NC (`X004`).

---

## Pemetaan Register PLC, HMI, dan Backend

| Parameter / Fungsi | Alamat & Timer PLC (FX3U-32MR) | Tipe Data | Variabel HMI & Keterangan Logika |
| --- | --- | --- | --- |
| Emergency & Master | `X004`, `M10`, `M40`, `M100`, `M111` | Bit / Relay | Interlock darurat; `PowerHidro` & `PowerTanah` |
| Sensor pH Air (AD0) | `D800` → `D840–D841` | `FLOAT32` | `pHHidro` (`RD3A K0`, skala linear 0–14 pH) |
| Sensor TDS (RS485-2) | `D950` → `D960` | `INT16` | `TDSHidro` (`ADPRW K1 H3`, koreksi offset −100 ppm) |
| Sensor Suhu (AD2) | `D1000` → `D1040–D1041` | `FLOAT32` | `SuhuHidro` (`RD3A K2`, skala linear °C) |
| Flow Meter YF-S201 | `X000` (`C235`) → `D1115–D1116` | `FLOAT32` | `DebitHidro` (`DEDIV E7.5`, *latch* `M8013` 1 dtk) |
| Float Switch Level | `X002` & `M16` → `Y004` | Bit I/O | Deteksi air surut & `Pompa_AirTandon` |
| Pompa Sirkulasi (DA0) | `D1140`, `M17`, `M18` | INT / Relay | `Kecepatan_Aliran` (`WR3A` 0–10 V), status `M18` |
| Pompa AB Mix | `Y000` (`T10`/`T11`: 5s/30s) | Bit Output | Dosing *pulse-pause* otomatis & manual (`M14`) |
| Pompa pH Up | `Y002` (`T20`/`T21`: 3s/15s) | Bit Output | Interlock NC `Y003` & manual (`M12`) |
| Pompa pH Down | `Y003` (`T30`/`T31`: 3s/15s) | Bit Output | Interlock NC `Y002` & manual (`M13`) |
| Pompa Tandon | `Y004` (Coil 4) | Bit Output | Pengenceran TDS tinggi & pengisian `X002` |
| Lampu Pertumbuhan | `Y001`, `D8013–D8015` → `D2200` | Bit / RTC | Otomatis 06.00–21.59 WIB; *override* `M2000` |
| Subsistem Media Tanah | `D200–D740`; `Y005–Y007`, `Y010` | INT / FLOAT | NPK, `pHTanah`, Suhu, Pot 1–3, Valve `M22–M24` |

---

## Tumpukan Perangkat Lunak (Software Stack)

- **PLC:** Program Ladder modular (GX Works2) pada Easycon FX3U-32MR dengan logika *pulse-pause*, *interlock* saling kunci pH Up/Down, *retry* komunikasi Modbus RTU, penjadwalan RTC lampu pertumbuhan, dan *emergency stop* utama.
- **HMI Lokal:** Haiwell B7H 7 inci (1024×600) terhubung via serial SC-09 dengan 27 variabel SCADA, berfungsi penuh *offline* (halaman utama terpadu + halaman kontrol manual hidroponik).
- **Edge Server & Backend (NVIDIA Jetson Nano):** FastAPI (port 8000) dengan *polling* Modbus TCP (`192.168.1.10:502`) sebesar **5 Hz (0,2 detik)**.
- **Basis Data & Ketahanan Data:** SQLite mode **Write-Ahead Logging (WAL)**, jurnal JSONL, cadangan otomatis per jam dan harian, serta pemulihan otomatis pascamati daya.
- **Dashboard Web & Keamanan:** [omnifarm.site](https://omnifarm.site) via Cloudflare Tunnel dengan grafik tren HTML5 Canvas, ekspor data, autentikasi berbasis peran (admin & operator), pembatasan sesi tunggal (*single-device concurrency*, penolakan login ganda `HTTP 409`), batas inaktivitas 30 menit, dan *force-logout*.
- **Notifikasi:** Bot Telegram **OmniFarm Alert** dengan antrean pesan persisten untuk status PLC, tunnel, anomali sensor, dan keamanan sesi.

---

## Anggaran Biaya (BOM)

| No | Kategori Komponen | Jumlah Item | Total Biaya |
| --- | --- | --- | --- |
| 1 | Subsistem Hidroponik dan Panel Kendali Utama | 59 item | Rp 13.806.965 |
| 2 | Subsistem Integrasi Media Tanah | 25 item | Rp 2.881.758 |
| | **Total Anggaran Biaya Proyek Terpadu** | **84 item** | **Rp 16.688.723** |

Komponen utama subsistem hidroponik & panel antara lain: HMI Haiwell B7H 7" (Rp 2.783.760), PLC Easycon FX3U-32MR (Rp 2.280.000), Sensor TDS 2000 ppm Modbus RS485 (Rp 1.750.000), DFRobot SEN0161-V2 pH Sensor (Rp 1.080.000), Gully hidroponik + baja ringan (Rp 495.000), 4× Pompa peristaltik 12 V (Rp 425.600), 2× PSU HDR-30-24 DIN Rail (Rp 350.000), dan 9× Relai Omron MY2N 12 V (Rp 234.000).

---

## Hasil Pengujian & Evaluasi

### 1. Kalibrasi Sensor, Repeatability, dan Drift
| Parameter | Metode Pengujian | Galat Rata-Rata | Akurasi | Metrik Tambahan |
| --- | --- | --- | --- | --- |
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
Seluruh 49 siklus memenuhi keempat kriteria keberhasilan (*settling time* ≤ 45 menit, nol *overshoot* sisi berlawanan, dan stabil pascapemulihan 30 menit):

| Aktuator (Register) | Siklus (Total Durasi) | Rise / Settling | Homogenisasi | Estimasi Konsumsi 14 Hari |
| --- | --- | --- | --- | --- |
| AB Mix (`Y000`) | 18× (672 dtk) | 35,2 / 14,2 mnt | 13,59 mnt | ~504,0 mL (36,0 mL/hari) |
| pH Up (`Y002`) | 13× (205 dtk) | 45,4 / 25,1 mnt | 24,82 mnt | ~76,9 mL (5,5 mL/hari) |
| pH Down (`Y003`) | 9× (100 dtk) | 31,3 / 16,1 mnt | 15,96 mnt | ~37,5 mL (2,7 mL/hari) |
| Air Baku Tandon (`Y004`) | 9× (1.410 dtk) | 31,7 / 29,1 mnt | 26,47 mnt | 188,0–250,7 L efektif (13,4–17,9 L/hari) |

Jeda homogenisasi (13,59–26,47 menit) selaras dengan *hydraulic turnover time* tandon (18,1–21,7 menit untuk volume 50–60 L pada debit 2,76 L/mnt).

### 4. Keandalan Operasi & Integritas Data (159,54 Jam Log Produksi)
Diaudit dari basis data `omnifarm_logs.db` (**75.718 baris** data sensor dan **26.385 log** `system_events`, 25 November–2 Desember 2026):

| Subsistem / Layanan | Insiden | Downtime | Uptime | MTBF / MTTR |
| --- | --- | --- | --- | --- |
| Modbus TCP (PLC–Jetson) | 2 kali | 24,47 mnt | **99,74%** | 79,57 jam / 12,23 mnt |
| Wi-Fi Captive Portal | 366 kali | 2,48 jam | **98,44%** | 25,75 mnt / 24,4 dtk |
| Cloudflare Tunnel | 3 restart | < 1 mnt | **> 99,90%** | 53,18 jam / < 15 dtk |
| SQLite (Uji 24 Jam, 4 Hari) | 1 hilang | 5 mnt | **99,91%** | 96,00 jam / otomatis |
| **Kendali Lokal PLC & HMI** | **0 gagal** | **0 mnt** | **100,00%** | **Mandiri tanpa jaringan** |

- **Validitas Pembacaan Sensor Mentah:** TDS 99,56%, pH Air 99,97%, Suhu Air 99,98%, Debit Air 99,98%, Suhu Ruang 100,00%.

### 5. Ketercapaian 8 Target Spesifikasi Sistem
| No | Target Spesifikasi | Capaian Aktual | Status |
| --- | --- | --- | --- |
| 1 | Akurasi pH (≤ ±0,5 pH) | Galat 0,115 pH; akurasi 97,61% (U95 ±0,24 pH) | **Tercapai** |
| 2 | Akurasi TDS (≤ ±5%) | Galat 1,91%; akurasi 98,09% (R² = 0,9994) | **Tercapai** |
| 3 | Akurasi suhu air (≤ ±1,5 °C) | Galat 0,42 °C; akurasi 98,06%; kepatuhan 100% | **Tercapai** |
| 4 | Monitoring real-time (≤ 30 dtk) | Polling Modbus TCP 0,2 dtk (5 Hz); web < 2 dtk | **Tercapai** |
| 5 | Operasi kontinu (≥ 24 jam) | Uji 14 hari; kontinuitas 99,91%; uptime PLC 99,74% | **Tercapai** |
| 6 | Operasi tanpa internet | PLC FX3U + HMI Haiwell (27 variabel SC-09) penuh *offline* | **Tercapai** |
| 7 | Portabilitas | Panel beroda dengan konektor *aviation plug* lepas-pasang | **Tercapai** |
| 8 | Keselamatan kelistrikan | Pemisahan 3 zona, optokopler, 9 relai MY2N, MCB 2 A, `X004` | **Tercapai** |

---

## Simpulan & Saran Pengembangan

### Simpulan
1. Panel kendali hibrida PLC dan Jetson Nano berproteksi tiga zona beroperasi mandiri tanpa internet melalui HMI lokal.
2. Delapan target spesifikasi terpenuhi dengan akurasi pH 97,61% (kalibrasi dua titik), TDS 98,09% (R² = 0,9994), dan suhu air 98,06% tanpa *drift* signifikan.
3. Audit 4.084 sampel valid mencatat kepatuhan suhu air 100%, debit air 98,14%, pH 88,81%, dan TDS 83,74% (`p < 10⁻⁷`), dengan 49/49 siklus pompa pulih tanpa *overshoot*.
4. Log 159,54 jam mencatat *uptime* Modbus TCP 99,74%, kontinuitas 24 jam 99,91%, dan validitas data ≥ 99,56%, dengan kendali lokal PLC tetap berjalan selama 366 gangguan Wi-Fi.

### Saran Pengembangan
1. Melakukan uji *reproducibility* lintas hari, kalibrasi gravimetri pompa *dosing*, dan pemetaan homogenisasi multi-titik tandon.
2. Menambahkan filter median, *clamp* batas wajar sensor, *interlock* tunda *dosing* saat debit rendah, dan sensor level botol pekatan.
3. Melaksanakan uji kontinu ≥ 30 hari, uji keselamatan listrik fisik (*grounding*/isolasi), uji komparatif pengendali tunggal, dan validasi biomassa pakcoy.
