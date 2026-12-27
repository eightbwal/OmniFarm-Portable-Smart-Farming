// ==================== SIDEBAR ICON CASCADE & SMOOTH HEADER POPOVERS ====================
function setPopoverState(el, show, triggerBtn, chevronEl) {
  if (!el) return;
  if (!show && el.classList.contains('hidden') && !el.classList.contains('is-open')) {
    if (triggerBtn) triggerBtn.classList.remove('is-open');
    if (chevronEl) chevronEl.classList.remove('rotate-180');
    return;
  }
  if (el._popTimer) {
    clearTimeout(el._popTimer);
    el._popTimer = null;
  }
  if (show) {
    el.classList.remove('hidden');
    void el.offsetWidth;
    el.classList.add('is-open');
  } else {
    el.classList.remove('is-open');
    el._popTimer = setTimeout(() => {
      if (!el.classList.contains('is-open')) el.classList.add('hidden');
      el._popTimer = null;
    }, 240);
  }
  if (triggerBtn) triggerBtn.classList.toggle('is-open', !!show);
  if (chevronEl) chevronEl.classList.toggle('rotate-180', !!show);
}
window.setPopoverState = setPopoverState;

function positionIconSidebar() {
  const sidebar = document.getElementById('app-sidebar');
  const toggleBtn = document.getElementById('sidebar-toggle-btn');
  if (!sidebar || !toggleBtn) return;
  const rect = toggleBtn.getBoundingClientRect();
  const dockWidth = sidebar.offsetWidth || 54;
  const left = Math.max(10, Math.round(rect.left + (rect.width - dockWidth) / 2));
  const top = Math.round(rect.bottom + 10);
  sidebar.style.left = `${left}px`;
  sidebar.style.top = `${top}px`;
}

function toggleAppSidebar(forceState) {
  const sidebar = document.getElementById('app-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const toggleBtn = document.getElementById('sidebar-toggle-btn');
  if (!sidebar || !backdrop) return;
  const open = typeof forceState === 'boolean' ? forceState : !sidebar.classList.contains('open');
  if (open) {
    if (typeof toggleNotifDropdown === 'function') toggleNotifDropdown(false);
    if (typeof toggleAccountDropdown === 'function') toggleAccountDropdown(false);
    if (typeof toggleIntervalDropdown === 'function') toggleIntervalDropdown(false);
    positionIconSidebar();
  }
  sidebar.classList.toggle('open', open);
  backdrop.classList.toggle('open', open);
  if (toggleBtn) toggleBtn.classList.toggle('open', open);
}

window.addEventListener('resize', () => {
  const sidebar = document.getElementById('app-sidebar');
  if (sidebar && sidebar.classList.contains('open')) positionIconSidebar();
}, { passive: true });

function toggleMobileSidebar(forceState) {
  toggleAppSidebar(forceState);
}

function toggleSidebarCollapse() {
  toggleAppSidebar();
}

function switchMenu(rawMenuId) {
  const validViews = ['dashboard', 'hidroponik', 'tanah', 'riwayat', 'profil', 'manajemen-akun'];
  const normalized = rawMenuId === 'kontrol' ? 'dashboard' : (rawMenuId || 'dashboard');
  let menuId = validViews.includes(normalized) ? normalized : 'dashboard';
  if (menuId === 'manajemen-akun' && (typeof currentUser === 'undefined' || !currentUser || currentUser.role !== 'admin')) {
    menuId = 'dashboard';
  }
  if (typeof exitDigitalTwinFullscreen === 'function') {
    exitDigitalTwinFullscreen();
  }
  currentMenu = menuId;
  document.body.setAttribute('data-page', menuId);
  try { localStorage.setItem('omnifarm_active_menu', menuId); } catch (e) {}
  window.scrollTo({ top: 0, behavior: 'auto' });

  const headerSub = document.getElementById('header-brand-subtitle');
  if (headerSub && headerSub.textContent !== 'Portable Smart Farming') {
    headerSub.textContent = 'Portable Smart Farming';
  }

  const views = validViews;
  views.forEach((v) => {
    const el = document.getElementById(`view-${v}`);
    if (el) el.classList.toggle('hidden', v !== menuId);

    const activeCls = v === 'hidroponik'
      ? 'active-hydro'
      : v === 'tanah'
        ? 'active-soil'
        : v === 'riwayat'
          ? 'active-log'
          : 'active-green';

    const navBtn = document.getElementById(`nav-${v}`);
    if (navBtn) {
      const isActive = v === menuId;
      navBtn.classList.remove('active-hydro', 'active-green', 'active-soil', 'active-log');
      if (isActive) {
        navBtn.classList.add(activeCls);
      }
    }

    const mBtn = document.getElementById(`mnav-${v}`);
    if (mBtn) {
      const isActive = v === menuId;
      mBtn.classList.remove('active-hydro', 'active-green', 'active-soil', 'active-log');
      if (isActive) {
        mBtn.classList.add(activeCls);
      }
    }
  });

  if (menuId === 'dashboard') {
    if (typeof updateDashboardOverview === 'function') updateDashboardOverview();
    loadHistoryCountFromBackend();
  } else if (menuId === 'hidroponik') {
    renderAllCards();
    requestAnimationFrame(() => drawPrecisionChart('hidroponik'));
  } else if (menuId === 'tanah') {
    renderAllCards();
    requestAnimationFrame(() => drawPrecisionChart('tanah'));
  } else if (menuId === 'riwayat') {
    renderHistoryTable();
  } else if (menuId === 'profil') {
    renderProfilePage();
  } else if (menuId === 'manajemen-akun') {
    if (typeof renderAdminUsersTable === 'function') renderAdminUsersTable();
  }

  loadCentralStateFromBackend();
  runRealtimeParamTick();
  if (menuId === 'riwayat') {
    loadHistoryFromBackend();
    loadHistoryDatesFromBackend();
  }
}

// ==================== CATATAN LOKASI OPERASIONAL (DASHBOARD) ====================
let dashboardNoteDirty = false;

function updateDashboardNoteCounter() {
  const el = document.getElementById('dash-location-note');
  const cnt = document.getElementById('dash-note-counter');
  if (el && cnt) {
    cnt.textContent = `${el.value.length}/5000`;
  }
  dashboardNoteDirty = true;
}

async function saveDashboardLocationNote() {
  const el = document.getElementById('dash-location-note');
  const btn = document.getElementById('dash-note-save-btn');
  if (!el) return;

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';
  }
  try {
    const res = await fetch('/api/state/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operational_note: el.value })
    });
    if (!res.ok) {
      showToast('Gagal menyimpan catatan lokasi.', 'error');
      return;
    }
    const data = await res.json().catch(() => ({}));
    dashboardNoteDirty = false;
    const updEl = document.getElementById('dash-note-updated');
    const ts = data.state && data.state.operational_note_updated_at;
    if (updEl && ts) updEl.textContent = `Tersimpan ${ts}`;
    showToast('Catatan lokasi berhasil disimpan.', 'success');
  } catch (err) {
    showToast('Koneksi ke server terganggu saat menyimpan catatan.', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<svg class="ic ic-sm"><use href="#ic-save"/></svg><span>Simpan</span>';
    }
  }
}

