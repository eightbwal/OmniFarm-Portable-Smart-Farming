import asyncio
import base64
import functools
import json
import os
import re
import sys
import time
from typing import Optional, Dict, Any, List
from fastapi import FastAPI, Query, Body, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BASE_DIR)
FRONTEND_DIR = os.path.abspath(os.path.join(BASE_DIR, "..", "frontend"))

from database import (
    init_db, query_history, query_history_dates, query_history_count,
    get_central_state, save_central_users, save_central_setting,
    get_user_by_credentials, get_active_session_for_user,
    create_or_renew_session, verify_session,
    heartbeat_session, terminate_session, get_active_sessions_dict,
    query_pump_logs
)
from plc_reader import latest_plc_data, poll_plc_loop, get_plc_status, get_sensor_port_health
from plc_manual_control import (
    read_manual_control_state,
    set_actuator_state,
    set_control_mode,
    sync_actuator_control_mode_from_db,
    read_plc_setpoints,
    write_plc_setpoints,
    sync_grow_light_schedule_step,
    PlcManualControlError,
    _close_shared_socket,
)
import tunnel
from notifier import record_event, enqueue_notification

app = FastAPI(title="OmniFarm Modular Server")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=500)

@app.middleware("http")
async def add_cache_headers(request, call_next):
    response = await call_next(request)
    path = request.url.path
    if path.startswith("/js/") or path == "/":
        # Gunakan no-cache (bukan no-store) agar browser tetap mengecek versi terbaru
        # via ETag/Last-Modified dan mendapat 304 cepat tanpa mengunduh ulang penuh.
        response.headers["Cache-Control"] = "no-cache, must-revalidate"
    elif path in ("/logo.png", "/logo-omnifarm.png", "/logo-ctai.png", "/login-intro.mp4", "/login-outro.mp4"):
        response.headers["Cache-Control"] = "public, max-age=86400"
    return response

@app.exception_handler(404)
async def custom_404_handler(request: Request, exc):
    return JSONResponse(
        status_code=404,
        content={"status": "error", "code": "NOT_FOUND", "detail": "Layanan atau alamat yang dituju tidak ditemukan."}
    )

async def grow_light_schedule_loop():
    await asyncio.sleep(5)
    while True:
        try:
            await asyncio.get_event_loop().run_in_executor(None, sync_grow_light_schedule_step)
        except Exception:
            pass
        await asyncio.sleep(2)


@app.on_event("startup")
async def startup_event():
    init_db()
    asyncio.ensure_future(asyncio.get_event_loop().run_in_executor(None, sync_actuator_control_mode_from_db))
    asyncio.ensure_future(poll_plc_loop())
    asyncio.ensure_future(grow_light_schedule_loop())
    tunnel.start_tunnel(port=8000)

    from config import SIMULATION_MODE, PLC_IP, PLC_PORT
    mode_txt = "Simulasi" if SIMULATION_MODE else f"PLC Asli ({PLC_IP}:{PLC_PORT})"
    record_event(
        category="SERVER",
        event_type="STARTUP",
        status="RECOVER",
        title="Server OmniFarm Aktif",
        details=f"Backend FastAPI & Web Dashboard siap (Port 8000).\nPID: {os.getpid()} | Mode: {mode_txt}\nDomain: https://omnifarm.site",
        notify=True
    )

@app.on_event("shutdown")
async def shutdown_event():
    _close_shared_socket()
    tunnel.stop_tunnel()
    record_event(
        category="SERVER",
        event_type="SHUTDOWN",
        status="INFO",
        title="Server OmniFarm Berhenti / Restart",
        details=f"Backend FastAPI dihentikan secara terencana (PID: {os.getpid()}).",
        notify=True
    )

@app.get("/health")
def health_check():
    return {"status": "ok", "service": "omnifarm"}

@app.get("/api/tunnel-url")
def api_get_tunnel_url():
    url = tunnel.get_tunnel_url()
    return {"status": "ok", "url": url}

@app.get("/api/sensors")
def get_live_sensors():
    return JSONResponse(
        content=latest_plc_data,
        headers={"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"},
    )

@app.get("/api/plc-status")
def api_get_plc_status():
    return get_plc_status()

@app.get("/api/sensor-health")
def api_get_sensor_health():
    return JSONResponse(
        content=get_sensor_port_health(),
        headers={"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"},
    )

