// bulk-import.js - Universal Mandatory Admission No. Enforcement across All Pages
// + Bulk Excel/CSV Participant Import (Required: Admission No, Name, Team, Category | Optional: Class)
(function () {
  if (window.__bipLoaded) return;
  window.__bipLoaded = true;

  const path = window.location.pathname.toLowerCase();
  const isAdmin = path.includes('admin');
  const isTeamPortal = path.includes('team-portal');

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else alert(msg);
  }

  // =========================================================
  // PART A: UNIVERSAL ADMISSION NO. STANDARDIZER (ALL PAGES)
  // =========================================================
  function toAdmissionText(str) {
    if (!str || !/chest/i.test(str)) return str;
    const trimmed = String(str).trim();
    if (trimmed === 'CHEST') return str.replace('CHEST', 'ADM NO');
    if (trimmed === 'Chest') return str.replace('Chest', 'Adm No');

    return String(str)
      .replace(/\bAdm\s*\/\s*Chest\s*No\.?/gi, 'Admission No')
      .replace(/\bAdm\s*\/\s*Chest\s*#/gi, 'Adm #')
      .replace(/\bAdm\s*\/\s*Chest\b/gi, 'Adm No')
      .replace(/\bCHEST\s*NUMBER\b/g, 'ADMISSION NUMBER')
      .replace(/\bChest\s*Number\b/gi, 'Admission Number')
      .replace(/\bCHEST\s*NO\.?\b/g, 'ADMISSION NO')
      .replace(/\bChest\s*No\.?\b/gi, 'Admission No')
      .replace(/\bCHEST\s*#/g, 'ADM #')
      .replace(/\bChest\s*#/gi, 'Adm #')
      .replace(/\(Chest\)/gi, '(Adm No)');
  }

  let isRenaming = false;

  function applyAdmissionLabels(root) {
    if (!root || isRenaming) return;
    isRenaming = true;
    try {
      const fixEl = el => {
        if (!el || el.nodeType !== 1) return;
        ['placeholder', 'title', 'aria-label'].forEach(attr => {
          const v = el.getAttribute(attr);
          if (v && /chest/i.test(v)) {
            const next = toAdmissionText(v);
            if (next !== v) el.setAttribute(attr, next);
          }
        });
        if (el.tagName === 'INPUT') {
          const idName = `${el.id || ''} ${el.name || ''}`;
          if (/chest/i.test(idName)) {
            if (!el.placeholder || /chest|^101$/i.test(el.placeholder.trim())) {
              el.placeholder = 'Admission No *';
            }
            el.required = true;
          }
        }
      };

      if (root.nodeType === 3) {
        const pTag = root.parentNode && root.parentNode.nodeName;
        if (pTag !== 'SCRIPT' && pTag !== 'STYLE' && pTag !== 'TEXTAREA' && /chest/i.test(root.nodeValue || '')) {
          const next = toAdmissionText(root.nodeValue);
          if (next !== root.nodeValue) root.nodeValue = next;
        }
        return;
      }

      if (root.nodeType === 1) {
        if (root.nodeName === 'SCRIPT' || root.nodeName === 'STYLE' || root.nodeName === 'TEXTAREA') return;
        fixEl(root);
        root.querySelectorAll('[placeholder], [title], [aria-label], input').forEach(fixEl);
      }

      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const pTag = node.parentNode && node.parentNode.nodeName;
        if (pTag === 'SCRIPT' || pTag === 'STYLE' || pTag === 'TEXTAREA') continue;
        if (node.nodeValue && /chest/i.test(node.nodeValue)) {
          const next = toAdmissionText(node.nodeValue);
          if (next !== node.nodeValue) node.nodeValue = next;
        }
      }
    } finally {
      isRenaming = false;
    }
  }

  // Also normalize alert / confirm popups
  const prevAlert = window.alert.bind(window);
  window.alert = function (msg) {
    return prevAlert(typeof msg === 'string' ? toAdmissionText(msg) : msg);
  };
  const prevConfirm = window.confirm.bind(window);
  window.confirm = function (msg) {
    return prevConfirm(typeof msg === 'string' ? toAdmissionText(msg) : msg);
  };

  // Enforce mandatory Admission No & keep admission_no + chest_no in sync on manual Add/Edit
  if (isAdmin || isTeamPortal) {
    const prevFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      const rawUrl = typeof input === 'string'
        ? input
        : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
      const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

      if ((method === 'POST' || method === 'PATCH') && /\/rest\/v1\/participants(\?|$)/.test(rawUrl) &&
          init && typeof init.body === 'string') {
        try {
          const parsed = JSON.parse(init.body);
          const list = Array.isArray(parsed) ? parsed : [parsed];

          for (let i = 0; i < list.length; i++) {
            const row = list[i];
            if (!row || typeof row !== 'object') continue;

            if (method === 'POST') {
              const adm = String(row.admission_no || row.chest_no || '').trim();
              if (!adm) {
                notify('Admission Number is required!', true);
                return new Response(JSON.stringify({ message: 'Admission Number is required.' }), {
                  status: 400,
                  headers: { 'Content-Type': 'application/json' }
                });
              }
              row.admission_no = adm;
              row.chest_no = adm;
            } else if (method === 'PATCH' && ('admission_no' in row || 'chest_no' in row)) {
              const adm = String(
                ('admission_no' in row ? row.admission_no : row.chest_no) || ''
              ).trim();
              if (!adm) {
                notify('Admission Number cannot be empty!', true);
                return new Response(JSON.stringify({ message: 'Admission Number cannot be empty.' }), {
                  status: 400,
                  headers: { 'Content-Type': 'application/json' }
                });
              }
              row.admission_no = adm;
              row.chest_no = adm;
            }
          }

          init = Object.assign({}, init, {
            body: JSON.stringify(Array.isArray(parsed) ? list : list[0])
          });
        } catch (_) {}
      }

      return prevFetch(input, init);
    };
  }

  function startUniversalAdmissionLabels() {
    if (document.body) {
      applyAdmissionLabels(document.body);
      setTimeout(() => applyAdmissionLabels(document.body), 400);
      setTimeout(() => applyAdmissionLabels(document.body), 1100);

      let t = null;
      const obs = new MutationObserver(() => {
        if (isRenaming) return;
        clearTimeout(t);
        t = setTimeout(() => applyAdmissionLabels(document.body), 90);
      });
      obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startUniversalAdmissionLabels);
  } else {
    startUniversalAdmissionLabels();
  }

  // Stop here on non-Admin pages (Bulk Import UI is Admin-only)
  if (!isAdmin) return;

  // =========================================================
  // PART B: ADMIN BULK IMPORT PARTICIPANTS (ADMISSION NO MANDATORY)
  // =========================================================
  let teamsList = [];
  let categoriesList = [];
  let existingParticipants = [];
  let parsedRows = [];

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
        max-width: 900px;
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

  // Sample Excel Template (Admission No Mandatory #1 | Class Optional)
  window.bipDownloadSampleExcel = async function () {
    try {
      const XLSX = await ensureSheetJS();
      await loadReferenceData();

      const t1 = teamsList[0] ? (teamsList[0].code || teamsList[0].name) : 'IU';
      const t2 = teamsList[1] ? (teamsList[1].code || teamsList[1].name) : t1;
      const c1 = categoriesList[0] ? (categoriesList[0].code || categoriesList[0].name) : 'SJ';
      const c2 = categoriesList[1] ? (categoriesList[1].code || categoriesList[1].name) : c1;

      const sampleRows = [
        { 'Admission No': '1001', 'Name': 'Muhammed Ali', 'Team': t1, 'Category': c1, 'Class': '8A' },
        { 'Admission No': '1002', 'Name': 'Ahammed Kabeer', 'Team': t2, 'Category': c2, 'Class': '9B' },
        { 'Admission No': '1003', 'Name': 'Salman Faris', 'Team': t1, 'Category': c1, 'Class': '' }
      ];

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(sampleRows);
      ws['!cols'] = [{ wch: 16 }, { wch: 24 }, { wch: 16 }, { wch: 16 }, { wch: 12 }];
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
        { Column: 'Admission No', Required: 'YES (Mandatory)', Notes: 'Unique Student Admission Number (used as main ID across the entire portal)' },
        { Column: 'Name', Required: 'YES (Mandatory)', Notes: 'Student full name' },
        { Column: 'Team', Required: 'YES (Mandatory)', Notes: 'Exact Team Name or Team Code' },
        { Column: 'Category', Required: 'YES (Mandatory)', Notes: 'Exact Category Name or Category Code' },
        { Column: 'Class', Required: 'Optional', Notes: 'Optional (e.g. 8A, 9B, +1) — leave blank or omit column if not needed' }
      ];
      const wsGuide = XLSX.utils.json_to_sheet(guideRows);
      wsGuide['!cols'] = [{ wch: 16 }, { wch: 18 }, { wch: 62 }];
      XLSX.utils.book_append_sheet(wb, wsGuide, 'Instructions');

      XLSX.writeFile(wb, 'Participants_Bulk_Template.xlsx');
      notify('✅ Sample Excel template downloaded!');
    } catch (err) {
      notify('Error creating template: ' + err.message, true);
    }
  };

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

  // Strictly enforces mandatory, unique Admission No | Class is strictly optional
  function buildValidatedRows(rawObjects) {
    const existingAdmSet = new Set();
    existingParticipants.forEach(p => {
      const a = String(p.admission_no || '').trim().toLowerCase();
      const c = String(p.chest_no || '').trim().toLowerCase();
      if (a) existingAdmSet.add(a);
      if (c) existingAdmSet.add(c);
    });

    const seenInFile = new Set();

    return rawObjects
      .map((obj, idx) => {
        const admissionNo = extractCell(obj, [
          /^(admission[\s._-]*no\.?|admission[\s._-]*number|adm[\s._-]*no\.?|admn[\s._-]*no\.?|admission|adm|admn|reg[\s._-]*no\.?|അഡ്മിഷൻ\s*നമ്പർ)$/i,
          /admis|admn/i
        ]);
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
        const classRaw = extractCell(obj, [
          /^(class|class[\s_-]*name|student[\s_-]*class|std|standard|div|division|batch|ക്ലാസ്)$/i,
          /^class/i
        ]);

        if (!admissionNo && !name && !teamRaw && !catRaw && !classRaw) return null;

        const team = matchTeam(teamRaw);
        const category = matchCategory(catRaw);

        let status = 'ok';
        let reason = 'Ready';

        if (!admissionNo) {
          status = 'error';
          reason = 'Admission No is required';
        } else if (!name) {
          status = 'error';
          reason = 'Name is missing';
        } else if (!team) {
          status = 'error';
          reason = teamRaw ? `Team "${teamRaw}" not found` : 'Team is missing';
        } else if (!category) {
          status = 'error';
          reason = catRaw ? `Category "${catRaw}" not found` : 'Category is missing';
        } else {
          const key = admissionNo.toLowerCase();
          if (existingAdmSet.has(key)) {
            status = 'duplicate';
            reason = `Admission No "${admissionNo}" already exists`;
          } else if (seenInFile.has(key)) {
            status = 'duplicate';
            reason = `Duplicate Admission No "${admissionNo}" in file`;
          } else {
            seenInFile.add(key);
          }
        }

        return {
          rowNo: idx + 1,
          admissionNo,
          name,
          team,
          teamRaw,
          category,
          catRaw,
          className: classRaw || '',
          status,
          reason
        };
      })
      .filter(Boolean);
  }

  async function insertParticipantsBatch(rows) {
    const hasAnyClass = rows.some(r => r.className);

    let records = rows.map(r => {
      const rec = {
        admission_no: r.admissionNo,
        chest_no: r.admissionNo,
        name: r.name,
        team_id: r.team.id,
        category_id: r.category.id
      };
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
        if (colMatch && colMatch[1] && colMatch[1] !== 'chest_no') {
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

  async function openBulkModal() {
    document.getElementById('bipModalWrap')?.remove();
    parsedRows = [];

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
              Mandatory: <strong>Admission No</strong>, <strong>Name</strong>, <strong>Team</strong>, <strong>Category</strong> &nbsp;•&nbsp; Optional: <strong>Class</strong>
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
              <strong>Admission No</strong> is mandatory and serves as the main student ID everywhere in the portal. <code>Class</code> is optional.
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
                    <th>Admission No *</th>
                    <th>Name *</th>
                    <th>Team *</th>
                    <th>Category *</th>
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
          <span style="font-size:11.5px;font-weight:700;opacity:0.78;">
            🔒 Rows missing Admission No or with duplicate Admission No are automatically skipped.
          </span>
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
            <td style="font-family:ui-monospace,monospace;font-weight:900;">
              ${r.admissionNo ? esc(r.admissionNo) : '<span style="color:#b91c1c;">Missing!</span>'}
            </td>
            <td style="font-weight:700;">${esc(r.name || '—')}</td>
            <td>${r.team ? esc(r.team.name) : `<span style="color:#b91c1c;">${esc(r.teamRaw || 'Missing')}</span>`}</td>
            <td>${r.category ? esc(r.category.name) : `<span style="color:#b91c1c;">${esc(r.catRaw || 'Missing')}</span>`}</td>
            <td>${r.className ? `<strong>${esc(r.className)}</strong>` : '<span style="opacity:0.45;">—</span>'}</td>
            <td><span class="bip-badge ${cls}">${icon} ${esc(r.reason)}</span></td>
          </tr>
        `;
      }).join('');

      uploadBtn.disabled = okRows.length === 0;
      uploadBtn.textContent = okRows.length > 0
        ? `🚀 Upload ${okRows.length} Participant${okRows.length > 1 ? 's' : ''}`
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

    uploadBtn.onclick = async () => {
      const targetRows = parsedRows.filter(r => r.status === 'ok');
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
            Mandatory: <strong>Admission No</strong>, <strong>Name</strong>, <strong>Team</strong> (Code/Name), <strong>Category</strong> (Code/Name) &nbsp;•&nbsp; Optional: <strong>Class</strong>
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

  function bootAdminBulk() {
    injectStyles();
    mountBulkBar();
    setTimeout(mountBulkBar, 500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootAdminBulk);
  else bootAdminBulk();
})();