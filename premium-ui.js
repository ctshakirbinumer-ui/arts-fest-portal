// premium-ui.js - Luxury Glassmorphism & Modern SaaS Visual Upgrade across Arts & Sports Fest Portal
(function () {
  const path = window.location.pathname.toLowerCase();
  const isTV = path.includes('tv');
  const isPortal = path.includes('portal') && !path.includes('team-portal');
  const isAdmin = path.includes('admin');
  const isPrintOrCert = path.includes('print') || path.includes('certificates');

  // Keep TV scoreboard untouched (it already has its own dedicated dark broadcast UI)
  if (isTV) return;

  // 1. Load Premium Google Fonts (Plus Jakarta Sans + Outfit)
  function loadFonts() {
    if (document.getElementById('festPremiumFonts')) return;
    const pre1 = document.createElement('link');
    pre1.rel = 'preconnect';
    pre1.href = 'https://fonts.googleapis.com';
    document.head.appendChild(pre1);

    const pre2 = document.createElement('link');
    pre2.rel = 'preconnect';
    pre2.href = 'https://fonts.gstatic.com';
    pre2.crossOrigin = 'anonymous';
    document.head.appendChild(pre2);

    const link = document.createElement('link');
    link.id = 'festPremiumFonts';
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Outfit:wght@600;700;800;900&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap';
    document.head.appendChild(link);
  }

  // 2. Inject Cohesive Design System CSS
  function injectPremiumStyles() {
    if (document.getElementById('festPremiumUIStyles')) return;

    const style = document.createElement('style');
    style.id = 'festPremiumUIStyles';
    style.textContent = `
      :root {
        --fp-font-body: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
        --fp-font-head: 'Outfit', 'Plus Jakarta Sans', system-ui, sans-serif;
        --fp-accent: #4f46e5;
        --fp-accent-2: #7c3aed;
        --fp-accent-soft: rgba(79, 70, 229, 0.10);
        --fp-accent-glow: rgba(79, 70, 229, 0.24);
        --fp-header-grad: linear-gradient(135deg, #1e1b4b 0%, #3730a3 52%, #5b21b6 100%);
        --fp-btn-grad: linear-gradient(135deg, #4f46e5 0%, #6d28d9 100%);
        --fp-surface: rgba(255, 255, 255, 0.90);
        --fp-border: rgba(226, 232, 240, 0.95);
        --fp-shadow: 0 10px 30px -10px rgba(15, 23, 42, 0.08), 0 2px 6px rgba(15, 23, 42, 0.03);
        --fp-shadow-hover: 0 18px 36px -12px rgba(79, 70, 229, 0.18), 0 4px 12px rgba(15, 23, 42, 0.05);
      }

      /* Dynamic Emerald-Teal Luxury Theme when switched to Sports Mode */
      body[data-fest-wing="Sports"] {
        --fp-accent: #059669;
        --fp-accent-2: #0d9488;
        --fp-accent-soft: rgba(5, 150, 105, 0.10);
        --fp-accent-glow: rgba(5, 150, 105, 0.24);
        --fp-header-grad: linear-gradient(135deg, #022c22 0%, #065f46 52%, #0f766e 100%);
        --fp-btn-grad: linear-gradient(135deg, #059669 0%, #0d9488 100%);
        --fp-shadow-hover: 0 18px 36px -12px rgba(5, 150, 105, 0.20), 0 4px 12px rgba(15, 23, 42, 0.05);
      }

      body {
        font-family: var(--fp-font-body) !important;
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
        letter-spacing: -0.01em;
      }

      h1, h2, h3, h4, .font-extrabold, .font-black {
        font-family: var(--fp-font-head) !important;
        letter-spacing: -0.02em;
      }

      /* Soft Ambient Mesh Background (Light Mode) */
      body:not(.fest-dark):not(.fp-portal-page) {
        background-color: #f4f6fb !important;
        background-image:
          radial-gradient(at 0% 0%, rgba(99, 102, 241, 0.11) 0px, transparent 42%),
          radial-gradient(at 100% 0%, rgba(168, 85, 247, 0.09) 0px, transparent 38%),
          radial-gradient(at 50% 100%, rgba(14, 165, 233, 0.07) 0px, transparent 46%) !important;
        background-attachment: fixed !important;
      }
      body[data-fest-wing="Sports"]:not(.fest-dark):not(.fp-portal-page) {
        background-color: #f2faf7 !important;
        background-image:
          radial-gradient(at 0% 0%, rgba(16, 185, 129, 0.12) 0px, transparent 42%),
          radial-gradient(at 100% 0%, rgba(20, 184, 166, 0.10) 0px, transparent 38%),
          radial-gradient(at 50% 100%, rgba(56, 189, 248, 0.07) 0px, transparent 46%) !important;
      }

      /* Sleek Scrollbars */
      ::-webkit-scrollbar { width: 8px; height: 8px; }
      ::-webkit-scrollbar-track { background: transparent; }
      ::-webkit-scrollbar-thumb {
        background: rgba(100, 116, 139, 0.28);
        border-radius: 999px;
      }
      ::-webkit-scrollbar-thumb:hover { background: rgba(100, 116, 139, 0.5); }

      /* =======================================================
         1. TOP WING SWITCHER BAR (Arts | Sports)
         ======================================================= */
      #festWingSwitcherBar {
        background: rgba(15, 23, 42, 0.92) !important;
        backdrop-filter: blur(14px) !important;
        -webkit-backdrop-filter: blur(14px) !important;
        border-bottom: 1px solid rgba(255, 255, 255, 0.10) !important;
        padding: 7px 16px !important;
        box-shadow: 0 4px 20px rgba(2, 6, 23, 0.18) !important;
      }
      body[data-fest-wing="Sports"] #festWingSwitcherBar {
        background: rgba(2, 44, 34, 0.94) !important;
      }
      #festWingSwitcherBar .fw-pill-group {
        background: rgba(255, 255, 255, 0.09) !important;
        border: 1px solid rgba(255, 255, 255, 0.12);
        padding: 3px !important;
      }
      #festWingSwitcherBar .fw-btn {
        font-family: var(--fp-font-body) !important;
        padding: 5px 16px !important;
        font-size: 12.5px !important;
        letter-spacing: 0.01em;
      }
      #festWingSwitcherBar .fw-btn.active-arts {
        background: linear-gradient(135deg, #ffffff 0%, #eef2ff 100%) !important;
        color: #3730a3 !important;
        box-shadow: 0 2px 10px rgba(99, 102, 241, 0.35) !important;
      }
      #festWingSwitcherBar .fw-btn.active-sports {
        background: linear-gradient(135deg, #ffffff 0%, #ecfdf5 100%) !important;
        color: #065f46 !important;
        box-shadow: 0 2px 10px rgba(16, 185, 129, 0.35) !important;
      }
      #festWingSwitcherBar .fw-status {
        font-size: 11.5px !important;
        letter-spacing: 0.02em;
        background: rgba(255, 255, 255, 0.10) !important;
        border: 1px solid rgba(255, 255, 255, 0.12);
      }

      /* =======================================================
         2. DE-CLUTTERED ADMIN POWER BAR (Cohesive Glass Pills)
         ======================================================= */
      #msAdminPowerBar {
        max-width: 1440px !important;
        margin: 12px auto 12px !important;
        padding: 8px 14px !important;
        background: rgba(255, 255, 255, 0.78) !important;
        backdrop-filter: blur(12px);
        border: 1px solid var(--fp-border);
        border-radius: 16px;
        box-shadow: 0 4px 16px rgba(15, 23, 42, 0.04);
        justify-content: flex-end !important;
        align-items: center;
        gap: 8px !important;
      }
      #msAdminPowerBar button {
        font-family: var(--fp-font-body) !important;
        background: #ffffff !important;
        color: #334155 !important;
        border: 1px solid #e2e8f0 !important;
        border-radius: 11px !important;
        padding: 7px 13px !important;
        font-size: 12px !important;
        font-weight: 700 !important;
        box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
        transition: all 0.18s ease !important;
      }
      #msAdminPowerBar button:hover {
        transform: translateY(-1px);
        border-color: var(--fp-accent) !important;
        color: var(--fp-accent) !important;
        box-shadow: 0 6px 14px var(--fp-accent-soft);
      }
      /* Subtle semantic tints for Alert & Security so they stay noticeable without looking loud */
      #msAdminPowerBar button[onclick*="Broadcast"] {
        background: #fff1f2 !important;
        color: #be123c !important;
        border-color: #fecdd3 !important;
      }
      #msAdminPowerBar button[onclick*="Broadcast"]:hover {
        background: #ffe4e6 !important;
      }
      #msAdminPowerBar #aaSecurityBtn {
        background: #fffbeb !important;
        color: #b45309 !important;
        border-color: #fde68a !important;
      }
      #msAdminPowerBar #aaSecurityBtn:hover {
        background: #fef3c7 !important;
      }
      #msAdminPowerBar #msExcelExportBtn {
        background: #ecfdf5 !important;
        color: #047857 !important;
        border-color: #a7f3d0 !important;
      }

      /* =======================================================
         3. LUXURY HEADER BANNER (Admin & Public Portal)
         ======================================================= */
      body:not(.fp-portal-page):not(.fp-print-page) header,
      body:not(.fp-portal-page):not(.fp-print-page) nav[class*="bg-indigo"],
      body:not(.fp-portal-page):not(.fp-print-page) div[class*="bg-indigo-700"],
      body:not(.fp-portal-page):not(.fp-print-page) div[class*="bg-indigo-600"].text-white {
        background: var(--fp-header-grad) !important;
        position: relative;
        box-shadow: 0 12px 32px -12px rgba(30, 27, 75, 0.35) !important;
      }

      /* Turn mismatched bright header buttons (Certificates, Print, Team Portal, Public View, Logout) into sleek Frosted Glass */
      body.fp-admin-page header a,
      body.fp-admin-page header button,
      body.fp-admin-page nav[class*="bg-indigo"] a,
      body.fp-admin-page nav[class*="bg-indigo"] button,
      body.fp-admin-page .fp-hero-header a,
      body.fp-admin-page .fp-hero-header button {
        background: rgba(255, 255, 255, 0.13) !important;
        color: #ffffff !important;
        border: 1px solid rgba(255, 255, 255, 0.22) !important;
        backdrop-filter: blur(8px) !important;
        border-radius: 11px !important;
        font-weight: 700 !important;
        font-size: 12.5px !important;
        padding: 7px 14px !important;
        box-shadow: none !important;
        transition: all 0.18s ease !important;
      }
      body.fp-admin-page header a:hover,
      body.fp-admin-page header button:hover,
      body.fp-admin-page .fp-hero-header a:hover,
      body.fp-admin-page .fp-hero-header button:hover {
        background: rgba(255, 255, 255, 0.25) !important;
        border-color: rgba(255, 255, 255, 0.42) !important;
        transform: translateY(-1px);
      }
      /* Keep Logout distinct with refined rose glass */
      body.fp-admin-page header button[onclick*="logout" i],
      body.fp-admin-page header button[onclick*="signOut" i],
      body.fp-admin-page .fp-hero-header button[onclick*="logout" i],
      body.fp-admin-page .fp-hero-header button[onclick*="signOut" i] {
        background: rgba(244, 63, 94, 0.24) !important;
        border-color: rgba(251, 113, 133, 0.45) !important;
        color: #ffe4e6 !important;
      }
      body.fp-admin-page header button[onclick*="logout" i]:hover,
      body.fp-admin-page .fp-hero-header button[onclick*="logout" i]:hover {
        background: rgba(225, 29, 72, 0.85) !important;
        color: #ffffff !important;
      }

      /* =======================================================
         4. KPI STAT CARDS (Teams, Categories, Items, Results...)
         ======================================================= */
      .fp-stat-card {
        position: relative !important;
        overflow: hidden !important;
        background: var(--fp-surface) !important;
        backdrop-filter: blur(12px) !important;
        border: 1px solid var(--fp-border) !important;
        border-radius: 18px !important;
        padding: 16px 18px !important;
        box-shadow: var(--fp-shadow) !important;
        transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease !important;
      }
      .fp-stat-card::before {
        content: '';
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        height: 3.5px;
        background: var(--fp-card-accent, var(--fp-btn-grad));
        opacity: 0.92;
      }
      .fp-stat-card:hover {
        transform: translateY(-3px);
        box-shadow: var(--fp-shadow-hover) !important;
        border-color: rgba(99, 102, 241, 0.28) !important;
      }
      .fp-stat-card:nth-child(1) { --fp-card-accent: linear-gradient(90deg, #4f46e5, #818cf8); }
      .fp-stat-card:nth-child(2) { --fp-card-accent: linear-gradient(90deg, #059669, #34d399); }
      .fp-stat-card:nth-child(3) { --fp-card-accent: linear-gradient(90deg, #d97706, #fbbf24); }
      .fp-stat-card:nth-child(4) { --fp-card-accent: linear-gradient(90deg, #9333ea, #c084fc); }
      .fp-stat-card:nth-child(5) { --fp-card-accent: linear-gradient(90deg, #0284c7, #38bdf8); }
      .fp-stat-card:nth-child(6) { --fp-card-accent: linear-gradient(90deg, #e11d48, #fb7185); }

      /* =======================================================
         5. PREMIUM SIDEBAR & MAIN CONTENT PANELS
         ======================================================= */
      #asSidebar {
        background: var(--fp-surface) !important;
        backdrop-filter: blur(14px) !important;
        border: 1px solid var(--fp-border) !important;
        border-radius: 20px !important;
        box-shadow: var(--fp-shadow) !important;
        padding: 16px 12px !important;
      }
      .as-tab-btn {
        border-radius: 13px !important;
        padding: 11px 14px !important;
        font-size: 13.5px !important;
        font-weight: 600 !important;
        color: #475569;
        transition: all 0.18s ease !important;
      }
      .as-tab-btn.bg-indigo-600,
      .as-tab-btn.bg-purple-600,
      .as-tab-btn.bg-blue-600,
      .as-tab-btn.bg-violet-600 {
        background: var(--fp-btn-grad) !important;
        color: #ffffff !important;
        font-weight: 700 !important;
        box-shadow: 0 8px 20px -6px var(--fp-accent-glow) !important;
        transform: translateX(2px);
      }

      /* Main Cards & Tab Sections */
      body:not(.fp-portal-page):not(.fp-print-page) #asContent > div,
      body:not(.fp-portal-page):not(.fp-print-page) section.bg-white,
      body:not(.fp-portal-page):not(.fp-print-page) main .bg-white.rounded-xl,
      body:not(.fp-portal-page):not(.fp-print-page) main .bg-white.rounded-2xl {
        background: var(--fp-surface) !important;
        backdrop-filter: blur(12px);
        border: 1px solid var(--fp-border) !important;
        border-radius: 20px !important;
        box-shadow: var(--fp-shadow) !important;
      }

      /* Smooth entrance animation when switching tabs */
      @keyframes fpFadeUp {
        from { opacity: 0; transform: translateY(8px); }
        to { opacity: 1; transform: translateY(0); }
      }
      #asContent > div:not(.hidden),
      main section:not(.hidden) {
        animation: fpFadeUp 0.24s ease;
      }

      /* =======================================================
         6. REFINED FORM INPUTS, SELECTS & BUTTONS
         ======================================================= */
      body:not(.fp-portal-page) input[type="text"],
      body:not(.fp-portal-page) input[type="email"],
      body:not(.fp-portal-page) input[type="password"],
      body:not(.fp-portal-page) input[type="number"],
      body:not(.fp-portal-page) input[type="search"],
      body:not(.fp-portal-page) select,
      body:not(.fp-portal-page) textarea {
        border: 1.5px solid #e2e8f0 !important;
        border-radius: 12px !important;
        background-color: #ffffff !important;
        transition: border-color 0.16s ease, box-shadow 0.16s ease, background-color 0.16s ease !important;
      }
      body:not(.fp-portal-page) input:focus,
      body:not(.fp-portal-page) select:focus,
      body:not(.fp-portal-page) textarea:focus {
        outline: none !important;
        border-color: var(--fp-accent) !important;
        box-shadow: 0 0 0 4px var(--fp-accent-soft) !important;
      }

      /* Primary Action Buttons */
      body:not(.fp-portal-page) button.bg-indigo-600:not(.as-tab-btn),
      body:not(.fp-portal-page) button.bg-blue-600:not(.as-tab-btn),
      body:not(.fp-portal-page) button.bg-violet-600:not(.as-tab-btn) {
        background: var(--fp-btn-grad) !important;
        border-radius: 12px !important;
        font-weight: 700 !important;
        box-shadow: 0 6px 16px -4px var(--fp-accent-glow) !important;
        transition: transform 0.15s ease, box-shadow 0.15s ease, filter 0.15s ease !important;
      }
      body:not(.fp-portal-page) button.bg-indigo-600:not(.as-tab-btn):hover,
      body:not(.fp-portal-page) button.bg-blue-600:not(.as-tab-btn):hover,
      body:not(.fp-portal-page) button.bg-violet-600:not(.as-tab-btn):hover {
        transform: translateY(-1px);
        filter: brightness(1.06);
        box-shadow: 0 10px 22px -4px var(--fp-accent-glow) !important;
      }

      /* Point Rules Cards inside Fest Info */
      #customPointRulesBox > div.grid > div {
        border-radius: 16px !important;
        box-shadow: 0 4px 14px rgba(15, 23, 42, 0.04);
      }

      /* =======================================================
         7. CLEAN MODERN DATA TABLES
         ======================================================= */
      body:not(.fp-print-page) table {
        border-collapse: separate !important;
        border-spacing: 0 !important;
        width: 100%;
      }
      body:not(.fp-print-page) table thead th {
        background: rgba(241, 245, 249, 0.85) !important;
        font-family: var(--fp-font-head) !important;
        font-size: 11.5px !important;
        font-weight: 700 !important;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: #475569 !important;
        padding: 12px 14px !important;
        border-bottom: 1.5px solid #e2e8f0 !important;
      }
      body:not(.fp-print-page) table thead th:first-child { border-top-left-radius: 12px; }
      body:not(.fp-print-page) table thead th:last-child { border-top-right-radius: 12px; }
      body:not(.fp-print-page) table tbody td {
        padding: 12px 14px !important;
        border-bottom: 1px solid #f1f5f9 !important;
        vertical-align: middle;
      }
      body:not(.fp-print-page) table tbody tr {
        transition: background-color 0.14s ease;
      }
      body:not(.fp-print-page) table tbody tr:hover {
        background-color: var(--fp-accent-soft) !important;
      }

      /* =======================================================
         8. PUBLIC PORTAL POLISH (Tabs & Floating Dock)
         ======================================================= */
      #msPublicDock {
        background: rgba(15, 23, 42, 0.88) !important;
        backdrop-filter: blur(18px) !important;
        border: 1px solid rgba(255, 255, 255, 0.16) !important;
        box-shadow: 0 16px 40px rgba(2, 6, 23, 0.42) !important;
        padding: 7px 9px !important;
      }
      .ms-dock-btn {
        font-family: var(--fp-font-body) !important;
        letter-spacing: 0.01em;
      }

      /* =======================================================
         9. LUXURY DARK MODE HARMONY
         ======================================================= */
      body.fest-dark:not(.fp-portal-page) {
        background-color: #020617 !important;
        background-image:
          radial-gradient(at 0% 0%, rgba(79, 70, 229, 0.18) 0px, transparent 42%),
          radial-gradient(at 100% 0%, rgba(16, 185, 129, 0.12) 0px, transparent 40%) !important;
        background-attachment: fixed !important;
      }
      body.fest-dark #msAdminPowerBar {
        background: rgba(15, 23, 42, 0.82) !important;
        border-color: #1e293b !important;
      }
      body.fest-dark #msAdminPowerBar button {
        background: #1e293b !important;
        color: #e2e8f0 !important;
        border-color: #334155 !important;
      }
      body.fest-dark #msAdminPowerBar button:hover {
        border-color: #818cf8 !important;
        color: #ffffff !important;
      }
      body.fest-dark .fp-stat-card,
      body.fest-dark #asSidebar,
      body.fest-dark #asContent > div,
      body.fest-dark section.bg-white,
      body.fest-dark main .bg-white.rounded-xl,
      body.fest-dark main .bg-white.rounded-2xl {
        background: rgba(15, 23, 42, 0.86) !important;
        border-color: rgba(51, 65, 85, 0.7) !important;
        box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35) !important;
      }
      body.fest-dark table thead th {
        background: rgba(30, 41, 59, 0.9) !important;
        color: #cbd5e1 !important;
        border-color: #334155 !important;
      }
      body.fest-dark table tbody td {
        border-color: rgba(30, 41, 59, 0.8) !important;
      }
      body.fest-dark input[type="text"],
      body.fest-dark input[type="email"],
      body.fest-dark input[type="password"],
      body.fest-dark input[type="number"],
      body.fest-dark input[type="search"],
      body.fest-dark select,
      body.fest-dark textarea {
        background-color: #0f172a !important;
        border-color: #334155 !important;
        color: #f8fafc !important;
      }

      /* Print Safety */
      @media print {
        body {
          background: #ffffff !important;
          background-image: none !important;
        }
        * {
          box-shadow: none !important;
          backdrop-filter: none !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  // 3. Tag Page Type, Hero Header & Stat Cards Dynamically
  function enhanceElements() {
    if (isAdmin) document.body.classList.add('fp-admin-page');
    if (isPortal) document.body.classList.add('fp-portal-page');
    if (isPrintOrCert) document.body.classList.add('fp-print-page');

    // Sync wing attribute if arts-sports-mode.js already set ACTIVE_FEST_WING
    if (window.ACTIVE_FEST_WING && !document.body.dataset.festWing) {
      document.body.dataset.festWing = window.ACTIVE_FEST_WING;
    }

    if (isAdmin) {
      // Tag the main Admin header banner (contains "Admin Control Panel" or Logout)
      const blocks = document.querySelectorAll('header, nav, body > div, #adminDashboard > div');
      blocks.forEach(el => {
        if (el.id === 'festWingSwitcherBar' || el.id === 'msAdminPowerBar') return;
        const txt = (el.textContent || '').trim();
        if (txt.includes('Admin Control Panel') && el.querySelector('a, button') && el.offsetHeight < 180) {
          el.classList.add('fp-hero-header');
        }
      });

      // Tag the 6 KPI stat cards (TEAMS, CATEGORIES, ITEMS, PARTICIPANTS, REGISTRATIONS, RESULTS)
      const statKeywords = ['TEAMS', 'CATEGORIES', 'ITEMS', 'PARTICIPANTS', 'REGISTRATIONS', 'RESULTS'];
      document.querySelectorAll('div.bg-white').forEach(card => {
        if (card.classList.contains('fp-stat-card')) return;
        const text = (card.textContent || '').trim().toUpperCase();
        const isSmallCard = card.children.length <= 3 && text.length < 40;
        if (isSmallCard && statKeywords.some(k => text.startsWith(k))) {
          card.classList.add('fp-stat-card');
        }
      });
    }
  }

  function boot() {
    loadFonts();
    injectPremiumStyles();
    enhanceElements();
    setTimeout(enhanceElements, 350);
    setTimeout(enhanceElements, 1000);
  }

  loadFonts();
  injectPremiumStyles();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
// Fix: Clear, Unobstructed Floating Toast Notifications (Always above top bar & modals)
(function () {
  function injectToastFixStyles() {
    if (document.getElementById('fpToastFixStyles')) return;
    const style = document.createElement('style');
    style.id = 'fpToastFixStyles';
    style.textContent = `
      /* Keep top switcher bar below notifications, modals & mobile drawers */
      #festWingSwitcherBar {
        z-index: 900 !important;
      }

      /* Fallback fix for any built-in #toast element */
      #toast, [id*="toast" i]:not(#fpToastHost) {
        position: fixed !important;
        top: 66px !important;
        right: 20px !important;
        left: auto !important;
        z-index: 99998 !important;
        max-width: min(420px, calc(100vw - 32px)) !important;
        border-radius: 14px !important;
        padding: 13px 18px !important;
        font-size: 13.5px !important;
        font-weight: 700 !important;
        box-shadow: 0 18px 40px rgba(2, 6, 23, 0.30) !important;
      }

      /* Modern Floating Notification Stack */
      #fpToastHost {
        position: fixed;
        top: 66px;
        right: 20px;
        z-index: 99999;
        display: flex;
        flex-direction: column;
        gap: 10px;
        max-width: min(420px, calc(100vw - 28px));
        pointer-events: none;
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }

      .fp-toast-item {
        pointer-events: auto;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 14px 16px;
        border-radius: 16px;
        color: #ffffff;
        font-size: 13.5px;
        font-weight: 700;
        line-height: 1.4;
        box-shadow: 0 20px 44px -10px rgba(2, 6, 23, 0.42), 0 0 0 1px rgba(255, 255, 255, 0.18) inset;
        backdrop-filter: blur(12px);
        animation: fpToastIn 0.25s cubic-bezier(0.22, 1, 0.36, 1);
        transition: opacity 0.22s ease, transform 0.22s ease;
      }

      .fp-toast-item.ok {
        background: linear-gradient(135deg, #059669 0%, #047857 100%);
      }

      .fp-toast-item.err {
        background: linear-gradient(135deg, #e11d48 0%, #be123c 100%);
      }

      .fp-toast-icon {
        width: 28px;
        height: 28px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.20);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 15px;
        flex-shrink: 0;
      }

      .fp-toast-text {
        flex: 1;
        word-break: break-word;
      }

      .fp-toast-close {
        border: none;
        background: rgba(255, 255, 255, 0.18);
        color: #ffffff;
        width: 24px;
        height: 24px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 800;
        cursor: pointer;
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }

      .fp-toast-close:hover {
        background: rgba(255, 255, 255, 0.34);
      }

      @keyframes fpToastIn {
        from { opacity: 0; transform: translateY(-10px) scale(0.96); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }

      @media (max-width: 640px) {
        #fpToastHost {
          left: 14px;
          right: 14px;
          top: 62px;
          max-width: none;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function getToastHost() {
    let host = document.getElementById('fpToastHost');
    if (!host) {
      host = document.createElement('div');
      host.id = 'fpToastHost';
      document.body.appendChild(host);
    }
    return host;
  }

  function showModernToast(message, isError = false) {
    const legacy = document.getElementById('toast');
    if (legacy) legacy.classList.add('hidden');

    const host = getToastHost();
    const item = document.createElement('div');
    item.className = 'fp-toast-item ' + (isError ? 'err' : 'ok');

    const icon = document.createElement('span');
    icon.className = 'fp-toast-icon';
    icon.textContent = isError ? '⚠️' : '✅';

    const text = document.createElement('span');
    text.className = 'fp-toast-text';
    text.textContent = String(message || '');

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'fp-toast-close';
    closeBtn.textContent = '✕';
    closeBtn.setAttribute('aria-label', 'Close notification');

    const dismiss = () => {
      item.style.opacity = '0';
      item.style.transform = 'translateY(-8px) scale(0.96)';
      setTimeout(() => item.remove(), 220);
    };
    closeBtn.onclick = dismiss;

    item.appendChild(icon);
    item.appendChild(text);
    item.appendChild(closeBtn);
    host.appendChild(item);

    setTimeout(dismiss, isError ? 5000 : 3500);
  }

  function patchShowToast() {
    if (window.showToast && window.showToast.__fpUpgraded) return;
    window.showToast = function (msg, isError) {
      showModernToast(msg, Boolean(isError));
    };
    window.showToast.__fpUpgraded = true;
  }

  injectToastFixStyles();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', patchShowToast);
  } else {
    patchShowToast();
  }
  window.addEventListener('load', patchShowToast);
})();