async function loadHistoryCountFromBackend() {
  try {
    const res = await fetch('/api/history/count', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (typeof data.count === 'number') {
      if (typeof totalHistoryLogCount !== 'undefined') {
        totalHistoryLogCount = data.count;
      }
      const el = document.getElementById('dash-kpi-logs');
      if (el) el.textContent = Number(data.count).toLocaleString('id-ID');
    }
  } catch (err) {}
}

// ==================== DROPDOWN AKUN & INTERVAL ====================
function toggleAccountDropdown(forceState) {
  const dropdown = document.getElementById('account-dropdown');
  const btn = document.getElementById('account-profile-btn');
  const chevron = document.getElementById('account-chevron');
  if (!dropdown) return;
  const isOpen = dropdown.classList.contains('is-open') && !dropdown.classList.contains('hidden');
  const show = typeof forceState === 'boolean' ? forceState : !isOpen;
  if (show) {
    if (typeof toggleNotifDropdown === 'function') toggleNotifDropdown(false);
    toggleIntervalDropdown(false);
    toggleAppSidebar(false);
  }
  setPopoverState(dropdown, show, btn, chevron);
}

function toggleIntervalDropdown(forceState) {
  const dropdown = document.getElementById('interval-dropdown');
  const btn = document.getElementById('system-status-btn');
  const chevron = document.getElementById('interval-chevron');
  if (!dropdown) return;
  const isOpen = dropdown.classList.contains('is-open') && !dropdown.classList.contains('hidden');
  const show = typeof forceState === 'boolean' ? forceState : !isOpen;
  if (show) {
    if (typeof toggleNotifDropdown === 'function') toggleNotifDropdown(false);
    toggleAccountDropdown(false);
    toggleAppSidebar(false);
    renderIntervalOptions();
    if (typeof renderActuatorControlModeUI === 'function') renderActuatorControlModeUI();
  }
  setPopoverState(dropdown, show, btn, chevron);
}

function formatIntervalShortLabel(totalSeconds) {
  const sec = Math.max(1, Math.round(Number(totalSeconds) || 300));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const parts = [];
  if (h > 0) parts.push(`${h}j`);
  if (m > 0) parts.push(`${m}m`);
  if (s > 0 || parts.length === 0) parts.push(`${s}d`);
  return parts.join('');
}

function formatIntervalLongLabel(totalSeconds) {
  const sec = Math.max(1, Math.round(Number(totalSeconds) || 300));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const parts = [];
  if (h > 0) parts.push(`${h} jam`);
  if (m > 0) parts.push(`${m} menit`);
  if (s > 0 || parts.length === 0) parts.push(`${s} detik`);
  return parts.join(' ');
}

function splitIntervalSeconds(totalSeconds) {
  const sec = Math.max(1, Math.round(Number(totalSeconds) || 300));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return { h, m, s };
}

function buildIntervalEditorHtml(prefix, isAdmin) {
  const currentSec = (typeof updateIntervalSeconds === 'number' && updateIntervalSeconds > 0)
    ? Math.round(updateIntervalSeconds)
    : Math.max(1, Math.round((Number(updateIntervalMinutes) || 5) * 60));
  const { h, m, s } = splitIntervalSeconds(currentSec);
  const disAttr = !isAdmin ? 'disabled aria-disabled="true"' : '';
  const inputCls = `w-full px-1.5 py-1.5 rounded-xl border text-center text-xs font-extrabold tabular focus:outline-none focus:border-[#6d8e43] ${
    isAdmin
      ? 'bg-white border-black/[0.08] text-[#15161a]'
      : 'bg-[#f4f5f6] border-black/[0.06] text-[#7c828f] cursor-not-allowed'
  }`;
  const noticeHtml = !isAdmin
    ? `<div class="px-2.5 py-1.5 rounded-xl bg-[#fef3e7] border border-[#f5c8a2] text-[10.5px] font-semibold text-[#b85a1c] leading-snug">Mode Operator: Hanya Admin yang dapat mengubah interval.</div>`
    : ``;

  return `
    ${noticeHtml}
    <div class="grid grid-cols-3 gap-1.5">
      <label class="flex flex-col gap-0.5">
        <span class="text-[10px] font-bold text-[#7c828f] text-center">Jam</span>
        <input id="${prefix}-h" type="number" min="0" max="24" step="1" value="${h}" ${disAttr} onkeydown="if(event.key==='Enter'){event.preventDefault();applyCustomSensorInterval('${prefix}');}" class="${inputCls}" />
      </label>
      <label class="flex flex-col gap-0.5">
        <span class="text-[10px] font-bold text-[#7c828f] text-center">Menit</span>
        <input id="${prefix}-m" type="number" min="0" max="59" step="1" value="${m}" ${disAttr} onkeydown="if(event.key==='Enter'){event.preventDefault();applyCustomSensorInterval('${prefix}');}" class="${inputCls}" />
      </label>
      <label class="flex flex-col gap-0.5">
        <span class="text-[10px] font-bold text-[#7c828f] text-center">Detik</span>
        <input id="${prefix}-s" type="number" min="0" max="59" step="1" value="${s}" ${disAttr} onkeydown="if(event.key==='Enter'){event.preventDefault();applyCustomSensorInterval('${prefix}');}" class="${inputCls}" />
      </label>
    </div>
    <div class="flex items-center justify-between gap-2 pt-0.5">
      <span id="${prefix}-active-summary" class="text-[10.5px] font-semibold text-[#7c828f] truncate tabular">Aktif: ${formatIntervalLongLabel(currentSec)}</span>
      <button type="button" id="${prefix}-apply-btn" onclick="applyCustomSensorInterval('${prefix}')" ${disAttr} class="px-3 py-1.5 rounded-full text-[11px] font-extrabold shrink-0 transition-all ${
        isAdmin
          ? 'btn-grad-green cursor-pointer'
          : 'bg-black/[0.06] text-[#9aa0ac] cursor-not-allowed'
      }">Terapkan</button>
    </div>
  `;
}

function isEditingIntervalInput(prefix) {
  const active = document.activeElement;
  if (!active || !active.id) return false;
  return active.id === `${prefix}-h` || active.id === `${prefix}-m` || active.id === `${prefix}-s`;
}

function renderIntervalOptions(skipIfFocused = false) {
  const isAdmin = currentUser && currentUser.role === 'admin';
  const listEl = document.getElementById('interval-options-list');
  if (listEl && !(skipIfFocused && isEditingIntervalInput('interval'))) {
    listEl.innerHTML = buildIntervalEditorHtml('interval', isAdmin);
  }
  const mobListEl = document.getElementById('mob-interval-options-list');
  if (mobListEl && !(skipIfFocused && isEditingIntervalInput('mob-interval'))) {
    mobListEl.innerHTML = buildIntervalEditorHtml('mob-interval', isAdmin);
  }
}

function applyCustomSensorInterval(prefix) {
  if (!currentUser || currentUser.role !== 'admin') {
    showToast('Akses ditolak: Hanya Admin yang dapat mengubah interval waktu pembaruan data.', 'error');
    return;
  }
  const hEl = document.getElementById(`${prefix}-h`);
  const mEl = document.getElementById(`${prefix}-m`);
  const sEl = document.getElementById(`${prefix}-s`);
  const h = Math.max(0, Math.min(24, parseInt(hEl ? hEl.value : '0', 10) || 0));
  const m = Math.max(0, Math.min(59, parseInt(mEl ? mEl.value : '0', 10) || 0));
  const s = Math.max(0, Math.min(59, parseInt(sEl ? sEl.value : '0', 10) || 0));
  const totalSec = h * 3600 + m * 60 + s;

  if (totalSec < 1) {
    showToast('Interval minimal adalah 1 detik.', 'error');
    return;
  }
  if (totalSec > 86400) {
    showToast('Interval maksimal adalah 24 jam (86.400 detik).', 'error');
    return;
  }
  setSensorUpdateInterval(totalSec);
}

function setSensorUpdateInterval(val) {
  if (!currentUser || currentUser.role !== 'admin') {
    showToast('Akses ditolak: Hanya Admin yang dapat mengubah interval waktu pembaruan data.', 'error');
    toggleIntervalDropdown(false);
    return;
  }

  let totalSec = Math.round(Number(val));
  if (!Number.isFinite(totalSec) || totalSec < 1) {
    const chosen = UPDATE_INTERVAL_OPTIONS.find((o) => o.seconds === val || o.minutes === val || Math.abs(o.minutes * 60 - val) < 0.1);
    if (!chosen) return;
    totalSec = chosen.seconds;
  }
  totalSec = Math.max(1, Math.min(86400, totalSec));

  updateIntervalSeconds = totalSec;
  updateIntervalMinutes = totalSec / 60.0;

  fetch('/api/state/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      update_interval_seconds: totalSec,
      update_interval_minutes: Number((totalSec / 60.0).toFixed(3))
    })
  }).catch(() => {});

  const pillEl = document.getElementById('active-interval-pill');
  if (pillEl) pillEl.textContent = formatIntervalShortLabel(totalSec);

  if (sensorCycleTimerId) clearInterval(sensorCycleTimerId);
  sensorCycleTimerId = setInterval(() => { loadHistoryFromBackend(); }, totalSec * 1000);

  renderIntervalOptions(false);
  toggleIntervalDropdown(false);
  showToast(`Waktu update data diatur menjadi setiap ${formatIntervalLongLabel(totalSec)}.`, 'success');
}

