// bulk-items.js - Complete Bulk Upload Competition Items via Excel / CSV or Quick Copy-Paste inside 4. Items
// Preserves ALL original functions (Copy-Paste, Default Category, Schema Auto-Detect, Sample Excel)
// + Full Case/Hyphen/Space Auto-Normalization & Smart items_stage_type_check Fallback
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__biItemsLoaded) return;
  window.__biItemsLoaded = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const wingIcon = activeWing === 'Sports' ? '⚽' : '🎨';

  let categoriesList = [];
  let allExistingItems = [];
  let existingItems = [];
  let parsedRows = [];
  let skipDuplicates = true;
  let activeTab = 'excel'; // 'excel' | 'paste'
  let bypassStageSanitizer = false;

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
      s.onerror = () => reject(new Error('Could not load Excel library. Check internet connection.'));
      document.head.appendChild(s);
    });
    return window.XLSX;
  }

  // =========================================================
  // 1. UNIVERSAL SMART NORMALIZERS (ALL CAPS, lowercase, hyphen/no-hyphen, spaces)
  // =========================================================
  function normCompact(v) {
    return String(v ?? '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u0D00-\u0D7F]+/g, '');
  }

  function normalizeType(raw) {
    const c = normCompact(raw);
    if (!c) return 'Individual';
    if (c.startsWith('kulliy') || c.startsWith('kuliy') || c.includes('കുല്ലിയ')) return 'Kulliyya';
    if (c === 'gen' || c.startsWith('general') || c.includes('ജനറൽ') || c.includes('ജനറല്')) return 'General';
    if (c === 'g' || c === 'grp' || c.startsWith('group') || c.startsWith('team') || c.includes('ഗ്രൂപ്പ്') || c.includes('ടീം')) return 'Group';
    return 'Individual';
  }

  function normalizeStageType(raw) {
    const c = normCompact(raw);
    if (!c) return 'Stage';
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
      c.includes('സ്റ്റേജിതര') ||
      c.includes('writing') ||
      c.includes('drawing')
    ) {
      return 'Non-Stage';
    }
    return 'Stage';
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

  // Global Safety Net: Automatically sanitize stage_type & type on manual or bulk items POST/PATCH
  const prevFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    if (!bypassStageSanitizer && (method === 'POST' || method === 'PATCH') &&
        /\/rest\/v1\/items(\?|$)/.test(rawUrl) && init && typeof init.body === 'string') {
      try {
        const parsed = JSON.parse(init.body);
        const fixRow = row => {
          if (!row || typeof row !== 'object') return;
          if ('stage_type' in row) row.stage_type = normalizeStageType(row.stage_type);
          if ('type' in row && row.type !== undefined) row.type = normalizeType(row.type);
          if ('item_type' in row && row.item_type !== undefined) row.item_type = normalizeType(row.item_type);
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
    if (document.getElementById('bulkItemsStyles')) return;
    const style = document.createElement('style');
    style.id = 'bulkItemsStyles';
    style.textContent = `
      #biPanelBox {
        margin: 16px 0 18px;
        padding: 16px 18px;
        border-radius: 18px;
        border: 1.5px dashed #a5b4fc;
        background: linear-gradient(135deg, rgba(238, 242, 255, 0.72) 0%, rgba(255, 255, 255, 0.94) 100%);
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      body[data-fest-wing="Sports"] #biPanelBox {
        border-color: #6ee7b7;
        background: linear-gradient(135deg, rgba(236, 253, 245, 0.78) 0%, rgba(255, 255, 255, 0.94) 100%);
      }
      body.fest-dark #biPanelBox {
        background: rgba(15, 23, 42, 0.86);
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
        display: flex;
        align-items: center;
        gap: 8px;
      }
      body[data-fest-wing="Sports"] .bi-title { color: #064e3b; }
      body.fest-dark .bi-title { color: #f8fafc; }
      .bi-sub {
        font-size: 12px;
        color: #64748b;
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
        color: #1e293b !important;
        -webkit-text-fill-color: #1e293b !important;
        font-size: 12px;
        font-weight: 700;
        padding: 8px 13px;
        border-radius: 11px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        transition: all 0.15s ease;
      }
      html body button.bi-btn[type="button"]:hover {
        transform: translateY(-1px);
        border-color: #4f46e5 !important;
        color: #4f46e5 !important;
        -webkit-text-fill-color: #4f46e5 !important;
      }
      html body button.bi-btn.primary[type="button"] {
        border: none !important;
        background-color: #4f46e5 !important;
        background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
        box-shadow: 0 6px 14px -4px rgba(79, 70, 229, 0.4);
      }
      html body[data-fest-wing="Sports"] button.bi-btn.primary[type="button"] {
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        box-shadow: 0 6px 14px -4px rgba(5, 150, 105, 0.4);
      }
      html body button.bi-btn.primary[type="button"]:hover {
        filter: brightness(1.08);
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body button.bi-btn.green[type="button"] {
        background-color: #ecfdf5 !important;
        border-color: #a7f3d0 !important;
        color: #047857 !important;
        -webkit-text-fill-color: #047857 !important;
      }
      html body button.bi-btn[type="button"]:disabled {
        opacity: 0.55;
        cursor: not-allowed;
        transform: none;
      }
      body.fest-dark button.bi-btn:not(.primary)[type="button"] {
        background-color: #1e293b !important;
        border-color: #334155 !important;
        color: #e2e8f0 !important;
        -webkit-text-fill-color: #e2e8f0 !important;
      }

      /* Modal */
      .bi-backdrop {
        position: fixed;
        inset: 0;
        z-index: 10095;
        background: rgba(2, 6, 23, 0.74);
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
        max-width: 940px;
        max-height: 92vh;
        display: flex;
        flex-direction: column;
        border-radius: 22px;
        box-shadow: 0 28px 64px rgba(0, 0, 0, 0.45);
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
      .bi-tabs {
        display: inline-flex;
        gap: 6px;
        padding: 4px;
        border-radius: 12px;
        background: #f1f5f9;
        margin-bottom: 14px;
      }
      body.fest-dark .bi-tabs { background: #1e293b; }
      html body button.bi-tab[type="button"] {
        border: none !important;
        background-color: transparent !important;
        color: #475569 !important;
        -webkit-text-fill-color: #475569 !important;
        font-size: 12.5px;
        font-weight: 800;
        padding: 7px 14px;
        border-radius: 9px;
        cursor: pointer;
      }
      html body button.bi-tab.active[type="button"] {
        background-color: #4f46e5 !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body[data-fest-wing="Sports"] button.bi-tab.active[type="button"] {
        background-color: #059669 !important;
      }
      body.fest-dark button.bi-tab:not(.active)[type="button"] {
        color: #cbd5e1 !important;
        -webkit-text-fill-color: #cbd5e1 !important;
      }

      .bi-dropzone {
        border: 2px dashed #cbd5e1;
        border-radius: 16px;
        padding: 24px 16px;
        text-align: center;
        background: #f8fafc;
        cursor: pointer;
        transition: all 0.18s ease;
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

      .bi-table-wrap {
        max-height: 290px;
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
  // 3. SCHEMA AUTO-DETECTION & DB HELPERS
  // =========================================================
  async function loadReferenceData() {
    if (typeof db === 'undefined') return;
    const [cRes, iRes] = await Promise.all([
      db.from('categories').select('*').order('name', { ascending: true }),
      db.from('items').select('*')
    ]);
    categoriesList = Array.isArray(cRes.data) ? cRes.data : [];
    allExistingItems = Array.isArray(iRes.data) ? iRes.data : [];
    existingItems = allExistingItems.filter(it => (it.wing || 'Arts') === activeWing);
  }

  async function detectItemsSchema() {
    const cols = new Set();

    // 1. Inspect existing row if present (across Arts or Sports)
    if (allExistingItems.length > 0) {
      Object.keys(allExistingItems[0]).forEach(k => cols.add(k));
    }

    // 2. If table is empty, inspect Supabase PostgREST OpenAPI spec
    if (cols.size === 0) {
      try {
        const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
        const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
        if (baseUrl && apiKey) {
          const res = await prevFetch(baseUrl + '/rest/v1/', {
            headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey }
          });
          if (res.ok) {
            const spec = await res.json();
            const props = spec && spec.definitions && spec.definitions.items && spec.definitions.items.properties;
            if (props) Object.keys(props).forEach(k => cols.add(k));
          }
        }
      } catch (_) {}
    }

    return {
      cols,
      typeCol: ['item_type', 'type', 'program_type', 'event_type', 'kind'].find(k => cols.has(k)) || (cols.size === 0 ? 'item_type' : null),
      maxCol: ['max_per_team', 'max_entries', 'max_participants', 'max_limit'].find(k => cols.has(k)) || null,
      hasIsGroup: cols.has('is_group'),
      hasStageType: cols.size === 0 || cols.has('stage_type'),
      hasItemCode: cols.size === 0 || cols.has('item_code'),
      hasWing: cols.size === 0 || cols.has('wing'),
      hasReqDetails: cols.has('requires_item_details'),
      hasTimeLimit: cols.has('time_limit'),
      hasConceptNote: cols.has('concept_note')
    };
  }

  // =========================================================
  // 4. SAMPLE EXCEL TEMPLATE DOWNLOAD (WITH CATEGORIES SHEET)
  // =========================================================
  window.biDownloadSampleExcel = async function () {
    try {
      const XLSX = await ensureSheetJS();
      await loadReferenceData();

      const cat1 = categoriesList[0] ? (categoriesList[0].code || categoriesList[0].name) : 'SJ';
      const cat2 = categoriesList[1] ? (categoriesList[1].code || categoriesList[1].name) : cat1;

      const sampleRows = activeWing === 'Sports'
        ? [
            { 'Item Code': 'S101', 'Item Name': '100m Race', 'Category': cat1, 'Type': 'Individual', 'Stage Type': 'Stage', 'Max Per Team': 2 },
            { 'Item Code': 'S102', 'Item Name': 'Long Jump', 'Category': cat1, 'Type': 'Individual', 'Stage Type': 'Non-Stage', 'Max Per Team': 2 },
            { 'Item Code': 'S103', 'Item Name': '4x100m Relay', 'Category': cat2, 'Type': 'Group', 'Stage Type': 'Stage', 'Max Per Team': 1 },
            { 'Item Code': 'S104', 'Item Name': 'Football', 'Category': cat2, 'Type': 'General', 'Stage Type': 'Stage', 'Max Per Team': 1 }
          ]
        : [
            { 'Item Code': 'A101', 'Item Name': 'Mappilappattu', 'Category': cat1, 'Type': 'Individual', 'Stage Type': 'Stage', 'Max Per Team': 2, 'Song/Topic': 'Yes' },
            { 'Item Code': 'A102', 'Item Name': 'Essay Writing', 'Category': cat1, 'Type': 'Individual', 'Stage Type': 'Non-Stage', 'Max Per Team': 2, 'Song/Topic': 'No' },
            { 'Item Code': 'A103', 'Item Name': 'Oppana', 'Category': cat2, 'Type': 'Group', 'Stage Type': 'Stage', 'Max Per Team': 1, 'Song/Topic': 'Yes' },
            { 'Item Code': 'A104', 'Item Name': 'Quiz', 'Category': cat2, 'Type': 'General', 'Stage Type': 'Stage', 'Max Per Team': 1, 'Song/Topic': 'No' },
            { 'Item Code': 'A105', 'Item Name': 'Kulliyya Debate', 'Category': cat2, 'Type': 'Kulliyya', 'Stage Type': 'Stage', 'Max Per Team': 1, 'Song/Topic': 'No' }
          ];

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(sampleRows);
      ws['!cols'] = [
        { wch: 12 }, { wch: 26 }, { wch: 18 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 12 }
      ];
      XLSX.utils.book_append_sheet(wb, ws, `${activeWing}_Items`);

      const catRefRows = categoriesList.length > 0
        ? categoriesList.map(c => ({ 'Category Name': c.name, 'Category Code': c.code || '' }))
        : [{ 'Category Name': 'Add categories in "3. Categories" first', 'Category Code': '' }];
      const wsCat = XLSX.utils.json_to_sheet(catRefRows);
      wsCat['!cols'] = [{ wch: 28 }, { wch: 16 }];
      XLSX.utils.book_append_sheet(wb, wsCat, 'Valid_Categories');

      const guideRows = [
        { Column: 'Item Code', Allowed: 'Any short code (Optional, e.g. A101, S201)' },
        { Column: 'Item Name', Allowed: 'Program Name (Required)' },
        { Column: 'Category', Allowed: 'Category Name OR Code (any letter case, space or hyphen accepted)' },
        { Column: 'Type', Allowed: 'Individual | Group | General | Kulliyya (any case accepted; Default: Individual)' },
        { Column: 'Stage Type', Allowed: 'Stage | Non-Stage (STAGE, NON STAGE, Off-Stage, lowercase — all auto-corrected!)' },
        { Column: 'Max Per Team', Allowed: 'Number of slots per team (Optional, Default: 1)' },
        { Column: 'Song/Topic', Allowed: 'Yes | No (Optional — if teams must pre-register song/speech topic)' }
      ];
      const wsGuide = XLSX.utils.json_to_sheet(guideRows);
      wsGuide['!cols'] = [{ wch: 16 }, { wch: 68 }];
      XLSX.utils.book_append_sheet(wb, wsGuide, 'Instructions');

      XLSX.writeFile(wb, `${activeWing}_Items_Bulk_Template.xlsx`);
      notify(`${activeWing} sample Excel template downloaded!`);
    } catch (err) {
      notify('Error creating template: ' + err.message, true);
    }
  };

  // =========================================================
  // 5. SMART PARSING & VALIDATION (EXCEL / CSV / COPY-PASTE)
  // =========================================================
  function matchCategory(rawVal, defaultCatId) {
    const c = normCompact(rawVal);
    if (!c) {
      if (defaultCatId) return categoriesList.find(cat => String(cat.id) === String(defaultCatId)) || null;
      return null;
    }
    return (
      categoriesList.find(cat => normCompact(cat.code) === c && normCompact(cat.code).length > 0) ||
      categoriesList.find(cat => normCompact(cat.name) === c) ||
      categoriesList.find(cat => {
        const cn = normCompact(cat.name);
        return cn.length >= 3 && (c.includes(cn) || cn.includes(c));
      }) ||
      null
    );
  }

  function extractCell(obj, patterns, excludeRx) {
    const keys = Object.keys(obj);
    for (const pat of patterns) {
      const k = keys.find(key => {
        const cleanKey = String(key).trim();
        if (excludeRx && excludeRx.test(cleanKey)) return false;
        return pat.test(cleanKey);
      });
      if (k !== undefined && obj[k] !== undefined && String(obj[k]).trim() !== '') {
        return obj[k];
      }
    }
    return '';
  }

  function buildValidatedRows(rawObjects, defaultCatId) {
    const existingSet = new Set(
      existingItems.map(it => `${normCompact(it.name)}__${String(it.category_id || '')}`)
    );
    const seenInBatch = new Set();

    return rawObjects
      .map((obj, idx) => {
        const name = String(extractCell(
          obj,
          [/^(item[\s._-]*name|program[\s._-]*name|event[\s._-]*name|program|item|event|name|പരിപാടി|ഇനം)$/i, /(item|program|event).*name/i],
          /categor|cat|team|stage/i
        )).trim();

        const code = String(extractCell(
          obj,
          [/^(item[\s._-]*code|program[\s._-]*code|event[\s._-]*code|code|കോഡ്)$/i, /code/i],
          /categor|cat|team/i
        )).trim().toUpperCase();

        const catRaw = String(extractCell(
          obj,
          [/^(category|cat|category[\s._-]*code|category[\s._-]*name|section|വിഭാഗം|കാറ്റഗറി)$/i, /categor|cat/i]
        )).trim();

        const typeRaw = extractCell(
          obj,
          [/^(item[\s._-]*type|type|program[\s._-]*type|event[\s._-]*type|kind|mode|individual[\s._\/-]*group|തരം)$/i, /type/i],
          /stage/i
        );

        const stageRaw = extractCell(
          obj,
          [/^(stage[\s._\/-]*type|stage[\s._\/-]*(?:or[\s._\/-]*)?non[\s._\/-]*stage|stage[\s._\/-]*off[\s._\/-]*stage|venue[\s._\/-]*type|stage|സ്റ്റേജ്)$/i, /stage/i],
          /name|code/i
        );

        const maxRaw = extractCell(
          obj,
          [/^(max[\s._-]*per[\s._-]*team|max[\s._-]*entries|max[\s._-]*participants|slots?|entries[\s._-]*per[\s._-]*team|max|limit)$/i, /max|slot/i]
        );

        const preRegRaw = extractCell(
          obj,
          [/^(song[\s._\/-]*topic|pre[\s._-]*reg|requires[\s._-]*item[\s._-]*details|item[\s._-]*details|song[\s._-]*required)$/i, /song|topic|pre.?reg/i]
        );

        const timeRaw = String(extractCell(obj, [/^(time[\s._-]*limit|duration|time|സമയം)$/i])).trim();
        const conceptRaw = String(extractCell(obj, [/^(concept[\s._-]*note|concept|rules|guidelines|കൺസപ്റ്റ്\s*നോട്ട്)$/i])).trim();

        if (!name && !code && !catRaw) return null;

        const type = normalizeType(typeRaw);
        const stageType = normalizeStageType(stageRaw);
        const maxPerTeam = normalizeSlots(maxRaw);
        const requiresDetails = normalizeBool(preRegRaw);

        let cat = matchCategory(catRaw, defaultCatId);
        if (!cat && !catRaw && (type === 'General' || type === 'Kulliyya')) {
          cat = matchCategory(type, defaultCatId);
        }

        let status = 'ok';
        let reason = 'Ready';

        if (!name) {
          status = 'error';
          reason = 'Missing Item Name';
        } else if (!cat) {
          status = 'error';
          reason = catRaw ? `Unknown Category "${catRaw}"` : 'Missing Category';
        } else {
          const dupKey = `${normCompact(name)}__${String(cat.id)}`;
          if (existingSet.has(dupKey) || seenInBatch.has(dupKey)) {
            status = 'duplicate';
            reason = existingSet.has(dupKey) ? 'Already Exists' : 'Duplicate in File';
          } else {
            seenInBatch.add(dupKey);
          }
        }

        return {
          rowNo: idx + 1,
          code,
          name,
          catRaw,
          category: cat,
          type,
          stageType,
          maxPerTeam,
          requiresDetails,
          timeLimit: timeRaw,
          conceptNote: conceptRaw,
          status,
          reason
        };
      })
      .filter(Boolean);
  }

  function parsePastedText(text, defaultCatId) {
    const lines = String(text || '')
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean);

    if (!lines.length) return [];

    const splitLine = line => line.includes('\t')
      ? line.split('\t').map(s => s.trim())
      : line.split(',').map(s => s.trim());

    const firstCols = splitLine(lines[0]);
    const looksLikeHeader = firstCols.some(c =>
      /^(item[\s_-]*code|code|item[\s_-]*name|name|program|category|type|stage)/i.test(c)
    );

    let objects = [];
    if (looksLikeHeader && lines.length > 1) {
      const headers = firstCols;
      for (let i = 1; i < lines.length; i++) {
        const cols = splitLine(lines[i]);
        const rowObj = {};
        headers.forEach((h, idx) => { rowObj[h] = cols[idx] || ''; });
        objects.push(rowObj);
      }
    } else {
      objects = lines.map(line => {
        const cols = splitLine(line);
        if (cols.length === 1) return { 'Item Name': cols[0] };
        if (cols.length === 2) return { 'Item Name': cols[0], 'Category': cols[1] };
        const firstIsCode = cols[0].length <= 8 && /^[A-Za-z0-9\-_]+$/.test(cols[0]) && !matchCategory(cols[0], '');
        if (firstIsCode && cols.length >= 3) {
          return {
            'Item Code': cols[0],
            'Item Name': cols[1],
            'Category': cols[2],
            'Type': cols[3] || 'Individual',
            'Stage Type': cols[4] || 'Stage',
            'Max Per Team': cols[5] || 1
          };
        }
        return {
          'Item Name': cols[0],
          'Category': cols[1],
          'Type': cols[2] || 'Individual',
          'Stage Type': cols[3] || 'Stage',
          'Max Per Team': cols[4] || 1
        };
      });
    }

    return buildValidatedRows(objects, defaultCatId);
  }

  // =========================================================
  // 6. BULK INSERT WITH SCHEMA FALLBACK + STAGE CONSTRAINT AUTO-ADAPT
  // =========================================================
  async function insertItemsBatch(validRows) {
    const schema = await detectItemsSchema();

    const buildRecord = row => {
      const rec = {
        name: row.name,
        category_id: row.category.id
      };
      if (schema.hasWing) rec.wing = activeWing;
      if (schema.hasItemCode && row.code) rec.item_code = row.code;
      if (schema.hasStageType) rec.stage_type = normalizeStageType(row.stageType);
      if (schema.typeCol) rec[schema.typeCol] = normalizeType(row.type);
      if (schema.hasIsGroup) rec.is_group = row.type !== 'Individual';
      if (schema.maxCol) rec[schema.maxCol] = row.maxPerTeam;
      if (schema.hasReqDetails && row.requiresDetails) rec.requires_item_details = true;
      if (schema.hasTimeLimit && row.timeLimit) rec.time_limit = row.timeLimit;
      if (schema.hasConceptNote && row.conceptNote) rec.concept_note = row.conceptNote;
      return rec;
    };

    let records = validRows.map(buildRecord);

    // Alternate stage_type pairs if DB constraint uses a different spelling/case
    const stageStyleFallbacks = [
      { stage: 'Stage', nonStage: 'Non-Stage' },
      { stage: 'stage', nonStage: 'non-stage' },
      { stage: 'Stage', nonStage: 'Non Stage' },
      { stage: 'Stage', nonStage: 'Off-Stage' },
      { stage: 'STAGE', nonStage: 'NON-STAGE' },
      { stage: 'STAGE', nonStage: 'NON STAGE' },
      { stage: 'On-Stage', nonStage: 'Off-Stage' }
    ];
    let stageFallbackIdx = 0;

    const chunkSize = 50;
    let inserted = 0;

    try {
      for (let i = 0; i < records.length; i += chunkSize) {
        let chunk = records.slice(i, i + chunkSize);
        let attempts = 0;

        while (attempts < 10) {
          attempts++;
          const { error } = await db.from('items').insert(chunk);
          if (!error) {
            inserted += chunk.length;
            break;
          }

          const msg = String(error.message || '');

          // 1. Auto-drop any missing optional column and retry
          const colMatch = msg.match(/Could not find the '([^']+)' column/i) ||
                           msg.match(/column "([^"]+)" of relation "items" does not exist/i);
          if (colMatch && colMatch[1] && colMatch[1] !== 'name' && colMatch[1] !== 'category_id') {
            const badCol = colMatch[1];
            records.forEach(r => { delete r[badCol]; });
            chunk = records.slice(i, i + chunkSize);
            continue;
          }

          // 2. If DB's items_stage_type_check uses a different casing/hyphen style, adapt automatically!
          if (/items_stage_type_check/i.test(msg) && stageFallbackIdx + 1 < stageStyleFallbacks.length) {
            stageFallbackIdx++;
            const pair = stageStyleFallbacks[stageFallbackIdx];
            bypassStageSanitizer = true;
            records.forEach((r, idx) => {
              if ('stage_type' in r) {
                const isNon = validRows[idx].stageType === 'Non-Stage';
                r.stage_type = isNon ? pair.nonStage : pair.stage;
              }
            });
            chunk = records.slice(i, i + chunkSize);
            continue;
          }

          throw error;
        }
      }
    } finally {
      bypassStageSanitizer = false;
    }

    return inserted;
  }

  // =========================================================
  // 7. BULK IMPORT MODAL UI (EXCEL / CSV + QUICK COPY-PASTE)
  // =========================================================
  async function openBulkModal() {
    document.getElementById('biModalWrap')?.remove();
    parsedRows = [];
    skipDuplicates = true;
    activeTab = 'excel';

    await loadReferenceData();

    const wrap = document.createElement('div');
    wrap.id = 'biModalWrap';
    wrap.className = 'bi-backdrop';
    wrap.innerHTML = `
      <div class="bi-modal">
        <div class="bi-modal-head">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:900;">📤 Bulk Upload ${wingIcon} ${activeWing} Programs</h3>
            <p style="margin:3px 0 0;font-size:12px;opacity:0.75;">
              Upload multiple ${activeWing} items from Excel / CSV or Copy-Paste — auto-corrects ALL CAPS, lowercase, spaces &amp; hyphens
            </p>
          </div>
          <button type="button" id="biCloseX"
            style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div class="bi-modal-body">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
            <div class="bi-tabs" style="margin:0;">
              <button type="button" class="bi-tab active" data-bitab="excel">📊 Excel / CSV File</button>
              <button type="button" class="bi-tab" data-bitab="paste">📋 Quick Copy-Paste</button>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <label style="font-size:11.5px;font-weight:700;opacity:0.85;">Default Category (if blank):</label>
              <select id="biDefaultCat" style="border:1.5px solid #cbd5e1;border-radius:9px;padding:6px 10px;font-size:12px;font-weight:700;">
                <option value="">-- Require in File --</option>
                ${categoriesList.map(c => `<option value="${esc(c.id)}">${esc(c.name)}${c.code ? ' (' + esc(c.code) + ')' : ''}</option>`).join('')}
              </select>
            </div>
          </div>

          ${categoriesList.length === 0 ? `
            <div style="padding:10px 13px;border-radius:11px;background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;font-size:12px;font-weight:700;margin-bottom:12px;">
              ⚠️ No Categories found! Please add your categories in <strong>3. Categories</strong> first before uploading items.
            </div>
          ` : ''}

          <!-- TAB 1: EXCEL / CSV -->
          <div id="biTabExcel">
            <div id="biDropZone" class="bi-dropzone">
              <input id="biFileInput" type="file" accept=".xlsx,.xls,.csv" style="display:none;" />
              <div style="font-size:32px;margin-bottom:6px;">📂</div>
              <div style="font-weight:800;font-size:14px;">Click to Choose Excel / CSV File (or Drag &amp; Drop here)</div>
              <div style="font-size:11.5px;opacity:0.75;margin-top:4px;">
                Accepts any letter case or hyphen style: <code>STAGE</code> / <code>NON STAGE</code> / <code>Off-Stage</code> / <code>GROUP</code> / <code>SUB JUNIOR</code>
              </div>
              <div style="margin-top:12px;display:flex;justify-content:center;gap:8px;flex-wrap:wrap;">
                <button type="button" id="biPickFileBtn" class="bi-btn primary">📁 Select Excel / CSV</button>
                <button type="button" id="biDlTplBtn" class="bi-btn green">⬇️ Download Sample Excel</button>
              </div>
            </div>
          </div>

          <!-- TAB 2: QUICK PASTE -->
          <div id="biTabPaste" style="display:none;">
            <div style="font-size:12px;opacity:0.8;margin-bottom:6px;">
              Paste rows directly from Excel / Google Sheets, or type one program per line:<br>
              <code>Code, Program Name, Category, Type, Stage Type</code> &nbsp;<em>(e.g. <code>A101, Mappilappattu, SJ, Individual, STAGE</code>)</em>
            </div>
            <textarea id="biPasteInput" rows="6" placeholder="A101, Mappilappattu, SJ, Individual, STAGE&#10;A102, Essay Writing, SJ, Individual, NON STAGE&#10;A103, Oppana, J, GROUP, Stage"
              style="width:100%;border:1.5px solid #cbd5e1;border-radius:12px;padding:10px 12px;font-size:12.5px;font-family:ui-monospace,monospace;box-sizing:border-box;"></textarea>
            <div style="margin-top:8px;display:flex;justify-content:flex-end;">
              <button type="button" id="biParsePasteBtn" class="bi-btn primary">🔍 Preview Pasted Programs</button>
            </div>
          </div>

          <!-- PREVIEW SECTION -->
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
                    <th>Stage</th>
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
            Skip duplicate items already in ${activeWing}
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
    const defaultCatSel = document.getElementById('biDefaultCat');
    const pasteInp = document.getElementById('biPasteInput');
    const skipDupChk = document.getElementById('biSkipDupChk');
    const uploadBtn = document.getElementById('biUploadConfirmBtn');

    let lastRawExcelRows = null;

    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('biCloseX').onclick = () => wrap.remove();
    document.getElementById('biCancelBtn').onclick = () => wrap.remove();
    document.getElementById('biDlTplBtn').onclick = e => { e.stopPropagation(); window.biDownloadSampleExcel(); };

    // Tabs switch
    wrap.querySelectorAll('[data-bitab]').forEach(btn => {
      btn.onclick = () => {
        activeTab = btn.dataset.bitab;
        wrap.querySelectorAll('[data-bitab]').forEach(b => b.classList.toggle('active', b === btn));
        document.getElementById('biTabExcel').style.display = activeTab === 'excel' ? 'block' : 'none';
        document.getElementById('biTabPaste').style.display = activeTab === 'paste' ? 'block' : 'none';
      };
    });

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
        <span style="font-size:11.5px;opacity:0.75;">Target Mode: ${wingIcon} <strong>${activeWing}</strong></span>
      `;

      tbody.innerHTML = parsedRows.map(r => {
        const cls = r.status === 'ok' ? 'bi-b-ok' : (r.status === 'duplicate' ? 'bi-b-dup' : 'bi-b-err');
        const icon = r.status === 'ok' ? '✅' : (r.status === 'duplicate' ? '⚠️' : '❌');
        return `
          <tr>
            <td>${r.rowNo}</td>
            <td style="font-family:ui-monospace,monospace;font-weight:700;">${esc(r.code || '—')}</td>
            <td style="font-weight:700;">
              ${esc(r.name || '—')}
              ${r.requiresDetails ? ' <span class="bi-badge bi-b-dup">🎵 Song/Topic</span>' : ''}
            </td>
            <td>${r.category ? esc(r.category.name) : `<span style="color:#b91c1c;">${esc(r.catRaw || 'Missing')}</span>`}</td>
            <td>${esc(r.type)}</td>
            <td>${r.stageType === 'Non-Stage' ? '✍️ Non-Stage' : '🎭 Stage'}</td>
            <td style="text-align:center;font-weight:700;">${r.maxPerTeam}</td>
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
        if (!sheetName) throw new Error('Excel file has no sheets.');
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: '' });
        if (!rows.length) {
          notify('No data rows found in the selected file.', true);
          return;
        }
        lastRawExcelRows = rows;
        parsedRows = buildValidatedRows(rows, defaultCatSel.value);
        renderPreview();
      } catch (err) {
        notify('Could not read file: ' + err.message, true);
      }
    }

    document.getElementById('biPickFileBtn').onclick = e => { e.stopPropagation(); fileInput.click(); };
    dropZone.onclick = () => fileInput.click();
    fileInput.onchange = e => {
      handleFile(e.target.files && e.target.files[0]);
      e.target.value = '';
    };

    dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag'));
    dropZone.addEventListener('drop', e => {
      e.preventDefault();
      dropZone.classList.remove('drag');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
    });

    document.getElementById('biParsePasteBtn').onclick = () => {
      const txt = pasteInp.value.trim();
      if (!txt) { notify('Please paste program rows first.', true); return; }
      lastRawExcelRows = null;
      parsedRows = parsePastedText(txt, defaultCatSel.value);
      renderPreview();
    };

    defaultCatSel.onchange = () => {
      if (activeTab === 'excel' && lastRawExcelRows) {
        parsedRows = buildValidatedRows(lastRawExcelRows, defaultCatSel.value);
        renderPreview();
      } else if (activeTab === 'paste' && pasteInp.value.trim()) {
        parsedRows = parsePastedText(pasteInp.value, defaultCatSel.value);
        renderPreview();
      }
    };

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
      uploadBtn.textContent = `Uploading ${targetRows.length} items...`;

      try {
        const count = await insertItemsBatch(targetRows);
        wrap.remove();
        notify(`✅ Successfully uploaded ${count} ${activeWing} program${count > 1 ? 's' : ''}!`);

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
          <div class="bi-title">📦 Bulk Upload ${wingIcon} ${activeWing} Programs (Excel / CSV / Copy-Paste)</div>
          <div class="bi-sub">Upload dozens of programs at once — automatically accepts ALL CAPS, lowercase, spaces &amp; hyphens (STAGE / NON STAGE / Off-Stage)</div>
        </div>
        <div class="bi-actions">
          <button type="button" id="biQuickTplBtn" class="bi-btn green">⬇️ Sample Excel</button>
          <button type="button" id="biOpenModalBtn" class="bi-btn primary">📤 Bulk Upload Items</button>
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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();