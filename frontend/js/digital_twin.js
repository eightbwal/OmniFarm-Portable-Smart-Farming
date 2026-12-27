// ==================== LIVE DIGITAL TWIN ENGINE (100% DATA AKTUAL PLC) ====================
let dtPlantsMounted = false;
let dtQuickControlsMounted = { hydro: false, soil: false };

function mountDigitalTwinHydroPlants() {
  if (dtPlantsMounted) return;
  const layer = document.getElementById('dt-hydro-plants');
  if (!layer) return;
  const tiers = [
    { y: 92,  xs: [148, 268, 388, 508, 628] },
    { y: 152, xs: [168, 288, 408, 528, 648] },
    { y: 212, xs: [148, 268, 388, 508, 628] },
    { y: 272, xs: [168, 288, 408, 528, 648] }
  ];
  let out = '';
  let idx = 0;
  tiers.forEach((tier) => {
    tier.xs.forEach((x) => {
      const delay = ((idx % 5) * 0.42).toFixed(2);
      out += `
        <g transform="translate(${x}, ${tier.y})">
          <path d="M-8 0 H8 L6 10 H-6 Z" fill="#475569" opacity="0.82"/>
          <path d="M-3 10 Q-5 15 -2 18 M0 10 Q0 16 1 19 M3 10 Q5 15 3 18" stroke="#cbd5e1" stroke-width="1" fill="none"/>
          <g class="botanical-plant" style="animation-delay:${delay}s">
            <path d="M0 0 C-1 -10 -1 -18 0 -26" stroke="#4a6534" stroke-width="2.2" stroke-linecap="round" fill="none"/>
            <path d="M-1 -8 C-16 -10 -21 -21 -13 -27 C-6 -25 -2 -16 -1 -8 Z" fill="#6d8e43"/>
            <path d="M1 -10 C16 -12 21 -23 13 -29 C6 -27 2 -18 1 -10 Z" fill="#82a54b"/>
            <path d="M0 -17 C-9 -27 -5 -36 2 -33 C9 -30 7 -22 0 -17 Z" fill="#9bc05c"/>
          </g>
        </g>`;
      idx++;
    });
  });
  layer.innerHTML = out;
  dtPlantsMounted = true;
}

const DT_HYDRO_QUICK_SPECS = [
  { id: 'ab_mix', name: 'Pompa AB Mix', subLabel: 'Nutrisi Larutan', icon: 'ic-pump', tone: 'green' },
  { id: 'ph_up', name: 'Pompa pH Up', subLabel: 'Penaik pH', icon: 'ic-flask', tone: 'blue' },
  { id: 'ph_down', name: 'Pompa pH Down', subLabel: 'Penurun pH', icon: 'ic-flask', tone: 'amber' },
  { id: 'pengenceran', name: 'Pompa Pengenceran', subLabel: 'Air Tawar', icon: 'ic-hydro', tone: 'blue' },
  { id: 'grow_light', name: 'Lampu Grow Light', subLabel: 'Pencahayaan', icon: 'ic-light', tone: 'purple' }
];

const DT_SOIL_QUICK_SPECS = [
  { id: 'valve_pot1', name: 'Valve Pot 1', subLabel: 'Irigasi Pot 1', icon: 'ic-valve', tone: 'soil', paramId: 'moist_pot1' },
  { id: 'valve_pot2', name: 'Valve Pot 2', subLabel: 'Irigasi Pot 2', icon: 'ic-valve', tone: 'soil', paramId: 'moist_pot2' },
  { id: 'valve_pot3', name: 'Valve Pot 3', subLabel: 'Irigasi Pot 3', icon: 'ic-valve', tone: 'soil', paramId: 'moist_pot3' },
  { id: 'soil_pump', name: 'Pompa Utama Tanah', subLabel: 'Pompa Irigasi', icon: 'ic-pump', tone: 'soil', paramId: null },
  { id: 'grow_light', name: 'Lampu Grow Light', subLabel: 'Pencahayaan', icon: 'ic-light', tone: 'purple', paramId: null }
];

function buildQuickActuatorRowHtml(spec, scope) {
  const key = `${scope}-${spec.id}`;
  const scheduleBtn = spec.id === 'grow_light'
    ? `<button type="button" onclick="openGrowLightScheduleModal()" title="Atur Jam Nyala Grow Light" aria-label="Atur Jam Nyala Grow Light" class="w-8 h-8 rounded-full border border-[#d6c2ee] bg-[#f3ecfa] hover:bg-[#e7daf6] text-[#5f339a] flex items-center justify-center shrink-0 transition-colors cursor-pointer">
        <svg class="ic ic-sm"><use href="#ic-clock"/></svg>
      </button>`
    : '';
  return `
    <div id="dt-qrow-${key}" class="quick-act-row" data-state="off" data-on="false" data-tone="${spec.tone}">
      <div class="flex items-center gap-2.5 min-w-0">
        <div class="quick-act-icon">
          <svg class="ic ic-sm"><use href="#${spec.icon}"/></svg>
        </div>
        <div class="min-w-0">
          <div class="text-xs font-extrabold text-[#15161a] truncate">${spec.name}</div>
          <div id="dt-qsub-${key}" class="flex items-center gap-1.5 text-[10.5px] font-semibold text-[#7c828f] truncate tabular mt-0.5">
            <span class="truncate">${spec.subLabel}</span>
            <span class="act-mode-chip is-off">Standby</span>
          </div>
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        ${scheduleBtn}
        <button type="button" id="dt-qbtn-${key}" role="switch" aria-checked="false" aria-label="${spec.name}" data-on="false" data-state="off" data-tone="${spec.tone}" onclick="handleActuatorToggleClick('${spec.id}')" class="quick-switch-btn">
          <span class="quick-switch-knob"></span>
        </button>
      </div>
    </div>
  `;
}

