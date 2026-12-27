"""
Modul Kontrol Manual Aktuator PLC Easycon FX3UE (TCP 5556).

Berkomunikasi langsung dengan PLC melalui protokol MELSOFT TCP port 5556
menggunakan perintah baca E00 dan perintah tulis bit atomik Force ON/OFF (7/8)
sehingga:
  - Tidak mengubah alamat PLC yang sudah ditentukan di program ladder.
  - Tidak mengganggu koneksi Modbus TCP port 502 milik plc_reader.py.
  - Tidak mengubah atau menghapus data apa pun di database.
Kompatibel dengan Python 3.6+.
"""

import os
import socket
import struct
import threading
import time
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from config import ADC_DRY, ADC_WET, PLC_IP, SIMULATION_MODE

PLC_EASYCON_PORT = int(os.getenv("OMNIFARM_PLC_EASYCON_PORT", "5556"))
PLC_CTRL_TIMEOUT_SEC = float(os.getenv("OMNIFARM_PLC_CTRL_TIMEOUT", "1.8"))

FX_REQ_STX = 0x82
FX_RESP_STX = 0x02
FX_ETX = 0x03
FX_ACK = 0x06
FX_NAK = 0x15

# Alamat memori E00 (byte-packed) sesuai pemetaan resmi Easycon FX3UE
E00_M_BASE = 0x8800   # M0..M7679 (8 bit/byte)
E00_Y_BASE = 0x8BC0   # Y000..Y377 oktal (8 bit/byte)
E00_X_BASE = 0x8CA0   # X000..X377 oktal (8 bit/byte)
E00_D_BASE = 0x4000   # D0..D7999 (2 byte/register)

# Alamat bit untuk perintah atomik Force ON ('7') / Force OFF ('8') pada M0..M1023
FX_FORCE_M_BASE = 0x0800

# Pemetaan aktuator tetap sesuai program ladder PLC asli (TIDAK DIUBAH)
# Hidroponik:
#   M10  = Enable Sistem Hidroponik (!X004 & !M100)
#   M11  = Tahan Otomatis Hidroponik (memblokir cabang auto Y000/Y002/Y003 & seluruh Y004)
#   M14 -> Y000 (Pompa AB Mix)
#   M12 -> Y002 (Pompa pH Up)
#   M13 -> Y003 (Pompa pH Down)
#   M16 -> Y004 (Pompa Pengenceran / Air)
# Media Tanah:
#   M40  = Enable Sistem Media Tanah (!X004 & !M111)
#   M21  = Stop Semua Penyiraman Media Tanah (memutus Y005, Y006, Y007, Y010)
#   M22 -> Y005 (Valve Pot 1 -> otomatis menyalakan Pompa Tanah Y010)
#   M23 -> Y006 (Valve Pot 2 -> otomatis menyalakan Pompa Tanah Y010)
#   M24 -> Y007 (Valve Pot 3 -> otomatis menyalakan Pompa Tanah Y010)
#   Y010 = Pompa Utama Penyiraman Media Tanah (M40 & (Y005 | Y006 | Y007) & !M21)

ACTUATOR_SPECS: List[Dict[str, Any]] = [
    # --- Grup Hidroponik ---
    {
        "id": "ab_mix",
        "group": "hidroponik",
        "name": "Pompa AB Mix",
        "short_name": "AB Mix",
        "description": "Menambah larutan nutrisi AB Mix ke tangki hidroponik.",
        "output_register": "Y000",
        "y_bit": 0,
        "manual_register": "M14",
        "m_bit": 14,
        "target_param": "tds",
        "sensor_label": "TDS",
        "sensor_unit": "ppm",
        "auto_rule": "",
        "kind": "pump",
        "interlock_id": None,
        "blocked_by_inhibit": False,
    },
    {
        "id": "ph_up",
        "group": "hidroponik",
        "name": "Pompa pH Up",
        "short_name": "pH Up",
        "description": "Menaikkan kadar pH larutan hidroponik.",
        "output_register": "Y002",
        "y_bit": 2,
        "manual_register": "M12",
        "m_bit": 12,
        "target_param": "ph_hydro",
        "sensor_label": "pH Air",
        "sensor_unit": "pH",
        "auto_rule": "",
        "kind": "pump",
        "interlock_id": "ph_down",
        "blocked_by_inhibit": False,
    },
    {
        "id": "ph_down",
        "group": "hidroponik",
        "name": "Pompa pH Down",
        "short_name": "pH Down",
        "description": "Menurunkan kadar pH larutan hidroponik.",
        "output_register": "Y003",
        "y_bit": 3,
        "manual_register": "M13",
        "m_bit": 13,
        "target_param": "ph_hydro",
        "sensor_label": "pH Air",
        "sensor_unit": "pH",
        "auto_rule": "",
        "kind": "pump",
        "interlock_id": "ph_up",
        "blocked_by_inhibit": False,
    },
    {
        "id": "pengenceran",
        "group": "hidroponik",
        "name": "Pompa Pengenceran",
        "short_name": "Pengenceran",
        "description": "Menambah air tawar untuk pengenceran larutan nutrisi.",
        "output_register": "Y004",
        "y_bit": 4,
        "manual_register": "M16",
        "m_bit": 16,
        "target_param": "tds",
        "sensor_label": "TDS",
        "sensor_unit": "ppm",
        "auto_rule": "",
        "kind": "pump",
        "interlock_id": None,
        "blocked_by_inhibit": True,  # Pada ladder step 424, ANI M11 memblokir Y004
    },
    # --- Grup Media Tanah ---
    {
        "id": "valve_pot1",
        "group": "tanah",
        "name": "Valve Pot 1",
        "short_name": "Pot 1",
        "description": "Membuka aliran penyiraman air untuk zona Pot 1.",
        "output_register": "Y005",
        "y_bit": 5,
        "manual_register": "M22",
        "m_bit": 22,
        "dry_m_bit": 500,
        "target_param": "moist_pot1",
        "sensor_label": "Kelembapan",
        "sensor_unit": "%",
        "auto_rule": "",
        "kind": "valve",
        "interlock_id": None,
        "blocked_by_inhibit": True,
    },
    {
        "id": "valve_pot2",
        "group": "tanah",
        "name": "Valve Pot 2",
        "short_name": "Pot 2",
        "description": "Membuka aliran penyiraman air untuk zona Pot 2.",
        "output_register": "Y006",
        "y_bit": 6,
        "manual_register": "M23",
        "m_bit": 23,
        "dry_m_bit": 600,
        "target_param": "moist_pot2",
        "sensor_label": "Kelembapan",
        "sensor_unit": "%",
        "auto_rule": "",
        "kind": "valve",
        "interlock_id": None,
        "blocked_by_inhibit": True,
    },
    {
        "id": "valve_pot3",
        "group": "tanah",
        "name": "Valve Pot 3",
        "short_name": "Pot 3",
        "description": "Membuka aliran penyiraman air untuk zona Pot 3.",
        "output_register": "Y007",
        "y_bit": 7,
        "manual_register": "M24",
        "m_bit": 24,
        "dry_m_bit": 700,
        "target_param": "moist_pot3",
        "sensor_label": "Kelembapan",
        "sensor_unit": "%",
        "auto_rule": "",
        "kind": "valve",
        "interlock_id": None,
        "blocked_by_inhibit": True,
    },
    {
        "id": "soil_pump",
        "group": "tanah",
        "name": "Pompa Media Tanah",
        "short_name": "Pompa Tanah",
        "description": "Memompa air penyiraman ke seluruh pot yang terbuka.",
        "output_register": "Y010",
        "y_bit": 8,  # Y010 oktal = indeks 8
        "manual_register": "M22-M24",
        "m_bit": None,  # Terkopel ke Y005 | Y006 | Y007 & !M21
        "target_param": "moist_pot1",
        "sensor_label": "Valve Aktif",
        "sensor_unit": "%",
        "auto_rule": "",
        "kind": "master_pump",
        "interlock_id": None,
        "blocked_by_inhibit": True,
        "coupled_valves": ["valve_pot1", "valve_pot2", "valve_pot3"],
    },
    {
        "id": "grow_light",
        "group": "lampu",
        "name": "Lampu Grow Light",
        "short_name": "Grow Light",
        "description": "Menyalakan atau mematikan lampu tanam (Y001) secara manual.",
        "output_register": "Y001",
        "y_bit": 1,
        "manual_register": "M15",
        "m_bit": 15,
        "target_param": None,
        "sensor_label": "Jadwal Auto",
        "sensor_unit": "",
        "auto_rule": "Otomatis sesuai jadwal",
        "kind": "light",
        "interlock_id": None,
        "blocked_by_inhibit": False,
    },
]

