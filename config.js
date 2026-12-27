const SUPABASE_URL = 'https://djudjnrvlkbosvluksbe.supabase.co';
const SUPABASE_KEY = 'sb_publishable_TMnqiHGnZH1l6WIZ8uZ0BQ_zRbOK0_u';

// Fresh Login on Direct Open / Refresh + Single-Sign-In Handoff (/portal -> /admin & /team-portal)
// + Early Team ID Detection Spy + Auto Cache-Busting & Live Auto-Update on New Deployments
const __fpPath = window.location.pathname.toLowerCase();
const __isAdminPanel = __fpPath.includes('admin');
const __isTeamPanel = __fpPath.includes('team') && !__isAdminPanel;
const __isStaffPortal = __fpPath.includes('portal') && !__isTeamPanel;

const __HANDOFF_KEY = '__fp_admin_handoff';
const __TEAM_HANDOFF_KEY = '__fp_team_handoff';
const __DEPLOY_VER_KEY = '__fp_deploy_ver';
let __pendingAdminHandoff = null;
let __pendingTeamHandoff = null;

(function enforceFreshLogin() {
  if (!__isAdminPanel && !__isTeamPanel && !__isStaffPortal) return;

  if (__isAdminPanel) {
    try {
      const raw = sessionStorage.getItem(__HANDOFF_KEY);
      sessionStorage.removeItem(__HANDOFF_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          parsed.access_token &&
          parsed.refresh_token &&
          (Date.now() - Number(parsed.ts || 0)) < 30000
        ) {
          __pendingAdminHandoff = parsed;
        }
      }
    } catch (_) {
      __pendingAdminHandoff = null;
    }
  }

  if (__isTeamPanel) {
    try {
      const rawT = sessionStorage.getItem(__TEAM_HANDOFF_KEY);
      sessionStorage.removeItem(__TEAM_HANDOFF_KEY);
      if (rawT) {
        const parsedT = JSON.parse(rawT);
        if (parsedT && (Date.now() - Number(parsedT.ts || 0)) < 30000) {
          __pendingTeamHandoff = parsedT;
        }
      }
    } catch (_) {
      __pendingTeamHandoff = null;
    }
  }

  const KEEP_KEYS = new Set([
    'fest_active_wing',
    'fest_dark_mode',
    'admin_sidebar_collapsed',
    __HANDOFF_KEY,
    __TEAM_HANDOFF_KEY,
    __DEPLOY_VER_KEY
  ]);

  function clearSavedLogins(store) {
    try {
      const toRemove = [];
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        if (!k || KEEP_KEYS.has(k)) continue;
        if (__isAdminPanel) {
          if (k.startsWith('sb-') || /supabase|auth|token|admin/i.test(k)) {
            toRemove.push(k);
          }
        } else if (__isTeamPanel) {
          if (__pendingTeamHandoff) continue;
          if (!k.startsWith('sb-')) {
            toRemove.push(k);
          }
        } else {
          toRemove.push(k);
        }
      }
      toRemove.forEach(function (k) { store.removeItem(k); });
    } catch (_) {}
  }

  clearSavedLogins(localStorage);
  clearSavedLogins(sessionStorage);

  if (__isTeamPanel && __pendingTeamHandoff && __pendingTeamHandoff.teamId) {
    window.__FP_ACTIVE_TEAM_ID = String(__pendingTeamHandoff.teamId);
    try { sessionStorage.setItem('rac_active_team_id', String(__pendingTeamHandoff.teamId)); } catch (_) {}
  }

  if (__isStaffPortal) {
    try {
      sessionStorage.removeItem(__HANDOFF_KEY);
      sessionStorage.removeItem(__TEAM_HANDOFF_KEY);
    } catch (_) {}
  }

  window.addEventListener('pageshow', function (e) {
    if (e.persisted) window.location.reload();
  });

  function clearVisibleLoginFields() {
    if (__pendingAdminHandoff || __pendingTeamHandoff) return;
    document.querySelectorAll('input[type="password"]').forEach(function (pwd) {
      if (pwd.offsetParent === null) return;
      const box = pwd.closest('form') || (pwd.parentElement && pwd.parentElement.parentElement);
      if (!box) return;
      if (box.tagName === 'FORM') box.setAttribute('autocomplete', 'off');
      box.querySelectorAll('input[type="email"], input[type="text"], input[type="password"]').forEach(function (inp) {
        inp.setAttribute('autocomplete', 'off');
        if (document.activeElement !== inp) inp.value = '';
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      clearVisibleLoginFields();
      setTimeout(clearVisibleLoginFields, 250);
    });
  } else {
    clearVisibleLoginFields();
    setTimeout(clearVisibleLoginFields, 250);
  }
})();