function ensureQuickControlsMounted() {
  const hydroBox = document.getElementById('hydro-quick-controls');
  if (hydroBox && !dtQuickControlsMounted.hydro) {
    hydroBox.innerHTML = DT_HYDRO_QUICK_SPECS.map((s) => buildQuickActuatorRowHtml(s, 'hydro')).join('');
    dtQuickControlsMounted.hydro = true;
  }
  const soilBox = document.getElementById('soil-quick-controls');
  if (soilBox && !dtQuickControlsMounted.soil) {
    soilBox.innerHTML = DT_SOIL_QUICK_SPECS.map((s) => buildQuickActuatorRowHtml(s, 'soil')).join('');
    dtQuickControlsMounted.soil = true;
  }
}

function findManualItem(state, id) {
  if (!state) return null;
  const all = [
    ...(state.hidroponik || []),
    ...(state.tanah || []),
    ...(state.lampu || [])
  ];
  return all.find((x) => x.id === id) || null;
}

function patchQuickControlRow(spec, scope, item, isConnected, emergencyStop) {
  const key = `${scope}-${spec.id}`;
  const row = document.getElementById(`dt-qrow-${key}`);
  const sub = document.getElementById(`dt-qsub-${key}`);
  const btn = document.getElementById(`dt-qbtn-${key}`);
  if (!row || !btn) return;

  const isPending = typeof pendingActuators !== 'undefined' && pendingActuators.has(spec.id);
  const pendingObj = isPending ? pendingActuators.get(spec.id) : null;

  let visualState = item ? (item.state_code || 'off') : (isConnected ? 'off' : 'offline');
  if (isPending) {
    visualState = pendingObj.targetOn ? 'pending_on' : 'pending_off';
  }
  const switchOn = isPending
    ? pendingObj.targetOn
    : !!(item && (item.actual_on || item.manual_on));

  row.setAttribute('data-state', visualState);
  row.setAttribute('data-on', switchOn ? 'true' : 'false');
  btn.setAttribute('data-state', visualState);
  btn.setAttribute('data-on', switchOn ? 'true' : 'false');
  btn.setAttribute('aria-checked', switchOn ? 'true' : 'false');
  btn.disabled = !isConnected || isPending || (emergencyStop && !switchOn);

  if (sub) {
    let statusText = 'Standby';
    let chipCls = 'is-off';
    if (isPending) { statusText = 'Mengirim...'; chipCls = 'is-pending'; }
    else if (!isConnected) { statusText = 'Sistem Terputus'; chipCls = 'is-blocked'; }
    else if (item && item.actual_on && item.manual_on) { statusText = 'Manual'; chipCls = 'is-manual'; }
    else if (item && item.actual_on && !item.manual_on) { statusText = 'Otomatis'; chipCls = 'is-auto'; }
    else if (item && item.blocked_by) { statusText = 'Tertahan'; chipCls = 'is-blocked'; }

    let extra = spec.subLabel;
    if (spec.id === 'grow_light' && window.growLightScheduleText) {
      extra = window.growLightScheduleText;
    } else if (spec.paramId && typeof soilParams !== 'undefined') {
      const sp = soilParams.find((p) => p.id === spec.paramId);
      if (sp) extra = `Lembap ${sp.value.toFixed(0)}%`;
    }
    const nextSubHtml = `<span class="truncate">${extra}</span><span class="act-mode-chip ${chipCls}">${statusText}</span>`;
    if (sub._lastSubHtml !== nextSubHtml) {
      sub.innerHTML = nextSubHtml;
      sub._lastSubHtml = nextSubHtml;
    }
  }
}

function updateLightTimelineVisual() {
  // Dipertahankan sebagai stub untuk kompatibilitas
}

