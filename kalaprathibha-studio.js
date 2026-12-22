// kalaprathibha-studio.js
// Percentage-Based Kalaprathibha / Individual Star Champion Engine (Admin, Team & Public Portals)
// Fairly compares participants across different categories with different max item limits using:
//   Percentage (%) = (Student Individual Points / Category Maximum Possible Points) x 100
// Features:
// 1) Admin Menu ("17. Kalaprathibha (%)"): Live Leaderboard, Category-wise Champions, Per-Category Formula Overrides,
//    Eligibility Rules, Detailed Score Breakdown Popup, Official PDF, 3-Sheet Excel, WhatsApp Copy & HD Award Poster!
// 2) Team Portal Menu ("👑 Kalaprathibha (%)") & Public Portal Hub (Admin-controlled Publish ON/OFF toggle; hidden on Login screens).
(function () {
  if (window.__kpModuleLoaded) return;
  window.__kpModuleLoaded = true;

  const path = window.location.pathname.toLowerCase();
  const urlParams = new URLSearchParams(window.location.search);
  const isLoginRoute = /(?:^|\/)(login|signin|sign-in|auth|portal-login)(?:\.html)?(?:\/|$)/i.test(path);
  const isVolunteerRoute =
    urlParams.get('code-wheel') === '1' ||
    urlParams.get('volunteer-wheel') === '1' ||
    window.location.hash.toLowerCase().includes('code-wheel');

  if (isLoginRoute || isVolunteerRoute) return;

  const isAdminPage = path.includes('admin');
  const isTeamPage = path.includes('team') && !isAdminPage;
  const isPublicPage = !isAdminPage && !isTeamPage;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const RT_CHANNEL = 'fest-kalaprathibha-live-v1';
  const BC_NAME = 'fest_kp_bc_v1';

  const SIDEBAR_ACTIVE_CLASSES = [
    'active', 'asb-active', 'tab-active', 'active-tab', 'is-active', 'selected',
    'bg-indigo-600', 'bg-purple-600', 'bg-violet-600', 'bg-emerald-600', 'bg-blue-600', 'text-white'
  ];

  let bc = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') bc = new BroadcastChannel(BC_NAME);
  } catch (_) {}

  const DEFAULT_CFG = {
    awardTitleArts: 'KALAPRATHIBHA',
    awardTitleSports: 'SPORTS STAR CHAMPION',
    formulaMode: 'category_limit', // 'category_limit' | 'registered_items'
    maxPtsStageItem: 10,           // e.g. 1st (5) + Grade A (5) = 10
    maxPtsNonStageItem: 10,
    maxPtsSportsItem: 10,
    excludeGroupItems: true,
    requireFirstPrize: false,
    requireBothStageAndNs: false,
    minItemsRequired: 1,
    minPointsRequired: 1,
    adminIncludeDrafts: true,
    publishPublic: false,          // Admin explicitly turns ON when ready to announce!
    publishTeam: true,
    publicTopLimit: 25,
    catOverrides: {}               // { [catId]: { excluded: false, maxItems: '', maxPoints: '' } }
  };

  const st = {
    cfg: Object.assign({}, DEFAULT_CFG),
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
    partsById: {},
    standings: [],
    byCategory: {},
    loaded: false,
    loading: false,
    // UI states
    adminActive: false,
    adminTab: 'leaderboard', // 'leaderboard' | 'categories' | 'settings'
    teamActive: false,
    activeTeamId: '',
    search: '',
    filterCat: '',
    filterTeam: '',
    onlyQualified: true,
    rtChannel: null
  };

  // =========================================================
  // 1. HELPERS & LOGIN SCREEN GUARD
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

  function findVisibleSidebarContainer() {
    const btns = Array.from(document.querySelectorAll('aside button, nav button, [id*="sidebar" i] button, [class*="sidebar" i] button'))
      .filter(b => b.offsetParent !== null);
    const anchor = btns.find(b =>
      /Fest\s*Info|Teams\s*&\s*Pin|Gallery|Items|Certificate|My\s*Dashboard|Program\s*Registration|Team\s*Participants/i.test((b.textContent || '').trim())
    );
    return anchor ? anchor.parentElement : null;
  }

  function isLoginScreenVisible() {
    if (isLoginRoute) return true;
    if (findVisibleSidebarContainer()) return false;
    const pwd = document.querySelector('input[type="password"]');
    if (pwd && pwd.offsetParent !== null) return true;
    const bodyTxt = (document.body && document.body.innerText) || '';
    if (/Admin\s+Control\s+Login|Sign\s+In\s+to\s+Admin\s+Panel|Team\s+Leader\s+Login|Enter\s+Admin\s+Username/i.test(bodyTxt)) {
      return true;
    }
    return false;
  }

  function removePublicWidgets() {
    document.getElementById('kpPublicSection')?.remove();
    document.getElementById('kpPublicFab')?.remove();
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
          if (!Array.isArray(data) || !data.length) break;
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

  async function saveConfigToDb(nextCfg) {
    const { baseUrl, apiKey } = getSupaCreds();
    if (!baseUrl || !apiKey) return { ok: false, error: 'Supabase not ready' };
    const token = await getAuthBearer();
    const res = await window.fetch(`${baseUrl}/rest/v1/fest_kalaprathibha_settings`, {
      method: 'POST',
      cache: 'no-store',
      headers: {
        apikey: apiKey,
        Authorization: 'Bearer ' + (token || apiKey),
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation'
      },
      body: JSON.stringify({ id: 'default', config: nextCfg, updated_at: new Date().toISOString() })
    });
    if (!res.ok) {
      let err = '';
      try { err = await res.text(); } catch (_) {}
      return { ok: false, error: err || `HTTP ${res.status}` };
    }
    return { ok: true };
  }

  function getAwardTitle() {
    return (isSports ? st.cfg.awardTitleSports : st.cfg.awardTitleArts) || (isSports ? 'SPORTS STAR CHAMPION' : 'KALAPRATHIBHA');
  }

  function getFestBrand() {
    const f = st.fest || {};
    let b = null;
    if (typeof window.getFestBranding === 'function') {
      try { b = window.getFestBranding(activeWing); } catch (_) {}
    }
    return {
      name: (isSports ? (f.sports_name || f.name) : f.name) || (b && b.name) || (isSports ? 'Sports Meet' : 'Arts Fest'),
      venue: [f.venue || (b && b.venue) || '', f.year || (b && b.year) || ''].filter(Boolean).join(' • '),
      logo: (isSports ? (f.sports_logo || (b && b.logo)) : (f.arts_logo || f.logo_url || (b && b.logo))) || ''
    };
  }

  function getAdmNo(p) { return String((p && (p.admission_no || p.chest_no)) || '').trim(); }
  function getStudentClass(p) { return String((p && (p.class_name || p.student_class || p.class || p.std || p.division)) || '').trim(); }
  function getStudentPhoto(p) { return String((p && (p.photo_url || p.photo || p.avatar_url)) || '').trim(); }
  function getItemType(item) { return String((item && (item.type || item.item_type || item.program_type || item.event_type || 'Individual')) || 'Individual').trim(); }
  function isNonStageItem(item) { return /non[\s_-]*stage/i.test(String((item && item.stage_type) || '')); }

  function isOpenCategoryObj(cat) {
    if (!cat) return false;
    const nm = String(cat.name || '').trim().toLowerCase();
    const cd = String(cat.code || '').trim().toLowerCase();
    return /(general|kulliy+a|common|open\s*category)/i.test(nm) || /^(gen|gn|kul|kl|kly|all|open)$/i.test(cd);
  }

  function isGroupOrGeneralItem(item) {
    if (!item) return false;
    if (item.is_group === true) return true;
    const t = getItemType(item).toLowerCase();
    if (/(group|team|general|kulliy+a|common|open)/i.test(t)) return true;
    return isOpenCategoryObj(st.catsById[String(item.category_id)] || null);
  }

  function positiveOrDefault(val, def) {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? n : def;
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

  function normGrade(r) {
    const raw = String(r.grade ?? r.grade_letter ?? r.grade_name ?? '').trim().toUpperCase();
    if (!raw || raw === '-' || raw === 'NONE' || raw === 'NIL' || raw === 'NO GRADE' || raw === 'N/A') return '';
    return raw.replace(/\s*GRADE$/i, '').trim();
  }

  function getResultPoints(r) {
    const direct = Number(r.points ?? r.total_points ?? r.score);
    if (Number.isFinite(direct) && direct > 0) return direct;
    const posPts = Number(r.position_points || r.rank_points || 0) || 0;
    const grdPts = Number(r.grade_points || 0) || 0;
    if (posPts + grdPts > 0) return posPts + grdPts;
    return Number.isFinite(direct) ? direct : 0;
  }

  function isResultPublished(r, item) {
    if (r.is_published === false || r.published === false) return false;
    const rSt = String(r.status || '').trim().toLowerCase();
    if (rSt && ['draft', 'pending', 'unpublished', 'hidden', 'review'].includes(rSt)) return false;
    if (r.is_published === true || r.published === true || rSt === 'published' || rSt === 'approved') return true;
    if (item) {
      if (item.result_published === false || item.is_published === false || item.published === false) return false;
      const iSt = String(item.result_status || '').trim().toLowerCase();
      if (iSt && ['draft', 'pending', 'unpublished', 'hidden'].includes(iSt)) return false;
    }
    return true;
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
  // 2. PERCENTAGE-BASED KALAPRATHIBHA CALCULATION ENGINE
  // =========================================================
  function getCategoryMaxProfile(cat) {
    const cid = cat ? String(cat.id) : '';
    const ov = (st.cfg.catOverrides && st.cfg.catOverrides[cid]) || {};
    const excluded = ov.excluded !== undefined ? Boolean(ov.excluded) : isOpenCategoryObj(cat);

    const maxStg = positiveOrDefault(cat?.max_stage, 5);
    const maxNs = positiveOrDefault(cat?.max_non_stage, 5);
    const maxSp = positiveOrDefault(cat?.max_sports, 3);
    const maxTot = Math.max(0, Number(cat?.max_total) || 0);

    const ptsStg = positiveOrDefault(st.cfg.maxPtsStageItem, 10);
    const ptsNs = positiveOrDefault(st.cfg.maxPtsNonStageItem, 10);
    const ptsSp = positiveOrDefault(st.cfg.maxPtsSportsItem, 10);
    const avgPts = isSports ? ptsSp : ((ptsStg + ptsNs) / 2);

    const customItems = Number(ov.maxItems);
    const customMaxPts = Number(ov.maxPoints);

    let maxItems = isSports ? (maxTot > 0 ? maxTot : maxSp) : (maxTot > 0 ? maxTot : (maxStg + maxNs));
    let maxPossiblePoints = 0;
    let formulaText = '';

    if (Number.isFinite(customMaxPts) && customMaxPts > 0) {
      if (Number.isFinite(customItems) && customItems > 0) maxItems = customItems;
      maxPossiblePoints = customMaxPts;
      formulaText = `Custom Max: ${customMaxPts} pts`;
    } else if (Number.isFinite(customItems) && customItems > 0) {
      maxItems = customItems;
      maxPossiblePoints = customItems * avgPts;
      formulaText = `${customItems} items × ${avgPts} pts`;
    } else if (isSports) {
      maxPossiblePoints = maxItems * ptsSp;
      formulaText = `${maxItems} Sports × ${ptsSp} pts`;
    } else if (maxTot > 0 && maxTot < maxStg + maxNs) {
      maxPossiblePoints = maxTot * Math.max(ptsStg, ptsNs);
      formulaText = `${maxTot} Max Total × ${Math.max(ptsStg, ptsNs)} pts`;
    } else {
      maxPossiblePoints = (maxStg * ptsStg) + (maxNs * ptsNs);
      formulaText = ptsStg === ptsNs
        ? `(${maxStg} Stg + ${maxNs} NS = ${maxItems}) × ${ptsStg} pts`
        : `(${maxStg}×${ptsStg}) + (${maxNs}×${ptsNs}) pts`;
    }

    return {
      excluded,
      maxStg, maxNs, maxSp, maxTot,
      maxItems,
      maxPossiblePoints: Math.max(1, maxPossiblePoints),
      ptsStg, ptsNs, ptsSp,
      formulaText
    };
  }

  function computePercentageStandings() {
    const allowDrafts = isAdminPage && Boolean(st.cfg.adminIncludeDrafts);
    const exclGrp = Boolean(st.cfg.excludeGroupItems);
    const mode = st.cfg.formulaMode || 'category_limit';

    // Map individual registrations per participant (for "registered_items" mode & stats)
    const regCountByPart = {};
    const regStgByPart = {};
    const regNsByPart = {};
    st.registrations.forEach(r => {
      const it = st.itemsById[String(r.item_id ?? r.program_id)];
      if (!it) return;
      if (exclGrp && isGroupOrGeneralItem(it)) return;
      const pid = String(r.participant_id ?? r.student_id ?? '');
      if (!pid) return;
      regCountByPart[pid] = (regCountByPart[pid] || 0) + 1;
      if (!isSports) {
        if (isNonStageItem(it)) regNsByPart[pid] = (regNsByPart[pid] || 0) + 1;
        else regStgByPart[pid] = (regStgByPart[pid] || 0) + 1;
      }
    });

    // Aggregate eligible individual result entries per participant
    const map = {};
    st.results.forEach(r => {
      if (!r) return;
      const it = st.itemsById[String(r.item_id ?? r.program_id)];
      if (!it) return;
      if (exclGrp && isGroupOrGeneralItem(it)) return;
      if (!isResultPublished(r, it) && !allowDrafts) return;

      const pid = String(r.participant_id ?? r.student_id ?? '');
      if (!pid) return;
      const p = st.partsById[pid];
      if (!p) return;

      const pts = getResultPoints(r);
      const pos = normPosition(r);
      const grade = normGrade(r);
      if (pts <= 0 && !pos && !grade) return;

      if (!map[pid]) {
        const cat = st.catsById[String(p.category_id)] || null;
        const tm = st.teamsById[String(p.team_id)] || null;
        map[pid] = {
          pid,
          p,
          admNo: getAdmNo(p),
          name: String(p.name || '').trim(),
          stuClass: getStudentClass(p),
          photoUrl: getStudentPhoto(p),
          cat,
          catId: cat ? String(cat.id) : '',
          catName: cat ? cat.name : '—',
          catCode: cat ? (cat.code || '') : '',
          team: tm,
          teamId: tm ? String(tm.id) : '',
          teamName: tm ? tm.name : '—',
          teamCode: tm ? (tm.code || '') : '',
          totalPoints: 0,
          stagePoints: 0,
          nonStagePoints: 0,
          stageWins: 0,
          nonStageWins: 0,
          firsts: 0,
          seconds: 0,
          thirds: 0,
          gradeAs: 0,
          entries: []
        };
      }

      const rec = map[pid];
      rec.totalPoints += pts;
      const isNs = !isSports && isNonStageItem(it);
      if (isNs) {
        rec.nonStagePoints += pts;
        if (pts > 0 || pos || grade) rec.nonStageWins++;
      } else {
        rec.stagePoints += pts;
        if (pts > 0 || pos || grade) rec.stageWins++;
      }
      if (pos === '1') rec.firsts++;
      else if (pos === '2') rec.seconds++;
      else if (pos === '3') rec.thirds++;
      if (grade === 'A+' || grade === 'A') rec.gradeAs++;

      rec.entries.push({
        itemId: String(it.id),
        itemCode: String(it.item_code || '').trim(),
        itemName: String(it.name || '').trim(),
        stageType: isSports ? 'Sports' : (isNs ? 'Non-Stage' : 'Stage'),
        pos,
        grade,
        points: pts
      });
    });

    const list = [];
    Object.values(map).forEach(rec => {
      const catProf = getCategoryMaxProfile(rec.cat);
      if (catProf.excluded) return;

      const regTotal = Math.max(regCountByPart[rec.pid] || 0, rec.entries.length);
      const regStg = Math.max(regStgByPart[rec.pid] || 0, rec.stageWins);
      const regNs = Math.max(regNsByPart[rec.pid] || 0, rec.nonStageWins);

      let maxPossible = catProf.maxPossiblePoints;
      let denomFormula = catProf.formulaText;
      let basisItems = catProf.maxItems;

      if (mode === 'registered_items') {
        basisItems = Math.max(1, regTotal);
        if (isSports) {
          maxPossible = basisItems * catProf.ptsSp;
          denomFormula = `${basisItems} Reg. Sports × ${catProf.ptsSp} pts`;
        } else {
          maxPossible = (regStg * catProf.ptsStg) + (regNs * catProf.ptsNs);
          if (maxPossible <= 0) maxPossible = basisItems * catProf.ptsStg;
          denomFormula = `${regStg} Stg + ${regNs} NS Reg. Items`;
        }
      }

      const pct = maxPossible > 0 ? Math.min(100, (rec.totalPoints / maxPossible) * 100) : 0;

      // Eligibility checks
      const reasons = [];
      const minPts = Math.max(0, Number(st.cfg.minPointsRequired) || 0);
      const minItms = Math.max(0, Number(st.cfg.minItemsRequired) || 0);
      if (rec.totalPoints < minPts) reasons.push(`Min ${minPts} pts needed`);
      if (regTotal < minItms) reasons.push(`Min ${minItms} item${minItms > 1 ? 's' : ''} needed`);
      if (st.cfg.requireFirstPrize && rec.firsts < 1) reasons.push('Needs at least 1 First Prize');
      if (!isSports && st.cfg.requireBothStageAndNs && (rec.stageWins < 1 || rec.nonStageWins < 1)) {
        reasons.push('Needs both Stage & Non-Stage wins');
      }

      rec.regTotal = regTotal;
      rec.basisItems = basisItems;
      rec.maxPossible = maxPossible;
      rec.denomFormula = denomFormula;
      rec.percentage = Number(pct.toFixed(2));
      rec.qualified = reasons.length === 0;
      rec.disqualifyReasons = reasons;

      rec.entries.sort((a, b) => b.points - a.points || a.itemName.localeCompare(b.itemName));
      list.push(rec);
    });

    // Official Fair Tie-Breaker Sort
    list.sort((a, b) =>
      (b.qualified ? 1 : 0) - (a.qualified ? 1 : 0) ||
      b.percentage - a.percentage ||
      b.totalPoints - a.totalPoints ||
      b.firsts - a.firsts ||
      b.seconds - a.seconds ||
      b.thirds - a.thirds ||
      b.gradeAs - a.gradeAs ||
      a.regTotal - b.regTotal ||
      a.name.localeCompare(b.name)
    );

    // Assign overall ranks for qualified students
    let qRank = 0;
    list.forEach(rec => {
      if (rec.qualified) {
        qRank++;
        rec.overallRank = qRank;
      } else {
        rec.overallRank = null;
      }
    });

    // Group by category & assign category ranks
    const byCat = {};
    list.forEach(rec => {
      const ck = rec.catId || 'other';
      if (!byCat[ck]) byCat[ck] = [];
      byCat[ck].push(rec);
    });
    Object.values(byCat).forEach(arr => {
      let cRank = 0;
      arr.forEach(rec => {
        if (rec.qualified) {
          cRank++;
          rec.catRank = cRank;
        } else {
          rec.catRank = null;
        }
      });
    });

    st.standings = list;
    st.byCategory = byCat;
  }

  // =========================================================
  // 3. DATA LOADER & REALTIME SYNC
  // =========================================================
  async function loadAllData(force = false) {
    if (isLoginScreenVisible()) {
      removePublicWidgets();
      return;
    }
    if (st.loading && !force) return;
    st.loading = true;
    try {
      const [cfgArr, festArr, teams, cats, allItems, parts, regs, results] = await Promise.all([
        fetchAllTable('fest_kalaprathibha_settings'),
        fetchAllTable('fest_settings'),
        fetchAllTable('teams', 'name'),
        fetchAllTable('categories', 'name'),
        fetchAllTable('items', 'name'),
        fetchAllTable('participants'),
        fetchAllTable('registrations'),
        fetchAllTable('results')
      ]);

      const dbCfg = (Array.isArray(cfgArr) && cfgArr[0] && cfgArr[0].config) || {};
      st.cfg = Object.assign({}, DEFAULT_CFG, dbCfg);
      if (!st.cfg.catOverrides || typeof st.cfg.catOverrides !== 'object') st.cfg.catOverrides = {};

      st.fest = (Array.isArray(festArr) && festArr[0]) || null;
      st.teams = Array.isArray(teams) ? teams : [];
      st.categories = Array.isArray(cats) ? cats : [];
      st.items = (Array.isArray(allItems) ? allItems : []).filter(it => {
        const w = String(it.wing || 'Arts').trim().toLowerCase();
        return isSports ? w === 'sports' : (w === '' || w === 'arts');
      });
      st.participants = Array.isArray(parts) ? parts : [];
      st.registrations = Array.isArray(regs) ? regs : [];
      st.results = Array.isArray(results) ? results : [];

      st.teamsById = {};
      st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });
      st.catsById = {};
      st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
      st.itemsById = {};
      st.items.forEach(it => { st.itemsById[String(it.id)] = it; });
      st.partsById = {};
      st.participants.forEach(p => { st.partsById[String(p.id)] = p; });

      computePercentageStandings();
      st.loaded = true;

      if (isLoginScreenVisible()) {
        removePublicWidgets();
        return;
      }

      if (isAdminPage) {
        removePublicWidgets();
        ensureAdminNavButton();
        if (st.adminActive) renderAdminSection();
      } else if (isTeamPage) {
        removePublicWidgets();
        ensureTeamNavButton();
        if (st.teamActive) renderTeamSection();
      } else if (isPublicPage) {
        mountPublicSection();
      }
    } finally {
      st.loading = false;
    }
  }

  function broadcastUpdate() {
    const payload = { ts: Date.now() };
    try { if (bc) bc.postMessage(payload); } catch (_) {}
    if (st.rtChannel) {
      try { st.rtChannel.send({ type: 'broadcast', event: 'kp_changed', payload }); } catch (_) {}
    }
  }

  function connectRealtime() {
    if (st.rtChannel || typeof db === 'undefined' || !db || typeof db.channel !== 'function') return;
    try {
      st.rtChannel = db
        .channel(RT_CHANNEL, { config: { broadcast: { self: false } } })
        .on('broadcast', { event: 'kp_changed' }, () => loadAllData(true))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'fest_kalaprathibha_settings' }, () => loadAllData(true))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'results' }, () => loadAllData(true))
        .subscribe(status => {
          if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            st.rtChannel = null;
            setTimeout(connectRealtime, 3000);
          }
        });
    } catch (_) {}
  }
  if (bc) bc.onmessage = () => loadAllData(true);

  // =========================================================
  // 4. BREAKDOWN MODAL, EXPORTS (PDF / EXCEL / COPY) & AWARD POSTER
  // =========================================================
  function openBreakdownModal(rec) {
    document.getElementById('kpBreakdownModal')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'kpBreakdownModal';
    const awardTitle = getAwardTitle();

    wrap.innerHTML = `
      <div class="kp-modal-box">
        <div class="kp-modal-head">
          <div style="display:flex;align-items:center;gap:12px;">
            ${rec.photoUrl
              ? `<img src="${esc(rec.photoUrl)}" class="kp-av" style="width:52px;height:52px;" />`
              : `<span class="kp-av-init" style="width:52px;height:52px;font-size:18px;">${esc(rec.name.slice(0, 2).toUpperCase())}</span>`
            }
            <div>
              <h3 style="margin:0;font-size:18px;font-weight:900;">
                ${rec.overallRank ? `#${rec.overallRank} • ` : ''}${rec.admNo ? `#${esc(rec.admNo)} ` : ''}${esc(rec.name)}
              </h3>
              <div style="font-size:12px;opacity:0.8;font-weight:700;margin-top:2px;">
                🏷️ ${esc(rec.catName)} • 🚩 ${esc(rec.teamName)}${rec.stuClass ? ` • ${esc(rec.stuClass)}` : ''}
              </div>
            </div>
          </div>
          <button type="button" id="kpBkClose" class="kp-btn mini">✕ Close</button>
        </div>

        <div style="padding:16px 20px;overflow-y:auto;flex:1;">
          <!-- Transparent Formula Proof Box -->
          <div class="kp-formula-proof">
            <div style="font-size:11px;font-weight:900;text-transform:uppercase;letter-spacing:0.04em;opacity:0.78;">
              Official Percentage Formula Proof (${esc(awardTitle)})
            </div>
            <div style="font-family:'Outfit',sans-serif;font-size:24px;font-weight:900;color:#4f46e5;margin:4px 0;">
              ${rec.totalPoints} ÷ ${rec.maxPossible} × 100 = <span style="color:#059669;">${rec.percentage.toFixed(2)}%</span>
            </div>
            <div style="font-size:12px;font-weight:700;opacity:0.82;">
              Category Basis: <strong>${esc(rec.denomFormula)}</strong> = <strong>${rec.maxPossible} Max Possible Points</strong> •
              Individual Prizes: 🥇 ${rec.firsts} | 🥈 ${rec.seconds} | 🥉 ${rec.thirds} | ⭐ A/A+: ${rec.gradeAs}
            </div>
            ${!rec.qualified ? `
              <div style="margin-top:8px;padding:6px 10px;border-radius:9px;background:#fee2e2;color:#b91c1c;font-size:11.5px;font-weight:800;">
                ⚠️ Not Eligible for Rank: ${esc(rec.disqualifyReasons.join(' • '))}
              </div>
            ` : ''}
          </div>

          <div style="font-size:13px;font-weight:900;margin:14px 0 8px;">
            Scored Individual Programs (${rec.entries.length}):
          </div>
          <div style="overflow-x:auto;border:1px solid #e2e8f0;border-radius:12px;">
            <table class="kp-tbl">
              <thead>
                <tr><th>#</th><th>Code</th><th>Program Name</th><th>Stage</th><th>Position</th><th>Grade</th><th style="text-align:right;">Points</th></tr>
              </thead>
              <tbody>
                ${rec.entries.map((en, i) => `
                  <tr>
                    <td>${i + 1}</td>
                    <td style="font-family:monospace;font-weight:800;">${esc(en.itemCode || '—')}</td>
                    <td><strong>${esc(en.itemName)}</strong></td>
                    <td>${esc(en.stageType)}</td>
                    <td>${en.pos ? `<span class="kp-pill kp-p-gold">${esc(en.pos === '1' ? '1st' : (en.pos === '2' ? '2nd' : (en.pos === '3' ? '3rd' : en.pos + 'th')))}</span>` : '—'}</td>
                    <td>${en.grade ? `<span class="kp-pill kp-p-green">${esc(en.grade)}</span>` : '—'}</td>
                    <td style="text-align:right;font-weight:900;color:#4f46e5;">${en.points}</td>
                  </tr>
                `).join('')}
                <tr style="background:#f8fafc;font-weight:900;">
                  <td colspan="6" style="text-align:right;">TOTAL INDIVIDUAL SCORE:</td>
                  <td style="text-align:right;color:#059669;font-size:14px;">${rec.totalPoints} / ${rec.maxPossible} (${rec.percentage.toFixed(2)}%)</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div style="padding:12px 20px;border-top:1px solid #e2e8f0;display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;">
          <button type="button" id="kpBkPosterBtn" class="kp-btn gold">🎨 Generate ${esc(awardTitle)} Poster</button>
          <button type="button" id="kpBkDoneBtn" class="kp-btn primary">Close</button>
        </div>
      </div>
    `;
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.body.appendChild(wrap);
    document.getElementById('kpBkClose').onclick = () => wrap.remove();
    document.getElementById('kpBkDoneBtn').onclick = () => wrap.remove();
    document.getElementById('kpBkPosterBtn').onclick = () => {
      wrap.remove();
      openChampionPosterModal(rec);
    };
  }

  // HD Champion Poster Generator (9:16 WhatsApp Status & 1:1 Square)
  async function loadImgSafe(url) {
    if (!url) return null;
    try {
      return await new Promise((res, rej) => {
        const i = new Image();
        if (!url.startsWith('data:') && !url.startsWith('blob:')) i.crossOrigin = 'anonymous';
        i.onload = () => res(i);
        i.onerror = rej;
        i.src = url;
      });
    } catch (_) {
      return null;
    }
  }

  async function drawChampionPoster(canvas, rec, ratio = '9:16') {
    const W = 1080;
    const H = ratio === '1:1' ? 1080 : 1920;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const brand = getFestBrand();
    const awardTitle = getAwardTitle();
    const isSq = ratio === '1:1';
    const [logoImg, stuImg] = await Promise.all([loadImgSafe(brand.logo), loadImgSafe(rec.photoUrl)]);

    // Royal Dark Gold Background
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0f172a');
    bg.addColorStop(0.5, isSports ? '#064e3b' : '#312e81');
    bg.addColorStop(1, '#020617');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W / 2, H * 0.36, 40, W / 2, H * 0.36, W * 0.56);
    glow.addColorStop(0, 'rgba(251, 191, 36, 0.28)');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Gold Frame
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 7;
    ctx.strokeRect(36, 36, W - 72, H - 72);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    let y = isSq ? 90 : 140;
    if (logoImg) {
      const lh = isSq ? 74 : 108;
      const lw = Math.min(240, (logoImg.width / logoImg.height) * lh);
      ctx.drawImage(logoImg, W / 2 - lw / 2, y - lh / 2, lw, lh);
      y += lh * 0.78;
    }

    ctx.fillStyle = '#fde68a';
    ctx.font = `900 ${isSq ? 34 : 44}px "Outfit", system-ui, sans-serif`;
    ctx.fillText(brand.name.toUpperCase(), W / 2, y);
    y += isSq ? 46 : 64;

    // Crown Title Pill
    const rankLabel = rec.overallRank === 1
      ? `👑 ${awardTitle} 👑`
      : (rec.overallRank ? `🏆 #${rec.overallRank} ${awardTitle} 🏆` : `🌟 ${rec.catName.toUpperCase()} CHAMPION`);
    ctx.font = `900 ${isSq ? 34 : 46}px "Outfit", system-ui, sans-serif`;
    const pw = Math.min(W - 120, Math.max(540, ctx.measureText(rankLabel).width + 90));
    const ph = isSq ? 64 : 84;
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.roundRect(W / 2 - pw / 2, y - ph / 2, pw, ph, 42);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(rankLabel, W / 2, y + 2);
    y += isSq ? 128 : 195;

    // Circular Photo
    const r = isSq ? 132 : 210;
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, y + r * 0.3, r + 11, 0, Math.PI * 2);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(W / 2, y + r * 0.3, r, 0, Math.PI * 2);
    ctx.clip();
    if (stuImg) {
      const sc = Math.max((r * 2) / stuImg.width, (r * 2) / stuImg.height);
      ctx.drawImage(stuImg, W / 2 - (stuImg.width * sc) / 2, y + r * 0.3 - (stuImg.height * sc) / 2, stuImg.width * sc, stuImg.height * sc);
    } else {
      ctx.fillStyle = '#1e1b4b';
      ctx.fillRect(W / 2 - r, y + r * 0.3 - r, r * 2, r * 2);
      ctx.fillStyle = '#fbbf24';
      ctx.font = `900 ${Math.round(r * 0.72)}px "Outfit", sans-serif`;
      ctx.fillText(rec.name.slice(0, 2).toUpperCase(), W / 2, y + r * 0.3 + 4);
    }
    ctx.restore();

    y += r * 1.48 + (isSq ? 46 : 82);

    // Winner Name & Meta
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${isSq ? 52 : 68}px "Outfit", system-ui, sans-serif`;
    ctx.fillText(rec.name.toUpperCase(), W / 2, y);
    y += isSq ? 48 : 66;

    ctx.fillStyle = '#fde68a';
    ctx.font = `800 ${isSq ? 26 : 34}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText([rec.admNo ? `#${rec.admNo}` : '', rec.teamName, rec.catName].filter(Boolean).join('  •  '), W / 2, y);
    y += isSq ? 74 : 112;

    // Big Percentage Score Card
    const boxW = W - 150;
    const boxH = isSq ? 175 : 270;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(W / 2 - boxW / 2, y, boxW, boxH, 30);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#34d399';
    ctx.font = `900 ${isSq ? 74 : 108}px "Outfit", system-ui, sans-serif`;
    ctx.fillText(`${rec.percentage.toFixed(2)}%`, W / 2, y + (isSq ? 66 : 96));

    ctx.fillStyle = '#f8fafc';
    ctx.font = `800 ${isSq ? 26 : 34}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(`${rec.totalPoints} / ${rec.maxPossible} Points  •  ${rec.entries.length} Individual Wins`, W / 2, y + (isSq ? 124 : 178));

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `700 ${isSq ? 21 : 28}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(`🥇 ${rec.firsts} First  •  🥈 ${rec.seconds} Second  •  🥉 ${rec.thirds} Third  •  ⭐ ${rec.gradeAs} A/A+`, W / 2, y + (isSq ? 154 : 226));

    ctx.fillStyle = '#94a3b8';
    ctx.font = `700 ${isSq ? 21 : 26}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(`${brand.name}${brand.venue ? ` • ${brand.venue}` : ''} • Official Percentage Ranking`, W / 2, H - (isSq ? 58 : 78));
  }

  function openChampionPosterModal(rec) {
    document.getElementById('kpPosterModal')?.remove();
    let ratio = '9:16';
    const wrap = document.createElement('div');
    wrap.id = 'kpPosterModal';
    const awardTitle = getAwardTitle();

    function render() {
      wrap.innerHTML = `
        <div class="kp-modal-box" style="max-width:740px;">
          <div class="kp-modal-head">
            <h3 style="margin:0;font-size:17px;font-weight:900;">👑 ${esc(awardTitle)} Award Poster — ${esc(rec.name)}</h3>
            <button type="button" id="kpPmX" class="kp-btn mini">✕ Close</button>
          </div>
          <div style="padding:14px 18px;display:flex;flex-direction:column;align-items:center;gap:12px;overflow-y:auto;">
            <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;">
              <button type="button" class="kp-btn mini ${ratio === '9:16' ? 'primary' : ''}" data-kp-pr="9:16">📱 WhatsApp Status (9:16)</button>
              <button type="button" class="kp-btn mini ${ratio === '1:1' ? 'primary' : ''}" data-kp-pr="1:1">🟦 Square Post (1:1)</button>
              <button type="button" id="kpPmDl" class="kp-btn primary mini">⬇️ Download HD PNG</button>
              <button type="button" id="kpPmShare" class="kp-btn success mini">💬 Share Status</button>
            </div>
            <div style="background:#020617;padding:12px;border-radius:14px;width:100%;display:flex;justify-content:center;">
              <canvas id="kpPosterCanvas" style="max-width:100%;max-height:66vh;border-radius:10px;"></canvas>
            </div>
          </div>
        </div>
      `;
      const canvas = document.getElementById('kpPosterCanvas');
      drawChampionPoster(canvas, rec, ratio);

      document.getElementById('kpPmX').onclick = () => wrap.remove();
      wrap.querySelectorAll('[data-kp-pr]').forEach(b => { b.onclick = () => { ratio = b.dataset.kpPr; render(); }; });
      document.getElementById('kpPmDl').onclick = () => {
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = `${awardTitle.replace(/\s+/g, '_')}_${rec.name.replace(/\s+/g, '_')}_${ratio}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        notify('✅ Award Poster downloaded!');
      };
      document.getElementById('kpPmShare').onclick = async () => {
        const caption = `👑 *${awardTitle} — ${rec.name.toUpperCase()}!* 🎉\n📊 Score: *${rec.percentage.toFixed(2)}%* (${rec.totalPoints}/${rec.maxPossible} Pts)\n🏷️ Category: ${rec.catName} | 🚩 Team: ${rec.teamName}`;
        const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
        const file = new File([blob], `${awardTitle.replace(/\s+/g, '_')}_${rec.name.replace(/\s+/g, '_')}.png`, { type: 'image/png' });
        if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ title: awardTitle, text: caption, files: [file] }); return; } catch (_) {}
        }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
        window.open(`https://wa.me/?text=${encodeURIComponent(caption)}`, '_blank');
      };
    }

    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.body.appendChild(wrap);
    render();
  }

  function printOfficialPDF(rows) {
    if (!rows.length) { notify('No ranked participants to print.', true); return; }
    const brand = getFestBrand();
    const awardTitle = getAwardTitle();
    const w = window.open('', '_blank');
    if (!w) { notify('Please allow pop-ups to print PDF.', true); return; }

    w.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8" />
      <title>${esc(brand.name)} — ${esc(awardTitle)} (Percentage Ranking)</title>
      <style>
        @page { size: A4 landscape; margin: 10mm; }
        body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; }
        .hdr { text-align: center; border-bottom: 2.5px solid #312e81; padding-bottom: 9px; margin-bottom: 12px; }
        .hdr img { height: 48px; max-width: 130px; object-fit: contain; margin: 0 auto 4px; display: block; }
        .hdr h1 { margin: 0; font-size: 18px; color: #312e81; text-transform: uppercase; }
        .hdr p { margin: 3px 0 0; font-size: 11px; color: #475569; font-weight: 700; }
        table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 7px; text-align: left; }
        th { background: #f1f5f9; font-size: 9.5px; text-transform: uppercase; }
        td.c, th.c { text-align: center; }
        tr.top1 td { background: #fef9c3; font-weight: 800; }
        tr.top2 td { background: #f1f5f9; }
        tr.top3 td { background: #fff7ed; }
      </style></head><body>
      <div class="hdr">
        ${brand.logo ? `<img src="${esc(brand.logo)}" />` : ''}
        <h1>${esc(brand.name)} — ${esc(awardTitle)} (PERCENTAGE RANKING)</h1>
        <p>Formula: (Individual Points ÷ Category Maximum Possible Points) × 100 • Printed: ${new Date().toLocaleString('en-IN')}</p>
      </div>
      <table>
        <thead>
          <tr>
            <th class="c">Rank</th><th>Adm No</th><th>Participant Name</th><th>Category</th><th>Team</th>
            <th class="c">Basis (Max Pts)</th><th class="c">Scored Pts</th><th class="c">Percentage (%)</th>
            <th class="c">1st / 2nd / 3rd</th><th class="c">A/A+</th><th>Scored Individual Items</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((r, i) => `
            <tr class="${r.overallRank === 1 ? 'top1' : (r.overallRank === 2 ? 'top2' : (r.overallRank === 3 ? 'top3' : ''))}">
              <td class="c"><strong>${r.overallRank || '—'}</strong></td>
              <td><strong>#${esc(r.admNo || '—')}</strong></td>
              <td><strong>${esc(r.name)}</strong></td>
              <td>${esc(r.catName)}</td>
              <td>${esc(r.teamName)}</td>
              <td class="c">${r.maxPossible} (${esc(r.denomFormula)})</td>
              <td class="c"><strong>${r.totalPoints}</strong></td>
              <td class="c" style="color:#059669;font-size:12px;"><strong>${r.percentage.toFixed(2)}%</strong></td>
              <td class="c">${r.firsts} / ${r.seconds} / ${r.thirds}</td>
              <td class="c">${r.gradeAs}</td>
              <td style="font-size:9.2px;">${esc(r.entries.map(e => `${e.itemName} (${e.points})`).join(', '))}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      <script>window.onload=function(){setTimeout(function(){window.print();},320);}<\/script>
      </body></html>`);
    w.document.close();
  }

  async function exportExcel(rows) {
    if (!rows.length) { notify('No ranked participants to export.', true); return; }
    try {
      const XLSX = await ensureSheetJS();
      const wb = XLSX.utils.book_new();
      const awardTitle = getAwardTitle();

      const mainSheet = rows.map(r => ({
        'Overall Rank': r.overallRank || 'Unqualified',
        'Category Rank': r.catRank || '—',
        'Admission No': r.admNo,
        'Student Name': r.name,
        'Category': r.catName,
        'Team': r.teamName,
        'Class': r.stuClass,
        'Individual Points': r.totalPoints,
        'Max Possible Points': r.maxPossible,
        'Formula Basis': r.denomFormula,
        'Percentage (%)': r.percentage,
        '1st Places': r.firsts,
        '2nd Places': r.seconds,
        '3rd Places': r.thirds,
        'A / A+ Grades': r.gradeAs,
        'Scored Programs': r.entries.map(e => `${e.itemName} (${e.pos ? e.pos + 'p ' : ''}${e.grade ? 'Gr ' + e.grade + ' ' : ''}= ${e.points}pts)`).join(' | ')
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(mainSheet), 'Overall_Percentage_Rank');

      const catTops = [];
      st.categories.forEach(c => {
        const arr = (st.byCategory[String(c.id)] || []).filter(x => x.qualified).slice(0, 5);
        arr.forEach(r => {
          catTops.push({
            'Category': c.name,
            'Cat Rank': r.catRank,
            'Admission No': r.admNo,
            'Student Name': r.name,
            'Team': r.teamName,
            'Individual Points': r.totalPoints,
            'Max Possible': r.maxPossible,
            'Percentage (%)': r.percentage,
            '1st / 2nd / 3rd': `${r.firsts} / ${r.seconds} / ${r.thirds}`
          });
        });
      });
      if (catTops.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(catTops), 'Category_Champions');

      const itemsBreakdown = [];
      rows.forEach(r => {
        r.entries.forEach(e => {
          itemsBreakdown.push({
            'Overall Rank': r.overallRank || '—',
            'Adm No': r.admNo,
            'Student Name': r.name,
            'Category': r.catName,
            'Team': r.teamName,
            'Program Code': e.itemCode,
            'Program Name': e.itemName,
            'Stage / Non-Stage': e.stageType,
            'Position': e.pos || '',
            'Grade': e.grade || '',
            'Points': e.points
          });
        });
      });
      if (itemsBreakdown.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(itemsBreakdown), 'Item_Breakdown');

      XLSX.writeFile(wb, `${awardTitle.replace(/\s+/g, '_')}_Percentage_Ranking_${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify('✅ Excel downloaded!');
    } catch (err) {
      notify('Excel error: ' + err.message, true);
    }
  }

  function copyWhatsAppSummary(rows) {
    const top = rows.filter(r => r.qualified).slice(0, 10);
    if (!top.length) { notify('No qualified participants to copy.', true); return; }
    const brand = getFestBrand();
    const awardTitle = getAwardTitle();
    const lines = [
      `👑 *${brand.name.toUpperCase()} — ${awardTitle} (PERCENTAGE RANKING)* 🏆`,
      '────────────────────'
    ];
    top.forEach(r => {
      const medal = r.overallRank === 1 ? '🥇' : (r.overallRank === 2 ? '🥈' : (r.overallRank === 3 ? '🥉' : `${r.overallRank}.`));
      lines.push(`${medal} *${r.name}* (#${r.admNo || '—'} • ${r.catName} • ${r.teamName})`);
      lines.push(`    📊 *${r.percentage.toFixed(2)}%* (${r.totalPoints}/${r.maxPossible} Pts | 🥇${r.firsts} 🥈${r.seconds} 🥉${r.thirds})`);
    });
    navigator.clipboard?.writeText(lines.join('\n'));
    notify('✅ Top 10 Kalaprathibha summary copied for WhatsApp!');
  }

  // =========================================================
  // 5. STYLES
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('kpMainStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'kpMainStyles';
      style.textContent = `
        [data-kp-hidden-section="1"] { display: none !important; }
        html body button[data-kp-pseudo-ico]::before { content: attr(data-kp-pseudo-ico) !important; }
        html body #kpAdminNavBtn, html body #kpTeamNavBtn {
          width: 100% !important; display: flex !important; align-items: center !important;
          justify-content: flex-start !important; box-sizing: border-box !important;
        }
        html body #kpAdminNavBtn.kp-sb-active, html body #kpTeamNavBtn.kp-sb-active {
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%) !important;
          color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
          box-shadow: 0 8px 20px -6px rgba(79, 70, 229, 0.5) !important;
        }
        html body[data-fest-wing="Sports"] #kpAdminNavBtn.kp-sb-active,
        html body[data-fest-wing="Sports"] #kpTeamNavBtn.kp-sb-active {
          background-image: linear-gradient(135deg, #059669 0%, #0d9488 100%) !important;
        }
        html body #kpAdminNavBtn.kp-sb-active *, html body #kpTeamNavBtn.kp-sb-active * {
          color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }

        .kp-wrap {
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
          color: #0f172a; margin: 8px 0 24px;
        }
        body.fest-dark .kp-wrap { color: #f8fafc; }

        .kp-card {
          background: #ffffff; border: 1.5px solid #e2e8f0; border-radius: 20px;
          padding: 18px 20px; margin-bottom: 16px;
          box-shadow: 0 10px 28px -20px rgba(15, 23, 42, 0.16);
        }
        body.fest-dark .kp-card { background: #0f172a; border-color: #334155; }

        .kp-title {
          margin: 0; font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 19px; font-weight: 900; display: flex; align-items: center; gap: 8px;
        }
        .kp-sub { margin: 3px 0 0; font-size: 12px; opacity: 0.76; font-weight: 600; }

        .kp-lbl {
          display: block; font-size: 10.8px; font-weight: 800; text-transform: uppercase;
          letter-spacing: 0.03em; opacity: 0.74; margin-bottom: 4px;
        }
        .kp-inp, .kp-sel {
          width: 100% !important; border: 1.5px solid #cbd5e1 !important; border-radius: 10px !important;
          padding: 7.5px 10px !important; font-size: 12.5px !important; font-weight: 700 !important;
          background: #ffffff !important; color: #0f172a !important; outline: none; box-sizing: border-box; font-family: inherit;
        }
        body.fest-dark .kp-inp, body.fest-dark .kp-sel {
          background: #1e293b !important; border-color: #475569 !important; color: #f8fafc !important;
        }

        html body button.kp-btn[type="button"] {
          border: 1.5px solid #cbd5e1 !important; background: #ffffff !important;
          color: #0f172a !important; -webkit-text-fill-color: #0f172a !important;
          padding: 7.5px 13px; border-radius: 11px; font-size: 12px; font-weight: 800;
          cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap;
        }
        body.fest-dark button.kp-btn[type="button"] {
          background: #1e293b !important; border-color: #475569 !important;
          color: #f8fafc !important; -webkit-text-fill-color: #f8fafc !important;
        }
        html body button.kp-btn.primary[type="button"] {
          border-color: transparent !important; background: linear-gradient(135deg, #4f46e5, #7c3aed) !important;
          color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }
        html body button.kp-btn.success[type="button"] {
          border-color: transparent !important; background: linear-gradient(135deg, #059669, #047857) !important;
          color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }
        html body button.kp-btn.gold[type="button"] {
          border-color: transparent !important; background: linear-gradient(135deg, #d97706, #b45309) !important;
          color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }
        html body button.kp-btn.pdf[type="button"] {
          border-color: transparent !important; background: linear-gradient(135deg, #e11d48, #be123c) !important;
          color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
        }
        html body button.kp-btn.mini[type="button"] { padding: 4.5px 9px; font-size: 11px; border-radius: 8px; }

        /* Top 3 Podium Cards */
        .kp-podium {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
          gap: 14px;
          margin-bottom: 16px;
        }
        .kp-pod-card {
          position: relative;
          border-radius: 18px;
          padding: 16px;
          border: 1.5px solid #e2e8f0;
          background: #ffffff;
          display: flex;
          flex-direction: column;
          gap: 8px;
          cursor: pointer;
        }
        .kp-pod-card.r1 {
          background: linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%);
          border: 2px solid #f59e0b;
        }
        .kp-pod-card.r2 {
          background: linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%);
          border: 2px solid #94a3b8;
        }
        .kp-pod-card.r3 {
          background: linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%);
          border: 2px solid #fb923c;
        }
        body.fest-dark .kp-pod-card { background: #1e293b; border-color: #475569; }
        body.fest-dark .kp-pod-card.r1 { background: rgba(217, 119, 6, 0.24); border-color: #fbbf24; }
        body.fest-dark .kp-pod-card.r2 { background: rgba(148, 163, 184, 0.2); border-color: #cbd5e1; }
        body.fest-dark .kp-pod-card.r3 { background: rgba(234, 88, 12, 0.2); border-color: #fb923c; }

        .kp-av {
          width: 44px; height: 44px; border-radius: 12px; object-fit: cover;
          border: 1.5px solid #cbd5e1; flex-shrink: 0;
        }
        .kp-av-init {
          width: 44px; height: 44px; border-radius: 12px; flex-shrink: 0;
          background: linear-gradient(135deg, #4f46e5, #7c3aed); color: #fff;
          display: inline-flex; align-items: center; justify-content: center;
          font-weight: 900; font-size: 15px;
        }

        .kp-bar-bg { width: 100%; height: 8px; border-radius: 999px; background: rgba(148, 163, 184, 0.28); overflow: hidden; }
        .kp-bar-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #4f46e5, #10b981); }

        .kp-pill {
          display: inline-flex; align-items: center; gap: 3px;
          padding: 2.5px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 900; white-space: nowrap;
        }
        .kp-p-gold { background: #fef3c7; color: #92400e; }
        .kp-p-green { background: #dcfce7; color: #166534; }
        .kp-p-blue { background: #dbeafe; color: #1d4ed8; }
        .kp-p-red { background: #fee2e2; color: #b91c1c; }
        .kp-p-slate { background: #e2e8f0; color: #334155; }

        .kp-tbl { width: 100%; border-collapse: collapse; font-size: 12.5px; }
        .kp-tbl th {
          background: #f1f5f9; padding: 9px 10px; text-align: left;
          font-size: 10.5px; font-weight: 800; text-transform: uppercase;
          border-bottom: 1.5px solid #e2e8f0; white-space: nowrap;
        }
        .kp-tbl td { padding: 8.5px 10px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
        .kp-tbl tbody tr:hover { background: rgba(79, 70, 229, 0.05); }
        body.fest-dark .kp-tbl th { background: #1e293b; border-color: #334155; }
        body.fest-dark .kp-tbl td { border-color: #1e293b; }

        .kp-formula-proof {
          padding: 13px 15px; border-radius: 14px;
          background: linear-gradient(135deg, #eef2ff 0%, #f0fdf4 100%);
          border: 1.5px solid #c7d2fe;
        }
        body.fest-dark .kp-formula-proof { background: rgba(30, 41, 59, 0.8); border-color: #4f46e5; }

        #kpBreakdownModal, #kpPosterModal {
          position: fixed !important; inset: 0 !important; z-index: 2147483645 !important;
          background: rgba(2, 6, 23, 0.8) !important; backdrop-filter: blur(6px);
          display: flex !important; align-items: center; justify-content: center; padding: 14px;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
        }
        .kp-modal-box {
          width: 100%; max-width: 780px; max-height: 92vh;
          background: #ffffff; color: #0f172a; border-radius: 22px; overflow: hidden;
          display: flex; flex-direction: column; box-shadow: 0 28px 75px rgba(0, 0, 0, 0.55);
        }
        body.fest-dark .kp-modal-box { background: #0f172a; color: #f8fafc; border: 1px solid #334155; }
        .kp-modal-head {
          padding: 14px 20px; border-bottom: 1px solid #e2e8f0;
          display: flex; justify-content: space-between; align-items: center; gap: 10px;
        }
        body.fest-dark .kp-modal-head { border-color: #1e293b; }

        #kpPublicFab {
          position: fixed; right: 16px; bottom: 56px; z-index: 99979;
          border: none !important; border-radius: 999px !important; padding: 10px 16px !important;
          background: linear-gradient(135deg, #4f46e5, #7c3aed) !important;
          color: #ffffff !important; -webkit-text-fill-color: #ffffff !important;
          font-size: 12.5px !important; font-weight: 900 !important; cursor: pointer;
          box-shadow: 0 12px 28px rgba(79, 70, 229, 0.45);
          display: inline-flex; align-items: center; gap: 6px;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
        }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 6. SHARED LEADERBOARD & CATEGORY CHAMPIONS RENDERER
  // =========================================================
  function getFilteredStandings(maxRows = 0) {
    const q = st.search.trim().toLowerCase();
    let arr = st.standings.filter(r => {
      if (st.onlyQualified && !r.qualified) return false;
      if (st.filterCat && r.catId !== st.filterCat) return false;
      if (st.filterTeam && r.teamId !== st.filterTeam) return false;
      if (q) {
        const hay = `${r.admNo} ${r.name} ${r.catName} ${r.teamName} ${r.stuClass}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (maxRows > 0) arr = arr.slice(0, maxRows);
    return arr;
  }

  function renderLeaderboardView(host, opts = {}) {
    const awardTitle = getAwardTitle();
    const limit = opts.publicLimit || 0;
    const rows = getFilteredStandings(limit);
    const qualifiedTop3 = st.standings.filter(r => r.qualified).slice(0, 3);

    host.innerHTML = `
      ${qualifiedTop3.length > 0 ? `
        <div class="kp-podium">
          ${qualifiedTop3.map((r, i) => {
            const rankCls = i === 0 ? 'r1' : (i === 1 ? 'r2' : 'r3');
            const badge = i === 0 ? `👑 #1 ${awardTitle}` : (i === 1 ? '🥈 #2 Runner-Up' : '🥉 #3 Third Place');
            return `
              <div class="kp-pod-card ${rankCls}" data-kp-open-bk="${esc(r.pid)}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <span class="kp-pill ${i === 0 ? 'kp-p-gold' : 'kp-p-slate'}" style="font-size:11px;">${esc(badge)}</span>
                  <span style="font-family:'Outfit',sans-serif;font-size:22px;font-weight:900;color:#059669;">${r.percentage.toFixed(2)}%</span>
                </div>
                <div style="display:flex;align-items:center;gap:10px;margin-top:2px;">
                  ${r.photoUrl
                    ? `<img src="${esc(r.photoUrl)}" class="kp-av" />`
                    : `<span class="kp-av-init">${esc(r.name.slice(0, 2).toUpperCase())}</span>`
                  }
                  <div style="min-width:0;flex:1;">
                    <div style="font-weight:900;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                      ${r.admNo ? `#${esc(r.admNo)} ` : ''}${esc(r.name)}
                    </div>
                    <div style="font-size:11.5px;font-weight:700;opacity:0.8;">
                      🏷️ ${esc(r.catName)} • 🚩 ${esc(r.teamName)}
                    </div>
                  </div>
                </div>
                <div class="kp-bar-bg"><div class="kp-bar-fill" style="width:${Math.min(100, r.percentage)}%;"></div></div>
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;font-weight:800;">
                  <span>${r.totalPoints} / ${r.maxPossible} Pts (${r.entries.length} wins)</span>
                  <span>🥇${r.firsts} 🥈${r.seconds} 🥉${r.thirds}</span>
                </div>
                <div style="display:flex;gap:6px;margin-top:2px;">
                  <button type="button" class="kp-btn mini" data-kp-open-bk="${esc(r.pid)}" style="flex:1;">📊 Breakdown</button>
                  <button type="button" class="kp-btn gold mini" data-kp-poster="${esc(r.pid)}" style="flex:1;">🎨 Poster</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}

      <div class="kp-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:12px;">
          <div>
            <h2 class="kp-title">👑 ${esc(awardTitle)} — Percentage Leaderboard (${rows.length})</h2>
            <p class="kp-sub">
              Fair cross-category ranking: <strong>Percentage = (Individual Points ÷ Category Max Possible Points) × 100</strong>. Click any student for exact item breakdown!
            </p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${!opts.hideExports ? `
              <button type="button" id="kpCopyBtn" class="kp-btn mini">📋 Copy / WhatsApp</button>
              <button type="button" id="kpPdfBtn" class="kp-btn pdf mini">📄 PDF</button>
              <button type="button" id="kpXlsBtn" class="kp-btn success mini">📊 Excel</button>
            ` : ''}
            <button type="button" id="kpSyncBtn" class="kp-btn mini">🔄 Sync</button>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(175px, 1fr));gap:9px;margin-bottom:12px;">
          <input id="kpSearchInp" class="kp-inp" type="text" value="${esc(st.search)}" placeholder="🔍 Search Adm No, Student Name..." />
          <select id="kpFilCat" class="kp-sel">
            <option value="">🏷️ All Categories</option>
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${st.filterCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          <select id="kpFilTeam" class="kp-sel">
            <option value="">🚩 All Teams</option>
            ${st.teams.map(t => `<option value="${esc(t.id)}" ${st.filterTeam === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
          </select>
          ${isAdminPage ? `
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:800;padding:0 6px;cursor:pointer;">
              <input type="checkbox" id="kpOnlyQualChk" ${st.onlyQualified ? 'checked' : ''} /> Qualified Only
            </label>
          ` : ''}
        </div>

        ${rows.length === 0 ? `
          <div style="padding:36px 16px;text-align:center;border:1.5px dashed #cbd5e1;border-radius:16px;opacity:0.78;font-weight:700;">
            No individual result scores available yet to calculate ${esc(awardTitle)} percentage.
          </div>
        ` : `
          <div style="overflow-x:auto;border:1.5px solid #e2e8f0;border-radius:14px;">
            <table class="kp-tbl">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Participant</th>
                  <th>Category</th>
                  <th>Team</th>
                  <th>Scored / Max Pts</th>
                  <th>Percentage (%)</th>
                  <th>Prizes</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map(r => `
                  <tr style="cursor:pointer;" data-kp-open-bk="${esc(r.pid)}">
                    <td>
                      <span class="kp-pill ${r.overallRank === 1 ? 'kp-p-gold' : (r.overallRank && r.overallRank <= 3 ? 'kp-p-blue' : 'kp-p-slate')}" style="font-size:12px;">
                        ${r.overallRank === 1 ? '🥇 #1' : (r.overallRank === 2 ? '🥈 #2' : (r.overallRank === 3 ? '🥉 #3' : (r.overallRank ? `#${r.overallRank}` : 'N/Q')))}
                      </span>
                    </td>
                    <td>
                      <div style="display:flex;align-items:center;gap:8px;">
                        ${r.photoUrl ? `<img src="${esc(r.photoUrl)}" class="kp-av" style="width:32px;height:32px;" />` : ''}
                        <div>
                          <div style="font-weight:900;">${r.admNo ? `<span style="color:#4f46e5;">#${esc(r.admNo)}</span> ` : ''}${esc(r.name)}</div>
                          <div style="font-size:10.5px;opacity:0.74;font-weight:700;">${r.entries.length} individual win${r.entries.length === 1 ? '' : 's'}${r.stuClass ? ` • ${esc(r.stuClass)}` : ''}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span class="kp-pill kp-p-slate">${esc(r.catName)}</span>
                      <div style="font-size:10px;opacity:0.7;margin-top:2px;">Cat #${r.catRank || '—'}</div>
                    </td>
                    <td><strong>${esc(r.teamName)}</strong></td>
                    <td>
                      <strong>${r.totalPoints}</strong> / ${r.maxPossible}
                      <div style="font-size:10px;opacity:0.72;">${esc(r.denomFormula)}</div>
                    </td>
                    <td style="min-width:130px;">
                      <div style="font-family:'Outfit',sans-serif;font-size:16px;font-weight:900;color:#059669;">${r.percentage.toFixed(2)}%</div>
                      <div class="kp-bar-bg" style="margin-top:3px;"><div class="kp-bar-fill" style="width:${Math.min(100, r.percentage)}%;"></div></div>
                    </td>
                    <td style="white-space:nowrap;font-size:11.5px;font-weight:800;">
                      🥇${r.firsts} 🥈${r.seconds} 🥉${r.thirds}
                      ${r.gradeAs > 0 ? `<span class="kp-pill kp-p-green" style="margin-left:3px;">A:${r.gradeAs}</span>` : ''}
                    </td>
                    <td onclick="event.stopPropagation();">
                      <div style="display:flex;gap:5px;">
                        <button type="button" class="kp-btn mini" data-kp-open-bk="${esc(r.pid)}">📊 Details</button>
                        <button type="button" class="kp-btn gold mini" data-kp-poster="${esc(r.pid)}">🎨 Poster</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;

    const rerender = () => renderLeaderboardView(host, opts);
    host.querySelector('#kpSyncBtn')?.addEventListener('click', () => loadAllData(true));
    host.querySelector('#kpCopyBtn')?.addEventListener('click', () => copyWhatsAppSummary(rows));
    host.querySelector('#kpPdfBtn')?.addEventListener('click', () => printOfficialPDF(rows));
    host.querySelector('#kpXlsBtn')?.addEventListener('click', () => exportExcel(rows));

    const sr = host.querySelector('#kpSearchInp');
    if (sr) {
      sr.oninput = e => {
        st.search = e.target.value;
        rerender();
        const f = host.querySelector('#kpSearchInp');
        if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
      };
    }
    host.querySelector('#kpFilCat')?.addEventListener('change', e => { st.filterCat = e.target.value; rerender(); });
    host.querySelector('#kpFilTeam')?.addEventListener('change', e => { st.filterTeam = e.target.value; rerender(); });
    host.querySelector('#kpOnlyQualChk')?.addEventListener('change', e => { st.onlyQualified = e.target.checked; rerender(); });

    host.querySelectorAll('[data-kp-open-bk]').forEach(el => {
      el.onclick = () => {
        const rec = st.standings.find(x => x.pid === el.dataset.kpOpenBk);
        if (rec) openBreakdownModal(rec);
      };
    });
    host.querySelectorAll('[data-kp-poster]').forEach(el => {
      el.onclick = e => {
        e.stopPropagation();
        const rec = st.standings.find(x => x.pid === el.dataset.kpPoster);
        if (rec) openChampionPosterModal(rec);
      };
    });
  }

  function renderCategoryChampionsView(host) {
    const activeCats = st.categories.filter(c => !getCategoryMaxProfile(c).excluded);

    host.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(320px, 1fr));gap:14px;">
        ${activeCats.map(c => {
          const prof = getCategoryMaxProfile(c);
          const list = (st.byCategory[String(c.id)] || []).filter(r => r.qualified).slice(0, 5);
          return `
            <div class="kp-card" style="margin-bottom:0;">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:10px;">
                <div>
                  <h3 style="margin:0;font-size:16.5px;font-weight:900;">🏷️ ${esc(c.name)}</h3>
                  <div style="font-size:11.5px;opacity:0.75;font-weight:700;margin-top:2px;">
                    Max Basis: <strong>${prof.maxPossiblePoints} Pts</strong> (${esc(prof.formulaText)})
                  </div>
                </div>
                <span class="kp-pill kp-p-blue">${list.length} Top</span>
              </div>
              ${list.length === 0 ? `
                <div style="padding:16px;text-align:center;font-size:12px;opacity:0.7;font-weight:700;">No individual scores in this category yet.</div>
              ` : `
                <div style="display:flex;flex-direction:column;gap:7px;">
                  ${list.map(r => `
                    <div style="padding:9px 11px;border-radius:12px;border:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;gap:8px;cursor:pointer;" data-kp-cat-bk="${esc(r.pid)}">
                      <div style="min-width:0;flex:1;">
                        <div style="font-weight:900;font-size:13px;">
                          ${r.catRank === 1 ? '🥇' : (r.catRank === 2 ? '🥈' : (r.catRank === 3 ? '🥉' : `#${r.catRank}`))}
                          ${r.admNo ? `#${esc(r.admNo)} ` : ''}${esc(r.name)}
                        </div>
                        <div style="font-size:11px;opacity:0.76;font-weight:700;">🚩 ${esc(r.teamName)} • ${r.totalPoints}/${r.maxPossible} Pts</div>
                      </div>
                      <div style="text-align:right;">
                        <div style="font-family:'Outfit',sans-serif;font-size:16px;font-weight:900;color:#059669;">${r.percentage.toFixed(2)}%</div>
                        <div style="font-size:10px;opacity:0.75;font-weight:800;">Overall #${r.overallRank || '—'}</div>
                      </div>
                    </div>
                  `).join('')}
                </div>
              `}
            </div>
          `;
        }).join('')}
      </div>
    `;

    host.querySelectorAll('[data-kp-cat-bk]').forEach(el => {
      el.onclick = () => {
        const rec = st.standings.find(x => x.pid === el.dataset.kpCatBk);
        if (rec) openBreakdownModal(rec);
      };
    });
  }

  // =========================================================
  // 7. ADMIN PANEL: "17. Kalaprathibha (%)" SIDEBAR & SETTINGS
  // =========================================================
  function applySingleIcon(btn, emoji, label) {
    const bcVal = getComputedStyle(btn, '::before').content;
    const hasPseudo = Boolean(bcVal && bcVal !== 'none' && bcVal !== 'normal' && bcVal !== '""' && bcVal !== "''");
    if (hasPseudo) {
      btn.setAttribute('data-kp-pseudo-ico', emoji);
      btn.innerHTML = `<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;">${esc(label)}</span>`;
      return;
    }
    btn.innerHTML = `<span style="margin-right:8px;flex-shrink:0;">${emoji}</span><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;">${esc(label)}</span>`;
  }

  function ensureAdminSection() {
    let sec = document.getElementById('section-kalaprathibha');
    if (sec) return sec;
    const refSec = document.getElementById('section-participants') || document.getElementById('section-items') || document.querySelector('main > section');
    if (!refSec || !refSec.parentElement) return null;
    sec = document.createElement('section');
    sec.id = 'section-kalaprathibha';
    sec.className = 'hidden';
    sec.style.display = 'none';
    refSec.parentElement.appendChild(sec);
    return sec;
  }

  function ensureAdminNavButton() {
    if (!isAdminPage || isLoginScreenVisible()) return null;
    ensureAdminSection();
    let btn = document.getElementById('kpAdminNavBtn');
    if (btn) return btn;
    const sb = findVisibleSidebarContainer();
    if (!sb) return null;
    const template = Array.from(sb.querySelectorAll('button')).find(b => /Items|Categories|Gallery/i.test((b.textContent || '').trim())) || sb.querySelector('button');
    if (!template) return null;

    btn = template.cloneNode(true);
    btn.id = 'kpAdminNavBtn';
    btn.type = 'button';
    btn.removeAttribute('onclick');
    btn.removeAttribute('data-section');
    btn.removeAttribute('data-target');
    btn.removeAttribute('data-er-is-gallery-btn');
    btn.classList.remove(...SIDEBAR_ACTIVE_CLASSES, 'er-sb-active', 'ph-sb-active', 'pr-sb-active', 'sh-sb-active', 'am-sb-active', 'cps-sb-active', 'clw-sb-active', 'kp-sb-active', 'er-gallery-nav-btn');
    btn.title = '17. Kalaprathibha (%)';
    sb.appendChild(btn);
    applySingleIcon(btn, '👑', '17. Kalaprathibha (%)');

    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      openAdminTab();
    });
    return btn;
  }

  function openAdminTab() {
    const sec = ensureAdminSection();
    if (!sec) return;
    st.adminActive = true;

    const parent = sec.parentElement;
    if (parent) {
      Array.from(parent.children).forEach(ch => {
        if (ch === sec || ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE' || ch.tagName === 'HEADER' || ch.tagName === 'ASIDE') return;
        if (ch.id === 'festWingSwitcherBar' || ch.id === 'msAdminPowerBar') return;
        ch.setAttribute('data-kp-hidden-section', '1');
      });
    }
    ['data-am-hidden-section', 'data-cp-hidden-section', 'data-clw-hidden-section', 'data-er-hidden-section', 'data-ph-hidden-section', 'data-pr-hidden-section', 'data-sh-hidden-section', 'data-kp-hidden-section']
      .forEach(a => sec.removeAttribute(a));
    sec.classList.remove('hidden');
    sec.style.display = 'block';

    const sb = findVisibleSidebarContainer();
    const myBtn = document.getElementById('kpAdminNavBtn');
    if (sb && myBtn) {
      Array.from(sb.querySelectorAll('button')).forEach(b => {
        if (b === myBtn) b.classList.add('kp-sb-active');
        else b.classList.remove('kp-sb-active', 'clw-sb-active', 'cps-sb-active', 'am-sb-active', 'sh-sb-active', 'er-sb-active', 'ph-sb-active', 'pr-sb-active', ...SIDEBAR_ACTIVE_CLASSES);
      });
    }

    if (!st.loaded) loadAllData(true);
    else renderAdminSection();
  }

  function closeAdminTab() {
    if (!st.adminActive) return;
    st.adminActive = false;
    document.querySelectorAll('[data-kp-hidden-section="1"]').forEach(el => el.removeAttribute('data-kp-hidden-section'));
    const sec = document.getElementById('section-kalaprathibha');
    if (sec) { sec.style.display = 'none'; sec.classList.add('hidden'); }
    document.getElementById('kpAdminNavBtn')?.classList.remove('kp-sb-active');
  }

  function renderAdminSettingsTab(host) {
    const c = st.cfg;
    host.innerHTML = `
      <div class="kp-card">
        <h2 class="kp-title">⚙️ Percentage Formula &amp; Eligibility Settings</h2>
        <p class="kp-sub">
          Configure how maximum possible points are calculated for each category so Kalaprathibha is 100% fair across all categories.
        </p>

        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(210px, 1fr));gap:10px;margin-top:14px;">
          <div>
            <label class="kp-lbl">Calculation Formula Mode</label>
            <select id="kpFormulaSel" class="kp-sel">
              <option value="category_limit" ${c.formulaMode === 'category_limit' ? 'selected' : ''}>📊 Category Max Allowed Items (Recommended)</option>
              <option value="registered_items" ${c.formulaMode === 'registered_items' ? 'selected' : ''}>📝 Student Registered Individual Items</option>
            </select>
          </div>
          <div>
            <label class="kp-lbl">Arts Award Title</label>
            <input id="kpTitleArts" class="kp-inp" type="text" value="${esc(c.awardTitleArts)}" />
          </div>
          <div>
            <label class="kp-lbl">Sports Award Title</label>
            <input id="kpTitleSports" class="kp-inp" type="text" value="${esc(c.awardTitleSports)}" />
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(170px, 1fr));gap:10px;margin-top:10px;">
          <div>
            <label class="kp-lbl">Max Points / Stage Item</label>
            <input id="kpMaxPtsStg" class="kp-inp" type="number" min="1" step="0.5" value="${esc(c.maxPtsStageItem)}" />
          </div>
          <div>
            <label class="kp-lbl">Max Points / Non-Stage Item</label>
            <input id="kpMaxPtsNs" class="kp-inp" type="number" min="1" step="0.5" value="${esc(c.maxPtsNonStageItem)}" />
          </div>
          <div>
            <label class="kp-lbl">Max Points / Sports Item</label>
            <input id="kpMaxPtsSp" class="kp-inp" type="number" min="1" step="0.5" value="${esc(c.maxPtsSportsItem)}" />
          </div>
          <div>
            <label class="kp-lbl">Min Individual Items Required</label>
            <input id="kpMinItems" class="kp-inp" type="number" min="0" value="${esc(c.minItemsRequired)}" />
          </div>
          <div>
            <label class="kp-lbl">Min Points Required</label>
            <input id="kpMinPts" class="kp-inp" type="number" min="0" value="${esc(c.minPointsRequired)}" />
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:14px;padding:10px 12px;margin-top:12px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:12.5px;font-weight:800;">
          <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="kpExclGrp" ${c.excludeGroupItems ? 'checked' : ''} /> Exclude Group / Team / General Items
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="kpReqFirst" ${c.requireFirstPrize ? 'checked' : ''} /> Must have at least 1 First Prize
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="kpReqBoth" ${c.requireBothStageAndNs ? 'checked' : ''} /> Must score in both Stage &amp; Non-Stage
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="kpAdminDraft" ${c.adminIncludeDrafts ? 'checked' : ''} /> Include Draft Results in Admin Preview
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="kpPubPublic" ${c.publishPublic ? 'checked' : ''} /> 🌐 Show on Public Portal
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="kpPubTeam" ${c.publishTeam ? 'checked' : ''} /> 👥 Show on Team Portal
          </label>
        </div>

        <h3 style="margin:16px 0 8px;font-size:15px;font-weight:900;">🏷️ Per-Category Max Possible Points Table (Auto-Loaded from 3. Categories)</h3>
        <div style="overflow-x:auto;border:1px solid #e2e8f0;border-radius:12px;">
          <table class="kp-tbl">
            <thead>
              <tr>
                <th>Include</th>
                <th>Category</th>
                <th>Auto Limits (from 3. Categories)</th>
                <th>Override Max Items (Optional)</th>
                <th>Override Max Points (Optional)</th>
                <th>Effective Max Possible</th>
              </tr>
            </thead>
            <tbody>
              ${st.categories.map(cat => {
                const cid = String(cat.id);
                const ov = (c.catOverrides && c.catOverrides[cid]) || {};
                const prof = getCategoryMaxProfile(cat);
                return `
                  <tr data-kp-cat-row="${esc(cid)}">
                    <td><input type="checkbox" data-kp-cat-inc ${!prof.excluded ? 'checked' : ''} /></td>
                    <td><strong>${esc(cat.name)}</strong>${cat.code ? ` (${esc(cat.code)})` : ''}</td>
                    <td style="font-size:11.5px;font-weight:700;">
                      ${isSports
                        ? `Sports Max: ${prof.maxSp}${prof.maxTot ? ` | Tot: ${prof.maxTot}` : ''}`
                        : `Stage: ${prof.maxStg} | NS: ${prof.maxNs}${prof.maxTot ? ` | Tot: ${prof.maxTot}` : ''}`
                      }
                    </td>
                    <td><input type="number" min="1" class="kp-inp" data-kp-cat-items value="${esc(ov.maxItems || '')}" placeholder="Auto (${prof.maxItems})" style="max-width:120px !important;padding:5px 8px !important;" /></td>
                    <td><input type="number" min="1" class="kp-inp" data-kp-cat-pts value="${esc(ov.maxPoints || '')}" placeholder="Auto (${prof.maxPossiblePoints})" style="max-width:130px !important;padding:5px 8px !important;" /></td>
                    <td><span class="kp-pill ${prof.excluded ? 'kp-p-red' : 'kp-p-green'}">${prof.excluded ? 'Excluded' : `${prof.maxPossiblePoints} Pts`}</span></td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

        <div style="margin-top:14px;display:flex;gap:8px;">
          <button type="button" id="kpSaveSetBtn" class="kp-btn primary">💾 Save Settings &amp; Recalculate</button>
        </div>
      </div>
    `;

    host.querySelector('#kpSaveSetBtn').onclick = async e => {
      const btn = e.currentTarget;
      btn.disabled = true;

      const nextOverrides = {};
      host.querySelectorAll('[data-kp-cat-row]').forEach(tr => {
        const cid = tr.dataset.kpCatRow;
        const inc = tr.querySelector('[data-kp-cat-inc]').checked;
        const mItems = tr.querySelector('[data-kp-cat-items]').value.trim();
        const mPts = tr.querySelector('[data-kp-cat-pts]').value.trim();
        nextOverrides[cid] = { excluded: !inc, maxItems: mItems, maxPoints: mPts };
      });

      const nextCfg = Object.assign({}, st.cfg, {
        formulaMode: host.querySelector('#kpFormulaSel').value,
        awardTitleArts: host.querySelector('#kpTitleArts').value.trim() || 'KALAPRATHIBHA',
        awardTitleSports: host.querySelector('#kpTitleSports').value.trim() || 'SPORTS STAR CHAMPION',
        maxPtsStageItem: positiveOrDefault(host.querySelector('#kpMaxPtsStg').value, 10),
        maxPtsNonStageItem: positiveOrDefault(host.querySelector('#kpMaxPtsNs').value, 10),
        maxPtsSportsItem: positiveOrDefault(host.querySelector('#kpMaxPtsSp').value, 10),
        minItemsRequired: Math.max(0, Number(host.querySelector('#kpMinItems').value) || 0),
        minPointsRequired: Math.max(0, Number(host.querySelector('#kpMinPts').value) || 0),
        excludeGroupItems: host.querySelector('#kpExclGrp').checked,
        requireFirstPrize: host.querySelector('#kpReqFirst').checked,
        requireBothStageAndNs: host.querySelector('#kpReqBoth').checked,
        adminIncludeDrafts: host.querySelector('#kpAdminDraft').checked,
        publishPublic: host.querySelector('#kpPubPublic').checked,
        publishTeam: host.querySelector('#kpPubTeam').checked,
        catOverrides: nextOverrides
      });

      const res = await saveConfigToDb(nextCfg);
      btn.disabled = false;
      if (!res.ok) {
        notify('Save failed! Please verify Step 1 SQL was run in Supabase.', true);
        return;
      }

      st.cfg = nextCfg;
      computePercentageStandings();
      broadcastUpdate();
      notify('✅ Kalaprathibha percentage rules saved & recalculated!');
      renderAdminSection();
    };
  }

  function renderAdminSection() {
    const sec = document.getElementById('section-kalaprathibha');
    if (!sec) return;
    const pubLive = Boolean(st.cfg.publishPublic);

    sec.innerHTML = `
      <div class="kp-wrap">
        <div class="kp-card" style="padding:12px 16px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
          <div style="display:flex;flex-wrap:wrap;gap:7px;">
            <button type="button" class="kp-btn ${st.adminTab === 'leaderboard' ? 'primary' : ''}" data-kp-atab="leaderboard">👑 Overall Percentage Ranking (${st.standings.filter(r => r.qualified).length})</button>
            <button type="button" class="kp-btn ${st.adminTab === 'categories' ? 'primary' : ''}" data-kp-atab="categories">🏷️ Category Champions</button>
            <button type="button" class="kp-btn ${st.adminTab === 'settings' ? 'primary' : ''}" data-kp-atab="settings">⚙️ Formula &amp; Rules</button>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:7px;align-items:center;">
            <span class="kp-pill ${pubLive ? 'kp-p-green' : 'kp-p-slate'}">${pubLive ? '🌐 Live on Public Portal' : '🔒 Hidden on Public Portal'}</span>
            <button type="button" id="kpQuickPubBtn" class="kp-btn mini ${pubLive ? '' : 'success'}">
              ${pubLive ? '🔒 Hide from Public' : '🚀 Publish to Public Portal'}
            </button>
          </div>
        </div>
        <div id="kpAdminBody"></div>
      </div>
    `;

    sec.querySelectorAll('[data-kp-atab]').forEach(b => {
      b.onclick = () => { st.adminTab = b.dataset.kpAtab; renderAdminSection(); };
    });

    sec.querySelector('#kpQuickPubBtn').onclick = async () => {
      const nextCfg = Object.assign({}, st.cfg, { publishPublic: !st.cfg.publishPublic });
      const res = await saveConfigToDb(nextCfg);
      if (res.ok) {
        st.cfg = nextCfg;
        broadcastUpdate();
        notify(nextCfg.publishPublic ? '🌐 Kalaprathibha published live to Public Portal!' : '🔒 Kalaprathibha hidden from Public Portal.');
        renderAdminSection();
      } else {
        notify('Save failed. Please run Step 1 SQL in Supabase.', true);
      }
    };

    const body = document.getElementById('kpAdminBody');
    if (st.adminTab === 'leaderboard') renderLeaderboardView(body);
    else if (st.adminTab === 'categories') renderCategoryChampionsView(body);
    else renderAdminSettingsTab(body);
  }

  // =========================================================
  // 8. TEAM PORTAL MENU ("👑 Kalaprathibha (%)")
  // =========================================================
  function ensureTeamNavButton() {
    if (!isTeamPage || isLoginScreenVisible()) return;
    const existing = document.getElementById('kpTeamNavBtn');
    if (!st.cfg.publishTeam) {
      existing?.remove();
      if (st.teamActive) closeTeamSection();
      return;
    }
    if (existing) return;

    const sb = findVisibleSidebarContainer();
    if (!sb) return;
    const logoutBtn = Array.from(sb.querySelectorAll('button')).find(b => /Logout/i.test((b.textContent || '').trim()));
    const template = Array.from(sb.querySelectorAll('button')).find(b => /Schedule|Search|Team\s*Participants/i.test((b.textContent || '').trim())) || sb.querySelector('button');
    if (!template) return;

    const btn = template.cloneNode(true);
    btn.id = 'kpTeamNavBtn';
    btn.type = 'button';
    btn.removeAttribute('onclick');
    btn.classList.remove(...SIDEBAR_ACTIVE_CLASSES, 'cps-sb-active', 'kp-sb-active');
    btn.innerHTML = `<span style="margin-right:8px;">👑</span><span style="display:flex;flex-direction:column;text-align:left;line-height:1.2;"><strong>Kalaprathibha (%)</strong><small style="font-size:10.5px;opacity:0.74;font-weight:600;">Percentage Standings</small></span>`;

    if (logoutBtn && logoutBtn.parentElement === sb) sb.insertBefore(btn, logoutBtn);
    else sb.appendChild(btn);

    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      openTeamSection();
    });
  }

  function openTeamSection() {
    const mainEl = document.querySelector('main') || document.body;
    let host = document.getElementById('kpTeamHostSection');
    if (!host) {
      host = document.createElement('section');
      host.id = 'kpTeamHostSection';
      host.className = 'kp-wrap';
      mainEl.appendChild(host);
    }

    st.teamActive = true;
    Array.from(mainEl.children).forEach(ch => {
      if (ch === host || ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE') return;
      if (ch.id === 'festWingSwitcherBar') return;
      ch.setAttribute('data-kp-hidden-section', '1');
    });
    host.removeAttribute('data-cp-hidden-section');
    host.style.display = 'block';

    const sb = findVisibleSidebarContainer();
    const myBtn = document.getElementById('kpTeamNavBtn');
    if (sb && myBtn) {
      Array.from(sb.querySelectorAll('button')).forEach(b => {
        b.classList.toggle('kp-sb-active', b === myBtn);
        if (b !== myBtn) b.classList.remove('cps-sb-active', ...SIDEBAR_ACTIVE_CLASSES);
      });
    }
    renderTeamSection();
  }

  function closeTeamSection() {
    if (!st.teamActive) return;
    st.teamActive = false;
    document.querySelectorAll('[data-kp-hidden-section="1"]').forEach(el => el.removeAttribute('data-kp-hidden-section'));
    const host = document.getElementById('kpTeamHostSection');
    if (host) host.style.display = 'none';
    document.getElementById('kpTeamNavBtn')?.classList.remove('kp-sb-active');
  }

  function renderTeamSection() {
    const host = document.getElementById('kpTeamHostSection');
    if (!host) return;
    renderLeaderboardView(host, { hideExports: false });
  }

  // =========================================================
  // 9. PUBLIC PORTAL HUB (ONLY WHEN ADMIN PUBLISHES IT)
  // =========================================================
  function mountPublicSection() {
    if (!isPublicPage || isLoginScreenVisible() || !st.cfg.publishPublic) {
      removePublicWidgets();
      return;
    }
    injectStyles();

    let sec = document.getElementById('kpPublicSection');
    if (!sec) {
      sec = document.createElement('section');
      sec.id = 'kpPublicSection';
      sec.className = 'kp-wrap';
      sec.style.cssText = 'max-width:1240px;margin:24px auto;padding:0 16px;';
      const mainEl = document.querySelector('main') || document.body;
      const cpSec = document.getElementById('cpsPublicSection');
      if (cpSec && cpSec.parentElement) cpSec.insertAdjacentElement('beforebegin', sec);
      else mainEl.appendChild(sec);
    }

    renderLeaderboardView(sec, { publicLimit: Number(st.cfg.publicTopLimit) || 25, hideExports: true });

    let fab = document.getElementById('kpPublicFab');
    if (!fab) {
      fab = document.createElement('button');
      fab.id = 'kpPublicFab';
      fab.type = 'button';
      fab.onclick = () => {
        document.getElementById('kpPublicSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
      document.body.appendChild(fab);
    }
    fab.textContent = `👑 ${getAwardTitle()} (%)`;
  }

  // =========================================================
  // 10. BOOTSTRAP
  // =========================================================
  function boot() {
    if (isLoginScreenVisible()) {
      removePublicWidgets();
    } else {
      injectStyles();
      connectRealtime();
      setTimeout(() => loadAllData(false), isAdminPage ? 1300 : 600);
    }

    if (isAdminPage) {
      setTimeout(ensureAdminNavButton, 700);
      setTimeout(ensureAdminNavButton, 2000);

      document.addEventListener('click', e => {
        const btn = e.target && e.target.closest('button');
        if (!btn || btn.id === 'kpAdminNavBtn' || btn.closest('#section-kalaprathibha') || btn.closest('#kpBreakdownModal') || btn.closest('#kpPosterModal')) return;
        const inSb = Boolean(btn.closest('aside, nav, [id*="sidebar" i], [class*="sidebar" i]'));
        if (inSb && st.adminActive) closeAdminTab();
      }, true);

      if (typeof db !== 'undefined' && db.auth) {
        db.auth.onAuthStateChange((_e, session) => {
          if (session) {
            setTimeout(() => { injectStyles(); connectRealtime(); ensureAdminNavButton(); loadAllData(true); }, 1000);
          }
        });
      }
    }

    if (isTeamPage) {
      setTimeout(ensureTeamNavButton, 950);
      setTimeout(ensureTeamNavButton, 2300);

      document.addEventListener('click', e => {
        const btn = e.target && e.target.closest('button');
        if (!btn || btn.id === 'kpTeamNavBtn' || btn.closest('#kpTeamHostSection') || btn.closest('#kpBreakdownModal') || btn.closest('#kpPosterModal')) return;
        const inSb = Boolean(btn.closest('aside, nav, [id*="sidebar" i], [class*="sidebar" i]'));
        if (inSb && st.teamActive) closeTeamSection();
      }, true);

      window.addEventListener('fp:team-detected', () => {
        setTimeout(() => { injectStyles(); connectRealtime(); ensureTeamNavButton(); loadAllData(true); }, 400);
      });
    }

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      clearTimeout(obsTimer);
      obsTimer = setTimeout(() => {
        if (isLoginScreenVisible()) { removePublicWidgets(); return; }
        if (isAdminPage && !document.getElementById('kpAdminNavBtn')) {
          injectStyles();
          ensureAdminNavButton();
          if (!st.loaded) loadAllData(false);
        } else if (isTeamPage && !document.getElementById('kpTeamNavBtn')) {
          injectStyles();
          ensureTeamNavButton();
          if (!st.loaded) loadAllData(false);
        }
      }, 280);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();