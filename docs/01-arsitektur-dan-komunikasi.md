# 01 — Arsitektur Sistem & Alur Komunikasi

Dokumen ini menjelaskan arsitektur perangkat keras, jaringan lokal, dan **alur komunikasi dua kanal** yang **benar-benar berjalan pada NVIDIA Jetson Nano** untuk OmniFarm (sumber kebenaran: kode aktif di `/home/farming/Dokumen/Web_Data/` dan ladder aktif `v7`).

---

## 1. Gambaran Besar Arsitektur

OmniFarm memisahkan secara tegas **kendali lapangan deterministik** (PLC Easycon FX3U-32MR + HMI Haiwell B7H lokal, tetap bekerja penuh tanpa internet) dari **komputasi telemetri, pencatatan basis data, dan antarmuka web** (Jetson Nano + FastAPI + SQLite WAL + Cloudflare Tunnel).

```mermaid
flowchart TB
    subgraph Field["Lapisan Lapangan (Sensor & Aktuator)"]
        S_HYD["Hidroponik NFT<br/>pH (AD0), Suhu Air (AD2),<br/>TDS (RS485-2), Flow YF-S201 (X000),<br/>Float Switch (X002), E-Stop (X004)"]
        S_SOIL["Media Tanah<br/>NPK + pH Tanah (RS485-1),<br/>Suhu Ruang (AD4),<br/>Kelembapan Pot 1-3 (AD5-AD7)"]
        ACT["Aktuator (Relai MY2N 12V)<br/>Y000 AB Mix | Y001 Grow Light<br/>Y002 pH Up | Y003 pH Down<br/>Y004 Pengenceran/Tandon<br/>Y005-Y007 Valve Pot 1-3 | Y010 Pompa Tanah<br/>DA0 (0-10V) Pompa Sirkulasi"]
    end

    subgraph Control["Lapisan Kendali Deterministik (Offline-First)"]
        PLC["PLC Easycon FX3U-32MR<br/>IP: 192.168.1.10<br/>Ladder v7 (PID + Flow PI + Interlock)"]
        HMI["HMI Haiwell B7H (7 inci)<br/>Serial SC-09 (Full Offline)"]
    end

    subgraph Edge["Lapisan Edge Computing (NVIDIA Jetson Nano)"]
        READER["plc_reader.py<br/>Modbus TCP Client (5 Hz)"]
        CTRL["plc_manual_control.py<br/>MELSOFT/Easycon TCP Client"]
        API["FastAPI Backend (main.py)<br/>Port 8000 + SPA Frontend"]
        DB[("SQLite WAL<br/>omnifarm_logs.db<br/>+ JSONL Journal")]
        BOT["omnifarm-bot.py & watchdog.sh<br/>Antrean Notifikasi Persisten"]
        TTYD["ttyd Web Terminal<br/>127.0.0.1:7681"]
    end

    subgraph Public["Akses Eksternal (Cloudflare Tunnel)"]
        CF["cloudflared<br/>Metrics 127.0.0.1:20241"]
        WEB["https://omnifarm.site<br/>Web Dashboard"]
        TERM["https://terminal.omnifarm.site<br/>Remote Terminal"]
        TG["Telegram Bot API<br/>OmniFarm Alert"]
    end

    S_HYD --> PLC
    S_SOIL --> PLC
    PLC --> ACT
    HMI <-->|"SC-09 Serial"| PLC

    PLC <-->|"Modbus TCP :502<br/>Polling 0,2 s (5 Hz)"| READER
    PLC <-->|"MELSOFT/Easycon TCP :5556<br/>E00/E10 + Force M (7/8)"| CTRL

    READER --> API
    CTRL --> API
    READER --> DB
    API <--> DB
    BOT <--> DB
    BOT --> TG

    API <--> CF
    TTYD <--> CF
    CF --> WEB
    CF --> TERM
```

---

## 2. Komunikasi Dua Kanal PLC ↔ Jetson Nano

Hal terpenting yang perlu dipahami adalah **Jetson Nano berkomunikasi dengan PLC melalui DUA port TCP berbeda secara paralel** agar pemantauan 5 Hz tidak pernah bertabrakan dengan perintah kontrol manual/setpoint:

