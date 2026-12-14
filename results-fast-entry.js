// results-fast-entry.js - Smart Fast Result Entry Studio inside "7. Results"
// Features:
// 1) Program selection via Type-to-Search (Program Code or Name) OR Dropdown (+ optional Category filter)
// 2) Instant Admission No. / Chest No. / Code Letter lookup -> Auto-fills Student Name, Category, Team & Class
// 3) Two-way sync with Winner Dropdown & "Show all category students" checkbox
// 4) Auto-calculated Points, Duplicate Warning, Edit / Delete Table & Seamless Auto-Status Sync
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
    gradeFormat: 'A', // auto-detected from existing results ('A' or 'Grade A')
    loading: false,
    loaded: false
  };

  const ui = {
    catFilter: '',
    selectedItemId: '',
    showAllCategoryStudents: false,
    selectedParticipantId: '',
    selectedTeamId: '',
    admText: '',
    position: '1st',
    grade: 'A',
    points: '',
    editingResultId: '',
    acIndex: -1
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

  function formatGradeLabel(raw) {
    const g = normalizeGradeValue(raw);
    return g === 'None' ? 'No Grade' : `Grade ${g}`;
  }

  // =========================================================
  // 1. POINT RULES ENGINE (READS CUSTOM RULES FROM fest_settings IF PRESENT)
  // =========================================================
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
            if (obj && obj[k] !== undefined && obj[k] !== '' && !isNaN(Number(obj[k]))) {
              return Number(obj[k]);
            }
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

  function calculateDefaultPoints(item, position, grade) {
    const rules = getPointRules();
    const posTable = isGroupItem(item) ? rules.grp : rules.ind;
    const posPts = posTable[position] || 0;
    const gKey = normalizeGradeValue(grade);
    const gradePts = rules.grade[gKey] || 0;
    return posPts + gradePts;
  }

  // =========================================================
  // 2. NETWORK HELPER & AUTO-SYNC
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
      clearTimeout(window.__rfeSyncTimer);
      window.__rfeSyncTimer = setTimeout(() => loadAllData(true), 450);
    }

    return res;
  };

  // =========================================================
  // 3. STYLES
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('rfeModuleStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'rfeModuleStyles';
      style.textContent = `
        /* Cleanly hide only legacy redundant entry cards inside #section-results */
        [data-rfe-legacy-hidden="1"] {
          display: none !important;
        }

        #rfeStudioRoot {
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
          margin-bottom: 18px;
        }

        .rfe-card {
          background: rgba(255, 255, 255, 0.98);
          border: 1.5px solid #dbeafe;
          border-radius: 22px;
          padding: 20px 22px;
          margin-bottom: 18px;
          box-shadow: 0 12px 32px -16px rgba(79, 70, 229, 0.16);
        }
        body[data-fest-wing="Sports"] .rfe-card {
          border-color: #a7f3d0;
          box-shadow: 0 12px 32px -16px rgba(5, 150, 105, 0.16);
        }
        body.fest-dark .rfe-card {
          background: rgba(15, 23, 42, 0.94);
          border-color: #334155;
          color: #f8fafc;
        }

        .rfe-card-head {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          margin-bottom: 16px;
        }
        .rfe-title {
          margin: 0;
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 17.5px;
          font-weight: 900;
          display: flex;
          align-items: center;
          gap: 7px;
        }
        .rfe-sub {
          margin: 3px 0 0;
          font-size: 12px;
          opacity: 0.72;
          font-weight: 600;
        }

        .rfe-step-box {
          padding: 14px 16px;
          border-radius: 16px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          margin-bottom: 14px;
        }
        body.fest-dark .rfe-step-box {
          background: rgba(30, 41, 59, 0.52);
          border-color: #334155;
        }

        .rfe-label {
          display: block;
          font-size: 11.5px;
          font-weight: 800;
          margin-bottom: 5px;
          color: #1e293b;
        }
        body.fest-dark .rfe-label { color: #e2e8f0; }

        .rfe-grid-prog {
          display: grid;
          grid-template-columns: 1.25fr 1.65fr 0.85fr;
          gap: 10px;
          align-items: end;
        }
        .rfe-grid-winner {
          display: grid;
          grid-template-columns: 1.05fr 1.55fr;
          gap: 10px;
          align-items: end;
        }
        .rfe-grid-autofill {
          display: grid;
          grid-template-columns: 1.4fr 1fr 1fr 0.75fr;
          gap: 10px;
          margin-top: 11px;
        }
        .rfe-grid-award {
          display: grid;
          grid-template-columns: 1fr 1fr 0.8fr auto;
          gap: 10px;
          align-items: end;
        }
        @media (max-width: 860px) {
          .rfe-grid-prog,
          .rfe-grid-winner,
          .rfe-grid-autofill,
          .rfe-grid-award {
            grid-template-columns: 1fr 1fr;
          }
        }
        @media (max-width: 540px) {
          .rfe-grid-prog,
          .rfe-grid-winner,
          .rfe-grid-autofill,
          .rfe-grid-award {
            grid-template-columns: 1fr;
          }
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
          transition: border-color 0.14s ease, box-shadow 0.14s ease;
        }
        .rfe-inp:focus, .rfe-sel:focus {
          border-color: #4f46e5 !important;
          box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.14) !important;
        }
        body[data-fest-wing="Sports"] .rfe-inp:focus,
        body[data-fest-wing="Sports"] .rfe-sel:focus {
          border-color: #059669 !important;
          box-shadow: 0 0 0 3px rgba(5, 150, 105, 0.14) !important;
        }
        body.fest-dark .rfe-inp, body.fest-dark .rfe-sel {
          background: #0f172a !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
        }

        /* Auto-filled Read-Only Info Fields (Student Name, Category, Team, Class) */
        .rfe-auto-field {
          min-height: 41px;
          padding: 8px 12px;
          border-radius: 12px;
          border: 1.5px solid #e2e8f0;
          background: #ffffff;
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 13px;
          font-weight: 800;
          color: #0f172a;
          box-sizing: border-box;
        }
        .rfe-auto-field.filled {
          border-color: #86efac;
          background: #f0fdf4;
          color: #14532d;
        }
        .rfe-auto-field.warn {
          border-color: #fcd34d;
          background: #fffbeb;
          color: #92400e;
        }
        .rfe-auto-field.empty {
          color: #94a3b8;
          font-weight: 600;
          font-style: italic;
        }
        body.fest-dark .rfe-auto-field {
          background: #0f172a;
          border-color: #334155;
          color: #f8fafc;
        }
        body.fest-dark .rfe-auto-field.filled {
          background: rgba(22, 163, 74, 0.20);
          border-color: #4ade80;
          color: #bbf7d0;
        }
        body.fest-dark .rfe-auto-field.warn {
          background: rgba(245, 158, 11, 0.20);
          border-color: #fbbf24;
          color: #fde68a;
        }

        /* Program Search Autocomplete Dropdown */
        .rfe-ac-wrap { position: relative; }
        .rfe-ac-list {
          position: absolute;
          top: calc(100% + 5px);
          left: 0;
          right: 0;
          z-index: 950;
          max-height: 270px;
          overflow-y: auto;
          background: #ffffff;
          border: 1.5px solid #c7d2fe;
          border-radius: 14px;
          box-shadow: 0 18px 40px -12px rgba(15, 23, 42, 0.28);
          padding: 5px;
        }
        body.fest-dark .rfe-ac-list {
          background: #0f172a;
          border-color: #475569;
        }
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
        .rfe-ac-item:hover, .rfe-ac-item.active {
          background: #eef2ff;
        }
        body.fest-dark .rfe-ac-item:hover,
        body.fest-dark .rfe-ac-item.active {
          background: rgba(79, 70, 229, 0.25);
        }

        /* Quick Student Registered Program Chips (when Adm No is typed before picking a program) */
        .rfe-quick-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-top: 9px;
          align-items: center;
        }
        html body button.rfe-chip[type="button"] {
          border: 1px solid #c7d2fe !important;
          background: #eef2ff !important;
          color: #3730a3 !important;
          -webkit-text-fill-color: #3730a3 !important;
          padding: 4px 10px;
          border-radius: 999px;
          font-size: 11px;
          font-weight: 800;
          cursor: pointer;
        }
        html body button.rfe-chip[type="button"]:hover {
          background: #4f46e5 !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }

        /* Badges & Buttons */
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

        html body button.rfe-btn[type="button"],
        html body button.rfe-btn[type="submit"] {
          border: 1px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          padding: 9px 16px;
          border-radius: 12px;
          font-size: 13px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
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
          box-shadow: 0 8px 20px -6px rgba(79, 70, 229, 0.5);
          min-height: 41px;
        }
        html body[data-fest-wing="Sports"] button.rfe-btn.primary[type="button"],
        html body[data-fest-wing="Sports"] button.rfe-btn.primary[type="submit"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #0d9488) !important;
          box-shadow: 0 8px 20px -6px rgba(5, 150, 105, 0.5);
        }
        html body button.rfe-btn.danger[type="button"] {
          border: 1px solid #fecdd3 !important;
          background-color: #fff1f2 !important;
          color: #be123c !important;
          -webkit-text-fill-color: #be123c !important;
        }
        html body button.rfe-btn.mini[type="button"] {
          padding: 5px 10px;
          font-size: 11.5px;
          border-radius: 9px;
          min-height: auto;
        }
        html body button.rfe-btn:disabled { opacity: 0.5; cursor: not-allowed; }

        /* Results Table */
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
          padding: 11px 12px !important;
          text-align: left;
          font-size: 11px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          border-bottom: 1.5px solid #e2e8f0 !important;
          white-space: nowrap;
        }
        .rfe-table th.num, .rfe-table td.num { text-align: center; }
        .rfe-table td {
          padding: 10px 12px !important;
          border-bottom: 1px solid #f1f5f9 !important;
          vertical-align: middle;
        }
        body.fest-dark .rfe-table th { background: #1e293b !important; border-color: #334155 !important; }
        body.fest-dark .rfe-table td { border-color: rgba(51, 65, 85, 0.5) !important; }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 4. HIDE ONLY OLD DUPLICATE ENTRY CARD & TABLE INSIDE #section-results
  //    (PRESERVES POSTER / PRINT / JUDGING TOOLS IF ANY)
  // =========================================================
  function hideLegacyEntryFormInResultsTab() {
    const sec = document.getElementById('section-results');
    if (!sec) return;

    // 1. Hide old "Enter New Result" box (only if it doesn't contain our root or Poster/Print toolbars)
    Array.from(sec.querySelectorAll('div, form, section')).forEach(el => {
      if (el.id === 'rfeStudioRoot' || el.closest('#rfeStudioRoot') || el.contains(document.getElementById('rfeStudioRoot'))) return;
      const txt = (el.textContent || '').trim();
      if (/Enter\s+New\s+Result/i.test(txt) && txt.length < 1800 && !/WhatsApp\s+Poster|Certificate|Print\s+All/i.test(txt)) {
        // Hide the tightest card holding "Enter New Result" and "Save Result"
        if (/Save\s+Result/i.test(txt) && (!el.parentElement || !/Enter\s+New\s+Result/i.test(el.parentElement.textContent || '') || el.parentElement.textContent.length > 2200)) {
          el.setAttribute('data-rfe-legacy-hidden', '1');
        }
      }
    });

    // 2. Hide old "Entered Results for ..." heading + its immediate table container
    Array.from(sec.querySelectorAll('h1, h2, h3, h4, div')).forEach(el => {
      if (el.id === 'rfeStudioRoot' || el.closest('#rfeStudioRoot') || el.children.length > 2) return;
      const txt = (el.textContent || '').trim();
      if (/Entered\s+Results\s+for\s+["“]/i.test(txt) && txt.length < 140) {
        el.setAttribute('data-rfe-legacy-hidden', '1');
        const next = el.nextElementSibling;
        if (next && !next.closest('#rfeStudioRoot') && (next.tagName === 'TABLE' || next.querySelector('table'))) {
          next.setAttribute('data-rfe-legacy-hidden', '1');
        }
      }
    });

    // 3. Hide raw native admin.html result form if visible
    Array.from(sec.children).forEach(ch => {
      if (ch.id === 'rfeStudioRoot') return;
      if (ch.tagName === 'FORM' && /result/i.test((ch.id || '') + ' ' + (ch.textContent || ''))) {
        ch.setAttribute('data-rfe-legacy-hidden', '1');
      }
    });
  }

  // Keep any external program selector inside #section-results (e.g. for Poster/Print tools) synced
  function syncExternalProgramSelector(itemId) {
    const sec = document.getElementById('section-results');
    if (!sec || !itemId) return;
    Array.from(sec.querySelectorAll('select')).forEach(sel => {
      if (sel.closest('#rfeStudioRoot')) return;
      const opt = Array.from(sel.options).find(o => String(o.value) === String(itemId));
      if (opt && String(sel.value) !== String(itemId)) {
        sel.value = String(itemId);
        try { sel.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
      }
    });
  }

  // =========================================================
  // 5. DATA LOADER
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

      // Auto-detect whether existing DB rows store "Grade A" or "A"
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

      // Default to first program if none selected yet
      if (ui.selectedItemId && !st.itemsById[ui.selectedItemId]) {
        ui.selectedItemId = '';
      }

      st.loaded = true;
      renderStudio();
      hideLegacyEntryFormInResultsTab();
    } catch (_) {
    } finally {
      st.loading = false;
    }
  }

  // =========================================================
  // 6. SMART STUDENT LOOKUP BY ADMISSION NO / CHEST NO / CODE LETTER
  // =========================================================
  function lookupStudentByInput(rawInput) {
    const clean = String(rawInput || '').trim().replace(/^#/, '');
    if (!clean) return null;
    const lower = clean.toLowerCase();
    const compact = normCompact(clean);
    const numOnly = clean.replace(/^0+/, '') || '0';
    const isNumericQuery = /^\d+$/.test(clean);

    // 1. Exact Admission No or Chest No match
    let stu = st.participants.find(p => {
      const a = String(p.admission_no || '').trim().toLowerCase();
      const c = String(p.chest_no || '').trim().toLowerCase();
      return (a && a === lower) || (c && c === lower);
    });
    if (stu) return { student: stu, via: 'Adm No' };

    // 2. Leading-zero agnostic numeric match (e.g. "01" matches "1")
    if (isNumericQuery) {
      stu = st.participants.find(p => {
        const a = String(p.admission_no || '').trim().replace(/^0+/, '') || '0';
        const c = String(p.chest_no || '').trim().replace(/^0+/, '') || '0';
        return (String(p.admission_no || '').trim() && /^\d+$/.test(String(p.admission_no).trim()) && a === numOnly) ||
               (String(p.chest_no || '').trim() && /^\d+$/.test(String(p.chest_no).trim()) && c === numOnly);
      });
      if (stu) return { student: stu, via: 'Adm No' };
    }

    // 3. Compact alphanumeric Admission No match (e.g. "ADM-12" vs "ADM12")
    if (compact.length >= 2) {
      stu = st.participants.find(p =>
        (normCompact(p.admission_no) === compact) || (normCompact(p.chest_no) === compact)
      );
      if (stu) return { student: stu, via: 'Adm No' };
    }

    // 4. Code Letter match inside the currently selected program's registrations
    if (ui.selectedItemId) {
      const regs = st.regsByItemId[ui.selectedItemId] || [];
      const regHit = regs.find(r => {
        const cl = String(r.code_letter || r.code || '').trim().toLowerCase();
        return cl && cl === lower;
      });
      if (regHit && regHit.participant_id && st.partsById[String(regHit.participant_id)]) {
        return { student: st.partsById[String(regHit.participant_id)], via: `Code Letter "${regHit.code_letter || regHit.code}"`, reg: regHit };
      }
    }

    return null;
  }

  function getCandidateOptionsForSelectedItem() {
    const item = ui.selectedItemId ? st.itemsById[ui.selectedItemId] : null;
    if (!item) return { mode: 'none', options: [], regsByPartId: {} };

    const regs = st.regsByItemId[String(item.id)] || [];
    const regsByPartId = {};
    regs.forEach(r => {
      if (r.participant_id) regsByPartId[String(r.participant_id)] = r;
    });

    if (isGroupItem(item)) {
      const options = [];
      const seenPart = new Set();

      // Registered group participants first
      regs.forEach(r => {
        const p = r.participant_id ? st.partsById[String(r.participant_id)] : null;
        const t = st.teamsById[String(r.team_id || (p && p.team_id))];
        if (p && !seenPart.has(String(p.id))) {
          seenPart.add(String(p.id));
          const cl = r.code_letter ? `[${r.code_letter}] ` : '';
          options.push({
            value: `p:${p.id}`,
            label: `${cl}#${getAdmNo(p)} — ${p.name} (${t ? t.name : 'No Team'})`,
            participantId: String(p.id),
            teamId: t ? String(t.id) : ''
          });
        }
      });

      // All Teams directly (for team-only group awards)
      st.teams.forEach(t => {
        options.push({
          value: `t:${t.id}`,
          label: `🚩 TEAM: ${t.name}${t.code ? ' (' + t.code + ')' : ''}`,
          participantId: '',
          teamId: String(t.id)
        });
      });

      // Also include all category students if checkbox is ticked
      if (ui.showAllCategoryStudents) {
        const pool = isOpenCategoryItem(item)
          ? st.participants
          : st.participants.filter(p => String(p.category_id) === String(item.category_id));
        pool.slice().sort(compareAdm).forEach(p => {
          if (seenPart.has(String(p.id))) return;
          seenPart.add(String(p.id));
          const t = st.teamsById[String(p.team_id)];
          options.push({
            value: `p:${p.id}`,
            label: `#${getAdmNo(p)} — ${p.name} (${t ? t.name : 'No Team'})`,
            participantId: String(p.id),
            teamId: t ? String(t.id) : ''
          });
        });
      }

      return { mode: 'group', options, regsByPartId };
    }

    // Individual / General / Kulliyya
    const seen = new Set();
    const list = [];

    // Registered candidates first
    regs.forEach(r => {
      const p = r.participant_id ? st.partsById[String(r.participant_id)] : null;
      if (p && !seen.has(String(p.id))) {
        seen.add(String(p.id));
        list.push({ p, reg: r });
      }
    });

    // If checkbox checked OR no one registered yet, show category students (or all for General/Kulliyya)
    if (ui.showAllCategoryStudents || list.length === 0) {
      const pool = isOpenCategoryItem(item)
        ? st.participants
        : st.participants.filter(p => String(p.category_id) === String(item.category_id));
      pool.slice().sort(compareAdm).forEach(p => {
        if (!seen.has(String(p.id))) {
          seen.add(String(p.id));
          list.push({ p, reg: null });
        }
      });
    }

    // If a student outside this list was matched via Admission No, include them so dropdown stays synced
    if (ui.selectedParticipantId && !seen.has(ui.selectedParticipantId) && st.partsById[ui.selectedParticipantId]) {
      seen.add(ui.selectedParticipantId);
      list.unshift({ p: st.partsById[ui.selectedParticipantId], reg: regsByPartId[ui.selectedParticipantId] || null });
    }

    const options = list.map(({ p, reg }) => {
      const t = st.teamsById[String(p.team_id)];
      const cl = reg && reg.code_letter ? `[${reg.code_letter}] ` : '';
      return {
        value: `p:${p.id}`,
        label: `${cl}#${getAdmNo(p)} — ${p.name} (${t ? t.name : 'No Team'})`,
        participantId: String(p.id),
        teamId: t ? String(t.id) : ''
      };
    });

    return { mode: 'individual', options, regsByPartId };
  }

  // =========================================================
  // 7. LIVE AUTO-FILL DISPLAY UPDATER (WITHOUT LOSING INPUT FOCUS)
  // =========================================================
  function updateAutoFillDisplayOnly() {
    const root = document.getElementById('rfeStudioRoot');
    if (!root) return;

    const item = ui.selectedItemId ? st.itemsById[ui.selectedItemId] : null;
    const stu = ui.selectedParticipantId ? st.partsById[ui.selectedParticipantId] : null;
    const team = stu
      ? st.teamsById[String(stu.team_id)]
      : (ui.selectedTeamId ? st.teamsById[ui.selectedTeamId] : null);
    const cat = stu ? st.catsById[String(stu.category_id)] : null;
    const cls = stu ? getStudentClass(stu) : '';
    const photo = stu ? getStudentPhoto(stu) : '';

    const nameBox = root.querySelector('#rfeAutoName');
    const catBox = root.querySelector('#rfeAutoCat');
    const teamBox = root.querySelector('#rfeAutoTeam');
    const clsBox = root.querySelector('#rfeAutoClass');
    const statusBar = root.querySelector('#rfeMatchStatus');
    const quickChips = root.querySelector('#rfeQuickStuProgs');

    if (stu) {
      const itemCatMismatch = Boolean(
        item && !isOpenCategoryItem(item) && item.category_id &&
        String(stu.category_id) !== String(item.category_id)
      );
      const clsTone = itemCatMismatch ? 'warn' : 'filled';
      const regsForItem = item ? (st.regsByItemId[String(item.id)] || []) : [];
      const regMatch = regsForItem.find(r => String(r.participant_id) === String(stu.id));

      if (nameBox) {
        nameBox.className = `rfe-auto-field ${clsTone}`;
        nameBox.innerHTML =
          (photo ? `<img src="${esc(photo)}" style="width:26px;height:26px;border-radius:7px;object-fit:cover;flex-shrink:0;" />` : '<span>👤</span>') +
          `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(stu.name)} <span style="opacity:0.65;font-size:11.5px;">(#${esc(getAdmNo(stu))})</span></span>`;
      }
      if (catBox) {
        catBox.className = `rfe-auto-field ${clsTone}`;
        catBox.innerHTML = `<span>🏷️</span><span>${esc(cat ? cat.name : 'No Category')}</span>`;
      }
      if (teamBox) {
        teamBox.className = `rfe-auto-field ${clsTone}`;
        teamBox.innerHTML = `<span>🚩</span><span>${esc(team ? team.name : 'No Team')}</span>`;
      }
      if (clsBox) {
        clsBox.className = `rfe-auto-field ${clsTone}`;
        clsBox.innerHTML = `<span>🏫</span><span>${esc(cls || '—')}</span>`;
      }

      if (statusBar) {
        if (!item) {
          statusBar.innerHTML = `<span class="rfe-badge rfe-b-blue">✅ Student found! Now select a Program above or click one of their registered programs below.</span>`;
        } else if (itemCatMismatch) {
          const itemCat = st.catsById[String(item.category_id)];
          statusBar.innerHTML = `<span class="rfe-badge rfe-b-amber">⚠️ Category Mismatch: Student is in <strong>${esc(cat ? cat.name : '—')}</strong>, but Program is in <strong>${esc(itemCat ? itemCat.name : '—')}</strong></span>`;
        } else if (regMatch) {
          const cl = regMatch.code_letter ? ` • Code Letter: ${esc(regMatch.code_letter)}` : '';
          statusBar.innerHTML = `<span class="rfe-badge rfe-b-green">✅ Registered for "${esc(item.name)}"${cl}</span>`;
        } else {
          statusBar.innerHTML = `<span class="rfe-badge rfe-b-blue">ℹ️ Category matches (${esc(cat ? cat.name : '—')}) — not pre-registered for this program</span>`;
        }
      }

      // Show student's registered programs as quick-select chips if no program is selected yet
      if (quickChips) {
        const stuRegs = st.registrations.filter(r => String(r.participant_id) === String(stu.id) && st.itemsById[String(r.item_id)]);
        if (!item && stuRegs.length > 0) {
          quickChips.style.display = 'flex';
          quickChips.innerHTML =
            `<span style="font-size:11px;font-weight:800;opacity:0.7;">Registered Programs:</span>` +
            stuRegs.map(r => {
              const it = st.itemsById[String(r.item_id)];
              return `<button type="button" class="rfe-chip" data-rfe-pick-item="${esc(it.id)}">${it.item_code ? '[' + esc(it.item_code) + '] ' : ''}${esc(it.name)}</button>`;
            }).join('');
          quickChips.querySelectorAll('[data-rfe-pick-item]').forEach(b => {
            b.onclick = () => selectProgram(b.dataset.rfePickItem, { keepStudent: true });
          });
        } else {
          quickChips.style.display = 'none';
          quickChips.innerHTML = '';
        }
      }
    } else if (team) {
      if (nameBox) { nameBox.className = 'rfe-auto-field filled'; nameBox.innerHTML = `<span>🚩</span><span>TEAM: ${esc(team.name)}</span>`; }
      if (catBox) {
        const itemCat = item ? st.catsById[String(item.category_id)] : null;
        catBox.className = 'rfe-auto-field filled';
        catBox.innerHTML = `<span>🏷️</span><span>${esc(itemCat ? itemCat.name : 'Group / Team')}</span>`;
      }
      if (teamBox) { teamBox.className = 'rfe-auto-field filled'; teamBox.innerHTML = `<span>🚩</span><span>${esc(team.name)}</span>`; }
      if (clsBox) { clsBox.className = 'rfe-auto-field empty'; clsBox.textContent = 'Group Entry'; }
      if (statusBar) statusBar.innerHTML = `<span class="rfe-badge rfe-b-purple">🚩 Team Entry Selected: ${esc(team.name)}</span>`;
      if (quickChips) { quickChips.style.display = 'none'; quickChips.innerHTML = ''; }
    } else {
      if (nameBox) { nameBox.className = 'rfe-auto-field empty'; nameBox.textContent = 'Auto-fills from Adm No...'; }
      if (catBox) { catBox.className = 'rfe-auto-field empty'; catBox.textContent = 'Auto-fills Category...'; }
      if (teamBox) { teamBox.className = 'rfe-auto-field empty'; teamBox.textContent = 'Auto-fills Team...'; }
      if (clsBox) { clsBox.className = 'rfe-auto-field empty'; clsBox.textContent = '—'; }
      if (statusBar) {
        statusBar.innerHTML = ui.admText.trim()
          ? `<span class="rfe-badge rfe-b-red">❌ No student found with Admission No. "${esc(ui.admText.trim())}"</span>`
          : '';
      }
      if (quickChips) { quickChips.style.display = 'none'; quickChips.innerHTML = ''; }
    }
  }

  function syncWinnerDropdownSelection() {
    const sel = document.getElementById('rfeWinnerSelect');
    if (!sel) return;
    if (ui.selectedParticipantId) {
      const targetVal = `p:${ui.selectedParticipantId}`;
      let opt = Array.from(sel.options).find(o => o.value === targetVal);
      if (!opt) {
        const p = st.partsById[ui.selectedParticipantId];
        if (p) {
          const t = st.teamsById[String(p.team_id)];
          opt = document.createElement('option');
          opt.value = targetVal;
          opt.textContent = `#${getAdmNo(p)} — ${p.name} (${t ? t.name : 'No Team'})`;
          sel.appendChild(opt);
        }
      }
      sel.value = targetVal;
    } else if (ui.selectedTeamId) {
      sel.value = `t:${ui.selectedTeamId}`;
    } else {
      sel.value = '';
    }
  }

  // =========================================================
  // 8. PROGRAM SELECTION & SAVE / UPDATE / DELETE RESULT
  // =========================================================
  function selectProgram(itemId, opts = {}) {
    ui.selectedItemId = String(itemId || '');
    ui.editingResultId = '';
    ui.acIndex = -1;

    if (!opts.keepStudent) {
      ui.selectedParticipantId = '';
      ui.selectedTeamId = '';
      ui.admText = '';
    }

    const item = ui.selectedItemId ? st.itemsById[ui.selectedItemId] : null;
    if (item) {
      // Auto-pick next logical position (1st -> 2nd -> 3rd) based on existing results
      const existing = st.resultsByItemId[String(item.id)] || [];
      const taken = new Set(existing.map(r => String(r.position || '').toLowerCase()));
      if (!taken.has('1st')) ui.position = '1st';
      else if (!taken.has('2nd')) ui.position = '2nd';
      else if (!taken.has('3rd')) ui.position = '3rd';
      else ui.position = '1st';

      ui.grade = isSports ? 'None' : 'A';
      ui.points = String(calculateDefaultPoints(item, ui.position, ui.grade));
      syncExternalProgramSelector(item.id);
    }

    renderStudio();

    if (opts.focusAdm) {
      setTimeout(() => {
        const adm = document.getElementById('rfeAdmInput');
        if (adm) adm.focus();
      }, 40);
    }
  }

  async function saveResultRecord(e) {
    if (e) e.preventDefault();
    const item = ui.selectedItemId ? st.itemsById[ui.selectedItemId] : null;
    if (!item) {
      notify('Please select a Program first (type Program Code/Name or choose from Dropdown).', true);
      document.getElementById('rfeProgSearch')?.focus();
      return;
    }
    if (isItemLocked(item)) {
      notify(`🔒 "${item.name}" is LOCKED. Unlock it in "8. Entered Results" first.`, true);
      return;
    }

    const stu = ui.selectedParticipantId ? st.partsById[ui.selectedParticipantId] : null;
    const teamId = stu ? stu.team_id : ui.selectedTeamId;

    if (!stu && !teamId) {
      notify('Please enter a valid Admission No. or select a Winner from the dropdown.', true);
      document.getElementById('rfeAdmInput')?.focus();
      return;
    }

    // Warn if exact same student is already entered for this program (unless editing that same row)
    const existing = st.resultsByItemId[String(item.id)] || [];
    if (stu) {
      const dup = existing.find(r =>
        String(r.participant_id) === String(stu.id) &&
        String(r.id) !== String(ui.editingResultId)
      );
      if (dup) {
        if (!confirm(`⚠️ "${stu.name}" (#${getAdmNo(stu)}) already has a result (${dup.position}) in "${item.name}".\n\nSave another entry for the same student?`)) {
          return;
        }
      }
    }

    const ptsInput = document.getElementById('rfePointsInput');
    const ptsVal = Number(ptsInput ? ptsInput.value : ui.points);
    if (isNaN(ptsVal)) {
      notify('Please enter valid Points.', true);
      return;
    }

    const saveBtn = document.getElementById('rfeSaveBtn');
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = ui.editingResultId ? 'Updating...' : 'Saving...';
    }

    const payload = {
      item_id: item.id,
      participant_id: stu ? stu.id : null,
      team_id: teamId || null,
      position: ui.position === 'Grade Only' ? 'None' : ui.position,
      grade: formatGradeForDb(ui.grade),
      points: ptsVal,
      wing: activeWing
    };

    try {
      let attempts = 0;
      while (attempts < 5) {
        attempts++;
        const query = ui.editingResultId
          ? db.from('results').update(payload).eq('id', ui.editingResultId)
          : db.from('results').insert(payload);
        const { error } = await query;
        if (!error) break;

        const msg = String(error.message || '');
        const colMatch = msg.match(/Could not find the '([^']+)' column/i) ||
                         msg.match(/column "([^"]+)" of relation "results" does not exist/i);
        if (colMatch && colMatch[1] && colMatch[1] !== 'item_id' && colMatch[1] !== 'points') {
          delete payload[colMatch[1]];
        } else {
          throw error;
        }
      }

      // Auto-mark item result_status as "entered" if currently not_entered / entering
      const curSt = String(item.result_status || '').trim().toLowerCase();
      if (!curSt || curSt === 'not_entered' || curSt === 'entering' || curSt === 'draft') {
        try {
          await db.from('items').update({ result_status: 'entered' }).eq('id', item.id);
          item.result_status = 'entered';
        } catch (_) {}
      }

      const wasEdit = Boolean(ui.editingResultId);
      notify(wasEdit ? '✅ Result updated!' : `✅ Result saved for "${item.name}"!`);

      // Prepare cleanly for next entry
      ui.editingResultId = '';
      ui.selectedParticipantId = '';
      ui.selectedTeamId = '';
      ui.admText = '';

      if (!wasEdit) {
        if (ui.position === '1st') ui.position = '2nd';
        else if (ui.position === '2nd') ui.position = '3rd';
        ui.points = String(calculateDefaultPoints(item, ui.position, ui.grade));
      }

      await loadAllData(true);
      setTimeout(() => {
        const adm = document.getElementById('rfeAdmInput');
        if (adm) adm.focus();
      }, 60);
    } catch (err) {
      notify('Save failed: ' + err.message, true);
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = ui.editingResultId ? '💾 Update Result' : '💾 Save Result';
      }
    }
  }

  function startEditResult(resId) {
    const item = ui.selectedItemId ? st.itemsById[ui.selectedItemId] : null;
    if (!item) return;
    if (isItemLocked(item)) {
      notify(`🔒 "${item.name}" is LOCKED. Unlock it in "8. Entered Results" first.`, true);
      return;
    }
    const row = (st.resultsByItemId[String(item.id)] || []).find(r => String(r.id) === String(resId));
    if (!row) return;

    ui.editingResultId = String(row.id);
    ui.selectedParticipantId = row.participant_id ? String(row.participant_id) : '';
    ui.selectedTeamId = row.team_id ? String(row.team_id) : '';
    const stu = ui.selectedParticipantId ? st.partsById[ui.selectedParticipantId] : null;
    ui.admText = stu ? getAdmNo(stu) : '';
    const pos = String(row.position || '').trim();
    ui.position = ['1st', '2nd', '3rd'].includes(pos) ? pos : 'Grade Only';
    ui.grade = normalizeGradeValue(row.grade);
    ui.points = String(row.points ?? 0);

    renderStudio();
    document.getElementById('rfeStudioRoot')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function deleteResultRow(resId) {
    const item = ui.selectedItemId ? st.itemsById[ui.selectedItemId] : null;
    if (item && isItemLocked(item)) {
      notify(`🔒 "${item.name}" is LOCKED. Unlock it in "8. Entered Results" first.`, true);
      return;
    }
    if (!confirm('Delete this entered result?')) return;
    try {
      const { error } = await db.from('results').delete().eq('id', resId);
      if (error) throw error;
      if (ui.editingResultId === String(resId)) {
        ui.editingResultId = '';
        ui.selectedParticipantId = '';
        ui.selectedTeamId = '';
        ui.admText = '';
      }
      notify('✅ Result deleted.');
      await loadAllData(true);
    } catch (err) {
      notify('Delete failed: ' + err.message, true);
    }
  }

  // =========================================================
  // 9. MAIN RENDERER
  // =========================================================
  function ensureMountRoot() {
    const sec = document.getElementById('section-results');
    if (!sec) return null;
    let root = document.getElementById('rfeStudioRoot');
    if (!root) {
      root = document.createElement('div');
      root.id = 'rfeStudioRoot';
      sec.insertBefore(root, sec.firstChild);
    }
    return root;
  }

  function renderStudio() {
    const root = ensureMountRoot();
    if (!root) return;

    const item = ui.selectedItemId ? st.itemsById[ui.selectedItemId] : null;
    const itemCat = item ? st.catsById[String(item.category_id)] : null;
    const locked = isItemLocked(item);
    const progResults = item ? (st.resultsByItemId[String(item.id)] || []) : [];
    const { options: winnerOptions } = getCandidateOptionsForSelectedItem();

    const dropdownItems = ui.catFilter
      ? st.items.filter(it => String(it.category_id) === ui.catFilter)
      : st.items;

    const progInputText = item
      ? `${item.item_code ? item.item_code + ' — ' : ''}${item.name}`
      : '';

    const statusBadgeText = item
      ? (String(item.result_status || '').toLowerCase() === 'published' ? '🚀 Published'
        : (String(item.result_status || '').toLowerCase() === 'checked' ? '✅ CP'
        : (progResults.length > 0 ? '📥 Entered' : '📋 Not Entered')))
      : '';

    root.innerHTML = `
      <div class="rfe-card">
        <div class="rfe-card-head">
          <div>
            <h3 class="rfe-title">
              ${ui.editingResultId ? '✏️ Edit Result' : `➕ Enter New ${wingIcon} ${activeWing} Result`}
              ${locked ? '<span class="rfe-badge rfe-b-red">🔒 Locked</span>' : ''}
            </h3>
            <p class="rfe-sub">
              Type Program Code / Name or pick from Dropdown • Enter Student Admission No. to auto-fill Category &amp; Team • Publish from <strong>8. Entered Results</strong>
            </p>
          </div>
          <label style="display:inline-flex;align-items:center;gap:7px;font-size:12.5px;font-weight:800;cursor:pointer;">
            <input id="rfeShowAllChk" type="checkbox" ${ui.showAllCategoryStudents ? 'checked' : ''} style="width:16px;height:16px;accent-color:#4f46e5;" />
            Show all category students
          </label>
        </div>

        <form id="rfeEntryForm" autocomplete="off">
          <!-- STEP 1: PROGRAM CODE / NAME (TYPE-TO-SEARCH OR DROPDOWN) -->
          <div class="rfe-step-box">
            <div class="rfe-grid-prog">
              <div class="rfe-ac-wrap">
                <label class="rfe-label">1. Type Program Code or Name</label>
                <input id="rfeProgSearch" class="rfe-inp" type="text"
                  value="${esc(progInputText)}"
                  placeholder="🔍 Type code (e.g. AS09) or program name..." />
                <div id="rfeProgAcList" class="rfe-ac-list" style="display:none;"></div>
              </div>

              <div>
                <label class="rfe-label">Or Select Program from Dropdown (${dropdownItems.length})</label>
                <select id="rfeProgSelect" class="rfe-sel">
                  <option value="">-- Select Program (${dropdownItems.length}) --</option>
                  ${dropdownItems.map(it => {
                    const c = st.catsById[String(it.category_id)];
                    const rCnt = (st.resultsByItemId[String(it.id)] || []).length;
                    const codeTag = it.item_code ? `[${it.item_code}] ` : '';
                    const catTag = c ? ` — ${c.name}` : '';
                    const cntTag = rCnt > 0 ? ` (${rCnt})` : '';
                    return `<option value="${esc(it.id)}" ${String(it.id) === ui.selectedItemId ? 'selected' : ''}>${esc(codeTag + it.name + catTag + cntTag)}</option>`;
                  }).join('')}
                </select>
              </div>

              <div>
                <label class="rfe-label">Filter Category</label>
                <select id="rfeCatFilter" class="rfe-sel">
                  <option value="">All Categories</option>
                  ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.catFilter === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
                </select>
              </div>
            </div>

            ${item ? `
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;align-items:center;">
                ${item.item_code ? `<span class="rfe-badge rfe-b-blue">Code: ${esc(item.item_code)}</span>` : ''}
                <span class="rfe-badge rfe-b-slate">🏷️ ${esc(itemCat ? itemCat.name : 'No Category')}</span>
                <span class="rfe-badge rfe-b-purple">${esc(getItemType(item))}</span>
                ${!isSports ? `<span class="rfe-badge ${item.stage_type === 'Non-Stage' ? 'rfe-b-amber' : 'rfe-b-blue'}">${item.stage_type === 'Non-Stage' ? '✍️ Non-Stage' : '🎭 Stage'}</span>` : ''}
                <span class="rfe-badge rfe-b-green">${statusBadgeText}</span>
              </div>
            ` : ''}
          </div>

          <!-- STEP 2: ADMISSION NO. AUTO-FILL + WINNER DROPDOWN -->
          <div class="rfe-step-box">
            <div class="rfe-grid-winner">
              <div>
                <label class="rfe-label">2. Admission No. (Auto-fills Name, Category &amp; Team)</label>
                <input id="rfeAdmInput" class="rfe-inp" type="text"
                  value="${esc(ui.admText)}"
                  placeholder="⌨️ Type Admission No. (e.g. 1, 105) or Code Letter..." />
              </div>

              <div>
                <label class="rfe-label">Or Select Winner (Code Letter / Candidate)</label>
                <select id="rfeWinnerSelect" class="rfe-sel" ${!item ? 'disabled' : ''}>
                  <option value="">${item ? `-- Select Winner (${winnerOptions.length}) --` : '-- Select a Program first --'}</option>
                  ${winnerOptions.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}
                </select>
              </div>
            </div>

            <!-- Auto-Filled Read-Only Student Info -->
            <div class="rfe-grid-autofill">
              <div>
                <label class="rfe-label">Student Name (Auto)</label>
                <div id="rfeAutoName" class="rfe-auto-field empty">Auto-fills from Adm No...</div>
              </div>
              <div>
                <label class="rfe-label">Category (Auto)</label>
                <div id="rfeAutoCat" class="rfe-auto-field empty">Auto-fills Category...</div>
              </div>
              <div>
                <label class="rfe-label">Team (Auto)</label>
                <div id="rfeAutoTeam" class="rfe-auto-field empty">Auto-fills Team...</div>
              </div>
              <div>
                <label class="rfe-label">Class (Auto)</label>
                <div id="rfeAutoClass" class="rfe-auto-field empty">—</div>
              </div>
            </div>

            <div id="rfeMatchStatus" style="margin-top:9px;"></div>
            <div id="rfeQuickStuProgs" class="rfe-quick-chips" style="display:none;"></div>
          </div>

          <!-- STEP 3: POSITION, GRADE, POINTS & SAVE -->
          <div class="rfe-grid-award">
            <div>
              <label class="rfe-label">Position</label>
              <select id="rfePosSelect" class="rfe-sel">
                <option value="1st" ${ui.position === '1st' ? 'selected' : ''}>🥇 1st</option>
                <option value="2nd" ${ui.position === '2nd' ? 'selected' : ''}>🥈 2nd</option>
                <option value="3rd" ${ui.position === '3rd' ? 'selected' : ''}>🥉 3rd</option>
                <option value="Grade Only" ${ui.position === 'Grade Only' ? 'selected' : ''}>🎖️ Grade Only (No Rank)</option>
              </select>
            </div>

            <div>
              <label class="rfe-label">Grade</label>
              <select id="rfeGradeSelect" class="rfe-sel">
                <option value="A" ${ui.grade === 'A' ? 'selected' : ''}>Grade A</option>
                <option value="B" ${ui.grade === 'B' ? 'selected' : ''}>Grade B</option>
                <option value="C" ${ui.grade === 'C' ? 'selected' : ''}>Grade C</option>
                <option value="None" ${ui.grade === 'None' ? 'selected' : ''}>No Grade</option>
              </select>
            </div>

            <div>
              <label class="rfe-label">Points</label>
              <input id="rfePointsInput" class="rfe-inp" type="number" step="0.5" value="${esc(ui.points !== '' ? ui.points : (item ? calculateDefaultPoints(item, ui.position, ui.grade) : 0))}" />
            </div>

            <div style="display:flex;gap:7px;align-items:center;">
              <button type="submit" id="rfeSaveBtn" class="rfe-btn primary" ${(!item || locked) ? 'disabled' : ''}>
                ${ui.editingResultId ? '💾 Update Result' : '💾 Save Result'}
              </button>
              ${ui.editingResultId ? `<button type="button" id="rfeCancelEditBtn" class="rfe-btn">Cancel</button>` : ''}
            </div>
          </div>
        </form>
      </div>

      <!-- ENTERED RESULTS TABLE FOR SELECTED PROGRAM -->
      <div style="margin-bottom:8px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">
        <h3 style="margin:0;font-family:'Outfit','Plus Jakarta Sans',sans-serif;font-size:17px;font-weight:900;">
          🏆 ${item ? `Entered Results for "${esc(item.name)}" (${progResults.length})` : `Select a Program above to View / Enter Results`}
        </h3>
        <button type="button" id="rfeSyncBtn" class="rfe-btn mini">🔄 Sync</button>
      </div>

      <div class="rfe-table-wrap">
        <table class="rfe-table">
          <thead>
            <tr>
              <th>Pos / Grade</th>
              <th>Adm No</th>
              <th>Winner</th>
              <th>Category</th>
              <th>Class</th>
              <th>Team</th>
              <th class="num">Points</th>
              <th class="num">Edit / Delete</th>
            </tr>
          </thead>
          <tbody>
            ${!item
              ? `<tr><td colspan="8" style="text-align:center;padding:28px;opacity:0.7;">
                   Type a Program Code / Name or select a Program from the dropdown above to begin entering results.
                 </td></tr>`
              : progResults.length === 0
                ? `<tr><td colspan="8" style="text-align:center;padding:28px;opacity:0.7;">
                     No results entered yet for <strong>${esc(item.name)}</strong>. Enter an Admission No. above to save the first winner!
                   </td></tr>`
                : progResults.map(r => {
                    const p = r.participant_id ? st.partsById[String(r.participant_id)] : null;
                    const t = st.teamsById[String(r.team_id || (p && p.team_id))] || null;
                    const c = p ? st.catsById[String(p.category_id)] : itemCat;
                    const cls = p ? getStudentClass(p) : '—';
                    const posText = r.position && r.position !== 'None' ? r.position : 'Grade Only';
                    const gLabel = formatGradeLabel(r.grade);
                    return `
                      <tr>
                        <td>
                          <span class="rfe-badge rfe-b-blue">${esc(posText)}</span>
                          ${gLabel !== 'No Grade' ? `<span class="rfe-badge rfe-b-purple" style="margin-left:4px;">${esc(gLabel)}</span>` : ''}
                        </td>
                        <td style="font-family:ui-monospace,monospace;font-weight:800;">${p ? '#' + esc(getAdmNo(p)) : '—'}</td>
                        <td style="font-weight:800;">${p ? esc(p.name) : esc(t ? 'TEAM: ' + t.name : '—')}</td>
                        <td><span class="rfe-badge rfe-b-slate">${esc(c ? c.name : '—')}</span></td>
                        <td>${esc(cls || '—')}</td>
                        <td style="font-weight:800;">${esc(t ? t.name : '—')}</td>
                        <td class="num" style="font-weight:900;color:#059669;font-size:14px;">${fmtNum(r.points)}</td>
                        <td class="num" style="white-space:nowrap;">
                          <button type="button" class="rfe-btn mini" data-rfe-edit="${esc(r.id)}" ${locked ? 'disabled' : ''}>✏️ Edit</button>
                          <button type="button" class="rfe-btn danger mini" data-rfe-del="${esc(r.id)}" ${locked ? 'disabled' : ''}>🗑️ Delete</button>
                        </td>
                      </tr>
                    `;
                  }).join('')
            }
          </tbody>
        </table>
      </div>
    `;

    // Sync dropdown & auto-fill display immediately
    syncWinnerDropdownSelection();
    updateAutoFillDisplayOnly();

    // Bind Events
    bindStudioEvents(root, item);
  }

  function bindStudioEvents(root, item) {
    const progSearch = root.querySelector('#rfeProgSearch');
    const progAc = root.querySelector('#rfeProgAcList');
    const progSel = root.querySelector('#rfeProgSelect');
    const catFilter = root.querySelector('#rfeCatFilter');
    const showAllChk = root.querySelector('#rfeShowAllChk');
    const admInp = root.querySelector('#rfeAdmInput');
    const winSel = root.querySelector('#rfeWinnerSelect');
    const posSel = root.querySelector('#rfePosSelect');
    const gradeSel = root.querySelector('#rfeGradeSelect');
    const ptsInp = root.querySelector('#rfePointsInput');
    const form = root.querySelector('#rfeEntryForm');

    // 1. Program Type-to-Search Autocomplete (searches by Code, Name & Category)
    let acMatches = [];

    function renderProgAutocomplete(query) {
      const q = String(query || '').trim().toLowerCase();
      const qComp = normCompact(query);
      if (!q) {
        acMatches = st.items.slice(0, 25);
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
        progAc.innerHTML = `<div style="padding:10px;font-size:12px;opacity:0.7;text-align:center;">No matching programs found.</div>`;
        progAc.style.display = 'block';
        return;
      }

      progAc.innerHTML = acMatches.map((entry, idx) => {
        const it = entry.it || entry;
        const c = entry.c || st.catsById[String(it.category_id)];
        const rCnt = (st.resultsByItemId[String(it.id)] || []).length;
        return `
          <div class="rfe-ac-item ${idx === ui.acIndex ? 'active' : ''}" data-ac-id="${esc(it.id)}">
            <div>
              ${it.item_code ? `<span class="rfe-badge rfe-b-blue" style="margin-right:5px;">${esc(it.item_code)}</span>` : ''}
              <strong>${esc(it.name)}</strong>
              <span style="font-size:11px;opacity:0.7;margin-left:5px;">${esc(c ? c.name : '')} • ${esc(getItemType(it))}</span>
            </div>
            ${rCnt > 0 ? `<span class="rfe-badge rfe-b-green">${rCnt} entered</span>` : ''}
          </div>
        `;
      }).join('');
      progAc.style.display = 'block';

      progAc.querySelectorAll('[data-ac-id]').forEach(el => {
        el.onmousedown = e => {
          e.preventDefault();
          selectProgram(el.dataset.acId, { focusAdm: true });
        };
      });
    }

    if (progSearch && progAc) {
      progSearch.onfocus = () => {
        progSearch.select();
        ui.acIndex = -1;
        renderProgAutocomplete('');
      };
      progSearch.oninput = e => {
        ui.acIndex = 0;
        renderProgAutocomplete(e.target.value);
      };
      progSearch.onkeydown = e => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (progAc.style.display === 'none') renderProgAutocomplete(progSearch.value);
          if (acMatches.length) {
            ui.acIndex = (ui.acIndex + 1) % acMatches.length;
            renderProgAutocomplete(progSearch.value);
          }
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (acMatches.length) {
            ui.acIndex = (ui.acIndex - 1 + acMatches.length) % acMatches.length;
            renderProgAutocomplete(progSearch.value);
          }
        } else if (e.key === 'Enter') {
          if (progAc.style.display !== 'none' && acMatches.length > 0) {
            e.preventDefault();
            const picked = acMatches[Math.max(0, ui.acIndex)];
            const pickedItem = picked.it || picked;
            if (pickedItem && pickedItem.id) {
              selectProgram(pickedItem.id, { focusAdm: true });
            }
          }
        } else if (e.key === 'Escape') {
          progAc.style.display = 'none';
        }
      };
      progSearch.onblur = () => {
        setTimeout(() => { progAc.style.display = 'none'; }, 160);
      };
    }

    // 2. Program Dropdown & Category Filter
    if (progSel) {
      progSel.onchange = e => selectProgram(e.target.value, { focusAdm: true });
    }
    if (catFilter) {
      catFilter.onchange = e => {
        ui.catFilter = e.target.value;
        renderStudio();
      };
    }
    if (showAllChk) {
      showAllChk.onchange = e => {
        ui.showAllCategoryStudents = e.target.checked;
        renderStudio();
      };
    }

    // 3. Admission No. Live Auto-Fill (Name, Category, Team & Class)
    if (admInp) {
      admInp.oninput = e => {
        ui.admText = e.target.value;
        const hit = lookupStudentByInput(ui.admText);
        if (hit && hit.student) {
          ui.selectedParticipantId = String(hit.student.id);
          ui.selectedTeamId = hit.student.team_id ? String(hit.student.team_id) : '';
        } else {
          ui.selectedParticipantId = '';
          ui.selectedTeamId = '';
        }
        syncWinnerDropdownSelection();
        updateAutoFillDisplayOnly();
      };
    }

    // 4. Winner Dropdown -> Two-Way Sync back to Adm No, Category & Team
    if (winSel) {
      winSel.onchange = e => {
        const val = String(e.target.value || '');
        if (val.startsWith('p:')) {
          const pid = val.slice(2);
          const stu = st.partsById[pid];
          ui.selectedParticipantId = pid;
          ui.selectedTeamId = stu && stu.team_id ? String(stu.team_id) : '';
          ui.admText = stu ? getAdmNo(stu) : '';
          if (admInp) admInp.value = ui.admText;
        } else if (val.startsWith('t:')) {
          ui.selectedParticipantId = '';
          ui.selectedTeamId = val.slice(2);
          ui.admText = '';
          if (admInp) admInp.value = '';
        } else {
          ui.selectedParticipantId = '';
          ui.selectedTeamId = '';
          ui.admText = '';
          if (admInp) admInp.value = '';
        }
        updateAutoFillDisplayOnly();
      };
    }

    // 5. Position / Grade -> Auto-Recalculate Points
    if (posSel) {
      posSel.onchange = e => {
        ui.position = e.target.value;
        if (item) {
          ui.points = String(calculateDefaultPoints(item, ui.position, ui.grade));
          if (ptsInp) ptsInp.value = ui.points;
        }
      };
    }
    if (gradeSel) {
      gradeSel.onchange = e => {
        ui.grade = e.target.value;
        if (item) {
          ui.points = String(calculateDefaultPoints(item, ui.position, ui.grade));
          if (ptsInp) ptsInp.value = ui.points;
        }
      };
    }
    if (ptsInp) {
      ptsInp.oninput = e => { ui.points = e.target.value; };
    }

    if (form) form.onsubmit = saveResultRecord;

    root.querySelector('#rfeCancelEditBtn')?.addEventListener('click', () => {
      ui.editingResultId = '';
      ui.selectedParticipantId = '';
      ui.selectedTeamId = '';
      ui.admText = '';
      renderStudio();
    });

    root.querySelector('#rfeSyncBtn')?.addEventListener('click', () => loadAllData(false));

    root.querySelectorAll('[data-rfe-edit]').forEach(btn => {
      btn.onclick = () => startEditResult(btn.dataset.rfeEdit);
    });
    root.querySelectorAll('[data-rfe-del]').forEach(btn => {
      btn.onclick = () => deleteResultRow(btn.dataset.rfeDel);
    });
  }

  // =========================================================
  // 10. BOOTSTRAP
  // =========================================================
  function boot() {
    injectStyles();
    ensureMountRoot();
    loadAllData(true);

    setTimeout(() => {
      injectStyles();
      hideLegacyEntryFormInResultsTab();
    }, 600);
    setTimeout(() => {
      injectStyles();
      hideLegacyEntryFormInResultsTab();
    }, 1500);

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      clearTimeout(obsTimer);
      obsTimer = setTimeout(() => {
        hideLegacyEntryFormInResultsTab();
        if (document.getElementById('section-results') && !document.getElementById('rfeStudioRoot')) {
          renderStudio();
        }
      }, 150);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) {
          setTimeout(() => {
            injectStyles();
            loadAllData(true);
            hideLegacyEntryFormInResultsTab();
          }, 450);
        }
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();