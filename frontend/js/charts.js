// ==================== RINGKASAN PERINGATAN, NOTIFIKASI, KARTU, & SEMUA GRAFIK ====================
function toggleNotifDropdown(forceState) {
  const dropdown = document.getElementById('notif-dropdown');
  const btn = document.getElementById('notif-bell-btn');
  if (!dropdown) return;
  const isOpen = dropdown.classList.contains('is-open') && !dropdown.classList.contains('hidden');
  const show = typeof forceState === 'boolean' ? forceState : !isOpen;
  if (show) {
    if (typeof toggleAccountDropdown === 'function') toggleAccountDropdown(false);
    if (typeof toggleIntervalDropdown === 'function') toggleIntervalDropdown(false);
    if (typeof toggleAppSidebar === 'function') toggleAppSidebar(false);
  }
  if (typeof window.setPopoverState === 'function') {
    window.setPopoverState(dropdown, show, btn, null);
  } else {
    dropdown.classList.toggle('hidden', !show);
  }
}

function getSpriteIconId(param) {
  if (param.id === 'tds') return 'ic-flask';
  if (param.id === 'ph_hydro') return 'ic-hydro';
  if (param.id === 'temp_water' || param.id === 'room_temp') return 'ic-temp';
  if (param.id === 'flow_rate') return 'ic-flow';
  if (param.id === 'soil_n' || param.id === 'soil_p' || param.id === 'soil_k') return 'ic-npk';
  if (param.id === 'soil_ph') return 'ic-flask';
  return 'ic-soil';
}

function updateSummaryBadges() {
  const hydroWarns = hydroParams.filter((p) => getParamStatus(p).isWarn);
  const soilWarns = soilParams.filter((p) => getParamStatus(p).isWarn);
  const allWarns = [
    ...hydroWarns.map((p) => ({ ...p, media: 'hidroponik', mediaLabel: 'Hidroponik' })),
    ...soilWarns.map((p) => ({ ...p, media: 'tanah', mediaLabel: 'Tanah' }))
  ];

  const bHydro = document.getElementById('badge-warn-hydro');
  if (bHydro) {
    bHydro.textContent = hydroWarns.length;
    bHydro.classList.toggle('hidden', hydroWarns.length === 0);
  }
  const bSoil = document.getElementById('badge-warn-soil');
  if (bSoil) {
    bSoil.textContent = soilWarns.length;
    bSoil.classList.toggle('hidden', soilWarns.length === 0);
  }

  const bellBadge = document.getElementById('notif-badge-count');
  const headerSummary = document.getElementById('notif-header-summary');
  const listEl = document.getElementById('notif-dropdown-list');

  if (bellBadge) {
    bellBadge.textContent = allWarns.length;
    bellBadge.classList.toggle('hidden', allWarns.length === 0);
  }
  if (headerSummary) {
    headerSummary.textContent = `${allWarns.length} Anomali`;
    headerSummary.className = `px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
      allWarns.length > 0 ? 'btn-grad-red' : 'btn-grad-green'
    }`;
  }

  if (listEl) {
    let nextHtml;
    if (allWarns.length === 0) {
      nextHtml = `
        <div class="p-6 text-center space-y-1">
          <div class="text-xs font-bold text-[#15161a]">Semua Parameter Optimal</div>
          <div class="text-[11px] text-[#7c828f]">Tidak ada parameter di luar ambang batas saat ini.</div>
        </div>
      `;
    } else {
      nextHtml = allWarns
        .map((w) => {
          const isHigh = w.value > w.max;
          return `
            <button type="button" onclick="toggleNotifDropdown(false); switchMenu('${w.media}'); setTimeout(() => scrollToParamChart('${w.id}'), 80);" class="w-full text-left px-3.5 py-2.5 hover:bg-black/[0.03] transition-colors flex items-start justify-between gap-3 cursor-pointer">
              <div class="space-y-0.5 min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${
                    w.media === 'hidroponik' ? 'bg-[#e7f1fa] text-[#2e659c]' : 'bg-[#f4e9df] text-[#7a4e2d]'
                  }">${w.mediaLabel}</span>
                  <span class="text-xs font-extrabold text-[#15161a] truncate">${w.name}</span>
                </div>
                <p class="text-[11px] text-[#7c828f]">
                  ${isHigh ? 'Melebihi batas atas' : 'Di bawah batas bawah'} (${w.min.toFixed(w.decimals)}–${w.max.toFixed(w.decimals)} ${w.unit})
                </p>
              </div>
              <div class="text-right shrink-0">
                <div class="text-xs font-extrabold text-[#ae2c1f] tabular">${w.value.toFixed(w.decimals)} ${w.unit}</div>
                <div class="text-[10px] font-bold text-[#ae2c1f]">${isHigh ? 'Tinggi' : 'Rendah'}</div>
              </div>
            </button>
          `;
        })
        .join('');
    }
    if (listEl._lastHtml !== nextHtml) {
      listEl.innerHTML = nextHtml;
      listEl._lastHtml = nextHtml;
    }
  }
}

function calcParamGaugePct(p) {
  const span = p.max - p.min || 1;
  const lo = p.min - span * 0.35;
  const hi = p.max + span * 0.35;
  return Math.min(96, Math.max(4, ((p.value - lo) / (hi - lo)) * 100));
}

// ==================== KARTU SENSOR IN-PLACE & POP-UP SETPOINT TERINTEGRASI PLC ====================
let sensorCardsMounted = { hydro: false, soil: false };
let activeSetpointModalParamId = null;
let activeChartZoomParamId = null;
let chartZoomPoints = [];
let chartZoomInteractionAttached = false;
const PLC_SYNCED_PARAM_IDS = new Set(['tds', 'ph_hydro', 'flow_rate', 'moist_pot1', 'moist_pot2', 'moist_pot3']);

function findParamWithMedia(paramId) {
  const h = hydroParams.find((p) => p.id === paramId);
  if (h) return { param: h, media: 'hydro' };
  const s = soilParams.find((p) => p.id === paramId);
  if (s) return { param: s, media: 'soil' };
  return null;
}

function buildSensorTileHtml(param) {
  const iconId = getSpriteIconId(param);
  return `
    <div id="tile-card-${param.id}" onclick="scrollToParamChart('${param.id}')" title="Klik kartu untuk melihat grafik ${param.name}" class="sensor-tile">
      <div class="flex items-center justify-between gap-1.5">
        <span class="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 truncate">
          <svg class="ic ic-sm shrink-0"><use href="#${iconId}"/></svg>
          <span class="truncate">${param.name}</span>
        </span>
        <span class="inline-flex items-center gap-1.5 shrink-0">
          <span id="tile-port-${param.id}" class="port-badge is-ok" title="Memeriksa status port sensor...">
            <span class="port-dot"></span><span>Terpasang</span>
          </span>
          <span id="tile-dot-${param.id}" class="w-2 h-2 rounded-full bg-[#6d8e43] shrink-0"></span>
        </span>
      </div>
      <div class="flex items-center justify-between gap-1.5">
        <div class="flex items-baseline gap-1 min-w-0">
          <span id="tile-val-${param.id}" class="text-lg sm:text-xl font-extrabold tracking-tight text-[#15161a] tabular">--</span>
          <span class="text-[10.5px] font-bold text-[#7c828f]">${param.unit}</span>
        </div>
        <button type="button" onclick="openSetpointModal(event, '${param.id}')" title="Ubah setpoint Min & Max ${param.name}" class="tile-sp-btn shrink-0">
          <svg class="w-3 h-3 shrink-0"><use href="#ic-control"/></svg>
          <span>Setpoint</span>
        </button>
      </div>
      <div>
        <div class="range-bar">
          <div class="range-safe"></div>
          <div id="tile-thumb-${param.id}" class="range-thumb" style="left:50%"></div>
        </div>
        <div class="flex justify-between text-[9.5px] font-semibold text-slate-400 mt-1 tabular">
          <span id="tile-min-${param.id}">${param.min}</span>
          <span id="tile-max-${param.id}">${param.max} ${param.unit}</span>
        </div>
      </div>
    </div>
  `;
}

