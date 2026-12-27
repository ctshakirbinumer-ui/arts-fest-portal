// admin-smooth-performance.js - Admin Portal Instant Menu Switching, True 60fps Smooth Scroll
// & Global Zero-Flicker Shield (Eliminates disappearing/reappearing menu flashes across all 17 Admin menus!)
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__aspModuleLoaded) return;
  window.__aspModuleLoaded = true;

  // =========================================================
  // 1. GLOBAL SCROLL-PAUSE & NAV-PRIORITY GUARDS
  // =========================================================
  let lastScrollPerfTs = 0;
  let navPriorityUntil = 0;

  window.__aspIsScrollingNow = function () {
    return (performance.now() - lastScrollPerfTs) < 260;
  };
  window.__aspIsNavBusy = function () {
    return performance.now() < navPriorityUntil;
  };
  window.__aspShouldYield = function () {
    return window.__aspIsScrollingNow() || window.__aspIsNavBusy();
  };

  function markScrollActivity() {
    lastScrollPerfTs = performance.now();
  }
  window.addEventListener('scroll', markScrollActivity, { passive: true, capture: true });
  window.addEventListener('wheel', markScrollActivity, { passive: true });
  window.addEventListener('touchmove', markScrollActivity, { passive: true });

  // Atomic Pre-Switch Cleanup: prevents stale custom-section hide flags from colliding when switching menus!
  const CUSTOM_HIDE_ATTRS = [
    'data-am-hidden-section',
    'data-cp-hidden-section',
    'data-clw-hidden-section',
    'data-kp-hidden-section'
  ];

  document.addEventListener('click', e => {
    const btn = e.target && e.target.closest('button');
    if (!btn) return;
    const inSidebar = Boolean(btn.closest('aside, nav, [id*="sidebar" i], [class*="sidebar" i]'));
    if (inSidebar) {
      navPriorityUntil = performance.now() + 520;
      // Clear stale hidden attributes from other custom sections atomically before the clicked menu opens
      document.querySelectorAll('[data-am-hidden-section="1"],[data-cp-hidden-section="1"],[data-clw-hidden-section="1"],[data-kp-hidden-section="1"]').forEach(el => {
        CUSTOM_HIDE_ATTRS.forEach(a => el.removeAttribute(a));
      });
    }
    const txt = (btn.textContent || '').trim();
    if (/(Sync|Refresh|Save|Add|Delete|Remove|Generate|Lock|Unlock|Publish|Approve|Revoke|Arts\s+Fest|Sports\s+Meet)/i.test(txt)) {
      clearReadCache();
    }
  }, true);

  // =========================================================
  // 2. SHARED ADMIN FETCH DEDUPLICATOR & 8-SECOND WARM CACHE
  // =========================================================
  const CACHE_TTL_MS = 8000;
  const inFlightGets = new Map();
  const warmReadCache = new Map();
  const baseFetch = window.fetch.bind(window);

  function clearReadCache() {
    warmReadCache.clear();
  }
  window.__aspClearReadCache = clearReadCache;

  function readHeaderValue(headers, name) {
    if (!headers) return '';
    const target = name.toLowerCase();
    if (typeof headers.get === 'function') return String(headers.get(name) || '');
    if (Array.isArray(headers)) {
      const pair = headers.find(([k]) => String(k || '').toLowerCase() === target);
      return pair ? String(pair[1] || '') : '';
    }
    if (typeof headers === 'object') {
      for (const k of Object.keys(headers)) {
        if (k.toLowerCase() === target) return String(headers[k] || '');
      }
    }
    return '';
  }

  function buildResponseFromRecord(rec) {
    const hdrs = new Headers();
    rec.headersEntries.forEach(([k, v]) => {
      try { hdrs.append(k, v); } catch (_) {}
    });
    return new Response(rec.bodyText, {
      status: rec.status,
      statusText: rec.statusText,
      headers: hdrs
    });
  }

  async function deduplicatedAdminFetch(input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    if (/\/auth\/v1\//i.test(rawUrl)) return baseFetch(input, init);

    const isRestUrl = /\/rest\/v1\//i.test(rawUrl);

    if (isRestUrl && method !== 'GET' && method !== 'HEAD') {
      clearReadCache();
      return baseFetch(input, init);
    }

    if (isRestUrl && method === 'GET') {
      const cacheMode = (init && init.cache) || (input && input.cache) || '';
      if (cacheMode === 'no-store') return baseFetch(input, init);

      const hdrs = (init && init.headers) || (input && input.headers) || null;
      const rangeHdr = readHeaderValue(hdrs, 'range');
      const preferHdr = readHeaderValue(hdrs, 'prefer');
      const acceptHdr = readHeaderValue(hdrs, 'accept');
      const authHdr = readHeaderValue(hdrs, 'authorization');
      const apiKeyHdr = readHeaderValue(hdrs, 'apikey');
      const authTag = authHdr && apiKeyHdr && authHdr !== `Bearer ${apiKeyHdr}` ? 'jwt' : 'anon';

      const cacheKey = `${rawUrl}::${rangeHdr}::${preferHdr}::${acceptHdr}::${authTag}`;

      const cached = warmReadCache.get(cacheKey);
      if (cached && (Date.now() - cached.ts) < CACHE_TTL_MS) {
        return buildResponseFromRecord(cached);
      }

      const pending = inFlightGets.get(cacheKey);
      if (pending) {
        const rec = await pending;
        return buildResponseFromRecord(rec);
      }

      const fetchPromise = (async () => {
        const res = await baseFetch(input, init);
        const bodyText = await res.text();
        const headersEntries = [];
        res.headers.forEach((v, k) => headersEntries.push([k, v]));
        const rec = {
          ok: res.ok,
          status: res.status,
          statusText: res.statusText,
          headersEntries,
          bodyText,
          ts: Date.now()
        };
        if (res.ok && bodyText.length < 4000000) {
          warmReadCache.set(cacheKey, rec);
        }
        return rec;
      })().finally(() => {
        inFlightGets.delete(cacheKey);
      });

      inFlightGets.set(cacheKey, fetchPromise);
      const rec = await fetchPromise;
      return buildResponseFromRecord(rec);
    }

    return baseFetch(input, init);
  }
  deduplicatedAdminFetch.__aspWrapped = true;

  window.fetch = deduplicatedAdminFetch;

  function patchSupabaseClientFetch() {
    if (typeof window.db !== 'undefined' && window.db) {
      if (window.db.rest && window.db.rest.fetch && !window.db.rest.fetch.__aspWrapped) {
        window.db.rest.fetch = deduplicatedAdminFetch;
      }
      if (window.db.fetch && !window.db.fetch.__aspWrapped) {
        window.db.fetch = deduplicatedAdminFetch;
      }
    }
  }
  patchSupabaseClientFetch();

  function bindAuthCacheReset() {
    if (window.__aspAuthResetBound) return;
    if (typeof db !== 'undefined' && db && db.auth && typeof db.auth.onAuthStateChange === 'function') {
      window.__aspAuthResetBound = true;
      db.auth.onAuthStateChange(() => {
        clearReadCache();
        inFlightGets.clear();
      });
    }
  }

  // =========================================================
  // 3. TRUE 60FPS SMOOTH SCROLL & GLOBAL ZERO-FLICKER CSS
  // =========================================================
  function injectPerformanceStyles() {
    let style = document.getElementById('aspPerfStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'aspPerfStyles';
      style.textContent = `
        /* A. Stable viewport scrollbar + zero fixed-background repaints */
        html {
          scrollbar-gutter: stable;
        }
        html,
        html body {
          background-attachment: scroll !important;
          scroll-behavior: auto !important;
          -webkit-overflow-scrolling: touch;
        }
        html body::before,
        html body::after {
          filter: none !important;
          backdrop-filter: none !important;
          -webkit-backdrop-filter: none !important;
        }

        /* B. Disable heavy backdrop-filter blurs on scrollable Admin containers */
        html body aside,
        html body nav,
        html body header,
        html body main,
        html body section,
        html body section > div,
        html body .card,
        html body .araf-shell,
        html body .araf-topbar,
        html body .ph-panel,
        html body .er-panel,
        html body .pr-panel,
        html body .sh-panel,
        html body #amUnifiedPartCard,
        html body #festWingSwitcherBar,
        html body table {
          backdrop-filter: none !important;
          -webkit-backdrop-filter: none !important;
        }

        /* C. Kill fade/pop/slide animations on Admin sections & sidebar buttons (eliminates menu blinking!) */
        html body main > section,
        html body section[id^="section-"],
        html body aside button,
        html body nav button,
        html body [id*="sidebar" i] button,
        html body [class*="sidebar" i] button {
          animation: none !important;
          transition: none !important;
        }

        /* D. Promote sticky sidebar & top bar to GPU compositor layers */
        html body aside,
        html body [id*="sidebar" i],
        html body [class*="sidebar" i],
        html body #festWingSwitcherBar {
          transform: translate3d(0, 0, 0);
          backface-visibility: hidden;
          will-change: transform;
        }

        html body aside,
        html body .araf-stu-list,
        html body #section-judging-list [style*="overflow-y"],
        html body #section-judging-list [style*="overflow: auto"],
        html body #section-judging-list [style*="overflow:auto"] {
          overscroll-behavior: contain;
        }

        /* E. Zero transition / box-shadow overhead inside large Admin tables */
        html body table tbody tr,
        html body table tbody tr td,
        html body table tbody tr td span,
        html body table tbody tr td div,
        html body table tbody tr td a,
        html body table tbody tr td button {
          transition: none !important;
          animation: none !important;
          box-shadow: none !important;
        }
        html body tbody tr {
          content-visibility: visible !important;
        }

        /* F. 0ms INSTANT CONTRAST LOCK FOR ALL ADMIN SECTIONS (prevents white-text flash!) */
        html body:not(.fest-dark) #section-judging-list,
        html body:not(.fest-dark) #amUnifiedPartCard {
          color: #0f172a !important;
        }
        html body:not(.fest-dark) #section-judging-list h1,
        html body:not(.fest-dark) #section-judging-list h2,
        html body:not(.fest-dark) #section-judging-list h3,
        html body:not(.fest-dark) #section-judging-list h4,
        html body:not(.fest-dark) #section-judging-list p,
        html body:not(.fest-dark) #section-judging-list label,
        html body:not(.fest-dark) #section-judging-list th,
        html body:not(.fest-dark) #section-judging-list td,
        html body:not(.fest-dark) #section-judging-list input,
        html body:not(.fest-dark) #section-judging-list select,
        html body:not(.fest-dark) #section-judging-list textarea,
        html body:not(.fest-dark) #section-judging-list option {
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
        }
        html body:not(.fest-dark) #section-judging-list input::placeholder,
        html body:not(.fest-dark) #section-judging-list textarea::placeholder {
          color: #64748b !important;
          -webkit-text-fill-color: #64748b !important;
        }

        html body.fest-dark #section-judging-list {
          color: #f8fafc !important;
        }
        html body.fest-dark #section-judging-list h1,
        html body.fest-dark #section-judging-list h2,
        html body.fest-dark #section-judging-list h3,
        html body.fest-dark #section-judging-list h4,
        html body.fest-dark #section-judging-list p,
        html body.fest-dark #section-judging-list label,
        html body.fest-dark #section-judging-list th,
        html body.fest-dark #section-judging-list td,
        html body.fest-dark #section-judging-list input,
        html body.fest-dark #section-judging-list select,
        html body.fest-dark #section-judging-list textarea {
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }

        html body #section-judging-list * {
          animation: none !important;
          transition: none !important;
        }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 4. SYNCHRONOUS PRE-PAINT STABILIZER FOR "8. Judging List"
  // =========================================================
  let judgingObsAttached = false;
  let isFixingJudging = false;
  let savedJudgingListScrollTop = 0;

  function parseRgb(str) {
    const m = String(str || '').match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) return null;
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
  }

  function calcLuminance(rgb) {
    if (!rgb) return 1;
    return (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  }

  function hasDarkOrGradientBg(el, stopAt) {
    let cur = el;
    let steps = 0;
    while (cur && cur !== stopAt && cur !== document.body && steps++ < 5) {
      const cs = getComputedStyle(cur);
      if (cs.backgroundImage && cs.backgroundImage !== 'none' && /gradient/i.test(cs.backgroundImage)) return true;
      const bg = parseRgb(cs.backgroundColor);
      if (bg && bg.a > 0.35) return calcLuminance(bg) < 0.48;
      cur = cur.parentElement;
    }
    return false;
  }

  function hasDirectText(el) {
    for (let n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3 && n.nodeValue && n.nodeValue.trim().length > 0) return true;
    }
    return false;
  }

  function findJudgingScrollList(sec) {
    if (!sec) return null;
    const divs = sec.querySelectorAll('div');
    for (let i = 0; i < divs.length; i++) {
      const d = divs[i];
      if (d.scrollHeight > d.clientHeight + 60 && d.clientHeight >= 180) return d;
    }
    return null;
  }

  function fixJudgingListPrePaint(sec) {
    if (!sec || isFixingJudging || sec.offsetParent === null) return;
    const isDark = document.body.classList.contains('fest-dark');

    isFixingJudging = true;
    try {
      if (savedJudgingListScrollTop > 0) {
        const listEl = findJudgingScrollList(sec);
        if (listEl && listEl.scrollTop === 0) listEl.scrollTop = savedJudgingListScrollTop;
      }
      if (isDark) return;

      const candidates = sec.querySelectorAll('button, div, span, a, strong, small');
      for (let i = 0; i < candidates.length; i++) {
        const el = candidates[i];
        if (!hasDirectText(el)) continue;
        const cs = getComputedStyle(el);
        const fg = parseRgb(cs.color);
        if (!fg || calcLuminance(fg) <= 0.62) continue;
        if (!hasDarkOrGradientBg(el, sec)) {
          el.style.setProperty('color', '#0f172a', 'important');
          el.style.setProperty('-webkit-text-fill-color', '#0f172a', 'important');
        }
      }
    } finally {
      isFixingJudging = false;
    }
  }

  function attachJudgingStabilizer() {
    const sec = document.getElementById('section-judging-list');
    if (!sec || judgingObsAttached) return;
    judgingObsAttached = true;

    sec.addEventListener('scroll', e => {
      const t = e.target;
      if (t && t.nodeType === 1 && t.scrollHeight > t.clientHeight + 60 && t.clientHeight >= 180) {
        savedJudgingListScrollTop = t.scrollTop;
      }
    }, { capture: true, passive: true });

    const jObs = new MutationObserver(() => {
      fixJudgingListPrePaint(sec);
    });
    jObs.observe(sec, { childList: true, subtree: true });
    fixJudgingListPrePaint(sec);
  }

  // =========================================================
  // 5. BOOTSTRAP
  // =========================================================
  function boot() {
    injectPerformanceStyles();
    patchSupabaseClientFetch();
    bindAuthCacheReset();
    attachJudgingStabilizer();

    setTimeout(() => {
      patchSupabaseClientFetch();
      bindAuthCacheReset();
      attachJudgingStabilizer();
    }, 350);

    setTimeout(() => {
      patchSupabaseClientFetch();
      bindAuthCacheReset();
      attachJudgingStabilizer();
    }, 1400);

    if (!judgingObsAttached && document.body) {
      const waitObs = new MutationObserver(() => {
        if (document.getElementById('section-judging-list')) {
          attachJudgingStabilizer();
          waitObs.disconnect();
        }
      });
      waitObs.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();