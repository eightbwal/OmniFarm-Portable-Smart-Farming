// ==================== RIWAYAT LOG & EKSPOR DATA (EXCEL, WORD, PDF, CSV, JSON, HTML) ====================
function setLogFilter(filter) {
  logFilter = filter;
  ['all', 'hidroponik', 'tanah'].forEach((f) => {
    const btn = document.getElementById(`filter-log-${f}`);
    if (!btn) return;
    const active = f === filter;
    btn.className = `flex-1 sm:flex-initial px-3.5 py-1.5 rounded-full text-xs transition-all cursor-pointer ${
      active
        ? 'font-extrabold btn-grad-orange grain-surface'
        : 'font-semibold text-[#6c3f20] hover:text-[#15161a] hover:bg-white/75'
    }`;
  });
  renderHistoryTable();
}

function getAvailableHistoryDatesList() {
  if (typeof availableHistoryDates !== 'undefined' && Array.isArray(availableHistoryDates) && availableHistoryDates.length > 0) {
    return availableHistoryDates.slice();
  }
  return Array.from(new Set(logRecords.map((r) => r.dateIso))).sort();
}

function renderHistoryTable() {
  const tbody = document.getElementById('history-table-body');
  if (!tbody) return;

  const topRows = [];
  for (let i = 0; i < logRecords.length; i++) {
    const r = logRecords[i];
    if (logFilter === 'all' || r.media === logFilter) {
      topRows.push(r);
      if (topRows.length >= 120) break;
    }
  }

  tbody.innerHTML = topRows
    .map(
      (r) => `
      <tr class="hover:bg-[#fff7f0] transition-colors">
        <td class="py-2.5 px-3 sm:px-4 font-semibold text-[#525763] whitespace-nowrap">${r.dateDisplay}</td>
        <td class="py-2.5 px-3 sm:px-4 font-mono text-[#7c828f] whitespace-nowrap">${r.time}</td>
        <td class="py-2.5 px-3 sm:px-4 whitespace-nowrap">
          <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
            r.media === 'hidroponik'
              ? 'bg-[#e4f0fb] text-[#1f568b] border-[#b7d3ee]'
              : 'bg-[#f4e7db] text-[#6d4222] border-[#d8bca2]'
          }">${r.mediaLabel}</span>
        </td>
        <td class="py-2.5 px-3 sm:px-4 font-bold text-[#15161a] whitespace-nowrap">${r.paramName}</td>
        <td class="py-2.5 px-3 sm:px-4 font-extrabold ${
          r.isWarn ? 'text-[#ae2c1f]' : 'text-[#15161a]'
        } whitespace-nowrap">${r.value.toFixed(r.decimals)} ${r.unit}</td>
        <td class="py-2.5 px-3 sm:px-4 text-[#7c828f] whitespace-nowrap">${r.min.toFixed(r.decimals)} – ${r.max.toFixed(r.decimals)} ${r.unit}</td>
        <td class="py-2.5 px-3 sm:px-4 whitespace-nowrap">
          <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
            r.isWarn
              ? 'bg-[#fdeceb] text-[#ae2c1f] border border-[#f4c0bb]'
              : 'bg-[#f2f7ea] text-[#4a6534] border border-[#c8d8ae]'
          }">${r.isWarn ? 'Peringatan' : 'Normal'}</span>
        </td>
      </tr>
    `
    )
    .join('');
}

function toggleExportMenuExpand(forceState) {
  const menu = document.getElementById('export-expand-options');
  const chevron = document.getElementById('export-expand-chevron');
  if (!menu) return;
  const isOpen = menu.classList.contains('is-open') && !menu.classList.contains('hidden');
  isExportMenuExpanded = typeof forceState === 'boolean' ? forceState : !isOpen;
  if (typeof window.setPopoverState === 'function') {
    window.setPopoverState(menu, isExportMenuExpanded, null, chevron);
  } else {
    menu.classList.toggle('hidden', !isExportMenuExpanded);
    if (chevron) chevron.classList.toggle('rotate-180', isExportMenuExpanded);
  }
}

async function openExportModal(initialFormat = 'excel') {
  const modal = document.getElementById('export-modal');
  if (!modal) return;

  setExportFormat(initialFormat);

  if (typeof loadHistoryDatesFromBackend === 'function' && (!Array.isArray(availableHistoryDates) || availableHistoryDates.length === 0)) {
    await loadHistoryDatesFromBackend();
  }

  const availableDates = getAvailableHistoryDatesList();
  selectedExportDates = new Set(availableDates);
  const selectAllCb = document.getElementById('exp-select-all-days');
  if (selectAllCb) selectAllCb.checked = true;

  const latestIso = availableDates[availableDates.length - 1] || formatDateParts(new Date()).iso;
  const [yStr, mStr] = latestIso.split('-');
  exportCalYear = parseInt(yStr, 10);
  exportCalMonth = parseInt(mStr, 10) - 1;

  populateExportYearSelect(availableDates);
  renderExportCalendar();
  renderExportParamCheckboxes();
  updateExportSummary();

  modal.classList.remove('hidden');
  modal.classList.add('flex');

  // Segarkan daftar tanggal dari backend secara non-blocking
  if (typeof loadHistoryDatesFromBackend === 'function') {
    const prevKey = availableDates.join(',');
    loadHistoryDatesFromBackend().then((freshDates) => {
      if (Array.isArray(freshDates) && freshDates.join(',') !== prevKey) {
        if (selectAllCb && selectAllCb.checked) {
          selectedExportDates = new Set(freshDates);
        }
        populateExportYearSelect(freshDates);
        renderExportCalendar();
        updateExportSummary();
      }
    });
  }
}

