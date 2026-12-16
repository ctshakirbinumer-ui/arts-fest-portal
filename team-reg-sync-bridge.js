// team-reg-sync-bridge.js - Universal Secure RPC Read Bridge & Unified 3-Color Status Engine for Team Portal
// Unified 3-Color Coloring (including Student Name + Underline + ALL Details) across:
//  1) Team Participants table rows & Student Detail Popup
//  2) Program Registration -> Right-side Live Student Cards + Left-side Filled Slot Cards
//  3) Search -> Candidate Cards
//  4) My Dashboard -> Live Top KPI Cards + Category-wise Summary
// Color Rules:
//  - BLUE  = Minimum programs reached (not yet at max limit)
//  - BLACK = Max limit reached (Limit Full)
//  - RED   = Below minimum / not registered (with specific Stage vs Non-Stage shortfall alerts!)
(function () {
  const path = window.location.pathname.toLowerCase();
  if (!path.includes('team') || path.includes('admin')) return;
  if (window.__trsbModuleLoaded) return;
  window.__trsbModuleLoaded = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const origFetch = window.fetch.bind(window);
  let isReconcilingDom = false;
  let lastComputedStats = null;
  let tpQuickFilter = 'all'; // 'all' | 'incomplete' | 'stage_short' | 'ns_short' | 'blue' | 'black'

  document.addEventListener('input', e => {
    const el = e.target;
    if (el && el.tagName === 'INPUT' && el.type === 'password' && el.value) {
      try { sessionStorage.setItem('tpr_team_pin', el.value.trim()); } catch (_) {}
    }
  }, true);

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function getSupaCreds() {
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    return { baseUrl, apiKey };
  }

  function isLoginScreenVisible() {
    const pwd = document.querySelector('input[type="password"]');
    return Boolean(pwd && pwd.offsetParent !== null);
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

  function isNonStageItem(item) {
    return /non[\s_-]*stage/i.test(String((item && item.stage_type) || ''));
  }

  function isCategoryOpenObj(cat) {
    if (!cat) return false;
    const nm = String(cat.name || '').trim().toLowerCase();
    const cd = String(cat.code || '').trim().toLowerCase();
    return /(general|kulliy+a|common|open\s*category)/i.test(nm) ||
           /^(gen|gn|kul|kl|kly|all|open)$/i.test(cd);
  }

  function isExcludedFromIndividualCount(item, catsById) {
    if (!item) return false;
    if (item.is_group === true) return true;
    const t = getItemType(item).trim().toLowerCase();
    if (/(group|team|general|kulliy+a|common|open)/i.test(t)) return true;
    const cat = catsById ? catsById[String(item.category_id)] : null;
    if (isCategoryOpenObj(cat)) return true;
    return false;
  }

  function positiveOrDefault(val, def) {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? n : def;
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

  function formatRegTs(reg) {
    const raw = reg && (reg.registered_at || reg.created_at || reg.inserted_at);
    if (!raw) return '';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true
    });
  }

  function getTierPalette(tier, isDark) {
    if (tier === 'black') {
      return isDark
        ? { text: '#f1f5f9', bg: 'rgba(15, 23, 42, 0.92)', border: '#cbd5e1', pillBg: '#020617', pillBorder: '#64748b' }
        : { text: '#000000', bg: '#f1f5f9', border: '#000000', pillBg: '#e2e8f0', pillBorder: '#475569' };
    }
    if (tier === 'blue') {
      return isDark
        ? { text: '#93c5fd', bg: 'rgba(37, 99, 235, 0.16)', border: '#60a5fa', pillBg: 'rgba(37, 99, 235, 0.28)', pillBorder: '#60a5fa' }
        : { text: '#1d4ed8', bg: '#eff6ff', border: '#2563eb', pillBg: '#dbeafe', pillBorder: '#93c5fd' };
    }
    return isDark
      ? { text: '#fca5a5', bg: 'rgba(220, 38, 38, 0.16)', border: '#ef4444', pillBg: 'rgba(220, 38, 38, 0.28)', pillBorder: '#f87171' }
      : { text: '#b91c1c', bg: '#fef2f2', border: '#dc2626', pillBg: '#fee2e2', pillBorder: '#fca5a5' };
  }

  // Directly overrides any inline !important colors (such as red student names) inside a container!
  function forceTextColorOnTree(rootEl, colorHex, skipSelector) {
    if (!rootEl) return;
    const nodes = [rootEl, ...Array.from(rootEl.querySelectorAll('*'))];
    nodes.forEach(el => {
      if (skipSelector && (el.matches(skipSelector) || el.closest(skipSelector))) return;
      if (el.tagName === 'IMG' || el.tagName === 'SVG' || el.tagName === 'PATH' || el.tagName === 'INPUT') return;
      el.style.setProperty('color', colorHex, 'important');
      el.style.setProperty('-webkit-text-fill-color', colorHex, 'important');
      el.style.setProperty('text-decoration-color', colorHex, 'important');
      const bbc = el.style.borderBottomColor;
      if (bbc) el.style.setProperty('border-bottom-color', colorHex, 'important');
    });
  }

  function stylePill(el, tone, isDark = false) {
    if (!el) return;
    if (tone === 'blue') {
      const p = getTierPalette('blue', isDark);
      el.style.setProperty('background-color', p.pillBg, 'important');
      el.style.setProperty('color', p.text, 'important');
      el.style.setProperty('-webkit-text-fill-color', p.text, 'important');
      el.style.setProperty('border-color', p.pillBorder, 'important');
    } else if (tone === 'black') {
      const p = getTierPalette('black', isDark);
      el.style.setProperty('background-color', p.pillBg, 'important');
      el.style.setProperty('color', p.text, 'important');
      el.style.setProperty('-webkit-text-fill-color', p.text, 'important');
      el.style.setProperty('border-color', p.pillBorder, 'important');
    } else if (tone === 'ok') {
      el.style.setProperty('background-color', '#dcfce7', 'important');
      el.style.setProperty('color', '#166534', 'important');
      el.style.setProperty('-webkit-text-fill-color', '#166534', 'important');
      el.style.setProperty('border-color', '#86efac', 'important');
    } else {
      const p = getTierPalette('red', isDark);
      el.style.setProperty('background-color', p.pillBg, 'important');
      el.style.setProperty('color', p.text, 'important');
      el.style.setProperty('-webkit-text-fill-color', p.text, 'important');
      el.style.setProperty('border-color', p.pillBorder, 'important');
    }
  }

  function buildNameShortfallBadgeText(sInfo) {
    if (!sInfo || !sInfo.incomplete) return '';
    if (isSports) {
      if (sInfo.sportsShort) {
        return `⚠️ Sports Min Not Met (${sInfo.sportsCnt}/${sInfo.lim.minSports} • Need ${sInfo.sportsNeed})`;
      }
      return '⚠️ No Sports Program Registered';
    }
    if (sInfo.stageShort && sInfo.nsShort) {
      return `⚠️ Stage (${sInfo.stageCnt}/${sInfo.lim.minStage}) & Non-Stage (${sInfo.nonStageCnt}/${sInfo.lim.minNonStage}) Min Not Met`;
    }
    if (sInfo.stageShort) {
      return `⚠️ Stage Min Not Met (${sInfo.stageCnt}/${sInfo.lim.minStage} • Need ${sInfo.stageNeed})`;
    }
    if (sInfo.nsShort) {
      return `⚠️ Non-Stage Min Not Met (${sInfo.nonStageCnt}/${sInfo.lim.minNonStage} • Need ${sInfo.nsNeed})`;
    }
    return '⚠️ No Individual Program Registered';
  }

  function buildStatusRequirementText(sInfo) {
    if (!sInfo.incomplete) {
      return sInfo.isLimitReached ? '⚫ Limit Full' : '🔵 Minimum Met';
    }
    if (isSports) {
      return sInfo.sportsShort
        ? `🔴 Sports Min Short: ${sInfo.sportsCnt}/${sInfo.lim.minSports} (Need ${sInfo.sportsNeed})`
        : '🔴 Not Registered';
    }
    if (sInfo.stageShort && sInfo.nsShort) {
      return `🔴 Stage ${sInfo.stageCnt}/${sInfo.lim.minStage} (-${sInfo.stageNeed}) • NS ${sInfo.nonStageCnt}/${sInfo.lim.minNonStage} (-${sInfo.nsNeed})`;
    }
    if (sInfo.stageShort) {
      return `🔴 Stage Min Short: ${sInfo.stageCnt}/${sInfo.lim.minStage} (Need ${sInfo.stageNeed})`;
    }
    if (sInfo.nsShort) {
      return `🔴 Non-Stage Min Short: ${sInfo.nonStageCnt}/${sInfo.lim.minNonStage} (Need ${sInfo.nsNeed})`;
    }
    return '🔴 Not Registered';
  }

  // =========================================================
  // 0. UNIFIED 3-COLOR STYLES (ROWS, STUDENT CARDS, SLOTS & SEARCH CARDS)
  // =========================================================
  function injectBridgeStyles() {
    let style = document.getElementById('trsbColorStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'trsbColorStyles';
      style.textContent = `
        /* Clickable Filter & Color Legend Strip inside Team Participants */
        .trsb-legend-bar {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
          align-items: center;
          margin: 8px 0 11px;
          font-size: 11.5px;
          font-weight: 800;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
        }
        html body button.trsb-lg-btn[type="button"] {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 4.5px 11px;
          border-radius: 999px;
          font-size: 11.5px;
          font-weight: 800;
          cursor: pointer;
          white-space: nowrap;
          transition: transform 0.12s ease, box-shadow 0.12s ease;
        }
        html body button.trsb-lg-btn[type="button"]:hover { transform: translateY(-1px); }
        html body button.trsb-lg-btn.active[type="button"] {
          box-shadow: 0 0 0 2.5px #4f46e5 !important;
          transform: translateY(-1px);
        }
        html body button.trsb-lg-all[type="button"] { background: #f1f5f9 !important; color: #334155 !important; -webkit-text-fill-color: #334155 !important; border: 1px solid #cbd5e1 !important; }
        html body button.trsb-lg-red[type="button"] { background: #fee2e2 !important; color: #b91c1c !important; -webkit-text-fill-color: #b91c1c !important; border: 1px solid #fca5a5 !important; }
        html body button.trsb-lg-warn[type="button"] { background: #fff1f2 !important; color: #9f1239 !important; -webkit-text-fill-color: #9f1239 !important; border: 1.5px solid #e11d48 !important; }
        html body button.trsb-lg-blue[type="button"] { background: #dbeafe !important; color: #1d4ed8 !important; -webkit-text-fill-color: #1d4ed8 !important; border: 1px solid #93c5fd !important; }
        html body button.trsb-lg-black[type="button"] { background: #e2e8f0 !important; color: #000000 !important; -webkit-text-fill-color: #000000 !important; border: 1px solid #475569 !important; }

        /* High-Visibility Shortfall Alert Badge next to Student Name */
        .trsb-name-alert {
          display: inline-flex !important;
          align-items: center;
          gap: 4px;
          margin-left: 6px;
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 10.5px;
          font-weight: 900;
          background-color: #dc2626 !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          border: 1px solid #991b1b !important;
          white-space: nowrap;
          vertical-align: middle;
          line-height: 1.35;
        }

        .trsb-tpr-short-bar {
          margin: 0 0 7px;
          padding: 4px 8px;
          border-radius: 8px;
          font-size: 10.8px;
          font-weight: 900;
          background: #fee2e2;
          color: #991b1b;
          border: 1px solid #f87171;
          line-height: 1.3;
        }
        body.fest-dark .trsb-tpr-short-bar {
          background: rgba(220, 38, 38, 0.28);
          color: #fecaca;
          border-color: #ef4444;
        }

        /* 1) BLUE ROW — Minimum Reached */
        html body tr.trsb-row-blue,
        html body tr.trsb-row-blue td {
          background-color: #eff6ff !important;
          color: #1d4ed8 !important;
          -webkit-text-fill-color: #1d4ed8 !important;
        }
        html body tr.trsb-row-blue td:first-child {
          border-left: 4px solid #2563eb !important;
        }
        html body tr.trsb-row-blue td *,
        html body tr.trsb-row-blue td a,
        html body tr.trsb-row-blue td button,
        html body tr.trsb-row-blue td button[type="button"] {
          color: #1d4ed8 !important;
          -webkit-text-fill-color: #1d4ed8 !important;
          text-decoration-color: #1d4ed8 !important;
        }
        html body tr.trsb-row-blue .trsb-pill {
          background-color: #dbeafe !important;
          color: #1d4ed8 !important;
          -webkit-text-fill-color: #1d4ed8 !important;
          border: 1px solid #93c5fd !important;
        }

        /* 2) BLACK ROW — Max Limit Reached */
        html body tr.trsb-row-black,
        html body tr.trsb-row-black td {
          background-color: #f1f5f9 !important;
          color: #000000 !important;
          -webkit-text-fill-color: #000000 !important;
        }
        html body tr.trsb-row-black td:first-child {
          border-left: 4px solid #000000 !important;
        }
        html body tr.trsb-row-black td *,
        html body tr.trsb-row-black td a,
        html body tr.trsb-row-black td button,
        html body tr.trsb-row-black td button[type="button"] {
          color: #000000 !important;
          -webkit-text-fill-color: #000000 !important;
          text-decoration-color: #000000 !important;
        }
        html body tr.trsb-row-black .trsb-pill {
          background-color: #e2e8f0 !important;
          color: #000000 !important;
          -webkit-text-fill-color: #000000 !important;
          border: 1px solid #475569 !important;
        }

        /* 3) RED ROW — Below Minimum / Not Registered */
        html body tr.trsb-row-red,
        html body tr.trsb-row-red td {
          background-color: #fef2f2 !important;
          color: #b91c1c !important;
          -webkit-text-fill-color: #b91c1c !important;
        }
        html body tr.trsb-row-red td:first-child {
          border-left: 4px solid #dc2626 !important;
        }
        html body tr.trsb-row-red td *:not(.trsb-name-alert):not(.trsb-pill-met):not(.trsb-pill-short),
        html body tr.trsb-row-red td a,
        html body tr.trsb-row-red td button,
        html body tr.trsb-row-red td button[type="button"] {
          color: #b91c1c !important;
          -webkit-text-fill-color: #b91c1c !important;
          text-decoration-color: #b91c1c !important;
        }
        html body tr.trsb-row-red .trsb-pill {
          background-color: #fee2e2 !important;
          color: #b91c1c !important;
          -webkit-text-fill-color: #b91c1c !important;
          border: 1px solid #fca5a5 !important;
        }

        /* Specific Per-Item Overrides inside Red Row */
        html body tr.trsb-row-red td .trsb-pill-met {
          background-color: #dbeafe !important;
          color: #1d4ed8 !important;
          -webkit-text-fill-color: #1d4ed8 !important;
          border: 1.5px solid #60a5fa !important;
          font-weight: 900 !important;
        }
        html body tr.trsb-row-red td .trsb-pill-short {
          background-color: #dc2626 !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          border: 1.5px solid #991b1b !important;
          font-weight: 900 !important;
          box-shadow: 0 2px 8px rgba(220, 38, 38, 0.32) !important;
        }
        html body tr.trsb-row-red td .trsb-name-alert {
          background-color: #dc2626 !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }

        /* UNIFIED 3-COLOR STUDENT CARDS (Program Registration & Search) */
        html body .trsb-card-blue {
          background-color: #eff6ff !important;
          border-color: #93c5fd !important;
          border-left: 5px solid #2563eb !important;
          color: #1d4ed8 !important;
        }
        html body .trsb-card-black {
          background-color: #f1f5f9 !important;
          border-color: #64748b !important;
          border-left: 5px solid #000000 !important;
          color: #000000 !important;
        }
        html body .trsb-card-red {
          background-color: #fef2f2 !important;
          border-color: #fca5a5 !important;
          border-left: 5px solid #dc2626 !important;
          color: #b91c1c !important;
        }

        /* Dark Mode Readable Variants */
        html body.fest-dark tr.trsb-row-blue,
        html body.fest-dark tr.trsb-row-blue td,
        html body.fest-dark .trsb-card-blue {
          background-color: rgba(37, 99, 235, 0.16) !important;
          border-color: #60a5fa !important;
          color: #93c5fd !important;
          -webkit-text-fill-color: #93c5fd !important;
        }
        html body.fest-dark tr.trsb-row-blue .trsb-pill {
          background-color: rgba(37, 99, 235, 0.28) !important;
          color: #dbeafe !important;
          -webkit-text-fill-color: #dbeafe !important;
          border-color: #60a5fa !important;
        }

        html body.fest-dark tr.trsb-row-black,
        html body.fest-dark tr.trsb-row-black td,
        html body.fest-dark .trsb-card-black {
          background-color: rgba(15, 23, 42, 0.92) !important;
          border-color: #94a3b8 !important;
          color: #f1f5f9 !important;
          -webkit-text-fill-color: #f1f5f9 !important;
        }
        html body.fest-dark tr.trsb-row-black td:first-child {
          border-left: 4px solid #cbd5e1 !important;
        }
        html body.fest-dark tr.trsb-row-black .trsb-pill {
          background-color: #020617 !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          border-color: #64748b !important;
        }

        html body.fest-dark tr.trsb-row-red,
        html body.fest-dark tr.trsb-row-red td,
        html body.fest-dark .trsb-card-red {
          background-color: rgba(220, 38, 38, 0.16) !important;
          border-color: #f87171 !important;
          color: #fca5a5 !important;
          -webkit-text-fill-color: #fca5a5 !important;
        }
        html body.fest-dark tr.trsb-row-red .trsb-pill {
          background-color: rgba(220, 38, 38, 0.28) !important;
          color: #fecaca !important;
          -webkit-text-fill-color: #fecaca !important;
          border-color: #f87171 !important;
        }
        html body.fest-dark tr.trsb-row-red td .trsb-pill-met {
          background-color: rgba(37, 99, 235, 0.35) !important;
          color: #dbeafe !important;
          -webkit-text-fill-color: #dbeafe !important;
          border-color: #60a5fa !important;
        }
        html body.fest-dark tr.trsb-row-red td .trsb-pill-short {
          background-color: #dc2626 !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          border-color: #f87171 !important;
        }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 1. REFERENCE DATA & TEAM / PIN RESOLVER (USES origFetch ONLY)
  // =========================================================
  const cache = {
    refLoadedAt: 0,
    refPromise: null,
    teams: [],
    categories: [],
    items: [],
    participants: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    partsById: {},
    regByWing: {},
    dataVersion: 0,
    initialTeamEventDispatched: false
  };

  async function rawRestGet(endpoint) {
    const { baseUrl, apiKey } = getSupaCreds();
    if (!baseUrl || !apiKey) return [];
    try {
      const res = await origFetch(`${baseUrl}/rest/v1/${endpoint}`, {
        headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey }
      });
      return res.ok ? res.json() : [];
    } catch (_) {
      return [];
    }
  }

  async function rawRpcPost(fnName, params) {
    const { baseUrl, apiKey } = getSupaCreds();
    if (!baseUrl || !apiKey) throw new Error('Supabase not ready');
    const res = await origFetch(`${baseUrl}/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers: {
        apikey: apiKey,
        Authorization: 'Bearer ' + apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(params)
    });
    if (!res.ok) throw new Error(`RPC ${fnName} HTTP ${res.status}`);
    return res.json();
  }

  async function ensureRefData(force = false) {
    if (!force && cache.refLoadedAt && Date.now() - cache.refLoadedAt < 25000 && cache.teams.length > 0) {
      return cache;
    }
    if (cache.refPromise) return cache.refPromise;

    cache.refPromise = (async () => {
      const [teams, cats, items, parts] = await Promise.all([
        rawRestGet('teams?select=*&order=name.asc'),
        rawRestGet('categories?select=*&order=name.asc'),
        rawRestGet('items?select=*&order=name.asc'),
        rawRestGet('participants?select=*')
      ]);

      if (Array.isArray(teams) && teams.length) {
        cache.teams = teams;
        cache.teamsById = {};
        teams.forEach(t => { cache.teamsById[String(t.id)] = t; });
      }
      if (Array.isArray(cats)) {
        cache.categories = cats;
        cache.catsById = {};
        cats.forEach(c => { cache.catsById[String(c.id)] = c; });
      }
      if (Array.isArray(items)) {
        cache.items = items;
        cache.itemsById = {};
        items.forEach(it => { cache.itemsById[String(it.id)] = it; });
      }
      if (Array.isArray(parts)) {
        cache.participants = parts;
        cache.partsById = {};
        parts.forEach(p => { cache.partsById[String(p.id)] = p; });
      }
      cache.refLoadedAt = Date.now();
      return cache;
    })().finally(() => {
      cache.refPromise = null;
    });

    return cache.refPromise;
  }

  function detectActiveTeam(teamsList) {
    if (!Array.isArray(teamsList) || !teamsList.length || isLoginScreenVisible()) return null;

    if (typeof window.fpDetectActiveTeam === 'function') {
      try {
        const hit = window.fpDetectActiveTeam(teamsList);
        if (hit) return hit;
      } catch (_) {}
    }

    const directId =
      window.__FP_ACTIVE_TEAM_ID ||
      sessionStorage.getItem('rac_active_team_id') ||
      sessionStorage.getItem('team_id') ||
      sessionStorage.getItem('active_team_id') ||
      localStorage.getItem('rac_active_team_id');
    if (directId) {
      const found = teamsList.find(t => String(t.id) === String(directId));
      if (found) return found;
    }

    for (const store of [sessionStorage, localStorage]) {
      try {
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i);
          if (!k || !/team/i.test(k)) continue;
          const v = store.getItem(k);
          if (!v) continue;
          const byId = teamsList.find(t => String(t.id) === v.trim());
          if (byId) return byId;
          if (v.startsWith('{')) {
            try {
              const obj = JSON.parse(v);
              if (obj && obj.id) {
                const hit = teamsList.find(t => String(t.id) === String(obj.id));
                if (hit) return hit;
              }
            } catch (_) {}
          }
        }
      } catch (_) {}
    }

    const bodyText = String((document.body && document.body.innerText) || '');
    const codeMatch = bodyText.match(/Code:\s*([A-Za-z0-9_-]{2,20})/i);
    if (codeMatch && codeMatch[1]) {
      const c = codeMatch[1].trim().toLowerCase();
      const hit = teamsList.find(t => String(t.code || '').trim().toLowerCase() === c);
      if (hit) return hit;
    }

    const headingMatches = [
      bodyText.match(/([^\n]{2,40})\s+Portal\s+Access:/i),
      bodyText.match(/Search\s*[—–-]\s*([^\n]{2,40})/i),
      bodyText.match(/Category-wise\s+Summary\s*[—–-]\s*([^\n]{2,40})/i),
      bodyText.match(/([^\n]{2,40})\s*[—–-]\s*(?:Team\s+Participants|Arts\s+Program|Sports\s+Program)/i)
    ];
    for (const m of headingMatches) {
      if (m && m[1]) {
        const nm = m[1].trim().toLowerCase();
        const hit = teamsList.find(t => String(t.name || '').trim().toLowerCase() === nm);
        if (hit) return hit;
      }
    }
    return null;
  }

  function extractTeamPin(team) {
    const t = team || {};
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

  async function resolveActiveTeamAndPin() {
    await ensureRefData(false);
    const team = detectActiveTeam(cache.teams);
    if (!team) return null;
    return { team, pin: extractTeamPin(team) };
  }

  // =========================================================
  // 2. SECURE RPC REGISTRATIONS FETCHER
  // =========================================================
  function normalizeRegRow(r, fallbackWing) {
    const out = Object.assign({}, r);
    const iId = out.item_id ?? out.program_id;
    const pId = out.participant_id ?? out.student_id;
    const item = iId != null ? cache.itemsById[String(iId)] : null;
    const part = pId != null ? cache.partsById[String(pId)] : null;

    if (out.item_id == null && iId != null) out.item_id = iId;
    if (out.participant_id == null && pId != null) out.participant_id = pId;
    if ((out.team_id == null || out.team_id === '') && part && part.team_id != null) {
      out.team_id = part.team_id;
    }
    if (!out.wing) out.wing = (item && item.wing) || fallbackWing || activeWing;
    if (!out.created_at && out.registered_at) out.created_at = out.registered_at;
    if (!out.registered_at && out.created_at) out.registered_at = out.created_at;
    return out;
  }

  function invalidateRegCache() {
    cache.regByWing = {};
    cache.dataVersion++;
  }

  async function fetchRegistrationsViaRpc(teamInfo, wing = activeWing, force = false) {
    const w = wing || activeWing;
    const slot = cache.regByWing[w];
    if (!force && slot && slot.rows && Date.now() - slot.ts < 3000) {
      return slot.rows;
    }
    if (!force && slot && slot.promise) {
      return slot.promise;
    }

    const promise = (async () => {
      await ensureRefData(false);
      let raw = null;
      const params = {
        p_team_id: String(teamInfo.team.id),
        p_pin: String(teamInfo.pin || ''),
        p_wing: w
      };

      try {
        const res = await rawRpcPost('team_get_all_registrations', params);
        if (Array.isArray(res)) raw = res;
      } catch (_) {}

      if (raw === null) {
        try {
          const res = await rawRpcPost('team_get_registrations', params);
          if (Array.isArray(res)) raw = res;
        } catch (_) {}
      }

      if (!Array.isArray(raw)) return null;

      const normalized = raw.map(r => normalizeRegRow(r, w));
      cache.regByWing[w] = { ts: Date.now(), rows: normalized, promise: null };
      if (cache.dataVersion === 0 && normalized.length > 0) cache.dataVersion = 1;
      return normalized;
    })().catch(() => null);

    cache.regByWing[w] = { ts: 0, rows: null, promise };
    return promise;
  }

  // =========================================================
  // 3. POSTGREST QUERY FILTER & FETCH / SUPABASE BRIDGE
  // =========================================================
  function applyPostgrestQuery(rows, params) {
    let out = rows.slice();

    params.forEach((val, key) => {
      if (['select', 'order', 'limit', 'offset', 'columns', 'apikey'].includes(key)) return;
      const v = String(val || '').trim();
      if (v.startsWith('eq.')) {
        const target = v.slice(3);
        out = out.filter(r => String(r[key] ?? '') === target);
      } else if (v.startsWith('neq.')) {
        const target = v.slice(4);
        out = out.filter(r => String(r[key] ?? '') !== target);
      } else if (v.startsWith('in.(') && v.endsWith(')')) {
        const set = new Set(v.slice(4, -1).split(',').map(s => s.trim().replace(/^"|"$/g, '')));
        out = out.filter(r => set.has(String(r[key] ?? '')));
      } else if (v === 'is.null') {
        out = out.filter(r => r[key] == null || r[key] === '');
      } else if (v === 'not.is.null') {
        out = out.filter(r => r[key] != null && r[key] !== '');
      }
    });

    const orderParam = params.get('order');
    if (orderParam) {
      const [col, dir] = orderParam.split('.');
      const desc = String(dir || '').toLowerCase() === 'desc';
      out.sort((a, b) => {
        const va = a[col] ?? '';
        const vb = b[col] ?? '';
        if (va === vb) return 0;
        return (va > vb ? 1 : -1) * (desc ? -1 : 1);
      });
    }

    const offset = parseInt(params.get('offset') || '0', 10);
    if (Number.isFinite(offset) && offset > 0) out = out.slice(offset);
    const limit = parseInt(params.get('limit') || '0', 10);
    if (Number.isFinite(limit) && limit > 0) out = out.slice(0, limit);

    const sel = String(params.get('select') || '');
    const needItems = /\bitems\s*(?:!inner)?\s*\(/i.test(sel);
    const needParts = /\bparticipants\s*(?:!inner)?\s*\(/i.test(sel);
    const needTeams = /\bteams\s*(?:!inner)?\s*\(/i.test(sel);

    if (needItems || needParts || needTeams) {
      out = out.map(r => {
        const copy = Object.assign({}, r);
        if (needItems) copy.items = cache.itemsById[String(r.item_id)] || null;
        if (needParts) copy.participants = cache.partsById[String(r.participant_id)] || null;
        if (needTeams) copy.teams = cache.teamsById[String(r.team_id)] || null;
        return copy;
      });
    }

    return out;
  }

  async function bridgedFetch(input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    if (method === 'POST' && /\/rest\/v1\/rpc\/team_(add|remove|update)_registration/i.test(rawUrl)) {
      const res = await origFetch(input, init);
      if (res.ok) {
        invalidateRegCache();
        setTimeout(async () => {
          const info = await resolveActiveTeamAndPin();
          if (info) {
            await fetchRegistrationsViaRpc(info, activeWing, true);
            scheduleAllViewsReconcile(100);
          }
        }, 120);
      }
      return res;
    }

    if ((method === 'GET' || method === 'HEAD') && /\/rest\/v1\/registrations(\?|$)/i.test(rawUrl)) {
      if (!isLoginScreenVisible()) {
        try {
          const teamInfo = await resolveActiveTeamAndPin();
          if (teamInfo) {
            const urlObj = new URL(rawUrl, window.location.origin);
            const params = urlObj.searchParams;
            const wingParam = String(params.get('wing') || '');
            const reqWing = wingParam.startsWith('eq.') ? wingParam.slice(3) : activeWing;

            const rpcRows = await fetchRegistrationsViaRpc(teamInfo, reqWing, false);
            if (Array.isArray(rpcRows)) {
              const filtered = applyPostgrestQuery(rpcRows, params);
              const range = filtered.length > 0 ? `0-${filtered.length - 1}/${filtered.length}` : '*/0';
              return new Response(method === 'HEAD' ? null : JSON.stringify(filtered), {
                status: 200,
                headers: {
                  'Content-Type': 'application/json; charset=utf-8',
                  'Content-Range': range
                }
              });
            }
          }
        } catch (_) {}
      }
    }

    return origFetch(input, init);
  }
  bridgedFetch.__trsbWrapped = true;

  window.fetch = bridgedFetch;
  function patchSupabaseClientFetch() {
    if (typeof window.db !== 'undefined' && window.db) {
      if (window.db.rest && window.db.rest.fetch && !window.db.rest.fetch.__trsbWrapped) {
        window.db.rest.fetch = bridgedFetch;
      }
      if (window.db.fetch && !window.db.fetch.__trsbWrapped) {
        window.db.fetch = bridgedFetch;
      }
    }
  }
  patchSupabaseClientFetch();

  // =========================================================
  // 4. LIVE TEAM STATS ENGINE (WITH PER-ITEM MINIMUM SHORTFALLS)
  // =========================================================
  function computeLiveTeamStats(team, allRpcRows) {
    const myTeamId = String(team.id);
    const wingItemsById = {};
    cache.items.forEach(it => {
      if (String(it.wing || 'Arts') === activeWing) wingItemsById[String(it.id)] = it;
    });

    const teamParts = cache.participants.filter(p => String(p.team_id) === myTeamId);
    const teamPartIds = new Set(teamParts.map(p => String(p.id)));

    const myRegs = (allRpcRows || []).filter(r => {
      if (!r || !wingItemsById[String(r.item_id)]) return false;
      return String(r.team_id) === myTeamId || teamPartIds.has(String(r.participant_id));
    });

    const regsByPartId = {};
    let topicRequired = 0;
    let topicSubmitted = 0;

    myRegs.forEach(r => {
      const it = wingItemsById[String(r.item_id)];
      if (it && it.requires_item_details) {
        topicRequired++;
        if (String(r.item_title || '').trim()) topicSubmitted++;
      }
      const pk = String(r.participant_id || '');
      if (!pk) return;
      if (!regsByPartId[pk]) regsByPartId[pk] = [];
      regsByPartId[pk].push(r);
    });

    const stuStatsById = {};
    const stuStatsByAdm = {};
    const catStatsById = {};
    const catStatsByName = {};

    cache.categories.forEach(c => {
      const obj = { cat: c, students: 0, entries: 0, incomplete: 0 };
      catStatsById[String(c.id)] = obj;
      catStatsByName[String(c.name || '').trim().toUpperCase()] = obj;
    });

    let totalIncomplete = 0;
    let totalStageShort = 0;
    let totalNsShort = 0;
    let totalMinMet = 0;
    let totalLimitReached = 0;

    teamParts.forEach(p => {
      const pid = String(p.id);
      const cid = String(p.category_id || '');
      const cat = cache.catsById[cid] || null;
      const lim = getCatLimits(cat);
      const regs = regsByPartId[pid] || [];

      let stageCnt = 0;
      let nonStageCnt = 0;
      let sportsCnt = 0;
      let groupCnt = 0;

      const progList = [];
      regs.forEach(r => {
        const it = wingItemsById[String(r.item_id)];
        if (!it) return;
        const isGrp = isExcludedFromIndividualCount(it, cache.catsById);
        if (isGrp) {
          groupCnt++;
        } else if (isSports) {
          sportsCnt++;
        } else if (isNonStageItem(it)) {
          nonStageCnt++;
        } else {
          stageCnt++;
        }
        progList.push({ reg: r, item: it, isGrp });
      });

      const indTotal = isSports ? sportsCnt : (stageCnt + nonStageCnt);
      const stageMaxed = !isSports && stageCnt >= lim.maxStage;
      const nonStageMaxed = !isSports && nonStageCnt >= lim.maxNonStage;
      const sportsMaxed = isSports && sportsCnt >= lim.maxSports;
      const totalMaxed = lim.maxTotal > 0 && indTotal >= lim.maxTotal;

      const stageShort = !isSports && lim.minStage > 0 && stageCnt < lim.minStage;
      const stageNeed = stageShort ? (lim.minStage - stageCnt) : 0;
      const stageMet = !isSports && ((lim.minStage > 0 && stageCnt >= lim.minStage) || (lim.minStage === 0 && stageCnt > 0));

      const nsShort = !isSports && lim.minNonStage > 0 && nonStageCnt < lim.minNonStage;
      const nsNeed = nsShort ? (lim.minNonStage - nonStageCnt) : 0;
      const nsMet = !isSports && ((lim.minNonStage > 0 && nonStageCnt >= lim.minNonStage) || (lim.minNonStage === 0 && nonStageCnt > 0));

      const sportsShort = isSports && lim.minSports > 0 && sportsCnt < lim.minSports;
      const sportsNeed = sportsShort ? (lim.minSports - sportsCnt) : 0;
      const sportsMet = isSports && ((lim.minSports > 0 && sportsCnt >= lim.minSports) || (lim.minSports === 0 && sportsCnt > 0));

      const isLimitReached = isSports
        ? (sportsMaxed || totalMaxed)
        : ((stageMaxed && nonStageMaxed) || totalMaxed);

      let incomplete = false;
      if (isSports) {
        incomplete = lim.minSports > 0 ? sportsShort : sportsCnt === 0;
      } else {
        const hasMin = lim.minStage > 0 || lim.minNonStage > 0;
        incomplete = hasMin ? (stageShort || nsShort) : (indTotal === 0);
      }

      if (stageShort) totalStageShort++;
      if (nsShort) totalNsShort++;

      let colorTier = 'blue';
      if (incomplete) {
        colorTier = 'red';
        totalIncomplete++;
      } else if (isLimitReached) {
        colorTier = 'black';
        totalLimitReached++;
      } else {
        colorTier = 'blue';
        totalMinMet++;
      }

      const info = {
        p, cat, lim, regs, progList,
        stageCnt, nonStageCnt, sportsCnt, groupCnt, indTotal,
        totalEntries: progList.length,
        stageMaxed, nonStageMaxed, sportsMaxed, totalMaxed,
        stageShort, stageNeed, stageMet,
        nsShort, nsNeed, nsMet,
        sportsShort, sportsNeed, sportsMet,
        isLimitReached,
        incomplete,
        colorTier
      };
      stuStatsById[pid] = info;
      const adm = getAdmNo(p).toLowerCase();
      if (adm) stuStatsByAdm[adm] = info;

      if (catStatsById[cid]) {
        catStatsById[cid].students++;
        if (incomplete) catStatsById[cid].incomplete++;
      }
    });

    myRegs.forEach(r => {
      const it = wingItemsById[String(r.item_id)];
      const part = cache.partsById[String(r.participant_id)];
      const cid = String((it && it.category_id) || (part && part.category_id) || '');
      if (catStatsById[cid]) catStatsById[cid].entries++;
    });

    return {
      team,
      totalStudents: teamParts.length,
      totalEntries: myRegs.length,
      totalIncomplete,
      totalStageShort,
      totalNsShort,
      totalMinMet,
      totalLimitReached,
      topicRequired,
      topicSubmitted,
      stuStatsById,
      stuStatsByAdm,
      catStatsById,
      catStatsByName
    };
  }

  // =========================================================
  // 5A. RECONCILE "My Dashboard" — TOP KPI CARDS + CATEGORY-WISE SUMMARY
  // =========================================================
  function findKpiCardFromLabel(labelEl) {
    let cur = labelEl.parentElement;
    let steps = 0;
    while (cur && cur !== document.body && steps++ < 4) {
      const txt = (cur.textContent || '').trim();
      const hasMultipleCards =
        /TEAM\s+STUDENTS/i.test(txt) && /INCOMPLETE\s+STUDENTS/i.test(txt);
      if (hasMultipleCards) return null;

      const numEl = Array.from(cur.querySelectorAll('div, span, p, h1, h2, h3, strong')).find(el =>
        el !== labelEl &&
        el.children.length === 0 &&
        /^\d+$/.test((el.textContent || '').trim())
      );
      if (numEl) return { card: cur, numEl };
      cur = cur.parentElement;
    }
    return null;
  }

  function reconcileDashboardView(stats) {
    const isDark = document.body.classList.contains('fest-dark');
    const allLeaves = Array.from(document.querySelectorAll('div, span, p, h2, h3, h4')).filter(el =>
      el.offsetParent !== null &&
      el.children.length === 0 &&
      !el.closest('#tprStudioRoot') &&
      !el.closest('#rvhOtherTeamsRoot')
    );

    allLeaves.forEach(el => {
      const txt = (el.textContent || '').trim();
      if (!txt || txt.length > 42) return;

      if (/^(ARTS|SPORTS)\s+REGISTRATIONS$/i.test(txt) || /^(ARTS|SPORTS|TOTAL)\s+ENTRIES$/i.test(txt)) {
        const hit = findKpiCardFromLabel(el);
        if (hit) {
          const desired = String(stats.totalEntries);
          if (hit.numEl.textContent.trim() !== desired) hit.numEl.textContent = desired;
          const subEl = Array.from(hit.card.querySelectorAll('div, span, p')).find(s =>
            s.children.length === 0 && /Song\/Topic\s+submitted/i.test(s.textContent || '')
          );
          if (subEl) {
            const subDesired = `${stats.topicSubmitted}/${stats.topicRequired} Song/Topic submitted`;
            if (subEl.textContent.trim() !== subDesired) subEl.textContent = subDesired;
          }
        }
      }

      if (/^INCOMPLETE\s+STUDENTS$/i.test(txt)) {
        const hit = findKpiCardFromLabel(el);
        if (hit) {
          const desired = String(stats.totalIncomplete);
          if (hit.numEl.textContent.trim() !== desired) hit.numEl.textContent = desired;
          if (stats.totalIncomplete === 0) {
            hit.numEl.style.setProperty('color', '#1d4ed8', 'important');
            hit.card.style.setProperty('border-color', '#93c5fd', 'important');
          } else {
            hit.numEl.style.setProperty('color', '#dc2626', 'important');
          }
        }
      }
    });

    const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, div')).filter(el =>
      el.offsetParent !== null &&
      el.children.length <= 3 &&
      /Category-wise\s+Summary/i.test((el.textContent || '').trim()) &&
      (el.textContent || '').trim().length < 90
    );

    headings.forEach(h => {
      const card = h.parentElement?.querySelector('table') ? h.parentElement : h.parentElement?.parentElement;
      const tbl = card && card.querySelector('table');
      if (!tbl || tbl.offsetParent === null) return;

      const ths = Array.from(tbl.querySelectorAll('thead th')).map(th => (th.textContent || '').trim().toUpperCase());
      const catCol = ths.findIndex(t => t.includes('CATEGORY'));
      const entCol = ths.findIndex(t => t.includes('ENTRIES'));
      const incCol = ths.findIndex(t => t.includes('INCOMPLETE'));
      if (catCol < 0 || (entCol < 0 && incCol < 0)) return;

      Array.from(tbl.querySelectorAll('tbody tr')).forEach(tr => {
        const tds = Array.from(tr.querySelectorAll('td'));
        if (tds.length <= Math.max(catCol, entCol, incCol)) return;
        const rawCat = (tds[catCol].textContent || '').trim();
        const catNameOnly = rawCat.replace(/\s*\([^)]*\)\s*$/, '').trim().toUpperCase();
        const cStat = stats.catStatsByName[catNameOnly];
        if (!cStat) return;

        if (entCol >= 0) {
          const desiredEnt = String(cStat.entries);
          if (tds[entCol].textContent.trim() !== desiredEnt) tds[entCol].textContent = desiredEnt;
        }
        if (incCol >= 0) {
          const cell = tds[incCol];
          const pill = cell.querySelector('span, div') || cell;
          const desiredInc = String(cStat.incomplete);
          if (pill.textContent.trim() !== desiredInc) pill.textContent = desiredInc;
          stylePill(pill, cStat.incomplete === 0 ? 'blue' : 'err', isDark);
        }
      });
    });
  }

  // =========================================================
  // 5B. RECONCILE "Team Participants" — FULL 3-COLOR ROW (INCLUDING STUDENT NAME!)
  // =========================================================
  function matchesQuickFilter(sInfo, f) {
    if (f === 'all') return true;
    if (f === 'incomplete') return sInfo.incomplete;
    if (f === 'stage_short') return sInfo.stageShort;
    if (f === 'ns_short') return sInfo.nsShort;
    if (f === 'blue') return sInfo.colorTier === 'blue';
    if (f === 'black') return sInfo.colorTier === 'black';
    return true;
  }

  function reconcileTeamParticipantsView(stats) {
    const tpHeading = Array.from(document.querySelectorAll('h1, h2, h3, div')).find(el =>
      el.offsetParent !== null &&
      !el.closest('#tprStudioRoot') &&
      !el.closest('#rvhOtherTeamsRoot') &&
      el.children.length <= 3 &&
      /Team\s+Participants\s*\(\d+\s*\/\s*\d+\)/i.test((el.textContent || '').trim()) &&
      (el.textContent || '').trim().length < 95
    );
    if (!tpHeading) return;

    injectBridgeStyles();

    let panel = tpHeading.parentElement;
    let steps = 0;
    while (panel && panel !== document.body && !panel.querySelector('table') && steps++ < 6) {
      panel = panel.parentElement;
    }
    if (!panel) return;

    const subEls = Array.from(panel.querySelectorAll('p, div, span')).filter(el =>
      el.offsetParent !== null &&
      !el.closest('table') &&
      /\(\d+\s+incomplete\)/i.test(el.textContent || '') &&
      (el.textContent || '').length < 220
    );
    subEls.forEach(el => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (/\(\d+\s+incomplete\)/i.test(node.nodeValue || '')) {
          const updated = node.nodeValue.replace(/\(\d+\s+incomplete\)/i, `(${stats.totalIncomplete} incomplete)`);
          if (node.nodeValue !== updated) node.nodeValue = updated;
        }
      }
    });

    let legend = panel.querySelector('.trsb-legend-bar');
    if (!legend && subEls[0]) {
      legend = document.createElement('div');
      legend.className = 'trsb-legend-bar';
      subEls[0].insertAdjacentElement('afterend', legend);
    }
    if (legend) {
      const lgSig = `${stats.totalStudents}_${stats.totalIncomplete}_${stats.totalStageShort}_${stats.totalNsShort}_${stats.totalMinMet}_${stats.totalLimitReached}_${tpQuickFilter}`;
      if (legend.dataset.trsbLgSig !== lgSig) {
        legend.dataset.trsbLgSig = lgSig;
        legend.innerHTML = `
          <button type="button" class="trsb-lg-btn trsb-lg-all ${tpQuickFilter === 'all' ? 'active' : ''}" data-trsb-qf="all">👥 All (${stats.totalStudents})</button>
          <button type="button" class="trsb-lg-btn trsb-lg-red ${tpQuickFilter === 'incomplete' ? 'active' : ''}" data-trsb-qf="incomplete">🔴 Below Min (${stats.totalIncomplete})</button>
          ${!isSports ? `
            <button type="button" class="trsb-lg-btn trsb-lg-warn ${tpQuickFilter === 'stage_short' ? 'active' : ''}" data-trsb-qf="stage_short">🎭 Stage Min Short (${stats.totalStageShort})</button>
            <button type="button" class="trsb-lg-btn trsb-lg-warn ${tpQuickFilter === 'ns_short' ? 'active' : ''}" data-trsb-qf="ns_short">✍️ Non-Stage Min Short (${stats.totalNsShort})</button>
          ` : ''}
          <button type="button" class="trsb-lg-btn trsb-lg-blue ${tpQuickFilter === 'blue' ? 'active' : ''}" data-trsb-qf="blue">🔵 Min Reached (${stats.totalMinMet})</button>
          <button type="button" class="trsb-lg-btn trsb-lg-black ${tpQuickFilter === 'black' ? 'active' : ''}" data-trsb-qf="black">⚫ Limit Full (${stats.totalLimitReached})</button>
        `;
        legend.querySelectorAll('[data-trsb-qf]').forEach(b => {
          b.onclick = () => {
            tpQuickFilter = b.dataset.trsbQf;
            legend.dataset.trsbLgSig = '';
            runAllViewsReconcile();
          };
        });
      }
    }

    const tbl = panel.querySelector('table');
    if (!tbl) return;

    const ths = Array.from(tbl.querySelectorAll('thead th')).map(th => (th.textContent || '').trim().toUpperCase());
    const admCol = ths.findIndex(t => t.includes('ADMISSION') || t.includes('ADM'));
    const nameCol = ths.findIndex(t => t.includes('STUDENT') || t.includes('NAME'));
    const stageCol = ths.findIndex(t => t.includes('STAGE') && !t.includes('NON-STAGE'));
    const nsCol = ths.findIndex(t => t.includes('NON-STAGE'));
    const sportsCol = ths.findIndex(t => t.includes('SPORTS'));
    const totCol = ths.findIndex(t => t.includes('TOTAL'));
    const statusCol = ths.findIndex(t => t.includes('STATUS'));

    if (admCol < 0 || nameCol < 0) return;

    const isDark = document.body.classList.contains('fest-dark');
    const statusSel = Array.from(panel.querySelectorAll('select')).find(sel =>
      /All\s+Status/i.test(sel.textContent || '')
    );
    const statusFilterVal = statusSel ? String(statusSel.value || '').toLowerCase() : '';

    Array.from(tbl.querySelectorAll('tbody tr')).forEach(tr => {
      const tds = Array.from(tr.querySelectorAll('td'));
      if (tds.length <= Math.max(admCol, nameCol)) return;

      const admRaw = (tds[admCol].textContent || '').trim().replace(/^#/, '');
      if (!admRaw) return;
      const admKey = admRaw.toLowerCase();
      const sInfo = stats.stuStatsByAdm[admKey];
      if (!sInfo) return;

      tr.dataset.trsbTpAdm = admKey;

      const hideByDropdown = statusFilterVal === 'incomplete' && !sInfo.incomplete;
      const hideByQuick = !matchesQuickFilter(sInfo, tpQuickFilter);
      if (hideByDropdown || hideByQuick) {
        tr.style.setProperty('display', 'none', 'important');
        return;
      } else if (tr.style.display === 'none') {
        tr.style.removeProperty('display');
      }

      const sig = `${sInfo.stageCnt}_${sInfo.nonStageCnt}_${sInfo.sportsCnt}_${sInfo.groupCnt}_${sInfo.totalEntries}_${sInfo.colorTier}_${sInfo.stageShort}_${sInfo.nsShort}_${isDark}_v2`;
      if (tr.dataset.trsbTpSig === sig) return;
      tr.dataset.trsbTpSig = sig;

      const pal = getTierPalette(sInfo.colorTier, isDark);

      tr.classList.remove('trsb-row-blue', 'trsb-row-black', 'trsb-row-red');
      tr.classList.add(
        sInfo.colorTier === 'black'
          ? 'trsb-row-black'
          : (sInfo.colorTier === 'blue' ? 'trsb-row-blue' : 'trsb-row-red')
      );

      // Update Name column text & add shortfall badge if incomplete
      const nameTd = tds[nameCol];
      nameTd.querySelector('.trsb-name-alert')?.remove();

      const subLeaf = Array.from(nameTd.querySelectorAll('div, span, small, p')).find(el =>
        el.children.length === 0 && /\d+\s+(Arts|Sports)\s+programs?\s+registered/i.test(el.textContent || '')
      );
      if (subLeaf) {
        subLeaf.textContent = `${sInfo.totalEntries} ${activeWing} program${sInfo.totalEntries === 1 ? '' : 's'} registered${sInfo.groupCnt > 0 ? ` (${sInfo.indTotal} Ind + ${sInfo.groupCnt} Grp)` : ''}`;
      }

      const resetPill = el => {
        if (!el) return;
        el.style.removeProperty('background-color');
        el.style.removeProperty('color');
        el.style.removeProperty('-webkit-text-fill-color');
        el.style.removeProperty('border-color');
        el.classList.remove('trsb-pill-met', 'trsb-pill-short');
        el.classList.add('trsb-pill');
      };

      // STAGE column
      if (stageCol >= 0 && tds[stageCol]) {
        const pill = tds[stageCol].querySelector('span, div') || tds[stageCol];
        resetPill(pill);
        if (sInfo.stageShort) {
          pill.textContent = `⚠️ ${sInfo.stageCnt}/${sInfo.lim.maxStage} • Min ${sInfo.lim.minStage}`;
          pill.classList.add('trsb-pill-short');
        } else if (sInfo.incomplete && sInfo.stageMet) {
          pill.textContent = `✓ ${sInfo.stageCnt}/${sInfo.lim.maxStage}`;
          pill.classList.add('trsb-pill-met');
        } else {
          pill.textContent = `${sInfo.stageCnt}/${sInfo.lim.maxStage}`;
        }
      }

      // NON-STAGE column
      if (nsCol >= 0 && tds[nsCol]) {
        const pill = tds[nsCol].querySelector('span, div') || tds[nsCol];
        resetPill(pill);
        if (sInfo.nsShort) {
          pill.textContent = `⚠️ ${sInfo.nonStageCnt}/${sInfo.lim.maxNonStage} • Min ${sInfo.lim.minNonStage}`;
          pill.classList.add('trsb-pill-short');
        } else if (sInfo.incomplete && sInfo.nsMet) {
          pill.textContent = `✓ ${sInfo.nonStageCnt}/${sInfo.lim.maxNonStage}`;
          pill.classList.add('trsb-pill-met');
        } else {
          pill.textContent = `${sInfo.nonStageCnt}/${sInfo.lim.maxNonStage}`;
        }
      }

      // SPORTS column
      if (sportsCol >= 0 && tds[sportsCol]) {
        const pill = tds[sportsCol].querySelector('span, div') || tds[sportsCol];
        resetPill(pill);
        if (sInfo.sportsShort) {
          pill.textContent = `⚠️ ${sInfo.sportsCnt}/${sInfo.lim.maxSports} • Min ${sInfo.lim.minSports}`;
          pill.classList.add('trsb-pill-short');
        } else {
          pill.textContent = `${sInfo.sportsCnt}/${sInfo.lim.maxSports}`;
        }
      }

      // TOTAL column
      if (totCol >= 0 && tds[totCol]) {
        const totCell = tds[totCol];
        totCell.querySelector('.trsb-tp-grp')?.remove();
        const pill = totCell.querySelector('span, div') || totCell;
        resetPill(pill);
        pill.textContent = String(sInfo.indTotal);

        if (sInfo.groupCnt > 0) {
          const gp = document.createElement('span');
          gp.className = 'trsb-tp-grp trsb-pill';
          gp.textContent = `+${sInfo.groupCnt} Grp`;
          gp.title = 'Group / Team / General / Kulliya programs';
          gp.style.cssText = 'display:inline-block;margin-left:4px;padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:800;white-space:nowrap;';
          totCell.appendChild(gp);
        }
      }

      // STATUS column
      if (statusCol >= 0 && tds[statusCol]) {
        const pill = tds[statusCol].querySelector('span, div') || tds[statusCol];
        resetPill(pill);
        pill.textContent = buildStatusRequirementText(sInfo);
        if (sInfo.incomplete && (sInfo.stageShort || sInfo.nsShort || sInfo.sportsShort)) {
          pill.classList.add('trsb-pill-short');
        }
      }

      // FORCE inline !important text color across ALL cells (fixes stubborn inline red Student Name like NASEEF!)
      tds.forEach(td => {
        forceTextColorOnTree(td, pal.text, '.trsb-name-alert, .trsb-pill-met, .trsb-pill-short');
      });

      // Now attach the crisp crimson shortfall badge next to Student Name (after forcing tree color)
      const alertTxt = buildNameShortfallBadgeText(sInfo);
      if (alertTxt) {
        const nameAnchor =
          nameTd.querySelector('a, button, span[onclick], strong') ||
          Array.from(nameTd.querySelectorAll('div, span')).find(el =>
            el.children.length === 0 &&
            (el.textContent || '').trim().length > 0 &&
            !/programs?\s+registered/i.test(el.textContent || '')
          );
        const badge = document.createElement('span');
        badge.className = 'trsb-name-alert';
        badge.textContent = alertTxt;
        if (nameAnchor && nameAnchor.parentElement) {
          nameAnchor.insertAdjacentElement('afterend', badge);
        } else {
          nameTd.appendChild(badge);
        }
      }
    });
  }

  // =========================================================
  // 5C. UNIFIED 3-COLOR STYLING IN "Program Registration" (#tprStudioRoot)
  //     (Right-Side Live Student Cards + Left-Side Filled Slot Cards)
  // =========================================================
  function reconcileProgramRegCards(stats) {
    const tprRoot = document.getElementById('tprStudioRoot');
    if (!tprRoot || tprRoot.offsetParent === null) return;
    const isDark = document.body.classList.contains('fest-dark');

    // 1) Right-side Individual Counts Student Cards
    tprRoot.querySelectorAll('.tpr-stu-card[data-tpr-stu-card]').forEach(card => {
      const pid = String(card.dataset.tprStuCard || '');
      const sInfo = stats.stuStatsById[pid];
      if (!sInfo) return;

      const sig = `${sInfo.stageCnt}_${sInfo.nonStageCnt}_${sInfo.sportsCnt}_${sInfo.colorTier}_${sInfo.stageShort}_${sInfo.nsShort}_${isDark}_v2`;
      if (card.dataset.trsbTprSig === sig) return;
      card.dataset.trsbTprSig = sig;

      const pal = getTierPalette(sInfo.colorTier, isDark);
      card.classList.remove('ok', 'maxed', 'trsb-card-blue', 'trsb-card-black', 'trsb-card-red');
      card.classList.add(
        sInfo.colorTier === 'black' ? 'trsb-card-black' : (sInfo.colorTier === 'blue' ? 'trsb-card-blue' : 'trsb-card-red')
      );

      // Color student Adm No, Name, Initials & Category badge to match Blue / Black / Red
      const topEl = card.querySelector('.tpr-stu-top');
      if (topEl) {
        forceTextColorOnTree(topEl, pal.text, '');
        const avInit = topEl.querySelector('.tpr-avatar-init');
        if (avInit) {
          avInit.style.setProperty('background-color', pal.pillBg, 'important');
          avInit.style.setProperty('border', `1px solid ${pal.pillBorder}`, 'important');
        }
        const catBadge = topEl.querySelector('.tpr-badge');
        if (catBadge) {
          catBadge.style.setProperty('background-color', pal.pillBg, 'important');
          catBadge.style.setProperty('border', `1px solid ${pal.pillBorder}`, 'important');
        }
      }

      card.querySelector('.trsb-tpr-short-bar')?.remove();
      const alertTxt = buildNameShortfallBadgeText(sInfo);
      if (alertTxt) {
        const bar = document.createElement('div');
        bar.className = 'trsb-tpr-short-bar';
        bar.textContent = alertTxt;
        if (topEl) topEl.insertAdjacentElement('afterend', bar);
        else card.insertBefore(bar, card.firstChild);
      }

      // Style pills consistently (Blue / Black / Red + sharp crimson on missing item)
      card.querySelectorAll('.tpr-cnt-pill').forEach(pill => {
        const t = (pill.textContent || '').trim();
        if (/Grp:/i.test(t)) {
          stylePill(pill, sInfo.colorTier, isDark);
          return;
        }
        if (!isSports && /Stg:\s*\d+\/\d+/i.test(t)) {
          if (sInfo.stageShort) {
            pill.textContent = `⚠️ Stg: ${sInfo.stageCnt}/${sInfo.lim.maxStage} (Min ${sInfo.lim.minStage})`;
            pill.style.setProperty('background-color', '#dc2626', 'important');
            pill.style.setProperty('color', '#ffffff', 'important');
            pill.style.setProperty('-webkit-text-fill-color', '#ffffff', 'important');
            pill.style.setProperty('border-color', '#991b1b', 'important');
          } else {
            pill.textContent = `✓ Stg: ${sInfo.stageCnt}/${sInfo.lim.maxStage}`;
            stylePill(pill, sInfo.colorTier === 'black' ? 'black' : 'blue', isDark);
          }
        } else if (!isSports && /NS:\s*\d+\/\d+/i.test(t)) {
          if (sInfo.nsShort) {
            pill.textContent = `⚠️ NS: ${sInfo.nonStageCnt}/${sInfo.lim.maxNonStage} (Min ${sInfo.lim.minNonStage})`;
            pill.style.setProperty('background-color', '#dc2626', 'important');
            pill.style.setProperty('color', '#ffffff', 'important');
            pill.style.setProperty('-webkit-text-fill-color', '#ffffff', 'important');
            pill.style.setProperty('border-color', '#991b1b', 'important');
          } else {
            pill.textContent = `✓ NS: ${sInfo.nonStageCnt}/${sInfo.lim.maxNonStage}`;
            stylePill(pill, sInfo.colorTier === 'black' ? 'black' : 'blue', isDark);
          }
        } else if (isSports && /Sprt:\s*\d+\/\d+/i.test(t)) {
          if (sInfo.sportsShort) {
            pill.textContent = `⚠️ Sprt: ${sInfo.sportsCnt}/${sInfo.lim.maxSports} (Min ${sInfo.lim.minSports})`;
            pill.style.setProperty('background-color', '#dc2626', 'important');
            pill.style.setProperty('color', '#ffffff', 'important');
            pill.style.setProperty('-webkit-text-fill-color', '#ffffff', 'important');
            pill.style.setProperty('border-color', '#991b1b', 'important');
          } else {
            pill.textContent = `✓ Sprt: ${sInfo.sportsCnt}/${sInfo.lim.maxSports}`;
            stylePill(pill, sInfo.colorTier === 'black' ? 'black' : 'blue', isDark);
          }
        } else {
          stylePill(pill, sInfo.colorTier, isDark);
        }
      });
    });

    // 2) Left-side Filled Program Slot Cards (color student Adm No, Name & slot border to match Blue / Black / Red)
    tprRoot.querySelectorAll('.tpr-slot.filled').forEach(slot => {
      const m = (slot.textContent || '').match(/#([A-Za-z0-9_-]{1,12})/);
      if (!m) return;
      const sInfo = stats.stuStatsByAdm[m[1].trim().toLowerCase()];
      if (!sInfo) return;

      const sig = `${sInfo.colorTier}_${sInfo.stageCnt}_${sInfo.nonStageCnt}_${isDark}`;
      if (slot.dataset.trsbSlotSig === sig) return;
      slot.dataset.trsbSlotSig = sig;

      const pal = getTierPalette(sInfo.colorTier, isDark);
      slot.style.setProperty('background-color', pal.bg, 'important');
      slot.style.setProperty('border-color', pal.pillBorder, 'important');
      slot.style.setProperty('border-left', `4px solid ${pal.border}`, 'important');

      const rowEl = slot.querySelector('.tpr-slot-row');
      if (rowEl) {
        forceTextColorOnTree(rowEl, pal.text, 'button');
        const avInit = rowEl.querySelector('.tpr-avatar-init');
        if (avInit) {
          avInit.style.setProperty('background-color', pal.pillBg, 'important');
          avInit.style.setProperty('border', `1px solid ${pal.pillBorder}`, 'important');
        }
      }
    });
  }

  // Live Student Detail Popup
  function openLiveStudentPopup(sInfo) {
    document.getElementById('trsbStuModal')?.remove();
    const p = sInfo.p;
    const photo = getStudentPhoto(p);
    const initials = String(p.name || '?').trim().slice(0, 2).toUpperCase();
    const isDark = document.body.classList.contains('fest-dark');
    const pal = getTierPalette(sInfo.colorTier, isDark);
    const alertTxt = buildNameShortfallBadgeText(sInfo);

    const wrap = document.createElement('div');
    wrap.id = 'trsbStuModal';
    wrap.setAttribute('style', [
      'position:fixed !important',
      'inset:0 !important',
      'z-index:2147483647 !important',
      'background:rgba(2,6,23,0.78) !important',
      'backdrop-filter:blur(6px) !important',
      'display:flex !important',
      'align-items:center !important',
      'justify-content:center !important',
      'padding:16px !important',
      'font-family:"Plus Jakarta Sans",system-ui,sans-serif !important'
    ].join(';'));

    wrap.innerHTML = `
      <div style="background:${isDark ? '#0f172a' : '#ffffff'};color:${isDark ? '#f8fafc' : '#0f172a'};width:100%;max-width:540px;max-height:90vh;display:flex;flex-direction:column;border-radius:22px;overflow:hidden;box-shadow:0 28px 68px rgba(0,0,0,0.55);border:1.5px solid ${pal.border};">
        <div style="padding:15px 20px;background:${pal.bg};border-bottom:1px solid ${pal.pillBorder};display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <div style="display:flex;align-items:center;gap:12px;">
            ${photo
              ? `<img src="${esc(photo)}" style="width:50px;height:50px;border-radius:12px;object-fit:cover;border:2px solid ${pal.border};" />`
              : `<span style="width:50px;height:50px;border-radius:12px;background:${pal.pillBg};color:${pal.text};border:1px solid ${pal.pillBorder};display:inline-flex;align-items:center;justify-content:center;font-weight:900;font-size:17px;">${esc(initials)}</span>`
            }
            <div>
              <div style="font-size:11.5px;font-weight:800;color:${pal.text};">
                #${esc(getAdmNo(p))} • ${esc(sInfo.cat ? sInfo.cat.name : '—')}${getStudentClass(p) ? ' • ' + esc(getStudentClass(p)) : ''}
              </div>
              <h3 style="margin:2px 0 0;font-size:18px;font-weight:900;color:${pal.text};">${esc(p.name)}</h3>
            </div>
          </div>
          <button type="button" id="trsbStuX" style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:900;cursor:pointer;">✕</button>
        </div>

        <div style="padding:16px 20px;overflow-y:auto;flex:1;">
          ${alertTxt ? `
            <div style="margin-bottom:12px;padding:10px 13px;border-radius:12px;background:#dc2626;color:#ffffff;font-size:12.5px;font-weight:900;">
              ${esc(alertTxt)}
            </div>
          ` : ''}

          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px;">
            ${isSports
              ? `<span style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:800;background:${sInfo.sportsShort ? '#dc2626' : pal.pillBg};color:${sInfo.sportsShort ? '#ffffff' : pal.text};">⚽ Sports: ${sInfo.sportsCnt}/${sInfo.lim.maxSports}${sInfo.sportsShort ? ` (Min ${sInfo.lim.minSports})` : ''}</span>`
              : `<span style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:800;background:${sInfo.stageShort ? '#dc2626' : (sInfo.colorTier === 'black' ? pal.pillBg : '#dbeafe')};color:${sInfo.stageShort ? '#ffffff' : (sInfo.colorTier === 'black' ? pal.text : '#1d4ed8')};">${sInfo.stageShort ? '⚠️' : '✓'} Stage: ${sInfo.stageCnt}/${sInfo.lim.maxStage}${sInfo.stageShort ? ` (Min ${sInfo.lim.minStage})` : ''}</span>
                 <span style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:800;background:${sInfo.nsShort ? '#dc2626' : (sInfo.colorTier === 'black' ? pal.pillBg : '#dbeafe')};color:${sInfo.nsShort ? '#ffffff' : (sInfo.colorTier === 'black' ? pal.text : '#1d4ed8')};">${sInfo.nsShort ? '⚠️' : '✓'} Non-Stage: ${sInfo.nonStageCnt}/${sInfo.lim.maxNonStage}${sInfo.nsShort ? ` (Min ${sInfo.lim.minNonStage})` : ''}</span>`
            }
            <span style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:800;background:${pal.pillBg};color:${pal.text};">Ind. Total: ${sInfo.indTotal}</span>
            ${sInfo.groupCnt > 0 ? `<span style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:800;background:${pal.pillBg};color:${pal.text};">👥 Group / Gen: ${sInfo.groupCnt}</span>` : ''}
            <span style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:800;background:${pal.pillBg};color:${pal.text};">${esc(buildStatusRequirementText(sInfo))}</span>
          </div>

          <div style="font-size:12.5px;font-weight:900;margin-bottom:9px;">
            Registered ${activeWing} Programs (${sInfo.progList.length}):
          </div>
          ${sInfo.progList.length === 0
            ? `<div style="padding:14px;border-radius:12px;background:#fef2f2;color:#b91c1c;font-size:12.5px;font-weight:700;">No ${activeWing} programs registered yet.</div>`
            : `<div style="display:flex;flex-direction:column;gap:7px;">
                 ${sInfo.progList.map(({ reg, item, isGrp }, i) => {
                   const ts = formatRegTs(reg);
                   return `
                     <div style="padding:9px 12px;border-radius:12px;background:${isDark ? '#1e293b' : '#f8fafc'};border:1px solid ${isDark ? '#334155' : '#e2e8f0'};">
                       <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                         <div style="font-weight:900;font-size:13px;">
                           ${i + 1}. ${item.item_code ? `<span style="color:#4f46e5;">[${esc(item.item_code)}]</span> ` : ''}${esc(item.name)}
                         </div>
                         <span style="padding:2px 8px;border-radius:999px;font-size:10.5px;font-weight:800;background:${isGrp ? '#f3e8ff' : (isNonStageItem(item) ? '#fef3c7' : '#dbeafe')};color:${isGrp ? '#6b21a8' : (isNonStageItem(item) ? '#92400e' : '#1d4ed8')};white-space:nowrap;">
                           ${isGrp ? '👥 ' + esc(getItemType(item)) : (isSports ? '⚽ Sports' : (isNonStageItem(item) ? '✍️ Non-Stage' : '🎭 Stage'))}
                         </span>
                       </div>
                       ${reg.item_title ? `<div style="font-size:11.5px;font-weight:700;margin-top:3px;">🎵 ${esc(reg.item_title)}</div>` : ''}
                       ${ts ? `<div style="font-size:10.5px;opacity:0.72;font-weight:700;margin-top:3px;">🕒 Registered: ${esc(ts)}</div>` : ''}
                     </div>
                   `;
                 }).join('')}
               </div>`
          }
        </div>

        <div style="padding:12px 20px;border-top:1px solid ${isDark ? '#1e293b' : '#e2e8f0'};display:flex;justify-content:flex-end;">
          <button type="button" id="trsbStuCloseBtn" style="border:none;background:linear-gradient(135deg,#4f46e5,#6d28d9);color:#ffffff;padding:8px 18px;border-radius:10px;font-weight:800;cursor:pointer;">Close</button>
        </div>
      </div>
    `;
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.body.appendChild(wrap);
    document.getElementById('trsbStuX').onclick = () => wrap.remove();
    document.getElementById('trsbStuCloseBtn').onclick = () => wrap.remove();
  }

  // =========================================================
  // 5D. RECONCILE "Search — <TEAM>" CANDIDATE CARDS (UNIFIED 3-COLOR)
  // =========================================================
  function reconcileSearchView(stats) {
    const searchHeading = Array.from(document.querySelectorAll('h1, h2, h3, div')).find(el =>
      el.offsetParent !== null &&
      !el.closest('#tprStudioRoot') &&
      el.children.length <= 3 &&
      /^🔍?\s*Search\s*[—–-]/i.test((el.textContent || '').trim()) &&
      (el.textContent || '').trim().length < 70
    );
    if (!searchHeading) return;

    const searchBox = searchHeading.closest('section, main') || searchHeading.parentElement?.parentElement;
    if (!searchBox) return;
    const isDark = document.body.classList.contains('fest-dark');

    const candidates = Array.from(searchBox.querySelectorAll('div')).filter(el => {
      if (el.offsetParent === null) return false;
      const t = el.textContent || '';
      if (t.length < 12 || t.length > 1200) return false;
      const hasAdmBadge = /#[A-Za-z0-9_-]{1,12}/.test(t);
      const hasStatusPill = /(Stage:\s*\d+|Sports:\s*\d+|Incomplete|Complete|Minimum\s+Met|Limit\s+Full|Short)/i.test(t);
      const hasNestedCandidate = Array.from(el.children).some(c =>
        /#[A-Za-z0-9_-]{1,12}/.test(c.textContent || '') && /(Stage:\s*\d+|Sports:\s*\d+)/i.test(c.textContent || '')
      );
      return hasAdmBadge && hasStatusPill && !hasNestedCandidate;
    });

    candidates.forEach(card => {
      const admMatch = (card.textContent || '').match(/#([A-Za-z0-9_-]{1,12})/);
      if (!admMatch) return;
      const admKey = admMatch[1].trim().toLowerCase();
      const sInfo = stats.stuStatsByAdm[admKey];
      if (!sInfo) return;

      const sig = `${sInfo.stageCnt}_${sInfo.nonStageCnt}_${sInfo.sportsCnt}_${sInfo.groupCnt}_${sInfo.totalEntries}_${sInfo.colorTier}_${sInfo.stageShort}_${sInfo.nsShort}_${isDark}_v2`;
      if (card.dataset.trsbSig === sig) return;
      card.dataset.trsbSig = sig;

      const pal = getTierPalette(sInfo.colorTier, isDark);
      card.classList.remove('trsb-card-blue', 'trsb-card-black', 'trsb-card-red');
      card.classList.add(
        sInfo.colorTier === 'black' ? 'trsb-card-black' : (sInfo.colorTier === 'blue' ? 'trsb-card-blue' : 'trsb-card-red')
      );

      // Force card text (Student Name, Adm No, Category) to Blue / Black / Red
      forceTextColorOnTree(card, pal.text, '.trsb-search-name-alert, .trsb-search-progs');

      const leafEls = Array.from(card.querySelectorAll('span, div')).filter(el =>
        el.children.length === 0 && !el.closest('.trsb-search-progs')
      );
      leafEls.forEach(el => {
        const txt = (el.textContent || '').trim();
        if (!isSports && /Stage:\s*\d+/i.test(txt)) {
          if (sInfo.stageShort) {
            el.textContent = `⚠️ Stage: ${sInfo.stageCnt} (Min ${sInfo.lim.minStage})`;
            el.style.setProperty('background-color', '#dc2626', 'important');
            el.style.setProperty('color', '#ffffff', 'important');
            el.style.setProperty('-webkit-text-fill-color', '#ffffff', 'important');
          } else {
            el.textContent = `✓ Stage: ${sInfo.stageCnt}`;
            stylePill(el, sInfo.colorTier === 'black' ? 'black' : 'blue', isDark);
          }
        } else if (!isSports && /\bNS:\s*\d+/i.test(txt)) {
          if (sInfo.nsShort) {
            el.textContent = `⚠️ NS: ${sInfo.nonStageCnt} (Min ${sInfo.lim.minNonStage})`;
            el.style.setProperty('background-color', '#dc2626', 'important');
            el.style.setProperty('color', '#ffffff', 'important');
            el.style.setProperty('-webkit-text-fill-color', '#ffffff', 'important');
          } else {
            el.textContent = `✓ NS: ${sInfo.nonStageCnt}`;
            stylePill(el, sInfo.colorTier === 'black' ? 'black' : 'blue', isDark);
          }
        } else if (isSports && /Sports:\s*\d+/i.test(txt)) {
          if (sInfo.sportsShort) {
            el.textContent = `⚠️ Sports: ${sInfo.sportsCnt} (Min ${sInfo.lim.minSports})`;
            el.style.setProperty('background-color', '#dc2626', 'important');
            el.style.setProperty('color', '#ffffff', 'important');
            el.style.setProperty('-webkit-text-fill-color', '#ffffff', 'important');
          } else {
            el.textContent = `✓ Sports: ${sInfo.sportsCnt}`;
            stylePill(el, sInfo.colorTier === 'black' ? 'black' : 'blue', isDark);
          }
        } else if (/^(🔴\s*|✅\s*|🔵\s*|⚫\s*)?(Incomplete|Complete|Minimum\s+Met|Limit\s+Full|Stage|Non-Stage)/i.test(txt) && !/Stage:\s*\d+|NS:\s*\d+/i.test(txt)) {
          if (sInfo.colorTier === 'red') {
            el.textContent = buildStatusRequirementText(sInfo);
            el.style.setProperty('background-color', '#dc2626', 'important');
            el.style.setProperty('color', '#ffffff', 'important');
            el.style.setProperty('-webkit-text-fill-color', '#ffffff', 'important');
          } else if (sInfo.colorTier === 'black') {
            el.textContent = '⚫ Limit Full';
            stylePill(el, 'black', isDark);
          } else {
            el.textContent = '🔵 Minimum Met';
            stylePill(el, 'blue', isDark);
          }
        }
      });

      card.querySelector('.trsb-search-name-alert')?.remove();
      const alertTxt = buildNameShortfallBadgeText(sInfo);
      if (alertTxt) {
        const headerRow = card.firstElementChild;
        if (headerRow) {
          const alertBar = document.createElement('div');
          alertBar.className = 'trsb-search-name-alert';
          alertBar.textContent = alertTxt;
          alertBar.style.cssText = 'margin:6px 0 2px;display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:900;background:#dc2626 !important;color:#ffffff !important;-webkit-text-fill-color:#ffffff !important;';
          headerRow.insertAdjacentElement('afterend', alertBar);
        }
      }

      card.querySelector('.trsb-grp-pill')?.remove();
      if (sInfo.groupCnt > 0) {
        const statusEl = leafEls.find(el => /(Incomplete|Complete|Minimum\s+Met|Limit\s+Full|Short)/i.test(el.textContent || ''));
        if (statusEl && statusEl.parentElement) {
          const gp = document.createElement('span');
          gp.className = 'trsb-grp-pill';
          gp.textContent = `👥 Grp: ${sInfo.groupCnt}`;
          gp.style.cssText = `display:inline-flex;align-items:center;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:800;background:${pal.pillBg};color:${pal.text};border:1px solid ${pal.pillBorder};margin-right:4px;`;
          statusEl.parentElement.insertBefore(gp, statusEl);
        }
      }

      const noProgEl = Array.from(card.querySelectorAll('div, p, span')).find(el =>
        el.children.length === 0 && /No\s+(Arts|Sports)?\s*programs?\s+registered\s+yet/i.test((el.textContent || '').trim())
      );

      let progWrap = card.querySelector('.trsb-search-progs');
      if (sInfo.progList.length > 0) {
        if (noProgEl) noProgEl.style.display = 'none';
        if (!progWrap) {
          progWrap = document.createElement('div');
          progWrap.className = 'trsb-search-progs';
          progWrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;';
          if (noProgEl && noProgEl.parentElement) noProgEl.insertAdjacentElement('afterend', progWrap);
          else card.appendChild(progWrap);
        }
        progWrap.innerHTML = sInfo.progList.map(({ reg, item, isGrp }) => {
          const code = item.item_code ? `[${esc(item.item_code)}] ` : '';
          const tag = isGrp ? '👥 Grp' : (isSports ? '⚽' : (isNonStageItem(item) ? '✍️ NS' : '🎭 Stg'));
          const bg = isGrp ? '#f3e8ff' : (isNonStageItem(item) ? '#fef3c7' : '#e0e7ff');
          const clr = isGrp ? '#6b21a8' : (isNonStageItem(item) ? '#92400e' : '#3730a3');
          const ts = formatRegTs(reg);
          return `
            <span style="display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:9px;background:${bg};color:${clr};-webkit-text-fill-color:${clr};font-size:11.5px;font-weight:800;border:1px solid rgba(15,23,42,0.08);">
              <span>${tag}</span>
              <span>${code}${esc(item.name)}</span>
              ${ts ? `<span style="opacity:0.72;font-size:10px;font-weight:700;">• ${esc(ts)}</span>` : ''}
            </span>
          `;
        }).join('');
      } else {
        if (noProgEl) noProgEl.style.display = '';
        if (progWrap) progWrap.remove();
      }
    });
  }

  let reconcileTimer = null;
  function scheduleAllViewsReconcile(delay = 140) {
    clearTimeout(reconcileTimer);
    reconcileTimer = setTimeout(runAllViewsReconcile, delay);
  }

  async function runAllViewsReconcile() {
    if (isLoginScreenVisible() || isReconcilingDom) return;
    patchSupabaseClientFetch();
    injectBridgeStyles();

    const teamInfo = await resolveActiveTeamAndPin();
    if (!teamInfo) return;

    const rpcRows = await fetchRegistrationsViaRpc(teamInfo, activeWing, false);
    if (!Array.isArray(rpcRows)) return;

    if (!cache.initialTeamEventDispatched && rpcRows.length > 0) {
      cache.initialTeamEventDispatched = true;
      window.dispatchEvent(new CustomEvent('fp:team-detected'));
    }

    const stats = computeLiveTeamStats(teamInfo.team, rpcRows);
    lastComputedStats = stats;

    isReconcilingDom = true;
    try {
      reconcileDashboardView(stats);
      reconcileTeamParticipantsView(stats);
      reconcileProgramRegCards(stats);
      reconcileSearchView(stats);
    } finally {
      isReconcilingDom = false;
    }
  }

  // =========================================================
  // 6. BOOTSTRAP & EVENT LISTENERS
  // =========================================================
  function boot() {
    patchSupabaseClientFetch();
    injectBridgeStyles();
    scheduleAllViewsReconcile(350);
    setTimeout(() => { patchSupabaseClientFetch(); runAllViewsReconcile(); }, 1100);
    setTimeout(runAllViewsReconcile, 2400);

    document.addEventListener('click', e => {
      const tr = e.target && e.target.closest('tr[data-trsb-tp-adm]');
      if (tr && lastComputedStats) {
        if (e.target.closest('button') && !/^[A-Za-z\s.'-]{2,}$/.test((e.target.closest('button').textContent || '').trim())) {
          return;
        }
        const td = e.target.closest('td');
        const tds = Array.from(tr.querySelectorAll('td'));
        if (td && tds.indexOf(td) === 1) {
          const sInfo = lastComputedStats.stuStatsByAdm[tr.dataset.trsbTpAdm];
          if (sInfo) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            openLiveStudentPopup(sInfo);
            return;
          }
        }
      }

      const btn = e.target && e.target.closest('button');
      if (!btn) return;
      if (btn.closest('aside, nav, [class*="sidebar" i]') || /Sync/i.test((btn.textContent || '').trim())) {
        if (/Sync/i.test((btn.textContent || '').trim())) invalidateRegCache();
        scheduleAllViewsReconcile(160);
        setTimeout(runAllViewsReconcile, 550);
      }
    }, true);

    document.addEventListener('input', e => {
      const el = e.target;
      if (el && el.tagName === 'INPUT' && !el.closest('#tprStudioRoot') && el.type !== 'password') {
        scheduleAllViewsReconcile(100);
      }
    }, true);

    document.addEventListener('change', e => {
      const el = e.target;
      if (el && el.tagName === 'SELECT' && !el.closest('#tprStudioRoot')) {
        scheduleAllViewsReconcile(120);
      }
    }, true);

    window.addEventListener('fp:team-detected', () => {
      scheduleAllViewsReconcile(250);
    });

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      if (isLoginScreenVisible() || isReconcilingDom) return;
      clearTimeout(obsTimer);
      obsTimer = setTimeout(runAllViewsReconcile, 220);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();