function openSetpointModal(event, paramId) {
  if (event && typeof event.stopPropagation === 'function') {
    event.stopPropagation();
  }
  const found = findParamWithMedia(paramId);
  if (!found) return;
  const param = found.param;
  activeSetpointModalParamId = param.id;

  const modal = document.getElementById('setpoint-modal');
  const iconBox = document.getElementById('sp-modal-icon');
  const titleEl = document.getElementById('sp-modal-title');
  const currentEl = document.getElementById('sp-modal-current');
  const badgeEl = document.getElementById('sp-modal-sync-badge');
  const minLabelEl = document.getElementById('sp-modal-min-label');
  const maxLabelEl = document.getElementById('sp-modal-max-label');
  const minInput = document.getElementById('sp-modal-min');
  const maxInput = document.getElementById('sp-modal-max');
  const flowTargetWrap = document.getElementById('sp-modal-flow-target-wrap');
  const flowTargetInput = document.getElementById('sp-modal-flow-target');
  if (!modal || !minInput || !maxInput) return;

  const isPlcSynced = PLC_SYNCED_PARAM_IDS.has(param.id);
  const iconId = getSpriteIconId(param);
  if (iconBox) {
    iconBox.className = found.media === 'hydro'
      ? 'w-10 h-10 rounded-xl bg-[#eff6ff] border border-blue-200 text-[#2563eb] flex items-center justify-center shrink-0'
      : 'w-10 h-10 rounded-xl bg-[#dcfce7] border border-[#bbf7d0] text-[#16a34a] flex items-center justify-center shrink-0';
    iconBox.innerHTML = `<svg class="ic"><use href="#${iconId}"/></svg>`;
  }
  if (titleEl) titleEl.textContent = `Setpoint ${param.name}`;
  if (currentEl) currentEl.textContent = `Nilai aktual: ${param.value.toFixed(param.decimals)} ${param.unit}`;
  if (badgeEl) {
    badgeEl.textContent = isPlcSynced ? 'Otomatis & Web' : 'Web & Grafik';
    badgeEl.className = isPlcSynced
      ? 'px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#dbeafe] text-[#1d4ed8] border border-blue-200 shrink-0'
      : 'px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-slate-100 text-slate-600 border border-slate-200 shrink-0';
  }
  if (minLabelEl) minLabelEl.textContent = `Minimum (${param.unit})`;
  if (maxLabelEl) maxLabelEl.textContent = `Maksimum (${param.unit})`;

  minInput.step = String(param.step || 'any');
  maxInput.step = String(param.step || 'any');
  minInput.value = param.min;
  maxInput.value = param.max;

  const isFlow = param.id === 'flow_rate';
  if (flowTargetWrap) flowTargetWrap.classList.toggle('hidden', !isFlow);
  if (flowTargetInput) {
    flowTargetInput.required = isFlow;
    if (isFlow) {
      flowTargetInput.value = Number(plcFlowTargetValue || 1.5).toFixed(1);
    }
  }

  modal.classList.remove('hidden');
  modal.classList.add('flex');

  setTimeout(() => {
    const targetFocus = isFlow && flowTargetInput ? flowTargetInput : minInput;
    targetFocus.focus();
    targetFocus.select();
  }, 40);
}

function closeSetpointModal() {
  const modal = document.getElementById('setpoint-modal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
  activeSetpointModalParamId = null;
}

function openSetpointFromChartZoom() {
  if (!activeChartZoomParamId) return;
  openSetpointModal(null, activeChartZoomParamId);
}

async function saveModalSetpoint() {
  if (!activeSetpointModalParamId) return;
  const found = findParamWithMedia(activeSetpointModalParamId);
  if (!found) return;
  const param = found.param;

  const token = typeof getManualSessionToken === 'function'
    ? getManualSessionToken()
    : (typeof getActiveSessionToken === 'function' ? getActiveSessionToken() : '');
  if (!token) {
    showToast('Sesi login tidak ditemukan. Silakan masuk kembali.', 'error');
    return;
  }

  const minEl = document.getElementById('sp-modal-min');
  const maxEl = document.getElementById('sp-modal-max');
  const saveBtn = document.getElementById('sp-modal-save-btn');
  const newMin = minEl ? parseFloat(minEl.value) : NaN;
  const newMax = maxEl ? parseFloat(maxEl.value) : NaN;

  if (!Number.isFinite(newMin) || !Number.isFinite(newMax)) {
    showToast(`Masukkan angka Min dan Max yang valid untuk ${param.name}.`, 'error');
    return;
  }
  if (newMin >= newMax) {
    showToast(`Nilai Minimum pada ${param.name} harus lebih kecil dari Maksimum.`, 'error');
    return;
  }

  const payload = {
    session_token: token,
    thresholds: {
      [param.id]: { min: newMin, max: newMax }
    }
  };
  if (param.id === 'tds') {
    payload.tds_min = newMin;
    payload.tds_max = newMax;
  } else if (param.id === 'ph_hydro') {
    payload.ph_min = newMin;
    payload.ph_max = newMax;
  } else if (param.id === 'flow_rate') {
    const flowEl = document.getElementById('sp-modal-flow-target');
    const flowVal = flowEl ? parseFloat(flowEl.value) : NaN;
    if (!Number.isFinite(flowVal) || flowVal < 0 || flowVal > 20) {
      showToast('Target debit air harus antara 0.0 hingga 20.0 L/mnt.', 'error');
      return;
    }
    payload.flow_target = Number(flowVal.toFixed(2));
  } else if (param.id === 'moist_pot1' || param.id === 'moist_pot2' || param.id === 'moist_pot3') {
    payload.soil_thresholds = { [param.id]: { min: newMin, max: newMax } };
  }

  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = 'Menyimpan...';
  }

  try {
    const res = await fetch('/api/manual-control/setpoints', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));

    if (res.status === 401) {
      showToast('Sesi telah berakhir. Silakan masuk kembali.', 'error');
      if (typeof logoutToLoginPage === 'function') logoutToLoginPage('session_expired');
      return;
    }
    if (!res.ok) {
      showToast(data.detail || `Gagal menyimpan setpoint ${param.name}.`, 'error');
      return;
    }

    param.min = newMin;
    param.max = newMax;
    if (param.id === 'flow_rate' && payload.flow_target !== undefined) {
      plcFlowTargetValue = payload.flow_target;
    }

    closeSetpointModal();
    renderAllCards();
    updateSummaryBadges();
    drawPrecisionChart(found.media === 'hydro' ? 'hidroponik' : 'tanah');
    renderActiveChartZoom();
    if (typeof loadHistoryFromBackend === 'function') {
      loadHistoryFromBackend();
    }

    const rangeTxt = param.id === 'flow_rate' && payload.flow_target !== undefined
      ? `${newMin.toFixed(param.decimals)}–${newMax.toFixed(param.decimals)} ${param.unit}, Target ${payload.flow_target.toFixed(1)} ${param.unit}`
      : `${newMin.toFixed(param.decimals)}–${newMax.toFixed(param.decimals)} ${param.unit}`;
    if (data.plc_warning) {
      showToast(`Setpoint ${param.name} (${rangeTxt}) disimpan ke website, namun kontroler sedang terputus.`, 'info');
    } else {
      showToast(`Setpoint ${param.name} (${rangeTxt}) berhasil disimpan ke sistem.`, 'success');
    }
  } catch (err) {
    showToast('Koneksi ke server terganggu saat menyimpan setpoint.', 'error');
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Simpan Setpoint';
    }
  }
}

