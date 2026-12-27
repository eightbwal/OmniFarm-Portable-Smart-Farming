import os

SIMULATION_MODE = os.getenv("OMNIFARM_SIMULATION_MODE", "false").strip().lower() in {"1", "true", "yes", "on"}  # True = Simulasi | False = PLC FX3U Asli
PLC_IP = os.getenv("OMNIFARM_PLC_IP", "192.168.1.10").strip()  # IP Modul Ethernet PLC FX3U
PLC_PORT = int(os.getenv("OMNIFARM_PLC_PORT", "502"))
PLC_UNIT_ID = int(os.getenv("OMNIFARM_PLC_UNIT_ID", "1"))
LIVE_POLL_SEC = 0.2          # Baca PLC 5x/detik agar puncak debit sebelum reset tidak terlewat
DB_SAVE_INTERVAL_SEC = 300   # Interval simpan ke database (300 detik = 5 menit)
SESSION_TIMEOUT_SEC = 1800      # Batas waktu inaktivitas sesi device: 30 menit (1800 detik)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_FILE = os.path.abspath(os.path.join(BASE_DIR, "..", "omnifarm_logs.db"))

# Kalibrasi Sensor Tanah ADC 0-1023 Terbalik (Nilai tinggi = kering)
USE_INVERSE_SOIL_ADC = True
ADC_DRY = 700.0
ADC_WET = 350.0

REGISTER_MAP = {
    # --- 4 Parameter Hidroponik ---
    "tds":        {"d_reg": 960, "scale": 1.0,  "signed": False, "sim_base": 1040.0},
    "ph_hydro":   {"d_reg": 840, "scale": 0.01, "signed": False, "sim_base": 6.15},
    "temp_water": {"d_reg": 1040, "scale": 0.1,  "signed": True,  "sim_base": 25.4},
    # FLOAT32 CDAB memakai D1115 dan D1116.
    "flow_rate":  {"d_reg": 1115, "scale": 1.0,  "signed": False, "sim_base": 3.4},

    # --- 8 Parameter Media Tanah ---
    "soil_n":     {"d_reg": 200, "scale": 1.0,  "signed": False, "sim_base": 145.0},
    "soil_p":     {"d_reg": 202, "scale": 1.0,  "signed": False, "sim_base": 64.0},
    "soil_k":     {"d_reg": 204, "scale": 1.0,  "signed": False, "sim_base": 176.0},
    "soil_ph":    {"d_reg": 340, "scale": 0.01, "signed": False, "sim_base": 6.45},
    "moist_pot1": {"d_reg": 540, "scale": 1.0,  "signed": False, "sim_base": 68.0},
    "moist_pot2": {"d_reg": 640, "scale": 1.0,  "signed": False, "sim_base": 63.0},
    "moist_pot3": {"d_reg": 740, "scale": 1.0,  "signed": False, "sim_base": 59.0},
    "room_temp":  {"d_reg": 440, "scale": 0.1,  "signed": True,  "sim_base": 27.6},
}

# --- Pemetaan Register PLC Coils untuk Output Pompa & Valve ---
# Hydroponik: Y000 (AB Mix), Y002 (pH Up), Y003 (pH Down), Y004 (Pengenceran TDS)
# Media Tanah: Valve 1 (Y005), Valve 2 (Y006), Valve 3 (Y007), Pompa (Y010)
PUMP_REGISTER_MAP = {
    "Y000": {
        "id": "ab_mix",
        "name": "Pompa AB Mix",
        "register": "Y000",
        "coil_addr": 0,
        "target_param": "tds"
    },
    "Y002": {
        "id": "ph_up",
        "name": "Pompa pH Up",
        "register": "Y002",
        "coil_addr": 2,
        "target_param": "ph_hydro"
    },
    "Y003": {
        "id": "ph_down",
        "name": "Pompa pH Down",
        "register": "Y003",
        "coil_addr": 3,
        "target_param": "ph_hydro"
    },
    "Y004": {
        "id": "pengenceran",
        "name": "Pompa Pengenceran",
        "register": "Y004",
        "coil_addr": 4,
        "target_param": "tds"
    },
    "Y005": {
        "id": "valve_pot1",
        "name": "Penyiraman Pot 1 (Valve 1 & Pompa)",
        "register": "Y010",
        "valve_register": "Y005",
        "coil_addr": 5,
        "target_param": "moist_pot1"
    },
    "Y006": {
        "id": "valve_pot2",
        "name": "Penyiraman Pot 2 (Valve 2 & Pompa)",
        "register": "Y010",
        "valve_register": "Y006",
        "coil_addr": 6,
        "target_param": "moist_pot2"
    },
    "Y007": {
        "id": "valve_pot3",
        "name": "Penyiraman Pot 3 (Valve 3 & Pompa)",
        "register": "Y010",
        "valve_register": "Y007",
        "coil_addr": 7,
        "target_param": "moist_pot3"
    }
}