@app.get("/api/state")
def api_get_state():
    return get_central_state()

# ==================== ENDPOINT AUTENTIKASI SINGLE-DEVICE CONCURRENCY ====================
@app.post("/api/auth/login")
def api_auth_login(request: Request, payload: Dict[str, Any] = Body(...)):
    username = str(payload.get("username", "")).strip()
    password = str(payload.get("password", ""))
    device_info = str(payload.get("device_info", "Browser")).strip()
    session_token = str(payload.get("session_token", "")).strip()

    if not username or not password:
        raise HTTPException(status_code=400, detail="Username dan password wajib diisi.")

    user = get_user_by_credentials(username, password)
    if not user:
        raise HTTPException(status_code=401, detail="Username atau password tidak sesuai.")

    user_id = user["id"]

    # Cek apakah akun ini sedang memiliki sesi login aktif di perangkat lain
    active_session = get_active_session_for_user(user_id)
    if active_session:
        # Jika request datang dari sesi yang sama (token sama), perpanjang sesi
        if session_token and active_session.get("session_token") == session_token:
            heartbeat_session(session_token)
            return {
                "status": "ok",
                "session_token": session_token,
                "user": user,
                "message": "Sesi aktif diperpanjang."
            }
        
        # Cek apakah sesi lama sudah terhenti / tidak mengirim heartbeat melebihi SESSION_TIMEOUT_SEC
        import time as _time
        from config import SESSION_TIMEOUT_SEC
        last_hb = active_session.get("last_heartbeat", 0)
        if _time.time() - last_hb > SESSION_TIMEOUT_SEC:
            # Sesi lama terputus akibat problem koneksi atau browser ditutup. Bersihkan sesi lama dan izinkan login baru!
            terminate_session(user_id=user_id)
        else:
            # Perangkat lain masih aktif mengirim heartbeat dalam 30 detik terakhir
            active_dev = active_session.get("device_info") or "Perangkat lain"
            login_time = active_session.get("login_time") or "sebelumnya"
            client_ip = request.client.host if request.client else "Lokal"

            record_event(
                category="AUTH",
                event_type="LOGIN_CONFLICT",
                status="WARNING",
                title="Peringatan: Konflik Login Ganda Ditolak",
                details=f"Akun *{user['username']}* sedang aktif di *{active_dev}* (masuk sejak {login_time}).\nUpaya login baru dari *{device_info}* (IP: `{client_ip}`) ditolak demi keamanan (Single-Device).",
                notify=True
            )

            return JSONResponse(
                status_code=409,
                content={
                    "status": "error",
                    "code": "ACCOUNT_ALREADY_LOGGED_IN",
                    "detail": {
                        "message": f"Akun '{user['username']}' saat ini sudah login di perangkat lain ({active_dev}, masuk sejak {login_time}). Sistem hanya mengizinkan 1 perangkat dalam satu waktu. Harap tunggu hingga perangkat tersebut logout terlebih dahulu.",
                        "active_device": active_dev,
                        "login_time": login_time
                    }
                }
            )

    # Buat sesi baru untuk perangkat ini
    client_ip = request.client.host if request.client else ""
    token = create_or_renew_session(user_id, device_info, client_ip)

    record_event(
        category="AUTH",
        event_type="LOGIN",
        status="INFO",
        title="Pengguna Masuk (Login)",
        details=f"Akun: *{user['username']}* ({user['name']} - {user['role']})\nPerangkat: {device_info}\nIP: `{client_ip or 'Lokal'}`",
        notify=True
    )

    return {
        "status": "ok",
        "session_token": token,
        "user": user
    }

@app.post("/api/auth/verify-session")
def api_auth_verify(payload: Dict[str, Any] = Body(...)):
    token = str(payload.get("session_token", "")).strip()
    if not token:
        raise HTTPException(status_code=400, detail="Token sesi wajib disertakan.")
    session_user = verify_session(token)
    if not session_user:
        raise HTTPException(status_code=401, detail="Sesi tidak valid atau telah kedaluwarsa.")
    return {
        "status": "ok",
        "user": session_user
    }

@app.post("/api/auth/heartbeat")
def api_auth_heartbeat(payload: Dict[str, Any] = Body(...)):
    token = str(payload.get("session_token", "")).strip()
    if not token or not heartbeat_session(token):
        raise HTTPException(status_code=401, detail="Sesi telah berakhir atau diputus.")
    return {"status": "ok"}