function updateDigitalTwins() {
  mountDigitalTwinHydroPlants();
  ensureQuickControlsMounted();

  const mState = typeof manualControlState !== 'undefined' ? manualControlState : null;
  const plcOk = mState ? mState.connected === true : (typeof lastKnownPlcConnection === 'boolean' ? lastKnownPlcConnection : false);
  const safety = (mState && mState.safety) || {};
  const modes = (mState && mState.modes) || {};

  const isEstop = !!safety.emergency_stop;
  const isSysOff = !!modes.system_emergency_off;
  const hydroFailsafe = !plcOk || isEstop || isSysOff || (mState && safety.hydro_enabled === false);
  const soilFailsafe = !plcOk || isEstop || isSysOff || (mState && safety.soil_enabled === false);

  // Update Top Bar E-Stop button (tetap tersembunyi di HP: hidden sm:inline-flex)
  const topEmerBtn = document.getElementById('top-emergency-btn');
  const topEmerLbl = document.getElementById('top-emergency-label');
  if (topEmerBtn && topEmerLbl) {
    if (isSysOff) {
      topEmerBtn.className = 'hdr-trigger hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full btn-grad-green text-[11px] font-extrabold cursor-pointer';
      topEmerLbl.textContent = 'RESET E-STOP';
    } else {
      topEmerBtn.className = 'hdr-trigger hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full border border-[#f4c0bb] bg-[#fdeceb]/90 hover:bg-[#ae2c1f] text-[#ae2c1f] hover:text-white text-[11px] font-extrabold cursor-pointer';
      topEmerLbl.textContent = 'E-STOP';
    }
  }

  // Update Mobile Drawer E-Stop button
  const mobEmerBtn = document.getElementById('mob-estop-btn');
  const mobEmerLbl = document.getElementById('mob-estop-label');
  if (mobEmerBtn && mobEmerLbl) {
    if (isSysOff) {
      mobEmerBtn.className = 'w-full py-2.5 px-4 rounded-full btn-grad-green text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer';
      mobEmerLbl.textContent = 'RESET E-STOP';
    } else {
      mobEmerBtn.className = 'w-full py-2.5 px-4 rounded-full border border-[#f4c0bb] bg-[#fdeceb] hover:bg-[#ae2c1f] text-[#ae2c1f] hover:text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer';
      mobEmerLbl.textContent = 'E-STOP';
    }
  }

  // ==================== 1. HIDROPONIK DIGITAL TWIN ====================
  const hydroStage = document.getElementById('hydro-twin-stage');
  if (hydroStage) {
    hydroStage.setAttribute('data-failsafe', hydroFailsafe ? 'true' : 'false');
    const hTitle = document.getElementById('hydro-failsafe-title');
    const hDesc = document.getElementById('hydro-failsafe-desc');
    if (hTitle && hDesc) {
      if (!plcOk) {
        hTitle.textContent = 'SISTEM TERPUTUS';
        hDesc.textContent = 'Menunggu komunikasi dengan kontroler lapangan. Animasi dihentikan sementara.';
      } else if (isEstop || isSysOff) {
        hTitle.textContent = 'EMERGENCY STOP AKTIF';
        hDesc.textContent = 'Seluruh pompa dosing, sirkulasi hidroponik, dan Grow Light terkunci mati.';
      } else if (hydroFailsafe) {
        hTitle.textContent = 'SISTEM HIDROPONIK NONAKTIF';
        hDesc.textContent = 'Sistem hidroponik sedang tidak aktif pada kontroler.';
      }
    }
  }

  const getP = (list, id) => (Array.isArray(list) ? list.find((x) => x.id === id) : null);
  const pTds = getP(hydroParams, 'tds');
  const pPh = getP(hydroParams, 'ph_hydro');
  const pTemp = getP(hydroParams, 'temp_water');
  const pFlow = getP(hydroParams, 'flow_rate');

  const flowVal = pFlow ? Number(pFlow.value) || 0 : 0;
  const flowActive = !hydroFailsafe && flowVal > 0.05;

  const nftStream = document.getElementById('dt-nft-stream');
  const nftBubbles = document.getElementById('dt-nft-bubbles');
  const flowTurbine = document.getElementById('dt-flow-turbine');
  const flowHousing = document.getElementById('dt-flow-housing');
  const nftPumpRotor = document.getElementById('dt-nft-pump-rotor');
  const nftPumpRing = document.getElementById('dt-nft-pump-ring');

  updateHydroPipeFlowAnimation(flowActive, flowVal, nftStream, nftBubbles);
  if (flowTurbine) {
    flowTurbine.classList.toggle('active', flowActive);
    flowTurbine.setAttribute('stroke', flowActive ? '#2e659c' : '#94a3b8');
  }
  if (flowHousing) flowHousing.setAttribute('stroke', flowActive ? '#2e659c' : '#94a3b8');
  if (nftPumpRotor) {
    nftPumpRotor.classList.toggle('active', flowActive);
    nftPumpRotor.setAttribute('fill', flowActive ? '#2e659c' : '#94a3b8');
  }
  if (nftPumpRing) nftPumpRing.setAttribute('stroke', flowActive ? '#2e659c' : '#94a3b8');

  if (flowActive && nftBubbles) {
    const dur = Math.max(0.26, Math.min(2.4, 2.2 / Math.max(0.35, flowVal)));
    nftBubbles.style.setProperty('--bubble-dur', `${(dur * 1.28).toFixed(2)}s`);
    if (flowTurbine) flowTurbine.style.setProperty('--rpm-dur', `${Math.max(0.24, dur * 0.72).toFixed(2)}s`);
    if (nftPumpRotor) nftPumpRotor.style.setProperty('--rpm-dur', `${Math.max(0.28, dur * 0.85).toFixed(2)}s`);
  }

  const flowReadout = document.getElementById('dt-flow-readout');
  if (flowReadout) flowReadout.textContent = `${flowVal.toFixed(1)} L/m`;

  if (pTds) {
    const el = document.getElementById('dt-tank-tds');
    if (el) el.textContent = `${pTds.value.toFixed(pTds.decimals)} ppm`;
    const probe = document.getElementById('dt-probe-tds');
    if (probe) probe.setAttribute('fill', getParamStatus(pTds).isWarn ? '#ae2c1f' : '#6d8e43');
  }
  if (pPh) {
    const el = document.getElementById('dt-tank-ph');
    if (el) el.textContent = `pH ${pPh.value.toFixed(pPh.decimals)}`;
    const probe = document.getElementById('dt-probe-ph');
    if (probe) probe.setAttribute('fill', getParamStatus(pPh).isWarn ? '#ae2c1f' : '#2e659c');
  }
  if (pTemp) {
    const el = document.getElementById('dt-tank-temp');
    if (el) el.textContent = `${pTemp.value.toFixed(pTemp.decimals)} °C`;
    const probe = document.getElementById('dt-probe-temp');
    if (probe) probe.setAttribute('fill', getParamStatus(pTemp).isWarn ? '#ae2c1f' : '#e57d34');
  }

  // Float Switch X002
  const floatLow = !!safety.float_switch;
  const floatArm = document.getElementById('dt-float-arm');
  const tankGroup = document.getElementById('dt-tank-water-group');
  const floatBadge = document.getElementById('dt-float-badge');
  if (floatArm) floatArm.classList.toggle('low', floatLow);
  if (tankGroup) tankGroup.style.transform = floatLow ? 'translateY(22px)' : 'translateY(0px)';
  if (floatBadge) {
    floatBadge.textContent = floatLow ? 'LEVEL AIR: RENDAH' : 'LEVEL AIR: NORMAL';
    floatBadge.setAttribute('fill', floatLow ? '#d97706' : '#15803d');
  }

  // Grow Light (Ungu - Hidroponik)
  const lightItem = findManualItem(mState, 'grow_light');
  const lightOn = !hydroFailsafe && !!(lightItem && lightItem.actual_on);
  const lightModeTxt = lightOn ? (lightItem.manual_on ? 'ON • MANUAL' : 'ON • OTOMATIS') : 'OFF • STANDBY';
  const growCone = document.getElementById('dt-grow-cone');
  const growLed = document.getElementById('dt-grow-led');
  const growDot = document.getElementById('dt-grow-dot');
  const growTxt = document.getElementById('dt-grow-status-txt');
  if (growCone) growCone.classList.toggle('on', lightOn);
  if (growLed) growLed.setAttribute('fill', lightOn ? '#c084fc' : '#64748b');
  if (growDot) growDot.setAttribute('fill', lightOn ? '#a855f7' : '#64748b');
  if (growTxt) {
    growTxt.textContent = lightModeTxt;
    growTxt.setAttribute('fill', lightOn ? '#d8b4fe' : '#94a3b8');
  }

  // 4 Dosing Pumps (Y000, Y002, Y003, Y004)
  const doseSpecs = [
    { id: 'ab_mix', color: '#6d8e43', label: 'AB Mix' },
    { id: 'ph_up', color: '#2e659c', label: 'pH+' },
    { id: 'ph_down', color: '#e57d34', label: 'pH-' },
    { id: 'pengenceran', color: '#5281b3', label: 'H2O' }
  ];
  let activeDoseColor = null;
  const activeDoseLabels = [];
  doseSpecs.forEach((d) => {
    const item = findManualItem(mState, d.id);
    const on = !hydroFailsafe && !!(item && item.actual_on);
    const spinEl = document.getElementById(`dt-spin-${d.id}`);
    const ringEl = document.getElementById(`dt-ring-${d.id}`);
    const tubeEl = document.getElementById(`dt-dose-tube-${d.id}`);
    if (spinEl) {
      spinEl.classList.toggle('active', on);
      spinEl.setAttribute('fill', on ? d.color : '#94a3b8');
    }
    if (ringEl) ringEl.setAttribute('stroke', on ? d.color : '#cbd5e1');
    if (tubeEl) tubeEl.classList.toggle('active', on);
    if (on) {
      if (!activeDoseColor) activeDoseColor = d.color;
      activeDoseLabels.push(d.label);
    }
  });

  const capFlow = document.getElementById('dt-capillary-flow');
  const dripDots = [
    document.getElementById('dt-dose-drip-1'),
    document.getElementById('dt-dose-drip-2'),
    document.getElementById('dt-dose-drip-3')
  ];
  const doseRipple = document.getElementById('dt-dose-ripple');
  const doseBadge = document.getElementById('dt-dose-badge');
  const doseBadgeBg = document.getElementById('dt-dose-badge-bg');
  const doseBadgeTxt = document.getElementById('dt-dose-badge-txt');

  if (capFlow) {
    capFlow.classList.toggle('active', !!activeDoseColor);
    if (activeDoseColor) capFlow.setAttribute('stroke', activeDoseColor);
  }
  dripDots.forEach((dot) => {
    if (!dot) return;
    dot.classList.toggle('active', !!activeDoseColor);
    if (activeDoseColor) dot.setAttribute('fill', activeDoseColor);
  });
  if (doseRipple) {
    doseRipple.classList.toggle('active', !!activeDoseColor);
    if (activeDoseColor) doseRipple.setAttribute('stroke', activeDoseColor);
  }
  if (doseBadge) {
    doseBadge.style.opacity = activeDoseColor ? '1' : '0';
    if (activeDoseColor && doseBadgeBg && doseBadgeTxt) {
      doseBadgeBg.setAttribute('fill', activeDoseColor);
      doseBadgeTxt.textContent = `DOSING: ${activeDoseLabels.join(' + ').toUpperCase()}`;
    }
  }

  // Patch Hydro Quick Controls
  DT_HYDRO_QUICK_SPECS.forEach((spec) => {
    patchQuickControlRow(spec, 'hydro', findManualItem(mState, spec.id), plcOk, isEstop);
  });

  // ==================== 2. MEDIA TANAH DIGITAL TWIN ====================
  const soilStage = document.getElementById('soil-twin-stage');
  if (soilStage) {
    soilStage.setAttribute('data-failsafe', soilFailsafe ? 'true' : 'false');
    const sTitle = document.getElementById('soil-failsafe-title');
    const sDesc = document.getElementById('soil-failsafe-desc');
    if (sTitle && sDesc) {
      if (!plcOk) {
        sTitle.textContent = 'SISTEM TERPUTUS';
        sDesc.textContent = 'Menunggu komunikasi dengan kontroler lapangan. Animasi dihentikan sementara.';
      } else if (isEstop || isSysOff) {
        sTitle.textContent = 'EMERGENCY STOP AKTIF';
        sDesc.textContent = 'Pompa utama tanah dan seluruh valve penyiraman terkunci mati.';
      } else if (soilFailsafe) {
        sTitle.textContent = 'SISTEM MEDIA TANAH NONAKTIF';
        sDesc.textContent = 'Sistem media tanah sedang tidak aktif pada kontroler.';
      }
    }
  }

  const v1Item = findManualItem(mState, 'valve_pot1');
  const v2Item = findManualItem(mState, 'valve_pot2');
  const v3Item = findManualItem(mState, 'valve_pot3');
  const pumpItem = findManualItem(mState, 'soil_pump');

  const v1On = !soilFailsafe && !!(v1Item && v1Item.actual_on);
  const v2On = !soilFailsafe && !!(v2Item && v2Item.actual_on);
  const v3On = !soilFailsafe && !!(v3Item && v3Item.actual_on);
  const soilPumpOn = !soilFailsafe && (!!(pumpItem && pumpItem.actual_on) || v1On || v2On || v3On);

  const soilRotor = document.getElementById('dt-soil-pump-rotor');
  const soilRing = document.getElementById('dt-soil-pump-ring');
  const pumpColor = (pumpItem && pumpItem.manual_on) ? '#6d8e43' : '#8c5a35';
  if (soilRotor) {
    soilRotor.classList.toggle('active', soilPumpOn);
    soilRotor.setAttribute('fill', soilPumpOn ? pumpColor : '#94a3b8');
  }
  if (soilRing) soilRing.setAttribute('stroke', soilPumpOn ? pumpColor : '#94a3b8');

  const seg1 = document.getElementById('dt-soil-seg1');
  const seg2 = document.getElementById('dt-soil-seg2');
  const seg3 = document.getElementById('dt-soil-seg3');
  if (seg1) seg1.classList.toggle('active', soilPumpOn);
  if (seg2) seg2.classList.toggle('active', v2On || v3On);
  if (seg3) seg3.classList.toggle('active', v3On);

  [[1, v1On, v1Item], [2, v2On, v2Item], [3, v3On, v3Item]].forEach(([n, on, item]) => {
    const isManual = on && item && item.manual_on;
    const isBlocked = !on && item && item.blocked_by;
    const coilFill = on ? (isManual ? '#6d8e43' : '#8c5a35') : (isBlocked ? '#ae2c1f' : '#334155');
    const ledFill = on ? (isManual ? '#f2f7ea' : '#f4e9df') : '#94a3b8';
    const plungerFill = on ? (isManual ? '#9bc05c' : '#b78962') : '#94a3b8';

    const coilEl = document.getElementById(`dt-v${n}-coil`);
    const ledEl = document.getElementById(`dt-v${n}-led`);
    const plungEl = document.getElementById(`dt-v${n}-plunger`);
    const sprayEl = document.getElementById(`dt-spray-${n}`);
    if (coilEl) coilEl.setAttribute('fill', coilFill);
    if (ledEl) ledEl.setAttribute('fill', ledFill);
    if (plungEl) {
      plungEl.classList.toggle('open', on);
      plungEl.setAttribute('fill', plungerFill);
    }
    if (sprayEl) sprayEl.classList.toggle('active', on);
  });

  // Update 3 Pots Soil Color, Bar, & Moisture Text
  [1, 2, 3].forEach((n) => {
    const p = getP(soilParams, `moist_pot${n}`);
    if (!p) return;
    const val = Math.max(0, Math.min(100, Number(p.value) || 0));
    const isDry = val < p.min;
    const isWet = val > p.max;
    const soilFill = isDry ? '#c89462' : (isWet ? '#3b2314' : '#6b4423');
    const color = (isDry || isWet) ? '#ae2c1f' : '#6d8e43';
    const word = isDry ? 'KERING' : (isWet ? 'BASAH' : 'IDEAL');

    const soilEl = document.getElementById(`dt-pot${n}-soil`);
    const ledEl = document.getElementById(`dt-pot${n}-led`);
    const barEl = document.getElementById(`dt-pot${n}-bar`);
    const txtEl = document.getElementById(`dt-pot${n}-txt`);
    if (soilEl) soilEl.setAttribute('fill', soilFill);
    if (ledEl) ledEl.setAttribute('fill', color);
    if (barEl) {
      barEl.setAttribute('width', String(Math.round((val / 100) * 128)));
      barEl.setAttribute('fill', color);
    }
    if (txtEl) {
      txtEl.textContent = `${val.toFixed(0)}% ${word}`;
      txtEl.setAttribute('fill', color);
    }
  });

  // Update Soil NPK, pH, Room Temp labels
  const pN = getP(soilParams, 'soil_n');
  const pP = getP(soilParams, 'soil_p');
  const pK = getP(soilParams, 'soil_k');
  const pSoilPh = getP(soilParams, 'soil_ph');
  const pRoom = getP(soilParams, 'room_temp');

  if (pN) {
    const el = document.getElementById('dt-soil-n');
    if (el) {
      el.textContent = `${pN.value.toFixed(0)} mg/kg`;
      el.setAttribute('fill', getParamStatus(pN).isWarn ? '#dc2626' : '#0f172a');
    }
  }
  if (pP) {
    const el = document.getElementById('dt-soil-p');
    if (el) {
      el.textContent = `${pP.value.toFixed(0)} mg/kg`;
      el.setAttribute('fill', getParamStatus(pP).isWarn ? '#dc2626' : '#0f172a');
    }
  }
  if (pK) {
    const el = document.getElementById('dt-soil-k');
    if (el) {
      el.textContent = `${pK.value.toFixed(0)} mg/kg`;
      el.setAttribute('fill', getParamStatus(pK).isWarn ? '#dc2626' : '#0f172a');
    }
  }
  if (pSoilPh) {
    const el = document.getElementById('dt-soil-ph');
    if (el) {
      el.textContent = pSoilPh.value.toFixed(2);
      el.setAttribute('fill', getParamStatus(pSoilPh).isWarn ? '#dc2626' : '#15803d');
    }
  }

  // Grow Light (Ungu - Tanah)
  const soilLightOn = !soilFailsafe && !!(lightItem && lightItem.actual_on);
  const soilLightModeTxt = soilLightOn ? (lightItem.manual_on ? 'ON • MANUAL' : 'ON • OTOMATIS') : 'OFF • STANDBY';
  const soilGrowCone = document.getElementById('dt-soil-grow-cone');
  const soilGrowLed = document.getElementById('dt-soil-grow-led');
  const soilGrowDot = document.getElementById('dt-soil-grow-dot');
  const soilGrowTxt = document.getElementById('dt-soil-grow-status-txt');
  if (soilGrowCone) soilGrowCone.classList.toggle('on', soilLightOn);
  if (soilGrowLed) soilGrowLed.setAttribute('fill', soilLightOn ? '#c084fc' : '#64748b');
  if (soilGrowDot) soilGrowDot.setAttribute('fill', soilLightOn ? '#a855f7' : '#64748b');
  if (soilGrowTxt) {
    soilGrowTxt.textContent = soilLightModeTxt;
    soilGrowTxt.setAttribute('fill', soilLightOn ? '#d8b4fe' : '#94a3b8');
  }

  // Patch Soil Quick Controls
  DT_SOIL_QUICK_SPECS.forEach((spec) => {
    patchQuickControlRow(spec, 'soil', findManualItem(mState, spec.id), plcOk, isEstop);
  });

  if (typeof updateDashboardOverview === 'function') {
    updateDashboardOverview();
  }
}

