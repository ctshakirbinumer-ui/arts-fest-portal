// admin-menu-organizer.js - Admin Panel Menu Reorganizer + Zero-Flicker Stabilizer for Teams & Pin
// 1) Eliminates the 1-2 second flash/jump in "2. Teams & Pin" when native loadTeams() re-renders team cards
//    by synchronously preserving & re-attaching per-team access controls BEFORE browser repaint!
// 2) Keeps all reorganized Admin menus intact:
//    - 5. Participants ("Participants Details, Status, Points & Photo Manager" + Status & Points + Compliance Monitor)
//    - 7. Arts/Sports Programs & All-Teams Participants
//    - 8. Judging List
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__amOrgModuleLoaded) return;
  window.__amOrgModuleLoaded = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';

  const SIDEBAR_ACTIVE_CLASSES = [
    'active', 'asb-active', 'tab-active', 'active-tab', 'is-active', 'selected',
    'bg-indigo-600', 'bg-purple-600', 'bg-violet-600', 'bg-emerald-600', 'bg-blue-600', 'text-white'
  ];

  const state = {
    activeCustomTab: null,    // null | 'all_teams' | 'judging'
    partSubView: 'all',       // 'all' | 'directory' | 'status' | 'compliance'
    isHydratingStatus: false,
    allTeamsAutoSynced: false,
    complianceAutoSynced: false,
    judgingAutoSynced: false
  };

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  // =========================================================
  // 0. ZERO-FLICKER STABILIZER FOR "2. Teams & Pin"
  //    Synchronously preserves Stage / Non-Stage / Students / Approve Specific Item controls
  //    across native loadTeams() re-renders BEFORE the browser paints the next frame!
  // =========================================================
  const teamControlsCache = new Map(); // teamCode -> Array<HTMLElement>
  let teamsStabilizerInstalled = false;
  let isStabilizingTeams = false;

  function isInjectedTeamControlNode(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return false;
    const t = el.textContent || '';
    // Must contain access control pills / buttons, and must NOT be the native Team Code / Save PIN header
    if (/Team\s*Code:|Save\s*PIN/i.test(t)) return false;
    return /(Stage:\s*(Open|Locked)|Non-Stage:\s*(Open|Locked)|Students:\s*(Open|Locked)|Approve\s+Specific\s+Item)/i.test(t);
  }

  function findTeamCardsInSection(secTeams) {
    if (!secTeams) return [];
    const savePinBtns = Array.from(secTeams.querySelectorAll('button')).filter(b =>
      /Save\s*PIN/i.test((b.textContent || '').trim())
    );
    const cards = [];
    const seen = new Set();

    savePinBtns.forEach(btn => {
      let cur = btn.parentElement;
      let steps = 0;
      while (cur && cur !== secTeams && steps++ < 6) {
        const txt = cur.textContent || '';
        const codeMatches = txt.match(/Team\s*Code:\s*[A-Za-z0-9_-]+/gi) || [];
        if (codeMatches.length === 1) {
          if (!seen.has(cur)) {
            seen.add(cur);
            cards.push(cur);
          }
          break;
        }
        if (codeMatches.length > 1) break;
        cur = cur.parentElement;
      }
    });
    return cards;
  }

  function extractTeamKeyFromCard(card) {
    const m = (card.textContent || '').match(/Team\s*Code:\s*([A-Za-z0-9_-]+)/i);
    return m && m[1] ? m[1].trim().toUpperCase() : '';
  }

  function stabilizeTeamCardsNow() {
    const secTeams = document.getElementById('section-teams');
    if (!secTeams || isStabilizingTeams) return;
    isStabilizingTeams = true;
    try {
      const cards = findTeamCardsInSection(secTeams);
      cards.forEach(card => {
        const key = extractTeamKeyFromCard(card);
        if (!key) return;

        const directControls = Array.from(card.children).filter(isInjectedTeamControlNode);
        const freshControls = directControls.filter(el => el.dataset.amPreservedAc !== '1');
        const preservedControls = directControls.filter(el => el.dataset.amPreservedAc === '1');

        if (freshControls.length > 0) {
          // If the add-on script just injected brand-new updated controls, cleanly drop any older preserved copies
          if (preservedControls.length > 0) {
            preservedControls.forEach(old => old.remove());
          }
          teamControlsCache.set(key, freshControls);
        } else if (preservedControls.length === 0) {
          // Native loadTeams() just wiped the card! Immediately re-attach the live preserved nodes BEFORE repaint!
          const cached = teamControlsCache.get(key);
          if (cached && cached.length > 0) {
            cached.forEach(node => {
              if (!node.isConnected) {
                node.dataset.amPreservedAc = '1';
                card.appendChild(node);
              }
            });
          }
        }
      });
    } finally {
      isStabilizingTeams = false;
    }
  }

  function installTeamsAntiFlickerObserver() {
    const secTeams = document.getElementById('section-teams');
    if (!secTeams || teamsStabilizerInstalled) return;
    teamsStabilizerInstalled = true;
    stabilizeTeamCardsNow();

    // Synchronous microtask observer (NO setTimeout!) -> restores controls BEFORE browser paints!
    const teamObs = new MutationObserver(() => {
      stabilizeTeamCardsNow();
    });
    teamObs.observe(secTeams, { childList: true, subtree: true });
  }

  // =========================================================
  // 1. STYLES
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('amOrgStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'amOrgStyles';
      style.textContent = `
        /* Permanently hide old standalone "Participants Status & Points" sidebar button */
        html body #phStatusNavBtn {
          display: none !important;
        }

        [data-am-hidden-section="1"],
        [data-am-part-hidden="1"] {
          display: none !important;
        }

        html body #amStatusHost[data-am-show="1"],
        html body #amStatusHost[data-am-show="1"] > #section-participants-status {
          display: block !important;
          visibility: visible !important;
          opacity: 1 !important;
        }
        html body #amStatusHost[data-am-show="0"],
        html body #amComplianceHost[data-am-show="0"] {
          display: none !important;
        }
        html body #amComplianceHost[data-am-show="1"] {
          display: block !important;
          visibility: visible !important;
          opacity: 1 !important;
        }

        #section-judging-list > *,
        #section-all-teams-programs > * {
          visibility: visible;
          opacity: 1;
        }

        /* Sidebar Buttons Alignment & Single Pseudo-Icon Override */
        html body button[data-am-pseudo-ico]::before {
          content: attr(data-am-pseudo-ico) !important;
        }
        html body #amAllTeamsNavBtn,
        html body #amJudgingNavBtn {
          width: 100% !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
          display: flex !important;
          align-items: center !important;
          justify-content: flex-start !important;
          margin-left: 0 !important;
          margin-right: 0 !important;
          overflow: hidden !important;
          transform: none !important;
        }
        #amAllTeamsNavBtn .am-sb-lbl,
        #amJudgingNavBtn .am-sb-lbl {
          flex: 1 1 auto;
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          text-align: left;
        }

        html body #amAllTeamsNavBtn.am-sb-active,
        html body #amJudgingNavBtn.am-sb-active {
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5 0%, #6366f1 55%, #7c3aed 100%) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          border-color: transparent !important;
          outline: none !important;
          box-shadow: 0 8px 20px -6px rgba(79, 70, 229, 0.52) !important;
          transform: none !important;
        }
        html body[data-fest-wing="Sports"] #amAllTeamsNavBtn.am-sb-active,
        html body[data-fest-wing="Sports"] #amJudgingNavBtn.am-sb-active {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669 0%, #0d9488 60%, #0284c7 100%) !important;
          box-shadow: 0 8px 20px -6px rgba(5, 150, 105, 0.50) !important;
        }
        html body #amAllTeamsNavBtn.am-sb-active *,
        html body #amJudgingNavBtn.am-sb-active * {
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }

        html body button[data-am-inactive="1"] {
          background-color: transparent !important;
          background-image: none !important;
          color: #334155 !important;
          -webkit-text-fill-color: #334155 !important;
          box-shadow: none !important;
          border-color: transparent !important;
          outline: none !important;
          transform: none !important;
        }
        html body button[data-am-inactive="1"] * {
          color: inherit !important;
          -webkit-text-fill-color: inherit !important;
        }
        html body.fest-dark button[data-am-inactive="1"] {
          color: #cbd5e1 !important;
          -webkit-text-fill-color: #cbd5e1 !important;
        }

        /* Sub-Navigation Strip inside 5. Participants */
        #amPartSubBar {
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
          margin: 10px 0 14px;
          padding: 13px 16px;
          border-radius: 18px;
          background: linear-gradient(135deg, #eef2ff 0%, #f8fafc 100%);
          border: 1.5px solid #c7d2fe;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        body.fest-dark #amPartSubBar {
          background: rgba(30, 41, 59, 0.82);
          border-color: #334155;
          color: #f8fafc;
        }
        .am-sub-title {
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 15.5px;
          font-weight: 900;
          color: #312e81;
          display: flex;
          align-items: center;
          gap: 7px;
        }
        body.fest-dark .am-sub-title { color: #e0e7ff; }
        .am-sub-pills { display: flex; flex-wrap: wrap; gap: 6px; }
        html body button.am-pill[type="button"] {
          border: 1.5px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #334155 !important;
          -webkit-text-fill-color: #334155 !important;
          padding: 6.5px 12px;
          border-radius: 10px;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
          white-space: nowrap;
          transition: all 0.14s ease;
        }
        body.fest-dark button.am-pill[type="button"] {
          background-color: #0f172a !important;
          border-color: #475569 !important;
          color: #e2e8f0 !important;
          -webkit-text-fill-color: #e2e8f0 !important;
        }
        html body button.am-pill.active[type="button"] {
          border-color: transparent !important;
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5, #7c3aed) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          box-shadow: 0 5px 14px -5px rgba(79, 70, 229, 0.48);
        }
        html body[data-fest-wing="Sports"] button.am-pill.active[type="button"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        }

        .am-host-block { margin-top: 16px; }
        .am-empty-box {
          padding: 36px 20px;
          text-align: center;
          border: 1.5px dashed #cbd5e1;
          border-radius: 20px;
          background: rgba(255, 255, 255, 0.9);
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
          font-weight: 700;
          color: #475569;
        }
        body.fest-dark .am-empty-box {
          background: rgba(15, 23, 42, 0.9);
          border-color: #334155;
          color: #cbd5e1;
        }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 2. DOM SECTION & SIDEBAR LOCATORS
  // =========================================================
  function findSidebarContainer() {
    const btns = Array.from(document.querySelectorAll('aside button, nav button, [id*="sidebar" i] button, [class*="sidebar" i] button'));
    const anchor = btns.find(b => /Fest\s*Info|Categories|Items/i.test((b.textContent || '').trim()));
    return anchor ? anchor.parentElement : null;
  }

  function findRegistrationsSection() {
    const byId =
      document.getElementById('section-registrations') ||
      document.getElementById('section-registration') ||
      document.getElementById('section-codes') ||
      document.getElementById('section-reg-codes');
    if (byId) return byId;

    const container = findSidebarContainer();
    if (container) {
      const regBtn = Array.from(container.querySelectorAll('button')).find(b =>
        /Registration\s*&?\s*Codes/i.test((b.textContent || '').trim())
      );
      const oc = (regBtn && regBtn.getAttribute('onclick')) || '';
      const m = oc.match(/showSection\(\s*['"]([^'"]+)['"]/i);
      if (m && m[1]) {
        const el = document.getElementById(`section-${m[1]}`) || document.getElementById(m[1]);
        if (el) return el;
      }
    }

    const secs = Array.from(document.querySelectorAll('main > section, section[id^="section-"]'));
    return secs.find(s =>
      s.id !== 'section-participants' &&
      s.id !== 'section-judging-list' &&
      s.id !== 'section-all-teams-programs' &&
      /Judging\s+List\s*&\s*Concept\s+Note|Registration\s+Count\s*&\s*Compliance|Code\s*Letter/i.test(s.textContent || '')
    ) || null;
  }

  function ensureCustomSection(id) {
    let sec = document.getElementById(id);
    if (sec) return sec;
    const refSec =
      document.getElementById('section-participants') ||
      document.getElementById('section-results') ||
      document.getElementById('section-items');
    if (!refSec || !refSec.parentElement) return null;

    sec = document.createElement('section');
    sec.id = id;
    sec.className = 'hidden';
    sec.style.display = 'none';
    refSec.parentElement.appendChild(sec);
    return sec;
  }

  // =========================================================
  // 3. CREATE NEW SIDEBAR BUTTONS ("7. Arts/Sports Programs..." & "8. Judging List")
  // =========================================================
  function setSingleSidebarIcon(btn, emoji, label) {
    const beforeContent = getComputedStyle(btn, '::before').content;
    const hasPseudoIcon = Boolean(
      beforeContent &&
      beforeContent !== 'none' &&
      beforeContent !== 'normal' &&
      beforeContent !== '""' &&
      beforeContent !== "''"
    );

    Array.from(btn.attributes).forEach(attr => {
      if (attr.name.startsWith('data-') && !attr.name.startsWith('data-am-')) {
        const val = String(attr.value || '').trim();
        if (val && val.length <= 6 && !/[a-zA-Z0-9]/.test(val)) {
          btn.setAttribute(attr.name, emoji);
        }
      }
    });

    if (hasPseudoIcon) {
      btn.setAttribute('data-am-pseudo-ico', emoji);
      btn.innerHTML = `<span class="am-sb-lbl">${esc(label)}</span>`;
      return;
    }

    const iconChild = Array.from(btn.children).find(ch =>
      ch.querySelector('svg') ||
      /ico|icon/i.test(ch.className || '') ||
      (ch.children.length === 0 && ch.textContent.trim().length > 0 && ch.textContent.trim().length <= 6 && !/[a-zA-Z0-9]/.test(ch.textContent.trim()))
    );

    if (iconChild) {
      const preserved = iconChild.cloneNode(true);
      preserved.textContent = emoji;
      btn.innerHTML = '';
      btn.appendChild(preserved);
      const lbl = document.createElement('span');
      lbl.className = 'am-sb-lbl';
      lbl.textContent = label;
      btn.appendChild(lbl);
    } else {
      btn.innerHTML = `<span style="margin-right:8px;flex-shrink:0;">${emoji}</span><span class="am-sb-lbl">${esc(label)}</span>`;
    }
  }

  function ensureNavButton(id, emoji, label, onClickFn) {
    let btn = document.getElementById(id);
    if (btn) return btn;
    const container = findSidebarContainer();
    if (!container) return null;

    const template = Array.from(container.querySelectorAll('button')).find(b =>
      /Items|Categories|Fest\s*Info/i.test((b.textContent || '').trim())
    ) || container.querySelector('button');
    if (!template) return null;

    btn = template.cloneNode(true);
    btn.id = id;
    btn.type = 'button';
    btn.removeAttribute('onclick');
    btn.removeAttribute('data-section');
    btn.removeAttribute('data-target');
    btn.removeAttribute('data-tab');
    btn.removeAttribute('data-er-pseudo-ico');
    btn.removeAttribute('data-ph-pseudo-ico');
    btn.removeAttribute('data-pr-pseudo-ico');
    btn.removeAttribute('data-sh-pseudo-ico');
    btn.removeAttribute('data-er-is-gallery-btn');
    btn.classList.remove(
      ...SIDEBAR_ACTIVE_CLASSES,
      'er-sb-active', 'ph-sb-active', 'pr-sb-active', 'sh-sb-active', 'am-sb-active', 'er-gallery-nav-btn'
    );
    btn.title = label;

    const prevFlag = window.__shOrderingNow;
    window.__shOrderingNow = true;
    try {
      container.appendChild(btn);
    } finally {
      window.__shOrderingNow = prevFlag;
    }

    setSingleSidebarIcon(btn, emoji, label);

    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      onClickFn();
    });

    return btn;
  }

  function ensureAllNewSidebarMenus() {
    ensureCustomSection('section-all-teams-programs');
    ensureCustomSection('section-judging-list');

    ensureNavButton(
      'amAllTeamsNavBtn',
      '🌐',
      `7. ${activeWing} Programs & All-Teams Participants`,
      () => openCustomTab('all_teams')
    );

    ensureNavButton(
      'amJudgingNavBtn',
      '⚖️',
      '8. Judging List',
      () => openCustomTab('judging')
    );

    const oldStatusBtn = document.getElementById('phStatusNavBtn');
    if (oldStatusBtn) oldStatusBtn.style.setProperty('display', 'none', 'important');
  }

  // =========================================================
  // 4. HIGHEST-ROOT WIDGET FINDER (MOVES FULL WIDGETS INTACT)
  // =========================================================
  function findHighestWidgetRoot(rootEl, hasTarget, hasOther) {
    if (!rootEl || !hasTarget(rootEl)) return null;
    let cur = rootEl;
    let safety = 0;

    while (safety++ < 18) {
      if (cur !== rootEl && hasTarget(cur) && !hasOther(cur)) {
        return cur;
      }
      const next = Array.from(cur.children).find(ch =>
        ch.tagName !== 'SCRIPT' &&
        ch.tagName !== 'STYLE' &&
        hasTarget(ch)
      );
      if (!next) break;
      cur = next;
    }

    if (cur !== rootEl && hasTarget(cur) && !hasOther(cur)) return cur;
    return null;
  }

  function hasComplianceText(el) {
    const t = el.textContent || '';
    return /Student\s+Registration\s+Count\s*&\s*Compliance\s+Monitor/i.test(t) &&
           (/Incomplete\s*\/\s*Not\s*Registered/i.test(t) || /COMPLIANCE\s+STATUS/i.test(t));
  }

  function hasJudgingText(el) {
    const t = el.textContent || '';
    return /Judging\s+List\s*&\s*Concept\s+Note\s+Center/i.test(t) &&
           (/Download\s+Judging\s+List/i.test(t) || /Song\s*\/\s*Topic\s+Items/i.test(t) || /Download\s*\/\s*Print\s+PDF/i.test(t));
  }

  function hasAllTeamsMainText(el) {
    const t = el.textContent || '';
    return /Programs\s*&\s*All-Teams\s+Participants/i.test(t) &&
           Boolean(el.querySelector('select, input')) &&
           (/All\s+Teams/i.test(t) || /Search\s+program\s+code/i.test(t));
  }

  function hasAllTeamsTabBarText(el) {
    const t = el.textContent || '';
    return /All-Teams\s+Program\s+Registrations/i.test(t) &&
           /All-Teams\s+Song\s*\/\s*Topic\s+Submissions/i.test(t);
  }

  function hasAllTeamsAnyText(el) {
    return hasAllTeamsMainText(el) || hasAllTeamsTabBarText(el);
  }

  function hasNativeRegCodesText(el) {
    const t = el.textContent || '';
    if (/Assign\s+Code\s+Letter|Generate\s+Code\s+Letters|Code\s+Letters\s+Management|Randomize\s+Codes|Registration\s*&\s*Codes|Auto-Generate\s+Codes/i.test(t)) {
      return true;
    }
    const forms = Array.from(el.querySelectorAll('form'));
    if (forms.some(f => !hasJudgingText(f) && !hasComplianceText(f) && !hasAllTeamsAnyText(f))) {
      return true;
    }
    return false;
  }

  function adoptAllWidgets() {
    const secParts = document.getElementById('section-participants');
    const regSec = findRegistrationsSection();

    if (secParts) {
      ensureParticipantsHostsAndSubBar(secParts);
      renameParticipantsManagerHeadings(secParts);

      const statusHost = document.getElementById('amStatusHost');
      const statusSec = document.getElementById('section-participants-status');
      if (statusHost && statusSec && statusSec.parentElement !== statusHost) {
        statusHost.appendChild(statusSec);
        statusSec.classList.remove('hidden');
        statusSec.style.setProperty('display', 'block', 'important');
      }

      const compHost = document.getElementById('amComplianceHost');
      if (regSec && compHost) {
        const compNode = findHighestWidgetRoot(
          regSec,
          hasComplianceText,
          el => hasJudgingText(el) || hasAllTeamsAnyText(el) || hasNativeRegCodesText(el)
        );
        if (compNode && compNode.parentElement !== compHost) {
          compHost.innerHTML = '';
          compHost.appendChild(compNode);
        }
      }
    }

    const judgingSec = ensureCustomSection('section-judging-list');
    if (regSec && judgingSec) {
      const judgNode = findHighestWidgetRoot(
        regSec,
        hasJudgingText,
        el => hasComplianceText(el) || hasAllTeamsAnyText(el) || hasNativeRegCodesText(el)
      );
      if (judgNode && judgNode.parentElement !== judgingSec) {
        judgingSec.querySelector('.am-empty-box')?.remove();
        judgingSec.appendChild(judgNode);
      }
    }

    const allTeamsSec = ensureCustomSection('section-all-teams-programs');
    if (regSec && allTeamsSec) {
      let movedAny = true;
      let guard = 0;
      while (movedAny && guard++ < 4) {
        movedAny = false;
        const atNode = findHighestWidgetRoot(
          regSec,
          hasAllTeamsAnyText,
          el => hasJudgingText(el) || hasComplianceText(el) || hasNativeRegCodesText(el)
        );
        if (atNode && atNode.parentElement !== allTeamsSec) {
          allTeamsSec.querySelector('.am-empty-box')?.remove();
          allTeamsSec.appendChild(atNode);
          movedAny = true;
        }
      }

      Array.from(regSec.children).forEach(ch => {
        if (ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE') return;
        const txt = ch.textContent || '';
        if (/All-Teams\s+Song\s*\/\s*Topic\s+Submissions/i.test(txt) &&
            !hasJudgingText(ch) && !hasComplianceText(ch) && !hasNativeRegCodesText(ch)) {
          allTeamsSec.querySelector('.am-empty-box')?.remove();
          allTeamsSec.appendChild(ch);
        }
      });
    }

    applyParticipantsSubView();
  }

  // =========================================================
  // 5. 5. PARTICIPANTS SUB-VIEW MANAGER
  // =========================================================
  function renameParticipantsManagerHeadings(secParts) {
    if (!secParts) return;

    secParts.querySelectorAll('h1, h2, h3, .ph-title').forEach(h => {
      if (h.closest('#amStatusHost') || h.closest('#amComplianceHost') || h.closest('#rvhAdminRegRoot')) return;
      const txt = h.textContent || '';
      if (/Participants\s+Directory\s*&\s*Photo\s+Manager/i.test(txt)) {
        h.textContent = txt.replace(
          /Participants\s+Directory\s*&\s*Photo\s+Manager/i,
          'Participants Details, Status, Points & Photo Manager'
        );
      }
    });

    const rvhBar = document.getElementById('rvhAdminPartTabs');
    if (rvhBar) {
      const dirTab = rvhBar.querySelector('[data-rvh-atab="directory"]');
      if (dirTab && !/Details,\s*Status,\s*Points/i.test(dirTab.textContent || '')) {
        dirTab.textContent = '👥 Participants Details, Status, Points & Photo Manager';
      }
    }
  }

  function ensureParticipantsHostsAndSubBar(secParts) {
    let subBar = document.getElementById('amPartSubBar');
    if (!subBar) {
      subBar = document.createElement('div');
      subBar.id = 'amPartSubBar';
      const rvhRegRoot = document.getElementById('rvhAdminRegRoot');
      const rvhTabs = document.getElementById('rvhAdminPartTabs');
      if (rvhRegRoot && rvhRegRoot.parentElement === secParts) {
        rvhRegRoot.insertAdjacentElement('afterend', subBar);
      } else if (rvhTabs && rvhTabs.parentElement === secParts) {
        rvhTabs.insertAdjacentElement('afterend', subBar);
      } else {
        secParts.insertBefore(subBar, secParts.firstChild);
      }
    }

    let statusHost = document.getElementById('amStatusHost');
    if (!statusHost) {
      statusHost = document.createElement('div');
      statusHost.id = 'amStatusHost';
      statusHost.className = 'am-host-block';
      secParts.appendChild(statusHost);
    }

    let compHost = document.getElementById('amComplianceHost');
    if (!compHost) {
      compHost = document.createElement('div');
      compHost.id = 'amComplianceHost';
      compHost.className = 'am-host-block';
      secParts.appendChild(compHost);
    }

    renderParticipantsSubBar(subBar);
  }

  function renderParticipantsSubBar(subBar) {
    if (!subBar) return;
    subBar.innerHTML = `
      <div class="am-sub-title">
        <span>👥</span>
        <span>Participants Details, Status, Points &amp; Photo Manager</span>
      </div>
      <div class="am-sub-pills">
        <button type="button" class="am-pill ${state.partSubView === 'all' ? 'active' : ''}" data-am-pv="all">📑 Show All</button>
        <button type="button" class="am-pill ${state.partSubView === 'directory' ? 'active' : ''}" data-am-pv="directory">📸 Details &amp; Photos</button>
        <button type="button" class="am-pill ${state.partSubView === 'status' ? 'active' : ''}" data-am-pv="status">🏅 Status &amp; Points</button>
        <button type="button" class="am-pill ${state.partSubView === 'compliance' ? 'active' : ''}" data-am-pv="compliance">🚦 Incomplete / Compliant</button>
      </div>
    `;

    subBar.querySelectorAll('[data-am-pv]').forEach(btn => {
      btn.onclick = () => {
        state.partSubView = btn.dataset.amPv;
        renderParticipantsSubBar(subBar);
        applyParticipantsSubView();
        if (state.partSubView === 'all' || state.partSubView === 'status') {
          hydrateStatusPointsSection();
        }
        if (state.partSubView === 'all' || state.partSubView === 'compliance') {
          autoSyncComplianceOnce();
        }
      };
    });
  }

  function applyParticipantsSubView() {
    const secParts = document.getElementById('section-participants');
    if (!secParts) return;

    const rvhTabs = document.getElementById('rvhAdminPartTabs');
    const rvhRegRoot = document.getElementById('rvhAdminRegRoot');
    const subBar = document.getElementById('amPartSubBar');
    const statusHost = document.getElementById('amStatusHost');
    const compHost = document.getElementById('amComplianceHost');

    const showDir = state.partSubView === 'all' || state.partSubView === 'directory';
    const showStatus = state.partSubView === 'all' || state.partSubView === 'status';
    const showComp = state.partSubView === 'all' || state.partSubView === 'compliance';

    Array.from(secParts.children).forEach(ch => {
      if (ch === rvhTabs || ch === rvhRegRoot || ch === subBar || ch === statusHost || ch === compHost) return;
      if (ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE') return;
      if (showDir) ch.removeAttribute('data-am-part-hidden');
      else ch.setAttribute('data-am-part-hidden', '1');
    });

    if (statusHost) statusHost.setAttribute('data-am-show', showStatus ? '1' : '0');
    if (compHost) compHost.setAttribute('data-am-show', showComp ? '1' : '0');
  }

  function hydrateStatusPointsSection() {
    const statusSec = document.getElementById('section-participants-status');
    const statusHost = document.getElementById('amStatusHost');
    const oldBtn = document.getElementById('phStatusNavBtn');
    if (!statusSec || !statusHost || !oldBtn) return;

    if (statusSec.parentElement !== statusHost) {
      statusHost.appendChild(statusSec);
    }

    const alreadyPopulated = Boolean(statusSec.querySelector('table') || statusSec.innerHTML.trim().length > 150);
    if (alreadyPopulated) {
      statusSec.classList.remove('hidden');
      statusSec.style.setProperty('display', 'block', 'important');
      return;
    }

    state.isHydratingStatus = true;
    try {
      oldBtn.click();
    } catch (_) {
    } finally {
      state.isHydratingStatus = false;
    }

    const cleanSidebarAfterHydrate = () => {
      const sb = findSidebarContainer();
      if (sb) {
        Array.from(sb.querySelectorAll('button')).forEach(b => {
          b.classList.remove('ph-sb-active');
          b.removeAttribute('data-ph-inactive');
          b.style.removeProperty('background');
          b.style.removeProperty('background-image');
          b.style.removeProperty('box-shadow');
          b.style.removeProperty('border-color');
          b.style.removeProperty('transform');
        });
      }
      const secParts = document.getElementById('section-participants');
      if (secParts) secParts.removeAttribute('data-ph-hidden-section');
      document.querySelectorAll('[data-ph-hidden-section="1"]').forEach(el => {
        if (el.id === 'section-participants') el.removeAttribute('data-ph-hidden-section');
      });
      statusSec.classList.remove('hidden');
      statusSec.style.setProperty('display', 'block', 'important');
    };

    cleanSidebarAfterHydrate();
    setTimeout(cleanSidebarAfterHydrate, 90);
    setTimeout(cleanSidebarAfterHydrate, 260);
  }

  function autoSyncComplianceOnce() {
    if (state.complianceAutoSynced) return;
    const compHost = document.getElementById('amComplianceHost');
    if (!compHost) return;
    const syncBtn = Array.from(compHost.querySelectorAll('button')).find(b =>
      /Sync\s+Counts/i.test((b.textContent || '').trim())
    );
    if (syncBtn) {
      state.complianceAutoSynced = true;
      setTimeout(() => { try { syncBtn.click(); } catch (_) {} }, 150);
    }
  }

  function autoSyncAllTeamsOnce() {
    if (state.allTeamsAutoSynced) return;
    const sec = document.getElementById('section-all-teams-programs');
    if (!sec) return;
    if (/\(0\s*Programs\s*[•·]\s*0\s*Entries\)/i.test(sec.textContent || '')) {
      const syncBtn = Array.from(sec.querySelectorAll('button')).find(b =>
        /Sync/i.test((b.textContent || '').trim())
      );
      if (syncBtn) {
        state.allTeamsAutoSynced = true;
        setTimeout(() => { try { syncBtn.click(); } catch (_) {} }, 160);
      }
    }
  }

  function autoSyncJudgingOnce() {
    if (state.judgingAutoSynced) return;
    const sec = document.getElementById('section-judging-list');
    if (!sec) return;
    const syncBtn = Array.from(sec.querySelectorAll('button')).find(b =>
      /Sync\s+Live/i.test((b.textContent || '').trim())
    );
    if (syncBtn) {
      state.judgingAutoSynced = true;
      setTimeout(() => { try { syncBtn.click(); } catch (_) {} }, 150);
    }
  }

  // =========================================================
  // 6. SIDEBAR NAVIGATION FOR NEW MENUS
  // =========================================================
  function setSidebarHighlight(activeBtn) {
    const container = findSidebarContainer();
    if (!container) return;

    Array.from(container.querySelectorAll('button')).forEach(b => {
      if (b === activeBtn) {
        b.removeAttribute('data-am-inactive');
        b.removeAttribute('data-er-inactive');
        b.removeAttribute('data-ph-inactive');
        b.removeAttribute('data-pr-inactive');
        b.removeAttribute('data-sh-inactive');
        b.style.removeProperty('background');
        b.style.removeProperty('background-color');
        b.style.removeProperty('background-image');
        b.style.removeProperty('box-shadow');
        b.style.removeProperty('border-color');
        b.style.removeProperty('transform');
        b.classList.add('am-sb-active');
      } else {
        b.classList.remove(
          'am-sb-active', 'sh-sb-active', 'er-sb-active', 'ph-sb-active', 'pr-sb-active',
          ...SIDEBAR_ACTIVE_CLASSES
        );
        b.setAttribute('data-am-inactive', '1');
        b.style.setProperty('background', 'transparent', 'important');
        b.style.setProperty('background-image', 'none', 'important');
        b.style.setProperty('box-shadow', 'none', 'important');
        b.style.setProperty('border-color', 'transparent', 'important');
        b.style.setProperty('transform', 'none', 'important');
      }
    });
  }

  function clearSidebarHighlight() {
    const container = findSidebarContainer();
    if (!container) return;

    Array.from(container.querySelectorAll('button')).forEach(b => {
      b.classList.remove('am-sb-active');
      b.removeAttribute('data-am-inactive');
      b.style.removeProperty('background');
      b.style.removeProperty('background-color');
      b.style.removeProperty('background-image');
      b.style.removeProperty('box-shadow');
      b.style.removeProperty('border-color');
      b.style.removeProperty('transform');
    });
  }

  function openCustomTab(which) {
    adoptAllWidgets();

    const targetId = which === 'judging' ? 'section-judging-list' : 'section-all-teams-programs';
    const navId = which === 'judging' ? 'amJudgingNavBtn' : 'amAllTeamsNavBtn';
    const sec = ensureCustomSection(targetId);
    if (!sec) return;

    state.activeCustomTab = which;

    const parent = sec.parentElement;
    if (parent) {
      Array.from(parent.children).forEach(ch => {
        if (ch === sec) return;
        if (ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE' || ch.tagName === 'HEADER' || ch.tagName === 'ASIDE') return;
        if (ch.id === 'festWingSwitcherBar' || ch.id === 'msAdminPowerBar') return;
        ch.setAttribute('data-am-hidden-section', '1');
      });
    }

    const galSec = document.getElementById('section-gallery') || document.querySelector('[data-er-gal-root="1"]');
    if (galSec && galSec !== sec) galSec.setAttribute('data-am-hidden-section', '1');

    sec.removeAttribute('data-er-hidden-section');
    sec.removeAttribute('data-ph-hidden-section');
    sec.removeAttribute('data-pr-hidden-section');
    sec.removeAttribute('data-sh-hidden-section');
    sec.removeAttribute('data-am-hidden-section');
    sec.classList.remove('hidden');
    sec.style.display = 'block';

    if (!sec.children.length) {
      sec.innerHTML = `<div class="am-empty-box">⏳ Loading ${which === 'judging' ? 'Judging List & Concept Note Center' : activeWing + ' Programs & All-Teams Participants'}...</div>`;
      setTimeout(adoptAllWidgets, 350);
    }

    const navBtn = document.getElementById(navId);
    if (navBtn) {
      setSidebarHighlight(navBtn);
      setTimeout(() => { if (state.activeCustomTab === which) setSidebarHighlight(navBtn); }, 90);
    }

    if (which === 'all_teams') autoSyncAllTeamsOnce();
    if (which === 'judging') autoSyncJudgingOnce();
  }

  function closeCustomTabs() {
    if (!state.activeCustomTab) return;
    state.activeCustomTab = null;

    document.querySelectorAll('[data-am-hidden-section="1"]').forEach(el => {
      el.removeAttribute('data-am-hidden-section');
    });

    ['section-all-teams-programs', 'section-judging-list'].forEach(id => {
      const s = document.getElementById(id);
      if (s) {
        s.style.display = 'none';
        s.classList.add('hidden');
      }
    });

    clearSidebarHighlight();
  }

  // =========================================================
  // 7. BOOTSTRAP & LIVE COORDINATION (LOW-CPU, SCROLL-AWARE)
  // =========================================================
  function allWidgetsAdopted() {
    const compHost = document.getElementById('amComplianceHost');
    const judgSec = document.getElementById('section-judging-list');
    const atSec = document.getElementById('section-all-teams-programs');
    const statusHost = document.getElementById('amStatusHost');
    const statusSec = document.getElementById('section-participants-status');
    return Boolean(
      compHost && compHost.children.length > 0 &&
      judgSec && judgSec.children.length > 0 && !judgSec.querySelector('.am-empty-box') &&
      atSec && atSec.children.length > 0 && !atSec.querySelector('.am-empty-box') &&
      (!statusSec || (statusHost && statusSec.parentElement === statusHost))
    );
  }

  function runFullSync() {
    injectStyles();
    installTeamsAntiFlickerObserver();
    stabilizeTeamCardsNow();
    ensureAllNewSidebarMenus();
    adoptAllWidgets();

    const secParts = document.getElementById('section-participants');
    if (secParts && secParts.offsetParent !== null) {
      hydrateStatusPointsSection();
    }
  }

  function boot() {
    runFullSync();
    setTimeout(runFullSync, 700);
    setTimeout(() => { if (!allWidgetsAdopted()) runFullSync(); }, 1800);

    document.addEventListener('click', e => {
      if (state.isHydratingStatus) return;
      const btn = e.target && e.target.closest('button');
      if (!btn) return;
      if (btn.id === 'amAllTeamsNavBtn' || btn.id === 'amJudgingNavBtn') return;
      if (btn.closest('#section-all-teams-programs') || btn.closest('#section-judging-list')) return;

      const txt = (btn.textContent || '').trim();
      const inSidebar = Boolean(btn.closest('aside, nav, [id*="sidebar" i], [class*="sidebar" i]'));
      const isNavLike = inSidebar ||
        /^(1\.|2\.|3\.|4\.|5\.|6\.|7\.|8\.|9\.|10\.|11\.|12\.|13\.|14\.|⚖️|📊|🔍)/i.test(txt) ||
        (btn.getAttribute('onclick') || '').includes('showSection');

      if (isNavLike && state.activeCustomTab) {
        closeCustomTabs();
      }

      if (inSidebar && /\bParticipants\b/i.test(txt) && !/All-Teams/i.test(txt)) {
        setTimeout(() => {
          adoptAllWidgets();
          hydrateStatusPointsSection();
          autoSyncComplianceOnce();
        }, 120);
      }
    }, true);

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      if (state.isHydratingStatus) return;
      if (typeof window.__aspShouldYield === 'function' && window.__aspShouldYield()) return;
      installTeamsAntiFlickerObserver();

      // Skip heavy DOM scans once sidebar buttons & widgets are already in place!
      if (document.getElementById('amAllTeamsNavBtn') && document.getElementById('amJudgingNavBtn') && allWidgetsAdopted()) {
        return;
      }

      clearTimeout(obsTimer);
      obsTimer = setTimeout(() => {
        ensureAllNewSidebarMenus();
        adoptAllWidgets();
        if (state.activeCustomTab) {
          const navId = state.activeCustomTab === 'judging' ? 'amJudgingNavBtn' : 'amAllTeamsNavBtn';
          const navBtn = document.getElementById(navId);
          if (navBtn) setSidebarHighlight(navBtn);
        }
      }, 300);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) {
          setTimeout(runFullSync, 650);
          setTimeout(() => { if (!allWidgetsAdopted()) runFullSync(); }, 1800);
        }
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();