@app.post("/api/auth/logout")
async def api_auth_logout(request: Request):
    token = ""
    try:
        data = await request.json()
        if isinstance(data, dict):
            token = str(data.get("session_token", "")).strip()
    except Exception:
        pass
    if not token:
        try:
            body = (await request.body()).decode("utf-8", errors="ignore")
            if body:
                try:
                    data = json.loads(body)
                    if isinstance(data, dict):
                        token = str(data.get("session_token", "")).strip()
                except Exception:
                    pass
        except Exception:
            pass

    if token:
        loop = asyncio.get_event_loop()
        user_info = await loop.run_in_executor(None, verify_session, token)
        await loop.run_in_executor(None, terminate_session, token)
        u_name = user_info.get("username", "Pengguna") if user_info else "Pengguna"
        await loop.run_in_executor(
            None,
            functools.partial(
                record_event,
                category="AUTH",
                event_type="LOGOUT",
                status="INFO",
                title="Pengguna Keluar (Logout)",
                details=f"Akun: *{u_name}* telah keluar dari web dashboard.",
                notify=True
            )
        )
    return {"status": "ok", "message": "Berhasil logout."}

@app.post("/api/auth/force-logout")
def api_auth_force_logout(payload: Dict[str, Any] = Body(...)):
    admin_token = str(payload.get("admin_token", "")).strip()
    target_user_id = str(payload.get("target_user_id", "")).strip()
    if not admin_token or not target_user_id:
        raise HTTPException(status_code=400, detail="Data tidak lengkap.")

    admin_user = verify_session(admin_token)
    if not admin_user or admin_user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Hanya Administrator yang dapat memutuskan sesi.")

    terminate_session(user_id=target_user_id)
    record_event(
        category="AUTH",
        event_type="FORCE_LOGOUT",
        status="WARNING",
        title="Sesi Pengguna Diputus Admin",
        details=f"Admin *{admin_user['username']}* memutuskan sesi untuk User ID `{target_user_id}`.",
        notify=True
    )
    return {"status": "ok", "message": "Sesi pengguna berhasil diputuskan."}

@app.get("/api/auth/active-sessions")
def api_auth_active_sessions():
    return get_active_sessions_dict()

@app.post("/api/state/users")
def api_save_users(payload: Dict[str, Any] = Body(...)):
    users: List[Dict[str, Any]] = payload.get("users", [])
    if users:
        save_central_users(users)
        record_event(
            category="SETTINGS",
            event_type="USERS_UPDATE",
            status="INFO",
            title="Data Pengguna Diperbarui",
            details=f"Daftar pengguna web diperbarui ({len(users)} akun terkonfigurasi).",
            notify=True
        )
    return {"status": "ok", "users": get_central_state()["users"]}

