// reg-codes-searchable-select.js
// Upgrades "1. Select Competition Item" & "2. Participant (Admission No)" inside
// Admin Portal -> 6. Registration & Codes -> "Program Registration & Code Letters"
// with a unified Type-to-Search + Full Dropdown Combobox (100% synced with native <select> & + Register).
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__rcsModuleLoaded) return;
  window.__rcsModuleLoaded = true;

  const enhancedSelects = new WeakMap();
  let activeMenuCloser = null;

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function escapeRegex(s) {
    return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function normCompact(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9\u0D00-\u0D7F]+/g, '');
  }

  // =========================================================
  // 1. STYLES (LIGHT, DARK & SPORTS MODE COMPATIBLE)
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('rcsComboStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'rcsComboStyles';
      style.textContent = `
        /* Keep native <select> alive & synced in DOM without disturbing flex/grid layout */
        select.rcs-native-select {
          position: fixed !important;
          left: -9999px !important;
          top: 0 !important;
          width: 1px !important;
          height: 1px !important;
          opacity: 0 !important;
          pointer-events: none !important;
          margin: 0 !important;
          padding: 0 !important;
          border: 0 !important;
        }

        .rcs-combo {
          position: relative;
          width: 100%;
          display: flex;
          align-items: center;
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
        }

        .rcs-input {
          width: 100% !important;
          min-height: 44px;
          padding: 9px 62px 9px 14px !important;
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 12px !important;
          background-color: #ffffff !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          font-size: 13.5px !important;
          font-weight: 700 !important;
          font-family: inherit !important;
          outline: none !important;
          box-sizing: border-box !important;
          transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }
        .rcs-input::placeholder {
          color: #64748b !important;
          -webkit-text-fill-color: #64748b !important;
          font-weight: 600 !important;
        }
        .rcs-input:focus {
          border-color: #0284c7 !important;
          box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.18) !important;
        }
        body[data-fest-wing="Sports"] .rcs-input:focus {
          border-color: #059669 !important;
          box-shadow: 0 0 0 3px rgba(5, 150, 105, 0.18) !important;
        }
        .rcs-input:disabled {
          background-color: #f1f5f9 !important;
          color: #64748b !important;
          -webkit-text-fill-color: #64748b !important;
          cursor: not-allowed !important;
        }

        body.fest-dark .rcs-input {
          background-color: #0f172a !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }
        body.fest-dark .rcs-input::placeholder {
          color: #94a3b8 !important;
          -webkit-text-fill-color: #94a3b8 !important;
        }
        body.fest-dark .rcs-input:disabled {
          background-color: #1e293b !important;
          color: #94a3b8 !important;
          -webkit-text-fill-color: #94a3b8 !important;
        }

        .rcs-btns {
          position: absolute;
          right: 6px;
          top: 50%;
          transform: translateY(-50%);
          display: inline-flex;
          align-items: center;
          gap: 2px;
        }
        html body button.rcs-ico-btn[type="button"] {
          border: none !important;
          background: transparent !important;
          color: #475569 !important;
          -webkit-text-fill-color: #475569 !important;
          width: 26px;
          height: 28px;
          border-radius: 7px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 13px;
          font-weight: 900;
          padding: 0 !important;
          box-shadow: none !important;
        }
        html body button.rcs-ico-btn[type="button"]:hover {
          background: #e2e8f0 !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
        }
        body.fest-dark button.rcs-ico-btn[type="button"] {
          color: #cbd5e1 !important;
          -webkit-text-fill-color: #cbd5e1 !important;
        }
        body.fest-dark button.rcs-ico-btn[type="button"]:hover {
          background: #334155 !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        .rcs-clear-btn.rcs-hidden { display: none !important; }

        /* Floating Portal Menu (Attached to body so NEVER clipped by card overflow!) */
        .rcs-portal-menu {
          position: fixed;
          z-index: 2147483000;
          background: #ffffff;
          color: #0f172a;
          border: 1.5px solid #cbd5e1;
          border-radius: 14px;
          box-shadow: 0 20px 44px -12px rgba(15, 23, 42, 0.28);
          overflow: hidden;
          display: none;
          flex-direction: column;
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
        }
        .rcs-portal-menu.open { display: flex; }
        body.fest-dark .rcs-portal-menu {
          background: #0f172a;
          color: #f8fafc;
          border-color: #475569;
          box-shadow: 0 22px 50px rgba(0, 0, 0, 0.65);
        }

        .rcs-menu-bar {
          padding: 6px 12px;
          font-size: 11px;
          font-weight: 800;
          background: #f8fafc;
          color: #475569;
          border-bottom: 1px solid #e2e8f0;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-shrink: 0;
        }
        body.fest-dark .rcs-menu-bar {
          background: #1e293b;
          color: #cbd5e1;
          border-color: #334155;
        }

        .rcs-menu-list {
          max-height: 290px;
          overflow-y: auto;
          overscroll-behavior: contain;
          padding: 5px;
        }

        .rcs-opt {
          padding: 8.5px 11px;
          border-radius: 9px;
          font-size: 13px;
          font-weight: 700;
          color: #0f172a;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          line-height: 1.35;
          user-select: none;
        }
        body.fest-dark .rcs-opt { color: #f1f5f9; }
        .rcs-opt.active,
        .rcs-opt:hover {
          background: #e0f2fe;
          color: #0369a1;
        }
        body[data-fest-wing="Sports"] .rcs-opt.active,
        body[data-fest-wing="Sports"] .rcs-opt:hover {
          background: #d1fae5;
          color: #065f46;
        }
        body.fest-dark .rcs-opt.active,
        body.fest-dark .rcs-opt:hover {
          background: #1e3a8a;
          color: #ffffff;
        }
        .rcs-opt.selected {
          background: #eff6ff;
          color: #1d4ed8;
          font-weight: 800;
        }
        body.fest-dark .rcs-opt.selected {
          background: rgba(37, 99, 235, 0.35);
          color: #bfdbfe;
        }
        .rcs-opt mark {
          background: #fef08a;
          color: #0f172a;
          padding: 0 2px;
          border-radius: 3px;
          font-weight: 900;
        }
        body.fest-dark .rcs-opt mark {
          background: #facc15;
          color: #0f172a;
        }
        .rcs-empty {
          padding: 18px 14px;
          text-align: center;
          font-size: 12.5px;
          font-weight: 700;
          color: #64748b;
        }
        body.fest-dark .rcs-empty { color: #94a3b8; }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 2. LOCATE THE TWO TARGET <select> ELEMENTS IN "Program Registration & Code Letters"
  // =========================================================
  function findTargetRegCodesSelects() {
    const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, div'));
    const h = headings.find(el =>
      el.children.length <= 2 &&
      !el.closest('#arafQuickRegRoot') &&
      /Program\s+Registration\s*&\s*Code\s*Letters/i.test((el.textContent || '').trim()) &&
      (el.textContent || '').trim().length < 75
    );
    if (!h) return null;

    let box = h.parentElement;
    let steps = 0;
    let allSelects = [];
    while (box && box !== document.body && steps++ < 6) {
      allSelects = Array.from(box.querySelectorAll('select')).filter(s => !s.closest('#arafQuickRegRoot'));
      if (allSelects.length >= 2) break;
      box = box.parentElement;
    }
    if (!box || allSelects.length < 2) return null;

    let itemSel = null;
    let partSel = null;

    allSelects.forEach(sel => {
      const parentTxt = (sel.parentElement ? sel.parentElement.textContent : '') || '';
      const prevTxt = (sel.previousElementSibling ? sel.previousElementSibling.textContent : '') || '';
      const firstOpt = (sel.options && sel.options[0] ? sel.options[0].textContent : '') || '';
      const combined = `${prevTxt} ${parentTxt}`;

      if (!itemSel && (/Select\s+Competition\s+Item/i.test(combined) || /^Select\s+Item$/i.test(firstOpt.trim()))) {
        itemSel = sel;
      } else if (!partSel && (/Participant\s*\(\s*Admission\s*No\s*\)/i.test(combined) || /Select\s+an\s+item\s+first|Select\s+Participant/i.test(firstOpt.trim()))) {
        partSel = sel;
      }
    });

    // Fallback: locate the two selects sharing the form row with the "+ Register" button
    const regBtn = Array.from(box.querySelectorAll('button')).find(b =>
      !b.closest('#arafQuickRegRoot') && /^\+?\s*Register$/i.test((b.textContent || '').trim())
    );
    if ((!itemSel || !partSel) && regBtn) {
      let row = regBtn.parentElement;
      let s = 0;
      while (row && row !== box && s++ < 4) {
        const rowSels = Array.from(row.querySelectorAll('select')).filter(x => !x.closest('#arafQuickRegRoot'));
        if (rowSels.length >= 2) {
          if (!itemSel) itemSel = rowSels[0];
          if (!partSel) partSel = rowSels[1];
          break;
        }
        row = row.parentElement;
      }
    }

    if (!itemSel && !partSel) return null;
    return { box, itemSel, partSel, regBtn };
  }

  // =========================================================
  // 3. SEARCHABLE DROPDOWN COMBOBOX BUILDER
  // =========================================================
  function highlightMatches(label, tokens) {
    if (!tokens.length) return esc(label);
    const pattern = tokens.map(escapeRegex).filter(Boolean).join('|');
    if (!pattern) return esc(label);
    const re = new RegExp(`(${pattern})`, 'ig');
    return esc(label).replace(re, '<mark>$1</mark>');
  }

  function enhanceSelectToSearchable(sel, config) {
    if (!sel || enhancedSelects.has(sel)) return;

    const isParticipant = config.role === 'participant';

    // Hide native select out of visual layout while keeping it live for native JS
    sel.classList.add('rcs-native-select');

    const combo = document.createElement('div');
    combo.className = 'rcs-combo';
    combo.dataset.rcsRole = config.role;

    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'rcs-input';
    inp.autocomplete = 'off';
    inp.spellcheck = false;

    const btns = document.createElement('div');
    btns.className = 'rcs-btns';

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'rcs-ico-btn rcs-clear-btn rcs-hidden';
    clearBtn.title = 'Clear';
    clearBtn.textContent = '✕';

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'rcs-ico-btn rcs-toggle-btn';
    toggleBtn.title = 'Open Dropdown';
    toggleBtn.textContent = '▾';

    btns.appendChild(clearBtn);
    btns.appendChild(toggleBtn);
    combo.appendChild(inp);
    combo.appendChild(btns);

    sel.insertAdjacentElement('afterend', combo);

    // Floating dropdown menu attached to document.body
    const menu = document.createElement('div');
    menu.className = 'rcs-portal-menu';
    menu.innerHTML = `
      <div class="rcs-menu-bar">
        <span class="rcs-bar-count"></span>
        <span style="opacity:0.75;">Type to search • ↑↓ • Enter</span>
      </div>
      <div class="rcs-menu-list"></div>
    `;
    document.body.appendChild(menu);

    const barCount = menu.querySelector('.rcs-bar-count');
    const menuList = menu.querySelector('.rcs-menu-list');

    let isOpen = false;
    let isFiltering = false;
    let filteredOpts = [];
    let activeIdx = -1;

    function getAllValidOptions() {
      return Array.from(sel.options || []).filter(o =>
        o.value !== '' && !o.disabled
      ).map(o => ({
        value: o.value,
        label: String(o.textContent || '').trim()
      }));
    }

    function getPlaceholderText() {
      const opts = getAllValidOptions();
      const firstOpt = sel.options && sel.options[0] ? String(sel.options[0].textContent || '').trim() : '';
      if (isParticipant) {
        if (opts.length === 0) return firstOpt || 'Select an item first';
        return `🔍 Search Adm No. / Name or select (${opts.length})...`;
      }
      if (opts.length === 0) return firstOpt || 'Select Item';
      return `🔍 Search Item Code / Name or select (${opts.length})...`;
    }

    function getSelectedOptionLabel() {
      const val = sel.value;
      if (!val) return '';
      const opt = Array.from(sel.options || []).find(o => o.value === val);
      return opt ? String(opt.textContent || '').trim() : '';
    }

    function updateClearVisibility() {
      const hasVal = Boolean(sel.value || (isOpen && inp.value.trim()));
      clearBtn.classList.toggle('rcs-hidden', !hasVal);
    }

    function syncFromSelect() {
      const opts = getAllValidOptions();
      const selLabel = getSelectedOptionLabel();
      inp.placeholder = getPlaceholderText();

      // Disable input only if native <select> is explicitly disabled
      inp.disabled = Boolean(sel.disabled);

      if (!isOpen || !isFiltering) {
        if (inp.value !== selLabel) inp.value = selLabel;
      }
      updateClearVisibility();

      if (isOpen) {
        renderMenu(isFiltering ? inp.value : '');
      }
    }

    function positionMenu() {
      if (!isOpen) return;
      const rect = inp.getBoundingClientRect();
      const vw = window.innerWidth || document.documentElement.clientWidth;
      const vh = window.innerHeight || document.documentElement.clientHeight;
      const menuW = Math.min(Math.max(rect.width, 280), vw - 16);
      let left = rect.left;
      if (left + menuW > vw - 8) left = Math.max(8, vw - menuW - 8);

      const spaceBelow = vh - rect.bottom - 10;
      const spaceAbove = rect.top - 10;
      const openUp = spaceBelow < 210 && spaceAbove > spaceBelow;

      menu.style.left = `${left}px`;
      menu.style.width = `${menuW}px`;

      if (openUp) {
        const maxH = Math.min(310, Math.max(150, spaceAbove - 34));
        menuList.style.maxHeight = `${maxH}px`;
        menu.style.top = 'auto';
        menu.style.bottom = `${vh - rect.top + 5}px`;
      } else {
        const maxH = Math.min(310, Math.max(150, spaceBelow - 34));
        menuList.style.maxHeight = `${maxH}px`;
        menu.style.bottom = 'auto';
        menu.style.top = `${rect.bottom + 5}px`;
      }
    }

    function rankAndFilter(allOpts, rawQuery) {
      const q = String(rawQuery || '').trim();
      if (!q) return allOpts.slice();

      const qLower = q.toLowerCase();
      const qCleanAdm = qLower.replace(/^#/, '');
      const tokens = qLower.split(/\s+/).filter(Boolean);
      const compactTokens = tokens.map(normCompact).filter(Boolean);
      const exactAdmRe = qCleanAdm
        ? new RegExp(`(?:^|[\\s#\\[\\(\\-:])${escapeRegex(qCleanAdm)}(?:$|[\\s\\]\\)\\-:])`, 'i')
        : null;

      const scored = [];
      for (let i = 0; i < allOpts.length; i++) {
        const o = allOpts[i];
        const lblLower = o.label.toLowerCase();
        const lblCompact = normCompact(o.label);

        const allMatch = tokens.every((tk, idx) =>
          lblLower.includes(tk) || (compactTokens[idx] && lblCompact.includes(compactTokens[idx]))
        );
        if (!allMatch) continue;

        let score = 4;
        if (isParticipant && exactAdmRe && exactAdmRe.test(o.label)) {
          score = 0;
        } else if (lblLower.startsWith(qLower) || (qCleanAdm && lblLower.startsWith(`#${qCleanAdm}`)) || (qCleanAdm && lblLower.startsWith(`[${qCleanAdm}]`))) {
          score = 1;
        } else if (exactAdmRe && exactAdmRe.test(o.label)) {
          score = 2;
        } else if (lblLower.includes(qLower)) {
          score = 3;
        }
        scored.push({ opt: o, score, idx: i });
      }

      scored.sort((a, b) => a.score - b.score || a.idx - b.idx);
      return scored.map(x => x.opt);
    }

    function renderMenu(rawQuery) {
      const allOpts = getAllValidOptions();
      const q = String(rawQuery || '').trim();
      const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);

      if (allOpts.length === 0) {
        filteredOpts = [];
        activeIdx = -1;
        barCount.textContent = isParticipant ? '0 Participants' : '0 Items';
        menuList.innerHTML = `<div class="rcs-empty">${isParticipant ? 'ആദ്യം 1. Select Competition Item തിരഞ്ഞെടുക്കുക.' : 'ഇനങ്ങൾ ഒന്നും ലഭ്യമല്ല.'}</div>`;
        positionMenu();
        return;
      }

      filteredOpts = rankAndFilter(allOpts, q);
      barCount.textContent = q
        ? `${filteredOpts.length} / ${allOpts.length} matched`
        : `${allOpts.length} ${isParticipant ? 'participants' : 'items'}`;

      if (!filteredOpts.length) {
        activeIdx = -1;
        menuList.innerHTML = `<div class="rcs-empty">"${esc(q)}" — ഫലങ്ങളൊന്നും കണ്ടെത്തിയില്ല.</div>`;
        positionMenu();
        return;
      }

      const curVal = sel.value;
      if (q) {
        activeIdx = 0;
      } else {
        const selIdx = filteredOpts.findIndex(o => o.value === curVal);
        activeIdx = selIdx >= 0 ? selIdx : 0;
      }

      // Render up to 350 items cleanly (instant rendering, zero lag)
      const slice = filteredOpts.slice(0, 350);
      menuList.innerHTML = slice.map((o, idx) => {
        const isSel = o.value === curVal;
        const isAct = idx === activeIdx;
        return `
          <div class="rcs-opt ${isSel ? 'selected' : ''} ${isAct ? 'active' : ''}" data-rcs-idx="${idx}">
            <span>${highlightMatches(o.label, tokens)}</span>
            ${isSel ? '<span style="font-size:11px;flex-shrink:0;">✓</span>' : ''}
          </div>
        `;
      }).join('') + (filteredOpts.length > 350
        ? `<div class="rcs-empty" style="padding:8px;">കൂടുതൽ കാണാൻ ടൈപ്പ് ചെയ്ത് തിരയുക (+${filteredOpts.length - 350} more)</div>`
        : '');

      positionMenu();

      const activeEl = menuList.querySelector('.rcs-opt.active');
      if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
    }

    function openMenu(filterMode = false) {
      if (inp.disabled) return;
      if (activeMenuCloser && activeMenuCloser !== closeMenu) {
        activeMenuCloser();
      }
      isOpen = true;
      isFiltering = filterMode;
      activeMenuCloser = closeMenu;
      menu.classList.add('open');
      renderMenu(isFiltering ? inp.value : '');
      updateClearVisibility();
    }

    function closeMenu(restoreLabel = true) {
      if (!isOpen) return;
      isOpen = false;
      isFiltering = false;
      menu.classList.remove('open');
      if (activeMenuCloser === closeMenu) activeMenuCloser = null;
      if (restoreLabel) {
        inp.value = getSelectedOptionLabel();
      }
      updateClearVisibility();
    }

    function applySelection(opt) {
      if (!opt) return;
      const changed = sel.value !== opt.value;
      sel.value = opt.value;
      inp.value = opt.label;
      closeMenu(false);
      updateClearVisibility();

      if (changed) {
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }

      if (typeof config.onSelect === 'function') {
        config.onSelect(opt);
      }
    }

    function clearSelection() {
      const hadVal = Boolean(sel.value);
      sel.value = '';
      inp.value = '';
      isFiltering = false;
      updateClearVisibility();
      if (hadVal) {
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
      inp.focus();
      openMenu(false);
    }

    // Input interactions
    inp.addEventListener('focus', () => {
      openMenu(false);
      setTimeout(() => {
        try { if (inp.value) inp.select(); } catch (_) {}
      }, 0);
    });

    inp.addEventListener('click', () => {
      if (!isOpen) openMenu(false);
    });

    inp.addEventListener('input', () => {
      isFiltering = true;
      if (!isOpen) openMenu(true);
      else renderMenu(inp.value);
      updateClearVisibility();
    });

    inp.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!isOpen) {
          openMenu(false);
          return;
        }
        const items = menuList.querySelectorAll('.rcs-opt');
        if (!items.length) return;
        activeIdx = (activeIdx + 1) % items.length;
        items.forEach((el, i) => el.classList.toggle('active', i === activeIdx));
        items[activeIdx].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (!isOpen) {
          openMenu(false);
          return;
        }
        const items = menuList.querySelectorAll('.rcs-opt');
        if (!items.length) return;
        activeIdx = activeIdx <= 0 ? items.length - 1 : activeIdx - 1;
        items.forEach((el, i) => el.classList.toggle('active', i === activeIdx));
        items[activeIdx].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (isOpen && filteredOpts.length > 0) {
          const pick = filteredOpts[activeIdx >= 0 ? activeIdx : 0];
          if (pick) applySelection(pick);
        } else if (!isOpen && isParticipant && sel.value && config.regBtn && !config.regBtn.disabled) {
          config.regBtn.click();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu(true);
        inp.blur();
      } else if (e.key === 'Tab') {
        closeMenu(true);
      }
    });

    clearBtn.addEventListener('mousedown', e => e.preventDefault());
    clearBtn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      clearSelection();
    });

    toggleBtn.addEventListener('mousedown', e => e.preventDefault());
    toggleBtn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      if (isOpen) {
        closeMenu(true);
      } else {
        inp.focus();
        openMenu(false);
      }
    });

    // Click option inside floating menu
    menuList.addEventListener('mousedown', e => e.preventDefault());
    menuList.addEventListener('click', e => {
      const optEl = e.target && e.target.closest('.rcs-opt[data-rcs-idx]');
      if (!optEl) return;
      const idx = parseInt(optEl.dataset.rcsIdx, 10);
      const opt = filteredOpts[idx];
      if (opt) applySelection(opt);
    });

    // Close when clicking outside
    document.addEventListener('mousedown', e => {
      if (!isOpen) return;
      if (combo.contains(e.target) || menu.contains(e.target)) return;
      closeMenu(true);
    });

    window.addEventListener('scroll', positionMenu, { capture: true, passive: true });
    window.addEventListener('resize', positionMenu, { passive: true });

    // Sync whenever native JS changes <select> options, attributes, or value
    sel.addEventListener('change', syncFromSelect);

    const optObs = new MutationObserver(() => {
      syncFromSelect();
    });
    optObs.observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });

    // Hook programmatic `sel.value = ...` on this specific <select> instance only
    try {
      const protoDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
      if (protoDesc && protoDesc.get && protoDesc.set) {
        Object.defineProperty(sel, 'value', {
          configurable: true,
          get() { return protoDesc.get.call(this); },
          set(v) {
            protoDesc.set.call(this, v);
            syncFromSelect();
          }
        });
      }
    } catch (_) {}

    const api = { combo, inp, menu, syncFromSelect, focus: () => inp.focus(), open: () => openMenu(false) };
    enhancedSelects.set(sel, api);
    syncFromSelect();
    return api;
  }

  // =========================================================
  // 4. MOUNT & WATCH FOR DYNAMIC RE-RENDERS
  // =========================================================
  function mountIfNeeded() {
    injectStyles();
    const found = findTargetRegCodesSelects();
    if (!found) return;

    const { itemSel, partSel, regBtn } = found;

    if (partSel && !enhancedSelects.has(partSel)) {
      enhanceSelectToSearchable(partSel, {
        role: 'participant',
        regBtn
      });
    }

    if (itemSel && !enhancedSelects.has(itemSel)) {
      enhanceSelectToSearchable(itemSel, {
        role: 'item',
        regBtn,
        onSelect: () => {
          // Wait briefly for native JS to populate Participant options, then sync participant box
          setTimeout(() => {
            const pApi = partSel && enhancedSelects.get(partSel);
            if (pApi) pApi.syncFromSelect();
          }, 120);
          setTimeout(() => {
            const pApi = partSel && enhancedSelects.get(partSel);
            if (pApi) pApi.syncFromSelect();
          }, 420);
        }
      });
    }

    if (regBtn && !regBtn.dataset.rcsBound) {
      regBtn.dataset.rcsBound = '1';
      regBtn.addEventListener('click', () => {
        const resyncBoth = () => {
          const iApi = itemSel && enhancedSelects.get(itemSel);
          const pApi = partSel && enhancedSelects.get(partSel);
          if (iApi) iApi.syncFromSelect();
          if (pApi) pApi.syncFromSelect();
        };
        setTimeout(resyncBoth, 180);
        setTimeout(resyncBoth, 600);
        setTimeout(resyncBoth, 1200);
      });
    }
  }

  function boot() {
    mountIfNeeded();
    setTimeout(mountIfNeeded, 500);
    setTimeout(mountIfNeeded, 1500);
    setTimeout(mountIfNeeded, 3000);

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      clearTimeout(obsTimer);
      obsTimer = setTimeout(mountIfNeeded, 200);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();