// ==================== LAYAR PENUH DIGITAL TWIN (NON-POPUP, PENUH SELAYAR) ====================
let activeFullscreenTwinId = null;

function syncDigitalTwinFullscreenButtons() {
  const nativeEl = document.fullscreenElement || document.webkitFullscreenElement || null;
  const pairs = [
    { stageId: 'hydro-twin-stage', iconId: 'ic-fs-hydro', lblId: 'lbl-fs-hydro' },
    { stageId: 'soil-twin-stage', iconId: 'ic-fs-soil', lblId: 'lbl-fs-soil' }
  ];

  let anyActive = false;
  pairs.forEach(({ stageId, iconId, lblId }) => {
    const el = document.getElementById(stageId);
    const isFs = !!(el && (el.classList.contains('twin-fullscreen-active') || nativeEl === el));
    if (isFs) anyActive = true;
    const ic = document.getElementById(iconId);
    const lbl = document.getElementById(lblId);
    if (ic) ic.innerHTML = `<use href="#${isFs ? 'ic-compress' : 'ic-expand'}"/>`;
    if (lbl) lbl.textContent = isFs ? 'Keluar Layar Penuh' : 'Layar Penuh';
  });

  if (anyActive) {
    document.body.style.overflow = 'hidden';
  } else {
    const zoomOpen = document.getElementById('chart-zoom-modal') && !document.getElementById('chart-zoom-modal').classList.contains('hidden');
    if (!zoomOpen) document.body.style.overflow = '';
  }
}

