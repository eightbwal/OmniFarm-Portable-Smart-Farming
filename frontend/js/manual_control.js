// ==================== KONTROL AKTUATOR & SINKRONISASI SETPOINT PLC ====================
let manualControlState = null;
let manualPollTimerId = null;
let manualFetchInFlight = false;
const pendingActuators = new Map();
const pendingModes = new Map();

function isManualOnlyModeActive() {
  if (manualControlState && manualControlState.modes && typeof manualControlState.modes.manual_only_mode === 'boolean') {
    return manualControlState.modes.manual_only_mode;
  }
  return window.savedActuatorControlMode === 'manual';
}

function renderActuatorControlModeUI() {
  const isManual = isManualOnlyModeActive();
  const isPending = pendingModes.has('manual_only_mode');
  const effectiveManual = isPending ? !!pendingModes.get('manual_only_mode').targetOn : isManual;
  const connected = !(manualControlState && manualControlState.connected === false);

  const activeBtnCls = effectiveManual
    ? 'flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-full text-xs font-extrabold transition-all cursor-pointer btn-grad-orange'
    : 'flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-full text-xs font-extrabold transition-all cursor-pointer btn-grad-green';
  const inactiveBtnCls = 'flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-full text-xs font-bold border transition-colors cursor-pointer bg-white/80 text-[#525763] border-black/[0.08] hover:bg-white';

  const autoButtons = [document.getElementById('mode-btn-auto'), document.getElementById('mob-mode-btn-auto')];
  const manualButtons = [document.getElementById('mode-btn-manual'), document.getElementById('mob-mode-btn-manual')];
  autoButtons.forEach((btn) => {
    if (!btn) return;
    btn.className = !effectiveManual ? activeBtnCls : inactiveBtnCls;
    btn.disabled = isPending || !connected;
    const dot = btn.querySelector('span');
    if (dot) dot.className = `w-1.5 h-1.5 rounded-full ${!effectiveManual ? 'bg-white' : 'bg-[#cbd5e1]'}`;
  });
  manualButtons.forEach((btn) => {
    if (!btn) return;
    btn.className = effectiveManual ? activeBtnCls : inactiveBtnCls;
    btn.disabled = isPending || !connected;
    const dot = btn.querySelector('span');
    if (dot) dot.className = `w-1.5 h-1.5 rounded-full ${effectiveManual ? 'bg-white' : 'bg-[#cbd5e1]'}`;
  });

  const pillEl = document.getElementById('active-mode-pill');
  if (pillEl) {
    pillEl.textContent = isPending ? '...' : (effectiveManual ? 'MANUAL' : 'AUTO');
    pillEl.className = effectiveManual
      ? 'px-1.5 py-0.5 rounded-full bg-[#fef3e7] text-[#b85a1c] text-[10px] font-extrabold border border-[#f5c8a2]'
      : 'px-1.5 py-0.5 rounded-full bg-white text-[#4a6534] text-[10px] font-extrabold border border-[#c8d8ae]';
    pillEl.title = effectiveManual
      ? 'Mode Manual: Sensor tetap membaca, kontrol otomatis nonaktif'
      : 'Mode Otomatis: Kontrol aktuator otomatis berdasarkan sensor & jadwal';
  }

  const mobPillEl = document.getElementById('mob-mode-pill');
  if (mobPillEl) {
    mobPillEl.textContent = isPending ? '...' : (effectiveManual ? 'MANUAL' : 'AUTO');
    mobPillEl.className = effectiveManual
      ? 'px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#fef3e7] text-[#b85a1c]'
      : 'px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#f2f7ea] text-[#4a6534]';
  }

  const descText = isPending
    ? 'Mengirim perubahan mode ke kontroler...'
    : (effectiveManual
      ? 'Sensor tetap membaca, feedback kontrol otomatis ke aktuator dinonaktifkan.'
      : 'Aktuator dikendalikan otomatis oleh feedback sensor & jadwal.');
  ['actuator-mode-desc', 'mob-actuator-mode-desc'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = descText;
  });
}

