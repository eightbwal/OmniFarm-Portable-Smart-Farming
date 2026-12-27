import asyncio
import math
import struct
import time
import random
from datetime import datetime
from config import (
    PLC_IP, PLC_PORT, PLC_UNIT_ID,
    LIVE_POLL_SEC, DB_SAVE_INTERVAL_SEC,
    SIMULATION_MODE, REGISTER_MAP, PUMP_REGISTER_MAP,
    USE_INVERSE_SOIL_ADC, ADC_DRY, ADC_WET
)
from database import (
    save_snapshot, save_pump_activation,
    start_pump_activation, finish_pump_activation,
    get_central_state
)
from notifier import record_event
from pymodbus.client.sync import ModbusTcpClient

# Register 16-bit integer (int16) vs 32-bit float little-endian (float_LE)
INT16_PARAMS = {"tds", "soil_n", "soil_p", "soil_k"}

latest_plc_data = {
    param_id: cfg["sim_base"] for param_id, cfg in REGISTER_MAP.items()
}
plc_connected = bool(SIMULATION_MODE)

# Metadata diagnostik port sensor (diisi tiap polling tanpa menambah request Modbus)
latest_sensor_meta = {
    param_id: {
        "raw": cfg["sim_base"],
        "value": cfg["sim_base"],
        "d_reg": cfg["d_reg"],
        "read_ok": bool(SIMULATION_MODE),
        "error": None,
        "last_ok_ts": time.monotonic() if SIMULATION_MODE else 0.0,
        "last_change_ts": time.monotonic() if SIMULATION_MODE else 0.0,
    }
    for param_id, cfg in REGISTER_MAP.items()
}

# State tracking sesi pompa (0 = mati, 1 = menyala)
active_pump_sessions = {}
latest_pump_states = {reg_key: 0 for reg_key in PUMP_REGISTER_MAP}

# Cache interval penyimpanan DB. Sebelumnya get_central_state() dipanggil tiap
# detik dari event loop (termasuk DELETE sesi kedaluwarsa), membebani disk dan
# berpotensi memblokir server. Nilai ini cukup disegarkan tiap 10 detik.
_db_interval_cache = float(max(5, int(DB_SAVE_INTERVAL_SEC)))
_db_interval_checked_ts = 0.0
_DB_INTERVAL_REFRESH_SEC = 10.0


async def _resolve_db_interval(loop) -> int:
    global _db_interval_cache, _db_interval_checked_ts
    now = time.time()
    if now - _db_interval_checked_ts >= _DB_INTERVAL_REFRESH_SEC:
        try:
            c_state = await loop.run_in_executor(None, get_central_state)
            db_interval_sec = int(c_state.get("update_interval_seconds", 0) or 0)
            if db_interval_sec <= 0:
                db_interval_sec = max(
                    5,
                    int(round(float(c_state.get("update_interval_minutes", 5)) * 60))
                )
            _db_interval_cache = db_interval_sec
        except Exception as e:
            print(f"[PLC] Gagal membaca interval DB, memakai nilai terakhir: {e}")
        _db_interval_checked_ts = now
    return int(_db_interval_cache)

def format_duration(seconds: int) -> str:
    seconds = max(1, int(round(seconds)))
    m, s = divmod(seconds, 60)
    h, m = divmod(m, 60)
    parts = []
    if h > 0:
        parts.append(f"{h} jam")
    if m > 0:
        parts.append(f"{m} menit")
    parts.append(f"{s} detik")
    return " ".join(parts)