ACTUATOR_BY_ID: Dict[str, Dict[str, Any]] = {spec["id"]: spec for spec in ACTUATOR_SPECS}

_plc_ctrl_lock = threading.Lock()
_shared_sock = None  # type: Optional[socket.socket]
_shared_sock_last_used = 0.0
_SHARED_SOCK_IDLE_SEC = 30.0
_last_snapshot_cache = None  # type: Optional[Dict[str, Any]]
_last_snapshot_ts = 0.0
_SNAPSHOT_CACHE_TTL_SEC = 0.4
_pre_emergency_light_state = None  # type: Optional[Dict[str, bool]]
_cached_light_schedule = None
_light_schedule_paused = False
_last_schedule_should_on = None


def _is_time_in_light_schedule(now_sec: int, start_sec: int, end_sec: int) -> bool:
    if start_sec < end_sec:
        return start_sec <= now_sec < end_sec
    if start_sec > end_sec:
        return now_sec >= start_sec or now_sec < end_sec
    return False


def sync_grow_light_schedule_step() -> None:
    """Sinkronkan status lampu Grow Light (Y001) dengan jadwal aktif menggunakan jam lokal Jetson."""
    global _cached_light_schedule, _light_schedule_paused, _last_schedule_should_on
    if _cached_light_schedule is None:
        try:
            sp = read_plc_setpoints()
            if sp.get("connected"):
                _cached_light_schedule = (
                    int(sp.get("light_start_hour", 6)),
                    int(sp.get("light_start_minute", 0)),
                    int(sp.get("light_start_second", 0)),
                    int(sp.get("light_end_hour", 18)),
                    int(sp.get("light_end_minute", 0)),
                    int(sp.get("light_end_second", 0)),
                )
        except Exception:
            return
    if _cached_light_schedule is None:
        return

    sh, sm, ss, eh, em, es = _cached_light_schedule
    now_dt = datetime.now()
    now_sec = now_dt.hour * 3600 + now_dt.minute * 60 + now_dt.second
    start_sec = sh * 3600 + sm * 60 + ss
    end_sec = eh * 3600 + em * 60 + es
    should_on = _is_time_in_light_schedule(now_sec, start_sec, end_sec)

    if _last_schedule_should_on is not None and should_on != _last_schedule_should_on:
        _light_schedule_paused = False
    _last_schedule_should_on = should_on

    if _light_schedule_paused:
        return

    try:
        snap = _last_snapshot_cache
        if not snap or not snap.get("connected"):
            return
        if snap.get("safety", {}).get("emergency_stop") or snap.get("modes", {}).get("system_emergency_off"):
            return
        if snap.get("modes", {}).get("manual_only_mode"):
            return
        lampu_list = snap.get("lampu") or []
        gl = lampu_list[0] if lampu_list else None
        if not gl:
            return
        actual_on = bool(gl.get("actual_on"))
        if actual_on != should_on:
            set_actuator_state("grow_light", should_on, from_schedule=True)
    except Exception:
        pass


def _save_pre_emergency_light_state(state_obj: Optional[Dict[str, bool]]) -> None:
    global _pre_emergency_light_state
    _pre_emergency_light_state = state_obj
    try:
        from database import save_central_setting
        save_central_setting("pre_emergency_light_state", state_obj)
    except Exception:
        pass


def _load_pre_emergency_light_state() -> Optional[Dict[str, bool]]:
    global _pre_emergency_light_state
    if _pre_emergency_light_state is not None:
        return _pre_emergency_light_state
    try:
        from database import get_connection
        import json as _json
        conn = get_connection()
        row = conn.execute(
            "SELECT value_json FROM app_settings WHERE key = ?",
            ("pre_emergency_light_state",),
        ).fetchone()
        conn.close()
        if row and row[0]:
            parsed = _json.loads(row[0])
            if isinstance(parsed, dict):
                _pre_emergency_light_state = parsed
                return parsed
    except Exception:
        pass
    return None

# State simulasi (hanya dipakai jika OMNIFARM_SIMULATION_MODE=true)
_sim_m_bits: Dict[int, bool] = {
    10: True,
    11: False,
    12: False,
    13: False,
    14: False,
    15: False,
    16: False,
    19: False,
    20: True,
    21: False,
    22: False,
    23: False,
    24: False,
    25: False,
    40: True,
    100: False,
    111: False,
}


class PlcManualControlError(RuntimeError):
    """Kesalahan komunikasi atau validasi saat kontrol manual PLC."""


def _compute_fx_checksum(body_with_etx: bytes) -> bytes:
    total = sum(body_with_etx) & 0xFF
    return ("%02X" % total).encode("ascii")


def _build_fx_frame(body: bytes) -> bytes:
    body_etx = body + bytes([FX_ETX])
    return bytes([FX_REQ_STX]) + body_etx + _compute_fx_checksum(body_etx)


def _build_e00_read(byte_addr: int, num_bytes: int) -> bytes:
    body = ("E00%04X%02X" % (byte_addr, num_bytes)).encode("ascii")
    return _build_fx_frame(body)


def _build_e10_write(byte_addr: int, data: bytes) -> bytes:
    body = ("E10%04X%02X%s" % (byte_addr, len(data), data.hex().upper())).encode("ascii")
    return _build_fx_frame(body)


def _build_force_m_bit(m_index: int, value: bool) -> bytes:
    if m_index < 0 or m_index > 1023:
        raise PlcManualControlError("Alamat M%d berada di luar jangkauan Force ON/OFF (0..1023)." % m_index)
    bit_addr = FX_FORCE_M_BASE + m_index
    lo = bit_addr & 0xFF
    hi = (bit_addr >> 8) & 0xFF
    cmd = "7" if value else "8"
    body = ("%s%02X%02X" % (cmd, lo, hi)).encode("ascii")
    return _build_fx_frame(body)


