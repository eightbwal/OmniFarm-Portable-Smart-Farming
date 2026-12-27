import os
import sys
import time
import base64
import sqlite3
import subprocess
from datetime import datetime
from typing import Optional

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_FILE = os.path.abspath(os.path.join(BASE_DIR, "..", "omnifarm_logs.db"))
QUEUE_DIR = "/var/lib/omnifarm-notify/queue"
NOTIFY_SCRIPT = "/usr/local/bin/omnifarm-notify.sh"

_events_table_ready = False

def get_db():
    conn = sqlite3.connect(DB_FILE, timeout=30.0)
    try:
        conn.execute("PRAGMA busy_timeout = 30000")
    except Exception:
        pass
    conn.row_factory = sqlite3.Row
    return conn

def init_events_table():
    global _events_table_ready
    if _events_table_ready:
        return
    try:
        conn = get_db()
        cur = conn.cursor()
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
        conn.commit()
        conn.close()
        _events_table_ready = True
    except Exception as e:
        print(f"[NOTIFIER ERROR] Failed to init system_events: {e}", file=sys.stderr)

def format_duration(seconds: int) -> str:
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

def enqueue_notification(text: str, target_chat: Optional[str] = None):
    try:
        os.makedirs(QUEUE_DIR, exist_ok=True)
        # Use int(time.time() * 1e9) for Python 3.6 compatibility
        timestamp_nano = int(time.time() * 1000000000)
        filename = f"{timestamp_nano}.msg"
        filepath = os.path.join(QUEUE_DIR, filename)

        if target_chat:
            content = f"CHAT:{target_chat}\n{text}"
        else:
            content = text

        encoded = base64.b64encode(content.encode("utf-8")).decode("ascii")

        temp_path = f"{filepath}.tmp"
        with open(temp_path, "w", encoding="utf-8") as f:
            f.write(encoded)
        os.replace(temp_path, filepath)

        # Non-blocking trigger to attempt immediate drain if online
        if os.path.exists(NOTIFY_SCRIPT):
            subprocess.Popen(
                [NOTIFY_SCRIPT, "--drain"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                close_fds=True
            )
    except Exception as e:
        print(f"[NOTIFIER ERROR] Failed to enqueue message: {e}", file=sys.stderr)

def record_event(
    category: str,
    event_type: str,
    status: str,
    title: str,
    details: str = "",
    duration_sec: int = 0,
    notify: bool = True
):
    init_events_table()
    now = datetime.now()
    now_iso = now.strftime("%Y-%m-%d %H:%M:%S")
    now_txt = now.strftime("%d/%m/%Y %H:%M:%S WIB")

    try:
        conn = get_db()
        cur = conn.cursor()
        cur.execute("""
            INSERT INTO system_events (timestamp_iso, category, event_type, status, title, details, duration_sec)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (now_iso, category.upper(), event_type.upper(), status.upper(), title, details, duration_sec))
        conn.commit()
        conn.close()
    except Exception as e:
        print(f"[NOTIFIER ERROR] Failed to record event: {e}", file=sys.stderr)

    if notify:
        st_upper = status.upper()
        if st_upper == "ALERT":
            icon = "🔴"
        elif st_upper == "RECOVER":
            icon = "🟢"
        elif st_upper in ("WARNING", "WARN"):
            icon = "⚠️"
        else:
            icon = "ℹ️"

        dur_text = f"\n⏱️ *Durasi:* {format_duration(duration_sec)}" if duration_sec > 0 else ""
        det_text = f"\n{details}" if details else ""

        msg = f"{icon} *{title.upper()}*\n📅 *Waktu:* {now_txt}{det_text}{dur_text}"
        enqueue_notification(msg)
