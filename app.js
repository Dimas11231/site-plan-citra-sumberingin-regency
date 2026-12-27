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
    return;
  }
  lots = data.map(row => ({ ...row, logs: [] }));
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
  document.getElementById('count-booking').innerText = lots.filter(l => l.status === 'booking').length;
  document.getElementById('count-terjual').innerText = lots.filter(l => l.status === 'terjual').length;
}

function renderLotList() {
  const filter = document.getElementById('filter-block').value;
  const grid = document.getElementById('lot-grid');
  const filtered = filter === 'ALL' ? lots : lots.filter(l => l.block === filter);

  grid.innerHTML = filtered.map(lot => {
    let cls = 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100';
    if (lot.status === 'booking') cls = 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100';
    if (lot.status === 'terjual') cls = 'bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100';
    return `
      <button onclick="openLot('${lot.id}')" class="border rounded-lg py-2 px-1 text-center transition ${cls}">
        <div class="text-xs font-bold">${lot.id}</div>
        <div class="text-[10px] uppercase">${lot.status === 'terjual' ? lot.progress_pct + '%' : lot.status}</div>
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

function renderPolygons() {
  const svg = document.getElementById('siteplan-svg');
  let html = '';

  lots.forEach(lot => {
    if (!lot.polygon_points) return;
    let fill = 'rgba(16, 185, 129, 0.35)';
    let stroke = '#047857';
    if (lot.status === 'booking') { fill = 'rgba(245, 158, 11, 0.45)'; stroke = '#b45309'; }
    if (lot.status === 'terjual') { fill = 'rgba(244, 63, 94, 0.45)'; stroke = '#be123c'; }
    html += `<polygon points="${lot.polygon_points}" fill="${fill}" stroke="${stroke}" stroke-width="2" class="cursor-pointer hover:opacity-90" onclick="if(!calibratorMode) openLot('${lot.id}')"><title>${lot.id} (${lot.status} - ${lot.progress_pct}%)</title></polygon>`;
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
  const lot = lots.find(l => l.id === selectedLotId);
  lot.status = document.getElementById('input-status').value;
  lot.buyer_name = document.getElementById('input-buyer-name').value.trim();
  lot.buyer_phone = document.getElementById('input-buyer-phone').value.trim();
  lot.financing_type = document.getElementById('input-financing').value;

  if (!useLocalMode) {
    const { error } = await supabaseClient.from('lots').update({
      status: lot.status,
      buyer_name: lot.buyer_name,
      buyer_phone: lot.buyer_phone,
      financing_type: lot.financing_type,
      updated_at: new Date().toISOString()
    }).eq('id', lot.id);
    if (error) return alert('Gagal menyimpan data: ' + error.message);
  } else {
    saveLocal();
  }

  alert(`Data pembeli Kavling ${lot.id} berhasil disimpan!`);
  openLot(lot.id);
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
}

initApp();
