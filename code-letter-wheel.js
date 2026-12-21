// code-letter-wheel.js
// Interactive Spinning Wheel Code Letter Assignment System (Admin Portal + Mobile Volunteer Portal)
// Features:
// 1) Dynamic Alphabet Wheel: Automatically builds exact N English code letters (A..Z, AA..AZ...) matching
//    registered entries for the selected program, removing each drawn letter live with zero duplicates.
// 2) Fullscreen Participant-Safe Kiosk Spin Mode: Hand the phone to the participant to tap SPIN safely!
// 3) Volunteer Mobile Portal (?code-wheel=1): Volunteers sign in using Admin-issued PINs (no Admin password needed!),
//    scoped by Wing / Category, with QR Code & WhatsApp Share Link inside Admin Panel.
// 4) Full Admin Control Center ("16. Code Letter Wheel" + shortcut in "6. Registration & Codes"):
//    Master ON/OFF Lock, Volunteer PIN Manager, Blind Draw Mode, Anti-Cheat Undo Control, Live Spin Audit Log & Print Sheet.
(function () {
  if (window.__clwModuleLoaded) return;
  window.__clwModuleLoaded = true;

  const path = window.location.pathname.toLowerCase();
  const urlParams = new URLSearchParams(window.location.search);
  const isVolunteerRoute =
    urlParams.get('code-wheel') === '1' ||
    urlParams.get('volunteer-wheel') === '1' ||
    window.location.hash.toLowerCase().includes('code-wheel');

  const isAdminPage = path.includes('admin') && !isVolunteerRoute;
  const isTeamPage = path.includes('team') && !isAdminPage && !isVolunteerRoute;
  if (!isAdminPage && !isVolunteerRoute) return;
  if (isTeamPage) return;

  const RT_CHANNEL = 'fest-code-wheel-live-v1';
  const BC_NAME = 'fest_clw_bc_v1';
  const VOL_SESSION_KEY = 'clw_volunteer_pin_v1';

  const SIDEBAR_ACTIVE_CLASSES = [
    'active', 'asb-active', 'tab-active', 'active-tab', 'is-active', 'selected',
    'bg-indigo-600', 'bg-purple-600', 'bg-violet-600', 'bg-emerald-600', 'bg-blue-600', 'text-white'
  ];

  const SLICE_PALETTE = [
    '#4f46e5', '#e11d48', '#059669', '#d97706', '#2563eb', '#7c3aed',
    '#0891b2', '#dc2626', '#16a34a', '#9333ea', '#0284c7', '#ea580c',
    '#db2777', '#0d9488', '#4338ca', '#b45309'
  ];

  const DEFAULT_CFG = {
    volunteerPortalEnabled: true,
    allowVolunteerRespin: false,
    hideTeamDuringSpin: false,
    soundEnabled: true,
    spinSpeed: 'normal', // 'fast' | 'normal' | 'suspense'
    welcomeTitle: 'Stage Code Letter Draw'
  };

  let bc = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') bc = new BroadcastChannel(BC_NAME);
  } catch (_) {}

  const st = {
    cfg: Object.assign({}, DEFAULT_CFG),
    fest: null,
    teams: [],
    categories: [],
    items: [],
    participants: [],
    registrations: [],
    volunteers: [],
    logs: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    partsById: {},
    // Volunteer session
    volPin: '',
    volProfile: null,
    volError: '',
    // Active filters & wheel state
    wingFilter: window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts',
    catFilter: '',
    progSearch: '',
    selectedItemId: '',
    groupByTeam: false,
    userOverrodeGroupMode: false,
    selectedUnitKey: '',
    stuSearch: '',
    wheelAngle: 0,
    isSpinning: false,
    soundOn: true,
    kioskOpen: false,
    // Admin UI
    adminActive: false,
    adminTab: 'wheel', // 'wheel' | 'volunteers' | 'logs'
    logSearch: '',
    loaded: false,
    loading: false,
    rtChannel: null
  };

  // =========================================================
  // 1. UTILITIES & ALPHABET GENERATOR
  // =========================================================
  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else if (isError) alert(msg);
  }

  function indexToCodeLetter(idx) {
    let n = idx;
    let out = '';
    while (n >= 0) {
      out = String.fromCharCode(65 + (n % 26)) + out;
      n = Math.floor(n / 26) - 1;
    }
    return out;
  }

  function getRegCodeLetter(r) {
    return String((r && (r.code_letter ?? r.code ?? r.letter_code)) || '').trim().toUpperCase();
  }

  function getAdmNo(p) {
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
  }

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(item.type || item.item_type || item.program_type || item.event_type || 'Individual').trim() || 'Individual';
  }

  function isGroupItem(item) {
    if (!item) return false;
    if (item.is_group === true) return true;
    return /(group|team)/i.test(getItemType(item));
  }

  function fmtDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', {
      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
    });
  }

  function cryptoRandomInt(maxExclusive) {
    if (maxExclusive <= 1) return 0;
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      const arr = new Uint32Array(1);
      window.crypto.getRandomValues(arr);
      return arr[0] % maxExclusive;
    }
    return Math.floor(Math.random() * maxExclusive);
  }

  function getVolunteerPortalUrl() {
    return `${window.location.origin}/?code-wheel=1`;
  }

  // Synthesized Web Audio Tick & Celebration Chime (Zero external files!)
  let audioCtx = null;
  function getAudioCtx() {
    if (!st.soundOn) return null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch (_) {
      return null;
    }
  }

  function playWheelTick() {
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(760, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(280, ctx.currentTime + 0.03);
      gain.gain.setValueAtTime(0.11, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.035);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.04);
    } catch (_) {}
  }

  function playWinFanfare() {
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const t0 = ctx.currentTime + i * 0.085;
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.16, t0 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.36);
      });
    } catch (_) {}
  }

  // =========================================================
  // 2. SUPABASE REST & RPC HELPERS
  // =========================================================
  function getSupaCreds() {
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    return { baseUrl, apiKey };
  }

  async function getAuthBearer() {
    const { apiKey } = getSupaCreds();
    try {
      if (typeof db !== 'undefined' && db && db.auth && typeof db.auth.getSession === 'function') {
        const { data } = await db.auth.getSession();
        if (data && data.session && data.session.access_token) return data.session.access_token;
      }
    } catch (_) {}
    return apiKey || '';
  }

  async function restCall(endpoint, opts = {}) {
    const { baseUrl, apiKey } = getSupaCreds();
    if (!baseUrl || !apiKey) return { ok: false, status: 0, error: 'Supabase not ready', data: null };
    try {
      const token = opts.useAuth ? await getAuthBearer() : apiKey;
      const headers = Object.assign({
        apikey: apiKey,
        Authorization: 'Bearer ' + (token || apiKey),
        'Cache-Control': 'no-cache, no-store, must-revalidate'
      }, opts.headers || {});
      if (opts.body !== undefined && !headers['Content-Type']) headers['Content-Type'] = 'application/json';

      const res = await window.fetch(`${baseUrl}/rest/v1/${endpoint}`, {
        method: opts.method || 'GET',
        cache: 'no-store',
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
      });
      if (!res.ok) {
        let err = '';
        try { err = await res.text(); } catch (_) {}
        return { ok: false, status: res.status, error: err || `HTTP ${res.status}`, data: null };
      }
      if (res.status === 204) return { ok: true, status: 204, data: null };
      const txt = await res.text();
      return { ok: true, status: res.status, data: txt ? JSON.parse(txt) : null };
    } catch (e) {
      return { ok: false, status: 0, error: String(e && e.message || e), data: null };
    }
  }

  async function fetchAllAdminRows(tableName, orderCol = null) {
    try {
      if (typeof db !== 'undefined' && db && typeof db.from === 'function') {
        const all = [];
        const pageSize = 1000;
        for (let from = 0; from < 10000; from += pageSize) {
          let q = db.from(tableName).select('*');
          if (orderCol) q = q.order(orderCol, { ascending: true });
          const { data, error } = await q.range(from, from + pageSize - 1);
          if (error) break;
          if (!Array.isArray(data) || !data.length) break;
          all.push(...data);
          if (data.length < pageSize) break;
        }
        if (all.length > 0) return all;
      }
    } catch (_) {}
    const ord = orderCol ? `&order=${encodeURIComponent(orderCol)}.asc` : '';
    const r = await restCall(`${tableName}?select=*${ord}`, { useAuth: true });
    return r.ok && Array.isArray(r.data) ? r.data : [];
  }

  function hydrateLookups() {
    st.teamsById = {};
    st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });
    st.catsById = {};
    st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
    st.itemsById = {};
    st.items.forEach(it => { st.itemsById[String(it.id)] = it; });
    st.partsById = {};
    st.participants.forEach(p => { st.partsById[String(p.id)] = p; });
  }

  async function loadAdminWheelData(force = false) {
    if (st.loading && !force) return;
    st.loading = true;
    try {
      if (typeof window.__aspClearReadCache === 'function') window.__aspClearReadCache();

      const [cfgRes, volRes, logRes, festArr, teams, cats, items, parts, regs] = await Promise.all([
        restCall('fest_code_wheel_settings?select=*&limit=1', { useAuth: true }),
        restCall('fest_code_wheel_volunteers?select=*&order=created_at.desc', { useAuth: true }),
        restCall('fest_code_wheel_logs?select=*&order=created_at.desc&limit=200', { useAuth: true }),
        fetchAllAdminRows('fest_settings'),
        fetchAllAdminRows('teams', 'name'),
        fetchAllAdminRows('categories', 'name'),
        fetchAllAdminRows('items', 'name'),
        fetchAllAdminRows('participants'),
        fetchAllAdminRows('registrations')
      ]);

      const dbCfg = cfgRes.ok && Array.isArray(cfgRes.data) && cfgRes.data[0] && cfgRes.data[0].config;
      if (dbCfg) {
        st.cfg = Object.assign({}, DEFAULT_CFG, dbCfg);
        st.soundOn = Boolean(st.cfg.soundEnabled);
      }
      st.volunteers = volRes.ok && Array.isArray(volRes.data) ? volRes.data : [];
      st.logs = logRes.ok && Array.isArray(logRes.data) ? logRes.data : [];
      st.fest = (Array.isArray(festArr) && festArr[0]) || null;
      st.teams = Array.isArray(teams) ? teams : [];
      st.categories = Array.isArray(cats) ? cats : [];
      st.items = Array.isArray(items) ? items : [];
      st.participants = Array.isArray(parts) ? parts : [];
      st.registrations = Array.isArray(regs) ? regs : [];

      hydrateLookups();
      st.loaded = true;
      ensureAdminNavAndShortcut();
      if (st.adminActive) renderAdminWheelSection();
    } finally {
      st.loading = false;
    }
  }

  async function loadVolunteerWheelData(pinOverride = null) {
    const pin = String(pinOverride !== null ? pinOverride : st.volPin).trim();
    if (!pin) {
      st.volProfile = null;
      renderVolunteerPortal();
      return false;
    }
    st.loading = true;
    st.volError = '';
    try {
      const res = await restCall('rpc/volunteer_get_wheel_data', {
        method: 'POST',
        body: { p_pin: pin }
      });

      if (!res.ok || !res.data || res.data.ok !== true) {
        st.volError = (res.data && res.data.error) || res.error || 'Could not sign in. Please verify PIN or SQL setup.';
        st.volProfile = null;
        try { sessionStorage.removeItem(VOL_SESSION_KEY); } catch (_) {}
        renderVolunteerPortal();
        return false;
      }

      const d = res.data;
      st.volPin = pin;
      st.volProfile = d.volunteer;
      st.cfg = Object.assign({}, DEFAULT_CFG, d.settings || {});
      st.soundOn = Boolean(st.cfg.soundEnabled);
      st.fest = d.fest || null;
      st.teams = Array.isArray(d.teams) ? d.teams : [];
      st.categories = Array.isArray(d.categories) ? d.categories : [];
      st.items = Array.isArray(d.items) ? d.items : [];
      st.participants = Array.isArray(d.participants) ? d.participants : [];
      st.registrations = Array.isArray(d.registrations) ? d.registrations : [];

      if (st.volProfile.wing && st.volProfile.wing !== 'All') {
        st.wingFilter = st.volProfile.wing;
      }
      if (st.volProfile.category_id) {
        st.catFilter = String(st.volProfile.category_id);
      }

      try { sessionStorage.setItem(VOL_SESSION_KEY, pin); } catch (_) {}
      hydrateLookups();
      st.loaded = true;
      renderVolunteerPortal();
      return true;
    } finally {
      st.loading = false;
    }
  }

  function broadcastWheelUpdate() {
    const payload = { ts: Date.now() };
    try { if (bc) bc.postMessage(payload); } catch (_) {}
    if (st.rtChannel) {
      try { st.rtChannel.send({ type: 'broadcast', event: 'clw_changed', payload }); } catch (_) {}
    }
    if (typeof window.__aspClearReadCache === 'function') window.__aspClearReadCache();
  }

  function connectRealtime() {
    if (st.rtChannel || typeof db === 'undefined' || !db || typeof db.channel !== 'function') return;
    try {
      st.rtChannel = db
        .channel(RT_CHANNEL, { config: { broadcast: { self: false } } })
        .on('broadcast', { event: 'clw_changed' }, () => {
          if (st.isSpinning) return;
          if (isAdminPage && st.adminActive) loadAdminWheelData(true);
          if (isVolunteerRoute && st.volPin) loadVolunteerWheelData(st.volPin);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'fest_code_wheel_settings' }, () => {
          if (st.isSpinning) return;
          if (isAdminPage && st.adminActive) loadAdminWheelData(true);
          if (isVolunteerRoute && st.volPin) loadVolunteerWheelData(st.volPin);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'fest_code_wheel_volunteers' }, () => {
          if (st.isSpinning) return;
          if (isAdminPage && st.adminActive) loadAdminWheelData(true);
          if (isVolunteerRoute && st.volPin) loadVolunteerWheelData(st.volPin);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'registrations' }, () => {
          if (st.isSpinning) return;
          if (isAdminPage && st.adminActive) loadAdminWheelData(true);
          if (isVolunteerRoute && st.volPin) loadVolunteerWheelData(st.volPin);
        })
        .subscribe(status => {
          if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            st.rtChannel = null;
            setTimeout(connectRealtime, 3000);
          }
        });
    } catch (_) {}
  }

  if (bc) {
    bc.onmessage = () => {
      if (st.isSpinning) return;
      if (isAdminPage && st.adminActive) loadAdminWheelData(true);
      if (isVolunteerRoute && st.volPin) loadVolunteerWheelData(st.volPin);
    };
  }

  // =========================================================
  // 3. PROGRAM UNITS & REMAINING CODE LETTERS ENGINE
  // =========================================================
  function getFilteredItems() {
    const q = st.progSearch.trim().toLowerCase();
    return st.items.filter(it => {
      const w = String(it.wing || 'Arts').trim().toLowerCase();
      if (st.wingFilter === 'Sports' && w !== 'sports') return false;
      if (st.wingFilter === 'Arts' && w !== '' && w !== 'arts') return false;
      if (st.catFilter && String(it.category_id) !== st.catFilter) return false;
      if (q) {
        const cat = st.catsById[String(it.category_id)];
        const hay = `${it.item_code || ''} ${it.name} ${cat ? cat.name : ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function buildUnitsForItem(itemId) {
    const item = st.itemsById[String(itemId)] || null;
    if (!item) return { item: null, units: [], pending: [], assigned: [], pool: [], remaining: [] };

    const itemRegs = st.registrations.filter(r => String(r.item_id ?? r.program_id) === String(item.id));
    let units = [];

    if (st.groupByTeam) {
      const byTeam = {};
      itemRegs.forEach(r => {
        const p = st.partsById[String(r.participant_id ?? r.student_id)] || null;
        const tid = String(r.team_id || (p && p.team_id) || `solo_${r.id}`);
        if (!byTeam[tid]) byTeam[tid] = [];
        byTeam[tid].push({ r, p });
      });

      units = Object.entries(byTeam).map(([tid, list]) => {
        const tm = st.teamsById[tid] || null;
        const existingCode = list.map(x => getRegCodeLetter(x.r)).find(Boolean) || '';
        const membersLabel = list
          .map(x => (x.p ? `#${getAdmNo(x.p)} ${x.p.name}` : 'Participant'))
          .join(', ');
        return {
          key: `team_${tid}`,
          regIds: list.map(x => String(x.r.id)),
          label: tm ? `${tm.name} Team` : membersLabel,
          subLabel: membersLabel,
          admNo: list[0] && list[0].p ? getAdmNo(list[0].p) : '',
          teamName: tm ? tm.name : '—',
          codeLetter: existingCode
        };
      });
    } else {
      units = itemRegs.map(r => {
        const p = st.partsById[String(r.participant_id ?? r.student_id)] || null;
        const tid = String(r.team_id || (p && p.team_id) || '');
        const tm = st.teamsById[tid] || null;
        const adm = p ? getAdmNo(p) : '';
        return {
          key: `reg_${r.id}`,
          regIds: [String(r.id)],
          label: p ? p.name : 'Registered Participant',
          subLabel: adm ? `#${adm}` : '',
          admNo: adm,
          teamName: tm ? tm.name : '—',
          codeLetter: getRegCodeLetter(r)
        };
      });
    }

    units.sort((a, b) => {
      const na = parseInt((a.admNo.match(/\d+/) || ['999999'])[0], 10);
      const nb = parseInt((b.admNo.match(/\d+/) || ['999999'])[0], 10);
      return na - nb || a.label.localeCompare(b.label);
    });

    const totalCount = units.length;
    const pool = [];
    for (let i = 0; i < totalCount; i++) pool.push(indexToCodeLetter(i));

    const usedSet = new Set(units.map(u => u.codeLetter).filter(Boolean));
    const remaining = pool.filter(l => !usedSet.has(l));
    const pending = units.filter(u => !u.codeLetter);
    const assigned = units.filter(u => Boolean(u.codeLetter)).sort((a, b) => a.codeLetter.localeCompare(b.codeLetter));

    // Auto-select first pending participant if current selection is invalid or already assigned
    if (!pending.some(u => u.key === st.selectedUnitKey)) {
      st.selectedUnitKey = pending[0] ? pending[0].key : '';
    }

    return { item, units, pending, assigned, pool, remaining };
  }

  function getItemCountsSummary(item) {
    const regs = st.registrations.filter(r => String(r.item_id ?? r.program_id) === String(item.id));
    const assigned = regs.filter(r => Boolean(getRegCodeLetter(r))).length;
    return { total: regs.length, assigned };
  }

  // =========================================================
  // 4. HIGH-DPI CANVAS SPINNING WHEEL ENGINE
  // =========================================================
  function drawWheelCanvas(canvas, letters, angleRad) {
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssSize = Math.max(260, Math.min(440, canvas.clientWidth || 360));
    if (canvas.width !== Math.round(cssSize * dpr) || canvas.height !== Math.round(cssSize * dpr)) {
      canvas.width = Math.round(cssSize * dpr);
      canvas.height = Math.round(cssSize * dpr);
    }

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);

    const cx = cssSize / 2;
    const cy = cssSize / 2;
    const outerR = cssSize / 2 - 14;
    ctx.clearRect(0, 0, cssSize, cssSize);

    // Outer metallic rim shadow
    ctx.beginPath();
    ctx.arc(cx, cy, outerR + 9, 0, Math.PI * 2);
    const rimGrad = ctx.createLinearGradient(0, 0, cssSize, cssSize);
    rimGrad.addColorStop(0, '#f59e0b');
    rimGrad.addColorStop(0.5, '#fde68a');
    rimGrad.addColorStop(1, '#b45309');
    ctx.fillStyle = rimGrad;
    ctx.fill();

    if (!letters || letters.length === 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '900 18px "Outfit", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ALL ASSIGNED ✓', cx, cy);
      ctx.restore();
      return;
    }

    const n = letters.length;
    const sliceAngle = (Math.PI * 2) / n;

    // Draw Slices
    for (let i = 0; i < n; i++) {
      const start = angleRad + i * sliceAngle;
      const end = start + sliceAngle;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, outerR, start, end);
      ctx.closePath();

      // Avoid adjacent identical colors on wrap-around
      let colorIdx = i % SLICE_PALETTE.length;
      if (i === n - 1 && n > 1 && colorIdx === 0) colorIdx = 2;
      ctx.fillStyle = SLICE_PALETTE[colorIdx];
      ctx.fill();

      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.stroke();

      // Draw Bold English Letter
      const mid = start + sliceAngle / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(mid);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 4;
      const fontSize = n <= 6 ? 34 : (n <= 12 ? 26 : (n <= 20 ? 20 : 15));
      ctx.font = `900 ${fontSize}px "Outfit", "Plus Jakarta Sans", system-ui, sans-serif`;
      const textRadius = n === 1 ? outerR * 0.42 : outerR - 20;
      if (n === 1) ctx.textAlign = 'center';
      ctx.fillText(letters[i], n === 1 ? 0 : textRadius, 0);
      ctx.restore();
    }

    // Rim Peg Dots around perimeter
    for (let i = 0; i < Math.max(n, 12); i++) {
      const a = angleRad + (i * Math.PI * 2) / Math.max(n, 12);
      const px = cx + Math.cos(a) * (outerR + 4.5);
      const py = cy + Math.sin(a) * (outerR + 4.5);
      ctx.beginPath();
      ctx.arc(px, py, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }

    // Center Hub
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#fbbf24';
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 12px "Outfit", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(st.isSpinning ? '...' : 'SPIN', cx, cy + 1);

    ctx.restore();
  }

  async function executeSpin(canvasEl, onAfterAssign) {
    if (st.isSpinning) return;
    const data = buildUnitsForItem(st.selectedItemId);
    if (!data.item) { notify('Please select a competition program first.', true); return; }
    if (!data.remaining.length) { notify('All code letters for this program have already been assigned!', false); return; }

    const targetUnit = data.pending.find(u => u.key === st.selectedUnitKey) || data.pending[0];
    if (!targetUnit) { notify('Please select a waiting participant to spin.', true); return; }

    st.isSpinning = true;
    const letters = data.remaining.slice();
    const n = letters.length;
    const winIdx = cryptoRandomInt(n);
    const chosenLetter = letters[winIdx];

    // Calculate exact final angle so chosen slice center lands squarely at top pointer (-PI / 2)
    const sliceAngle = (Math.PI * 2) / n;
    const desiredMod = (-Math.PI / 2) - (winIdx + 0.5) * sliceAngle;
    const currentMod = ((st.wheelAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    let delta = ((desiredMod - currentMod) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    const extraSpins = st.cfg.spinSpeed === 'fast' ? 5 : (st.cfg.spinSpeed === 'suspense' ? 10 : 7);
    // Tiny organic offset inside slice (+/- 22% of slice) so pointer looks completely natural
    const jitter = n > 1 ? ((Math.random() - 0.5) * sliceAngle * 0.44) : 0;
    const totalDelta = extraSpins * Math.PI * 2 + delta + jitter;

    const durationMs = st.cfg.spinSpeed === 'fast' ? 2400 : (st.cfg.spinSpeed === 'suspense' ? 6200 : 4200);
    const startAngle = st.wheelAngle;
    const startTime = performance.now();
    let lastSliceCrossed = -1;

    // Disable spin buttons while spinning
    document.querySelectorAll('[data-clw-spin-btn]').forEach(b => { b.disabled = true; });

    await new Promise(resolve => {
      function frame(now) {
        const t = Math.min(1, (now - startTime) / durationMs);
        // Quartic ease-out for realistic wheel physics
        const eased = 1 - Math.pow(1 - t, 4);
        st.wheelAngle = startAngle + totalDelta * eased;

        drawWheelCanvas(canvasEl, letters, st.wheelAngle);

        // Trigger crisp wooden tick sound each time a slice passes the top pointer
        const normTop = (((-Math.PI / 2) - st.wheelAngle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
        const curSlice = Math.floor(normTop / sliceAngle);
        if (curSlice !== lastSliceCrossed) {
          lastSliceCrossed = curSlice;
          playWheelTick();
        }

        if (t < 1) requestAnimationFrame(frame);
        else resolve();
      }
      requestAnimationFrame(frame);
    });

    // Atomically save winning code letter to Supabase
    const saveRes = await saveAssignedCodeLetter(data.item, targetUnit, chosenLetter);
    st.isSpinning = false;

    if (!saveRes.ok) {
      notify(saveRes.error || 'Could not save code letter. Please try again.', true);
      if (isAdminPage) await loadAdminWheelData(true);
      else await loadVolunteerWheelData(st.volPin);
      return;
    }

    playWinFanfare();
    broadcastWheelUpdate();

    // Update local state immediately so wheel removes the assigned letter smoothly
    const idSet = new Set(targetUnit.regIds);
    st.registrations.forEach(r => {
      if (idSet.has(String(r.id))) r.code_letter = chosenLetter;
    });
    if (typeof window.loadRegistrations === 'function') {
      try { window.loadRegistrations(); } catch (_) {}
    }

    showWinCelebrationModal(data.item, targetUnit, chosenLetter, async () => {
      if (isAdminPage) await loadAdminWheelData(true);
      else await loadVolunteerWheelData(st.volPin);
      if (typeof onAfterAssign === 'function') onAfterAssign();
    });
  }

  async function saveAssignedCodeLetter(item, unit, codeLetter) {
    const pLabel = unit.admNo ? `#${unit.admNo} ${unit.label}` : unit.label;
    if (isVolunteerRoute) {
      const r = await restCall('rpc/volunteer_assign_code_letter', {
        method: 'POST',
        body: {
          p_pin: st.volPin,
          p_item_id: String(item.id),
          p_reg_ids: unit.regIds,
          p_code_letter: codeLetter,
          p_item_name: item.name,
          p_participant_label: pLabel,
          p_team_name: unit.teamName
        }
      });
      if (!r.ok || !r.data) return { ok: false, error: r.error || 'Network error' };
      return r.data;
    }

    const r = await restCall('rpc/admin_wheel_set_code_letter', {
      method: 'POST',
      useAuth: true,
      body: {
        p_item_id: String(item.id),
        p_reg_ids: unit.regIds,
        p_code_letter: codeLetter,
        p_item_name: item.name,
        p_participant_label: pLabel,
        p_team_name: unit.teamName,
        p_actor_name: 'Admin'
      }
    });
    if (!r.ok || !r.data) return { ok: false, error: r.error || 'Could not save (verify Step 1 SQL)' };
    return r.data;
  }

  async function resetSingleUnitCode(item, unit) {
    if (!confirm(`Reset Code Letter "${unit.codeLetter}" for ${unit.label} so they can spin again?`)) return;
    const res = await saveAssignedCodeLetter(item, unit, '');
    if (!res.ok) {
      notify(res.error || 'Reset failed.', true);
      return;
    }
    broadcastWheelUpdate();
    notify(`↺ Code Letter reset for ${unit.label}.`);
    if (typeof window.loadRegistrations === 'function') {
      try { window.loadRegistrations(); } catch (_) {}
    }
    if (isAdminPage) await loadAdminWheelData(true);
    else await loadVolunteerWheelData(st.volPin);
  }

  async function resetWholeItemCodes(item) {
    if (!confirm(`Reset ALL assigned Code Letters for "${item.name}"? Every participant will need to spin again.`)) return;
    const r = await restCall('rpc/admin_wheel_reset_item', {
      method: 'POST',
      useAuth: true,
      body: { p_item_id: String(item.id), p_item_name: item.name, p_actor_name: 'Admin' }
    });
    if (!r.ok || !r.data || !r.data.ok) {
      notify(r.error || 'Reset failed.', true);
      return;
    }
    broadcastWheelUpdate();
    notify(`🔄 All code letters cleared for ${item.name}.`);
    if (typeof window.loadRegistrations === 'function') {
      try { window.loadRegistrations(); } catch (_) {}
    }
    await loadAdminWheelData(true);
  }

  // =========================================================
  // 5. CELEBRATION MODAL & FULLSCREEN KIOSK MODE
  // =========================================================
  function showWinCelebrationModal(item, unit, codeLetter, onContinue) {
    document.getElementById('clwWinModal')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'clwWinModal';

    const showTeam = !st.cfg.hideTeamDuringSpin;
    wrap.innerHTML = `
      <div class="clw-win-box">
        <div style="font-size:44px;line-height:1;">🎉</div>
        <div style="font-size:12px;font-weight:900;text-transform:uppercase;letter-spacing:0.08em;color:#4f46e5;margin-top:6px;">
          CODE LETTER ASSIGNED!
        </div>
        <div class="clw-win-letter">${esc(codeLetter)}</div>
        <div style="font-size:20px;font-weight:900;margin-top:6px;">
          ${unit.admNo ? `<span style="color:#4f46e5;">#${esc(unit.admNo)}</span> ` : ''}${esc(unit.label)}
        </div>
        ${showTeam && unit.teamName !== '—' ? `<div style="font-size:13px;font-weight:800;opacity:0.78;margin-top:3px;">🚩 ${esc(unit.teamName)}</div>` : ''}
        <div style="font-size:12.5px;font-weight:700;opacity:0.75;margin-top:6px;padding:6px 12px;border-radius:10px;background:#f1f5f9;color:#0f172a;">
          ${item.item_code ? `[${esc(item.item_code)}] ` : ''}${esc(item.name)}
        </div>
        <button type="button" id="clwWinNextBtn" class="clw-btn primary" style="width:100%;padding:12px;font-size:14.5px;margin-top:16px;">
          ✅ Done — Next Participant
        </button>
      </div>
    `;
    document.body.appendChild(wrap);

    const finish = () => {
      wrap.remove();
      if (typeof onContinue === 'function') onContinue();
    };
    document.getElementById('clwWinNextBtn').onclick = finish;
  }

  function openKioskSpinOverlay() {
    document.getElementById('clwKioskOverlay')?.remove();
    const data = buildUnitsForItem(st.selectedItemId);
    if (!data.item || !data.pending.length) {
      notify('Select a program with waiting participants first.', true);
      return;
    }

    st.kioskOpen = true;
    const unit = data.pending.find(u => u.key === st.selectedUnitKey) || data.pending[0];
    const showTeam = !st.cfg.hideTeamDuringSpin;

    const wrap = document.createElement('div');
    wrap.id = 'clwKioskOverlay';
    wrap.innerHTML = `
      <div class="clw-kiosk-top">
        <div>
          <div style="font-size:11px;font-weight:800;opacity:0.78;text-transform:uppercase;">${esc(data.item.item_code ? `[${data.item.item_code}] ` : '')}${esc(data.item.name)}</div>
          <div style="font-size:18px;font-weight:900;margin-top:2px;">
            🎯 Now Spinning: ${unit.admNo ? `#${esc(unit.admNo)} ` : ''}${esc(unit.label)}
            ${showTeam && unit.teamName !== '—' ? ` • ${esc(unit.teamName)}` : ''}
          </div>
        </div>
        <button type="button" id="clwKioskExit" class="clw-btn mini">✕ Exit Kiosk</button>
      </div>

      <div class="clw-kiosk-center">
        <div class="clw-wheel-stage">
          <div class="clw-pointer">▼</div>
          <canvas id="clwKioskCanvas" class="clw-canvas" style="width:min(86vw, 410px);height:min(86vw, 410px);"></canvas>
        </div>
        <div style="margin-top:14px;font-size:13px;font-weight:800;opacity:0.85;">
          Remaining Letters (${data.remaining.length}): ${esc(data.remaining.join(', '))}
        </div>
        <button type="button" data-clw-spin-btn id="clwKioskSpinBtn" class="clw-spin-hero" style="margin-top:16px;">
          🎡 TAP TO SPIN WHEEL
        </button>
      </div>
    `;
    document.body.appendChild(wrap);

    const kCanvas = document.getElementById('clwKioskCanvas');
    drawWheelCanvas(kCanvas, data.remaining, st.wheelAngle);

    document.getElementById('clwKioskExit').onclick = () => {
      if (st.isSpinning) return;
      st.kioskOpen = false;
      wrap.remove();
    };

    const doKioskSpin = () => {
      executeSpin(kCanvas, () => {
        st.kioskOpen = false;
        wrap.remove();
      });
    };
    document.getElementById('clwKioskSpinBtn').onclick = doKioskSpin;
    kCanvas.onclick = doKioskSpin;
  }

  function printItemCodeSheet(data) {
    if (!data || !data.item) return;
    const f = st.fest || {};
    const festTitle = (st.wingFilter === 'Sports' ? (f.sports_name || f.name) : f.name) || 'ARTS FEST';
    const cat = st.catsById[String(data.item.category_id)];
    const w = window.open('', '_blank');
    if (!w) { notify('Please allow pop-ups to print.', true); return; }

    const rows = data.units.slice().sort((a, b) => {
      if (a.codeLetter && b.codeLetter) return a.codeLetter.localeCompare(b.codeLetter);
      if (a.codeLetter) return -1;
      if (b.codeLetter) return 1;
      return a.label.localeCompare(b.label);
    });

    w.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8" />
      <title>Code Letters — ${esc(data.item.name)}</title>
      <style>
        @page { size: A4 portrait; margin: 12mm; }
        body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; }
        .hdr { text-align: center; border-bottom: 2px solid #312e81; padding-bottom: 8px; margin-bottom: 14px; }
        .hdr h1 { margin: 0; font-size: 18px; color: #312e81; text-transform: uppercase; }
        .hdr p { margin: 4px 0 0; font-size: 12px; color: #475569; font-weight: 700; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; }
        th { background: #f1f5f9; font-size: 11px; text-transform: uppercase; }
        td.code { text-align: center; font-size: 16px; font-weight: 900; color: #4f46e5; width: 90px; }
      </style></head><body>
      <div class="hdr">
        <h1>${esc(festTitle)} — OFFICIAL CODE LETTER SHEET</h1>
        <p>${data.item.item_code ? `[${esc(data.item.item_code)}] ` : ''}${esc(data.item.name)}${cat ? ` (${esc(cat.name)})` : ''} • Assigned: ${data.assigned.length}/${data.units.length}</p>
      </div>
      <table>
        <thead><tr><th style="width:45px;text-align:center;">Sl</th><th style="text-align:center;">Code</th><th>Participant / Entry</th><th>Team</th><th style="width:110px;">Signature</th></tr></thead>
        <tbody>
          ${rows.map((u, idx) => `
            <tr>
              <td style="text-align:center;">${idx + 1}</td>
              <td class="code">${esc(u.codeLetter || '—')}</td>
              <td><strong>${u.admNo ? `#${esc(u.admNo)} ` : ''}${esc(u.label)}</strong>${u.subLabel && u.subLabel !== `#${u.admNo}` ? `<div style="font-size:10px;color:#475569;">${esc(u.subLabel)}</div>` : ''}</td>
              <td>${esc(u.teamName)}</td>
              <td></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      <script>window.onload=function(){setTimeout(function(){window.print();},320);}<\/script>
      </body></html>`);
    w.document.close();
  }

  // =========================================================
  // 6. STYLES
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('clwWheelStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'clwWheelStyles';
      style.textContent = `
        [data-clw-hidden-section="1"] { display: none !important; }
        html body button[data-clw-pseudo-ico]::before { content: attr(data-clw-pseudo-ico) !important; }
        html body #cwAdminNavBtn {
          width: 100% !important;
          display: flex !important;
          align-items: center !important;
          justify-content: flex-start !important;
          box-sizing: border-box !important;
        }
        html body #cwAdminNavBtn.clw-sb-active {
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          box-shadow: 0 8px 20px -6px rgba(79, 70, 229, 0.5) !important;
        }
        html body[data-fest-wing="Sports"] #cwAdminNavBtn.clw-sb-active {
          background-image: linear-gradient(135deg, #059669 0%, #0d9488 100%) !important;
        }
        html body #cwAdminNavBtn.clw-sb-active * { color: #ffffff !important; -webkit-text-fill-color: #ffffff !important; }

        .clw-wrap {
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
          color: #0f172a;
          margin: 8px 0 24px;
        }
        body.fest-dark .clw-wrap { color: #f8fafc; }

        .clw-card {
          background: #ffffff;
          border: 1.5px solid #e2e8f0;
          border-radius: 20px;
          padding: 18px 20px;
          margin-bottom: 16px;
          box-shadow: 0 10px 28px -20px rgba(15, 23, 42, 0.16);
        }
        body.fest-dark .clw-card { background: #0f172a; border-color: #334155; }

        .clw-title {
          margin: 0;
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 19px;
          font-weight: 900;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .clw-sub { margin: 3px 0 0; font-size: 12px; opacity: 0.76; font-weight: 600; }

        .clw-lbl {
          display: block; font-size: 10.8px; font-weight: 800; text-transform: uppercase;
          letter-spacing: 0.03em; opacity: 0.74; margin-bottom: 4px;
        }
        .clw-inp, .clw-sel {
          width: 100% !important;
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 10px !important;
          padding: 8px 10px !important;
          font-size: 12.5px !important;
          font-weight: 700 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          outline: none;
          box-sizing: border-box;
          font-family: inherit;
        }
        body.fest-dark .clw-inp, body.fest-dark .clw-sel {
          background: #1e293b !important; border-color: #475569 !important; color: #f8fafc !important;
        }

        html body button.clw-btn[type="button"] {
          border: 1.5px solid #cbd5e1 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          padding: 8px 13px;
          border-radius: 11px;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          white-space: nowrap;
        }
        body.fest-dark button.clw-btn[type="button"] {
          background: #1e293b !important; border-color: #475569 !important;
          color: #f8fafc !important; -webkit-text-fill-color: #f8fafc !important;
        }
        html body button.clw-btn.primary[type="button"] {
          border-color: transparent !important;
          background: linear-gradient(135deg, #4f46e5, #7c3aed) !important;
          color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }
        html body button.clw-btn.success[type="button"] {
          border-color: transparent !important;
          background: linear-gradient(135deg, #059669, #047857) !important;
          color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }
        html body button.clw-btn.danger[type="button"] {
          border-color: transparent !important;
          background: linear-gradient(135deg, #dc2626, #b91c1c) !important;
          color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }
        html body button.clw-btn.gold[type="button"] {
          border-color: transparent !important;
          background: linear-gradient(135deg, #d97706, #b45309) !important;
          color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }
        html body button.clw-btn.mini[type="button"] { padding: 4.5px 9px; font-size: 11px; border-radius: 8px; }
        html body button.clw-btn:disabled { opacity: 0.5; cursor: not-allowed; }

        /* 2-Column Studio Grid */
        .clw-studio-grid {
          display: grid;
          grid-template-columns: minmax(300px, 460px) minmax(0, 1fr);
          gap: 18px;
          align-items: start;
        }
        @media (max-width: 920px) { .clw-studio-grid { grid-template-columns: 1fr; } }

        .clw-wheel-box {
          display: flex;
          flex-direction: column;
          align-items: center;
          padding: 18px 14px;
          border-radius: 20px;
          background: linear-gradient(180deg, #f8fafc 0%, #eef2ff 100%);
          border: 1.5px solid #c7d2fe;
        }
        body.fest-dark .clw-wheel-box {
          background: linear-gradient(180deg, #0f172a 0%, #1e1b4b 100%);
          border-color: #4338ca;
        }
        .clw-wheel-stage {
          position: relative;
          display: flex;
          flex-direction: column;
          align-items: center;
          margin-top: 8px;
        }
        .clw-pointer {
          position: relative;
          z-index: 5;
          margin-bottom: -16px;
          font-size: 32px;
          line-height: 1;
          color: #dc2626;
          filter: drop-shadow(0 4px 6px rgba(0, 0, 0, 0.35));
        }
        .clw-canvas {
          width: min(82vw, 355px);
          height: min(82vw, 355px);
          cursor: pointer;
          user-select: none;
          -webkit-tap-highlight-color: transparent;
        }
        html body button.clw-spin-hero[type="button"] {
          border: none !important;
          border-radius: 999px !important;
          padding: 13px 34px !important;
          font-size: 16px !important;
          font-weight: 900 !important;
          letter-spacing: 0.03em;
          background: linear-gradient(135deg, #e11d48 0%, #d97706 100%) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          cursor: pointer;
          box-shadow: 0 12px 28px -6px rgba(225, 29, 72, 0.55);
          transition: transform 0.14s ease;
        }
        html body button.clw-spin-hero[type="button"]:active { transform: scale(0.96); }
        html body button.clw-spin-hero[type="button"]:disabled { opacity: 0.5; cursor: not-allowed; }

        .clw-letter-chip {
          display: inline-flex; align-items: center; justify-content: center;
          min-width: 28px; height: 28px; padding: 0 7px; border-radius: 8px;
          font-size: 12.5px; font-weight: 900;
          background: #e0e7ff; color: #3730a3; border: 1px solid #c7d2fe;
        }
        .clw-letter-chip.used {
          background: #dcfce7; color: #166534; border-color: #86efac; text-decoration: line-through; opacity: 0.65;
        }

        .clw-unit-list { display: flex; flex-direction: column; gap: 7px; max-height: 440px; overflow-y: auto; }
        .clw-unit-row {
          padding: 10px 12px;
          border-radius: 13px;
          border: 1.5px solid #e2e8f0;
          background: #ffffff;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          cursor: pointer;
        }
        .clw-unit-row.active {
          border-color: #4f46e5;
          background: #eef2ff;
          box-shadow: 0 0 0 2px rgba(79, 70, 229, 0.22);
        }
        .clw-unit-row.done {
          border-color: #86efac;
          background: #f0fdf4;
          cursor: default;
        }
        body.fest-dark .clw-unit-row { background: #1e293b; border-color: #334155; }
        body.fest-dark .clw-unit-row.active { background: rgba(79, 70, 229, 0.28); border-color: #818cf8; }
        body.fest-dark .clw-unit-row.done { background: rgba(22, 163, 74, 0.16); border-color: #22c55e; }

        .clw-code-badge {
          min-width: 40px; height: 40px; padding: 0 10px; border-radius: 12px;
          background: linear-gradient(135deg, #4f46e5, #7c3aed);
          color: #ffffff; font-family: 'Outfit', sans-serif; font-size: 19px; font-weight: 900;
          display: inline-flex; align-items: center; justify-content: center;
        }

        .clw-pill {
          display: inline-flex; align-items: center; gap: 4px;
          padding: 2.5px 9px; border-radius: 999px; font-size: 10.5px; font-weight: 900; white-space: nowrap;
        }
        .clw-p-green { background: #dcfce7; color: #166534; }
        .clw-p-red { background: #fee2e2; color: #b91c1c; }
        .clw-p-blue { background: #dbeafe; color: #1d4ed8; }
        .clw-p-slate { background: #e2e8f0; color: #334155; }

        /* Fullscreen Kiosk Overlay */
        #clwKioskOverlay {
          position: fixed !important; inset: 0 !important; z-index: 2147483630 !important;
          background: linear-gradient(160deg, #0f172a 0%, #1e1b4b 55%, #0f172a 100%) !important;
          color: #ffffff !important;
          display: flex !important; flex-direction: column;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
          overflow-y: auto;
        }
        .clw-kiosk-top {
          padding: 14px 18px; display: flex; justify-content: space-between; align-items: center; gap: 10px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.14);
        }
        .clw-kiosk-center {
          flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
          padding: 16px; text-align: center;
        }

        /* Celebration Popup */
        #clwWinModal {
          position: fixed !important; inset: 0 !important; z-index: 2147483647 !important;
          background: rgba(2, 6, 23, 0.84) !important; backdrop-filter: blur(6px);
          display: flex !important; align-items: center; justify-content: center; padding: 16px;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
        }
        .clw-win-box {
          width: 100%; max-width: 390px; background: #ffffff; color: #0f172a;
          border-radius: 26px; padding: 26px 22px; text-align: center;
          box-shadow: 0 28px 75px rgba(0, 0, 0, 0.55); border: 2px solid #fbbf24;
        }
        .clw-win-letter {
          display: inline-flex; align-items: center; justify-content: center;
          min-width: 112px; height: 112px; padding: 0 24px; margin: 14px auto 6px;
          border-radius: 28px;
          background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 50%, #e11d48 100%);
          color: #ffffff; font-family: 'Outfit', sans-serif; font-size: 62px; font-weight: 900;
          box-shadow: 0 18px 40px -10px rgba(79, 70, 229, 0.65);
        }

        /* Volunteer Standalone Mobile Shell */
        #clwVolunteerShell {
          position: fixed !important; inset: 0 !important; z-index: 2147483500 !important;
          background: #f1f5f9 !important; overflow-y: auto !important;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
          color: #0f172a;
        }
        .clw-vol-bar {
          background: linear-gradient(135deg, #1e1b4b 0%, #4f46e5 100%);
          color: #ffffff; padding: 14px 18px;
          display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px;
          position: sticky; top: 0; z-index: 20;
        }
        .clw-tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
        .clw-tbl th { background: #f1f5f9; padding: 8px 10px; text-align: left; font-size: 10.5px; text-transform: uppercase; border-bottom: 1.5px solid #e2e8f0; }
        .clw-tbl td { padding: 8px 10px; border-bottom: 1px solid #f1f5f9; }
        body.fest-dark .clw-tbl th { background: #1e293b; border-color: #334155; }
        body.fest-dark .clw-tbl td { border-color: #1e293b; }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 7. SHARED SPINNING WHEEL STUDIO UI (ADMIN & VOLUNTEER)
  // =========================================================
  function renderWheelStudioWorkspace(host, isVolMode) {
    const vol = st.volProfile;
    const items = getFilteredItems();

    // Keep selected item valid
    if (st.selectedItemId && !items.some(it => String(it.id) === st.selectedItemId)) {
      st.selectedItemId = '';
    }
    if (!st.selectedItemId && items.length > 0) {
      // Pick first program that has registrations, or first item
      const withRegs = items.find(it => getItemCountsSummary(it).total > 0);
      st.selectedItemId = String((withRegs || items[0]).id);
      const selIt = st.itemsById[st.selectedItemId];
      if (!st.userOverrodeGroupMode) st.groupByTeam = isGroupItem(selIt);
    }

    const data = buildUnitsForItem(st.selectedItemId);
    const activeUnit = data.pending.find(u => u.key === st.selectedUnitKey) || data.pending[0] || null;
    const canUndo = !isVolMode || Boolean(st.cfg.allowVolunteerRespin) || Boolean(vol && vol.can_respin);
    const showTeam = !st.cfg.hideTeamDuringSpin || !isVolMode;

    const sq = st.stuSearch.trim().toLowerCase();
    const visiblePending = data.pending.filter(u =>
      !sq || `${u.admNo} ${u.label} ${u.teamName}`.toLowerCase().includes(sq)
    );

    const wingLockedByVol = isVolMode && vol && vol.wing && vol.wing !== 'All';
    const catLockedByVol = isVolMode && vol && vol.category_id;

    host.innerHTML = `
      <!-- PROGRAM SELECTOR BAR -->
      <div class="clw-card" style="padding:14px 16px;">
        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(175px, 1fr));gap:9px;align-items:end;">
          ${!wingLockedByVol ? `
            <div>
              <label class="clw-lbl">Wing</label>
              <select id="clwWingSel" class="clw-sel">
                <option value="Arts" ${st.wingFilter === 'Arts' ? 'selected' : ''}>🎨 Arts Fest</option>
                <option value="Sports" ${st.wingFilter === 'Sports' ? 'selected' : ''}>⚽ Sports Meet</option>
                <option value="All" ${st.wingFilter === 'All' ? 'selected' : ''}>🌐 All Wings</option>
              </select>
            </div>
          ` : ''}
          ${!catLockedByVol ? `
            <div>
              <label class="clw-lbl">Category</label>
              <select id="clwCatSel" class="clw-sel">
                <option value="">🏷️ All Categories</option>
                ${st.categories.map(c => `<option value="${esc(c.id)}" ${st.catFilter === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
            </div>
          ` : ''}
          <div>
            <label class="clw-lbl">Search Program</label>
            <input id="clwProgSearch" class="clw-inp" type="text" value="${esc(st.progSearch)}" placeholder="🔍 Type item code or name..." />
          </div>
          <div style="grid-column:span 2;">
            <label class="clw-lbl">Select Competition Item (${items.length})</label>
            <select id="clwItemSel" class="clw-sel">
              <option value="">— Select Program —</option>
              ${items.map(it => {
                const cnt = getItemCountsSummary(it);
                const cat = st.catsById[String(it.category_id)];
                return `<option value="${esc(it.id)}" ${st.selectedItemId === String(it.id) ? 'selected' : ''}>
                  ${it.item_code ? `[${esc(it.item_code)}] ` : ''}${esc(it.name)}${cat ? ` (${esc(cat.name)})` : ''} — ${cnt.assigned}/${cnt.total} Assigned
                </option>`;
              }).join('')}
            </select>
          </div>
        </div>

        ${data.item ? `
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-top:11px;padding-top:10px;border-top:1px solid #e2e8f0;">
            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
              <span class="clw-pill clw-p-blue">Total Registered: ${data.units.length}</span>
              <span class="clw-pill clw-p-green">Assigned: ${data.assigned.length}</span>
              <span class="clw-pill clw-p-red">Waiting: ${data.pending.length}</span>
              <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:800;cursor:pointer;margin-left:4px;">
                <input type="checkbox" id="clwGroupTeamChk" ${st.groupByTeam ? 'checked' : ''} />
                👥 Group by Team (Same Code for Team Members)
              </label>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              <button type="button" id="clwSoundToggleBtn" class="clw-btn mini">${st.soundOn ? '🔊 Sound ON' : '🔇 Muted'}</button>
              <button type="button" id="clwPrintSheetBtn" class="clw-btn mini">🖨️ Print Code Sheet</button>
              ${!isVolMode && data.assigned.length > 0 ? `<button type="button" id="clwResetItemBtn" class="clw-btn danger mini">🔄 Reset All Codes</button>` : ''}
              <button type="button" id="clwSyncStudioBtn" class="clw-btn mini">🔄 Sync</button>
            </div>
          </div>
        ` : ''}
      </div>

      ${!data.item ? `
        <div class="clw-card" style="text-align:center;padding:42px 16px;font-weight:700;opacity:0.75;">
          Select a competition program above to load the Spinning Wheel.
        </div>
      ` : (data.units.length === 0 ? `
        <div class="clw-card" style="text-align:center;padding:42px 16px;font-weight:700;opacity:0.78;">
          No participants are registered in <strong>${esc(data.item.name)}</strong> yet.
        </div>
      ` : `
        <div class="clw-studio-grid">
          <!-- LEFT: INTERACTIVE SPINNING WHEEL -->
          <div class="clw-wheel-box">
            <div style="text-align:center;">
              <div style="font-size:11px;font-weight:900;text-transform:uppercase;color:#4f46e5;">
                ${data.item.item_code ? `[${esc(data.item.item_code)}] ` : ''}${esc(data.item.name)}
              </div>
              ${activeUnit ? `
                <div style="font-size:16px;font-weight:900;margin-top:4px;">
                  🎯 Active: ${activeUnit.admNo ? `<span style="color:#4f46e5;">#${esc(activeUnit.admNo)}</span> ` : ''}${esc(activeUnit.label)}
                </div>
                ${showTeam && activeUnit.teamName !== '—' ? `<div style="font-size:12px;font-weight:700;opacity:0.78;">🚩 ${esc(activeUnit.teamName)}</div>` : ''}
              ` : `
                <div style="font-size:16px;font-weight:900;color:#059669;margin-top:4px;">🎉 All Code Letters Assigned!</div>
              `}
            </div>

            <div class="clw-wheel-stage">
              <div class="clw-pointer">▼</div>
              <canvas id="clwMainCanvas" class="clw-canvas"></canvas>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:14px;width:100%;">
              <button type="button" data-clw-spin-btn id="clwMainSpinBtn" class="clw-spin-hero" ${!activeUnit || !data.remaining.length ? 'disabled' : ''}>
                🎡 SPIN WHEEL
              </button>
            </div>

            ${activeUnit && data.remaining.length > 0 ? `
              <button type="button" id="clwOpenKioskBtn" class="clw-btn primary" style="margin-top:10px;width:100%;">
                📱 Hand Phone to Student (Fullscreen Kiosk Spin)
              </button>
            ` : ''}

            <div style="margin-top:14px;width:100%;">
              <div style="font-size:11px;font-weight:800;opacity:0.75;margin-bottom:6px;text-align:center;">
                Program Code Pool (${data.remaining.length} of ${data.pool.length} remaining):
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:5px;justify-content:center;">
                ${data.pool.map(ltr => {
                  const used = !data.remaining.includes(ltr);
                  return `<span class="clw-letter-chip ${used ? 'used' : ''}">${esc(ltr)}</span>`;
                }).join('')}
              </div>
            </div>
          </div>

          <!-- RIGHT: PARTICIPANT QUEUE & ASSIGNED CODES -->
          <div style="display:flex;flex-direction:column;gap:14px;">
            <div class="clw-card" style="margin-bottom:0;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:9px;">
                <h3 style="margin:0;font-size:15.5px;font-weight:900;">⏳ Waiting to Spin (${data.pending.length})</h3>
                <input id="clwStuSearch" class="clw-inp" type="text" value="${esc(st.stuSearch)}"
                  placeholder="🔍 Search Adm No / Name..." style="max-width:210px !important;padding:5.5px 9px !important;" />
              </div>

              ${visiblePending.length === 0 ? `
                <div style="padding:16px;text-align:center;font-size:12.5px;font-weight:700;opacity:0.72;">
                  ${data.pending.length === 0 ? '✅ Every participant in this program has received their Code Letter!' : 'No matching waiting participant.'}
                </div>
              ` : `
                <div class="clw-unit-list">
                  ${visiblePending.map(u => {
                    const isAct = activeUnit && activeUnit.key === u.key;
                    return `
                      <div class="clw-unit-row ${isAct ? 'active' : ''}" data-clw-pick-unit="${esc(u.key)}">
                        <div style="min-width:0;flex:1;">
                          <div style="font-weight:900;font-size:13.5px;">
                            ${u.admNo ? `<span style="color:#4f46e5;">#${esc(u.admNo)}</span> ` : ''}${esc(u.label)}
                          </div>
                          <div style="font-size:11.5px;font-weight:700;opacity:0.76;">
                            ${showTeam && u.teamName !== '—' ? `🚩 ${esc(u.teamName)}` : 'Ready to spin'}
                            ${st.groupByTeam && u.subLabel ? ` • ${esc(u.subLabel)}` : ''}
                          </div>
                        </div>
                        <span class="clw-pill ${isAct ? 'clw-p-blue' : 'clw-p-slate'}">
                          ${isAct ? '🎯 Selected' : 'Select'}
                        </span>
                      </div>
                    `;
                  }).join('')}
                </div>
              `}
            </div>

            <div class="clw-card" style="margin-bottom:0;">
              <h3 style="margin:0 0 9px;font-size:15.5px;font-weight:900;">✅ Assigned Code Letters (${data.assigned.length})</h3>
              ${data.assigned.length === 0 ? `
                <div style="padding:14px;text-align:center;font-size:12px;font-weight:700;opacity:0.7;">
                  No code letters assigned yet. Select a participant above and spin the wheel!
                </div>
              ` : `
                <div class="clw-unit-list">
                  ${data.assigned.map(u => `
                    <div class="clw-unit-row done">
                      <div style="display:flex;align-items:center;gap:11px;min-width:0;flex:1;">
                        <span class="clw-code-badge">${esc(u.codeLetter)}</span>
                        <div style="min-width:0;flex:1;">
                          <div style="font-weight:900;font-size:13.5px;">
                            ${u.admNo ? `<span style="color:#059669;">#${esc(u.admNo)}</span> ` : ''}${esc(u.label)}
                          </div>
                          <div style="font-size:11.5px;font-weight:700;opacity:0.78;">
                            ${showTeam && u.teamName !== '—' ? `🚩 ${esc(u.teamName)}` : 'Assigned'}
                          </div>
                        </div>
                      </div>
                      ${canUndo ? `<button type="button" class="clw-btn danger mini" data-clw-reset-unit="${esc(u.key)}">↺ Reset</button>` : ''}
                    </div>
                  `).join('')}
                </div>
              `}
            </div>
          </div>
        </div>
      `)}
    `;

    // Draw Canvas Wheel
    const canvas = host.querySelector('#clwMainCanvas');
    if (canvas) {
      drawWheelCanvas(canvas, data.remaining, st.wheelAngle);
      canvas.onclick = () => executeSpin(canvas);
    }

    const rerender = () => {
      if (isVolMode) renderVolunteerPortal();
      else renderAdminWheelSection();
    };

    host.querySelector('#clwWingSel')?.addEventListener('change', e => {
      st.wingFilter = e.target.value;
      st.selectedItemId = '';
      st.userOverrodeGroupMode = false;
      rerender();
    });
    host.querySelector('#clwCatSel')?.addEventListener('change', e => {
      st.catFilter = e.target.value;
      st.selectedItemId = '';
      st.userOverrodeGroupMode = false;
      rerender();
    });
    const ps = host.querySelector('#clwProgSearch');
    if (ps) {
      ps.oninput = e => {
        st.progSearch = e.target.value;
        rerender();
        const f = host.querySelector('#clwProgSearch');
        if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
      };
    }
    host.querySelector('#clwItemSel')?.addEventListener('change', e => {
      st.selectedItemId = e.target.value;
      st.selectedUnitKey = '';
      st.userOverrodeGroupMode = false;
      const selIt = st.itemsById[st.selectedItemId];
      if (selIt) st.groupByTeam = isGroupItem(selIt);
      rerender();
    });
    host.querySelector('#clwGroupTeamChk')?.addEventListener('change', e => {
      st.userOverrodeGroupMode = true;
      st.groupByTeam = e.target.checked;
      st.selectedUnitKey = '';
      rerender();
    });

    const ss = host.querySelector('#clwStuSearch');
    if (ss) {
      ss.oninput = e => {
        st.stuSearch = e.target.value;
        rerender();
        const f = host.querySelector('#clwStuSearch');
        if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
      };
    }

    host.querySelector('#clwSoundToggleBtn')?.addEventListener('click', () => { st.soundOn = !st.soundOn; rerender(); });
    host.querySelector('#clwPrintSheetBtn')?.addEventListener('click', () => printItemCodeSheet(data));
    host.querySelector('#clwResetItemBtn')?.addEventListener('click', () => resetWholeItemCodes(data.item));
    host.querySelector('#clwSyncStudioBtn')?.addEventListener('click', () => {
      if (isVolMode) loadVolunteerWheelData(st.volPin);
      else loadAdminWheelData(true);
    });

    host.querySelector('#clwMainSpinBtn')?.addEventListener('click', () => executeSpin(canvas));
    host.querySelector('#clwOpenKioskBtn')?.addEventListener('click', openKioskSpinOverlay);

    host.querySelectorAll('[data-clw-pick-unit]').forEach(row => {
      row.onclick = () => { st.selectedUnitKey = row.dataset.clwPickUnit; rerender(); };
    });

    host.querySelectorAll('[data-clw-reset-unit]').forEach(btn => {
      btn.onclick = e => {
        e.stopPropagation();
        const u = data.assigned.find(x => x.key === btn.dataset.clwResetUnit);
        if (u) resetSingleUnitCode(data.item, u);
      };
    });
  }

  // =========================================================
  // 8. ADMIN PORTAL: "16. Code Letter Wheel" + CONTROLS + LOGS
  // =========================================================
  function findSidebarContainer() {
    const btns = Array.from(document.querySelectorAll('aside button, nav button, [id*="sidebar" i] button, [class*="sidebar" i] button'));
    const anchor = btns.find(b => /Fest\s*Info|Gallery|Items|Certificate/i.test((b.textContent || '').trim()));
    return anchor ? anchor.parentElement : null;
  }

  function applySingleIcon(btn, emoji, label) {
    const bcVal = getComputedStyle(btn, '::before').content;
    const hasPseudo = Boolean(bcVal && bcVal !== 'none' && bcVal !== 'normal' && bcVal !== '""' && bcVal !== "''");
    if (hasPseudo) {
      btn.setAttribute('data-clw-pseudo-ico', emoji);
      btn.innerHTML = `<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;">${esc(label)}</span>`;
      return;
    }
    btn.innerHTML = `<span style="margin-right:8px;flex-shrink:0;">${emoji}</span><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;">${esc(label)}</span>`;
  }

  function ensureAdminWheelSection() {
    let sec = document.getElementById('section-code-wheel');
    if (sec) return sec;
    const refSec = document.getElementById('section-participants') || document.getElementById('section-items') || document.querySelector('main > section');
    if (!refSec || !refSec.parentElement) return null;
    sec = document.createElement('section');
    sec.id = 'section-code-wheel';
    sec.className = 'hidden';
    sec.style.display = 'none';
    refSec.parentElement.appendChild(sec);
    return sec;
  }

  function ensureAdminNavAndShortcut() {
    if (!isAdminPage) return;
    ensureAdminWheelSection();

    // 1) Sidebar button "16. Code Letter Wheel"
    if (!document.getElementById('cwAdminNavBtn')) {
      const sb = findSidebarContainer();
      if (sb) {
        const template = Array.from(sb.querySelectorAll('button')).find(b => /Items|Categories|Gallery/i.test((b.textContent || '').trim())) || sb.querySelector('button');
        if (template) {
          const btn = template.cloneNode(true);
          btn.id = 'cwAdminNavBtn';
          btn.type = 'button';
          btn.removeAttribute('onclick');
          btn.removeAttribute('data-section');
          btn.removeAttribute('data-target');
          btn.removeAttribute('data-er-is-gallery-btn');
          btn.classList.remove(...SIDEBAR_ACTIVE_CLASSES, 'er-sb-active', 'ph-sb-active', 'pr-sb-active', 'sh-sb-active', 'am-sb-active', 'cps-sb-active', 'clw-sb-active', 'er-gallery-nav-btn');
          btn.title = '16. Code Letter Wheel';
          sb.appendChild(btn);
          applySingleIcon(btn, '🎡', '16. Code Letter Wheel');
          btn.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            openAdminWheelTab();
          });
        }
      }
    }

    // 2) Quick Launch Button inside "6. Registration & Codes" next to "Generate Code Letters"
    if (!document.getElementById('clwQuickLaunchBtn')) {
      const genBtn = Array.from(document.querySelectorAll('button')).find(b =>
        /Generate\s+Code\s+Letters/i.test((b.textContent || '').trim())
      );
      if (genBtn && genBtn.parentElement) {
        const qb = document.createElement('button');
        qb.id = 'clwQuickLaunchBtn';
        qb.type = 'button';
        qb.className = 'clw-btn primary';
        qb.textContent = '🎡 Spinning Wheel Draw';
        qb.onclick = () => openAdminWheelTab();
        genBtn.insertAdjacentElement('beforebegin', qb);
      }
    }
  }

  function openAdminWheelTab() {
    const sec = ensureAdminWheelSection();
    if (!sec) return;
    st.adminActive = true;

    const parent = sec.parentElement;
    if (parent) {
      Array.from(parent.children).forEach(ch => {
        if (ch === sec || ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE' || ch.tagName === 'HEADER' || ch.tagName === 'ASIDE') return;
        if (ch.id === 'festWingSwitcherBar' || ch.id === 'msAdminPowerBar') return;
        ch.setAttribute('data-clw-hidden-section', '1');
      });
    }
    sec.removeAttribute('data-am-hidden-section');
    sec.removeAttribute('data-cp-hidden-section');
    sec.removeAttribute('data-clw-hidden-section');
    sec.classList.remove('hidden');
    sec.style.display = 'block';

    const sb = findSidebarContainer();
    const myBtn = document.getElementById('cwAdminNavBtn');
    if (sb && myBtn) {
      Array.from(sb.querySelectorAll('button')).forEach(b => {
        if (b === myBtn) b.classList.add('clw-sb-active');
        else b.classList.remove('clw-sb-active', 'cps-sb-active', 'am-sb-active', 'sh-sb-active', 'er-sb-active', 'ph-sb-active', 'pr-sb-active', ...SIDEBAR_ACTIVE_CLASSES);
      });
    }

    if (!st.loaded) loadAdminWheelData(true);
    else renderAdminWheelSection();
  }

  function closeAdminWheelTab() {
    if (!st.adminActive) return;
    st.adminActive = false;
    document.querySelectorAll('[data-clw-hidden-section="1"]').forEach(el => el.removeAttribute('data-clw-hidden-section'));
    const sec = document.getElementById('section-code-wheel');
    if (sec) { sec.style.display = 'none'; sec.classList.add('hidden'); }
    document.getElementById('cwAdminNavBtn')?.classList.remove('clw-sb-active');
  }

  function renderAdminWheelSection() {
    const sec = document.getElementById('section-code-wheel');
    if (!sec) return;
    const volOpen = Boolean(st.cfg.volunteerPortalEnabled);

    sec.innerHTML = `
      <div class="clw-wrap">
        <div class="clw-card" style="padding:12px 16px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
          <div style="display:flex;flex-wrap:wrap;gap:7px;">
            <button type="button" class="clw-btn ${st.adminTab === 'wheel' ? 'primary' : ''}" data-clw-tab="wheel">🎡 Live Spinning Wheel</button>
            <button type="button" class="clw-btn ${st.adminTab === 'volunteers' ? 'primary' : ''}" data-clw-tab="volunteers">👥 Volunteer Access &amp; Controls (${st.volunteers.length})</button>
            <button type="button" class="clw-btn ${st.adminTab === 'logs' ? 'primary' : ''}" data-clw-tab="logs">📜 Live Spin Audit Log (${st.logs.length})</button>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:7px;align-items:center;">
            <span class="clw-pill ${volOpen ? 'clw-p-green' : 'clw-p-red'}">
              ${volOpen ? '🔓 Volunteer Portal OPEN' : '🔒 Volunteer Portal LOCKED'}
            </span>
            <button type="button" id="clwQuickLockVolBtn" class="clw-btn mini ${volOpen ? 'danger' : 'success'}">
              ${volOpen ? '🔒 Lock Volunteers' : '🔓 Unlock Volunteers'}
            </button>
          </div>
        </div>
        <div id="clwAdminBodyHost"></div>
      </div>
    `;

    sec.querySelectorAll('[data-clw-tab]').forEach(b => {
      b.onclick = () => { st.adminTab = b.dataset.clwTab; renderAdminWheelSection(); };
    });

    sec.querySelector('#clwQuickLockVolBtn').onclick = async () => {
      st.cfg.volunteerPortalEnabled = !st.cfg.volunteerPortalEnabled;
      const r = await restCall('fest_code_wheel_settings', {
        method: 'POST',
        useAuth: true,
        headers: { Prefer: 'resolution=merge-duplicates' },
        body: { id: 'default', config: st.cfg, updated_at: new Date().toISOString() }
      });
      if (r.ok) {
        broadcastWheelUpdate();
        notify(st.cfg.volunteerPortalEnabled ? '🔓 Volunteer Portal UNLOCKED!' : '🔒 Volunteer Portal LOCKED!');
        renderAdminWheelSection();
      } else {
        notify('Save failed. Please run Step 1 SQL in Supabase.', true);
      }
    };

    const bodyHost = document.getElementById('clwAdminBodyHost');
    if (st.adminTab === 'wheel') {
      renderWheelStudioWorkspace(bodyHost, false);
    } else if (st.adminTab === 'volunteers') {
      renderAdminVolunteersTab(bodyHost);
    } else {
      renderAdminLogsTab(bodyHost);
    }
  }

  function renderAdminVolunteersTab(host) {
    const volUrl = getVolunteerPortalUrl();
    const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=165x165&margin=8&data=${encodeURIComponent(volUrl)}`;
    const c = st.cfg;

    host.innerHTML = `
      <!-- VOLUNTEER LINK & QR CODE CARD -->
      <div class="clw-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:16px;">
          <div style="flex:1;min-width:240px;">
            <h3 class="clw-title">📱 Volunteer Mobile Spinning Wheel Portal</h3>
            <p class="clw-sub">
              Share this link or let stage volunteers scan the QR code with their phone camera. They sign in with a Volunteer PIN below — zero Admin password needed!
            </p>
            <div style="display:flex;flex-wrap:wrap;gap:7px;margin-top:12px;">
              <input class="clw-inp" type="text" readonly value="${esc(volUrl)}" style="flex:1;min-width:210px;" />
              <button type="button" id="clwCopyVolLinkBtn" class="clw-btn primary">📋 Copy Link</button>
              <button type="button" id="clwOpenVolTestBtn" class="clw-btn">🔗 Open Volunteer View</button>
            </div>
          </div>
          <div style="text-align:center;padding:8px;border-radius:14px;background:#ffffff;border:1.5px solid #e2e8f0;">
            <img src="${qrSrc}" alt="Volunteer QR Code" style="width:140px;height:140px;display:block;" />
            <div style="font-size:10.5px;font-weight:900;color:#334155;margin-top:4px;">Scan on Volunteer Phone</div>
          </div>
        </div>
      </div>

      <!-- GLOBAL ADMIN CONTROLS -->
      <div class="clw-card">
        <h3 class="clw-title" style="font-size:16.5px;margin-bottom:10px;">🛡️ Global Spinning Wheel Rules &amp; Controls</h3>
        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(210px, 1fr));gap:10px;margin-bottom:12px;">
          <div>
            <label class="clw-lbl">Volunteer Portal Title</label>
            <input id="clwCfgTitle" class="clw-inp" type="text" value="${esc(c.welcomeTitle)}" />
          </div>
          <div>
            <label class="clw-lbl">Wheel Spin Speed</label>
            <select id="clwCfgSpeed" class="clw-sel">
              <option value="fast" ${c.spinSpeed === 'fast' ? 'selected' : ''}>⚡ Fast (2.4 sec)</option>
              <option value="normal" ${c.spinSpeed === 'normal' ? 'selected' : ''}>🎡 Normal (4.2 sec)</option>
              <option value="suspense" ${c.spinSpeed === 'suspense' ? 'selected' : ''}>🥁 High Suspense (6.2 sec)</option>
            </select>
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:14px;padding:10px 12px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:12.5px;font-weight:800;margin-bottom:12px;">
          <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="clwCfgVolEn" ${c.volunteerPortalEnabled ? 'checked' : ''} /> 🔓 Volunteer Portal Enabled
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="clwCfgRespin" ${c.allowVolunteerRespin ? 'checked' : ''} /> ↺ Allow Volunteers to Undo / Re-Spin
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="clwCfgBlind" ${c.hideTeamDuringSpin ? 'checked' : ''} /> 🕶️ Blind Draw (Hide Team Name on Volunteer Phone)
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="clwCfgSound" ${c.soundEnabled ? 'checked' : ''} /> 🔊 Tick &amp; Celebration Sound
          </label>
        </div>

        <button type="button" id="clwSaveCfgBtn" class="clw-btn primary">💾 Save Wheel Controls</button>
      </div>

      <!-- CREATE & MANAGE VOLUNTEER PINS -->
      <div class="clw-card">
        <h3 class="clw-title" style="font-size:16.5px;margin-bottom:10px;">🔑 Stage Volunteer PIN Accounts (${st.volunteers.length})</h3>
        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(160px, 1fr));gap:9px;align-items:end;margin-bottom:12px;">
          <div>
            <label class="clw-lbl">Volunteer / Stage Name</label>
            <input id="clwNewVolName" class="clw-inp" type="text" placeholder="e.g. Stage 1 Volunteer" />
          </div>
          <div>
            <label class="clw-lbl">Access PIN</label>
            <input id="clwNewVolPin" class="clw-inp" type="text" placeholder="e.g. 2468" />
          </div>
          <div>
            <label class="clw-lbl">Allowed Wing</label>
            <select id="clwNewVolWing" class="clw-sel">
              <option value="All">All Wings</option>
              <option value="Arts">Arts Only</option>
              <option value="Sports">Sports Only</option>
            </select>
          </div>
          <div>
            <label class="clw-lbl">Allowed Category</label>
            <select id="clwNewVolCat" class="clw-sel">
              <option value="">All Categories</option>
              ${st.categories.map(cat => `<option value="${esc(cat.id)}">${esc(cat.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <button type="button" id="clwAddVolBtn" class="clw-btn success" style="width:100%;">➕ Create Volunteer PIN</button>
          </div>
        </div>

        ${st.volunteers.length === 0 ? `
          <div style="padding:18px;text-align:center;border:1.5px dashed #cbd5e1;border-radius:13px;font-size:12.5px;font-weight:700;opacity:0.75;">
            No volunteer PINs created yet. Create one above so stage volunteers can run the Spinning Wheel on their phones!
          </div>
        ` : `
          <div style="overflow-x:auto;">
            <table class="clw-tbl">
              <thead>
                <tr><th>Volunteer / Stage</th><th>PIN</th><th>Scope</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                ${st.volunteers.map(v => {
                  const catObj = v.category_id ? st.catsById[String(v.category_id)] : null;
                  return `
                    <tr>
                      <td><strong>${esc(v.name)}</strong></td>
                      <td><code style="font-weight:900;font-size:13px;padding:2px 8px;background:#eef2ff;color:#3730a3;border-radius:6px;">${esc(v.pin)}</code></td>
                      <td>${esc(v.wing || 'All')} • ${esc(catObj ? catObj.name : 'All Categories')}</td>
                      <td><span class="clw-pill ${v.is_active ? 'clw-p-green' : 'clw-p-red'}">${v.is_active ? '● ACTIVE' : '🔒 LOCKED'}</span></td>
                      <td>
                        <div style="display:flex;flex-wrap:wrap;gap:5px;">
                          <button type="button" class="clw-btn success mini" data-clw-vwa="${esc(v.id)}">💬 WhatsApp Link + PIN</button>
                          <button type="button" class="clw-btn mini" data-clw-vtoggle="${esc(v.id)}">${v.is_active ? '🔒 Lock' : '🔓 Unlock'}</button>
                          <button type="button" class="clw-btn danger mini" data-clw-vdel="${esc(v.id)}">🗑️</button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;

    host.querySelector('#clwCopyVolLinkBtn').onclick = () => {
      navigator.clipboard?.writeText(volUrl);
      notify('📋 Volunteer Spinning Wheel link copied!');
    };
    host.querySelector('#clwOpenVolTestBtn').onclick = () => window.open(volUrl, '_blank');

    host.querySelector('#clwSaveCfgBtn').onclick = async () => {
      st.cfg = {
        welcomeTitle: host.querySelector('#clwCfgTitle').value.trim() || 'Stage Code Letter Draw',
        spinSpeed: host.querySelector('#clwCfgSpeed').value,
        volunteerPortalEnabled: host.querySelector('#clwCfgVolEn').checked,
        allowVolunteerRespin: host.querySelector('#clwCfgRespin').checked,
        hideTeamDuringSpin: host.querySelector('#clwCfgBlind').checked,
        soundEnabled: host.querySelector('#clwCfgSound').checked
      };
      st.soundOn = st.cfg.soundEnabled;
      const r = await restCall('fest_code_wheel_settings', {
        method: 'POST', useAuth: true, headers: { Prefer: 'resolution=merge-duplicates' },
        body: { id: 'default', config: st.cfg, updated_at: new Date().toISOString() }
      });
      if (r.ok) {
        broadcastWheelUpdate();
        notify('✅ Spinning Wheel controls saved live!');
        renderAdminWheelSection();
      } else {
        notify('Save failed. Verify Step 1 SQL.', true);
      }
    };

    host.querySelector('#clwAddVolBtn').onclick = async () => {
      const name = host.querySelector('#clwNewVolName').value.trim();
      const pin = host.querySelector('#clwNewVolPin').value.trim();
      const wing = host.querySelector('#clwNewVolWing').value;
      const category_id = host.querySelector('#clwNewVolCat').value || null;
      if (!name || !pin) { notify('Enter both Volunteer/Stage Name and Access PIN.', true); return; }

      const r = await restCall('fest_code_wheel_volunteers', {
        method: 'POST', useAuth: true,
        body: { name, pin, wing, category_id, is_active: true }
      });
      if (!r.ok) { notify('Could not create Volunteer PIN.', true); return; }
      broadcastWheelUpdate();
      notify(`✅ Created Volunteer PIN for "${name}"!`);
      await loadAdminWheelData(true);
    };

    host.querySelectorAll('[data-clw-vwa]').forEach(btn => {
      btn.onclick = () => {
        const v = st.volunteers.find(x => String(x.id) === btn.dataset.clwVwa);
        if (!v) return;
        const msg = [
          `🎡 *CODE LETTER SPINNING WHEEL — VOLUNTEER ACCESS*`,
          `👤 Role: *${v.name}*`,
          `🔑 Access PIN: *${v.pin}*`,
          `🌐 Open Link: ${volUrl}`,
          `Open the link on your phone, enter your PIN, select the program, and let participants spin for their Code Letters!`
        ].join('\n');
        window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
      };
    });

    host.querySelectorAll('[data-clw-vtoggle]').forEach(btn => {
      btn.onclick = async () => {
        const v = st.volunteers.find(x => String(x.id) === btn.dataset.clwVtoggle);
        if (!v) return;
        await restCall(`fest_code_wheel_volunteers?id=eq.${encodeURIComponent(v.id)}`, {
          method: 'PATCH', useAuth: true,
          body: { is_active: !v.is_active, updated_at: new Date().toISOString() }
        });
        broadcastWheelUpdate();
        notify(v.is_active ? `🔒 Locked "${v.name}".` : `🔓 Unlocked "${v.name}".`);
        await loadAdminWheelData(true);
      };
    });

    host.querySelectorAll('[data-clw-vdel]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Delete this Volunteer PIN account?')) return;
        await restCall(`fest_code_wheel_volunteers?id=eq.${encodeURIComponent(btn.dataset.clwVdel)}`, {
          method: 'DELETE', useAuth: true
        });
        broadcastWheelUpdate();
        notify('🗑️ Volunteer PIN deleted.');
        await loadAdminWheelData(true);
      };
    });
  }

  function renderAdminLogsTab(host) {
    const q = st.logSearch.trim().toLowerCase();
    const filtered = st.logs.filter(l =>
      !q || `${l.item_name} ${l.participant_label} ${l.team_name} ${l.code_letter} ${l.actor_name}`.toLowerCase().includes(q)
    );

    host.innerHTML = `
      <div class="clw-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
          <div>
            <h3 class="clw-title" style="font-size:17px;">📜 Live Spin Audit Log (${filtered.length})</h3>
            <p class="clw-sub">Every code letter draw or reset by Admin or Stage Volunteers is recorded with exact timestamp.</p>
          </div>
          <div style="display:flex;gap:7px;">
            <input id="clwLogSearch" class="clw-inp" type="text" value="${esc(st.logSearch)}" placeholder="🔍 Filter logs..." style="max-width:210px !important;" />
            <button type="button" id="clwLogRefresh" class="clw-btn">🔄 Refresh</button>
          </div>
        </div>

        ${filtered.length === 0 ? `
          <div style="padding:28px;text-align:center;opacity:0.72;font-weight:700;">No spin activity logged yet.</div>
        ` : `
          <div style="overflow-x:auto;">
            <table class="clw-tbl">
              <thead>
                <tr><th>Time</th><th>Program</th><th>Participant</th><th>Team</th><th>Code</th><th>Action</th><th>By</th></tr>
              </thead>
              <tbody>
                ${filtered.map(l => `
                  <tr>
                    <td style="white-space:nowrap;font-size:11px;font-weight:700;">${esc(fmtDateTime(l.created_at))}</td>
                    <td><strong>${esc(l.item_name || '—')}</strong></td>
                    <td>${esc(l.participant_label || '—')}</td>
                    <td>${esc(l.team_name || '—')}</td>
                    <td>${l.code_letter ? `<span class="clw-pill clw-p-blue" style="font-size:12.5px;">${esc(l.code_letter)}</span>` : '—'}</td>
                    <td><span class="clw-pill ${l.action_type === 'assign' ? 'clw-p-green' : 'clw-p-red'}">${esc(l.action_type.toUpperCase())}</span></td>
                    <td><strong>${l.actor_role === 'volunteer' ? '👥 ' : '🛡️ '}${esc(l.actor_name)}</strong></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;

    const ls = host.querySelector('#clwLogSearch');
    if (ls) {
      ls.oninput = e => {
        st.logSearch = e.target.value;
        renderAdminLogsTab(host);
        const f = host.querySelector('#clwLogSearch');
        if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
      };
    }
    host.querySelector('#clwLogRefresh').onclick = () => loadAdminWheelData(true);
  }

  // =========================================================
  // 9. VOLUNTEER STANDALONE MOBILE PORTAL (?code-wheel=1)
  // =========================================================
  function renderVolunteerPortal() {
    if (!isVolunteerRoute) return;
    injectStyles();

    let shell = document.getElementById('clwVolunteerShell');
    if (!shell) {
      shell = document.createElement('div');
      shell.id = 'clwVolunteerShell';
      document.body.appendChild(shell);
    }

    if (!st.volProfile) {
      shell.innerHTML = `
        <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:18px;background:linear-gradient(150deg,#0f172a 0%,#312e81 60%,#0f172a 100%);">
          <div style="width:100%;max-width:400px;background:#ffffff;color:#0f172a;border-radius:24px;padding:28px 24px;box-shadow:0 28px 70px rgba(0,0,0,0.45);text-align:center;">
            <div style="font-size:48px;line-height:1;">🎡</div>
            <h1 style="margin:10px 0 4px;font-family:'Outfit',sans-serif;font-size:22px;font-weight:900;">
              Code Letter Spinning Wheel
            </h1>
            <p style="margin:0 0 18px;font-size:12.5px;color:#475569;font-weight:600;">
              Stage Volunteer Login — Enter the Volunteer PIN issued by Admin.
            </p>
            ${st.volError ? `
              <div style="margin-bottom:12px;padding:9px 12px;border-radius:11px;background:#fee2e2;color:#b91c1c;font-size:12px;font-weight:800;">
                ${esc(st.volError)}
              </div>
            ` : ''}
            <input id="clwVolPinInp" class="clw-inp" type="password" inputmode="numeric"
              placeholder="Enter Volunteer PIN..." style="text-align:center;font-size:18px !important;letter-spacing:0.18em;padding:12px !important;" />
            <button type="button" id="clwVolLoginBtn" class="clw-btn primary" style="width:100%;margin-top:12px;padding:12px;font-size:14.5px;">
              🔓 Open Spinning Wheel
            </button>
            <div style="margin-top:16px;">
              <a href="/" style="font-size:12px;font-weight:800;color:#4f46e5;text-decoration:none;">← Back to Fest Portal</a>
            </div>
          </div>
        </div>
      `;

      const inp = document.getElementById('clwVolPinInp');
      const doLogin = () => loadVolunteerWheelData(inp.value);
      document.getElementById('clwVolLoginBtn').onclick = doLogin;
      inp.onkeydown = e => { if (e.key === 'Enter') doLogin(); };
      setTimeout(() => inp.focus(), 80);
      return;
    }

    shell.innerHTML = `
      <div class="clw-vol-bar">
        <div>
          <div style="font-family:'Outfit',sans-serif;font-size:17px;font-weight:900;">
            🎡 ${esc(st.cfg.welcomeTitle || 'Stage Code Letter Draw')}
          </div>
          <div style="font-size:11.5px;opacity:0.86;font-weight:700;">
            Volunteer: <strong>${esc(st.volProfile.name)}</strong>
            ${st.volProfile.wing && st.volProfile.wing !== 'All' ? ` • ${esc(st.volProfile.wing)}` : ''}
          </div>
        </div>
        <div style="display:flex;gap:7px;">
          <button type="button" id="clwVolSyncTop" class="clw-btn mini">🔄 Sync</button>
          <button type="button" id="clwVolLogoutBtn" class="clw-btn danger mini">Logout</button>
        </div>
      </div>
      <div id="clwVolBody" style="max-width:1160px;margin:14px auto;padding:0 12px 36px;"></div>
    `;

    document.getElementById('clwVolSyncTop').onclick = () => loadVolunteerWheelData(st.volPin);
    document.getElementById('clwVolLogoutBtn').onclick = () => {
      st.volPin = '';
      st.volProfile = null;
      try { sessionStorage.removeItem(VOL_SESSION_KEY); } catch (_) {}
      renderVolunteerPortal();
    };

    renderWheelStudioWorkspace(document.getElementById('clwVolBody'), true);
  }

  // =========================================================
  // 10. BOOTSTRAP
  // =========================================================
  function boot() {
    injectStyles();
    connectRealtime();

    if (isVolunteerRoute) {
      let savedPin = '';
      try { savedPin = sessionStorage.getItem(VOL_SESSION_KEY) || ''; } catch (_) {}
      if (savedPin) loadVolunteerWheelData(savedPin);
      else renderVolunteerPortal();
      return;
    }

    // Admin Page
    setTimeout(ensureAdminNavAndShortcut, 650);
    setTimeout(ensureAdminNavAndShortcut, 1900);
    setTimeout(() => loadAdminWheelData(false), 1400);

    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (!btn || btn.id === 'cwAdminNavBtn' || btn.id === 'clwQuickLaunchBtn' || btn.closest('#section-code-wheel')) return;
      const inSb = Boolean(btn.closest('aside, nav, [id*="sidebar" i], [class*="sidebar" i]'));
      if (inSb && st.adminActive) closeAdminWheelTab();
      if (/Registration\s*&?\s*Codes/i.test((btn.textContent || '').trim())) {
        setTimeout(ensureAdminNavAndShortcut, 160);
      }
    }, true);

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) setTimeout(() => { connectRealtime(); loadAdminWheelData(true); }, 1000);
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();