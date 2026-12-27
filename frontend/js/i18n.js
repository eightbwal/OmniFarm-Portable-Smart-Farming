// ==================== SISTEM BAHASA (INDONESIA / ENGLISH) ====================
(function () {
  const STORAGE_KEY = 'omnifarm_lang';

  const ID_TO_EN = {
    // Navigasi & Header
    'Menu Utama': 'Main Menu',
    'Dashboard': 'Dashboard',
    'Hidroponik': 'Hydroponics',
    'Tanah': 'Soil',
    'Riwayat Log': 'History Logs',
    'Riwayat': 'History',
    'Pengaturan': 'Settings',
    'Profil & Akun': 'Profile & Account',
    'Profil Saya': 'My Profile',
    'Manajemen Akun': 'Account Management',
    'Profil Pengguna': 'User Profile',
    'Keluar Akun': 'Sign Out',
    'Waktu Update Data': 'Data Update Interval',
    'Pilih interval pembaruan grafik & log': 'Select chart & log update interval',
    'Atur jam, menit & detik log data': 'Set hours, minutes & seconds for data logs',
    'Jam': 'Hours',
    'Menit': 'Minutes',
    'Detik': 'Seconds',
    'Terapkan': 'Apply',
    'Mode Operator: Hanya Admin yang dapat mengubah interval.': 'Operator Mode: Only Admin can change the interval.',
    'Mode Kontrol Aktuator': 'Actuator Control Mode',
    'Sensor tetap membaca di kedua mode': 'Sensors keep reading in both modes',
    'Sensor tetap membaca di kedua mode.': 'Sensors keep reading in both modes.',
    'Otomatis': 'Automatic',
    'Manual': 'Manual',
    'Aktuator dikendalikan otomatis oleh feedback sensor & jadwal.': 'Actuators are controlled automatically by sensor feedback & schedule.',
    'Sensor tetap membaca, feedback kontrol otomatis ke aktuator dinonaktifkan.': 'Sensors keep reading; automatic control feedback to actuators is disabled.',
    'Mengirim perubahan mode ke kontroler...': 'Sending mode change to controller...',
    'Notifikasi Anomali Parameter': 'Parameter Anomaly Notifications',
    'Pemantauan ambang batas aktif': 'Threshold monitoring active',
    'Lihat Riwayat Log →': 'View History Logs →',
    'SISTEM TIDAK AKTIF': 'SYSTEM INACTIVE',
    'SISTEM AKTIF': 'SYSTEM ACTIVE',
    'SISTEM TERPUTUS': 'SYSTEM DISCONNECTED',
    'EMERGENCY STOP AKTIF': 'EMERGENCY STOP ACTIVE',
    'SISTEM TERPUTUS / EMERGENCY STOP': 'SYSTEM DISCONNECTED / EMERGENCY STOP',
    'Animasi aliran & pompa dihentikan sementara sesuai status sistem.': 'Flow & pump animations paused according to system status.',
    'Pompa utama dan seluruh valve penyiraman dihentikan sementara sesuai status sistem.': 'Main pump and all irrigation valves paused according to system status.',

    // Login & Logout Modal
    'Portal Akses Sistem': 'System Access Portal',
    'Masuk ke Akun Anda': 'Sign In to Your Account',
    'Masukkan username dan password terdaftar untuk melanjutkan ke dashboard pemantauan.': 'Enter your registered username and password to continue to the monitoring dashboard.',
    'Ingat saya': 'Remember me',
    'Ingat sesi di perangkat ini': 'Remember session on this device',
    'Masuk ke Sistem': 'Sign In',
    'Username atau password tidak sesuai. Silakan periksa kembali.': 'Invalid username or password. Please check and try again.',
    'Konfirmasi Keluar Akun': 'Confirm Sign Out',
    'Sesi akun pemantauan OmniFarm': 'OmniFarm monitoring account session',
    'Apakah Anda yakin ingin keluar dari akun? Anda perlu memasukkan username dan password kembali untuk mengakses dashboard pemantauan.': 'Are you sure you want to sign out? You will need to re-enter your username and password to access the monitoring dashboard.',
    'Ya, Keluar': 'Yes, Sign Out',

    // Tab Headers & Dashboard
    'Dashboard Monitoring & Ringkasan Sistem': 'Monitoring Dashboard & System Summary',
    'Monitoring & Digital Twin Hidroponik': 'Hydroponic Monitoring & Digital Twin',
    'Monitoring & Digital Twin Tanah': 'Soil Monitoring & Digital Twin',
    'Monitoring & Kontrol Hidroponik': 'Hydroponic Monitoring & Control',
    'Monitoring & Kontrol Tanah': 'Soil Monitoring & Control',
    '← Kembali ke Ringkasan': '← Back to Summary',
    'Profil Pengguna & Manajemen Akun': 'User Profile & Account Management',
    'Ringkasan': 'Summary',
    'Status Sensor': 'Sensor Status',
    'Buka Hidroponik': 'Open Hydroponics',
    'Buka Tanah': 'Open Soil',
    'Buka Digital Twin →': 'Open Digital Twin →',
    'Ringkasan Sensor Hidroponik': 'Hydroponic Sensor Summary',
    'Ringkasan Sensor Tanah': 'Soil Sensor Summary',
    'Statistik Sistem di Lokasi Ini': 'System Statistics at This Location',
    'Total Sensor Aktif': 'Total Active Sensors',
    'Seluruh sensor Hidroponik dan Tanah yang dipantau secara real-time': 'All Hydroponic and Soil sensors monitored in real-time',
    'Parameter Optimal': 'Optimal Parameters',
    'Parameter yang sedang berada di dalam rentang setpoint ideal': 'Parameters currently within ideal setpoint range',
    'Aktuator Menyala': 'Active Actuators',
    'Jumlah pompa dosis, valve irigasi, pompa utama, dan Grow Light aktif': 'Number of active dosing pumps, irrigation valves, main pump, and Grow Light',
    'Status Grow Light': 'Grow Light Status',
    'Status pencahayaan tanaman aktif untuk Hidroponik dan Tanah': 'Active plant lighting status for Hydroponics and Soil',
    'Pencahayaan tanaman sedang dalam posisi standby': 'Plant lighting is currently on standby',
    'Pencahayaan tanaman menyala (mode manual)': 'Plant lighting is ON (manual mode)',
    'Pencahayaan tanaman menyala (mode otomatis)': 'Plant lighting is ON (auto mode)',
    'Menunggu koneksi sistem untuk membaca status Grow Light': 'Waiting for system connection to read Grow Light status',
    'Total Rekaman Log': 'Total Log Records',
    'Jumlah data historis pemantauan sensor yang tersimpan di sistem': 'Total historical sensor monitoring records stored in the system',
    'Status Parameter & Sistem': 'Parameter & System Status',
    'Memuat ringkasan status...': 'Loading status summary...',
    'Memuat kondisi parameter real-time...': 'Loading real-time parameter status...',
    'Memuat status aktuator...': 'Loading actuator status...',
    'Semua parameter dalam batas optimal': 'All parameters within optimal limits',
    'Semua parameter dalam batas optimal!': 'All parameters within optimal limits!',
    'Hidroponik Normal': 'Hydroponics Normal',
    'Hidroponik Peringatan': 'Hydroponics Warning',
    'Tanah Normal': 'Soil Normal',
    'Tanah Peringatan': 'Soil Warning',
    'Pompa Hidroponik Aktif': 'Active Hydroponic Pumps',
    'Irigasi Tanah Aktif': 'Active Soil Irrigation',
    'Grow Light': 'Grow Light',
    'Level Tangki': 'Tank Level',
    'Prioritas Perhatian & Status Aktuator': 'Priority Attention & Actuator Status',
    'Ringkasan parameter di luar setpoint dan aktuator yang sedang beroperasi.': 'Summary of out-of-setpoint parameters and currently operating actuators.',
    'Lihat Semua Parameter': 'View All Parameters',
    'Aktuator Aktif & Keamanan': 'Active Actuators & Safety',
    'Kontrol Hidroponik': 'Hydroponic Control',
    'Kontrol Tanah': 'Soil Control',
    'Anomali Parameter': 'Parameter Anomalies',
    'Sinkronisasi Terakhir': 'Last Sync',
    'Status Koneksi PLC': 'PLC Connection Status',
    'Status Koneksi Sistem': 'System Connection Status',
    'NYALA': 'ON',
    'MATI': 'OFF',
    'Menyala': 'On',
    'Rendah': 'Low',
    'Menunggu koneksi sistem untuk membaca status aktuator': 'Waiting for system connection to read actuator status',

    // Hidroponik & Tanah
    'Visualisasi Aktual Hidroponik NFT': 'Live Hydroponic NFT Visualization',
    'Visualisasi Aktual Tanah': 'Live Soil Visualization',
    'Klik lampu atau pompa dosing pada gambar': 'Click light or dosing pumps on the diagram',
    'Klik lampu atau valve pada gambar': 'Click light or valves on the diagram',
    'Layar Penuh': 'Fullscreen',
    'Keluar Layar Penuh': 'Exit Fullscreen',
    'Parameter Hidroponik': 'Hydroponic Parameters',
    'Parameter Larutan': 'Solution Parameters',
    'Parameter Tanah': 'Soil Parameters',
    'Klik kartu ke grafik • Tombol Setpoint untuk ubah ambang batas': 'Click card to jump to chart • Setpoint button to edit limits',
    'Setpoint': 'Setpoint',
    'Kontrol Manual Hidroponik': 'Hydroponic Manual Control',
    'Kontrol Manual Tanah': 'Soil Manual Control',
    'Dosing Larutan': 'Solution Dosing',
    'Irigasi & Lampu': 'Irrigation & Light',
    'Semua Grafik Perkembangan Hidroponik': 'All Hydroponic Trend Charts',
    'Semua Grafik Perkembangan Tanah & Lingkungan': 'All Soil & Environment Trend Charts',

    // SVG Digital Twin Labels
    'LAMPU GROW LIGHT': 'GROW LIGHT',
    'UNIT DOSING LARUTAN': 'DOSING UNIT',
    'TANGKI NUTRISI': 'NUTRIENT TANK',
    'LEVEL AIR: NORMAL': 'WATER LEVEL: NORMAL',
    'LEVEL AIR: RENDAH': 'WATER LEVEL: LOW',
    'POMPA NFT': 'NFT PUMP',
    'DEBIT': 'FLOW',
    'Pengencer': 'Dilution',
    'POMPA TANAH': 'SOIL PUMP',
    'TANGKI AIR': 'WATER TANK',

    // Parameter Names (12 Parameter) & Status
    'TDS': 'TDS',
    'pH Air': 'Water pH',
    'Suhu Air': 'Water Temperature',
    'Debit Air': 'Water Flow Rate',
    'Nitrogen (N)': 'Nitrogen (N)',
    'Fosfor (P)': 'Phosphorus (P)',
    'Kalium (K)': 'Potassium (K)',
    'pH Tanah': 'Soil pH',
    'Kelembapan Pot 1': 'Pot 1 Moisture',
    'Kelembapan Pot 2': 'Pot 2 Moisture',
    'Kelembapan Pot 3': 'Pot 3 Moisture',
    'Suhu Ruang': 'Room Temperature',
    'L/mnt': 'L/min',
    'Peringatan': 'Warning',
    'Rendah (Min)': 'Low (Min)',
    'Tinggi (Max)': 'High (Max)',
    'Optimal': 'Optimal',
    'Normal': 'Normal',

    // Aktuator & Keterangan Kontrol Manual
    'Pompa AB Mix': 'AB Mix Pump',
    'Pompa pH Up': 'pH Up Pump',
    'Pompa pH Down': 'pH Down Pump',
    'Pompa Pengenceran': 'Dilution Pump',
    'Lampu Grow Light': 'Grow Light',
    'Valve Pot 1': 'Pot 1 Valve',
    'Valve Pot 2': 'Pot 2 Valve',
    'Valve Pot 3': 'Pot 3 Valve',
    'Pompa Utama Tanah': 'Soil Main Pump',
    'Nutrisi Larutan': 'Nutrient Solution',
    'Penaik pH': 'pH Increaser',
    'Penurun pH': 'pH Decreaser',
    'Air Tawar': 'Fresh Water',
    'Pencahayaan': 'Lighting',
    'Irigasi Pot 1': 'Pot 1 Irrigation',
    'Irigasi Pot 2': 'Pot 2 Irrigation',
    'Irigasi Pot 3': 'Pot 3 Irrigation',
    'Pompa Irigasi': 'Irrigation Pump',
    'Standby': 'Standby',
    'Terhubung': 'Connected',
    'Terputus': 'Disconnected',
    'Semua aktuator standby': 'All actuators on standby',
    'Keamanan: Normal': 'Safety: Normal',
    'Emergency Stop: AKTIF': 'Emergency Stop: ACTIVE',
    'Tangki Nutrisi: Normal': 'Nutrient Tank: Normal',
    'Tangki Nutrisi: Rendah': 'Nutrient Tank: Low',

    // Riwayat Log & Ekspor Modal
    'Riwayat Pencatatan Data': 'Data Recording History',
    'Rekaman parameter Hidroponik dan Tanah': 'Hydroponic and Soil parameter records',
    'Terbaru di Atas': 'Newest First',
    'Semua': 'All',
    'Ekspor Data': 'Export Data',
    'Ekspor Data Pemantauan': 'Export Monitoring Data',
    'Tentukan format file, tanggal rekaman, serta parameter yang ingin diunduh': 'Select file format, recording date, and parameters to download',
    'Format File': 'File Format',
    '1. Pilih Tanggal': '1. Select Date',
    'Tersedia Data': 'Data Available',
    'Semua Tanggal': 'All Dates',
    '2. Rentang Jam': '2. Time Range',
    'Seharian Penuh (00:00 – 23:59)': 'Full Day (00:00 – 23:59)',
    'Dari Jam': 'From Time',
    'Sampai Jam': 'To Time',
    '3. Pilih Parameter': '3. Select Parameters',
    'Menghitung data terpilih...': 'Counting selected records...',
    'Unduh Excel': 'Download Excel',
    'Tanggal': 'Date',
    'Waktu': 'Time',
    'Media': 'Media',
    'Parameter': 'Parameter',
    'Nilai Terukur': 'Measured Value',
    'Rentang Setpoint': 'Setpoint Range',
    'Status': 'Status',
    'Januari': 'January', 'Februari': 'February', 'Maret': 'March', 'Mei': 'May',
    'Juni': 'June', 'Juli': 'July', 'Agustus': 'August', 'Oktober': 'October', 'Desember': 'December',
    'Min': 'Sun', 'Sen': 'Mon', 'Sel': 'Tue', 'Rab': 'Wed', 'Kam': 'Thu', 'Jum': 'Fri', 'Sab': 'Sat',

    // Profil & Admin
    'Terpasang': 'Connected',
    'Port Lepas': 'Unplugged',
    'Probe Lepas': 'Probe Unplugged',
    'Periksa Port': 'Check Port',
    'Tidak Terbaca': 'Unreadable',
    'Error Sinyal': 'Signal Error',
    'PLC Terputus': 'PLC Offline',
    'Seluruh port sensor Hidroponik dan Tanah terdeteksi terpasang': 'All Hydroponic and Soil sensor ports detected connected',
    'Dashboard Pemantauan': 'Monitoring Dashboard',
    'Ringkasan kondisi Hidroponik, Tanah, aktuator, dan log real-time': 'Summary of Hydroponics, Soil, actuators, and real-time logs',
    'Digital Twin NFT, parameter larutan, kontrol dosing & grafik real-time': 'NFT Digital Twin, nutrient parameters, dosing controls & real-time charts',
    'Digital Twin irigasi 3 pot, sensor NPK & pH, kontrol valve & grafik': '3-pot irrigation Digital Twin, NPK & pH sensors, valve controls & charts',
    'Rekaman parameter Hidroponik dan Tanah dengan ekspor 6 format': 'Hydroponics and Soil parameter records with 6-format export',
    'Kelola informasi akun, foto profil, dan kredensial pengguna': 'Manage account information, profile photo, and user credentials',
    'Manajemen Akun & Role': 'Account & Role Management',
    'Buat akun pengguna baru dan atur hak akses Admin atau Operator': 'Create new user accounts and configure Admin or Operator roles',
    'Nama Lengkap Pengguna': 'Full Name',
    'Email / Kontak': 'Email / Contact',
    'Divisi / Keterangan': 'Division / Notes',
    'Jabatan / Divisi': 'Role / Division',
    'Username Akun': 'Account Username',
    'Kata Sandi Baru': 'New Password',
    '(opsional)': '(optional)',
    'Hak Akses': 'Access Role',
    'Admin (Akses Penuh)': 'Admin (Full Access)',
    'Operator (Monitoring & Log)': 'Operator (Monitoring & Logs)',
    'Simpan Informasi Profil': 'Save Profile Info',
    'Simpan Perubahan Profil': 'Save Profile Changes',
    'Ganti Foto Profil': 'Change Profile Photo',
    'Hapus Foto': 'Remove Photo',
    'Pengaturan hak akses & pembuatan akun baru hanya dapat dilakukan oleh': 'Access permissions & new user creation can only be managed by',
    'Manajemen Akun & Pengaturan Role': 'Account & Role Management',
    'Buat akun pengguna baru atau atur hak akses role (Admin / Operator) untuk seluruh akun terdaftar': 'Create new user accounts or manage roles (Admin / Operator) for all registered accounts',
    'Hak Akses Admin': 'Admin Access',
    'Tambah Akun Pengguna Baru': 'Add New User Account',
    '+ Buat': '+ Create',
    'Nama Pengguna': 'User Name',
    'Status Sesi': 'Session Status',
    'Atur Role': 'Set Role',
    'Aksi': 'Action',
    'Operator Lapangan': 'Field Operator',
    'Teknisi Monitoring Hidroponik & Tanah': 'Hydroponic & Soil Monitoring Technician',

    // Modals (Setpoint, Grow Light, Zoom)
    'Atur Setpoint': 'Configure Setpoint',
    'Otomatis & Web': 'Auto & Web',
    'Web & Grafik': 'Web & Chart',
    'Nilai aktual: --': 'Current value: --',
    'Target Debit Air (L/mnt)': 'Target Flow Rate (L/min)',
    'Nilai target debit aliran otomatis untuk pompa sirkulasi (0.0 – 20.0 L/mnt).': 'Automatic target flow rate for the circulation pump (0.0 – 20.0 L/min).',
    'Minimum': 'Minimum',
    'Maksimum': 'Maximum',
    'Jadwal Lampu Grow Light': 'Grow Light Schedule',
    'Otomatis PLC': 'PLC Auto',
    'Jadwal aktif: --': 'Active schedule: --',
    'Jam Mulai Nyala': 'Start Time',
    'Jam Mati': 'End Time',
    'Pada mode otomatis, PLC akan menyalakan lampu Grow Light di antara jam mulai dan jam mati yang ditentukan setiap hari.': 'In auto mode, the PLC turns the Grow Light on between the configured start and end times daily.',
    'Simpan Jadwal': 'Save Schedule',
    'Grafik Parameter': 'Parameter Chart',
    'Nilai terkini:': 'Latest value:',
    'Tutup': 'Close',
    'Zona Aman': 'Safe Zone',
    'Setpoint Max': 'Max Setpoint',
    'Setpoint Min': 'Min Setpoint',
    'Arahkan kursor / sentuh titik grafik untuk detail • Tekan Esc untuk menutup': 'Hover / tap chart points for details • Press Esc to close',
    'Batal': 'Cancel',
    'Simpan Setpoint': 'Save Setpoint',
    'Simpan': 'Save'
  };

  function translateDynamic(orig) {
    if (Object.prototype.hasOwnProperty.call(ID_TO_EN, orig)) {
      return ID_TO_EN[orig];
    }
    let m;
    if ((m = orig.match(/^(\d+)\/(\d+)\s+Port OK$/))) return `${m[1]}/${m[2]} Ports OK`;
    if ((m = orig.match(/^(\d+)\/(\d+)\s+Terpasang$/))) return `${m[1]}/${m[2]} Connected`;
    if ((m = orig.match(/^Periksa port sensor:\s*(.+)$/))) return `Check sensor port: ${m[1]}`;
    if ((m = orig.match(/^(\d+)\s+Anomali$/))) return `${m[1]} Anomalies`;
    if ((m = orig.match(/^(\d+)\s+Detik$/))) return `${m[1]} ${m[1] === '1' ? 'Second' : 'Seconds'}`;
    if ((m = orig.match(/^(\d+)\s+Menit$/))) return `${m[1]} ${m[1] === '1' ? 'Minute' : 'Minutes'}`;
    if ((m = orig.match(/^(\d+)\s+Jam$/))) return `${m[1]} ${m[1] === '1' ? 'Hour' : 'Hours'}`;
    if ((m = orig.match(/^(\d+)d$/))) return `${m[1]}s`;
    if ((m = orig.match(/^(\d+)j$/))) return `${m[1]}h`;
    if ((m = orig.match(/^Aktif:\s*(.+)$/))) {
      return `Active: ${m[1].replace(/\bjam\b/g, 'h').replace(/\bmenit\b/g, 'm').replace(/\bdetik\b/g, 's')}`;
    }
    if ((m = orig.match(/^(\d+j)?(\d+m)?(\d+d)?$/)) && (m[1] || m[2] || m[3])) {
      return orig.replace(/j/g, 'h').replace(/d/g, 's');
    }
    if ((m = orig.match(/^(\d+)\s+parameter$/))) return `${m[1]} parameters`;
    if ((m = orig.match(/^(\d+)\s+parameter perlu perhatian$/))) return `${m[1]} parameters need attention`;
    if ((m = orig.match(/^Semua\s+(\d+)\s+parameter berada dalam rentang setpoint optimal\.$/))) {
      return `All ${m[1]} parameters are within optimal setpoint range.`;
    }
    if ((m = orig.match(/^Setpoint\s+(.+)$/))) {
      const pName = ID_TO_EN[m[1]] || m[1];
      return `${pName} Setpoint`;
    }
    if ((m = orig.match(/^Nilai aktual:\s*(.+)$/))) {
      return `Current value: ${m[1].replace('L/mnt', 'L/min')}`;
    }
    if ((m = orig.match(/^(Minimum|Maksimum)\s+\((.+)\)$/))) {
      const lbl = m[1] === 'Minimum' ? 'Minimum' : 'Maximum';
      return `${lbl} (${m[2].replace('L/mnt', 'L/min')})`;
    }
    if ((m = orig.match(/^Jadwal aktif:\s*(.+)$/))) return `Active schedule: ${m[1]}`;
    if ((m = orig.match(/^Jadwal\s+(.+)$/))) return `Schedule ${m[1]}`;
    if ((m = orig.match(/^Lembap\s+(.+)$/))) return `Moisture ${m[1]}`;
    if ((m = orig.match(/^Setpoint:\s*(.+)$/))) {
      return `Setpoint: ${m[1].replace(/L\/mnt/g, 'L/min')}`;
    }
    if ((m = orig.match(/^([\d.\-]+)\s+L\/mnt$/))) return `${m[1]} L/min`;
    if (orig.includes('•')) {
      return orig
        .split('•')
        .map((s) => {
          const p = s.trim();
          if (p === 'Aktif Manual') return 'Active (Manual)';
          if (p === 'Aktif Otomatis') return 'Active (Auto)';
          if (p === 'Sistem Terputus') return 'System Disconnected';
          if (p === 'Tertahan') return 'Inhibited';
          return translateDynamic(p);
        })
        .join(' • ');
    }
    return null;
  }

  function detectInitialLang() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'id') return saved;
    } catch (e) {}
    const navLang = (navigator.language || navigator.userLanguage || 'id').toLowerCase();
    return navLang.startsWith('en') ? 'en' : 'id';
  }

  let currentLang = detectInitialLang();

  function updateLangButtonUI() {
    const labelEl = document.getElementById('lang-toggle-label');
    const btnEl = document.getElementById('lang-toggle-btn');
    if (labelEl) {
      labelEl.textContent = currentLang === 'en' ? 'EN' : 'ID';
    }
    if (btnEl) {
      btnEl.title = currentLang === 'en'
        ? 'Language: English (Click to switch to Indonesian)'
        : 'Bahasa: Indonesia (Klik untuk ganti ke English)';
    }
    document.documentElement.lang = currentLang;
  }

  function applyTranslations() {
    updateLangButtonUI();
    const skipTags = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION']);
    const skipIds = new Set(['dt-flow-readout', 'dt-tank-tds', 'dt-tank-ph', 'dt-tank-temp']);

    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.tagName === 'INPUT' && node.placeholder) {
          if (node._i18nPhOrig === undefined) {
            const phMap = {
              'Masukkan username': 'Enter username',
              'Masukkan password': 'Enter password',
              'Nama Lengkap': 'Full Name'
            };
            if (phMap[node.placeholder]) node._i18nPhOrig = node.placeholder;
          }
          if (node._i18nPhOrig) {
            const phMap = {
              'Masukkan username': 'Enter username',
              'Masukkan password': 'Enter password',
              'Nama Lengkap': 'Full Name'
            };
            node.placeholder = currentLang === 'en' ? phMap[node._i18nPhOrig] : node._i18nPhOrig;
          }
        }
        if (skipTags.has(node.tagName) || (node.id && skipIds.has(node.id))) return;
        for (let i = 0; i < node.childNodes.length; i++) {
          walk(node.childNodes[i]);
        }
        return;
      }
      if (node.nodeType === Node.TEXT_NODE) {
        const raw = node.nodeValue;
        const trimmed = raw.trim();
        if (!trimmed) return;

        if (node._i18nOrig === undefined) {
          if (translateDynamic(trimmed) !== null) {
            node._i18nOrig = trimmed;
          } else {
            return;
          }
        }

        const orig = node._i18nOrig;
        const target = currentLang === 'en' ? (translateDynamic(orig) || orig) : orig;
        if (trimmed !== target) {
          node.nodeValue = raw.replace(trimmed, target);
        }
      }
    };

    walk(document.body);
  }

  let translateRaf = null;
  function scheduleTranslation() {
    if (currentLang !== 'en' || translateRaf) return;
    translateRaf = requestAnimationFrame(() => {
      translateRaf = null;
      applyTranslations();
    });
  }

  function setAppLanguage(lang, persist = true) {
    currentLang = lang === 'en' ? 'en' : 'id';
    if (persist) {
      try { localStorage.setItem(STORAGE_KEY, currentLang); } catch (e) {}
    }
    applyTranslations();
    if (typeof showToast === 'function' && persist) {
      showToast(
        currentLang === 'en' ? 'Language switched to English.' : 'Bahasa diubah ke Bahasa Indonesia.',
        'info'
      );
    }
  }

  function toggleAppLanguage() {
    setAppLanguage(currentLang === 'en' ? 'id' : 'en', true);
  }

  window.getAppLanguage = () => currentLang;
  window.setAppLanguage = setAppLanguage;
  window.toggleAppLanguage = toggleAppLanguage;
  window.applyTranslations = applyTranslations;

  const observer = new MutationObserver(() => {
    if (currentLang === 'en') scheduleTranslation();
  });

  function startI18n() {
    applyTranslations();
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startI18n);
  } else {
    startI18n();
  }
})();
