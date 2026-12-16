// admin-reg-allteams-fix.js - Live Authenticated Replacement for:
// 1) 6. Registration & Codes -> "Admin Quick Arts/Sports Slot Registration (By Team)"
// 2) 7. Arts/Sports Programs & All-Teams Participants (All-Teams Registrations + Song/Topic Submissions)
// Fixes "All Arts Programs (0)", "Stg: 0/5", and "(0 Programs • 0 Entries)" by loading via authenticated Supabase client
// with full live counts, 3-color coding (Blue/Black/Red), shortfall alerts, timestamps, open/restricted categories & exports!
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__arafModuleLoaded) return;
  window.__arafModuleLoaded = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const wingIcon = isSports ? '⚽' : '🎨';
  const origFetch = window.fetch.bind(window);

  const st = {
    fest: null,
    teams: [],
    categories: [],
    items: [],
    participants: [],
    registrations: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    partsById: {},
    regsByItemId: {},
    regsByPartId: {},
    loading: false,
    loaded: false,
    realtimeBound: false
  };

  // State for Module 1: Admin Quick Slot Registration (By Team)
  const qUi = {
    teamId: '',
    catId: '',
    stage: '',
    progId: '',
    fill: 'all',
    progSearch: '',
    stuSearch: '',
    stuFilter: 'all', // 'all' | 'incomplete' | 'blue' | 'black'
    lastFocusedSlotKey: ''
  };

  // State for Module 2: 7. Arts/Sports Programs & All-Teams Participants
  const aUi = {
    tab: 'registrations', // 'registrations' | 'topics'
    viewMode: 'table',    // 'table' | 'cards'
    search: '',
    teamId: '',
    catId: '',
    progId: '',
    stage: '',
    type: '',
    stuClass: '',
    fill: 'all'           // 'all' | 'filled' | 'empty'
  };

  const qSlotDrafts = {};
  const qSavingSlots = new Set();
  let isRendering = false;
  let lastSelfSaveAt = 0;

  // =========================================================
  // 1. HELPERS & RULES (MATCHES TEAM PORTAL 100%)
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

  function normCompact(v) {
    return String(v ?? '').trim().toLowerCase().replace(/[^a-z0-9\u0D00-\u0D7F]+/g, '');
  }

  function getAdmNo(p) {
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
  }

  function compareAdm(a, b) {
    const ra = getAdmNo(a);
    const rb = getAdmNo(b);
    const na = parseInt((ra.match(/\d+/) || ['999999999'])[0], 10);
    const nb = parseInt((rb.match(/\d+/) || ['999999999'])[0], 10);
    return na - nb || ra.localeCompare(rb) || String(a.name || '').localeCompare(String(b.name || ''));
  }

  function getStudentClass(p) {
    if (!p) return '';
    return String(p.class_name || p.student_class || p.class || p.std || p.division || '').trim();
  }

  function getStudentPhoto(p) {
    if (!p) return '';
    return String(p.photo_url || p.photo || p.avatar_url || '').trim();
  }

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || 'Individual'
    ).trim() || 'Individual';
  }

  function isNonStageItem(item) {
    return /non[\s_-]*stage/i.test(String((item && item.stage_type) || ''));
  }

  function isMultiMemberType(item) {
    const t = getItemType(item).toLowerCase();
    return Boolean(item && (item.is_group || ['group', 'team', 'general', 'kulliyya', 'kulliya'].includes(t)));
  }

  function isCategoryOpenObj(cat) {
    if (!cat) return false;
    const nm = String(cat.name || '').trim().toLowerCase();
    const cd = String(cat.code || '').trim().toLowerCase();
    return /(general|kulliy+a|common|open\s*category)/i.test(nm) ||
           /^(gen|gn|kul|kl|kly|all|open)$/i.test(cd);
  }

  function isOpenCategoryItem(item) {
    if (!item) return false;
    const t = getItemType(item).trim().toLowerCase();
    if (/^(general|kulliy+a|common|open|all)$/i.test(t)) return true;
    return isCategoryOpenObj(st.catsById[String(item.category_id)] || null);
  }

  function isExcludedFromIndividualCount(item) {
    if (!item) return false;
    if (item.is_group === true) return true;
    const t = getItemType(item).trim().toLowerCase();
    if (/(group|team|general|kulliy+a|common|open)/i.test(t)) return true;
    return isCategoryOpenObj(st.catsById[String(item.category_id)] || null);
  }

  function parseAllowedCatIds(item) {
    if (!item || !item.allowed_category_ids) return [];
    let raw = item.allowed_category_ids;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch (_) { return []; }
    }
    return Array.isArray(raw) ? raw.map(v => String(v).trim()).filter(Boolean) : [];
  }

  function getItemCategoryRule(item) {
    if (!item) return { mode: 'open_all', allowedIds: [], allowedNames: [] };
    const customIds = parseAllowedCatIds(item);
    if (customIds.length > 0) {
      return { mode: 'restricted_list', allowedIds: customIds, allowedNames: customIds.map(id => st.catsById[id]?.name || id) };
    }
    if (isOpenCategoryItem(item)) return { mode: 'open_all', allowedIds: [], allowedNames: [] };
    if (item.category_id) {
      const cid = String(item.category_id);
      return { mode: 'single', allowedIds: [cid], allowedNames: [st.catsById[cid]?.name || 'Required Category'] };
    }
    return { mode: 'open_all', allowedIds: [], allowedNames: [] };
  }

  function positiveOrDefault(val, def) {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? n : def;
  }

  function getCatLimits(cat) {
    return {
      minStage: Math.max(0, Number(cat?.min_stage) || 0),
      maxStage: positiveOrDefault(cat?.max_stage, 5),
      minNonStage: Math.max(0, Number(cat?.min_non_stage) || 0),
      maxNonStage: positiveOrDefault(cat?.max_non_stage, 5),
      minSports: Math.max(0, Number(cat?.min_sports) || 0),
      maxSports: positiveOrDefault(cat?.max_sports, 3),
      maxTotal: Math.max(0, Number(cat?.max_total) || 0)
    };
  }

  function parseSlotFormulaLocal(rawVal) {
    if (typeof window.parseSlotFormula === 'function') return window.parseSlotFormula(rawVal);
    const str = String(rawVal ?? '').trim();
    const m = str.match(/^(\d+)\s*[*xX×]\s*(\d+)$/);
    if (m) {
      const a = Math.max(1, parseInt(m[1], 10));
      const b = Math.max(1, parseInt(m[2], 10));
      return { groups: a, members: b, total: Math.min(30, a * b), isFormula: true, label: `${a}×${b}` };
    }
    const n = parseInt(str, 10);
    const total = Number.isFinite(n) && n >= 1 ? Math.min(30, n) : 1;
    return { groups: 1, members: total, total, isFormula: false, label: String(total) };
  }

  function getItemSlotInfo(item) {
    if (!item) return { total: 1, isMulti: false, tag: '1' };
    const raw = item.slot_format ?? item.max_per_team ?? item.max_entries ?? item.max_participants ?? item.max_limit ?? 1;
    const parsed = parseSlotFormulaLocal(raw);
    const isMulti = isMultiMemberType(item) && parsed.total > 1;
    const tag = parsed.isFormula ? parsed.label : (isMulti ? `1×${parsed.total}` : `${parsed.total}`);
    return { total: parsed.total, isMulti, tag };
  }

  function getRawRegTs(reg) {
    return (reg && (reg.registered_at || reg.created_at || reg.inserted_at || reg.updated_at)) || '';
  }

  function getRegEpoch(reg) {
    const raw = getRawRegTs(reg);
    if (!raw) return 0;
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : 0;
  }

  function formatRegTs(reg) {
    const raw = getRawRegTs(reg);
    if (!raw) return '—';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true
    });
  }

  function getFestBrandInfo() {
    if (typeof window.getFestBranding === 'function') {
      try {
        const b = window.getFestBranding(activeWing);
        if (b && b.name) return b;
      } catch (_) {}
    }
    const f = st.fest || {};
    return {
      name: isSports ? (f.sports_name || f.name || 'Sports Meet') : (f.name || 'Arts Fest'),
      logo: isSports ? (f.sports_logo || '') : (f.arts_logo || '')
    };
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

  function getTeamPin(team) {
    if (!team) return '';
    return String(team.pin || team.team_pin || team.passcode || team.login_pin || team.password || '').trim();
  }

  // =========================================================
  // 2. AUTHENTICATED SUPABASE TABLE LOADER (NEVER MISSES ROWS)
  // =========================================================
  async function getAuthBearerToken() {
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    try {
      if (typeof db !== 'undefined' && db && db.auth && typeof db.auth.getSession === 'function') {
        const { data } = await db.auth.getSession();
        if (data && data.session && data.session.access_token) return data.session.access_token;
      }
    } catch (_) {}
    return apiKey || '';
  }

  async function fetchAllTableRows(tableName, orderCol = null) {
    // Method 1: Official Authenticated Supabase JS client (paginated up to 10,000 rows)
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

    // Method 2: Direct REST fallback with authenticated Bearer JWT
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    if (!baseUrl || !apiKey) return [];
    try {
      const token = await getAuthBearerToken();
      const orderQ = orderCol ? `&order=${encodeURIComponent(orderCol)}.asc` : '';
      const res = await origFetch(`${baseUrl}/rest/v1/${tableName}?select=*${orderQ}`, {
        headers: { apikey: apiKey, Authorization: 'Bearer ' + (token || apiKey) }
      });
      if (res.ok) {
        const j = await res.json();
        return Array.isArray(j) ? j : [];
      }
    } catch (_) {}
    return [];
  }

  function rebuildIndexes() {
    st.regsByItemId = {};
    st.regsByPartId = {};
    st.registrations.forEach(r => {
      const iId = r.item_id ?? r.program_id;
      const pId = r.participant_id ?? r.student_id;
      if (iId != null) {
        const ik = String(iId);
        if (!st.regsByItemId[ik]) st.regsByItemId[ik] = [];
        st.regsByItemId[ik].push(r);
      }
      if (pId != null) {
        const pk = String(pId);
        if (!st.regsByPartId[pk]) st.regsByPartId[pk] = [];
        st.regsByPartId[pk].push(r);
      }
    });
  }

  async function loadAllAdminData(force = false) {
    if (st.loading && !force) return;
    st.loading = true;
    try {
      const [festArr, teams, cats, allItems, parts, allRegs] = await Promise.all([
        fetchAllTableRows('fest_settings'),
        fetchAllTableRows('teams', 'name'),
        fetchAllTableRows('categories', 'name'),
        fetchAllTableRows('items', 'name'),
        fetchAllTableRows('participants'),
        fetchAllTableRows('registrations')
      ]);

      st.fest = (Array.isArray(festArr) && festArr[0]) || null;
      st.teams = Array.isArray(teams) ? teams : [];
      st.categories = Array.isArray(cats) ? cats : [];

      // Case-insensitive & null-safe wing filter (null/empty defaults to Arts)
      st.items = (Array.isArray(allItems) ? allItems : []).filter(it => {
        const w = String(it.wing || 'Arts').trim().toLowerCase();
        return isSports ? w === 'sports' : (w === '' || w === 'arts');
      });

      st.participants = (Array.isArray(parts) ? parts : []).sort(compareAdm);

      st.teamsById = {};
      st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });
      st.catsById = {};
      st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
      st.itemsById = {};
      st.items.forEach(it => { st.itemsById[String(it.id)] = it; });
      st.partsById = {};
      st.participants.forEach(p => { st.partsById[String(p.id)] = p; });

      st.registrations = (Array.isArray(allRegs) ? allRegs : []).filter(r =>
        r && st.itemsById[String(r.item_id ?? r.program_id)]
      );

      // Default selected team for Quick Slot Registration
      if (!qUi.teamId || !st.teamsById[qUi.teamId]) {
        qUi.teamId = st.teams[0] ? String(st.teams[0].id) : '';
      }

      rebuildIndexes();
      st.loaded = true;
      bindRealtime();
      mountAndRenderBoth();
    } catch (_) {
    } finally {
      st.loading = false;
    }
  }

  function bindRealtime() {
    if (st.realtimeBound || typeof db === 'undefined' || typeof db.channel !== 'function') return;
    st.realtimeBound = true;
    try {
      db.channel('araf-admin-live-sync')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'registrations' }, () => {
          if (Date.now() - lastSelfSaveAt < 2500 || qSavingSlots.size > 0) return;
          clearTimeout(window.__arafRtTimer);
          window.__arafRtTimer = setTimeout(() => loadAllAdminData(true), 500);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, () => {
          clearTimeout(window.__arafRtTimer);
          window.__arafRtTimer = setTimeout(() => loadAllAdminData(true), 600);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'participants' }, () => {
          clearTimeout(window.__arafRtTimer);
          window.__arafRtTimer = setTimeout(() => loadAllAdminData(true), 600);
        })
        .subscribe();
    } catch (_) {}
  }

  // =========================================================
  // 3. STYLES
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('arafFixStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'arafFixStyles';
      style.textContent = `
        [data-araf-legacy-hidden="1"] {
          display: none !important;
        }
        .araf-wrap {
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
          margin: 14px 0 24px;
        }
        .araf-shell {
          background: rgba(255, 255, 255, 0.98);
          border: 1.5px solid #e2e8f0;
          border-radius: 22px;
          padding: 18px 20px;
          box-shadow: 0 14px 36px -20px rgba(15, 23, 42, 0.14);
        }
        body.fest-dark .araf-shell {
          background: rgba(15, 23, 42, 0.96);
          border-color: #334155;
          color: #f8fafc;
        }
        .araf-topbar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          margin-bottom: 14px;
          padding: 10px 14px;
          border-radius: 16px;
          background: #ffffff;
          border: 1.5px solid #e2e8f0;
        }
        body.fest-dark .araf-topbar { background: #0f172a; border-color: #334155; }

        .araf-head {
          display: flex;
          flex-wrap: wrap;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          padding-bottom: 13px;
          margin-bottom: 14px;
          border-bottom: 1px solid #e2e8f0;
        }
        body.fest-dark .araf-head { border-color: #1e293b; }
        .araf-title {
          margin: 0;
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 19px;
          font-weight: 900;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .araf-sub { margin: 3px 0 0; font-size: 12px; opacity: 0.76; font-weight: 600; }

        .araf-actions { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; }
        html body button.araf-btn[type="button"] {
          border: 1px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          padding: 7.5px 12px;
          border-radius: 10px;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          white-space: nowrap;
        }
        body.fest-dark button.araf-btn[type="button"] {
          background-color: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }
        html body button.araf-btn.primary[type="button"],
        html body button.araf-tab.active[type="button"] {
          border: none !important;
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          box-shadow: 0 6px 16px -6px rgba(79, 70, 229, 0.5);
        }
        html body[data-fest-wing="Sports"] button.araf-btn.primary[type="button"],
        html body[data-fest-wing="Sports"] button.araf-tab.active[type="button"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        }
        html body button.araf-tab[type="button"] {
          border: 1.5px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #334155 !important;
          -webkit-text-fill-color: #334155 !important;
          padding: 8px 14px;
          border-radius: 11px;
          font-size: 12.5px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }
        body.fest-dark button.araf-tab:not(.active)[type="button"] {
          background-color: #1e293b !important;
          border-color: #475569 !important;
          color: #e2e8f0 !important;
          -webkit-text-fill-color: #e2e8f0 !important;
        }
        html body button.araf-btn.pdf[type="button"] {
          border: none !important;
          background-color: #e11d48 !important;
          background-image: linear-gradient(135deg, #e11d48, #be123c) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.araf-btn.excel[type="button"] {
          border: none !important;
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #047857) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.araf-btn.email[type="button"] {
          border: none !important;
          background-color: #0284c7 !important;
          background-image: linear-gradient(135deg, #0284c7, #0369a1) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.araf-btn.wa[type="button"] {
          border: none !important;
          background-color: #16a34a !important;
          background-image: linear-gradient(135deg, #16a34a, #15803d) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.araf-btn.copy[type="button"] {
          border: 1.5px solid #c7d2fe !important;
          background-color: #eef2ff !important;
          color: #3730a3 !important;
          -webkit-text-fill-color: #3730a3 !important;
        }
        html body button.araf-btn.danger[type="button"] {
          border: 1px solid #fecdd3 !important;
          background-color: #fff1f2 !important;
          color: #be123c !important;
          -webkit-text-fill-color: #be123c !important;
        }
        html body button.araf-btn.mini[type="button"] {
          padding: 4px 9px;
          font-size: 11px;
          border-radius: 8px;
        }

        .araf-filters {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          padding: 11px 12px;
          border-radius: 14px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          margin-bottom: 12px;
        }
        body.fest-dark .araf-filters { background: rgba(30, 41, 59, 0.55); border-color: #334155; }
        .araf-inp, .araf-sel {
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 10px !important;
          padding: 7px 10px !important;
          font-size: 12px !important;
          font-weight: 700 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          outline: none;
          box-sizing: border-box;
          font-family: inherit;
        }
        .araf-filters .araf-inp { flex: 1.8 1 190px; min-width: 165px; }
        .araf-filters .araf-sel { flex: 1 1 135px; min-width: 120px; }
        body.fest-dark .araf-inp, body.fest-dark .araf-sel {
          background: #0f172a !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
        }

        .araf-lim-bar {
          margin-bottom: 13px;
          padding: 8px 13px;
          border-radius: 11px;
          background: #eef2ff;
          border: 1px solid #c7d2fe;
          color: #3730a3;
          font-size: 12px;
          font-weight: 800;
        }
        body.fest-dark .araf-lim-bar { background: rgba(49, 46, 129, 0.35); border-color: #4f46e5; color: #e0e7ff; }

        /* Quick Slot Registration Two-Column Workspace */
        .araf-q-grid {
          display: grid;
          grid-template-columns: minmax(275px, 330px) minmax(0, 1fr);
          gap: 16px;
          align-items: start;
        }
        @media (max-width: 960px) { .araf-q-grid { grid-template-columns: 1fr; } }

        .araf-stu-box {
          border: 1.5px solid #e2e8f0;
          border-radius: 18px;
          background: #f8fafc;
          overflow: hidden;
          max-height: 760px;
          display: flex;
          flex-direction: column;
        }
        body.fest-dark .araf-stu-box { background: #0f172a; border-color: #334155; }
        .araf-stu-head { padding: 11px 13px; background: #ffffff; border-bottom: 1px solid #e2e8f0; }
        body.fest-dark .araf-stu-head { background: #1e293b; border-color: #334155; }
        .araf-stu-list {
          padding: 10px 11px 13px;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 8px;
          flex: 1;
          overscroll-behavior: contain;
        }

        /* Unified 3-Color Student Cards (Blue / Black / Red) */
        .araf-stu-card {
          padding: 10px 11px;
          border-radius: 14px;
          border: 1.5px solid #fca5a5;
          border-left: 5px solid #dc2626;
          background: #fef2f2;
          color: #b91c1c;
          cursor: pointer;
          transition: transform 0.12s ease, box-shadow 0.12s ease;
        }
        .araf-stu-card:hover { transform: translateY(-1px); box-shadow: 0 6px 14px -8px rgba(0, 0, 0, 0.25); }
        .araf-stu-card.tier-blue { border-color: #93c5fd; border-left-color: #2563eb; background: #eff6ff; color: #1d4ed8; }
        .araf-stu-card.tier-black { border-color: #64748b; border-left-color: #000000; background: #f1f5f9; color: #000000; }
        body.fest-dark .araf-stu-card { background: rgba(220, 38, 38, 0.18); color: #fca5a5; border-color: #ef4444; }
        body.fest-dark .araf-stu-card.tier-blue { background: rgba(37, 99, 235, 0.18); color: #93c5fd; border-color: #60a5fa; }
        body.fest-dark .araf-stu-card.tier-black { background: rgba(15, 23, 42, 0.92); color: #f1f5f9; border-color: #cbd5e1; }

        .araf-pill {
          display: inline-flex; align-items: center; gap: 3px;
          padding: 2.5px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 800; white-space: nowrap;
        }
        .araf-p-blue { background: #dbeafe; color: #1d4ed8; border: 1px solid #93c5fd; }
        .araf-p-black { background: #e2e8f0; color: #000000; border: 1px solid #475569; }
        .araf-p-red { background: #fee2e2; color: #b91c1c; border: 1px solid #fca5a5; }
        .araf-p-short { background: #dc2626; color: #ffffff; border: 1px solid #991b1b; }
        .araf-p-purple { background: #f3e8ff; color: #6b21a8; border: 1px solid #d8b4fe; }
        .araf-p-teal { background: #ccfbf1; color: #0f766e; }
        .araf-p-amber { background: #fef3c7; color: #92400e; }
        .araf-p-green { background: #dcfce7; color: #166534; }
        .araf-p-slate { background: #e2e8f0; color: #334155; }
        body.fest-dark .araf-p-slate { background: #1e293b; color: #cbd5e1; }

        .araf-prog-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
          gap: 12px;
        }
        @media (max-width: 540px) { .araf-prog-grid { grid-template-columns: 1fr; } }

        .araf-prog-card {
          border: 1.5px solid #e2e8f0;
          border-radius: 16px;
          background: #ffffff;
          overflow: hidden;
        }
        .araf-prog-card.full { border-color: #86efac; }
        body.fest-dark .araf-prog-card { background: #0f172a; border-color: #334155; }
        .araf-prog-head {
          padding: 10px 13px;
          background: #f8fafc;
          border-bottom: 1px solid #e2e8f0;
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 8px;
        }
        .araf-prog-card.full .araf-prog-head { background: #f0fdf4; border-color: #bbf7d0; }
        body.fest-dark .araf-prog-head { background: rgba(30, 41, 59, 0.72) !important; border-color: #334155 !important; }
        .araf-slots { padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
        .araf-slot {
          padding: 8px 9px;
          border-radius: 12px;
          border: 1.5px solid #e2e8f0;
          background: #f8fafc;
        }
        .araf-slot.filled { border-color: #93c5fd; background: #eff6ff; }
        .araf-slot.err { border-color: #ef4444; background: #fef2f2; }
        body.fest-dark .araf-slot { background: #1e293b; border-color: #334155; }
        body.fest-dark .araf-slot.filled { background: rgba(37, 99, 235, 0.16); border-color: #60a5fa; }

        /* Master Table for 7. Arts Programs & All-Teams Participants */
        .araf-tbl-wrap {
          width: 100%;
          overflow-x: auto;
          border: 1.5px solid #e2e8f0;
          border-radius: 15px;
          background: #ffffff;
        }
        body.fest-dark .araf-tbl-wrap { background: #0f172a; border-color: #334155; }
        .araf-tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
        .araf-tbl th {
          background: #f1f5f9 !important;
          color: #334155 !important;
          padding: 9px 10px !important;
          text-align: left;
          font-size: 10.5px;
          font-weight: 800;
          text-transform: uppercase;
          border-bottom: 1.5px solid #e2e8f0 !important;
          white-space: nowrap;
        }
        .araf-tbl td {
          padding: 8px 10px !important;
          border-bottom: 1px solid #f1f5f9 !important;
          vertical-align: middle;
        }
        .araf-tbl tbody tr:nth-child(even) { background: rgba(248, 250, 252, 0.7); }
        body.fest-dark .araf-tbl th { background: #1e293b !important; color: #e2e8f0 !important; border-color: #334155 !important; }
        body.fest-dark .araf-tbl td { border-color: rgba(51, 65, 85, 0.5) !important; }
        body.fest-dark .araf-tbl tbody tr:nth-child(even) { background: rgba(30, 41, 59, 0.35); }

        .araf-av-xs {
          width: 26px; height: 26px; border-radius: 7px; object-fit: cover;
          border: 1px solid #cbd5e1; vertical-align: middle; margin-right: 6px;
        }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 4. TEAM STUDENT STATS ENGINE (FOR QUICK SLOT REGISTRATION)
  // =========================================================
  function computeTeamStudentStats(teamId) {
    const teamParts = st.participants.filter(p => String(p.team_id) === String(teamId));
    const map = {};
    teamParts.forEach(p => {
      const pid = String(p.id);
      const cat = st.catsById[String(p.category_id)] || null;
      const lim = getCatLimits(cat);
      const regs = (st.regsByPartId[pid] || []).filter(r => st.itemsById[String(r.item_id ?? r.program_id)]);

      let stageCnt = 0;
      let nonStageCnt = 0;
      let sportsCnt = 0;
      let groupCnt = 0;

      regs.forEach(r => {
        const it = st.itemsById[String(r.item_id ?? r.program_id)];
        if (!it) return;
        if (isExcludedFromIndividualCount(it)) groupCnt++;
        else if (isSports) sportsCnt++;
        else if (isNonStageItem(it)) nonStageCnt++;
        else stageCnt++;
      });

      const indTotal = isSports ? sportsCnt : (stageCnt + nonStageCnt);
      const stageMaxed = !isSports && stageCnt >= lim.maxStage;
      const nonStageMaxed = !isSports && nonStageCnt >= lim.maxNonStage;
      const sportsMaxed = isSports && sportsCnt >= lim.maxSports;
      const totalMaxed = lim.maxTotal > 0 && indTotal >= lim.maxTotal;

      const stageShort = !isSports && lim.minStage > 0 && stageCnt < lim.minStage;
      const nsShort = !isSports && lim.minNonStage > 0 && nonStageCnt < lim.minNonStage;
      const sportsShort = isSports && lim.minSports > 0 && sportsCnt < lim.minSports;

      const isLimitReached = isSports
        ? (sportsMaxed || totalMaxed)
        : ((stageMaxed && nonStageMaxed) || totalMaxed);

      let incomplete = false;
      if (isSports) incomplete = lim.minSports > 0 ? sportsShort : sportsCnt === 0;
      else incomplete = (lim.minStage > 0 || lim.minNonStage > 0) ? (stageShort || nsShort) : (indTotal === 0);

      const colorTier = incomplete ? 'red' : (isLimitReached ? 'black' : 'blue');

      let shortAlert = '';
      if (incomplete) {
        if (isSports) shortAlert = sportsShort ? `⚠️ Sports Min Not Met (${sportsCnt}/${lim.minSports})` : '⚠️ No Sports Registered';
        else if (stageShort && nsShort) shortAlert = `⚠️ Stage (${stageCnt}/${lim.minStage}) & NS (${nonStageCnt}/${lim.minNonStage}) Short`;
        else if (stageShort) shortAlert = `⚠️ Stage Min Not Met (${stageCnt}/${lim.minStage} • Need ${lim.minStage - stageCnt})`;
        else if (nsShort) shortAlert = `⚠️ Non-Stage Min Not Met (${nonStageCnt}/${lim.minNonStage} • Need ${lim.minNonStage - nonStageCnt})`;
        else shortAlert = '⚠️ Not Registered';
      }

      map[pid] = {
        p, cat, lim, regs,
        stageCnt, nonStageCnt, sportsCnt, groupCnt, indTotal,
        stageMaxed, nonStageMaxed, sportsMaxed, totalMaxed,
        stageShort, nsShort, sportsShort,
        isLimitReached, incomplete, colorTier, shortAlert
      };
    });
    return map;
  }

  function lookupAnyStudentByAdmNo(raw) {
    const clean = String(raw || '').trim().replace(/^#/, '');
    if (!clean) return null;
    const lower = clean.toLowerCase();
    const compact = normCompact(clean);
    const numOnly = clean.replace(/^0+/, '') || '0';
    const isNum = /^\d+$/.test(clean);

    return (
      st.participants.find(p => {
        const a = String(p.admission_no || '').trim().toLowerCase();
        const c = String(p.chest_no || '').trim().toLowerCase();
        return (a && a === lower) || (c && c === lower);
      }) ||
      (isNum && st.participants.find(p => {
        const a = String(p.admission_no || '').trim();
        const c = String(p.chest_no || '').trim();
        return (/^\d+$/.test(a) && (a.replace(/^0+/, '') || '0') === numOnly) ||
               (/^\d+$/.test(c) && (c.replace(/^0+/, '') || '0') === numOnly);
      })) ||
      (compact.length >= 2 && st.participants.find(p =>
        normCompact(p.admission_no) === compact || normCompact(p.chest_no) === compact
      )) ||
      null
    );
  }

  function validateAdminCandidate(rawAdm, item, team, stuMap) {
    const clean = String(rawAdm || '').trim();
    if (!clean) return { ok: false, msg: '' };

    const stu = lookupAnyStudentByAdmNo(clean);
    if (!stu) return { ok: false, msg: `❌ Adm No. "${clean}" not found` };

    const stuTeam = st.teamsById[String(stu.team_id)] || null;
    const stuCat = st.catsById[String(stu.category_id)] || null;

    if (String(stu.team_id) !== String(team.id)) {
      return { ok: false, msg: `🚨 Wrong Team! ${stu.name} belongs to ${stuTeam ? stuTeam.name : 'another team'}` };
    }

    const catRule = getItemCategoryRule(item);
    const stuCatId = String(stu.category_id || '');
    const stuCatName = stuCat ? stuCat.name : 'Unknown';

    if (catRule.mode === 'restricted_list' && !catRule.allowedIds.includes(stuCatId)) {
      return { ok: false, msg: `🚨 Wrong Category! ${stu.name} (${stuCatName}) • Allowed: ${catRule.allowedNames.join(', ')}` };
    }
    if (catRule.mode === 'single' && !catRule.allowedIds.includes(stuCatId)) {
      return { ok: false, msg: `🚨 Wrong Category! ${stu.name} (${stuCatName}) • Required: ${catRule.allowedNames[0]}` };
    }

    const itemTeamRegs = (st.regsByItemId[String(item.id)] || []).filter(r => {
      const p = st.partsById[String(r.participant_id ?? r.student_id)];
      return String(r.team_id || (p && p.team_id) || '') === String(team.id);
    });
    if (itemTeamRegs.some(r => String(r.participant_id ?? r.student_id) === String(stu.id))) {
      return { ok: false, msg: `🚨 Duplicate! ${stu.name} is already registered in this program` };
    }

    if (!isExcludedFromIndividualCount(item)) {
      const sInfo = stuMap[String(stu.id)];
      if (sInfo) {
        const lim = sInfo.lim;
        if (isSports && sInfo.sportsCnt >= lim.maxSports) {
          return { ok: false, msg: `🚨 Limit Reached! ${stu.name} — Sports ${sInfo.sportsCnt}/${lim.maxSports} full` };
        }
        if (!isSports && isNonStageItem(item) && sInfo.nonStageCnt >= lim.maxNonStage) {
          return { ok: false, msg: `🚨 Limit Reached! ${stu.name} — Non-Stage ${sInfo.nonStageCnt}/${lim.maxNonStage} full` };
        }
        if (!isSports && !isNonStageItem(item) && sInfo.stageCnt >= lim.maxStage) {
          return { ok: false, msg: `🚨 Limit Reached! ${stu.name} — Stage ${sInfo.stageCnt}/${lim.maxStage} full` };
        }
        if (lim.maxTotal > 0 && sInfo.indTotal >= lim.maxTotal) {
          return { ok: false, msg: `🚨 Limit Reached! ${stu.name} — Total ${sInfo.indTotal}/${lim.maxTotal} full` };
        }
      }
    }

    return { ok: true, stu, stuCat };
  }

  // =========================================================
  // 5. ADMIN WRITE ACTIONS (ADD / REMOVE / UPDATE TOPIC)
  // =========================================================
  async function adminSaveRegistration(itemId, slotKey, rawAdm, topicVal, nextFocusKey) {
    const clean = String(rawAdm || '').trim();
    if (!clean || qSavingSlots.has(slotKey)) return;

    const team = st.teamsById[qUi.teamId];
    const item = st.itemsById[String(itemId)];
    if (!team || !item) return;

    const stuMap = computeTeamStudentStats(team.id);
    const check = validateAdminCandidate(clean, item, team, stuMap);
    if (!check.ok) {
      if (check.msg) {
        const prev = document.getElementById(`arafQPrev_${slotKey}`);
        const box = document.getElementById(`arafQSlot_${slotKey}`);
        if (box) box.classList.add('err');
        if (prev) prev.innerHTML = `<span style="color:#dc2626;font-weight:800;">${esc(check.msg)}</span>`;
        notify(check.msg, true);
      }
      return;
    }

    const stu = check.stu;
    const topicClean = String(topicVal || '').trim();
    qSavingSlots.add(slotKey);
    lastSelfSaveAt = Date.now();

    const prev = document.getElementById(`arafQPrev_${slotKey}`);
    if (prev) prev.innerHTML = `<span style="color:#4f46e5;font-weight:800;">⏳ Saving ${esc(stu.name)}...</span>`;

    try {
      let insertedRow = null;

      // Method 1: Authenticated Admin direct insert
      if (typeof db !== 'undefined' && db && typeof db.from === 'function') {
        const payload = {
          item_id: item.id,
          participant_id: stu.id,
          team_id: team.id,
          wing: activeWing,
          registered_at: new Date().toISOString()
        };
        if (topicClean) payload.item_title = topicClean;

        let res = await db.from('registrations').insert(payload).select().single();
        if (res.error && /column .* does not exist/i.test(res.error.message || '')) {
          // Schema-safe retry with core columns
          const minPayload = { item_id: item.id, participant_id: stu.id, team_id: team.id };
          res = await db.from('registrations').insert(minPayload).select().single();
        }
        if (!res.error && res.data) {
          insertedRow = res.data;
        }
      }

      // Method 2: Secure RPC fallback if direct insert blocked by RLS
      if (!insertedRow && typeof db !== 'undefined' && db && typeof db.rpc === 'function') {
        const { data, error } = await db.rpc('team_add_registration', {
          p_team_id: String(team.id),
          p_pin: getTeamPin(team),
          p_item_id: String(item.id),
          p_participant_id: String(stu.id),
          p_wing: activeWing,
          p_item_title: topicClean
        });
        if (error) throw new Error(error.message);
        insertedRow = data;
      }

      if (!insertedRow) throw new Error('Could not save registration.');

      lastSelfSaveAt = Date.now();
      delete qSlotDrafts[slotKey];

      if (!insertedRow.item_id) insertedRow.item_id = item.id;
      if (!insertedRow.participant_id) insertedRow.participant_id = stu.id;
      if (!insertedRow.team_id) insertedRow.team_id = team.id;
      if (!insertedRow.registered_at && !insertedRow.created_at) insertedRow.registered_at = new Date().toISOString();

      st.registrations.push(insertedRow);
      rebuildIndexes();

      qUi.lastFocusedSlotKey = nextFocusKey || '';
      mountAndRenderBoth({ preferredQuickSlot: nextFocusKey || '' });
      notify(`✅ ${stu.name} (#${getAdmNo(stu)}) saved to ${item.name}!`);

      if (typeof window.loadRegistrations === 'function') {
        try { window.loadRegistrations(); } catch (_) {}
      }
    } catch (err) {
      notify('Save failed: ' + (err.message || err), true);
      if (prev) prev.innerHTML = `<span style="color:#dc2626;font-weight:800;">❌ ${esc(err.message || 'Save error')}</span>`;
    } finally {
      qSavingSlots.delete(slotKey);
    }
  }

  async function adminRemoveRegistration(regId, itemName, stuName, teamId) {
    if (!confirm(`Remove "${stuName}" from "${itemName}"?`)) return;
    lastSelfSaveAt = Date.now();
    try {
      let deleted = false;
      if (typeof db !== 'undefined' && db && typeof db.from === 'function') {
        const { error } = await db.from('registrations').delete().eq('id', regId);
        if (!error) deleted = true;
      }
      if (!deleted && typeof db !== 'undefined' && db && typeof db.rpc === 'function') {
        const tm = st.teamsById[String(teamId)] || st.teamsById[qUi.teamId];
        const { error } = await db.rpc('team_remove_registration', {
          p_team_id: String(tm ? tm.id : teamId),
          p_pin: getTeamPin(tm),
          p_reg_id: String(regId)
        });
        if (error) throw new Error(error.message);
      }

      lastSelfSaveAt = Date.now();
      st.registrations = st.registrations.filter(r => String(r.id) !== String(regId));
      rebuildIndexes();
      mountAndRenderBoth();
      notify(`✅ Removed ${stuName} from ${itemName}.`);
      if (typeof window.loadRegistrations === 'function') {
        try { window.loadRegistrations(); } catch (_) {}
      }
    } catch (err) {
      notify('Remove failed: ' + (err.message || err), true);
    }
  }

  async function adminUpdateTopic(regId, topicVal, teamId) {
    lastSelfSaveAt = Date.now();
    const cleanTopic = String(topicVal || '').trim();
    try {
      let updated = false;
      if (typeof db !== 'undefined' && db && typeof db.from === 'function') {
        const { error } = await db.from('registrations').update({ item_title: cleanTopic }).eq('id', regId);
        if (!error) updated = true;
      }
      if (!updated && typeof db !== 'undefined' && db && typeof db.rpc === 'function') {
        const tm = st.teamsById[String(teamId)] || st.teamsById[qUi.teamId];
        const { error } = await db.rpc('team_update_registration_topic', {
          p_team_id: String(tm ? tm.id : teamId),
          p_pin: getTeamPin(tm),
          p_reg_id: String(regId),
          p_item_title: cleanTopic
        });
        if (error) throw new Error(error.message);
      }
      const r = st.registrations.find(x => String(x.id) === String(regId));
      if (r) r.item_title = cleanTopic;
      notify('✅ Song / Topic updated!');
      mountAndRenderBoth();
    } catch (err) {
      notify('Update failed: ' + (err.message || err), true);
    }
  }

  // =========================================================
  // 6. PART 1 — RENDER "Admin Quick Arts/Sports Slot Registration (By Team)"
  // =========================================================
  function findRegistrationsSection() {
    return (
      document.getElementById('section-registrations') ||
      document.getElementById('section-registration') ||
      document.getElementById('section-codes') ||
      Array.from(document.querySelectorAll('section[id^="section-"]')).find(s =>
        /Admin\s+Quick\s+(Arts|Sports)\s+Slot\s+Registration/i.test(s.textContent || '')
      ) || null
    );
  }

  function findBrokenQuickRegLegacyRoot(regSec) {
    if (!regSec) return null;
    const hasQuick = el => {
      const t = el.textContent || '';
      return /Admin\s+Quick\s+(Arts|Sports)\s+Slot\s+Registration/i.test(t) &&
             /Select\s+any\s+team\s+to\s+view\s+or\s+fill/i.test(t);
    };
    const hasNative = el => {
      const t = el.textContent || '';
      if (/Assign\s+Code\s+Letter|Generate\s+Code\s+Letters|Code\s+Letters\s+Management|Randomize\s+Codes/i.test(t)) return true;
      return Array.from(el.querySelectorAll('table')).some(tb =>
        /Not\s+assigned|Code\s+Letter/i.test(tb.textContent || '')
      );
    };

    let cur = regSec;
    let guard = 0;
    while (guard++ < 15) {
      if (cur !== regSec && hasQuick(cur) && !hasNative(cur)) return cur;
      const next = Array.from(cur.children).find(ch =>
        ch.id !== 'arafQuickRegRoot' &&
        ch.tagName !== 'SCRIPT' && ch.tagName !== 'STYLE' &&
        hasQuick(ch)
      );
      if (!next) break;
      cur = next;
    }
    return (cur !== regSec && hasQuick(cur) && !hasNative(cur)) ? cur : null;
  }

  function renderQuickSlotReg(root, opts = {}) {
    if (!root) return;
    const stuListEl = root.querySelector('.araf-stu-list');
    const prevStuScroll = stuListEl ? stuListEl.scrollTop : 0;

    const team = st.teamsById[qUi.teamId] || st.teams[0] || null;
    if (!team) {
      root.innerHTML = `<div class="araf-shell" style="text-align:center;padding:28px;font-weight:800;">⏳ Loading teams &amp; programs...</div>`;
      return;
    }
    qUi.teamId = String(team.id);

    const stuMap = computeTeamStudentStats(team.id);
    const allTeamStus = Object.values(stuMap);

    // Filter programs for selected category / stage / program / fill / search
    const pq = qUi.progSearch.trim().toLowerCase();
    const catMatchedItems = st.items.filter(it => {
      if (qUi.catId) {
        const rule = getItemCategoryRule(it);
        const directMatch = String(it.category_id) === qUi.catId;
        const allowedMatch = rule.mode === 'restricted_list' && rule.allowedIds.includes(qUi.catId);
        if (!directMatch && !allowedMatch) return false;
      }
      if (!isSports && qUi.stage && (isNonStageItem(it) ? 'Non-Stage' : 'Stage') !== qUi.stage) return false;
      return true;
    });

    const filteredItems = catMatchedItems.filter(it => {
      if (qUi.progId && String(it.id) !== qUi.progId) return false;
      const teamRegs = (st.regsByItemId[String(it.id)] || []).filter(r => {
        const p = st.partsById[String(r.participant_id ?? r.student_id)];
        return String(r.team_id || (p && p.team_id) || '') === String(team.id);
      });
      const maxSlots = getItemSlotInfo(it).total;
      if (qUi.fill === 'open' && teamRegs.length >= maxSlots) return false;
      if (qUi.fill === 'filled' && teamRegs.length < maxSlots) return false;
      if (qUi.fill === 'empty' && teamRegs.length > 0) return false;
      if (pq) {
        const c = st.catsById[String(it.category_id)];
        const hay = `${it.item_code || ''} ${it.name} ${c ? c.name : ''} ${getItemType(it)}`.toLowerCase();
        if (!hay.includes(pq)) return false;
      }
      return true;
    });

    // Filter left-side students
    const sq = qUi.stuSearch.trim().toLowerCase();
    const selectedCatObj = qUi.catId ? st.catsById[qUi.catId] : null;
    const showAllCatsInStu = !selectedCatObj || isCategoryOpenObj(selectedCatObj);

    const filteredStus = allTeamStus.filter(s => {
      if (!showAllCatsInStu && String(s.p.category_id) !== qUi.catId) return false;
      if (qUi.stuFilter === 'incomplete' && !s.incomplete) return false;
      if (qUi.stuFilter === 'blue' && s.colorTier !== 'blue') return false;
      if (qUi.stuFilter === 'black' && s.colorTier !== 'black') return false;
      if (sq) {
        const hay = `${getAdmNo(s.p)} ${s.p.name || ''} ${s.cat ? s.cat.name : ''} ${getStudentClass(s.p)}`.toLowerCase();
        if (!hay.includes(sq)) return false;
      }
      return true;
    });

    const teamTotalEntries = st.registrations.filter(r => {
      const p = st.partsById[String(r.participant_id ?? r.student_id)];
      return String(r.team_id || (p && p.team_id) || '') === String(team.id);
    }).length;

    const limBarHtml = selectedCatObj && !isCategoryOpenObj(selectedCatObj)
      ? (() => {
          const lim = getCatLimits(selectedCatObj);
          return `
            <div class="araf-lim-bar">
              🏷️ ${esc(selectedCatObj.name)} — ${activeWing} Limits per Student:
              ${isSports
                ? `⚽ Sports: Min ${lim.minSports} / Max ${lim.maxSports}`
                : `🎭 Stage: Min ${lim.minStage} / Max ${lim.maxStage} • ✍️ Non-Stage: Min ${lim.minNonStage} / Max ${lim.maxNonStage}`
              }
              <span style="opacity:0.78;margin-left:8px;">(Group / Team / General / Kulliya excluded from individual limits)</span>
            </div>
          `;
        })()
      : '';

    root.innerHTML = `
      <div class="araf-shell">
        <div class="araf-head">
          <div>
            <h2 class="araf-title">🎯 Admin Quick ${activeWing} Slot Registration (By Team)</h2>
            <p class="araf-sub">
              <strong>${esc(team.name)}</strong>${team.code ? ` (${esc(team.code)})` : ''} •
              Live ${activeWing} Programs: <strong>${st.items.length}</strong> •
              Team Entries: <strong>${teamTotalEntries}</strong> •
              Click any student on the left to auto-fill the active slot box!
            </p>
          </div>
          <div class="araf-actions">
            <select id="arafQTeam" class="araf-sel" style="min-width:190px;font-weight:900;">
              ${st.teams.map(t => `<option value="${esc(t.id)}" ${String(t.id) === qUi.teamId ? 'selected' : ''}>Team: ${esc(t.name)}${t.code ? ' (' + esc(t.code) + ')' : ''}</option>`).join('')}
            </select>
            <button type="button" id="arafQSyncBtn" class="araf-btn">🔄 Sync Live</button>
          </div>
        </div>

        <div class="araf-filters">
          <select id="arafQCat" class="araf-sel">
            <option value="">🏷️ All Categories (${st.categories.length})</option>
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${qUi.catId === String(c.id) ? 'selected' : ''}>${esc(c.name)}${c.code ? ' (' + esc(c.code) + ')' : ''}</option>`).join('')}
          </select>
          ${!isSports ? `
            <select id="arafQStage" class="araf-sel">
              <option value="">🎭 Stage &amp; Non-Stage</option>
              <option value="Stage" ${qUi.stage === 'Stage' ? 'selected' : ''}>🎭 Stage Only</option>
              <option value="Non-Stage" ${qUi.stage === 'Non-Stage' ? 'selected' : ''}>✍️ Non-Stage Only</option>
            </select>
          ` : ''}
          <select id="arafQProg" class="araf-sel">
            <option value="">📋 All ${activeWing} Programs (${catMatchedItems.length})</option>
            ${catMatchedItems.map(it => `<option value="${esc(it.id)}" ${qUi.progId === String(it.id) ? 'selected' : ''}>${it.item_code ? '[' + esc(it.item_code) + '] ' : ''}${esc(it.name)}</option>`).join('')}
          </select>
          <select id="arafQFill" class="araf-sel">
            <option value="all" ${qUi.fill === 'all' ? 'selected' : ''}>All Slots (${catMatchedItems.length})</option>
            <option value="open" ${qUi.fill === 'open' ? 'selected' : ''}>Slots Remaining</option>
            <option value="filled" ${qUi.fill === 'filled' ? 'selected' : ''}>Fully Filled</option>
            <option value="empty" ${qUi.fill === 'empty' ? 'selected' : ''}>Not Registered</option>
          </select>
          <input id="arafQProgSearch" class="araf-inp" type="text" value="${esc(qUi.progSearch)}"
            placeholder="🔍 Search program name or code..." />
        </div>

        ${limBarHtml}

        <div class="araf-q-grid">
          <!-- Left: Live Team Students Panel -->
          <div class="araf-stu-box">
            <div class="araf-stu-head">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:7px;">
                <div style="font-weight:900;font-size:13.5px;">👥 ${esc(team.name)} Students (${filteredStus.length})</div>
                <span class="araf-pill araf-p-slate">${selectedCatObj && !isCategoryOpenObj(selectedCatObj) ? esc(selectedCatObj.name) : 'All'}</span>
              </div>
              <input id="arafQStuSearch" class="araf-inp" type="text" value="${esc(qUi.stuSearch)}"
                placeholder="🔍 Search Adm No. or student name..." style="width:100%;margin-bottom:7px;" />
              <div style="display:flex;flex-wrap:wrap;gap:4px;">
                <button type="button" class="araf-btn mini ${qUi.stuFilter === 'all' ? 'primary' : ''}" data-araf-qsf="all">All</button>
                <button type="button" class="araf-btn mini ${qUi.stuFilter === 'incomplete' ? 'primary' : ''}" data-araf-qsf="incomplete">🔴 Below Min</button>
                <button type="button" class="araf-btn mini ${qUi.stuFilter === 'blue' ? 'primary' : ''}" data-araf-qsf="blue">🔵 Min Met</button>
                <button type="button" class="araf-btn mini ${qUi.stuFilter === 'black' ? 'primary' : ''}" data-araf-qsf="black">⚫ Full</button>
              </div>
            </div>

            <div class="araf-stu-list">
              ${filteredStus.length === 0
                ? `<div style="text-align:center;padding:24px 10px;opacity:0.7;font-size:12px;font-weight:700;">No students found.</div>`
                : filteredStus.map(s => {
                    const cls = s.colorTier === 'black' ? 'tier-black' : (s.colorTier === 'blue' ? 'tier-blue' : '');
                    const pillTone = s.colorTier === 'black' ? 'araf-p-black' : (s.colorTier === 'blue' ? 'araf-p-blue' : 'araf-p-red');
                    const catCode = s.cat ? (s.cat.code || s.cat.name.slice(0, 4).toUpperCase()) : '—';
                    return `
                      <div class="araf-stu-card ${cls}" data-araf-pick-adm="${esc(getAdmNo(s.p))}" title="Click to fill #${esc(getAdmNo(s.p))} into active slot box">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:5px;">
                          <div style="font-weight:900;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                            #${esc(getAdmNo(s.p))} ${esc(s.p.name)}
                          </div>
                          <span class="araf-pill ${pillTone}">${esc(catCode)}</span>
                        </div>
                        ${s.shortAlert ? `<div style="font-size:10.5px;font-weight:900;margin-bottom:5px;padding:3px 7px;border-radius:7px;background:#dc2626;color:#ffffff;">${esc(s.shortAlert)}</div>` : ''}
                        <div style="display:flex;flex-wrap:wrap;gap:5px;">
                          ${isSports
                            ? `<span class="araf-pill ${s.sportsShort ? 'araf-p-short' : pillTone}">⚽ Sprt: ${s.sportsCnt}/${s.lim.maxSports}</span>`
                            : `<span class="araf-pill ${s.stageShort ? 'araf-p-short' : (s.colorTier === 'black' ? 'araf-p-black' : 'araf-p-blue')}">${s.stageShort ? '⚠️' : '✓'} Stg: ${s.stageCnt}/${s.lim.maxStage}</span>
                               <span class="araf-pill ${s.nsShort ? 'araf-p-short' : (s.colorTier === 'black' ? 'araf-p-black' : 'araf-p-blue')}">${s.nsShort ? '⚠️' : '✓'} NS: ${s.nonStageCnt}/${s.lim.maxNonStage}</span>`
                          }
                          <span class="araf-pill ${pillTone}">Tot: ${s.indTotal}</span>
                          ${s.groupCnt > 0 ? `<span class="araf-pill ${pillTone}">👥 Grp: ${s.groupCnt}</span>` : ''}
                        </div>
                      </div>
                    `;
                  }).join('')
              }
            </div>
          </div>

          <!-- Right: Live Program Slot Cards -->
          <div>
            ${filteredItems.length === 0 ? `
              <div style="text-align:center;padding:36px 16px;border:1.5px dashed #cbd5e1;border-radius:16px;opacity:0.78;font-weight:700;">
                No ${activeWing} programs match your filter.
              </div>
            ` : `
              <div class="araf-prog-grid">
                ${filteredItems.map(it => renderQuickProgramCardHtml(it, team, stuMap)).join('')}
              </div>
            `}
          </div>
        </div>
      </div>
    `;

    // Restore left student list scroll
    const newStuListEl = root.querySelector('.araf-stu-list');
    if (newStuListEl && prevStuScroll > 0) newStuListEl.scrollTop = prevStuScroll;

    bindQuickRegEvents(root, team, stuMap);

    if (opts.preferredQuickSlot) {
      const target = root.querySelector(`[data-araf-qinp][data-araf-qkey="${opts.preferredQuickSlot}"]`);
      if (target) target.focus({ preventScroll: true });
    }
  }

  function renderQuickProgramCardHtml(it, team, stuMap) {
    const cat = st.catsById[String(it.category_id)] || null;
    const catRule = getItemCategoryRule(it);
    const teamRegs = (st.regsByItemId[String(it.id)] || []).filter(r => {
      const p = st.partsById[String(r.participant_id ?? r.student_id)];
      return String(r.team_id || (p && p.team_id) || '') === String(team.id);
    });
    const slotInfo = getItemSlotInfo(it);
    const maxSlots = slotInfo.total;
    const totalSlots = Math.max(maxSlots, teamRegs.length);
    const isFull = teamRegs.length >= maxSlots;
    const needsTopic = Boolean(it.requires_item_details);
    const slotWord = slotInfo.isMulti ? 'Member' : 'Slot';

    const slotsHtml = [];
    for (let i = 0; i < totalSlots; i++) {
      const reg = teamRegs[i] || null;
      const slotKey = `${team.id}_${it.id}_${i}`;

      if (reg) {
        const stu = st.partsById[String(reg.participant_id ?? reg.student_id)] || null;
        const sInfo = stu ? stuMap[String(stu.id)] : null;
        const stuCat = stu && st.catsById[String(stu.category_id)] ? st.catsById[String(stu.category_id)].name : '';
        const cntLine = sInfo
          ? (isSports ? `Sprt ${sInfo.sportsCnt}/${sInfo.lim.maxSports}` : `Stg ${sInfo.stageCnt}/${sInfo.lim.maxStage} • NS ${sInfo.nonStageCnt}/${sInfo.lim.maxNonStage} • Tot ${sInfo.indTotal}`)
          : '';
        const ts = formatRegTs(reg);

        slotsHtml.push(`
          <div class="araf-slot filled">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:7px;">
              <div style="min-width:0;flex:1;">
                <div style="font-weight:900;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                  <span style="color:#4f46e5;">#${esc(stu ? getAdmNo(stu) : '—')}</span>
                  ${esc(stu ? stu.name : 'Registered Student')}
                </div>
                <div style="font-size:10.5px;opacity:0.82;font-weight:700;margin-top:2px;">
                  ${slotWord} ${i + 1}${stuCat ? ' • ' + esc(stuCat) : ''}${cntLine ? ' • ' + esc(cntLine) : ''}
                </div>
                ${ts !== '—' ? `<div style="font-size:9.8px;color:#64748b;font-weight:700;margin-top:2px;">🕒 ${esc(ts)}</div>` : ''}
              </div>
              <button type="button" class="araf-btn danger mini"
                data-araf-qrm="${esc(reg.id)}" data-araf-qrm-item="${esc(it.name)}"
                data-araf-qrm-stu="${esc(stu ? stu.name : 'Student')}" data-araf-qrm-team="${esc(team.id)}">✕</button>
            </div>
            ${needsTopic ? `
              <div style="display:flex;gap:5px;margin-top:6px;">
                <input type="text" class="araf-inp" value="${esc(reg.item_title || '')}"
                  data-araf-qtopic="${esc(reg.id)}" placeholder="🎵 Song / Topic..."
                  style="flex:1;padding:4.5px 8px !important;font-size:11.5px !important;" />
                <button type="button" class="araf-btn mini" data-araf-qtopic-save="${esc(reg.id)}" data-araf-qtopic-team="${esc(team.id)}">💾</button>
              </div>
            ` : ''}
          </div>
        `);
      } else {
        const typed = qSlotDrafts[slotKey] || '';
        slotsHtml.push(`
          <div class="araf-slot" id="arafQSlot_${esc(slotKey)}">
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="font-size:10px;font-weight:900;color:#64748b;min-width:48px;">${slotWord.toUpperCase()} ${i + 1}</span>
              <input type="text" class="araf-inp" value="${esc(typed)}"
                data-araf-qinp="${esc(it.id)}" data-araf-qkey="${esc(slotKey)}"
                placeholder="Enter Adm No." style="flex:1;min-width:0;padding:5.5px 8px !important;" />
              <button type="button" class="araf-btn primary mini"
                data-araf-qadd="${esc(it.id)}" data-araf-qkey="${esc(slotKey)}">✓ Add</button>
            </div>
            ${needsTopic ? `
              <input type="text" class="araf-inp" data-araf-qnewtopic="${esc(slotKey)}"
                placeholder="🎵 Song / Topic (optional)"
                style="margin-top:5px;width:100%;padding:4.5px 8px !important;font-size:11px !important;" />
            ` : ''}
            <div id="arafQPrev_${esc(slotKey)}" style="margin-top:4px;font-size:11px;min-height:14px;"></div>
          </div>
        `);
      }
    }

    const eligHtml =
      catRule.mode === 'open_all'
        ? `<span class="araf-pill araf-p-teal">🌐 All Categories</span>`
        : (catRule.mode === 'restricted_list'
            ? `<span class="araf-pill araf-p-amber">🎯 Only: ${esc(catRule.allowedNames.join(', '))}</span>`
            : '');

    return `
      <div class="araf-prog-card ${isFull ? 'full' : ''}">
        <div class="araf-prog-head">
          <div>
            <div style="display:flex;flex-wrap:wrap;gap:4px;">
              ${it.item_code ? `<span class="araf-pill araf-p-blue">${esc(it.item_code)}</span>` : ''}
              ${cat ? `<span class="araf-pill araf-p-slate">${esc(cat.name)}</span>` : ''}
              <span class="araf-pill araf-p-purple">${esc(getItemType(it))}</span>
              ${!isSports ? `<span class="araf-pill ${isNonStageItem(it) ? 'araf-p-amber' : 'araf-p-blue'}">${isNonStageItem(it) ? '✍️ NS' : '🎭 Stg'}</span>` : ''}
              ${eligHtml}
            </div>
            <div style="font-family:'Outfit',sans-serif;font-size:14px;font-weight:900;margin-top:4px;">${esc(it.name)}</div>
          </div>
          <span class="araf-pill ${isFull ? 'araf-p-green' : 'araf-p-slate'}" style="flex-shrink:0;">
            ${slotInfo.isMulti ? `${slotInfo.tag} • ${teamRegs.length}/${maxSlots}` : `${teamRegs.length}/${maxSlots} Slot${maxSlots > 1 ? 's' : ''}`}
          </span>
        </div>
        <div class="araf-slots">${slotsHtml.join('')}</div>
      </div>
    `;
  }

  function bindQuickRegEvents(root, team, stuMap) {
    root.querySelector('#arafQTeam')?.addEventListener('change', e => {
      qUi.teamId = e.target.value;
      renderQuickSlotReg(root);
    });
    root.querySelector('#arafQSyncBtn')?.addEventListener('click', () => loadAllAdminData(true));
    root.querySelector('#arafQCat')?.addEventListener('change', e => {
      qUi.catId = e.target.value;
      qUi.progId = '';
      renderQuickSlotReg(root);
    });
    root.querySelector('#arafQStage')?.addEventListener('change', e => { qUi.stage = e.target.value; renderQuickSlotReg(root); });
    root.querySelector('#arafQProg')?.addEventListener('change', e => { qUi.progId = e.target.value; renderQuickSlotReg(root); });
    root.querySelector('#arafQFill')?.addEventListener('change', e => { qUi.fill = e.target.value; renderQuickSlotReg(root); });

    const ps = root.querySelector('#arafQProgSearch');
    if (ps) {
      ps.oninput = e => {
        qUi.progSearch = e.target.value;
        renderQuickSlotReg(root);
        const f = root.querySelector('#arafQProgSearch');
        if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
      };
    }

    const ss = root.querySelector('#arafQStuSearch');
    if (ss) {
      ss.oninput = e => {
        qUi.stuSearch = e.target.value;
        renderQuickSlotReg(root);
        const f = root.querySelector('#arafQStuSearch');
        if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
      };
    }

    root.querySelectorAll('[data-araf-qsf]').forEach(b => {
      b.onclick = () => { qUi.stuFilter = b.dataset.arafQsf; renderQuickSlotReg(root); };
    });

    // Click student on left -> fill active empty slot box on right & save!
    root.querySelectorAll('[data-araf-pick-adm]').forEach(card => {
      card.onclick = () => {
        const adm = card.dataset.arafPickAdm;
        if (!adm) return;
        let inp = qUi.lastFocusedSlotKey
          ? root.querySelector(`[data-araf-qinp][data-araf-qkey="${qUi.lastFocusedSlotKey}"]`)
          : null;
        if (!inp) inp = root.querySelector('[data-araf-qinp]');
        if (!inp) {
          notify('No empty slot box visible in the current filter.', true);
          return;
        }
        const itemId = inp.dataset.arafQinp;
        const slotKey = inp.dataset.arafQkey;
        const parts = slotKey.split('_');
        const nextKey = `${parts[0]}_${parts[1]}_${Number(parts[2] || 0) + 1}`;
        const topicInp = root.querySelector(`[data-araf-qnewtopic="${slotKey}"]`);
        inp.value = adm;
        qSlotDrafts[slotKey] = adm;
        adminSaveRegistration(itemId, slotKey, adm, topicInp ? topicInp.value : '', nextKey);
      };
    });

    root.querySelectorAll('[data-araf-qinp]').forEach(inp => {
      const itemId = inp.dataset.arafQinp;
      const slotKey = inp.dataset.arafQkey;

      inp.onfocus = () => { qUi.lastFocusedSlotKey = slotKey; };
      inp.oninput = e => {
        qSlotDrafts[slotKey] = e.target.value;
        const prev = document.getElementById(`arafQPrev_${slotKey}`);
        const box = document.getElementById(`arafQSlot_${slotKey}`);
        const val = String(e.target.value || '').trim();
        if (!val) {
          if (prev) prev.innerHTML = '';
          if (box) box.classList.remove('err');
          return;
        }
        const check = validateAdminCandidate(val, st.itemsById[String(itemId)], team, stuMap);
        if (check.ok && check.stu) {
          if (box) box.classList.remove('err');
          if (prev) prev.innerHTML = `<span style="color:#15803d;font-weight:800;">✅ ${esc(check.stu.name)}${check.stuCat ? ' (' + esc(check.stuCat.name) + ')' : ''} — Press Enter / ✓ Add</span>`;
        } else {
          if (box) box.classList.add('err');
          if (prev) prev.innerHTML = `<span style="color:#dc2626;font-weight:800;">${esc(check.msg || 'Searching...')}</span>`;
        }
      };

      inp.onkeydown = e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const parts = slotKey.split('_');
          const nextKey = `${parts[0]}_${parts[1]}_${Number(parts[2] || 0) + 1}`;
          const topicInp = root.querySelector(`[data-araf-qnewtopic="${slotKey}"]`);
          adminSaveRegistration(itemId, slotKey, inp.value, topicInp ? topicInp.value : '', nextKey);
        }
      };
    });

    root.querySelectorAll('[data-araf-qadd]').forEach(btn => {
      btn.onmousedown = e => e.preventDefault();
      btn.onclick = () => {
        const itemId = btn.dataset.arafQadd;
        const slotKey = btn.dataset.arafQkey;
        const inp = root.querySelector(`[data-araf-qinp="${itemId}"][data-araf-qkey="${slotKey}"]`);
        const topicInp = root.querySelector(`[data-araf-qnewtopic="${slotKey}"]`);
        const parts = slotKey.split('_');
        const nextKey = `${parts[0]}_${parts[1]}_${Number(parts[2] || 0) + 1}`;
        adminSaveRegistration(itemId, slotKey, inp ? inp.value : '', topicInp ? topicInp.value : '', nextKey);
      };
    });

    root.querySelectorAll('[data-araf-qrm]').forEach(btn => {
      btn.onclick = () => adminRemoveRegistration(
        btn.dataset.arafQrm, btn.dataset.arafQrmItem, btn.dataset.arafQrmStu, btn.dataset.arafQrmTeam
      );
    });

    root.querySelectorAll('[data-araf-qtopic-save]').forEach(btn => {
      btn.onclick = () => {
        const regId = btn.dataset.arafQtopicSave;
        const inp = root.querySelector(`[data-araf-qtopic="${regId}"]`);
        if (inp) adminUpdateTopic(regId, inp.value, btn.dataset.arafQtopicTeam);
      };
    });
  }

  // =========================================================
  // 7. PART 2 — RENDER "7. Arts/Sports Programs & All-Teams Participants"
  // =========================================================
  function getAllTeamsFilteredData() {
    const slotCounters = {};
    const allEntries = st.registrations
      .slice()
      .sort((a, b) => getRegEpoch(a) - getRegEpoch(b))
      .map(r => {
        const item = st.itemsById[String(r.item_id ?? r.program_id)] || null;
        const p = st.partsById[String(r.participant_id ?? r.student_id)] || null;
        const tid = String(r.team_id || (p && p.team_id) || '');
        const team = st.teamsById[tid] || null;
        const cat = item ? st.catsById[String(item.category_id)] : null;
        const stuCat = p ? st.catsById[String(p.category_id)] : null;
        const sk = `${item ? item.id : ''}__${tid}`;
        slotCounters[sk] = (slotCounters[sk] || 0) + 1;
        return {
          reg: r, item, p, team, teamId: tid, cat, stuCat,
          slotNo: slotCounters[sk],
          stuClass: getStudentClass(p),
          tsEpoch: getRegEpoch(r),
          tsLabel: formatRegTs(r)
        };
      })
      .filter(x => x.item);

    const topicEntriesAll = allEntries.filter(x =>
      Boolean(x.item.requires_item_details) || Boolean(String(x.reg.item_title || '').trim())
    );

    const allClasses = Array.from(new Set(st.participants.map(getStudentClass).filter(Boolean))).sort();
    const allTypes = Array.from(new Set(st.items.map(getItemType).filter(Boolean))).sort();

    // Filter programs first (so even 0-entry programs can be seen when fill === 'all' or 'empty')
    const q = aUi.search.trim().toLowerCase();

    const matchesEntry = x => {
      if (aUi.teamId && x.teamId !== aUi.teamId) return false;
      if (aUi.catId && String(x.item.category_id) !== aUi.catId) return false;
      if (aUi.progId && String(x.item.id) !== aUi.progId) return false;
      if (!isSports && aUi.stage && (isNonStageItem(x.item) ? 'Non-Stage' : 'Stage') !== aUi.stage) return false;
      if (aUi.type && getItemType(x.item).toLowerCase() !== aUi.type.toLowerCase()) return false;
      if (aUi.stuClass && x.stuClass !== aUi.stuClass) return false;
      if (q) {
        const hay = [
          x.item.item_code || '', x.item.name,
          x.cat ? x.cat.name : '',
          x.team ? x.team.name + ' ' + (x.team.code || '') : '',
          x.p ? getAdmNo(x.p) + ' ' + x.p.name : '',
          x.stuClass, x.reg.item_title || ''
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    };

    const filteredEntries = allEntries.filter(matchesEntry);
    const filteredTopicEntries = topicEntriesAll.filter(matchesEntry);

    const entriesByItemId = {};
    filteredEntries.forEach(x => {
      const ik = String(x.item.id);
      if (!entriesByItemId[ik]) entriesByItemId[ik] = [];
      entriesByItemId[ik].push(x);
    });

    const filteredPrograms = st.items.filter(it => {
      if (aUi.catId && String(it.category_id) !== aUi.catId) return false;
      if (aUi.progId && String(it.id) !== aUi.progId) return false;
      if (!isSports && aUi.stage && (isNonStageItem(it) ? 'Non-Stage' : 'Stage') !== aUi.stage) return false;
      if (aUi.type && getItemType(it).toLowerCase() !== aUi.type.toLowerCase()) return false;

      const list = entriesByItemId[String(it.id)] || [];
      if (aUi.fill === 'filled' && list.length === 0) return false;
      if (aUi.fill === 'empty' && list.length > 0) return false;
      if ((aUi.teamId || aUi.stuClass) && list.length === 0 && aUi.fill !== 'empty') return false;

      if (q) {
        const c = st.catsById[String(it.category_id)];
        const progMatches = `${it.item_code || ''} ${it.name} ${c ? c.name : ''} ${getItemType(it)}`.toLowerCase().includes(q);
        if (!progMatches && list.length === 0) return false;
      }
      return true;
    });

    return {
      allEntriesCount: allEntries.length,
      topicEntriesAllCount: topicEntriesAll.length,
      allClasses,
      allTypes,
      filteredPrograms,
      filteredEntries,
      filteredTopicEntries,
      entriesByItemId
    };
  }

  function exportAllTeamsPDF(data) {
    const isTopics = aUi.tab === 'topics';
    const rows = isTopics ? data.filteredTopicEntries : data.filteredEntries;
    if (!rows.length) { notify('No entries in current filter to export PDF.', true); return; }

    const brand = getFestBrandInfo();
    const accent = isSports ? '#065f46' : '#312e81';
    const w = window.open('', '_blank');
    if (!w) { notify('Please allow pop-ups to print / save PDF.', true); return; }

    w.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>${esc(brand.name)} — ${isTopics ? 'All-Teams Song / Topic Submissions' : activeWing + ' Programs & All-Teams Participants'}</title>
        <style>
          @page { size: A4 landscape; margin: 10mm; }
          body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; }
          .hdr { text-align: center; border-bottom: 2px solid ${accent}; padding-bottom: 8px; margin-bottom: 12px; }
          .hdr img { height: 48px; max-width: 130px; object-fit: contain; margin: 0 auto 4px; display: block; }
          .hdr h1 { margin: 0; font-size: 16.5px; color: ${accent}; text-transform: uppercase; }
          .hdr p { margin: 3px 0 0; font-size: 10px; color: #475569; }
          table { width: 100%; border-collapse: collapse; font-size: 9.8px; }
          th, td { border: 1px solid #cbd5e1; padding: 4.5px 6px; text-align: left; vertical-align: middle; }
          th { background: #f1f5f9; font-size: 8.8px; text-transform: uppercase; }
          td.num, th.num { text-align: center; }
        </style>
      </head>
      <body>
        <div class="hdr">
          ${brand.logo ? `<img src="${esc(brand.logo)}" alt="Logo" />` : ''}
          <h1>${esc(brand.name)} — ${isTopics ? 'All-Teams Song / Topic Submissions' : activeWing + ' Programs & All-Teams Participants'}</h1>
          <p>Total Entries: ${rows.length} • Printed: ${new Date().toLocaleString('en-IN')}</p>
        </div>
        <table>
          <thead>
            <tr>
              <th class="num">#</th>
              <th>Code</th>
              <th>Program &amp; Category</th>
              <th>Type / Stage</th>
              <th>Team</th>
              <th class="num">Slot</th>
              <th>Adm No &amp; Student Name</th>
              <th>Class</th>
              <th>Song / Topic</th>
              <th>Registered Date &amp; Time</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((x, idx) => `
              <tr>
                <td class="num">${idx + 1}</td>
                <td><strong>${esc(x.item.item_code || '—')}</strong></td>
                <td><strong>${esc(x.item.name)}</strong>${x.cat ? '<br/><span style="color:#475569;font-size:8.5px;">' + esc(x.cat.name) + '</span>' : ''}</td>
                <td>${esc(getItemType(x.item))} / ${esc(x.item.stage_type || 'Stage')}</td>
                <td><strong>${esc(x.team ? x.team.name : '—')}</strong></td>
                <td class="num">${x.slotNo}</td>
                <td><strong>#${esc(x.p ? getAdmNo(x.p) : '—')} ${esc(x.p ? x.p.name : '—')}</strong></td>
                <td>${esc(x.stuClass || '—')}</td>
                <td>${esc(x.reg.item_title || '—')}</td>
                <td style="white-space:nowrap;">${esc(x.tsLabel)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        <script>window.onload=function(){setTimeout(function(){window.print();},320);}<\/script>
      </body>
      </html>
    `);
    w.document.close();
  }

  async function exportAllTeamsExcel(data) {
    const isTopics = aUi.tab === 'topics';
    const rows = isTopics ? data.filteredTopicEntries : data.filteredEntries;
    if (!rows.length) { notify('No entries in current filter to export Excel.', true); return; }
    try {
      const XLSX = await ensureSheetJS();
      const entryRows = rows.map((x, idx) => ({
        'Sl.No': idx + 1,
        'Program Code': x.item.item_code || '',
        'Program Name': x.item.name,
        'Category': x.cat ? x.cat.name : '',
        'Type': getItemType(x.item),
        'Stage / Non-Stage': x.item.stage_type || 'Stage',
        'Team': x.team ? x.team.name : '',
        'Team Code': x.team ? (x.team.code || '') : '',
        'Slot': x.slotNo,
        'Admission No': x.p ? getAdmNo(x.p) : '',
        'Student Name': x.p ? x.p.name : '',
        'Class': x.stuClass || '',
        'Song / Topic': x.reg.item_title || '',
        'Registered Date & Time': x.tsLabel
      }));

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(entryRows), isTopics ? 'Song_Topic_Submissions' : 'All_Teams_Entries');

      if (!isTopics) {
        const progRows = data.filteredPrograms.map((it, i) => {
          const list = data.entriesByItemId[String(it.id)] || [];
          const cat = st.catsById[String(it.category_id)];
          return {
            'Sl.No': i + 1,
            'Code': it.item_code || '',
            'Program': it.name,
            'Category': cat ? cat.name : '',
            'Type': getItemType(it),
            'Stage': it.stage_type || 'Stage',
            'Total Entries': list.length,
            'Participants': list.map(x => `${x.team ? (x.team.code || x.team.name) : ''}: #${x.p ? getAdmNo(x.p) : ''} ${x.p ? x.p.name : ''}`).join(' | ')
          };
        });
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(progRows), 'Program_Wise_Summary');
      }

      XLSX.writeFile(wb, `${activeWing}_${isTopics ? 'Song_Topics' : 'All_Teams_Participants'}_${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify('✅ Excel downloaded!');
    } catch (err) {
      notify('Excel error: ' + err.message, true);
    }
  }

  function copyAllTeamsText(data) {
    const isTopics = aUi.tab === 'topics';
    const rows = isTopics ? data.filteredTopicEntries : data.filteredEntries;
    if (!rows.length) { notify('No entries to copy.', true); return; }
    const brand = getFestBrandInfo();
    const lines = [
      `🌐 ${brand.name.toUpperCase()} — ${isTopics ? 'ALL-TEAMS SONG / TOPIC SUBMISSIONS' : activeWing.toUpperCase() + ' PROGRAMS & ALL-TEAMS PARTICIPANTS'}`,
      `Total Entries: ${rows.length} | Generated: ${new Date().toLocaleString('en-IN')}`,
      '────────────────────────────────────'
    ];
    rows.forEach((x, idx) => {
      const pg = `${x.item.item_code ? '[' + x.item.item_code + '] ' : ''}${x.item.name}${x.cat ? ' (' + x.cat.name + ')' : ''}`;
      const tm = x.team ? x.team.name : '—';
      const stu = x.p ? `#${getAdmNo(x.p)} ${x.p.name}` : '—';
      const tp = x.reg.item_title ? ` | 🎵 ${x.reg.item_title}` : '';
      lines.push(`${idx + 1}. ${pg} | ${tm} | ${stu}${tp} | 🕒 ${x.tsLabel}`);
    });
    navigator.clipboard?.writeText(lines.join('\n'));
    notify(`✅ Copied ${rows.length} entries to clipboard!`);
  }

  function renderAllTeamsHub(root) {
    if (!root) return;
    const data = getAllTeamsFilteredData();
    const isTopics = aUi.tab === 'topics';

    // Dropdown items filtered by selected category & stage
    const progOptions = st.items.filter(it => {
      if (aUi.catId && String(it.category_id) !== aUi.catId) return false;
      if (!isSports && aUi.stage && (isNonStageItem(it) ? 'Non-Stage' : 'Stage') !== aUi.stage) return false;
      return true;
    });

    let bodyHtml = '';
    if (isTopics) {
      const list = data.filteredTopicEntries;
      bodyHtml = list.length === 0
        ? `<div style="text-align:center;padding:38px 16px;border:1.5px dashed #cbd5e1;border-radius:16px;opacity:0.78;font-weight:700;">No Song / Topic submissions found for the selected filter yet.</div>`
        : `
          <div class="araf-tbl-wrap">
            <table class="araf-tbl" id="arafAtTable">
              <thead>
                <tr>
                  <th>Sl</th>
                  <th>Code</th>
                  <th>Program &amp; Category</th>
                  <th>Team</th>
                  <th>Candidate</th>
                  <th>Song / Speech Topic</th>
                  <th>Registered Date &amp; Time</th>
                </tr>
              </thead>
              <tbody>
                ${list.map((x, idx) => {
                  const hasTopic = Boolean(String(x.reg.item_title || '').trim());
                  return `
                    <tr>
                      <td style="font-weight:700;opacity:0.7;">${idx + 1}</td>
                      <td style="font-family:ui-monospace,monospace;font-weight:800;">${esc(x.item.item_code || '—')}</td>
                      <td>
                        <div style="font-weight:900;">${esc(x.item.name)}</div>
                        <div style="font-size:10.5px;opacity:0.72;">${esc(x.cat ? x.cat.name : '')} • ${esc(getItemType(x.item))}</div>
                      </td>
                      <td>
                        <span class="araf-pill araf-p-purple">
                          <span style="width:7px;height:7px;border-radius:999px;background:${esc(x.team?.color || '#7c3aed')};display:inline-block;"></span>
                          ${esc(x.team ? x.team.name : '—')}
                        </span>
                      </td>
                      <td>
                        <strong style="color:#4f46e5;">#${esc(x.p ? getAdmNo(x.p) : '—')}</strong>
                        <strong>${esc(x.p ? x.p.name : '—')}</strong>
                        ${x.stuClass ? `<div style="font-size:10.5px;opacity:0.72;">${esc(x.stuClass)}</div>` : ''}
                      </td>
                      <td>
                        <div style="display:flex;gap:5px;align-items:center;min-width:210px;">
                          <input type="text" class="araf-inp" value="${esc(x.reg.item_title || '')}"
                            data-araf-attopic="${esc(x.reg.id)}" placeholder="⏳ Pending — type topic..."
                            style="flex:1;padding:4.5px 8px !important;font-size:11.5px !important;" />
                          <button type="button" class="araf-btn mini" data-araf-attopic-save="${esc(x.reg.id)}" data-araf-attopic-team="${esc(x.teamId)}">💾</button>
                          <span class="araf-pill ${hasTopic ? 'araf-p-green' : 'araf-p-amber'}">${hasTopic ? '✓' : 'Pending'}</span>
                        </div>
                      </td>
                      <td style="font-size:11px;font-weight:700;white-space:nowrap;">🕒 ${esc(x.tsLabel)}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `;
    } else if (aUi.viewMode === 'cards') {
      bodyHtml = data.filteredPrograms.length === 0
        ? `<div style="text-align:center;padding:38px 16px;border:1.5px dashed #cbd5e1;border-radius:16px;opacity:0.78;font-weight:700;">No ${activeWing} programs match this filter.</div>`
        : `
          <div class="araf-prog-grid">
            ${data.filteredPrograms.map(it => {
              const cat = st.catsById[String(it.category_id)] || null;
              const list = data.entriesByItemId[String(it.id)] || [];
              return `
                <div class="araf-prog-card ${list.length > 0 ? 'full' : ''}">
                  <div class="araf-prog-head">
                    <div>
                      <div style="display:flex;flex-wrap:wrap;gap:4px;">
                        ${it.item_code ? `<span class="araf-pill araf-p-blue">${esc(it.item_code)}</span>` : ''}
                        ${cat ? `<span class="araf-pill araf-p-slate">${esc(cat.name)}</span>` : ''}
                        <span class="araf-pill araf-p-purple">${esc(getItemType(it))}</span>
                        ${!isSports ? `<span class="araf-pill ${isNonStageItem(it) ? 'araf-p-amber' : 'araf-p-blue'}">${isNonStageItem(it) ? '✍️ NS' : '🎭 Stg'}</span>` : ''}
                      </div>
                      <div style="font-family:'Outfit',sans-serif;font-size:14.5px;font-weight:900;margin-top:4px;">${esc(it.name)}</div>
                    </div>
                    <span class="araf-pill ${list.length > 0 ? 'araf-p-green' : 'araf-p-slate'}">${list.length} ${list.length === 1 ? 'Entry' : 'Entries'}</span>
                  </div>
                  <div class="araf-slots">
                    ${list.length === 0
                      ? `<div style="font-size:11.5px;opacity:0.65;font-weight:700;padding:4px 2px;">No team entries registered yet.</div>`
                      : list.map(x => {
                          const ph = x.p ? getStudentPhoto(x.p) : '';
                          return `
                            <div class="araf-slot filled" style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                              <div style="min-width:0;flex:1;">
                                <div style="font-weight:900;font-size:12.5px;">
                                  ${ph ? `<img src="${esc(ph)}" class="araf-av-xs" alt="" />` : ''}
                                  <span style="color:#4f46e5;">#${esc(x.p ? getAdmNo(x.p) : '—')}</span>
                                  ${esc(x.p ? x.p.name : '—')}
                                </div>
                                <div style="font-size:10.5px;font-weight:700;opacity:0.8;margin-top:2px;">
                                  🚩 ${esc(x.team ? x.team.name : '—')}${x.stuClass ? ' • ' + esc(x.stuClass) : ''}${x.reg.item_title ? ' • 🎵 ' + esc(x.reg.item_title) : ''}
                                </div>
                                <div style="font-size:10px;color:#64748b;font-weight:700;margin-top:2px;">🕒 ${esc(x.tsLabel)}</div>
                              </div>
                              <button type="button" class="araf-btn danger mini"
                                data-araf-atrm="${esc(x.reg.id)}" data-araf-atrm-item="${esc(it.name)}"
                                data-araf-atrm-stu="${esc(x.p ? x.p.name : 'Student')}" data-araf-atrm-team="${esc(x.teamId)}">✕</button>
                            </div>
                          `;
                        }).join('')
                    }
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `;
    } else {
      // Master Table View (works seamlessly with smart-share-hub.js Email & WhatsApp PDF/Excel!)
      let sl = 0;
      const tableRowsHtml = [];
      data.filteredPrograms.forEach(it => {
        const cat = st.catsById[String(it.category_id)] || null;
        const list = data.entriesByItemId[String(it.id)] || [];
        if (list.length === 0) {
          if (aUi.fill === 'filled') return;
          sl++;
          tableRowsHtml.push(`
            <tr style="opacity:0.72;">
              <td>${sl}</td>
              <td style="font-family:ui-monospace,monospace;font-weight:800;">${esc(it.item_code || '—')}</td>
              <td>
                <div style="font-weight:900;">${esc(it.name)}</div>
                <div style="font-size:10.5px;opacity:0.74;">${esc(cat ? cat.name : '')}</div>
              </td>
              <td>
                <span class="araf-pill ${isNonStageItem(it) ? 'araf-p-amber' : 'araf-p-blue'}">${esc(it.stage_type || 'Stage')}</span>
                <span class="araf-pill araf-p-slate" style="margin-left:3px;">${esc(getItemType(it))}</span>
              </td>
              <td colspan="5" style="font-style:italic;opacity:0.7;">No team entries registered yet</td>
            </tr>
          `);
        } else {
          list.forEach(x => {
            sl++;
            const ph = x.p ? getStudentPhoto(x.p) : '';
            tableRowsHtml.push(`
              <tr>
                <td style="font-weight:700;opacity:0.7;">${sl}</td>
                <td style="font-family:ui-monospace,monospace;font-weight:800;">${esc(it.item_code || '—')}</td>
                <td>
                  <div style="font-weight:900;">${esc(it.name)}</div>
                  <div style="font-size:10.5px;opacity:0.74;">${esc(cat ? cat.name : '')}</div>
                </td>
                <td>
                  <span class="araf-pill ${isNonStageItem(it) ? 'araf-p-amber' : 'araf-p-blue'}">${esc(it.stage_type || 'Stage')}</span>
                  <span class="araf-pill araf-p-slate" style="margin-left:3px;">${esc(getItemType(it))}</span>
                </td>
                <td>
                  <span class="araf-pill araf-p-purple">
                    <span style="width:7px;height:7px;border-radius:999px;background:${esc(x.team?.color || '#7c3aed')};display:inline-block;"></span>
                    ${esc(x.team ? x.team.name : '—')}
                  </span>
                </td>
                <td>
                  ${ph ? `<img src="${esc(ph)}" class="araf-av-xs" alt="" />` : ''}
                  <strong style="color:#4f46e5;">#${esc(x.p ? getAdmNo(x.p) : '—')}</strong>
                  <strong>${esc(x.p ? x.p.name : '—')}</strong>
                </td>
                <td>${esc(x.stuClass || '—')}</td>
                <td>${esc(x.reg.item_title || '—')}</td>
                <td style="font-size:11px;font-weight:700;white-space:nowrap;">🕒 ${esc(x.tsLabel)}</td>
              </tr>
            `);
          });
        }
      });

      bodyHtml = tableRowsHtml.length === 0
        ? `<div style="text-align:center;padding:38px 16px;border:1.5px dashed #cbd5e1;border-radius:16px;opacity:0.78;font-weight:700;">No ${activeWing} programs match this filter.</div>`
        : `
          <div class="araf-tbl-wrap">
            <table class="araf-tbl" id="arafAtTable">
              <thead>
                <tr>
                  <th>Sl</th>
                  <th>Code</th>
                  <th>Program &amp; Category</th>
                  <th>Stage / Type</th>
                  <th>Team</th>
                  <th>Candidate (Adm No &amp; Name)</th>
                  <th>Class</th>
                  <th>Song / Topic</th>
                  <th>Registered Date &amp; Time</th>
                </tr>
              </thead>
              <tbody>${tableRowsHtml.join('')}</tbody>
            </table>
          </div>
        `;
    }

    root.innerHTML = `
      <div class="araf-topbar">
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <button type="button" class="araf-tab ${!isTopics ? 'active' : ''}" data-araf-attab="registrations">
            🌐 All-Teams Program Registrations (${data.allEntriesCount})
          </button>
          <button type="button" class="araf-tab ${isTopics ? 'active' : ''}" data-araf-attab="topics">
            🎵 All-Teams Song / Topic Submissions (With Date &amp; Time) (${data.topicEntriesAllCount})
          </button>
        </div>
        <div style="font-size:12px;font-weight:700;opacity:0.74;">
          Filter &amp; Export as PDF, Excel, Copy/Paste, Email or WhatsApp
        </div>
      </div>

      <div class="araf-shell">
        <div class="araf-head">
          <div>
            <h2 class="araf-title">
              🌐 ${wingIcon} ${isTopics ? `All-Teams Song / Topic Submissions (${data.filteredTopicEntries.length} Entries)` : `${activeWing} Programs & All-Teams Participants (${data.filteredPrograms.length} Programs • ${data.filteredEntries.length} Entries)`}
            </h2>
            <p class="araf-sub">
              Complete live Admin master view of every ${activeWing} program and all participating teams' candidates with exact timestamps &amp; instant exports.
            </p>
          </div>
          <div class="araf-actions">
            ${!isTopics ? `
              <button type="button" class="araf-btn ${aUi.viewMode === 'table' ? 'primary' : ''}" data-araf-atvm="table">📊 Table</button>
              <button type="button" class="araf-btn ${aUi.viewMode === 'cards' ? 'primary' : ''}" data-araf-atvm="cards">🗂️ Cards</button>
            ` : ''}
            <button type="button" id="arafAtCopyBtn" class="araf-btn copy">📋 Copy</button>
            <button type="button" id="arafAtPdfBtn" class="araf-btn pdf">📄 PDF</button>
            <button type="button" id="arafAtXlsBtn" class="araf-btn excel">📊 Excel</button>
            <button type="button" id="arafAtEmailBtn" class="araf-btn email">📧 Email</button>
            <button type="button" id="arafAtWaBtn" class="araf-btn wa">💬 WhatsApp</button>
            <button type="button" id="arafAtSyncBtn" class="araf-btn">🔄 Sync</button>
          </div>
        </div>

        <div class="araf-filters">
          <input id="arafAtSearch" class="araf-inp" type="text" value="${esc(aUi.search)}"
            placeholder="🔍 Search program code, name, student, Adm No, or topic..." />
          <select id="arafAtTeam" class="araf-sel">
            <option value="">🚩 All Teams (${st.teams.length})</option>
            ${st.teams.map(t => `<option value="${esc(t.id)}" ${aUi.teamId === String(t.id) ? 'selected' : ''}>${esc(t.name)}${t.code ? ' (' + esc(t.code) + ')' : ''}</option>`).join('')}
          </select>
          <select id="arafAtCat" class="araf-sel">
            <option value="">🏷️ All Categories (${st.categories.length})</option>
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${aUi.catId === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          <select id="arafAtProg" class="araf-sel">
            <option value="">📋 All Programs (${progOptions.length})</option>
            ${progOptions.map(it => `<option value="${esc(it.id)}" ${aUi.progId === String(it.id) ? 'selected' : ''}>${it.item_code ? '[' + esc(it.item_code) + '] ' : ''}${esc(it.name)}</option>`).join('')}
          </select>
          ${!isSports ? `
            <select id="arafAtStage" class="araf-sel">
              <option value="">🎭 Stage &amp; Non-Stage</option>
              <option value="Stage" ${aUi.stage === 'Stage' ? 'selected' : ''}>🎭 Stage</option>
              <option value="Non-Stage" ${aUi.stage === 'Non-Stage' ? 'selected' : ''}>✍️ Non-Stage</option>
            </select>
          ` : ''}
          <select id="arafAtType" class="araf-sel">
            <option value="">📌 All Types</option>
            ${data.allTypes.map(tp => `<option value="${esc(tp)}" ${aUi.type === tp ? 'selected' : ''}>${esc(tp)}</option>`).join('')}
          </select>
          <select id="arafAtClass" class="araf-sel">
            <option value="">🏫 All Classes (${data.allClasses.length})</option>
            ${data.allClasses.map(cl => `<option value="${esc(cl)}" ${aUi.stuClass === cl ? 'selected' : ''}>${esc(cl)}</option>`).join('')}
          </select>
          ${!isTopics ? `
            <select id="arafAtFill" class="araf-sel">
              <option value="all" ${aUi.fill === 'all' ? 'selected' : ''}>All Programs (${st.items.length})</option>
              <option value="filled" ${aUi.fill === 'filled' ? 'selected' : ''}>✅ Filled Only</option>
              <option value="empty" ${aUi.fill === 'empty' ? 'selected' : ''}>⭕ Empty Only</option>
            </select>
          ` : ''}
        </div>

        ${bodyHtml}
      </div>
    `;

    bindAllTeamsEvents(root, data);
  }

  function bindAllTeamsEvents(root, data) {
    root.querySelectorAll('[data-araf-attab]').forEach(b => {
      b.onclick = () => { aUi.tab = b.dataset.arafAttab; renderAllTeamsHub(root); };
    });
    root.querySelectorAll('[data-araf-atvm]').forEach(b => {
      b.onclick = () => { aUi.viewMode = b.dataset.arafAtvm; renderAllTeamsHub(root); };
    });

    root.querySelector('#arafAtCopyBtn')?.addEventListener('click', () => copyAllTeamsText(data));
    root.querySelector('#arafAtPdfBtn')?.addEventListener('click', () => exportAllTeamsPDF(data));
    root.querySelector('#arafAtXlsBtn')?.addEventListener('click', () => exportAllTeamsExcel(data));
    root.querySelector('#arafAtSyncBtn')?.addEventListener('click', () => loadAllAdminData(true));
    // Note: #arafAtEmailBtn & #arafAtWaBtn are auto-handled by smart-share-hub.js (Copy/Paste + PDF File + Excel File)!

    const sr = root.querySelector('#arafAtSearch');
    if (sr) {
      sr.oninput = e => {
        aUi.search = e.target.value;
        renderAllTeamsHub(root);
        const f = root.querySelector('#arafAtSearch');
        if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
      };
    }
    root.querySelector('#arafAtTeam')?.addEventListener('change', e => { aUi.teamId = e.target.value; renderAllTeamsHub(root); });
    root.querySelector('#arafAtCat')?.addEventListener('change', e => { aUi.catId = e.target.value; aUi.progId = ''; renderAllTeamsHub(root); });
    root.querySelector('#arafAtProg')?.addEventListener('change', e => { aUi.progId = e.target.value; renderAllTeamsHub(root); });
    root.querySelector('#arafAtStage')?.addEventListener('change', e => { aUi.stage = e.target.value; renderAllTeamsHub(root); });
    root.querySelector('#arafAtType')?.addEventListener('change', e => { aUi.type = e.target.value; renderAllTeamsHub(root); });
    root.querySelector('#arafAtClass')?.addEventListener('change', e => { aUi.stuClass = e.target.value; renderAllTeamsHub(root); });
    root.querySelector('#arafAtFill')?.addEventListener('change', e => { aUi.fill = e.target.value; renderAllTeamsHub(root); });

    root.querySelectorAll('[data-araf-atrm]').forEach(btn => {
      btn.onclick = () => adminRemoveRegistration(
        btn.dataset.arafAtrm, btn.dataset.arafAtrmItem, btn.dataset.arafAtrmStu, btn.dataset.arafAtrmTeam
      );
    });

    root.querySelectorAll('[data-araf-attopic-save]').forEach(btn => {
      btn.onclick = () => {
        const regId = btn.dataset.arafAttopicSave;
        const inp = root.querySelector(`[data-araf-attopic="${regId}"]`);
        if (inp) adminUpdateTopic(regId, inp.value, btn.dataset.arafAttopicTeam);
      };
    });
  }

  // =========================================================
  // 8. MOUNTING & COORDINATION WITH admin-menu-organizer.js
  // =========================================================
  function mountAndRenderBoth(opts = {}) {
    if (isRendering) return;
    isRendering = true;
    try {
      injectStyles();

      // 1) Mount inside 6. Registration & Codes -> replaces ONLY broken Admin Quick Slot Registration
      const regSec = findRegistrationsSection();
      if (regSec) {
        const legacyQuick = findBrokenQuickRegLegacyRoot(regSec);
        if (legacyQuick) {
          legacyQuick.setAttribute('data-araf-legacy-hidden', '1');
        }
        let qRoot = document.getElementById('arafQuickRegRoot');
        if (!qRoot) {
          qRoot = document.createElement('div');
          qRoot.id = 'arafQuickRegRoot';
          qRoot.className = 'araf-wrap';
          if (legacyQuick && legacyQuick.parentElement) {
            legacyQuick.insertAdjacentElement('afterend', qRoot);
          } else {
            regSec.appendChild(qRoot);
          }
        }
        if (st.loaded) renderQuickSlotReg(qRoot, opts);
      }

      // 2) Mount inside 7. Arts/Sports Programs & All-Teams Participants (#section-all-teams-programs)
      const atSec = document.getElementById('section-all-teams-programs');
      if (atSec) {
        Array.from(atSec.children).forEach(ch => {
          if (ch.id === 'arafAllTeamsRoot') return;
          if (ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE') return;
          ch.setAttribute('data-araf-legacy-hidden', '1');
        });
        let aRoot = document.getElementById('arafAllTeamsRoot');
        if (!aRoot) {
          aRoot = document.createElement('div');
          aRoot.id = 'arafAllTeamsRoot';
          aRoot.className = 'araf-wrap';
          atSec.appendChild(aRoot);
        }
        if (st.loaded) renderAllTeamsHub(aRoot);
      }
    } finally {
      isRendering = false;
    }
  }

  function boot() {
    injectStyles();
    loadAllAdminData(false);
    setTimeout(() => loadAllAdminData(false), 900);
    setTimeout(() => mountAndRenderBoth(), 1800);

    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (!btn) return;
      if (btn.id === 'amAllTeamsNavBtn' || /Registration\s*&?\s*Codes/i.test((btn.textContent || '').trim())) {
        setTimeout(() => {
          if (!st.loaded || st.items.length === 0) loadAllAdminData(true);
          else mountAndRenderBoth();
        }, 120);
      }
    }, true);

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      if (isRendering) return;
      clearTimeout(obsTimer);
      obsTimer = setTimeout(() => {
        const regSec = findRegistrationsSection();
        const atSec = document.getElementById('section-all-teams-programs');
        const needQuick = regSec && (!document.getElementById('arafQuickRegRoot') || findBrokenQuickRegLegacyRoot(regSec)?.getAttribute('data-araf-legacy-hidden') !== '1');
        const needAt = atSec && (!document.getElementById('arafAllTeamsRoot') || Array.from(atSec.children).some(c => c.id !== 'arafAllTeamsRoot' && c.tagName !== 'SCRIPT' && c.tagName !== 'STYLE' && c.getAttribute('data-araf-legacy-hidden') !== '1'));
        if (needQuick || needAt) mountAndRenderBoth();
      }, 220);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) setTimeout(() => loadAllAdminData(true), 450);
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();