@app.post("/api/state/settings")
def api_save_settings(payload: Dict[str, Any] = Body(...)):
    changes = []
    if "update_interval_seconds" in payload:
        try:
            raw_sec = int(payload["update_interval_seconds"])
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="Interval waktu tidak valid.")
        new_sec = max(1, min(86400, raw_sec))
        save_central_setting("update_interval_seconds", new_sec)
        save_central_setting("update_interval_minutes", round(new_sec / 60.0, 3))
        _h, _rem = divmod(new_sec, 3600)
        _m, _s = divmod(_rem, 60)
        _parts = []
        if _h > 0:
            _parts.append(f"{_h} jam")
        if _m > 0:
            _parts.append(f"{_m} menit")
        if _s > 0 or not _parts:
            _parts.append(f"{_s} detik")
        changes.append(f"Interval log database: *{' '.join(_parts)}*")
    elif "update_interval_minutes" in payload:
        val = float(payload["update_interval_minutes"])
        new_sec = int(round(val * 60))
        save_central_setting("update_interval_minutes", val)
        save_central_setting("update_interval_seconds", new_sec)
        if new_sec < 60:
            changes.append(f"Interval log database: *{new_sec} detik*")
        else:
            changes.append(f"Interval log database: *{int(val)} menit*")
    if "operational_note" in payload and isinstance(payload["operational_note"], str):
        note_text = payload["operational_note"][:5000]
        save_central_setting("operational_note", note_text)
        save_central_setting("operational_note_updated_at", datetime.now().strftime("%Y-%m-%d %H:%M:%S"))
        changes.append("Catatan operasional lokasi diperbarui")

    if "thresholds" in payload and isinstance(payload["thresholds"], dict):
        current_th = get_central_state().get("thresholds", {})
        current_th.update(payload["thresholds"])
        save_central_setting("thresholds", current_th)
        changes.append(f"Ambang batas *{len(payload['thresholds'])}* parameter sensor diperbarui")

        # Sinkronkan threshold TDS, pH Air, dan Kelembapan Tanah langsung ke PLC
        tds_th = current_th.get("tds") if isinstance(current_th.get("tds"), dict) else None
        ph_th = current_th.get("ph_hydro") if isinstance(current_th.get("ph_hydro"), dict) else None
        soil_th = {
            k: current_th[k]
            for k in ("moist_pot1", "moist_pot2", "moist_pot3")
            if isinstance(current_th.get(k), dict)
        }
        try:
            write_plc_setpoints(
                tds_min=tds_th.get("min") if tds_th else None,
                tds_max=tds_th.get("max") if tds_th else None,
                ph_min=ph_th.get("min") if ph_th else None,
                ph_max=ph_th.get("max") if ph_th else None,
                soil_thresholds=soil_th or None,
            )
        except Exception as exc:
            changes.append(f"Catatan sinkron PLC: {exc}")
    
    if changes:
        record_event(
            category="SETTINGS",
            event_type="SETTINGS_UPDATE",
            status="INFO",
            title="Pengaturan Sistem Diperbarui",
            details="Perubahan:\n• " + "\n• ".join(changes),
            notify=True
        )
    return {"status": "ok", "state": get_central_state()}

@app.get("/api/history")
def get_history_range(
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    start_time: str = Query("00:00"),
    end_time: str = Query("23:59"),
    param_id: Optional[str] = Query(None),
    limit: int = Query(1500)
):
    rows = query_history(start_date, end_date, start_time, end_time, param_id, limit)
    # Serialisasi JSON dilakukan di thread worker (endpoint sinkron FastAPI)
    # agar event loop tetap responsif walau data histori besar.
    payload = json.dumps({"count": len(rows), "records": rows})
    return Response(content=payload, media_type="application/json")

@app.get("/api/history/dates")
def get_history_dates():
    dates = query_history_dates()
    return JSONResponse(content={"dates": dates})

@app.get("/api/history/count")
def get_history_count(
    dates: Optional[str] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    start_time: str = Query("00:00"),
    end_time: str = Query("23:59"),
    param_ids: Optional[str] = Query(None),
):
    date_list = [d.strip() for d in dates.split(",") if d.strip()] if dates else None
    param_list = [p.strip() for p in param_ids.split(",") if p.strip()] if param_ids else None
    if (date_list is not None and len(date_list) == 0) or (param_list is not None and len(param_list) == 0):
        return JSONResponse(content={"count": 0})
    total = query_history_count(
        start_date=start_date,
        end_date=end_date,
        start_time=start_time,
        end_time=end_time,
        dates=date_list,
        param_ids=param_list,
    )
    return JSONResponse(content={"count": total})

@app.get("/api/pump-history")
def get_pump_history(
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    target_param: Optional[str] = Query(None)
):
    records = query_pump_logs(start_date=start_date, end_date=end_date, target_param=target_param)
    payload = json.dumps({"status": "ok", "count": len(records), "records": records})
    return Response(content=payload, media_type="application/json")

# ==================== ENDPOINT KONTROL MANUAL AKTUATOR PLC REAL-TIME ====================
@app.get("/api/manual-control/status")
def api_manual_control_status(refresh: bool = Query(False)):
    snapshot = read_manual_control_state(sensor_data=dict(latest_plc_data), force_refresh=refresh)
    return JSONResponse(
        content=snapshot,
        headers={"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"},
    )

