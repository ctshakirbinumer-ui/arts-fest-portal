const SUPABASE_URL = 'https://djudjnrvlkbosvluksbe.supabase.co';
const SUPABASE_KEY = 'sb_publishable_TMnqiHGnZH1l6WIZ8uZ0BQ_zRbOK0_u';

// Strict Fresh Login on Every Page Open / Refresh (Admin Panel & Team Portal)
const __fpPath = window.location.pathname.toLowerCase();
const __isAdminPanel = __fpPath.includes('admin');
const __isTeamPanel = __fpPath.includes('team-portal');
const __isStaffPortal = __fpPath.includes('portal') && !__isTeamPanel;

(function enforceFreshLogin() {
  if (!__isAdminPanel && !__isTeamPanel && !__isStaffPortal) return;

  const KEEP_KEYS = new Set([
    'fest_active_wing',
    'fest_dark_mode',
    'admin_sidebar_collapsed'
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
          // /portal: clear both Admin and Team Leader saved sessions
          toRemove.push(k);
        }
      }
      toRemove.forEach(function (k) { store.removeItem(k); });
    } catch (_) {}
  }

  clearSavedLogins(localStorage);
  clearSavedLogins(sessionStorage);

  // Prevent browser Back/Forward cache from bypassing the login screen
  window.addEventListener('pageshow', function (e) {
    if (e.persisted) window.location.reload();
  });

  // Keep visible login fields clean on page load (without erasing active typing)
  function clearVisibleLoginFields() {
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
    'bulk-items.js',
    'smart-registration.js'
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

  // Fail-safe so the page always shows smoothly even on slow connections
  setTimeout(revealPage, 650);
})();