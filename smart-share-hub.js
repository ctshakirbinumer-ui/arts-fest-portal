// smart-share-hub.js - Universal Multi-Format Share Hub (Copy/Text, Real PDF File, Real Excel File)
// Works across ALL Email & WhatsApp share locations in Admin Panel, Team Portal & Public Hub:
// - Upgrades every existing Email / WhatsApp button automatically
// - Auto-adds Email & WhatsApp buttons beside PDF / Excel toolbars where missing (Participants, Entered Results, Search, etc.)
// - Supports Native File Share on Mobile + Auto-Download & Open WhatsApp / Gmail Web / Email App on Desktop
(function () {
  if (window.__sshModuleLoaded) return;
  window.__sshModuleLoaded = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else if (isError) alert(msg);
  }

  function cleanText(v) {
    return String(v ?? '').replace(/\s+/g, ' ').trim();
  }

  // Strip emojis & non-ASCII symbols for crisp, garble-free vector PDF tables
  function pdfSafe(v) {
    return String(v ?? '')
      .replace(/[•·]/g, ' - ')
      .replace(/[—–]/g, '-')
      .replace(/[’‘]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/[^\x20-\x7E\n]/g, '')
      .replace(/\s+/g, ' ')
      .trim() || '-';
  }

  function safeFilename(base, ext) {
    const clean = String(base || 'Fest_Report')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64) || 'Fest_Report';
    const d = new Date().toISOString().slice(0, 10);
    return `${clean}_${d}.${ext}`;
  }

  function getFestBrand() {
    if (typeof window.getFestBranding === 'function') {
      try {
        const b = window.getFestBranding(activeWing);
        if (b && b.name) return b;
      } catch (_) {}
    }
    const titleBase = String(document.title || '').split('—')[0].split('-')[0].trim();
    return {
      name: titleBase || (isSports ? 'Sports Meet' : 'Arts Fest'),
      venue: '',
      year: '',
      logo: ''
    };
  }

  // =========================================================
  // 1. LAZY LIBRARY LOADERS (SheetJS + jsPDF + jsPDF-AutoTable)
  // =========================================================
  function loadScriptOnce(src, checkFn) {
    if (checkFn()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const existing = Array.from(document.scripts).find(s => s.src === src);
      if (existing) {
        existing.addEventListener('load', () => resolve());
        existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)));
        setTimeout(() => { if (checkFn()) resolve(); }, 400);
        return;
      }
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`Failed to load library: ${src}`));
      document.head.appendChild(s);
    });
  }

  async function ensureSheetJS() {
    await loadScriptOnce(
      'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
      () => Boolean(window.XLSX)
    );
    return window.XLSX;
  }

  async function ensureJsPDF() {
    await loadScriptOnce(
      'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js',
      () => Boolean(window.jspdf && window.jspdf.jsPDF)
    );
    await loadScriptOnce(
      'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js',
      () => Boolean(window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API && window.jspdf.jsPDF.API.autoTable)
    );
    return window.jspdf.jsPDF;
  }

  // =========================================================
  // 2. STYLES
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('sshHubStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'sshHubStyles';
      style.textContent = `
        html body button.ssh-inj-btn[type="button"] {
          border: none !important;
          padding: 7.5px 12px;
          border-radius: 10px;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          white-space: nowrap;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
          transition: transform 0.14s ease, filter 0.14s ease;
        }
        html body button.ssh-inj-btn[type="button"]:hover {
          transform: translateY(-1px);
          filter: brightness(1.06);
        }
        html body button.ssh-inj-btn.email[type="button"] {
          background-color: #0284c7 !important;
          background-image: linear-gradient(135deg, #0284c7, #0369a1) !important;
        }
        html body button.ssh-inj-btn.wa[type="button"] {
          background-color: #16a34a !important;
          background-image: linear-gradient(135deg, #16a34a, #15803d) !important;
        }
        html body button.ssh-inj-btn.excel[type="button"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #047857) !important;
        }

        /* Unified Share Modal */
        #sshModalWrap {
          position: fixed !important;
          inset: 0 !important;
          z-index: 2147483647 !important;
          background: rgba(2, 6, 23, 0.78) !important;
          backdrop-filter: blur(6px) !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          padding: 14px !important;
          visibility: visible !important;
          opacity: 1 !important;
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif !important;
        }
        .ssh-modal {
          background: #ffffff;
          color: #0f172a;
          width: 100%;
          max-width: 660px;
          max-height: 92vh;
          display: flex;
          flex-direction: column;
          border-radius: 22px;
          overflow: hidden;
          box-shadow: 0 28px 70px rgba(0, 0, 0, 0.52);
          border: 1px solid #e2e8f0;
          animation: sshPop 0.15s ease-out;
        }
        @keyframes sshPop {
          from { opacity: 0; transform: scale(0.96); }
          to { opacity: 1; transform: scale(1); }
        }
        body.fest-dark .ssh-modal {
          background: #0f172a;
          color: #f8fafc;
          border-color: #334155;
        }
        .ssh-head {
          padding: 16px 20px;
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 12px;
          border-bottom: 1px solid #e2e8f0;
        }
        .ssh-head.wa-theme {
          background: linear-gradient(135deg, #ecfdf5 0%, #f0fdf4 100%);
          border-bottom-color: #bbf7d0;
        }
        .ssh-head.email-theme {
          background: linear-gradient(135deg, #eff6ff 0%, #f0f9ff 100%);
          border-bottom-color: #bfdbfe;
        }
        body.fest-dark .ssh-head {
          background: #1e293b !important;
          border-bottom-color: #334155 !important;
        }
        .ssh-body {
          padding: 16px 20px;
          overflow-y: auto;
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 13px;
        }
        .ssh-foot {
          padding: 13px 20px;
          border-top: 1px solid #e2e8f0;
          background: #f8fafc;
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
        }
        body.fest-dark .ssh-foot {
          background: #0f172a;
          border-top-color: #1e293b;
        }

        /* 3-Format Selector Tabs (Copy / PDF / Excel) */
        .ssh-fmt-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 9px;
        }
        @media (max-width: 520px) {
          .ssh-fmt-grid { grid-template-columns: 1fr; }
        }
        html body button.ssh-fmt-card[type="button"] {
          border: 1.5px solid #cbd5e1 !important;
          background-color: #f8fafc !important;
          color: #1e293b !important;
          -webkit-text-fill-color: #1e293b !important;
          padding: 11px 10px;
          border-radius: 14px;
          cursor: pointer;
          text-align: left;
          display: flex;
          align-items: center;
          gap: 9px;
          transition: all 0.14s ease;
        }
        body.fest-dark button.ssh-fmt-card[type="button"] {
          background-color: #1e293b !important;
          border-color: #475569 !important;
          color: #e2e8f0 !important;
          -webkit-text-fill-color: #e2e8f0 !important;
        }
        html body button.ssh-fmt-card.active[type="button"] {
          border-color: #4f46e5 !important;
          background-color: #eef2ff !important;
          color: #312e81 !important;
          -webkit-text-fill-color: #312e81 !important;
          box-shadow: 0 6px 16px -8px rgba(79, 70, 229, 0.48);
        }
        html body button.ssh-fmt-card.active.pdf-fmt[type="button"] {
          border-color: #e11d48 !important;
          background-color: #fff1f2 !important;
          color: #9f1239 !important;
          -webkit-text-fill-color: #9f1239 !important;
        }
        html body button.ssh-fmt-card.active.xls-fmt[type="button"] {
          border-color: #059669 !important;
          background-color: #ecfdf5 !important;
          color: #065f46 !important;
          -webkit-text-fill-color: #065f46 !important;
        }
        body.fest-dark button.ssh-fmt-card.active[type="button"] {
          background-color: rgba(79, 70, 229, 0.25) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }

        .ssh-inp, .ssh-sel, .ssh-txt {
          width: 100% !important;
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 11px !important;
          padding: 8.5px 11px !important;
          font-size: 12.5px !important;
          font-weight: 700 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          outline: none;
          box-sizing: border-box;
          font-family: inherit;
        }
        .ssh-txt {
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace !important;
          font-size: 11.8px !important;
          font-weight: 600 !important;
          line-height: 1.48 !important;
          resize: vertical;
        }
        body.fest-dark .ssh-inp, body.fest-dark .ssh-sel, body.fest-dark .ssh-txt {
          background: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
        }

        .ssh-file-card {
          padding: 14px 15px;
          border-radius: 15px;
          border: 1.5px dashed #cbd5e1;
          background: #f8fafc;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        body.fest-dark .ssh-file-card {
          background: rgba(30, 41, 59, 0.55);
          border-color: #475569;
        }

        .ssh-status-note {
          padding: 9px 12px;
          border-radius: 11px;
          font-size: 12px;
          font-weight: 800;
          display: none;
        }
        .ssh-status-note.ok {
          display: block;
          background: #dcfce7;
          color: #166534;
          border: 1px solid #86efac;
        }
        .ssh-status-note.err {
          display: block;
          background: #fee2e2;
          color: #b91c1c;
          border: 1px solid #fca5a5;
        }

        html body button.ssh-btn[type="button"] {
          border: 1px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          padding: 8.5px 14px;
          border-radius: 11px;
          font-size: 12.5px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          white-space: nowrap;
        }
        body.fest-dark button.ssh-btn[type="button"] {
          background-color: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }
        html body button.ssh-btn.wa[type="button"] {
          border: none !important;
          background-color: #16a34a !important;
          background-image: linear-gradient(135deg, #16a34a, #15803d) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.ssh-btn.email[type="button"] {
          border: none !important;
          background-color: #0284c7 !important;
          background-image: linear-gradient(135deg, #0284c7, #0369a1) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.ssh-btn.gmail[type="button"] {
          border: none !important;
          background-color: #dc2626 !important;
          background-image: linear-gradient(135deg, #ef4444, #b91c1c) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.ssh-btn.pdf[type="button"] {
          border: none !important;
          background-color: #e11d48 !important;
          background-image: linear-gradient(135deg, #e11d48, #be123c) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.ssh-btn.excel[type="button"] {
          border: none !important;
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #047857) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.ssh-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 3. UNIVERSAL DATA EXTRACTOR (WORKS FOR EVERY PAGE & WIDGET)
  // =========================================================
  function extractCleanCellValue(td) {
    if (!td) return '';

    // 1. If cell contains a <select>, extract ONLY the selected option label (not all options!)
    const sel = td.querySelector('select');
    if (sel) {
      const opt = sel.options[sel.selectedIndex];
      const val = cleanText(opt ? opt.textContent : sel.value);
      // Include sub-notes if present (like lock status)
      return val;
    }

    // 2. If cell contains a text/number input
    const inp = td.querySelector('input[type="text"], input[type="number"]');
    if (inp) return cleanText(inp.value);

    // 3. Clone & remove pure action/icon buttons so exported cells stay super clean
    const clone = td.cloneNode(true);
    clone.querySelectorAll('script, style, input[type="checkbox"], button').forEach(el => {
      const cls = String(el.className || '');
      // Keep clickable Name/Program link buttons!
      if (/link|xlink|prog-link|stu-link/i.test(cls)) return;
      el.remove();
    });

    // Separate stacked child divs cleanly with " | "
    const blocks = Array.from(clone.children).filter(c => cleanText(c.textContent));
    if (blocks.length >= 2) {
      const joined = blocks.map(b => cleanText(b.textContent)).filter(Boolean).join(' • ');
      if (joined) return joined;
    }
    return cleanText(clone.textContent);
  }

  function extractFromHtmlTable(table, title, subtitle) {
    if (!table) return null;

    const headRows = Array.from(table.querySelectorAll('thead tr'));
    const headerRow = headRows[headRows.length - 1] || table.querySelector('tr');
    if (!headerRow) return null;

    const rawThs = Array.from(headerRow.querySelectorAll('th, td'));
    const skipColIndices = new Set();
    const headers = [];

    rawThs.forEach((th, idx) => {
      const txt = cleanText(th.textContent);
      const isActionOrPick =
        !txt ||
        /^(pick|photo|select|action|actions|edit|delete|edit\s*\/\s*delete|photo\s*&\s*actions)$/i.test(txt) ||
        Boolean(th.querySelector('input[type="checkbox"]'));
      if (isActionOrPick) {
        skipColIndices.add(idx);
      } else {
        headers.push(txt);
      }
    });

    if (!headers.length) return null;

    const bodyRows = Array.from(table.querySelectorAll('tbody tr'));
    const rows = [];

    bodyRows.forEach(tr => {
      if (tr.offsetParent === null) return;
      // Respect unchecked rows (e.g. Print table view)
      const rowChk = tr.querySelector('input[type="checkbox"]');
      if (rowChk && !rowChk.checked) return;

      const tds = Array.from(tr.querySelectorAll('td'));
      if (tds.length === 1 && tds[0].colSpan > 1) return; // empty placeholder row

      const rowArr = [];
      let colCursor = 0;
      // Handle rowspan cells cleanly if present
      if (tds.length < rawThs.length && rows.length > 0) {
        const offset = rawThs.length - tds.length;
        const prevRow = rows[rows.length - 1];
        let pIdx = 0;
        for (let c = 0; c < rawThs.length; c++) {
          if (skipColIndices.has(c)) continue;
          if (c < offset) {
            rowArr.push(prevRow[pIdx] || '');
          } else {
            rowArr.push(extractCleanCellValue(tds[c - offset]));
          }
          pIdx++;
        }
      } else {
        tds.forEach((td, idx) => {
          if (!skipColIndices.has(idx)) {
            rowArr.push(extractCleanCellValue(td));
          }
          colCursor++;
        });
      }

      if (rowArr.some(v => v && v !== '—' && v !== '-')) {
        while (rowArr.length < headers.length) rowArr.push('');
        rows.push(rowArr.slice(0, headers.length));
      }
    });

    return {
      title,
      subtitle,
      defaultOrientation: headers.length >= 7 ? 'landscape' : 'portrait',
      sheets: [{ name: 'Report', headers, rows }]
    };
  }

  function extractTeamProgramRegData(root) {
    const titleEl = root.querySelector('.tpr-title');
    const teamHeading = cleanText(titleEl ? titleEl.textContent : `${activeWing} Program Registrations`).replace(/^⚡\s*/, '');

    const progHeaders = ['Sl', 'Code', 'Program', 'Category', 'Type', 'Stage', 'Slot', 'Student (Adm No & Name)', 'Song / Topic'];
    const progRows = [];
    let sl = 0;

    Array.from(root.querySelectorAll('.tpr-prog-card')).forEach(card => {
      const filledSlots = Array.from(card.querySelectorAll('.tpr-slot.filled'));
      if (!filledSlots.length) return;

      const progName = cleanText(card.querySelector('.tpr-prog-name')?.textContent || '');
      const badges = Array.from(card.querySelectorAll('.tpr-prog-head .tpr-badge')).map(b => cleanText(b.textContent));
      const code = badges[0] || '';
      const cat = badges[1] || '';
      const type = badges[2] || '';
      const stage = badges[3] || '';

      filledSlots.forEach((slot, idx) => {
        sl++;
        const nameLine = cleanText(slot.querySelector('.tpr-slot-row > div > div:first-child')?.textContent || '');
        const topicInp = slot.querySelector('[data-tpr-topic-inp]');
        const topic = topicInp ? cleanText(topicInp.value) : '';
        progRows.push([String(sl), code, progName, cat, type, stage, String(idx + 1), nameLine, topic]);
      });
    });

    const stuHeaders = ['Sl', 'Adm No', 'Student Name', 'Section', 'Counts'];
    const stuRows = [];
    Array.from(root.querySelectorAll('.tpr-stu-card')).forEach((card, idx) => {
      const topTxt = cleanText(card.querySelector('.tpr-stu-top > div')?.textContent || '');
      const m = topTxt.match(/(#[^\s]+)\s+(.+)/);
      const adm = m ? m[1] : '';
      const name = m ? m[2] : topTxt;
      const sec = cleanText(card.querySelector('.tpr-stu-top .tpr-badge')?.textContent || '');
      const pills = Array.from(card.querySelectorAll('.tpr-cnt-pill')).map(p => cleanText(p.textContent)).join(' | ');
      stuRows.push([String(idx + 1), adm, name, sec, pills]);
    });

    const sheets = [{ name: 'Program_Wise_List', headers: progHeaders, rows: progRows }];
    if (stuRows.length) {
      sheets.push({ name: 'Student_Summary', headers: stuHeaders, rows: stuRows });
    }

    return {
      title: teamHeading,
      subtitle: `${progRows.length} Registered Entries • ${stuRows.length} Team Students`,
      defaultOrientation: 'landscape',
      sheets
    };
  }

  function extractPrintHubData(sec) {
    const title = `${getFestBrand().name} — ${activeWing} Results Sheet`;
    const sub = cleanText(sec.querySelector('.pr-subbar > div')?.textContent || '');

    // Cards layout
    const cards = Array.from(sec.querySelectorAll('.pr-prog-card'));
    if (cards.length > 0) {
      const headers = ['Sl', 'Code', 'Program', 'Category', 'Status', 'Date & Time', 'Pos / Grade', 'Winner', 'Team', 'Pts'];
      const rows = [];
      let sl = 0;

      cards.forEach(card => {
        const chk = card.querySelector('input[type="checkbox"]');
        if (chk && !chk.checked) return;

        const headBadges = Array.from(card.querySelectorAll('.pr-prog-card-head label .pr-badge')).map(b => cleanText(b.textContent));
        const code = headBadges[0] || '';
        const cat = headBadges[1] || '';
        const progName = cleanText(card.querySelector('.pr-prog-card-head label > div > div:last-child')?.textContent || '');
        const rightBox = card.querySelector('.pr-prog-card-head > div:last-child');
        const status = cleanText(rightBox?.querySelector('.pr-badge')?.textContent || '');
        const dt = cleanText(rightBox?.querySelector('div:last-child')?.textContent || '');

        const trs = Array.from(card.querySelectorAll('tbody tr'));
        if (!trs.length) {
          sl++;
          rows.push([String(sl), code, progName, cat, status, dt, '-', 'No winners', '-', '0']);
        } else {
          trs.forEach(tr => {
            const tds = Array.from(tr.querySelectorAll('td'));
            if (tds.length >= 4) {
              sl++;
              rows.push([
                String(sl),
                code,
                progName,
                cat,
                status,
                dt,
                extractCleanCellValue(tds[0]),
                extractCleanCellValue(tds[1]),
                extractCleanCellValue(tds[2]),
                extractCleanCellValue(tds[3])
              ]);
            }
          });
        }
      });

      return {
        title,
        subtitle: sub || `${rows.length} Result Entries`,
        defaultOrientation: 'landscape',
        sheets: [{ name: 'Results_List', headers, rows }]
      };
    }

    // Compact Table layout
    const table = sec.querySelector('table.pr-table');
    return extractFromHtmlTable(table, title, sub);
  }

  function extractSearchHubData(sec) {
    const brand = getFestBrand();
    const sheets = [];

    const cards = [
      { id: 'shCardCandidate', sheetName: 'Candidate_Search' },
      { id: 'shCardProgram', sheetName: 'Program_Search' },
      { id: 'shCardTeam', sheetName: 'Team_Search' }
    ];

    cards.forEach(({ id, sheetName }) => {
      const card = sec.querySelector(`#${id}`);
      if (!card || card.offsetParent === null) return;
      const tbl = card.querySelector('table');
      if (!tbl) return;
      const heading = cleanText(card.querySelector('.sh-card-title')?.textContent || sheetName);
      const infoText = Array.from(card.querySelectorAll('.sh-info-box .sh-kv, .sh-info-box .sh-metric'))
        .map(el => cleanText(el.textContent))
        .filter(Boolean)
        .slice(0, 6)
        .join(' | ');
      const extracted = extractFromHtmlTable(tbl, heading, infoText);
      if (extracted && extracted.sheets[0] && extracted.sheets[0].rows.length > 0) {
        sheets.push({
          name: sheetName,
          headers: extracted.sheets[0].headers,
          rows: extracted.sheets[0].rows,
          summaryLine: infoText
        });
      }
    });

    if (!sheets.length) return null;
    return {
      title: `${brand.name} — ${activeWing} Search Report`,
      subtitle: sheets.map(s => s.name.replace(/_/g, ' ')).join(' • '),
      defaultOrientation: 'landscape',
      sheets
    };
  }

  function extractContextForButton(btn) {
    // 1. Team Portal Program Registration
    const tprRoot = btn.closest('#tprStudioRoot');
    if (tprRoot) return extractTeamProgramRegData(tprRoot);

    // 2. Admin 10. Print Hub
    const printSec = btn.closest('#section-print-results');
    if (printSec) return extractPrintHubData(printSec);

    // 3. Admin 12. Search Hub
    const searchSec = btn.closest('#section-search-hub');
    if (searchSec) return extractSearchHubData(searchSec);

    // 4. Generic Panel / Section Table Extractor (Covers 5. Participants, 6. Status & Points, 9. Entered Results, Schedule, etc.)
    const container =
      btn.closest('#phParticipantsStudio, #section-participants-status, #section-entered-results, section, .ph-panel, .er-panel, .card, main') ||
      document.body;

    const titleEl = container.querySelector('h1, h2, h3, .ph-title, .er-title');
    const title = cleanText(titleEl ? titleEl.textContent : `${getFestBrand().name} — ${activeWing} Report`);
    const subEl = container.querySelector('.ph-sub, .er-sub, p');
    const subtitle = cleanText(subEl ? subEl.textContent : '').slice(0, 140);

    const visibleTables = Array.from(container.querySelectorAll('table')).filter(t => t.offsetParent !== null);
    const bestTable = visibleTables.sort((a, b) =>
      b.querySelectorAll('tbody tr').length - a.querySelectorAll('tbody tr').length
    )[0];

    if (bestTable) {
      return extractFromHtmlTable(bestTable, title, subtitle);
    }

    return null;
  }

  // =========================================================
  // 4. FORMAT GENERATORS (COPY TEXT, REAL PDF BLOB, REAL EXCEL BLOB)
  // =========================================================
  function buildFormattedShareText(dataset, forWhatsApp = true) {
    const brand = getFestBrand();
    const b = s => (forWhatsApp ? `*${s}*` : s);
    const mainSheet = dataset.sheets[0];

    const lines = [
      `📋 ${b(dataset.title || `${brand.name} — ${activeWing} Report`)}`,
      dataset.subtitle ? dataset.subtitle : '',
      `Generated: ${new Date().toLocaleString('en-IN')}`,
      '────────────────────'
    ].filter(Boolean);

    if (mainSheet && mainSheet.rows.length > 0) {
      const headers = mainSheet.headers;
      const previewRows = mainSheet.rows.slice(0, 80);

      previewRows.forEach((row, idx) => {
        const parts = [];
        row.forEach((val, cIdx) => {
          const v = cleanText(val);
          if (!v || v === '-' || v === '—') return;
          const h = headers[cIdx] || '';
          if (/^sl/i.test(h)) return;
          parts.push(cIdx <= 1 ? b(v) : `${h}: ${v}`);
        });
        lines.push(`${idx + 1}. ${parts.join(' | ')}`);
      });

      if (mainSheet.rows.length > 80) {
        lines.push('');
        lines.push(`...and ${mainSheet.rows.length - 80} more rows (Download PDF or Excel for complete list).`);
      }
    }

    return lines.join('\n');
  }

  function buildCoverNote(dataset, fileName, kind) {
    const brand = getFestBrand();
    return [
      `📎 ${dataset.title || `${brand.name} — ${activeWing} Report`}`,
      dataset.subtitle ? dataset.subtitle : '',
      `Please find the attached ${kind} file: ${fileName}`,
      `Generated: ${new Date().toLocaleString('en-IN')}`
    ].filter(Boolean).join('\n');
  }

  async function buildRealPdfFile(dataset, orientation = 'landscape') {
    const JsPDF = await ensureJsPDF();
    const doc = new JsPDF({ orientation, unit: 'mm', format: 'a4' });
    const brand = getFestBrand();
    const pageW = doc.internal.pageSize.getWidth();
    const accent = isSports ? [6, 95, 70] : [49, 46, 129];

    dataset.sheets.forEach((sheet, sIdx) => {
      if (sIdx > 0) doc.addPage();

      // Header Banner
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(accent[0], accent[1], accent[2]);
      doc.text(pdfSafe(dataset.title || `${brand.name} - ${activeWing} Report`), pageW / 2, 14, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      const metaLine = [
        sheet.summaryLine || dataset.subtitle,
        `Rows: ${sheet.rows.length}`,
        `Date: ${new Date().toLocaleString('en-IN')}`
      ].filter(Boolean).join('  |  ');
      doc.text(pdfSafe(metaLine), pageW / 2, 20, { align: 'center' });

      if (dataset.sheets.length > 1) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(15, 23, 42);
        doc.text(pdfSafe(sheet.name.replace(/_/g, ' ')), 12, 26);
      }

      const head = [sheet.headers.map(pdfSafe)];
      const body = sheet.rows.map(r => r.map(pdfSafe));

      doc.autoTable({
        startY: dataset.sheets.length > 1 ? 29 : 24,
        head,
        body,
        theme: 'grid',
        margin: { left: 10, right: 10, bottom: 12 },
        styles: {
          font: 'helvetica',
          fontSize: sheet.headers.length >= 9 ? 7.5 : 8.5,
          cellPadding: 2.2,
          overflow: 'linebreak',
          textColor: [15, 23, 42]
        },
        headStyles: {
          fillColor: accent,
          textColor: [255, 255, 255],
          fontStyle: 'bold'
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252]
        }
      });
    });

    const fileName = safeFilename(dataset.title || `${activeWing}_Report`, 'pdf');
    const blob = doc.output('blob');
    const file = new File([blob], fileName, { type: 'application/pdf' });
    return { blob, file, fileName };
  }

  async function buildRealExcelFile(dataset) {
    const XLSX = await ensureSheetJS();
    const wb = XLSX.utils.book_new();

    dataset.sheets.forEach((sheet, idx) => {
      const aoa = [sheet.headers, ...sheet.rows];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      // Set neat column widths automatically
      ws['!cols'] = sheet.headers.map((h, cIdx) => {
        const maxLen = Math.max(
          String(h || '').length,
          ...sheet.rows.slice(0, 60).map(r => String(r[cIdx] || '').length)
        );
        return { wch: Math.min(44, Math.max(10, maxLen + 3)) };
      });
      const sName = String(sheet.name || `Sheet_${idx + 1}`).replace(/[\\/?*[\]:]/g, '_').slice(0, 31);
      XLSX.utils.book_append_sheet(wb, ws, sName);
    });

    const fileName = safeFilename(dataset.title || `${activeWing}_Report`, 'xlsx');
    const outArr = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([outArr], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const file = new File([blob], fileName, { type: blob.type });
    return { blob, file, fileName };
  }

  function triggerBlobDownload(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 5000);
  }

  async function tryNativeFileShare(file, title, text) {
    try {
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title, text, files: [file] });
        return 'shared';
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return 'cancelled';
    }
    return 'unsupported';
  }

  function openChannelUrl(channel, opts) {
    const text = opts.text || '';
    if (channel === 'whatsapp') {
      const phone = String(opts.phone || '').replace(/\D+/g, '');
      const base = phone ? `https://wa.me/${phone}` : 'https://wa.me/';
      window.open(`${base}?text=${encodeURIComponent(text)}`, '_blank');
      return;
    }
    if (channel === 'gmail') {
      const to = String(opts.to || '').trim();
      const sub = String(opts.subject || '').trim();
      const url = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(sub)}&body=${encodeURIComponent(text)}`;
      window.open(url, '_blank');
      return;
    }
    // Default email app (mailto)
    const to = String(opts.to || '').trim();
    const sub = String(opts.subject || '').trim();
    window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(sub)}&body=${encodeURIComponent(text)}`;
  }

  // =========================================================
  // 5. UNIFIED 3-FORMAT SHARE MODAL (COPY / PDF / EXCEL)
  // =========================================================
  function openUniversalShareModal(channel, dataset) {
    document.getElementById('sshModalWrap')?.remove();
    injectStyles();

    const isWa = channel === 'whatsapp';
    let activeFormat = 'text'; // 'text' | 'pdf' | 'excel'
    let pdfOrientation = dataset.defaultOrientation || 'landscape';

    const mainRowsCount = dataset.sheets.reduce((s, sh) => s + sh.rows.length, 0);
    const defaultSubject = dataset.title || `${getFestBrand().name} — ${activeWing} Report`;
    const initialText = buildFormattedShareText(dataset, isWa);
    const savedPhone = (function () { try { return sessionStorage.getItem('ssh_last_wa_phone') || ''; } catch (_) { return ''; } })();
    const savedEmail = (function () { try { return sessionStorage.getItem('ssh_last_email') || ''; } catch (_) { return ''; } })();

    const wrap = document.createElement('div');
    wrap.id = 'sshModalWrap';

    function renderModalContent() {
      const pdfFileName = safeFilename(dataset.title || `${activeWing}_Report`, 'pdf');
      const xlsFileName = safeFilename(dataset.title || `${activeWing}_Report`, 'xlsx');

      wrap.innerHTML = `
        <div class="ssh-modal">
          <div class="ssh-head ${isWa ? 'wa-theme' : 'email-theme'}">
            <div>
              <h3 style="margin:0;font-size:18px;font-weight:900;">
                ${isWa ? '💬 Share via WhatsApp' : '📧 Share via Email'}
              </h3>
              <div style="font-size:12px;opacity:0.78;margin-top:2px;font-weight:700;">
                ${esc(dataset.title)} • ${mainRowsCount} row${mainRowsCount !== 1 ? 's' : ''}
              </div>
            </div>
            <button type="button" id="sshCloseX"
              style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:900;cursor:pointer;">✕</button>
          </div>

          <div class="ssh-body">
            <!-- 3 Share Format Selector -->
            <div>
              <div style="font-size:11px;font-weight:900;text-transform:uppercase;letter-spacing:0.04em;opacity:0.68;margin-bottom:7px;">
                Choose Share Format:
              </div>
              <div class="ssh-fmt-grid">
                <button type="button" class="ssh-fmt-card ${activeFormat === 'text' ? 'active' : ''}" data-ssh-fmt="text">
                  <span style="font-size:22px;line-height:1;">📋</span>
                  <div>
                    <div style="font-weight:900;font-size:12.5px;">Copy / Paste</div>
                    <div style="font-size:10.5px;opacity:0.74;">Formatted Text</div>
                  </div>
                </button>
                <button type="button" class="ssh-fmt-card pdf-fmt ${activeFormat === 'pdf' ? 'active' : ''}" data-ssh-fmt="pdf">
                  <span style="font-size:22px;line-height:1;">📄</span>
                  <div>
                    <div style="font-weight:900;font-size:12.5px;">PDF File</div>
                    <div style="font-size:10.5px;opacity:0.74;">Attach / Share .pdf</div>
                  </div>
                </button>
                <button type="button" class="ssh-fmt-card xls-fmt ${activeFormat === 'excel' ? 'active' : ''}" data-ssh-fmt="excel">
                  <span style="font-size:22px;line-height:1;">📊</span>
                  <div>
                    <div style="font-weight:900;font-size:12.5px;">Excel File</div>
                    <div style="font-size:10.5px;opacity:0.74;">Attach / Share .xlsx</div>
                  </div>
                </button>
              </div>
            </div>

            <!-- Recipient Fields -->
            ${isWa ? `
              <div>
                <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px;">WhatsApp Number (Optional)</label>
                <input id="sshPhone" class="ssh-inp" type="tel" value="${esc(savedPhone)}"
                  placeholder="e.g. 919876543210 — leave blank to pick any group or contact" />
              </div>
            ` : `
              <div style="display:grid;grid-template-columns:1fr 1.3fr;gap:9px;">
                <div>
                  <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px;">Recipient Email (Optional)</label>
                  <input id="sshTo" class="ssh-inp" type="email" value="${esc(savedEmail)}" placeholder="name@example.com" />
                </div>
                <div>
                  <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px;">Email Subject</label>
                  <input id="sshSub" class="ssh-inp" type="text" value="${esc(defaultSubject)}" />
                </div>
              </div>
            `}

            <!-- Format-Specific Panel -->
            ${activeFormat === 'text' ? `
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">
                  <label style="font-size:11.5px;font-weight:800;">Message Preview (Editable)</label>
                  <button type="button" id="sshCopyInlineBtn" class="ssh-btn" style="padding:4px 10px;font-size:11px;">📋 Copy Text</button>
                </div>
                <textarea id="sshBodyTxt" class="ssh-txt" rows="10">${esc(initialText)}</textarea>
              </div>
            ` : (activeFormat === 'pdf' ? `
              <div class="ssh-file-card">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                  <div style="display:flex;align-items:center;gap:10px;">
                    <span style="font-size:28px;">📄</span>
                    <div>
                      <div style="font-weight:900;font-size:13.5px;">${esc(pdfFileName)}</div>
                      <div style="font-size:11.5px;opacity:0.75;">
                        ${dataset.sheets.length} section${dataset.sheets.length > 1 ? 's' : ''} • ${mainRowsCount} rows • Clean print-ready PDF
                      </div>
                    </div>
                  </div>
                  <select id="sshPdfOrient" class="ssh-sel" style="width:auto !important;min-width:130px;padding:6px 10px !important;">
                    <option value="landscape" ${pdfOrientation === 'landscape' ? 'selected' : ''}>📐 Landscape A4</option>
                    <option value="portrait" ${pdfOrientation === 'portrait' ? 'selected' : ''}>📄 Portrait A4</option>
                  </select>
                </div>
                <div style="font-size:11.5px;opacity:0.78;line-height:1.45;">
                  📱 <strong>On Mobile:</strong> Attaches the PDF directly to ${isWa ? 'WhatsApp' : 'Email / Gmail'}.<br/>
                  💻 <strong>On PC / Laptop:</strong> Downloads the PDF automatically &amp; opens ${isWa ? 'WhatsApp' : 'Email / Gmail'} with the message ready so you can attach it in 1 click!
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:8px;">
                  <button type="button" id="sshDlPdfOnly" class="ssh-btn pdf">⬇️ Download PDF Only</button>
                </div>
              </div>
            ` : `
              <div class="ssh-file-card">
                <div style="display:flex;align-items:center;gap:10px;">
                  <span style="font-size:28px;">📊</span>
                  <div>
                    <div style="font-weight:900;font-size:13.5px;">${esc(xlsFileName)}</div>
                    <div style="font-size:11.5px;opacity:0.75;">
                      Sheets: <strong>${esc(dataset.sheets.map(s => s.name).join(', '))}</strong> • ${mainRowsCount} rows
                    </div>
                  </div>
                </div>
                <div style="font-size:11.5px;opacity:0.78;line-height:1.45;">
                  📱 <strong>On Mobile:</strong> Attaches the Excel (.xlsx) file directly to ${isWa ? 'WhatsApp' : 'Email / Gmail'}.<br/>
                  💻 <strong>On PC / Laptop:</strong> Downloads the Excel file automatically &amp; opens ${isWa ? 'WhatsApp' : 'Email / Gmail'} with the cover note ready!
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:8px;">
                  <button type="button" id="sshDlXlsOnly" class="ssh-btn excel">⬇️ Download Excel Only</button>
                </div>
              </div>
            `)}

            <div id="sshStatusNote" class="ssh-status-note"></div>
          </div>

          <div class="ssh-foot">
            <button type="button" id="sshCopyFootBtn" class="ssh-btn">📋 Copy Text</button>
            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
              <button type="button" id="sshCancelBtn" class="ssh-btn">Close</button>
              ${isWa ? `
                <button type="button" id="sshPrimarySendBtn" class="ssh-btn wa">
                  ${activeFormat === 'text'
                    ? '💬 Share Text on WhatsApp'
                    : (activeFormat === 'pdf' ? '💬 Share PDF on WhatsApp' : '💬 Share Excel on WhatsApp')
                  }
                </button>
              ` : `
                <button type="button" id="sshGmailSendBtn" class="ssh-btn gmail">
                  ${activeFormat === 'text'
                    ? '📨 Gmail Web'
                    : (activeFormat === 'pdf' ? '📨 PDF via Gmail' : '📨 Excel via Gmail')
                  }
                </button>
                <button type="button" id="sshPrimarySendBtn" class="ssh-btn email">
                  ${activeFormat === 'text'
                    ? '✉️ Email App'
                    : (activeFormat === 'pdf' ? '✉️ PDF via Email App' : '✉️ Excel via Email App')
                  }
                </button>
              `}
            </div>
          </div>
        </div>
      `;

      bindModalEvents();
    }

    function setNote(msg, isErr = false) {
      const n = document.getElementById('sshStatusNote');
      if (!n) return;
      n.className = `ssh-status-note ${isErr ? 'err' : 'ok'}`;
      n.textContent = msg;
    }

    function readRecipientInputs() {
      const phone = document.getElementById('sshPhone')?.value.trim() || '';
      const to = document.getElementById('sshTo')?.value.trim() || '';
      const subject = document.getElementById('sshSub')?.value.trim() || defaultSubject;
      try {
        if (phone) sessionStorage.setItem('ssh_last_wa_phone', phone);
        if (to) sessionStorage.setItem('ssh_last_email', to);
      } catch (_) {}
      return { phone, to, subject };
    }

    async function handleFileShare(targetChannel, format) {
      const rec = readRecipientInputs();
      const sendBtn = document.getElementById('sshPrimarySendBtn');
      const gmailBtn = document.getElementById('sshGmailSendBtn');
      if (sendBtn) sendBtn.disabled = true;
      if (gmailBtn) gmailBtn.disabled = true;

      try {
        setNote(`⏳ Preparing ${format === 'pdf' ? 'PDF' : 'Excel'} file...`);
        const built = format === 'pdf'
          ? await buildRealPdfFile(dataset, pdfOrientation)
          : await buildRealExcelFile(dataset);

        const cover = buildCoverNote(dataset, built.fileName, format === 'pdf' ? 'PDF' : 'Excel');

        // Try direct OS/Mobile File Share first (if no specific phone/email is forcing a web link)
        const shouldTryNative = !rec.phone && !rec.to && targetChannel !== 'gmail';
        if (shouldTryNative) {
          const nativeRes = await tryNativeFileShare(built.file, rec.subject, cover);
          if (nativeRes === 'shared') {
            setNote(`✅ ${built.fileName} shared successfully!`);
            return;
          }
          if (nativeRes === 'cancelled') {
            setNote('Share cancelled.');
            return;
          }
        }

        // Desktop / Direct Recipient flow: Download the real file + open WhatsApp / Gmail / Email App
        triggerBlobDownload(built.blob, built.fileName);
        setNote(`✅ Downloaded "${built.fileName}"! Attach it in the ${targetChannel === 'whatsapp' ? 'WhatsApp' : (targetChannel === 'gmail' ? 'Gmail' : 'Email')} window now.`);
        setTimeout(() => {
          openChannelUrl(targetChannel, {
            phone: rec.phone,
            to: rec.to,
            subject: rec.subject,
            text: cover
          });
        }, 350);
      } catch (err) {
        setNote(`❌ Could not generate ${format.toUpperCase()}: ${err.message}`, true);
      } finally {
        if (sendBtn) sendBtn.disabled = false;
        if (gmailBtn) gmailBtn.disabled = false;
      }
    }

    function bindModalEvents() {
      const close = () => wrap.remove();
      document.getElementById('sshCloseX').onclick = close;
      document.getElementById('sshCancelBtn').onclick = close;

      wrap.querySelectorAll('[data-ssh-fmt]').forEach(btn => {
        btn.onclick = () => {
          activeFormat = btn.dataset.sshFmt;
          renderModalContent();
        };
      });

      document.getElementById('sshPdfOrient')?.addEventListener('change', e => {
        pdfOrientation = e.target.value;
      });

      const doCopy = () => {
        const txt = document.getElementById('sshBodyTxt')?.value || initialText;
        navigator.clipboard?.writeText(txt);
        setNote('✅ Formatted text copied to clipboard! Paste anywhere in WhatsApp or Email.');
        notify('✅ Copied to clipboard!');
      };

      document.getElementById('sshCopyInlineBtn')?.addEventListener('click', doCopy);
      document.getElementById('sshCopyFootBtn')?.addEventListener('click', doCopy);

      document.getElementById('sshDlPdfOnly')?.addEventListener('click', async e => {
        const b = e.currentTarget;
        b.disabled = true;
        try {
          setNote('⏳ Generating PDF file...');
          const { blob, fileName } = await buildRealPdfFile(dataset, pdfOrientation);
          triggerBlobDownload(blob, fileName);
          setNote(`✅ PDF downloaded: ${fileName}`);
        } catch (err) {
          setNote(`❌ PDF error: ${err.message}`, true);
        } finally {
          b.disabled = false;
        }
      });

      document.getElementById('sshDlXlsOnly')?.addEventListener('click', async e => {
        const b = e.currentTarget;
        b.disabled = true;
        try {
          setNote('⏳ Generating Excel file...');
          const { blob, fileName } = await buildRealExcelFile(dataset);
          triggerBlobDownload(blob, fileName);
          setNote(`✅ Excel downloaded: ${fileName}`);
        } catch (err) {
          setNote(`❌ Excel error: ${err.message}`, true);
        } finally {
          b.disabled = false;
        }
      });

      document.getElementById('sshPrimarySendBtn')?.addEventListener('click', () => {
        const target = isWa ? 'whatsapp' : 'email';
        if (activeFormat === 'text') {
          const rec = readRecipientInputs();
          const txt = document.getElementById('sshBodyTxt')?.value || initialText;
          openChannelUrl(target, { phone: rec.phone, to: rec.to, subject: rec.subject, text: txt });
        } else {
          handleFileShare(target, activeFormat);
        }
      });

      document.getElementById('sshGmailSendBtn')?.addEventListener('click', () => {
        if (activeFormat === 'text') {
          const rec = readRecipientInputs();
          const txt = document.getElementById('sshBodyTxt')?.value || initialText;
          openChannelUrl('gmail', { to: rec.to, subject: rec.subject, text: txt });
        } else {
          handleFileShare('gmail', activeFormat);
        }
      });
    }

    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.body.appendChild(wrap);
    renderModalContent();
  }

  // =========================================================
  // 6. AUTO-INJECT MISSING EMAIL & WHATSAPP BUTTONS BESIDE PDF/EXCEL BARS
  // =========================================================
  function ensureShareButtonsBesideToolbars() {
    // 1. Admin -> 9. Entered Results (#erExpXlsBtn)
    const erXls = document.getElementById('erExpXlsBtn');
    if (erXls && erXls.parentElement && !document.getElementById('sshErEmailBtn')) {
      const em = document.createElement('button');
      em.id = 'sshErEmailBtn';
      em.type = 'button';
      em.className = 'ssh-inj-btn email';
      em.textContent = '📧 Email';
      const wa = document.createElement('button');
      wa.id = 'sshErWaBtn';
      wa.type = 'button';
      wa.className = 'ssh-inj-btn wa';
      wa.textContent = '💬 WhatsApp';
      erXls.insertAdjacentElement('afterend', wa);
      erXls.insertAdjacentElement('afterend', em);
    }

    // 2. Admin -> 5. Participants Directory (#phDirXlsBtn)
    const dirXls = document.getElementById('phDirXlsBtn');
    if (dirXls && dirXls.parentElement && !document.getElementById('sshDirEmailBtn')) {
      const em = document.createElement('button');
      em.id = 'sshDirEmailBtn';
      em.type = 'button';
      em.className = 'ssh-inj-btn email';
      em.textContent = '📧 Email';
      const wa = document.createElement('button');
      wa.id = 'sshDirWaBtn';
      wa.type = 'button';
      wa.className = 'ssh-inj-btn wa';
      wa.textContent = '💬 WhatsApp';
      dirXls.insertAdjacentElement('afterend', wa);
      dirXls.insertAdjacentElement('afterend', em);
    }

    // 3. Admin -> 12. Search Hub (#shPrintBtn)
    const shPrint = document.getElementById('shPrintBtn');
    if (shPrint && shPrint.parentElement && !document.getElementById('sshShEmailBtn')) {
      const xls = document.createElement('button');
      xls.id = 'sshShXlsBtn';
      xls.type = 'button';
      xls.className = 'ssh-inj-btn excel';
      xls.textContent = '📊 Excel';
      xls.onclick = async () => {
        const data = extractContextForButton(xls);
        if (!data || !data.sheets.some(s => s.rows.length > 0)) {
          notify('Select a Candidate, Program, or Team first to export Excel.', true);
          return;
        }
        try {
          const { blob, fileName } = await buildRealExcelFile(data);
          triggerBlobDownload(blob, fileName);
          notify('✅ Excel downloaded!');
        } catch (err) {
          notify('Excel error: ' + err.message, true);
        }
      };
      const em = document.createElement('button');
      em.id = 'sshShEmailBtn';
      em.type = 'button';
      em.className = 'ssh-inj-btn email';
      em.textContent = '📧 Email';
      const wa = document.createElement('button');
      wa.id = 'sshShWaBtn';
      wa.type = 'button';
      wa.className = 'ssh-inj-btn wa';
      wa.textContent = '💬 WhatsApp';
      shPrint.insertAdjacentElement('afterend', wa);
      shPrint.insertAdjacentElement('afterend', em);
      shPrint.insertAdjacentElement('afterend', xls);
    }

    // 4. Generic toolbar check: any bar with both PDF & Excel buttons but no Email/WhatsApp
    const xlsButtons = Array.from(document.querySelectorAll('button')).filter(b =>
      b.offsetParent !== null &&
      !b.closest('#sshModalWrap') &&
      /^(📊\s*)?Excel(\s*\(\d+\))?$/i.test(cleanText(b.textContent))
    );

    xlsButtons.forEach((xb, idx) => {
      const bar = xb.parentElement;
      if (!bar || bar.dataset.sshBarChecked === '1') return;
      const siblings = Array.from(bar.querySelectorAll('button'));
      const hasPdf = siblings.some(b => /PDF/i.test(b.textContent || ''));
      const hasEmail = siblings.some(b => /\bEmail\b/i.test(b.textContent || ''));
      const hasWa = siblings.some(b => /WhatsApp/i.test(b.textContent || ''));
      if (hasPdf && !hasEmail && !hasWa) {
        bar.dataset.sshBarChecked = '1';
        const em = document.createElement('button');
        em.type = 'button';
        em.className = 'ssh-inj-btn email';
        em.dataset.sshAutoBar = String(idx);
        em.textContent = '📧 Email';
        const wa = document.createElement('button');
        wa.type = 'button';
        wa.className = 'ssh-inj-btn wa';
        wa.dataset.sshAutoBar = String(idx);
        wa.textContent = '💬 WhatsApp';
        xb.insertAdjacentElement('afterend', wa);
        xb.insertAdjacentElement('afterend', em);
      }
    });
  }

  // =========================================================
  // 7. GLOBAL CAPTURE INTERCEPTOR FOR ALL EMAIL & WHATSAPP BUTTONS
  // =========================================================
  function isShareTriggerButton(btn) {
    if (!btn || btn.disabled) return null;
    if (btn.closest('#sshModalWrap')) return null;
    if (btn.closest('aside, nav, [id*="sidebar" i], [class*="sidebar" i]')) return null;

    const id = String(btn.id || '');
    const txt = cleanText(btn.textContent);

    // Exclude WhatsApp Poster generators or login/form submit buttons
    if (/Poster|Certificate|Sign\s*In|Login|Send\s*Test|Open\s*WhatsApp|Open\s*Email/i.test(txt)) return null;

    // Known Share Button IDs across all modules
    if (/EmailBtn$/i.test(id) || /^ssh.*EmailBtn$/i.test(id)) return 'email';
    if (/WaBtn$/i.test(id) || /^ssh.*WaBtn$/i.test(id)) return 'whatsapp';

    // Exact/Clean Email or WhatsApp action buttons anywhere in the portal
    if (/^(📧\s*|✉️\s*|📨\s*)?(Share\s+via\s+)?Email(\s*\(\d+\))?$/i.test(txt)) return 'email';
    if (/^(💬\s*|📱\s*)?(Share\s+via\s+|Share\s+on\s+)?WhatsApp(\s*\(\d+\))?$/i.test(txt)) return 'whatsapp';

    return null;
  }

  function installGlobalShareInterceptor() {
    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      const channel = isShareTriggerButton(btn);
      if (!channel) return;

      const dataset = extractContextForButton(btn);
      if (!dataset) return; // Fall back to native behavior only if no extractable data exists

      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      const totalRows = dataset.sheets.reduce((s, sh) => s + sh.rows.length, 0);
      if (totalRows === 0) {
        notify('No data available in the current view to share yet.', true);
        return;
      }

      openUniversalShareModal(channel, dataset);
    }, true);
  }

  // =========================================================
  // 8. BOOTSTRAP
  // =========================================================
  function boot() {
    injectStyles();
    installGlobalShareInterceptor();
    ensureShareButtonsBesideToolbars();

    setTimeout(() => { injectStyles(); ensureShareButtonsBesideToolbars(); }, 700);
    setTimeout(() => { injectStyles(); ensureShareButtonsBesideToolbars(); }, 1800);

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      clearTimeout(obsTimer);
      obsTimer = setTimeout(ensureShareButtonsBesideToolbars, 180);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();