(function installTeamLoginSpy() {
  if (!__isTeamPanel && !__isStaffPortal) return;

  function markTeamDetected(teamId, teamCode) {
    let changed = false;
    if (teamId) {
      const idStr = String(teamId).trim();
      if (idStr && window.__FP_ACTIVE_TEAM_ID !== idStr) {
        window.__FP_ACTIVE_TEAM_ID = idStr;
        changed = true;
      }
      if (idStr) {
        try { sessionStorage.setItem('rac_active_team_id', idStr); } catch (_) {}
        if (__isStaffPortal) {
          try {
            sessionStorage.setItem(__TEAM_HANDOFF_KEY, JSON.stringify({ teamId: idStr, ts: Date.now() }));
          } catch (_) {}
        }
      }
    }
    if (teamCode) {
      window.__FP_LOGIN_TEAM_CODE = String(teamCode).trim();
    }
    if (changed) {
      try {
        window.dispatchEvent(new CustomEvent('fp:team-detected', { detail: { teamId: window.__FP_ACTIVE_TEAM_ID } }));
      } catch (_) {}
    }
  }

  const origFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    if (rawUrl.includes('/rest/v1/')) {
      const mTeam = rawUrl.match(/[?&]team_id=eq\.([^&]+)/i);
      if (mTeam && mTeam[1]) {
        markTeamDetected(decodeURIComponent(mTeam[1]));
      }
    }

    const res = await origFetch(input, init);

    if (res && res.ok && method === 'GET' && /\/rest\/v1\/teams\?/i.test(rawUrl)) {
      const hasLoginFilter = /[?&](code|pin|leader_pin|id)=/i.test(rawUrl);
      if (hasLoginFilter) {
        try {
          const data = await res.clone().json();
          const row = Array.isArray(data) ? (data.length === 1 ? data[0] : null) : (data && data.id ? data : null);
          if (row && row.id) {
            markTeamDetected(row.id, row.code || row.name);
          }
        } catch (_) {}
      }
    }

    return res;
  };

  function captureLoginInput() {
    document.querySelectorAll('input[type="password"]').forEach(function (pwd) {
      if (pwd.offsetParent === null) return;
      const box = pwd.closest('form') || (pwd.parentElement && pwd.parentElement.parentElement) || document;
      box.querySelectorAll('input[type="text"], input:not([type])').forEach(function (inp) {
        const val = String(inp.value || '').trim();
        if (val && val.length <= 40) {
          window.__FP_LOGIN_TEAM_CODE = val;
        }
      });
    });
  }

  document.addEventListener('submit', captureLoginInput, true);
  document.addEventListener('click', function (e) {
    if (e.target && e.target.closest('button')) captureLoginInput();
  }, true);

  window.fpDetectActiveTeam = function (teamsList) {
    const list = Array.isArray(teamsList) ? teamsList : [];
    if (!list.length) return null;

    const byId = {};
    list.forEach(function (t) { byId[String(t.id)] = t; });

    const pwd = document.querySelector('input[type="password"]');
    if (pwd && pwd.offsetParent !== null) return null;

    const directId = window.__FP_ACTIVE_TEAM_ID || sessionStorage.getItem('rac_active_team_id');
    if (directId && byId[String(directId)]) {
      markTeamDetected(directId);
      return byId[String(directId)];
    }

    if (window.__FP_LOGIN_TEAM_CODE) {
      const q = window.__FP_LOGIN_TEAM_CODE.toLowerCase();
      const byCode = list.find(function (t) {
        return String(t.code || '').trim().toLowerCase() === q ||
               String(t.name || '').trim().toLowerCase() === q;
      });
      if (byCode) {
        markTeamDetected(byCode.id, byCode.code);
        return byCode;
      }
    }

    const globals = [window.currentTeam, window.loggedTeam, window.activeTeam, window.team];
    for (let i = 0; i < globals.length; i++) {
      const g = globals[i];
      if (g && g.id && byId[String(g.id)]) {
        markTeamDetected(g.id, g.code);
        return byId[String(g.id)];
      }
    }

    const stores = [sessionStorage, localStorage];
    for (let s = 0; s < stores.length; s++) {
      try {
        for (let i = 0; i < stores[s].length; i++) {
          const val = stores[s].getItem(stores[s].key(i));
          if (!val || val.length > 4000) continue;
          if (byId[val]) {
            markTeamDetected(val);
            return byId[val];
          }
          if (val.startsWith('{')) {
            const obj = JSON.parse(val);
            if (obj && obj.id && byId[String(obj.id)]) {
              markTeamDetected(obj.id, obj.code);
              return byId[String(obj.id)];
            }
          }
        }
      } catch (_) {}
    }

    let pageText = '';
    document.querySelectorAll('header, h1, h2, h3, [id*="team" i], [class*="team" i], nav').forEach(function (el) {
      if (el.offsetParent === null || el.id === 'festWingSwitcherBar' || el.closest('#festWingSwitcherBar')) return;
      pageText += ' ' + (el.textContent || '');
    });
    const upperHead = pageText.toUpperCase();
    const sorted = list.slice().sort(function (a, b) {
      return String(b.name || '').length - String(a.name || '').length;
    });

    for (let i = 0; i < sorted.length; i++) {
      const t = sorted[i];
      const nm = String(t.name || '').trim().toUpperCase();
      const cd = String(t.code || '').trim().toUpperCase();
      if (nm.length >= 2 && upperHead.includes(nm)) {
        markTeamDetected(t.id, t.code);
        return t;
      }
      if (cd.length >= 2 && new RegExp('(?:^|[^A-Z0-9])' + cd.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:$|[^A-Z0-9])').test(upperHead)) {
        markTeamDetected(t.id, t.code);
        return t;
      }
    }

    const bodyUpper = String((document.body && document.body.innerText) || '').toUpperCase();
    for (let i = 0; i < sorted.length; i++) {
      const t = sorted[i];
      const nm = String(t.name || '').trim().toUpperCase();
      if (nm.length >= 3 && bodyUpper.includes(nm)) {
        markTeamDetected(t.id, t.code);
        return t;
      }
    }

    return null;
  };
})();

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY,
  (__isAdminPanel || __isStaffPortal)
    ? {
        auth: {
          persistSession: false,
          autoRefreshToken: true,
          detectSessionInUrl: false
        }
      }
    : undefined
);

