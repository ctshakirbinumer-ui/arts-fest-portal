// smart-registration.js - Wing-Separated Category Limits (Arts vs Sports), Slot-based Admission No. Registration,
// Real-time Student Counts, Strict Validation & Admin Red-Alert Monitor
(function () {
  const path = window.location.pathname.toLowerCase();
  const isAdmin = path.includes('admin');
  const isTeamPortal = path.includes('team-portal');
  if (!isAdmin && !isTeamPortal) return;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSportsWing = activeWing === 'Sports';
  const wingIcon = isSportsWing ? '⚽' : '🎨';

  const state = {
    teams: [],
    categories: [],
    allItems: [],
    participants: [],
    allRegistrations: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    partsById: {},
    partsByCode: {},
    activeTeamId: '',
    loading: false
  };

  const ui = {
    catFilter: '',
    stageFilter: '',
    itemFilter: '',
    itemSearch: '',
    stuSearch: '',
    focusedSlotInputId: '',
    adminTeamFilter: '',
    adminCatFilter: '',
    adminStatusFilter: 'all', // all | incomplete | complete | over
    adminStuSearch: '',
    adminSlotTeamId: ''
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

  function getStudentCode(p) {
    if (!p) return '';
    return String(p.admission_no || p.chest_no || '').trim();
  }

  function getItemMaxSlots(item) {
    if (!item) return 1;
    const n = Number(
      item.max_per_team ?? item.max_entries ?? item.max_participants ?? item.max_limit ?? 1
    );
    return Number.isFinite(n) && n >= 1 ? Math.min(30, Math.floor(n)) : 1;
  }

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || 'Individual'
    ).trim() || 'Individual';
  }

  function isOpenCategoryItem(item) {
    if (!item) return false;
    const t = getItemType(item);
    if (/general|kulliy|kuliy|ജനറൽ|ജനറല്|കുല്ലിയ/i.test(t)) return true;
    const cat = state.catsById[String(item.category_id)];
    const catTxt = `${cat ? cat.name : ''} ${cat ? cat.code : ''}`;
    if (/\bgeneral\b|kulliy|kuliy|ജനറൽ|ജനറല്|കുല്ലിയ/i.test(catTxt)) return true;
    return false;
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
      allowedItems
    };
  }

  function isItemEditableByTeam(item, team) {
    if (isAdmin) return true;
    if (!item || !team) return false;
    const acc = getTeamAccess(team);
    if (acc.allowedItems.includes(String(item.id))) return true;
    const st = item.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage';
    return st === 'Non-Stage' ? acc.nonStage : acc.stage;
  }

  // =========================================================
  // 1. FETCH INTERCEPTOR (Attach max_per_team on Admin Item Create)
  // =========================================================
  const prevFetch = window.fetch.bind(window);

  async function restGet(endpoint) {
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    if (!baseUrl || !apiKey) return [];
    const res = await prevFetch(`${baseUrl}/rest/v1/${endpoint}`, {
      headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey }
    });
    return res.ok ? res.json() : [];
  }

  window.fetch = async function (input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    if (isAdmin && method === 'POST' && rawUrl.includes('/rest/v1/items') && init && typeof init.body === 'string') {
      try {
        const slotsVal = Math.max(1, parseInt(document.getElementById('srNewItemSlots')?.value, 10) || 1);
        const body = JSON.parse(init.body);
        if (Array.isArray(body)) {
          body.forEach(r => { if (r && r.max_per_team === undefined) r.max_per_team = slotsVal; });
        } else if (body && typeof body === 'object' && body.max_per_team === undefined) {
          body.max_per_team = slotsVal;
        }
        init = Object.assign({}, init, { body: JSON.stringify(body) });
      } catch (_) {}
    }

    const res = await prevFetch(input, init);

    if (isTeamPortal && method === 'GET' && /\/rest\/v1\/teams(\?|$)/.test(rawUrl) && res.ok) {
      try {
        const cloned = res.clone();
        const data = await cloned.json();
        const t = Array.isArray(data) ? (data.length === 1 ? data[0] : null) : (data && data.id ? data : null);
        if (t && t.id) {
          state.activeTeamId = String(t.id);
          sessionStorage.setItem('rac_active_team_id', String(t.id));
          setTimeout(() => loadAllData(true), 350);
        }
      } catch (_) {}
    }

    if (res.ok && ['POST', 'PATCH', 'DELETE'].includes(method) &&
        /\/rest\/v1\/(teams|categories|items|participants|registrations)/.test(rawUrl)) {
      clearTimeout(window.__srReloadTimer);
      window.__srReloadTimer = setTimeout(() => loadAllData(true), 450);
    }

    return res;
  };

  // =========================================================
  // 2. STYLES
  // =========================================================
  function injectStyles() {
    if (document.getElementById('smartRegStyles')) return;
    const style = document.createElement('style');
    style.id = 'smartRegStyles';
    style.textContent = `
      .sr-panel {
        margin-top: 20px;
        padding: 20px;
        border-radius: 20px;
        border: 1px solid #e2e8f0;
        background: rgba(255, 255, 255, 0.96);
        box-shadow: 0 12px 30px -12px rgba(15, 23, 42, 0.08);
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      #srTeamStudio {
        max-width: 1180px;
        margin: 18px auto 26px;
      }
      body.fest-dark .sr-panel {
        background: rgba(15, 23, 42, 0.92);
        border-color: #334155;
        color: #f8fafc;
      }
      .sr-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 14px;
      }
      .sr-title {
        margin: 0;
        font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
        font-size: 18px;
        font-weight: 800;
        color: #0f172a;
      }
      body.fest-dark .sr-title { color: #f8fafc; }
      .sr-sub {
        margin: 2px 0 0;
        font-size: 12px;
        color: #64748b;
        font-weight: 500;
      }
      body.fest-dark .sr-sub { color: #94a3b8; }

      .sr-filters {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        padding: 12px 14px;
        border-radius: 14px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        margin-bottom: 14px;
        align-items: center;
      }
      body.fest-dark .sr-filters {
        background: rgba(30, 41, 59, 0.55);
        border-color: #334155;
      }
      .sr-inp, .sr-sel {
        border: 1.5px solid #cbd5e1 !important;
        border-radius: 10px !important;
        padding: 7px 11px !important;
        font-size: 12.5px !important;
        background: #ffffff !important;
        color: #0f172a !important;
        outline: none;
      }
      .sr-inp:focus, .sr-sel:focus {
        border-color: #4f46e5 !important;
        box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.12) !important;
      }
      body.fest-dark .sr-inp, body.fest-dark .sr-sel {
        background: #0f172a !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
      }

      .sr-btn {
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #1e293b;
        font-size: 12px;
        font-weight: 700;
        padding: 7px 13px;
        border-radius: 10px;
        cursor: pointer;
        transition: all 0.15s ease;
        white-space: nowrap;
      }
      .sr-btn:hover { border-color: #4f46e5; color: #4f46e5; }
      .sr-btn.primary {
        border: none;
        background: linear-gradient(135deg, #4f46e5, #6d28d9);
        color: #ffffff;
        box-shadow: 0 6px 14px -4px rgba(79, 70, 229, 0.35);
      }
      body[data-fest-wing="Sports"] .sr-btn.primary {
        background: linear-gradient(135deg, #059669, #0d9488);
        box-shadow: 0 6px 14px -4px rgba(5, 150, 105, 0.35);
      }
      .sr-btn.primary:hover { filter: brightness(1.08); color: #ffffff; }
      body.fest-dark .sr-btn:not(.primary) {
        background: #1e293b;
        border-color: #334155;
        color: #e2e8f0;
      }

      /* Two-Column Team Studio Layout */
      .sr-studio-grid {
        display: grid;
        grid-template-columns: 350px minmax(0, 1fr);
        gap: 16px;
        align-items: start;
      }
      @media (max-width: 960px) {
        .sr-studio-grid { grid-template-columns: 1fr; }
      }

      /* Left Panel: Category Student Directory with Live Counts */
      .sr-stu-box {
        border: 1px solid #e2e8f0;
        border-radius: 16px;
        background: #f8fafc;
        overflow: hidden;
        position: sticky;
        top: 66px;
      }
      body.fest-dark .sr-stu-box {
        background: rgba(30, 41, 59, 0.55);
        border-color: #334155;
      }
      .sr-stu-box-head {
        padding: 12px 14px;
        border-bottom: 1px solid #e2e8f0;
        background: #ffffff;
      }
      body.fest-dark .sr-stu-box-head {
        background: #0f172a;
        border-color: #334155;
      }
      .sr-stu-list {
        max-height: 68vh;
        overflow-y: auto;
        padding: 8px;
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      .sr-stu-row {
        padding: 9px 11px;
        border-radius: 12px;
        border: 1px solid #e2e8f0;
        background: #ffffff;
        cursor: pointer;
        transition: all 0.14s ease;
      }
      .sr-stu-row:hover {
        border-color: #6366f1;
        transform: translateY(-1px);
      }
      .sr-stu-row.incomplete {
        border-color: #fca5a5;
        border-left: 4px solid #dc2626;
        background: #fff5f5;
      }
      body.fest-dark .sr-stu-row {
        background: #0f172a;
        border-color: #334155;
      }
      body.fest-dark .sr-stu-row.incomplete {
        background: rgba(127, 29, 29, 0.25);
        border-color: rgba(248, 113, 113, 0.45);
        border-left: 4px solid #ef4444;
      }

      .sr-counts-row {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        margin-top: 6px;
      }
      .sr-cbadge {
        font-size: 10.5px;
        font-weight: 800;
        padding: 2px 7px;
        border-radius: 999px;
        white-space: nowrap;
      }
      .sr-cb-stage { background: #eef2ff; color: #3730a3; }
      .sr-cb-ns { background: #fef3c7; color: #92400e; }
      .sr-cb-sp { background: #ecfdf5; color: #065f46; }
      .sr-cb-tot { background: #0f172a; color: #ffffff; }
      .sr-cb-red { background: #fee2e2 !important; color: #b91c1c !important; border: 1px solid #fca5a5; }
      .sr-cb-warn { background: #ffedd5 !important; color: #c2410c !important; border: 1px solid #fdba74; }
      body.fest-dark .sr-cb-tot { background: #4f46e5; }

      /* Right Panel: Item Slot Cards */
      .sr-items-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
        gap: 13px;
      }
      .sr-item-card {
        border: 1.5px solid #e2e8f0;
        border-radius: 16px;
        background: #ffffff;
        padding: 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
        box-shadow: 0 4px 14px rgba(15, 23, 42, 0.04);
      }
      .sr-item-card.locked {
        opacity: 0.78;
        background: #f8fafc;
        border-style: dashed;
      }
      body.fest-dark .sr-item-card {
        background: #0f172a;
        border-color: #334155;
      }
      .sr-item-top {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 8px;
      }
      .sr-item-name {
        font-weight: 800;
        font-size: 14px;
        line-height: 1.3;
      }
      .sr-slot-row {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 8px 10px;
        border-radius: 12px;
        border: 1px solid #e2e8f0;
        background: #f8fafc;
      }
      .sr-slot-row.filled {
        background: #ecfdf5;
        border-color: #a7f3d0;
      }
      .sr-slot-row.err {
        background: #fef2f2;
        border-color: #fca5a5;
      }
      body.fest-dark .sr-slot-row {
        background: rgba(30, 41, 59, 0.55);
        border-color: #334155;
      }
      body.fest-dark .sr-slot-row.filled {
        background: rgba(6, 78, 59, 0.25);
        border-color: rgba(16, 185, 129, 0.45);
      }
      body.fest-dark .sr-slot-row.err {
        background: rgba(127, 29, 29, 0.28);
        border-color: rgba(248, 113, 113, 0.5);
      }
      .sr-slot-line {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .sr-slot-num {
        font-size: 10.5px;
        font-weight: 800;
        color: #64748b;
        min-width: 24px;
      }
      .sr-slot-input {
        width: 105px;
        border: 1.5px solid #cbd5e1 !important;
        border-radius: 8px !important;
        padding: 5px 8px !important;
        font-size: 12.5px !important;
        font-weight: 800 !important;
        background: #ffffff !important;
        color: #0f172a !important;
      }
      body.fest-dark .sr-slot-input {
        background: #0f172a !important;
        color: #f8fafc !important;
        border-color: #475569 !important;
      }
      .sr-slot-name {
        flex: 1;
        min-width: 0;
        font-size: 12px;
        font-weight: 700;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .sr-slot-act {
        border: none;
        border-radius: 8px;
        padding: 5px 9px;
        font-size: 11px;
        font-weight: 800;
        cursor: pointer;
        flex-shrink: 0;
      }
      .sr-slot-save { background: #059669; color: #ffffff; }
      .sr-slot-save:disabled { opacity: 0.45; cursor: not-allowed; }
      .sr-slot-del { background: #fee2e2; color: #b91c1c; }
      .sr-slot-err {
        font-size: 11px;
        font-weight: 700;
        color: #b91c1c;
        line-height: 1.35;
      }
      body.fest-dark .sr-slot-err { color: #fca5a5; }

      /* Admin Tables & Red Compliance Rows */
      .sr-table-wrap {
        width: 100%;
        overflow-x: auto;
        border-radius: 14px;
        border: 1px solid #e2e8f0;
      }
      body.fest-dark .sr-table-wrap { border-color: #334155; }
      .sr-table {
        width: 100%;
        border-collapse: separate;
        border-spacing: 0;
        font-size: 12.5px;
      }
      .sr-table th {
        background: #f1f5f9 !important;
        color: #334155 !important;
        font-size: 11px !important;
        font-weight: 800 !important;
        text-transform: uppercase;
        padding: 10px 11px !important;
        border-bottom: 1.5px solid #e2e8f0 !important;
        white-space: nowrap;
        text-align: left;
      }
      .sr-table th.num, .sr-table td.num { text-align: center; }
      .sr-table td {
        padding: 9px 11px !important;
        border-bottom: 1px solid #f1f5f9 !important;
        vertical-align: middle;
      }
      body.fest-dark .sr-table th { background: #1e293b !important; color: #cbd5e1 !important; border-color: #334155 !important; }
      body.fest-dark .sr-table td { border-color: rgba(51, 65, 85, 0.55) !important; }

      /* RED Highlight for Students Who Haven't Registered Required Programs */
      .sr-row-red {
        background-color: #fef2f2 !important;
      }
      .sr-row-red td:first-child {
        border-left: 4px solid #dc2626 !important;
      }
      .sr-row-red td {
        color: #991b1b;
      }
      body.fest-dark .sr-row-red {
        background-color: rgba(153, 27, 27, 0.28) !important;
      }
      body.fest-dark .sr-row-red td {
        color: #fecaca;
      }

      .sr-limit-inp {
        width: 72px !important;
        text-align: center;
        padding: 6px 8px !important;
        font-weight: 800 !important;
      }
      .sr-stat-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-bottom: 12px;
      }
      .sr-stat-chip {
        padding: 6px 12px;
        border-radius: 11px;
        font-size: 12px;
        font-weight: 800;
        border: 1px solid transparent;
        cursor: pointer;
      }
      .sr-slots-pill {
        border: 1px solid #bfdbfe;
        background: #eff6ff;
        color: #1d4ed8;
        font-size: 11px;
        font-weight: 800;
        padding: 3px 8px;
        border-radius: 999px;
        cursor: pointer;
        margin-right: 6px;
        white-space: nowrap;
      }
      .sr-slots-pill:hover { background: #2563eb; color: #ffffff; }
    `;
    document.head.appendChild(style);
  }

  // =========================================================
  // 3. LOAD ALL DATA
  // =========================================================
  async function loadAllData(silent = false) {
    if (state.loading) return;
    state.loading = true;
    try {
      const [teams, cats, items, parts, regs] = await Promise.all([
        restGet('teams?select=*&order=name.asc'),
        restGet('categories?select=*&order=name.asc'),
        restGet('items?select=*&wing=in.(Arts,Sports)&_all_wings=1&order=name.asc'),
        restGet('participants?select=*&order=chest_no.asc'),
        restGet('registrations?select=*&wing=in.(Arts,Sports)&_all_wings=1')
      ]);

      state.teams = Array.isArray(teams) ? teams : [];
      state.categories = Array.isArray(cats) ? cats : [];
      state.allItems = Array.isArray(items) ? items : [];
      state.participants = Array.isArray(parts) ? parts : [];
      state.allRegistrations = Array.isArray(regs) ? regs : [];

      state.teamsById = {};
      state.teams.forEach(t => { state.teamsById[String(t.id)] = t; });

      state.catsById = {};
      state.categories.forEach(c => { state.catsById[String(c.id)] = c; });

      state.itemsById = {};
      state.allItems.forEach(it => { state.itemsById[String(it.id)] = it; });

      state.partsById = {};
      state.partsByCode = {};
      state.participants.forEach(p => {
        state.partsById[String(p.id)] = p;
        const adm = String(p.admission_no || '').trim().toLowerCase();
        const ch = String(p.chest_no || '').trim().toLowerCase();
        if (adm) state.partsByCode[adm] = p;
        if (ch && !state.partsByCode[ch]) state.partsByCode[ch] = p;
      });

      if (isTeamPortal) {
        detectTeamPortalUser();
        renderTeamPortalStudio();
      }
      if (isAdmin) {
        renderAdminCategoryLimitsPanel();
        enhanceAdminItemsSlotControl();
        renderAdminCompliancePanel();
      }
    } catch (_) {
    } finally {
      state.loading = false;
    }
  }

  function detectTeamPortalUser() {
    if (!isTeamPortal) return null;
    if (state.activeTeamId && state.teamsById[state.activeTeamId]) {
      return state.teamsById[state.activeTeamId];
    }
    const saved = sessionStorage.getItem('rac_active_team_id');
    if (saved && state.teamsById[saved]) {
      state.activeTeamId = saved;
      return state.teamsById[saved];
    }

    const globals = [window.currentTeam, window.loggedTeam, window.activeTeam, window.team];
    for (const g of globals) {
      if (g && g.id && state.teamsById[String(g.id)]) {
        state.activeTeamId = String(g.id);
        return state.teamsById[state.activeTeamId];
      }
    }

    for (const store of [sessionStorage, localStorage]) {
      try {
        for (let i = 0; i < store.length; i++) {
          const val = store.getItem(store.key(i));
          if (!val || val.length > 3000) continue;
          if (state.teamsById[val]) {
            state.activeTeamId = val;
            return state.teamsById[val];
          }
          if (val.startsWith('{') && val.includes('"code"')) {
            const obj = JSON.parse(val);
            if (obj && obj.id && state.teamsById[String(obj.id)]) {
              state.activeTeamId = String(obj.id);
              return state.teamsById[state.activeTeamId];
            }
          }
        }
      } catch (_) {}
    }

    const pwdInp = document.querySelector('input[type="password"]');
    if (!pwdInp || pwdInp.offsetParent === null) {
      const headerTxt = (document.querySelector('header, nav, h1, h2')?.textContent || '').toUpperCase();
      const found = state.teams.find(t =>
        (t.name && headerTxt.includes(String(t.name).toUpperCase())) ||
        (t.code && new RegExp('\\b' + String(t.code).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(headerTxt))
      );
      if (found) {
        state.activeTeamId = String(found.id);
        sessionStorage.setItem('rac_active_team_id', String(found.id));
        return found;
      }
    }
    return null;
  }

  // =========================================================
  // 4. PER-STUDENT COUNTS & WING-SPECIFIC COMPLIANCE ENGINE
  // =========================================================
  function computeStudentStatsMap() {
    const stats = {};
    state.participants.forEach(p => {
      stats[String(p.id)] = {
        participant: p,
        team: state.teamsById[String(p.team_id)] || null,
        cat: state.catsById[String(p.category_id)] || null,
        artsStage: 0,
        artsNonStage: 0,
        artsTotal: 0,
        sports: 0,
        total: 0,
        itemIds: new Set()
      };
    });

    state.allRegistrations.forEach(r => {
      const pid = String(r.participant_id || '');
      if (!pid || !stats[pid]) return;
      const item = state.itemsById[String(r.item_id)];
      if (!item) return;

      const wing = r.wing || item.wing || 'Arts';
      stats[pid].itemIds.add(String(item.id));
      if (wing === 'Sports') {
        stats[pid].sports++;
      } else {
        if (item.stage_type === 'Non-Stage') stats[pid].artsNonStage++;
        else stats[pid].artsStage++;
        stats[pid].artsTotal++;
      }
      stats[pid].total++;
    });

    // Evaluate compliance strictly for the currently active wing (Arts OR Sports)
    Object.values(stats).forEach(s => {
      const lim = getCatLimits(s.cat);
      const shortReasons = [];
      const overReasons = [];

      if (isSportsWing) {
        if (lim.minSports > 0 && s.sports < lim.minSports) {
          shortReasons.push(`Sports ${s.sports}/${lim.minSports}`);
        } else if (lim.minSports === 0 && s.sports === 0) {
          shortReasons.push('Not Registered (0)');
        }
        if (lim.maxSports > 0 && s.sports > lim.maxSports) {
          overReasons.push(`Sports > ${lim.maxSports}`);
        }
      } else {
        const hasArtsMin = lim.minStage > 0 || lim.minNonStage > 0;
        if (lim.minStage > 0 && s.artsStage < lim.minStage) shortReasons.push(`Stage ${s.artsStage}/${lim.minStage}`);
        if (lim.minNonStage > 0 && s.artsNonStage < lim.minNonStage) shortReasons.push(`Non-Stage ${s.artsNonStage}/${lim.minNonStage}`);
        if (!hasArtsMin && s.artsTotal === 0) shortReasons.push('Not Registered (0)');

        if (lim.maxStage > 0 && s.artsStage > lim.maxStage) overReasons.push(`Stage > ${lim.maxStage}`);
        if (lim.maxNonStage > 0 && s.artsNonStage > lim.maxNonStage) overReasons.push(`Non-Stage > ${lim.maxNonStage}`);
        if (lim.maxTotal > 0 && s.artsTotal > lim.maxTotal) overReasons.push(`Arts Total > ${lim.maxTotal}`);
      }

      s.limits = lim;
      s.shortReasons = shortReasons;
      s.overReasons = overReasons;
      s.isIncomplete = shortReasons.length > 0;
      s.isOver = overReasons.length > 0;
      s.status = s.isOver ? 'over' : (s.isIncomplete ? 'incomplete' : 'complete');
    });

    return stats;
  }

  function validateStudentForItem(rawCode, item, team, statsMap, currentSlotReg) {
    const code = String(rawCode || '').trim().toLowerCase();
    if (!code) return { ok: false, empty: true, msg: '' };

    const student = state.partsByCode[code];
    if (!student) {
      return {
        ok: false,
        msg: `❌ Admission / Chest No "${rawCode.trim()}" not found!`
      };
    }

    if (String(student.team_id) !== String(team.id)) {
      const otherTeam = state.teamsById[String(student.team_id)];
      return {
        ok: false,
        student,
        msg: `🚫 Student belongs to another team! (${student.name} — ${otherTeam ? otherTeam.name : 'Other Team'})`
      };
    }

    if (!isOpenCategoryItem(item) && item.category_id && String(student.category_id) !== String(item.category_id)) {
      const itemCat = state.catsById[String(item.category_id)];
      const stuCat = state.catsById[String(student.category_id)];
      return {
        ok: false,
        student,
        msg: `🚫 Category mismatch! ${student.name} (${stuCat ? stuCat.name : '?'}) ≠ ${itemCat ? itemCat.name : 'Required'}`
      };
    }

    if (currentSlotReg && String(currentSlotReg.participant_id) === String(student.id)) {
      return { ok: true, unchanged: true, student, msg: '' };
    }

    const alreadyInItem = state.allRegistrations.some(r =>
      String(r.item_id) === String(item.id) &&
      String(r.participant_id) === String(student.id) &&
      (!currentSlotReg || String(r.id) !== String(currentSlotReg.id))
    );
    if (alreadyInItem) {
      return {
        ok: false,
        student,
        msg: `⚠️ ${student.name} is already registered for this program!`
      };
    }

    const st = statsMap[String(student.id)];
    const lim = st ? st.limits : getCatLimits(state.catsById[String(student.category_id)]);
    const wing = item.wing || activeWing;

    if (st) {
      if (wing === 'Sports') {
        if (lim.maxSports > 0 && st.sports >= lim.maxSports) {
          return {
            ok: false,
            student,
            msg: `🚫 Limit exceeded! ${student.name} has already registered ${st.sports}/${lim.maxSports} Sports programs.`
          };
        }
      } else {
        if (item.stage_type === 'Non-Stage') {
          if (lim.maxNonStage > 0 && st.artsNonStage >= lim.maxNonStage) {
            return {
              ok: false,
              student,
              msg: `🚫 Limit exceeded! ${student.name} has already registered ${st.artsNonStage}/${lim.maxNonStage} Non-Stage programs.`
            };
          }
        } else {
          if (lim.maxStage > 0 && st.artsStage >= lim.maxStage) {
            return {
              ok: false,
              student,
              msg: `🚫 Limit exceeded! ${student.name} has already registered ${st.artsStage}/${lim.maxStage} Stage programs.`
            };
          }
        }

        if (lim.maxTotal > 0 && st.artsTotal >= lim.maxTotal) {
          return {
            ok: false,
            student,
            msg: `🚫 Arts total limit exceeded! ${student.name} has already registered ${st.artsTotal}/${lim.maxTotal} Arts programs.`
          };
        }
      }
    }

    return { ok: true, student, msg: '' };
  }

  async function saveRegistrationSlot(item, team, student, existingReg) {
    if (existingReg && String(existingReg.participant_id) === String(student.id)) return;

    if (existingReg) {
      const { error: delErr } = await db.from('registrations').delete().eq('id', existingReg.id);
      if (delErr) throw delErr;
    }

    const payload = {
      item_id: item.id,
      participant_id: student.id,
      team_id: team.id,
      wing: item.wing || activeWing
    };

    let attempts = 0;
    while (attempts < 4) {
      attempts++;
      const { error } = await db.from('registrations').insert(payload);
      if (!error) break;
      const msg = String(error.message || '');
      const colMatch = msg.match(/Could not find the '([^']+)' column/i) ||
                       msg.match(/column "([^"]+)" of relation "registrations" does not exist/i);
      if (colMatch && colMatch[1] && colMatch[1] in payload) {
        delete payload[colMatch[1]];
      } else {
        throw error;
      }
    }
  }

  async function removeRegistrationSlot(regId) {
    const { error } = await db.from('registrations').delete().eq('id', regId);
    if (error) throw error;
  }

  // =========================================================
  // 5. SHARED SLOT-BASED REGISTRATION STUDIO (WING-SEPARATED)
  // =========================================================
  function renderSlotStudioInto(containerEl, team, isAdminMode) {
    if (!containerEl || !team) return;

    const statsMap = computeStudentStatsMap();
    const wingItems = state.allItems.filter(it => (it.wing || 'Arts') === activeWing);

    const qItem = ui.itemSearch.trim().toLowerCase();
    const filteredItems = wingItems.filter(it => {
      if (ui.catFilter && String(it.category_id) !== ui.catFilter) return false;
      if (!isSportsWing && ui.stageFilter) {
        const st = it.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage';
        if (st !== ui.stageFilter) return false;
      }
      if (ui.itemFilter && String(it.id) !== ui.itemFilter) return false;
      if (qItem) {
        const cat = state.catsById[String(it.category_id)];
        const hay = `${it.item_code || ''} ${it.name || ''} ${cat ? cat.name : ''} ${getItemType(it)}`.toLowerCase();
        if (!hay.includes(qItem)) return false;
      }
      return true;
    });

    const qStu = ui.stuSearch.trim().toLowerCase();
    const teamStudents = state.participants.filter(p => {
      if (String(p.team_id) !== String(team.id)) return false;
      if (ui.catFilter && String(p.category_id) !== ui.catFilter) return false;
      if (qStu) {
        const hay = `${p.admission_no || ''} ${p.chest_no || ''} ${p.name || ''}`.toLowerCase();
        if (!hay.includes(qStu)) return false;
      }
      return true;
    });

    const regsByItem = {};
    state.allRegistrations.forEach(r => {
      const part = state.partsById[String(r.participant_id)];
      const tid = String(r.team_id || (part && part.team_id) || '');
      if (tid !== String(team.id)) return;
      const iid = String(r.item_id || '');
      if (!regsByItem[iid]) regsByItem[iid] = [];
      regsByItem[iid].push(r);
    });

    const dropdownItems = ui.catFilter
      ? wingItems.filter(it => String(it.category_id) === ui.catFilter)
      : wingItems;

    const selectedCatObj = ui.catFilter ? state.catsById[ui.catFilter] : null;
    const catLim = selectedCatObj ? getCatLimits(selectedCatObj) : null;

    containerEl.innerHTML = `
      <div class="sr-head">
        <div>
          <h3 class="sr-title">📝 ${esc(team.name)} — ${wingIcon} ${activeWing} Program Registration (Admission No. Slots)</h3>
          <p class="sr-sub">
            Enter Admission / Chest No. in any slot box below to see the student's name and save. Click a student on the left to fill the active box!
          </p>
        </div>
        <button type="button" class="sr-btn" data-sr-refresh="1">🔄 Sync Live</button>
      </div>

      <div class="sr-filters">
        <select id="srCatFilter" class="sr-sel">
          <option value="">All Categories</option>
          ${state.categories.map(c => `<option value="${esc(c.id)}" ${ui.catFilter === String(c.id) ? 'selected' : ''}>${esc(c.name)}${c.code ? ' (' + esc(c.code) + ')' : ''}</option>`).join('')}
        </select>

        ${!isSportsWing ? `
          <select id="srStageFilter" class="sr-sel">
            <option value="">Stage &amp; Non-Stage</option>
            <option value="Stage" ${ui.stageFilter === 'Stage' ? 'selected' : ''}>🎭 Stage Only</option>
            <option value="Non-Stage" ${ui.stageFilter === 'Non-Stage' ? 'selected' : ''}>✍️ Non-Stage Only</option>
          </select>
        ` : ''}

        <select id="srItemFilter" class="sr-sel" style="max-width:230px;">
          <option value="">All ${activeWing} Programs (${dropdownItems.length})</option>
          ${dropdownItems.map(it => `<option value="${esc(it.id)}" ${ui.itemFilter === String(it.id) ? 'selected' : ''}>${it.item_code ? '[' + esc(it.item_code) + '] ' : ''}${esc(it.name)}</option>`).join('')}
        </select>

        <input id="srItemSearch" class="sr-inp" type="text" value="${esc(ui.itemSearch)}"
          placeholder="Search program name or code..." style="flex:1;min-width:170px;" />

        ${catLim ? `
          <div style="width:100%;font-size:11.5px;font-weight:700;color:${isSportsWing ? '#065f46' : '#3730a3'};background:${isSportsWing ? '#ecfdf5' : '#eef2ff'};border:1px solid ${isSportsWing ? '#a7f3d0' : '#c7d2fe'};border-radius:10px;padding:6px 10px;">
            📏 <strong>${esc(selectedCatObj.name)} — ${activeWing} Limits per Student:</strong>
            ${isSportsWing
              ? `⚽ Sports: ${catLim.minSports ? `Min ${catLim.minSports} / ` : ''}Max ${catLim.maxSports || '∞'}`
              : `🎭 Stage: ${catLim.minStage ? `Min ${catLim.minStage} / ` : ''}Max ${catLim.maxStage || '∞'} &nbsp;•&nbsp; ✍️ Non-Stage: ${catLim.minNonStage ? `Min ${catLim.minNonStage} / ` : ''}Max ${catLim.maxNonStage || '∞'}${catLim.maxTotal > 0 ? ` &nbsp;•&nbsp; 📊 Arts Total Max: ${catLim.maxTotal}` : ''}`
            }
          </div>
        ` : ''}
      </div>

      <div class="sr-studio-grid">
        <div class="sr-stu-box">
          <div class="sr-stu-box-head">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:7px;">
              <strong style="font-size:13px;">👥 ${esc(team.name)} Students (${teamStudents.length})</strong>
              <span style="font-size:10.5px;opacity:0.7;font-weight:700;">
                ${selectedCatObj ? esc(selectedCatObj.name) : 'All Categories'}
              </span>
            </div>
            <input id="srStuSearch" class="sr-inp" type="text" value="${esc(ui.stuSearch)}"
              placeholder="Search Adm No. or student name..." style="width:100%;box-sizing:border-box;" />
          </div>

          <div class="sr-stu-list">
            ${teamStudents.length === 0
              ? `<div style="text-align:center;padding:24px 10px;font-size:12px;opacity:0.7;">No students found in this category for ${esc(team.name)}.</div>`
              : teamStudents.map(p => {
                  const s = statsMap[String(p.id)];
                  const lim = s.limits;
                  const code = getStudentCode(p);
                  const stLow = lim.minStage > 0 && s.artsStage < lim.minStage;
                  const nsLow = lim.minNonStage > 0 && s.artsNonStage < lim.minNonStage;
                  const spLow = lim.minSports > 0 && s.sports < lim.minSports;
                  return `
                    <div class="sr-stu-row ${s.isIncomplete ? 'incomplete' : ''}" data-pick-code="${esc(code)}" title="Click to fill active slot or copy Adm No.">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                        <div style="min-width:0;">
                          <span style="font-family:ui-monospace,monospace;font-weight:900;font-size:12px;color:${isSportsWing ? '#059669' : '#4f46e5'};margin-right:5px;">#${esc(code || '-')}</span>
                          <span style="font-weight:800;font-size:12.5px;">${esc(p.name)}</span>
                        </div>
                        ${s.cat ? `<span style="font-size:10px;font-weight:800;padding:2px 6px;border-radius:6px;background:rgba(100,116,139,0.12);flex-shrink:0;">${esc(s.cat.code || s.cat.name)}</span>` : ''}
                      </div>
                      <div class="sr-counts-row">
                        ${isSportsWing
                          ? `<span class="sr-cbadge sr-cb-sp ${spLow || s.sports === 0 ? 'sr-cb-red' : ''}">⚽ Sports: ${s.sports}${lim.maxSports ? '/' + lim.maxSports : ''}</span>`
                          : `<span class="sr-cbadge sr-cb-stage ${stLow ? 'sr-cb-red' : ''}">🎭 Stg: ${s.artsStage}${lim.maxStage ? '/' + lim.maxStage : ''}</span>
                             <span class="sr-cbadge sr-cb-ns ${nsLow ? 'sr-cb-red' : ''}">✍️ NS: ${s.artsNonStage}${lim.maxNonStage ? '/' + lim.maxNonStage : ''}</span>
                             <span class="sr-cbadge sr-cb-tot ${s.artsTotal === 0 ? 'sr-cb-red' : ''}">Tot: ${s.artsTotal}${lim.maxTotal ? '/' + lim.maxTotal : ''}</span>`
                        }
                      </div>
                    </div>
                  `;
                }).join('')
            }
          </div>
        </div>

        <div>
          ${filteredItems.length === 0
            ? `<div style="text-align:center;padding:34px 14px;border:1.5px dashed #cbd5e1;border-radius:16px;font-size:13px;opacity:0.75;">
                 No ${activeWing} programs match this filter. ${isAdminMode ? 'Add items in "4. Items" tab first.' : ''}
               </div>`
            : `<div class="sr-items-grid">
                ${filteredItems.map(it => {
                  const cat = state.catsById[String(it.category_id)];
                  const maxSlots = getItemMaxSlots(it);
                  const existingRegs = regsByItem[String(it.id)] || [];
                  const totalSlots = Math.max(maxSlots, existingRegs.length);
                  const editable = isItemEditableByTeam(it, team);
                  const isNS = it.stage_type === 'Non-Stage';
                  const itType = getItemType(it);

                  let slotsHtml = '';
                  for (let idx = 0; idx < totalSlots; idx++) {
                    const reg = existingRegs[idx] || null;
                    const part = reg ? state.partsById[String(reg.participant_id)] : null;
                    const curCode = part ? getStudentCode(part) : '';
                    const inputId = `srSlot_${it.id}_${idx}`;

                    slotsHtml += `
                      <div class="sr-slot-row ${part ? 'filled' : ''}" data-slot-wrap="${esc(inputId)}">
                        <div class="sr-slot-line">
                          <span class="sr-slot-num">#${idx + 1}</span>
                          <input id="${esc(inputId)}" type="text" class="sr-slot-input"
                            value="${esc(curCode)}"
                            placeholder="Adm No."
                            data-item-id="${esc(it.id)}"
                            data-slot-idx="${idx}"
                            data-reg-id="${reg ? esc(reg.id) : ''}"
                            ${editable ? '' : 'disabled'} />
                          <span class="sr-slot-name" data-name-for="${esc(inputId)}" title="${part ? esc(part.name) : ''}">
                            ${part ? `✅ ${esc(part.name)}` : '<span style="opacity:0.45;font-weight:500;">Enter Adm No.</span>'}
                          </span>
                          ${editable ? `
                            <button type="button" class="sr-slot-act sr-slot-save" data-save-slot="${esc(inputId)}" title="Save participant">✓</button>
                            ${reg ? `<button type="button" class="sr-slot-act sr-slot-del" data-del-reg="${esc(reg.id)}" title="Remove participant">✕</button>` : ''}
                          ` : ''}
                        </div>
                        <div class="sr-slot-err" data-err-for="${esc(inputId)}" style="display:none;"></div>
                      </div>
                    `;
                  }

                  return `
                    <div class="sr-item-card ${editable ? '' : 'locked'}">
                      <div class="sr-item-top">
                        <div style="min-width:0;">
                          <div class="sr-item-name">
                            ${it.item_code ? `<span style="font-family:ui-monospace,monospace;font-size:11px;background:#eef2ff;color:#3730a3;padding:2px 6px;border-radius:6px;margin-right:5px;">${esc(it.item_code)}</span>` : ''}
                            ${esc(it.name)}
                          </div>
                          <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:5px;">
                            ${cat ? `<span class="sr-cbadge" style="background:rgba(100,116,139,0.12);">${esc(cat.name)}</span>` : ''}
                            ${!isSportsWing ? `<span class="sr-cbadge ${isNS ? 'sr-cb-ns' : 'sr-cb-stage'}">${isNS ? '✍️ Non-Stage' : '🎭 Stage'}</span>` : ''}
                            <span class="sr-cbadge" style="background:#f3e8ff;color:#6b21a8;">${esc(itType)}</span>
                          </div>
                        </div>
                        <div style="text-align:right;flex-shrink:0;">
                          <span class="sr-cbadge ${existingRegs.length >= maxSlots ? 'sr-cb-sp' : 'sr-cb-stage'}">
                            ${existingRegs.length}/${maxSlots} Slots
                          </span>
                          ${!editable ? `<div style="font-size:10px;font-weight:800;color:#b91c1c;margin-top:3px;">🔒 Locked</div>` : ''}
                        </div>
                      </div>
                      <div style="display:flex;flex-direction:column;gap:7px;">
                        ${slotsHtml}
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>`
          }
        </div>
      </div>
    `;

    containerEl.querySelector('[data-sr-refresh]')?.addEventListener('click', () => loadAllData(false));
    containerEl.querySelector('#srCatFilter')?.addEventListener('change', e => {
      ui.catFilter = e.target.value;
      ui.itemFilter = '';
      renderSlotStudioInto(containerEl, team, isAdminMode);
    });
    containerEl.querySelector('#srStageFilter')?.addEventListener('change', e => {
      ui.stageFilter = e.target.value;
      renderSlotStudioInto(containerEl, team, isAdminMode);
    });
    containerEl.querySelector('#srItemFilter')?.addEventListener('change', e => {
      ui.itemFilter = e.target.value;
      renderSlotStudioInto(containerEl, team, isAdminMode);
    });

    const itemSearchEl = containerEl.querySelector('#srItemSearch');
    if (itemSearchEl) {
      itemSearchEl.oninput = e => {
        ui.itemSearch = e.target.value;
        renderSlotStudioInto(containerEl, team, isAdminMode);
        const fresh = containerEl.querySelector('#srItemSearch');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }

    const stuSearchEl = containerEl.querySelector('#srStuSearch');
    if (stuSearchEl) {
      stuSearchEl.oninput = e => {
        ui.stuSearch = e.target.value;
        renderSlotStudioInto(containerEl, team, isAdminMode);
        const fresh = containerEl.querySelector('#srStuSearch');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }

    function previewSlotInput(inp, toastOnError) {
      const id = inp.id;
      const item = state.itemsById[inp.dataset.itemId];
      const regId = inp.dataset.regId;
      const curReg = regId ? state.allRegistrations.find(r => String(r.id) === regId) : null;
      const nameEl = containerEl.querySelector(`[data-name-for="${id}"]`);
      const errEl = containerEl.querySelector(`[data-err-for="${id}"]`);
      const wrapEl = containerEl.querySelector(`[data-slot-wrap="${id}"]`);
      const saveBtn = containerEl.querySelector(`[data-save-slot="${id}"]`);

      const check = validateStudentForItem(inp.value, item, team, statsMap, curReg);
      wrapEl?.classList.remove('filled', 'err');

      if (check.empty) {
        if (nameEl) nameEl.innerHTML = '<span style="opacity:0.45;font-weight:500;">Enter Adm No.</span>';
        if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
        if (saveBtn) saveBtn.disabled = !curReg;
        return check;
      }

      if (!check.ok) {
        wrapEl?.classList.add('err');
        if (nameEl) {
          nameEl.innerHTML = check.student
            ? `<span style="color:#b91c1c;">❌ ${esc(check.student.name)}</span>`
            : `<span style="color:#b91c1c;">❌ Not Found</span>`;
        }
        if (errEl) { errEl.style.display = 'block'; errEl.textContent = check.msg; }
        if (saveBtn) saveBtn.disabled = true;
        if (toastOnError) notify(check.msg, true);
        return check;
      }

      wrapEl?.classList.add('filled');
      if (nameEl) nameEl.textContent = '✅ ' + check.student.name;
      if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
      if (saveBtn) saveBtn.disabled = false;
      return check;
    }

    async function commitSlot(inp) {
      const item = state.itemsById[inp.dataset.itemId];
      const regId = inp.dataset.regId;
      const curReg = regId ? state.allRegistrations.find(r => String(r.id) === regId) : null;

      if (!inp.value.trim()) {
        if (curReg) {
          try {
            await removeRegistrationSlot(curReg.id);
            notify(`Removed from "${item.name}".`);
            await loadAllData(true);
          } catch (err) {
            notify('Error: ' + err.message, true);
          }
        }
        return;
      }

      const check = previewSlotInput(inp, true);
      if (!check.ok) return;
      if (check.unchanged) {
        notify(`${check.student.name} is already saved in this slot.`);
        return;
      }

      const saveBtn = containerEl.querySelector(`[data-save-slot="${inp.id}"]`);
      if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '...'; }

      try {
        await saveRegistrationSlot(item, team, check.student, curReg);
        notify(`✅ ${check.student.name} registered for "${item.name}"!`);
        await loadAllData(true);
      } catch (err) {
        notify('Error saving: ' + err.message, true);
        if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = '✓'; }
      }
    }

    containerEl.querySelectorAll('.sr-slot-input').forEach(inp => {
      inp.addEventListener('focus', () => { ui.focusedSlotInputId = inp.id; });
      inp.addEventListener('input', () => previewSlotInput(inp, false));
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitSlot(inp);
        }
      });
    });

    containerEl.querySelectorAll('[data-save-slot]').forEach(btn => {
      btn.onclick = () => {
        const inp = containerEl.querySelector('#' + CSS.escape(btn.dataset.saveSlot));
        if (inp) commitSlot(inp);
      };
    });

    containerEl.querySelectorAll('[data-del-reg]').forEach(btn => {
      btn.onclick = async () => {
        const regId = btn.dataset.delReg;
        btn.disabled = true;
        try {
          await removeRegistrationSlot(regId);
          notify('Registration removed.');
          await loadAllData(true);
        } catch (err) {
          notify('Error: ' + err.message, true);
          btn.disabled = false;
        }
      };
    });

    containerEl.querySelectorAll('[data-pick-code]').forEach(row => {
      row.onclick = () => {
        const code = row.dataset.pickCode;
        if (!code) return;
        const targetInp = ui.focusedSlotInputId
          ? containerEl.querySelector('#' + CSS.escape(ui.focusedSlotInputId))
          : null;
        if (targetInp && !targetInp.disabled) {
          targetInp.value = code;
          targetInp.focus();
          previewSlotInput(targetInp, true);
        } else if (navigator.clipboard) {
          navigator.clipboard.writeText(code).catch(() => {});
          notify(`Copied Admission No. "${code}" — click any slot box and paste!`);
        }
      };
    });
  }

  // =========================================================
  // 6. TEAM PORTAL MOUNT
  // =========================================================
  function renderTeamPortalStudio() {
    if (!isTeamPortal) return;
    const pwdInp = document.querySelector('input[type="password"]');
    if (pwdInp && pwdInp.offsetParent !== null) return;

    const team = detectTeamPortalUser();
    if (!team) return;

    let studio = document.getElementById('srTeamStudio');
    if (!studio) {
      studio = document.createElement('div');
      studio.id = 'srTeamStudio';
      studio.className = 'sr-panel';

      const racBanner = document.getElementById('racTeamBanner');
      const header = document.querySelector('header');
      if (racBanner && racBanner.parentNode) {
        racBanner.parentNode.insertBefore(studio, racBanner.nextSibling);
      } else if (header && header.parentNode) {
        header.parentNode.insertBefore(studio, header.nextSibling);
      } else {
        document.body.appendChild(studio);
      }
    }

    renderSlotStudioInto(studio, team, false);
  }

  // =========================================================
  // 7. ADMIN PANEL: WING-SEPARATED CATEGORY LIMITS (3. Categories)
  // =========================================================
  function renderAdminCategoryLimitsPanel() {
    if (!isAdmin) return;
    const sec = document.getElementById('section-categories');
    if (!sec) return;

    let panel = document.getElementById('srCatLimitsPanel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'srCatLimitsPanel';
      panel.className = 'sr-panel';
      sec.appendChild(panel);
    }

    const colSpan = isSportsWing ? 3 : 6;

    panel.innerHTML = `
      <div class="sr-head">
        <div>
          <h3 class="sr-title">⚙️ ${wingIcon} ${activeWing} Category Participation Limits (Per Student)</h3>
          <p class="sr-sub">
            ${isSportsWing
              ? 'Set Minimum (required) &amp; Maximum allowed <strong>Sports</strong> programs per student. Students below Minimum are highlighted in <strong style="color:#dc2626;">RED</strong>.'
              : 'Set Minimum (required) &amp; Maximum allowed <strong>Arts Stage, Non-Stage &amp; Total</strong> programs per student. Students below Minimum are highlighted in <strong style="color:#dc2626;">RED</strong>.'
            }
          </p>
        </div>
        <button type="button" id="srSaveAllLimitsBtn" class="sr-btn primary">💾 Save ${activeWing} Limits</button>
      </div>

      <div class="sr-table-wrap">
        <table class="sr-table">
          <thead>
            <tr>
              <th>Category</th>
              ${isSportsWing
                ? `<th class="num">⚽ Sports Min</th>
                   <th class="num">⚽ Sports Max</th>`
                : `<th class="num">🎭 Stage Min</th>
                   <th class="num">🎭 Stage Max</th>
                   <th class="num">✍️ Non-Stage Min</th>
                   <th class="num">✍️ Non-Stage Max</th>
                   <th class="num">📊 Arts Total Max (0=Any)</th>`
              }
            </tr>
          </thead>
          <tbody>
            ${state.categories.length === 0
              ? `<tr><td colspan="${colSpan}" style="text-align:center;padding:18px;opacity:0.7;">Add categories above first to configure participation limits.</td></tr>`
              : state.categories.map(c => {
                  const lim = getCatLimits(c);
                  return `
                    <tr data-lim-cat="${esc(c.id)}">
                      <td style="font-weight:800;">
                        ${esc(c.name)} ${c.code ? `<span style="opacity:0.65;font-size:11px;">(${esc(c.code)})</span>` : ''}
                      </td>
                      ${isSportsWing
                        ? `<td class="num"><input type="number" min="0" class="sr-inp sr-limit-inp" data-f="min_sports" value="${lim.minSports}" /></td>
                           <td class="num"><input type="number" min="0" class="sr-inp sr-limit-inp" data-f="max_sports" value="${lim.maxSports}" /></td>`
                        : `<td class="num"><input type="number" min="0" class="sr-inp sr-limit-inp" data-f="min_stage" value="${lim.minStage}" /></td>
                           <td class="num"><input type="number" min="0" class="sr-inp sr-limit-inp" data-f="max_stage" value="${lim.maxStage}" /></td>
                           <td class="num"><input type="number" min="0" class="sr-inp sr-limit-inp" data-f="min_non_stage" value="${lim.minNonStage}" /></td>
                           <td class="num"><input type="number" min="0" class="sr-inp sr-limit-inp" data-f="max_non_stage" value="${lim.maxNonStage}" /></td>
                           <td class="num"><input type="number" min="0" class="sr-inp sr-limit-inp" data-f="max_total" value="${lim.maxTotal}" /></td>`
                      }
                    </tr>
                  `;
                }).join('')
            }
          </tbody>
        </table>
      </div>
    `;

    document.getElementById('srSaveAllLimitsBtn')?.addEventListener('click', async function () {
      const rows = Array.from(panel.querySelectorAll('tr[data-lim-cat]'));
      if (!rows.length) return;
      this.disabled = true;
      this.textContent = 'Saving...';

      try {
        await Promise.all(
          rows.map(async tr => {
            const cid = tr.dataset.limCat;
            const val = f => Math.max(0, parseInt(tr.querySelector(`[data-f="${f}"]`)?.value, 10) || 0);
            // Save strictly the active wing's columns so Arts & Sports limits never overwrite each other
            const payload = isSportsWing
              ? {
                  min_sports: val('min_sports'),
                  max_sports: val('max_sports')
                }
              : {
                  min_stage: val('min_stage'),
                  max_stage: val('max_stage'),
                  min_non_stage: val('min_non_stage'),
                  max_non_stage: val('max_non_stage'),
                  max_total: val('max_total')
                };
            const { error } = await db.from('categories').update(payload).eq('id', cid);
            if (error) throw error;
          })
        );
        notify(`✅ ${activeWing} category participation limits saved!`);
        await loadAllData(true);
      } catch (err) {
        notify('Error saving limits: ' + err.message, true);
      } finally {
        this.disabled = false;
        this.textContent = `💾 Save ${activeWing} Limits`;
      }
    });
  }

  // =========================================================
  // 8. ADMIN PANEL: SLOTS PER TEAM CONTROL IN 4. ITEMS
  // =========================================================
  function enhanceAdminItemsSlotControl() {
    if (!isAdmin) return;
    const sec = document.getElementById('section-items');
    if (!sec) return;

    if (!document.getElementById('srNewItemSlots')) {
      const stageSel = document.getElementById('racItemStageType') ||
        Array.from(sec.querySelectorAll('select')).find(s => Array.from(s.options).some(o => o.value === 'Individual'));
      if (stageSel && stageSel.parentElement) {
        const inp = document.createElement('input');
        inp.id = 'srNewItemSlots';
        inp.type = 'number';
        inp.min = '1';
        inp.max = '30';
        inp.value = '1';
        inp.title = 'Participants per Team (Slots)';
        inp.placeholder = 'Slots';
        inp.className = stageSel.className;
        inp.style.maxWidth = '92px';
        stageSel.insertAdjacentElement('afterend', inp);
      }
    }

    const delBtns = Array.from(sec.querySelectorAll('button')).filter(b =>
      /deleteItem/i.test(b.getAttribute('onclick') || '') || /^(Delete|ഡിലീറ്റ്)$/i.test(b.textContent.trim())
    );
    delBtns.forEach(delBtn => {
      const m = (delBtn.getAttribute('onclick') || '').match(/\(\s*['"]?([^'",)\s]+)['"]?/);
      if (!m) return;
      const item = state.itemsById[String(m[1])];
      if (!item) return;

      const row = delBtn.closest('tr, li, .flex');
      if (!row) return;

      const slots = getItemMaxSlots(item);
      let pill = row.querySelector('.sr-slots-pill');
      if (!pill) {
        pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'sr-slots-pill';
        const host = row.querySelector('.rac-stage-pill') || delBtn.closest('.ae-btn-group') || delBtn;
        host.parentElement.insertBefore(pill, host);
      }
      pill.textContent = `👥 Slots: ${slots}`;
      pill.title = 'Click to change how many participants per team can register for this item';
      pill.onclick = async e => {
        e.preventDefault();
        e.stopPropagation();
        const ans = prompt(`How many participants per team for "${item.name}"?`, String(slots));
        if (ans === null) return;
        const nextVal = Math.max(1, Math.min(30, parseInt(ans, 10) || 1));
        item.max_per_team = nextVal;
        pill.textContent = `👥 Slots: ${nextVal}`;
        try {
          const { error } = await db.from('items').update({ max_per_team: nextVal }).eq('id', item.id);
          if (error) throw error;
          notify(`"${item.name}" updated to ${nextVal} slot${nextVal > 1 ? 's' : ''} per team!`);
        } catch (err) {
          notify('Error: ' + err.message, true);
        }
      };
    });
  }

  // =========================================================
  // 9. ADMIN PANEL: WING-SEPARATED COMPLIANCE MONITOR & SLOT ENTRY (6. Registrations)
  // =========================================================
  function renderAdminCompliancePanel() {
    if (!isAdmin) return;
    const sec = document.getElementById('section-registrations');
    if (!sec) return;

    let panel = document.getElementById('srAdminMonitorPanel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'srAdminMonitorPanel';
      panel.className = 'sr-panel';
      sec.appendChild(panel);
    }

    const statsMap = computeStudentStatsMap();
    const allStudents = Object.values(statsMap);

    const incompleteCount = allStudents.filter(s => s.isIncomplete).length;
    const completeCount = allStudents.filter(s => s.status === 'complete').length;
    const overCount = allStudents.filter(s => s.isOver).length;

    const q = ui.adminStuSearch.trim().toLowerCase();
    const filtered = allStudents.filter(s => {
      if (ui.adminTeamFilter && String(s.participant.team_id) !== ui.adminTeamFilter) return false;
      if (ui.adminCatFilter && String(s.participant.category_id) !== ui.adminCatFilter) return false;
      if (ui.adminStatusFilter === 'incomplete' && !s.isIncomplete) return false;
      if (ui.adminStatusFilter === 'complete' && s.status !== 'complete') return false;
      if (ui.adminStatusFilter === 'over' && !s.isOver) return false;
      if (q) {
        const hay = `${s.participant.admission_no || ''} ${s.participant.chest_no || ''} ${s.participant.name || ''} ${s.team ? s.team.name : ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      const rank = s => (s.isOver ? 0 : (s.isIncomplete ? 1 : 2));
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      return String(getStudentCode(a.participant)).localeCompare(String(getStudentCode(b.participant)), undefined, { numeric: true });
    });

    const monCols = isSportsWing ? 5 : 7;

    panel.innerHTML = `
      <div class="sr-head">
        <div>
          <h3 class="sr-title">🚦 ${wingIcon} ${activeWing} Student Registration Count &amp; Compliance Monitor</h3>
          <p class="sr-sub">
            ${isSportsWing
              ? 'Track every student\'s Sports registration counts. Students below required Sports minimum are highlighted in <strong style="color:#dc2626;">RED</strong>.'
              : 'Track every student\'s Arts Stage &amp; Non-Stage counts. Students below required Arts minimums are highlighted in <strong style="color:#dc2626;">RED</strong>.'
            }
          </p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="srJumpLimitsBtn" class="sr-btn">⚙️ Set ${activeWing} Limits</button>
          <button type="button" id="srAdminSyncBtn" class="sr-btn primary">🔄 Sync Counts</button>
        </div>
      </div>

      <div class="sr-stat-chips">
        <button type="button" class="sr-stat-chip" data-ast="all"
          style="background:${ui.adminStatusFilter === 'all' ? (isSportsWing ? '#059669' : '#4f46e5') : '#f1f5f9'};color:${ui.adminStatusFilter === 'all' ? '#fff' : '#334155'};">
          👥 All Students (${allStudents.length})
        </button>
        <button type="button" class="sr-stat-chip" data-ast="incomplete"
          style="background:${ui.adminStatusFilter === 'incomplete' ? '#dc2626' : '#fee2e2'};color:${ui.adminStatusFilter === 'incomplete' ? '#fff' : '#b91c1c'};border-color:#fca5a5;">
          🔴 Incomplete / Not Registered (${incompleteCount})
        </button>
        <button type="button" class="sr-stat-chip" data-ast="complete"
          style="background:${ui.adminStatusFilter === 'complete' ? '#059669' : '#dcfce7'};color:${ui.adminStatusFilter === 'complete' ? '#fff' : '#166534'};border-color:#86efac;">
          ✅ Compliant (${completeCount})
        </button>
        ${overCount > 0 ? `
          <button type="button" class="sr-stat-chip" data-ast="over"
            style="background:${ui.adminStatusFilter === 'over' ? '#ea580c' : '#ffedd5'};color:${ui.adminStatusFilter === 'over' ? '#fff' : '#c2410c'};border-color:#fdba74;">
            ⚠️ Over Limit (${overCount})
          </button>
        ` : ''}
      </div>

      <div class="sr-filters">
        <input id="srAdminStuSearch" class="sr-inp" type="text" value="${esc(ui.adminStuSearch)}"
          placeholder="Search student name or Adm No..." style="flex:1;min-width:180px;" />
        <select id="srAdminTeamFlt" class="sr-sel">
          <option value="">All Teams</option>
          ${state.teams.map(t => `<option value="${esc(t.id)}" ${ui.adminTeamFilter === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
        </select>
        <select id="srAdminCatFlt" class="sr-sel">
          <option value="">All Categories</option>
          ${state.categories.map(c => `<option value="${esc(c.id)}" ${ui.adminCatFilter === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
      </div>

      <div class="sr-table-wrap">
        <table class="sr-table">
          <thead>
            <tr>
              <th>Adm / Chest No</th>
              <th>Student Name</th>
              <th>Team &amp; Category</th>
              ${isSportsWing
                ? `<th class="num">⚽ Sports Registered</th>`
                : `<th class="num">🎭 Arts Stage</th>
                   <th class="num">✍️ Arts Non-Stage</th>
                   <th class="num">📊 Arts Total</th>`
              }
              <th>Compliance Status</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.length === 0
              ? `<tr><td colspan="${monCols}" style="text-align:center;padding:22px;opacity:0.7;">No students match this filter.</td></tr>`
              : filtered.slice(0, 300).map(s => {
                  const lim = s.limits;
                  const code = getStudentCode(s.participant);
                  const stShort = lim.minStage > 0 && s.artsStage < lim.minStage;
                  const nsShort = lim.minNonStage > 0 && s.artsNonStage < lim.minNonStage;
                  const spShort = lim.minSports > 0 && s.sports < lim.minSports;
                  const stOver = lim.maxStage > 0 && s.artsStage > lim.maxStage;
                  const nsOver = lim.maxNonStage > 0 && s.artsNonStage > lim.maxNonStage;
                  const spOver = lim.maxSports > 0 && s.sports > lim.maxSports;
                  const totOver = lim.maxTotal > 0 && s.artsTotal > lim.maxTotal;

                  return `
                    <tr class="${s.isIncomplete ? 'sr-row-red' : ''}">
                      <td style="font-family:ui-monospace,monospace;font-weight:900;">#${esc(code || '-')}</td>
                      <td style="font-weight:800;">${esc(s.participant.name)}</td>
                      <td>
                        <div style="font-weight:700;font-size:12px;">${esc(s.team ? s.team.name : '-')}</div>
                        <div style="font-size:11px;opacity:0.75;">${esc(s.cat ? s.cat.name : '-')}</div>
                      </td>
                      ${isSportsWing
                        ? `<td class="num">
                             <span class="sr-cbadge sr-cb-sp ${spShort || s.sports === 0 ? 'sr-cb-red' : (spOver ? 'sr-cb-warn' : '')}">
                               ${s.sports}${lim.maxSports ? ' / ' + lim.maxSports : ''}
                             </span>
                           </td>`
                        : `<td class="num">
                             <span class="sr-cbadge sr-cb-stage ${stShort ? 'sr-cb-red' : (stOver ? 'sr-cb-warn' : '')}">
                               ${s.artsStage}${lim.maxStage ? ' / ' + lim.maxStage : ''}
                             </span>
                           </td>
                           <td class="num">
                             <span class="sr-cbadge sr-cb-ns ${nsShort ? 'sr-cb-red' : (nsOver ? 'sr-cb-warn' : '')}">
                               ${s.artsNonStage}${lim.maxNonStage ? ' / ' + lim.maxNonStage : ''}
                             </span>
                           </td>
                           <td class="num">
                             <span class="sr-cbadge sr-cb-tot ${s.artsTotal === 0 ? 'sr-cb-red' : (totOver ? 'sr-cb-warn' : '')}">
                               ${s.artsTotal}${lim.maxTotal ? ' / ' + lim.maxTotal : ''}
                             </span>
                           </td>`
                      }
                      <td>
                        ${s.isOver
                          ? `<span class="sr-cbadge sr-cb-warn">⚠️ Over: ${esc(s.overReasons.join(', '))}</span>`
                          : (s.isIncomplete
                              ? `<span class="sr-cbadge sr-cb-red">🔴 ${esc(s.shortReasons.join(', '))}</span>`
                              : `<span class="sr-cbadge sr-cb-sp">✅ Complete</span>`
                            )
                        }
                      </td>
                    </tr>
                  `;
                }).join('')
            }
          </tbody>
        </table>
      </div>
    `;

    let adminSlotBox = document.getElementById('srAdminSlotBox');
    if (!adminSlotBox) {
      adminSlotBox = document.createElement('div');
      adminSlotBox.id = 'srAdminSlotBox';
      adminSlotBox.className = 'sr-panel';
      sec.appendChild(adminSlotBox);
    }

    if (!ui.adminSlotTeamId && state.teams.length > 0) {
      ui.adminSlotTeamId = String(state.teams[0].id);
    }
    const chosenTeam = state.teamsById[ui.adminSlotTeamId] || state.teams[0] || null;

    adminSlotBox.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;padding-bottom:12px;border-bottom:1px solid #e2e8f0;">
        <div>
          <strong style="font-size:14.5px;">🎯 Admin Quick ${activeWing} Slot Registration (By Team)</strong>
          <div style="font-size:11.5px;opacity:0.75;">Select any team to view or fill ${activeWing} Admission No. slots directly from Admin Panel</div>
        </div>
        <select id="srAdminSlotTeamSel" class="sr-sel" style="min-width:200px;font-weight:800;">
          ${state.teams.map(t => `<option value="${esc(t.id)}" ${chosenTeam && String(t.id) === String(chosenTeam.id) ? 'selected' : ''}>Team: ${esc(t.name)} (${esc(t.code || '')})</option>`).join('')}
        </select>
      </div>
      <div id="srAdminSlotMount"></div>
    `;

    if (chosenTeam) {
      renderSlotStudioInto(document.getElementById('srAdminSlotMount'), chosenTeam, true);
    }

    document.getElementById('srAdminSyncBtn')?.addEventListener('click', () => loadAllData(false));
    document.getElementById('srJumpLimitsBtn')?.addEventListener('click', () => {
      const catTabBtn = Array.from(document.querySelectorAll('button')).find(b => /3\.\s*Categories/i.test(b.textContent || ''));
      if (catTabBtn) catTabBtn.click();
      setTimeout(() => {
        document.getElementById('srCatLimitsPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    });

    panel.querySelectorAll('[data-ast]').forEach(btn => {
      btn.onclick = () => { ui.adminStatusFilter = btn.dataset.ast; renderAdminCompliancePanel(); };
    });

    const aSearch = document.getElementById('srAdminStuSearch');
    if (aSearch) {
      aSearch.oninput = e => {
        ui.adminStuSearch = e.target.value;
        renderAdminCompliancePanel();
        const fresh = document.getElementById('srAdminStuSearch');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }
    document.getElementById('srAdminTeamFlt')?.addEventListener('change', e => {
      ui.adminTeamFilter = e.target.value;
      renderAdminCompliancePanel();
    });
    document.getElementById('srAdminCatFlt')?.addEventListener('change', e => {
      ui.adminCatFilter = e.target.value;
      renderAdminCompliancePanel();
    });
    document.getElementById('srAdminSlotTeamSel')?.addEventListener('change', e => {
      ui.adminSlotTeamId = e.target.value;
      renderAdminCompliancePanel();
    });
  }

  // =========================================================
  // 10. BOOTSTRAP
  // =========================================================
  function boot() {
    injectStyles();
    loadAllData(true);
    setTimeout(() => loadAllData(true), 700);

    if (isAdmin) {
      document.addEventListener('click', e => {
        const btn = e.target && e.target.closest('button');
        if (!btn) return;
        const txt = btn.textContent || '';
        if (/3\.\s*Categories|4\.\s*Items|6\.\s*Registrations/i.test(txt)) {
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
        if (document.getElementById('srTeamStudio')) return;
        clearTimeout(t);
        t = setTimeout(() => {
          if (detectTeamPortalUser()) renderTeamPortalStudio();
        }, 250);
      });
      if (document.body) obs.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();