const SUPABASE_URL = 'https://djudjnrvlkbosvluksbe.supabase.co';
const SUPABASE_KEY = 'sb_publishable_TMnqiHGnZH1l6WIZ8uZ0BQ_zRbOK0_u';

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
// Load English UI automatically across all pages
(function () {
  const s = document.createElement('script');
  s.src = 'lang-en.js';
  (document.head || document.documentElement).appendChild(s);
})();
// Load Modern Suite (PWA, Result Poster, Student QR Pass, Dark Mode, Admin Power Tools)
(function () {
  const m = document.createElement('script');
  m.src = 'modern-suite.js';
  (document.head || document.documentElement).appendChild(m);
})();
// Load Admin Account & Security Manager (Change Password / Login Email)
(function () {
  const a = document.createElement('script');
  a.src = 'admin-account.js';
  (document.head || document.documentElement).appendChild(a);
})();
// Load Admin Left Sidebar Layout
(function () {
  const sb = document.createElement('script');
  sb.src = 'admin-sidebar.js';
  (document.head || document.documentElement).appendChild(sb);
})();
// Load Premium Glass UI Design System across all pages
(function () {
  const ui = document.createElement('script');
  ui.src = 'premium-ui.js';
  (document.head || document.documentElement).appendChild(ui);
})();
// Load Universal Fest Logo & Name Branding across all pages
(function () {
  const fb = document.createElement('script');
  fb.src = 'fest-branding.js';
  (document.head || document.documentElement).appendChild(fb);
})();
// Load Admin Edit Manager (Edit buttons for Teams, Categories, Items & Participants)
(function () {
  const ed = document.createElement('script');
  ed.src = 'admin-edit.js';
  (document.head || document.documentElement).appendChild(ed);
})();
// Load Stage / Non-Stage & Per-Team Registration Access Control
(function () {
  const rac = document.createElement('script');
  rac.src = 'reg-access-control.js';
  (document.head || document.documentElement).appendChild(rac);
})();