@app.post("/api/manual-control/actuator")
def api_manual_control_actuator(request: Request, payload: Dict[str, Any] = Body(...)):
    token = str(payload.get("session_token", "")).strip()
    actuator_id = str(payload.get("actuator_id", "")).strip()
    target_state = payload.get("state")

    session_user = verify_session(token) if token else None
    if not session_user:
        raise HTTPException(status_code=401, detail="Sesi tidak valid. Silakan login kembali untuk mengontrol PLC.")

    if not actuator_id or not isinstance(target_state, bool):
        raise HTTPException(status_code=400, detail="Parameter 'actuator_id' dan 'state' (boolean) wajib diisi.")

    try:
        result = set_actuator_state(
            actuator_id=actuator_id,
            target_on=target_state,
            sensor_data=dict(latest_plc_data),
        )
    except PlcManualControlError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Gagal mengirim perintah ke PLC: %s" % exc)

    action_label = "ON" if target_state else "OFF"
    client_ip = request.client.host if request.client else "Lokal"
    record_event(
        category="PLC_MANUAL",
        event_type="ACTUATOR_%s" % action_label,
        status="INFO",
        title="Kontrol Manual Aktuator (%s)" % action_label,
        details="Pengguna: %s (%s)\nAktuator: %s -> %s\nIP: %s\n%s" % (
            session_user.get("username", "-"),
            session_user.get("role", "-"),
            actuator_id,
            action_label,
            client_ip,
            result.get("message", ""),
        ),
        notify=False,
    )
    return JSONResponse(
        content=result,
        headers={"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"},
    )

@app.post("/api/manual-control/mode")
def api_manual_control_mode(request: Request, payload: Dict[str, Any] = Body(...)):
    token = str(payload.get("session_token", "")).strip()
    mode_id = str(payload.get("mode_id", "")).strip()
    target_state = bool(payload.get("state", False))

    session_user = verify_session(token) if token else None
    if not session_user:
        raise HTTPException(status_code=401, detail="Sesi tidak valid. Silakan login kembali untuk mengatur mode PLC.")

    if not mode_id:
        raise HTTPException(status_code=400, detail="Parameter 'mode_id' wajib diisi.")

    try:
        result = set_control_mode(
            mode_id=mode_id,
            target_on=target_state,
            sensor_data=dict(latest_plc_data),
        )
    except PlcManualControlError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Gagal mengatur mode PLC: %s" % exc)

    client_ip = request.client.host if request.client else "Lokal"
    record_event(
        category="PLC_MANUAL",
        event_type="MODE_CHANGE",
        status="INFO",
        title="Pengaturan Mode Kontrol Manual",
        details="Pengguna: %s (%s)\nMode: %s -> %s\nIP: %s\n%s" % (
            session_user.get("username", "-"),
            session_user.get("role", "-"),
            mode_id,
            "ON" if target_state else "OFF",
            client_ip,
            result.get("message", ""),
        ),
        notify=False,
    )
    return JSONResponse(
        content=result,
        headers={"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"},
    )


@app.get("/api/manual-control/setpoints")
def api_get_manual_setpoints():
    data = read_plc_setpoints()
    return JSONResponse(
        content=data,
        headers={"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"},
    )