// ==================== KONEKSI REAL-TIME CEPAT KE BACKEND PLC ====================
let lastKnownPlcConnection = null;
let realtimeTickInFlight = false;

function renderPlcConnectionStatus(connected) {
  const button = document.getElementById('system-status-btn');
  const indicator = document.getElementById('system-status-indicator');
  const desktopLabel = document.getElementById('system-status-label');
  const mobileLabel = document.getElementById('system-status-mobile-label');
  const chevron = document.getElementById('interval-chevron');
  if (!button) return;

  const colors = connected
    ? ['bg-[#f2f7ea]/90', 'hover:bg-[#e6f0d6]', 'text-[#4a6534]', 'border-[#c8d8ae]']
    : ['bg-[#fee2e2]/90', 'hover:bg-[#fecaca]', 'text-[#ae2c1f]', 'border-[#f4c0bb]'];
  button.classList.remove(
    'bg-[#dcfce7]', 'hover:bg-[#bbf7d0]/80', 'text-[#15803d]', 'border-[#bbf7d0]',
    'bg-[#f2f7ea]/90', 'hover:bg-[#e6f0d6]', 'text-[#4a6534]', 'border-[#c8d8ae]',
    'bg-[#fee2e2]', 'bg-[#fee2e2]/90', 'hover:bg-[#fecaca]', 'text-[#dc2626]', 'text-[#ae2c1f]', 'border-[#fecaca]', 'border-[#f4c0bb]'
  );
  button.classList.add(...colors);
  button.setAttribute('aria-label', connected ? 'Status Sistem: Aktif' : 'Status Sistem: Tidak Aktif');
  button.title = connected ? 'Sistem terhubung' : 'Sistem tidak terhubung dengan kontroler';

  if (indicator) {
    indicator.classList.toggle('beacon-live', connected);
  }
  if (desktopLabel) desktopLabel.textContent = connected ? 'SISTEM AKTIF' : 'SISTEM TIDAK AKTIF';
  if (mobileLabel) mobileLabel.textContent = connected ? 'AKTIF' : 'OFFLINE';
  if (chevron) {
    chevron.classList.toggle('text-[#4a6534]', connected);
    chevron.classList.toggle('text-[#ae2c1f]', !connected);
  }
}

