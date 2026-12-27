# 02 — Pemetaan Register PLC (Source of Truth)

Dokumen ini merupakan **pemetaan register resmi yang diambil langsung dari kode produksi Jetson Nano** (`backend/config.py`, `backend/plc_reader.py`, `backend/plc_manual_control.py`) dan **ladder aktif `plc/ladder/easycon_fx3ue_v7_latest.txt`**.

> [!IMPORTANT]
> Beberapa angka pada versi README lama sebelumnya berbeda dengan sistem aktif (misalnya offset TDS `-100` vs **`-125`**, logika timer tetap vs **PID time-proportional**, dan override lampu `M2000` vs **`M15`/`M19`/`M25`**). Seluruh tabel di bawah sudah disesuaikan 100% dengan sistem yang berjalan di Jetson Nano.

---

## 1. Register Data Sensor (Dibaca Modbus TCP `:502` @ 5 Hz)

Format **32-bit float** pada Easycon FX3UE adalah **Little-Endian (CDAB)** — dibongkar dengan `struct.unpack("<f", struct.pack("<HH", reg_lo, reg_hi))`.

| Parameter (`param_id`) | Subsistem | Register `D` | Tipe Data | Sumber Akuisisi di PLC | Rumus / Skala / Catatan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `tds` | Hidroponik | **`D960`** | `INT16` (unsigned) | RS485-2 Modbus RTU (`ADPRW K1 H0003 H0000 K4 D950`) | **`D960 = D950 - 125`** (offset koreksi `-125 ppm`) |
| `ph_hydro` | Hidroponik | **`D840–D841`** | `FLOAT32` (CDAB) | Analog `RD3A K0 D0 D800` | Linear scaling dari `D800` menggunakan `D822..D832` → `D840` |
| `temp_water` | Hidroponik | **`D1040–D1041`** | `FLOAT32` (CDAB) | Analog `RD3A K2 D0 D1000` | Linear scaling dari `D1000` menggunakan `D1022..D1032` → `D1040` |
| `flow_rate` | Hidroponik | **`D1115–D1116`** | `FLOAT32` (CDAB) | HSC `C235` pada `X000` (`DMOV C235 D1100` tiap 1 s) | `D1110 = max(0, C235 / 7.5)`; EMA 0.85/0.15 → `D1150` → **`D1115`** |
| `soil_n` | Media Tanah | **`D200`** | `INT16` (unsigned) | RS485-1 Modbus RTU (`H0004`, len `K1`) | Nilai Nitrogen (mg/kg) |
| `soil_p` | Media Tanah | **`D202`** | `INT16` (unsigned) | RS485-1 Modbus RTU (`H0005`, len `K1`) | Nilai Fosfor (mg/kg) |
| `soil_k` | Media Tanah | **`D204`** | `INT16` (unsigned) | RS485-1 Modbus RTU (`H0006`, len `K1`) | Nilai Kalium (mg/kg) |
| `soil_ph` | Media Tanah | **`D340–D341`** | `FLOAT32` (CDAB) | RS485-1 Modbus RTU (`H0003` → `D250`) | `D340 = FLOAT(D250) / 10.0` |
| `room_temp` | Media Tanah | **`D440–D441`** | `FLOAT32` (CDAB) | Analog `RD3A K4 D0 D400` | Linear scaling dari `D400` → `D440` (°C) |
| `moist_pot1` | Media Tanah | **`D540–D541`** | `FLOAT32` (CDAB) | Analog `RD3A K5 D0 D500` | ADC terbalik: `ADC_DRY = 700.0`, `ADC_WET = 350.0` → `%` di backend |
| `moist_pot2` | Media Tanah | **`D640–D641`** | `FLOAT32` (CDAB) | Analog `RD3A K6 D0 D600` | ADC terbalik: `ADC_DRY = 700.0`, `ADC_WET = 350.0` → `%` di backend |
| `moist_pot3` | Media Tanah | **`D740–D741`** | `FLOAT32` (CDAB) | Analog `RD3A K7 D0 D700` | ADC terbalik: `ADC_DRY = 700.0`, `ADC_WET = 350.0` → `%` di backend |

> **Tambahan Analog Ch3 (Internal PLC):** `RD3A K3 D0 D300` → `D350` (linear) → `D360` (piecewise linear dengan titik `5.476`). Tidak dipublikasikan langsung di `REGISTER_MAP` backend.

