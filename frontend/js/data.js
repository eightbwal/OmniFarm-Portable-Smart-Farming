// ==================== DATA AWAL 12 PARAMETER ====================
const DEFAULT_HYDRO = [
  {
    id: 'tds',
    name: 'TDS',
    unit: 'ppm',
    decimals: 0,
    value: 1040,
    min: 800,
    max: 1200,
    defaultMin: 800,
    defaultMax: 1200,
    step: 10,
    icon: 'droplet',
    history: [960, 975, 990, 985, 1005, 1015, 1010, 1025, 1030, 1035, 1048, 1040]
  },
  {
    id: 'ph_hydro',
    name: 'pH Air',
    unit: 'pH',
    decimals: 2,
    value: 6.15,
    min: 5.5,
    max: 6.5,
    defaultMin: 5.5,
    defaultMax: 6.5,
    step: 0.05,
    icon: 'flask',
    history: [5.95, 6.02, 6.08, 6.10, 6.05, 6.12, 6.18, 6.20, 6.14, 6.11, 6.17, 6.15]
  },
  {
    id: 'temp_water',
    name: 'Suhu Air',
    unit: '°C',
    decimals: 1,
    value: 26.8,
    min: 20.0,
    max: 26.0,
    defaultMin: 20.0,
    defaultMax: 26.0,
    step: 0.2,
    icon: 'thermometer',
    history: [24.2, 24.5, 24.8, 25.0, 25.3, 25.6, 25.8, 26.1, 26.3, 26.5, 26.7, 26.8]
  },
  {
    id: 'flow_rate',
    name: 'Debit Air',
    unit: 'L/mnt',
    decimals: 2,
    value: 3.4,
    min: 2.0,
    max: 4.5,
    defaultMin: 2.0,
    defaultMax: 4.5,
    step: 0.1,
    icon: 'activity',
    history: [3.2, 3.3, 3.4, 3.3, 3.5, 3.4, 3.4, 3.5, 3.3, 3.4, 3.5, 3.4]
  }
];

const DEFAULT_SOIL = [
  {
    id: 'soil_n',
    name: 'Nitrogen (N)',
    unit: 'mg/kg',
    decimals: 0,
    value: 92,
    min: 100,
    max: 200,
    defaultMin: 100,
    defaultMax: 200,
    step: 5,
    icon: 'leaf',
    history: [115, 112, 110, 108, 105, 103, 101, 99, 97, 95, 94, 92]
  },
  {
    id: 'soil_p',
    name: 'Fosfor (P)',
    unit: 'mg/kg',
    decimals: 0,
    value: 64,
    min: 40,
    max: 80,
    defaultMin: 40,
    defaultMax: 80,
    step: 2,
    icon: 'leaf',
    history: [58, 60, 59, 61, 62, 63, 62, 64, 65, 63, 65, 64]
  },
  {
    id: 'soil_k',
    name: 'Kalium (K)',
    unit: 'mg/kg',
    decimals: 0,
    value: 176,
    min: 120,
    max: 220,
    defaultMin: 120,
    defaultMax: 220,
    step: 5,
    icon: 'leaf',
    history: [165, 168, 170, 169, 172, 174, 173, 175, 178, 175, 177, 176]
  },
  {
    id: 'soil_ph',
    name: 'pH Tanah',
    unit: 'pH',
    decimals: 2,
    value: 6.45,
    min: 5.8,
    max: 7.0,
    defaultMin: 5.8,
    defaultMax: 7.0,
    step: 0.05,
    icon: 'flask',
    history: [6.30, 6.32, 6.35, 6.38, 6.40, 6.42, 6.41, 6.44, 6.46, 6.43, 6.44, 6.45]
  },
  {
    id: 'moist_pot1',
    name: 'Kelembapan Pot 1',
    unit: '%',
    decimals: 0,
    value: 68,
    min: 55,
    max: 80,
    defaultMin: 55,
    defaultMax: 80,
    step: 1,
    icon: 'droplet',
    history: [72, 71, 70, 69, 68, 70, 69, 68, 67, 69, 68, 68]
  },
  {
    id: 'moist_pot2',
    name: 'Kelembapan Pot 2',
    unit: '%',
    decimals: 0,
    value: 63,
    min: 55,
    max: 80,
    defaultMin: 55,
    defaultMax: 80,
    step: 1,
    icon: 'droplet',
    history: [67, 66, 65, 64, 64, 63, 65, 64, 63, 62, 64, 63]
  },
  {
    id: 'moist_pot3',
    name: 'Kelembapan Pot 3',
    unit: '%',
    decimals: 0,
    value: 49,
    min: 55,
    max: 80,
    defaultMin: 55,
    defaultMax: 80,
    step: 1,
    icon: 'droplet',
    history: [58, 57, 56, 55, 54, 53, 52, 51, 51, 50, 50, 49]
  },
  {
    id: 'room_temp',
    name: 'Suhu Ruang',
    unit: '°C',
    decimals: 1,
    value: 27.6,
    min: 22.0,
    max: 30.0,
    defaultMin: 22.0,
    defaultMax: 30.0,
    step: 0.2,
    icon: 'thermometer',
    history: [26.2, 26.5, 26.8, 27.0, 27.2, 27.4, 27.5, 27.7, 27.8, 27.5, 27.7, 27.6]
  }
];

