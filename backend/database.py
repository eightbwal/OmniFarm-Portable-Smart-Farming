import json
import sqlite3
import time
import secrets
import os
import glob
import shutil
from datetime import datetime
from typing import Dict, Optional, List, Any
from config import DB_FILE, SESSION_TIMEOUT_SEC

DEFAULT_USERS = [
    {
        "id": "u-admin",
        "name": "Administrator Lab",
        "username": "admin",
        "email": "admin@omnifarm.id",
        "division": "Laboratorium Cogno-Technology & AI",
        "password": os.getenv("OMNIFARM_DEFAULT_ADMIN_PASSWORD", "CHANGE_ME_ADMIN"),
        "role": "admin"
    },
    {
        "id": "u-operator",
        "name": "Operator Lapangan",
        "username": "operator",
        "email": "operator@omnifarm.id",
        "division": "Teknisi Monitoring Hidroponik & Tanah",
        "password": os.getenv("OMNIFARM_DEFAULT_OPERATOR_PASSWORD", "CHANGE_ME_OPERATOR"),
        "role": "operator"
    }
]

DEFAULT_THRESHOLDS = {
    "tds": {"min": 800, "max": 1200},
    "ph_hydro": {"min": 5.5, "max": 6.5},
    "temp_water": {"min": 20.0, "max": 26.0},
    "flow_rate": {"min": 2.0, "max": 4.5},
    "soil_n": {"min": 100, "max": 200},
    "soil_p": {"min": 40, "max": 80},
    "soil_k": {"min": 120, "max": 220},
    "soil_ph": {"min": 5.8, "max": 7.0},
    "moist_pot1": {"min": 55, "max": 80},
    "moist_pot2": {"min": 55, "max": 80},
    "moist_pot3": {"min": 55, "max": 80},
    "room_temp": {"min": 22.0, "max": 30.0}
}

# Semua koneksi memakai busy-timeout agar tidak langsung gagal saat penulisan
# lain (logger PLC, bot Telegram, skrip event) sedang memegang lock SQLite.
DB_CONNECT_TIMEOUT = 30.0
DB_BACKUP_DIR = os.path.join(os.path.dirname(DB_FILE), "backups")
SENSOR_JOURNAL = os.path.join(DB_BACKUP_DIR, "omnifarm_sensor_logs_backup.jsonl")
LEGACY_SENSOR_JOURNAL = os.path.join(DB_BACKUP_DIR, "sensor_logs_journal.jsonl")


def ensure_sensor_journal_path():
    """Pindahkan jurnal lama ke nama backup yang mudah dikenali tanpa menghapus salinannya."""
    if not os.path.exists(SENSOR_JOURNAL) and os.path.exists(LEGACY_SENSOR_JOURNAL):
        shutil.copyfile(LEGACY_SENSOR_JOURNAL, SENSOR_JOURNAL)


def append_sensor_journal(rows):
    """Tulis batch pembacaan ke jurnal append-only sebelum commit SQLite."""
    os.makedirs(DB_BACKUP_DIR, exist_ok=True)
    ensure_sensor_journal_path()
    with open(SENSOR_JOURNAL, "a") as journal:
        for timestamp_iso, date_iso, time_hm, param_id, value in rows:
            journal.write(json.dumps({
                "timestamp_iso": timestamp_iso,
                "date_iso": date_iso,
                "time_hm": time_hm,
                "param_id": param_id,
                "value": value
            }, ensure_ascii=False) + "\n")
        journal.flush()
        os.fsync(journal.fileno())


def replay_sensor_journal(cur):
    """Masukkan kembali baris jurnal yang belum ada di tabel utama secara bertahap."""
    ensure_sensor_journal_path()
    if not os.path.exists(SENSOR_JOURNAL):
        return 0
    total = 0
    batch = []
    with open(SENSOR_JOURNAL, "r") as journal:
        for line in journal:
            try:
                row = json.loads(line)
                batch.append((row["timestamp_iso"], row["date_iso"], row["time_hm"], row["param_id"], row["value"]))
            except (ValueError, KeyError, TypeError):
                # Abaikan hanya baris terakhir yang mungkin terpotong saat listrik padam.
                continue
            if len(batch) >= 5000:
                cur.executemany(
                    "INSERT OR IGNORE INTO sensor_logs (timestamp_iso, date_iso, time_hm, param_id, value) VALUES (?, ?, ?, ?, ?)",
                    batch
                )
                total += len(batch)
                batch.clear()
    if batch:
        cur.executemany(
            "INSERT OR IGNORE INTO sensor_logs (timestamp_iso, date_iso, time_hm, param_id, value) VALUES (?, ?, ?, ?, ?)",
            batch
        )
        total += len(batch)
    return total