---

## 2. Input (`X`) & Output Fisik (`Y`) / Coil Modbus

| Alamat PLC | Coil Modbus | Nama / Fungsi | Logika Utama |
| :--- | :--- | :--- | :--- |
| **`X000`** | — | Pulse Flow Meter YF-S201 | Dihitung oleh High-Speed Counter `C235` (reset tiap 1 s via `M280`) |
| **`X002`** | — | Float Switch Level Tandon | Debounce 5 s (`T14 K50`) → `M256` → isi ulang berpulsa (`Y004`) |
| **`X004`** | — | Emergency Stop (NC) | Saat ON, mematikan `M10` (Hidroponik) & `M40` (Media Tanah) serta seluruh polling RS485 |
| **`Y000`** | `0` | Pompa AB Mix | Auto PID (`M155`) / Manual (`M14`), diblokir saat `M11` atau `M25` (untuk cabang auto) |
| **`Y001`** | `1` | Lampu Grow Light (4×50 W) | Auto jadwal HH:MM:SS (`M226`/`M227`) / Manual (`M15`), ditahan oleh `M19`, `M2000`, `M25` |
| **`Y002`** | `2` | Pompa pH Up | Auto PID (`M175`) + interlock `ANI Y003` / Manual (`M12`) |
| **`Y003`** | `3` | Pompa pH Down | Auto PID (`M176`) + interlock `ANI Y002` / Manual (`M13`) |
| **`Y004`** | `4` | Pompa Air Baku / Pengenceran | Auto pengenceran TDS (`M255`) / refill float switch (`M257`) / Manual (`M16`), diblokir `ANI M11` |
| **`Y005`** | `5` | Valve Pot 1 | Auto kering `M500` + self-latch `OR Y005` s.d. basah `M512` / Manual (`M22`), diblokir `ANI M21` |
| **`Y006`** | `6` | Valve Pot 2 | Auto kering `M600` + self-latch `OR Y006` s.d. basah `M612` / Manual (`M23`), diblokir `ANI M21` |
| **`Y007`** | `7` | Valve Pot 3 | Auto kering `M700` + self-latch `OR Y007` s.d. basah `M712` / Manual (`M24`), diblokir `ANI M21` |
| **`Y010`** | `8` | Pompa Utama Media Tanah | `M40 & (Y005 \| Y006 \| Y007) & !M21` (terkopel otomatis dengan Valve Pot 1–3) |
| **`DA0`** | — | DAC Output Pompa Sirkulasi | `WR3A K0 D0 D1140` (`0..4095` → `0–10 V`), dikendalikan oleh Auto-Priming Velocity PI Flow Control |

---

## 3. Relay Internal & Bit Kontrol (`M`)

### Master, Mode, & Kontrol Manual (Dibaca/Ditulis via TCP `:5556`)

| Bit `M` | Nama / Fungsi | Dipakai oleh Backend |
| :--- | :--- | :--- |
| `M10` | Master Enable Hidroponik (`!X004 & !M100`) | Ya (read-only status) |
| `M11` | Tahan Otomatis Hidroponik (`hydro_auto_inhibit`) — memblokir cabang auto `Y000/Y002/Y003` & seluruh `Y004` | Ya (Force ON/OFF) |
| `M12` | Manual Pompa pH Up (`Y002`) | Ya (Force ON/OFF) |
| `M13` | Manual Pompa pH Down (`Y003`) | Ya (Force ON/OFF) |
| `M14` | Manual Pompa AB Mix (`Y000`) | Ya (Force ON/OFF) |
| `M15` | Manual Lampu Grow Light (`Y001`) | Ya (Force ON/OFF + sync jadwal) |
| `M16` | Manual Pompa Pengenceran / Air Tandon (`Y004`) | Ya (Force ON/OFF) |
| `M17` / `M18` | Interlock tulis DAC `WR3A` (`ANI M17`) / status indikator `M18` | `M17` dibaca |
| `M19` | Tahan Jadwal Otomatis Lampu (`light_auto_inhibit`) | Ya (Force ON/OFF) |
| `M21` | Stop Semua Penyiraman Media Tanah (`soil_stop_all`) — juga dipulsa 80 ms untuk melepas self-latch `Y005`–`Y007` | Ya (Force ON/OFF) |
| `M22` / `M23` / `M24` | Manual Valve Pot 1 / Pot 2 / Pot 3 (`Y005` / `Y006` / `Y007`) | Ya (Force ON/OFF) |
| `M25` | **Master Manual-Only Mode** (`manual_only_mode`): ON = sensor tetap membaca, semua feedback otomatis & jadwal mati | Ya (Force ON/OFF, tersimpan di DB) |
| `M40` | Master Enable Media Tanah (`!X004 & !M111`) | Ya (read-only status) |
| `M100` | Disable Sistem Hidroponik (Bagian dari `system_emergency_off`) | Ya (Force ON/OFF) |
| `M111` | Disable Sistem Media Tanah (Bagian dari `system_emergency_off`) | Ya (Force ON/OFF) |
| `M2000` | Override matikan jadwal otomatis lampu (kompatibilitas lama) | Ada di ladder (`ANI M2000`) |

