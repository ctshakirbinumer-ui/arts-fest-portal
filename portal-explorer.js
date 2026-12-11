// portal-explorer.js - Live Auto-Synced Team Participants (Red Alerts + Clickable Profile + PDF/Excel/Email/WhatsApp),
// Admin Multi-Filter Student Profile & Points Explorer, Cross-Team Program Registrations Viewer,
// and Cross-Team Pre-Reg Song/Topic Board with Submission Date & Time (Both Admin & Team Portal)
(function () {
  const path = window.location.pathname.toLowerCase();
  const isAdmin = path.includes('admin');
  const isTeamPortal = path.includes('team-portal');
  if (!isAdmin && !isTeamPortal) return;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const wingIcon = isSports ? '⚽' : '🎨';

  const st = {
    fest: null,
    teams: [],
    categories: [],
    allItems: [],
    wingItems: [],
    participants: [],
    allRegistrations: [],
    wingRegistrations: [],
    allResults: [],
    wingResults: [],
    schedules: [],
    adjustments: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    partsById: {},
    activeTeam: null,
    loading: false
  };

  const ui = {
    // Team Portal: Program Registration Sub-mode ('own' | 'all')
    teamProgMode: 'own',
    // Participants Directory Filters (shared shape for Admin & Team)
    pSearch: '',
    pTeam: '',
    pCat: '',
    pClass: '',
    pCompliance: 'all', // all | incomplete | complete | over
    pPoints: 'all',     // all | has_pts | zero_pts
    pItemId: '',
    pSort: 'adm',       // adm | name | pts | count | red_first
    // All-Teams Program Registrations Explorer Filters
    rSearch: '',
    rTeam: '',
    rCat: '',
    rItemId: '',
    rStageType: '',
    rItemType: '',
    rClass: '',
    rFillStatus: 'all', // all | has_entries | empty
    // All-Teams Song/Topic Pre-Reg Board Filters
    iSearch: '',
    iTeam: '',
    iCat: '',
    iItemId: '',
    iStatus: 'all',     // all | submitted | pending | duplicate
    iShowAllProgs: false,
    // Admin 6. Registrations Explorer Tab ('programs' | 'prereg')
    adminRegTab: 'programs'
  };

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else alert(msg);
  }

  function fmtNum(n) {
    const num = Number(n) || 0;
    return Number.isInteger(num) ? String(num) : num.toFixed(1);
  }

  function fmtDateTime(iso) {
    if (!iso) return '—';
    try {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return '—';
      return d.toLocaleString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: true
      });
    } catch (_) {
      return '—';
    }
  }

  function getAdmNo(p) {
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
  }

  function getStuClass(p) {
    return String((p && (p.class_name || p.class || p.student_class || p.division)) || '').trim();
  }

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || 'Individual'
    ).trim() || 'Individual';
  }

  function getItemSlots(item) {
    if (!item) return 1;
    const n = Number(item.max_per_team ?? item.max_entries ?? item.max_participants ?? 1);
    return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
  }

  function isItemPublished(item) {
    return Boolean(item && String(item.result_status || '').toLowerCase() === 'published');
  }

  function isStrictIndividual(item) {
    if (!item) return false;
    if (item.is_group === true) return false;
    const t = getItemType(item);
    if (/group|team|general|kulliy|kuliy|ഗ്രൂപ്പ്|ടീം|ജനറൽ|ജനറല്|കുല്ലിയ/i.test(t)) return false;
    const cat = st.catsById[String(item.category_id)];
    const txt = `${cat ? cat.name : ''} ${cat ? cat.code : ''}`;
    return !/\bgeneral\b|kulliy|kuliy|\bgroup\b|\bteam\b|ജനറൽ|ജനറല്|കുല്ലിയ/i.test(txt);
  }

  function getCatLimits(cat) {
    return {
      minStage: Math.max(0, Number(cat?.min_stage) || 0),
      maxStage: Math.max(0, Number(cat?.max_stage ?? 3)),
      minNonStage: Math.max(0, Number(cat?.min_non_stage) || 0),
      maxNonStage: Math.max(0, Number(cat?.max_non_stage ?? 2)),
      minSports: Math.max(0, Number(cat?.min_sports) || 0),
      maxSports: Math.max(0, Number(cat?.max_sports ?? 3)),
      maxTotal: Math.max(0, Number(cat?.max_total) || 0)
    };
  }

  function getEffectiveResultStatus(item) {
    if (!item) return 'entering';
    const raw = String(item.result_status || 'not_entered').toLowerCase();
    if (raw === 'published' || raw === 'checked' || raw === 'entering') return raw;
    return 'entering';
  }

  async function ensureSheetJS() {
    if (window.XLSX) return window.XLSX;
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
      s.onload = resolve;
      s.onerror = () => reject(new Error('Could not load Excel library. Check internet connection.'));
      document.head.appendChild(s);
    });
    return window.XLSX;
  }

  // =========================================================
  // 1. FETCH INTERCEPTOR (Stamp item_updated_at & Auto-Sync)
  // =========================================================
  const prevFetch = window.fetch.bind(window);

  async function restGet(endpoint) {
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    if (!baseUrl || !apiKey) return [];
    try {
      const res = await prevFetch(`${baseUrl}/rest/v1/${endpoint}`, {
        headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey }
      });
      return res.ok ? res.json() : [];
    } catch (_) {
      return [];
    }
  }

  window.fetch = async function (input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    // Auto-stamp item_updated_at whenever Song/Speech/Topic item details are saved
    if ((method === 'PATCH' || method === 'POST') && /\/rest\/v1\/registrations(\?|$)/.test(rawUrl) &&
        init && typeof init.body === 'string') {
      try {
        const body = JSON.parse(init.body);
        const nowIso = new Date().toISOString();
        const stamp = obj => {
          if (obj && typeof obj === 'object' && ('item_title' in obj || 'item_details' in obj)) {
            if (String(obj.item_title || '').trim() || String(obj.item_details || '').trim()) {
              obj.item_updated_at = nowIso;
            }
          }
        };
        if (Array.isArray(body)) body.forEach(stamp);
        else stamp(body);
        init = Object.assign({}, init, { body: JSON.stringify(body) });
      } catch (_) {}
    }

    const res = await prevFetch(input, init);

    if (res.ok && ['POST', 'PATCH', 'DELETE'].includes(method) &&
        /\/rest\/v1\/(participants|registrations|items|results|teams|categories|point_adjustments)/.test(rawUrl)) {
      clearTimeout(window.__peSyncTimer);
      window.__peSyncTimer = setTimeout(() => loadAllData(true), 420);
    }

    return res;
  };

  // =========================================================
  // 2. STYLES
  // =========================================================
  function injectStyles() {
    if (document.getElementById('peExplorerStyles')) return;
    const style = document.createElement('style');
    style.id = 'peExplorerStyles';
    style.textContent = `
      .pe-card {
        margin-top: 18px;
        padding: 20px;
        border-radius: 20px;
        border: 1px solid #e2e8f0;
        background: rgba(255, 255, 255, 0.97);
        box-shadow: 0 12px 30px -14px rgba(15, 23, 42, 0.08);
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      body.fest-dark .pe-card {
        background: rgba(15, 23, 42, 0.94);
        border-color: #334155;
        color: #f8fafc;
      }
      .pe-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 14px;
      }
      .pe-title {
        margin: 0;
        font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
        font-size: 18.5px;
        font-weight: 900;
      }
      .pe-sub { margin: 2px 0 0; font-size: 12px; opacity: 0.75; font-weight: 500; }

      .pe-inp, .pe-sel, .pe-txt {
        border: 1.5px solid #cbd5e1 !important;
        border-radius: 10px !important;
        padding: 8px 11px !important;
        font-size: 12.5px !important;
        background: #ffffff !important;
        color: #0f172a !important;
        outline: none;
        box-sizing: border-box;
        font-family: inherit;
      }
      body.fest-dark .pe-inp, body.fest-dark .pe-sel, body.fest-dark .pe-txt {
        background: #0f172a !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
      }

      /* Export & Action Buttons (Protected against Tailwind button reset) */
      .pe-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;
      }
      html body button.pe-btn[type="button"],
      html body button.pe-btn[type="submit"] {
        border: 1px solid #cbd5e1 !important;
        background-color: #ffffff !important;
        color: #0f172a !important;
        -webkit-text-fill-color: #0f172a !important;
        padding: 7px 12px;
        border-radius: 10px;
        font-size: 11.5px;
        font-weight: 800;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        white-space: nowrap;
        transition: all 0.14s ease;
      }
      body.fest-dark button.pe-btn[type="button"],
      body.fest-dark button.pe-btn[type="submit"] {
        background-color: #1e293b !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
        -webkit-text-fill-color: #f8fafc !important;
      }
      html body button.pe-btn.primary[type="button"],
      html body button.pe-btn.primary[type="submit"] {
        border: none !important;
        background-color: #4f46e5 !important;
        background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body[data-fest-wing="Sports"] button.pe-btn.primary[type="button"],
      html body[data-fest-wing="Sports"] button.pe-btn.primary[type="submit"] {
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #0d9488) !important;
      }
      html body button.pe-btn.pdf[type="button"] {
        border: none !important;
        background-color: #e11d48 !important;
        background-image: linear-gradient(135deg, #e11d48, #be123c) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body button.pe-btn.excel[type="button"] {
        border: none !important;
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #047857) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body button.pe-btn.email[type="button"] {
        border: none !important;
        background-color: #0284c7 !important;
        background-image: linear-gradient(135deg, #0284c7, #0369a1) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body button.pe-btn.wa[type="button"] {
        border: none !important;
        background-color: #16a34a !important;
        background-image: linear-gradient(135deg, #22c55e, #15803d) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body button.pe-btn.danger[type="button"] {
        border: 1px solid #fecdd3 !important;
        background-color: #fff1f2 !important;
        color: #be123c !important;
        -webkit-text-fill-color: #be123c !important;
        padding: 4px 8px;
        font-size: 11px;
      }
      html body button.pe-btn:disabled { opacity: 0.45; cursor: not-allowed; }

      /* Mode Switcher Bar inside Team Portal Program Registration */
      .pe-mode-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 12px 15px;
        border-radius: 16px;
        background: #ffffff;
        border: 1px solid #e2e8f0;
        margin-bottom: 14px;
        box-shadow: 0 6px 18px -12px rgba(15, 23, 42, 0.1);
      }
      body.fest-dark .pe-mode-bar {
        background: #0f172a;
        border-color: #334155;
      }

      /* Filter Grid */
      .pe-filters {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(155px, 1fr));
        gap: 8px;
        padding: 12px 14px;
        border-radius: 14px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        margin-bottom: 14px;
      }
      body.fest-dark .pe-filters {
        background: rgba(30, 41, 59, 0.55);
        border-color: #334155;
      }

      /* Add Participant Form inside Team Portal */
      .pe-add-form {
        display: grid;
        grid-template-columns: 140px 1.5fr 1fr 120px auto;
        gap: 8px;
        padding: 13px 14px;
        border-radius: 14px;
        background: #ecfdf5;
        border: 1.5px solid #a7f3d0;
        margin-bottom: 14px;
        align-items: center;
      }
      @media (max-width: 820px) {
        .pe-add-form { grid-template-columns: 1fr 1fr; }
      }
      body.fest-dark .pe-add-form {
        background: rgba(6, 78, 59, 0.25);
        border-color: rgba(16, 185, 129, 0.4);
      }

      /* Table & RED Highlight for Below-Minimum Students */
      .pe-table-wrap {
        width: 100%;
        overflow-x: auto;
        border: 1px solid #e2e8f0;
        border-radius: 14px;
      }
      body.fest-dark .pe-table-wrap { border-color: #334155; }
      .pe-table {
        width: 100%;
        border-collapse: separate;
        border-spacing: 0;
        font-size: 12.5px;
      }
      .pe-table th {
        background: #f1f5f9 !important;
        padding: 10px 11px !important;
        text-align: left;
        font-size: 11px;
        font-weight: 800;
        text-transform: uppercase;
        border-bottom: 1.5px solid #e2e8f0 !important;
        white-space: nowrap;
      }
      .pe-table th.num, .pe-table td.num { text-align: center; }
      .pe-table td {
        padding: 9px 11px !important;
        border-bottom: 1px solid #f1f5f9 !important;
        vertical-align: middle;
      }
      body.fest-dark .pe-table th { background: #1e293b !important; border-color: #334155 !important; }
      body.fest-dark .pe-table td { border-color: rgba(51, 65, 85, 0.5) !important; }

      .pe-row-red {
        background-color: #fef2f2 !important;
      }
      .pe-row-red td:first-child {
        border-left: 4px solid #dc2626 !important;
      }
      .pe-row-red td {
        color: #991b1b;
      }
      body.fest-dark .pe-row-red {
        background-color: rgba(153, 27, 27, 0.28) !important;
      }
      body.fest-dark .pe-row-red td { color: #fecaca; }

      /* Clickable Student Name Button */
      html body button.pe-name-link[type="button"] {
        border: none !important;
        background: transparent !important;
        padding: 0 !important;
        margin: 0;
        font-size: 13px;
        font-weight: 900;
        color: #1d4ed8 !important;
        -webkit-text-fill-color: #1d4ed8 !important;
        text-align: left;
        cursor: pointer;
        text-decoration: underline;
        text-decoration-color: rgba(29, 78, 216, 0.32);
        text-underline-offset: 2px;
      }
      html body button.pe-name-link[type="button"]:hover {
        text-decoration-color: #1d4ed8;
      }
      .pe-row-red button.pe-name-link[type="button"] {
        color: #b91c1c !important;
        -webkit-text-fill-color: #b91c1c !important;
      }
      body.fest-dark button.pe-name-link[type="button"] {
        color: #93c5fd !important;
        -webkit-text-fill-color: #93c5fd !important;
      }
      body.fest-dark .pe-row-red button.pe-name-link[type="button"] {
        color: #fca5a5 !important;
        -webkit-text-fill-color: #fca5a5 !important;
      }

      /* Program Cards in All-Teams Entries Board */
      .pe-prog-card {
        border: 1.5px solid #e2e8f0;
        border-radius: 16px;
        padding: 15px;
        margin-bottom: 12px;
        background: #ffffff;
      }
      body.fest-dark .pe-prog-card { background: #0f172a; border-color: #334155; }
      .pe-team-chips-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
        gap: 8px;
        margin-top: 10px;
      }
      .pe-team-box {
        padding: 9px 11px;
        border-radius: 12px;
        border: 1px solid #e2e8f0;
        background: #f8fafc;
      }
      .pe-team-box.mine {
        border-color: #6366f1;
        background: #eef2ff;
      }
      body[data-fest-wing="Sports"] .pe-team-box.mine {
        border-color: #10b981;
        background: #ecfdf5;
      }
      body.fest-dark .pe-team-box { background: rgba(30, 41, 59, 0.6); border-color: #334155; }
      body.fest-dark .pe-team-box.mine { background: rgba(79, 70, 229, 0.22); border-color: #818cf8; }

      .pe-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 10.5px;
        font-weight: 800;
        white-space: nowrap;
      }
      .pe-b-red { background: #fee2e2; color: #b91c1c; border: 1px solid #fca5a5; }
      .pe-b-green { background: #dcfce7; color: #166534; }
      .pe-b-blue { background: #dbeafe; color: #1d4ed8; }
      .pe-b-amber { background: #fef3c7; color: #92400e; }
      .pe-b-purple { background: #f3e8ff; color: #6b21a8; }
      .pe-b-dark { background: #0f172a; color: #ffffff; }
      .pe-b-slate { background: #f1f5f9; color: #475569; }
      body.fest-dark .pe-b-slate { background: #1e293b; color: #cbd5e1; }
      body.fest-dark .pe-b-dark { background: #4f46e5; }

      /* Modal (Student Profile & Email Share) */
      .pe-modal-bg {
        position: fixed;
        inset: 0;
        z-index: 10140;
        background: rgba(2, 6, 23, 0.78);
        backdrop-filter: blur(6px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      }
      .pe-modal-box {
        background: #ffffff;
        color: #0f172a;
        width: 100%;
        max-width: 760px;
        max-height: 90vh;
        overflow-y: auto;
        border-radius: 22px;
        padding: 22px;
        box-shadow: 0 28px 68px rgba(0, 0, 0, 0.5);
      }
      body.fest-dark .pe-modal-box {
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
      }
    `;
    document.head.appendChild(style);
  }

  // =========================================================
  // 3. DATA LOADER & STATS ENGINE
  // =========================================================
  function isTeamLoginVisible() {
    const pwd = document.querySelector('input[type="password"]');
    return Boolean(pwd && pwd.offsetParent !== null);
  }

  function detectActiveTeam() {
    if (!isTeamPortal) return null;
    const saved = sessionStorage.getItem('rac_active_team_id');
    if (saved && st.teamsById[saved]) return st.teamsById[saved];
    const globals = [window.currentTeam, window.loggedTeam, window.activeTeam, window.team];
    for (const g of globals) {
      if (g && g.id && st.teamsById[String(g.id)]) return st.teamsById[String(g.id)];
    }
    return st.activeTeam;
  }

  async function loadAllData(silent = false) {
    if (st.loading) return;
    st.loading = true;
    try {
      const [festArr, teams, cats, allItems, parts, allRegs, allRes, scheds, adjs] = await Promise.all([
        restGet('fest_settings?select=*&limit=1'),
        restGet('teams?select=*&order=name.asc'),
        restGet('categories?select=*&order=name.asc'),
        restGet('items?select=*&wing=in.(Arts,Sports)&_all_wings=1&order=name.asc'),
        restGet('participants?select=*&order=chest_no.asc'),
        restGet('registrations?select=*&wing=in.(Arts,Sports)&_all_wings=1'),
        restGet('results?select=*&wing=in.(Arts,Sports)&_all_wings=1'),
        restGet(`stage_schedules?select=*&wing=eq.${activeWing}`),
        restGet(`point_adjustments?select=*&wing=eq.${activeWing}`)
      ]);

      st.fest = (Array.isArray(festArr) && festArr[0]) || null;
      st.teams = Array.isArray(teams) ? teams : [];
      st.categories = Array.isArray(cats) ? cats : [];
      st.allItems = Array.isArray(allItems) ? allItems : [];
      st.wingItems = st.allItems.filter(it => (it.wing || 'Arts') === activeWing);
      st.participants = Array.isArray(parts) ? parts : [];
      st.allRegistrations = Array.isArray(allRegs) ? allRegs : [];
      st.wingRegistrations = st.allRegistrations.filter(r => {
        const it = st.allItems.find(x => String(x.id) === String(r.item_id));
        return (r.wing || (it && it.wing) || 'Arts') === activeWing;
      });
      st.schedules = Array.isArray(scheds) ? scheds : [];
      st.adjustments = Array.isArray(adjs) ? adjs : [];

      st.teamsById = {};
      st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });
      st.catsById = {};
      st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
      st.itemsById = {};
      st.allItems.forEach(it => { st.itemsById[String(it.id)] = it; });
      st.partsById = {};
      st.participants.forEach(p => { st.partsById[String(p.id)] = p; });

      // Strictly filter Results to Published (P) ONLY on Team Portal! Admin sees all (P/CP/Draft).
      const rawRes = Array.isArray(allRes) ? allRes : [];
      st.allResults = isTeamPortal
        ? rawRes.filter(r => isItemPublished(st.itemsById[String(r.item_id)]))
        : rawRes;
      st.wingResults = st.allResults.filter(r => {
        const it = st.itemsById[String(r.item_id)];
        return (r.wing || (it && it.wing) || 'Arts') === activeWing;
      });

      if (isTeamPortal) {
        st.activeTeam = detectActiveTeam();
        renderAllTeamMounts();
      }
      if (isAdmin) {
        renderAdminParticipantsExplorer();
        renderAdminRegistrationsExplorer();
      }
    } catch (_) {
    } finally {
      st.loading = false;
    }
  }

  function buildStudentProfilesMap() {
    const map = {};
    st.participants.forEach(p => {
      map[String(p.id)] = {
        p,
        adm: getAdmNo(p),
        stuClass: getStuClass(p),
        team: st.teamsById[String(p.team_id)] || null,
        cat: st.catsById[String(p.category_id)] || null,
        artsStage: 0,
        artsNonStage: 0,
        artsTotal: 0,
        sports: 0,
        allTotal: 0,
        wingRegs: [],
        allRegs: [],
        wingResults: [],
        allResults: [],
        pPts: 0,
        cpPts: 0,
        draftPts: 0,
        bonusPts: 0,
        totalPts: 0
      };
    });

    st.allRegistrations.forEach(r => {
      const pid = String(r.participant_id || '');
      const s = map[pid];
      if (!s) return;
      const item = st.itemsById[String(r.item_id)];
      if (!item) return;
      const wing = r.wing || item.wing || 'Arts';
      const entry = { reg: r, item, wing };
      s.allRegs.push(entry);
      if (wing === activeWing) s.wingRegs.push(entry);

      if (wing === 'Sports') s.sports++;
      else {
        if (item.stage_type === 'Non-Stage') s.artsNonStage++;
        else s.artsStage++;
        s.artsTotal++;
      }
      s.allTotal++;
    });

    st.allResults.forEach(r => {
      const pid = String(r.participant_id || '');
      const s = map[pid];
      if (!s) return;
      const item = st.itemsById[String(r.item_id)];
      if (!item) return;
      const wing = r.wing || item.wing || 'Arts';
      const status = getEffectiveResultStatus(item);
      const pts = Number(r.points) || 0;
      const isInd = isStrictIndividual(item);
      const entry = { res: r, item, wing, status, pts, isInd };
      s.allResults.push(entry);

      if (wing === activeWing) {
        s.wingResults.push(entry);
        if (status === 'published') s.pPts += pts;
        else if (status === 'checked') s.cpPts += pts;
        else s.draftPts += pts;
      }
    });

    st.adjustments.forEach(a => {
      if (a.target_type !== 'participant') return;
      const s = map[String(a.participant_id || '')];
      if (s) s.bonusPts += Number(a.points) || 0;
    });

    Object.values(map).forEach(s => {
      const lim = getCatLimits(s.cat);
      const shortReasons = [];
      const overReasons = [];

      if (isSports) {
        if (lim.minSports > 0 && s.sports < lim.minSports) shortReasons.push(`Sports ${s.sports}/${lim.minSports}`);
        else if (lim.minSports === 0 && s.sports === 0) shortReasons.push('Not Registered (0)');
        if (lim.maxSports > 0 && s.sports > lim.maxSports) overReasons.push(`Sports > ${lim.maxSports}`);
      } else {
        const hasMin = lim.minStage > 0 || lim.minNonStage > 0;
        if (lim.minStage > 0 && s.artsStage < lim.minStage) shortReasons.push(`Stage ${s.artsStage}/${lim.minStage}`);
        if (lim.minNonStage > 0 && s.artsNonStage < lim.minNonStage) shortReasons.push(`Non-Stage ${s.artsNonStage}/${lim.minNonStage}`);
        if (!hasMin && s.artsTotal === 0) shortReasons.push('Not Registered (0)');

        if (lim.maxStage > 0 && s.artsStage > lim.maxStage) overReasons.push(`Stage > ${lim.maxStage}`);
        if (lim.maxNonStage > 0 && s.artsNonStage > lim.maxNonStage) overReasons.push(`Non-Stage > ${lim.maxNonStage}`);
        if (lim.maxTotal > 0 && s.artsTotal > lim.maxTotal) overReasons.push(`Arts Total > ${lim.maxTotal}`);
      }

      s.limits = lim;
      s.shortReasons = shortReasons;
      s.overReasons = overReasons;
      s.isIncomplete = shortReasons.length > 0;
      s.isOver = overReasons.length > 0;
      s.compliance = s.isOver ? 'over' : (s.isIncomplete ? 'incomplete' : 'complete');
      s.totalPts = isTeamPortal ? (s.pPts + s.bonusPts) : (s.pPts + s.cpPts + s.draftPts + s.bonusPts);
    });

    return map;
  }

  // =========================================================
  // 4. UNIVERSAL EXPORTERS: PDF, EXCEL (.xlsx), EMAIL, WHATSAPP
  // =========================================================
  function getFestBrandInfo() {
    const f = st.fest || {};
    return {
      name: isSports ? (f.sports_name || f.name || 'Sports Meet') : (f.name || 'Arts Fest'),
      sub: [
        isSports ? (f.sports_venue || f.venue) : f.venue,
        isSports ? (f.sports_year || f.year) : f.year
      ].filter(Boolean).join(' • '),
      logo: isSports ? (f.sports_logo || '') : (f.arts_logo || ''),
      accent: isSports ? '#065f46' : '#1e1b4b'
    };
  }

  function exportGenericPDF(docTitle, subtitle, headers, rows, landscape = false) {
    if (!rows.length) { notify('No data in current filter to export as PDF.', true); return; }
    const brand = getFestBrandInfo();
    const w = window.open('', '_blank');
    if (!w) { notify('Please allow pop-ups in your browser to print/save PDF.', true); return; }

    w.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>${esc(docTitle)}</title>
        <style>
          @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 11mm; }
          * { box-sizing: border-box; }
          body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; }
          .hdr { text-align: center; border-bottom: 3px solid ${brand.accent}; padding-bottom: 9px; margin-bottom: 13px; }
          .hdr img { height: 54px; max-width: 150px; object-fit: contain; display: block; margin: 0 auto 5px; }
          .hdr h1 { margin: 0; font-size: 20px; color: ${brand.accent}; text-transform: uppercase; }
          .hdr p { margin: 3px 0 0; font-size: 11.5px; color: #475569; font-weight: 600; }
          .tag { display: inline-block; margin-top: 6px; padding: 4px 12px; border-radius: 999px; background: ${brand.accent}; color: #fff; font-size: 11px; font-weight: 800; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; }
          th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
          th { background: #f1f5f9; font-size: 10px; font-weight: 800; text-transform: uppercase; }
          tr.red-row { background: #fef2f2; color: #991b1b; }
          .foot { margin-top: 14px; display: flex; justify-content: space-between; font-size: 10px; color: #64748b; }
        </style>
      </head>
      <body>
        <div class="hdr">
          ${brand.logo ? `<img src="${brand.logo}" alt="Logo" />` : ''}
          <h1>${esc(brand.name)}</h1>
          ${brand.sub ? `<p>${esc(brand.sub)}</p>` : ''}
          <div class="tag">${esc(docTitle)} ${subtitle ? ' • ' + esc(subtitle) : ''}</div>
        </div>
        <table>
          <thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
          <tbody>
            ${rows.map(r => {
              const cells = Array.isArray(r) ? r : r.cells;
              const cls = (!Array.isArray(r) && r.red) ? ' class="red-row"' : '';
              return `<tr${cls}>${cells.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`;
            }).join('')}
          </tbody>
        </table>
        <div class="foot">
          <span>Generated on ${new Date().toLocaleString('en-IN')} (${rows.length} rows)</span>
          <span>Save as PDF from the Print dialog</span>
        </div>
        <script>window.onload=function(){setTimeout(function(){window.print();},320);}<\/script>
      </body>
      </html>
    `);
    w.document.close();
  }

  async function exportGenericExcel(fileName, sheetName, rowObjects) {
    if (!rowObjects.length) { notify('No data in current filter to export as Excel.', true); return; }
    try {
      const XLSX = await ensureSheetJS();
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rowObjects);
      const keys = Object.keys(rowObjects[0] || {});
      ws['!cols'] = keys.map(k => ({
        wch: /Program|Registered|Song|Topic|Details|Candidates|Reason/i.test(k) ? 32 : (/Name|Team|Category|Time|Status/i.test(k) ? 18 : 13)
      }));
      XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
      XLSX.writeFile(wb, `${fileName}_${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify('✅ Excel (.xlsx) downloaded!');
    } catch (err) {
      notify('Excel export error: ' + err.message, true);
    }
  }

  function shareViaWhatsApp(title, bodyText) {
    if (!bodyText.trim()) { notify('Nothing to share in current filter.', true); return; }
    const brand = getFestBrandInfo();
    const fullMsg = `*${brand.name} — ${title}*\n\n${bodyText}`;
    // Copy full text to clipboard automatically in case message is long
    if (navigator.clipboard) navigator.clipboard.writeText(fullMsg).catch(() => {});

    const safeMsg = fullMsg.length > 1800
      ? fullMsg.slice(0, 1750) + '\n\n...(Full report copied to clipboard!)'
      : fullMsg;
    window.open(`https://wa.me/?text=${encodeURIComponent(safeMsg)}`, '_blank');
  }

  function openEmailShareModal(subjectTitle, bodyText) {
    if (!bodyText.trim()) { notify('Nothing to email in current filter.', true); return; }
    document.getElementById('peEmailModal')?.remove();
    const brand = getFestBrandInfo();
    const fullSubject = `${brand.name} — ${subjectTitle}`;

    const wrap = document.createElement('div');
    wrap.id = 'peEmailModal';
    wrap.className = 'pe-modal-bg';
    wrap.innerHTML = `
      <div class="pe-modal-box" style="max-width:600px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h3 style="margin:0;font-size:17px;font-weight:900;">📧 Share Report via Email</h3>
          <button type="button" id="peEmailClose" style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;">
          <div>
            <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px;">Recipient Email (Optional)</label>
            <input id="peEmailTo" class="pe-inp" type="email" placeholder="e.g. leader@school.edu (leave blank to choose in Email app)" style="width:100%;" />
          </div>
          <div>
            <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px;">Subject</label>
            <input id="peEmailSubj" class="pe-inp" type="text" value="${esc(fullSubject)}" style="width:100%;" />
          </div>
          <div>
            <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px;">Message Content</label>
            <textarea id="peEmailBody" class="pe-txt" rows="9" style="width:100%;font-family:ui-monospace,monospace;font-size:11.5px!important;">${esc(bodyText)}</textarea>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;">
            <button type="button" id="peEmailCopy" class="pe-btn">📋 Copy Report</button>
            <button type="button" id="peEmailGmail" class="pe-btn email">📩 Open in Gmail</button>
            <button type="button" id="peEmailMailto" class="pe-btn primary">✉️ Open Email App</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('peEmailClose').onclick = () => wrap.remove();

    document.getElementById('peEmailCopy').onclick = () => {
      const txt = document.getElementById('peEmailBody').value;
      if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => notify('✅ Report copied to clipboard!'));
    };
    document.getElementById('peEmailGmail').onclick = () => {
      const to = document.getElementById('peEmailTo').value.trim();
      const su = document.getElementById('peEmailSubj').value.trim();
      const bd = document.getElementById('peEmailBody').value.slice(0, 1800);
      window.open(`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(su)}&body=${encodeURIComponent(bd)}`, '_blank');
    };
    document.getElementById('peEmailMailto').onclick = () => {
      const to = document.getElementById('peEmailTo').value.trim();
      const su = document.getElementById('peEmailSubj').value.trim();
      const bd = document.getElementById('peEmailBody').value.slice(0, 1800);
      window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(su)}&body=${encodeURIComponent(bd)}`;
    };
  }

  // =========================================================
  // 5. CLICKABLE STUDENT PROFILE MODAL (BOTH ADMIN & TEAM PORTAL)
  // =========================================================
  function openStudentProfileModal(participantId) {
    const profiles = buildStudentProfilesMap();
    const s = profiles[String(participantId)];
    if (!s) return;

    document.getElementById('peStudentModal')?.remove();
    const lim = s.limits;

    const statusBadge = stKey => {
      if (stKey === 'published') return `<span class="pe-badge pe-b-green">🚀 P</span>`;
      if (stKey === 'checked') return `<span class="pe-badge pe-b-blue">✅ CP</span>`;
      return `<span class="pe-badge pe-b-amber">✍️ Draft</span>`;
    };

    const personalAdjs = st.adjustments.filter(a =>
      a.target_type === 'participant' && String(a.participant_id) === String(s.p.id)
    );

    const wrap = document.createElement('div');
    wrap.id = 'peStudentModal';
    wrap.className = 'pe-modal-bg';
    wrap.innerHTML = `
      <div class="pe-modal-box">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px;">
          <div>
            <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin-bottom:6px;">
              <span class="pe-badge pe-b-blue">Adm No #${esc(s.adm || '—')}</span>
              ${s.team ? `<span class="pe-badge pe-b-purple">🚩 ${esc(s.team.name)}</span>` : ''}
              ${s.cat ? `<span class="pe-badge pe-b-slate">${esc(s.cat.name)}</span>` : ''}
              ${s.stuClass ? `<span class="pe-badge pe-b-slate">🏫 Class ${esc(s.stuClass)}</span>` : ''}
              ${s.isIncomplete
                ? `<span class="pe-badge pe-b-red">🔴 ${esc(s.shortReasons.join(', '))}</span>`
                : `<span class="pe-badge pe-b-green">✅ Compliant</span>`
              }
            </div>
            <h3 style="margin:0;font-size:21px;font-weight:900;">${esc(s.p.name)}</h3>
          </div>
          <button type="button" id="peStuCloseX"
            style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <!-- Program Count & Points Summary Cards -->
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin-bottom:16px;">
          ${isSports ? `
            <div style="padding:10px 12px;border-radius:12px;background:#ecfdf5;color:#065f46;text-align:center;">
              <div style="font-size:10.5px;font-weight:800;">⚽ SPORTS EVENTS</div>
              <div style="font-size:22px;font-weight:900;">${s.sports}${lim.maxSports ? '/' + lim.maxSports : ''}</div>
            </div>
          ` : `
            <div style="padding:10px 12px;border-radius:12px;background:#eef2ff;color:#3730a3;text-align:center;">
              <div style="font-size:10.5px;font-weight:800;">🎭 ARTS STAGE</div>
              <div style="font-size:22px;font-weight:900;">${s.artsStage}${lim.maxStage ? '/' + lim.maxStage : ''}</div>
            </div>
            <div style="padding:10px 12px;border-radius:12px;background:#fffbeb;color:#92400e;text-align:center;">
              <div style="font-size:10.5px;font-weight:800;">✍️ NON-STAGE</div>
              <div style="font-size:22px;font-weight:900;">${s.artsNonStage}${lim.maxNonStage ? '/' + lim.maxNonStage : ''}</div>
            </div>
          `}
          <div style="padding:10px 12px;border-radius:12px;background:#f0fdf4;color:#166534;text-align:center;">
            <div style="font-size:10.5px;font-weight:800;">🚀 PUBLISHED (P) PTS</div>
            <div style="font-size:22px;font-weight:900;">${fmtNum(s.pPts)}</div>
          </div>
          ${isAdmin ? `
            <div style="padding:10px 12px;border-radius:12px;background:#e0f2fe;color:#0369a1;text-align:center;">
              <div style="font-size:10.5px;font-weight:800;">✅ CP + DRAFT PTS</div>
              <div style="font-size:22px;font-weight:900;">${fmtNum(s.cpPts + s.draftPts)}</div>
            </div>
            <div style="padding:10px 12px;border-radius:12px;background:#0f172a;color:#ffffff;text-align:center;">
              <div style="font-size:10.5px;font-weight:800;">🏆 TOTAL ${activeWing.toUpperCase()} PTS</div>
              <div style="font-size:22px;font-weight:900;">${fmtNum(s.totalPts)}</div>
            </div>
          ` : ''}
        </div>

        <!-- 1. Registered Programs -->
        <div style="font-weight:900;font-size:14px;margin-bottom:8px;">
          📝 Registered Programs (${s.allRegs.length} Total • ${s.wingRegs.length} in ${activeWing})
        </div>
        ${s.allRegs.length === 0
          ? `<div style="padding:12px;border-radius:11px;background:#fef2f2;color:#b91c1c;font-size:12.5px;font-weight:700;margin-bottom:14px;">Not registered in any program yet.</div>`
          : `<div class="pe-table-wrap" style="margin-bottom:16px;">
               <table class="pe-table">
                 <thead>
                   <tr>
                     <th>Program</th>
                     <th>Wing / Stage</th>
                     <th>Song / Topic Submitted</th>
                     <th>Schedule</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${s.allRegs.map(x => {
                     const sched = st.schedules.find(sc => String(sc.item_id) === String(x.item.id));
                     return `
                       <tr>
                         <td style="font-weight:800;">
                           ${x.item.item_code ? `<span class="pe-badge pe-b-blue">${esc(x.item.item_code)}</span> ` : ''}
                           ${esc(x.item.name)}
                         </td>
                         <td>
                           <span class="pe-badge ${x.wing === 'Sports' ? 'pe-b-green' : 'pe-b-purple'}">${x.wing === 'Sports' ? '⚽ Sports' : (x.item.stage_type === 'Non-Stage' ? '✍️ Non-Stage' : '🎭 Stage')}</span>
                         </td>
                         <td style="font-size:12px;">
                           ${x.reg.item_title ? `<strong>${esc(x.reg.item_title)}</strong>` : '<span style="opacity:0.45;">—</span>'}
                           ${x.reg.item_updated_at ? `<div style="font-size:10px;opacity:0.65;">🕒 ${esc(fmtDateTime(x.reg.item_updated_at))}</div>` : ''}
                         </td>
                         <td style="font-size:11.5px;opacity:0.8;">
                           ${sched ? esc([sched.stage, sched.date, sched.time].filter(Boolean).join(' • ')) : '—'}
                         </td>
                       </tr>
                     `;
                   }).join('')}
                 </tbody>
               </table>
             </div>`
        }

        <!-- 2. Points Earned Breakdown -->
        <div style="font-weight:900;font-size:14px;margin-bottom:8px;">
          🏆 Points Earned Breakdown (${s.allResults.length} Result${s.allResults.length === 1 ? '' : 's'}${isTeamPortal ? ' — Published Only' : ''})
        </div>
        ${s.allResults.length === 0 && personalAdjs.length === 0
          ? `<div style="padding:12px;border-radius:11px;background:#f8fafc;border:1px solid #e2e8f0;font-size:12.5px;opacity:0.75;">No points recorded yet.</div>`
          : `<div class="pe-table-wrap">
               <table class="pe-table">
                 <thead>
                   <tr>
                     <th>Program</th>
                     <th>Type</th>
                     <th>Position / Grade</th>
                     <th>Status</th>
                     <th class="num">Points</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${s.allResults.map(r => `
                     <tr>
                       <td style="font-weight:800;">
                         ${r.wing === 'Sports' ? '⚽' : '🎨'} ${esc(r.item.name)}
                       </td>
                       <td>
                         <span class="pe-badge ${r.isInd ? 'pe-b-blue' : 'pe-b-amber'}">${r.isInd ? 'Individual' : 'Team / Group'}</span>
                       </td>
                       <td style="font-weight:700;">
                         ${esc(r.res.position || '—')}${r.res.grade && r.res.grade !== 'None' ? ' • Grade ' + esc(r.res.grade) : ''}
                       </td>
                       <td>${statusBadge(r.status)}</td>
                       <td class="num" style="font-weight:900;font-size:14px;color:#059669;">+${fmtNum(r.pts)}</td>
                     </tr>
                   `).join('')}
                   ${personalAdjs.map(a => `
                     <tr>
                       <td colspan="3" style="font-weight:700;">⚖️ Adjustment: ${esc(a.reason || 'Bonus / Minus')}</td>
                       <td><span class="pe-badge pe-b-slate">Adj</span></td>
                       <td class="num" style="font-weight:900;color:${Number(a.points) >= 0 ? '#059669' : '#b91c1c'};">${Number(a.points) >= 0 ? '+' : ''}${fmtNum(a.points)}</td>
                     </tr>
                   `).join('')}
                 </tbody>
               </table>
             </div>`
        }

        <div style="display:flex;flex-wrap:wrap;gap:7px;justify-content:flex-end;margin-top:16px;">
          <button type="button" id="peStuShareWa" class="pe-btn wa">💬 WhatsApp</button>
          <button type="button" id="peStuShareEmail" class="pe-btn email">📧 Email</button>
          <button type="button" id="peStuPrintPdf" class="pe-btn pdf">📄 Print Profile PDF</button>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);

    const buildStudentText = () => {
      const lines = [
        `Student: ${s.p.name} (Adm No: ${s.adm})`,
        `Team: ${s.team ? s.team.name : '-'} | Category: ${s.cat ? s.cat.name : '-'}${s.stuClass ? ' | Class: ' + s.stuClass : ''}`,
        isSports
          ? `Sports Events: ${s.sports} | Points: ${fmtNum(s.totalPts)}`
          : `Arts Stage: ${s.artsStage} | Non-Stage: ${s.artsNonStage} | Total Events: ${s.artsTotal} | Points: ${fmtNum(s.totalPts)}`,
        '',
        `Registered Programs (${s.allRegs.length}):`,
        ...(s.allRegs.length ? s.allRegs.map((x, i) => `${i + 1}. ${x.item.name}${x.reg.item_title ? ' — ' + x.reg.item_title : ''}`) : ['None']),
        '',
        `Points Earned (${s.allResults.length}):`,
        ...(s.allResults.length ? s.allResults.map((r, i) => `${i + 1}. ${r.item.name}: ${r.res.position || ''} ${r.res.grade && r.res.grade !== 'None' ? '(' + r.res.grade + ')' : ''} = +${fmtNum(r.pts)} pts`) : ['None'])
      ];
      return lines.join('\n');
    };

    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('peStuCloseX').onclick = () => wrap.remove();
    document.getElementById('peStuShareWa').onclick = () => shareViaWhatsApp(`Student Profile — ${s.p.name}`, buildStudentText());
    document.getElementById('peStuShareEmail').onclick = () => openEmailShareModal(`Student Profile — ${s.p.name}`, buildStudentText());
    document.getElementById('peStuPrintPdf').onclick = () => {
      const headers = ['Section', 'Program', 'Details / Position', 'Points / Status'];
      const rows = [
        ...s.allRegs.map(x => ['Registered', x.item.name, x.reg.item_title || (x.item.stage_type || 'Stage'), x.wing]),
        ...s.allResults.map(r => ['Result', r.item.name, `${r.res.position || ''} ${r.res.grade && r.res.grade !== 'None' ? 'Grade ' + r.res.grade : ''}`, `+${fmtNum(r.pts)} pts (${r.status.toUpperCase()})`])
      ];
      if (!rows.length) rows.push(['Info', 'No programs registered yet', '—', '—']);
      exportGenericPDF(
        `${s.p.name} (Adm #${s.adm})`,
        `${s.team ? s.team.name : ''} • ${s.cat ? s.cat.name : ''}${s.stuClass ? ' • Class ' + s.stuClass : ''}`,
        headers,
        rows,
        false
      );
    };
  }

  // =========================================================
  // 6. SHARED VIEW A: PARTICIPANTS DIRECTORY (TEAM PORTAL & ADMIN)
  // =========================================================
  function renderParticipantsExplorerInto(container, teamScope, rerender) {
    if (!container) return;
    const isTeamView = Boolean(teamScope);
    const profilesMap = buildStudentProfilesMap();

    let allList = Object.values(profilesMap);
    if (isTeamView) {
      allList = allList.filter(s => String(s.p.team_id) === String(teamScope.id));
    }

    const classSet = new Set();
    allList.forEach(s => { if (s.stuClass) classSet.add(s.stuClass); });
    const classes = Array.from(classSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    const q = ui.pSearch.trim().toLowerCase();
    const filtered = allList.filter(s => {
      if (!isTeamView && ui.pTeam && String(s.p.team_id) !== ui.pTeam) return false;
      if (ui.pCat && String(s.p.category_id) !== ui.pCat) return false;
      if (ui.pClass && s.stuClass.toLowerCase() !== ui.pClass.toLowerCase()) return false;
      if (ui.pCompliance === 'incomplete' && !s.isIncomplete) return false;
      if (ui.pCompliance === 'complete' && s.compliance !== 'complete') return false;
      if (ui.pCompliance === 'over' && !s.isOver) return false;
      if (ui.pPoints === 'has_pts' && s.totalPts <= 0) return false;
      if (ui.pPoints === 'zero_pts' && s.totalPts > 0) return false;
      if (ui.pItemId && !s.allRegs.some(x => String(x.item.id) === ui.pItemId)) return false;
      if (q) {
        const hay = `${s.adm} ${s.p.name} ${s.team ? s.team.name : ''} ${s.cat ? s.cat.name : ''} ${s.stuClass}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (ui.pSort === 'red_first') {
        const r = x => (x.isIncomplete ? 0 : (x.isOver ? 1 : 2));
        if (r(a) !== r(b)) return r(a) - r(b);
      } else if (ui.pSort === 'pts') {
        if (b.totalPts !== a.totalPts) return b.totalPts - a.totalPts;
      } else if (ui.pSort === 'count') {
        const ca = isSports ? a.sports : a.artsTotal;
        const cb = isSports ? b.sports : b.artsTotal;
        if (cb !== ca) return cb - ca;
      } else if (ui.pSort === 'name') {
        return String(a.p.name).localeCompare(String(b.p.name));
      }
      return String(a.adm).localeCompare(String(b.adm), undefined, { numeric: true });
    });

    const incompleteCnt = allList.filter(s => s.isIncomplete).length;
    const canTeamAdd = isTeamView && (teamScope.participants_edit_open !== false);

    container.innerHTML = `
      <div class="pe-card" style="${isTeamView ? 'margin-top:0;' : ''}">
        <div class="pe-head">
          <div>
            <h3 class="pe-title">
              ${isTeamView ? `👥 ${esc(teamScope.name)} — Team Participants (${filtered.length} / ${allList.length})` : `🔍 Master Participants Explorer & Student Profiles (${filtered.length} / ${allList.length})`}
            </h3>
            <p class="pe-sub">
              Click any student's name to view their registered programs${isAdmin ? ' &amp; earned points breakdown' : ''}. Students below required Stage / Non-Stage minimums are highlighted in <strong style="color:#dc2626;">RED</strong> (${incompleteCnt} incomplete).
            </p>
          </div>
          <div class="pe-actions">
            <button type="button" class="pe-btn pdf" data-pe-p-pdf="1">📄 PDF</button>
            <button type="button" class="pe-btn excel" data-pe-p-xls="1">📊 Excel</button>
            <button type="button" class="pe-btn email" data-pe-p-email="1">📧 Email</button>
            <button type="button" class="pe-btn wa" data-pe-p-wa="1">💬 WhatsApp</button>
            <button type="button" class="pe-btn" data-pe-sync="1">🔄 Sync</button>
          </div>
        </div>

        ${isTeamView ? (canTeamAdd ? `
          <form id="peTeamAddPartForm" class="pe-add-form">
            <input id="peAddAdm" class="pe-inp" type="text" required placeholder="Admission No *" />
            <input id="peAddName" class="pe-inp" type="text" required placeholder="Participant Full Name *" />
            <select id="peAddCat" class="pe-sel" required>
              <option value="">Select Category *</option>
              ${st.categories.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
            </select>
            <input id="peAddClass" class="pe-inp" type="text" placeholder="Class (Opt.)" />
            <button id="peAddPartBtn" type="submit" class="pe-btn primary" style="padding:8px 16px;">+ Add Student</button>
          </form>
        ` : `
          <div style="padding:10px 13px;border-radius:12px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;font-size:12px;font-weight:700;margin-bottom:12px;">
            🔒 Adding/editing team participants is currently locked by Admin. Students uploaded by Admin appear live below.
          </div>
        `) : ''}

        <!-- Comprehensive Multi-Filters -->
        <div class="pe-filters">
          <input id="pePSearch" class="pe-inp" type="text" value="${esc(ui.pSearch)}"
            placeholder="🔍 Search Adm No. or Name..." style="grid-column:span 2;" />
          ${!isTeamView ? `
            <select id="pePTeam" class="pe-sel">
              <option value="">🚩 All Teams</option>
              ${st.teams.map(t => `<option value="${esc(t.id)}" ${ui.pTeam === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
            </select>
          ` : ''}
          <select id="pePCat" class="pe-sel">
            <option value="">🏷️ All Categories</option>
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.pCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          <select id="pePClass" class="pe-sel">
            <option value="">🏫 All Classes (${classes.length})</option>
            ${classes.map(c => `<option value="${esc(c)}" ${ui.pClass === c ? 'selected' : ''}>Class ${esc(c)}</option>`).join('')}
          </select>
          <select id="pePComp" class="pe-sel">
            <option value="all" ${ui.pCompliance === 'all' ? 'selected' : ''}>🚦 All Status (${allList.length})</option>
            <option value="incomplete" ${ui.pCompliance === 'incomplete' ? 'selected' : ''}>🔴 Below Min (${incompleteCnt})</option>
            <option value="complete" ${ui.pCompliance === 'complete' ? 'selected' : ''}>✅ Complete</option>
            <option value="over" ${ui.pCompliance === 'over' ? 'selected' : ''}>⚠️ Over Limit</option>
          </select>
          <select id="pePItem" class="pe-sel">
            <option value="">📋 All Programs</option>
            ${st.wingItems.map(it => `<option value="${esc(it.id)}" ${ui.pItemId === String(it.id) ? 'selected' : ''}>${it.item_code ? '[' + esc(it.item_code) + '] ' : ''}${esc(it.name)}</option>`).join('')}
          </select>
          ${isAdmin ? `
            <select id="pePPts" class="pe-sel">
              <option value="all" ${ui.pPoints === 'all' ? 'selected' : ''}>🏆 Any Points</option>
              <option value="has_pts" ${ui.pPoints === 'has_pts' ? 'selected' : ''}>⭐ Winners Only (&gt;0 Pts)</option>
              <option value="zero_pts" ${ui.pPoints === 'zero_pts' ? 'selected' : ''}>⚪ Zero Points</option>
            </select>
          ` : ''}
          <select id="pePSort" class="pe-sel">
            <option value="adm" ${ui.pSort === 'adm' ? 'selected' : ''}>Sort: Admission No</option>
            <option value="red_first" ${ui.pSort === 'red_first' ? 'selected' : ''}>Sort: Incomplete (Red) First</option>
            <option value="name" ${ui.pSort === 'name' ? 'selected' : ''}>Sort: Name A–Z</option>
            <option value="count" ${ui.pSort === 'count' ? 'selected' : ''}>Sort: Most Programs</option>
            <option value="pts" ${ui.pSort === 'pts' ? 'selected' : ''}>Sort: Highest Points</option>
          </select>
        </div>

        <div class="pe-table-wrap">
          <table class="pe-table">
            <thead>
              <tr>
                <th>Admission No</th>
                <th>Student Name (Click for Details)</th>
                ${!isTeamView ? `<th>Team</th>` : ''}
                <th>Category &amp; Class</th>
                ${isSports
                  ? `<th class="num">⚽ Sports</th>`
                  : `<th class="num">🎭 Stage</th>
                     <th class="num">✍️ Non-Stage</th>
                     <th class="num">📊 Total</th>`
                }
                <th class="num">🏆 Points</th>
                <th>Status</th>
                ${canTeamAdd ? `<th class="num">Action</th>` : ''}
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0
                ? `<tr><td colspan="${isTeamView ? 9 : 9}" style="text-align:center;padding:24px;opacity:0.7;">
                     ${allList.length === 0
                       ? 'No participants added yet. Any students uploaded by Admin appear here automatically!'
                       : 'No participants match the selected filters.'}
                   </td></tr>`
                : filtered.slice(0, 350).map(s => {
                    const lim = s.limits;
                    const stShort = lim.minStage > 0 && s.artsStage < lim.minStage;
                    const nsShort = lim.minNonStage > 0 && s.artsNonStage < lim.minNonStage;
                    const spShort = lim.minSports > 0 && s.sports < lim.minSports;
                    return `
                      <tr class="${s.isIncomplete ? 'pe-row-red' : ''}">
                        <td style="font-family:ui-monospace,monospace;font-weight:900;">#${esc(s.adm || '—')}</td>
                        <td>
                          <button type="button" class="pe-name-link" data-pe-open-stu="${esc(s.p.id)}">${esc(s.p.name)}</button>
                          <div style="font-size:10.5px;opacity:0.72;">${s.wingRegs.length} ${activeWing} program${s.wingRegs.length === 1 ? '' : 's'} registered</div>
                        </td>
                        ${!isTeamView ? `<td style="font-weight:700;">${esc(s.team ? s.team.name : '—')}</td>` : ''}
                        <td>
                          <div style="font-weight:700;">${esc(s.cat ? s.cat.name : '—')}</div>
                          ${s.stuClass ? `<div style="font-size:11px;opacity:0.72;">Class ${esc(s.stuClass)}</div>` : ''}
                        </td>
                        ${isSports
                          ? `<td class="num"><span class="pe-badge ${spShort || s.sports === 0 ? 'pe-b-red' : 'pe-b-green'}">${s.sports}${lim.maxSports ? '/' + lim.maxSports : ''}</span></td>`
                          : `<td class="num"><span class="pe-badge ${stShort ? 'pe-b-red' : 'pe-b-blue'}">${s.artsStage}${lim.maxStage ? '/' + lim.maxStage : ''}</span></td>
                             <td class="num"><span class="pe-badge ${nsShort ? 'pe-b-red' : 'pe-b-amber'}">${s.artsNonStage}${lim.maxNonStage ? '/' + lim.maxNonStage : ''}</span></td>
                             <td class="num"><span class="pe-badge ${s.artsTotal === 0 ? 'pe-b-red' : 'pe-b-dark'}">${s.artsTotal}</span></td>`
                        }
                        <td class="num" style="font-weight:900;color:${s.totalPts > 0 ? '#059669' : '#94a3b8'};">
                          ${fmtNum(s.totalPts)}
                        </td>
                        <td>
                          ${s.isOver
                            ? `<span class="pe-badge pe-b-amber">⚠️ ${esc(s.overReasons.join(', '))}</span>`
                            : (s.isIncomplete
                                ? `<span class="pe-badge pe-b-red">🔴 ${esc(s.shortReasons.join(', '))}</span>`
                                : `<span class="pe-badge pe-b-green">✅ Complete</span>`
                              )
                          }
                        </td>
                        ${canTeamAdd ? `
                          <td class="num">
                            <button type="button" class="pe-btn danger" data-pe-del-stu="${esc(s.p.id)}">🗑️</button>
                          </td>
                        ` : ''}
                      </tr>
                    `;
                  }).join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    // Bind Filters
    const sInp = container.querySelector('#pePSearch');
    if (sInp) {
      sInp.oninput = e => {
        ui.pSearch = e.target.value;
        rerender();
        const fresh = container.querySelector('#pePSearch');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }
    const bindSel = (sel, key) => {
      container.querySelector(sel)?.addEventListener('change', e => { ui[key] = e.target.value; rerender(); });
    };
    bindSel('#pePTeam', 'pTeam');
    bindSel('#pePCat', 'pCat');
    bindSel('#pePClass', 'pClass');
    bindSel('#pePComp', 'pCompliance');
    bindSel('#pePItem', 'pItemId');
    bindSel('#pePPts', 'pPoints');
    bindSel('#pePSort', 'pSort');

    container.querySelector('[data-pe-sync]')?.addEventListener('click', () => loadAllData(false));
    container.querySelectorAll('[data-pe-open-stu]').forEach(btn => {
      btn.onclick = () => openStudentProfileModal(btn.dataset.peOpenStu);
    });

    // Team Portal Add & Delete Participant
    container.querySelector('#peTeamAddPartForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const adm = container.querySelector('#peAddAdm').value.trim();
      const name = container.querySelector('#peAddName').value.trim();
      const catId = container.querySelector('#peAddCat').value;
      const cls = container.querySelector('#peAddClass').value.trim();
      const btn = container.querySelector('#peAddPartBtn');
      if (!adm || !name || !catId) { notify('Admission No, Name & Category are required.', true); return; }

      const dup = st.participants.some(p => getAdmNo(p).toLowerCase() === adm.toLowerCase());
      if (dup) { notify(`Admission No "${adm}" is already registered!`, true); return; }

      btn.disabled = true;
      btn.textContent = 'Adding...';
      try {
        const rec = {
          admission_no: adm,
          chest_no: adm,
          name,
          team_id: teamScope.id,
          category_id: catId
        };
        if (cls) rec.class_name = cls;
        const { error } = await db.from('participants').insert(rec);
        if (error) throw error;
        notify(`✅ ${name} (#${adm}) added to ${teamScope.name}!`);
        await loadAllData(true);
      } catch (err) {
        notify('Error: ' + err.message, true);
        btn.disabled = false;
        btn.textContent = '+ Add Student';
      }
    });

    container.querySelectorAll('[data-pe-del-stu]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Delete this participant?')) return;
        try {
          const { error } = await db.from('participants').delete().eq('id', btn.dataset.peDelStu);
          if (error) throw error;
          notify('Participant deleted.');
          await loadAllData(true);
        } catch (err) {
          notify('Error: ' + err.message, true);
        }
      };
    });

    // Export Builders (PDF, Excel, Email, WhatsApp)
    const reportTitle = isTeamView
      ? `${teamScope.name} — ${activeWing} Team Participants`
      : `${activeWing} Master Participants Report`;

    const buildParticipantsText = () => filtered.map((s, i) => {
      const counts = isSports ? `Sports:${s.sports}` : `Stg:${s.artsStage} NS:${s.artsNonStage} Tot:${s.artsTotal}`;
      const progs = s.wingRegs.map(x => x.item.name).join(', ') || 'None';
      return `${i + 1}. #${s.adm} ${s.p.name}${!isTeamView && s.team ? ' [' + s.team.code + ']' : ''} (${s.cat ? s.cat.code || s.cat.name : ''}${s.stuClass ? ', ' + s.stuClass : ''}) — ${counts} | Pts: ${fmtNum(s.totalPts)}${s.isIncomplete ? ' [INCOMPLETE]' : ''}\n   Programs: ${progs}`;
    }).join('\n');

    container.querySelector('[data-pe-p-pdf]')?.addEventListener('click', () => {
      const headers = isTeamView
        ? ['Adm No', 'Name', 'Category', 'Class', isSports ? 'Sports' : 'Stg / NS / Tot', 'Points', 'Registered Programs', 'Status']
        : ['Adm No', 'Name', 'Team', 'Category', 'Class', isSports ? 'Sports' : 'Stg / NS / Tot', 'Points', 'Registered Programs', 'Status'];
      const rows = filtered.map(s => {
        const cntStr = isSports ? String(s.sports) : `${s.artsStage} / ${s.artsNonStage} / ${s.artsTotal}`;
        const progs = s.wingRegs.map(x => x.item.name).join(', ') || '—';
        const stTxt = s.isIncomplete ? s.shortReasons.join(', ') : (s.isOver ? s.overReasons.join(', ') : 'Complete');
        const cells = isTeamView
          ? [s.adm, s.p.name, s.cat ? s.cat.name : '—', s.stuClass || '—', cntStr, fmtNum(s.totalPts), progs, stTxt]
          : [s.adm, s.p.name, s.team ? s.team.name : '—', s.cat ? s.cat.name : '—', s.stuClass || '—', cntStr, fmtNum(s.totalPts), progs, stTxt];
        return { cells, red: s.isIncomplete };
      });
      exportGenericPDF(reportTitle, `${filtered.length} Students`, headers, rows, true);
    });

    container.querySelector('[data-pe-p-xls]')?.addEventListener('click', () => {
      const rows = filtered.map((s, i) => {
        const obj = {
          'Sl.No': i + 1,
          'Admission No': s.adm,
          'Name': s.p.name,
          'Team': s.team ? s.team.name : '',
          'Category': s.cat ? s.cat.name : '',
          'Class': s.stuClass || ''
        };
        if (isSports) obj['Sports Count'] = s.sports;
        else {
          obj['Stage Count'] = s.artsStage;
          obj['Non-Stage Count'] = s.artsNonStage;
          obj['Arts Total'] = s.artsTotal;
        }
        obj['Points'] = s.totalPts;
        obj['Status'] = s.isIncomplete ? `Incomplete (${s.shortReasons.join(', ')})` : 'Complete';
        obj['Registered Programs'] = s.wingRegs.map(x => x.item.name).join(', ');
        return obj;
      });
      exportGenericExcel(isTeamView ? `${teamScope.code || teamScope.name}_Participants` : 'All_Participants', 'Participants', rows);
    });

    container.querySelector('[data-pe-p-email]')?.addEventListener('click', () => openEmailShareModal(reportTitle, buildParticipantsText()));
    container.querySelector('[data-pe-p-wa]')?.addEventListener('click', () => shareViaWhatsApp(reportTitle, buildParticipantsText()));
  }

  // =========================================================
  // 7. SHARED VIEW B: ALL PROGRAMS & ALL TEAMS ENTRIES (TEAM PORTAL + ADMIN)
  // =========================================================
  function renderAllTeamsProgramEntriesInto(container, myTeam, rerender) {
    if (!container) return;

    const classSet = new Set();
    st.participants.forEach(p => { const c = getStuClass(p); if (c) classSet.add(c); });
    const classes = Array.from(classSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    const q = ui.rSearch.trim().toLowerCase();

    const programRows = st.wingItems.map(it => {
      const cat = st.catsById[String(it.category_id)] || null;
      const sched = st.schedules.find(s => String(s.item_id) === String(it.id)) || null;
      const allRegs = st.wingRegistrations.filter(r => String(r.item_id) === String(it.id));

      // Filter entries inside program by Team, Class, Search
      const entries = allRegs.map(r => {
        const p = st.partsById[String(r.participant_id)] || null;
        const t = st.teamsById[String(r.team_id || (p && p.team_id))] || null;
        return { reg: r, p, t, adm: getAdmNo(p), cls: getStuClass(p) };
      }).filter(e => {
        if (ui.rTeam && (!e.t || String(e.t.id) !== ui.rTeam)) return false;
        if (ui.rClass && e.cls.toLowerCase() !== ui.rClass.toLowerCase()) return false;
        return true;
      });

      return { item: it, cat, sched, entries, totalAllEntries: allRegs.length };
    }).filter(row => {
      const it = row.item;
      if (ui.rCat && String(it.category_id) !== ui.rCat) return false;
      if (ui.rItemId && String(it.id) !== ui.rItemId) return false;
      if (!isSports && ui.rStageType) {
        const sg = it.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage';
        if (sg !== ui.rStageType) return false;
      }
      if (ui.rItemType && getItemType(it).toLowerCase() !== ui.rItemType.toLowerCase()) return false;
      if (ui.rFillStatus === 'has_entries' && row.entries.length === 0) return false;
      if (ui.rFillStatus === 'empty' && row.entries.length > 0) return false;
      if ((ui.rTeam || ui.rClass) && row.entries.length === 0 && ui.rFillStatus !== 'empty') return false;
      if (q) {
        const candTxt = row.entries.map(e => `${e.adm} ${e.p ? e.p.name : ''} ${e.t ? e.t.name : ''} ${e.cls}`).join(' ');
        const hay = `${it.item_code || ''} ${it.name} ${row.cat ? row.cat.name : ''} ${getItemType(it)} ${candTxt}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const totalVisibleEntries = programRows.reduce((s, r) => s + r.entries.length, 0);

    container.innerHTML = `
      <div class="pe-card" style="${myTeam ? 'margin-top:0;' : ''}">
        <div class="pe-head">
          <div>
            <h3 class="pe-title">🌐 ${wingIcon} ${activeWing} Programs &amp; All-Teams Participants (${programRows.length} Programs • ${totalVisibleEntries} Entries)</h3>
            <p class="pe-sub">
              ${myTeam
                ? 'View every program\'s details (Slots, Stage/Non-Stage, Rules) and see participants from ALL teams. Only your own team\'s entries can be edited.'
                : 'Complete Admin master view of every program and all participating teams\' candidates with multi-filters &amp; instant exports.'
              }
            </p>
          </div>
          <div class="pe-actions">
            <button type="button" class="pe-btn pdf" data-pe-r-pdf="1">📄 PDF</button>
            <button type="button" class="pe-btn excel" data-pe-r-xls="1">📊 Excel</button>
            <button type="button" class="pe-btn email" data-pe-r-email="1">📧 Email</button>
            <button type="button" class="pe-btn wa" data-pe-r-wa="1">💬 WhatsApp</button>
            <button type="button" class="pe-btn" data-pe-sync="1">🔄 Sync</button>
          </div>
        </div>

        <div class="pe-filters">
          <input id="peRSearch" class="pe-inp" type="text" value="${esc(ui.rSearch)}"
            placeholder="🔍 Search program code, name, student, or Adm No..." style="grid-column:span 2;" />
          <select id="peRTeam" class="pe-sel">
            <option value="">🚩 All Teams</option>
            ${st.teams.map(t => `<option value="${esc(t.id)}" ${ui.rTeam === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
          </select>
          <select id="peRCat" class="pe-sel">
            <option value="">🏷️ All Categories</option>
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.rCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          <select id="peRItem" class="pe-sel">
            <option value="">📋 All Programs (${st.wingItems.length})</option>
            ${st.wingItems.map(it => `<option value="${esc(it.id)}" ${ui.rItemId === String(it.id) ? 'selected' : ''}>${it.item_code ? '[' + esc(it.item_code) + '] ' : ''}${esc(it.name)}</option>`).join('')}
          </select>
          ${!isSports ? `
            <select id="peRStageType" class="pe-sel">
              <option value="">🎭 Stage &amp; Non-Stage</option>
              <option value="Stage" ${ui.rStageType === 'Stage' ? 'selected' : ''}>🎭 Stage Only</option>
              <option value="Non-Stage" ${ui.rStageType === 'Non-Stage' ? 'selected' : ''}>✍️ Non-Stage Only</option>
            </select>
          ` : ''}
          <select id="peRItemType" class="pe-sel">
            <option value="">📌 All Types</option>
            <option value="Individual" ${ui.rItemType === 'Individual' ? 'selected' : ''}>Individual</option>
            <option value="Group" ${ui.rItemType === 'Group' ? 'selected' : ''}>Group</option>
            <option value="General" ${ui.rItemType === 'General' ? 'selected' : ''}>General</option>
            <option value="Kulliyya" ${ui.rItemType === 'Kulliyya' ? 'selected' : ''}>Kulliyya</option>
          </select>
          <select id="peRClass" class="pe-sel">
            <option value="">🏫 All Classes</option>
            ${classes.map(c => `<option value="${esc(c)}" ${ui.rClass === c ? 'selected' : ''}>Class ${esc(c)}</option>`).join('')}
          </select>
          <select id="peRFill" class="pe-sel">
            <option value="all" ${ui.rFillStatus === 'all' ? 'selected' : ''}>All Programs</option>
            <option value="has_entries" ${ui.rFillStatus === 'has_entries' ? 'selected' : ''}>✅ With Entries Only</option>
            <option value="empty" ${ui.rFillStatus === 'empty' ? 'selected' : ''}>⏳ No Entries Yet</option>
          </select>
        </div>

        ${programRows.length === 0
          ? `<div style="text-align:center;padding:30px;opacity:0.72;font-size:13px;">No ${activeWing} programs match this filter.</div>`
          : programRows.map(row => {
              const it = row.item;
              const slots = getItemSlots(it);
              const teamsToShow = ui.rTeam ? st.teams.filter(t => String(t.id) === ui.rTeam) : st.teams;
              return `
                <div class="pe-prog-card">
                  <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:8px;">
                    <div>
                      <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin-bottom:4px;">
                        ${it.item_code ? `<span class="pe-badge pe-b-blue">${esc(it.item_code)}</span>` : ''}
                        ${row.cat ? `<span class="pe-badge pe-b-slate">${esc(row.cat.name)}</span>` : ''}
                        <span class="pe-badge pe-b-purple">${esc(getItemType(it))}</span>
                        ${!isSports ? `<span class="pe-badge pe-b-amber">${it.stage_type === 'Non-Stage' ? '✍️ Non-Stage' : '🎭 Stage'}</span>` : ''}
                        <span class="pe-badge pe-b-green">👥 ${slots} Slot${slots > 1 ? 's' : ''} / Team</span>
                        ${it.requires_item_details ? `<span class="pe-badge pe-b-amber">🎵 Song/Topic Req.</span>` : ''}
                        ${it.time_limit ? `<span class="pe-badge pe-b-slate">⏱️ ${esc(it.time_limit)}</span>` : ''}
                      </div>
                      <div style="font-size:15.5px;font-weight:900;">${esc(it.name)}</div>
                      ${row.sched ? `<div style="font-size:11.5px;opacity:0.75;margin-top:2px;">📅 ${esc([row.sched.date, row.sched.time, row.sched.stage].filter(Boolean).join(' • '))}</div>` : ''}
                    </div>
                    <div style="display:flex;gap:6px;align-items:center;">
                      <span class="pe-badge pe-b-dark">${row.entries.length} Registered</span>
                      ${myTeam ? `<button type="button" class="pe-btn primary" data-pe-edit-own="1">✏️ Edit My Team</button>` : ''}
                    </div>
                  </div>

                  <div class="pe-team-chips-grid">
                    ${teamsToShow.map(t => {
                      const tEntries = row.entries.filter(e => e.t && String(e.t.id) === String(t.id));
                      const isMine = myTeam && String(t.id) === String(myTeam.id);
                      return `
                        <div class="pe-team-box ${isMine ? 'mine' : ''}">
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:5px;">
                            <strong style="font-size:12px;">🚩 ${esc(t.name)} ${isMine ? '<span class="pe-badge pe-b-blue">You</span>' : ''}</strong>
                            <span style="font-size:10.5px;font-weight:800;opacity:0.75;">${tEntries.length}/${slots}</span>
                          </div>
                          ${tEntries.length === 0
                            ? `<div style="font-size:11px;opacity:0.5;">No entries yet</div>`
                            : tEntries.map(e => `
                                <div style="font-size:12px;margin-top:4px;display:flex;flex-wrap:wrap;align-items:center;gap:4px;">
                                  <span style="font-family:ui-monospace,monospace;font-weight:800;font-size:11px;opacity:0.78;">#${esc(e.adm || '—')}</span>
                                  ${e.p
                                    ? `<button type="button" class="pe-name-link" style="font-size:12px;" data-pe-open-stu="${esc(e.p.id)}">${esc(e.p.name)}</button>`
                                    : `<strong>${esc(t.name)}</strong>`
                                  }
                                  ${e.cls ? `<span style="font-size:10px;opacity:0.65;">(${esc(e.cls)})</span>` : ''}
                                </div>
                              `).join('')
                          }
                        </div>
                      `;
                    }).join('')}
                  </div>
                </div>
              `;
            }).join('')
        }
      </div>
    `;

    // Bind filters
    const sInp = container.querySelector('#peRSearch');
    if (sInp) {
      sInp.oninput = e => {
        ui.rSearch = e.target.value;
        rerender();
        const fresh = container.querySelector('#peRSearch');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }
    const bindSel = (sel, key) => {
      container.querySelector(sel)?.addEventListener('change', e => { ui[key] = e.target.value; rerender(); });
    };
    bindSel('#peRTeam', 'rTeam');
    bindSel('#peRCat', 'rCat');
    bindSel('#peRItem', 'rItemId');
    bindSel('#peRStageType', 'rStageType');
    bindSel('#peRItemType', 'rItemType');
    bindSel('#peRClass', 'rClass');
    bindSel('#peRFill', 'rFillStatus');

    container.querySelector('[data-pe-sync]')?.addEventListener('click', () => loadAllData(false));
    container.querySelectorAll('[data-pe-open-stu]').forEach(b => {
      b.onclick = () => openStudentProfileModal(b.dataset.peOpenStu);
    });
    container.querySelectorAll('[data-pe-edit-own]').forEach(b => {
      b.onclick = () => {
        ui.teamProgMode = 'own';
        renderTeamProgramModeShell();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      };
    });

    // Flatten rows for PDF, Excel, Email, WhatsApp
    const flatRows = [];
    programRows.forEach(row => {
      if (row.entries.length === 0) {
        flatRows.push({
          code: row.item.item_code || '',
          program: row.item.name,
          category: row.cat ? row.cat.name : '',
          type: getItemType(row.item),
          stageType: row.item.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage',
          slots: getItemSlots(row.item),
          team: '—',
          adm: '—',
          candidate: 'No entries yet',
          cls: ''
        });
      } else {
        row.entries.forEach(e => {
          flatRows.push({
            code: row.item.item_code || '',
            program: row.item.name,
            category: row.cat ? row.cat.name : '',
            type: getItemType(row.item),
            stageType: row.item.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage',
            slots: getItemSlots(row.item),
            team: e.t ? e.t.name : '',
            adm: e.adm || '',
            candidate: e.p ? e.p.name : (e.t ? e.t.name : ''),
            cls: e.cls || ''
          });
        });
      }
    });

    const titleTxt = `${activeWing} Program Registrations (All Teams)`;
    const buildText = () => programRows.map(row => {
      const head = `• ${row.item.item_code ? '[' + row.item.item_code + '] ' : ''}${row.item.name} (${row.cat ? row.cat.name : ''}, ${getItemSlots(row.item)} slots/team):`;
      if (!row.entries.length) return `${head} No entries`;
      const lines = row.entries.map(e => `   - ${e.t ? e.t.code || e.t.name : ''}: #${e.adm} ${e.p ? e.p.name : ''}${e.cls ? ' (' + e.cls + ')' : ''}`);
      return [head, ...lines].join('\n');
    }).join('\n');

    container.querySelector('[data-pe-r-pdf]')?.addEventListener('click', () => {
      exportGenericPDF(
        titleTxt,
        `${programRows.length} Programs • ${totalVisibleEntries} Entries`,
        ['Code', 'Program', 'Category', 'Type', 'Slots/Team', 'Team', 'Adm No', 'Candidate', 'Class'],
        flatRows.map(r => [r.code || '—', r.program, r.category, r.type, String(r.slots), r.team, r.adm, r.candidate, r.cls || '—']),
        true
      );
    });
    container.querySelector('[data-pe-r-xls]')?.addEventListener('click', () => {
      exportGenericExcel(`${activeWing}_All_Teams_Registrations`, 'Registrations', flatRows.map((r, i) => ({
        'Sl.No': i + 1,
        'Code': r.code,
        'Program': r.program,
        'Category': r.category,
        'Type': r.type,
        'Stage/Non-Stage': r.stageType,
        'Slots Per Team': r.slots,
        'Team': r.team,
        'Admission No': r.adm,
        'Candidate': r.candidate,
        'Class': r.cls
      })));
    });
    container.querySelector('[data-pe-r-email]')?.addEventListener('click', () => openEmailShareModal(titleTxt, buildText()));
    container.querySelector('[data-pe-r-wa]')?.addEventListener('click', () => shareViaWhatsApp(titleTxt, buildText()));
  }

  // =========================================================
  // 8. SHARED VIEW C: ALL-TEAMS PRE-REG ITEM DETAILS (SONG / TOPIC WITH DATE & TIME)
  // =========================================================
  function renderAllTeamsItemDetailsInto(container, myTeam, rerender) {
    if (!container) return;

    const reqItems = ui.iShowAllProgs
      ? st.wingItems
      : st.wingItems.filter(it => it.requires_item_details);
    const reqItemIds = new Set(reqItems.map(it => String(it.id)));

    const rawRows = st.wingRegistrations
      .filter(r => reqItemIds.has(String(r.item_id)))
      .map(r => {
        const item = st.itemsById[String(r.item_id)];
        const p = st.partsById[String(r.participant_id)] || null;
        const t = st.teamsById[String(r.team_id || (p && p.team_id))] || null;
        const cat = item ? st.catsById[String(item.category_id)] : null;
        const title = String(r.item_title || '').trim();
        const details = String(r.item_details || '').trim();
        const tsIso = title ? (r.item_updated_at || r.updated_at || r.created_at || '') : '';
        return { reg: r, item, p, t, cat, adm: getAdmNo(p), title, details, tsIso };
      });

    // Detect duplicate Song/Topic within the same program
    const dupMap = {};
    rawRows.forEach(r => {
      if (!r.title || !r.item) return;
      const key = `${r.item.id}__${r.title.toLowerCase()}`;
      dupMap[key] = (dupMap[key] || 0) + 1;
    });
    rawRows.forEach(r => {
      const key = r.item && r.title ? `${r.item.id}__${r.title.toLowerCase()}` : '';
      r.isDup = Boolean(key && dupMap[key] > 1);
    });

    const q = ui.iSearch.trim().toLowerCase();
    const filtered = rawRows.filter(r => {
      if (ui.iTeam && (!r.t || String(r.t.id) !== ui.iTeam)) return false;
      if (ui.iCat && (!r.item || String(r.item.category_id) !== ui.iCat)) return false;
      if (ui.iItemId && (!r.item || String(r.item.id) !== ui.iItemId)) return false;
      if (ui.iStatus === 'submitted' && !r.title) return false;
      if (ui.iStatus === 'pending' && r.title) return false;
      if (ui.iStatus === 'duplicate' && !r.isDup) return false;
      if (q) {
        const hay = `${r.item ? (r.item.item_code || '') + ' ' + r.item.name : ''} ${r.t ? r.t.name : ''} ${r.p ? r.p.name : ''} ${r.adm} ${r.title} ${r.details}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Sort: Most recently submitted first, then by Program name
    filtered.sort((a, b) => {
      const ta = a.tsIso ? new Date(a.tsIso).getTime() : 0;
      const tb = b.tsIso ? new Date(b.tsIso).getTime() : 0;
      if (tb !== ta) return tb - ta;
      return String(a.item ? a.item.name : '').localeCompare(String(b.item ? b.item.name : ''));
    });

    const subCnt = filtered.filter(r => r.title).length;
    const dupCnt = filtered.filter(r => r.isDup).length;

    container.innerHTML = `
      <div class="pe-card">
        <div class="pe-head">
          <div>
            <h3 class="pe-title">🎵 All-Teams Song / Speech Topic Submissions (${subCnt}/${filtered.length} Submitted${dupCnt ? ` • ⚠️ ${dupCnt} Duplicate` : ''})</h3>
            <p class="pe-sub">
              Live transparent view of every team's pre-registered Song / Poem / Speech Topic with exact submission <strong>Date &amp; Time</strong>.
            </p>
          </div>
          <div class="pe-actions">
            <button type="button" class="pe-btn pdf" data-pe-i-pdf="1">📄 PDF</button>
            <button type="button" class="pe-btn excel" data-pe-i-xls="1">📊 Excel</button>
            <button type="button" class="pe-btn email" data-pe-i-email="1">📧 Email</button>
            <button type="button" class="pe-btn wa" data-pe-i-wa="1">💬 WhatsApp</button>
            <button type="button" class="pe-btn" data-pe-sync="1">🔄 Sync</button>
          </div>
        </div>

        <div class="pe-filters">
          <input id="peISearch" class="pe-inp" type="text" value="${esc(ui.iSearch)}"
            placeholder="🔍 Search song/topic, program, team, or candidate..." style="grid-column:span 2;" />
          <select id="peITeam" class="pe-sel">
            <option value="">🚩 All Teams</option>
            ${st.teams.map(t => `<option value="${esc(t.id)}" ${ui.iTeam === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
          </select>
          <select id="peICat" class="pe-sel">
            <option value="">🏷️ All Categories</option>
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.iCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          <select id="peIItem" class="pe-sel">
            <option value="">🎵 All Pre-Reg Programs (${reqItems.length})</option>
            ${reqItems.map(it => `<option value="${esc(it.id)}" ${ui.iItemId === String(it.id) ? 'selected' : ''}>${it.item_code ? '[' + esc(it.item_code) + '] ' : ''}${esc(it.name)}</option>`).join('')}
          </select>
          <select id="peIStatus" class="pe-sel">
            <option value="all" ${ui.iStatus === 'all' ? 'selected' : ''}>All Entries</option>
            <option value="submitted" ${ui.iStatus === 'submitted' ? 'selected' : ''}>✅ Submitted Only</option>
            <option value="pending" ${ui.iStatus === 'pending' ? 'selected' : ''}>⏳ Pending Only</option>
            <option value="duplicate" ${ui.iStatus === 'duplicate' ? 'selected' : ''}>⚠️ Duplicate Songs/Topics</option>
          </select>
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:700;cursor:pointer;padding:0 6px;">
            <input id="peIShowAllChk" type="checkbox" ${ui.iShowAllProgs ? 'checked' : ''} style="width:14px;height:14px;" />
            Include non-PreReg items
          </label>
        </div>

        <div class="pe-table-wrap">
          <table class="pe-table">
            <thead>
              <tr>
                <th>Program &amp; Category</th>
                <th>Team</th>
                <th>Candidate (Adm No)</th>
                <th>Song / Poem / Speech Topic</th>
                <th>Submitted Date &amp; Time</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0
                ? `<tr><td colspan="5" style="text-align:center;padding:24px;opacity:0.7;">
                     ${reqItems.length === 0
                       ? 'No programs are marked as Song/Topic Pre-Reg yet (enable them in Admin → 4. Items or ⚖️ Judging List).'
                       : 'No entries match this filter.'}
                   </td></tr>`
                : filtered.map(r => {
                    const isMine = myTeam && r.t && String(r.t.id) === String(myTeam.id);
                    return `
                      <tr style="${r.isDup ? 'background:rgba(254,226,226,0.45);' : (isMine ? 'background:rgba(238,242,255,0.4);' : '')}">
                        <td>
                          <div style="font-weight:800;">
                            ${r.item.item_code ? `<span class="pe-badge pe-b-blue">${esc(r.item.item_code)}</span> ` : ''}
                            ${esc(r.item.name)}
                          </div>
                          <div style="font-size:11px;opacity:0.72;">${r.cat ? esc(r.cat.name) : ''}</div>
                        </td>
                        <td style="font-weight:800;">
                          ${esc(r.t ? r.t.name : '—')}
                          ${isMine ? `<span class="pe-badge pe-b-blue" style="margin-left:4px;">You</span>` : ''}
                        </td>
                        <td>
                          ${r.p
                            ? `<button type="button" class="pe-name-link" data-pe-open-stu="${esc(r.p.id)}">${esc(r.p.name)}</button>
                               <div style="font-size:11px;opacity:0.7;">Adm #${esc(r.adm)}</div>`
                            : `<strong>${esc(r.t ? r.t.name : '—')}</strong>`
                          }
                        </td>
                        <td>
                          ${r.title
                            ? `<div style="font-weight:900;font-size:13px;">
                                 🎵 ${esc(r.title)}
                                 ${r.isDup ? `<span class="pe-badge pe-b-red" style="margin-left:5px;">⚠️ Duplicate</span>` : ''}
                               </div>`
                            : `<span class="pe-badge pe-b-amber">⏳ Pending</span>`
                          }
                          ${r.details ? `<div style="font-size:11.5px;opacity:0.78;margin-top:2px;">${esc(r.details)}</div>` : ''}
                        </td>
                        <td style="font-size:11.5px;white-space:nowrap;font-weight:700;">
                          ${r.tsIso ? `<span class="pe-badge pe-b-green">🕒 ${esc(fmtDateTime(r.tsIso))}</span>` : '<span style="opacity:0.45;">Not submitted</span>'}
                        </td>
                      </tr>
                    `;
                  }).join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    // Bind events
    const sInp = container.querySelector('#peISearch');
    if (sInp) {
      sInp.oninput = e => {
        ui.iSearch = e.target.value;
        rerender();
        const fresh = container.querySelector('#peISearch');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }
    const bindSel = (sel, key) => {
      container.querySelector(sel)?.addEventListener('change', e => { ui[key] = e.target.value; rerender(); });
    };
    bindSel('#peITeam', 'iTeam');
    bindSel('#peICat', 'iCat');
    bindSel('#peIItem', 'iItemId');
    bindSel('#peIStatus', 'iStatus');
    container.querySelector('#peIShowAllChk')?.addEventListener('change', e => { ui.iShowAllProgs = e.target.checked; rerender(); });
    container.querySelector('[data-pe-sync]')?.addEventListener('click', () => loadAllData(false));
    container.querySelectorAll('[data-pe-open-stu]').forEach(b => {
      b.onclick = () => openStudentProfileModal(b.dataset.peOpenStu);
    });

    const titleTxt = `${activeWing} Song & Speech Topic Registrations (All Teams)`;
    const buildText = () => filtered.map((r, i) =>
      `${i + 1}. ${r.item.name} (${r.cat ? r.cat.code || r.cat.name : ''}) | ${r.t ? r.t.name : ''} — ${r.p ? r.p.name + ' (#' + r.adm + ')' : ''}\n   Title: ${r.title || 'Pending'}${r.details ? ' (' + r.details + ')' : ''} | Time: ${r.tsIso ? fmtDateTime(r.tsIso) : 'Pending'}${r.isDup ? ' [DUPLICATE]' : ''}`
    ).join('\n');

    container.querySelector('[data-pe-i-pdf]')?.addEventListener('click', () => {
      exportGenericPDF(
        titleTxt,
        `${subCnt}/${filtered.length} Submitted`,
        ['Code', 'Program', 'Category', 'Team', 'Adm No', 'Candidate', 'Song / Topic', 'Details', 'Submitted Date & Time'],
        filtered.map(r => ({
          cells: [
            r.item.item_code || '—', r.item.name, r.cat ? r.cat.name : '—',
            r.t ? r.t.name : '—', r.adm || '—', r.p ? r.p.name : (r.t ? r.t.name : '—'),
            r.title || 'Pending', r.details || '—', r.tsIso ? fmtDateTime(r.tsIso) : '—'
          ],
          red: r.isDup
        })),
        true
      );
    });
    container.querySelector('[data-pe-i-xls]')?.addEventListener('click', () => {
      exportGenericExcel(`${activeWing}_Song_Topic_Submissions`, 'Item_Details', filtered.map((r, i) => ({
        'Sl.No': i + 1,
        'Code': r.item.item_code || '',
        'Program': r.item.name,
        'Category': r.cat ? r.cat.name : '',
        'Team': r.t ? r.t.name : '',
        'Admission No': r.adm || '',
        'Candidate': r.p ? r.p.name : (r.t ? r.t.name : ''),
        'Song / Poem / Topic': r.title || 'Pending',
        'Details': r.details || '',
        'Duplicate': r.isDup ? 'YES' : 'No',
        'Submitted Date & Time': r.tsIso ? fmtDateTime(r.tsIso) : ''
      })));
    });
    container.querySelector('[data-pe-i-email]')?.addEventListener('click', () => openEmailShareModal(titleTxt, buildText()));
    container.querySelector('[data-pe-i-wa]')?.addEventListener('click', () => shareViaWhatsApp(titleTxt, buildText()));
  }

  // =========================================================
  // 9. TEAM PORTAL MOUNTS
  // =========================================================
  function renderTeamParticipantsTab() {
    if (!isTeamPortal || !st.activeTeam || isTeamLoginVisible()) return;
    const nativeMount = document.getElementById('thNativeMount');
    if (!nativeMount) return;

    // Hide legacy raw tables/tabs inside #thNativeMount cleanly so only our live auto-synced manager shows!
    Array.from(nativeMount.children).forEach(ch => {
      if (ch.id !== 'peTeamParticipantsMount') ch.style.display = 'none';
    });

    let mount = document.getElementById('peTeamParticipantsMount');
    if (!mount) {
      mount = document.createElement('div');
      mount.id = 'peTeamParticipantsMount';
      nativeMount.insertBefore(mount, nativeMount.firstChild);
    }

    renderParticipantsExplorerInto(mount, st.activeTeam, renderTeamParticipantsTab);
  }

  function renderTeamProgramModeShell() {
    if (!isTeamPortal || !st.activeTeam || isTeamLoginVisible()) return;
    const progMount = document.getElementById('thProgRegMount');
    if (!progMount) return;

    let bar = document.getElementById('peTeamProgModeBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'peTeamProgModeBar';
      bar.className = 'pe-mode-bar';
      progMount.insertBefore(bar, progMount.firstChild);
    }

    let allMount = document.getElementById('peTeamAllEntriesMount');
    if (!allMount) {
      allMount = document.createElement('div');
      allMount.id = 'peTeamAllEntriesMount';
      progMount.appendChild(allMount);
    }

    bar.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:7px;">
        <button type="button" class="pe-btn ${ui.teamProgMode === 'own' ? 'primary' : ''}" data-pe-pmode="own">
          📝 My Team Registration (Edit Own Slots)
        </button>
        <button type="button" class="pe-btn ${ui.teamProgMode === 'all' ? 'primary' : ''}" data-pe-pmode="all">
          🌐 All Programs &amp; All Teams Entries (View • ${st.wingItems.length})
        </button>
      </div>
      <span style="font-size:11.5px;font-weight:700;opacity:0.75;">
        ${ui.teamProgMode === 'own' ? 'Edit only your team\'s slots below' : 'Read-only view of all teams\' participants'}
      </span>
    `;

    bar.querySelectorAll('[data-pe-pmode]').forEach(b => {
      b.onclick = () => {
        ui.teamProgMode = b.dataset.pePmode;
        renderTeamProgramModeShell();
      };
    });

    const srStudio = document.getElementById('srTeamStudio');
    if (srStudio) srStudio.style.display = ui.teamProgMode === 'own' ? 'block' : 'none';
    allMount.style.display = ui.teamProgMode === 'all' ? 'block' : 'none';

    if (ui.teamProgMode === 'all') {
      renderAllTeamsProgramEntriesInto(allMount, st.activeTeam, renderTeamProgramModeShell);
    }
  }

  function renderTeamCrossItemDetailsIfVisible() {
    if (!isTeamPortal || !st.activeTeam || isTeamLoginVisible()) return;
    const dynView = document.getElementById('thDynamicView');
    if (!dynView || dynView.style.display === 'none') return;
    // Detect when Team Hub's "Item Registration" tab is open
    if (!dynView.querySelector('#thPrintItemListBtn')) return;

    let mount = document.getElementById('peTeamAllItemRegMount');
    if (!mount) {
      mount = document.createElement('div');
      mount.id = 'peTeamAllItemRegMount';
      dynView.appendChild(mount);
    }
    renderAllTeamsItemDetailsInto(mount, st.activeTeam, renderTeamCrossItemDetailsIfVisible);
  }

  function renderAllTeamMounts() {
    renderTeamParticipantsTab();
    renderTeamProgramModeShell();
    renderTeamCrossItemDetailsIfVisible();
  }

  // =========================================================
  // 10. ADMIN PORTAL MOUNTS (5. Participants & 6. Registrations)
  // =========================================================
  function renderAdminParticipantsExplorer() {
    if (!isAdmin) return;
    const sec = document.getElementById('section-participants');
    if (!sec) return;

    let mount = document.getElementById('peAdminParticipantsMount');
    if (!mount) {
      mount = document.createElement('div');
      mount.id = 'peAdminParticipantsMount';
      const analyticsPanel = document.getElementById('aaParticipantsPanel');
      if (analyticsPanel && analyticsPanel.parentElement === sec) {
        sec.insertBefore(mount, analyticsPanel);
      } else {
        sec.appendChild(mount);
      }
    }
    renderParticipantsExplorerInto(mount, null, renderAdminParticipantsExplorer);
  }

  function renderAdminRegistrationsExplorer() {
    if (!isAdmin) return;
    const sec = document.getElementById('section-registrations');
    if (!sec) return;

    let wrap = document.getElementById('peAdminRegExplorerWrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'peAdminRegExplorerWrap';
      sec.appendChild(wrap);
    }

    wrap.innerHTML = `
      <div class="pe-mode-bar" style="margin-top:20px;margin-bottom:0;">
        <div style="display:flex;flex-wrap:wrap;gap:7px;">
          <button type="button" class="pe-btn ${ui.adminRegTab === 'programs' ? 'primary' : ''}" data-pe-aregtab="programs">
            🌐 All-Teams Program Registrations (${st.wingRegistrations.length})
          </button>
          <button type="button" class="pe-btn ${ui.adminRegTab === 'prereg' ? 'primary' : ''}" data-pe-aregtab="prereg">
            🎵 All-Teams Song / Topic Submissions (With Date &amp; Time)
          </button>
        </div>
        <span style="font-size:11.5px;font-weight:700;opacity:0.75;">Filter &amp; Export as PDF, Excel, Email or WhatsApp</span>
      </div>
      <div id="peAdminRegTabBody"></div>
    `;

    wrap.querySelectorAll('[data-pe-aregtab]').forEach(b => {
      b.onclick = () => { ui.adminRegTab = b.dataset.peAregtab; renderAdminRegistrationsExplorer(); };
    });

    const body = wrap.querySelector('#peAdminRegTabBody');
    if (ui.adminRegTab === 'programs') {
      renderAllTeamsProgramEntriesInto(body, null, renderAdminRegistrationsExplorer);
    } else {
      renderAllTeamsItemDetailsInto(body, null, renderAdminRegistrationsExplorer);
    }
  }

  // =========================================================
  // 11. BOOTSTRAP
  // =========================================================
  function boot() {
    injectStyles();
    loadAllData(true);
    setTimeout(() => loadAllData(true), 750);

    if (isAdmin) {
      document.addEventListener('click', e => {
        const btn = e.target && e.target.closest('button');
        if (btn && /5\.\s*Participants|6\.\s*Registrations/i.test(btn.textContent || '')) {
          loadAllData(true);
        }
      });

      if (typeof db !== 'undefined' && db.auth) {
        db.auth.onAuthStateChange((_e, session) => {
          if (session) setTimeout(() => loadAllData(true), 450);
        });
      }
    }

    if (isTeamPortal) {
      let t = null;
      const obs = new MutationObserver(() => {
        if (isTeamLoginVisible()) return;
        clearTimeout(t);
        t = setTimeout(() => {
          if (!st.activeTeam) {
            st.activeTeam = detectActiveTeam();
            if (st.activeTeam) loadAllData(true);
            return;
          }
          if (document.getElementById('thNativeMount') && !document.getElementById('peTeamParticipantsMount')) {
            renderTeamParticipantsTab();
          }
          if (document.getElementById('thProgRegMount') && !document.getElementById('peTeamProgModeBar')) {
            renderTeamProgramModeShell();
          }
          if (document.querySelector('#thDynamicView #thPrintItemListBtn') && !document.getElementById('peTeamAllItemRegMount')) {
            renderTeamCrossItemDetailsIfVisible();
          }
        }, 100);
      });
      if (document.body) obs.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();