// slot-formula-support.js - Adds:
// 1) "1*2", "1*3", "2*3" Participant Slot Formula Support across Excel Bulk Upload, Manual Forms & Quick Slot Editor
// 2) "🏷️ Allowed Categories" Manager inside Admin 4. Items to set General/Kulliya items as
//    Open to All Categories OR Restricted to Specific Categories (e.g. Qawwali -> ALIYA + THANAWIYYA only)
(function () {
  if (window.__sfsModuleLoaded) return;
  window.__sfsModuleLoaded = true;

  // Global helper shared with Team Portal & Admin modules
  window.parseSlotFormula = function (rawVal) {
    const str = String(rawVal ?? '').trim();
    if (!str) return { groups: 1, members: 1, total: 1, isFormula: false, label: '1' };

    const m = str.match(/^(\d+)\s*[*xX×]\s*(\d+)$/);
    if (m) {
      const a = Math.max(1, parseInt(m[1], 10));
      const b = Math.max(1, parseInt(m[2], 10));
      const total = Math.min(30, a * b);
      return { groups: a, members: b, total, isFormula: true, label: `${a}×${b}` };
    }

    const num = parseInt(str, 10);
    const total = Number.isFinite(num) && num >= 1 ? Math.min(30, num) : 1;
    return { groups: 1, members: total, total, isFormula: false, label: String(total) };
  };

  if (!window.location.pathname.toLowerCase().includes('admin')) return;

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

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || 'Individual'
    ).trim() || 'Individual';
  }

  function isMultiMemberType(item) {
    const t = getItemType(item).toLowerCase();
    return Boolean(item && (item.is_group || ['group', 'team', 'general', 'kulliyya', 'kulliya'].includes(t)));
  }

  function isOpenCategoryObj(cat) {
    if (!cat) return false;
    const nm = String(cat.name || '').trim().toLowerCase();
    const cd = String(cat.code || '').trim().toLowerCase();
    return /(general|kulliy+a|common|open\s*category)/i.test(nm) ||
           /^(gen|gn|kul|kl|kly|all|open)$/i.test(cd);
  }

  function isGeneralOrKulliyaItem(item, catsById) {
    if (!item) return false;
    const t = getItemType(item).trim().toLowerCase();
    if (/^(general|kulliy+a|common|open|all)$/i.test(t)) return true;
    const cat = catsById ? catsById[String(item.category_id)] : null;
    return isOpenCategoryObj(cat);
  }

  function parseAllowedCatIds(item) {
    if (!item || !item.allowed_category_ids) return [];
    let raw = item.allowed_category_ids;
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch (_) { return []; }
    }
    return Array.isArray(raw) ? raw.map(v => String(v).trim()).filter(Boolean) : [];
  }

  // =========================================================
  // 1. SHEETJS EXCEL BULK-UPLOAD HOOK ("1*2" -> 2, "1*3" -> 3)
  // =========================================================
  function evalCellIfSlotFormula(val) {
    if (typeof val !== 'string') return val;
    const m = val.trim().match(/^(\d{1,2})\s*[*xX×]\s*(\d{1,2})$/);
    if (!m) return val;
    const a = parseInt(m[1], 10);
    const b = parseInt(m[2], 10);
    if (a >= 1 && a <= 20 && b >= 1 && b <= 30) {
      return a * b;
    }
    return val;
  }

  function patchSheetJSIfLoaded() {
    if (!window.XLSX || !window.XLSX.utils || window.XLSX.utils.__sfsPatched) return;
    window.XLSX.utils.__sfsPatched = true;

    const origSheetToJson = window.XLSX.utils.sheet_to_json.bind(window.XLSX.utils);
    window.XLSX.utils.sheet_to_json = function () {
      const rows = origSheetToJson.apply(window.XLSX.utils, arguments);
      if (!Array.isArray(rows)) return rows;

      return rows.map(row => {
        if (Array.isArray(row)) {
          return row.map(evalCellIfSlotFormula);
        }
        if (row && typeof row === 'object') {
          const out = Object.assign({}, row);
          Object.keys(out).forEach(k => {
            out[k] = evalCellIfSlotFormula(out[k]);
          });
          return out;
        }
        return row;
      });
    };
  }

  const prevFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    if (['POST', 'PATCH'].includes(method) && /\/rest\/v1\/items(\?|$)/.test(rawUrl) && init && typeof init.body === 'string') {
      try {
        const parsed = JSON.parse(init.body);
        const fixItem = obj => {
          if (!obj || typeof obj !== 'object') return obj;
          ['max_per_team', 'max_entries', 'max_participants', 'max_limit'].forEach(col => {
            if (typeof obj[col] === 'string' && /^\s*\d+\s*[*xX×]\s*\d+\s*$/.test(obj[col])) {
              obj[col] = window.parseSlotFormula(obj[col]).total;
            }
          });
          return obj;
        };
        const updated = Array.isArray(parsed) ? parsed.map(fixItem) : fixItem(parsed);
        init = Object.assign({}, init, { body: JSON.stringify(updated) });
      } catch (_) {}
    }

    return prevFetch(input, init);
  };

  async function restGet(endpoint) {
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    if (!baseUrl || !apiKey) return [];
    try {
      const res = await prevFetch(`${baseUrl}/rest/v1/${endpoint}`, {
        headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey }
      });
      return res.ok ? res.json() : [];
    } catch (_) {
      return [];
    }
  }

  // =========================================================
  // 2. ENABLE "1*2" / "1*3" INPUT IN MANUAL ADD / EDIT ITEM FORMS
  // =========================================================
  function upgradeMaxPerTeamInputs() {
    const secItems = document.getElementById('section-items');
    const roots = [secItems, ...Array.from(document.querySelectorAll('[id*="edit" i], [class*="modal" i]'))].filter(Boolean);

    roots.forEach(root => {
      root.querySelectorAll('input').forEach(inp => {
        if (inp.dataset.sfsUpgraded === '1') return;
        const meta = `${inp.id || ''} ${inp.name || ''} ${inp.placeholder || ''}`.toLowerCase();
        const labelTxt = (inp.previousElementSibling && inp.previousElementSibling.textContent || '') +
                         ' ' + (inp.parentElement && inp.parentElement.textContent || '');
        const isSlotInput =
          /max_?per_?team|max_?entries|max_?part|slot/i.test(meta) ||
          (inp.type === 'number' && /max\s*per\s*team|participants?\s*per\s*team|team\s*limit/i.test(labelTxt) && labelTxt.length < 120);

        if (!isSlotInput) return;
        inp.dataset.sfsUpgraded = '1';
        inp.type = 'text';
        inp.setAttribute('placeholder', 'e.g. 1, 2, 1*2, 1*3');
        inp.title = 'Enter a number (e.g. 2) or team*members formula (e.g. 1*2 = 2, 1*3 = 3)';

        let hint = inp.parentElement && inp.parentElement.querySelector('.sfs-live-hint');
        if (!hint && inp.parentElement) {
          hint = document.createElement('div');
          hint.className = 'sfs-live-hint';
          hint.style.cssText = 'font-size:11px;font-weight:800;color:#4f46e5;margin-top:3px;';
          inp.insertAdjacentElement('afterend', hint);
        }

        const updateHint = () => {
          const val = String(inp.value || '').trim();
          if (!hint) return;
          if (/^\d+\s*[*xX×]\s*\d+$/.test(val)) {
            const p = window.parseSlotFormula(val);
            hint.textContent = `= ${p.total} participants per team (${p.groups} × ${p.members})`;
          } else {
            hint.textContent = '';
          }
        };

        inp.addEventListener('input', updateHint);
        inp.addEventListener('blur', () => {
          const val = String(inp.value || '').trim();
          if (/^\d+\s*[*xX×]\s*\d+$/.test(val)) {
            const p = window.parseSlotFormula(val);
            inp.value = String(p.total);
            if (hint) hint.textContent = `Saved as ${p.total} slots (${p.groups} × ${p.members})`;
          }
        });

        const form = inp.closest('form');
        if (form && !form.dataset.sfsFormBound) {
          form.dataset.sfsFormBound = '1';
          form.addEventListener('submit', () => {
            form.querySelectorAll('input[data-sfs-upgraded="1"]').forEach(el => {
              const v = String(el.value || '').trim();
              if (/^\d+\s*[*xX×]\s*\d+$/.test(v)) {
                el.value = String(window.parseSlotFormula(v).total);
              }
            });
          }, true);
        }
      });
    });
  }

  // =========================================================
  // 3. STYLES + BUTTONS INSIDE 4. ITEMS
  // =========================================================
  function injectStyles() {
    if (document.getElementById('sfsStyles')) return;
    const style = document.createElement('style');
    style.id = 'sfsStyles';
    style.textContent = `
      html body button.sfs-btn[type="button"] {
        border: 1.5px solid #c7d2fe !important;
        background-color: #eef2ff !important;
        color: #3730a3 !important;
        -webkit-text-fill-color: #3730a3 !important;
        padding: 7.5px 13px;
        border-radius: 11px;
        font-size: 12px;
        font-weight: 800;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        white-space: nowrap;
        font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      }
      html body button.sfs-btn.teal[type="button"] {
        border: 1.5px solid #99f6e4 !important;
        background-color: #f0fdfa !important;
        color: #0f766e !important;
        -webkit-text-fill-color: #0f766e !important;
      }
      html body button.sfs-btn.primary[type="button"] {
        border: none !important;
        background-color: #4f46e5 !important;
        background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      body.fest-dark button.sfs-btn:not(.primary)[type="button"] {
        background-color: #1e293b !important;
        border-color: #475569 !important;
        color: #e0e7ff !important;
        -webkit-text-fill-color: #e0e7ff !important;
      }
      .sfs-backdrop {
        position: fixed;
        inset: 0;
        z-index: 10195;
        background: rgba(2, 6, 23, 0.78);
        backdrop-filter: blur(6px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 14px;
        font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      }
      .sfs-modal {
        background: #ffffff;
        color: #0f172a;
        width: 100%;
        max-width: 960px;
        max-height: 92vh;
        display: flex;
        flex-direction: column;
        border-radius: 22px;
        overflow: hidden;
        box-shadow: 0 28px 68px rgba(0, 0, 0, 0.52);
      }
      body.fest-dark .sfs-modal { background: #0f172a; color: #f8fafc; border: 1px solid #334155; }
      .sfs-head {
        padding: 16px 20px;
        border-bottom: 1px solid #e2e8f0;
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 10px;
      }
      body.fest-dark .sfs-head { border-color: #1e293b; }
      .sfs-body { padding: 14px 20px; overflow-y: auto; flex: 1; }
      .sfs-foot {
        padding: 13px 20px;
        border-top: 1px solid #e2e8f0;
        background: #f8fafc;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 10px;
      }
      body.fest-dark .sfs-foot { background: #0f172a; border-color: #1e293b; }
      .sfs-inp {
        border: 1.5px solid #cbd5e1 !important;
        border-radius: 9px !important;
        padding: 6px 9px !important;
        font-size: 12.5px !important;
        font-weight: 800 !important;
        background: #ffffff !important;
        color: #0f172a !important;
        box-sizing: border-box;
      }
      body.fest-dark .sfs-inp { background: #1e293b !important; border-color: #475569 !important; color: #f8fafc !important; }
      .sfs-tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
      .sfs-tbl th {
        position: sticky;
        top: 0;
        z-index: 2;
        background: #f1f5f9;
        padding: 9px 10px;
        text-align: left;
        font-size: 10.5px;
        text-transform: uppercase;
        border-bottom: 1.5px solid #e2e8f0;
      }
      .sfs-tbl td { padding: 8px 10px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
      body.fest-dark .sfs-tbl th { background: #1e293b; border-color: #334155; }
      body.fest-dark .sfs-tbl td { border-color: rgba(51, 65, 85, 0.5); }

      /* Selectable Category Chips inside Allowed Categories Modal */
      .sfs-chip-wrap {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        align-items: center;
      }
      html body button.sfs-chip[type="button"] {
        border: 1.5px solid #cbd5e1 !important;
        background-color: #ffffff !important;
        color: #475569 !important;
        -webkit-text-fill-color: #475569 !important;
        padding: 4px 9px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 800;
        cursor: pointer;
        white-space: nowrap;
        transition: all 0.12s ease;
      }
      body.fest-dark button.sfs-chip[type="button"] {
        background-color: #1e293b !important;
        border-color: #475569 !important;
        color: #cbd5e1 !important;
        -webkit-text-fill-color: #cbd5e1 !important;
      }
      html body button.sfs-chip.all-on[type="button"] {
        border-color: #10b981 !important;
        background-color: #dcfce7 !important;
        color: #166534 !important;
        -webkit-text-fill-color: #166534 !important;
      }
      html body button.sfs-chip.cat-on[type="button"] {
        border-color: transparent !important;
        background-color: #4f46e5 !important;
        background-image: linear-gradient(135deg, #4f46e5, #7c3aed) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
    `;
    document.head.appendChild(style);
  }

  function mountAdminItemButtons() {
    const secItems = document.getElementById('section-items');
    if (!secItems) return;

    const biActions = secItems.querySelector('#biPanelBox .bi-actions');
    if (!biActions) return;

    if (!document.getElementById('sfsOpenSlotMgrBtn')) {
      const btn = document.createElement('button');
      btn.id = 'sfsOpenSlotMgrBtn';
      btn.type = 'button';
      btn.className = 'sfs-btn';
      btn.textContent = '🔢 Set Slots (1*2 / 1*3)';
      btn.onclick = openSlotEditorModal;
      biActions.appendChild(btn);
    }

    if (!document.getElementById('sfsOpenCatRulesBtn')) {
      const btn = document.createElement('button');
      btn.id = 'sfsOpenCatRulesBtn';
      btn.type = 'button';
      btn.className = 'sfs-btn teal';
      btn.textContent = '🏷️ Allowed Categories';
      btn.title = 'Configure which categories can participate in General / Kulliya programs (All Categories or Specific Categories like ALIYA + THANAWIYYA)';
      btn.onclick = openAllowedCategoriesModal;
      biActions.appendChild(btn);
    }
  }

  // =========================================================
  // 4. MODAL A — QUICK SLOT EDITOR ("1*2 / 1*3")
  // =========================================================
  async function openSlotEditorModal() {
    document.getElementById('sfsModalWrap')?.remove();

    const wrap = document.createElement('div');
    wrap.id = 'sfsModalWrap';
    wrap.className = 'sfs-backdrop';
    wrap.innerHTML = `
      <div class="sfs-modal" style="max-width:880px;">
        <div class="sfs-head">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:900;">🔢 ${wingIcon} Quick Slot Setup (1*2, 1*3, 1*5...)</h3>
            <p style="margin:3px 0 0;font-size:12px;opacity:0.75;">Loading programs...</p>
          </div>
          <button type="button" id="sfsCloseX" style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>
        <div class="sfs-body" style="text-align:center;padding:34px;">⏳ Loading...</div>
      </div>
    `;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('sfsCloseX').onclick = () => wrap.remove();

    const [items, cats] = await Promise.all([
      restGet(`items?select=*&wing=eq.${activeWing}&order=name.asc`),
      restGet('categories?select=*&order=name.asc')
    ]);

    const catsById = {};
    (cats || []).forEach(c => { catsById[String(c.id)] = c; });

    let onlyMulti = true;
    let searchQ = '';
    const edits = {};

    const modalEl = wrap.querySelector('.sfs-modal');
    modalEl.innerHTML = `
      <div class="sfs-head">
        <div>
          <h3 style="margin:0;font-size:18px;font-weight:900;">🔢 ${wingIcon} Quick Slot Setup (1*2, 1*3, 1*5...)</h3>
          <p style="margin:3px 0 0;font-size:12px;opacity:0.75;">
            Type <strong>1*2</strong> (= 2 slots), <strong>1*3</strong> (= 3 slots), or a plain number — Team Portal will immediately show that many Admission No. boxes!
          </p>
        </div>
        <button type="button" id="sfsCloseX" style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
      </div>
      <div class="sfs-body">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px;">
          <input id="sfsSearch" class="sfs-inp" type="text" placeholder="🔍 Search code or program name..." style="flex:1;min-width:190px;" />
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:800;cursor:pointer;">
            <input id="sfsOnlyMulti" type="checkbox" checked style="width:15px;height:15px;accent-color:#4f46e5;" />
            Group / Team / General / Kulliya Only
          </label>
        </div>
        <div style="max-height:380px;overflow:auto;border:1.5px solid #e2e8f0;border-radius:13px;">
          <table class="sfs-tbl">
            <thead>
              <tr>
                <th>Code</th>
                <th>Program</th>
                <th>Category</th>
                <th>Type</th>
                <th>Current</th>
                <th style="width:140px;">New (e.g. 1*2, 1*3)</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody id="sfsTbody"></tbody>
          </table>
        </div>
      </div>
      <div class="sfs-foot">
        <div id="sfsDirtyCount" style="font-size:12px;font-weight:800;opacity:0.8;">0 changes</div>
        <div style="display:flex;gap:8px;">
          <button type="button" id="sfsCancel" class="sfs-btn">Close</button>
          <button type="button" id="sfsSaveAll" class="sfs-btn primary" disabled>💾 Save Changes</button>
        </div>
      </div>
    `;

    modalEl.querySelector('#sfsCloseX').onclick = () => wrap.remove();
    modalEl.querySelector('#sfsCancel').onclick = () => wrap.remove();

    const tbody = modalEl.querySelector('#sfsTbody');
    const saveBtn = modalEl.querySelector('#sfsSaveAll');
    const dirtyEl = modalEl.querySelector('#sfsDirtyCount');

    function updateDirtyFooter() {
      const changedKeys = Object.keys(edits).filter(id => {
        const it = (items || []).find(x => String(x.id) === id);
        if (!it) return false;
        const nextTotal = window.parseSlotFormula(edits[id]).total;
        return nextTotal !== (parseInt(it.max_per_team, 10) || 1);
      });
      dirtyEl.textContent = `${changedKeys.length} change${changedKeys.length !== 1 ? 's' : ''} ready`;
      saveBtn.disabled = changedKeys.length === 0;
      saveBtn.textContent = changedKeys.length > 0 ? `💾 Save ${changedKeys.length} Changes` : '💾 Save Changes';
      return changedKeys;
    }

    function renderRows() {
      const q = searchQ.trim().toLowerCase();
      const list = (items || []).filter(it => {
        if (onlyMulti && !isMultiMemberType(it)) return false;
        if (q) {
          const c = catsById[String(it.category_id)];
          if (!`${it.item_code || ''} ${it.name} ${c ? c.name : ''}`.toLowerCase().includes(q)) return false;
        }
        return true;
      });

      tbody.innerHTML = list.length === 0
        ? `<tr><td colspan="7" style="text-align:center;padding:24px;opacity:0.7;">No matching programs.</td></tr>`
        : list.map(it => {
            const c = catsById[String(it.category_id)];
            const cur = parseInt(it.max_per_team, 10) || 1;
            const rawVal = edits[String(it.id)] !== undefined ? edits[String(it.id)] : (isMultiMemberType(it) && cur > 1 ? `1*${cur}` : String(cur));
            const parsed = window.parseSlotFormula(rawVal);
            return `
              <tr>
                <td style="font-family:ui-monospace,monospace;font-weight:800;">${esc(it.item_code || '—')}</td>
                <td style="font-weight:800;">${esc(it.name)}</td>
                <td>${esc(c ? c.name : '—')}</td>
                <td>${esc(getItemType(it))}</td>
                <td style="font-weight:800;">${cur}</td>
                <td>
                  <input type="text" class="sfs-inp" data-sfs-id="${esc(it.id)}" value="${esc(rawVal)}"
                    placeholder="1*2 / 1*3" style="width:110px;" />
                </td>
                <td id="sfsRes_${esc(it.id)}" style="font-weight:900;color:#4f46e5;white-space:nowrap;">
                  ${parsed.total} slot${parsed.total > 1 ? 's' : ''}
                </td>
              </tr>
            `;
          }).join('');

      tbody.querySelectorAll('[data-sfs-id]').forEach(inp => {
        inp.oninput = () => {
          const id = inp.dataset.sfsId;
          edits[id] = inp.value;
          const p = window.parseSlotFormula(inp.value);
          const cell = document.getElementById(`sfsRes_${id}`);
          if (cell) cell.textContent = `${p.total} slot${p.total > 1 ? 's' : ''}`;
          updateDirtyFooter();
        };
      });
      updateDirtyFooter();
    }

    modalEl.querySelector('#sfsSearch').oninput = e => { searchQ = e.target.value; renderRows(); };
    modalEl.querySelector('#sfsOnlyMulti').onchange = e => { onlyMulti = e.target.checked; renderRows(); };

    saveBtn.onclick = async () => {
      const changedKeys = updateDirtyFooter();
      if (!changedKeys.length) return;
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';
      try {
        for (const id of changedKeys) {
          const nextTotal = window.parseSlotFormula(edits[id]).total;
          const { error } = await db.from('items').update({ max_per_team: nextTotal }).eq('id', id);
          if (error) throw error;
        }
        wrap.remove();
        notify(`✅ Updated participant slots for ${changedKeys.length} program${changedKeys.length > 1 ? 's' : ''}!`);
        if (typeof window.loadItems === 'function') {
          try { await window.loadItems(); } catch (_) {}
        }
      } catch (err) {
        notify('Save failed: ' + err.message, true);
        saveBtn.disabled = false;
        updateDirtyFooter();
      }
    };

    renderRows();
  }

  // =========================================================
  // 5. MODAL B — ALLOWED CATEGORIES MANAGER (GENERAL / KULLIYA ELIGIBILITY)
  // =========================================================
  async function openAllowedCategoriesModal() {
    document.getElementById('sfsModalWrap')?.remove();

    const wrap = document.createElement('div');
    wrap.id = 'sfsModalWrap';
    wrap.className = 'sfs-backdrop';
    wrap.innerHTML = `
      <div class="sfs-modal">
        <div class="sfs-head">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:900;">🏷️ ${wingIcon} Allowed Categories Manager (General / Kulliya)</h3>
            <p style="margin:3px 0 0;font-size:12px;opacity:0.75;">Loading programs &amp; categories...</p>
          </div>
          <button type="button" id="sfsCloseX" style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>
        <div class="sfs-body" style="text-align:center;padding:34px;">⏳ Loading...</div>
      </div>
    `;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('sfsCloseX').onclick = () => wrap.remove();

    const [items, cats] = await Promise.all([
      restGet(`items?select=*&wing=eq.${activeWing}&order=name.asc`),
      restGet('categories?select=*&order=id.asc')
    ]);

    const catsById = {};
    (cats || []).forEach(c => { catsById[String(c.id)] = c; });

    // Real student categories (exclude meta-categories like KULLIYA / GENERAL from the picker chips)
    const studentCategories = (cats || []).filter(c => !isOpenCategoryObj(c));
    const pickerCats = studentCategories.length > 0 ? studentCategories : (cats || []);

    let onlyOpenProgs = true;
    let searchQ = '';

    // Track current & edited allowed_category_ids (array of category ID strings; empty array = Open/Default)
    const initialMap = {};
    const draftMap = {};
    (items || []).forEach(it => {
      const arr = parseAllowedCatIds(it);
      initialMap[String(it.id)] = arr;
      draftMap[String(it.id)] = arr.slice();
    });

    const hasGeneralItems = (items || []).some(it => isGeneralOrKulliyaItem(it, catsById));
    if (!hasGeneralItems) onlyOpenProgs = false;

    const modalEl = wrap.querySelector('.sfs-modal');
    modalEl.innerHTML = `
      <div class="sfs-head">
        <div>
          <h3 style="margin:0;font-size:18px;font-weight:900;">🏷️ ${wingIcon} Allowed Categories — General &amp; Kulliya Eligibility</h3>
          <p style="margin:3px 0 0;font-size:12px;opacity:0.78;">
            Leave on <strong>🌐 All Categories</strong> to allow any student in the team, OR click specific categories (e.g. <strong>ALIYA</strong> + <strong>THANAWIYYA</strong> for Qawwali) so only those students are accepted!
          </p>
        </div>
        <button type="button" id="sfsCloseX" style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
      </div>

      <div class="sfs-body">
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:10px;">
          <input id="sfsCatSearch" class="sfs-inp" type="text" placeholder="🔍 Search code or program name (e.g. QAWWALI, DEBATE)..." style="flex:1;min-width:210px;" />
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:800;cursor:pointer;">
            <input id="sfsOnlyOpenChk" type="checkbox" ${onlyOpenProgs ? 'checked' : ''} style="width:15px;height:15px;accent-color:#4f46e5;" />
            General / Kulliya Programs Only
          </label>
        </div>

        <div style="max-height:410px;overflow:auto;border:1.5px solid #e2e8f0;border-radius:14px;">
          <table class="sfs-tbl">
            <thead>
              <tr>
                <th style="width:76px;">Code</th>
                <th style="width:220px;">Program &amp; Category</th>
                <th>Who Can Participate? (Click Categories to Restrict)</th>
              </tr>
            </thead>
            <tbody id="sfsCatTbody"></tbody>
          </table>
        </div>
      </div>

      <div class="sfs-foot">
        <div id="sfsCatDirty" style="font-size:12px;font-weight:800;opacity:0.82;">0 changes</div>
        <div style="display:flex;gap:8px;">
          <button type="button" id="sfsCatCancel" class="sfs-btn">Close</button>
          <button type="button" id="sfsCatSave" class="sfs-btn primary" disabled>💾 Save Category Rules</button>
        </div>
      </div>
    `;

    modalEl.querySelector('#sfsCloseX').onclick = () => wrap.remove();
    modalEl.querySelector('#sfsCatCancel').onclick = () => wrap.remove();

    const tbody = modalEl.querySelector('#sfsCatTbody');
    const dirtyEl = modalEl.querySelector('#sfsCatDirty');
    const saveBtn = modalEl.querySelector('#sfsCatSave');

    function sameSet(a, b) {
      if (a.length !== b.length) return false;
      const sa = a.slice().sort().join(',');
      const sb = b.slice().sort().join(',');
      return sa === sb;
    }

    function getChangedItemIds() {
      return Object.keys(draftMap).filter(id => !sameSet(initialMap[id] || [], draftMap[id] || []));
    }

    function updateFooter() {
      const changed = getChangedItemIds();
      dirtyEl.textContent = `${changed.length} program${changed.length !== 1 ? 's' : ''} modified`;
      saveBtn.disabled = changed.length === 0;
      saveBtn.textContent = changed.length > 0 ? `💾 Save ${changed.length} Rule${changed.length > 1 ? 's' : ''}` : '💾 Save Category Rules';
    }

    function renderCatRows() {
      const q = searchQ.trim().toLowerCase();
      const list = (items || []).filter(it => {
        if (onlyOpenProgs && !isGeneralOrKulliyaItem(it, catsById)) return false;
        if (q) {
          const c = catsById[String(it.category_id)];
          if (!`${it.item_code || ''} ${it.name} ${c ? c.name : ''}`.toLowerCase().includes(q)) return false;
        }
        return true;
      });

      tbody.innerHTML = list.length === 0
        ? `<tr><td colspan="3" style="text-align:center;padding:28px;opacity:0.7;">No matching programs found. Uncheck "General / Kulliya Programs Only" to view all programs.</td></tr>`
        : list.map(it => {
            const idStr = String(it.id);
            const c = catsById[String(it.category_id)];
            const isOpenBase = isGeneralOrKulliyaItem(it, catsById);
            const selected = draftMap[idStr] || [];
            const isDefaultOpen = selected.length === 0;

            return `
              <tr>
                <td style="font-family:ui-monospace,monospace;font-weight:800;">${esc(it.item_code || '—')}</td>
                <td>
                  <div style="font-weight:900;font-size:12.5px;">${esc(it.name)}</div>
                  <div style="font-size:10.5px;opacity:0.72;margin-top:2px;">
                    ${esc(c ? c.name : '—')} • ${esc(getItemType(it))}
                  </div>
                </td>
                <td>
                  <div class="sfs-chip-wrap">
                    <button type="button" class="sfs-chip ${isDefaultOpen ? 'all-on' : ''}" data-sfs-all="${esc(idStr)}">
                      ${isOpenBase ? '🌐 All Categories' : `Default (${esc(c ? c.name : 'Own')})`}
                    </button>
                    ${pickerCats.map(pc => {
                      const on = selected.includes(String(pc.id));
                      return `
                        <button type="button" class="sfs-chip ${on ? 'cat-on' : ''}"
                          data-sfs-item="${esc(idStr)}" data-sfs-cat="${esc(pc.id)}">
                          ${on ? '✓ ' : ''}${esc(pc.name)}
                        </button>
                      `;
                    }).join('')}
                  </div>
                </td>
              </tr>
            `;
          }).join('');

      tbody.querySelectorAll('[data-sfs-all]').forEach(btn => {
        btn.onclick = () => {
          draftMap[btn.dataset.sfsAll] = [];
          renderCatRows();
          updateFooter();
        };
      });

      tbody.querySelectorAll('[data-sfs-cat]').forEach(btn => {
        btn.onclick = () => {
          const itemId = btn.dataset.sfsItem;
          const catId = String(btn.dataset.sfsCat);
          const cur = draftMap[itemId] || [];
          if (cur.includes(catId)) {
            draftMap[itemId] = cur.filter(x => x !== catId);
          } else {
            draftMap[itemId] = [...cur, catId];
          }
          renderCatRows();
          updateFooter();
        };
      });

      updateFooter();
    }

    modalEl.querySelector('#sfsCatSearch').oninput = e => { searchQ = e.target.value; renderCatRows(); };
    modalEl.querySelector('#sfsOnlyOpenChk').onchange = e => { onlyOpenProgs = e.target.checked; renderCatRows(); };

    saveBtn.onclick = async () => {
      const changedIds = getChangedItemIds();
      if (!changedIds.length) return;
      saveBtn.disabled = true;
      saveBtn.textContent = `Saving ${changedIds.length}...`;

      try {
        for (const id of changedIds) {
          const arr = draftMap[id] || [];
          const val = arr.length > 0 ? arr : null;
          const { error } = await db.from('items').update({ allowed_category_ids: val }).eq('id', id);
          if (error) {
            if (/allowed_category_ids/i.test(error.message || '')) {
              throw new Error('Please run the Step 1 SQL in Supabase first to add the "allowed_category_ids" column.');
            }
            throw error;
          }
        }
        wrap.remove();
        notify(`✅ Saved category eligibility rules for ${changedIds.length} program${changedIds.length > 1 ? 's' : ''}!`);
        if (typeof window.loadItems === 'function') {
          try { await window.loadItems(); } catch (_) {}
        }
      } catch (err) {
        notify(err.message, true);
        saveBtn.disabled = false;
        updateFooter();
      }
    };

    renderCatRows();
  }

  // =========================================================
  // 6. BOOTSTRAP
  // =========================================================
  function boot() {
    injectStyles();
    patchSheetJSIfLoaded();
    upgradeMaxPerTeamInputs();
    mountAdminItemButtons();

    setInterval(patchSheetJSIfLoaded, 1200);

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      clearTimeout(obsTimer);
      obsTimer = setTimeout(() => {
        patchSheetJSIfLoaded();
        upgradeMaxPerTeamInputs();
        mountAdminItemButtons();
      }, 150);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();