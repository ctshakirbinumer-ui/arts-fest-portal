// bulk-items.js - Smart Bulk Excel / CSV Upload for Competition Items (Arts & Sports)
// Auto-normalizes ALL CAPS, lowercase, hyphen/no-hyphen, spacing, Off-Stage, Type & Category variations
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__biItemsLoaded) return;
  window.__biItemsLoaded = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const wingIcon = isSports ? '⚽' : '🎨';

  let categoriesList = [];
  let existingItems = [];
  let parsedRows = [];
  let skipDuplicates = true;

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else alert(msg);
  }

  async function ensureSheetJS() {
    if (window.XLSX) return window.XLSX;
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
      s.onload = resolve;
      s.onerror = () => reject(new Error('Excel library failed to load. Check internet connection and refresh.'));
      document.head.appendChild(s);
    });
    return window.XLSX;
  }

  // =========================================================
  // 1. UNIVERSAL SMART NORMALIZERS (Case, Space & Hyphen Agnostic)
  // =========================================================
  function normCompact(v) {
    return String(v ?? '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u0D00-\u0D7F]+/g, '');
  }

  function normalizeStageType(raw) {
    const c = normCompact(raw);
    if (!c) return 'Stage';

    // Match ANY variation of Non-Stage / Off-Stage (ALL CAPS, lowercase, no hyphen, extra spaces, Malayalam)
    if (
      c === 'ns' ||
      c === 'os' ||
      c === 'non' ||
      c === 'off' ||
      c.includes('nonstage') ||
      c.includes('offstage') ||
      c.startsWith('non') ||
      c.startsWith('off') ||
      c.includes('നോൺ') ||
      c.includes('ഓഫ്') ||
      c.includes('സ്റ്റേജിതര')
    ) {
      return 'Non-Stage';
    }

    return 'Stage';
  }

  function normalizeItemType(raw) {
    const c = normCompact(raw);
    if (!c) return 'Individual';

    if (
      c === 'g' ||
      c === 'grp' ||
      c.startsWith('group') ||
      c.startsWith('team') ||
      c.includes('ഗ്രൂപ്പ്') ||
      c.includes('ടീം')
    ) {
      return 'Group';
    }

    if (
      c === 'gen' ||
      c.startsWith('general') ||
      c.includes('ജനറൽ') ||
      c.includes('ജനറല്')
    ) {
      return 'General';
    }

    if (
      c.startsWith('kulliy') ||
      c.startsWith('kuliy') ||
      c.includes('കുല്ലിയ')
    ) {
      return 'Kulliyya';
    }

    return 'Individual';
  }

  function normalizeBool(raw) {
    const c = normCompact(raw);
    return ['yes', 'y', 'true', '1', 'on', 'req', 'required', 'song', 'topic', 'അതെ'].includes(c);
  }

  function normalizeSlots(raw) {
    const m = String(raw ?? '').match(/\d+/);
    if (!m) return 1;
    const n = parseInt(m[0], 10);
    return Number.isFinite(n) && n >= 1 ? Math.min(50, n) : 1;
  }

  function matchCategory(raw) {
    const c = normCompact(raw);
    if (!c) return null;
    return (
      categoriesList.find(cat => normCompact(cat.code) === c && normCompact(cat.code).length > 0) ||
      categoriesList.find(cat => normCompact(cat.name) === c) ||
      categoriesList.find(cat => {
        const cn = normCompact(cat.name);
        return cn.length >= 3 && (cn === c || c.includes(cn) || cn.includes(c));
      }) ||
      null
    );
  }

  // Global Safety Net: Automatically sanitize stage_type & type on ANY items POST/PATCH request
  const prevFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    if ((method === 'POST' || method === 'PATCH') && /\/rest\/v1\/items(\?|$)/.test(rawUrl) &&
        init && typeof init.body === 'string') {
      try {
        const parsed = JSON.parse(init.body);
        const fixRow = row => {
          if (!row || typeof row !== 'object') return;
          if ('stage_type' in row) row.stage_type = normalizeStageType(row.stage_type);
          if ('type' in row && row.type !== undefined) row.type = normalizeItemType(row.type);
        };
        if (Array.isArray(parsed)) parsed.forEach(fixRow);
        else fixRow(parsed);
        init = Object.assign({}, init, { body: JSON.stringify(parsed) });
      } catch (_) {}
    }

    return prevFetch(input, init);
  };

  // =========================================================
  // 2. STYLES
  // =========================================================
  function injectStyles() {
    if (document.getElementById('biItemsStyles')) return;
    const style = document.createElement('style');
    style.id = 'biItemsStyles';
    style.textContent = `
      #biPanelBox {
        margin: 16px 0 18px;
        padding: 16px 18px;
        border-radius: 18px;
        border: 1.5px dashed #a5b4fc;
        background: linear-gradient(135deg, rgba(238, 242, 255, 0.72) 0%, rgba(255, 255, 255, 0.96) 100%);
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      body[data-fest-wing="Sports"] #biPanelBox {
        border-color: #6ee7b7;
        background: linear-gradient(135deg, rgba(236, 253, 245, 0.78) 0%, rgba(255, 255, 255, 0.96) 100%);
      }
      body.fest-dark #biPanelBox {
        background: rgba(15, 23, 42, 0.88);
        border-color: rgba(99, 102, 241, 0.45);
        color: #f8fafc;
      }
      .bi-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .bi-title {
        font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
        font-size: 15.5px;
        font-weight: 800;
        color: #1e1b4b;
      }
      body[data-fest-wing="Sports"] .bi-title { color: #064e3b; }
      body.fest-dark .bi-title { color: #f8fafc; }
      .bi-sub {
        font-size: 12px;
        color: #475569;
        margin-top: 2px;
      }
      body.fest-dark .bi-sub { color: #94a3b8; }

      .bi-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
      }
      html body button.bi-btn[type="button"] {
        border: 1px solid #cbd5e1 !important;
        background-color: #ffffff !important;
        color: #0f172a !important;
        -webkit-text-fill-color: #0f172a !important;
        font-size: 12px;
        font-weight: 800;
        padding: 8px 13px;
        border-radius: 11px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        transition: all 0.15s ease;
      }
      body.fest-dark button.bi-btn[type="button"] {
        background-color: #1e293b !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
        -webkit-text-fill-color: #f8fafc !important;
      }
      html body button.bi-btn.primary[type="button"] {
        border: none !important;
        background-color: #4f46e5 !important;
        background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
        box-shadow: 0 6px 14px -4px rgba(79, 70, 229, 0.38);
      }
      html body[data-fest-wing="Sports"] button.bi-btn.primary[type="button"] {
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        box-shadow: 0 6px 14px -4px rgba(5, 150, 105, 0.38);
      }
      html body button.bi-btn.green[type="button"] {
        background-color: #ecfdf5 !important;
        border: 1px solid #a7f3d0 !important;
        color: #065f46 !important;
        -webkit-text-fill-color: #065f46 !important;
      }
      html body button.bi-btn:disabled { opacity: 0.5; cursor: not-allowed; }

      .bi-backdrop {
        position: fixed;
        inset: 0;
        z-index: 10106;
        background: rgba(2, 6, 23, 0.76);
        backdrop-filter: blur(6px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 14px;
        font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      }
      .bi-modal {
        background: #ffffff;
        color: #0f172a;
        width: 100%;
        max-width: 960px;
        max-height: 92vh;
        display: flex;
        flex-direction: column;
        border-radius: 22px;
        box-shadow: 0 28px 64px rgba(0, 0, 0, 0.46);
        overflow: hidden;
      }
      body.fest-dark .bi-modal {
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
      }
      .bi-modal-head {
        padding: 18px 22px 14px;
        border-bottom: 1px solid #e2e8f0;
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 12px;
      }
      body.fest-dark .bi-modal-head { border-color: #1e293b; }
      .bi-modal-body {
        padding: 16px 22px 20px;
        overflow-y: auto;
        flex: 1;
      }
      .bi-dropzone {
        border: 2px dashed #cbd5e1;
        border-radius: 16px;
        padding: 22px 16px;
        text-align: center;
        background: #f8fafc;
        cursor: pointer;
        transition: all 0.16s ease;
      }
      .bi-dropzone:hover, .bi-dropzone.drag {
        border-color: #4f46e5;
        background: #eef2ff;
      }
      body.fest-dark .bi-dropzone {
        background: rgba(30, 41, 59, 0.55);
        border-color: #475569;
      }
      .bi-summary {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
        justify-content: space-between;
        margin: 14px 0 10px;
        padding: 10px 13px;
        border-radius: 12px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        font-size: 12px;
        font-weight: 700;
      }
      body.fest-dark .bi-summary { background: #1e293b; border-color: #334155; }

      .bi-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 9px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 800;
        white-space: nowrap;
      }
      .bi-b-ok { background: #dcfce7; color: #166534; }
      .bi-b-dup { background: #fef3c7; color: #92400e; }
      .bi-b-err { background: #fee2e2; color: #b91c1c; }
      .bi-b-blue { background: #dbeafe; color: #1d4ed8; }
      .bi-b-purple { background: #f3e8ff; color: #6b21a8; }

      .bi-table-wrap {
        max-height: 310px;
        overflow: auto;
        border: 1px solid #e2e8f0;
        border-radius: 12px;
      }
      body.fest-dark .bi-table-wrap { border-color: #334155; }
      .bi-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
      }
      .bi-table th {
        position: sticky;
        top: 0;
        background: #f1f5f9 !important;
        padding: 9px 10px !important;
        text-align: left;
        font-size: 11px;
        font-weight: 800;
        text-transform: uppercase;
        border-bottom: 1.5px solid #e2e8f0;
        z-index: 2;
        white-space: nowrap;
      }
      .bi-table td {
        padding: 8px 10px !important;
        border-bottom: 1px solid #f1f5f9;
        vertical-align: middle;
      }
      body.fest-dark .bi-table th { background: #1e293b !important; border-color: #334155; }
      body.fest-dark .bi-table td { border-color: rgba(51, 65, 85, 0.5); }

      .bi-modal-foot {
        padding: 14px 22px;
        border-top: 1px solid #e2e8f0;
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 10px;
        background: #f8fafc;
      }
      body.fest-dark .bi-modal-foot { background: #0f172a; border-color: #1e293b; }
    `;
    document.head.appendChild(style);
  }

  // =========================================================
  // 3. LOAD REFERENCE DATA
  // =========================================================
  async function loadReferenceData() {
    if (typeof db === 'undefined') return;
    const [cRes, iRes] = await Promise.all([
      db.from('categories').select('*').order('name', { ascending: true }),
      db.from('items').select('*').eq('wing', activeWing)
    ]);
    categoriesList = Array.isArray(cRes.data) ? cRes.data : [];
    existingItems = Array.isArray(iRes.data) ? iRes.data : [];
  }

  // =========================================================
  // 4. SAMPLE EXCEL TEMPLATE
  // =========================================================
  window.biDownloadSampleExcel = async function () {
    try {
      const XLSX = await ensureSheetJS();
      await loadReferenceData();

      const c1 = categoriesList[0] ? (categoriesList[0].code || categoriesList[0].name) : 'SJ';
      const c2 = categoriesList[1] ? (categoriesList[1].code || categoriesList[1].name) : c1;

      const sampleRows = isSports
        ? [
            { 'Item Code': 'S101', 'Item Name': '100m Race', 'Category': c1, 'Type': 'Individual', 'Stage Type': 'Stage', 'Slots': 2 },
            { 'Item Code': 'S102', 'Item Name': '4x100m Relay', 'Category': c2, 'Type': 'Group', 'Stage Type': 'Stage', 'Slots': 1 }
          ]
        : [
            { 'Item Code': 'A101', 'Item Name': 'Mappilappattu', 'Category': c1, 'Type': 'Individual', 'Stage Type': 'Stage', 'Slots': 1, 'Song/Topic': 'Yes' },
            { 'Item Code': 'A102', 'Item Name': 'Essay Writing', 'Category': c1, 'Type': 'Individual', 'Stage Type': 'Non-Stage', 'Slots': 2, 'Song/Topic': 'No' },
            { 'Item Code': 'A103', 'Item Name': 'Oppana', 'Category': c2, 'Type': 'Group', 'Stage Type': 'Stage', 'Slots': 1, 'Song/Topic': 'Yes' }
          ];

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(sampleRows);
      ws['!cols'] = [{ wch: 12 }, { wch: 24 }, { wch: 16 }, { wch: 14 }, { wch: 14 }, { wch: 9 }, { wch: 12 }];
      XLSX.utils.book_append_sheet(wb, ws, `${activeWing}_Items`);

      const refRows = categoriesList.length
        ? categoriesList.map(c => ({ 'Category Name': c.name || '', 'Category Code': c.code || '' }))
        : [{ 'Category Name': 'Add categories in 3. Categories first', 'Category Code': '' }];
      const wsRef = XLSX.utils.json_to_sheet(refRows);
      wsRef['!cols'] = [{ wch: 24 }, { wch: 16 }];
      XLSX.utils.book_append_sheet(wb, wsRef, 'Valid_Categories');

      const guideRows = [
        { Column: 'Item Name', Required: 'Yes', Notes: 'Competition program name' },
        { Column: 'Category', Required: 'Yes', Notes: 'Category Name or Code (any case, spaces or hyphens accepted)' },
        { Column: 'Item Code', Required: 'Optional', Notes: 'Program code e.g. A101, S101' },
        { Column: 'Type', Required: 'Optional', Notes: 'Individual, Group, General, or Kulliyya (any case accepted; default: Individual)' },
        { Column: 'Stage Type', Required: 'Optional', Notes: 'Stage / Non-Stage (STAGE, NON STAGE, Off-Stage, lowercase — all auto-corrected!)' },
        { Column: 'Slots', Required: 'Optional', Notes: 'Max participants per team (default: 1)' },
        { Column: 'Song/Topic', Required: 'Optional', Notes: 'Yes / No — if teams must pre-register song or speech topic' }
      ];
      const wsGuide = XLSX.utils.json_to_sheet(guideRows);
      wsGuide['!cols'] = [{ wch: 15 }, { wch: 12 }, { wch: 66 }];
      XLSX.utils.book_append_sheet(wb, wsGuide, 'Instructions');

      XLSX.writeFile(wb, `${activeWing}_Items_Bulk_Template.xlsx`);
      notify(`✅ ${activeWing} Sample Excel template downloaded!`);
    } catch (err) {
      notify('Error creating template: ' + err.message, true);
    }
  };

  // =========================================================
  // 5. FLEXIBLE EXCEL COLUMN PARSER & VALIDATOR
  // =========================================================
  function extractCell(obj, patterns, excludeRx) {
    const keys = Object.keys(obj);
    for (const pat of patterns) {
      const k = keys.find(key => {
        const cleanKey = String(key).trim();
        if (excludeRx && excludeRx.test(cleanKey)) return false;
        return pat.test(cleanKey);
      });
      if (k !== undefined && obj[k] !== undefined && String(obj[k]).trim() !== '') {
        return String(obj[k]).trim();
      }
    }
    return '';
  }

  function buildValidatedRows(rawObjects) {
    const existingKeys = new Set();
    const existingCodes = new Set();

    existingItems.forEach(it => {
      const nKey = `${normCompact(it.name)}__${String(it.category_id || '')}`;
      existingKeys.add(nKey);
      const cKey = normCompact(it.item_code);
      if (cKey) existingCodes.add(cKey);
    });

    const seenInFile = new Set();
    const seenCodesInFile = new Set();

    return rawObjects
      .map((obj, idx) => {
        const codeRaw = extractCell(
          obj,
          [/^(item[\s._-]*code|program[\s._-]*code|event[\s._-]*code|code|കോഡ്)$/i, /code/i],
          /categor|cat|team/i
        );
        const nameRaw = extractCell(
          obj,
          [/^(item[\s._-]*name|program[\s._-]*name|event[\s._-]*name|program|item|event|name|പരിപാടി|ഇനം)$/i, /(item|program|event).*name/i],
          /categor|cat|team|stage/i
        );
        const catRaw = extractCell(
          obj,
          [/^(category|cat|category[\s._-]*name|category[\s._-]*code|section|വിഭാഗം|കാറ്റഗറി)$/i, /categor|cat/i]
        );
        const stageRaw = extractCell(
          obj,
          [
            /^(stage[\s._\/-]*type|stage[\s._\/-]*(?:or[\s._\/-]*)?non[\s._\/-]*stage|stage[\s._\/-]*off[\s._\/-]*stage|venue[\s._\/-]*type|stage|സ്റ്റേജ്)$/i,
            /stage/i
          ],
          /name|code/i
        );
        const typeRaw = extractCell(
          obj,
          [
            /^(item[\s._-]*type|program[\s._-]*type|event[\s._-]*type|type|mode|individual[\s._\/-]*group|തരം)$/i,
            /type/i
          ],
          /stage/i
        );
        const slotsRaw = extractCell(
          obj,
          [/^(slots?|max[\s._-]*per[\s._-]*team|max[\s._-]*entries|max[\s._-]*participants|entries[\s._-]*per[\s._-]*team|participants[\s._-]*per[\s._-]*team|limit|count)$/i, /slot|max.*team|per.*team/i]
        );
        const preRegRaw = extractCell(
          obj,
          [/^(song[\s._\/-]*topic|pre[\s._-]*reg|requires[\s._-]*item[\s._-]*details|item[\s._-]*details|song[\s._-]*required)$/i, /song|topic|pre.?reg/i]
        );
        const timeRaw = extractCell(
          obj,
          [/^(time[\s._-]*limit|duration|time|സമയം)$/i]
        );
        const conceptRaw = extractCell(
          obj,
          [/^(concept[\s._-]*note|concept|rules|guidelines|കൺസപ്റ്റ്\s*നോട്ട്)$/i]
        );

        if (!nameRaw && !codeRaw && !catRaw && !stageRaw && !typeRaw) return null;

        const normType = normalizeItemType(typeRaw);
        const normStage = normalizeStageType(stageRaw);
        const slots = normalizeSlots(slotsRaw);
        const requiresDetails = normalizeBool(preRegRaw);

        // Smart Category resolution (if blank for General/Kulliyya, try matching a General/Kulliyya category)
        let catObj = matchCategory(catRaw);
        if (!catObj && !catRaw && (normType === 'General' || normType === 'Kulliyya')) {
          catObj = matchCategory(normType);
        }

        let status = 'ok';
        let reason = 'Ready';

        if (!nameRaw) {
          status = 'error';
          reason = 'Item Name is missing';
        } else if (!catObj) {
          status = 'error';
          reason = catRaw ? `Category "${catRaw}" not found` : 'Category is missing';
        } else {
          const itemKey = `${normCompact(nameRaw)}__${String(catObj.id)}`;
          const cKey = normCompact(codeRaw);
          if (existingKeys.has(itemKey) || (cKey && existingCodes.has(cKey))) {
            status = 'duplicate';
            reason = 'Already exists';
          } else if (seenInFile.has(itemKey) || (cKey && seenCodesInFile.has(cKey))) {
            status = 'duplicate';
            reason = 'Duplicate row in file';
          } else {
            seenInFile.add(itemKey);
            if (cKey) seenCodesInFile.add(cKey);
          }
        }

        return {
          rowNo: idx + 1,
          code: codeRaw,
          name: nameRaw,
          catObj,
          catRaw,
          stageRaw,
          stageType: normStage,
          typeRaw,
          itemType: normType,
          slots,
          requiresDetails,
          timeLimit: timeRaw,
          conceptNote: conceptRaw,
          status,
          reason
        };
      })
      .filter(Boolean);
  }

  // =========================================================
  // 6. BULK INSERT WITH AUTOMATIC SCHEMA FALLBACK
  // =========================================================
  async function insertItemsBatch(rows) {
    const hasAnyCode = rows.some(r => r.code);
    const hasAnyPreReg = rows.some(r => r.requiresDetails);
    const hasAnyTime = rows.some(r => r.timeLimit);
    const hasAnyConcept = rows.some(r => r.conceptNote);

    let records = rows.map(r => {
      const rec = {
        name: r.name,
        category_id: r.catObj.id,
        type: normalizeItemType(r.itemType),
        stage_type: normalizeStageType(r.stageType),
        wing: activeWing,
        max_per_team: r.slots
      };
      if (hasAnyCode && r.code) rec.item_code = r.code;
      if (hasAnyPreReg) rec.requires_item_details = Boolean(r.requiresDetails);
      if (hasAnyTime && r.timeLimit) rec.time_limit = r.timeLimit;
      if (hasAnyConcept && r.conceptNote) rec.concept_note = r.conceptNote;
      return rec;
    });

    const chunkSize = 50;
    let saved = 0;

    for (let i = 0; i < records.length; i += chunkSize) {
      let chunk = records.slice(i, i + chunkSize);
      let attempts = 0;

      while (attempts < 6) {
        attempts++;
        const { error } = await db.from('items').insert(chunk);
        if (!error) {
          saved += chunk.length;
          break;
        }
        const msg = String(error.message || '');
        const colMatch = msg.match(/Could not find the '([^']+)' column/i) ||
                         msg.match(/column "([^"]+)" of relation "items" does not exist/i);
        if (colMatch && colMatch[1] && colMatch[1] !== 'name' && colMatch[1] !== 'category_id') {
          const badCol = colMatch[1];
          records.forEach(r => { delete r[badCol]; });
          chunk = records.slice(i, i + chunkSize);
        } else {
          throw error;
        }
      }
    }

    return saved;
  }

  // =========================================================
  // 7. BULK UPLOAD MODAL
  // =========================================================
  async function openBulkModal() {
    document.getElementById('biModalWrap')?.remove();
    parsedRows = [];
    skipDuplicates = true;

    await loadReferenceData();

    if (categoriesList.length === 0) {
      notify('Please add Categories in "3. Categories" first!', true);
      return;
    }

    const wrap = document.createElement('div');
    wrap.id = 'biModalWrap';
    wrap.className = 'bi-backdrop';
    wrap.innerHTML = `
      <div class="bi-modal">
        <div class="bi-modal-head">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:900;">📊 ${wingIcon} Bulk Upload ${activeWing} Programs (Excel / CSV)</h3>
            <p style="margin:3px 0 0;font-size:12px;opacity:0.75;">
              Auto-corrects ALL CAPS, lowercase, spaces &amp; hyphens (e.g. <code>STAGE</code> / <code>NON STAGE</code> / <code>Off-Stage</code> → <strong>Stage</strong> / <strong>Non-Stage</strong>)
            </p>
          </div>
          <button type="button" id="biCloseX"
            style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div class="bi-modal-body">
          <div id="biDropZone" class="bi-dropzone">
            <input id="biFileInput" type="file" accept=".xlsx,.xls,.csv" style="display:none;" />
            <div style="font-size:32px;margin-bottom:6px;">📂</div>
            <div style="font-weight:800;font-size:14px;">Click to Choose Excel / CSV File (or Drag &amp; Drop here)</div>
            <div style="font-size:11.5px;opacity:0.76;margin-top:4px;">
              Required: <strong>Item Name</strong>, <strong>Category</strong> &nbsp;•&nbsp; Optional: <strong>Item Code</strong>, <strong>Type</strong>, <strong>Stage Type</strong>, <strong>Slots</strong>, <strong>Song/Topic</strong>
            </div>
            <div style="margin-top:12px;display:flex;justify-content:center;gap:8px;flex-wrap:wrap;">
              <button type="button" id="biPickFileBtn" class="bi-btn primary">📁 Select Excel / CSV</button>
              <button type="button" id="biDlTplBtn" class="bi-btn green">⬇️ Download Sample Excel</button>
            </div>
          </div>

          <div id="biPreviewWrap" style="display:none;">
            <div id="biSummaryBar" class="bi-summary"></div>
            <div class="bi-table-wrap">
              <table class="bi-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Code</th>
                    <th>Program Name</th>
                    <th>Category</th>
                    <th>Type</th>
                    <th>Stage / Non-Stage</th>
                    <th>Slots</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody id="biPreviewBody"></tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="bi-modal-foot">
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;cursor:pointer;">
            <input id="biSkipDupChk" type="checkbox" checked style="width:15px;height:15px;accent-color:#4f46e5;" />
            Skip duplicate programs automatically
          </label>
          <div style="display:flex;gap:8px;align-items:center;">
            <button type="button" id="biCancelBtn" class="bi-btn">Cancel</button>
            <button type="button" id="biUploadConfirmBtn" class="bi-btn primary" disabled>🚀 Upload Programs</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);

    const fileInput = document.getElementById('biFileInput');
    const dropZone = document.getElementById('biDropZone');
    const skipDupChk = document.getElementById('biSkipDupChk');
    const uploadBtn = document.getElementById('biUploadConfirmBtn');

    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('biCloseX').onclick = () => wrap.remove();
    document.getElementById('biCancelBtn').onclick = () => wrap.remove();
    document.getElementById('biDlTplBtn').onclick = e => { e.stopPropagation(); window.biDownloadSampleExcel(); };

    function renderPreview() {
      const previewWrap = document.getElementById('biPreviewWrap');
      const summaryBar = document.getElementById('biSummaryBar');
      const tbody = document.getElementById('biPreviewBody');

      if (!parsedRows.length) {
        previewWrap.style.display = 'none';
        uploadBtn.disabled = true;
        uploadBtn.textContent = '🚀 Upload Programs';
        return;
      }

      const okRows = parsedRows.filter(r => r.status === 'ok');
      const dupRows = parsedRows.filter(r => r.status === 'duplicate');
      const errRows = parsedRows.filter(r => r.status === 'error');
      const uploadable = skipDuplicates ? okRows : [...okRows, ...dupRows];

      previewWrap.style.display = 'block';
      summaryBar.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <span>Total Rows: <strong>${parsedRows.length}</strong></span>
          <span class="bi-badge bi-b-ok">✅ Ready: ${okRows.length}</span>
          ${dupRows.length ? `<span class="bi-badge bi-b-dup">⚠️ Duplicates: ${dupRows.length}</span>` : ''}
          ${errRows.length ? `<span class="bi-badge bi-b-err">❌ Errors: ${errRows.length}</span>` : ''}
        </div>
        <span style="font-size:11.5px;opacity:0.75;">Target Wing: <strong>${wingIcon} ${activeWing}</strong></span>
      `;

      tbody.innerHTML = parsedRows.map(r => {
        const cls = r.status === 'ok' ? 'bi-b-ok' : (r.status === 'duplicate' ? 'bi-b-dup' : 'bi-b-err');
        const icon = r.status === 'ok' ? '✅' : (r.status === 'duplicate' ? '⚠️' : '❌');
        return `
          <tr>
            <td>${r.rowNo}</td>
            <td style="font-family:ui-monospace,monospace;font-weight:800;">${esc(r.code || '—')}</td>
            <td style="font-weight:800;">
              ${esc(r.name || '—')}
              ${r.requiresDetails ? ' <span class="bi-badge bi-b-dup">🎵 Song/Topic</span>' : ''}
            </td>
            <td>${r.catObj ? esc(r.catObj.name) : `<span style="color:#b91c1c;">${esc(r.catRaw || 'Missing')}</span>`}</td>
            <td><span class="bi-badge bi-b-purple">${esc(r.itemType)}</span></td>
            <td>
              <span class="bi-badge ${r.stageType === 'Non-Stage' ? 'bi-b-dup' : 'bi-b-blue'}">
                ${r.stageType === 'Non-Stage' ? '✍️ Non-Stage' : '🎭 Stage'}
              </span>
            </td>
            <td style="text-align:center;font-weight:800;">${r.slots}</td>
            <td><span class="bi-badge ${cls}">${icon} ${esc(r.reason)}</span></td>
          </tr>
        `;
      }).join('');

      uploadBtn.disabled = uploadable.length === 0;
      uploadBtn.textContent = uploadable.length > 0
        ? `🚀 Upload ${uploadable.length} ${activeWing} Program${uploadable.length > 1 ? 's' : ''}`
        : '🚀 Nothing to Upload';
    }

    async function handleFile(file) {
      if (!file) return;
      try {
        const XLSX = await ensureSheetJS();
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const sheetName = wb.SheetNames[0];
        if (!sheetName) throw new Error('No data found in the file.');
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: '' });
        if (!rows.length) {
          notify('No rows found in the Excel file.', true);
          return;
        }
        parsedRows = buildValidatedRows(rows);
        renderPreview();
      } catch (err) {
        notify('Error reading file: ' + err.message, true);
      }
    }

    document.getElementById('biPickFileBtn').onclick = e => { e.stopPropagation(); fileInput.click(); };
    dropZone.onclick = () => fileInput.click();
    fileInput.onchange = e => {
      if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
      e.target.value = '';
    };

    dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag'));
    dropZone.addEventListener('drop', e => {
      e.preventDefault();
      dropZone.classList.remove('drag');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
    });

    skipDupChk.onchange = () => {
      skipDuplicates = skipDupChk.checked;
      renderPreview();
    };

    uploadBtn.onclick = async () => {
      const targetRows = parsedRows.filter(r =>
        r.status === 'ok' || (!skipDuplicates && r.status === 'duplicate')
      );
      if (!targetRows.length) return;

      uploadBtn.disabled = true;
      uploadBtn.textContent = `Uploading ${targetRows.length} programs...`;

      try {
        const count = await insertItemsBatch(targetRows);
        wrap.remove();
        notify(`✅ ${count} ${activeWing} programs uploaded successfully!`);

        for (const fn of ['loadItems', 'loadAllData', 'loadDashboard']) {
          if (typeof window[fn] === 'function') {
            try { await window[fn](); } catch (_) {}
          }
        }
      } catch (err) {
        notify('Upload failed: ' + err.message, true);
        uploadBtn.disabled = false;
        renderPreview();
      }
    };
  }

  // =========================================================
  // 8. MOUNT BULK UPLOAD BAR INSIDE 4. ITEMS TAB
  // =========================================================
  function mountBulkBar() {
    const sec = document.getElementById('section-items');
    if (!sec || document.getElementById('biPanelBox')) return;

    const box = document.createElement('div');
    box.id = 'biPanelBox';
    box.innerHTML = `
      <div class="bi-head">
        <div>
          <div class="bi-title">📊 ${wingIcon} Excel / CSV Bulk Import — ${activeWing} Programs</div>
          <div class="bi-sub">
            Accepts any letter case, spacing or hyphen style (<code>STAGE</code>, <code>NON STAGE</code>, <code>Off-Stage</code>, <code>GROUP</code>, etc. are auto-corrected!)
          </div>
        </div>
        <div class="bi-actions">
          <button type="button" id="biQuickTplBtn" class="bi-btn green">⬇️ Sample Excel</button>
          <button type="button" id="biOpenModalBtn" class="bi-btn primary">📤 Bulk Upload Programs</button>
        </div>
      </div>
    `;

    const form = sec.querySelector('form');
    if (form && form.parentNode === sec) {
      form.insertAdjacentElement('afterend', box);
    } else {
      const heading = sec.querySelector('h2, h3');
      if (heading && heading.parentNode === sec) {
        heading.insertAdjacentElement('afterend', box);
      } else {
        sec.insertBefore(box, sec.firstChild);
      }
    }

    document.getElementById('biQuickTplBtn').onclick = window.biDownloadSampleExcel;
    document.getElementById('biOpenModalBtn').onclick = openBulkModal;
  }

  function boot() {
    injectStyles();
    mountBulkBar();
    setTimeout(mountBulkBar, 500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();