function closeExportModal() {
  const modal = document.getElementById('export-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function setExportFormat(fmt) {
  exportFormat = fmt;
  const formatStyles = {
    excel: {
      btnLabel: 'Unduh Excel',
      dotColor: 'bg-[#16a34a]',
      inactiveCls: 'bg-white/90 hover:bg-[#dcfce7]/60 text-[#15803d] border-emerald-200/80 font-semibold',
      activeCls: 'bg-[#16a34a] text-white border-[#15803d] font-extrabold shadow-xs ring-2 ring-[#16a34a]/25',
      submitCls: 'bg-[#16a34a] hover:bg-[#15803d]'
    },
    word: {
      btnLabel: 'Unduh Word',
      dotColor: 'bg-[#2563eb]',
      inactiveCls: 'bg-white/90 hover:bg-[#dbeafe]/60 text-[#1d4ed8] border-blue-200/80 font-semibold',
      activeCls: 'bg-[#2563eb] text-white border-[#1d4ed8] font-extrabold shadow-xs ring-2 ring-[#2563eb]/25',
      submitCls: 'bg-[#2563eb] hover:bg-[#1d4ed8]'
    },
    pdf: {
      btnLabel: 'Unduh PDF',
      dotColor: 'bg-[#dc2626]',
      inactiveCls: 'bg-white/90 hover:bg-[#fee2e2]/60 text-[#dc2626] border-red-200/80 font-semibold',
      activeCls: 'bg-[#dc2626] text-white border-[#b91c1c] font-extrabold shadow-xs ring-2 ring-[#dc2626]/25',
      submitCls: 'bg-[#dc2626] hover:bg-[#b91c1c]'
    },
    csv: {
      btnLabel: 'Unduh CSV',
      dotColor: 'bg-[#0284c7]',
      inactiveCls: 'bg-white/90 hover:bg-[#e0f2fe]/60 text-[#0369a1] border-sky-200/80 font-semibold',
      activeCls: 'bg-[#0284c7] text-white border-[#0369a1] font-extrabold shadow-xs ring-2 ring-[#0284c7]/25',
      submitCls: 'bg-[#0284c7] hover:bg-[#0369a1]'
    },
    json: {
      btnLabel: 'Unduh JSON',
      dotColor: 'bg-[#d97706]',
      inactiveCls: 'bg-white/90 hover:bg-[#fef3c7]/60 text-[#b45309] border-amber-200/80 font-semibold',
      activeCls: 'bg-[#d97706] text-white border-[#b45309] font-extrabold shadow-xs ring-2 ring-[#d97706]/25',
      submitCls: 'bg-[#d97706] hover:bg-[#b45309]'
    },
    html: {
      btnLabel: 'Unduh HTML',
      dotColor: 'bg-[#9333ea]',
      inactiveCls: 'bg-white/90 hover:bg-[#f3e8ff]/60 text-[#7e22ce] border-purple-200/80 font-semibold',
      activeCls: 'bg-[#9333ea] text-white border-[#7e22ce] font-extrabold shadow-xs ring-2 ring-[#9333ea]/25',
      submitCls: 'bg-[#9333ea] hover:bg-[#7e22ce]'
    }
  };

  ['excel', 'word', 'pdf', 'csv', 'json', 'html'].forEach((k) => {
    const el = document.getElementById(`exp-fmt-${k}`);
    const dot = document.getElementById(`exp-fmt-dot-${k}`);
    const cfg = formatStyles[k];
    if (!el || !cfg) return;

    const active = k === fmt;
    el.className = `px-2.5 py-2 sm:py-1.5 rounded-lg text-xs inline-flex items-center justify-center gap-1.5 border transition-all cursor-pointer ${
      active ? cfg.activeCls : cfg.inactiveCls
    }`;

    if (dot) {
      dot.className = `w-2 h-2 rounded-full shrink-0 ${active ? 'bg-white' : cfg.dotColor}`;
    }
  });

  const activeCfg = formatStyles[fmt] || formatStyles.excel;
  const submitBtn = document.getElementById('export-submit-btn');
  if (submitBtn) {
    submitBtn.className = `flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl ${activeCfg.submitCls} text-white text-xs font-bold shadow-sm transition-all cursor-pointer`;
    submitBtn.innerHTML = `<span>${activeCfg.btnLabel}</span>`;
  }
}

function populateExportYearSelect(availableDates) {
  const yearSelect = document.getElementById('export-cal-year-select');
  if (!yearSelect) return;

  const currentYear = new Date().getFullYear();
  const yearsSet = new Set([currentYear - 2, currentYear - 1, currentYear, currentYear + 1, exportCalYear]);
  availableDates.forEach((iso) => {
    const y = parseInt(iso.split('-')[0], 10);
    if (!isNaN(y)) yearsSet.add(y);
  });

  const sortedYears = Array.from(yearsSet).sort((a, b) => a - b);
  yearSelect.innerHTML = sortedYears
    .map((y) => `<option value="${y}" ${y === exportCalYear ? 'selected' : ''}>${y}</option>`)
    .join('');
}

function setExportCalendarMonthYear() {
  const monthSelect = document.getElementById('export-cal-month-select');
  const yearSelect = document.getElementById('export-cal-year-select');
  if (!monthSelect || !yearSelect) return;

  exportCalMonth = parseInt(monthSelect.value, 10);
  exportCalYear = parseInt(yearSelect.value, 10);
  renderExportCalendar();
}

function changeExportCalendarMonth(delta) {
  exportCalMonth += delta;
  if (exportCalMonth < 0) {
    exportCalMonth = 11;
    exportCalYear -= 1;
  } else if (exportCalMonth > 11) {
    exportCalMonth = 0;
    exportCalYear += 1;
  }

  const availableDates = getAvailableHistoryDatesList();
  populateExportYearSelect(availableDates);
  renderExportCalendar();
}

function renderExportCalendar() {
  const gridEl = document.getElementById('export-calendar-grid');
  const pillsEl = document.getElementById('export-selected-dates-pills');
  const monthSelect = document.getElementById('export-cal-month-select');
  const yearSelect = document.getElementById('export-cal-year-select');
  if (!gridEl) return;

  if (monthSelect) monthSelect.value = String(exportCalMonth);
  if (yearSelect) yearSelect.value = String(exportCalYear);

  const availableDatesSet = new Set(getAvailableHistoryDatesList());
  const firstDayOfMonth = new Date(exportCalYear, exportCalMonth, 1).getDay();
  const startOffset = (firstDayOfMonth + 6) % 7;
  const daysInMonth = new Date(exportCalYear, exportCalMonth + 1, 0).getDate();

  let html = '';
  for (let i = 0; i < startOffset; i++) {
    html += `<div class="h-9 rounded-lg"></div>`;
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const mmStr = String(exportCalMonth + 1).padStart(2, '0');
    const ddStr = String(day).padStart(2, '0');
    const iso = `${exportCalYear}-${mmStr}-${ddStr}`;
    const hasData = availableDatesSet.has(iso);
    const isSelected = selectedExportDates.has(iso);

    let btnCls = 'text-slate-400 bg-white/60 hover:bg-slate-100 border-transparent';
    if (isSelected && hasData) {
      btnCls = 'bg-[#16a34a] text-white font-extrabold border-[#15803d] shadow-2xs';
    } else if (isSelected) {
      btnCls = 'bg-slate-700 text-white font-extrabold border-slate-800';
    } else if (hasData) {
      btnCls = 'bg-white text-slate-800 font-bold border-emerald-200 hover:border-[#16a34a]';
    }

    html += `
      <button type="button" onclick="toggleExportDate('${iso}')" class="relative h-9 rounded-lg border text-xs flex flex-col items-center justify-center transition-all cursor-pointer ${btnCls}">
        <span>${day}</span>
        ${
          hasData
            ? `<span class="w-1.5 h-1.5 rounded-full mt-0.5 ${isSelected ? 'bg-white' : 'bg-[#16a34a]'}"></span>`
            : ''
        }
      </button>
    `;
  }

  gridEl.innerHTML = html;

  if (pillsEl) {
    const sortedSelected = Array.from(selectedExportDates).sort();
    if (sortedSelected.length === 0) {
      pillsEl.innerHTML = `<span class="text-slate-400 font-semibold">Belum ada tanggal dipilih</span>`;
    } else {
      pillsEl.innerHTML =
        `<span class="font-bold text-slate-600 mr-1">Terpilih (${sortedSelected.length}):</span>` +
        sortedSelected
          .map((iso) => {
            const [y, m, d] = iso.split('-');
            const label = `${d} ${MONTH_NAMES_ID[parseInt(m, 10) - 1].slice(0, 3)} ${y}`;
            return `
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#dcfce7] text-[#15803d] border border-[#bbf7d0] font-bold">
                <span>${label}</span>
                <button type="button" onclick="toggleExportDate('${iso}')" class="hover:text-[#dc2626] cursor-pointer" aria-label="Hapus tanggal">&times;</button>
              </span>
            `;
          })
          .join('');
    }
  }
}

function toggleAllExportDays(checked) {
  const availableDates = getAvailableHistoryDatesList();
  if (checked) {
    selectedExportDates = new Set(availableDates);
  } else {
    selectedExportDates.clear();
  }
  renderExportCalendar();
  updateExportSummary();
}

function toggleExportDate(isoDate) {
  if (selectedExportDates.has(isoDate)) {
    selectedExportDates.delete(isoDate);
  } else {
    selectedExportDates.add(isoDate);
  }

  const availableDates = getAvailableHistoryDatesList();
  const selectAllCb = document.getElementById('exp-select-all-days');
  if (selectAllCb) {
    selectAllCb.checked =
      availableDates.length > 0 && availableDates.every((d) => selectedExportDates.has(d));
  }

  renderExportCalendar();
  updateExportSummary();
}

function renderExportParamCheckboxes() {
  const hydroBox = document.getElementById('export-hydro-params');
  const soilBox = document.getElementById('export-soil-params');

  if (hydroBox) {
    hydroBox.innerHTML = hydroParams
      .map(
        (p) => `
        <label class="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-white border border-blue-100 hover:border-blue-300 text-xs font-semibold text-slate-800 cursor-pointer select-none">
          <input type="checkbox" value="${p.id}" data-media="hidroponik" checked onchange="syncMediaGroupCheckbox('hidroponik'); updateExportSummary();" class="exp-param-cb w-3.5 h-3.5 rounded accent-[#2563eb] cursor-pointer" />
          <span class="truncate">${p.name} <span class="text-slate-400 font-normal">(${p.unit})</span></span>
        </label>
      `
      )
      .join('');
  }

  if (soilBox) {
    soilBox.innerHTML = soilParams
      .map(
        (p) => `
        <label class="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-white border border-emerald-100 hover:border-emerald-300 text-xs font-semibold text-slate-800 cursor-pointer select-none">
          <input type="checkbox" value="${p.id}" data-media="tanah" checked onchange="syncMediaGroupCheckbox('tanah'); updateExportSummary();" class="exp-param-cb w-3.5 h-3.5 rounded accent-[#16a34a] cursor-pointer" />
          <span class="truncate">${p.name} <span class="text-slate-400 font-normal">(${p.unit})</span></span>
        </label>
      `
      )
      .join('');
  }

  const allHydroCb = document.getElementById('exp-all-hydro');
  const allSoilCb = document.getElementById('exp-all-soil');
  if (allHydroCb) allHydroCb.checked = true;
  if (allSoilCb) allSoilCb.checked = true;
}

function toggleMediaGroupParams(mediaType, checked) {
  document.querySelectorAll(`.exp-param-cb[data-media="${mediaType}"]`).forEach((cb) => {
    cb.checked = checked;
  });
  updateExportSummary();
}

function syncMediaGroupCheckbox(mediaType) {
  const groupCbs = Array.from(document.querySelectorAll(`.exp-param-cb[data-media="${mediaType}"]`));
  const masterCb = document.getElementById(mediaType === 'hidroponik' ? 'exp-all-hydro' : 'exp-all-soil');
  if (masterCb && groupCbs.length > 0) {
    masterCb.checked = groupCbs.every((cb) => cb.checked);
  }
}

function resetExportTimeRange() {
  const startInput = document.getElementById('exp-time-start');
  const endInput = document.getElementById('exp-time-end');
  if (startInput) startInput.value = '00:00';
  if (endInput) endInput.value = '23:59';
  updateExportSummary();
}

function getFilteredExportRecords() {
  const selectedParamIds = Array.from(
    document.querySelectorAll('.exp-param-cb:checked')
  ).map((cb) => cb.value);

  const startInput = document.getElementById('exp-time-start');
  const endInput = document.getElementById('exp-time-end');
  const timeStart = startInput && startInput.value ? startInput.value : '00:00';
  const timeEnd = endInput && endInput.value ? endInput.value : '23:59';

  const sortedDates = Array.from(selectedExportDates).sort();
  const startDate = sortedDates[0] || '';
  const endDate = sortedDates[sortedDates.length - 1] || '';
  const isSingleDay = !startDate || !endDate || startDate === endDate;
  const isFullDay = timeStart === '00:00' && timeEnd === '23:59';
  const startDt = `${startDate} ${timeStart}:00`;
  const endDt = `${endDate} ${timeEnd}:59`;

  return logRecords
    .filter((r) => {
      if (!selectedExportDates.has(r.dateIso)) return false;
      if (!selectedParamIds.includes(r.paramId)) return false;
      if (isFullDay) return true;
      if (isSingleDay) {
        const rHM = (r.time || '').slice(0, 5);
        return rHM >= timeStart && rHM <= timeEnd;
      }
      const rowDt = `${r.dateIso} ${(r.time || '00:00:00').slice(0, 8)}`;
      return rowDt >= startDt && rowDt <= endDt;
    })
    .sort((a, b) => {
      const dtA = a.timestampIso || `${a.dateIso} ${a.time || ''}`;
      const dtB = b.timestampIso || `${b.dateIso} ${b.time || ''}`;
      const cmp = dtB.localeCompare(dtA);
      if (cmp !== 0) return cmp;
      return (b.id || 0) - (a.id || 0);
    });
}

let exportSummarySeq = 0;

function updateExportSummary() {
  const summaryEl = document.getElementById('export-match-summary');
  if (!summaryEl) return;

  const selectedParamIds = Array.from(
    document.querySelectorAll('.exp-param-cb:checked')
  ).map((cb) => cb.value);

  if (selectedExportDates.size === 0 || selectedParamIds.length === 0) {
    summaryEl.innerHTML = `<span class="font-extrabold text-slate-900">0</span> baris data terpilih (<span class="font-bold text-[#16a34a]">${selectedParamIds.length}</span> parameter terpisah)`;
    return;
  }

  const timeStart = document.getElementById('exp-time-start')?.value || '00:00';
  const timeEnd = document.getElementById('exp-time-end')?.value || '23:59';
  const sortedDates = Array.from(selectedExportDates).sort();
  const seq = ++exportSummarySeq;

  // Tampilkan estimasi cepat sementara sambil mengambil hitung pasti dari SQLite
  if (typeof historyDateCounts !== 'undefined' && historyDateCounts.size > 0 && timeStart === '00:00' && timeEnd === '23:59') {
    let est = 0;
    sortedDates.forEach((d) => { est += (historyDateCounts.get(d) || 0); });
    const ratio = selectedParamIds.length / Math.max(1, hydroParams.length + soilParams.length);
    summaryEl.innerHTML = `<span class="font-extrabold text-slate-900">${Math.round(est * ratio)}</span> baris data terpilih (<span class="font-bold text-[#16a34a]">${selectedParamIds.length}</span> parameter terpisah)`;
  }

  const params = new URLSearchParams({
    dates: sortedDates.join(','),
    start_time: timeStart,
    end_time: timeEnd,
    param_ids: selectedParamIds.join(',')
  });
  fetch(`/api/history/count?${params.toString()}`, { cache: 'no-store' })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (seq !== exportSummarySeq || !data || typeof data.count !== 'number') return;
      summaryEl.innerHTML = `<span class="font-extrabold text-slate-900">${data.count}</span> baris data terpilih (<span class="font-bold text-[#16a34a]">${selectedParamIds.length}</span> parameter terpisah)`;
    })
    .catch(() => {});
}

