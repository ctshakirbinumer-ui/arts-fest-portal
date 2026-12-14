// bulk-delete-manager.js - Safe Bulk Delete Manager for "4. Items" & "5. Participants"
// Features:
// 1) Adds "🗑️ Bulk Delete Items" inside 4. Items (wing-isolated: Arts/Sports safe)
// 2) Adds "🗑️ Bulk Delete Students" inside 5. Participants (filter by Team, Category, Class, Photo, Usage)
// 3) Smooth filtering, Select All Filtered / Select Empty Only / Individual Checkboxes
// 4) Linked Registrations/Results/Schedules warning + Auto-Cascade cleanup + "DELETE" safety confirmation + Chunked Progress Bar
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__bdmModuleLoaded) return;
  window.__bdmModuleLoaded = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const wingIcon = isSports ? '⚽' : '🎨';

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else alert(msg);
  }

  function getAdmNo(p) {
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
  }

  function compareAdm(a, b) {
    const ra = getAdmNo(a);
    const rb = getAdmNo(b);
    const na = parseInt((ra.match(/\d+/) || ['999999999'])[0], 10);
    const nb = parseInt((rb.match(/\d+/) || ['999999999'])[0], 10);
    return na - nb || ra.localeCompare(rb) || String(a.name || '').localeCompare(String(b.name || ''));
  }

  function getStudentClass(p) {
    if (!p) return '';
    return String(p.class_name || p.student_class || p.class || p.std || p.division || '').trim();
  }

  function getStudentPhoto(p) {
    if (!p) return '';
    return String(p.photo_url || p.photo || p.avatar_url || '').trim();
  }

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || 'Individual'
    ).trim() || 'Individual';
  }

  function isItemLocked(item) {
    return Boolean(item && (item.is_locked || item.locked));
  }

  async function restGet(endpoint) {
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    if (!baseUrl || !apiKey) return [];
    try {
      const res = await fetch(`${baseUrl}/rest/v1/${endpoint}`, {
        headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey }
      });
      return res.ok ? res.json() : [];
    } catch (_) {
      return [];
    }
  }

  async function safeDeleteWhereIn(table, col, values) {
    if (!values.length || typeof db === 'undefined') return;
    try {
      const { error } = await db.from(table).delete().in(col, values);
      if (error) {
        const msg = String(error.message || '');
        // Ignore if an optional table/column doesn't exist in this project
        if (/does not exist|Could not find the|relation .* does not exist/i.test(msg)) return;
        throw error;
      }
    } catch (err) {
      const msg = String((err && err.message) || '');
      if (/does not exist|Could not find the|relation .* does not exist/i.test(msg)) return;
      throw err;
    }
  }

  async function refreshAdminModules() {
    for (const fn of ['loadItems', 'loadParticipants', 'loadAllData', 'loadDashboard']) {
      if (typeof window[fn] === 'function') {
        try { await window[fn](); } catch (_) {}
      }
    }
  }

  // =========================================================
  // 1. STYLES
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('bdmStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'bdmStyles';
      style.textContent = `
        html body button.bdm-btn[type="button"],
        html body button.bdm-btn[type="submit"] {
          border: 1px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          padding: 7.5px 13px;
          border-radius: 11px;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          white-space: nowrap;
          transition: all 0.14s ease;
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
        }
        body.fest-dark button.bdm-btn[type="button"],
        body.fest-dark button.bdm-btn[type="submit"] {
          background-color: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }
        html body button.bdm-btn.danger-soft[type="button"] {
          border: 1.5px solid #fda4af !important;
          background-color: #fff1f2 !important;
          background-image: linear-gradient(135deg, #fff1f2, #ffe4e6) !important;
          color: #be123c !important;
          -webkit-text-fill-color: #be123c !important;
        }
        html body button.bdm-btn.danger-soft[type="button"]:hover {
          background-color: #ffe4e6 !important;
          border-color: #f43f5e !important;
          transform: translateY(-1px);
        }
        body.fest-dark button.bdm-btn.danger-soft[type="button"] {
          background-color: rgba(190, 18, 60, 0.24) !important;
          background-image: none !important;
          border-color: #fb7185 !important;
          color: #fecdd3 !important;
          -webkit-text-fill-color: #fecdd3 !important;
        }
        html body button.bdm-btn.danger-solid[type="button"] {
          border: none !important;
          background-color: #dc2626 !important;
          background-image: linear-gradient(135deg, #e11d48, #b91c1c) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          box-shadow: 0 6px 16px -5px rgba(220, 38, 38, 0.52);
        }
        html body button.bdm-btn.danger-solid[type="button"]:hover {
          filter: brightness(1.07);
        }
        html body button.bdm-btn.mini[type="button"] {
          padding: 5px 10px;
          font-size: 11.5px;
          border-radius: 9px;
        }
        html body button.bdm-btn:disabled {
          opacity: 0.45 !important;
          cursor: not-allowed !important;
          transform: none !important;
        }

        .bdm-fallback-bar {
          margin: 12px 0;
          padding: 12px 15px;
          border-radius: 15px;
          border: 1.5px dashed #fda4af;
          background: #fff1f2;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
        }
        body.fest-dark .bdm-fallback-bar {
          background: rgba(136, 19, 55, 0.22);
          border-color: rgba(244, 63, 94, 0.45);
          color: #fecdd3;
        }

        /* Modal */
        .bdm-backdrop {
          position: fixed;
          inset: 0;
          z-index: 10190;
          background: rgba(2, 6, 23, 0.80);
          backdrop-filter: blur(6px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 14px;
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
        }
        .bdm-modal {
          background: #ffffff;
          color: #0f172a;
          width: 100%;
          max-width: 980px;
          max-height: 92vh;
          display: flex;
          flex-direction: column;
          border-radius: 22px;
          overflow: hidden;
          box-shadow: 0 28px 68px rgba(0, 0, 0, 0.52);
        }
        body.fest-dark .bdm-modal {
          background: #0f172a;
          color: #f8fafc;
          border: 1px solid #334155;
        }
        .bdm-head {
          padding: 17px 22px 14px;
          border-bottom: 1px solid #fecdd3;
          background: linear-gradient(135deg, #fff1f2 0%, #ffffff 70%);
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 12px;
        }
        body.fest-dark .bdm-head {
          background: rgba(136, 19, 55, 0.24);
          border-color: #334155;
        }
        .bdm-body {
          padding: 15px 22px 18px;
          overflow-y: auto;
          flex: 1;
        }
        .bdm-foot {
          padding: 13px 22px;
          border-top: 1px solid #e2e8f0;
          background: #f8fafc;
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
        }
        body.fest-dark .bdm-foot {
          background: #0f172a;
          border-color: #1e293b;
        }

        .bdm-filters {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-bottom: 12px;
          padding: 11px 12px;
          border-radius: 14px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          align-items: center;
        }
        body.fest-dark .bdm-filters {
          background: rgba(30, 41, 59, 0.55);
          border-color: #334155;
        }
        .bdm-inp, .bdm-sel {
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 10px !important;
          padding: 7.5px 10px !important;
          font-size: 12.5px !important;
          font-weight: 700 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          outline: none;
          box-sizing: border-box;
          font-family: inherit;
        }
        .bdm-filters .bdm-inp { flex: 2 1 190px; min-width: 165px; }
        .bdm-filters .bdm-sel { flex: 1 1 130px; min-width: 120px; }
        body.fest-dark .bdm-inp, body.fest-dark .bdm-sel {
          background: #0f172a !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
        }

        .bdm-toolbar {
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          margin-bottom: 10px;
          font-size: 12px;
          font-weight: 700;
        }

        .bdm-table-wrap {
          max-height: 330px;
          overflow: auto;
          border: 1.5px solid #e2e8f0;
          border-radius: 14px;
        }
        body.fest-dark .bdm-table-wrap { border-color: #334155; }
        .bdm-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 12px;
        }
        .bdm-table th {
          position: sticky;
          top: 0;
          z-index: 2;
          background: #f1f5f9 !important;
          padding: 9px 10px !important;
          text-align: left;
          font-size: 10.5px;
          font-weight: 800;
          text-transform: uppercase;
          border-bottom: 1.5px solid #e2e8f0 !important;
          white-space: nowrap;
        }
        .bdm-table th.num, .bdm-table td.num { text-align: center; }
        .bdm-table td {
          padding: 8px 10px !important;
          border-bottom: 1px solid #f1f5f9 !important;
          vertical-align: middle;
        }
        .bdm-table tbody tr.bdm-sel-row {
          background: rgba(254, 226, 226, 0.55) !important;
        }
        body.fest-dark .bdm-table th { background: #1e293b !important; border-color: #334155 !important; }
        body.fest-dark .bdm-table td { border-color: rgba(51, 65, 85, 0.5) !important; }
        body.fest-dark .bdm-table tbody tr.bdm-sel-row { background: rgba(185, 28, 28, 0.24) !important; }

        .bdm-badge {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 10.5px;
          font-weight: 800;
          white-space: nowrap;
        }
        .bdm-b-red { background: #fee2e2; color: #b91c1c; }
        .bdm-b-amber { background: #fef3c7; color: #92400e; }
        .bdm-b-green { background: #dcfce7; color: #166534; }
        .bdm-b-blue { background: #dbeafe; color: #1d4ed8; }
        .bdm-b-purple { background: #f3e8ff; color: #6b21a8; }
        .bdm-b-slate { background: #f1f5f9; color: #475569; }
        body.fest-dark .bdm-b-slate { background: #1e293b; color: #cbd5e1; }

        .bdm-confirm-box {
          margin-top: 12px;
          padding: 13px 15px;
          border-radius: 14px;
          border: 1.5px solid #f43f5e;
          background: #fff1f2;
        }
        body.fest-dark .bdm-confirm-box {
          background: rgba(136, 19, 55, 0.28);
          border-color: #fb7185;
        }

        .bdm-prog-track {
          width: 100%;
          height: 8px;
          border-radius: 999px;
          background: #e2e8f0;
          overflow: hidden;
          margin-top: 8px;
        }
        .bdm-prog-fill {
          height: 100%;
          width: 0%;
          background: linear-gradient(90deg, #e11d48, #f97316);
          transition: width 0.2s ease;
        }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 2. MOUNT BULK DELETE BUTTONS IN 4. ITEMS & 5. PARTICIPANTS
  // =========================================================
  function mountItemsBulkDeleteButton() {
    const secItems = document.getElementById('section-items');
    if (!secItems) return;

    const biActions = secItems.querySelector('#biPanelBox .bi-actions');
    if (biActions) {
      document.getElementById('bdmItemsFallbackBar')?.remove();
      if (!document.getElementById('bdmOpenItemsBtn')) {
        const btn = document.createElement('button');
        btn.id = 'bdmOpenItemsBtn';
        btn.type = 'button';
        btn.className = 'bdm-btn danger-soft';
        btn.textContent = '🗑️ Bulk Delete Items';
        btn.onclick = openBulkDeleteItemsModal;
        biActions.appendChild(btn);
      }
      return;
    }

    // Fallback bar if bulk-items.js panel isn't mounted yet
    if (!document.getElementById('bdmOpenItemsBtn') && !document.getElementById('bdmItemsFallbackBar')) {
      const bar = document.createElement('div');
      bar.id = 'bdmItemsFallbackBar';
      bar.className = 'bdm-fallback-bar';
      bar.innerHTML = `
        <div style="font-size:13px;font-weight:800;">🗑️ Bulk Delete ${wingIcon} ${activeWing} Programs</div>
        <button type="button" id="bdmOpenItemsBtn" class="bdm-btn danger-soft">🗑️ Bulk Delete Items</button>
      `;
      const form = secItems.querySelector('form');
      if (form && form.parentNode === secItems) form.insertAdjacentElement('afterend', bar);
      else secItems.insertBefore(bar, secItems.firstChild);
      bar.querySelector('#bdmOpenItemsBtn').onclick = openBulkDeleteItemsModal;
    }
  }

  function mountParticipantsBulkDeleteButton() {
    const secParts = document.getElementById('section-participants');
    if (!secParts) return;

    const phBulkPhotoBtn = secParts.querySelector('#phOpenBulkPhotoBtn');
    if (phBulkPhotoBtn && phBulkPhotoBtn.parentElement) {
      document.getElementById('bdmPartsFallbackBar')?.remove();
      if (!document.getElementById('bdmOpenPartsBtn')) {
        const btn = document.createElement('button');
        btn.id = 'bdmOpenPartsBtn';
        btn.type = 'button';
        btn.className = 'bdm-btn danger-soft';
        btn.textContent = '🗑️ Bulk Delete Students';
        btn.onclick = openBulkDeleteParticipantsModal;
        phBulkPhotoBtn.insertAdjacentElement('afterend', btn);
      }
      return;
    }

    // Fallback bar if participants-hub.js hasn't rendered yet
    if (!document.getElementById('bdmOpenPartsBtn') && !document.getElementById('bdmPartsFallbackBar')) {
      const bar = document.createElement('div');
      bar.id = 'bdmPartsFallbackBar';
      bar.className = 'bdm-fallback-bar';
      bar.innerHTML = `
        <div style="font-size:13px;font-weight:800;">🗑️ Bulk Delete Participants (Filter by Team, Category, Class)</div>
        <button type="button" id="bdmOpenPartsBtn" class="bdm-btn danger-soft">🗑️ Bulk Delete Students</button>
      `;
      const form = secParts.querySelector('form');
      if (form && form.parentNode === secParts) form.insertAdjacentElement('afterend', bar);
      else secParts.insertBefore(bar, secParts.firstChild);
      bar.querySelector('#bdmOpenPartsBtn').onclick = openBulkDeleteParticipantsModal;
    }
  }

  // =========================================================
  // 3. MODAL A — BULK DELETE ITEMS (4. ITEMS)
  // =========================================================
  async function openBulkDeleteItemsModal() {
    document.getElementById('bdmModalWrap')?.remove();

    const wrap = document.createElement('div');
    wrap.id = 'bdmModalWrap';
    wrap.className = 'bdm-backdrop';
    wrap.innerHTML = `
      <div class="bdm-modal">
        <div class="bdm-head">
          <div>
            <h3 style="margin:0;font-size:18.5px;font-weight:900;color:#be123c;">🗑️ Bulk Delete ${wingIcon} ${activeWing} Programs</h3>
            <p style="margin:3px 0 0;font-size:12px;opacity:0.78;">
              Filter &amp; select programs to delete in bulk — only <strong>${activeWing}</strong> programs are affected (${isSports ? 'Arts' : 'Sports'} programs remain untouched).
            </p>
          </div>
          <button type="button" id="bdmCloseX" style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>
        <div id="bdmBody" class="bdm-body" style="text-align:center;padding:38px 20px;">
          <div style="font-size:26px;margin-bottom:6px;">⏳</div>
          <div style="font-weight:800;">Loading ${activeWing} programs...</div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', e => { if (e.target === wrap && !wrap.dataset.busy) wrap.remove(); });
    document.getElementById('bdmCloseX').onclick = () => { if (!wrap.dataset.busy) wrap.remove(); };

    const [items, cats, regs, results, scheds] = await Promise.all([
      restGet(`items?select=*&wing=eq.${activeWing}&order=name.asc`),
      restGet('categories?select=*&order=name.asc'),
      restGet(`registrations?select=id,item_id&wing=eq.${activeWing}`),
      restGet(`results?select=id,item_id&wing=eq.${activeWing}`),
      restGet(`stage_schedules?select=id,item_id&wing=eq.${activeWing}`)
    ]);

    const catsById = {};
    (cats || []).forEach(c => { catsById[String(c.id)] = c; });

    const regCountByItem = {};
    (regs || []).forEach(r => {
      const k = String(r.item_id || '');
      if (k) regCountByItem[k] = (regCountByItem[k] || 0) + 1;
    });

    const resCountByItem = {};
    (results || []).forEach(r => {
      const k = String(r.item_id || '');
      if (k) resCountByItem[k] = (resCountByItem[k] || 0) + 1;
    });

    const schedCountByItem = {};
    (scheds || []).forEach(s => {
      const k = String(s.item_id || '');
      if (k) schedCountByItem[k] = (schedCountByItem[k] || 0) + 1;
    });

    const enriched = (items || []).map(it => {
      const k = String(it.id);
      return {
        rawId: it.id,
        idStr: k,
        item: it,
        cat: catsById[String(it.category_id)] || null,
        type: getItemType(it),
        stageType: it.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage',
        locked: isItemLocked(it),
        regCnt: regCountByItem[k] || 0,
        resCnt: resCountByItem[k] || 0,
        schedCnt: schedCountByItem[k] || 0
      };
    });

    const byIdStr = {};
    enriched.forEach(e => { byIdStr[e.idStr] = e; });

    const flt = { search: '', cat: '', type: '', stage: '', usage: 'all' };
    const selectedIds = new Set();
    let cascadeLinked = true;
    let confirmStep = false;

    const modalEl = wrap.querySelector('.bdm-modal');
    modalEl.innerHTML = `
      <div class="bdm-head">
        <div>
          <h3 style="margin:0;font-size:18.5px;font-weight:900;color:#be123c;">🗑️ Bulk Delete ${wingIcon} ${activeWing} Programs (${enriched.length})</h3>
          <p style="margin:3px 0 0;font-size:12px;opacity:0.78;">
            Filter &amp; tick the ${activeWing} programs you want to remove — ${isSports ? 'Arts' : 'Sports'} programs remain untouched.
          </p>
        </div>
        <button type="button" id="bdmCloseX" style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
      </div>

      <div class="bdm-body">
        <div class="bdm-filters">
          <input id="bdmSearch" class="bdm-inp" type="text" placeholder="🔍 Search code or program name..." />
          <select id="bdmCat" class="bdm-sel">
            <option value="">🏷️ All Categories</option>
            ${(cats || []).map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
          </select>
          <select id="bdmType" class="bdm-sel">
            <option value="">All Types</option>
            <option value="Individual">Individual</option>
            <option value="Group">Group</option>
            <option value="General">General</option>
            <option value="Kulliyya">Kulliyya</option>
          </select>
          ${!isSports ? `
            <select id="bdmStage" class="bdm-sel">
              <option value="">Stage &amp; Non-Stage</option>
              <option value="Stage">🎭 Stage</option>
              <option value="Non-Stage">✍️ Non-Stage</option>
            </select>
          ` : ''}
          <select id="bdmUsage" class="bdm-sel">
            <option value="all">All Programs</option>
            <option value="empty">✅ Empty Only (0 Regs &amp; 0 Results)</option>
            <option value="linked">⚠️ Has Regs / Results</option>
            <option value="unlocked">🔓 Unlocked Only</option>
          </select>
        </div>

        <div class="bdm-toolbar">
          <div id="bdmCountLine"></div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            <button type="button" id="bdmSelFiltered" class="bdm-btn mini">☑️ Select Filtered</button>
            <button type="button" id="bdmSelEmpty" class="bdm-btn mini">🧹 Select Empty Only</button>
            <button type="button" id="bdmClearSel" class="bdm-btn mini">⬜ Unselect All</button>
          </div>
        </div>

        <div class="bdm-table-wrap">
          <table class="bdm-table">
            <thead>
              <tr>
                <th class="num" style="width:38px;"><input id="bdmMasterChk" type="checkbox" style="width:15px;height:15px;accent-color:#dc2626;" /></th>
                <th>Code</th>
                <th>Program Name</th>
                <th>Category</th>
                <th>Type / Stage</th>
                <th class="num">Regs</th>
                <th class="num">Results</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody id="bdmTbody"></tbody>
          </table>
        </div>

        <div id="bdmConfirmArea" style="display:none;"></div>
      </div>

      <div class="bdm-foot">
        <label style="display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:700;cursor:pointer;">
          <input id="bdmCascadeChk" type="checkbox" checked style="width:15px;height:15px;accent-color:#dc2626;" />
          Also delete linked Registrations, Results &amp; Schedules
        </label>
        <div style="display:flex;gap:8px;align-items:center;">
          <button type="button" id="bdmCancelBtn" class="bdm-btn">Cancel</button>
          <button type="button" id="bdmDeleteTriggerBtn" class="bdm-btn danger-solid" disabled>🗑️ Delete Selected (0)</button>
        </div>
      </div>
    `;

    const closeModal = () => { if (!wrap.dataset.busy) wrap.remove(); };
    modalEl.querySelector('#bdmCloseX').onclick = closeModal;
    modalEl.querySelector('#bdmCancelBtn').onclick = closeModal;

    const masterChk = modalEl.querySelector('#bdmMasterChk');
    const tbody = modalEl.querySelector('#bdmTbody');
    const countLine = modalEl.querySelector('#bdmCountLine');
    const delTriggerBtn = modalEl.querySelector('#bdmDeleteTriggerBtn');
    const confirmArea = modalEl.querySelector('#bdmConfirmArea');

    function getFiltered() {
      const q = flt.search.trim().toLowerCase();
      return enriched.filter(e => {
        if (flt.cat && String(e.item.category_id) !== flt.cat) return false;
        if (flt.type && e.type.toLowerCase() !== flt.type.toLowerCase()) return false;
        if (!isSports && flt.stage && e.stageType !== flt.stage) return false;
        if (flt.usage === 'empty' && (e.regCnt > 0 || e.resCnt > 0)) return false;
        if (flt.usage === 'linked' && e.regCnt === 0 && e.resCnt === 0) return false;
        if (flt.usage === 'unlocked' && e.locked) return false;
        if (q) {
          const hay = `${e.item.item_code || ''} ${e.item.name} ${e.cat ? e.cat.name : ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    function renderRowsOnly() {
      const list = getFiltered();
      const selCount = selectedIds.size;
      const allFilteredSelected = list.length > 0 && list.every(e => selectedIds.has(e.idStr));
      masterChk.checked = allFilteredSelected;

      let linkedRegs = 0;
      let linkedRes = 0;
      let lockedSel = 0;
      selectedIds.forEach(id => {
        const e = byIdStr[id];
        if (!e) return;
        linkedRegs += e.regCnt;
        linkedRes += e.resCnt;
        if (e.locked) lockedSel++;
      });

      countLine.innerHTML = `
        Showing <strong>${list.length}</strong> / ${enriched.length} •
        Selected: <strong style="color:#dc2626;">${selCount}</strong>
        ${(linkedRegs > 0 || linkedRes > 0) ? ` <span class="bdm-badge bdm-b-amber">⚠️ ${linkedRegs} Regs, ${linkedRes} Results linked</span>` : ''}
        ${lockedSel > 0 ? ` <span class="bdm-badge bdm-b-red">🔒 ${lockedSel} Locked</span>` : ''}
      `;

      tbody.innerHTML = list.length === 0
        ? `<tr><td colspan="8" style="text-align:center;padding:28px;opacity:0.7;">No ${activeWing} programs match the filter.</td></tr>`
        : list.map(e => {
            const isSel = selectedIds.has(e.idStr);
            const hasLinks = e.regCnt > 0 || e.resCnt > 0;
            return `
              <tr class="${isSel ? 'bdm-sel-row' : ''}">
                <td class="num">
                  <input type="checkbox" data-bdm-row="${esc(e.idStr)}" ${isSel ? 'checked' : ''} style="width:15px;height:15px;accent-color:#dc2626;" />
                </td>
                <td style="font-family:ui-monospace,monospace;font-weight:800;">${esc(e.item.item_code || '—')}</td>
                <td style="font-weight:800;">${esc(e.item.name)}</td>
                <td><span class="bdm-badge bdm-b-slate">${esc(e.cat ? e.cat.name : '—')}</span></td>
                <td>
                  <span class="bdm-badge bdm-b-purple">${esc(e.type)}</span>
                  ${!isSports ? `<span class="bdm-badge ${e.stageType === 'Non-Stage' ? 'bdm-b-amber' : 'bdm-b-blue'}" style="margin-left:3px;">${esc(e.stageType)}</span>` : ''}
                </td>
                <td class="num" style="font-weight:800;">${e.regCnt}</td>
                <td class="num" style="font-weight:800;color:${e.resCnt > 0 ? '#dc2626' : 'inherit'};">${e.resCnt}</td>
                <td>
                  ${e.locked
                    ? '<span class="bdm-badge bdm-b-red">🔒 Locked</span>'
                    : (hasLinks ? '<span class="bdm-badge bdm-b-amber">⚠️ Has Data</span>' : '<span class="bdm-badge bdm-b-green">✅ Empty</span>')
                  }
                </td>
              </tr>
            `;
          }).join('');

      tbody.querySelectorAll('[data-bdm-row]').forEach(chk => {
        chk.onchange = () => {
          if (chk.checked) selectedIds.add(chk.dataset.bdmRow);
          else selectedIds.delete(chk.dataset.bdmRow);
          confirmStep = false;
          confirmArea.style.display = 'none';
          renderRowsOnly();
        };
      });

      delTriggerBtn.disabled = selCount === 0;
      delTriggerBtn.textContent = selCount > 0 ? `🗑️ Delete Selected (${selCount})` : '🗑️ Delete Selected (0)';
    }

    modalEl.querySelector('#bdmSearch').oninput = e => { flt.search = e.target.value; renderRowsOnly(); };
    modalEl.querySelector('#bdmCat').onchange = e => { flt.cat = e.target.value; renderRowsOnly(); };
    modalEl.querySelector('#bdmType').onchange = e => { flt.type = e.target.value; renderRowsOnly(); };
    modalEl.querySelector('#bdmStage')?.addEventListener('change', e => { flt.stage = e.target.value; renderRowsOnly(); });
    modalEl.querySelector('#bdmUsage').onchange = e => { flt.usage = e.target.value; renderRowsOnly(); };
    modalEl.querySelector('#bdmCascadeChk').onchange = e => { cascadeLinked = e.target.checked; };

    masterChk.onchange = () => {
      const list = getFiltered();
      if (masterChk.checked) list.forEach(e => selectedIds.add(e.idStr));
      else list.forEach(e => selectedIds.delete(e.idStr));
      confirmStep = false;
      confirmArea.style.display = 'none';
      renderRowsOnly();
    };

    modalEl.querySelector('#bdmSelFiltered').onclick = () => {
      getFiltered().forEach(e => selectedIds.add(e.idStr));
      confirmStep = false;
      confirmArea.style.display = 'none';
      renderRowsOnly();
    };
    modalEl.querySelector('#bdmSelEmpty').onclick = () => {
      selectedIds.clear();
      getFiltered().forEach(e => {
        if (e.regCnt === 0 && e.resCnt === 0 && !e.locked) selectedIds.add(e.idStr);
      });
      confirmStep = false;
      confirmArea.style.display = 'none';
      renderRowsOnly();
    };
    modalEl.querySelector('#bdmClearSel').onclick = () => {
      selectedIds.clear();
      confirmStep = false;
      confirmArea.style.display = 'none';
      renderRowsOnly();
    };

    async function executeItemsBulkDelete() {
      const targetIds = Array.from(selectedIds).map(id => byIdStr[id]?.rawId).filter(v => v !== undefined);
      if (!targetIds.length) return;

      wrap.dataset.busy = '1';
      delTriggerBtn.disabled = true;
      confirmArea.style.display = 'block';
      confirmArea.innerHTML = `
        <div class="bdm-confirm-box">
          <div id="bdmProgText" style="font-size:13px;font-weight:900;color:#be123c;">Deleting 0 / ${targetIds.length} programs...</div>
          <div class="bdm-prog-track"><div id="bdmProgFill" class="bdm-prog-fill"></div></div>
        </div>
      `;

      const progText = document.getElementById('bdmProgText');
      const progFill = document.getElementById('bdmProgFill');

      const chunkSize = 35;
      let deleted = 0;

      try {
        for (let i = 0; i < targetIds.length; i += chunkSize) {
          const chunk = targetIds.slice(i, i + chunkSize);
          if (cascadeLinked) {
            await safeDeleteWhereIn('results', 'item_id', chunk);
            await safeDeleteWhereIn('registrations', 'item_id', chunk);
            await safeDeleteWhereIn('stage_schedules', 'item_id', chunk);
          }
          const { error } = await db.from('items').delete().in('id', chunk);
          if (error) throw error;

          deleted += chunk.length;
          const pct = Math.round((deleted / targetIds.length) * 100);
          if (progText) progText.textContent = `Deleting ${deleted} / ${targetIds.length} programs... (${pct}%)`;
          if (progFill) progFill.style.width = `${pct}%`;
        }

        delete wrap.dataset.busy;
        wrap.remove();
        notify(`✅ Successfully deleted ${deleted} ${activeWing} program${deleted > 1 ? 's' : ''}!`);
        await refreshAdminModules();
      } catch (err) {
        delete wrap.dataset.busy;
        notify('Bulk delete failed: ' + err.message, true);
        confirmArea.innerHTML = `
          <div class="bdm-confirm-box" style="color:#b91c1c;font-size:12.5px;font-weight:800;">
            ❌ Error after deleting ${deleted} item(s): ${esc(err.message)}
          </div>
        `;
        delTriggerBtn.disabled = false;
      }
    }

    delTriggerBtn.onclick = () => {
      const selCount = selectedIds.size;
      if (!selCount) return;

      let linkedRegs = 0, linkedRes = 0;
      selectedIds.forEach(id => {
        const e = byIdStr[id];
        if (e) { linkedRegs += e.regCnt; linkedRes += e.resCnt; }
      });

      const needsTypedDelete = selCount > 10 || linkedRegs > 0 || linkedRes > 0;
      if (!needsTypedDelete) {
        if (confirm(`Permanently delete ${selCount} selected ${activeWing} program${selCount > 1 ? 's' : ''}?`)) {
          executeItemsBulkDelete();
        }
        return;
      }

      confirmStep = true;
      confirmArea.style.display = 'block';
      confirmArea.innerHTML = `
        <div class="bdm-confirm-box">
          <div style="font-size:13.5px;font-weight:900;color:#be123c;margin-bottom:5px;">
            ⚠️ Confirm Permanent Bulk Delete of ${selCount} ${activeWing} Program${selCount > 1 ? 's' : ''}
          </div>
          <div style="font-size:12px;margin-bottom:10px;line-height:1.45;">
            ${(linkedRegs > 0 || linkedRes > 0)
              ? `This will also permanently remove <strong>${linkedRegs} registration(s)</strong> and <strong>${linkedRes} result(s)</strong> attached to these programs.`
              : `This action cannot be undone.`
            } Type <strong>DELETE</strong> below to proceed:
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <input id="bdmConfirmTxt" class="bdm-inp" type="text" placeholder="Type DELETE here..." style="max-width:210px;" />
            <button type="button" id="bdmFinalConfirmBtn" class="bdm-btn danger-solid" disabled>🔥 Confirm &amp; Delete Now</button>
          </div>
        </div>
      `;

      const cInp = document.getElementById('bdmConfirmTxt');
      const fBtn = document.getElementById('bdmFinalConfirmBtn');
      cInp.focus();
      cInp.oninput = () => {
        fBtn.disabled = cInp.value.trim().toUpperCase() !== 'DELETE';
      };
      fBtn.onclick = executeItemsBulkDelete;
    };

    renderRowsOnly();
  }

  // =========================================================
  // 4. MODAL B — BULK DELETE PARTICIPANTS (5. PARTICIPANTS)
  // =========================================================
  async function openBulkDeleteParticipantsModal() {
    document.getElementById('bdmModalWrap')?.remove();

    const wrap = document.createElement('div');
    wrap.id = 'bdmModalWrap';
    wrap.className = 'bdm-backdrop';
    wrap.innerHTML = `
      <div class="bdm-modal">
        <div class="bdm-head">
          <div>
            <h3 style="margin:0;font-size:18.5px;font-weight:900;color:#be123c;">🗑️ Bulk Delete Participants</h3>
            <p style="margin:3px 0 0;font-size:12px;opacity:0.78;">
              Filter students by Team, Category, Class, or Usage and delete selected students in bulk.
            </p>
          </div>
          <button type="button" id="bdmCloseX" style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>
        <div class="bdm-body" style="text-align:center;padding:38px 20px;">
          <div style="font-size:26px;margin-bottom:6px;">⏳</div>
          <div style="font-weight:800;">Loading participants...</div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', e => { if (e.target === wrap && !wrap.dataset.busy) wrap.remove(); });
    document.getElementById('bdmCloseX').onclick = () => { if (!wrap.dataset.busy) wrap.remove(); };

    const [parts, teams, cats, regs, results] = await Promise.all([
      restGet('participants?select=*'),
      restGet('teams?select=*&order=name.asc'),
      restGet('categories?select=*&order=name.asc'),
      restGet('registrations?select=id,participant_id'),
      restGet('results?select=id,participant_id')
    ]);

    const teamsById = {};
    (teams || []).forEach(t => { teamsById[String(t.id)] = t; });
    const catsById = {};
    (cats || []).forEach(c => { catsById[String(c.id)] = c; });

    const regCountByPart = {};
    (regs || []).forEach(r => {
      const k = String(r.participant_id || '');
      if (k) regCountByPart[k] = (regCountByPart[k] || 0) + 1;
    });

    const resCountByPart = {};
    (results || []).forEach(r => {
      const k = String(r.participant_id || '');
      if (k) resCountByPart[k] = (resCountByPart[k] || 0) + 1;
    });

    const classSet = new Set();
    const enriched = (parts || [])
      .slice()
      .sort(compareAdm)
      .map(p => {
        const k = String(p.id);
        const cls = getStudentClass(p);
        if (cls) classSet.add(cls);
        return {
          rawId: p.id,
          idStr: k,
          p,
          adm: getAdmNo(p),
          team: teamsById[String(p.team_id)] || null,
          cat: catsById[String(p.category_id)] || null,
          cls,
          hasPhoto: Boolean(getStudentPhoto(p)),
          regCnt: regCountByPart[k] || 0,
          resCnt: resCountByPart[k] || 0
        };
      });

    const classes = Array.from(classSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const byIdStr = {};
    enriched.forEach(e => { byIdStr[e.idStr] = e; });

    const flt = { search: '', team: '', cat: '', cls: '', usage: 'all' };
    const selectedIds = new Set();
    let cascadeLinked = true;

    const modalEl = wrap.querySelector('.bdm-modal');
    modalEl.innerHTML = `
      <div class="bdm-head">
        <div>
          <h3 style="margin:0;font-size:18.5px;font-weight:900;color:#be123c;">🗑️ Bulk Delete Participants (${enriched.length})</h3>
          <p style="margin:3px 0 0;font-size:12px;opacity:0.78;">
            Filter by Team, Category, Class, or Admission No. and delete multiple students safely in one click.
          </p>
        </div>
        <button type="button" id="bdmCloseX" style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
      </div>

      <div class="bdm-body">
        <div class="bdm-filters">
          <input id="bdmSearch" class="bdm-inp" type="text" placeholder="🔍 Search Adm No., Student Name, Class..." />
          <select id="bdmTeam" class="bdm-sel">
            <option value="">🚩 All Teams</option>
            ${(teams || []).map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}
          </select>
          <select id="bdmCat" class="bdm-sel">
            <option value="">🏷️ All Categories</option>
            ${(cats || []).map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
          </select>
          <select id="bdmCls" class="bdm-sel">
            <option value="">🏫 All Classes (${classes.length})</option>
            ${classes.map(cl => `<option value="${esc(cl)}">${esc(cl)}</option>`).join('')}
          </select>
          <select id="bdmUsage" class="bdm-sel">
            <option value="all">All Students</option>
            <option value="unused">✅ Unused Only (0 Regs &amp; 0 Results)</option>
            <option value="linked">⚠️ Has Regs / Results</option>
            <option value="no_photo">❌ No Photo</option>
          </select>
        </div>

        <div class="bdm-toolbar">
          <div id="bdmCountLine"></div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            <button type="button" id="bdmSelFiltered" class="bdm-btn mini">☑️ Select Filtered</button>
            <button type="button" id="bdmSelUnused" class="bdm-btn mini">🧹 Select Unused Only</button>
            <button type="button" id="bdmClearSel" class="bdm-btn mini">⬜ Unselect All</button>
          </div>
        </div>

        <div class="bdm-table-wrap">
          <table class="bdm-table">
            <thead>
              <tr>
                <th class="num" style="width:38px;"><input id="bdmMasterChk" type="checkbox" style="width:15px;height:15px;accent-color:#dc2626;" /></th>
                <th>Adm No</th>
                <th>Student Name</th>
                <th>Team</th>
                <th>Category</th>
                <th>Class</th>
                <th class="num">Regs</th>
                <th class="num">Results</th>
              </tr>
            </thead>
            <tbody id="bdmTbody"></tbody>
          </table>
        </div>

        <div id="bdmConfirmArea" style="display:none;"></div>
      </div>

      <div class="bdm-foot">
        <label style="display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:700;cursor:pointer;">
          <input id="bdmCascadeChk" type="checkbox" checked style="width:15px;height:15px;accent-color:#dc2626;" />
          Also delete linked Registrations, Results &amp; Adjustments
        </label>
        <div style="display:flex;gap:8px;align-items:center;">
          <button type="button" id="bdmCancelBtn" class="bdm-btn">Cancel</button>
          <button type="button" id="bdmDeleteTriggerBtn" class="bdm-btn danger-solid" disabled>🗑️ Delete Selected (0)</button>
        </div>
      </div>
    `;

    const closeModal = () => { if (!wrap.dataset.busy) wrap.remove(); };
    modalEl.querySelector('#bdmCloseX').onclick = closeModal;
    modalEl.querySelector('#bdmCancelBtn').onclick = closeModal;

    const masterChk = modalEl.querySelector('#bdmMasterChk');
    const tbody = modalEl.querySelector('#bdmTbody');
    const countLine = modalEl.querySelector('#bdmCountLine');
    const delTriggerBtn = modalEl.querySelector('#bdmDeleteTriggerBtn');
    const confirmArea = modalEl.querySelector('#bdmConfirmArea');

    function getFiltered() {
      const q = flt.search.trim().toLowerCase();
      return enriched.filter(e => {
        if (flt.team && String(e.p.team_id) !== flt.team) return false;
        if (flt.cat && String(e.p.category_id) !== flt.cat) return false;
        if (flt.cls && e.cls !== flt.cls) return false;
        if (flt.usage === 'unused' && (e.regCnt > 0 || e.resCnt > 0)) return false;
        if (flt.usage === 'linked' && e.regCnt === 0 && e.resCnt === 0) return false;
        if (flt.usage === 'no_photo' && e.hasPhoto) return false;
        if (q) {
          const hay = `${e.adm} ${e.p.name || ''} ${e.team ? e.team.name : ''} ${e.cat ? e.cat.name : ''} ${e.cls}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    function renderRowsOnly() {
      const list = getFiltered();
      const selCount = selectedIds.size;
      masterChk.checked = list.length > 0 && list.every(e => selectedIds.has(e.idStr));

      let linkedRegs = 0, linkedRes = 0;
      selectedIds.forEach(id => {
        const e = byIdStr[id];
        if (e) { linkedRegs += e.regCnt; linkedRes += e.resCnt; }
      });

      countLine.innerHTML = `
        Showing <strong>${list.length}</strong> / ${enriched.length} •
        Selected: <strong style="color:#dc2626;">${selCount}</strong>
        ${(linkedRegs > 0 || linkedRes > 0) ? ` <span class="bdm-badge bdm-b-amber">⚠️ ${linkedRegs} Regs, ${linkedRes} Results linked</span>` : ''}
      `;

      tbody.innerHTML = list.length === 0
        ? `<tr><td colspan="8" style="text-align:center;padding:28px;opacity:0.7;">No participants match the filter.</td></tr>`
        : list.map(e => {
            const isSel = selectedIds.has(e.idStr);
            return `
              <tr class="${isSel ? 'bdm-sel-row' : ''}">
                <td class="num">
                  <input type="checkbox" data-bdm-row="${esc(e.idStr)}" ${isSel ? 'checked' : ''} style="width:15px;height:15px;accent-color:#dc2626;" />
                </td>
                <td style="font-family:ui-monospace,monospace;font-weight:800;">#${esc(e.adm || '—')}</td>
                <td style="font-weight:800;">${esc(e.p.name || '—')}</td>
                <td style="font-weight:700;">${esc(e.team ? e.team.name : '—')}</td>
                <td><span class="bdm-badge bdm-b-slate">${esc(e.cat ? e.cat.name : '—')}</span></td>
                <td>${e.cls ? `<span class="bdm-badge bdm-b-blue">${esc(e.cls)}</span>` : '—'}</td>
                <td class="num" style="font-weight:800;">${e.regCnt}</td>
                <td class="num" style="font-weight:800;color:${e.resCnt > 0 ? '#dc2626' : 'inherit'};">${e.resCnt}</td>
              </tr>
            `;
          }).join('');

      tbody.querySelectorAll('[data-bdm-row]').forEach(chk => {
        chk.onchange = () => {
          if (chk.checked) selectedIds.add(chk.dataset.bdmRow);
          else selectedIds.delete(chk.dataset.bdmRow);
          confirmArea.style.display = 'none';
          renderRowsOnly();
        };
      });

      delTriggerBtn.disabled = selCount === 0;
      delTriggerBtn.textContent = selCount > 0 ? `🗑️ Delete Selected (${selCount})` : '🗑️ Delete Selected (0)';
    }

    modalEl.querySelector('#bdmSearch').oninput = e => { flt.search = e.target.value; renderRowsOnly(); };
    modalEl.querySelector('#bdmTeam').onchange = e => { flt.team = e.target.value; renderRowsOnly(); };
    modalEl.querySelector('#bdmCat').onchange = e => { flt.cat = e.target.value; renderRowsOnly(); };
    modalEl.querySelector('#bdmCls').onchange = e => { flt.cls = e.target.value; renderRowsOnly(); };
    modalEl.querySelector('#bdmUsage').onchange = e => { flt.usage = e.target.value; renderRowsOnly(); };
    modalEl.querySelector('#bdmCascadeChk').onchange = e => { cascadeLinked = e.target.checked; };

    masterChk.onchange = () => {
      const list = getFiltered();
      if (masterChk.checked) list.forEach(e => selectedIds.add(e.idStr));
      else list.forEach(e => selectedIds.delete(e.idStr));
      confirmArea.style.display = 'none';
      renderRowsOnly();
    };

    modalEl.querySelector('#bdmSelFiltered').onclick = () => {
      getFiltered().forEach(e => selectedIds.add(e.idStr));
      confirmArea.style.display = 'none';
      renderRowsOnly();
    };
    modalEl.querySelector('#bdmSelUnused').onclick = () => {
      selectedIds.clear();
      getFiltered().forEach(e => {
        if (e.regCnt === 0 && e.resCnt === 0) selectedIds.add(e.idStr);
      });
      confirmArea.style.display = 'none';
      renderRowsOnly();
    };
    modalEl.querySelector('#bdmClearSel').onclick = () => {
      selectedIds.clear();
      confirmArea.style.display = 'none';
      renderRowsOnly();
    };

    async function executeParticipantsBulkDelete() {
      const targetIds = Array.from(selectedIds).map(id => byIdStr[id]?.rawId).filter(v => v !== undefined);
      if (!targetIds.length) return;

      wrap.dataset.busy = '1';
      delTriggerBtn.disabled = true;
      confirmArea.style.display = 'block';
      confirmArea.innerHTML = `
        <div class="bdm-confirm-box">
          <div id="bdmProgText" style="font-size:13px;font-weight:900;color:#be123c;">Deleting 0 / ${targetIds.length} students...</div>
          <div class="bdm-prog-track"><div id="bdmProgFill" class="bdm-prog-fill"></div></div>
        </div>
      `;

      const progText = document.getElementById('bdmProgText');
      const progFill = document.getElementById('bdmProgFill');

      const chunkSize = 35;
      let deleted = 0;

      try {
        for (let i = 0; i < targetIds.length; i += chunkSize) {
          const chunk = targetIds.slice(i, i + chunkSize);
          if (cascadeLinked) {
            await safeDeleteWhereIn('results', 'participant_id', chunk);
            await safeDeleteWhereIn('registrations', 'participant_id', chunk);
            await safeDeleteWhereIn('point_adjustments', 'participant_id', chunk);
          }
          const { error } = await db.from('participants').delete().in('id', chunk);
          if (error) throw error;

          deleted += chunk.length;
          const pct = Math.round((deleted / targetIds.length) * 100);
          if (progText) progText.textContent = `Deleting ${deleted} / ${targetIds.length} students... (${pct}%)`;
          if (progFill) progFill.style.width = `${pct}%`;
        }

        delete wrap.dataset.busy;
        wrap.remove();
        notify(`✅ Successfully deleted ${deleted} participant${deleted > 1 ? 's' : ''}!`);
        await refreshAdminModules();
      } catch (err) {
        delete wrap.dataset.busy;
        notify('Bulk delete failed: ' + err.message, true);
        confirmArea.innerHTML = `
          <div class="bdm-confirm-box" style="color:#b91c1c;font-size:12.5px;font-weight:800;">
            ❌ Error after deleting ${deleted} student(s): ${esc(err.message)}
          </div>
        `;
        delTriggerBtn.disabled = false;
      }
    }

    delTriggerBtn.onclick = () => {
      const selCount = selectedIds.size;
      if (!selCount) return;

      let linkedRegs = 0, linkedRes = 0;
      selectedIds.forEach(id => {
        const e = byIdStr[id];
        if (e) { linkedRegs += e.regCnt; linkedRes += e.resCnt; }
      });

      const needsTypedDelete = selCount > 10 || linkedRegs > 0 || linkedRes > 0;
      if (!needsTypedDelete) {
        if (confirm(`Permanently delete ${selCount} selected participant${selCount > 1 ? 's' : ''}?`)) {
          executeParticipantsBulkDelete();
        }
        return;
      }

      confirmArea.style.display = 'block';
      confirmArea.innerHTML = `
        <div class="bdm-confirm-box">
          <div style="font-size:13.5px;font-weight:900;color:#be123c;margin-bottom:5px;">
            ⚠️ Confirm Permanent Bulk Delete of ${selCount} Participant${selCount > 1 ? 's' : ''}
          </div>
          <div style="font-size:12px;margin-bottom:10px;line-height:1.45;">
            ${(linkedRegs > 0 || linkedRes > 0)
              ? `This will also permanently remove <strong>${linkedRegs} registration(s)</strong> and <strong>${linkedRes} result(s)</strong> across Arts &amp; Sports for these students.`
              : `This action cannot be undone.`
            } Type <strong>DELETE</strong> below to proceed:
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <input id="bdmConfirmTxt" class="bdm-inp" type="text" placeholder="Type DELETE here..." style="max-width:210px;" />
            <button type="button" id="bdmFinalConfirmBtn" class="bdm-btn danger-solid" disabled>🔥 Confirm &amp; Delete Now</button>
          </div>
        </div>
      `;

      const cInp = document.getElementById('bdmConfirmTxt');
      const fBtn = document.getElementById('bdmFinalConfirmBtn');
      cInp.focus();
      cInp.oninput = () => {
        fBtn.disabled = cInp.value.trim().toUpperCase() !== 'DELETE';
      };
      fBtn.onclick = executeParticipantsBulkDelete;
    };

    renderRowsOnly();
  }

  // =========================================================
  // 5. BOOTSTRAP & KEEP BUTTONS MOUNTED ACROSS RE-RENDERS
  // =========================================================
  function mountAllButtons() {
    mountItemsBulkDeleteButton();
    mountParticipantsBulkDeleteButton();
  }

  function boot() {
    injectStyles();
    mountAllButtons();
    setTimeout(() => { injectStyles(); mountAllButtons(); }, 550);
    setTimeout(() => { injectStyles(); mountAllButtons(); }, 1500);

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      clearTimeout(obsTimer);
      obsTimer = setTimeout(mountAllButtons, 90);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();