def process_pump_states(current_states: dict):
    global active_pump_sessions, latest_pump_states
    now = datetime.now()
    now_ts = time.time()
    now_str = now.strftime("%Y-%m-%d %H:%M:%S")

    for reg_key, p_cfg in PUMP_REGISTER_MAP.items():
        curr_val = 1 if current_states.get(reg_key) else 0
        prev_val = latest_pump_states.get(reg_key, 0)

        # Transisi 0 -> 1: Pompa mulai menyala (Tercatat Tepat Waktu saat bernilai 1)
        if prev_val == 0 and curr_val == 1:
            target_param = p_cfg["target_param"]
            init_val = float(latest_plc_data.get(target_param, 0.0))
            date_iso = now_str.split(" ")[0]

            # Catat langsung ke database detik itu juga saat bernilai 1
            log_id = start_pump_activation(
                pump_id=p_cfg["id"],
                pump_name=p_cfg["name"],
                pump_register=p_cfg["register"],
                target_param=target_param,
                start_time=now_str,
                date_iso=date_iso,
                initial_value=init_val,
                valve_register=p_cfg.get("valve_register")
            )

            active_pump_sessions[reg_key] = {
                "log_id": log_id,
                "start_time": now_str,
                "start_ts": now_ts,
                "initial_value": init_val
            }
            print(f"[PUMP START] {p_cfg['name']} ({reg_key}) MENYALA pada {now_str} (Nilai Awal {target_param.upper()}: {init_val}) [Log ID: {log_id}]")

        # Transisi 1 -> 0: Pompa selesai menyala
        elif prev_val == 1 and curr_val == 0:
            session = active_pump_sessions.pop(reg_key, None)
            if session:
                log_id = session.get("log_id")
                start_time = session["start_time"]
                start_ts = session["start_ts"]
                init_val = session.get("initial_value", 0.0)
                end_time = now_str
                duration_sec = max(1, int(round(now_ts - start_ts)))
                duration_fmt = format_duration(duration_sec)
                date_iso = start_time.split(" ")[0]
                target_param = p_cfg["target_param"]
                final_val = float(latest_plc_data.get(target_param, 0.0))

                finish_pump_activation(
                    log_id=log_id,
                    pump_id=p_cfg["id"],
                    pump_name=p_cfg["name"],
                    pump_register=p_cfg["register"],
                    target_param=target_param,
                    start_time=start_time,
                    end_time=end_time,
                    duration_seconds=duration_sec,
                    duration_formatted=duration_fmt,
                    date_iso=date_iso,
                    initial_value=init_val,
                    final_value=final_val,
                    valve_register=p_cfg.get("valve_register")
                )
                print(f"[PUMP STOP] {p_cfg['name']} ({reg_key}) BERAKHIR pada {now_str} (Durasi: {duration_fmt}, {target_param.upper()}: {init_val} -> {final_val})")

        latest_pump_states[reg_key] = curr_val

def decode_raw_and_value(param_id: str, regs: list, cfg: dict) -> tuple:
    if param_id in INT16_PARAMS:
        raw_val = regs[0]
        if cfg.get("signed") and raw_val >= 32768:
            raw_val -= 65536
        raw_float = float(raw_val) * cfg.get("scale", 1.0)
    else:
        # 32-bit float Little-Endian (CDAB) khas Mitsubishi / Easycon FX3U
        raw_float = struct.unpack("<f", struct.pack("<HH", regs[0], regs[1]))[0]
        if not math.isfinite(raw_float):
            raise ValueError("Nilai float PLC bukan angka yang valid")

    if USE_INVERSE_SOIL_ADC and param_id.startswith("moist_pot"):
        pct = ((ADC_DRY - raw_float) / (ADC_DRY - ADC_WET)) * 100.0
        return round(raw_float, 2), round(max(0.0, min(100.0, pct)), 1)

    if param_id == "flow_rate":
        return round(raw_float, 2), round(max(0.0, float(raw_float)), 2)

    return round(raw_float, 2), round(raw_float, 2)


def decode_value(param_id: str, regs: list, cfg: dict) -> float:
    _, val = decode_raw_and_value(param_id, regs, cfg)
    return val


_plc_client = None
_plc_next_connect_attempt = 0.0
_PLC_RECONNECT_DELAY_SEC = 3.0
_last_flow_read_error_ts = 0.0


def _log_flow_read_error(message: str):
    global _last_flow_read_error_ts
    now = time.monotonic()
    if now - _last_flow_read_error_ts >= 10.0:
        print("[PLC FLOW READ ERROR] {}".format(message))
        _last_flow_read_error_ts = now