(function setupPortalAdminHandoff() {
  if (!db || !db.auth) return;

  function saveHandoff(session) {
    if (!session || !session.access_token || !session.refresh_token) return;
    try {
      sessionStorage.setItem(
        __HANDOFF_KEY,
        JSON.stringify({
          access_token: session.access_token,
          refresh_token: session.refresh_token,
          ts: Date.now()
        })
      );
    } catch (_) {}
  }

  if (__isStaffPortal) {
    const origSignIn = db.auth.signInWithPassword.bind(db.auth);
    db.auth.signInWithPassword = async function () {
      const res = await origSignIn.apply(db.auth, arguments);
      if (res && !res.error && res.data && res.data.session) {
        saveHandoff(res.data.session);
      }
      return res;
    };

    db.auth.onAuthStateChange(function (event, session) {
      if (event === 'SIGNED_IN' && session) {
        saveHandoff(session);
      }
    });
  }

  if (__isAdminPanel && __pendingAdminHandoff) {
    const handoffPromise = db.auth
      .setSession({
        access_token: __pendingAdminHandoff.access_token,
        refresh_token: __pendingAdminHandoff.refresh_token
      })
      .catch(function () {});

    const origGetSession = db.auth.getSession.bind(db.auth);
    db.auth.getSession = async function () {
      await handoffPromise;
      return origGetSession.apply(db.auth, arguments);
    };

    const origGetUser = db.auth.getUser.bind(db.auth);
    db.auth.getUser = async function () {
      await handoffPromise;
      return origGetUser.apply(db.auth, arguments);
    };
  }
})();