@app.post("/api/manual-control/setpoints")
def api_save_manual_setpoints(request: Request, payload: Dict[str, Any] = Body(...)):
    token = str(payload.get("session_token", "")).strip()
    session_user = verify_session(token) if token else None
    if not session_user:
        raise HTTPException(status_code=401, detail="Sesi tidak valid. Silakan login kembali untuk mengubah setpoint PLC.")

    tds_min = payload.get("tds_min")
    tds_max = payload.get("tds_max")
    ph_min = payload.get("ph_min")
    ph_max = payload.get("ph_max")
    flow_target = payload.get("flow_target")
    thresholds_payload = payload.get("thresholds")
    soil_thresholds_payload = payload.get("soil_thresholds")
    light_start_hour = payload.get("light_start_hour")
    light_start_minute = payload.get("light_start_minute")
    light_start_second = payload.get("light_start_second")
    light_end_hour = payload.get("light_end_hour")
    light_end_minute = payload.get("light_end_minute")
    light_end_second = payload.get("light_end_second")

    validated_thresholds: Dict[str, Dict[str, float]] = {}
    if isinstance(thresholds_payload, dict):
        for param_id, bounds in thresholds_payload.items():
            if not isinstance(bounds, dict):
                continue
            if "min" not in bounds or "max" not in bounds:
                continue
            try:
                b_min = float(bounds["min"])
                b_max = float(bounds["max"])
            except (TypeError, ValueError):
                raise HTTPException(status_code=400, detail="Nilai setpoint %s tidak valid." % param_id)
            if b_min >= b_max:
                raise HTTPException(status_code=400, detail="Nilai Min pada %s harus lebih kecil dari Max." % param_id)
            validated_thresholds[str(param_id)] = {"min": b_min, "max": b_max}

        if tds_min is None and "tds" in validated_thresholds:
            tds_min = validated_thresholds["tds"]["min"]
            tds_max = validated_thresholds["tds"]["max"]
        if ph_min is None and "ph_hydro" in validated_thresholds:
            ph_min = validated_thresholds["ph_hydro"]["min"]
            ph_max = validated_thresholds["ph_hydro"]["max"]

    soil_thresholds: Dict[str, Dict[str, float]] = {}
    if isinstance(soil_thresholds_payload, dict):
        for pot_key in ("moist_pot1", "moist_pot2", "moist_pot3"):
            th = soil_thresholds_payload.get(pot_key)
            if isinstance(th, dict) and "min" in th and "max" in th:
                soil_thresholds[pot_key] = {"min": float(th["min"]), "max": float(th["max"])}
    for pot_key in ("moist_pot1", "moist_pot2", "moist_pot3"):
        if pot_key not in soil_thresholds and pot_key in validated_thresholds:
            soil_thresholds[pot_key] = validated_thresholds[pot_key]

    if isinstance(payload.get("light_start_time"), str) and ":" in payload["light_start_time"]:
        parts = payload["light_start_time"].strip().split(":")
        if len(parts) >= 2:
            light_start_hour = int(parts[0])
            light_start_minute = int(parts[1])
            light_start_second = int(parts[2]) if len(parts) >= 3 else 0
    if isinstance(payload.get("light_end_time"), str) and ":" in payload["light_end_time"]:
        parts = payload["light_end_time"].strip().split(":")
        if len(parts) >= 2:
            light_end_hour = int(parts[0])
            light_end_minute = int(parts[1])
            light_end_second = int(parts[2]) if len(parts) >= 3 else 0

    plc_warning: Optional[str] = None
    has_plc_fields = any(
        v is not None
        for v in (tds_min, tds_max, ph_min, ph_max, flow_target, light_start_hour, light_end_hour)
    ) or bool(soil_thresholds)

    if has_plc_fields:
        try:
            write_plc_setpoints(
                tds_min=float(tds_min) if tds_min is not None else None,
                tds_max=float(tds_max) if tds_max is not None else None,
                ph_min=float(ph_min) if ph_min is not None else None,
                ph_max=float(ph_max) if ph_max is not None else None,
                flow_target=float(flow_target) if flow_target is not None else None,
                light_start_hour=int(light_start_hour) if light_start_hour is not None else None,
                light_start_minute=int(light_start_minute) if light_start_minute is not None else None,
                light_start_second=int(light_start_second) if light_start_second is not None else None,
                light_end_hour=int(light_end_hour) if light_end_hour is not None else None,
                light_end_minute=int(light_end_minute) if light_end_minute is not None else None,
                light_end_second=int(light_end_second) if light_end_second is not None else None,
                soil_thresholds=soil_thresholds or None,
            )
        except PlcManualControlError as exc:
            err_msg = str(exc)
            is_conn_err = any(
                kw in err_msg.lower()
                for kw in ("terhubung", "timeout", "socket", "ditutup", "gagal menulis")
            )
            if validated_thresholds and is_conn_err and light_start_hour is None:
                # Tetap simpan setpoint pemantauan ke SQLite jika PLC sedang offline
                plc_warning = err_msg
            else:
                raise HTTPException(status_code=400, detail=err_msg)
        except Exception as exc:
            raise HTTPException(status_code=500, detail="Gagal menulis setpoint ke PLC: %s" % exc)

    # Sinkronkan seluruh setpoint ke central thresholds agar grafik, riwayat, & bot ikut ter-update
    current_th = get_central_state().get("thresholds", {})
    if validated_thresholds:
        current_th.update(validated_thresholds)
    if tds_min is not None and tds_max is not None:
        current_th["tds"] = {"min": float(tds_min), "max": float(tds_max)}
    if ph_min is not None and ph_max is not None:
        current_th["ph_hydro"] = {"min": float(ph_min), "max": float(ph_max)}
    for pot_key, bounds in soil_thresholds.items():
        current_th[pot_key] = bounds
    save_central_setting("thresholds", current_th)
    if flow_target is not None:
        save_central_setting("flow_target", float(flow_target))

    client_ip = request.client.host if request.client else "Lokal"
    record_event(
        category="PLC_MANUAL",
        event_type="SETPOINTS_UPDATE",
        status="INFO",
        title="Setpoint Sistem Diperbarui",
        details="Pengguna: %s (%s) IP: %s\nTDS: %s-%s ppm | pH: %s-%s | Target Debit: %s L/mnt" % (
            session_user.get("username", "-"),
            session_user.get("role", "-"),
            client_ip,
            tds_min, tds_max, ph_min, ph_max, flow_target,
        ),
        notify=False,
    )
    latest = read_plc_setpoints()
    return JSONResponse(
        content={
            "ok": True,
            "plc_synced": plc_warning is None,
            "plc_warning": plc_warning,
            "setpoints": latest,
            "state": get_central_state(),
        },
        headers={"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"},
    )

