// admin-analytics.js - Complete Team Category Matrix (All P/CP/Entered + Individual Modes) + Bonus/Minus,
// Participant Dual Ranks & Points, and Items Schedule / Result Status / Published Timestamp / Team-Wise Points Control
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const wingIcon = activeWing === 'Sports' ? '⚽' : '🎨';

  const state = {
    teams: [],
    categories: [],
    items: [],
    participants: [],
    results: [],
    schedules: [],
    adjustments: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    partsById: {},
    resultsByItem: {},
    schedulesByItem: {},
    loading: false
  };

  const uiState = {
    teamMode: 'published', // published | p_cp | all | cp | draft
    catMode: 'all_split',  // all_split | all | cp | published | p_cp | draft
    teamIncludeAdj: true,
    partMode: 'published', // published | p_cp | all | cp | draft
    partIncludeAdj: true,
    partCat: '',
    partTeam: '',
    partSearch: '',
    partSort: 'rank',      // rank | chest | name
    itemSearch: '',
    itemCat: '',
    itemType: '',
    itemStatus: '',
    itemSched: ''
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

  function fmtSigned(n) {
    const num = Number(n) || 0;
    if (num > 0) return '+' + fmtNum(num);
    if (num < 0) return fmtNum(num);
    return '0';
  }

  function fmtDateTime(iso) {
    if (!iso) return '—';
    try {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return '—';
      return d.toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      });
    } catch (_) {
      return '—';
    }
  }

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || 'Individual'
    ).trim() || 'Individual';
  }

  function isStrictIndividual(item) {
    if (!item) return false;
    if (item.is_group === true) return false;
    const rawType = getItemType(item);
    if (/group|team|general|kulliy|kuliy|ഗ്രൂപ്പ്|ടീം|ജനറൽ|ജനറല്|കുല്ലിയ/i.test(rawType)) {
      return false;
    }
    const cat = state.catsById[String(item.category_id)];
    const catText = `${cat ? cat.name : ''} ${cat ? cat.code : ''}`.trim();
    if (/\bgeneral\b|kulliy|kuliy|\bgroup\b|\bteam\b|ജനറൽ|ജനറല്|കുല്ലിയ/i.test(catText)) {
      return false;
    }
    return true;
  }

  function getEffectiveResultStatus(item) {
    const raw = String((item && item.result_status) || 'not_entered').toLowerCase();
    if (raw === 'published' || raw === 'checked' || raw === 'entering') return raw;
    const list = state.resultsByItem[String(item.id)] || [];
    return list.length > 0 ? 'entering' : 'not_entered';
  }

  function getItemScheduleStatus(item) {
    const list = state.schedulesByItem[String(item.id)] || [];
    if (list.length > 0) {
      const ongoing = list.find(s => /ongoing|live|running/i.test(String(s.status || '')));
      if (ongoing) {
        return {
          code: 'ongoing',
          label: '🔴 Ongoing Now',
          detail: [ongoing.stage, ongoing.time].filter(Boolean).join(' • ')
        };
      }
      const completed = list.find(s => /completed|done|finished/i.test(String(s.status || '')));
      if (completed) {
        return {
          code: 'completed',
          label: '✅ Conducted',
          detail: [completed.stage, completed.date, completed.time].filter(Boolean).join(' • ')
        };
      }
      const next = list[0];
      return {
        code: 'scheduled',
        label: '📅 Scheduled',
        detail: [next.date, next.time, next.stage].filter(Boolean).join(' • ')
      };
    }

    const rSt = getEffectiveResultStatus(item);
    if (rSt !== 'not_entered') {
      return { code: 'completed', label: '✅ Conducted', detail: 'Result entered' };
    }
    return { code: 'not_scheduled', label: '⚪ Not Scheduled', detail: 'No schedule set' };
  }

  function pickModeScore(bucket, mode, adjVal, includeAdj) {
    let base = 0;
    if (mode === 'published') base = bucket.p;
    else if (mode === 'p_cp') base = bucket.p + bucket.cp;
    else if (mode === 'all') base = bucket.p + bucket.cp + bucket.draft;
    else if (mode === 'cp') base = bucket.cp;
    else if (mode === 'draft') base = bucket.draft;
    return includeAdj ? base + (Number(adjVal) || 0) : base;
  }

  function modeLabel(mode) {
    const map = {
      all_split: 'All (P / CP / Entered)',
      published: 'Published (P)',
      p_cp: 'P + CP',
      all: 'Entered Result',
      cp: 'CP (Checked)',
      draft: 'Draft Only'
    };
    return map[mode] || 'Published (P)';
  }

  // =========================================================
  // 1. FETCH INTERCEPTOR: Auto-save item_code & published_at
  // =========================================================
  const prevFetch = window.fetch.bind(window);

  window.fetch = async function (input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    if (method === 'POST' && rawUrl.includes('/rest/v1/items') && init && typeof init.body === 'string') {
      try {
        const codeVal = (document.getElementById('aaNewItemCode')?.value || '').trim().toUpperCase();
        if (codeVal) {
          const body = JSON.parse(init.body);
          if (Array.isArray(body)) body.forEach(r => { if (r && !r.item_code) r.item_code = codeVal; });
          else if (body && typeof body === 'object' && !body.item_code) body.item_code = codeVal;
          init = Object.assign({}, init, { body: JSON.stringify(body) });
        }
      } catch (_) {}
    }

    if (method === 'PATCH' && rawUrl.includes('/rest/v1/items') && init && typeof init.body === 'string') {
      try {
        const body = JSON.parse(init.body);
        if (body && typeof body === 'object' && 'result_status' in body && !('published_at' in body)) {
          body.published_at = body.result_status === 'published' ? new Date().toISOString() : null;
          init = Object.assign({}, init, { body: JSON.stringify(body) });
        }
      } catch (_) {}
    }

    const res = await prevFetch(input, init);

    if (res.ok && ['POST', 'PATCH', 'DELETE'].includes(method) &&
        /\/rest\/v1\/(teams|categories|items|participants|results|stage_schedules)/.test(rawUrl)) {
      if (method === 'POST' && rawUrl.includes('/rest/v1/items')) {
        const ci = document.getElementById('aaNewItemCode');
        if (ci) ci.value = '';
      }
      clearTimeout(window.__aaReloadTimer);
      window.__aaReloadTimer = setTimeout(() => loadAnalyticsData(true), 420);
    }

    return res;
  };

  // =========================================================
  // 2. STYLES
  // =========================================================
  function injectStyles() {
    if (document.getElementById('adminAnalyticsStyles')) return;
    const style = document.createElement('style');
    style.id = 'adminAnalyticsStyles';
    style.textContent = `
      .aa-panel {
        margin-top: 22px;
        padding: 20px;
        border-radius: 20px;
        border: 1px solid #e2e8f0;
        background: rgba(255, 255, 255, 0.96);
        box-shadow: 0 12px 30px -12px rgba(15, 23, 42, 0.08);
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      body.fest-dark .aa-panel {
        background: rgba(15, 23, 42, 0.90);
        border-color: #334155;
        color: #f8fafc;
      }
      .aa-panel-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 14px;
      }
      .aa-panel-title {
        margin: 0;
        font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
        font-size: 18px;
        font-weight: 800;
        color: #0f172a;
      }
      body.fest-dark .aa-panel-title { color: #f8fafc; }
      .aa-panel-sub {
        margin: 2px 0 0;
        font-size: 12px;
        color: #64748b;
        font-weight: 500;
      }
      body.fest-dark .aa-panel-sub { color: #94a3b8; }

      .aa-toolbar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 11px 14px;
        border-radius: 14px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        margin-bottom: 14px;
      }
      body.fest-dark .aa-toolbar {
        background: rgba(30, 41, 59, 0.55);
        border-color: #334155;
      }

      .aa-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;
      }
      .aa-pill {
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #334155;
        font-size: 11.5px;
        font-weight: 700;
        padding: 6px 11px;
        border-radius: 999px;
        cursor: pointer;
        transition: all 0.14s ease;
      }
      .aa-pill:hover { border-color: #4f46e5; color: #4f46e5; }
      .aa-pill.active {
        background: linear-gradient(135deg, #4f46e5, #6d28d9);
        border-color: transparent;
        color: #ffffff;
        box-shadow: 0 4px 12px rgba(79, 70, 229, 0.28);
      }
      body[data-fest-wing="Sports"] .aa-pill.active {
        background: linear-gradient(135deg, #059669, #0d9488);
        box-shadow: 0 4px 12px rgba(5, 150, 105, 0.28);
      }
      body.fest-dark .aa-pill:not(.active) {
        background: #1e293b;
        border-color: #334155;
        color: #cbd5e1;
      }

      .aa-filter-inp, .aa-filter-sel {
        border: 1.5px solid #cbd5e1 !important;
        border-radius: 10px !important;
        padding: 7px 11px !important;
        font-size: 12.5px !important;
        background: #ffffff !important;
        color: #0f172a !important;
        outline: none;
      }
      body.fest-dark .aa-filter-inp, body.fest-dark .aa-filter-sel {
        background: #0f172a !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
      }

      .aa-table-wrap {
        width: 100%;
        overflow-x: auto;
        border-radius: 14px;
        border: 1px solid #e2e8f0;
      }
      body.fest-dark .aa-table-wrap { border-color: #334155; }

      .aa-table {
        width: 100%;
        border-collapse: separate;
        border-spacing: 0;
        font-size: 12.5px;
      }
      .aa-table th {
        background: #f1f5f9 !important;
        color: #334155 !important;
        font-size: 11px !important;
        font-weight: 800 !important;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        padding: 10px 11px !important;
        border-bottom: 1.5px solid #e2e8f0 !important;
        white-space: nowrap;
        text-align: left;
      }
      .aa-table th.num, .aa-table td.num { text-align: center; }
      .aa-table td {
        padding: 10px 11px !important;
        border-bottom: 1px solid #f1f5f9 !important;
        vertical-align: middle;
      }
      body.fest-dark .aa-table th {
        background: #1e293b !important;
        color: #cbd5e1 !important;
        border-color: #334155 !important;
      }
      body.fest-dark .aa-table td {
        border-color: rgba(51, 65, 85, 0.55) !important;
      }
      .aa-table tfoot td {
        background: #f8fafc !important;
        font-weight: 800;
        border-top: 2px solid #cbd5e1 !important;
      }
      body.fest-dark .aa-table tfoot td {
        background: #1e293b !important;
        border-color: #475569 !important;
      }

      /* Stacked P / CP / Entered Cell in Category Breakdown */
      .aa-split-cell {
        display: inline-flex;
        flex-direction: column;
        gap: 3px;
        min-width: 72px;
        align-items: stretch;
      }
      .aa-split-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 2px 6px;
        border-radius: 6px;
        font-size: 10.5px;
        font-weight: 800;
        line-height: 1.25;
      }
      .aa-split-row.p   { background: #dcfce7; color: #166534; }
      .aa-split-row.cp  { background: #e0f2fe; color: #0369a1; }
      .aa-split-row.ent { background: #eef2ff; color: #3730a3; }
      .aa-split-row.dim { opacity: 0.48; }
      body.fest-dark .aa-split-row.p   { background: rgba(6, 95, 70, 0.42); color: #6ee7b7; }
      body.fest-dark .aa-split-row.cp  { background: rgba(7, 89, 133, 0.42); color: #7dd3fc; }
      body.fest-dark .aa-split-row.ent { background: rgba(55, 48, 163, 0.42); color: #c7d2fe; }

      .aa-cat-head-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 10px;
      }

      /* Badges */
      .aa-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 8px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 800;
        white-space: nowrap;
      }
      .aa-b-p { background: #dcfce7; color: #166534; }
      .aa-b-cp { background: #e0f2fe; color: #0369a1; }
      .aa-b-draft { background: #fef3c7; color: #92400e; }
      .aa-b-none { background: #f1f5f9; color: #64748b; }
      .aa-b-pos { background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; }
      .aa-b-neg { background: #fff1f2; color: #be123c; border: 1px solid #fecdd3; }
      .aa-b-ind { background: #eef2ff; color: #3730a3; }
      .aa-b-grp { background: #ecfdf5; color: #065f46; }
      .aa-b-gen { background: #fffbeb; color: #b45309; }
      .aa-b-kul { background: #f5f3ff; color: #6d28d9; }
      .aa-b-live { background: #ffe4e6; color: #be123c; }
      body.fest-dark .aa-b-none { background: #1e293b; color: #94a3b8; }

      .aa-rank-badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 28px;
        height: 26px;
        padding: 0 7px;
        border-radius: 8px;
        font-weight: 900;
        font-size: 12px;
      }
      .aa-r1 { background: #fef3c7; color: #b45309; border: 1px solid #fcd34d; }
      .aa-r2 { background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; }
      .aa-r3 { background: #ffedd5; color: #c2410c; border: 1px solid #fdba74; }
      .aa-rn { background: rgba(99, 102, 241, 0.10); color: #4338ca; }
      body.fest-dark .aa-rn { background: rgba(99, 102, 241, 0.22); color: #c7d2fe; }

      .aa-adj-btn {
        border: 1px solid #c7d2fe;
        background: #eef2ff;
        color: #3730a3;
        font-size: 11px;
        font-weight: 800;
        padding: 5px 10px;
        border-radius: 9px;
        cursor: pointer;
        white-space: nowrap;
        transition: all 0.14s;
      }
      .aa-adj-btn:hover { background: #4f46e5; color: #ffffff; border-color: #4f46e5; }
      body[data-fest-wing="Sports"] .aa-adj-btn {
        background: #ecfdf5; color: #047857; border-color: #a7f3d0;
      }
      body[data-fest-wing="Sports"] .aa-adj-btn:hover {
        background: #059669; color: #ffffff; border-color: #059669;
      }

      .aa-code-btn {
        border: 1px dashed #94a3b8;
        background: #f8fafc;
        color: #334155;
        font-family: ui-monospace, SFMono-Regular, monospace;
        font-size: 11.5px;
        font-weight: 800;
        padding: 3px 8px;
        border-radius: 7px;
        cursor: pointer;
        white-space: nowrap;
      }
      .aa-code-btn:hover { border-color: #4f46e5; color: #4f46e5; background: #eef2ff; }
      body.fest-dark .aa-code-btn { background: #1e293b; color: #e2e8f0; border-color: #475569; }

      .aa-status-sel {
        border: 1.5px solid #cbd5e1 !important;
        border-radius: 9px !important;
        padding: 4px 7px !important;
        font-size: 11.5px !important;
        font-weight: 700 !important;
        cursor: pointer;
      }
      .aa-mini-btn {
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #475569;
        font-size: 10.5px;
        font-weight: 800;
        padding: 3px 7px;
        border-radius: 7px;
        cursor: pointer;
      }
      .aa-mini-btn.on-dbl { background: #f5f3ff; border-color: #a78bfa; color: #6d28d9; }
      .aa-mini-btn.on-lck { background: #fff1f2; border-color: #fda4af; color: #be123c; }
      body.fest-dark .aa-mini-btn:not(.on-dbl):not(.on-lck) {
        background: #0f172a; border-color: #334155; color: #94a3b8;
      }

      .aa-impact-strip {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
        gap: 10px;
        margin-bottom: 14px;
      }
      .aa-impact-card {
        padding: 10px 13px;
        border-radius: 13px;
        border: 1px solid #e2e8f0;
        background: #ffffff;
      }
      body.fest-dark .aa-impact-card {
        background: rgba(30, 41, 59, 0.55);
        border-color: #334155;
      }

      .aa-modal-bg {
        position: fixed;
        inset: 0;
        z-index: 10090;
        background: rgba(2, 6, 23, 0.74);
        backdrop-filter: blur(6px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      }
      .aa-modal-box {
        background: #ffffff;
        color: #0f172a;
        width: 100%;
        max-width: 520px;
        max-height: 90vh;
        overflow-y: auto;
        border-radius: 20px;
        box-shadow: 0 25px 60px rgba(0, 0, 0, 0.45);
        padding: 22px;
      }
      body.fest-dark .aa-modal-box {
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
      }
      .aa-adj-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 9px 11px;
        border-radius: 11px;
        border: 1px solid #e2e8f0;
        margin-bottom: 7px;
        font-size: 12px;
      }
      body.fest-dark .aa-adj-row { border-color: #334155; background: rgba(30, 41, 59, 0.5); }
    `;
    document.head.appendChild(style);
  }

  // =========================================================
  // 3. DATA LOADER & SCORE CALCULATIONS
  // =========================================================
  async function loadAnalyticsData(silent = false) {
    if (typeof db === 'undefined' || state.loading) return;
    state.loading = true;

    try {
      const [tRes, cRes, iRes, pRes, rRes, sRes, aRes] = await Promise.all([
        db.from('teams').select('*').order('name', { ascending: true }),
        db.from('categories').select('*').order('name', { ascending: true }),
        db.from('items').select('*').order('name', { ascending: true }),
        db.from('participants').select('*').order('chest_no', { ascending: true }),
        db.from('results').select('*'),
        db.from('stage_schedules').select('*'),
        db.from('point_adjustments').select('*').eq('wing', activeWing).order('created_at', { ascending: false })
      ]);

      state.teams = Array.isArray(tRes.data) ? tRes.data : [];
      state.categories = Array.isArray(cRes.data) ? cRes.data : [];
      state.items = Array.isArray(iRes.data) ? iRes.data : [];
      state.participants = Array.isArray(pRes.data) ? pRes.data : [];
      state.results = Array.isArray(rRes.data) ? rRes.data : [];
      state.schedules = Array.isArray(sRes.data) ? sRes.data : [];
      state.adjustments = Array.isArray(aRes.data) ? aRes.data : [];

      state.teamsById = {};
      state.teams.forEach(t => { state.teamsById[String(t.id)] = t; });
      state.catsById = {};
      state.categories.forEach(c => { state.catsById[String(c.id)] = c; });
      state.itemsById = {};
      state.items.forEach(it => { state.itemsById[String(it.id)] = it; });
      state.partsById = {};
      state.participants.forEach(p => { state.partsById[String(p.id)] = p; });

      state.resultsByItem = {};
      state.results.forEach(r => {
        const k = String(r.item_id || '');
        if (!k) return;
        if (!state.resultsByItem[k]) state.resultsByItem[k] = [];
        state.resultsByItem[k].push(r);
      });

      state.schedulesByItem = {};
      state.schedules.forEach(s => {
        const k = String(s.item_id || '');
        if (!k) return;
        if (!state.schedulesByItem[k]) state.schedulesByItem[k] = [];
        state.schedulesByItem[k].push(s);
      });

      renderAllPanels();
    } catch (_) {
      renderAllPanels();
    } finally {
      state.loading = false;
    }
  }

  function computeTeamAnalytics() {
    const map = {};
    state.teams.forEach(t => {
      const catBuckets = {};
      state.categories.forEach(c => {
        catBuckets[String(c.id)] = { p: 0, cp: 0, draft: 0, adj: 0 };
      });
      map[String(t.id)] = {
        team: t,
        p: 0,
        cp: 0,
        draft: 0,
        bonus: 0,
        minus: 0,
        adjNet: 0,
        overallAdj: 0,
        adjList: [],
        byCat: catBuckets
      };
    });

    state.results.forEach(r => {
      const item = state.itemsById[String(r.item_id)];
      const part = state.partsById[String(r.participant_id)];
      const tid = String(r.team_id || (part && part.team_id) || '');
      if (!tid || !map[tid]) return;

      const pts = Number(r.points) || 0;
      const st = item ? getEffectiveResultStatus(item) : 'entering';
      const bucketKey = st === 'published' ? 'p' : (st === 'checked' ? 'cp' : 'draft');

      map[tid][bucketKey] += pts;

      const cid = String((item && item.category_id) || (part && part.category_id) || '');
      if (cid && map[tid].byCat[cid]) {
        map[tid].byCat[cid][bucketKey] += pts;
      }
    });

    state.adjustments.forEach(a => {
      if (a.target_type !== 'team') return;
      const tid = String(a.team_id || '');
      if (!tid || !map[tid]) return;
      const pts = Number(a.points) || 0;
      map[tid].adjList.push(a);
      map[tid].adjNet += pts;
      if (pts >= 0) map[tid].bonus += pts;
      else map[tid].minus += pts;

      const cid = String(a.category_id || '');
      if (cid && map[tid].byCat[cid]) {
        map[tid].byCat[cid].adj += pts;
      } else {
        map[tid].overallAdj += pts;
      }
    });

    const rows = Object.values(map).map(entry => {
      entry.activeScore = pickModeScore(entry, uiState.teamMode, entry.adjNet, uiState.teamIncludeAdj);
      return entry;
    });

    rows.sort((a, b) =>
      b.activeScore - a.activeScore ||
      (b.p + b.adjNet) - (a.p + a.adjNet) ||
      String(a.team.name).localeCompare(String(b.team.name))
    );

    rows.forEach((row, idx) => {
      if (idx > 0 && row.activeScore === rows[idx - 1].activeScore) {
        row.rank = rows[idx - 1].rank;
      } else {
        row.rank = idx + 1;
      }
    });

    return { rows, map };
  }

  function computeParticipantAnalytics() {
    const map = {};
    state.participants.forEach(p => {
      map[String(p.id)] = {
        participant: p,
        team: state.teamsById[String(p.team_id)] || null,
        cat: state.catsById[String(p.category_id)] || null,
        p: 0,
        cp: 0,
        draft: 0,
        bonus: 0,
        minus: 0,
        adjNet: 0,
        adjList: [],
        indWins: 0,
        firsts: 0,
        teamOnlyWins: 0
      };
    });

    state.results.forEach(r => {
      const pid = String(r.participant_id || '');
      if (!pid || !map[pid]) return;
      const item = state.itemsById[String(r.item_id)];
      const pts = Number(r.points) || 0;

      if (!isStrictIndividual(item)) {
        map[pid].teamOnlyWins++;
        return;
      }

      const st = item ? getEffectiveResultStatus(item) : 'entering';
      const bucketKey = st === 'published' ? 'p' : (st === 'checked' ? 'cp' : 'draft');
      map[pid][bucketKey] += pts;
      map[pid].indWins++;
      if (String(r.position || '').startsWith('1')) map[pid].firsts++;
    });

    state.adjustments.forEach(a => {
      if (a.target_type !== 'participant') return;
      const pid = String(a.participant_id || '');
      if (!pid || !map[pid]) return;
      const pts = Number(a.points) || 0;
      map[pid].adjList.push(a);
      map[pid].adjNet += pts;
      if (pts >= 0) map[pid].bonus += pts;
      else map[pid].minus += pts;
    });

    const allRows = Object.values(map).map(entry => {
      entry.activeScore = pickModeScore(entry, uiState.partMode, entry.adjNet, uiState.partIncludeAdj);
      entry.overallRank = null;
      entry.catRank = null;
      return entry;
    });

    const rankedAll = [...allRows]
      .filter(r => r.activeScore > 0)
      .sort((a, b) => b.activeScore - a.activeScore || b.firsts - a.firsts || b.indWins - a.indWins);
    rankedAll.forEach((r, idx) => {
      r.overallRank = (idx > 0 && r.activeScore === rankedAll[idx - 1].activeScore)
        ? rankedAll[idx - 1].overallRank
        : idx + 1;
    });

    const byCat = {};
    allRows.forEach(r => {
      if (r.activeScore <= 0) return;
      const cid = String(r.participant.category_id || 'none');
      if (!byCat[cid]) byCat[cid] = [];
      byCat[cid].push(r);
    });
    Object.values(byCat).forEach(list => {
      list.sort((a, b) => b.activeScore - a.activeScore || b.firsts - a.firsts || b.indWins - a.indWins);
      list.forEach((r, idx) => {
        r.catRank = (idx > 0 && r.activeScore === list[idx - 1].activeScore)
          ? list[idx - 1].catRank
          : idx + 1;
      });
    });

    return allRows;
  }

  // =========================================================
  // 4. BONUS / MINUS ADJUSTMENT MODAL
  // =========================================================
  function openAdjustmentModal(targetType, targetId) {
    document.getElementById('aaAdjModal')?.remove();

    const isTeam = targetType === 'team';
    const entity = isTeam ? state.teamsById[String(targetId)] : state.partsById[String(targetId)];
    if (!entity) return;

    const existing = state.adjustments.filter(a =>
      a.target_type === targetType &&
      String(isTeam ? a.team_id : a.participant_id) === String(targetId)
    );

    const wrap = document.createElement('div');
    wrap.id = 'aaAdjModal';
    wrap.className = 'aa-modal-bg';
    wrap.innerHTML = `
      <div class="aa-modal-box">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:14px;">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:900;">
              ⚖️ ${isTeam ? 'Team' : 'Participant'} Bonus / Minus — ${esc(entity.name)}
            </h3>
            <p style="margin:3px 0 0;font-size:12px;opacity:0.75;">
              ${wingIcon} ${activeWing} Mode • Record disciplinary penalties (−) or bonus points (+)
            </p>
          </div>
          <button type="button" id="aaAdjCloseX"
            style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <form id="aaAdjForm" style="padding:14px;border-radius:14px;border:1px solid #e2e8f0;background:rgba(99,102,241,0.04);margin-bottom:16px;">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
            <div>
              <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:4px;">Action Type</label>
              <select id="aaAdjKind" class="aa-filter-sel" style="width:100%;">
                <option value="bonus">➕ Bonus Points (+)</option>
                <option value="minus">➖ Minus / Penalty (−)</option>
              </select>
            </div>
            <div>
              <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:4px;">Points Value</label>
              <input id="aaAdjPts" class="aa-filter-inp" type="number" min="0.5" step="any" required placeholder="e.g. 5" style="width:100%;box-sizing:border-box;" />
            </div>
          </div>

          ${isTeam ? `
            <div style="margin-bottom:10px;">
              <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:4px;">Category (Optional)</label>
              <select id="aaAdjCat" class="aa-filter-sel" style="width:100%;">
                <option value="">Overall Team Total (General Adjustment)</option>
                ${state.categories.map(c => `<option value="${esc(c.id)}">${esc(c.name)}${c.code ? ' (' + esc(c.code) + ')' : ''}</option>`).join('')}
              </select>
            </div>
          ` : ''}

          <div style="margin-bottom:12px;">
            <label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:4px;">Reason / Note</label>
            <input id="aaAdjReason" class="aa-filter-inp" type="text" required
              placeholder="${isTeam ? 'e.g. Disciplinary deduction / Best Discipline Bonus' : 'e.g. Special Jury Bonus / Penalty'}"
              style="width:100%;box-sizing:border-box;" />
          </div>

          <button id="aaAdjSubmitBtn" type="submit"
            style="width:100%;border:none;border-radius:11px;padding:10px;font-size:13px;font-weight:800;color:#fff;background:linear-gradient(135deg,#4f46e5,#6d28d9);cursor:pointer;">
            💾 Save Adjustment
          </button>
        </form>

        <div>
          <div style="font-size:12.5px;font-weight:800;margin-bottom:8px;">
            📜 Recorded Adjustments (${existing.length})
          </div>
          <div id="aaAdjHistoryList">
            ${existing.length === 0
              ? `<div style="text-align:center;padding:14px;font-size:12px;opacity:0.7;">No bonus or minus entries yet.</div>`
              : existing.map(a => {
                  const pts = Number(a.points) || 0;
                  const cat = a.category_id ? state.catsById[String(a.category_id)] : null;
                  return `
                    <div class="aa-adj-row">
                      <div style="min-width:0;flex:1;">
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                          <span class="aa-badge ${pts >= 0 ? 'aa-b-pos' : 'aa-b-neg'}">${fmtSigned(pts)} pts</span>
                          ${cat ? `<span class="aa-badge aa-b-none">${esc(cat.name)}</span>` : ''}
                        </div>
                        <div style="font-weight:700;margin-top:4px;">${esc(a.reason || 'Adjustment')}</div>
                        <div style="font-size:10.5px;opacity:0.65;">${fmtDateTime(a.created_at)}</div>
                      </div>
                      <button type="button" data-del-adj="${esc(a.id)}"
                        style="border:none;background:#fff1f2;color:#be123c;font-size:11px;font-weight:800;padding:5px 9px;border-radius:8px;cursor:pointer;">
                        Delete
                      </button>
                    </div>
                  `;
                }).join('')
            }
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);

    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('aaAdjCloseX').onclick = () => wrap.remove();

    document.getElementById('aaAdjForm').onsubmit = async e => {
      e.preventDefault();
      const kind = document.getElementById('aaAdjKind').value;
      const rawPts = Math.abs(Number(document.getElementById('aaAdjPts').value) || 0);
      const reason = document.getElementById('aaAdjReason').value.trim();
      const catId = isTeam ? (document.getElementById('aaAdjCat')?.value || '') : '';
      if (!rawPts) { notify('Enter valid points.', true); return; }

      const signedPts = kind === 'minus' ? -rawPts : rawPts;
      const btn = document.getElementById('aaAdjSubmitBtn');
      btn.disabled = true;
      btn.textContent = 'Saving...';

      try {
        const payload = {
          wing: activeWing,
          target_type: targetType,
          team_id: isTeam ? String(targetId) : String(entity.team_id || ''),
          participant_id: isTeam ? '' : String(targetId),
          category_id: catId,
          points: signedPts,
          reason
        };
        const { error } = await db.from('point_adjustments').insert(payload);
        if (error) throw error;
        notify(`${fmtSigned(signedPts)} pts recorded for ${entity.name}!`);
        await loadAnalyticsData(true);
        openAdjustmentModal(targetType, targetId);
      } catch (err) {
        notify('Error: ' + err.message, true);
        btn.disabled = false;
        btn.textContent = '💾 Save Adjustment';
      }
    };

    wrap.querySelectorAll('[data-del-adj]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Delete this bonus/minus record?')) return;
        const id = btn.dataset.delAdj;
        try {
          const { error } = await db.from('point_adjustments').delete().eq('id', id);
          if (error) throw error;
          notify('Adjustment removed.');
          await loadAnalyticsData(true);
          openAdjustmentModal(targetType, targetId);
        } catch (err) {
          notify('Error: ' + err.message, true);
        }
      };
    });
  }

  // =========================================================
  // 5. PANEL 1: TEAMS & PIN — MULTI-MODE CATEGORY MATRIX + BONUS/MINUS
  // =========================================================
  function renderSplitCell(pVal, cpVal, entVal) {
    return `
      <div class="aa-split-cell">
        <span class="aa-split-row p ${pVal === 0 ? 'dim' : ''}"><span>P</span><span>${fmtNum(pVal)}</span></span>
        <span class="aa-split-row cp ${cpVal === 0 ? 'dim' : ''}"><span>CP</span><span>${fmtNum(cpVal)}</span></span>
        <span class="aa-split-row ent ${entVal === 0 ? 'dim' : ''}"><span>Ent</span><span>${fmtNum(entVal)}</span></span>
      </div>
    `;
  }

  function renderTeamsPanel() {
    const sec = document.getElementById('section-teams');
    if (!sec) return;

    let panel = document.getElementById('aaTeamsPanel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'aaTeamsPanel';
      panel.className = 'aa-panel';
      sec.appendChild(panel);
    }

    const { rows } = computeTeamAnalytics();
    const medals = ['🥇', '🥈', '🥉'];
    const summaryModes = [
      { id: 'published', label: '🚀 Published (P)' },
      { id: 'p_cp', label: '✅ P + CP' },
      { id: 'all', label: '📥 Entered Result' },
      { id: 'cp', label: '☑️ CP Only' },
      { id: 'draft', label: '✍️ Draft Only' }
    ];
    const catModes = [
      { id: 'all_split', label: '📊 All (P / CP / Entered)' },
      { id: 'all', label: '📥 Entered Result' },
      { id: 'cp', label: '☑️ CP' },
      { id: 'published', label: '🚀 P (Published)' },
      { id: 'p_cp', label: '✅ P + CP' },
      { id: 'draft', label: '✍️ Draft' }
    ];

    const isSplit = uiState.catMode === 'all_split';

    // Sort Category Matrix rows cleanly according to the selected Category View mode
    const catRows = [...rows].sort((a, b) => {
      const m = isSplit ? 'all' : uiState.catMode;
      const sa = pickModeScore(a, m, a.adjNet, uiState.teamIncludeAdj);
      const sb = pickModeScore(b, m, b.adjNet, uiState.teamIncludeAdj);
      return sb - sa || String(a.team.name).localeCompare(String(b.team.name));
    });

    panel.innerHTML = `
      <div class="aa-panel-head">
        <div>
          <h3 class="aa-panel-title">🏆 ${wingIcon} ${activeWing} Team Scoreboard, Category Matrix &amp; Bonus / Minus</h3>
          <p class="aa-panel-sub">Compare Published (P), Checked to Publish (CP), Entered Results, Category totals &amp; Disciplinary Adjustments</p>
        </div>
        <button type="button" id="aaTeamsRefresh" class="aa-pill">🔄 Sync Scores</button>
      </div>

      <div class="aa-toolbar">
        <div class="aa-pills">
          ${summaryModes.map(m => `
            <button type="button" class="aa-pill ${uiState.teamMode === m.id ? 'active' : ''}" data-tmode="${m.id}">
              ${m.label}
            </button>
          `).join('')}
        </div>
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;cursor:pointer;">
          <input id="aaTeamIncAdj" type="checkbox" ${uiState.teamIncludeAdj ? 'checked' : ''} style="width:15px;height:15px;accent-color:#4f46e5;" />
          Include Bonus / Minus (±)
        </label>
      </div>

      <!-- 1. Team P / CP / Draft / Bonus-Minus Summary -->
      <div class="aa-table-wrap" style="margin-bottom:20px;">
        <table class="aa-table">
          <thead>
            <tr>
              <th class="num">Rank</th>
              <th>Team</th>
              <th class="num">P (Published)</th>
              <th class="num">CP (Checked)</th>
              <th class="num">Draft (Unpub.)</th>
              <th class="num">Bonus / Minus</th>
              <th class="num">${esc(modeLabel(uiState.teamMode))} Total</th>
              <th class="num">Disciplinary / Bonus</th>
            </tr>
          </thead>
          <tbody>
            ${rows.length === 0
              ? `<tr><td colspan="8" style="text-align:center;padding:20px;opacity:0.7;">No teams added yet.</td></tr>`
              : rows.map(r => {
                  const rankCls = r.rank === 1 ? 'aa-r1' : (r.rank === 2 ? 'aa-r2' : (r.rank === 3 ? 'aa-r3' : 'aa-rn'));
                  const dotColor = r.team.color || '#4f46e5';
                  return `
                    <tr>
                      <td class="num"><span class="aa-rank-badge ${rankCls}">${medals[r.rank - 1] || ('#' + r.rank)}</span></td>
                      <td>
                        <div style="display:flex;align-items:center;gap:8px;">
                          <span style="width:11px;height:11px;border-radius:999px;background:${esc(dotColor)};flex-shrink:0;"></span>
                          <div>
                            <div style="font-weight:800;">${esc(r.team.name)}</div>
                            <div style="font-size:11px;opacity:0.65;">Code: ${esc(r.team.code || '-')}</div>
                          </div>
                        </div>
                      </td>
                      <td class="num"><span class="aa-badge aa-b-p">${fmtNum(r.p)}</span></td>
                      <td class="num"><span class="aa-badge aa-b-cp">${fmtNum(r.cp)}</span></td>
                      <td class="num"><span class="aa-badge aa-b-draft">${fmtNum(r.draft)}</span></td>
                      <td class="num">
                        <span class="aa-badge ${r.adjNet > 0 ? 'aa-b-pos' : (r.adjNet < 0 ? 'aa-b-neg' : 'aa-b-none')}">
                          ${fmtSigned(r.adjNet)}
                        </span>
                        ${r.adjList.length > 0 ? `<div style="font-size:10px;opacity:0.65;margin-top:2px;">${r.adjList.length} entry</div>` : ''}
                      </td>
                      <td class="num" style="font-size:16px;font-weight:900;color:${activeWing === 'Sports' ? '#059669' : '#4f46e5'};">
                        ${fmtNum(r.activeScore)}
                      </td>
                      <td class="num">
                        <button type="button" class="aa-adj-btn" data-team-adj="${esc(r.team.id)}">± Bonus / Minus</button>
                      </td>
                    </tr>
                  `;
                }).join('')
            }
          </tbody>
        </table>
      </div>

      <!-- 2. Category-wise Team Points Matrix with Dedicated P / CP / Entered Switcher -->
      <div class="aa-cat-head-bar">
        <div style="font-size:14px;font-weight:800;">
          📑 Category-wise Points Breakdown — <span style="color:${activeWing === 'Sports' ? '#059669' : '#4f46e5'};">${esc(modeLabel(uiState.catMode))}</span>
        </div>
        <div class="aa-pills">
          ${catModes.map(m => `
            <button type="button" class="aa-pill ${uiState.catMode === m.id ? 'active' : ''}" data-cmode="${m.id}">
              ${m.label}
            </button>
          `).join('')}
        </div>
      </div>

      <div class="aa-table-wrap">
        <table class="aa-table">
          <thead>
            <tr>
              <th>Team</th>
              ${state.categories.map(c => `<th class="num" title="${esc(c.name)}">${esc(c.name)}${c.code ? `<br><span style="font-weight:600;opacity:0.7;">(${esc(c.code)})</span>` : ''}</th>`).join('')}
              <th class="num">Overall ±</th>
              <th class="num">Grand Total</th>
            </tr>
          </thead>
          <tbody>
            ${catRows.length === 0
              ? `<tr><td colspan="${state.categories.length + 3}" style="text-align:center;padding:18px;opacity:0.7;">No team data available.</td></tr>`
              : catRows.map(r => {
                  const adj = uiState.teamIncludeAdj ? r.adjNet : 0;
                  const pTot = r.p + adj;
                  const cpTot = r.cp;
                  const entTot = r.p + r.cp + r.draft + adj;
                  const singleGrand = pickModeScore(r, uiState.catMode, r.adjNet, uiState.teamIncludeAdj);

                  return `
                    <tr>
                      <td style="font-weight:800;white-space:nowrap;">${esc(r.team.name)}</td>
                      ${state.categories.map(c => {
                        const b = r.byCat[String(c.id)] || { p: 0, cp: 0, draft: 0, adj: 0 };
                        const cAdj = uiState.teamIncludeAdj ? b.adj : 0;
                        if (isSplit) {
                          return `<td class="num">${renderSplitCell(b.p + cAdj, b.cp, b.p + b.cp + b.draft + cAdj)}</td>`;
                        }
                        const val = pickModeScore(b, uiState.catMode, b.adj, uiState.teamIncludeAdj);
                        return `<td class="num" style="font-weight:${val ? '800' : '500'};opacity:${val ? '1' : '0.45'};">${fmtNum(val)}</td>`;
                      }).join('')}
                      <td class="num">
                        <span class="aa-badge ${r.overallAdj > 0 ? 'aa-b-pos' : (r.overallAdj < 0 ? 'aa-b-neg' : 'aa-b-none')}">
                          ${fmtSigned(uiState.teamIncludeAdj ? r.overallAdj : 0)}
                        </span>
                      </td>
                      <td class="num" style="font-weight:900;font-size:14.5px;color:${activeWing === 'Sports' ? '#059669' : '#4f46e5'};">
                        ${isSplit ? renderSplitCell(pTot, cpTot, entTot) : fmtNum(singleGrand)}
                      </td>
                    </tr>
                  `;
                }).join('')
            }
          </tbody>
        </table>
      </div>
    `;

    document.getElementById('aaTeamsRefresh')?.addEventListener('click', () => loadAnalyticsData(false));
    panel.querySelectorAll('[data-tmode]').forEach(btn => {
      btn.onclick = () => { uiState.teamMode = btn.dataset.tmode; renderTeamsPanel(); };
    });
    panel.querySelectorAll('[data-cmode]').forEach(btn => {
      btn.onclick = () => { uiState.catMode = btn.dataset.cmode; renderTeamsPanel(); };
    });
    document.getElementById('aaTeamIncAdj')?.addEventListener('change', e => {
      uiState.teamIncludeAdj = e.target.checked;
      renderTeamsPanel();
    });
    panel.querySelectorAll('[data-team-adj]').forEach(btn => {
      btn.onclick = () => openAdjustmentModal('team', btn.dataset.teamAdj);
    });
  }

  // =========================================================
  // 6. PANEL 2: PARTICIPANTS — P / CP / DRAFT / BONUS + DUAL RANKS
  // =========================================================
  function renderParticipantsPanel() {
    const sec = document.getElementById('section-participants');
    if (!sec) return;

    let panel = document.getElementById('aaParticipantsPanel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'aaParticipantsPanel';
      panel.className = 'aa-panel';
      sec.appendChild(panel);
    }

    const allRows = computeParticipantAnalytics();
    const q = uiState.partSearch.trim().toLowerCase();

    const filtered = allRows.filter(r => {
      if (uiState.partCat && String(r.participant.category_id) !== uiState.partCat) return false;
      if (uiState.partTeam && String(r.participant.team_id) !== uiState.partTeam) return false;
      if (q) {
        const hay = `${r.participant.name || ''} ${r.participant.chest_no || ''} ${r.team ? r.team.name : ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (uiState.partSort === 'chest') {
      filtered.sort((a, b) => String(a.participant.chest_no || '').localeCompare(String(b.participant.chest_no || ''), undefined, { numeric: true }));
    } else if (uiState.partSort === 'name') {
      filtered.sort((a, b) => String(a.participant.name || '').localeCompare(String(b.participant.name || '')));
    } else {
      filtered.sort((a, b) =>
        b.activeScore - a.activeScore ||
        b.firsts - a.firsts ||
        b.indWins - a.indWins ||
        String(a.participant.chest_no || '').localeCompare(String(b.participant.chest_no || ''), undefined, { numeric: true })
      );
    }

    const modes = [
      { id: 'published', label: '🚀 P Points' },
      { id: 'p_cp', label: '✅ P + CP' },
      { id: 'all', label: '📥 Entered Result' },
      { id: 'cp', label: '☑️ CP Only' },
      { id: 'draft', label: '✍️ Draft Only' }
    ];

    const medals = ['🥇', '🥈', '🥉'];

    panel.innerHTML = `
      <div class="aa-panel-head">
        <div>
          <h3 class="aa-panel-title">⭐ ${wingIcon} ${activeWing} Participant Points, Bonus &amp; Dual Rankings</h3>
          <p class="aa-panel-sub">Shows Individual P Points, CP Points, Drafts, Personal Bonus/Minus, Category Rank &amp; Overall Rank</p>
        </div>
        <button type="button" id="aaPartRefresh" class="aa-pill">🔄 Sync</button>
      </div>

      <div class="aa-toolbar">
        <div class="aa-pills">
          ${modes.map(m => `
            <button type="button" class="aa-pill ${uiState.partMode === m.id ? 'active' : ''}" data-pmode="${m.id}">
              ${m.label}
            </button>
          `).join('')}
        </div>
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;cursor:pointer;">
          <input id="aaPartIncAdj" type="checkbox" ${uiState.partIncludeAdj ? 'checked' : ''} style="width:15px;height:15px;accent-color:#4f46e5;" />
          Include Bonus / Minus (±)
        </label>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
        <input id="aaPartSearch" class="aa-filter-inp" type="text" value="${esc(uiState.partSearch)}"
          placeholder="Search student name or chest no..." style="flex:1;min-width:190px;" />
        <select id="aaPartCat" class="aa-filter-sel">
          <option value="">All Categories</option>
          ${state.categories.map(c => `<option value="${esc(c.id)}" ${uiState.partCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
        <select id="aaPartTeam" class="aa-filter-sel">
          <option value="">All Teams</option>
          ${state.teams.map(t => `<option value="${esc(t.id)}" ${uiState.partTeam === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
        </select>
        <select id="aaPartSort" class="aa-filter-sel">
          <option value="rank" ${uiState.partSort === 'rank' ? 'selected' : ''}>Sort: Top Rank</option>
          <option value="chest" ${uiState.partSort === 'chest' ? 'selected' : ''}>Sort: Chest No</option>
          <option value="name" ${uiState.partSort === 'name' ? 'selected' : ''}>Sort: Name A–Z</option>
        </select>
      </div>

      <div class="aa-table-wrap">
        <table class="aa-table">
          <thead>
            <tr>
              <th class="num">All Rank</th>
              <th class="num">Cat Rank</th>
              <th>Participant</th>
              <th class="num">P Pts</th>
              <th class="num">CP Pts</th>
              <th class="num">Draft Pts</th>
              <th class="num">Bonus ±</th>
              <th class="num">Total (${esc(modeLabel(uiState.partMode))})</th>
              <th class="num">Action</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.length === 0
              ? `<tr><td colspan="9" style="text-align:center;padding:22px;opacity:0.7;">No participants match this filter.</td></tr>`
              : filtered.slice(0, 250).map(r => {
                  const oRank = r.overallRank;
                  const cRank = r.catRank;
                  const oCls = oRank === 1 ? 'aa-r1' : (oRank === 2 ? 'aa-r2' : (oRank === 3 ? 'aa-r3' : 'aa-rn'));
                  const cCls = cRank === 1 ? 'aa-r1' : (cRank === 2 ? 'aa-r2' : (cRank === 3 ? 'aa-r3' : 'aa-rn'));
                  return `
                    <tr>
                      <td class="num">
                        ${oRank ? `<span class="aa-rank-badge ${oCls}">${medals[oRank - 1] || ('#' + oRank)}</span>` : '<span style="opacity:0.4;">—</span>'}
                      </td>
                      <td class="num">
                        ${cRank ? `<span class="aa-rank-badge ${cCls}">#${cRank}${r.cat && r.cat.code ? ' ' + esc(r.cat.code) : ''}</span>` : '<span style="opacity:0.4;">—</span>'}
                      </td>
                      <td>
                        <div style="font-weight:800;">
                          <span style="color:#4f46e5;margin-right:5px;">#${esc(r.participant.chest_no || '-')}</span>
                          ${esc(r.participant.name)}
                        </div>
                        <div style="font-size:11px;opacity:0.72;">
                          ${esc(r.team ? r.team.name : '-')} ${r.cat ? '• ' + esc(r.cat.name) : ''}
                          ${r.teamOnlyWins > 0 ? ` • <span style="color:#b45309;font-weight:700;">+${r.teamOnlyWins} Group/Team win</span>` : ''}
                        </div>
                      </td>
                      <td class="num"><span class="aa-badge aa-b-p">${fmtNum(r.p)}</span></td>
                      <td class="num"><span class="aa-badge aa-b-cp">${fmtNum(r.cp)}</span></td>
                      <td class="num"><span class="aa-badge aa-b-draft">${fmtNum(r.draft)}</span></td>
                      <td class="num">
                        <span class="aa-badge ${r.adjNet > 0 ? 'aa-b-pos' : (r.adjNet < 0 ? 'aa-b-neg' : 'aa-b-none')}">
                          ${fmtSigned(r.adjNet)}
                        </span>
                      </td>
                      <td class="num" style="font-size:15px;font-weight:900;color:${activeWing === 'Sports' ? '#059669' : '#4f46e5'};">
                        ${fmtNum(r.activeScore)}
                      </td>
                      <td class="num">
                        <button type="button" class="aa-adj-btn" data-part-adj="${esc(r.participant.id)}">± Bonus</button>
                      </td>
                    </tr>
                  `;
                }).join('')
            }
          </tbody>
        </table>
      </div>
      ${filtered.length > 250 ? `<div style="margin-top:8px;font-size:11.5px;opacity:0.7;text-align:right;">Showing first 250 of ${filtered.length} participants — use search or category filter to narrow down.</div>` : ''}
    `;

    document.getElementById('aaPartRefresh')?.addEventListener('click', () => loadAnalyticsData(false));
    panel.querySelectorAll('[data-pmode]').forEach(btn => {
      btn.onclick = () => { uiState.partMode = btn.dataset.pmode; renderParticipantsPanel(); };
    });
    document.getElementById('aaPartIncAdj')?.addEventListener('change', e => {
      uiState.partIncludeAdj = e.target.checked;
      renderParticipantsPanel();
    });

    const searchEl = document.getElementById('aaPartSearch');
    if (searchEl) {
      searchEl.oninput = e => {
        uiState.partSearch = e.target.value;
        renderParticipantsPanel();
        const fresh = document.getElementById('aaPartSearch');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }
    document.getElementById('aaPartCat')?.addEventListener('change', e => { uiState.partCat = e.target.value; renderParticipantsPanel(); });
    document.getElementById('aaPartTeam')?.addEventListener('change', e => { uiState.partTeam = e.target.value; renderParticipantsPanel(); });
    document.getElementById('aaPartSort')?.addEventListener('change', e => { uiState.partSort = e.target.value; renderParticipantsPanel(); });
    panel.querySelectorAll('[data-part-adj]').forEach(btn => {
      btn.onclick = () => openAdjustmentModal('participant', btn.dataset.partAdj);
    });
  }

  // =========================================================
  // 7. PANEL 3: ITEMS — CODE, SCHEDULE, STATUS, PUBLISHED TIME & TEAM POINTS
  // =========================================================
  function injectItemCodeInput() {
    const sec = document.getElementById('section-items');
    if (!sec || document.getElementById('aaNewItemCode')) return;
    const nameInp = sec.querySelector('input[type="text"]');
    if (!nameInp || !nameInp.parentElement) return;

    const codeInp = document.createElement('input');
    codeInp.id = 'aaNewItemCode';
    codeInp.type = 'text';
    codeInp.placeholder = 'Code (e.g. A101)';
    codeInp.className = nameInp.className;
    codeInp.style.maxWidth = '145px';
    codeInp.style.textTransform = 'uppercase';
    nameInp.parentElement.insertBefore(codeInp, nameInp);
  }

  function renderItemsPanel() {
    const sec = document.getElementById('section-items');
    if (!sec) return;
    injectItemCodeInput();

    let panel = document.getElementById('aaItemsPanel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'aaItemsPanel';
      panel.className = 'aa-panel';
      sec.appendChild(panel);
    }

    const { rows: teamTotals } = computeTeamAnalytics();
    const q = uiState.itemSearch.trim().toLowerCase();

    const enrichedItems = state.items.map(it => {
      const cat = state.catsById[String(it.category_id)] || null;
      const rStatus = getEffectiveResultStatus(it);
      const sStatus = getItemScheduleStatus(it);
      const itemType = getItemType(it);
      const teamPts = {};
      state.teams.forEach(t => { teamPts[String(t.id)] = 0; });

      const itemResults = state.resultsByItem[String(it.id)] || [];
      itemResults.forEach(r => {
        const part = state.partsById[String(r.participant_id)];
        const tid = String(r.team_id || (part && part.team_id) || '');
        if (tid && tid in teamPts) {
          teamPts[tid] += Number(r.points) || 0;
        }
      });

      return { item: it, cat, rStatus, sStatus, itemType, teamPts, resCount: itemResults.length };
    });

    const filtered = enrichedItems.filter(row => {
      if (uiState.itemCat && String(row.item.category_id) !== uiState.itemCat) return false;
      if (uiState.itemType && row.itemType.toLowerCase() !== uiState.itemType.toLowerCase()) return false;
      if (uiState.itemStatus) {
        if (uiState.itemStatus === 'double' && !row.item.is_double_entered) return false;
        else if (uiState.itemStatus === 'locked' && !row.item.is_locked) return false;
        else if (!['double', 'locked'].includes(uiState.itemStatus) && row.rStatus !== uiState.itemStatus) return false;
      }
      if (uiState.itemSched && row.sStatus.code !== uiState.itemSched) return false;
      if (q) {
        const hay = `${row.item.item_code || ''} ${row.item.name || ''} ${row.cat ? row.cat.name : ''} ${row.itemType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const visibleSum = {};
    state.teams.forEach(t => { visibleSum[String(t.id)] = 0; });
    filtered.forEach(row => {
      state.teams.forEach(t => { visibleSum[String(t.id)] += row.teamPts[String(t.id)] || 0; });
    });

    const typeBadgeClass = t => {
      if (/kulliy/i.test(t)) return 'aa-b-kul';
      if (/general/i.test(t)) return 'aa-b-gen';
      if (/group|team/i.test(t)) return 'aa-b-grp';
      return 'aa-b-ind';
    };

    panel.innerHTML = `
      <div class="aa-panel-head">
        <div>
          <h3 class="aa-panel-title">📋 ${wingIcon} ${activeWing} Master Program Matrix (Schedule, Status, Time &amp; Team Points)</h3>
          <p class="aa-panel-sub">Inspect every program's code, schedule status, publish timestamp, and team-wise points — switch P / CP / Draft instantly to steer live standings</p>
        </div>
        <button type="button" id="aaItemsRefresh" class="aa-pill">🔄 Sync Matrix</button>
      </div>

      ${teamTotals.length > 0 ? `
        <div class="aa-impact-strip">
          ${teamTotals.map((t, idx) => `
            <div class="aa-impact-card">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <span style="font-weight:800;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                  #${idx + 1} ${esc(t.team.name)}
                </span>
                <span class="aa-badge aa-b-p">P: ${fmtNum(t.p + t.adjNet)}</span>
              </div>
              <div style="display:flex;gap:8px;margin-top:6px;font-size:11px;font-weight:700;opacity:0.8;flex-wrap:wrap;">
                <span style="color:#0284c7;">+CP: ${fmtNum(t.cp)}</span>
                <span style="color:#d97706;">+Draft: ${fmtNum(t.draft)}</span>
                <span style="color:#4f46e5;">Entered: ${fmtNum(t.p + t.cp + t.draft + t.adjNet)}</span>
              </div>
            </div>
          `).join('')}
        </div>
      ` : ''}

      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
        <input id="aaItemSearch" class="aa-filter-inp" type="text" value="${esc(uiState.itemSearch)}"
          placeholder="Search code, program name, category..." style="flex:1;min-width:190px;" />
        <select id="aaItemCat" class="aa-filter-sel">
          <option value="">All Categories</option>
          ${state.categories.map(c => `<option value="${esc(c.id)}" ${uiState.itemCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
        <select id="aaItemType" class="aa-filter-sel">
          <option value="">All Types</option>
          <option value="Individual" ${uiState.itemType === 'Individual' ? 'selected' : ''}>Individual</option>
          <option value="Group" ${uiState.itemType === 'Group' ? 'selected' : ''}>Group / Team</option>
          <option value="General" ${uiState.itemType === 'General' ? 'selected' : ''}>General</option>
          <option value="Kulliyya" ${uiState.itemType === 'Kulliyya' ? 'selected' : ''}>Kulliyya</option>
        </select>
        <select id="aaItemStatus" class="aa-filter-sel">
          <option value="">All Result Status</option>
          <option value="published" ${uiState.itemStatus === 'published' ? 'selected' : ''}>🚀 Published (P)</option>
          <option value="checked" ${uiState.itemStatus === 'checked' ? 'selected' : ''}>✅ Checked to Publish (CP)</option>
          <option value="entering" ${uiState.itemStatus === 'entering' ? 'selected' : ''}>✍️ Entering (Draft)</option>
          <option value="not_entered" ${uiState.itemStatus === 'not_entered' ? 'selected' : ''}>📋 Not Entered</option>
          <option value="double" ${uiState.itemStatus === 'double' ? 'selected' : ''}>🔁 Double Entered</option>
          <option value="locked" ${uiState.itemStatus === 'locked' ? 'selected' : ''}>🔒 Locked</option>
        </select>
        <select id="aaItemSched" class="aa-filter-sel">
          <option value="">All Schedules</option>
          <option value="ongoing" ${uiState.itemSched === 'ongoing' ? 'selected' : ''}>🔴 Ongoing</option>
          <option value="scheduled" ${uiState.itemSched === 'scheduled' ? 'selected' : ''}>📅 Scheduled</option>
          <option value="completed" ${uiState.itemSched === 'completed' ? 'selected' : ''}>✅ Conducted</option>
          <option value="not_scheduled" ${uiState.itemSched === 'not_scheduled' ? 'selected' : ''}>⚪ Not Scheduled</option>
        </select>
      </div>

      <div class="aa-table-wrap">
        <table class="aa-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Program &amp; Category</th>
              <th>Schedule Status</th>
              <th>Result Status (P / CP)</th>
              <th>Published Date &amp; Time</th>
              ${state.teams.map(t => `<th class="num" title="${esc(t.name)}">${esc(t.code || t.name)}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${filtered.length === 0
              ? `<tr><td colspan="${5 + state.teams.length}" style="text-align:center;padding:22px;opacity:0.7;">No programs match this filter.</td></tr>`
              : filtered.map(row => {
                  const it = row.item;
                  const st = row.rStatus;
                  const isNonStage = it.stage_type === 'Non-Stage';
                  const pubTime = st === 'published'
                    ? (it.published_at ? fmtDateTime(it.published_at) : (it.updated_at ? fmtDateTime(it.updated_at) : 'Published'))
                    : '—';

                  return `
                    <tr data-aa-item="${esc(it.id)}">
                      <td>
                        <button type="button" class="aa-code-btn" data-edit-code="${esc(it.id)}" title="Click to edit Item Code">
                          ${it.item_code ? esc(it.item_code) : '+ Code'}
                        </button>
                      </td>
                      <td>
                        <div style="font-weight:800;font-size:13px;">${esc(it.name)}</div>
                        <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;">
                          ${row.cat ? `<span class="aa-badge aa-b-none">${esc(row.cat.name)}</span>` : ''}
                          <span class="aa-badge ${typeBadgeClass(row.itemType)}">${esc(row.itemType)}</span>
                          <span class="aa-badge aa-b-none">${isNonStage ? '✍️ Non-Stage' : '🎭 Stage'}</span>
                        </div>
                      </td>
                      <td>
                        <div style="font-weight:700;font-size:11.5px;">${row.sStatus.label}</div>
                        <div style="font-size:10.5px;opacity:0.7;margin-top:2px;">${esc(row.sStatus.detail)}</div>
                      </td>
                      <td>
                        <div style="display:flex;flex-direction:column;gap:5px;">
                          <select class="aa-status-sel" data-item-st="${esc(it.id)}">
                            <option value="not_entered" ${st === 'not_entered' ? 'selected' : ''}>📋 Not Entered</option>
                            <option value="entering" ${st === 'entering' ? 'selected' : ''}>✍️ Draft</option>
                            <option value="checked" ${st === 'checked' ? 'selected' : ''}>✅ CP (Checked)</option>
                            <option value="published" ${st === 'published' ? 'selected' : ''}>🚀 Published (P)</option>
                          </select>
                          <div style="display:flex;gap:4px;">
                            <button type="button" class="aa-mini-btn ${it.is_double_entered ? 'on-dbl' : ''}" data-item-dbl="${esc(it.id)}" title="Toggle Double Entered">🔁 Dbl</button>
                            <button type="button" class="aa-mini-btn ${it.is_locked ? 'on-lck' : ''}" data-item-lck="${esc(it.id)}" title="Toggle Locked">${it.is_locked ? '🔒 Locked' : '🔓 Lock'}</button>
                          </div>
                        </div>
                      </td>
                      <td style="font-size:11.5px;white-space:nowrap;">
                        ${st === 'published'
                          ? `<span class="aa-badge aa-b-p">🕒 ${esc(pubTime)}</span>`
                          : `<span style="opacity:0.45;">Not published</span>`
                        }
                      </td>
                      ${state.teams.map(t => {
                        const pts = row.teamPts[String(t.id)] || 0;
                        return `
                          <td class="num">
                            ${pts > 0
                              ? `<span class="aa-badge ${st === 'published' ? 'aa-b-p' : (st === 'checked' ? 'aa-b-cp' : 'aa-b-draft')}">${fmtNum(pts)}</span>`
                              : `<span style="opacity:0.35;">0</span>`
                            }
                          </td>
                        `;
                      }).join('')}
                    </tr>
                  `;
                }).join('')
            }
          </tbody>
          ${filtered.length > 0 && state.teams.length > 0 ? `
            <tfoot>
              <tr>
                <td colspan="5" style="text-align:right;">Visible Programs Total (${filtered.length} items):</td>
                ${state.teams.map(t => `<td class="num" style="color:${activeWing === 'Sports' ? '#059669' : '#4f46e5'};">${fmtNum(visibleSum[String(t.id)] || 0)}</td>`).join('')}
              </tr>
            </tfoot>
          ` : ''}
        </table>
      </div>
    `;

    document.getElementById('aaItemsRefresh')?.addEventListener('click', () => loadAnalyticsData(false));

    const searchEl = document.getElementById('aaItemSearch');
    if (searchEl) {
      searchEl.oninput = e => {
        uiState.itemSearch = e.target.value;
        renderItemsPanel();
        const fresh = document.getElementById('aaItemSearch');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }
    document.getElementById('aaItemCat')?.addEventListener('change', e => { uiState.itemCat = e.target.value; renderItemsPanel(); });
    document.getElementById('aaItemType')?.addEventListener('change', e => { uiState.itemType = e.target.value; renderItemsPanel(); });
    document.getElementById('aaItemStatus')?.addEventListener('change', e => { uiState.itemStatus = e.target.value; renderItemsPanel(); });
    document.getElementById('aaItemSched')?.addEventListener('change', e => { uiState.itemSched = e.target.value; renderItemsPanel(); });

    panel.querySelectorAll('[data-edit-code]').forEach(btn => {
      btn.onclick = async () => {
        const it = state.itemsById[btn.dataset.editCode];
        if (!it) return;
        const nextCode = prompt(`Enter Program Code for "${it.name}" (e.g. A101):`, it.item_code || '');
        if (nextCode === null) return;
        const clean = nextCode.trim().toUpperCase();
        it.item_code = clean;
        renderItemsPanel();
        try {
          const { error } = await db.from('items').update({ item_code: clean }).eq('id', it.id);
          if (error) throw error;
          notify(`Program code updated to "${clean || '(empty)'}"!`);
        } catch (err) {
          notify('Error: ' + err.message, true);
        }
      };
    });

    panel.querySelectorAll('[data-item-st]').forEach(sel => {
      sel.onchange = async () => {
        const it = state.itemsById[sel.dataset.itemSt];
        if (!it) return;
        const nextSt = sel.value;
        const patch = {
          result_status: nextSt,
          published_at: nextSt === 'published' ? new Date().toISOString() : null
        };
        Object.assign(it, patch);
        renderAllPanels();
        try {
          const { error } = await db.from('items').update(patch).eq('id', it.id);
          if (error) throw error;
          notify(nextSt === 'published'
            ? `🚀 "${it.name}" Published at ${fmtDateTime(patch.published_at)}!`
            : `Updated "${it.name}" status!`);
        } catch (err) {
          notify('Error: ' + err.message, true);
          loadAnalyticsData(true);
        }
      };
    });

    panel.querySelectorAll('[data-item-dbl]').forEach(btn => {
      btn.onclick = async () => {
        const it = state.itemsById[btn.dataset.itemDbl];
        if (!it) return;
        const nextVal = !it.is_double_entered;
        it.is_double_entered = nextVal;
        renderItemsPanel();
        try {
          const { error } = await db.from('items').update({ is_double_entered: nextVal }).eq('id', it.id);
          if (error) throw error;
          notify(`"${it.name}" Double Entered: ${nextVal ? 'Yes' : 'No'}`);
        } catch (err) {
          notify('Error: ' + err.message, true);
        }
      };
    });

    panel.querySelectorAll('[data-item-lck]').forEach(btn => {
      btn.onclick = async () => {
        const it = state.itemsById[btn.dataset.itemLck];
        if (!it) return;
        const nextVal = !it.is_locked;
        it.is_locked = nextVal;
        renderItemsPanel();
        try {
          const { error } = await db.from('items').update({ is_locked: nextVal }).eq('id', it.id);
          if (error) throw error;
          notify(`"${it.name}" ${nextVal ? 'Locked' : 'Unlocked'}!`);
        } catch (err) {
          notify('Error: ' + err.message, true);
        }
      };
    });
  }

  function renderAllPanels() {
    renderTeamsPanel();
    renderParticipantsPanel();
    renderItemsPanel();
  }

  // =========================================================
  // 8. BOOTSTRAP
  // =========================================================
  function boot() {
    injectStyles();
    injectItemCodeInput();
    loadAnalyticsData(true);
    setTimeout(() => {
      injectItemCodeInput();
      loadAnalyticsData(true);
    }, 700);

    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (!btn) return;
      const t = btn.textContent || '';
      if (/Teams|Items|Participants/i.test(t) && /^[245]\./.test(t.trim())) {
        loadAnalyticsData(true);
      }
    });

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) setTimeout(() => loadAnalyticsData(true), 450);
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();