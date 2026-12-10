// theme-contrast-fix.js - Crisp Black Text in Light Mode, Adaptive Light Text in Dark Mode,
// and Protection Against Tailwind Preflight Button Background Overrides
(function () {
  const path = window.location.pathname.toLowerCase();
  if (path.includes('tv') || path.includes('print') || path.includes('certificates')) return;

  function buildStyles() {
    return `
      /* ============================================================
         1. LIGHT MODE: CRISP BLACK TEXT & VISIBLE LOGO UPLOAD BUTTON
         ============================================================ */
      html body:not(.fest-dark) {
        color: #000000 !important;
      }

      /* Darken general headings, descriptions, labels, tables & inputs in Light Mode */
      body:not(.fest-dark) main h1,
      body:not(.fest-dark) main h2,
      body:not(.fest-dark) main h3,
      body:not(.fest-dark) main h4,
      body:not(.fest-dark) main p,
      body:not(.fest-dark) main label,
      body:not(.fest-dark) main th,
      body:not(.fest-dark) main td,
      body:not(.fest-dark) section h1,
      body:not(.fest-dark) section h2,
      body:not(.fest-dark) section h3,
      body:not(.fest-dark) section h4,
      body:not(.fest-dark) section p,
      body:not(.fest-dark) section label,
      body:not(.fest-dark) section th,
      body:not(.fest-dark) section td,
      body:not(.fest-dark) .aa-panel,
      body:not(.fest-dark) .sr-panel,
      body:not(.fest-dark) #psDashboardBox,
      body:not(.fest-dark) #biPanelBox,
      body:not(.fest-dark) #fbLogoUploaderBox,
      body:not(.fest-dark) .ms-modal-card,
      body:not(.fest-dark) .ae-card,
      body:not(.fest-dark) .rac-modal,
      body:not(.fest-dark) .ps-modal,
      body:not(.fest-dark) .aa-modal-box,
      body:not(.fest-dark) .bi-modal {
        color: #000000 !important;
      }

      body:not(.fest-dark) .text-slate-500,
      body:not(.fest-dark) .text-slate-600,
      body:not(.fest-dark) .text-slate-700,
      body:not(.fest-dark) .text-gray-500,
      body:not(.fest-dark) .text-gray-600,
      body:not(.fest-dark) .text-gray-700,
      body:not(.fest-dark) .ps-subtitle,
      body:not(.fest-dark) .ps-card-label,
      body:not(.fest-dark) .ps-card-sub,
      body:not(.fest-dark) .ps-legend,
      body:not(.fest-dark) .aa-panel-title,
      body:not(.fest-dark) .aa-panel-sub,
      body:not(.fest-dark) .sr-title,
      body:not(.fest-dark) .sr-sub,
      body:not(.fest-dark) .bi-title,
      body:not(.fest-dark) .bi-sub,
      body:not(.fest-dark) .rac-global-title {
        color: #111827 !important;
      }

      body:not(.fest-dark) input:not([type="checkbox"]):not([type="radio"]):not([type="color"]),
      body:not(.fest-dark) select,
      body:not(.fest-dark) textarea {
        color: #000000 !important;
      }
      body:not(.fest-dark) input::placeholder,
      body:not(.fest-dark) textarea::placeholder {
        color: #475569 !important;
        opacity: 1 !important;
      }

      /* Fix: Upload Arts / Sports Logo Section & Button (Light Mode = Crisp Black Text) */
      body:not(.fest-dark) #fbLogoUploaderBox {
        background-color: #f8fafc !important;
        border: 1.5px dashed #94a3b8 !important;
      }
      body:not(.fest-dark) #fbLogoUploaderBox div,
      body:not(.fest-dark) #fbLogoUploaderBox strong {
        color: #000000 !important;
      }
      html body:not(.fest-dark) button.fb-upload-btn[type="button"],
      html body:not(.fest-dark) #fbUploadBtn {
        background-color: #e0e7ff !important;
        background-image: none !important;
        border: 1.5px solid #4f46e5 !important;
        color: #000000 !important;
        -webkit-text-fill-color: #000000 !important;
        font-weight: 800 !important;
        box-shadow: 0 2px 8px rgba(79, 70, 229, 0.16) !important;
      }
      html body:not(.fest-dark) button.fb-upload-btn[type="button"]:hover,
      html body:not(.fest-dark) #fbUploadBtn:hover {
        background-color: #c7d2fe !important;
      }
      html body:not(.fest-dark)[data-fest-wing="Sports"] button.fb-upload-btn[type="button"],
      html body:not(.fest-dark)[data-fest-wing="Sports"] #fbUploadBtn {
        background-color: #d1fae5 !important;
        border: 1.5px solid #059669 !important;
        color: #000000 !important;
        -webkit-text-fill-color: #000000 !important;
      }
      html body:not(.fest-dark)[data-fest-wing="Sports"] button.fb-upload-btn[type="button"]:hover,
      html body:not(.fest-dark)[data-fest-wing="Sports"] #fbUploadBtn:hover {
        background-color: #a7f3d0 !important;
      }
      html body:not(.fest-dark) button.fb-remove-btn[type="button"],
      html body:not(.fest-dark) #fbRemoveBtn {
        background-color: #ffe4e6 !important;
        border: 1.5px solid #fda4af !important;
        color: #9f1239 !important;
        -webkit-text-fill-color: #9f1239 !important;
      }

      /* Protect ALL Other Custom Primary Buttons from Tailwind [type="button"] Transparent Reset */
      html body button.ps-btn-primary[type="button"],
      html body button.bi-btn.primary[type="button"],
      html body button.sr-btn.primary[type="button"],
      html body button.ae-save-btn[type="submit"],
      html body button.aa-pill.active[type="button"],
      html body button.ps-fpill.active[type="button"],
      html body button.bi-tab.active[type="button"] {
        background-color: #4f46e5 !important;
        background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body[data-fest-wing="Sports"] button.ps-btn-primary[type="button"],
      html body[data-fest-wing="Sports"] button.bi-btn.primary[type="button"],
      html body[data-fest-wing="Sports"] button.sr-btn.primary[type="button"],
      html body[data-fest-wing="Sports"] button.ae-save-btn[type="submit"],
      html body[data-fest-wing="Sports"] button.aa-pill.active[type="button"],
      html body[data-fest-wing="Sports"] button.ps-fpill.active[type="button"],
      html body[data-fest-wing="Sports"] button.bi-tab.active[type="button"] {
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }

      /* Protect Soft / Secondary Buttons in Light Mode (Black Text on White/Light Bg) */
      html body:not(.fest-dark) button.ps-btn-soft[type="button"],
      html body:not(.fest-dark) button.bi-btn:not(.primary)[type="button"],
      html body:not(.fest-dark) button.sr-btn:not(.primary)[type="button"],
      html body:not(.fest-dark) button.aa-pill:not(.active)[type="button"],
      html body:not(.fest-dark) button.ps-fpill:not(.active)[type="button"],
      html body:not(.fest-dark) button.rac-gbtn:not(.open):not(.lock)[type="button"] {
        background-color: #ffffff !important;
        border: 1px solid #cbd5e1 !important;
        color: #000000 !important;
        -webkit-text-fill-color: #000000 !important;
      }
      html body:not(.fest-dark) button.sr-slot-save[type="button"] {
        background-color: #059669 !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body:not(.fest-dark) button.sr-slot-del[type="button"] {
        background-color: #fee2e2 !important;
        color: #b91c1c !important;
        -webkit-text-fill-color: #b91c1c !important;
      }
      html body:not(.fest-dark) button.bi-btn.green[type="button"] {
        background-color: #ecfdf5 !important;
        border: 1px solid #a7f3d0 !important;
        color: #065f46 !important;
        -webkit-text-fill-color: #065f46 !important;
      }

      /* ============================================================
         2. DARK MODE: ADAPTIVE BRIGHT WHITE/SLATE TEXT & DARK SURFACES
         ============================================================ */
      html body.fest-dark {
        background-color: #020617 !important;
        color: #f8fafc !important;
      }

      body.fest-dark main h1,
      body.fest-dark main h2,
      body.fest-dark main h3,
      body.fest-dark main h4,
      body.fest-dark main p,
      body.fest-dark main label,
      body.fest-dark main th,
      body.fest-dark main td,
      body.fest-dark section h1,
      body.fest-dark section h2,
      body.fest-dark section h3,
      body.fest-dark section h4,
      body.fest-dark section p,
      body.fest-dark section label,
      body.fest-dark section th,
      body.fest-dark section td,
      body.fest-dark .aa-panel,
      body.fest-dark .sr-panel,
      body.fest-dark #psDashboardBox,
      body.fest-dark #biPanelBox,
      body.fest-dark #fbLogoUploaderBox,
      body.fest-dark .ms-modal-card,
      body.fest-dark .ae-card,
      body.fest-dark .rac-modal,
      body.fest-dark .ps-modal,
      body.fest-dark .aa-modal-box,
      body.fest-dark .bi-modal {
        color: #f8fafc !important;
      }

      body.fest-dark .ps-subtitle,
      body.fest-dark .ps-card-sub,
      body.fest-dark .ps-legend,
      body.fest-dark .aa-panel-sub,
      body.fest-dark .sr-sub,
      body.fest-dark .bi-sub {
        color: #cbd5e1 !important;
      }

      body.fest-dark #fbLogoUploaderBox {
        background-color: #0f172a !important;
        border: 1.5px dashed #475569 !important;
      }
      body.fest-dark #fbLogoUploaderBox div,
      body.fest-dark #fbLogoUploaderBox strong {
        color: #f8fafc !important;
      }
      html body.fest-dark button.fb-upload-btn[type="button"],
      html body.fest-dark #fbUploadBtn {
        background-color: #4f46e5 !important;
        background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
        border: 1.5px solid #818cf8 !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
        font-weight: 800 !important;
      }
      html body.fest-dark[data-fest-wing="Sports"] button.fb-upload-btn[type="button"],
      html body.fest-dark[data-fest-wing="Sports"] #fbUploadBtn {
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        border: 1.5px solid #34d399 !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body.fest-dark button.fb-remove-btn[type="button"],
      html body.fest-dark #fbRemoveBtn {
        background-color: rgba(190, 18, 60, 0.30) !important;
        border: 1.5px solid rgba(251, 113, 133, 0.55) !important;
        color: #fecdd3 !important;
        -webkit-text-fill-color: #fecdd3 !important;
      }

      html body.fest-dark button.ps-btn-soft[type="button"],
      html body.fest-dark button.bi-btn:not(.primary)[type="button"],
      html body.fest-dark button.sr-btn:not(.primary)[type="button"],
      html body.fest-dark button.aa-pill:not(.active)[type="button"],
      html body.fest-dark button.ps-fpill:not(.active)[type="button"],
      html body.fest-dark button.rac-gbtn[type="button"] {
        background-color: #1e293b !important;
        border: 1px solid #475569 !important;
        color: #f8fafc !important;
        -webkit-text-fill-color: #f8fafc !important;
      }

      body.fest-dark input:not([type="checkbox"]):not([type="radio"]):not([type="color"]),
      body.fest-dark select,
      body.fest-dark textarea {
        background-color: #1e293b !important;
        color: #f8fafc !important;
        border-color: #475569 !important;
      }
      body.fest-dark input::placeholder,
      body.fest-dark textarea::placeholder {
        color: #94a3b8 !important;
        opacity: 1 !important;
      }

      /* ============================================================
         3. AUTO-CONTRAST SAFETY NET ATTRIBUTES
         ============================================================ */
      [data-tcf-contrast="dark"] {
        color: #000000 !important;
        -webkit-text-fill-color: #000000 !important;
      }
      [data-tcf-contrast="light"] {
        color: #f8fafc !important;
        -webkit-text-fill-color: #f8fafc !important;
      }
    `;
  }

  function ensureStyleLast() {
    if (!document.head) return;
    let st = document.getElementById('fpGlobalThemeContrastFix');
    if (!st) {
      st = document.createElement('style');
      st.id = 'fpGlobalThemeContrastFix';
      st.textContent = buildStyles();
    }
    if (document.head.lastElementChild !== st) {
      document.head.appendChild(st);
    }
  }

  // Runtime guard: catches any button whose text accidentally blends into its background
  function parseRgb(str) {
    const m = String(str || '').match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)/i);
    if (!m) return null;
    const a = m[4] === undefined ? 1 : parseFloat(m[4]);
    return { r: +m[1], g: +m[2], b: +m[3], a };
  }

  function luminance(c) {
    return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
  }

  function getEffectiveBg(el) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const cs = getComputedStyle(cur);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return { gradient: true };
      const rgb = parseRgb(cs.backgroundColor);
      if (rgb && rgb.a > 0.25) return rgb;
      cur = cur.parentElement;
    }
    return document.body.classList.contains('fest-dark')
      ? { r: 2, g: 6, b: 23, a: 1 }
      : { r: 255, g: 255, b: 255, a: 1 };
  }

  let checking = false;

  function runContrastGuard() {
    if (checking || !document.body) return;
    checking = true;
    try {
      ensureStyleLast();
      const isDark = document.body.classList.contains('fest-dark');

      document.querySelectorAll('button, a').forEach(el => {
        if (el.offsetParent === null) return;
        if (el.closest('#festWingSwitcherBar, #msPublicDock, #msAlertBanner')) return;
        if (!(el.textContent || '').trim()) return;

        el.removeAttribute('data-tcf-contrast');
        const bg = getEffectiveBg(el);
        if (bg.gradient) return;

        const fg = parseRgb(getComputedStyle(el).color);
        if (!fg) return;

        const bgLum = luminance(bg);
        const fgLum = luminance(fg);

        if (!isDark && bgLum > 0.72 && fgLum > 0.72) {
          el.setAttribute('data-tcf-contrast', 'dark');
        } else if (isDark && bgLum < 0.32 && fgLum < 0.38) {
          el.setAttribute('data-tcf-contrast', 'light');
        }
      });
    } finally {
      checking = false;
    }
  }

  function boot() {
    ensureStyleLast();
    runContrastGuard();
    setTimeout(runContrastGuard, 350);
    setTimeout(runContrastGuard, 1000);

    // Keep our stylesheet at the end of <head> even after Tailwind Play CDN injects styles
    if (document.head) {
      let headTimer = null;
      const headObs = new MutationObserver(() => {
        clearTimeout(headTimer);
        headTimer = setTimeout(() => {
          ensureStyleLast();
          runContrastGuard();
        }, 60);
      });
      headObs.observe(document.head, { childList: true });
    }

    // Re-check whenever Dark Mode toggles or new UI renders
    if (document.body) {
      let bodyTimer = null;
      const bodyObs = new MutationObserver(() => {
        if (checking) return;
        clearTimeout(bodyTimer);
        bodyTimer = setTimeout(runContrastGuard, 120);
      });
      bodyObs.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class']
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();