function patchSensorTile(param) {
  const card = document.getElementById(`tile-card-${param.id}`);
  if (!card) return;
  const status = getParamStatus(param);
  card.classList.toggle('warn', status.isWarn);

  const valEl = document.getElementById(`tile-val-${param.id}`);
  const dotEl = document.getElementById(`tile-dot-${param.id}`);
  const thumbEl = document.getElementById(`tile-thumb-${param.id}`);
  const minEl = document.getElementById(`tile-min-${param.id}`);
  const maxEl = document.getElementById(`tile-max-${param.id}`);

  if (valEl) {
    valEl.textContent = param.value.toFixed(param.decimals);
    valEl.classList.toggle('text-[#ae2c1f]', status.isWarn);
    valEl.classList.toggle('text-[#15161a]', !status.isWarn);
  }
  if (dotEl) {
    dotEl.classList.toggle('bg-[#ae2c1f]', status.isWarn);
    dotEl.classList.toggle('bg-[#6d8e43]', !status.isWarn);
  }
  if (thumbEl) {
    thumbEl.style.left = `${calcParamGaugePct(param).toFixed(1)}%`;
  }
  if (minEl) minEl.textContent = param.min.toFixed(param.decimals);
  if (maxEl) maxEl.textContent = `${param.max.toFixed(param.decimals)} ${param.unit}`;

  // Patch indikator status deteksi port sensor (dari /api/sensor-health)
  const portEl = document.getElementById(`tile-port-${param.id}`);
  const healthMap = window.latestSensorPortHealth && window.latestSensorPortHealth.sensors;
  const portInfo = healthMap ? healthMap[param.id] : null;
  if (portEl && portInfo) {
    const st = portInfo.status || 'connected';
    const cls = st === 'connected'
      ? 'is-ok'
      : st === 'idle'
        ? 'is-idle'
        : st === 'suspect'
          ? 'is-suspect'
          : 'is-off';
    const nextPortCls = `port-badge ${cls}`;
    const nextPortSig = `${nextPortCls}|${portInfo.label || 'Terpasang'}|${portInfo.d_reg || ''}|${portInfo.reason || ''}`;
    if (portEl._lastPortSig !== nextPortSig) {
      portEl.className = nextPortCls;
      portEl.innerHTML = `<span class="port-dot"></span><span>${portInfo.label || 'Terpasang'}</span>`;
      portEl.title = `${portInfo.d_reg || ''} • ${portInfo.reason || ''}`;
      portEl._lastPortSig = nextPortSig;
    }
    card.classList.toggle('port-disconnected', st === 'disconnected' || st === 'offline');
    card.classList.toggle('port-suspect', st === 'suspect');
  }

  if (activeSetpointModalParamId === param.id) {
    const currentEl = document.getElementById('sp-modal-current');
    if (currentEl) currentEl.textContent = `Nilai aktual: ${param.value.toFixed(param.decimals)} ${param.unit}`;
  }
}

function renderAllCards() {
  const hydroGrid = document.getElementById('hydro-cards-grid');
  if (hydroGrid && !sensorCardsMounted.hydro) {
    hydroGrid.innerHTML = hydroParams.map(buildSensorTileHtml).join('');
    sensorCardsMounted.hydro = true;
  }
  hydroParams.forEach(patchSensorTile);

  const soilGrid = document.getElementById('soil-cards-grid');
  if (soilGrid && !sensorCardsMounted.soil) {
    soilGrid.innerHTML = soilParams.map(buildSensorTileHtml).join('');
    sensorCardsMounted.soil = true;
  }
  soilParams.forEach(patchSensorTile);

  ensureAllChartCardsMounted();
  [...hydroParams, ...soilParams].forEach(patchChartCardHeader);

  if (typeof updateDigitalTwins === 'function') {
    updateDigitalTwins();
  }
}

function scrollToParamChart(paramId) {
  if (typeof exitDigitalTwinFullscreen === 'function') {
    exitDigitalTwinFullscreen();
  }
  const card = document.getElementById(`chart-card-${paramId}`);
  if (!card) return;
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  card.classList.add('highlight');
  setTimeout(() => card.classList.remove('highlight'), 1400);
}

function selectParam(mediaType, paramId) {
  if (mediaType === 'hidroponik') selectedHydroId = paramId;
  else selectedSoilId = paramId;
  scrollToParamChart(paramId);
}

// ==================== SEMUA GRAFIK LANGSUNG DI BAWAH (4 HIDRO + 8 TANAH) ====================
let allChartsMounted = { hydro: false, soil: false };
const multiChartPoints = {};
const multiChartAnimValues = {};
const multiChartAnimFrames = {};
const MULTI_CHART_ANIM_MS = 380;

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function buildMultiChartCardHtml(param, mediaType) {
  const iconId = getSpriteIconId(param);
  const iconColorCls = mediaType === 'hidroponik'
    ? 'bg-[#e7f1fa] border-[#c4dcf2] text-[#2e659c]'
    : 'bg-[#f4e9df] border-[#dfc6b0] text-[#7a4e2d]';

  return `
    <article class="chart-card" id="chart-card-${param.id}" onclick="openChartZoomModal('${param.id}')" title="Klik grafik untuk memperbesar selayar penuh">
      <div class="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-black/[0.06]">
        <div class="flex items-center gap-2.5 min-w-0">
          <div id="cc-icon-${param.id}" class="w-9 h-9 rounded-full border ${iconColorCls} flex items-center justify-center shrink-0">
            <svg class="ic ic-sm"><use href="#${iconId}"/></svg>
          </div>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-1.5">
              <h3 class="text-xs sm:text-[13px] font-extrabold text-[#15161a] truncate">${param.name}</h3>
              <span id="cc-status-${param.id}" class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#f2f7ea] text-[#4a6534] border border-[#c8d8ae]">Normal</span>
            </div>
            <div class="text-[11px] font-semibold text-[#7c828f] mt-0.5 tabular">
              Nilai terkini: <strong id="cc-val-${param.id}" class="text-[#15161a] font-extrabold">-- ${param.unit}</strong>
            </div>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold tabular shrink-0">
          <span id="cc-min-${param.id}" class="px-2.5 py-0.5 rounded-full bg-[#e7f1fa] text-[#2e659c] border border-[#c4dcf2]">Min: ${param.min} ${param.unit}</span>
          <span id="cc-max-${param.id}" class="px-2.5 py-0.5 rounded-full bg-[#fdeceb] text-[#ae2c1f] border border-[#f4c0bb]">Max: ${param.max} ${param.unit}</span>
          <span class="w-7 h-7 rounded-full bg-white/80 border border-black/[0.08] text-[#7c828f] flex items-center justify-center shrink-0" title="Perbesar grafik">
            <svg class="w-3.5 h-3.5"><use href="#ic-expand"/></svg>
          </span>
        </div>
      </div>
      <div id="cc-wrap-${param.id}" class="relative w-full h-[190px] sm:h-[205px] rounded-2xl border border-black/[0.06] bg-white/80 overflow-hidden">
        <canvas id="cc-canvas-${param.id}" class="block w-full h-full cursor-pointer"></canvas>
        <div id="cc-tip-${param.id}" class="hidden pointer-events-none absolute z-10 px-2.5 py-1.5 rounded-xl bg-[#15161a]/95 text-white text-[11px] shadow-lg border border-white/10 whitespace-nowrap"></div>
      </div>
    </article>
  `;
}