| Kanal | Modul Backend | Protokol | Alamat & Port | Fungsi Utama |
| :--- | :--- | :--- | :--- | :--- |
| **Kanal 1 — Telemetry & Logging** | `backend/plc_reader.py` | **Modbus TCP** (`pymodbus`) | `192.168.1.10:502` (Unit ID `1`) | Polling 5 Hz (`0,2 s`): membaca coil output `Y000`–`Y010` (`count=16`) dan 12 register nilai sensor (`D200`–`D1115`). Mencatat aktivasi pompa ke SQLite dan snapshot sensor berkala (default tiap 5 menit). |
| **Kanal 2 — Kontrol Manual & Setpoint** | `backend/plc_manual_control.py` | **MELSOFT / Easycon TCP** | `192.168.1.10:5556` | Membaca bit status (`X`, `Y`, `M`) via perintah `E00`, menulis register setpoint `D` via `E10`, dan mengubah bit kontrol `M` secara atomik via **Force ON (`'7'`) / Force OFF (`'8'`)**. |

### Detail Frame Protokol Easycon TCP (`:5556`)

Digunakan di `backend/plc_manual_control.py`:

- **Format Request:** `[STX 0x82] + ASCII_BODY + [ETX 0x03] + [CHECKSUM 2-hex ASCII]`
- **Checksum:** `(sum(body + [0x03]) & 0xFF)` diformat `%02X` huruf kapital.
- **Format Respons:** `[ACK 0x06]`, `[NAK 0x15]`, atau `[STX 0x02] + HEX_DATA + [ETX 0x03] + [CHECKSUM]`.
- **Base Address Memori `E00`/`E10` (byte-packed):**
  - `M0..M7679`: `0x8800` (8 bit/byte)
  - `Y000..Y377` (oktal): `0x8BC0` (8 bit/byte)
  - `X000..X377` (oktal): `0x8CA0` (8 bit/byte)
  - `D0..D7999`: `0x4000` (2 byte/register, little-endian)
- **Force Bit Atomik (`M0..M1023`):**
  - Base alamat bit: `0x0800 + m_index` (kirim `lo`, `hi` dalam hex).
  - Perintah `'7'` = Force ON, `'8'` = Force OFF.

> **Catatan Socket W5500:** Chip Ethernet pada Easycon FX3UE memiliki batas socket TCP terbatas (6 socket). Karena itu, `plc_manual_control.py` menggunakan **1 shared socket** dengan `threading.Lock()` dan *idle timeout* 30 detik, sementara `plc_reader.py` menggunakan 1 koneksi persisten Modbus TCP.

---

## 3. Alur Data End-to-End

### A. Alur Pembacaan Sensor & Pencatatan Aktivasi Pompa (5 Hz)

```mermaid
sequenceDiagram
    participant PLC as PLC FX3U (:502)
    participant PR as plc_reader.py
    participant DB as SQLite WAL
    participant FE as Web Dashboard

    loop Setiap 0.2 detik (5 Hz)
        PR->>PLC: read_coils(addr=0, count=16)
        PLC-->>PR: bits Y000..Y010
        PR->>PLC: read_holding_registers(D200..D1115)
        PLC-->>PR: INT16 / FLOAT32 CDAB
        PR->>PR: Decode & validasi metadata port sensor
        alt Transisi coil 0 -> 1
            PR->>DB: start_pump_activation()
        else Transisi coil 1 -> 0
            PR->>DB: finish_pump_activation()
        end
        alt Interval DB tercapai (default 300s)
            PR->>DB: append_sensor_journal() + save_snapshot()
        end
    end
    FE->>PR: GET /api/sensors & /api/sensor-health
    PR-->>FE: JSON live sensor + diagnostik port
```

### B. Alur Kontrol Manual Aktuator & Mode (`M`)

