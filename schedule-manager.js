// schedule-manager.js - Admin PDF/Excel Schedule Upload, Bulk Excel Import, Multi-Filters,
// and Team Portal Date-wise Schedule View with PDF & Excel Downloads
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
    items: [],
    participants: [],
    registrations: [],
    schedules: [],
    files: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    partsById: {},
    activeTeam: null,
    loading: false,
    teamTabActive: false
  };

  const ui = {
    date: '',
    stage: '',
    cat: '',
    stageType: '',
    status: '',
    search: '',
    myTeamOnly: false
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
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
  }

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || 'Individual'
    ).trim() || 'Individual';
  }

  async function ensureSheetJS() {
    if (window.XLSX) return window.XLSX;
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
      s.onload = resolve;
      s.onerror = () => reject(new Error('Could not load Excel library. Please check internet connection.'));
      document.head.appendChild(s);
    });
    return window.XLSX;
  }

  // Reliable binary Blob download for uploaded PDF & Excel files
  function downloadDataUrl(dataUrl, fileName) {
    try {
      const parts = String(dataUrl || '').split(',');
      if (parts.length === 2 && parts[0].includes('base64')) {
        const mimeMatch = parts[0].match(/data:([^;]+);/);
        const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
        const bin = atob(parts[1]);
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        const blob = new Blob([arr], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName || 'schedule';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 6000);
        return;
      }
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = fileName || 'schedule';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      notify('Download failed: ' + err.message, true);
    }
  }

  // =========================================================
  // 1. SMART DATE & TIME PARSERS (Chronological Date-wise Sorting)
  // =========================================================
  function normalizeDateInfo(rawDate) {
    const raw = String(rawDate || '').trim();
    if (!raw) return { key: '__tba__', label: 'Date TBA', sort: 9e15, raw: '' };

    // 1. ISO format YYYY-MM-DD
    const isoM = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (isoM) {
      const d = new Date(Number(isoM[1]), Number(isoM[2]) - 1, Number(isoM[3]));
      if (!isNaN(d.getTime())) {
        const label = d.toLocaleDateString('en-IN', {
          weekday: 'short', day: '2-digit', month: 'short', year: 'numeric'
        });
        return { key: raw, label, sort: d.getTime(), raw };
      }
    }

    // 2. DD/MM/YYYY or DD-MM-YYYY
    const dmyM = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
    if (dmyM) {
      const yr = dmyM[3].length === 2 ? 2000 + Number(dmyM[3]) : Number(dmyM[3]);
      const d = new Date(yr, Number(dmyM[2]) - 1, Number(dmyM[1]));
      if (!isNaN(d.getTime())) {
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const label = d.toLocaleDateString('en-IN', {
          weekday: 'short', day: '2-digit', month: 'short', year: 'numeric'
        });
        return { key, label, sort: d.getTime(), raw };
      }
    }

    // 3. Natural month name (e.g. "Dec 15", "15 Dec 2026", "Day 1 / Dec 15")
    const monM = raw.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:[,\s]+(\d{4}))?|\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:[,\s]+(\d{4}))?/i);
    if (monM) {
      const parseStr = monM[1]
        ? `${monM[1]} ${monM[2]}, ${monM[3] || new Date().getFullYear()}`
        : `${monM[5]} ${monM[4]}, ${monM[6] || new Date().getFullYear()}`;
      const ts = Date.parse(parseStr);
      if (!isNaN(ts)) {
        return { key: raw.toLowerCase(), label: raw, sort: ts, raw };
      }
    }

    // 4. Day N (e.g. "Day 1", "Day 2")
    const dayM = raw.match(/day\s*(\d+)/i);
    if (dayM) {
      return { key: raw.toLowerCase(), label: raw, sort: 5e15 + Number(dayM[1]), raw };
    }

    return { key: raw.toLowerCase(), label: raw, sort: 8e15, raw };
  }

  function parseTimeMinutes(rawTime) {
    const s = String(rawTime || '').trim().toLowerCase();
    if (!s) return 9999;
    const m = s.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
    if (!m) return 9999;
    let h = parseInt(m[1], 10);
    const min = m[2] ? parseInt(m[2], 10) : 0;
    const ap = m[3] ? m[3].toLowerCase() : '';
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    return h * 60 + min;
  }

  // =========================================================
  // 2. NETWORK HELPERS & AUTO-SYNC INTERCEPTOR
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
        /\/rest\/v1\/(stage_schedules|schedule_files|items|registrations)/.test(rawUrl)) {
      clearTimeout(window.__smSyncTimer);
      window.__smSyncTimer = setTimeout(() => loadScheduleData(true), 420);
    }
    return res;
  };

  // =========================================================
  // 3. STYLES (Light & Dark Mode + Tailwind Button Protection)
  // =========================================================
  function injectStyles() {
    if (document.getElementById('smManagerStyles')) return;
    const style = document.createElement('style');
    style.id = 'smManagerStyles';
    style.textContent = `
      .sm-panel {
        margin-top: 20px;
        padding: 20px;
        border-radius: 20px;
        border: 1px solid #e2e8f0;
        background: rgba(255, 255, 255, 0.97);
        box-shadow: 0 12px 30px -14px rgba(15, 23, 42, 0.08);
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      body.fest-dark .sm-panel {
        background: rgba(15, 23, 42, 0.93);
        border-color: #334155;
        color: #f8fafc;
      }
      .sm-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 14px;
      }
      .sm-title {
        margin: 0;
        font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
        font-size: 18px;
        font-weight: 900;
      }
      .sm-sub { margin: 2px 0 0; font-size: 12px; opacity: 0.74; font-weight: 500; }

      .sm-two-col {
        display: grid;
        grid-template-columns: 1.25fr 1fr;
        gap: 14px;
        margin-bottom: 16px;
      }
      @media (max-width: 900px) {
        .sm-two-col { grid-template-columns: 1fr; }
      }
      .sm-subcard {
        padding: 15px 16px;
        border-radius: 16px;
        border: 1.5px dashed #cbd5e1;
        background: #f8fafc;
      }
      body.fest-dark .sm-subcard {
        background: rgba(30, 41, 59, 0.55);
        border-color: #475569;
      }

      .sm-form-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
        gap: 9px;
        margin-top: 10px;
      }
      .sm-inp, .sm-sel {
        border: 1.5px solid #cbd5e1 !important;
        border-radius: 10px !important;
        padding: 8px 11px !important;
        font-size: 12.5px !important;
        background: #ffffff !important;
        color: #0f172a !important;
        outline: none;
        box-sizing: border-box;
      }
      body.fest-dark .sm-inp, body.fest-dark .sm-sel {
        background: #0f172a !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
      }

      html body button.sm-btn[type="button"],
      html body button.sm-btn[type="submit"] {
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
      body.fest-dark button.sm-btn[type="button"],
      body.fest-dark button.sm-btn[type="submit"] {
        background-color: #1e293b !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
        -webkit-text-fill-color: #f8fafc !important;
      }
      html body button.sm-btn.primary[type="button"],
      html body button.sm-btn.primary[type="submit"] {
        border: none !important;
        background-color: #4f46e5 !important;
        background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
        box-shadow: 0 6px 14px -4px rgba(79, 70, 229, 0.35);
      }
      html body[data-fest-wing="Sports"] button.sm-btn.primary[type="button"],
      html body[data-fest-wing="Sports"] button.sm-btn.primary[type="submit"] {
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        box-shadow: 0 6px 14px -4px rgba(5, 150, 105, 0.35);
      }
      html body button.sm-btn.pdf[type="button"] {
        border: none !important;
        background-color: #e11d48 !important;
        background-image: linear-gradient(135deg, #e11d48, #be123c) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body button.sm-btn.excel[type="button"] {
        border: none !important;
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #047857) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body button.sm-btn.danger[type="button"] {
        border: 1px solid #fecdd3 !important;
        background-color: #fff1f2 !important;
        color: #be123c !important;
        -webkit-text-fill-color: #be123c !important;
      }
      html body button.sm-btn:disabled { opacity: 0.5; cursor: not-allowed; }

      /* Date Selector Pills */
      .sm-date-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 7px;
        margin-bottom: 12px;
      }
      html body button.sm-date-pill[type="button"] {
        border: 1.5px solid #cbd5e1 !important;
        background-color: #ffffff !important;
        color: #1e293b !important;
        -webkit-text-fill-color: #1e293b !important;
        padding: 6px 13px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 800;
        cursor: pointer;
      }
      body.fest-dark button.sm-date-pill[type="button"] {
        background-color: #1e293b !important;
        border-color: #475569 !important;
        color: #e2e8f0 !important;
        -webkit-text-fill-color: #e2e8f0 !important;
      }
      html body button.sm-date-pill.active[type="button"] {
        background-color: #4f46e5 !important;
        background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
        border-color: transparent !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body[data-fest-wing="Sports"] button.sm-date-pill.active[type="button"] {
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #0d9488) !important;
      }

      /* Filter Bar */
      .sm-filters {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        padding: 12px 14px;
        border-radius: 14px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        margin-bottom: 16px;
        align-items: center;
      }
      body.fest-dark .sm-filters {
        background: rgba(30, 41, 59, 0.55);
        border-color: #334155;
      }

      /* Uploaded Schedule Files Grid */
      .sm-files-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
        gap: 11px;
        margin-top: 10px;
      }
      .sm-file-card {
        padding: 13px 14px;
        border-radius: 14px;
        border: 1.5px solid #e2e8f0;
        background: #ffffff;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      body.fest-dark .sm-file-card {
        background: #1e293b;
        border-color: #334155;
      }

      /* Date Group Section */
      .sm-date-group {
        margin-bottom: 18px;
        border: 1.5px solid #e2e8f0;
        border-radius: 16px;
        overflow: hidden;
        background: #ffffff;
      }
      body.fest-dark .sm-date-group {
        background: #0f172a;
        border-color: #334155;
      }
      .sm-date-banner {
        padding: 11px 16px;
        background: linear-gradient(90deg, #eef2ff, #f8fafc);
        border-bottom: 1px solid #e2e8f0;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      body[data-fest-wing="Sports"] .sm-date-banner {
        background: linear-gradient(90deg, #ecfdf5, #f8fafc);
      }
      body.fest-dark .sm-date-banner {
        background: linear-gradient(90deg, rgba(49, 46, 129, 0.45), rgba(15, 23, 42, 0.9));
        border-color: #334155;
      }
      body.fest-dark[data-fest-wing="Sports"] .sm-date-banner {
        background: linear-gradient(90deg, rgba(6, 78, 59, 0.45), rgba(15, 23, 42, 0.9));
      }

      .sm-table-wrap { width: 100%; overflow-x: auto; }
      .sm-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
      .sm-table th {
        background: #f8fafc;
        padding: 9px 12px;
        text-align: left;
        font-size: 11px;
        font-weight: 800;
        text-transform: uppercase;
        border-bottom: 1px solid #e2e8f0;
        white-space: nowrap;
      }
      .sm-table td {
        padding: 10px 12px;
        border-bottom: 1px solid #f1f5f9;
        vertical-align: middle;
      }
      body.fest-dark .sm-table th { background: #1e293b; border-color: #334155; }
      body.fest-dark .sm-table td { border-color: rgba(51, 65, 85, 0.5); }

      .sm-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 8px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 800;
        white-space: nowrap;
      }
      .sm-b-pdf { background: #ffe4e6; color: #be123c; }
      .sm-b-xls { background: #dcfce7; color: #166534; }
      .sm-b-live { background: #fee2e2; color: #b91c1c; }
      .sm-b-up { background: #dbeafe; color: #1d4ed8; }
      .sm-b-done { background: #dcfce7; color: #166534; }
      .sm-b-amber { background: #fef3c7; color: #92400e; }
      .sm-b-slate { background: #f1f5f9; color: #475569; }
      body.fest-dark .sm-b-slate { background: #1e293b; color: #cbd5e1; }

      /* Bulk Import Preview Modal */
      .sm-modal-bg {
        position: fixed;
        inset: 0;
        z-index: 10110;
        background: rgba(2, 6, 23, 0.76);
        backdrop-filter: blur(6px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 14px;
        font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      }
      .sm-modal-box {
        background: #ffffff;
        color: #0f172a;
        width: 100%;
        max-width: 860px;
        max-height: 90vh;
        display: flex;
        flex-direction: column;
        border-radius: 20px;
        overflow: hidden;
        box-shadow: 0 28px 64px rgba(0, 0, 0, 0.48);
      }
      body.fest-dark .sm-modal-box {
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
      }
    `;
    document.head.appendChild(style);
  }

  // =========================================================
  // 4. DATA LOADER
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

  async function loadScheduleData(silent = false) {
    if (st.loading) return;
    st.loading = true;
    try {
      const [festArr, teams, cats, items, parts, regs, scheds, files] = await Promise.all([
        restGet('fest_settings?select=*&limit=1'),
        restGet('teams?select=*&order=name.asc'),
        restGet('categories?select=*&order=name.asc'),
        restGet(`items?select=*&wing=eq.${activeWing}&order=name.asc`),
        restGet('participants?select=*&order=chest_no.asc'),
        restGet(`registrations?select=id,item_id,participant_id,team_id,wing&wing=eq.${activeWing}`),
        restGet(`stage_schedules?select=*&wing=eq.${activeWing}`),
        restGet(`schedule_files?select=*&wing=eq.${activeWing}&order=created_at.desc`)
      ]);

      st.fest = (Array.isArray(festArr) && festArr[0]) || null;
      st.teams = Array.isArray(teams) ? teams : [];
      st.categories = Array.isArray(cats) ? cats : [];
      st.items = Array.isArray(items) ? items : [];
      st.participants = Array.isArray(parts) ? parts : [];
      st.registrations = Array.isArray(regs) ? regs : [];
      st.schedules = Array.isArray(scheds) ? scheds : [];
      st.files = Array.isArray(files) ? files : [];

      st.teamsById = {};
      st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });
      st.catsById = {};
      st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
      st.itemsById = {};
      st.items.forEach(it => { st.itemsById[String(it.id)] = it; });
      st.partsById = {};
      st.participants.forEach(p => { st.partsById[String(p.id)] = p; });

      if (isTeamPortal) {
        st.activeTeam = detectActiveTeam();
        ensureTeamSidebarNav();
        if (st.teamTabActive) renderTeamScheduleView();
      }
      if (isAdmin) {
        renderAdminScheduleManager();
      }
    } catch (_) {
    } finally {
      st.loading = false;
    }
  }

  // =========================================================
  // 5. ENRICH, FILTER & GROUP SCHEDULES BY DATE
  // =========================================================
  function getEnrichedSchedules() {
    const teamId = st.activeTeam ? String(st.activeTeam.id) : '';

    return st.schedules.map(s => {
      const item = st.itemsById[String(s.item_id)] || null;
      const cat = item ? st.catsById[String(item.category_id)] : null;
      const dInfo = normalizeDateInfo(s.date);
      const tMin = parseTimeMinutes(s.time);
      const itemRegs = st.registrations.filter(r => String(r.item_id) === String(s.item_id));
      const myTeamRegs = teamId
        ? itemRegs.filter(r => {
            const p = st.partsById[String(r.participant_id)];
            return String(r.team_id || (p && p.team_id) || '') === teamId;
          })
        : [];
      const myCandidates = myTeamRegs.map(r => {
        const p = st.partsById[String(r.participant_id)];
        return p ? `${p.name} (#${getStudentCode(p)})` : (st.activeTeam ? st.activeTeam.name : '');
      }).filter(Boolean);

      return {
        sched: s,
        item,
        cat,
        dateInfo: dInfo,
        timeMin: tMin,
        stage: String(s.stage || '').trim() || 'Main Stage',
        status: String(s.status || 'Upcoming').trim(),
        stageType: item && item.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage',
        totalEntries: itemRegs.length,
        myCandidates
      };
    });
  }

  function getFilteredAndGroupedSchedules() {
    const all = getEnrichedSchedules();

    // Collect distinct dates & stages for filter dropdowns/pills
    const dateMap = new Map();
    const stageSet = new Set();
    all.forEach(r => {
      if (!dateMap.has(r.dateInfo.key)) dateMap.set(r.dateInfo.key, r.dateInfo);
      stageSet.add(r.stage);
    });
    // Also include dates from uploaded PDF/Excel files so date pills cover uploaded files too!
    st.files.forEach(f => {
      if (f.schedule_date) {
        const dInfo = normalizeDateInfo(f.schedule_date);
        if (!dateMap.has(dInfo.key)) dateMap.set(dInfo.key, dInfo);
      }
    });

    const dates = Array.from(dateMap.values()).sort((a, b) => a.sort - b.sort);
    const stages = Array.from(stageSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    const q = ui.search.trim().toLowerCase();
    const filtered = all.filter(r => {
      if (ui.date && r.dateInfo.key !== ui.date) return false;
      if (ui.stage && r.stage !== ui.stage) return false;
      if (ui.cat && (!r.item || String(r.item.category_id) !== ui.cat)) return false;
      if (!isSports && ui.stageType && r.stageType !== ui.stageType) return false;
      if (ui.status && r.status.toLowerCase() !== ui.status.toLowerCase()) return false;
      if (isTeamPortal && ui.myTeamOnly && r.myCandidates.length === 0) return false;
      if (q) {
        const hay = `${r.item ? (r.item.item_code || '') + ' ' + r.item.name : ''} ${r.cat ? r.cat.name : ''} ${r.stage} ${r.dateInfo.label} ${r.sched.time || ''} ${r.myCandidates.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Sort chronologically by Date, then Time, then Stage
    filtered.sort((a, b) =>
      a.dateInfo.sort - b.dateInfo.sort ||
      a.timeMin - b.timeMin ||
      a.stage.localeCompare(b.stage, undefined, { numeric: true })
    );

    // Group by Date
    const groupsMap = new Map();
    filtered.forEach(r => {
      if (!groupsMap.has(r.dateInfo.key)) {
        groupsMap.set(r.dateInfo.key, { dateInfo: r.dateInfo, rows: [] });
      }
      groupsMap.get(r.dateInfo.key).rows.push(r);
    });
    const groups = Array.from(groupsMap.values());

    // Filter uploaded official files by date & search as well
    const filteredFiles = st.files
      .map(f => ({ file: f, dateInfo: normalizeDateInfo(f.schedule_date) }))
      .filter(x => {
        if (ui.date && x.file.schedule_date && x.dateInfo.key !== ui.date) return false;
        if (q) {
          const hay = `${x.file.title} ${x.file.file_name} ${x.file.schedule_date} ${x.file.notes} ${x.file.category_tag}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.dateInfo.sort - b.dateInfo.sort);

    return { dates, stages, filtered, groups, filteredFiles };
  }

  // =========================================================
  // 6. GENERATED EXCEL (.xlsx) & PRINT-READY PDF EXPORTS
  // =========================================================
  async function exportScheduleExcel(rows, teamMode) {
    if (!rows.length) {
      notify('No scheduled programs in the current filter to export.', true);
      return;
    }
    try {
      const XLSX = await ensureSheetJS();
      const sheetRows = rows.map((r, i) => {
        const base = {
          'Sl.No': i + 1,
          'Date': r.dateInfo.label,
          'Time': r.sched.time || 'TBA',
          'Stage / Hall': r.stage,
          'Code': (r.item && r.item.item_code) || '',
          'Program': r.item ? r.item.name : 'Program',
          'Category': r.cat ? r.cat.name : '',
          'Type': getItemType(r.item),
          'Stage / Non-Stage': r.stageType,
          'Status': r.status
        };
        if (teamMode && st.activeTeam) {
          base[`${st.activeTeam.name} Candidates`] = r.myCandidates.join(', ') || '—';
        } else {
          base['Total Entries'] = r.totalEntries;
        }
        return base;
      });

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(sheetRows);
      ws['!cols'] = [
        { wch: 7 }, { wch: 18 }, { wch: 12 }, { wch: 16 }, { wch: 10 },
        { wch: 26 }, { wch: 16 }, { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 30 }
      ];
      XLSX.utils.book_append_sheet(wb, ws, `${activeWing}_Schedule`);
      const prefix = teamMode && st.activeTeam ? `${st.activeTeam.code || st.activeTeam.name}_` : '';
      XLSX.writeFile(wb, `${prefix}${activeWing}_Schedule_${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify('✅ Schedule Excel (.xlsx) downloaded!');
    } catch (err) {
      notify('Excel export error: ' + err.message, true);
    }
  }

  function exportSchedulePDF(groups, teamMode) {
    if (!groups.length) {
      notify('No scheduled programs in the current filter to export as PDF.', true);
      return;
    }

    const f = st.fest || {};
    const festName = isSports
      ? (f.sports_name || f.name || 'Sports Meet')
      : (f.name || 'Arts Fest');
    const festSub = [
      isSports ? (f.sports_venue || f.venue) : f.venue,
      isSports ? (f.sports_year || f.year) : f.year
    ].filter(Boolean).join(' • ');
    const logo = isSports ? (f.sports_logo || '') : (f.arts_logo || '');
    const accent = isSports ? '#065f46' : '#312e81';
    const teamTag = teamMode && st.activeTeam
      ? `Team: ${st.activeTeam.name} (${st.activeTeam.code || ''})${ui.myTeamOnly ? ' — Registered Events Only' : ''}`
      : 'Official Master Stage Schedule';

    const w = window.open('', '_blank');
    if (!w) {
      notify('Please allow pop-ups in your browser to download/print the PDF.', true);
      return;
    }

    w.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>${esc(festName)} — ${activeWing} Schedule</title>
        <style>
          @page { size: A4 portrait; margin: 14mm; }
          body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; padding: 0; }
          .hdr { text-align: center; border-bottom: 3px solid ${accent}; padding-bottom: 12px; margin-bottom: 16px; }
          .hdr img { height: 64px; max-width: 160px; object-fit: contain; display: block; margin: 0 auto 6px; }
          .hdr h1 { margin: 0; font-size: 22px; color: ${accent}; text-transform: uppercase; letter-spacing: 0.5px; }
          .hdr p { margin: 3px 0 0; font-size: 12px; color: #475569; font-weight: 600; }
          .pill { display: inline-block; margin-top: 7px; padding: 4px 12px; border-radius: 999px; background: ${accent}; color: #fff; font-size: 11.5px; font-weight: 800; }
          .day-box { margin-bottom: 18px; page-break-inside: avoid; }
          .day-hdr { background: ${accent}; color: #fff; padding: 7px 12px; border-radius: 8px 8px 0 0; font-size: 13px; font-weight: 800; display: flex; justify-content: space-between; }
          table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
          th, td { border: 1px solid #cbd5e1; padding: 7px 9px; text-align: left; vertical-align: top; }
          th { background: #f1f5f9; font-size: 10.5px; text-transform: uppercase; }
          .foot { margin-top: 14px; font-size: 10px; color: #64748b; text-align: right; }
        </style>
      </head>
      <body>
        <div class="hdr">
          ${logo ? `<img src="${logo}" alt="Logo" />` : ''}
          <h1>${esc(festName)}</h1>
          ${festSub ? `<p>${esc(festSub)}</p>` : ''}
          <div class="pill">${wingIcon} ${activeWing} Program Schedule • ${esc(teamTag)}</div>
        </div>

        ${groups.map(g => `
          <div class="day-box">
            <div class="day-hdr">
              <span>📅 ${esc(g.dateInfo.label)}</span>
              <span>${g.rows.length} Program${g.rows.length > 1 ? 's' : ''}</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th style="width:12%;">Time</th>
                  <th style="width:15%;">Stage / Hall</th>
                  <th style="width:27%;">Program</th>
                  <th style="width:14%;">Category</th>
                  <th style="width:11%;">Status</th>
                  <th style="width:21%;">${teamMode && st.activeTeam ? esc(st.activeTeam.name) + ' Candidates' : 'Entries'}</th>
                </tr>
              </thead>
              <tbody>
                ${g.rows.map(r => `
                  <tr>
                    <td><strong>${esc(r.sched.time || 'TBA')}</strong></td>
                    <td>${esc(r.stage)}</td>
                    <td>
                      ${r.item && r.item.item_code ? `<strong>[${esc(r.item.item_code)}]</strong> ` : ''}
                      <strong>${esc(r.item ? r.item.name : 'Program')}</strong>
                      <div style="font-size:10px;color:#475569;">${esc(getItemType(r.item))}${!isSports ? ' • ' + r.stageType : ''}</div>
                    </td>
                    <td>${esc(r.cat ? r.cat.name : '—')}</td>
                    <td>${esc(r.status)}</td>
                    <td>${teamMode && st.activeTeam
                      ? (r.myCandidates.length ? esc(r.myCandidates.join(', ')) : '<span style="color:#94a3b8;">—</span>')
                      : `${r.totalEntries} registered`}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `).join('')}

        <div class="foot">Generated on ${new Date().toLocaleString('en-IN')} • Save as PDF from the Print dialog</div>
        <script>window.onload=function(){setTimeout(function(){window.print();},350);}<\/script>
      </body>
      </html>
    `);
    w.document.close();
  }

  // =========================================================
  // 7. ADMIN BULK EXCEL IMPORT TO LIVE SCHEDULE
  // =========================================================
  async function downloadSampleScheduleExcel() {
    try {
      const XLSX = await ensureSheetJS();
      const i1 = st.items[0];
      const i2 = st.items[1] || i1;
      const today = new Date().toISOString().slice(0, 10);

      const sample = [
        {
          'Item Code': (i1 && i1.item_code) || 'A101',
          'Item Name': (i1 && i1.name) || 'Mappilappattu',
          'Category': (i1 && st.catsById[String(i1.category_id)]?.name) || 'Sub-Junior',
          'Stage / Hall': 'Stage 1',
          'Date': today,
          'Time': '09:30 AM',
          'Status': 'Upcoming'
        },
        {
          'Item Code': (i2 && i2.item_code) || 'A102',
          'Item Name': (i2 && i2.name) || 'Essay Writing',
          'Category': (i2 && st.catsById[String(i2.category_id)]?.name) || 'Sub-Junior',
          'Stage / Hall': 'Hall 2',
          'Date': today,
          'Time': '11:00 AM',
          'Status': 'Upcoming'
        }
      ];

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(sample);
      ws['!cols'] = [{ wch: 12 }, { wch: 24 }, { wch: 18 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 12 }];
      XLSX.utils.book_append_sheet(wb, ws, `${activeWing}_Schedule`);

      const validItems = st.items.length
        ? st.items.map(it => ({
            'Item Code': it.item_code || '',
            'Item Name': it.name,
            'Category': st.catsById[String(it.category_id)]?.name || ''
          }))
        : [{ 'Item Code': '', 'Item Name': 'Add items in 4. Items first', 'Category': '' }];
      const ws2 = XLSX.utils.json_to_sheet(validItems);
      ws2['!cols'] = [{ wch: 12 }, { wch: 28 }, { wch: 20 }];
      XLSX.utils.book_append_sheet(wb, ws2, 'Valid_Items');

      XLSX.writeFile(wb, `${activeWing}_Schedule_Template.xlsx`);
      notify('✅ Sample Schedule Excel downloaded!');
    } catch (err) {
      notify('Error: ' + err.message, true);
    }
  }

  function matchItemFromRow(codeRaw, nameRaw, catRaw) {
    const code = String(codeRaw || '').trim().toLowerCase();
    const name = String(nameRaw || '').trim().toLowerCase();
    const cat = String(catRaw || '').trim().toLowerCase();

    if (code) {
      const byCode = st.items.find(it => String(it.item_code || '').trim().toLowerCase() === code);
      if (byCode) return byCode;
    }
    if (name && cat) {
      const exactBoth = st.items.find(it => {
        const c = st.catsById[String(it.category_id)];
        const cMatch = c && (String(c.name || '').trim().toLowerCase() === cat || String(c.code || '').trim().toLowerCase() === cat);
        return String(it.name || '').trim().toLowerCase() === name && cMatch;
      });
      if (exactBoth) return exactBoth;
    }
    if (name) {
      return st.items.find(it => String(it.name || '').trim().toLowerCase() === name) || null;
    }
    return null;
  }

  function extractCol(obj, patterns) {
    const keys = Object.keys(obj);
    for (const pat of patterns) {
      const k = keys.find(key => pat.test(String(key).trim()));
      if (k !== undefined && obj[k] !== undefined && String(obj[k]).trim() !== '') return obj[k];
    }
    return '';
  }

  function formatExcelDateCell(val) {
    if (typeof val === 'number' && val > 20000 && val < 80000) {
      const d = new Date(Math.round((val - 25569) * 86400 * 1000));
      if (!isNaN(d.getTime())) {
        return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
      }
    }
    return String(val || '').trim();
  }

  function formatExcelTimeCell(val) {
    if (typeof val === 'number' && val >= 0 && val < 1) {
      const totalMin = Math.round(val * 24 * 60);
      let h = Math.floor(totalMin / 60) % 24;
      const m = totalMin % 60;
      const ap = h >= 12 ? 'PM' : 'AM';
      h = h % 12 || 12;
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ap}`;
    }
    return String(val || '').trim();
  }

  async function handleAdminBulkExcelImport(file) {
    if (!file) return;
    try {
      const XLSX = await ensureSheetJS();
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
      if (!rows.length) { notify('No rows found in the Excel file.', true); return; }

      const parsed = rows.map((r, idx) => {
        const code = extractCol(r, [/^(item[\s_-]*code|code)$/i, /code/i]);
        const name = extractCol(r, [/^(item[\s_-]*name|program[\s_-]*name|program|item|name)$/i, /item|program/i]);
        const cat = extractCol(r, [/^(category|cat|section)$/i, /cat/i]);
        const stage = String(extractCol(r, [/^(stage[\s\/_-]*hall|stage|hall|venue|ground)$/i, /stage|hall|ground/i]) || 'Stage 1').trim();
        const date = formatExcelDateCell(extractCol(r, [/^(date|schedule[\s_-]*date|day)$/i, /date|day/i]));
        const time = formatExcelTimeCell(extractCol(r, [/^(time|start[\s_-]*time|slot)$/i, /time/i]));
        const rawSt = String(extractCol(r, [/^(status|live[\s_-]*status)$/i, /status/i]) || 'Upcoming').trim();
        const status = /ongoing|live/i.test(rawSt) ? 'Ongoing' : (/completed|done/i.test(rawSt) ? 'Completed' : 'Upcoming');

        const item = matchItemFromRow(code, name, cat);
        return {
          rowNo: idx + 1,
          item,
          rawName: String(name || code || '—'),
          stage,
          date,
          time,
          status,
          ok: Boolean(item)
        };
      });

      const valid = parsed.filter(x => x.ok);
      openBulkPreviewModal(parsed, valid, file);
    } catch (err) {
      notify('Could not read Excel file: ' + err.message, true);
    }
  }

  function openBulkPreviewModal(parsed, valid, sourceFile) {
    document.getElementById('smBulkModal')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'smBulkModal';
    wrap.className = 'sm-modal-bg';
    wrap.innerHTML = `
      <div class="sm-modal-box">
        <div style="padding:16px 20px;border-bottom:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;">
          <div>
            <h3 style="margin:0;font-size:17px;font-weight:900;">📊 Schedule Excel Import Preview (${activeWing})</h3>
            <p style="margin:2px 0 0;font-size:12px;opacity:0.75;">
              Ready to import: <strong>${valid.length}</strong> of ${parsed.length} rows (${parsed.length - valid.length} unmatched)
            </p>
          </div>
          <button type="button" id="smBulkCloseX" style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div style="padding:14px 20px;overflow-y:auto;flex:1;">
          <div class="sm-table-wrap" style="border:1px solid #e2e8f0;border-radius:12px;">
            <table class="sm-table">
              <thead>
                <tr><th>#</th><th>Program</th><th>Stage</th><th>Date</th><th>Time</th><th>Status</th><th>Match</th></tr>
              </thead>
              <tbody>
                ${parsed.map(r => `
                  <tr>
                    <td>${r.rowNo}</td>
                    <td style="font-weight:700;">${esc(r.item ? r.item.name : r.rawName)}</td>
                    <td>${esc(r.stage)}</td>
                    <td>${esc(r.date || '—')}</td>
                    <td>${esc(r.time || '—')}</td>
                    <td>${esc(r.status)}</td>
                    <td>${r.ok
                      ? `<span class="sm-badge sm-b-done">✅ Ready</span>`
                      : `<span class="sm-badge sm-b-live">❌ Item Not Found</span>`}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div style="padding:14px 20px;border-top:1px solid #e2e8f0;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;cursor:pointer;">
            <input id="smAlsoSaveFileChk" type="checkbox" checked style="width:15px;height:15px;" />
            Also save this Excel file for Teams to download
          </label>
          <div style="display:flex;gap:8px;">
            <button type="button" id="smBulkCancel" class="sm-btn">Cancel</button>
            <button type="button" id="smBulkConfirm" class="sm-btn primary" ${valid.length === 0 ? 'disabled' : ''}>
              🚀 Import ${valid.length} Schedule Slots
            </button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);

    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('smBulkCloseX').onclick = () => wrap.remove();
    document.getElementById('smBulkCancel').onclick = () => wrap.remove();

    document.getElementById('smBulkConfirm').onclick = async function () {
      this.disabled = true;
      this.textContent = 'Importing...';
      try {
        const records = valid.map(r => ({
          item_id: r.item.id,
          stage: r.stage,
          date: r.date,
          time: r.time,
          status: r.status,
          wing: activeWing
        }));
        const { error } = await db.from('stage_schedules').insert(records);
        if (error) throw error;

        if (document.getElementById('smAlsoSaveFileChk')?.checked && sourceFile) {
          await uploadScheduleFileToDb(sourceFile, sourceFile.name.replace(/\.[^.]+$/, ''), valid[0]?.date || '', 'Imported Master Schedule');
        }

        wrap.remove();
        notify(`✅ Imported ${records.length} ${activeWing} schedule slots!`);
        await loadScheduleData(true);
        if (typeof window.loadSchedules === 'function') {
          try { await window.loadSchedules(); } catch (_) {}
        }
      } catch (err) {
        notify('Import error: ' + err.message, true);
        this.disabled = false;
        this.textContent = `🚀 Import ${valid.length} Schedule Slots`;
      }
    };
  }

  // =========================================================
  // 8. ADMIN FILE UPLOAD (PDF & EXCEL) TO SUPABASE
  // =========================================================
  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(file);
    });
  }

  async function uploadScheduleFileToDb(file, title, schedDate, notes) {
    if (!file) throw new Error('Please choose a PDF or Excel file.');
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const isPdf = ext === 'pdf' || file.type === 'application/pdf';
    const isExcel = ['xlsx', 'xls', 'csv'].includes(ext) || /spreadsheet|excel|csv/i.test(file.type || '');

    if (!isPdf && !isExcel) {
      throw new Error('Only PDF (.pdf) and Excel (.xlsx, .xls, .csv) files are supported.');
    }
    if (file.size > 4.5 * 1024 * 1024) {
      throw new Error('File is larger than 4.5 MB. Please compress the PDF/Excel file slightly and try again.');
    }

    const dataUrl = await readFileAsDataUrl(file);
    const payload = {
      wing: activeWing,
      title: String(title || '').trim() || file.name,
      schedule_date: String(schedDate || '').trim(),
      file_type: isPdf ? 'PDF' : 'EXCEL',
      file_name: file.name,
      mime_type: file.type || (isPdf ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
      file_data: dataUrl,
      notes: String(notes || '').trim()
    };

    const { error } = await db.from('schedule_files').insert(payload);
    if (error) throw error;
  }

  // =========================================================
  // 9. SHARED RENDERERS (UPLOADED FILES + DATE-WISE TABLE + FILTERS)
  // =========================================================
  function renderUploadedFilesSection(filteredFiles, allowDelete) {
    if (!filteredFiles.length && !allowDelete) return '';
    return `
      <div style="margin-bottom:18px;padding:14px 16px;border-radius:16px;border:1.5px solid #c7d2fe;background:rgba(238,242,255,0.35);">
        <div style="font-size:14px;font-weight:900;margin-bottom:4px;">
          📂 Official Schedule Downloads — PDF &amp; Excel (${filteredFiles.length})
        </div>
        <div style="font-size:11.5px;opacity:0.75;margin-bottom:8px;">
          Official ${activeWing} schedule documents uploaded by Admin
        </div>

        ${filteredFiles.length === 0
          ? `<div style="font-size:12px;opacity:0.7;padding:8px 0;">No PDF or Excel schedule files uploaded yet for ${activeWing}.</div>`
          : `<div class="sm-files-grid">
              ${filteredFiles.map(({ file, dateInfo }) => {
                const isPdf = file.file_type === 'PDF';
                return `
                  <div class="sm-file-card">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                      <span class="sm-badge ${isPdf ? 'sm-b-pdf' : 'sm-b-xls'}">${isPdf ? '📄 PDF' : '📊 EXCEL'}</span>
                      ${file.schedule_date ? `<span class="sm-badge sm-b-slate">📅 ${esc(dateInfo.label)}</span>` : ''}
                    </div>
                    <div style="font-weight:800;font-size:13.5px;line-height:1.3;">${esc(file.title)}</div>
                    ${file.notes ? `<div style="font-size:11.5px;opacity:0.75;">${esc(file.notes)}</div>` : ''}
                    <div style="font-size:10.5px;opacity:0.6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(file.file_name)}</div>
                    <div style="display:flex;gap:7px;margin-top:auto;padding-top:4px;">
                      <button type="button" class="sm-btn ${isPdf ? 'pdf' : 'excel'}" style="flex:1;" data-dl-file="${esc(file.id)}">
                        ⬇️ Download ${isPdf ? 'PDF' : 'Excel'}
                      </button>
                      ${allowDelete ? `<button type="button" class="sm-btn danger" data-del-file="${esc(file.id)}">🗑️</button>` : ''}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>`
        }
      </div>
    `;
  }

  function renderFilterControlsHtml(dates, stages, teamMode) {
    return `
      ${dates.length > 0 ? `
        <div class="sm-date-pills">
          <button type="button" class="sm-date-pill ${!ui.date ? 'active' : ''}" data-sm-date="">📅 All Dates (${st.schedules.length})</button>
          ${dates.map(d => `
            <button type="button" class="sm-date-pill ${ui.date === d.key ? 'active' : ''}" data-sm-date="${esc(d.key)}">
              📅 ${esc(d.label)}
            </button>
          `).join('')}
        </div>
      ` : ''}

      <div class="sm-filters">
        <input id="smSearchInp" class="sm-inp" type="text" value="${esc(ui.search)}"
          placeholder="${teamMode ? 'Search program, stage, date, or your candidate...' : 'Search program code, name, stage, or date...'}"
          style="flex:1;min-width:190px;" />

        <select id="smStageSel" class="sm-sel">
          <option value="">All Stages / Halls</option>
          ${stages.map(sg => `<option value="${esc(sg)}" ${ui.stage === sg ? 'selected' : ''}>📍 ${esc(sg)}</option>`).join('')}
        </select>

        <select id="smCatSel" class="sm-sel">
          <option value="">All Categories</option>
          ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.cat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>

        ${!isSports ? `
          <select id="smStageTypeSel" class="sm-sel">
            <option value="">Stage &amp; Non-Stage</option>
            <option value="Stage" ${ui.stageType === 'Stage' ? 'selected' : ''}>🎭 Stage Only</option>
            <option value="Non-Stage" ${ui.stageType === 'Non-Stage' ? 'selected' : ''}>✍️ Non-Stage Only</option>
          </select>
        ` : ''}

        <select id="smStatusSel" class="sm-sel">
          <option value="">All Status</option>
          <option value="Ongoing" ${ui.status === 'Ongoing' ? 'selected' : ''}>🔴 Ongoing</option>
          <option value="Upcoming" ${ui.status === 'Upcoming' ? 'selected' : ''}>📅 Upcoming</option>
          <option value="Completed" ${ui.status === 'Completed' ? 'selected' : ''}>✅ Completed</option>
        </select>

        ${teamMode ? `
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:800;cursor:pointer;padding:4px 8px;border-radius:9px;background:rgba(79,70,229,0.10);">
            <input id="smMyTeamChk" type="checkbox" ${ui.myTeamOnly ? 'checked' : ''} style="width:15px;height:15px;accent-color:#4f46e5;" />
            ⭐ My Team Events Only
          </label>
        ` : ''}
      </div>
    `;
  }

  function renderDateGroupedTablesHtml(groups, isAdminMode) {
    if (!groups.length) {
      return `
        <div style="text-align:center;padding:34px 14px;border:1.5px dashed #cbd5e1;border-radius:16px;opacity:0.75;font-size:13px;">
          No ${activeWing} schedules match this filter.
        </div>
      `;
    }

    return groups.map(g => `
      <div class="sm-date-group">
        <div class="sm-date-banner">
          <div style="font-size:14.5px;font-weight:900;">📅 ${esc(g.dateInfo.label)}</div>
          <span class="sm-badge sm-b-up">${g.rows.length} Program${g.rows.length > 1 ? 's' : ''}</span>
        </div>
        <div class="sm-table-wrap">
          <table class="sm-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Stage / Hall</th>
                <th>Program &amp; Category</th>
                <th>Status</th>
                <th>${isAdminMode ? 'Entries / Action' : (st.activeTeam ? esc(st.activeTeam.name) + ' Candidates' : 'Candidates')}</th>
              </tr>
            </thead>
            <tbody>
              ${g.rows.map(r => {
                const stLow = r.status.toLowerCase();
                const stCls = stLow === 'ongoing' ? 'sm-b-live' : (stLow === 'completed' ? 'sm-b-done' : 'sm-b-up');
                const stIcon = stLow === 'ongoing' ? '🔴' : (stLow === 'completed' ? '✅' : '📅');
                return `
                  <tr>
                    <td style="font-weight:900;white-space:nowrap;">🕒 ${esc(r.sched.time || 'TBA')}</td>
                    <td style="font-weight:700;white-space:nowrap;">📍 ${esc(r.stage)}</td>
                    <td>
                      <div style="font-weight:800;font-size:13.5px;">
                        ${r.item && r.item.item_code ? `<span class="sm-badge sm-b-slate" style="margin-right:5px;">${esc(r.item.item_code)}</span>` : ''}
                        ${esc(r.item ? r.item.name : 'Competition Item')}
                      </div>
                      <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;">
                        ${r.cat ? `<span class="sm-badge sm-b-slate">${esc(r.cat.name)}</span>` : ''}
                        <span class="sm-badge sm-b-amber">${esc(getItemType(r.item))}</span>
                        ${!isSports ? `<span class="sm-badge sm-b-slate">${r.stageType === 'Non-Stage' ? '✍️ Non-Stage' : '🎭 Stage'}</span>` : ''}
                      </div>
                    </td>
                    <td>
                      ${isAdminMode
                        ? `<select class="sm-sel" style="padding:5px 8px!important;font-size:11.5px!important;font-weight:800;" data-sm-edit-st="${esc(r.sched.id)}">
                             <option value="Upcoming" ${stLow === 'upcoming' ? 'selected' : ''}>📅 Upcoming</option>
                             <option value="Ongoing" ${stLow === 'ongoing' ? 'selected' : ''}>🔴 Ongoing</option>
                             <option value="Completed" ${stLow === 'completed' ? 'selected' : ''}>✅ Completed</option>
                           </select>`
                        : `<span class="sm-badge ${stCls}">${stIcon} ${esc(r.status)}</span>`
                      }
                    </td>
                    <td>
                      ${isAdminMode
                        ? `<div style="display:flex;align-items:center;gap:8px;">
                             <span class="sm-badge sm-b-slate">👥 ${r.totalEntries}</span>
                             <button type="button" class="sm-btn danger" style="padding:4px 9px;font-size:11px;" data-sm-del-slot="${esc(r.sched.id)}">Delete</button>
                           </div>`
                        : (r.myCandidates.length > 0
                            ? `<div style="display:flex;flex-wrap:wrap;gap:4px;">
                                 ${r.myCandidates.map(c => `<span class="sm-badge sm-b-done">👤 ${esc(c)}</span>`).join('')}
                               </div>`
                            : `<span style="font-size:11.5px;opacity:0.55;">No candidate registered</span>`)
                      }
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `).join('');
  }

  function bindCommonFilterAndDownloadEvents(container, filtered, groups, teamMode, rerender) {
    container.querySelectorAll('[data-sm-date]').forEach(btn => {
      btn.onclick = () => { ui.date = btn.dataset.smDate; rerender(); };
    });

    const sInp = container.querySelector('#smSearchInp');
    if (sInp) {
      sInp.oninput = e => {
        ui.search = e.target.value;
        rerender();
        const fresh = container.querySelector('#smSearchInp');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }
    container.querySelector('#smStageSel')?.addEventListener('change', e => { ui.stage = e.target.value; rerender(); });
    container.querySelector('#smCatSel')?.addEventListener('change', e => { ui.cat = e.target.value; rerender(); });
    container.querySelector('#smStageTypeSel')?.addEventListener('change', e => { ui.stageType = e.target.value; rerender(); });
    container.querySelector('#smStatusSel')?.addEventListener('change', e => { ui.status = e.target.value; rerender(); });
    container.querySelector('#smMyTeamChk')?.addEventListener('change', e => { ui.myTeamOnly = e.target.checked; rerender(); });

    container.querySelector('[data-sm-exp-pdf]')?.addEventListener('click', () => exportSchedulePDF(groups, teamMode));
    container.querySelector('[data-sm-exp-xls]')?.addEventListener('click', () => exportScheduleExcel(filtered, teamMode));
    container.querySelector('[data-sm-sync]')?.addEventListener('click', () => loadScheduleData(false));

    container.querySelectorAll('[data-dl-file]').forEach(btn => {
      btn.onclick = () => {
        const f = st.files.find(x => String(x.id) === btn.dataset.dlFile);
        if (f) downloadDataUrl(f.file_data, f.file_name || `${f.title}.${f.file_type === 'PDF' ? 'pdf' : 'xlsx'}`);
      };
    });
  }

  // =========================================================
  // 10. PART A: ADMIN SCHEDULE PANEL (Upload PDF/Excel + Bulk Import + Date-wise Filters)
  // =========================================================
  function findAdminScheduleSection() {
    return (
      document.getElementById('section-schedule') ||
      document.getElementById('section-schedules') ||
      Array.from(document.querySelectorAll('[id^="section-"]')).find(el =>
        /Stage Schedule\s*&\s*Live Status/i.test(el.textContent || '')
      ) ||
      null
    );
  }

  function renderAdminScheduleManager() {
    if (!isAdmin) return;
    const sec = findAdminScheduleSection();
    if (!sec) return;

    let panel = document.getElementById('smAdminPanel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'smAdminPanel';
      panel.className = 'sm-panel';
      sec.appendChild(panel);
    }

    const { dates, stages, filtered, groups, filteredFiles } = getFilteredAndGroupedSchedules();

    panel.innerHTML = `
      <div class="sm-head">
        <div>
          <h3 class="sm-title">📅 ${wingIcon} ${activeWing} Schedule Center (PDF / Excel Upload, Filters &amp; Export)</h3>
          <p class="sm-sub">Upload PDF or Excel schedules for teams, bulk import Excel into live slots, or filter &amp; export date-wise schedules</p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:7px;">
          <button type="button" class="sm-btn pdf" data-sm-exp-pdf="1">📄 Export PDF</button>
          <button type="button" class="sm-btn excel" data-sm-exp-xls="1">📊 Export Excel</button>
          <button type="button" class="sm-btn" data-sm-sync="1">🔄 Sync</button>
        </div>
      </div>

      <!-- TWO-COLUMN UPLOAD HUB -->
      <div class="sm-two-col">
        <!-- 1. Official PDF & Excel File Upload for Teams -->
        <div class="sm-subcard">
          <div style="font-weight:900;font-size:14px;">📤 Upload Schedule File (PDF / Excel) for Teams</div>
          <div style="font-size:11.5px;opacity:0.75;margin-top:2px;">Uploaded PDF &amp; Excel files appear directly in the Team Portal under <strong>Schedule</strong> by Date.</div>
          <form id="smFileUploadForm" class="sm-form-grid">
            <input id="smFileTitle" class="sm-inp" type="text" required placeholder="Title (e.g. Day 1 Stage Schedule)" />
            <input id="smFileDate" class="sm-inp" type="date" title="Schedule Date" />
            <input id="smFileNote" class="sm-inp" type="text" placeholder="Note / Venue (Optional)" />
            <input id="smFileInput" class="sm-inp" type="file" accept=".pdf,.xlsx,.xls,.csv" required style="padding:6px 8px!important;" />
            <button id="smFileUploadBtn" type="submit" class="sm-btn primary" style="grid-column:1/-1;">
              📤 Upload PDF / Excel Schedule
            </button>
          </form>
        </div>

        <!-- 2. Bulk Import Excel Directly Into Live Schedule Slots -->
        <div class="sm-subcard">
          <div style="font-weight:900;font-size:14px;">📊 Bulk Import Excel into Live Schedule</div>
          <div style="font-size:11.5px;opacity:0.75;margin-top:2px;">
            Import dozens of program timings from Excel directly into Live Stage Schedule (auto-sorts by Date &amp; Time for Teams, Public &amp; TV).
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;">
            <input id="smBulkExcelInput" type="file" accept=".xlsx,.xls,.csv" style="display:none;" />
            <button type="button" id="smDlTplBtn" class="sm-btn excel">⬇️ Sample Schedule Excel</button>
            <button type="button" id="smPickBulkBtn" class="sm-btn primary">📁 Upload Excel to Live Schedule</button>
          </div>
          <div style="font-size:11px;opacity:0.7;margin-top:10px;">
            Supported columns: <code>Item Code</code>, <code>Item Name</code>, <code>Category</code>, <code>Stage / Hall</code>, <code>Date</code>, <code>Time</code>, <code>Status</code>
          </div>
        </div>
      </div>

      ${renderUploadedFilesSection(filteredFiles, true)}

      <div style="font-size:14px;font-weight:900;margin-bottom:8px;">
        🗓️ Date-wise Live Schedule &amp; Multi-Filter View (${filtered.length} slots)
      </div>

      ${renderFilterControlsHtml(dates, stages, false)}
      ${renderDateGroupedTablesHtml(groups, true)}
    `;

    // Bind Upload Official PDF / Excel Form
    document.getElementById('smFileUploadForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const title = document.getElementById('smFileTitle').value.trim();
      const date = document.getElementById('smFileDate').value.trim();
      const note = document.getElementById('smFileNote').value.trim();
      const file = document.getElementById('smFileInput').files?.[0];
      const btn = document.getElementById('smFileUploadBtn');

      btn.disabled = true;
      btn.textContent = 'Uploading...';
      try {
        await uploadScheduleFileToDb(file, title, date, note);
        notify('✅ Schedule file uploaded! Teams can now download it.');
        await loadScheduleData(true);
      } catch (err) {
        notify('Upload failed: ' + err.message, true);
        btn.disabled = false;
        btn.textContent = '📤 Upload PDF / Excel Schedule';
      }
    });

    // Bind Bulk Excel Import
    document.getElementById('smDlTplBtn')?.addEventListener('click', downloadSampleScheduleExcel);
    document.getElementById('smPickBulkBtn')?.addEventListener('click', () => document.getElementById('smBulkExcelInput')?.click());
    document.getElementById('smBulkExcelInput')?.addEventListener('change', e => {
      const f = e.target.files?.[0];
      if (f) handleAdminBulkExcelImport(f);
      e.target.value = '';
    });

    // Bind Delete Uploaded File
    panel.querySelectorAll('[data-del-file]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Delete this uploaded schedule file?')) return;
        try {
          const { error } = await db.from('schedule_files').delete().eq('id', btn.dataset.delFile);
          if (error) throw error;
          notify('Schedule file deleted.');
          await loadScheduleData(true);
        } catch (err) {
          notify('Error: ' + err.message, true);
        }
      };
    });

    // Bind Quick Status Update & Slot Delete
    panel.querySelectorAll('[data-sm-edit-st]').forEach(sel => {
      sel.onchange = async () => {
        const id = sel.dataset.smEditSt;
        const nextSt = sel.value;
        try {
          const { error } = await db.from('stage_schedules').update({ status: nextSt }).eq('id', id);
          if (error) throw error;
          const row = st.schedules.find(x => String(x.id) === String(id));
          if (row) row.status = nextSt;
          notify(`Status updated to ${nextSt}!`);
          renderAdminScheduleManager();
        } catch (err) {
          notify('Error: ' + err.message, true);
        }
      };
    });

    panel.querySelectorAll('[data-sm-del-slot]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Delete this schedule slot?')) return;
        try {
          const { error } = await db.from('stage_schedules').delete().eq('id', btn.dataset.smDelSlot);
          if (error) throw error;
          notify('Schedule slot deleted.');
          await loadScheduleData(true);
          if (typeof window.loadSchedules === 'function') {
            try { await window.loadSchedules(); } catch (_) {}
          }
        } catch (err) {
          notify('Error: ' + err.message, true);
        }
      };
    });

    bindCommonFilterAndDownloadEvents(panel, filtered, groups, false, renderAdminScheduleManager);
  }

  // =========================================================
  // 11. PART B: TEAM PORTAL — SIDEBAR "📅 Schedule" TAB (Date-wise + PDF/Excel Download)
  // =========================================================
  function ensureTeamSidebarNav() {
    if (!isTeamPortal || isTeamLoginVisible()) return;
    const navList = document.querySelector('#thSidebar .th-nav-list');
    const thMain = document.querySelector('#thAppRoot .th-main');
    if (!navList || !thMain) return;

    // Ensure dedicated schedule mount container inside .th-main
    let mount = document.getElementById('smTeamScheduleMount');
    if (!mount) {
      mount = document.createElement('div');
      mount.id = 'smTeamScheduleMount';
      mount.style.display = 'none';
      thMain.appendChild(mount);
    }

    // Ensure "📅 Schedule" button exists in Team Sidebar (placed cleanly before Logout)
    let btn = document.getElementById('smTeamNavBtn');
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'smTeamNavBtn';
      btn.type = 'button';
      btn.className = 'th-nav-btn';
      btn.innerHTML = `
        <span class="th-nav-ico">📅</span>
        <span>Schedule</span>
        <span class="th-nav-badge" id="smTeamNavCount">${st.schedules.length + st.files.length}</span>
      `;
      const logoutBtn = document.getElementById('thLogoutBtn');
      if (logoutBtn && logoutBtn.parentElement === navList) {
        navList.insertBefore(btn, logoutBtn);
      } else {
        navList.appendChild(btn);
      }

      btn.onclick = e => {
        e.preventDefault();
        e.stopPropagation();
        st.teamTabActive = true;
        activateTeamScheduleTab();
      };
    } else {
      const cnt = btn.querySelector('#smTeamNavCount');
      if (cnt) cnt.textContent = String(st.schedules.length + st.files.length);
    }

    if (st.teamTabActive) {
      activateTeamScheduleTab();
    }
  }

  function activateTeamScheduleTab() {
    const navBtns = document.querySelectorAll('#thSidebar .th-nav-btn');
    navBtns.forEach(b => b.classList.toggle('active', b.id === 'smTeamNavBtn'));

    ['thProgRegMount', 'thDynamicView', 'thNativeMount'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });

    const mount = document.getElementById('smTeamScheduleMount');
    if (mount) {
      mount.style.display = 'block';
      renderTeamScheduleView();
    }
  }

  function renderTeamScheduleView() {
    if (!isTeamPortal) return;
    const mount = document.getElementById('smTeamScheduleMount');
    if (!mount) return;

    st.activeTeam = detectActiveTeam();
    const { dates, stages, filtered, groups, filteredFiles } = getFilteredAndGroupedSchedules();

    mount.innerHTML = `
      <div class="sm-panel" style="margin-top:0;">
        <div class="sm-head">
          <div>
            <h2 class="sm-title">📅 ${wingIcon} ${activeWing} Program Schedule (Date-wise)</h2>
            <p class="sm-sub">
              Filter by Date, Stage, Category, Status, or your own Team's registered events — and download as PDF or Excel
            </p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:7px;">
            <button type="button" class="sm-btn pdf" data-sm-exp-pdf="1">📄 Download PDF</button>
            <button type="button" class="sm-btn excel" data-sm-exp-xls="1">📊 Download Excel</button>
            <button type="button" class="sm-btn" data-sm-sync="1">🔄 Sync</button>
          </div>
        </div>

        ${renderUploadedFilesSection(filteredFiles, false)}
        ${renderFilterControlsHtml(dates, stages, true)}
        ${renderDateGroupedTablesHtml(groups, false)}
      </div>
    `;

    bindCommonFilterAndDownloadEvents(mount, filtered, groups, true, renderTeamScheduleView);
  }

  // =========================================================
  // 12. BOOTSTRAP
  // =========================================================
  function boot() {
    injectStyles();
    loadScheduleData(true);
    setTimeout(() => loadScheduleData(true), 700);

    if (isAdmin) {
      document.addEventListener('click', e => {
        const btn = e.target && e.target.closest('button');
        if (btn && /8\.\s*Stage Schedule|Schedule/i.test(btn.textContent || '')) {
          loadScheduleData(true);
        }
      });

      if (typeof db !== 'undefined' && db.auth) {
        db.auth.onAuthStateChange((_e, session) => {
          if (session) setTimeout(() => loadScheduleData(true), 450);
        });
      }
    }

    if (isTeamPortal) {
      // Deactivate our Schedule tab smoothly when any other Team Sidebar item is clicked
      document.addEventListener('click', e => {
        const nav = e.target && e.target.closest('#thSidebar [data-th-nav]');
        if (nav && nav.id !== 'smTeamNavBtn') {
          st.teamTabActive = false;
          const mount = document.getElementById('smTeamScheduleMount');
          if (mount) mount.style.display = 'none';
        }
      }, true);

      let obsTimer = null;
      const obs = new MutationObserver(() => {
        if (isTeamLoginVisible()) return;
        if (!document.getElementById('smTeamNavBtn') && document.querySelector('#thSidebar .th-nav-list')) {
          clearTimeout(obsTimer);
          obsTimer = setTimeout(() => {
            ensureTeamSidebarNav();
            if (!st.activeTeam) loadScheduleData(true);
          }, 80);
        }
      });
      if (document.body) obs.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();