async function refreshPlcConnectionStatus() {
  try {
    const res = await fetch('/api/plc-status', { cache: 'no-store' });
    if (!res.ok) return;
    const status = await res.json();
    const connected = status.connected === true;
    renderPlcConnectionStatus(connected);

    if (lastKnownPlcConnection !== connected) {
      if (!connected) {
        showToast('Sistem tidak terhubung dengan kontroler.', 'error');
      } else if (lastKnownPlcConnection === false) {
        showToast('Koneksi sistem tersambung kembali.', 'success');
      }
      lastKnownPlcConnection = connected;
    }
  } catch (err) {
    console.warn('Gagal memeriksa status koneksi PLC.', err);
  }
}

let consecutiveSensorFetchFailures = 0;
window.latestSensorPortHealth = null;

async function runRealtimeParamTick() {
  if (realtimeTickInFlight) return;
  if (document.visibilityState === 'hidden') return;
  realtimeTickInFlight = true;

  try {
    const tasks = [
      refreshPlcConnectionStatus(),
      fetch('/api/sensors', { cache: 'no-store' }),
      fetch('/api/sensor-health', { cache: 'no-store' }).catch(() => null)
    ];
    if (typeof fetchManualControlStatus === 'function') {
      tasks.push(fetchManualControlStatus(true, true));
    }

    const [, sensorRes, healthRes] = await Promise.all(tasks);
    if (healthRes && healthRes.ok) {
      try {
        window.latestSensorPortHealth = await healthRes.json();
      } catch (e) {}
    }
    if (!sensorRes || !sensorRes.ok) {
      if (sensorRes && sensorRes.status >= 500) consecutiveSensorFetchFailures++;
      return;
    }
    consecutiveSensorFetchFailures = 0;
    const payload = await sensorRes.json();
    const sensorValues = payload.values ? payload.values : payload;
    if (!sensorValues || typeof sensorValues !== 'object') return;

    [...hydroParams, ...soilParams].forEach((p) => {
      if (sensorValues[p.id] === undefined) return;
      const rawVal = Number(sensorValues[p.id]);
      if (!Number.isFinite(rawVal)) return;
      const nextVal = p.id === 'flow_rate'
        ? rawVal
        : Number(rawVal.toFixed(p.decimals));
      p.value = p.id === 'flow_rate' ? nextVal : Math.max(0, nextVal);
      if (Array.isArray(p.history) && p.history.length > 0) {
        p.history[p.history.length - 1] = p.value;
      }
    });

    updateSummaryBadges();
    renderAllCards();
    if (currentMenu === 'hidroponik') drawPrecisionChart('hidroponik');
    if (currentMenu === 'tanah') drawPrecisionChart('tanah');
  } catch (err) {
    consecutiveSensorFetchFailures++;
    console.warn('Menunggu koneksi server backend...', err);
  } finally {
    realtimeTickInFlight = false;
  }
}

