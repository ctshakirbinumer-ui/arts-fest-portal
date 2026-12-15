
// team-program-reg.js - Upgraded Team Portal Program Registration Studio (Powered by Secure Supabase RPC)
// Fixed: Smooth uninterrupted cursor/focus flow when clicking or tabbing into the next slot after saving!
//        Eliminates post-save background re-render focus theft + preserves caret position & student list scroll.
// Features:
// 1) Group / Team / General / Kulliya programs are NEVER counted in Individual Stage / Non-Stage / Sports / Total counts or limits
// 2) Open General / Kulliya / Kulliyya programs accept ANY student in the team ("🌐 All Categories")
// 3) Custom Category-Restricted programs (e.g. Qawwali -> "🎯 Only: ALIYA, THANAWIYYA") accept ONLY those categories & alert otherwise
// 4) Server-Verified Supabase RPC for Load / Add / Remove / Update (Code + PIN + Team + Category + Lock)
// 5) Clean English Alerts with 4-second visible countdown + Delete/Clear button + Top Alert Banner
// 6) "1*2" / "1*3" multi-member slots, Live Student Counts (Stg / NS / Tot + separate Grp), & PDF / Excel / Email / WhatsApp Exports
(function () {
  const path = window.location.pathname.toLowerCase();
  if (!path.includes('team') || path.includes('admin')) return;
  if (window.__tprModuleLoaded) return;
  window.__tprModuleLoaded = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const wingIcon = isSports ? '⚽' : '🎨';
  const ERROR_HOLD_MS = 4000;

  const st = {
    fest: null,
    teams: [],
    activeTeam: null,
    categories: [],
    items: [],
    allParticipants: [],
    teamParticipants: [],
    registrations: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    allPartsById: {},
    regsByItemId: {},
    regsByPartId: {},
    approvedItemIds: new Set(),
    loading: false,
    loaded: false,
    realtimeBound: false
  };

  const ui = {
    progSearch: '',
    progCat: '',
    progStage: '',
    progFill: 'all',
    stuSearch: '',
    stuCat: '',
    stuStatus: 'all',
    mobilePane: 'programs',
    subTabMode: 'my'
  };

  let slotDraftText = {};
  const slotClearTimers = {};
  const savingSlots = new Set();
  const pendingByItem = {};
  let toastBannerTimer = null;
  let lastSelfMutationAt = 0;   // suppresses our own realtime echo so focus is never stolen
  let isRenderingStudio = false; // prevents stray blur events while DOM refreshes
  let pendingSilentSync = false; // defers background sync until user finishes typing

  document.addEventListener('input', e => {
    const el = e.target;
    if (el && el.tagName === 'INPUT' && el.type === 'password' && el.value) {
      try { sessionStorage.setItem('tpr_team_pin', el.value.trim()); } catch (_) {}
    }
  }, true);

  function getActiveTeamPin() {
    const t = st.activeTeam || {};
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

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else if (isError) console.warn(msg);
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
  function formatRegDateTime(reg) {
  const raw = reg && (reg.registered_at || reg.created_at || reg.inserted_at || reg.updated_at);
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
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

  function isMultiMemberType(item) {
    const t = getItemType(item).toLowerCase();
    return Boolean(item && (item.is_group || ['group', 'team', 'general', 'kulliyya', 'kulliya'].includes(t)));
  }

  // =========================================================
  // OPEN GENERAL / KULLIYA, ALLOWED CATEGORIES & INDIVIDUAL LIMIT EXCLUSION
  // =========================================================
  function isCategoryOpenObj(cat) {
    if (!cat) return false;
    const nm = String(cat.name || '').trim().toLowerCase();
    const cd = String(cat.code || '').trim().toLowerCase();
    return /(general|kulliy+a|common|open\s*category)/i.test(nm) ||
           /^(gen|gn|kul|kl|kly|all|open)$/i.test(cd);
  }

  function isOpenCategoryItem(item) {
    if (!item) return false;
    const t = getItemType(item).trim().toLowerCase();
    if (/^(general|kulliy+a|common|open|all)$/i.test(t)) return true;
    const cat = st.catsById[String(item.category_id)] || null;
    return isCategoryOpenObj(cat);
  }

  function isExcludedFromIndividualCount(item) {
    if (!item) return false;
    if (item.is_group === true) return true;
    const t = getItemType(item).trim().toLowerCase();
    if (/(group|team|general|kulliy+a|common|open)/i.test(t)) return true;
    const cat = st.catsById[String(item.category_id)] || null;
    if (isCategoryOpenObj(cat)) return true;
    return false;
  }

  function parseAllowedCatIds(item) {
    if (!item || !item.allowed_category_ids) return [];
    let raw = item.allowed_category_ids;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch (_) { return []; }
    }
    return Array.isArray(raw) ? raw.map(v => String(v).trim()).filter(Boolean) : [];
  }

  function getItemCategoryRule(item) {
    if (!item) return { mode: 'open_all', allowedIds: [], allowedNames: [] };

    const customIds = parseAllowedCatIds(item);
    if (customIds.length > 0) {
      const names = customIds.map(id => st.catsById[id]?.name || id);
      return { mode: 'restricted_list', allowedIds: customIds, allowedNames: names };
    }

    if (isOpenCategoryItem(item)) {
      return { mode: 'open_all', allowedIds: [], allowedNames: [] };
    }

    if (item.category_id) {
      const cid = String(item.category_id);
      const cname = st.catsById[cid]?.name || 'Required Category';
      return { mode: 'single', allowedIds: [cid], allowedNames: [cname] };
    }

    return { mode: 'open_all', allowedIds: [], allowedNames: [] };
  }

  function positiveOrDefault(val, def) {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? n : def;
  }

  function parseSlotFormulaLocal(rawVal) {
    if (typeof window.parseSlotFormula === 'function') return window.parseSlotFormula(rawVal);
    const str = String(rawVal ?? '').trim();
    const m = str.match(/^(\d+)\s*[*xX×]\s*(\d+)$/);
    if (m) {
      const a = Math.max(1, parseInt(m[1], 10));
      const b = Math.max(1, parseInt(m[2], 10));
      return { groups: a, members: b, total: Math.min(30, a * b), isFormula: true, label: `${a}×${b}` };
    }
    const n = parseInt(str, 10);
    const total = Number.isFinite(n) && n >= 1 ? Math.min(30, n) : 1;
    return { groups: 1, members: total, total, isFormula: false, label: String(total) };
  }

  function getItemSlotInfo(item) {
    if (!item) return { total: 1, isMulti: false, tag: '1' };
    const raw = item.slot_format ?? item.max_per_team ?? item.max_entries ?? item.max_participants ?? item.max_limit ?? 1;
    const parsed = parseSlotFormulaLocal(raw);
    const isMulti = isMultiMemberType(item) && parsed.total > 1;
    const tag = parsed.isFormula ? parsed.label : (isMulti ? `1×${parsed.total}` : `${parsed.total}`);
    return { total: parsed.total, isMulti, tag };
  }

  function getCatLimits(cat) {
    return {
      minStage: Math.max(0, Number(cat?.min_stage) || 0),
      maxStage: positiveOrDefault(cat?.max_stage, 5),
      minNonStage: Math.max(0, Number(cat?.min_non_stage) || 0),
      maxNonStage: positiveOrDefault(cat?.max_non_stage, 5),
      minSports: Math.max(0, Number(cat?.min_sports) || 0),
      maxSports: positiveOrDefault(cat?.max_sports, 3),
      maxTotal: Math.max(0, Number(cat?.max_total) || 0)
    };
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

  function isLoginScreenVisible() {
    const pwd = document.querySelector('input[type="password"]');
    return Boolean(pwd && pwd.offsetParent !== null);
  }

  function isUserEditingInStudio() {
    const root = document.getElementById('tprStudioRoot');
    const el = document.activeElement;
    if (!root || !el || !root.contains(el)) return false;
    const tag = (el.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  // =========================================================
  // 1. NETWORK & SECURE SUPABASE RPC HELPERS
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

  async function callSecureRpc(fnName, params) {
    if (typeof db !== 'undefined' && db && typeof db.rpc === 'function') {
      const { data, error } = await db.rpc(fnName, params);
      if (error) throw new Error(error.message || `RPC ${fnName} failed`);
      return data;
    }

    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    if (!baseUrl || !apiKey) throw new Error('Supabase connection not initialized.');

    const res = await prevFetch(`${baseUrl}/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers: {
        apikey: apiKey,
        Authorization: 'Bearer ' + apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(params)
    });

    if (!res.ok) {
      let msg = `RPC error (HTTP ${res.status})`;
      try {
        const j = await res.json();
        msg = j.message || j.details || j.hint || msg;
      } catch (_) {}
      throw new Error(msg);
    }

    try { return await res.json(); } catch (_) { return true; }
  }

  function isProgramRegistrationLocked(item) {
    if (!item || !st.activeTeam) return false;
    const itemIdStr = String(item.id);
    if (st.approvedItemIds.has(itemIdStr)) return false;

    const t = st.activeTeam;
    if (t.is_locked === true || t.reg_locked === true) return true;

    const approvedArr = t.approved_items || t.approved_item_ids || t.allowed_items;
    if (Array.isArray(approvedArr) && approvedArr.map(String).includes(itemIdStr)) return false;

    if (isSports) {
      if (t.sports_reg_open === false || t.sports_open === false || t.allow_sports === false) return true;
      return false;
    }

    if (isNonStageItem(item)) {
      if (t.non_stage_reg_open === false || t.non_stage_open === false || t.allow_non_stage === false || t.nonstage_open === false) {
        return true;
      }
    } else {
      if (t.stage_reg_open === false || t.stage_open === false || t.allow_stage === false) {
        return true;
      }
    }
    return false;
  }

  // =========================================================
  // 2. STYLES — ULTRA-SAFE VISIBILITY LOCK + 4-SECOND ERROR COUNTDOWN UI
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('tprStudioStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'tprStudioStyles';
      style.textContent = `
        html body div#tprStudioRoot[data-tpr-visible="1"],
        html body #tprStudioRoot[data-tpr-visible="1"] {
          display: block !important;
          visibility: visible !important;
          opacity: 1 !important;
          height: auto !important;
          min-height: 240px !important;
          overflow: visible !important;
          position: relative !important;
          z-index: 5 !important;
        }
        html body div#tprStudioRoot[data-tpr-visible="0"],
        html body #tprStudioRoot[data-tpr-visible="0"] {
          display: none !important;
        }
        html body [data-tpr-legacy-hidden="1"] {
          display: none !important;
        }

        #tprStudioRoot {
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
          margin: 14px 0 24px;
        }
        .tpr-shell {
          background: rgba(255, 255, 255, 0.98);
          border: 1.5px solid #e2e8f0;
          border-radius: 24px;
          padding: 20px 22px;
          box-shadow: 0 16px 40px -20px rgba(15, 23, 42, 0.14);
        }
        body.fest-dark .tpr-shell {
          background: rgba(15, 23, 42, 0.96);
          border-color: #334155;
          color: #f8fafc;
        }
        .tpr-head {
          display: flex;
          flex-wrap: wrap;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          padding-bottom: 14px;
          margin-bottom: 14px;
          border-bottom: 1px solid #e2e8f0;
        }
        body.fest-dark .tpr-head { border-color: #1e293b; }
        .tpr-title {
          margin: 0;
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 20px;
          font-weight: 900;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .tpr-sub {
          margin: 3px 0 0;
          font-size: 12.5px;
          opacity: 0.75;
          font-weight: 500;
        }

        .tpr-actions { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; }
        html body button.tpr-btn[type="button"],
        html body button.tpr-btn[type="submit"] {
          border: 1px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          padding: 7.5px 12px;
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
        body.fest-dark button.tpr-btn[type="button"] {
          background-color: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }
        html body button.tpr-btn.primary[type="button"] {
          border: none !important;
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body[data-fest-wing="Sports"] button.tpr-btn.primary[type="button"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        }
        html body button.tpr-btn.pdf[type="button"] {
          border: none !important;
          background-color: #e11d48 !important;
          background-image: linear-gradient(135deg, #e11d48, #be123c) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.tpr-btn.excel[type="button"] {
          border: none !important;
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #047857) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.tpr-btn.email[type="button"] {
          border: none !important;
          background-color: #0284c7 !important;
          background-image: linear-gradient(135deg, #0284c7, #0369a1) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.tpr-btn.wa[type="button"] {
          border: none !important;
          background-color: #16a34a !important;
          background-image: linear-gradient(135deg, #16a34a, #15803d) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.tpr-btn.danger[type="button"] {
          border: 1px solid #fecdd3 !important;
          background-color: #fff1f2 !important;
          color: #be123c !important;
          -webkit-text-fill-color: #be123c !important;
        }
        html body button.tpr-btn.mini[type="button"] {
          padding: 4px 9px;
          font-size: 11px;
          border-radius: 8px;
        }
        html body button.tpr-btn:disabled { opacity: 0.45; cursor: not-allowed; }

        .tpr-mob-switch { display: none; gap: 8px; margin-bottom: 12px; }
        @media (max-width: 980px) { .tpr-mob-switch { display: flex; } }

        .tpr-workspace {
          display: grid;
          grid-template-columns: minmax(0, 1.85fr) minmax(300px, 360px);
          gap: 18px;
          align-items: start;
        }
        @media (max-width: 980px) {
          .tpr-workspace { grid-template-columns: 1fr; }
          .tpr-pane-hidden-mob { display: none !important; }
        }

        .tpr-filter-bar {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-bottom: 14px;
          padding: 11px 12px;
          border-radius: 15px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
        }
        body.fest-dark .tpr-filter-bar { background: rgba(30, 41, 59, 0.55); border-color: #334155; }
        .tpr-inp, .tpr-sel {
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 10px !important;
          padding: 7.5px 10px !important;
          font-size: 12.5px !important;
          font-weight: 700 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          outline: none;
          box-sizing: border-box;
          font-family: inherit;
        }
        .tpr-filter-bar .tpr-inp { flex: 1.8 1 180px; min-width: 150px; }
        .tpr-filter-bar .tpr-sel { flex: 1 1 120px; min-width: 115px; }
        body.fest-dark .tpr-inp, body.fest-dark .tpr-sel {
          background: #0f172a !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
        }

        .tpr-prog-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(330px, 1fr));
          gap: 13px;
        }
        @media (max-width: 520px) { .tpr-prog-grid { grid-template-columns: 1fr; } }

        .tpr-prog-card {
          border: 1.5px solid #e2e8f0;
          border-radius: 18px;
          background: #ffffff;
          overflow: hidden;
          transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }
        .tpr-prog-card.full { border-color: #86efac; }
        .tpr-prog-card.locked { border-color: #fecdd3; background: #fffafa; }
        body.fest-dark .tpr-prog-card { background: #0f172a; border-color: #334155; }

        .tpr-prog-head {
          padding: 12px 14px;
          background: #f8fafc;
          border-bottom: 1px solid #e2e8f0;
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 8px;
        }
        .tpr-prog-card.full .tpr-prog-head { background: #f0fdf4; border-color: #bbf7d0; }
        body.fest-dark .tpr-prog-head { background: rgba(30, 41, 59, 0.72) !important; border-color: #334155 !important; }

        .tpr-prog-name {
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 14.5px;
          font-weight: 900;
          line-height: 1.25;
          margin-top: 4px;
        }

        .tpr-slots-body { padding: 11px 13px 13px; display: flex; flex-direction: column; gap: 9px; }
        .tpr-slot {
          padding: 9px 10px;
          border-radius: 13px;
          border: 1.5px solid #e2e8f0;
          background: #f8fafc;
          transition: border-color 0.15s ease, background 0.15s ease;
        }
        .tpr-slot.filled { border-color: #86efac; background: #f0fdf4; }
        .tpr-slot.err { border-color: #ef4444; background: #fef2f2; }
        body.fest-dark .tpr-slot { background: #1e293b; border-color: #334155; }
        body.fest-dark .tpr-slot.filled { background: rgba(22, 163, 74, 0.16); border-color: #22c55e; }
        body.fest-dark .tpr-slot.err { background: rgba(185, 28, 28, 0.24); border-color: #f87171; }

        .tpr-slot-row { display: flex; align-items: center; gap: 7px; }
        .tpr-slot-tag {
          font-size: 10px;
          font-weight: 900;
          text-transform: uppercase;
          color: #64748b;
          min-width: 52px;
          flex-shrink: 0;
        }
        .tpr-slot-inp {
          flex: 1;
          min-width: 0;
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 9px !important;
          padding: 6.5px 9px !important;
          font-size: 12.5px !important;
          font-weight: 800 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          outline: none;
        }
        .tpr-slot-inp:focus {
          border-color: #4f46e5 !important;
          box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.15) !important;
        }
        body.fest-dark .tpr-slot-inp { background: #0f172a !important; border-color: #475569 !important; color: #f8fafc !important; }

        .tpr-slot-preview {
          margin-top: 6px;
          font-size: 11.5px;
          font-weight: 800;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          min-height: 18px;
        }

        .tpr-err-bar-wrap {
          width: 100%;
          height: 3px;
          border-radius: 999px;
          background: rgba(239, 68, 68, 0.2);
          overflow: hidden;
          margin-top: 4px;
        }
        .tpr-err-bar-fill {
          height: 100%;
          width: 100%;
          background: #dc2626;
          animation: tprShrink4s ${ERROR_HOLD_MS}ms linear forwards;
        }
        @keyframes tprShrink4s {
          from { width: 100%; }
          to { width: 0%; }
        }

        .tpr-avatar {
          width: 38px; height: 38px; border-radius: 11px; object-fit: cover;
          border: 1.5px solid #86efac; flex-shrink: 0; background: #ffffff;
        }
        .tpr-avatar-sm {
          width: 30px; height: 30px; border-radius: 9px; object-fit: cover;
          border: 1.5px solid #cbd5e1; flex-shrink: 0; background: #ffffff;
        }
        .tpr-avatar-init {
          width: 38px; height: 38px; border-radius: 11px; background: #e0e7ff; color: #3730a3;
          display: inline-flex; align-items: center; justify-content: center;
          font-size: 12px; font-weight: 900; flex-shrink: 0;
        }
        .tpr-avatar-init.sm { width: 30px; height: 30px; border-radius: 9px; font-size: 10.5px; }
        body.fest-dark .tpr-avatar-init { background: #312e81; color: #e0e7ff; }

        .tpr-stu-panel {
          position: sticky;
          top: 76px;
          max-height: calc(100vh - 96px);
          display: flex;
          flex-direction: column;
          border: 1.5px solid #e2e8f0;
          border-radius: 20px;
          background: #f8fafc;
          overflow: hidden;
        }
        body.fest-dark .tpr-stu-panel { background: #0f172a; border-color: #334155; }
        .tpr-stu-panel-head { padding: 13px 14px 10px; background: #ffffff; border-bottom: 1px solid #e2e8f0; }
        body.fest-dark .tpr-stu-panel-head { background: #1e293b; border-color: #334155; }

        .tpr-stu-list {
          padding: 11px 12px 14px;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 10px;
          flex: 1;
          overscroll-behavior: contain;
        }

        .tpr-stu-card {
          padding: 11px 12px;
          border-radius: 16px;
          border: 1.5px solid #fca5a5;
          border-left: 5px solid #dc2626;
          background: #fff7f7;
          cursor: pointer;
          transition: transform 0.12s ease, box-shadow 0.12s ease;
        }
        .tpr-stu-card:hover { transform: translateY(-1px); box-shadow: 0 6px 16px -8px rgba(15, 23, 42, 0.22); }
        .tpr-stu-card.ok { border-color: #86efac; border-left-color: #16a34a; background: #f0fdf4; }
        .tpr-stu-card.maxed { border-color: #fcd34d; border-left-color: #d97706; background: #fffbeb; }
        body.fest-dark .tpr-stu-card { background: rgba(153, 27, 27, 0.22); border-color: rgba(248, 113, 113, 0.45); border-left-color: #ef4444; }
        body.fest-dark .tpr-stu-card.ok { background: rgba(22, 163, 74, 0.18); border-color: rgba(74, 222, 128, 0.45); border-left-color: #22c55e; }
        body.fest-dark .tpr-stu-card.maxed { background: rgba(217, 119, 6, 0.22); border-color: rgba(251, 191, 36, 0.45); border-left-color: #f59e0b; }

        .tpr-stu-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
        .tpr-stu-pills { display: flex; flex-wrap: wrap; gap: 6px; }
        .tpr-cnt-pill {
          display: inline-flex; align-items: center; gap: 4px;
          padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 800;
          border: 1px solid #fecaca; background: #fee2e2; color: #b91c1c; white-space: nowrap;
        }
        .tpr-cnt-pill.ok { background: #dcfce7; border-color: #86efac; color: #166534; }
        .tpr-cnt-pill.max { background: #fef3c7; border-color: #f59e0b; color: #92400e; }
        .tpr-cnt-pill.grp { background: #f3e8ff; border-color: #d8b4fe; color: #6b21a8; }

        .tpr-badge {
          display: inline-flex; align-items: center; gap: 3px;
          padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 800; white-space: nowrap;
        }
        .tpr-b-blue { background: #dbeafe; color: #1d4ed8; }
        .tpr-b-green { background: #dcfce7; color: #166534; }
        .tpr-b-teal { background: #ccfbf1; color: #0f766e; }
        .tpr-b-amber { background: #fef3c7; color: #92400e; }
        .tpr-b-red { background: #fee2e2; color: #b91c1c; }
        .tpr-b-purple { background: #f3e8ff; color: #6b21a8; }
        .tpr-b-slate { background: #e2e8f0; color: #334155; }
        body.fest-dark .tpr-b-slate { background: #1e293b; color: #cbd5e1; }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 3. GUARANTEED-VISIBLE FLOATING ALERT BANNER & MODALS
  // =========================================================
  function getOverlayHost() {
    return document.getElementById('tprStudioRoot') || document.body;
  }

  function showFloatingAlertBanner(title, message, tone = 'error', durationMs = 4500) {
    document.getElementById('tprFloatingAlert')?.remove();
    clearTimeout(toastBannerTimer);

    const isWarn = tone === 'warn';
    const isOk = tone === 'ok';
    const bg = isOk
      ? 'linear-gradient(135deg,#059669,#047857)'
      : (isWarn ? 'linear-gradient(135deg,#d97706,#b45309)' : 'linear-gradient(135deg,#dc2626,#b91c1c)');
    const icon = isOk ? '✅' : (isWarn ? '⚠️' : '🚨');

    const bar = document.createElement('div');
    bar.id = 'tprFloatingAlert';
    bar.setAttribute('style', [
      'position:fixed !important',
      'top:18px !important',
      'left:50% !important',
      'transform:translateX(-50%) !important',
      'z-index:2147483647 !important',
      'display:flex !important',
      'align-items:center !important',
      'gap:12px !important',
      'max-width:min(540px,92vw) !important',
      'padding:13px 18px !important',
      'border-radius:16px !important',
      `background:${bg} !important`,
      'color:#ffffff !important',
      'box-shadow:0 20px 50px rgba(0,0,0,0.42) !important',
      'border:1.5px solid rgba(255,255,255,0.28) !important',
      'font-family:"Plus Jakarta Sans",system-ui,sans-serif !important',
      'visibility:visible !important',
      'opacity:1 !important'
    ].join(';'));

    bar.innerHTML = `
      <span style="font-size:24px;line-height:1;flex-shrink:0;">${icon}</span>
      <div style="flex:1;min-width:0;">
        <div style="font-size:13.5px;font-weight:900;color:#ffffff !important;-webkit-text-fill-color:#ffffff !important;line-height:1.25;">${esc(title)}</div>
        <div style="font-size:12px;font-weight:600;color:rgba(255,255,255,0.95) !important;-webkit-text-fill-color:rgba(255,255,255,0.95) !important;margin-top:2px;line-height:1.35;">${esc(message)}</div>
      </div>
      <button type="button" id="tprFloatingAlertClose"
        style="border:none !important;background:rgba(255,255,255,0.22) !important;color:#ffffff !important;-webkit-text-fill-color:#ffffff !important;width:28px;height:28px;border-radius:999px;font-weight:900;cursor:pointer;flex-shrink:0;">✕</button>
    `;

    getOverlayHost().appendChild(bar);
    const closeBtn = document.getElementById('tprFloatingAlertClose');
    if (closeBtn) closeBtn.onclick = () => { clearTimeout(toastBannerTimer); bar.remove(); };

    if (durationMs > 0) {
      toastBannerTimer = setTimeout(() => { bar.remove(); }, durationMs);
    }
  }

  function createVisibleModalBackdrop(id) {
    document.getElementById(id)?.remove();
    const wrap = document.createElement('div');
    wrap.id = id;
    wrap.setAttribute('style', [
      'position:fixed !important',
      'top:0 !important',
      'left:0 !important',
      'right:0 !important',
      'bottom:0 !important',
      'z-index:2147483646 !important',
      'background:rgba(2,6,23,0.78) !important',
      'backdrop-filter:blur(6px) !important',
      'display:flex !important',
      'align-items:center !important',
      'justify-content:center !important',
      'padding:16px !important',
      'visibility:visible !important',
      'opacity:1 !important',
      'font-family:"Plus Jakarta Sans",system-ui,sans-serif !important'
    ].join(';'));
    return wrap;
  }

  // =========================================================
  // 4. DATA LOADER (USES SECURE RPC FOR REGISTRATIONS)
  // =========================================================
  function rebuildRegistrationIndexes() {
    st.regsByItemId = {};
    st.regsByPartId = {};
    st.registrations.forEach(r => {
      const iId = r.item_id ?? r.program_id;
      const pId = r.participant_id ?? r.student_id;
      if (iId !== undefined && iId !== null) {
        const ik = String(iId);
        if (!st.regsByItemId[ik]) st.regsByItemId[ik] = [];
        st.regsByItemId[ik].push(r);
      }
      if (pId !== undefined && pId !== null) {
        const pk = String(pId);
        if (!st.regsByPartId[pk]) st.regsByPartId[pk] = [];
        st.regsByPartId[pk].push(r);
      }
    });
  }

  function detectActiveTeamFromList(teamsList) {
    if (isLoginScreenVisible()) return null;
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
    const accessMatch = bodyText.match(/([^\n]{2,40})\s+Portal\s+Access:/i);
    if (accessMatch && accessMatch[1]) {
      const nm = accessMatch[1].trim().toLowerCase();
      const found = teamsList.find(t => String(t.name || '').trim().toLowerCase() === nm);
      if (found) return found;
    }
    return null;
  }

  async function loadAllData(silent = false) {
    if (st.loading || isLoginScreenVisible()) return;

    // Never disrupt the user mid-typing or mid-save during a silent background refresh
    if (silent && st.loaded && (savingSlots.size > 0 || isUserEditingInStudio() || Object.keys(slotClearTimers).length > 0)) {
      pendingSilentSync = true;
      return;
    }

    st.loading = true;
    pendingSilentSync = false;
    try {
      const teams = await restGet('teams?select=*&order=name.asc');
      st.teams = Array.isArray(teams) ? teams : [];
      st.teamsById = {};
      st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });

      const activeTeam = detectActiveTeamFromList(st.teams);
      if (!activeTeam) {
        st.activeTeam = null;
        return;
      }
      st.activeTeam = activeTeam;
      const pin = getActiveTeamPin();

      const [festArr, cats, items, allParts, approvals] = await Promise.all([
        restGet('fest_settings?select=*&limit=1'),
        restGet('categories?select=*&order=name.asc'),
        restGet(`items?select=*&wing=eq.${activeWing}&order=name.asc`),
        restGet('participants?select=*'),
        restGet(`team_item_approvals?select=item_id&team_id=eq.${encodeURIComponent(activeTeam.id)}`)
      ]);

      let teamRegs = [];
      try {
        const rpcRegs = await callSecureRpc('team_get_registrations', {
          p_team_id: String(activeTeam.id),
          p_pin: pin,
          p_wing: activeWing
        });
        teamRegs = Array.isArray(rpcRegs) ? rpcRegs : [];
      } catch (_) {
        const rawRegs = await restGet('registrations?select=*');
        teamRegs = Array.isArray(rawRegs) ? rawRegs : [];
      }

      st.fest = (Array.isArray(festArr) && festArr[0]) || null;
      st.categories = Array.isArray(cats) ? cats : [];
      st.items = Array.isArray(items) ? items : [];
      st.allParticipants = Array.isArray(allParts) ? allParts : [];

      st.catsById = {};
      st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
      st.itemsById = {};
      st.items.forEach(it => { st.itemsById[String(it.id)] = it; });

      st.allPartsById = {};
      st.allParticipants.forEach(p => { st.allPartsById[String(p.id)] = p; });
      st.teamParticipants = st.allParticipants
        .filter(p => String(p.team_id) === String(activeTeam.id))
        .sort(compareAdm);

      const teamPartIdSet = new Set(st.teamParticipants.map(p => String(p.id)));
      st.registrations = teamRegs.filter(r => {
        if (!r) return false;
        const iId = r.item_id ?? r.program_id;
        if (!st.itemsById[String(iId)]) return false;
        const pId = r.participant_id ?? r.student_id;
        return (pId && teamPartIdSet.has(String(pId))) || String(r.team_id || '') === String(activeTeam.id);
      });

      st.approvedItemIds = new Set(
        (Array.isArray(approvals) ? approvals : []).map(a => String(a.item_id))
      );

      rebuildRegistrationIndexes();

      st.loaded = true;
      setupRealtimeSync();
      injectStyles();
      mountAndRenderStudio();
    } catch (_) {
    } finally {
      st.loading = false;
    }
  }

  function setupRealtimeSync() {
    if (st.realtimeBound || typeof db === 'undefined' || typeof db.channel !== 'function') return;
    st.realtimeBound = true;
    try {
      db.channel('tpr-live-sync')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, () => {
          clearTimeout(window.__tprRtTimer);
          window.__tprRtTimer = setTimeout(() => loadAllData(true), 600);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'registrations' }, () => {
          // Ignore echoes of our own recent save/delete so cursor focus in the next slot is NEVER interrupted!
          if (Date.now() - lastSelfMutationAt < 2800 || savingSlots.size > 0) return;
          clearTimeout(window.__tprRtTimer);
          window.__tprRtTimer = setTimeout(() => loadAllData(true), 600);
        })
        .subscribe();
    } catch (_) {}
  }

  // =========================================================
  // 5. LIVE INDIVIDUAL STUDENT COUNTS (EXCLUDES GROUP/TEAM/GENERAL/KULLIYA)
  // =========================================================
  function computeStudentStatusMap() {
    const map = {};
    st.teamParticipants.forEach(p => {
      const pidStr = String(p.id);
      const cat = st.catsById[String(p.category_id)] || null;
      const lim = getCatLimits(cat);
      const savedRegs = (st.regsByPartId[pidStr] || []).filter(r => st.itemsById[String(r.item_id ?? r.program_id)]);

      const seenItemIds = new Set(savedRegs.map(r => String(r.item_id ?? r.program_id)));
      const effectiveItems = savedRegs.map(r => st.itemsById[String(r.item_id ?? r.program_id)]).filter(Boolean);

      Object.keys(pendingByItem).forEach(ik => {
        if (pendingByItem[ik] && pendingByItem[ik].has(pidStr) && !seenItemIds.has(ik) && st.itemsById[ik]) {
          seenItemIds.add(ik);
          effectiveItems.push(st.itemsById[ik]);
        }
      });

      let stageCnt = 0;
      let nonStageCnt = 0;
      let sportsCnt = 0;
      let groupCnt = 0;

      effectiveItems.forEach(it => {
        if (isExcludedFromIndividualCount(it)) {
          groupCnt++;
          return;
        }
        if (isSports) sportsCnt++;
        else if (isNonStageItem(it)) nonStageCnt++;
        else stageCnt++;
      });

      const total = isSports ? sportsCnt : (stageCnt + nonStageCnt);
      const stageMaxed = !isSports && stageCnt >= lim.maxStage;
      const nonStageMaxed = !isSports && nonStageCnt >= lim.maxNonStage;
      const sportsMaxed = isSports && sportsCnt >= lim.maxSports;
      const totalMaxed = lim.maxTotal > 0 && total >= lim.maxTotal;
      const anyMaxed = isSports
        ? (sportsMaxed || totalMaxed)
        : ((stageMaxed && nonStageMaxed) || totalMaxed);

      let incomplete = false;
      if (isSports) {
        incomplete = lim.minSports > 0 ? sportsCnt < lim.minSports : sportsCnt === 0;
      } else {
        const hasMin = lim.minStage > 0 || lim.minNonStage > 0;
        incomplete = hasMin
          ? (stageCnt < lim.minStage || nonStageCnt < lim.minNonStage)
          : (total === 0);
      }

      map[pidStr] = {
        p, cat, lim,
        regs: savedRegs,
        stageCnt, nonStageCnt, sportsCnt, groupCnt, total,
        stageMaxed, nonStageMaxed, sportsMaxed, totalMaxed, anyMaxed, incomplete
      };
    });
    return map;
  }

  function lookupAnyStudentByAdmNo(raw) {
    const clean = String(raw || '').trim().replace(/^#/, '');
    if (!clean) return null;
    const lower = clean.toLowerCase();
    const compact = normCompact(clean);
    const numOnly = clean.replace(/^0+/, '') || '0';
    const isNum = /^\d+$/.test(clean);

    return (
      st.allParticipants.find(p => {
        const a = String(p.admission_no || '').trim().toLowerCase();
        const c = String(p.chest_no || '').trim().toLowerCase();
        return (a && a === lower) || (c && c === lower);
      }) ||
      (isNum && st.allParticipants.find(p => {
        const a = String(p.admission_no || '').trim();
        const c = String(p.chest_no || '').trim();
        return (/^\d+$/.test(a) && (a.replace(/^0+/, '') || '0') === numOnly) ||
               (/^\d+$/.test(c) && (c.replace(/^0+/, '') || '0') === numOnly);
      })) ||
      (compact.length >= 2 && st.allParticipants.find(p =>
        normCompact(p.admission_no) === compact || normCompact(p.chest_no) === compact
      )) ||
      null
    );
  }

  function hasLongerAdmPrefixMatch(raw) {
    const clean = String(raw || '').trim().replace(/^#/, '').toLowerCase();
    if (!clean) return false;
    return st.allParticipants.some(p => {
      const a = String(p.admission_no || '').trim().toLowerCase();
      const c = String(p.chest_no || '').trim().toLowerCase();
      return (a.length > clean.length && a.startsWith(clean)) ||
             (c.length > clean.length && c.startsWith(clean));
    });
  }

  function isStudentInOtherTypedSlot(itemId, currentSlotKey, studentId) {
    const prefix = `${itemId}__`;
    for (const [k, v] of Object.entries(slotDraftText)) {
      if (k === currentSlotKey || !k.startsWith(prefix)) continue;
      if (!String(v || '').trim()) continue;
      const otherStu = lookupAnyStudentByAdmNo(v);
      if (otherStu && String(otherStu.id) === String(studentId)) return true;
    }
    return false;
  }

  function validateCandidateForProgram(rawAdm, item, stuStatusMap, currentSlotKey = '') {
    const clean = String(rawAdm || '').trim();
    if (!clean) return { ok: false, code: 'empty' };

    const stu = lookupAnyStudentByAdmNo(clean);
    if (!stu) {
      return {
        ok: false,
        code: 'not_found',
        title: 'Admission No. Not Found!',
        shortText: `❌ Adm No. "${clean}" not found`,
        message: `No student found with Admission No. "${clean}".`
      };
    }

    const stuTeam = st.teamsById[String(stu.team_id)] || null;
    const stuCat = st.catsById[String(stu.category_id)] || null;

    if (String(stu.team_id) !== String(st.activeTeam.id)) {
      return {
        ok: false,
        code: 'wrong_team',
        stu,
        title: 'Wrong Team Student!',
        shortText: `🚨 Wrong Team! ${stu.name} (${stuTeam ? stuTeam.name : 'Other Team'})`,
        message: `"${stu.name}" (#${getAdmNo(stu)}) does not belong to ${st.activeTeam.name} (Student is in ${stuTeam ? stuTeam.name : 'another team'}).`
      };
    }

    const catRule = getItemCategoryRule(item);
    const stuCatId = String(stu.category_id || '');
    const stuCatName = stuCat ? stuCat.name : 'Unknown';

    if (catRule.mode === 'restricted_list') {
      if (!catRule.allowedIds.includes(stuCatId)) {
        const allowedTxt = catRule.allowedNames.join(', ');
        return {
          ok: false,
          code: 'wrong_category',
          stu,
          title: 'Category Not Eligible!',
          shortText: `🚨 Wrong Category! ${stu.name} (${stuCatName}) • Allowed: ${allowedTxt}`,
          message: `"${stu.name}" (#${getAdmNo(stu)}) belongs to ${stuCatName}. "${item.name}" is only open to: ${allowedTxt}.`
        };
      }
    } else if (catRule.mode === 'single') {
      if (!catRule.allowedIds.includes(stuCatId)) {
        const reqTxt = catRule.allowedNames[0] || 'Required Category';
        return {
          ok: false,
          code: 'wrong_category',
          stu,
          title: 'Wrong Category!',
          shortText: `🚨 Wrong Category! ${stu.name} (${stuCatName}) • Required: ${reqTxt}`,
          message: `"${stu.name}" (#${getAdmNo(stu)}) belongs to ${stuCatName}. "${item.name}" requires ${reqTxt} category.`
        };
      }
    }

    const progRegs = st.regsByItemId[String(item.id)] || [];
    const inSaved = progRegs.some(r => String(r.participant_id ?? r.student_id) === String(stu.id));
    const inPending = Boolean(pendingByItem[String(item.id)] && pendingByItem[String(item.id)].has(String(stu.id)));
    const inOtherSlot = currentSlotKey && isStudentInOtherTypedSlot(String(item.id), currentSlotKey, stu.id);

    if (inSaved || inPending || inOtherSlot) {
      return {
        ok: false,
        code: 'duplicate',
        stu,
        title: 'Duplicate Student!',
        shortText: `🚨 Duplicate! ${stu.name} is already registered in this program`,
        message: `"${stu.name}" (#${getAdmNo(stu)}) is already registered in "${item.name}".`
      };
    }

    if (!isExcludedFromIndividualCount(item)) {
      const sInfo = stuStatusMap[String(stu.id)];
      if (sInfo) {
        const lim = sInfo.lim;
        if (isSports && sInfo.sportsCnt >= lim.maxSports) {
          return {
            ok: false,
            code: 'limit_reached',
            stu,
            title: 'Sports Limit Reached!',
            shortText: `🚨 Limit Reached! ${stu.name} — Sports ${sInfo.sportsCnt}/${lim.maxSports} full`,
            message: `"${stu.name}" (#${getAdmNo(stu)}) has already reached the maximum Individual Sports limit (${sInfo.sportsCnt}/${lim.maxSports}).`
          };
        }
        if (!isSports) {
          if (isNonStageItem(item) && sInfo.nonStageCnt >= lim.maxNonStage) {
            return {
              ok: false,
              code: 'limit_reached',
              stu,
              title: 'Non-Stage Limit Reached!',
              shortText: `🚨 Limit Reached! ${stu.name} — Non-Stage ${sInfo.nonStageCnt}/${lim.maxNonStage} full`,
              message: `"${stu.name}" (#${getAdmNo(stu)}) has already reached the maximum Individual Non-Stage limit (${sInfo.nonStageCnt}/${lim.maxNonStage}).`
            };
          }
          if (!isNonStageItem(item) && sInfo.stageCnt >= lim.maxStage) {
            return {
              ok: false,
              code: 'limit_reached',
              stu,
              title: 'Stage Limit Reached!',
              shortText: `🚨 Limit Reached! ${stu.name} — Stage ${sInfo.stageCnt}/${lim.maxStage} full`,
              message: `"${stu.name}" (#${getAdmNo(stu)}) has already reached the maximum Individual Stage limit (${sInfo.stageCnt}/${lim.maxStage}).`
            };
          }
        }
        if (lim.maxTotal > 0 && sInfo.total >= lim.maxTotal) {
          return {
            ok: false,
            code: 'limit_reached',
            stu,
            title: 'Total Program Limit Reached!',
            shortText: `🚨 Limit Reached! ${stu.name} — Total ${sInfo.total}/${lim.maxTotal} full`,
            message: `"${stu.name}" (#${getAdmNo(stu)}) has already reached the maximum Individual programs (${sInfo.total}/${lim.maxTotal}).`
          };
        }
      }
    }

    return { ok: true, stu, stuTeam, stuCat };
  }

  function clearSlotErrorState(slotKey, itemId, focusInput = false) {
    if (slotClearTimers[slotKey]) {
      clearTimeout(slotClearTimers[slotKey]);
      delete slotClearTimers[slotKey];
    }
    delete slotDraftText[slotKey];
    const inpEl = document.querySelector(`[data-tpr-adm-inp="${itemId}"][data-tpr-slot-key="${slotKey}"]`);
    if (inpEl) {
      inpEl.value = '';
      if (focusInput) inpEl.focus();
    }
    const prevEl = document.getElementById(`tprPrev_${slotKey}`);
    if (prevEl) prevEl.innerHTML = '';
    const boxEl = document.getElementById(`tprSlotBox_${slotKey}`);
    if (boxEl) boxEl.classList.remove('err');
  }

  function displayTimedSlotError(slotKey, itemId, check, showTopBanner = true) {
    if (slotClearTimers[slotKey]) {
      clearTimeout(slotClearTimers[slotKey]);
      delete slotClearTimers[slotKey];
    }

    const prevEl = document.getElementById(`tprPrev_${slotKey}`);
    const boxEl = document.getElementById(`tprSlotBox_${slotKey}`);
    if (boxEl) boxEl.classList.add('err');

    if (prevEl) {
      prevEl.innerHTML = `
        <span style="color:#dc2626;flex:1;line-height:1.3;">${esc(check.shortText || check.message)}</span>
        <button type="button" class="tpr-btn danger mini" data-tpr-clr-err="${esc(slotKey)}" title="Clear now (or Delete key)">✕ Clear</button>
        <div class="tpr-err-bar-wrap"><div class="tpr-err-bar-fill"></div></div>
      `;
      const clrBtn = prevEl.querySelector(`[data-tpr-clr-err="${slotKey}"]`);
      if (clrBtn) {
        clrBtn.onmousedown = e => e.preventDefault();
        clrBtn.onclick = () => clearSlotErrorState(slotKey, itemId, true);
      }
    }

    if (showTopBanner) {
      showFloatingAlertBanner(check.title, check.message, 'error', ERROR_HOLD_MS + 400);
    }

    const snapshotVal = String(slotDraftText[slotKey] || '').trim();
    slotClearTimers[slotKey] = setTimeout(() => {
      delete slotClearTimers[slotKey];
      if (String(slotDraftText[slotKey] || '').trim() === snapshotVal) {
        clearSlotErrorState(slotKey, itemId, false);
      }
    }, ERROR_HOLD_MS);
  }

  // =========================================================
  // 6. SECURE RPC REGISTRATION ACTIONS (ADD / REMOVE / UPDATE TOPIC)
  // =========================================================
  async function registerSlotParticipant(itemId, slotKey, rawAdm, songTopic, opts = {}) {
    const clean = String(rawAdm || '').trim();
    if (!clean) return;
    if (savingSlots.has(slotKey)) return;

    const item = st.itemsById[String(itemId)];
    if (!item || !st.activeTeam) return;

    if (isProgramRegistrationLocked(item)) {
      showFloatingAlertBanner('Registration Locked!', `"${item.name}" is locked by Admin.`, 'error', 4000);
      return;
    }

    const stuStatusMap = computeStudentStatusMap();
    const check = validateCandidateForProgram(clean, item, stuStatusMap, slotKey);
    if (!check.ok) {
      if (check.code !== 'empty') {
        displayTimedSlotError(slotKey, itemId, check, true);
      }
      return;
    }

    if (slotClearTimers[slotKey]) {
      clearTimeout(slotClearTimers[slotKey]);
      delete slotClearTimers[slotKey];
    }

    const stu = check.stu;
    const ik = String(item.id);
    savingSlots.add(slotKey);
    if (!pendingByItem[ik]) pendingByItem[ik] = new Set();
    pendingByItem[ik].add(String(stu.id));
    lastSelfMutationAt = Date.now();

    const prevEl = document.getElementById(`tprPrev_${slotKey}`);
    if (prevEl) prevEl.innerHTML = `<span style="color:#4f46e5;">⏳ Saving ${esc(stu.name)}...</span>`;

    try {
      const insertedRow = await callSecureRpc('team_add_registration', {
        p_team_id: String(st.activeTeam.id),
        p_pin: getActiveTeamPin(),
        p_item_id: String(item.id),
        p_participant_id: String(stu.id),
        p_wing: activeWing,
        p_item_title: String(songTopic || '').trim()
      });

      lastSelfMutationAt = Date.now();
      delete slotDraftText[slotKey];

      const row = (insertedRow && typeof insertedRow === 'object')
        ? insertedRow
        : { id: 'tmp_' + Date.now(), item_id: item.id, participant_id: stu.id, team_id: st.activeTeam.id, wing: activeWing, item_title: String(songTopic || '').trim() };

      if (!row.item_id) row.item_id = item.id;
      if (!row.participant_id) row.participant_id = stu.id;
      if (!row.team_id) row.team_id = st.activeTeam.id;
      if (!row.registered_at && !row.created_at) row.registered_at = new Date().toISOString();

      const alreadyInLocal = st.registrations.some(r =>
        String(r.item_id ?? r.program_id) === String(item.id) &&
        String(r.participant_id ?? r.student_id) === String(stu.id)
      );
      if (!alreadyInLocal) {
        st.registrations.push(row);
      }
      rebuildRegistrationIndexes();

      const updatedMap = computeStudentStatusMap();
      const updatedStu = updatedMap[String(stu.id)];

      // Determine exact target input to keep focused seamlessly:
      // If user is ALREADY focused in another input (e.g. already clicked Slot 2 or next program),
      // keep THEIR current input & caret intact; otherwise move smoothly to nextFocusSlotKey!
      const curActive = document.activeElement;
      const userMovedElsewhere = Boolean(
        curActive &&
        curActive.closest &&
        curActive.closest('#tprStudioRoot') &&
        curActive.dataset &&
        curActive.dataset.tprSlotKey &&
        curActive.dataset.tprSlotKey !== slotKey
      );

      mountAndRenderStudio({
        preferredSlotKey: userMovedElsewhere ? curActive.dataset.tprSlotKey : (opts.nextFocusSlotKey || '')
      });

      if (updatedStu && !isExcludedFromIndividualCount(item)) {
        const hitStage = !isSports && !isNonStageItem(item) && updatedStu.stageCnt >= updatedStu.lim.maxStage;
        const hitNS = !isSports && isNonStageItem(item) && updatedStu.nonStageCnt >= updatedStu.lim.maxNonStage;
        const hitSports = isSports && updatedStu.sportsCnt >= updatedStu.lim.maxSports;
        const hitTot = updatedStu.lim.maxTotal > 0 && updatedStu.total >= updatedStu.lim.maxTotal;

        if (hitStage || hitNS || hitSports || hitTot) {
          const limTxt = hitSports
            ? `Sports ${updatedStu.sportsCnt}/${updatedStu.lim.maxSports}`
            : (hitNS
                ? `Non-Stage ${updatedStu.nonStageCnt}/${updatedStu.lim.maxNonStage}`
                : (hitStage
                    ? `Stage ${updatedStu.stageCnt}/${updatedStu.lim.maxStage}`
                    : `Total ${updatedStu.total}/${updatedStu.lim.maxTotal}`));
          showFloatingAlertBanner(
            `⚠️ Limit Reached — ${stu.name} (#${getAdmNo(stu)})`,
            `Saved! This student has now reached their Individual ${limTxt} limit.`,
            'warn',
            4200
          );
        } else {
          notify(`✅ ${stu.name} (#${getAdmNo(stu)}) saved to ${item.name}!`);
        }
      } else {
        notify(`✅ ${stu.name} (#${getAdmNo(stu)}) saved to ${item.name}!`);
      }
    } catch (err) {
      const errMsg = (err && err.message) || 'Unknown save error';
      displayTimedSlotError(slotKey, itemId, {
        title: 'Save Failed!',
        shortText: `❌ Save Error: ${errMsg}`,
        message: errMsg
      }, true);
    } finally {
      savingSlots.delete(slotKey);
      if (pendingByItem[ik]) pendingByItem[ik].delete(String(stu.id));
    }
  }

  async function removeRegistrationRecord(regId, itemName, stuName) {
    if (!confirm(`Remove "${stuName}" from "${itemName}"?`)) return;
    lastSelfMutationAt = Date.now();
    try {
      await callSecureRpc('team_remove_registration', {
        p_team_id: String(st.activeTeam.id),
        p_pin: getActiveTeamPin(),
        p_reg_id: String(regId)
      });
      lastSelfMutationAt = Date.now();
      st.registrations = st.registrations.filter(r => String(r.id) !== String(regId));
      rebuildRegistrationIndexes();
      mountAndRenderStudio();
      notify(`✅ Removed ${stuName} from ${itemName}.`);
    } catch (err) {
      showFloatingAlertBanner('Remove Failed', err.message || 'Could not remove registration.', 'error', 4000);
    }
  }

  async function updateRegistrationTopic(regId, topicVal) {
    lastSelfMutationAt = Date.now();
    try {
      await callSecureRpc('team_update_registration_topic', {
        p_team_id: String(st.activeTeam.id),
        p_pin: getActiveTeamPin(),
        p_reg_id: String(regId),
        p_item_title: String(topicVal || '').trim()
      });
      lastSelfMutationAt = Date.now();
      const r = st.registrations.find(x => String(x.id) === String(regId));
      if (r) r.item_title = String(topicVal || '').trim();
      notify('✅ Song/Topic updated!');
    } catch (err) {
      showFloatingAlertBanner('Update Failed', err.message || 'Could not save topic.', 'error', 4000);
    }
  }

  // =========================================================
  // 7. EXPORTS & SHARING (PDF, EXCEL, EMAIL, WHATSAPP)
  // =========================================================
  function getExportProgramList() {
    return st.items
      .map(it => {
        const regs = (st.regsByItemId[String(it.id)] || []).map(r => {
          const p = st.allPartsById[String(r.participant_id ?? r.student_id)] || null;
          return { reg: r, p };
        });
        return {
          item: it,
          cat: st.catsById[String(it.category_id)] || null,
          regs
        };
      })
      .filter(x => x.regs.length > 0);
  }

  function exportTeamRegistrationsPDF() {
    const list = getExportProgramList();
    if (!list.length) {
      showFloatingAlertBanner('No Registrations Yet', 'Please register at least one participant before downloading PDF.', 'warn', 3500);
      return;
    }

    const brand = getFestBrandInfo();
    const stuMap = computeStudentStatusMap();
    const accent = isSports ? '#065f46' : '#312e81';
    const w = window.open('', '_blank');
    if (!w) { showFloatingAlertBanner('Pop-up Blocked', 'Please allow pop-ups to print / save PDF.', 'warn', 4000); return; }

    w.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>${esc(st.activeTeam.name)} — ${activeWing} Program Registrations</title>
        <style>
          @page { size: A4 portrait; margin: 11mm; }
          body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; }
          .hdr { text-align: center; border-bottom: 2px solid ${accent}; padding-bottom: 10px; margin-bottom: 14px; }
          .hdr img { height: 52px; max-width: 140px; object-fit: contain; margin: 0 auto 5px; display: block; }
          .hdr h1 { margin: 0; font-size: 18px; color: ${accent}; text-transform: uppercase; }
          .hdr .tm { font-size: 14px; font-weight: 900; margin-top: 4px; color: #0f172a; }
          .hdr .sub { font-size: 10.5px; color: #475569; margin-top: 3px; }
          h2 { font-size: 13.5px; color: ${accent}; margin: 16px 0 6px; text-transform: uppercase; }
          table { width: 100%; border-collapse: collapse; font-size: 10.8px; margin-bottom: 12px; }
          th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; vertical-align: middle; }
          th { background: #f1f5f9; font-size: 9.5px; text-transform: uppercase; }
          td.num, th.num { text-align: center; }
          .ph { width: 26px; height: 26px; border-radius: 5px; object-fit: cover; vertical-align: middle; margin-right: 6px; }
        </style>
      </head>
      <body>
        <div class="hdr">
          ${brand.logo ? `<img src="${esc(brand.logo)}" alt="Logo" />` : ''}
          <h1>${esc(brand.name)} — ${activeWing} Program Registrations</h1>
          <div class="tm">TEAM: ${esc(st.activeTeam.name)}${st.activeTeam.code ? ' (' + esc(st.activeTeam.code) + ')' : ''}</div>
          <div class="sub">Programs Filled: ${list.length} • Total Entries: ${st.registrations.length} • Printed: ${new Date().toLocaleString('en-IN')}</div>
        </div>

        <h2>1. Program-Wise Participants List</h2>
        <table>
          <thead>
            <tr>
              <th style="width:6%;">#</th>
              <th style="width:10%;">Code</th>
              <th style="width:26%;">Program &amp; Category</th>
              <th style="width:12%;">Stage</th>
              <th style="width:46%;">Registered Students (Adm No &amp; Name)</th>
            </tr>
          </thead>
          <tbody>
            ${list.map((pg, idx) => `
              <tr>
                <td class="num">${idx + 1}</td>
                <td><strong>${esc(pg.item.item_code || '—')}</strong></td>
                <td>
                  <strong>${esc(pg.item.name)}</strong><br/>
                  <span style="font-size:9.5px;color:#475569;">${esc(pg.cat ? pg.cat.name : '')} • ${esc(getItemType(pg.item))}</span>
                </td>
                <td>${esc(pg.item.stage_type || 'Stage')}</td>
                <td>
                  ${pg.regs.map((x, sIdx) => {
                    const ph = x.p ? getStudentPhoto(x.p) : '';
                    const nm = x.p ? `#${getAdmNo(x.p)} ${x.p.name}${getStudentClass(x.p) ? ' (' + getStudentClass(x.p) + ')' : ''}` : '—';
                    const tp = x.reg.item_title ? ` — <em>${esc(x.reg.item_title)}</em>` : '';
                    return `<div style="margin:2px 0;">${ph ? `<img class="ph" src="${esc(ph)}" />` : ''}<strong>${sIdx + 1}.</strong> ${esc(nm)}${tp}</div>`;
                  }).join('')}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <h2>2. Student-Wise Summary (Individual Counts + Group/General)</h2>
        <table>
          <thead>
            <tr>
              <th>Adm No</th>
              <th>Student Name</th>
              <th>Category</th>
              ${isSports ? '<th class="num">Ind. Sports</th>' : '<th class="num">Ind. Stage</th><th class="num">Ind. NS</th>'}
              <th class="num">Ind. Total</th>
              <th class="num">Grp / Gen</th>
              <th>Registered Programs</th>
            </tr>
          </thead>
          <tbody>
            ${st.teamParticipants.map(p => {
              const s = stuMap[String(p.id)];
              const progs = s.regs.map(r => {
                const it = st.itemsById[String(r.item_id ?? r.program_id)];
                return it ? `${it.item_code ? '[' + it.item_code + '] ' : ''}${it.name}` : '';
              }).filter(Boolean).join(', ');
              return `
                <tr>
                  <td><strong>#${esc(getAdmNo(p))}</strong></td>
                  <td><strong>${esc(p.name)}</strong></td>
                  <td>${esc(s.cat ? s.cat.name : '—')}</td>
                  ${isSports
                    ? `<td class="num">${s.sportsCnt}/${s.lim.maxSports}</td>`
                    : `<td class="num">${s.stageCnt}/${s.lim.maxStage}</td><td class="num">${s.nonStageCnt}/${s.lim.maxNonStage}</td>`
                  }
                  <td class="num"><strong>${s.total}</strong></td>
                  <td class="num">${s.groupCnt}</td>
                  <td style="font-size:10px;">${esc(progs || '—')}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
        <script>window.onload=function(){setTimeout(function(){window.print();},350);}<\/script>
      </body>
      </html>
    `);
    w.document.close();
  }

  async function exportTeamRegistrationsExcel() {
    const list = getExportProgramList();
    if (!list.length) {
      showFloatingAlertBanner('No Registrations Yet', 'Please register at least one participant before downloading Excel.', 'warn', 3500);
      return;
    }
    try {
      const XLSX = await ensureSheetJS();
      const stuMap = computeStudentStatusMap();

      const progRows = [];
      let sl = 0;
      list.forEach(pg => {
        pg.regs.forEach((x, slotIdx) => {
          sl++;
          progRows.push({
            'Sl.No': sl,
            'Team': st.activeTeam.name,
            'Program Code': pg.item.item_code || '',
            'Program Name': pg.item.name,
            'Category': pg.cat ? pg.cat.name : '',
            'Type': getItemType(pg.item),
            'Stage / Non-Stage': pg.item.stage_type || 'Stage',
            'Slot': slotIdx + 1,
            'Admission No': x.p ? getAdmNo(x.p) : '',
            'Student Name': x.p ? x.p.name : '',
            'Class': x.p ? getStudentClass(x.p) : '',
            'Song / Topic': x.reg.item_title || ''
          });
        });
      });

      const stuRows = st.teamParticipants.map((p, i) => {
        const s = stuMap[String(p.id)];
        const obj = {
          'Sl.No': i + 1,
          'Admission No': getAdmNo(p),
          'Student Name': p.name || '',
          'Category': s.cat ? s.cat.name : '',
          'Class': getStudentClass(p)
        };
        if (isSports) {
          obj['Individual Sports'] = `${s.sportsCnt}/${s.lim.maxSports}`;
        } else {
          obj['Individual Stage'] = `${s.stageCnt}/${s.lim.maxStage}`;
          obj['Individual Non-Stage'] = `${s.nonStageCnt}/${s.lim.maxNonStage}`;
        }
        obj['Individual Total'] = s.total;
        obj['Group / General'] = s.groupCnt;
        obj['Registered Programs'] = s.regs.map(r => {
          const it = st.itemsById[String(r.item_id ?? r.program_id)];
          return it ? `${it.item_code ? '[' + it.item_code + '] ' : ''}${it.name}` : '';
        }).filter(Boolean).join(', ');
        return obj;
      });

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(progRows), 'Program_Wise_List');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stuRows), 'Student_Wise_Summary');
      const safeTeam = String(st.activeTeam.code || st.activeTeam.name).replace(/[^a-zA-Z0-9_-]/g, '_');
      XLSX.writeFile(wb, `${safeTeam}_${activeWing}_Registrations_${new Date().toISOString().slice(0, 10)}.xlsx`);
      showFloatingAlertBanner('Excel Downloaded!', 'Program-Wise & Student-Wise sheets saved.', 'ok', 3000);
    } catch (err) {
      showFloatingAlertBanner('Excel Error', err.message, 'error', 4000);
    }
  }

  function buildTeamShareText(forWhatsApp = true) {
    const list = getExportProgramList();
    const brand = getFestBrandInfo();
    const b = s => (forWhatsApp ? `*${s}*` : s);

    const lines = [
      `📋 ${b(`${brand.name.toUpperCase()} — ${activeWing.toUpperCase()} REGISTRATIONS`)}`,
      `🚩 Team: ${b(st.activeTeam.name)}${st.activeTeam.code ? ` (${st.activeTeam.code})` : ''}`,
      `Programs: ${list.length} | Total Entries: ${st.registrations.length}`,
      '────────────────────'
    ];

    list.forEach((pg, idx) => {
      const code = pg.item.item_code ? `[${pg.item.item_code}] ` : '';
      const cat = pg.cat ? ` (${pg.cat.name})` : '';
      lines.push('');
      lines.push(`${idx + 1}. ${b(`${code}${pg.item.name}`)}${cat}`);
      pg.regs.forEach((x, sIdx) => {
        const nm = x.p ? `#${getAdmNo(x.p)} ${x.p.name}` : '—';
        const tp = x.reg.item_title ? ` — ${x.reg.item_title}` : '';
        lines.push(`   ${sIdx + 1}) ${nm}${tp}`);
      });
    });

    return lines.join('\n');
  }

  function openTeamShareModal(mode) {
    const list = getExportProgramList();
    if (!list.length) {
      showFloatingAlertBanner('No Registrations Yet', 'Please register at least one participant before sharing.', 'warn', 3500);
      return;
    }

    const isWa = mode === 'whatsapp';
    const brand = getFestBrandInfo();
    const subject = `${brand.name} — ${st.activeTeam.name} (${activeWing} Registrations)`;
    const content = buildTeamShareText(isWa);
    const isDark = document.body.classList.contains('fest-dark');

    const wrap = createVisibleModalBackdrop('tprShareModal');
    wrap.innerHTML = `
      <div style="background:${isDark ? '#0f172a' : '#ffffff'};color:${isDark ? '#f8fafc' : '#0f172a'};width:100%;max-width:580px;max-height:90vh;display:flex;flex-direction:column;border-radius:22px;overflow:hidden;box-shadow:0 28px 68px rgba(0,0,0,0.55);border:1px solid ${isDark ? '#334155' : '#e2e8f0'};">
        <div style="padding:15px 20px;border-bottom:1px solid ${isDark ? '#1e293b' : '#e2e8f0'};display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <div>
            <h3 style="margin:0;font-size:17.5px;font-weight:900;">
              ${isWa ? '💬 Share Team Registrations on WhatsApp' : '📧 Send Team Registrations via Email'}
            </h3>
            <div style="font-size:12px;opacity:0.74;">${list.length} programs • ${st.registrations.length} entries</div>
          </div>
          <button type="button" id="tprShClose" style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>
        <div style="padding:16px 20px;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:10px;">
          ${!isWa ? `
            <input id="tprShTo" class="tpr-inp" type="email" placeholder="Recipient Email (optional)" style="width:100%;" />
            <input id="tprShSub" class="tpr-inp" type="text" value="${esc(subject)}" style="width:100%;" />
          ` : `
            <input id="tprShPhone" class="tpr-inp" type="tel" placeholder="Optional WhatsApp Number (e.g. 919876543210)" style="width:100%;" />
          `}
          <textarea id="tprShBody" class="tpr-inp" rows="12" style="width:100%;font-family:ui-monospace,monospace;font-size:12px;">${esc(content)}</textarea>
        </div>
        <div style="padding:13px 20px;border-top:1px solid ${isDark ? '#1e293b' : '#e2e8f0'};display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;">
          <button type="button" id="tprShCopy" class="tpr-btn">📋 Copy List</button>
          <div style="display:flex;gap:8px;">
            <button type="button" id="tprShCancel" class="tpr-btn">Close</button>
            <button type="button" id="tprShSend" class="tpr-btn ${isWa ? 'wa' : 'email'}">
              ${isWa ? '💬 Open WhatsApp' : '✉️ Open Email App'}
            </button>
          </div>
        </div>
      </div>
    `;
    getOverlayHost().appendChild(wrap);
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('tprShClose').onclick = () => wrap.remove();
    document.getElementById('tprShCancel').onclick = () => wrap.remove();
    document.getElementById('tprShCopy').onclick = () => {
      navigator.clipboard?.writeText(document.getElementById('tprShBody').value);
      showFloatingAlertBanner('Copied!', 'Registration list copied to clipboard.', 'ok', 2600);
    };
    document.getElementById('tprShSend').onclick = () => {
      const txt = document.getElementById('tprShBody').value;
      if (isWa) {
        const ph = (document.getElementById('tprShPhone')?.value || '').replace(/\D+/g, '');
        window.open(`${ph ? 'https://wa.me/' + ph : 'https://wa.me/'}?text=${encodeURIComponent(txt)}`, '_blank');
      } else {
        const to = document.getElementById('tprShTo')?.value.trim() || '';
        const sub = document.getElementById('tprShSub')?.value.trim() || subject;
        window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(sub)}&body=${encodeURIComponent(txt)}`;
      }
    };
  }

  function openStudentDetailPopup(sInfo) {
    const p = sInfo.p;
    const photo = getStudentPhoto(p);
    const initials = String(p.name || '?').trim().slice(0, 2).toUpperCase();
    const isDark = document.body.classList.contains('fest-dark');

    const wrap = createVisibleModalBackdrop('tprStuModal');
    wrap.innerHTML = `
      <div style="background:${isDark ? '#0f172a' : '#ffffff'};color:${isDark ? '#f8fafc' : '#0f172a'};width:100%;max-width:520px;max-height:90vh;display:flex;flex-direction:column;border-radius:22px;overflow:hidden;box-shadow:0 28px 68px rgba(0,0,0,0.55);border:1px solid ${isDark ? '#334155' : '#e2e8f0'};">
        <div style="padding:15px 20px;border-bottom:1px solid ${isDark ? '#1e293b' : '#e2e8f0'};display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <div style="display:flex;align-items:center;gap:12px;">
            ${photo
              ? `<img src="${esc(photo)}" class="tpr-avatar" style="width:52px;height:52px;" />`
              : `<span class="tpr-avatar-init" style="width:52px;height:52px;font-size:18px;">${esc(initials)}</span>`
            }
            <div>
              <div style="font-size:11.5px;font-weight:800;color:#4f46e5;">#${esc(getAdmNo(p))} • ${esc(sInfo.cat ? sInfo.cat.name : '')}${getStudentClass(p) ? ' • ' + esc(getStudentClass(p)) : ''}</div>
              <h3 style="margin:2px 0 0;font-size:18px;font-weight:900;">${esc(p.name)}</h3>
            </div>
          </div>
          <button type="button" id="tprStuClose" style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>
        <div style="padding:16px 20px;overflow-y:auto;flex:1;">
          <div class="tpr-stu-pills" style="margin-bottom:14px;">
            ${isSports
              ? `<span class="tpr-cnt-pill ${sInfo.sportsMaxed ? 'max' : (sInfo.incomplete ? '' : 'ok')}">⚽ Sports: ${sInfo.sportsCnt}/${sInfo.lim.maxSports}</span>`
              : `<span class="tpr-cnt-pill ${sInfo.stageMaxed ? 'max' : (sInfo.stageCnt >= sInfo.lim.minStage && sInfo.stageCnt > 0 ? 'ok' : '')}">🎭 Stg: ${sInfo.stageCnt}/${sInfo.lim.maxStage}</span>
                 <span class="tpr-cnt-pill ${sInfo.nonStageMaxed ? 'max' : (sInfo.nonStageCnt >= sInfo.lim.minNonStage && sInfo.nonStageCnt > 0 ? 'ok' : '')}">✍️ NS: ${sInfo.nonStageCnt}/${sInfo.lim.maxNonStage}</span>`
            }
            <span class="tpr-cnt-pill ${sInfo.incomplete ? '' : 'ok'}">Ind. Tot: ${sInfo.total}</span>
            ${sInfo.groupCnt > 0 ? `<span class="tpr-cnt-pill grp">👥 Grp/Gen: ${sInfo.groupCnt}</span>` : ''}
          </div>

          <div style="font-size:12.5px;font-weight:900;margin-bottom:8px;">Registered ${activeWing} Programs (${sInfo.regs.length}):</div>
          ${sInfo.regs.length === 0
            ? `<div style="padding:14px;border-radius:12px;background:#fef2f2;color:#b91c1c;font-size:12.5px;font-weight:700;">Not registered in any ${activeWing} programs yet.</div>`
            : `<div style="display:flex;flex-direction:column;gap:7px;">
                 ${sInfo.regs.map(r => {
                   const it = st.itemsById[String(r.item_id ?? r.program_id)];
                   if (!it) return '';
                   const isNonInd = isExcludedFromIndividualCount(it);
                   return `
                     <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 11px;border-radius:11px;background:${isDark ? '#1e293b' : '#f8fafc'};border:1px solid ${isDark ? '#334155' : '#e2e8f0'};">
                       <div>
                         <div style="font-weight:800;font-size:13px;">${it.item_code ? `[${esc(it.item_code)}] ` : ''}${esc(it.name)}</div>
                         <div style="font-size:11px;opacity:0.74;">
                           ${esc(it.stage_type || 'Stage')} • ${esc(getItemType(it))}
                           ${isNonInd ? ' • <strong style="color:#7c3aed;">Not in Ind. Limit</strong>' : ''}
                           ${r.item_title ? ' • 🎵 ' + esc(r.item_title) : ''}
                         </div>
                       </div>
                       ${!isProgramRegistrationLocked(it)
                         ? `<button type="button" class="tpr-btn danger mini" data-tpr-pop-rm="${esc(r.id)}" data-tpr-pop-it="${esc(it.name)}">Remove</button>`
                         : '<span class="tpr-badge tpr-b-red">🔒 Locked</span>'
                       }
                     </div>
                   `;
                 }).join('')}
               </div>`
          }
        </div>
        <div style="padding:13px 20px;border-top:1px solid ${isDark ? '#1e293b' : '#e2e8f0'};display:flex;justify-content:flex-end;">
          <button type="button" id="tprStuOk" class="tpr-btn primary">Close</button>
        </div>
      </div>
    `;
    getOverlayHost().appendChild(wrap);
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('tprStuClose').onclick = () => wrap.remove();
    document.getElementById('tprStuOk').onclick = () => wrap.remove();
    wrap.querySelectorAll('[data-tpr-pop-rm]').forEach(btn => {
      btn.onclick = async () => {
        wrap.remove();
        await removeRegistrationRecord(btn.dataset.tprPopRm, btn.dataset.tprPopIt, p.name);
      };
    });
  }

  // =========================================================
  // 8. EXACT ANCHORING BELOW "My Team Registration (Edit Own Slots)" BAR
  // =========================================================
  function findSubTabBar() {
    const myRegBtn = Array.from(document.querySelectorAll('button')).find(b =>
      !b.closest('#tprStudioRoot') && /My\s*Team\s*Registration/i.test((b.textContent || '').trim())
    );
    if (!myRegBtn) return null;

    let bar = myRegBtn.parentElement;
    while (bar && bar !== document.body) {
      const txt = bar.textContent || '';
      if (/All\s*Programs\s*&?\s*All\s*Teams/i.test(txt)) {
        if (bar.parentElement && bar.parentElement !== document.body && bar.parentElement.children.length <= 2 &&
            /Edit\s+only\s+your\s+team/i.test(bar.parentElement.textContent || '')) {
          return bar.parentElement;
        }
        return bar;
      }
      bar = bar.parentElement;
    }
    return myRegBtn.parentElement;
  }

  function isProgramRegViewActive() {
    if (isLoginScreenVisible()) return false;
    const bar = findSubTabBar();
    if (bar) {
      if (bar.offsetParent === null) return false;
      return ui.subTabMode === 'my';
    }
    const sideBtns = Array.from(document.querySelectorAll('aside button, nav button, [class*="sidebar" i] button'));
    const activeOther = sideBtns.find(b =>
      (b.classList.contains('active') || /gradient/i.test(getComputedStyle(b).backgroundImage || '')) &&
      !/Program\s*Registration/i.test(b.textContent || '')
    );
    return !activeOther;
  }

  function syncLegacyVisibility(mountParent, subTabBar, shouldShowOurs) {
    if (!mountParent) return;
    Array.from(mountParent.children).forEach(ch => {
      if (ch.id === 'tprStudioRoot' || ch === subTabBar) return;
      if (ch.tagName === 'HEADER' || ch.tagName === 'NAV' || ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE') return;
      if (ch.id === 'festWingSwitcherBar') return;

      const txt = ch.textContent || '';
      if (/Portal\s+Access:/i.test(txt) && txt.length < 250) return;

      const isAllTeamsView = /All\s+Teams\s+Entries|All\s+Teams\s+Registrations|Team\s+Comparison/i.test(txt) && !/Stg:\s*\d+\/\d+/i.test(txt);
      const isLegacyMyReg =
        !isAllTeamsView && (
          /Stg:\s*\d+\/\d+|NS:\s*\d+\/\d+|Smart\s+Program\s+Registration|Register\s+Candidate|Select\s+Program\s+to\s+Register|Quick\s+Program\s+Registration/i.test(txt) ||
          /sr-|smartReg|regForm|teamReg/i.test((ch.id || '') + ' ' + (ch.className || '')) ||
          (subTabBar && ch.previousElementSibling === document.getElementById('tprStudioRoot') && ui.subTabMode === 'my')
        );

      if (shouldShowOurs && isLegacyMyReg && !ch.contains(document.getElementById('tprStudioRoot'))) {
        ch.setAttribute('data-tpr-legacy-hidden', '1');
      } else if (!shouldShowOurs && ch.getAttribute('data-tpr-legacy-hidden') === '1') {
        ch.removeAttribute('data-tpr-legacy-hidden');
      }
    });
  }

  function updateSidebarRegCountBadge() {
    if (!st.loaded) return;
    const progNavBtn = Array.from(document.querySelectorAll('aside button, nav button, [class*="sidebar" i] button')).find(b =>
      /Program\s*Registration/i.test((b.textContent || '').trim())
    );
    if (!progNavBtn) return;
    const badge = Array.from(progNavBtn.querySelectorAll('span, div')).find(el =>
      el.children.length === 0 && /^\d+$/.test((el.textContent || '').trim())
    );
    if (badge && badge.textContent.trim() !== String(st.registrations.length)) {
      badge.textContent = String(st.registrations.length);
    }
  }

  function mountAndRenderStudio(renderOpts = {}) {
    if (!st.activeTeam || isLoginScreenVisible()) return;
    injectStyles();

    const subTabBar = findSubTabBar();
    let mountParent = subTabBar ? subTabBar.parentElement : null;
    if (!mountParent) {
      mountParent =
        document.querySelector('#teamDashboard main, main, #teamDashboard, .max-w-7xl') ||
        document.body;
    }

    let root = document.getElementById('tprStudioRoot');
    if (!root) {
      root = document.createElement('div');
      root.id = 'tprStudioRoot';
    }

    if (subTabBar && subTabBar.parentElement) {
      if (root.previousElementSibling !== subTabBar) {
        subTabBar.insertAdjacentElement('afterend', root);
      }
    } else if (root.parentElement !== mountParent) {
      mountParent.appendChild(root);
    }

    const shouldShow = isProgramRegViewActive();
    root.setAttribute('data-tpr-visible', shouldShow ? '1' : '0');
    if (shouldShow) {
      root.classList.remove('hidden');
      root.style.setProperty('display', 'block', 'important');
      root.style.setProperty('visibility', 'visible', 'important');
      root.style.setProperty('opacity', '1', 'important');
    } else {
      root.style.setProperty('display', 'none', 'important');
    }

    syncLegacyVisibility(mountParent, subTabBar, shouldShow);
    updateSidebarRegCountBadge();

    if (shouldShow) {
      renderStudio(root, renderOpts);
    }
  }

  // =========================================================
  // 9. MAIN UI RENDERER (WITH FOCUS, CARET & SCROLL PRESERVATION)
  // =========================================================
  function captureStudioFocusSnapshot(root) {
    const stuListEl = root.querySelector('.tpr-stu-list');
    const snap = {
      stuScrollTop: stuListEl ? stuListEl.scrollTop : 0,
      focus: null
    };

    const active = document.activeElement;
    if (active && root.contains(active)) {
      const selStart = typeof active.selectionStart === 'number' ? active.selectionStart : null;
      const selEnd = typeof active.selectionEnd === 'number' ? active.selectionEnd : null;

      if (active.dataset && active.dataset.tprSlotKey && active.dataset.tprAdmInp) {
        snap.focus = { kind: 'slot', slotKey: active.dataset.tprSlotKey, itemId: active.dataset.tprAdmInp, selStart, selEnd };
      } else if (active.dataset && active.dataset.tprNewTopic) {
        snap.focus = { kind: 'newTopic', slotKey: active.dataset.tprNewTopic, selStart, selEnd };
      } else if (active.dataset && active.dataset.tprTopicInp) {
        snap.focus = { kind: 'topic', regId: active.dataset.tprTopicInp, selStart, selEnd };
      } else if (active.id) {
        snap.focus = { kind: 'id', id: active.id, selStart, selEnd };
      }
    }
    return snap;
  }

  function restoreStudioFocusSnapshot(root, snap, preferredSlotKey) {
    // 1. Restore right-side Student Counts scroll position
    const stuListEl = root.querySelector('.tpr-stu-list');
    if (stuListEl && snap && snap.stuScrollTop > 0) {
      stuListEl.scrollTop = snap.stuScrollTop;
    }

    let targetEl = null;
    let caretStart = null;
    let caretEnd = null;

    // 2. Restore preferredSlotKey (e.g. Slot 2 clicked right after Slot 1 saved)
    if (preferredSlotKey) {
      targetEl = root.querySelector(`[data-tpr-adm-inp][data-tpr-slot-key="${preferredSlotKey}"]`);
      // If slots shifted up (e.g. filled Slot 2 first), focus the first remaining empty slot of the same program
      if (!targetEl) {
        const prefItemId = String(preferredSlotKey).split('__')[0];
        if (prefItemId) {
          targetEl = root.querySelector(`[data-tpr-adm-inp="${prefItemId}"]`);
        }
      }
      if (targetEl && snap && snap.focus && snap.focus.kind === 'slot' && snap.focus.slotKey === preferredSlotKey) {
        caretStart = snap.focus.selStart;
        caretEnd = snap.focus.selEnd;
      }
    } else if (snap && snap.focus) {
      const f = snap.focus;
      if (f.kind === 'slot') {
        targetEl = root.querySelector(`[data-tpr-adm-inp][data-tpr-slot-key="${f.slotKey}"]`) ||
                   root.querySelector(`[data-tpr-adm-inp="${f.itemId}"]`);
      } else if (f.kind === 'newTopic') {
        targetEl = root.querySelector(`[data-tpr-new-topic="${f.slotKey}"]`);
      } else if (f.kind === 'topic') {
        targetEl = root.querySelector(`[data-tpr-topic-inp="${f.regId}"]`);
      } else if (f.kind === 'id') {
        targetEl = root.querySelector(`#${f.id}`);
      }
      caretStart = f.selStart;
      caretEnd = f.selEnd;
    }

    if (targetEl && !targetEl.disabled) {
      try {
        targetEl.focus({ preventScroll: true });
        if (typeof targetEl.setSelectionRange === 'function') {
          const len = String(targetEl.value || '').length;
          const s = caretStart !== null ? Math.min(caretStart, len) : len;
          const e = caretEnd !== null ? Math.min(caretEnd, len) : len;
          targetEl.setSelectionRange(s, e);
        }
      } catch (_) {}
    }
  }

  function renderStudio(root, renderOpts = {}) {
    const snap = captureStudioFocusSnapshot(root);
    const existingBanner = document.getElementById('tprFloatingAlert');

    const stuStatusMap = computeStudentStatusMap();
    const stuStatusList = Object.values(stuStatusMap);
    const totalIncompleteStu = stuStatusList.filter(s => s.incomplete).length;

    const pq = ui.progSearch.trim().toLowerCase();
    const filteredItems = st.items.filter(it => {
      if (ui.progCat && String(it.category_id) !== ui.progCat) return false;
      if (!isSports && ui.progStage && (isNonStageItem(it) ? 'Non-Stage' : 'Stage') !== ui.progStage) return false;
      const regs = st.regsByItemId[String(it.id)] || [];
      const slots = getItemSlotInfo(it).total;
      if (ui.progFill === 'open' && regs.length >= slots) return false;
      if (ui.progFill === 'filled' && regs.length < slots) return false;
      if (ui.progFill === 'empty' && regs.length > 0) return false;
      if (pq) {
        const c = st.catsById[String(it.category_id)];
        const hay = `${it.item_code || ''} ${it.name} ${c ? c.name + ' ' + (c.code || '') : ''} ${getItemType(it)}`.toLowerCase();
        if (!hay.includes(pq)) return false;
      }
      return true;
    });

    const sq = ui.stuSearch.trim().toLowerCase();
    const filteredStus = stuStatusList.filter(s => {
      if (ui.stuCat && String(s.p.category_id) !== ui.stuCat) return false;
      if (ui.stuStatus === 'incomplete' && !s.incomplete) return false;
      if (ui.stuStatus === 'complete' && s.incomplete) return false;
      if (ui.stuStatus === 'maxed' && !s.anyMaxed) return false;
      if (sq) {
        const hay = `${getAdmNo(s.p)} ${s.p.name || ''} ${s.cat ? s.cat.name + ' ' + (s.cat.code || '') : ''} ${getStudentClass(s.p)}`.toLowerCase();
        if (!hay.includes(sq)) return false;
      }
      return true;
    });

    const filledProgramsCount = st.items.filter(it => (st.regsByItemId[String(it.id)] || []).length > 0).length;

    isRenderingStudio = true;
    try {
      root.innerHTML = `
        <div class="tpr-shell">
          <div class="tpr-head">
            <div>
              <h2 class="tpr-title">⚡ ${wingIcon} ${esc(st.activeTeam.name)} — ${activeWing} Program Registration</h2>
              <p class="tpr-sub">
                Type each student's <strong>Admission No.</strong> — auto-saves on <strong>Enter / Tab / ✓ Add</strong> • <strong>Individual limits</strong> exclude Group / Team / General / Kulliya items
                • Programs Filled: <strong>${filledProgramsCount}/${st.items.length}</strong> • Entries: <strong>${st.registrations.length}</strong>
              </p>
            </div>
            <div class="tpr-actions">
              <button type="button" id="tprPdfBtn" class="tpr-btn pdf">📄 PDF</button>
              <button type="button" id="tprXlsBtn" class="tpr-btn excel">📊 Excel</button>
              <button type="button" id="tprEmailBtn" class="tpr-btn email">📧 Email</button>
              <button type="button" id="tprWaBtn" class="tpr-btn wa">💬 WhatsApp</button>
              <button type="button" id="tprSyncBtn" class="tpr-btn">🔄 Sync</button>
            </div>
          </div>

          <div class="tpr-mob-switch">
            <button type="button" class="tpr-btn ${ui.mobilePane === 'programs' ? 'primary' : ''}" data-tpr-mob="programs" style="flex:1;">
              📋 Programs (${filteredItems.length})
            </button>
            <button type="button" class="tpr-btn ${ui.mobilePane === 'students' ? 'primary' : ''}" data-tpr-mob="students" style="flex:1;">
              👥 Student Counts (${stuStatusList.length})
            </button>
          </div>

          <div class="tpr-workspace">
            <div class="${ui.mobilePane === 'students' ? 'tpr-pane-hidden-mob' : ''}">
              <div class="tpr-filter-bar">
                <input id="tprProgSearch" class="tpr-inp" type="text" value="${esc(ui.progSearch)}"
                  placeholder="🔍 Search program code or name..." />
                <select id="tprProgCat" class="tpr-sel">
                  <option value="">🏷️ All Categories</option>
                  ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.progCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
                </select>
                ${!isSports ? `
                  <select id="tprProgStage" class="tpr-sel">
                    <option value="">🎭 Stage &amp; Non-Stage</option>
                    <option value="Stage" ${ui.progStage === 'Stage' ? 'selected' : ''}>🎭 Stage</option>
                    <option value="Non-Stage" ${ui.progStage === 'Non-Stage' ? 'selected' : ''}>✍️ Non-Stage</option>
                  </select>
                ` : ''}
                <select id="tprProgFill" class="tpr-sel">
                  <option value="all" ${ui.progFill === 'all' ? 'selected' : ''}>All (${st.items.length})</option>
                  <option value="open" ${ui.progFill === 'open' ? 'selected' : ''}>Slots Remaining</option>
                  <option value="filled" ${ui.progFill === 'filled' ? 'selected' : ''}>Fully Filled</option>
                  <option value="empty" ${ui.progFill === 'empty' ? 'selected' : ''}>Not Registered</option>
                </select>
              </div>

              ${filteredItems.length === 0 ? `
                <div style="text-align:center;padding:38px 16px;border:1.5px dashed #cbd5e1;border-radius:18px;opacity:0.78;">
                  <div style="font-size:32px;margin-bottom:6px;">📋</div>
                  <div style="font-weight:800;">No ${activeWing} programs match your filter.</div>
                </div>
              ` : `
                <div class="tpr-prog-grid">
                  ${filteredItems.map(it => renderProgramCardHtml(it, stuStatusMap)).join('')}
                </div>
              `}
            </div>

            <div class="tpr-stu-panel ${ui.mobilePane === 'programs' ? 'tpr-pane-hidden-mob' : ''}">
              <div class="tpr-stu-panel-head">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;">
                  <div style="font-weight:900;font-size:14px;">👥 Individual Counts (${filteredStus.length}/${stuStatusList.length})</div>
                  <span class="tpr-badge ${totalIncompleteStu > 0 ? 'tpr-b-red' : 'tpr-b-green'}">
                    ${totalIncompleteStu > 0 ? `${totalIncompleteStu} Incomplete` : 'All Ready'}
                  </span>
                </div>
                <input id="tprStuSearch" class="tpr-inp" type="text" value="${esc(ui.stuSearch)}"
                  placeholder="🔍 Search Adm No. or Student Name..." style="width:100%;margin-bottom:7px;" />
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                  <select id="tprStuCat" class="tpr-sel" style="width:100%;padding:6px 8px !important;font-size:11.5px !important;">
                    <option value="">All Sections</option>
                    ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.stuCat === String(c.id) ? 'selected' : ''}>${esc(c.code || c.name)}</option>`).join('')}
                  </select>
                  <select id="tprStuStatus" class="tpr-sel" style="width:100%;padding:6px 8px !important;font-size:11.5px !important;">
                    <option value="all" ${ui.stuStatus === 'all' ? 'selected' : ''}>All Students</option>
                    <option value="incomplete" ${ui.stuStatus === 'incomplete' ? 'selected' : ''}>🔴 Incomplete</option>
                    <option value="complete" ${ui.stuStatus === 'complete' ? 'selected' : ''}>✅ Complete</option>
                    <option value="maxed" ${ui.stuStatus === 'maxed' ? 'selected' : ''}>⚠️ Limit Full</option>
                  </select>
                </div>
              </div>

              <div class="tpr-stu-list">
                ${filteredStus.length === 0
                  ? `<div style="text-align:center;padding:26px 10px;opacity:0.7;font-size:12px;font-weight:700;">No students found.</div>`
                  : filteredStus.map(s => {
                      const p = s.p;
                      const photo = getStudentPhoto(p);
                      const initials = String(p.name || '?').trim().slice(0, 2).toUpperCase();
                      const cardCls = s.anyMaxed ? 'maxed' : (s.incomplete ? '' : 'ok');
                      const catTag = s.cat ? (s.cat.code || s.cat.name.slice(0, 4).toUpperCase()) : '—';

                      return `
                        <div class="tpr-stu-card ${cardCls}" data-tpr-stu-card="${esc(p.id)}" title="Click to view registered programs">
                          <div class="tpr-stu-top">
                            <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1;">
                              ${photo
                                ? `<img src="${esc(photo)}" class="tpr-avatar-sm" alt="" />`
                                : `<span class="tpr-avatar-init sm">${esc(initials)}</span>`
                              }
                              <div style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                                <span style="color:#4f46e5;font-weight:900;font-size:12.5px;">#${esc(getAdmNo(p))}</span>
                                <span style="font-weight:900;font-size:13px;margin-left:5px;">${esc(p.name)}</span>
                              </div>
                            </div>
                            <span class="tpr-badge tpr-b-slate">${esc(catTag)}</span>
                          </div>

                          <div class="tpr-stu-pills">
                            ${isSports
                              ? `<span class="tpr-cnt-pill ${s.sportsMaxed ? 'max' : (s.incomplete ? '' : 'ok')}">⚽ Sprt: ${s.sportsCnt}/${s.lim.maxSports}</span>`
                              : `<span class="tpr-cnt-pill ${s.stageMaxed ? 'max' : (s.stageCnt > 0 && s.stageCnt >= s.lim.minStage ? 'ok' : '')}">🎭 Stg: ${s.stageCnt}/${s.lim.maxStage}</span>
                                 <span class="tpr-cnt-pill ${s.nonStageMaxed ? 'max' : (s.nonStageCnt > 0 && s.nonStageCnt >= s.lim.minNonStage ? 'ok' : '')}">✍️ NS: ${s.nonStageCnt}/${s.lim.maxNonStage}</span>`
                            }
                            <span class="tpr-cnt-pill ${s.totalMaxed ? 'max' : (s.incomplete ? '' : 'ok')}">Tot: ${s.total}</span>
                            ${s.groupCnt > 0 ? `<span class="tpr-cnt-pill grp" title="Group / Team / General / Kulliya (not counted in Individual limit)">👥 Grp: ${s.groupCnt}</span>` : ''}
                          </div>
                        </div>
                      `;
                    }).join('')
                }
              </div>
            </div>
          </div>
        </div>
      `;

      if (existingBanner) root.appendChild(existingBanner);

      bindStudioEvents(root, stuStatusMap);
      restoreStudioFocusSnapshot(root, snap, renderOpts.preferredSlotKey || '');
    } finally {
      isRenderingStudio = false;
    }
  }

  function renderProgramCardHtml(it, stuStatusMap) {
    const cat = st.catsById[String(it.category_id)] || null;
    const catRule = getItemCategoryRule(it);
    const regs = st.regsByItemId[String(it.id)] || [];
    const slotInfo = getItemSlotInfo(it);
    const maxSlots = slotInfo.total;
    const totalSlots = Math.max(maxSlots, regs.length);
    const isFull = regs.length >= maxSlots;
    const locked = isProgramRegistrationLocked(it);
    const needsTopic = Boolean(it.requires_item_details);
    const slotWord = slotInfo.isMulti ? 'Member' : 'Slot';

    const slotsHtml = [];
    for (let i = 0; i < totalSlots; i++) {
      const reg = regs[i] || null;
      const slotKey = `${it.id}__${i}`;

      if (reg) {
        const stu = st.allPartsById[String(reg.participant_id ?? reg.student_id)] || null;
        const photo = stu ? getStudentPhoto(stu) : '';
        const initials = stu ? String(stu.name || '?').trim().slice(0, 2).toUpperCase() : '?';
        const stuInfo = stu ? stuStatusMap[String(stu.id)] : null;
        const stuCatLabel = stu && st.catsById[String(stu.category_id)] ? st.catsById[String(stu.category_id)].name : '';
        const cntTag = stuInfo
          ? (isSports ? `Sprt ${stuInfo.sportsCnt}/${stuInfo.lim.maxSports}` : `Stg ${stuInfo.stageCnt}/${stuInfo.lim.maxStage} • NS ${stuInfo.nonStageCnt}/${stuInfo.lim.maxNonStage} • Tot ${stuInfo.total}`)
          : '';

        slotsHtml.push(`
          <div class="tpr-slot filled">
            <div class="tpr-slot-row">
              ${photo
                ? `<img src="${esc(photo)}" class="tpr-avatar" alt="" />`
                : `<span class="tpr-avatar-init">${esc(initials)}</span>`
              }
              <div style="flex:1;min-width:0;">
                <div style="font-weight:900;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                  <span style="color:#4f46e5;">#${esc(stu ? getAdmNo(stu) : '—')}</span>
                  ${esc(stu ? stu.name : 'Registered Student')}
                </div>
                <div style="font-size:10.5px;opacity:0.8;font-weight:700;margin-top:2px;">
                  ${slotWord} ${i + 1}${stuCatLabel ? ' • ' + esc(stuCatLabel) : ''}${cntTag ? ' • ' + esc(cntTag) : ''}
                </div>
                ${formatRegDateTime(reg) ? `<div style="font-size:9.8px;color:#64748b;font-weight:700;margin-top:2px;">🕒 ${esc(formatRegDateTime(reg))}</div>` : ''}
              </div>
              ${!locked ? `
                <button type="button" class="tpr-btn danger mini"
                  data-tpr-rm-reg="${esc(reg.id)}"
                  data-tpr-rm-item="${esc(it.name)}"
                  data-tpr-rm-stu="${esc(stu ? stu.name : 'Student')}"
                  title="Remove from ${slotWord} ${i + 1}">✕</button>
              ` : ''}
            </div>
            ${needsTopic ? `
              <div style="display:flex;gap:5px;margin-top:7px;">
                <input type="text" class="tpr-slot-inp" value="${esc(reg.item_title || '')}"
                  data-tpr-topic-inp="${esc(reg.id)}"
                  placeholder="🎵 Enter Song / Speech Topic..." ${locked ? 'disabled' : ''} style="font-size:11.5px !important;padding:5px 8px !important;" />
                ${!locked ? `<button type="button" class="tpr-btn mini" data-tpr-topic-save="${esc(reg.id)}">💾</button>` : ''}
              </div>
            ` : ''}
          </div>
        `);
      } else {
        const typed = slotDraftText[slotKey] || '';
        slotsHtml.push(`
          <div class="tpr-slot" id="tprSlotBox_${esc(slotKey)}">
            <div class="tpr-slot-row">
              <span class="tpr-slot-tag">${slotWord} ${i + 1}</span>
              <input type="text" class="tpr-slot-inp"
                value="${esc(typed)}"
                data-tpr-adm-inp="${esc(it.id)}"
                data-tpr-slot-key="${esc(slotKey)}"
                placeholder="${locked ? '🔒 Locked by Admin' : 'Enter Adm No.'}"
                ${locked ? 'disabled' : ''} />
              <button type="button" class="tpr-btn primary mini"
                data-tpr-adm-add="${esc(it.id)}"
                data-tpr-slot-key="${esc(slotKey)}"
                ${locked ? 'disabled' : ''}>✓ Add</button>
            </div>
            ${needsTopic && !locked ? `
              <input type="text" class="tpr-slot-inp"
                data-tpr-new-topic="${esc(slotKey)}"
                placeholder="🎵 Song / Topic (optional)"
                style="margin-top:6px;width:100%;font-size:11.5px !important;padding:5px 8px !important;" />
            ` : ''}
            <div class="tpr-slot-preview" id="tprPrev_${esc(slotKey)}"></div>
          </div>
        `);
      }
    }

    const slotBadgeText = locked
      ? '🔒 Locked'
      : (slotInfo.isMulti
          ? `${slotInfo.tag} • ${regs.length}/${maxSlots} Members`
          : `${regs.length}/${maxSlots} Slot${maxSlots > 1 ? 's' : ''}`);

    const eligibilityBadgeHtml =
      catRule.mode === 'open_all'
        ? `<span class="tpr-badge tpr-b-teal">🌐 All Categories</span>`
        : (catRule.mode === 'restricted_list'
            ? `<span class="tpr-badge tpr-b-amber" title="Eligible Categories">🎯 Only: ${esc(catRule.allowedNames.join(', '))}</span>`
            : '');

    return `
      <div class="tpr-prog-card ${locked ? 'locked' : (isFull ? 'full' : '')}">
        <div class="tpr-prog-head">
          <div>
            <div style="display:flex;flex-wrap:wrap;gap:4px;">
              ${it.item_code ? `<span class="tpr-badge tpr-b-blue">${esc(it.item_code)}</span>` : ''}
              ${cat ? `<span class="tpr-badge tpr-b-slate">${esc(cat.name)}</span>` : ''}
              <span class="tpr-badge tpr-b-purple">${esc(getItemType(it))}</span>
              ${!isSports ? `<span class="tpr-badge ${isNonStageItem(it) ? 'tpr-b-amber' : 'tpr-b-blue'}">${isNonStageItem(it) ? '✍️ NS' : '🎭 Stg'}</span>` : ''}
              ${eligibilityBadgeHtml}
            </div>
            <div class="tpr-prog-name">${esc(it.name)}</div>
          </div>
          <div style="text-align:right;flex-shrink:0;">
            <span class="tpr-badge ${locked ? 'tpr-b-red' : (isFull ? 'tpr-b-green' : 'tpr-b-slate')}">
              ${slotBadgeText}
            </span>
          </div>
        </div>
        <div class="tpr-slots-body">
          ${slotsHtml.join('')}
        </div>
      </div>
    `;
  }

  function renderInlineSlotPreview(slotKey, itemId, rawVal, stuStatusMap, allowTimedAlert = false) {
    if (slotClearTimers[slotKey]) {
      clearTimeout(slotClearTimers[slotKey]);
      delete slotClearTimers[slotKey];
    }

    const prevEl = document.getElementById(`tprPrev_${slotKey}`);
    const boxEl = document.getElementById(`tprSlotBox_${slotKey}`);
    if (!prevEl) return;

    const val = String(rawVal || '').trim();
    if (!val) {
      prevEl.innerHTML = '';
      if (boxEl) boxEl.classList.remove('err');
      return;
    }

    const item = st.itemsById[String(itemId)];
    const check = validateCandidateForProgram(val, item, stuStatusMap, slotKey);

    if (check.ok && check.stu) {
      if (boxEl) boxEl.classList.remove('err');
      const stu = check.stu;
      const photo = getStudentPhoto(stu);
      const initials = String(stu.name || '?').trim().slice(0, 2).toUpperCase();
      const stuCatName = check.stuCat ? ` (${check.stuCat.name})` : '';
      prevEl.innerHTML = `
        <div style="display:flex;align-items:center;gap:6px;">
          ${photo
            ? `<img src="${esc(photo)}" class="tpr-avatar-sm" style="width:24px;height:24px;border-radius:7px;" />`
            : `<span class="tpr-avatar-init sm" style="width:24px;height:24px;font-size:9.5px;">${esc(initials)}</span>`
          }
          <span style="color:#15803d;">✅ ${esc(stu.name)}${esc(stuCatName)} — Enter / Tab / ✓ Add</span>
        </div>
      `;
    } else if (['wrong_team', 'wrong_category', 'duplicate', 'limit_reached'].includes(check.code)) {
      if (allowTimedAlert && !hasLongerAdmPrefixMatch(val)) {
        displayTimedSlotError(slotKey, itemId, check, true);
      } else {
        if (boxEl) boxEl.classList.add('err');
        prevEl.innerHTML = `<span style="color:#dc2626;">${esc(check.shortText)}</span>`;
      }
    } else {
      if (boxEl) boxEl.classList.remove('err');
      prevEl.innerHTML = `<span style="color:#94a3b8;">Searching Adm No. "${esc(val)}"...</span>`;
    }
  }

  function bindStudioEvents(root, stuStatusMap) {
    root.querySelector('#tprPdfBtn')?.addEventListener('click', exportTeamRegistrationsPDF);
    root.querySelector('#tprXlsBtn')?.addEventListener('click', exportTeamRegistrationsExcel);
    root.querySelector('#tprEmailBtn')?.addEventListener('click', () => openTeamShareModal('email'));
    root.querySelector('#tprWaBtn')?.addEventListener('click', () => openTeamShareModal('whatsapp'));
    root.querySelector('#tprSyncBtn')?.addEventListener('click', () => loadAllData(false));

    root.querySelectorAll('[data-tpr-mob]').forEach(btn => {
      btn.onclick = () => { ui.mobilePane = btn.dataset.tprMob; renderStudio(root); };
    });

    const ps = root.querySelector('#tprProgSearch');
    if (ps) {
      ps.oninput = e => { ui.progSearch = e.target.value; renderStudio(root); };
    }
    root.querySelector('#tprProgCat')?.addEventListener('change', e => { ui.progCat = e.target.value; renderStudio(root); });
    root.querySelector('#tprProgStage')?.addEventListener('change', e => { ui.progStage = e.target.value; renderStudio(root); });
    root.querySelector('#tprProgFill')?.addEventListener('change', e => { ui.progFill = e.target.value; renderStudio(root); });

    const ss = root.querySelector('#tprStuSearch');
    if (ss) {
      ss.oninput = e => { ui.stuSearch = e.target.value; renderStudio(root); };
    }
    root.querySelector('#tprStuCat')?.addEventListener('change', e => { ui.stuCat = e.target.value; renderStudio(root); });
    root.querySelector('#tprStuStatus')?.addEventListener('change', e => { ui.stuStatus = e.target.value; renderStudio(root); });

    root.querySelectorAll('[data-tpr-stu-card]').forEach(card => {
      card.onclick = () => {
        const sInfo = stuStatusMap[card.dataset.tprStuCard];
        if (sInfo) openStudentDetailPopup(sInfo);
      };
    });

    root.querySelectorAll('[data-tpr-adm-inp]').forEach(inp => {
      const itemId = inp.dataset.tprAdmInp;
      const slotKey = inp.dataset.tprSlotKey;

      if (inp.value) renderInlineSlotPreview(slotKey, itemId, inp.value, stuStatusMap, false);

      inp.oninput = e => {
        slotDraftText[slotKey] = e.target.value;
        renderInlineSlotPreview(slotKey, itemId, e.target.value, stuStatusMap, true);
      };

      inp.onkeydown = e => {
        if ((e.key === 'Delete' || e.key === 'Escape') && slotClearTimers[slotKey]) {
          e.preventDefault();
          clearSlotErrorState(slotKey, itemId, true);
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const topicInp = root.querySelector(`[data-tpr-new-topic="${slotKey}"]`);
          const nextSlotIdx = Number(slotKey.split('__')[1] || 0) + 1;
          registerSlotParticipant(itemId, slotKey, inp.value, topicInp ? topicInp.value : '', {
            nextFocusSlotKey: `${itemId}__${nextSlotIdx}`
          });
        }
      };

      inp.onblur = e => {
        if (isRenderingStudio) return;
        const val = String(inp.value || '').trim();
        if (!val) return;
        if (slotClearTimers[slotKey]) return;

        const rel = e.relatedTarget;
        if (rel && rel.dataset && rel.dataset.tprNewTopic === slotKey) return;
        const topicInp = root.querySelector(`[data-tpr-new-topic="${slotKey}"]`);
        const nextKey = rel && rel.dataset && rel.dataset.tprSlotKey ? rel.dataset.tprSlotKey : '';
        registerSlotParticipant(itemId, slotKey, val, topicInp ? topicInp.value : '', {
          nextFocusSlotKey: nextKey
        });
      };
    });

    root.querySelectorAll('[data-tpr-adm-add]').forEach(btn => {
      btn.onmousedown = e => e.preventDefault();
      btn.onclick = () => {
        const itemId = btn.dataset.tprAdmAdd;
        const slotKey = btn.dataset.tprSlotKey;
        const inp = root.querySelector(`[data-tpr-adm-inp="${itemId}"][data-tpr-slot-key="${slotKey}"]`);
        const topicInp = root.querySelector(`[data-tpr-new-topic="${slotKey}"]`);
        const nextSlotIdx = Number(slotKey.split('__')[1] || 0) + 1;
        registerSlotParticipant(itemId, slotKey, inp ? inp.value : '', topicInp ? topicInp.value : '', {
          nextFocusSlotKey: `${itemId}__${nextSlotIdx}`
        });
      };
    });

    root.querySelectorAll('[data-tpr-rm-reg]').forEach(btn => {
      btn.onclick = () => removeRegistrationRecord(btn.dataset.tprRmReg, btn.dataset.tprRmItem, btn.dataset.tprRmStu);
    });

    root.querySelectorAll('[data-tpr-topic-save]').forEach(btn => {
      btn.onclick = () => {
        const regId = btn.dataset.tprTopicSave;
        const inp = root.querySelector(`[data-tpr-topic-inp="${regId}"]`);
        if (inp) updateRegistrationTopic(regId, inp.value);
      };
    });
  }

  // =========================================================
  // 10. BOOTSTRAP, TAB-SWITCH LISTENER & LIVE POLLING
  // =========================================================
  function boot() {
    injectStyles();
    loadAllData(true);

    setTimeout(() => { injectStyles(); loadAllData(true); }, 600);
    setTimeout(() => { injectStyles(); mountAndRenderStudio(); }, 1500);

    window.addEventListener('fp:team-detected', () => {
      setTimeout(() => loadAllData(true), 280);
    });

    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (!btn || btn.closest('#tprStudioRoot')) return;
      const txt = (btn.textContent || '').trim();

      if (/All\s*Programs\s*&?\s*All\s*Teams/i.test(txt)) {
        ui.subTabMode = 'all';
        setTimeout(mountAndRenderStudio, 40);
        setTimeout(mountAndRenderStudio, 180);
        return;
      }
      if (/My\s*Team\s*Registration/i.test(txt)) {
        ui.subTabMode = 'my';
        setTimeout(mountAndRenderStudio, 40);
        setTimeout(mountAndRenderStudio, 180);
        return;
      }
      if (/Program\s*Registration/i.test(txt)) {
        ui.subTabMode = 'my';
        setTimeout(() => {
          if (!st.loaded) loadAllData(true);
          else mountAndRenderStudio();
        }, 60);
        setTimeout(mountAndRenderStudio, 240);
        return;
      }
      if (btn.closest('aside, nav, [class*="sidebar" i]')) {
        setTimeout(mountAndRenderStudio, 60);
      }
    }, true);

    setInterval(() => {
      if (document.visibilityState === 'visible' && !isLoginScreenVisible()) {
        const hasPendingErrors = Object.keys(slotClearTimers).length > 0;
        if (!hasPendingErrors && savingSlots.size === 0 && !isUserEditingInStudio()) {
          if (pendingSilentSync || Date.now() - lastSelfMutationAt > 5000) {
            loadAllData(true);
          }
        }
      }
    }, 15000);

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      if (isLoginScreenVisible() || isRenderingStudio) return;
      clearTimeout(obsTimer);
      obsTimer = setTimeout(() => {
        if (!st.activeTeam) {
          loadAllData(true);
        } else {
          const root = document.getElementById('tprStudioRoot');
          const shouldShow = isProgramRegViewActive();
          if (!root || (shouldShow && !root.innerHTML.trim())) {
            mountAndRenderStudio();
          } else {
            root.setAttribute('data-tpr-visible', shouldShow ? '1' : '0');
            if (shouldShow) {
              root.style.setProperty('display', 'block', 'important');
              const bar = findSubTabBar();
              if (bar && bar.parentElement) {
                if (root.previousElementSibling !== bar) bar.insertAdjacentElement('afterend', root);
                syncLegacyVisibility(bar.parentElement, bar, true);
              }
            } else {
              root.style.setProperty('display', 'none', 'important');
            }
          }
        }
      }, 180);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();