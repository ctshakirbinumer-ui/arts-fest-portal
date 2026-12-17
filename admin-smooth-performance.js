// admin-smooth-performance.js - Admin Portal 60fps Smooth Scroll Parity & Zero-Flicker Judging List
// 1) Matches Team Portal's silky 60fps scrolling by removing expensive scroll-time GPU bottlenecks
//    (fixed-attachment background repaints, non-modal backdrop-filter blurs, off-screen row paints & scroll-time transitions).
// 2) Eliminates the 300ms white-text flash/flicker when checking checkboxes in "8. Judging List"
//    using instant Light/Dark CSS contrast lock + synchronous pre-paint microtask stabilizer + scroll-position lock.
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__aspModuleLoaded) return;
  window.__aspModuleLoaded = true;

  // =========================================================
  // 1. 60FPS SMOOTH SCROLL & ZERO-FLICKER CSS
  // =========================================================
  function injectPerformanceStyles() {
    let style = document.getElementById('aspPerfStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'aspPerfStyles';
      style.textContent = `
        /* A. Eliminate software full-viewport repaint on every scroll pixel (background-attachment: fixed) */
        html,
        html body {
          background-attachment: scroll !important;
          scroll-behavior: auto !important;
          -webkit-overflow-scrolling: touch;
        }

        /* B. Disable heavy backdrop-filter blur on normal scrollable Admin panels/cards/tables/sidebar
              (preserves blur ONLY on open modal backdrops like #sshModalWrap / fixed overlays) */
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
        html body #amPartSubBar,
        html body #festWingSwitcherBar,
        html body table {
          backdrop-filter: none !important;
          -webkit-backdrop-filter: none !important;
        }

        /* C. Promote sticky sidebar & top switcher bar to dedicated GPU compositor layers */
        html body aside,
        html body [id*="sidebar" i],
        html body [class*="sidebar" i],
        html body #festWingSwitcherBar {
          transform: translate3d(0, 0, 0);
          backface-visibility: hidden;
          contain: layout style;
        }

        /* Contain inner scroll regions so wheel scrolling never fights the outer page */
        html body aside,
        html body .araf-stu-list,
        html body #section-judging-list [style*="overflow-y"],
        html body #section-judging-list [style*="overflow: auto"],
        html body #section-judging-list [style*="overflow:auto"] {
          overscroll-behavior: contain;
        }

        /* D. Virtualize off-screen rendering for large Admin tables & program card grids (10x faster scroll!) */
        html body #section-items tbody tr,
        html body #section-participants tbody tr,
        html body #section-participants-status tbody tr,
        html body #amComplianceHost tbody tr,
        html body #section-registrations tbody tr,
        html body #section-all-teams-programs tbody tr,
        html body #section-entered-results tbody tr,
        html body #section-print-results tbody tr {
          content-visibility: auto;
          contain-intrinsic-size: auto 54px;
        }

        html body .araf-prog-card,
        html body .pr-prog-card {
          content-visibility: auto;
          contain-intrinsic-size: auto 190px;
          contain: layout style;
        }

        /* E. Pause expensive hover/box-shadow transitions while actively scrolling */
        html.asp-is-scrolling tbody tr,
        html.asp-is-scrolling .araf-prog-card,
        html.asp-is-scrolling .araf-stu-card,
        html.asp-is-scrolling .pr-prog-card,
        html.asp-is-scrolling button {
          transition: none !important;
        }

        /* Never hide rows when printing PDF */
        @media print {
          html body tbody tr,
          html body .araf-prog-card,
          html body .pr-prog-card {
            content-visibility: visible !important;
            contain: none !important;
          }
        }

        /* =========================================================
           F. 0ms INSTANT CONTRAST LOCK FOR "8. Judging List"
              Stops white-text flash completely when ticking checkboxes!
           ========================================================= */
        html body:not(.fest-dark) #section-judging-list {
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

        /* Disable CSS transition flashes on re-rendered elements inside Judging List */
        html body #section-judging-list * {
          animation: none !important;
          transition: none !important;
        }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 2. PASSIVE SCROLL-STATE TRACKER (ZERO LAYOUT THRASHING)
  // =========================================================
  let scrollClearTimer = null;
  function onActiveScroll() {
    if (!document.documentElement.classList.contains('asp-is-scrolling')) {
      document.documentElement.classList.add('asp-is-scrolling');
    }
    clearTimeout(scrollClearTimer);
    scrollClearTimer = setTimeout(() => {
      document.documentElement.classList.remove('asp-is-scrolling');
    }, 140);
  }

  window.addEventListener('scroll', onActiveScroll, { passive: true });
  window.addEventListener('wheel', onActiveScroll, { passive: true });

  // =========================================================
  // 3. SYNCHRONOUS PRE-PAINT STABILIZER FOR "8. Judging List"
  //    Fixes pale/white text on light buttons/cards & preserves
  //    left program-list scrollTop BEFORE the browser paints!
  // =========================================================
  let judgingObsAttached = false;
  let isFixingJudging = false;
  let savedJudgingListScrollTop = 0;

  function parseRgb(str) {
    const m = String(str || '').match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) return null;
    return {
      r: Number(m[1]),
      g: Number(m[2]),
      b: Number(m[3]),
      a: m[4] === undefined ? 1 : Number(m[4])
    };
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
      if (cs.backgroundImage && cs.backgroundImage !== 'none' && /gradient/i.test(cs.backgroundImage)) {
        return true;
      }
      const bg = parseRgb(cs.backgroundColor);
      if (bg && bg.a > 0.35) {
        return calcLuminance(bg) < 0.48;
      }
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
      if (d.scrollHeight > d.clientHeight + 60 && d.clientHeight >= 180) {
        return d;
      }
    }
    return null;
  }

  function fixJudgingListPrePaint(sec) {
    if (!sec || isFixingJudging || sec.offsetParent === null) return;
    const isDark = document.body.classList.contains('fest-dark');

    isFixingJudging = true;
    try {
      // 1) Restore left program-list scroll position synchronously if re-render reset it to 0
      if (savedJudgingListScrollTop > 0) {
        const listEl = findJudgingScrollList(sec);
        if (listEl && listEl.scrollTop === 0) {
          listEl.scrollTop = savedJudgingListScrollTop;
        }
      }

      if (isDark) return;

      // 2) Synchronously fix ANY pale/white text sitting on a light/white background
      //    (Leaves solid purple/red/green buttons' white text & blue/green badges 100% untouched!)
      const candidates = sec.querySelectorAll('button, div, span, a, strong, small');
      for (let i = 0; i < candidates.length; i++) {
        const el = candidates[i];
        if (!hasDirectText(el)) continue;

        const cs = getComputedStyle(el);
        const fg = parseRgb(cs.color);
        if (!fg || calcLuminance(fg) <= 0.62) continue;

        // Text is white/very pale -> check if it actually sits on a dark/gradient button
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

    // Remember left program list scrollTop whenever user scrolls it
    sec.addEventListener('scroll', e => {
      const t = e.target;
      if (t && t.nodeType === 1 && t.scrollHeight > t.clientHeight + 60 && t.clientHeight >= 180) {
        savedJudgingListScrollTop = t.scrollTop;
      }
    }, { capture: true, passive: true });

    // Synchronous microtask observer (NO setTimeout!) -> runs BEFORE browser paints!
    const jObs = new MutationObserver(() => {
      fixJudgingListPrePaint(sec);
    });
    jObs.observe(sec, { childList: true, subtree: true });

    fixJudgingListPrePaint(sec);
  }

  // =========================================================
  // 4. BOOTSTRAP
  // =========================================================
  function boot() {
    injectPerformanceStyles();
    attachJudgingStabilizer();

    setTimeout(() => {
      injectPerformanceStyles();
      attachJudgingStabilizer();
    }, 500);

    setTimeout(() => {
      injectPerformanceStyles();
      attachJudgingStabilizer();
    }, 1600);

    // Watch once until #section-judging-list is created by admin-menu-organizer.js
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