def seed_sensor_journal():
    """Buat jurnal awal dari seluruh log yang sudah ada satu kali saja."""
    ensure_sensor_journal_path()
    if os.path.exists(SENSOR_JOURNAL) and os.path.getsize(SENSOR_JOURNAL) > 0:
        return
    conn = get_connection()
    rows = conn.execute("SELECT timestamp_iso, date_iso, time_hm, param_id, value FROM sensor_logs ORDER BY id").fetchall()
    conn.close()
    os.makedirs(DB_BACKUP_DIR, exist_ok=True)
    with open(SENSOR_JOURNAL, "w") as journal:
        for timestamp_iso, date_iso, time_hm, param_id, value in rows:
            journal.write(json.dumps({
                "timestamp_iso": timestamp_iso,
                "date_iso": date_iso,
                "time_hm": time_hm,
                "param_id": param_id,
                "value": value
            }, ensure_ascii=False) + "\n")
        journal.flush()
        os.fsync(journal.fileno())


def backup_database(tag: str = "startup"):
    """Buat salinan konsisten SQLite sebelum perubahan dan secara berkala."""
    if not os.path.exists(DB_FILE) or os.path.getsize(DB_FILE) == 0:
        return None
    os.makedirs(DB_BACKUP_DIR, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
    target_path = os.path.join(DB_BACKUP_DIR, f"omnifarm_{tag}_{stamp}.db")
    source = sqlite3.connect(DB_FILE, timeout=DB_CONNECT_TIMEOUT)
    target = sqlite3.connect(target_path)
    try:
        # Connection.backup() tersedia mulai Python 3.7; server ini masih
        # memakai Python 3.6, jadi gunakan dump SQL konsisten.
        target.executescript("\n".join(source.iterdump()))
        target.commit()
    finally:
        target.close()
        source.close()
    # Pertahankan backup harian dan arsip pemulihan. Batasi hanya snapshot
    # teknis yang sering dibuat supaya folder backup tetap terkendali.
    for pattern, keep in (("omnifarm_startup_*.db", 20), ("omnifarm_post_init_*.db", 20), ("omnifarm_hourly_*.db", 168)):
        backups = sorted(glob.glob(os.path.join(DB_BACKUP_DIR, pattern)), key=os.path.getmtime)
        for old_path in backups[:-keep]:
            try:
                os.remove(old_path)
            except OSError:
                pass
    return target_path


def restore_database_if_needed():
    """Pulihkan file utama dari backup bila hilang, kosong, atau rusak."""
    current_mark = None
    if os.path.exists(DB_FILE) and os.path.getsize(DB_FILE) > 0:
        try:
            current = sqlite3.connect(DB_FILE, timeout=DB_CONNECT_TIMEOUT)
            integrity = current.execute("PRAGMA quick_check").fetchone()[0]
            tables = {row[0] for row in current.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if integrity == "ok" and {"sensor_logs", "app_users", "app_settings"}.issubset(tables):
                current_mark = current.execute("SELECT COALESCE(MAX(id), 0) FROM sensor_logs").fetchone()[0]
            else:
                current_mark = None
            current.close()
        except Exception:
            current_mark = None

    candidates = sorted(glob.glob(os.path.join(DB_BACKUP_DIR, "omnifarm_*.db")), key=os.path.getmtime, reverse=True)
    for backup_path in candidates:
        try:
            source = sqlite3.connect(backup_path, timeout=DB_CONNECT_TIMEOUT)
            tables = {row[0] for row in source.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if "sensor_logs" not in tables:
                source.close()
                continue
            backup_mark = source.execute("SELECT COALESCE(MAX(id), 0) FROM sensor_logs").fetchone()[0]
            if current_mark is not None and current_mark >= backup_mark:
                source.close()
                continue
            result = source.execute("PRAGMA integrity_check").fetchone()[0]
            if result != "ok":
                source.close()
                continue
            backup_count = source.execute("SELECT COUNT(*) FROM sensor_logs").fetchone()[0]
            if os.path.exists(DB_FILE) and os.path.getsize(DB_FILE) > 0:
                damaged = DB_FILE + ".corrupt_" + datetime.now().strftime("%Y%m%d_%H%M%S")
                shutil.move(DB_FILE, damaged)
            target = sqlite3.connect(DB_FILE)
            target.executescript("\n".join(source.iterdump()))
            target.commit()
            target.close()
            source.close()
            print("[DB RESTORE] Database dipulihkan dari {} ({} baris log).".format(os.path.basename(backup_path), backup_count))
            return True
        except Exception as exc:
            try:
                source.close()
            except Exception:
                pass
            print("[DB RESTORE WARNING] Backup {} tidak dapat dipakai: {}".format(os.path.basename(backup_path), exc))
    return False


def get_connection():
    conn = sqlite3.connect(DB_FILE, timeout=DB_CONNECT_TIMEOUT)
    try:
        conn.execute("PRAGMA busy_timeout = %d" % int(DB_CONNECT_TIMEOUT * 1000))
    except Exception:
        pass
    return conn


def init_db():
    restore_database_if_needed()
    backup_database("startup")
    conn = get_connection()
    cur = conn.cursor()
    # WAL membuat pembaca (dashboard) tidak saling mengunci dengan penulis
    # (logger PLC / event) sehingga backend tidak mudah "hang" saat disk sibuk.
    try:
        cur.execute("PRAGMA journal_mode=WAL")
        cur.execute("PRAGMA wal_autocheckpoint=1000")
    except Exception as e:
        print(f"[DB PRAGMA WARNING] {e}")
    cur.execute("""
        CREATE TABLE IF NOT EXISTS system_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp_iso TEXT NOT NULL,
            category TEXT NOT NULL,
            event_type TEXT NOT NULL,
            status TEXT NOT NULL,
            title TEXT NOT NULL,
            details TEXT,
            duration_sec INTEGER DEFAULT 0
        )
    """)
    cur.execute("CREATE INDEX IF NOT EXISTS idx_events_timestamp ON system_events (timestamp_iso)")

    cur.execute("""
        CREATE TABLE IF NOT EXISTS sensor_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp_iso TEXT NOT NULL,
            date_iso TEXT NOT NULL,
            time_hm TEXT NOT NULL,
            param_id TEXT NOT NULL,
            value REAL NOT NULL
        )
    """)
    cur.execute("CREATE INDEX IF NOT EXISTS idx_date_time ON sensor_logs (date_iso, time_hm)")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_sensor_timestamp ON sensor_logs (timestamp_iso, id)")
    cur.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_sensor_timestamp_param ON sensor_logs (timestamp_iso, param_id)")
    # Log pembacaan bersifat append-only. Penghapusan/perubahan ditolak
    # langsung oleh SQLite, termasuk jika ada jalur kode baru yang keliru.
    cur.execute("""
        CREATE TRIGGER IF NOT EXISTS prevent_sensor_log_delete
        BEFORE DELETE ON sensor_logs
        BEGIN SELECT RAISE(ABORT, 'sensor_logs is append-only'); END
    """)
    cur.execute("""
        CREATE TRIGGER IF NOT EXISTS prevent_sensor_log_update
        BEFORE UPDATE ON sensor_logs
        BEGIN SELECT RAISE(ABORT, 'sensor_logs is append-only'); END
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS app_users (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            username TEXT UNIQUE NOT NULL,
            email TEXT NOT NULL,
            division TEXT NOT NULL,
            password TEXT NOT NULL,
            role TEXT NOT NULL
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY,
            value_json TEXT NOT NULL
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS active_sessions (
            user_id TEXT PRIMARY KEY,
            session_token TEXT UNIQUE NOT NULL,
            device_info TEXT,
            ip_address TEXT,
            login_time TEXT NOT NULL,
            last_heartbeat REAL NOT NULL
        )
    """)

    # Sesi tersimpan tidak boleh bertahan setelah server web dimulai ulang.
    # Token di browser akan ditolak oleh verify_session dan pengguna harus login lagi.
    cur.execute("DELETE FROM active_sessions")

    cur.execute("""
        CREATE TABLE IF NOT EXISTS pump_activation_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            pump_id TEXT NOT NULL,
            pump_name TEXT NOT NULL,
            pump_register TEXT NOT NULL,
            target_param TEXT NOT NULL,
            start_time TEXT NOT NULL,
            end_time TEXT NOT NULL,
            duration_seconds INTEGER NOT NULL,
            duration_formatted TEXT NOT NULL,
            date_iso TEXT NOT NULL,
            initial_value REAL,
            final_value REAL,
            valve_register TEXT
        )
    """)
    cur.execute("CREATE INDEX IF NOT EXISTS idx_pump_logs_date ON pump_activation_logs (date_iso, target_param)")

    # Migrasi kolom bila tabel sudah ada sebelumnya
    try:
        cur.execute("ALTER TABLE pump_activation_logs ADD COLUMN initial_value REAL")
    except Exception:
        pass
    try:
        cur.execute("ALTER TABLE pump_activation_logs ADD COLUMN final_value REAL")
    except Exception:
        pass
    try:
        cur.execute("ALTER TABLE pump_activation_logs ADD COLUMN valve_register TEXT")
    except Exception:
        pass

    # Selesaikan status 'Sedang Menyala' yang tertinggal jika server sempat dimatikan mendadak
    cur.execute("UPDATE pump_activation_logs SET end_time = start_time, duration_formatted = 'Selesai (Server Di-restart)' WHERE end_time = 'Sedang Menyala'")
    cur.execute("SELECT COUNT(*) FROM app_users")
    if cur.fetchone()[0] == 0:
        cur.executemany(
            "INSERT INTO app_users (id, name, username, email, division, password, role) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [(u["id"], u["name"], u["username"], u["email"], u["division"], u["password"], u["role"]) for u in DEFAULT_USERS]
        )

    cur.execute("INSERT OR IGNORE INTO app_settings (key, value_json) VALUES (?, ?)", ("update_interval_minutes", json.dumps(5)))
    cur.execute("INSERT OR IGNORE INTO app_settings (key, value_json) VALUES (?, ?)", ("thresholds", json.dumps(DEFAULT_THRESHOLDS)))

    replay_sensor_journal(cur)
    conn.commit()
    conn.close()
    seed_sensor_journal()
    backup_database("post_init")
def save_snapshot(values: Dict[str, float]):
    now = datetime.now()
    if now.year < 2025:
        print(f"[SNAPSHOT DILEWATI] Jam sistem ({now}) belum sinkron/valid (tahun < 2025). Mengabaikan pencatatan.")
        return
    ts_iso = now.strftime("%Y-%m-%d %H:%M:%S")
    date_iso = now.strftime("%Y-%m-%d")
    time_hm = now.strftime("%H:%M")

    cleaned_values = dict(values)

    conn = get_connection()
    try:
        cur = conn.cursor()
        rows = [(ts_iso, date_iso, time_hm, k, v) for k, v in cleaned_values.items()]
        cur.executemany(
            "INSERT OR IGNORE INTO sensor_logs (timestamp_iso, date_iso, time_hm, param_id, value) VALUES (?, ?, ?, ?, ?)",
            rows
        )
        # Jurnal lokal disinkronkan ke disk tepat sebelum commit SQLite.
        # Jika tabel hilang/rusak, executemany gagal lebih dulu sehingga jurnal tidak membengkak.
        try:
            append_sensor_journal(rows)
        except Exception as e:
            # Tetap simpan ke database utama bila jurnal tidak dapat ditulis.
            print("[DB JOURNAL WARNING] Pembacaan akan tetap disimpan ke SQLite: {}".format(e))
        conn.commit()
    finally:
        conn.close()
    # Snapshot harian permanen dan snapshot per jam untuk pemulihan cepat.
    today = datetime.now().strftime("%Y%m%d")
    if not glob.glob(os.path.join(DB_BACKUP_DIR, f"omnifarm_daily_{today}_*.db")):
        backup_database("daily")
    hour = datetime.now().strftime("%Y%m%d_%H")
    if not glob.glob(os.path.join(DB_BACKUP_DIR, f"omnifarm_hourly_{hour}*.db")):
        backup_database("hourly")

def _build_history_where(
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    start_time: str = "00:00",
    end_time: str = "23:59",
    param_id: Optional[str] = None,
    dates: Optional[List[str]] = None,
    param_ids: Optional[List[str]] = None,
) -> tuple:
    conditions = []
    params: List[Any] = []
    if dates:
        placeholders = ",".join("?" for _ in dates)
        conditions.append(f"date_iso IN ({placeholders})")
        params.extend(dates)
        if start_time and end_time and (start_time != "00:00" or end_time != "23:59"):
            if len(dates) == 1:
                conditions.append("time_hm BETWEEN ? AND ?")
                params.extend([start_time, end_time])
            else:
                sorted_d = sorted(dates)
                start_dt = f"{sorted_d[0]} {start_time}:00"
                end_dt = f"{sorted_d[-1]} {end_time}:59"
                conditions.append("timestamp_iso BETWEEN ? AND ?")
                params.extend([start_dt, end_dt])
    elif start_date and end_date:
        if start_time == "00:00" and end_time == "23:59":
            conditions.append("date_iso BETWEEN ? AND ?")
            params.extend([start_date, end_date])
        elif start_date == end_date:
            conditions.append("date_iso = ? AND time_hm BETWEEN ? AND ?")
            params.extend([start_date, start_time, end_time])
        else:
            start_dt = f"{start_date} {start_time}:00"
            end_dt = f"{end_date} {end_time}:59"
            conditions.append("timestamp_iso BETWEEN ? AND ?")
            params.extend([start_dt, end_dt])
    elif start_time and end_time and (start_time != "00:00" or end_time != "23:59"):
        conditions.append("time_hm BETWEEN ? AND ?")
        params.extend([start_time, end_time])

    if param_ids:
        placeholders = ",".join("?" for _ in param_ids)
        conditions.append(f"param_id IN ({placeholders})")
        params.extend(param_ids)
    elif param_id:
        conditions.append("param_id = ?")
        params.append(param_id)

    where_clause = ("WHERE " + " AND ".join(conditions)) if conditions else ""
    return where_clause, params


def query_history(start_date: Optional[str] = None, end_date: Optional[str] = None, start_time: str = "00:00", end_time: str = "23:59", param_id: Optional[str] = None, limit: int = 100000) -> List[Dict[str, Any]]:
    conn = get_connection()
    cur = conn.cursor()
    where_clause, params = _build_history_where(
        start_date=start_date,
        end_date=end_date,
        start_time=start_time,
        end_time=end_time,
        param_id=param_id,
    )
    limit_clause = "LIMIT ?" if (limit is not None and limit > 0) else ""
    if limit_clause:
        params.append(limit)
    query = f"""
        SELECT id, timestamp_iso, date_iso, time_hm, param_id, value
        FROM sensor_logs
        {where_clause}
        ORDER BY timestamp_iso DESC, id DESC {limit_clause}
    """
    cur.execute(query, params)
    rows = [
        {
            "id": r[0],
            "timestamp_iso": r[1],
            "date_iso": r[2],
            "time_hm": r[3],
            "param_id": r[4],
            "value": r[5],
        }
        for r in cur.fetchall()
    ]
    conn.close()
    return rows


def query_history_dates() -> List[Dict[str, Any]]:
    """Daftar tanggal unik yang tersedia di sensor_logs beserta jumlah barisnya."""
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT date_iso, COUNT(*) FROM sensor_logs GROUP BY date_iso ORDER BY date_iso ASC")
    result = [{"date_iso": r[0], "count": r[1]} for r in cur.fetchall()]
    conn.close()
    return result


def query_history_count(
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    start_time: str = "00:00",
    end_time: str = "23:59",
    dates: Optional[List[str]] = None,
    param_ids: Optional[List[str]] = None,
) -> int:
    """Hitung jumlah baris sensor_logs sesuai filter tanggal, jam, dan parameter."""
    conn = get_connection()
    cur = conn.cursor()
    where_clause, params = _build_history_where(
        start_date=start_date,
        end_date=end_date,
        start_time=start_time,
        end_time=end_time,
        dates=dates,
        param_ids=param_ids,
    )
    cur.execute(f"SELECT COUNT(*) FROM sensor_logs {where_clause}", params)
    total = int(cur.fetchone()[0])
    conn.close()
    return total

def start_pump_activation(
    pump_id: str,
    pump_name: str,
    pump_register: str,
    target_param: str,
    start_time: str,
    date_iso: str,
    initial_value: Optional[float] = None,
    valve_register: Optional[str] = None
) -> Optional[int]:
    now = datetime.now()
    if now.year < 2025:
        print(f"[PUMP START LOG DILEWATI] Jam sistem ({now}) belum sinkron/valid (tahun < 2025). Mengabaikan pencatatan pompa.")
        return None
    try:
        conn = get_connection()
        cur = conn.cursor()
        cur.execute("""
            INSERT INTO pump_activation_logs (
                pump_id, pump_name, pump_register, target_param,
                start_time, end_time, duration_seconds, duration_formatted, date_iso,
                initial_value, final_value, valve_register
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (pump_id, pump_name, pump_register, target_param, start_time, "Sedang Menyala", 0, "Sedang Menyala", date_iso, initial_value, None, valve_register))
        log_id = cur.lastrowid
        conn.commit()
        conn.close()
        return log_id
    except Exception as e:
        print(f"[DB PUMP START ERROR] {e}")
        return None

def finish_pump_activation(
    log_id: Optional[int],
    pump_id: str,
    pump_name: str,
    pump_register: str,
    target_param: str,
    start_time: str,
    end_time: str,
    duration_seconds: int,
    duration_formatted: str,
    date_iso: str,
    initial_value: Optional[float] = None,
    final_value: Optional[float] = None,
    valve_register: Optional[str] = None
):
    now = datetime.now()
    if now.year < 2025:
        print(f"[PUMP STOP LOG DILEWATI] Jam sistem ({now}) belum sinkron/valid (tahun < 2025). Mengabaikan pencatatan pompa.")
        return
    try:
        conn = get_connection()
        cur = conn.cursor()
        if log_id:
            cur.execute("""
                UPDATE pump_activation_logs
                SET end_time = ?, duration_seconds = ?, duration_formatted = ?, final_value = ?
                WHERE id = ?
            """, (end_time, duration_seconds, duration_formatted, final_value, log_id))
        else:
            cur.execute("""
                INSERT INTO pump_activation_logs (
                    pump_id, pump_name, pump_register, target_param,
                    start_time, end_time, duration_seconds, duration_formatted, date_iso,
                    initial_value, final_value, valve_register
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (pump_id, pump_name, pump_register, target_param, start_time, end_time, duration_seconds, duration_formatted, date_iso, initial_value, final_value, valve_register))
        conn.commit()
        conn.close()
    except Exception as e:
        print(f"[DB PUMP FINISH ERROR] {e}")

def save_pump_activation(
    pump_id: str,
    pump_name: str,
    pump_register: str,
    target_param: str,
    start_time: str,
    end_time: str,
    duration_seconds: int,
    duration_formatted: str,
    date_iso: str,
    initial_value: Optional[float] = None,
    final_value: Optional[float] = None,
    valve_register: Optional[str] = None
):
    finish_pump_activation(
        log_id=None,
        pump_id=pump_id,
        pump_name=pump_name,
        pump_register=pump_register,
        target_param=target_param,
        start_time=start_time,
        end_time=end_time,
        duration_seconds=duration_seconds,
        duration_formatted=duration_formatted,
        date_iso=date_iso,
        initial_value=initial_value,
        final_value=final_value,
        valve_register=valve_register
    )

def query_pump_logs(
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    target_param: Optional[str] = None
) -> List[Dict[str, Any]]:
    conn = get_connection()
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()

    conditions = []
    params: List[Any] = []
    if start_date and end_date:
        conditions.append("date_iso BETWEEN ? AND ?")
        params.extend([start_date, end_date])
    elif start_date:
        conditions.append("date_iso >= ?")
        params.append(start_date)
    elif end_date:
        conditions.append("date_iso <= ?")
        params.append(end_date)

    if target_param:
        conditions.append("target_param = ?")
        params.append(target_param)

    where_clause = ("WHERE " + " AND ".join(conditions)) if conditions else ""
    sql = f"SELECT * FROM pump_activation_logs {where_clause} ORDER BY start_time DESC, id DESC"

    cur.execute(sql, params)
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows

def get_central_state() -> Dict[str, Any]:
    conn = get_connection()
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()
    cur.execute("SELECT id, name, username, email, division, role FROM app_users ORDER BY rowid ASC")
    users = [dict(r) for r in cur.fetchall()]

    cur.execute("SELECT key, value_json FROM app_settings")
    settings = {r["key"]: json.loads(r["value_json"]) for r in cur.fetchall()}
    conn.close()
    return {
        "users": users,
        "active_sessions": get_active_sessions_dict(),
        "update_interval_minutes": settings.get("update_interval_minutes", 5),
        "update_interval_seconds": settings.get("update_interval_seconds", int(round(float(settings.get("update_interval_minutes", 5)) * 60))),
        "thresholds": settings.get("thresholds", DEFAULT_THRESHOLDS),
        "flow_target": settings.get("flow_target", 1.5),
        "actuator_control_mode": settings.get("actuator_control_mode", "auto"),
        "operational_note": settings.get("operational_note", ""),
        "operational_note_updated_at": settings.get("operational_note_updated_at", ""),
        "profile_photo_v": settings.get("profile_photo_v", 0)
    }

def save_central_users(users: List[Dict[str, Any]]):
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT id, password FROM app_users")
    existing_passwords = {row[0]: row[1] for row in cur.fetchall()}
    cur.execute("DELETE FROM app_users")
    cur.executemany(
        "INSERT INTO app_users (id, name, username, email, division, password, role) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [
            (
                u.get("id", f"u-{int(datetime.now().timestamp()*1000)}"),
                u.get("name", ""),
                u.get("username", ""),
                u.get("email", ""),
                u.get("division", ""),
                u.get("password") or existing_passwords.get(u.get("id"), "123456"),
                u.get("role", "operator")
            )
            for u in users
        ]
    )
    user_ids = [u.get("id") for u in users if u.get("id")]
    if user_ids:
        placeholders = ",".join("?" for _ in user_ids)
        cur.execute(f"DELETE FROM active_sessions WHERE user_id NOT IN ({placeholders})", user_ids)
    conn.commit()
    conn.close()

def save_central_setting(key: str, value: Any):
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("INSERT OR REPLACE INTO app_settings (key, value_json) VALUES (?, ?)", (key, json.dumps(value)))
    conn.commit()
    conn.close()

_last_session_clean_ts = 0.0
_CLEAN_SESSIONS_INTERVAL_SEC = 30.0


def clean_expired_sessions(force: bool = False):
    global _last_session_clean_ts
    now_mono = time.monotonic()
    if not force and (now_mono - _last_session_clean_ts) < _CLEAN_SESSIONS_INTERVAL_SEC:
        return
    _last_session_clean_ts = now_mono
    cutoff = time.time() - SESSION_TIMEOUT_SEC
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("DELETE FROM active_sessions WHERE last_heartbeat < ?", (cutoff,))
    conn.commit()
    conn.close()


def ensure_auth_schema():
    """Pulihkan tabel autentikasi bila DB lama/parsial belum memilikinya."""
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("""
        CREATE TABLE IF NOT EXISTS app_users (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            username TEXT UNIQUE NOT NULL,
            email TEXT NOT NULL,
            division TEXT NOT NULL,
            password TEXT NOT NULL,
            role TEXT NOT NULL
        )
    """)
    cur.execute("""
        CREATE TABLE IF NOT EXISTS active_sessions (
            user_id TEXT PRIMARY KEY,
            session_token TEXT UNIQUE NOT NULL,
            device_info TEXT,
            ip_address TEXT,
            login_time TEXT NOT NULL,
            last_heartbeat REAL NOT NULL
        )
    """)
    cur.execute("SELECT COUNT(*) FROM app_users")
    if cur.fetchone()[0] == 0:
        cur.executemany(
            "INSERT INTO app_users (id, name, username, email, division, password, role) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [(u["id"], u["name"], u["username"], u["email"], u["division"], u["password"], u["role"]) for u in DEFAULT_USERS]
        )
    conn.commit()
    conn.close()

def get_user_by_credentials(username: str, password: str) -> Optional[Dict[str, Any]]:
    ensure_auth_schema()
    conn = get_connection()
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()
    cur.execute(
        "SELECT id, name, username, email, division, role, password FROM app_users WHERE LOWER(username) = LOWER(?)",
        (username.strip(),)
    )
    row = cur.fetchone()
    conn.close()
    if row and row["password"] == password:
        u = dict(row)
        u.pop("password", None)
        return u
    return None

def get_user_by_id(user_id: str) -> Optional[Dict[str, Any]]:
    conn = get_connection()
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()
    cur.execute("SELECT id, name, username, email, division, role FROM app_users WHERE id = ?", (user_id,))
    row = cur.fetchone()
    conn.close()
    return dict(row) if row else None

def get_active_session_for_user(user_id: str) -> Optional[Dict[str, Any]]:
    clean_expired_sessions()
    conn = get_connection()
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()
    cur.execute(
        "SELECT user_id, session_token, device_info, ip_address, login_time, last_heartbeat FROM active_sessions WHERE user_id = ?",
        (user_id,)
    )
    row = cur.fetchone()
    conn.close()
    return dict(row) if row else None

def create_or_renew_session(user_id: str, device_info: str = "", ip_address: str = "") -> str:
    clean_expired_sessions()
    token = secrets.token_hex(24)
    now_ts = time.time()
    now_iso = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("""
        INSERT OR REPLACE INTO active_sessions (user_id, session_token, device_info, ip_address, login_time, last_heartbeat)
        VALUES (?, ?, ?, ?, ?, ?)
    """, (user_id, token, device_info, ip_address, now_iso, now_ts))
    conn.commit()
    conn.close()
    return token

def verify_session(session_token: str) -> Optional[Dict[str, Any]]:
    if not session_token:
        return None
    clean_expired_sessions()
    conn = get_connection()
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()
    cur.execute("""
        SELECT s.user_id, s.session_token, s.device_info, s.login_time, s.last_heartbeat,
               u.name, u.username, u.email, u.division, u.role
        FROM active_sessions s
        JOIN app_users u ON s.user_id = u.id
        WHERE s.session_token = ?
    """, (session_token,))
    row = cur.fetchone()
    if row:
        now_ts = time.time()
        cur.execute("UPDATE active_sessions SET last_heartbeat = ? WHERE session_token = ?", (now_ts, session_token))
        conn.commit()
        data = {
            "id": row["user_id"],
            "name": row["name"],
            "username": row["username"],
            "email": row["email"],
            "division": row["division"],
            "role": row["role"],
            "session_token": row["session_token"],
            "device_info": row["device_info"],
            "login_time": row["login_time"]
        }
        conn.close()
        return data
    conn.close()
    return None

def heartbeat_session(session_token: str) -> bool:
    if not session_token:
        return False
    clean_expired_sessions()
    conn = get_connection()
    cur = conn.cursor()
    now_ts = time.time()
    cur.execute("UPDATE active_sessions SET last_heartbeat = ? WHERE session_token = ?", (now_ts, session_token))
    ok = cur.rowcount > 0
    conn.commit()
    conn.close()
    return ok

def terminate_session(session_token: Optional[str] = None, user_id: Optional[str] = None) -> bool:
    conn = get_connection()
    cur = conn.cursor()
    if session_token:
        cur.execute("DELETE FROM active_sessions WHERE session_token = ?", (session_token,))
    elif user_id:
        cur.execute("DELETE FROM active_sessions WHERE user_id = ?", (user_id,))
    else:
        conn.close()
        return False
    ok = cur.rowcount > 0
    conn.commit()
    conn.close()
    return ok

def get_active_sessions_dict() -> Dict[str, Dict[str, Any]]:
    clean_expired_sessions()
    conn = get_connection()
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()
    cur.execute("SELECT user_id, device_info, ip_address, login_time, last_heartbeat FROM active_sessions")
    rows = cur.fetchall()
    conn.close()
    return {
        r["user_id"]: {
            "device_info": r["device_info"],
            "ip_address": r["ip_address"],
            "login_time": r["login_time"],
            "last_heartbeat": r["last_heartbeat"]
        }
        for r in rows
    }