async function loadCentralStateFromBackend() {
  try {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (!res.ok) return;
    const state = await res.json();

    if (Array.isArray(state.users) && state.users.length > 0) {
      usersList.splice(0, usersList.length, ...state.users);
      try {
        localStorage.setItem('omnifarm_users_list', JSON.stringify(usersList));
      } catch (e) {}
      if (currentUser) {
        const refreshed = usersList.find((u) => u.id === currentUser.id);
        if (refreshed) {
          const userChanged =
            currentUser.name !== refreshed.name ||
            currentUser.username !== refreshed.username ||
            currentUser.email !== refreshed.email ||
            currentUser.division !== refreshed.division ||
            currentUser.role !== refreshed.role;
          currentUser.name = refreshed.name;
          currentUser.username = refreshed.username;
          currentUser.email = refreshed.email;
          currentUser.division = refreshed.division;
          currentUser.role = refreshed.role;
          if (userChanged && typeof applyUserRoleAndHeader === 'function') {
            applyUserRoleAndHeader();
          }
        }
      }
    }

    if (typeof state.profile_photo_v === 'number' && typeof profilePhotoBust !== 'undefined' && profilePhotoBust !== state.profile_photo_v) {
      profilePhotoBust = state.profile_photo_v;
      if (typeof applyUserRoleAndHeader === 'function') applyUserRoleAndHeader();
    }

    if (state.active_sessions && typeof state.active_sessions === 'object') {
      latestActiveSessions = state.active_sessions;
    }

    if (document.getElementById('admin-users-tbody') && typeof renderAdminUsersTable === 'function') {
      renderAdminUsersTable();
    }

    let thresholdChanged = false;
    if (state.thresholds && typeof state.thresholds === 'object') {
      [...hydroParams, ...soilParams].forEach((p) => {
        const th = state.thresholds[p.id];
        if (th) {
          if (typeof th.min === 'number' && p.min !== th.min) { p.min = th.min; thresholdChanged = true; }
          if (typeof th.max === 'number' && p.max !== th.max) { p.max = th.max; thresholdChanged = true; }
        }
      });
    }
    if (typeof state.flow_target === 'number' && typeof plcFlowTargetValue !== 'undefined' && plcFlowTargetValue !== state.flow_target) {
      plcFlowTargetValue = state.flow_target;
      thresholdChanged = true;
    }
    if (typeof state.actuator_control_mode === 'string') {
      window.savedActuatorControlMode = state.actuator_control_mode;
      if (typeof renderActuatorControlModeUI === 'function') renderActuatorControlModeUI();
    }
    if (thresholdChanged) {
      if (typeof renderAllCards === 'function') renderAllCards();
      if (typeof updateSummaryBadges === 'function') updateSummaryBadges();
      if (typeof updateDashboardOverview === 'function') updateDashboardOverview();
      if (typeof drawPrecisionChart === 'function' && typeof currentMenu !== 'undefined') {
        if (currentMenu === 'hidroponik') drawPrecisionChart('hidroponik');
        if (currentMenu === 'tanah') drawPrecisionChart('tanah');
      }
      if (typeof renderActiveChartZoom === 'function') renderActiveChartZoom();
    }

    if (typeof state.operational_note === 'string') {
      const noteEl = document.getElementById('dash-location-note');
      const cntEl = document.getElementById('dash-note-counter');
      const updEl = document.getElementById('dash-note-updated');
      if (noteEl && document.activeElement !== noteEl && !dashboardNoteDirty) {
        noteEl.value = state.operational_note;
        if (cntEl) cntEl.textContent = `${state.operational_note.length}/5000`;
      }
      if (updEl && state.operational_note_updated_at) {
        updEl.textContent = `Tersimpan ${state.operational_note_updated_at}`;
      }
    }

    if (typeof state.update_interval_seconds === 'number' || typeof state.update_interval_minutes === 'number') {
      const rawSec = typeof state.update_interval_seconds === 'number'
        ? Math.round(state.update_interval_seconds)
        : Math.round(Number(state.update_interval_minutes) * 60);
      const secVal = Number.isFinite(rawSec) && rawSec >= 1 ? Math.min(86400, rawSec) : 300;
      const isChanged = updateIntervalSeconds !== secVal;
      updateIntervalSeconds = secVal;
      updateIntervalMinutes = secVal / 60.0;
      const pillEl = document.getElementById('active-interval-pill');
      if (pillEl) pillEl.textContent = formatIntervalShortLabel(secVal);
      if (typeof renderIntervalOptions === 'function') renderIntervalOptions(true);
      if (isChanged && typeof sensorCycleTimerId !== 'undefined' && sensorCycleTimerId) {
        clearInterval(sensorCycleTimerId);
        sensorCycleTimerId = setInterval(() => { loadHistoryFromBackend(); }, updateIntervalSeconds * 1000);
      }
    }
  } catch (err) {
    console.warn('Gagal memuat state terpusat:', err);
  }
}

