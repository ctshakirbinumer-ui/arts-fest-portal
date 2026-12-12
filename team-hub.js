// team-hub.js - Soothing Edge-to-Edge Modern Glass Team Portal Sidebar (Zero-Flicker Native Schedule Tab)
// + Complete Legacy Dashboard Cleanup & Full Team Leader Features
(function () {
  const path = window.location.pathname.toLowerCase();
  if (!path.includes('team') || path.includes('admin')) return;

  // Tell schedule-manager.js that team-hub.js owns the Schedule nav button natively (eliminates flicker!)
  window.__TH_OWNS_SCHEDULE_NAV = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const wingIcon = isSports ? '⚽' : '🎨';

  const NAV_ITEMS = [
    {
      id: 'program-reg',
      label: 'Program Registration',
      desc: 'Assign Candidates',
      tint: 'indigo',
      svg: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="4" rx="1"/><rect x="3" y="10" width="18" height="4" rx="1"/><rect x="3" y="16" width="18" height="4" rx="1"/></svg>'
    },
    {
      id: 'item-reg',
      label: 'Item Registration',
      desc: 'Song & Speech Topic',
      tint: 'amber',
      svg: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>'
    },
    {
      id: 'change-cand',
      label: 'Change Candidate',
      desc: 'Swap / Replace',
      tint: 'teal',
      svg: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/></svg>'
    },
    {
      id: 'search',
      label: 'Search',
      desc: 'Students & Programs',
      tint: 'sky',
      svg: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>'
    },
    {
      id: 'dashboard',
      label: 'My Dashboard',
      desc: 'Team Summary',
      tint: 'violet',
      svg: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21.21 15.89A10 10 0 1 1 8 2.83"/><path d="M22 12A10 10 0 0 0 12 2v10z"/></svg>'
    },
    {
      id: 'other-teams',
      label: 'View Other Teams',
      desc: 'Live Standings',
      tint: 'blue',
      svg: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>'
    },
    {
      id: 'participants',
      label: 'Team Participants',
      desc: 'Members & Alerts',
      tint: 'emerald',
      svg: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>'
    },
    {
      id: 'schedule',
      label: 'Schedule',
      desc: 'Date-wise & PDF',
      tint: 'rose',
      svg: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/></svg>'
    }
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
    scheduleCount: 0,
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
    collapsed: localStorage.getItem('th_sidebar_collapsed') === '1',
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
  // 1. SOOTHING MODERN FROSTED GLASS STYLES (LIGHT & DARK)
  // =========================================================
  function injectStyles() {
    if (document.getElementById('thPortalStyles')) return;
    const style = document.createElement('style');
    style.id = 'thPortalStyles';
    style.textContent = `
      /* Edge-to-Edge Full Width Layout — Clean & Airy */
      #thAppRoot {
        width: 100%;
        max-width: 100%;
        margin: 0;
        padding: 0;
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      .th-shell {
        display: flex;
        align-items: stretch;
        width: 100%;
        min-height: calc(100vh - 110px);
      }

      /* Permanently hide any old redundant legacy UI inside #thNativeMount */
      #thNativeMount > :not(#peTeamParticipantsMount) {
        display: none !important;
      }
      [data-th-legacy-hidden="1"] {
        display: none !important;
      }

      /* Calm, Eye-Pleasing Left Frosted Glass Sidebar */
      .th-sidebar {
        width: 274px;
        flex-shrink: 0;
        background: linear-gradient(180deg, rgba(255, 255, 255, 0.97) 0%, rgba(248, 250, 252, 0.99) 100%);
        border-right: 1px solid rgba(203, 213, 225, 0.72);
        box-shadow: 6px 0 28px -16px rgba(15, 23, 42, 0.08);
        transition: width 0.22s cubic-bezier(0.4, 0, 0.2, 1);
        position: relative;
        z-index: 25;
      }
      body.fest-dark .th-sidebar {
        background: linear-gradient(180deg, rgba(15, 23, 42, 0.97) 0%, rgba(2, 6, 23, 0.99) 100%);
        border-right: 1px solid rgba(51, 65, 85, 0.72);
        box-shadow: 8px 0 32px -12px rgba(0, 0, 0, 0.55);
      }
      .th-sidebar.collapsed {
        width: 82px;
      }
      .th-sidebar-inner {
        position: sticky;
        top: 56px;
        max-height: calc(100vh - 60px);
        overflow-y: auto;
        padding: 16px 13px 24px;
        display: flex;
        flex-direction: column;
        gap: 12px;
        scrollbar-width: thin;
      }

      /* Soothing Team Hero Card */
      .th-brand-box {
        padding: 13px;
        border-radius: 17px;
        background: linear-gradient(135deg, rgba(238, 242, 255, 0.92) 0%, rgba(240, 249, 255, 0.85) 100%);
        border: 1px solid rgba(165, 180, 252, 0.45);
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      body[data-fest-wing="Sports"] .th-brand-box {
        background: linear-gradient(135deg, rgba(236, 253, 245, 0.92) 0%, rgba(240, 253, 250, 0.88) 100%);
        border-color: rgba(110, 231, 183, 0.5);
      }
      body.fest-dark .th-brand-box {
        background: linear-gradient(135deg, rgba(49, 46, 129, 0.34) 0%, rgba(15, 23, 42, 0.75) 100%);
        border-color: rgba(129, 140, 248, 0.30);
      }
      body.fest-dark[data-fest-wing="Sports"] .th-brand-box {
        background: linear-gradient(135deg, rgba(6, 78, 59, 0.38) 0%, rgba(15, 23, 42, 0.75) 100%);
        border-color: rgba(52, 211, 153, 0.30);
      }
      .th-brand-top {
        display: flex;
        align-items: center;
        gap: 11px;
      }
      .th-team-avatar {
        width: 44px;
        height: 44px;
        border-radius: 13px;
        background: linear-gradient(135deg, #4f46e5, #7c3aed);
        color: #ffffff;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: 'Outfit', sans-serif;
        font-size: 16px;
        font-weight: 900;
        letter-spacing: 0.03em;
        flex-shrink: 0;
        box-shadow: 0 8px 16px -6px rgba(79, 70, 229, 0.5);
      }
      body[data-fest-wing="Sports"] .th-team-avatar {
        background: linear-gradient(135deg, #059669, #0d9488);
        box-shadow: 0 8px 16px -6px rgba(5, 150, 105, 0.5);
      }
      .th-team-title {
        font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
        font-size: 15.5px;
        font-weight: 900;
        color: #0f172a;
        line-height: 1.2;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      body.fest-dark .th-team-title { color: #f8fafc; }
      .th-team-sub {
        font-size: 11px;
        font-weight: 700;
        color: #475569;
        margin-top: 2px;
      }
      body.fest-dark .th-team-sub { color: #94a3b8; }

      html body button.th-collapse-btn[type="button"] {
        margin-left: auto;
        width: 28px;
        height: 28px;
        border-radius: 9px;
        border: 1px solid rgba(148, 163, 184, 0.35);
        background-color: rgba(255, 255, 255, 0.88) !important;
        color: #334155 !important;
        -webkit-text-fill-color: #334155 !important;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 12px;
        font-weight: 900;
        cursor: pointer;
        flex-shrink: 0;
        transition: all 0.15s ease;
      }
      body.fest-dark button.th-collapse-btn[type="button"] {
        background-color: rgba(30, 41, 59, 0.88) !important;
        color: #e2e8f0 !important;
        -webkit-text-fill-color: #e2e8f0 !important;
        border-color: rgba(148, 163, 184, 0.28);
      }
      html body button.th-collapse-btn[type="button"]:hover {
        border-color: #4f46e5;
        transform: scale(1.06);
      }

      .th-sb-section-lbl {
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.09em;
        text-transform: uppercase;
        color: #64748b;
        padding: 0 8px;
        margin-bottom: -4px;
      }

      /* Soothing Navigation Pills */
      .th-nav-list {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      html body button.th-nav-btn[type="button"] {
        width: 100%;
        border: 1px solid transparent !important;
        background-color: transparent !important;
        color: #1e293b !important;
        -webkit-text-fill-color: #1e293b !important;
        display: flex;
        align-items: center;
        gap: 11px;
        padding: 8px 10px;
        border-radius: 14px;
        font-size: 13.5px;
        font-weight: 700;
        cursor: pointer;
        text-align: left;
        white-space: nowrap;
        transition: all 0.16s cubic-bezier(0.4, 0, 0.2, 1);
      }
      body.fest-dark button.th-nav-btn[type="button"] {
        color: #cbd5e1 !important;
        -webkit-text-fill-color: #cbd5e1 !important;
      }
      html body button.th-nav-btn[type="button"]:hover {
        background-color: rgba(79, 70, 229, 0.065) !important;
        border-color: rgba(99, 102, 241, 0.14) !important;
        transform: translateX(3px);
      }
      body[data-fest-wing="Sports"] button.th-nav-btn[type="button"]:hover {
        background-color: rgba(5, 150, 105, 0.075) !important;
        border-color: rgba(16, 185, 129, 0.16) !important;
      }
      body.fest-dark button.th-nav-btn[type="button"]:hover {
        background-color: rgba(255, 255, 255, 0.06) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }

      /* Active Soft Gradient Pill */
      html body button.th-nav-btn.active[type="button"] {
        background-color: #4f46e5 !important;
        background-image: linear-gradient(135deg, #4f46e5 0%, #6366f1 60%, #7c3aed 100%) !important;
        border-color: rgba(255, 255, 255, 0.15) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
        box-shadow: 0 10px 22px -8px rgba(79, 70, 229, 0.55) !important;
        transform: translateX(2px);
      }
      html body[data-fest-wing="Sports"] button.th-nav-btn.active[type="button"] {
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669 0%, #0d9488 60%, #0284c7 100%) !important;
        box-shadow: 0 10px 22px -8px rgba(5, 150, 105, 0.52) !important;
      }

      /* Pastel Squircle Icon Badges */
      .th-nav-ico {
        width: 34px;
        height: 34px;
        border-radius: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        transition: all 0.16s ease;
      }
      .th-t-indigo  { background: #eef2ff; color: #4f46e5; }
      .th-t-amber   { background: #fffbeb; color: #d97706; }
      .th-t-teal    { background: #f0fdfa; color: #0d9488; }
      .th-t-sky     { background: #f0f9ff; color: #0284c7; }
      .th-t-violet  { background: #f5f3ff; color: #7c3aed; }
      .th-t-blue    { background: #eff6ff; color: #2563eb; }
      .th-t-emerald { background: #ecfdf5; color: #059669; }
      .th-t-rose    { background: #fff1f2; color: #e11d48; }

      body.fest-dark .th-t-indigo  { background: rgba(79, 70, 229, 0.22); color: #a5b4fc; }
      body.fest-dark .th-t-amber   { background: rgba(217, 119, 6, 0.22); color: #fcd34d; }
      body.fest-dark .th-t-teal    { background: rgba(13, 148, 136, 0.22); color: #5eead4; }
      body.fest-dark .th-t-sky     { background: rgba(2, 132, 199, 0.22); color: #7dd3fc; }
      body.fest-dark .th-t-violet  { background: rgba(124, 58, 237, 0.22); color: #d8b4fe; }
      body.fest-dark .th-t-blue    { background: rgba(37, 99, 235, 0.22); color: #93c5fd; }
      body.fest-dark .th-t-emerald { background: rgba(5, 150, 105, 0.22); color: #6ee7b7; }
      body.fest-dark .th-t-rose    { background: rgba(225, 29, 72, 0.22); color: #fda4af; }

      .th-nav-btn.active .th-nav-ico {
        background: rgba(255, 255, 255, 0.22) !important;
        color: #ffffff !important;
      }

      .th-nav-text {
        display: flex;
        flex-direction: column;
        min-width: 0;
        line-height: 1.2;
      }
      .th-nav-lbl { font-size: 13.5px; font-weight: 800; }
      .th-nav-desc { font-size: 10.5px; font-weight: 600; opacity: 0.62; margin-top: 1px; }
      .th-nav-btn.active .th-nav-desc {
        opacity: 0.88;
        color: #e0e7ff !important;
        -webkit-text-fill-color: #e0e7ff !important;
      }

      .th-nav-badge {
        margin-left: auto;
        font-size: 11px;
        font-weight: 800;
        padding: 2px 8px;
        border-radius: 999px;
        background: rgba(148, 163, 184, 0.16);
        color: #334155 !important;
        -webkit-text-fill-color: #334155 !important;
      }
      body.fest-dark .th-nav-badge {
        background: rgba(255, 255, 255, 0.10);
        color: #cbd5e1 !important;
        -webkit-text-fill-color: #cbd5e1 !important;
      }
      .th-nav-btn.active .th-nav-badge {
        background: rgba(255, 255, 255, 0.22) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      .th-nav-badge.warn {
        background: #fef3c7 !important;
        color: #b45309 !important;
        -webkit-text-fill-color: #b45309 !important;
        border: 1px solid #fcd34d;
      }

      /* Calm Footer Logout */
      .th-sb-footer {
        margin-top: 4px;
        padding-top: 10px;
        border-top: 1px dashed rgba(148, 163, 184, 0.35);
      }
      html body button.th-nav-btn.logout[type="button"] {
        background-color: rgba(255, 241, 242, 0.72) !important;
        border-color: rgba(253, 164, 175, 0.45) !important;
        color: #be123c !important;
        -webkit-text-fill-color: #be123c !important;
      }
      html body button.th-nav-btn.logout[type="button"]:hover {
        background-color: #ffe4e6 !important;
        transform: translateX(2px);
      }
      body.fest-dark button.th-nav-btn.logout[type="button"] {
        background-color: rgba(159, 18, 57, 0.22) !important;
        border-color: rgba(251, 113, 133, 0.32) !important;
        color: #fda4af !important;
        -webkit-text-fill-color: #fda4af !important;
      }

      /* Collapsed Rail Mode */
      .th-sidebar.collapsed .th-brand-info,
      .th-sidebar.collapsed .th-sb-section-lbl,
      .th-sidebar.collapsed .th-nav-text,
      .th-sidebar.collapsed .th-nav-badge {
        display: none !important;
      }
      .th-sidebar.collapsed .th-brand-box {
        padding: 10px 6px;
        align-items: center;
      }
      .th-sidebar.collapsed .th-brand-top {
        flex-direction: column;
        gap: 6px;
      }
      .th-sidebar.collapsed .th-collapse-btn { margin-left: 0; }
      .th-sidebar.collapsed .th-nav-btn {
        justify-content: center !important;
        padding: 8px !important;
      }

      /* Mobile Horizontal Pill Dock */
      @media (max-width: 900px) {
        .th-shell { flex-direction: column; }
        .th-sidebar, .th-sidebar.collapsed {
          width: 100% !important;
          border-right: none;
          border-bottom: 1px solid rgba(203, 213, 225, 0.75);
          position: sticky;
          top: 50px;
          z-index: 45;
          box-shadow: 0 8px 20px -12px rgba(15, 23, 42, 0.12);
        }
        body.fest-dark .th-sidebar { border-bottom-color: rgba(51, 65, 85, 0.75); }
        .th-sidebar-inner {
          position: static;
          max-height: none;
          padding: 9px 10px;
          gap: 8px;
        }
        .th-brand-box { padding: 8px 11px; flex-direction: row; align-items: center; }
        .th-team-avatar { width: 34px; height: 34px; font-size: 13px; border-radius: 10px; }
        .th-collapse-btn, .th-sb-section-lbl, .th-sb-footer { display: none !important; }
        .th-nav-list {
          flex-direction: row;
          overflow-x: auto;
          gap: 6px;
          scrollbar-width: none;
        }
        .th-nav-list::-webkit-scrollbar { display: none; }
        html body button.th-nav-btn[type="button"] {
          width: auto !important;
          padding: 6px 12px 6px 7px !important;
          border-radius: 999px !important;
          gap: 7px !important;
          transform: none !important;
          background-color: rgba(241, 245, 249, 0.92) !important;
        }
        body.fest-dark button.th-nav-btn[type="button"] {
          background-color: rgba(30, 41, 59, 0.85) !important;
        }
        .th-nav-ico { width: 26px; height: 26px; border-radius: 999px; }
        .th-nav-ico svg { width: 14px; height: 14px; }
        .th-nav-desc, .th-nav-badge { display: none !important; }
        .th-nav-lbl { font-size: 12.5px; }
      }

      /* Main Content Area */
      .th-main {
        flex: 1;
        min-width: 0;
        padding: 20px 24px 38px;
      }
      @media (max-width: 900px) {
        .th-main { padding: 14px 12px 34px; }
      }
      .th-main-inner {
        max-width: 1200px;
        margin: 0 auto;
      }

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
        background-color: #4f46e5 !important;
        background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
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
      const [teams, cats, items, parts, regs, results, adjs, logs, scheds, sFiles] = await Promise.all([
        restGet('teams?select=*&order=name.asc'),
        restGet('categories?select=*&order=name.asc'),
        restGet('items?select=*&wing=in.(Arts,Sports)&_all_wings=1&order=name.asc'),
        restGet('participants?select=*&order=chest_no.asc'),
        restGet('registrations?select=*&wing=in.(Arts,Sports)&_all_wings=1'),
        restGet(`results?select=*&wing=eq.${activeWing}`),
        restGet(`point_adjustments?select=*&wing=eq.${activeWing}`),
        restGet(`candidate_changes?select=*&wing=eq.${activeWing}&order=created_at.desc`),
        restGet(`stage_schedules?select=id&wing=eq.${activeWing}`),
        restGet(`schedule_files?select=id&wing=eq.${activeWing}`)
      ]);

      st.teams = Array.isArray(teams) ? teams : [];
      st.categories = Array.isArray(cats) ? cats : [];
      st.allItems = Array.isArray(items) ? items : [];
      st.wingItems = st.allItems.filter(it => (it.wing || 'Arts') === activeWing);
      st.participants = Array.isArray(parts) ? parts : [];
      st.allRegistrations = Array.isArray(regs) ? regs : [];
      st.adjustments = Array.isArray(adjs) ? adjs : [];
      st.changeLogs = Array.isArray(logs) ? logs : [];
      st.scheduleCount = (Array.isArray(scheds) ? scheds.length : 0) + (Array.isArray(sFiles) ? sFiles.length : 0);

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
  // 6. LEGACY CLEANUP & SHELL MOUNTING
  // =========================================================
  function hideAllLegacyTeamUI() {
    const appRoot = document.getElementById('thAppRoot');
    if (!appRoot || isLoginScreenVisible()) return;

    const safeIds = new Set([
      'festWingSwitcherBar', 'thAppRoot', 'racTeamBanner', 'srTeamStudio',
      'toast', 'peStudentModal', 'peEmailModal'
    ]);

    // 1. Hide top-level non-app siblings (except header, switcher bar, scripts, styles, active modals)
    Array.from(document.body.children).forEach(el => {
      if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'HEADER') return;
      if (safeIds.has(el.id)) return;
      if (el.classList && (el.classList.contains('pe-modal-bg') || el.classList.contains('ms-modal'))) return;

      const hasPwd = Boolean(el.querySelector && el.querySelector('input[type="password"]'));
      if (!hasPwd) {
        el.setAttribute('data-th-legacy-hidden', '1');
      } else {
        // Inside any wrapper that holds the hidden login form, hide every sibling section that is NOT the login form
        const pwd = el.querySelector('input[type="password"]');
        let cur = pwd;
        while (cur && cur.parentElement && cur !== el) {
          Array.from(cur.parentElement.children).forEach(sib => {
            if (sib === cur || sib.contains(appRoot) || sib === appRoot) return;
            if (sib.tagName === 'HEADER' || sib.tagName === 'SCRIPT' || sib.tagName === 'STYLE') return;
            if (safeIds.has(sib.id)) return;
            sib.setAttribute('data-th-legacy-hidden', '1');
          });
          cur = cur.parentElement;
        }
      }
    });

    // 2. Also target any stray legacy block containing old tabs/cards outside #thAppRoot
    document.querySelectorAll('main, section, div').forEach(el => {
      if (el.closest('#thAppRoot') || el.contains(appRoot) || el.tagName === 'HEADER') return;
      if (el.hasAttribute('data-th-legacy-hidden')) return;
      if (el.querySelector && el.querySelector('input[type="password"]')) return;
      const txt = el.textContent || '';
      if ((/MY PARTICIPANTS/i.test(txt) && /TEAM POINTS/i.test(txt)) ||
          (/Add Team Participants/i.test(txt) && /Select Category/i.test(txt))) {
        let top = el;
        while (top.parentElement && top.parentElement !== document.body &&
               !top.parentElement.contains(appRoot) &&
               !top.parentElement.querySelector('input[type="password"]')) {
          top = top.parentElement;
        }
        top.setAttribute('data-th-legacy-hidden', '1');
      }
    });
  }

  function ensureShellStructure() {
    let root = document.getElementById('thAppRoot');
    if (root) {
      hideAllLegacyTeamUI();
      return root;
    }

    root = document.createElement('div');
    root.id = 'thAppRoot';
    root.innerHTML = `
      <div class="th-shell">
        <aside class="th-sidebar ${ui.collapsed ? 'collapsed' : ''}" id="thSidebar"></aside>
        <div class="th-main">
          <div class="th-main-inner">
            <div id="thBannerSlot"></div>
            <div id="thProgRegMount"></div>
            <div id="thDynamicView"></div>
            <div id="thNativeMount" style="display:none;"></div>
            <div id="smTeamScheduleMount" style="display:none;"></div>
          </div>
        </div>
      </div>
    `;

    const header = document.querySelector('header') || document.getElementById('festWingSwitcherBar');
    if (header && header.parentNode) header.parentNode.insertBefore(root, header.nextSibling);
    else document.body.appendChild(root);

    st.mounted = true;
    hideAllLegacyTeamUI();

    setTimeout(() => {
      hideAllLegacyTeamUI();
      if (root) root.dataset.thReady = String(Date.now());
    }, 180);
    setTimeout(() => {
      hideAllLegacyTeamUI();
      if (root) root.dataset.thReady = String(Date.now());
    }, 700);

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
    hideAllLegacyTeamUI();

    const sidebar = document.getElementById('thSidebar');
    const progMount = document.getElementById('thProgRegMount');
    const dynView = document.getElementById('thDynamicView');
    const nativeMount = document.getElementById('thNativeMount');
    const schedMount = document.getElementById('smTeamScheduleMount');

    sidebar.className = 'th-sidebar' + (ui.collapsed ? ' collapsed' : '');

    const myRegsCount = getMyTeamRegistrations().length;
    const myStusCount = getMyTeamStudents().length;
    const reqRegs = getMyRequiredItemRegs();
    const pendingReq = reqRegs.filter(r => !String(r.item_title || '').trim()).length;
    const liveSchedCount = typeof window.__SM_SCHEDULE_COUNT === 'number'
      ? window.__SM_SCHEDULE_COUNT
      : st.scheduleCount;

    const badges = {
      'program-reg': { val: myRegsCount, warn: false },
      'item-reg': pendingReq > 0 ? { val: `${pendingReq}!`, warn: true } : (reqRegs.length > 0 ? { val: reqRegs.length, warn: false } : null),
      'participants': { val: myStusCount, warn: false },
      'schedule': { val: liveSchedCount, warn: false, id: 'smTeamNavCount' }
    };

    const avatarCode = String(st.team.code || st.team.name || 'TM').trim().slice(0, 3).toUpperCase();

    sidebar.innerHTML = `
      <div class="th-sidebar-inner">
        <div class="th-brand-box">
          <div class="th-brand-top">
            <div class="th-team-avatar">${esc(avatarCode)}</div>
            <div class="th-brand-info" style="min-width:0;flex:1;">
              <div class="th-team-title">${esc(st.team.name)}</div>
              <div class="th-team-sub">${wingIcon} ${activeWing} • Code: ${esc(st.team.code || '-')}</div>
            </div>
            <button type="button" id="thToggleCollapse" class="th-collapse-btn" title="${ui.collapsed ? 'Expand Menu' : 'Collapse Menu'}">
              ${ui.collapsed ? '»' : '«'}
            </button>
          </div>
        </div>

        <div class="th-sb-section-lbl">Team Menu</div>
        <nav class="th-nav-list" aria-label="Team Portal Menu">
          ${NAV_ITEMS.map(item => {
            const b = badges[item.id];
            const btnId = item.id === 'schedule' ? 'id="smTeamNavBtn"' : '';
            return `
              <button type="button" ${btnId} class="th-nav-btn ${ui.tab === item.id ? 'active' : ''}" data-th-nav="${item.id}" title="${item.label}">
                <span class="th-nav-ico th-t-${item.tint}">${item.svg}</span>
                <span class="th-nav-text">
                  <span class="th-nav-lbl">${item.label}</span>
                  <span class="th-nav-desc">${item.desc}</span>
                </span>
                ${b ? `<span ${b.id ? `id="${b.id}"` : ''} class="th-nav-badge ${b.warn ? 'warn' : ''}">${b.val}</span>` : ''}
              </button>
            `;
          }).join('')}
        </nav>

        <div class="th-sb-footer">
          <button type="button" class="th-nav-btn logout" id="thLogoutBtn" title="Sign Out">
            <span class="th-nav-ico th-t-rose">
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
            </span>
            <span class="th-nav-text">
              <span class="th-nav-lbl">Logout</span>
              <span class="th-nav-desc">Sign out safely</span>
            </span>
          </button>
        </div>
      </div>
    `;

    progMount.style.display = ui.tab === 'program-reg' ? 'block' : 'none';
    nativeMount.style.display = ui.tab === 'participants' ? 'block' : 'none';
    if (schedMount) schedMount.style.display = ui.tab === 'schedule' ? 'block' : 'none';
    dynView.style.display = (!['program-reg', 'participants', 'schedule'].includes(ui.tab)) ? 'block' : 'none';

    if (ui.tab === 'schedule') {
      if (typeof window.smOpenTeamSchedule === 'function') window.smOpenTeamSchedule();
    } else {
      if (typeof window.smCloseTeamSchedule === 'function') window.smCloseTeamSchedule();
    }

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
    document.getElementById('thToggleCollapse')?.addEventListener('click', () => {
      ui.collapsed = !ui.collapsed;
      try { localStorage.setItem('th_sidebar_collapsed', ui.collapsed ? '1' : '0'); } catch (_) {}
      mountAndRenderHub();
    });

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

    window.addEventListener('fp:team-detected', () => {
      setTimeout(tryActivateTeamHub, 120);
      setTimeout(() => loadTeamHubData(true), 350);
    });

    let timer = null;
    const obs = new MutationObserver(() => {
      if (st.mounted) {
        adoptSharedWidgets();
        hideAllLegacyTeamUI();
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

    const poll = setInterval(() => {
      if (st.mounted) { clearInterval(poll); return; }
      if (!isLoginScreenVisible()) tryActivateTeamHub();
    }, 600);
    setTimeout(() => clearInterval(poll), 25000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();