// admin-edit.js - Adds Edit buttons beside Delete in Teams, Categories, Items & Participants
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else alert(msg);
  }

  function injectStyles() {
    if (document.getElementById('adminEditStyles')) return;
    const style = document.createElement('style');
    style.id = 'adminEditStyles';
    style.textContent = `
      .ae-btn-group {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        flex-shrink: 0;
      }
      .ae-edit-btn {
        border: none;
        background: rgba(79, 70, 229, 0.10);
        color: #4f46e5;
        font-size: 12.5px;
        font-weight: 700;
        padding: 4px 11px;
        border-radius: 8px;
        cursor: pointer;
        transition: all 0.15s ease;
        line-height: 1.4;
      }
      .ae-edit-btn:hover {
        background: #4f46e5;
        color: #ffffff;
      }
      body[data-fest-wing="Sports"] .ae-edit-btn {
        background: rgba(5, 150, 105, 0.12);
        color: #059669;
      }
      body[data-fest-wing="Sports"] .ae-edit-btn:hover {
        background: #059669;
        color: #ffffff;
      }
      body.fest-dark .ae-edit-btn {
        background: rgba(129, 140, 248, 0.18);
        color: #a5b4fc;
      }
      body.fest-dark .ae-edit-btn:hover {
        background: #4f46e5;
        color: #ffffff;
      }

      /* Edit Modal */
      .ae-backdrop {
        position: fixed;
        inset: 0;
        z-index: 10060;
        background: rgba(2, 6, 23, 0.70);
        backdrop-filter: blur(6px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      .ae-card {
        background: #ffffff;
        color: #0f172a;
        width: 100%;
        max-width: 460px;
        max-height: 90vh;
        overflow-y: auto;
        border-radius: 20px;
        box-shadow: 0 25px 60px rgba(0, 0, 0, 0.40);
        padding: 22px;
        animation: aePop 0.2s ease;
      }
      @keyframes aePop {
        from { opacity: 0; transform: scale(0.96) translateY(8px); }
        to { opacity: 1; transform: scale(1) translateY(0); }
      }
      body.fest-dark .ae-card {
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
      }
      .ae-field { margin-bottom: 13px; }
      .ae-label {
        display: block;
        font-size: 12px;
        font-weight: 700;
        margin-bottom: 5px;
        opacity: 0.85;
      }
      .ae-input, .ae-select {
        width: 100%;
        border: 1.5px solid #cbd5e1;
        border-radius: 11px;
        padding: 10px 12px;
        font-size: 13.5px;
        outline: none;
        box-sizing: border-box;
        background: #ffffff;
        color: #0f172a;
      }
      .ae-input:focus, .ae-select:focus {
        border-color: #4f46e5;
        box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.12);
      }
      body.fest-dark .ae-input, body.fest-dark .ae-select {
        background: #1e293b;
        color: #f8fafc;
        border-color: #334155;
      }
      .ae-color-row {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .ae-color-picker {
        width: 56px;
        height: 40px;
        padding: 3px;
        border: 1.5px solid #cbd5e1;
        border-radius: 10px;
        cursor: pointer;
        background: #ffffff;
      }
      .ae-actions {
        display: flex;
        gap: 10px;
        margin-top: 16px;
      }
      .ae-save-btn {
        flex: 1;
        border: none;
        border-radius: 12px;
        padding: 11px 16px;
        font-size: 13.5px;
        font-weight: 800;
        color: #ffffff;
        background: linear-gradient(135deg, #4f46e5, #6d28d9);
        cursor: pointer;
      }
      body[data-fest-wing="Sports"] .ae-save-btn {
        background: linear-gradient(135deg, #059669, #0d9488);
      }
      .ae-save-btn:disabled { opacity: 0.6; cursor: not-allowed; }
      .ae-cancel-btn {
        border: 1px solid #cbd5e1;
        border-radius: 12px;
        padding: 11px 16px;
        font-size: 13px;
        font-weight: 700;
        background: #f1f5f9;
        color: #334155;
        cursor: pointer;
      }
      body.fest-dark .ae-cancel-btn {
        background: #1e293b;
        color: #cbd5e1;
        border-color: #334155;
      }
      .ae-err {
        margin-top: 10px;
        padding: 9px 12px;
        border-radius: 10px;
        font-size: 12px;
        font-weight: 700;
        background: #fef2f2;
        color: #b91c1c;
        border: 1px solid #fecaca;
        display: none;
      }
    `;
    document.head.appendChild(style);
  }

  function closeModal() {
    const el = document.getElementById('aeModalWrap');
    if (el) el.remove();
  }

  function showModalError(msg) {
    const el = document.getElementById('aeModalErr');
    if (!el) return;
    el.textContent = msg;
    el.style.display = 'block';
  }

  function openModal(title, subtitle, bodyHtml, onSubmit) {
    closeModal();
    const wrap = document.createElement('div');
    wrap.id = 'aeModalWrap';
    wrap.className = 'ae-backdrop';
    wrap.innerHTML = `
      <div class="ae-card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:14px;">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:900;">${title}</h3>
            ${subtitle ? `<p style="margin:3px 0 0;font-size:12px;opacity:0.75;">${esc(subtitle)}</p>` : ''}
          </div>
          <button type="button" id="aeCloseX"
            style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>
        <form id="aeEditForm">
          ${bodyHtml}
          <div id="aeModalErr" class="ae-err"></div>
          <div class="ae-actions">
            <button type="button" id="aeCancelBtn" class="ae-cancel-btn">Cancel</button>
            <button type="submit" id="aeSaveBtn" class="ae-save-btn">💾 Save Changes</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(wrap);

    wrap.addEventListener('click', e => { if (e.target === wrap) closeModal(); });
    document.getElementById('aeCloseX').onclick = closeModal;
    document.getElementById('aeCancelBtn').onclick = closeModal;
    document.getElementById('aeEditForm').addEventListener('submit', async e => {
      e.preventDefault();
      const errBox = document.getElementById('aeModalErr');
      if (errBox) errBox.style.display = 'none';
      const btn = document.getElementById('aeSaveBtn');
      btn.disabled = true;
      btn.textContent = 'Saving...';
      try {
        await onSubmit();
        closeModal();
      } catch (err) {
        showModalError('Error: ' + (err.message || err));
        btn.disabled = false;
        btn.textContent = '💾 Save Changes';
      }
    });
  }

  // Trigger existing admin.html loader functions to refresh tables/dropdowns smoothly
  async function refreshAdminLists(entity) {
    const fnsByEntity = {
      teams: ['loadTeams', 'loadParticipants', 'loadRegistrations', 'loadResults', 'loadAllData', 'loadDashboard'],
      categories: ['loadCategories', 'loadItems', 'loadParticipants', 'loadAllData', 'loadDashboard'],
      items: ['loadItems', 'loadRegistrations', 'loadResults', 'loadSchedules', 'loadAllData', 'loadDashboard'],
      participants: ['loadParticipants', 'loadRegistrations', 'loadResults', 'loadAllData', 'loadDashboard']
    };
    const names = fnsByEntity[entity] || [];
    let called = false;
    for (const fnName of names) {
      if (typeof window[fnName] === 'function') {
        try {
          await window[fnName]();
          called = true;
        } catch (_) {}
      }
    }
    if (!called) window.location.reload();
  }

  // Extract entity & ID from a Delete button
  function detectDeleteTarget(delBtn) {
    const onclick = delBtn.getAttribute('onclick') || '';
    const idMatch = onclick.match(/\(\s*['"]?([^'",)\s]+)['"]?/);
    const id = idMatch ? idMatch[1] : (delBtn.dataset.id || null);

    if (/deleteTeam/i.test(onclick)) return { entity: 'teams', id };
    if (/deleteCategor/i.test(onclick)) return { entity: 'categories', id };
    if (/deleteItem/i.test(onclick)) return { entity: 'items', id };
    if (/deleteParticipant/i.test(onclick)) return { entity: 'participants', id };

    // Fallback: inspect section container ID
    const sec = delBtn.closest('[id^="section-"]');
    const secId = sec ? sec.id.toLowerCase() : '';
    if (secId.includes('team')) return { entity: 'teams', id };
    if (secId.includes('categor')) return { entity: 'categories', id };
    if (secId.includes('item')) return { entity: 'items', id };
    if (secId.includes('participant')) return { entity: 'participants', id };

    return null;
  }

  // =========================================================
  // 1. EDIT TEAM (Name, Code, Color, Leader PIN)
  // =========================================================
  async function editTeam(id, cardEl) {
    let row = null;
    if (id) {
      const { data, error } = await db.from('teams').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      row = data;
    }

    // Fallback lookup by Team Code text inside the card
    if (!row && cardEl) {
      const txt = cardEl.textContent || '';
      const codeMatch = txt.match(/Team Code:\s*([^\s\n]+)/i);
      const { data } = await db.from('teams').select('*');
      if (Array.isArray(data) && codeMatch) {
        row = data.find(t => String(t.code || '').toUpperCase() === codeMatch[1].trim().toUpperCase());
      }
    }

    if (!row) {
      notify('Could not load team details.', true);
      return;
    }

    const pinKey = ['leader_pin', 'pin', 'team_pin', 'access_pin'].find(k => k in row) || null;
    const colorKey = ['color', 'badge_color', 'theme_color'].find(k => k in row) || null;
    const currentColor = (colorKey && row[colorKey]) || '#4f46e5';

    const html = `
      <div class="ae-field">
        <label class="ae-label">Team Name</label>
        <input id="aeTeamName" class="ae-input" type="text" required value="${esc(row.name || '')}" placeholder="e.g. Team Alpha" />
      </div>
      <div class="ae-field">
        <label class="ae-label">Team Code</label>
        <input id="aeTeamCode" class="ae-input" type="text" required value="${esc(row.code || '')}" placeholder="e.g. ALP" style="text-transform:uppercase;" />
      </div>
      ${pinKey ? `
        <div class="ae-field">
          <label class="ae-label">Leader PIN</label>
          <input id="aeTeamPin" class="ae-input" type="text" value="${esc(row[pinKey] || '')}" placeholder="e.g. 1234" />
        </div>
      ` : ''}
      ${colorKey ? `
        <div class="ae-field">
          <label class="ae-label">Team Color</label>
          <div class="ae-color-row">
            <input id="aeTeamColor" class="ae-color-picker" type="color" value="${esc(currentColor)}" />
            <input id="aeTeamColorText" class="ae-input" type="text" value="${esc(currentColor)}" style="flex:1;" />
          </div>
        </div>
      ` : ''}
    `;

    openModal('✏️ Edit Team', 'Update team name, code, color, or leader PIN', html, async () => {
      const name = document.getElementById('aeTeamName').value.trim();
      const code = document.getElementById('aeTeamCode').value.trim().toUpperCase();
      if (!name || !code) throw new Error('Team Name and Team Code are required.');

      const payload = { name, code };
      if (pinKey) {
        payload[pinKey] = document.getElementById('aeTeamPin').value.trim();
      }
      if (colorKey) {
        payload[colorKey] = document.getElementById('aeTeamColor').value;
      }

      const { error } = await db.from('teams').update(payload).eq('id', row.id);
      if (error) throw error;

      await refreshAdminLists('teams');
      notify(`Team "${name}" updated successfully!`);
    });

    // Keep color picker & hex text in sync
    const picker = document.getElementById('aeTeamColor');
    const hexInp = document.getElementById('aeTeamColorText');
    if (picker && hexInp) {
      picker.addEventListener('input', () => { hexInp.value = picker.value; });
      hexInp.addEventListener('input', () => {
        if (/^#[0-9a-fA-F]{6}$/.test(hexInp.value.trim())) picker.value = hexInp.value.trim();
      });
    }
  }

  // =========================================================
  // 2. EDIT CATEGORY (Name, Code)
  // =========================================================
  async function editCategory(id) {
    if (!id) return;
    const { data: row, error } = await db.from('categories').select('*').eq('id', id).maybeSingle();
    if (error || !row) { notify('Could not load category details.', true); return; }

    const hasCode = 'code' in row;
    const html = `
      <div class="ae-field">
        <label class="ae-label">Category Name</label>
        <input id="aeCatName" class="ae-input" type="text" required value="${esc(row.name || '')}" />
      </div>
      ${hasCode ? `
        <div class="ae-field">
          <label class="ae-label">Category Code</label>
          <input id="aeCatCode" class="ae-input" type="text" required value="${esc(row.code || '')}" style="text-transform:uppercase;" />
        </div>
      ` : ''}
    `;

    openModal('✏️ Edit Category', 'Update category name or code', html, async () => {
      const name = document.getElementById('aeCatName').value.trim();
      if (!name) throw new Error('Category Name is required.');
      const payload = { name };
      if (hasCode) payload.code = document.getElementById('aeCatCode').value.trim().toUpperCase();

      const { error: uErr } = await db.from('categories').update(payload).eq('id', row.id);
      if (uErr) throw uErr;

      await refreshAdminLists('categories');
      notify(`Category "${name}" updated!`);
    });
  }

  // =========================================================
  // 3. EDIT ITEM (Name, Category, Type, Max Entries)
  // =========================================================
  async function editItem(id) {
    if (!id) return;
    const [{ data: row, error }, { data: cats }] = await Promise.all([
      db.from('items').select('*').eq('id', id).maybeSingle(),
      db.from('categories').select('id, name, code').order('name', { ascending: true })
    ]);
    if (error || !row) { notify('Could not load item details.', true); return; }

    const typeKey = ['type', 'item_type', 'program_type', 'event_type', 'kind'].find(k => k in row) || null;
    const maxKey = ['max_per_team', 'max_entries', 'max_participants', 'max_limit'].find(k => k in row) || null;
    const currentType = (typeKey && row[typeKey]) || 'Individual';
    const typeOptions = ['Individual', 'Group', 'General', 'Kulliyya'];
    if (currentType && !typeOptions.includes(currentType)) typeOptions.push(currentType);

    const html = `
      <div class="ae-field">
        <label class="ae-label">Item Name</label>
        <input id="aeItemName" class="ae-input" type="text" required value="${esc(row.name || '')}" />
      </div>
      ${('category_id' in row) && Array.isArray(cats) ? `
        <div class="ae-field">
          <label class="ae-label">Category</label>
          <select id="aeItemCat" class="ae-select" required>
            ${cats.map(c => `<option value="${esc(c.id)}" ${String(c.id) === String(row.category_id) ? 'selected' : ''}>${esc(c.name)}${c.code ? ' (' + esc(c.code) + ')' : ''}</option>`).join('')}
          </select>
        </div>
      ` : ''}
      ${typeKey ? `
        <div class="ae-field">
          <label class="ae-label">Item Type</label>
          <select id="aeItemType" class="ae-select">
            ${typeOptions.map(t => `<option value="${esc(t)}" ${t === currentType ? 'selected' : ''}>${esc(t)}</option>`).join('')}
          </select>
        </div>
      ` : ''}
      ${maxKey ? `
        <div class="ae-field">
          <label class="ae-label">Max Entries per Team</label>
          <input id="aeItemMax" class="ae-input" type="number" min="1" value="${esc(row[maxKey] ?? 1)}" />
        </div>
      ` : ''}
    `;

    openModal('✏️ Edit Competition Item', 'Update item name, category, or type', html, async () => {
      const name = document.getElementById('aeItemName').value.trim();
      if (!name) throw new Error('Item Name is required.');
      const payload = { name };
      if ('category_id' in row && document.getElementById('aeItemCat')) {
        payload.category_id = document.getElementById('aeItemCat').value;
      }
      if (typeKey && document.getElementById('aeItemType')) {
        payload[typeKey] = document.getElementById('aeItemType').value;
      }
      if (maxKey && document.getElementById('aeItemMax')) {
        payload[maxKey] = Math.max(1, Number(document.getElementById('aeItemMax').value) || 1);
      }

      const { error: uErr } = await db.from('items').update(payload).eq('id', row.id);
      if (uErr) throw uErr;

      await refreshAdminLists('items');
      notify(`Item "${name}" updated!`);
    });
  }

  // =========================================================
  // 4. EDIT PARTICIPANT (Name, Chest No, Team, Category)
  // =========================================================
  async function editParticipant(id) {
    if (!id) return;
    const [{ data: row, error }, { data: teams }, { data: cats }] = await Promise.all([
      db.from('participants').select('*').eq('id', id).maybeSingle(),
      db.from('teams').select('id, name, code').order('name', { ascending: true }),
      db.from('categories').select('id, name, code').order('name', { ascending: true })
    ]);
    if (error || !row) { notify('Could not load participant details.', true); return; }

    const html = `
      <div class="ae-field">
        <label class="ae-label">Participant Name</label>
        <input id="aePartName" class="ae-input" type="text" required value="${esc(row.name || '')}" />
      </div>
      ${'chest_no' in row ? `
        <div class="ae-field">
          <label class="ae-label">Chest Number</label>
          <input id="aePartChest" class="ae-input" type="text" required value="${esc(row.chest_no || '')}" />
        </div>
      ` : ''}
      ${('team_id' in row) && Array.isArray(teams) ? `
        <div class="ae-field">
          <label class="ae-label">Team</label>
          <select id="aePartTeam" class="ae-select" required>
            ${teams.map(t => `<option value="${esc(t.id)}" ${String(t.id) === String(row.team_id) ? 'selected' : ''}>${esc(t.name)}${t.code ? ' (' + esc(t.code) + ')' : ''}</option>`).join('')}
          </select>
        </div>
      ` : ''}
      ${('category_id' in row) && Array.isArray(cats) ? `
        <div class="ae-field">
          <label class="ae-label">Category</label>
          <select id="aePartCat" class="ae-select" required>
            ${cats.map(c => `<option value="${esc(c.id)}" ${String(c.id) === String(row.category_id) ? 'selected' : ''}>${esc(c.name)}${c.code ? ' (' + esc(c.code) + ')' : ''}</option>`).join('')}
          </select>
        </div>
      ` : ''}
    `;

    openModal('✏️ Edit Participant', 'Update student name, chest number, team, or category', html, async () => {
      const name = document.getElementById('aePartName').value.trim();
      if (!name) throw new Error('Participant Name is required.');
      const payload = { name };
      if ('chest_no' in row && document.getElementById('aePartChest')) {
        payload.chest_no = document.getElementById('aePartChest').value.trim();
      }
      if ('team_id' in row && document.getElementById('aePartTeam')) {
        payload.team_id = document.getElementById('aePartTeam').value;
      }
      if ('category_id' in row && document.getElementById('aePartCat')) {
        payload.category_id = document.getElementById('aePartCat').value;
      }

      const { error: uErr } = await db.from('participants').update(payload).eq('id', row.id);
      if (uErr) throw uErr;

      await refreshAdminLists('participants');
      notify(`Participant "${name}" updated!`);
    });
  }

  // =========================================================
  // 5. AUTOMATICALLY ATTACH "Edit" BUTTON NEXT TO "Delete"
  // =========================================================
  let isInjecting = false;

  function attachEditButtons() {
    if (isInjecting) return;
    isInjecting = true;
    try {
      const buttons = document.querySelectorAll('button');
      buttons.forEach(delBtn => {
        if (delBtn.dataset.aeAttached === '1') return;
        const txt = (delBtn.textContent || '').trim();
        if (!/^(Delete|ഡിലീറ്റ്|🗑️)$/i.test(txt)) return;

        const target = detectDeleteTarget(delBtn);
        if (!target) return;
        if (!target.id && target.entity !== 'teams') return;

        delBtn.dataset.aeAttached = '1';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'ae-edit-btn';
        editBtn.textContent = 'Edit';
        editBtn.title = 'Edit details';

        editBtn.addEventListener('click', async e => {
          e.preventDefault();
          e.stopPropagation();
          try {
            const cardEl = delBtn.closest('.bg-white, .rounded-xl, .rounded-2xl, tr, li');
            if (target.entity === 'teams') await editTeam(target.id, cardEl);
            else if (target.entity === 'categories') await editCategory(target.id);
            else if (target.entity === 'items') await editItem(target.id);
            else if (target.entity === 'participants') await editParticipant(target.id);
          } catch (err) {
            notify('Error opening editor: ' + (err.message || err), true);
          }
        });

        // Wrap Edit + Delete neatly together so flex justify-between layouts stay aligned
        const parent = delBtn.parentElement;
        if (parent && !parent.classList.contains('ae-btn-group')) {
          const group = document.createElement('span');
          group.className = 'ae-btn-group';
          parent.insertBefore(group, delBtn);
          group.appendChild(editBtn);
          group.appendChild(delBtn);
        }
      });
    } finally {
      isInjecting = false;
    }
  }

  function boot() {
    injectStyles();
    attachEditButtons();
    setTimeout(attachEditButtons, 400);
    setTimeout(attachEditButtons, 1200);

    let debounceTimer = null;
    const obs = new MutationObserver(() => {
      if (isInjecting) return;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(attachEditButtons, 100);
    });
    if (document.body) {
      obs.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();