const dateDisplayCache = new Map();
let availableHistoryDates = [];
let historyDateCounts = new Map();
let historyLoadInFlight = null;

function formatDateDisplayCached(dateIso) {
  let cached = dateDisplayCache.get(dateIso);
  if (cached) return cached;
  const parts = String(dateIso || '').split('-');
  if (parts.length === 3 && typeof MONTH_NAMES_ID !== 'undefined') {
    const mIdx = parseInt(parts[1], 10) - 1;
    const mName = MONTH_NAMES_ID[mIdx] ? MONTH_NAMES_ID[mIdx].slice(0, 3) : parts[1];
    cached = `${parts[2]} ${mName} ${parts[0]}`;
  } else {
    cached = formatDateParts(new Date(dateIso + 'T00:00:00')).display;
  }
  dateDisplayCache.set(dateIso, cached);
  return cached;
}

async function loadHistoryDatesFromBackend() {
  try {
    const res = await fetch('/api/history/dates', { cache: 'no-store' });
    if (!res.ok) return availableHistoryDates;
    const data = await res.json();
    if (Array.isArray(data.dates)) {
      const nextMap = new Map();
      availableHistoryDates = data.dates.map((item) => {
        nextMap.set(item.date_iso, Number(item.count) || 0);
        return item.date_iso;
      });
      historyDateCounts = nextMap;
    }
  } catch (err) {
    console.warn('Gagal memuat ringkasan tanggal riwayat:', err);
  }
  return availableHistoryDates;
}

async function loadHistoryFromBackend(startDate = null, endDate = null, startTime = '00:00', endTime = '23:59', limit = 1500) {
  if (historyLoadInFlight && !startDate && !endDate) {
    return historyLoadInFlight;
  }

  const task = (async () => {
    try {
      const params = new URLSearchParams({
        start_time: startTime,
        end_time: endTime,
        limit: String(limit)
      });
      if (startDate && endDate) {
        params.set('start_date', startDate);
        params.set('end_date', endDate);
      }
      const res = await fetch(`/api/history?${params.toString()}`);
      if (!res.ok) return;
      const data = await res.json();
      if (!Array.isArray(data.records)) return;

      const allParams = [...hydroParams, ...soilParams];
      const paramById = new Map(allParams.map((item) => [item.id, item]));
      const hydroIdSet = new Set(hydroParams.map((item) => item.id));
      const chartBuckets = new Map();
      allParams.forEach((p) => chartBuckets.set(p.id, []));

      const records = data.records;
      const mapped = new Array(records.length);
      for (let i = 0; i < records.length; i++) {
        const rec = records[i];
        const p = paramById.get(rec.param_id);
        const isHydro = hydroIdSet.has(rec.param_id);
        const valNum = Number(rec.value);
        const minVal = p ? p.min : 0;
        const maxVal = p ? p.max : 0;
        const timeStr = rec.timestamp_iso ? rec.timestamp_iso.slice(11, 19) : rec.time_hm;

        mapped[i] = {
          id: rec.id,
          timestampIso: rec.timestamp_iso || `${rec.date_iso} ${timeStr}`,
          dateIso: rec.date_iso,
          dateDisplay: formatDateDisplayCached(rec.date_iso),
          time: timeStr,
          media: isHydro ? 'hidroponik' : 'tanah',
          mediaLabel: isHydro ? 'Hidroponik' : 'Tanah',
          paramId: rec.param_id,
          paramName: p ? p.name : rec.param_id,
          unit: p ? p.unit : '',
          decimals: p ? p.decimals : 1,
          value: valNum,
          min: minVal,
          max: maxVal,
          isWarn: valNum < minVal || valNum > maxVal
        };

        const bucket = chartBuckets.get(rec.param_id);
        if (bucket && bucket.length < 12) {
          bucket.push(rec);
        }
      }
      logRecords = mapped;

      let updatedTimeLabels = false;
      allParams.forEach((p) => {
        const paramRecs = (chartBuckets.get(p.id) || []).slice().reverse();
        if (paramRecs.length > 0) {
          p.history = paramRecs.map((r) => Number(Number(r.value).toFixed(p.decimals)));
          if (!updatedTimeLabels) {
            timeLabels = paramRecs.map((r) => r.time_hm);
            updatedTimeLabels = true;
          }
        }
      });

      renderHistoryTable();
      if (currentMenu === 'hidroponik') drawPrecisionChart('hidroponik');
      if (currentMenu === 'tanah') drawPrecisionChart('tanah');
    } catch (err) {
      console.warn('Gagal memuat riwayat dari SQLite:', err);
    } finally {
      if (!startDate && !endDate) {
        historyLoadInFlight = null;
      }
    }
  })();

  if (!startDate && !endDate) {
    historyLoadInFlight = task;
  }
  return task;
}