async function confirmAndExport() {
  const selectedParamIds = Array.from(
    document.querySelectorAll('.exp-param-cb:checked')
  ).map((cb) => cb.value);

  if (selectedExportDates.size === 0 || selectedParamIds.length === 0) {
    showToast('Pilih minimal 1 tanggal dan 1 parameter untuk diekspor.', 'error');
    return;
  }

  // Ambil data asli dari database backend sesuai rentang tanggal & jam terpilih
  const sortedDates = Array.from(selectedExportDates).sort();
  const startDate = sortedDates[0];
  const endDate = sortedDates[sortedDates.length - 1];
  const timeStart = document.getElementById('exp-time-start')?.value || '00:00';
  const timeEnd = document.getElementById('exp-time-end')?.value || '23:59';
  const isSingleDay = startDate === endDate;
  const isFullDay = timeStart === '00:00' && timeEnd === '23:59';
  const startDt = `${startDate} ${timeStart}:00`;
  const endDt = `${endDate} ${timeEnd}:59`;

  let exportRecords = [];
  try {
    const params = new URLSearchParams({
      start_time: timeStart,
      end_time: timeEnd,
      limit: '0'
    });
    if (startDate && endDate) {
      params.set('start_date', startDate);
      params.set('end_date', endDate);
    }
    const res = await fetch(`/api/history?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.records) && data.records.length > 0) {
        const allParams = [...hydroParams, ...soilParams];
        const paramById = new Map(allParams.map((item) => [item.id, item]));
        const hydroIdSet = new Set(hydroParams.map((item) => item.id));
        exportRecords = data.records.map((rec) => {
          const p = paramById.get(rec.param_id);
          const isHydro = hydroIdSet.has(rec.param_id);
          const dateDisp = typeof formatDateDisplayCached === 'function'
            ? formatDateDisplayCached(rec.date_iso)
            : formatDateParts(new Date(rec.date_iso + 'T00:00:00')).display;
          const valNum = Number(rec.value);
          const minVal = p ? p.min : 0;
          const maxVal = p ? p.max : 0;
          const timeStr = rec.timestamp_iso ? rec.timestamp_iso.slice(11, 19) : rec.time_hm;

          return {
            id: rec.id,
            timestampIso: rec.timestamp_iso || `${rec.date_iso} ${timeStr}`,
            dateIso: rec.date_iso,
            dateDisplay: dateDisp,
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
        });
      }
    }
  } catch (err) {
    console.warn('Gagal memuat data ekspor khusus:', err);
  }

  const dataset = exportRecords.length > 0 ? exportRecords : logRecords;
  const selectedParamSet = new Set(selectedParamIds);
  const rows = dataset
    .filter((r) => {
      if (!selectedExportDates.has(r.dateIso)) return false;
      if (!selectedParamSet.has(r.paramId)) return false;
      if (isFullDay) return true;
      if (isSingleDay) {
        const rHM = (r.time || '').slice(0, 5);
        return rHM >= timeStart && rHM <= timeEnd;
      }
      const rowDt = `${r.dateIso} ${(r.time || '00:00:00').slice(0, 8)}`;
      return rowDt >= startDt && rowDt <= endDt;
    })
    .sort((a, b) => {
      // Urutan hasil ekspor: dari tanggal & waktu terawal hingga terbaru (Ascending)
      const dtA = a.timestampIso || `${a.dateIso} ${a.time || ''}`;
      const dtB = b.timestampIso || `${b.dateIso} ${b.time || ''}`;
      if (dtA < dtB) return -1;
      if (dtA > dtB) return 1;
      return (a.id || 0) - (b.id || 0);
    });

  if (rows.length === 0) {
    showToast('Tidak ada data yang cocok dengan filter tanggal/parameter terpilih.', 'error');
    return;
  }

  // Muat riwayat aktivasi pompa (AB Mix Y000, Pengenceran Y004, pH Up Y002, pH Down Y003) untuk tanggal terpilih
  let pumpLogs = [];
  try {
    const datesArr = Array.from(selectedExportDates).sort();
    const startD = datesArr[0] || '';
    const endD = datesArr[datesArr.length - 1] || startD;
    const pRes = await fetch(`/api/pump-history?start_date=${startD}&end_date=${endD}`);
    if (pRes.ok) {
      const pData = await pRes.json();
      pumpLogs = (pData.records || []).slice().sort((a, b) => (a.start_time || '').localeCompare(b.start_time || ''));
    }
  } catch (err) {
    console.warn('Gagal memuat log riwayat pompa:', err);
  }

  if (exportFormat === 'csv') {
    exportToCSV(rows, selectedParamIds, pumpLogs);
  } else if (exportFormat === 'word') {
    await exportToWord(rows, selectedParamIds, pumpLogs);
  } else if (exportFormat === 'json') {
    exportToJSON(rows, selectedParamIds, pumpLogs);
  } else if (exportFormat === 'html') {
    await exportToHTML(rows, selectedParamIds, pumpLogs);
  } else if (exportFormat === 'pdf') {
    await exportToPDF(rows, selectedParamIds, pumpLogs);
  } else {
    await exportToExcel(rows, selectedParamIds, pumpLogs);
  }

  closeExportModal();
}

function sanitizeFileOrSheetName(name) {
  return name
    .replace(/[\\\/\?\*\[\]:]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 31);
}

function renderOffscreenChartImage(param, rows = null) {
  const canvas = document.createElement('canvas');
  const w = 880;
  const h = 300;
  canvas.width = w;
  canvas.height = h;

  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  const hasCustomRows = Array.isArray(rows) && rows.length > 0;
  let values = [];
  let labels = [];
  let periodText = '';
  const decimals = typeof param.decimals === 'number' ? param.decimals : 1;
  const threshMin = typeof param.min === 'number' ? param.min : 0;
  const threshMax = typeof param.max === 'number' ? param.max : 100;

  if (hasCustomRows) {
    const sorted = [...rows].sort((a, b) => {
      const dtA = `${a.dateIso || ''} ${a.time || ''}`;
      const dtB = `${b.dateIso || ''} ${b.time || ''}`;
      return dtA.localeCompare(dtB);
    });
    values = sorted.map((r) => Number(r.value));

    labels = sorted.map((r) => {
      const timeHM = (r.time || '').slice(0, 5);
      const dayStr = r.dateDisplay ? r.dateDisplay.slice(0, 6).trim() : (r.dateIso ? r.dateIso.slice(5) : '');
      return `${dayStr} ${timeHM}`;
    });

    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const firstTimeHM = (first.time || '').slice(0, 5);
    const lastTimeHM = (last.time || '').slice(0, 5);
    const firstDay = first.dateDisplay || first.dateIso;
    const lastDay = last.dateDisplay || last.dateIso;
    if (first.dateIso !== last.dateIso) {
      periodText = `Rentang: ${firstDay} ${firstTimeHM} – ${lastDay} ${lastTimeHM} (${sorted.length} data)`;
    } else {
      periodText = `Rentang: ${firstDay} (${firstTimeHM} – ${lastTimeHM}) • ${sorted.length} data`;
    }
  } else {
    values = Array.isArray(param.history) && param.history.length > 0 ? param.history : [threshMin, threshMax];
    labels = values.map((_, idx) => (typeof timeLabels !== 'undefined' && timeLabels[idx]) || '');
    periodText = 'Data Real-time Terkini';
  }

  const allNumbers = [...values, threshMin, threshMax];
  const rawMin = Math.min(...allNumbers);
  const rawMax = Math.max(...allNumbers);
  const span = rawMax - rawMin || 1;
  const yMin = rawMin - span * 0.16;
  const yMax = rawMax + span * 0.16;

  const padLeft = 88;
  const padRight = 28;
  const padTop = 44;
  const padBottom = 38;
  const plotW = w - padLeft - padRight;
  const plotH = h - padTop - padBottom;

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`Grafik Perkembangan: ${param.name} (${param.unit})`, padLeft, 17);

  if (periodText) {
    ctx.font = '500 10.5px sans-serif';
    ctx.fillStyle = '#64748b';
    ctx.fillText(periodText, padLeft, 32);
  }

  ctx.font = '600 10.5px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#2563eb';
  ctx.fillText(`--- Min: ${threshMin.toFixed(decimals)} ${param.unit}`, w - padRight, 17);
  ctx.fillStyle = '#dc2626';
  ctx.fillText(`--- Max: ${threshMax.toFixed(decimals)} ${param.unit}`, w - padRight - 140, 17);
  ctx.fillStyle = '#16a34a';
  ctx.fillText(`● Terukur`, w - padRight - 285, 17);

  ctx.font = '600 11px sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const gridLines = 5;

  for (let i = 0; i <= gridLines; i++) {
    const ratio = i / gridLines;
    const y = padTop + ratio * plotH;
    const val = yMax - ratio * (yMax - yMin);

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(w - padRight, y);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.fillText(`${val.toFixed(decimals)} ${param.unit}`, padLeft - 10, y);
  }

  const mapY = (v) => padTop + ((yMax - v) / (yMax - yMin)) * plotH;

  const yMaxThresh = mapY(threshMax);
  ctx.save();
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(padLeft, yMaxThresh);
  ctx.lineTo(w - padRight, yMaxThresh);
  ctx.stroke();
  ctx.restore();

  const yMinThresh = mapY(threshMin);
  ctx.save();
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(padLeft, yMinThresh);
  ctx.lineTo(w - padRight, yMinThresh);
  ctx.stroke();
  ctx.restore();

  const pts = values.map((val, idx) => ({
    x: padLeft + (values.length <= 1 ? plotW / 2 : (idx / (values.length - 1)) * plotW),
    y: mapY(val),
    val,
    label: labels[idx] || '',
    isWarn: val < threshMin || val > threshMax
  }));

  if (pts.length > 1) {
    const grad = ctx.createLinearGradient(0, padTop, 0, padTop + plotH);
    grad.addColorStop(0, 'rgba(22, 163, 74, 0.22)');
    grad.addColorStop(1, 'rgba(22, 163, 74, 0.02)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, padTop + plotH);
    pts.forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.lineTo(pts[pts.length - 1].x, padTop + plotH);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = '#16a34a';
  ctx.lineWidth = pts.length > 200 ? 1.8 : 2.5;
  ctx.beginPath();
  pts.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();

  const drawEveryDot = pts.length <= 40;
  const drawDots = pts.length <= 150;
  pts.forEach((p) => {
    if (drawEveryDot || p.isWarn || (drawDots && pts.length <= 80)) {
      ctx.fillStyle = p.isWarn ? '#dc2626' : '#16a34a';
      ctx.beginPath();
      const dotRadius = p.isWarn ? 4 : (pts.length > 40 ? 2.5 : 3.8);
      ctx.arc(p.x, p.y, dotRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  const labelIndices = new Set();
  labelIndices.add(0);
  labelIndices.add(pts.length - 1);
  const targetLabelCount = 7;
  const numIntervals = Math.min(targetLabelCount - 1, pts.length - 1);
  if (numIntervals > 1) {
    for (let i = 1; i < numIntervals; i++) {
      const idx = Math.round((i * (pts.length - 1)) / numIntervals);
      labelIndices.add(idx);
    }
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = '600 10.5px sans-serif';
  ctx.fillStyle = '#475569';

  labelIndices.forEach((idx) => {
    const p = pts[idx];
    if (!p || !p.label) return;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p.x, padTop + plotH);
    ctx.lineTo(p.x, padTop + plotH + 4);
    ctx.stroke();

    ctx.fillText(p.label, p.x, padTop + plotH + 7);
  });

  return canvas.toDataURL('image/png');
}

function formatPumpActivationRow(p, isTds, param) {
  let decimals = 2;
  let unit = '';
  if (param) {
    if (param.id === 'tds') {
      decimals = 0;
      unit = ' ppm';
    } else if (param.id === 'ph_hydro') {
      decimals = 2;
      unit = '';
    } else if (param.id && param.id.startsWith('moist_pot')) {
      decimals = param.decimals != null ? param.decimals : 0;
      unit = ' %';
    } else {
      decimals = param.decimals != null ? param.decimals : 1;
      unit = param.unit ? ` ${param.unit}` : '';
    }
  } else {
    decimals = isTds ? 0 : 2;
    unit = isTds ? ' ppm' : '';
  }

  const valBefore = (p.initial_value != null && !isNaN(p.initial_value))
    ? Number(p.initial_value).toFixed(decimals) + unit
    : '-';
  const valAfter = (p.final_value != null && !isNaN(p.final_value))
    ? Number(p.final_value).toFixed(decimals) + unit
    : '-';
  let delta = '-';
  if (p.initial_value != null && !isNaN(p.initial_value) && p.final_value != null && !isNaN(p.final_value)) {
    const diff = Number(p.final_value) - Number(p.initial_value);
    const sign = diff > 0 ? '+' : '';
    delta = `${sign}${diff.toFixed(decimals)}${unit}`;
  }
  return { valBefore, valAfter, delta };
}

function exportToCSV(rows, selectedParamIds, pumpLogs = []) {
  const allParams = [...hydroParams, ...soilParams].filter((p) =>
    selectedParamIds.includes(p.id)
  );
  const dateStr = formatDateParts(new Date()).iso;
  let fileCount = 0;

  allParams.forEach((param) => {
    const paramRows = rows.filter((r) => r.paramId === param.id);
    if (paramRows.length === 0) return;
    fileCount += 1;

    const header = ['Tanggal', 'Waktu', 'Media', 'Parameter', 'Nilai Terukur', 'Satuan', 'Setpoint Min', 'Setpoint Max', 'Status'];
    const lines = [header.join(',')];

    paramRows.forEach((r) => {
      lines.push([
        `"${r.dateDisplay}"`,
        `"${r.time}"`,
        `"${r.mediaLabel}"`,
        `"${r.paramName}"`,
        r.value.toFixed(r.decimals),
        `"${r.unit}"`,
        r.min.toFixed(r.decimals),
        r.max.toFixed(r.decimals),
        `"${r.isWarn ? 'Peringatan' : 'Normal'}"`
      ].join(','));
    });

    // Tambahkan tabel informasi aktivasi pompa / penyiraman jika parameter adalah TDS, pH Air, atau Kelembapan Pot 1-3
    const isTds = param.id === 'tds';
    const isPh = param.id === 'ph_hydro';
    const isMoist1 = param.id === 'moist_pot1';
    const isMoist2 = param.id === 'moist_pot2';
    const isMoist3 = param.id === 'moist_pot3';
    const isMoist = isMoist1 || isMoist2 || isMoist3;

    if (isTds || isPh || isMoist) {
      let relevantPumps = [];
      let defaultValve = '-';
      let bannerTitle = '';
      let colHeader = '';

      if (isTds) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'tds' || p.pump_register === 'Y000' || p.pump_register === 'Y004' || p.pump_id === 'ab_mix' || p.pump_id === 'pengenceran');
        bannerTitle = '"=== TABEL INFORMASI AKTIVASI POMPA AB MIX (Y000) & POMPA PENGENCERAN (Y004) ==="';
        colHeader = '"No","Nama Pompa","Register PLC","Nilai TDS Sebelum","Nilai TDS Sesudah","Perubahan Nilai","Waktu Mulai (Menyala)","Waktu Berhenti (Mati)","Durasi Menyala","Status Pompa"';
      } else if (isPh) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'ph_hydro' || p.pump_register === 'Y002' || p.pump_register === 'Y003' || p.pump_id === 'ph_up' || p.pump_id === 'ph_down');
        bannerTitle = '"=== TABEL INFORMASI AKTIVASI POMPA PH UP (Y002) & PH DOWN (Y003) ==="';
        colHeader = '"No","Nama Pompa","Register PLC","Nilai pH Sebelum","Nilai pH Sesudah","Perubahan Nilai","Waktu Mulai (Menyala)","Waktu Berhenti (Mati)","Durasi Menyala","Status Pompa"';
      } else if (isMoist1) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot1' || p.pump_id === 'valve_pot1' || p.valve_register === 'Y005' || p.pump_register === 'Y005');
        defaultValve = 'Y005';
        bannerTitle = '"=== TABEL INFORMASI AKTIVASI PENYIRAMAN KELEMBAPAN POT 1 (VALVE 1: Y005, POMPA: Y010) ==="';
        colHeader = '"No","Register PLC Valve 1","Register PLC Pompa","Nilai Sensor Kelembapan Pot 1 Sebelum","Nilai Sensor Kelembapan Pot 1 Sesudah","Perubahan Nilai","Waktu Mulai (Menyala)","Waktu Berhenti (Mati)","Durasi Menyala","Status Pompa"';
      } else if (isMoist2) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot2' || p.pump_id === 'valve_pot2' || p.valve_register === 'Y006' || p.pump_register === 'Y006');
        defaultValve = 'Y006';
        bannerTitle = '"=== TABEL INFORMASI AKTIVASI PENYIRAMAN KELEMBAPAN POT 2 (VALVE 2: Y006, POMPA: Y010) ==="';
        colHeader = '"No","Register PLC Valve 2","Register PLC Pompa","Nilai Sensor Kelembapan Pot 2 Sebelum","Nilai Sensor Kelembapan Pot 2 Sesudah","Perubahan Nilai","Waktu Mulai (Menyala)","Waktu Berhenti (Mati)","Durasi Menyala","Status Pompa"';
      } else if (isMoist3) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot3' || p.pump_id === 'valve_pot3' || p.valve_register === 'Y007' || p.pump_register === 'Y007');
        defaultValve = 'Y007';
        bannerTitle = '"=== TABEL INFORMASI AKTIVASI PENYIRAMAN KELEMBAPAN POT 3 (VALVE 3: Y007, POMPA: Y010) ==="';
        colHeader = '"No","Register PLC Valve 3","Register PLC Pompa","Nilai Sensor Kelembapan Pot 3 Sebelum","Nilai Sensor Kelembapan Pot 3 Sesudah","Perubahan Nilai","Waktu Mulai (Menyala)","Waktu Berhenti (Mati)","Durasi Menyala","Status Pompa"';
      }

      lines.push('');
      lines.push(bannerTitle);
      lines.push(colHeader);

      if (relevantPumps.length > 0) {
        relevantPumps.forEach((p, pIdx) => {
          const { valBefore, valAfter, delta } = formatPumpActivationRow(p, isTds, param);
          if (isMoist) {
            lines.push([
              pIdx + 1,
              `"${p.valve_register || defaultValve}"`,
              `"${p.pump_register || 'Y010'}"`,
              `"${valBefore}"`,
              `"${valAfter}"`,
              `"${delta}"`,
              `"${p.start_time}"`,
              `"${p.end_time}"`,
              `"${p.duration_formatted}"`,
              '"Menyala (Nilai 1)"'
            ].join(','));
          } else {
            lines.push([
              pIdx + 1,
              `"${p.pump_name}"`,
              `"${p.pump_register}"`,
              `"${valBefore}"`,
              `"${valAfter}"`,
              `"${delta}"`,
              `"${p.start_time}"`,
              `"${p.end_time}"`,
              `"${p.duration_formatted}"`,
              '"Menyala (Nilai 1)"'
            ].join(','));
          }
        });
      } else {
        lines.push(isMoist ? '"Tidak ada catatan aktivasi penyiraman pada rentang tanggal terpilih."' : '"Tidak ada catatan pompa menyala pada rentang tanggal terpilih."');
      }
    }

    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `OmniFarm_${sanitizeFileOrSheetName(param.name)}_${dateStr}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  showToast(`${fileCount} file CSV terpisah per parameter berhasil diunduh.`, 'success');
}

async function exportToExcel(rows, selectedParamIds, pumpLogs = []) {
  if (typeof ExcelJS === 'undefined') {
    showToast('Library Excel belum siap. Silakan coba beberapa saat lagi.', 'error');
    return;
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'OmniFarm Smart Farming Platform';
  workbook.created = new Date();

  const allParams = [...hydroParams, ...soilParams].filter((p) =>
    selectedParamIds.includes(p.id)
  );
  let sheetCount = 0;

  for (const param of allParams) {
    const paramRows = rows.filter((r) => r.paramId === param.id);
    if (paramRows.length === 0) continue;
    sheetCount += 1;

    const sheetName = sanitizeFileOrSheetName(param.name);
    const sheet = workbook.addWorksheet(sheetName);

    sheet.columns = [
      { width: 17 }, // A: Tanggal / No
      { width: 22 }, // B: Waktu / Register Valve / Nama Pompa
      { width: 20 }, // C: Media / Register Pompa / Register PLC
      { width: 34 }, // D: Parameter / Nilai Sensor Sebelum
      { width: 34 }, // E: Nilai Terukur / Nilai Sensor Sesudah
      { width: 20 }, // F: Setpoint / Perubahan Nilai
      { width: 24 }, // G: Status / Waktu Mulai (Menyala)
      { width: 24 }, // H: Waktu Berhenti (Mati)
      { width: 18 }, // I: Durasi Menyala
      { width: 20 }  // J: Status Pompa
    ];

    sheet.mergeCells('A1:J1');
    const titleCell = sheet.getCell('A1');
    titleCell.value = `OmniFarm — Laporan Parameter: ${param.name} (${param.unit})`;
    titleCell.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF16A34A' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    sheet.getRow(1).height = 32;

    sheet.mergeCells('A2:J2');
    const subCell = sheet.getCell('A2');
    subCell.value = `Media: ${paramRows[0].mediaLabel}  |  Setpoint: ${param.min.toFixed(param.decimals)} – ${param.max.toFixed(param.decimals)} ${param.unit}  |  Laboratorium Cogno-Technology & AI - Universitas Padjadjaran`;
    subCell.font = { size: 10, color: { argb: 'FF15803D' }, bold: true };
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } };
    subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    sheet.getRow(2).height = 22;

    const headerRow = sheet.getRow(4);
    headerRow.values = ['Tanggal', 'Waktu', 'Media', 'Parameter', 'Nilai Terukur', 'Setpoint', 'Status'];
    headerRow.height = 24;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF15803D' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
      };
    });

    paramRows.forEach((r, idx) => {
      const row = sheet.getRow(5 + idx);
      row.height = 20;
      row.values = [
        r.dateDisplay,
        r.time,
        r.mediaLabel,
        r.paramName,
        `${r.value.toFixed(r.decimals)} ${r.unit}`,
        `${r.min.toFixed(r.decimals)} – ${r.max.toFixed(r.decimals)} ${r.unit}`,
        r.isWarn ? 'Peringatan' : 'Normal'
      ];
      row.eachCell((cell, colNum) => {
        if (idx % 2 === 1) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
        }
        cell.font = {
          size: 10,
          bold: colNum === 5 || colNum === 7,
          color: {
            argb:
              colNum === 7
                ? r.isWarn
                  ? 'FFDC2626'
                  : 'FF15803D'
                : 'FF0F172A'
          }
        };
        cell.alignment = { vertical: 'middle', horizontal: colNum === 4 ? 'left' : 'center' };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
        };
      });
    });

    const chartBase64 = renderOffscreenChartImage(param, paramRows);
    const imageId = workbook.addImage({
      base64: chartBase64,
      extension: 'png'
    });
    sheet.addImage(imageId, {
      tl: { col: 8, row: 3 },
      ext: { width: 540, height: 185 }
    });

    // Tambahkan tabel informasi aktivasi pompa / penyiraman jika parameter adalah TDS, pH Air, atau Kelembapan Pot 1-3
    const isTds = param.id === 'tds';
    const isPh = param.id === 'ph_hydro';
    const isMoist1 = param.id === 'moist_pot1';
    const isMoist2 = param.id === 'moist_pot2';
    const isMoist3 = param.id === 'moist_pot3';
    const isMoist = isMoist1 || isMoist2 || isMoist3;

    if (isTds || isPh || isMoist) {
      let relevantPumps = [];
      let defaultValve = '-';
      let pumpTitleText = '';
      let pumpSubText = '';
      let headerValues = [];

      if (isTds) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'tds' || p.pump_register === 'Y000' || p.pump_register === 'Y004' || p.pump_id === 'ab_mix' || p.pump_id === 'pengenceran');
        pumpTitleText = 'Tabel Informasi Aktivasi Pompa AB Mix (Y000) & Pompa Pengenceran (Y004)';
        pumpSubText = 'Riwayat pencatatan waktu mulai, waktu berakhir, durasi, serta nilai parameter sebelum dan sesudah pompa mati.';
        headerValues = [
          'No',
          'Nama Pompa',
          'Register PLC',
          'Nilai TDS Sebelum',
          'Nilai TDS Sesudah',
          'Perubahan Nilai',
          'Waktu Mulai (Menyala)',
          'Waktu Berakhir (Mati)',
          'Durasi Menyala',
          'Status Pompa'
        ];
      } else if (isPh) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'ph_hydro' || p.pump_register === 'Y002' || p.pump_register === 'Y003' || p.pump_id === 'ph_up' || p.pump_id === 'ph_down');
        pumpTitleText = 'Tabel Informasi Aktivasi Pompa pH Up (Y002) & Pompa pH Down (Y003)';
        pumpSubText = 'Riwayat pencatatan waktu mulai, waktu berakhir, durasi, serta nilai parameter sebelum dan sesudah pompa mati.';
        headerValues = [
          'No',
          'Nama Pompa',
          'Register PLC',
          'Nilai pH Sebelum',
          'Nilai pH Sesudah',
          'Perubahan Nilai',
          'Waktu Mulai (Menyala)',
          'Waktu Berakhir (Mati)',
          'Durasi Menyala',
          'Status Pompa'
        ];
      } else if (isMoist1) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot1' || p.pump_id === 'valve_pot1' || p.valve_register === 'Y005' || p.pump_register === 'Y005');
        defaultValve = 'Y005';
        pumpTitleText = 'Tabel Informasi Aktivasi Penyiraman Kelembapan Pot 1 (Register PLC Valve 1: Y005, Register PLC Pompa: Y010)';
        pumpSubText = 'Riwayat pencatatan waktu mulai, waktu berhenti, durasi, serta nilai sensor kelembapan sebelum dan sesudah penyiraman.';
        headerValues = [
          'No',
          'Register PLC Valve 1',
          'Register PLC Pompa',
          'Nilai Sensor Kelembapan Pot 1 Sebelum',
          'Nilai Sensor Kelembapan Pot 1 Sesudah',
          'Perubahan Nilai',
          'Waktu Mulai (Menyala)',
          'Waktu Berhenti (Mati)',
          'Durasi Menyala',
          'Status Pompa'
        ];
      } else if (isMoist2) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot2' || p.pump_id === 'valve_pot2' || p.valve_register === 'Y006' || p.pump_register === 'Y006');
        defaultValve = 'Y006';
        pumpTitleText = 'Tabel Informasi Aktivasi Penyiraman Kelembapan Pot 2 (Register PLC Valve 2: Y006, Register PLC Pompa: Y010)';
        pumpSubText = 'Riwayat pencatatan waktu mulai, waktu berhenti, durasi, serta nilai sensor kelembapan sebelum dan sesudah penyiraman.';
        headerValues = [
          'No',
          'Register PLC Valve 2',
          'Register PLC Pompa',
          'Nilai Sensor Kelembapan Pot 2 Sebelum',
          'Nilai Sensor Kelembapan Pot 2 Sesudah',
          'Perubahan Nilai',
          'Waktu Mulai (Menyala)',
          'Waktu Berhenti (Mati)',
          'Durasi Menyala',
          'Status Pompa'
        ];
      } else if (isMoist3) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot3' || p.pump_id === 'valve_pot3' || p.valve_register === 'Y007' || p.pump_register === 'Y007');
        defaultValve = 'Y007';
        pumpTitleText = 'Tabel Informasi Aktivasi Penyiraman Kelembapan Pot 3 (Register PLC Valve 3: Y007, Register PLC Pompa: Y010)';
        pumpSubText = 'Riwayat pencatatan waktu mulai, waktu berhenti, durasi, serta nilai sensor kelembapan sebelum dan sesudah penyiraman.';
        headerValues = [
          'No',
          'Register PLC Valve 3',
          'Register PLC Pompa',
          'Nilai Sensor Kelembapan Pot 3 Sebelum',
          'Nilai Sensor Kelembapan Pot 3 Sesudah',
          'Perubahan Nilai',
          'Waktu Mulai (Menyala)',
          'Waktu Berhenti (Mati)',
          'Durasi Menyala',
          'Status Pompa'
        ];
      }

      let curRowIdx = Math.max(4 + paramRows.length + 3, 16); // Beri jeda di bawah tabel monitoring dan grafik

      // Header Judul Tabel Pompa / Penyiraman
      sheet.mergeCells(`A${curRowIdx}:J${curRowIdx}`);
      const pumpTitleCell = sheet.getCell(`A${curRowIdx}`);
      pumpTitleCell.value = pumpTitleText;
      pumpTitleCell.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
      pumpTitleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
      pumpTitleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      sheet.getRow(curRowIdx).height = 24;

      curRowIdx += 1;
      // Subtitle / Deskripsi
      sheet.mergeCells(`A${curRowIdx}:J${curRowIdx}`);
      const pumpSubCell = sheet.getCell(`A${curRowIdx}`);
      pumpSubCell.value = pumpSubText;
      pumpSubCell.font = { size: 9, italic: true, color: { argb: 'FF475569' } };
      pumpSubCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDFA' } };
      pumpSubCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      sheet.getRow(curRowIdx).height = 18;

      curRowIdx += 1;
      // Header Kolom
      const pumpHeaderRow = sheet.getRow(curRowIdx);
      pumpHeaderRow.values = headerValues;
      pumpHeaderRow.height = 22;
      pumpHeaderRow.eachCell((cell) => {
        cell.font = { bold: true, size: 9.5, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF115E59' } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
        };
      });

      if (relevantPumps.length > 0) {
        relevantPumps.forEach((p, pIdx) => {
          curRowIdx += 1;
          const pRow = sheet.getRow(curRowIdx);
          pRow.height = 20;
          const { valBefore, valAfter, delta } = formatPumpActivationRow(p, isTds, param);
          if (isMoist) {
            pRow.values = [
              pIdx + 1,
              p.valve_register || defaultValve,
              p.pump_register || 'Y010',
              valBefore,
              valAfter,
              delta,
              p.start_time,
              p.end_time,
              p.duration_formatted,
              'Menyala (Nilai 1)'
            ];
          } else {
            pRow.values = [
              pIdx + 1,
              p.pump_name,
              p.pump_register,
              valBefore,
              valAfter,
              delta,
              p.start_time,
              p.end_time,
              p.duration_formatted,
              'Menyala (Nilai 1)'
            ];
          }
          pRow.eachCell((cell, colNum) => {
            if (pIdx % 2 === 1) {
              cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
            }
            cell.font = {
              size: 9.5,
              bold: isMoist
                ? (colNum === 2 || colNum === 3 || colNum === 4 || colNum === 5 || colNum === 6 || colNum === 9 || colNum === 10)
                : (colNum === 2 || colNum === 4 || colNum === 5 || colNum === 9),
              color: { argb: colNum === 10 ? 'FF15803D' : (colNum === 6 ? 'FF0F766E' : 'FF0F172A') }
            };
            cell.alignment = {
              vertical: 'middle',
              horizontal: (!isMoist && colNum === 2) ? 'left' : 'center'
            };
            cell.border = {
              top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
              right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
            };
          });
        });
      } else {
        curRowIdx += 1;
        sheet.mergeCells(`A${curRowIdx}:J${curRowIdx}`);
        const emptyCell = sheet.getCell(`A${curRowIdx}`);
        emptyCell.value = isMoist
          ? 'Tidak ada catatan aktivasi penyiraman pada rentang tanggal terpilih.'
          : 'Tidak ada catatan pompa menyala pada rentang tanggal terpilih.';
        emptyCell.font = { italic: true, size: 9.5, color: { argb: 'FF64748B' } };
        emptyCell.alignment = { vertical: 'middle', horizontal: 'center' };
        sheet.getRow(curRowIdx).height = 22;
      }
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `OmniFarm_Laporan_Per_Parameter_${formatDateParts(new Date()).iso}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast(`File Excel (${sheetCount} sheet terpisah per parameter) berhasil diunduh.`, 'success');
}

let cachedExportLogos = null;
async function loadOmniFarmLogosForExport() {
  if (cachedExportLogos) return cachedExportLogos;
  const loadImg = (src) => new Promise((resolve, reject) => {
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = src;
  });
  try {
    const [iconImg, fullImg] = await Promise.all([
      loadImg('/logo.png'),
      loadImg('/logo-omnifarm.png').catch(() => loadImg('/logo.png'))
    ]);

    const iw = iconImg.naturalWidth || 512;
    const ih = iconImg.naturalHeight || 512;
    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = iw;
    fullCanvas.height = ih;
    fullCanvas.getContext('2d').drawImage(iconImg, 0, 0, iw, ih);
    const fullDataUrl = fullCanvas.toDataURL('image/png');

    const ww = fullImg.naturalWidth || 512;
    const wh = fullImg.naturalHeight || 512;
    const wmCanvas = document.createElement('canvas');
    wmCanvas.width = ww;
    wmCanvas.height = wh;
    const wctx = wmCanvas.getContext('2d');
    wctx.drawImage(fullImg, 0, 0, ww, wh);
    const imgData = wctx.getImageData(0, 0, ww, wh);
    const d = imgData.data;
    for (let p = 0; p < d.length; p += 4) {
      if (d[p] > 240 && d[p + 1] > 240 && d[p + 2] > 240) {
        d[p + 3] = 0;
      } else {
        d[p + 3] = Math.round(d[p + 3] * 0.11);
      }
    }
    wctx.putImageData(imgData, 0, 0);
    const watermarkDataUrl = wmCanvas.toDataURL('image/png');

    cachedExportLogos = { fullDataUrl, watermarkDataUrl };
    return cachedExportLogos;
  } catch (err) {
    return { fullDataUrl: '', watermarkDataUrl: '' };
  }
}

async function exportToPDF(rows, selectedParamIds, pumpLogs = []) {
  if (!window.jspdf || !window.jspdf.jsPDF) {
    showToast('Library PDF belum siap. Silakan coba beberapa saat lagi.', 'error');
    return;
  }

  const logos = await loadOmniFarmLogosForExport();
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const printTimestamp = `${formatDateParts(new Date()).display} ${formatClock(new Date())}`;

  const drawPdfPageWatermark = () => {
    if (logos.watermarkDataUrl) {
      const wmSize = 115;
      doc.addImage(logos.watermarkDataUrl, 'PNG', (pageW - wmSize) / 2, (pageH - wmSize) / 2, wmSize, wmSize);
    }
  };

  const allParams = [...hydroParams, ...soilParams].filter((p) =>
    selectedParamIds.includes(p.id)
  );
  let renderedSections = 0;

  allParams.forEach((param) => {
    const paramRows = rows.filter((r) => r.paramId === param.id);
    if (paramRows.length === 0) return;

    if (renderedSections > 0) {
      doc.addPage();
    }
    renderedSections += 1;

    doc.setFillColor(22, 163, 74);
    doc.roundedRect(14, 12, pageW - 28, 26, 3, 3, 'F');
    if (logos.fullDataUrl) {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(17, 14.5, 21, 21, 2.5, 2.5, 'F');
      doc.addImage(logos.fullDataUrl, 'PNG', 18, 15.5, 19, 19);
    }
    const textX = logos.fullDataUrl ? 42 : 19;
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(13.5);
    doc.setFont('helvetica', 'bold');
    doc.text('OmniFarm — Laporan Pemantauan Smart Farming', textX, 21.5);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(220, 252, 231);
    doc.text('Laboratorium Cogno-Technology and Artificial Intelligence • Universitas Padjadjaran', textX, 28);
    doc.setFontSize(8);
    doc.setTextColor(187, 247, 208);
    doc.text(`Dicetak: ${printTimestamp}  •  Total Rekaman Parameter: ${paramRows.length} data`, textX, 33.8);

    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(187, 247, 208);
    doc.setLineWidth(0.35);
    doc.roundedRect(14, 41.5, pageW - 28, 14, 2.5, 2.5, 'FD');

    doc.setTextColor(21, 128, 61);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.text(`Parameter: ${param.name} (${param.unit})`, 19, 50);

    doc.setTextColor(51, 65, 85);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.text(
      `Media: ${paramRows[0].mediaLabel}   |   Setpoint: ${param.min.toFixed(param.decimals)} – ${param.max.toFixed(param.decimals)} ${param.unit}`,
      pageW - 19,
      50,
      { align: 'right' }
    );

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(14, 59, pageW - 28, 62, 2.5, 2.5, 'S');
    const chartImg = renderOffscreenChartImage(param, paramRows);
    doc.addImage(chartImg, 'PNG', 15, 60, pageW - 30, 60);

    doc.autoTable({
      startY: 125,
      margin: { top: 16, left: 14, right: 14, bottom: 18 },
      head: [['Tanggal', 'Waktu', 'Media', 'Parameter', 'Nilai Terukur', 'Setpoint', 'Status']],
      body: paramRows.map((r) => [
        r.dateDisplay,
        r.time,
        r.mediaLabel,
        r.paramName,
        `${r.value.toFixed(r.decimals)} ${r.unit}`,
        `${r.min.toFixed(r.decimals)} – ${r.max.toFixed(r.decimals)} ${r.unit}`,
        r.isWarn ? 'Peringatan' : 'Normal'
      ]),
      theme: 'grid',
      styles: {
        fontSize: 8,
        cellPadding: 2.6,
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        textColor: [15, 23, 42],
        valign: 'middle'
      },
      headStyles: {
        fillColor: [22, 163, 74],
        textColor: 255,
        fontSize: 8.5,
        fontStyle: 'bold',
        halign: 'center'
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252]
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 25 },
        1: { halign: 'center', cellWidth: 16 },
        2: { halign: 'center', cellWidth: 24 },
        3: { halign: 'left', cellWidth: 34, fontStyle: 'bold' },
        4: { halign: 'center', cellWidth: 27, fontStyle: 'bold' },
        5: { halign: 'center', cellWidth: 33 },
        6: { halign: 'center', cellWidth: 23 }
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 6) {
          const isWarn = data.cell.raw === 'Peringatan';
          data.cell.styles.textColor = isWarn ? [220, 38, 38] : [21, 128, 61];
          data.cell.styles.fontStyle = 'bold';
        }
      }
    });

    // Tambahkan tabel informasi aktivasi pompa / penyiraman jika parameter adalah TDS, pH Air, atau Kelembapan Pot 1-3
    const isTds = param.id === 'tds';
    const isPh = param.id === 'ph_hydro';
    const isMoist1 = param.id === 'moist_pot1';
    const isMoist2 = param.id === 'moist_pot2';
    const isMoist3 = param.id === 'moist_pot3';
    const isMoist = isMoist1 || isMoist2 || isMoist3;

    if (isTds || isPh || isMoist) {
      let relevantPumps = [];
      let defaultValve = '-';
      let pumpTitle = '';
      let headRow = [];

      if (isTds) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'tds' || p.pump_register === 'Y000' || p.pump_register === 'Y004' || p.pump_id === 'ab_mix' || p.pump_id === 'pengenceran');
        pumpTitle = 'Tabel Informasi Aktivasi Pompa AB Mix (Y000) & Pompa Pengenceran (Y004)';
        headRow = ['No', 'Nama Pompa', 'Register PLC', 'TDS Sebelum', 'TDS Sesudah', 'Perubahan', 'Waktu Mulai', 'Waktu Selesai', 'Durasi', 'Status'];
      } else if (isPh) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'ph_hydro' || p.pump_register === 'Y002' || p.pump_register === 'Y003' || p.pump_id === 'ph_up' || p.pump_id === 'ph_down');
        pumpTitle = 'Tabel Informasi Aktivasi Pompa pH Up (Y002) & Pompa pH Down (Y003)';
        headRow = ['No', 'Nama Pompa', 'Register PLC', 'pH Sebelum', 'pH Sesudah', 'Perubahan', 'Waktu Mulai', 'Waktu Selesai', 'Durasi', 'Status'];
      } else if (isMoist1) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot1' || p.pump_id === 'valve_pot1' || p.valve_register === 'Y005' || p.pump_register === 'Y005');
        defaultValve = 'Y005';
        pumpTitle = 'Tabel Informasi Aktivasi Penyiraman Kelembapan Pot 1 (Valve 1: Y005, Pompa: Y010)';
        headRow = ['No', 'Reg Valve 1', 'Reg Pompa', 'Sensor Sebelum', 'Sensor Sesudah', 'Perubahan', 'Waktu Mulai', 'Waktu Berhenti', 'Durasi', 'Status'];
      } else if (isMoist2) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot2' || p.pump_id === 'valve_pot2' || p.valve_register === 'Y006' || p.pump_register === 'Y006');
        defaultValve = 'Y006';
        pumpTitle = 'Tabel Informasi Aktivasi Penyiraman Kelembapan Pot 2 (Valve 2: Y006, Pompa: Y010)';
        headRow = ['No', 'Reg Valve 2', 'Reg Pompa', 'Sensor Sebelum', 'Sensor Sesudah', 'Perubahan', 'Waktu Mulai', 'Waktu Berhenti', 'Durasi', 'Status'];
      } else if (isMoist3) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot3' || p.pump_id === 'valve_pot3' || p.valve_register === 'Y007' || p.pump_register === 'Y007');
        defaultValve = 'Y007';
        pumpTitle = 'Tabel Informasi Aktivasi Penyiraman Kelembapan Pot 3 (Valve 3: Y007, Pompa: Y010)';
        headRow = ['No', 'Reg Valve 3', 'Reg Pompa', 'Sensor Sebelum', 'Sensor Sesudah', 'Perubahan', 'Waktu Mulai', 'Waktu Berhenti', 'Durasi', 'Status'];
      }

      let curY = doc.lastAutoTable.finalY + 10;
      // Jika sisa halaman tidak cukup untuk judul + tabel pompa, buat halaman baru
      if (curY + 45 > pageH - 18) {
        doc.addPage();
        curY = 20;
      }

      // Banner Header Tabel Pompa
      doc.setFillColor(240, 253, 250);
      doc.setDrawColor(153, 246, 228);
      doc.setLineWidth(0.35);
      doc.roundedRect(14, curY, pageW - 28, 11, 2, 2, 'FD');

      doc.setTextColor(15, 118, 110);
      doc.setFontSize(9.5);
      doc.setFont('helvetica', 'bold');
      doc.text(pumpTitle, 19, curY + 5);

      doc.setTextColor(100, 116, 139);
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'normal');
      doc.text(isMoist ? 'Riwayat aktivasi penyiraman, durasi, serta nilai kelembapan sebelum dan sesudah penyiraman' : 'Riwayat aktivasi pompa menyala, durasi, serta nilai parameter sebelum dan sesudah pompa mati', 19, curY + 8.8);

      const pumpTableBody = relevantPumps.length > 0
        ? relevantPumps.map((p, pIdx) => {
            const { valBefore, valAfter, delta } = formatPumpActivationRow(p, isTds, param);
            if (isMoist) {
              return [
                pIdx + 1,
                p.valve_register || defaultValve,
                p.pump_register || 'Y010',
                valBefore,
                valAfter,
                delta,
                p.start_time,
                p.end_time,
                p.duration_formatted,
                'Menyala (Nilai 1)'
              ];
            }
            return [
              pIdx + 1,
              p.pump_name,
              p.pump_register,
              valBefore,
              valAfter,
              delta,
              p.start_time,
              p.end_time,
              p.duration_formatted,
              'Menyala (Nilai 1)'
            ];
          })
        : [['-', isMoist ? 'Tidak ada catatan penyiraman pada rentang tanggal terpilih.' : 'Tidak ada catatan pompa menyala pada rentang tanggal terpilih.', '-', '-', '-', '-', '-', '-', '-', '-']];

      doc.autoTable({
        startY: curY + 13,
        margin: { top: 16, left: 14, right: 14, bottom: 18 },
        head: [headRow],
        body: pumpTableBody,
        theme: 'grid',
        styles: {
          fontSize: 7.5,
          cellPadding: 2.2,
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
          textColor: [15, 23, 42],
          valign: 'middle'
        },
        headStyles: {
          fillColor: [15, 118, 110],
          textColor: 255,
          fontSize: 8,
          fontStyle: 'bold',
          halign: 'center'
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252]
        },
        columnStyles: {
          0: { halign: 'center', cellWidth: 8 },
          1: { halign: isMoist ? 'center' : 'left', cellWidth: 28, fontStyle: 'bold' },
          2: { halign: 'center', cellWidth: 16 },
          3: { halign: 'center', cellWidth: 18 },
          4: { halign: 'center', cellWidth: 18 },
          5: { halign: 'center', cellWidth: 16, fontStyle: 'bold' },
          6: { halign: 'center', cellWidth: 25 },
          7: { halign: 'center', cellWidth: 25 },
          8: { halign: 'center', cellWidth: 14, fontStyle: 'bold' },
          9: { halign: 'center', cellWidth: 14 }
        },
        didParseCell: (data) => {
          if (data.section === 'body' && data.column.index === 9) {
            if (data.cell.raw && data.cell.raw.includes('Menyala')) {
              data.cell.styles.textColor = [21, 128, 61];
              data.cell.styles.fontStyle = 'bold';
            }
          }
        }
      });
    }
  });

  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    drawPdfPageWatermark();
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(`Halaman ${i} dari ${totalPages}`, pageW - 14, pageH - 8, { align: 'right' });
  }

  doc.save(`OmniFarm_Laporan_Per_Parameter_${formatDateParts(new Date()).iso}.pdf`);
  showToast(`File PDF (${renderedSections} bagian terpisah per parameter) berhasil diunduh.`, 'success');
}

async function exportToWord(rows, selectedParamIds, pumpLogs = []) {
  const logos = await loadOmniFarmLogosForExport();
  const allParams = [...hydroParams, ...soilParams].filter((p) =>
    selectedParamIds.includes(p.id)
  );
  const printTimestamp = `${formatDateParts(new Date()).display} ${formatClock(new Date())}`;
  let renderedSections = 0;
  let sectionsHtml = '';

  allParams.forEach((param) => {
    const paramRows = rows.filter((r) => r.paramId === param.id);
    if (paramRows.length === 0) return;

    const pageBreak = renderedSections > 0
      ? `<br clear="all" style="mso-special-character:line-break; page-break-before:always;" />`
      : '';
    renderedSections += 1;

    const mediaLabel = paramRows[0].mediaLabel;
    const chartImg = renderOffscreenChartImage(param, paramRows);

    const rowsHtml = paramRows
      .map(
        (r, idx) => `
        <tr style="background-color:${idx % 2 === 1 ? '#f8fafc' : '#ffffff'};">
          <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center;">${r.dateDisplay}</td>
          <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center;">${r.time}</td>
          <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center;">${r.mediaLabel}</td>
          <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:left; font-weight:bold;">${r.paramName}</td>
          <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center; font-weight:bold; color:${r.isWarn ? '#dc2626' : '#0f172a'};">${r.value.toFixed(r.decimals)} ${r.unit}</td>
          <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center;">${r.min.toFixed(r.decimals)} – ${r.max.toFixed(r.decimals)} ${r.unit}</td>
          <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center; font-weight:bold; color:${r.isWarn ? '#dc2626' : '#15803d'};">${r.isWarn ? 'Peringatan' : 'Normal'}</td>
        </tr>
      `
      )
      .join('');

    // Tambahkan tabel pompa / penyiraman untuk TDS, pH Air, dan Kelembapan Pot 1-3
    const isTds = param.id === 'tds';
    const isPh = param.id === 'ph_hydro';
    const isMoist1 = param.id === 'moist_pot1';
    const isMoist2 = param.id === 'moist_pot2';
    const isMoist3 = param.id === 'moist_pot3';
    const isMoist = isMoist1 || isMoist2 || isMoist3;
    let pumpTableHtml = '';

    if (isTds || isPh || isMoist) {
      let relevantPumps = [];
      let defaultValve = '-';
      let pumpTitle = '';
      let thCol2 = 'Nama Pompa';
      let thCol3 = 'Register PLC';
      let thCol4 = isTds ? 'TDS Sebelum' : 'pH Sebelum';
      let thCol5 = isTds ? 'TDS Sesudah' : 'pH Sesudah';
      let thCol8 = 'Waktu Selesai (Mati)';

      if (isTds) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'tds' || p.pump_register === 'Y000' || p.pump_register === 'Y004' || p.pump_id === 'ab_mix' || p.pump_id === 'pengenceran');
        pumpTitle = 'Tabel Informasi Aktivasi Pompa AB Mix (Y000) & Pompa Pengenceran (Y004)';
      } else if (isPh) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'ph_hydro' || p.pump_register === 'Y002' || p.pump_register === 'Y003' || p.pump_id === 'ph_up' || p.pump_id === 'ph_down');
        pumpTitle = 'Tabel Informasi Aktivasi Pompa pH Up (Y002) & Pompa pH Down (Y003)';
      } else if (isMoist1) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot1' || p.pump_id === 'valve_pot1' || p.valve_register === 'Y005' || p.pump_register === 'Y005');
        defaultValve = 'Y005';
        pumpTitle = 'Tabel Informasi Aktivasi Penyiraman Kelembapan Pot 1 (Register PLC Valve 1: Y005, Register PLC Pompa: Y010)';
        thCol2 = 'Register PLC Valve 1';
        thCol3 = 'Register PLC Pompa';
        thCol4 = 'Nilai Sensor Kelembapan Pot 1 Sebelum';
        thCol5 = 'Nilai Sensor Kelembapan Pot 1 Sesudah';
        thCol8 = 'Waktu Berhenti (Mati)';
      } else if (isMoist2) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot2' || p.pump_id === 'valve_pot2' || p.valve_register === 'Y006' || p.pump_register === 'Y006');
        defaultValve = 'Y006';
        pumpTitle = 'Tabel Informasi Aktivasi Penyiraman Kelembapan Pot 2 (Register PLC Valve 2: Y006, Register PLC Pompa: Y010)';
        thCol2 = 'Register PLC Valve 2';
        thCol3 = 'Register PLC Pompa';
        thCol4 = 'Nilai Sensor Kelembapan Pot 2 Sebelum';
        thCol5 = 'Nilai Sensor Kelembapan Pot 2 Sesudah';
        thCol8 = 'Waktu Berhenti (Mati)';
      } else if (isMoist3) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot3' || p.pump_id === 'valve_pot3' || p.valve_register === 'Y007' || p.pump_register === 'Y007');
        defaultValve = 'Y007';
        pumpTitle = 'Tabel Informasi Aktivasi Penyiraman Kelembapan Pot 3 (Register PLC Valve 3: Y007, Register PLC Pompa: Y010)';
        thCol2 = 'Register PLC Valve 3';
        thCol3 = 'Register PLC Pompa';
        thCol4 = 'Nilai Sensor Kelembapan Pot 3 Sebelum';
        thCol5 = 'Nilai Sensor Kelembapan Pot 3 Sesudah';
        thCol8 = 'Waktu Berhenti (Mati)';
      }

      const pumpRowsHtml = relevantPumps.length > 0
        ? relevantPumps.map((p, pIdx) => {
          const { valBefore, valAfter, delta } = formatPumpActivationRow(p, isTds, param);
          return `
          <tr style="background-color:${pIdx % 2 === 1 ? '#f8fafc' : '#ffffff'};">
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center;">${pIdx + 1}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:${isMoist ? 'center' : 'left'}; font-weight:bold;">${isMoist ? (p.valve_register || defaultValve) : p.pump_name}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center; font-weight:bold;">${isMoist ? (p.pump_register || 'Y010') : p.pump_register}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center; font-weight:bold;">${valBefore}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center; font-weight:bold;">${valAfter}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center; font-weight:bold; color:#0f766e;">${delta}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center;">${p.start_time}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center;">${p.end_time}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center; font-weight:bold; color:#0f766e;">${p.duration_formatted}</td>
            <td style="border:1px solid #cbd5e1; padding:6px 8px; text-align:center; font-weight:bold; color:#15803d;">Menyala (Nilai 1)</td>
          </tr>
        `;
        }).join('')
        : `
          <tr>
            <td colspan="10" style="border:1px solid #cbd5e1; padding:10px; text-align:center; font-style:italic; color:#64748b;">
              ${isMoist ? 'Tidak ada catatan aktivasi penyiraman pada rentang tanggal terpilih.' : 'Tidak ada catatan pompa menyala pada rentang tanggal terpilih.'}
            </td>
          </tr>
        `;

      pumpTableHtml = `
        <table style="width:100%; border-collapse:collapse; background-color:#f0fdfa; border:1px solid #99f6e4; margin-top:18px; margin-bottom:8px;">
          <tr>
            <td style="padding:10px 14px;">
              <div style="font-size:11pt; font-weight:bold; color:#0f766e;">${pumpTitle}</div>
              <div style="font-size:8.5pt; color:#64748b; margin-top:2px;">${isMoist ? 'Riwayat waktu mulai, waktu berhenti, durasi, serta nilai sensor kelembapan sebelum dan sesudah penyiraman' : 'Riwayat waktu mulai, waktu berakhir, durasi, serta nilai parameter sebelum dan sesudah pompa mati'}</div>
            </td>
          </tr>
        </table>
        <table style="width:100%; border-collapse:collapse; font-size:9.5pt; margin-bottom:14px;">
          <thead>
            <tr style="background-color:#0f766e; color:#ffffff;">
              <th style="width:4%; border:1px solid #0d9488; padding:8px; text-align:center;">No</th>
              <th style="width:14%; border:1px solid #0d9488; padding:8px; text-align:center;">${thCol2}</th>
              <th style="width:12%; border:1px solid #0d9488; padding:8px; text-align:center;">${thCol3}</th>
              <th style="width:13%; border:1px solid #0d9488; padding:8px; text-align:center;">${thCol4}</th>
              <th style="width:13%; border:1px solid #0d9488; padding:8px; text-align:center;">${thCol5}</th>
              <th style="width:10%; border:1px solid #0d9488; padding:8px; text-align:center;">Perubahan Nilai</th>
              <th style="width:12%; border:1px solid #0d9488; padding:8px; text-align:center;">Waktu Mulai (Menyala)</th>
              <th style="width:12%; border:1px solid #0d9488; padding:8px; text-align:center;">${thCol8}</th>
              <th style="width:10%; border:1px solid #0d9488; padding:8px; text-align:center;">Durasi Menyala</th>
              <th style="width:10%; border:1px solid #0d9488; padding:8px; text-align:center;">Status Pompa</th>
            </tr>
          </thead>
          <tbody>
            ${pumpRowsHtml}
          </tbody>
        </table>
      `;
    }

    sectionsHtml += `
      ${pageBreak}
      <div style="font-family:Calibri, Arial, sans-serif; color:#0f172a; position:relative;">
        ${logos.watermarkDataUrl ? `<div style="position:fixed; top:28%; left:22%; width:340px; height:340px; z-index:999; pointer-events:none; text-align:center;"><img src="${logos.watermarkDataUrl}" style="width:340px; height:340px; object-fit:contain;" /></div>` : ''}
        <table style="width:100%; border-collapse:collapse; background-color:#16a34a; color:#ffffff; margin-bottom:12px; position:relative; z-index:1;">
          <tr>
            ${logos.fullDataUrl ? `<td style="width:74px; padding:10px 0 10px 16px; vertical-align:middle;"><div style="background:#ffffff; border-radius:8px; padding:4px; width:58px; height:58px; text-align:center;"><img src="${logos.fullDataUrl}" style="width:50px; height:50px; object-fit:contain;" /></div></td>` : ''}
            <td style="padding:16px 20px;">
              <div style="font-size:16pt; font-weight:bold; margin-bottom:3px;">OmniFarm — Laporan Pemantauan Smart Farming</div>
              <div style="font-size:10pt; color:#dcfce7;">Laboratorium Cogno-Technology and Artificial Intelligence &bull; Universitas Padjadjaran</div>
              <div style="font-size:8.5pt; color:#bbf7d0; margin-top:4px;">Dicetak: ${printTimestamp} &bull; Total Rekaman Parameter: ${paramRows.length} data</div>
            </td>
          </tr>
        </table>

        <table style="width:100%; border-collapse:collapse; background-color:#f0fdf4; border:1px solid #bbf7d0; margin-bottom:14px;">
          <tr>
            <td style="padding:10px 14px; font-size:11pt; font-weight:bold; color:#15803d;">
              Parameter: ${param.name} (${param.unit})
            </td>
            <td style="padding:10px 14px; font-size:9.5pt; font-weight:bold; color:#334155; text-align:right;">
              Media: ${mediaLabel} &nbsp;|&nbsp; Setpoint: ${param.min.toFixed(param.decimals)} – ${param.max.toFixed(param.decimals)} ${param.unit}
            </td>
          </tr>
        </table>

        <table style="width:100%; border-collapse:collapse; border:1px solid #e2e8f0; margin-bottom:14px;">
          <tr>
            <td style="padding:8px; text-align:center;">
              <img src="${chartImg}" width="540" height="184" alt="Grafik ${param.name}" />
            </td>
          </tr>
        </table>

        <table style="width:100%; border-collapse:collapse; font-size:9.5pt;">
          <thead>
            <tr style="background-color:#16a34a; color:#ffffff;">
              <th style="width:15%; border:1px solid #15803d; padding:8px; text-align:center;">Tanggal</th>
              <th style="width:9%; border:1px solid #15803d; padding:8px; text-align:center;">Waktu</th>
              <th style="width:14%; border:1px solid #15803d; padding:8px; text-align:center;">Media</th>
              <th style="width:19%; border:1px solid #15803d; padding:8px; text-align:left;">Parameter</th>
              <th style="width:14%; border:1px solid #15803d; padding:8px; text-align:center;">Nilai Terukur</th>
              <th style="width:17%; border:1px solid #15803d; padding:8px; text-align:center;">Setpoint</th>
              <th style="width:12%; border:1px solid #15803d; padding:8px; text-align:center;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        ${pumpTableHtml}
      </div>
    `;
  });

  const wordHtml = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:w="urn:schemas-microsoft-com:office:word"
          xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta charset="utf-8" />
      <title>OmniFarm Laporan Per Parameter</title>
      <style>
        @page { size: A4 portrait; margin: 1.5cm; }
        body { font-family: Calibri, Arial, sans-serif; }
      </style>
    </head>
    <body>
      ${sectionsHtml}
    </body>
    </html>
  `;

  const blob = new Blob(['\uFEFF' + wordHtml], {
    type: 'application/msword;charset=utf-8'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `OmniFarm_Laporan_Per_Parameter_${formatDateParts(new Date()).iso}.doc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast(`File Word (${renderedSections} bagian terpisah per parameter) berhasil diunduh.`, 'success');
}

function exportToJSON(rows, selectedParamIds, pumpLogs = []) {
  const allParams = [...hydroParams, ...soilParams].filter((p) =>
    selectedParamIds.includes(p.id)
  );

  const parameterSections = [];
  allParams.forEach((param) => {
    const paramRows = rows.filter((r) => r.paramId === param.id);
    if (paramRows.length === 0) return;

    const isTds = param.id === 'tds';
    const isPh = param.id === 'ph_hydro';
    const isMoist1 = param.id === 'moist_pot1';
    const isMoist2 = param.id === 'moist_pot2';
    const isMoist3 = param.id === 'moist_pot3';
    const isMoist = isMoist1 || isMoist2 || isMoist3;
    let relevantPumps = [];
    let defaultValve = '-';

    if (isTds) {
      relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'tds' || p.pump_register === 'Y000' || p.pump_register === 'Y004' || p.pump_id === 'ab_mix' || p.pump_id === 'pengenceran');
    } else if (isPh) {
      relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'ph_hydro' || p.pump_register === 'Y002' || p.pump_register === 'Y003' || p.pump_id === 'ph_up' || p.pump_id === 'ph_down');
    } else if (isMoist1) {
      relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot1' || p.pump_id === 'valve_pot1' || p.valve_register === 'Y005' || p.pump_register === 'Y005');
      defaultValve = 'Y005';
    } else if (isMoist2) {
      relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot2' || p.pump_id === 'valve_pot2' || p.valve_register === 'Y006' || p.pump_register === 'Y006');
      defaultValve = 'Y006';
    } else if (isMoist3) {
      relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot3' || p.pump_id === 'valve_pot3' || p.valve_register === 'Y007' || p.pump_register === 'Y007');
      defaultValve = 'Y007';
    }

    const section = {
      parameterId: param.id,
      parameterName: param.name,
      media: paramRows[0].mediaLabel,
      unit: param.unit,
      threshold: {
        min: Number(param.min.toFixed(param.decimals)),
        max: Number(param.max.toFixed(param.decimals))
      },
      totalRecords: paramRows.length,
      records: paramRows.map((r) => ({
        tanggal: r.dateDisplay,
        tanggalIso: r.dateIso,
        waktu: r.time,
        nilai: Number(r.value.toFixed(r.decimals)),
        satuan: r.unit,
        status: r.isWarn ? 'Peringatan' : 'Normal'
      }))
    };

    if (isTds || isPh || isMoist) {
      section.pumpActivationLogs = relevantPumps.map((p) => {
        const { valBefore, valAfter, delta } = formatPumpActivationRow(p, isTds, param);
        if (isMoist) {
          return {
            namaAktivitas: `Penyiraman ${param.name}`,
            registerPlcValve: p.valve_register || defaultValve,
            registerPlcPompa: p.pump_register || 'Y010',
            nilaiSensorSebelum: p.initial_value != null ? Number(p.initial_value) : null,
            nilaiSensorSebelumFormatted: valBefore,
            nilaiSensorSesudah: p.final_value != null ? Number(p.final_value) : null,
            nilaiSensorSesudahFormatted: valAfter,
            perubahanNilai: delta,
            waktuMulai: p.start_time,
            waktuBerhenti: p.end_time,
            durasiDetik: p.duration_seconds,
            durasiTeks: p.duration_formatted,
            statusPompa: 'Menyala (Nilai 1)'
          };
        }
        return {
          namaPompa: p.pump_name,
          registerPlc: p.pump_register,
          nilaiSebelumMenyala: p.initial_value != null ? Number(p.initial_value) : null,
          nilaiSebelumFormatted: valBefore,
          nilaiSesudahMati: p.final_value != null ? Number(p.final_value) : null,
          nilaiSesudahFormatted: valAfter,
          perubahanNilai: delta,
          waktuMulai: p.start_time,
          waktuSelesai: p.end_time,
          durasiDetik: p.duration_seconds,
          durasiTeks: p.duration_formatted,
          status: 'Menyala (Nilai 1)'
        };
      });
    }

    parameterSections.push(section);
  });

  const payload = {
    platform: 'OmniFarm — Smart Farming Platform',
    institution: 'Laboratorium Cogno-Technology and Artificial Intelligence, Universitas Padjadjaran',
    exportedAt: new Date().toISOString(),
    totalParameters: parameterSections.length,
    parameters: parameterSections
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `OmniFarm_Data_Per_Parameter_${formatDateParts(new Date()).iso}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast(`File JSON (${parameterSections.length} parameter terpisah) berhasil diunduh.`, 'success');
}

async function exportToHTML(rows, selectedParamIds, pumpLogs = []) {
  const logos = await loadOmniFarmLogosForExport();
  const allParams = [...hydroParams, ...soilParams].filter((p) =>
    selectedParamIds.includes(p.id)
  );
  const printTimestamp = `${formatDateParts(new Date()).display} ${formatClock(new Date())}`;
  let renderedSections = 0;
  let cardsHtml = '';

  allParams.forEach((param) => {
    const paramRows = rows.filter((r) => r.paramId === param.id);
    if (paramRows.length === 0) return;
    renderedSections += 1;

    const mediaLabel = paramRows[0].mediaLabel;
    const chartImg = renderOffscreenChartImage(param, paramRows);

    const tbodyHtml = paramRows
      .map(
        (r) => `
        <tr>
          <td class="tc">${r.dateDisplay}</td>
          <td class="tc">${r.time}</td>
          <td class="tc">${r.mediaLabel}</td>
          <td><strong>${r.paramName}</strong></td>
          <td class="tc ${r.isWarn ? 'warn' : ''}">${r.value.toFixed(r.decimals)} ${r.unit}</td>
          <td class="tc">${r.min.toFixed(r.decimals)} – ${r.max.toFixed(r.decimals)} ${r.unit}</td>
          <td class="tc"><span class="badge ${r.isWarn ? 'badge-warn' : 'badge-ok'}">${r.isWarn ? 'Peringatan' : 'Normal'}</span></td>
        </tr>
      `
      )
      .join('');

    // Tabel pompa / penyiraman untuk TDS, pH Air, dan Kelembapan Pot 1-3
    const isTds = param.id === 'tds';
    const isPh = param.id === 'ph_hydro';
    const isMoist1 = param.id === 'moist_pot1';
    const isMoist2 = param.id === 'moist_pot2';
    const isMoist3 = param.id === 'moist_pot3';
    const isMoist = isMoist1 || isMoist2 || isMoist3;
    let pumpHtml = '';

    if (isTds || isPh || isMoist) {
      let relevantPumps = [];
      let defaultValve = '-';
      let pumpTitle = '';
      let thCol2 = 'Nama Pompa';
      let thCol3 = 'Register PLC';
      let thCol4 = isTds ? 'TDS Sebelum' : 'pH Sebelum';
      let thCol5 = isTds ? 'TDS Sesudah' : 'pH Sesudah';
      let thCol8 = 'Waktu Selesai (Mati)';

      if (isTds) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'tds' || p.pump_register === 'Y000' || p.pump_register === 'Y004' || p.pump_id === 'ab_mix' || p.pump_id === 'pengenceran');
        pumpTitle = 'Tabel Informasi Aktivasi Pompa AB Mix (Y000) & Pompa Pengenceran (Y004)';
      } else if (isPh) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'ph_hydro' || p.pump_register === 'Y002' || p.pump_register === 'Y003' || p.pump_id === 'ph_up' || p.pump_id === 'ph_down');
        pumpTitle = 'Tabel Informasi Aktivasi Pompa pH Up (Y002) & Pompa pH Down (Y003)';
      } else if (isMoist1) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot1' || p.pump_id === 'valve_pot1' || p.valve_register === 'Y005' || p.pump_register === 'Y005');
        defaultValve = 'Y005';
        pumpTitle = 'Tabel Informasi Aktivasi Penyiraman Kelembapan Pot 1 (Register PLC Valve 1: Y005, Register PLC Pompa: Y010)';
        thCol2 = 'Register PLC Valve 1';
        thCol3 = 'Register PLC Pompa';
        thCol4 = 'Nilai Sensor Kelembapan Pot 1 Sebelum';
        thCol5 = 'Nilai Sensor Kelembapan Pot 1 Sesudah';
        thCol8 = 'Waktu Berhenti (Mati)';
      } else if (isMoist2) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot2' || p.pump_id === 'valve_pot2' || p.valve_register === 'Y006' || p.pump_register === 'Y006');
        defaultValve = 'Y006';
        pumpTitle = 'Tabel Informasi Aktivasi Penyiraman Kelembapan Pot 2 (Register PLC Valve 2: Y006, Register PLC Pompa: Y010)';
        thCol2 = 'Register PLC Valve 2';
        thCol3 = 'Register PLC Pompa';
        thCol4 = 'Nilai Sensor Kelembapan Pot 2 Sebelum';
        thCol5 = 'Nilai Sensor Kelembapan Pot 2 Sesudah';
        thCol8 = 'Waktu Berhenti (Mati)';
      } else if (isMoist3) {
        relevantPumps = (pumpLogs || []).filter((p) => p.target_param === 'moist_pot3' || p.pump_id === 'valve_pot3' || p.valve_register === 'Y007' || p.pump_register === 'Y007');
        defaultValve = 'Y007';
        pumpTitle = 'Tabel Informasi Aktivasi Penyiraman Kelembapan Pot 3 (Register PLC Valve 3: Y007, Register PLC Pompa: Y010)';
        thCol2 = 'Register PLC Valve 3';
        thCol3 = 'Register PLC Pompa';
        thCol4 = 'Nilai Sensor Kelembapan Pot 3 Sebelum';
        thCol5 = 'Nilai Sensor Kelembapan Pot 3 Sesudah';
        thCol8 = 'Waktu Berhenti (Mati)';
      }

      const pumpTbodyHtml = relevantPumps.length > 0
        ? relevantPumps.map((p, pIdx) => {
          const { valBefore, valAfter, delta } = formatPumpActivationRow(p, isTds, param);
          return `
          <tr>
            <td class="tc">${pIdx + 1}</td>
            <td class="${isMoist ? 'tc' : ''}"><strong>${isMoist ? (p.valve_register || defaultValve) : p.pump_name}</strong></td>
            <td class="tc"><strong>${isMoist ? (p.pump_register || 'Y010') : p.pump_register}</strong></td>
            <td class="tc" style="font-weight:600;">${valBefore}</td>
            <td class="tc" style="font-weight:600;">${valAfter}</td>
            <td class="tc" style="font-weight:600; color:#0f766e;">${delta}</td>
            <td class="tc">${p.start_time}</td>
            <td class="tc">${p.end_time}</td>
            <td class="tc" style="font-weight:700; color:#0f766e;">${p.duration_formatted}</td>
            <td class="tc"><span class="badge" style="background:#dcfce7; color:#15803d; font-weight:700;">Menyala (Nilai 1)</span></td>
          </tr>
        `;
        }).join('')
        : `
          <tr>
            <td colspan="10" class="tc" style="font-style:italic; color:#64748b; padding:16px;">
              ${isMoist ? 'Tidak ada catatan aktivasi penyiraman pada rentang tanggal terpilih.' : 'Tidak ada catatan pompa menyala pada rentang tanggal terpilih.'}
            </td>
          </tr>
        `;

      pumpHtml = `
        <div style="margin-top:24px;">
          <div style="background:#f0fdfa; border:1px solid #99f6e4; padding:12px 16px; border-radius:12px; margin-bottom:12px;">
            <h3 style="margin:0; font-size:14px; color:#0f766e;">${pumpTitle}</h3>
            <p style="margin:4px 0 0; font-size:11.5px; color:#64748b;">${isMoist ? 'Riwayat waktu mulai, waktu berhenti, durasi, serta nilai sensor kelembapan sebelum dan sesudah penyiraman' : 'Riwayat waktu mulai, waktu berakhir, durasi, dan perubahan nilai parameter saat pompa menyala (bernilai 1) pada register PLC'}</p>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr style="background:#0f766e;">
                  <th class="tc" style="width:4%;">No</th>
                  <th class="tc" style="width:14%;">${thCol2}</th>
                  <th class="tc" style="width:12%;">${thCol3}</th>
                  <th class="tc" style="width:13%;">${thCol4}</th>
                  <th class="tc" style="width:13%;">${thCol5}</th>
                  <th class="tc" style="width:10%;">Perubahan Nilai</th>
                  <th class="tc" style="width:12%;">Waktu Mulai (Menyala)</th>
                  <th class="tc" style="width:12%;">${thCol8}</th>
                  <th class="tc" style="width:10%;">Durasi Menyala</th>
                  <th class="tc" style="width:10%;">Status Pompa</th>
                </tr>
              </thead>
              <tbody>${pumpTbodyHtml}</tbody>
            </table>
          </div>
        </div>
      `;
    }

    cardsHtml += `
      <section class="param-section" style="position:relative;">
        <div class="banner" style="display:flex; align-items:center; gap:14px;">
          ${logos.fullDataUrl ? `<div style="background:#ffffff; border-radius:10px; padding:4px; width:56px; height:56px; flex-shrink:0; display:flex; align-items:center; justify-content:center;"><img src="${logos.fullDataUrl}" alt="OmniFarm" style="width:100%; height:100%; object-fit:contain;" /></div>` : ''}
          <div>
            <h1>OmniFarm — Laporan Pemantauan Smart Farming</h1>
            <p>Laboratorium Cogno-Technology and Artificial Intelligence &bull; Universitas Padjadjaran</p>
            <span class="meta">Dicetak: ${printTimestamp} &bull; Total Rekaman Parameter: ${paramRows.length} data</span>
          </div>
        </div>
        <div class="param-header">
          <div>
            <h2>Parameter: ${param.name} (${param.unit})</h2>
            <p>Media: ${mediaLabel} &bull; Setpoint: ${param.min.toFixed(param.decimals)} – ${param.max.toFixed(param.decimals)} ${param.unit}</p>
          </div>
          <span class="count-pill">${paramRows.length} Data</span>
        </div>
        <div class="chart-box">
          <img src="${chartImg}" alt="Grafik ${param.name}" />
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th class="tc">Tanggal</th>
                <th class="tc">Waktu</th>
                <th class="tc">Media</th>
                <th>Parameter</th>
                <th class="tc">Nilai Terukur</th>
                <th class="tc">Setpoint</th>
                <th class="tc">Status</th>
              </tr>
            </thead>
            <tbody>${tbodyHtml}</tbody>
          </table>
        </div>
        ${pumpHtml}
      </section>
    `;
  });

  const docHtml = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>OmniFarm — Laporan Pemantauan Per Parameter</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f4f7f5; color: #0f172a; margin: 0; padding: 24px; }
    .container { max-width: 960px; margin: 0 auto; }
    .banner { background: #16a34a; color: #ffffff; padding: 20px 24px; border-radius: 14px; margin-bottom: 14px; }
    .banner h1 { margin: 0; font-size: 19px; }
    .banner p { margin: 5px 0 0; font-size: 12.5px; color: #dcfce7; }
    .banner .meta { display: block; margin-top: 6px; font-size: 11px; color: #bbf7d0; }
    .param-section { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 22px; margin-bottom: 24px; page-break-after: always; }
    .param-section:last-child { page-break-after: auto; }
    .param-header { display: flex; justify-content: space-between; align-items: center; gap: 12px; background: #f0fdf4; border: 1px solid #bbf7d0; padding: 12px 16px; border-radius: 12px; margin-bottom: 16px; }
    .param-header h2 { margin: 0; font-size: 15px; color: #15803d; }
    .param-header p { margin: 4px 0 0; font-size: 12px; color: #475569; }
    .count-pill { background: #dcfce7; color: #15803d; font-weight: 700; font-size: 12px; padding: 5px 12px; border-radius: 999px; white-space: nowrap; }
    .chart-box { text-align: center; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px; margin-bottom: 16px; background: #ffffff; }
    .chart-box img { max-width: 100%; height: auto; display: block; margin: 0 auto; }
    .table-wrap { overflow-x: auto; border: 1px solid #e2e8f0; border-radius: 10px; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th { background: #16a34a; color: #ffffff; text-align: left; padding: 10px 12px; font-weight: 700; }
    td { border-bottom: 1px solid #e2e8f0; padding: 9px 12px; }
    tr:last-child td { border-bottom: none; }
    tr:nth-child(even) td { background: #f8fafc; }
    .tc { text-align: center; }
    .warn { color: #dc2626; font-weight: 700; }
    .badge { padding: 3px 9px; border-radius: 6px; font-size: 11px; font-weight: 700; display: inline-block; }
    .badge-ok { background: #dcfce7; color: #15803d; }
    .badge-warn { background: #fee2e2; color: #dc2626; }
    .print-watermark {
      position: fixed;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
      z-index: 999;
    }
    .print-watermark img {
      width: 340px;
      height: 340px;
      object-fit: contain;
    }
    @media print { body { background: #ffffff; padding: 0; } .param-section { border: none; padding: 0; } .print-watermark { display: flex !important; } }
  </style>
</head>
<body>
  ${logos.watermarkDataUrl ? `<div class="print-watermark"><img src="${logos.watermarkDataUrl}" alt="" /></div>` : ''}
  <div class="container" style="position:relative; z-index:1;">
    ${cardsHtml}
  </div>
</body>
</html>`;

  const blob = new Blob([docHtml], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `OmniFarm_Laporan_Web_Per_Parameter_${formatDateParts(new Date()).iso}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast(`File HTML (${renderedSections} bagian terpisah per parameter) berhasil diunduh.`, 'success');
}