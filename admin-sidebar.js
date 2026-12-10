// admin-sidebar.js - Converts horizontal Admin Panel tabs into a sleek Left Sidebar + Mobile Drawer
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;

  const TAB_ICONS = {
    '1': '⚙️',
    '2': '🚩',
    '3': '🏷️',
    '4': '🎭',
    '5': '👥',
    '6': '📝',
    '7': '🏆',
    '8': '📅'
  };

  function injectStyles() {
    if (document.getElementById('adminSidebarStyles')) return;
    const style = document.createElement('style');
    style.id = 'adminSidebarStyles';
    style.textContent = `
      .as-wide-parent {
        max-width: 1440px !important;
      }

      /* Main 2-column layout (Sidebar Left + Content Right) */
      #asLayoutWrap {
        display: flex;
        align-items: flex-start;
        gap: 22px;
        width: 100%;
        margin-top: 12px;
      }

      /* Left Sidebar Card */
      #asSidebar {
        width: 264px;
        flex-shrink: 0;
        position: sticky;
        top: 66px;
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 18px;
        padding: 14px 12px;
        box-shadow: 0 4px 20px rgba(15, 23, 42, 0.05);
        transition: width 0.2s ease, transform 0.22s ease;
        z-index: 40;
      }

      #asSidebar.as-collapsed {
        width: 72px;
        padding: 14px 10px;
      }

      .as-sidebar-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 2px 6px 12px;
        margin-bottom: 10px;
        border-bottom: 1px solid #f1f5f9;
      }

      .as-sidebar-title {
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: #64748b;
        white-space: nowrap;
        overflow: hidden;
      }

      #asSidebar.as-collapsed .as-sidebar-title {
        display: none;
      }

      .as-collapse-btn {
        border: none;
        background: #f1f5f9;
        color: #475569;
        width: 28px;
        height: 28px;
        border-radius: 8px;
        font-size: 12px;
        font-weight: 800;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .as-collapse-btn:hover {
        background: #e2e8f0;
        color: #0f172a;
      }

      .as-close-mobile {
        display: none;
        border: none;
        background: #f1f5f9;
        color: #0f172a;
        width: 30px;
        height: 30px;
        border-radius: 999px;
        font-weight: 800;
        cursor: pointer;
      }

      /* Reset original horizontal wrapper & stack buttons vertically */
      .as-tab-host {
        border: none !important;
        padding: 0 !important;
        margin: 0 !important;
        background: transparent !important;
        box-shadow: none !important;
        overflow: visible !important;
      }

      .as-tab-list {
        display: flex !important;
        flex-direction: column !important;
        flex-wrap: nowrap !important;
        gap: 6px !important;
        border: none !important;
        padding: 0 !important;
        margin: 0 !important;
        overflow: visible !important;
        width: 100% !important;
      }

      .as-tab-btn {
        width: 100% !important;
        display: flex !important;
        align-items: center !important;
        justify-content: flex-start !important;
        gap: 10px !important;
        text-align: left !important;
        padding: 11px 13px !important;
        border-radius: 12px !important;
        font-size: 13.5px !important;
        font-weight: 600 !important;
        line-height: 1.25 !important;
        white-space: nowrap !important;
        overflow: hidden !important;
        text-overflow: ellipsis !important;
        transition: background-color 0.15s ease, color 0.15s ease, transform 0.12s ease !important;
      }

      .as-tab-btn::before {
        content: attr(data-as-icon);
        font-size: 16px;
        line-height: 1;
        flex-shrink: 0;
      }

      .as-tab-btn:not(.bg-indigo-600):not(.bg-purple-600):not(.bg-blue-600):not(.bg-violet-600):hover {
        background-color: #eef2ff !important;
        color: #3730a3 !important;
      }

      /* Collapsed desktop icon-only mode */
      #asSidebar.as-collapsed .as-tab-btn {
        justify-content: center !important;
        padding: 11px 0 !important;
        font-size: 0 !important;
        gap: 0 !important;
      }
      #asSidebar.as-collapsed .as-tab-btn::before {
        font-size: 19px;
      }
      #asSidebar.as-collapsed .as-sidebar-head {
        justify-content: center;
      }

      /* Right Main Content Area */
      #asContent {
        flex: 1;
        min-width: 0;
        width: 100%;
      }

      /* Mobile Menu Trigger Bar (Hidden on Desktop) */
      #asMobileBar {
        display: none;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 14px;
        padding: 10px 14px;
        margin-bottom: 14px;
        box-shadow: 0 2px 10px rgba(15, 23, 42, 0.05);
      }

      .as-mobile-open-btn {
        border: none;
        background: #4f46e5;
        color: #ffffff;
        font-size: 13px;
        font-weight: 700;
        padding: 8px 14px;
        border-radius: 10px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .as-mobile-active-label {
        font-size: 13px;
        font-weight: 700;
        color: #334155;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      #asMobileBackdrop {
        display: none;
        position: fixed;
        inset: 0;
        background: rgba(2, 6, 23, 0.55);
        backdrop-filter: blur(3px);
        z-index: 9995;
      }
      #asMobileBackdrop.open {
        display: block;
      }

      /* Dark Mode Support */
      body.fest-dark #asSidebar,
      body.fest-dark #asMobileBar {
        background: #0f172a !important;
        border-color: #1e293b !important;
      }
      body.fest-dark .as-sidebar-head {
        border-color: #1e293b !important;
      }
      body.fest-dark .as-collapse-btn,
      body.fest-dark .as-close-mobile {
        background: #1e293b !important;
        color: #cbd5e1 !important;
      }
      body.fest-dark .as-mobile-active-label {
        color: #f8fafc !important;
      }
      body.fest-dark .as-tab-btn:not(.bg-indigo-600):not(.bg-purple-600):not(.bg-blue-600):not(.bg-violet-600):hover {
        background-color: #1e293b !important;
        color: #ffffff !important;
      }

      /* Responsive Slide-out Drawer on Mobile & Small Tablets */
      @media (max-width: 920px) {
        #asLayoutWrap {
          display: block;
        }
        #asMobileBar {
          display: flex;
        }
        .as-collapse-btn {
          display: none;
        }
        .as-close-mobile {
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        #asSidebar {
          position: fixed;
          top: 0;
          left: 0;
          bottom: 0;
          width: 280px !important;
          max-width: 84vw;
          border-radius: 0 20px 20px 0;
          overflow-y: auto;
          z-index: 9998;
          transform: translateX(-108%);
          box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
          padding: 18px 14px !important;
        }
        #asSidebar.mobile-open {
          transform: translateX(0);
        }
        #asSidebar.as-collapsed .as-tab-btn {
          justify-content: flex-start !important;
          padding: 11px 13px !important;
          font-size: 13.5px !important;
          gap: 10px !important;
        }
        #asSidebar.as-collapsed .as-sidebar-title {
          display: block;
        }
      }

      @media print {
        #asSidebar, #asMobileBar, #asMobileBackdrop {
          display: none !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function findTabBar() {
    const buttons = Array.from(document.querySelectorAll('button'));
    const numbered = buttons.filter(b => /^[1-8]\.\s/.test(b.textContent.trim()));
    if (numbered.length < 4) return null;

    let el = numbered[0].parentElement;
    while (el && el !== document.body) {
      const count = numbered.filter(b => el.contains(b)).length;
      if (count >= 4) return { tabBar: el, buttons: numbered };
      el = el.parentElement;
    }
    return null;
  }

  function buildSidebar() {
    if (document.getElementById('asLayoutWrap')) return true;

    const found = findTabBar();
    if (!found) return false;

    injectStyles();

    const { tabBar, buttons } = found;
    const festSection = document.getElementById('section-fest');

    // Find the wrapper level that is a sibling of #section-fest
    let tabHost = tabBar;
    if (festSection) {
      let cur = tabBar;
      while (cur && cur.parentElement && !cur.parentElement.contains(festSection)) {
        cur = cur.parentElement;
      }
      if (cur && cur.parentElement && cur.parentElement.contains(festSection)) {
        tabHost = cur;
      }
    }

    const parent = tabHost.parentElement;
    if (!parent) return false;
    parent.classList.add('as-wide-parent');

    // Tag tab bar and buttons with icons
    tabHost.classList.add('as-tab-host');
    tabBar.classList.add('as-tab-list');
    buttons.forEach(btn => {
      btn.classList.add('as-tab-btn');
      const m = btn.textContent.trim().match(/^([1-8])\./);
      const icon = (m && TAB_ICONS[m[1]]) || '•';
      btn.setAttribute('data-as-icon', icon);
      btn.setAttribute('title', btn.textContent.trim());
    });

    // Create layout containers
    const layoutWrap = document.createElement('div');
    layoutWrap.id = 'asLayoutWrap';

    const backdrop = document.createElement('div');
    backdrop.id = 'asMobileBackdrop';

    const mobileBar = document.createElement('div');
    mobileBar.id = 'asMobileBar';
    mobileBar.innerHTML = `
      <button id="asOpenMobileBtn" type="button" class="as-mobile-open-btn">☰ Admin Menu</button>
      <span id="asMobileActiveLabel" class="as-mobile-active-label">1. Fest Info</span>
    `;

    const sidebar = document.createElement('aside');
    sidebar.id = 'asSidebar';
    sidebar.setAttribute('aria-label', 'Admin Navigation');
    sidebar.innerHTML = `
      <div class="as-sidebar-head">
        <span class="as-sidebar-title">Admin Navigation</span>
        <button id="asCollapseBtn" type="button" class="as-collapse-btn" title="Collapse / Expand Menu">◀</button>
        <button id="asCloseMobileBtn" type="button" class="as-close-mobile" title="Close Menu">✕</button>
      </div>
    `;

    const contentArea = document.createElement('div');
    contentArea.id = 'asContent';

    // Collect siblings after tabHost (the tab sections)
    const afterSiblings = [];
    let next = tabHost.nextElementSibling;
    while (next) {
      const tag = next.tagName;
      const isOverlay = getComputedStyle(next).position === 'fixed';
      if (tag !== 'SCRIPT' && tag !== 'STYLE' && !isOverlay) {
        afterSiblings.push(next);
      }
      next = next.nextElementSibling;
    }

    // Mount into DOM
    parent.insertBefore(mobileBar, tabHost);
    parent.insertBefore(layoutWrap, tabHost);
    document.body.appendChild(backdrop);

    sidebar.appendChild(tabHost);
    layoutWrap.appendChild(sidebar);
    layoutWrap.appendChild(contentArea);

    afterSiblings.forEach(el => contentArea.appendChild(el));

    // Collapse state (Desktop)
    const collapseBtn = document.getElementById('asCollapseBtn');
    if (localStorage.getItem('as_sidebar_collapsed') === '1') {
      sidebar.classList.add('as-collapsed');
      if (collapseBtn) collapseBtn.textContent = '▶';
    }

    if (collapseBtn) {
      collapseBtn.addEventListener('click', () => {
        const collapsed = sidebar.classList.toggle('as-collapsed');
        collapseBtn.textContent = collapsed ? '▶' : '◀';
        localStorage.setItem('as_sidebar_collapsed', collapsed ? '1' : '0');
      });
    }

    // Mobile Drawer controls
    function openMobileDrawer() {
      sidebar.classList.add('mobile-open');
      backdrop.classList.add('open');
    }
    function closeMobileDrawer() {
      sidebar.classList.remove('mobile-open');
      backdrop.classList.remove('open');
    }

    document.getElementById('asOpenMobileBtn')?.addEventListener('click', openMobileDrawer);
    document.getElementById('asCloseMobileBtn')?.addEventListener('click', closeMobileDrawer);
    backdrop.addEventListener('click', closeMobileDrawer);

    // Update mobile active label & auto-close drawer when a tab is clicked
    const activeLabel = document.getElementById('asMobileActiveLabel');
    buttons.forEach(btn => {
      btn.addEventListener('click', () => {
        if (activeLabel) activeLabel.textContent = btn.textContent.trim();
        if (window.innerWidth <= 920) closeMobileDrawer();
      });
    });

    return true;
  }

  function boot() {
    if (buildSidebar()) return;
    let tries = 0;
    const timer = setInterval(() => {
      tries++;
      if (buildSidebar() || tries > 20) clearInterval(timer);
    }, 200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
// Fix: Keep sidebar menu labels always visible in Light & Dark modes (prevents white-on-white text)
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;

  let isSyncing = false;

  function ensureFixStyle() {
    let st = document.getElementById('asTextVisibilityFix');
    if (!st) {
      st = document.createElement('style');
      st.id = 'asTextVisibilityFix';
      st.textContent = `
        /* Light Mode: inactive sidebar menu items always dark & readable */
        body:not(.fest-dark) [data-as-sidebar-fix="1"] button[data-as-nav-item="1"] {
          background-color: transparent !important;
          color: #334155 !important;
          -webkit-text-fill-color: #334155 !important;
          opacity: 1 !important;
        }
        body:not(.fest-dark) [data-as-sidebar-fix="1"] button[data-as-nav-item="1"] span {
          color: #334155 !important;
          -webkit-text-fill-color: #334155 !important;
          opacity: 1 !important;
        }
        body:not(.fest-dark) [data-as-sidebar-fix="1"] button[data-as-nav-item="1"]:hover {
          background-color: #f1f5f9 !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
        }
        body:not(.fest-dark) [data-as-sidebar-fix="1"] button[data-as-nav-item="1"]:hover span {
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
        }

        /* Light Mode: active sidebar item (Arts = Indigo, Sports = Emerald) */
        body:not(.fest-dark) [data-as-sidebar-fix="1"] button[data-as-nav-item="1"][data-as-active-item="1"] {
          background-color: #eef2ff !important;
          color: #3730a3 !important;
          -webkit-text-fill-color: #3730a3 !important;
        }
        body:not(.fest-dark) [data-as-sidebar-fix="1"] button[data-as-nav-item="1"][data-as-active-item="1"] span {
          color: #3730a3 !important;
          -webkit-text-fill-color: #3730a3 !important;
        }
        body:not(.fest-dark)[data-fest-wing="Sports"] [data-as-sidebar-fix="1"] button[data-as-nav-item="1"][data-as-active-item="1"] {
          background-color: #ecfdf5 !important;
          color: #047857 !important;
          -webkit-text-fill-color: #047857 !important;
        }
        body:not(.fest-dark)[data-fest-wing="Sports"] [data-as-sidebar-fix="1"] button[data-as-nav-item="1"][data-as-active-item="1"] span {
          color: #047857 !important;
          -webkit-text-fill-color: #047857 !important;
        }

        /* Dark Mode: crisp light text on dark sidebar */
        body.fest-dark [data-as-sidebar-fix="1"] button[data-as-nav-item="1"] {
          background-color: transparent !important;
          color: #e2e8f0 !important;
          -webkit-text-fill-color: #e2e8f0 !important;
          opacity: 1 !important;
        }
        body.fest-dark [data-as-sidebar-fix="1"] button[data-as-nav-item="1"] span {
          color: #e2e8f0 !important;
          -webkit-text-fill-color: #e2e8f0 !important;
          opacity: 1 !important;
        }
        body.fest-dark [data-as-sidebar-fix="1"] button[data-as-nav-item="1"]:hover {
          background-color: rgba(148, 163, 184, 0.14) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        body.fest-dark [data-as-sidebar-fix="1"] button[data-as-nav-item="1"][data-as-active-item="1"] {
          background-color: rgba(79, 70, 229, 0.30) !important;
          color: #c7d2fe !important;
          -webkit-text-fill-color: #c7d2fe !important;
        }
        body.fest-dark [data-as-sidebar-fix="1"] button[data-as-nav-item="1"][data-as-active-item="1"] span {
          color: #c7d2fe !important;
          -webkit-text-fill-color: #c7d2fe !important;
        }
        body.fest-dark[data-fest-wing="Sports"] [data-as-sidebar-fix="1"] button[data-as-nav-item="1"][data-as-active-item="1"] {
          background-color: rgba(5, 150, 105, 0.30) !important;
          color: #6ee7b7 !important;
          -webkit-text-fill-color: #6ee7b7 !important;
        }
        body.fest-dark[data-fest-wing="Sports"] [data-as-sidebar-fix="1"] button[data-as-nav-item="1"][data-as-active-item="1"] span {
          color: #6ee7b7 !important;
          -webkit-text-fill-color: #6ee7b7 !important;
        }
      `;
    }
    if (document.head && document.head.lastElementChild !== st) {
      document.head.appendChild(st);
    }
  }

  function isButtonActive(btn) {
    const oc = btn.getAttribute('onclick') || '';
    const m = oc.match(/['"]([a-zA-Z0-9_-]+)['"]/);
    if (m) {
      const sec = document.getElementById('section-' + m[1]);
      if (sec) return !sec.classList.contains('hidden') && getComputedStyle(sec).display !== 'none';
    }
    const cls = btn.className || '';
    return /\b(active|as-active|bg-indigo-50|bg-indigo-100|bg-indigo-600|bg-emerald-50|bg-emerald-600|text-indigo-700|text-indigo-600|text-emerald-700)\b/.test(cls);
  }

  function syncSidebarButtons() {
    if (isSyncing) return;
    isSyncing = true;
    try {
      ensureFixStyle();

      const sidebar =
        document.getElementById('asSidebar') ||
        document.getElementById('adminSidebar') ||
        document.querySelector('aside') ||
        Array.from(document.querySelectorAll('nav, div')).find(el => {
          const btns = el.querySelectorAll('button');
          return btns.length >= 6 && btns.length <= 16 &&
            /Teams\s*&\s*PIN/i.test(el.textContent || '') &&
            /Fest\s*Info/i.test(el.textContent || '');
        });

      if (!sidebar) return;
      if (sidebar.getAttribute('data-as-sidebar-fix') !== '1') {
        sidebar.setAttribute('data-as-sidebar-fix', '1');
      }

      const badClasses = [
        'text-white', 'text-transparent', 'text-slate-50', 'text-slate-100',
        'text-gray-50', 'text-gray-100', 'text-indigo-50', 'text-indigo-100'
      ];

      sidebar.querySelectorAll('button').forEach(btn => {
        const txt = (btn.textContent || '').trim();
        const oc = btn.getAttribute('onclick') || '';
        const isTabBtn =
          /\b[1-9]\.\s/.test(txt) ||
          /Fest Info|Teams|Categories|Items|Participants|Registrations|Results|Schedule|Account|Security/i.test(txt) ||
          /showTab|switchTab|openTab/i.test(oc);

        if (!isTabBtn) return;

        if (btn.getAttribute('data-as-nav-item') !== '1') {
          btn.setAttribute('data-as-nav-item', '1');
        }

        if (isButtonActive(btn)) {
          btn.setAttribute('data-as-active-item', '1');
        } else {
          btn.removeAttribute('data-as-active-item');
        }

        badClasses.forEach(c => {
          if (btn.classList.contains(c)) btn.classList.remove(c);
        });
      });
    } finally {
      isSyncing = false;
    }
  }

  function startFix() {
    syncSidebarButtons();
    setTimeout(syncSidebarButtons, 300);
    setTimeout(syncSidebarButtons, 900);

    document.addEventListener('click', () => {
      setTimeout(syncSidebarButtons, 30);
    });

    let t = null;
    const obs = new MutationObserver(() => {
      if (isSyncing) return;
      clearTimeout(t);
      t = setTimeout(syncSidebarButtons, 80);
    });
    if (document.body) {
      obs.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class']
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startFix);
  } else {
    startFix();
  }
})();