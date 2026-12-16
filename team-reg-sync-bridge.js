// team-reg-sync-bridge.js - Universal Secure RPC Read Bridge & Live UI Reconciler for Team Portal
// Guarantees 100% live counts, registered programs & 3-Color Status Coding across ALL Team Portal screens:
// 1) My Dashboard -> Top KPI Cards (ARTS/SPORTS REGISTRATIONS, Song/Topic count, INCOMPLETE STUDENTS) + Category-wise Summary
// 2) Team Participants -> Live counts + Full-Row 3-Color Coding (Blue = Minimum Reached, Black = Limit Reached, Red = Below Minimum) + Click-for-Details Popup
// 3) Search -> Live Candidate Stage / NS / Grp / Complete status + Registered Programs list with timestamps
// Keeps public.registrations locked under RLS by reading exclusively through verified Supabase RPC!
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

  // Capture PIN at Team Login so RPC always authenticates smoothly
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

  function stylePill(el, tone) {
    if (!el) return;
    if (tone === 'blue') {
      el.style.setProperty('background-color', '#dbeafe', 'important');
      el.style.setProperty('color', '#1d4ed8', 'important');
      el.style.setProperty('-webkit-text-fill-color', '#1d4ed8', 'important');
      el.style.setProperty('border-color', '#93c5fd', 'important');
    } else if (tone === 'black') {
      el.style.setProperty('background-color', '#e2e8f0', 'important');
      el.style.setProperty('color', '#000000', 'important');
      el.style.setProperty('-webkit-text-fill-color', '#000000', 'important');
      el.style.setProperty('border-color', '#475569', 'important');
    } else if (tone === 'ok') {
      el.style.setProperty('background-color', '#dcfce7', 'important');
      el.style.setProperty('color', '#166534', 'important');
      el.style.setProperty('-webkit-text-fill-color', '#166534', 'important');
      el.style.setProperty('border-color', '#86efac', 'important');
    } else if (tone === 'max') {
      el.style.setProperty('background-color', '#fef3c7', 'important');
      el.style.setProperty('color', '#92400e', 'important');
      el.style.setProperty('-webkit-text-fill-color', '#92400e', 'important');
      el.style.setProperty('border-color', '#f59e0b', 'important');
    } else {
      el.style.setProperty('background-color', '#fee2e2', 'important');
      el.style.setProperty('color', '#b91c1c', 'important');
      el.style.setProperty('-webkit-text-fill-color', '#b91c1c', 'important');
      el.style.setProperty('border-color', '#fecaca', 'important');
    }
  }

  // =========================================================
  // 0. 3-COLOR ROW STYLES FOR TEAM PARTICIPANTS (BLUE / BLACK / RED)
  // =========================================================
  function injectBridgeStyles() {
    let style = document.getElementById('trsbColorStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'trsbColorStyles';
      style.textContent = `
        /* Compact Color Legend inside Team Participants */
        .trsb-legend-bar {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          align-items: center;
          margin: 6px 0 10px;
          font-size: 11.5px;
          font-weight: 800;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
        }
        .trsb-lg-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 3px 10px;
          border-radius: 999px;
          white-space: nowrap;
        }
        .trsb-lg-red { background: #fee2e2; color: #b91c1c; border: 1px solid #fca5a5; }
        .trsb-lg-blue { background: #dbeafe; color: #1d4ed8; border: 1px solid #93c5fd; }
        .trsb-lg-black { background: #e2e8f0; color: #000000; border: 1px solid #475569; }

        /* 1) BLUE ROW — Minimum Reached (not at full limit yet) */
        html body tr.trsb-row-blue,
        html body tr.trsb-row-blue td {
          background-color: #eff6ff !important;
          color: #1d4ed8 !important;
          -webkit-text-fill-color: #1d4ed8 !important;
        }
        html body tr.trsb-row-blue td:first-child {
          border-left: 4px solid #2563eb !important;
          color: #1e40af !important;
          -webkit-text-fill-color: #1e40af !important;
        }
        html body tr.trsb-row-blue td *,
        html body tr.trsb-row-blue td a,
        html body tr.trsb-row-blue td button {
          color: #1d4ed8 !important;
          -webkit-text-fill-color: #1d4ed8 !important;
        }
        html body tr.trsb-row-blue .trsb-pill {
          background-color: #dbeafe !important;
          color: #1e40af !important;
          -webkit-text-fill-color: #1e40af !important;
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
          color: #000000 !important;
          -webkit-text-fill-color: #000000 !important;
        }
        html body tr.trsb-row-black td *,
        html body tr.trsb-row-black td a,
        html body tr.trsb-row-black td button {
          color: #000000 !important;
          -webkit-text-fill-color: #000000 !important;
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
          color: #b91c1c !important;
          -webkit-text-fill-color: #b91c1c !important;
        }
        html body tr.trsb-row-red td *,
        html body tr.trsb-row-red td a,
        html body tr.trsb-row-red td button {
          color: #b91c1c !important;
          -webkit-text-fill-color: #b91c1c !important;
        }
        html body tr.trsb-row-red .trsb-pill {
          background-color: #fee2e2 !important;
          color: #b91c1c !important;
          -webkit-text-fill-color: #b91c1c !important;
          border: 1px solid #fca5a5 !important;
        }

        /* Dark Mode Readable Variants */
        html body.fest-dark tr.trsb-row-blue,
        html body.fest-dark tr.trsb-row-blue td {
          background-color: rgba(37, 99, 235, 0.16) !important;
          color: #93c5fd !important;
          -webkit-text-fill-color: #93c5fd !important;
        }
        html body.fest-dark tr.trsb-row-blue td *,
        html body.fest-dark tr.trsb-row-blue td a,
        html body.fest-dark tr.trsb-row-blue td button {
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
        html body.fest-dark tr.trsb-row-black td {
          background-color: rgba(15, 23, 42, 0.92) !important;
          color: #e2e8f0 !important;
          -webkit-text-fill-color: #e2e8f0 !important;
        }
        html body.fest-dark tr.trsb-row-black td:first-child {
          border-left: 4px solid #cbd5e1 !important;
        }
        html body.fest-dark tr.trsb-row-black td *,
        html body.fest-dark tr.trsb-row-black td a,
        html body.fest-dark tr.trsb-row-black td button {
          color: #e2e8f0 !important;
          -webkit-text-fill-color: #e2e8f0 !important;
        }
        html body.fest-dark tr.trsb-row-black .trsb-pill {
          background-color: #020617 !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          border-color: #64748b !important;
        }

        html body.fest-dark tr.trsb-row-red,
        html body.fest-dark tr.trsb-row-red td {
          background-color: rgba(220, 38, 38, 0.16) !important;
          color: #fca5a5 !important;
          -webkit-text-fill-color: #fca5a5 !important;
        }
        html body.fest-dark tr.trsb-row-red td *,
        html body.fest-dark tr.trsb-row-red td a,
        html body.fest-dark tr.trsb-row-red td button {
          color: #fca5a5 !important;
          -webkit-text-fill-color: #fca5a5 !important;
        }
        html body.fest-dark tr.trsb-row-red .trsb-pill {
          background-color: rgba(220, 38, 38, 0.28) !important;
          color: #fecaca !important;
          -webkit-text-fill-color: #fecaca !important;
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
  // 4. LIVE TEAM STATS ENGINE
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

      // Full Limit Reached:
      // - Sports: reached maxSports or maxTotal
      // - Arts: reached BOTH maxStage & maxNonStage, OR reached maxTotal (if configured)
      const isLimitReached = isSports
        ? (sportsMaxed || totalMaxed)
        : ((stageMaxed && nonStageMaxed) || totalMaxed);

      let incomplete = false;
      if (isSports) {
        incomplete = lim.minSports > 0 ? sportsCnt < lim.minSports : sportsCnt === 0;
      } else {
        const hasMin = lim.minStage > 0 || lim.minNonStage > 0;
        incomplete = hasMin
          ? (stageCnt < lim.minStage || nonStageCnt < lim.minNonStage)
          : (indTotal === 0);
      }

      // 3-State Color Tier: 'red' (below min), 'black' (limit full), 'blue' (min met)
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
          if (hit.numEl.textContent.trim() !== desired) {
            hit.numEl.textContent = desired;
          }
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
          if (hit.numEl.textContent.trim() !== desired) {
            hit.numEl.textContent = desired;
          }
          if (stats.totalIncomplete === 0) {
            hit.numEl.style.setProperty('color', '#16a34a', 'important');
            hit.card.style.setProperty('border-color', '#86efac', 'important');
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
          if (tds[entCol].textContent.trim() !== desiredEnt) {
            tds[entCol].textContent = desiredEnt;
          }
        }
        if (incCol >= 0) {
          const cell = tds[incCol];
          const pill = cell.querySelector('span, div') || cell;
          const desiredInc = String(cStat.incomplete);
          if (pill.textContent.trim() !== desiredInc) {
            pill.textContent = desiredInc;
          }
          stylePill(pill, cStat.incomplete === 0 ? 'ok' : 'err');
        }
      });
    });
  }

  // =========================================================
  // 5B. RECONCILE "Team Participants" — 3-COLOR FULL-ROW CODING
  //     BLUE = Minimum Reached | BLACK = Limit Reached | RED = Below Minimum
  // =========================================================
  function buildStatusRequirementText(sInfo) {
    if (!sInfo.incomplete) {
      return sInfo.isLimitReached ? '⚫ Limit Full' : '🔵 Minimum Met';
    }
    if (isSports) {
      return `🔴 Sports ${sInfo.sportsCnt}/${Math.max(1, sInfo.lim.minSports)}`;
    }
    const missing = [];
    if (sInfo.lim.minStage > 0 && sInfo.stageCnt < sInfo.lim.minStage) {
      missing.push(`Stage ${sInfo.stageCnt}/${sInfo.lim.minStage}`);
    }
    if (sInfo.lim.minNonStage > 0 && sInfo.nonStageCnt < sInfo.lim.minNonStage) {
      missing.push(`Non-Stage ${sInfo.nonStageCnt}/${sInfo.lim.minNonStage}`);
    }
    return missing.length ? `🔴 ${missing.join(', ')}` : '🔴 Not Registered';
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

    // 1) Update "(XX incomplete)" in the subtitle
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

    // 2) Add / update compact 3-color legend right below the subtitle
    let legend = panel.querySelector('.trsb-legend-bar');
    if (!legend && subEls[0]) {
      legend = document.createElement('div');
      legend.className = 'trsb-legend-bar';
      subEls[0].insertAdjacentElement('afterend', legend);
    }
    if (legend) {
      const lgHtml = `
        <span class="trsb-lg-pill trsb-lg-red">🔴 Below Minimum (${stats.totalIncomplete})</span>
        <span class="trsb-lg-pill trsb-lg-blue">🔵 Minimum Reached (${stats.totalMinMet})</span>
        <span class="trsb-lg-pill trsb-lg-black">⚫ Limit Reached (${stats.totalLimitReached})</span>
      `;
      if (legend.dataset.trsbLgSig !== `${stats.totalIncomplete}_${stats.totalMinMet}_${stats.totalLimitReached}`) {
        legend.dataset.trsbLgSig = `${stats.totalIncomplete}_${stats.totalMinMet}_${stats.totalLimitReached}`;
        legend.innerHTML = lgHtml;
      }
    }

    // 3) Reconcile every student row in the Team Participants table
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

      if (statusFilterVal === 'incomplete' && !sInfo.incomplete) {
        tr.style.setProperty('display', 'none', 'important');
        return;
      } else if (tr.style.display === 'none' && statusFilterVal !== 'incomplete') {
        tr.style.removeProperty('display');
      }

      const sig = `${sInfo.stageCnt}_${sInfo.nonStageCnt}_${sInfo.sportsCnt}_${sInfo.groupCnt}_${sInfo.totalEntries}_${sInfo.colorTier}_${isDark}`;
      if (tr.dataset.trsbTpSig === sig) return;
      tr.dataset.trsbTpSig = sig;

      // Apply exact 3-color CSS class to the entire row (colors ALL details of the student!)
      tr.classList.remove('trsb-row-blue', 'trsb-row-black', 'trsb-row-red');
      tr.style.removeProperty('background-color');
      tr.style.removeProperty('border-left-color');
      tds[0].style.removeProperty('border-left-color');
      tds[0].style.removeProperty('color');

      const rowCls =
        sInfo.colorTier === 'black'
          ? 'trsb-row-black'
          : (sInfo.colorTier === 'blue' ? 'trsb-row-blue' : 'trsb-row-red');
      tr.classList.add(rowCls);

      // Name column: update "X Arts programs registered" subtitle
      const nameTd = tds[nameCol];
      const subLeaf = Array.from(nameTd.querySelectorAll('div, span, small, p')).find(el =>
        el.children.length === 0 && /\d+\s+(Arts|Sports)\s+programs?\s+registered/i.test(el.textContent || '')
      );
      if (subLeaf) {
        subLeaf.textContent = `${sInfo.totalEntries} ${activeWing} program${sInfo.totalEntries === 1 ? '' : 's'} registered${sInfo.groupCnt > 0 ? ` (${sInfo.indTotal} Ind + ${sInfo.groupCnt} Grp)` : ''}`;
      }

      const clearInlineColors = el => {
        if (!el) return;
        el.style.removeProperty('background-color');
        el.style.removeProperty('color');
        el.style.removeProperty('-webkit-text-fill-color');
        el.style.removeProperty('border-color');
      };

      // Stage column
      if (stageCol >= 0 && tds[stageCol]) {
        const pill = tds[stageCol].querySelector('span, div') || tds[stageCol];
        pill.textContent = `${sInfo.stageCnt}/${sInfo.lim.maxStage}`;
        clearInlineColors(pill);
        pill.classList.add('trsb-pill');
      }

      // Non-Stage column
      if (nsCol >= 0 && tds[nsCol]) {
        const pill = tds[nsCol].querySelector('span, div') || tds[nsCol];
        pill.textContent = `${sInfo.nonStageCnt}/${sInfo.lim.maxNonStage}`;
        clearInlineColors(pill);
        pill.classList.add('trsb-pill');
      }

      // Sports column
      if (sportsCol >= 0 && tds[sportsCol]) {
        const pill = tds[sportsCol].querySelector('span, div') || tds[sportsCol];
        pill.textContent = `${sInfo.sportsCnt}/${sInfo.lim.maxSports}`;
        clearInlineColors(pill);
        pill.classList.add('trsb-pill');
      }

      // Total column (Individual total + optional Grp badge)
      if (totCol >= 0 && tds[totCol]) {
        const totCell = tds[totCol];
        totCell.querySelector('.trsb-tp-grp')?.remove();
        const pill = totCell.querySelector('span, div') || totCell;
        pill.textContent = String(sInfo.indTotal);
        clearInlineColors(pill);
        pill.classList.add('trsb-pill');

        if (sInfo.groupCnt > 0) {
          const gp = document.createElement('span');
          gp.className = 'trsb-tp-grp trsb-pill';
          gp.textContent = `+${sInfo.groupCnt} Grp`;
          gp.title = 'Group / Team / General / Kulliya programs';
          gp.style.cssText = 'display:inline-block;margin-left:4px;padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:800;white-space:nowrap;';
          totCell.appendChild(gp);
        }
      }

      // Status column
      if (statusCol >= 0 && tds[statusCol]) {
        const pill = tds[statusCol].querySelector('span, div') || tds[statusCol];
        pill.textContent = buildStatusRequirementText(sInfo);
        clearInlineColors(pill);
        pill.classList.add('trsb-pill');
      }
    });
  }

  // Live Student Detail Popup when clicking a student name inside Team Participants
  function openLiveStudentPopup(sInfo) {
    document.getElementById('trsbStuModal')?.remove();
    const p = sInfo.p;
    const photo = getStudentPhoto(p);
    const initials = String(p.name || '?').trim().slice(0, 2).toUpperCase();
    const isDark = document.body.classList.contains('fest-dark');

    const tierBg = sInfo.colorTier === 'black' ? '#e2e8f0' : (sInfo.colorTier === 'blue' ? '#dbeafe' : '#fee2e2');
    const tierClr = sInfo.colorTier === 'black' ? '#000000' : (sInfo.colorTier === 'blue' ? '#1d4ed8' : '#b91c1c');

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
      <div style="background:${isDark ? '#0f172a' : '#ffffff'};color:${isDark ? '#f8fafc' : '#0f172a'};width:100%;max-width:540px;max-height:90vh;display:flex;flex-direction:column;border-radius:22px;overflow:hidden;box-shadow:0 28px 68px rgba(0,0,0,0.55);border:1px solid ${isDark ? '#334155' : '#e2e8f0'};">
        <div style="padding:15px 20px;border-bottom:1px solid ${isDark ? '#1e293b' : '#e2e8f0'};display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <div style="display:flex;align-items:center;gap:12px;">
            ${photo
              ? `<img src="${esc(photo)}" style="width:50px;height:50px;border-radius:12px;object-fit:cover;border:1.5px solid ${tierClr};" />`
              : `<span style="width:50px;height:50px;border-radius:12px;background:${tierBg};color:${tierClr};display:inline-flex;align-items:center;justify-content:center;font-weight:900;font-size:17px;">${esc(initials)}</span>`
            }
            <div>
              <div style="font-size:11.5px;font-weight:800;color:${isDark ? '#93c5fd' : tierClr};">
                #${esc(getAdmNo(p))} • ${esc(sInfo.cat ? sInfo.cat.name : '—')}${getStudentClass(p) ? ' • ' + esc(getStudentClass(p)) : ''}
              </div>
              <h3 style="margin:2px 0 0;font-size:18px;font-weight:900;color:${isDark ? '#f8fafc' : tierClr};">${esc(p.name)}</h3>
            </div>
          </div>
          <button type="button" id="trsbStuX" style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:900;cursor:pointer;">✕</button>
        </div>

        <div style="padding:16px 20px;overflow-y:auto;flex:1;">
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px;">
            ${isSports
              ? `<span style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:800;background:${tierBg};color:${tierClr};">⚽ Sports: ${sInfo.sportsCnt}/${sInfo.lim.maxSports}</span>`
              : `<span style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:800;background:${tierBg};color:${tierClr};">🎭 Stage: ${sInfo.stageCnt}/${sInfo.lim.maxStage}</span>
                 <span style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:800;background:${tierBg};color:${tierClr};">✍️ Non-Stage: ${sInfo.nonStageCnt}/${sInfo.lim.maxNonStage}</span>`
            }
            <span style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:800;background:${tierBg};color:${tierClr};">Ind. Total: ${sInfo.indTotal}</span>
            ${sInfo.groupCnt > 0 ? `<span style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:800;background:${tierBg};color:${tierClr};">👥 Group / Gen: ${sInfo.groupCnt}</span>` : ''}
            <span style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:800;background:${tierBg};color:${tierClr};">${esc(buildStatusRequirementText(sInfo))}</span>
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
  // 5C. RECONCILE "Search — <TEAM>" CANDIDATE CARDS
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

    const candidates = Array.from(searchBox.querySelectorAll('div')).filter(el => {
      if (el.offsetParent === null) return false;
      const t = el.textContent || '';
      if (t.length < 12 || t.length > 900) return false;
      const hasAdmBadge = /#[A-Za-z0-9_-]{1,12}/.test(t);
      const hasStatusPill = /(Stage:\s*\d+|Sports:\s*\d+|Incomplete|Complete|Minimum\s+Met|Limit\s+Full|Registered)/i.test(t);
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

      const sig = `${sInfo.stageCnt}_${sInfo.nonStageCnt}_${sInfo.sportsCnt}_${sInfo.groupCnt}_${sInfo.totalEntries}_${sInfo.colorTier}`;
      if (card.dataset.trsbSig === sig) return;
      card.dataset.trsbSig = sig;

      card.style.borderLeftColor =
        sInfo.colorTier === 'black' ? '#000000' : (sInfo.colorTier === 'blue' ? '#2563eb' : '#dc2626');

      const leafEls = Array.from(card.querySelectorAll('span, div')).filter(el => el.children.length === 0);
      leafEls.forEach(el => {
        const txt = (el.textContent || '').trim();
        if (!isSports && /Stage:\s*\d+/i.test(txt)) {
          el.textContent = `🎭 Stage: ${sInfo.stageCnt}`;
        } else if (!isSports && /\bNS:\s*\d+/i.test(txt)) {
          el.textContent = `✍️ NS: ${sInfo.nonStageCnt}`;
        } else if (isSports && /Sports:\s*\d+/i.test(txt)) {
          el.textContent = `⚽ Sports: ${sInfo.sportsCnt}`;
        } else if (/^(🔴\s*|✅\s*|🔵\s*|⚫\s*)?(Incomplete|Complete|Minimum\s+Met|Limit\s+Full)$/i.test(txt)) {
          if (sInfo.colorTier === 'red') {
            el.textContent = '🔴 Incomplete';
            stylePill(el, 'err');
          } else if (sInfo.colorTier === 'black') {
            el.textContent = '⚫ Limit Full';
            stylePill(el, 'black');
          } else {
            el.textContent = '🔵 Minimum Met';
            stylePill(el, 'blue');
          }
        }
      });

      card.querySelector('.trsb-grp-pill')?.remove();
      if (sInfo.groupCnt > 0) {
        const statusEl = leafEls.find(el => /(Incomplete|Complete|Minimum\s+Met|Limit\s+Full)/i.test(el.textContent || ''));
        if (statusEl && statusEl.parentElement) {
          const gp = document.createElement('span');
          gp.className = 'trsb-grp-pill';
          gp.textContent = `👥 Grp: ${sInfo.groupCnt}`;
          gp.style.cssText = 'display:inline-flex;align-items:center;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:800;background:#f3e8ff;color:#6b21a8;margin-right:4px;';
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
            <span style="display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:9px;background:${bg};color:${clr};font-size:11.5px;font-weight:800;border:1px solid rgba(15,23,42,0.08);">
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