# 03 — Logika Kontrol PLC & Ladder Terbaru (v7)

File sumber ladder aktif yang saat ini berjalan pada PLC **Easycon FX3U-32MR** tersimpan di:
- **Terbaru (Aktif):** [`plc/ladder/easycon_fx3ue_v7_latest.txt`](../plc/ladder/easycon_fx3ue_v7_latest.txt)
- **Riwayat versi (v1–v6):** [`plc/ladder/history/`](../plc/ladder/history/)

---

## 1. Struktur 14 Blok Ladder v7

1. **Master System Enable (`M10`, `M40`) & Scan-Synchronous 1s Pulse (`M280`)**
   - `M10 = !X004 & !M100` (Enable Hidroponik)
   - `M40 = !X004 & !M111` (Enable Media Tanah)
   - `LDP M8013 -> OUT M280` (fix v7: satu pulsa 1 detik sinkron satu scan penuh untuk mencegah *mid-scan tearing*).
2. **Flow Interlock (`M150`)**
   - `M150 = M10 & (D1150 >= 1.0 L/mnt)`.
   - Menjadi syarat mutlak agar semua dosis otomatis (AB Mix, pH Up/Down, pengenceran TDS) hanya berjalan saat sirkulasi benar-benar mengalir.
3. **Sensor pH Air (`AD0` → `D840`) & Split-Range Time-Proportional PID (`Y002`/`Y003`)**
   - Glitch guard `M174`: hanya valid bila `2.5 < D840 < 11.5`.
   - Filter `D1332`: *slew-rate* ±0.15 pH/detik + EMA `0.85/0.15` menggunakan *scratch register* khusus `D1350/D1352/D1354`.
   - Nilai mentah `D840` **tetap tidak berubah** untuk Website/HMI.
   - Siklus PID: **75,0 detik** (`T21 K750`, tick sinkron `M281`).
   - Parameter tuning: `Kp=0.8`, `Ki=0.06`, `Kd=0.4`, deadband `0.20 pH`, `T_min=0.3 s`, `T_max=1.2 s`, `I_max=0.5 s`.
   - Saling kunci (*interlock*) `ANI Y003` pada `Y002` dan `ANI Y002` pada `Y003`.
4. **Sensor EC/TDS (RS485-2 → `D950` → `D960`) & Time-Proportional PID AB Mix (`Y000`)**
   - Polling RS485-2 **hanya saat `M10` ON** (mati otomatis saat E-Stop / alarm).
   - Koreksi offset: **`D960 = D950 - 125`** ppm.
   - Glitch guard `M154`: hanya valid bila `100 <= D960 <= 3000`.
   - Filter `D1330`: *slew-rate* ±100 ppm/detik + EMA `0.88/0.12` menggunakan *scratch register* khusus `D1360/D1362/D1364`.
   - Siklus PID: **60,0 detik** (`T11 K600`, tick sinkron `M282`).
   - Parameter tuning: `Kp=0.015`, `Ki=0.001`, `Kd=0.01`, deadband `40 ppm`, `T_min=0.5 s`, `T_max=3.0 s`, `I_max=1.0 s`.
   - **Pulsed Raw Water (`Y004`):**
     - Pengenceran TDS (`M255`): aktif bila `D1330 > TDS_max + 20.0`, pulsa **2,0 s ON** (`T13 K20`), cooldown **60,0 s** (`T12 K600`).
     - Refill Float Switch `X002` (`M257`): debounce **5,0 s** (`T14 K50`), pulsa **3,0 s ON** (`T15 K30`), cooldown **20,0 s** (`T16 K200`).
     - **Post-Dilution Mixing Lock (`M258`):** menahan PID pH & TDS selama `Y004` auto aktif + **45,0 s** (`T17 K450`) agar larutan homogen terlebih dahulu.
5. **Sensor Suhu Air (`AD2` → `D1000` → `D1040`)**
   - Pembacaan periodik `ANDP M8011` (10 ms) dengan skala linear float32.
