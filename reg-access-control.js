// reg-access-control.js - Instant Stage/Non-Stage/Students Toggle + Specific Item Approval (Fixed Card Layout)
(function () {
  const path = window.location.pathname.toLowerCase();
  const isAdmin = path.includes('admin');
  const isTeamPortal = path.includes('team-portal');
  if (!isAdmin && !isTeamPortal) return;

  const LOCK_BOOL_KEYS = ['is_locked', 'reg_locked', 'registration_locked', 'locked'];
  const OPEN_BOOL_KEYS = ['reg_open', 'registration_open', 'is_reg_open', 'allow_registration', 'can_register'];

  let teamsCache = [];
  let teamsById = {};
  let itemsList = [];
  let itemsById = {};
  let catsById = {};
  let regsById = {};
  let activeTeam = null;

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else alert(msg);
  }

  function getTeamPerms(team) {
    const rawAllowed = team && team.allowed_item_ids;
    const allowedItems = Array.isArray(rawAllowed) ? rawAllowed.map(String) : [];
    return {
      stage: team && team.stage_reg_open !== undefined ? Boolean(team.stage_reg_open) : true,
      nonStage: team && team.non_stage_reg_open !== undefined ? Boolean(team.non_stage_reg_open) : true,
      students: team && team.participants_edit_open !== undefined ? Boolean(team.participants_edit_open) : true,
      allowedItems,
      note: (team && team.access_note) ? String(team.access_note) : ''
    };
  }

  function isItemAllowedForTeam(item, perms) {
    if (!item) return Boolean(perms.stage || perms.nonStage);
    if (perms.allowedItems.includes(String(item.id))) return true;
    const st = item.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage';
    return st === 'Non-Stage' ? perms.nonStage : perms.stage;
  }

  function buildSyncPayload(teamSample, perms) {
    const allowedItems = Array.isArray(perms.allowedItems)
      ? Array.from(new Set(perms.allowedItems.map(String)))
      : [];
    const anyOpen = Boolean(perms.stage || perms.nonStage || perms.students || allowedItems.length > 0);
    const payload = {
      stage_reg_open: Boolean(perms.stage),
      non_stage_reg_open: Boolean(perms.nonStage),
      participants_edit_open: Boolean(perms.students),
      allowed_item_ids: allowedItems
    };
    if (typeof perms.note === 'string') {
      payload.access_note = perms.note.trim();
    }
    if (teamSample && typeof teamSample === 'object') {
      LOCK_BOOL_KEYS.forEach(k => { if (k in teamSample) payload[k] = !anyOpen; });
      OPEN_BOOL_KEYS.forEach(k => { if (k in teamSample) payload[k] = anyOpen; });
    }
    return payload;
  }

  // =========================================================
  // STYLES
  // =========================================================
  function injectStyles() {
    if (document.getElementById('racStyles')) return;
    const style = document.createElement('style');
    style.id = 'racStyles';
    style.textContent = `
      /* Prevent distracting bounce/flicker on page load & tab switches */
      #asContent > div:not(.hidden),
      main section:not(.hidden) {
        animation: none !important;
      }

      /* Admin Global Quick Control Bar (Always full-width above team cards) */
      #racGlobalBar {
        width: 100%;
        box-sizing: border-box;
        margin: 14px 0 16px;
        padding: 12px 16px;
        border-radius: 16px;
        border: 1px solid #e2e8f0;
        background: rgba(248, 250, 252, 0.96);
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      body.fest-dark #racGlobalBar {
        background: rgba(15, 23, 42, 0.88);
        border-color: #334155;
      }
      .rac-global-title {
        font-size: 12.5px;
        font-weight: 800;
        color: #334155;
      }
      body.fest-dark .rac-global-title { color: #f8fafc; }
      .rac-global-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .rac-gbtn {
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #1e293b;
        font-size: 11.5px;
        font-weight: 700;
        padding: 6px 10px;
        border-radius: 9px;
        cursor: pointer;
        transition: all 0.15s ease;
      }
      .rac-gbtn:hover { transform: translateY(-1px); border-color: #4f46e5; color: #4f46e5; }
      .rac-gbtn.open { background: #ecfdf5; border-color: #a7f3d0; color: #047857; }
      .rac-gbtn.lock { background: #fff1f2; border-color: #fecdd3; color: #be123c; }
      body.fest-dark .rac-gbtn { background: #1e293b; border-color: #334155; color: #e2e8f0; }

      /* Per-Team Card Status Chips */
      .rac-card-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 10px;
        padding-top: 10px;
        border-top: 1px dashed #e2e8f0;
      }
      body.fest-dark .rac-card-chips { border-color: #334155; }
      .rac-chip {
        border: 1px solid transparent;
        border-radius: 999px;
        padding: 4px 10px;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
      }
      .rac-chip.on {
        background: #ecfdf5;
        color: #047857;
        border-color: #a7f3d0;
      }
      .rac-chip.off {
        background: #fef2f2;
        color: #b91c1c;
        border-color: #fecaca;
      }
      .rac-chip.special {
        background: #eef2ff;
        color: #3730a3;
        border-color: #c7d2fe;
      }
      .rac-chip.special.has-items {
        background: #fef3c7;
        color: #92400e;
        border-color: #fcd34d;
      }
      body.fest-dark .rac-chip.on { background: rgba(6, 95, 70, 0.35); color: #6ee7b7; border-color: rgba(16, 185, 129, 0.4); }
      body.fest-dark .rac-chip.off { background: rgba(153, 27, 27, 0.35); color: #fca5a5; border-color: rgba(239, 68, 68, 0.4); }
      body.fest-dark .rac-chip.special { background: rgba(67, 56, 202, 0.3); color: #c7d2fe; border-color: rgba(129, 140, 248, 0.4); }
      .rac-chip:hover { filter: brightness(0.95); }

      .rac-approved-strip {
        width: 100%;
        margin-top: 4px;
        font-size: 11px;
        font-weight: 700;
        color: #3730a3;
        background: #eef2ff;
        border: 1px solid #c7d2fe;
        border-radius: 9px;
        padding: 5px 9px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      body.fest-dark .rac-approved-strip {
        background: rgba(49, 46, 129, 0.35);
        color: #c7d2fe;
        border-color: rgba(99, 102, 241, 0.4);
      }
      .rac-note-pill {
        width: 100%;
        margin-top: 4px;
        font-size: 11px;
        font-weight: 600;
        color: #b45309;
        background: #fffbeb;
        border: 1px solid #fde68a;
        border-radius: 8px;
        padding: 4px 9px;
      }

      /* Dynamic Main Reg Button States */
      .rac-reg-all-open {
        background: #dcfce7 !important;
        color: #166534 !important;
        border: 1px solid #86efac !important;
        white-space: nowrap !important;
      }
      .rac-reg-partial {
        background: #fef3c7 !important;
        color: #92400e !important;
        border: 1px solid #fcd34d !important;
        white-space: nowrap !important;
      }
      .rac-reg-locked {
        background: #fee2e2 !important;
        color: #991b1b !important;
        border: 1px solid #fca5a5 !important;
        white-space: nowrap !important;
      }

      /* Stage / Non-Stage Item Toggle Badge in 4. Items */
      .rac-stage-pill {
        border: 1px solid transparent;
        border-radius: 999px;
        padding: 3px 9px;
        font-size: 11px;
        font-weight: 800;
        cursor: pointer;
        margin-right: 6px;
        white-space: nowrap;
      }
      .rac-stage-pill.stage { background: #eef2ff; color: #3730a3; border-color: #c7d2fe; }
      .rac-stage-pill.nonstage { background: #fef3c7; color: #92400e; border-color: #fde68a; }

      /* Access Control Modal */
      .rac-backdrop {
        position: fixed;
        inset: 0;
        z-index: 10070;
        background: rgba(2, 6, 23, 0.72);
        backdrop-filter: blur(6px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      .rac-modal {
        background: #ffffff;
        color: #0f172a;
        width: 100%;
        max-width: 560px;
        max-height: 92vh;
        overflow-y: auto;
        border-radius: 20px;
        box-shadow: 0 25px 60px rgba(0, 0, 0, 0.42);
        padding: 22px;
      }
      body.fest-dark .rac-modal {
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
      }
      .rac-toggle-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 11px 14px;
        border: 1.5px solid #e2e8f0;
        border-radius: 14px;
        margin-bottom: 9px;
      }
      body.fest-dark .rac-toggle-row {
        border-color: #334155;
        background: rgba(30, 41, 59, 0.45);
      }
      .rac-switch {
        position: relative;
        width: 48px;
        height: 26px;
        flex-shrink: 0;
      }
      .rac-switch input { opacity: 0; width: 0; height: 0; }
      .rac-slider {
        position: absolute;
        inset: 0;
        cursor: pointer;
        background: #cbd5e1;
        border-radius: 999px;
        transition: 0.2s;
      }
      .rac-slider::before {
        content: '';
        position: absolute;
        width: 20px;
        height: 20px;
        left: 3px;
        top: 3px;
        background: #ffffff;
        border-radius: 999px;
        transition: 0.2s;
        box-shadow: 0 2px 5px rgba(0,0,0,0.2);
      }
      .rac-switch input:checked + .rac-slider { background: #059669; }
      .rac-switch input:checked + .rac-slider::before { transform: translateX(22px); }

      /* Specific Item Approval Box inside Modal */
      .rac-item-box {
        margin: 12px 0;
        padding: 13px;
        border-radius: 14px;
        border: 1.5px solid #c7d2fe;
        background: rgba(238, 242, 255, 0.55);
      }
      body.fest-dark .rac-item-box {
        background: rgba(30, 41, 59, 0.65);
        border-color: rgba(99, 102, 241, 0.45);
      }
      .rac-item-list {
        max-height: 205px;
        overflow-y: auto;
        margin-top: 8px;
        border: 1px solid #e2e8f0;
        border-radius: 11px;
        background: #ffffff;
        padding: 6px;
      }
      body.fest-dark .rac-item-list {
        background: #0f172a;
        border-color: #334155;
      }
      .rac-item-opt {
        display: flex;
        align-items: center;
        gap: 9px;
        padding: 7px 9px;
        border-radius: 9px;
        cursor: pointer;
        font-size: 12.5px;
        transition: background-color 0.12s;
      }
      .rac-item-opt:hover { background: rgba(79, 70, 229, 0.08); }
      .rac-item-opt.checked { background: rgba(79, 70, 229, 0.12); font-weight: 700; }
      .rac-mini-tag {
        font-size: 10px;
        font-weight: 800;
        padding: 2px 6px;
        border-radius: 6px;
        white-space: nowrap;
      }

      /* Team Portal Status Banner */
      #racTeamBanner {
        max-width: 1120px;
        margin: 12px auto;
        padding: 12px 16px;
        border-radius: 16px;
        border: 1.5px solid #cbd5e1;
        background: #ffffff;
        box-shadow: 0 4px 16px rgba(15, 23, 42, 0.05);
        font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      }
      body.fest-dark #racTeamBanner {
        background: #0f172a;
        border-color: #334155;
        color: #f8fafc;
      }
      .rac-tp-grid {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
      }
      .rac-tp-badge {
        padding: 5px 11px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 800;
      }
      .rac-tp-badge.open { background: #dcfce7; color: #166534; }
      .rac-tp-badge.locked { background: #fee2e2; color: #991b1b; }
      .rac-tp-badge.special { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
      .rac-locked-overlay-note {
        margin-top: 8px;
        padding: 9px 12px;
        border-radius: 10px;
        background: #fef2f2;
        color: #b91c1c;
        font-size: 12px;
        font-weight: 700;
        border: 1px solid #fecaca;
      }
    `;
    document.head.appendChild(style);
  }

  // =========================================================
  // SHARED FETCH HELPERS
  // =========================================================
  const nativeFetch = window.fetch.bind(window);

  async function fetchRest(endpoint) {
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    if (!baseUrl || !apiKey) return [];
    const res = await nativeFetch(`${baseUrl}/rest/v1/${endpoint}`, {
      headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey }
    });
    return res.ok ? res.json() : [];
  }

  async function loadAdminCaches() {
    if (typeof db === 'undefined') return;
    try {
      const [tRes, iRows, cRows] = await Promise.all([
        db.from('teams').select('*'),
        fetchRest('items?select=*&wing=in.(Arts,Sports)&order=name.asc'),
        fetchRest('categories?select=id,name,code')
      ]);
      if (Array.isArray(tRes.data)) {
        teamsCache = tRes.data;
        teamsById = {};
        tRes.data.forEach(t => { teamsById[String(t.id)] = t; });
      }
      if (Array.isArray(iRows)) {
        itemsList = iRows;
        itemsById = {};
        iRows.forEach(it => { itemsById[String(it.id)] = it; });
      }
      if (Array.isArray(cRows)) {
        catsById = {};
        cRows.forEach(c => { catsById[String(c.id)] = c; });
      }
    } catch (_) {}
  }

  // =========================================================
  // PART A: ADMIN PANEL (Accurate Card & Grid Detection)
  // =========================================================
  function findTeamCardAndGrid(sec, btn) {
    // Always start from btn.parentElement so a button is NEVER mistaken for the team card
    let el = btn.parentElement;
    while (el && el !== sec && el !== document.body) {
      const parent = el.parentElement;
      if (!parent) break;
      const hasMeta = /Team Code:/i.test(el.textContent || '') ||
        Boolean(Array.from(el.querySelectorAll('button')).find(b =>
          !b.closest('.rac-card-chips') && /^(Delete|ഡിലീറ്റ്)$/i.test(b.textContent.trim())
        ));
      if (hasMeta && el.tagName !== 'BUTTON') {
        return { card: el, grid: parent };
      }
      el = parent;
    }
    return null;
  }

  function resolveTeamFromCard(cardEl, regBtn) {
    const directId = cardEl?.dataset?.racCard || regBtn?.dataset?.racBtnTeam;
    if (directId && teamsById[directId]) return teamsById[directId];

    const btnOnclick = regBtn?.getAttribute('onclick') || '';
    const m1 = btnOnclick.match(/\(\s*['"]?([^'",)\s]+)['"]?/);
    if (m1 && teamsById[m1[1]]) return teamsById[m1[1]];

    const delBtn = Array.from(cardEl.querySelectorAll('button')).find(b =>
      !b.closest('.rac-card-chips') &&
      (/deleteTeam|delTeam/i.test(b.getAttribute('onclick') || '') || /^(Delete|ഡിലീറ്റ്)$/i.test(b.textContent.trim()))
    );
    const m2 = (delBtn?.getAttribute('onclick') || '').match(/\(\s*['"]?([^'",)\s]+)['"]?/);
    if (m2 && teamsById[m2[1]]) return teamsById[m2[1]];

    const codeNode = Array.from(cardEl.querySelectorAll('div, p, span')).find(el =>
      !el.querySelector('button') && /Team Code:/i.test(el.textContent || '')
    );
    if (codeNode) {
      const cm = codeNode.textContent.match(/Team Code:\s*([^\s\n]+)/i);
      if (cm) {
        const code = cm[1].trim().toUpperCase();
        const found = teamsCache.find(t => String(t.code || '').toUpperCase() === code);
        if (found) return found;
      }
    }

    const titleNode = Array.from(cardEl.querySelectorAll('h3, h4, div.font-bold, span.font-bold')).find(el =>
      !el.querySelector('button') && el.textContent.trim().length > 0
    );
    if (titleNode) {
      const nm = titleNode.textContent.trim().toUpperCase();
      const found = teamsCache.find(t => String(t.name || '').trim().toUpperCase() === nm);
      if (found) return found;
    }

    return null;
  }

  function formatApprovedItemNames(ids) {
    return ids.map(id => {
      const it = itemsById[String(id)];
      if (!it) return 'Item';
      const cat = catsById[String(it.category_id)];
      return cat ? `${it.name} (${cat.code || cat.name})` : it.name;
    });
  }

  function renderSingleCard(card, targetBtn, team, force = false) {
    const p = getTeamPerms(team);
    const sig = JSON.stringify([p.stage, p.nonStage, p.students, p.allowedItems, p.note]);
    if (!force && card.dataset.racSig === sig && card.querySelector(':scope > .rac-card-chips')) {
      return;
    }

    card.dataset.racCard = String(team.id);
    card.dataset.racSig = sig;
    targetBtn.dataset.racBtnTeam = String(team.id);

    const openCount = [p.stage, p.nonStage, p.students].filter(Boolean).length;
    const hasApproved = p.allowedItems.length > 0;

    targetBtn.classList.remove('rac-reg-all-open', 'rac-reg-partial', 'rac-reg-locked');
    if (openCount === 3) {
      targetBtn.classList.add('rac-reg-all-open');
      targetBtn.textContent = '🔓 Reg Open';
    } else if (openCount === 0 && !hasApproved) {
      targetBtn.classList.add('rac-reg-locked');
      targetBtn.textContent = '🔒 Reg Locked';
    } else if (openCount === 0 && hasApproved) {
      targetBtn.classList.add('rac-reg-partial');
      targetBtn.textContent = `🎯 ${p.allowedItems.length} Item${p.allowedItems.length > 1 ? 's' : ''} Only`;
    } else {
      targetBtn.classList.add('rac-reg-partial');
      targetBtn.textContent = '⚡ Partial Open';
    }
    targetBtn.title = 'Click to manage Stage, Non-Stage, Students & Specific Item approvals for ' + team.name;

    // Clean any stray chips if nested incorrectly
    card.querySelectorAll('.rac-card-chips').forEach(el => {
      if (el.parentElement !== card) el.remove();
    });

    let chips = card.querySelector(':scope > .rac-card-chips');
    if (!chips) {
      chips = document.createElement('div');
      chips.className = 'rac-card-chips';
      card.appendChild(chips);
    }

    const approvedNames = hasApproved ? formatApprovedItemNames(p.allowedItems) : [];

    chips.innerHTML = `
      <button type="button" class="rac-chip ${p.stage ? 'on' : 'off'}" data-field="stage" title="Click to toggle Stage registration">
        ${p.stage ? '🎭 Stage: Open' : '🔒 Stage: Locked'}
      </button>
      <button type="button" class="rac-chip ${p.nonStage ? 'on' : 'off'}" data-field="nonStage" title="Click to toggle Non-Stage registration">
        ${p.nonStage ? '✍️ Non-Stage: Open' : '🔒 Non-Stage: Locked'}
      </button>
      <button type="button" class="rac-chip ${p.students ? 'on' : 'off'}" data-field="students" title="Click to toggle Student Add/Replace">
        ${p.students ? '👤 Students: Open' : '🔒 Students: Locked'}
      </button>
      <button type="button" class="rac-chip special ${hasApproved ? 'has-items' : ''}" data-action="specific" title="Approve specific item(s) only for sick student replacement">
        ${hasApproved ? `🎯 Approved Items (${p.allowedItems.length})` : '🩺 Approve Specific Item'}
      </button>
      ${hasApproved ? `
        <div class="rac-approved-strip">
          <span style="overflow:hidden;text-overflow:ellipsis;">🎯 Allowed Only: ${esc(approvedNames.join(', '))}</span>
          <button type="button" data-action="clear-approved" style="border:none;background:rgba(190,18,60,0.12);color:#be123c;font-size:10.5px;font-weight:800;padding:2px 7px;border-radius:6px;cursor:pointer;flex-shrink:0;">✕ Clear</button>
        </div>
      ` : ''}
      ${p.note ? `<div class="rac-note-pill">📌 ${esc(p.note)}</div>` : ''}
    `;

    // Instant optimistic toggle for Stage / Non-Stage / Students chips
    chips.querySelectorAll('.rac-chip[data-field]').forEach(chipBtn => {
      chipBtn.onclick = async e => {
        e.preventDefault();
        e.stopPropagation();
        const field = chipBtn.dataset.field;
        const prev = getTeamPerms(team);
        const next = Object.assign({}, prev, { [field]: !prev[field] });

        const nextPayload = buildSyncPayload(team, next);
        Object.assign(team, nextPayload);
        teamsById[String(team.id)] = team;
        renderSingleCard(card, targetBtn, team, true);

        try {
          const { error } = await db.from('teams').update(nextPayload).eq('id', team.id);
          if (error) throw error;
          const labelMap = { stage: 'Stage', nonStage: 'Non-Stage', students: 'Students' };
          notify(`${team.name} — ${labelMap[field]} ${next[field] ? 'Opened' : 'Locked'}!`);
        } catch (err) {
          const rollbackPayload = buildSyncPayload(team, prev);
          Object.assign(team, rollbackPayload);
          teamsById[String(team.id)] = team;
          renderSingleCard(card, targetBtn, team, true);
          notify('Error saving: ' + err.message, true);
        }
      };
    });

    const specBtn = chips.querySelector('[data-action="specific"]');
    if (specBtn) {
      specBtn.onclick = e => {
        e.preventDefault();
        e.stopPropagation();
        openTeamAccessModal(team.id, true);
      };
    }

    const clrBtn = chips.querySelector('[data-action="clear-approved"]');
    if (clrBtn) {
      clrBtn.onclick = async e => {
        e.preventDefault();
        e.stopPropagation();
        const prev = getTeamPerms(team);
        const next = Object.assign({}, prev, { allowedItems: [] });
        const nextPayload = buildSyncPayload(team, next);
        Object.assign(team, nextPayload);
        teamsById[String(team.id)] = team;
        renderSingleCard(card, targetBtn, team, true);
        try {
          const { error } = await db.from('teams').update(nextPayload).eq('id', team.id);
          if (error) throw error;
          notify(`Cleared specific approved items for ${team.name}.`);
        } catch (err) {
          Object.assign(team, buildSyncPayload(team, prev));
          renderSingleCard(card, targetBtn, team, true);
          notify('Error: ' + err.message, true);
        }
      };
    }
  }

  function renderAllTeamCards(force = false) {
    const sec = document.getElementById('section-teams');
    if (!sec) return;
    sec.querySelectorAll('[data-rac-card]').forEach(card => {
      const team = teamsById[card.dataset.racCard];
      const btn = card.querySelector('[data-rac-bound="1"]');
      if (team && btn) renderSingleCard(card, btn, team, force);
    });
  }

  async function saveTeamPermissions(team, perms) {
    const payload = buildSyncPayload(team, perms);
    const { error } = await db.from('teams').update(payload).eq('id', team.id);
    if (error) throw error;

    Object.assign(team, payload);
    teamsById[String(team.id)] = team;
    renderAllTeamCards(true);
  }

  async function bulkUpdateAllTeams(patch, label) {
    if (!teamsCache.length) await loadAdminCaches();
    if (!teamsCache.length) { notify('No teams found.', true); return; }

    const snapshots = teamsCache.map(t => ({ t, prev: getTeamPerms(t) }));
    const updates = teamsCache.map(t => {
      const cur = getTeamPerms(t);
      const next = {
        stage: patch.stage !== undefined ? patch.stage : cur.stage,
        nonStage: patch.nonStage !== undefined ? patch.nonStage : cur.nonStage,
        students: patch.students !== undefined ? patch.students : cur.students,
        allowedItems: patch.allowedItems !== undefined ? patch.allowedItems : cur.allowedItems,
        note: patch.note !== undefined ? patch.note : cur.note
      };
      const payload = buildSyncPayload(t, next);
      Object.assign(t, payload);
      return { t, payload };
    });
    renderAllTeamCards(true);

    try {
      await Promise.all(
        updates.map(async ({ t, payload }) => {
          const { error } = await db.from('teams').update(payload).eq('id', t.id);
          if (error) throw error;
        })
      );
      notify(label + ' applied to all teams!');
    } catch (err) {
      snapshots.forEach(({ t, prev }) => Object.assign(t, buildSyncPayload(t, prev)));
      renderAllTeamCards(true);
      notify('Error: ' + err.message, true);
    }
  }

  // Modal with Stage / Non-Stage / Students + Specific Approved Item Picker
  async function openTeamAccessModal(teamId, focusItems = false) {
    const team = teamsById[String(teamId)];
    if (!team) { notify('Team not found.', true); return; }

    if (!itemsList.length) await loadAdminCaches();

    const p = getTeamPerms(team);
    const selectedSet = new Set(p.allowedItems.map(String));
    const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
    let modalWingFilter = activeWing;

    document.getElementById('racModalWrap')?.remove();

    const wrap = document.createElement('div');
    wrap.id = 'racModalWrap';
    wrap.className = 'rac-backdrop';
    wrap.innerHTML = `
      <div class="rac-modal">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:14px;">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:900;">🔐 Registration Access — ${esc(team.name)}</h3>
            <p style="margin:3px 0 0;font-size:12px;opacity:0.75;">
              Team Code: <strong>${esc(team.code || '')}</strong> • Controls access ONLY for this team
            </p>
          </div>
          <button type="button" id="racCloseX"
            style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;">
          <button type="button" id="racPresetAllOpen" class="rac-gbtn open">✅ Open All</button>
          <button type="button" id="racPresetSpecific" class="rac-gbtn" style="background:#eef2ff;color:#3730a3;border-color:#c7d2fe;">🩺 Sick Replace (Specific Item Only)</button>
          <button type="button" id="racPresetAllLock" class="rac-gbtn lock">🔒 Lock All</button>
        </div>

        <div class="rac-toggle-row">
          <div>
            <div style="font-weight:800;font-size:13px;">🎭 All Stage Items</div>
            <div style="font-size:11px;opacity:0.75;">Open or lock ALL Stage items for ${esc(team.name)}</div>
          </div>
          <label class="rac-switch">
            <input id="racSwStage" type="checkbox" ${p.stage ? 'checked' : ''} />
            <span class="rac-slider"></span>
          </label>
        </div>

        <div class="rac-toggle-row">
          <div>
            <div style="font-weight:800;font-size:13px;">✍️ All Non-Stage Items</div>
            <div style="font-size:11px;opacity:0.75;">Open or lock ALL Non-Stage items for ${esc(team.name)}</div>
          </div>
          <label class="rac-switch">
            <input id="racSwNonStage" type="checkbox" ${p.nonStage ? 'checked' : ''} />
            <span class="rac-slider"></span>
          </label>
        </div>

        <div class="rac-toggle-row">
          <div>
            <div style="font-weight:800;font-size:13px;">👤 Student List (Add / Replace)</div>
            <div style="font-size:11px;opacity:0.75;">Turn ON if the replacement student is not yet in the student list</div>
          </div>
          <label class="rac-switch">
            <input id="racSwStudents" type="checkbox" ${p.students ? 'checked' : ''} />
            <span class="rac-slider"></span>
          </label>
        </div>

        <div class="rac-item-box" id="racSpecificItemBox">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <div>
              <div style="font-weight:800;font-size:13px;">🎯 Approve Specific Item(s) Only (Sick Student Replacement)</div>
              <div style="font-size:11px;opacity:0.8;">Even if Stage &amp; Non-Stage are LOCKED above, the team can edit ONLY the ticked item(s) below.</div>
            </div>
            <span id="racSelCountBadge" style="font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;background:#4f46e5;color:#fff;">
              Selected: ${selectedSet.size}
            </span>
          </div>

          <div style="display:flex;gap:6px;margin-top:9px;flex-wrap:wrap;align-items:center;">
            <input id="racItemSearch" type="text" placeholder="Search item name or category..."
              style="flex:1;min-width:160px;border:1.5px solid #cbd5e1;border-radius:9px;padding:6px 10px;font-size:12px;" />
            <div style="display:flex;gap:4px;">
              <button type="button" class="rac-gbtn" data-wflt="Arts" style="padding:5px 8px;font-size:11px;">🎨 Arts</button>
              <button type="button" class="rac-gbtn" data-wflt="Sports" style="padding:5px 8px;font-size:11px;">⚽ Sports</button>
              <button type="button" class="rac-gbtn" data-wflt="All" style="padding:5px 8px;font-size:11px;">All</button>
            </div>
            <button type="button" id="racClearItemsBtn" class="rac-gbtn lock" style="padding:5px 8px;font-size:11px;">Clear</button>
          </div>

          <div id="racItemChecklist" class="rac-item-list"></div>
        </div>

        <div style="margin:10px 0 14px;">
          <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;opacity:0.85;">
            Admin Message for Team Leader (Optional)
          </label>
          <input id="racNoteInput" type="text" value="${esc(p.note)}"
            placeholder="e.g. Approved replacement for Oppana only (Sick participant)"
            style="width:100%;border:1.5px solid #cbd5e1;border-radius:11px;padding:9px 12px;font-size:13px;box-sizing:border-box;" />
        </div>

        <div style="display:flex;gap:10px;">
          <button type="button" id="racCancelBtn"
            style="border:1px solid #cbd5e1;border-radius:12px;padding:11px 16px;font-size:13px;font-weight:700;background:#f1f5f9;color:#334155;cursor:pointer;">
            Cancel
          </button>
          <button type="button" id="racSaveAccessBtn"
            style="flex:1;border:none;border-radius:12px;padding:11px 16px;font-size:13.5px;font-weight:800;color:#fff;background:linear-gradient(135deg,#4f46e5,#6d28d9);cursor:pointer;">
            💾 Save Access for ${esc(team.name)}
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);

    const swS = document.getElementById('racSwStage');
    const swN = document.getElementById('racSwNonStage');
    const swP = document.getElementById('racSwStudents');
    const noteInp = document.getElementById('racNoteInput');
    const searchInp = document.getElementById('racItemSearch');
    const listBox = document.getElementById('racItemChecklist');
    const countBadge = document.getElementById('racSelCountBadge');

    function updateWingFilterButtons() {
      wrap.querySelectorAll('[data-wflt]').forEach(b => {
        const active = b.dataset.wflt === modalWingFilter;
        b.style.background = active ? '#4f46e5' : '';
        b.style.color = active ? '#ffffff' : '';
        b.style.borderColor = active ? '#4f46e5' : '';
      });
    }

    function renderChecklist() {
      const q = (searchInp.value || '').trim().toLowerCase();
      const filtered = itemsList.filter(it => {
        const w = it.wing || 'Arts';
        if (modalWingFilter !== 'All' && w !== modalWingFilter) return false;
        if (!q) return true;
        const cat = catsById[String(it.category_id)];
        const hay = `${it.name || ''} ${cat ? cat.name : ''} ${cat ? cat.code : ''} ${it.stage_type || ''}`.toLowerCase();
        return hay.includes(q);
      });

      filtered.sort((a, b) => {
        const ac = selectedSet.has(String(a.id)) ? 0 : 1;
        const bc = selectedSet.has(String(b.id)) ? 0 : 1;
        if (ac !== bc) return ac - bc;
        return String(a.name || '').localeCompare(String(b.name || ''));
      });

      countBadge.textContent = 'Selected: ' + selectedSet.size;

      if (filtered.length === 0) {
        listBox.innerHTML = `<div style="text-align:center;padding:16px;font-size:12px;opacity:0.7;">No competition items found. Add items in "4. Items" first.</div>`;
        return;
      }

      listBox.innerHTML = filtered.map(it => {
        const idStr = String(it.id);
        const checked = selectedSet.has(idStr);
        const cat = catsById[String(it.category_id)];
        const isNonStage = it.stage_type === 'Non-Stage';
        const isSports = (it.wing || 'Arts') === 'Sports';
        return `
          <label class="rac-item-opt ${checked ? 'checked' : ''}">
            <input type="checkbox" value="${esc(idStr)}" ${checked ? 'checked' : ''} style="width:16px;height:16px;accent-color:#4f46e5;cursor:pointer;flex-shrink:0;" />
            <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
              ${esc(it.name)}
              ${cat ? `<span style="opacity:0.65;font-size:11px;"> (${esc(cat.code || cat.name)})</span>` : ''}
            </span>
            <span class="rac-mini-tag" style="background:${isNonStage ? '#fef3c7' : '#eef2ff'};color:${isNonStage ? '#92400e' : '#3730a3'};">
              ${isNonStage ? 'Non-Stage' : 'Stage'}
            </span>
            <span class="rac-mini-tag" style="background:${isSports ? '#dcfce7' : '#f3e8ff'};color:${isSports ? '#065f46' : '#6b21a8'};">
              ${isSports ? '⚽' : '🎨'}
            </span>
          </label>
        `;
      }).join('');

      listBox.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        cb.addEventListener('change', () => {
          if (cb.checked) selectedSet.add(cb.value);
          else selectedSet.delete(cb.value);
          cb.closest('.rac-item-opt')?.classList.toggle('checked', cb.checked);
          countBadge.textContent = 'Selected: ' + selectedSet.size;
        });
      });
    }

    updateWingFilterButtons();
    renderChecklist();

    searchInp.addEventListener('input', renderChecklist);
    wrap.querySelectorAll('[data-wflt]').forEach(b => {
      b.onclick = () => {
        modalWingFilter = b.dataset.wflt;
        updateWingFilterButtons();
        renderChecklist();
      };
    });
    document.getElementById('racClearItemsBtn').onclick = () => {
      selectedSet.clear();
      renderChecklist();
    };

    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('racCloseX').onclick = () => wrap.remove();
    document.getElementById('racCancelBtn').onclick = () => wrap.remove();

    document.getElementById('racPresetAllOpen').onclick = () => {
      swS.checked = true; swN.checked = true; swP.checked = true;
      selectedSet.clear();
      renderChecklist();
    };
    document.getElementById('racPresetSpecific').onclick = () => {
      swS.checked = false;
      swN.checked = false;
      swP.checked = true;
      if (!noteInp.value.trim()) noteInp.value = 'Special approval for replacement in selected item(s) only';
      searchInp.focus();
    };
    document.getElementById('racPresetAllLock').onclick = () => {
      swS.checked = false; swN.checked = false; swP.checked = false;
      selectedSet.clear();
      noteInp.value = '';
      renderChecklist();
    };

    if (focusItems) setTimeout(() => searchInp.focus(), 80);

    document.getElementById('racSaveAccessBtn').onclick = async function () {
      this.disabled = true;
      this.textContent = 'Saving...';
      try {
        await saveTeamPermissions(team, {
          stage: swS.checked,
          nonStage: swN.checked,
          students: swP.checked,
          allowedItems: Array.from(selectedSet),
          note: noteInp.value
        });
        wrap.remove();
        notify(`Registration access updated for ${team.name}!`);
      } catch (err) {
        notify('Error: ' + err.message, true);
        this.disabled = false;
        this.textContent = `💾 Save Access for ${team.name}`;
      }
    };
  }

  function mountGlobalTeamsBar(teamsGridEl) {
    const sec = document.getElementById('section-teams');
    if (!sec || !teamsGridEl || !teamsGridEl.parentNode) return;

    // Never place the global bar inside a team card
    if (teamsGridEl.closest('[data-rac-card]')) return;

    let bar = document.getElementById('racGlobalBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'racGlobalBar';
      bar.innerHTML = `
        <span class="rac-global-title">⚡ Quick Control (All Teams):</span>
        <div class="rac-global-actions">
          <button type="button" class="rac-gbtn open" id="racOpenStageAll">🎭 Open Stage (All)</button>
          <button type="button" class="rac-gbtn lock" id="racLockStageAll">🔒 Lock Stage (All)</button>
          <button type="button" class="rac-gbtn open" id="racOpenNonStageAll">✍️ Open Non-Stage (All)</button>
          <button type="button" class="rac-gbtn lock" id="racLockNonStageAll">🔒 Lock Non-Stage (All)</button>
          <button type="button" class="rac-gbtn open" id="racOpenStuAll">👤 Open Students (All)</button>
          <button type="button" class="rac-gbtn lock" id="racLockEverythingAll">⛔ Lock All Teams</button>
        </div>
      `;

      teamsGridEl.parentNode.insertBefore(bar, teamsGridEl);

      document.getElementById('racOpenStageAll').onclick = () => bulkUpdateAllTeams({ stage: true }, '🎭 Stage Registration Opened');
      document.getElementById('racLockStageAll').onclick = () => bulkUpdateAllTeams({ stage: false }, '🔒 Stage Registration Locked');
      document.getElementById('racOpenNonStageAll').onclick = () => bulkUpdateAllTeams({ nonStage: true }, '✍️ Non-Stage Registration Opened');
      document.getElementById('racLockNonStageAll').onclick = () => bulkUpdateAllTeams({ nonStage: false }, '🔒 Non-Stage Registration Locked');
      document.getElementById('racOpenStuAll').onclick = () => bulkUpdateAllTeams({ students: true }, '👤 Student Add/Replace Opened');
      document.getElementById('racLockEverythingAll').onclick = () => {
        if (confirm('Lock Stage, Non-Stage, Students & clear all special approvals for ALL teams?')) {
          bulkUpdateAllTeams({ stage: false, nonStage: false, students: false, allowedItems: [], note: '' }, '⛔ All Teams Locked');
        }
      };
    } else if (bar.parentElement !== teamsGridEl.parentNode || bar.nextElementSibling !== teamsGridEl) {
      teamsGridEl.parentNode.insertBefore(bar, teamsGridEl);
    }
  }

  let isEnhancingAdmin = false;

  function enhanceTeamCards() {
    if (!isAdmin || isEnhancingAdmin) return;
    const sec = document.getElementById('section-teams');
    if (!sec) return;
    isEnhancingAdmin = true;

    try {
      const regButtons = Array.from(sec.querySelectorAll('button')).filter(b => {
        if (b.closest('#racGlobalBar') || b.closest('.rac-card-chips')) return false;
        return b.dataset.racBound === '1' ||
          /Reg\s*(Open|Locked)|Partial\s*(Open|Access)|Item(s)?\s*Only|രജിസ്ട്രേഷൻ/i.test(b.textContent || '');
      });

      let teamsGrid = null;

      regButtons.forEach(btn => {
        const found = findTeamCardAndGrid(sec, btn);
        if (!found) return;
        const { card, grid } = found;
        if (!teamsGrid) teamsGrid = grid;

        const team = resolveTeamFromCard(card, btn);
        if (!team) return;

        let targetBtn = btn;
        if (btn.dataset.racBound !== '1') {
          const clone = btn.cloneNode(true);
          clone.removeAttribute('onclick');
          clone.dataset.racBound = '1';
          clone.dataset.racBtnTeam = String(team.id);
          btn.replaceWith(clone);
          targetBtn = clone;
          targetBtn.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            openTeamAccessModal(team.id, false);
          });
        }

        renderSingleCard(card, targetBtn, team, false);
      });

      if (teamsGrid) mountGlobalTeamsBar(teamsGrid);
    } finally {
      isEnhancingAdmin = false;
    }
  }

  // Stage / Non-Stage selector & 1-click pill in 4. Items
  function enhanceItemsSection() {
    if (!isAdmin) return;
    const sec = document.getElementById('section-items');
    if (!sec) return;

    if (!document.getElementById('racItemStageType')) {
      const typeSel = Array.from(sec.querySelectorAll('select')).find(s =>
        Array.from(s.options).some(o => o.value === 'Individual')
      );
      if (typeSel && typeSel.parentElement) {
        const sel = document.createElement('select');
        sel.id = 'racItemStageType';
        sel.className = typeSel.className;
        sel.title = 'Stage or Non-Stage Item';
        sel.innerHTML = `
          <option value="Stage">🎭 Stage Item</option>
          <option value="Non-Stage">✍️ Non-Stage Item</option>
        `;
        typeSel.insertAdjacentElement('afterend', sel);
      }
    }

    const delBtns = Array.from(sec.querySelectorAll('button')).filter(b =>
      /deleteItem/i.test(b.getAttribute('onclick') || '') || /^(Delete|ഡിലീറ്റ്)$/i.test(b.textContent.trim())
    );

    delBtns.forEach(delBtn => {
      const m = (delBtn.getAttribute('onclick') || '').match(/\(\s*['"]?([^'",)\s]+)['"]?/);
      if (!m) return;
      const item = itemsById[String(m[1])];
      if (!item) return;

      const row = delBtn.closest('tr, li, .flex');
      if (!row) return;

      let pill = row.querySelector('.rac-stage-pill');
      const isNonStage = item.stage_type === 'Non-Stage';
      const targetSig = isNonStage ? 'Non-Stage' : 'Stage';
      if (pill && pill.dataset.racSig === targetSig) return;

      if (!pill) {
        pill = document.createElement('button');
        pill.type = 'button';
        const host = delBtn.closest('.ae-btn-group') || delBtn;
        host.parentElement.insertBefore(pill, host);
      }

      pill.dataset.racSig = targetSig;
      pill.className = 'rac-stage-pill ' + (isNonStage ? 'nonstage' : 'stage');
      pill.textContent = isNonStage ? '✍️ Non-Stage' : '🎭 Stage';
      pill.title = 'Click to switch between Stage and Non-Stage';

      pill.onclick = async e => {
        e.preventDefault();
        e.stopPropagation();
        const prevType = item.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage';
        const nextType = prevType === 'Non-Stage' ? 'Stage' : 'Non-Stage';

        item.stage_type = nextType;
        pill.dataset.racSig = nextType;
        pill.className = 'rac-stage-pill ' + (nextType === 'Non-Stage' ? 'nonstage' : 'stage');
        pill.textContent = nextType === 'Non-Stage' ? '✍️ Non-Stage' : '🎭 Stage';

        try {
          const { error } = await db.from('items').update({ stage_type: nextType }).eq('id', item.id);
          if (error) throw error;
          notify(`"${item.name}" switched to ${nextType}!`);
        } catch (err) {
          item.stage_type = prevType;
          enhanceItemsSection();
          notify('Error: ' + err.message, true);
        }
      };
    });
  }

  // =========================================================
  // PART B: TEAM LEADER PORTAL
  // =========================================================
  async function loadTeamPortalData() {
    try {
      const [tRows, iRows, cRows, rRows] = await Promise.all([
        fetchRest('teams?select=*'),
        fetchRest('items?select=*&wing=in.(Arts,Sports)&order=name.asc'),
        fetchRest('categories?select=id,name,code'),
        fetchRest('registrations?select=id,item_id,team_id,participant_id&wing=in.(Arts,Sports)')
      ]);
      if (Array.isArray(tRows)) {
        teamsCache = tRows;
        teamsById = {};
        tRows.forEach(t => { teamsById[String(t.id)] = t; });
      }
      if (Array.isArray(iRows)) {
        itemsList = iRows;
        itemsById = {};
        iRows.forEach(it => { itemsById[String(it.id)] = it; });
      }
      if (Array.isArray(cRows)) {
        catsById = {};
        cRows.forEach(c => { catsById[String(c.id)] = c; });
      }
      if (Array.isArray(rRows)) {
        regsById = {};
        rRows.forEach(r => { regsById[String(r.id)] = r; });
      }
    } catch (_) {}
  }

  function detectLoggedInTeam() {
    const savedId = sessionStorage.getItem('rac_active_team_id');
    if (savedId && teamsById[savedId]) return teamsById[savedId];

    const globals = [window.currentTeam, window.loggedTeam, window.activeTeam, window.team];
    for (const g of globals) {
      if (g && g.id && teamsById[String(g.id)]) return teamsById[String(g.id)];
    }

    for (const store of [sessionStorage, localStorage]) {
      try {
        for (let i = 0; i < store.length; i++) {
          const val = store.getItem(store.key(i));
          if (!val || val.length > 3000) continue;
          if (teamsById[val]) return teamsById[val];
          if (val.startsWith('{') && val.includes('"code"')) {
            const obj = JSON.parse(val);
            if (obj && obj.id && teamsById[String(obj.id)]) return teamsById[String(obj.id)];
          }
        }
      } catch (_) {}
    }

    const loginVisible = document.querySelector('input[type="password"]')?.offsetParent !== null;
    if (!loginVisible && teamsCache.length > 0) {
      const headerTxt = (document.querySelector('header, nav, h1, h2')?.textContent || '').toUpperCase();
      const found = teamsCache.find(t =>
        (t.name && headerTxt.includes(String(t.name).toUpperCase())) ||
        (t.code && new RegExp('\\b' + String(t.code).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(headerTxt))
      );
      if (found) return found;
    }

    return activeTeam;
  }

  function applyTeamPortalRestrictions() {
    if (!isTeamPortal) return;
    const team = detectLoggedInTeam();
    if (!team) return;
    activeTeam = team;
    sessionStorage.setItem('rac_active_team_id', String(team.id));

    const pwdInp = document.querySelector('input[type="password"]');
    if (pwdInp && pwdInp.offsetParent !== null) return;

    const p = getTeamPerms(team);
    const hasApproved = p.allowedItems.length > 0;
    const approvedNames = hasApproved ? formatApprovedItemNames(p.allowedItems) : [];

    let banner = document.getElementById('racTeamBanner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'racTeamBanner';
      const header = document.querySelector('header') || document.getElementById('festWingSwitcherBar');
      if (header && header.parentNode) header.parentNode.insertBefore(banner, header.nextSibling);
      else document.body.insertBefore(banner, document.body.firstChild);
    }

    const bannerSig = JSON.stringify([team.id, p.stage, p.nonStage, p.students, approvedNames, p.note]);
    if (banner.dataset.racSig !== bannerSig) {
      banner.dataset.racSig = bannerSig;
      banner.innerHTML = `
        <div class="rac-tp-grid">
          <span style="font-size:12.5px;font-weight:800;margin-right:4px;">📋 ${esc(team.name)} Portal Access:</span>
          <span class="rac-tp-badge ${p.stage ? 'open' : 'locked'}">${p.stage ? '🎭 Stage: OPEN' : '🔒 Stage: LOCKED'}</span>
          <span class="rac-tp-badge ${p.nonStage ? 'open' : 'locked'}">${p.nonStage ? '✍️ Non-Stage: OPEN' : '🔒 Non-Stage: LOCKED'}</span>
          <span class="rac-tp-badge ${p.students ? 'open' : 'locked'}">${p.students ? '👤 Students: OPEN' : '🔒 Students: LOCKED'}</span>
          ${hasApproved ? `<span class="rac-tp-badge special">🎯 Approved Items: ${p.allowedItems.length}</span>` : ''}
        </div>
        ${hasApproved ? `
          <div style="margin-top:8px;font-size:12px;font-weight:700;color:#3730a3;background:#eef2ff;border:1px solid #c7d2fe;border-radius:10px;padding:7px 11px;">
            🎯 <strong>Admin Approved for Change / Replacement:</strong> ${esc(approvedNames.join('  •  '))}
          </div>
        ` : ''}
        ${p.note ? `<div style="margin-top:8px;font-size:12px;font-weight:700;color:#b45309;background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:6px 10px;">📌 Admin Message: ${esc(p.note)}</div>` : ''}
      `;
    }

    document.querySelectorAll('select').forEach(sel => {
      let hasItems = false;
      Array.from(sel.options).forEach(opt => {
        const it = itemsById[String(opt.value)];
        if (!it) return;
        hasItems = true;
        const st = it.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage';
        const generalAllowed = st === 'Non-Stage' ? p.nonStage : p.stage;
        const specificallyApproved = p.allowedItems.includes(String(it.id));
        const allowed = generalAllowed || specificallyApproved;

        if (!opt.dataset.racOrigLabel) {
          opt.dataset.racOrigLabel = opt.textContent;
        }
        const tag = st === 'Non-Stage' ? '[Non-Stage]' : '[Stage]';
        const nextText = (specificallyApproved && !generalAllowed)
          ? `🎯 [Approved] ${opt.dataset.racOrigLabel}`
          : (allowed ? `${tag} ${opt.dataset.racOrigLabel}` : `🔒 ${tag} ${opt.dataset.racOrigLabel} (Locked)`);

        if (opt.disabled !== !allowed) opt.disabled = !allowed;
        if (opt.textContent !== nextText) opt.textContent = nextText;
      });

      if (hasItems && sel.selectedIndex >= 0 && sel.options[sel.selectedIndex]?.disabled) {
        sel.value = '';
      }
    });

    document.querySelectorAll('button').forEach(btn => {
      const oc = btn.getAttribute('onclick') || '';
      if (!/deleteReg|removeReg|cancelReg|delReg/i.test(oc)) return;
      const m = oc.match(/\(\s*['"]?([^'",)\s]+)['"]?/);
      if (!m) return;
      const reg = regsById[String(m[1])];
      if (!reg) return;
      const item = itemsById[String(reg.item_id)];
      const allowed = isItemAllowedForTeam(item, p);
      btn.disabled = !allowed;
      btn.style.opacity = allowed ? '' : '0.35';
      btn.style.cursor = allowed ? '' : 'not-allowed';
      btn.title = allowed ? 'Remove / Replace registration' : 'Locked by Admin';
    });

    const partHeading = Array.from(document.querySelectorAll('h2, h3, h4')).find(h =>
      /Add New Participant|Participant|മത്സരാർത്ഥി/i.test(h.textContent || '') &&
      !/Program Registration|പ്രോഗ്രാം/i.test(h.textContent || '')
    );
    const partCard = partHeading?.closest('section, .bg-white, .rounded-xl, .rounded-2xl');
    if (partCard) {
      partCard.querySelectorAll('input, select, button').forEach(el => {
        if (el.closest('#racTeamBanner')) return;
        if (/search|filter|തിരയുക/i.test(el.placeholder || el.textContent || '')) return;
        el.disabled = !p.students;
        el.style.opacity = p.students ? '' : '0.55';
        el.style.cursor = p.students ? '' : 'not-allowed';
      });
      const existingNote = partCard.querySelector('.rac-locked-overlay-note');
      if (!p.students && !existingNote) {
        const msg = document.createElement('div');
        msg.className = 'rac-locked-overlay-note';
        msg.textContent = '🔒 Adding or deleting students is currently locked by Admin. Contact Admin if a replacement student needs to be added.';
        partCard.insertBefore(msg, partHeading.nextSibling);
      } else if (p.students && existingNote) {
        existingNote.remove();
      }
    }
  }

  // =========================================================
  // PART C: FETCH INTERCEPTOR
  // =========================================================
  window.fetch = async function (input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    if (isAdmin && method === 'POST' && rawUrl.includes('/rest/v1/items') && init && typeof init.body === 'string') {
      try {
        const stVal = document.getElementById('racItemStageType')?.value || 'Stage';
        const body = JSON.parse(init.body);
        if (Array.isArray(body)) {
          body.forEach(r => { if (r && !r.stage_type) r.stage_type = stVal; });
        } else if (body && typeof body === 'object' && !body.stage_type) {
          body.stage_type = stVal;
        }
        init = Object.assign({}, init, { body: JSON.stringify(body) });
      } catch (_) {}
    }

    if (isTeamPortal && rawUrl.includes('/rest/v1/')) {
      const team = detectLoggedInTeam();

      if (team && (method === 'POST' || method === 'PATCH' || method === 'DELETE')) {
        const p = getTeamPerms(team);

        if (/\/rest\/v1\/participants(\?|$)/.test(rawUrl) && !p.students) {
          notify('🔒 Student list is locked by Admin for your team.', true);
          return new Response(JSON.stringify({ message: 'Student registration is locked by Admin.' }), {
            status: 403, headers: { 'Content-Type': 'application/json' }
          });
        }

        if (/\/rest\/v1\/registrations(\?|$)/.test(rawUrl)) {
          let itemId = null;
          if ((method === 'POST' || method === 'PATCH') && init && typeof init.body === 'string') {
            try {
              const payload = JSON.parse(init.body);
              const first = Array.isArray(payload) ? payload[0] : payload;
              itemId = first && first.item_id;
            } catch (_) {}
          }
          if (!itemId && (method === 'DELETE' || method === 'PATCH')) {
            const idMatch = rawUrl.match(/[?&]id=eq\.([^&]+)/);
            if (idMatch && regsById[idMatch[1]]) {
              itemId = regsById[idMatch[1]].item_id;
            }
          }

          if (itemId && itemsById[String(itemId)]) {
            const item = itemsById[String(itemId)];
            if (!isItemAllowedForTeam(item, p)) {
              notify(`🔒 "${item.name}" is locked by Admin. You can only modify Admin-approved items.`, true);
              return new Response(JSON.stringify({ message: 'This item is locked by Admin.' }), {
                status: 403, headers: { 'Content-Type': 'application/json' }
              });
            }
          }
        }
      }

      const res = await nativeFetch(input, init);
      if (method === 'GET' && /\/rest\/v1\/teams(\?|$)/.test(rawUrl) && res.ok) {
        try {
          const cloned = res.clone();
          const data = await cloned.json();
          if (Array.isArray(data) && data.length === 1 && data[0].id) {
            activeTeam = data[0];
            teamsById[String(data[0].id)] = data[0];
            sessionStorage.setItem('rac_active_team_id', String(data[0].id));
            setTimeout(applyTeamPortalRestrictions, 300);
          } else if (data && !Array.isArray(data) && data.id) {
            activeTeam = data;
            teamsById[String(data.id)] = data;
            sessionStorage.setItem('rac_active_team_id', String(data.id));
            setTimeout(applyTeamPortalRestrictions, 300);
          }
        } catch (_) {}
      }
      if ((method === 'POST' || method === 'DELETE') && /\/rest\/v1\/registrations/.test(rawUrl) && res.ok) {
        setTimeout(() => loadTeamPortalData().then(applyTeamPortalRestrictions), 300);
      }
      return res;
    }

    const res = await nativeFetch(input, init);
    if (isAdmin && method === 'POST' && rawUrl.includes('/rest/v1/items') && res.ok) {
      setTimeout(() => loadAdminCaches().then(enhanceItemsSection), 350);
    }
    if (isAdmin && method === 'POST' && rawUrl.includes('/rest/v1/teams') && res.ok) {
      setTimeout(() => loadAdminCaches().then(enhanceTeamCards), 350);
    }
    return res;
  };

  // =========================================================
  // BOOTSTRAP
  // =========================================================
  async function boot() {
    injectStyles();

    if (isAdmin) {
      await loadAdminCaches();
      enhanceTeamCards();
      enhanceItemsSection();
      setTimeout(() => {
        loadAdminCaches().then(() => {
          enhanceTeamCards();
          enhanceItemsSection();
        });
      }, 650);

      let t = null;
      const obs = new MutationObserver(() => {
        if (isEnhancingAdmin) return;
        clearTimeout(t);
        t = setTimeout(() => {
          enhanceTeamCards();
          enhanceItemsSection();
        }, 160);
      });
      if (document.body) obs.observe(document.body, { childList: true, subtree: true });

      if (typeof db !== 'undefined' && db.auth) {
        db.auth.onAuthStateChange((_e, session) => {
          if (session) {
            setTimeout(() => loadAdminCaches().then(() => {
              enhanceTeamCards();
              enhanceItemsSection();
            }), 450);
          }
        });
      }
    }

    if (isTeamPortal) {
      await loadTeamPortalData();
      applyTeamPortalRestrictions();
      setTimeout(applyTeamPortalRestrictions, 550);

      let t = null;
      const obs = new MutationObserver(() => {
        clearTimeout(t);
        t = setTimeout(applyTeamPortalRestrictions, 200);
      });
      if (document.body) obs.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
// Live Green (Open) / Red (Locked) / Amber (Partial Open) Colors for Team Access Control Buttons
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__racToneColorFixLoaded) return;
  window.__racToneColorFixLoaded = true;

  function ensureColorStyles() {
    let style = document.getElementById('racToneColorStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'racToneColorStyles';
      style.textContent = `
        html body button[data-rac-tone="open"],
        html body button[data-rac-tone="open"][type="button"],
        html body span[data-rac-tone="open"] {
          background-color: #dcfce7 !important;
          background-image: linear-gradient(135deg, #dcfce7, #bbf7d0) !important;
          border: 1.5px solid #22c55e !important;
          color: #14532d !important;
          -webkit-text-fill-color: #14532d !important;
          font-weight: 800 !important;
          box-shadow: 0 3px 10px -4px rgba(22, 163, 74, 0.35) !important;
        }
        html body button[data-rac-tone="open"]:hover {
          background-color: #bbf7d0 !important;
          background-image: linear-gradient(135deg, #bbf7d0, #86efac) !important;
        }

        html body button[data-rac-tone="locked"],
        html body button[data-rac-tone="locked"][type="button"],
        html body span[data-rac-tone="locked"] {
          background-color: #fee2e2 !important;
          background-image: linear-gradient(135deg, #fee2e2, #fecaca) !important;
          border: 1.5px solid #ef4444 !important;
          color: #991b1b !important;
          -webkit-text-fill-color: #991b1b !important;
          font-weight: 800 !important;
          box-shadow: 0 3px 10px -4px rgba(220, 38, 38, 0.35) !important;
        }
        html body button[data-rac-tone="locked"]:hover {
          background-color: #fecaca !important;
          background-image: linear-gradient(135deg, #fecaca, #fca5a5) !important;
        }

        html body button[data-rac-tone="partial"],
        html body button[data-rac-tone="partial"][type="button"],
        html body span[data-rac-tone="partial"] {
          background-color: #fef3c7 !important;
          background-image: linear-gradient(135deg, #fef3c7, #fde68a) !important;
          border: 1.5px solid #f59e0b !important;
          color: #92400e !important;
          -webkit-text-fill-color: #92400e !important;
          font-weight: 800 !important;
        }

        /* Dark Mode Support */
        html body.fest-dark button[data-rac-tone="open"],
        html body.fest-dark button[data-rac-tone="open"][type="button"],
        html body.fest-dark span[data-rac-tone="open"] {
          background-color: rgba(22, 163, 74, 0.30) !important;
          background-image: linear-gradient(135deg, rgba(22, 163, 74, 0.35), rgba(5, 150, 105, 0.25)) !important;
          border: 1.5px solid #4ade80 !important;
          color: #bbf7d0 !important;
          -webkit-text-fill-color: #bbf7d0 !important;
        }
        html body.fest-dark button[data-rac-tone="locked"],
        html body.fest-dark button[data-rac-tone="locked"][type="button"],
        html body.fest-dark span[data-rac-tone="locked"] {
          background-color: rgba(220, 38, 38, 0.30) !important;
          background-image: linear-gradient(135deg, rgba(220, 38, 38, 0.35), rgba(190, 18, 60, 0.25)) !important;
          border: 1.5px solid #f87171 !important;
          color: #fecaca !important;
          -webkit-text-fill-color: #fecaca !important;
        }
        html body.fest-dark button[data-rac-tone="partial"],
        html body.fest-dark button[data-rac-tone="partial"][type="button"],
        html body.fest-dark span[data-rac-tone="partial"] {
          background-color: rgba(217, 119, 6, 0.30) !important;
          background-image: linear-gradient(135deg, rgba(217, 119, 6, 0.35), rgba(180, 83, 9, 0.25)) !important;
          border: 1.5px solid #fbbf24 !important;
          color: #fde68a !important;
          -webkit-text-fill-color: #fde68a !important;
        }
      `;
    }
    // Keep this <style> at the end of <head> so it always wins over theme-contrast-fix.js
    document.head.appendChild(style);
  }

  function getTeamControlRoot() {
    const byId = document.getElementById('section-teams');
    if (byId) return byId;

    const anchor = Array.from(document.querySelectorAll('div, section, button')).find(el => {
      const t = (el.textContent || '').trim();
      return t.length < 40 && (/Quick Control \(All Teams\)/i.test(t) || /Approve Specific Item/i.test(t));
    });
    return anchor ? (anchor.closest('[id^="section-"]') || anchor.parentElement) : null;
  }

  function detectTone(text) {
    const t = String(text || '').trim();
    if (!t || t.length > 44) return '';

    if (/\bPartial\s+Open\b/i.test(t)) return 'partial';

    if (
      /:\s*Open\b/i.test(t) ||
      /\bOpen\s+(Stage|Non[\s-]*Stage|Students|Sports|All)\b/i.test(t) ||
      /\b(Full|All)\s+Open\b/i.test(t)
    ) {
      return 'open';
    }

    if (
      /:\s*Locked\b/i.test(t) ||
      /\bLock\s+(Stage|Non[\s-]*Stage|Students|Sports|All)\b/i.test(t) ||
      /^(?:🔒|⛔|🚫)?\s*(All\s+)?Locked\b/i.test(t)
    ) {
      return 'locked';
    }

    return '';
  }

  function applyRacButtonColors() {
    const root = getTeamControlRoot();
    if (!root) return;

    root.querySelectorAll('button, span').forEach(el => {
      if (el.tagName === 'SPAN' && el.children.length > 0) return;
      const tone = detectTone(el.textContent);
      const cur = el.getAttribute('data-rac-tone') || '';
      if (tone) {
        if (cur !== tone) el.setAttribute('data-rac-tone', tone);
      } else if (cur) {
        el.removeAttribute('data-rac-tone');
      }
    });
  }

  function bootRacColors() {
    ensureColorStyles();
    applyRacButtonColors();
    setTimeout(() => {
      ensureColorStyles();
      applyRacButtonColors();
    }, 650);

    let timer = null;
    const obs = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(applyRacButtonColors, 80);
    });
    if (document.body) {
      obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    }

    document.addEventListener('click', () => {
      setTimeout(applyRacButtonColors, 120);
      setTimeout(applyRacButtonColors, 500);
    }, true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootRacColors);
  } else {
    bootRacColors();
  }
})();