let supabaseClient = null;
let useLocalMode = false;
let lots = [];
let selectedLotId = null;
let calibratorMode = false;
let tempPoints = [];

const BLOCK_COUNTS = { A: 14, B: 12, C: 12, D: 15, E: 32, F: 28, G: 25, H: 21, I: 25 };

function buildDefaultLots() {
  const arr = [];
  for (const [block, count] of Object.entries(BLOCK_COUNTS)) {
    for (let i = 1; i <= count; i++) {
      arr.push({
        id: `${block}-${i}`,
        block,
        unit_type: '30/60',
        status: 'tersedia',
        buyer_name: '',
        buyer_phone: '',
        financing_type: '',
        bank_name: '',
        progress_pct: 0,
        polygon_points: '',
        logs: []
      });
    }
  }
  return arr;
}

async function initApp() {
  const cfg = window.APP_CONFIG || {};
  const badge = document.getElementById('connection-badge');
  if (cfg.SUPABASE_URL && cfg.SUPABASE_URL.startsWith('http') && !cfg.SUPABASE_URL.includes('ISI_DENGAN')) {
    supabaseClient = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
    useLocalMode = false;
    badge.innerText = 'Terhubung ke Supabase (Online)';
    badge.className = 'text-[11px] px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-semibold';
    await loadLotsFromSupabase();
  } else {
    useLocalMode = true;
    badge.innerText = 'Mode Lokal (Isi config.js untuk Online)';
    badge.className = 'text-[11px] px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-semibold';
    lots = JSON.parse(localStorage.getItem('csr_lots_local')) || buildDefaultLots();
  }

  populateCalibratorSelect();
  renderStats();
  renderLotList();
  setupSvgOverlay();
}

async function loadLotsFromSupabase() {
  const { data, error } = await supabaseClient.from('lots').select('*').order('id');
  if (error || !data || data.length === 0) {
    console.warn('Fallback ke default lots:', error);
   lots = buildDefaultLots();
// Baris 59 (fallback)
try { if (typeof syncMapPolygonColors === 'function' && Array.isArray(lots)) requestAnimationFrame(() => syncMapPolygonColors(lots)); } catch (_) {}
 return;
  }
lots = data.map(row => ({ ...row, logs: [] }));
try { if (typeof syncMapPolygonColors === 'function' && Array.isArray(lots)) requestAnimationFrame(() => syncMapPolygonColors(lots)); } catch (_) {}
}

function saveLocal() {
  try {
    localStorage.setItem('csr_lots_local', JSON.stringify(lots));
  } catch (e) {
    alert('Penyimpanan lokal penuh. Hubungkan Supabase di config.js agar foto tersimpan di cloud.');
  }
}

function renderStats() {
  document.getElementById('count-tersedia').innerText = lots.filter(l => l.status === 'tersedia').length;
  const elTerpesan = document.getElementById('count-terpesan');
  if (elTerpesan) {
    elTerpesan.innerText = lots.filter(l => l.status === 'booking' || l.status === 'dipesan' || l.status === 'terpesan').length;
  }
  document.getElementById('count-terjual').innerText = lots.filter(l => l.status === 'terjual').length;
  const elSerah = document.getElementById('count-serah-terima');
  if (elSerah) {
    elSerah.innerText = lots.filter(l => l.status === 'serah_terima').length;
  }
}