// Smooth Anti-Flicker Loader + Zero-Cache Script Loading
(function () {
  const isTV = window.location.pathname.toLowerCase().includes('tv');
  if (!isTV) {
    const st = document.createElement('style');
    st.id = 'fpSmoothBoot';
    st.textContent =
      'html.fp-booting body{opacity:0!important}' +
      'html.fp-ready body{opacity:1!important;transition:opacity .18s ease-out!important}';
    (document.head || document.documentElement).appendChild(st);
    document.documentElement.classList.add('fp-booting');
  }

  // Always bust browser cache on fresh load / auto-update
  let cacheTag = String(Date.now());
  try {
    const savedVer = sessionStorage.getItem(__DEPLOY_VER_KEY);
    if (savedVer) cacheTag = savedVer;
  } catch (_) {}

  const scripts = [
    'admin-smooth-performance.js',
    'team-reg-sync-bridge.js',
    'instant-lock-sync.js',
    'lang-en.js',
    'modern-suite.js',
    'admin-account.js',
    'admin-sidebar.js',
    'premium-ui.js',
    'fest-branding.js',
    'admin-edit.js',
    'reg-access-control.js',
    'program-status.js',
    'admin-analytics.js',
    'bulk-import.js',
    'bulk-items.js',
    'slot-formula-support.js',
    'smart-registration.js',
    'public-hub.js',
    'team-hub.js',
    'team-program-reg.js',
    'registrations-viewer-hub.js',
    'schedule-manager.js',
    'judging-manager.js',
    'results-studio.js',
    'results-fast-entry.js',
    'portal-explorer.js',
    'double-entry-monitor.js',
    'entered-results-tab.js',
    'participants-hub.js',
    'print-results-hub.js',
    'search-hub.js',
    'bulk-delete-manager.js',
    'smart-share-hub.js',
    'admin-menu-organizer.js',
    'admin-min-alerts.js',
    'admin-reg-allteams-fix.js',
    'theme-contrast-fix.js',
    'reg-codes-searchable-select.js',
    'reg-timer-ticker.js',
    'gallery-multi-uploader.js',
    'cert-poster-studio.js',
    'code-letter-wheel.js',
    'kalaprathibha-studio.js',
    'unified-participants-manager.js'
  ];

  let done = 0;
  let revealed = false;

  function revealPage() {
    if (revealed) return;
    revealed = true;
    requestAnimationFrame(function () {
      document.documentElement.classList.remove('fp-booting');
      document.documentElement.classList.add('fp-ready');
    });
  }

  function onStepDone() {
    done++;
    if (done >= scripts.length && document.readyState !== 'loading') {
      setTimeout(revealPage, 60);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      if (done >= scripts.length) setTimeout(revealPage, 60);
    });
  }

  scripts.forEach(function (src) {
    const s = document.createElement('script');
    s.src = src + '?v=' + encodeURIComponent(cacheTag);
    s.async = false;
    s.onload = onStepDone;
    s.onerror = onStepDone;
    (document.head || document.documentElement).appendChild(s);
  });

  setTimeout(revealPage, 650);
})();