PROFILE_PHOTOS_DIR = os.path.abspath(os.path.join(BASE_DIR, "..", "profile_photos"))
os.makedirs(PROFILE_PHOTOS_DIR, exist_ok=True)


def _safe_photo_user_id(user_id: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_-]", "", str(user_id or ""))


def _find_profile_photo_path(user_id: str) -> Optional[str]:
    safe_id = _safe_photo_user_id(user_id)
    if not safe_id:
        return None
    for ext in ("png", "jpg", "jpeg", "webp"):
        candidate = os.path.join(PROFILE_PHOTOS_DIR, f"{safe_id}.{ext}")
        if os.path.isfile(candidate):
            return candidate
    return None


@app.post("/api/profile/photo")
def api_upload_profile_photo(payload: Dict[str, Any] = Body(...)):
    token = str(payload.get("session_token", "")).strip()
    session_user = verify_session(token) if token else None
    if not session_user:
        raise HTTPException(status_code=401, detail="Sesi tidak valid. Silakan login kembali.")

    data_url = str(payload.get("image_data_url", "")).strip()
    m = re.match(r"^data:image/(png|jpeg|jpg|webp);base64,(.+)$", data_url, re.IGNORECASE | re.DOTALL)
    if not m:
        raise HTTPException(status_code=400, detail="Format gambar tidak valid (gunakan PNG, JPG, atau WEBP).")

    ext = m.group(1).lower()
    if ext == "jpeg":
        ext = "jpg"
    try:
        raw_bytes = base64.b64decode(m.group(2), validate=True)
    except Exception:
        raise HTTPException(status_code=400, detail="Data gambar rusak.")
    if len(raw_bytes) > 3 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Ukuran foto maksimal 3 MB.")

    safe_id = _safe_photo_user_id(session_user["id"])
    if not safe_id:
        raise HTTPException(status_code=400, detail="ID akun tidak valid.")

    for old_ext in ("png", "jpg", "jpeg", "webp"):
        old_path = os.path.join(PROFILE_PHOTOS_DIR, f"{safe_id}.{old_ext}")
        if os.path.isfile(old_path):
            try:
                os.remove(old_path)
            except Exception:
                pass

    target_path = os.path.join(PROFILE_PHOTOS_DIR, f"{safe_id}.{ext}")
    with open(target_path, "wb") as f:
        f.write(raw_bytes)

    photo_v = int(time.time())
    save_central_setting("profile_photo_v", photo_v)
    return {
        "status": "ok",
        "photo_url": f"/api/profile/photo/{safe_id}?v={photo_v}",
    }


@app.delete("/api/profile/photo")
def api_delete_profile_photo(payload: Dict[str, Any] = Body(...)):
    token = str(payload.get("session_token", "")).strip()
    session_user = verify_session(token) if token else None
    if not session_user:
        raise HTTPException(status_code=401, detail="Sesi tidak valid.")

    safe_id = _safe_photo_user_id(session_user["id"])
    for ext in ("png", "jpg", "jpeg", "webp"):
        p = os.path.join(PROFILE_PHOTOS_DIR, f"{safe_id}.{ext}")
        if os.path.isfile(p):
            try:
                os.remove(p)
            except Exception:
                pass
    save_central_setting("profile_photo_v", int(time.time()))
    return {"status": "ok"}