function renderLotList() {
  const filter = document.getElementById('filter-block').value;
  const grid = document.getElementById('lot-grid');
  const filtered = filter === 'ALL' ? lots : lots.filter(l => l.block === filter);

  grid.innerHTML = filtered.map(lot => {
    let cls = 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'; // tersedia (putih)
    if (lot.status === 'booking' || lot.status === 'dipesan' || lot.status === 'terpesan') {
      cls = 'bg-yellow-300 border-yellow-500 text-slate-900 hover:bg-yellow-400'; // terpesan (kuning)
    }
    if (lot.status === 'terjual') {
      cls = 'bg-emerald-500 border-emerald-700 text-white hover:bg-emerald-600'; // terjual (hijau)
    }
    if (lot.status === 'serah_terima') {
      cls = 'bg-red-600 border-red-800 text-white hover:bg-red-700'; // serah terima kunci (merah)
    }

    const labelBawah = (lot.status === 'terjual' || lot.status === 'serah_terima')
      ? (lot.progress_pct ?? 0) + '%'
      : (lot.status === 'booking' || lot.status === 'dipesan' ? 'terpesan' : lot.status);

    return `
      <button onclick="openLot('${lot.id}')" class="border rounded-lg py-2 px-1 text-center transition ${cls}">
        <div class="text-xs font-bold">${lot.id}</div>
        <div class="text-[10px] uppercase">${labelBawah}</div>
      </button>
    `;
  }).join('');
}
function setupSvgOverlay() {
  const img = document.getElementById('siteplan-img');
  const svg = document.getElementById('siteplan-svg');

  const syncViewBox = () => {
    const w = img.naturalWidth || 1600;
    const h = img.naturalHeight || 1100;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    renderPolygons();
  };

  if (img.complete) syncViewBox();
  else img.onload = syncViewBox;

  svg.onclick = (e) => {
    if (!calibratorMode) return;
    const rect = svg.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    const x = Math.round((e.clientX - rect.left) * (vb.width / rect.width));
    const y = Math.round((e.clientY - rect.top) * (vb.height / rect.height));
    tempPoints.push(`${x},${y}`);
    document.getElementById('cal-points-preview').innerText = tempPoints.join(' ');
    renderPolygons();
  };
}
function getFallbackPolygon(lot, svg) {
  const vb = svg?.viewBox?.baseVal;
  const w = (vb && vb.width) || 1600;
  const h = (vb && vb.height) || 1100;

  const match = String(lot.id || '').match(/^([A-Za-z]+)[-_\s]*(\d+)/);
  const blockChar = match ? match[1].toUpperCase() : 'A';
  const num = match ? Math.max(1, parseInt(match[2], 10)) : 1;

  const blockIndex = Math.max(0, blockChar.charCodeAt(0) - 65);
  const colsPerBlock = 6;
  const col = (num - 1) % colsPerBlock;
  const row = Math.floor((num - 1) / colsPerBlock);

  const marginX = w * 0.04;
  const marginY = h * 0.06;
  const blockGapX = w * 0.03;
  const blockWidth = (w - marginX * 2 - blockGapX * 2) / 3;
  const blockCol = blockIndex % 3;
  const blockRow = Math.floor(blockIndex / 3);

  const cellW = (blockWidth - 16) / colsPerBlock;
  const cellH = 26;
  const x1 = Math.round(marginX + blockCol * (blockWidth + blockGapX) + col * (cellW + 2));
  const y1 = Math.round(marginY + blockRow * 150 + row * (cellH + 4));
  const x2 = Math.round(x1 + cellW);
  const y2 = Math.round(y1 + cellH);

  return `${x1},${y1} ${x2},${y1} ${x2},${y2} ${x1},${y2}`;
}

function renderPolygons() {
  const svg = document.getElementById('siteplan-svg');
  if (!svg) return;
  let html = '';

  lots.forEach(lot => {
    const points = lot.polygon_points || getFallbackPolygon(lot, svg);
    let fill = lot.polygon_points ? 'rgba(255, 255, 255, 0.45)' : 'rgba(255, 255, 255, 0.15)';
    let stroke = lot.polygon_points ? '#64748b' : 'rgba(100, 116, 139, 0.45)';

    if (lot.status === 'booking' || lot.status === 'dipesan' || lot.status === 'terpesan') {
      fill = 'rgba(250, 204, 21, 0.78)'; stroke = '#ca8a04';
    }
    if (lot.status === 'terjual') {
      fill = 'rgba(34, 197, 94, 0.72)'; stroke = '#15803d';
    }
    if (lot.status === 'serah_terima') {
      fill = 'rgba(239, 68, 68, 0.78)'; stroke = '#b91c1c';
    }

    html += `<polygon points="${points}" fill="${fill}" stroke="${stroke}" stroke-width="2.5" class="cursor-pointer hover:opacity-90" onclick="if(!calibratorMode) handlePolygonClick('${lot.id}')"></polygon>`;
  });

  svg.innerHTML = html;
}

