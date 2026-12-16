// team-reg-sync-bridge.js - Universal Secure RPC Read Bridge & Live Sync for Team Portal
// Fixes 0-count / "No Arts programs registered yet" across Team Portal:
// 1) Search (Candidate counts & registered programs list)
// 2) My Dashboard (Category-wise Summary Entries & Incomplete counts + KPIs)
// 3) Team Participants / Members & Alerts (Live Stage / Non-Stage / Total / Status sync)
// Keeps public.registrations 100% locked under RLS by routing reads through verified Supabase RPC!
(function () {
  const path = window.location.pathname.toLowerCase();
  if (!path.includes('team') || path.includes('admin')) return;
  if (window.__trsbModuleLoaded) return;
  window.__trsbModuleLoaded = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const origFetch = window.fetch.bind(window);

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
      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true
    });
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
    regByWing: {},       // wing -> { ts, rows, promise }
    dataVersion: 0,
    lastParticipantsSyncVersion: -1,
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

    // Check sessionStorage / localStorage JSON objects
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

    // DOM text matching fallback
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
  // 2. SECURE RPC REGISTRATIONS FETCHER (WITH SHORT CACHE & DEDUP)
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

      // Try all-teams read-only RPC first (covers View Other Teams + own team), then fall back to own-team RPC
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
  // 3. POSTGREST QUERY FILTER & EMBEDDED-JOIN ENGINE
  // =========================================================
  function applyPostgrestQuery(rows, params) {
    let out = rows.slice();

    // 1) Column filters: eq., neq., in.(...), is.null, not.is.null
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

    // 2) Ordering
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

    // 3) Offset & Limit
    const offset = parseInt(params.get('offset') || '0', 10);
    if (Number.isFinite(offset) && offset > 0) out = out.slice(offset);
    const limit = parseInt(params.get('limit') || '0', 10);
    if (Number.isFinite(limit) && limit > 0) out = out.slice(0, limit);

    // 4) Embedded relation joins if requested in select= (e.g. items(*), participants(*), teams(*))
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

  // =========================================================
  // 4. UNIVERSAL FETCH + SUPABASE CLIENT INTERCEPTOR
  // =========================================================
  async function bridgedFetch(input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    // Detect our own RPC write mutations so all other Team Portal views sync immediately!
    if (method === 'POST' && /\/rest\/v1\/rpc\/team_(add|remove|update)_registration/i.test(rawUrl)) {
      const res = await origFetch(input, init);
      if (res.ok) {
        invalidateRegCache();
        setTimeout(async () => {
          const info = await resolveActiveTeamAndPin();
          if (info) {
            await fetchRegistrationsViaRpc(info, activeWing, true);
            window.dispatchEvent(new CustomEvent('fp:team-detected'));
            scheduleAllViewsReconcile();
          }
        }, 120);
      }
      return res;
    }

    // Intercept GET / HEAD on /rest/v1/registrations -> serve via Secure RPC!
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

  // Patch both window.fetch AND Supabase JS client's internal fetch reference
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
  // 5. LIVE STATS COMPUTATION & STALE-VIEW RECONCILIATION
  //    (Guarantees Search, My Dashboard & Team Participants NEVER show stale 0s)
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
    myRegs.forEach(r => {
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
      let incomplete = false;
      if (isSports) {
        incomplete = lim.minSports > 0 ? sportsCnt < lim.minSports : sportsCnt === 0;
      } else {
        const hasMin = lim.minStage > 0 || lim.minNonStage > 0;
        incomplete = hasMin
          ? (stageCnt < lim.minStage || nonStageCnt < lim.minNonStage)
          : (indTotal === 0);
      }
      if (incomplete) totalIncomplete++;

      const info = {
        p, cat, lim, regs, progList,
        stageCnt, nonStageCnt, sportsCnt, groupCnt, indTotal,
        totalEntries: progList.length,
        incomplete
      };
      stuStatsById[pid] = info;
      const adm = getAdmNo(p).toLowerCase();
      if (adm) stuStatsByAdm[adm] = info;

      if (catStatsById[cid]) {
        catStatsById[cid].students++;
        if (incomplete) catStatsById[cid].incomplete++;
      }
    });

    // Count wing entries per category (by item category, falling back to student's category)
    myRegs.forEach(r => {
      const it = wingItemsById[String(r.item_id)];
      const part = cache.partsById[String(r.participant_id)];
      const cid = String((it && it.category_id) || (part && part.category_id) || '');
      if (catStatsById[cid]) catStatsById[cid].entries++;
    });

    return {
      totalStudents: teamParts.length,
      totalEntries: myRegs.length,
      totalIncomplete,
      stuStatsById,
      stuStatsByAdm,
      catStatsById,
      catStatsByName
    };
  }

  // A) Sync "Team Participants (Members & Alerts)" via its native Sync button once per data version
  function reconcileTeamParticipantsView(stats) {
    const syncBtn = Array.from(document.querySelectorAll('button')).find(b => {
      if (b.offsetParent === null) return false;
      if (b.closest('#tprStudioRoot') || b.closest('#rvhOtherTeamsRoot')) return false;
      if (!/^(🔄\s*)?Sync$/i.test((b.textContent || '').trim())) return false;
      const box = b.closest('section, div[id*="Studio" i], div[id*="Team" i], main') || b.parentElement?.parentElement;
      return Boolean(box && /Team\s+Participants/i.test(box.textContent || ''));
    });

    if (!syncBtn) return;

    const container = syncBtn.closest('section, div[id*="Studio" i], main') || syncBtn.parentElement?.parentElement;
    const txt = (container && container.textContent) || '';
    const looksStale =
      stats.totalEntries > 0 &&
      (
        new RegExp(`\\(${stats.totalStudents}\\s+incomplete\\)`, 'i').test(txt) ||
        cache.lastParticipantsSyncVersion !== cache.dataVersion
      );

    if (looksStale && cache.lastParticipantsSyncVersion !== cache.dataVersion) {
      cache.lastParticipantsSyncVersion = cache.dataVersion;
      try { syncBtn.click(); } catch (_) {}
    }
  }

  // B) Reconcile "My Dashboard -> Category-wise Summary" & KPI Cards
  function reconcileDashboardView(stats) {
    // 1. Category-wise Summary table
    const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, div')).filter(el =>
      el.offsetParent !== null &&
      el.children.length <= 3 &&
      /Category-wise\s+Summary/i.test((el.textContent || '').trim()) &&
      (el.textContent || '').trim().length < 90
    );

    headings.forEach(h => {
      const card = h.closest('section, div') && (h.parentElement?.querySelector('table') ? h.parentElement : h.parentElement?.parentElement);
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
          const curVal = String(tds[entCol].textContent || '').trim();
          if (curVal !== String(cStat.entries)) {
            tds[entCol].textContent = String(cStat.entries);
          }
        }
        if (incCol >= 0) {
          const cell = tds[incCol];
          const pill = cell.querySelector('span, div') || cell;
          const desired = String(cStat.incomplete);
          if (pill.textContent.trim() !== desired) {
            pill.textContent = desired;
            if (cStat.incomplete === 0) {
              pill.style.backgroundColor = '#dcfce7';
              pill.style.color = '#166534';
            } else {
              pill.style.backgroundColor = '#fee2e2';
              pill.style.color = '#b91c1c';
            }
          }
        }
      });
    });

    // 2. Top Dashboard KPI cards (Entries / Incomplete Students)
    if (stats.totalEntries > 0) {
      const allCards = Array.from(document.querySelectorAll('main div')).filter(d =>
        d.offsetParent !== null &&
        !d.closest('#tprStudioRoot') &&
        !d.closest('#rvhOtherTeamsRoot') &&
        d.children.length >= 2 &&
        d.children.length <= 5 &&
        (d.textContent || '').length < 110
      );

      allCards.forEach(card => {
        const txt = (card.textContent || '').trim();
        const numEl = Array.from(card.querySelectorAll('div, span, p, h2, h3')).find(el =>
          el.children.length === 0 && /^\d+$/.test((el.textContent || '').trim())
        );
        if (!numEl) return;

        if (/(Arts|Sports|Total)\s+Entries|Registered\s+Entries/i.test(txt) && numEl.textContent.trim() === '0') {
          numEl.textContent = String(stats.totalEntries);
        } else if (/Incomplete\s*(Students|Members)?/i.test(txt) && numEl.textContent.trim() === String(stats.totalStudents)) {
          numEl.textContent = String(stats.totalIncomplete);
        }
      });
    }
  }

  // C) Reconcile "Search — <TEAM>" Candidate Cards (live counts + registered programs list)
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

    // Locate candidate cards inside Search view
    const candidates = Array.from(searchBox.querySelectorAll('div')).filter(el => {
      if (el.offsetParent === null) return false;
      const t = el.textContent || '';
      if (t.length < 12 || t.length > 900) return false;
      const hasAdmBadge = /#[A-Za-z0-9_-]{1,12}/.test(t);
      const hasStatusPill = /(Stage:\s*\d+|Sports:\s*\d+|Incomplete|Complete|Registered)/i.test(t);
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

      const sig = `${sInfo.stageCnt}_${sInfo.nonStageCnt}_${sInfo.sportsCnt}_${sInfo.groupCnt}_${sInfo.totalEntries}_${sInfo.incomplete}`;
      if (card.dataset.trsbSig === sig) return;
      card.dataset.trsbSig = sig;

      // Update left border color
      card.style.borderLeftColor = sInfo.incomplete ? '#dc2626' : '#16a34a';

      // Update Stage / NS / Sports / Incomplete pills inside this card
      const leafEls = Array.from(card.querySelectorAll('span, div')).filter(el => el.children.length === 0);
      leafEls.forEach(el => {
        const txt = (el.textContent || '').trim();
        if (!isSports && /Stage:\s*\d+/i.test(txt)) {
          el.textContent = `🎭 Stage: ${sInfo.stageCnt}`;
        } else if (!isSports && /\bNS:\s*\d+/i.test(txt)) {
          el.textContent = `✍️ NS: ${sInfo.nonStageCnt}`;
        } else if (isSports && /Sports:\s*\d+/i.test(txt)) {
          el.textContent = `⚽ Sports: ${sInfo.sportsCnt}`;
        } else if (/^(🔴\s*|✅\s*)?(Incomplete|Complete)$/i.test(txt)) {
          if (sInfo.incomplete) {
            el.textContent = '🔴 Incomplete';
            el.style.backgroundColor = '#fee2e2';
            el.style.color = '#b91c1c';
          } else {
            el.textContent = '✅ Complete';
            el.style.backgroundColor = '#dcfce7';
            el.style.color = '#166534';
          }
        }
      });

      // Add a compact Grp pill if student has Group/General/Kulliya entries
      card.querySelector('.trsb-grp-pill')?.remove();
      if (sInfo.groupCnt > 0) {
        const statusEl = leafEls.find(el => /(Incomplete|Complete)/i.test(el.textContent || ''));
        if (statusEl && statusEl.parentElement) {
          const gp = document.createElement('span');
          gp.className = 'trsb-grp-pill';
          gp.textContent = `👥 Grp: ${sInfo.groupCnt}`;
          gp.style.cssText = 'display:inline-flex;align-items:center;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:800;background:#f3e8ff;color:#6b21a8;margin-right:4px;';
          statusEl.parentElement.insertBefore(gp, statusEl);
        }
      }

      // Replace "No Arts/Sports programs registered yet." with the live registered programs list!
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
    if (isLoginScreenVisible()) return;
    patchSupabaseClientFetch();

    const teamInfo = await resolveActiveTeamAndPin();
    if (!teamInfo) return;

    const rpcRows = await fetchRegistrationsViaRpc(teamInfo, activeWing, false);
    if (!Array.isArray(rpcRows)) return;

    // One-time trigger after first successful RPC load so early-booted modules refresh via our bridge
    if (!cache.initialTeamEventDispatched && rpcRows.length > 0) {
      cache.initialTeamEventDispatched = true;
      window.dispatchEvent(new CustomEvent('fp:team-detected'));
    }

    const stats = computeLiveTeamStats(teamInfo.team, rpcRows);
    reconcileTeamParticipantsView(stats);
    reconcileDashboardView(stats);
    reconcileSearchView(stats);
  }

  // =========================================================
  // 6. BOOTSTRAP & LISTENERS
  // =========================================================
  function boot() {
    patchSupabaseClientFetch();
    scheduleAllViewsReconcile(350);
    setTimeout(() => { patchSupabaseClientFetch(); runAllViewsReconcile(); }, 1100);
    setTimeout(runAllViewsReconcile, 2400);

    // Re-sync whenever user navigates sidebar tabs (My Dashboard, Team Participants, Search, etc.)
    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (!btn) return;
      if (btn.closest('aside, nav, [class*="sidebar" i]')) {
        scheduleAllViewsReconcile(160);
        setTimeout(runAllViewsReconcile, 550);
      }
    }, true);

    // Re-sync live as user types in Team Portal Search box
    document.addEventListener('input', e => {
      const el = e.target;
      if (el && el.tagName === 'INPUT' && !el.closest('#tprStudioRoot') && el.type !== 'password') {
        scheduleAllViewsReconcile(100);
      }
    }, true);

    window.addEventListener('fp:team-detected', () => {
      scheduleAllViewsReconcile(250);
    });

    // Lightweight DOM watcher for newly opened tabs / rendered tables
    let obsTimer = null;
    const obs = new MutationObserver(() => {
      if (isLoginScreenVisible()) return;
      clearTimeout(obsTimer);
      obsTimer = setTimeout(runAllViewsReconcile, 260);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();