def _parse_fx_response(raw: bytes) -> bytes:
    if not raw:
        raise PlcManualControlError("PLC tidak mengirimkan respons.")
    if len(raw) == 1:
        if raw[0] == FX_ACK:
            return b""
        if raw[0] == FX_NAK:
            raise PlcManualControlError("PLC menolak perintah (NAK 0x15).")
        raise PlcManualControlError("Respons 1-byte tidak dikenali dari PLC: 0x%02X" % raw[0])
    if raw[0] != FX_RESP_STX:
        raise PlcManualControlError("Header respons PLC tidak valid: 0x%02X" % raw[0])
    etx_idx = raw.find(bytes([FX_ETX]), 1)
    if etx_idx == -1 or len(raw) < etx_idx + 3:
        raise PlcManualControlError("Frame respons PLC terpotong.")
    expected = _compute_fx_checksum(raw[1 : etx_idx + 1])
    actual = raw[etx_idx + 1 : etx_idx + 3].upper()
    if actual != expected:
        raise PlcManualControlError("Checksum respons PLC tidak cocok.")
    hex_str = raw[1:etx_idx].decode("ascii")
    return bytes.fromhex(hex_str)


def _exchange(sock: socket.socket, frame: bytes, timeout_sec: float = PLC_CTRL_TIMEOUT_SEC) -> bytes:
    deadline = time.monotonic() + timeout_sec
    sock.settimeout(timeout_sec)
    sock.sendall(frame)
    buf = bytearray()
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            if not buf:
                raise PlcManualControlError("Timeout menunggu respons PLC Easycon (%s:%d)." % (PLC_IP, PLC_EASYCON_PORT))
            break
        sock.settimeout(remaining)
        chunk = sock.recv(1024)
        if not chunk:
            if not buf:
                raise PlcManualControlError("Koneksi TCP ditutup oleh PLC.")
            break
        buf.extend(chunk)
        if len(buf) == 1 and buf[0] in (FX_ACK, FX_NAK):
            break
        if buf[0] == FX_RESP_STX:
            etx_idx = buf.find(bytes([FX_ETX]), 1)
            if etx_idx != -1 and len(buf) >= etx_idx + 3:
                break
            continue
        break
    return bytes(buf)


def _open_plc_socket() -> socket.socket:
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(PLC_CTRL_TIMEOUT_SEC)
    try:
        sock.connect((PLC_IP, PLC_EASYCON_PORT))
        return sock
    except OSError as exc:
        try:
            sock.close()
        except OSError:
            pass
        raise PlcManualControlError(
            "Gagal terhubung ke PLC Easycon %s:%d (%s)" % (PLC_IP, PLC_EASYCON_PORT, exc)
        )


def _get_bit(raw: bytes, bit_index: int) -> bool:
    byte_idx = bit_index // 8
    bit_off = bit_index % 8
    if byte_idx < 0 or byte_idx >= len(raw):
        return False
    return bool(raw[byte_idx] & (1 << bit_off))


def _close_shared_socket() -> None:
    global _shared_sock
    if _shared_sock is not None:
        try:
            _shared_sock.close()
        except OSError:
            pass
        _shared_sock = None


def _get_shared_socket() -> socket.socket:
    global _shared_sock, _shared_sock_last_used
    now = time.monotonic()
    if _shared_sock is not None and (now - _shared_sock_last_used) > _SHARED_SOCK_IDLE_SEC:
        _close_shared_socket()
    if _shared_sock is None:
        _shared_sock = _open_plc_socket()
    _shared_sock_last_used = now
    return _shared_sock


def _invalidate_snapshot_cache() -> None:
    global _last_snapshot_cache, _last_snapshot_ts
    _last_snapshot_cache = None
    _last_snapshot_ts = 0.0


def _read_raw_bits_with_sock(sock: socket.socket) -> Tuple[bytes, bytes, bytes, bytes]:
    y_raw = _parse_fx_response(_exchange(sock, _build_e00_read(E00_Y_BASE, 2)))
    x_raw = _parse_fx_response(_exchange(sock, _build_e00_read(E00_X_BASE, 1)))
    m_low = _parse_fx_response(_exchange(sock, _build_e00_read(E00_M_BASE, 16)))  # M0..M127
    # M496..M703 (26 bytes dari 0x883E) mencakup M500, M600, M700
    m_dry = _parse_fx_response(_exchange(sock, _build_e00_read(E00_M_BASE + 62, 26)))
    return y_raw, x_raw, m_low, m_dry


def _force_m_with_sock(sock: socket.socket, m_index: int, value: bool) -> None:
    rx = _exchange(sock, _build_force_m_bit(m_index, value))
    _parse_fx_response(rx)


def _build_snapshot_from_bits(
    y_bits: Dict[int, bool],
    x_bits: Dict[int, bool],
    m_bits: Dict[int, bool],
    connected: bool,
    sensor_data: Optional[Dict[str, Any]] = None,
    error_message: Optional[str] = None,
) -> Dict[str, Any]:
    sensors = sensor_data or {}

    emergency_stop = bool(x_bits.get(4, False))
    float_switch = bool(x_bits.get(2, False))
    hydro_enabled = bool(m_bits.get(10, False))
    soil_enabled = bool(m_bits.get(40, False))
    hydro_disabled = bool(m_bits.get(100, False))
    soil_disabled = bool(m_bits.get(111, False))
    hydro_auto_inhibit = bool(m_bits.get(11, False))
    soil_stop_all = bool(m_bits.get(21, False))
    light_auto_inhibit = bool(m_bits.get(19, False))
    manual_only_mode = bool(m_bits.get(25, False))

    hydro_items: List[Dict[str, Any]] = []
    soil_items: List[Dict[str, Any]] = []
    light_items: List[Dict[str, Any]] = []

    for spec in ACTUATOR_SPECS:
        actual_on = bool(y_bits.get(spec["y_bit"], False))
        m_bit = spec.get("m_bit")
        if m_bit is not None:
            manual_on = bool(m_bits.get(m_bit, False))
        else:
            # Pompa Utama Media Tanah Y010: dianggap manual_on bila ada salah satu M22/M23/M24 aktif
            manual_on = bool(m_bits.get(22, False) or m_bits.get(23, False) or m_bits.get(24, False))

        auto_on = bool(actual_on and not manual_on)
        group = spec["group"]

        blocked_by: Optional[str] = None
        if emergency_stop:
            blocked_by = "Tombol darurat aktif"
        elif group == "hidroponik":
            if hydro_disabled or not hydro_enabled:
                blocked_by = "Sistem hidroponik nonaktif"
            elif spec.get("blocked_by_inhibit") and hydro_auto_inhibit:
                blocked_by = "Mode tahan otomatis aktif"
        elif group == "tanah":
            if soil_disabled or not soil_enabled:
                blocked_by = "Sistem media tanah nonaktif"
            elif soil_stop_all:
                blocked_by = "Penyiraman dihentikan"
        elif group == "lampu":
            if (hydro_disabled or not hydro_enabled) and (soil_disabled or not soil_enabled):
                blocked_by = "Sistem PLC nonaktif"
            elif light_auto_inhibit and not manual_on:
                blocked_by = "Jadwal auto lampu ditahan"

        if not connected:
            state_code = "offline"
            mode_label = "Terputus"
        elif actual_on and manual_on:
            state_code = "manual_on"
            mode_label = "Manual"
        elif actual_on and not manual_on:
            state_code = "auto_on"
            mode_label = "Otomatis"
        elif blocked_by:
            state_code = "blocked"
            mode_label = "Tertahan"
        else:
            state_code = "off"
            mode_label = "Mati"

        target_param = spec.get("target_param")
        sensor_val = sensors.get(target_param) if target_param else None

        item = {
            "id": spec["id"],
            "group": group,
            "name": spec["name"],
            "short_name": spec["short_name"],
            "description": spec["description"],
            "output_register": spec["output_register"],
            "manual_register": spec["manual_register"],
            "kind": spec["kind"],
            "actual_on": actual_on,
            "manual_on": manual_on,
            "auto_on": auto_on,
            "state_code": state_code,
            "mode_label": mode_label,
            "blocked_by": blocked_by,
            "target_param": target_param,
            "sensor_label": spec["sensor_label"],
            "sensor_value": sensor_val,
            "sensor_unit": spec["sensor_unit"],
            "auto_rule": spec["auto_rule"],
            "interlock_id": spec.get("interlock_id"),
            "coupled_valves": spec.get("coupled_valves", []),
        }
        if spec["id"] == "pengenceran":
            item["float_switch_active"] = float_switch

        if group == "hidroponik":
            hydro_items.append(item)
        elif group == "tanah":
            soil_items.append(item)
        else:
            light_items.append(item)

    hydro_active_count = sum(1 for x in hydro_items if x["actual_on"])
    soil_active_count = sum(1 for x in soil_items if x["actual_on"])
    light_active_count = sum(1 for x in light_items if x["actual_on"])
    total_active_count = hydro_active_count + soil_active_count + light_active_count
    any_manual_on = any(bool(m_bits.get(b, False)) for b in (12, 13, 14, 15, 16, 22, 23, 24))

    return {
        "status": "ok" if connected else "disconnected",
        "connected": connected,
        "simulation": bool(SIMULATION_MODE),
        "plc_host": PLC_IP,
        "plc_port": PLC_EASYCON_PORT,
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "error": error_message,
        "summary": {
            "total_active": total_active_count,
            "hydro_active": hydro_active_count,
            "soil_active": soil_active_count,
            "any_manual_on": any_manual_on,
        },
        "safety": {
            "emergency_stop": emergency_stop,
            "float_switch": float_switch,
            "hydro_enabled": hydro_enabled,
            "soil_enabled": soil_enabled,
            "hydro_system_disabled": hydro_disabled,
            "soil_system_disabled": soil_disabled,
        },
        "modes": {
            "hydro_auto_inhibit": hydro_auto_inhibit,
            "soil_stop_all": soil_stop_all,
            "light_auto_inhibit": light_auto_inhibit,
            "manual_only_mode": manual_only_mode,
            "control_mode": "manual" if manual_only_mode else "auto",
            "system_emergency_off": bool(hydro_disabled and soil_disabled),
        },
        "hidroponik": hydro_items,
        "tanah": soil_items,
        "lampu": light_items,
    }