// Daftar Akun Pengguna Bawaan
let usersList = [
  {
    id: 'u-admin',
    name: 'Administrator Lab',
    username: 'admin',
    email: 'admin@omnifarm.id',
    division: 'Laboratorium Cogno-Technology & AI',
    role: 'admin'
  },
  {
    id: 'u-operator',
    name: 'Operator Lapangan',
    username: 'operator',
    email: 'operator@omnifarm.id',
    division: 'Teknisi Monitoring Hidroponik & Tanah',
    role: 'operator'
  }
];

// State Aplikasi
let currentUser = null;
let latestActiveSessions = {};
let hydroParams = JSON.parse(JSON.stringify(DEFAULT_HYDRO));
let soilParams = JSON.parse(JSON.stringify(DEFAULT_SOIL));
let timeLabels = [];
let logRecords = [];
let selectedHydroId = 'tds';
let selectedSoilId = 'soil_n';
let currentMenu = 'hidroponik';
let logFilter = 'all';
let isSidebarCollapsed = false;
let isExportMenuExpanded = false;
let exportFormat = 'excel';
let selectedExportDates = new Set();
let exportCalYear = new Date().getFullYear();
let exportCalMonth = new Date().getMonth();
let updateIntervalMinutes = 5;
let updateIntervalSeconds = 300;
let sensorCycleTimerId = null;
let realtimeTickTimerId = null;

const UPDATE_INTERVAL_OPTIONS = [
  { seconds: 5, minutes: 5 / 60, label: '5 Detik', shortLabel: '5d' },
  { seconds: 60, minutes: 1, label: '1 Menit', shortLabel: '1m' },
  { seconds: 300, minutes: 5, label: '5 Menit', shortLabel: '5m' },
  { seconds: 600, minutes: 10, label: '10 Menit', shortLabel: '10m' },
  { seconds: 900, minutes: 15, label: '15 Menit', shortLabel: '15m' },
  { seconds: 1200, minutes: 20, label: '20 Menit', shortLabel: '20m' },
  { seconds: 1800, minutes: 30, label: '30 Menit', shortLabel: '30m' },
  { seconds: 2700, minutes: 45, label: '45 Menit', shortLabel: '45m' },
  { seconds: 3600, minutes: 60, label: '1 Jam', shortLabel: '1j' }
];

const MONTH_NAMES_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

// ==================== HELPER FORMAT TANGGAL, WAKTU, & IKON ====================
function formatClock(dateObj) {
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const mm = String(dateObj.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatDateParts(dateObj) {
  const yyyy = dateObj.getFullYear();
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const iso = `${yyyy}-${mm}-${dd}`;
  const display = `${dd} ${MONTH_NAMES_ID[dateObj.getMonth()].slice(0, 3)} ${yyyy}`;
  return { iso, display };
}

function getParamStatus(param) {
  if (param.value < param.min) {
    return { isWarn: true, label: 'Rendah (Min)', badgeText: 'Peringatan' };
  }
  if (param.value > param.max) {
    return { isWarn: true, label: 'Tinggi (Max)', badgeText: 'Peringatan' };
  }
  return { isWarn: false, label: 'Normal', badgeText: 'Normal' };
}

function getIconSvg(type, cls = 'w-4 h-4') {
  if (type === 'droplet') {
    return `<svg class="${cls}" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>`;
  }
  if (type === 'flask') {
    return `<svg class="${cls}" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 3h6m-5 0v5.172a2 2 0 0 1-.586 1.414l-4.828 4.828A2 2 0 0 0 4 15.828V18a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-2.172a2 2 0 0 0-.586-1.414l-4.828-4.828A2 2 0 0 1 14 8.172V3"/></svg>`;
  }
  if (type === 'thermometer') {
    return `<svg class="${cls}" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/></svg>`;
  }
  if (type === 'activity') {
    return `<svg class="${cls}" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`;
  }
  return `<svg class="${cls}" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M7 20h10M10 20c5.5-2.5.8-6.4 3-10M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"/></svg>`;
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  const isErr = type === 'error';
  el.className = `pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-xs font-bold transition-all duration-200 ${
    isErr
      ? 'bg-[#fee2e2] border-red-200 text-[#dc2626]'
      : 'bg-slate-900 border-slate-800 text-white'
  }`;
  el.innerHTML = `
    <span class="w-2 h-2 rounded-full ${isErr ? 'bg-[#dc2626]' : 'bg-[#4ade80]'} shrink-0"></span>
    <span>${message}</span>
  `;
  container.appendChild(el);
  setTimeout(() => {
    el.classList.add('opacity-0', 'translate-y-1');
    setTimeout(() => el.remove(), 220);
  }, 3000);
}

// ==================== INISIALISASI WAKTU TANPA DATA DUMMY ====================
function initTimeAndLogs() {
  const now = new Date();
  timeLabels = [];
  for (let i = 11; i >= 0; i--) {
    const t = new Date(now.getTime() - i * updateIntervalMinutes * 60000);
    timeLabels.push(formatClock(t));
  }
  // Kosongkan logRecords sementara; akan diisi 100% dari SQLite backend
  logRecords = [];
}
