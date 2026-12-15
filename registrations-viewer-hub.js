// registrations-viewer-hub.js - Dual Module:
// PART A (Team Portal -> "View Other Teams"):
//   Strictly Read-Only viewer of other teams' registered programs, candidates (with photos) & exact registration Date & Time
//   + clean switcher to toggle between "Other Teams Registrations" and native "Live Standings".
// PART B (Admin Panel -> "5. Participants"):
//   Complete All-Teams Program Registrations & Timestamps Master Hub with Multi-Filters (Team, Category, Program, Stage, Date, Search, Sort),
//   3 Structured Views (Detailed Log, Program-Wise, Team-Wise), and full Copy/Paste, PDF, Excel, Email & WhatsApp Sharing!
(function () {
  if (window.__rvhModuleLoaded) return;
  window.__rvhModuleLoaded = true;

  const path = window.location.pathname.toLowerCase();
  const isAdminPage = path.includes('admin');
  const isTeamPage = path.includes('team') && !isAdminPage;
  if (!isAdminPage && !isTeamPage) return;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const wingIcon = isSports ? '⚽' : '🎨';

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else if (isError) alert(msg);
  }

  function getAdmNo(p) {
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
  }

  function compareAdm(a, b) {
    const ra = getAdmNo(a);
    const rb = getAdmNo(b);
    const na = parseInt((ra.match(/\d+/) || ['999999999'])[0], 10);
    const nb = parseInt((rb.match(/\d+/) || ['999999999'])[0], 10);
    return na - nb || ra.localeCompare(rb) || String(a.name || '').localeCompare(String(b.name || ''));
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

  function isNonStageItem(item) {
    return /non[\s_-]*stage/i.test(String((item && item.stage_type) || ''));
  }

  function getRawRegTs(reg) {
    return (reg && (reg.registered_at || reg.created_at || reg.inserted_at || reg.updated_at)) || '';
  }

  function getRegEpoch(reg) {
    const raw = getRawRegTs(reg);
    if (!raw) return 0;
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : 0;
  }

  function formatRegDateTime(reg) {
    const raw = getRawRegTs(reg);
    if (!raw) return '—';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  }

  function formatRegDateKey(reg) {
    const raw = getRawRegTs(reg);
    if (!raw) return '';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function getFestBrandInfo() {
    if (typeof window.getFestBranding === 'function') {
      try {
        const b = window.getFestBranding(activeWing);
        if (b && b.name) return b;
      } catch (_) {}
    }
    const titleBase = String(document.title || '').split('—')[0].split('-')[0].trim();
    return {
      name: titleBase || (isSports ? 'Sports Meet' : 'Arts Fest'),
      venue: '',
      year: '',
      logo: ''
    };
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

  async function callSecureRpc(fnName, params) {
    if (typeof db !== 'undefined' && db && typeof db.rpc === 'function') {
      const { data, error } = await db.rpc(fnName, params);
      if (error) throw new Error(error.message || `RPC ${fnName} failed`);
      return data;
    }
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    const res = await prevFetch(`${baseUrl}/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
    if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
    return res.json();
  }

  // =========================================================
  // SHARED STYLES
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('rvhHubStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'rvhHubStyles';
      style.textContent = `
        [data-rvh-hidden="1"],
        [data-rvh-adm-hidden="1"] {
          display: none !important;
        }
        html body div#rvhOtherTeamsRoot[data-rvh-visible="1"] {
          display: block !important;
          visibility: visible !important;
          opacity: 1 !important;
        }
        html body div#rvhOtherTeamsRoot[data-rvh-visible="0"] {
          display: none !important;
        }

        .rvh-wrap {
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
          margin: 12px 0 22px;
        }
        .rvh-shell {
          background: rgba(255, 255, 255, 0.98);
          border: 1.5px solid #e2e8f0;
          border-radius: 22px;
          padding: 18px 20px;
          box-shadow: 0 14px 36px -20px rgba(15, 23, 42, 0.14);
        }
        body.fest-dark .rvh-shell {
          background: rgba(15, 23, 42, 0.96);
          border-color: #334155;
          color: #f8fafc;
        }

        /* Top Switcher Bar (for Admin 5. Participants & Team View Other Teams) */
        .rvh-tabbar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          margin-bottom: 14px;
          padding: 9px 12px;
          border-radius: 16px;
          background: #f8fafc;
          border: 1.5px solid #e2e8f0;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
        }
        body.fest-dark .rvh-tabbar {
          background: #0f172a;
          border-color: #334155;
        }
        .rvh-tab-group {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
        }
        html body button.rvh-tab[type="button"] {
          border: 1.5px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #334155 !important;
          -webkit-text-fill-color: #334155 !important;
          padding: 8px 14px;
          border-radius: 11px;
          font-size: 12.5px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          transition: all 0.14s ease;
        }
        body.fest-dark button.rvh-tab[type="button"] {
          background-color: #1e293b !important;
          border-color: #475569 !important;
          color: #e2e8f0 !important;
          -webkit-text-fill-color: #e2e8f0 !important;
        }
        html body button.rvh-tab.active[type="button"] {
          border-color: transparent !important;
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5, #7c3aed) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          box-shadow: 0 6px 16px -6px rgba(79, 70, 229, 0.52);
        }
        html body[data-fest-wing="Sports"] button.rvh-tab.active[type="button"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        }

        .rvh-head {
          display: flex;
          flex-wrap: wrap;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          padding-bottom: 14px;
          margin-bottom: 14px;
          border-bottom: 1px solid #e2e8f0;
        }
        body.fest-dark .rvh-head { border-color: #1e293b; }
        .rvh-title {
          margin: 0;
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 19px;
          font-weight: 900;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .rvh-sub {
          margin: 3px 0 0;
          font-size: 12px;
          opacity: 0.76;
          font-weight: 600;
        }

        .rvh-actions { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; }
        html body button.rvh-btn[type="button"] {
          border: 1px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          padding: 7.5px 12px;
          border-radius: 10px;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          white-space: nowrap;
        }
        body.fest-dark button.rvh-btn[type="button"] {
          background-color: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }
        html body button.rvh-btn.copy[type="button"] {
          border: 1.5px solid #c7d2fe !important;
          background-color: #eef2ff !important;
          color: #3730a3 !important;
          -webkit-text-fill-color: #3730a3 !important;
        }
        html body button.rvh-btn.pdf[type="button"] {
          border: none !important;
          background-color: #e11d48 !important;
          background-image: linear-gradient(135deg, #e11d48, #be123c) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.rvh-btn.excel[type="button"] {
          border: none !important;
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #047857) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.rvh-btn.email[type="button"] {
          border: none !important;
          background-color: #0284c7 !important;
          background-image: linear-gradient(135deg, #0284c7, #0369a1) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.rvh-btn.wa[type="button"] {
          border: none !important;
          background-color: #16a34a !important;
          background-image: linear-gradient(135deg, #16a34a, #15803d) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }

        .rvh-stats {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
          gap: 10px;
          margin-bottom: 14px;
        }
        .rvh-stat {
          padding: 11px 13px;
          border-radius: 14px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
        }
        body.fest-dark .rvh-stat { background: #1e293b; border-color: #334155; }
        .rvh-stat-lbl { font-size: 10.5px; font-weight: 800; text-transform: uppercase; opacity: 0.7; }
        .rvh-stat-val { font-family: 'Outfit', sans-serif; font-size: 20px; font-weight: 900; margin-top: 2px; }

        .rvh-filters {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          padding: 11px 12px;
          border-radius: 14px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          margin-bottom: 14px;
        }
        body.fest-dark .rvh-filters { background: rgba(30, 41, 59, 0.55); border-color: #334155; }
        .rvh-inp, .rvh-sel {
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 10px !important;
          padding: 7px 10px !important;
          font-size: 12px !important;
          font-weight: 700 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          outline: none;
          box-sizing: border-box;
          font-family: inherit;
        }
        .rvh-filters .rvh-inp { flex: 2 1 190px; min-width: 165px; }
        .rvh-filters .rvh-sel { flex: 1 1 130px; min-width: 115px; }
        body.fest-dark .rvh-inp, body.fest-dark .rvh-sel {
          background: #0f172a !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
        }

        /* Read-Only Cards Grid (Team Portal View Other Teams) */
        .rvh-card-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
          gap: 13px;
        }
        @media (max-width: 560px) { .rvh-card-grid { grid-template-columns: 1fr; } }

        .rvh-card {
          border: 1.5px solid #e2e8f0;
          border-radius: 18px;
          background: #ffffff;
          overflow: hidden;
        }
        body.fest-dark .rvh-card { background: #0f172a; border-color: #334155; }
        .rvh-card-head {
          padding: 11px 14px;
          background: #f8fafc;
          border-bottom: 1px solid #e2e8f0;
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 8px;
        }
        body.fest-dark .rvh-card-head { background: rgba(30, 41, 59, 0.72); border-color: #334155; }
        .rvh-card-body {
          padding: 11px 13px;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        .rvh-ro-entry {
          display: flex;
          align-items: center;
          gap: 9px;
          padding: 8px 10px;
          border-radius: 12px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
        }
        body.fest-dark .rvh-ro-entry { background: #1e293b; border-color: #334155; }

        .rvh-av {
          width: 34px; height: 34px; border-radius: 10px; object-fit: cover;
          border: 1.5px solid #cbd5e1; flex-shrink: 0; background: #fff;
        }
        .rvh-av-init {
          width: 34px; height: 34px; border-radius: 10px; background: #e0e7ff; color: #3730a3;
          display: inline-flex; align-items: center; justify-content: center;
          font-size: 11px; font-weight: 900; flex-shrink: 0;
        }
        .rvh-av-xs {
          width: 26px; height: 26px; border-radius: 7px; object-fit: cover;
          border: 1px solid #cbd5e1; vertical-align: middle; margin-right: 6px;
        }
        body.fest-dark .rvh-av-init { background: #312e81; color: #e0e7ff; }

        /* Clean Admin Data Table */
        .rvh-tbl-wrap {
          width: 100%;
          overflow-x: auto;
          border: 1.5px solid #e2e8f0;
          border-radius: 15px;
          background: #ffffff;
        }
        body.fest-dark .rvh-tbl-wrap { background: #0f172a; border-color: #334155; }
        .rvh-tbl {
          width: 100%;
          border-collapse: collapse;
          font-size: 12px;
        }
        .rvh-tbl th {
          background: #f1f5f9 !important;
          color: #334155 !important;
          padding: 9px 10px !important;
          text-align: left;
          font-size: 10.5px;
          font-weight: 800;
          text-transform: uppercase;
          border-bottom: 1.5px solid #e2e8f0 !important;
          white-space: nowrap;
        }
        .rvh-tbl td {
          padding: 8px 10px !important;
          border-bottom: 1px solid #f1f5f9 !important;
          vertical-align: middle;
        }
        .rvh-tbl tbody tr:nth-child(even) { background: rgba(248, 250, 252, 0.72); }
        .rvh-tbl tbody tr:hover { background: rgba(238, 242, 255, 0.5); }
        body.fest-dark .rvh-tbl th { background: #1e293b !important; color: #e2e8f0 !important; border-color: #334155 !important; }
        body.fest-dark .rvh-tbl td { border-color: rgba(51, 65, 85, 0.5) !important; }
        body.fest-dark .rvh-tbl tbody tr:nth-child(even) { background: rgba(30, 41, 59, 0.35); }

        .rvh-badge {
          display: inline-flex; align-items: center; gap: 3px;
          padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 800; white-space: nowrap;
        }
        .rvh-b-blue { background: #dbeafe; color: #1d4ed8; }
        .rvh-b-green { background: #dcfce7; color: #166534; }
        .rvh-b-amber { background: #fef3c7; color: #92400e; }
        .rvh-b-purple { background: #f3e8ff; color: #6b21a8; }
        .rvh-b-slate { background: #e2e8f0; color: #334155; }
        .rvh-b-teal { background: #ccfbf1; color: #0f766e; }
        body.fest-dark .rvh-b-slate { background: #1e293b; color: #cbd5e1; }

        .rvh-ts {
          font-size: 10.5px;
          font-weight: 700;
          color: #475569;
          white-space: nowrap;
        }
        body.fest-dark .rvh-ts { color: #94a3b8; }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================================
  // PART A: TEAM PORTAL — "View Other Teams" (STRICTLY READ-ONLY WITH TIMESTAMPS)
  // =========================================================================
  if (isTeamPage) {
    const tst = {
      teams: [],
      activeTeam: null,
      categories: [],
      items: [],
      participants: [],
      allRegs: [],
      teamsById: {},
      catsById: {},
      itemsById: {},
      partsById: {},
      loading: false,
      loaded: false,
      realtimeBound: false
    };

    const tui = {
      isOtherTeamsMenuActive: false,
      subMode: 'registrations', // 'registrations' | 'standings'
      viewStyle: 'program',     // 'program' | 'team'
      teamFilter: 'others',     // 'others' | 'all' | specific teamId
      catFilter: '',
      stageFilter: '',
      search: ''
    };

    function isLoginVisible() {
      const pwd = document.querySelector('input[type="password"]');
      return Boolean(pwd && pwd.offsetParent !== null);
    }

    function getTeamPin() {
      const t = tst.activeTeam || {};
      const fromTeam = t.pin || t.team_pin || t.passcode || t.login_pin || t.password || '';
      if (String(fromTeam).trim()) return String(fromTeam).trim();
      try {
        return String(
          sessionStorage.getItem('tpr_team_pin') ||
          sessionStorage.getItem('team_pin') ||
          sessionStorage.getItem('rac_active_team_pin') ||
          ''
        ).trim();
      } catch (_) {
        return '';
      }
    }

    function detectTeam(teamsList) {
      if (isLoginVisible()) return null;
      if (typeof window.fpDetectActiveTeam === 'function') {
        const hit = window.fpDetectActiveTeam(teamsList);
        if (hit) return hit;
      }
      const id = window.__FP_ACTIVE_TEAM_ID || sessionStorage.getItem('rac_active_team_id');
      if (id) {
        const found = teamsList.find(t => String(t.id) === String(id));
        if (found) return found;
      }
      const bodyText = String((document.body && document.body.innerText) || '');
      const codeMatch = bodyText.match(/Code:\s*([A-Za-z0-9_-]{2,20})/i);
      if (codeMatch && codeMatch[1]) {
        const c = codeMatch[1].trim().toLowerCase();
        const found = teamsList.find(t => String(t.code || '').trim().toLowerCase() === c);
        if (found) return found;
      }
      return null;
    }

    async function loadTeamOtherData() {
      if (tst.loading || isLoginVisible()) return;
      tst.loading = true;
      try {
        const teams = await restGet('teams?select=*&order=name.asc');
        tst.teams = Array.isArray(teams) ? teams : [];
        tst.teamsById = {};
        tst.teams.forEach(t => { tst.teamsById[String(t.id)] = t; });

        const active = detectTeam(tst.teams);
        if (!active) { tst.activeTeam = null; return; }
        tst.activeTeam = active;

        const [cats, items, parts] = await Promise.all([
          restGet('categories?select=*&order=name.asc'),
          restGet(`items?select=*&wing=eq.${activeWing}&order=name.asc`),
          restGet('participants?select=*')
        ]);

        let regsRaw = [];
        try {
          const rpcRes = await callSecureRpc('team_get_all_registrations', {
            p_team_id: String(active.id),
            p_pin: getTeamPin(),
            p_wing: activeWing
          });
          regsRaw = Array.isArray(rpcRes) ? rpcRes : [];
        } catch (_) {
          const fb = await restGet('registrations?select=*');
          regsRaw = Array.isArray(fb) ? fb : [];
        }

        tst.categories = Array.isArray(cats) ? cats : [];
        tst.items = Array.isArray(items) ? items : [];
        tst.participants = Array.isArray(parts) ? parts : [];

        tst.catsById = {};
        tst.categories.forEach(c => { tst.catsById[String(c.id)] = c; });
        tst.itemsById = {};
        tst.items.forEach(it => { tst.itemsById[String(it.id)] = it; });
        tst.partsById = {};
        tst.participants.forEach(p => { tst.partsById[String(p.id)] = p; });

        tst.allRegs = regsRaw.filter(r => r && tst.itemsById[String(r.item_id ?? r.program_id)]);
        tst.loaded = true;
        bindTeamRealtime();
        if (tui.isOtherTeamsMenuActive) mountTeamOtherView();
      } catch (_) {
      } finally {
        tst.loading = false;
      }
    }

    function bindTeamRealtime() {
      if (tst.realtimeBound || typeof db === 'undefined' || typeof db.channel !== 'function') return;
      tst.realtimeBound = true;
      try {
        db.channel('rvh-team-other-sync')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'registrations' }, () => {
            if (!tui.isOtherTeamsMenuActive) return;
            clearTimeout(window.__rvhTeamRt);
            window.__rvhTeamRt = setTimeout(loadTeamOtherData, 600);
          })
          .subscribe();
      } catch (_) {}
    }

    function findTeamMainContainer() {
      const accessEl = Array.from(document.querySelectorAll('div, section')).find(el =>
        !el.closest('#rvhOtherTeamsRoot') &&
        /Portal\s+Access:/i.test(el.textContent || '') &&
        (el.textContent || '').length < 260 &&
        el.offsetParent !== null
      );
      if (accessEl && accessEl.parentElement) return { container: accessEl.parentElement, anchor: accessEl };
      const main = document.querySelector('#teamDashboard main, main, #teamDashboard, .max-w-7xl') || document.body;
      return { container: main, anchor: null };
    }

    function syncOtherTeamsNativeSiblings(container, anchor, hideNative) {
      if (!container) return;
      Array.from(container.children).forEach(ch => {
        if (ch.id === 'rvhOtherTeamsRoot' || ch === anchor) return;
        if (ch.id === 'tprStudioRoot' || ch.id === 'festWingSwitcherBar') return;
        if (ch.tagName === 'HEADER' || ch.tagName === 'NAV' || ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE') return;
        const txt = ch.textContent || '';
        if (/Portal\s+Access:/i.test(txt) && txt.length < 260) return;

        if (hideNative) {
          ch.setAttribute('data-rvh-hidden', '1');
        } else if (ch.getAttribute('data-rvh-hidden') === '1') {
          ch.removeAttribute('data-rvh-hidden');
        }
      });
    }

    function mountTeamOtherView() {
      if (isLoginVisible()) return;
      injectStyles();
      const { container, anchor } = findTeamMainContainer();
      if (!container) return;

      let root = document.getElementById('rvhOtherTeamsRoot');
      if (!root) {
        root = document.createElement('div');
        root.id = 'rvhOtherTeamsRoot';
        root.className = 'rvh-wrap';
      }

      if (anchor && anchor.parentElement === container) {
        if (root.previousElementSibling !== anchor) anchor.insertAdjacentElement('afterend', root);
      } else if (root.parentElement !== container) {
        container.insertBefore(root, container.firstChild);
      }

      if (!tui.isOtherTeamsMenuActive) {
        root.setAttribute('data-rvh-visible', '0');
        syncOtherTeamsNativeSiblings(container, anchor, false);
        return;
      }

      root.setAttribute('data-rvh-visible', '1');
      syncOtherTeamsNativeSiblings(container, anchor, tui.subMode === 'registrations');
      renderTeamOtherView(root);
    }

    function renderTeamOtherView(root) {
      const myTeamId = tst.activeTeam ? String(tst.activeTeam.id) : '';
      const otherTeams = tst.teams.filter(t => String(t.id) !== myTeamId);

      // Enrich all registrations with Team, Item, Student, Category & Timestamp
      const enriched = tst.allRegs.map(r => {
        const it = tst.itemsById[String(r.item_id ?? r.program_id)] || null;
        const p = tst.partsById[String(r.participant_id ?? r.student_id)] || null;
        const tid = String(r.team_id || (p && p.team_id) || '');
        const tm = tst.teamsById[tid] || null;
        const cat = it ? tst.catsById[String(it.category_id)] : null;
        const stuCat = p ? tst.catsById[String(p.category_id)] : null;
        return {
          reg: r,
          item: it,
          p,
          team: tm,
          teamId: tid,
          cat,
          stuCat,
          tsEpoch: getRegEpoch(r),
          tsLabel: formatRegDateTime(r)
        };
      }).filter(x => x.item && x.team);

      const q = tui.search.trim().toLowerCase();
      const filtered = enriched.filter(x => {
        if (tui.teamFilter === 'others' && x.teamId === myTeamId) return false;
        if (tui.teamFilter !== 'others' && tui.teamFilter !== 'all' && x.teamId !== tui.teamFilter) return false;
        if (tui.catFilter && String(x.item.category_id) !== tui.catFilter) return false;
        if (!isSports && tui.stageFilter && (isNonStageItem(x.item) ? 'Non-Stage' : 'Stage') !== tui.stageFilter) return false;
        if (q) {
          const hay = `${x.team.name} ${x.team.code || ''} ${x.item.item_code || ''} ${x.item.name} ${x.p ? getAdmNo(x.p) + ' ' + x.p.name : ''} ${x.cat ? x.cat.name : ''} ${x.reg.item_title || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const uniqProgs = new Set(filtered.map(x => String(x.item.id))).size;
      const uniqTeams = new Set(filtered.map(x => x.teamId)).size;

      // Build cards HTML (Program-Wise OR Team-Wise)
      let contentHtml = '';
      if (tui.subMode === 'registrations') {
        if (!tst.loaded) {
          contentHtml = `<div style="text-align:center;padding:34px;font-weight:800;opacity:0.75;">⏳ Loading other teams' registrations...</div>`;
        } else if (filtered.length === 0) {
          contentHtml = `
            <div style="text-align:center;padding:38px 16px;border:1.5px dashed #cbd5e1;border-radius:16px;opacity:0.78;">
              <div style="font-size:30px;margin-bottom:6px;">👀</div>
              <div style="font-weight:800;">No registered entries found for the selected filter yet.</div>
            </div>
          `;
        } else if (tui.viewStyle === 'program') {
          const byItem = {};
          filtered.forEach(x => {
            const k = String(x.item.id);
            if (!byItem[k]) byItem[k] = { item: x.item, cat: x.cat, list: [] };
            byItem[k].list.push(x);
          });
          const groups = Object.values(byItem).sort((a, b) =>
            String(a.item.item_code || a.item.name).localeCompare(String(b.item.item_code || b.item.name))
          );

          contentHtml = `
            <div class="rvh-card-grid">
              ${groups.map(g => {
                g.list.sort((a, b) => String(a.team.name).localeCompare(String(b.team.name)) || b.tsEpoch - a.tsEpoch);
                return `
                  <div class="rvh-card">
                    <div class="rvh-card-head">
                      <div>
                        <div style="display:flex;flex-wrap:wrap;gap:4px;">
                          ${g.item.item_code ? `<span class="rvh-badge rvh-b-blue">${esc(g.item.item_code)}</span>` : ''}
                          ${g.cat ? `<span class="rvh-badge rvh-b-slate">${esc(g.cat.name)}</span>` : ''}
                          <span class="rvh-badge rvh-b-purple">${esc(getItemType(g.item))}</span>
                          ${!isSports ? `<span class="rvh-badge ${isNonStageItem(g.item) ? 'rvh-b-amber' : 'rvh-b-blue'}">${isNonStageItem(g.item) ? '✍️ NS' : '🎭 Stg'}</span>` : ''}
                        </div>
                        <div style="font-family:'Outfit',sans-serif;font-size:15px;font-weight:900;margin-top:4px;">${esc(g.item.name)}</div>
                      </div>
                      <span class="rvh-badge rvh-b-teal">${g.list.length} ${g.list.length > 1 ? 'Entries' : 'Entry'}</span>
                    </div>
                    <div class="rvh-card-body">
                      ${g.list.map(x => {
                        const ph = x.p ? getStudentPhoto(x.p) : '';
                        const init = x.p ? String(x.p.name || '?').trim().slice(0, 2).toUpperCase() : '?';
                        return `
                          <div class="rvh-ro-entry">
                            ${ph ? `<img src="${esc(ph)}" class="rvh-av" alt="" />` : `<span class="rvh-av-init">${esc(init)}</span>`}
                            <div style="flex:1;min-width:0;">
                              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                                <div style="font-weight:900;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                                  <span style="color:#4f46e5;">#${esc(x.p ? getAdmNo(x.p) : '—')}</span>
                                  ${esc(x.p ? x.p.name : 'Participant')}
                                </div>
                                <span class="rvh-badge rvh-b-purple" style="flex-shrink:0;">
                                  <span style="width:7px;height:7px;border-radius:999px;background:${esc(x.team.color || '#7c3aed')};display:inline-block;"></span>
                                  ${esc(x.team.code || x.team.name)}
                                </span>
                              </div>
                              <div style="font-size:10.5px;opacity:0.8;font-weight:700;margin-top:2px;">
                                ${esc(x.team.name)}${x.stuCat ? ' • ' + esc(x.stuCat.name) : ''}${x.reg.item_title ? ' • 🎵 ' + esc(x.reg.item_title) : ''}
                              </div>
                              <div class="rvh-ts" style="margin-top:2px;">🕒 Registered: ${esc(x.tsLabel)}</div>
                            </div>
                          </div>
                        `;
                      }).join('')}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `;
        } else {
          // Team-Wise View
          const byTeam = {};
          filtered.forEach(x => {
            if (!byTeam[x.teamId]) byTeam[x.teamId] = { team: x.team, list: [] };
            byTeam[x.teamId].list.push(x);
          });
          const tGroups = Object.values(byTeam).sort((a, b) => String(a.team.name).localeCompare(String(b.team.name)));

          contentHtml = `
            <div class="rvh-card-grid">
              ${tGroups.map(tg => {
                tg.list.sort((a, b) => b.tsEpoch - a.tsEpoch);
                return `
                  <div class="rvh-card">
                    <div class="rvh-card-head">
                      <div style="display:flex;align-items:center;gap:8px;">
                        <span style="width:12px;height:12px;border-radius:999px;background:${esc(tg.team.color || '#6366f1')};display:inline-block;"></span>
                        <div>
                          <div style="font-family:'Outfit',sans-serif;font-size:15.5px;font-weight:900;">${esc(tg.team.name)}</div>
                          <div style="font-size:11px;opacity:0.72;font-weight:700;">Code: ${esc(tg.team.code || '—')}</div>
                        </div>
                      </div>
                      <span class="rvh-badge rvh-b-green">${tg.list.length} Entries</span>
                    </div>
                    <div class="rvh-card-body" style="max-height:420px;overflow-y:auto;">
                      ${tg.list.map(x => {
                        const ph = x.p ? getStudentPhoto(x.p) : '';
                        const init = x.p ? String(x.p.name || '?').trim().slice(0, 2).toUpperCase() : '?';
                        return `
                          <div class="rvh-ro-entry">
                            ${ph ? `<img src="${esc(ph)}" class="rvh-av" alt="" />` : `<span class="rvh-av-init">${esc(init)}</span>`}
                            <div style="flex:1;min-width:0;">
                              <div style="font-weight:900;font-size:12.5px;">
                                ${x.item.item_code ? `<span style="color:#0284c7;">[${esc(x.item.item_code)}]</span> ` : ''}${esc(x.item.name)}
                              </div>
                              <div style="font-size:11.5px;font-weight:800;margin-top:2px;">
                                <span style="color:#4f46e5;">#${esc(x.p ? getAdmNo(x.p) : '—')}</span> ${esc(x.p ? x.p.name : '—')}
                                ${x.cat ? `<span style="opacity:0.7;font-weight:700;"> (${esc(x.cat.name)})</span>` : ''}
                              </div>
                              ${x.reg.item_title ? `<div style="font-size:10.5px;opacity:0.8;">🎵 ${esc(x.reg.item_title)}</div>` : ''}
                              <div class="rvh-ts" style="margin-top:2px;">🕒 ${esc(x.tsLabel)}</div>
                            </div>
                          </div>
                        `;
                      }).join('')}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `;
        }
      }

      root.innerHTML = `
        <div class="rvh-tabbar">
          <div class="rvh-tab-group">
            <button type="button" class="rvh-tab ${tui.subMode === 'registrations' ? 'active' : ''}" data-rvh-tsub="registrations">
              📋 Other Teams Registrations (${enriched.filter(x => x.teamId !== myTeamId).length})
            </button>
            <button type="button" class="rvh-tab ${tui.subMode === 'standings' ? 'active' : ''}" data-rvh-tsub="standings">
              🏆 Live Standings
            </button>
          </div>
          <span class="rvh-badge rvh-b-amber">🔒 Read-Only View</span>
        </div>

        ${tui.subMode === 'registrations' ? `
          <div class="rvh-shell">
            <div class="rvh-head">
              <div>
                <h2 class="rvh-title">👀 ${wingIcon} Other Teams' Registered Programs (${activeWing})</h2>
                <p class="rvh-sub">
                  View which candidates other teams registered for each program along with their exact registration date &amp; time. Editing other teams' slots is locked.
                </p>
              </div>
              <div class="rvh-actions">
                <button type="button" class="rvh-tab ${tui.viewStyle === 'program' ? 'active' : ''}" data-rvh-tview="program" style="padding:6px 11px;font-size:11.5px;">🎭 Program-Wise</button>
                <button type="button" class="rvh-tab ${tui.viewStyle === 'team' ? 'active' : ''}" data-rvh-tview="team" style="padding:6px 11px;font-size:11.5px;">🚩 Team-Wise</button>
                <button type="button" id="rvhTeamRefreshBtn" class="rvh-btn">🔄 Refresh</button>
              </div>
            </div>

            <div class="rvh-stats">
              <div class="rvh-stat">
                <div class="rvh-stat-lbl">Teams Shown</div>
                <div class="rvh-stat-val" style="color:#4f46e5;">${uniqTeams}</div>
              </div>
              <div class="rvh-stat">
                <div class="rvh-stat-lbl">Programs Filled</div>
                <div class="rvh-stat-val" style="color:#0f766e;">${uniqProgs}</div>
              </div>
              <div class="rvh-stat">
                <div class="rvh-stat-lbl">Total Entries</div>
                <div class="rvh-stat-val" style="color:#7c3aed;">${filtered.length}</div>
              </div>
            </div>

            <div class="rvh-filters">
              <input id="rvhTSearch" class="rvh-inp" type="text" value="${esc(tui.search)}"
                placeholder="🔍 Search program, student name, Adm No, or team..." />
              <select id="rvhTTeam" class="rvh-sel">
                <option value="others" ${tui.teamFilter === 'others' ? 'selected' : ''}>🚩 All Other Teams (${otherTeams.length})</option>
                <option value="all" ${tui.teamFilter === 'all' ? 'selected' : ''}>🌐 All Teams (Including Mine)</option>
                ${otherTeams.map(t => `<option value="${esc(t.id)}" ${tui.teamFilter === String(t.id) ? 'selected' : ''}>${esc(t.name)}${t.code ? ' (' + esc(t.code) + ')' : ''}</option>`).join('')}
              </select>
              <select id="rvhTCat" class="rvh-sel">
                <option value="">🏷️ All Categories</option>
                ${tst.categories.map(c => `<option value="${esc(c.id)}" ${tui.catFilter === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
              ${!isSports ? `
                <select id="rvhTStage" class="rvh-sel">
                  <option value="">🎭 Stage &amp; Non-Stage</option>
                  <option value="Stage" ${tui.stageFilter === 'Stage' ? 'selected' : ''}>🎭 Stage</option>
                  <option value="Non-Stage" ${tui.stageFilter === 'Non-Stage' ? 'selected' : ''}>✍️ Non-Stage</option>
                </select>
              ` : ''}
            </div>

            ${contentHtml}
          </div>
        ` : ''}
      `;

      root.querySelectorAll('[data-rvh-tsub]').forEach(b => {
        b.onclick = () => { tui.subMode = b.dataset.rvhTsub; mountTeamOtherView(); };
      });
      root.querySelectorAll('[data-rvh-tview]').forEach(b => {
        b.onclick = () => { tui.viewStyle = b.dataset.rvhTview; renderTeamOtherView(root); };
      });
      root.querySelector('#rvhTeamRefreshBtn')?.addEventListener('click', loadTeamOtherData);

      const sInp = root.querySelector('#rvhTSearch');
      if (sInp) {
        sInp.oninput = e => {
          tui.search = e.target.value;
          renderTeamOtherView(root);
          const f = root.querySelector('#rvhTSearch');
          if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
        };
      }
      root.querySelector('#rvhTTeam')?.addEventListener('change', e => { tui.teamFilter = e.target.value; renderTeamOtherView(root); });
      root.querySelector('#rvhTCat')?.addEventListener('change', e => { tui.catFilter = e.target.value; renderTeamOtherView(root); });
      root.querySelector('#rvhTStage')?.addEventListener('change', e => { tui.stageFilter = e.target.value; renderTeamOtherView(root); });
    }

    function bootTeamOther() {
      injectStyles();
      document.addEventListener('click', e => {
        const btn = e.target && e.target.closest('button');
        if (!btn || btn.closest('#rvhOtherTeamsRoot')) return;
        const inSidebar = Boolean(btn.closest('aside, nav, [class*="sidebar" i]'));
        if (!inSidebar) return;

        const txt = (btn.textContent || '').trim();
        if (/View\s*Other\s*Teams/i.test(txt)) {
          tui.isOtherTeamsMenuActive = true;
          tui.subMode = 'registrations';
          setTimeout(() => {
            mountTeamOtherView();
            loadTeamOtherData();
          }, 70);
          setTimeout(mountTeamOtherView, 260);
        } else {
          if (tui.isOtherTeamsMenuActive) {
            tui.isOtherTeamsMenuActive = false;
            mountTeamOtherView();
          }
        }
      }, true);

      window.addEventListener('fp:team-detected', () => {
        setTimeout(loadTeamOtherData, 500);
      });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootTeamOther);
    else bootTeamOther();
    return;
  }

  // =========================================================================
  // PART B: ADMIN PANEL — "5. Participants" -> ALL TEAMS REGISTRATIONS & TIMESTAMPS
  // =========================================================================
  const ast = {
    fest: null,
    teams: [],
    categories: [],
    items: [],
    participants: [],
    registrations: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    partsById: {},
    loading: false,
    loaded: false,
    realtimeBound: false
  };

  const aui = {
    tab: 'directory',   // 'directory' | 'registrations'
    viewMode: 'log',    // 'log' | 'program' | 'team'
    search: '',
    teamFilter: '',
    catFilter: '',
    stageFilter: '',
    progFilter: '',
    dateFilter: '',
    sortBy: 'latest'    // 'latest' | 'oldest' | 'program' | 'team' | 'adm'
  };

  async function loadAdminRegData() {
    if (ast.loading) return;
    ast.loading = true;
    try {
      const [festArr, teams, cats, items, parts, regs] = await Promise.all([
        restGet('fest_settings?select=*&limit=1'),
        restGet('teams?select=*&order=name.asc'),
        restGet('categories?select=*&order=name.asc'),
        restGet(`items?select=*&wing=eq.${activeWing}&order=name.asc`),
        restGet('participants?select=*'),
        restGet('registrations?select=*')
      ]);

      ast.fest = (Array.isArray(festArr) && festArr[0]) || null;
      ast.teams = Array.isArray(teams) ? teams : [];
      ast.categories = Array.isArray(cats) ? cats : [];
      ast.items = Array.isArray(items) ? items : [];
      ast.participants = Array.isArray(parts) ? parts : [];

      ast.teamsById = {};
      ast.teams.forEach(t => { ast.teamsById[String(t.id)] = t; });
      ast.catsById = {};
      ast.categories.forEach(c => { ast.catsById[String(c.id)] = c; });
      ast.itemsById = {};
      ast.items.forEach(it => { ast.itemsById[String(it.id)] = it; });
      ast.partsById = {};
      ast.participants.forEach(p => { ast.partsById[String(p.id)] = p; });

      ast.registrations = (Array.isArray(regs) ? regs : []).filter(r =>
        r && ast.itemsById[String(r.item_id ?? r.program_id)]
      );

      ast.loaded = true;
      bindAdminRealtime();
      mountAdminParticipantsSwitcher();
    } catch (_) {
    } finally {
      ast.loading = false;
    }
  }

  function bindAdminRealtime() {
    if (ast.realtimeBound || typeof db === 'undefined' || typeof db.channel !== 'function') return;
    ast.realtimeBound = true;
    try {
      db.channel('rvh-admin-regs-sync')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'registrations' }, () => {
          clearTimeout(window.__rvhAdmRt);
          window.__rvhAdmRt = setTimeout(loadAdminRegData, 500);
        })
        .subscribe();
    } catch (_) {}
  }

  function getAdminEnrichedRows() {
    const slotCounters = {}; // `${itemId}__${teamId}` -> count
    const base = ast.registrations
      .slice()
      .sort((a, b) => getRegEpoch(a) - getRegEpoch(b))
      .map(r => {
        const it = ast.itemsById[String(r.item_id ?? r.program_id)] || null;
        const p = ast.partsById[String(r.participant_id ?? r.student_id)] || null;
        const tid = String(r.team_id || (p && p.team_id) || '');
        const tm = ast.teamsById[tid] || null;
        const cat = it ? ast.catsById[String(it.category_id)] : null;
        const stuCat = p ? ast.catsById[String(p.category_id)] : null;
        const slotKey = `${it ? it.id : ''}__${tid}`;
        slotCounters[slotKey] = (slotCounters[slotKey] || 0) + 1;

        return {
          reg: r,
          item: it,
          p,
          team: tm,
          teamId: tid,
          cat,
          stuCat,
          slotNo: slotCounters[slotKey],
          tsEpoch: getRegEpoch(r),
          tsLabel: formatRegDateTime(r),
          dateKey: formatRegDateKey(r)
        };
      })
      .filter(x => x.item);

    const q = aui.search.trim().toLowerCase();
    const filtered = base.filter(x => {
      if (aui.teamFilter && x.teamId !== aui.teamFilter) return false;
      if (aui.catFilter && String(x.item.category_id) !== aui.catFilter) return false;
      if (aui.progFilter && String(x.item.id) !== aui.progFilter) return false;
      if (!isSports && aui.stageFilter && (isNonStageItem(x.item) ? 'Non-Stage' : 'Stage') !== aui.stageFilter) return false;
      if (aui.dateFilter && x.dateKey !== aui.dateFilter) return false;
      if (q) {
        const hay = [
          x.team ? x.team.name + ' ' + (x.team.code || '') : '',
          x.item.item_code || '',
          x.item.name,
          x.cat ? x.cat.name : '',
          x.p ? getAdmNo(x.p) + ' ' + x.p.name + ' ' + getStudentClass(x.p) : '',
          x.reg.item_title || '',
          x.tsLabel
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (aui.sortBy === 'oldest') return a.tsEpoch - b.tsEpoch;
      if (aui.sortBy === 'program') {
        return String(a.item.item_code || a.item.name).localeCompare(String(b.item.item_code || b.item.name)) ||
               String(a.team?.name || '').localeCompare(String(b.team?.name || '')) ||
               a.slotNo - b.slotNo;
      }
      if (aui.sortBy === 'team') {
        return String(a.team?.name || '').localeCompare(String(b.team?.name || '')) ||
               String(a.item.item_code || a.item.name).localeCompare(String(b.item.item_code || b.item.name)) ||
               a.slotNo - b.slotNo;
      }
      if (aui.sortBy === 'adm') {
        return (a.p && b.p ? compareAdm(a.p, b.p) : 0) || b.tsEpoch - a.tsEpoch;
      }
      return b.tsEpoch - a.tsEpoch; // latest first
    });

    const uniqueDates = Array.from(new Set(base.map(x => x.dateKey).filter(Boolean)));
    return { allCount: base.length, rows: filtered, uniqueDates };
  }

  // --- Admin Copy / PDF / Excel Exports (with Exact Date & Time) ---
  function copyAdminRegistrationsText(rows) {
    if (!rows.length) { notify('No registration rows to copy.', true); return; }
    const brand = getFestBrandInfo();
    const lines = [
      `📋 ${brand.name.toUpperCase()} — ${activeWing.toUpperCase()} TEAM REGISTRATIONS & TIMESTAMPS`,
      `Total Entries: ${rows.length} | Generated: ${new Date().toLocaleString('en-IN')}`,
      '────────────────────────────────────'
    ];
    rows.forEach((x, idx) => {
      const tm = x.team ? `${x.team.name}${x.team.code ? ' (' + x.team.code + ')' : ''}` : '—';
      const pg = `${x.item.item_code ? '[' + x.item.item_code + '] ' : ''}${x.item.name}${x.cat ? ' (' + x.cat.name + ')' : ''}`;
      const stTxt = x.p ? `#${getAdmNo(x.p)} ${x.p.name}` : '—';
      const tp = x.reg.item_title ? ` | Topic: ${x.reg.item_title}` : '';
      lines.push(`${idx + 1}. ${tm} | ${pg} | Slot ${x.slotNo}: ${stTxt}${tp} | 🕒 ${x.tsLabel}`);
    });
    navigator.clipboard?.writeText(lines.join('\n'));
    notify(`✅ Copied ${rows.length} registration entries with timestamps!`);
  }

  function exportAdminRegistrationsPDF(rows) {
    if (!rows.length) { notify('No registration rows to export PDF.', true); return; }
    const brand = getFestBrandInfo();
    const accent = isSports ? '#065f46' : '#312e81';
    const w = window.open('', '_blank');
    if (!w) { notify('Please allow pop-ups to print / save PDF.', true); return; }

    w.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>${esc(brand.name)} — ${activeWing} All Teams Registrations & Timestamps</title>
        <style>
          @page { size: A4 landscape; margin: 10mm; }
          body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; }
          .hdr { text-align: center; border-bottom: 2px solid ${accent}; padding-bottom: 8px; margin-bottom: 12px; }
          .hdr img { height: 48px; max-width: 130px; object-fit: contain; margin: 0 auto 4px; display: block; }
          .hdr h1 { margin: 0; font-size: 16.5px; color: ${accent}; text-transform: uppercase; }
          .hdr p { margin: 3px 0 0; font-size: 10px; color: #475569; }
          table { width: 100%; border-collapse: collapse; font-size: 9.8px; }
          th, td { border: 1px solid #cbd5e1; padding: 4.5px 6px; text-align: left; vertical-align: middle; }
          th { background: #f1f5f9; font-size: 8.8px; text-transform: uppercase; }
          td.num, th.num { text-align: center; }
        </style>
      </head>
      <body>
        <div class="hdr">
          ${brand.logo ? `<img src="${esc(brand.logo)}" alt="Logo" />` : ''}
          <h1>${esc(brand.name)} — ${activeWing} All Teams Registrations &amp; Timestamps</h1>
          <p>Total Entries: ${rows.length} • Printed: ${new Date().toLocaleString('en-IN')}</p>
        </div>
        <table>
          <thead>
            <tr>
              <th class="num">#</th>
              <th>Team</th>
              <th>Code</th>
              <th>Program &amp; Category</th>
              <th>Stage / Type</th>
              <th class="num">Slot</th>
              <th>Adm No</th>
              <th>Student Name</th>
              <th>Class / Sec</th>
              <th>Song / Topic</th>
              <th>Registered Date &amp; Time</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((x, idx) => `
              <tr>
                <td class="num">${idx + 1}</td>
                <td><strong>${esc(x.team ? x.team.name : '—')}</strong></td>
                <td><strong>${esc(x.item.item_code || '—')}</strong></td>
                <td><strong>${esc(x.item.name)}</strong>${x.cat ? '<br/><span style="color:#475569;font-size:8.5px;">' + esc(x.cat.name) + '</span>' : ''}</td>
                <td>${esc(x.item.stage_type || 'Stage')} / ${esc(getItemType(x.item))}</td>
                <td class="num">${x.slotNo}</td>
                <td><strong>#${esc(x.p ? getAdmNo(x.p) : '—')}</strong></td>
                <td><strong>${esc(x.p ? x.p.name : '—')}</strong></td>
                <td>${esc(x.p ? [getStudentClass(x.p), x.stuCat ? x.stuCat.name : ''].filter(Boolean).join(' • ') : '—')}</td>
                <td>${esc(x.reg.item_title || '—')}</td>
                <td style="white-space:nowrap;">${esc(x.tsLabel)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        <script>window.onload=function(){setTimeout(function(){window.print();},320);}<\/script>
      </body>
      </html>
    `);
    w.document.close();
  }

  async function exportAdminRegistrationsExcel(rows) {
    if (!rows.length) { notify('No registration rows to export Excel.', true); return; }
    try {
      const XLSX = await ensureSheetJS();
      const logData = rows.map((x, idx) => ({
        'Sl.No': idx + 1,
        'Team': x.team ? x.team.name : '',
        'Team Code': x.team ? (x.team.code || '') : '',
        'Program Code': x.item.item_code || '',
        'Program Name': x.item.name,
        'Program Category': x.cat ? x.cat.name : '',
        'Type': getItemType(x.item),
        'Stage / Non-Stage': x.item.stage_type || 'Stage',
        'Slot': x.slotNo,
        'Admission No': x.p ? getAdmNo(x.p) : '',
        'Student Name': x.p ? x.p.name : '',
        'Student Category': x.stuCat ? x.stuCat.name : '',
        'Class': x.p ? getStudentClass(x.p) : '',
        'Song / Topic': x.reg.item_title || '',
        'Registered Date & Time': x.tsLabel
      }));

      // Program-Wise Summary Sheet
      const byProg = {};
      rows.forEach(x => {
        const k = String(x.item.id);
        if (!byProg[k]) byProg[k] = { item: x.item, cat: x.cat, list: [] };
        byProg[k].list.push(x);
      });
      const progSummary = Object.values(byProg).map((g, i) => ({
        'Sl.No': i + 1,
        'Code': g.item.item_code || '',
        'Program': g.item.name,
        'Category': g.cat ? g.cat.name : '',
        'Type': getItemType(g.item),
        'Entries': g.list.length,
        'Participants (Team - Student - Time)': g.list.map(x =>
          `${x.team ? (x.team.code || x.team.name) : ''}: #${x.p ? getAdmNo(x.p) : ''} ${x.p ? x.p.name : ''} (${x.tsLabel})`
        ).join(' | ')
      }));

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(logData), 'Registrations_Timestamps');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(progSummary), 'Program_Wise_Summary');
      XLSX.writeFile(wb, `All_Teams_${activeWing}_Registrations_${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify('✅ Excel downloaded with all timestamps!');
    } catch (err) {
      notify('Excel error: ' + err.message, true);
    }
  }

  function renderAdminRegTableHtml(rows) {
    if (!rows.length) {
      return `
        <div style="text-align:center;padding:38px 16px;border:1.5px dashed #cbd5e1;border-radius:16px;opacity:0.78;">
          <div style="font-size:30px;margin-bottom:6px;">📋</div>
          <div style="font-weight:800;">No team registrations match your current filters.</div>
        </div>
      `;
    }

    if (aui.viewMode === 'program') {
      const byProg = {};
      rows.forEach(x => {
        const k = String(x.item.id);
        if (!byProg[k]) byProg[k] = { item: x.item, cat: x.cat, list: [] };
        byProg[k].list.push(x);
      });
      const groups = Object.values(byProg).sort((a, b) =>
        String(a.item.item_code || a.item.name).localeCompare(String(b.item.item_code || b.item.name))
      );

      let sl = 0;
      return `
        <div class="rvh-tbl-wrap">
          <table class="rvh-tbl" id="rvhAdminRegTable">
            <thead>
              <tr>
                <th>Sl</th>
                <th>Code</th>
                <th>Program &amp; Category</th>
                <th>Team</th>
                <th>Slot</th>
                <th>Participant (Adm No &amp; Name)</th>
                <th>Song / Topic</th>
                <th>Registered Date &amp; Time</th>
              </tr>
            </thead>
            <tbody>
              ${groups.map(g => g.list.map((x, idx) => {
                sl++;
                const ph = x.p ? getStudentPhoto(x.p) : '';
                return `
                  <tr>
                    <td style="font-weight:700;opacity:0.7;">${sl}</td>
                    <td style="font-family:ui-monospace,monospace;font-weight:800;">${esc(g.item.item_code || '—')}</td>
                    <td>
                      <div style="font-weight:900;">${esc(g.item.name)}</div>
                      <div style="font-size:10.5px;opacity:0.72;">${esc(g.cat ? g.cat.name : '')} • ${esc(getItemType(g.item))}</div>
                    </td>
                    <td>
                      <span class="rvh-badge rvh-b-purple">
                        <span style="width:7px;height:7px;border-radius:999px;background:${esc(x.team?.color || '#7c3aed')};display:inline-block;"></span>
                        ${esc(x.team ? x.team.name : '—')}
                      </span>
                    </td>
                    <td style="font-weight:800;text-align:center;">${x.slotNo}</td>
                    <td>
                      ${ph ? `<img src="${esc(ph)}" class="rvh-av-xs" alt="" />` : ''}
                      <strong style="color:#4f46e5;">#${esc(x.p ? getAdmNo(x.p) : '—')}</strong>
                      <strong>${esc(x.p ? x.p.name : '—')}</strong>
                      ${x.stuCat ? `<span style="font-size:10.5px;opacity:0.72;"> (${esc(x.stuCat.name)})</span>` : ''}
                    </td>
                    <td>${esc(x.reg.item_title || '—')}</td>
                    <td class="rvh-ts">🕒 ${esc(x.tsLabel)}</td>
                  </tr>
                `;
              }).join('')).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    if (aui.viewMode === 'team') {
      const byTeam = {};
      rows.forEach(x => {
        if (!byTeam[x.teamId]) byTeam[x.teamId] = { team: x.team, list: [] };
        byTeam[x.teamId].list.push(x);
      });
      const tGroups = Object.values(byTeam).sort((a, b) =>
        String(a.team?.name || '').localeCompare(String(b.team?.name || ''))
      );

      let sl = 0;
      return `
        <div class="rvh-tbl-wrap">
          <table class="rvh-tbl" id="rvhAdminRegTable">
            <thead>
              <tr>
                <th>Sl</th>
                <th>Team</th>
                <th>Code</th>
                <th>Program &amp; Category</th>
                <th>Participant (Adm No &amp; Name)</th>
                <th>Class / Sec</th>
                <th>Song / Topic</th>
                <th>Registered Date &amp; Time</th>
              </tr>
            </thead>
            <tbody>
              ${tGroups.map(tg => tg.list.map(x => {
                sl++;
                const ph = x.p ? getStudentPhoto(x.p) : '';
                return `
                  <tr>
                    <td style="font-weight:700;opacity:0.7;">${sl}</td>
                    <td>
                      <span class="rvh-badge rvh-b-purple">
                        <span style="width:7px;height:7px;border-radius:999px;background:${esc(tg.team?.color || '#7c3aed')};display:inline-block;"></span>
                        ${esc(tg.team ? tg.team.name : '—')}
                      </span>
                    </td>
                    <td style="font-family:ui-monospace,monospace;font-weight:800;">${esc(x.item.item_code || '—')}</td>
                    <td>
                      <div style="font-weight:900;">${esc(x.item.name)}</div>
                      <div style="font-size:10.5px;opacity:0.72;">${esc(x.cat ? x.cat.name : '')} • ${esc(x.item.stage_type || 'Stage')}</div>
                    </td>
                    <td>
                      ${ph ? `<img src="${esc(ph)}" class="rvh-av-xs" alt="" />` : ''}
                      <strong style="color:#4f46e5;">#${esc(x.p ? getAdmNo(x.p) : '—')}</strong>
                      <strong>${esc(x.p ? x.p.name : '—')}</strong>
                    </td>
                    <td>${esc(x.p ? [getStudentClass(x.p), x.stuCat ? x.stuCat.name : ''].filter(Boolean).join(' • ') : '—')}</td>
                    <td>${esc(x.reg.item_title || '—')}</td>
                    <td class="rvh-ts">🕒 ${esc(x.tsLabel)}</td>
                  </tr>
                `;
              }).join('')).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    // Default: Complete Detailed Log Table (All Entries with Exact Date & Time)
    return `
      <div class="rvh-tbl-wrap">
        <table class="rvh-tbl" id="rvhAdminRegTable">
          <thead>
            <tr>
              <th>Sl</th>
              <th>Team</th>
              <th>Code</th>
              <th>Program &amp; Category</th>
              <th>Stage / Type</th>
              <th>Slot</th>
              <th>Participant (Adm No &amp; Name)</th>
              <th>Class / Sec</th>
              <th>Song / Topic</th>
              <th>Registered Date &amp; Time</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((x, idx) => {
              const ph = x.p ? getStudentPhoto(x.p) : '';
              return `
                <tr>
                  <td style="font-weight:700;opacity:0.7;">${idx + 1}</td>
                  <td>
                    <span class="rvh-badge rvh-b-purple">
                      <span style="width:7px;height:7px;border-radius:999px;background:${esc(x.team?.color || '#7c3aed')};display:inline-block;"></span>
                      ${esc(x.team ? x.team.name : '—')}
                    </span>
                  </td>
                  <td style="font-family:ui-monospace,monospace;font-weight:800;">${esc(x.item.item_code || '—')}</td>
                  <td>
                    <div style="font-weight:900;">${esc(x.item.name)}</div>
                    <div style="font-size:10.5px;opacity:0.72;">${esc(x.cat ? x.cat.name : '')}</div>
                  </td>
                  <td>
                    <span class="rvh-badge ${isNonStageItem(x.item) ? 'rvh-b-amber' : 'rvh-b-blue'}">${esc(x.item.stage_type || 'Stage')}</span>
                    <span class="rvh-badge rvh-b-slate" style="margin-left:3px;">${esc(getItemType(x.item))}</span>
                  </td>
                  <td style="text-align:center;font-weight:800;">${x.slotNo}</td>
                  <td>
                    ${ph ? `<img src="${esc(ph)}" class="rvh-av-xs" alt="" />` : ''}
                    <strong style="color:#4f46e5;">#${esc(x.p ? getAdmNo(x.p) : '—')}</strong>
                    <strong>${esc(x.p ? x.p.name : '—')}</strong>
                  </td>
                  <td>${esc(x.p ? [getStudentClass(x.p), x.stuCat ? x.stuCat.name : ''].filter(Boolean).join(' • ') : '—')}</td>
                  <td>${esc(x.reg.item_title || '—')}</td>
                  <td class="rvh-ts">🕒 ${esc(x.tsLabel)}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderAdminRegPanel(panel) {
    const { allCount, rows, uniqueDates } = getAdminEnrichedRows();
    const uniqTeams = new Set(rows.map(x => x.teamId)).size;
    const uniqProgs = new Set(rows.map(x => String(x.item.id))).size;
    const latestEntry = rows.reduce((best, cur) => (cur.tsEpoch > (best ? best.tsEpoch : 0) ? cur : best), null);

    panel.innerHTML = `
      <div class="rvh-shell">
        <div class="rvh-head">
          <div>
            <h2 class="rvh-title">📋 ${wingIcon} All Teams Registrations &amp; Timestamps (${activeWing})</h2>
            <p class="rvh-sub">
              Complete live record of every team's registered programs, candidates &amp; exact registration date/time — Copy, Export PDF/Excel, or Share via Email &amp; WhatsApp!
            </p>
          </div>
          <div class="rvh-actions">
            <button type="button" id="rvhAdmCopyBtn" class="rvh-btn copy">📋 Copy / Paste</button>
            <button type="button" id="rvhAdmPdfBtn" class="rvh-btn pdf">📄 PDF</button>
            <button type="button" id="rvhAdmXlsBtn" class="rvh-btn excel">📊 Excel</button>
            <button type="button" id="rvhAdmEmailBtn" class="rvh-btn email">📧 Email</button>
            <button type="button" id="rvhAdmWaBtn" class="rvh-btn wa">💬 WhatsApp</button>
            <button type="button" id="rvhAdmSyncBtn" class="rvh-btn">🔄 Sync</button>
          </div>
        </div>

        <div class="rvh-stats">
          <div class="rvh-stat">
            <div class="rvh-stat-lbl">Showing Entries</div>
            <div class="rvh-stat-val" style="color:#4f46e5;">${rows.length} <span style="font-size:12px;opacity:0.6;">/ ${allCount}</span></div>
          </div>
          <div class="rvh-stat">
            <div class="rvh-stat-lbl">Teams Participating</div>
            <div class="rvh-stat-val" style="color:#7c3aed;">${uniqTeams}</div>
          </div>
          <div class="rvh-stat">
            <div class="rvh-stat-lbl">Programs Filled</div>
            <div class="rvh-stat-val" style="color:#0f766e;">${uniqProgs}</div>
          </div>
          <div class="rvh-stat">
            <div class="rvh-stat-lbl">Latest Entry Time</div>
            <div class="rvh-stat-val" style="font-size:13.5px;margin-top:6px;color:#059669;">${latestEntry ? esc(latestEntry.tsLabel) : '—'}</div>
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:7px;margin-bottom:12px;">
          <button type="button" class="rvh-tab ${aui.viewMode === 'log' ? 'active' : ''}" data-rvh-avm="log" style="padding:6px 12px;font-size:12px;">📋 Detailed Log</button>
          <button type="button" class="rvh-tab ${aui.viewMode === 'program' ? 'active' : ''}" data-rvh-avm="program" style="padding:6px 12px;font-size:12px;">🎭 Program-Wise</button>
          <button type="button" class="rvh-tab ${aui.viewMode === 'team' ? 'active' : ''}" data-rvh-avm="team" style="padding:6px 12px;font-size:12px;">🚩 Team-Wise</button>
        </div>

        <div class="rvh-filters">
          <input id="rvhASearch" class="rvh-inp" type="text" value="${esc(aui.search)}"
            placeholder="🔍 Search Adm No, Student, Program, Team, Topic..." />
          <select id="rvhATeam" class="rvh-sel">
            <option value="">🚩 All Teams (${ast.teams.length})</option>
            ${ast.teams.map(t => `<option value="${esc(t.id)}" ${aui.teamFilter === String(t.id) ? 'selected' : ''}>${esc(t.name)}${t.code ? ' (' + esc(t.code) + ')' : ''}</option>`).join('')}
          </select>
          <select id="rvhACat" class="rvh-sel">
            <option value="">🏷️ All Categories</option>
            ${ast.categories.map(c => `<option value="${esc(c.id)}" ${aui.catFilter === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          ${!isSports ? `
            <select id="rvhAStage" class="rvh-sel">
              <option value="">🎭 Stage &amp; Non-Stage</option>
              <option value="Stage" ${aui.stageFilter === 'Stage' ? 'selected' : ''}>🎭 Stage</option>
              <option value="Non-Stage" ${aui.stageFilter === 'Non-Stage' ? 'selected' : ''}>✍️ Non-Stage</option>
            </select>
          ` : ''}
          <select id="rvhAProg" class="rvh-sel">
            <option value="">📋 All Programs</option>
            ${ast.items.map(it => `<option value="${esc(it.id)}" ${aui.progFilter === String(it.id) ? 'selected' : ''}>${it.item_code ? '[' + esc(it.item_code) + '] ' : ''}${esc(it.name)}</option>`).join('')}
          </select>
          <select id="rvhADate" class="rvh-sel">
            <option value="">📅 All Dates (${uniqueDates.length})</option>
            ${uniqueDates.map(dk => `<option value="${esc(dk)}" ${aui.dateFilter === dk ? 'selected' : ''}>${esc(dk)}</option>`).join('')}
          </select>
          <select id="rvhASort" class="rvh-sel">
            <option value="latest" ${aui.sortBy === 'latest' ? 'selected' : ''}>🕒 Latest Registered First</option>
            <option value="oldest" ${aui.sortBy === 'oldest' ? 'selected' : ''}>🕒 Oldest First</option>
            <option value="program" ${aui.sortBy === 'program' ? 'selected' : ''}>📋 Program-Wise Order</option>
            <option value="team" ${aui.sortBy === 'team' ? 'selected' : ''}>🚩 Team-Wise Order</option>
            <option value="adm" ${aui.sortBy === 'adm' ? 'selected' : ''}>🎓 Admission No. Order</option>
          </select>
        </div>

        ${renderAdminRegTableHtml(rows)}
      </div>
    `;

    panel.querySelector('#rvhAdmCopyBtn')?.addEventListener('click', () => copyAdminRegistrationsText(rows));
    panel.querySelector('#rvhAdmPdfBtn')?.addEventListener('click', () => exportAdminRegistrationsPDF(rows));
    panel.querySelector('#rvhAdmXlsBtn')?.addEventListener('click', () => exportAdminRegistrationsExcel(rows));
    panel.querySelector('#rvhAdmSyncBtn')?.addEventListener('click', loadAdminRegData);

    // Note: #rvhAdmEmailBtn and #rvhAdmWaBtn are automatically upgraded by smart-share-hub.js
    // to offer Copy/Paste, Real PDF File & Real Excel File via Email / Gmail / WhatsApp!

    panel.querySelectorAll('[data-rvh-avm]').forEach(b => {
      b.onclick = () => { aui.viewMode = b.dataset.rvhAvm; renderAdminRegPanel(panel); };
    });

    const sInp = panel.querySelector('#rvhASearch');
    if (sInp) {
      sInp.oninput = e => {
        aui.search = e.target.value;
        renderAdminRegPanel(panel);
        const f = panel.querySelector('#rvhASearch');
        if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
      };
    }
    panel.querySelector('#rvhATeam')?.addEventListener('change', e => { aui.teamFilter = e.target.value; renderAdminRegPanel(panel); });
    panel.querySelector('#rvhACat')?.addEventListener('change', e => { aui.catFilter = e.target.value; renderAdminRegPanel(panel); });
    panel.querySelector('#rvhAStage')?.addEventListener('change', e => { aui.stageFilter = e.target.value; renderAdminRegPanel(panel); });
    panel.querySelector('#rvhAProg')?.addEventListener('change', e => { aui.progFilter = e.target.value; renderAdminRegPanel(panel); });
    panel.querySelector('#rvhADate')?.addEventListener('change', e => { aui.dateFilter = e.target.value; renderAdminRegPanel(panel); });
    panel.querySelector('#rvhASort')?.addEventListener('change', e => { aui.sortBy = e.target.value; renderAdminRegPanel(panel); });
  }

  function mountAdminParticipantsSwitcher() {
    const secParts = document.getElementById('section-participants');
    if (!secParts) return;
    injectStyles();

    let bar = document.getElementById('rvhAdminPartTabs');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'rvhAdminPartTabs';
      bar.className = 'rvh-tabbar';
      secParts.insertBefore(bar, secParts.firstChild);
    } else if (secParts.firstChild !== bar) {
      secParts.insertBefore(bar, secParts.firstChild);
    }

    let panel = document.getElementById('rvhAdminRegRoot');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'rvhAdminRegRoot';
      panel.className = 'rvh-wrap';
      bar.insertAdjacentElement('afterend', panel);
    }

    bar.innerHTML = `
      <div class="rvh-tab-group">
        <button type="button" class="rvh-tab ${aui.tab === 'directory' ? 'active' : ''}" data-rvh-atab="directory">
          👥 Participants Directory &amp; Upload
        </button>
        <button type="button" class="rvh-tab ${aui.tab === 'registrations' ? 'active' : ''}" data-rvh-atab="registrations">
          📋 All Teams Registrations &amp; Timestamps (${ast.registrations.length})
        </button>
      </div>
      <span class="rvh-badge rvh-b-teal">${wingIcon} ${activeWing} Live Monitor</span>
    `;

    bar.querySelectorAll('[data-rvh-atab]').forEach(b => {
      b.onclick = () => {
        aui.tab = b.dataset.rvhAtab;
        if (aui.tab === 'registrations' && !ast.loaded) loadAdminRegData();
        mountAdminParticipantsSwitcher();
      };
    });

    // Toggle visibility cleanly inside #section-participants without touching other sections
    Array.from(secParts.children).forEach(ch => {
      if (ch === bar || ch === panel) return;
      if (ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE') return;
      if (aui.tab === 'registrations') {
        ch.setAttribute('data-rvh-adm-hidden', '1');
      } else if (ch.getAttribute('data-rvh-adm-hidden') === '1') {
        ch.removeAttribute('data-rvh-adm-hidden');
      }
    });

    if (aui.tab === 'registrations') {
      panel.style.display = 'block';
      renderAdminRegPanel(panel);
    } else {
      panel.style.display = 'none';
    }
  }

  function bootAdmin() {
    injectStyles();
    mountAdminParticipantsSwitcher();
    loadAdminRegData();

    setTimeout(() => { mountAdminParticipantsSwitcher(); loadAdminRegData(); }, 700);
    setTimeout(mountAdminParticipantsSwitcher, 1700);

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      clearTimeout(obsTimer);
      obsTimer = setTimeout(() => {
        const secParts = document.getElementById('section-participants');
        if (secParts && !document.getElementById('rvhAdminPartTabs')) {
          mountAdminParticipantsSwitcher();
        }
      }, 200);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootAdmin);
  else bootAdmin();
})();