def _sim_compute_bits() -> Tuple[Dict[int, bool], Dict[int, bool], Dict[int, bool]]:
    m = dict(_sim_m_bits)
    x = {2: False, 4: False}
    m[10] = (not x[4]) and (not m.get(100, False))
    m[40] = (not x[4]) and (not m.get(111, False))
    y: Dict[int, bool] = {}
    y[0] = m[10] and bool(m.get(14, False))
    y[1] = (m[10] or m[40]) and bool(m.get(15, False))
    y[2] = m[10] and bool(m.get(12, False))
    y[3] = m[10] and bool(m.get(13, False))
    y[4] = m[10] and (x[2] or bool(m.get(16, False))) and (not bool(m.get(11, False)))
    y[5] = m[40] and bool(m.get(22, False)) and (not bool(m.get(21, False)))
    y[6] = m[40] and bool(m.get(23, False)) and (not bool(m.get(21, False)))
    y[7] = m[40] and bool(m.get(24, False)) and (not bool(m.get(21, False)))
    y[8] = m[40] and (y[5] or y[6] or y[7]) and (not bool(m.get(21, False)))
    return y, x, m


def _decode_bits_dicts(
    y_raw: bytes, x_raw: bytes, m_low: bytes, m_dry: bytes
) -> Tuple[Dict[int, bool], Dict[int, bool], Dict[int, bool]]:
    y_bits = {i: _get_bit(y_raw, i) for i in range(16)}
    x_bits = {i: _get_bit(x_raw, i) for i in range(8)}
    m_bits: Dict[int, bool] = {}
    for m_idx in (10, 11, 12, 13, 14, 15, 16, 17, 19, 20, 21, 22, 23, 24, 25, 40, 100, 111):
        m_bits[m_idx] = _get_bit(m_low, m_idx)
    # m_dry dimulai dari M496 (byte 62 * 8 = 496)
    for m_idx in (500, 600, 700):
        m_bits[m_idx] = _get_bit(m_dry, m_idx - 496)
    return y_bits, x_bits, m_bits


def read_manual_control_state(
    sensor_data: Optional[Dict[str, Any]] = None,
    force_refresh: bool = False,
) -> Dict[str, Any]:
    """Membaca status real-time seluruh aktuator & bit kontrol manual dari PLC."""
    global _last_snapshot_cache, _last_snapshot_ts, _shared_sock_last_used
    with _plc_ctrl_lock:
        if SIMULATION_MODE:
            y_bits, x_bits, m_bits = _sim_compute_bits()
            return _build_snapshot_from_bits(y_bits, x_bits, m_bits, True, sensor_data=sensor_data)

        now = time.monotonic()
        if (
            not force_refresh
            and _last_snapshot_cache is not None
            and (now - _last_snapshot_ts) < _SNAPSHOT_CACHE_TTL_SEC
        ):
            return _last_snapshot_cache

        last_err = None
        for attempt in range(2):
            try:
                sock = _get_shared_socket()
                y_raw, x_raw, m_low, m_dry = _read_raw_bits_with_sock(sock)
                _shared_sock_last_used = time.monotonic()
                y_bits, x_bits, m_bits = _decode_bits_dicts(y_raw, x_raw, m_low, m_dry)
                snap = _build_snapshot_from_bits(y_bits, x_bits, m_bits, True, sensor_data=sensor_data)
                _last_snapshot_cache = snap
                _last_snapshot_ts = time.monotonic()
                return snap
            except Exception as exc:
                last_err = exc
                _close_shared_socket()
                if attempt == 0:
                    continue

        _invalidate_snapshot_cache()
        return _build_snapshot_from_bits(
            {}, {}, {}, False, sensor_data=sensor_data, error_message=str(last_err)
        )


