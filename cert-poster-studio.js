// cert-poster-studio.js
// Complete Certificate & Winner Poster Studio for Admin, Team & Public Portals
// Features:
// 1) Admin Sidebar Menu ("15. Certificate & Poster"): Full Settings, Eligibility (Positions & Grades),
//    5 Certificate Templates + 5 Poster Themes, Custom Background / Logo / Signatures Upload, Live Preview & Bulk Print PDF
// 2) Team Portal Sidebar Menu ("Certificate & Poster"): Team-scoped winners for instant HD PNG/PDF download & WhatsApp Status share
// 3) Public Portal ("Certificate & Poster" Button & Search Hub): Students & Parents search by Adm No / Name / Team / Program,
//    optional local photo picker for posters, Status (9:16) / Square (1:1) / Portrait (4:5) & A4 Certificate downloads + Native Share!
(function () {
  if (window.__cpsModuleLoaded) return;
  window.__cpsModuleLoaded = true;

  const path = window.location.pathname.toLowerCase();
  const isAdminPage = path.includes('admin');
  const isTeamPage = path.includes('team') && !isAdminPage;
  const isPublicPage = !isAdminPage && !isTeamPage;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const STORAGE_BUCKET = 'fest-gallery';
  const RT_CHANNEL = 'fest-cert-poster-sync-v1';
  const BC_NAME = 'fest_cps_bc_v1';

  const SIDEBAR_ACTIVE_CLASSES = [
    'active', 'asb-active', 'tab-active', 'active-tab', 'is-active', 'selected',
    'bg-indigo-600', 'bg-purple-600', 'bg-violet-600', 'bg-emerald-600', 'bg-blue-600', 'text-white'
  ];

  let bc = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') bc = new BroadcastChannel(BC_NAME);
  } catch (_) {}

  const DEFAULT_CFG = {
    enableCertPublic: true,
    enableCertTeam: true,
    enablePosterPublic: true,
    enablePosterTeam: true,
    allowUserThemePick: true,
    allowLocalPhotoOverride: true,
    adminPreviewUnpublished: true,
    // Eligibility Rules
    certPositions: ['1', '2', '3'],
    certGrades: ['A+', 'A', 'B'],
    posterPositions: ['1', '2', '3'],
    posterGrades: ['A+', 'A'],
    // Branding
    orgName: '',
    festTitleOverride: '',
    eventMeta: '',
    logoUrl: '',
    // Certificate Design
    certTemplate: 'royal_gold', // royal_gold | emerald | midnight_gold | modern_blue | burgundy
    certBgUrl: '',
    certHeading: 'CERTIFICATE OF MERIT',
    certSubHeading: 'PROUDLY PRESENTED TO',
    certBodyTemplate: 'for securing {achievement} in {item} ({category}) representing {team} at {fest}.',
    certShowPhoto: true,
    certShowAdmNo: true,
    certShowVerifyCode: true,
    sig1Name: 'General Convener',
    sig1Title: 'Fest Committee',
    sig1Img: '',
    sig2Name: 'Principal / Patron',
    sig2Title: 'Organizing Board',
    sig2Img: '',
    // Poster Design
    posterTemplate: 'royal_purple', // royal_purple | emerald_champ | crimson_gold | midnight_neon | ivory_navy
    posterBgUrl: '',
    posterTagline: 'HEARTY CONGRATULATIONS!',
    posterFooter: '',
    posterShowPhoto: true,
    posterShowTeam: true,
    posterShowAdmNo: true
  };

  const CERT_THEMES = {
    royal_gold: {
      name: 'Royal Gold Classic',
      bg1: '#fffdf7', bg2: '#fef7e6',
      borderOuter: '#9a6b16', borderInner: '#d4af37',
      accent: '#7c2d12', title: '#1e1b4b', text: '#1f2937', muted: '#6b7280',
      badgeBg: '#9a6b16', badgeFg: '#ffffff', ribbon: '#b45309', dark: false
    },
    emerald: {
      name: 'Emerald Prestige',
      bg1: '#f4fdf8', bg2: '#e6f7ee',
      borderOuter: '#065f46', borderInner: '#10b981',
      accent: '#047857', title: '#064e3b', text: '#0f172a', muted: '#475569',
      badgeBg: '#059669', badgeFg: '#ffffff', ribbon: '#047857', dark: false
    },
    midnight_gold: {
      name: 'Midnight Velvet Gold',
      bg1: '#0b1120', bg2: '#172554',
      borderOuter: '#d4af37', borderInner: '#f59e0b',
      accent: '#fbbf24', title: '#fef3c7', text: '#f8fafc', muted: '#cbd5e1',
      badgeBg: '#d97706', badgeFg: '#ffffff', ribbon: '#eab308', dark: true
    },
    modern_blue: {
      name: 'Modern Royal Blue',
      bg1: '#f8fbff', bg2: '#eaf2ff',
      borderOuter: '#1e3a8a', borderInner: '#3b82f6',
      accent: '#1d4ed8', title: '#1e3a8a', text: '#0f172a', muted: '#475569',
      badgeBg: '#2563eb', badgeFg: '#ffffff', ribbon: '#1d4ed8', dark: false
    },
    burgundy: {
      name: 'Festive Burgundy Gold',
      bg1: '#fff9f9', bg2: '#fceef0',
      borderOuter: '#881337', borderInner: '#e11d48',
      accent: '#9f1239', title: '#4c0519', text: '#1f2937', muted: '#64748b',
      badgeBg: '#be123c', badgeFg: '#ffffff', ribbon: '#9f1239', dark: false
    }
  };

  const POSTER_THEMES = {
    royal_purple: {
      name: 'Royal Purple & Gold',
      bg1: '#1e1b4b', bg2: '#4c1d95', bg3: '#0f172a',
      gold: '#fbbf24', goldSoft: '#fde68a', cardBg: 'rgba(15, 23, 42, 0.72)',
      text: '#ffffff', muted: '#cbd5e1', pillBg: '#d97706', pillFg: '#ffffff'
    },
    emerald_champ: {
      name: 'Emerald Champion',
      bg1: '#022c22', bg2: '#065f46', bg3: '#064e3b',
      gold: '#34d399', goldSoft: '#a7f3d0', cardBg: 'rgba(2, 44, 34, 0.75)',
      text: '#ffffff', muted: '#d1fae5', pillBg: '#10b981', pillFg: '#022c22'
    },
    crimson_gold: {
      name: 'Crimson Celebration',
      bg1: '#450a0a', bg2: '#991b1b', bg3: '#1c1917',
      gold: '#facc15', goldSoft: '#fef08a', cardBg: 'rgba(28, 25, 23, 0.74)',
      text: '#ffffff', muted: '#fecaca', pillBg: '#eab308', pillFg: '#1c1917'
    },
    midnight_neon: {
      name: 'Midnight Sapphire Gold',
      bg1: '#020617', bg2: '#0f172a', bg3: '#1e3a8a',
      gold: '#38bdf8', goldSoft: '#bae6fd', cardBg: 'rgba(15, 23, 42, 0.78)',
      text: '#ffffff', muted: '#cbd5e1', pillBg: '#0284c7', pillFg: '#ffffff'
    },
    ivory_navy: {
      name: 'Classic Ivory & Navy',
      bg1: '#fffdf7', bg2: '#f1f5f9', bg3: '#e2e8f0',
      gold: '#b45309', goldSoft: '#d97706', cardBg: 'rgba(255, 255, 255, 0.92)',
      text: '#0f172a', muted: '#475569', pillBg: '#1e3a8a', pillFg: '#ffffff', isLight: true
    }
  };

  const st = {
    cfg: Object.assign({}, DEFAULT_CFG),
    fest: null,
    teams: [],
    categories: [],
    items: [],
    participants: [],
    results: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    partsById: {},
    winners: [],
    loaded: false,
    loading: false,
    // Navigation state
    adminActive: false,
    adminSubTab: 'settings', // 'settings' | 'winners'
    teamActive: false,
    activeTeamId: '',
    // Filter state
    search: '',
    filterTeam: '',
    filterCat: '',
    filterProg: '',
    filterPos: '',
    filterGrade: '',
    rtChannel: null
  };

  const imgCache = new Map();

  // =========================================================
  // 1. HELPERS & DATA NORMALIZERS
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

  async function fetchAllTable(tableName, orderCol = null) {
    try {
      if (typeof db !== 'undefined' && db && typeof db.from === 'function') {
        const all = [];
        const pageSize = 1000;
        for (let from = 0; from < 10000; from += pageSize) {
          let q = db.from(tableName).select('*');
          if (orderCol) q = q.order(orderCol, { ascending: true });
          const { data, error } = await q.range(from, from + pageSize - 1);
          if (error) break;
          if (!Array.isArray(data) || data.length === 0) break;
          all.push(...data);
          if (data.length < pageSize) break;
        }
        if (all.length > 0) return all;
      }
    } catch (_) {}

    const { baseUrl, apiKey } = getSupaCreds();
    if (!baseUrl || !apiKey) return [];
    try {
      const token = isAdminPage ? await getAuthBearer() : apiKey;
      const ord = orderCol ? `&order=${encodeURIComponent(orderCol)}.asc` : '';
      const res = await window.fetch(`${baseUrl}/rest/v1/${tableName}?select=*${ord}`, {
        cache: 'no-store',
        headers: { apikey: apiKey, Authorization: 'Bearer ' + (token || apiKey) }
      });
      if (res.ok) {
        const j = await res.json();
        return Array.isArray(j) ? j : [];
      }
    } catch (_) {}
    return [];
  }

  async function restWrite(endpoint, method, body) {
    const { baseUrl, apiKey } = getSupaCreds();
    if (!baseUrl || !apiKey) return { ok: false, error: 'Supabase not initialized' };
    const token = await getAuthBearer();
    const res = await window.fetch(`${baseUrl}/rest/v1/${endpoint}`, {
      method,
      cache: 'no-store',
      headers: {
        apikey: apiKey,
        Authorization: 'Bearer ' + (token || apiKey),
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation'
      },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      let err = '';
      try { err = await res.text(); } catch (_) {}
      return { ok: false, error: err || `HTTP ${res.status}` };
    }
    return { ok: true };
  }

  function getAdmNo(p) {
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
  }

  function getStudentPhoto(p) {
    if (!p) return '';
    return String(p.photo_url || p.photo || p.avatar_url || '').trim();
  }

  function getStudentClass(p) {
    if (!p) return '';
    return String(p.class_name || p.student_class || p.class || p.std || p.division || '').trim();
  }

  function normPosition(r) {
    const raw = String(r.position ?? r.rank ?? r.place ?? r.prize ?? '').trim().toLowerCase();
    if (!raw || raw === '0' || raw === '-' || raw === 'none' || raw === 'nil') return '';
    if (raw === '1' || raw.startsWith('1st') || raw === 'first') return '1';
    if (raw === '2' || raw.startsWith('2nd') || raw === 'second') return '2';
    if (raw === '3' || raw.startsWith('3rd') || raw === 'third') return '3';
    const num = raw.match(/^(\d+)/);
    return num ? num[1] : '';
  }

  function formatPositionLabel(pos) {
    if (pos === '1') return 'FIRST PLACE';
    if (pos === '2') return 'SECOND PLACE';
    if (pos === '3') return 'THIRD PLACE';
    return pos ? `${pos}TH PLACE` : '';
  }

  function formatPositionShort(pos) {
    if (pos === '1') return '1st';
    if (pos === '2') return '2nd';
    if (pos === '3') return '3rd';
    return pos ? `${pos}th` : '';
  }

  function normGrade(r) {
    const raw = String(r.grade ?? r.grade_letter ?? r.grade_name ?? '').trim().toUpperCase();
    if (!raw || raw === '-' || raw === 'NONE' || raw === 'NIL' || raw === 'NO GRADE' || raw === 'N/A') return '';
    return raw.replace(/\s*GRADE$/i, '').trim();
  }

  function isResultRowPublished(r, item) {
    // Explicit false / draft checks on result row
    if (r.is_published === false || r.published === false) return false;
    const rSt = String(r.status || '').trim().toLowerCase();
    if (rSt && ['draft', 'pending', 'unpublished', 'hidden', 'review'].includes(rSt)) return false;

    // Explicit true on result row overrides item fallback
    if (r.is_published === true || r.published === true || rSt === 'published' || rSt === 'approved') return true;

    // Check item-level publication flags if present
    if (item) {
      if (item.result_published === false || item.is_published === false || item.published === false) return false;
      const iSt = String(item.result_status || '').trim().toLowerCase();
      if (iSt && ['draft', 'pending', 'unpublished', 'hidden'].includes(iSt)) return false;
    }
    return true;
  }

  function getFestBrand() {
    const f = st.fest || {};
    let b = null;
    if (typeof window.getFestBranding === 'function') {
      try { b = window.getFestBranding(activeWing); } catch (_) {}
    }
    const baseName = isSports
      ? (f.sports_name || f.name || (b && b.name) || 'SPORTS MEET')
      : (f.name || (b && b.name) || 'ARTS FEST');
    const venueYear = [f.venue || (b && b.venue) || '', f.year || (b && b.year) || ''].filter(Boolean).join(' • ');
    const defaultLogo = isSports
      ? (f.sports_logo || (b && b.logo) || '')
      : (f.arts_logo || f.logo_url || (b && b.logo) || '');

    return {
      orgName: (st.cfg.orgName || f.institution || f.college_name || f.venue || '').trim(),
      festName: (st.cfg.festTitleOverride || baseName || 'ARTS FEST').trim(),
      eventMeta: (st.cfg.eventMeta || venueYear || '').trim(),
      logoUrl: (st.cfg.logoUrl || defaultLogo || '').trim()
    };
  }

  function isEligibleFor(winner, kind) {
    const posList = kind === 'cert' ? (st.cfg.certPositions || []) : (st.cfg.posterPositions || []);
    const grdList = kind === 'cert' ? (st.cfg.certGrades || []) : (st.cfg.posterGrades || []);

    const posMatch = winner.pos && posList.includes(winner.pos);
    const grdMatch = winner.grade && (grdList.includes('ANY') || grdList.includes(winner.grade));
    return Boolean(posMatch || grdMatch);
  }

  function buildAchievementText(w) {
    const parts = [];
    if (w.pos) parts.push(formatPositionLabel(w.pos));
    if (w.grade) parts.push(`GRADE ${w.grade}`);
    return parts.join(' WITH ') || 'MERIT RECOGNITION';
  }

  function makeVerifyCode(w) {
    const raw = `${w.id || ''}-${w.admNo || 'T'}-${w.itemCode || w.itemId || ''}`;
    let hash = 0;
    for (let i = 0; i < raw.length; i++) hash = ((hash << 5) - hash + raw.charCodeAt(i)) | 0;
    return `CERT-${Math.abs(hash).toString(36).toUpperCase().slice(0, 6).padStart(6, '0')}`;
  }

  function safeFilename(base, ext) {
    const clean = String(base || 'Fest_Award').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'Fest_Award';
    return `${clean}.${ext}`;
  }

  // Lazy-load jsPDF for direct 1-click PDF download
  async function ensureJsPDF() {
    if (window.jspdf && window.jspdf.jsPDF) return window.jspdf.jsPDF;
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js';
      s.onload = resolve;
      s.onerror = () => reject(new Error('Could not load PDF library.'));
      document.head.appendChild(s);
    });
    return window.jspdf.jsPDF;
  }

  // Upload helper for Admin Logo / Signatures / Custom Backgrounds
  async function uploadAssetFile(file, prefix) {
    if (!file) return '';
    // Resize large assets nicely for fast canvas rendering
    const imgUrl = URL.createObjectURL(file);
    let outBlob = file;
    let ext = 'png';
    let mime = 'image/png';
    try {
      const img = await new Promise((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = () => rej(new Error('Invalid image'));
        i.src = imgUrl;
      });
      const maxDim = prefix.includes('bg') ? 2200 : 800;
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      if (Math.max(w, h) > maxDim) {
        const r = maxDim / Math.max(w, h);
        w = Math.round(w * r);
        h = Math.round(h * r);
      }
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      const isBg = prefix.includes('bg');
      mime = isBg ? 'image/jpeg' : 'image/png';
      ext = isBg ? 'jpg' : 'png';
      outBlob = await new Promise(res => c.toBlob(b => res(b || file), mime, isBg ? 0.88 : undefined));
    } finally {
      URL.revokeObjectURL(imgUrl);
    }

    const storagePath = `cert-assets/${prefix}_${Date.now()}.${ext}`;
    try {
      if (typeof db !== 'undefined' && db && db.storage) {
        const { error } = await db.storage.from(STORAGE_BUCKET).upload(storagePath, outBlob, {
          contentType: mime, cacheControl: '31536000', upsert: true
        });
        if (!error) {
          const pub = db.storage.from(STORAGE_BUCKET).getPublicUrl(storagePath);
          if (pub && pub.data && pub.data.publicUrl) return pub.data.publicUrl;
        }
      }
    } catch (_) {}

    // Guaranteed fallback to Data URL
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.onerror = () => reject(new Error('Failed to read image'));
      r.readAsDataURL(outBlob);
    });
  }

  // CORS-Safe Image Loader for HTML5 Canvas
  async function loadCanvasImage(url) {
    const clean = String(url || '').trim();
    if (!clean) return null;
    if (imgCache.has(clean)) return imgCache.get(clean);

    const loadDirect = src => new Promise((resolve, reject) => {
      const img = new Image();
      if (!src.startsWith('data:') && !src.startsWith('blob:')) img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('img load err'));
      img.src = src;
    });

    try {
      const img = await loadDirect(clean);
      imgCache.set(clean, img);
      return img;
    } catch (_) {
      // Fallback: fetch as blob to bypass restrictive header caching
      try {
        const r = await window.fetch(clean, { mode: 'cors' });
        if (r.ok) {
          const blob = await r.blob();
          const bUrl = URL.createObjectURL(blob);
          const img = await loadDirect(bUrl);
          imgCache.set(clean, img);
          return img;
        }
      } catch (_) {}
      return null;
    }
  }

  // =========================================================
  // 2. DATA LOADER & REALTIME SYNC
  // =========================================================
  function buildWinnersList() {
    const list = [];
    const allowUnpub = isAdminPage && Boolean(st.cfg.adminPreviewUnpublished);

    st.results.forEach(r => {
      if (!r) return;
      const item = st.itemsById[String(r.item_id ?? r.program_id)] || null;
      if (!item) return;

      const published = isResultRowPublished(r, item);
      if (!published && !allowUnpub) return;

      const pos = normPosition(r);
      const grade = normGrade(r);
      if (!pos && !grade) return;

      const p = st.partsById[String(r.participant_id ?? r.student_id)] || null;
      const tid = String(r.team_id || (p && p.team_id) || '');
      const team = st.teamsById[tid] || null;
      const cat = st.catsById[String((p && p.category_id) || item.category_id)] || null;

      const studentName = p
        ? String(p.name || '').trim()
        : String(r.participant_name || r.student_name || (team ? `${team.name} Team` : 'Winner')).trim();

      const wObj = {
        id: String(r.id || `${item.id}_${tid}_${p ? p.id : 'grp'}_${pos}_${grade}`),
        raw: r,
        published,
        pos,
        posLabel: formatPositionLabel(pos),
        posShort: formatPositionShort(pos),
        grade,
        points: Number(r.points ?? r.total_points ?? r.score ?? 0) || 0,
        itemId: String(item.id),
        itemName: String(item.name || '').trim(),
        itemCode: String(item.item_code || '').trim(),
        stageType: String(item.stage_type || 'Stage').trim(),
        catId: cat ? String(cat.id) : '',
        catName: cat ? String(cat.name || '').trim() : '',
        teamId: tid,
        teamName: team ? String(team.name || '').trim() : '—',
        teamCode: team ? String(team.code || '').trim() : '',
        teamColor: (team && team.color) || '#4f46e5',
        partId: p ? String(p.id) : '',
        admNo: p ? getAdmNo(p) : '',
        studentName,
        stuClass: p ? getStudentClass(p) : '',
        photoUrl: p ? getStudentPhoto(p) : '',
        isGroupWin: !p || Boolean(item.is_group)
      };

      const certOk = isEligibleFor(wObj, 'cert');
      const posterOk = isEligibleFor(wObj, 'poster');
      if (!certOk && !posterOk) return;

      wObj.canCert = certOk;
      wObj.canPoster = posterOk;
      list.push(wObj);
    });

    // Sort: 1st -> 2nd -> 3rd -> Grade A+ -> A -> B -> Program Name
    const posRank = p => (p ? parseInt(p, 10) : 99);
    list.sort((a, b) =>
      posRank(a.pos) - posRank(b.pos) ||
      String(a.grade || 'Z').localeCompare(String(b.grade || 'Z')) ||
      a.itemName.localeCompare(b.itemName) ||
      a.studentName.localeCompare(b.studentName)
    );
    st.winners = list;
  }

  function detectTeamPortalActiveTeam() {
    if (!isTeamPage || !st.teams.length) return '';
    const pwd = document.querySelector('input[type="password"]');
    if (pwd && pwd.offsetParent !== null) return '';

    if (typeof window.fpDetectActiveTeam === 'function') {
      try {
        const hit = window.fpDetectActiveTeam(st.teams);
        if (hit && hit.id) return String(hit.id);
      } catch (_) {}
    }
    const direct =
      window.__FP_ACTIVE_TEAM_ID ||
      sessionStorage.getItem('rac_active_team_id') ||
      sessionStorage.getItem('team_id') ||
      sessionStorage.getItem('active_team_id') ||
      localStorage.getItem('rac_active_team_id');
    if (direct) return String(direct);

    const bodyText = String((document.body && document.body.innerText) || '');
    const cm = bodyText.match(/Code:\s*([A-Za-z0-9_-]{2,20})/i);
    if (cm && cm[1]) {
      const hit = st.teams.find(t => String(t.code || '').trim().toLowerCase() === cm[1].trim().toLowerCase());
      if (hit) return String(hit.id);
    }
    return '';
  }

  async function loadAllData(force = false) {
    if (st.loading && !force) return;
    st.loading = true;
    try {
      const [cfgArr, festArr, teams, cats, allItems, parts, results] = await Promise.all([
        fetchAllTable('fest_cert_poster_settings'),
        fetchAllTable('fest_settings'),
        fetchAllTable('teams', 'name'),
        fetchAllTable('categories', 'name'),
        fetchAllTable('items', 'name'),
        fetchAllTable('participants'),
        fetchAllTable('results')
      ]);

      const dbCfg = (Array.isArray(cfgArr) && cfgArr[0] && cfgArr[0].config) || {};
      st.cfg = Object.assign({}, DEFAULT_CFG, dbCfg);
      st.fest = (Array.isArray(festArr) && festArr[0]) || null;
      st.teams = Array.isArray(teams) ? teams : [];
      st.categories = Array.isArray(cats) ? cats : [];
      st.items = (Array.isArray(allItems) ? allItems : []).filter(it => {
        const w = String(it.wing || 'Arts').trim().toLowerCase();
        return isSports ? w === 'sports' : (w === '' || w === 'arts');
      });
      st.participants = Array.isArray(parts) ? parts : [];
      st.results = Array.isArray(results) ? results : [];

      st.teamsById = {};
      st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });
      st.catsById = {};
      st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
      st.itemsById = {};
      st.items.forEach(it => { st.itemsById[String(it.id)] = it; });
      st.partsById = {};
      st.participants.forEach(p => { st.partsById[String(p.id)] = p; });

      buildWinnersList();
      st.loaded = true;

      if (isAdminPage) {
        ensureAdminNavButton();
        if (st.adminActive) renderAdminSection();
      } else if (isTeamPage) {
        st.activeTeamId = detectTeamPortalActiveTeam();
        ensureTeamNavButton();
        if (st.teamActive) renderTeamPortalSection();
      } else if (isPublicPage) {
        mountPublicEntryPoints();
      }
    } finally {
      st.loading = false;
    }
  }

  function connectRealtime() {
    if (st.rtChannel || typeof db === 'undefined' || !db || typeof db.channel !== 'function') return;
    try {
      st.rtChannel = db
        .channel(RT_CHANNEL, { config: { broadcast: { self: false } } })
        .on('broadcast', { event: 'cps_updated' }, () => loadAllData(true))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'fest_cert_poster_settings' }, () => loadAllData(true))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'results' }, () => loadAllData(true))
        .subscribe(status => {
          if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            st.rtChannel = null;
            setTimeout(connectRealtime, 3000);
          }
        });
    } catch (_) {}
  }

  function broadcastSettingsSaved() {
    const payload = { ts: Date.now() };
    try { if (bc) bc.postMessage(payload); } catch (_) {}
    if (st.rtChannel) {
      try { st.rtChannel.send({ type: 'broadcast', event: 'cps_updated', payload }); } catch (_) {}
    }
  }
  if (bc) bc.onmessage = () => loadAllData(true);

  // =========================================================
  // 3. HIGH-RESOLUTION CANVAS RENDERERS (CERTIFICATE & POSTER)
  // =========================================================
  function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 4) {
    const words = String(text || '').split(/\s+/);
    const lines = [];
    let current = '';
    for (let i = 0; i < words.length; i++) {
      const test = current ? `${current} ${words[i]}` : words[i];
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = words[i];
        if (lines.length >= maxLines - 1) {
          const rest = words.slice(i).join(' ');
          lines.push(rest);
          current = '';
          break;
        }
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
    lines.forEach((ln, idx) => ctx.fillText(ln, x, y + idx * lineHeight));
    return lines.length;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawCircularPhoto(ctx, img, cx, cy, radius, ringColor, fallbackText, fallbackBg) {
    ctx.save();
    // Outer metallic ring
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 10, 0, Math.PI * 2);
    ctx.fillStyle = ringColor;
    ctx.fill();

    // Inner clip circle
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();

    if (img) {
      const scale = Math.max((radius * 2) / img.width, (radius * 2) / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
    } else {
      ctx.fillStyle = fallbackBg || '#312e81';
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.round(radius * 0.72)}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(fallbackText || '🏆', cx, cy + 4);
    }
    ctx.restore();
  }

  // A. RENDER A4 LANDSCAPE CERTIFICATE (2400 x 1700 HD)
  async function renderCertificateCanvas(canvas, winner, opts = {}) {
    const W = 2400;
    const H = 1700;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const brand = getFestBrand();
    const themeKey = opts.themeKey || st.cfg.certTemplate || 'royal_gold';
    const th = CERT_THEMES[themeKey] || CERT_THEMES.royal_gold;

    const [bgImg, logoImg, stuImg, sig1Img, sig2Img] = await Promise.all([
      loadCanvasImage(st.cfg.certBgUrl),
      loadCanvasImage(brand.logoUrl),
      st.cfg.certShowPhoto ? loadCanvasImage(opts.localPhotoUrl || winner.photoUrl) : Promise.resolve(null),
      loadCanvasImage(st.cfg.sig1Img),
      loadCanvasImage(st.cfg.sig2Img)
    ]);

    // 1. Background
    if (bgImg) {
      ctx.drawImage(bgImg, 0, 0, W, H);
    } else {
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, th.bg1);
      grad.addColorStop(1, th.bg2);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // Subtle watermark pattern in center
      ctx.save();
      ctx.globalAlpha = th.dark ? 0.045 : 0.05;
      ctx.strokeStyle = th.borderInner;
      ctx.lineWidth = 4;
      for (let r = 240; r <= 680; r += 110) {
        ctx.beginPath();
        ctx.arc(W / 2, H / 2, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Ornate Double Frame
      ctx.strokeStyle = th.borderOuter;
      ctx.lineWidth = 18;
      ctx.strokeRect(52, 52, W - 104, H - 104);

      ctx.strokeStyle = th.borderInner;
      ctx.lineWidth = 5;
      ctx.strokeRect(82, 82, W - 164, H - 164);

      // Decorative Corner Brackets
      const drawCorner = (x, y, dx, dy) => {
        ctx.fillStyle = th.borderOuter;
        ctx.fillRect(x, y, dx * 95, dy * 12);
        ctx.fillRect(x, y, dx * 12, dy * 95);
        ctx.fillStyle = th.borderInner;
        ctx.beginPath();
        ctx.arc(x + dx * 36, y + dy * 36, 11, 0, Math.PI * 2);
        ctx.fill();
      };
      drawCorner(94, 94, 1, 1);
      drawCorner(W - 94, 94, -1, 1);
      drawCorner(94, H - 94, 1, -1);
      drawCorner(W - 94, H - 94, -1, -1);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 2. Top Logo & Institution / Fest Header
    let y = 175;
    if (logoImg) {
      const lh = 135;
      const lw = Math.min(280, (logoImg.width / logoImg.height) * lh);
      ctx.drawImage(logoImg, W / 2 - lw / 2, y - 45, lw, lh);
      y += 126;
    }

    if (brand.orgName) {
      ctx.fillStyle = th.muted;
      ctx.font = '800 32px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(brand.orgName.toUpperCase(), W / 2, y);
      y += 52;
    }

    ctx.fillStyle = th.accent;
    ctx.font = '900 54px "Outfit", "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(brand.festName.toUpperCase(), W / 2, y);
    y += 46;

    if (brand.eventMeta) {
      ctx.fillStyle = th.muted;
      ctx.font = '700 26px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(brand.eventMeta, W / 2, y);
      y += 52;
    } else {
      y += 28;
    }

    // 3. Certificate Heading + Gold Divider
    ctx.fillStyle = th.title;
    ctx.font = '900 84px Georgia, "Times New Roman", serif';
    ctx.fillText((st.cfg.certHeading || 'CERTIFICATE OF MERIT').toUpperCase(), W / 2, y + 20);
    y += 84;

    // Gold divider line
    const lineGrad = ctx.createLinearGradient(W / 2 - 360, y, W / 2 + 360, y);
    lineGrad.addColorStop(0, 'transparent');
    lineGrad.addColorStop(0.5, th.borderInner);
    lineGrad.addColorStop(1, 'transparent');
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 360, y);
    ctx.lineTo(W / 2 + 360, y);
    ctx.stroke();
    y += 54;

    // 4. Optional Student Photo on Right Side (if enabled & available)
    if (st.cfg.certShowPhoto && stuImg) {
      drawCircularPhoto(ctx, stuImg, W - 300, 620, 122, th.borderInner, '', th.badgeBg);
    }

    // 5. Presented To & Student Name
    ctx.fillStyle = th.muted;
    ctx.font = '800 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText((st.cfg.certSubHeading || 'PROUDLY PRESENTED TO').toUpperCase(), W / 2, y);
    y += 96;

    ctx.fillStyle = th.title;
    const nameLen = winner.studentName.length;
    const nameFont = nameLen > 24 ? 72 : (nameLen > 18 ? 84 : 96);
    ctx.font = `900 ${nameFont}px Georgia, "Times New Roman", serif`;
    ctx.fillText(winner.studentName.toUpperCase(), W / 2, y);
    y += 54;

    // Adm No & Team Subtitle
    const subParts = [];
    if (st.cfg.certShowAdmNo && winner.admNo) subParts.push(`Adm No: #${winner.admNo}`);
    if (winner.teamName && winner.teamName !== '—') subParts.push(`Team: ${winner.teamName}`);
    if (winner.catName) subParts.push(`Category: ${winner.catName}`);
    if (subParts.length) {
      ctx.fillStyle = th.accent;
      ctx.font = '800 32px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(subParts.join('   •   '), W / 2, y);
      y += 66;
    } else {
      y += 30;
    }

    // 6. Achievement Ribbon Badge (Position + Grade)
    const achText = buildAchievementText(winner);
    ctx.font = '900 36px "Plus Jakarta Sans", system-ui, sans-serif';
    const badgeW = Math.max(520, Math.min(1300, ctx.measureText(achText).width + 130));
    const badgeH = 74;
    drawRoundedRect(ctx, W / 2 - badgeW / 2, y - badgeH / 2, badgeW, badgeH, 37);
    ctx.fillStyle = th.badgeBg;
    ctx.fill();
    ctx.fillStyle = th.badgeFg;
    ctx.fillText(`🏆  ${achText}  🏆`, W / 2, y + 2);
    y += 88;

    // 7. Body Statement
    const template = st.cfg.certBodyTemplate || DEFAULT_CFG.certBodyTemplate;
    const bodyStr = template
      .replace(/\{name\}/gi, winner.studentName)
      .replace(/\{achievement\}/gi, achText)
      .replace(/\{position\}/gi, winner.posLabel || 'Merit')
      .replace(/\{grade\}/gi, winner.grade ? `Grade ${winner.grade}` : '')
      .replace(/\{item\}/gi, winner.itemName)
      .replace(/\{category\}/gi, winner.catName || activeWing)
      .replace(/\{team\}/gi, winner.teamName)
      .replace(/\{fest\}/gi, brand.festName);

    ctx.fillStyle = th.text;
    ctx.font = '600 36px "Plus Jakarta Sans", "Noto Sans Malayalam", system-ui, sans-serif';
    drawWrappedText(ctx, bodyStr, W / 2, y, W - 440, 52, 3);

    // 8. Official Seal & Two Signatures at Bottom
    const sigY = H - 235;
    const drawSigBlock = (cx, name, title, sigImg) => {
      if (sigImg) {
        const sh = 86;
        const sw = Math.min(260, (sigImg.width / sigImg.height) * sh);
        ctx.drawImage(sigImg, cx - sw / 2, sigY - 102, sw, sh);
      }
      ctx.strokeStyle = th.borderOuter;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - 210, sigY);
      ctx.lineTo(cx + 210, sigY);
      ctx.stroke();

      ctx.fillStyle = th.title;
      ctx.font = '800 30px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(name || '', cx, sigY + 38);

      ctx.fillStyle = th.muted;
      ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(title || '', cx, sigY + 72);
    };

    if (st.cfg.sig1Name || st.cfg.sig1Title || sig1Img) {
      drawSigBlock(520, st.cfg.sig1Name, st.cfg.sig1Title, sig1Img);
    }
    if (st.cfg.sig2Name || st.cfg.sig2Title || sig2Img) {
      drawSigBlock(W - 520, st.cfg.sig2Name, st.cfg.sig2Title, sig2Img);
    }

    // Center Gold Official Seal
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, sigY + 8, 78, 0, Math.PI * 2);
    ctx.fillStyle = th.badgeBg;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = th.borderInner;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 44px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(winner.posShort ? winner.posShort.toUpperCase() : (winner.grade || '★'), W / 2, sigY - 4);
    ctx.font = '800 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(winner.grade ? `GRADE ${winner.grade}` : 'OFFICIAL', W / 2, sigY + 36);
    ctx.restore();

    // Verification Code Footer
    if (st.cfg.certShowVerifyCode) {
      ctx.fillStyle = th.muted;
      ctx.font = '700 21px ui-monospace, monospace';
      ctx.fillText(`Verify ID: ${makeVerifyCode(winner)}  •  ${activeWing} Fest Official Digital Certificate`, W / 2, H - 108);
    }
  }

  // B. RENDER SOCIAL / WHATSAPP STATUS WINNER POSTER (9:16, 1:1, or 4:5 HD)
  async function renderPosterCanvas(canvas, winner, opts = {}) {
    const ratio = opts.ratio || '9:16'; // '9:16' | '1:1' | '4:5'
    const W = 1080;
    const H = ratio === '1:1' ? 1080 : (ratio === '4:5' ? 1350 : 1920);
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const brand = getFestBrand();
    const themeKey = opts.themeKey || st.cfg.posterTemplate || 'royal_purple';
    const th = POSTER_THEMES[themeKey] || POSTER_THEMES.royal_purple;

    const [bgImg, logoImg, stuImg] = await Promise.all([
      loadCanvasImage(st.cfg.posterBgUrl),
      loadCanvasImage(brand.logoUrl),
      st.cfg.posterShowPhoto ? loadCanvasImage(opts.localPhotoUrl || winner.photoUrl) : Promise.resolve(null)
    ]);

    // 1. Background
    if (bgImg) {
      const scale = Math.max(W / bgImg.width, H / bgImg.height);
      const dw = bgImg.width * scale;
      const dh = bgImg.height * scale;
      ctx.drawImage(bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
      // Soft readability overlay so text always pops clearly
      const ov = ctx.createLinearGradient(0, 0, 0, H);
      ov.addColorStop(0, 'rgba(2, 6, 23, 0.42)');
      ov.addColorStop(0.5, 'rgba(2, 6, 23, 0.25)');
      ov.addColorStop(1, 'rgba(2, 6, 23, 0.72)');
      ctx.fillStyle = ov;
      ctx.fillRect(0, 0, W, H);
    } else {
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, th.bg1);
      grad.addColorStop(0.55, th.bg2);
      grad.addColorStop(1, th.bg3);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // Decorative Celebration Glows
      const glow = ctx.createRadialGradient(W / 2, H * 0.36, 40, W / 2, H * 0.36, W * 0.58);
      glow.addColorStop(0, th.isLight ? 'rgba(217,119,6,0.16)' : 'rgba(251,191,36,0.22)');
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      // Subtle Sparkles
      ctx.save();
      ctx.fillStyle = th.goldSoft;
      const dots = [
        [120, 180, 6], [940, 210, 8], [170, 520, 5], [910, 610, 6],
        [140, H - 360, 7], [930, H - 410, 5], [240, 300, 4], [830, 340, 5]
      ];
      dots.forEach(([dx, dy, dr]) => {
        ctx.globalAlpha = 0.45;
        ctx.beginPath();
        ctx.arc(dx, dy, dr, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();

      // Elegant Poster Frame
      ctx.strokeStyle = th.gold;
      ctx.lineWidth = 6;
      drawRoundedRect(ctx, 34, 34, W - 68, H - 68, 36);
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const isSquare = ratio === '1:1';
    const isStatus = ratio === '9:16';

    // 2. Top Branding Header
    let y = isStatus ? 130 : (isSquare ? 84 : 102);
    if (logoImg) {
      const lh = isSquare ? 78 : 106;
      const lw = Math.min(240, (logoImg.width / logoImg.height) * lh);
      ctx.drawImage(logoImg, W / 2 - lw / 2, y - lh / 2, lw, lh);
      y += lh * 0.72;
    }

    ctx.fillStyle = th.gold;
    ctx.font = `900 ${isSquare ? 34 : 44}px "Outfit", "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(brand.festName.toUpperCase(), W / 2, y);
    y += isSquare ? 38 : 48;

    if (brand.orgName || brand.eventMeta) {
      ctx.fillStyle = th.muted;
      ctx.font = `700 ${isSquare ? 21 : 25}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillText([brand.orgName, brand.eventMeta].filter(Boolean).join(' • '), W / 2, y);
      y += isSquare ? 42 : 58;
    }

    // 3. Congratulations Banner Pill
    const tagText = (st.cfg.posterTagline || 'HEARTY CONGRATULATIONS!').toUpperCase();
    ctx.font = `900 ${isSquare ? 24 : 30}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const tagW = Math.min(W - 140, ctx.measureText(tagText).width + 86);
    const tagH = isSquare ? 50 : 62;
    drawRoundedRect(ctx, W / 2 - tagW / 2, y - tagH / 2, tagW, tagH, 31);
    ctx.fillStyle = th.pillBg;
    ctx.fill();
    ctx.fillStyle = th.pillFg;
    ctx.fillText(tagText, W / 2, y + 2);
    y += isStatus ? 160 : (isSquare ? 115 : 138);

    // 4. Student Photo Circle + Floating Rank/Grade Medal
    const photoR = isStatus ? 210 : (isSquare ? 132 : 165);
    const initials = winner.studentName.slice(0, 2).toUpperCase();
    drawCircularPhoto(ctx, stuImg, W / 2, y + photoR * 0.42, photoR, th.gold, initials, '#312e81');

    // Medal Circle overlapping bottom-right of photo
    const medalX = W / 2 + photoR * 0.74;
    const medalY = y + photoR * 0.42 + photoR * 0.72;
    const medalR = isSquare ? 54 : 70;
    ctx.save();
    ctx.beginPath();
    ctx.arc(medalX, medalY, medalR, 0, Math.PI * 2);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = th.gold;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${isSquare ? 34 : 44}px "Outfit", sans-serif`;
    ctx.fillText(winner.posShort ? winner.posShort.toUpperCase() : (winner.grade || '★'), medalX, medalY - (winner.grade && winner.posShort ? 12 : 0));
    if (winner.grade && winner.posShort) {
      ctx.font = `900 ${isSquare ? 19 : 24}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#fef08a';
      ctx.fillText(`GR ${winner.grade}`, medalX, medalY + 26);
    }
    ctx.restore();

    y += photoR * 1.48 + (isStatus ? 75 : 46);

    // 5. Glass Details Card
    const cardPadX = 68;
    const cardW = W - cardPadX * 2;
    const cardH = isStatus ? 560 : (isSquare ? 345 : 445);
    drawRoundedRect(ctx, cardPadX, y, cardW, cardH, 34);
    ctx.fillStyle = th.cardBg;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = th.gold;
    ctx.stroke();

    let cy = y + (isStatus ? 84 : (isSquare ? 56 : 70));

    // Winner Name
    ctx.fillStyle = th.text;
    const nSize = winner.studentName.length > 20 ? (isSquare ? 42 : 52) : (isSquare ? 50 : 62);
    ctx.font = `900 ${nSize}px "Outfit", "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(winner.studentName.toUpperCase(), W / 2, cy);
    cy += isStatus ? 62 : (isSquare ? 42 : 50);

    // Team & Adm No Line
    const metaBits = [];
    if (st.cfg.posterShowTeam && winner.teamName && winner.teamName !== '—') metaBits.push(`🚩 ${winner.teamName}`);
    if (st.cfg.posterShowAdmNo && winner.admNo) metaBits.push(`#${winner.admNo}`);
    if (winner.catName) metaBits.push(winner.catName);
    if (metaBits.length) {
      ctx.fillStyle = th.goldSoft;
      ctx.font = `800 ${isSquare ? 24 : 30}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillText(metaBits.join('  •  '), W / 2, cy);
      cy += isStatus ? 82 : (isSquare ? 56 : 66);
    }

    // Achievement Highlight Strip
    const achTxt = buildAchievementText(winner);
    ctx.font = `900 ${isSquare ? 28 : 36}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const aw = Math.min(cardW - 70, Math.max(460, ctx.measureText(achTxt).width + 90));
    const ah = isSquare ? 56 : 70;
    drawRoundedRect(ctx, W / 2 - aw / 2, cy - ah / 2, aw, ah, 35);
    ctx.fillStyle = th.gold;
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.fillText(`🏆 ${achTxt}`, W / 2, cy + 2);
    cy += isStatus ? 92 : (isSquare ? 64 : 78);

    // Competition Item Name
    ctx.fillStyle = th.text;
    ctx.font = `900 ${isSquare ? 34 : 44}px "Outfit", "Plus Jakarta Sans", system-ui, sans-serif`;
    const itemDisplay = winner.itemCode ? `[${winner.itemCode}] ${winner.itemName}` : winner.itemName;
    const linesDrawn = drawWrappedText(ctx, itemDisplay.toUpperCase(), W / 2, cy, cardW - 90, isSquare ? 42 : 54, 2);
    cy += linesDrawn * (isSquare ? 42 : 54) + 12;

    if (winner.points > 0) {
      ctx.fillStyle = th.muted;
      ctx.font = `800 ${isSquare ? 22 : 26}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillText(`${activeWing} Fest • ${winner.stageType} • ${winner.points} Points`, W / 2, cy);
    }

    // 6. Footer Banner
    const footTxt = (st.cfg.posterFooter || `${brand.festName} Official Result Poster`).trim();
    ctx.fillStyle = th.muted;
    ctx.font = `700 ${isSquare ? 22 : 27}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(footTxt, W / 2, H - (isSquare ? 58 : 78));
  }

  // =========================================================
  // 4. INTERACTIVE STUDIO MODAL (DOWNLOAD / STATUS / SHARE / PRINT)
  // =========================================================
  function buildCongratsCaption(w) {
    const brand = getFestBrand();
    const lines = [
      `🏆 *CONGRATULATIONS ${w.studentName.toUpperCase()}!* 🎉`,
      `✨ Secured *${buildAchievementText(w)}*`,
      `🎭 Program: *${w.itemName}*${w.catName ? ` (${w.catName})` : ''}`,
      w.teamName && w.teamName !== '—' ? `🚩 Team: *${w.teamName}*` : '',
      w.admNo ? `🆔 Adm No: #${w.admNo}` : '',
      `🌟 *${brand.festName}*${brand.orgName ? ` — ${brand.orgName}` : ''}`
    ].filter(Boolean);
    return lines.join('\n');
  }

  function openWinnerStudioModal(winner, initialTab = null) {
    document.getElementById('cpsStudioModal')?.remove();
    injectStyles();

    const canCert = isAdminPage ? true : (winner.canCert && (isTeamPage ? st.cfg.enableCertTeam : st.cfg.enableCertPublic));
    const canPoster = isAdminPage ? true : (winner.canPoster && (isTeamPage ? st.cfg.enablePosterTeam : st.cfg.enablePosterPublic));

    let mode = initialTab || (canPoster ? 'poster' : 'cert');
    if (mode === 'cert' && !canCert && canPoster) mode = 'poster';
    if (mode === 'poster' && !canPoster && canCert) mode = 'cert';

    let posterRatio = '9:16';
    let certTheme = st.cfg.certTemplate || 'royal_gold';
    let posterTheme = st.cfg.posterTemplate || 'royal_purple';
    let localPhotoUrl = '';

    const wrap = document.createElement('div');
    wrap.id = 'cpsStudioModal';

    function renderModalShell() {
      const allowThemes = isAdminPage || Boolean(st.cfg.allowUserThemePick);
      const allowPhotoPick = isAdminPage || Boolean(st.cfg.allowLocalPhotoOverride);

      wrap.innerHTML = `
        <div class="cps-modal-box">
          <div class="cps-modal-head">
            <div>
              <h3 style="margin:0;font-size:18px;font-weight:900;">
                🏆 ${esc(winner.studentName)} — ${esc(winner.itemName)}
              </h3>
              <div style="font-size:12px;opacity:0.78;font-weight:700;margin-top:2px;">
                ${esc(buildAchievementText(winner))} • ${esc(winner.teamName)}${winner.catName ? ' • ' + esc(winner.catName) : ''}
              </div>
            </div>
            <button type="button" id="cpsModCloseX" class="cps-btn mini">✕ Close</button>
          </div>

          <div class="cps-modal-body">
            <!-- Left Controls -->
            <div class="cps-mod-controls">
              <div style="display:flex;gap:7px;">
                ${canPoster ? `<button type="button" class="cps-btn ${mode === 'poster' ? 'primary' : ''}" data-cps-mm="poster" style="flex:1;">🎨 Winner Poster</button>` : ''}
                ${canCert ? `<button type="button" class="cps-btn ${mode === 'cert' ? 'primary' : ''}" data-cps-mm="cert" style="flex:1;">🎓 Certificate</button>` : ''}
              </div>

              ${mode === 'poster' ? `
                <div>
                  <label class="cps-lbl">Poster Size / Aspect Ratio</label>
                  <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
                    <button type="button" class="cps-btn mini ${posterRatio === '9:16' ? 'primary' : ''}" data-cps-ratio="9:16">📱 Status 9:16</button>
                    <button type="button" class="cps-btn mini ${posterRatio === '1:1' ? 'primary' : ''}" data-cps-ratio="1:1">🟦 Square 1:1</button>
                    <button type="button" class="cps-btn mini ${posterRatio === '4:5' ? 'primary' : ''}" data-cps-ratio="4:5">🖼️ Post 4:5</button>
                  </div>
                </div>
              ` : ''}

              ${allowThemes ? `
                <div>
                  <label class="cps-lbl">${mode === 'cert' ? 'Certificate Design Theme' : 'Poster Color Theme'}</label>
                  <select id="cpsThemeSel" class="cps-sel">
                    ${Object.entries(mode === 'cert' ? CERT_THEMES : POSTER_THEMES).map(([k, v]) => `
                      <option value="${k}" ${(mode === 'cert' ? certTheme : posterTheme) === k ? 'selected' : ''}>${esc(v.name)}</option>
                    `).join('')}
                  </select>
                </div>
              ` : ''}

              ${allowPhotoPick ? `
                <div style="padding:10px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;" class="cps-soft-box">
                  <div style="font-size:11.5px;font-weight:800;margin-bottom:6px;">📷 Student Photo (Optional)</div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button type="button" id="cpsPickLocalPhotoBtn" class="cps-btn mini">📁 Add / Change Photo</button>
                    ${localPhotoUrl ? `<button type="button" id="cpsResetLocalPhotoBtn" class="cps-btn mini">↺ Reset</button>` : ''}
                  </div>
                  <input id="cpsLocalPhotoInp" type="file" accept="image/*" style="display:none;" />
                </div>
              ` : ''}

              <div style="display:flex;flex-direction:column;gap:8px;margin-top:4px;">
                <button type="button" id="cpsDlPngBtn" class="cps-btn primary">⬇️ Download HD PNG Image</button>
                <button type="button" id="cpsDlPdfBtn" class="cps-btn pdf">📄 Download Print-Ready PDF</button>
                <button type="button" id="cpsShareStatusBtn" class="cps-btn wa">📱 Share to WhatsApp / Status</button>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;">
                  <button type="button" id="cpsCopyImgBtn" class="cps-btn">🖼️ Copy Image</button>
                  <button type="button" id="cpsCopyTxtBtn" class="cps-btn">💬 Copy Caption</button>
                </div>
                <button type="button" id="cpsPrintBtn" class="cps-btn">🖨️ Direct Print</button>
              </div>

              <div id="cpsModStatus" style="font-size:11.5px;font-weight:800;color:#059669;min-height:16px;"></div>
            </div>

            <!-- Right HD Canvas Preview -->
            <div class="cps-mod-preview">
              <canvas id="cpsPreviewCanvas" class="cps-preview-canvas"></canvas>
            </div>
          </div>
        </div>
      `;

      bindStudioEvents();
      redrawPreview();
    }

    async function redrawPreview() {
      const canvas = document.getElementById('cpsPreviewCanvas');
      if (!canvas) return;
      if (mode === 'cert') {
        await renderCertificateCanvas(canvas, winner, { themeKey: certTheme, localPhotoUrl });
      } else {
        await renderPosterCanvas(canvas, winner, { ratio: posterRatio, themeKey: posterTheme, localPhotoUrl });
      }
    }

    function setStatus(msg) {
      const el = document.getElementById('cpsModStatus');
      if (el) el.textContent = msg;
    }

    function bindStudioEvents() {
      document.getElementById('cpsModCloseX').onclick = () => wrap.remove();

      wrap.querySelectorAll('[data-cps-mm]').forEach(b => {
        b.onclick = () => { mode = b.dataset.cpsMm; renderModalShell(); };
      });
      wrap.querySelectorAll('[data-cps-ratio]').forEach(b => {
        b.onclick = () => { posterRatio = b.dataset.cpsRatio; renderModalShell(); };
      });
      document.getElementById('cpsThemeSel')?.addEventListener('change', e => {
        if (mode === 'cert') certTheme = e.target.value;
        else posterTheme = e.target.value;
        redrawPreview();
      });

      const localInp = document.getElementById('cpsLocalPhotoInp');
      document.getElementById('cpsPickLocalPhotoBtn')?.addEventListener('click', () => localInp?.click());
      localInp?.addEventListener('change', e => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = () => { localPhotoUrl = String(r.result || ''); renderModalShell(); };
        r.readAsDataURL(f);
      });
      document.getElementById('cpsResetLocalPhotoBtn')?.addEventListener('click', () => {
        localPhotoUrl = '';
        renderModalShell();
      });

      // 1) Download HD PNG
      document.getElementById('cpsDlPngBtn').onclick = () => {
        const canvas = document.getElementById('cpsPreviewCanvas');
        if (!canvas) return;
        const fname = safeFilename(`${winner.studentName}_${winner.itemName}_${mode === 'cert' ? 'Certificate' : 'Poster_' + posterRatio}`, 'png');
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = fname;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setStatus(`✅ Downloaded ${fname}`);
        notify('✅ HD PNG downloaded!');
      };

      // 2) Download Print-Ready PDF
      document.getElementById('cpsDlPdfBtn').onclick = async e => {
        const btn = e.currentTarget;
        btn.disabled = true;
        setStatus('⏳ Generating print-ready PDF...');
        try {
          const JsPDF = await ensureJsPDF();
          const canvas = document.getElementById('cpsPreviewCanvas');
          const imgData = canvas.toDataURL('image/jpeg', 0.94);
          const orient = mode === 'cert' ? 'landscape' : 'portrait';
          const doc = new JsPDF({ orientation: orient, unit: 'mm', format: 'a4' });
          const pw = doc.internal.pageSize.getWidth();
          const ph = doc.internal.pageSize.getHeight();

          const imgRatio = canvas.width / canvas.height;
          const pageRatio = pw / ph;
          let dw = pw;
          let dh = ph;
          let ox = 0;
          let oy = 0;
          if (imgRatio > pageRatio) {
            dh = pw / imgRatio;
            oy = (ph - dh) / 2;
          } else {
            dw = ph * imgRatio;
            ox = (pw - dw) / 2;
          }
          doc.addImage(imgData, 'JPEG', ox, oy, dw, dh);
          const fname = safeFilename(`${winner.studentName}_${winner.itemName}_${mode === 'cert' ? 'Certificate' : 'Poster'}`, 'pdf');
          doc.save(fname);
          setStatus(`✅ PDF saved: ${fname}`);
          notify('✅ PDF downloaded!');
        } catch (err) {
          notify('PDF error: ' + err.message, true);
        } finally {
          btn.disabled = false;
        }
      };

      // 3) Share directly to WhatsApp / Status / Instagram
      document.getElementById('cpsShareStatusBtn').onclick = async () => {
        const canvas = document.getElementById('cpsPreviewCanvas');
        if (!canvas) return;
        const caption = buildCongratsCaption(winner);
        const fname = safeFilename(`${winner.studentName}_${mode === 'cert' ? 'Certificate' : 'Status_Poster'}`, 'png');

        const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
        const file = new File([blob], fname, { type: 'image/png' });

        // Mobile native share -> goes directly into WhatsApp Status / Instagram Story / Chats!
        if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ title: `${winner.studentName} — ${winner.itemName}`, text: caption, files: [file] });
            setStatus('✅ Shared successfully!');
            return;
          } catch (err) {
            if (err && err.name === 'AbortError') return;
          }
        }

        // Desktop fallback: download HD PNG + copy caption + open WhatsApp Web
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fname;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);

        try { await navigator.clipboard.writeText(caption); } catch (_) {}
        setStatus('✅ Image downloaded & caption copied! Attach it in WhatsApp now.');
        window.open(`https://wa.me/?text=${encodeURIComponent(caption)}`, '_blank');
      };

      // 4) Copy PNG Image directly to Clipboard
      document.getElementById('cpsCopyImgBtn').onclick = async () => {
        const canvas = document.getElementById('cpsPreviewCanvas');
        if (!canvas) return;
        try {
          if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
            const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            setStatus('✅ HD Image copied! Paste directly (Ctrl+V) in WhatsApp Web.');
            notify('✅ Image copied to clipboard!');
            return;
          }
          throw new Error('Clipboard image copy not supported in this browser');
        } catch (_) {
          notify('Use "Download HD PNG" on this browser.', false);
        }
      };

      // 5) Copy Congratulations Text
      document.getElementById('cpsCopyTxtBtn').onclick = async () => {
        const txt = buildCongratsCaption(winner);
        try { await navigator.clipboard.writeText(txt); } catch (_) {}
        setStatus('✅ Congratulatory caption copied!');
        notify('✅ Caption copied!');
      };

      // 6) Direct Print
      document.getElementById('cpsPrintBtn').onclick = () => {
        const canvas = document.getElementById('cpsPreviewCanvas');
        if (!canvas) return;
        const dataUrl = canvas.toDataURL('image/png');
        const orient = mode === 'cert' ? 'landscape' : 'portrait';
        const w = window.open('', '_blank');
        if (!w) { notify('Please allow pop-ups to print.', true); return; }
        w.document.write(`<!DOCTYPE html><html><head><title>Print ${esc(winner.studentName)}</title>
          <style>@page{size:A4 ${orient};margin:6mm;}body{margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;}img{max-width:100%;max-height:98vh;object-fit:contain;}</style>
          </head><body><img src="${dataUrl}" /><script>window.onload=function(){setTimeout(function(){window.print();},300);}<\/script></body></html>`);
        w.document.close();
      };
    }

    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.body.appendChild(wrap);
    renderModalShell();
  }

  // Admin Bulk Print Certificates for filtered winners
  async function adminBulkPrintCertificates(winnersList) {
    const eligible = winnersList.filter(w => w.canCert);
    if (!eligible.length) { notify('No eligible winners in the current filter.', true); return; }
    if (eligible.length > 40 && !confirm(`Generate a printable PDF sheet for ${eligible.length} certificates? This may take a few seconds.`)) return;

    notify(`⏳ Generating ${eligible.length} HD Certificates...`);
    const offCanvas = document.createElement('canvas');
    const images = [];
    for (const w of eligible) {
      await renderCertificateCanvas(offCanvas, w, { themeKey: st.cfg.certTemplate });
      images.push(offCanvas.toDataURL('image/jpeg', 0.9));
    }

    const win = window.open('', '_blank');
    if (!win) { notify('Please allow pop-ups to print bulk certificates.', true); return; }
    win.document.write(`<!DOCTYPE html><html><head><title>Bulk Certificates (${images.length})</title>
      <style>
        @page { size: A4 landscape; margin: 0; }
        body { margin: 0; background: #fff; }
        .pg { page-break-after: always; width: 100vw; height: 100vh; display: flex; align-items: center; justify-content: center; }
        .pg:last-child { page-break-after: auto; }
        img { width: 100%; height: 100%; object-fit: contain; }
      </style></head><body>
      ${images.map(src => `<div class="pg"><img src="${src}" /></div>`).join('')}
      <script>window.onload=function(){setTimeout(function(){window.print();},450);}<\/script>
      </body></html>`);
    win.document.close();
  }

  // =========================================================
  // 5. SHARED STYLES
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('cpsMainStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'cpsMainStyles';
      style.textContent = `
        [data-cp-hidden-section="1"] { display: none !important; }

        html body button[data-cps-pseudo-ico]::before { content: attr(data-cps-pseudo-ico) !important; }
        html body #cpAdminNavBtn,
        html body #cpTeamNavBtn {
          width: 100% !important;
          display: flex !important;
          align-items: center !important;
          justify-content: flex-start !important;
          box-sizing: border-box !important;
        }
        html body #cpAdminNavBtn.cps-sb-active,
        html body #cpTeamNavBtn.cps-sb-active {
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          box-shadow: 0 8px 20px -6px rgba(79, 70, 229, 0.5) !important;
        }
        html body[data-fest-wing="Sports"] #cpAdminNavBtn.cps-sb-active,
        html body[data-fest-wing="Sports"] #cpTeamNavBtn.cps-sb-active {
          background-image: linear-gradient(135deg, #059669 0%, #0d9488 100%) !important;
        }
        html body #cpAdminNavBtn.cps-sb-active *,
        html body #cpTeamNavBtn.cps-sb-active * {
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }

        .cps-wrap {
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
          color: #0f172a;
          margin: 8px 0 24px;
        }
        body.fest-dark .cps-wrap { color: #f8fafc; }
        .cps-card {
          background: #ffffff;
          border: 1.5px solid #e2e8f0;
          border-radius: 20px;
          padding: 18px 20px;
          margin-bottom: 16px;
          box-shadow: 0 10px 28px -20px rgba(15, 23, 42, 0.16);
        }
        body.fest-dark .cps-card { background: #0f172a; border-color: #334155; }
        body.fest-dark .cps-soft-box { background: #1e293b !important; border-color: #334155 !important; }

        .cps-title {
          margin: 0;
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 19px;
          font-weight: 900;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .cps-sub { margin: 3px 0 0; font-size: 12px; opacity: 0.76; font-weight: 600; }

        .cps-grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
        .cps-grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(195px, 1fr)); gap: 10px; }
        .cps-lbl {
          display: block;
          font-size: 10.8px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          opacity: 0.74;
          margin-bottom: 4px;
        }
        .cps-inp, .cps-sel, .cps-txt {
          width: 100% !important;
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 10px !important;
          padding: 7.5px 10px !important;
          font-size: 12.5px !important;
          font-weight: 700 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          outline: none;
          box-sizing: border-box;
          font-family: inherit;
        }
        body.fest-dark .cps-inp, body.fest-dark .cps-sel, body.fest-dark .cps-txt {
          background: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
        }

        .cps-chk-bar {
          display: flex;
          flex-wrap: wrap;
          gap: 12px;
          padding: 10px 12px;
          border-radius: 12px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          font-size: 12.5px;
          font-weight: 800;
        }
        body.fest-dark .cps-chk-bar { background: #1e293b; border-color: #334155; }
        .cps-chk-bar label { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }

        html body button.cps-btn[type="button"] {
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
        body.fest-dark button.cps-btn[type="button"] {
          background: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }
        html body button.cps-btn.primary[type="button"] {
          border-color: transparent !important;
          background: linear-gradient(135deg, #4f46e5, #7c3aed) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.cps-btn.pdf[type="button"] {
          border-color: transparent !important;
          background: linear-gradient(135deg, #e11d48, #be123c) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.cps-btn.wa[type="button"] {
          border-color: transparent !important;
          background: linear-gradient(135deg, #16a34a, #15803d) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.cps-btn.gold[type="button"] {
          border-color: transparent !important;
          background: linear-gradient(135deg, #d97706, #b45309) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.cps-btn.mini[type="button"] {
          padding: 5px 10px;
          font-size: 11px;
          border-radius: 8px;
        }

        /* Winners Cards Grid */
        .cps-win-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
          gap: 13px;
        }
        .cps-win-card {
          background: #ffffff;
          border: 1.5px solid #e2e8f0;
          border-radius: 16px;
          padding: 13px 14px;
          display: flex;
          flex-direction: column;
          gap: 9px;
        }
        body.fest-dark .cps-win-card { background: #0f172a; border-color: #334155; }
        .cps-av {
          width: 46px; height: 46px; border-radius: 12px; object-fit: cover;
          border: 1.5px solid #cbd5e1; flex-shrink: 0;
        }
        .cps-av-init {
          width: 46px; height: 46px; border-radius: 12px; flex-shrink: 0;
          background: linear-gradient(135deg, #4f46e5, #7c3aed); color: #fff;
          display: inline-flex; align-items: center; justify-content: center;
          font-weight: 900; font-size: 15px;
        }
        .cps-pill {
          display: inline-flex; align-items: center; gap: 3px;
          padding: 2.5px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 900; white-space: nowrap;
        }
        .cps-p-gold { background: #fef3c7; color: #92400e; }
        .cps-p-blue { background: #dbeafe; color: #1d4ed8; }
        .cps-p-green { background: #dcfce7; color: #166534; }
        .cps-p-purple { background: #f3e8ff; color: #6b21a8; }

        /* Studio Modal */
        #cpsStudioModal {
          position: fixed !important;
          inset: 0 !important;
          z-index: 2147483640 !important;
          background: rgba(2, 6, 23, 0.82) !important;
          backdrop-filter: blur(6px);
          display: flex !important;
          align-items: center;
          justify-content: center;
          padding: 14px;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
        }
        .cps-modal-box {
          width: 100%;
          max-width: 1080px;
          max-height: 94vh;
          background: #ffffff;
          color: #0f172a;
          border-radius: 22px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          box-shadow: 0 28px 75px rgba(0, 0, 0, 0.55);
        }
        body.fest-dark .cps-modal-box { background: #0f172a; color: #f8fafc; border: 1px solid #334155; }
        .cps-modal-head {
          padding: 14px 20px;
          border-bottom: 1px solid #e2e8f0;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
        }
        body.fest-dark .cps-modal-head { border-color: #1e293b; }
        .cps-modal-body {
          display: grid;
          grid-template-columns: 320px minmax(0, 1fr);
          gap: 16px;
          padding: 16px 20px;
          overflow-y: auto;
          flex: 1;
        }
        @media (max-width: 820px) { .cps-modal-body { grid-template-columns: 1fr; } }
        .cps-mod-controls { display: flex; flex-direction: column; gap: 11px; }
        .cps-mod-preview {
          background: #0f172a;
          border-radius: 16px;
          padding: 14px;
          display: flex;
          align-items: center;
          justify-content: center;
          min-height: 360px;
        }
        .cps-preview-canvas {
          max-width: 100%;
          max-height: 70vh;
          border-radius: 10px;
          box-shadow: 0 18px 44px rgba(0, 0, 0, 0.5);
        }

        /* Public Portal Quick Button */
        #cpsPublicFab {
          position: fixed;
          left: 16px;
          bottom: 56px;
          z-index: 99980;
          border: none !important;
          border-radius: 999px !important;
          padding: 10px 18px !important;
          background: linear-gradient(135deg, #d97706, #b45309) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          font-size: 13px !important;
          font-weight: 900 !important;
          cursor: pointer;
          box-shadow: 0 12px 28px rgba(180, 83, 9, 0.45);
          display: inline-flex;
          align-items: center;
          gap: 7px;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
        }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 6. SHARED WINNERS EXPLORER UI (ADMIN / TEAM / PUBLIC)
  // =========================================================
  function getFilteredWinners(scopedTeamId = '') {
    const q = st.search.trim().toLowerCase();
    return st.winners.filter(w => {
      if (scopedTeamId && w.teamId !== scopedTeamId) return false;
      if (!scopedTeamId && st.filterTeam && w.teamId !== st.filterTeam) return false;
      if (st.filterCat && w.catId !== st.filterCat) return false;
      if (st.filterProg && w.itemId !== st.filterProg) return false;
      if (st.filterPos && w.pos !== st.filterPos) return false;
      if (st.filterGrade && w.grade !== st.filterGrade) return false;

      // Respect Public/Team feature toggles
      if (!isAdminPage) {
        const allowC = w.canCert && (isTeamPage ? st.cfg.enableCertTeam : st.cfg.enableCertPublic);
        const allowP = w.canPoster && (isTeamPage ? st.cfg.enablePosterTeam : st.cfg.enablePosterPublic);
        if (!allowC && !allowP) return false;
      }

      if (q) {
        const hay = `${w.admNo} ${w.studentName} ${w.teamName} ${w.itemName} ${w.itemCode} ${w.catName} ${w.posLabel} grade ${w.grade}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderWinnersExplorer(host, opts = {}) {
    const scopedTeamId = opts.teamId || '';
    const filtered = getFilteredWinners(scopedTeamId);
    const allGrades = Array.from(new Set(st.winners.map(w => w.grade).filter(Boolean))).sort();

    host.innerHTML = `
      <div class="cps-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:13px;">
          <div>
            <h2 class="cps-title">🏆 ${esc(opts.heading || `${activeWing} Winner Certificates & Status Posters`)} (${filtered.length})</h2>
            <p class="cps-sub">${esc(opts.subtitle || 'Search by Admission No, Student Name, Team, or Program to download HD Certificate & WhatsApp Status Poster.')}</p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:7px;">
            ${isAdminPage && filtered.length > 0 ? `<button type="button" id="cpsBulkPrintBtn" class="cps-btn pdf">🖨️ Bulk Print Certificates (${filtered.filter(w => w.canCert).length})</button>` : ''}
            <button type="button" id="cpsRefreshWinBtn" class="cps-btn">🔄 Sync Live</button>
          </div>
        </div>

        <div class="cps-grid-3" style="margin-bottom:14px;">
          <input id="cpsSearchInp" class="cps-inp" type="text" value="${esc(st.search)}"
            placeholder="🔍 Search Adm No, Student Name, Program..." />
          ${!scopedTeamId ? `
            <select id="cpsFilTeam" class="cps-sel">
              <option value="">🚩 All Teams (${st.teams.length})</option>
              ${st.teams.map(t => `<option value="${esc(t.id)}" ${st.filterTeam === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
            </select>
          ` : ''}
          <select id="cpsFilCat" class="cps-sel">
            <option value="">🏷️ All Categories</option>
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${st.filterCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          <select id="cpsFilProg" class="cps-sel">
            <option value="">🎭 All Programs</option>
            ${st.items.map(it => `<option value="${esc(it.id)}" ${st.filterProg === String(it.id) ? 'selected' : ''}>${it.item_code ? '[' + esc(it.item_code) + '] ' : ''}${esc(it.name)}</option>`).join('')}
          </select>
          <select id="cpsFilPos" class="cps-sel">
            <option value="">🥇 All Positions</option>
            <option value="1" ${st.filterPos === '1' ? 'selected' : ''}>🥇 1st Place</option>
            <option value="2" ${st.filterPos === '2' ? 'selected' : ''}>🥈 2nd Place</option>
            <option value="3" ${st.filterPos === '3' ? 'selected' : ''}>🥉 3rd Place</option>
          </select>
          <select id="cpsFilGrade" class="cps-sel">
            <option value="">⭐ All Grades</option>
            ${allGrades.map(g => `<option value="${esc(g)}" ${st.filterGrade === g ? 'selected' : ''}>Grade ${esc(g)}</option>`).join('')}
          </select>
        </div>

        ${filtered.length === 0 ? `
          <div style="padding:36px 16px;text-align:center;border:1.5px dashed #cbd5e1;border-radius:16px;opacity:0.78;font-weight:700;">
            No published results available for Certificate / Poster generation yet.
          </div>
        ` : `
          <div class="cps-win-grid">
            ${filtered.slice(0, 120).map((w, idx) => {
              const allowCert = isAdminPage || (w.canCert && (isTeamPage ? st.cfg.enableCertTeam : st.cfg.enableCertPublic));
              const allowPoster = isAdminPage || (w.canPoster && (isTeamPage ? st.cfg.enablePosterTeam : st.cfg.enablePosterPublic));
              const init = w.studentName.slice(0, 2).toUpperCase();
              return `
                <div class="cps-win-card">
                  <div style="display:flex;align-items:center;gap:10px;">
                    ${w.photoUrl
                      ? `<img src="${esc(w.photoUrl)}" class="cps-av" alt="" />`
                      : `<span class="cps-av-init">${esc(init)}</span>`
                    }
                    <div style="min-width:0;flex:1;">
                      <div style="font-weight:900;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                        ${w.admNo ? `<span style="color:#4f46e5;">#${esc(w.admNo)}</span> ` : ''}${esc(w.studentName)}
                      </div>
                      <div style="font-size:11.5px;font-weight:700;opacity:0.78;">
                        🚩 ${esc(w.teamName)}${w.catName ? ' • ' + esc(w.catName) : ''}
                      </div>
                    </div>
                  </div>

                  <div style="display:flex;flex-wrap:wrap;gap:5px;">
                    ${w.pos ? `<span class="cps-pill cps-p-gold">🏆 ${esc(w.posShort)} Place</span>` : ''}
                    ${w.grade ? `<span class="cps-pill cps-p-green">⭐ Grade ${esc(w.grade)}</span>` : ''}
                    ${w.points > 0 ? `<span class="cps-pill cps-p-blue">${w.points} Pts</span>` : ''}
                    ${!w.published ? `<span class="cps-pill cps-p-purple">Draft Preview</span>` : ''}
                  </div>

                  <div style="font-weight:800;font-size:12.5px;padding:7px 10px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;" class="cps-soft-box">
                    ${w.itemCode ? `<span style="color:#4f46e5;">[${esc(w.itemCode)}]</span> ` : ''}${esc(w.itemName)}
                  </div>

                  <div style="display:flex;gap:7px;margin-top:auto;">
                    ${allowPoster ? `<button type="button" class="cps-btn gold mini" data-cps-open-p="${idx}" style="flex:1;">🎨 Poster / Status</button>` : ''}
                    ${allowCert ? `<button type="button" class="cps-btn primary mini" data-cps-open-c="${idx}" style="flex:1;">🎓 Certificate</button>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          ${filtered.length > 120 ? `<div style="text-align:center;margin-top:12px;font-size:12px;font-weight:700;opacity:0.75;">Showing first 120 winners — use search or filters above to find a specific student.</div>` : ''}
        `}
      </div>
    `;

    const rerender = () => renderWinnersExplorer(host, opts);
    host.querySelector('#cpsRefreshWinBtn')?.addEventListener('click', () => loadAllData(true));
    host.querySelector('#cpsBulkPrintBtn')?.addEventListener('click', () => adminBulkPrintCertificates(filtered));

    const sr = host.querySelector('#cpsSearchInp');
    if (sr) {
      sr.oninput = e => {
        st.search = e.target.value;
        rerender();
        const f = host.querySelector('#cpsSearchInp');
        if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
      };
    }
    host.querySelector('#cpsFilTeam')?.addEventListener('change', e => { st.filterTeam = e.target.value; rerender(); });
    host.querySelector('#cpsFilCat')?.addEventListener('change', e => { st.filterCat = e.target.value; rerender(); });
    host.querySelector('#cpsFilProg')?.addEventListener('change', e => { st.filterProg = e.target.value; rerender(); });
    host.querySelector('#cpsFilPos')?.addEventListener('change', e => { st.filterPos = e.target.value; rerender(); });
    host.querySelector('#cpsFilGrade')?.addEventListener('change', e => { st.filterGrade = e.target.value; rerender(); });

    host.querySelectorAll('[data-cps-open-p]').forEach(b => {
      b.onclick = () => openWinnerStudioModal(filtered[parseInt(b.dataset.cpsOpenP, 10)], 'poster');
    });
    host.querySelectorAll('[data-cps-open-c]').forEach(b => {
      b.onclick = () => openWinnerStudioModal(filtered[parseInt(b.dataset.cpsOpenC, 10)], 'cert');
    });
  }

  // =========================================================
  // 7. ADMIN PORTAL: "15. Certificate & Poster" SIDEBAR & SETTINGS UI
  // =========================================================
  function findSidebarContainer() {
    const btns = Array.from(document.querySelectorAll('aside button, nav button, [id*="sidebar" i] button, [class*="sidebar" i] button'));
    const anchor = btns.find(b => /Fest\s*Info|Gallery|Items|My\s*Dashboard|Program\s*Registration/i.test((b.textContent || '').trim()));
    return anchor ? anchor.parentElement : null;
  }

  function applySingleIcon(btn, emoji, label) {
    const bcVal = getComputedStyle(btn, '::before').content;
    const hasPseudo = Boolean(bcVal && bcVal !== 'none' && bcVal !== 'normal' && bcVal !== '""' && bcVal !== "''");
    if (hasPseudo) {
      btn.setAttribute('data-cps-pseudo-ico', emoji);
      btn.innerHTML = `<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;">${esc(label)}</span>`;
      return;
    }
    btn.innerHTML = `<span style="margin-right:8px;flex-shrink:0;">${emoji}</span><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;">${esc(label)}</span>`;
  }

  function ensureAdminSection() {
    let sec = document.getElementById('section-cert-poster');
    if (sec) return sec;
    const refSec = document.getElementById('section-participants') || document.getElementById('section-items') || document.querySelector('main > section');
    if (!refSec || !refSec.parentElement) return null;
    sec = document.createElement('section');
    sec.id = 'section-cert-poster';
    sec.className = 'hidden';
    sec.style.display = 'none';
    refSec.parentElement.appendChild(sec);
    return sec;
  }

  function ensureAdminNavButton() {
    if (!isAdminPage) return null;
    ensureAdminSection();
    let btn = document.getElementById('cpAdminNavBtn');
    if (btn) return btn;
    const sb = findSidebarContainer();
    if (!sb) return null;

    const template = Array.from(sb.querySelectorAll('button')).find(b => /Items|Categories|Gallery/i.test((b.textContent || '').trim())) || sb.querySelector('button');
    if (!template) return null;

    btn = template.cloneNode(true);
    btn.id = 'cpAdminNavBtn';
    btn.type = 'button';
    btn.removeAttribute('onclick');
    btn.removeAttribute('data-section');
    btn.removeAttribute('data-target');
    btn.removeAttribute('data-er-is-gallery-btn');
    btn.classList.remove(...SIDEBAR_ACTIVE_CLASSES, 'er-sb-active', 'ph-sb-active', 'pr-sb-active', 'sh-sb-active', 'am-sb-active', 'cps-sb-active', 'er-gallery-nav-btn');
    btn.title = '15. Certificate & Poster';

    sb.appendChild(btn);
    applySingleIcon(btn, '🏆', '15. Certificate & Poster');

    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      openAdminCertPosterTab();
    });
    return btn;
  }

  function openAdminCertPosterTab() {
    const sec = ensureAdminSection();
    if (!sec) return;
    st.adminActive = true;

    const parent = sec.parentElement;
    if (parent) {
      Array.from(parent.children).forEach(ch => {
        if (ch === sec || ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE' || ch.tagName === 'HEADER' || ch.tagName === 'ASIDE') return;
        if (ch.id === 'festWingSwitcherBar' || ch.id === 'msAdminPowerBar') return;
        ch.setAttribute('data-cp-hidden-section', '1');
      });
    }
    sec.removeAttribute('data-am-hidden-section');
    sec.removeAttribute('data-cp-hidden-section');
    sec.classList.remove('hidden');
    sec.style.display = 'block';

    const sb = findSidebarContainer();
    const myBtn = document.getElementById('cpAdminNavBtn');
    if (sb && myBtn) {
      Array.from(sb.querySelectorAll('button')).forEach(b => {
        if (b === myBtn) {
          b.classList.add('cps-sb-active');
        } else {
          b.classList.remove('cps-sb-active', 'am-sb-active', 'sh-sb-active', 'er-sb-active', 'ph-sb-active', 'pr-sb-active', ...SIDEBAR_ACTIVE_CLASSES);
        }
      });
    }

    if (!st.loaded) loadAllData(true);
    else renderAdminSection();
  }

  function closeAdminCertPosterTab() {
    if (!st.adminActive) return;
    st.adminActive = false;
    document.querySelectorAll('[data-cp-hidden-section="1"]').forEach(el => el.removeAttribute('data-cp-hidden-section'));
    const sec = document.getElementById('section-cert-poster');
    if (sec) { sec.style.display = 'none'; sec.classList.add('hidden'); }
    document.getElementById('cpAdminNavBtn')?.classList.remove('cps-sb-active');
  }

  function renderAdminSection() {
    const sec = document.getElementById('section-cert-poster');
    if (!sec) return;
    const c = st.cfg;

    sec.innerHTML = `
      <div class="cps-wrap">
        <div class="cps-card" style="padding:12px 16px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" class="cps-btn ${st.adminSubTab === 'settings' ? 'primary' : ''}" data-cps-atab="settings">⚙️ Design &amp; Eligibility Settings</button>
            <button type="button" class="cps-btn ${st.adminSubTab === 'winners' ? 'primary' : ''}" data-cps-atab="winners">🏆 Winners Certificates &amp; Posters (${st.winners.length})</button>
          </div>
          <div style="display:flex;gap:7px;">
            <button type="button" id="cpsDemoPreviewBtn" class="cps-btn gold">👁️ Live Sample Preview</button>
            <button type="button" id="cpsAdminSyncBtn" class="cps-btn">🔄 Sync Live</button>
          </div>
        </div>
        <div id="cpsAdminSubHost"></div>
      </div>
    `;

    sec.querySelectorAll('[data-cps-atab]').forEach(b => {
      b.onclick = () => { st.adminSubTab = b.dataset.cpsAtab; renderAdminSection(); };
    });
    sec.querySelector('#cpsAdminSyncBtn').onclick = () => loadAllData(true);
    sec.querySelector('#cpsDemoPreviewBtn').onclick = () => {
      const sample = st.winners[0] || {
        id: 'sample', published: true, pos: '1', posLabel: 'FIRST PLACE', posShort: '1st', grade: 'A', points: 10,
        itemId: 'sample', itemName: 'ARABIC SPEECH', itemCode: 'AS01', stageType: 'Stage',
        catName: 'ALIYA', teamName: st.teams[0]?.name || 'MALAPPURAM', admNo: '101',
        studentName: 'MUHAMMED RASHID', photoUrl: '', canCert: true, canPoster: true
      };
      openWinnerStudioModal(sample, 'poster');
    };

    const subHost = document.getElementById('cpsAdminSubHost');
    if (st.adminSubTab === 'winners') {
      renderWinnersExplorer(subHost, {
        heading: `${activeWing} Winners — Certificate & Poster Generator`,
        subtitle: 'Download individual HD Certificates/Posters, share directly to WhatsApp Status, or Bulk Print Certificates.'
      });
      return;
    }

    // Settings Form
    const hasPos = (arr, v) => (arr || []).includes(v) ? 'checked' : '';
    const hasGrd = (arr, v) => (arr || []).includes(v) ? 'checked' : '';

    subHost.innerHTML = `
      <!-- 1. PORTAL ACCESS & ELIGIBILITY -->
      <div class="cps-card">
        <h2 class="cps-title">⚙️ Certificate &amp; Poster Settings</h2>
        <p class="cps-sub">Control who can download Certificates &amp; Status Posters based on published result Positions &amp; Grades.</p>

        <div class="cps-chk-bar" style="margin-top:12px;">
          <span style="opacity:0.75;">Portal Access:</span>
          <label><input type="checkbox" id="cpsEnCertPub" ${c.enableCertPublic ? 'checked' : ''} /> 🎓 Public Certificate</label>
          <label><input type="checkbox" id="cpsEnPostPub" ${c.enablePosterPublic ? 'checked' : ''} /> 🎨 Public Poster</label>
          <label><input type="checkbox" id="cpsEnCertTeam" ${c.enableCertTeam ? 'checked' : ''} /> 🎓 Team Portal Certificate</label>
          <label><input type="checkbox" id="cpsEnPostTeam" ${c.enablePosterTeam ? 'checked' : ''} /> 🎨 Team Portal Poster</label>
        </div>

        <div class="cps-grid-2" style="margin-top:12px;">
          <div class="cps-chk-bar" style="flex-direction:column;align-items:flex-start;gap:8px;">
            <div style="font-size:12px;font-weight:900;color:#4f46e5;">🎓 Certificate Eligibility (Position OR Grade)</div>
            <div style="display:flex;flex-wrap:wrap;gap:10px;">
              <label><input type="checkbox" data-cps-cp="1" ${hasPos(c.certPositions, '1')} /> 1st Place</label>
              <label><input type="checkbox" data-cps-cp="2" ${hasPos(c.certPositions, '2')} /> 2nd Place</label>
              <label><input type="checkbox" data-cps-cp="3" ${hasPos(c.certPositions, '3')} /> 3rd Place</label>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:10px;">
              <label><input type="checkbox" data-cps-cg="A+" ${hasGrd(c.certGrades, 'A+')} /> Grade A+</label>
              <label><input type="checkbox" data-cps-cg="A" ${hasGrd(c.certGrades, 'A')} /> Grade A</label>
              <label><input type="checkbox" data-cps-cg="B" ${hasGrd(c.certGrades, 'B')} /> Grade B</label>
              <label><input type="checkbox" data-cps-cg="C" ${hasGrd(c.certGrades, 'C')} /> Grade C</label>
              <label><input type="checkbox" data-cps-cg="ANY" ${hasGrd(c.certGrades, 'ANY')} /> Any Grade</label>
            </div>
          </div>

          <div class="cps-chk-bar" style="flex-direction:column;align-items:flex-start;gap:8px;">
            <div style="font-size:12px;font-weight:900;color:#b45309;">🎨 Winner Poster Eligibility (Position OR Grade)</div>
            <div style="display:flex;flex-wrap:wrap;gap:10px;">
              <label><input type="checkbox" data-cps-pp="1" ${hasPos(c.posterPositions, '1')} /> 1st Place</label>
              <label><input type="checkbox" data-cps-pp="2" ${hasPos(c.posterPositions, '2')} /> 2nd Place</label>
              <label><input type="checkbox" data-cps-pp="3" ${hasPos(c.posterPositions, '3')} /> 3rd Place</label>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:10px;">
              <label><input type="checkbox" data-cps-pg="A+" ${hasGrd(c.posterGrades, 'A+')} /> Grade A+</label>
              <label><input type="checkbox" data-cps-pg="A" ${hasGrd(c.posterGrades, 'A')} /> Grade A</label>
              <label><input type="checkbox" data-cps-pg="B" ${hasGrd(c.posterGrades, 'B')} /> Grade B</label>
              <label><input type="checkbox" data-cps-pg="C" ${hasGrd(c.posterGrades, 'C')} /> Grade C</label>
              <label><input type="checkbox" data-cps-pg="ANY" ${hasGrd(c.posterGrades, 'ANY')} /> Any Grade</label>
            </div>
          </div>
        </div>

        <div class="cps-chk-bar" style="margin-top:10px;">
          <label><input type="checkbox" id="cpsAllowThemes" ${c.allowUserThemePick ? 'checked' : ''} /> Allow users to switch color themes</label>
          <label><input type="checkbox" id="cpsAllowLocalPhoto" ${c.allowLocalPhotoOverride ? 'checked' : ''} /> Allow parents/students to add a local photo on poster</label>
          <label><input type="checkbox" id="cpsAdminUnpub" ${c.adminPreviewUnpublished ? 'checked' : ''} /> Show draft/entered results in Admin preview</label>
        </div>
      </div>

      <!-- 2. INSTITUTION & BRANDING -->
      <div class="cps-card">
        <h3 class="cps-title" style="font-size:16.5px;margin-bottom:12px;">🏛️ Institution &amp; Event Branding</h3>
        <div class="cps-grid-3">
          <div>
            <label class="cps-lbl">Institution / Organization Name</label>
            <input id="cpsOrgName" class="cps-inp" type="text" value="${esc(c.orgName)}" placeholder="e.g. NHIA PATTAMBI" />
          </div>
          <div>
            <label class="cps-lbl">Fest Title (Optional Override)</label>
            <input id="cpsFestTitle" class="cps-inp" type="text" value="${esc(c.festTitleOverride)}" placeholder="Auto-filled from Fest Info" />
          </div>
          <div>
            <label class="cps-lbl">Venue / Date / Year Line</label>
            <input id="cpsEventMeta" class="cps-inp" type="text" value="${esc(c.eventMeta)}" placeholder="e.g. Pattambi • December 2026" />
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin-top:10px;">
          <div style="flex:1;min-width:220px;">
            <label class="cps-lbl">Custom Logo URL (Leave empty to use Fest Info logo)</label>
            <input id="cpsLogoUrl" class="cps-inp" type="text" value="${esc(c.logoUrl)}" placeholder="https://... or upload logo" />
          </div>
          <button type="button" id="cpsUpLogoBtn" class="cps-btn">📤 Upload Logo</button>
          <input id="cpsUpLogoInp" type="file" accept="image/*" style="display:none;" />
        </div>
      </div>

      <!-- 3. CERTIFICATE DESIGN & SIGNATURES -->
      <div class="cps-card">
        <h3 class="cps-title" style="font-size:16.5px;margin-bottom:12px;">🎓 Certificate Design &amp; Signatures</h3>
        <div class="cps-grid-3">
          <div>
            <label class="cps-lbl">Certificate Template</label>
            <select id="cpsCertTheme" class="cps-sel">
              ${Object.entries(CERT_THEMES).map(([k, v]) => `<option value="${k}" ${c.certTemplate === k ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="cps-lbl">Certificate Heading</label>
            <input id="cpsCertHead" class="cps-inp" type="text" value="${esc(c.certHeading)}" />
          </div>
          <div>
            <label class="cps-lbl">Sub-Heading</label>
            <input id="cpsCertSubHead" class="cps-inp" type="text" value="${esc(c.certSubHeading)}" />
          </div>
        </div>

        <div style="margin-top:10px;">
          <label class="cps-lbl">Certificate Text Template (Placeholders: {achievement}, {item}, {category}, {team}, {fest})</label>
          <input id="cpsCertBody" class="cps-inp" type="text" value="${esc(c.certBodyTemplate)}" />
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin-top:10px;">
          <div style="flex:1;min-width:220px;">
            <label class="cps-lbl">Custom Certificate Background Frame (Optional — A4 Landscape PNG/JPG)</label>
            <input id="cpsCertBgUrl" class="cps-inp" type="text" value="${esc(c.certBgUrl)}" placeholder="Leave empty to use built-in designer template" />
          </div>
          <button type="button" id="cpsUpCertBgBtn" class="cps-btn">📤 Upload Background</button>
          <input id="cpsUpCertBgInp" type="file" accept="image/*" style="display:none;" />
        </div>

        <div class="cps-chk-bar" style="margin-top:10px;">
          <label><input type="checkbox" id="cpsCertPhoto" ${c.certShowPhoto ? 'checked' : ''} /> Show Student Photo</label>
          <label><input type="checkbox" id="cpsCertAdm" ${c.certShowAdmNo ? 'checked' : ''} /> Show Admission No</label>
          <label><input type="checkbox" id="cpsCertVerify" ${c.certShowVerifyCode ? 'checked' : ''} /> Show Verify ID</label>
        </div>

        <div class="cps-grid-2" style="margin-top:12px;">
          <div style="padding:12px;border-radius:12px;border:1px solid #e2e8f0;background:#f8fafc;" class="cps-soft-box">
            <div style="font-size:12px;font-weight:900;margin-bottom:8px;">✍️ Left Signature (Signatory 1)</div>
            <div class="cps-grid-2" style="gap:8px;">
              <input id="cpsSig1Name" class="cps-inp" type="text" value="${esc(c.sig1Name)}" placeholder="Name" />
              <input id="cpsSig1Title" class="cps-inp" type="text" value="${esc(c.sig1Title)}" placeholder="Designation" />
            </div>
            <div style="display:flex;gap:6px;margin-top:7px;">
              <input id="cpsSig1Img" class="cps-inp" type="text" value="${esc(c.sig1Img)}" placeholder="Signature PNG URL (optional)" style="flex:1;" />
              <button type="button" id="cpsUpSig1Btn" class="cps-btn mini">📤 Upload</button>
              <input id="cpsUpSig1Inp" type="file" accept="image/*" style="display:none;" />
            </div>
          </div>

          <div style="padding:12px;border-radius:12px;border:1px solid #e2e8f0;background:#f8fafc;" class="cps-soft-box">
            <div style="font-size:12px;font-weight:900;margin-bottom:8px;">✍️ Right Signature (Signatory 2)</div>
            <div class="cps-grid-2" style="gap:8px;">
              <input id="cpsSig2Name" class="cps-inp" type="text" value="${esc(c.sig2Name)}" placeholder="Name" />
              <input id="cpsSig2Title" class="cps-inp" type="text" value="${esc(c.sig2Title)}" placeholder="Designation" />
            </div>
            <div style="display:flex;gap:6px;margin-top:7px;">
              <input id="cpsSig2Img" class="cps-inp" type="text" value="${esc(c.sig2Img)}" placeholder="Signature PNG URL (optional)" style="flex:1;" />
              <button type="button" id="cpsUpSig2Btn" class="cps-btn mini">📤 Upload</button>
              <input id="cpsUpSig2Inp" type="file" accept="image/*" style="display:none;" />
            </div>
          </div>
        </div>
      </div>

      <!-- 4. WINNER POSTER / STATUS DESIGN -->
      <div class="cps-card">
        <h3 class="cps-title" style="font-size:16.5px;margin-bottom:12px;">🎨 Winner Poster &amp; WhatsApp Status Settings</h3>
        <div class="cps-grid-3">
          <div>
            <label class="cps-lbl">Default Poster Theme</label>
            <select id="cpsPostTheme" class="cps-sel">
              ${Object.entries(POSTER_THEMES).map(([k, v]) => `<option value="${k}" ${c.posterTemplate === k ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="cps-lbl">Top Tagline</label>
            <input id="cpsPostTag" class="cps-inp" type="text" value="${esc(c.posterTagline)}" />
          </div>
          <div>
            <label class="cps-lbl">Bottom Footer Text</label>
            <input id="cpsPostFoot" class="cps-inp" type="text" value="${esc(c.posterFooter)}" placeholder="e.g. Official Results • NHIA Arts Fest" />
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin-top:10px;">
          <div style="flex:1;min-width:220px;">
            <label class="cps-lbl">Custom Poster Background (Optional PNG/JPG)</label>
            <input id="cpsPostBgUrl" class="cps-inp" type="text" value="${esc(c.posterBgUrl)}" placeholder="Leave empty to use built-in designer theme" />
          </div>
          <button type="button" id="cpsUpPostBgBtn" class="cps-btn">📤 Upload Background</button>
          <input id="cpsUpPostBgInp" type="file" accept="image/*" style="display:none;" />
        </div>

        <div class="cps-chk-bar" style="margin-top:10px;">
          <label><input type="checkbox" id="cpsPostPhoto" ${c.posterShowPhoto ? 'checked' : ''} /> Show Student Photo</label>
          <label><input type="checkbox" id="cpsPostTeam" ${c.posterShowTeam ? 'checked' : ''} /> Show Team Name</label>
          <label><input type="checkbox" id="cpsPostAdm" ${c.posterShowAdmNo ? 'checked' : ''} /> Show Admission No</label>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:16px;">
          <button type="button" id="cpsSaveSettingsBtn" class="cps-btn primary">💾 Save All Certificate &amp; Poster Settings</button>
        </div>
      </div>
    `;

    // Wire up asset uploaders
    const wireUpload = (btnId, inpId, targetInpId, prefix) => {
      const b = subHost.querySelector(`#${btnId}`);
      const f = subHost.querySelector(`#${inpId}`);
      const t = subHost.querySelector(`#${targetInpId}`);
      if (!b || !f || !t) return;
      b.onclick = () => f.click();
      f.onchange = async e => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const origTxt = b.textContent;
        b.disabled = true;
        b.textContent = '⏳ Uploading...';
        try {
          const url = await uploadAssetFile(file, prefix);
          if (url) { t.value = url; notify('✅ Image uploaded! Click "Save All Settings" below.'); }
        } catch (err) {
          notify('Upload failed: ' + err.message, true);
        } finally {
          b.disabled = false;
          b.textContent = origTxt;
          f.value = '';
        }
      };
    };

    wireUpload('cpsUpLogoBtn', 'cpsUpLogoInp', 'cpsLogoUrl', 'logo');
    wireUpload('cpsUpCertBgBtn', 'cpsUpCertBgInp', 'cpsCertBgUrl', 'cert_bg');
    wireUpload('cpsUpSig1Btn', 'cpsUpSig1Inp', 'cpsSig1Img', 'sig1');
    wireUpload('cpsUpSig2Btn', 'cpsUpSig2Inp', 'cpsSig2Img', 'sig2');
    wireUpload('cpsUpPostBgBtn', 'cpsUpPostBgInp', 'cpsPostBgUrl', 'poster_bg');

    subHost.querySelector('#cpsSaveSettingsBtn').onclick = async e => {
      const btn = e.currentTarget;
      btn.disabled = true;
      const collectChecks = attr => Array.from(subHost.querySelectorAll(`[${attr}]:checked`)).map(el => el.getAttribute(attr));

      const nextCfg = {
        enableCertPublic: subHost.querySelector('#cpsEnCertPub').checked,
        enablePosterPublic: subHost.querySelector('#cpsEnPostPub').checked,
        enableCertTeam: subHost.querySelector('#cpsEnCertTeam').checked,
        enablePosterTeam: subHost.querySelector('#cpsEnPostTeam').checked,
        allowUserThemePick: subHost.querySelector('#cpsAllowThemes').checked,
        allowLocalPhotoOverride: subHost.querySelector('#cpsAllowLocalPhoto').checked,
        adminPreviewUnpublished: subHost.querySelector('#cpsAdminUnpub').checked,
        certPositions: collectChecks('data-cps-cp'),
        certGrades: collectChecks('data-cps-cg'),
        posterPositions: collectChecks('data-cps-pp'),
        posterGrades: collectChecks('data-cps-pg'),
        orgName: subHost.querySelector('#cpsOrgName').value.trim(),
        festTitleOverride: subHost.querySelector('#cpsFestTitle').value.trim(),
        eventMeta: subHost.querySelector('#cpsEventMeta').value.trim(),
        logoUrl: subHost.querySelector('#cpsLogoUrl').value.trim(),
        certTemplate: subHost.querySelector('#cpsCertTheme').value,
        certHeading: subHost.querySelector('#cpsCertHead').value.trim() || 'CERTIFICATE OF MERIT',
        certSubHeading: subHost.querySelector('#cpsCertSubHead').value.trim() || 'PROUDLY PRESENTED TO',
        certBodyTemplate: subHost.querySelector('#cpsCertBody').value.trim() || DEFAULT_CFG.certBodyTemplate,
        certBgUrl: subHost.querySelector('#cpsCertBgUrl').value.trim(),
        certShowPhoto: subHost.querySelector('#cpsCertPhoto').checked,
        certShowAdmNo: subHost.querySelector('#cpsCertAdm').checked,
        certShowVerifyCode: subHost.querySelector('#cpsCertVerify').checked,
        sig1Name: subHost.querySelector('#cpsSig1Name').value.trim(),
        sig1Title: subHost.querySelector('#cpsSig1Title').value.trim(),
        sig1Img: subHost.querySelector('#cpsSig1Img').value.trim(),
        sig2Name: subHost.querySelector('#cpsSig2Name').value.trim(),
        sig2Title: subHost.querySelector('#cpsSig2Title').value.trim(),
        sig2Img: subHost.querySelector('#cpsSig2Img').value.trim(),
        posterTemplate: subHost.querySelector('#cpsPostTheme').value,
        posterTagline: subHost.querySelector('#cpsPostTag').value.trim() || 'HEARTY CONGRATULATIONS!',
        posterFooter: subHost.querySelector('#cpsPostFoot').value.trim(),
        posterBgUrl: subHost.querySelector('#cpsPostBgUrl').value.trim(),
        posterShowPhoto: subHost.querySelector('#cpsPostPhoto').checked,
        posterShowTeam: subHost.querySelector('#cpsPostTeam').checked,
        posterShowAdmNo: subHost.querySelector('#cpsPostAdm').checked
      };

      const res = await restWrite('fest_cert_poster_settings', 'POST', {
        id: 'default',
        config: nextCfg,
        updated_at: new Date().toISOString()
      });

      btn.disabled = false;
      if (!res.ok) {
        notify('Save failed! Please verify Step 1 SQL was run in Supabase.', true);
        return;
      }

      st.cfg = Object.assign({}, DEFAULT_CFG, nextCfg);
      imgCache.clear();
      buildWinnersList();
      broadcastSettingsSaved();
      notify('✅ Certificate & Poster settings saved live!');
      renderAdminSection();
    };
  }

  // =========================================================
  // 8. TEAM PORTAL: "Certificate & Poster" SIDEBAR MENU
  // =========================================================
  function ensureTeamNavButton() {
    if (!isTeamPage) return;
    const pwd = document.querySelector('input[type="password"]');
    if (pwd && pwd.offsetParent !== null) return;

    const enabled = st.cfg.enableCertTeam || st.cfg.enablePosterTeam;
    const existing = document.getElementById('cpTeamNavBtn');
    if (!enabled) {
      existing?.remove();
      if (st.teamActive) closeTeamPortalSection();
      return;
    }
    if (existing) return;

    const sb = findSidebarContainer();
    if (!sb) return;
    const logoutBtn = Array.from(sb.querySelectorAll('button')).find(b => /Logout/i.test((b.textContent || '').trim()));
    const template = Array.from(sb.querySelectorAll('button')).find(b => /Schedule|Search|Team\s*Participants/i.test((b.textContent || '').trim())) || sb.querySelector('button');
    if (!template) return;

    const btn = template.cloneNode(true);
    btn.id = 'cpTeamNavBtn';
    btn.type = 'button';
    btn.removeAttribute('onclick');
    btn.classList.remove(...SIDEBAR_ACTIVE_CLASSES, 'cps-sb-active');
    btn.innerHTML = `<span style="margin-right:8px;">🏆</span><span style="display:flex;flex-direction:column;text-align:left;line-height:1.2;"><strong>Certificate &amp; Poster</strong><small style="font-size:10.5px;opacity:0.74;font-weight:600;">Download &amp; Status</small></span>`;

    if (logoutBtn && logoutBtn.parentElement === sb) sb.insertBefore(btn, logoutBtn);
    else sb.appendChild(btn);

    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      openTeamPortalSection();
    });
  }

  function openTeamPortalSection() {
    const mainEl = document.querySelector('main') || document.body;
    let host = document.getElementById('cpTeamHostSection');
    if (!host) {
      host = document.createElement('section');
      host.id = 'cpTeamHostSection';
      host.className = 'cps-wrap';
      mainEl.appendChild(host);
    }

    st.teamActive = true;
    Array.from(mainEl.children).forEach(ch => {
      if (ch === host || ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE') return;
      if (ch.id === 'festWingSwitcherBar') return;
      ch.setAttribute('data-cp-hidden-section', '1');
    });
    host.style.display = 'block';

    const sb = findSidebarContainer();
    const myBtn = document.getElementById('cpTeamNavBtn');
    if (sb && myBtn) {
      Array.from(sb.querySelectorAll('button')).forEach(b => {
        b.classList.toggle('cps-sb-active', b === myBtn);
        if (b !== myBtn) b.classList.remove(...SIDEBAR_ACTIVE_CLASSES);
      });
    }

    renderTeamPortalSection();
  }

  function closeTeamPortalSection() {
    if (!st.teamActive) return;
    st.teamActive = false;
    document.querySelectorAll('[data-cp-hidden-section="1"]').forEach(el => el.removeAttribute('data-cp-hidden-section'));
    const host = document.getElementById('cpTeamHostSection');
    if (host) host.style.display = 'none';
    document.getElementById('cpTeamNavBtn')?.classList.remove('cps-sb-active');
  }

  function renderTeamPortalSection() {
    const host = document.getElementById('cpTeamHostSection');
    if (!host) return;
    st.activeTeamId = detectTeamPortalActiveTeam();
    const tm = st.teamsById[st.activeTeamId];
    renderWinnersExplorer(host, {
      teamId: st.activeTeamId,
      heading: `${tm ? tm.name + ' — ' : ''}${activeWing} Certificates & Status Posters`,
      subtitle: 'Download HD Certificates & WhatsApp Status Posters for all published winners of your team.'
    });
  }

  // =========================================================
  // 9. PUBLIC PORTAL: "Certificate & Poster" HUB + QUICK MENU BUTTON
  // =========================================================
  function mountPublicEntryPoints() {
    if (!isPublicPage) return;
    injectStyles();

    const enabled = st.cfg.enableCertPublic || st.cfg.enablePosterPublic;
    const existingSec = document.getElementById('cpsPublicSection');
    const existingFab = document.getElementById('cpsPublicFab');

    if (!enabled) {
      existingSec?.remove();
      existingFab?.remove();
      return;
    }

    // 1) Mount interactive Certificate & Poster section on Public Portal
    let sec = existingSec;
    if (!sec) {
      sec = document.createElement('section');
      sec.id = 'cpsPublicSection';
      sec.className = 'cps-wrap';
      sec.style.cssText = 'max-width:1240px;margin:24px auto;padding:0 16px;';
      const mainEl = document.querySelector('main') || document.body;
      const gal = document.getElementById('gmuPublicGalleryRoot');
      if (gal && gal.parentElement) gal.insertAdjacentElement('beforebegin', sec);
      else mainEl.appendChild(sec);
    }

    renderWinnersExplorer(sec, {
      heading: `Certificate & Poster Download Center (${activeWing})`,
      subtitle: 'Students, parents & team members — search your Admission No or Name to download your Certificate & WhatsApp Status Poster!'
    });

    // 2) Mount Quick-Access Floating Button ("🏆 Certificate & Poster")
    let fab = existingFab;
    if (!fab) {
      fab = document.createElement('button');
      fab.id = 'cpsPublicFab';
      fab.type = 'button';
      fab.onclick = () => {
        document.getElementById('cpsPublicSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setTimeout(() => document.getElementById('cpsSearchInp')?.focus(), 450);
      };
      document.body.appendChild(fab);
    }
    const cnt = getFilteredWinners('').length;
    fab.textContent = `🏆 Certificate & Poster${cnt > 0 ? ` (${cnt})` : ''}`;
  }

  // =========================================================
  // 10. BOOTSTRAP
  // =========================================================
  function boot() {
    injectStyles();
    connectRealtime();

    setTimeout(() => loadAllData(false), isAdminPage ? 1100 : 500);

    if (isAdminPage) {
      setTimeout(ensureAdminNavButton, 600);
      setTimeout(ensureAdminNavButton, 1800);

      document.addEventListener('click', e => {
        const btn = e.target && e.target.closest('button');
        if (!btn || btn.id === 'cpAdminNavBtn' || btn.closest('#section-cert-poster') || btn.closest('#cpsStudioModal')) return;
        const inSb = Boolean(btn.closest('aside, nav, [id*="sidebar" i], [class*="sidebar" i]'));
        if (inSb && st.adminActive) closeAdminCertPosterTab();
      }, true);

      if (typeof db !== 'undefined' && db.auth) {
        db.auth.onAuthStateChange((_e, session) => {
          if (session) setTimeout(() => { connectRealtime(); loadAllData(true); }, 900);
        });
      }
    }

    if (isTeamPage) {
      setTimeout(ensureTeamNavButton, 900);
      setTimeout(ensureTeamNavButton, 2200);

      document.addEventListener('click', e => {
        const btn = e.target && e.target.closest('button');
        if (!btn || btn.id === 'cpTeamNavBtn' || btn.closest('#cpTeamHostSection') || btn.closest('#cpsStudioModal')) return;
        const inSb = Boolean(btn.closest('aside, nav, [id*="sidebar" i], [class*="sidebar" i]'));
        if (inSb && st.teamActive) closeTeamPortalSection();
      }, true);

      window.addEventListener('fp:team-detected', () => {
        setTimeout(() => { ensureTeamNavButton(); loadAllData(true); }, 350);
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();