def get_modbus_client():
    global _plc_client, _plc_next_connect_attempt
    try:
        now = time.monotonic()
        if _plc_client is None and now < _plc_next_connect_attempt:
            return None
        if _plc_client is None:
            _plc_client = ModbusTcpClient(host=PLC_IP, port=PLC_PORT, timeout=1.5)
        if not _plc_client.is_socket_open():
            if not _plc_client.connect():
                try:
                    _plc_client.close()
                except Exception:
                    pass
                _plc_client = None
                _plc_next_connect_attempt = now + _PLC_RECONNECT_DELAY_SEC
                print(f"[PLC] Tidak dapat membuka Modbus TCP ke {PLC_IP}:{PLC_PORT}; mencoba kembali dalam {_PLC_RECONNECT_DELAY_SEC:g} detik.")
                return None
        _plc_next_connect_attempt = 0.0
        return _plc_client
    except Exception as e:
        print(f"[MODBUS CLIENT ERROR] {e}")
        _plc_next_connect_attempt = time.monotonic() + _PLC_RECONNECT_DELAY_SEC
        try:
            if _plc_client:
                _plc_client.close()
        except Exception:
            pass
        _plc_client = None
        return None


def read_plc_sync() -> tuple:
    global _plc_client, _plc_next_connect_attempt
    parsed_values = {}
    pump_coils = {}

    client = get_modbus_client()
    if client is None:
        return parsed_values, pump_coils, False

    try:
        successful_reads = 0
        # 1. BACA COIL OUTPUT POMPA & VALVE TERLEBIH DAHULU (Y0 - Y7, Y10)
        # Prioritas utama agar pendeteksian pompa menyala (nilai 1) tepat waktu dan instan
        try:
            resp_coils = client.read_coils(address=0, count=16, unit=PLC_UNIT_ID)
            if resp_coils and not resp_coils.isError():
                successful_reads += 1
                bits = resp_coils.bits
                for reg_key, p_cfg in PUMP_REGISTER_MAP.items():
                    addr = p_cfg["coil_addr"]
                    pump_coils[reg_key] = 1 if (addr < len(bits) and bits[addr]) else 0
        except Exception as coil_err:
            print(f"[PLC COIL READ ERROR] {coil_err}")

        # 2. Baca register nilai parameter sensor
        # D1115-D1116 dibaca ulang pada setiap putaran polling (target 0,2 dtk).
        # Nilai flow_rate langsung diterbitkan; tidak ditahan sebagai nilai puncak.
        now_mono = time.monotonic()
        for param_id, cfg in REGISTER_MAP.items():
            meta = latest_sensor_meta.get(param_id)
            try:
                word_count = 1 if param_id in INT16_PARAMS else 2
                resp = client.read_holding_registers(
                    address=cfg["d_reg"], count=word_count, unit=PLC_UNIT_ID
                )
                if resp and not resp.isError():
                    raw_val, final_val = decode_raw_and_value(param_id, resp.registers, cfg)
                    parsed_values[param_id] = final_val
                    if meta is not None:
                        prev_raw = meta.get("raw")
                        meta["raw"] = raw_val
                        meta["value"] = final_val
                        meta["read_ok"] = True
                        meta["error"] = None
                        meta["last_ok_ts"] = now_mono
                        if prev_raw is None or abs(float(raw_val) - float(prev_raw)) > 1e-6:
                            meta["last_change_ts"] = now_mono
                else:
                    if meta is not None:
                        meta["read_ok"] = False
                        meta["error"] = "Register D{} ditolak PLC".format(cfg["d_reg"])
                    if param_id == "flow_rate":
                        _log_flow_read_error("Pembacaan D{} ditolak PLC.".format(cfg["d_reg"]))
            except Exception as reg_err:
                if meta is not None:
                    meta["read_ok"] = False
                    meta["error"] = str(reg_err)
                if param_id == "flow_rate":
                    _log_flow_read_error("D{}: {}".format(cfg["d_reg"], reg_err))

        # TCP socket yang masih terbuka belum tentu berarti PLC masih menjawab.
        # Tampilkan putus jika seluruh permintaan Modbus gagal, lalu buang client
        # agar percobaan berikutnya membuat koneksi bersih.
        successful_reads += len(parsed_values)
        if successful_reads == 0:
            try:
                client.close()
            except Exception:
                pass
            _plc_client = None
            _plc_next_connect_attempt = time.monotonic() + _PLC_RECONNECT_DELAY_SEC
            return parsed_values, pump_coils, False

    except Exception as e:
        print(f"[PLC COMMUNICATION ERROR] {e}")
        try:
            if _plc_client:
                _plc_client.close()
        except Exception:
            pass
        _plc_client = None
        _plc_next_connect_attempt = time.monotonic() + _PLC_RECONNECT_DELAY_SEC
        return parsed_values, pump_coils, False

    return parsed_values, pump_coils, True