function attachMultiChartInteraction(param) {
  const canvas = document.getElementById(`cc-canvas-${param.id}`);
  const tooltip = document.getElementById(`cc-tip-${param.id}`);
  if (!canvas || !tooltip) return;

  const handlePointer = (clientX) => {
    const pts = multiChartPoints[param.id];
    if (!pts || pts.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const relX = clientX - rect.left;

    let nearest = pts[0];
    let minDist = Math.abs(relX - pts[0].x);
    pts.forEach((p) => {
      const d = Math.abs(relX - p.x);
      if (d < minDist) {
        minDist = d;
        nearest = p;
      }
    });

    tooltip.innerHTML = `
      <div class="font-bold text-emerald-300">${param.name} &bull; ${nearest.label}</div>
      <div class="font-extrabold text-white tabular">${nearest.val.toFixed(param.decimals)} ${param.unit}</div>
    `;
    tooltip.classList.remove('hidden');

    const tipW = tooltip.offsetWidth || 120;
    const leftPos = Math.min(Math.max(8, nearest.x - tipW / 2), rect.width - tipW - 8);
    const topPos = Math.max(8, nearest.y - 48);
    tooltip.style.left = `${leftPos}px`;
    tooltip.style.top = `${topPos}px`;
  };

  canvas.addEventListener('mousemove', (e) => handlePointer(e.clientX));
  canvas.addEventListener('touchstart', (e) => {
    if (e.touches && e.touches[0]) handlePointer(e.touches[0].clientX);
  }, { passive: true });
  canvas.addEventListener('mouseleave', () => tooltip.classList.add('hidden'));
  canvas.addEventListener('touchend', () => tooltip.classList.add('hidden'));
}

function ensureAllChartCardsMounted() {
  const hydroGrid = document.getElementById('hydro-all-charts-grid');
  if (hydroGrid && !allChartsMounted.hydro) {
    hydroGrid.innerHTML = hydroParams.map((p) => buildMultiChartCardHtml(p, 'hidroponik')).join('');
    hydroParams.forEach(attachMultiChartInteraction);
    allChartsMounted.hydro = true;
  }

  const soilGrid = document.getElementById('soil-all-charts-grid');
  if (soilGrid && !allChartsMounted.soil) {
    soilGrid.innerHTML = soilParams.map((p) => buildMultiChartCardHtml(p, 'tanah')).join('');
    soilParams.forEach(attachMultiChartInteraction);
    allChartsMounted.soil = true;
  }
}

function patchChartCardHeader(param) {
  const card = document.getElementById(`chart-card-${param.id}`);
  if (!card) return;
  const status = getParamStatus(param);
  card.classList.toggle('warn', status.isWarn);

  const valEl = document.getElementById(`cc-val-${param.id}`);
  const stEl = document.getElementById(`cc-status-${param.id}`);
  const minEl = document.getElementById(`cc-min-${param.id}`);
  const maxEl = document.getElementById(`cc-max-${param.id}`);

  if (valEl) {
    valEl.textContent = `${param.value.toFixed(param.decimals)} ${param.unit}`;
    valEl.classList.toggle('text-[#ae2c1f]', status.isWarn);
    valEl.classList.toggle('text-[#15161a]', !status.isWarn);
  }
  if (stEl) {
    stEl.textContent = status.badgeText;
    stEl.className = `px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
      status.isWarn
        ? 'bg-[#fdeceb] text-[#ae2c1f] border border-[#f4c0bb]'
        : 'bg-[#f2f7ea] text-[#4a6534] border border-[#c8d8ae]'
    }`;
  }
  if (minEl) minEl.textContent = `Min: ${param.min.toFixed(param.decimals)} ${param.unit}`;
  if (maxEl) maxEl.textContent = `Max: ${param.max.toFixed(param.decimals)} ${param.unit}`;
}

function paintParamChartToCanvas(param, values, wrap, canvas, isZoom = false) {
  if (!wrap || !canvas) return [];
  const rect = wrap.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return [];

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pxW = Math.round(rect.width * dpr);
  const pxH = Math.round(rect.height * dpr);
  if (canvas.width !== pxW || canvas.height !== pxH) {
    canvas.width = pxW;
    canvas.height = pxH;
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const w = rect.width;
  const h = rect.height;
  const padLeft = isZoom ? (w < 540 ? 54 : 68) : (w < 440 ? 48 : 56);
  const padRight = isZoom ? 28 : 16;
  const padTop = isZoom ? 28 : 18;
  const padBottom = isZoom ? 38 : 26;
  const plotW = Math.max(40, w - padLeft - padRight);
  const plotH = Math.max(40, h - padTop - padBottom);

  const allNumbers = [...values, param.min, param.max];
  const rawMin = Math.min(...allNumbers);
  const rawMax = Math.max(...allNumbers);
  const span = rawMax - rawMin || 1;
  const yMin = rawMin - span * 0.16;
  const yMax = rawMax + span * 0.16;
  const mapY = (v) => padTop + ((yMax - v) / (yMax - yMin)) * plotH;

  ctx.clearRect(0, 0, w, h);

  // Palette harmonized by media (Hydro cerulean blue vs Soil warm umber)
  const isHydroParam = hydroParams.some((h) => h.id === param.id);
  const seriesLine = isHydroParam ? '#2e659c' : '#8c5a35';
  const seriesFillTop = isHydroParam ? 'rgba(46, 101, 156, 0.22)' : 'rgba(140, 90, 53, 0.20)';
  const seriesFillBot = isHydroParam ? 'rgba(46, 101, 156, 0.01)' : 'rgba(140, 90, 53, 0.01)';
  const safeZoneFill = isHydroParam ? 'rgba(46, 101, 156, 0.065)' : 'rgba(109, 142, 67, 0.08)';

  // Shaded Safe Zone
  const yMaxThresh = mapY(param.max);
  const yMinThresh = mapY(param.min);
  ctx.fillStyle = safeZoneFill;
  ctx.fillRect(padLeft, yMaxThresh, plotW, yMinThresh - yMaxThresh);

  // Horizontal & Vertical Grid Lines + Y-axis Labels
  const gridLines = isZoom ? 6 : 4;
  ctx.font = isZoom ? '600 12px Inter, sans-serif' : '600 10px Inter, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= gridLines; i++) {
    const ratio = i / gridLines;
    const y = padTop + ratio * plotH;
    const val = yMax - ratio * (yMax - yMin);
    ctx.strokeStyle = 'rgba(21, 22, 26, 0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(w - padRight, y);
    ctx.stroke();

    ctx.fillStyle = '#7c828f';
    ctx.fillText(val.toFixed(param.decimals), padLeft - 8, y);
  }

  const vGridCols = isZoom ? 6 : 4;
  ctx.save();
  ctx.strokeStyle = 'rgba(21, 22, 26, 0.035)';
  ctx.lineWidth = 1;
  for (let j = 0; j <= vGridCols; j++) {
    const x = padLeft + (j / vGridCols) * plotW;
    ctx.beginPath();
    ctx.moveTo(x, padTop);
    ctx.lineTo(x, padTop + plotH);
    ctx.stroke();
  }
  ctx.restore();

  // Dashed Max & Min Lines
  ctx.save();
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = isZoom ? 1.8 : 1.3;
  ctx.strokeStyle = '#ae2c1f';
  ctx.beginPath();
  ctx.moveTo(padLeft, yMaxThresh);
  ctx.lineTo(w - padRight, yMaxThresh);
  ctx.stroke();

  ctx.strokeStyle = '#2e659c';
  ctx.beginPath();
  ctx.moveTo(padLeft, yMinThresh);
  ctx.lineTo(w - padRight, yMinThresh);
  ctx.stroke();
  ctx.restore();

  if (isZoom) {
    ctx.font = '700 11px Inter, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#ae2c1f';
    ctx.fillText(`Max ${param.max.toFixed(param.decimals)} ${param.unit}`, w - padRight - 4, yMaxThresh - 4);
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#2e659c';
    ctx.fillText(`Min ${param.min.toFixed(param.decimals)} ${param.unit}`, w - padRight - 4, yMinThresh + 4);
  }

  const pts = values.map((val, idx) => {
    const x = padLeft + (idx / Math.max(1, values.length - 1)) * plotW;
    const y = mapY(val);
    return { x, y, val, label: timeLabels[idx] || '' };
  });

  // Smooth Area Gradient
  if (pts.length > 1) {
    const grad = ctx.createLinearGradient(0, padTop, 0, padTop + plotH);
    grad.addColorStop(0, seriesFillTop);
    grad.addColorStop(1, seriesFillBot);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, padTop + plotH);
    pts.forEach((p, idx) => {
      if (idx === 0) ctx.lineTo(p.x, p.y);
      else {
        const prev = pts[idx - 1];
        const cx = (prev.x + p.x) / 2;
        ctx.bezierCurveTo(cx, prev.y, cx, p.y, p.x, p.y);
      }
    });
    ctx.lineTo(pts[pts.length - 1].x, padTop + plotH);
    ctx.closePath();
    ctx.fill();
  }

  // Smooth Bezier Curve
  ctx.strokeStyle = seriesLine;
  ctx.lineWidth = isZoom ? 3 : 2.3;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  pts.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else {
      const prev = pts[idx - 1];
      const cx = (prev.x + p.x) / 2;
      ctx.bezierCurveTo(cx, prev.y, cx, p.y, p.x, p.y);
    }
  });
  ctx.stroke();

  // Points & X-Axis Labels
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const stepLabel = isZoom ? (w < 540 ? 2 : 1) : (w < 420 ? 4 : 3);
  const dotRadius = isZoom ? 4.8 : 3.4;
  pts.forEach((p, idx) => {
    const isWarnPt = p.val < param.min || p.val > param.max;
    ctx.fillStyle = isWarnPt ? '#ae2c1f' : seriesLine;
    ctx.beginPath();
    ctx.arc(p.x, p.y, dotRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = isZoom ? 2 : 1.5;
    ctx.stroke();

    if (idx % stepLabel === 0 || idx === pts.length - 1) {
      ctx.fillStyle = '#7c828f';
      ctx.font = isZoom ? '600 11.5px Inter, sans-serif' : '600 10px Inter, sans-serif';
      ctx.fillText(p.label, p.x, padTop + plotH + (isZoom ? 10 : 7));
    }
  });

  return pts;
}

