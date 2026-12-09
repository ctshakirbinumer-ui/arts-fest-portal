const SUPABASE_URL = 'https://djudjnrvlkbosvluksbe.supabase.co';
const SUPABASE_KEY = 'sb_publishable_TMnqiHGnZH1l6WIZ8uZ0BQ_zRbOK0_u';

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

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