def set_actuator_state(
    actuator_id: str,
    target_on: bool,
    sensor_data: Optional[Dict[str, Any]] = None,
    from_schedule: bool = False,
) -> Dict[str, Any]:
    """
    Mengubah status aktuator secara real-time di PLC memakai alamat M asli ladder.
    Mengembalikan dict: { 'ok', 'message', 'notes', 'state' }.
    """
    global _last_snapshot_cache, _last_snapshot_ts, _shared_sock_last_used, _light_schedule_paused
    spec = ACTUATOR_BY_ID.get(actuator_id)
    if not spec:
        raise PlcManualControlError("Aktuator '%s' tidak dikenali." % actuator_id)

    if actuator_id == "grow_light" and not from_schedule:
        _light_schedule_paused = True

    notes: List[str] = []

    with _plc_ctrl_lock:
        _invalidate_snapshot_cache()
        if SIMULATION_MODE:
            if actuator_id == "soil_pump":
                if target_on:
                    _sim_m_bits[21] = False
                    for b in (22, 23, 24):
                        _sim_m_bits[b] = True
                else:
                    for b in (22, 23, 24):
                        _sim_m_bits[b] = False
            else:
                if target_on:
                    if spec.get("interlock_id"):
                        other = ACTUATOR_BY_ID[spec["interlock_id"]]
                        if _sim_m_bits.get(other["m_bit"], False):
                            _sim_m_bits[other["m_bit"]] = False
                            notes.append("%s otomatis dimatikan (interlock keselamatan)." % other["name"])
                    if actuator_id == "pengenceran" and _sim_m_bits.get(11, False):
                        _sim_m_bits[11] = False
                        notes.append("Mode tahan otomatis hidroponik dinonaktifkan agar pompa pengenceran dapat menyala.")
                    if spec["group"] == "tanah" and _sim_m_bits.get(21, False):
                        _sim_m_bits[21] = False
                        notes.append("Mode stop penyiraman tanah dilepas agar valve dapat menyala.")
                _sim_m_bits[spec["m_bit"]] = bool(target_on)

            y_bits, x_bits, m_bits = _sim_compute_bits()
            snapshot = _build_snapshot_from_bits(y_bits, x_bits, m_bits, True, sensor_data=sensor_data)
            action_txt = "DINYALAKAN" if target_on else "DIMATIKAN"
            return {
                "ok": True,
                "message": "%s berhasil %s (Simulasi)." % (spec["name"], action_txt),
                "notes": notes,
                "state": snapshot,
            }

        try:
            sock = _get_shared_socket()
            try:
                y_raw, x_raw, m_low, m_dry = _read_raw_bits_with_sock(sock)
            except Exception:
                # Reconnect sekali jika socket lama baru saja terputus
                _close_shared_socket()
                sock = _get_shared_socket()
                y_raw, x_raw, m_low, m_dry = _read_raw_bits_with_sock(sock)
            y_bits, x_bits, m_bits = _decode_bits_dicts(y_raw, x_raw, m_low, m_dry)

            if x_bits.get(4, False) and target_on:
                raise PlcManualControlError(
                    "Tombol darurat sedang aktif. Lepaskan tombol darurat terlebih dahulu."
                )

            if spec["group"] == "hidroponik" and target_on and not m_bits.get(10, False):
                raise PlcManualControlError(
                    "Sistem hidroponik sedang tidak aktif."
                )
            if spec["group"] == "tanah" and target_on and not m_bits.get(40, False):
                raise PlcManualControlError(
                    "Sistem media tanah sedang tidak aktif."
                )

            # Kasus khusus: Pompa Utama Media Tanah (Y010 = M40 & (Y005|Y006|Y007) & !M21)
            if actuator_id == "soil_pump":
                if target_on:
                    if m_bits.get(21, False):
                        _force_m_with_sock(sock, 21, False)
                    for m_idx in (22, 23, 24):
                        _force_m_with_sock(sock, m_idx, True)
                else:
                    for m_idx in (22, 23, 24):
                        _force_m_with_sock(sock, m_idx, False)
                    time.sleep(0.04)
                    y_chk_raw = _parse_fx_response(_exchange(sock, _build_e00_read(E00_Y_BASE, 2)))
                    if any(_get_bit(y_chk_raw, b) for b in (5, 6, 7, 8)):
                        # Putus self-latching Y005/Y006/Y007 melalui pulse M21 singkat
                        _force_m_with_sock(sock, 21, True)
                        time.sleep(0.08)
                        _force_m_with_sock(sock, 21, False)
            else:
                # Kasus standar 1 aktuator -> 1 bit M
                m_bit = spec["m_bit"]
                if target_on:
                    # Interlock kimia lembut untuk pH Up (M12) <-> pH Down (M13)
                    interlock_id = spec.get("interlock_id")
                    if interlock_id:
                        other = ACTUATOR_BY_ID[interlock_id]
                        if m_bits.get(other["m_bit"], False):
                            _force_m_with_sock(sock, other["m_bit"], False)
                            notes.append("%s dimatikan otomatis." % other["name"])

                    # Untuk Y004 (M16), ANI M11 berada di akhir rung; lepas M11 jika aktif
                    if actuator_id == "pengenceran" and m_bits.get(11, False):
                        _force_m_with_sock(sock, 11, False)

                    # Untuk Media Tanah (M22/M23/M24), ANI M21 berada di akhir rung; lepas M21 jika aktif
                    if spec["group"] == "tanah" and m_bits.get(21, False):
                        _force_m_with_sock(sock, 21, False)

                    if actuator_id == "grow_light" and m_bits.get(19, False):
                        _force_m_with_sock(sock, 19, False)

                    _force_m_with_sock(sock, m_bit, True)
                else:
                    if actuator_id == "grow_light" and not m_bits.get(19, False):
                        # Tahan jadwal auto lampu agar perintah OFF langsung mematikan Y001
                        _force_m_with_sock(sock, 19, True)
                        notes.append("Jadwal otomatis lampu ditahan agar lampu tetap mati.")
                    _force_m_with_sock(sock, m_bit, False)
                    # Penanganan self-latching pada Valve Pot 1–3 (OR Y005/Y006/Y007)
                    if spec["group"] == "tanah" and not m_bits.get(21, False):
                        time.sleep(0.04)
                        y_chk_raw = _parse_fx_response(_exchange(sock, _build_e00_read(E00_Y_BASE, 2)))
                        if _get_bit(y_chk_raw, spec["y_bit"]):
                            # Pulse M21 singkat (80ms >> 1ms scan time) untuk melepas self-latch.
                            # Pot lain yang M2x-nya masih 1 langsung menyala lagi pada scan berikutnya.
                            _force_m_with_sock(sock, 21, True)
                            time.sleep(0.08)
                            _force_m_with_sock(sock, 21, False)

            # Tunggu beberapa siklus scan PLC (1ms/scan) lalu verifikasi read-back
            time.sleep(0.05)
            y_raw2, x_raw2, m_low2, m_dry2 = _read_raw_bits_with_sock(sock)
            _shared_sock_last_used = time.monotonic()
            y_bits2, x_bits2, m_bits2 = _decode_bits_dicts(y_raw2, x_raw2, m_low2, m_dry2)
            snapshot = _build_snapshot_from_bits(y_bits2, x_bits2, m_bits2, True, sensor_data=sensor_data)
            _last_snapshot_cache = snapshot
            _last_snapshot_ts = time.monotonic()

            actual_after = bool(y_bits2.get(spec["y_bit"], False))
            if target_on and actual_after:
                msg = "%s dinyalakan." % spec["name"]
            elif (not target_on) and (not actual_after):
                msg = "%s dimatikan." % spec["name"]
            elif (not target_on) and actual_after:
                msg = "%s tetap menyala oleh mode otomatis." % spec["name"]
            else:
                msg = "%s: %s." % (spec["name"], "Menyala" if actual_after else "Mati")

            return {
                "ok": True,
                "message": msg,
                "notes": notes,
                "state": snapshot,
            }
        except PlcManualControlError:
            raise
        except Exception as exc:
            _close_shared_socket()
            raise PlcManualControlError(str(exc))


# ==================== BACA / TULIS SETPOINT & THRESHOLD KE REGISTER PLC ====================
_sim_setpoints: Dict[str, Any] = {
    "tds_min": 1100.0,
    "tds_max": 1500.0,
    "ph_min": 5.5,
    "ph_max": 6.5,
    "flow_target": 1.5,
    "light_start_hour": 6,
    "light_start_minute": 0,
    "light_start_second": 0,
    "light_end_hour": 21,
    "light_end_minute": 59,
    "light_end_second": 59,
    "soil_dry_pct": {"moist_pot1": 0.0, "moist_pot2": 0.0, "moist_pot3": 0.0},
    "soil_wet_pct": {"moist_pot1": 100.0, "moist_pot2": 100.0, "moist_pot3": 100.0},
}


