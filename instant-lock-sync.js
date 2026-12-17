// instant-lock-sync.js - Sub-Second Real-Time Lock / Unlock Synchronization (Admin <-> Team Portal)
// Features:
// 1) Admin Portal: Intercepts every Lock / Unlock / Approve Specific Item save & broadcasts instantaneously
//    via Supabase Realtime Broadcast + Same-Browser BroadcastChannel + localStorage ping.
// 2) Team Portal: 4-Layer Instant Listener (Same-Browser Channel + Supabase Broadcast + Postgres Realtime +
//    Zero-Cache 2.5s Watchdog + Tab-Focus Sync) that locks/unlocks Portal Access bar, Program Registration slots,
//    Item Registration, Change Candidate, and + Add Student form the EXACT second Admin toggles a lock!
// 3) Fully respects Admin "Approve Specific Item" (team_item_approvals) exceptions.
(function () {
  if (window.__ilsModuleLoaded) return;
  window.__ilsModuleLoaded = true;

  const path = window.location.pathname.toLowerCase();
  const isAdminPage = path.includes('admin');
  const isTeamPage = path.includes('team') && !isAdminPage;
  if (!isAdminPage && !isTeamPage) return;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';

  const CHANNEL_NAME = 'fest-instant-lock-sync-v1';
  const BC_NAME = 'fest_instant_lock_bc_v1';
  const LS_PING_KEY = 'fest_ils_last_ping';

  const prevFetch = window.fetch.bind(window);
  let bc = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') bc = new BroadcastChannel(BC_NAME);
  } catch (_) {}

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else if (isError) alert(msg);
  }

  function getSupaCreds() {
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    return { baseUrl, apiKey };
  }

  // =========================================================================
  // PART A: ADMIN PORTAL — INSTANT BROADCASTER ON EVERY LOCK / UNLOCK CHANGE
  // =========================================================================
  if (isAdminPage) {
    let adminChannel = null;
    let adminChanReady = false;

    function connectAdminBroadcastChannel() {
      if (typeof db === 'undefined' || !db || typeof db.channel !== 'function') return;
      if (adminChannel) return;
      try {
        adminChannel = db.channel(CHANNEL_NAME, { config: { broadcast: { self: false } } });
        adminChannel.subscribe(status => {
          adminChanReady = status === 'SUBSCRIBED';
          if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            adminChannel = null;
            adminChanReady = false;
            setTimeout(connectAdminBroadcastChannel, 1500);
          }
        });
      } catch (_) {}
    }

    function broadcastLockChange(reason = 'admin_update') {
      const payload = {
        ts: Date.now(),
        nonce: Math.random().toString(36).slice(2, 8),
        reason,
        wing: activeWing
      };

      // 1) Same-browser instant ping (< 10ms)
      try { if (bc) bc.postMessage(payload); } catch (_) {}
      try { localStorage.setItem(LS_PING_KEY, JSON.stringify(payload)); } catch (_) {}

      // 2) Cross-device Supabase Realtime Broadcast (< 200ms)
      connectAdminBroadcastChannel();
      const sendNow = () => {
        if (!adminChannel) return;
        try {
          adminChannel.send({ type: 'broadcast', event: 'lock_changed', payload });
        } catch (_) {}
      };
      sendNow();
      setTimeout(sendNow, 250);
      if (!adminChanReady) setTimeout(sendNow, 800);
    }

    // Intercept ALL Admin DB writes to teams / team_item_approvals / fest_settings
    async function adminWatchedFetch(input, init) {
      const rawUrl = typeof input === 'string'
        ? input
        : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
      const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

      const res = await prevFetch(input, init);

      if (res && res.ok && method !== 'GET' && method !== 'HEAD') {
        if (/\/rest\/v1\/(teams|team_item_approvals|fest_settings)(\?|$)/i.test(rawUrl) ||
            /\/rest\/v1\/rpc\/.*(lock|unlock|approve|access|team)/i.test(rawUrl)) {
          broadcastLockChange('db_mutation');
        }
      }
      return res;
    }
    adminWatchedFetch.__ilsWrapped = true;

    window.fetch = adminWatchedFetch;
    function patchAdminDbFetch() {
      if (typeof window.db !== 'undefined' && window.db) {
        if (window.db.rest && window.db.rest.fetch && !window.db.rest.fetch.__ilsWrapped) {
          window.db.rest.fetch = adminWatchedFetch;
        }
        if (window.db.fetch && !window.db.fetch.__ilsWrapped) {
          window.db.fetch = adminWatchedFetch;
        }
      }
    }

    // Extra safety: also ping shortly after clicking any Lock / Unlock / Approve button in Admin Panel
    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (!btn) return;
      const txt = (btn.textContent || '').trim();
      if (/(Stage:|Non-Stage:|Sports:|Students:|Lock\s+All|Unlock\s+All|Approve|Revoke|Locked|Open)/i.test(txt)) {
        setTimeout(() => broadcastLockChange('btn_click'), 350);
        setTimeout(() => broadcastLockChange('btn_click_2'), 1000);
      }
    }, true);

    function bootAdmin() {
      patchAdminDbFetch();
      connectAdminBroadcastChannel();
      setTimeout(() => { patchAdminDbFetch(); connectAdminBroadcastChannel(); }, 900);
      setTimeout(() => { patchAdminDbFetch(); connectAdminBroadcastChannel(); }, 2500);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootAdmin);
    else bootAdmin();
    return;
  }

  // =========================================================================
  // PART B: TEAM PORTAL — 4-LAYER INSTANT LOCK / UNLOCK RECEIVER & ENFORCER
  // =========================================================================
  const tst = {
    teamId: '',
    teamRow: null,
    festRow: null,
    approvedItemIds: new Set(),
    itemsById: {},
    itemsByCode: {},
    itemsByName: {},
    approvalsTableAvailable: true,
    locks: {
      masterLocked: false,
      stageLocked: false,
      nonStageLocked: false,
      sportsLocked: false,
      studentsLocked: false
    },
    lastSig: null,
    checking: false,
    realtimeChannel: null,
    dbChannel: null,
    isApplyingDom: false
  };

  function isLoginVisible() {
    const pwd = document.querySelector('input[type="password"]');
    return Boolean(pwd && pwd.offsetParent !== null);
  }

  function isExplicitFalse(v) {
    return v === false || String(v).trim().toLowerCase() === 'false';
  }

  function isExplicitTrue(v) {
    return v === true || String(v).trim().toLowerCase() === 'true';
  }

  function computeLocks(team, fest) {
    const t = team || {};
    const f = fest || {};

    const masterLocked =
      isExplicitTrue(t.is_locked) ||
      isExplicitTrue(t.reg_locked) ||
      isExplicitTrue(t.locked) ||
      isExplicitTrue(f.reg_locked) ||
      isExplicitTrue(f.is_reg_locked) ||
      isExplicitFalse(f.registration_open);

    const stageLocked =
      masterLocked ||
      isExplicitFalse(t.stage_reg_open) ||
      isExplicitFalse(t.stage_open) ||
      isExplicitFalse(t.allow_stage) ||
      isExplicitFalse(t.arts_stage_open) ||
      isExplicitFalse(t.stage_enabled) ||
      isExplicitTrue(t.stage_locked) ||
      isExplicitTrue(t.is_stage_locked) ||
      isExplicitTrue(t.lock_stage) ||
      isExplicitFalse(f.stage_reg_open);

    const nonStageLocked =
      masterLocked ||
      isExplicitFalse(t.non_stage_reg_open) ||
      isExplicitFalse(t.non_stage_open) ||
      isExplicitFalse(t.allow_non_stage) ||
      isExplicitFalse(t.nonstage_open) ||
      isExplicitFalse(t.arts_non_stage_open) ||
      isExplicitFalse(t.non_stage_enabled) ||
      isExplicitTrue(t.non_stage_locked) ||
      isExplicitTrue(t.is_non_stage_locked) ||
      isExplicitTrue(t.lock_non_stage) ||
      isExplicitTrue(t.nonstage_locked) ||
      isExplicitFalse(f.non_stage_reg_open);

    const sportsLocked =
      masterLocked ||
      isExplicitFalse(t.sports_reg_open) ||
      isExplicitFalse(t.sports_open) ||
      isExplicitFalse(t.allow_sports) ||
      isExplicitFalse(t.sports_enabled) ||
      isExplicitTrue(t.sports_locked) ||
      isExplicitTrue(t.is_sports_locked) ||
      isExplicitTrue(t.lock_sports) ||
      isExplicitFalse(f.sports_reg_open);

    const studentsLocked =
      masterLocked ||
      isExplicitFalse(t.students_reg_open) ||
      isExplicitFalse(t.students_open) ||
      isExplicitFalse(t.allow_students) ||
      isExplicitFalse(t.student_reg_open) ||
      isExplicitFalse(t.allow_add_student) ||
      isExplicitFalse(t.students_enabled) ||
      isExplicitFalse(t.participants_open) ||
      isExplicitFalse(t.allow_participants) ||
      isExplicitTrue(t.students_locked) ||
      isExplicitTrue(t.is_students_locked) ||
      isExplicitTrue(t.lock_students) ||
      isExplicitTrue(t.student_locked) ||
      isExplicitFalse(f.students_reg_open);

    return { masterLocked, stageLocked, nonStageLocked, sportsLocked, studentsLocked };
  }

  function makeLockSignature(locks, approvedSet) {
    const app = Array.from(approvedSet || []).sort().join(',');
    return `m:${locks.masterLocked ? 1 : 0}|st:${locks.stageLocked ? 1 : 0}|ns:${locks.nonStageLocked ? 1 : 0}|sp:${locks.sportsLocked ? 1 : 0}|su:${locks.studentsLocked ? 1 : 0}|ap:${app}`;
  }

  // Bypass browser HTTP cache for all Team Portal reads of teams & team_item_approvals
  async function teamNoCacheFetch(input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    if (method === 'GET' && /\/rest\/v1\/(teams|team_item_approvals|fest_settings)(\?|$)/i.test(rawUrl)) {
      const nextInit = Object.assign({}, init || {}, { cache: 'no-store' });
      return prevFetch(input, nextInit);
    }
    return prevFetch(input, init);
  }
  teamNoCacheFetch.__ilsTeamWrapped = true;
  window.fetch = teamNoCacheFetch;

  function patchTeamDbFetch() {
    if (typeof window.db !== 'undefined' && window.db) {
      if (window.db.rest && window.db.rest.fetch && !window.db.rest.fetch.__ilsTeamWrapped) {
        window.db.rest.fetch = teamNoCacheFetch;
      }
      if (window.db.fetch && !window.db.fetch.__ilsTeamWrapped) {
        window.db.fetch = teamNoCacheFetch;
      }
    }
  }

  async function restGetFresh(endpoint) {
    const { baseUrl, apiKey } = getSupaCreds();
    if (!baseUrl || !apiKey) return { ok: false, status: 0, data: [] };
    try {
      const res = await prevFetch(`${baseUrl}/rest/v1/${endpoint}`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          apikey: apiKey,
          Authorization: 'Bearer ' + apiKey,
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache'
        }
      });
      if (!res.ok) return { ok: false, status: res.status, data: [] };
      const data = await res.json();
      return { ok: true, status: res.status, data: Array.isArray(data) ? data : [] };
    } catch (_) {
      return { ok: false, status: 0, data: [] };
    }
  }

  async function ensureItemsLookup() {
    if (Object.keys(tst.itemsById).length > 0) return;
    const res = await restGetFresh('items?select=id,name,item_code,stage_type,wing');
    if (res.ok && res.data.length) {
      res.data.forEach(it => {
        const w = String(it.wing || 'Arts').trim().toLowerCase();
        const wingMatch = isSports ? w === 'sports' : (w === '' || w === 'arts');
        if (!wingMatch) return;
        tst.itemsById[String(it.id)] = it;
        if (it.item_code) tst.itemsByCode[String(it.item_code).trim().toUpperCase()] = it;
        if (it.name) tst.itemsByName[String(it.name).trim().toUpperCase()] = it;
      });
    }
  }

  function detectTeamFromList(teams) {
    if (!Array.isArray(teams) || !teams.length || isLoginVisible()) return null;

    if (typeof window.fpDetectActiveTeam === 'function') {
      try {
        const hit = window.fpDetectActiveTeam(teams);
        if (hit) return hit;
      } catch (_) {}
    }

    const directId =
      window.__FP_ACTIVE_TEAM_ID ||
      sessionStorage.getItem('rac_active_team_id') ||
      sessionStorage.getItem('team_id') ||
      sessionStorage.getItem('active_team_id') ||
      localStorage.getItem('rac_active_team_id');
    if (directId) {
      const found = teams.find(t => String(t.id) === String(directId));
      if (found) return found;
    }

    const bodyText = String((document.body && document.body.innerText) || '');
    const codeMatch = bodyText.match(/Code:\s*([A-Za-z0-9_-]{2,20})/i);
    if (codeMatch && codeMatch[1]) {
      const c = codeMatch[1].trim().toLowerCase();
      const found = teams.find(t => String(t.code || '').trim().toLowerCase() === c);
      if (found) return found;
    }

    const paMatch = bodyText.match(/([^\n]{2,40})\s+Portal\s+Access:/i);
    if (paMatch && paMatch[1]) {
      const nm = paMatch[1].trim().toLowerCase();
      const found = teams.find(t => String(t.name || '').trim().toLowerCase() === nm);
      if (found) return found;
    }
    return null;
  }

  // =========================================================
  // STYLES FOR LIVE LOCK BANNERS & DISABLED CONTROLS
  // =========================================================
  function injectTeamLockStyles() {
    let style = document.getElementById('ilsLockStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'ilsLockStyles';
      style.textContent = `
        .ils-card-locked {
          border-color: #fca5a5 !important;
          opacity: 0.92;
        }
        .ils-lock-strip {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 7px 10px;
          border-radius: 10px;
          background: #fee2e2;
          color: #b91c1c;
          border: 1px solid #fca5a5;
          font-size: 11.5px;
          font-weight: 900;
          margin-bottom: 4px;
        }
        body.fest-dark .ils-lock-strip {
          background: rgba(220, 38, 38, 0.25);
          color: #fecaca;
          border-color: #ef4444;
        }
        .ils-approved-strip {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 3px 9px;
          border-radius: 999px;
          background: #dcfce7;
          color: #166534;
          border: 1px solid #86efac;
          font-size: 10.5px;
          font-weight: 900;
          margin-bottom: 4px;
        }
        .ils-stu-lock-bar {
          margin: 8px 0 10px;
          padding: 9px 13px;
          border-radius: 12px;
          background: #fee2e2;
          color: #b91c1c;
          border: 1.5px solid #fca5a5;
          font-size: 12.5px;
          font-weight: 900;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        body.fest-dark .ils-stu-lock-bar {
          background: rgba(220, 38, 38, 0.25);
          color: #fecaca;
          border-color: #ef4444;
        }
        [data-ils-disabled="1"] {
          opacity: 0.48 !important;
          cursor: not-allowed !important;
        }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // INSTANT UI ENFORCEMENT (PORTAL ACCESS + SLOTS + STUDENTS)
  // =========================================================
  function styleAccessPill(el, locked, labelBase, icon) {
    if (!el) return;
    const text = `${icon} ${labelBase}: ${locked ? 'LOCKED' : 'OPEN'}`;
    if (el.textContent.trim() !== text) el.textContent = text;
    if (locked) {
      el.style.setProperty('background-color', '#fee2e2', 'important');
      el.style.setProperty('color', '#b91c1c', 'important');
      el.style.setProperty('-webkit-text-fill-color', '#b91c1c', 'important');
      el.style.setProperty('border', '1px solid #fca5a5', 'important');
    } else {
      el.style.setProperty('background-color', '#dcfce7', 'important');
      el.style.setProperty('color', '#166534', 'important');
      el.style.setProperty('-webkit-text-fill-color', '#166534', 'important');
      el.style.setProperty('border', '1px solid #86efac', 'important');
    }
  }

  function updatePortalAccessBanner() {
    const bar = Array.from(document.querySelectorAll('div, section')).find(el =>
      el.offsetParent !== null &&
      !el.closest('#tprStudioRoot') &&
      !el.closest('#rvhOtherTeamsRoot') &&
      /Portal\s+Access:/i.test(el.textContent || '') &&
      (el.textContent || '').length < 280
    );
    if (!bar) return;

    const leaves = Array.from(bar.querySelectorAll('span, div, button')).filter(el => el.children.length === 0);
    leaves.forEach(el => {
      const txt = (el.textContent || '').trim();
      if (/Non-Stage:\s*(OPEN|LOCKED)/i.test(txt)) {
        styleAccessPill(el, tst.locks.nonStageLocked, 'Non-Stage', '✍️');
      } else if (/Stage:\s*(OPEN|LOCKED)/i.test(txt)) {
        styleAccessPill(el, tst.locks.stageLocked, 'Stage', '🎭');
      } else if (/Sports:\s*(OPEN|LOCKED)/i.test(txt)) {
        styleAccessPill(el, tst.locks.sportsLocked, 'Sports', '⚽');
      } else if (/Students:\s*(OPEN|LOCKED)/i.test(txt)) {
        styleAccessPill(el, tst.locks.studentsLocked, 'Students', '👤');
      }
    });
  }

  function setControlsDisabled(container, disabled) {
    if (!container) return;
    container.querySelectorAll('input, select, textarea, button').forEach(el => {
      if (disabled) {
        if (!el.disabled) {
          el.disabled = true;
          el.setAttribute('data-ils-disabled', '1');
        }
      } else if (el.getAttribute('data-ils-disabled') === '1') {
        el.disabled = false;
        el.removeAttribute('data-ils-disabled');
      }
    });
  }

  function resolveCardItem(card) {
    // 1) Try direct data attribute on inputs/buttons inside card
    const attrEl = card.querySelector('[data-tpr-item], [data-item-id], [data-tpr-add], [data-tpr-adm]');
    if (attrEl) {
      const rawId = attrEl.dataset.tprItem || attrEl.dataset.itemId || attrEl.dataset.tprAdd || attrEl.dataset.tprAdm || '';
      if (rawId && tst.itemsById[String(rawId)]) return tst.itemsById[String(rawId)];
    }
    // 2) Match by program code badge or name
    const head = card.querySelector('.tpr-prog-head');
    if (head) {
      const badges = Array.from(head.querySelectorAll('.tpr-badge')).map(b => (b.textContent || '').trim().toUpperCase());
      for (const b of badges) {
        if (tst.itemsByCode[b]) return tst.itemsByCode[b];
      }
      const nm = (card.querySelector('.tpr-prog-name')?.textContent || '').trim().toUpperCase();
      if (nm && tst.itemsByName[nm]) return tst.itemsByName[nm];
    }
    return null;
  }

  function isProgramCardLocked(card) {
    const item = resolveCardItem(card);
    if (item && tst.approvedItemIds.has(String(item.id))) {
      return { locked: false, approved: true, reason: '' };
    }
    if (isSports) {
      return { locked: tst.locks.sportsLocked, approved: false, reason: 'Sports Registration is Locked by Admin' };
    }
    let isNonStage = false;
    if (item) {
      isNonStage = /non[\s_-]*stage/i.test(String(item.stage_type || ''));
    } else {
      const headTxt = (card.querySelector('.tpr-prog-head')?.textContent || '');
      isNonStage = /\bNS\b|Non-Stage/i.test(headTxt);
    }
    if (isNonStage) {
      return { locked: tst.locks.nonStageLocked, approved: false, reason: 'Non-Stage Registration is Locked by Admin' };
    }
    return { locked: tst.locks.stageLocked, approved: false, reason: 'Stage Registration is Locked by Admin' };
  }

  function enforceProgramRegistrationLocks() {
    const tprRoot = document.getElementById('tprStudioRoot');
    if (!tprRoot || tprRoot.offsetParent === null) return;

    tprRoot.querySelectorAll('.tpr-prog-card').forEach(card => {
      const slotsBox = card.querySelector('.tpr-slots');
      if (!slotsBox) return;

      const info = isProgramCardLocked(card);
      card.dataset.ilsLocked = info.locked ? '1' : '0';

      if (info.locked) {
        card.classList.add('ils-card-locked');
        slotsBox.querySelector('.ils-approved-strip')?.remove();
        let strip = slotsBox.querySelector('.ils-lock-strip');
        if (!strip) {
          strip = document.createElement('div');
          strip.className = 'ils-lock-strip';
          slotsBox.insertBefore(strip, slotsBox.firstChild);
        }
        const desired = `🔒 ${info.reason}`;
        if (strip.textContent !== desired) strip.textContent = desired;
        setControlsDisabled(slotsBox, true);
      } else {
        card.classList.remove('ils-card-locked');
        slotsBox.querySelector('.ils-lock-strip')?.remove();
        setControlsDisabled(slotsBox, false);

        // If approved specifically while wing/stage is otherwise locked, show green badge
        const wingNormallyLocked = isSports
          ? tst.locks.sportsLocked
          : (tst.locks.stageLocked || tst.locks.nonStageLocked);
        if (info.approved && wingNormallyLocked) {
          if (!slotsBox.querySelector('.ils-approved-strip')) {
            const ap = document.createElement('div');
            ap.className = 'ils-approved-strip';
            ap.textContent = '🔓 Specifically Approved by Admin';
            slotsBox.insertBefore(ap, slotsBox.firstChild);
          }
        } else {
          slotsBox.querySelector('.ils-approved-strip')?.remove();
        }
      }
    });
  }

  function enforceAddStudentLock() {
    const addBtn = Array.from(document.querySelectorAll('button')).find(b =>
      b.offsetParent !== null &&
      !b.closest('#tprStudioRoot') &&
      /^\+?\s*Add\s+Student$/i.test((b.textContent || '').trim())
    );
    if (!addBtn) return;

    const formRow = addBtn.closest('form, div');
    if (!formRow) return;

    if (tst.locks.studentsLocked) {
      setControlsDisabled(formRow, true);
      let bar = formRow.parentElement && formRow.parentElement.querySelector('.ils-stu-lock-bar');
      if (!bar && formRow.parentElement) {
        bar = document.createElement('div');
        bar.className = 'ils-stu-lock-bar';
        bar.textContent = '🔒 Adding / Editing Students is Locked by Admin.';
        formRow.insertAdjacentElement('beforebegin', bar);
      }
    } else {
      setControlsDisabled(formRow, false);
      formRow.parentElement?.querySelector('.ils-stu-lock-bar')?.remove();
    }
  }

  function applyAllTeamLockUI() {
    if (tst.isApplyingDom || isLoginVisible() || !tst.teamRow) return;
    tst.isApplyingDom = true;
    try {
      injectTeamLockStyles();
      updatePortalAccessBanner();
      enforceProgramRegistrationLocks();
      enforceAddStudentLock();
    } finally {
      tst.isApplyingDom = false;
    }
  }

  function announceLockChanges(prevLocks, nextLocks, prevApproved, nextApproved) {
    const msgs = [];
    if (!isSports) {
      if (prevLocks.stageLocked !== nextLocks.stageLocked) {
        msgs.push(nextLocks.stageLocked ? '🔒 Admin LOCKED Stage Registration!' : '🔓 Admin UNLOCKED Stage Registration!');
      }
      if (prevLocks.nonStageLocked !== nextLocks.nonStageLocked) {
        msgs.push(nextLocks.nonStageLocked ? '🔒 Admin LOCKED Non-Stage Registration!' : '🔓 Admin UNLOCKED Non-Stage Registration!');
      }
    } else if (prevLocks.sportsLocked !== nextLocks.sportsLocked) {
      msgs.push(nextLocks.sportsLocked ? '🔒 Admin LOCKED Sports Registration!' : '🔓 Admin UNLOCKED Sports Registration!');
    }
    if (prevLocks.studentsLocked !== nextLocks.studentsLocked) {
      msgs.push(nextLocks.studentsLocked ? '🔒 Admin LOCKED Adding Students!' : '🔓 Admin UNLOCKED Adding Students!');
    }
    if (msgs.length === 0 && prevApproved.size !== nextApproved.size) {
      msgs.push(nextApproved.size > prevApproved.size
        ? '🔓 Admin approved a specific program for your team!'
        : '🔒 Admin updated specific program approvals.');
    }
    if (msgs.length > 0) {
      const anyLocked = msgs.some(m => m.startsWith('🔒'));
      notify(msgs.join(' • '), anyLocked);
    }
  }

  function triggerNativeTeamRefreshQuietly() {
    // Sync team-program-reg.js internal st.activeTeam & re-render slots cleanly (e.g. when unlocked!)
    const tprSyncBtn = document.getElementById('tprSyncBtn');
    if (tprSyncBtn && tprSyncBtn.offsetParent !== null) {
      try { tprSyncBtn.click(); } catch (_) {}
    } else {
      window.dispatchEvent(new CustomEvent('fp:team-detected'));
    }
  }

  // =========================================================
  // CORE ZERO-CACHE LOCK CHECKER (FAST < 1KB QUERY)
  // =========================================================
  async function checkLocksNow(forceSilent = false) {
    if (tst.checking || isLoginVisible()) return;
    tst.checking = true;
    try {
      patchTeamDbFetch();

      // 1) Resolve active team ID if not known yet
      let teamRow = null;
      if (tst.teamId) {
        const res = await restGetFresh(`teams?id=eq.${encodeURIComponent(tst.teamId)}&select=*&limit=1`);
        if (res.ok && res.data[0]) teamRow = res.data[0];
      }
      if (!teamRow) {
        const allRes = await restGetFresh('teams?select=*&order=name.asc');
        if (allRes.ok && allRes.data.length) {
          teamRow = detectTeamFromList(allRes.data);
          if (teamRow) tst.teamId = String(teamRow.id);
        }
      }
      if (!teamRow) return;

      await ensureItemsLookup();

      // 2) Fetch per-item approvals & fest_settings in parallel (no-cache!)
      const [appRes, festRes] = await Promise.all([
        tst.approvalsTableAvailable
          ? restGetFresh(`team_item_approvals?team_id=eq.${encodeURIComponent(tst.teamId)}&select=item_id`)
          : Promise.resolve({ ok: true, status: 200, data: [] }),
        restGetFresh('fest_settings?select=*&limit=1')
      ]);

      if (!appRes.ok && appRes.status === 404) {
        tst.approvalsTableAvailable = false;
      }

      const nextApproved = new Set(
        (appRes.ok ? appRes.data : []).map(r => String(r.item_id ?? r.program_id ?? '')).filter(Boolean)
      );
      const festRow = (festRes.ok && festRes.data[0]) || tst.festRow || null;

      const prevLocks = Object.assign({}, tst.locks);
      const prevApproved = new Set(tst.approvedItemIds);

      const nextLocks = computeLocks(teamRow, festRow);
      const nextSig = makeLockSignature(nextLocks, nextApproved);

      tst.teamRow = teamRow;
      tst.festRow = festRow;
      tst.approvedItemIds = nextApproved;
      tst.locks = nextLocks;

      const changed = tst.lastSig !== null && tst.lastSig !== nextSig;
      tst.lastSig = nextSig;

      applyAllTeamLockUI();
      connectTeamRealtimeChannels();

      if (changed) {
        if (!forceSilent) announceLockChanges(prevLocks, nextLocks, prevApproved, nextApproved);
        triggerNativeTeamRefreshQuietly();
        setTimeout(applyAllTeamLockUI, 350);
        setTimeout(applyAllTeamLockUI, 1000);
      }
    } finally {
      tst.checking = false;
    }
  }

  // =========================================================
  // 4-LAYER REALTIME RECEIVERS ON TEAM PORTAL
  // =========================================================
  function connectTeamRealtimeChannels() {
    if (typeof db === 'undefined' || !db || typeof db.channel !== 'function') return;

    // Layer 2: Instant Broadcast Channel from Admin Portal (< 200ms worldwide!)
    if (!tst.realtimeChannel) {
      try {
        tst.realtimeChannel = db
          .channel(CHANNEL_NAME)
          .on('broadcast', { event: 'lock_changed' }, () => {
            checkLocksNow(false);
          })
          .subscribe(status => {
            if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              tst.realtimeChannel = null;
              setTimeout(connectTeamRealtimeChannels, 2000);
            }
          });
      } catch (_) {}
    }

    // Layer 3: Direct Postgres Changes on public.teams & public.team_item_approvals
    if (!tst.dbChannel && tst.teamId) {
      try {
        tst.dbChannel = db
          .channel(`ils-team-db-${tst.teamId}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'teams' }, payload => {
            const changedId = String(payload?.new?.id ?? payload?.old?.id ?? '');
            if (!changedId || changedId === tst.teamId) {
              checkLocksNow(false);
            }
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'team_item_approvals' }, () => {
            checkLocksNow(false);
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'fest_settings' }, () => {
            checkLocksNow(false);
          })
          .subscribe(status => {
            if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              tst.dbChannel = null;
              setTimeout(connectTeamRealtimeChannels, 2500);
            }
          });
      } catch (_) {}
    }
  }

  // Layer 1: Same-Browser Instant Ping (< 10ms across Admin & Team tabs)
  if (bc) {
    bc.onmessage = () => checkLocksNow(false);
  }
  window.addEventListener('storage', e => {
    if (e.key === LS_PING_KEY) checkLocksNow(false);
  });

  // Hard Click Guard: blocks any click on locked cards / locked +Add Student immediately
  document.addEventListener('click', e => {
    if (isLoginVisible() || !tst.teamRow) return;

    const lockedCard = e.target && e.target.closest('.tpr-prog-card[data-ils-locked="1"]');
    if (lockedCard && e.target.closest('.tpr-slots')) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      notify('🔒 Registration for this program is locked by Admin.', true);
      return;
    }

    const addStuBtn = e.target && e.target.closest('button');
    if (addStuBtn && /^\+?\s*Add\s+Student$/i.test((addStuBtn.textContent || '').trim()) && tst.locks.studentsLocked) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      notify('🔒 Adding Students is currently locked by Admin.', true);
    }
  }, true);

  // Instant re-check when returning to tab or network reconnects
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkLocksNow(false);
  });
  window.addEventListener('focus', () => checkLocksNow(false));
  window.addEventListener('online', () => checkLocksNow(false));
  window.addEventListener('fp:team-detected', () => {
    tst.teamId = '';
    setTimeout(() => checkLocksNow(true), 250);
  });

  function bootTeam() {
    patchTeamDbFetch();
    injectTeamLockStyles();
    checkLocksNow(true);
    setTimeout(() => checkLocksNow(true), 900);

    // Layer 4: Fast 2.5s Zero-Cache Watchdog while tab is visible (guarantees lock even if WebSocket sleeps)
    setInterval(() => {
      if (!document.hidden && !isLoginVisible()) {
        checkLocksNow(false);
      }
    }, 2500);

    // Re-apply lock UI whenever Team Portal switches tabs or re-renders cards
    let obsTimer = null;
    const obs = new MutationObserver(() => {
      if (tst.isApplyingDom || isLoginVisible() || !tst.teamRow) return;
      clearTimeout(obsTimer);
      obsTimer = setTimeout(applyAllTeamLockUI, 120);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootTeam);
  else bootTeam();
})();