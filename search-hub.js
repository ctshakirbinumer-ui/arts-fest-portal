// search-hub.js - Soothing 3-in-1 Admin Search Hub ("12. Search") + Exact 1–13 Admin Sidebar Reorder Manager
// Panels:
// 1) Candidate Search (Chest/Adm No -> Name, Section, Team, Total Score, Overall Rank, Section Rank + Program/Score Table)
// 2) Program Search (Code/Name -> Name, Section, Status + Candidate/Score Table)
// 3) Team Search (Code/Name -> Name, Score, Rank + Section-wise Score Breakdown Table)
// + Enforces exact 1–13 Admin Sidebar Menu Order without breaking any existing modules
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__shHubModuleLoaded) return;
  window.__shHubModuleLoaded = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const wingIcon = isSports ? '⚽' : '🎨';

  const SIDEBAR_ACTIVE_CLASSES = [
    'active', 'asb-active', 'tab-active', 'active-tab', 'is-active', 'selected',
    'bg-indigo-600', 'bg-purple-600', 'bg-violet-600', 'bg-emerald-600', 'bg-blue-600', 'text-white'
  ];

  // Lock custom 1-13 sidebar order so older modules' auto-reposition calls cannot yank buttons out of order
  window.__shCustomSidebarOrder = true;
  window.__shOrderingNow = false;
  (function installSidebarOrderGuard() {
    if (window.__shInsertGuardInstalled) return;
    window.__shInsertGuardInstalled = true;
    const origInsertAdj = Element.prototype.insertAdjacentElement;
    Element.prototype.insertAdjacentElement = function (pos, el) {
      if (
        window.__shCustomSidebarOrder &&
        !window.__shOrderingNow &&
        el &&
        (el.id === 'phStatusNavBtn' || el.id === 'prAdminNavBtn' || el.id === 'erAdminNavBtn' || el.id === 'shAdminNavBtn') &&
        el.isConnected
      ) {
        return el;
      }
      return origInsertAdj.call(this, pos, el);
    };
  })();

  const st = {
    fest: null,
    teams: [],
    categories: [],
    items: [],
    participants: [],
    registrations: [],
    results: [],
    schedules: [],
    adjustments: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    partsById: {},
    schedByItemId: {},
    regsByItemId: {},
    regsByPartId: {},
    resultsByItemId: {},
    resultsByPartId: {},
    loading: false,
    loaded: false,
    isActiveTab: false
  };

  const ui = {
    scoreMode: 'p_cp_extra', // 'p_cp_extra' | 'published' | 'all_entered'
    viewMode: 'grid',        // 'grid' | 'focus'
    focusPanel: 'candidate', // 'candidate' | 'program' | 'team'
    selectedPartId: '',
    selectedItemId: '',
    selectedTeamId: '',
    candQuery: '',
    progQuery: '',
    teamQuery: ''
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

  function normCompact(v) {
    return String(v ?? '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u0D00-\u0D7F]+/g, '');
  }

  function getAdmNo(p) {
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
  }

  function getStudentClass(p) {
    if (!p) return '';
    return String(p.class_name || p.student_class || p.class || p.std || p.division || '').trim();
  }

  function getStudentPhoto(p) {
    if (!p) return '';
    return String(p.photo_url || p.photo || p.avatar_url || '').trim();
  }

  function compareAdm(a, b) {
    const ra = getAdmNo(a);
    const rb = getAdmNo(b);
    const na = parseInt((ra.match(/\d+/) || ['999999999'])[0], 10);
    const nb = parseInt((rb.match(/\d+/) || ['999999999'])[0], 10);
    return na - nb || ra.localeCompare(rb) || String(a.name || '').localeCompare(String(b.name || ''));
  }

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || 'Individual'
    ).trim() || 'Individual';
  }

  function isGroupItem(item) {
    if (!item) return false;
    return Boolean(item.is_group || getItemType(item).toLowerCase() === 'group');
  }

  function getEffectiveResultStatus(item, resList) {
    const raw = String((item && item.result_status) || '').trim().toLowerCase();
    if (raw === 'published') return 'published';
    if (raw === 'checked' || raw === 'cp' || raw === 'checked_to_publish') return 'checked';
    if (raw === 'entered') return 'entered';
    if (raw === 'entering' || raw === 'draft') return 'entering';
    if (resList && resList.length > 0) return 'entered';
    return 'not_entered';
  }

  function statusMeta(code) {
    if (code === 'published') return { label: 'Published (P)', cls: 'sh-b-green', icon: '🚀' };
    if (code === 'checked') return { label: 'Checked to Publish (CP)', cls: 'sh-b-blue', icon: '✅' };
    if (code === 'entered') return { label: 'Entered', cls: 'sh-b-purple', icon: '📥' };
    if (code === 'entering') return { label: 'Entering (Draft)', cls: 'sh-b-amber', icon: '✍️' };
    return { label: 'Not Entered', cls: 'sh-b-slate', icon: '📋' };
  }

  function isStatusCounted(statusCode) {
    if (ui.scoreMode === 'all_entered') return true;
    if (ui.scoreMode === 'published') return statusCode === 'published';
    return statusCode === 'published' || statusCode === 'checked';
  }

  function getModeLabelShort() {
    if (ui.scoreMode === 'published') return 'P + Extra';
    if (ui.scoreMode === 'all_entered') return 'All Entered + Extra';
    return 'P + CP + Extra';
  }

  function posOrder(pos) {
    const s = String(pos || '').trim().toLowerCase();
    if (s.startsWith('1')) return 1;
    if (s.startsWith('2')) return 2;
    if (s.startsWith('3')) return 3;
    if (s && s !== 'none') return 4;
    return 5;
  }

  function formatPosPill(pos) {
    const s = String(pos || '').trim();
    if (!s || s.toLowerCase() === 'none') return '<span class="sh-muted">—</span>';
    const lo = s.toLowerCase();
    if (lo.startsWith('1')) return `<span class="sh-pos p1">🥇 ${esc(s)}</span>`;
    if (lo.startsWith('2')) return `<span class="sh-pos p2">🥈 ${esc(s)}</span>`;
    if (lo.startsWith('3')) return `<span class="sh-pos p3">🥉 ${esc(s)}</span>`;
    return `<span class="sh-pos px">${esc(s)}</span>`;
  }

  function formatGradePill(raw) {
    const s = String(raw || '').trim();
    const lo = s.toLowerCase();
    if (!s || lo === 'none' || lo === 'no grade' || s === '-') return '<span class="sh-muted">—</span>';
    const shortG = lo.includes('a') ? 'A' : (lo.includes('b') ? 'B' : (lo.includes('c') ? 'C' : s));
    return `<span class="sh-grade g-${esc(shortG.toLowerCase())}">${esc(shortG)}</span>`;
  }

  function formatRankTag(rank) {
    if (!rank) return '<span class="sh-muted">—</span>';
    const medal = rank === 1 ? '🥇 ' : (rank === 2 ? '🥈 ' : (rank === 3 ? '🥉 ' : ''));
    return `<span class="sh-rank-val">${medal}#${rank}</span>`;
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
      venue: isSports ? (f.sports_venue || f.venue || '') : (f.venue || ''),
      year: isSports ? (f.sports_year || f.year || '') : (f.year || ''),
      logo: isSports ? (f.sports_logo || '') : (f.arts_logo || '')
    };
  }

  // =========================================================
  // 1. NETWORK HELPER & LIVE AUTO-SYNC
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

    const res = await prevFetch(input, init);

    if (res.ok && ['POST', 'PATCH', 'DELETE'].includes(method) &&
        /\/rest\/v1\/(items|results|participants|registrations|teams|categories|stage_schedules|point_adjustments)/.test(rawUrl)) {
      clearTimeout(window.__shSyncTimer);
      window.__shSyncTimer = setTimeout(() => loadAllData(true), 450);
    }

    return res;
  };

  // =========================================================
  // 2. STYLES — CALM, SOOTHING, EYE-PLEASING MODERN UI
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('shHubStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'shHubStyles';
      style.textContent = `
        [data-sh-hidden-section="1"] {
          display: none !important;
        }

        /* Single Pseudo-Icon Override & Exact Alignment for 12. Search Sidebar Button */
        html body button[data-sh-pseudo-ico]::before {
          content: attr(data-sh-pseudo-ico) !important;
        }
        html body #shAdminNavBtn {
          width: 100% !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
          display: flex !important;
          align-items: center !important;
          justify-content: flex-start !important;
          margin-left: 0 !important;
          margin-right: 0 !important;
          overflow: hidden !important;
          transform: none !important;
        }
        #shAdminNavBtn .sh-sb-lbl {
          flex: 1 1 auto;
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          text-align: left;
        }

        /* Active Highlight for 12. Search */
        html body #shAdminNavBtn.sh-sb-active,
        html body #shAdminNavBtn.sh-sb-active[type="button"] {
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5 0%, #6366f1 55%, #7c3aed 100%) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          border-color: transparent !important;
          outline: none !important;
          box-shadow: 0 8px 20px -6px rgba(79, 70, 229, 0.52) !important;
          transform: none !important;
        }
        html body[data-fest-wing="Sports"] #shAdminNavBtn.sh-sb-active,
        html body[data-fest-wing="Sports"] #shAdminNavBtn.sh-sb-active[type="button"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669 0%, #0d9488 60%, #0284c7 100%) !important;
          box-shadow: 0 8px 20px -6px rgba(5, 150, 105, 0.50) !important;
        }
        html body #shAdminNavBtn.sh-sb-active * {
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }

        /* Cleanly De-Highlight Other Sidebar Buttons when 12. Search is Active */
        html body aside button[data-sh-inactive="1"],
        html body [id*="sidebar" i] button[data-sh-inactive="1"],
        html body [class*="sidebar" i] button[data-sh-inactive="1"],
        html body button[data-sh-inactive="1"] {
          background-color: transparent !important;
          background-image: none !important;
          color: #334155 !important;
          -webkit-text-fill-color: #334155 !important;
          box-shadow: none !important;
          border-color: transparent !important;
          outline: none !important;
          transform: none !important;
        }
        html body button[data-sh-inactive="1"] * {
          color: inherit !important;
          -webkit-text-fill-color: inherit !important;
        }
        html body.fest-dark button[data-sh-inactive="1"] {
          color: #cbd5e1 !important;
          -webkit-text-fill-color: #cbd5e1 !important;
        }

        /* =====================================================
           SEARCH HUB — SOOTHING PASTEL GLASS CANVAS
           ===================================================== */
        #section-search-hub {
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
        }

        .sh-shell {
          background: linear-gradient(180deg, rgba(248, 250, 255, 0.96) 0%, rgba(244, 249, 252, 0.96) 100%);
          border: 1px solid #e2e8f0;
          border-radius: 26px;
          padding: 20px 22px 24px;
          box-shadow: 0 18px 46px -22px rgba(30, 41, 59, 0.14);
        }
        body.fest-dark .sh-shell {
          background: linear-gradient(180deg, rgba(15, 23, 42, 0.96) 0%, rgba(15, 23, 42, 0.92) 100%);
          border-color: #334155;
          color: #f8fafc;
        }

        .sh-topbar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 18px;
          padding-bottom: 14px;
          border-bottom: 1px solid rgba(148, 163, 184, 0.22);
        }
        .sh-page-title {
          margin: 0;
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 21px;
          font-weight: 900;
          letter-spacing: -0.01em;
          color: #0f172a;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        body.fest-dark .sh-page-title { color: #f8fafc; }
        .sh-page-sub {
          margin: 3px 0 0;
          font-size: 12.5px;
          color: #64748b;
          font-weight: 500;
        }
        body.fest-dark .sh-page-sub { color: #94a3b8; }

        .sh-controls {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
        }
        .sh-seg {
          display: inline-flex;
          padding: 3px;
          border-radius: 12px;
          background: #eef2f7;
          border: 1px solid #dde5ef;
          gap: 3px;
        }
        body.fest-dark .sh-seg { background: #1e293b; border-color: #334155; }
        html body button.sh-seg-btn[type="button"] {
          border: none !important;
          background: transparent !important;
          color: #475569 !important;
          -webkit-text-fill-color: #475569 !important;
          padding: 6px 11px;
          border-radius: 9px;
          font-size: 11.5px;
          font-weight: 800;
          cursor: pointer;
          white-space: nowrap;
          transition: all 0.14s ease;
        }
        body.fest-dark button.sh-seg-btn[type="button"] {
          color: #cbd5e1 !important;
          -webkit-text-fill-color: #cbd5e1 !important;
        }
        html body button.sh-seg-btn.active[type="button"] {
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5, #6366f1) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          box-shadow: 0 4px 12px -4px rgba(79, 70, 229, 0.48);
        }
        html body[data-fest-wing="Sports"] button.sh-seg-btn.active[type="button"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        }

        html body button.sh-btn[type="button"] {
          border: 1px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #1e293b !important;
          -webkit-text-fill-color: #1e293b !important;
          padding: 7px 12px;
          border-radius: 11px;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          white-space: nowrap;
          transition: all 0.14s ease;
        }
        html body button.sh-btn[type="button"]:hover {
          border-color: #6366f1 !important;
          transform: translateY(-1px);
        }
        body.fest-dark button.sh-btn[type="button"] {
          background-color: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }
        html body button.sh-btn.pdf[type="button"] {
          border: none !important;
          background-color: #0f766e !important;
          background-image: linear-gradient(135deg, #0f766e, #0d9488) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }

        /* Focus Tab Switcher (only shown in Focus Mode) */
        .sh-focus-tabs {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-bottom: 14px;
        }
        html body button.sh-ftab[type="button"] {
          border: 1.5px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #334155 !important;
          -webkit-text-fill-color: #334155 !important;
          padding: 8px 16px;
          border-radius: 13px;
          font-size: 13px;
          font-weight: 800;
          cursor: pointer;
        }
        html body button.sh-ftab.active[type="button"] {
          border-color: transparent !important;
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5, #7c3aed) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        body.fest-dark button.sh-ftab:not(.active)[type="button"] {
          background-color: #1e293b !important;
          border-color: #475569 !important;
          color: #e2e8f0 !important;
          -webkit-text-fill-color: #e2e8f0 !important;
        }

        /* 3-Panel Grid */
        .sh-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 16px;
          align-items: start;
        }
        .sh-grid.focus-mode {
          grid-template-columns: minmax(0, 1fr);
          max-width: 880px;
          margin: 0 auto;
        }
        @media (max-width: 1240px) {
          .sh-grid:not(.focus-mode) {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 820px) {
          .sh-grid:not(.focus-mode) {
            grid-template-columns: minmax(0, 1fr);
          }
        }

        /* Individual Soothing Search Card */
        .sh-card {
          background: #ffffff;
          border-radius: 22px;
          border: 1.5px solid #e2e8f0;
          box-shadow: 0 12px 30px -18px rgba(15, 23, 42, 0.16);
          overflow: visible;
          display: flex;
          flex-direction: column;
        }
        body.fest-dark .sh-card {
          background: #0f172a;
          border-color: #334155;
        }
        .sh-card.cand-theme { border-top: 4px solid #6366f1; }
        .sh-card.prog-theme { border-top: 4px solid #10b981; }
        .sh-card.team-theme { border-top: 4px solid #8b5cf6; }

        .sh-card-head {
          padding: 15px 16px 14px;
          border-radius: 18px 18px 0 0;
          border-bottom: 1px solid #e2e8f0;
        }
        .sh-card.cand-theme .sh-card-head {
          background: linear-gradient(135deg, #eef2ff 0%, #f0f9ff 100%);
        }
        .sh-card.prog-theme .sh-card-head {
          background: linear-gradient(135deg, #ecfdf5 0%, #f0fdfa 100%);
        }
        .sh-card.team-theme .sh-card-head {
          background: linear-gradient(135deg, #f5f3ff 0%, #fdf4ff 100%);
        }
        body.fest-dark .sh-card .sh-card-head {
          background: rgba(30, 41, 59, 0.72) !important;
          border-color: #334155;
        }

        .sh-card-title-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 10px;
        }
        .sh-card-title {
          margin: 0;
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 16.5px;
          font-weight: 900;
          display: flex;
          align-items: center;
          gap: 7px;
        }
        .sh-card.cand-theme .sh-card-title { color: #312e81; }
        .sh-card.prog-theme .sh-card-title { color: #065f46; }
        .sh-card.team-theme .sh-card-title { color: #5b21b6; }
        body.fest-dark .sh-card .sh-card-title { color: #f8fafc !important; }

        /* Dual Input (Type-to-Search + Clean Dropdown) */
        .sh-picker-stack {
          display: flex;
          flex-direction: column;
          gap: 7px;
        }
        .sh-ac-wrap { position: relative; }
        .sh-inp, .sh-sel {
          width: 100% !important;
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 12px !important;
          padding: 8px 11px !important;
          font-size: 12.5px !important;
          font-weight: 700 !important;
          background: rgba(255, 255, 255, 0.96) !important;
          color: #0f172a !important;
          outline: none;
          box-sizing: border-box;
          font-family: inherit;
          transition: border-color 0.14s ease, box-shadow 0.14s ease;
        }
        .sh-inp:focus, .sh-sel:focus {
          border-color: #6366f1 !important;
          box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.15) !important;
        }
        body.fest-dark .sh-inp, body.fest-dark .sh-sel {
          background: #0f172a !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
        }

        .sh-ac-list {
          position: absolute;
          top: calc(100% + 4px);
          left: 0;
          right: 0;
          z-index: 950;
          max-height: 240px;
          overflow-y: auto;
          background: #ffffff;
          border: 1.5px solid #c7d2fe;
          border-radius: 13px;
          box-shadow: 0 18px 36px -12px rgba(15, 23, 42, 0.28);
          padding: 4px;
        }
        body.fest-dark .sh-ac-list { background: #0f172a; border-color: #475569; }
        .sh-ac-item {
          padding: 7px 9px;
          border-radius: 9px;
          cursor: pointer;
          font-size: 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
        }
        .sh-ac-item:hover { background: #eef2ff; }
        body.fest-dark .sh-ac-item:hover { background: rgba(99, 102, 241, 0.24); }

        /* Card Body & Details Box */
        .sh-card-body {
          padding: 14px 16px 16px;
          display: flex;
          flex-direction: column;
          gap: 13px;
        }

        .sh-info-box {
          padding: 13px 14px;
          border-radius: 16px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
        }
        body.fest-dark .sh-info-box {
          background: rgba(30, 41, 59, 0.56);
          border-color: #334155;
        }

        .sh-profile-top {
          display: flex;
          align-items: center;
          gap: 11px;
          margin-bottom: 10px;
        }
        .sh-avatar {
          width: 48px;
          height: 48px;
          border-radius: 14px;
          object-fit: cover;
          border: 2px solid #c7d2fe;
          flex-shrink: 0;
        }
        .sh-avatar-init {
          width: 48px;
          height: 48px;
          border-radius: 14px;
          background: linear-gradient(135deg, #e0e7ff, #dbeafe);
          color: #3730a3;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-weight: 900;
          font-size: 16px;
          flex-shrink: 0;
        }
        body.fest-dark .sh-avatar-init { background: #312e81; color: #e0e7ff; }

        .sh-kv-list {
          display: flex;
          flex-direction: column;
          gap: 5px;
          font-size: 12.5px;
        }
        .sh-kv {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 8px;
        }
        .sh-k {
          font-size: 11px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #64748b;
          flex-shrink: 0;
        }
        body.fest-dark .sh-k { color: #94a3b8; }
        .sh-v {
          font-weight: 800;
          text-align: right;
          color: #0f172a;
        }
        body.fest-dark .sh-v { color: #f8fafc; }

        /* Soothing Metric Tiles (Total Score, Overall Rank, Section Rank) */
        .sh-metric-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 8px;
          margin-top: 11px;
        }
        .sh-metric-grid.two {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .sh-metric {
          padding: 9px 8px;
          border-radius: 13px;
          background: #ffffff;
          border: 1px solid #e2e8f0;
          text-align: center;
        }
        body.fest-dark .sh-metric { background: #0f172a; border-color: #334155; }
        .sh-metric.accent-indigo { background: #eef2ff; border-color: #c7d2fe; }
        .sh-metric.accent-mint { background: #ecfdf5; border-color: #a7f3d0; }
        .sh-metric.accent-violet { background: #f5f3ff; border-color: #ddd6fe; }
        body.fest-dark .sh-metric.accent-indigo { background: rgba(79, 70, 229, 0.22); border-color: rgba(129, 140, 248, 0.4); }
        body.fest-dark .sh-metric.accent-mint { background: rgba(16, 185, 129, 0.20); border-color: rgba(52, 211, 153, 0.4); }
        body.fest-dark .sh-metric.accent-violet { background: rgba(139, 92, 246, 0.22); border-color: rgba(167, 139, 250, 0.4); }

        .sh-m-lbl {
          font-size: 9.5px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          color: #475569;
          line-height: 1.2;
        }
        body.fest-dark .sh-m-lbl { color: #cbd5e1; }
        .sh-m-sub {
          font-size: 8.5px;
          opacity: 0.7;
          font-weight: 700;
        }
        .sh-m-val {
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 20px;
          font-weight: 900;
          margin-top: 3px;
          color: #0f172a;
        }
        body.fest-dark .sh-m-val { color: #f8fafc; }
        .sh-rank-val { font-weight: 900; }

        /* Grouped Header Clean Tables (Matching Screenshot Columns!) */
        .sh-tbl-wrap {
          width: 100%;
          overflow-x: auto;
          border: 1.5px solid #e2e8f0;
          border-radius: 15px;
          background: #ffffff;
        }
        body.fest-dark .sh-tbl-wrap { background: #0f172a; border-color: #334155; }
        .sh-tbl {
          width: 100%;
          border-collapse: collapse;
          font-size: 11.8px;
        }
        .sh-tbl thead tr.grp-row th {
          background: #eef2ff !important;
          color: #312e81 !important;
          font-size: 10px;
          font-weight: 900;
          text-transform: uppercase;
          letter-spacing: 0.06em;
          text-align: center;
          padding: 6px 6px !important;
          border-bottom: 1px solid #dbeafe !important;
        }
        .sh-card.prog-theme .sh-tbl thead tr.grp-row th {
          background: #ecfdf5 !important;
          color: #065f46 !important;
          border-bottom-color: #a7f3d0 !important;
        }
        .sh-card.team-theme .sh-tbl thead tr.grp-row th {
          background: #f5f3ff !important;
          color: #5b21b6 !important;
          border-bottom-color: #ddd6fe !important;
        }
        body.fest-dark .sh-tbl thead tr.grp-row th {
          background: #1e293b !important;
          color: #e2e8f0 !important;
          border-bottom-color: #334155 !important;
        }
        .sh-tbl thead tr.col-row th {
          background: #f8fafc !important;
          color: #475569 !important;
          font-size: 10px;
          font-weight: 800;
          text-transform: uppercase;
          padding: 7px 7px !important;
          text-align: left;
          border-bottom: 1.5px solid #e2e8f0 !important;
          white-space: nowrap;
        }
        body.fest-dark .sh-tbl thead tr.col-row th {
          background: rgba(30, 41, 59, 0.72) !important;
          color: #cbd5e1 !important;
          border-bottom-color: #334155 !important;
        }
        .sh-tbl th.num, .sh-tbl td.num { text-align: center; }
        .sh-tbl td {
          padding: 7.5px 7px !important;
          border-bottom: 1px solid #f1f5f9 !important;
          vertical-align: middle;
        }
        .sh-tbl tbody tr:nth-child(even) { background: rgba(248, 250, 252, 0.78); }
        .sh-tbl tbody tr:hover { background: rgba(238, 242, 255, 0.58); }
        body.fest-dark .sh-tbl td { border-color: rgba(51, 65, 85, 0.5) !important; }
        body.fest-dark .sh-tbl tbody tr:nth-child(even) { background: rgba(30, 41, 59, 0.34); }
        body.fest-dark .sh-tbl tbody tr:hover { background: rgba(99, 102, 241, 0.14); }
        .sh-tbl tfoot td {
          background: #f5f3ff !important;
          font-weight: 900;
          border-top: 1.5px solid #ddd6fe !important;
          padding: 9px 8px !important;
        }
        body.fest-dark .sh-tbl tfoot td {
          background: rgba(91, 33, 182, 0.24) !important;
          border-top-color: #6d28d9 !important;
        }

        /* Section Score Progress Bar */
        .sh-sec-bar-bg {
          width: 100%;
          height: 5px;
          border-radius: 999px;
          background: #ede9fe;
          margin-top: 4px;
          overflow: hidden;
        }
        .sh-sec-bar-fill {
          height: 100%;
          border-radius: 999px;
          background: linear-gradient(90deg, #8b5cf6, #6366f1);
        }
        body.fest-dark .sh-sec-bar-bg { background: #1e293b; }

        /* Badges & Interactive Cross-Links */
        .sh-badge {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 10.5px;
          font-weight: 800;
          white-space: nowrap;
        }
        .sh-b-green { background: #dcfce7; color: #166534; }
        .sh-b-blue { background: #dbeafe; color: #1d4ed8; }
        .sh-b-amber { background: #fef3c7; color: #92400e; }
        .sh-b-purple { background: #f3e8ff; color: #6b21a8; }
        .sh-b-slate { background: #f1f5f9; color: #475569; }
        body.fest-dark .sh-b-slate { background: #1e293b; color: #cbd5e1; }

        .sh-pos {
          display: inline-flex;
          align-items: center;
          padding: 2px 7px;
          border-radius: 999px;
          font-size: 10.5px;
          font-weight: 900;
          white-space: nowrap;
        }
        .sh-pos.p1 { background: #fef3c7; color: #92400e; }
        .sh-pos.p2 { background: #e2e8f0; color: #334155; }
        .sh-pos.p3 { background: #ffedd5; color: #9a3412; }
        .sh-pos.px { background: #e0e7ff; color: #3730a3; }

        .sh-grade {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 22px;
          padding: 2px 6px;
          border-radius: 7px;
          font-size: 10.5px;
          font-weight: 900;
        }
        .sh-grade.g-a { background: #dcfce7; color: #166534; }
        .sh-grade.g-b { background: #dbeafe; color: #1d4ed8; }
        .sh-grade.g-c { background: #fef3c7; color: #92400e; }

        .sh-muted { opacity: 0.45; font-weight: 700; }

        html body button.sh-xlink[type="button"] {
          border: none !important;
          background: transparent !important;
          padding: 0 !important;
          font-size: inherit;
          font-weight: 800;
          color: #1e293b !important;
          -webkit-text-fill-color: #1e293b !important;
          text-align: left;
          cursor: pointer;
          text-decoration: underline;
          text-decoration-color: rgba(99, 102, 241, 0.32);
          text-underline-offset: 2px;
        }
        html body button.sh-xlink[type="button"]:hover {
          color: #4f46e5 !important;
          -webkit-text-fill-color: #4f46e5 !important;
          text-decoration-color: #4f46e5;
        }
        body.fest-dark button.sh-xlink[type="button"] {
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }

        .sh-empty {
          text-align: center;
          padding: 26px 14px;
          border: 1.5px dashed #cbd5e1;
          border-radius: 15px;
          color: #64748b;
          font-size: 12.5px;
          font-weight: 600;
        }
        body.fest-dark .sh-empty { border-color: #334155; color: #94a3b8; }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 3. EXACT 1–13 ADMIN SIDEBAR ORDER & "12. Search" BUTTON MANAGER
  // =========================================================
  function ensureSearchSection() {
    let sec = document.getElementById('section-search-hub');
    if (sec) return sec;

    const refSec = document.getElementById('section-results') || document.getElementById('section-items');
    if (!refSec || !refSec.parentElement) return null;

    sec = document.createElement('section');
    sec.id = 'section-search-hub';
    sec.className = 'hidden';
    sec.style.display = 'none';
    refSec.parentElement.appendChild(sec);
    return sec;
  }

  function findSidebarContainer() {
    const btns = Array.from(document.querySelectorAll('aside button, nav button, [id*="sidebar" i] button, [class*="sidebar" i] button'));
    const anchor = btns.find(b => /Fest\s*Info|Categories|Items/i.test((b.textContent || '').trim()));
    return anchor ? anchor.parentElement : null;
  }

  function updateButtonLabelSafe(btn, newLabel) {
    if (!btn) return;
    // 1. Custom buttons with dedicated label span
    const lblSpan = btn.querySelector('.er-sb-lbl, .ph-sb-lbl, .pr-sb-lbl, .sh-sb-lbl');
    if (lblSpan) {
      if (lblSpan.textContent !== newLabel) lblSpan.textContent = newLabel;
      return;
    }

    // 2. Native buttons -> update the text node holding the English title without touching icons/badges
    const walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      const parentEl = node.parentElement;
      if (parentEl && /count|badge/i.test((parentEl.id || '') + ' ' + (parentEl.className || ''))) continue;
      const val = node.nodeValue || '';
      if (/[a-zA-Z]{3,}/.test(val)) {
        const leadingEmoji = val.match(/^(\s*[^\w\s.,:;!?()-]+\s*)/);
        const prefix = leadingEmoji ? leadingEmoji[1] : '';
        const target = prefix + newLabel;
        if (node.nodeValue !== target) node.nodeValue = target;
        return;
      }
    }
  }

  function setSingleSidebarIconForSearch(btn) {
    const emoji = '🔍';
    const label = '12. Search';
    const beforeContent = getComputedStyle(btn, '::before').content;
    const hasPseudoIcon = Boolean(
      beforeContent &&
      beforeContent !== 'none' &&
      beforeContent !== 'normal' &&
      beforeContent !== '""' &&
      beforeContent !== "''"
    );

    Array.from(btn.attributes).forEach(attr => {
      if (attr.name.startsWith('data-') && !attr.name.startsWith('data-sh-')) {
        const val = String(attr.value || '').trim();
        if (val && val.length <= 6 && !/[a-zA-Z0-9]/.test(val)) {
          btn.setAttribute(attr.name, emoji);
        }
      }
    });

    if (hasPseudoIcon) {
      btn.setAttribute('data-sh-pseudo-ico', emoji);
      btn.innerHTML = `<span class="sh-sb-lbl">${esc(label)}</span>`;
      return;
    }

    const iconChild = Array.from(btn.children).find(ch =>
      ch.querySelector('svg') ||
      /ico|icon/i.test(ch.className || '') ||
      (ch.children.length === 0 && ch.textContent.trim().length > 0 && ch.textContent.trim().length <= 6 && !/[a-zA-Z0-9]/.test(ch.textContent.trim()))
    );

    if (iconChild) {
      const preserved = iconChild.cloneNode(true);
      preserved.textContent = emoji;
      btn.innerHTML = '';
      btn.appendChild(preserved);
      const lbl = document.createElement('span');
      lbl.className = 'sh-sb-lbl';
      lbl.textContent = label;
      btn.appendChild(lbl);
    } else {
      btn.innerHTML = `<span style="margin-right:8px;flex-shrink:0;">${emoji}</span><span class="sh-sb-lbl">${esc(label)}</span>`;
    }
  }

  function ensureSearchSidebarButton(container) {
    let btn = document.getElementById('shAdminNavBtn');
    if (btn) return btn;
    if (!container) return null;

    const template = Array.from(container.querySelectorAll('button')).find(b =>
      /Items|Categories|Fest\s*Info/i.test((b.textContent || '').trim())
    ) || container.querySelector('button');

    if (!template) return null;

    btn = template.cloneNode(true);
    btn.id = 'shAdminNavBtn';
    btn.type = 'button';
    btn.removeAttribute('onclick');
    btn.removeAttribute('data-section');
    btn.removeAttribute('data-target');
    btn.removeAttribute('data-tab');
    btn.removeAttribute('data-er-pseudo-ico');
    btn.removeAttribute('data-ph-pseudo-ico');
    btn.removeAttribute('data-pr-pseudo-ico');
    btn.removeAttribute('data-er-is-gallery-btn');
    btn.classList.remove(...SIDEBAR_ACTIVE_CLASSES, 'er-sb-active', 'ph-sb-active', 'pr-sb-active', 'er-gallery-nav-btn');
    btn.title = '12. Search — Candidate, Program & Team Instant Search';

    window.__shOrderingNow = true;
    try {
      container.appendChild(btn);
    } finally {
      window.__shOrderingNow = false;
    }

    setSingleSidebarIconForSearch(btn);

    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      openSearchTab();
    });

    return btn;
  }

  function identifyMenuSlot(btn) {
    if (!btn) return null;
    if (btn.id === 'phStatusNavBtn') return { key: 'hidden_status', order: 99, label: '', hide: true };
    if (btn.id === 'amAllTeamsNavBtn') return { key: 'all_teams_progs', order: 7, label: `7. ${activeWing} Programs & All-Teams Participants` };
    if (btn.id === 'amJudgingNavBtn') return { key: 'judging', order: 8, label: '8. Judging List' };
    if (btn.id === 'erAdminNavBtn') return { key: 'entered_res', order: 10, label: '10. Entered Results' };
    if (btn.id === 'prAdminNavBtn') return { key: 'print', order: 11, label: '11. Print' };
    if (btn.id === 'shAdminNavBtn') return { key: 'search', order: 13, label: '13. Search' };

    const t = (btn.textContent || '').trim();
    if (/Fest\s*Info/i.test(t)) return { key: 'fest', order: 1, label: '1. Fest Info' };
    if (/Teams/i.test(t) && !/All-Teams/i.test(t)) return { key: 'teams', order: 2, label: '2. Teams & Pin' };
    if (/Categories/i.test(t)) return { key: 'cats', order: 3, label: '3. Categories' };
    if (/\bItems\b/i.test(t)) return { key: 'items', order: 4, label: '4. Items' };
    if (/Participants\s*Status/i.test(t)) return { key: 'hidden_status', order: 99, label: '', hide: true };
    if (/\bParticipants\b/i.test(t) && !/All-Teams/i.test(t)) return { key: 'parts', order: 5, label: '5. Participants' };
    if (/Registration/i.test(t)) return { key: 'regs', order: 6, label: '6. Registration & Codes' };
    if (/All-Teams\s+Participants/i.test(t)) return { key: 'all_teams_progs', order: 7, label: `7. ${activeWing} Programs & All-Teams Participants` };
    if (/Judging\s*List/i.test(t)) return { key: 'judging', order: 8, label: '8. Judging List' };
    if (/Entered\s*Results/i.test(t)) return { key: 'entered_res', order: 10, label: '10. Entered Results' };
    if (/\bResults\b/i.test(t)) return { key: 'results', order: 9, label: '9. Results' };
    if (/^\d*\.?\s*Print\b/i.test(t)) return { key: 'print', order: 11, label: '11. Print' };
    if (/Stage\s*Schedule/i.test(t)) return { key: 'schedule', order: 12, label: '12. Stage Schedule' };
    if (/\bGallery\b/i.test(t)) return { key: 'gallery', order: 14, label: '14. Gallery' };
    return null;
  }

  function enforceExactSidebarOrder() {
    const container = findSidebarContainer();
    if (!container) return;

    ensureSearchSidebarButton(container);

    const directButtons = Array.from(container.children).filter(el => el.tagName === 'BUTTON');
    if (directButtons.length < 5) return;

    const classified = [];
    const extras = [];

    directButtons.forEach(btn => {
      const info = identifyMenuSlot(btn);
      if (info) {
        if (info.hide) {
          btn.style.setProperty('display', 'none', 'important');
          extras.push(btn);
          return;
        }
        if (info.key === 'gallery') btn.dataset.erGalFixed = '1';
        updateButtonLabelSafe(btn, info.label);
        classified.push({ btn, order: info.order });
      } else {
        extras.push(btn);
      }
    });

    classified.sort((a, b) => a.order - b.order);
    const desired = [...classified.map(x => x.btn), ...extras];

    let needsReorder = false;
    for (let i = 0; i < desired.length; i++) {
      if (directButtons[i] !== desired[i]) {
        needsReorder = true;
        break;
      }
    }

    if (needsReorder) {
      window.__shOrderingNow = true;
      try {
        desired.forEach(btn => container.appendChild(btn));
      } finally {
        window.__shOrderingNow = false;
      }
    }
  }

  function setSidebarHighlightForSearch(activeBtn) {
    const container = findSidebarContainer();
    if (!container) return;

    Array.from(container.querySelectorAll('button')).forEach(b => {
      if (b === activeBtn) {
        b.removeAttribute('data-sh-inactive');
        b.removeAttribute('data-er-inactive');
        b.removeAttribute('data-ph-inactive');
        b.removeAttribute('data-pr-inactive');
        b.style.removeProperty('background');
        b.style.removeProperty('background-color');
        b.style.removeProperty('background-image');
        b.style.removeProperty('box-shadow');
        b.style.removeProperty('border-color');
        b.style.removeProperty('transform');
        b.classList.add('sh-sb-active');
      } else {
        b.classList.remove('sh-sb-active', 'er-sb-active', 'ph-sb-active', 'pr-sb-active', ...SIDEBAR_ACTIVE_CLASSES);
        b.removeAttribute('data-er-white-text');
        b.setAttribute('data-sh-inactive', '1');
        b.style.setProperty('background', 'transparent', 'important');
        b.style.setProperty('background-image', 'none', 'important');
        b.style.setProperty('box-shadow', 'none', 'important');
        b.style.setProperty('border-color', 'transparent', 'important');
        b.style.setProperty('transform', 'none', 'important');
      }
    });
  }

  function clearSidebarHighlightForSearch() {
    const container = findSidebarContainer();
    if (!container) return;

    Array.from(container.querySelectorAll('button')).forEach(b => {
      b.classList.remove('sh-sb-active');
      b.removeAttribute('data-sh-inactive');
      b.style.removeProperty('background');
      b.style.removeProperty('background-color');
      b.style.removeProperty('background-image');
      b.style.removeProperty('box-shadow');
      b.style.removeProperty('border-color');
      b.style.removeProperty('transform');
    });
  }

  function openSearchTab() {
    const sec = ensureSearchSection();
    if (!sec) return;
    st.isActiveTab = true;

    const parent = sec.parentElement;
    if (parent) {
      Array.from(parent.children).forEach(ch => {
        if (ch === sec) return;
        if (ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE' || ch.tagName === 'HEADER' || ch.tagName === 'ASIDE') return;
        if (ch.id === 'festWingSwitcherBar' || ch.id === 'msAdminPowerBar') return;
        ch.setAttribute('data-sh-hidden-section', '1');
      });
    }

    const galSec = document.getElementById('section-gallery') || document.querySelector('[data-er-gal-root="1"]');
    if (galSec && galSec !== sec) galSec.setAttribute('data-sh-hidden-section', '1');

    sec.removeAttribute('data-er-hidden-section');
    sec.removeAttribute('data-ph-hidden-section');
    sec.removeAttribute('data-pr-hidden-section');
    sec.removeAttribute('data-sh-hidden-section');
    sec.classList.remove('hidden');
    sec.style.display = 'block';

    const btn = document.getElementById('shAdminNavBtn');
    if (btn) {
      setSidebarHighlightForSearch(btn);
      setTimeout(() => { if (st.isActiveTab) setSidebarHighlightForSearch(btn); }, 80);
    }

    renderSearchHub();
    loadAllData(true);
  }

  function closeSearchTab() {
    if (!st.isActiveTab) return;
    st.isActiveTab = false;

    document.querySelectorAll('[data-sh-hidden-section="1"]').forEach(el => {
      el.removeAttribute('data-sh-hidden-section');
    });

    const sec = document.getElementById('section-search-hub');
    if (sec) {
      sec.style.display = 'none';
      sec.classList.add('hidden');
    }

    clearSidebarHighlightForSearch();
  }

  // =========================================================
  // 4. DATA LOADER & SCORE / RANK ENGINE
  // =========================================================
  async function loadAllData(silent = false) {
    if (st.loading) return;
    st.loading = true;
    try {
      const [festArr, teams, cats, items, parts, regs, results, scheds, adjs] = await Promise.all([
        restGet('fest_settings?select=*&limit=1'),
        restGet('teams?select=*&order=name.asc'),
        restGet('categories?select=*&order=id.asc'),
        restGet(`items?select=*&wing=eq.${activeWing}&order=name.asc`),
        restGet('participants?select=*'),
        restGet(`registrations?select=*&wing=eq.${activeWing}`),
        restGet(`results?select=*&wing=eq.${activeWing}&order=created_at.asc`),
        restGet(`stage_schedules?select=*&wing=eq.${activeWing}`),
        restGet(`point_adjustments?select=*&wing=eq.${activeWing}`)
      ]);

      st.fest = (Array.isArray(festArr) && festArr[0]) || null;
      st.teams = Array.isArray(teams) ? teams : [];
      st.categories = Array.isArray(cats) ? cats : [];
      st.items = Array.isArray(items) ? items : [];
      st.participants = Array.isArray(parts) ? parts : [];
      st.registrations = Array.isArray(regs) ? regs : [];
      st.results = Array.isArray(results) ? results : [];
      st.schedules = Array.isArray(scheds) ? scheds : [];
      st.adjustments = Array.isArray(adjs) ? adjs : [];

      st.teamsById = {};
      st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });
      st.catsById = {};
      st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
      st.itemsById = {};
      st.items.forEach(it => { st.itemsById[String(it.id)] = it; });
      st.partsById = {};
      st.participants.forEach(p => { st.partsById[String(p.id)] = p; });

      st.schedByItemId = {};
      st.schedules.forEach(sc => { if (sc.item_id) st.schedByItemId[String(sc.item_id)] = sc; });

      st.regsByItemId = {};
      st.regsByPartId = {};
      st.registrations.forEach(r => {
        if (r.item_id) {
          const ik = String(r.item_id);
          if (!st.regsByItemId[ik]) st.regsByItemId[ik] = [];
          st.regsByItemId[ik].push(r);
        }
        if (r.participant_id) {
          const pk = String(r.participant_id);
          if (!st.regsByPartId[pk]) st.regsByPartId[pk] = [];
          st.regsByPartId[pk].push(r);
        }
      });

      st.resultsByItemId = {};
      st.resultsByPartId = {};
      st.results.forEach(r => {
        if (r.item_id) {
          const ik = String(r.item_id);
          if (!st.resultsByItemId[ik]) st.resultsByItemId[ik] = [];
          st.resultsByItemId[ik].push(r);
        }
        if (r.participant_id) {
          const pk = String(r.participant_id);
          if (!st.resultsByPartId[pk]) st.resultsByPartId[pk] = [];
          st.resultsByPartId[pk].push(r);
        }
      });

      st.loaded = true;
      enforceExactSidebarOrder();
      if (st.isActiveTab) renderSearchHub();
    } catch (_) {
    } finally {
      st.loading = false;
    }
  }

  function computeAnalytics() {
    // 1. Item status lookup
    const itemStatusMap = {};
    st.items.forEach(it => {
      itemStatusMap[String(it.id)] = getEffectiveResultStatus(it, st.resultsByItemId[String(it.id)] || []);
    });

    // 2. Candidate scores & ranks (Overall Rank + Section Rank in active mode)
    const candStats = {};
    st.participants.forEach(p => {
      candStats[String(p.id)] = {
        p,
        score: 0,
        extra: 0,
        winCount: 0,
        overallRank: null,
        sectionRank: null
      };
    });

    st.results.forEach(r => {
      const pid = String(r.participant_id || '');
      const it = st.itemsById[String(r.item_id)];
      if (!pid || !candStats[pid] || !it) return;
      if (isGroupItem(it)) return; // Individual scores & ranks exclude Group items
      const stCode = itemStatusMap[String(it.id)];
      if (!isStatusCounted(stCode)) return;
      const pts = Number(r.points) || 0;
      candStats[pid].score += pts;
      if (pts > 0) candStats[pid].winCount++;
    });

    st.adjustments.forEach(a => {
      if (a.target_type !== 'participant') return;
      const pid = String(a.participant_id || '');
      if (!candStats[pid]) return;
      const pts = Number(a.points) || 0;
      candStats[pid].extra += pts;
      candStats[pid].score += pts;
    });

    // Overall Rank (tie-aware, score > 0)
    const overallSorted = Object.values(candStats)
      .filter(c => c.score > 0)
      .sort((a, b) => b.score - a.score || b.winCount - a.winCount || compareAdm(a.p, b.p));

    overallSorted.forEach((c, idx) => {
      c.overallRank = (idx > 0 && c.score === overallSorted[idx - 1].score)
        ? overallSorted[idx - 1].overallRank
        : (idx + 1);
    });

    // Section (Category) Rank (tie-aware, score > 0)
    const bySec = {};
    Object.values(candStats).forEach(c => {
      if (c.score <= 0) return;
      const ck = String(c.p.category_id || '__none__');
      if (!bySec[ck]) bySec[ck] = [];
      bySec[ck].push(c);
    });
    Object.values(bySec).forEach(arr => {
      arr.sort((a, b) => b.score - a.score || b.winCount - a.winCount || compareAdm(a.p, b.p));
      arr.forEach((c, idx) => {
        c.sectionRank = (idx > 0 && c.score === arr[idx - 1].score)
          ? arr[idx - 1].sectionRank
          : (idx + 1);
      });
    });

    // 3. Team scores, breakdown & ranks + section-wise scores
    const teamStats = {};
    st.teams.forEach(t => {
      const secScores = {};
      st.categories.forEach(c => { secScores[String(c.id)] = 0; });
      teamStats[String(t.id)] = {
        team: t,
        score: 0,
        pPts: 0,
        cpPts: 0,
        draftPts: 0,
        extra: 0,
        secScores,
        rank: null
      };
    });

    st.results.forEach(r => {
      const it = st.itemsById[String(r.item_id)];
      if (!it) return;
      const p = r.participant_id ? st.partsById[String(r.participant_id)] : null;
      const tid = String(r.team_id || (p && p.team_id) || '');
      if (!tid || !teamStats[tid]) return;

      const pts = Number(r.points) || 0;
      const stCode = itemStatusMap[String(it.id)];

      if (stCode === 'published') teamStats[tid].pPts += pts;
      else if (stCode === 'checked') teamStats[tid].cpPts += pts;
      else teamStats[tid].draftPts += pts;

      if (isStatusCounted(stCode)) {
        teamStats[tid].score += pts;
        const cid = String(it.category_id || '');
        if (cid && cid in teamStats[tid].secScores) {
          teamStats[tid].secScores[cid] += pts;
        }
      }
    });

    st.adjustments.forEach(a => {
      if (a.target_type !== 'team') return;
      const tid = String(a.team_id || '');
      if (!tid || !teamStats[tid]) return;
      const pts = Number(a.points) || 0;
      teamStats[tid].extra += pts;
      teamStats[tid].score += pts;
    });

    const teamsRanked = Object.values(teamStats).sort((a, b) =>
      b.score - a.score || b.pPts - a.pPts || String(a.team.name).localeCompare(String(b.team.name))
    );
    teamsRanked.forEach((ts, idx) => {
      ts.rank = (idx > 0 && ts.score === teamsRanked[idx - 1].score)
        ? teamsRanked[idx - 1].rank
        : (idx + 1);
    });

    return { itemStatusMap, candStats, teamStats, teamsRanked };
  }

  // =========================================================
  // 5. PANEL RENDERERS (CANDIDATE / PROGRAM / TEAM)
  // =========================================================
  function renderCandidateCardHtml(analytics) {
    const sortedParts = st.participants.slice().sort(compareAdm);
    const stu = ui.selectedPartId ? st.partsById[ui.selectedPartId] : null;
    const cStat = stu ? analytics.candStats[String(stu.id)] : null;
    const cat = stu ? st.catsById[String(stu.category_id)] : null;
    const team = stu ? st.teamsById[String(stu.team_id)] : null;
    const cls = stu ? getStudentClass(stu) : '';
    const photo = stu ? getStudentPhoto(stu) : '';
    const initials = stu ? String(stu.name || '?').trim().slice(0, 2).toUpperCase() : '?';

    // Build Candidate's Program/Score rows (combine results + registrations)
    const progRows = [];
    if (stu) {
      const seenItems = new Set();
      const stuResults = st.resultsByPartId[String(stu.id)] || [];
      stuResults.forEach(r => {
        const it = st.itemsById[String(r.item_id)];
        if (!it) return;
        seenItems.add(String(it.id));
        const stCode = analytics.itemStatusMap[String(it.id)];
        const counted = isStatusCounted(stCode);
        progRows.push({
          item: it,
          position: r.position,
          grade: r.grade,
          score: Number(r.points) || 0,
          counted,
          stCode,
          isGroup: isGroupItem(it)
        });
      });

      const stuRegs = st.regsByPartId[String(stu.id)] || [];
      stuRegs.forEach(reg => {
        const it = st.itemsById[String(reg.item_id)];
        if (!it || seenItems.has(String(it.id))) return;
        seenItems.add(String(it.id));
        progRows.push({
          item: it,
          position: '',
          grade: '',
          score: null,
          counted: true,
          stCode: analytics.itemStatusMap[String(it.id)],
          isGroup: isGroupItem(it)
        });
      });

      progRows.sort((a, b) =>
        (b.score ?? -1) - (a.score ?? -1) ||
        posOrder(a.position) - posOrder(b.position) ||
        String(a.item.name).localeCompare(String(b.item.name))
      );
    }

    const inputDisplay = ui.candQuery || (stu ? `${getAdmNo(stu)} — ${stu.name}` : '');

    return `
      <div class="sh-card cand-theme" id="shCardCandidate">
        <div class="sh-card-head">
          <div class="sh-card-title-row">
            <h3 class="sh-card-title">👤 Candidate Search</h3>
            <span class="sh-badge sh-b-blue">${st.participants.length} Students</span>
          </div>
          <div class="sh-picker-stack">
            <div class="sh-ac-wrap">
              <input id="shCandSearch" class="sh-inp" type="text" value="${esc(inputDisplay)}"
                placeholder="🔍 Type Chest / Adm No. or Student Name..." autocomplete="off" />
              <div id="shCandAc" class="sh-ac-list" style="display:none;"></div>
            </div>
            <select id="shCandSel" class="sh-sel">
              <option value="">-- Select Chest No. / Candidate --</option>
              ${sortedParts.map(p => {
                const tm = st.teamsById[String(p.team_id)];
                return `<option value="${esc(p.id)}" ${String(p.id) === ui.selectedPartId ? 'selected' : ''}>#${esc(getAdmNo(p))} — ${esc(p.name)}${tm ? ' (' + esc(tm.code || tm.name) + ')' : ''}</option>`;
              }).join('')}
            </select>
          </div>
        </div>

        <div class="sh-card-body">
          ${!stu ? `
            <div class="sh-empty">
              <div style="font-size:28px;margin-bottom:5px;">🎓</div>
              Enter a <strong>Chest / Admission No.</strong> or pick a student above to inspect their section, team, ranks &amp; programs.
            </div>
          ` : `
            <div class="sh-info-box">
              <div class="sh-profile-top">
                ${photo
                  ? `<img src="${esc(photo)}" class="sh-avatar" alt="${esc(stu.name)}" />`
                  : `<span class="sh-avatar-init">${esc(initials)}</span>`
                }
                <div style="min-width:0;flex:1;">
                  <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:3px;">
                    <span class="sh-badge sh-b-blue">Chest #${esc(getAdmNo(stu))}</span>
                    ${cls ? `<span class="sh-badge sh-b-slate">${esc(cls)}</span>` : ''}
                  </div>
                  <div style="font-size:16px;font-weight:900;line-height:1.2;word-break:break-word;">${esc(stu.name)}</div>
                </div>
              </div>

              <div class="sh-kv-list">
                <div class="sh-kv">
                  <span class="sh-k">Section</span>
                  <span class="sh-v">${esc(cat ? cat.name : '—')}</span>
                </div>
                <div class="sh-kv">
                  <span class="sh-k">Team</span>
                  <span class="sh-v">
                    ${team ? `<button type="button" class="sh-xlink" data-sh-open-team="${esc(team.id)}">${esc(team.name)}${team.code ? ' (' + esc(team.code) + ')' : ''}</button>` : '—'}
                  </span>
                </div>
              </div>

              <div class="sh-metric-grid">
                <div class="sh-metric accent-indigo">
                  <div class="sh-m-lbl">Total Score</div>
                  <div class="sh-m-sub">(${esc(getModeLabelShort())})</div>
                  <div class="sh-m-val" style="color:#4338ca;">${fmtNum(cStat ? cStat.score : 0)}</div>
                </div>
                <div class="sh-metric">
                  <div class="sh-m-lbl">Overall Rank</div>
                  <div class="sh-m-sub">(${esc(getModeLabelShort())})</div>
                  <div class="sh-m-val">${formatRankTag(cStat ? cStat.overallRank : null)}</div>
                </div>
                <div class="sh-metric">
                  <div class="sh-m-lbl">Section Rank</div>
                  <div class="sh-m-sub">(${esc(getModeLabelShort())})</div>
                  <div class="sh-m-val">${formatRankTag(cStat ? cStat.sectionRank : null)}</div>
                </div>
              </div>
            </div>

            <div class="sh-tbl-wrap">
              <table class="sh-tbl">
                <thead>
                  <tr class="grp-row">
                    <th colspan="3">Program</th>
                    <th colspan="3">Score</th>
                  </tr>
                  <tr class="col-row">
                    <th class="num">Sl</th>
                    <th>Code</th>
                    <th>Name</th>
                    <th class="num">Position</th>
                    <th class="num">Grade</th>
                    <th class="num">Score</th>
                  </tr>
                </thead>
                <tbody>
                  ${progRows.length === 0
                    ? `<tr><td colspan="6" style="text-align:center;padding:18px;opacity:0.65;">No ${activeWing} programs recorded yet.</td></tr>`
                    : progRows.map((row, idx) => `
                        <tr>
                          <td class="num" style="font-weight:700;opacity:0.7;">${idx + 1}</td>
                          <td style="font-family:ui-monospace,monospace;font-weight:800;white-space:nowrap;">${esc(row.item.item_code || '—')}</td>
                          <td>
                            <button type="button" class="sh-xlink" data-sh-open-prog="${esc(row.item.id)}">${esc(row.item.name)}</button>
                            ${row.isGroup ? ' <span class="sh-badge sh-b-purple" style="font-size:9px;">Grp</span>' : ''}
                            ${(row.score !== null && !row.counted) ? ' <span class="sh-badge sh-b-amber" style="font-size:9px;">Draft</span>' : ''}
                          </td>
                          <td class="num">${formatPosPill(row.position)}</td>
                          <td class="num">${formatGradePill(row.grade)}</td>
                          <td class="num" style="font-weight:900;color:${row.score > 0 ? (row.counted ? '#059669' : '#d97706') : '#94a3b8'};">
                            ${row.score !== null ? fmtNum(row.score) : '—'}
                          </td>
                        </tr>
                      `).join('')
                  }
                </tbody>
              </table>
            </div>
          `}
        </div>
      </div>
    `;
  }

  function renderProgramCardHtml(analytics) {
    const item = ui.selectedItemId ? st.itemsById[ui.selectedItemId] : null;
    const cat = item ? st.catsById[String(item.category_id)] : null;
    const stCode = item ? analytics.itemStatusMap[String(item.id)] : '';
    const stInfo = item ? statusMeta(stCode) : null;
    const sched = item ? st.schedByItemId[String(item.id)] : null;

    // Build Program's Candidate/Score rows (Winners first, then other registered participants)
    const candRows = [];
    if (item) {
      const regs = st.regsByItemId[String(item.id)] || [];
      const regByPart = {};
      regs.forEach(r => { if (r.participant_id) regByPart[String(r.participant_id)] = r; });

      const resList = (st.resultsByItemId[String(item.id)] || []).slice().sort((a, b) =>
        posOrder(a.position) - posOrder(b.position) || (Number(b.points) || 0) - (Number(a.points) || 0)
      );

      const seenPart = new Set();
      const seenTeamOnly = new Set();

      resList.forEach(r => {
        const p = r.participant_id ? st.partsById[String(r.participant_id)] : null;
        const t = st.teamsById[String(r.team_id || (p && p.team_id))] || null;
        const reg = p ? regByPart[String(p.id)] : null;
        if (p) seenPart.add(String(p.id));
        else if (t) seenTeamOnly.add(String(t.id));

        candRows.push({
          p,
          team: t,
          codeText: p ? `#${getAdmNo(p)}${reg && reg.code_letter ? ' / ' + reg.code_letter : ''}` : (t ? (t.code || 'TEAM') : '—'),
          position: r.position,
          grade: r.grade,
          score: Number(r.points) || 0,
          hasResult: true
        });
      });

      regs.forEach(reg => {
        const p = reg.participant_id ? st.partsById[String(reg.participant_id)] : null;
        const t = st.teamsById[String(reg.team_id || (p && p.team_id))] || null;
        if (p && seenPart.has(String(p.id))) return;
        if (!p && t && seenTeamOnly.has(String(t.id))) return;
        if (p) seenPart.add(String(p.id));
        else if (t) seenTeamOnly.add(String(t.id));

        candRows.push({
          p,
          team: t,
          codeText: p ? `#${getAdmNo(p)}${reg.code_letter ? ' / ' + reg.code_letter : ''}` : (t ? (t.code || 'TEAM') : '—'),
          position: '',
          grade: '',
          score: null,
          hasResult: false
        });
      });
    }

    const inputDisplay = ui.progQuery || (item ? `${item.item_code ? item.item_code + ' — ' : ''}${item.name}` : '');
    const winnersCount = item ? (st.resultsByItemId[String(item.id)] || []).length : 0;
    const regsCount = item ? (st.regsByItemId[String(item.id)] || []).length : 0;

    return `
      <div class="sh-card prog-theme" id="shCardProgram">
        <div class="sh-card-head">
          <div class="sh-card-title-row">
            <h3 class="sh-card-title">📋 Program Search</h3>
            <span class="sh-badge sh-b-green">${st.items.length} Programs</span>
          </div>
          <div class="sh-picker-stack">
            <div class="sh-ac-wrap">
              <input id="shProgSearch" class="sh-inp" type="text" value="${esc(inputDisplay)}"
                placeholder="🔍 Type Program Code (e.g. AN37) or Name..." autocomplete="off" />
              <div id="shProgAc" class="sh-ac-list" style="display:none;"></div>
            </div>
            <select id="shProgSel" class="sh-sel">
              <option value="">-- Select Program Code / Name --</option>
              ${st.items.map(it => {
                const c = st.catsById[String(it.category_id)];
                return `<option value="${esc(it.id)}" ${String(it.id) === ui.selectedItemId ? 'selected' : ''}>${it.item_code ? '[' + esc(it.item_code) + '] ' : ''}${esc(it.name)}${c ? ' — ' + esc(c.name) : ''}</option>`;
              }).join('')}
            </select>
          </div>
        </div>

        <div class="sh-card-body">
          ${!item ? `
            <div class="sh-empty">
              <div style="font-size:28px;margin-bottom:5px;">🎭</div>
              Enter a <strong>Program Code</strong> or pick a program above to see its status, participants, positions &amp; scores.
            </div>
          ` : `
            <div class="sh-info-box">
              <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:7px;align-items:center;">
                ${item.item_code ? `<span class="sh-badge sh-b-blue">${esc(item.item_code)}</span>` : ''}
                <span class="sh-badge sh-b-purple">${esc(getItemType(item))}</span>
                ${!isSports ? `<span class="sh-badge ${item.stage_type === 'Non-Stage' ? 'sh-b-amber' : 'sh-b-blue'}">${item.stage_type === 'Non-Stage' ? '✍️ Non-Stage' : '🎭 Stage'}</span>` : ''}
                ${sched && sched.status ? `<span class="sh-badge sh-b-slate">📅 ${esc(sched.status)}</span>` : ''}
              </div>

              <div class="sh-kv-list">
                <div class="sh-kv">
                  <span class="sh-k">Name</span>
                  <span class="sh-v" style="font-size:14.5px;font-weight:900;">${esc(item.name)}</span>
                </div>
                <div class="sh-kv">
                  <span class="sh-k">Section</span>
                  <span class="sh-v">${esc(cat ? cat.name : '—')}</span>
                </div>
                <div class="sh-kv">
                  <span class="sh-k">Status</span>
                  <span class="sh-v"><span class="sh-badge ${stInfo.cls}">${stInfo.icon} ${esc(stInfo.label)}</span></span>
                </div>
              </div>

              <div class="sh-metric-grid two">
                <div class="sh-metric accent-mint">
                  <div class="sh-m-lbl">Registered</div>
                  <div class="sh-m-val" style="color:#047857;">${regsCount}</div>
                </div>
                <div class="sh-metric">
                  <div class="sh-m-lbl">Results Entered</div>
                  <div class="sh-m-val">${winnersCount}</div>
                </div>
              </div>
            </div>

            <div class="sh-tbl-wrap">
              <table class="sh-tbl">
                <thead>
                  <tr class="grp-row">
                    <th colspan="4">Candidate</th>
                    <th colspan="3">Score</th>
                  </tr>
                  <tr class="col-row">
                    <th class="num">Sl</th>
                    <th>Code</th>
                    <th>Name</th>
                    <th>Team</th>
                    <th class="num">Position</th>
                    <th class="num">Grade</th>
                    <th class="num">Score</th>
                  </tr>
                </thead>
                <tbody>
                  ${candRows.length === 0
                    ? `<tr><td colspan="7" style="text-align:center;padding:18px;opacity:0.65;">No candidates or results yet for this program.</td></tr>`
                    : candRows.map((row, idx) => `
                        <tr>
                          <td class="num" style="font-weight:700;opacity:0.7;">${idx + 1}</td>
                          <td style="font-family:ui-monospace,monospace;font-weight:800;white-space:nowrap;">${esc(row.codeText)}</td>
                          <td>
                            ${row.p
                              ? `<button type="button" class="sh-xlink" data-sh-open-cand="${esc(row.p.id)}">${esc(row.p.name)}</button>`
                              : `<strong>${esc(row.team ? 'TEAM: ' + row.team.name : '—')}</strong>`
                            }
                          </td>
                          <td style="font-weight:800;white-space:nowrap;">
                            ${row.team
                              ? `<button type="button" class="sh-xlink" data-sh-open-team="${esc(row.team.id)}">${esc(row.team.code || row.team.name)}</button>`
                              : '—'
                            }
                          </td>
                          <td class="num">${formatPosPill(row.position)}</td>
                          <td class="num">${formatGradePill(row.grade)}</td>
                          <td class="num" style="font-weight:900;color:${row.score > 0 ? '#059669' : '#94a3b8'};">
                            ${row.score !== null ? fmtNum(row.score) : '—'}
                          </td>
                        </tr>
                      `).join('')
                  }
                </tbody>
              </table>
            </div>
          `}
        </div>
      </div>
    `;
  }

  function renderTeamCardHtml(analytics) {
    const team = ui.selectedTeamId ? st.teamsById[ui.selectedTeamId] : null;
    const tStat = team ? analytics.teamStats[String(team.id)] : null;
    const maxSecScore = tStat
      ? Math.max(1, ...Object.values(tStat.secScores))
      : 1;

    const inputDisplay = ui.teamQuery || (team ? `${team.code ? team.code + ' — ' : ''}${team.name}` : '');

    return `
      <div class="sh-card team-theme" id="shCardTeam">
        <div class="sh-card-head">
          <div class="sh-card-title-row">
            <h3 class="sh-card-title">🚩 Team Search</h3>
            <span class="sh-badge sh-b-purple">${st.teams.length} Teams</span>
          </div>
          <div class="sh-picker-stack">
            <div class="sh-ac-wrap">
              <input id="shTeamSearch" class="sh-inp" type="text" value="${esc(inputDisplay)}"
                placeholder="🔍 Type Team Code (e.g. MLP) or Team Name..." autocomplete="off" />
              <div id="shTeamAc" class="sh-ac-list" style="display:none;"></div>
            </div>
            <select id="shTeamSel" class="sh-sel">
              <option value="">-- Select Team Code / Name --</option>
              ${analytics.teamsRanked.map(ts => `
                <option value="${esc(ts.team.id)}" ${String(ts.team.id) === ui.selectedTeamId ? 'selected' : ''}>
                  #${ts.rank} ${ts.team.code ? '[' + esc(ts.team.code) + '] ' : ''}${esc(ts.team.name)} (${fmtNum(ts.score)} pts)
                </option>
              `).join('')}
            </select>
          </div>
        </div>

        <div class="sh-card-body">
          ${!team || !tStat ? `
            <div class="sh-empty">
              <div style="font-size:28px;margin-bottom:5px;">🏆</div>
              Enter a <strong>Team Code</strong> or pick a team above to view overall score, rank &amp; section-wise points breakdown.
            </div>
          ` : `
            <div class="sh-info-box">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
                <div style="display:flex;align-items:center;gap:8px;">
                  <span style="width:14px;height:14px;border-radius:999px;background:${esc(team.color || '#7c3aed')};display:inline-block;flex-shrink:0;"></span>
                  <span style="font-size:17px;font-weight:900;text-transform:uppercase;">${esc(team.name)}</span>
                </div>
                ${team.code ? `<span class="sh-badge sh-b-purple">${esc(team.code)}</span>` : ''}
              </div>

              <div class="sh-metric-grid two">
                <div class="sh-metric accent-violet">
                  <div class="sh-m-lbl">Score</div>
                  <div class="sh-m-sub">(${esc(getModeLabelShort())})</div>
                  <div class="sh-m-val" style="color:#6d28d9;">${fmtNum(tStat.score)}</div>
                </div>
                <div class="sh-metric">
                  <div class="sh-m-lbl">Rank</div>
                  <div class="sh-m-sub">out of ${st.teams.length} Teams</div>
                  <div class="sh-m-val">${formatRankTag(tStat.rank)}</div>
                </div>
              </div>

              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;justify-content:center;">
                <span class="sh-badge sh-b-green">P: ${fmtNum(tStat.pPts)}</span>
                <span class="sh-badge sh-b-blue">CP: ${fmtNum(tStat.cpPts)}</span>
                <span class="sh-badge sh-b-amber">Draft: ${fmtNum(tStat.draftPts)}</span>
                ${tStat.extra !== 0 ? `<span class="sh-badge sh-b-purple">Extra: ${tStat.extra > 0 ? '+' : ''}${fmtNum(tStat.extra)}</span>` : ''}
              </div>
            </div>

            <div class="sh-tbl-wrap">
              <table class="sh-tbl">
                <thead>
                  <tr class="col-row">
                    <th>Section</th>
                    <th class="num" style="width:90px;">Score</th>
                  </tr>
                </thead>
                <tbody>
                  ${st.categories.length === 0
                    ? `<tr><td colspan="2" style="text-align:center;padding:18px;opacity:0.65;">No categories added yet.</td></tr>`
                    : st.categories.map(c => {
                        const sc = tStat.secScores[String(c.id)] || 0;
                        const pct = sc > 0 ? Math.max(6, Math.round((sc / maxSecScore) * 100)) : 0;
                        return `
                          <tr>
                            <td>
                              <div style="font-weight:800;text-transform:uppercase;">${esc(c.name)}</div>
                              <div class="sh-sec-bar-bg"><div class="sh-sec-bar-fill" style="width:${pct}%;"></div></div>
                            </td>
                            <td class="num" style="font-weight:900;font-size:13.5px;color:${sc > 0 ? '#6d28d9' : '#94a3b8'};">
                              ${fmtNum(sc)}
                            </td>
                          </tr>
                        `;
                      }).join('')
                  }
                  ${tStat.extra !== 0 ? `
                    <tr>
                      <td style="font-weight:800;">✨ EXTRA / ADJUSTMENTS</td>
                      <td class="num" style="font-weight:900;color:${tStat.extra >= 0 ? '#059669' : '#dc2626'};">
                        ${tStat.extra > 0 ? '+' : ''}${fmtNum(tStat.extra)}
                      </td>
                    </tr>
                  ` : ''}
                </tbody>
                <tfoot>
                  <tr>
                    <td>TOTAL SCORE (${esc(getModeLabelShort())})</td>
                    <td class="num" style="font-size:14.5px;color:#5b21b6;">${fmtNum(tStat.score)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          `}
        </div>
      </div>
    `;
  }

  // =========================================================
  // 6. PRINT / PDF EXPORT OF CURRENT SEARCH RESULTS
  // =========================================================
  function printCurrentSearchView(analytics) {
    const stu = ui.selectedPartId ? st.partsById[ui.selectedPartId] : null;
    const item = ui.selectedItemId ? st.itemsById[ui.selectedItemId] : null;
    const team = ui.selectedTeamId ? st.teamsById[ui.selectedTeamId] : null;

    if (!stu && !item && !team) {
      notify('Select at least one Candidate, Program, or Team to print.', true);
      return;
    }

    const brand = getFestBrandInfo();
    const w = window.open('', '_blank');
    if (!w) { notify('Please allow pop-ups to print / save PDF.', true); return; }

    const candHtml = document.getElementById('shCardCandidate')?.outerHTML || '';
    const progHtml = document.getElementById('shCardProgram')?.outerHTML || '';
    const teamHtml = document.getElementById('shCardTeam')?.outerHTML || '';

    w.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>${esc(brand.name)} — ${activeWing} Search Summary</title>
        <style>
          @page { size: A4 landscape; margin: 10mm; }
          body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; }
          .hdr { text-align: center; border-bottom: 2px solid #312e81; padding-bottom: 8px; margin-bottom: 12px; }
          .hdr h1 { margin: 0; font-size: 17px; color: #312e81; text-transform: uppercase; }
          .hdr p { margin: 3px 0 0; font-size: 11px; color: #475569; }
          .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; align-items: start; }
          .sh-picker-stack, .sh-ac-list { display: none !important; }
          .sh-card { border: 1.5px solid #cbd5e1; border-radius: 12px; overflow: hidden; page-break-inside: avoid; }
          .sh-card-head { background: #f1f5f9; padding: 8px 12px; border-bottom: 1px solid #cbd5e1; }
          .sh-card-title { margin: 0; font-size: 14px; font-weight: 900; }
          .sh-card-body { padding: 10px 12px; }
          .sh-info-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px 10px; margin-bottom: 10px; }
          .sh-profile-top { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
          .sh-avatar, .sh-avatar-init { width: 34px; height: 34px; border-radius: 8px; object-fit: cover; display: inline-flex; align-items: center; justify-content: center; background: #e0e7ff; font-weight: 800; }
          .sh-kv { display: flex; justify-content: space-between; font-size: 11px; margin: 2px 0; }
          .sh-metric-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 8px; text-align: center; }
          .sh-metric-grid.two { grid-template-columns: repeat(2, 1fr); }
          .sh-metric { border: 1px solid #cbd5e1; border-radius: 8px; padding: 5px; background: #fff; }
          .sh-m-lbl { font-size: 8.5px; font-weight: 800; text-transform: uppercase; color: #475569; }
          .sh-m-sub { font-size: 7.5px; color: #64748b; }
          .sh-m-val { font-size: 15px; font-weight: 900; }
          table { width: 100%; border-collapse: collapse; font-size: 10px; }
          th, td { border: 1px solid #cbd5e1; padding: 4px 5px; text-align: left; }
          th { background: #f1f5f9; font-size: 9px; text-transform: uppercase; }
          .num { text-align: center; }
          button.sh-xlink { border: none; background: transparent; padding: 0; font-weight: 800; color: #0f172a; }
          .sh-sec-bar-bg { display: none; }
        </style>
      </head>
      <body>
        <div class="hdr">
          <h1>${esc(brand.name)} — ${activeWing} Search Summary (${esc(getModeLabelShort())})</h1>
          <p>Printed ${new Date().toLocaleString('en-IN')}</p>
        </div>
        <div class="grid">
          ${stu ? candHtml : ''}
          ${item ? progHtml : ''}
          ${team ? teamHtml : ''}
        </div>
        <script>window.onload=function(){setTimeout(function(){window.print();},300);}<\/script>
      </body>
      </html>
    `);
    w.document.close();
  }

  // =========================================================
  // 7. MAIN RENDERER FOR "12. Search" PAGE
  // =========================================================
  function renderSearchHub() {
    const sec = ensureSearchSection();
    if (!sec) return;

    const analytics = computeAnalytics();

    const showCand = ui.viewMode === 'grid' || ui.focusPanel === 'candidate';
    const showProg = ui.viewMode === 'grid' || ui.focusPanel === 'program';
    const showTeam = ui.viewMode === 'grid' || ui.focusPanel === 'team';

    sec.innerHTML = `
      <div class="sh-shell">
        <div class="sh-topbar">
          <div>
            <h2 class="sh-page-title">🔍 ${wingIcon} ${activeWing} Instant Search Hub</h2>
            <p class="sh-page-sub">
              Look up any <strong>Candidate</strong>, <strong>Program</strong>, or <strong>Team</strong> in one glance — click any linked name inside tables to jump across panels!
            </p>
          </div>

          <div class="sh-controls">
            <div class="sh-seg" title="Score & Rank Calculation Mode">
              <button type="button" class="sh-seg-btn ${ui.scoreMode === 'p_cp_extra' ? 'active' : ''}" data-sh-mode="p_cp_extra">✨ P + CP + Extra</button>
              <button type="button" class="sh-seg-btn ${ui.scoreMode === 'published' ? 'active' : ''}" data-sh-mode="published">🚀 Published (P)</button>
              <button type="button" class="sh-seg-btn ${ui.scoreMode === 'all_entered' ? 'active' : ''}" data-sh-mode="all_entered">📥 All Entered</button>
            </div>

            <div class="sh-seg" title="Layout View">
              <button type="button" class="sh-seg-btn ${ui.viewMode === 'grid' ? 'active' : ''}" data-sh-view="grid">⊞ 3-Column</button>
              <button type="button" class="sh-seg-btn ${ui.viewMode === 'focus' ? 'active' : ''}" data-sh-view="focus">📑 Focus</button>
            </div>

            <button type="button" id="shPrintBtn" class="sh-btn pdf">🖨️ Print / PDF</button>
            <button type="button" id="shSyncBtn" class="sh-btn">🔄 Sync</button>
          </div>
        </div>

        ${ui.viewMode === 'focus' ? `
          <div class="sh-focus-tabs">
            <button type="button" class="sh-ftab ${ui.focusPanel === 'candidate' ? 'active' : ''}" data-sh-ftab="candidate">👤 Candidate Search</button>
            <button type="button" class="sh-ftab ${ui.focusPanel === 'program' ? 'active' : ''}" data-sh-ftab="program">📋 Program Search</button>
            <button type="button" class="sh-ftab ${ui.focusPanel === 'team' ? 'active' : ''}" data-sh-ftab="team">🚩 Team Search</button>
          </div>
        ` : ''}

        <div class="sh-grid ${ui.viewMode === 'focus' ? 'focus-mode' : ''}">
          ${showCand ? renderCandidateCardHtml(analytics) : ''}
          ${showProg ? renderProgramCardHtml(analytics) : ''}
          ${showTeam ? renderTeamCardHtml(analytics) : ''}
        </div>
      </div>
    `;

    bindSearchHubEvents(sec, analytics);
  }

  function bindSearchHubEvents(sec, analytics) {
    sec.querySelectorAll('[data-sh-mode]').forEach(b => {
      b.onclick = () => { ui.scoreMode = b.dataset.shMode; renderSearchHub(); };
    });
    sec.querySelectorAll('[data-sh-view]').forEach(b => {
      b.onclick = () => { ui.viewMode = b.dataset.shView; renderSearchHub(); };
    });
    sec.querySelectorAll('[data-sh-ftab]').forEach(b => {
      b.onclick = () => { ui.focusPanel = b.dataset.shFtab; renderSearchHub(); };
    });

    sec.querySelector('#shSyncBtn')?.addEventListener('click', () => loadAllData(false));
    sec.querySelector('#shPrintBtn')?.addEventListener('click', () => printCurrentSearchView(analytics));

    // --- 1. CANDIDATE SEARCH AUTOCOMPLETE + DROPDOWN ---
    const candInp = sec.querySelector('#shCandSearch');
    const candAc = sec.querySelector('#shCandAc');
    const candSel = sec.querySelector('#shCandSel');

    if (candSel) {
      candSel.onchange = e => {
        ui.selectedPartId = e.target.value;
        ui.candQuery = '';
        renderSearchHub();
      };
    }

    if (candInp && candAc) {
      const renderCandAc = raw => {
        const q = String(raw || '').trim().toLowerCase();
        const qComp = normCompact(raw);
        const list = st.participants
          .map(p => {
            const adm = getAdmNo(p).toLowerCase();
            const admC = normCompact(adm);
            const nm = String(p.name || '').toLowerCase();
            let score = 0;
            if (!q) score = 10;
            else if (adm === q || (qComp && admC === qComp)) score = 100;
            else if (adm.startsWith(q)) score = 85;
            else if (nm.startsWith(q)) score = 75;
            else if (nm.includes(q)) score = 60;
            else if (adm.includes(q)) score = 55;
            return { p, score };
          })
          .filter(x => x.score > 0)
          .sort((a, b) => b.score - a.score || compareAdm(a.p, b.p))
          .slice(0, 25);

        if (!list.length) {
          candAc.innerHTML = `<div style="padding:9px;text-align:center;font-size:11.5px;opacity:0.7;">No candidate found.</div>`;
          candAc.style.display = 'block';
          return;
        }
        candAc.innerHTML = list.map(x => {
          const tm = st.teamsById[String(x.p.team_id)];
          const ct = st.catsById[String(x.p.category_id)];
          return `
            <div class="sh-ac-item" data-cand-pick="${esc(x.p.id)}">
              <span><strong>#${esc(getAdmNo(x.p))}</strong> — ${esc(x.p.name)}</span>
              <span class="sh-badge sh-b-slate">${esc(tm ? (tm.code || tm.name) : '')}${ct ? ' • ' + esc(ct.code || ct.name) : ''}</span>
            </div>
          `;
        }).join('');
        candAc.style.display = 'block';
        candAc.querySelectorAll('[data-cand-pick]').forEach(el => {
          el.onmousedown = e => {
            e.preventDefault();
            ui.selectedPartId = el.dataset.candPick;
            ui.candQuery = '';
            renderSearchHub();
          };
        });
      };

      candInp.onfocus = () => { candInp.select(); renderCandAc(''); };
      candInp.oninput = e => { ui.candQuery = e.target.value; renderCandAc(e.target.value); };
      candInp.onkeydown = e => {
        if (e.key === 'Enter') {
          const first = candAc.querySelector('[data-cand-pick]');
          if (first) {
            e.preventDefault();
            ui.selectedPartId = first.dataset.candPick;
            ui.candQuery = '';
            renderSearchHub();
          }
        } else if (e.key === 'Escape') candAc.style.display = 'none';
      };
      candInp.onblur = () => setTimeout(() => { candAc.style.display = 'none'; }, 160);
    }

    // --- 2. PROGRAM SEARCH AUTOCOMPLETE + DROPDOWN ---
    const progInp = sec.querySelector('#shProgSearch');
    const progAc = sec.querySelector('#shProgAc');
    const progSel = sec.querySelector('#shProgSel');

    if (progSel) {
      progSel.onchange = e => {
        ui.selectedItemId = e.target.value;
        ui.progQuery = '';
        renderSearchHub();
      };
    }

    if (progInp && progAc) {
      const renderProgAc = raw => {
        const q = String(raw || '').trim().toLowerCase();
        const qComp = normCompact(raw);
        const list = st.items
          .map(it => {
            const c = st.catsById[String(it.category_id)];
            const code = String(it.item_code || '').trim().toLowerCase();
            const codeC = normCompact(code);
            const nm = String(it.name || '').toLowerCase();
            let score = 0;
            if (!q) score = 10;
            else if (code === q || (qComp && codeC === qComp)) score = 100;
            else if (code.startsWith(q)) score = 85;
            else if (nm.startsWith(q)) score = 75;
            else if (nm.includes(q)) score = 60;
            else if (c && String(c.name || '').toLowerCase().includes(q)) score = 40;
            return { it, c, score };
          })
          .filter(x => x.score > 0)
          .sort((a, b) => b.score - a.score || String(a.it.name).localeCompare(String(b.it.name)))
          .slice(0, 25);

        if (!list.length) {
          progAc.innerHTML = `<div style="padding:9px;text-align:center;font-size:11.5px;opacity:0.7;">No program found.</div>`;
          progAc.style.display = 'block';
          return;
        }
        progAc.innerHTML = list.map(x => `
          <div class="sh-ac-item" data-prog-pick="${esc(x.it.id)}">
            <span>${x.it.item_code ? `<strong>[${esc(x.it.item_code)}]</strong> ` : ''}${esc(x.it.name)}</span>
            <span class="sh-badge sh-b-slate">${esc(x.c ? (x.c.code || x.c.name) : '')}</span>
          </div>
        `).join('');
        progAc.style.display = 'block';
        progAc.querySelectorAll('[data-prog-pick]').forEach(el => {
          el.onmousedown = e => {
            e.preventDefault();
            ui.selectedItemId = el.dataset.progPick;
            ui.progQuery = '';
            renderSearchHub();
          };
        });
      };

      progInp.onfocus = () => { progInp.select(); renderProgAc(''); };
      progInp.oninput = e => { ui.progQuery = e.target.value; renderProgAc(e.target.value); };
      progInp.onkeydown = e => {
        if (e.key === 'Enter') {
          const first = progAc.querySelector('[data-prog-pick]');
          if (first) {
            e.preventDefault();
            ui.selectedItemId = first.dataset.progPick;
            ui.progQuery = '';
            renderSearchHub();
          }
        } else if (e.key === 'Escape') progAc.style.display = 'none';
      };
      progInp.onblur = () => setTimeout(() => { progAc.style.display = 'none'; }, 160);
    }

    // --- 3. TEAM SEARCH AUTOCOMPLETE + DROPDOWN ---
    const teamInp = sec.querySelector('#shTeamSearch');
    const teamAc = sec.querySelector('#shTeamAc');
    const teamSel = sec.querySelector('#shTeamSel');

    if (teamSel) {
      teamSel.onchange = e => {
        ui.selectedTeamId = e.target.value;
        ui.teamQuery = '';
        renderSearchHub();
      };
    }

    if (teamInp && teamAc) {
      const renderTeamAc = raw => {
        const q = String(raw || '').trim().toLowerCase();
        const list = analytics.teamsRanked
          .filter(ts => !q || `${ts.team.code || ''} ${ts.team.name}`.toLowerCase().includes(q));

        if (!list.length) {
          teamAc.innerHTML = `<div style="padding:9px;text-align:center;font-size:11.5px;opacity:0.7;">No team found.</div>`;
          teamAc.style.display = 'block';
          return;
        }
        teamAc.innerHTML = list.map(ts => `
          <div class="sh-ac-item" data-team-pick="${esc(ts.team.id)}">
            <span>${ts.team.code ? `<strong>[${esc(ts.team.code)}]</strong> ` : ''}${esc(ts.team.name)}</span>
            <span class="sh-badge sh-b-purple">#${ts.rank} • ${fmtNum(ts.score)} pts</span>
          </div>
        `).join('');
        teamAc.style.display = 'block';
        teamAc.querySelectorAll('[data-team-pick]').forEach(el => {
          el.onmousedown = e => {
            e.preventDefault();
            ui.selectedTeamId = el.dataset.teamPick;
            ui.teamQuery = '';
            renderSearchHub();
          };
        });
      };

      teamInp.onfocus = () => { teamInp.select(); renderTeamAc(''); };
      teamInp.oninput = e => { ui.teamQuery = e.target.value; renderTeamAc(e.target.value); };
      teamInp.onkeydown = e => {
        if (e.key === 'Enter') {
          const first = teamAc.querySelector('[data-team-pick]');
          if (first) {
            e.preventDefault();
            ui.selectedTeamId = first.dataset.teamPick;
            ui.teamQuery = '';
            renderSearchHub();
          }
        } else if (e.key === 'Escape') teamAc.style.display = 'none';
      };
      teamInp.onblur = () => setTimeout(() => { teamAc.style.display = 'none'; }, 160);
    }

    // --- 4. INTERACTIVE CROSS-PANEL CLICK LINKS ---
    sec.querySelectorAll('[data-sh-open-prog]').forEach(b => {
      b.onclick = () => {
        ui.selectedItemId = b.dataset.shOpenProg;
        ui.progQuery = '';
        if (ui.viewMode === 'focus') ui.focusPanel = 'program';
        renderSearchHub();
      };
    });
    sec.querySelectorAll('[data-sh-open-cand]').forEach(b => {
      b.onclick = () => {
        ui.selectedPartId = b.dataset.shOpenCand;
        ui.candQuery = '';
        if (ui.viewMode === 'focus') ui.focusPanel = 'candidate';
        renderSearchHub();
      };
    });
    sec.querySelectorAll('[data-sh-open-team]').forEach(b => {
      b.onclick = () => {
        ui.selectedTeamId = b.dataset.shOpenTeam;
        ui.teamQuery = '';
        if (ui.viewMode === 'focus') ui.focusPanel = 'team';
        renderSearchHub();
      };
    });
  }

  // =========================================================
  // 8. BOOTSTRAP & SIDEBAR COORDINATION
  // =========================================================
  function boot() {
    injectStyles();
    ensureSearchSection();
    enforceExactSidebarOrder();
    loadAllData(true);

    setTimeout(() => { injectStyles(); enforceExactSidebarOrder(); }, 600);
    setTimeout(() => { injectStyles(); enforceExactSidebarOrder(); }, 1500);
    setTimeout(() => { enforceExactSidebarOrder(); }, 2600);

    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (!btn || btn.id === 'shAdminNavBtn') return;
      if (btn.closest('#section-search-hub')) return;

      const txt = (btn.textContent || '').trim();
      const inSidebar = Boolean(btn.closest('aside, nav, [id*="sidebar" i], [class*="sidebar" i]'));
      const isNavLike = inSidebar ||
        /^(1\.|2\.|3\.|4\.|5\.|6\.|7\.|8\.|9\.|10\.|11\.|12\.|13\.|⚖️|📊)/i.test(txt) ||
        (btn.getAttribute('onclick') || '').includes('showSection');

      if (isNavLike && st.isActiveTab) {
        closeSearchTab();
      }
    }, true);

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      if (window.__shOrderingNow) return;
      clearTimeout(obsTimer);
      obsTimer = setTimeout(() => {
        enforceExactSidebarOrder();
        if (st.isActiveTab) {
          const shBtn = document.getElementById('shAdminNavBtn');
          if (shBtn) setSidebarHighlightForSearch(shBtn);
        }
      }, 180);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) {
          setTimeout(() => {
            injectStyles();
            enforceExactSidebarOrder();
            loadAllData(true);
          }, 450);
        }
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
// Independent Pointer-Aware Scrolling for Admin Sidebar (1–13 Menus) & Main Content
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__shSidebarScrollLoaded) return;
  window.__shSidebarScrollLoaded = true;

  let boundCard = null;
  let boundScrollEl = null;
  let rafId = null;

  function ensureSidebarScrollStyles() {
    let style = document.getElementById('shSidebarScrollStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'shSidebarScrollStyles';
      style.textContent = `
        @media (min-width: 901px) {
          html body [data-sh-scroll-sidebar="1"] {
            position: sticky !important;
            top: var(--sh-sb-sticky-top, 64px) !important;
            max-height: calc(100vh - var(--sh-sb-avail-top, 64px) - 12px) !important;
            align-self: flex-start !important;
            overscroll-behavior: contain !important;
            box-sizing: border-box !important;
          }
          html body [data-sh-scroll-sidebar="1"][data-sh-has-inner-nav="1"] {
            display: flex !important;
            flex-direction: column !important;
            overflow: hidden !important;
          }
          html body [data-sh-scroll-sidebar="1"][data-sh-has-inner-nav="0"] {
            overflow-y: auto !important;
            overflow-x: hidden !important;
            padding-bottom: 14px !important;
            scrollbar-width: thin !important;
            scrollbar-color: rgba(99, 102, 241, 0.42) transparent !important;
          }
          html body [data-sh-scroll-mid="1"] {
            flex: 1 1 auto !important;
            min-height: 0 !important;
            display: flex !important;
            flex-direction: column !important;
            overflow: hidden !important;
          }
          html body [data-sh-scroll-nav="1"] {
            flex: 1 1 auto !important;
            min-height: 0 !important;
            overflow-y: auto !important;
            overflow-x: hidden !important;
            overscroll-behavior: contain !important;
            padding-bottom: 14px !important;
            scrollbar-width: thin !important;
            scrollbar-color: rgba(99, 102, 241, 0.42) transparent !important;
          }
          html body [data-sh-scroll-nav="1"]::-webkit-scrollbar,
          html body [data-sh-scroll-sidebar="1"][data-sh-has-inner-nav="0"]::-webkit-scrollbar {
            width: 5px;
          }
          html body [data-sh-scroll-nav="1"]::-webkit-scrollbar-track,
          html body [data-sh-scroll-sidebar="1"][data-sh-has-inner-nav="0"]::-webkit-scrollbar-track {
            background: transparent;
          }
          html body [data-sh-scroll-nav="1"]::-webkit-scrollbar-thumb,
          html body [data-sh-scroll-sidebar="1"][data-sh-has-inner-nav="0"]::-webkit-scrollbar-thumb {
            background: rgba(99, 102, 241, 0.38);
            border-radius: 999px;
          }
          html body [data-sh-scroll-nav="1"]:hover::-webkit-scrollbar-thumb,
          html body [data-sh-scroll-sidebar="1"][data-sh-has-inner-nav="0"]:hover::-webkit-scrollbar-thumb {
            background: rgba(79, 70, 229, 0.68);
          }
          html body.fest-dark [data-sh-scroll-nav="1"]::-webkit-scrollbar-thumb,
          html body.fest-dark [data-sh-scroll-sidebar="1"][data-sh-has-inner-nav="0"]::-webkit-scrollbar-thumb {
            background: rgba(148, 163, 184, 0.35);
          }
        }
      `;
    }
    document.head.appendChild(style);
  }

  function detectSidebarParts() {
    const sampleBtn =
      document.getElementById('shAdminNavBtn') ||
      document.getElementById('erAdminNavBtn') ||
      Array.from(document.querySelectorAll('aside button, nav button, [id*="sidebar" i] button, [class*="sidebar" i] button'))
        .find(b => /Fest\s*Info|Categories|Items/i.test((b.textContent || '').trim()));

    if (!sampleBtn || !sampleBtn.parentElement) return null;

    const buttonsWrap = sampleBtn.parentElement;
    let sidebarCard = buttonsWrap;
    let cur = buttonsWrap;

    while (cur && cur !== document.body) {
      const tag = (cur.tagName || '').toUpperCase();
      const idCls = ((cur.id || '') + ' ' + (cur.className || '')).toLowerCase();
      if (
        tag === 'ASIDE' ||
        /sidebar|sidenav|asb-panel|asb-rail/.test(idCls) ||
        (/ADMIN\s+NAVIGATION/i.test(cur.textContent || '') && cur.offsetWidth > 0 && cur.offsetWidth <= 400)
      ) {
        sidebarCard = cur;
        if (tag === 'ASIDE') break;
      }
      if (cur.parentElement && cur.parentElement.offsetWidth > window.innerWidth * 0.55) {
        break;
      }
      cur = cur.parentElement;
    }

    return {
      sidebarCard,
      buttonsWrap,
      separateNav: buttonsWrap !== sidebarCard
    };
  }

  function updateSidebarViewportHeight() {
    if (!boundCard || !boundCard.isConnected || window.innerWidth < 901) return;

    const topBar = document.getElementById('festWingSwitcherBar');
    const topBarBottom = topBar ? Math.max(0, Math.round(topBar.getBoundingClientRect().bottom)) : 0;
    const stickyTop = Math.max(14, topBarBottom + 10);

    const rect = boundCard.getBoundingClientRect();
    const minVisibleHeight = 240;
    const availTop = Math.min(
      Math.max(stickyTop, Math.round(rect.top)),
      Math.max(stickyTop, window.innerHeight - minVisibleHeight)
    );

    boundCard.style.setProperty('--sh-sb-sticky-top', `${stickyTop}px`);
    boundCard.style.setProperty('--sh-sb-avail-top', `${availTop}px`);
  }

  function scheduleHeightSync() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      updateSidebarViewportHeight();
    });
  }

  function onSidebarWheel(e) {
    if (window.innerWidth < 901 || !boundScrollEl || !boundScrollEl.isConnected) return;
    if (e.ctrlKey || e.metaKey) return; // Allow browser zoom (Ctrl + Wheel)

    const canScroll = boundScrollEl.scrollHeight > boundScrollEl.clientHeight + 2;
    if (!canScroll) return;

    // Keep scrolling strictly inside the sidebar when pointer is hovering over it
    e.preventDefault();
    e.stopPropagation();

    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 32;
    else if (e.deltaMode === 2) dy *= boundScrollEl.clientHeight;

    boundScrollEl.scrollTop += dy;
  }

  function bindSidebarScrolling() {
    const parts = detectSidebarParts();
    if (!parts) return;

    const { sidebarCard, buttonsWrap, separateNav } = parts;
    sidebarCard.setAttribute('data-sh-scroll-sidebar', '1');
    sidebarCard.setAttribute('data-sh-has-inner-nav', separateNav ? '1' : '0');

    if (separateNav) {
      buttonsWrap.setAttribute('data-sh-scroll-nav', '1');
      // Ensure any intermediate wrapper between sidebarCard and buttonsWrap passes flex height cleanly
      let mid = buttonsWrap.parentElement;
      while (mid && mid !== sidebarCard) {
        mid.setAttribute('data-sh-scroll-mid', '1');
        mid = mid.parentElement;
      }
      // Keep the "ADMIN NAVIGATION" header fixed at top of sidebar while menu items scroll
      Array.from(sidebarCard.children).forEach(ch => {
        if (ch !== buttonsWrap && !ch.contains(buttonsWrap)) {
          ch.style.flexShrink = '0';
        }
      });
    }

    boundScrollEl = separateNav ? buttonsWrap : sidebarCard;

    if (boundCard !== sidebarCard) {
      if (boundCard) boundCard.removeEventListener('wheel', onSidebarWheel, { passive: false });
      boundCard = sidebarCard;
      boundCard.addEventListener('wheel', onSidebarWheel, { passive: false });
    }

    updateSidebarViewportHeight();
  }

  function init() {
    ensureSidebarScrollStyles();
    bindSidebarScrolling();
    setTimeout(() => { ensureSidebarScrollStyles(); bindSidebarScrolling(); }, 500);
    setTimeout(bindSidebarScrolling, 1500);

    window.addEventListener('scroll', scheduleHeightSync, { passive: true });
    window.addEventListener('resize', scheduleHeightSync, { passive: true });

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      clearTimeout(obsTimer);
      obsTimer = setTimeout(() => {
        if (!boundCard || !boundCard.isConnected || !boundCard.hasAttribute('data-sh-scroll-sidebar')) {
          bindSidebarScrolling();
        } else {
          scheduleHeightSync();
        }
      }, 180);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();