def _pct_to_soil_adc(pct: float) -> float:
    clamped = max(0.0, min(100.0, float(pct)))
    return float(ADC_DRY) - (clamped / 100.0) * (float(ADC_DRY) - float(ADC_WET))


def _soil_adc_to_pct(adc: float) -> float:
    span = float(ADC_DRY) - float(ADC_WET)
    if span <= 0:
        return 0.0
    pct = ((float(ADC_DRY) - float(adc)) / span) * 100.0
    return round(max(0.0, min(100.0, pct)), 1)


def _read_d_bytes_with_sock(sock: socket.socket, d_reg: int, num_bytes: int) -> bytes:
    return _parse_fx_response(_exchange(sock, _build_e00_read(E00_D_BASE + d_reg * 2, num_bytes)))


def _write_d_bytes_with_sock(sock: socket.socket, d_reg: int, data: bytes) -> None:
    rx = _exchange(sock, _build_e10_write(E00_D_BASE + d_reg * 2, data))
    _parse_fx_response(rx)


def read_plc_setpoints() -> Dict[str, Any]:
    """Membaca setpoint & threshold aktif langsung dari register D PLC Easycon FX3UE."""
    global _shared_sock_last_used
    with _plc_ctrl_lock:
        if SIMULATION_MODE:
            return {"status": "ok", "connected": True, "simulation": True, **_sim_setpoints}
        try:
            sock = _get_shared_socket()
            try:
                tds_raw = _read_d_bytes_with_sock(sock, 1300, 4)
            except Exception:
                _close_shared_socket()
                sock = _get_shared_socket()
                tds_raw = _read_d_bytes_with_sock(sock, 1300, 4)

            tds_min, tds_max = struct.unpack("<hh", tds_raw)
            ph_raw = _read_d_bytes_with_sock(sock, 1310, 8)
            ph_min, ph_max = struct.unpack("<ff", ph_raw)
            flow_raw = _read_d_bytes_with_sock(sock, 1160, 4)
            (flow_target,) = struct.unpack("<f", flow_raw)
            light_raw = _read_d_bytes_with_sock(sock, 1320, 14)
            (
                light_start_hour,
                light_end_hour,
                _light_flag_h,
                light_start_minute,
                light_start_second,
                light_end_minute,
                light_end_second,
            ) = struct.unpack("<hhhhhhh", light_raw)
            light_start_hour = max(0, min(23, int(light_start_hour)))
            light_start_minute = max(0, min(59, int(light_start_minute)))
            light_start_second = max(0, min(59, int(light_start_second)))
            light_end_hour = max(0, min(23, int(light_end_hour)))
            light_end_minute = max(0, min(59, int(light_end_minute)))
            light_end_second = max(0, min(59, int(light_end_second)))

            soil_min_pct: Dict[str, float] = {}
            soil_max_pct: Dict[str, float] = {}
            for key, base_reg in (("moist_pot1", 544), ("moist_pot2", 644), ("moist_pot3", 744)):
                raw_adc = _read_d_bytes_with_sock(sock, base_reg, 8)
                dry_adc, wet_adc = struct.unpack("<ff", raw_adc)
                soil_min_pct[key] = _soil_adc_to_pct(dry_adc if dry_adc > 0 else ADC_DRY)
                soil_max_pct[key] = _soil_adc_to_pct(wet_adc if wet_adc > 0 else ADC_WET)

            _shared_sock_last_used = time.monotonic()
            return {
                "status": "ok",
                "connected": True,
                "simulation": False,
                "tds_min": float(tds_min),
                "tds_max": float(tds_max),
                "ph_min": round(float(ph_min), 2),
                "ph_max": round(float(ph_max), 2),
                "flow_target": round(float(flow_target), 2),
                "light_start_hour": light_start_hour,
                "light_start_minute": light_start_minute,
                "light_start_second": light_start_second,
                "light_end_hour": light_end_hour,
                "light_end_minute": light_end_minute,
                "light_end_second": light_end_second,
                "light_start_time": "%02d:%02d:%02d" % (light_start_hour, light_start_minute, light_start_second),
                "light_end_time": "%02d:%02d:%02d" % (light_end_hour, light_end_minute, light_end_second),
                "soil_dry_pct": soil_min_pct,
                "soil_wet_pct": soil_max_pct,
            }
        except Exception as exc:
            _close_shared_socket()
            return {
                "status": "disconnected",
                "connected": False,
                "simulation": False,
                "error": str(exc),
            }


