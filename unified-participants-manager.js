// unified-participants-manager.js
// True Single-Table Unified Participants Manager for Admin Portal -> 5. Participants
// Combines Directory & Photo Manager + Status & Points + Registration Count & Compliance Monitor
// under ONE single heading and ONE single table (every student appears ONLY ONCE!).
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__upmModuleLoaded) return;
  window.__upmModuleLoaded = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const PHOTO_BUCKET = 'fest-gallery';

  const st = {
    fest: null,
    teams: [],
    categories: [],
    items: [],
    participants: [],
    registrations: [],
    results: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    rows: [],
    summary: { total: 0, photos: 0, incomplete: 0, stageShort: 0, nsShort: 0, minMet: 0, limitFull: 0 },
    // UI state
    resultMode: 'published', // 'published' | 'all'
    search: '',
    filterTeam: '',
    filterCat: '',
    filterClass: '',
    filterProg: '',
    filterPhoto: 'all',      // 'all' | 'with' | 'missing'
    filterPoints: 'all',     // 'all' | 'with' | 'zero'
    quickChip: 'all',        // 'all' | 'incomplete' | 'stage_short' | 'ns_short' | 'blue' | 'black'
    sortBy: 'adm',           // 'adm' | 'name' | 'points' | 'total' | 'team'
    selectedIds: new Set(),
    loaded: false,
    loading: false,
    realtimeBound: false
  };

  let searchDebounce = null;
  let isMounting = false;

  // =========================================================
  // 1. HELPERS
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

  function getAdmNo(p) { return String((p && (p.admission_no || p.chest_no)) || '').trim(); }
  function getStuClass(p) { return String((p && (p.class_name || p.student_class || p.class || p.std || p.division)) || '').trim(); }
  function getStuPhoto(p) { return String((p && (p.photo_url || p.photo || p.avatar_url)) || '').trim(); }
  function getItemType(it) { return String((it && (it.type || it.item_type || it.program_type || it.event_type || 'Individual')) || 'Individual').trim(); }
  function isNonStageItem(it) { return /non[\s_-]*stage/i.test(String((it && it.stage_type) || '')); }

  function isOpenCategoryObj(cat) {
    if (!cat) return false;
    const nm = String(cat.name || '').trim().toLowerCase();
    const cd = String(cat.code || '').trim().toLowerCase();
    return /(general|kulliy+a|common|open\s*category)/i.test(nm) || /^(gen|gn|kul|kl|kly|all|open)$/i.test(cd);
  }

  function isExcludedFromIndividual(it) {
    if (!it) return false;
    if (it.is_group === true) return true;
    const t = getItemType(it).toLowerCase();
    if (/(group|team|general|kulliy+a|common|open)/i.test(t)) return true;
    return isOpenCategoryObj(st.catsById[String(it.category_id)] || null);
  }

  function posOrDef(v, d) {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : d;
  }

  function getCatLimits(cat) {
    return {
      minStage: Math.max(0, Number(cat?.min_stage) || 0),
      maxStage: posOrDef(cat?.max_stage, 5),
      minNonStage: Math.max(0, Number(cat?.min_non_stage) || 0),
      maxNonStage: posOrDef(cat?.max_non_stage, 5),
      minSports: Math.max(0, Number(cat?.min_sports) || 0),
      maxSports: posOrDef(cat?.max_sports, 3),
      maxTotal: Math.max(0, Number(cat?.max_total) || 0)
    };
  }

  function normPos(r) {
    const raw = String(r.position ?? r.rank ?? r.place ?? r.prize ?? '').trim().toLowerCase();
    if (!raw || raw === '0' || raw === '-' || raw === 'none' || raw === 'nil') return '';
    if (raw === '1' || raw.startsWith('1st') || raw === 'first') return '1';
    if (raw === '2' || raw.startsWith('2nd') || raw === 'second') return '2';
    if (raw === '3' || raw.startsWith('3rd') || raw === 'third') return '3';
    const m = raw.match(/^(\d+)/);
    return m ? m[1] : '';
  }

  function normGrade(r) {
    const raw = String(r.grade ?? r.grade_letter ?? r.grade_name ?? '').trim().toUpperCase();
    if (!raw || raw === '-' || raw === 'NONE' || raw === 'NIL' || raw === 'NO GRADE' || raw === 'N/A') return '';
    return raw.replace(/\s*GRADE$/i, '').trim();
  }

  function getResPoints(r) {
    const direct = Number(r.points ?? r.total_points ?? r.score);
    if (Number.isFinite(direct) && direct > 0) return direct;
    const p = Number(r.position_points || r.rank_points || 0) || 0;
    const g = Number(r.grade_points || 0) || 0;
    return p + g > 0 ? (p + g) : (Number.isFinite(direct) ? direct : 0);
  }

  function isResPublished(r, item) {
    if (r.is_published === false || r.published === false) return false;
    const rs = String(r.status || '').trim().toLowerCase();
    if (rs && ['draft', 'pending', 'unpublished', 'hidden', 'review'].includes(rs)) return false;
    if (r.is_published === true || r.published === true || rs === 'published' || rs === 'approved') return true;
    if (item) {
      if (item.result_published === false || item.is_published === false || item.published === false) return false;
      const is = String(item.result_status || '').trim().toLowerCase();
      if (is && ['draft', 'pending', 'unpublished', 'hidden'].includes(is)) return false;
    }
    return true;
  }

  function fmtRegTs(r) {
    const raw = r && (r.registered_at || r.created_at || r.inserted_at);
    if (!raw) return '';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true });
  }

  function sortAdmCompare(a, b) {
    const sa = String(a || '');
    const sb = String(b || '');
    const na = parseInt((sa.match(/\d+/) || ['999999'])[0], 10);
    const nb = parseInt((sb.match(/\d+/) || ['999999'])[0], 10);
    const pa = sa.replace(/\d+/g, '');
    const pb = sb.replace(/\d+/g, '');
    if (pa !== pb) return pa.localeCompare(pb);
    return na - nb || sa.localeCompare(sb);
  }

  function buildShortfallBadge(r) {
    if (!r.incomplete) return '';
    if (isSports) {
      return r.sportsShort
        ? `⚠️ Sports Min Not Met (${r.sportsCnt}/${r.lim.minSports} • Need ${r.sportsNeed})`
        : '⚠️ No Sports Program Registered';
    }
    if (r.stageShort && r.nsShort) {
      return `⚠️ Stage (${r.stageCnt}/${r.lim.minStage}) & NS (${r.nonStageCnt}/${r.lim.minNonStage}) Min Short`;
    }
    if (r.stageShort) {
      return `⚠️ Stage Min Not Met (${r.stageCnt}/${r.lim.minStage} • Need ${r.stageNeed})`;
    }
    if (r.nsShort) {
      return `⚠️ Non-Stage Min Not Met (${r.nonStageCnt}/${r.lim.minNonStage} • Need ${r.nsNeed})`;
    }
    return '⚠️ No Individual Program Registered';
  }

  function buildStatusText(r) {
    if (!r.incomplete) return r.isLimitFull ? '⚫ Limit Full' : '🔵 Min Met';
    if (isSports) {
      return r.sportsShort ? `🔴 Sports Short (-${r.sportsNeed})` : '🔴 Not Registered';
    }
    if (r.stageShort && r.nsShort) return `🔴 Stg -${r.stageNeed} • NS -${r.nsNeed}`;
    if (r.stageShort) return `🔴 Stage Short (-${r.stageNeed})`;
    if (r.nsShort) return `🔴 NS Short (-${r.nsNeed})`;
    return '🔴 Not Registered';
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

  async function fetchTableAll(table, orderCol = null) {
    const { baseUrl, apiKey } = getSupaCreds();
    if (!baseUrl || !apiKey) return [];
    const token = await getAuthBearer();
    const ord = orderCol ? `&order=${encodeURIComponent(orderCol)}.asc` : '';
    try {
      const res = await window.fetch(`${baseUrl}/rest/v1/${table}?select=*${ord}`, {
        headers: { apikey: apiKey, Authorization: 'Bearer ' + (token || apiKey) }
      });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch (_) {
      return [];
    }
  }

  async function restMutate(endpoint, method, body) {
    const { baseUrl, apiKey } = getSupaCreds();
    if (!baseUrl || !apiKey) return { ok: false, error: 'Supabase not ready' };
    const token = await getAuthBearer();
    const headers = {
      apikey: apiKey,
      Authorization: 'Bearer ' + (token || apiKey),
      'Content-Type': 'application/json'
    };
    const res = await window.fetch(`${baseUrl}/rest/v1/${endpoint}`, {
      method,
      cache: 'no-store',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    if (typeof window.__aspClearReadCache === 'function') window.__aspClearReadCache();
    if (!res.ok) {
      let err = '';
      try { err = await res.text(); } catch (_) {}
      return { ok: false, error: err || `HTTP ${res.status}` };
    }
    return { ok: true };
  }

  async function ensureSheetJS() {
    if (window.XLSX) return window.XLSX;
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
      s.onload = resolve;
      s.onerror = () => reject(new Error('Could not load Excel library.'));
      document.head.appendChild(s);
    });
    return window.XLSX;
  }

  // =========================================================
  // 2. PHOTO COMPRESSION & UPLOAD (SINGLE + BULK MATCH)
  // =========================================================
  async function compressStudentPhoto(file) {
    const objUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = () => rej(new Error('Invalid image'));
        i.src = objUrl;
      });
      const maxDim = 420;
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      if (Math.max(w, h) > maxDim) {
        const r = maxDim / Math.max(w, h);
        w = Math.max(1, Math.round(w * r));
        h = Math.max(1, Math.round(h * r));
      }
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      const webp = await new Promise(res => c.toBlob(b => res(b), 'image/webp', 0.84));
      if (webp && webp.size > 0) return { blob: webp, ext: 'webp', mime: 'image/webp' };
      const jpg = await new Promise(res => c.toBlob(b => res(b || file), 'image/jpeg', 0.84));
      return { blob: jpg, ext: 'jpg', mime: 'image/jpeg' };
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  }

  async function uploadStudentPhotoToDb(partObj, file) {
    const processed = await compressStudentPhoto(file);
    const uid = `${String(partObj.id).replace(/[^a-zA-Z0-9_-]/g, '')}_${Date.now()}`;
    const storagePath = `participant-photos/${uid}.${processed.ext}`;
    let finalUrl = '';

    try {
      if (typeof db !== 'undefined' && db && db.storage) {
        const { error } = await db.storage.from(PHOTO_BUCKET).upload(storagePath, processed.blob, {
          contentType: processed.mime, cacheControl: '31536000', upsert: true
        });
        if (!error) {
          const pub = db.storage.from(PHOTO_BUCKET).getPublicUrl(storagePath);
          if (pub && pub.data && pub.data.publicUrl) finalUrl = pub.data.publicUrl;
        }
      }
    } catch (_) {}

    if (!finalUrl) {
      finalUrl = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result || ''));
        r.onerror = () => rej(new Error('Read error'));
        r.readAsDataURL(processed.blob);
      });
    }

    const col = ('photo_url' in partObj) ? 'photo_url' : (('photo' in partObj) ? 'photo' : (('avatar_url' in partObj) ? 'avatar_url' : 'photo_url'));
    const up = await restMutate(`participants?id=eq.${encodeURIComponent(partObj.id)}`, 'PATCH', { [col]: finalUrl });
    if (!up.ok) throw new Error(up.error || 'Could not save photo URL');
    partObj[col] = finalUrl;
    return finalUrl;
  }

  // =========================================================
  // 3. DATA LOADER & UNIFIED ROW COMPUTATION
  // =========================================================
  function computeUnifiedRows() {
    const regsByPid = {};
    st.registrations.forEach(r => {
      const it = st.itemsById[String(r.item_id ?? r.program_id)];
      if (!it) return;
      const pid = String(r.participant_id ?? r.student_id ?? '');
      if (!pid) return;
      if (!regsByPid[pid]) regsByPid[pid] = [];
      regsByPid[pid].push({ reg: r, item: it });
    });

    const resByPid = {};
    const onlyPub = st.resultMode === 'published';
    st.results.forEach(r => {
      const it = st.itemsById[String(r.item_id ?? r.program_id)];
      if (!it) return;
      if (onlyPub && !isResPublished(r, it)) return;
      const pid = String(r.participant_id ?? r.student_id ?? '');
      if (!pid) return;
      if (!resByPid[pid]) resByPid[pid] = [];
      resByPid[pid].push({ res: r, item: it, pos: normPos(r), grade: normGrade(r), pts: getResPoints(r) });
    });

    let photos = 0;
    let incomplete = 0;
    let stageShort = 0;
    let nsShort = 0;
    let minMet = 0;
    let limitFull = 0;

    const rows = st.participants.map(p => {
      const pid = String(p.id);
      const team = st.teamsById[String(p.team_id)] || null;
      const cat = st.catsById[String(p.category_id)] || null;
      const lim = getCatLimits(cat);
      const pRegs = regsByPid[pid] || [];
      const pRes = resByPid[pid] || [];
      const photoUrl = getStuPhoto(p);
      if (photoUrl) photos++;

      let stageCnt = 0;
      let nonStageCnt = 0;
      let sportsCnt = 0;
      let groupCnt = 0;
      const itemIdsSet = new Set();

      pRegs.forEach(({ item }) => {
        itemIdsSet.add(String(item.id));
        if (isExcludedFromIndividual(item)) groupCnt++;
        else if (isSports) sportsCnt++;
        else if (isNonStageItem(item)) nonStageCnt++;
        else stageCnt++;
      });

      const indTotal = isSports ? sportsCnt : (stageCnt + nonStageCnt);
      const stageMaxed = !isSports && stageCnt >= lim.maxStage;
      const nsMaxed = !isSports && nonStageCnt >= lim.maxNonStage;
      const spMaxed = isSports && sportsCnt >= lim.maxSports;
      const totMaxed = lim.maxTotal > 0 && indTotal >= lim.maxTotal;

      const sShort = !isSports && lim.minStage > 0 && stageCnt < lim.minStage;
      const sNeed = sShort ? (lim.minStage - stageCnt) : 0;
      const sMet = !isSports && ((lim.minStage > 0 && stageCnt >= lim.minStage) || (lim.minStage === 0 && stageCnt > 0));

      const nShort = !isSports && lim.minNonStage > 0 && nonStageCnt < lim.minNonStage;
      const nNeed = nShort ? (lim.minNonStage - nonStageCnt) : 0;
      const nMet = !isSports && ((lim.minNonStage > 0 && nonStageCnt >= lim.minNonStage) || (lim.minNonStage === 0 && nonStageCnt > 0));

      const spShort = isSports && lim.minSports > 0 && sportsCnt < lim.minSports;
      const spNeed = spShort ? (lim.minSports - sportsCnt) : 0;

      const isLimitFull = isSports ? (spMaxed || totMaxed) : ((stageMaxed && nsMaxed) || totMaxed);
      let isInc = false;
      if (isSports) isInc = lim.minSports > 0 ? spShort : sportsCnt === 0;
      else isInc = (lim.minStage > 0 || lim.minNonStage > 0) ? (sShort || nShort) : (indTotal === 0);

      if (sShort) stageShort++;
      if (nShort) nsShort++;

      let tier = 'blue';
      if (isInc) { tier = 'red'; incomplete++; }
      else if (isLimitFull) { tier = 'black'; limitFull++; }
      else { tier = 'blue'; minMet++; }

      let points = 0;
      let firsts = 0;
      pRes.forEach(x => {
        points += x.pts;
        if (x.pos === '1') firsts++;
      });

      return {
        pid,
        p,
        admNo: getAdmNo(p),
        name: String(p.name || '').trim(),
        stuClass: getStuClass(p),
        photoUrl,
        teamId: team ? String(team.id) : '',
        teamName: team ? team.name : '—',
        catId: cat ? String(cat.id) : '',
        catName: cat ? cat.name : '—',
        lim,
        regs: pRegs,
        results: pRes,
        itemIdsSet,
        stageCnt, nonStageCnt, sportsCnt, groupCnt, indTotal,
        totalEntries: pRegs.length,
        stageShort: sShort, stageNeed: sNeed, stageMet: sMet,
        nsShort: nShort, nsNeed: nNeed, nsMet: nMet,
        sportsShort: spShort, sportsNeed: spNeed,
        isLimitFull,
        incomplete: isInc,
        tier,
        points,
        firsts,
        allRank: null,
        catRank: null
      };
    });

    // Compute All Rank & Category Rank for students with Points > 0
    const rankedAll = rows.filter(r => r.points > 0).sort((a, b) => b.points - a.points || b.firsts - a.firsts);
    let lastPts = -1;
    let curRank = 0;
    rankedAll.forEach((r, idx) => {
      if (r.points !== lastPts) { curRank = idx + 1; lastPts = r.points; }
      r.allRank = curRank;
    });

    const byCat = {};
    rankedAll.forEach(r => {
      if (!byCat[r.catId]) byCat[r.catId] = [];
      byCat[r.catId].push(r);
    });
    Object.values(byCat).forEach(arr => {
      let lp = -1;
      let cr = 0;
      arr.forEach((r, idx) => {
        if (r.points !== lp) { cr = idx + 1; lp = r.points; }
        r.catRank = cr;
      });
    });

    st.rows = rows;
    st.summary = { total: rows.length, photos, incomplete, stageShort, nsShort, minMet, limitFull };
  }

  async function loadAllData(force = false) {
    if (st.loading && !force) return;
    st.loading = true;
    try {
      if (force && typeof window.__aspClearReadCache === 'function') window.__aspClearReadCache();

      const [festArr, teams, cats, allItems, parts, regs, results] = await Promise.all([
        fetchTableAll('fest_settings'),
        fetchTableAll('teams', 'name'),
        fetchTableAll('categories', 'name'),
        fetchTableAll('items', 'name'),
        fetchTableAll('participants'),
        fetchTableAll('registrations'),
        fetchTableAll('results')
      ]);

      st.fest = festArr[0] || null;
      st.teams = teams;
      st.categories = cats;
      st.items = allItems.filter(it => {
        const w = String(it.wing || 'Arts').trim().toLowerCase();
        return isSports ? w === 'sports' : (w === '' || w === 'arts');
      });
      st.participants = parts;
      st.registrations = regs;
      st.results = results;

      st.teamsById = {};
      st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });
      st.catsById = {};
      st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
      st.itemsById = {};
      st.items.forEach(it => { st.itemsById[String(it.id)] = it; });

      computeUnifiedRows();
      st.loaded = true;
      bindRealtime();
      mountUnifiedParticipants();
    } finally {
      st.loading = false;
    }
  }

  function bindRealtime() {
    if (st.realtimeBound || typeof db === 'undefined' || typeof db.channel !== 'function') return;
    st.realtimeBound = true;
    try {
      const sched = () => {
        clearTimeout(window.__upmRtTimer);
        window.__upmRtTimer = setTimeout(() => loadAllData(true), 650);
      };
      db.channel('upm-unified-participants-sync')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'participants' }, sched)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'registrations' }, sched)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'results' }, sched)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, sched)
        .subscribe();
    } catch (_) {}
  }

  // =========================================================
  // 4. STYLES (CLEAN SINGLE-TABLE + 3-COLOR ROWS + ZERO LAG)
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('upmStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'upmStyles';
      style.textContent = `
        /* Permanently hide all 3 old duplicate participant panels & hidden legacy blocks */
        html body #phParticipantsStudio,
        html body #section-participants-status,
        html body #amUnifiedPartCard,
        html body #amPartSubBar,
        html body #amHiddenLegacyDock,
        html body [data-upm-legacy-hidden="1"] {
          display: none !important;
        }

        #upmMasterRoot {
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
          margin: 14px 0 24px;
          background: #ffffff;
          border: 1.5px solid #cbd5e1;
          border-radius: 22px;
          box-shadow: 0 12px 30px -22px rgba(15, 23, 42, 0.2);
          color: #0f172a;
          overflow: hidden;
        }
        body.fest-dark #upmMasterRoot {
          background: #0f172a;
          border-color: #334155;
          color: #f8fafc;
        }

        .upm-header {
          padding: 16px 20px 14px;
          background: linear-gradient(135deg, #eef2ff 0%, #f8fafc 100%);
          border-bottom: 1.5px solid #c7d2fe;
        }
        body.fest-dark .upm-header {
          background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%);
          border-bottom-color: #334155;
        }
        html body[data-fest-wing="Sports"] .upm-header {
          background: linear-gradient(135deg, #ecfdf5 0%, #f8fafc 100%);
          border-bottom-color: #a7f3d0;
        }

        .upm-title {
          margin: 0;
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 19px;
          font-weight: 900;
          color: #1e1b4b;
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        body.fest-dark .upm-title { color: #e0e7ff; }
        .upm-sub { margin: 4px 0 0; font-size: 12px; font-weight: 600; color: #475569; }
        body.fest-dark .upm-sub { color: #94a3b8; }

        .upm-body { padding: 14px 16px 18px; }

        .upm-toolbar {
          display: flex; flex-wrap: wrap; gap: 7px; align-items: center; margin-bottom: 11px;
        }
        .upm-mode-seg {
          display: inline-flex; padding: 3px; border-radius: 11px;
          background: #e2e8f0; gap: 3px;
        }
        body.fest-dark .upm-mode-seg { background: #1e293b; }

        html body button.upm-btn[type="button"] {
          border: 1.5px solid #cbd5e1 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          padding: 6.5px 12px;
          border-radius: 10px;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          white-space: nowrap;
        }
        body.fest-dark button.upm-btn[type="button"] {
          background: #1e293b !important; border-color: #475569 !important;
          color: #f8fafc !important; -webkit-text-fill-color: #f8fafc !important;
        }
        html body button.upm-btn.primary[type="button"] {
          border-color: transparent !important; background: linear-gradient(135deg, #4f46e5, #7c3aed) !important;
          color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }
        html body button.upm-btn.pdf[type="button"] {
          border-color: transparent !important; background: #dc2626 !important;
          color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }
        html body button.upm-btn.excel[type="button"] {
          border-color: transparent !important; background: #059669 !important;
          color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }
        html body button.upm-btn.email[type="button"] {
          border-color: transparent !important; background: #0284c7 !important;
          color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }
        html body button.upm-btn.wa[type="button"] {
          border-color: transparent !important; background: #16a34a !important;
          color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }
        html body button.upm-btn.danger-soft[type="button"] {
          border-color: #fca5a5 !important; background: #fef2f2 !important;
          color: #b91c1c !important; -webkit-text-fill-color: #b91c1c !important;
        }
        html body button.upm-btn.mini[type="button"] { padding: 4.5px 9px; font-size: 11px; border-radius: 8px; }

        .upm-filters {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
          gap: 8px;
          padding: 10px 12px;
          border-radius: 14px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          margin-bottom: 10px;
        }
        body.fest-dark .upm-filters { background: #1e293b; border-color: #334155; }
        .upm-inp, .upm-sel {
          width: 100% !important; border: 1.5px solid #cbd5e1 !important; border-radius: 10px !important;
          padding: 7px 10px !important; font-size: 12px !important; font-weight: 700 !important;
          background: #ffffff !important; color: #0f172a !important; outline: none; box-sizing: border-box; font-family: inherit;
        }
        body.fest-dark .upm-inp, body.fest-dark .upm-sel {
          background: #0f172a !important; border-color: #475569 !important; color: #f8fafc !important;
        }

        /* 3-Color Filter Chips */
        .upm-chips { display: flex; flex-wrap: wrap; gap: 7px; margin-bottom: 12px; }
        html body button.upm-chip[type="button"] {
          padding: 5px 11px; border-radius: 999px; font-size: 11.5px; font-weight: 800;
          cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 5px;
        }
        html body button.upm-chip.active[type="button"] { outline: 2.5px solid #4f46e5 !important; outline-offset: 1px; }
        html body button.upm-c-all[type="button"] { background: #f1f5f9 !important; color: #334155 !important; -webkit-text-fill-color: #334155 !important; border: 1px solid #cbd5e1 !important; }
        html body button.upm-c-red[type="button"] { background: #fee2e2 !important; color: #b91c1c !important; -webkit-text-fill-color: #b91c1c !important; border: 1px solid #fca5a5 !important; }
        html body button.upm-c-warn[type="button"] { background: #fff1f2 !important; color: #9f1239 !important; -webkit-text-fill-color: #9f1239 !important; border: 1.5px solid #e11d48 !important; }
        html body button.upm-c-blue[type="button"] { background: #dbeafe !important; color: #1d4ed8 !important; -webkit-text-fill-color: #1d4ed8 !important; border: 1px solid #93c5fd !important; }
        html body button.upm-c-black[type="button"] { background: #e2e8f0 !important; color: #000000 !important; -webkit-text-fill-color: #000000 !important; border: 1px solid #475569 !important; }

        /* Single Master Table */
        .upm-tbl-wrap {
          overflow-x: auto;
          border: 1.5px solid #e2e8f0;
          border-radius: 14px;
        }
        body.fest-dark .upm-tbl-wrap { border-color: #334155; }
        .upm-tbl { width: 100%; border-collapse: collapse; font-size: 12.5px; }
        .upm-tbl th {
          background: #f1f5f9; padding: 10px 8px; text-align: left;
          font-size: 10.5px; font-weight: 800; text-transform: uppercase; color: #334155;
          border-bottom: 1.5px solid #e2e8f0; white-space: nowrap;
        }
        body.fest-dark .upm-tbl th { background: #1e293b; color: #cbd5e1; border-color: #334155; }
        .upm-tbl td { padding: 8px; border-bottom: 1px solid #e2e8f0; vertical-align: middle; }
        body.fest-dark .upm-tbl td { border-color: #1e293b; }

        /* 3-Color Row Highlighting (Pure CSS, Zero Box-Shadow for 60fps!) */
        .upm-row-red, .upm-row-red td { background-color: #fef2f2; color: #b91c1c; }
        .upm-row-red td:first-child { border-left: 4px solid #dc2626; }
        .upm-row-blue, .upm-row-blue td { background-color: #eff6ff; color: #1d4ed8; }
        .upm-row-blue td:first-child { border-left: 4px solid #2563eb; }
        .upm-row-black, .upm-row-black td { background-color: #f1f5f9; color: #000000; }
        .upm-row-black td:first-child { border-left: 4px solid #000000; }

        body.fest-dark .upm-row-red, body.fest-dark .upm-row-red td { background-color: rgba(220, 38, 38, 0.16); color: #fca5a5; }
        body.fest-dark .upm-row-blue, body.fest-dark .upm-row-blue td { background-color: rgba(37, 99, 235, 0.16); color: #93c5fd; }
        body.fest-dark .upm-row-black, body.fest-dark .upm-row-black td { background-color: rgba(15, 23, 42, 0.9); color: #f1f5f9; }
        body.fest-dark .upm-row-black td:first-child { border-left: 4px solid #cbd5e1; }

        .upm-av {
          width: 38px; height: 38px; border-radius: 10px; object-fit: cover;
          border: 1.5px solid #cbd5e1; display: block; cursor: pointer;
        }
        .upm-av-init {
          width: 38px; height: 38px; border-radius: 10px;
          background: rgba(255, 255, 255, 0.72); border: 1px dashed #94a3b8;
          display: inline-flex; align-items: center; justify-content: center;
          font-weight: 900; font-size: 12px; cursor: pointer;
        }
        body.fest-dark .upm-av-init { background: rgba(15, 23, 42, 0.6); }

        .upm-name-btn {
          background: transparent !important; border: none !important; padding: 0 !important;
          font-size: 13.5px; font-weight: 900; cursor: pointer; text-align: left;
          text-decoration: underline; text-underline-offset: 2px;
          color: inherit !important; -webkit-text-fill-color: inherit !important;
        }
        .upm-alert-pill {
          display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 999px;
          font-size: 10px; font-weight: 900; background: #dc2626; color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important; margin-left: 6px; white-space: nowrap;
        }
        .upm-pill {
          display: inline-flex; align-items: center; padding: 2.5px 8px; border-radius: 999px;
          font-size: 11px; font-weight: 900; white-space: nowrap;
        }
        .upm-p-short { background: #dc2626; color: #ffffff !important; -webkit-text-fill-color: #ffffff !important; }
        .upm-p-red { background: #fee2e2; color: #b91c1c; border: 1px solid #fca5a5; }
        .upm-p-blue { background: #dbeafe; color: #1d4ed8; border: 1px solid #93c5fd; }
        .upm-p-black { background: #e2e8f0; color: #000000; border: 1px solid #475569; }
        .upm-p-slate { background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; }
        .upm-p-gold { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }

        /* Modals */
        .upm-modal-bg {
          position: fixed !important; inset: 0 !important; z-index: 2147483645 !important;
          background: rgba(2, 6, 23, 0.78) !important; backdrop-filter: blur(5px);
          display: flex !important; align-items: center; justify-content: center; padding: 14px;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
        }
        .upm-modal-card {
          width: 100%; max-width: 660px; max-height: 92vh; overflow-y: auto;
          background: #ffffff; color: #0f172a; border-radius: 22px; padding: 18px 20px;
          box-shadow: 0 28px 75px rgba(0, 0, 0, 0.5);
        }
        body.fest-dark .upm-modal-card { background: #0f172a; color: #f8fafc; border: 1px solid #334155; }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 5. SURGICAL HIDER FOR OLD DUPLICATE TABLE INSIDE 5. PARTICIPANTS
  //    (Preserves Add Student form + Bulk CSV Import 100% intact!)
  // =========================================================
  function hideLegacyDuplicateTables(secParts) {
    if (!secParts) return;

    function scanContainer(container, depth = 0) {
      if (!container || depth > 3) return;
      Array.from(container.children).forEach(ch => {
        if (ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE') return;
        if (ch.id === 'upmMasterRoot' || ch.id === 'rvhAdminPartTabs' || ch.id === 'rvhAdminRegRoot') return;

        // Explicitly hide old known duplicate roots
        if (ch.id === 'phParticipantsStudio' || ch.id === 'section-participants-status' || ch.id === 'amUnifiedPartCard' || ch.id === 'amPartSubBar' || ch.id === 'amHiddenLegacyDock') {
          ch.setAttribute('data-upm-legacy-hidden', '1');
          return;
        }

        const txt = ch.textContent || '';
        const hasAddForm = /Participant\s+Registration|മത്സരാർത്ഥികളുടെ\s+രജിസ്ട്രേഷൻ/i.test(txt) && Boolean(ch.querySelector('input, form'));
        const hasBulkImport = /Excel\s*\/\s*CSV\s+Bulk\s+Import|Bulk\s+Upload\s+Participants/i.test(txt);
        const hasLegacyDupTable =
          Boolean(ch.querySelector('table')) ||
          /Search\s+by\s+name\s+or\s+Admission\s+Number|Participants\s+Directory\s*&\s*Photo\s+Manager|Participants\s+Status\s*&\s*Points|Registration\s+Count\s*&\s*Compliance\s+Monitor/i.test(txt);

        if (hasLegacyDupTable && !hasAddForm && !hasBulkImport) {
          ch.setAttribute('data-upm-legacy-hidden', '1');
        } else if (hasLegacyDupTable && (hasAddForm || hasBulkImport)) {
          // Mixed wrapper: descend one level so Add Form & Bulk Import stay visible while old table is hidden!
          scanContainer(ch, depth + 1);
        }
      });
    }

    scanContainer(secParts, 0);
  }

  // =========================================================
  // 6. FILTER & SORT PIPELINE
  // =========================================================
  function getFilteredRows() {
    const q = st.search.trim().toLowerCase();
    let list = st.rows.filter(r => {
      if (st.filterTeam && r.teamId !== st.filterTeam) return false;
      if (st.filterCat && r.catId !== st.filterCat) return false;
      if (st.filterClass && r.stuClass !== st.filterClass) return false;
      if (st.filterProg && !r.itemIdsSet.has(st.filterProg)) return false;
      if (st.filterPhoto === 'with' && !r.photoUrl) return false;
      if (st.filterPhoto === 'missing' && r.photoUrl) return false;
      if (st.filterPoints === 'with' && r.points <= 0) return false;
      if (st.filterPoints === 'zero' && r.points > 0) return false;

      if (st.quickChip === 'incomplete' && !r.incomplete) return false;
      if (st.quickChip === 'stage_short' && !r.stageShort) return false;
      if (st.quickChip === 'ns_short' && !r.nsShort) return false;
      if (st.quickChip === 'blue' && r.tier !== 'blue') return false;
      if (st.quickChip === 'black' && r.tier !== 'black') return false;

      if (q) {
        const hay = `#${r.admNo} ${r.name} ${r.teamName} ${r.catName} ${r.stuClass}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (st.sortBy === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else if (st.sortBy === 'points') list.sort((a, b) => b.points - a.points || sortAdmCompare(a.admNo, b.admNo));
    else if (st.sortBy === 'total') list.sort((a, b) => b.totalEntries - a.totalEntries || sortAdmCompare(a.admNo, b.admNo));
    else if (st.sortBy === 'team') list.sort((a, b) => a.teamName.localeCompare(b.teamName) || sortAdmCompare(a.admNo, b.admNo));
    else list.sort((a, b) => sortAdmCompare(a.admNo, b.admNo) || a.name.localeCompare(b.name));

    return list;
  }

  // =========================================================
  // 7. MODALS: STUDENT DETAILS, EDIT STUDENT, SET LIMITS, BULK PHOTOS
  // =========================================================
  function openStudentDetailModal(row) {
    document.getElementById('upmDetailModal')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'upmDetailModal';
    wrap.className = 'upm-modal-bg';
    const alertTxt = buildShortfallBadge(row);

    wrap.innerHTML = `
      <div class="upm-modal-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;border-bottom:1px solid #e2e8f0;padding-bottom:12px;">
          <div style="display:flex;align-items:center;gap:12px;">
            ${row.photoUrl
              ? `<img src="${esc(row.photoUrl)}" class="upm-av" style="width:54px;height:54px;" />`
              : `<span class="upm-av-init" style="width:54px;height:54px;font-size:17px;">${esc(row.name.slice(0, 2).toUpperCase())}</span>`
            }
            <div>
              <div style="font-size:11.5px;font-weight:800;opacity:0.76;">
                #${esc(row.admNo)} • 🚩 ${esc(row.teamName)} • 🏷️ ${esc(row.catName)}${row.stuClass ? ` • Class ${esc(row.stuClass)}` : ''}
              </div>
              <h3 style="margin:2px 0 0;font-size:19px;font-weight:900;">${esc(row.name)}</h3>
            </div>
          </div>
          <button type="button" id="upmDetX" class="upm-btn mini">✕ Close</button>
        </div>

        ${alertTxt ? `<div style="margin-top:12px;padding:9px 12px;border-radius:11px;background:#dc2626;color:#fff;font-size:12.5px;font-weight:900;">${esc(alertTxt)}</div>` : ''}

        <div style="display:flex;flex-wrap:wrap;gap:6px;margin:12px 0;">
          ${isSports
            ? `<span class="upm-pill ${row.sportsShort ? 'upm-p-short' : 'upm-p-blue'}">⚽ Sports: ${row.sportsCnt}/${row.lim.maxSports}</span>`
            : `<span class="upm-pill ${row.stageShort ? 'upm-p-short' : 'upm-p-blue'}">🎭 Stage: ${row.stageCnt}/${row.lim.maxStage}</span>
               <span class="upm-pill ${row.nsShort ? 'upm-p-short' : 'upm-p-blue'}">✍️ Non-Stage: ${row.nonStageCnt}/${row.lim.maxNonStage}</span>`
          }
          <span class="upm-pill upm-p-slate">📊 Ind. Total: ${row.indTotal}${row.groupCnt > 0 ? ` (+${row.groupCnt} Grp)` : ''}</span>
          <span class="upm-pill upm-p-gold">🏆 Points: ${row.points}${row.catRank ? ` • Cat #${row.catRank}` : ''}${row.allRank ? ` • All #${row.allRank}` : ''}</span>
        </div>

        <div style="font-size:12.5px;font-weight:900;margin:10px 0 7px;">Registered ${activeWing} Programs (${row.regs.length}):</div>
        ${row.regs.length === 0
          ? `<div style="padding:12px;border-radius:11px;background:#fef2f2;color:#b91c1c;font-size:12px;font-weight:700;">No ${activeWing} programs registered yet.</div>`
          : `<div style="display:flex;flex-direction:column;gap:6px;">
              ${row.regs.map(({ reg, item }, i) => {
                const resHit = row.results.find(x => String(x.item.id) === String(item.id));
                const ts = fmtRegTs(reg);
                return `
                  <div style="padding:8px 11px;border-radius:11px;border:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                    <div>
                      <div style="font-weight:800;font-size:12.5px;">
                        ${i + 1}. ${item.item_code ? `<span style="color:#4f46e5;">[${esc(item.item_code)}]</span> ` : ''}${esc(item.name)}
                        ${reg.code_letter ? `<span class="upm-pill upm-p-blue" style="margin-left:4px;">Code ${esc(reg.code_letter)}</span>` : ''}
                      </div>
                      <div style="font-size:10.5px;opacity:0.75;font-weight:700;">
                        ${isExcludedFromIndividual(item) ? '👥 ' + esc(getItemType(item)) : (isSports ? '⚽ Sports' : (isNonStageItem(item) ? '✍️ Non-Stage' : '🎭 Stage'))}
                        ${reg.item_title ? ` • 🎵 ${esc(reg.item_title)}` : ''}
                        ${ts ? ` • 🕒 ${esc(ts)}` : ''}
                      </div>
                    </div>
                    ${resHit ? `<span class="upm-pill upm-p-gold">${resHit.pos ? `#${resHit.pos} ` : ''}${resHit.grade ? `Gr ${resHit.grade} • ` : ''}${resHit.pts} Pts</span>` : ''}
                  </div>
                `;
              }).join('')}
            </div>`
        }
      </div>
    `;
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.body.appendChild(wrap);
    document.getElementById('upmDetX').onclick = () => wrap.remove();
  }

  function openEditStudentModal(row) {
    document.getElementById('upmEditModal')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'upmEditModal';
    wrap.className = 'upm-modal-bg';

    wrap.innerHTML = `
      <div class="upm-modal-card" style="max-width:480px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h3 style="margin:0;font-size:17px;font-weight:900;">✏️ Edit Participant</h3>
          <button type="button" id="upmEdX" class="upm-btn mini">✕</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:9px;">
          <div>
            <label style="font-size:11px;font-weight:800;display:block;margin-bottom:3px;">Admission No</label>
            <input id="upmEdAdm" class="upm-inp" type="text" value="${esc(row.admNo)}" />
          </div>
          <div>
            <label style="font-size:11px;font-weight:800;display:block;margin-bottom:3px;">Student Name</label>
            <input id="upmEdName" class="upm-inp" type="text" value="${esc(row.name)}" />
          </div>
          <div>
            <label style="font-size:11px;font-weight:800;display:block;margin-bottom:3px;">Team</label>
            <select id="upmEdTeam" class="upm-sel">
              ${st.teams.map(t => `<option value="${esc(t.id)}" ${row.teamId === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label style="font-size:11px;font-weight:800;display:block;margin-bottom:3px;">Category</label>
            <select id="upmEdCat" class="upm-sel">
              ${st.categories.map(c => `<option value="${esc(c.id)}" ${row.catId === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label style="font-size:11px;font-weight:800;display:block;margin-bottom:3px;">Class (Optional)</label>
            <input id="upmEdCls" class="upm-inp" type="text" value="${esc(row.stuClass)}" />
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px;">
            <button type="button" id="upmEdCancel" class="upm-btn">Cancel</button>
            <button type="button" id="upmEdSave" class="upm-btn primary">💾 Save Changes</button>
          </div>
        </div>
      </div>
    `;
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    document.getElementById('upmEdX').onclick = close;
    document.getElementById('upmEdCancel').onclick = close;

    document.getElementById('upmEdSave').onclick = async e => {
      const btn = e.currentTarget;
      const admVal = document.getElementById('upmEdAdm').value.trim();
      const nameVal = document.getElementById('upmEdName').value.trim();
      const teamVal = document.getElementById('upmEdTeam').value;
      const catVal = document.getElementById('upmEdCat').value;
      const clsVal = document.getElementById('upmEdCls').value.trim();
      if (!nameVal) { notify('Student name cannot be empty.', true); return; }

      btn.disabled = true;
      const payload = { name: nameVal, team_id: teamVal, category_id: catVal };
      const pObj = row.p;
      if ('admission_no' in pObj) payload.admission_no = admVal;
      else if ('chest_no' in pObj) payload.chest_no = admVal;
      else payload.admission_no = admVal;

      if ('class_name' in pObj) payload.class_name = clsVal;
      else if ('student_class' in pObj) payload.student_class = clsVal;
      else if ('class' in pObj) payload.class = clsVal;
      else if ('std' in pObj) payload.std = clsVal;

      const res = await restMutate(`participants?id=eq.${encodeURIComponent(row.pid)}`, 'PATCH', payload);
      btn.disabled = false;
      if (!res.ok) { notify('Update failed: ' + res.error, true); return; }
      close();
      notify('✅ Participant updated!');
      loadAllData(true);
    };
  }

  function openSetLimitsModal() {
    document.getElementById('upmLimModal')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'upmLimModal';
    wrap.className = 'upm-modal-bg';

    wrap.innerHTML = `
      <div class="upm-modal-card" style="max-width:740px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <h3 style="margin:0;font-size:17px;font-weight:900;">⚙️ Set ${activeWing} Category Min / Max Limits</h3>
          <button type="button" id="upmLimX" class="upm-btn mini">✕ Close</button>
        </div>
        <div style="overflow-x:auto;border:1px solid #e2e8f0;border-radius:12px;">
          <table class="upm-tbl">
            <thead>
              <tr>
                <th>Category</th>
                ${isSports
                  ? '<th>Min Sports</th><th>Max Sports</th><th>Max Total</th>'
                  : '<th>Min Stage</th><th>Max Stage</th><th>Min Non-Stage</th><th>Max Non-Stage</th><th>Max Total</th>'
                }
              </tr>
            </thead>
            <tbody>
              ${st.categories.map(c => {
                const l = getCatLimits(c);
                return `
                  <tr data-upm-lim-cat="${esc(c.id)}">
                    <td><strong>${esc(c.name)}</strong></td>
                    ${isSports ? `
                      <td><input type="number" min="0" class="upm-inp" data-f="min_sports" value="${l.minSports}" style="max-width:75px !important;" /></td>
                      <td><input type="number" min="1" class="upm-inp" data-f="max_sports" value="${l.maxSports}" style="max-width:75px !important;" /></td>
                      <td><input type="number" min="0" class="upm-inp" data-f="max_total" value="${l.maxTotal}" style="max-width:75px !important;" /></td>
                    ` : `
                      <td><input type="number" min="0" class="upm-inp" data-f="min_stage" value="${l.minStage}" style="max-width:72px !important;" /></td>
                      <td><input type="number" min="1" class="upm-inp" data-f="max_stage" value="${l.maxStage}" style="max-width:72px !important;" /></td>
                      <td><input type="number" min="0" class="upm-inp" data-f="min_non_stage" value="${l.minNonStage}" style="max-width:72px !important;" /></td>
                      <td><input type="number" min="1" class="upm-inp" data-f="max_non_stage" value="${l.maxNonStage}" style="max-width:72px !important;" /></td>
                      <td><input type="number" min="0" class="upm-inp" data-f="max_total" value="${l.maxTotal}" style="max-width:72px !important;" /></td>
                    `}
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">
          <button type="button" id="upmLimCancel" class="upm-btn">Cancel</button>
          <button type="button" id="upmLimSave" class="upm-btn primary">💾 Save All Category Limits</button>
        </div>
      </div>
    `;
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    document.getElementById('upmLimX').onclick = close;
    document.getElementById('upmLimCancel').onclick = close;

    document.getElementById('upmLimSave').onclick = async e => {
      const btn = e.currentTarget;
      btn.disabled = true;
      for (const tr of Array.from(wrap.querySelectorAll('[data-upm-lim-cat]'))) {
        const cid = tr.dataset.upmLimCat;
        const catObj = st.catsById[cid] || {};
        const payload = {};
        tr.querySelectorAll('input[data-f]').forEach(inp => {
          const k = inp.dataset.f;
          if (k in catObj || !Object.keys(catObj).length) {
            payload[k] = Math.max(0, Number(inp.value) || 0);
          }
        });
        if (Object.keys(payload).length > 0) {
          await restMutate(`categories?id=eq.${encodeURIComponent(cid)}`, 'PATCH', payload);
        }
      }
      btn.disabled = false;
      close();
      notify(`✅ ${activeWing} category limits updated!`);
      loadAllData(true);
    };
  }

  async function handleBulkPhotoUploadFiles(files) {
    const imgs = Array.from(files || []).filter(f => f && /^image\//i.test(f.type || ''));
    if (!imgs.length) return;

    const byAdm = {};
    const byName = {};
    st.rows.forEach(r => {
      if (r.admNo) byAdm[r.admNo.toLowerCase()] = r;
      if (r.name) byName[r.name.toLowerCase().replace(/[^a-z0-9]/g, '')] = r;
    });

    let matched = 0;
    let skipped = 0;
    notify(`⏳ Matching & uploading ${imgs.length} student photo(s)...`);

    for (const file of imgs) {
      const base = String(file.name || '').replace(/\.[^/.]+$/, '').trim();
      const admKey = base.replace(/^#/, '').split(/[\s_-]+/)[0].toLowerCase();
      const nameKey = base.toLowerCase().replace(/[^a-z0-9]/g, '');
      const target = byAdm[admKey] || byAdm[base.replace(/^#/, '').toLowerCase()] || byName[nameKey] || null;
      if (!target) { skipped++; continue; }
      try {
        await uploadStudentPhotoToDb(target.p, file);
        matched++;
      } catch (_) {
        skipped++;
      }
    }

    notify(`✅ Uploaded ${matched} photo(s)${skipped ? ` (${skipped} unmatched filename)` : ''}!`, matched === 0);
    loadAllData(true);
  }

  // =========================================================
  // 8. EXPORTS (COPY / PDF / EXCEL / EMAIL / WHATSAPP)
  // =========================================================
  function buildPlainSummary(rows) {
    const title = `${activeWing} Participants Manager (${rows.length}/${st.summary.total})`;
    const lines = [title, '----------------------------------------'];
    rows.slice(0, 150).forEach(r => {
      const counts = isSports ? `Sprt:${r.sportsCnt}/${r.lim.maxSports}` : `Stg:${r.stageCnt}/${r.lim.maxStage} NS:${r.nonStageCnt}/${r.lim.maxNonStage}`;
      lines.push(`#${r.admNo} ${r.name} | ${r.teamName} | ${r.catName} | ${counts} | Tot:${r.indTotal} | Pts:${r.points} | ${buildStatusText(r)}`);
    });
    return lines.join('\n');
  }

  function printPdf(rows) {
    if (!rows.length) { notify('No participants to print.', true); return; }
    const w = window.open('', '_blank');
    if (!w) { notify('Allow pop-ups to print PDF.', true); return; }
    w.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8" /><title>${activeWing} Participants Master List</title>
      <style>
        @page{size:A4 landscape;margin:10mm;}
        body{font-family:system-ui,sans-serif;color:#0f172a;margin:0;}
        h2{margin:0 0 8px;text-align:center;color:#1e1b4b;}
        table{width:100%;border-collapse:collapse;font-size:10.5px;}
        th,td{border:1px solid #cbd5e1;padding:5px 7px;text-align:left;}
        th{background:#f1f5f9;font-size:9.5px;text-transform:uppercase;}
      </style></head><body>
      <h2>${activeWing} Participants Manager — Directory, Status, Points & Compliance (${rows.length})</h2>
      <table>
        <thead><tr>
          <th>Adm No</th><th>Student Name</th><th>Team</th><th>Category</th><th>Class</th>
          ${isSports ? '<th>Sports</th>' : '<th>Stage</th><th>Non-Stage</th>'}
          <th>Total</th><th>Points</th><th>Rank</th><th>Status</th>
        </tr></thead>
        <tbody>
          ${rows.map(r => `<tr>
            <td>#${esc(r.admNo)}</td><td><strong>${esc(r.name)}</strong></td><td>${esc(r.teamName)}</td>
            <td>${esc(r.catName)}</td><td>${esc(r.stuClass || '—')}</td>
            ${isSports ? `<td>${r.sportsCnt}/${r.lim.maxSports}</td>` : `<td>${r.stageCnt}/${r.lim.maxStage}</td><td>${r.nonStageCnt}/${r.lim.maxNonStage}</td>`}
            <td>${r.indTotal}${r.groupCnt ? ` +${r.groupCnt} Grp` : ''}</td>
            <td>${r.points}</td>
            <td>${r.catRank ? `C#${r.catRank} / A#${r.allRank}` : '—'}</td>
            <td>${esc(buildStatusText(r))}</td>
          </tr>`).join('')}
        </tbody>
      </table>
      <script>window.onload=function(){setTimeout(function(){window.print();},300);}<\/script></body></html>`);
    w.document.close();
  }

  async function exportExcel(rows) {
    if (!rows.length) { notify('No participants to export.', true); return; }
    try {
      const XLSX = await ensureSheetJS();
      const sheetData = rows.map(r => ({
        'Admission No': r.admNo,
        'Student Name': r.name,
        'Team': r.teamName,
        'Category': r.catName,
        'Class': r.stuClass,
        'Has Photo': r.photoUrl ? 'Yes' : 'No',
        ...(isSports
          ? { 'Sports': `${r.sportsCnt}/${r.lim.maxSports}` }
          : { 'Stage': `${r.stageCnt}/${r.lim.maxStage}`, 'Non-Stage': `${r.nonStageCnt}/${r.lim.maxNonStage}` }),
        'Individual Total': r.indTotal,
        'Group / General': r.groupCnt,
        'Points': r.points,
        'Category Rank': r.catRank || '',
        'Overall Rank': r.allRank || '',
        'Compliance Status': buildStatusText(r).replace(/^[^\w]+/, '')
      }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheetData), 'Participants_Master');
      XLSX.writeFile(wb, `${activeWing}_Participants_Master_${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify('✅ Excel exported!');
    } catch (err) {
      notify('Excel error: ' + err.message, true);
    }
  }

  // =========================================================
  // 9. SINGLE UNIFIED MASTER VIEW RENDERER
  // =========================================================
  function mountUnifiedParticipants() {
    if (isMounting) return;
    const secParts = document.getElementById('section-participants');
    if (!secParts) return;

    isMounting = true;
    try {
      injectStyles();
      hideLegacyDuplicateTables(secParts);

      let root = document.getElementById('upmMasterRoot');
      if (!root) {
        root = document.createElement('div');
        root.id = 'upmMasterRoot';
        secParts.appendChild(root);
      }

      // Hide cleanly when "All Teams Registrations & Timestamps" tab is active
      const rvhRegRoot = document.getElementById('rvhAdminRegRoot');
      const rvhOpen = Boolean(rvhRegRoot && rvhRegRoot.offsetParent !== null && getComputedStyle(rvhRegRoot).display !== 'none');
      if (rvhOpen) {
        root.style.setProperty('display', 'none', 'important');
        return;
      } else {
        root.style.removeProperty('display');
      }

      if (secParts.offsetParent === null) return;
      renderUnifiedTable(root);
    } finally {
      isMounting = false;
    }
  }

  function renderUnifiedTable(root) {
    if (!root) return;
    const filtered = getFilteredRows();
    const sm = st.summary;
    const allClasses = Array.from(new Set(st.rows.map(r => r.stuClass).filter(Boolean))).sort();

    const rvhBar = document.getElementById('rvhAdminPartTabs');
    if (rvhBar) {
      const dirTab = rvhBar.querySelector('[data-rvh-atab="directory"]');
      if (dirTab && dirTab.textContent.trim() !== '👥 Participants Manager') {
        dirTab.textContent = '👥 Participants Manager';
      }
    }

    root.innerHTML = `
      <div class="upm-header">
        <h2 class="upm-title">
          <span>👥 Participants Manager — Directory, Photos, Status, Points &amp; Compliance (${filtered.length} / ${sm.total})</span>
        </h2>
        <p class="upm-sub">
          Single unified view — every student appears once. Click any student's name for full program &amp; rank details •
          📷 Photos: <strong>${sm.photos} / ${sm.total}</strong> •
          🔴 Below Min: <strong>${sm.incomplete}</strong> •
          🔵 Min Met: <strong>${sm.minMet}</strong> •
          ⚫ Limit Full: <strong>${sm.limitFull}</strong>
        </p>
      </div>

      <div class="upm-body">
        <div class="upm-toolbar">
          <div class="upm-mode-seg">
            <button type="button" class="upm-btn mini ${st.resultMode === 'published' ? 'primary' : ''}" data-upm-rm="published">🚀 Published (P)</button>
            <button type="button" class="upm-btn mini ${st.resultMode === 'all' ? 'primary' : ''}" data-upm-rm="all">📥 All Entered</button>
          </div>
          <button type="button" id="upmBulkPhotoBtn" class="upm-btn primary">📷 Bulk Upload Photos</button>
          <input id="upmBulkPhotoInp" type="file" accept="image/*" multiple style="display:none;" />
          <button type="button" id="upmSetLimitsBtn" class="upm-btn">⚙️ Set ${activeWing} Limits</button>
          <button type="button" id="upmBulkDelBtn" class="upm-btn danger-soft">
            🗑️ Bulk Delete${st.selectedIds.size > 0 ? ` (${st.selectedIds.size})` : ''}
          </button>
          <button type="button" id="upmCopyBtn" class="upm-btn">📋 Copy</button>
          <button type="button" id="upmPdfBtn" class="upm-btn pdf">📄 PDF</button>
          <button type="button" id="upmXlsBtn" class="upm-btn excel">📊 Excel</button>
          <button type="button" id="upmEmailBtn" class="upm-btn email">✉️ Email</button>
          <button type="button" id="upmWaBtn" class="upm-btn wa">💬 WhatsApp</button>
          <button type="button" id="upmSyncBtn" class="upm-btn">🔄 Sync</button>
        </div>

        <div class="upm-filters">
          <input id="upmSearchInp" class="upm-inp" type="text" value="${esc(st.search)}" placeholder="🔍 Search Adm No, Name, Class..." />
          <select id="upmFilTeam" class="upm-sel">
            <option value="">🚩 All Teams (${st.teams.length})</option>
            ${st.teams.map(t => `<option value="${esc(t.id)}" ${st.filterTeam === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
          </select>
          <select id="upmFilCat" class="upm-sel">
            <option value="">🏷️ All Categories (${st.categories.length})</option>
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${st.filterCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          <select id="upmFilCls" class="upm-sel">
            <option value="">🏫 All Classes (${allClasses.length})</option>
            ${allClasses.map(cl => `<option value="${esc(cl)}" ${st.filterClass === cl ? 'selected' : ''}>${esc(cl)}</option>`).join('')}
          </select>
          <select id="upmFilProg" class="upm-sel">
            <option value="">🎭 All Programs (${st.items.length})</option>
            ${st.items.map(it => `<option value="${esc(it.id)}" ${st.filterProg === String(it.id) ? 'selected' : ''}>${it.item_code ? '[' + esc(it.item_code) + '] ' : ''}${esc(it.name)}</option>`).join('')}
          </select>
          <select id="upmFilPhoto" class="upm-sel">
            <option value="all" ${st.filterPhoto === 'all' ? 'selected' : ''}>📷 All Photos</option>
            <option value="with" ${st.filterPhoto === 'with' ? 'selected' : ''}>✅ With Photo (${sm.photos})</option>
            <option value="missing" ${st.filterPhoto === 'missing' ? 'selected' : ''}>❌ No Photo (${sm.total - sm.photos})</option>
          </select>
          <select id="upmFilPts" class="upm-sel">
            <option value="all" ${st.filterPoints === 'all' ? 'selected' : ''}>🏆 Any Points</option>
            <option value="with" ${st.filterPoints === 'with' ? 'selected' : ''}>⭐ With Points (&gt;0)</option>
            <option value="zero" ${st.filterPoints === 'zero' ? 'selected' : ''}>0 Points</option>
          </select>
          <select id="upmSortSel" class="upm-sel">
            <option value="adm" ${st.sortBy === 'adm' ? 'selected' : ''}>↕️ Sort: Admission No</option>
            <option value="name" ${st.sortBy === 'name' ? 'selected' : ''}>↕️ Sort: Name (A–Z)</option>
            <option value="points" ${st.sortBy === 'points' ? 'selected' : ''}>↕️ Sort: Points (High)</option>
            <option value="total" ${st.sortBy === 'total' ? 'selected' : ''}>↕️ Sort: Programs (High)</option>
            <option value="team" ${st.sortBy === 'team' ? 'selected' : ''}>↕️ Sort: Team</option>
          </select>
        </div>

        <div class="upm-chips">
          <button type="button" class="upm-chip upm-c-all ${st.quickChip === 'all' ? 'active' : ''}" data-upm-chip="all">👥 All (${sm.total})</button>
          <button type="button" class="upm-chip upm-c-red ${st.quickChip === 'incomplete' ? 'active' : ''}" data-upm-chip="incomplete">🔴 Below Min (${sm.incomplete})</button>
          ${!isSports ? `
            <button type="button" class="upm-chip upm-c-warn ${st.quickChip === 'stage_short' ? 'active' : ''}" data-upm-chip="stage_short">🎭 Stage Min Short (${sm.stageShort})</button>
            <button type="button" class="upm-chip upm-c-warn ${st.quickChip === 'ns_short' ? 'active' : ''}" data-upm-chip="ns_short">✍️ Non-Stage Min Short (${sm.nsShort})</button>
          ` : ''}
          <button type="button" class="upm-chip upm-c-blue ${st.quickChip === 'blue' ? 'active' : ''}" data-upm-chip="blue">🔵 Min Reached (${sm.minMet})</button>
          <button type="button" class="upm-chip upm-c-black ${st.quickChip === 'black' ? 'active' : ''}" data-upm-chip="black">⚫ Limit Full (${sm.limitFull})</button>
        </div>

        <input id="upmSinglePhotoInp" type="file" accept="image/*" style="display:none;" />

        ${filtered.length === 0 ? `
          <div style="padding:32px 16px;text-align:center;border:1.5px dashed #cbd5e1;border-radius:14px;font-weight:700;opacity:0.76;">
            No participants match the selected filters.
          </div>
        ` : `
          <div class="upm-tbl-wrap">
            <table class="upm-tbl">
              <thead>
                <tr>
                  <th style="width:30px;"><input type="checkbox" id="upmChkAll" ${filtered.length > 0 && filtered.every(r => st.selectedIds.has(r.pid)) ? 'checked' : ''} /></th>
                  <th style="width:48px;">Photo</th>
                  <th>Adm No</th>
                  <th>Student Name (Click for Details)</th>
                  <th>Team</th>
                  <th>Category &amp; Class</th>
                  ${isSports ? '<th>⚽ Sports</th>' : '<th>🎭 Stage</th><th>✍️ Non-Stage</th>'}
                  <th>📊 Total</th>
                  <th>🏆 Points</th>
                  <th>🚦 Status</th>
                  <th>Photo &amp; Actions</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map(r => {
                  const rowCls = r.tier === 'black' ? 'upm-row-black' : (r.tier === 'blue' ? 'upm-row-blue' : 'upm-row-red');
                  const alertTxt = buildShortfallBadge(r);
                  const init = (r.name || '?').slice(0, 2).toUpperCase();
                  const stgPillCls = r.stageShort ? 'upm-p-short' : (r.tier === 'black' ? 'upm-p-black' : (r.stageMet ? 'upm-p-blue' : 'upm-p-red'));
                  const nsPillCls = r.nsShort ? 'upm-p-short' : (r.tier === 'black' ? 'upm-p-black' : (r.nsMet ? 'upm-p-blue' : 'upm-p-red'));
                  const spPillCls = r.sportsShort ? 'upm-p-short' : (r.tier === 'black' ? 'upm-p-black' : 'upm-p-blue');
                  const totPillCls = r.tier === 'black' ? 'upm-p-black' : (r.tier === 'blue' ? 'upm-p-blue' : 'upm-p-red');
                  const statPillCls = r.incomplete ? 'upm-p-short' : (r.tier === 'black' ? 'upm-p-black' : 'upm-p-blue');

                  return `
                    <tr class="${rowCls}" data-upm-pid="${esc(r.pid)}">
                      <td><input type="checkbox" data-upm-chk="${esc(r.pid)}" ${st.selectedIds.has(r.pid) ? 'checked' : ''} /></td>
                      <td>
                        ${r.photoUrl
                          ? `<img src="${esc(r.photoUrl)}" class="upm-av" data-upm-upbtn="${esc(r.pid)}" title="Click to change photo" />`
                          : `<span class="upm-av-init" data-upm-upbtn="${esc(r.pid)}" title="Click to upload photo">${esc(init)}</span>`
                        }
                      </td>
                      <td style="font-weight:900;white-space:nowrap;">#${esc(r.admNo || '—')}</td>
                      <td>
                        <div>
                          <button type="button" class="upm-name-btn" data-upm-det="${esc(r.pid)}">${esc(r.name)}</button>
                          ${alertTxt ? `<span class="upm-alert-pill">${esc(alertTxt)}</span>` : ''}
                        </div>
                        <div style="font-size:10.5px;opacity:0.78;font-weight:700;margin-top:2px;">
                          ${r.totalEntries} ${activeWing} program${r.totalEntries === 1 ? '' : 's'} registered${r.groupCnt > 0 ? ` (${r.indTotal} Ind + ${r.groupCnt} Grp)` : ''}
                        </div>
                      </td>
                      <td style="font-weight:800;white-space:nowrap;">${esc(r.teamName)}</td>
                      <td>
                        <div style="font-weight:800;">${esc(r.catName)}</div>
                        ${r.stuClass ? `<div style="font-size:10.5px;opacity:0.78;font-weight:700;">Class ${esc(r.stuClass)}</div>` : ''}
                      </td>
                      ${isSports ? `
                        <td><span class="upm-pill ${spPillCls}">${r.sportsShort ? '⚠️ ' : ''}${r.sportsCnt}/${r.lim.maxSports}</span></td>
                      ` : `
                        <td><span class="upm-pill ${stgPillCls}">${r.stageShort ? '⚠️ ' : (r.stageMet ? '✓ ' : '')}${r.stageCnt}/${r.lim.maxStage}</span></td>
                        <td><span class="upm-pill ${nsPillCls}">${r.nsShort ? '⚠️ ' : (r.nsMet ? '✓ ' : '')}${r.nonStageCnt}/${r.lim.maxNonStage}</span></td>
                      `}
                      <td style="white-space:nowrap;">
                        <span class="upm-pill ${totPillCls}">${r.indTotal}</span>
                        ${r.groupCnt > 0 ? `<span class="upm-pill upm-p-slate" style="margin-left:3px;">+${r.groupCnt}G</span>` : ''}
                      </td>
                      <td style="white-space:nowrap;">
                        <span style="font-weight:900;font-size:13.5px;">${r.points}</span>
                        ${r.catRank ? `<div style="font-size:10px;font-weight:800;opacity:0.8;">C#${r.catRank} • A#${r.allRank}</div>` : ''}
                      </td>
                      <td><span class="upm-pill ${statPillCls}">${esc(buildStatusText(r))}</span></td>
                      <td style="white-space:nowrap;">
                        <div style="display:inline-flex;gap:4px;align-items:center;">
                          <button type="button" class="upm-btn primary mini" data-upm-upbtn="${esc(r.pid)}" title="Upload / Change Photo">📷 ${r.photoUrl ? 'Change' : 'Upload'}</button>
                          <button type="button" class="upm-btn mini" data-upm-edit="${esc(r.pid)}" title="Edit Student">✏️</button>
                          <button type="button" class="upm-btn danger-soft mini" data-upm-del="${esc(r.pid)}" title="Delete Student">🗑️</button>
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

    bindTableEvents(root, filtered);
  }

  function bindTableEvents(root, filtered) {
    const rerender = () => renderUnifiedTable(root);

    root.querySelectorAll('[data-upm-rm]').forEach(b => {
      b.onclick = () => { st.resultMode = b.dataset.upmRm; computeUnifiedRows(); rerender(); };
    });

    const bulkPhotoInp = root.querySelector('#upmBulkPhotoInp');
    root.querySelector('#upmBulkPhotoBtn').onclick = () => bulkPhotoInp.click();
    bulkPhotoInp.onchange = e => {
      if (e.target.files && e.target.files.length) handleBulkPhotoUploadFiles(e.target.files);
      e.target.value = '';
    };

    root.querySelector('#upmSetLimitsBtn').onclick = openSetLimitsModal;
    root.querySelector('#upmSyncBtn').onclick = () => loadAllData(true);
    root.querySelector('#upmCopyBtn').onclick = () => { navigator.clipboard?.writeText(buildPlainSummary(filtered)); notify('✅ Copied to clipboard!'); };
    root.querySelector('#upmPdfBtn').onclick = () => printPdf(filtered);
    root.querySelector('#upmXlsBtn').onclick = () => exportExcel(filtered);
    root.querySelector('#upmEmailBtn').onclick = () => {
      window.location.href = `mailto:?subject=${encodeURIComponent(`${activeWing} Participants Summary`)}&body=${encodeURIComponent(buildPlainSummary(filtered))}`;
    };
    root.querySelector('#upmWaBtn').onclick = () => {
      window.open(`https://wa.me/?text=${encodeURIComponent(buildPlainSummary(filtered))}`, '_blank');
    };

    root.querySelector('#upmBulkDelBtn').onclick = async () => {
      if (st.selectedIds.size === 0) {
        notify('Tick the checkboxes next to the students you want to delete first.', false);
        return;
      }
      if (!confirm(`Permanently delete ${st.selectedIds.size} selected participant(s)? This cannot be undone.`)) return;
      for (const pid of Array.from(st.selectedIds)) {
        await restMutate(`registrations?participant_id=eq.${encodeURIComponent(pid)}`, 'DELETE');
        await restMutate(`participants?id=eq.${encodeURIComponent(pid)}`, 'DELETE');
      }
      st.selectedIds.clear();
      notify('🗑️ Selected participants deleted.');
      loadAllData(true);
    };

    const sr = root.querySelector('#upmSearchInp');
    if (sr) {
      sr.oninput = e => {
        st.search = e.target.value;
        clearTimeout(searchDebounce);
        searchDebounce = setTimeout(() => {
          rerender();
          const f = root.querySelector('#upmSearchInp');
          if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
        }, 90);
      };
    }

    root.querySelector('#upmFilTeam').onchange = e => { st.filterTeam = e.target.value; rerender(); };
    root.querySelector('#upmFilCat').onchange = e => { st.filterCat = e.target.value; rerender(); };
    root.querySelector('#upmFilCls').onchange = e => { st.filterClass = e.target.value; rerender(); };
    root.querySelector('#upmFilProg').onchange = e => { st.filterProg = e.target.value; rerender(); };
    root.querySelector('#upmFilPhoto').onchange = e => { st.filterPhoto = e.target.value; rerender(); };
    root.querySelector('#upmFilPts').onchange = e => { st.filterPoints = e.target.value; rerender(); };
    root.querySelector('#upmSortSel').onchange = e => { st.sortBy = e.target.value; rerender(); };

    root.querySelectorAll('[data-upm-chip]').forEach(b => {
      b.onclick = () => { st.quickChip = b.dataset.upmChip; rerender(); };
    });

    const chkAll = root.querySelector('#upmChkAll');
    if (chkAll) {
      chkAll.onchange = () => {
        if (chkAll.checked) filtered.forEach(r => st.selectedIds.add(r.pid));
        else filtered.forEach(r => st.selectedIds.delete(r.pid));
        rerender();
      };
    }

    // Delegated single click handler on table body (super fast!)
    const tbody = root.querySelector('tbody');
    const singlePhotoInp = root.querySelector('#upmSinglePhotoInp');
    let pendingPhotoRow = null;

    if (singlePhotoInp) {
      singlePhotoInp.onchange = async e => {
        const f = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!f || !pendingPhotoRow) return;
        const target = pendingPhotoRow;
        pendingPhotoRow = null;
        notify(`⏳ Uploading photo for ${target.name}...`);
        try {
          await uploadStudentPhotoToDb(target.p, f);
          notify(`✅ Photo saved for ${target.name}!`);
          computeUnifiedRows();
          rerender();
        } catch (err) {
          notify('Photo upload failed: ' + err.message, true);
        }
      };
    }

    if (tbody) {
      tbody.addEventListener('change', e => {
        const chk = e.target && e.target.closest('input[data-upm-chk]');
        if (!chk) return;
        const pid = chk.dataset.upmChk;
        if (chk.checked) st.selectedIds.add(pid);
        else st.selectedIds.delete(pid);
        const delBtn = root.querySelector('#upmBulkDelBtn');
        if (delBtn) delBtn.textContent = `🗑️ Bulk Delete${st.selectedIds.size > 0 ? ` (${st.selectedIds.size})` : ''}`;
      });

      tbody.addEventListener('click', async e => {
        const detBtn = e.target && e.target.closest('[data-upm-det]');
        if (detBtn) {
          const row = st.rows.find(r => r.pid === detBtn.dataset.upmDet);
          if (row) openStudentDetailModal(row);
          return;
        }
        const upBtn = e.target && e.target.closest('[data-upm-upbtn]');
        if (upBtn) {
          const row = st.rows.find(r => r.pid === upBtn.dataset.upmUpbtn);
          if (row && singlePhotoInp) { pendingPhotoRow = row; singlePhotoInp.click(); }
          return;
        }
        const edBtn = e.target && e.target.closest('[data-upm-edit]');
        if (edBtn) {
          const row = st.rows.find(r => r.pid === edBtn.dataset.upmEdit);
          if (row) openEditStudentModal(row);
          return;
        }
        const delBtn = e.target && e.target.closest('[data-upm-del]');
        if (delBtn) {
          const row = st.rows.find(r => r.pid === delBtn.dataset.upmDel);
          if (!row || !confirm(`Delete participant "${row.name}" (#${row.admNo})?`)) return;
          await restMutate(`registrations?participant_id=eq.${encodeURIComponent(row.pid)}`, 'DELETE');
          const res = await restMutate(`participants?id=eq.${encodeURIComponent(row.pid)}`, 'DELETE');
          if (!res.ok) { notify('Delete failed: ' + res.error, true); return; }
          st.selectedIds.delete(row.pid);
          notify(`🗑️ Deleted ${row.name}.`);
          loadAllData(true);
        }
      });
    }
  }

  // =========================================================
  // 10. BOOTSTRAP
  // =========================================================
  function boot() {
    injectStyles();
    setTimeout(() => loadAllData(false), 900);

    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (!btn) return;
      const txt = (btn.textContent || '').trim();

      if (btn.closest('#rvhAdminPartTabs')) {
        setTimeout(mountUnifiedParticipants, 50);
        return;
      }

      if (btn.closest('aside, nav, [id*="sidebar" i]') && /\bParticipants\b/i.test(txt) && !/All-Teams/i.test(txt)) {
        setTimeout(() => {
          if (!st.loaded) loadAllData(true);
          else mountUnifiedParticipants();
        }, 70);
      }

      // Auto-refresh when Admin adds a student or bulk uploads CSV
      if (/^\+?\s*Add$|^Bulk\s+Upload\s+Participants$/i.test(txt)) {
        setTimeout(() => loadAllData(true), 800);
        setTimeout(() => loadAllData(true), 1800);
      }
    }, true);

    // Lightweight observer ONLY on #section-participants to keep duplicate tables hidden
    const attachSectionGuard = () => {
      const secParts = document.getElementById('section-participants');
      if (!secParts || secParts.dataset.upmObsAttached === '1') return;
      secParts.dataset.upmObsAttached = '1';
      let t = null;
      const obs = new MutationObserver(() => {
        if (isMounting) return;
        clearTimeout(t);
        t = setTimeout(() => {
          hideLegacyDuplicateTables(secParts);
          if (st.loaded && !document.getElementById('upmMasterRoot')) mountUnifiedParticipants();
        }, 180);
      });
      obs.observe(secParts, { childList: true, subtree: false });
    };
    attachSectionGuard();
    setTimeout(attachSectionGuard, 1000);

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) setTimeout(() => loadAllData(true), 800);
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();