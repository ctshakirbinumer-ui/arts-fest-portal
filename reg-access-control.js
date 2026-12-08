// reg-access-control.js - Separate Stage, Non-Stage & Student Replacement Access Control per Team
(function () {
  const path = window.location.pathname.toLowerCase();
  const isAdmin = path.includes('admin');
  const isTeamPortal = path.includes('team-portal');
  if (!isAdmin && !isTeamPortal) return;

  const LOCK_BOOL_KEYS = ['is_locked', 'reg_locked', 'registration_locked', 'locked'];
  const OPEN_BOOL_KEYS = ['reg_open', 'registration_open', 'is_reg_open', 'allow_registration', 'can_register'];

  let teamsCache = [];
  let teamsById = {};
  let itemsById = {};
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
    return {
      stage: team && team.stage_reg_open !== undefined ? Boolean(team.stage_reg_open) : true,
      nonStage: team && team.non_stage_reg_open !== undefined ? Boolean(team.non_stage_reg_open) : true,
      students: team && team.participants_edit_open !== undefined ? Boolean(team.participants_edit_open) : true,
      note: (team && team.access_note) ? String(team.access_note) : ''
    };
  }

  function buildSyncPayload(teamSample, perms) {
    const anyOpen = Boolean(perms.stage || perms.nonStage || perms.students);
    const payload = {
      stage_reg_open: Boolean(perms.stage),
      non_stage_reg_open: Boolean(perms.nonStage),
      participants_edit_open: Boolean(perms.students)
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
  // STYLES (Admin + Team Portal)
  // =========================================================
  function injectStyles() {
    if (document.getElementById('racStyles')) return;
    const style = document.createElement('style');
    style.id = 'racStyles';
    style.textContent = `
      /* Admin Global Quick Control Bar */
      #racGlobalBar {
        margin: 14px 0 16px;
        padding: 12px 14px;
        border-radius: 16px;
        border: 1px solid #e2e8f0;
        background: rgba(248, 250, 252, 0.9);
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      body.fest-dark #racGlobalBar {
        background: rgba(15, 23, 42, 0.85);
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
        transition: all 0.15s ease;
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
      .rac-chip:hover { filter: brightness(0.95); }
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
      }
      .rac-reg-partial {
        background: #fef3c7 !important;
        color: #92400e !important;
        border: 1px solid #fcd34d !important;
      }
      .rac-reg-locked {
        background: #fee2e2 !important;
        color: #991b1b !important;
        border: 1px solid #fca5a5 !important;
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
      .rac-stage-pill.stage {
        background: #eef2ff;
        color: #3730a3;
        border-color: #c7d2fe;
      }
      .rac-stage-pill.nonstage {
        background: #fef3c7;
        color: #92400e;
        border-color: #fde68a;
      }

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
        max-width: 490px;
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
        padding: 13px 14px;
        border: 1.5px solid #e2e8f0;
        border-radius: 14px;
        margin-bottom: 10px;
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
  // PART A: ADMIN PANEL (Teams Access Control + Stage/Non-Stage Items)
  // =========================================================
  async function loadAdminCaches() {
    if (typeof db === 'undefined') return;
    try {
      const [tRes, iRes] = await Promise.all([
        db.from('teams').select('*'),
        db.from('items').select('*')
      ]);
      if (Array.isArray(tRes.data)) {
        teamsCache = tRes.data;
        teamsById = {};
        tRes.data.forEach(t => { teamsById[String(t.id)] = t; });
      }
      if (Array.isArray(iRes.data)) {
        itemsById = {};
        iRes.data.forEach(it => { itemsById[String(it.id)] = it; });
      }
    } catch (_) {}
  }

  function resolveTeamFromCard(cardEl, regBtn) {
    const btnOnclick = regBtn?.getAttribute('onclick') || '';
    const m1 = btnOnclick.match(/\(\s*['"]?([^'",)\s]+)['"]?/);
    if (m1 && teamsById[m1[1]]) return teamsById[m1[1]];

    const delBtn = Array.from(cardEl.querySelectorAll('button')).find(b =>
      /deleteTeam/i.test(b.getAttribute('onclick') || '') || /^(Delete|ഡിലീറ്റ്)$/i.test(b.textContent.trim())
    );
    const m2 = (delBtn?.getAttribute('onclick') || '').match(/\(\s*['"]?([^'",)\s]+)['"]?/);
    if (m2 && teamsById[m2[1]]) return teamsById[m2[1]];

    const codeMatch = (cardEl.textContent || '').match(/Team Code:\s*([^\s\n]+)/i);
    if (codeMatch) {
      const code = codeMatch[1].trim().toUpperCase();
      return teamsCache.find(t => String(t.code || '').toUpperCase() === code) || null;
    }
    return null;
  }

  async function saveTeamPermissions(team, perms) {
    const payload = buildSyncPayload(team, perms);
    const { error } = await db.from('teams').update(payload).eq('id', team.id);
    if (error) throw error;

    Object.assign(team, payload);
    teamsById[String(team.id)] = team;
    enhanceTeamCards();
  }

  async function bulkUpdateAllTeams(patch, label) {
    if (!teamsCache.length) await loadAdminCaches();
    if (!teamsCache.length) { notify('No teams found.', true); return; }

    try {
      for (const t of teamsCache) {
        const cur = getTeamPerms(t);
        const next = {
          stage: patch.stage !== undefined ? patch.stage : cur.stage,
          nonStage: patch.nonStage !== undefined ? patch.nonStage : cur.nonStage,
          students: patch.students !== undefined ? patch.students : cur.students,
          note: patch.note !== undefined ? patch.note : cur.note
        };
        const payload = buildSyncPayload(t, next);
        const { error } = await db.from('teams').update(payload).eq('id', t.id);
        if (error) throw error;
        Object.assign(t, payload);
      }
      enhanceTeamCards();
      notify(label + ' applied to all teams!');
    } catch (err) {
      notify('Error: ' + err.message, true);
    }
  }

  function openTeamAccessModal(teamId) {
    const team = teamsById[String(teamId)];
    if (!team) { notify('Team not found.', true); return; }

    const p = getTeamPerms(team);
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

        <!-- Quick Presets -->
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px;">
          <button type="button" id="racPresetAllOpen" class="rac-gbtn open">✅ Open All</button>
          <button type="button" id="racPresetReplace" class="rac-gbtn" style="background:#eef2ff;color:#3730a3;border-color:#c7d2fe;">🩺 Sick Student Replace (Stage + Students)</button>
          <button type="button" id="racPresetAllLock" class="rac-gbtn lock">🔒 Lock All</button>
        </div>

        <div class="rac-toggle-row">
          <div>
            <div style="font-weight:800;font-size:13.5px;">🎭 Stage Registration</div>
            <div style="font-size:11.5px;opacity:0.75;">Allow registering or replacing participants in Stage items</div>
          </div>
          <label class="rac-switch">
            <input id="racSwStage" type="checkbox" ${p.stage ? 'checked' : ''} />
            <span class="rac-slider"></span>
          </label>
        </div>

        <div class="rac-toggle-row">
          <div>
            <div style="font-weight:800;font-size:13.5px;">✍️ Non-Stage Registration</div>
            <div style="font-size:11.5px;opacity:0.75;">Allow registering or replacing participants in Non-Stage items</div>
          </div>
          <label class="rac-switch">
            <input id="racSwNonStage" type="checkbox" ${p.nonStage ? 'checked' : ''} />
            <span class="rac-slider"></span>
          </label>
        </div>

        <div class="rac-toggle-row">
          <div>
            <div style="font-weight:800;font-size:13.5px;">👤 Student List (Add / Replace)</div>
            <div style="font-size:11.5px;opacity:0.75;">Allow adding a replacement student (e.g. sick participant)</div>
          </div>
          <label class="rac-switch">
            <input id="racSwStudents" type="checkbox" ${p.students ? 'checked' : ''} />
            <span class="rac-slider"></span>
          </label>
        </div>

        <div style="margin:12px 0 14px;">
          <label style="display:block;font-size:12px;font-weight:700;margin-bottom:5px;opacity:0.85;">
            Note for Team Leader (Optional)
          </label>
          <input id="racNoteInput" type="text" value="${esc(p.note)}"
            placeholder="e.g. Opened for sick student replacement until 4 PM"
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

    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('racCloseX').onclick = () => wrap.remove();
    document.getElementById('racCancelBtn').onclick = () => wrap.remove();

    document.getElementById('racPresetAllOpen').onclick = () => {
      swS.checked = true; swN.checked = true; swP.checked = true;
    };
    document.getElementById('racPresetReplace').onclick = () => {
      swS.checked = true; swN.checked = false; swP.checked = true;
      if (!noteInp.value.trim()) noteInp.value = 'Special access opened for student replacement';
    };
    document.getElementById('racPresetAllLock').onclick = () => {
      swS.checked = false; swN.checked = false; swP.checked = false;
      noteInp.value = '';
    };

    document.getElementById('racSaveAccessBtn').onclick = async function () {
      this.disabled = true;
      this.textContent = 'Saving...';
      try {
        await saveTeamPermissions(team, {
          stage: swS.checked,
          nonStage: swN.checked,
          students: swP.checked,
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

  function mountGlobalTeamsBar() {
    const sec = document.getElementById('section-teams');
    if (!sec || document.getElementById('racGlobalBar')) return;

    const bar = document.createElement('div');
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

    // Place neatly between the Add Team form and the Teams Grid
    const formOrTop = sec.querySelector('form') || sec.querySelector('.grid');
    if (formOrTop && formOrTop.parentNode === sec) {
      formOrTop.insertAdjacentElement('afterend', bar);
    } else {
      sec.appendChild(bar);
    }

    document.getElementById('racOpenStageAll').onclick = () => bulkUpdateAllTeams({ stage: true }, '🎭 Stage Registration Opened');
    document.getElementById('racLockStageAll').onclick = () => bulkUpdateAllTeams({ stage: false }, '🔒 Stage Registration Locked');
    document.getElementById('racOpenNonStageAll').onclick = () => bulkUpdateAllTeams({ nonStage: true }, '✍️ Non-Stage Registration Opened');
    document.getElementById('racLockNonStageAll').onclick = () => bulkUpdateAllTeams({ nonStage: false }, '🔒 Non-Stage Registration Locked');
    document.getElementById('racOpenStuAll').onclick = () => bulkUpdateAllTeams({ students: true }, '👤 Student Add/Replace Opened');
    document.getElementById('racLockEverythingAll').onclick = () => {
      if (confirm('Lock Stage, Non-Stage & Student Registration for ALL teams? (You can still open any single team individually afterwards.)')) {
        bulkUpdateAllTeams({ stage: false, nonStage: false, students: false, note: '' }, '⛔ All Teams Locked');
      }
    };
  }

  let isEnhancingAdmin = false;

  function enhanceTeamCards() {
    if (!isAdmin || isEnhancingAdmin) return;
    const sec = document.getElementById('section-teams');
    if (!sec) return;
    isEnhancingAdmin = true;

    try {
      mountGlobalTeamsBar();

      const regButtons = Array.from(sec.querySelectorAll('button')).filter(b =>
        /Reg\s*(Open|Locked)|Partial Access|രജിസ്ട്രേഷൻ/i.test(b.textContent || '')
      );

      regButtons.forEach(btn => {
        const card = btn.closest('.bg-white, .rounded-xl, .rounded-2xl, .border');
        if (!card) return;
        const team = resolveTeamFromCard(card, btn);
        if (!team) return;

        // Replace native button once so old toggleTeamLock onclick never fires
        let targetBtn = btn;
        if (btn.dataset.racBound !== '1') {
          const clone = btn.cloneNode(true);
          clone.removeAttribute('onclick');
          clone.dataset.racBound = '1';
          clone.dataset.racTeamId = String(team.id);
          btn.replaceWith(clone);
          targetBtn = clone;
          targetBtn.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            openTeamAccessModal(team.id);
          });
        }

        const p = getTeamPerms(team);
        const openCount = [p.stage, p.nonStage, p.students].filter(Boolean).length;

        targetBtn.classList.remove('rac-reg-all-open', 'rac-reg-partial', 'rac-reg-locked');
        if (openCount === 3) {
          targetBtn.classList.add('rac-reg-all-open');
          targetBtn.textContent = '🔓 Reg Open';
        } else if (openCount === 0) {
          targetBtn.classList.add('rac-reg-locked');
          targetBtn.textContent = '🔒 Reg Locked';
        } else {
          targetBtn.classList.add('rac-reg-partial');
          targetBtn.textContent = '⚡ Partial Open';
        }
        targetBtn.title = 'Click to configure Stage / Non-Stage / Student access for ' + team.name;

        // Render 3 quick-toggle pills at the bottom of the card
        let chips = card.querySelector('.rac-card-chips');
        if (!chips) {
          chips = document.createElement('div');
          chips.className = 'rac-card-chips';
          card.appendChild(chips);
        }

        chips.innerHTML = `
          <button type="button" class="rac-chip ${p.stage ? 'on' : 'off'}" data-field="stage" title="Click to toggle Stage registration for ${esc(team.name)}">
            ${p.stage ? '🎭 Stage: Open' : '🔒 Stage: Locked'}
          </button>
          <button type="button" class="rac-chip ${p.nonStage ? 'on' : 'off'}" data-field="nonStage" title="Click to toggle Non-Stage registration for ${esc(team.name)}">
            ${p.nonStage ? '✍️ Non-Stage: Open' : '🔒 Non-Stage: Locked'}
          </button>
          <button type="button" class="rac-chip ${p.students ? 'on' : 'off'}" data-field="students" title="Click to toggle Student Add/Replace for ${esc(team.name)}">
            ${p.students ? '👤 Students: Open' : '🔒 Students: Locked'}
          </button>
          ${p.note ? `<div class="rac-note-pill">📌 ${esc(p.note)}</div>` : ''}
        `;

        chips.querySelectorAll('.rac-chip').forEach(chipBtn => {
          chipBtn.onclick = async e => {
            e.preventDefault();
            e.stopPropagation();
            const field = chipBtn.dataset.field;
            const cur = getTeamPerms(team);
            cur[field] = !cur[field];
            chipBtn.disabled = true;
            try {
              await saveTeamPermissions(team, cur);
              const labelMap = { stage: 'Stage', nonStage: 'Non-Stage', students: 'Student List' };
              notify(`${team.name} — ${labelMap[field]} ${cur[field] ? 'Opened' : 'Locked'}!`);
            } catch (err) {
              notify('Error: ' + err.message, true);
              chipBtn.disabled = false;
            }
          };
        });
      });
    } finally {
      isEnhancingAdmin = false;
    }
  }

  // Inject Stage / Non-Stage selector in 4. Items form + 1-click toggle pill on each item row
  function enhanceItemsSection() {
    if (!isAdmin) return;
    const sec = document.getElementById('section-items');
    if (!sec) return;

    // 1. Add Stage / Non-Stage dropdown to Add Item form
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

    // 2. Add 1-click Stage / Non-Stage pill on each item row
    const delBtns = Array.from(sec.querySelectorAll('button')).filter(b =>
      /deleteItem/i.test(b.getAttribute('onclick') || '') || /^(Delete|ഡിലീറ്റ്)$/i.test(b.textContent.trim())
    );

    delBtns.forEach(delBtn => {
      const m = (delBtn.getAttribute('onclick') || '').match(/\(\s*['"]?([^'",)\s]+)['"]?/);
      if (!m) return;
      const itemId = m[1];
      const item = itemsById[String(itemId)];
      if (!item) return;

      const row = delBtn.closest('tr, li, .flex');
      if (!row) return;

      let pill = row.querySelector('.rac-stage-pill');
      const isNonStage = item.stage_type === 'Non-Stage';

      if (!pill) {
        pill = document.createElement('button');
        pill.type = 'button';
        const host = delBtn.closest('.ae-btn-group') || delBtn;
        host.parentElement.insertBefore(pill, host);
      }

      pill.className = 'rac-stage-pill ' + (isNonStage ? 'nonstage' : 'stage');
      pill.textContent = isNonStage ? '✍️ Non-Stage' : '🎭 Stage';
      pill.title = 'Click to switch between Stage and Non-Stage';

      pill.onclick = async e => {
        e.preventDefault();
        e.stopPropagation();
        const nextType = item.stage_type === 'Non-Stage' ? 'Stage' : 'Non-Stage';
        pill.disabled = true;
        try {
          const { error } = await db.from('items').update({ stage_type: nextType }).eq('id', item.id);
          if (error) throw error;
          item.stage_type = nextType;
          itemsById[String(item.id)] = item;
          enhanceItemsSection();
          notify(`"${item.name}" switched to ${nextType}!`);
        } catch (err) {
          notify('Error: ' + err.message, true);
          pill.disabled = false;
        }
      };
    });
  }

  // =========================================================
  // PART B: TEAM LEADER PORTAL (Enforce Stage, Non-Stage & Student Locks)
  // =========================================================
  async function loadTeamPortalData() {
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    if (!baseUrl || !apiKey) return;
    const headers = { apikey: apiKey, Authorization: 'Bearer ' + apiKey };

    try {
      const [tRes, iRes, rRes] = await Promise.all([
        nativeFetch(`${baseUrl}/rest/v1/teams?select=*`, { headers }),
        nativeFetch(`${baseUrl}/rest/v1/items?select=*`, { headers }),
        nativeFetch(`${baseUrl}/rest/v1/registrations?select=id,item_id,team_id,participant_id`, { headers })
      ]);
      if (tRes.ok) {
        const rows = await tRes.json();
        if (Array.isArray(rows)) {
          teamsCache = rows;
          teamsById = {};
          rows.forEach(t => { teamsById[String(t.id)] = t; });
        }
      }
      if (iRes.ok) {
        const rows = await iRes.json();
        if (Array.isArray(rows)) {
          itemsById = {};
          rows.forEach(it => { itemsById[String(it.id)] = it; });
        }
      }
      if (rRes.ok) {
        const rows = await rRes.json();
        if (Array.isArray(rows)) {
          regsById = {};
          rows.forEach(r => { regsById[String(r.id)] = r; });
        }
      }
    } catch (_) {}
  }

  function detectLoggedInTeam() {
    // 1. Captured from login fetch or saved in sessionStorage
    const savedId = sessionStorage.getItem('rac_active_team_id');
    if (savedId && teamsById[savedId]) return teamsById[savedId];

    // 2. Check common global variables
    const globals = [window.currentTeam, window.loggedTeam, window.activeTeam, window.team];
    for (const g of globals) {
      if (g && g.id && teamsById[String(g.id)]) return teamsById[String(g.id)];
    }

    // 3. Scan sessionStorage / localStorage for team JSON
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

    // 4. Check visible dashboard heading for Team Name / Code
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

    // Only mount banner after login (when password input is hidden)
    const pwdInp = document.querySelector('input[type="password"]');
    if (pwdInp && pwdInp.offsetParent !== null) return;

    const p = getTeamPerms(team);

    // 1. Mount / Update Live Access Status Banner
    let banner = document.getElementById('racTeamBanner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'racTeamBanner';
      const header = document.querySelector('header') || document.getElementById('festWingSwitcherBar');
      if (header && header.parentNode) {
        header.parentNode.insertBefore(banner, header.nextSibling);
      } else {
        document.body.insertBefore(banner, document.body.firstChild);
      }
    }

    banner.innerHTML = `
      <div class="rac-tp-grid">
        <span style="font-size:12.5px;font-weight:800;margin-right:4px;">📋 ${esc(team.name)} Portal Access:</span>
        <span class="rac-tp-badge ${p.stage ? 'open' : 'locked'}">${p.stage ? '🎭 Stage: OPEN' : '🔒 Stage: LOCKED'}</span>
        <span class="rac-tp-badge ${p.nonStage ? 'open' : 'locked'}">${p.nonStage ? '✍️ Non-Stage: OPEN' : '🔒 Non-Stage: LOCKED'}</span>
        <span class="rac-tp-badge ${p.students ? 'open' : 'locked'}">${p.students ? '👤 Students: OPEN' : '🔒 Students: LOCKED'}</span>
      </div>
      ${p.note ? `<div style="margin-top:8px;font-size:12px;font-weight:700;color:#b45309;background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:6px 10px;">📌 Admin Message: ${esc(p.note)}</div>` : ''}
    `;

    // 2. Tag & Lock/Unlock Stage vs Non-Stage options in Item Dropdowns
    document.querySelectorAll('select').forEach(sel => {
      let hasItems = false;
      Array.from(sel.options).forEach(opt => {
        const it = itemsById[String(opt.value)];
        if (!it) return;
        hasItems = true;
        const st = it.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage';
        const allowed = st === 'Non-Stage' ? p.nonStage : p.stage;

        if (!opt.dataset.racOrigLabel) {
          opt.dataset.racOrigLabel = opt.textContent;
        }
        const tag = st === 'Non-Stage' ? '[Non-Stage]' : '[Stage]';
        opt.disabled = !allowed;
        opt.textContent = allowed
          ? `${tag} ${opt.dataset.racOrigLabel}`
          : `🔒 ${tag} ${opt.dataset.racOrigLabel} (Locked)`;
      });

      if (hasItems && sel.selectedIndex >= 0 && sel.options[sel.selectedIndex]?.disabled) {
        sel.value = '';
      }
    });

    // 3. Disable Add Participant controls if Student Editing is locked
    if (!p.students) {
      const partHeading = Array.from(document.querySelectorAll('h2, h3, h4')).find(h =>
        /Add New Participant|Participant|മത്സരാർത്ഥി/i.test(h.textContent || '') &&
        !/Program Registration|പ്രോഗ്രാം/i.test(h.textContent || '')
      );
      const partCard = partHeading?.closest('section, .bg-white, .rounded-xl, .rounded-2xl');
      if (partCard) {
        partCard.querySelectorAll('input, select, button').forEach(el => {
          if (el.closest('#racTeamBanner')) return;
          if (/search|filter|തിരയുക/i.test(el.placeholder || el.textContent || '')) return;
          el.disabled = true;
          el.style.opacity = '0.55';
          el.style.cursor = 'not-allowed';
        });
        if (!partCard.querySelector('.rac-locked-overlay-note')) {
          const msg = document.createElement('div');
          msg.className = 'rac-locked-overlay-note';
          msg.textContent = '🔒 Adding or deleting students is currently locked by Admin. Contact Admin if a replacement is needed.';
          partCard.insertBefore(msg, partHeading.nextSibling);
        }
      }
    }
  }

  // =========================================================
  // PART C: FETCH INTERCEPTOR (Saves stage_type on Admin & Enforces Locks on Team Portal)
  // =========================================================
  const nativeFetch = window.fetch.bind(window);

  window.fetch = async function (input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    // 1. Admin: automatically attach selected Stage / Non-Stage when creating a new item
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

    // 2. Team Portal: Enforce Stage, Non-Stage & Student locks at network level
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
          if (method === 'POST' && init && typeof init.body === 'string') {
            try {
              const payload = JSON.parse(init.body);
              const first = Array.isArray(payload) ? payload[0] : payload;
              itemId = first && first.item_id;
            } catch (_) {}
          } else if (method === 'DELETE') {
            const idMatch = rawUrl.match(/[?&]id=eq\.([^&]+)/);
            if (idMatch && regsById[idMatch[1]]) {
              itemId = regsById[idMatch[1]].item_id;
            }
          }

          if (itemId && itemsById[String(itemId)]) {
            const st = itemsById[String(itemId)].stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage';
            const allowed = st === 'Non-Stage' ? p.nonStage : p.stage;
            if (!allowed) {
              notify(`🔒 ${st} registration is currently locked by Admin for your team.`, true);
              return new Response(JSON.stringify({ message: `${st} registration is locked by Admin.` }), {
                status: 403, headers: { 'Content-Type': 'application/json' }
              });
            }
          }
        }
      }

      // Capture logged-in team when team-portal queries /rest/v1/teams during login
      const res = await nativeFetch(input, init);
      if (method === 'GET' && /\/rest\/v1\/teams(\?|$)/.test(rawUrl) && res.ok) {
        try {
          const cloned = res.clone();
          const data = await cloned.json();
          if (Array.isArray(data) && data.length === 1 && data[0].id) {
            activeTeam = data[0];
            teamsById[String(data[0].id)] = data[0];
            sessionStorage.setItem('rac_active_team_id', String(data[0].id));
            setTimeout(applyTeamPortalRestrictions, 350);
          } else if (data && !Array.isArray(data) && data.id) {
            activeTeam = data;
            teamsById[String(data.id)] = data;
            sessionStorage.setItem('rac_active_team_id', String(data.id));
            setTimeout(applyTeamPortalRestrictions, 350);
          }
        } catch (_) {}
      }
      if (method === 'POST' && /\/rest\/v1\/registrations/.test(rawUrl) && res.ok) {
        setTimeout(() => loadTeamPortalData().then(applyTeamPortalRestrictions), 350);
      }
      return res;
    }

    const res = await nativeFetch(input, init);
    if (isAdmin && method === 'POST' && rawUrl.includes('/rest/v1/items') && res.ok) {
      setTimeout(() => loadAdminCaches().then(enhanceItemsSection), 400);
    }
    if (isAdmin && method === 'POST' && rawUrl.includes('/rest/v1/teams') && res.ok) {
      setTimeout(() => loadAdminCaches().then(enhanceTeamCards), 400);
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
      setTimeout(applyTeamPortalRestrictions, 600);

      let t = null;
      const obs = new MutationObserver(() => {
        clearTimeout(t);
        t = setTimeout(applyTeamPortalRestrictions, 220);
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