def write_plc_setpoints(
    tds_min: Optional[float] = None,
    tds_max: Optional[float] = None,
    ph_min: Optional[float] = None,
    ph_max: Optional[float] = None,
    flow_target: Optional[float] = None,
    light_start_hour: Optional[int] = None,
    light_start_minute: Optional[int] = None,
    light_start_second: Optional[int] = None,
    light_end_hour: Optional[int] = None,
    light_end_minute: Optional[int] = None,
    light_end_second: Optional[int] = None,
    soil_thresholds: Optional[Dict[str, Dict[str, float]]] = None,
) -> Dict[str, Any]:
    """Menulis setpoint TDS Min/Max, pH Min/Max, Target Debit Air, Jadwal Lampu (HH:MM:SS), dan Ambang Tanah ke PLC."""
    global _shared_sock_last_used
    if tds_min is not None and tds_max is not None and float(tds_min) >= float(tds_max):
        raise PlcManualControlError("TDS Min harus lebih kecil dari TDS Max.")
    if ph_min is not None and ph_max is not None and float(ph_min) >= float(ph_max):
        raise PlcManualControlError("pH Min harus lebih kecil dari pH Max.")
    if flow_target is not None and (float(flow_target) < 0.0 or float(flow_target) > 20.0):
        raise PlcManualControlError("Target debit air harus antara 0.0 dan 20.0 L/mnt.")
    if soil_thresholds:
        for pot_key in ("moist_pot1", "moist_pot2", "moist_pot3"):
            th = soil_thresholds.get(pot_key)
            if isinstance(th, dict) and "min" in th and "max" in th:
                if float(th["min"]) >= float(th["max"]):
                    raise PlcManualControlError("Batas Min kelembapan %s harus lebih kecil dari Max." % pot_key)

    has_light = light_start_hour is not None and light_end_hour is not None
    if has_light:
        sh = int(light_start_hour)
        sm = int(light_start_minute) if light_start_minute is not None else 0
        ss = int(light_start_second) if light_start_second is not None else 0
        eh = int(light_end_hour)
        em = int(light_end_minute) if light_end_minute is not None else 0
        es = int(light_end_second) if light_end_second is not None else 0
        if not (0 <= sh <= 23 and 0 <= eh <= 23):
            raise PlcManualControlError("Jam nyala dan jam mati lampu harus antara 0 dan 23.")
        if not (0 <= sm <= 59 and 0 <= em <= 59):
            raise PlcManualControlError("Menit nyala dan menit mati lampu harus antara 0 dan 59.")
        if not (0 <= ss <= 59 and 0 <= es <= 59):
            raise PlcManualControlError("Detik nyala dan detik mati lampu harus antara 0 dan 59.")
        if (sh, sm, ss) == (eh, em, es):
            raise PlcManualControlError("Waktu nyala dan waktu mati lampu tidak boleh sama persis.")

    with _plc_ctrl_lock:
        if SIMULATION_MODE:
            if tds_min is not None:
                _sim_setpoints["tds_min"] = float(tds_min)
            if tds_max is not None:
                _sim_setpoints["tds_max"] = float(tds_max)
            if ph_min is not None:
                _sim_setpoints["ph_min"] = float(ph_min)
            if ph_max is not None:
                _sim_setpoints["ph_max"] = float(ph_max)
            if flow_target is not None:
                _sim_setpoints["flow_target"] = float(flow_target)
            if soil_thresholds:
                for key in ("moist_pot1", "moist_pot2", "moist_pot3"):
                    th = soil_thresholds.get(key)
                    if isinstance(th, dict) and "min" in th and "max" in th:
                        _sim_setpoints["soil_dry_pct"][key] = float(th["min"])
                        _sim_setpoints["soil_wet_pct"][key] = float(th["max"])
            if has_light:
                _sim_setpoints["light_start_hour"] = sh
                _sim_setpoints["light_start_minute"] = sm
                _sim_setpoints["light_start_second"] = ss
                _sim_setpoints["light_end_hour"] = eh
                _sim_setpoints["light_end_minute"] = em
                _sim_setpoints["light_end_second"] = es
            return {"ok": True, "simulation": True, **_sim_setpoints}

        try:
            sock = _get_shared_socket()
            try:
                _parse_fx_response(_exchange(sock, _build_e00_read(E00_Y_BASE, 2)))
            except Exception:
                _close_shared_socket()
                sock = _get_shared_socket()

            if tds_min is not None and tds_max is not None:
                t_min = int(round(float(tds_min)))
                t_max = int(round(float(tds_max)))
                t_sp = (t_min + t_max) / 2.0
                _write_d_bytes_with_sock(sock, 1300, struct.pack("<hh", t_min, t_max))
                _write_d_bytes_with_sock(sock, 1200, struct.pack("<f", t_sp))

            if ph_min is not None and ph_max is not None:
                p_min = float(ph_min)
                p_max = float(ph_max)
                p_sp = (p_min + p_max) / 2.0
                _write_d_bytes_with_sock(sock, 1310, struct.pack("<ff", p_min, p_max))
                _write_d_bytes_with_sock(sock, 1240, struct.pack("<f", p_sp))

            if flow_target is not None:
                _write_d_bytes_with_sock(sock, 1160, struct.pack("<f", float(flow_target)))

            if has_light:
                _write_d_bytes_with_sock(
                    sock, 1320, struct.pack("<hhhhhhhh", sh, eh, 1234, sm, ss, em, es, 1234)
                )
                global _cached_light_schedule, _light_schedule_paused, _last_schedule_should_on
                _cached_light_schedule = (sh, sm, ss, eh, em, es)
                _light_schedule_paused = False
                now_dt = datetime.now()
                now_sec = now_dt.hour * 3600 + now_dt.minute * 60 + now_dt.second
                should_on = _is_time_in_light_schedule(
                    now_sec, sh * 3600 + sm * 60 + ss, eh * 3600 + em * 60 + es
                )
                _last_schedule_should_on = should_on
                # Sinkronkan langsung output Y001 sesuai jadwal saat ini
                _force_m_with_sock(sock, 19, not should_on)
                _force_m_with_sock(sock, 15, should_on)

            if soil_thresholds:
                for key, base_reg in (("moist_pot1", 544), ("moist_pot2", 644), ("moist_pot3", 744)):
                    th = soil_thresholds.get(key)
                    if isinstance(th, dict) and "min" in th and "max" in th:
                        dry_adc = _pct_to_soil_adc(float(th["min"]))
                        wet_adc = _pct_to_soil_adc(float(th["max"]))
                        _write_d_bytes_with_sock(sock, base_reg, struct.pack("<ff", dry_adc, wet_adc))

            _shared_sock_last_used = time.monotonic()
            return {"ok": True, "connected": True}
        except PlcManualControlError:
            raise
        except Exception as exc:
            _close_shared_socket()
            raise PlcManualControlError("Gagal menulis setpoint ke PLC: %s" % exc)


def _save_actuator_control_mode(mode_str: str) -> None:
    try:
        from database import save_central_setting
        save_central_setting("actuator_control_mode", "manual" if mode_str == "manual" else "auto")
    except Exception:
        pass


def sync_actuator_control_mode_from_db() -> None:
    """Sinkronkan bit M25 PLC dengan mode kontrol yang tersimpan di database saat server startup."""
    try:
        from database import get_central_state
        saved_mode = str(get_central_state().get("actuator_control_mode", "auto")).strip().lower()
        target_manual = saved_mode == "manual"
        if SIMULATION_MODE:
            _sim_m_bits[25] = target_manual
            return
        with _plc_ctrl_lock:
            sock = _get_shared_socket()
            _force_m_with_sock(sock, 25, target_manual)
            _invalidate_snapshot_cache()
    except Exception:
        pass