```mermaid
sequenceDiagram
    participant U as Admin/Operator (Web)
    participant API as FastAPI (main.py)
    participant MC as plc_manual_control.py
    participant PLC as PLC FX3U (:5556)

    U->>API: POST /api/manual-control/actuator {session_token, actuator_id, state}
    API->>API: verify_session(token)
    API->>MC: set_actuator_state(actuator_id, target_on)
    MC->>PLC: E00 read Y, X, M0..M127, M496..M703
    PLC-->>MC: Snapshot bit aktual
    MC->>MC: Validasi X004 (E-Stop), M10/M40, interlock pH Up/Down
    MC->>PLC: Force ON/OFF ('7'/'8') bit M terkait
    Note over MC,PLC: Untuk Valve Pot 1-3 (Y005-Y007),<br/>jika self-latch masih aktif saat OFF,<br/>kirim pulse M21 (80 ms).
    MC->>PLC: E00 read-back verifikasi (setelah jeda 50 ms)
    PLC-->>MC: Status Y/X/M terbaru
    MC-->>API: {ok, message, notes, state}
    API-->>U: JSON respons (no-store)
```

### C. Alur Sinkronisasi Setpoint & Jadwal Lampu

1. Saat pengguna menyimpan setpoint dari halaman **Pengaturan** atau **Digital Twin** (`POST /api/manual-control/setpoints` atau `POST /api/state/settings`):
   - Backend memvalidasi batas `min < max`.
   - Backend menulis langsung ke register `D` PLC via `E10` (`:5556`):
     - `TDS Min/Max` (`D1300`, `D1301`) + setpoint tengah `D1200` (`FLOAT32`).
     - `pH Min/Max` (`D1310`, `D1312`) + setpoint tengah `D1240` (`FLOAT32`).
     - `Target Debit` (`D1160`).
     - `Jadwal Lampu HH:MM:SS` (`D1320`–`D1327`) sekaligus langsung menyelaraskan `M19` & `M15`.
     - `Ambang Tanah Pot 1–3` (`D544`–`D547`, `D644`–`D647`, `D744`–`D747`) dalam konversi ADC terbalik (`DRY=700`, `WET=350`).
   - Backend juga menyimpan salinan ke tabel `app_settings` di SQLite agar grafik, riwayat, dan bot Telegram selalu sinkron.
2. Task latar `grow_light_schedule_loop()` (tiap 2 detik) memanggil `sync_grow_light_schedule_step()` untuk memastikan status aktual `Y001` mengikuti jadwal aktif berdasarkan jam lokal Jetson Nano (selama tidak dalam E-Stop, mode manual `M25`, atau di-override sementara oleh pengguna).

---

## 4. Topologi Jaringan & Domain

- **PLC Easycon FX3UE:** `192.168.1.10` (Modbus TCP `:502`, MELSOFT/Easycon TCP `:5556`)
- **Jetson Nano Web Backend:** `0.0.0.0:8000` → dipublikasikan ke `https://omnifarm.site` melalui Cloudflare Tunnel
- **Jetson Nano Web Terminal (`ttyd`):** `127.0.0.1:7681` → dipublikasikan ke `https://terminal.omnifarm.site` melalui Cloudflare Tunnel
- **Metriks `cloudflared`:** `127.0.0.1:20241/ready` (dipantau oleh `backend/tunnel.py` dan `omnifarm-watchdog.sh`)
- **Switch Ethernet:** TP-Link LS1005 menghubungkan PLC, Jetson Nano, dan router Wi-Fi secara lokal berkabel.
- **RS485-1 (Media Tanah):** Modbus RTU Slave ID `1`, `H3071` (konfigurasi serial di `D8400`) untuk probe NPK + pH Tanah.
- **RS485-2 (Hidroponik):** Modbus RTU Slave ID `1`, `H3081` (konfigurasi serial di `D8420`) untuk sensor EC/TDS.
- **Serial SC-09:** Menghubungkan PLC Easycon FX3U-32MR dengan HMI Haiwell B7H secara independen (penuh *offline*).

---

## 5. Desain Perangkat Keras & Pembagian 3 Zona Panel

- **Panel Kendali:** 400 × 300 × 150 mm, boks baja beroda putar berpengunci + konektor *aviation plug* kedap air (2/3/4-pin).
- **Zona Atas:** Blok terminal, *buck converter* LM2596, PSU DIN rail 24 VDC & 12 VDC, MCB 2 A.
- **Zona Tengah:** NVIDIA Jetson Nano, adaptor Wi-Fi USB, transmiter RS485 TDS, PLC Easycon FX3U-32MR.
- **Zona Bawah:** *Switch* Ethernet TP-Link LS1005, modul DMS sensor pH, konverter 4–20 mA, transmiter PT100, 9 relai Omron MY2N 12 V 5 A, dan kipas pendingin samping.
