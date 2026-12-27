#!/usr/bin/env python3
"""
OmniFarm Telegram Interactive Bot Daemon (Offline-Resilient)
Listens for commands:
- /status   : Ringkasan lengkap kondisi sistem OmniFarm + Riwayat Insiden
- /sensor   : Detail 12 parameter sensor live & ambang batas
- /pompa    : Status pompa/valve live & riwayat penyiraman
- /jaringan : Status Wi-Fi fisik, Gateway lokal, IP, latency, & Tunnel
- /sistem   : Diagnostik hardware Jetson (CPU, RAM, Suhu, Layanan, Daya)
- /insiden  : Riwayat kejadian penting (Wi-Fi putus/nyambung, Jetson on/off, Tunnel error)
- /database : Statistik data logger & ukuran database SQLite
- /sesi     : Sesi login aktif di web dashboard
- /help     : Panduan penggunaan perintah bot
"""

import os
import sys
import time
import json
import sqlite3
import shutil
import logging
import subprocess
from datetime import datetime
import urllib.request
import urllib.parse
import urllib.error

CONF_FILE = "/etc/omnifarm-telegram.conf"
DB_FILE = "/home/farming/Dokumen/Web_Data/omnifarm_logs.db"
BACKEND_BASE = "http://127.0.0.1:8000"
TUNNEL_METRICS = "http://127.0.0.1:20241/ready"

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] [omnifarm-bot] %(message)s"
)

# ----------------- CONFIG LOADER -----------------
def load_config():
    conf = {}
    if os.path.exists(CONF_FILE):
        with open(CONF_FILE, "r") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    conf[k.strip()] = v.strip().strip("\"'")
    return conf

CONFIG = load_config()
BOT_TOKEN = CONFIG.get("TELEGRAM_BOT_TOKEN", "")
DEFAULT_CHAT_ID = CONFIG.get("TELEGRAM_CHAT_ID", "")

if not BOT_TOKEN:
    logging.error("TELEGRAM_BOT_TOKEN tidak ditemukan di %s", CONF_FILE)

PARAM_META = {
    "tds":        {"name": "TDS Air",          "unit": "ppm",   "cat": "hydro"},
    "ph_hydro":   {"name": "pH Hidroponik",    "unit": "",      "cat": "hydro"},
    "temp_water": {"name": "Suhu Air",         "unit": "°C",    "cat": "hydro"},
    "flow_rate":  {"name": "Debit Air",        "unit": "L/mnt", "cat": "hydro"},
    "soil_n":     {"name": "Nitrogen (N)",     "unit": "mg/kg", "cat": "soil"},
    "soil_p":     {"name": "Fosfor (P)",       "unit": "mg/kg", "cat": "soil"},
    "soil_k":     {"name": "Kalium (K)",       "unit": "mg/kg", "cat": "soil"},
    "soil_ph":    {"name": "pH Tanah",         "unit": "",      "cat": "soil"},
    "moist_pot1": {"name": "Kelembaban Pot 1", "unit": "%",     "cat": "soil"},
    "moist_pot2": {"name": "Kelembaban Pot 2", "unit": "%",     "cat": "soil"},
    "moist_pot3": {"name": "Kelembaban Pot 3", "unit": "%",     "cat": "soil"},
    "room_temp":  {"name": "Suhu Ruangan",     "unit": "°C",    "cat": "soil"},
}

def format_duration(seconds):
    seconds = max(0, int(round(seconds)))
    d, rem = divmod(seconds, 86400)
    h, rem = divmod(rem, 3600)
    m, s = divmod(rem, 60)
    parts = []
    if d > 0:
        parts.append(f"{d} hari")
    if h > 0:
        parts.append(f"{h} jam")
    if m > 0:
        parts.append(f"{m} menit")
    parts.append(f"{s} detik")
    return " ".join(parts) if parts else "0 detik"

# ----------------- DATA COLLECTORS -----------------
def http_get_json(url, timeout=2.0):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "OmniFarm-Bot/1.0"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status == 200:
                return json.loads(resp.read().decode())
    except Exception:
        pass
    return None

def get_uptime_str():
    try:
        with open("/proc/uptime", "r") as f:
            total_sec = int(float(f.readline().split()[0]))
        d, rem = divmod(total_sec, 86400)
        h, rem = divmod(rem, 3600)
        m, s = divmod(rem, 60)
        parts = []
        if d > 0:
            parts.append(f"{d} hari")
        if h > 0:
            parts.append(f"{h} jam")
        parts.append(f"{m} menit")
        return " ".join(parts)
    except Exception:
        return "N/A"

def get_jetson_thermals():
    thermals = {}
    for i in range(8):
        p_t = f"/sys/devices/virtual/thermal/thermal_zone{i}/type"
        p_v = f"/sys/devices/virtual/thermal/thermal_zone{i}/temp"
        try:
            if os.path.exists(p_t) and os.path.exists(p_v):
                with open(p_t) as ft, open(p_v) as fv:
                    tname = ft.read().strip()
                    val = float(fv.read().strip()) / 1000.0
                    thermals[tname] = round(val, 1)
        except Exception:
            pass
    return thermals

