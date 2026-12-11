// bulk-import.js - Bulk Upload Participants via Excel / CSV with Optional Class & Admission No.
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;

  let teamsList = [];
  let categoriesList = [];
  let existingParticipants = [];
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
      s.onerror = () => reject(new Error('Excel library failed to load. Check internet and refresh.'));
      document.head.appendChild(s);
    });
    return window.XLSX;
  }

  // =========================================================
  // 1. STYLES
  // =========================================================
  function injectStyles() {
    if (document.getElementById('bipStyles')) return;
    const style = document.createElement('style');
    style.id = 'bipStyles';
    style.textContent = `
      #bipPanelBox {
        margin: 16px 0 18px;
        padding: 16px 18px;
        border-radius: 18px;
        border: 1.5px dashed #a5b4fc;
        background: linear-gradient(135deg, rgba(238, 242, 255, 0.72) 0%, rgba(255, 255, 255, 0.95) 100%);
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      body[data-fest-wing="Sports"] #bipPanelBox {
        border-color: #6ee7b7;
        background: linear-gradient(135deg, rgba(236, 253, 245, 0.78) 0%, rgba(255, 255, 255, 0.95) 100%);
      }
      body.fest-dark #bipPanelBox {
        background: rgba(15, 23, 42, 0.88);
        border-color: rgba(99, 102, 241, 0.45);
        color: #f8fafc;
      }
      .bip-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .bip-title {
        font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
        font-size: 15.5px;
        font-weight: 800;
        color: #1e1b4b;
      }
      body[data-fest-wing="Sports"] .bip-title { color: #064e3b; }
      body.fest-dark .bip-title { color: #f8fafc; }
      .bip-sub {
        font-size: 12px;
        color: #475569;
        margin-top: 2px;
      }
      body.fest-dark .bip-sub { color: #94a3b8; }

      .bip-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
      }
      html body button.bip-btn[type="button"] {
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
      body.fest-dark button.bip-btn[type="button"] {
        background-color: #1e293b !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
        -webkit-text-fill-color: #f8fafc !important;
      }
      html body button.bip-btn.primary[type="button"] {
        border: none !important;
        background-color: #4f46e5 !important;
        background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
        box-shadow: 0 6px 14px -4px rgba(79, 70, 229, 0.38);
      }
      html body[data-fest-wing="Sports"] button.bip-btn.primary[type="button"] {
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        box-shadow: 0 6px 14px -4px rgba(5, 150, 105, 0.38);
      }
      html body button.bip-btn.green[type="button"] {
        background-color: #ecfdf5 !important;
        border: 1px solid #a7f3d0 !important;
        color: #065f46 !important;
        -webkit-text-fill-color: #065f46 !important;
      }
      html body button.bip-btn:disabled { opacity: 0.5; cursor: not-allowed; }

      .bip-backdrop {
        position: fixed;
        inset: 0;
        z-index: 10105;
        background: rgba(2, 6, 23, 0.75);
        backdrop-filter: blur(6px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 14px;
        font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      }
      .bip-modal {
        background: #ffffff;
        color: #0f172a;
        width: 100%;
        max-width: 920px;
        max-height: 92vh;
        display: flex;
        flex-direction: column;
        border-radius: 22px;
        box-shadow: 0 28px 64px rgba(0, 0, 0, 0.46);
        overflow: hidden;
      }
      body.fest-dark .bip-modal {
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
      }
      .bip-modal-head {
        padding: 18px 22px 14px;
        border-bottom: 1px solid #e2e8f0;
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 12px;
      }
      body.fest-dark .bip-modal-head { border-color: #1e293b; }
      .bip-modal-body {
        padding: 16px 22px 20px;
        overflow-y: auto;
        flex: 1;
      }
      .bip-dropzone {
        border: 2px dashed #cbd5e1;
        border-radius: 16px;
        padding: 22px 16px;
        text-align: center;
        background: #f8fafc;
        cursor: pointer;
        transition: all 0.16s ease;
      }
      .bip-dropzone:hover, .bip-dropzone.drag {
        border-color: #4f46e5;
        background: #eef2ff;
      }
      body.fest-dark .bip-dropzone {
        background: rgba(30, 41, 59, 0.55);
        border-color: #475569;
      }
      .bip-summary {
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
      body.fest-dark .bip-summary { background: #1e293b; border-color: #334155; }

      .bip-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 9px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 800;
        white-space: nowrap;
      }
      .bip-b-ok { background: #dcfce7; color: #166534; }
      .bip-b-dup { background: #fef3c7; color: #92400e; }
      .bip-b-err { background: #fee2e2; color: #b91c1c; }

      .bip-table-wrap {
        max-height: 300px;
        overflow: auto;
        border: 1px solid #e2e8f0;
        border-radius: 12px;
      }
      body.fest-dark .bip-table-wrap { border-color: #334155; }
      .bip-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
      }
      .bip-table th {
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
      }
      .bip-table td {
        padding: 8px 10px !important;
        border-bottom: 1px solid #f1f5f9;
      }
      body.fest-dark .bip-table th { background: #1e293b !important; border-color: #334155; }
      body.fest-dark .bip-table td { border-color: rgba(51, 65, 85, 0.5); }

      .bip-modal-foot {
        padding: 14px 22px;
        border-top: 1px solid #e2e8f0;
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 10px;
        background: #f8fafc;
      }
      body.fest-dark .bip-modal-foot { background: #0f172a; border-color: #1e293b; }
    `;
    document.head.appendChild(style);
  }

  // =========================================================
  // 2. LOAD REFERENCE DATA (TEAMS, CATEGORIES, PARTICIPANTS)
  // =========================================================
  async function loadReferenceData() {
    if (typeof db === 'undefined') return;
    const [tRes, cRes, pRes] = await Promise.all([
      db.from('teams').select('*').order('name', { ascending: true }),
      db.from('categories').select('*').order('name', { ascending: true }),
      db.from('participants').select('*')
    ]);
    teamsList = Array.isArray(tRes.data) ? tRes.data : [];
    categoriesList = Array.isArray(cRes.data) ? cRes.data : [];
    existingParticipants = Array.isArray(pRes.data) ? pRes.data : [];
  }

  // =========================================================
  // 3. SAMPLE EXCEL TEMPLATE (WITH OPTIONAL CLASS & ADMISSION NO.)
  // =========================================================
  window.bipDownloadSampleExcel = async function () {
    try {
      const XLSX = await ensureSheetJS();
      await loadReferenceData();

      const t1 = teamsList[0] ? (teamsList[0].code || teamsList[0].name) : 'IU';
      const t2 = teamsList[1] ? (teamsList[1].code || teamsList[1].name) : t1;
      const c1 = categoriesList[0] ? (categoriesList[0].code || categoriesList[0].name) : 'SJ';
      const c2 = categoriesList[1] ? (categoriesList[1].code || categoriesList[1].name) : c1;

      const sampleRows = [
        { 'Name': 'Muhammed Ali', 'Team': t1, 'Category': c1, 'Chest No': '101', 'Admission No': 'ADM001', 'Class': '8A' },
        { 'Name': 'Ahammed Kabeer', 'Team': t2, 'Category': c2, 'Chest No': '', 'Admission No': 'ADM002', 'Class': '9B' },
        { 'Name': 'Salman Faris', 'Team': t1, 'Category': c1, 'Chest No': '', 'Admission No': '', 'Class': '' }
      ];

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(sampleRows);
      ws['!cols'] = [{ wch: 24 }, { wch: 16 }, { wch: 16 }, { wch: 12 }, { wch: 15 }, { wch: 12 }];
      XLSX.utils.book_append_sheet(wb, ws, 'Participants');

      const refRows = [];
      const maxLen = Math.max(teamsList.length, categoriesList.length, 1);
      for (let i = 0; i < maxLen; i++) {
        refRows.push({
          'Team Name': teamsList[i]?.name || '',
          'Team Code': teamsList[i]?.code || '',
          'Category Name': categoriesList[i]?.name || '',
          'Category Code': categoriesList[i]?.code || ''
        });
      }
      const wsRef = XLSX.utils.json_to_sheet(refRows);
      wsRef['!cols'] = [{ wch: 22 }, { wch: 14 }, { wch: 22 }, { wch: 14 }];
      XLSX.utils.book_append_sheet(wb, wsRef, 'Valid_Teams_Categories');

      const guideRows = [
        { Column: 'Name', Required: 'Yes', Notes: 'Student full name' },
        { Column: 'Team', Required: 'Yes', Notes: 'Exact Team Name or Team Code' },
        { Column: 'Category', Required: 'Yes', Notes: 'Exact Category Name or Category Code' },
        { Column: 'Chest No', Required: 'Optional', Notes: 'Auto-generated if left blank' },
        { Column: 'Admission No', Required: 'Optional', Notes: 'Optional student Admission / Reg No.' },
        { Column: 'Class', Required: 'Optional', Notes: 'Optional (e.g. 8A, 9B, +1) — leave blank or omit column if not needed' }
      ];
      const wsGuide = XLSX.utils.json_to_sheet(guideRows);
      wsGuide['!cols'] = [{ wch: 16 }, { wch: 12 }, { wch: 58 }];
      XLSX.utils.book_append_sheet(wb, wsGuide, 'Instructions');

      XLSX.writeFile(wb, 'Participants_Bulk_Template.xlsx');
      notify('✅ Sample Excel template downloaded!');
    } catch (err) {
      notify('Error creating template: ' + err.message, true);
    }
  };

  // =========================================================
  // 4. PARSE & VALIDATE ROWS (CLASS IS STRICTLY OPTIONAL)
  // =========================================================
  function extractCell(obj, patterns) {
    const keys = Object.keys(obj);
    for (const pat of patterns) {
      const k = keys.find(key => pat.test(String(key).trim()));
      if (k !== undefined && obj[k] !== undefined && String(obj[k]).trim() !== '') {
        return String(obj[k]).trim();
      }
    }
    return '';
  }

  function matchTeam(raw) {
    const q = String(raw || '').trim().toLowerCase();
    if (!q) return null;
    return (
      teamsList.find(t => String(t.code || '').trim().toLowerCase() === q) ||
      teamsList.find(t => String(t.name || '').trim().toLowerCase() === q) ||
      null
    );
  }

  function matchCategory(raw) {
    const q = String(raw || '').trim().toLowerCase();
    if (!q) return null;
    return (
      categoriesList.find(c => String(c.code || '').trim().toLowerCase() === q) ||
      categoriesList.find(c => String(c.name || '').trim().toLowerCase() === q) ||
      null
    );
  }

  function buildValidatedRows(rawObjects) {
    const existingChests = new Set();
    let maxNum = 100;

    existingParticipants.forEach(p => {
      const ch = String(p.chest_no || '').trim();
      if (ch) existingChests.add(ch.toLowerCase());
      const n = parseInt(ch, 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    });

    // Pass 1: Extract columns & reserve all explicitly provided Chest Numbers in file
    const extracted = rawObjects
      .map((obj, idx) => {
        const name = extractCell(obj, [
          /^(name|participant[\s_-]*name|student[\s_-]*name|candidate[\s_-]*name|പേര്)$/i,
          /participant.*name|student.*name/i
        ]);
        const teamRaw = extractCell(obj, [
          /^(team|team[\s_-]*code|team[\s_-]*name|house|group|ടീം)$/i,
          /team/i
        ]);
        const catRaw = extractCell(obj, [
          /^(category|cat|category[\s_-]*code|category[\s_-]*name|section|വിഭാഗം|കാറ്റഗറി)$/i,
          /categor|cat/i
        ]);
        const chestRaw = extractCell(obj, [
          /^(chest[\s_-]*no\.?|chest[\s_-]*number|chest|ചെസ്റ്റ്\s*നമ്പർ)$/i,
          /chest/i
        ]);
        const admRaw = extractCell(obj, [
          /^(admission[\s_-]*no\.?|adm[\s_-]*no\.?|admn[\s_-]*no\.?|reg[\s_-]*no\.?|admission|അഡ്മിഷൻ\s*നമ്പർ)$/i,
          /admis|admn/i
        ]);
        // Optional Class column — cleanly ignored if missing or blank
        const classRaw = extractCell(obj, [
          /^(class|class[\s_-]*name|student[\s_-]*class|std|standard|div|division|batch|ക്ലാസ്)$/i,
          /^class/i
        ]);

        if (!name && !teamRaw && !catRaw && !chestRaw && !admRaw) return null;
        return { rowNo: idx + 1, name, teamRaw, catRaw, chestRaw, admRaw, classRaw };
      })
      .filter(Boolean);

    const reservedInFile = new Set();
    extracted.forEach(r => {
      if (r.chestRaw) {
        reservedInFile.add(r.chestRaw.toLowerCase());
        const n = parseInt(r.chestRaw, 10);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    });

    const seenBatchChests = new Set();
    let nextAuto = maxNum + 1;

    function takeNextChest() {
      while (existingChests.has(String(nextAuto)) || reservedInFile.has(String(nextAuto)) || seenBatchChests.has(String(nextAuto))) {
        nextAuto++;
      }
      const chosen = String(nextAuto);
      nextAuto++;
      return chosen;
    }

    // Pass 2: Validate each row & assign auto Chest No where blank
    return extracted.map(r => {
      const team = matchTeam(r.teamRaw);
      const category = matchCategory(r.catRaw);
      let chestNo = r.chestRaw;
      let autoChest = false;

      let status = 'ok';
      let reason = 'Ready';

      if (!r.name) {
        status = 'error';
        reason = 'Name is missing';
      } else if (!team) {
        status = 'error';
        reason = r.teamRaw ? `Team "${r.teamRaw}" not found` : 'Team is missing';
      } else if (!category) {
        status = 'error';
        reason = r.catRaw ? `Category "${r.catRaw}" not found` : 'Category is missing';
      } else {
        if (chestNo) {
          const key = chestNo.toLowerCase();
          if (existingChests.has(key)) {
            status = 'duplicate';
            reason = `Chest #${chestNo} already exists`;
          } else if (seenBatchChests.has(key)) {
            status = 'duplicate';
            reason = `Duplicate Chest #${chestNo} in file`;
          } else {
            seenBatchChests.add(key);
          }
        } else {
          chestNo = takeNextChest();
          autoChest = true;
          seenBatchChests.add(chestNo.toLowerCase());
        }
      }

      return {
        rowNo: r.rowNo,
        name: r.name,
        team,
        teamRaw: r.teamRaw,
        category,
        catRaw: r.catRaw,
        chestNo,
        autoChest,
        admissionNo: r.admRaw || '',
        className: r.classRaw || '', // Optional
        status,
        reason
      };
    });
  }

  // =========================================================
  // 5. BULK INSERT WITH SCHEMA FALLBACK
  // =========================================================
  async function insertParticipantsBatch(rows) {
    const hasAnyClass = rows.some(r => r.className);
    const hasAnyAdm = rows.some(r => r.admissionNo);

    let records = rows.map(r => {
      const rec = {
        name: r.name,
        team_id: r.team.id,
        category_id: r.category.id,
        chest_no: r.chestNo
      };
      if (hasAnyAdm && r.admissionNo) rec.admission_no = r.admissionNo;
      if (hasAnyClass && r.className) rec.class_name = r.className;
      return rec;
    });

    const chunkSize = 50;
    let saved = 0;

    for (let i = 0; i < records.length; i += chunkSize) {
      let chunk = records.slice(i, i + chunkSize);
      let attempts = 0;

      while (attempts < 4) {
        attempts++;
        const { error } = await db.from('participants').insert(chunk);
        if (!error) {
          saved += chunk.length;
          break;
        }
        const msg = String(error.message || '');
        const colMatch = msg.match(/Could not find the '([^']+)' column/i) ||
                         msg.match(/column "([^"]+)" of relation "participants" does not exist/i);
        if (colMatch && colMatch[1]) {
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
  // 6. BULK IMPORT MODAL UI
  // =========================================================
  async function openBulkModal() {
    document.getElementById('bipModalWrap')?.remove();
    parsedRows = [];
    skipDuplicates = true;

    await loadReferenceData();

    if (teamsList.length === 0 || categoriesList.length === 0) {
      notify('Please add Teams and Categories first!', true);
      return;
    }

    const wrap = document.createElement('div');
    wrap.id = 'bipModalWrap';
    wrap.className = 'bip-backdrop';
    wrap.innerHTML = `
      <div class="bip-modal">
        <div class="bip-modal-head">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:900;">📊 Excel / CSV Bulk Import — Participants</h3>
            <p style="margin:3px 0 0;font-size:12px;opacity:0.75;">
              Required: <strong>Name</strong>, <strong>Team</strong>, <strong>Category</strong> &nbsp;•&nbsp; Optional: <strong>Chest No</strong>, <strong>Admission No</strong>, <strong>Class</strong>
            </p>
          </div>
          <button type="button" id="bipCloseX"
            style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div class="bip-modal-body">
          <div id="bipDropZone" class="bip-dropzone">
            <input id="bipFileInput" type="file" accept=".xlsx,.xls,.csv" style="display:none;" />
            <div style="font-size:32px;margin-bottom:6px;">📂</div>
            <div style="font-weight:800;font-size:14px;">Click to Choose Excel / CSV File (or Drag &amp; Drop here)</div>
            <div style="font-size:11.5px;opacity:0.75;margin-top:4px;">
              <code>Class</code> and <code>Admission No</code> are completely optional — leave them blank or omit those columns if not needed.
            </div>
            <div style="margin-top:12px;display:flex;justify-content:center;gap:8px;flex-wrap:wrap;">
              <button type="button" id="bipPickFileBtn" class="bip-btn primary">📁 Select Excel / CSV</button>
              <button type="button" id="bipDlTplBtn" class="bip-btn green">⬇️ Download Sample Excel</button>
            </div>
          </div>

          <div id="bipPreviewWrap" style="display:none;">
            <div id="bipSummaryBar" class="bip-summary"></div>
            <div class="bip-table-wrap">
              <table class="bip-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Chest No</th>
                    <th>Adm No</th>
                    <th>Name</th>
                    <th>Team</th>
                    <th>Category</th>
                    <th>Class (Opt.)</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody id="bipPreviewBody"></tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="bip-modal-foot">
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;cursor:pointer;">
            <input id="bipSkipDupChk" type="checkbox" checked style="width:15px;height:15px;accent-color:#4f46e5;" />
            Skip duplicate Chest Numbers automatically
          </label>
          <div style="display:flex;gap:8px;align-items:center;">
            <button type="button" id="bipCancelBtn" class="bip-btn">Cancel</button>
            <button type="button" id="bipUploadConfirmBtn" class="bip-btn primary" disabled>🚀 Upload Participants</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);

    const fileInput = document.getElementById('bipFileInput');
    const dropZone = document.getElementById('bipDropZone');
    const skipDupChk = document.getElementById('bipSkipDupChk');
    const uploadBtn = document.getElementById('bipUploadConfirmBtn');

    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('bipCloseX').onclick = () => wrap.remove();
    document.getElementById('bipCancelBtn').onclick = () => wrap.remove();
    document.getElementById('bipDlTplBtn').onclick = e => { e.stopPropagation(); window.bipDownloadSampleExcel(); };

    function renderPreview() {
      const previewWrap = document.getElementById('bipPreviewWrap');
      const summaryBar = document.getElementById('bipSummaryBar');
      const tbody = document.getElementById('bipPreviewBody');

      if (!parsedRows.length) {
        previewWrap.style.display = 'none';
        uploadBtn.disabled = true;
        uploadBtn.textContent = '🚀 Upload Participants';
        return;
      }

      const okRows = parsedRows.filter(r => r.status === 'ok');
      const dupRows = parsedRows.filter(r => r.status === 'duplicate');
      const errRows = parsedRows.filter(r => r.status === 'error');
      const withClassCnt = okRows.filter(r => r.className).length;
      const uploadable = skipDuplicates ? okRows : [...okRows, ...dupRows];

      previewWrap.style.display = 'block';
      summaryBar.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <span>Total Rows: <strong>${parsedRows.length}</strong></span>
          <span class="bip-badge bip-b-ok">✅ Ready: ${okRows.length}</span>
          ${dupRows.length ? `<span class="bip-badge bip-b-dup">⚠️ Duplicates: ${dupRows.length}</span>` : ''}
          ${errRows.length ? `<span class="bip-badge bip-b-err">❌ Errors: ${errRows.length}</span>` : ''}
        </div>
        <span style="font-size:11.5px;opacity:0.75;">${withClassCnt > 0 ? `🏫 Class filled: ${withClassCnt}` : '🏫 Class: Optional (none set)'}</span>
      `;

      tbody.innerHTML = parsedRows.map(r => {
        const cls = r.status === 'ok' ? 'bip-b-ok' : (r.status === 'duplicate' ? 'bip-b-dup' : 'bip-b-err');
        const icon = r.status === 'ok' ? '✅' : (r.status === 'duplicate' ? '⚠️' : '❌');
        return `
          <tr>
            <td>${r.rowNo}</td>
            <td style="font-family:ui-monospace,monospace;font-weight:800;">
              ${esc(r.chestNo || '—')}${r.autoChest ? ' <span style="font-size:10px;opacity:0.65;">(auto)</span>' : ''}
            </td>
            <td style="font-family:ui-monospace,monospace;">${esc(r.admissionNo || '—')}</td>
            <td style="font-weight:700;">${esc(r.name || '—')}</td>
            <td>${r.team ? esc(r.team.name) : `<span style="color:#b91c1c;">${esc(r.teamRaw || 'Missing')}</span>`}</td>
            <td>${r.category ? esc(r.category.name) : `<span style="color:#b91c1c;">${esc(r.catRaw || 'Missing')}</span>`}</td>
            <td>${r.className ? `<strong>${esc(r.className)}</strong>` : '<span style="opacity:0.45;">—</span>'}</td>
            <td><span class="bip-badge ${cls}">${icon} ${esc(r.reason)}</span></td>
          </tr>
        `;
      }).join('');

      uploadBtn.disabled = uploadable.length === 0;
      uploadBtn.textContent = uploadable.length > 0
        ? `🚀 Upload ${uploadable.length} Participant${uploadable.length > 1 ? 's' : ''}`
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
          notify('No data found in the file.', true);
          return;
        }
        parsedRows = buildValidatedRows(rows);
        renderPreview();
      } catch (err) {
        notify('Error reading file: ' + err.message, true);
      }
    }

    document.getElementById('bipPickFileBtn').onclick = e => { e.stopPropagation(); fileInput.click(); };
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
      uploadBtn.textContent = `Uploading ${targetRows.length} participants...`;

      try {
        const count = await insertParticipantsBatch(targetRows);
        wrap.remove();
        notify(`✅ ${count} participants uploaded successfully!`);

        for (const fn of ['loadParticipants', 'loadAllData', 'loadDashboard']) {
          if (typeof window[fn] === 'function') {
            try { await window[fn](); } catch (_) {}
          }
        }
      } catch (err) {
        notify('Upload error: ' + err.message, true);
        uploadBtn.disabled = false;
        renderPreview();
      }
    };
  }

  // =========================================================
  // 7. MOUNT BULK UPLOAD BAR INSIDE 5. PARTICIPANTS TAB
  // =========================================================
  function mountBulkBar() {
    const sec = document.getElementById('section-participants');
    if (!sec || document.getElementById('bipPanelBox')) return;

    const box = document.createElement('div');
    box.id = 'bipPanelBox';
    box.innerHTML = `
      <div class="bip-head">
        <div>
          <div class="bip-title">📊 Excel / CSV Bulk Import — Participants</div>
          <div class="bip-sub">
            Columns: <strong>Name</strong>, <strong>Team</strong> (Code/Name), <strong>Category</strong> (Code/Name) • Optional: <strong>Chest No</strong> (auto if blank), <strong>Admission No</strong>, <strong>Class</strong>
          </div>
        </div>
        <div class="bip-actions">
          <button type="button" id="bipQuickTplBtn" class="bip-btn green">⬇️ Sample Excel</button>
          <button type="button" id="bipOpenModalBtn" class="bip-btn primary">📤 Bulk Upload Participants</button>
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

    document.getElementById('bipQuickTplBtn').onclick = window.bipDownloadSampleExcel;
    document.getElementById('bipOpenModalBtn').onclick = openBulkModal;
  }

  function boot() {
    injectStyles();
    mountBulkBar();
    setTimeout(mountBulkBar, 500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();