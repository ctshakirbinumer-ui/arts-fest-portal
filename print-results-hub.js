// print-results-hub.js - Dedicated "12. Print" Admin Sidebar Menu
// Live-synced with "8. Entered Results" status changes (CP / Published / Entered / Draft)
// Multi-filtering: Status (CP / Published), Category, Team, Class, Program, Stage/Non-Stage, Published Date & Time Range
// Exports & Sharing: Print / PDF (with Logo & Branding), Excel (.xlsx), Email & WhatsApp + 1-Click Publish CP after Announcement
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__prHubModuleLoaded) return;
  window.__prHubModuleLoaded = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const wingIcon = isSports ? '⚽' : '🎨';

  const SIDEBAR_ACTIVE_CLASSES = [
    'active', 'asb-active', 'tab-active', 'active-tab', 'is-active', 'selected',
    'bg-indigo-600', 'bg-purple-600', 'bg-violet-600', 'bg-emerald-600', 'bg-blue-600', 'text-white'
  ];

  const st = {
    fest: null,
    teams: [],
    categories: [],
    items: [],
    participants: [],
    results: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    partsById: {},
    resultsByItemId: {},
    classCol: 'class_name',
    statusCol: 'result_status',
    pubAtCol: 'published_at',
    loading: false,
    loaded: false,
    isActiveTab: false
  };

  const ui = {
    status: 'cp_pub',     // cp_pub | checked | published | entered | entering | all_with_results
    cat: '',
    team: '',
    cls: '',
    program: '',
    stageType: '',
    date: '',             // YYYY-MM-DD
    timeFrom: '',         // HH:MM
    timeTo: '',           // HH:MM
    search: '',
    sort: 'latest',       // latest | oldest | code | name | cat
    layout: 'cards',      // cards | table
    excludedItemIds: new Set()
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

  function getAdmNo(p) {
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
  }

  function getStudentClass(p) {
    if (!p) return '';
    return String(
      p[st.classCol] || p.class_name || p.student_class || p.class || p.std || p.division || ''
    ).trim();
  }

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || 'Individual'
    ).trim() || 'Individual';
  }

  function getEffectiveStatus(item, resList) {
    const raw = String((item && item[st.statusCol]) || item?.result_status || '').trim().toLowerCase();
    if (raw === 'published') return 'published';
    if (raw === 'checked' || raw === 'cp' || raw === 'checked_to_publish') return 'checked';
    if (raw === 'entered') return 'entered';
    if (raw === 'entering' || raw === 'draft') return 'entering';
    if (resList && resList.length > 0) return 'entered';
    return 'not_entered';
  }

  function statusLabel(code) {
    if (code === 'published') return 'Published (P)';
    if (code === 'checked') return 'Checked to Publish (CP)';
    if (code === 'entered') return 'Entered';
    if (code === 'entering') return 'Entering (Draft)';
    return 'Not Entered';
  }

  function formatGradeLabel(raw) {
    const s = String(raw || '').trim().toLowerCase();
    if (!s || s === 'none' || s === 'no grade' || s === '-') return 'No Grade';
    if (s === 'a' || s.includes('grade a')) return 'Grade A';
    if (s === 'b' || s.includes('grade b')) return 'Grade B';
    if (s === 'c' || s.includes('grade c')) return 'Grade C';
    return String(raw).trim();
  }

  function posOrder(pos) {
    const s = String(pos || '').trim().toLowerCase();
    if (s.startsWith('1')) return 1;
    if (s.startsWith('2')) return 2;
    if (s.startsWith('3')) return 3;
    return 4;
  }

  function posMedal(pos) {
    const s = String(pos || '').trim().toLowerCase();
    if (s.startsWith('1')) return '🥇';
    if (s.startsWith('2')) return '🥈';
    if (s.startsWith('3')) return '🥉';
    return '🎖️';
  }

  function toLocalDateStr(d) {
    if (!d || isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function toLocalTimeMin(d) {
    if (!d || isNaN(d.getTime())) return null;
    return d.getHours() * 60 + d.getMinutes();
  }

  function parseHHMM(str) {
    const m = String(str || '').trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  }

  function fmtDateDisplay(d) {
    if (!d || isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function fmtTimeDisplay(d) {
    if (!d || isNaN(d.getTime())) return '—';
    return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  }

  function fmtDateTimeDisplay(d) {
    if (!d || isNaN(d.getTime())) return 'Not published yet';
    return `${fmtDateDisplay(d)}, ${fmtTimeDisplay(d)}`;
  }

  function getProgramTimestamp(item, resList, status) {
    const pubIso = item && (item[st.pubAtCol] || item.published_at || item.result_published_at);
    if (status === 'published' && pubIso) {
      const d = new Date(pubIso);
      if (!isNaN(d.getTime())) return { date: d, isPublishedTime: true };
    }
    if (item && item.updated_at) {
      const d = new Date(item.updated_at);
      if (!isNaN(d.getTime())) return { date: d, isPublishedTime: status === 'published' };
    }
    if (resList && resList.length > 0) {
      const times = resList
        .map(r => r.created_at ? new Date(r.created_at).getTime() : 0)
        .filter(t => t > 0);
      if (times.length > 0) {
        return { date: new Date(Math.max(...times)), isPublishedTime: false };
      }
    }
    return { date: null, isPublishedTime: false };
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
  // 1. NETWORK HELPER & LIVE SYNC WITH ENTERED RESULTS / RESULTS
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
        /\/rest\/v1\/(items|results|participants|teams|categories|fest_settings)/.test(rawUrl)) {
      clearTimeout(window.__prSyncTimer);
      window.__prSyncTimer = setTimeout(() => loadAllData(true), 420);
    }

    return res;
  };

  // =========================================================
  // 2. STYLES
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('prHubStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'prHubStyles';
      style.textContent = `
        [data-pr-hidden-section="1"] {
          display: none !important;
        }

        /* Single Pseudo-Icon Override & Exact Alignment for 12. Print Sidebar Button */
        html body button[data-pr-pseudo-ico]::before {
          content: attr(data-pr-pseudo-ico) !important;
        }
        html body #prAdminNavBtn {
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
        #prAdminNavBtn .pr-sb-lbl {
          flex: 1 1 auto;
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          text-align: left;
        }
        #prAdminNavBtn #prNavReadyCount {
          margin-left: 6px;
          font-size: 10px;
          font-weight: 800;
          padding: 2px 6px;
          border-radius: 999px;
          background: rgba(99, 102, 241, 0.14);
          flex-shrink: 0;
          line-height: 1.2;
        }

        /* Active Highlight for 12. Print */
        html body #prAdminNavBtn.pr-sb-active,
        html body #prAdminNavBtn.pr-sb-active[type="button"] {
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5 0%, #6366f1 55%, #7c3aed 100%) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          border-color: transparent !important;
          outline: none !important;
          box-shadow: 0 8px 20px -6px rgba(79, 70, 229, 0.52) !important;
          transform: none !important;
        }
        html body[data-fest-wing="Sports"] #prAdminNavBtn.pr-sb-active,
        html body[data-fest-wing="Sports"] #prAdminNavBtn.pr-sb-active[type="button"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669 0%, #0d9488 60%, #0284c7 100%) !important;
          box-shadow: 0 8px 20px -6px rgba(5, 150, 105, 0.50) !important;
        }
        html body #prAdminNavBtn.pr-sb-active * {
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body #prAdminNavBtn.pr-sb-active #prNavReadyCount {
          background: rgba(255, 255, 255, 0.24) !important;
        }

        /* Cleanly De-Highlight Other Sidebar Buttons when 12. Print is Active */
        html body aside button[data-pr-inactive="1"],
        html body [id*="sidebar" i] button[data-pr-inactive="1"],
        html body [class*="sidebar" i] button[data-pr-inactive="1"],
        html body button[data-pr-inactive="1"] {
          background-color: transparent !important;
          background-image: none !important;
          color: #334155 !important;
          -webkit-text-fill-color: #334155 !important;
          box-shadow: none !important;
          border-color: transparent !important;
          outline: none !important;
          transform: none !important;
        }
        html body button[data-pr-inactive="1"] * {
          color: inherit !important;
          -webkit-text-fill-color: inherit !important;
        }
        html body.fest-dark button[data-pr-inactive="1"] {
          color: #cbd5e1 !important;
          -webkit-text-fill-color: #cbd5e1 !important;
        }

        /* Print Hub Page Layout */
        #section-print-results {
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
        }
        .pr-panel {
          background: rgba(255, 255, 255, 0.98);
          border: 1px solid #e2e8f0;
          border-radius: 22px;
          padding: 22px;
          box-shadow: 0 14px 36px -16px rgba(15, 23, 42, 0.10);
        }
        body.fest-dark .pr-panel {
          background: rgba(15, 23, 42, 0.95);
          border-color: #334155;
          color: #f8fafc;
        }
        .pr-head {
          display: flex;
          flex-wrap: wrap;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 15px;
        }
        .pr-title {
          margin: 0;
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 20px;
          font-weight: 900;
          line-height: 1.25;
        }
        .pr-sub {
          margin: 4px 0 0;
          font-size: 12.5px;
          opacity: 0.76;
          font-weight: 500;
        }

        /* Export Action Bar */
        .pr-action-bar {
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          margin-bottom: 14px;
        }
        .pr-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
          align-items: center;
        }
        html body button.pr-btn[type="button"],
        html body button.pr-btn[type="submit"] {
          border: 1px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          padding: 8px 13px;
          border-radius: 11px;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          white-space: nowrap;
          transition: all 0.14s ease;
        }
        body.fest-dark button.pr-btn[type="button"],
        body.fest-dark button.pr-btn[type="submit"] {
          background-color: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }
        html body button.pr-btn.primary[type="button"] {
          border: none !important;
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          box-shadow: 0 6px 16px -6px rgba(79, 70, 229, 0.5);
        }
        html body[data-fest-wing="Sports"] button.pr-btn.primary[type="button"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        }
        html body button.pr-btn.pdf[type="button"] {
          border: none !important;
          background-color: #e11d48 !important;
          background-image: linear-gradient(135deg, #e11d48, #be123c) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.pr-btn.excel[type="button"] {
          border: none !important;
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #047857) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.pr-btn.email[type="button"] {
          border: none !important;
          background-color: #0284c7 !important;
          background-image: linear-gradient(135deg, #0284c7, #0369a1) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.pr-btn.wa[type="button"] {
          border: none !important;
          background-color: #16a34a !important;
          background-image: linear-gradient(135deg, #16a34a, #15803d) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.pr-btn.pub-now[type="button"] {
          border: none !important;
          background-color: #7c3aed !important;
          background-image: linear-gradient(135deg, #6d28d9, #9333ea) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.pr-btn.danger[type="button"] {
          border: 1px solid #fecdd3 !important;
          background-color: #fff1f2 !important;
          color: #be123c !important;
          -webkit-text-fill-color: #be123c !important;
        }
        html body button.pr-btn.mini[type="button"] {
          padding: 5px 10px;
          font-size: 11px;
          border-radius: 9px;
        }
        html body button.pr-btn:disabled { opacity: 0.45; cursor: not-allowed; }

        /* Status Pills Strip */
        .pr-pills {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          align-items: center;
          padding: 11px 13px;
          border-radius: 15px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          margin-bottom: 12px;
        }
        body.fest-dark .pr-pills { background: rgba(30, 41, 59, 0.55); border-color: #334155; }
        html body button.pr-pill[type="button"] {
          border: 1.5px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #1e293b !important;
          -webkit-text-fill-color: #1e293b !important;
          padding: 5px 11px;
          border-radius: 999px;
          font-size: 11.5px;
          font-weight: 800;
          cursor: pointer;
          white-space: nowrap;
        }
        body.fest-dark button.pr-pill[type="button"] {
          background-color: #0f172a !important;
          border-color: #475569 !important;
          color: #e2e8f0 !important;
          -webkit-text-fill-color: #e2e8f0 !important;
        }
        html body button.pr-pill.active[type="button"] {
          border-color: transparent !important;
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body[data-fest-wing="Sports"] button.pr-pill.active[type="button"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        }

        /* Multi-Filter Grid */
        .pr-filter-box {
          padding: 13px 14px;
          border-radius: 16px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          margin-bottom: 14px;
          display: flex;
          flex-direction: column;
          gap: 9px;
        }
        body.fest-dark .pr-filter-box { background: rgba(30, 41, 59, 0.55); border-color: #334155; }
        .pr-filter-row {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          align-items: center;
        }
        .pr-inp, .pr-sel {
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 11px !important;
          padding: 8px 11px !important;
          font-size: 12.5px !important;
          background: #ffffff !important;
          color: #0f172a !important;
          outline: none;
          box-sizing: border-box;
          font-family: inherit;
        }
        .pr-filter-row .pr-inp { flex: 1.8 1 200px !important; width: auto !important; min-width: 160px !important; }
        .pr-filter-row .pr-sel { flex: 1 1 135px !important; width: auto !important; min-width: 125px !important; }
        .pr-dt-field {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: #ffffff;
          border: 1.5px solid #cbd5e1;
          border-radius: 11px;
          padding: 4px 10px;
          font-size: 11.5px;
          font-weight: 800;
          color: #334155;
        }
        .pr-dt-field input {
          border: none !important;
          background: transparent !important;
          color: inherit !important;
          font-size: 12px !important;
          font-weight: 800 !important;
          outline: none !important;
          padding: 3px 2px !important;
        }
        body.fest-dark .pr-inp, body.fest-dark .pr-sel, body.fest-dark .pr-dt-field {
          background: #0f172a !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
        }

        /* Layout Toggle & Selection Bar */
        .pr-subbar {
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          margin-bottom: 12px;
          font-size: 12px;
          font-weight: 700;
        }
        .pr-seg {
          display: inline-flex;
          padding: 3px;
          border-radius: 11px;
          background: #f1f5f9;
          border: 1px solid #e2e8f0;
          gap: 4px;
        }
        body.fest-dark .pr-seg { background: #1e293b; border-color: #334155; }
        html body button.pr-seg-btn[type="button"] {
          border: none !important;
          background: transparent !important;
          color: #475569 !important;
          -webkit-text-fill-color: #475569 !important;
          padding: 5px 11px;
          border-radius: 8px;
          font-size: 11.5px;
          font-weight: 800;
          cursor: pointer;
        }
        html body button.pr-seg-btn.active[type="button"] {
          background: #4f46e5 !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body[data-fest-wing="Sports"] button.pr-seg-btn.active[type="button"] {
          background: #059669 !important;
        }

        /* Announcement Cards View */
        .pr-cards-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(420px, 1fr));
          gap: 14px;
        }
        @media (max-width: 560px) {
          .pr-cards-grid { grid-template-columns: 1fr; }
        }
        .pr-prog-card {
          border: 1.5px solid #e2e8f0;
          border-radius: 18px;
          background: #ffffff;
          overflow: hidden;
          transition: border-color 0.15s ease, opacity 0.15s ease;
        }
        .pr-prog-card.unchecked { opacity: 0.52; border-style: dashed; }
        .pr-prog-card.cp-card { border-color: #93c5fd; }
        .pr-prog-card.pub-card { border-color: #86efac; }
        body.fest-dark .pr-prog-card { background: #1e293b; border-color: #334155; }

        .pr-prog-card-head {
          padding: 13px 15px;
          background: #f8fafc;
          border-bottom: 1px solid #e2e8f0;
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 10px;
        }
        body.fest-dark .pr-prog-card-head { background: rgba(15, 23, 42, 0.72); border-color: #334155; }

        .pr-badge {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 10.5px;
          font-weight: 800;
          white-space: nowrap;
        }
        .pr-b-green { background: #dcfce7; color: #166534; }
        .pr-b-blue { background: #dbeafe; color: #1d4ed8; }
        .pr-b-amber { background: #fef3c7; color: #92400e; }
        .pr-b-purple { background: #f3e8ff; color: #6b21a8; }
        .pr-b-slate { background: #f1f5f9; color: #475569; }
        body.fest-dark .pr-b-slate { background: #0f172a; color: #cbd5e1; }

        /* Table */
        .pr-table-wrap {
          width: 100%;
          overflow-x: auto;
          border: 1.5px solid #e2e8f0;
          border-radius: 16px;
        }
        body.fest-dark .pr-table-wrap { border-color: #334155; }
        .pr-table { width: 100%; border-collapse: collapse; font-size: 12px; }
        .pr-table th {
          background: #f1f5f9 !important;
          padding: 9px 10px !important;
          text-align: left;
          font-size: 10.5px;
          font-weight: 800;
          text-transform: uppercase;
          border-bottom: 1.5px solid #e2e8f0 !important;
          white-space: nowrap;
        }
        .pr-table th.num, .pr-table td.num { text-align: center; }
        .pr-table td {
          padding: 8px 10px !important;
          border-bottom: 1px solid #f1f5f9 !important;
          vertical-align: middle;
        }
        body.fest-dark .pr-table th { background: #1e293b !important; border-color: #334155 !important; }
        body.fest-dark .pr-table td { border-color: rgba(51, 65, 85, 0.5) !important; }

        /* Modals */
        .pr-modal-bg {
          position: fixed;
          inset: 0;
          z-index: 10180;
          background: rgba(2, 6, 23, 0.78);
          backdrop-filter: blur(6px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
        }
        .pr-modal-box {
          background: #ffffff;
          color: #0f172a;
          width: 100%;
          max-width: 640px;
          max-height: 90vh;
          display: flex;
          flex-direction: column;
          border-radius: 22px;
          overflow: hidden;
          box-shadow: 0 28px 68px rgba(0, 0, 0, 0.5);
        }
        body.fest-dark .pr-modal-box { background: #0f172a; color: #f8fafc; border: 1px solid #334155; }
        .pr-modal-head {
          padding: 16px 20px;
          border-bottom: 1px solid #e2e8f0;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
        }
        body.fest-dark .pr-modal-head { border-color: #1e293b; }
        .pr-modal-body { padding: 16px 20px; overflow-y: auto; flex: 1; }
        .pr-modal-foot {
          padding: 13px 20px;
          border-top: 1px solid #e2e8f0;
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          background: #f8fafc;
        }
        body.fest-dark .pr-modal-foot { background: #0f172a; border-color: #1e293b; }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 3. SIDEBAR MENU ("12. Print") & SECTION MANAGEMENT
  // =========================================================
  function ensurePrintSection() {
    let sec = document.getElementById('section-print-results');
    if (sec) return sec;

    const refSec = document.getElementById('section-results') || document.getElementById('section-items');
    if (!refSec || !refSec.parentElement) return null;

    sec = document.createElement('section');
    sec.id = 'section-print-results';
    sec.className = 'hidden';
    sec.style.display = 'none';
    refSec.parentElement.appendChild(sec);
    return sec;
  }

  function findSidebarContainerAndAnchor() {
    const btns = Array.from(document.querySelectorAll('aside button, nav button, [id*="sidebar" i] button, [class*="sidebar" i] button'));
    if (!btns.length) return null;

    const phBtn = document.getElementById('phStatusNavBtn');
    if (phBtn && phBtn.parentElement) {
      return { container: phBtn.parentElement, anchorBtn: phBtn };
    }
    const galBtn = btns.find(b => /\bGallery\b/i.test((b.textContent || '').trim()));
    if (galBtn && galBtn.parentElement) {
      return { container: galBtn.parentElement, anchorBtn: galBtn };
    }
    const erBtn = document.getElementById('erAdminNavBtn');
    if (erBtn && erBtn.parentElement) {
      return { container: erBtn.parentElement, anchorBtn: erBtn };
    }
    const resBtn = btns.find(b => /7\.\s*Results/i.test((b.textContent || '').trim()));
    if (resBtn && resBtn.parentElement) {
      return { container: resBtn.parentElement, anchorBtn: resBtn };
    }
    return null;
  }

  function setSingleSidebarIcon(btn, emoji, label, badgeHtml) {
    if (!btn) return;
    const beforeContent = getComputedStyle(btn, '::before').content;
    const hasPseudoIcon = Boolean(
      beforeContent &&
      beforeContent !== 'none' &&
      beforeContent !== 'normal' &&
      beforeContent !== '""' &&
      beforeContent !== "''"
    );

    Array.from(btn.attributes).forEach(attr => {
      if (attr.name.startsWith('data-') && !attr.name.startsWith('data-pr-')) {
        const val = String(attr.value || '').trim();
        if (val && val.length <= 6 && !/[a-zA-Z0-9]/.test(val)) {
          btn.setAttribute(attr.name, emoji);
        }
      }
    });

    if (hasPseudoIcon) {
      btn.setAttribute('data-pr-pseudo-ico', emoji);
      btn.innerHTML = `<span class="pr-sb-lbl">${esc(label)}</span>${badgeHtml || ''}`;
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
      lbl.className = 'pr-sb-lbl';
      lbl.textContent = label;
      btn.appendChild(lbl);
      if (badgeHtml) {
        const tmp = document.createElement('div');
        tmp.innerHTML = badgeHtml;
        if (tmp.firstElementChild) btn.appendChild(tmp.firstElementChild);
      }
    } else {
      btn.innerHTML =
        `<span style="margin-right:8px;flex-shrink:0;">${emoji}</span>` +
        `<span class="pr-sb-lbl">${esc(label)}</span>` +
        (badgeHtml || '');
    }
  }

  function updateNavReadyCount() {
    const b = document.getElementById('prNavReadyCount');
    if (!b || !st.loaded) return;
    const readyCnt = st.items.filter(it => {
      const s = getEffectiveStatus(it, st.resultsByItemId[String(it.id)] || []);
      return s === 'checked' || s === 'published';
    }).length;
    b.textContent = String(readyCnt);
  }

  function ensurePrintSidebarButton() {
    const navInfo = findSidebarContainerAndAnchor();
    if (!navInfo || !navInfo.container || !navInfo.anchorBtn) return null;

    let btn = document.getElementById('prAdminNavBtn');
    if (btn) {
      if (navInfo.anchorBtn !== btn && btn.previousElementSibling !== navInfo.anchorBtn) {
        navInfo.anchorBtn.insertAdjacentElement('afterend', btn);
      }
      updateNavReadyCount();
      return btn;
    }

    const standardTpl = Array.from(navInfo.container.querySelectorAll('button')).find(b =>
      /5\.\s*Participants|7\.\s*Results/i.test((b.textContent || '').trim())
    ) || navInfo.anchorBtn;

    btn = standardTpl.cloneNode(true);
    btn.id = 'prAdminNavBtn';
    btn.type = 'button';
    btn.removeAttribute('onclick');
    btn.removeAttribute('data-section');
    btn.removeAttribute('data-target');
    btn.removeAttribute('data-tab');
    btn.removeAttribute('data-er-pseudo-ico');
    btn.removeAttribute('data-ph-pseudo-ico');
    btn.removeAttribute('data-er-is-gallery-btn');
    btn.classList.remove(...SIDEBAR_ACTIVE_CLASSES, 'er-sb-active', 'ph-sb-active', 'er-gallery-nav-btn');
    btn.title = '12. Print — Filter & Export CP / Published Results (PDF, Excel, Email, WhatsApp)';

    navInfo.anchorBtn.insertAdjacentElement('afterend', btn);

    setSingleSidebarIcon(btn, '🖨️', '12. Print', `<span id="prNavReadyCount">0</span>`);
    updateNavReadyCount();

    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      openPrintTab();
    });

    return btn;
  }

  function setSidebarHighlightForPrint(activeBtn) {
    const navInfo = findSidebarContainerAndAnchor();
    if (!navInfo || !navInfo.container) return;

    Array.from(navInfo.container.querySelectorAll('button')).forEach(b => {
      if (b === activeBtn) {
        b.removeAttribute('data-pr-inactive');
        b.removeAttribute('data-er-inactive');
        b.removeAttribute('data-ph-inactive');
        b.style.removeProperty('background');
        b.style.removeProperty('background-color');
        b.style.removeProperty('background-image');
        b.style.removeProperty('box-shadow');
        b.style.removeProperty('border-color');
        b.style.removeProperty('transform');
        b.classList.add('pr-sb-active');
      } else {
        b.classList.remove('pr-sb-active', 'er-sb-active', 'ph-sb-active', ...SIDEBAR_ACTIVE_CLASSES);
        b.removeAttribute('data-er-white-text');
        b.setAttribute('data-pr-inactive', '1');
        b.style.setProperty('background', 'transparent', 'important');
        b.style.setProperty('background-image', 'none', 'important');
        b.style.setProperty('box-shadow', 'none', 'important');
        b.style.setProperty('border-color', 'transparent', 'important');
        b.style.setProperty('transform', 'none', 'important');
      }
    });
  }

  function clearSidebarHighlightForPrint() {
    const navInfo = findSidebarContainerAndAnchor();
    if (!navInfo || !navInfo.container) return;

    Array.from(navInfo.container.querySelectorAll('button')).forEach(b => {
      b.classList.remove('pr-sb-active');
      b.removeAttribute('data-pr-inactive');
      b.style.removeProperty('background');
      b.style.removeProperty('background-color');
      b.style.removeProperty('background-image');
      b.style.removeProperty('box-shadow');
      b.style.removeProperty('border-color');
      b.style.removeProperty('transform');
    });
  }

  function openPrintTab() {
    const sec = ensurePrintSection();
    if (!sec) return;
    st.isActiveTab = true;

    const parent = sec.parentElement;
    if (parent) {
      Array.from(parent.children).forEach(ch => {
        if (ch === sec) return;
        if (ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE' || ch.tagName === 'HEADER' || ch.tagName === 'ASIDE') return;
        if (ch.id === 'festWingSwitcherBar' || ch.id === 'msAdminPowerBar') return;
        ch.setAttribute('data-pr-hidden-section', '1');
      });
    }

    const galSec = document.getElementById('section-gallery') || document.querySelector('[data-er-gal-root="1"]');
    if (galSec && galSec !== sec) galSec.setAttribute('data-pr-hidden-section', '1');

    sec.removeAttribute('data-er-hidden-section');
    sec.removeAttribute('data-ph-hidden-section');
    sec.removeAttribute('data-pr-hidden-section');
    sec.classList.remove('hidden');
    sec.style.display = 'block';

    const btn = document.getElementById('prAdminNavBtn');
    if (btn) {
      setSidebarHighlightForPrint(btn);
      setTimeout(() => { if (st.isActiveTab) setSidebarHighlightForPrint(btn); }, 80);
    }

    renderPrintHubView();
    loadAllData(true);
  }

  function closePrintTab() {
    if (!st.isActiveTab) return;
    st.isActiveTab = false;

    document.querySelectorAll('[data-pr-hidden-section="1"]').forEach(el => {
      el.removeAttribute('data-pr-hidden-section');
    });

    const sec = document.getElementById('section-print-results');
    if (sec) {
      sec.style.display = 'none';
      sec.classList.add('hidden');
    }

    clearSidebarHighlightForPrint();
  }

  // =========================================================
  // 4. DATA LOADER
  // =========================================================
  function detectColumns() {
    if (st.participants.length) {
      const pKeys = new Set();
      st.participants.forEach(p => Object.keys(p || {}).forEach(k => pKeys.add(k)));
      st.classCol = ['class_name', 'student_class', 'class', 'std', 'division'].find(k => pKeys.has(k)) || 'class_name';
    }
    if (st.items.length) {
      const iKeys = new Set(Object.keys(st.items[0] || {}));
      st.statusCol = ['result_status', 'status'].find(k => iKeys.has(k)) || 'result_status';
      st.pubAtCol = ['published_at', 'result_published_at', 'updated_at'].find(k => iKeys.has(k)) || 'published_at';
    }
  }

  async function loadAllData(silent = false) {
    if (st.loading) return;
    st.loading = true;
    try {
      const [festArr, teams, cats, items, parts, results] = await Promise.all([
        restGet('fest_settings?select=*&limit=1'),
        restGet('teams?select=*&order=name.asc'),
        restGet('categories?select=*&order=name.asc'),
        restGet(`items?select=*&wing=eq.${activeWing}&order=name.asc`),
        restGet('participants?select=*'),
        restGet(`results?select=*&wing=eq.${activeWing}&order=created_at.asc`)
      ]);

      st.fest = (Array.isArray(festArr) && festArr[0]) || null;
      st.teams = Array.isArray(teams) ? teams : [];
      st.categories = Array.isArray(cats) ? cats : [];
      st.items = Array.isArray(items) ? items : [];
      st.participants = Array.isArray(parts) ? parts : [];
      st.results = Array.isArray(results) ? results : [];

      detectColumns();

      st.teamsById = {};
      st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });
      st.catsById = {};
      st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
      st.itemsById = {};
      st.items.forEach(it => { st.itemsById[String(it.id)] = it; });
      st.partsById = {};
      st.participants.forEach(p => { st.partsById[String(p.id)] = p; });

      st.resultsByItemId = {};
      st.results.forEach(r => {
        const k = String(r.item_id || '');
        if (!k) return;
        if (!st.resultsByItemId[k]) st.resultsByItemId[k] = [];
        st.resultsByItemId[k].push(r);
      });

      st.loaded = true;
      ensurePrintSidebarButton();
      updateNavReadyCount();

      if (st.isActiveTab) {
        renderPrintHubView();
      }
    } catch (_) {
    } finally {
      st.loading = false;
    }
  }

  // =========================================================
  // 5. FILTER & MODEL BUILDER
  // =========================================================
  function getDistinctClasses() {
    const set = new Set();
    st.participants.forEach(p => {
      const c = getStudentClass(p);
      if (c) set.add(c);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }

  function buildPrintModel() {
    const fromMin = parseHHMM(ui.timeFrom);
    const toMin = parseHHMM(ui.timeTo);
    const q = ui.search.trim().toLowerCase();

    const allPrograms = st.items.map(it => {
      const resList = (st.resultsByItemId[String(it.id)] || []).slice().sort((a, b) =>
        posOrder(a.position) - posOrder(b.position) || (Number(b.points) || 0) - (Number(a.points) || 0)
      );
      const status = getEffectiveStatus(it, resList);
      const cat = st.catsById[String(it.category_id)] || null;
      const tsInfo = getProgramTimestamp(it, resList, status);
      const dateStr = toLocalDateStr(tsInfo.date);
      const timeMin = toLocalTimeMin(tsInfo.date);

      const winners = resList.map(r => {
        const p = r.participant_id ? st.partsById[String(r.participant_id)] : null;
        const team = st.teamsById[String(r.team_id || (p && p.team_id))] || null;
        const stuCat = p ? st.catsById[String(p.category_id)] : cat;
        const cls = p ? getStudentClass(p) : '';
        return {
          res: r,
          p,
          team,
          cat: stuCat || cat,
          cls,
          posText: r.position && r.position !== 'None' ? r.position : 'Grade Only',
          gradeText: formatGradeLabel(r.grade),
          points: Number(r.points) || 0
        };
      });

      return {
        item: it,
        cat,
        status,
        tsDate: tsInfo.date,
        isPublishedTime: tsInfo.isPublishedTime,
        dateStr,
        timeMin,
        stageType: it.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage',
        itemType: getItemType(it),
        winners
      };
    });

    const withResults = allPrograms.filter(p => p.winners.length > 0 || p.status === 'checked' || p.status === 'published');

    const counts = {
      cp_pub: withResults.filter(p => p.status === 'checked' || p.status === 'published').length,
      checked: withResults.filter(p => p.status === 'checked').length,
      published: withResults.filter(p => p.status === 'published').length,
      entered: withResults.filter(p => p.status === 'entered').length,
      entering: withResults.filter(p => p.status === 'entering').length,
      all_with_results: withResults.length
    };

    const filteredPrograms = [];

    withResults.forEach(pg => {
      // 1. Status filter
      if (ui.status === 'cp_pub' && pg.status !== 'checked' && pg.status !== 'published') return;
      if (ui.status === 'checked' && pg.status !== 'checked') return;
      if (ui.status === 'published' && pg.status !== 'published') return;
      if (ui.status === 'entered' && pg.status !== 'entered') return;
      if (ui.status === 'entering' && pg.status !== 'entering') return;

      // 2. Category / Program / Stage Type filters
      if (ui.cat && String(pg.item.category_id) !== ui.cat) return;
      if (ui.program && String(pg.item.id) !== ui.program) return;
      if (!isSports && ui.stageType && pg.stageType !== ui.stageType) return;

      // 3. Date & Time filters
      if (ui.date && pg.dateStr !== ui.date) return;
      if (fromMin !== null && (pg.timeMin === null || pg.timeMin < fromMin)) return;
      if (toMin !== null && (pg.timeMin === null || pg.timeMin > toMin)) return;

      // 4. Winner-level filters (Team, Class, Search)
      const progTextMatches = !q || `${pg.item.item_code || ''} ${pg.item.name} ${pg.cat ? pg.cat.name : ''}`.toLowerCase().includes(q);

      const matchedWinners = pg.winners.filter(w => {
        if (ui.team && String(w.team?.id || '') !== ui.team) return false;
        if (ui.cls && w.cls !== ui.cls) return false;
        if (q && !progTextMatches) {
          const hay = `${w.p ? getAdmNo(w.p) + ' ' + w.p.name : ''} ${w.team ? w.team.name : ''} ${w.cls} ${w.posText} ${w.gradeText}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      if ((ui.team || ui.cls || (q && !progTextMatches)) && matchedWinners.length === 0) return;

      filteredPrograms.push(Object.assign({}, pg, { winners: matchedWinners }));
    });

    // Sorting
    filteredPrograms.sort((a, b) => {
      const ta = a.tsDate ? a.tsDate.getTime() : 0;
      const tb = b.tsDate ? b.tsDate.getTime() : 0;
      if (ui.sort === 'latest') return tb - ta || String(a.item.name).localeCompare(String(b.item.name));
      if (ui.sort === 'oldest') return ta - tb || String(a.item.name).localeCompare(String(b.item.name));
      if (ui.sort === 'code') return String(a.item.item_code || 'ZZZ').localeCompare(String(b.item.item_code || 'ZZZ'), undefined, { numeric: true });
      if (ui.sort === 'cat') return String(a.cat?.name || '').localeCompare(String(b.cat?.name || '')) || String(a.item.name).localeCompare(String(b.item.name));
      return String(a.item.name).localeCompare(String(b.item.name));
    });

    const selectedPrograms = filteredPrograms.filter(pg => !ui.excludedItemIds.has(String(pg.item.id)));
    const selectedWinnersCount = selectedPrograms.reduce((sum, pg) => sum + pg.winners.length, 0);
    const selectedCpPrograms = selectedPrograms.filter(pg => pg.status === 'checked');

    return {
      counts,
      allProgramsWithResults: withResults,
      filteredPrograms,
      selectedPrograms,
      selectedWinnersCount,
      selectedCpPrograms
    };
  }

  // =========================================================
  // 6. ONE-CLICK PUBLISH CP -> PUBLISHED (AFTER ANNOUNCEMENT)
  // =========================================================
  async function publishSelectedCpPrograms(cpPrograms) {
    if (!cpPrograms.length) return;
    const names = cpPrograms.slice(0, 6).map(p => `• ${p.item.name}`).join('\n') +
      (cpPrograms.length > 6 ? `\n...and ${cpPrograms.length - 6} more` : '');

    if (!confirm(`Publish ${cpPrograms.length} Checked-to-Publish (CP) program${cpPrograms.length > 1 ? 's' : ''} to the Public Portal?\n\n${names}`)) {
      return;
    }

    const btn = document.getElementById('prPublishCpBtn');
    if (btn) { btn.disabled = true; btn.textContent = `Publishing ${cpPrograms.length}...`; }

    const nowIso = new Date().toISOString();
    let done = 0;

    try {
      for (const pg of cpPrograms) {
        const payload = {};
        payload[st.statusCol] = 'published';
        if (st.pubAtCol) payload[st.pubAtCol] = nowIso;

        let attempts = 0;
        while (attempts < 3) {
          attempts++;
          const { error } = await db.from('items').update(payload).eq('id', pg.item.id);
          if (!error) { done++; break; }
          const msg = String(error.message || '');
          const colMatch = msg.match(/Could not find the '([^']+)' column/i) ||
                           msg.match(/column "([^"]+)" of relation "items" does not exist/i);
          if (colMatch && colMatch[1] && colMatch[1] in payload && colMatch[1] !== st.statusCol) {
            delete payload[colMatch[1]];
          } else {
            throw error;
          }
        }
      }
      notify(`🚀 ${done} program${done > 1 ? 's' : ''} published live to the Public Portal!`);
      await loadAllData(true);
    } catch (err) {
      notify('Publish failed: ' + err.message, true);
      if (btn) { btn.disabled = false; renderPrintHubView(); }
    }
  }

  // =========================================================
  // 7. EXPORTS & SHARING (PDF / EXCEL / EMAIL / WHATSAPP)
  // =========================================================
  function getActiveFilterSummaryText() {
    const parts = [];
    const stMap = {
      cp_pub: 'CP & Published',
      checked: 'Checked to Publish (CP)',
      published: 'Published (P)',
      entered: 'Entered',
      entering: 'Entering (Draft)',
      all_with_results: 'All Entered Results'
    };
    parts.push(`Status: ${stMap[ui.status] || ui.status}`);
    if (ui.cat && st.catsById[ui.cat]) parts.push(`Category: ${st.catsById[ui.cat].name}`);
    if (ui.team && st.teamsById[ui.team]) parts.push(`Team: ${st.teamsById[ui.team].name}`);
    if (ui.cls) parts.push(`Class: ${ui.cls}`);
    if (ui.program && st.itemsById[ui.program]) parts.push(`Program: ${st.itemsById[ui.program].name}`);
    if (ui.date) parts.push(`Date: ${ui.date}`);
    if (ui.timeFrom || ui.timeTo) parts.push(`Time: ${ui.timeFrom || '00:00'} – ${ui.timeTo || '23:59'}`);
    return parts.join(' • ');
  }

  function exportResultsPDF(selectedPrograms) {
    if (!selectedPrograms.length) {
      notify('Select at least one program to print / export PDF.', true);
      return;
    }

    const brand = getFestBrandInfo();
    const accent = isSports ? '#065f46' : '#312e81';
    const subMeta = [brand.venue, brand.year].filter(Boolean).join(' • ');
    const filterLine = getActiveFilterSummaryText();
    const isTable = ui.layout === 'table';

    const w = window.open('', '_blank');
    if (!w) { notify('Please allow pop-ups to print / save PDF.', true); return; }

    const bodyContent = isTable
      ? `
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Code</th>
              <th>Program</th>
              <th>Category</th>
              <th>Status</th>
              <th>Date &amp; Time</th>
              <th>Pos / Grade</th>
              <th>Adm No</th>
              <th>Winner</th>
              <th>Class</th>
              <th>Team</th>
              <th class="num">Pts</th>
            </tr>
          </thead>
          <tbody>
            ${(() => {
              let idx = 0;
              return selectedPrograms.map(pg =>
                pg.winners.map(wRow => {
                  idx++;
                  return `
                    <tr>
                      <td>${idx}</td>
                      <td><strong>${esc(pg.item.item_code || '—')}</strong></td>
                      <td><strong>${esc(pg.item.name)}</strong></td>
                      <td>${esc(pg.cat ? pg.cat.name : '—')}</td>
                      <td>${esc(statusLabel(pg.status))}</td>
                      <td style="white-space:nowrap;">${esc(fmtDateTimeDisplay(pg.tsDate))}</td>
                      <td><strong>${esc(wRow.posText)}</strong>${wRow.gradeText !== 'No Grade' ? ' • ' + esc(wRow.gradeText) : ''}</td>
                      <td>${wRow.p ? '#' + esc(getAdmNo(wRow.p)) : '—'}</td>
                      <td><strong>${wRow.p ? esc(wRow.p.name) : esc(wRow.team ? 'TEAM: ' + wRow.team.name : '—')}</strong></td>
                      <td>${esc(wRow.cls || '—')}</td>
                      <td><strong>${esc(wRow.team ? wRow.team.name : '—')}</strong></td>
                      <td class="num"><strong>${fmtNum(wRow.points)}</strong></td>
                    </tr>
                  `;
                }).join('')
              ).join('');
            })()}
          </tbody>
        </table>
      `
      : `
        <div class="cards">
          ${selectedPrograms.map((pg, idx) => `
            <div class="card">
              <div class="card-head">
                <div>
                  <span class="pill">${idx + 1}. ${pg.item.item_code ? esc(pg.item.item_code) + ' — ' : ''}${esc(pg.cat ? pg.cat.name : '')}</span>
                  <div class="prog-name">${esc(pg.item.name)}</div>
                </div>
                <div class="meta-right">
                  <div class="st-tag">${esc(statusLabel(pg.status))}</div>
                  <div>${esc(fmtDateTimeDisplay(pg.tsDate))}</div>
                </div>
              </div>
              <table>
                <thead>
                  <tr>
                    <th style="width:18%;">Position / Grade</th>
                    <th style="width:12%;">Adm No</th>
                    <th style="width:32%;">Winner Name</th>
                    <th style="width:14%;">Class</th>
                    <th style="width:16%;">Team</th>
                    <th class="num" style="width:8%;">Pts</th>
                  </tr>
                </thead>
                <tbody>
                  ${pg.winners.length === 0
                    ? `<tr><td colspan="6" style="text-align:center;color:#64748b;">No winners recorded.</td></tr>`
                    : pg.winners.map(wRow => `
                        <tr>
                          <td><strong>${esc(wRow.posText)}</strong>${wRow.gradeText !== 'No Grade' ? ' (' + esc(wRow.gradeText) + ')' : ''}</td>
                          <td>${wRow.p ? '#' + esc(getAdmNo(wRow.p)) : '—'}</td>
                          <td><strong>${wRow.p ? esc(wRow.p.name) : esc(wRow.team ? 'TEAM: ' + wRow.team.name : '—')}</strong></td>
                          <td>${esc(wRow.cls || '—')}</td>
                          <td><strong>${esc(wRow.team ? wRow.team.name : '—')}</strong></td>
                          <td class="num"><strong>${fmtNum(wRow.points)}</strong></td>
                        </tr>
                      `).join('')
                  }
                </tbody>
              </table>
            </div>
          `).join('')}
        </div>
      `;

    w.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>${esc(brand.name)} — ${activeWing} Results Print Sheet</title>
        <style>
          @page { size: ${isTable ? 'A4 landscape' : 'A4 portrait'}; margin: 11mm; }
          body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; }
          .hdr { text-align: center; border-bottom: 2px solid ${accent}; padding-bottom: 10px; margin-bottom: 14px; }
          .hdr img { height: 54px; max-width: 140px; object-fit: contain; margin: 0 auto 5px; display: block; }
          .hdr h1 { margin: 0; font-size: 19px; color: ${accent}; text-transform: uppercase; letter-spacing: 0.04em; }
          .hdr .sub { font-size: 11px; color: #475569; margin-top: 2px; font-weight: 600; }
          .hdr .flt { font-size: 10.5px; color: #334155; margin-top: 5px; background: #f1f5f9; display: inline-block; padding: 3px 10px; border-radius: 999px; font-weight: 700; }
          .card { border: 1.5px solid #cbd5e1; border-radius: 10px; margin-bottom: 12px; page-break-inside: avoid; overflow: hidden; }
          .card-head { background: #f8fafc; padding: 8px 12px; border-bottom: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
          .pill { font-size: 10px; font-weight: 800; color: ${accent}; text-transform: uppercase; }
          .prog-name { font-size: 14.5px; font-weight: 900; margin-top: 2px; }
          .meta-right { text-align: right; font-size: 10px; color: #475569; }
          .st-tag { font-weight: 800; color: ${accent}; }
          table { width: 100%; border-collapse: collapse; font-size: 10.8px; }
          th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; }
          .card table th, .card table td { border-left: none; border-right: none; border-bottom: 1px solid #e2e8f0; }
          th { background: #f1f5f9; font-size: 9.5px; text-transform: uppercase; font-weight: 800; }
          td.num, th.num { text-align: center; }
        </style>
      </head>
      <body>
        <div class="hdr">
          ${brand.logo ? `<img src="${esc(brand.logo)}" alt="Logo" />` : ''}
          <h1>${esc(brand.name)} — ${activeWing} Official Results Sheet</h1>
          ${subMeta ? `<div class="sub">${esc(subMeta)}</div>` : ''}
          <div class="flt">${esc(filterLine)} • Programs: ${selectedPrograms.length} • Printed: ${new Date().toLocaleString('en-IN')}</div>
        </div>
        ${bodyContent}
        <script>window.onload=function(){setTimeout(function(){window.print();},320);}<\/script>
      </body>
      </html>
    `);
    w.document.close();
  }

  async function exportResultsExcel(selectedPrograms) {
    if (!selectedPrograms.length) {
      notify('Select at least one program to download Excel.', true);
      return;
    }
    try {
      const XLSX = await ensureSheetJS();

      const detailRows = [];
      let sl = 0;
      selectedPrograms.forEach(pg => {
        if (pg.winners.length === 0) {
          sl++;
          detailRows.push({
            'Sl.No': sl,
            'Code': pg.item.item_code || '',
            'Program': pg.item.name,
            'Category': pg.cat ? pg.cat.name : '',
            'Type': pg.itemType,
            'Stage/Non-Stage': pg.stageType,
            'Status': statusLabel(pg.status),
            'Date': pg.dateStr || '',
            'Time': pg.tsDate ? fmtTimeDisplay(pg.tsDate) : '',
            'Position': '',
            'Grade': '',
            'Admission No': '',
            'Winner Name': 'No winners',
            'Class': '',
            'Team': '',
            'Points': 0
          });
        } else {
          pg.winners.forEach(wRow => {
            sl++;
            detailRows.push({
              'Sl.No': sl,
              'Code': pg.item.item_code || '',
              'Program': pg.item.name,
              'Category': pg.cat ? pg.cat.name : '',
              'Type': pg.itemType,
              'Stage/Non-Stage': pg.stageType,
              'Status': statusLabel(pg.status),
              'Date': pg.dateStr || '',
              'Time': pg.tsDate ? fmtTimeDisplay(pg.tsDate) : '',
              'Position': wRow.posText,
              'Grade': wRow.gradeText,
              'Admission No': wRow.p ? getAdmNo(wRow.p) : '',
              'Winner Name': wRow.p ? wRow.p.name : (wRow.team ? `TEAM: ${wRow.team.name}` : ''),
              'Class': wRow.cls || '',
              'Team': wRow.team ? wRow.team.name : '',
              'Points': wRow.points
            });
          });
        }
      });

      const summaryRows = selectedPrograms.map((pg, idx) => {
        const obj = {
          'Sl.No': idx + 1,
          'Code': pg.item.item_code || '',
          'Program': pg.item.name,
          'Category': pg.cat ? pg.cat.name : '',
          'Status': statusLabel(pg.status),
          'Date & Time': fmtDateTimeDisplay(pg.tsDate),
          'Winners': pg.winners.length
        };
        st.teams.forEach(t => {
          obj[t.code || t.name] = pg.winners
            .filter(w => String(w.team?.id || '') === String(t.id))
            .reduce((s, w) => s + w.points, 0);
        });
        return obj;
      });

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailRows), 'Results_Details');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Program_Summary');
      XLSX.writeFile(wb, `${activeWing}_Results_Print_${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify('✅ Excel downloaded!');
    } catch (err) {
      notify('Excel error: ' + err.message, true);
    }
  }

  function buildAnnouncementText(selectedPrograms, forWhatsApp = true) {
    const brand = getFestBrandInfo();
    const b = s => (forWhatsApp ? `*${s}*` : s);
    const lines = [
      `🏆 ${b(`${brand.name.toUpperCase()} — ${activeWing.toUpperCase()} RESULTS`)}`,
      getActiveFilterSummaryText(),
      `Programs: ${selectedPrograms.length}`,
      '────────────────────'
    ];

    selectedPrograms.forEach((pg, idx) => {
      const code = pg.item.item_code ? `[${pg.item.item_code}] ` : '';
      const cat = pg.cat ? ` (${pg.cat.name})` : '';
      lines.push('');
      lines.push(`${idx + 1}. ${b(`${code}${pg.item.name}`)}${cat}`);
      if (pg.tsDate) {
        lines.push(`   🕒 ${statusLabel(pg.status)} • ${fmtDateTimeDisplay(pg.tsDate)}`);
      }
      if (pg.winners.length === 0) {
        lines.push('   • No winners recorded');
      } else {
        pg.winners.forEach(w => {
          const medal = posMedal(w.posText);
          const who = w.p ? `${w.p.name} (#${getAdmNo(w.p)})` : (w.team ? `TEAM: ${w.team.name}` : '—');
          const cls = w.cls ? ` [${w.cls}]` : '';
          const tm = w.team ? ` — ${w.team.name}` : '';
          const gr = w.gradeText !== 'No Grade' ? ` (${w.gradeText})` : '';
          lines.push(`   ${medal} ${b(w.posText)}${gr}: ${who}${cls}${tm} • +${fmtNum(w.points)} pts`);
        });
      }
    });

    return lines.join('\n');
  }

  function openShareModal(mode, selectedPrograms) {
    if (!selectedPrograms.length) {
      notify('Select at least one program to share.', true);
      return;
    }
    document.getElementById('prShareModalWrap')?.remove();

    const isWa = mode === 'whatsapp';
    const brand = getFestBrandInfo();
    const subject = `${brand.name} — ${activeWing} Results Announcement (${selectedPrograms.length} Programs)`;
    const contentText = buildAnnouncementText(selectedPrograms, isWa);

    const wrap = document.createElement('div');
    wrap.id = 'prShareModalWrap';
    wrap.className = 'pr-modal-bg';
    wrap.innerHTML = `
      <div class="pr-modal-box">
        <div class="pr-modal-head">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:900;">
              ${isWa ? '💬 Share Results on WhatsApp' : '📧 Share Results via Email'}
            </h3>
            <div style="font-size:12px;opacity:0.74;">
              ${selectedPrograms.length} selected program${selectedPrograms.length > 1 ? 's' : ''} ready to share
            </div>
          </div>
          <button type="button" id="prShClose" style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div class="pr-modal-body" style="display:flex;flex-direction:column;gap:10px;">
          ${!isWa ? `
            <input id="prShTo" class="pr-inp" type="email" placeholder="Recipient Email (optional)" style="width:100%;" />
            <input id="prShSub" class="pr-inp" type="text" value="${esc(subject)}" style="width:100%;" />
          ` : `
            <input id="prShPhone" class="pr-inp" type="tel" placeholder="Optional WhatsApp Number with country code (e.g. 919876543210) — leave blank to pick group/contact" style="width:100%;" />
          `}
          <textarea id="prShBody" class="pr-inp" rows="12" style="width:100%;font-family:ui-monospace,monospace;font-size:12px;line-height:1.45;">${esc(contentText)}</textarea>
        </div>

        <div class="pr-modal-foot">
          <button type="button" id="prShCopy" class="pr-btn">📋 Copy Text</button>
          <div style="display:flex;gap:8px;">
            <button type="button" id="prShCancel" class="pr-btn">Close</button>
            <button type="button" id="prShSend" class="pr-btn ${isWa ? 'wa' : 'email'}">
              ${isWa ? '💬 Open WhatsApp' : '✉️ Open Email App'}
            </button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);

    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('prShClose').onclick = () => wrap.remove();
    document.getElementById('prShCancel').onclick = () => wrap.remove();
    document.getElementById('prShCopy').onclick = () => {
      navigator.clipboard?.writeText(document.getElementById('prShBody').value);
      notify('✅ Results text copied to clipboard!');
    };
    document.getElementById('prShSend').onclick = () => {
      const txt = document.getElementById('prShBody').value;
      if (isWa) {
        const rawPhone = (document.getElementById('prShPhone')?.value || '').replace(/\D+/g, '');
        const base = rawPhone ? `https://wa.me/${rawPhone}` : 'https://wa.me/';
        window.open(`${base}?text=${encodeURIComponent(txt)}`, '_blank');
      } else {
        const to = document.getElementById('prShTo')?.value.trim() || '';
        const sub = document.getElementById('prShSub')?.value.trim() || subject;
        window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(sub)}&body=${encodeURIComponent(txt)}`;
      }
    };
  }

  // =========================================================
  // 8. MAIN RENDERER FOR "12. Print" PAGE
  // =========================================================
  function renderPrintHubView() {
    const sec = ensurePrintSection();
    if (!sec) return;

    const {
      counts,
      allProgramsWithResults,
      filteredPrograms,
      selectedPrograms,
      selectedWinnersCount,
      selectedCpPrograms
    } = buildPrintModel();

    const classes = getDistinctClasses();
    const todayStr = toLocalDateStr(new Date());
    const hasFilter = Boolean(ui.cat || ui.team || ui.cls || ui.program || ui.stageType || ui.date || ui.timeFrom || ui.timeTo || ui.search);

    sec.innerHTML = `
      <div class="pr-panel">
        <div class="pr-head">
          <div>
            <h2 class="pr-title">🖨️ ${wingIcon} ${activeWing} Results Print &amp; Announcement Center</h2>
            <p class="pr-sub">
              Auto-synced with <strong>8. Entered Results</strong> — Filter <strong>Checked to Publish (CP)</strong> or <strong>Published (P)</strong> results by Category, Team, Class, Program, Date &amp; Time, print/share for stage announcement, then publish live!
            </p>
          </div>
          <div class="pr-actions">
            ${selectedCpPrograms.length > 0 ? `
              <button type="button" id="prPublishCpBtn" class="pr-btn pub-now" title="After announcing CP results to students, push them live to the Public Portal">
                🚀 Publish ${selectedCpPrograms.length} CP to Public
              </button>
            ` : ''}
            <button type="button" id="prSyncBtn" class="pr-btn">🔄 Sync</button>
          </div>
        </div>

        <!-- Primary Export & Share Bar -->
        <div class="pr-action-bar">
          <div class="pr-actions">
            <button type="button" id="prPdfBtn" class="pr-btn pdf" ${selectedPrograms.length === 0 ? 'disabled' : ''}>
              📄 Print / PDF (${selectedPrograms.length})
            </button>
            <button type="button" id="prXlsBtn" class="pr-btn excel" ${selectedPrograms.length === 0 ? 'disabled' : ''}>
              📊 Excel (${selectedPrograms.length})
            </button>
            <button type="button" id="prEmailBtn" class="pr-btn email" ${selectedPrograms.length === 0 ? 'disabled' : ''}>
              📧 Email
            </button>
            <button type="button" id="prWaBtn" class="pr-btn wa" ${selectedPrograms.length === 0 ? 'disabled' : ''}>
              💬 WhatsApp
            </button>
          </div>

          <div class="pr-seg">
            <button type="button" class="pr-seg-btn ${ui.layout === 'cards' ? 'active' : ''}" data-pr-layout="cards">📢 Announcement Cards</button>
            <button type="button" class="pr-seg-btn ${ui.layout === 'table' ? 'active' : ''}" data-pr-layout="table">📋 Compact Table</button>
          </div>
        </div>

        <!-- Status Filter Pills -->
        <div class="pr-pills">
          <button type="button" class="pr-pill ${ui.status === 'cp_pub' ? 'active' : ''}" data-pr-st="cp_pub">🎯 CP + Published (${counts.cp_pub})</button>
          <button type="button" class="pr-pill ${ui.status === 'checked' ? 'active' : ''}" data-pr-st="checked">✅ Checked to Publish — CP (${counts.checked})</button>
          <button type="button" class="pr-pill ${ui.status === 'published' ? 'active' : ''}" data-pr-st="published">🚀 Published — P (${counts.published})</button>
          <button type="button" class="pr-pill ${ui.status === 'entered' ? 'active' : ''}" data-pr-st="entered">📥 Entered (${counts.entered})</button>
          <button type="button" class="pr-pill ${ui.status === 'entering' ? 'active' : ''}" data-pr-st="entering">✍️ Draft (${counts.entering})</button>
          <button type="button" class="pr-pill ${ui.status === 'all_with_results' ? 'active' : ''}" data-pr-st="all_with_results">📋 All With Results (${counts.all_with_results})</button>
        </div>

        <!-- Multi-Criteria Filters (Category, Team, Class, Program, Date, Time Range, Search) -->
        <div class="pr-filter-box">
          <div class="pr-filter-row">
            <input id="prSearchInp" class="pr-inp" type="text" value="${esc(ui.search)}"
              placeholder="🔍 Search code, program, student name, Adm No..." />
            <select id="prCatSel" class="pr-sel">
              <option value="">🏷️ All Categories</option>
              ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.cat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
            <select id="prTeamSel" class="pr-sel">
              <option value="">🚩 All Teams</option>
              ${st.teams.map(t => `<option value="${esc(t.id)}" ${ui.team === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
            </select>
            <select id="prClsSel" class="pr-sel">
              <option value="">🏫 All Classes (${classes.length})</option>
              ${classes.map(cl => `<option value="${esc(cl)}" ${ui.cls === cl ? 'selected' : ''}>${esc(cl)}</option>`).join('')}
            </select>
            <select id="prProgSel" class="pr-sel">
              <option value="">📋 All Programs (${allProgramsWithResults.length})</option>
              ${allProgramsWithResults.map(pg => `<option value="${esc(pg.item.id)}" ${ui.program === String(pg.item.id) ? 'selected' : ''}>${pg.item.item_code ? '[' + esc(pg.item.item_code) + '] ' : ''}${esc(pg.item.name)}</option>`).join('')}
            </select>
            ${!isSports ? `
              <select id="prStageSel" class="pr-sel" style="max-width:155px;">
                <option value="">🎭 Stage &amp; Non-Stage</option>
                <option value="Stage" ${ui.stageType === 'Stage' ? 'selected' : ''}>🎭 Stage Only</option>
                <option value="Non-Stage" ${ui.stageType === 'Non-Stage' ? 'selected' : ''}>✍️ Non-Stage Only</option>
              </select>
            ` : ''}
          </div>

          <div class="pr-filter-row">
            <label class="pr-dt-field">
              <span>📅 Date:</span>
              <input id="prDateInp" type="date" value="${esc(ui.date)}" />
            </label>
            <button type="button" id="prTodayBtn" class="pr-btn mini ${ui.date === todayStr ? 'primary' : ''}">Today</button>
            <label class="pr-dt-field">
              <span>⏰ From:</span>
              <input id="prTimeFromInp" type="time" value="${esc(ui.timeFrom)}" />
            </label>
            <label class="pr-dt-field">
              <span>To:</span>
              <input id="prTimeToInp" type="time" value="${esc(ui.timeTo)}" />
            </label>
            <select id="prSortSel" class="pr-sel" style="max-width:205px;">
              <option value="latest" ${ui.sort === 'latest' ? 'selected' : ''}>🕒 Sort: Latest First</option>
              <option value="oldest" ${ui.sort === 'oldest' ? 'selected' : ''}>🕒 Sort: Oldest First</option>
              <option value="code" ${ui.sort === 'code' ? 'selected' : ''}>🔢 Sort: Program Code</option>
              <option value="name" ${ui.sort === 'name' ? 'selected' : ''}>🔤 Sort: Program Name</option>
              <option value="cat" ${ui.sort === 'cat' ? 'selected' : ''}>🏷️ Sort: Category</option>
            </select>
            ${hasFilter ? `<button type="button" id="prClearFiltersBtn" class="pr-btn danger mini">✕ Clear Filters</button>` : ''}
          </div>
        </div>

        <!-- Selection Control Bar -->
        <div class="pr-subbar">
          <div>
            Showing <strong>${filteredPrograms.length}</strong> program${filteredPrograms.length !== 1 ? 's' : ''} •
            Selected for Print/Export: <strong style="color:#4f46e5;">${selectedPrograms.length} program${selectedPrograms.length !== 1 ? 's' : ''} (${selectedWinnersCount} winner${selectedWinnersCount !== 1 ? 's' : ''})</strong>
          </div>
          ${filteredPrograms.length > 0 ? `
            <div style="display:flex;gap:6px;">
              <button type="button" id="prSelAllBtn" class="pr-btn mini">☑️ Select All</button>
              <button type="button" id="prDeselAllBtn" class="pr-btn mini">⬜ Unselect All</button>
            </div>
          ` : ''}
        </div>

        <!-- Results Preview Area -->
        ${filteredPrograms.length === 0 ? `
          <div style="text-align:center;padding:42px 16px;border:1.5px dashed #cbd5e1;border-radius:16px;">
            <div style="font-size:34px;margin-bottom:6px;">🖨️</div>
            <div style="font-size:15px;font-weight:900;margin-bottom:4px;">No Results Match Current Filters</div>
            <div style="font-size:12.5px;opacity:0.75;">
              Change program status to <strong>Checked to Publish (CP)</strong> or <strong>Published (P)</strong> in <strong>8. Entered Results</strong>, or switch the status filter above.
            </div>
          </div>
        ` : (ui.layout === 'cards' ? renderCardsViewHtml(filteredPrograms) : renderTableViewHtml(filteredPrograms))}
      </div>
    `;

    bindPrintHubEvents(sec, filteredPrograms, selectedPrograms, selectedCpPrograms, todayStr);
  }

  function renderCardsViewHtml(programs) {
    return `
      <div class="pr-cards-grid">
        ${programs.map(pg => {
          const isChecked = !ui.excludedItemIds.has(String(pg.item.id));
          const cardCls = pg.status === 'published' ? 'pub-card' : (pg.status === 'checked' ? 'cp-card' : '');
          const stBadgeCls = pg.status === 'published' ? 'pr-b-green' : (pg.status === 'checked' ? 'pr-b-blue' : (pg.status === 'entered' ? 'pr-b-purple' : 'pr-b-amber'));

          return `
            <div class="pr-prog-card ${cardCls} ${isChecked ? '' : 'unchecked'}">
              <div class="pr-prog-card-head">
                <label style="display:flex;align-items:flex-start;gap:9px;cursor:pointer;flex:1;">
                  <input type="checkbox" data-pr-chk="${esc(pg.item.id)}" ${isChecked ? 'checked' : ''}
                    style="width:16px;height:16px;margin-top:3px;accent-color:#4f46e5;flex-shrink:0;" />
                  <div>
                    <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:4px;">
                      ${pg.item.item_code ? `<span class="pr-badge pr-b-blue">${esc(pg.item.item_code)}</span>` : ''}
                      ${pg.cat ? `<span class="pr-badge pr-b-slate">${esc(pg.cat.name)}</span>` : ''}
                      <span class="pr-badge pr-b-purple">${esc(pg.itemType)}</span>
                    </div>
                    <div style="font-size:15px;font-weight:900;line-height:1.25;">${esc(pg.item.name)}</div>
                  </div>
                </label>
                <div style="text-align:right;flex-shrink:0;">
                  <span class="pr-badge ${stBadgeCls}">${esc(statusLabel(pg.status))}</span>
                  <div style="font-size:10.5px;opacity:0.72;margin-top:4px;white-space:nowrap;">
                    🕒 ${esc(fmtDateTimeDisplay(pg.tsDate))}
                  </div>
                </div>
              </div>

              <div style="padding:8px 12px 10px;">
                ${pg.winners.length === 0
                  ? `<div style="font-size:12px;opacity:0.65;padding:8px 4px;">No winners recorded yet.</div>`
                  : `<table class="pr-table">
                       <thead>
                         <tr>
                           <th>Pos / Grade</th>
                           <th>Winner</th>
                           <th>Team</th>
                           <th class="num">Pts</th>
                         </tr>
                       </thead>
                       <tbody>
                         ${pg.winners.map(w => `
                           <tr>
                             <td style="white-space:nowrap;">
                               <strong>${posMedal(w.posText)} ${esc(w.posText)}</strong>
                               ${w.gradeText !== 'No Grade' ? `<span class="pr-badge pr-b-purple" style="margin-left:3px;">${esc(w.gradeText)}</span>` : ''}
                             </td>
                             <td>
                               <div style="font-weight:800;">${w.p ? esc(w.p.name) : esc(w.team ? 'TEAM: ' + w.team.name : '—')}</div>
                               <div style="font-size:10.5px;opacity:0.7;">
                                 ${w.p ? '#' + esc(getAdmNo(w.p)) : ''}${w.cls ? ' • ' + esc(w.cls) : ''}
                               </div>
                             </td>
                             <td style="font-weight:800;">${esc(w.team ? w.team.name : '—')}</td>
                             <td class="num" style="font-weight:900;color:#059669;">+${fmtNum(w.points)}</td>
                           </tr>
                         `).join('')}
                       </tbody>
                     </table>`
                }
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderTableViewHtml(programs) {
    return `
      <div class="pr-table-wrap">
        <table class="pr-table">
          <thead>
            <tr>
              <th class="num">Pick</th>
              <th>Code &amp; Program</th>
              <th>Category</th>
              <th>Status &amp; Time</th>
              <th>Pos / Grade</th>
              <th>Adm No</th>
              <th>Winner</th>
              <th>Class</th>
              <th>Team</th>
              <th class="num">Pts</th>
            </tr>
          </thead>
          <tbody>
            ${programs.map(pg => {
              const isChecked = !ui.excludedItemIds.has(String(pg.item.id));
              const stCls = pg.status === 'published' ? 'pr-b-green' : (pg.status === 'checked' ? 'pr-b-blue' : 'pr-b-amber');
              const rows = pg.winners.length > 0 ? pg.winners : [null];
              return rows.map((w, idx) => `
                <tr style="${isChecked ? '' : 'opacity:0.48;'}">
                  ${idx === 0 ? `
                    <td class="num" rowspan="${rows.length}">
                      <input type="checkbox" data-pr-chk="${esc(pg.item.id)}" ${isChecked ? 'checked' : ''} style="width:15px;height:15px;accent-color:#4f46e5;" />
                    </td>
                    <td rowspan="${rows.length}">
                      ${pg.item.item_code ? `<span class="pr-badge pr-b-blue" style="margin-right:4px;">${esc(pg.item.item_code)}</span>` : ''}
                      <strong>${esc(pg.item.name)}</strong>
                    </td>
                    <td rowspan="${rows.length}">${esc(pg.cat ? pg.cat.name : '—')}</td>
                    <td rowspan="${rows.length}" style="white-space:nowrap;">
                      <span class="pr-badge ${stCls}">${esc(statusLabel(pg.status))}</span>
                      <div style="font-size:10.5px;opacity:0.72;margin-top:3px;">${esc(fmtDateTimeDisplay(pg.tsDate))}</div>
                    </td>
                  ` : ''}
                  ${w ? `
                    <td style="white-space:nowrap;"><strong>${posMedal(w.posText)} ${esc(w.posText)}</strong>${w.gradeText !== 'No Grade' ? ' • ' + esc(w.gradeText) : ''}</td>
                    <td style="font-family:ui-monospace,monospace;font-weight:800;">${w.p ? '#' + esc(getAdmNo(w.p)) : '—'}</td>
                    <td style="font-weight:800;">${w.p ? esc(w.p.name) : esc(w.team ? 'TEAM: ' + w.team.name : '—')}</td>
                    <td>${esc(w.cls || '—')}</td>
                    <td style="font-weight:800;">${esc(w.team ? w.team.name : '—')}</td>
                    <td class="num" style="font-weight:900;color:#059669;">+${fmtNum(w.points)}</td>
                  ` : `<td colspan="6" style="text-align:center;opacity:0.6;">No winners entered</td>`}
                </tr>
              `).join('');
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function bindPrintHubEvents(sec, filteredPrograms, selectedPrograms, selectedCpPrograms, todayStr) {
    const sInp = sec.querySelector('#prSearchInp');
    if (sInp) {
      sInp.oninput = e => {
        ui.search = e.target.value;
        renderPrintHubView();
        const fresh = sec.querySelector('#prSearchInp');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }

    sec.querySelectorAll('[data-pr-st]').forEach(b => {
      b.onclick = () => { ui.status = b.dataset.prSt; renderPrintHubView(); };
    });
    sec.querySelectorAll('[data-pr-layout]').forEach(b => {
      b.onclick = () => { ui.layout = b.dataset.prLayout; renderPrintHubView(); };
    });

    sec.querySelector('#prCatSel')?.addEventListener('change', e => { ui.cat = e.target.value; renderPrintHubView(); });
    sec.querySelector('#prTeamSel')?.addEventListener('change', e => { ui.team = e.target.value; renderPrintHubView(); });
    sec.querySelector('#prClsSel')?.addEventListener('change', e => { ui.cls = e.target.value; renderPrintHubView(); });
    sec.querySelector('#prProgSel')?.addEventListener('change', e => { ui.program = e.target.value; renderPrintHubView(); });
    sec.querySelector('#prStageSel')?.addEventListener('change', e => { ui.stageType = e.target.value; renderPrintHubView(); });
    sec.querySelector('#prDateInp')?.addEventListener('change', e => { ui.date = e.target.value; renderPrintHubView(); });
    sec.querySelector('#prTimeFromInp')?.addEventListener('change', e => { ui.timeFrom = e.target.value; renderPrintHubView(); });
    sec.querySelector('#prTimeToInp')?.addEventListener('change', e => { ui.timeTo = e.target.value; renderPrintHubView(); });
    sec.querySelector('#prSortSel')?.addEventListener('change', e => { ui.sort = e.target.value; renderPrintHubView(); });

    sec.querySelector('#prTodayBtn')?.addEventListener('click', () => {
      ui.date = ui.date === todayStr ? '' : todayStr;
      renderPrintHubView();
    });
    sec.querySelector('#prClearFiltersBtn')?.addEventListener('click', () => {
      ui.cat = ''; ui.team = ''; ui.cls = ''; ui.program = ''; ui.stageType = '';
      ui.date = ''; ui.timeFrom = ''; ui.timeTo = ''; ui.search = '';
      renderPrintHubView();
    });

    sec.querySelector('#prSelAllBtn')?.addEventListener('click', () => {
      filteredPrograms.forEach(pg => ui.excludedItemIds.delete(String(pg.item.id)));
      renderPrintHubView();
    });
    sec.querySelector('#prDeselAllBtn')?.addEventListener('click', () => {
      filteredPrograms.forEach(pg => ui.excludedItemIds.add(String(pg.item.id)));
      renderPrintHubView();
    });

    sec.querySelectorAll('[data-pr-chk]').forEach(chk => {
      chk.onchange = () => {
        const id = String(chk.dataset.prChk);
        if (chk.checked) ui.excludedItemIds.delete(id);
        else ui.excludedItemIds.add(id);
        renderPrintHubView();
      };
    });

    sec.querySelector('#prSyncBtn')?.addEventListener('click', () => loadAllData(false));
    sec.querySelector('#prPublishCpBtn')?.addEventListener('click', () => publishSelectedCpPrograms(selectedCpPrograms));
    sec.querySelector('#prPdfBtn')?.addEventListener('click', () => exportResultsPDF(selectedPrograms));
    sec.querySelector('#prXlsBtn')?.addEventListener('click', () => exportResultsExcel(selectedPrograms));
    sec.querySelector('#prEmailBtn')?.addEventListener('click', () => openShareModal('email', selectedPrograms));
    sec.querySelector('#prWaBtn')?.addEventListener('click', () => openShareModal('whatsapp', selectedPrograms));
  }

  // =========================================================
  // 9. BOOTSTRAP & SEAMLESS SIDEBAR COORDINATION
  // =========================================================
  function boot() {
    injectStyles();
    ensurePrintSection();
    ensurePrintSidebarButton();
    loadAllData(true);

    setTimeout(() => { injectStyles(); ensurePrintSidebarButton(); }, 650);
    setTimeout(() => { injectStyles(); ensurePrintSidebarButton(); }, 1600);

    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (!btn || btn.id === 'prAdminNavBtn') return;
      if (btn.closest('#section-print-results') || btn.closest('#prShareModalWrap')) return;

      const txt = (btn.textContent || '').trim();
      const inSidebar = Boolean(btn.closest('aside, nav, [id*="sidebar" i], [class*="sidebar" i]'));
      const isNavLike = inSidebar ||
        /^(1\.|2\.|3\.|4\.|5\.|6\.|7\.|8\.|9\.|10\.|11\.|12\.|⚖️|📊)/i.test(txt) ||
        (btn.getAttribute('onclick') || '').includes('showSection');

      if (isNavLike && st.isActiveTab) {
        closePrintTab();
      }
    }, true);

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      clearTimeout(obsTimer);
      obsTimer = setTimeout(() => {
        if (!document.getElementById('prAdminNavBtn')) {
          ensurePrintSidebarButton();
        } else {
          // Keep "12. Print" right after "11. Participants Status & Points" once both are mounted
          const phBtn = document.getElementById('phStatusNavBtn');
          const prBtn = document.getElementById('prAdminNavBtn');
          if (phBtn && prBtn && prBtn.previousElementSibling !== phBtn) {
            phBtn.insertAdjacentElement('afterend', prBtn);
          }
        }
        if (st.isActiveTab) {
          const prBtn = document.getElementById('prAdminNavBtn');
          if (prBtn) setSidebarHighlightForPrint(prBtn);
        }
      }, 160);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) {
          setTimeout(() => {
            injectStyles();
            ensurePrintSidebarButton();
            loadAllData(true);
          }, 450);
        }
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();