### Flag Internal Ladder v7 (Status, Interlock, & Filter)

| Rentang `M` | Fungsi di Ladder v7 |
| :--- | :--- |
| `M120`–`M123` | Sequential polling state machine RS485-1 (N, P, K, Soil pH) |
| `M30` | Trigger polling RS485-2 (EC/TDS) |
| `M130` / `M131` | Mode manual DAC / flag **Auto-Priming** pompa sirkulasi |
| `M150` | **Flow Interlock** (`D1150 >= 1.0 L/min`) |
| `M154` | Sensor TDS Valid (`100 <= D960 <= 3000`) |
| `M155` | Latch pulsa dosis otomatis AB Mix (`Y000`) |
| `M174` | Sensor pH Valid (`2.5 < D840 < 11.5`) |
| `M175` / `M176` | Latch pulsa dosis otomatis pH Up (`Y002`) / pH Down (`Y003`) |
| `M250` / `M251` | Status inisialisasi filter TDS (`D1330`) / filter pH (`D1332`) |
| `M252` | Flag `D1330 > TDS_max + 20.0` (pemicu pengenceran) |
| `M255` / `M259` | Latch pulsa pengenceran TDS (2 s) / cooldown pengenceran (60 s) |
| `M256` / `M257` / `M272` | Float switch debounced (5 s) / latch refill tandon (3 s) / cooldown refill (20 s) |
| `M258` | **Post-Dilution Mixing Lock** (selama `Y004` auto + 45 s setelahnya) |
| `M280` | **Scan-synchronous 1 s pulse** (`LDP M8013 -> OUT M280`, fix v7) |
| `M281` / `M282` | **Scan-synchronous PID ticks** untuk pH (`T21`) & TDS (`T11`) (fix v7) |
| `M500/M600/M700` | Flag tanah kering Pot 1 / Pot 2 / Pot 3 (`D540/D640/D740 > ambang kering`) |
| `M512/M612/M712` | Flag tanah basah Pot 1 / Pot 2 / Pot 3 (`< ambang basah`) |
| `M800..M812`, `M900..M912` | Flag kompatibilitas HMI untuk perbandingan pH & TDS terhadap min/max |
| `M226/M227`, `M240..M242` | Flag evaluasi jadwal lampu siang/malam (`overnight`) |

---

## 4. Register Setpoint, Filter, PID, & Jadwal (`D`)

Seluruh register di bawah dibaca/ditulis live oleh `backend/plc_manual_control.py` melalui Easycon TCP `:5556` (`E00`/`E10`).