function paintSingleParamChart(param, values) {
  const wrap = document.getElementById(`cc-wrap-${param.id}`);
  const canvas = document.getElementById(`cc-canvas-${param.id}`);
  if (!wrap || !canvas) return;
  multiChartPoints[param.id] = paintParamChartToCanvas(param, values, wrap, canvas, false);
}

// ==================== POP-UP ZOOM GRAFIK SELAYAR PENUH ====================
function attachChartZoomInteraction() {
  if (chartZoomInteractionAttached) return;
  const canvas = document.getElementById('cz-canvas');
  const tooltip = document.getElementById('cz-tip');
  if (!canvas || !tooltip) return;

  const handlePointer = (clientX) => {
    if (!activeChartZoomParamId || !chartZoomPoints.length) return;
    const found = findParamWithMedia(activeChartZoomParamId);
    if (!found) return;
    const param = found.param;
    const rect = canvas.getBoundingClientRect();
    const relX = clientX - rect.left;

    let nearest = chartZoomPoints[0];
    let minDist = Math.abs(relX - chartZoomPoints[0].x);
    chartZoomPoints.forEach((p) => {
      const d = Math.abs(relX - p.x);
      if (d < minDist) {
        minDist = d;
        nearest = p;
      }
    });

    tooltip.innerHTML = `
      <div class="font-bold text-emerald-300">${param.name} &bull; ${nearest.label}</div>
      <div class="font-extrabold text-white text-sm tabular">${nearest.val.toFixed(param.decimals)} ${param.unit}</div>
    `;
    tooltip.classList.remove('hidden');

    const tipW = tooltip.offsetWidth || 140;
    const leftPos = Math.min(Math.max(10, nearest.x - tipW / 2), rect.width - tipW - 10);
    const topPos = Math.max(10, nearest.y - 58);
    tooltip.style.left = `${leftPos}px`;
    tooltip.style.top = `${topPos}px`;
  };

  canvas.addEventListener('mousemove', (e) => handlePointer(e.clientX));
  canvas.addEventListener('touchstart', (e) => {
    if (e.touches && e.touches[0]) handlePointer(e.touches[0].clientX);
  }, { passive: true });
  canvas.addEventListener('mouseleave', () => tooltip.classList.add('hidden'));
  canvas.addEventListener('touchend', () => tooltip.classList.add('hidden'));
  chartZoomInteractionAttached = true;
}

