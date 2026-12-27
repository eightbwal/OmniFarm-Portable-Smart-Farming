# 07 — Live Digital Twin (Hidroponik NFT & Media Tanah)

Mesin **Live Digital Twin** OmniFarm berada di [`frontend/js/digital_twin.js`](../frontend/js/digital_twin.js) dengan skema vektor SVG interaktif dan modal jadwal di [`frontend/index.html`](../frontend/index.html). Seluruh animasi, indikator status, warna probe, dan panel kontrol cepat digerakkan **100% dari data aktual PLC** (`/api/sensors` dan `/api/manual-control/status`).

---

## 1. Dua Panggung Digital Twin

### A. Digital Twin Hidroponik NFT (`#hydro-twin-stage`)
- **20 Tanaman Pakcoy Dinamis (`#dt-hydro-plants`):** dirender oleh `mountDigitalTwinHydroPlants()` dalam 4 tingkat talang (*cascading*), masing-masing 5 netpot dengan animasi goyang halus (`botanical-plant`).
- **Aliran Pipa NFT & Turbin Flow Meter (`X000` / `D1115`):**
  - `#dt-nft-stream` & `#dt-nft-bubbles`: animasi air naik dari pompa saat `flow_rate > 0.05 L/mnt` dan **surut terputus** saat aliran berhenti (`stepHydroPipeAnim()` menggunakan `requestAnimationFrame` + `strokeDasharray`).
  - Kecepatan gelembung & RPM turbin (`#dt-flow-turbine`, `#dt-nft-pump-rotor`) diskalakan secara real-time mengikuti nilai `flow_rate` (`--bubble-dur`, `--rpm-dur`).
  - `#dt-flow-readout`: tampilan angka debit (`L/m`).
- **Sensor & Level Tandon:**
  - `#dt-tank-tds` / `#dt-probe-tds` → `tds` (`D960`, INT16)
  - `#dt-tank-ph` / `#dt-probe-ph` → `ph_hydro` (`D840`, FLOAT32)
  - `#dt-tank-temp` / `#dt-probe-temp` → `temp_water` (`D1040`, FLOAT32)
  - Warna probe otomatis berubah ke merah (`#ae2c1f`) bila parameter di luar ambang batas (`getParamStatus().isWarn`).
  - **Float Switch (`X002`):** `#dt-float-arm`, `#dt-tank-water-group` (turun `22px` saat level rendah), dan `#dt-float-badge` (`LEVEL AIR: NORMAL` / `LEVEL AIR: RENDAH`).
- **4 Pompa Dosing (`Y000`, `Y002`, `Y003`, `Y004`):**
  - `#dt-spin-{id}`, `#dt-ring-{id}`, `#dt-dose-tube-{id}` berputar dan menyala sesuai warna fungsi:
    - `ab_mix` (`Y000`): hijau (`#6d8e43`)
    - `ph_up` (`Y002`): biru (`#2e659c`)
    - `ph_down` (`Y003`): jingga (`#e57d34`)
    - `pengenceran` (`Y004`): biru air (`#5281b3`)
  - Pipa kapiler `#dt-capillary-flow`, tetesan `#dt-dose-drip-1..3`, riak `#dt-dose-ripple`, dan lencana `#dt-dose-badge` menampilkan gabungan pompa dosing yang sedang aktif (`DOSING: AB MIX + ...`).
- **Lampu Grow Light (`Y001`):**
  - `#dt-grow-cone`, `#dt-grow-led`, `#dt-grow-dot`, `#dt-grow-status-txt` menampilkan status `ON • MANUAL`, `ON • OTOMATIS`, atau `OFF • STANDBY`.

### B. Digital Twin Media Tanah (`#soil-twin-stage`)
- **Pompa Utama Tanah (`Y010`) & Segmen Pipa Distribusi:**
  - `#dt-soil-pump-rotor`, `#dt-soil-pump-ring` berputar saat `soil_pump` atau salah satu valve `Y005`–`Y007` aktif.
  - Segmen pipa `#dt-soil-seg1` (`soilPumpOn`), `#dt-soil-seg2` (`v2On || v3On`), `#dt-soil-seg3` (`v3On`).
- **3 Valve Solenoid (`Y005`–`Y007`):**
  - `#dt-v{1..3}-coil`, `#dt-v{1..3}-led`, `#dt-v{1..3}-plunger`, dan animasi semprotan `#dt-spray-{1..3}`.
  - Warna otomatis membedakan mode **Manual** (`#6d8e43`), **Otomatis** (`#8c5a35`), dan **Tertahan/Blokir** (`#ae2c1f`).
- **3 Pot Media Tanah (`moist_pot1..3`, `D540`/`D640`/`D740`):**
  - Warna tanah `#dt-pot{1..3}-soil` berubah dinamis: **Kering** (`#c89462`), **Ideal** (`#6b4423`), **Basah** (`#3b2314`).
  - Indikator LED `#dt-pot{1..3}-led`, bar kelembapan `#dt-pot{1..3}-bar` (lebar `0..128 px`), dan teks `#dt-pot{1..3}-txt` (`% KERING` / `% IDEAL` / `% BASAH`).