def get_cpu_temp():
    thermals = get_jetson_thermals()
    for k in ["CPU-therm", "thermal-fan-est", "AO-therm"]:
        if k in thermals:
            return thermals[k]
    return None

def get_memory_info():
    try:
        with open("/proc/meminfo") as f:
            lines = f.readlines()
        mem = {}
        for l in lines:
            parts = l.split(":")
            if len(parts) == 2:
                mem[parts[0].strip()] = int(parts[1].strip().split()[0])
        total = mem.get("MemTotal", 0) // 1024
        avail = mem.get("MemAvailable", mem.get("MemFree", 0)) // 1024
        used = total - avail
        pct = round((used / total) * 100) if total else 0
        swap_total = mem.get("SwapTotal", 0) // 1024
        swap_free = mem.get("SwapFree", 0) // 1024
        swap_used = swap_total - swap_free
        return {
            "total_mb": total,
            "used_mb": used,
            "avail_mb": avail,
            "pct": pct,
            "swap_used_mb": swap_used,
            "swap_total_mb": swap_total,
            "summary": f"{used}/{total} MB ({pct}%)"
        }
    except Exception:
        return {"summary": "N/A", "pct": 0}

def get_disk_info():
    try:
        usage = shutil.disk_usage("/")
        total_gb = round(usage.total / (1024**3), 1)
        used_gb = round(usage.used / (1024**3), 1)
        free_gb = round(usage.free / (1024**3), 1)
        pct = round((usage.used / usage.total) * 100)
        return {
            "total_gb": total_gb,
            "used_gb": used_gb,
            "free_gb": free_gb,
            "pct": pct,
            "summary": f"{used_gb}/{total_gb} GB ({pct}%)"
        }
    except Exception:
        return {"summary": "N/A", "pct": 0}