async def poll_plc_loop():
    global latest_plc_data, plc_connected
    last_db_save = 0.0
    last_db_error_ts = 0.0
    loop = asyncio.get_event_loop()
    prev_connected = None
    disconnect_count = 0
    disconnect_ts = 0.0

    while True:
        try:
            if SIMULATION_MODE:
                plc_connected = True
                for param_id, cfg in REGISTER_MAP.items():
                    delta = random.uniform(-0.8, 0.8) * cfg["scale"]
                    if cfg["scale"] >= 1.0:
                        delta = random.uniform(-1.5, 1.5)
                    latest_plc_data[param_id] = round(max(0.0, latest_plc_data[param_id] + delta), 2)
                await asyncio.sleep(LIVE_POLL_SEC)
                continue

            parsed_values, pump_coils, connected = await loop.run_in_executor(None, read_plc_sync)
            plc_connected = connected

            # Deteksi transisi koneksi PLC (dengan toleransi 2x kegagalan berturut-turut)
            if not connected:
                disconnect_count += 1
                if disconnect_count == 2 and prev_connected is not False:
                    prev_connected = False
                    disconnect_ts = time.time()
                    record_event(
                        category="PLC",
                        event_type="DISCONNECTED",
                        status="ALERT",
                        title="Kontroler PLC FX3U Terputus",
                        details=f"Modbus TCP ({PLC_IP}:{PLC_PORT}) tidak merespons.\nPeriksa kabel LAN eth0 atau daya kontroler PLC.",
                        notify=True
                    )
            else:
                if prev_connected is False:
                    dur_sec = int(time.time() - disconnect_ts) if disconnect_ts > 0 else 0
                    record_event(
                        category="PLC",
                        event_type="CONNECTED",
                        status="RECOVER",
                        title="Kontroler PLC FX3U Terhubung Kembali",
                        details=f"Komunikasi Modbus TCP ke {PLC_IP}:{PLC_PORT} normal.",
                        duration_sec=dur_sec,
                        notify=True
                    )
                prev_connected = True
                disconnect_count = 0

            if parsed_values:
                latest_plc_data.update(parsed_values)
                now_ts = time.time()
                db_interval_sec = await _resolve_db_interval(loop)
                if not SIMULATION_MODE and (now_ts - last_db_save >= db_interval_sec):
                    # Penulisan SQLite dijalankan di thread agar event loop tetap
                    # melayani /health dan permintaan dashboard. Error DB tidak boleh
                    # menandai PLC sebagai terputus atau memicu retry 5x/detik.
                    if now_ts - last_db_error_ts >= 30.0:
                        try:
                            await loop.run_in_executor(None, save_snapshot, dict(parsed_values))
                            last_db_save = now_ts
                            last_db_error_ts = 0.0
                        except Exception as db_err:
                            last_db_error_ts = now_ts
                            print(f"[PLC DB SAVE ERROR] {db_err}")

            if pump_coils:
                try:
                    await loop.run_in_executor(None, process_pump_states, dict(pump_coils))
                except Exception as pump_err:
                    print(f"[PLC PUMP STATE ERROR] {pump_err}")

        except Exception as e:
            plc_connected = False
            print(f"[PLC ERROR] {e}")

        await asyncio.sleep(LIVE_POLL_SEC)


def get_plc_status() -> dict:
    active = [p_cfg["name"] for reg_key, p_cfg in PUMP_REGISTER_MAP.items() if latest_pump_states.get(reg_key)]
    return {
        "connected": bool(plc_connected),
        "simulation": bool(SIMULATION_MODE),
        "pump_states": latest_pump_states,
        "active_pumps": active
    }