function renderActiveChartZoom() {
  if (!activeChartZoomParamId) return;
  const found = findParamWithMedia(activeChartZoomParamId);
  if (!found) return;
  const param = found.param;
  const status = getParamStatus(param);

  const iconEl = document.getElementById('cz-icon');
  const titleEl = document.getElementById('cz-title');
  const statusEl = document.getElementById('cz-status');
  const valEl = document.getElementById('cz-val');
  const minEl = document.getElementById('cz-min');
  const maxEl = document.getElementById('cz-max');
  const wrap = document.getElementById('cz-wrap');
  const canvas = document.getElementById('cz-canvas');

  if (iconEl) {
    iconEl.className = found.media === 'hydro'
      ? 'w-10 h-10 rounded-xl border bg-[#dbeafe] border-blue-200 text-[#2563eb] flex items-center justify-center shrink-0'
      : 'w-10 h-10 rounded-xl border bg-[#dcfce7] border-[#bbf7d0] text-[#16a34a] flex items-center justify-center shrink-0';
    iconEl.innerHTML = `<svg class="ic"><use href="#${getSpriteIconId(param)}"/></svg>`;
  }
  if (titleEl) titleEl.textContent = `Grafik ${param.name}`;
  if (statusEl) {
    statusEl.textContent = status.badgeText;
    statusEl.className = `px-2 py-0.5 rounded-md text-[10.5px] font-bold ${
      status.isWarn
        ? 'bg-[#fee2e2] text-[#dc2626] border border-red-200'
        : 'bg-[#dcfce7] text-[#15803d] border border-[#bbf7d0]'
    }`;
  }
  if (valEl) {
    valEl.textContent = `${param.value.toFixed(param.decimals)} ${param.unit}`;
    valEl.classList.toggle('text-[#dc2626]', status.isWarn);
    valEl.classList.toggle('text-slate-900', !status.isWarn);
  }
  if (minEl) minEl.textContent = `Min: ${param.min.toFixed(param.decimals)} ${param.unit}`;
  if (maxEl) maxEl.textContent = `Max: ${param.max.toFixed(param.decimals)} ${param.unit}`;

  const vals = (Array.isArray(param.history) ? param.history : [param.value]).map(Number);
  if (vals.length === 0) vals.push(Number(param.value) || 0);
  if (wrap && canvas) {
    chartZoomPoints = paintParamChartToCanvas(param, vals, wrap, canvas, true);
  }
}

function openChartZoomModal(paramId) {
  const found = findParamWithMedia(paramId);
  if (!found) return;
  activeChartZoomParamId = found.param.id;
  attachChartZoomInteraction();

  const modal = document.getElementById('chart-zoom-modal');
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.classList.add('flex');
  document.body.style.overflow = 'hidden';

  requestAnimationFrame(() => {
    renderActiveChartZoom();
  });
}

function closeChartZoomModal() {
  const modal = document.getElementById('chart-zoom-modal');
  const tooltip = document.getElementById('cz-tip');
  if (tooltip) tooltip.classList.add('hidden');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
  activeChartZoomParamId = null;
  chartZoomPoints = [];
  if (!document.querySelector('.twin-fullscreen-active')) {
    document.body.style.overflow = '';
  }
}

function drawSingleParamChartAnimated(param) {
  const targetValues = (Array.isArray(param.history) ? param.history : [param.value]).map(Number);
  if (targetValues.length === 0) targetValues.push(Number(param.value) || 0);

  if (multiChartAnimFrames[param.id]) {
    cancelAnimationFrame(multiChartAnimFrames[param.id]);
    multiChartAnimFrames[param.id] = null;
  }

  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const prev = multiChartAnimValues[param.id];
  const canAnim = !reduceMotion && Array.isArray(prev) && prev.length === targetValues.length;

  if (!canAnim) {
    multiChartAnimValues[param.id] = targetValues.slice();
    paintSingleParamChart(param, targetValues);
    return;
  }

  const unchanged = targetValues.every((v, i) => Math.abs(v - prev[i]) < 0.0001);
  if (unchanged) {
    const wrap = document.getElementById(`cc-wrap-${param.id}`);
    const sig = `${param.min}|${param.max}|${wrap ? wrap.clientWidth : 0}x${wrap ? wrap.clientHeight : 0}|${timeLabels.join(',')}`;
    if (wrap && wrap._lastPaintSig === sig) {
      return;
    }
    paintSingleParamChart(param, targetValues);
    if (wrap) wrap._lastPaintSig = sig;
    return;
  }

  const startVals = prev.slice();
  const startTime = performance.now();
  const step = (now) => {
    const progress = Math.min(1, (now - startTime) / MULTI_CHART_ANIM_MS);
    const eased = easeOutCubic(progress);
    const frameVals = targetValues.map((v, i) => startVals[i] + (v - startVals[i]) * eased);
    multiChartAnimValues[param.id] = frameVals;
    paintSingleParamChart(param, frameVals);

    if (progress < 1) {
      multiChartAnimFrames[param.id] = requestAnimationFrame(step);
    } else {
      multiChartAnimValues[param.id] = targetValues.slice();
      paintSingleParamChart(param, targetValues);
      multiChartAnimFrames[param.id] = null;
    }
  };
  multiChartAnimFrames[param.id] = requestAnimationFrame(step);
}

function drawPrecisionChart(mediaType) {
  ensureAllChartCardsMounted();
  const list = mediaType === 'hidroponik' ? hydroParams : soilParams;
  list.forEach((p) => {
    patchChartCardHeader(p);
    drawSingleParamChartAnimated(p);
  });
  if (activeChartZoomParamId) {
    renderActiveChartZoom();
  }
}

function setupChartInteractions() {
  ensureAllChartCardsMounted();
  attachChartZoomInteraction();
}

// ==================== DASHBOARD RINGKASAN & STATUS SENSOR ====================
let totalHistoryLogCount = null;
let activeDashboardSubtab = 'summary';

function switchDashboardSubtab(tab) {
  activeDashboardSubtab = tab === 'analytics' ? 'analytics' : 'summary';
  const btnSum = document.getElementById('dash-tab-summary');
  const btnAna = document.getElementById('dash-tab-analytics');
  const panelSum = document.getElementById('dash-panel-summary');
  const panelAna = document.getElementById('dash-panel-analytics');

  if (btnSum) {
    btnSum.className = activeDashboardSubtab === 'summary'
      ? 'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-extrabold bg-[#dcfce7] text-[#15803d] cursor-pointer transition-colors'
      : 'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer transition-colors';
  }
  if (btnAna) {
    btnAna.className = activeDashboardSubtab === 'analytics'
      ? 'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-extrabold bg-[#dcfce7] text-[#15803d] cursor-pointer transition-colors'
      : 'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer transition-colors';
  }
  if (panelSum) panelSum.classList.toggle('hidden', activeDashboardSubtab !== 'summary');
  if (panelAna) panelAna.classList.toggle('hidden', activeDashboardSubtab !== 'analytics');
  updateDashboardOverview();
}

