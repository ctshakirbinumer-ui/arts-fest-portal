// results-fast-entry.js - Participant-Sheet Result Entry Studio inside "7. Results"
// Fixes blank #section-results conflict with results-studio.js via high-specificity visibility lock
// Workflow:
// 1) Search/Select Program by Code or Name (or Dropdown + Category/Status Filter) -> Shows full Program Details & Live Team Points
// 2) Displays ALL Registered/Participated Students of that Program in a clean table (Code Letter, Adm No, Name, Team, Category, Class)
// 3) Click 🥇 1st / 🥈 2nd / 🥉 3rd / 🎖️ Grade directly on each student's row -> Auto-calculates Points -> Save All in One Click!
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__rfeModuleLoaded) return;
  window.__rfeModuleLoaded = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const wingIcon = isSports ? '⚽' : '🎨';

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
    partsById: {},
    regsByItemId: {},
    resultsByItemId: {},
    gradeFormat: 'A',
    loading: false,
    loaded: false
  };

  const ui = {
    catFilter: '',
    statusFilter: 'all', // all | not_entered | entered
    selectedItemId: '',
    partSearch: '',
    partTeamFilter: '',
    showAllCategoryStudents: false,
    quickAdmText: '',
    extraRowKeys: [],
    acIndex: -1,
    drafts: {}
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

  function isOpenCategoryItem(item) {
    const t = getItemType(item).toLowerCase();
    return t === 'general' || t === 'kulliyya';
  }

  function isItemLocked(item) {
    return Boolean(item && (item.is_locked || item.locked));
  }

  function compareAdm(a, b) {
    const ra = getAdmNo(a);
    const rb = getAdmNo(b);
    const na = parseInt((ra.match(/\d+/) || ['999999999'])[0], 10);
    const nb = parseInt((rb.match(/\d+/) || ['999999999'])[0], 10);
    return na - nb || ra.localeCompare(rb) || String(a.name || '').localeCompare(String(b.name || ''));
  }

  function normalizeGradeValue(raw) {
    const s = String(raw || '').trim().toLowerCase();
    if (!s || s === 'none' || s === 'no grade' || s === '-') return 'None';
    if (s === 'a' || s === 'grade a' || s.includes('grade a')) return 'A';
    if (s === 'b' || s === 'grade b' || s.includes('grade b')) return 'B';
    if (s === 'c' || s === 'grade c' || s.includes('grade c')) return 'C';
    return 'None';
  }

  function formatGradeForDb(g) {
    if (!g || g === 'None') return 'None';
    return st.gradeFormat === 'Grade A' ? `Grade ${g}` : g;
  }

  function normalizePosFromDb(raw) {
    const s = String(raw || '').trim().toLowerCase();
    if (s.startsWith('1')) return '1st';
    if (s.startsWith('2')) return '2nd';
    if (s.startsWith('3')) return '3rd';
    return 'Grade Only';
  }

  function getPointRules() {
    const defaults = {
      ind: { '1st': 5, '2nd': 3, '3rd': 1 },
      grp: { '1st': 10, '2nd': 6, '3rd': 2 },
      grade: { A: 5, B: 3, C: 1, None: 0 }
    };
    try {
      const f = st.fest || {};
      const rawRules = isSports
        ? (f.sports_point_rules || f.point_rules)
        : (f.arts_point_rules || f.point_rules);
      const parsed = typeof rawRules === 'string' ? JSON.parse(rawRules) : rawRules;
      if (parsed && typeof parsed === 'object') {
        const ind = parsed.individual || parsed.ind || parsed;
        const grp = parsed.group || parsed.grp || parsed;
        const grd = parsed.grades || parsed.grade || parsed;
        const pick = (obj, keys, fb) => {
          for (const k of keys) {
            if (obj && obj[k] !== undefined && obj[k] !== '' && !isNaN(Number(obj[k]))) return Number(obj[k]);
          }
          return fb;
        };
        return {
          ind: {
            '1st': pick(ind, ['1st', 'first', 'ind_1st', 'individual_1st'], defaults.ind['1st']),
            '2nd': pick(ind, ['2nd', 'second', 'ind_2nd', 'individual_2nd'], defaults.ind['2nd']),
            '3rd': pick(ind, ['3rd', 'third', 'ind_3rd', 'individual_3rd'], defaults.ind['3rd'])
          },
          grp: {
            '1st': pick(grp, ['1st', 'first', 'grp_1st', 'group_1st'], defaults.grp['1st']),
            '2nd': pick(grp, ['2nd', 'second', 'grp_2nd', 'group_2nd'], defaults.grp['2nd']),
            '3rd': pick(grp, ['3rd', 'third', 'grp_3rd', 'group_3rd'], defaults.grp['3rd'])
          },
          grade: {
            A: pick(grd, ['A', 'a', 'grade_a', 'gradeA'], defaults.grade.A),
            B: pick(grd, ['B', 'b', 'grade_b', 'gradeB'], defaults.grade.B),
            C: pick(grd, ['C', 'c', 'grade_c', 'gradeC'], defaults.grade.C),
            None: 0
          }
        };
      }
    } catch (_) {}
    return defaults;
  }

  function calcPoints(item, position, grade) {
    const rules = getPointRules();
    const posTable = isGroupItem(item) ? rules.grp : rules.ind;
    const posPts = posTable[position] || 0;
    const gPts = rules.grade[normalizeGradeValue(grade)] || 0;
    return posPts + gPts;
  }

  // =========================================================
  // 1. NETWORK & AUTO-SYNC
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
        /\/rest\/v1\/(results|items|participants|registrations|teams|categories|fest_settings)/.test(rawUrl)) {
      if (!window.__rfeSuppressOwnSync) {
        clearTimeout(window.__rfeSyncTimer);
        window.__rfeSyncTimer = setTimeout(() => loadAllData(true), 450);
      }
    }

    return res;
  };

  // =========================================================
  // 2. STYLES (KEPT AT END OF <head> SO #rfeStudioRoot CAN NEVER BE HIDDEN)
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('rfeModuleStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'rfeModuleStyles';
      style.textContent = `
        /* CRITICAL FIX: Guarantee #rfeStudioRoot stays visible even if results-studio.js hides #section-results children */
        html body #section-results > #rfeStudioRoot,
        html body #section-results #rfeStudioRoot,
        html body #rfeStudioRoot {
          display: block !important;
          visibility: visible !important;
          opacity: 1 !important;
          height: auto !important;
          min-height: 220px !important;
          overflow: visible !important;
          position: relative !important;
          z-index: 2 !important;
        }

        html body #section-results > [data-rfe-legacy-hidden="1"],
        [data-rfe-legacy-hidden="1"] {
          display: none !important;
        }

        #rfeStudioRoot {
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
          margin-bottom: 20px;
        }

        .rfe-card {
          background: rgba(255, 255, 255, 0.98);
          border: 1.5px solid #e2e8f0;
          border-radius: 22px;
          padding: 20px 22px;
          margin-bottom: 16px;
          box-shadow: 0 12px 30px -16px rgba(15, 23, 42, 0.12);
        }
        body.fest-dark .rfe-card {
          background: rgba(15, 23, 42, 0.95);
          border-color: #334155;
          color: #f8fafc;
        }

        .rfe-prog-banner {
          border-color: #c7d2fe;
          background: linear-gradient(135deg, rgba(238, 242, 255, 0.55) 0%, rgba(255, 255, 255, 0.98) 60%);
        }
        body[data-fest-wing="Sports"] .rfe-prog-banner {
          border-color: #a7f3d0;
          background: linear-gradient(135deg, rgba(236, 253, 245, 0.58) 0%, rgba(255, 255, 255, 0.98) 60%);
        }
        body.fest-dark .rfe-prog-banner {
          background: rgba(15, 23, 42, 0.96);
          border-color: #4f46e5;
        }

        .rfe-title {
          margin: 0;
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 19px;
          font-weight: 900;
          line-height: 1.25;
        }
        .rfe-sub {
          margin: 3px 0 0;
          font-size: 12.5px;
          opacity: 0.75;
          font-weight: 600;
        }

        .rfe-label {
          display: block;
          font-size: 11.5px;
          font-weight: 800;
          margin-bottom: 5px;
          color: #1e293b;
        }
        body.fest-dark .rfe-label { color: #e2e8f0; }

        .rfe-search-grid {
          display: grid;
          grid-template-columns: 1.45fr 1.55fr 0.85fr 0.75fr;
          gap: 10px;
          align-items: end;
        }
        @media (max-width: 900px) {
          .rfe-search-grid { grid-template-columns: 1fr 1fr; }
        }
        @media (max-width: 560px) {
          .rfe-search-grid { grid-template-columns: 1fr; }
        }

        .rfe-inp, .rfe-sel {
          width: 100% !important;
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 12px !important;
          padding: 9px 12px !important;
          font-size: 13px !important;
          font-weight: 700 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          outline: none;
          box-sizing: border-box;
          font-family: inherit;
        }
        .rfe-inp:focus, .rfe-sel:focus {
          border-color: #4f46e5 !important;
          box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.14) !important;
        }
        body.fest-dark .rfe-inp, body.fest-dark .rfe-sel {
          background: #0f172a !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
        }

        /* Autocomplete Dropdown */
        .rfe-ac-wrap { position: relative; }
        .rfe-ac-list {
          position: absolute;
          top: calc(100% + 5px);
          left: 0;
          right: 0;
          z-index: 980;
          max-height: 290px;
          overflow-y: auto;
          background: #ffffff;
          border: 1.5px solid #c7d2fe;
          border-radius: 14px;
          box-shadow: 0 20px 44px -12px rgba(15, 23, 42, 0.28);
          padding: 5px;
        }
        body.fest-dark .rfe-ac-list { background: #0f172a; border-color: #475569; }
        .rfe-ac-item {
          padding: 8px 10px;
          border-radius: 10px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-size: 12.5px;
        }
        .rfe-ac-item:hover, .rfe-ac-item.active { background: #eef2ff; }
        body.fest-dark .rfe-ac-item:hover, body.fest-dark .rfe-ac-item.active { background: rgba(79, 70, 229, 0.26); }

        /* Team Points Strip */
        .rfe-team-strip {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
          gap: 10px;
          margin-top: 14px;
        }
        .rfe-team-pill {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 10px 14px;
          border-radius: 14px;
          border: 1.5px solid #e2e8f0;
          background: #ffffff;
          font-weight: 900;
          font-size: 13.5px;
        }
        body.fest-dark .rfe-team-pill { background: #1e293b; border-color: #334155; }

        /* Badges */
        .rfe-badge {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 3px 9px;
          border-radius: 999px;
          font-size: 11px;
          font-weight: 800;
          white-space: nowrap;
        }
        .rfe-b-blue { background: #dbeafe; color: #1d4ed8; }
        .rfe-b-green { background: #dcfce7; color: #166534; }
        .rfe-b-amber { background: #fef3c7; color: #92400e; }
        .rfe-b-red { background: #fee2e2; color: #b91c1c; }
        .rfe-b-purple { background: #f3e8ff; color: #6b21a8; }
        .rfe-b-slate { background: #f1f5f9; color: #475569; }
        body.fest-dark .rfe-b-slate { background: #1e293b; color: #cbd5e1; }

        /* Buttons */
        html body button.rfe-btn[type="button"],
        html body button.rfe-btn[type="submit"] {
          border: 1px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          padding: 8px 14px;
          border-radius: 11px;
          font-size: 12.5px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          white-space: nowrap;
          transition: all 0.14s ease;
        }
        body.fest-dark button.rfe-btn[type="button"],
        body.fest-dark button.rfe-btn[type="submit"] {
          background-color: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }
        html body button.rfe-btn.primary[type="button"],
        html body button.rfe-btn.primary[type="submit"] {
          border: none !important;
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5, #7c3aed) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          box-shadow: 0 8px 18px -6px rgba(79, 70, 229, 0.5);
        }
        html body[data-fest-wing="Sports"] button.rfe-btn.primary[type="button"],
        html body[data-fest-wing="Sports"] button.rfe-btn.primary[type="submit"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        }
        html body button.rfe-btn.danger[type="button"] {
          border: 1px solid #fecdd3 !important;
          background-color: #fff1f2 !important;
          color: #be123c !important;
          -webkit-text-fill-color: #be123c !important;
        }
        html body button.rfe-btn.mini[type="button"] {
          padding: 5px 9px;
          font-size: 11.5px;
          border-radius: 9px;
        }
        html body button.rfe-btn:disabled { opacity: 0.48; cursor: not-allowed; }

        /* Direct 1st / 2nd / 3rd / Grade Selection Toggle Buttons on Every Student Row */
        .rfe-pos-group {
          display: inline-flex;
          flex-wrap: wrap;
          gap: 5px;
          align-items: center;
        }
        html body button.rfe-pos-btn[type="button"] {
          border: 1.5px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #334155 !important;
          -webkit-text-fill-color: #334155 !important;
          padding: 5px 10px;
          border-radius: 10px;
          font-size: 11.5px;
          font-weight: 800;
          cursor: pointer;
          white-space: nowrap;
          transition: all 0.12s ease;
        }
        body.fest-dark button.rfe-pos-btn[type="button"] {
          background-color: #1e293b !important;
          border-color: #475569 !important;
          color: #cbd5e1 !important;
          -webkit-text-fill-color: #cbd5e1 !important;
        }
        html body button.rfe-pos-btn[type="button"]:hover {
          border-color: #6366f1 !important;
          transform: translateY(-1px);
        }
        html body button.rfe-pos-btn.sel-1st[type="button"] {
          border-color: #f59e0b !important;
          background-color: #fef3c7 !important;
          background-image: linear-gradient(135deg, #fde68a, #f59e0b) !important;
          color: #451a03 !important;
          -webkit-text-fill-color: #451a03 !important;
          box-shadow: 0 4px 12px -4px rgba(245, 158, 11, 0.55);
        }
        html body button.rfe-pos-btn.sel-2nd[type="button"] {
          border-color: #64748b !important;
          background-color: #e2e8f0 !important;
          background-image: linear-gradient(135deg, #f1f5f9, #cbd5e1) !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          box-shadow: 0 4px 12px -4px rgba(100, 116, 139, 0.45);
        }
        html body button.rfe-pos-btn.sel-3rd[type="button"] {
          border-color: #ea580c !important;
          background-color: #ffedd5 !important;
          background-image: linear-gradient(135deg, #fed7aa, #fb923c) !important;
          color: #431407 !important;
          -webkit-text-fill-color: #431407 !important;
          box-shadow: 0 4px 12px -4px rgba(234, 88, 12, 0.45);
        }
        html body button.rfe-pos-btn.sel-grade[type="button"] {
          border-color: #7c3aed !important;
          background-color: #ede9fe !important;
          background-image: linear-gradient(135deg, #ddd6fe, #c4b5fd) !important;
          color: #3b0764 !important;
          -webkit-text-fill-color: #3b0764 !important;
        }
        html body button.rfe-pos-btn:disabled { opacity: 0.45; cursor: not-allowed; transform: none; }

        /* Participants Sheet Toolbar */
        .rfe-sheet-bar {
          display: flex;
          flex-wrap: wrap;
          gap: 9px;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 12px;
          padding: 12px 14px;
          border-radius: 15px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
        }
        body.fest-dark .rfe-sheet-bar { background: rgba(30, 41, 59, 0.55); border-color: #334155; }

        /* Quick Adm No Bar */
        .rfe-quick-adm-bar {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          align-items: center;
          padding: 10px 14px;
          border-radius: 14px;
          background: #eef2ff;
          border: 1.5px dashed #a5b4fc;
          margin-bottom: 12px;
        }
        body.fest-dark .rfe-quick-adm-bar {
          background: rgba(79, 70, 229, 0.14);
          border-color: rgba(129, 140, 248, 0.45);
        }

        /* Participants Table */
        .rfe-table-wrap {
          width: 100%;
          overflow-x: auto;
          border: 1.5px solid #e2e8f0;
          border-radius: 16px;
          background: #ffffff;
        }
        body.fest-dark .rfe-table-wrap { background: #0f172a; border-color: #334155; }
        .rfe-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 12.5px;
        }
        .rfe-table th {
          background: #f1f5f9 !important;
          padding: 11px 10px !important;
          text-align: left;
          font-size: 10.5px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          border-bottom: 1.5px solid #e2e8f0 !important;
          white-space: nowrap;
        }
        .rfe-table th.num, .rfe-table td.num { text-align: center; }
        .rfe-table td {
          padding: 9px 10px !important;
          border-bottom: 1px solid #f1f5f9 !important;
          vertical-align: middle;
        }
        .rfe-table tbody tr.rfe-row-winner {
          background: rgba(240, 253, 244, 0.85) !important;
          box-shadow: inset 4px 0 0 #22c55e;
        }
        .rfe-table tbody tr.rfe-row-dirty {
          background: rgba(254, 249, 195, 0.55) !important;
          box-shadow: inset 4px 0 0 #f59e0b;
        }
        body.fest-dark .rfe-table th { background: #1e293b !important; border-color: #334155 !important; }
        body.fest-dark .rfe-table td { border-color: rgba(51, 65, 85, 0.5) !important; }
        body.fest-dark .rfe-table tbody tr.rfe-row-winner { background: rgba(22, 163, 74, 0.16) !important; }
        body.fest-dark .rfe-table tbody tr.rfe-row-dirty { background: rgba(245, 158, 11, 0.16) !important; }

        .rfe-row-sel {
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 9px !important;
          padding: 5px 7px !important;
          font-size: 11.5px !important;
          font-weight: 800 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          width: auto !important;
        }
        .rfe-row-pts {
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 9px !important;
          padding: 5px 7px !important;
          font-size: 12px !important;
          font-weight: 900 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          width: 66px !important;
          text-align: center;
        }
        body.fest-dark .rfe-row-sel, body.fest-dark .rfe-row-pts {
          background: #0f172a !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
        }

        .rfe-avatar {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          object-fit: cover;
          border: 1.5px solid #cbd5e1;
          flex-shrink: 0;
        }
        .rfe-avatar-init {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          background: #eef2ff;
          color: #4338ca;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 11.5px;
          font-weight: 900;
          flex-shrink: 0;
        }
        body.fest-dark .rfe-avatar-init { background: #1e293b; color: #a5b4fc; }

        .rfe-winners-strip {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-top: 12px;
        }
        .rfe-winner-chip {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 6px 11px;
          border-radius: 12px;
          background: #ffffff;
          border: 1.5px solid #86efac;
          font-size: 12px;
          font-weight: 800;
        }
        body.fest-dark .rfe-winner-chip { background: #1e293b; border-color: #22c55e; }
      `;
    }
    // Always re-append at the very end of <head> so visibility rules win over results-studio.js
    document.head.appendChild(style);
  }

  // =========================================================
  // 3. HIDE OLD RESULTS STUDIO UI & GUARANTEE OUR ROOT IS VISIBLE
  // =========================================================
  function ensureMountRoot() {
    const sec = document.getElementById('section-results');
    if (!sec) return null;
    let root = document.getElementById('rfeStudioRoot');
    if (!root) {
      root = document.createElement('div');
      root.id = 'rfeStudioRoot';
      sec.insertBefore(root, sec.firstChild);
    } else if (root.parentElement !== sec) {
      sec.insertBefore(root, sec.firstChild);
    }
    root.classList.remove('hidden');
    root.removeAttribute('data-rfe-legacy-hidden');
    root.style.setProperty('display', 'block', 'important');
    root.style.setProperty('visibility', 'visible', 'important');
    root.style.setProperty('opacity', '1', 'important');
    return root;
  }

  function hideLegacyResultsUI() {
    const sec = document.getElementById('section-results');
    if (!sec) return;
    ensureMountRoot();

    Array.from(sec.children).forEach(ch => {
      if (ch.id === 'rfeStudioRoot') return;
      if (ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE') return;

      const txt = ch.textContent || '';
      const isJudgingOrPosterOnly =
        /Judging\s+Sheet\s+Manager|WhatsApp\s+Poster\s+Studio/i.test(txt) &&
        !/Enter\s+New\s+Result|TEAM-WISE\s+POINTS\s+IN|Select\s+Winner/i.test(txt);

      if (!isJudgingOrPosterOnly) {
        ch.setAttribute('data-rfe-legacy-hidden', '1');
      }
    });
  }

  // =========================================================
  // 4. DATA LOADER & DRAFT STATE BUILDER
  // =========================================================
  async function loadAllData(silent = false) {
    if (st.loading) return;
    st.loading = true;
    try {
      const [festArr, teams, cats, items, parts, regs, results] = await Promise.all([
        restGet('fest_settings?select=*&limit=1'),
        restGet('teams?select=*&order=name.asc'),
        restGet('categories?select=*&order=name.asc'),
        restGet(`items?select=*&wing=eq.${activeWing}&order=name.asc`),
        restGet('participants?select=*'),
        restGet(`registrations?select=*&wing=eq.${activeWing}`),
        restGet(`results?select=*&wing=eq.${activeWing}&order=created_at.asc`)
      ]);

      st.fest = (Array.isArray(festArr) && festArr[0]) || null;
      st.teams = Array.isArray(teams) ? teams : [];
      st.categories = Array.isArray(cats) ? cats : [];
      st.items = Array.isArray(items) ? items : [];
      st.participants = Array.isArray(parts) ? parts : [];
      st.registrations = Array.isArray(regs) ? regs : [];
      st.results = Array.isArray(results) ? results : [];

      const sampleWithGrade = st.results.find(r => r.grade && String(r.grade).trim() && String(r.grade).toLowerCase() !== 'none');
      if (sampleWithGrade) {
        st.gradeFormat = /^grade\s+/i.test(String(sampleWithGrade.grade).trim()) ? 'Grade A' : 'A';
      }

      st.teamsById = {};
      st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });
      st.catsById = {};
      st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
      st.itemsById = {};
      st.items.forEach(it => { st.itemsById[String(it.id)] = it; });
      st.partsById = {};
      st.participants.forEach(p => { st.partsById[String(p.id)] = p; });

      st.regsByItemId = {};
      st.registrations.forEach(r => {
        const k = String(r.item_id || '');
        if (!k) return;
        if (!st.regsByItemId[k]) st.regsByItemId[k] = [];
        st.regsByItemId[k].push(r);
      });

      st.resultsByItemId = {};
      st.results.forEach(r => {
        const k = String(r.item_id || '');
        if (!k) return;
        if (!st.resultsByItemId[k]) st.resultsByItemId[k] = [];
        st.resultsByItemId[k].push(r);
      });

      if (ui.selectedItemId && !st.itemsById[ui.selectedItemId]) {
        ui.selectedItemId = '';
        ui.drafts = {};
      } else if (ui.selectedItemId) {
        syncDraftsFromDb(ui.selectedItemId, true);
      }

      st.loaded = true;
      injectStyles();
      hideLegacyResultsUI();
      renderStudio();
    } catch (_) {
    } finally {
      st.loading = false;
    }
  }

  function syncDraftsFromDb(itemId, preserveDirty = false) {
    const prevDrafts = preserveDirty ? ui.drafts : {};
    const nextDrafts = {};

    const dbRows = st.resultsByItemId[String(itemId)] || [];
    dbRows.forEach(r => {
      const key = r.participant_id ? `p:${r.participant_id}` : (r.team_id ? `t:${r.team_id}` : '');
      if (!key) return;
      if (preserveDirty && prevDrafts[key] && prevDrafts[key].dirty) {
        nextDrafts[key] = prevDrafts[key];
      } else {
        nextDrafts[key] = {
          resultId: String(r.id),
          participantId: r.participant_id ? String(r.participant_id) : '',
          teamId: r.team_id ? String(r.team_id) : (r.participant_id && st.partsById[String(r.participant_id)] ? String(st.partsById[String(r.participant_id)].team_id || '') : ''),
          position: normalizePosFromDb(r.position),
          grade: normalizeGradeValue(r.grade),
          points: Number(r.points) || 0,
          dirty: false,
          saved: true
        };
      }
    });

    if (preserveDirty) {
      Object.keys(prevDrafts).forEach(k => {
        if (!nextDrafts[k] && prevDrafts[k] && prevDrafts[k].dirty && prevDrafts[k].position) {
          nextDrafts[k] = prevDrafts[k];
        }
      });
    }

    ui.drafts = nextDrafts;
  }

  function selectProgram(itemId) {
    ui.selectedItemId = String(itemId || '');
    ui.partSearch = '';
    ui.partTeamFilter = '';
    ui.quickAdmText = '';
    ui.extraRowKeys = [];
    ui.acIndex = -1;
    ui.drafts = {};

    if (ui.selectedItemId) {
      syncDraftsFromDb(ui.selectedItemId, false);
    }

    renderStudio();
  }

  // =========================================================
  // 5. BUILD PARTICIPANT ROWS FOR THE SELECTED PROGRAM
  // =========================================================
  function buildParticipantRows(item) {
    if (!item) return { rows: [], registeredCount: 0 };

    const regs = st.regsByItemId[String(item.id)] || [];
    const rows = [];
    const seen = new Set();

    const addParticipantRow = (p, reg, sourceTag) => {
      if (!p) return;
      const key = `p:${p.id}`;
      if (seen.has(key)) return;
      seen.add(key);
      const team = st.teamsById[String((reg && reg.team_id) || p.team_id)] || null;
      const cat = st.catsById[String(p.category_id)] || null;
      rows.push({
        key,
        kind: 'participant',
        p,
        team,
        cat,
        cls: getStudentClass(p),
        photo: getStudentPhoto(p),
        codeLetter: reg ? String(reg.code_letter || reg.code || '').trim() : '',
        itemTitle: reg ? String(reg.item_title || '').trim() : '',
        registered: Boolean(reg),
        sourceTag
      });
    };

    const addTeamRow = (t, reg, sourceTag) => {
      if (!t) return;
      const key = `t:${t.id}`;
      if (seen.has(key)) return;
      seen.add(key);
      rows.push({
        key,
        kind: 'team',
        p: null,
        team: t,
        cat: st.catsById[String(item.category_id)] || null,
        cls: '',
        photo: '',
        codeLetter: reg ? String(reg.code_letter || reg.code || '').trim() : '',
        itemTitle: reg ? String(reg.item_title || '').trim() : '',
        registered: Boolean(reg),
        sourceTag
      });
    };

    let regCount = 0;
    regs.forEach(r => {
      if (r.participant_id && st.partsById[String(r.participant_id)]) {
        regCount++;
        addParticipantRow(st.partsById[String(r.participant_id)], r, 'Registered');
      } else if (r.team_id && st.teamsById[String(r.team_id)]) {
        regCount++;
        addTeamRow(st.teamsById[String(r.team_id)], r, 'Registered Team');
      }
    });

    Object.keys(ui.drafts).forEach(k => {
      if (seen.has(k)) return;
      const d = ui.drafts[k];
      if (d.participantId && st.partsById[d.participantId]) {
        addParticipantRow(st.partsById[d.participantId], null, d.saved ? 'Saved Result' : 'Selected');
      } else if (d.teamId && st.teamsById[d.teamId]) {
        addTeamRow(st.teamsById[d.teamId], null, d.saved ? 'Saved Team Result' : 'Selected Team');
      }
    });

    ui.extraRowKeys.forEach(k => {
      if (seen.has(k)) return;
      if (k.startsWith('p:')) {
        const p = st.partsById[k.slice(2)];
        if (p) addParticipantRow(p, null, 'Added via Adm No');
      }
    });

    if (isGroupItem(item)) {
      st.teams.forEach(t => addTeamRow(t, null, 'Team Entry'));
    }

    if (ui.showAllCategoryStudents) {
      const pool = isOpenCategoryItem(item)
        ? st.participants
        : st.participants.filter(p => String(p.category_id) === String(item.category_id));
      pool.slice().sort(compareAdm).forEach(p => {
        addParticipantRow(p, null, 'Category Student');
      });
    }

    rows.sort((a, b) => {
      if (a.registered !== b.registered) return a.registered ? -1 : 1;
      if (a.kind !== b.kind) return a.kind === 'participant' ? -1 : 1;
      if (a.codeLetter && b.codeLetter && a.codeLetter !== b.codeLetter) {
        return a.codeLetter.localeCompare(b.codeLetter, undefined, { numeric: true });
      }
      if (a.p && b.p) return compareAdm(a.p, b.p);
      return String(a.team?.name || '').localeCompare(String(b.team?.name || ''));
    });

    return { rows, registeredCount: regCount };
  }

  function lookupStudentByAdm(raw) {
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

  // =========================================================
  // 6. ROW SELECTION & DATABASE SAVE / DELETE HANDLERS
  // =========================================================
  async function markProgramEnteringIfNeeded(item) {
    if (!item || isItemLocked(item)) return;
    const cur = String(item.result_status || '').trim().toLowerCase();
    if (!cur || cur === 'not_entered') {
      item.result_status = 'entering';
      try {
        window.__rfeSuppressOwnSync = true;
        await db.from('items').update({ result_status: 'entering' }).eq('id', item.id);
      } catch (_) {
      } finally {
        setTimeout(() => { window.__rfeSuppressOwnSync = false; }, 250);
      }
    }
  }

  function toggleRowPosition(rowKey, targetPos, meta) {
    const item = st.itemsById[ui.selectedItemId];
    if (!item) return;
    if (isItemLocked(item)) {
      notify(`🔒 "${item.name}" is LOCKED. Unlock it in "8. Entered Results" first.`, true);
      return;
    }

    const existing = ui.drafts[rowKey];

    if (existing && existing.position === targetPos) {
      if (existing.saved && existing.resultId) {
        deleteSavedRow(rowKey);
      } else {
        delete ui.drafts[rowKey];
        renderStudio();
      }
      return;
    }

    const defaultGrade = existing ? existing.grade : (isSports ? 'None' : 'A');
    const autoPts = calcPoints(item, targetPos, defaultGrade);

    ui.drafts[rowKey] = {
      resultId: existing ? existing.resultId : '',
      participantId: meta.participantId || (existing ? existing.participantId : ''),
      teamId: meta.teamId || (existing ? existing.teamId : ''),
      position: targetPos,
      grade: defaultGrade,
      points: autoPts,
      dirty: true,
      saved: existing ? existing.saved : false
    };

    markProgramEnteringIfNeeded(item);
    renderStudio();
  }

  function updateRowGrade(rowKey, nextGrade) {
    const item = st.itemsById[ui.selectedItemId];
    const d = ui.drafts[rowKey];
    if (!item || !d) return;
    d.grade = nextGrade;
    d.points = calcPoints(item, d.position, nextGrade);
    d.dirty = true;
    renderStudio();
  }

  function updateRowPointsLive(rowKey, rawVal) {
    const d = ui.drafts[rowKey];
    if (!d) return;
    const n = Number(rawVal);
    d.points = isNaN(n) ? 0 : n;
    d.dirty = true;
    updateSaveButtonCountersOnly();
  }

  function updateSaveButtonCountersOnly() {
    const dirtyCount = Object.values(ui.drafts).filter(d => d.dirty && d.position).length;
    document.querySelectorAll('[data-rfe-save-all]').forEach(btn => {
      btn.disabled = dirtyCount === 0;
      btn.textContent = dirtyCount > 0
        ? `💾 Save All Selected Results (${dirtyCount})`
        : '✅ All Changes Saved';
    });
  }

  async function persistSingleDraft(item, d) {
    const payload = {
      item_id: item.id,
      participant_id: d.participantId || null,
      team_id: d.teamId || null,
      position: d.position === 'Grade Only' ? 'None' : d.position,
      grade: formatGradeForDb(d.grade),
      points: Number(d.points) || 0,
      wing: activeWing
    };

    let attempts = 0;
    while (attempts < 5) {
      attempts++;
      const q = d.resultId
        ? db.from('results').update(payload).eq('id', d.resultId)
        : db.from('results').insert(payload).select();
      const { data, error } = await q;
      if (!error) {
        if (!d.resultId && Array.isArray(data) && data[0] && data[0].id) {
          d.resultId = String(data[0].id);
        }
        d.dirty = false;
        d.saved = true;
        return;
      }
      const msg = String(error.message || '');
      const colMatch = msg.match(/Could not find the '([^']+)' column/i) ||
                       msg.match(/column "([^"]+)" of relation "results" does not exist/i);
      if (colMatch && colMatch[1] && colMatch[1] !== 'item_id' && colMatch[1] !== 'points') {
        delete payload[colMatch[1]];
      } else {
        throw error;
      }
    }
  }

  async function saveDraftKeys(keys) {
    const item = st.itemsById[ui.selectedItemId];
    if (!item) return;
    if (isItemLocked(item)) {
      notify(`🔒 "${item.name}" is LOCKED. Unlock it in "8. Entered Results" first.`, true);
      return;
    }

    const targets = keys
      .map(k => ui.drafts[k])
      .filter(d => d && d.dirty && d.position);

    if (!targets.length) return;

    document.querySelectorAll('[data-rfe-save-all]').forEach(b => {
      b.disabled = true;
      b.textContent = `Saving ${targets.length} result${targets.length > 1 ? 's' : ''}...`;
    });

    window.__rfeSuppressOwnSync = true;
    try {
      for (const d of targets) {
        await persistSingleDraft(item, d);
      }

      const curSt = String(item.result_status || '').trim().toLowerCase();
      if (!curSt || curSt === 'not_entered' || curSt === 'entering' || curSt === 'draft') {
        try {
          await db.from('items').update({ result_status: 'entered' }).eq('id', item.id);
          item.result_status = 'entered';
        } catch (_) {}
      }

      notify(`✅ Saved ${targets.length} result${targets.length > 1 ? 's' : ''} for "${item.name}"!`);
    } catch (err) {
      notify('Save failed: ' + err.message, true);
    } finally {
      setTimeout(() => { window.__rfeSuppressOwnSync = false; }, 350);
      await loadAllData(true);
    }
  }

  async function deleteSavedRow(rowKey) {
    const item = st.itemsById[ui.selectedItemId];
    const d = ui.drafts[rowKey];
    if (!item || !d) return;
    if (isItemLocked(item)) {
      notify(`🔒 "${item.name}" is LOCKED. Unlock it in "8. Entered Results" first.`, true);
      return;
    }

    if (!d.resultId) {
      delete ui.drafts[rowKey];
      renderStudio();
      return;
    }

    if (!confirm('Remove this saved result?')) return;

    window.__rfeSuppressOwnSync = true;
    try {
      const { error } = await db.from('results').delete().eq('id', d.resultId);
      if (error) throw error;
      delete ui.drafts[rowKey];
      notify('✅ Result removed.');
    } catch (err) {
      notify('Delete failed: ' + err.message, true);
    } finally {
      setTimeout(() => { window.__rfeSuppressOwnSync = false; }, 350);
      await loadAllData(true);
    }
  }

  // =========================================================
  // 7. MAIN RENDERER
  // =========================================================
  function renderStudio() {
    const root = ensureMountRoot();
    if (!root) return;

    const item = ui.selectedItemId ? st.itemsById[ui.selectedItemId] : null;
    const itemCat = item ? st.catsById[String(item.category_id)] : null;
    const locked = isItemLocked(item);

    const dropdownItems = st.items.filter(it => {
      if (ui.catFilter && String(it.category_id) !== ui.catFilter) return false;
      const rCnt = (st.resultsByItemId[String(it.id)] || []).length;
      if (ui.statusFilter === 'not_entered' && rCnt > 0) return false;
      if (ui.statusFilter === 'entered' && rCnt === 0) return false;
      return true;
    });

    const progInputText = item
      ? `${item.item_code ? item.item_code + ' — ' : ''}${item.name}`
      : '';

    const { rows: allPartRows, registeredCount } = buildParticipantRows(item);

    const teamPts = {};
    st.teams.forEach(t => { teamPts[String(t.id)] = 0; });
    Object.values(ui.drafts).forEach(d => {
      if (!d.position) return;
      const tid = d.teamId || (d.participantId && st.partsById[d.participantId] ? String(st.partsById[d.participantId].team_id || '') : '');
      if (tid && tid in teamPts) teamPts[tid] += (Number(d.points) || 0);
    });

    const pq = ui.partSearch.trim().toLowerCase();
    const visibleRows = allPartRows.filter(r => {
      if (ui.partTeamFilter && String(r.team?.id || '') !== ui.partTeamFilter) return false;
      if (pq) {
        const hay = `${r.codeLetter} ${r.p ? getAdmNo(r.p) + ' ' + r.p.name + ' ' + r.cls : ''} ${r.team ? r.team.name : ''} ${r.cat ? r.cat.name : ''}`.toLowerCase();
        if (!hay.includes(pq)) return false;
      }
      return true;
    });

    const activeWinners = Object.entries(ui.drafts)
      .filter(([, d]) => Boolean(d.position))
      .sort((a, b) => {
        const rank = pos => pos === '1st' ? 1 : (pos === '2nd' ? 2 : (pos === '3rd' ? 3 : 4));
        return rank(a[1].position) - rank(b[1].position);
      });

    const dirtyKeys = Object.keys(ui.drafts).filter(k => ui.drafts[k].dirty && ui.drafts[k].position);
    const savedCount = activeWinners.filter(([, d]) => d.saved && !d.dirty).length;

    const statusBadge = item
      ? (String(item.result_status || '').toLowerCase() === 'published' ? '<span class="rfe-badge rfe-b-green">🚀 Published</span>'
        : (String(item.result_status || '').toLowerCase() === 'checked' ? '<span class="rfe-badge rfe-b-blue">✅ Checked to Publish (CP)</span>'
        : (String(item.result_status || '').toLowerCase() === 'entered' || savedCount > 0 ? '<span class="rfe-badge rfe-b-purple">📥 Entered</span>'
        : (String(item.result_status || '').toLowerCase() === 'entering' || dirtyKeys.length > 0 ? '<span class="rfe-badge rfe-b-amber">✍️ Entering... (Draft)</span>'
        : '<span class="rfe-badge rfe-b-slate">📋 Not Entered</span>'))))
      : '';

    const quickStu = ui.quickAdmText.trim() ? lookupStudentByAdm(ui.quickAdmText) : null;

    root.innerHTML = `
      <!-- STEP 1: SEARCH / SELECT PROGRAM -->
      <div class="rfe-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;">
          <div>
            <h2 class="rfe-title">🏆 ${wingIcon} ${activeWing} Results Entry — Search Program &amp; Select Winners</h2>
            <p class="rfe-sub">
              Search a Program by Code or Name to load all participated students, then click <strong>1st / 2nd / 3rd</strong> directly on each student's row.
            </p>
          </div>
          <button type="button" id="rfeSyncAllBtn" class="rfe-btn mini">🔄 Sync Data</button>
        </div>

        <div class="rfe-search-grid">
          <div class="rfe-ac-wrap">
            <label class="rfe-label">🔍 Search by Program Code or Name</label>
            <input id="rfeProgSearch" class="rfe-inp" type="text"
              value="${esc(progInputText)}"
              placeholder="Type code (e.g. AN37, AS09) or program name..." />
            <div id="rfeProgAcList" class="rfe-ac-list" style="display:none;"></div>
          </div>

          <div>
            <label class="rfe-label">📋 Or Pick Program (${dropdownItems.length})</label>
            <select id="rfeProgSelect" class="rfe-sel">
              <option value="">-- Select Program (${dropdownItems.length}) --</option>
              ${dropdownItems.map(it => {
                const c = st.catsById[String(it.category_id)];
                const regC = (st.regsByItemId[String(it.id)] || []).length;
                const resC = (st.resultsByItemId[String(it.id)] || []).length;
                const lbl = `${it.item_code ? '[' + it.item_code + '] ' : ''}${it.name}${c ? ' — ' + c.name : ''} (${regC} reg${resC ? ', ' + resC + ' won' : ''})`;
                return `<option value="${esc(it.id)}" ${String(it.id) === ui.selectedItemId ? 'selected' : ''}>${esc(lbl)}</option>`;
              }).join('')}
            </select>
          </div>

          <div>
            <label class="rfe-label">🏷️ Category</label>
            <select id="rfeCatFilter" class="rfe-sel">
              <option value="">All Categories</option>
              ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.catFilter === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>

          <div>
            <label class="rfe-label">🚦 Filter</label>
            <select id="rfeStatusFilter" class="rfe-sel">
              <option value="all" ${ui.statusFilter === 'all' ? 'selected' : ''}>All (${st.items.length})</option>
              <option value="not_entered" ${ui.statusFilter === 'not_entered' ? 'selected' : ''}>Not Entered</option>
              <option value="entered" ${ui.statusFilter === 'entered' ? 'selected' : ''}>Entered</option>
            </select>
          </div>
        </div>
      </div>

      ${!item ? `
        <div class="rfe-card" style="text-align:center;padding:42px 20px;">
          <div style="font-size:38px;margin-bottom:8px;">${st.loaded ? '🔎' : '⏳'}</div>
          <div style="font-size:16px;font-weight:900;margin-bottom:4px;">
            ${st.loaded ? 'Search a Program Code or Name Above' : `Loading ${activeWing} Programs & Participants...`}
          </div>
          <div style="font-size:13px;opacity:0.72;">
            Once you select a program, its details and the full list of participated students will appear here so you can pick <strong>🥇 1st</strong>, <strong>🥈 2nd</strong> &amp; <strong>🥉 3rd</strong> in one click.
          </div>
        </div>
      ` : `
        <!-- STEP 2: SELECTED PROGRAM DETAILS + LIVE TEAM POINTS -->
        <div class="rfe-card rfe-prog-banner">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:12px;">
            <div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:7px;align-items:center;">
                ${item.item_code ? `<span class="rfe-badge rfe-b-blue">${esc(item.item_code)}</span>` : ''}
                ${itemCat ? `<span class="rfe-badge rfe-b-slate">🏷️ ${esc(itemCat.name)}</span>` : ''}
                <span class="rfe-badge rfe-b-purple">${esc(getItemType(item))}</span>
                ${!isSports ? `<span class="rfe-badge ${item.stage_type === 'Non-Stage' ? 'rfe-b-amber' : 'rfe-b-blue'}">${item.stage_type === 'Non-Stage' ? '✍️ Non-Stage' : '🎭 Stage'}</span>` : ''}
                ${statusBadge}
                ${locked ? '<span class="rfe-badge rfe-b-red">🔒 Locked</span>' : ''}
              </div>
              <h2 class="rfe-title" style="font-size:22px;">${esc(item.name)}</h2>
              <div class="rfe-sub">
                👥 Participated / Registered: <strong>${registeredCount}</strong> &nbsp;•&nbsp;
                🏆 Selected Winners: <strong>${activeWinners.length}</strong>
                ${dirtyKeys.length > 0 ? ` &nbsp;•&nbsp; <span style="color:#d97706;font-weight:900;">⚠️ ${dirtyKeys.length} Unsaved Change${dirtyKeys.length > 1 ? 's' : ''}</span>` : ''}
              </div>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
              <button type="button" class="rfe-btn primary" data-rfe-save-all="1" ${dirtyKeys.length === 0 || locked ? 'disabled' : ''}>
                ${dirtyKeys.length > 0 ? `💾 Save All Selected Results (${dirtyKeys.length})` : '✅ All Changes Saved'}
              </button>
              <button type="button" id="rfeGoEnteredTabBtn" class="rfe-btn">📊 Change Status (CP / P) →</button>
            </div>
          </div>

          <!-- Team-wise Points Preview -->
          <div class="rfe-team-strip">
            ${st.teams.map(t => {
              const pts = teamPts[String(t.id)] || 0;
              return `
                <div class="rfe-team-pill">
                  <span>${esc(t.code || t.name)}</span>
                  <span style="font-size:16px;color:${pts > 0 ? '#059669' : '#94a3b8'};">${fmtNum(pts)}</span>
                </div>
              `;
            }).join('')}
          </div>

          <!-- Current Winners Summary Strip -->
          ${activeWinners.length > 0 ? `
            <div class="rfe-winners-strip">
              ${activeWinners.map(([k, d]) => {
                const p = d.participantId ? st.partsById[d.participantId] : null;
                const t = st.teamsById[d.teamId || (p && p.team_id)] || null;
                const medal = d.position === '1st' ? '🥇' : (d.position === '2nd' ? '🥈' : (d.position === '3rd' ? '🥉' : '🎖️'));
                const label = p ? `${p.name} (#${getAdmNo(p)})` : (t ? `TEAM: ${t.name}` : 'Winner');
                return `
                  <div class="rfe-winner-chip" style="${d.dirty ? 'border-color:#f59e0b;background:#fffbeb;' : ''}">
                    <span>${medal} <strong>${esc(d.position)}</strong></span>
                    <span>${esc(label)}</span>
                    <span class="rfe-badge rfe-b-slate">${esc(t ? (t.code || t.name) : '')}</span>
                    ${d.grade !== 'None' ? `<span class="rfe-badge rfe-b-purple">Grade ${esc(d.grade)}</span>` : ''}
                    <span style="color:#059669;">+${fmtNum(d.points)}</span>
                    ${d.dirty ? '<span class="rfe-badge rfe-b-amber">Unsaved</span>' : '<span class="rfe-badge rfe-b-green">Saved</span>'}
                  </div>
                `;
              }).join('')}
            </div>
          ` : ''}
        </div>

        <!-- STEP 3: PARTICIPATED STUDENTS SHEET (DIRECT 1ST / 2ND / 3RD SELECTION) -->
        <div class="rfe-card">
          <div class="rfe-sheet-bar">
            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;flex:1;">
              <input id="rfePartSearch" class="rfe-inp" type="text" value="${esc(ui.partSearch)}"
                placeholder="🔍 Filter students by Adm No., Code Letter, Name..."
                style="max-width:290px;padding:7px 11px !important;font-size:12.5px !important;" />
              <select id="rfePartTeamSel" class="rfe-sel" style="max-width:170px;padding:7px 10px !important;font-size:12.5px !important;">
                <option value="">🚩 All Teams</option>
                ${st.teams.map(t => `<option value="${esc(t.id)}" ${ui.partTeamFilter === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
              </select>
            </div>
            <label style="display:inline-flex;align-items:center;gap:7px;font-size:12.5px;font-weight:800;cursor:pointer;">
              <input id="rfeShowAllChk" type="checkbox" ${ui.showAllCategoryStudents ? 'checked' : ''} style="width:16px;height:16px;accent-color:#4f46e5;" />
              Show all category students
            </label>
          </div>

          <!-- Optional Quick Add / Jump by Admission No. (Auto-fills Category & Team) -->
          <div class="rfe-quick-adm-bar">
            <span style="font-size:12px;font-weight:900;">⚡ Quick Adm No.:</span>
            <input id="rfeQuickAdmInp" class="rfe-inp" type="text" value="${esc(ui.quickAdmText)}"
              placeholder="Type Adm No. to auto-fill & assign..."
              style="max-width:220px;padding:6px 10px !important;font-size:12.5px !important;" />
            <div id="rfeQuickAdmPreview" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;flex:1;">
              ${renderQuickAdmPreviewHtml(quickStu, item, locked)}
            </div>
          </div>

          <!-- Participants Table -->
          <div class="rfe-table-wrap">
            <table class="rfe-table">
              <thead>
                <tr>
                  <th>Code / Adm No</th>
                  <th>Participated Student</th>
                  <th>Team &amp; Category</th>
                  <th>Select Position (1st / 2nd / 3rd)</th>
                  <th>Grade</th>
                  <th class="num">Points</th>
                  <th class="num">Status / Action</th>
                </tr>
              </thead>
              <tbody>
                ${visibleRows.length === 0
                  ? `<tr>
                       <td colspan="7" style="text-align:center;padding:34px 16px;">
                         <div style="font-size:14px;font-weight:800;margin-bottom:6px;">
                           ${registeredCount === 0
                             ? `No students are pre-registered in "${esc(item.name)}" yet.`
                             : `No participants match your search filter.`
                           }
                         </div>
                         <div style="font-size:12px;opacity:0.75;">
                           ${registeredCount === 0
                             ? `Tick <strong>"Show all category students"</strong> above or type a student's <strong>Admission No.</strong> in the Quick Adm No. box to assign 1st, 2nd &amp; 3rd.`
                             : `Clear the search box above to see all ${registeredCount} participated students.`
                           }
                         </div>
                       </td>
                     </tr>`
                  : visibleRows.map(r => {
                      const d = ui.drafts[r.key] || null;
                      const pos = d ? d.position : '';
                      const rowCls = d ? (d.dirty ? 'rfe-row-dirty' : 'rfe-row-winner') : '';
                      const initials = r.p
                        ? String(r.p.name || '?').trim().slice(0, 2).toUpperCase()
                        : '🚩';

                      return `
                        <tr class="${rowCls}">
                          <td style="white-space:nowrap;">
                            ${r.codeLetter ? `<span class="rfe-badge rfe-b-purple" style="margin-right:4px;">${esc(r.codeLetter)}</span>` : ''}
                            <span style="font-family:ui-monospace,monospace;font-weight:900;">
                              ${r.p ? '#' + esc(getAdmNo(r.p)) : 'TEAM'}
                            </span>
                          </td>
                          <td>
                            <div style="display:flex;align-items:center;gap:9px;">
                              ${r.photo
                                ? `<img src="${esc(r.photo)}" class="rfe-avatar" alt="" />`
                                : `<span class="rfe-avatar-init">${esc(initials)}</span>`
                              }
                              <div>
                                <div style="font-weight:900;font-size:13px;">
                                  ${r.p ? esc(r.p.name) : `TEAM: ${esc(r.team ? r.team.name : '—')}`}
                                </div>
                                <div style="font-size:11px;opacity:0.72;display:flex;flex-wrap:wrap;gap:5px;margin-top:2px;">
                                  ${r.cls ? `<span>🏫 ${esc(r.cls)}</span>` : ''}
                                  ${r.itemTitle ? `<span>🎵 ${esc(r.itemTitle)}</span>` : ''}
                                  ${!r.registered ? `<span class="rfe-badge rfe-b-slate">${esc(r.sourceTag)}</span>` : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <div style="font-weight:800;">${esc(r.team ? r.team.name : '—')}</div>
                            <div style="font-size:11px;opacity:0.72;">${esc(r.cat ? r.cat.name : '—')}</div>
                          </td>
                          <td>
                            <div class="rfe-pos-group">
                              <button type="button" class="rfe-pos-btn ${pos === '1st' ? 'sel-1st' : ''}"
                                data-rfe-pos="1st" data-rfe-key="${esc(r.key)}"
                                data-rfe-pid="${esc(r.p ? r.p.id : '')}" data-rfe-tid="${esc(r.team ? r.team.id : '')}"
                                ${locked ? 'disabled' : ''}>🥇 1st</button>
                              <button type="button" class="rfe-pos-btn ${pos === '2nd' ? 'sel-2nd' : ''}"
                                data-rfe-pos="2nd" data-rfe-key="${esc(r.key)}"
                                data-rfe-pid="${esc(r.p ? r.p.id : '')}" data-rfe-tid="${esc(r.team ? r.team.id : '')}"
                                ${locked ? 'disabled' : ''}>🥈 2nd</button>
                              <button type="button" class="rfe-pos-btn ${pos === '3rd' ? 'sel-3rd' : ''}"
                                data-rfe-pos="3rd" data-rfe-key="${esc(r.key)}"
                                data-rfe-pid="${esc(r.p ? r.p.id : '')}" data-rfe-tid="${esc(r.team ? r.team.id : '')}"
                                ${locked ? 'disabled' : ''}>🥉 3rd</button>
                              ${!isSports ? `
                                <button type="button" class="rfe-pos-btn ${pos === 'Grade Only' ? 'sel-grade' : ''}"
                                  data-rfe-pos="Grade Only" data-rfe-key="${esc(r.key)}"
                                  data-rfe-pid="${esc(r.p ? r.p.id : '')}" data-rfe-tid="${esc(r.team ? r.team.id : '')}"
                                  ${locked ? 'disabled' : ''}>🎖️ Grade</button>
                              ` : ''}
                            </div>
                          </td>
                          <td>
                            ${d ? `
                              <select class="rfe-row-sel" data-rfe-grade="${esc(r.key)}" ${locked ? 'disabled' : ''}>
                                <option value="A" ${d.grade === 'A' ? 'selected' : ''}>Grade A</option>
                                <option value="B" ${d.grade === 'B' ? 'selected' : ''}>Grade B</option>
                                <option value="C" ${d.grade === 'C' ? 'selected' : ''}>Grade C</option>
                                <option value="None" ${d.grade === 'None' ? 'selected' : ''}>No Grade</option>
                              </select>
                            ` : '<span style="opacity:0.4;">—</span>'}
                          </td>
                          <td class="num">
                            ${d ? `
                              <input class="rfe-row-pts" type="number" step="0.5"
                                value="${esc(d.points)}" data-rfe-pts="${esc(r.key)}" ${locked ? 'disabled' : ''} />
                            ` : '<span style="opacity:0.4;">0</span>'}
                          </td>
                          <td class="num" style="white-space:nowrap;">
                            ${d ? `
                              ${d.dirty
                                ? `<button type="button" class="rfe-btn primary mini" data-rfe-save-one="${esc(r.key)}" ${locked ? 'disabled' : ''}>💾 Save</button>`
                                : `<span class="rfe-badge rfe-b-green">✅ Saved</span>`
                              }
                              <button type="button" class="rfe-btn danger mini" data-rfe-del-one="${esc(r.key)}" ${locked ? 'disabled' : ''} title="Remove Result">🗑️</button>
                            ` : '<span style="font-size:11px;opacity:0.45;">Not selected</span>'}
                          </td>
                        </tr>
                      `;
                    }).join('')
                }
              </tbody>
            </table>
          </div>

          ${dirtyKeys.length > 0 ? `
            <div style="display:flex;justify-content:flex-end;margin-top:14px;">
              <button type="button" class="rfe-btn primary" data-rfe-save-all="1" ${locked ? 'disabled' : ''}>
                💾 Save All Selected Results (${dirtyKeys.length})
              </button>
            </div>
          ` : ''}
        </div>
      `}
    `;

    bindEvents(root, item, dirtyKeys, locked);
  }

  function renderQuickAdmPreviewHtml(stu, item, locked) {
    if (!ui.quickAdmText.trim()) {
      return `<span style="font-size:11.5px;opacity:0.7;">Enter any Admission No. to auto-fill Student, Category &amp; Team and assign 1st/2nd/3rd instantly.</span>`;
    }
    if (!stu) {
      return `<span class="rfe-badge rfe-b-red">❌ No student found for "${esc(ui.quickAdmText.trim())}"</span>`;
    }
    const t = st.teamsById[String(stu.team_id)];
    const c = st.catsById[String(stu.category_id)];
    const catMismatch = item && !isOpenCategoryItem(item) && item.category_id && String(stu.category_id) !== String(item.category_id);
    const key = `p:${stu.id}`;
    return `
      <span class="rfe-badge ${catMismatch ? 'rfe-b-amber' : 'rfe-b-green'}">
        👤 ${esc(stu.name)} (#${esc(getAdmNo(stu))}) • 🏷️ ${esc(c ? c.name : '—')} • 🚩 ${esc(t ? t.name : '—')}
      </span>
      ${catMismatch ? '<span class="rfe-badge rfe-b-amber">⚠️ Different Category</span>' : ''}
      <button type="button" class="rfe-pos-btn sel-1st" data-rfe-q-assign="1st" data-rfe-q-key="${esc(key)}" data-rfe-q-pid="${esc(stu.id)}" data-rfe-q-tid="${esc(stu.team_id || '')}" ${locked ? 'disabled' : ''}>🥇 1st</button>
      <button type="button" class="rfe-pos-btn sel-2nd" data-rfe-q-assign="2nd" data-rfe-q-key="${esc(key)}" data-rfe-q-pid="${esc(stu.id)}" data-rfe-q-tid="${esc(stu.team_id || '')}" ${locked ? 'disabled' : ''}>🥈 2nd</button>
      <button type="button" class="rfe-pos-btn sel-3rd" data-rfe-q-assign="3rd" data-rfe-q-key="${esc(key)}" data-rfe-q-pid="${esc(stu.id)}" data-rfe-q-tid="${esc(stu.team_id || '')}" ${locked ? 'disabled' : ''}>🥉 3rd</button>
    `;
  }

  function bindQuickAdmAssignButtons(container, locked) {
    if (!container) return;
    container.querySelectorAll('[data-rfe-q-assign]').forEach(btn => {
      btn.onclick = () => {
        if (locked) return;
        const key = btn.dataset.rfeQKey;
        if (!ui.extraRowKeys.includes(key)) ui.extraRowKeys.push(key);
        ui.quickAdmText = '';
        toggleRowPosition(key, btn.dataset.rfeQAssign, {
          participantId: btn.dataset.rfeQPid,
          teamId: btn.dataset.rfeQTid
        });
      };
    });
  }

  function bindEvents(root, item, dirtyKeys, locked) {
    const progSearch = root.querySelector('#rfeProgSearch');
    const progAc = root.querySelector('#rfeProgAcList');
    const progSel = root.querySelector('#rfeProgSelect');
    const catFilter = root.querySelector('#rfeCatFilter');
    const statusFilter = root.querySelector('#rfeStatusFilter');

    let acMatches = [];
    function renderAc(query) {
      const q = String(query || '').trim().toLowerCase();
      const qComp = normCompact(query);
      if (!q) {
        acMatches = st.items.slice(0, 30).map(it => ({ it, c: st.catsById[String(it.category_id)] }));
      } else {
        acMatches = st.items
          .map(it => {
            const c = st.catsById[String(it.category_id)];
            const codeL = String(it.item_code || '').trim().toLowerCase();
            const codeC = normCompact(it.item_code);
            const nameL = String(it.name || '').trim().toLowerCase();
            const catL = String(c ? c.name : '').trim().toLowerCase();
            let score = 0;
            if (codeL === q || (qComp && codeC === qComp)) score = 100;
            else if (codeL.startsWith(q)) score = 85;
            else if (nameL.startsWith(q)) score = 75;
            else if (nameL.includes(q)) score = 60;
            else if (catL.includes(q)) score = 40;
            else if (qComp && normCompact(it.name).includes(qComp)) score = 50;
            return { it, c, score };
          })
          .filter(x => x.score > 0)
          .sort((a, b) => b.score - a.score || String(a.it.name).localeCompare(String(b.it.name)))
          .slice(0, 30);
      }

      if (!acMatches.length) {
        progAc.innerHTML = `<div style="padding:10px;text-align:center;font-size:12px;opacity:0.7;">No matching programs found.</div>`;
        progAc.style.display = 'block';
        return;
      }

      progAc.innerHTML = acMatches.map((x, idx) => {
        const regC = (st.regsByItemId[String(x.it.id)] || []).length;
        const resC = (st.resultsByItemId[String(x.it.id)] || []).length;
        return `
          <div class="rfe-ac-item ${idx === ui.acIndex ? 'active' : ''}" data-ac-id="${esc(x.it.id)}">
            <div>
              ${x.it.item_code ? `<span class="rfe-badge rfe-b-blue" style="margin-right:5px;">${esc(x.it.item_code)}</span>` : ''}
              <strong>${esc(x.it.name)}</strong>
              <span style="font-size:11px;opacity:0.7;margin-left:5px;">${esc(x.c ? x.c.name : '')} • ${esc(getItemType(x.it))}</span>
            </div>
            <div style="display:flex;gap:4px;">
              <span class="rfe-badge rfe-b-slate">👥 ${regC}</span>
              ${resC > 0 ? `<span class="rfe-badge rfe-b-green">🏆 ${resC}</span>` : ''}
            </div>
          </div>
        `;
      }).join('');
      progAc.style.display = 'block';

      progAc.querySelectorAll('[data-ac-id]').forEach(el => {
        el.onmousedown = e => {
          e.preventDefault();
          selectProgram(el.dataset.acId);
        };
      });
    }

    if (progSearch && progAc) {
      progSearch.onfocus = () => { progSearch.select(); ui.acIndex = -1; renderAc(''); };
      progSearch.oninput = e => { ui.acIndex = 0; renderAc(e.target.value); };
      progSearch.onkeydown = e => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (progAc.style.display === 'none') renderAc(progSearch.value);
          if (acMatches.length) { ui.acIndex = (ui.acIndex + 1) % acMatches.length; renderAc(progSearch.value); }
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (acMatches.length) { ui.acIndex = (ui.acIndex - 1 + acMatches.length) % acMatches.length; renderAc(progSearch.value); }
        } else if (e.key === 'Enter' && progAc.style.display !== 'none' && acMatches.length > 0) {
          e.preventDefault();
          const pick = acMatches[Math.max(0, ui.acIndex)];
          if (pick && pick.it) selectProgram(pick.it.id);
        } else if (e.key === 'Escape') {
          progAc.style.display = 'none';
        }
      };
      progSearch.onblur = () => setTimeout(() => { progAc.style.display = 'none'; }, 160);
    }

    if (progSel) progSel.onchange = e => selectProgram(e.target.value);
    if (catFilter) catFilter.onchange = e => { ui.catFilter = e.target.value; renderStudio(); };
    if (statusFilter) statusFilter.onchange = e => { ui.statusFilter = e.target.value; renderStudio(); };

    root.querySelector('#rfeSyncAllBtn')?.addEventListener('click', () => loadAllData(false));
    root.querySelector('#rfeGoEnteredTabBtn')?.addEventListener('click', () => {
      const erBtn = document.getElementById('erAdminNavBtn');
      if (erBtn) erBtn.click();
      else notify('Open "8. Entered Results" from the left sidebar to publish results.');
    });

    const partSearch = root.querySelector('#rfePartSearch');
    if (partSearch) {
      partSearch.oninput = e => {
        ui.partSearch = e.target.value;
        renderStudio();
        const fresh = root.querySelector('#rfePartSearch');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }
    root.querySelector('#rfePartTeamSel')?.addEventListener('change', e => {
      ui.partTeamFilter = e.target.value;
      renderStudio();
    });
    root.querySelector('#rfeShowAllChk')?.addEventListener('change', e => {
      ui.showAllCategoryStudents = e.target.checked;
      renderStudio();
    });

    const qAdmInp = root.querySelector('#rfeQuickAdmInp');
    const qAdmPrev = root.querySelector('#rfeQuickAdmPreview');
    if (qAdmInp && qAdmPrev) {
      bindQuickAdmAssignButtons(qAdmPrev, locked);
      qAdmInp.oninput = e => {
        ui.quickAdmText = e.target.value;
        const stu = ui.quickAdmText.trim() ? lookupStudentByAdm(ui.quickAdmText) : null;
        qAdmPrev.innerHTML = renderQuickAdmPreviewHtml(stu, item, locked);
        bindQuickAdmAssignButtons(qAdmPrev, locked);
      };
    }

    root.querySelectorAll('[data-rfe-pos]').forEach(btn => {
      btn.onclick = () => toggleRowPosition(btn.dataset.rfeKey, btn.dataset.rfePos, {
        participantId: btn.dataset.rfePid,
        teamId: btn.dataset.rfeTid
      });
    });

    root.querySelectorAll('[data-rfe-grade]').forEach(sel => {
      sel.onchange = () => updateRowGrade(sel.dataset.rfeGrade, sel.value);
    });
    root.querySelectorAll('[data-rfe-pts]').forEach(inp => {
      inp.oninput = () => updateRowPointsLive(inp.dataset.rfePts, inp.value);
    });

    root.querySelectorAll('[data-rfe-save-one]').forEach(btn => {
      btn.onclick = () => saveDraftKeys([btn.dataset.rfeSaveOne]);
    });
    root.querySelectorAll('[data-rfe-del-one]').forEach(btn => {
      btn.onclick = () => deleteSavedRow(btn.dataset.rfeDelOne);
    });
    root.querySelectorAll('[data-rfe-save-all]').forEach(btn => {
      btn.onclick = () => saveDraftKeys(dirtyKeys);
    });
  }

  // =========================================================
  // 8. BOOTSTRAP
  // =========================================================
  function refreshStudioVisibility() {
    injectStyles();
    const root = ensureMountRoot();
    hideLegacyResultsUI();
    if (root && !root.innerHTML.trim()) renderStudio();
  }

  function boot() {
    injectStyles();
    ensureMountRoot();
    hideLegacyResultsUI();
    renderStudio();
    loadAllData(true);

    setTimeout(refreshStudioVisibility, 500);
    setTimeout(refreshStudioVisibility, 1300);

    // Re-ensure visibility immediately whenever "7. Results" tab is clicked
    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (!btn || btn.id === 'erAdminNavBtn' || btn.closest('#rfeStudioRoot')) return;
      if (/7\.\s*Results|^Results$/i.test((btn.textContent || '').trim())) {
        setTimeout(() => {
          refreshStudioVisibility();
          if (!st.loaded) loadAllData(true);
        }, 40);
        setTimeout(refreshStudioVisibility, 220);
      }
    }, true);

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      clearTimeout(obsTimer);
      obsTimer = setTimeout(() => {
        const sec = document.getElementById('section-results');
        if (!sec) return;
        const root = document.getElementById('rfeStudioRoot');
        hideLegacyResultsUI();
        if (!root || !root.innerHTML.trim()) {
          renderStudio();
        }
      }, 140);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) {
          setTimeout(() => {
            refreshStudioVisibility();
            loadAllData(true);
          }, 450);
        }
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();