| Register `D` | Tipe Data | Fungsi | Nilai Default First-Scan (`M8002`) |
| :--- | :--- | :--- | :--- |
| **`D1300`** / **`D1301`** | `INT16` | `tds_min` / `tds_max` (ppm) | `1100` / `1500` |
| **`D1200–D1201`** | `FLOAT32` | Setpoint PID TDS = `(D1300 + D1301) / 2` | otomatis |
| **`D1310–D1311`** / **`D1312–D1313`** | `FLOAT32` | `ph_min` / `ph_max` (pH) | `5.5` / `6.5` |
| **`D1240–D1241`** | `FLOAT32` | Setpoint PID pH = `(D1310 + D1312) / 2` | otomatis |
| **`D1160–D1161`** | `FLOAT32` | `flow_target` (L/mnt) | `1.5` |
| **`D1320`–`D1327`** | 8 × `INT16` | Jadwal Lampu `HH:MM:SS`: `D1320`=StartH, `D1321`=EndH, `D1322`=flag `1234`, `D1323`=StartM, `D1324`=StartS, `D1325`=EndM, `D1326`=EndS, `D1327`=flag `1234` | `06:00:00` – `21:59:59` |
| **`D544–D547`** | 2 × `FLOAT32` | Ambang ADC Kering / Basah Pot 1 | `700.0` / `350.0` |
| **`D644–D647`** | 2 × `FLOAT32` | Ambang ADC Kering / Basah Pot 2 | `700.0` / `350.0` |
| **`D744–D747`** | 2 × `FLOAT32` | Ambang ADC Kering / Basah Pot 3 | `700.0` / `350.0` |
| **`D1330–D1331`** | `FLOAT32` | TDS Terfilter (slew ±100 ppm + EMA 0.88/0.12) untuk PID/pengenceran | inisialisasi dari `D960` |
| **`D1332–D1333`** | `FLOAT32` | pH Terfilter (slew ±0.15 pH + EMA 0.85/0.15) untuk PID | inisialisasi dari `D840` |
| **`D1350/D1352/D1354`** | `FLOAT32` | Scratch register khusus filter pH (fix v7) | — |
| **`D1360/D1362/D1364`** | `FLOAT32` | Scratch register khusus filter TDS (fix v7) | — |
| **`D1202..D1214`** | `FLOAT32` | Tuning PID TDS: `Kp=0.015`, `Ki=0.001`, `Kd=0.01`, `DB=40.0`, `Tmin=0.5`, `Tmax=3.0`, `Imax=1.0` | diset jika `D1208 == 0` |
| **`D1242..D1254`** | `FLOAT32` | Tuning PID pH: `Kp=0.8`, `Ki=0.06`, `Kd=0.4`, `DB=0.20`, `Tmin=0.3`, `Tmax=1.2`, `Imax=0.5` | diset jika `D1248 == 0` |
| **`D1162..D1172`** | `FLOAT32` | Parameter PI Flow: `Kp=120.0`, `Ki=35.0`, `PrimeDAC=3000.0`, `DB=0.05`, `MinDAC=1500.0`, `MaxDAC=3600.0` | diset jika `D1160 == 0` |
| **`D2000`/`D2100`/`D2200`** | `INT16` | Salinan RTC PLC: Detik (`D8013`), Menit (`D8014`), Jam (`D8015`) | live tiap scan |

---

## 5. Timer (`T`) & Counter (`C`) Aktif

| Alamat | Preset | Fungsi |
| :--- | :--- | :--- |
| **`C235`** | `K999999` | High-Speed Counter pulsa Flow Meter (`X000`), di-reset tiap 1 detik |
| **`T10`** | `D1232` (`5..30` → 0.5–3.0 s) | Durasi pulsa dosis otomatis AB Mix (`Y000`) |
| **`T11`** | `K600` (60.0 s) | Periode siklus PID TDS (`M282`) |
| **`T12`** | `K600` (60.0 s) | Cooldown pengenceran TDS (`M259`) |
| **`T13`** | `K20` (2.0 s) | Durasi pulsa pengenceran TDS (`M255` → `Y004`) |
| **`T14`** | `K50` (5.0 s) | Debounce float switch `X002` (`M256`) |
| **`T15`** | `K30` (3.0 s) | Durasi pulsa isi ulang tandon (`M257` → `Y004`) |
| **`T16`** | `K200` (20.0 s) | Cooldown isi ulang tandon (`M272`) |
| **`T17`** | `K450` (45.0 s) | Post-dilution mixing lock (`M258`) |
| **`T20`** | `D1272` (`3..12` → 0.3–1.2 s) | Durasi pulsa dosis otomatis pH Up (`Y002`) |
| **`T21`** | `K750` (75.0 s) | Periode siklus PID pH (`M281`) |
| **`T30`** | `D1273` (`3..12` → 0.3–1.2 s) | Durasi pulsa dosis otomatis pH Down (`Y003`) |
| **`T40`** | `K150` (15.0 s) | Timeout auto-priming pompa sirkulasi (`M131`) |