def _evaluate_single_sensor_port(param_id: str, meta: dict, npk_all_zero: bool) -> dict:
    d_reg_lbl = "D{}".format(meta.get("d_reg", ""))
    raw = meta.get("raw")
    val = meta.get("value", latest_plc_data.get(param_id))
    read_ok = bool(meta.get("read_ok"))

    if not plc_connected:
        return {
            "param_id": param_id,
            "d_reg": d_reg_lbl,
            "status": "offline",
            "installed": False,
            "label": "PLC Terputus",
            "reason": "Kontroler PLC sedang tidak terhubung",
            "raw": raw,
            "value": val,
            "read_ok": False,
        }

    if SIMULATION_MODE:
        return {
            "param_id": param_id,
            "d_reg": d_reg_lbl,
            "status": "connected",
            "installed": True,
            "label": "Terpasang",
            "reason": "Mode simulasi aktif",
            "raw": raw,
            "value": val,
            "read_ok": True,
        }

    if not read_ok or raw is None or (isinstance(raw, float) and not math.isfinite(raw)):
        return {
            "param_id": param_id,
            "d_reg": d_reg_lbl,
            "status": "disconnected",
            "installed": False,
            "label": "Tidak Terbaca",
            "reason": meta.get("error") or "Register PLC error / NaN",
            "raw": raw,
            "value": val,
            "read_ok": False,
        }

    raw_f = float(raw)

    # 1. Sensor Kelembapan Tanah ADC Terbalik (ADC_DRY=700, ADC_WET=350)
    if param_id.startswith("moist_pot"):
        if raw_f <= 5.0:
            return {
                "param_id": param_id, "d_reg": d_reg_lbl,
                "status": "disconnected", "installed": False,
                "label": "Port Lepas",
                "reason": "Raw ADC {:.0f} (open-circuit / tidak terpasang di port {})".format(raw_f, d_reg_lbl),
                "raw": raw_f, "value": val, "read_ok": True,
            }
        if raw_f >= 990.0:
            return {
                "param_id": param_id, "d_reg": d_reg_lbl,
                "status": "disconnected", "installed": False,
                "label": "Port Lepas",
                "reason": "Raw ADC {:.0f} (>=990, kabel sensor lepas / open-circuit di {})".format(raw_f, d_reg_lbl),
                "raw": raw_f, "value": val, "read_ok": True,
            }
        if raw_f > 850.0:
            return {
                "param_id": param_id, "d_reg": d_reg_lbl,
                "status": "suspect", "installed": False,
                "label": "Periksa Port",
                "reason": "Raw ADC {:.0f} sangat ekstrem (>850); periksa konektor atau media sangat kering".format(raw_f),
                "raw": raw_f, "value": val, "read_ok": True,
            }
        return {
            "param_id": param_id, "d_reg": d_reg_lbl,
            "status": "connected", "installed": True,
            "label": "Terpasang",
            "reason": "Sinyal ADC normal (raw {:.0f} pada {})".format(raw_f, d_reg_lbl),
            "raw": raw_f, "value": val, "read_ok": True,
        }

    # 2. Sensor TDS (D960)
    if param_id == "tds":
        if raw_f <= 0.0 or raw_f >= 10000.0:
            return {
                "param_id": param_id, "d_reg": d_reg_lbl,
                "status": "disconnected", "installed": False,
                "label": "Port Lepas",
                "reason": "Nilai raw TDS {:.0f} di luar rentang fisik (0 atau >=10000 ppm)".format(raw_f),
                "raw": raw_f, "value": val, "read_ok": True,
            }
        return {
            "param_id": param_id, "d_reg": d_reg_lbl,
            "status": "connected", "installed": True,
            "label": "Terpasang",
            "reason": "Sinyal TDS normal (raw {:.0f} pada {})".format(raw_f, d_reg_lbl),
            "raw": raw_f, "value": val, "read_ok": True,
        }

    # 3. Sensor pH Air & pH Tanah
    if param_id in ("ph_hydro", "soil_ph"):
        if raw_f <= 0.05 or raw_f > 14.5:
            return {
                "param_id": param_id, "d_reg": d_reg_lbl,
                "status": "disconnected", "installed": False,
                "label": "Port Lepas",
                "reason": "Nilai raw pH {:.2f} di luar rentang fisik (0.05–14.5 pH)".format(raw_f),
                "raw": raw_f, "value": val, "read_ok": True,
            }
        return {
            "param_id": param_id, "d_reg": d_reg_lbl,
            "status": "connected", "installed": True,
            "label": "Terpasang",
            "reason": "Sinyal pH normal (raw {:.2f} pada {})".format(raw_f, d_reg_lbl),
            "raw": raw_f, "value": val, "read_ok": True,
        }

    # 4. Sensor Suhu Air & Suhu Ruang
    if param_id in ("temp_water", "room_temp"):
        if raw_f <= -5.0 or raw_f == 0.0 or raw_f >= 85.0:
            return {
                "param_id": param_id, "d_reg": d_reg_lbl,
                "status": "disconnected", "installed": False,
                "label": "Port Lepas",
                "reason": "Nilai raw suhu {:.2f} °C di luar rentang fisik (probe lepas/error)".format(raw_f),
                "raw": raw_f, "value": val, "read_ok": True,
            }
        return {
            "param_id": param_id, "d_reg": d_reg_lbl,
            "status": "connected", "installed": True,
            "label": "Terpasang",
            "reason": "Sinyal suhu normal (raw {:.2f} °C pada {})".format(raw_f, d_reg_lbl),
            "raw": raw_f, "value": val, "read_ok": True,
        }

    # 5. Sensor Debit Air (Flowmeter D1115)
    if param_id == "flow_rate":
        if raw_f < 0.0 or raw_f > 50.0:
            return {
                "param_id": param_id, "d_reg": d_reg_lbl,
                "status": "disconnected", "installed": False,
                "label": "Error Sinyal",
                "reason": "Nilai raw debit {:.2f} L/mnt di luar rentang fisik (>50)".format(raw_f),
                "raw": raw_f, "value": val, "read_ok": True,
            }
        if raw_f <= 0.01:
            return {
                "param_id": param_id, "d_reg": d_reg_lbl,
                "status": "idle", "installed": True,
                "label": "Standby",
                "reason": "Aliran 0.0 L/mnt pada {} (normal saat pompa mati; cek port bila pompa aktif)".format(d_reg_lbl),
                "raw": raw_f, "value": val, "read_ok": True,
            }
        return {
            "param_id": param_id, "d_reg": d_reg_lbl,
            "status": "connected", "installed": True,
            "label": "Terpasang",
            "reason": "Pulsa aliran aktif ({:.2f} L/mnt pada {})".format(raw_f, d_reg_lbl),
            "raw": raw_f, "value": val, "read_ok": True,
        }

    # 6. Probe RS485 NPK Tanah (3-in-1: soil_n, soil_p, soil_k)
    if param_id in ("soil_n", "soil_p", "soil_k"):
        if raw_f < 0.0 or raw_f >= 2000.0:
            return {
                "param_id": param_id, "d_reg": d_reg_lbl,
                "status": "disconnected", "installed": False,
                "label": "Port Lepas",
                "reason": "Nilai raw NPK {:.0f} tidak valid (>=2000 pada {})".format(raw_f, d_reg_lbl),
                "raw": raw_f, "value": val, "read_ok": True,
            }
        if npk_all_zero:
            return {
                "param_id": param_id, "d_reg": d_reg_lbl,
                "status": "disconnected", "installed": False,
                "label": "Probe Lepas",
                "reason": "N, P, dan K serentak bernilai 0 (probe RS485 NPK tidak terdeteksi)",
                "raw": raw_f, "value": val, "read_ok": True,
            }
        return {
            "param_id": param_id, "d_reg": d_reg_lbl,
            "status": "connected", "installed": True,
            "label": "Terpasang",
            "reason": "Probe RS485 NPK merespons (raw {:.0f} pada {})".format(raw_f, d_reg_lbl),
            "raw": raw_f, "value": val, "read_ok": True,
        }

    return {
        "param_id": param_id, "d_reg": d_reg_lbl,
        "status": "connected", "installed": True,
        "label": "Terpasang",
        "reason": "Sinyal sensor normal ({})".format(d_reg_lbl),
        "raw": raw_f, "value": val, "read_ok": True,
    }


def get_sensor_port_health() -> dict:
    # Cek apakah ketiga parameter probe RS485 NPK serentak 0
    npk_raws = [
        latest_sensor_meta.get(k, {}).get("raw")
        for k in ("soil_n", "soil_p", "soil_k")
    ]
    npk_all_zero = all(r is not None and float(r) == 0.0 for r in npk_raws)

    sensors_out = {}
    counts = {"total": 0, "connected": 0, "suspect": 0, "disconnected": 0, "idle": 0, "offline": 0}
    for param_id in REGISTER_MAP:
        meta = latest_sensor_meta.get(param_id, {})
        info = _evaluate_single_sensor_port(param_id, meta, npk_all_zero)
        sensors_out[param_id] = info
        counts["total"] += 1
        st = info["status"]
        if st in counts:
            counts[st] += 1

    return {
        "plc_connected": bool(plc_connected),
        "simulation": bool(SIMULATION_MODE),
        "summary": counts,
        "sensors": sensors_out,
    }

