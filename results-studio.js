// results-studio.js - Modern Result Entry, Full Edit Support, Live Team-Points Sync to 4. Items,
// and Multi-Filter Print / PDF / Excel Center inside 7. Results
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const wingIcon = isSports ? '⚽' : '🎨';

  const DEFAULT_RULES = {
    individual: { pos: { '1st': 5, '2nd': 3, '3rd': 1 }, grade: { A: 5, B: 3, C: 1 } },
    group: { pos: { '1st': 10, '2nd': 6, '3rd': 2 }, grade: { A: 5, B: 3, C: 1 } }
  };

  const st = {
    fest: null,
    rules: DEFAULT_RULES,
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
    regsByItem: {},
    resultsByItem: {},
    loading: false
  };

  const ui = {
    mode: 'entry', // 'entry' | 'print'
    showLegacy: false,
    // Entry Sub-tab State
    itemSearch: '',
    itemCatFilter: '',
    itemStatusFilter: '',
    selectedItemId: '',
    showAllCatStudents: false,
    // Print & Multi-Filter Sub-tab State
    fltSearch: '',
    fltStatus: '',
    fltCat: '',
    fltTeam: '',
    fltClass: '',
    fltStageType: '',
    fltItemType: '',
    fltItemId: '',
    fltPos: '',
    fltGrade: '',
    fltTimeBasis: 'entered', // 'entered' | 'published'
    fltTimePreset: 'all',    // 'all' | 'today' | '1h' | '3h' | 'custom'
    fltDateFrom: '',
    fltDateTo: '',
    fltTimeFrom: '',
    fltTimeTo: '',
    printLayout: 'program'   // 'program' | 'table' | 'team' | 'slips'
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

  function getStudentCode(p) {
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
  }

  function getStudentClass(p) {
    return String((p && (p.class_name || p.class || p.student_class || p.division)) || '').trim();
  }

  function getRegCodeLetter(r) {
    return String((r && (r.code_letter || r.code || r.code_no)) || '').trim();
  }

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || 'Individual'
    ).trim() || 'Individual';
  }

  function isGroupLikeItem(item) {
    if (!item) return false;
    if (item.is_group === true) return true;
    return /group|team|general|kulliy|kuliy|ഗ്രൂപ്പ്|ടീം|ജനറൽ|ജനറല്|കുല്ലിയ/i.test(getItemType(item));
  }

  function getEffectiveItemStatus(item) {
    if (!item) return 'not_entered';
    const raw = String(item.result_status || 'not_entered').toLowerCase();
    if (raw === 'published' || raw === 'checked' || raw === 'entering') return raw;
    const list = st.resultsByItem[String(item.id)] || [];
    return list.length > 0 ? 'entering' : 'not_entered';
  }

  function getStatusMeta(statusKey) {
    if (statusKey === 'published') return { label: '🚀 Published (P)', cls: 'rs-b-p' };
    if (statusKey === 'checked') return { label: '✅ Checked (CP)', cls: 'rs-b-cp' };
    if (statusKey === 'entering') return { label: '✍️ Draft (Entered)', cls: 'rs-b-draft' };
    return { label: '📋 Not Entered', cls: 'rs-b-slate' };
  }

  function parsePointRulesFromFest(festRow) {
    const out = JSON.parse(JSON.stringify(DEFAULT_RULES));
    const raw = festRow && (festRow.point_rules || festRow.custom_point_rules);
    if (!raw || typeof raw !== 'object') return out;

    const pick = (obj, keys, fallback) => {
      for (const k of keys) {
        if (obj && obj[k] !== undefined && obj[k] !== null && obj[k] !== '') {
          const n = Number(obj[k]);
          if (Number.isFinite(n)) return n;
        }
      }
      return fallback;
    };

    const ind = raw.individual || raw.ind || raw;
    const grp = raw.group || raw.grp || raw;

    out.individual.pos['1st'] = pick(ind, ['1st', 'first', 'pos1', 'ind_1st', 'p1'], out.individual.pos['1st']);
    out.individual.pos['2nd'] = pick(ind, ['2nd', 'second', 'pos2', 'ind_2nd', 'p2'], out.individual.pos['2nd']);
    out.individual.pos['3rd'] = pick(ind, ['3rd', 'third', 'pos3', 'ind_3rd', 'p3'], out.individual.pos['3rd']);
    out.individual.grade.A = pick(ind, ['A', 'gradeA', 'grade_a', 'ind_a'], out.individual.grade.A);
    out.individual.grade.B = pick(ind, ['B', 'gradeB', 'grade_b', 'ind_b'], out.individual.grade.B);
    out.individual.grade.C = pick(ind, ['C', 'gradeC', 'grade_c', 'ind_c'], out.individual.grade.C);

    out.group.pos['1st'] = pick(grp, ['1st', 'first', 'pos1', 'grp_1st', 'g1'], out.group.pos['1st']);
    out.group.pos['2nd'] = pick(grp, ['2nd', 'second', 'pos2', 'grp_2nd', 'g2'], out.group.pos['2nd']);
    out.group.pos['3rd'] = pick(grp, ['3rd', 'third', 'pos3', 'grp_3rd', 'g3'], out.group.pos['3rd']);
    out.group.grade.A = pick(grp, ['A', 'gradeA', 'grade_a', 'grp_a'], out.group.grade.A);
    out.group.grade.B = pick(grp, ['B', 'gradeB', 'grade_b', 'grp_b'], out.group.grade.B);
    out.group.grade.C = pick(grp, ['C', 'gradeC', 'grade_c', 'grp_c'], out.group.grade.C);

    return out;
  }

  function calculateAutoPoints(item, position, grade) {
    const grp = isGroupLikeItem(item);
    const bucket = grp ? st.rules.group : st.rules.individual;
    const posKey = String(position || '').startsWith('1') ? '1st'
      : (String(position || '').startsWith('2') ? '2nd'
      : (String(position || '').startsWith('3') ? '3rd' : ''));
    const gKey = String(grade || '').trim().toUpperCase();

    const posPts = posKey ? (Number(bucket.pos[posKey]) || 0) : 0;
    const gradePts = ['A', 'B', 'C'].includes(gKey) ? (Number(bucket.grade[gKey]) || 0) : 0;
    return posPts + gradePts;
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
  // 1. FETCH INTERCEPTOR (Attach Class on Participant Create & Auto-Sync)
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

    // Attach optional Class input when adding a participant in 5. Participants
    if (method === 'POST' && rawUrl.includes('/rest/v1/participants') && init && typeof init.body === 'string') {
      try {
        const clsVal = (document.getElementById('rsNewPartClass')?.value || '').trim();
        if (clsVal) {
          const body = JSON.parse(init.body);
          if (Array.isArray(body)) body.forEach(r => { if (r && !r.class_name) r.class_name = clsVal; });
          else if (body && typeof body === 'object' && !body.class_name) body.class_name = clsVal;
          init = Object.assign({}, init, { body: JSON.stringify(body) });
        }
      } catch (_) {}
    }

    const res = await prevFetch(input, init);

    if (res.ok && ['POST', 'PATCH', 'DELETE'].includes(method) &&
        /\/rest\/v1\/(results|items|registrations|participants|teams|categories|fest_settings)/.test(rawUrl)) {
      if (method === 'POST' && rawUrl.includes('/rest/v1/participants')) {
        const ci = document.getElementById('rsNewPartClass');
        if (ci) ci.value = '';
      }
      clearTimeout(window.__rsReloadTimer);
      window.__rsReloadTimer = setTimeout(() => loadResultsStudioData(true), 450);
    }

    return res;
  };

  // =========================================================
  // 2. STYLES
  // =========================================================
  function injectStyles() {
    if (document.getElementById('resultsStudioStyles')) return;
    const style = document.createElement('style');
    style.id = 'resultsStudioStyles';
    style.textContent = `
      #rsStudioRoot {
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      .rs-card {
        padding: 20px;
        border-radius: 20px;
        border: 1px solid #e2e8f0;
        background: rgba(255, 255, 255, 0.97);
        box-shadow: 0 12px 30px -14px rgba(15, 23, 42, 0.08);
        margin-bottom: 16px;
      }
      body.fest-dark .rs-card {
        background: rgba(15, 23, 42, 0.94);
        border-color: #334155;
        color: #f8fafc;
      }
      .rs-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 14px;
      }
      .rs-title {
        margin: 0;
        font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
        font-size: 19px;
        font-weight: 900;
      }
      .rs-sub { margin: 2px 0 0; font-size: 12px; opacity: 0.74; font-weight: 500; }

      .rs-inp, .rs-sel {
        border: 1.5px solid #cbd5e1 !important;
        border-radius: 10px !important;
        padding: 8px 11px !important;
        font-size: 12.5px !important;
        background: #ffffff !important;
        color: #0f172a !important;
        outline: none;
        box-sizing: border-box;
      }
      .rs-inp:focus, .rs-sel:focus {
        border-color: #4f46e5 !important;
        box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.12) !important;
      }
      body.fest-dark .rs-inp, body.fest-dark .rs-sel {
        background: #0f172a !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
      }

      html body button.rs-btn[type="button"],
      html body button.rs-btn[type="submit"] {
        border: 1px solid #cbd5e1 !important;
        background-color: #ffffff !important;
        color: #0f172a !important;
        -webkit-text-fill-color: #0f172a !important;
        padding: 8px 13px;
        border-radius: 10px;
        font-size: 12px;
        font-weight: 800;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        white-space: nowrap;
        transition: all 0.15s ease;
      }
      body.fest-dark button.rs-btn[type="button"],
      body.fest-dark button.rs-btn[type="submit"] {
        background-color: #1e293b !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
        -webkit-text-fill-color: #f8fafc !important;
      }
      html body button.rs-btn.primary[type="button"],
      html body button.rs-btn.primary[type="submit"] {
        border: none !important;
        background-color: #4f46e5 !important;
        background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
        box-shadow: 0 6px 14px -4px rgba(79, 70, 229, 0.35);
      }
      html body[data-fest-wing="Sports"] button.rs-btn.primary[type="button"],
      html body[data-fest-wing="Sports"] button.rs-btn.primary[type="submit"] {
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        box-shadow: 0 6px 14px -4px rgba(5, 150, 105, 0.35);
      }
      html body button.rs-btn.pdf[type="button"] {
        border: none !important;
        background-color: #e11d48 !important;
        background-image: linear-gradient(135deg, #e11d48, #be123c) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body button.rs-btn.excel[type="button"] {
        border: none !important;
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #047857) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body button.rs-btn.edit[type="button"] {
        border: 1px solid #c7d2fe !important;
        background-color: #eef2ff !important;
        color: #3730a3 !important;
        -webkit-text-fill-color: #3730a3 !important;
        padding: 5px 10px;
        font-size: 11.5px;
      }
      html body button.rs-btn.del[type="button"] {
        border: 1px solid #fecdd3 !important;
        background-color: #fff1f2 !important;
        color: #be123c !important;
        -webkit-text-fill-color: #be123c !important;
        padding: 5px 10px;
        font-size: 11.5px;
      }
      html body button.rs-btn:disabled { opacity: 0.48; cursor: not-allowed; }

      /* Split Workspace */
      .rs-split {
        display: grid;
        grid-template-columns: 315px minmax(0, 1fr);
        gap: 16px;
        align-items: start;
      }
      @media (max-width: 900px) {
        .rs-split { grid-template-columns: 1fr; }
      }

      .rs-picker {
        border: 1px solid #e2e8f0;
        border-radius: 16px;
        background: #f8fafc;
        overflow: hidden;
        position: sticky;
        top: 64px;
      }
      body.fest-dark .rs-picker {
        background: rgba(30, 41, 59, 0.55);
        border-color: #334155;
      }
      .rs-picker-list {
        max-height: 62vh;
        overflow-y: auto;
        padding: 7px;
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      .rs-pick-item {
        width: 100%;
        padding: 9px 11px;
        border-radius: 11px;
        border: 1.5px solid #e2e8f0;
        background: #ffffff;
        cursor: pointer;
        text-align: left;
        transition: all 0.14s ease;
      }
      .rs-pick-item:hover { border-color: #6366f1; }
      .rs-pick-item.active {
        border-color: #4f46e5;
        background: #eef2ff;
        box-shadow: 0 4px 12px -4px rgba(79, 70, 229, 0.25);
      }
      body[data-fest-wing="Sports"] .rs-pick-item.active {
        border-color: #059669;
        background: #ecfdf5;
      }
      body.fest-dark .rs-pick-item { background: #0f172a; border-color: #334155; color: #f8fafc; }
      body.fest-dark .rs-pick-item.active { background: rgba(79, 70, 229, 0.25); border-color: #818cf8; }

      .rs-team-pts-bar {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(125px, 1fr));
        gap: 8px;
        margin: 12px 0;
      }
      .rs-tp-chip {
        padding: 9px 11px;
        border-radius: 12px;
        border: 1px solid #e2e8f0;
        background: #f8fafc;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
      }
      .rs-tp-chip.has-pts {
        border-color: #a7f3d0;
        background: #ecfdf5;
      }
      body.fest-dark .rs-tp-chip { background: rgba(30, 41, 59, 0.6); border-color: #334155; }
      body.fest-dark .rs-tp-chip.has-pts { background: rgba(6, 78, 59, 0.35); border-color: rgba(16, 185, 129, 0.5); }

      .rs-entry-form {
        padding: 15px;
        border-radius: 15px;
        border: 1.5px solid #c7d2fe;
        background: rgba(238, 242, 255, 0.35);
        margin-bottom: 16px;
      }
      body[data-fest-wing="Sports"] .rs-entry-form {
        border-color: #a7f3d0;
        background: rgba(236, 253, 245, 0.4);
      }
      body.fest-dark .rs-entry-form {
        background: rgba(30, 41, 59, 0.65);
        border-color: rgba(99, 102, 241, 0.45);
      }
      .rs-form-grid {
        display: grid;
        grid-template-columns: 2fr 1fr 1fr 0.85fr auto;
        gap: 9px;
        align-items: end;
      }
      @media (max-width: 820px) {
        .rs-form-grid { grid-template-columns: 1fr 1fr; }
      }

      /* Filter Panel */
      .rs-filter-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(165px, 1fr));
        gap: 9px;
        padding: 14px;
        border-radius: 15px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        margin-bottom: 14px;
      }
      body.fest-dark .rs-filter-grid {
        background: rgba(30, 41, 59, 0.55);
        border-color: #334155;
      }

      .rs-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 8px;
        border-radius: 999px;
        font-size: 10.5px;
        font-weight: 800;
        white-space: nowrap;
      }
      .rs-b-p { background: #dcfce7; color: #166534; }
      .rs-b-cp { background: #e0f2fe; color: #0369a1; }
      .rs-b-draft { background: #fef3c7; color: #92400e; }
      .rs-b-red { background: #fee2e2; color: #b91c1c; }
      .rs-b-blue { background: #dbeafe; color: #1d4ed8; }
      .rs-b-purple { background: #f3e8ff; color: #6b21a8; }
      .rs-b-slate { background: #f1f5f9; color: #475569; }
      body.fest-dark .rs-b-slate { background: #1e293b; color: #cbd5e1; }

      .rs-table-wrap { width: 100%; overflow-x: auto; border: 1px solid #e2e8f0; border-radius: 13px; }
      body.fest-dark .rs-table-wrap { border-color: #334155; }
      .rs-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
      .rs-table th {
        background: #f1f5f9; padding: 9px 11px; text-align: left;
        font-size: 11px; font-weight: 800; text-transform: uppercase;
        border-bottom: 1.5px solid #e2e8f0; white-space: nowrap;
      }
      .rs-table td { padding: 9px 11px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
      body.fest-dark .rs-table th { background: #1e293b; border-color: #334155; }
      body.fest-dark .rs-table td { border-color: rgba(51, 65, 85, 0.5); }

      /* Edit Modal */
      .rs-modal-bg {
        position: fixed;
        inset: 0;
        z-index: 10120;
        background: rgba(2, 6, 23, 0.76);
        backdrop-filter: blur(6px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      }
      .rs-modal-box {
        background: #ffffff;
        color: #0f172a;
        width: 100%;
        max-width: 500px;
        max-height: 90vh;
        overflow-y: auto;
        border-radius: 20px;
        padding: 22px;
        box-shadow: 0 28px 64px rgba(0, 0, 0, 0.48);
      }
      body.fest-dark .rs-modal-box {
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
      }
    `;
    document.head.appendChild(style);
  }

  // =========================================================
  // 3. DATA LOADER & PARTICIPANT CLASS INPUT INJECTION
  // =========================================================
  function injectParticipantClassInput() {
    const sec = document.getElementById('section-participants');
    if (!sec || document.getElementById('rsNewPartClass')) return;
    const form = sec.querySelector('form') || sec;
    const textInputs = Array.from(form.querySelectorAll('input[type="text"]'));
    const anchor = textInputs[textInputs.length - 1];
    if (!anchor || !anchor.parentElement) return;

    const inp = document.createElement('input');
    inp.id = 'rsNewPartClass';
    inp.type = 'text';
    inp.placeholder = 'Class (e.g. 8A)';
    inp.className = anchor.className;
    inp.style.maxWidth = '135px';
    anchor.insertAdjacentElement('afterend', inp);
  }

  async function loadResultsStudioData(silent = false) {
    if (st.loading) return;
    st.loading = true;
    try {
      const [festArr, teams, cats, items, parts, regs, results] = await Promise.all([
        restGet('fest_settings?select=*&limit=1'),
        restGet('teams?select=*&order=name.asc'),
        restGet('categories?select=*&order=name.asc'),
        restGet(`items?select=*&wing=eq.${activeWing}&order=name.asc`),
        restGet('participants?select=*&order=chest_no.asc'),
        restGet(`registrations?select=*&wing=eq.${activeWing}`),
        restGet(`results?select=*&wing=eq.${activeWing}`)
      ]);

      st.fest = (Array.isArray(festArr) && festArr[0]) || null;
      st.rules = parsePointRulesFromFest(st.fest);
      st.teams = Array.isArray(teams) ? teams : [];
      st.categories = Array.isArray(cats) ? cats : [];
      st.items = Array.isArray(items) ? items : [];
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

      st.regsByItem = {};
      st.registrations.forEach(r => {
        const k = String(r.item_id || '');
        if (!st.regsByItem[k]) st.regsByItem[k] = [];
        st.regsByItem[k].push(r);
      });

      st.resultsByItem = {};
      st.results.forEach(r => {
        const k = String(r.item_id || '');
        if (!st.resultsByItem[k]) st.resultsByItem[k] = [];
        st.resultsByItem[k].push(r);
      });

      injectParticipantClassInput();
      renderStudio();
    } catch (_) {
    } finally {
      st.loading = false;
    }
  }

  // =========================================================
  // 4. DATABASE CRUD (ADD, EDIT, DELETE + SAFE AUTO-DRAFT)
  // =========================================================
  async function syncItemDraftStatusAfterChange(item) {
    if (!item) return;
    const currentStatus = String(item.result_status || 'not_entered').toLowerCase();
    const { data: remaining } = await db.from('results').select('id').eq('item_id', item.id);
    const count = Array.isArray(remaining) ? remaining.length : 0;

    // Move 'not_entered' -> 'entering' (Draft) automatically; NEVER auto-publish!
    // Status changes to CP / P are strictly controlled from 4. Items tab.
    if (count > 0 && currentStatus === 'not_entered') {
      await db.from('items').update({ result_status: 'entering' }).eq('id', item.id);
      item.result_status = 'entering';
    } else if (count === 0 && currentStatus === 'entering') {
      await db.from('items').update({ result_status: 'not_entered' }).eq('id', item.id);
      item.result_status = 'not_entered';
    }
  }

  async function saveNewResult({ item, participantId, teamId, position, grade, points }) {
    if (!item) throw new Error('Select a program first.');
    if (item.is_locked) throw new Error(`"${item.name}" is LOCKED in 4. Items. Unlock it there to modify results.`);
    if (!teamId && !participantId) throw new Error('Select a winner (Candidate or Team).');

    const payload = {
      item_id: item.id,
      team_id: teamId || null,
      position: position || '',
      grade: grade || 'None',
      points: Number(points) || 0,
      wing: activeWing
    };
    if (participantId) payload.participant_id = participantId;

    let attempts = 0;
    while (attempts < 4) {
      attempts++;
      const { error } = await db.from('results').insert(payload);
      if (!error) break;
      const msg = String(error.message || '');
      const colMatch = msg.match(/Could not find the '([^']+)' column/i) ||
                       msg.match(/column "([^"]+)" of relation "results" does not exist/i);
      if (colMatch && colMatch[1] && colMatch[1] in payload) {
        delete payload[colMatch[1]];
      } else {
        throw error;
      }
    }

    await syncItemDraftStatusAfterChange(item);
    await loadResultsStudioData(true);
    if (typeof window.loadResults === 'function') {
      try { await window.loadResults(); } catch (_) {}
    }
  }

  async function updateExistingResult(resultId, { item, participantId, teamId, position, grade, points }) {
    if (item && item.is_locked) {
      throw new Error(`"${item.name}" is LOCKED in 4. Items. Unlock it there before editing.`);
    }
    const payload = {
      participant_id: participantId || null,
      team_id: teamId || null,
      position: position || '',
      grade: grade || 'None',
      points: Number(points) || 0
    };
    const { error } = await db.from('results').update(payload).eq('id', resultId);
    if (error) throw error;

    await loadResultsStudioData(true);
    if (typeof window.loadResults === 'function') {
      try { await window.loadResults(); } catch (_) {}
    }
  }

  async function deleteExistingResult(resultId, item) {
    if (item && item.is_locked) {
      notify(`🔒 "${item.name}" is LOCKED in 4. Items. Unlock it there before deleting.`, true);
      return;
    }
    if (!confirm('Delete this result entry?')) return;
    try {
      const { error } = await db.from('results').delete().eq('id', resultId);
      if (error) throw error;
      await syncItemDraftStatusAfterChange(item);
      notify('Result deleted.');
      await loadResultsStudioData(true);
      if (typeof window.loadResults === 'function') {
        try { await window.loadResults(); } catch (_) {}
      }
    } catch (err) {
      notify('Delete error: ' + err.message, true);
    }
  }

  // =========================================================
  // 5. EDIT RESULT MODAL (Full Edit of Winner, Position, Grade, Points)
  // =========================================================
  function openEditResultModal(resultId) {
    const res = st.results.find(r => String(r.id) === String(resultId));
    if (!res) return;
    const item = st.itemsById[String(res.item_id)] || null;
    if (item && item.is_locked) {
      notify(`🔒 "${item.name}" is LOCKED. Unlock it in "4. Items" first to edit.`, true);
      return;
    }

    document.getElementById('rsEditModal')?.remove();
    const isGrp = isGroupLikeItem(item);
    const winnerOpts = buildWinnerOptions(item, true);
    const curVal = res.participant_id ? `p:${res.participant_id}` : `t:${res.team_id || ''}`;

    const wrap = document.createElement('div');
    wrap.id = 'rsEditModal';
    wrap.className = 'rs-modal-bg';
    wrap.innerHTML = `
      <div class="rs-modal-box">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:14px;">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:900;">✏️ Edit Result</h3>
            <p style="margin:3px 0 0;font-size:12px;opacity:0.75;">
              ${item ? `${item.item_code ? '[' + esc(item.item_code) + '] ' : ''}${esc(item.name)}` : 'Competition Item'}
            </p>
          </div>
          <button type="button" id="rsEditCloseX"
            style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <form id="rsEditForm" style="display:flex;flex-direction:column;gap:11px;">
          <div>
            <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px;">
              ${isGrp ? 'Winning Team / Registered Entry' : 'Winning Candidate'}
            </label>
            <select id="rsEditWinner" class="rs-sel" style="width:100%;" required>
              ${winnerOpts.map(o => `<option value="${esc(o.value)}" ${o.value === curVal ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
            </select>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div>
              <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px;">Position</label>
              <select id="rsEditPos" class="rs-sel" style="width:100%;">
                ${['1st', '2nd', '3rd', 'Grade Only'].map(p => `<option value="${p}" ${String(res.position || '') === p ? 'selected' : ''}>${p}</option>`).join('')}
              </select>
            </div>
            <div>
              <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px;">Grade</label>
              <select id="rsEditGrade" class="rs-sel" style="width:100%;">
                ${['A', 'B', 'C', 'None'].map(g => `<option value="${g}" ${String(res.grade || 'None') === g ? 'selected' : ''}>${g === 'None' ? 'No Grade' : 'Grade ' + g}</option>`).join('')}
              </select>
            </div>
          </div>

          <div>
            <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px;">Points (Auto-calculated or Edit Manually)</label>
            <div style="display:flex;gap:8px;">
              <input id="rsEditPts" class="rs-inp" type="number" step="any" min="0" required value="${esc(res.points ?? 0)}" style="flex:1;font-weight:900;" />
              <button type="button" id="rsEditAutoPts" class="rs-btn">⚡ Auto Calc</button>
            </div>
          </div>

          <div style="display:flex;gap:10px;margin-top:6px;">
            <button type="button" id="rsEditCancel" class="rs-btn" style="flex:0.4;">Cancel</button>
            <button type="submit" id="rsEditSaveBtn" class="rs-btn primary" style="flex:1;">💾 Save Changes</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(wrap);

    const posSel = document.getElementById('rsEditPos');
    const grdSel = document.getElementById('rsEditGrade');
    const ptsInp = document.getElementById('rsEditPts');

    const recalc = () => {
      ptsInp.value = calculateAutoPoints(item, posSel.value, grdSel.value);
    };
    posSel.onchange = recalc;
    grdSel.onchange = recalc;
    document.getElementById('rsEditAutoPts').onclick = recalc;

    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('rsEditCloseX').onclick = () => wrap.remove();
    document.getElementById('rsEditCancel').onclick = () => wrap.remove();

    document.getElementById('rsEditForm').onsubmit = async e => {
      e.preventDefault();
      const rawW = document.getElementById('rsEditWinner').value;
      let participantId = null;
      let teamId = null;
      if (rawW.startsWith('p:')) {
        participantId = rawW.slice(2);
        const p = st.partsById[participantId];
        teamId = p ? p.team_id : null;
      } else if (rawW.startsWith('t:')) {
        teamId = rawW.slice(2);
      }

      const btn = document.getElementById('rsEditSaveBtn');
      btn.disabled = true;
      btn.textContent = 'Saving...';
      try {
        await updateExistingResult(res.id, {
          item,
          participantId,
          teamId,
          position: posSel.value,
          grade: grdSel.value,
          points: ptsInp.value
        });
        wrap.remove();
        notify('✅ Result updated & synced to 4. Items!');
      } catch (err) {
        notify('Error: ' + err.message, true);
        btn.disabled = false;
        btn.textContent = '💾 Save Changes';
      }
    };
  }

  // =========================================================
  // 6. WINNER DROPDOWN OPTIONS BUILDER (Code Letters First!)
  // =========================================================
  function buildWinnerOptions(item, includeAllFallback = false) {
    if (!item) return [];
    const opts = [];
    const addedKeys = new Set();
    const isGrp = isGroupLikeItem(item);
    const regs = (st.regsByItem[String(item.id)] || []).slice().sort((a, b) =>
      getRegCodeLetter(a).localeCompare(getRegCodeLetter(b), undefined, { numeric: true })
    );

    // 1. Registered entries (with Code Letters A, B, C...)
    regs.forEach(r => {
      const p = st.partsById[String(r.participant_id)];
      const t = st.teamsById[String(r.team_id || (p && p.team_id))];
      const code = getRegCodeLetter(r);
      const codeTag = code ? `[Code ${code}] ` : '';
      if (p) {
        const key = 'p:' + p.id;
        if (!addedKeys.has(key)) {
          addedKeys.add(key);
          opts.push({
            value: key,
            label: `${codeTag}#${getStudentCode(p)} ${p.name} — ${t ? t.name : ''}${getStudentClass(p) ? ' (Class ' + getStudentClass(p) + ')' : ''}`
          });
        }
      } else if (t) {
        const key = 't:' + t.id;
        if (!addedKeys.has(key)) {
          addedKeys.add(key);
          opts.push({ value: key, label: `${codeTag}${t.name} (${t.code || ''})` });
        }
      }
    });

    // 2. For Group/Team items, always include all teams as direct choices
    if (isGrp) {
      st.teams.forEach(t => {
        const key = 't:' + t.id;
        if (!addedKeys.has(key)) {
          addedKeys.add(key);
          opts.push({ value: key, label: `🚩 Team: ${t.name}${t.code ? ' (' + t.code + ')' : ''}` });
        }
      });
    }

    // 3. Fallback: if no registrations yet or "Show All Students" toggled
    if (!isGrp && (opts.length === 0 || includeAllFallback || ui.showAllCatStudents)) {
      const catStudents = st.participants.filter(p =>
        !item.category_id || String(p.category_id) === String(item.category_id)
      );
      const pool = catStudents.length ? catStudents : st.participants;
      pool.forEach(p => {
        const key = 'p:' + p.id;
        if (!addedKeys.has(key)) {
          addedKeys.add(key);
          const t = st.teamsById[String(p.team_id)];
          opts.push({
            value: key,
            label: `#${getStudentCode(p)} ${p.name} — ${t ? t.name : ''}${getStudentClass(p) ? ' (Class ' + getStudentClass(p) + ')' : ''}`
          });
        }
      });
    }

    return opts;
  }

  // =========================================================
  // 7. FILTERED RESULTS ENGINE (For Multi-Filter & Print Center)
  // =========================================================
  function getEnrichedAndFilteredResults() {
    const classesSet = new Set();
    st.participants.forEach(p => {
      const c = getStudentClass(p);
      if (c) classesSet.add(c);
    });
    const classes = Array.from(classesSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    const now = Date.now();
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const enriched = st.results.map(r => {
      const item = st.itemsById[String(r.item_id)] || null;
      const part = st.partsById[String(r.participant_id)] || null;
      const team = st.teamsById[String(r.team_id || (part && part.team_id))] || null;
      const cat = st.catsById[String((item && item.category_id) || (part && part.category_id))] || null;
      const status = getEffectiveItemStatus(item);
      const stuClass = getStudentClass(part);
      const stageType = item && item.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage';
      const itemType = getItemType(item);
      const enteredAt = r.created_at || null;
      const publishedAt = (item && status === 'published') ? (item.published_at || item.updated_at || null) : null;
      const regs = item ? (st.regsByItem[String(item.id)] || []) : [];
      const reg = part ? regs.find(rg => String(rg.participant_id) === String(part.id)) : null;

      return {
        res: r,
        item,
        part,
        team,
        cat,
        status,
        stuClass,
        stageType,
        itemType,
        codeLetter: getRegCodeLetter(reg),
        enteredAt,
        publishedAt
      };
    });

    const q = ui.fltSearch.trim().toLowerCase();

    const filtered = enriched.filter(row => {
      // Status filter
      if (ui.fltStatus) {
        if (ui.fltStatus === 'p_cp' && row.status !== 'published' && row.status !== 'checked') return false;
        else if (ui.fltStatus === 'double' && !(row.item && row.item.is_double_entered)) return false;
        else if (ui.fltStatus === 'locked' && !(row.item && row.item.is_locked)) return false;
        else if (!['p_cp', 'double', 'locked'].includes(ui.fltStatus) && row.status !== ui.fltStatus) return false;
      }
      if (ui.fltCat && (!row.cat || String(row.cat.id) !== ui.fltCat)) return false;
      if (ui.fltTeam && (!row.team || String(row.team.id) !== ui.fltTeam)) return false;
      if (ui.fltClass && row.stuClass.toLowerCase() !== ui.fltClass.toLowerCase()) return false;
      if (!isSports && ui.fltStageType && row.stageType !== ui.fltStageType) return false;
      if (ui.fltItemType && row.itemType.toLowerCase() !== ui.fltItemType.toLowerCase()) return false;
      if (ui.fltItemId && (!row.item || String(row.item.id) !== ui.fltItemId)) return false;
      if (ui.fltPos) {
        const p = String(row.res.position || '').toLowerCase();
        if (ui.fltPos === 'Grade Only') {
          if (p.startsWith('1') || p.startsWith('2') || p.startsWith('3')) return false;
        } else if (!p.startsWith(ui.fltPos.charAt(0))) {
          return false;
        }
      }
      if (ui.fltGrade) {
        const g = String(row.res.grade || 'None').trim().toUpperCase();
        if (g !== ui.fltGrade.toUpperCase()) return false;
      }

      // Time / Date filter
      if (ui.fltTimePreset !== 'all') {
        const iso = ui.fltTimeBasis === 'published' ? row.publishedAt : row.enteredAt;
        if (!iso) return false;
        const ts = new Date(iso).getTime();
        if (isNaN(ts)) return false;

        if (ui.fltTimePreset === 'today' && ts < todayStart.getTime()) return false;
        if (ui.fltTimePreset === '1h' && (now - ts) > 3600 * 1000) return false;
        if (ui.fltTimePreset === '3h' && (now - ts) > 3 * 3600 * 1000) return false;
        if (ui.fltTimePreset === 'custom') {
          if (ui.fltDateFrom) {
            const startStr = `${ui.fltDateFrom}T${ui.fltTimeFrom || '00:00'}:00`;
            const startTs = new Date(startStr).getTime();
            if (!isNaN(startTs) && ts < startTs) return false;
          }
          if (ui.fltDateTo) {
            const endStr = `${ui.fltDateTo}T${ui.fltTimeTo || '23:59'}:59`;
            const endTs = new Date(endStr).getTime();
            if (!isNaN(endTs) && ts > endTs) return false;
          }
        }
      }

      if (q) {
        const hay = `${row.item ? (row.item.item_code || '') + ' ' + row.item.name : ''} ${row.part ? row.part.name + ' ' + getStudentCode(row.part) : ''} ${row.team ? row.team.name + ' ' + (row.team.code || '') : ''} ${row.cat ? row.cat.name : ''} ${row.stuClass}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Sort cleanly by Program then Position
    const posRank = p => {
      const m = String(p || '').match(/\d+/);
      return m ? parseInt(m[0], 10) : 99;
    };
    filtered.sort((a, b) =>
      String(a.item ? a.item.name : '').localeCompare(String(b.item ? b.item.name : '')) ||
      posRank(a.res.position) - posRank(b.res.position) ||
      (Number(b.res.points) || 0) - (Number(a.res.points) || 0)
    );

    return { filtered, classes };
  }

  // =========================================================
  // 8. PRINT / PDF & EXCEL EXPORTS FOR FILTERED RESULTS
  // =========================================================
  function describeActiveFilters() {
    const tags = [];
    if (ui.fltStatus) tags.push('Status: ' + ui.fltStatus.toUpperCase());
    if (ui.fltCat && st.catsById[ui.fltCat]) tags.push('Category: ' + st.catsById[ui.fltCat].name);
    if (ui.fltTeam && st.teamsById[ui.fltTeam]) tags.push('Team: ' + st.teamsById[ui.fltTeam].name);
    if (ui.fltClass) tags.push('Class: ' + ui.fltClass);
    if (!isSports && ui.fltStageType) tags.push(ui.fltStageType);
    if (ui.fltItemType) tags.push('Type: ' + ui.fltItemType);
    if (ui.fltItemId && st.itemsById[ui.fltItemId]) tags.push('Program: ' + st.itemsById[ui.fltItemId].name);
    if (ui.fltPos) tags.push('Position: ' + ui.fltPos);
    if (ui.fltGrade) tags.push('Grade: ' + ui.fltGrade);
    if (ui.fltTimePreset !== 'all') {
      tags.push(`Time (${ui.fltTimeBasis}): ${ui.fltTimePreset === 'custom' ? `${ui.fltDateFrom || ''} ${ui.fltTimeFrom || ''} – ${ui.fltDateTo || ''} ${ui.fltTimeTo || ''}` : ui.fltTimePreset}`);
    }
    return tags.length ? tags.join('  •  ') : 'All Results';
  }

  function printFilteredResults(rows) {
    if (!rows.length) {
      notify('No results in the current filter to print.', true);
      return;
    }

    const f = st.fest || {};
    const festName = isSports ? (f.sports_name || f.name || 'Sports Meet') : (f.name || 'Arts Fest');
    const festSub = [
      isSports ? (f.sports_venue || f.venue) : f.venue,
      isSports ? (f.sports_year || f.year) : f.year
    ].filter(Boolean).join(' • ');
    const logo = isSports ? (f.sports_logo || '') : (f.arts_logo || '');
    const accent = isSports ? '#065f46' : '#1e1b4b';
    const filterSummary = describeActiveFilters();

    let bodyHtml = '';

    if (ui.printLayout === 'program' || ui.printLayout === 'slips') {
      // Group by Program
      const byItem = new Map();
      rows.forEach(r => {
        const key = String((r.item && r.item.id) || 'other');
        if (!byItem.has(key)) byItem.set(key, { item: r.item, cat: r.cat, status: r.status, rows: [] });
        byItem.get(key).rows.push(r);
      });
      const groups = Array.from(byItem.values());

      if (ui.printLayout === 'slips') {
        bodyHtml = `
          <div class="slips-grid">
            ${groups.map(g => `
              <div class="slip-card">
                <div class="slip-head">
                  <strong>${g.item && g.item.item_code ? `[${esc(g.item.item_code)}] ` : ''}${esc(g.item ? g.item.name : 'Program')}</strong>
                  <span>${g.cat ? esc(g.cat.name) : ''}</span>
                </div>
                <div class="slip-sub">${esc(getStatusMeta(g.status).label.replace(/^[^\w]+/, ''))}${g.item && g.item.published_at ? ' • ' + esc(fmtDateTime(g.item.published_at)) : ''}</div>
                <table class="mini-tbl">
                  <thead><tr><th>Pos</th><th>Winner</th><th>Team</th><th>Pts</th></tr></thead>
                  <tbody>
                    ${g.rows.map(r => `
                      <tr>
                        <td><strong>${esc(r.res.position || '—')}${r.res.grade && r.res.grade !== 'None' ? ' / ' + esc(r.res.grade) : ''}</strong></td>
                        <td>${r.part ? `${esc(r.part.name)} (#${esc(getStudentCode(r.part))})` : esc(r.team ? r.team.name : '—')}${r.stuClass ? ` [${esc(r.stuClass)}]` : ''}</td>
                        <td>${esc(r.team ? (r.team.code || r.team.name) : '—')}</td>
                        <td><strong>${fmtNum(r.res.points)}</strong></td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            `).join('')}
          </div>
        `;
      } else {
        bodyHtml = groups.map(g => `
          <div class="grp-box">
            <div class="grp-hdr">
              <span>${g.item && g.item.item_code ? `[${esc(g.item.item_code)}] ` : ''}${esc(g.item ? g.item.name : 'Program')} ${g.cat ? `(${esc(g.cat.name)})` : ''}</span>
              <span>${esc(getItemType(g.item))} • ${esc(g.status.toUpperCase())}${g.item && g.item.published_at ? ' • ' + esc(fmtDateTime(g.item.published_at)) : ''}</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th style="width:9%;">Position</th>
                  <th style="width:8%;">Grade</th>
                  <th style="width:12%;">Adm/Chest</th>
                  <th style="width:27%;">Winner Name</th>
                  <th style="width:11%;">Class</th>
                  <th style="width:23%;">Team</th>
                  <th style="width:10%;text-align:center;">Points</th>
                </tr>
              </thead>
              <tbody>
                ${g.rows.map(r => `
                  <tr>
                    <td><strong>${esc(r.res.position || '—')}</strong></td>
                    <td>${esc(r.res.grade && r.res.grade !== 'None' ? r.res.grade : '—')}</td>
                    <td>${r.part ? esc(getStudentCode(r.part)) : '—'}</td>
                    <td><strong>${r.part ? esc(r.part.name) : esc(r.team ? r.team.name : 'Team Winner')}</strong></td>
                    <td>${esc(r.stuClass || '—')}</td>
                    <td>${esc(r.team ? r.team.name : '—')}</td>
                    <td style="text-align:center;"><strong>${fmtNum(r.res.points)}</strong></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `).join('');
      }
    } else if (ui.printLayout === 'team') {
      const byTeam = new Map();
      rows.forEach(r => {
        const key = String((r.team && r.team.id) || 'other');
        if (!byTeam.has(key)) byTeam.set(key, { team: r.team, total: 0, rows: [] });
        const g = byTeam.get(key);
        g.rows.push(r);
        g.total += Number(r.res.points) || 0;
      });
      const groups = Array.from(byTeam.values()).sort((a, b) => b.total - a.total);

      bodyHtml = groups.map(g => `
        <div class="grp-box">
          <div class="grp-hdr">
            <span>🚩 ${esc(g.team ? g.team.name : 'Other')} ${g.team && g.team.code ? `(${esc(g.team.code)})` : ''}</span>
            <span>${g.rows.length} Wins • Total: ${fmtNum(g.total)} Points</span>
          </div>
          <table>
            <thead>
              <tr><th>Program</th><th>Category</th><th>Winner</th><th>Class</th><th>Position / Grade</th><th style="text-align:center;">Points</th></tr>
            </thead>
            <tbody>
              ${g.rows.map(r => `
                <tr>
                  <td><strong>${r.item && r.item.item_code ? `[${esc(r.item.item_code)}] ` : ''}${esc(r.item ? r.item.name : '—')}</strong></td>
                  <td>${esc(r.cat ? r.cat.name : '—')}</td>
                  <td>${r.part ? `${esc(r.part.name)} (#${esc(getStudentCode(r.part))})` : esc(g.team ? g.team.name : '—')}</td>
                  <td>${esc(r.stuClass || '—')}</td>
                  <td>${esc(r.res.position || '—')}${r.res.grade && r.res.grade !== 'None' ? ' • ' + esc(r.res.grade) : ''}</td>
                  <td style="text-align:center;"><strong>${fmtNum(r.res.points)}</strong></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `).join('');
    } else {
      // Compact Master Table
      const totalPts = rows.reduce((s, r) => s + (Number(r.res.points) || 0), 0);
      bodyHtml = `
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Program</th>
              <th>Category</th>
              <th>Winner (Adm/Chest)</th>
              <th>Class</th>
              <th>Team</th>
              <th>Pos / Grade</th>
              <th>Status</th>
              <th style="text-align:center;">Points</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r, idx) => `
              <tr>
                <td>${idx + 1}</td>
                <td><strong>${r.item && r.item.item_code ? `[${esc(r.item.item_code)}] ` : ''}${esc(r.item ? r.item.name : '—')}</strong></td>
                <td>${esc(r.cat ? r.cat.name : '—')}</td>
                <td>${r.part ? `${esc(r.part.name)} (#${esc(getStudentCode(r.part))})` : esc(r.team ? r.team.name : '—')}</td>
                <td>${esc(r.stuClass || '—')}</td>
                <td>${esc(r.team ? r.team.name : '—')}</td>
                <td>${esc(r.res.position || '—')}${r.res.grade && r.res.grade !== 'None' ? ' • ' + esc(r.res.grade) : ''}</td>
                <td>${esc(r.status.toUpperCase())}</td>
                <td style="text-align:center;"><strong>${fmtNum(r.res.points)}</strong></td>
              </tr>
            `).join('')}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="8" style="text-align:right;font-weight:900;">Total (${rows.length} entries):</td>
              <td style="text-align:center;font-weight:900;">${fmtNum(totalPts)}</td>
            </tr>
          </tfoot>
        </table>
      `;
    }

    const w = window.open('', '_blank');
    if (!w) { notify('Please allow pop-ups in your browser to print/save PDF.', true); return; }

    w.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>${esc(festName)} — ${activeWing} Results Report</title>
        <style>
          @page { size: A4 ${ui.printLayout === 'table' ? 'landscape' : 'portrait'}; margin: 12mm; }
          * { box-sizing: border-box; }
          body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; }
          .hdr { text-align: center; border-bottom: 3px solid ${accent}; padding-bottom: 10px; margin-bottom: 14px; }
          .hdr img { height: 58px; max-width: 150px; object-fit: contain; display: block; margin: 0 auto 6px; }
          .hdr h1 { margin: 0; font-size: 21px; color: ${accent}; text-transform: uppercase; }
          .hdr p { margin: 3px 0 0; font-size: 11.5px; color: #475569; font-weight: 600; }
          .flt-bar { display: inline-block; margin-top: 7px; padding: 4px 12px; border-radius: 999px; background: #f1f5f9; border: 1px solid #cbd5e1; font-size: 10.5px; font-weight: 700; color: #1e293b; }
          .grp-box { margin-bottom: 15px; page-break-inside: avoid; }
          .grp-hdr { background: ${accent}; color: #fff; padding: 6px 11px; border-radius: 7px 7px 0 0; font-size: 12px; font-weight: 800; display: flex; justify-content: space-between; gap: 8px; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; }
          th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
          th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; }
          .slips-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
          .slip-card { border: 1.5px solid #334155; border-radius: 8px; padding: 9px; page-break-inside: avoid; }
          .slip-head { display: flex; justify-content: space-between; font-size: 12px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-bottom: 4px; }
          .slip-sub { font-size: 9.5px; color: #475569; margin-bottom: 6px; font-weight: 700; }
          .mini-tbl { font-size: 10px; }
          .mini-tbl th, .mini-tbl td { padding: 4px 5px; }
          .foot { margin-top: 18px; display: flex; justify-content: space-between; font-size: 10.5px; color: #475569; border-top: 1px dashed #cbd5e1; padding-top: 10px; }
        </style>
      </head>
      <body>
        <div class="hdr">
          ${logo ? `<img src="${logo}" alt="Logo" />` : ''}
          <h1>${esc(festName)} — ${activeWing} Results</h1>
          ${festSub ? `<p>${esc(festSub)}</p>` : ''}
          <div class="flt-bar">${esc(filterSummary)} &nbsp;|&nbsp; ${rows.length} Result${rows.length > 1 ? 's' : ''}</div>
        </div>
        ${bodyHtml}
        <div class="foot">
          <span>Generated on ${new Date().toLocaleString('en-IN')}</span>
          <span>Verified By / Controller Signature: _______________________</span>
        </div>
        <script>window.onload=function(){setTimeout(function(){window.print();},350);}<\/script>
      </body>
      </html>
    `);
    w.document.close();
  }

  async function exportFilteredResultsExcel(rows) {
    if (!rows.length) { notify('No results in the current filter to export.', true); return; }
    try {
      const XLSX = await ensureSheetJS();
      const data = rows.map((r, i) => ({
        'Sl.No': i + 1,
        'Code': (r.item && r.item.item_code) || '',
        'Program': r.item ? r.item.name : '',
        'Category': r.cat ? r.cat.name : '',
        'Type': r.itemType,
        'Stage / Non-Stage': r.stageType,
        'Result Status': r.status.toUpperCase(),
        'Adm / Chest No': r.part ? getStudentCode(r.part) : '',
        'Winner': r.part ? r.part.name : (r.team ? r.team.name : ''),
        'Class': r.stuClass || '',
        'Team': r.team ? r.team.name : '',
        'Position': r.res.position || '',
        'Grade': r.res.grade || '',
        'Points': Number(r.res.points) || 0,
        'Entered Time': r.enteredAt ? fmtDateTime(r.enteredAt) : '',
        'Published Time': r.publishedAt ? fmtDateTime(r.publishedAt) : ''
      }));
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(data);
      ws['!cols'] = [
        { wch: 7 }, { wch: 10 }, { wch: 24 }, { wch: 15 }, { wch: 12 }, { wch: 12 },
        { wch: 12 }, { wch: 13 }, { wch: 22 }, { wch: 10 }, { wch: 18 }, { wch: 10 },
        { wch: 9 }, { wch: 9 }, { wch: 20 }, { wch: 20 }
      ];
      XLSX.utils.book_append_sheet(wb, ws, `${activeWing}_Results`);
      XLSX.writeFile(wb, `${activeWing}_Filtered_Results_${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify('✅ Filtered Results Excel downloaded!');
    } catch (err) {
      notify('Excel export error: ' + err.message, true);
    }
  }

  // =========================================================
  // 9. RENDER VIEWS INSIDE 7. RESULTS TAB
  // =========================================================
  function findResultsSection() {
    return (
      document.getElementById('section-results') ||
      document.getElementById('section-result') ||
      Array.from(document.querySelectorAll('[id^="section-"]')).find(el =>
        /Publish Results|Result Entry/i.test(el.textContent || '')
      ) ||
      null
    );
  }

  function ensureStudioMount() {
    const sec = findResultsSection();
    if (!sec) return null;

    let root = document.getElementById('rsStudioRoot');
    if (root) return root;

    // Tuck existing legacy form/table into a toggleable container so IDs never break
    const legacyWrap = document.createElement('div');
    legacyWrap.id = 'rsLegacyWrap';
    legacyWrap.style.display = 'none';
    while (sec.firstChild) {
      legacyWrap.appendChild(sec.firstChild);
    }

    root = document.createElement('div');
    root.id = 'rsStudioRoot';
    sec.appendChild(root);
    sec.appendChild(legacyWrap);
    return root;
  }

  function renderEntryModeHtml() {
    const q = ui.itemSearch.trim().toLowerCase();
    const filteredItems = st.items.filter(it => {
      if (ui.itemCatFilter && String(it.category_id) !== ui.itemCatFilter) return false;
      if (ui.itemStatusFilter && getEffectiveItemStatus(it) !== ui.itemStatusFilter) return false;
      if (q) {
        const c = st.catsById[String(it.category_id)];
        const hay = `${it.item_code || ''} ${it.name || ''} ${c ? c.name : ''} ${getItemType(it)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!ui.selectedItemId && filteredItems.length > 0) {
      ui.selectedItemId = String(filteredItems[0].id);
    } else if (ui.selectedItemId && !st.itemsById[ui.selectedItemId] && filteredItems.length > 0) {
      ui.selectedItemId = String(filteredItems[0].id);
    }

    const selItem = st.itemsById[ui.selectedItemId] || null;
    const selCat = selItem ? st.catsById[String(selItem.category_id)] : null;
    const selStatus = selItem ? getEffectiveItemStatus(selItem) : 'not_entered';
    const selStatusMeta = getStatusMeta(selStatus);
    const selResults = selItem ? (st.resultsByItem[String(selItem.id)] || []) : [];
    const winnerOpts = buildWinnerOptions(selItem, false);
    const isLocked = Boolean(selItem && selItem.is_locked);

    // Live per-team points for the selected program (exact mirror of 4. Items!)
    const teamPts = {};
    st.teams.forEach(t => { teamPts[String(t.id)] = 0; });
    selResults.forEach(r => {
      const p = st.partsById[String(r.participant_id)];
      const tid = String(r.team_id || (p && p.team_id) || '');
      if (tid && tid in teamPts) teamPts[tid] += Number(r.points) || 0;
    });

    // Suggest next position cleanly (1st -> 2nd -> 3rd -> Grade Only)
    const takenPos = new Set(selResults.map(r => String(r.position || '')));
    const nextPos = !takenPos.has('1st') ? '1st' : (!takenPos.has('2nd') ? '2nd' : (!takenPos.has('3rd') ? '3rd' : 'Grade Only'));
    const nextPts = calculateAutoPoints(selItem, nextPos, 'A');

    return `
      <div class="rs-split">
        <!-- LEFT: PROGRAM PICKER -->
        <div class="rs-picker">
          <div style="padding:11px;border-bottom:1px solid #e2e8f0;display:flex;flex-direction:column;gap:7px;">
            <input id="rsItemSearch" class="rs-inp" type="text" value="${esc(ui.itemSearch)}"
              placeholder="Search program code or name..." style="width:100%;" />
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
              <select id="rsItemCatFlt" class="rs-sel">
                <option value="">All Categories</option>
                ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.itemCatFilter === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
              <select id="rsItemStFlt" class="rs-sel">
                <option value="">All Status</option>
                <option value="not_entered" ${ui.itemStatusFilter === 'not_entered' ? 'selected' : ''}>📋 Not Entered</option>
                <option value="entering" ${ui.itemStatusFilter === 'entering' ? 'selected' : ''}>✍️ Draft</option>
                <option value="checked" ${ui.itemStatusFilter === 'checked' ? 'selected' : ''}>✅ CP</option>
                <option value="published" ${ui.itemStatusFilter === 'published' ? 'selected' : ''}>🚀 P</option>
              </select>
            </div>
          </div>

          <div class="rs-picker-list">
            ${filteredItems.length === 0
              ? `<div style="text-align:center;padding:24px 10px;font-size:12px;opacity:0.7;">No ${activeWing} programs found.</div>`
              : filteredItems.map(it => {
                  const c = st.catsById[String(it.category_id)];
                  const ist = getEffectiveItemStatus(it);
                  const sm = getStatusMeta(ist);
                  const cnt = (st.resultsByItem[String(it.id)] || []).length;
                  const active = String(it.id) === String(ui.selectedItemId);
                  return `
                    <button type="button" class="rs-pick-item ${active ? 'active' : ''}" data-rs-pick="${esc(it.id)}">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                        <span style="font-weight:800;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                          ${it.item_code ? `<span style="font-family:ui-monospace,monospace;color:#4f46e5;margin-right:4px;">${esc(it.item_code)}</span>` : ''}
                          ${esc(it.name)}
                        </span>
                        ${it.is_locked ? '<span>🔒</span>' : ''}
                      </div>
                      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:4px;margin-top:5px;">
                        <span style="font-size:10.5px;opacity:0.75;font-weight:700;">${c ? esc(c.code || c.name) : ''} • ${cnt} res</span>
                        <span class="rs-badge ${sm.cls}">${ist === 'published' ? 'P' : (ist === 'checked' ? 'CP' : (ist === 'entering' ? 'Draft' : 'Pending'))}</span>
                      </div>
                    </button>
                  `;
                }).join('')
            }
          </div>
        </div>

        <!-- RIGHT: SELECTED PROGRAM ENTRY & EDIT WORKSPACE -->
        <div class="rs-card" style="margin-bottom:0;">
          ${!selItem
            ? `<div style="text-align:center;padding:42px 14px;opacity:0.7;">Select a program on the left to enter or edit results.</div>`
            : `
              <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px;">
                <div>
                  <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin-bottom:4px;">
                    ${selItem.item_code ? `<span class="rs-badge rs-b-blue">${esc(selItem.item_code)}</span>` : ''}
                    ${selCat ? `<span class="rs-badge rs-b-slate">${esc(selCat.name)}</span>` : ''}
                    <span class="rs-badge rs-b-purple">${esc(getItemType(selItem))}</span>
                    <span class="rs-badge ${selStatusMeta.cls}">${selStatusMeta.label}</span>
                    ${isLocked ? `<span class="rs-badge rs-b-red">🔒 Locked</span>` : ''}
                  </div>
                  <h3 style="margin:0;font-size:18px;font-weight:900;">${esc(selItem.name)}</h3>
                </div>
                <button type="button" id="rsGoItemsStatusBtn" class="rs-btn" title="Change CP / P status in 4. Items tab">
                  📋 Change Status (CP / P) in Items →
                </button>
              </div>

              <!-- Live Team-wise Points Preview for this Program (Syncs directly to 4. Items) -->
              ${st.teams.length > 0 ? `
                <div style="margin-top:12px;">
                  <div style="font-size:11px;font-weight:800;text-transform:uppercase;opacity:0.7;margin-bottom:5px;">
                    📊 Team-wise Points in "${esc(selItem.name)}" (Synced Live to 4. Items)
                  </div>
                  <div class="rs-team-pts-bar">
                    ${st.teams.map(t => {
                      const pts = teamPts[String(t.id)] || 0;
                      return `
                        <div class="rs-tp-chip ${pts > 0 ? 'has-pts' : ''}">
                          <span style="font-weight:800;font-size:12px;">${esc(t.code || t.name)}</span>
                          <span style="font-weight:900;font-size:15px;color:${pts > 0 ? '#059669' : '#94a3b8'};">${fmtNum(pts)}</span>
                        </div>
                      `;
                    }).join('')}
                  </div>
                </div>
              ` : ''}

              ${isLocked ? `
                <div style="padding:11px 14px;border-radius:12px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;font-size:12.5px;font-weight:700;margin-bottom:14px;">
                  🔒 This program is currently <strong>LOCKED</strong>. To add, edit, or delete results, unlock it in the <strong>4. Items</strong> tab first.
                </div>
              ` : `
                <!-- NEW RESULT ENTRY FORM -->
                <form id="rsAddResultForm" class="rs-entry-form">
                  <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
                    <strong style="font-size:13px;">➕ Enter New Result (Saves as Draft — Publish from 4. Items)</strong>
                    ${!isGroupLikeItem(selItem) ? `
                      <label style="display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:700;cursor:pointer;">
                        <input id="rsShowAllStuChk" type="checkbox" ${ui.showAllCatStudents ? 'checked' : ''} style="width:14px;height:14px;" />
                        Show all category students
                      </label>
                    ` : ''}
                  </div>

                  <div class="rs-form-grid">
                    <div>
                      <label style="display:block;font-size:11px;font-weight:800;margin-bottom:4px;">
                        ${isGroupLikeItem(selItem) ? 'Winning Team / Code Letter' : 'Winner (Code Letter / Candidate)'}
                      </label>
                      <select id="rsNewWinner" class="rs-sel" style="width:100%;" required>
                        <option value="">-- Select Winner (${winnerOpts.length}) --</option>
                        ${winnerOpts.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}
                      </select>
                    </div>

                    <div>
                      <label style="display:block;font-size:11px;font-weight:800;margin-bottom:4px;">Position</label>
                      <select id="rsNewPos" class="rs-sel" style="width:100%;">
                        ${['1st', '2nd', '3rd', 'Grade Only'].map(p => `<option value="${p}" ${nextPos === p ? 'selected' : ''}>${p}</option>`).join('')}
                      </select>
                    </div>

                    <div>
                      <label style="display:block;font-size:11px;font-weight:800;margin-bottom:4px;">Grade</label>
                      <select id="rsNewGrade" class="rs-sel" style="width:100%;">
                        <option value="A" selected>Grade A</option>
                        <option value="B">Grade B</option>
                        <option value="C">Grade C</option>
                        <option value="None">No Grade</option>
                      </select>
                    </div>

                    <div>
                      <label style="display:block;font-size:11px;font-weight:800;margin-bottom:4px;">Points</label>
                      <input id="rsNewPts" class="rs-inp" type="number" step="any" min="0" required value="${esc(nextPts)}" style="width:100%;font-weight:900;" />
                    </div>

                    <div>
                      <button id="rsAddSubmitBtn" type="submit" class="rs-btn primary" style="width:100%;padding:9px 16px;">
                        💾 Save Result
                      </button>
                    </div>
                  </div>
                </form>
              `}

              <!-- ENTERED RESULTS FOR SELECTED PROGRAM WITH EDIT & DELETE -->
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <strong style="font-size:13.5px;">🏆 Entered Results for "${esc(selItem.name)}" (${selResults.length})</strong>
                ${selResults.length > 0 ? `<button type="button" id="rsPrintSingleBtn" class="rs-btn pdf" style="padding:5px 11px;font-size:11.5px;">🖨️ Print This Item</button>` : ''}
              </div>

              <div class="rs-table-wrap">
                <table class="rs-table">
                  <thead>
                    <tr>
                      <th>Pos / Grade</th>
                      <th>Winner</th>
                      <th>Class</th>
                      <th>Team</th>
                      <th style="text-align:center;">Points</th>
                      <th style="text-align:center;">Edit / Delete</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${selResults.length === 0
                      ? `<tr><td colspan="6" style="text-align:center;padding:22px;opacity:0.7;">No results entered for this program yet. Use the form above to add winners!</td></tr>`
                      : selResults.map(r => {
                          const p = st.partsById[String(r.participant_id)];
                          const t = st.teamsById[String(r.team_id || (p && p.team_id))];
                          return `
                            <tr>
                              <td>
                                <span class="rs-badge rs-b-blue">${esc(r.position || '—')}</span>
                                ${r.grade && r.grade !== 'None' ? `<span class="rs-badge rs-b-purple" style="margin-left:3px;">${esc(r.grade)}</span>` : ''}
                              </td>
                              <td>
                                <div style="font-weight:800;">${p ? esc(p.name) : esc(t ? t.name : 'Team Winner')}</div>
                                ${p ? `<div style="font-size:11px;opacity:0.7;">Adm/Chest #${esc(getStudentCode(p))}</div>` : ''}
                              </td>
                              <td>${esc(getStudentClass(p) || '—')}</td>
                              <td style="font-weight:700;">${esc(t ? t.name : '—')}</td>
                              <td style="text-align:center;font-weight:900;font-size:15px;color:${isSports ? '#059669' : '#4f46e5'};">${fmtNum(r.points)}</td>
                              <td style="text-align:center;white-space:nowrap;">
                                <button type="button" class="rs-btn edit" data-rs-edit="${esc(r.id)}" ${isLocked ? 'disabled' : ''}>✏️ Edit</button>
                                <button type="button" class="rs-btn del" data-rs-del="${esc(r.id)}" style="margin-left:4px;" ${isLocked ? 'disabled' : ''}>🗑️</button>
                              </td>
                            </tr>
                          `;
                        }).join('')
                    }
                  </tbody>
                </table>
              </div>
            `
          }
        </div>
      </div>
    `;
  }

  function renderPrintModeHtml() {
    const { filtered, classes } = getEnrichedAndFilteredResults();
    const totalPts = filtered.reduce((s, r) => s + (Number(r.res.points) || 0), 0);

    return `
      <div class="rs-card">
        <div class="rs-head">
          <div>
            <h3 class="rs-title" style="font-size:17px;">🖨️ Multi-Filter Result Explorer &amp; Print Center (${filtered.length} Results • ${fmtNum(totalPts)} Pts)</h3>
            <p class="rs-sub">Filter by Time, Status (P / CP / Draft), Category, Team, Class, Position, Grade or Program — then Print PDF, Export Excel, or Edit directly</p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:7px;align-items:center;">
            <select id="rsPrintLayoutSel" class="rs-sel" title="Print Sheet Layout">
              <option value="program" ${ui.printLayout === 'program' ? 'selected' : ''}>📋 Layout: Program-wise Sheet</option>
              <option value="table" ${ui.printLayout === 'table' ? 'selected' : ''}>📊 Layout: Master Table</option>
              <option value="team" ${ui.printLayout === 'team' ? 'selected' : ''}>🚩 Layout: Team-wise Report</option>
              <option value="slips" ${ui.printLayout === 'slips' ? 'selected' : ''}>📢 Layout: Announcement Slips</option>
            </select>
            <button type="button" id="rsDoPrintBtn" class="rs-btn pdf">🖨️ Print / Save PDF</button>
            <button type="button" id="rsDoExcelBtn" class="rs-btn excel">📊 Export Excel</button>
            <button type="button" id="rsClearFiltersBtn" class="rs-btn">✕ Clear Filters</button>
          </div>
        </div>

        <!-- COMPREHENSIVE MULTI-FILTER GRID -->
        <div class="rs-filter-grid">
          <input id="rsFltSearch" class="rs-inp" type="text" value="${esc(ui.fltSearch)}"
            placeholder="🔍 Search code, item, student, class..." style="grid-column:span 2;" />

          <select id="rsFltStatus" class="rs-sel">
            <option value="">🚦 All Status</option>
            <option value="published" ${ui.fltStatus === 'published' ? 'selected' : ''}>🚀 Published (P)</option>
            <option value="checked" ${ui.fltStatus === 'checked' ? 'selected' : ''}>✅ Checked to Publish (CP)</option>
            <option value="entering" ${ui.fltStatus === 'entering' ? 'selected' : ''}>✍️ Draft (Entered)</option>
            <option value="p_cp" ${ui.fltStatus === 'p_cp' ? 'selected' : ''}>📋 P + CP Combined</option>
            <option value="double" ${ui.fltStatus === 'double' ? 'selected' : ''}>🔁 Double Entered</option>
            <option value="locked" ${ui.fltStatus === 'locked' ? 'selected' : ''}>🔒 Locked</option>
          </select>

          <select id="rsFltCat" class="rs-sel">
            <option value="">🏷️ All Categories</option>
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.fltCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>

          <select id="rsFltTeam" class="rs-sel">
            <option value="">🚩 All Teams</option>
            ${st.teams.map(t => `<option value="${esc(t.id)}" ${ui.fltTeam === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
          </select>

          <select id="rsFltClass" class="rs-sel">
            <option value="">🏫 All Classes (${classes.length})</option>
            ${classes.map(c => `<option value="${esc(c)}" ${ui.fltClass === c ? 'selected' : ''}>Class ${esc(c)}</option>`).join('')}
          </select>

          ${!isSports ? `
            <select id="rsFltStageType" class="rs-sel">
              <option value="">🎭 Stage &amp; Non-Stage</option>
              <option value="Stage" ${ui.fltStageType === 'Stage' ? 'selected' : ''}>🎭 Stage Only</option>
              <option value="Non-Stage" ${ui.fltStageType === 'Non-Stage' ? 'selected' : ''}>✍️ Non-Stage Only</option>
            </select>
          ` : ''}

          <select id="rsFltItemType" class="rs-sel">
            <option value="">📌 All Types</option>
            <option value="Individual" ${ui.fltItemType === 'Individual' ? 'selected' : ''}>Individual</option>
            <option value="Group" ${ui.fltItemType === 'Group' ? 'selected' : ''}>Group / Team</option>
            <option value="General" ${ui.fltItemType === 'General' ? 'selected' : ''}>General</option>
            <option value="Kulliyya" ${ui.fltItemType === 'Kulliyya' ? 'selected' : ''}>Kulliyya</option>
          </select>

          <select id="rsFltItem" class="rs-sel">
            <option value="">📋 All Programs (${st.items.length})</option>
            ${st.items.map(it => `<option value="${esc(it.id)}" ${ui.fltItemId === String(it.id) ? 'selected' : ''}>${it.item_code ? '[' + esc(it.item_code) + '] ' : ''}${esc(it.name)}</option>`).join('')}
          </select>

          <select id="rsFltPos" class="rs-sel">
            <option value="">🏅 All Positions</option>
            <option value="1st" ${ui.fltPos === '1st' ? 'selected' : ''}>🥇 1st Prize</option>
            <option value="2nd" ${ui.fltPos === '2nd' ? 'selected' : ''}>🥈 2nd Prize</option>
            <option value="3rd" ${ui.fltPos === '3rd' ? 'selected' : ''}>🥉 3rd Prize</option>
            <option value="Grade Only" ${ui.fltPos === 'Grade Only' ? 'selected' : ''}>Grade Only</option>
          </select>

          <select id="rsFltGrade" class="rs-sel">
            <option value="">🅰️ All Grades</option>
            <option value="A" ${ui.fltGrade === 'A' ? 'selected' : ''}>Grade A</option>
            <option value="B" ${ui.fltGrade === 'B' ? 'selected' : ''}>Grade B</option>
            <option value="C" ${ui.fltGrade === 'C' ? 'selected' : ''}>Grade C</option>
            <option value="None" ${ui.fltGrade === 'None' ? 'selected' : ''}>No Grade</option>
          </select>

          <select id="rsFltTimeBasis" class="rs-sel" title="Filter Time By">
            <option value="entered" ${ui.fltTimeBasis === 'entered' ? 'selected' : ''}>🕒 By Entered Time</option>
            <option value="published" ${ui.fltTimeBasis === 'published' ? 'selected' : ''}>🚀 By Published Time</option>
          </select>

          <select id="rsFltTimePreset" class="rs-sel">
            <option value="all" ${ui.fltTimePreset === 'all' ? 'selected' : ''}>📅 All Time</option>
            <option value="today" ${ui.fltTimePreset === 'today' ? 'selected' : ''}>📅 Today</option>
            <option value="1h" ${ui.fltTimePreset === '1h' ? 'selected' : ''}>⏱️ Last 1 Hour</option>
            <option value="3h" ${ui.fltTimePreset === '3h' ? 'selected' : ''}>⏱️ Last 3 Hours</option>
            <option value="custom" ${ui.fltTimePreset === 'custom' ? 'selected' : ''}>🗓️ Custom Date / Time Range</option>
          </select>

          ${ui.fltTimePreset === 'custom' ? `
            <input id="rsFltDateFrom" class="rs-inp" type="date" value="${esc(ui.fltDateFrom)}" title="From Date" />
            <input id="rsFltTimeFrom" class="rs-inp" type="time" value="${esc(ui.fltTimeFrom)}" title="From Time" />
            <input id="rsFltDateTo" class="rs-inp" type="date" value="${esc(ui.fltDateTo)}" title="To Date" />
            <input id="rsFltTimeTo" class="rs-inp" type="time" value="${esc(ui.fltTimeTo)}" title="To Time" />
          ` : ''}
        </div>

        <!-- FILTERED RESULTS TABLE -->
        <div class="rs-table-wrap">
          <table class="rs-table">
            <thead>
              <tr>
                <th>Program &amp; Category</th>
                <th>Status</th>
                <th>Winner &amp; Class</th>
                <th>Team</th>
                <th>Pos / Grade</th>
                <th style="text-align:center;">Points</th>
                <th>Time</th>
                <th style="text-align:center;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0
                ? `<tr><td colspan="8" style="text-align:center;padding:26px;opacity:0.7;">No results match the selected filters.</td></tr>`
                : filtered.slice(0, 300).map(row => {
                    const sm = getStatusMeta(row.status);
                    const locked = Boolean(row.item && row.item.is_locked);
                    const timeStr = ui.fltTimeBasis === 'published'
                      ? (row.publishedAt ? fmtDateTime(row.publishedAt) : 'Not published')
                      : fmtDateTime(row.enteredAt);
                    return `
                      <tr>
                        <td>
                          <div style="font-weight:800;">
                            ${row.item && row.item.item_code ? `<span class="rs-badge rs-b-blue" style="margin-right:4px;">${esc(row.item.item_code)}</span>` : ''}
                            ${esc(row.item ? row.item.name : '—')}
                          </div>
                          <div style="font-size:11px;opacity:0.7;">${row.cat ? esc(row.cat.name) : ''} • ${esc(row.itemType)}</div>
                        </td>
                        <td><span class="rs-badge ${sm.cls}">${sm.label}</span></td>
                        <td>
                          <div style="font-weight:800;">${row.part ? esc(row.part.name) : esc(row.team ? row.team.name : '—')}</div>
                          <div style="font-size:11px;opacity:0.72;">
                            ${row.part ? '#' + esc(getStudentCode(row.part)) : ''}
                            ${row.stuClass ? ` • Class ${esc(row.stuClass)}` : ''}
                          </div>
                        </td>
                        <td style="font-weight:700;">${esc(row.team ? row.team.name : '—')}</td>
                        <td>
                          <span class="rs-badge rs-b-blue">${esc(row.res.position || '—')}</span>
                          ${row.res.grade && row.res.grade !== 'None' ? `<span class="rs-badge rs-b-purple" style="margin-left:3px;">${esc(row.res.grade)}</span>` : ''}
                        </td>
                        <td style="text-align:center;font-weight:900;font-size:14.5px;color:${isSports ? '#059669' : '#4f46e5'};">${fmtNum(row.res.points)}</td>
                        <td style="font-size:11px;white-space:nowrap;opacity:0.78;">${esc(timeStr)}</td>
                        <td style="text-align:center;white-space:nowrap;">
                          <button type="button" class="rs-btn edit" data-rs-edit="${esc(row.res.id)}" ${locked ? 'disabled' : ''}>✏️</button>
                          <button type="button" class="rs-btn del" data-rs-del="${esc(row.res.id)}" style="margin-left:3px;" ${locked ? 'disabled' : ''}>🗑️</button>
                        </td>
                      </tr>
                    `;
                  }).join('')
              }
            </tbody>
          </table>
        </div>
        ${filtered.length > 300 ? `<div style="margin-top:8px;font-size:11.5px;opacity:0.7;text-align:right;">Showing first 300 of ${filtered.length} rows on screen — Print PDF &amp; Export Excel include all ${filtered.length} filtered rows.</div>` : ''}
      </div>
    `;
  }

  function renderStudio() {
    const root = ensureStudioMount();
    if (!root) return;

    const legacy = document.getElementById('rsLegacyWrap');
    if (legacy) legacy.style.display = ui.showLegacy ? 'block' : 'none';

    root.innerHTML = `
      <div class="rs-card" style="padding:16px 20px;">
        <div class="rs-head" style="margin-bottom:0;">
          <div>
            <h2 class="rs-title">🏆 ${wingIcon} ${activeWing} Results Entry, Edit &amp; Print Center</h2>
            <p class="rs-sub">Enter &amp; edit results here (syncs live team points to <strong>4. Items</strong>) • Change CP / P status from <strong>4. Items</strong></p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:7px;">
            <button type="button" class="rs-btn ${ui.mode === 'entry' ? 'primary' : ''}" data-rs-mode="entry">📝 Enter &amp; Edit Results</button>
            <button type="button" class="rs-btn ${ui.mode === 'print' ? 'primary' : ''}" data-rs-mode="print">🖨️ Filter &amp; Print (${st.results.length})</button>
            <button type="button" id="rsSyncBtn" class="rs-btn">🔄 Sync</button>
          </div>
        </div>
      </div>
      ${ui.mode === 'entry' ? renderEntryModeHtml() : renderPrintModeHtml()}
    `;

    bindStudioEvents(root);
  }

  function bindStudioEvents(root) {
    root.querySelectorAll('[data-rs-mode]').forEach(btn => {
      btn.onclick = () => { ui.mode = btn.dataset.rsMode; renderStudio(); };
    });
    document.getElementById('rsSyncBtn')?.addEventListener('click', () => loadResultsStudioData(false));

    // Edit & Delete buttons (both Entry and Print views)
    root.querySelectorAll('[data-rs-edit]').forEach(btn => {
      btn.onclick = () => openEditResultModal(btn.dataset.rsEdit);
    });
    root.querySelectorAll('[data-rs-del]').forEach(btn => {
      btn.onclick = () => {
        const res = st.results.find(r => String(r.id) === btn.dataset.rsDel);
        const item = res ? st.itemsById[String(res.item_id)] : null;
        deleteExistingResult(btn.dataset.rsDel, item);
      };
    });

    if (ui.mode === 'entry') {
      const sInp = document.getElementById('rsItemSearch');
      if (sInp) {
        sInp.oninput = e => {
          ui.itemSearch = e.target.value;
          renderStudio();
          const fresh = document.getElementById('rsItemSearch');
          if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
        };
      }
      document.getElementById('rsItemCatFlt')?.addEventListener('change', e => { ui.itemCatFilter = e.target.value; renderStudio(); });
      document.getElementById('rsItemStFlt')?.addEventListener('change', e => { ui.itemStatusFilter = e.target.value; renderStudio(); });
      root.querySelectorAll('[data-rs-pick]').forEach(btn => {
        btn.onclick = () => { ui.selectedItemId = btn.dataset.rsPick; renderStudio(); };
      });
      document.getElementById('rsShowAllStuChk')?.addEventListener('change', e => {
        ui.showAllCatStudents = e.target.checked;
        renderStudio();
      });

      // Jump straight to 4. Items Master Matrix for CP / P Status changes
      document.getElementById('rsGoItemsStatusBtn')?.addEventListener('click', () => {
        const itemsTab = Array.from(document.querySelectorAll('button')).find(b => /4\.\s*Items/i.test(b.textContent || ''));
        if (itemsTab) itemsTab.click();
        setTimeout(() => {
          document.getElementById('aaItemsPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 180);
      });

      // Quick Print Single Program
      document.getElementById('rsPrintSingleBtn')?.addEventListener('click', () => {
        const prevItem = ui.fltItemId;
        const prevLayout = ui.printLayout;
        ui.fltItemId = ui.selectedItemId;
        ui.printLayout = 'program';
        const { filtered } = getEnrichedAndFilteredResults();
        printFilteredResults(filtered);
        ui.fltItemId = prevItem;
        ui.printLayout = prevLayout;
      });

      // Add New Result Form
      const selItem = st.itemsById[ui.selectedItemId];
      const posSel = document.getElementById('rsNewPos');
      const grdSel = document.getElementById('rsNewGrade');
      const ptsInp = document.getElementById('rsNewPts');
      if (posSel && grdSel && ptsInp && selItem) {
        const autoCalc = () => { ptsInp.value = calculateAutoPoints(selItem, posSel.value, grdSel.value); };
        posSel.onchange = autoCalc;
        grdSel.onchange = autoCalc;
      }

      document.getElementById('rsAddResultForm')?.addEventListener('submit', async e => {
        e.preventDefault();
        const rawW = document.getElementById('rsNewWinner').value;
        if (!rawW) { notify('Please select a winner.', true); return; }

        let participantId = null;
        let teamId = null;
        if (rawW.startsWith('p:')) {
          participantId = rawW.slice(2);
          const p = st.partsById[participantId];
          teamId = p ? p.team_id : null;
        } else if (rawW.startsWith('t:')) {
          teamId = rawW.slice(2);
        }

        const btn = document.getElementById('rsAddSubmitBtn');
        btn.disabled = true;
        btn.textContent = 'Saving...';
        try {
          await saveNewResult({
            item: selItem,
            participantId,
            teamId,
            position: posSel.value,
            grade: grdSel.value,
            points: ptsInp.value
          });
          notify(`✅ Result saved for "${selItem.name}" (synced to 4. Items)!`);
        } catch (err) {
          notify('Error: ' + err.message, true);
          btn.disabled = false;
          btn.textContent = '💾 Save Result';
        }
      });
    } else {
      // Print & Multi-Filter Mode Events
      const fSearch = document.getElementById('rsFltSearch');
      if (fSearch) {
        fSearch.oninput = e => {
          ui.fltSearch = e.target.value;
          renderStudio();
          const fresh = document.getElementById('rsFltSearch');
          if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
        };
      }
      const bindSel = (id, key) => {
        document.getElementById(id)?.addEventListener('change', e => { ui[key] = e.target.value; renderStudio(); });
      };
      bindSel('rsFltStatus', 'fltStatus');
      bindSel('rsFltCat', 'fltCat');
      bindSel('rsFltTeam', 'fltTeam');
      bindSel('rsFltClass', 'fltClass');
      bindSel('rsFltStageType', 'fltStageType');
      bindSel('rsFltItemType', 'fltItemType');
      bindSel('rsFltItem', 'fltItemId');
      bindSel('rsFltPos', 'fltPos');
      bindSel('rsFltGrade', 'fltGrade');
      bindSel('rsFltTimeBasis', 'fltTimeBasis');
      bindSel('rsFltTimePreset', 'fltTimePreset');
      bindSel('rsFltDateFrom', 'fltDateFrom');
      bindSel('rsFltTimeFrom', 'fltTimeFrom');
      bindSel('rsFltDateTo', 'fltDateTo');
      bindSel('rsFltTimeTo', 'fltTimeTo');
      bindSel('rsPrintLayoutSel', 'printLayout');

      document.getElementById('rsClearFiltersBtn')?.addEventListener('click', () => {
        ui.fltSearch = ''; ui.fltStatus = ''; ui.fltCat = ''; ui.fltTeam = ''; ui.fltClass = '';
        ui.fltStageType = ''; ui.fltItemType = ''; ui.fltItemId = ''; ui.fltPos = ''; ui.fltGrade = '';
        ui.fltTimePreset = 'all'; ui.fltDateFrom = ''; ui.fltDateTo = ''; ui.fltTimeFrom = ''; ui.fltTimeTo = '';
        renderStudio();
      });

      document.getElementById('rsDoPrintBtn')?.addEventListener('click', () => {
        const { filtered } = getEnrichedAndFilteredResults();
        printFilteredResults(filtered);
      });
      document.getElementById('rsDoExcelBtn')?.addEventListener('click', () => {
        const { filtered } = getEnrichedAndFilteredResults();
        exportFilteredResultsExcel(filtered);
      });
    }
  }

  // =========================================================
  // 10. BOOTSTRAP
  // =========================================================
  function boot() {
    injectStyles();
    injectParticipantClassInput();
    loadResultsStudioData(true);
    setTimeout(() => {
      injectParticipantClassInput();
      loadResultsStudioData(true);
    }, 700);

    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (btn && /7\.\s*Results|5\.\s*Participants/i.test(btn.textContent || '')) {
        injectParticipantClassInput();
        loadResultsStudioData(true);
      }
    });

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) setTimeout(() => loadResultsStudioData(true), 450);
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();