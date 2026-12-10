// judging-manager.js - Admin Judging List Downloader (Search by Code/Name, PDF & Excel,
// Pre-Registered Song/Topic Support & Per-Item Pre-Registration Setup)
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const wingIcon = isSports ? '⚽' : '🎨';

  const CRITERIA_PRESETS = {
    standard: 'Presentation (25), Skill / Content (25), Creativity (25), Overall (25)',
    song: 'Sruti / Pitch (30), Tala / Rhythm (30), Bhava / Feel (20), Overall (20)',
    speech: 'Content & Depth (30), Language & Style (25), Delivery & Confidence (25), Impact (20)',
    dance: 'Choreography (30), Rhythm & Sync (30), Expression & Costume (20), Impact (20)',
    writing: 'Theme & Originality (30), Language & Style (30), Structure (20), Neatness (20)',
    simple: 'Marks (100)'
  };

  const st = {
    fest: null,
    teams: [],
    categories: [],
    items: [],
    participants: [],
    registrations: [],
    schedules: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    partsById: {},
    loading: false
  };

  const ui = {
    search: '',
    catFilter: '',
    onlyPreReg: false,
    selectedItemId: '',
    showTeamName: false,
    showCandidateName: false,
    includeItemDetails: true,
    criteriaPreset: 'standard',
    criteriaText: CRITERIA_PRESETS.standard,
    judgeCopies: 1,
    activeModalTab: 'download', // 'download' | 'configure'
    cfgSearch: '',
    cfgCat: ''
  };

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else alert(msg);
  }

  function getStudentCode(p) {
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
  }

  function getRegCodeLetter(r) {
    return String((r && (r.code_letter || r.code || r.code_no)) || '').trim();
  }

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || 'Individual'
    ).trim() || 'Individual';
  }

  function parseCriteriaColumns(text) {
    const cols = String(text || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    return cols.length ? cols.slice(0, 6) : ['Marks (100)'];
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
  // 1. FETCH INTERCEPTOR (Attach requires_item_details on Item Create & Auto-Sync)
  // =========================================================
  const prevFetch = window.fetch.bind(window);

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

  window.fetch = async function (input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    if (method === 'POST' && rawUrl.includes('/rest/v1/items') && init && typeof init.body === 'string') {
      try {
        const chk = document.getElementById('jmNewItemPreReg');
        if (chk) {
          const reqVal = Boolean(chk.checked);
          const body = JSON.parse(init.body);
          if (Array.isArray(body)) {
            body.forEach(r => { if (r && r.requires_item_details === undefined) r.requires_item_details = reqVal; });
          } else if (body && typeof body === 'object' && body.requires_item_details === undefined) {
            body.requires_item_details = reqVal;
          }
          init = Object.assign({}, init, { body: JSON.stringify(body) });
        }
      } catch (_) {}
    }

    const res = await prevFetch(input, init);

    if (res.ok && ['POST', 'PATCH', 'DELETE'].includes(method) &&
        /\/rest\/v1\/(items|registrations|stage_schedules|teams|categories|participants)/.test(rawUrl)) {
      if (method === 'POST' && rawUrl.includes('/rest/v1/items')) {
        const chk = document.getElementById('jmNewItemPreReg');
        if (chk) chk.checked = false;
      }
      clearTimeout(window.__jmReloadTimer);
      window.__jmReloadTimer = setTimeout(() => loadJudgingData(true), 420);
    }

    return res;
  };

  // =========================================================
  // 2. STYLES
  // =========================================================
  function injectStyles() {
    if (document.getElementById('jmManagerStyles')) return;
    const style = document.createElement('style');
    style.id = 'jmManagerStyles';
    style.textContent = `
      /* 4. Items Pre-Reg Toggle Pill */
      .jm-prereg-pill {
        border: 1px solid #cbd5e1;
        background: #f8fafc;
        color: #475569;
        font-size: 11px;
        font-weight: 800;
        padding: 3px 8px;
        border-radius: 999px;
        cursor: pointer;
        margin-right: 6px;
        white-space: nowrap;
        transition: all 0.14s ease;
      }
      .jm-prereg-pill.on {
        background: #fef3c7;
        border-color: #f59e0b;
        color: #92400e;
      }
      .jm-prereg-pill:hover { filter: brightness(0.95); }

      .jm-new-prereg-lbl {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 7px 11px;
        border-radius: 10px;
        border: 1.5px solid #cbd5e1;
        background: #fffbeb;
        color: #92400e;
        font-size: 12px;
        font-weight: 800;
        cursor: pointer;
        white-space: nowrap;
      }

      /* Panel & Modal */
      .jm-panel {
        margin-top: 20px;
        padding: 20px;
        border-radius: 20px;
        border: 1px solid #e2e8f0;
        background: rgba(255, 255, 255, 0.97);
        box-shadow: 0 12px 30px -14px rgba(15, 23, 42, 0.08);
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      body.fest-dark .jm-panel {
        background: rgba(15, 23, 42, 0.94);
        border-color: #334155;
        color: #f8fafc;
      }
      .jm-backdrop {
        position: fixed;
        inset: 0;
        z-index: 10115;
        background: rgba(2, 6, 23, 0.78);
        backdrop-filter: blur(6px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 14px;
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      .jm-modal {
        background: #ffffff;
        color: #0f172a;
        width: 100%;
        max-width: 1080px;
        max-height: 92vh;
        display: flex;
        flex-direction: column;
        border-radius: 22px;
        overflow: hidden;
        box-shadow: 0 28px 68px rgba(0, 0, 0, 0.5);
      }
      body.fest-dark .jm-modal {
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
      }
      .jm-modal-head {
        padding: 16px 22px;
        border-bottom: 1px solid #e2e8f0;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
      }
      body.fest-dark .jm-modal-head { border-color: #1e293b; }
      .jm-modal-body {
        padding: 18px 22px 24px;
        overflow-y: auto;
        flex: 1;
      }

      .jm-inp, .jm-sel {
        border: 1.5px solid #cbd5e1 !important;
        border-radius: 10px !important;
        padding: 8px 11px !important;
        font-size: 12.5px !important;
        background: #ffffff !important;
        color: #0f172a !important;
        outline: none;
        box-sizing: border-box;
      }
      body.fest-dark .jm-inp, body.fest-dark .jm-sel {
        background: #1e293b !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
      }

      html body button.jm-btn[type="button"] {
        border: 1px solid #cbd5e1 !important;
        background-color: #ffffff !important;
        color: #0f172a !important;
        -webkit-text-fill-color: #0f172a !important;
        padding: 8px 13px;
        border-radius: 10px;
        font-size: 12px;
        font-weight: 800;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        white-space: nowrap;
        transition: all 0.15s ease;
      }
      body.fest-dark button.jm-btn[type="button"] {
        background-color: #1e293b !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
        -webkit-text-fill-color: #f8fafc !important;
      }
      html body button.jm-btn.primary[type="button"] {
        border: none !important;
        background-color: #4f46e5 !important;
        background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body[data-fest-wing="Sports"] button.jm-btn.primary[type="button"] {
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #0d9488) !important;
      }
      html body button.jm-btn.pdf[type="button"] {
        border: none !important;
        background-color: #e11d48 !important;
        background-image: linear-gradient(135deg, #e11d48, #be123c) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body button.jm-btn.excel[type="button"] {
        border: none !important;
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #047857) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body button.jm-btn:disabled { opacity: 0.45; cursor: not-allowed; }

      .jm-workspace {
        display: grid;
        grid-template-columns: 310px minmax(0, 1fr);
        gap: 16px;
        align-items: start;
      }
      @media (max-width: 860px) {
        .jm-workspace { grid-template-columns: 1fr; }
      }

      .jm-item-picker {
        border: 1px solid #e2e8f0;
        border-radius: 15px;
        background: #f8fafc;
        overflow: hidden;
      }
      body.fest-dark .jm-item-picker {
        background: rgba(30, 41, 59, 0.55);
        border-color: #334155;
      }
      .jm-item-list {
        max-height: 450px;
        overflow-y: auto;
        padding: 7px;
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      .jm-pick-row {
        padding: 9px 11px;
        border-radius: 11px;
        border: 1.5px solid #e2e8f0;
        background: #ffffff;
        cursor: pointer;
        text-align: left;
        transition: all 0.14s ease;
      }
      .jm-pick-row:hover { border-color: #6366f1; }
      .jm-pick-row.active {
        border-color: #4f46e5;
        background: #eef2ff;
        box-shadow: 0 4px 12px -4px rgba(79, 70, 229, 0.28);
      }
      body[data-fest-wing="Sports"] .jm-pick-row.active {
        border-color: #059669;
        background: #ecfdf5;
      }
      body.fest-dark .jm-pick-row {
        background: #0f172a;
        border-color: #334155;
      }
      body.fest-dark .jm-pick-row.active {
        background: rgba(79, 70, 229, 0.25);
        border-color: #818cf8;
      }

      .jm-preview-card {
        border: 1.5px solid #e2e8f0;
        border-radius: 16px;
        padding: 16px;
        background: #ffffff;
      }
      body.fest-dark .jm-preview-card {
        background: #0f172a;
        border-color: #334155;
      }

      .jm-options-box {
        padding: 12px 14px;
        border-radius: 13px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        margin: 12px 0;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      body.fest-dark .jm-options-box {
        background: rgba(30, 41, 59, 0.55);
        border-color: #334155;
      }

      .jm-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 10.5px;
        font-weight: 800;
        white-space: nowrap;
      }
      .jm-b-amber { background: #fef3c7; color: #92400e; }
      .jm-b-blue { background: #dbeafe; color: #1d4ed8; }
      .jm-b-green { background: #dcfce7; color: #166534; }
      .jm-b-red { background: #fee2e2; color: #b91c1c; }
      .jm-b-slate { background: #f1f5f9; color: #475569; }
      body.fest-dark .jm-b-slate { background: #1e293b; color: #cbd5e1; }

      .jm-table-wrap { width: 100%; overflow-x: auto; border: 1px solid #e2e8f0; border-radius: 12px; }
      body.fest-dark .jm-table-wrap { border-color: #334155; }
      .jm-table { width: 100%; border-collapse: collapse; font-size: 12px; }
      .jm-table th {
        background: #f1f5f9; padding: 8px 10px; text-align: left;
        font-size: 10.5px; font-weight: 800; text-transform: uppercase;
        border-bottom: 1.5px solid #e2e8f0; white-space: nowrap;
      }
      .jm-table td { padding: 8px 10px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
      body.fest-dark .jm-table th { background: #1e293b; border-color: #334155; }
      body.fest-dark .jm-table td { border-color: rgba(51, 65, 85, 0.5); }
    `;
    document.head.appendChild(style);
  }

  // =========================================================
  // 3. DATA LOADER
  // =========================================================
  async function loadJudgingData(silent = false) {
    if (st.loading) return;
    st.loading = true;
    try {
      const [festArr, teams, cats, items, parts, regs, scheds] = await Promise.all([
        restGet('fest_settings?select=*&limit=1'),
        restGet('teams?select=*&order=name.asc'),
        restGet('categories?select=*&order=name.asc'),
        restGet(`items?select=*&wing=eq.${activeWing}&order=name.asc`),
        restGet('participants?select=*&order=chest_no.asc'),
        restGet(`registrations?select=*&wing=eq.${activeWing}`),
        restGet(`stage_schedules?select=*&wing=eq.${activeWing}`)
      ]);

      st.fest = (Array.isArray(festArr) && festArr[0]) || null;
      st.teams = Array.isArray(teams) ? teams : [];
      st.categories = Array.isArray(cats) ? cats : [];
      st.items = Array.isArray(items) ? items : [];
      st.participants = Array.isArray(parts) ? parts : [];
      st.registrations = Array.isArray(regs) ? regs : [];
      st.schedules = Array.isArray(scheds) ? scheds : [];

      st.teamsById = {};
      st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });
      st.catsById = {};
      st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
      st.itemsById = {};
      st.items.forEach(it => { st.itemsById[String(it.id)] = it; });
      st.partsById = {};
      st.participants.forEach(p => { st.partsById[String(p.id)] = p; });

      enhanceItemsTabPreRegControl();
      renderInlineJudgingPanel();
      if (document.getElementById('jmModalWrap')) {
        renderJudgingModalBody();
      }
    } catch (_) {
    } finally {
      st.loading = false;
    }
  }

  // =========================================================
  // 4. ENHANCE 4. ITEMS TAB WITH 1-CLICK "🎵 Song/Topic" TOGGLE
  // =========================================================
  function enhanceItemsTabPreRegControl() {
    const sec = document.getElementById('section-items');
    if (!sec) return;

    // 1. Add checkbox to Add Item form
    if (!document.getElementById('jmNewItemPreReg')) {
      const anchor = document.getElementById('srNewItemSlots') ||
        document.getElementById('racItemStageType') ||
        Array.from(sec.querySelectorAll('select')).find(s => Array.from(s.options).some(o => o.value === 'Individual'));
      if (anchor && anchor.parentElement) {
        const lbl = document.createElement('label');
        lbl.className = 'jm-new-prereg-lbl';
        lbl.title = 'Enable if teams must pre-register Song / Poem / Speech Topic for Judging Sheet';
        lbl.innerHTML = `<input id="jmNewItemPreReg" type="checkbox" style="width:14px;height:14px;accent-color:#d97706;" /> 🎵 Song/Topic`;
        anchor.insertAdjacentElement('afterend', lbl);
      }
    }

    // 2. Add 1-click toggle pill beside each item row
    const delBtns = Array.from(sec.querySelectorAll('button')).filter(b =>
      /deleteItem/i.test(b.getAttribute('onclick') || '') || /^(Delete|ഡിലീറ്റ്)$/i.test(b.textContent.trim())
    );

    delBtns.forEach(delBtn => {
      const m = (delBtn.getAttribute('onclick') || '').match(/\(\s*['"]?([^'",)\s]+)['"]?/);
      if (!m) return;
      const item = st.itemsById[String(m[1])];
      if (!item) return;

      const row = delBtn.closest('tr, li, .flex');
      if (!row) return;

      const isOn = Boolean(item.requires_item_details);
      let pill = row.querySelector('.jm-prereg-pill');
      if (!pill) {
        pill = document.createElement('button');
        pill.type = 'button';
        const host = row.querySelector('.sr-slots-pill') || row.querySelector('.rac-stage-pill') || delBtn.closest('.ae-btn-group') || delBtn;
        host.parentElement.insertBefore(pill, host);
      }

      pill.className = 'jm-prereg-pill ' + (isOn ? 'on' : '');
      pill.textContent = isOn ? '🎵 Song/Topic: ON' : '🎵 Song/Topic: OFF';
      pill.title = 'Click to toggle advance Song/Poem/Topic registration & Judging Sheet column for this program';

      pill.onclick = async e => {
        e.preventDefault();
        e.stopPropagation();
        const nextVal = !item.requires_item_details;
        item.requires_item_details = nextVal;
        pill.className = 'jm-prereg-pill ' + (nextVal ? 'on' : '');
        pill.textContent = nextVal ? '🎵 Song/Topic: ON' : '🎵 Song/Topic: OFF';
        try {
          const { error } = await db.from('items').update({ requires_item_details: nextVal }).eq('id', item.id);
          if (error) throw error;
          notify(`"${item.name}" — Pre-Reg Song/Topic ${nextVal ? 'ENABLED' : 'DISABLED'}!`);
        } catch (err) {
          item.requires_item_details = !nextVal;
          enhanceItemsTabPreRegControl();
          notify('Error: ' + err.message, true);
        }
      };
    });
  }

  // =========================================================
  // 5. JUDGING ENTRIES BUILDER (Code Letters, Teams & Song/Topic Details)
  // =========================================================
  function getEntriesForItem(item) {
    if (!item) return [];
    const regs = st.registrations.filter(r => String(r.item_id) === String(item.id));
    const titleCounts = {};

    const rows = regs.map(r => {
      const part = st.partsById[String(r.participant_id)] || null;
      const team = st.teamsById[String(r.team_id || (part && part.team_id))] || null;
      const codeLetter = getRegCodeLetter(r);
      const title = String(r.item_title || '').trim();
      const details = String(r.item_details || '').trim();
      if (title) {
        const key = title.toLowerCase();
        titleCounts[key] = (titleCounts[key] || 0) + 1;
      }
      return {
        reg: r,
        part,
        team,
        codeLetter,
        studentCode: part ? getStudentCode(part) : '',
        title,
        details
      };
    });

    rows.forEach(r => {
      r.isDuplicateTitle = Boolean(r.title && titleCounts[r.title.toLowerCase()] > 1);
    });

    // Sort by Code Letter (A, B, C...) if assigned, otherwise by Chest/Admission No.
    rows.sort((a, b) => {
      if (a.codeLetter && b.codeLetter) {
        return a.codeLetter.localeCompare(b.codeLetter, undefined, { numeric: true });
      }
      if (a.codeLetter && !b.codeLetter) return -1;
      if (!a.codeLetter && b.codeLetter) return 1;
      return String(a.studentCode).localeCompare(String(b.studentCode), undefined, { numeric: true });
    });

    return rows;
  }

  function selectItemAndApplySmartDefaults(itemId) {
    ui.selectedItemId = String(itemId || '');
    const item = st.itemsById[ui.selectedItemId];
    if (!item) return;

    const needsDetails = Boolean(item.requires_item_details);
    ui.includeItemDetails = needsDetails;
    // For Song / Speech / Poem items where judge needs to know which team took which song/topic,
    // automatically turn ON Team Name + Item Details (Admin can toggle anytime!)
    ui.showTeamName = needsDetails;
    ui.showCandidateName = false;

    const nm = String(item.name || '').toLowerCase();
    if (/song|pattu|paattu|mappila|ganam|music|poem|recit|kavitha|qira|madh|burda/i.test(nm)) {
      ui.criteriaPreset = 'song';
      ui.criteriaText = CRITERIA_PRESETS.song;
    } else if (/speech|elocution|debate|prasang|talk|extempore|quiz/i.test(nm)) {
      ui.criteriaPreset = 'speech';
      ui.criteriaText = CRITERIA_PRESETS.speech;
    } else if (/oppana|duff|kolkali|arabana|dance|mime|skit|drama|group/i.test(nm)) {
      ui.criteriaPreset = 'dance';
      ui.criteriaText = CRITERIA_PRESETS.dance;
    } else if (/essay|story|writing|drawing|painting|calligraphy|poster|cartoon/i.test(nm)) {
      ui.criteriaPreset = 'writing';
      ui.criteriaText = CRITERIA_PRESETS.writing;
    } else {
      ui.criteriaPreset = 'standard';
      ui.criteriaText = CRITERIA_PRESETS.standard;
    }
  }

  // =========================================================
  // 6. PDF & EXCEL JUDGING SHEET GENERATORS
  // =========================================================
  function buildJudgingSheetPageHtml(item, entries, opts, judgeIndex, totalJudges) {
    const f = st.fest || {};
    const festName = isSports ? (f.sports_name || f.name || 'Sports Meet') : (f.name || 'Arts Fest');
    const festSub = [
      isSports ? (f.sports_venue || f.venue) : f.venue,
      isSports ? (f.sports_year || f.year) : f.year
    ].filter(Boolean).join(' • ');
    const logo = isSports ? (f.sports_logo || '') : (f.arts_logo || '');
    const accent = isSports ? '#065f46' : '#1e1b4b';
    const cat = st.catsById[String(item.category_id)];
    const sched = st.schedules.find(s => String(s.item_id) === String(item.id)) || null;
    const criteria = parseCriteriaColumns(opts.criteriaText);
    const detailHeading = item.item_detail_label || 'Song / Poem / Speech Topic';

    const showDetails = Boolean(opts.includeItemDetails);
    const showTeam = Boolean(opts.showTeamName);
    const showCand = Boolean(opts.showCandidateName);

    // Ensure at least 8 blank rows if no registrations yet so sheet is still usable manually
    const displayRows = entries.length > 0
      ? entries
      : Array.from({ length: 8 }, () => ({ empty: true }));

    return `
      <div class="sheet-page">
        <div class="sheet-hdr">
          <div class="hdr-left">
            ${logo ? `<img src="${logo}" class="hdr-logo" alt="Logo" />` : ''}
            <div>
              <div class="fest-name">${esc(festName)}</div>
              ${festSub ? `<div class="fest-sub">${esc(festSub)}</div>` : ''}
            </div>
          </div>
          <div class="hdr-right">
            <div class="doc-badge">OFFICIAL JUDGING SHEET${totalJudges > 1 ? ` — JUDGE ${judgeIndex}` : ''}</div>
            <div class="wing-tag">${wingIcon} ${activeWing} Competition${showDetails ? ' • With Item Details' : ''}</div>
          </div>
        </div>

        <div class="meta-grid">
          <div class="meta-cell">
            <span class="m-lbl">Program Code &amp; Name</span>
            <span class="m-val">${item.item_code ? `[${esc(item.item_code)}] ` : ''}${esc(item.name)}</span>
          </div>
          <div class="meta-cell">
            <span class="m-lbl">Category &amp; Type</span>
            <span class="m-val">${cat ? esc(cat.name) : 'General'} • ${esc(getItemType(item))}${!isSports ? ` (${item.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage'})` : ''}</span>
          </div>
          <div class="meta-cell">
            <span class="m-lbl">Stage / Date / Time</span>
            <span class="m-val">${sched ? esc([sched.stage, sched.date, sched.time].filter(Boolean).join(' • ')) : 'Stage: _________ • Time: ______'}</span>
          </div>
          <div class="meta-cell">
            <span class="m-lbl">Total Participants</span>
            <span class="m-val">${entries.length} Entries</span>
          </div>
        </div>

        <table class="judge-tbl">
          <thead>
            <tr>
              <th style="width:42px;text-align:center;">Sl.</th>
              <th style="width:74px;text-align:center;">Code Letter</th>
              ${showTeam ? `<th style="min-width:105px;">Team</th>` : ''}
              ${showCand ? `<th style="min-width:130px;">Candidate (Adm No)</th>` : ''}
              ${showDetails ? `<th style="min-width:190px;">${esc(detailHeading)}</th>` : ''}
              ${criteria.map(c => `<th style="text-align:center;min-width:68px;">${esc(c)}</th>`).join('')}
              <th style="width:66px;text-align:center;">Total</th>
              <th style="width:54px;text-align:center;">Grade</th>
              <th style="min-width:85px;">Remarks</th>
            </tr>
          </thead>
          <tbody>
            ${displayRows.map((r, i) => {
              if (r.empty) {
                return `
                  <tr>
                    <td style="text-align:center;">${i + 1}</td>
                    <td></td>
                    ${showTeam ? '<td></td>' : ''}
                    ${showCand ? '<td></td>' : ''}
                    ${showDetails ? '<td></td>' : ''}
                    ${criteria.map(() => '<td></td>').join('')}
                    <td></td><td></td><td></td>
                  </tr>
                `;
              }
              return `
                <tr>
                  <td style="text-align:center;font-weight:700;">${i + 1}</td>
                  <td style="text-align:center;font-weight:900;font-size:15px;">
                    ${r.codeLetter ? esc(r.codeLetter) : `<span style="font-size:11px;font-weight:700;color:#64748b;">#${esc(r.studentCode || (i + 1))}</span>`}
                  </td>
                  ${showTeam ? `<td style="font-weight:800;">${esc(r.team ? r.team.name : '—')}${r.team && r.team.code ? ` <span style="font-size:10px;color:#475569;">(${esc(r.team.code)})</span>` : ''}</td>` : ''}
                  ${showCand ? `<td><strong>${esc(r.part ? r.part.name : '—')}</strong>${r.studentCode ? `<div style="font-size:10px;color:#475569;">#${esc(r.studentCode)}</div>` : ''}</td>` : ''}
                  ${showDetails ? `
                    <td>
                      ${r.title
                        ? `<div style="font-weight:800;font-size:12px;">${esc(r.title)}</div>`
                        : `<span style="font-size:10.5px;color:#94a3b8;font-style:italic;">Not submitted</span>`
                      }
                      ${r.details ? `<div style="font-size:10.5px;color:#475569;margin-top:2px;">${esc(r.details)}</div>` : ''}
                    </td>
                  ` : ''}
                  ${criteria.map(() => '<td></td>').join('')}
                  <td></td>
                  <td></td>
                  <td></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>

        <div class="grade-note">
          <strong>Grading Guide:</strong> A Grade (80% &amp; above) &nbsp;•&nbsp; B Grade (70% – 79%) &nbsp;•&nbsp; C Grade (60% – 69%) &nbsp;&nbsp;|&nbsp;&nbsp;
          <em>Please ensure no ties for 1st, 2nd &amp; 3rd places where applicable.</em>
        </div>

        <div class="sig-row">
          <div class="sig-box">
            <div class="sig-line"></div>
            <div><strong>Judge Name:</strong> ________________________________</div>
          </div>
          <div class="sig-box">
            <div class="sig-line"></div>
            <div><strong>Judge Signature &amp; Date</strong></div>
          </div>
          <div class="sig-box">
            <div class="sig-line"></div>
            <div><strong>Stage Controller / Verified By</strong></div>
          </div>
        </div>
      </div>
    `;
  }

  function downloadJudgingPDF(itemsToPrint) {
    if (!itemsToPrint.length) {
      notify('Select at least one program first.', true);
      return;
    }

    const accent = isSports ? '#065f46' : '#1e1b4b';
    const copies = Math.max(1, Math.min(5, parseInt(ui.judgeCopies, 10) || 1));
    const useLandscape = ui.includeItemDetails || ui.showTeamName || ui.showCandidateName || parseCriteriaColumns(ui.criteriaText).length >= 4;

    let pagesHtml = '';
    itemsToPrint.forEach(item => {
      const entries = getEntriesForItem(item);
      const itemOpts = {
        includeItemDetails: itemsToPrint.length === 1 ? ui.includeItemDetails : Boolean(item.requires_item_details),
        showTeamName: itemsToPrint.length === 1 ? ui.showTeamName : Boolean(item.requires_item_details || ui.showTeamName),
        showCandidateName: ui.showCandidateName,
        criteriaText: ui.criteriaText
      };
      for (let c = 1; c <= copies; c++) {
        pagesHtml += buildJudgingSheetPageHtml(item, entries, itemOpts, c, copies);
      }
    });

    const w = window.open('', '_blank');
    if (!w) {
      notify('Please allow pop-ups in your browser to download/print the PDF.', true);
      return;
    }

    const titleDoc = itemsToPrint.length === 1
      ? `Judging_Sheet_${itemsToPrint[0].item_code || ''}_${itemsToPrint[0].name}`
      : `${activeWing}_Judging_Sheets_${itemsToPrint.length}_Programs`;

    w.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>${esc(titleDoc)}</title>
        <style>
          @page { size: A4 ${useLandscape ? 'landscape' : 'portrait'}; margin: 11mm; }
          * { box-sizing: border-box; }
          body { font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #0f172a; margin: 0; padding: 0; }
          .sheet-page { page-break-after: always; padding-bottom: 6px; }
          .sheet-page:last-child { page-break-after: auto; }
          .sheet-hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid ${accent}; padding-bottom: 9px; margin-bottom: 10px; gap: 12px; }
          .hdr-left { display: flex; align-items: center; gap: 12px; }
          .hdr-logo { height: 52px; max-width: 110px; object-fit: contain; }
          .fest-name { font-size: 19px; font-weight: 900; color: ${accent}; text-transform: uppercase; letter-spacing: 0.4px; }
          .fest-sub { font-size: 11.5px; color: #475569; font-weight: 600; margin-top: 2px; }
          .hdr-right { text-align: right; }
          .doc-badge { display: inline-block; background: ${accent}; color: #ffffff; padding: 4px 12px; border-radius: 6px; font-size: 11.5px; font-weight: 900; letter-spacing: 0.5px; }
          .wing-tag { font-size: 11px; font-weight: 700; color: #475569; margin-top: 4px; }

          .meta-grid { display: grid; grid-template-columns: 1.5fr 1.1fr 1.2fr 0.6fr; gap: 8px; margin-bottom: 11px; }
          .meta-cell { border: 1px solid #cbd5e1; border-radius: 7px; padding: 6px 9px; background: #f8fafc; }
          .m-lbl { display: block; font-size: 9.5px; font-weight: 800; text-transform: uppercase; color: #64748b; }
          .m-val { display: block; font-size: 12.5px; font-weight: 800; color: #0f172a; margin-top: 2px; }

          .judge-tbl { width: 100%; border-collapse: collapse; font-size: 11.5px; }
          .judge-tbl th, .judge-tbl td { border: 1.2px solid #334155; padding: 8px 7px; }
          .judge-tbl th { background: #e2e8f0; font-size: 10.5px; font-weight: 900; text-transform: uppercase; color: #0f172a; }
          .judge-tbl td { height: 34px; vertical-align: middle; }

          .grade-note { margin-top: 9px; font-size: 10.5px; color: #334155; padding: 6px 10px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; }
          .sig-row { display: grid; grid-template-columns: 1.2fr 1fr 1fr; gap: 22px; margin-top: 32px; font-size: 11.5px; }
          .sig-box { text-align: center; }
          .sig-line { border-bottom: 1.2px solid #0f172a; margin-bottom: 6px; height: 22px; }
        </style>
      </head>
      <body>
        ${pagesHtml}
        <script>window.onload=function(){setTimeout(function(){window.print();},350);}<\/script>
      </body>
      </html>
    `);
    w.document.close();
  }

  async function downloadJudgingExcel(item) {
    if (!item) return;
    try {
      const XLSX = await ensureSheetJS();
      const entries = getEntriesForItem(item);
      const cat = st.catsById[String(item.category_id)];
      const sched = st.schedules.find(s => String(s.item_id) === String(item.id)) || null;
      const criteria = parseCriteriaColumns(ui.criteriaText);
      const detailHeading = item.item_detail_label || 'Song / Poem / Speech Topic';

      const headerBlock = [
        ['OFFICIAL JUDGING LIST', `${activeWing} Competition`],
        ['Program Code', item.item_code || '—', 'Program Name', item.name],
        ['Category', cat ? cat.name : 'General', 'Type', `${getItemType(item)}${!isSports ? ' (' + (item.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage') + ')' : ''}`],
        ['Stage / Date / Time', sched ? [sched.stage, sched.date, sched.time].filter(Boolean).join(' • ') : 'TBA', 'Total Entries', entries.length],
        []
      ];

      const colHeaders = ['Sl.No', 'Code Letter'];
      if (ui.showTeamName) colHeaders.push('Team');
      if (ui.showCandidateName) colHeaders.push('Adm/Chest No', 'Candidate Name');
      if (ui.includeItemDetails) colHeaders.push(detailHeading, 'Additional Details');
      criteria.forEach(c => colHeaders.push(c));
      colHeaders.push('Total Marks', 'Grade', 'Remarks');

      const dataRows = (entries.length ? entries : Array.from({ length: 8 }, () => ({ empty: true }))).map((r, i) => {
        if (r.empty) return [i + 1];
        const row = [i + 1, r.codeLetter || (r.studentCode ? `#${r.studentCode}` : '')];
        if (ui.showTeamName) row.push(r.team ? `${r.team.name}${r.team.code ? ' (' + r.team.code + ')' : ''}` : '');
        if (ui.showCandidateName) row.push(r.studentCode, r.part ? r.part.name : '');
        if (ui.includeItemDetails) row.push(r.title || 'Not submitted', r.details || '');
        criteria.forEach(() => row.push(''));
        row.push('', '', '');
        return row;
      });

      const ws = XLSX.utils.aoa_to_sheet([...headerBlock, colHeaders, ...dataRows]);
      ws['!cols'] = colHeaders.map(h => ({
        wch: /Song|Topic|Poem|Details|Candidate/i.test(h) ? 28 : (/Team|Remarks/i.test(h) ? 18 : 13)
      }));

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Judging_List');
      const safeName = `${item.item_code ? item.item_code + '_' : ''}${item.name}`.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);
      XLSX.writeFile(wb, `Judging_List_${safeName}.xlsx`);
      notify('✅ Judging List Excel (.xlsx) downloaded!');
    } catch (err) {
      notify('Excel export error: ' + err.message, true);
    }
  }

  // =========================================================
  // 7. SHARED JUDGING WORKSPACE UI (Used in Both Modal & 6. Registrations Tab)
  // =========================================================
  function getFilteredItemsForPicker() {
    const q = ui.search.trim().toLowerCase();
    return st.items.filter(it => {
      if (ui.catFilter && String(it.category_id) !== ui.catFilter) return false;
      if (ui.onlyPreReg && !it.requires_item_details) return false;
      if (q) {
        const cat = st.catsById[String(it.category_id)];
        const hay = `${it.item_code || ''} ${it.name || ''} ${cat ? cat.name : ''} ${getItemType(it)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderJudgingWorkspaceInto(container, rerender) {
    if (!container) return;

    const filteredItems = getFilteredItemsForPicker();
    if (!ui.selectedItemId && filteredItems.length > 0) {
      selectItemAndApplySmartDefaults(filteredItems[0].id);
    } else if (ui.selectedItemId && !st.itemsById[ui.selectedItemId] && filteredItems.length > 0) {
      selectItemAndApplySmartDefaults(filteredItems[0].id);
    }

    const selItem = st.itemsById[ui.selectedItemId] || null;
    const entries = selItem ? getEntriesForItem(selItem) : [];
    const selCat = selItem ? st.catsById[String(selItem.category_id)] : null;
    const selSched = selItem ? st.schedules.find(s => String(s.item_id) === String(selItem.id)) : null;
    const preRegCount = st.items.filter(it => it.requires_item_details).length;
    const missingDetailsCount = (selItem && selItem.requires_item_details)
      ? entries.filter(e => !e.title).length
      : 0;
    const dupDetailsCount = (selItem && selItem.requires_item_details)
      ? entries.filter(e => e.isDuplicateTitle).length
      : 0;
    const missingCodesCount = entries.filter(e => !e.codeLetter).length;

    container.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="jm-btn ${ui.activeModalTab === 'download' ? 'primary' : ''}" data-jm-tab="download">
            ⚖️ Download Judging List
          </button>
          <button type="button" class="jm-btn ${ui.activeModalTab === 'configure' ? 'primary' : ''}" data-jm-tab="configure">
            🎵 Configure Song / Topic Items (${preRegCount})
          </button>
        </div>
        <button type="button" class="jm-btn" data-jm-sync="1">🔄 Sync Live</button>
      </div>

      ${ui.activeModalTab === 'configure' ? renderConfigurePreRegHtml() : `
        <div class="jm-workspace">
          <!-- LEFT: SEARCH BY CODE OR NAME -->
          <div class="jm-item-picker">
            <div style="padding:11px;border-bottom:1px solid #e2e8f0;display:flex;flex-direction:column;gap:7px;">
              <input id="jmSearchInp" class="jm-inp" type="text" value="${esc(ui.search)}"
                placeholder="Type Program Code (e.g. A101) or Name..." style="width:100%;" />
              <div style="display:flex;gap:6px;align-items:center;">
                <select id="jmCatFlt" class="jm-sel" style="flex:1;">
                  <option value="">All Categories</option>
                  ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.catFilter === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
                </select>
                <label style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;cursor:pointer;white-space:nowrap;">
                  <input id="jmOnlyPreChk" type="checkbox" ${ui.onlyPreReg ? 'checked' : ''} style="width:14px;height:14px;accent-color:#d97706;" />
                  🎵 Only
                </label>
              </div>
              ${filteredItems.length > 1 ? `
                <button type="button" id="jmBatchPdfBtn" class="jm-btn" style="width:100%;font-size:11.5px;padding:6px 10px;">
                  📦 Print All ${filteredItems.length} Filtered Sheets (PDF)
                </button>
              ` : ''}
            </div>

            <div class="jm-item-list">
              ${filteredItems.length === 0
                ? `<div style="text-align:center;padding:24px 10px;font-size:12px;opacity:0.7;">No matching ${activeWing} programs found.</div>`
                : filteredItems.map(it => {
                    const c = st.catsById[String(it.category_id)];
                    const regCnt = st.registrations.filter(r => String(r.item_id) === String(it.id)).length;
                    const active = String(it.id) === String(ui.selectedItemId);
                    return `
                      <button type="button" class="jm-pick-row ${active ? 'active' : ''}" data-jm-pick="${esc(it.id)}">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                          <span style="font-weight:800;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                            ${it.item_code ? `<span style="font-family:ui-monospace,monospace;color:#4f46e5;margin-right:4px;">${esc(it.item_code)}</span>` : ''}
                            ${esc(it.name)}
                          </span>
                          <span class="jm-badge jm-b-slate">${regCnt}</span>
                        </div>
                        <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;">
                          ${c ? `<span style="font-size:10.5px;opacity:0.75;font-weight:700;">${esc(c.name)}</span>` : ''}
                          ${it.requires_item_details ? `<span class="jm-badge jm-b-amber">🎵 Song/Topic</span>` : ''}
                        </div>
                      </button>
                    `;
                  }).join('')
              }
            </div>
          </div>

          <!-- RIGHT: LIVE JUDGING LIST PREVIEW & DOWNLOAD CONTROLS -->
          <div class="jm-preview-card">
            ${!selItem
              ? `<div style="text-align:center;padding:38px 14px;opacity:0.7;">Type a Program Code or Name on the left to preview &amp; download its Judging List.</div>`
              : `
                <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px;">
                  <div>
                    <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin-bottom:4px;">
                      ${selItem.item_code ? `<span class="jm-badge jm-b-blue">${esc(selItem.item_code)}</span>` : ''}
                      ${selCat ? `<span class="jm-badge jm-b-slate">${esc(selCat.name)}</span>` : ''}
                      <span class="jm-badge jm-b-slate">${esc(getItemType(selItem))}</span>
                      ${selItem.requires_item_details
                        ? `<span class="jm-badge jm-b-amber">🎵 Pre-Reg Song/Topic Sheet</span>`
                        : `<span class="jm-badge jm-b-green">📋 Standard Judging Sheet</span>`
                      }
                    </div>
                    <h3 style="margin:0;font-size:18px;font-weight:900;">${esc(selItem.name)}</h3>
                    <div style="font-size:11.5px;opacity:0.75;margin-top:2px;">
                      ${entries.length} Registered Entries
                      ${selSched ? ` • 📍 ${esc([selSched.stage, selSched.date, selSched.time].filter(Boolean).join(' • '))}` : ''}
                    </div>
                  </div>
                  <div style="display:flex;gap:7px;flex-wrap:wrap;">
                    <button type="button" id="jmDlPdfBtn" class="jm-btn pdf">📄 Download / Print PDF</button>
                    <button type="button" id="jmDlExcelBtn" class="jm-btn excel">📊 Download Excel</button>
                  </div>
                </div>

                <!-- Warnings if Code Letters or Song/Topics are missing -->
                ${(missingCodesCount > 0 || missingDetailsCount > 0 || dupDetailsCount > 0) ? `
                  <div style="display:flex;flex-direction:column;gap:5px;margin-top:10px;">
                    ${missingCodesCount > 0 ? `<div style="font-size:11.5px;font-weight:700;padding:6px 10px;border-radius:9px;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;">ℹ️ ${missingCodesCount} entry/entries do not have Code Letters (A, B, C...) yet — Chest/Adm No. will be used as fallback.</div>` : ''}
                    ${missingDetailsCount > 0 ? `<div style="font-size:11.5px;font-weight:700;padding:6px 10px;border-radius:9px;background:#fffbeb;color:#92400e;border:1px solid #fde68a;">⏳ ${missingDetailsCount} team(s) have not yet submitted their ${esc(selItem.item_detail_label || 'Song / Topic')} in Team Portal.</div>` : ''}
                    ${dupDetailsCount > 0 ? `<div style="font-size:11.5px;font-weight:700;padding:6px 10px;border-radius:9px;background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;">⚠️ Duplicate Song / Topic detected! Two or more entries submitted the exact same title.</div>` : ''}
                  </div>
                ` : ''}

                <!-- Sheet Customization Options -->
                <div class="jm-options-box">
                  <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;">
                    <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:800;cursor:pointer;">
                      <input id="jmOptDetails" type="checkbox" ${ui.includeItemDetails ? 'checked' : ''} style="width:15px;height:15px;accent-color:#d97706;" />
                      🎵 Include Song / Topic Column
                    </label>
                    <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:800;cursor:pointer;">
                      <input id="jmOptTeam" type="checkbox" ${ui.showTeamName ? 'checked' : ''} style="width:15px;height:15px;accent-color:#4f46e5;" />
                      👥 Show Team Name on Sheet
                    </label>
                    <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:800;cursor:pointer;">
                      <input id="jmOptCand" type="checkbox" ${ui.showCandidateName ? 'checked' : ''} style="width:15px;height:15px;accent-color:#4f46e5;" />
                      👤 Show Candidate Name (Office Copy)
                    </label>
                  </div>

                  <div style="display:grid;grid-template-columns:150px 1fr 120px;gap:8px;align-items:center;">
                    <select id="jmPresetSel" class="jm-sel">
                      <option value="standard" ${ui.criteriaPreset === 'standard' ? 'selected' : ''}>Standard Marks</option>
                      <option value="song" ${ui.criteriaPreset === 'song' ? 'selected' : ''}>🎵 Song / Music</option>
                      <option value="speech" ${ui.criteriaPreset === 'speech' ? 'selected' : ''}>🎤 Speech / Debate</option>
                      <option value="dance" ${ui.criteriaPreset === 'dance' ? 'selected' : ''}>💃 Dance / Stage</option>
                      <option value="writing" ${ui.criteriaPreset === 'writing' ? 'selected' : ''}>✍️ Writing / Art</option>
                      <option value="simple" ${ui.criteriaPreset === 'simple' ? 'selected' : ''}>Single Column (100)</option>
                    </select>
                    <input id="jmCriteriaInp" class="jm-inp" type="text" value="${esc(ui.criteriaText)}"
                      placeholder="Marking columns separated by comma..." />
                    <select id="jmCopiesSel" class="jm-sel" title="Number of Judge Copies to Print">
                      <option value="1" ${ui.judgeCopies == 1 ? 'selected' : ''}>1 Judge Copy</option>
                      <option value="2" ${ui.judgeCopies == 2 ? 'selected' : ''}>2 Judge Copies</option>
                      <option value="3" ${ui.judgeCopies == 3 ? 'selected' : ''}>3 Judge Copies</option>
                    </select>
                  </div>
                </div>

                <!-- Live Preview Table -->
                <div class="jm-table-wrap">
                  <table class="jm-table">
                    <thead>
                      <tr>
                        <th style="text-align:center;">Sl.</th>
                        <th style="text-align:center;">Code</th>
                        ${ui.showTeamName ? `<th>Team</th>` : ''}
                        ${ui.showCandidateName ? `<th>Candidate</th>` : ''}
                        ${ui.includeItemDetails ? `<th>${esc(selItem.item_detail_label || 'Song / Topic Details')}</th>` : ''}
                        <th style="text-align:center;">Marking Columns (${parseCriteriaColumns(ui.criteriaText).length})</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${entries.length === 0
                        ? `<tr><td colspan="6" style="text-align:center;padding:20px;opacity:0.7;">No participants registered yet — PDF/Excel will generate 8 blank rows for manual use.</td></tr>`
                        : entries.map((r, i) => `
                            <tr style="${r.isDuplicateTitle && ui.includeItemDetails ? 'background:rgba(254,226,226,0.45);' : ''}">
                              <td style="text-align:center;font-weight:700;">${i + 1}</td>
                              <td style="text-align:center;font-weight:900;font-size:14px;color:#4f46e5;">
                                ${r.codeLetter ? esc(r.codeLetter) : `<span style="font-size:11px;opacity:0.65;">#${esc(r.studentCode || (i + 1))}</span>`}
                              </td>
                              ${ui.showTeamName ? `<td style="font-weight:800;">${esc(r.team ? r.team.name : '—')}</td>` : ''}
                              ${ui.showCandidateName ? `<td><strong>${esc(r.part ? r.part.name : '—')}</strong> ${r.studentCode ? `<span style="opacity:0.65;font-size:11px;">(#${esc(r.studentCode)})</span>` : ''}</td>` : ''}
                              ${ui.includeItemDetails ? `
                                <td>
                                  ${r.title
                                    ? `<div style="font-weight:800;">${esc(r.title)} ${r.isDuplicateTitle ? '<span class="jm-badge jm-b-red">⚠️ Duplicate</span>' : ''}</div>`
                                    : `<span class="jm-badge jm-b-amber">⏳ Pending from Team</span>`
                                  }
                                  ${r.details ? `<div style="font-size:11px;opacity:0.75;margin-top:2px;">${esc(r.details)}</div>` : ''}
                                </td>
                              ` : ''}
                              <td style="text-align:center;font-size:11px;opacity:0.65;">[ Blank boxes in PDF / Excel ]</td>
                            </tr>
                          `).join('')
                      }
                    </tbody>
                  </table>
                </div>
              `
            }
          </div>
        </div>
      `}
    `;

    // Bind Tab Switch & Sync
    container.querySelectorAll('[data-jm-tab]').forEach(b => {
      b.onclick = () => { ui.activeModalTab = b.dataset.jmTab; rerender(); };
    });
    container.querySelector('[data-jm-sync]')?.addEventListener('click', () => loadJudgingData(false));

    if (ui.activeModalTab === 'configure') {
      bindConfigureEvents(container, rerender);
      return;
    }

    // Bind Download Workspace Events
    const sInp = container.querySelector('#jmSearchInp');
    if (sInp) {
      sInp.oninput = e => {
        ui.search = e.target.value;
        // Auto-select exact code match immediately!
        const exact = st.items.find(it =>
          it.item_code && String(it.item_code).trim().toLowerCase() === ui.search.trim().toLowerCase()
        );
        if (exact) selectItemAndApplySmartDefaults(exact.id);
        rerender();
        const fresh = container.querySelector('#jmSearchInp');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
      sInp.onkeydown = e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const list = getFilteredItemsForPicker();
          if (list.length > 0) {
            selectItemAndApplySmartDefaults(list[0].id);
            rerender();
          }
        }
      };
    }

    container.querySelector('#jmCatFlt')?.addEventListener('change', e => { ui.catFilter = e.target.value; rerender(); });
    container.querySelector('#jmOnlyPreChk')?.addEventListener('change', e => { ui.onlyPreReg = e.target.checked; rerender(); });
    container.querySelectorAll('[data-jm-pick]').forEach(btn => {
      btn.onclick = () => {
        selectItemAndApplySmartDefaults(btn.dataset.jmPick);
        rerender();
      };
    });

    container.querySelector('#jmOptDetails')?.addEventListener('change', e => { ui.includeItemDetails = e.target.checked; rerender(); });
    container.querySelector('#jmOptTeam')?.addEventListener('change', e => { ui.showTeamName = e.target.checked; rerender(); });
    container.querySelector('#jmOptCand')?.addEventListener('change', e => { ui.showCandidateName = e.target.checked; rerender(); });

    container.querySelector('#jmPresetSel')?.addEventListener('change', e => {
      ui.criteriaPreset = e.target.value;
      ui.criteriaText = CRITERIA_PRESETS[ui.criteriaPreset] || CRITERIA_PRESETS.standard;
      rerender();
    });
    container.querySelector('#jmCriteriaInp')?.addEventListener('change', e => {
      ui.criteriaText = e.target.value;
      rerender();
    });
    container.querySelector('#jmCopiesSel')?.addEventListener('change', e => {
      ui.judgeCopies = parseInt(e.target.value, 10) || 1;
    });

    container.querySelector('#jmDlPdfBtn')?.addEventListener('click', () => {
      if (selItem) downloadJudgingPDF([selItem]);
    });
    container.querySelector('#jmDlExcelBtn')?.addEventListener('click', () => {
      if (selItem) downloadJudgingExcel(selItem);
    });
    container.querySelector('#jmBatchPdfBtn')?.addEventListener('click', () => {
      if (confirm(`Generate combined PDF Judging Sheets for all ${filteredItems.length} filtered programs?`)) {
        downloadJudgingPDF(filteredItems);
      }
    });
  }

  // Bulk Configure Screen: Tick which programs require advance Song / Poem / Speech Topic registration
  function renderConfigurePreRegHtml() {
    const q = ui.cfgSearch.trim().toLowerCase();
    const list = st.items.filter(it => {
      if (ui.cfgCat && String(it.category_id) !== ui.cfgCat) return false;
      if (q) {
        const c = st.catsById[String(it.category_id)];
        const hay = `${it.item_code || ''} ${it.name || ''} ${c ? c.name : ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return `
      <div class="jm-preview-card">
        <div style="margin-bottom:12px;">
          <h4 style="margin:0;font-size:15.5px;font-weight:900;">🎵 Select Programs Requiring Advance Song / Speech Topic Registration</h4>
          <p style="margin:3px 0 0;font-size:12px;opacity:0.75;">
            Tick programs like <strong>Song, Mappilappattu, Poem, Speech</strong> below. Only ticked programs will ask Teams for Song/Topic details in Team Portal and include that column automatically on the Judging Sheet.
          </p>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
          <input id="jmCfgSearch" class="jm-inp" type="text" value="${esc(ui.cfgSearch)}"
            placeholder="Search program code or name..." style="flex:1;min-width:190px;" />
          <select id="jmCfgCat" class="jm-sel">
            <option value="">All Categories</option>
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${ui.cfgCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>

        <div class="jm-table-wrap" style="max-height:420px;overflow-y:auto;">
          <table class="jm-table">
            <thead>
              <tr>
                <th style="width:52px;text-align:center;">Enable</th>
                <th>Program</th>
                <th>Category</th>
                <th>Detail Field Label (Shown to Teams &amp; Judges)</th>
              </tr>
            </thead>
            <tbody>
              ${list.length === 0
                ? `<tr><td colspan="4" style="text-align:center;padding:20px;opacity:0.7;">No ${activeWing} programs found.</td></tr>`
                : list.map(it => {
                    const c = st.catsById[String(it.category_id)];
                    const checked = Boolean(it.requires_item_details);
                    return `
                      <tr style="${checked ? 'background:rgba(254,243,199,0.28);' : ''}">
                        <td style="text-align:center;">
                          <input type="checkbox" data-cfg-toggle="${esc(it.id)}" ${checked ? 'checked' : ''}
                            style="width:18px;height:18px;accent-color:#d97706;cursor:pointer;" />
                        </td>
                        <td style="font-weight:800;">
                          ${it.item_code ? `<span class="jm-badge jm-b-blue" style="margin-right:5px;">${esc(it.item_code)}</span>` : ''}
                          ${esc(it.name)}
                        </td>
                        <td>${c ? esc(c.name) : '—'}</td>
                        <td>
                          <div style="display:flex;gap:6px;align-items:center;">
                            <input type="text" class="jm-inp" data-cfg-label="${esc(it.id)}"
                              value="${esc(it.item_detail_label || 'Song / Poem / Speech Topic')}"
                              placeholder="e.g. Song Name / Speech Topic" style="flex:1;padding:5px 8px!important;font-size:12px!important;" />
                            <button type="button" class="jm-btn" data-cfg-savelbl="${esc(it.id)}" style="padding:5px 9px;font-size:11px;">Save</button>
                          </div>
                        </td>
                      </tr>
                    `;
                  }).join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function bindConfigureEvents(container, rerender) {
    const cInp = container.querySelector('#jmCfgSearch');
    if (cInp) {
      cInp.oninput = e => {
        ui.cfgSearch = e.target.value;
        rerender();
        const fresh = container.querySelector('#jmCfgSearch');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }
    container.querySelector('#jmCfgCat')?.addEventListener('change', e => { ui.cfgCat = e.target.value; rerender(); });

    container.querySelectorAll('[data-cfg-toggle]').forEach(cb => {
      cb.onchange = async () => {
        const it = st.itemsById[cb.dataset.cfgToggle];
        if (!it) return;
        const nextVal = cb.checked;
        it.requires_item_details = nextVal;
        try {
          const { error } = await db.from('items').update({ requires_item_details: nextVal }).eq('id', it.id);
          if (error) throw error;
          enhanceItemsTabPreRegControl();
          rerender();
          notify(`"${it.name}" ${nextVal ? 'enabled' : 'disabled'} for advance Song/Topic registration.`);
        } catch (err) {
          it.requires_item_details = !nextVal;
          rerender();
          notify('Error: ' + err.message, true);
        }
      };
    });

    container.querySelectorAll('[data-cfg-savelbl]').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.dataset.cfgSavelbl;
        const it = st.itemsById[id];
        const val = (container.querySelector(`[data-cfg-label="${id}"]`)?.value || '').trim() || 'Song / Poem / Speech Topic';
        if (!it) return;
        btn.disabled = true;
        try {
          const { error } = await db.from('items').update({ item_detail_label: val }).eq('id', it.id);
          if (error) throw error;
          it.item_detail_label = val;
          notify(`Label saved for "${it.name}"!`);
        } catch (err) {
          notify('Error: ' + err.message, true);
        } finally {
          btn.disabled = false;
        }
      };
    });
  }

  // =========================================================
  // 8. MOUNT MODAL (FROM POWER BAR) & INLINE PANEL (6. REGISTRATIONS)
  // =========================================================
  function renderJudgingModalBody() {
    const body = document.getElementById('jmModalBody');
    if (body) renderJudgingWorkspaceInto(body, renderJudgingModalBody);
  }

  window.jmOpenJudgingModal = async function (initialTab = 'download') {
    document.getElementById('jmModalWrap')?.remove();
    ui.activeModalTab = initialTab;

    const wrap = document.createElement('div');
    wrap.id = 'jmModalWrap';
    wrap.className = 'jm-backdrop';
    wrap.innerHTML = `
      <div class="jm-modal">
        <div class="jm-modal-head">
          <div>
            <h3 style="margin:0;font-size:19px;font-weight:900;">⚖️ ${wingIcon} ${activeWing} Judging List Center</h3>
            <p style="margin:2px 0 0;font-size:12px;opacity:0.75;">
              Search by Program Code or Name to download Judging Sheets (PDF / Excel) &amp; manage Pre-Reg Song / Topic items
            </p>
          </div>
          <button type="button" id="jmCloseModal"
            style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>
        <div id="jmModalBody" class="jm-modal-body">Loading...</div>
      </div>
    `;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('jmCloseModal').onclick = () => wrap.remove();

    await loadJudgingData(true);
    renderJudgingModalBody();
    setTimeout(() => document.getElementById('jmSearchInp')?.focus(), 80);
  };

  function renderInlineJudgingPanel() {
    const sec = document.getElementById('section-registrations');
    if (!sec) return;

    let panel = document.getElementById('jmInlinePanel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'jmInlinePanel';
      panel.className = 'jm-panel';
      panel.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:900;">⚖️ ${wingIcon} ${activeWing} Judging List Downloader</h3>
            <p style="margin:2px 0 0;font-size:12px;opacity:0.75;">
              Type Program Code or Name to preview &amp; download Judging Sheets (automatically includes Song / Speech Topic for enabled items)
            </p>
          </div>
        </div>
        <div id="jmInlineMount"></div>
      `;
      sec.appendChild(panel);
    }

    const mount = document.getElementById('jmInlineMount');
    if (mount && !document.getElementById('jmModalWrap')) {
      renderJudgingWorkspaceInto(mount, renderInlineJudgingPanel);
    }
  }

  function mountPowerBarButton() {
    const bar = document.getElementById('msAdminPowerBar');
    if (!bar || document.getElementById('jmPowerJudgingBtn')) return;
    const btn = document.createElement('button');
    btn.id = 'jmPowerJudgingBtn';
    btn.type = 'button';
    btn.textContent = '⚖️ Judging List';
    btn.style.cssText = 'padding:7px 13px;border:none;border-radius:10px;background:#d97706;color:#fff;font-size:12px;font-weight:800;cursor:pointer;';
    btn.onclick = () => window.jmOpenJudgingModal('download');
    bar.insertBefore(btn, bar.firstChild);
  }

  // =========================================================
  // 9. BOOTSTRAP
  // =========================================================
  function boot() {
    injectStyles();
    loadJudgingData(true);
    setTimeout(() => {
      mountPowerBarButton();
      enhanceItemsTabPreRegControl();
      renderInlineJudgingPanel();
    }, 700);

    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (!btn) return;
      if (/4\.\s*Items|6\.\s*Registrations/i.test(btn.textContent || '')) {
        loadJudgingData(true);
      }
    });

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) setTimeout(() => loadJudgingData(true), 450);
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();