async function setActuatorControlMode(mode) {
  const targetManual = mode === 'manual';
  if (!manualControlState || !manualControlState.connected) {
    showToast('Sistem kontrol belum terhubung.', 'error');
    return;
  }
  if (pendingModes.has('manual_only_mode')) return;

  const currentManual = isManualOnlyModeActive();
  if (currentManual === targetManual) {
    return;
  }

  const token = getManualSessionToken();
  if (!token) {
    showToast('Sesi tidak ditemukan. Silakan masuk kembali.', 'error');
    return;
  }

  pendingModes.set('manual_only_mode', { targetOn: targetManual, ts: Date.now() });
  renderActuatorControlModeUI();

  try {
    const res = await fetch('/api/manual-control/mode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session_token: token,
        mode_id: 'manual_only_mode',
        state: targetManual
      })
    });

    let data = {};
    try {
      data = await res.json();
    } catch (e) {}

    if (res.status === 401) {
      showToast('Sesi telah berakhir. Silakan masuk kembali.', 'error');
      if (typeof logoutToLoginPage === 'function') {
        logoutToLoginPage('session_expired');
      }
      return;
    }

    if (!res.ok) {
      showToast(data.detail || 'Gagal mengubah mode kontrol aktuator.', 'error');
      await fetchManualControlStatus(true);
      return;
    }

    if (data.state) {
      manualControlState = data.state;
    }
    window.savedActuatorControlMode = targetManual ? 'manual' : 'auto';
    showToast(
      data.message || (targetManual ? 'Mode Manual diaktifkan.' : 'Mode Otomatis diaktifkan.'),
      'success'
    );
    if (typeof runRealtimeParamTick === 'function') {
      runRealtimeParamTick();
    }
  } catch (err) {
    showToast('Koneksi ke server terganggu.', 'error');
  } finally {
    pendingModes.delete('manual_only_mode');
    renderManualControlView();
  }
}

function renderManualControlView() {
  renderActuatorControlModeUI();
  if (!manualControlState) return;
  if (typeof updateDigitalTwins === 'function') {
    updateDigitalTwins();
  }
}

async function fetchManualControlStatus(silent = true, skipRender = false) {
  if (manualFetchInFlight) return;
  manualFetchInFlight = true;
  try {
    const url = silent ? '/api/manual-control/status' : '/api/manual-control/status?refresh=1';
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) {
      if (!silent) showToast('Gagal memuat status kontrol.', 'error');
      return;
    }
    manualControlState = await res.json();
    if (!skipRender) {
      renderManualControlView();
    } else {
      renderActuatorControlModeUI();
    }
  } catch (err) {
    if (!silent) showToast('Gagal terhubung ke server.', 'error');
  } finally {
    manualFetchInFlight = false;
  }
}

function getManualSessionToken() {
  if (typeof getActiveSessionToken === 'function') {
    return getActiveSessionToken();
  }
  if (typeof getStoredSessionToken === 'function') {
    return getStoredSessionToken();
  }
  return localStorage.getItem('omnifarm_session_token') || sessionStorage.getItem('omnifarm_session_token') || '';
}

async function handleActuatorToggleClick(actuatorId) {
  if (!manualControlState || !manualControlState.connected) {
    showToast('Sistem kontrol belum terhubung.', 'error');
    return;
  }
  if (pendingActuators.has(actuatorId)) return;

  const token = getManualSessionToken();
  if (!token) {
    showToast('Sesi tidak ditemukan. Silakan masuk kembali.', 'error');
    return;
  }

  const allItems = [
    ...(manualControlState.hidroponik || []),
    ...(manualControlState.tanah || []),
    ...(manualControlState.lampu || [])
  ];
  const item = allItems.find((x) => x.id === actuatorId);
  if (!item) return;

  const targetOn = !(item.actual_on || item.manual_on);

  pendingActuators.set(actuatorId, { targetOn, ts: Date.now() });
  renderManualControlView();

  try {
    const res = await fetch('/api/manual-control/actuator', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session_token: token,
        actuator_id: actuatorId,
        state: targetOn
      })
    });

    let data = {};
    try {
      data = await res.json();
    } catch (e) {}

    if (res.status === 401) {
      showToast('Sesi telah berakhir. Silakan masuk kembali.', 'error');
      if (typeof logoutToLoginPage === 'function') {
        logoutToLoginPage('session_expired');
      }
      return;
    }

    if (!res.ok) {
      showToast(data.detail || 'Perintah gagal dijalankan.', 'error');
      await fetchManualControlStatus(true);
      return;
    }

    if (data.state) {
      manualControlState = data.state;
    }
    showToast(data.message || `${item.name} diperbarui.`, 'success');

    if (typeof runRealtimeParamTick === 'function') {
      runRealtimeParamTick();
    }
  } catch (err) {
    showToast('Koneksi ke server terganggu.', 'error');
  } finally {
    pendingActuators.delete(actuatorId);
    renderManualControlView();
  }
}

async function handleManualModeToggle(modeId) {
  if (!manualControlState || !manualControlState.connected) {
    showToast('Sistem kontrol belum terhubung.', 'error');
    return;
  }
  if (pendingModes.has(modeId)) return;

  const token = getManualSessionToken();
  if (!token) {
    showToast('Sesi tidak ditemukan. Silakan masuk kembali.', 'error');
    return;
  }

  const targetOn = modeId === 'all_manual_off'
    ? false
    : !(manualControlState.modes && manualControlState.modes[modeId]);

  pendingModes.set(modeId, { targetOn, ts: Date.now() });
  renderManualControlView();

  try {
    const res = await fetch('/api/manual-control/mode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session_token: token,
        mode_id: modeId,
        state: targetOn
      })
    });

    let data = {};
    try {
      data = await res.json();
    } catch (e) {}

    if (res.status === 401) {
      showToast('Sesi telah berakhir. Silakan masuk kembali.', 'error');
      if (typeof logoutToLoginPage === 'function') {
        logoutToLoginPage('session_expired');
      }
      return;
    }

    if (!res.ok) {
      showToast(data.detail || 'Perintah gagal dijalankan.', 'error');
      await fetchManualControlStatus(true);
      return;
    }

    if (data.state) {
      manualControlState = data.state;
    }
    showToast(data.message || 'Status diperbarui.', 'success');
  } catch (err) {
    showToast('Koneksi ke server terganggu.', 'error');
  } finally {
    pendingModes.delete(modeId);
    renderManualControlView();
  }
}