function exitDigitalTwinFullscreen() {
  ['hydro-twin-stage', 'soil-twin-stage'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.remove('twin-fullscreen-active');
  });
  activeFullscreenTwinId = null;

  const nativeEl = document.fullscreenElement || document.webkitFullscreenElement || null;
  if (nativeEl) {
    try {
      const exitFn = document.exitFullscreen || document.webkitExitFullscreen;
      if (exitFn) {
        const p = exitFn.call(document);
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch (e) {}
  }
  syncDigitalTwinFullscreenButtons();
}

function toggleDigitalTwinFullscreen(stageId) {
  const el = document.getElementById(stageId);
  if (!el) return;
  const nativeEl = document.fullscreenElement || document.webkitFullscreenElement || null;
  const currentlyActive = el.classList.contains('twin-fullscreen-active') || nativeEl === el;

  if (currentlyActive) {
    exitDigitalTwinFullscreen();
    return;
  }

  // Pastikan stage lain keluar dari layar penuh terlebih dahulu
  ['hydro-twin-stage', 'soil-twin-stage'].forEach((id) => {
    const other = document.getElementById(id);
    if (other && id !== stageId) other.classList.remove('twin-fullscreen-active');
  });

  el.classList.add('twin-fullscreen-active');
  activeFullscreenTwinId = stageId;
  syncDigitalTwinFullscreenButtons();

  // Aktifkan Fullscreen API native browser jika didukung (tanpa pop-up)
  try {
    const reqFn = el.requestFullscreen || el.webkitRequestFullscreen;
    if (reqFn) {
      const p = reqFn.call(el);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch (e) {}
}

function handleNativeFullscreenChange() {
  const nativeEl = document.fullscreenElement || document.webkitFullscreenElement || null;
  if (!nativeEl && activeFullscreenTwinId) {
    const el = document.getElementById(activeFullscreenTwinId);
    if (el) el.classList.remove('twin-fullscreen-active');
    activeFullscreenTwinId = null;
  }
  syncDigitalTwinFullscreenButtons();
}

document.addEventListener('fullscreenchange', handleNativeFullscreenChange);
document.addEventListener('webkitfullscreenchange', handleNativeFullscreenChange);

// ==================== ANIMASI AIR PIPA HIDROPONIK (NAIK DARI POMPA & SURUT TERPUTUS) ====================
const hydroPipeAnim = {
  head: 0,
  tail: 0,
  lastActive: null,
  rafId: null,
  lastTs: 0,
  flowVal: 0
};

function applyHydroPipeDash(stream, bubbles) {
  if (!stream) return;
  if (typeof stream._cachedTotalLen !== 'number' || stream._cachedTotalLen <= 0) {
    stream._cachedTotalLen = stream.getTotalLength ? stream.getTotalLength() : 2800;
  }
  const totalLen = stream._cachedTotalLen;
  const len = Math.max(0, hydroPipeAnim.head - hydroPipeAnim.tail) * totalLen;
  if (len <= 1) {
    stream.classList.add('stopped');
    stream.style.strokeDasharray = `0 ${totalLen}`;
    stream.style.strokeDashoffset = '0';
    if (bubbles) bubbles.classList.add('stopped');
    return;
  }
  stream.classList.remove('stopped');
  stream.style.strokeDasharray = `${len.toFixed(1)} ${totalLen.toFixed(1)}`;
  stream.style.strokeDashoffset = `${(-hydroPipeAnim.tail * totalLen).toFixed(1)}`;
  if (bubbles) {
    const showBubbles = hydroPipeAnim.lastActive && len > totalLen * 0.12;
    bubbles.classList.toggle('stopped', !showBubbles);
  }
}

function stepHydroPipeAnim(ts) {
  const stream = document.getElementById('dt-nft-stream');
  const bubbles = document.getElementById('dt-nft-bubbles');
  if (!stream) {
    hydroPipeAnim.rafId = null;
    return;
  }
  if (!hydroPipeAnim.lastTs) hydroPipeAnim.lastTs = ts;
  const dt = Math.min(0.06, (ts - hydroPipeAnim.lastTs) / 1000);
  hydroPipeAnim.lastTs = ts;

  const speedFactor = Math.max(0.45, Math.min(1.6, (hydroPipeAnim.flowVal || 1.2) / 1.5));
  let needsMore = false;

  if (hydroPipeAnim.lastActive) {
    if (hydroPipeAnim.tail > 0 && hydroPipeAnim.head >= hydroPipeAnim.tail) {
      // Mulai baru dari bawah pompa jika sebelumnya sedang surut
      hydroPipeAnim.tail = 0;
      hydroPipeAnim.head = 0;
    }
    if (hydroPipeAnim.head < 1) {
      hydroPipeAnim.head = Math.min(1, hydroPipeAnim.head + dt * 0.48 * speedFactor);
      needsMore = hydroPipeAnim.head < 1;
    }
  } else {
    if (hydroPipeAnim.tail < hydroPipeAnim.head) {
      hydroPipeAnim.tail = Math.min(hydroPipeAnim.head, hydroPipeAnim.tail + dt * 0.52);
      needsMore = hydroPipeAnim.tail < hydroPipeAnim.head;
    }
    if (hydroPipeAnim.tail >= hydroPipeAnim.head) {
      hydroPipeAnim.head = 0;
      hydroPipeAnim.tail = 0;
    }
  }

  applyHydroPipeDash(stream, bubbles);
  if (needsMore) {
    hydroPipeAnim.rafId = requestAnimationFrame(stepHydroPipeAnim);
  } else {
    hydroPipeAnim.rafId = null;
    hydroPipeAnim.lastTs = 0;
  }
}

function updateHydroPipeFlowAnimation(flowActive, flowVal, stream, bubbles) {
  if (!stream) return;
  hydroPipeAnim.flowVal = flowVal;

  if (hydroPipeAnim.lastActive === null) {
    hydroPipeAnim.lastActive = flowActive;
    hydroPipeAnim.head = flowActive ? 1 : 0;
    hydroPipeAnim.tail = 0;
    applyHydroPipeDash(stream, bubbles);
    return;
  }

  if (hydroPipeAnim.lastActive !== flowActive) {
    hydroPipeAnim.lastActive = flowActive;
    if (flowActive) {
      hydroPipeAnim.tail = 0;
      if (hydroPipeAnim.head >= 1) hydroPipeAnim.head = 0;
    }
    if (!hydroPipeAnim.rafId) {
      hydroPipeAnim.lastTs = 0;
      hydroPipeAnim.rafId = requestAnimationFrame(stepHydroPipeAnim);
    }
  } else {
    applyHydroPipeDash(stream, bubbles);
  }
}

// ==================== MODAL JADWAL JAM NYALA GROW LIGHT ====================
function formatPad2(n) {
  return String(Math.max(0, Number(n) || 0)).padStart(2, '0');
}

function formatGrowLightScheduleLabel(s) {
  if (!s) return '--';
  const start = `${formatPad2(s.light_start_hour)}:${formatPad2(s.light_start_minute)}`;
  const end = `${formatPad2(s.light_end_hour)}:${formatPad2(s.light_end_minute)}`;
  return `${start} – ${end}`;
}

async function openGrowLightScheduleModal() {
  const modal = document.getElementById('grow-light-schedule-modal');
  const startInput = document.getElementById('gl-start-time');
  const endInput = document.getElementById('gl-end-time');
  const curEl = document.getElementById('gl-modal-current');
  if (!modal || !startInput || !endInput) return;

  modal.classList.remove('hidden');
  modal.classList.add('flex');

  const fillInputs = (d) => {
    if (!d) return;
    const sh = formatPad2(d.light_start_hour);
    const sm = formatPad2(d.light_start_minute);
    const ss = formatPad2(d.light_start_second);
    const eh = formatPad2(d.light_end_hour);
    const em = formatPad2(d.light_end_minute);
    const es = formatPad2(d.light_end_second);
    startInput.value = `${sh}:${sm}:${ss}`;
    endInput.value = `${eh}:${em}:${es}`;
    if (curEl) curEl.textContent = `Jadwal aktif: ${sh}:${sm}:${ss} – ${eh}:${em}:${es}`;
  };

  if (window.growLightSchedule) {
    fillInputs(window.growLightSchedule);
  } else {
    startInput.value = '06:00:00';
    endInput.value = '18:00:00';
  }

  try {
    const res = await fetch('/api/manual-control/setpoints', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (data && data.light_start_hour !== undefined) {
        window.growLightSchedule = data;
        window.growLightScheduleText = `Jadwal ${formatGrowLightScheduleLabel(data)}`;
        fillInputs(data);
        updateDigitalTwins();
      }
    }
  } catch (e) {}
}

function closeGrowLightScheduleModal() {
  const modal = document.getElementById('grow-light-schedule-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

async function saveGrowLightSchedule() {
  const startInput = document.getElementById('gl-start-time');
  const endInput = document.getElementById('gl-end-time');
  const saveBtn = document.getElementById('gl-save-btn');
  if (!startInput || !endInput) return;

  const token = typeof getManualSessionToken === 'function' ? getManualSessionToken() : '';
  if (!token) {
    if (typeof showToast === 'function') showToast('Silakan masuk kembali untuk mengubah jadwal.', 'error');
    return;
  }

  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = 'Menyimpan...';
  }
  try {
    const res = await fetch('/api/manual-control/setpoints', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session_token: token,
        light_start_time: startInput.value,
        light_end_time: endInput.value
      })
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      if (typeof showToast === 'function') showToast('Sesi telah berakhir. Silakan masuk kembali.', 'error');
      if (typeof logoutToLoginPage === 'function') logoutToLoginPage('session_expired');
      return;
    }
    if (!res.ok) {
      if (typeof showToast === 'function') showToast(data.detail || 'Gagal menyimpan jadwal Grow Light.', 'error');
      return;
    }
    if (data.setpoints) {
      window.growLightSchedule = data.setpoints;
      window.growLightScheduleText = `Jadwal ${formatGrowLightScheduleLabel(data.setpoints)}`;
    }
    updateDigitalTwins();
    closeGrowLightScheduleModal();
    if (typeof showToast === 'function') showToast('Jadwal lampu Grow Light berhasil diperbarui.', 'success');
  } catch (err) {
    if (typeof showToast === 'function') showToast('Gagal terhubung ke server.', 'error');
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.innerHTML = '<svg class="ic ic-sm"><use href="#ic-save"/></svg><span>Simpan Jadwal</span>';
    }
  }
}

window.updateDigitalTwins = updateDigitalTwins;
window.updateLightTimelineVisual = updateLightTimelineVisual;
window.toggleDigitalTwinFullscreen = toggleDigitalTwinFullscreen;
window.exitDigitalTwinFullscreen = exitDigitalTwinFullscreen;
window.openGrowLightScheduleModal = openGrowLightScheduleModal;
window.closeGrowLightScheduleModal = closeGrowLightScheduleModal;
window.saveGrowLightSchedule = saveGrowLightSchedule;
