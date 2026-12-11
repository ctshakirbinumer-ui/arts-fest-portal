// team-hub.js - Full Team Leader Portal Sidebar & Features (Guaranteed Auto-Mount After Login)
(function () {
  const path = window.location.pathname.toLowerCase();
  if (!path.includes('team') || path.includes('admin')) return;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const wingIcon = isSports ? '⚽' : '🎨';

  const NAV_ITEMS = [
    { id: 'program-reg', label: 'Program Registration', icon: '📋' },
    { id: 'item-reg', label: 'Item Registration', icon: '🎵' },
    { id: 'change-cand', label: 'Change Candidate', icon: '⇄' },
    { id: 'search', label: 'Search', icon: '🔍' },
    { id: 'dashboard', label: 'My Dashboard', icon: '⏱️' },
    { id: 'other-teams', label: 'View Other Teams', icon: '🌐' },
    { id: 'participants', label: 'Team Participants', icon: '👥' }
  ];

  const st = {
    team: null,
    teams: [],
    categories: [],
    allItems: [],
    wingItems: [],
    participants: [],
    allRegistrations: [],
    wingPublishedResults: [],
    adjustments: [],
    changeLogs: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    partsById: {},
    partsByCode: {},
    loading: false,
    mounted: false
  };

  const ui = {
    tab: 'program-reg',
    itemRegCat: '',
    itemRegSearch: '',
    itemRegOnlyPending: false,
    itemRegShowAll: false,
    changeCat: '',
    changeSearch: '',
    changeOnlyEditable: false,
    activeSwapRegId: '',
    searchQuery: '',
    searchMode: 'all',
    otherTeamSelectedId: ''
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
    if (!iso) return '';
    try {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return '';
      return d.toLocaleString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: true
      });
    } catch (_) {
      return '';
    }
  }

  function getStudentCode(p) {
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
  }

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || 'Individual'
    ).trim() || 'Individual';
  }

  function isItemPublished(item) {
    return Boolean(item && String(item.result_status || '').toLowerCase() === 'published');
  }

  function isOpenCategoryItem(item) {
    if (!item) return false;
    const t = getItemType(item);
    if (/general|kulliy|kuliy|ജനറൽ|ജനറല്|കുല്ലിയ/i.test(t)) return true;
    const cat = st.catsById[String(item.category_id)];
    const txt = `${cat ? cat.name : ''} ${cat ? cat.code : ''}`;
    return /\bgeneral\b|kulliy|kuliy|ജനറൽ|ജനറല്|കുല്ലിയ/i.test(txt);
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

  function getTeamAccess(team) {
    const rawAllowed = team && team.allowed_item_ids;
    const allowedItems = Array.isArray(rawAllowed) ? rawAllowed.map(String) : [];
    return {
      stage: team && team.stage_reg_open !== undefined ? Boolean(team.stage_reg_open) : true,
      nonStage: team && team.non_stage_reg_open !== undefined ? Boolean(team.non_stage_reg_open) : true,
      students: team && team.participants_edit_open !== undefined ? Boolean(team.participants_edit_open) : true,
      allowedItems,
      note: (team && team.access_note) ? String(team.access_note) : ''
    };
  }

  function isItemEditableByTeam(item, team) {
    if (!item || !team) return false;
    const acc = getTeamAccess(team);
    if (acc.allowedItems.includes(String(item.id))) return true;
    const stageType = item.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage';
    return stageType === 'Non-Stage' ? acc.nonStage : acc.stage;
  }

  async function restGet(endpoint) {
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    if (!baseUrl || !apiKey) return [];
    try {
      const res = await fetch(`${baseUrl}/rest/v1/${endpoint}`, {
        headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey }
      });
      return res.ok ? res.json() : [];
    } catch (_) {
      return [];
    }
  }

  // =========================================================
  // 1. STYLES
  // =========================================================
  function injectStyles() {
    if (document.getElementById('thPortalStyles')) return;
    const style = document.createElement('style');
    style.id = 'thPortalStyles';
    style.textContent = `
      #thAppRoot {
        max-width: 1380px;
        margin: 14px auto 34px;
        padding: 0 14px;
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      .th-shell {
        display: grid;
        grid-template-columns: 256px minmax(0, 1fr);
        gap: 20px;
        align-items: start;
      }
      @media (max-width: 880px) {
        .th-shell { grid-template-columns: 1fr; gap: 14px; }
      }

      .th-sidebar {
        background: #1b2532;
        border: 1px solid rgba(148, 163, 184, 0.16);
        border-radius: 18px;
        overflow: hidden;
        position: sticky;
        top: 62px;
        box-shadow: 0 18px 40px -16px rgba(2, 6, 23, 0.48);
      }
      .th-brand-box {
        background: #151e29;
        padding: 20px 16px 16px;
        text-align: center;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      }
      .th-team-avatar {
        width: 58px;
        height: 58px;
        border-radius: 16px;
        margin: 0 auto 10px;
        background: rgba(56, 189, 248, 0.16);
        border: 1.5px solid rgba(56, 189, 248, 0.35);
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 28px;
      }
      .th-team-title {
        font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
        font-size: 16.5px;
        font-weight: 900;
        color: #ffffff;
        line-height: 1.25;
      }
      .th-team-name-hl { color: #facc15; }
      .th-team-sub {
        font-size: 11px;
        font-weight: 700;
        color: #94a3b8;
        margin-top: 4px;
      }

      .th-nav-list { display: flex; flex-direction: column; }
      html body button.th-nav-btn[type="button"] {
        width: 100%;
        border: none;
        border-left: 3.5px solid transparent;
        border-bottom: 1px solid rgba(255, 255, 255, 0.05);
        background-color: transparent !important;
        color: #e2e8f0 !important;
        -webkit-text-fill-color: #e2e8f0 !important;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 13px 16px;
        font-size: 13.5px;
        font-weight: 700;
        cursor: pointer;
        text-align: left;
        white-space: nowrap;
        transition: all 0.15s ease;
      }
      html body button.th-nav-btn[type="button"]:hover {
        background-color: rgba(255, 255, 255, 0.07) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body button.th-nav-btn.active[type="button"] {
        background-color: #2b3b4e !important;
        border-left-color: #38bdf8 !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body[data-fest-wing="Sports"] button.th-nav-btn.active[type="button"] {
        border-left-color: #34d399 !important;
      }
      html body button.th-nav-btn.logout[type="button"] {
        color: #fda4af !important;
        -webkit-text-fill-color: #fda4af !important;
        border-bottom: none;
      }
      .th-nav-ico { font-size: 16px; width: 22px; text-align: center; flex-shrink: 0; }
      .th-nav-badge {
        margin-left: auto;
        font-size: 10.5px;
        font-weight: 800;
        padding: 2px 7px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.12);
        color: #f8fafc !important;
        -webkit-text-fill-color: #f8fafc !important;
      }
      .th-nav-badge.warn {
        background: #f59e0b !important;
        color: #0f172a !important;
        -webkit-text-fill-color: #0f172a !important;
      }

      @media (max-width: 880px) {
        .th-sidebar { position: sticky; top: 50px; z-index: 40; border-radius: 14px; }
        .th-brand-box { padding: 10px 14px; display: flex; align-items: center; gap: 10px; text-align: left; }
        .th-team-avatar { width: 36px; height: 36px; font-size: 18px; margin: 0; border-radius: 10px; }
        .th-nav-list { flex-direction: row; overflow-x: auto; scrollbar-width: none; }
        .th-nav-list::-webkit-scrollbar { display: none; }
        html body button.th-nav-btn[type="button"] {
          width: auto;
          border-left: none;
          border-bottom: 3px solid transparent;
          padding: 10px 13px;
          font-size: 12.5px;
          gap: 7px;
        }
        html body button.th-nav-btn.active[type="button"] { border-bottom-color: #38bdf8 !important; }
        .th-nav-badge { display: none; }
      }

      .th-main { min-width: 0; }
      .th-card {
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 18px;
        padding: 20px;
        margin-bottom: 16px;
        box-shadow: 0 10px 26px -14px rgba(15, 23, 42, 0.08);
      }
      body.fest-dark .th-card { background: #0f172a; border-color: #1e293b; color: #f8fafc; }
      .th-h2 { margin: 0; font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif; font-size: 19px; font-weight: 900; }
      .th-sub { margin: 3px 0 0; font-size: 12.5px; opacity: 0.72; }

      .th-kpi-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 12px;
        margin-bottom: 16px;
      }
      @media (max-width: 760px) { .th-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      .th-kpi { padding: 15px 16px; border-radius: 16px; border: 1px solid #e2e8f0; background: #ffffff; }
      body.fest-dark .th-kpi { background: #0f172a; border-color: #1e293b; }
      .th-kpi-lbl { font-size: 11px; font-weight: 800; text-transform: uppercase; opacity: 0.68; }
      .th-kpi-val { font-family: 'Outfit', sans-serif; font-size: 27px; font-weight: 900; margin-top: 4px; line-height: 1.1; }
      .th-kpi-sub { font-size: 11px; font-weight: 600; opacity: 0.72; margin-top: 4px; }

      .th-filters { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0; align-items: center; }
      .th-inp, .th-sel {
        border: 1.5px solid #cbd5e1 !important;
        border-radius: 10px !important;
        padding: 8px 11px !important;
        font-size: 12.5px !important;
        background: #ffffff !important;
        color: #0f172a !important;
        outline: none;
      }
      body.fest-dark .th-inp, body.fest-dark .th-sel {
        background: #1e293b !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
      }

      html body button.th-btn[type="button"] {
        border: 1px solid #cbd5e1;
        background-color: #ffffff !important;
        color: #0f172a !important;
        -webkit-text-fill-color: #0f172a !important;
        padding: 7px 13px;
        border-radius: 10px;
        font-size: 12px;
        font-weight: 800;
        cursor: pointer;
        white-space: nowrap;
      }
      body.fest-dark button.th-btn[type="button"] {
        background-color: #1e293b !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
        -webkit-text-fill-color: #f8fafc !important;
      }
      html body button.th-btn.primary[type="button"] {
        border: none !important;
        background-color: #2563eb !important;
        background-image: linear-gradient(135deg, #2563eb, #4f46e5) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body[data-fest-wing="Sports"] button.th-btn.primary[type="button"] {
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #0d9488) !important;
      }
      html body button.th-btn:disabled { opacity: 0.45; cursor: not-allowed; }

      .th-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 8px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 800;
        white-space: nowrap;
      }
      .th-b-green { background: #dcfce7; color: #166534; }
      .th-b-blue { background: #dbeafe; color: #1d4ed8; }
      .th-b-amber { background: #fef3c7; color: #92400e; }
      .th-b-red { background: #fee2e2; color: #b91c1c; }
      .th-b-purple { background: #f3e8ff; color: #6b21a8; }
      .th-b-slate { background: #f1f5f9; color: #475569; }
      body.fest-dark .th-b-slate { background: #1e293b; color: #cbd5e1; }

      .th-table-wrap { width: 100%; overflow-x: auto; border: 1px solid #e2e8f0; border-radius: 14px; }
      body.fest-dark .th-table-wrap { border-color: #1e293b; }
      .th-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
      .th-table th {
        background: #f1f5f9; padding: 10px 11px; text-align: left;
        font-size: 11px; font-weight: 800; text-transform: uppercase;
        border-bottom: 1.5px solid #e2e8f0; white-space: nowrap;
      }
      .th-table td { padding: 9px 11px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
      body.fest-dark .th-table th { background: #1e293b; border-color: #334155; }
      body.fest-dark .th-table td { border-color: rgba(51, 65, 85, 0.5); }

      .th-item-reg-row {
        padding: 13px 14px;
        border-radius: 14px;
        border: 1.5px solid #e2e8f0;
        background: #f8fafc;
        margin-bottom: 10px;
      }
      .th-item-reg-row.saved { border-color: #a7f3d0; background: #f0fdf4; }
      body.fest-dark .th-item-reg-row { background: rgba(30, 41, 59, 0.55); border-color: #334155; }
      body.fest-dark .th-item-reg-row.saved { background: rgba(6, 78, 59, 0.25); border-color: rgba(16, 185, 129, 0.45); }

      .th-swap-box {
        margin-top: 10px;
        padding: 12px 14px;
        border-radius: 12px;
        background: #ffffff;
        border: 1.5px solid #93c5fd;
      }
      body.fest-dark .th-swap-box { background: #0f172a; border-color: #3b82f6; }

      #thProgRegMount #srTeamStudio { margin: 0 !important; max-width: 100% !important; }
      #thBannerSlot #racTeamBanner { margin: 0 0 14px 0 !important; max-width: 100% !important; }
    `;
    document.head.appendChild(style);
  }

  // =========================================================
  // 2. DETECT LOGGED-IN TEAM & LOAD DATA
  // =========================================================
  function isLoginScreenVisible() {
    const pwd = document.querySelector('input[type="password"]');
    return Boolean(pwd && pwd.offsetParent !== null);
  }

  function detectTeam() {
    if (isLoginScreenVisible()) return null;
    if (typeof window.fpDetectActiveTeam === 'function') {
      const found = window.fpDetectActiveTeam(st.teams);
      if (found) return found;
    }
    const savedId = window.__FP_ACTIVE_TEAM_ID || sessionStorage.getItem('rac_active_team_id');
    if (savedId && st.teamsById[String(savedId)]) return st.teamsById[String(savedId)];
    return st.team;
  }

  async function loadTeamHubData(silent = false) {
    if (st.loading) return;
    st.loading = true;
    try {
      const [teams, cats, items, parts, regs, results, adjs, logs] = await Promise.all([
        restGet('teams?select=*&order=name.asc'),
        restGet('categories?select=*&order=name.asc'),
        restGet('items?select=*&wing=in.(Arts,Sports)&_all_wings=1&order=name.asc'),
        restGet('participants?select=*&order=chest_no.asc'),
        restGet('registrations?select=*&wing=in.(Arts,Sports)&_all_wings=1'),
        restGet(`results?select=*&wing=eq.${activeWing}`),
        restGet(`point_adjustments?select=*&wing=eq.${activeWing}`),
        restGet(`candidate_changes?select=*&wing=eq.${activeWing}&order=created_at.desc`)
      ]);

      st.teams = Array.isArray(teams) ? teams : [];
      st.categories = Array.isArray(cats) ? cats : [];
      st.allItems = Array.isArray(items) ? items : [];
      st.wingItems = st.allItems.filter(it => (it.wing || 'Arts') === activeWing);
      st.participants = Array.isArray(parts) ? parts : [];
      st.allRegistrations = Array.isArray(regs) ? regs : [];
      st.adjustments = Array.isArray(adjs) ? adjs : [];
      st.changeLogs = Array.isArray(logs) ? logs : [];

      st.teamsById = {};
      st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });
      st.catsById = {};
      st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
      st.itemsById = {};
      st.allItems.forEach(it => { st.itemsById[String(it.id)] = it; });

      st.partsById = {};
      st.partsByCode = {};
      st.participants.forEach(p => {
        st.partsById[String(p.id)] = p;
        const adm = String(p.admission_no || '').trim().toLowerCase();
        const ch = String(p.chest_no || '').trim().toLowerCase();
        if (adm) st.partsByCode[adm] = p;
        if (ch && !st.partsByCode[ch]) st.partsByCode[ch] = p;
      });

      st.wingPublishedResults = (Array.isArray(results) ? results : []).filter(r =>
        isItemPublished(st.itemsById[String(r.item_id)])
      );

      const detected = detectTeam();
      if (detected) {
        st.team = detected;
        window.__FP_ACTIVE_TEAM_ID = String(detected.id);
        try { sessionStorage.setItem('rac_active_team_id', String(detected.id)); } catch (_) {}
      }

      if (st.team && !isLoginScreenVisible()) {
        mountAndRenderHub();
      }
    } catch (_) {
    } finally {
      st.loading = false;
    }
  }

  // =========================================================
  // 3. ANALYTICS HELPERS
  // =========================================================
  function getMyTeamRegistrations() {
    if (!st.team) return [];
    return st.allRegistrations.filter(r => {
      const it = st.itemsById[String(r.item_id)];
      if (!it || (it.wing || 'Arts') !== activeWing) return false;
      const p = st.partsById[String(r.participant_id)];
      const tid = String(r.team_id || (p && p.team_id) || '');
      return tid === String(st.team.id);
    });
  }

  function getMyRequiredItemRegs() {
    return getMyTeamRegistrations().filter(r => {
      const it = st.itemsById[String(r.item_id)];
      return Boolean(it && it.requires_item_details);
    });
  }

  function getMyTeamStudents() {
    if (!st.team) return [];
    return st.participants.filter(p => String(p.team_id) === String(st.team.id));
  }

  function computeStudentStats() {
    const map = {};
    getMyTeamStudents().forEach(p => {
      map[String(p.id)] = {
        p,
        cat: st.catsById[String(p.category_id)] || null,
        artsStage: 0,
        artsNonStage: 0,
        artsTotal: 0,
        sports: 0,
        regs: []
      };
    });

    st.allRegistrations.forEach(r => {
      const pid = String(r.participant_id || '');
      if (!map[pid]) return;
      const it = st.itemsById[String(r.item_id)];
      if (!it) return;
      const w = r.wing || it.wing || 'Arts';
      map[pid].regs.push({ reg: r, item: it });
      if (w === 'Sports') map[pid].sports++;
      else {
        if (it.stage_type === 'Non-Stage') map[pid].artsNonStage++;
        else map[pid].artsStage++;
        map[pid].artsTotal++;
      }
    });

    Object.values(map).forEach(s => {
      const lim = getCatLimits(s.cat);
      s.limits = lim;
      if (isSports) {
        s.incomplete = lim.minSports > 0 ? s.sports < lim.minSports : s.sports === 0;
      } else {
        const hasMin = lim.minStage > 0 || lim.minNonStage > 0;
        s.incomplete = hasMin
          ? (s.artsStage < lim.minStage || s.artsNonStage < lim.minNonStage)
          : (s.artsTotal === 0);
      }
    });

    return map;
  }

  function computePublishedTeamStandings() {
    const map = {};
    st.teams.forEach(t => {
      const byCat = {};
      st.categories.forEach(c => { byCat[String(c.id)] = 0; });
      map[String(t.id)] = { team: t, points: 0, adj: 0, first: 0, second: 0, third: 0, byCat };
    });

    st.wingPublishedResults.forEach(r => {
      const it = st.itemsById[String(r.item_id)];
      const part = st.partsById[String(r.participant_id)];
      const tid = String(r.team_id || (part && part.team_id) || '');
      if (!tid || !map[tid]) return;
      const pts = Number(r.points) || 0;
      map[tid].points += pts;
      const cid = String((it && it.category_id) || (part && part.category_id) || '');
      if (cid && cid in map[tid].byCat) map[tid].byCat[cid] += pts;
      const pos = String(r.position || '').toLowerCase();
      if (pos.startsWith('1')) map[tid].first++;
      else if (pos.startsWith('2')) map[tid].second++;
      else if (pos.startsWith('3')) map[tid].third++;
    });

    st.adjustments.forEach(a => {
      if (a.target_type !== 'team') return;
      const tid = String(a.team_id || '');
      if (!tid || !map[tid]) return;
      const pts = Number(a.points) || 0;
      map[tid].points += pts;
      map[tid].adj += pts;
      const cid = String(a.category_id || '');
      if (cid && cid in map[tid].byCat) map[tid].byCat[cid] += pts;
    });

    const list = Object.values(map).sort((a, b) =>
      b.points - a.points || b.first - a.first || String(a.team.name).localeCompare(String(b.team.name))
    );
    list.forEach((row, idx) => {
      row.rank = (idx > 0 && row.points === list[idx - 1].points) ? list[idx - 1].rank : idx + 1;
    });
    return list;
  }

  // =========================================================
  // 4. VIEW RENDERERS
  // =========================================================
  function renderItemRegistrationView() {
    const allMyRegs = getMyTeamRegistrations();
    const adminConfiguredCount = st.wingItems.filter(it => it.requires_item_details).length;
    const requiredRegs = getMyRequiredItemRegs();
    const sourceRegs = ui.itemRegShowAll ? allMyRegs : requiredRegs;
    const q = ui.itemRegSearch.trim().toLowerCase();

    const rows = sourceRegs
      .map(r => {
        const item = st.itemsById[String(r.item_id)];
        const part = st.partsById[String(r.participant_id)];
        const cat = item ? st.catsById[String(item.category_id)] : null;
        return { reg: r, item, part, cat, editable: isItemEditableByTeam(item, st.team) };
      })
      .filter(x => x.item)
      .filter(x => {
        if (ui.itemRegCat && String(x.item.category_id) !== ui.itemRegCat) return false;
        if (ui.itemRegOnlyPending && String(x.reg.item_title || '').trim()) return false;
        if (q) {
          const hay = `${x.item.item_code || ''} ${x.item.name} ${x.part ? x.part.name + ' ' + getStudentCode(x.part) : ''} ${x.reg.item_title || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => String(a.item.name).localeCompare(String(b.item.name)));

    const submittedReq = requiredRegs.filter(r => String(r.item_title || '').trim()).length;

    return `
      <div class="th-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
          <div>
            <h2 class="th-h2">🎵 Item Registration — Song / Poem / Speech Topic</h2>
            <p class="th-sub">
              Submit advance item details for programs enabled by Admin (${submittedReq} / ${requiredRegs.length} required entries submitted) — these appear directly on the Judge's Sheet!
            </p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="thPrintItemListBtn" class="th-btn">🖨️ Print Item List</button>
            <button type="button" class="th-btn primary" data-th-sync="1">🔄 Sync</button>
          </div>
        </div>

        <div class="th-filters">
          <input id="thItemRegSearch" class="th-inp" type="text" value="${esc(ui.itemRegSearch)}"
            placeholder="Search program, candidate name, or song/topic..." style="flex:1;min-width:200px;" />
          <select id="thItemRegCat" class="th-sel">
            <option value="">All Categories</option>
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.itemRegCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;cursor:pointer;">
            <input id="thItemRegPendingChk" type="checkbox" ${ui.itemRegOnlyPending ? 'checked' : ''} style="width:15px;height:15px;" />
            Pending Only
          </label>
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;cursor:pointer;">
            <input id="thItemRegAllChk" type="checkbox" ${ui.itemRegShowAll ? 'checked' : ''} style="width:15px;height:15px;" />
            Show All Programs
          </label>
        </div>

        ${rows.length === 0
          ? `<div style="text-align:center;padding:34px 14px;border:1.5px dashed #cbd5e1;border-radius:14px;opacity:0.78;font-size:13px;">
               ${adminConfiguredCount === 0 && !ui.itemRegShowAll
                 ? `Admin has not marked any ${activeWing} program for advance Song / Topic registration yet.`
                 : (requiredRegs.length === 0 && !ui.itemRegShowAll
                     ? `Your team has not registered candidates in any Song / Topic-required ${activeWing} program yet. Go to <strong>Program Registration</strong> first.`
                     : 'No matching entries found for this filter.')}
             </div>`
          : rows.map(row => {
              const hasTitle = Boolean(String(row.reg.item_title || '').trim());
              const lbl = row.item.item_detail_label || 'Song Title / Poem Name / Speech Topic';
              return `
                <div class="th-item-reg-row ${hasTitle ? 'saved' : ''}" data-ir-row="${esc(row.reg.id)}">
                  <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:9px;">
                    <div>
                      <div style="font-weight:900;font-size:14px;">
                        ${row.item.item_code ? `<span class="th-badge th-b-blue" style="margin-right:5px;">${esc(row.item.item_code)}</span>` : ''}
                        ${esc(row.item.name)}
                        ${row.cat ? `<span class="th-badge th-b-slate" style="margin-left:5px;">${esc(row.cat.name)}</span>` : ''}
                        ${row.item.requires_item_details ? `<span class="th-badge th-b-amber" style="margin-left:4px;">🎵 Required for Judge</span>` : ''}
                      </div>
                      <div style="font-size:12px;opacity:0.8;margin-top:3px;">
                        👤 <strong>${row.part ? esc(row.part.name) : esc(st.team.name)}</strong>
                        ${row.part ? ` (#${esc(getStudentCode(row.part))})` : ''}
                        ${!isSports ? ` • ${row.item.stage_type === 'Non-Stage' ? '✍️ Non-Stage' : '🎭 Stage'}` : ''}
                      </div>
                    </div>
                    <span class="th-badge ${hasTitle ? 'th-b-green' : 'th-b-amber'}">
                      ${hasTitle ? '✅ Submitted' : '⏳ Pending Details'}
                    </span>
                  </div>

                  <div style="display:grid;grid-template-columns:1.25fr 1fr auto;gap:8px;align-items:center;">
                    <input type="text" class="th-inp" data-ir-title="${esc(row.reg.id)}"
                      value="${esc(row.reg.item_title || '')}"
                      placeholder="${esc(lbl)}..."
                      ${row.editable ? '' : 'disabled'} />
                    <input type="text" class="th-inp" data-ir-details="${esc(row.reg.id)}"
                      value="${esc(row.reg.item_details || '')}"
                      placeholder="Poet / Author / Language / Notes (Optional)"
                      ${row.editable ? '' : 'disabled'} />
                    <button type="button" class="th-btn primary" data-ir-save="${esc(row.reg.id)}" ${row.editable ? '' : 'disabled'}>
                      ${row.editable ? '💾 Save' : '🔒 Locked'}
                    </button>
                  </div>
                </div>
              `;
            }).join('')
        }
      </div>
    `;
  }

  function renderChangeCandidateView() {
    const myRegs = getMyTeamRegistrations();
    const acc = getTeamAccess(st.team);
    const stuStats = computeStudentStats();
    const q = ui.changeSearch.trim().toLowerCase();

    const rows = myRegs
      .map(r => {
        const item = st.itemsById[String(r.item_id)];
        const part = st.partsById[String(r.participant_id)];
        const cat = item ? st.catsById[String(item.category_id)] : null;
        const adminApproved = item && acc.allowedItems.includes(String(item.id));
        const editable = isItemEditableByTeam(item, st.team);
        return { reg: r, item, part, cat, adminApproved, editable };
      })
      .filter(x => x.item)
      .filter(x => {
        if (ui.changeCat && String(x.item.category_id) !== ui.changeCat) return false;
        if (ui.changeOnlyEditable && !x.editable) return false;
        if (q) {
          const hay = `${x.item.item_code || ''} ${x.item.name} ${x.part ? x.part.name + ' ' + getStudentCode(x.part) : ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.adminApproved ? 1 : 0) - (a.adminApproved ? 1 : 0) || String(a.item.name).localeCompare(String(b.item.name)));

    const myLogs = st.changeLogs.filter(l => String(l.team_id) === String(st.team.id));

    return `
      <div class="th-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
          <div>
            <h2 class="th-h2">⇄ Change Candidate (Replacement / Exchange)</h2>
            <p class="th-sub">Replace a registered candidate (e.g. sick student) in any Open or Admin-Approved ${activeWing} program</p>
          </div>
          <button type="button" class="th-btn primary" data-th-sync="1">🔄 Sync</button>
        </div>

        <div class="th-filters">
          <input id="thChgSearch" class="th-inp" type="text" value="${esc(ui.changeSearch)}"
            placeholder="Search program or current candidate name / Adm No..." style="flex:1;min-width:200px;" />
          <select id="thChgCat" class="th-sel">
            <option value="">All Categories</option>
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.changeCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;cursor:pointer;">
            <input id="thChgEditChk" type="checkbox" ${ui.changeOnlyEditable ? 'checked' : ''} style="width:15px;height:15px;" />
            Editable / Approved Only
          </label>
        </div>

        ${rows.length === 0
          ? `<div style="text-align:center;padding:30px;opacity:0.72;font-size:13px;">No registered ${activeWing} candidates match this filter.</div>`
          : rows.map(row => {
              const isOpenSwap = ui.activeSwapRegId === String(row.reg.id);
              const eligibleStudents = getMyTeamStudents().filter(p => {
                if (row.part && String(p.id) === String(row.part.id)) return false;
                if (!isOpenCategoryItem(row.item) && row.item.category_id && String(p.category_id) !== String(row.item.category_id)) return false;
                const alreadyIn = st.allRegistrations.some(r =>
                  String(r.item_id) === String(row.item.id) && String(r.participant_id) === String(p.id)
                );
                return !alreadyIn;
              });

              return `
                <div class="th-item-reg-row" style="${row.adminApproved ? 'border-color:#6366f1;background:rgba(238,242,255,0.45);' : ''}">
                  <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
                    <div>
                      <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;">
                        ${row.item.item_code ? `<span class="th-badge th-b-blue">${esc(row.item.item_code)}</span>` : ''}
                        <strong style="font-size:14px;">${esc(row.item.name)}</strong>
                        ${row.cat ? `<span class="th-badge th-b-slate">${esc(row.cat.name)}</span>` : ''}
                        ${row.adminApproved
                          ? `<span class="th-badge th-b-amber">🎯 Admin Approved</span>`
                          : (row.editable
                              ? `<span class="th-badge th-b-green">🔓 Open</span>`
                              : `<span class="th-badge th-b-red">🔒 Locked</span>`)
                        }
                      </div>
                      <div style="font-size:12.5px;margin-top:5px;">
                        Current Candidate: <strong>${row.part ? esc(row.part.name) : '—'}</strong>
                        ${row.part ? `<span class="th-badge th-b-slate" style="margin-left:4px;">#${esc(getStudentCode(row.part))}</span>` : ''}
                      </div>
                    </div>
                    <button type="button" class="th-btn ${row.editable ? 'primary' : ''}" data-open-swap="${esc(row.reg.id)}" ${row.editable ? '' : 'disabled'}>
                      ${isOpenSwap ? '✕ Close' : (row.editable ? '⇄ Change Candidate' : '🔒 Locked by Admin')}
                    </button>
                  </div>

                  ${isOpenSwap ? `
                    <div class="th-swap-box">
                      <div style="font-size:12px;font-weight:800;margin-bottom:8px;">
                        Select Replacement Student for "${esc(row.item.name)}":
                      </div>
                      <div style="display:grid;grid-template-columns:160px 1fr 1fr;gap:8px;margin-bottom:8px;">
                        <input id="thSwapCode" type="text" class="th-inp" placeholder="New Admission No." />
                        <select id="thSwapSelect" class="th-sel">
                          <option value="">-- Or Pick Eligible Team Student (${eligibleStudents.length}) --</option>
                          ${eligibleStudents.map(p => {
                            const s = stuStats[String(p.id)];
                            const cnt = s ? (isSports ? `Sp:${s.sports}` : `Stg:${s.artsStage} NS:${s.artsNonStage}`) : '';
                            return `<option value="${esc(getStudentCode(p))}">#${esc(getStudentCode(p))} — ${esc(p.name)} (${cnt})</option>`;
                          }).join('')}
                        </select>
                        <input id="thSwapReason" type="text" class="th-inp" placeholder="Reason (e.g. Medical / Sick Leave)" value="Medical / Sick Replacement" />
                      </div>
                      <div id="thSwapPreview" style="font-size:12px;font-weight:700;margin-bottom:8px;min-height:18px;"></div>
                      <div style="display:flex;justify-content:flex-end;gap:8px;">
                        <button type="button" id="thSwapCancel" class="th-btn">Cancel</button>
                        <button type="button" id="thSwapConfirm" data-confirm-swap="${esc(row.reg.id)}" class="th-btn primary">✅ Confirm Candidate Change</button>
                      </div>
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')
        }
      </div>

      <div class="th-card">
        <h3 style="margin:0 0 10px;font-size:15.5px;font-weight:900;">📜 Candidate Change History (${myLogs.length})</h3>
        ${myLogs.length === 0
          ? `<div style="font-size:12.5px;opacity:0.7;">No candidate replacements recorded yet.</div>`
          : `<div class="th-table-wrap">
               <table class="th-table">
                 <thead>
                   <tr>
                     <th>Program</th>
                     <th>Previous Candidate</th>
                     <th>New Candidate</th>
                     <th>Reason</th>
                     <th>Date &amp; Time</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${myLogs.map(l => {
                     const it = st.itemsById[String(l.item_id)];
                     return `
                       <tr>
                         <td style="font-weight:800;">${esc(it ? it.name : 'Program')}</td>
                         <td style="color:#b91c1c;text-decoration:line-through;">${esc(l.old_participant_name || '—')}</td>
                         <td style="color:#047857;font-weight:800;">✅ ${esc(l.new_participant_name || '—')}</td>
                         <td>${esc(l.reason || '—')}</td>
                         <td style="font-size:11.5px;white-space:nowrap;">${esc(fmtDateTime(l.created_at))}</td>
                       </tr>
                     `;
                   }).join('')}
                 </tbody>
               </table>
             </div>`
        }
      </div>
    `;
  }

  function renderSearchView() {
    const q = ui.searchQuery.trim().toLowerCase();
    const stuStats = computeStudentStats();
    const myRegs = getMyTeamRegistrations();

    const matchedStudents = q
      ? Object.values(stuStats).filter(s => {
          const hay = `${getStudentCode(s.p)} ${s.p.chest_no || ''} ${s.p.name || ''} ${s.cat ? s.cat.name : ''}`.toLowerCase();
          return hay.includes(q);
        })
      : Object.values(stuStats).slice(0, 12);

    const matchedPrograms = q
      ? st.wingItems.filter(it => {
          const cat = st.catsById[String(it.category_id)];
          const hay = `${it.item_code || ''} ${it.name || ''} ${cat ? cat.name : ''} ${getItemType(it)}`.toLowerCase();
          return hay.includes(q);
        })
      : [];

    return `
      <div class="th-card">
        <h2 class="th-h2">🔍 Search — ${esc(st.team.name)}</h2>
        <p class="th-sub">Search any team candidate (by Admission No. / Name) or any ${activeWing} program</p>

        <div class="th-filters">
          <input id="thGlobalSearch" class="th-inp" type="text" value="${esc(ui.searchQuery)}"
            placeholder="Type Admission No., Student Name, or Program Code / Name..." style="flex:1;min-width:230px;" />
          <button type="button" class="th-btn ${ui.searchMode === 'all' ? 'primary' : ''}" data-smode="all">All</button>
          <button type="button" class="th-btn ${ui.searchMode === 'students' ? 'primary' : ''}" data-smode="students">Students</button>
          <button type="button" class="th-btn ${ui.searchMode === 'programs' ? 'primary' : ''}" data-smode="programs">Programs</button>
        </div>

        ${(ui.searchMode === 'all' || ui.searchMode === 'students') ? `
          <div style="margin-top:14px;">
            <div style="font-size:13px;font-weight:900;margin-bottom:8px;">
              👤 Team Candidates ${q ? `(${matchedStudents.length} found)` : `(Showing first ${matchedStudents.length})`}
            </div>
            ${matchedStudents.length === 0
              ? `<div style="font-size:12.5px;opacity:0.7;padding:12px 0;">No team students matched "${esc(ui.searchQuery)}".</div>`
              : matchedStudents.slice(0, 40).map(s => {
                  const wingRegs = s.regs.filter(x => (x.item.wing || 'Arts') === activeWing);
                  const myRes = st.wingPublishedResults.filter(r => String(r.participant_id) === String(s.p.id));
                  return `
                    <div class="th-item-reg-row" style="${s.incomplete ? 'border-left:4px solid #dc2626;' : ''}">
                      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
                        <div>
                          <span class="th-badge th-b-blue">#${esc(getStudentCode(s.p))}</span>
                          <strong style="font-size:14px;margin-left:5px;">${esc(s.p.name)}</strong>
                          ${s.cat ? `<span class="th-badge th-b-slate" style="margin-left:5px;">${esc(s.cat.name)}</span>` : ''}
                        </div>
                        <div style="display:flex;gap:5px;flex-wrap:wrap;">
                          ${isSports
                            ? `<span class="th-badge th-b-green">⚽ Sports: ${s.sports}</span>`
                            : `<span class="th-badge th-b-blue">🎭 Stage: ${s.artsStage}</span>
                               <span class="th-badge th-b-amber">✍️ NS: ${s.artsNonStage}</span>`
                          }
                          <span class="th-badge ${s.incomplete ? 'th-b-red' : 'th-b-green'}">
                            ${s.incomplete ? '🔴 Incomplete' : '✅ Complete'}
                          </span>
                        </div>
                      </div>
                      ${wingRegs.length > 0 ? `
                        <div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:8px;">
                          ${wingRegs.map(x => `
                            <span class="th-badge th-b-slate">
                              ${esc(x.item.name)}${x.reg.item_title ? ` — “${esc(x.reg.item_title)}”` : ''}
                            </span>
                          `).join('')}
                        </div>
                      ` : `<div style="font-size:11.5px;opacity:0.65;margin-top:6px;">No ${activeWing} programs registered yet.</div>`}
                      ${myRes.length > 0 ? `
                        <div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:7px;">
                          ${myRes.map(r => {
                            const it = st.itemsById[String(r.item_id)];
                            return `<span class="th-badge th-b-green">🏆 ${esc(it ? it.name : '')}: ${esc(r.position || '')} (+${fmtNum(r.points)} pts)</span>`;
                          }).join('')}
                        </div>
                      ` : ''}
                    </div>
                  `;
                }).join('')
            }
          </div>
        ` : ''}

        ${(ui.searchMode === 'all' || ui.searchMode === 'programs') && q ? `
          <div style="margin-top:18px;">
            <div style="font-size:13px;font-weight:900;margin-bottom:8px;">📋 ${activeWing} Programs (${matchedPrograms.length} found)</div>
            ${matchedPrograms.length === 0
              ? `<div style="font-size:12.5px;opacity:0.7;">No programs matched "${esc(ui.searchQuery)}".</div>`
              : matchedPrograms.slice(0, 30).map(it => {
                  const cat = st.catsById[String(it.category_id)];
                  const regs = myRegs.filter(r => String(r.item_id) === String(it.id));
                  const editable = isItemEditableByTeam(it, st.team);
                  return `
                    <div class="th-item-reg-row">
                      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
                        <div>
                          ${it.item_code ? `<span class="th-badge th-b-blue">${esc(it.item_code)}</span>` : ''}
                          <strong style="font-size:14px;margin-left:4px;">${esc(it.name)}</strong>
                          ${cat ? `<span class="th-badge th-b-slate" style="margin-left:4px;">${esc(cat.name)}</span>` : ''}
                          <span class="th-badge th-b-purple" style="margin-left:4px;">${esc(getItemType(it))}</span>
                        </div>
                        <span class="th-badge ${editable ? 'th-b-green' : 'th-b-red'}">${editable ? '🔓 Open' : '🔒 Locked'}</span>
                      </div>
                      <div style="font-size:12px;margin-top:7px;">
                        ${regs.length === 0
                          ? `<span style="opacity:0.65;">No candidate from ${esc(st.team.name)} registered yet.</span>`
                          : regs.map(r => {
                              const p = st.partsById[String(r.participant_id)];
                              return `<span class="th-badge th-b-green" style="margin-right:5px;">👤 ${p ? esc(p.name) + ' (#' + esc(getStudentCode(p)) + ')' : esc(st.team.name)}</span>`;
                            }).join('')
                        }
                      </div>
                    </div>
                  `;
                }).join('')
            }
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderMyDashboardView() {
    const stuStats = computeStudentStats();
    const stuList = Object.values(stuStats);
    const myRegs = getMyTeamRegistrations();
    const reqRegs = getMyRequiredItemRegs();
    const pendingReq = reqRegs.filter(r => !String(r.item_title || '').trim()).length;
    const incompleteCnt = stuList.filter(s => s.incomplete).length;
    const standings = computePublishedTeamStandings();
    const myStand = standings.find(s => String(s.team.id) === String(st.team.id));
    const myPubRes = st.wingPublishedResults.filter(r => {
      const p = st.partsById[String(r.participant_id)];
      return String(r.team_id || (p && p.team_id) || '') === String(st.team.id);
    });

    const medals = ['🥇', '🥈', '🥉'];

    return `
      ${pendingReq > 0 ? `
        <div style="margin-bottom:14px;padding:12px 15px;border-radius:14px;background:#fffbeb;border:1.5px solid #fcd34d;color:#92400e;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;font-size:12.5px;font-weight:800;">
          <span>🎵 ${pendingReq} Song / Speech Topic submission${pendingReq > 1 ? 's are' : ' is'} pending for Judging Sheets!</span>
          <button type="button" class="th-btn primary" data-goto-itemreg="1">Open Item Registration →</button>
        </div>
      ` : ''}

      <div class="th-kpi-grid">
        <div class="th-kpi">
          <div class="th-kpi-lbl">Published Rank &amp; Points</div>
          <div class="th-kpi-val" style="color:${isSports ? '#059669' : '#4f46e5'};">
            ${myStand ? fmtNum(myStand.points) : '0'} <span style="font-size:13px;opacity:0.65;">pts</span>
          </div>
          <div class="th-kpi-sub">${myStand && myStand.points > 0 ? `Rank ${medals[myStand.rank - 1] || ('#' + myStand.rank)} • 🥇${myStand.first} 🥈${myStand.second} 🥉${myStand.third}` : 'Official Published (P) only'}</div>
        </div>
        <div class="th-kpi">
          <div class="th-kpi-lbl">Team Students</div>
          <div class="th-kpi-val">${stuList.length}</div>
          <div class="th-kpi-sub">${st.categories.length} Categories</div>
        </div>
        <div class="th-kpi">
          <div class="th-kpi-lbl">${activeWing} Registrations</div>
          <div class="th-kpi-val">${myRegs.length}</div>
          <div class="th-kpi-sub">${reqRegs.length - pendingReq}/${reqRegs.length} Song/Topic submitted</div>
        </div>
        <div class="th-kpi" style="${incompleteCnt > 0 ? 'border-color:#fca5a5;background:rgba(254,242,242,0.55);' : ''}">
          <div class="th-kpi-lbl">Incomplete Students</div>
          <div class="th-kpi-val" style="color:${incompleteCnt > 0 ? '#dc2626' : '#059669'};">${incompleteCnt}</div>
          <div class="th-kpi-sub">${incompleteCnt > 0 ? 'Below required minimum' : 'All students compliant ✅'}</div>
        </div>
      </div>

      <div class="th-card">
        <h3 style="margin:0 0 10px;font-size:16px;font-weight:900;">📊 Category-wise Summary — ${esc(st.team.name)}</h3>
        <div class="th-table-wrap">
          <table class="th-table">
            <thead>
              <tr>
                <th>Category</th>
                <th style="text-align:center;">Students</th>
                <th style="text-align:center;">${activeWing} Entries</th>
                <th style="text-align:center;">Incomplete</th>
                <th style="text-align:center;">Published Points (P)</th>
              </tr>
            </thead>
            <tbody>
              ${st.categories.map(c => {
                const cStus = stuList.filter(s => String(s.p.category_id) === String(c.id));
                const cInc = cStus.filter(s => s.incomplete).length;
                const cRegs = myRegs.filter(r => {
                  const it = st.itemsById[String(r.item_id)];
                  return it && String(it.category_id) === String(c.id);
                }).length;
                const cPts = myStand ? (myStand.byCat[String(c.id)] || 0) : 0;
                return `
                  <tr>
                    <td style="font-weight:800;">${esc(c.name)} ${c.code ? `<span style="opacity:0.6;font-size:11px;">(${esc(c.code)})</span>` : ''}</td>
                    <td style="text-align:center;font-weight:700;">${cStus.length}</td>
                    <td style="text-align:center;font-weight:700;">${cRegs}</td>
                    <td style="text-align:center;">
                      <span class="th-badge ${cInc > 0 ? 'th-b-red' : 'th-b-green'}">${cInc}</span>
                    </td>
                    <td style="text-align:center;font-weight:900;color:${isSports ? '#059669' : '#4f46e5'};">${fmtNum(cPts)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="th-card">
        <h3 style="margin:0 0 10px;font-size:16px;font-weight:900;">🏆 Our Official Published Results (${myPubRes.length})</h3>
        ${myPubRes.length === 0
          ? `<div style="font-size:13px;opacity:0.7;">No published ${activeWing} results for ${esc(st.team.name)} yet.</div>`
          : `<div class="th-table-wrap">
               <table class="th-table">
                 <thead>
                   <tr>
                     <th>Program</th>
                     <th>Winner / Candidate</th>
                     <th style="text-align:center;">Position &amp; Grade</th>
                     <th style="text-align:center;">Points</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${myPubRes.map(r => {
                     const it = st.itemsById[String(r.item_id)];
                     const p = st.partsById[String(r.participant_id)];
                     const cat = it ? st.catsById[String(it.category_id)] : null;
                     return `
                       <tr>
                         <td>
                           <div style="font-weight:800;">${esc(it ? it.name : 'Program')}</div>
                           <div style="font-size:11px;opacity:0.7;">${cat ? esc(cat.name) : ''}</div>
                         </td>
                         <td style="font-weight:700;">${p ? `${esc(p.name)} (#${esc(getStudentCode(p))})` : esc(st.team.name)}</td>
                         <td style="text-align:center;">
                           <span class="th-badge th-b-blue">${esc(r.position || '')}${r.grade && r.grade !== 'None' ? ' • ' + esc(r.grade) : ''}</span>
                         </td>
                         <td style="text-align:center;font-weight:900;color:#059669;">+${fmtNum(r.points)}</td>
                       </tr>
                     `;
                   }).join('')}
                 </tbody>
               </table>
             </div>`
        }
      </div>
    `;
  }

  function renderViewOtherTeamsView() {
    const standings = computePublishedTeamStandings();
    const medals = ['🥇', '🥈', '🥉'];
    const selectedTeam = ui.otherTeamSelectedId ? st.teamsById[ui.otherTeamSelectedId] : null;

    let detailHtml = '';
    if (selectedTeam) {
      const tRes = st.wingPublishedResults.filter(r => {
        const p = st.partsById[String(r.participant_id)];
        return String(r.team_id || (p && p.team_id) || '') === String(selectedTeam.id);
      });
      detailHtml = `
        <div class="th-card" style="border-color:#93c5fd;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
            <div>
              <h3 style="margin:0;font-size:16px;font-weight:900;">🏅 ${esc(selectedTeam.name)} — Published ${activeWing} Winners (${tRes.length})</h3>
              <p class="th-sub">Showing Official Published (P) results only</p>
            </div>
            <button type="button" id="thCloseOtherDetail" class="th-btn">✕ Close</button>
          </div>
          ${tRes.length === 0
            ? `<div style="font-size:12.5px;opacity:0.7;">No published ${activeWing} results yet for ${esc(selectedTeam.name)}.</div>`
            : `<div class="th-table-wrap">
                 <table class="th-table">
                   <thead>
                     <tr><th>Program</th><th>Winner</th><th style="text-align:center;">Prize</th><th style="text-align:center;">Points</th></tr>
                   </thead>
                   <tbody>
                     ${tRes.map(r => {
                       const it = st.itemsById[String(r.item_id)];
                       const p = st.partsById[String(r.participant_id)];
                       return `
                         <tr>
                           <td style="font-weight:800;">${esc(it ? it.name : 'Program')}</td>
                           <td>${p ? `${esc(p.name)} (#${esc(getStudentCode(p))})` : esc(selectedTeam.name)}</td>
                           <td style="text-align:center;"><span class="th-badge th-b-blue">${esc(r.position || '')}${r.grade && r.grade !== 'None' ? ' • ' + esc(r.grade) : ''}</span></td>
                           <td style="text-align:center;font-weight:900;color:#059669;">+${fmtNum(r.points)}</td>
                         </tr>
                       `;
                     }).join('')}
                   </tbody>
                 </table>
               </div>`
          }
        </div>
      `;
    }

    return `
      <div class="th-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;">
          <div>
            <h2 class="th-h2">🌐 View Other Teams — Official Published Standings</h2>
            <p class="th-sub">Compare all teams' Published (P) ${activeWing} points &amp; category breakdown. Click any team to view their published winners.</p>
          </div>
          <button type="button" class="th-btn primary" data-th-sync="1">🔄 Sync</button>
        </div>

        <div class="th-table-wrap">
          <table class="th-table">
            <thead>
              <tr>
                <th style="text-align:center;">Rank</th>
                <th>Team</th>
                <th style="text-align:center;">🥇 1st</th>
                <th style="text-align:center;">🥈 2nd</th>
                <th style="text-align:center;">🥉 3rd</th>
                ${st.categories.map(c => `<th style="text-align:center;">${esc(c.code || c.name)}</th>`).join('')}
                <th style="text-align:center;">Total (P)</th>
                <th style="text-align:center;">View</th>
              </tr>
            </thead>
            <tbody>
              ${standings.map(s => {
                const isMe = String(s.team.id) === String(st.team.id);
                return `
                  <tr style="${isMe ? 'background:rgba(79,70,229,0.08);' : ''}">
                    <td style="text-align:center;font-weight:900;font-size:15px;">${medals[s.rank - 1] || ('#' + s.rank)}</td>
                    <td>
                      <div style="font-weight:900;">
                        ${esc(s.team.name)}
                        ${isMe ? `<span class="th-badge th-b-blue" style="margin-left:5px;">Your Team</span>` : ''}
                      </div>
                      <div style="font-size:11px;opacity:0.68;">Code: ${esc(s.team.code || '-')}</div>
                    </td>
                    <td style="text-align:center;font-weight:700;">${s.first}</td>
                    <td style="text-align:center;font-weight:700;">${s.second}</td>
                    <td style="text-align:center;font-weight:700;">${s.third}</td>
                    ${st.categories.map(c => `<td style="text-align:center;font-weight:700;">${fmtNum(s.byCat[String(c.id)] || 0)}</td>`).join('')}
                    <td style="text-align:center;font-weight:900;font-size:16px;color:${isSports ? '#059669' : '#4f46e5'};">${fmtNum(s.points)}</td>
                    <td style="text-align:center;">
                      <button type="button" class="th-btn" data-inspect-team="${esc(s.team.id)}">Winners</button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
      ${detailHtml}
    `;
  }

  // =========================================================
  // 5. PRINT ITEM LIST & SWAP CANDIDATE
  // =========================================================
  function printTeamItemList() {
    const source = ui.itemRegShowAll ? getMyTeamRegistrations() : getMyRequiredItemRegs();
    const myRegs = source
      .map(r => ({
        reg: r,
        item: st.itemsById[String(r.item_id)],
        part: st.partsById[String(r.participant_id)],
        cat: st.itemsById[String(r.item_id)] ? st.catsById[String(st.itemsById[String(r.item_id)].category_id)] : null
      }))
      .filter(x => x.item)
      .sort((a, b) => String(a.item.name).localeCompare(String(b.item.name)));

    const w = window.open('', '_blank');
    w.document.write(`
      <html><head><title>${esc(st.team.name)} — ${activeWing} Item Registration List</title>
      <style>
        body { font-family: system-ui, sans-serif; padding: 24px; color: #0f172a; }
        table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 12.5px; }
        th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
        th { background: #f1f5f9; }
      </style></head>
      <body>
        <h2 style="margin:0;">${esc(st.team.name)} (${esc(st.team.code || '')}) — ${activeWing} Item Registration Sheet</h2>
        <p style="margin:4px 0 12px;font-size:12px;color:#475569;">Generated ${new Date().toLocaleString('en-IN')}</p>
        <table>
          <thead>
            <tr><th>#</th><th>Code</th><th>Program</th><th>Category</th><th>Admission No</th><th>Candidate</th><th>Song / Poem / Topic</th><th>Details</th></tr>
          </thead>
          <tbody>
            ${myRegs.map((x, i) => `
              <tr>
                <td>${i + 1}</td>
                <td>${esc(x.item.item_code || '—')}</td>
                <td><strong>${esc(x.item.name)}</strong></td>
                <td>${esc(x.cat ? x.cat.name : '—')}</td>
                <td>${x.part ? esc(getStudentCode(x.part)) : '—'}</td>
                <td>${x.part ? esc(x.part.name) : esc(st.team.name)}</td>
                <td>${esc(x.reg.item_title || '')}</td>
                <td>${esc(x.reg.item_details || '')}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        <script>window.onload=function(){setTimeout(function(){window.print();},300);}<\/script>
      </body></html>
    `);
    w.document.close();
  }

  function validateSwapCandidate(rawCode, reg) {
    const code = String(rawCode || '').trim().toLowerCase();
    if (!code) return { ok: false, msg: 'Enter replacement student Admission No.' };

    const item = st.itemsById[String(reg.item_id)];
    const student = st.partsByCode[code];
    if (!student) return { ok: false, msg: `❌ Admission No "${rawCode.trim()}" not found!` };
    if (String(student.team_id) !== String(st.team.id)) {
      return { ok: false, msg: `🚫 ${student.name} belongs to another team!` };
    }
    if (String(student.id) === String(reg.participant_id)) {
      return { ok: false, msg: '⚠️ Select a different student to replace the current candidate.' };
    }
    if (!isOpenCategoryItem(item) && item.category_id && String(student.category_id) !== String(item.category_id)) {
      const iCat = st.catsById[String(item.category_id)];
      const sCat = st.catsById[String(student.category_id)];
      return { ok: false, msg: `🚫 Category mismatch! ${student.name} (${sCat ? sCat.name : '?'}) ≠ ${iCat ? iCat.name : 'Required'}` };
    }
    const alreadyIn = st.allRegistrations.some(r =>
      String(r.item_id) === String(item.id) && String(r.participant_id) === String(student.id)
    );
    if (alreadyIn) return { ok: false, msg: `⚠️ ${student.name} is already registered for "${item.name}"!` };

    const stats = computeStudentStats();
    const s = stats[String(student.id)];
    if (s) {
      const lim = s.limits;
      if (isSports) {
        if (lim.maxSports > 0 && s.sports >= lim.maxSports) {
          return { ok: false, msg: `🚫 Limit exceeded! ${student.name} already has ${s.sports}/${lim.maxSports} Sports items.` };
        }
      } else {
        if (item.stage_type === 'Non-Stage') {
          if (lim.maxNonStage > 0 && s.artsNonStage >= lim.maxNonStage) {
            return { ok: false, msg: `🚫 Limit exceeded! ${student.name} already has ${s.artsNonStage}/${lim.maxNonStage} Non-Stage items.` };
          }
        } else if (lim.maxStage > 0 && s.artsStage >= lim.maxStage) {
          return { ok: false, msg: `🚫 Limit exceeded! ${student.name} already has ${s.artsStage}/${lim.maxStage} Stage items.` };
        }
        if (lim.maxTotal > 0 && s.artsTotal >= lim.maxTotal) {
          return { ok: false, msg: `🚫 Total limit exceeded! ${student.name} already has ${s.artsTotal}/${lim.maxTotal} Arts items.` };
        }
      }
    }

    return { ok: true, student, msg: `✅ Ready to assign: ${student.name} (#${getStudentCode(student)})` };
  }

  async function executeCandidateSwap(regId, rawCode, reason) {
    const reg = st.allRegistrations.find(r => String(r.id) === String(regId));
    if (!reg) throw new Error('Registration not found.');
    const item = st.itemsById[String(reg.item_id)];
    if (!isItemEditableByTeam(item, st.team)) {
      throw new Error(`"${item.name}" is locked by Admin.`);
    }

    const check = validateSwapCandidate(rawCode, reg);
    if (!check.ok) throw new Error(check.msg);

    const oldPart = st.partsById[String(reg.participant_id)];
    const newPart = check.student;

    const { error: updErr } = await db
      .from('registrations')
      .update({ participant_id: newPart.id })
      .eq('id', reg.id);

    if (updErr) {
      const { error: delErr } = await db.from('registrations').delete().eq('id', reg.id);
      if (delErr) throw delErr;
      const { error: insErr } = await db.from('registrations').insert({
        item_id: item.id,
        participant_id: newPart.id,
        team_id: st.team.id,
        wing: item.wing || activeWing,
        item_title: reg.item_title || '',
        item_details: reg.item_details || ''
      });
      if (insErr) throw insErr;
    }

    try {
      await db.from('candidate_changes').insert({
        wing: activeWing,
        team_id: String(st.team.id),
        item_id: String(item.id),
        old_participant_id: oldPart ? String(oldPart.id) : '',
        old_participant_name: oldPart ? `${oldPart.name} (#${getStudentCode(oldPart)})` : '—',
        new_participant_id: String(newPart.id),
        new_participant_name: `${newPart.name} (#${getStudentCode(newPart)})`,
        reason: String(reason || '').trim() || 'Candidate Replacement'
      });
    } catch (_) {}

    ui.activeSwapRegId = '';
    notify(`✅ Candidate changed to ${newPart.name} for "${item.name}"!`);
    await loadTeamHubData(true);
  }

  // =========================================================
  // 6. MOUNT SIDEBAR SHELL (Handles Flat & Nested Native Dashboards)
  // =========================================================
  function collectNativeDashboardNodes() {
    const skipIds = new Set(['festWingSwitcherBar', 'racTeamBanner', 'srTeamStudio', 'thAppRoot', 'toast']);
    const collected = [];

    Array.from(document.body.children).forEach(el => {
      if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'HEADER') return;
      if (skipIds.has(el.id)) return;

      const hasPwd = Boolean(el.querySelector && el.querySelector('input[type="password"]'));
      if (!hasPwd) {
        collected.push(el);
      } else {
        // If an outer wrapper contains both login and dashboard, extract only the non-login siblings
        Array.from(el.children).forEach(child => {
          if (child.tagName === 'SCRIPT' || child.tagName === 'STYLE' || child.tagName === 'HEADER') return;
          if (skipIds.has(child.id)) return;
          if (child.querySelector && child.querySelector('input[type="password"]')) return;
          collected.push(child);
        });
      }
    });

    return collected;
  }

  function ensureShellStructure() {
    let root = document.getElementById('thAppRoot');
    if (root) return root;

    const nativeNodes = collectNativeDashboardNodes();

    root = document.createElement('div');
    root.id = 'thAppRoot';
    root.innerHTML = `
      <div class="th-shell">
        <aside class="th-sidebar" id="thSidebar"></aside>
        <div class="th-main">
          <div id="thBannerSlot"></div>
          <div id="thProgRegMount"></div>
          <div id="thDynamicView"></div>
          <div id="thNativeMount" style="display:none;"></div>
        </div>
      </div>
    `;

    const header = document.querySelector('header') || document.getElementById('festWingSwitcherBar');
    if (header && header.parentNode) header.parentNode.insertBefore(root, header.nextSibling);
    else document.body.appendChild(root);

    const nativeMount = document.getElementById('thNativeMount');
    nativeNodes.forEach(n => nativeMount.appendChild(n));

    st.mounted = true;

    // Wake up companion modules (smart-registration.js, schedule-manager.js, portal-explorer.js)
    setTimeout(() => {
      if (root) root.dataset.thReady = String(Date.now());
    }, 180);
    setTimeout(() => {
      if (root) root.dataset.thReady = String(Date.now());
    }, 650);

    return root;
  }

  function adoptSharedWidgets() {
    const bannerSlot = document.getElementById('thBannerSlot');
    const racBanner = document.getElementById('racTeamBanner');
    if (bannerSlot && racBanner && racBanner.parentElement !== bannerSlot) {
      bannerSlot.appendChild(racBanner);
    }

    const progMount = document.getElementById('thProgRegMount');
    const srStudio = document.getElementById('srTeamStudio');
    if (progMount && srStudio && srStudio.parentElement !== progMount) {
      progMount.appendChild(srStudio);
    }
  }

  function mountAndRenderHub() {
    if (!st.team || isLoginScreenVisible()) return;
    ensureShellStructure();
    adoptSharedWidgets();

    const sidebar = document.getElementById('thSidebar');
    const progMount = document.getElementById('thProgRegMount');
    const dynView = document.getElementById('thDynamicView');
    const nativeMount = document.getElementById('thNativeMount');

    const myRegsCount = getMyTeamRegistrations().length;
    const myStusCount = getMyTeamStudents().length;
    const reqRegs = getMyRequiredItemRegs();
    const pendingReq = reqRegs.filter(r => !String(r.item_title || '').trim()).length;

    const badges = {
      'program-reg': { val: myRegsCount, warn: false },
      'item-reg': pendingReq > 0 ? { val: `${pendingReq}!`, warn: true } : (reqRegs.length > 0 ? { val: reqRegs.length, warn: false } : null),
      'participants': { val: myStusCount, warn: false }
    };

    sidebar.innerHTML = `
      <div class="th-brand-box">
        <div class="th-team-avatar">👥</div>
        <div>
          <div class="th-team-title">Team: <span class="th-team-name-hl">${esc(st.team.name)}</span></div>
          <div class="th-team-sub">${wingIcon} ${activeWing} Mode • Code: ${esc(st.team.code || '-')}</div>
        </div>
      </div>
      <nav class="th-nav-list" aria-label="Team Portal Menu">
        ${NAV_ITEMS.map(item => {
          const b = badges[item.id];
          return `
            <button type="button" class="th-nav-btn ${ui.tab === item.id ? 'active' : ''}" data-th-nav="${item.id}">
              <span class="th-nav-ico">${item.icon}</span>
              <span>${item.label}</span>
              ${b ? `<span class="th-nav-badge ${b.warn ? 'warn' : ''}">${b.val}</span>` : ''}
            </button>
          `;
        }).join('')}
        <button type="button" class="th-nav-btn logout" id="thLogoutBtn">
          <span class="th-nav-ico">🚪</span>
          <span>Logout</span>
        </button>
      </nav>
    `;

    progMount.style.display = ui.tab === 'program-reg' ? 'block' : 'none';
    nativeMount.style.display = ui.tab === 'participants' ? 'block' : 'none';
    dynView.style.display = (ui.tab !== 'program-reg' && ui.tab !== 'participants') ? 'block' : 'none';

    if (ui.tab === 'item-reg') dynView.innerHTML = renderItemRegistrationView();
    else if (ui.tab === 'change-cand') dynView.innerHTML = renderChangeCandidateView();
    else if (ui.tab === 'search') dynView.innerHTML = renderSearchView();
    else if (ui.tab === 'dashboard') dynView.innerHTML = renderMyDashboardView();
    else if (ui.tab === 'other-teams') dynView.innerHTML = renderViewOtherTeamsView();
    else dynView.innerHTML = '';

    bindHubEvents();
  }

  function bindLiveInput(id, setter) {
    const el = document.getElementById(id);
    if (!el) return;
    el.oninput = e => {
      setter(e.target.value);
      mountAndRenderHub();
      const fresh = document.getElementById(id);
      if (fresh) {
        fresh.focus();
        fresh.setSelectionRange(fresh.value.length, fresh.value.length);
      }
    };
  }

  function bindHubEvents() {
    document.querySelectorAll('[data-th-nav]').forEach(btn => {
      btn.onclick = () => {
        ui.tab = btn.dataset.thNav;
        mountAndRenderHub();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      };
    });

    document.querySelector('[data-goto-itemreg]')?.addEventListener('click', () => {
      ui.tab = 'item-reg';
      mountAndRenderHub();
    });

    document.getElementById('thLogoutBtn')?.addEventListener('click', () => {
      try {
        sessionStorage.removeItem('rac_active_team_id');
        Object.keys(sessionStorage).forEach(k => { if (!['fest_active_wing', 'fest_dark_mode'].includes(k)) sessionStorage.removeItem(k); });
      } catch (_) {}
      window.location.reload();
    });

    document.querySelectorAll('[data-th-sync]').forEach(btn => {
      btn.onclick = () => loadTeamHubData(false);
    });

    document.getElementById('thPrintItemListBtn')?.addEventListener('click', printTeamItemList);
    bindLiveInput('thItemRegSearch', v => { ui.itemRegSearch = v; });
    document.getElementById('thItemRegCat')?.addEventListener('change', e => { ui.itemRegCat = e.target.value; mountAndRenderHub(); });
    document.getElementById('thItemRegPendingChk')?.addEventListener('change', e => { ui.itemRegOnlyPending = e.target.checked; mountAndRenderHub(); });
    document.getElementById('thItemRegAllChk')?.addEventListener('change', e => { ui.itemRegShowAll = e.target.checked; mountAndRenderHub(); });

    document.querySelectorAll('[data-ir-save]').forEach(btn => {
      btn.onclick = async () => {
        const regId = btn.dataset.irSave;
        const title = (document.querySelector(`[data-ir-title="${regId}"]`)?.value || '').trim();
        const details = (document.querySelector(`[data-ir-details="${regId}"]`)?.value || '').trim();
        btn.disabled = true;
        btn.textContent = 'Saving...';
        try {
          const { error } = await db
            .from('registrations')
            .update({ item_title: title, item_details: details })
            .eq('id', regId);
          if (error) throw error;
          const reg = st.allRegistrations.find(r => String(r.id) === String(regId));
          if (reg) { reg.item_title = title; reg.item_details = details; }
          notify('✅ Item details saved for Judging Sheet!');
          mountAndRenderHub();
        } catch (err) {
          notify('Error saving item details: ' + err.message, true);
          btn.disabled = false;
          btn.textContent = '💾 Save';
        }
      };
    });

    bindLiveInput('thChgSearch', v => { ui.changeSearch = v; });
    document.getElementById('thChgCat')?.addEventListener('change', e => { ui.changeCat = e.target.value; mountAndRenderHub(); });
    document.getElementById('thChgEditChk')?.addEventListener('change', e => { ui.changeOnlyEditable = e.target.checked; mountAndRenderHub(); });

    document.querySelectorAll('[data-open-swap]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.openSwap;
        ui.activeSwapRegId = ui.activeSwapRegId === id ? '' : id;
        mountAndRenderHub();
      };
    });

    const swapCodeInp = document.getElementById('thSwapCode');
    const swapSel = document.getElementById('thSwapSelect');
    const swapPreview = document.getElementById('thSwapPreview');
    const swapConfirmBtn = document.getElementById('thSwapConfirm');

    if (swapCodeInp && swapConfirmBtn) {
      const reg = st.allRegistrations.find(r => String(r.id) === String(swapConfirmBtn.dataset.confirmSwap));
      const runPreview = () => {
        if (!reg || !swapPreview) return;
        const check = validateSwapCandidate(swapCodeInp.value, reg);
        swapPreview.style.color = check.ok ? '#047857' : '#b91c1c';
        swapPreview.textContent = swapCodeInp.value.trim() ? check.msg : '';
      };
      swapCodeInp.addEventListener('input', runPreview);
      if (swapSel) {
        swapSel.addEventListener('change', () => {
          if (swapSel.value) {
            swapCodeInp.value = swapSel.value;
            runPreview();
          }
        });
      }
      document.getElementById('thSwapCancel')?.addEventListener('click', () => {
        ui.activeSwapRegId = '';
        mountAndRenderHub();
      });
      swapConfirmBtn.onclick = async () => {
        const reason = document.getElementById('thSwapReason')?.value || '';
        swapConfirmBtn.disabled = true;
        swapConfirmBtn.textContent = 'Updating...';
        try {
          await executeCandidateSwap(swapConfirmBtn.dataset.confirmSwap, swapCodeInp.value, reason);
        } catch (err) {
          notify(err.message, true);
          swapConfirmBtn.disabled = false;
          swapConfirmBtn.textContent = '✅ Confirm Candidate Change';
        }
      };
    }

    bindLiveInput('thGlobalSearch', v => { ui.searchQuery = v; });
    document.querySelectorAll('[data-smode]').forEach(btn => {
      btn.onclick = () => { ui.searchMode = btn.dataset.smode; mountAndRenderHub(); };
    });

    document.querySelectorAll('[data-inspect-team]').forEach(btn => {
      btn.onclick = () => {
        ui.otherTeamSelectedId = btn.dataset.inspectTeam;
        mountAndRenderHub();
      };
    });
    document.getElementById('thCloseOtherDetail')?.addEventListener('click', () => {
      ui.otherTeamSelectedId = '';
      mountAndRenderHub();
    });
  }

  // =========================================================
  // 7. BOOTSTRAP & RELIABLE POST-LOGIN ACTIVATION
  // =========================================================
  function tryActivateTeamHub() {
    if (st.mounted || isLoginScreenVisible()) return;
    if (st.teams.length > 0) {
      const found = detectTeam();
      if (found) {
        st.team = found;
        window.__FP_ACTIVE_TEAM_ID = String(found.id);
        try { sessionStorage.setItem('rac_active_team_id', String(found.id)); } catch (_) {}
        mountAndRenderHub();
        return;
      }
    }
    loadTeamHubData(true);
  }

  function boot() {
    injectStyles();
    loadTeamHubData(true);

    // React immediately when config.js spy captures team login
    window.addEventListener('fp:team-detected', () => {
      setTimeout(tryActivateTeamHub, 120);
      setTimeout(() => loadTeamHubData(true), 350);
    });

    // React to DOM changes when login screen hides and dashboard appears
    let timer = null;
    const obs = new MutationObserver(() => {
      if (st.mounted) {
        adoptSharedWidgets();
        return;
      }
      if (isLoginScreenVisible()) return;
      clearTimeout(timer);
      timer = setTimeout(tryActivateTeamHub, 180);
    });
    if (document.body) {
      obs.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'style']
      });
    }

    // Short safety poll until mounted (stops automatically once mounted)
    const poll = setInterval(() => {
      if (st.mounted) { clearInterval(poll); return; }
      if (!isLoginScreenVisible()) tryActivateTeamHub();
    }, 600);
    setTimeout(() => clearInterval(poll), 25000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();