async function fetchPlcSetpoints(showSuccessToast = false) {
  try {
    const res = await fetch('/api/manual-control/setpoints', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (!data.connected) {
      if (showSuccessToast) showToast('Sistem kontrol terputus, gagal memuat setpoint.', 'error');
      return;
    }

    if (data.tds_min !== undefined && data.tds_max !== undefined && typeof hydroParams !== 'undefined') {
      const p = hydroParams.find((x) => x.id === 'tds');
      if (p) {
        p.min = Number(data.tds_min);
        p.max = Number(data.tds_max);
      }
    }
    if (data.ph_min !== undefined && data.ph_max !== undefined && typeof hydroParams !== 'undefined') {
      const p = hydroParams.find((x) => x.id === 'ph_hydro');
      if (p) {
        p.min = Number(data.ph_min);
        p.max = Number(data.ph_max);
      }
    }
    if (data.flow_target !== undefined && typeof plcFlowTargetValue !== 'undefined') {
      plcFlowTargetValue = Number(data.flow_target);
    }

    if (data.light_start_hour !== undefined && data.light_end_hour !== undefined) {
      window.growLightSchedule = data;
      const p2 = (v) => String(Math.max(0, Number(v) || 0)).padStart(2, '0');
      window.growLightScheduleText = `Jadwal ${p2(data.light_start_hour)}:${p2(data.light_start_minute)} – ${p2(data.light_end_hour)}:${p2(data.light_end_minute)}`;
      if (typeof updateDigitalTwins === 'function') updateDigitalTwins();
    }

    if (data.soil_dry_pct && data.soil_wet_pct && typeof soilParams !== 'undefined') {
      ['moist_pot1', 'moist_pot2', 'moist_pot3'].forEach((potKey) => {
        const dMin = Number(data.soil_dry_pct[potKey]);
        const dMax = Number(data.soil_wet_pct[potKey]);
        if (!Number.isFinite(dMin) || !Number.isFinite(dMax) || dMin >= dMax) return;
        const isColdBootDefault = dMin === 0 && dMax === 100;
        if (showSuccessToast || !isColdBootDefault) {
          const p = soilParams.find((x) => x.id === potKey);
          if (p) {
            p.min = dMin;
            p.max = dMax;
          }
        }
      });
    }

    if (typeof renderAllCards === 'function') renderAllCards();
    if (typeof updateSummaryBadges === 'function') updateSummaryBadges();
    if (typeof drawPrecisionChart === 'function' && typeof currentMenu !== 'undefined') {
      if (currentMenu === 'hidroponik') drawPrecisionChart('hidroponik');
      if (currentMenu === 'tanah') drawPrecisionChart('tanah');
    }
    if (showSuccessToast) showToast('Setpoint terbaru berhasil dimuat.', 'success');
  } catch (err) {
    if (showSuccessToast) showToast('Gagal memuat data setpoint.', 'error');
  }
}

async function handleEmergencySystemToggle() {
  const isCurrentlyOff = !!(manualControlState && manualControlState.modes && manualControlState.modes.system_emergency_off);
  if (!isCurrentlyOff) {
    if (!confirm('Matikan seluruh sistem sensor dan aktuator (Emergency Stop)?')) {
      return;
    }
  }
  await handleManualModeToggle('system_emergency_off');
}

function startManualControlPolling() {
  fetchManualControlStatus(true);
  fetchPlcSetpoints(false);
}

function stopManualControlPolling() {
  if (manualPollTimerId) {
    clearInterval(manualPollTimerId);
    manualPollTimerId = null;
  }
}

window.getManualSessionToken = getManualSessionToken;
window.fetchManualControlStatus = fetchManualControlStatus;
window.fetchPlcSetpoints = fetchPlcSetpoints;
window.handleActuatorToggleClick = handleActuatorToggleClick;
window.handleManualModeToggle = handleManualModeToggle;
window.setActuatorControlMode = setActuatorControlMode;
window.renderActuatorControlModeUI = renderActuatorControlModeUI;
window.handleEmergencySystemToggle = handleEmergencySystemToggle;
window.startManualControlPolling = startManualControlPolling;
window.stopManualControlPolling = stopManualControlPolling;
window.renderManualControlView = renderManualControlView;