function normalizeLotKey(id) {
  return String(id || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function getLotColorByStatus(status) {
  const s = String(status || 'tersedia').toLowerCase().trim();
  if (s === 'serah_terima' || s === 'serah terima' || s === 'bast') return '#e11d48';
  if (s === 'terjual' || s === 'sold' || s === 'akad') return '#059669';
  if (s === 'booking' || s === 'dipesan' || s === 'terpesan') return '#d97706';
  return '#ffffff';
}

// Baris 213–232 (ganti syncMapPolygonColors lama)
const LOT_OVERLAY_COORDS = {
  'A-1':  { left: 0, top: 0, width: 4, height: 4 },
  'A-10': { left: 0, top: 0, width: 4, height: 4 },
  'A-11': { left: 0, top: 0, width: 4, height: 4 },
  'C-1':  { left: 0, top: 0, width: 4, height: 4 },
};

function syncMapPolygonColors(lotsData = []) {
  const layer = document.getElementById('lot-overlay-layer');
  if (!layer || !Array.isArray(lotsData)) return;
  layer.innerHTML = '';
  lotsData.forEach((lot) => {
    const rawKey = lot?.id ?? lot?.lot_id ?? lot?.kode ?? lot?.name ?? '';
    const normalized = typeof normalizeLotKey === 'function' ? normalizeLotKey(rawKey) : String(rawKey);
    const key = String(normalized).trim().toUpperCase().replace(/^([A-Z]+)(\d+)$/, '$1-$2');
    const pos = LOT_OVERLAY_COORDS[key];

 // Baris 226–229 (di dalam lotsData.forEach di syncMapPolygonColors)
const rawKey = lot.id ?? lot.lot_id ?? lot.kode ?? lot.name ?? '';
const normalized = typeof normalizeLotKey === 'function' ? normalizeLotKey(rawKey) : String(rawKey);
const key = String(normalized).trim().toUpperCase().replace(/^([A-Z]+)(\d+)$/, '$1-$2');
const pos = LOT_OVERLAY_COORDS[key];

    const color = getLotColorByStatus(lot.status || 'tersedia');
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.title = `${key} (${lot.status || 'tersedia'})`;
    Object.assign(pin.style, {
      position: 'absolute', left: `${pos.left}%`, top: `${pos.top}%`,
      width: `${pos.width}%`, height: `${pos.height}%`,
      background: color, opacity: color === '#ffffff' ? '0.15' : '0.65',
      border: '1px solid rgba(0,0,0,0.35)', cursor: 'pointer',
    });
  layer.appendChild(pin);
    pin.addEventListener('click', () => {
    if (typeof openLot === 'function') openLot(lot.id ?? key);
 });
});
}
function renderPolygons() {
  const svg = document.getElementById('siteplan-svg');
  let html = '';

 lots.forEach(lot => {
    if (!lot.polygon_points) return;
    let fill = 'rgba(255, 255, 255, 0.45)'; // tersedia (putih)
let stroke = '#64748b';
if (lot.status === 'booking' || lot.status === 'dipesan' || lot.status === 'terpesan') {
  fill = 'rgba(250, 204, 21, 0.78)'; stroke = '#ca8a04'; // terpesan (kuning)
}
    if (lot.status === 'terjual') {
      fill = 'rgba(34, 197, 94, 0.65)'; stroke = '#15803d'; // terjual (hijau)
    }
    if (lot.status === 'serah_terima') {
      fill = 'rgba(239, 68, 68, 0.72)'; stroke = '#b91c1c'; // serah terima kunci (merah)
    }
    
    html += `<polygon points="${lot.polygon_points}" fill="${fill}" stroke="${stroke}" stroke-width="3" class="cursor-pointer hover:opacity-90" onclick="if(!calibratorMode) handlePolygonClick('${lot.id}')"><title>${lot.id} (${lot.status} - ${lot.progress_pct}%)</title></polygon>`;
  });

  if (calibratorMode && tempPoints.length > 0) {
    html += `<polyline points="${tempPoints.join(' ')}" fill="rgba(59,130,246,0.25)" stroke="#1d4ed8" stroke-width="3" stroke-dasharray="6,4" />`;
    tempPoints.forEach(pt => {
      const [x, y] = pt.split(',');
      html += `<circle cx="${x}" cy="${y}" r="6" fill="#1d4ed8" />`;
    });
  }

  svg.innerHTML = html;
}

function populateCalibratorSelect() {
  const sel = document.getElementById('cal-lot-select');
  sel.innerHTML = lots.map(l => `<option value="${l.id}">${l.id} ${l.polygon_points ? '✓' : ''}</option>`).join('');
}

function toggleCalibrator() {
  calibratorMode = !calibratorMode;
  tempPoints = [];
  document.getElementById('cal-points-preview').innerText = '-';
  document.getElementById('calibrator-panel').classList.toggle('hidden', !calibratorMode);
  document.getElementById('btn-toggle-calibrator').innerText = `Mode Kalibrator: ${calibratorMode ? 'ON' : 'OFF'}`;
  renderPolygons();
}

function undoPoint() {
  tempPoints.pop();
  document.getElementById('cal-points-preview').innerText = tempPoints.join(' ') || '-';
  renderPolygons();
}

function clearCurrentPoints() {
  tempPoints = [];
  document.getElementById('cal-points-preview').innerText = '-';
  renderPolygons();
}

async function savePolygon() {
  if (tempPoints.length < 3) return alert('Klik minimal 3–4 titik pojok kavling di gambar!');
  const lotId = document.getElementById('cal-lot-select').value;
  const pts = tempPoints.join(' ');
  const lot = lots.find(l => l.id === lotId);
  lot.polygon_points = pts;

  if (!useLocalMode) {
    const { error } = await supabaseClient.from('lots').update({ polygon_points: pts }).eq('id', lotId);
    if (error) return alert('Gagal menyimpan ke Supabase: ' + error.message);
  } else {
    saveLocal();
  }

  tempPoints = [];
  document.getElementById('cal-points-preview').innerText = '-';
  populateCalibratorSelect();
  renderPolygons();
  alert(`Poligon ${lotId} berhasil disimpan!`);
}

async function openLot(lotId) {
  selectedLotId = lotId;
  const lot = lots.find(l => l.id === lotId);
  document.getElementById('view-siteplan').classList.add('hidden');
  document.getElementById('view-detail').classList.remove('hidden');

  document.getElementById('detail-id').innerText = `Kavling ${lot.id}`;
  document.getElementById('input-status').value = lot.status;
  document.getElementById('input-buyer-name').value = lot.buyer_name || '';
  document.getElementById('input-buyer-phone').value = lot.buyer_phone || '';
  document.getElementById('input-financing').value = lot.financing_type || '';
  syncBankControl(lot.financing_type || '', lot.bank_name || '');
  document.getElementById('input-progress-pct').value = lot.progress_pct || 0;
  document.getElementById('range-val').innerText = `${lot.progress_pct || 0}%`;

  const badge = document.getElementById('detail-status-badge');
  badge.innerText = lot.status.toUpperCase();
  badge.className = lot.status === 'terjual'
    ? 'px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-700'
    : (lot.status === 'booking'
      ? 'px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-700'
      : 'px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700');

  document.getElementById('current-progress-text').innerText = `${lot.progress_pct || 0}%`;
  document.getElementById('current-progress-bar').style.width = `${lot.progress_pct || 0}%`;

  await loadLogs(lot);
}

function backToSitePlan() {
  document.getElementById('view-detail').classList.add('hidden');
  document.getElementById('view-siteplan').classList.remove('hidden');
  renderStats();
  renderLotList();
  renderPolygons();
}

async function saveBuyerData(e) {
  e.preventDefault();
  if (!selectedLotId) return;

  const lot = lots.find(l => l.id === selectedLotId);
  if (!lot) return;

  const statusVal = document.getElementById('input-status').value;
  const buyerName = document.getElementById('input-buyer-name').value.trim();
  const buyerPhone = document.getElementById('input-buyer-phone').value.trim();
  const financingType = document.getElementById('input-financing').value;
  const bankInput = document.getElementById('input-bank');
  const bankName = bankInput ? bankInput.value.trim() : (lot.bank_name || '');
  const progressInput = document.getElementById('input-progress-pct');
  const progressPct = progressInput ? Number(progressInput.value || 0) : (lot.progress_pct || 0);

  const normalizedStatus = (statusVal === 'booking' || statusVal === 'dipesan') ? 'terpesan' : statusVal;
  const updatedAt = new Date().toISOString();

  lot.status = normalizedStatus;
  lot.buyer_name = buyerName;
  lot.buyer_phone = buyerPhone;
  lot.financing_type = financingType;
  lot.bank_name = bankName;
  lot.progress_pct = progressPct;
  lot.updated_at = updatedAt;

  if (!useLocalMode) {
    const { error } = await supabaseClient
      .from('lots')
      .update({
        status: normalizedStatus,
        buyer_name: buyerName || null,
        buyer_phone: buyerPhone || null,
        financing_type: financingType || null,
        bank_name: bankName || null,
        progress_pct: progressPct,
        updated_at: updatedAt
      })
      .eq('id', lot.id);

    if (error) {
      alert('Gagal menyimpan data: ' + error.message);
      return;
    }
  } else {
    saveLocal();
  }

  renderStats();
  renderLotList();
  renderPolygons();
  openLot(lot.id);
  alert(`Data Kavling ${lot.id} berhasil disimpan.`);
}

async function resetLotData(lotId) {
  const id = lotId || selectedLotId;
  const lot = lots.find(l => l.id === id);
  if (!lot) return;

  if (!confirm(`Batalkan transaksi dan kembalikan Kavling ${lot.id} menjadi Tersedia?`)) {
    return;
  }

  const updatedAt = new Date().toISOString();

  lot.status = 'tersedia';
  lot.buyer_name = '';
  lot.buyer_phone = '';
  lot.financing_type = '';
  lot.bank_name = '';
  lot.progress_pct = 0;
  lot.updated_at = updatedAt;

  if (!useLocalMode) {
    const { error } = await supabaseClient
      .from('lots')
      .update({
        status: 'tersedia',
        buyer_name: null,
        buyer_phone: null,
        financing_type: null,
        bank_name: null,
        progress_pct: 0,
        updated_at: updatedAt
      })
      .eq('id', lot.id);

    if (error) {
      alert('Gagal membatalkan data: ' + error.message);
      return;
    }
  } else {
    saveLocal();
  }

  renderStats();
  renderLotList();
  renderPolygons(); 
  // Baris 446 (tepat setelah renderPolygons(); di baris 445)
if (typeof syncMapPolygonColors === 'function' && Array.isArray(lots)) syncMapPolygonColors(lots);
  openLot(lot.id);
  alert(`Kavling ${lot.id} berhasil dikembalikan ke Tersedia.`);
  }
async function loadLogs(lot) {
  const container = document.getElementById('progress-history');
  let logs = lot.logs || [];

  if (!useLocalMode) {
    const { data } = await supabaseClient
      .from('progress_logs')
      .select('*')
      .eq('lot_id', lot.id)
      .order('created_at', { ascending: false });
    logs = data || [];
  }

  if (logs.length === 0) {
    container.innerHTML = `<p class="text-xs text-slate-400 italic">Belum ada foto progres yang diunggah.</p>`;
    return;
  }

  container.innerHTML = logs.map(log => `
    <div class="flex flex-col sm:flex-row gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
      <img src="${log.photo_url}" class="w-full sm:w-36 h-28 object-cover rounded border border-slate-300" alt="Progres">
      <div>
        <span class="inline-block px-2 py-0.5 bg-emerald-100 text-emerald-800 text-xs font-bold rounded-full">${log.percentage}% Selesai</span>
        <div class="text-[11px] text-slate-400 mt-1">${new Date(log.created_at).toLocaleString('id-ID')}</div>
        <p class="text-sm text-slate-700 mt-1">${log.note || '-'}</p>
      </div>
    </div>
  `).join('');
}

async function addProgressUpdate(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-submit-progress');
  const lot = lots.find(l => l.id === selectedLotId);
  const pct = parseInt(document.getElementById('input-progress-pct').value, 10);
  const note = document.getElementById('input-progress-note').value.trim();
  const file = document.getElementById('input-progress-photo').files[0];
  if (!file) return;

  btn.disabled = true;
  btn.innerText = 'Mengunggah...';

  try {
    if (!useLocalMode) {
      const path = `${lot.id}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const { error: upErr } = await supabaseClient.storage.from(window.APP_CONFIG.STORAGE_BUCKET).upload(path, file);
      if (upErr) throw upErr;

      const { data: pub } = supabaseClient.storage.from(window.APP_CONFIG.STORAGE_BUCKET).getPublicUrl(path);
      const photoUrl = pub.publicUrl;

      await supabaseClient.from('progress_logs').insert({ lot_id: lot.id, percentage: pct, note, photo_url: photoUrl });
      await supabaseClient.from('lots').update({ progress_pct: pct, updated_at: new Date().toISOString() }).eq('id', lot.id);
    } else {
      const photoUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = ev => resolve(ev.target.result);
        reader.readAsDataURL(file);
      });
      if (!lot.logs) lot.logs = [];
      lot.logs.unshift({ percentage: pct, note, photo_url: photoUrl, created_at: new Date().toISOString() });
      saveLocal();
    }

    lot.progress_pct = pct;
    document.getElementById('input-progress-note').value = '';
    document.getElementById('input-progress-photo').value = '';
    openLot(lot.id);
  } catch (err) {
    alert('Gagal mengunggah progres: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.innerText = '+ Simpan Update Progres';
  }
}const BANK_OPTIONS = [
  { value: '', label: '-- Tanpa Bank / Belum Pilih --', logo: '' },
  { value: 'BTN', label: 'Bank BTN', logo: 'bank_BTN.png' },
  { value: 'BRI', label: 'Bank BRI', logo: 'Bank-BRI.png' },
  { value: 'Mandiri', label: 'Bank Mandiri', logo: 'Bank-Mandiri.png' },
  { value: 'BSI', label: 'Bank BSI', logo: 'Bank-BSI.png' },
  { value: 'BNI', label: 'Bank BNI', logo: 'Bank-BNI.png' },
  { value: 'Lainnya', label: 'Bank Lainnya', logo: '' }
];

function ensureBankControl() {
  if (document.getElementById('input-bank-name')) return;
  const financingEl = document.getElementById('input-financing');
  if (!financingEl) return;

  const wrapper = document.createElement('div');
  wrapper.id = 'bank-control-wrapper';
  wrapper.className = 'mt-3 space-y-2';
  wrapper.innerHTML = `
    <label for="input-bank-name" class="block text-sm font-medium text-slate-700">Bank (KPR)</label>
    <select id="input-bank-name" class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
      ${BANK_OPTIONS.map(b => `<option value="${b.value}">${b.label}</option>`).join('')}
    </select>
    <div id="bank-logo-preview" class="hidden items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <img id="bank-logo-img" src="" alt="Logo Bank" class="h-7 w-auto object-contain hidden" />
      <span id="bank-logo-label" class="text-sm font-semibold text-slate-700"></span>
    </div>
  `;

  const anchor = financingEl.closest('.mb-3, .mb-4, .space-y-1, .space-y-2') || financingEl;
  anchor.insertAdjacentElement('afterend', wrapper);

  document.getElementById('input-bank-name').addEventListener('change', (e) => {
    renderBankLogoPreview(e.target.value);
  });

  financingEl.addEventListener('change', (e) => {
    toggleBankVisibility(e.target.value);
  });
}

function toggleBankVisibility(financingType) {
  const wrapper = document.getElementById('bank-control-wrapper');
  if (!wrapper) return;
  const show = String(financingType || '').toLowerCase() === 'kpr';
  wrapper.classList.toggle('hidden', !show);
}

function renderBankLogoPreview(bankValue) {
  const box = document.getElementById('bank-logo-preview');
  const img = document.getElementById('bank-logo-img');
  const label = document.getElementById('bank-logo-label');
  if (!box || !img || !label) return;

  const found = BANK_OPTIONS.find(b => b.value === bankValue);
  if (!found || !found.value) {
    box.classList.add('hidden');
    box.classList.remove('flex');
    return;
  }

  label.textContent = found.label;
  if (found.logo) {
    img.src = found.logo;
    img.classList.remove('hidden');
  } else {
    img.removeAttribute('src');
    img.classList.add('hidden');
  }
  box.classList.remove('hidden');
  box.classList.add('flex');
}

function syncBankControl(financingType, bankName) {
  ensureBankControl();
  const select = document.getElementById('input-bank-name');
  if (select) select.value = bankName || '';
  toggleBankVisibility(financingType);
  renderBankLogoPreview(bankName || '');
}

function handlePolygonClick(lotId) {
  if (typeof calibratorMode !== 'undefined' && calibratorMode) return;
  const lot = lots.find(l => l.id === lotId);
  if (!lot) return;

  const status = lot.status || 'tersedia';
  const isBookedOrSold = ['booking', 'dipesan', 'terpesan', 'terjual', 'serah_terima'].includes(status);

  if (!isBookedOrSold) {
    openLot(lot.id);
    return;
  }

  const labelMap = {
    booking: 'Terpesan',
    dipesan: 'Terpesan',
    terpesan: 'Terpesan',
    terjual: 'Terjual',
    serah_terima: 'Serah Terima Kunci'
  };

  const badgeMap = {
    booking: 'bg-amber-100 text-amber-800',
    dipesan: 'bg-amber-100 text-amber-800',
    terpesan: 'bg-amber-100 text-amber-800',
    terjual: 'bg-emerald-100 text-emerald-800',
    serah_terima: 'bg-rose-100 text-rose-800'
  };

  document.getElementById('lot-modal-title').innerText = `Kavling ${lot.id}`;
  const badge = document.getElementById('lot-modal-badge');
  badge.innerText = labelMap[status] || status;
  badge.className = `mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeMap[status] || 'bg-slate-100 text-slate-700'}`;

  const pembiayaan = [lot.financing_type, lot.bank_name].filter(Boolean).join(' - ') || '-';
  document.getElementById('lot-modal-body').innerHTML = `
    <div class="flex justify-between gap-2"><span class="text-slate-500">Pembeli</span><span class="font-semibold text-slate-900">${lot.buyer_name || '-'}</span></div>
    <div class="flex justify-between gap-2"><span class="text-slate-500">No. HP</span><span class="font-medium text-slate-900">${lot.buyer_phone || '-'}</span></div>
    <div class="flex justify-between gap-2"><span class="text-slate-500">Pembiayaan</span><span class="font-medium text-slate-900">${pembiayaan}</span></div>
    <div class="flex justify-between gap-2"><span class="text-slate-500">Progres</span><span class="font-medium text-slate-900">${lot.progress_pct || 0}%</span></div>
  `;

  const editBtn = document.getElementById('lot-modal-edit-btn');
  editBtn.onclick = () => {
    closeLotInfoModal();
    openLot(lot.id);
  };

  const modal = document.getElementById('lot-info-modal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function closeLotInfoModal() {
  const modal = document.getElementById('lot-info-modal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function getSelectedBankValue() {
  ensureBankControl();
  const financingType = document.getElementById('input-financing')?.value || '';
  if (String(financingType).toLowerCase() !== 'kpr') return '';
  return document.getElementById('input-bank-name')?.value || '';
}

initApp();