function updateDashboardOverview() {
  const allParams = [...hydroParams, ...soilParams];
  const hydroWarns = hydroParams.filter((p) => getParamStatus(p).isWarn);
  const soilWarns = soilParams.filter((p) => getParamStatus(p).isWarn);
  const hydroOkCount = hydroParams.length - hydroWarns.length;
  const soilOkCount = soilParams.length - soilWarns.length;
  const totalWarns = hydroWarns.length + soilWarns.length;
  const totalOk = allParams.length - totalWarns;

  const mState = typeof manualControlState !== 'undefined' ? manualControlState : null;
  const isConnected = mState ? mState.connected === true : (typeof lastKnownPlcConnection === 'boolean' ? lastKnownPlcConnection : false);
  const summary = (mState && mState.summary) || { total_active: 0, hydro_active: 0, soil_active: 0 };
  const safety = (mState && mState.safety) || {};
  const lightItem = mState && Array.isArray(mState.lampu) ? mState.lampu.find((x) => x.id === 'grow_light') : null;
  const lightOn = !!(isConnected && lightItem && lightItem.actual_on);

  const elTotal = document.getElementById('dash-kpi-total-sensors');
  const elOpt = document.getElementById('dash-kpi-optimal');
  const elAct = document.getElementById('dash-kpi-actuators');
  const elLight = document.getElementById('dash-kpi-light');
  const elLightDesc = document.getElementById('dash-kpi-light-desc');
  const elLogs = document.getElementById('dash-kpi-logs');

  if (elTotal) elTotal.textContent = String(allParams.length);
  const portHealth = window.latestSensorPortHealth;
  const portsDesc = document.getElementById('dash-kpi-ports-desc');
  if (portsDesc && portHealth && portHealth.summary) {
    const sm = portHealth.summary;
    const okP = (sm.connected || 0) + (sm.idle || 0);
    const badP = (sm.disconnected || 0) + (sm.offline || 0);
    const suspP = sm.suspect || 0;
    let nextDesc = 'Seluruh port sensor Hidroponik dan Tanah terdeteksi terpasang';
    if (!portHealth.plc_connected) {
      nextDesc = 'Menunggu koneksi PLC untuk mendeteksi port sensor';
    } else if (badP > 0) {
      const badNames = allParams
        .filter((p) => {
          const info = portHealth.sensors && portHealth.sensors[p.id];
          return info && (info.status === 'disconnected' || info.status === 'offline');
        })
        .map((p) => p.name);
      nextDesc = `Periksa port sensor: ${badNames.join(', ')}`;
    } else if (suspP > 0) {
      nextDesc = `${okP} sensor terpasang normal, ${suspP} perlu pemeriksaan port`;
    }
    if (portsDesc.textContent !== nextDesc) {
      portsDesc.textContent = nextDesc;
    }
  }
  if (elOpt) elOpt.textContent = `${totalOk} / ${allParams.length}`;
  if (elAct) elAct.textContent = isConnected ? `${summary.total_active}` : '--';
  if (elLight) {
    elLight.textContent = isConnected ? (lightOn ? 'NYALA' : 'MATI') : '--';
    elLight.className = `text-2xl sm:text-3xl font-extrabold tabular tracking-tight ${lightOn ? 'text-[#5f339a]' : 'text-[#7c828f]'}`;
  }
  if (elLightDesc) {
    elLightDesc.textContent = !isConnected
      ? 'Menunggu koneksi sistem untuk membaca status Grow Light'
      : lightOn
        ? (lightItem.manual_on ? 'Pencahayaan tanaman menyala (mode manual)' : 'Pencahayaan tanaman menyala (mode otomatis)')
        : 'Pencahayaan tanaman sedang dalam posisi standby';
  }
  if (elLogs && totalHistoryLogCount !== null) {
    elLogs.textContent = Number(totalHistoryLogCount).toLocaleString('id-ID');
  }

  // Flag pills
  const setText = (id, val) => { const e = document.getElementById(id); if (e) e.textContent = val; };
  setText('dash-flag-hydro-ok', String(hydroOkCount));
  setText('dash-flag-hydro-warn', String(hydroWarns.length));
  setText('dash-flag-soil-ok', String(soilOkCount));
  setText('dash-flag-soil-warn', String(soilWarns.length));
  setText('dash-flag-hydro-act', String(summary.hydro_active || 0));
  setText('dash-flag-soil-act', String(summary.soil_active || 0));
  setText('dash-flag-light', isConnected ? (lightOn ? 'Menyala' : 'Standby') : '--');
  setText('dash-flag-tank', isConnected ? (safety.float_switch ? 'Rendah' : 'Normal') : '--');
  setText('dash-flag-summary', totalWarns > 0 ? `${totalWarns} parameter perlu perhatian` : 'Semua parameter dalam batas optimal');
  const hwEl = document.getElementById('dash-flag-hydro-warn');
  if (hwEl) hwEl.classList.toggle('is-warn', hydroWarns.length > 0);
  const swEl = document.getElementById('dash-flag-soil-warn');
  if (swEl) swEl.classList.toggle('is-warn', soilWarns.length > 0);
  const tkEl = document.getElementById('dash-flag-tank');
  if (tkEl) tkEl.classList.toggle('is-warn', !!(isConnected && safety.float_switch));

  // Account & Sync card
  if (typeof currentUser !== 'undefined' && currentUser) {
    setText('dash-user-name', currentUser.name || currentUser.username || 'Pengguna');
    setText('dash-user-role', String(currentUser.role || 'operator').toUpperCase());
    setText('dash-user-division', currentUser.division || 'Monitoring Hidroponik & Tanah');
  }
  setText('dash-anomaly-count', `${totalWarns} parameter`);
  const anomEl = document.getElementById('dash-anomaly-count');
  if (anomEl) {
    anomEl.className = `text-xs font-extrabold tabular shrink-0 ${totalWarns > 0 ? 'text-[#ae2c1f]' : 'text-[#4a6534]'}`;
  }
  setText('dash-last-sync', mState && mState.timestamp ? mState.timestamp.slice(11, 19) : new Date().toTimeString().slice(0, 8));
  const sysEl = document.getElementById('dash-system-status');
  if (sysEl) {
    sysEl.textContent = isConnected ? 'Terhubung' : 'Terputus';
    sysEl.className = isConnected
      ? 'px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-[#f2f7ea] text-[#4a6534] border border-[#c8d8ae] shrink-0'
      : 'px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-[#fdeceb] text-[#ae2c1f] border border-[#f4c0bb] shrink-0';
  }

  // Analytics quick rows (when visible)
  const buildRow = (p, mediaKey) => {
    const st = getParamStatus(p);
    const extraTarget = p.id === 'flow_rate' ? ` &bull; Target ${Number(plcFlowTargetValue || 1.5).toFixed(1)} ${p.unit}` : '';
    return `
      <div class="py-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50/70 px-1.5 rounded-lg transition-colors" onclick="switchMenu('${mediaKey}'); setTimeout(() => scrollToParamChart('${p.id}'), 80);">
        <div class="min-w-0">
          <div class="text-xs font-extrabold text-slate-900 truncate">${p.name}</div>
          <div class="text-[11px] font-semibold text-slate-500 tabular">Setpoint: ${p.min.toFixed(p.decimals)} – ${p.max.toFixed(p.decimals)} ${p.unit}${extraTarget}</div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <span class="text-sm font-extrabold tabular ${st.isWarn ? 'text-[#dc2626]' : 'text-slate-900'}">${p.value.toFixed(p.decimals)} ${p.unit}</span>
          <span class="px-2 py-0.5 rounded-md text-[10px] font-bold ${st.isWarn ? 'bg-[#fee2e2] text-[#dc2626]' : 'bg-[#dcfce7] text-[#15803d]'}">${st.badgeText}</span>
        </div>
      </div>
    `;
  };
  const anaHydro = document.getElementById('dash-analytics-hydro');
  if (anaHydro && activeDashboardSubtab === 'analytics') {
    const hHtml = hydroParams.map((p) => buildRow(p, 'hidroponik')).join('');
    if (anaHydro._lastHtml !== hHtml) { anaHydro.innerHTML = hHtml; anaHydro._lastHtml = hHtml; }
  }
  const anaSoil = document.getElementById('dash-analytics-soil');
  if (anaSoil && activeDashboardSubtab === 'analytics') {
    const sHtml = soilParams.map((p) => buildRow(p, 'tanah')).join('');
    if (anaSoil._lastHtml !== sHtml) { anaSoil.innerHTML = sHtml; anaSoil._lastHtml = sHtml; }
  }

  // Prioritas Perhatian & Status Aktuator (Dashboard Card)
  const priorityEl = document.getElementById('dash-priority-params');
  if (priorityEl) {
    const warnItems = [
      ...hydroWarns.map((p) => ({ p, mediaKey: 'hidroponik', mediaLabel: 'Hidroponik' })),
      ...soilWarns.map((p) => ({ p, mediaKey: 'tanah', mediaLabel: 'Tanah' }))
    ];
    let pHtml;
    if (warnItems.length > 0) {
      pHtml = warnItems.map(({ p, mediaKey, mediaLabel }) => {
        const st = getParamStatus(p);
        const mediaPill = mediaKey === 'hidroponik'
          ? 'bg-[#e7f1fa] text-[#2e659c] border-[#c4dcf2]'
          : 'bg-[#f4e9df] text-[#7a4e2d] border-[#dfc6b0]';
        return `
          <button type="button" onclick="switchMenu('${mediaKey}'); setTimeout(() => scrollToParamChart('${p.id}'), 80);" class="priority-alert-item w-full text-left flex items-center justify-between gap-3 cursor-pointer">
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="text-xs font-extrabold text-[#15161a] truncate">${p.name}</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${mediaPill} shrink-0">${mediaLabel}</span>
              </div>
              <div class="text-[11px] font-medium text-[#7c828f] tabular mt-0.5">Setpoint: ${p.min.toFixed(p.decimals)} – ${p.max.toFixed(p.decimals)} ${p.unit}</div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <span class="text-xs sm:text-sm font-extrabold text-[#ae2c1f] tabular">${p.value.toFixed(p.decimals)} ${p.unit}</span>
              <span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold btn-grad-red shrink-0">${st.badgeText}</span>
            </div>
          </button>
        `;
      }).join('');
    } else {
      const highlightIds = ['ph_hydro', 'tds', 'temp_water', 'moist_pot1'];
      const highlights = highlightIds
        .map((id) => {
          const hp = hydroParams.find((x) => x.id === id);
          if (hp) return { p: hp, mediaKey: 'hidroponik' };
          const sp = soilParams.find((x) => x.id === id);
          if (sp) return { p: sp, mediaKey: 'tanah' };
          return null;
        })
        .filter(Boolean);
      pHtml = `
        <div class="rounded-2xl border border-[#c8d8ae] bg-[#f2f7ea]/85 px-3.5 py-2.5 flex items-center justify-between gap-2">
          <span class="text-xs font-bold text-[#4a6534]">Semua ${allParams.length} parameter berada dalam rentang setpoint optimal.</span>
          <span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold btn-grad-green shrink-0">Optimal</span>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
          ${highlights.map(({ p, mediaKey }) => `
            <button type="button" onclick="switchMenu('${mediaKey}'); setTimeout(() => scrollToParamChart('${p.id}'), 80);" class="text-left rounded-2xl border border-black/[0.06] bg-white/75 hover:bg-white px-3 py-2 transition-colors cursor-pointer">
              <div class="text-[10px] font-bold text-[#7c828f] truncate">${p.name}</div>
              <div class="text-sm font-extrabold text-[#15161a] tabular mt-0.5">${p.value.toFixed(p.decimals)} <span class="text-[10px] font-semibold text-[#7c828f]">${p.unit}</span></div>
            </button>
          `).join('')}
        </div>
      `;
    }
    if (priorityEl._lastHtml !== pHtml) {
      priorityEl.innerHTML = pHtml;
      priorityEl._lastHtml = pHtml;
    }
  }

  const actuatorsEl = document.getElementById('dash-active-actuators');
  if (actuatorsEl) {
    if (!isConnected) {
      actuatorsEl.innerHTML = `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-bold border border-slate-200">
          Menunggu koneksi sistem untuk membaca status aktuator
        </span>
      `;
    } else {
      const allActuators = [
        ...(mState && Array.isArray(mState.hidroponik) ? mState.hidroponik.map((a) => ({ ...a, mediaKey: 'hidroponik' })) : []),
        ...(mState && Array.isArray(mState.tanah) ? mState.tanah.map((a) => ({ ...a, mediaKey: 'tanah' })) : []),
        ...(mState && Array.isArray(mState.lampu) ? mState.lampu.map((a) => ({ ...a, mediaKey: 'hidroponik' })) : [])
      ];
      const activeList = allActuators.filter((a) => a.actual_on || a.manual_on);
      const emergencyOn = !!(mState && mState.modes && mState.modes.system_emergency_off);
      const tankLow = !!(safety && safety.float_switch);

      const chips = [];
      chips.push(
        emergencyOn
          ? `<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fdeceb] text-[#ae2c1f] border border-[#f4c0bb] text-[11px] font-extrabold"><span class="w-2 h-2 rounded-full bg-[#ae2c1f]"></span><span>Emergency Stop: AKTIF</span></span>`
          : `<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/80 text-[#525763] border border-black/[0.07] text-[11px] font-bold"><span class="w-2 h-2 rounded-full bg-[#6d8e43]"></span><span>Keamanan: Normal</span></span>`
      );
      chips.push(
        tankLow
          ? `<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fef3e7] text-[#b85a1c] border border-[#f5c8a2] text-[11px] font-extrabold"><span class="w-2 h-2 rounded-full bg-[#e57d34]"></span><span>Tangki Nutrisi: Rendah</span></span>`
          : `<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/80 text-[#525763] border border-black/[0.07] text-[11px] font-bold"><span class="w-2 h-2 rounded-full bg-[#6d8e43]"></span><span>Tangki Nutrisi: Normal</span></span>`
      );

      if (activeList.length === 0) {
        chips.push(`<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/75 text-[#7c828f] border border-black/[0.06] text-[11px] font-semibold"><span class="w-2 h-2 rounded-full bg-slate-300"></span><span>Semua aktuator standby</span></span>`);
      } else {
        activeList.forEach((a) => {
          const label = a.label || a.name || a.id;
          const modeTxt = a.manual_on ? 'Manual' : 'Otomatis';
          const dotColor = a.mediaKey === 'tanah' ? 'bg-[#8c5a35]' : 'bg-[#2e659c]';
          chips.push(`
            <button type="button" onclick="switchMenu('${a.mediaKey}')" class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/85 hover:bg-white text-[#15161a] border border-black/[0.08] text-[11px] font-bold transition-colors cursor-pointer">
              <span class="w-2 h-2 rounded-full ${dotColor} shrink-0"></span>
              <span>${label}</span>
              <span class="text-[10px] font-semibold text-[#7c828f]">(${modeTxt})</span>
            </button>
          `);
        });
      }
      const aHtml = chips.join('');
      if (actuatorsEl._lastHtml !== aHtml) {
        actuatorsEl.innerHTML = aHtml;
        actuatorsEl._lastHtml = aHtml;
      }
    }
  }
}

// ==================== KOMPATIBILITAS SETPOINT ====================
let plcFlowTargetValue = 1.5;

function renderSetpointForms() {
  renderAllCards();
}

window.scrollToParamChart = scrollToParamChart;
window.openSetpointModal = openSetpointModal;
window.closeSetpointModal = closeSetpointModal;
window.openSetpointFromChartZoom = openSetpointFromChartZoom;
window.saveModalSetpoint = saveModalSetpoint;
window.openChartZoomModal = openChartZoomModal;
window.closeChartZoomModal = closeChartZoomModal;
window.renderActiveChartZoom = renderActiveChartZoom;
window.switchDashboardSubtab = switchDashboardSubtab;
window.updateDashboardOverview = updateDashboardOverview;
window.renderSetpointForms = renderSetpointForms;
window.renderSettingsForms = renderSetpointForms;
