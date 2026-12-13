// double-entry-monitor.js - Upgrades the Admin "Double Entered" Card to Automatically Detect:
// 1) Duplicate Result Entries (same student/team entered 2+ times in the same program; ties for 1st/2nd/3rd are allowed)
// 2) Duplicate Program Names (same program name added 2+ times in the same category, or duplicate Item Code)
// + Renames manual "🔁 Double" check buttons in Program Status Manager to "✅ 2nd Check"
// + Auto-promotes "Not entered" -> "Entering... (Draft)" when a result is saved
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__demMonitorLoaded) return;
  window.__demMonitorLoaded = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const wingIcon = activeWing === 'Sports' ? '⚽' : '🎨';

  const st = {
    items: [],
    results: [],
    registrations: [],
    categories: [],
    teams: [],
    participants: [],
    catsById: {},
    teamsById: {},
    partsById: {},
    itemsById: {},
    dupResultGroups: [],
    dupProgramGroups: [],
    loading: false,
    loaded: false
  };

  let activeModalTab = 'results'; // 'results' | 'programs'
  let isUpdatingDom = false;

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else alert(msg);
  }

  function normCompact(v) {
    return String(v ?? '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u0D00-\u0D7F]+/g, '');
  }

  function getAdmNo(p) {
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
  }

  function fmtDateTime(iso) {
    if (!iso) return '—';
    try {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return '—';
      return d.toLocaleString('en-IN', {
        day: '2-digit', month: 'short',
        hour: '2-digit', minute: '2-digit', hour12: true
      });
    } catch (_) {
      return '—';
    }
  }

  // =========================================================
  // 1. NETWORK HELPER, AUTO-DRAFT PROMOTION & AUTO-RESCAN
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

  async function autoPromoteToEntering(itemIds) {
    if (typeof db === 'undefined' || !itemIds.length) return;
    for (const id of itemIds) {
      const item = st.itemsById[String(id)];
      if (!item) continue;
      const curStatus = String(item.result_status || '').trim().toLowerCase();
      if (!curStatus || curStatus === 'not_entered') {
        item.result_status = 'entering';
        try {
          await db.from('items').update({ result_status: 'entering' }).eq('id', item.id);
        } catch (_) {}
      }
    }
  }

  window.fetch = async function (input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input instanceof URL ? input.toString() : (input && input.url ? input.url : ''));
    const method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();

    let savedResultItemIds = [];
    if (method === 'POST' && /\/rest\/v1\/results(\?|$)/.test(rawUrl) && init && typeof init.body === 'string') {
      try {
        const parsed = JSON.parse(init.body);
        const list = Array.isArray(parsed) ? parsed : [parsed];
        const idSet = new Set();
        list.forEach(r => { if (r && r.item_id) idSet.add(String(r.item_id)); });
        savedResultItemIds = Array.from(idSet);
      } catch (_) {}
    }

    const res = await prevFetch(input, init);

    if (res.ok && ['POST', 'PATCH', 'DELETE'].includes(method) &&
        /\/rest\/v1\/(items|results|registrations)/.test(rawUrl)) {
      if (savedResultItemIds.length > 0) {
        autoPromoteToEntering(savedResultItemIds);
      }
      clearTimeout(window.__demRescanTimer);
      window.__demRescanTimer = setTimeout(() => loadMonitorData(true), 450);
    }

    return res;
  };

  // =========================================================
  // 2. STYLES
  // =========================================================
  function injectStyles() {
    if (document.getElementById('demMonitorStyles')) return;
    const style = document.createElement('style');
    style.id = 'demMonitorStyles';
    style.textContent = `
      .dem-card-interactive {
        cursor: pointer !important;
        transition: transform 0.16s ease, box-shadow 0.16s ease !important;
      }
      .dem-card-interactive:hover {
        transform: translateY(-2px);
        box-shadow: 0 12px 26px -10px rgba(124, 58, 237, 0.35) !important;
      }
      .dem-card-alert {
        border-color: #f43f5e !important;
        box-shadow: 0 10px 26px -10px rgba(244, 63, 94, 0.32) !important;
      }

      .dem-backdrop {
        position: fixed;
        inset: 0;
        z-index: 10145;
        background: rgba(2, 6, 23, 0.78);
        backdrop-filter: blur(6px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      .dem-modal {
        background: #ffffff;
        color: #0f172a;
        width: 100%;
        max-width: 960px;
        max-height: 90vh;
        display: flex;
        flex-direction: column;
        border-radius: 22px;
        overflow: hidden;
        box-shadow: 0 28px 68px rgba(0, 0, 0, 0.5);
      }
      body.fest-dark .dem-modal {
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
      }
      .dem-head {
        padding: 17px 22px;
        border-bottom: 1px solid #e2e8f0;
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 12px;
      }
      body.fest-dark .dem-head { border-color: #1e293b; }
      .dem-body {
        padding: 16px 22px 22px;
        overflow-y: auto;
        flex: 1;
      }

      html body button.dem-btn[type="button"] {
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
        gap: 6px;
        white-space: nowrap;
        transition: all 0.14s ease;
      }
      body.fest-dark button.dem-btn[type="button"] {
        background-color: #1e293b !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
        -webkit-text-fill-color: #f8fafc !important;
      }
      html body button.dem-btn.primary[type="button"] {
        border: none !important;
        background-color: #7c3aed !important;
        background-image: linear-gradient(135deg, #6d28d9, #7c3aed) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body button.dem-btn.danger[type="button"] {
        border: 1px solid #fecdd3 !important;
        background-color: #fff1f2 !important;
        color: #be123c !important;
        -webkit-text-fill-color: #be123c !important;
        padding: 5px 10px;
        font-size: 11.5px;
      }
      html body button.dem-btn:disabled { opacity: 0.45; cursor: not-allowed; }

      .dem-group {
        border: 1.5px solid #fecdd3;
        border-radius: 15px;
        background: #fff5f5;
        padding: 14px 15px;
        margin-bottom: 12px;
      }
      body.fest-dark .dem-group {
        background: rgba(136, 19, 55, 0.22);
        border-color: rgba(244, 63, 94, 0.45);
      }

      .dem-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 10.5px;
        font-weight: 800;
        white-space: nowrap;
      }
      .dem-b-red { background: #fee2e2; color: #b91c1c; }
      .dem-b-amber { background: #fef3c7; color: #92400e; }
      .dem-b-blue { background: #dbeafe; color: #1d4ed8; }
      .dem-b-green { background: #dcfce7; color: #166534; }
      .dem-b-purple { background: #f3e8ff; color: #6b21a8; }
      .dem-b-slate { background: #f1f5f9; color: #475569; }
      body.fest-dark .dem-b-slate { background: #1e293b; color: #cbd5e1; }

      .dem-table-wrap {
        width: 100%;
        overflow-x: auto;
        border: 1px solid #e2e8f0;
        border-radius: 11px;
        background: #ffffff;
        margin-top: 9px;
      }
      body.fest-dark .dem-table-wrap { background: #0f172a; border-color: #334155; }
      .dem-table { width: 100%; border-collapse: collapse; font-size: 12px; }
      .dem-table th {
        background: #f1f5f9;
        padding: 8px 10px;
        text-align: left;
        font-size: 10.5px;
        font-weight: 800;
        text-transform: uppercase;
        border-bottom: 1px solid #e2e8f0;
        white-space: nowrap;
      }
      .dem-table td { padding: 8px 10px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
      body.fest-dark .dem-table th { background: #1e293b; border-color: #334155; }
      body.fest-dark .dem-table td { border-color: rgba(51, 65, 85, 0.5); }
    `;
    document.head.appendChild(style);
  }

  // =========================================================
  // 3. DUPLICATE DETECTION ENGINE (SAME WINNER + DUPLICATE PROGRAM NAMES)
  // =========================================================
  function computeDuplicateGroups() {
    // --- A. DUPLICATE RESULT ENTRIES (Only if the SAME Student or SAME Team is entered 2+ times in a program) ---
    // Ties (two different students sharing 1st/2nd/3rd) and different students from the same team are NOT flagged!
    const resultsByItem = {};
    st.results.forEach(r => {
      const k = String(r.item_id || '');
      if (!k || !st.itemsById[k]) return;
      if (!resultsByItem[k]) resultsByItem[k] = [];
      resultsByItem[k].push(r);
    });

    const dupResultGroups = [];

    Object.keys(resultsByItem).forEach(itemId => {
      const item = st.itemsById[itemId];
      const rows = resultsByItem[itemId];
      if (!item || rows.length < 2) return;

      const winnerCount = {};

      rows.forEach(r => {
        const wKey = r.participant_id
          ? `p:${r.participant_id}`
          : (r.team_id ? `t:${r.team_id}` : '');
        if (wKey) winnerCount[wKey] = (winnerCount[wKey] || 0) + 1;
      });

      const reasons = [];
      const flaggedIds = new Set();

      Object.keys(winnerCount).forEach(wKey => {
        if (winnerCount[wKey] >= 2) {
          reasons.push(wKey.startsWith('p:')
            ? `Same Student entered ${winnerCount[wKey]} times`
            : `Same Team entered ${winnerCount[wKey]} times`);
        }
      });

      rows.forEach(r => {
        const wKey = r.participant_id
          ? `p:${r.participant_id}`
          : (r.team_id ? `t:${r.team_id}` : '');
        if (wKey && winnerCount[wKey] >= 2) {
          flaggedIds.add(String(r.id));
        }
      });

      if (reasons.length > 0) {
        dupResultGroups.push({
          item,
          cat: st.catsById[String(item.category_id)] || null,
          reasons,
          rows: rows.map(r => ({
            res: r,
            part: st.partsById[String(r.participant_id)] || null,
            team: st.teamsById[String(r.team_id || (st.partsById[String(r.participant_id)]?.team_id))] || null,
            isDupRow: flaggedIds.has(String(r.id))
          }))
        });
      }
    });

    // --- B. DUPLICATE PROGRAM NAMES (Same Name in Same Category OR Same Item Code) ---
    const byNameCat = {};
    const byCode = {};

    st.items.forEach(it => {
      const nKey = normCompact(it.name);
      if (nKey) {
        const key = `${nKey}__${String(it.category_id || '')}`;
        if (!byNameCat[key]) byNameCat[key] = [];
        byNameCat[key].push(it);
      }

      const cKey = normCompact(it.item_code);
      if (cKey) {
        if (!byCode[cKey]) byCode[cKey] = [];
        byCode[cKey].push(it);
      }
    });

    const dupProgramGroups = [];
    const seenGroupSig = new Set();

    const addProgramGroup = (itemsArr, reasonText, kind) => {
      if (itemsArr.length < 2) return;
      const sig = itemsArr.map(x => String(x.id)).sort().join(',');
      if (seenGroupSig.has(sig)) return;
      seenGroupSig.add(sig);

      const enriched = itemsArr.map(it => {
        const regCount = st.registrations.filter(r => String(r.item_id) === String(it.id)).length;
        const resCount = st.results.filter(r => String(r.item_id) === String(it.id)).length;
        return {
          item: it,
          cat: st.catsById[String(it.category_id)] || null,
          regCount,
          resCount
        };
      });

      dupProgramGroups.push({
        title: itemsArr[0].name,
        cat: st.catsById[String(itemsArr[0].category_id)] || null,
        reason: reasonText,
        kind,
        entries: enriched
      });
    };

    Object.values(byNameCat).forEach(arr => {
      if (arr.length >= 2) {
        addProgramGroup(arr, `Program name added ${arr.length} times in the same Category`, 'name');
      }
    });

    Object.values(byCode).forEach(arr => {
      if (arr.length >= 2) {
        addProgramGroup(arr, `Duplicate Program Code "${arr[0].item_code}" (${arr.length} times)`, 'code');
      }
    });

    st.dupResultGroups = dupResultGroups;
    st.dupProgramGroups = dupProgramGroups;
  }

  async function loadMonitorData(silent = false) {
    if (st.loading) return;
    st.loading = true;
    try {
      const [items, results, regs, cats, teams, parts] = await Promise.all([
        restGet(`items?select=*&wing=eq.${activeWing}&order=name.asc`),
        restGet(`results?select=*&wing=eq.${activeWing}`),
        restGet(`registrations?select=id,item_id,wing&wing=eq.${activeWing}`),
        restGet('categories?select=*&order=name.asc'),
        restGet('teams?select=*&order=name.asc'),
        restGet('participants?select=*')
      ]);

      st.items = Array.isArray(items) ? items : [];
      st.results = Array.isArray(results) ? results : [];
      st.registrations = Array.isArray(regs) ? regs : [];
      st.categories = Array.isArray(cats) ? cats : [];
      st.teams = Array.isArray(teams) ? teams : [];
      st.participants = Array.isArray(parts) ? parts : [];

      st.catsById = {};
      st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
      st.teamsById = {};
      st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });
      st.partsById = {};
      st.participants.forEach(p => { st.partsById[String(p.id)] = p; });
      st.itemsById = {};
      st.items.forEach(it => { st.itemsById[String(it.id)] = it; });

      computeDuplicateGroups();
      st.loaded = true;
      syncDomUpgrades();

      if (document.getElementById('demModalWrap')) {
        renderDuplicateModalContent();
      }
    } catch (_) {
    } finally {
      st.loading = false;
    }
  }

  // =========================================================
  // 4. RENAME "🔁 Double" -> "✅ 2nd Check" IN PROGRAM STATUS MANAGER
  // =========================================================
  function renameStatusManagerDoubleButtons() {
    const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, div')).filter(el => {
      if (el.closest('#demModalWrap')) return false;
      const t = (el.textContent || '').trim();
      return t.length < 70 && /Program\s*Status\s*Manager/i.test(t);
    });

    if (!headings.length) return;

    const containers = new Set();
    headings.forEach(h => {
      let cur = h.parentElement;
      while (cur && cur !== document.body) {
        if (cur.querySelectorAll('button').length >= 6) {
          containers.add(cur);
          break;
        }
        cur = cur.parentElement;
      }
    });

    containers.forEach(box => {
      // 1. Update Subtitle text
      box.querySelectorAll('p, div, span').forEach(el => {
        if (el.children.length === 0 && /toggle\s+Double\s+Entered/i.test(el.textContent || '')) {
          el.textContent = el.textContent.replace(/Double\s+Entered/i, '2nd Check');
        }
      });

      // 2. Rename Filter Pill ("🔁 Double Entered (0)" -> "✅ 2nd Check (0)")
      //    and Row Buttons ("🔁 Double" -> "✅ 2nd Check")
      box.querySelectorAll('button').forEach(btn => {
        const raw = (btn.textContent || '').trim();
        const pillMatch = raw.match(/^(?:🔁\s*)?Double\s*Entered\s*(\(\d+\))$/i);
        if (pillMatch) {
          const next = `✅ 2nd Check ${pillMatch[1]}`;
          if (btn.textContent !== next) btn.textContent = next;
          return;
        }
        if (/^(?:🔁\s*|✅\s*)?Double(?:\s*✓|\s*Entered|\s*Done)?$/i.test(raw)) {
          const next = raw.includes('✓') ? '✅ 2nd Check ✓' : '✅ 2nd Check';
          if (btn.textContent !== next) btn.textContent = next;
        }
      });
    });
  }

  // =========================================================
  // 5. LOCATE & LIVE-UPDATE THE "Double Entered" CARD IN DOM
  // =========================================================
  function findDoubleEnteredCards() {
    const cards = [];
    const seen = new Set();

    document.querySelectorAll('div, button, section, article').forEach(el => {
      if (el.closest('#demModalWrap')) return;
      const txt = (el.textContent || '').trim();
      if (!/Double\s*Entered/i.test(txt)) return;
      if (txt.length > 220) return;
      if (/Not\s*Entered|Published|Entering|Checked\s*to\s*Publish|Total\s*Programs/i.test(txt)) return;

      const parentTxt = (el.parentElement && el.parentElement.textContent) || '';
      if (/Not\s*Entered|Published|Entering|Checked|Locked/i.test(parentTxt)) {
        if (!seen.has(el)) {
          seen.add(el);
          cards.push(el);
        }
      }
    });

    return cards;
  }

  function updateDoubleEnteredCards() {
    if (!st.loaded) return;
    const cards = findDoubleEnteredCards();
    if (!cards.length) return;

    const resDupCnt = st.dupResultGroups.length;
    const progDupCnt = st.dupProgramGroups.length;
    const totalDupCnt = resDupCnt + progDupCnt;
    const pct = st.items.length > 0 ? Math.min(100, Math.round((totalDupCnt / st.items.length) * 100)) : 0;

    const subText = totalDupCnt > 0
      ? `Results: ${resDupCnt} • Programs: ${progDupCnt} (Click to Fix)`
      : 'Results & Programs Check (0 Duplicates)';

    cards.forEach(card => {
      card.classList.add('dem-card-interactive');
      card.classList.toggle('dem-card-alert', totalDupCnt > 0);
      card.title = 'Click to view Duplicate Results & Duplicate Program Names';

      let subEl = card.querySelector('[data-dem-sub="1"]');
      if (!subEl) {
        subEl = Array.from(card.querySelectorAll('*')).find(el =>
          el.children.length === 0 && /2nd\s*Check\s*Done/i.test(el.textContent || '')
        );
        if (subEl) subEl.setAttribute('data-dem-sub', '1');
      }
      if (subEl && subEl.textContent !== subText) {
        subEl.textContent = subText;
      }

      let numEl = card.querySelector('[data-dem-num="1"]');
      if (!numEl) {
        const numCandidates = Array.from(card.querySelectorAll('*')).filter(el =>
          el.children.length === 0 && /^\d+$/.test((el.textContent || '').trim())
        );
        numCandidates.sort((a, b) =>
          parseFloat(getComputedStyle(b).fontSize || 0) - parseFloat(getComputedStyle(a).fontSize || 0)
        );
        numEl = numCandidates[0] || null;
        if (numEl) numEl.setAttribute('data-dem-num', '1');
      }
      if (numEl && numEl.textContent !== String(totalDupCnt)) {
        numEl.textContent = String(totalDupCnt);
        if (totalDupCnt > 0) numEl.style.color = '#e11d48';
        else numEl.style.color = '';
      }

      let pctEl = card.querySelector('[data-dem-pct="1"]');
      if (!pctEl) {
        pctEl = Array.from(card.querySelectorAll('*')).find(el =>
          el.children.length === 0 && /^\d+(?:\.\d+)?%$/.test((el.textContent || '').trim())
        );
        if (pctEl) pctEl.setAttribute('data-dem-pct', '1');
      }
      const pctLabel = `${pct}%`;
      if (pctEl && pctEl.textContent !== pctLabel) {
        pctEl.textContent = pctLabel;
      }

      const fillEl = card.querySelector('[style*="width:"]');
      if (fillEl && fillEl.parentElement && fillEl.offsetHeight <= 12) {
        fillEl.style.width = `${pct}%`;
        if (totalDupCnt > 0) fillEl.style.background = 'linear-gradient(90deg, #e11d48, #7c3aed)';
      }

      if (card.dataset.demBound !== '1') {
        card.dataset.demBound = '1';
        card.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          if (st.dupResultGroups.length === 0 && st.dupProgramGroups.length > 0) {
            activeModalTab = 'programs';
          } else {
            activeModalTab = 'results';
          }
          openDuplicateModal();
        }, true);
      }
    });
  }

  function syncDomUpgrades() {
    if (isUpdatingDom) return;
    isUpdatingDom = true;
    try {
      renameStatusManagerDoubleButtons();
      updateDoubleEnteredCards();
    } finally {
      isUpdatingDom = false;
    }
  }

  // =========================================================
  // 6. DUPLICATE INSPECTOR MODAL (VIEW & ONE-CLICK FIX)
  // =========================================================
  function openDuplicateModal() {
    document.getElementById('demModalWrap')?.remove();

    const wrap = document.createElement('div');
    wrap.id = 'demModalWrap';
    wrap.className = 'dem-backdrop';
    wrap.innerHTML = `
      <div class="dem-modal">
        <div class="dem-head">
          <div>
            <h3 style="margin:0;font-size:19px;font-weight:900;">🔁 ${wingIcon} ${activeWing} Double Entry Inspector</h3>
            <p style="margin:3px 0 0;font-size:12px;opacity:0.75;">
              Detects programs where the <strong>same student/team</strong> is entered 2+ times &amp; <strong>Duplicate Program Names / Codes</strong> (shared 1st/2nd/3rd ties are allowed)
            </p>
          </div>
          <button type="button" id="demCloseX"
            style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>
        <div id="demModalBody" class="dem-body"></div>
      </div>
    `;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('demCloseX').onclick = () => wrap.remove();

    renderDuplicateModalContent();
    loadMonitorData(true);
  }

  function renderDuplicateModalContent() {
    const body = document.getElementById('demModalBody');
    if (!body) return;

    const rCnt = st.dupResultGroups.length;
    const pCnt = st.dupProgramGroups.length;

    body.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;">
        <div style="display:flex;gap:7px;flex-wrap:wrap;">
          <button type="button" class="dem-btn ${activeModalTab === 'results' ? 'primary' : ''}" data-dem-tab="results">
            🏆 Duplicate Results (${rCnt})
          </button>
          <button type="button" class="dem-btn ${activeModalTab === 'programs' ? 'primary' : ''}" data-dem-tab="programs">
            📋 Duplicate Program Names (${pCnt})
          </button>
        </div>
        <button type="button" id="demRescanBtn" class="dem-btn">🔄 Re-Scan Live</button>
      </div>

      ${activeModalTab === 'results' ? renderDupResultsTabHtml() : renderDupProgramsTabHtml()}
    `;

    body.querySelectorAll('[data-dem-tab]').forEach(btn => {
      btn.onclick = () => {
        activeModalTab = btn.dataset.demTab;
        renderDuplicateModalContent();
      };
    });

    document.getElementById('demRescanBtn')?.addEventListener('click', () => loadMonitorData(false));

    body.querySelectorAll('[data-dem-del-res]').forEach(btn => {
      btn.onclick = async () => {
        const resId = btn.dataset.demDelRes;
        const itemId = btn.dataset.demItemId;
        const item = st.itemsById[String(itemId)];
        if (item && item.is_locked) {
          notify(`🔒 "${item.name}" is LOCKED. Unlock it in "4. Items" first to delete.`, true);
          return;
        }
        if (!confirm('Delete this duplicate result entry?')) return;
        btn.disabled = true;
        btn.textContent = 'Deleting...';
        try {
          const { error } = await db.from('results').delete().eq('id', resId);
          if (error) throw error;
          notify('✅ Duplicate result removed!');
          await loadMonitorData(true);
          if (typeof window.loadResults === 'function') {
            try { await window.loadResults(); } catch (_) {}
          }
        } catch (err) {
          notify('Error: ' + err.message, true);
          btn.disabled = false;
          btn.textContent = '🗑️ Delete';
        }
      };
    });

    body.querySelectorAll('[data-dem-del-item]').forEach(btn => {
      btn.onclick = async () => {
        const itemId = btn.dataset.demDelItem;
        const regs = Number(btn.dataset.demRegs || 0);
        const ress = Number(btn.dataset.demRess || 0);
        const item = st.itemsById[String(itemId)];
        if (!item) return;

        const warnMsg = (regs > 0 || ress > 0)
          ? `⚠️ WARNING: "${item.name}" has ${regs} registration(s) and ${ress} result(s) attached!\n\nAre you sure you want to delete this duplicate program?`
          : `Delete empty duplicate program "${item.name}"?`;

        if (!confirm(warnMsg)) return;
        btn.disabled = true;
        btn.textContent = 'Deleting...';
        try {
          const { error } = await db.from('items').delete().eq('id', itemId);
          if (error) throw error;
          notify(`✅ Duplicate program "${item.name}" deleted!`);
          await loadMonitorData(true);
          for (const fn of ['loadItems', 'loadAllData', 'loadDashboard']) {
            if (typeof window[fn] === 'function') {
              try { await window[fn](); } catch (_) {}
            }
          }
        } catch (err) {
          notify('Error deleting program: ' + err.message, true);
          btn.disabled = false;
          btn.textContent = '🗑️ Delete Copy';
        }
      };
    });
  }

  function renderDupResultsTabHtml() {
    if (st.dupResultGroups.length === 0) {
      return `
        <div style="text-align:center;padding:38px 16px;border:1.5px dashed #a7f3d0;border-radius:16px;background:rgba(236,253,245,0.5);">
          <div style="font-size:34px;margin-bottom:6px;">✅</div>
          <div style="font-weight:900;font-size:15px;color:#065f46;">No Duplicate Results Found!</div>
          <div style="font-size:12px;opacity:0.75;margin-top:4px;">
            If the same student or team is entered twice in the same ${activeWing} program, it will appear here immediately. (Ties like two students sharing 1st / 2nd / 3rd place are allowed.)
          </div>
        </div>
      `;
    }

    return st.dupResultGroups.map(g => `
      <div class="dem-group">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
          <div>
            ${g.item.item_code ? `<span class="dem-badge dem-b-blue">${esc(g.item.item_code)}</span> ` : ''}
            <strong style="font-size:15px;">${esc(g.item.name)}</strong>
            ${g.cat ? `<span class="dem-badge dem-b-slate" style="margin-left:5px;">${esc(g.cat.name)}</span>` : ''}
          </div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            ${g.reasons.map(rs => `<span class="dem-badge dem-b-red">⚠️ ${esc(rs)}</span>`).join('')}
          </div>
        </div>

        <div class="dem-table-wrap">
          <table class="dem-table">
            <thead>
              <tr>
                <th>Position / Grade</th>
                <th>Winner (Adm No)</th>
                <th>Team</th>
                <th style="text-align:center;">Points</th>
                <th>Entered Time</th>
                <th style="text-align:center;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${g.rows.map(r => `
                <tr style="${r.isDupRow ? 'background:rgba(254,226,226,0.45);' : ''}">
                  <td>
                    <span class="dem-badge ${r.isDupRow ? 'dem-b-red' : 'dem-b-blue'}">${esc(r.res.position || '—')}</span>
                    ${r.res.grade && r.res.grade !== 'None' ? `<span class="dem-badge dem-b-purple" style="margin-left:3px;">${esc(r.res.grade)}</span>` : ''}
                  </td>
                  <td style="font-weight:800;">
                    ${r.part ? `${esc(r.part.name)} <span style="opacity:0.65;font-size:11px;">(#${esc(getAdmNo(r.part))})</span>` : esc(r.team ? r.team.name : '—')}
                  </td>
                  <td>${esc(r.team ? r.team.name : '—')}</td>
                  <td style="text-align:center;font-weight:900;">${esc(r.res.points ?? 0)}</td>
                  <td style="font-size:11px;white-space:nowrap;opacity:0.75;">${esc(fmtDateTime(r.res.created_at))}</td>
                  <td style="text-align:center;">
                    <button type="button" class="dem-btn danger"
                      data-dem-del-res="${esc(r.res.id)}"
                      data-dem-item-id="${esc(g.item.id)}"
                      ${g.item.is_locked ? 'disabled' : ''}>
                      ${g.item.is_locked ? '🔒 Locked' : '🗑️ Delete'}
                    </button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `).join('');
  }

  function renderDupProgramsTabHtml() {
    if (st.dupProgramGroups.length === 0) {
      return `
        <div style="text-align:center;padding:38px 16px;border:1.5px dashed #a7f3d0;border-radius:16px;background:rgba(236,253,245,0.5);">
          <div style="font-size:34px;margin-bottom:6px;">✅</div>
          <div style="font-weight:900;font-size:15px;color:#065f46;">No Duplicate Programs Found!</div>
          <div style="font-size:12px;opacity:0.75;margin-top:4px;">
            If the same program name is added twice in the same category (or the same Program Code is repeated), all duplicate copies will appear here automatically.
          </div>
        </div>
      `;
    }

    return st.dupProgramGroups.map(g => `
      <div class="dem-group">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
          <div>
            <strong style="font-size:15px;">📋 ${esc(g.title)}</strong>
            ${g.cat ? `<span class="dem-badge dem-b-slate" style="margin-left:6px;">${esc(g.cat.name)}</span>` : ''}
          </div>
          <span class="dem-badge dem-b-red">⚠️ ${esc(g.reason)}</span>
        </div>

        <div class="dem-table-wrap">
          <table class="dem-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Program Name</th>
                <th>Category</th>
                <th>Stage / Type</th>
                <th style="text-align:center;">Registrations</th>
                <th style="text-align:center;">Results</th>
                <th style="text-align:center;">Action</th>
              </tr>
            </thead>
            <tbody>
              ${g.entries.map(e => {
                const isSafe = e.regCount === 0 && e.resCount === 0;
                return `
                  <tr>
                    <td style="font-family:ui-monospace,monospace;font-weight:800;">${esc(e.item.item_code || '—')}</td>
                    <td style="font-weight:800;">${esc(e.item.name)}</td>
                    <td>${e.cat ? esc(e.cat.name) : '—'}</td>
                    <td>
                      <span class="dem-badge dem-b-slate">${esc(e.item.stage_type || 'Stage')}</span>
                      <span class="dem-badge dem-b-purple" style="margin-left:3px;">${esc(e.item.type || e.item.item_type || 'Individual')}</span>
                    </td>
                    <td style="text-align:center;font-weight:800;">${e.regCount}</td>
                    <td style="text-align:center;font-weight:800;">${e.resCount}</td>
                    <td style="text-align:center;white-space:nowrap;">
                      ${isSafe ? `<span class="dem-badge dem-b-green" style="margin-right:5px;">Empty Copy</span>` : ''}
                      <button type="button" class="dem-btn danger"
                        data-dem-del-item="${esc(e.item.id)}"
                        data-dem-regs="${e.regCount}"
                        data-dem-ress="${e.resCount}">
                        🗑️ Delete Copy
                      </button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `).join('');
  }

  // =========================================================
  // 7. BOOTSTRAP
  // =========================================================
  function boot() {
    injectStyles();
    loadMonitorData(true);
    setTimeout(() => loadMonitorData(true), 800);

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      if (isUpdatingDom) return;
      clearTimeout(obsTimer);
      obsTimer = setTimeout(syncDomUpgrades, 100);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) setTimeout(() => loadMonitorData(true), 450);
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();