// =========================================================================
// LIVE AUTO-UPDATE WATCHER (No Ctrl+F5 Needed — Auto-Reloads Safely on Deploy)
// =========================================================================
(function setupAutoLiveUpdate() {
  if (!/^https?:$/i.test(window.location.protocol)) return;

  const CHECK_INTERVAL_MS = 12000;
  let knownVersion = null;
  let updateTriggered = false;
  const rawFetch = window.fetch.bind(window);

  function isUserActivelyTyping() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable) {
      return true;
    }
    return false;
  }

  async function preserveLoginAndReload(newVersion) {
    try {
      sessionStorage.setItem(__DEPLOY_VER_KEY, String(newVersion));
    } catch (_) {}

    // Preserve Admin login seamlessly across auto-update reload
    if (__isAdminPanel && typeof db !== 'undefined' && db.auth) {
      try {
        const res = await db.auth.getSession();
        const sess = res && res.data && res.data.session;
        if (sess && sess.access_token && sess.refresh_token) {
          sessionStorage.setItem(
            __HANDOFF_KEY,
            JSON.stringify({
              access_token: sess.access_token,
              refresh_token: sess.refresh_token,
              ts: Date.now()
            })
          );
        }
      } catch (_) {}
    }

    // Preserve Team Portal login seamlessly across auto-update reload
    if (__isTeamPanel) {
      const pwd = document.querySelector('input[type="password"]');
      const loginVisible = Boolean(pwd && pwd.offsetParent !== null);
      const activeTeamId = window.__FP_ACTIVE_TEAM_ID || sessionStorage.getItem('rac_active_team_id');
      if (!loginVisible && activeTeamId) {
        try {
          sessionStorage.setItem(
            __TEAM_HANDOFF_KEY,
            JSON.stringify({ teamId: String(activeTeamId), ts: Date.now() })
          );
        } catch (_) {}
      }
    }

    window.location.reload();
  }

  function showAutoUpdateBanner(newVersion, waitForClick) {
    document.getElementById('fpAutoUpdateBanner')?.remove();
    const bar = document.createElement('div');
    bar.id = 'fpAutoUpdateBanner';
    bar.style.cssText = [
      'position:fixed',
      'top:14px',
      'left:50%',
      'transform:translateX(-50%)',
      'z-index:10250',
      'background:linear-gradient(135deg,#0f172a,#312e81)',
      'color:#ffffff',
      'padding:10px 16px',
      'border-radius:999px',
      'box-shadow:0 16px 36px rgba(2,6,23,0.45)',
      'border:1px solid rgba(165,180,252,0.4)',
      'display:flex',
      'align-items:center',
      'gap:10px',
      'font-family:"Plus Jakarta Sans",system-ui,sans-serif',
      'font-size:12.5px',
      'font-weight:800',
      'white-space:nowrap'
    ].join(';');

    if (waitForClick) {
      bar.innerHTML =
        '<span>🚀 പുതിയ അപ്‌ഡേറ്റ് എത്തി!</span>' +
        '<button type="button" id="fpApplyNowBtn" style="border:none;background:#22c55e;color:#052e16;padding:5px 12px;border-radius:999px;font-size:11.5px;font-weight:900;cursor:pointer;">🔄 ഇപ്പോൾ അപ്‌ഡേറ്റ് ചെയ്യുക</button>';
      document.body.appendChild(bar);
      document.getElementById('fpApplyNowBtn').onclick = function () {
        this.disabled = true;
        this.textContent = 'Updating...';
        preserveLoginAndReload(newVersion);
      };
    } else {
      bar.innerHTML = '<span>🚀 പുതിയ അപ്‌ഡേറ്റ് എത്തി — ഓട്ടോമാറ്റിക്കായി അപ്‌ഡേറ്റ് ചെയ്യുന്നു...</span>';
      document.body.appendChild(bar);
      setTimeout(function () {
        preserveLoginAndReload(newVersion);
      }, 1500);
    }
  }

  async function fetchCurrentDeployVersion() {
    // 1. Primary: /api/version serverless endpoint (detects ANY file change on Vercel)
    try {
      const res = await rawFetch('/api/version?_t=' + Date.now(), { cache: 'no-store' });
      if (res && res.ok) {
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = await res.json();
          if (data && data.version) return String(data.version);
        }
      }
    } catch (_) {}

    // 2. Fallback: check config.js ETag / Last-Modified header
    try {
      const res = await rawFetch('/config.js?_t=' + Date.now(), { method: 'HEAD', cache: 'no-store' });
      if (res && res.ok) {
        const tag = res.headers.get('etag') || res.headers.get('last-modified');
        if (tag) return String(tag);
      }
    } catch (_) {}

    return null;
  }

  async function checkForLiveUpdate() {
    if (updateTriggered || document.visibilityState === 'hidden') return;
    const ver = await fetchCurrentDeployVersion();
    if (!ver) return;

    if (knownVersion === null) {
      knownVersion = ver;
      try { sessionStorage.setItem(__DEPLOY_VER_KEY, ver); } catch (_) {}
      return;
    }

    if (ver !== knownVersion) {
      updateTriggered = true;
      showAutoUpdateBanner(ver, isUserActivelyTyping());
    }
  }

  setTimeout(checkForLiveUpdate, 2500);
  setInterval(checkForLiveUpdate, CHECK_INTERVAL_MS);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') checkForLiveUpdate();
  });
})();