def get_network_details():
    # 1. Status fisik link Wi-Fi wlan0 (100% lokal dari kernel)
    wlan_operstate = "down"
    if os.path.exists("/sys/class/net/wlan0/operstate"):
        try:
            with open("/sys/class/net/wlan0/operstate") as f:
                wlan_operstate = f.read().strip()
        except Exception:
            pass

    ssid = "Tidak Tersambung"
    try:
        res = subprocess.run(["iwgetid", "-r"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, universal_newlines=True, timeout=1.0)
        out = res.stdout.strip()
        if out:
            ssid = out
    except Exception:
        pass

    ip_wlan = "Tidak ada"
    ip_eth = "Tidak ada"
    try:
        res = subprocess.run(["ip", "-4", "-o", "addr", "show"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, universal_newlines=True, timeout=1.0)
        for line in res.stdout.splitlines():
            parts = line.split()
            if len(parts) >= 4:
                dev = parts[1]
                ip_cidr = parts[3].split("/")[0]
                if dev == "wlan0":
                    ip_wlan = ip_cidr
                elif dev == "eth0":
                    ip_eth = ip_cidr
    except Exception:
        pass

    # Status link Wi-Fi fisik
    wifi_connected = (wlan_operstate == "up" and ip_wlan != "Tidak ada")

    # Gateway router lokal
    gw = "Tidak terdeteksi"
    gw_ok = False
    try:
        res = subprocess.run(["ip", "route", "show", "default"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, universal_newlines=True, timeout=1.0)
        parts = res.stdout.strip().split()
        if len(parts) >= 3 and parts[1] == "via":
            gw = parts[2]
            # Ping gateway lokal (0.5s timeout)
            res_gw = subprocess.run(["ping", "-c", "1", "-W", "1", gw], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, universal_newlines=True, timeout=1.0)
            if res_gw.returncode == 0:
                gw_ok = True
    except Exception:
        pass

    # Internet check (opsional, non-blocking)
    internet_ok = False
    ping_ms = "N/A"
    try:
        res = subprocess.run(["ping", "-c", "1", "-W", "1", "1.1.1.1"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, universal_newlines=True, timeout=1.5)
        if res.returncode == 0:
            internet_ok = True
            for part in res.stdout.split():
                if part.startswith("time="):
                    ping_ms = part.split("=")[1] + " ms"
                    break
    except Exception:
        pass

    # Cloudflare Tunnel lokal (/ready)
    tunnel_ok = False
    tunnel_err = ""
    try:
        req = urllib.request.Request(TUNNEL_METRICS)
        with urllib.request.urlopen(req, timeout=1.0) as resp:
            if resp.status == 200:
                tunnel_ok = True
    except Exception as e:
        tunnel_err = str(e)

    # Web endpoints check lokal (127.0.0.1)
    local_backend_ok = False
    try:
        req = urllib.request.Request(f"{BACKEND_BASE}/health")
        with urllib.request.urlopen(req, timeout=1.0) as resp:
            if resp.status == 200:
                local_backend_ok = True
    except Exception:
        pass

    public_web_ok = False
    if internet_ok:
        try:
            req = urllib.request.Request("https://omnifarm.site/health", headers={"User-Agent": "OmniFarm-Bot/1.0"})
            with urllib.request.urlopen(req, timeout=2.0) as resp:
                if resp.status == 200:
                    public_web_ok = True
        except Exception:
            pass

    return {
        "ssid": ssid,
        "wifi_operstate": wlan_operstate,
        "wifi_connected": wifi_connected,
        "ip_wlan": ip_wlan,
        "ip_eth": ip_eth,
        "gateway": gw,
        "gw_ok": gw_ok,
        "ping_ms": ping_ms,
        "internet_ok": internet_ok,
        "tunnel_ok": tunnel_ok,
        "tunnel_err": tunnel_err,
        "backend_ok": local_backend_ok,
        "public_ok": public_web_ok
    }

def get_live_sensors():
    data = http_get_json(f"{BACKEND_BASE}/api/sensors")
    if data:
        return data

    try:
        conn = sqlite3.connect(DB_FILE, timeout=30.0)
        cur = conn.cursor()
        cur.execute("""
            SELECT param_id, value FROM sensor_logs 
            WHERE id IN (SELECT MAX(id) FROM sensor_logs GROUP BY param_id)
        """)
        rows = cur.fetchall()
        conn.close()
        if rows:
            return {r[0]: r[1] for r in rows}
    except Exception:
        pass

    return {}

def get_plc_info():
    data = http_get_json(f"{BACKEND_BASE}/api/plc-status")
    if data:
        return data
    return {"connected": False, "simulation": False, "active_pumps": []}

def get_thresholds():
    state = http_get_json(f"{BACKEND_BASE}/api/state")
    if state and "thresholds" in state:
        return state["thresholds"]
    try:
        conn = sqlite3.connect(DB_FILE, timeout=30.0)
        cur = conn.cursor()
        cur.execute("SELECT value_json FROM app_settings WHERE key = 'thresholds'")
        row = cur.fetchone()
        conn.close()
        if row:
            return json.loads(row[0])
    except Exception:
        pass
    return {}

def get_recent_pump_logs(limit=3):
    try:
        conn = sqlite3.connect(DB_FILE, timeout=30.0)
        cur = conn.cursor()
        cur.execute("""
            SELECT pump_name, start_time, duration_formatted, initial_value, final_value, target_param
            FROM pump_activation_logs
            ORDER BY id DESC
            LIMIT ?
        """, (limit,))
        rows = cur.fetchall()
        conn.close()
        return rows
    except Exception:
        return []

def get_db_stats():
    stats = {}
    if os.path.exists(DB_FILE):
        stats["size_mb"] = round(os.path.getsize(DB_FILE) / (1024 * 1024), 2)
        try:
            conn = sqlite3.connect(DB_FILE, timeout=30.0)
            cur = conn.cursor()
            cur.execute("SELECT COUNT(*) FROM sensor_logs")
            stats["total_sensor_logs"] = cur.fetchone()[0]
            cur.execute("SELECT timestamp_iso FROM sensor_logs ORDER BY id DESC LIMIT 1")
            r = cur.fetchone()
            stats["last_sensor_log"] = r[0] if r else "Belum ada"
            cur.execute("SELECT COUNT(*) FROM pump_activation_logs")
            stats["total_pumps"] = cur.fetchone()[0]
            cur.execute("SELECT COUNT(*) FROM app_users")
            stats["total_users"] = cur.fetchone()[0]
            conn.close()
        except Exception as e:
            stats["err"] = str(e)
    return stats

def get_active_sessions():
    try:
        conn = sqlite3.connect(DB_FILE, timeout=30.0)
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        cur.execute("SELECT u.username, u.name, u.role, s.device_info, s.ip_address, s.login_time, s.last_heartbeat FROM active_sessions s LEFT JOIN app_users u ON s.user_id = u.id")
        rows = cur.fetchall()
        conn.close()
        return [dict(r) for r in rows]
    except Exception:
        return []

def get_system_events(limit=5):
    try:
        conn = sqlite3.connect(DB_FILE, timeout=30.0)
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        cur.execute("""
            SELECT timestamp_iso, category, event_type, status, title, details, duration_sec
            FROM system_events
            ORDER BY id DESC
            LIMIT ?
        """, (limit,))
        rows = [dict(r) for r in cur.fetchall()]
        conn.close()
        return rows
    except Exception:
        return []

def format_events_text(limit=5):
    events = get_system_events(limit)
    if not events:
        return "• _Belum ada insiden atau catatan kejadian khusus tersimpan._"

    lines = []
    for ev in events:
        ts = ev["timestamp_iso"]
        try:
            dt = datetime.strptime(ts, "%Y-%m-%d %H:%M:%S")
            ts_fmt = dt.strftime("%d/%m %H:%M")
        except Exception:
            ts_fmt = ts

        icon = "ℹ️"
        st = ev["status"].upper()
        if st == "ALERT":
            icon = "🔴"
        elif st == "RECOVER":
            icon = "🟢"
        elif st in ("WARNING", "WARN"):
            icon = "⚠️"

        title = ev["title"]
        dur = f" ({format_duration(ev['duration_sec'])})" if ev.get("duration_sec") and ev["duration_sec"] > 0 else ""
        lines.append(f"• [{ts_fmt}] {icon} *{title}*{dur}")
        if ev.get("details"):
            det = ev["details"].replace("\n", " ")
            if len(det) > 75:
                det = det[:72] + "..."
            lines.append(f"  └ _{det}_")

    return "\n".join(lines)

def get_services_status():
    services = [
        ("omnifarm.service", "OmniFarm Web Backend"),
        ("omnifarm-bot.service", "Bot Telegram Daemon"),
        ("omnifarm-terminal.service", "Terminal Web"),
        ("omnifarm-watchdog.timer", "Watchdog Monitor"),
        ("omnifarm-notify-queue.timer", "Queue Retry Timer")
    ]
    res = {}
    for s_name, desc in services:
        try:
            r = subprocess.run(["systemctl", "is-active", s_name], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, universal_newlines=True, timeout=1.0)
            st = r.stdout.strip()
            res[desc] = (st == "active")
        except Exception:
            res[desc] = False
    return res

# ----------------- MESSAGE FORMATTERS -----------------
def evaluate_sensor_badge(param_id, val, thresholds):
    th = thresholds.get(param_id)
    if not th or not isinstance(th, dict):
        return "✅", ""
    t_min = th.get("min")
    t_max = th.get("max")
    if t_min is not None and val < t_min:
        return "⚠️", f"(Rendah, min: {t_min})"
    if t_max is not None and val > t_max:
        return "⚠️", f"(Tinggi, max: {t_max})"
    return "✅", ""

def build_full_status():
    now_str = datetime.now().strftime("%d/%m/%Y %H:%M:%S WIB")
    uptime = get_uptime_str()
    temp = get_cpu_temp()
    temp_str = f"{temp}°C" if temp is not None else "N/A"
    mem = get_memory_info()
    disk = get_disk_info()
    
    net = get_network_details()
    plc = get_plc_info()
    sensors = get_live_sensors()
    thresholds = get_thresholds()
    recent_pumps = get_recent_pump_logs(2)
    db_stats = get_db_stats()
    sessions = get_active_sessions()

    lines = []
    lines.append("🌿 *RINGKASAN STATUS SISTEM OMNIFARM*")
    lines.append(f"📅 Waktu: {now_str}")
    lines.append(f"⏱️ Uptime: {uptime} | Suhu CPU: {temp_str}")
    lines.append(f"💾 RAM: {mem['summary']} | Disk: {disk['summary']}")
    lines.append("")

    # Jaringan Fisik & Cloud
    lines.append("🌐 *STATUS KONEKSI JARINGAN (LOKAL & CLOUD)*")
    wifi_icon = "✅ Tersambung" if net["wifi_connected"] else "🔴 Terputus dari AP"
    gw_icon = "✅ Normal" if net["gw_ok"] else "🔴 RTO"
    net_icon = f"✅ Online ({net['ping_ms']})" if net["internet_ok"] else "🔴 Offline"
    tunnel_icon = "✅ Aktif" if net["tunnel_ok"] else "🔴 Error / Putus"

    lines.append(f"• Wi-Fi AP: {wifi_icon} (SSID: {net['ssid']}, IP: {net['ip_wlan']})")
    lines.append(f"• Gateway Router: {gw_icon} ({net['gateway']})")
    lines.append(f"• Akses Internet: {net_icon}")
    lines.append(f"• Cloudflare Tunnel: {tunnel_icon} (omnifarm.site)")
    lines.append("")

    # PLC Status
    lines.append("⚙️ *KONTROLER PLC FX3U (OFFLINE-LOCAL)*")
    plc_ip = "192.168.1.10:502"
    if plc.get("connected"):
        mode = "Mode PLC Asli" if not plc.get("simulation") else "Mode Simulasi"
        lines.append(f"• Status: ✅ Terhubung ({plc_ip}) [{mode}]")
    else:
        lines.append(f"• Status: 🔴 TERPUTUS ({plc_ip})")
    lines.append(f"• IP eth0 Jetson: {net['ip_eth']}")
    lines.append("")

    # Sensor Hidroponik
    lines.append("💧 *SENSOR HIDROPONIK*")
    if sensors:
        for pid in ["tds", "ph_hydro", "temp_water", "flow_rate"]:
            if pid in sensors:
                meta = PARAM_META[pid]
                val = sensors[pid]
                badge, warn = evaluate_sensor_badge(pid, val, thresholds)
                u = f" {meta['unit']}" if meta['unit'] else ""
                warn_txt = f" {warn}" if warn else ""
                lines.append(f"• {meta['name']}: *{val}{u}* {badge}{warn_txt}")
    else:
        lines.append("• _Data sensor belum tersedia / PLC belum terhubung_")
    lines.append("")

    # Sensor Tanah
    lines.append("🌱 *SENSOR MEDIA TANAH*")
    if sensors:
        n = sensors.get("soil_n", 0)
        p = sensors.get("soil_p", 0)
        k = sensors.get("soil_k", 0)
        lines.append(f"• NPK: *N={n} | P={p} | K={k}* mg/kg")
        for pid in ["soil_ph", "moist_pot1", "moist_pot2", "moist_pot3", "room_temp"]:
            if pid in sensors:
                meta = PARAM_META[pid]
                val = sensors[pid]
                badge, warn = evaluate_sensor_badge(pid, val, thresholds)
                u = f" {meta['unit']}" if meta['unit'] else ""
                warn_txt = f" {warn}" if warn else ""
                lines.append(f"• {meta['name']}: *{val}{u}* {badge}{warn_txt}")
    else:
        lines.append("• _Data sensor belum tersedia_")
    lines.append("")

    # Pompa
    lines.append("🚰 *STATUS POMPA & VALVE*")
    active_pumps = plc.get("active_pumps", [])
    if active_pumps:
        lines.append(f"• Status: 🚨 *SEDANG MENYALA*: {', '.join(active_pumps)}")
    else:
        lines.append("• Status: Semua pompa/valve MATI (Standby)")

    if recent_pumps:
        lines.append("• Aktivitas Terakhir:")
        for r in recent_pumps:
            p_name, s_time, dur, init_v, fin_v, t_param = r
            lines.append(f"  └ {p_name} ({dur}) - {s_time}")
    lines.append("")

    # Riwayat Insiden Penting (Lokal)
    lines.append("📋 *RIWAYAT KEJADIAN PENTING TERAKHIR (TERSINKRON LOKAL)*")
    lines.append(format_events_text(3))
    lines.append("")

    lines.append("💡 _Pilihan cek lainnya:_")
    lines.append("• /insiden - Riwayat lengkap kejadian (Wi-Fi, Reboot, Tunnel)")
    lines.append("• /jaringan - Detail koneksi & status fisik Wi-Fi")
    lines.append("• /sensor - Detail 12 sensor live")
    lines.append("• /pompa - Detail pompa & valve")
    lines.append("• /sistem - Diagnostik hardware Jetson")
    lines.append("• /database - Statistik data logger")

    return "\n".join(lines)


def build_sensor_status():
    now_str = datetime.now().strftime("%d/%m/%Y %H:%M:%S WIB")
    sensors = get_live_sensors()
    thresholds = get_thresholds()
    plc = get_plc_info()

    lines = []
    lines.append("📊 *MONITORING SENSOR LENGKAP OMNIFARM*")
    lines.append(f"📅 Waktu: {now_str}")
    plc_st = "✅ PLC Terhubung" if plc.get("connected") else "🔴 PLC Terputus"
    lines.append(f"⚙️ Status: {plc_st}")
    lines.append("")

    lines.append("💧 *SISTEM HIDROPONIK*")
    for pid in ["tds", "ph_hydro", "temp_water", "flow_rate"]:
        if pid in sensors:
            meta = PARAM_META[pid]
            val = sensors[pid]
            th = thresholds.get(pid, {})
            b_min = th.get("min", "-")
            b_max = th.get("max", "-")
            badge, warn = evaluate_sensor_badge(pid, val, thresholds)
            u = f" {meta['unit']}" if meta['unit'] else ""
            lines.append(f"• *{meta['name']}*: `{val}{u}` {badge}")
            lines.append(f"  Ambang Normal: {b_min} - {b_max}{u} {warn}")
    lines.append("")

    lines.append("🌱 *SISTEM MEDIA TANAH*")
    for pid in ["soil_n", "soil_p", "soil_k", "soil_ph", "moist_pot1", "moist_pot2", "moist_pot3", "room_temp"]:
        if pid in sensors:
            meta = PARAM_META[pid]
            val = sensors[pid]
            th = thresholds.get(pid, {})
            b_min = th.get("min", "-")
            b_max = th.get("max", "-")
            badge, warn = evaluate_sensor_badge(pid, val, thresholds)
            u = f" {meta['unit']}" if meta['unit'] else ""
            lines.append(f"• *{meta['name']}*: `{val}{u}` {badge}")
            lines.append(f"  Ambang Normal: {b_min} - {b_max}{u} {warn}")

    return "\n".join(lines)


def build_pump_status():
    now_str = datetime.now().strftime("%d/%m/%Y %H:%M:%S WIB")
    plc = get_plc_info()
    pumps = get_recent_pump_logs(8)

    lines = []
    lines.append("🚰 *STATUS & RIWAYAT AKTIVITAS POMPA*")
    lines.append(f"📅 Waktu: {now_str}")
    lines.append("")

    active = plc.get("active_pumps", [])
    if active:
        lines.append(f"🚨 *SEDANG MENYALA SAAT INI:*")
        for a in active:
            lines.append(f"• *{a}* (Status: ON)")
    else:
        lines.append("✅ *Semua pompa dan valve saat ini OFF (Standby).*")
    lines.append("")

    lines.append("📋 *Status Coil Register PLC:*")
    p_states = plc.get("pump_states", {})
    reg_names = {
        "Y000": "Pompa AB Mix (Y0)",
        "Y002": "Pompa pH Up (Y2)",
        "Y003": "Pompa pH Down (Y3)",
        "Y005": "Valve Pot 1 (Y5)",
        "Y006": "Valve Pot 2 (Y6)",
        "Y007": "Valve Pot 3 (Y7)",
    }
    for reg, label in reg_names.items():
        st_icon = "🟢 ON" if p_states.get(reg) else "⚪ OFF"
        lines.append(f"• {label}: {st_icon}")
    lines.append("")

    lines.append("📋 *Riwayat Aktivasi Pompa Terakhir:*")
    if pumps:
        for idx, p in enumerate(pumps, 1):
            p_name, s_time, dur, init_v, fin_v, t_param = p
            val_change = ""
            if init_v is not None and fin_v is not None:
                val_change = f" ({init_v} ➔ {fin_v})"
            lines.append(f"{idx}. *{p_name}*")
            lines.append(f"   Mulai: {s_time} | Durasi: {dur}{val_change}")
    else:
        lines.append("• _Belum ada catatan aktivitas pompa tersimpan._")

    return "\n".join(lines)


def build_network_status():
    now_str = datetime.now().strftime("%d/%m/%Y %H:%M:%S WIB")
    net = get_network_details()

    lines = []
    lines.append("🌐 *DIAGNOSTIK JARINGAN & CLOUDFLARE*")
    lines.append(f"📅 Waktu: {now_str}")
    lines.append("")

    wifi_st = "✅ Tersambung ke Access Point" if net["wifi_connected"] else "🔴 Terputus dari Access Point"
    lines.append("📶 *Koneksi Nirkabel (Wi-Fi):*")
    lines.append(f"• Status Fisik: {wifi_st} (operstate: `{net['wifi_operstate']}`)")
    lines.append(f"• Nama SSID: *{net['ssid']}*")
    lines.append(f"• IP wlan0: `{net['ip_wlan']}`")
    lines.append(f"• Gateway Router: `{net['gateway']}` ({'✅ Merespons' if net['gw_ok'] else '🔴 RTO'})")
    lines.append("")

    lines.append("🔌 *Koneksi Kabel PLC (eth0):*")
    lines.append(f"• IP eth0: `{net['ip_eth']}` (Subnet: 192.168.1.0/24)")
    lines.append(f"• Target PLC: `192.168.1.10:502`")
    lines.append("")

    lines.append("☁️ *Akses Internet & Cloudflare Tunnel:*")
    net_st = f"✅ Terhubung (Latency: {net['ping_ms']})" if net["internet_ok"] else "🔴 Tidak Ada Akses Keluar"
    lines.append(f"• Internet Publik: {net_st}")
    tun_st = "✅ Aktif (Tersambung ke Edge)" if net["tunnel_ok"] else "🔴 Terputus / Gangguan"
    lines.append(f"• Cloudflare Tunnel: {tun_st}")
    lines.append(f"• Web Publik: `https://omnifarm.site` ({'✅ HTTP 200' if net['public_ok'] else '🔴 Tidak dapat diakses'})")
    lines.append(f"• Backend Lokal: `http://127.0.0.1:8000` ({'✅ Normal' if net['backend_ok'] else '🔴 Down'})")

    return "\n".join(lines)


def build_incidents_status():
    now_str = datetime.now().strftime("%d/%m/%Y %H:%M:%S WIB")
    lines = []
    lines.append("📋 *RIWAYAT INSIDEN & KEJADIAN PENTING SISTEM*")
    lines.append(f"📅 Waktu: {now_str}")
    lines.append("_(Disimpan lokal di SQLite, tidak tergantung internet)_")
    lines.append("")
    lines.append(format_events_text(10))
    lines.append("")
    lines.append("💡 _Mencatat riwayat boot/shutdown, Wi-Fi putus/tersambung, status tunnel, dan PLC._")
    return "\n".join(lines)


def build_system_diagnostics():
    now_str = datetime.now().strftime("%d/%m/%Y %H:%M:%S WIB")
    uptime = get_uptime_str()
    load1, load5, load15 = os.getloadavg()
    mem = get_memory_info()
    disk = get_disk_info()
    thermals = get_jetson_thermals()
    services = get_services_status()

    lines = []
    lines.append("🖥️ *DIAGNOSTIK HARDWARE JETSON & SYSTEM*")
    lines.append(f"📅 Waktu: {now_str}")
    lines.append(f"⏱️ Uptime: {uptime}")
    lines.append(f"⚡ CPU Load: {load1:.2f}, {load5:.2f}, {load15:.2f}")
    lines.append("")

    lines.append("🌡️ *Suhu Komponen Jetson:*")
    for tname, val in thermals.items():
        icon = "🟢" if val < 60 else ("🟡" if val < 75 else "🔴")
        lines.append(f"• {tname}: *{val}°C* {icon}")
    lines.append("")

    lines.append("💾 *Memori & Penyimpanan:*")
    lines.append(f"• RAM Fisik: *{mem.get('used_mb', 0)} / {mem.get('total_mb', 0)} MB* ({mem.get('pct', 0)}%)")
    lines.append(f"• Swap File: *{mem.get('swap_used_mb', 0)} / {mem.get('swap_total_mb', 0)} MB*")
    lines.append(f"• Disk Root (/): *{disk.get('used_gb', 0)} / {disk.get('total_gb', 0)} GB* ({disk.get('pct', 0)}%)")
    lines.append("")

    lines.append("⚙️ *Status Layanan Sistem (Systemd):*")
    for desc, is_act in services.items():
        st_icon = "✅ Aktif" if is_act else "🔴 Mati"
        lines.append(f"• {desc}: {st_icon}")

    return "\n".join(lines)


def build_database_status():
    now_str = datetime.now().strftime("%d/%m/%Y %H:%M:%S WIB")
    stats = get_db_stats()

    lines = []
    lines.append("🗄️ *STATUS DATABASE & DATA LOGGER*")
    lines.append(f"📅 Waktu: {now_str}")
    lines.append("")
    lines.append(f"• *File Database*: `omnifarm_logs.db`")
    lines.append(f"• *Ukuran File*: *{stats.get('size_mb', 0)} MB*")
    lines.append(f"• *Total Log Sensor*: *{stats.get('total_sensor_logs', 0):,}* rekaman")
    lines.append(f"• *Log Terakhir Tersimpan*: {stats.get('last_sensor_log', '-')}")
    lines.append(f"• *Total Log Pompa*: *{stats.get('total_pumps', 0)}* kejadian")
    lines.append(f"• *Jumlah Akun Terdaftar*: *{stats.get('total_users', 0)}* akun")
    lines.append("• *Interval Snapshot*: Setiap 5 menit (Otomatis)")

    return "\n".join(lines)


def build_session_status():
    now_str = datetime.now().strftime("%d/%m/%Y %H:%M:%S WIB")
    sessions = get_active_sessions()

    lines = []
    lines.append("👥 *STATUS SESI LOGIN WEB DASHBOARD*")
    lines.append(f"📅 Waktu: {now_str}")
    lines.append("")

    if not sessions:
        lines.append("⚪ *Tidak ada sesi aktif saat ini.*")
        lines.append("Semua pengguna dalam keadaan logout.")
    else:
        lines.append(f"🔑 *{len(sessions)} Pengguna Sedang Login:*")
        now_ts = time.time()
        for idx, s in enumerate(sessions, 1):
            uname = s.get("username", "-")
            name = s.get("name", "-")
            role = s.get("role", "-").upper()
            dev = s.get("device_info", "Browser")
            ip = s.get("ip_address", "-")
            ltime = s.get("login_time", "-")
            hb = s.get("last_heartbeat", 0)
            hb_ago = max(0, int(now_ts - hb))
            lines.append(f"{idx}. *{uname}* ({name} - {role})")
            lines.append(f"   Perangkat: {dev} | IP: `{ip}`")
            lines.append(f"   Login: {ltime} (Heartbeat: {hb_ago}s lalu)")

    lines.append("")
    lines.append("ℹ️ _OmniFarm menerapkan single-device concurrency (1 perangkat per akun)._")
    return "\n".join(lines)


def build_help_message():
    return (
        "🤖 *PANDUAN PERINTAH BOT TELEGRAM OMNIFARM*\n\n"
        "Berikut perintah yang dapat Anda gunakan:\n\n"
        "🌿 */status* - Ringkasan lengkap kondisi OmniFarm (Sistem, Jaringan, PLC, Sensor, & Pompa)\n"
        "📋 */insiden* - Riwayat kejadian penting (Wi-Fi putus/nyambung, Jetson on/off, Tunnel error)\n"
        "📊 */sensor* - Detail nilai 12 sensor live beserta ambang batas normalnya\n"
        "🚰 */pompa* - Status live relay pompa/valve dan riwayat penyiraman\n"
        "🌐 */jaringan* - Detail Wi-Fi fisik, Gateway router, IP Jetson, & Tunnel\n"
        "🖥️ */sistem* - Diagnostik hardware Jetson (CPU, RAM, Suhu, Layanan)\n"
        "🗄️ */database* - Statistik data logger & ukuran file database SQLite\n"
        "👥 */sesi* - Status sesi pengguna yang sedang login di web dashboard\n"
        "❓ */help* - Menampilkan menu bantuan ini\n\n"
        "OmniFarm siap memantau kebun pintar Anda secara realtime! 🌱"
    )

# ----------------- TELEGRAM CLIENT -----------------
def send_telegram_reply(chat_id, text):
    if not BOT_TOKEN or not chat_id:
        return False

    url = f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage"
    payload = {
        "chat_id": chat_id,
        "text": text,
        "parse_mode": "Markdown",
        "disable_web_page_preview": True
    }
    data_bytes = urllib.parse.urlencode(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data_bytes, headers={"Content-Type": "application/x-www-form-urlencoded"})

    try:
        with urllib.request.urlopen(req, timeout=8.0) as resp:
            res_data = json.loads(resp.read().decode())
            return res_data.get("ok", False)
    except urllib.error.HTTPError as e:
        try:
            err_body = e.read().decode()
            if "can't parse entities" in err_body:
                payload.pop("parse_mode", None)
                data_bytes = urllib.parse.urlencode(payload).encode("utf-8")
                req2 = urllib.request.Request(url, data=data_bytes, headers={"Content-Type": "application/x-www-form-urlencoded"})
                with urllib.request.urlopen(req2, timeout=8.0) as resp2:
                    return True
        except Exception:
            pass
        logging.error("Gagal kirim pesan ke chat %s: %s", chat_id, e)
    except Exception as e:
        logging.error("Error kirim pesan ke chat %s: %s", chat_id, e)

    return False


# ----------------- MAIN LOOP -----------------
def run_bot_polling():
    global BOT_TOKEN, DEFAULT_CHAT_ID
    if not BOT_TOKEN:
        logging.error("Bot tidak dapat berjalan tanpa TELEGRAM_BOT_TOKEN.")
        sys.exit(1)

    logging.info("Memulai OmniFarm Telegram Bot Poller...")
    offset = 0

    with open("/run/omnifarm-bot.pid", "w") as f:
        f.write(str(os.getpid()))

    while True:
        try:
            get_params = {
                "offset": offset,
                "timeout": 20,
                "allowed_updates": json.dumps(["message", "edited_message", "channel_post", "edited_channel_post"])
            }
            url = f"https://api.telegram.org/bot{BOT_TOKEN}/getUpdates?" + urllib.parse.urlencode(get_params)
            req = urllib.request.Request(url, headers={"User-Agent": "OmniFarm-Bot/1.0"})
            with urllib.request.urlopen(req, timeout=25.0) as resp:
                data = json.loads(resp.read().decode())

            if not data.get("ok"):
                time.sleep(3)
                continue

            updates = data.get("result", [])
            for u in updates:
                update_id = u.get("update_id", 0)
                offset = max(offset, update_id + 1)

                msg = u.get("message") or u.get("channel_post") or u.get("edited_message") or u.get("edited_channel_post")
                if not msg:
                    continue

                chat = msg.get("chat", {})
                chat_id = chat.get("id")
                raw_text = (msg.get("text") or "").strip()

                if not raw_text or not raw_text.startswith("/"):
                    continue

                cmd = raw_text.split()[0].split("@")[0].lower()
                user_obj = msg.get("from") or msg.get("sender_chat") or {}
                user_name = user_obj.get("first_name") or user_obj.get("title") or "Channel Admin"
                logging.info("Menerima perintah '%s' dari chat_id %s (%s)", cmd, chat_id, user_name)

                reply_text = None
                if cmd == "/status":
                    reply_text = build_full_status()
                elif cmd in ("/insiden", "/incident", "/incidents", "/event", "/events", "/riwayat"):
                    reply_text = build_incidents_status()
                elif cmd in ("/sensor", "/sensors"):
                    reply_text = build_sensor_status()
                elif cmd in ("/pompa", "/pump", "/pumps"):
                    reply_text = build_pump_status()
                elif cmd in ("/jaringan", "/network", "/wifi"):
                    reply_text = build_network_status()
                elif cmd in ("/sistem", "/system", "/hardware"):
                    reply_text = build_system_diagnostics()
                elif cmd in ("/database", "/db", "/log", "/logs"):
                    reply_text = build_database_status()
                elif cmd in ("/sesi", "/session", "/user", "/users", "/login"):
                    reply_text = build_session_status()
                elif cmd in ("/help", "/start"):
                    reply_text = build_help_message()
                else:
                    reply_text = (
                        f"Perintah `{cmd}` tidak dikenali.\n"
                        "Gunakan */status* untuk ringkasan atau */help* untuk melihat daftar perintah."
                    )

                if reply_text and chat_id:
                    send_telegram_reply(chat_id, reply_text)

        except urllib.error.URLError as e:
            time.sleep(4)
        except Exception as e:
            logging.error("Exception di polling loop: %s", e)
            time.sleep(3)

if __name__ == "__main__":
    run_bot_polling()
