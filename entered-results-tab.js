// entered-results-tab.js - Dedicated "8. Entered Results" Admin Menu Tab
// Moves Master Program Matrix out of 4. Items into "8. Entered Results"
// - Schedule Status: Read-only & Auto-updated live from "9. Stage Schedule" (Date & Time)
// - Result Status: 5-Stage Workflow (Not Entered -> Entering... (Draft) -> Entered -> Checked to Publish -> Published)
// - Fixes: Eliminates 10. Gallery scroll-jump flicker & dual-purple flash + guarantees crisp white text on all active purple sidebar tabs
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__erTabModuleLoaded) return;
  window.__erTabModuleLoaded = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const wingIcon = isSports ? '⚽' : '🎨';

  const SIDEBAR_ACTIVE_CLASSES = [
    'active', 'asb-active', 'tab-active', 'active-tab', 'is-active', 'selected',
    'bg-indigo-600', 'bg-purple-600', 'bg-violet-600', 'bg-emerald-600', 'bg-blue-600', 'text-white'
  ];

  // Blocks programmatic scroll-to-top jumps triggered by Gallery's native handler for 750ms
  let galleryScrollLockUntil = 0;

  (function installGalleryScrollGuard() {
    if (window.__erScrollGuardInstalled) return;
    window.__erScrollGuardInstalled = true;

    const origScrollTo = window.scrollTo.bind(window);
    const origScroll = window.scroll ? window.scroll.bind(window) : origScrollTo;
    const origScrollIntoView = Element.prototype.scrollIntoView;

    window.scrollTo = function () {
      if (Date.now() < galleryScrollLockUntil) return;
      return origScrollTo.apply(window, arguments);
    };
    window.scroll = function () {
      if (Date.now() < galleryScrollLockUntil) return;
      return origScroll.apply(window, arguments);
    };
    Element.prototype.scrollIntoView = function () {
      if (Date.now() < galleryScrollLockUntil) return;
      return origScrollIntoView.apply(this, arguments);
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
    partsById: {},
    itemsById: {},
    schedByItemId: {},
    regsByItemId: {},
    resultsByItemId: {},
    schema: {
      statusCol: 'result_status',
      lockCol: 'is_locked',
      pubAtCol: 'published_at'
    },
    loading: false,
    loaded: false,
    isActiveTab: false,
    isGalleryActive: false
  };

  const ui = {
    search: '',
    cat: '',
    type: '',
    stageType: '',
    resultFilter: 'all',
    scheduleFilter: 'all'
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
    if (!iso) return 'Not published';
    try {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return 'Not published';
      return d.toLocaleString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: true
      });
    } catch (_) {
      return 'Not published';
    }
  }

  function getAdmNo(p) {
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
  }

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || 'Individual'
    ).trim() || 'Individual';
  }

  function getEffectiveResultStatus(item, resList) {
    const raw = String((item && item[st.schema.statusCol]) || item?.result_status || '').trim().toLowerCase();
    if (raw === 'published') return 'published';
    if (raw === 'checked' || raw === 'cp' || raw === 'checked_to_publish') return 'checked';
    if (raw === 'entered') return 'entered';
    if (raw === 'entering' || raw === 'draft') return 'entering';
    if (resList && resList.length > 0) return 'entered';
    return 'not_entered';
  }

  function formatResultStatusLabel(code) {
    if (code === 'published') return 'Published';
    if (code === 'checked') return 'Checked to Publish';
    if (code === 'entered') return 'Entered';
    if (code === 'entering') return 'Entering... (Draft)';
    return 'Not Entered';
  }

  function isItemLocked(item) {
    if (!item) return false;
    return Boolean(item[st.schema.lockCol] ?? item.is_locked ?? item.locked);
  }

  function getPublishedAt(item) {
    if (!item) return '';
    return item[st.schema.pubAtCol] || item.published_at || item.result_published_at || '';
  }

  // =========================================================
  // AUTO SCHEDULE STATUS ENGINE (DRIVEN BY STAGE SCHEDULE DATE & TIME)
  // =========================================================
  function parseScheduleDateParts(dateStr) {
    const s = String(dateStr || '').trim();
    if (!s) return null;

    let m = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})$/);
    if (m) return { y: parseInt(m[1], 10), m: parseInt(m[2], 10), d: parseInt(m[3], 10) };

    m = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/);
    if (m) return { y: parseInt(m[3], 10), m: parseInt(m[2], 10), d: parseInt(m[1], 10) };

    const parsed = new Date(s);
    if (!isNaN(parsed.getTime())) {
      return { y: parsed.getFullYear(), m: parsed.getMonth() + 1, d: parsed.getDate() };
    }
    return null;
  }

  function parseSingleTimeToMinutes(str) {
    const s = String(str || '').trim().toLowerCase();
    const m = s.match(/(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?/i);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const min = m[2] ? parseInt(m[2], 10) : 0;
    const ap = (m[3] || '').toLowerCase();
    if (h > 23 || min > 59) return null;
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    return h * 60 + min;
  }

  function parseScheduleTimeRange(timeStr) {
    const raw = String(timeStr || '').trim();
    if (!raw) return null;

    const rangeParts = raw.split(/\s*(?:-|–|—|\bto\b)\s*/i).filter(Boolean);
    if (rangeParts.length >= 2) {
      let endMin = parseSingleTimeToMinutes(rangeParts[1]);
      let startStr = rangeParts[0];
      if (!/(am|pm)/i.test(startStr) && /(am|pm)/i.test(rangeParts[1])) {
        const suffix = rangeParts[1].match(/(am|pm)/i)[1];
        startStr = `${startStr} ${suffix}`;
      }
      let startMin = parseSingleTimeToMinutes(startStr);
      if (startMin !== null) {
        if (endMin !== null && endMin <= startMin && !/(am|pm)/i.test(rangeParts[1])) {
          endMin += 12 * 60;
        }
        return { startMin, endMin: (endMin !== null && endMin > startMin) ? endMin : null };
      }
    }

    const startMin = parseSingleTimeToMinutes(raw);
    if (startMin !== null) return { startMin, endMin: null };
    return null;
  }

  function getProgramDurationMinutes(item) {
    const raw = String((item && item.time_limit) || '').trim().toLowerCase();
    const m = raw.match(/(\d+(?:\.\d+)?)\s*(hr|hour|h|min|m)?/i);
    if (m) {
      let val = parseFloat(m[1]);
      if (m[2] && m[2].startsWith('h')) val *= 60;
      if (Number.isFinite(val) && val > 0) {
        return Math.min(240, Math.max(20, Math.round(val)));
      }
    }
    return 60;
  }

  function getAutoScheduleStatus(sched, item) {
    if (!sched) return 'not_scheduled';

    const manualStatus = String(sched.status || '').trim().toLowerCase();
    if (manualStatus === 'completed' || manualStatus === 'done') return 'Completed';
    if (manualStatus === 'ongoing' || manualStatus === 'live') return 'Ongoing';

    const dp = parseScheduleDateParts(sched.date);
    const tr = parseScheduleTimeRange(sched.time);
    const now = new Date();

    if (dp) {
      if (tr && tr.startMin !== null) {
        const startDt = new Date(dp.y, dp.m - 1, dp.d, Math.floor(tr.startMin / 60), tr.startMin % 60, 0);
        const endDt = tr.endMin !== null
          ? new Date(dp.y, dp.m - 1, dp.d, Math.floor(tr.endMin / 60), tr.endMin % 60, 0)
          : new Date(startDt.getTime() + getProgramDurationMinutes(item) * 60000);

        if (now < startDt) return 'Upcoming';
        if (now >= startDt && now <= endDt) return 'Ongoing';
        return 'Completed';
      }

      const todayKey = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
      const schedKey = dp.y * 10000 + dp.m * 100 + dp.d;
      if (schedKey > todayKey) return 'Upcoming';
      if (schedKey === todayKey) return 'Ongoing';
      return 'Completed';
    }

    return 'Upcoming';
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
  // 1. NETWORK HELPER & AUTO-STATUS SYNC (ENTERING / ENTERED)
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

  async function autoSetItemStatus(itemId, targetStatus, allowedCurrentStatuses) {
    if (typeof db === 'undefined' || !itemId) return;
    const item = st.itemsById[String(itemId)];
    if (!item || isItemLocked(item)) return;

    const current = String(item[st.schema.statusCol] || item.result_status || '').trim().toLowerCase() || 'not_entered';
    if (!allowedCurrentStatuses.includes(current)) return;

    const payload = {};
    payload[st.schema.statusCol] = targetStatus;
    try {
      const { error } = await db.from('items').update(payload).eq('id', item.id);
      if (!error) {
        item[st.schema.statusCol] = targetStatus;
        item.result_status = targetStatus;
        updateNavBadgeCount();
        if (st.isActiveTab) renderEnteredResultsView();
      }
    } catch (_) {}
  }

  function bindLiveEnteringDetector() {
    const onResultsEdit = e => {
      const secRes = document.getElementById('section-results');
      if (!secRes || !secRes.contains(e.target)) return;
      const tag = (e.target.tagName || '').toUpperCase();
      if (!['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) return;

      let selectedItemId = '';
      const selects = Array.from(secRes.querySelectorAll('select'));
      for (const sel of selects) {
        const val = String(sel.value || '').trim();
        if (val && st.itemsById[val]) {
          selectedItemId = val;
          if (e.target === sel) return;
          break;
        }
      }

      if (selectedItemId) {
        autoSetItemStatus(selectedItemId, 'entering', ['not_entered', '']);
      }
    };

    document.addEventListener('input', onResultsEdit, true);
    document.addEventListener('change', onResultsEdit, true);
  }

  window.fetch = async function (input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    let savedResultItemIds = [];
    if (method === 'POST' && /\/rest\/v1\/results(\?|$)/.test(rawUrl) && init && typeof init.body === 'string') {
      try {
        const parsed = JSON.parse(init.body);
        const list = Array.isArray(parsed) ? parsed : [parsed];
        const idSet = new Set();
        list.forEach(r => { if (r && r.item_id) idSet.add(String(r.item_id)); });
        savedResultItemIds = Array.from(idSet);
      } catch (_) {}
    }

    const res = await prevFetch(input, init);

    if (res.ok && ['POST', 'PATCH', 'DELETE'].includes(method) &&
        /\/rest\/v1\/(items|results|stage_schedules|registrations|teams|categories|point_adjustments)/.test(rawUrl)) {
      if (savedResultItemIds.length > 0) {
        setTimeout(async () => {
          for (const id of savedResultItemIds) {
            await autoSetItemStatus(id, 'entered', ['not_entered', 'entering', 'draft', '']);
          }
          loadAllData(true);
        }, 550);
      }

      if (method === 'DELETE' && /\/rest\/v1\/results/.test(rawUrl)) {
        setTimeout(async () => {
          await loadAllData(true);
          for (const it of st.items) {
            const cur = String(it[st.schema.statusCol] || it.result_status || '').trim().toLowerCase();
            const cnt = (st.resultsByItemId[String(it.id)] || []).length;
            if (cnt === 0 && (cur === 'entered' || cur === 'entering')) {
              await autoSetItemStatus(it.id, 'not_entered', ['entered', 'entering']);
            }
          }
        }, 550);
      }

      clearTimeout(window.__erSyncTimer);
      window.__erSyncTimer = setTimeout(() => loadAllData(true), 420);
    }

    return res;
  };

  // =========================================================
  // 2. STYLES (KEPT AT END OF <head> TO WIN OVER theme-contrast-fix.js)
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('erTabStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'erTabStyles';
      style.textContent = `
        [data-er-relocated-matrix="1"] {
          display: none !important;
        }
        [data-er-hidden-section="1"] {
          display: none !important;
        }

        /* Prevent height collapse & browser scroll clamping when switching between tall tabs and Gallery */
        [data-er-main-shell="1"] {
          min-height: 82vh !important;
        }

        /* Single, Crisp Pseudo-Icon Override (Prevents Double Icons like 🏆📊 and 📅🖼️) */
        html body button[data-er-pseudo-ico]::before {
          content: attr(data-er-pseudo-ico) !important;
        }

        /* Exact Alignment & Zero Clipping on 8. Entered Results Sidebar Button */
        html body #erAdminNavBtn {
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
        #erAdminNavBtn .er-sb-lbl {
          flex: 1 1 auto;
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          text-align: left;
        }
        #erAdminNavBtn #erNavEnteredCount {
          margin-left: 6px;
          font-size: 10px;
          font-weight: 800;
          padding: 2px 6px;
          border-radius: 999px;
          background: rgba(99, 102, 241, 0.14);
          flex-shrink: 0;
          line-height: 1.2;
        }

        /* Crisp Pure White Text on EVERY Active Purple / Emerald Sidebar Button (1–11) */
        html body button[data-er-white-text="1"],
        html body button[data-er-white-text="1"][type="button"],
        html body button[data-er-white-text="1"] *,
        html body aside button.active,
        html body aside button.asb-active,
        html body aside button.er-sb-active,
        html body nav button.active,
        html body nav button.asb-active,
        html body nav button.er-sb-active,
        html body [id*="sidebar" i] button.active,
        html body [id*="sidebar" i] button.asb-active,
        html body [id*="sidebar" i] button.er-sb-active,
        html body [class*="sidebar" i] button.active,
        html body [class*="sidebar" i] button.asb-active,
        html body [class*="sidebar" i] button.er-sb-active,
        html body #erAdminNavBtn.er-sb-active,
        html body button.er-gallery-nav-btn.er-sb-active {
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body aside button.er-sb-active,
        html body nav button.er-sb-active,
        html body [id*="sidebar" i] button.er-sb-active,
        html body [class*="sidebar" i] button.er-sb-active,
        html body #erAdminNavBtn.er-sb-active,
        html body button.er-gallery-nav-btn.er-sb-active {
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5 0%, #6366f1 55%, #7c3aed 100%) !important;
          border-color: transparent !important;
          outline: none !important;
          box-shadow: 0 8px 20px -6px rgba(79, 70, 229, 0.52) !important;
          transform: none !important;
        }
        html body[data-fest-wing="Sports"] aside button.er-sb-active,
        html body[data-fest-wing="Sports"] [id*="sidebar" i] button.er-sb-active,
        html body[data-fest-wing="Sports"] #erAdminNavBtn.er-sb-active,
        html body[data-fest-wing="Sports"] button.er-gallery-nav-btn.er-sb-active {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669 0%, #0d9488 60%, #0284c7 100%) !important;
          box-shadow: 0 8px 20px -6px rgba(5, 150, 105, 0.50) !important;
        }
        html body aside button.active *,
        html body aside button.asb-active *,
        html body aside button.er-sb-active *,
        html body [id*="sidebar" i] button.active *,
        html body [id*="sidebar" i] button.asb-active *,
        html body [id*="sidebar" i] button.er-sb-active *,
        html body [class*="sidebar" i] button.active *,
        html body [class*="sidebar" i] button.asb-active *,
        html body [class*="sidebar" i] button.er-sb-active *,
        html body #erAdminNavBtn.er-sb-active *,
        html body button.er-gallery-nav-btn.er-sb-active * {
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body #erAdminNavBtn.er-sb-active #erNavEnteredCount {
          background: rgba(255, 255, 255, 0.24) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }

        /* Cleanly De-Highlight Inactive Sidebar Buttons (Zero Dual-Purple Tabs!) */
        html body aside button[data-er-inactive="1"],
        html body [id*="sidebar" i] button[data-er-inactive="1"],
        html body [class*="sidebar" i] button[data-er-inactive="1"],
        html body button[data-er-inactive="1"] {
          background-color: transparent !important;
          background-image: none !important;
          color: #334155 !important;
          -webkit-text-fill-color: #334155 !important;
          box-shadow: none !important;
          border-color: transparent !important;
          outline: none !important;
          transform: none !important;
        }
        html body button[data-er-inactive="1"] * {
          color: inherit !important;
          -webkit-text-fill-color: inherit !important;
        }
        html body.fest-dark aside button[data-er-inactive="1"],
        html body.fest-dark [id*="sidebar" i] button[data-er-inactive="1"],
        html body.fest-dark button[data-er-inactive="1"] {
          color: #cbd5e1 !important;
          -webkit-text-fill-color: #cbd5e1 !important;
        }
        html body button[data-er-inactive="1"]:hover {
          background-color: rgba(79, 70, 229, 0.08) !important;
        }
        html body.fest-dark button[data-er-inactive="1"]:hover {
          background-color: rgba(255, 255, 255, 0.06) !important;
        }

        /* Pure-CSS 10. Gallery Form Grid (Applies INSTANTLY with zero 5-col -> 4-col flash) */
        #section-gallery,
        [id*="gallery" i][id*="section" i],
        [data-er-gal-root="1"] {
          min-height: 540px !important;
        }
        #section-gallery form,
        [id*="gallery" i] form,
        form[data-er-gal-form="1"] {
          display: grid !important;
          grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
          gap: 12px !important;
          align-items: end !important;
        }
        #section-gallery form > :nth-child(5),
        [id*="gallery" i] form > :nth-child(5),
        form[data-er-gal-form="1"] > :nth-child(5) {
          grid-column: span 1 !important;
        }
        #section-gallery form > :nth-child(6),
        [id*="gallery" i] form > :nth-child(6),
        form[data-er-gal-form="1"] > :nth-child(6) {
          grid-column: span 2 !important;
        }
        #section-gallery form > :nth-child(7),
        [id*="gallery" i] form > :nth-child(7),
        form[data-er-gal-form="1"] > :nth-child(7) {
          grid-column: span 1 !important;
          width: 100% !important;
          justify-self: stretch !important;
        }
        #section-gallery form button[type="submit"],
        [id*="gallery" i] form button[type="submit"],
        form[data-er-gal-form="1"] button[type="submit"] {
          width: 100% !important;
          min-height: 40px !important;
          justify-content: center !important;
        }
        #section-gallery form input,
        #section-gallery form select,
        [id*="gallery" i] form input,
        [id*="gallery" i] form select,
        form[data-er-gal-form="1"] input,
        form[data-er-gal-form="1"] select {
          width: 100% !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
        }
        @media (max-width: 880px) {
          #section-gallery form,
          [id*="gallery" i] form,
          form[data-er-gal-form="1"] {
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          }
          #section-gallery form > :nth-child(6),
          #section-gallery form > :nth-child(7),
          [id*="gallery" i] form > :nth-child(6),
          [id*="gallery" i] form > :nth-child(7),
          form[data-er-gal-form="1"] > :nth-child(6),
          form[data-er-gal-form="1"] > :nth-child(7) {
            grid-column: span 2 !important;
          }
        }
        @media (max-width: 560px) {
          #section-gallery form,
          [id*="gallery" i] form,
          form[data-er-gal-form="1"] {
            grid-template-columns: 1fr !important;
          }
          #section-gallery form > :nth-child(n),
          [id*="gallery" i] form > :nth-child(n),
          form[data-er-gal-form="1"] > :nth-child(n) {
            grid-column: span 1 !important;
          }
        }

        #section-entered-results {
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
        }
        .er-panel {
          background: rgba(255, 255, 255, 0.98);
          border: 1px solid #e2e8f0;
          border-radius: 22px;
          padding: 22px;
          box-shadow: 0 14px 36px -16px rgba(15, 23, 42, 0.10);
        }
        body.fest-dark .er-panel {
          background: rgba(15, 23, 42, 0.94);
          border-color: #334155;
          color: #f8fafc;
        }
        .er-head {
          display: flex;
          flex-wrap: wrap;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 16px;
        }
        .er-title {
          margin: 0;
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 20px;
          font-weight: 900;
          line-height: 1.25;
        }
        .er-sub {
          margin: 4px 0 0;
          font-size: 12.5px;
          opacity: 0.74;
          font-weight: 500;
        }

        .er-team-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
          gap: 11px;
          margin-bottom: 15px;
        }
        .er-team-card {
          padding: 13px 15px;
          border-radius: 16px;
          border: 1.5px solid #e2e8f0;
          background: #ffffff;
          box-shadow: 0 4px 14px -8px rgba(15, 23, 42, 0.08);
        }
        body.fest-dark .er-team-card {
          background: #1e293b;
          border-color: #334155;
        }
        .er-team-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 8px;
        }
        .er-team-name {
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 14px;
          font-weight: 900;
          text-transform: uppercase;
        }
        .er-team-stats {
          display: flex;
          flex-wrap: wrap;
          gap: 9px;
          font-size: 11.5px;
          font-weight: 800;
        }

        .er-pills-wrap {
          display: flex;
          flex-direction: column;
          gap: 8px;
          margin-bottom: 14px;
          padding: 12px 14px;
          border-radius: 16px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
        }
        body.fest-dark .er-pills-wrap {
          background: rgba(30, 41, 59, 0.55);
          border-color: #334155;
        }
        .er-pills-row {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          align-items: center;
        }
        .er-pills-lbl {
          font-size: 10.5px;
          font-weight: 900;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          opacity: 0.65;
          margin-right: 4px;
          min-width: 68px;
        }
        html body button.er-pill[type="button"] {
          border: 1.5px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #1e293b !important;
          -webkit-text-fill-color: #1e293b !important;
          padding: 5px 11px;
          border-radius: 999px;
          font-size: 11.5px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          white-space: nowrap;
          transition: all 0.14s ease;
        }
        body.fest-dark button.er-pill[type="button"] {
          background-color: #0f172a !important;
          border-color: #475569 !important;
          color: #e2e8f0 !important;
          -webkit-text-fill-color: #e2e8f0 !important;
        }
        html body button.er-pill.active[type="button"] {
          border-color: transparent !important;
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          box-shadow: 0 4px 12px -4px rgba(79, 70, 229, 0.45);
        }
        html body[data-fest-wing="Sports"] button.er-pill.active[type="button"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        }

        .er-filters {
          display: flex !important;
          flex-wrap: wrap !important;
          gap: 8px !important;
          margin-bottom: 14px !important;
          align-items: center !important;
        }
        .er-filters .er-inp {
          flex: 2 1 210px !important;
          width: auto !important;
          min-width: 175px !important;
        }
        .er-filters .er-sel {
          flex: 1 1 130px !important;
          width: auto !important;
          min-width: 120px !important;
        }
        .er-inp, .er-sel {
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
        body.fest-dark .er-inp, body.fest-dark .er-sel {
          background: #0f172a !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
        }

        .er-actions { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; }
        html body button.er-btn[type="button"],
        html body button.er-btn[type="submit"] {
          border: 1px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          padding: 7px 12px;
          border-radius: 10px;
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
        body.fest-dark button.er-btn[type="button"],
        body.fest-dark button.er-btn[type="submit"] {
          background-color: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }
        html body button.er-btn.primary[type="button"],
        html body button.er-btn.primary[type="submit"] {
          border: none !important;
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body[data-fest-wing="Sports"] button.er-btn.primary[type="button"],
        html body[data-fest-wing="Sports"] button.er-btn.primary[type="submit"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        }
        html body button.er-btn.pdf[type="button"] {
          border: none !important;
          background-color: #e11d48 !important;
          background-image: linear-gradient(135deg, #e11d48, #be123c) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.er-btn.excel[type="button"] {
          border: none !important;
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #047857) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.er-btn.mini[type="button"] {
          padding: 4px 10px;
          font-size: 11px;
          border-radius: 8px;
        }
        html body button.er-btn.locked-on[type="button"] {
          background-color: #fee2e2 !important;
          border-color: #ef4444 !important;
          color: #991b1b !important;
          -webkit-text-fill-color: #991b1b !important;
        }
        html body button.er-btn:disabled { opacity: 0.48; cursor: not-allowed; }

        .er-table-wrap {
          width: 100%;
          overflow-x: auto;
          border: 1.5px solid #e2e8f0;
          border-radius: 16px;
        }
        body.fest-dark .er-table-wrap { border-color: #334155; }
        .er-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 12.5px;
        }
        .er-table th {
          background: #f1f5f9 !important;
          padding: 11px 11px !important;
          text-align: left;
          font-size: 11px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          border-bottom: 1.5px solid #e2e8f0 !important;
          white-space: nowrap;
        }
        .er-table th.num, .er-table td.num { text-align: center; }
        .er-table td {
          padding: 10px 11px !important;
          border-bottom: 1px solid #f1f5f9 !important;
          vertical-align: middle;
        }
        .er-table tbody tr:nth-child(even) { background: rgba(248, 250, 252, 0.7); }
        .er-table tbody tr:hover { background: rgba(238, 242, 255, 0.55); }
        body.fest-dark .er-table th { background: #1e293b !important; border-color: #334155 !important; }
        body.fest-dark .er-table td { border-color: rgba(51, 65, 85, 0.5) !important; }
        body.fest-dark .er-table tbody tr:nth-child(even) { background: rgba(30, 41, 59, 0.35); }
        body.fest-dark .er-table tbody tr:hover { background: rgba(79, 70, 229, 0.14); }

        .er-sched-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 4px 10px;
          border-radius: 999px;
          font-size: 11.5px;
          font-weight: 800;
          white-space: nowrap;
          border: 1.5px solid #cbd5e1;
          background: #f8fafc;
          color: #475569;
        }
        .er-sched-pill.sc-upcoming {
          border-color: #93c5fd;
          background: #eff6ff;
          color: #1d4ed8;
        }
        .er-sched-pill.sc-ongoing {
          border-color: #fca5a5;
          background: #fef2f2;
          color: #b91c1c;
        }
        .er-sched-pill.sc-completed {
          border-color: #86efac;
          background: #f0fdf4;
          color: #166534;
        }
        body.fest-dark .er-sched-pill { background: #1e293b; border-color: #475569; color: #cbd5e1; }
        body.fest-dark .er-sched-pill.sc-upcoming { background: rgba(59, 130, 246, 0.22); border-color: #60a5fa; color: #93c5fd; }
        body.fest-dark .er-sched-pill.sc-ongoing { background: rgba(239, 68, 68, 0.25); border-color: #f87171; color: #fca5a5; }
        body.fest-dark .er-sched-pill.sc-completed { background: rgba(22, 163, 74, 0.22); border-color: #4ade80; color: #86efac; }

        .er-inline-sel {
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 9px !important;
          padding: 5px 8px !important;
          font-size: 11.5px !important;
          font-weight: 800 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          cursor: pointer;
          width: auto !important;
          max-width: 185px;
        }
        body.fest-dark .er-inline-sel {
          background: #0f172a !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
        }
        .er-inline-sel.st-published {
          border-color: #22c55e !important;
          background: #f0fdf4 !important;
          color: #166534 !important;
        }
        .er-inline-sel.st-checked {
          border-color: #3b82f6 !important;
          background: #eff6ff !important;
          color: #1d4ed8 !important;
        }
        .er-inline-sel.st-entered {
          border-color: #8b5cf6 !important;
          background: #f5f3ff !important;
          color: #5b21b6 !important;
        }
        .er-inline-sel.st-entering {
          border-color: #f59e0b !important;
          background: #fffbeb !important;
          color: #92400e !important;
        }
        body.fest-dark .er-inline-sel.st-published { background: rgba(22, 163, 74, 0.22) !important; color: #86efac !important; }
        body.fest-dark .er-inline-sel.st-checked { background: rgba(59, 130, 246, 0.22) !important; color: #93c5fd !important; }
        body.fest-dark .er-inline-sel.st-entered { background: rgba(139, 92, 246, 0.24) !important; color: #c4b5fd !important; }
        body.fest-dark .er-inline-sel.st-entering { background: rgba(245, 158, 11, 0.22) !important; color: #fcd34d !important; }

        .er-code-box {
          display: inline-block;
          padding: 4px 8px;
          border-radius: 8px;
          border: 1.5px dashed #cbd5e1;
          font-family: ui-monospace, monospace;
          font-size: 11.5px;
          font-weight: 800;
          background: #f8fafc;
          color: #334155;
        }
        body.fest-dark .er-code-box { background: #1e293b; border-color: #475569; color: #e2e8f0; }

        .er-badge {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 10.5px;
          font-weight: 800;
          white-space: nowrap;
        }
        .er-b-green { background: #dcfce7; color: #166534; }
        .er-b-blue { background: #dbeafe; color: #1d4ed8; }
        .er-b-amber { background: #fef3c7; color: #92400e; }
        .er-b-red { background: #fee2e2; color: #b91c1c; }
        .er-b-purple { background: #f3e8ff; color: #6b21a8; }
        .er-b-slate { background: #f1f5f9; color: #475569; }
        body.fest-dark .er-b-slate { background: #1e293b; color: #cbd5e1; }

        html body button.er-prog-link[type="button"] {
          border: none !important;
          background: transparent !important;
          padding: 0 !important;
          font-size: 13.5px;
          font-weight: 900;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          text-align: left;
          cursor: pointer;
          text-decoration: underline;
          text-decoration-color: rgba(79, 70, 229, 0.30);
          text-underline-offset: 2px;
        }
        html body button.er-prog-link[type="button"]:hover {
          color: #4f46e5 !important;
          -webkit-text-fill-color: #4f46e5 !important;
          text-decoration-color: #4f46e5;
        }
        body.fest-dark button.er-prog-link[type="button"] {
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }

        .er-modal-bg {
          position: fixed;
          inset: 0;
          z-index: 10160;
          background: rgba(2, 6, 23, 0.78);
          backdrop-filter: blur(6px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
        }
        .er-modal-box {
          background: #ffffff;
          color: #0f172a;
          width: 100%;
          max-width: 720px;
          max-height: 90vh;
          overflow-y: auto;
          border-radius: 22px;
          padding: 22px;
          box-shadow: 0 28px 68px rgba(0, 0, 0, 0.5);
        }
        body.fest-dark .er-modal-box { background: #0f172a; color: #f8fafc; border: 1px solid #334155; }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 3. REMOVE MASTER PROGRAM MATRIX FROM 4. ITEMS & POLISH GALLERY
  // =========================================================
  function hideLegacyMatrixInItemsTab() {
    const secItems = document.getElementById('section-items');
    if (!secItems) return;

    const headings = Array.from(secItems.querySelectorAll('h1, h2, h3, h4, div')).filter(el => {
      const t = (el.textContent || '').trim();
      return t.length < 160 && /Master\s+Program\s+Matrix/i.test(t);
    });

    headings.forEach(h => {
      let target = h;
      let cur = h.parentElement;
      while (cur && cur !== secItems) {
        if (cur.id === 'biPanelBox' || cur.querySelector('#biOpenModalBtn') || cur.querySelector('form')) {
          break;
        }
        target = cur;
        cur = cur.parentElement;
      }
      if (target && target !== secItems && target.id !== 'biPanelBox' && !target.querySelector('form')) {
        target.setAttribute('data-er-relocated-matrix', '1');
      }
    });
  }

  function polishGalleryPanel() {
    const refSec = document.getElementById('section-results') || document.getElementById('section-items');
    if (refSec && refSec.parentElement) {
      refSec.parentElement.setAttribute('data-er-main-shell', '1');
    }

    const galTitle = Array.from(document.querySelectorAll('h1, h2, h3, div')).find(el => {
      if (el.children.length > 1) return false;
      return /Public\s+Photo\s+Gallery\s+Manager/i.test((el.textContent || '').trim());
    });
    if (!galTitle) return;

    const root = galTitle.closest('#section-gallery, section, [id*="gallery" i]') || galTitle.parentElement?.parentElement;
    if (root) root.setAttribute('data-er-gal-root', '1');

    const form = root && root.querySelector('form');
    if (form && form.children.length >= 6) {
      form.setAttribute('data-er-gal-form', '1');
    }
  }

  // =========================================================
  // 4. SIDEBAR MENU NUMBERING, SINGLE ICONS & CRISP WHITE ACTIVE TEXT
  // =========================================================
  function ensureEnteredResultsSection() {
    let sec = document.getElementById('section-entered-results');
    if (sec) return sec;

    const refSec = document.getElementById('section-results') || document.getElementById('section-items');
    if (!refSec || !refSec.parentElement) return null;

    refSec.parentElement.setAttribute('data-er-main-shell', '1');

    sec = document.createElement('section');
    sec.id = 'section-entered-results';
    sec.className = 'hidden';
    sec.style.display = 'none';
    refSec.parentElement.appendChild(sec);
    return sec;
  }

  function findSidebarNavContainer() {
    const btns = Array.from(document.querySelectorAll('aside button, nav button, [id*="sidebar" i] button, [class*="sidebar" i] button'));
    const resultsBtn = btns.find(b => /7\.\s*Results|^Results$/i.test((b.textContent || '').trim()));
    if (resultsBtn) return { container: resultsBtn.parentElement, anchorBtn: resultsBtn };

    const itemsBtn = btns.find(b => /4\.\s*Items|^Items$/i.test((b.textContent || '').trim()));
    if (itemsBtn) return { container: itemsBtn.parentElement, anchorBtn: itemsBtn };

    const allBtns = Array.from(document.querySelectorAll('button')).filter(b =>
      b.offsetParent !== null && /7\.\s*Results/i.test((b.textContent || '').trim())
    );
    if (allBtns[0]) return { container: allBtns[0].parentElement, anchorBtn: allBtns[0] };

    return null;
  }

  // Detect ANY sidebar button that currently has a purple/indigo/emerald active background and enforce crisp white text
  function syncActiveSidebarWhiteText() {
    const navInfo = findSidebarNavContainer();
    if (!navInfo || !navInfo.container) return;

    Array.from(navInfo.container.querySelectorAll('button')).forEach(btn => {
      if (btn.getAttribute('data-er-inactive') === '1' || btn.getAttribute('data-ph-inactive') === '1') {
        btn.removeAttribute('data-er-white-text');
        return;
      }
      const cs = getComputedStyle(btn);
      const hasGrad = Boolean(cs.backgroundImage && cs.backgroundImage !== 'none' && /gradient/i.test(cs.backgroundImage));
      const bg = cs.backgroundColor || '';
      const rgb = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/);
      let isDarkFilled = false;
      if (rgb) {
        const r = Number(rgb[1]), g = Number(rgb[2]), b = Number(rgb[3]);
        const a = rgb[4] === undefined ? 1 : Number(rgb[4]);
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        isDarkFilled = a > 0.65 && lum < 165;
      }
      const isMarkedActive =
        btn.classList.contains('er-sb-active') ||
        btn.classList.contains('ph-sb-active') ||
        btn.classList.contains('active') ||
        btn.classList.contains('asb-active') ||
        hasGrad ||
        isDarkFilled;

      if (isMarkedActive) btn.setAttribute('data-er-white-text', '1');
      else btn.removeAttribute('data-er-white-text');
    });
  }

  function replaceButtonNumberLabel(btn, pattern, replacement) {
    if (!btn) return;
    const walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      const txt = node.nodeValue || '';
      if (pattern.test(txt)) {
        const next = txt.replace(pattern, replacement);
        if (next !== txt) node.nodeValue = next;
        return;
      }
    }
  }

  function setSingleSidebarIcon(btn, emoji, cleanLabel, opts = {}) {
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
      if (attr.name.startsWith('data-') && !attr.name.startsWith('data-er-')) {
        const val = String(attr.value || '').trim();
        if (val && val.length <= 6 && !/[a-zA-Z0-9]/.test(val)) {
          btn.setAttribute(attr.name, emoji);
        }
      }
    });

    if (hasPseudoIcon) {
      btn.setAttribute('data-er-pseudo-ico', emoji);
      if (opts.rebuildInner) {
        btn.innerHTML =
          `<span class="er-sb-lbl">${esc(cleanLabel)}</span>` +
          (opts.badgeHtml || '');
      } else {
        Array.from(btn.children).forEach(ch => {
          if (ch.id === 'erNavEnteredCount') return;
          const t = (ch.textContent || '').trim();
          if (ch.children.length === 0 && t && !/[a-zA-Z0-9]/.test(t) && t.length <= 6) {
            ch.remove();
          } else if (/Gallery/i.test(t) && ch.children.length === 0) {
            ch.textContent = cleanLabel;
          }
        });
        const walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT, null);
        let n;
        while ((n = walker.nextNode())) {
          if (/Gallery/i.test(n.nodeValue || '')) {
            n.nodeValue = cleanLabel;
          }
        }
      }
      return;
    }

    const iconChild = Array.from(btn.children).find(ch =>
      ch.querySelector('svg') ||
      /ico|icon/i.test(ch.className || '') ||
      (ch.children.length === 0 && ch.textContent.trim().length > 0 && ch.textContent.trim().length <= 6 && !/[a-zA-Z0-9]/.test(ch.textContent.trim()))
    );

    if (iconChild) {
      if (opts.rebuildInner) {
        const preservedIcon = iconChild.cloneNode(true);
        preservedIcon.textContent = emoji;
        btn.innerHTML = '';
        btn.appendChild(preservedIcon);

        const lbl = document.createElement('span');
        lbl.className = 'er-sb-lbl';
        lbl.textContent = cleanLabel;
        btn.appendChild(lbl);

        if (opts.badgeHtml) {
          const tmp = document.createElement('div');
          tmp.innerHTML = opts.badgeHtml;
          if (tmp.firstElementChild) btn.appendChild(tmp.firstElementChild);
        }
      } else {
        iconChild.textContent = emoji;
        Array.from(btn.children).forEach(ch => {
          if (ch === iconChild) return;
          if (/Gallery/i.test(ch.textContent || '') && ch.children.length === 0) {
            ch.textContent = cleanLabel;
          }
        });
        Array.from(btn.childNodes).forEach(n => {
          if (n.nodeType === 3 && /Gallery/i.test(n.nodeValue || '')) {
            n.nodeValue = cleanLabel;
          }
        });
      }
    } else if (opts.rebuildInner) {
      btn.innerHTML =
        `<span style="margin-right:8px;flex-shrink:0;">${emoji}</span>` +
        `<span class="er-sb-lbl">${esc(cleanLabel)}</span>` +
        (opts.badgeHtml || '');
    } else {
      replaceButtonNumberLabel(btn, /(?:🖼️\s*)?(?:9\.|10\.)?\s*Gallery/i, `${emoji} ${cleanLabel}`);
    }
  }

  function renumberSidebarMenus() {
    const navInfo = findSidebarNavContainer();
    if (!navInfo || !navInfo.container) return;

    const buttons = Array.from(navInfo.container.querySelectorAll('button'));
    buttons.forEach(btn => {
      if (btn.id === 'erAdminNavBtn') return;
      const txt = (btn.textContent || '').trim();
      if (/8\.\s*Stage\s*Schedule/i.test(txt)) {
        replaceButtonNumberLabel(btn, /8\.(\s*Stage\s*Schedule)/i, '9.$1');
      } else if (/(?:9\.|10\.)?\s*Gallery/i.test(txt)) {
        btn.dataset.erIsGalleryBtn = '1';
        btn.classList.add('er-gallery-nav-btn');
        if (btn.dataset.erGalFixed !== '1' || /9\.\s*Gallery|📅|🖼️.*🖼️/i.test(txt)) {
          setSingleSidebarIcon(btn, '🖼️', '10. Gallery', { rebuildInner: false });
          btn.dataset.erGalFixed = '1';
        }
      }
    });
  }

  function setSidebarCustomHighlight(activeBtn) {
    const navInfo = findSidebarNavContainer();
    if (!navInfo || !navInfo.container) return;

    const buttons = Array.from(navInfo.container.querySelectorAll('button'));
    buttons.forEach(b => {
      if (b === activeBtn) {
        b.removeAttribute('data-er-inactive');
        b.removeAttribute('data-ph-inactive');
        b.style.removeProperty('background');
        b.style.removeProperty('background-color');
        b.style.removeProperty('background-image');
        b.style.removeProperty('box-shadow');
        b.style.removeProperty('border-color');
        b.style.removeProperty('transform');
        b.classList.add('er-sb-active');
        b.setAttribute('data-er-white-text', '1');
      } else {
        b.classList.remove('er-sb-active', 'ph-sb-active', ...SIDEBAR_ACTIVE_CLASSES);
        b.removeAttribute('data-er-white-text');
        b.removeAttribute('data-ph-inactive');
        b.setAttribute('data-er-inactive', '1');
        b.style.setProperty('background', 'transparent', 'important');
        b.style.setProperty('background-image', 'none', 'important');
        b.style.setProperty('box-shadow', 'none', 'important');
        b.style.setProperty('border-color', 'transparent', 'important');
        b.style.setProperty('transform', 'none', 'important');
      }
    });
  }

  function clearSidebarCustomHighlight() {
    const navInfo = findSidebarNavContainer();
    if (!navInfo || !navInfo.container) return;

    Array.from(navInfo.container.querySelectorAll('button')).forEach(b => {
      b.classList.remove('er-sb-active');
      b.removeAttribute('data-er-inactive');
      b.style.removeProperty('background');
      b.style.removeProperty('background-color');
      b.style.removeProperty('background-image');
      b.style.removeProperty('box-shadow');
      b.style.removeProperty('border-color');
      b.style.removeProperty('transform');
    });
  }

  function updateNavBadgeCount() {
    const badge = document.getElementById('erNavEnteredCount');
    if (!badge || !st.loaded) return;
    const enteredCnt = st.items.filter(it => (st.resultsByItemId[String(it.id)] || []).length > 0).length;
    badge.textContent = `${enteredCnt}/${st.items.length}`;
  }

  function ensureEnteredResultsSidebarButton() {
    const existing = document.getElementById('erAdminNavBtn');
    if (existing) {
      renumberSidebarMenus();
      updateNavBadgeCount();
      return existing;
    }

    const navInfo = findSidebarNavContainer();
    if (!navInfo || !navInfo.container || !navInfo.anchorBtn) return null;

    const template = navInfo.anchorBtn;
    const btn = template.cloneNode(true);
    btn.id = 'erAdminNavBtn';
    btn.type = 'button';
    btn.removeAttribute('onclick');
    btn.removeAttribute('data-section');
    btn.removeAttribute('data-target');
    btn.removeAttribute('data-tab');
    btn.classList.remove(...SIDEBAR_ACTIVE_CLASSES);
    btn.title = '8. Entered Results — Schedule, Status, Time & Team Points';

    template.insertAdjacentElement('afterend', btn);

    const initialBadge = st.loaded
      ? `${st.items.filter(it => (st.resultsByItemId[String(it.id)] || []).length > 0).length}/${st.items.length}`
      : '0';

    setSingleSidebarIcon(btn, '📊', '8. Entered Results', {
      rebuildInner: true,
      badgeHtml: `<span id="erNavEnteredCount">${initialBadge}</span>`
    });

    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      openEnteredResultsTab();
    });

    renumberSidebarMenus();
    updateNavBadgeCount();
    return btn;
  }

  function openEnteredResultsTab() {
    const sec = ensureEnteredResultsSection();
    if (!sec) return;
    st.isActiveTab = true;
    st.isGalleryActive = false;

    const parent = sec.parentElement;
    if (parent) {
      Array.from(parent.children).forEach(ch => {
        if (ch === sec) return;
        if (ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE' || ch.tagName === 'HEADER' || ch.tagName === 'ASIDE') return;
        if (ch.id === 'festWingSwitcherBar' || ch.id === 'msAdminPowerBar') return;
        ch.setAttribute('data-er-hidden-section', '1');
      });
    }

    const galSec = document.getElementById('section-gallery') || document.querySelector('[data-er-gal-root="1"]');
    if (galSec && galSec !== sec) galSec.setAttribute('data-er-hidden-section', '1');

    sec.classList.remove('hidden');
    sec.style.display = 'block';

    const btn = document.getElementById('erAdminNavBtn');
    if (btn) {
      setSidebarCustomHighlight(btn);
      setTimeout(() => { if (st.isActiveTab) setSidebarCustomHighlight(btn); }, 80);
    }

    renderEnteredResultsView();
    loadAllData(true);
  }

  function closeEnteredResultsTab() {
    if (!st.isActiveTab) return;
    st.isActiveTab = false;

    document.querySelectorAll('[data-er-hidden-section="1"]').forEach(el => {
      el.removeAttribute('data-er-hidden-section');
    });

    const sec = document.getElementById('section-entered-results');
    if (sec) {
      sec.style.display = 'none';
      sec.classList.add('hidden');
    }
  }

  // =========================================================
  // 5. DATA LOADER & SCHEMA AUTO-DETECTION
  // =========================================================
  function detectItemColumns() {
    if (!st.items.length) return;
    const keys = new Set(Object.keys(st.items[0]));
    st.schema.statusCol = ['result_status', 'status'].find(k => keys.has(k)) || 'result_status';
    st.schema.lockCol = ['is_locked', 'locked'].find(k => keys.has(k)) || 'is_locked';
    st.schema.pubAtCol = ['published_at', 'result_published_at', 'updated_at'].find(k => keys.has(k)) || 'published_at';
  }

  async function loadAllData(silent = false) {
    if (st.loading) return;
    st.loading = true;
    try {
      const [festArr, teams, cats, items, parts, regs, results, scheds, adjs] = await Promise.all([
        restGet('fest_settings?select=*&limit=1'),
        restGet('teams?select=*&order=name.asc'),
        restGet('categories?select=*&order=name.asc'),
        restGet(`items?select=*&wing=eq.${activeWing}&order=name.asc`),
        restGet('participants?select=*'),
        restGet(`registrations?select=*&wing=eq.${activeWing}`),
        restGet(`results?select=*&wing=eq.${activeWing}`),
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

      detectItemColumns();

      st.teamsById = {};
      st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });
      st.catsById = {};
      st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
      st.partsById = {};
      st.participants.forEach(p => { st.partsById[String(p.id)] = p; });
      st.itemsById = {};
      st.items.forEach(it => { st.itemsById[String(it.id)] = it; });

      st.schedByItemId = {};
      st.schedules.forEach(sc => {
        if (sc.item_id) st.schedByItemId[String(sc.item_id)] = sc;
      });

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

      st.loaded = true;
      ensureEnteredResultsSidebarButton();
      renumberSidebarMenus();
      updateNavBadgeCount();
      hideLegacyMatrixInItemsTab();
      polishGalleryPanel();
      syncActiveSidebarWhiteText();

      if (st.isActiveTab) {
        renderEnteredResultsView();
      }
    } catch (_) {
    } finally {
      st.loading = false;
    }
  }

  // =========================================================
  // 6. COMPUTE TEAM STANDINGS & ENRICHED ROWS
  // =========================================================
  function computeMatrixModel() {
    const teamStats = {};
    st.teams.forEach(t => {
      teamStats[String(t.id)] = { team: t, p: 0, cp: 0, draft: 0, entered: 0 };
    });

    const rows = st.items.map(it => {
      const cat = st.catsById[String(it.category_id)] || null;
      const sched = st.schedByItemId[String(it.id)] || null;
      const regs = st.regsByItemId[String(it.id)] || [];
      const resList = st.resultsByItemId[String(it.id)] || [];
      const resStatus = getEffectiveResultStatus(it, resList);
      const schedStatus = getAutoScheduleStatus(sched, it);
      const locked = isItemLocked(it);
      const pubAt = resStatus === 'published' ? getPublishedAt(it) : '';

      const teamPts = {};
      st.teams.forEach(t => { teamPts[String(t.id)] = 0; });

      resList.forEach(r => {
        const p = st.partsById[String(r.participant_id)];
        const tid = String(r.team_id || (p && p.team_id) || '');
        const pts = Number(r.points) || 0;
        if (tid && tid in teamPts) {
          teamPts[tid] += pts;
          if (teamStats[tid]) {
            teamStats[tid].entered += pts;
            if (resStatus === 'published') teamStats[tid].p += pts;
            else if (resStatus === 'checked') teamStats[tid].cp += pts;
            else teamStats[tid].draft += pts;
          }
        }
      });

      return {
        item: it,
        cat,
        sched,
        regs,
        resList,
        hasResults: resList.length > 0,
        resStatus,
        schedStatus,
        locked,
        pubAt,
        stageType: it.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage',
        itemType: getItemType(it),
        teamPts
      };
    });

    st.adjustments.forEach(a => {
      if (a.target_type !== 'team') return;
      const tid = String(a.team_id || '');
      if (tid && teamStats[tid]) {
        const pts = Number(a.points) || 0;
        teamStats[tid].p += pts;
        teamStats[tid].entered += pts;
      }
    });

    const standings = Object.values(teamStats).sort((a, b) =>
      b.p - a.p || b.entered - a.entered || String(a.team.name).localeCompare(String(b.team.name))
    );

    const counts = {
      total: rows.length,
      not_entered: rows.filter(r => r.resStatus === 'not_entered').length,
      entering: rows.filter(r => r.resStatus === 'entering').length,
      entered: rows.filter(r => r.resStatus === 'entered').length,
      checked: rows.filter(r => r.resStatus === 'checked').length,
      published: rows.filter(r => r.resStatus === 'published').length,
      locked: rows.filter(r => r.locked).length,
      sc_ongoing: rows.filter(r => r.schedStatus === 'Ongoing').length,
      sc_upcoming: rows.filter(r => r.schedStatus === 'Upcoming').length,
      sc_completed: rows.filter(r => r.schedStatus === 'Completed').length,
      sc_none: rows.filter(r => r.schedStatus === 'not_scheduled').length
    };

    const q = ui.search.trim().toLowerCase();
    const filtered = rows.filter(r => {
      if (ui.cat && String(r.item.category_id) !== ui.cat) return false;
      if (ui.type && r.itemType.toLowerCase() !== ui.type.toLowerCase()) return false;
      if (!isSports && ui.stageType && r.stageType !== ui.stageType) return false;

      if (ui.resultFilter === 'not_entered' && r.resStatus !== 'not_entered') return false;
      if (ui.resultFilter === 'entering' && r.resStatus !== 'entering') return false;
      if (ui.resultFilter === 'entered' && r.resStatus !== 'entered') return false;
      if (ui.resultFilter === 'checked' && r.resStatus !== 'checked') return false;
      if (ui.resultFilter === 'published' && r.resStatus !== 'published') return false;
      if (ui.resultFilter === 'locked' && !r.locked) return false;

      if (ui.scheduleFilter !== 'all' && r.schedStatus !== ui.scheduleFilter) return false;

      if (q) {
        const hay = `${r.item.item_code || ''} ${r.item.name} ${r.cat ? r.cat.name + ' ' + (r.cat.code || '') : ''} ${r.itemType} ${r.stageType} ${r.sched ? (r.sched.stage || '') + ' ' + (r.sched.date || '') + ' ' + (r.sched.time || '') : ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return { standings, counts, rows, filtered };
  }

  // =========================================================
  // 7. DIRECT DATABASE UPDATES (RESULT STATUS & LOCK)
  // =========================================================
  async function updateItemFieldSmart(itemId, payload) {
    const cleanPayload = Object.assign({}, payload);
    let attempts = 0;
    while (attempts < 4) {
      attempts++;
      const { error } = await db.from('items').update(cleanPayload).eq('id', itemId);
      if (!error) return true;
      const msg = String(error.message || '');
      const colMatch = msg.match(/Could not find the '([^']+)' column/i) ||
                       msg.match(/column "([^"]+)" of relation "items" does not exist/i);
      if (colMatch && colMatch[1] && colMatch[1] in cleanPayload) {
        delete cleanPayload[colMatch[1]];
        if (Object.keys(cleanPayload).length === 0) throw error;
      } else {
        throw error;
      }
    }
    return false;
  }

  async function handleResultStatusChange(itemId, nextStatus) {
    const item = st.itemsById[String(itemId)];
    if (!item) return;
    if (isItemLocked(item)) {
      notify(`🔒 "${item.name}" is locked. Click Unlock first to change status.`, true);
      renderEnteredResultsView();
      return;
    }

    const payload = {};
    payload[st.schema.statusCol] = nextStatus;
    if (nextStatus === 'published' && st.schema.pubAtCol) {
      payload[st.schema.pubAtCol] = new Date().toISOString();
    }

    try {
      await updateItemFieldSmart(item.id, payload);
      item[st.schema.statusCol] = nextStatus;
      item.result_status = nextStatus;
      if (nextStatus === 'published' && st.schema.pubAtCol) {
        item[st.schema.pubAtCol] = payload[st.schema.pubAtCol];
      }
      const lbl = nextStatus === 'published' ? '🚀 Published (P)'
        : (nextStatus === 'checked' ? '✅ Checked to Publish (CP)'
        : (nextStatus === 'entered' ? '📥 Entered'
        : (nextStatus === 'entering' ? '✍️ Entering... (Draft)' : '📋 Not Entered')));
      notify(`${item.name} → ${lbl}`);
      renderEnteredResultsView();
    } catch (err) {
      notify('Error updating result status: ' + err.message, true);
      renderEnteredResultsView();
    }
  }

  async function handleToggleLock(itemId) {
    const item = st.itemsById[String(itemId)];
    if (!item) return;
    const nextVal = !isItemLocked(item);
    const payload = {};
    payload[st.schema.lockCol] = nextVal;
    try {
      await updateItemFieldSmart(item.id, payload);
      item[st.schema.lockCol] = nextVal;
      notify(`${item.name}: ${nextVal ? '🔒 Locked' : '🔓 Unlocked'}`);
      renderEnteredResultsView();
    } catch (err) {
      notify('Could not update lock: ' + err.message, true);
    }
  }

  // =========================================================
  // 8. PROGRAM INSPECTOR MODAL
  // =========================================================
  function openProgramInspectorModal(itemId) {
    const item = st.itemsById[String(itemId)];
    if (!item) return;
    const cat = st.catsById[String(item.category_id)] || null;
    const sched = st.schedByItemId[String(itemId)] || null;
    const regs = st.regsByItemId[String(itemId)] || [];
    const resList = st.resultsByItemId[String(itemId)] || [];
    const resStatus = getEffectiveResultStatus(item, resList);
    const schedStatus = getAutoScheduleStatus(sched, item);

    document.getElementById('erModalWrap')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'erModalWrap';
    wrap.className = 'er-modal-bg';
    wrap.innerHTML = `
      <div class="er-modal-box">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px;">
          <div>
            <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px;">
              ${item.item_code ? `<span class="er-badge er-b-blue">${esc(item.item_code)}</span>` : ''}
              ${cat ? `<span class="er-badge er-b-slate">${esc(cat.name)}</span>` : ''}
              <span class="er-badge er-b-purple">${esc(getItemType(item))}</span>
              ${!isSports ? `<span class="er-badge er-b-amber">${item.stage_type === 'Non-Stage' ? '✍️ Non-Stage' : '🎭 Stage'}</span>` : ''}
              <span class="er-badge ${schedStatus === 'Ongoing' ? 'er-b-red' : (schedStatus === 'Completed' ? 'er-b-green' : (schedStatus === 'Upcoming' ? 'er-b-blue' : 'er-b-slate'))}">
                ${schedStatus === 'not_scheduled' ? '⚪ Not Scheduled' : esc(schedStatus)}
              </span>
            </div>
            <h3 style="margin:0;font-size:20px;font-weight:900;">${esc(item.name)}</h3>
            ${sched ? `<div style="font-size:12px;opacity:0.75;margin-top:3px;">📍 ${esc([sched.stage, sched.date, sched.time].filter(Boolean).join(' • '))}</div>` : ''}
          </div>
          <button type="button" id="erModClose" style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div style="font-weight:900;font-size:14px;margin-bottom:8px;">
          🏆 Entered Results (${resList.length}) — Status: <span style="color:#4f46e5;">${esc(formatResultStatusLabel(resStatus))}</span>
        </div>
        ${resList.length === 0
          ? `<div style="padding:12px;border-radius:11px;background:#f8fafc;border:1px solid #e2e8f0;font-size:12.5px;opacity:0.75;margin-bottom:16px;">No results entered yet for this program.</div>`
          : `<div class="er-table-wrap" style="margin-bottom:16px;">
               <table class="er-table">
                 <thead>
                   <tr>
                     <th>Position / Grade</th>
                     <th>Winner (Adm No)</th>
                     <th>Team</th>
                     <th class="num">Points</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${resList.map(r => {
                     const p = st.partsById[String(r.participant_id)] || null;
                     const t = st.teamsById[String(r.team_id || (p && p.team_id))] || null;
                     return `
                       <tr>
                         <td>
                           <span class="er-badge er-b-blue">${esc(r.position || '—')}</span>
                           ${r.grade && r.grade !== 'None' ? `<span class="er-badge er-b-purple" style="margin-left:3px;">${esc(r.grade)}</span>` : ''}
                         </td>
                         <td style="font-weight:800;">${p ? `${esc(p.name)} (#${esc(getAdmNo(p))})` : esc(t ? t.name : '—')}</td>
                         <td style="font-weight:700;">${esc(t ? t.name : '—')}</td>
                         <td class="num" style="font-weight:900;color:#059669;">+${fmtNum(r.points)}</td>
                       </tr>
                     `;
                   }).join('')}
                 </tbody>
               </table>
             </div>`
        }

        <div style="font-weight:900;font-size:14px;margin-bottom:8px;">
          👥 Registered Candidates (${regs.length})
        </div>
        ${regs.length === 0
          ? `<div style="padding:12px;border-radius:11px;background:#f8fafc;border:1px solid #e2e8f0;font-size:12.5px;opacity:0.75;">No candidates registered yet.</div>`
          : `<div class="er-table-wrap">
               <table class="er-table">
                 <thead>
                   <tr><th>Adm No</th><th>Candidate</th><th>Team</th><th>Song / Topic</th></tr>
                 </thead>
                 <tbody>
                   ${regs.map(r => {
                     const p = st.partsById[String(r.participant_id)] || null;
                     const t = st.teamsById[String(r.team_id || (p && p.team_id))] || null;
                     return `
                       <tr>
                         <td style="font-family:ui-monospace,monospace;font-weight:800;">#${esc(getAdmNo(p) || '—')}</td>
                         <td style="font-weight:800;">${p ? esc(p.name) : esc(t ? t.name : '—')}</td>
                         <td>${esc(t ? t.name : '—')}</td>
                         <td style="font-size:12px;">${esc(r.item_title || '—')}</td>
                       </tr>
                     `;
                   }).join('')}
                 </tbody>
               </table>
             </div>`
        }
      </div>
    `;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('erModClose').onclick = () => wrap.remove();
  }

  // =========================================================
  // 9. PDF & EXCEL EXPORTS
  // =========================================================
  function exportMatrixPDF(filtered) {
    if (!filtered.length) { notify('No programs in current filter to export.', true); return; }
    const f = st.fest || {};
    const festName = isSports ? (f.sports_name || f.name || 'Sports Meet') : (f.name || 'Arts Fest');
    const accent = isSports ? '#065f46' : '#312e81';
    const w = window.open('', '_blank');
    if (!w) { notify('Please allow pop-ups to print/save PDF.', true); return; }

    w.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>${esc(festName)} — ${activeWing} Entered Results &amp; Program Status</title>
        <style>
          @page { size: A4 landscape; margin: 10mm; }
          body { font-family: system-ui, sans-serif; color: #0f172a; margin: 0; }
          h1 { margin: 0 0 4px; font-size: 18px; color: ${accent}; text-align: center; text-transform: uppercase; }
          p { margin: 0 0 12px; font-size: 11px; color: #475569; text-align: center; }
          table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
          th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; }
          th { background: #f1f5f9; font-size: 9.5px; text-transform: uppercase; }
          td.num, th.num { text-align: center; }
        </style>
      </head>
      <body>
        <h1>${esc(festName)} — ${activeWing} Entered Results &amp; Status Matrix</h1>
        <p>Generated ${new Date().toLocaleString('en-IN')} • Showing ${filtered.length} programs</p>
        <table>
          <thead>
            <tr>
              <th>Code</th>
              <th>Program</th>
              <th>Category</th>
              <th>Schedule Status</th>
              <th>Result Status</th>
              <th>Published Date &amp; Time</th>
              ${st.teams.map(t => `<th class="num">${esc(t.code || t.name)}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${filtered.map(r => `
              <tr>
                <td>${esc(r.item.item_code || '—')}</td>
                <td><strong>${esc(r.item.name)}</strong></td>
                <td>${esc(r.cat ? r.cat.name : '—')}</td>
                <td>${esc(r.schedStatus === 'not_scheduled' ? 'Not Scheduled' : r.schedStatus)}${r.sched ? ' (' + esc([r.sched.stage, r.sched.date, r.sched.time].filter(Boolean).join(' • ')) + ')' : ''}</td>
                <td>${esc(formatResultStatusLabel(r.resStatus))}</td>
                <td>${esc(fmtDateTime(r.pubAt))}</td>
                ${st.teams.map(t => `<td class="num">${fmtNum(r.teamPts[String(t.id)] || 0)}</td>`).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
        <script>window.onload=function(){setTimeout(function(){window.print();},300);}<\/script>
      </body>
      </html>
    `);
    w.document.close();
  }

  async function exportMatrixExcel(filtered) {
    if (!filtered.length) { notify('No programs in current filter to export.', true); return; }
    try {
      const XLSX = await ensureSheetJS();
      const rows = filtered.map((r, i) => {
        const obj = {
          'Sl.No': i + 1,
          'Code': r.item.item_code || '',
          'Program': r.item.name,
          'Category': r.cat ? r.cat.name : '',
          'Type': r.itemType,
          'Stage/Non-Stage': r.stageType,
          'Schedule Status': r.schedStatus === 'not_scheduled' ? 'Not Scheduled' : r.schedStatus,
          'Stage / Date / Time': r.sched ? [r.sched.stage, r.sched.date, r.sched.time].filter(Boolean).join(' • ') : '',
          'Result Status': formatResultStatusLabel(r.resStatus),
          'Results Count': r.resList.length,
          'Locked': r.locked ? 'Yes' : 'No',
          'Published Date & Time': r.pubAt ? fmtDateTime(r.pubAt) : 'Not published'
        };
        st.teams.forEach(t => {
          obj[t.code || t.name] = r.teamPts[String(t.id)] || 0;
        });
        return obj;
      });
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, `${activeWing}_Entered_Results`);
      XLSX.writeFile(wb, `${activeWing}_Entered_Results_${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify('✅ Excel downloaded!');
    } catch (err) {
      notify('Excel error: ' + err.message, true);
    }
  }

  // =========================================================
  // 10. MAIN RENDERER FOR "8. Entered Results" PAGE
  // =========================================================
  function renderEnteredResultsView() {
    const sec = ensureEnteredResultsSection();
    if (!sec) return;

    const { standings, counts, filtered } = computeMatrixModel();

    sec.innerHTML = `
      <div class="er-panel">
        <div class="er-head">
          <div>
            <h2 class="er-title">📊 ${wingIcon} ${activeWing} Entered Results &amp; Master Program Matrix</h2>
            <p class="er-sub">
              <strong>Schedule Status</strong> auto-updates live from <strong>9. Stage Schedule</strong> (Date &amp; Time) • Manage <strong>Result Status</strong> (Not Entered / Entering / Entered / CP / Published), Lock &amp; Team Points.
            </p>
          </div>
          <div class="er-actions">
            <button type="button" class="er-btn pdf" id="erExpPdfBtn">📄 PDF</button>
            <button type="button" class="er-btn excel" id="erExpXlsBtn">📊 Excel</button>
            <button type="button" class="er-btn primary" id="erSyncBtn">🔄 Sync Matrix</button>
          </div>
        </div>

        <div class="er-team-grid">
          ${standings.map((s, idx) => `
            <div class="er-team-card">
              <div class="er-team-top">
                <div class="er-team-name">#${idx + 1} ${esc(s.team.name)}</div>
                <span class="er-badge er-b-green">P: ${fmtNum(s.p)}</span>
              </div>
              <div class="er-team-stats">
                <span style="color:#0284c7;">+CP: ${fmtNum(s.cp)}</span>
                <span style="color:#d97706;">+Draft: ${fmtNum(s.draft)}</span>
                <span style="color:#4f46e5;">Entered: ${fmtNum(s.entered)}</span>
              </div>
            </div>
          `).join('')}
        </div>

        <div class="er-pills-wrap">
          <div class="er-pills-row">
            <span class="er-pills-lbl">Results:</span>
            <button type="button" class="er-pill ${ui.resultFilter === 'all' ? 'active' : ''}" data-er-rf="all">🎯 Total (${counts.total})</button>
            <button type="button" class="er-pill ${ui.resultFilter === 'not_entered' ? 'active' : ''}" data-er-rf="not_entered">📋 Not Entered (${counts.not_entered})</button>
            <button type="button" class="er-pill ${ui.resultFilter === 'entering' ? 'active' : ''}" data-er-rf="entering">✍️ Entering... (${counts.entering})</button>
            <button type="button" class="er-pill ${ui.resultFilter === 'entered' ? 'active' : ''}" data-er-rf="entered">📥 Entered (${counts.entered})</button>
            <button type="button" class="er-pill ${ui.resultFilter === 'checked' ? 'active' : ''}" data-er-rf="checked">✅ CP (${counts.checked})</button>
            <button type="button" class="er-pill ${ui.resultFilter === 'published' ? 'active' : ''}" data-er-rf="published">🚀 Published (${counts.published})</button>
            <button type="button" class="er-pill ${ui.resultFilter === 'locked' ? 'active' : ''}" data-er-rf="locked">🔒 Locked (${counts.locked})</button>
          </div>
          <div class="er-pills-row">
            <span class="er-pills-lbl">Schedule:</span>
            <button type="button" class="er-pill ${ui.scheduleFilter === 'all' ? 'active' : ''}" data-er-sf="all">📅 All Schedules</button>
            <button type="button" class="er-pill ${ui.scheduleFilter === 'Ongoing' ? 'active' : ''}" data-er-sf="Ongoing">🔴 Ongoing (${counts.sc_ongoing})</button>
            <button type="button" class="er-pill ${ui.scheduleFilter === 'Upcoming' ? 'active' : ''}" data-er-sf="Upcoming">📅 Upcoming (${counts.sc_upcoming})</button>
            <button type="button" class="er-pill ${ui.scheduleFilter === 'Completed' ? 'active' : ''}" data-er-sf="Completed">✅ Completed (${counts.sc_completed})</button>
            <button type="button" class="er-pill ${ui.scheduleFilter === 'not_scheduled' ? 'active' : ''}" data-er-sf="not_scheduled">⚪ Not Scheduled (${counts.sc_none})</button>
          </div>
        </div>

        <div class="er-filters">
          <input id="erSearchInp" class="er-inp" type="text" value="${esc(ui.search)}"
            placeholder="🔍 Search code, program name, category, stage..." />
          <select id="erCatSel" class="er-sel">
            <option value="">All Categories</option>
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.cat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          <select id="erTypeSel" class="er-sel">
            <option value="">All Types</option>
            <option value="Individual" ${ui.type === 'Individual' ? 'selected' : ''}>Individual</option>
            <option value="Group" ${ui.type === 'Group' ? 'selected' : ''}>Group</option>
            <option value="General" ${ui.type === 'General' ? 'selected' : ''}>General</option>
            <option value="Kulliyya" ${ui.type === 'Kulliyya' ? 'selected' : ''}>Kulliyya</option>
          </select>
          ${!isSports ? `
            <select id="erStageTypeSel" class="er-sel">
              <option value="">Stage &amp; Non-Stage</option>
              <option value="Stage" ${ui.stageType === 'Stage' ? 'selected' : ''}>🎭 Stage</option>
              <option value="Non-Stage" ${ui.stageType === 'Non-Stage' ? 'selected' : ''}>✍️ Non-Stage</option>
            </select>
          ` : ''}
          <select id="erResFilterSel" class="er-sel">
            <option value="all" ${ui.resultFilter === 'all' ? 'selected' : ''}>All Result Status</option>
            <option value="not_entered" ${ui.resultFilter === 'not_entered' ? 'selected' : ''}>📋 Not Entered</option>
            <option value="entering" ${ui.resultFilter === 'entering' ? 'selected' : ''}>✍️ Entering... (Draft)</option>
            <option value="entered" ${ui.resultFilter === 'entered' ? 'selected' : ''}>📥 Entered</option>
            <option value="checked" ${ui.resultFilter === 'checked' ? 'selected' : ''}>✅ Checked to Publish (CP)</option>
            <option value="published" ${ui.resultFilter === 'published' ? 'selected' : ''}>🚀 Published (P)</option>
            <option value="locked" ${ui.resultFilter === 'locked' ? 'selected' : ''}>🔒 Locked</option>
          </select>
          <select id="erSchedFilterSel" class="er-sel">
            <option value="all" ${ui.scheduleFilter === 'all' ? 'selected' : ''}>All Schedules</option>
            <option value="Ongoing" ${ui.scheduleFilter === 'Ongoing' ? 'selected' : ''}>🔴 Ongoing</option>
            <option value="Upcoming" ${ui.scheduleFilter === 'Upcoming' ? 'selected' : ''}>📅 Upcoming</option>
            <option value="Completed" ${ui.scheduleFilter === 'Completed' ? 'selected' : ''}>✅ Completed</option>
            <option value="not_scheduled" ${ui.scheduleFilter === 'not_scheduled' ? 'selected' : ''}>⚪ Not Scheduled</option>
          </select>
        </div>

        <div class="er-table-wrap">
          <table class="er-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Program &amp; Category</th>
                <th>Schedule Status (Auto)</th>
                <th>Result Status (P / CP)</th>
                <th>Published Date &amp; Time</th>
                ${st.teams.map(t => `<th class="num" title="${esc(t.name)}">${esc(t.code || t.name.slice(0, 4).toUpperCase())}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0
                ? `<tr><td colspan="${5 + st.teams.length}" style="text-align:center;padding:30px;opacity:0.72;">
                     No ${activeWing} programs match the selected filters.
                   </td></tr>`
                : filtered.map(r => {
                    const scCls = r.schedStatus === 'Ongoing' ? 'sc-ongoing'
                      : (r.schedStatus === 'Completed' ? 'sc-completed'
                      : (r.schedStatus === 'Upcoming' ? 'sc-upcoming' : ''));
                    const scLabel = r.schedStatus === 'Ongoing' ? '🔴 Ongoing'
                      : (r.schedStatus === 'Completed' ? '✅ Completed'
                      : (r.schedStatus === 'Upcoming' ? '📅 Upcoming' : '⚪ Not Scheduled'));
                    const rsCls = r.resStatus === 'published' ? 'st-published'
                      : (r.resStatus === 'checked' ? 'st-checked'
                      : (r.resStatus === 'entered' ? 'st-entered'
                      : (r.resStatus === 'entering' ? 'st-entering' : '')));
                    const schedMeta = r.sched
                      ? [r.sched.stage, r.sched.date, r.sched.time].filter(Boolean).join(' • ')
                      : 'Not set in Stage Schedule';

                    return `
                      <tr>
                        <td><span class="er-code-box">${esc(r.item.item_code || '—')}</span></td>
                        <td>
                          <button type="button" class="er-prog-link" data-er-inspect="${esc(r.item.id)}">${esc(r.item.name)}</button>
                          <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:5px;">
                            ${r.cat ? `<span class="er-badge er-b-slate">${esc(r.cat.name)}</span>` : ''}
                            <span class="er-badge er-b-purple">${esc(r.itemType)}</span>
                            ${!isSports ? `<span class="er-badge ${r.stageType === 'Non-Stage' ? 'er-b-amber' : 'er-b-blue'}">${r.stageType === 'Non-Stage' ? '✍️ Non-Stage' : '🎭 Stage'}</span>` : ''}
                            ${r.resList.length > 0 ? `<span class="er-badge er-b-green">🏆 ${r.resList.length} Result${r.resList.length > 1 ? 's' : ''}</span>` : ''}
                          </div>
                        </td>
                        <td>
                          <div><span class="er-sched-pill ${scCls}">${scLabel}</span></div>
                          <div style="font-size:11px;opacity:0.74;margin-top:4px;">${esc(schedMeta)}</div>
                        </td>
                        <td>
                          <div style="display:flex;flex-direction:column;gap:5px;align-items:flex-start;">
                            <select class="er-inline-sel ${rsCls}" data-er-rs-sel="${esc(r.item.id)}" ${r.locked ? 'disabled' : ''}>
                              <option value="not_entered" ${r.resStatus === 'not_entered' ? 'selected' : ''}>📋 Not Entered</option>
                              <option value="entering" ${r.resStatus === 'entering' ? 'selected' : ''}>✍️ Entering... (Draft)</option>
                              <option value="entered" ${r.resStatus === 'entered' ? 'selected' : ''}>📥 Entered</option>
                              <option value="checked" ${r.resStatus === 'checked' ? 'selected' : ''}>✅ Checked to Publish</option>
                              <option value="published" ${r.resStatus === 'published' ? 'selected' : ''}>🚀 Published</option>
                            </select>
                            <div style="display:flex;gap:5px;flex-wrap:wrap;">
                              <button type="button" class="er-btn mini ${r.locked ? 'locked-on' : ''}" data-er-lock="${esc(r.item.id)}">
                                ${r.locked ? '🔒 Locked' : '🔓 Lock'}
                              </button>
                            </div>
                          </div>
                        </td>
                        <td style="font-size:11.5px;white-space:nowrap;opacity:0.82;">
                          ${r.resStatus === 'published'
                            ? `<span class="er-badge er-b-green">🕒 ${esc(fmtDateTime(r.pubAt))}</span>`
                            : `<span style="opacity:0.65;">Not published</span>`
                          }
                        </td>
                        ${st.teams.map(t => {
                          const pts = r.teamPts[String(t.id)] || 0;
                          return `<td class="num" style="font-weight:${pts > 0 ? '900' : '600'};color:${pts > 0 ? '#059669' : '#94a3b8'};">${fmtNum(pts)}</td>`;
                        }).join('')}
                      </tr>
                    `;
                  }).join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    const sInp = sec.querySelector('#erSearchInp');
    if (sInp) {
      sInp.oninput = e => {
        ui.search = e.target.value;
        renderEnteredResultsView();
        const fresh = sec.querySelector('#erSearchInp');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }

    sec.querySelector('#erCatSel')?.addEventListener('change', e => { ui.cat = e.target.value; renderEnteredResultsView(); });
    sec.querySelector('#erTypeSel')?.addEventListener('change', e => { ui.type = e.target.value; renderEnteredResultsView(); });
    sec.querySelector('#erStageTypeSel')?.addEventListener('change', e => { ui.stageType = e.target.value; renderEnteredResultsView(); });
    sec.querySelector('#erResFilterSel')?.addEventListener('change', e => { ui.resultFilter = e.target.value; renderEnteredResultsView(); });
    sec.querySelector('#erSchedFilterSel')?.addEventListener('change', e => { ui.scheduleFilter = e.target.value; renderEnteredResultsView(); });

    sec.querySelectorAll('[data-er-rf]').forEach(b => {
      b.onclick = () => { ui.resultFilter = b.dataset.erRf; renderEnteredResultsView(); };
    });
    sec.querySelectorAll('[data-er-sf]').forEach(b => {
      b.onclick = () => { ui.scheduleFilter = b.dataset.erSf; renderEnteredResultsView(); };
    });

    sec.querySelector('#erSyncBtn')?.addEventListener('click', () => loadAllData(false));
    sec.querySelector('#erExpPdfBtn')?.addEventListener('click', () => exportMatrixPDF(filtered));
    sec.querySelector('#erExpXlsBtn')?.addEventListener('click', () => exportMatrixExcel(filtered));

    sec.querySelectorAll('[data-er-inspect]').forEach(b => {
      b.onclick = () => openProgramInspectorModal(b.dataset.erInspect);
    });
    sec.querySelectorAll('[data-er-rs-sel]').forEach(sel => {
      sel.onchange = () => handleResultStatusChange(sel.dataset.erRsSel, sel.value);
    });
    sec.querySelectorAll('[data-er-lock]').forEach(b => {
      b.onclick = () => handleToggleLock(b.dataset.erLock);
    });
  }

  // =========================================================
  // 11. BOOTSTRAP, ANTI-FLICKER GALLERY & SIDEBAR INTEROPERABILITY
  // =========================================================
  function boot() {
    injectStyles();
    ensureEnteredResultsSection();
    ensureEnteredResultsSidebarButton();
    renumberSidebarMenus();
    hideLegacyMatrixInItemsTab();
    polishGalleryPanel();
    bindLiveEnteringDetector();
    syncActiveSidebarWhiteText();
    loadAllData(true);

    setInterval(() => {
      if (st.isActiveTab && st.loaded) renderEnteredResultsView();
    }, 30000);

    setTimeout(() => {
      injectStyles();
      ensureEnteredResultsSidebarButton();
      renumberSidebarMenus();
      hideLegacyMatrixInItemsTab();
      polishGalleryPanel();
      syncActiveSidebarWhiteText();
    }, 550);
    setTimeout(() => {
      injectStyles();
      ensureEnteredResultsSidebarButton();
      renumberSidebarMenus();
      hideLegacyMatrixInItemsTab();
      polishGalleryPanel();
      syncActiveSidebarWhiteText();
    }, 1400);

    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (!btn || btn.id === 'erAdminNavBtn') return;
      if (btn.closest('#section-entered-results') || btn.closest('#erModalWrap')) return;

      const txt = (btn.textContent || '').trim();
      const inSidebar = Boolean(btn.closest('aside, nav, [id*="sidebar" i], [class*="sidebar" i]'));
      const isGalleryBtn = inSidebar && (btn.dataset.erIsGalleryBtn === '1' || /\bGallery\b/i.test(txt));
      const isNavLike = inSidebar ||
        /^(1\.|2\.|3\.|4\.|5\.|6\.|7\.|8\.|9\.|10\.|11\.|⚖️|📊)/i.test(txt) ||
        (btn.getAttribute('onclick') || '').includes('showSection');

      if (isGalleryBtn) {
        // Block any scrollTo(0) jump triggered by Gallery's click handler so page stays rock-steady
        galleryScrollLockUntil = Date.now() + 750;
        closeEnteredResultsTab();
        st.isGalleryActive = true;

        // Immediately clear any leftover highlight from 11. Participants Status & Points
        setSidebarCustomHighlight(btn);
        polishGalleryPanel();

        setTimeout(() => {
          if (!st.isGalleryActive) return;
          setSidebarCustomHighlight(btn);
          polishGalleryPanel();
        }, 50);
        setTimeout(() => {
          if (!st.isGalleryActive) return;
          setSidebarCustomHighlight(btn);
          polishGalleryPanel();
        }, 250);
        return;
      }

      if (isNavLike) {
        if (st.isActiveTab) closeEnteredResultsTab();
        if (st.isGalleryActive || document.querySelector('.er-sb-active, [data-er-inactive="1"]')) {
          st.isGalleryActive = false;
          clearSidebarCustomHighlight();
        }
        setTimeout(syncActiveSidebarWhiteText, 40);
        setTimeout(syncActiveSidebarWhiteText, 180);
      }
    }, true);

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      clearTimeout(obsTimer);
      obsTimer = setTimeout(() => {
        hideLegacyMatrixInItemsTab();
        polishGalleryPanel();
        if (!document.getElementById('erAdminNavBtn')) {
          ensureEnteredResultsSidebarButton();
        } else {
          renumberSidebarMenus();
        }
        if (st.isActiveTab) {
          const erBtn = document.getElementById('erAdminNavBtn');
          if (erBtn) setSidebarCustomHighlight(erBtn);
        } else if (st.isGalleryActive) {
          const galBtn = document.querySelector('.er-gallery-nav-btn');
          if (galBtn) setSidebarCustomHighlight(galBtn);
        } else {
          syncActiveSidebarWhiteText();
        }
      }, 150);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) {
          setTimeout(() => {
            injectStyles();
            ensureEnteredResultsSidebarButton();
            renumberSidebarMenus();
            hideLegacyMatrixInItemsTab();
            polishGalleryPanel();
            syncActiveSidebarWhiteText();
            loadAllData(true);
          }, 450);
        }
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();