@app.get("/api/profile/photo/{user_id}")
def api_get_profile_photo(user_id: str):
    path = _find_profile_photo_path(user_id)
    if not path:
        raise HTTPException(status_code=404, detail="Foto profil belum diatur.")
    return FileResponse(path, headers={"Cache-Control": "no-store, no-cache, must-revalidate"})


app.mount("/js", StaticFiles(directory=os.path.join(FRONTEND_DIR, "js")), name="js")

@app.get("/logo.png")
def serve_logo():
    return FileResponse(os.path.join(FRONTEND_DIR, "logo.png"))

@app.get("/logo-omnifarm.png")
def serve_full_logo():
    return FileResponse(os.path.join(FRONTEND_DIR, "logo-omnifarm.png"))

@app.get("/logo-ctai.png")
def serve_ctai_logo():
    return FileResponse(os.path.join(FRONTEND_DIR, "logo-ctai.png"))

def _serve_video_with_range(request: Request, file_path: str):
    """Serve MP4 video with HTTP Range (206 Partial Content) support for iOS Safari & mobile browsers."""
    if not os.path.isfile(file_path):
        raise HTTPException(status_code=404, detail="Video tidak ditemukan.")
    file_size = os.path.getsize(file_path)
    range_header = request.headers.get("range")
    base_headers = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "public, max-age=86400",
    }

    if range_header:
        try:
            range_val = range_header.strip().lower().replace("bytes=", "")
            parts = range_val.split("-")
            start = int(parts[0]) if parts[0] else 0
            end = int(parts[1]) if len(parts) > 1 and parts[1] else file_size - 1
            start = max(0, min(start, file_size - 1))
            end = max(start, min(end, file_size - 1))
        except Exception:
            start, end = 0, file_size - 1
        chunk_len = end - start + 1
        headers = {
            **base_headers,
            "Content-Range": f"bytes {start}-{end}/{file_size}",
            "Content-Length": str(chunk_len),
        }
        if request.method == "HEAD":
            return Response(status_code=206, headers=headers, media_type="video/mp4")
        with open(file_path, "rb") as f:
            f.seek(start)
            data = f.read(chunk_len)
        return Response(content=data, status_code=206, headers=headers, media_type="video/mp4")

    headers = {**base_headers, "Content-Length": str(file_size)}
    if request.method == "HEAD":
        return Response(status_code=200, headers=headers, media_type="video/mp4")
    return FileResponse(file_path, media_type="video/mp4", headers=headers)

@app.api_route("/login-intro.mp4", methods=["GET", "HEAD"])
def serve_login_intro(request: Request):
    return _serve_video_with_range(request, os.path.join(FRONTEND_DIR, "login-intro.mp4"))

@app.api_route("/login-outro.mp4", methods=["GET", "HEAD"])
def serve_login_outro(request: Request):
    return _serve_video_with_range(request, os.path.join(FRONTEND_DIR, "login-outro.mp4"))

@app.api_route("/login-intro-mobile.mp4", methods=["GET", "HEAD"])
def serve_login_intro_mobile(request: Request):
    return _serve_video_with_range(request, os.path.join(FRONTEND_DIR, "js", "assets", "login-intro-mobile.mp4"))

@app.api_route("/login-outro-mobile.mp4", methods=["GET", "HEAD"])
def serve_login_outro_mobile(request: Request):
    return _serve_video_with_range(request, os.path.join(FRONTEND_DIR, "js", "assets", "login-outro-mobile.mp4"))

@app.get("/login-intro-mobile.webp")
def serve_login_intro_webp():
    return FileResponse(os.path.join(FRONTEND_DIR, "js", "assets", "login-intro-mobile.webp"), media_type="image/webp", headers={"Cache-Control": "public, max-age=86400"})

@app.get("/login-outro-mobile.webp")
def serve_login_outro_webp():
    return FileResponse(os.path.join(FRONTEND_DIR, "js", "assets", "login-outro-mobile.webp"), media_type="image/webp", headers={"Cache-Control": "public, max-age=86400"})

@app.get("/")
def serve_frontend():
    return FileResponse(os.path.join(FRONTEND_DIR, "index.html"), headers={"Cache-Control": "no-cache, must-revalidate"})

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