6. **Sensor Debit (`X000` / `C235`) & Auto-Priming Velocity PI Circulation Control (`DA0` / `D1140`)**
   - Menghitung debit instan `D1110 = max(0, C235 / 7.5)` setiap 1 detik (`M280`).
   - *Auto-priming* (`M131`): mendorong DAC ke `3000` selama maks 15 s (`T40 K150`) atau sampai `D1110 >= 0.25 L/mnt`.
   - Filter EMA stabil `0.85/0.15` → `D1150` (clamp ≥ 0) → dipublikasikan ke `D1115` untuk HMI/Web.
   - Velocity PI controller (`SP = D1160 = 1.5 L/mnt`, `Kp=120`, `Ki=35`, deadband `0.05 L/mnt`, clamp DAC `[1500..3600]`, ditulis via `WR3A K0 D0 D1140`).
7. **RS485-1 Modbus RTU Sequential Polling (`M120`–`M123`)**
   - Berjalan **hanya saat `M40` ON** (Media Tanah aktif).
   - Membaca berurutan: `N` (`D200`), `P` (`D202`), `K` (`D204`), dan `pH Tanah` (`D250 / 10.0 → D340`).
8. **Analog Ch3 (`D300` → `D350` → `D360`)** — skala linear + piecewise linear internal.
9. **Analog Ch4 (`D400` → `D440`)** — Suhu Ruang.
10. **Analog Ch5 (`D500` → `D540`) & Valve Pot 1 (`Y005`)** — *self-latch* `M500` (kering) s.d. `M512` (basah), manual `M22`, stop `M21`.
11. **Analog Ch6 (`D600` → `D640`) & Valve Pot 2 (`Y006`)** — *self-latch* `M600` s.d. `M612`, manual `M23`, stop `M21`.
12. **Analog Ch7 (`D700` → `D740`) & Valve Pot 3 (`Y007`)** — *self-latch* `M700` s.d. `M712`, manual `M24`, stop `M21`.
13. **Pompa Utama Media Tanah (`Y010`)** — aktif otomatis bila `M40 & (Y005 | Y006 | Y007) & !M21`.
14. **Jadwal Lampu Grow Light (`Y001`, `D1320`–`D1327`)** — presisi **HH:MM:SS**, mendukung jadwal lintas tengah malam (*overnight*, `M242`), override manual `M15`, tahan otomatis `M19` / `M2000` / `M25`.

---

## 2. Riwayat Evolusi Ladder (v1 → v7)

| Versi | File | Perubahan Utama |
| :--- | :--- | :--- |
| **v1** | `history/easycon_fx3ue_optimized_v1.txt` | Optimasi scan time (`ANDP M8011`), perbaikan timer pH, polling RS485 terstruktur, dan Auto-Priming PI Circulation Flow Control. |
| **v2** | `history/easycon_fx3ue_pid_v2.txt` | Penambahan Flow Interlock (`M150`), Split-Range Time-Proportional PID pH (`Y002`/`Y003`), PID AB Mix (`Y000`), dan Sensor Glitch Guards. |
| **v3** | `history/easycon_fx3ue_v3.txt` | Komentar inline per step/bagian, filter EMA debit `0.85/0.15` + clamp ≥ 0, serta gating polling RS485-1/2 di bawah `M40`/`M10`. |
| **v4** | `history/easycon_fx3ue_v4.txt` | Peningkatan jadwal lampu Grow Light dengan presisi detik (`HH:MM:SS`) & dukungan *overnight*. |
| **v5** | `history/easycon_fx3ue_v5.txt` | Penambahan **Master Manual-Only Mode (`M25`)**: sensor tetap membaca, semua feedback otomatis & jadwal mati. |
| **v6** | `history/easycon_fx3ue_v6.txt` | **Anti-overshoot tuning** berbasis log tandon aktual: filter slew-rate + EMA untuk TDS/pH, siklus PID lebih tenang (60 s / 75 s), pulsed raw water & refill dengan cooldown, serta 45 s post-dilution mixing lock (`M258`). |
| **v7 (Aktif)** | **`easycon_fx3ue_v7_latest.txt`** | **Reliability fix**: mengatasi bug korupsi `D1332` akibat *shared scratch* `D1336` dan *mid-scan `M8013` tearing* dengan pulsa sinkron `M280`, tick PID `M281`/`M282`, scratch terpisah `D1350..1354` & `D1360..1364`, serta *hard range guard* filter. |