- **Label NPK & pH Tanah:**
  - `#dt-soil-n` (`D200`), `#dt-soil-p` (`D202`), `#dt-soil-k` (`D204`), dan `#dt-soil-ph` (`D340`).
- **Grow Light Sisi Tanah (`Y001`):**
  - `#dt-soil-grow-cone`, `#dt-soil-grow-led`, `#dt-soil-grow-dot`, `#dt-soil-grow-status-txt`.

---

## 2. Pemetaan Cepat Element ID ↔ Register PLC

| Subsistem | Element ID (SVG) | Register / Coil PLC | Sumber Data |
| :--- | :--- | :--- | :--- |
| Hidroponik | `#dt-tank-tds`, `#dt-probe-tds` | `D960` (`INT16`) | `/api/sensors` |
| Hidroponik | `#dt-tank-ph`, `#dt-probe-ph` | `D840–D841` (`FLOAT32`) | `/api/sensors` |
| Hidroponik | `#dt-tank-temp`, `#dt-probe-temp` | `D1040–D1041` (`FLOAT32`) | `/api/sensors` |
| Hidroponik | `#dt-flow-readout`, `#dt-flow-turbine`, `#dt-nft-stream` | `D1115–D1116` (`FLOAT32`) / `X000` (`C235`) | `/api/sensors` |
| Hidroponik | `#dt-float-arm`, `#dt-tank-water-group`, `#dt-float-badge` | `X002` | `/api/manual-control/status` |
| Hidroponik | `#dt-spin-ab_mix`, `#dt-dose-tube-ab_mix` | `Y000` / `M14` | `/api/manual-control/status` |
| Hidroponik | `#dt-spin-ph_up`, `#dt-dose-tube-ph_up` | `Y002` / `M12` | `/api/manual-control/status` |
| Hidroponik | `#dt-spin-ph_down`, `#dt-dose-tube-ph_down` | `Y003` / `M13` | `/api/manual-control/status` |
| Hidroponik | `#dt-spin-pengenceran`, `#dt-dose-tube-pengenceran` | `Y004` / `M16` | `/api/manual-control/status` |
| Bersama | `#dt-grow-*`, `#dt-soil-grow-*` | `Y001` / `M15` / `M19` / `D1320–D1327` | `/api/manual-control/status` & `/setpoints` |
| Media Tanah | `#dt-v1..3-coil`, `#dt-v1..3-plunger`, `#dt-spray-1..3` | `Y005–Y007` / `M22–M24` | `/api/manual-control/status` |
| Media Tanah | `#dt-soil-pump-rotor`, `#dt-soil-pump-ring` | `Y010` | `/api/manual-control/status` |
| Media Tanah | `#dt-pot1..3-soil`, `#dt-pot1..3-bar`, `#dt-pot1..3-txt` | `D540`, `D640`, `D740` (`FLOAT32` ADC terbalik) | `/api/sensors` |
| Media Tanah | `#dt-soil-n`, `#dt-soil-p`, `#dt-soil-k` | `D200`, `D202`, `D204` (`INT16`) | `/api/sensors` |
| Media Tanah | `#dt-soil-ph` | `D340–D341` (`FLOAT32`) | `/api/sensors` |

---

## 3. Failsafe, Layar Penuh, Kontrol Cepat, & Jadwal Lampu

1. **Overlay Failsafe (`data-failsafe="true"`):**
   - Aktif otomatis pada `#hydro-twin-stage` atau `#soil-twin-stage` bila PLC terputus, tombol darurat `X004` aktif, `system_emergency_off` (`M100`+`M111`) aktif, atau subsistem terkait nonaktif (`M10=0` / `M40=0`).
   - Memperbarui tombol **E-STOP / RESET E-STOP** di top bar desktop (`#top-emergency-btn`) dan drawer mobile (`#mob-estop-btn`).
2. **Panel Kontrol Cepat Terintegrasi (`ensureQuickControlsMounted()`):**
   - `#hydro-quick-controls`: `ab_mix`, `ph_up`, `ph_down`, `pengenceran`, `grow_light`.
   - `#soil-quick-controls`: `valve_pot1`, `valve_pot2`, `valve_pot3`, `soil_pump`, `grow_light`.
   - Setiap baris menampilkan chip status (`Standby`, `Mengirim...`, `Manual`, `Otomatis`, `Tertahan`, `Sistem Terputus`) dan tombol switch terhubung ke `handleActuatorToggleClick()`.
3. **Mode Layar Penuh Non-Popup (`toggleDigitalTwinFullscreen()`):**
   - Mendukung Fullscreen API native (`requestFullscreen` / `webkitRequestFullscreen`) sekaligus fallback CSS `.twin-fullscreen-active`.
4. **Modal Jadwal Jam Nyala Grow Light (`#grow-light-schedule-modal`):**
   - Membaca & menyimpan jadwal presisi **`HH:MM:SS`** langsung ke register PLC `D1320–D1327` melalui `GET/POST /api/manual-control/setpoints`.
