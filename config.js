const SUPABASE_URL = 'https://djudjnrvlkbosvluksbe.supabase.co';
const SUPABASE_KEY = 'sb_publishable_TMnqiHGnZH1l6WIZ8uZ0BQ_zRbOK0_u';

// Fresh Login on Direct Open / Refresh + Single-Sign-In Handoff from /portal to /admin
const __fpPath = window.location.pathname.toLowerCase();
const __isAdminPanel = __fpPath.includes('admin');
const __isTeamPanel = __fpPath.includes('team-portal');
const __isStaffPortal = __fpPath.includes('portal') && !__isTeamPanel;

const __HANDOFF_KEY = '__fp_admin_handoff';
let __pendingAdminHandoff = null;

(function enforceFreshLogin() {
  if (!__isAdminPanel && !__isTeamPanel && !__isStaffPortal) return;

  // On /admin: consume one-time login handoff from /portal (valid for 30s, single use only)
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

  const KEEP_KEYS = new Set([
    'fest_active_wing',
    'fest_dark_mode',
    'admin_sidebar_collapsed',
    __HANDOFF_KEY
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

  // Also clear any leftover handoff token when opening /portal directly
  if (__isStaffPortal) {
    try { sessionStorage.removeItem(__HANDOFF_KEY); } catch (_) {}
  }

  window.addEventListener('pageshow', function (e) {
    if (e.persisted) window.location.reload();
  });

  function clearVisibleLoginFields() {
    if (__pendingAdminHandoff) return;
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

// Wire One-Time /portal -> /admin Auth Handoff so Admin never has to log in twice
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

  // On /portal: capture freshly signed-in session immediately before redirect to /admin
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

  // On /admin: restore the one-time handoff session before admin.html checks getSession()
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

// Smooth Anti-Flicker Loader for All Portal Modules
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

  const scripts = [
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
    'smart-registration.js',
    'public-hub.js',
    'team-hub.js',
    'schedule-manager.js',
    'judging-manager.js',
    'results-studio.js',
    'theme-contrast-fix.js'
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
    s.src = src;
    s.async = false;
    s.onload = onStepDone;
    s.onerror = onStepDone;
    (document.head || document.documentElement).appendChild(s);
  });

  setTimeout(revealPage, 650);
})();