// ==================== INISIALISASI SAAT HALAMAN DIMUAT ====================
window.onload = async function () {
  await loadCentralStateFromBackend();
  if (typeof fetchPlcSetpoints === 'function') {
    await fetchPlcSetpoints(false);
  }
  initTimeAndLogs();
  if (typeof restorePersistedSession === 'function') {
    await restorePersistedSession();
  }
  renderAllCards();
  renderHistoryTable();
  updateSummaryBadges();
  renderIntervalOptions();
  setupChartInteractions();
  let initialMenu = 'dashboard';
  try {
    initialMenu = localStorage.getItem('omnifarm_active_menu') || 'dashboard';
  } catch (e) {}
  switchMenu(initialMenu);

  document.addEventListener('click', (e) => {
    const accDropdown = document.getElementById('account-dropdown');
    const accBtn = document.getElementById('account-profile-btn');
    if (accDropdown && accBtn && !accDropdown.contains(e.target) && !accBtn.contains(e.target)) {
      toggleAccountDropdown(false);
    }

    const notifDropdown = document.getElementById('notif-dropdown');
    const notifBtn = document.getElementById('notif-bell-btn');
    if (notifDropdown && notifBtn && !notifDropdown.contains(e.target) && !notifBtn.contains(e.target)) {
      toggleNotifDropdown(false);
    }

    const intervalWrapper = document.getElementById('system-status-wrapper');
    if (intervalWrapper && !intervalWrapper.contains(e.target)) {
      toggleIntervalDropdown(false);
    }

    const exportWrapper = document.getElementById('export-expand-wrapper');
    if (exportWrapper && !exportWrapper.contains(e.target)) {
      toggleExportMenuExpand(false);
    }
  });

  window.addEventListener('resize', () => {
    if (currentMenu === 'hidroponik') drawPrecisionChart('hidroponik');
    if (currentMenu === 'tanah') drawPrecisionChart('tanah');
    if (typeof renderActiveChartZoom === 'function') renderActiveChartZoom();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const sidebar = document.getElementById('app-sidebar');
    if (sidebar && sidebar.classList.contains('open')) {
      toggleAppSidebar(false);
      return;
    }
    const spModal = document.getElementById('setpoint-modal');
    if (spModal && !spModal.classList.contains('hidden') && typeof closeSetpointModal === 'function') {
      closeSetpointModal();
      return;
    }
    const czModal = document.getElementById('chart-zoom-modal');
    if (czModal && !czModal.classList.contains('hidden') && typeof closeChartZoomModal === 'function') {
      closeChartZoomModal();
      return;
    }
    if (document.querySelector('.twin-fullscreen-active') && typeof exitDigitalTwinFullscreen === 'function') {
      exitDigitalTwinFullscreen();
    }
  });

  await runRealtimeParamTick();
  await loadHistoryFromBackend();
  loadHistoryDatesFromBackend();
  loadHistoryCountFromBackend();

  // Polling real-time 1000ms dengan DOM-diffing; jeda otomatis saat tab tidak aktif agar hemat CPU/baterai
  realtimeTickTimerId = setInterval(() => {
    if (document.visibilityState === 'visible') runRealtimeParamTick();
  }, 1000);
  setInterval(() => {
    if (document.visibilityState === 'visible') loadCentralStateFromBackend();
  }, 4000);
  setInterval(() => {
    if (document.visibilityState === 'visible') {
      if (typeof currentMenu !== 'undefined' && currentMenu === 'dashboard') loadHistoryCountFromBackend();
      if (typeof currentMenu !== 'undefined' && currentMenu === 'riwayat') loadHistoryFromBackend();
    }
  }, 6000);
  setInterval(() => {
    if (document.visibilityState === 'visible' && typeof fetchPlcSetpoints === 'function') {
      fetchPlcSetpoints(false);
    }
  }, 6000);
  sensorCycleTimerId = setInterval(() => {
    if (document.visibilityState === 'visible') {
      loadHistoryFromBackend();
      loadHistoryCountFromBackend();
    }
  }, updateIntervalMinutes * 60000);
};

