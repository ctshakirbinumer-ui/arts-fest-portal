// arts-sports-mode.js - Separates Arts & Sports + Enforces Published (P) Only on Public Website & TV
(function () {
  const STORAGE_KEY = 'fest_active_wing';
  const WING_TABLES = new Set(['items', 'registrations', 'results', 'stage_schedules']);

  const pathLower = window.location.pathname.toLowerCase();
  const isAdminPage = pathLower.includes('admin');
  const isTeamPortal = pathLower.includes('team-portal');
  const isPortalPage = pathLower.includes('portal');
  const isPrintOrCert = pathLower.includes('print') || pathLower.includes('certificates');
  const isPublicOnly = !isAdminPage && !isTeamPortal && !isPortalPage && !isPrintOrCert;

  // 1. Determine active mode from URL (?mode=sports / ?mode=arts) or localStorage
  function resolveInitialWing() {
    try {
      const params = new URLSearchParams(window.location.search);
      const q = (params.get('mode') || params.get('wing') || '').trim().toLowerCase();
      if (q === 'sports') {
        localStorage.setItem(STORAGE_KEY, 'Sports');
        return 'Sports';
      }
      if (q === 'arts') {
        localStorage.setItem(STORAGE_KEY, 'Arts');
        return 'Arts';
      }
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'Sports' || saved === 'Arts') return saved;
    } catch (_) {}
    return 'Arts';
  }

  const activeWing = resolveInitialWing();
  window.ACTIVE_FEST_WING = activeWing;

  window.switchFestWing = function (nextWing) {
    if (nextWing !== 'Arts' && nextWing !== 'Sports') return;
    if (nextWing === window.ACTIVE_FEST_WING) return;
    try {
      localStorage.setItem(STORAGE_KEY, nextWing);
      const url = new URL(window.location.href);
      url.searchParams.set('mode', nextWing.toLowerCase());
      window.location.href = url.toString();
    } catch (_) {
      window.location.reload();
    }
  };

  // Helpers to map Arts vs Sports basic details on fest_settings
  function mapFestRowForSports(row, forAdminForm) {
    if (!row || typeof row !== 'object') return row;
    const hasBasic = ('name' in row) || ('venue' in row) || ('year' in row) ||
                     ('sports_name' in row) || ('sports_venue' in row) || ('sports_year' in row);
    if (!hasBasic) return row;

    const copy = Object.assign({}, row);
    if (forAdminForm) {
      copy.name = row.sports_name || '';
      copy.venue = row.sports_venue || '';
      copy.year = row.sports_year || '';
    } else {
      copy.name = (row.sports_name && String(row.sports_name).trim())
        ? row.sports_name
        : (row.name || 'Sports Meet');
      copy.venue = (row.sports_venue && String(row.sports_venue).trim())
        ? row.sports_venue
        : (row.venue || '');
      copy.year = (row.sports_year && String(row.sports_year).trim())
        ? row.sports_year
        : (row.year || '');
    }
    return copy;
  }

  function remapFestWriteRow(row, isFreshInsert) {
    if (!row || typeof row !== 'object') return row;
    const hasBasic = ('name' in row) || ('venue' in row) || ('year' in row);
    if (!hasBasic) return row;

    const out = Object.assign({}, row);
    if ('name' in out) {
      out.sports_name = out.name;
      if (isFreshInsert) out.name = 'Arts Fest Portal';
      else delete out.name;
    }
    if ('venue' in out) {
      out.sports_venue = out.venue;
      if (isFreshInsert) out.venue = '';
      else delete out.venue;
    }
    if ('year' in out) {
      out.sports_year = out.year;
      if (isFreshInsert) out.year = '';
      else delete out.year;
    }
    return out;
  }

  // 2. Intercept /api/live and Supabase REST API calls (Wing Separation + Strict Published-Only Filter on Public/TV)
  const nativeFetch = window.fetch.bind(window);
  let itemMetaCache = { time: 0, promise: null };

  function getItemMetaMap() {
    const now = Date.now();
    if (itemMetaCache.promise && (now - itemMetaCache.time) < 15000) {
      return itemMetaCache.promise;
    }
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    if (!baseUrl || !apiKey) return Promise.resolve({});

    itemMetaCache.time = now;
    itemMetaCache.promise = nativeFetch(baseUrl + '/rest/v1/items?select=id,wing,result_status&_all_wings=1', {
      headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey }
    })
      .then(r => (r.ok ? r.json() : []))
      .then(rows => {
        const map = {};
        if (Array.isArray(rows)) {
          rows.forEach(it => {
            map[String(it.id)] = {
              wing: it.wing || 'Arts',
              result_status: String(it.result_status || 'not_entered').toLowerCase()
            };
          });
        }
        return map;
      })
      .catch(() => ({}));

    return itemMetaCache.promise;
  }

  function extractRowWing(row, metaMap) {
    if (!row || typeof row !== 'object') return 'Arts';
    if (row.wing) return row.wing;
    if (row.items && row.items.wing) return row.items.wing;
    if (row.item && row.item.wing) return row.item.wing;
    const itemId = row.item_id || (row.items && row.items.id) || (row.item && row.item.id);
    if (itemId && metaMap && metaMap[String(itemId)]) return metaMap[String(itemId)].wing;
    return 'Arts';
  }

  // Strictly TRUE only if the item's live result_status is 'published' (blocks Draft & CP)
  function isRowPublished(row, metaMap) {
    if (!row || typeof row !== 'object') return false;
    const itemId = row.item_id || (row.items && row.items.id) || (row.item && row.item.id);
    if (itemId && metaMap && metaMap[String(itemId)]) {
      return metaMap[String(itemId)].result_status === 'published';
    }
    const embeddedStatus =
      (row.items && row.items.result_status) ||
      (row.item && row.item.result_status);
    if (embeddedStatus) {
      return String(embeddedStatus).toLowerCase() === 'published';
    }
    return false;
  }

  function needsMetaMap(arr) {
    return Array.isArray(arr) && arr.length > 0 && arr.some(
      r => r && !r.wing && !(r.items && r.items.wing) && !(r.item && r.item.wing)
    );
  }

  window.fetch = async function (input, init) {
    let rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));

    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    // A) Filter Vercel CDN /api/live response by active wing + Published (P) only on Public Website
    if (rawUrl && /(^|\/)api\/live(\?|$)/.test(rawUrl)) {
      const res = await nativeFetch(input, init);
      if (!res.ok) return res;
      try {
        const data = await res.json();
        const metaMap = (isPublicOnly || needsMetaMap(data.results) || needsMetaMap(data.schedules))
          ? await getItemMetaMap()
          : null;

        if (activeWing === 'Sports' && data.fest) {
          data.fest = mapFestRowForSports(data.fest, false);
        }
        if (Array.isArray(data.results)) {
          data.results = data.results.filter(r => {
            if (extractRowWing(r, metaMap) !== activeWing) return false;
            if (isPublicOnly && !isRowPublished(r, metaMap)) return false;
            return true;
          });
        }
        if (Array.isArray(data.schedules)) {
          data.schedules = data.schedules.filter(s => extractRowWing(s, metaMap) === activeWing);
        }
        if (Array.isArray(data.items)) {
          data.items = data.items.filter(it => (it.wing || 'Arts') === activeWing);
        }

        return new Response(JSON.stringify(data), {
          status: res.status,
          statusText: res.statusText,
          headers: { 'Content-Type': 'application/json' }
        });
      } catch (_) {
        return res;
      }
    }

    // B) Filter & tag direct Supabase REST API calls
    if (rawUrl && rawUrl.includes('/rest/v1/')) {
      try {
        const parsed = new URL(rawUrl, window.location.origin);
        const match = parsed.pathname.match(/\/rest\/v1\/([a-zA-Z0-9_]+)$/);
        const tableName = match ? match[1] : null;

        // B1) Separate Arts / Sports Basic Details on fest_settings
        if (tableName === 'fest_settings' && activeWing === 'Sports') {
          if (method === 'GET') {
            const sel = parsed.searchParams.get('select') || '*';
            const wantsBasic = sel === '*' || /\b(name|venue|year)\b/.test(sel);
            if (wantsBasic) {
              if (sel !== '*' && !sel.includes('sports_name')) {
                parsed.searchParams.set('select', sel + ',sports_name,sports_venue,sports_year');
                const updatedUrl = parsed.toString();
                if (typeof input === 'string' || input instanceof URL) input = updatedUrl;
                else if (input instanceof Request) input = new Request(updatedUrl, input);
              }

              const res = await nativeFetch(input, init);
              if (!res.ok) return res;
              try {
                const json = await res.json();
                const mapped = Array.isArray(json)
                  ? json.map(r => mapFestRowForSports(r, isAdminPage))
                  : mapFestRowForSports(json, isAdminPage);

                const headers = new Headers({ 'Content-Type': 'application/json' });
                const cr = res.headers.get('content-range');
                if (cr) headers.set('content-range', cr);

                return new Response(JSON.stringify(mapped), {
                  status: res.status,
                  statusText: res.statusText,
                  headers
                });
              } catch (_) {
                return res;
              }
            }
          } else if ((method === 'PATCH' || method === 'PUT' || method === 'POST') && init && typeof init.body === 'string') {
            const payload = JSON.parse(init.body);
            const hasId = Array.isArray(payload)
              ? payload.some(r => r && r.id != null)
              : (payload && payload.id != null);
            const isFreshInsert = method === 'POST' && !hasId;

            const remapped = Array.isArray(payload)
              ? payload.map(r => remapFestWriteRow(r, isFreshInsert))
              : remapFestWriteRow(payload, isFreshInsert);

            init = Object.assign({}, init, { body: JSON.stringify(remapped) });
            const res = await nativeFetch(input, init);
            if (!res.ok) return res;

            const ct = (res.headers.get('content-type') || '').toLowerCase();
            if (ct.includes('application/json')) {
              try {
                const json = await res.json();
                const mapped = Array.isArray(json)
                  ? json.map(r => mapFestRowForSports(r, isAdminPage))
                  : mapFestRowForSports(json, isAdminPage);
                return new Response(JSON.stringify(mapped), {
                  status: res.status,
                  statusText: res.statusText,
                  headers: { 'Content-Type': 'application/json' }
                });
              } catch (_) {
                return res;
              }
            }
            return res;
          }
        }

        // B2) Wing-scoped tables: items, registrations, results, stage_schedules
        if (tableName && WING_TABLES.has(tableName)) {
          if (method === 'GET' || method === 'HEAD') {
            let changed = false;
            if (!parsed.searchParams.has('wing') && !parsed.searchParams.has('_all_wings')) {
              parsed.searchParams.set('wing', 'eq.' + activeWing);
              changed = true;
            }
            // Ensure item_id is included on public results queries so we can filter strictly by Published (P)
            if (isPublicOnly && method === 'GET' && tableName === 'results') {
              const sel = parsed.searchParams.get('select') || '*';
              if (sel !== '*' && !/\bitem_id\b/.test(sel)) {
                parsed.searchParams.set('select', sel + ',item_id');
                changed = true;
              }
            }
            if (changed) {
              const updatedUrl = parsed.toString();
              if (typeof input === 'string' || input instanceof URL) {
                input = updatedUrl;
              } else if (input instanceof Request) {
                input = new Request(updatedUrl, input);
              }
            }

            // Strictly strip Draft & CP results on Public Website
            if (isPublicOnly && method === 'GET' && tableName === 'results') {
              const [res, metaMap] = await Promise.all([nativeFetch(input, init), getItemMetaMap()]);
              if (!res.ok) return res;
              try {
                const json = await res.json();
                const filtered = Array.isArray(json)
                  ? json.filter(row => isRowPublished(row, metaMap))
                  : (isRowPublished(json, metaMap) ? json : null);

                const headers = new Headers({ 'Content-Type': 'application/json' });
                if (Array.isArray(filtered)) {
                  headers.set(
                    'content-range',
                    filtered.length ? `0-${filtered.length - 1}/${filtered.length}` : '*/0'
                  );
                }
                return new Response(JSON.stringify(filtered), {
                  status: res.status,
                  statusText: res.statusText,
                  headers
                });
              } catch (_) {
                return res;
              }
            }
          } else if (method === 'POST' && init && typeof init.body === 'string') {
            const payload = JSON.parse(init.body);
            if (Array.isArray(payload)) {
              payload.forEach(row => {
                if (row && typeof row === 'object' && !row.wing) row.wing = activeWing;
              });
            } else if (payload && typeof payload === 'object' && !payload.wing) {
              payload.wing = activeWing;
            }
            init = Object.assign({}, init, { body: JSON.stringify(payload) });
          }
        }
      } catch (_) {}
    }

    return nativeFetch(input, init);
  };

  // 3. Clearly label the "Festival Basic Details" form for Arts vs Sports in Admin Panel
  function enhanceFestDetailsUI() {
    if (!isAdminPage) return;
    const section = document.getElementById('section-fest');
    if (!section) return;

    const isSports = activeWing === 'Sports';
    const heading = Array.from(section.querySelectorAll('h2, h3')).find(
      h => !h.closest('#customPointRulesBox') && !h.closest('#psDashboardBox')
    );

    if (heading) {
      heading.textContent = isSports
        ? '⚽ Sports Meet — Basic Details'
        : '🎨 Arts Fest — Basic Details';

      if (!document.getElementById('fwFestModeHint')) {
        const hint = document.createElement('p');
        hint.id = 'fwFestModeHint';
        hint.style.cssText = 'font-size:12px;color:#64748b;margin:-6px 0 14px;font-weight:500;';
        hint.textContent = isSports
          ? 'Saved separately for Sports Meet — will not overwrite Arts Fest details.'
          : 'Saved separately for Arts Fest — will not overwrite Sports Meet details.';
        heading.insertAdjacentElement('afterend', hint);
      }
    }

    const nameInp = document.getElementById('festName');
    const venueInp = document.getElementById('festVenue');
    const yearInp = document.getElementById('festYear');
    if (isSports) {
      if (nameInp) nameInp.placeholder = 'e.g. Annual Sports Meet 2026';
      if (venueInp) venueInp.placeholder = 'e.g. College Stadium / Ground';
      if (yearInp) yearInp.placeholder = 'e.g. 2026';
    }

    const saveBtn = Array.from(section.querySelectorAll('button')).find(
      b => !b.closest('#customPointRulesBox') && !b.closest('#psDashboardBox') && !b.closest('#fbLogoUploaderBox') && /save/i.test(b.textContent)
    );
    if (saveBtn) {
      saveBtn.textContent = isSports ? '💾 Save Sports Details' : '💾 Save Arts Details';
    }
  }

  // 4. Inject Arts / Sports Mode Switcher Bar at top of every page
  function injectSwitcherUI() {
    if (document.getElementById('festWingSwitcherBar')) return;

    const style = document.createElement('style');
    style.textContent = `
      #festWingSwitcherBar {
        position: sticky;
        top: 0;
        z-index: 900;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        gap: 10px;
        padding: 8px 14px;
        font-family: system-ui, -apple-system, sans-serif;
        border-bottom: 1px solid rgba(255,255,255,0.18);
        background: ${activeWing === 'Sports' ? '#065f46' : '#312e81'};
        color: #ffffff;
        box-shadow: 0 2px 8px rgba(0,0,0,0.12);
      }
      .fw-pill-group {
        display: inline-flex;
        background: rgba(0,0,0,0.22);
        padding: 3px;
        border-radius: 999px;
        gap: 4px;
      }
      .fw-btn {
        border: none;
        cursor: pointer;
        padding: 6px 16px;
        border-radius: 999px;
        font-size: 13px;
        font-weight: 700;
        transition: all 0.18s ease;
        background: transparent;
        color: rgba(255,255,255,0.82);
      }
      .fw-btn:hover {
        color: #ffffff;
        background: rgba(255,255,255,0.12);
      }
      .fw-btn.active-arts {
        background: #ffffff;
        color: #3730a3;
        box-shadow: 0 1px 4px rgba(0,0,0,0.18);
      }
      .fw-btn.active-sports {
        background: #ffffff;
        color: #047857;
        box-shadow: 0 1px 4px rgba(0,0,0,0.18);
      }
      .fw-status {
        font-size: 12px;
        font-weight: 600;
        padding: 4px 10px;
        border-radius: 999px;
        background: rgba(255,255,255,0.16);
        color: #ffffff;
      }
      @media print {
        #festWingSwitcherBar { display: none !important; }
      }
    `;
    document.head.appendChild(style);

    const statusText = activeWing === 'Sports'
      ? (isAdminPage ? 'Mode: SPORTS (Separate Details, Items & Points)' : 'Viewing: Sports Meet Official Published Results')
      : (isAdminPage ? 'Mode: ARTS (Separate Details, Items & Points)' : 'Viewing: Arts Fest Official Published Results');

    const bar = document.createElement('div');
    bar.id = 'festWingSwitcherBar';
    bar.innerHTML = `
      <div class="fw-pill-group" role="tablist" aria-label="Switch Arts or Sports">
        <button type="button" class="fw-btn ${activeWing === 'Arts' ? 'active-arts' : ''}" onclick="switchFestWing('Arts')">
          🎨 Arts Fest
        </button>
        <button type="button" class="fw-btn ${activeWing === 'Sports' ? 'active-sports' : ''}" onclick="switchFestWing('Sports')">
          ⚽ Sports Meet
        </button>
      </div>
      <span class="fw-status">${statusText}</span>
    `;

    document.body.insertBefore(bar, document.body.firstChild);
    document.body.dataset.festWing = activeWing;

    if (activeWing === 'Sports') {
      document.title = document.title.replace(/Arts Fest/i, 'Sports Meet');
    }

    enhanceFestDetailsUI();
    setTimeout(enhanceFestDetailsUI, 350);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectSwitcherUI);
  } else {
    injectSwitcherUI();
  }
})();