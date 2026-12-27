#!/usr/bin/env python3
"""
OmniFarm System Event Logger & Manager
Logs and queries offline-resilient system events (Jetson on/off, Wi-Fi, Tunnel, PLC)
stored locally in SQLite without relying on external internet.
"""

import sys
import os
import time
import json
import sqlite3
import argparse
import subprocess
from datetime import datetime

DB_FILE = "/home/farming/Dokumen/Web_Data/omnifarm_logs.db"
NOTIFY_BIN = "/usr/local/bin/omnifarm-notify.sh"

def get_db():
    conn = sqlite3.connect(DB_FILE, timeout=10.0)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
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
    except Exception as e:
        print(f"[EVENT ERROR] Init db failed: {e}", file=sys.stderr)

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

def record_event(category, event_type, status, title, details="", duration_sec=0, notify=False):
    init_db()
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
        print(f"[EVENT ERROR] DB insert failed: {e}", file=sys.stderr)

    if notify and os.path.exists(NOTIFY_BIN):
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
        try:
            # Enqueue via NOTIFY_BIN (offline queue)
            subprocess.run([NOTIFY_BIN, msg], timeout=15)
        except Exception:
            pass

def get_recent_events(limit=5):
    init_db()
    conn = get_db()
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

def format_events_text(limit=6):
    events = get_recent_events(limit)
    if not events:
        return "• _Belum ada catatan insiden / riwayat kejadian penting tersimpan._"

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
            if len(det) > 80:
                det = det[:77] + "..."
            lines.append(f"  └ _{det}_")

    return "\n".join(lines)

def main():
    parser = argparse.ArgumentParser(description="OmniFarm Event Logger")
    subparsers = parser.add_subparsers(dest="command")

    rec_p = subparsers.add_parser("record")
    rec_p.add_argument("--cat", required=True, help="Category (JETSON, WIFI, TUNNEL, PLC, SERVER)")
    rec_p.add_argument("--type", required=True, help="Event type (BOOT, SHUTDOWN, DISCONNECT, etc.)")
    rec_p.add_argument("--status", required=True, choices=["ALERT", "RECOVER", "INFO", "WARNING", "WARN"])
    rec_p.add_argument("--title", required=True, help="Title of event")
    rec_p.add_argument("--details", default="", help="Optional event details")
    rec_p.add_argument("--dur", type=int, default=0, help="Duration in seconds")
    rec_p.add_argument("--notify", action="store_true", help="Send telegram notification")

    subparsers.add_parser("list")

    args = parser.parse_args()
    if args.command == "record":
        record_event(args.cat, args.type, args.status, args.title, args.details, args.dur, args.notify)
        print("Event recorded.")
    elif args.command == "list":
        print(format_events_text())
    else:
        parser.print_help()

if __name__ == "__main__":
    main()