// ==================== AUTO-HIDE HEADER SETELAH 15 DETIK SAAT DI-SCROLL ====================
let headerAutoHideTimerId = null;

function isAnyHeaderMenuOpen() {
  const ids = ['interval-dropdown', 'notif-dropdown', 'account-dropdown'];
  const hasDropdown = ids.some((id) => {
    const el = document.getElementById(id);
    return el && !el.classList.contains('hidden');
  });
  const sidebar = document.getElementById('app-sidebar');
  return hasDropdown || (sidebar && sidebar.classList.contains('open'));
}

function handleStickyHeaderScroll() {
  const header = document.querySelector('header.command-shell');
  const bar = document.querySelector('.command-bar');
  if (bar) {
    bar.classList.toggle('scrolled', window.scrollY > 12);
  }
  if (!header) return;

  header.classList.remove('header-auto-hidden');
  if (headerAutoHideTimerId) {
    clearTimeout(headerAutoHideTimerId);
    headerAutoHideTimerId = null;
  }

  if (window.scrollY > 24) {
    headerAutoHideTimerId = setTimeout(() => {
      if (window.scrollY > 24 && !isAnyHeaderMenuOpen()) {
        header.classList.add('header-auto-hidden');
      } else if (window.scrollY > 24) {
        handleStickyHeaderScroll();
      }
    }, 15000);
  }
}

window.addEventListener('scroll', handleStickyHeaderScroll, { passive: true });
document.addEventListener('DOMContentLoaded', () => {
  const header = document.querySelector('header.command-shell');
  if (header) {
    header.addEventListener('mouseenter', handleStickyHeaderScroll);
    header.addEventListener('touchstart', handleStickyHeaderScroll, { passive: true });
  }
});

// ==================== MOBILE SETTINGS DRAWER (POJOK KANAN BAWAH) ====================
function syncMobileSettingsDrawer() {
  if (typeof renderIntervalOptions === 'function') {
    renderIntervalOptions(true);
  }

  const deskStatus = document.getElementById('system-status-mobile-label');
  const mobStatus = document.getElementById('mob-sys-status-pill');
  const deskBtn = document.getElementById('system-status-btn');
  if (deskStatus && mobStatus && deskBtn) {
    mobStatus.textContent = deskStatus.textContent;
    const isOnline = !deskBtn.className.includes('#fee2e2');
    mobStatus.className = isOnline
      ? 'px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#dcfce7] text-[#15803d]'
      : 'px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#fee2e2] text-[#dc2626]';
  }

  const deskAnom = document.getElementById('notif-header-summary');
  const mobAnom = document.getElementById('mob-anom-count');
  const mobBadge = document.getElementById('mobile-settings-badge');
  if (deskAnom && mobAnom) {
    mobAnom.textContent = deskAnom.textContent;
    const hasWarn = !deskAnom.textContent.startsWith('0');
    mobAnom.className = hasWarn
      ? 'px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#fee2e2] text-[#dc2626]'
      : 'px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#dcfce7] text-[#15803d]';
    if (mobBadge) mobBadge.classList.toggle('hidden', !hasWarn);
  }

  const deskLang = document.getElementById('lang-toggle-label');
  const mobLang = document.getElementById('mob-lang-label');
  if (deskLang && mobLang) mobLang.textContent = deskLang.textContent;

  const deskEstop = document.getElementById('top-emergency-label');
  const mobEstop = document.getElementById('mob-estop-label');
  if (deskEstop && mobEstop) mobEstop.textContent = deskEstop.textContent;

  if (typeof renderActuatorControlModeUI === 'function') renderActuatorControlModeUI();
}

function toggleMobileSettingsDrawer(forceState) {
  const drawer = document.getElementById('mobile-settings-drawer');
  const backdrop = document.getElementById('mobile-settings-backdrop');
  const fab = document.getElementById('mobile-settings-fab');
  if (!drawer || !backdrop) return;
  const open = typeof forceState === 'boolean' ? forceState : !drawer.classList.contains('open');
  if (open) {
    toggleAppSidebar(false);
    syncMobileSettingsDrawer();
  }
  drawer.classList.toggle('open', open);
  backdrop.classList.toggle('open', open);
  if (fab) fab.classList.toggle('open', open);
}

window.toggleMobileSettingsDrawer = toggleMobileSettingsDrawer;
window.syncMobileSettingsDrawer = syncMobileSettingsDrawer;
window.applyCustomSensorInterval = applyCustomSensorInterval;

window.toggleAppSidebar = toggleAppSidebar;
window.updateDashboardNoteCounter = updateDashboardNoteCounter;
window.saveDashboardLocationNote = saveDashboardLocationNote;
window.loadHistoryCountFromBackend = loadHistoryCountFromBackend;