def set_control_mode(
    mode_id: str,
    target_on: bool,
    sensor_data: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Mengatur mode kontrol grup atau mematikan seluruh kontrol manual sekaligus:
      - 'hydro_auto_inhibit' -> M11 (Tahan Otomatis Hidroponik)
      - 'soil_stop_all'      -> M21 (Stop Semua Penyiraman Tanah)
      - 'light_auto_inhibit' -> M19 (Tahan Jadwal Auto Lampu Grow Light)
      - 'manual_only_mode'   -> M25 (ON = Manual saja tanpa feedback sensor; OFF = Otomatis penuh)
      - 'system_emergency_off' -> M100 & M111 (Matikan / Aktifkan Seluruh Sistem Sensor + Aktuator)
      - 'all_manual_off'     -> Reset M12, M13, M14, M15, M16, M22, M23, M24 ke OFF
    """
    global _last_snapshot_cache, _last_snapshot_ts, _shared_sock_last_used, _light_schedule_paused
    if mode_id not in ("hydro_auto_inhibit", "soil_stop_all", "light_auto_inhibit", "manual_only_mode", "system_emergency_off", "all_manual_off"):
        raise PlcManualControlError("Mode kontrol '%s' tidak dikenali." % mode_id)

    with _plc_ctrl_lock:
        _invalidate_snapshot_cache()
        if SIMULATION_MODE:
            if mode_id == "hydro_auto_inhibit":
                _sim_m_bits[11] = bool(target_on)
                msg = "Mode Tahan Otomatis Hidroponik %s (Simulasi)." % ("DIAKTIFKAN" if target_on else "DINONAKTIFKAN")
            elif mode_id == "soil_stop_all":
                _sim_m_bits[21] = bool(target_on)
                if target_on:
                    for b in (22, 23, 24):
                        _sim_m_bits[b] = False
                msg = "Mode Stop Penyiraman Tanah %s (Simulasi)." % ("DIAKTIFKAN" if target_on else "DINONAKTIFKAN")
            elif mode_id == "light_auto_inhibit":
                _sim_m_bits[19] = bool(target_on)
                msg = "Mode Tahan Jadwal Otomatis Lampu %s (Simulasi)." % ("DIAKTIFKAN" if target_on else "DINONAKTIFKAN")
            elif mode_id == "manual_only_mode":
                _sim_m_bits[25] = bool(target_on)
                if not target_on:
                    for b in (12, 13, 14, 15, 16, 19, 22, 23, 24):
                        _sim_m_bits[b] = False
                    _light_schedule_paused = False
                    _save_actuator_control_mode("auto")
                    msg = "Mode kontrol aktuator diatur ke Otomatis (Simulasi)."
                else:
                    _light_schedule_paused = True
                    _save_actuator_control_mode("manual")
                    msg = "Mode kontrol aktuator diatur ke Manual (Simulasi)."
            elif mode_id == "system_emergency_off":
                if target_on:
                    prev_state = {
                        "actual_on": bool(_sim_m_bits.get(15, False)),
                        "manual_on": bool(_sim_m_bits.get(15, False)),
                        "light_auto_inhibit": bool(_sim_m_bits.get(19, False)),
                    }
                    _save_pre_emergency_light_state(prev_state)
                    _sim_m_bits[100] = True
                    _sim_m_bits[111] = True
                    _sim_m_bits[19] = True
                    for b in (12, 13, 14, 15, 16, 22, 23, 24):
                        _sim_m_bits[b] = False
                else:
                    _sim_m_bits[100] = False
                    _sim_m_bits[111] = False
                    saved = _load_pre_emergency_light_state()
                    if saved:
                        _sim_m_bits[19] = bool(saved.get("light_auto_inhibit", False))
                        if saved.get("manual_on") or (saved.get("actual_on") and saved.get("light_auto_inhibit")):
                            _sim_m_bits[15] = True
                    else:
                        _sim_m_bits[19] = False
                    _save_pre_emergency_light_state(None)
                msg = (
                    "ALARM SHUTDOWN: Seluruh sistem sensor & aktuator dimatikan (Simulasi)."
                    if target_on
                    else "Seluruh sistem diaktifkan kembali (Simulasi)."
                )
            else:
                for b in (12, 13, 14, 15, 16, 22, 23, 24):
                    _sim_m_bits[b] = False
                msg = "Seluruh kontrol manual aktuator telah dimatikan (Simulasi)."

            y_bits, x_bits, m_bits = _sim_compute_bits()
            snapshot = _build_snapshot_from_bits(y_bits, x_bits, m_bits, True, sensor_data=sensor_data)
            return {"ok": True, "message": msg, "notes": [], "state": snapshot}

        try:
            sock = _get_shared_socket()
            try:
                _parse_fx_response(_exchange(sock, _build_e00_read(E00_Y_BASE, 2)))
            except Exception:
                _close_shared_socket()
                sock = _get_shared_socket()

            notes: List[str] = []

            if mode_id == "hydro_auto_inhibit":
                _force_m_with_sock(sock, 11, bool(target_on))
                msg = (
                    "Kontrol manual hidroponik diaktifkan."
                    if target_on
                    else "Kontrol manual hidroponik dinonaktifkan (kembali otomatis)."
                )
            elif mode_id == "soil_stop_all":
                if target_on:
                    # Matikan juga bit manual valve agar konsisten saat dilepas kembali
                    for b in (22, 23, 24):
                        _force_m_with_sock(sock, b, False)
                _force_m_with_sock(sock, 21, bool(target_on))
                msg = (
                    "Kontrol manual media tanah diaktifkan."
                    if target_on
                    else "Kontrol manual media tanah dinonaktifkan (kembali otomatis)."
                )
            elif mode_id == "light_auto_inhibit":
                _force_m_with_sock(sock, 19, bool(target_on))
                msg = (
                    "Kontrol manual lampu diaktifkan (jadwal auto ditahan)."
                    if target_on
                    else "Kontrol manual lampu dinonaktifkan (kembali ke jadwal otomatis)."
                )
            elif mode_id == "manual_only_mode":
                if target_on:
                    _force_m_with_sock(sock, 25, True)
                    _light_schedule_paused = True
                    _save_actuator_control_mode("manual")
                    msg = "Mode kontrol aktuator diatur ke Manual (sensor tetap membaca, feedback otomatis nonaktif)."
                else:
                    for b in (12, 13, 14, 15, 16, 19, 22, 23, 24):
                        _force_m_with_sock(sock, b, False)
                    _force_m_with_sock(sock, 25, False)
                    _light_schedule_paused = False
                    _save_actuator_control_mode("auto")
                    msg = "Mode kontrol aktuator diatur ke Otomatis (feedback sensor & jadwal aktif)."
            elif mode_id == "system_emergency_off":
                if target_on:
                    # Simpan status lampu sebelum E-Stop agar saat dikembalikan lampu kembali seperti semula
                    y_pre, x_pre, m_pre_low, m_pre_dry = _read_raw_bits_with_sock(sock)
                    y_pre_bits, _, m_pre_bits = _decode_bits_dicts(y_pre, x_pre, m_pre_low, m_pre_dry)
                    _save_pre_emergency_light_state({
                        "actual_on": bool(y_pre_bits.get(1, False)),
                        "manual_on": bool(m_pre_bits.get(15, False)),
                        "light_auto_inhibit": bool(m_pre_bits.get(19, False)),
                    })
                    for b in (12, 13, 14, 15, 16, 22, 23, 24):
                        _force_m_with_sock(sock, b, False)
                    _force_m_with_sock(sock, 19, True)
                    _force_m_with_sock(sock, 100, True)
                    _force_m_with_sock(sock, 111, True)
                    msg = "Emergency Stop aktif: seluruh sistem sensor dan aktuator dimatikan."
                else:
                    _force_m_with_sock(sock, 100, False)
                    _force_m_with_sock(sock, 111, False)
                    time.sleep(0.06)
                    saved = _load_pre_emergency_light_state()
                    if saved:
                        _force_m_with_sock(sock, 19, bool(saved.get("light_auto_inhibit", False)))
                        if saved.get("manual_on") or (saved.get("actual_on") and saved.get("light_auto_inhibit")):
                            _force_m_with_sock(sock, 15, True)
                    else:
                        # Jika tidak ada catatan status sebelumnya, kembalikan ke jadwal otomatis normal
                        _force_m_with_sock(sock, 19, False)
                    _save_pre_emergency_light_state(None)
                    msg = "Sistem diaktifkan kembali ke kondisi semula."
            else:
                # Matikan semua bit kontrol manual Hidroponik, Lampu & Media Tanah
                for b in (12, 13, 14, 15, 16, 22, 23, 24):
                    _force_m_with_sock(sock, b, False)
                time.sleep(0.04)
                y_chk_raw = _parse_fx_response(_exchange(sock, _build_e00_read(E00_Y_BASE, 2)))
                if any(_get_bit(y_chk_raw, b) for b in (5, 6, 7, 8)):
                    # Lepas self-latch media tanah
                    _force_m_with_sock(sock, 21, True)
                    time.sleep(0.08)
                    _force_m_with_sock(sock, 21, False)
                msg = "Semua kontrol manual dimatikan."

            time.sleep(0.05)
            y_raw2, x_raw2, m_low2, m_dry2 = _read_raw_bits_with_sock(sock)
            _shared_sock_last_used = time.monotonic()
            y_bits2, x_bits2, m_bits2 = _decode_bits_dicts(y_raw2, x_raw2, m_low2, m_dry2)
            snapshot = _build_snapshot_from_bits(y_bits2, x_bits2, m_bits2, True, sensor_data=sensor_data)
            _last_snapshot_cache = snapshot
            _last_snapshot_ts = time.monotonic()
            return {"ok": True, "message": msg, "notes": notes, "state": snapshot}
        except PlcManualControlError:
            raise
        except Exception as exc:
            _close_shared_socket()
            raise PlcManualControlError(str(exc))
