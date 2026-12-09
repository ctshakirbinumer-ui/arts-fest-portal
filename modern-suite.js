// modern-suite.js - PWA, WhatsApp Poster (Published P Only), Student QR Pass (Published P Only),
// Dark Mode, Strict Individual-Only Top Scorers (Published P Only), Live Alerts & Admin Power Tools
(function () {
  const path = window.location.pathname.toLowerCase();
  const isAdmin = path.includes('admin');
  const isTV = path.includes('tv');
  const isPrintOrCert = path.includes('print') || path.includes('certificates');
  const isPortal = path.includes('portal');
  const isPublic = !isAdmin && !isTV && !isPrintOrCert && !isPortal;

  let deferredInstallPrompt = null;
  let cachedFestData = null;

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function loadImg(src) {
    return new Promise(resolve => {
      if (!src) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  function isItemPublished(item) {
    return Boolean(item && String(item.result_status || '').toLowerCase() === 'published');
  }

  function formatStatusLabel(item) {
    const st = String((item && item.result_status) || 'not_entered').toLowerCase();
    if (st === 'published') return 'Published (P)';
    if (st === 'checked') return 'Checked (CP)';
    return 'Draft (Unpublished)';
  }

  function getItemType(item) {
    if (!item) return '';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || ''
    ).trim();
  }

  function isStrictIndividual(item, cat) {
    if (!item) return false;
    if (item.is_group === true) return false;

    const rawType = getItemType(item);
    if (/group|team|general|kulliy|kuliy|ഗ്രൂപ്പ്|ടീം|ജനറൽ|ജനറല്|കുല്ലിയ/i.test(rawType)) {
      return false;
    }

    const catText = `${cat ? cat.name : ''} ${cat ? cat.code : ''}`.trim();
    if (/\bgeneral\b|kulliy|kuliy|\bgroup\b|\bteam\b|ജനറൽ|ജനറല്|കുല്ലിയ/i.test(catText)) {
      return false;
    }

    return true;
  }

  function getSupabaseCreds() {
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    return { baseUrl, apiKey };
  }

  async function sbGet(endpoint) {
    const { baseUrl, apiKey } = getSupabaseCreds();
    if (!baseUrl || !apiKey) return [];
    const res = await fetch(baseUrl + '/rest/v1/' + endpoint, {
      headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey }
    });
    return res.ok ? res.json() : [];
  }

  async function loadFullDataset(force = false) {
    if (cachedFestData && !force) return cachedFestData;
    const festCols = encodeURIComponent('*,arts_name:name,arts_venue:venue,arts_year:year');
    const [festArr, teams, categories, items, participants, results, schedules] = await Promise.all([
      sbGet(`fest_settings?select=${festCols}&limit=1`).then(r => (r && r.length ? r : sbGet('fest_settings?select=*&limit=1'))),
      sbGet('teams?select=*&order=name.asc'),
      sbGet('categories?select=*&order=name.asc'),
      sbGet('items?select=*&wing=in.(Arts,Sports)&_all_wings=1&order=name.asc'),
      sbGet('participants?select=*&order=chest_no.asc'),
      sbGet('results?select=*&wing=in.(Arts,Sports)&_all_wings=1'),
      sbGet('stage_schedules?select=*&wing=in.(Arts,Sports)&_all_wings=1')
    ]);

    const teamMap = {};
    (teams || []).forEach(t => { teamMap[String(t.id)] = t; });
    const catMap = {};
    (categories || []).forEach(c => { catMap[String(c.id)] = c; });
    const itemMap = {};
    (items || []).forEach(i => { itemMap[String(i.id)] = i; });
    const partMap = {};
    (participants || []).forEach(p => { partMap[String(p.id)] = p; });

    cachedFestData = {
      fest: (festArr && festArr[0]) || { name: 'Arts & Sports Fest', venue: '', year: '' },
      teams: teams || [],
      categories: categories || [],
      items: items || [],
      participants: participants || [],
      results: results || [],
      schedules: schedules || [],
      teamMap,
      catMap,
      itemMap,
      partMap
    };
    return cachedFestData;
  }

  // Strictly counts Published (P) results only (used for Public Posters & Official Standings)
  function computeWingStandings(data, wing, publishedOnly = true) {
    const map = {};
    data.teams.forEach(t => {
      map[String(t.id)] = { id: t.id, name: t.name, code: t.code || '', points: 0, first: 0, second: 0, third: 0 };
    });

    const wingResults = data.results.filter(r => {
      const it = data.itemMap[String(r.item_id)];
      if (publishedOnly && !isItemPublished(it)) return false;
      const w = r.wing || (it && it.wing) || 'Arts';
      return w === wing;
    });

    wingResults.forEach(r => {
      const part = data.partMap[String(r.participant_id)];
      const tid = String(r.team_id || (part && part.team_id) || '');
      if (!tid || !map[tid]) return;
      map[tid].points += Number(r.points) || 0;
      const pos = String(r.position || '').toLowerCase();
      if (pos.startsWith('1')) map[tid].first++;
      else if (pos.startsWith('2')) map[tid].second++;
      else if (pos.startsWith('3')) map[tid].third++;
    });

    return Object.values(map).sort((a, b) =>
      b.points - a.points || b.first - a.first || a.name.localeCompare(b.name)
    );
  }

  // Strictly counts Published (P) Individual items only (never Draft, CP, Group, Team, General, or Kulliyya)
  function computeStrictIndividualChampions(data, wing, categoryId = '', publishedOnly = true) {
    const map = {};
    data.results.forEach(r => {
      const it = data.itemMap[String(r.item_id)];
      if (publishedOnly && !isItemPublished(it)) return;
      const w = r.wing || (it && it.wing) || 'Arts';
      if (w !== wing) return;
      if (!r.participant_id) return;

      const itemCat = it && data.catMap[String(it.category_id)];
      if (!isStrictIndividual(it, itemCat)) return;

      const p = data.partMap[String(r.participant_id)];
      if (!p) return;
      if (categoryId && String(p.category_id) !== String(categoryId)) return;

      const team = data.teamMap[String(p.team_id)];
      const partCat = data.catMap[String(p.category_id)];
      const pid = String(p.id);
      if (!map[pid]) {
        map[pid] = {
          id: p.id,
          name: p.name || 'Participant',
          chest_no: p.chest_no || '-',
          team: team ? team.name : '',
          teamCode: team ? (team.code || team.name) : '',
          category: partCat ? partCat.name : '',
          points: 0,
          wins: 0
        };
      }
      map[pid].points += Number(r.points) || 0;
      map[pid].wins++;
    });

    return Object.values(map)
      .filter(p => p.points > 0)
      .sort((a, b) => b.points - a.points || b.wins - a.wins || a.name.localeCompare(b.name));
  }

  // 1. PWA SETUP
  function setupPWA() {
    if (!document.querySelector('link[rel="manifest"]')) {
      const link = document.createElement('link');
      link.rel = 'manifest';
      link.href = '/manifest.json';
      document.head.appendChild(link);
    }
    if (!document.querySelector('link[rel="icon"]')) {
      const ico = document.createElement('link');
      ico.rel = 'icon';
      ico.type = 'image/svg+xml';
      ico.href = '/icon.svg';
      document.head.appendChild(ico);
    }
    if (!document.querySelector('meta[name="theme-color"]')) {
      const meta = document.createElement('meta');
      meta.name = 'theme-color';
      meta.content = '#312e81';
      document.head.appendChild(meta);
    }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      deferredInstallPrompt = e;
      const btn = document.getElementById('msInstallBtn');
      if (btn) btn.style.display = 'inline-flex';
    });
  }

  window.msInstallApp = async function () {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      const btn = document.getElementById('msInstallBtn');
      if (btn) btn.style.display = 'none';
    } else {
      alert('To install this app:\n• Android Chrome: Tap Menu (⋮) → "Install app"\n• iPhone Safari: Tap Share (↑) → "Add to Home Screen"');
    }
  };

  // 2. STYLES
  function injectStyles() {
    if (document.getElementById('modernSuiteStyles')) return;
    const style = document.createElement('style');
    style.id = 'modernSuiteStyles';
    style.textContent = `
      #msAlertBanner {
        background: linear-gradient(90deg, #b91c1c, #dc2626, #ea580c);
        color: #ffffff;
        font-family: system-ui, -apple-system, sans-serif;
        font-size: 13px;
        font-weight: 700;
        padding: 8px 14px;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        text-align: center;
      }
      .ms-pulse-dot {
        width: 8px;
        height: 8px;
        border-radius: 999px;
        background: #fef08a;
        display: inline-block;
        animation: msPulse 1.2s infinite;
        flex-shrink: 0;
      }
      @keyframes msPulse {
        0%, 100% { opacity: 1; transform: scale(1); }
        50% { opacity: 0.4; transform: scale(1.3); }
      }

      #msPublicDock {
        position: fixed;
        bottom: 16px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 9990;
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 6px 8px;
        border-radius: 999px;
        background: rgba(15, 23, 42, 0.92);
        backdrop-filter: blur(12px);
        border: 1px solid rgba(255, 255, 255, 0.16);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
        font-family: system-ui, -apple-system, sans-serif;
        max-width: 96vw;
        overflow-x: auto;
      }
      .ms-dock-btn {
        border: none;
        cursor: pointer;
        white-space: nowrap;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 8px 13px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 700;
        color: #f8fafc;
        background: rgba(255, 255, 255, 0.1);
        transition: all 0.15s ease;
      }
      .ms-dock-btn:hover { background: rgba(255, 255, 255, 0.22); transform: translateY(-1px); }
      .ms-dock-btn.primary { background: #4f46e5; }
      .ms-dock-btn.primary:hover { background: #6366f1; }
      .ms-dock-btn.green { background: #059669; }
      .ms-dock-btn.green:hover { background: #10b981; }

      .ms-modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: 10000;
        background: rgba(2, 6, 23, 0.72);
        backdrop-filter: blur(6px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        font-family: system-ui, -apple-system, sans-serif;
      }
      .ms-modal-card {
        background: #ffffff;
        color: #0f172a;
        width: 100%;
        max-width: 560px;
        max-height: 90vh;
        overflow-y: auto;
        border-radius: 20px;
        box-shadow: 0 25px 60px rgba(0, 0, 0, 0.45);
        padding: 22px;
      }
      .ms-input {
        width: 100%;
        border: 1.5px solid #cbd5e1;
        border-radius: 12px;
        padding: 10px 14px;
        font-size: 14px;
        outline: none;
        box-sizing: border-box;
      }
      .ms-input:focus { border-color: #4f46e5; }

      .ms-ind-note {
        font-size: 12px;
        padding: 9px 12px;
        border-radius: 11px;
        background: #eef2ff;
        color: #3730a3;
        font-weight: 600;
        margin-bottom: 12px;
      }
      body.fest-dark .ms-ind-note {
        background: rgba(79, 70, 229, 0.18);
        color: #c7d2fe;
      }
      .ms-ind-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 12px 14px;
        border-radius: 14px;
        border: 1px solid #e2e8f0;
        margin-bottom: 8px;
        cursor: pointer;
        transition: all 0.15s ease;
      }
      .ms-ind-row:hover {
        border-color: #6366f1;
        background: rgba(99, 102, 241, 0.05);
      }
      body.fest-dark .ms-ind-row {
        border-color: #1e293b;
        background: rgba(15, 23, 42, 0.5);
      }

      body.fest-dark {
        background-color: #020617 !important;
        color: #e2e8f0 !important;
      }
      body.fest-dark .bg-white,
      body.fest-dark .bg-slate-50,
      body.fest-dark .bg-gray-50 {
        background-color: #0f172a !important;
        color: #e2e8f0 !important;
        border-color: #1e293b !important;
      }
      body.fest-dark .bg-slate-100,
      body.fest-dark .bg-gray-100 {
        background-color: #1e293b !important;
        color: #e2e8f0 !important;
      }
      body.fest-dark .text-slate-900,
      body.fest-dark .text-slate-800,
      body.fest-dark .text-gray-900,
      body.fest-dark .text-gray-800 {
        color: #f8fafc !important;
      }
      body.fest-dark .text-slate-700,
      body.fest-dark .text-slate-600,
      body.fest-dark .text-gray-700,
      body.fest-dark .text-gray-600 {
        color: #cbd5e1 !important;
      }
      body.fest-dark .text-slate-500,
      body.fest-dark .text-gray-500 {
        color: #94a3b8 !important;
      }
      body.fest-dark input,
      body.fest-dark select,
      body.fest-dark textarea {
        background-color: #1e293b !important;
        color: #f8fafc !important;
        border-color: #334155 !important;
      }
      body.fest-dark table thead { background-color: #1e293b !important; }
      body.fest-dark tr, body.fest-dark td, body.fest-dark th { border-color: #1e293b !important; }
      body.fest-dark .ms-modal-card {
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
      }

      @media print {
        #msPublicDock, #msAlertBanner, #msAdminPowerBar { display: none !important; }
      }
    `;
    document.head.appendChild(style);
  }

  function initTheme() {
    if (isTV || isPrintOrCert) return;
    if (localStorage.getItem('fest_dark_mode') === '1') {
      document.body.classList.add('fest-dark');
    }
  }

  window.msToggleDarkMode = function () {
    const on = document.body.classList.toggle('fest-dark');
    localStorage.setItem('fest_dark_mode', on ? '1' : '0');
    document.querySelectorAll('.ms-theme-btn').forEach(b => {
      b.textContent = on ? '☀️ Light' : '🌙 Dark';
    });
  };

  // 3. STRICT PUBLISHED-ONLY INDIVIDUAL CHAMPIONS BOARD ON PUBLIC PORTAL
  window.msRenderStrictIndividualBoard = async function (selectedCatId = '') {
    if (!isPublic) return;

    const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4'));
    const targetHeading = headings.find(h =>
      /Individual Champions|വ്യക്തിഗത പോയിന്റ് നില/i.test(h.textContent || '')
    );
    if (!targetHeading) return;

    const container = targetHeading.closest('section, [id*="top" i], [id*="scorer" i], [id*="champ" i], .bg-white, .rounded-xl, .rounded-2xl') || targetHeading.parentElement;
    if (!container) return;
    if (/Team Standings|Live Stage Schedule/i.test(container.textContent || '')) return;

    let headerEl = targetHeading;
    while (headerEl.parentElement && headerEl.parentElement !== container) {
      headerEl = headerEl.parentElement;
    }

    const data = await loadFullDataset(true);
    const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
    const list = computeStrictIndividualChampions(data, activeWing, selectedCatId, true);

    const indCategories = data.categories.filter(c =>
      !/\bgeneral\b|kulliy|kuliy|\bgroup\b|\bteam\b|ജനറൽ|ജനറല്|കുല്ലിയ/i.test(`${c.name} ${c.code || ''}`)
    );

    Array.from(container.children).forEach(ch => {
      if (ch !== headerEl && ch.id !== 'msExactIndWrap') {
        ch.style.display = 'none';
      }
    });

    let wrap = document.getElementById('msExactIndWrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'msExactIndWrap';
      wrap.style.marginTop = '12px';
      container.appendChild(wrap);
    }

    const medals = ['🥇', '🥈', '🥉'];
    wrap.innerHTML = `
      <div class="ms-ind-note">
        ℹ️ Shows <strong>Published Individual ${activeWing} items only</strong>. Points from Group, Team, General &amp; Kulliyya items are added strictly to <strong>Team Standings</strong>.
      </div>
      ${indCategories.length > 0 ? `
        <div style="margin-bottom:12px;display:flex;justify-content:flex-end;">
          <select id="msIndCatFilter" onchange="msRenderStrictIndividualBoard(this.value)"
            style="border:1.5px solid #cbd5e1;border-radius:10px;padding:7px 12px;font-size:12.5px;font-weight:700;">
            <option value="">All Categories</option>
            ${indCategories.map(c => `
              <option value="${esc(c.id)}" ${String(c.id) === String(selectedCatId) ? 'selected' : ''}>
                ${esc(c.name)}
              </option>
            `).join('')}
          </select>
        </div>
      ` : ''}
      ${list.length === 0
        ? `<div style="text-align:center;padding:24px 12px;font-size:13px;opacity:0.75;">No published individual ${activeWing} results available yet.</div>`
        : list.slice(0, 30).map((p, idx) => `
            <div class="ms-ind-row" onclick="msOpenStudentModal('${esc(p.chest_no)}')">
              <div style="display:flex;align-items:center;gap:12px;min-width:0;">
                <div style="width:36px;height:36px;border-radius:10px;background:${idx === 0 ? '#fef3c7' : 'rgba(99,102,241,0.12)'};color:${idx === 0 ? '#b45309' : '#4338ca'};display:flex;align-items:center;justify-content:center;font-weight:900;font-size:15px;flex-shrink:0;">
                  ${medals[idx] || (idx + 1)}
                </div>
                <div style="min-width:0;">
                  <div style="font-weight:800;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                    ${esc(p.name)}
                  </div>
                  <div style="font-size:11.5px;opacity:0.75;">
                    Chest #${esc(p.chest_no)} • ${esc(p.team)}${p.category ? ' • ' + esc(p.category) : ''}
                  </div>
                </div>
              </div>
              <div style="text-align:right;flex-shrink:0;">
                <div style="font-size:18px;font-weight:900;color:${activeWing === 'Sports' ? '#059669' : '#4f46e5'};">
                  ${p.points} <span style="font-size:11px;font-weight:700;">pts</span>
                </div>
                <div style="font-size:10.5px;opacity:0.7;">${p.wins} individual win${p.wins > 1 ? 's' : ''}</div>
              </div>
            </div>
          `).join('')
      }
    `;
  };

  // 4. LIVE CAMPUS ANNOUNCEMENT BANNER
  async function loadLiveAnnouncement() {
    if (!isPublic) return;
    try {
      const res = await fetch('/api/live');
      if (!res.ok) return;
      const data = await res.json();
      const text = data && data.fest && data.fest.announcement ? String(data.fest.announcement).trim() : '';
      if (!text) return;

      const existing = document.getElementById('msAlertBanner');
      if (existing) existing.remove();

      const banner = document.createElement('div');
      banner.id = 'msAlertBanner';
      banner.innerHTML = `<span class="ms-pulse-dot"></span><span>📢 LIVE ALERT: ${esc(text)}</span>`;

      const switcher = document.getElementById('festWingSwitcherBar');
      if (switcher && switcher.parentNode) {
        switcher.parentNode.insertBefore(banner, switcher.nextSibling);
      } else {
        document.body.insertBefore(banner, document.body.firstChild);
      }
    } catch (_) {}
  }

  // 5. WHATSAPP / INSTAGRAM SCOREBOARD POSTER GENERATOR (PUBLISHED RESULTS ONLY)
  function drawRoundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  window.msOpenPosterModal = async function () {
    const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
    const existing = document.getElementById('msModalWrap');
    if (existing) existing.remove();

    const wrap = document.createElement('div');
    wrap.id = 'msModalWrap';
    wrap.className = 'ms-modal-backdrop';
    wrap.innerHTML = `
      <div class="ms-modal-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:800;">🎨 Live Scoreboard Poster</h3>
            <p style="margin:2px 0 0;font-size:12px;color:#64748b;">Official Published (P) Standings — Ready for WhatsApp &amp; Instagram</p>
          </div>
          <button onclick="document.getElementById('msModalWrap').remove()" style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div style="display:flex;gap:8px;margin-bottom:12px;">
          <button id="msPostArts" onclick="msRenderPoster('Arts')" style="flex:1;padding:8px;border:none;border-radius:10px;font-weight:700;cursor:pointer;background:#4f46e5;color:#fff;">🎨 Arts Poster</button>
          <button id="msPostSports" onclick="msRenderPoster('Sports')" style="flex:1;padding:8px;border:none;border-radius:10px;font-weight:700;cursor:pointer;background:#e2e8f0;color:#0f172a;">⚽ Sports Poster</button>
        </div>

        <div style="text-align:center;background:#0f172a;border-radius:14px;padding:10px;margin-bottom:14px;">
          <canvas id="msPosterCanvas" width="1080" height="1350" style="width:100%;max-height:52vh;object-fit:contain;border-radius:10px;"></canvas>
        </div>

        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button onclick="msDownloadPoster()" style="flex:1;padding:11px 16px;border:none;border-radius:12px;background:#4f46e5;color:#fff;font-weight:800;font-size:13px;cursor:pointer;">⬇️ Download HD PNG</button>
          <button onclick="msSharePoster()" style="flex:1;padding:11px 16px;border:none;border-radius:12px;background:#059669;color:#fff;font-weight:800;font-size:13px;cursor:pointer;">📤 Share to WhatsApp</button>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    await window.msRenderPoster(activeWing);
  };

  let currentPosterWing = 'Arts';

  window.msRenderPoster = async function (wing) {
    currentPosterWing = wing;
    const btnA = document.getElementById('msPostArts');
    const btnS = document.getElementById('msPostSports');
    if (btnA && btnS) {
      btnA.style.background = wing === 'Arts' ? '#4f46e5' : '#e2e8f0';
      btnA.style.color = wing === 'Arts' ? '#ffffff' : '#0f172a';
      btnS.style.background = wing === 'Sports' ? '#059669' : '#e2e8f0';
      btnS.style.color = wing === 'Sports' ? '#ffffff' : '#0f172a';
    }

    const data = await loadFullDataset(true);
    const standings = computeWingStandings(data, wing, true).slice(0, 6);
    const canvas = document.getElementById('msPosterCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = 1080, H = 1350;
    const isSports = wing === 'Sports';

    const titleText = isSports
      ? (data.fest.sports_name || data.fest.arts_name || data.fest.name || 'SPORTS MEET')
      : (data.fest.arts_name || data.fest.name || 'ARTS FEST');
    const venueText = isSports
      ? (data.fest.sports_venue || data.fest.arts_venue || data.fest.venue || '')
      : (data.fest.arts_venue || data.fest.venue || '');
    const yearText = isSports
      ? (data.fest.sports_year || data.fest.arts_year || data.fest.year || '')
      : (data.fest.arts_year || data.fest.year || '');
    const logoSrc = isSports ? (data.fest.sports_logo || '') : (data.fest.arts_logo || '');
    const logoImg = await loadImg(logoSrc);

    const grad = ctx.createLinearGradient(0, 0, W, H);
    if (isSports) {
      grad.addColorStop(0, '#022c22');
      grad.addColorStop(0.55, '#064e3b');
      grad.addColorStop(1, '#0f172a');
    } else {
      grad.addColorStop(0, '#1e1b4b');
      grad.addColorStop(0.55, '#312e81');
      grad.addColorStop(1, '#0f172a');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = isSports ? 'rgba(52, 211, 153, 0.12)' : 'rgba(129, 140, 248, 0.14)';
    ctx.beginPath(); ctx.arc(920, 140, 240, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(140, 1200, 260, 0, Math.PI * 2); ctx.fill();

    let headerY = 64;
    if (logoImg) {
      const boxSize = 112;
      const bx = (W - boxSize) / 2;
      drawRoundRect(ctx, bx, headerY, boxSize, boxSize, 26);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.fill();
      ctx.strokeStyle = isSports ? 'rgba(110, 231, 183, 0.7)' : 'rgba(253, 230, 138, 0.7)';
      ctx.lineWidth = 4;
      ctx.stroke();

      const pad = 12;
      const maxS = boxSize - pad * 2;
      const ratio = Math.min(maxS / logoImg.width, maxS / logoImg.height);
      const dw = logoImg.width * ratio;
      const dh = logoImg.height * ratio;
      ctx.drawImage(logoImg, bx + (boxSize - dw) / 2, headerY + (boxSize - dh) / 2, dw, dh);
      headerY += boxSize + 18;
    }

    drawRoundRect(ctx, 310, headerY, 460, 46, 23);
    ctx.fillStyle = isSports ? 'rgba(16, 185, 129, 0.28)' : 'rgba(251, 191, 36, 0.22)';
    ctx.fill();
    ctx.fillStyle = isSports ? '#6ee7b7' : '#fde68a';
    ctx.font = '800 23px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isSports ? '⚽ SPORTS MEET • PUBLISHED STANDINGS' : '🎨 ARTS FEST • PUBLISHED STANDINGS', W / 2, headerY + 31);

    const titleY = headerY + 106;
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px system-ui, sans-serif';
    ctx.fillText(String(titleText).slice(0, 28), W / 2, titleY);

    const sub = [venueText, yearText].filter(Boolean).join('  •  ');
    ctx.fillStyle = 'rgba(226, 232, 240, 0.86)';
    ctx.font = '600 25px system-ui, sans-serif';
    ctx.fillText(sub || 'Official Live Point Table', W / 2, titleY + 42);

    const maxPts = Math.max(1, ...standings.map(t => t.points));
    const medals = ['🥇', '🥈', '🥉', '4', '5', '6'];
    let y = titleY + 76;
    const availH = 1210 - y;
    const cardGap = 16;
    const cardH = Math.min(126, Math.floor((availH - cardGap * 5) / 6));

    if (standings.length === 0) {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 36px system-ui, sans-serif';
      ctx.fillText('Teams will appear once added', W / 2, 720);
    } else {
      standings.forEach((t, idx) => {
        drawRoundRect(ctx, 72, y, W - 144, cardH, 22);
        ctx.fillStyle = idx === 0 ? 'rgba(251, 191, 36, 0.18)' : 'rgba(255, 255, 255, 0.08)';
        ctx.fill();
        ctx.strokeStyle = idx === 0 ? 'rgba(251, 191, 36, 0.65)' : 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = '900 40px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(medals[idx] || String(idx + 1), 136, y + Math.round(cardH * 0.58));

        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 33px system-ui, sans-serif';
        ctx.fillText(String(t.name).slice(0, 22), 196, y + Math.round(cardH * 0.42));

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 20px system-ui, sans-serif';
        ctx.fillText(`1st: ${t.first}   •   2nd: ${t.second}   •   3rd: ${t.third}`, 196, y + Math.round(cardH * 0.68));

        const barW = 540;
        const barY = y + cardH - 22;
        drawRoundRect(ctx, 196, barY, barW, 10, 5);
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fill();

        const fillW = Math.max(18, Math.round((t.points / maxPts) * barW));
        drawRoundRect(ctx, 196, barY, fillW, 10, 5);
        ctx.fillStyle = idx === 0 ? '#fbbf24' : (isSports ? '#34d399' : '#818cf8');
        ctx.fill();

        ctx.textAlign = 'right';
        ctx.fillStyle = idx === 0 ? '#fde047' : '#ffffff';
        ctx.font = '900 48px system-ui, sans-serif';
        ctx.fillText(String(t.points), W - 106, y + Math.round(cardH * 0.56));
        ctx.fillStyle = '#94a3b8';
        ctx.font = '700 17px system-ui, sans-serif';
        ctx.fillText('POINTS', W - 106, y + Math.round(cardH * 0.80));

        y += cardH + cardGap;
      });
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(72, 1234, W - 144, 2);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.fillText(`Live Updates: ${window.location.host}`, W / 2, 1280);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillText('Generated ' + new Date().toLocaleString('en-IN'), W / 2, 1316);
  };

  window.msDownloadPoster = function () {
    const canvas = document.getElementById('msPosterCanvas');
    if (!canvas) return;
    const a = document.createElement('a');
    a.download = `${currentPosterWing}_Standings_Poster.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
  };

  window.msSharePoster = function () {
    const canvas = document.getElementById('msPosterCanvas');
    if (!canvas) return;
    canvas.toBlob(async blob => {
      const file = new File([blob], `${currentPosterWing}_Standings.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: `${currentPosterWing} Live Standings`,
            text: `Check live ${currentPosterWing} results at ${window.location.origin}`
          });
          return;
        } catch (_) {}
      }
      window.msDownloadPoster();
    }, 'image/png');
  };

  // 6. STUDENT PROFILE & VERIFIED QR PASS (PUBLISHED RESULTS ONLY)
  window.msOpenStudentModal = async function (prefillQuery = '') {
    const existing = document.getElementById('msModalWrap');
    if (existing) existing.remove();

    const wrap = document.createElement('div');
    wrap.id = 'msModalWrap';
    wrap.className = 'ms-modal-backdrop';
    wrap.innerHTML = `
      <div class="ms-modal-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:800;">🔍 Student Profile & QR Pass</h3>
            <p style="margin:2px 0 0;font-size:12px;color:#64748b;">Official Published Arts & Sports individual points, prizes & verified QR pass</p>
          </div>
          <button onclick="document.getElementById('msModalWrap').remove()" style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div style="display:flex;gap:8px;margin-bottom:14px;">
          <input id="msStudentSearch" class="ms-input" type="text" placeholder="Enter Chest No (e.g. 101) or Student Name..." value="${esc(prefillQuery)}" />
          <button onclick="msSearchStudent()" style="padding:10px 18px;border:none;border-radius:12px;background:#4f46e5;color:#fff;font-weight:800;cursor:pointer;white-space:nowrap;">Search</button>
        </div>

        <div id="msStudentOutput" style="font-size:13px;color:#64748b;text-align:center;padding:18px 8px;">
          Enter a Chest Number or Name above to view the student's live fest portfolio.
        </div>
      </div>
    `;
    document.body.appendChild(wrap);

    const inp = document.getElementById('msStudentSearch');
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') window.msSearchStudent(); });
    inp.focus();

    if (prefillQuery) window.msSearchStudent();
  };

  window.msSearchStudent = async function () {
    const q = (document.getElementById('msStudentSearch')?.value || '').trim().toLowerCase();
    const out = document.getElementById('msStudentOutput');
    if (!q || !out) return;

    out.innerHTML = 'Searching live records...';
    const data = await loadFullDataset(true);
    const matches = data.participants.filter(p =>
      String(p.chest_no || '').toLowerCase() === q ||
      String(p.name || '').toLowerCase().includes(q)
    );

    if (matches.length === 0) {
      out.innerHTML = `<div style="padding:16px;border-radius:12px;background:#fef2f2;color:#b91c1c;font-weight:700;">No participant found matching "${esc(q)}".</div>`;
      return;
    }

    if (matches.length > 1 && String(matches[0].chest_no || '').toLowerCase() !== q) {
      out.innerHTML = `
        <div style="text-align:left;">
          <div style="font-weight:700;margin-bottom:8px;">Select a student (${matches.length} found):</div>
          ${matches.slice(0, 10).map(p => {
            const team = data.teamMap[String(p.team_id)];
            return `
              <button onclick="msShowStudentCard('${esc(p.id)}')" style="width:100%;text-align:left;padding:10px 12px;margin-bottom:6px;border-radius:10px;border:1px solid #cbd5e1;background:transparent;color:inherit;cursor:pointer;display:flex;justify-content:space-between;align-items:center;">
                <span><strong>${esc(p.name)}</strong> <small style="opacity:0.75;">(${esc(team ? team.name : '')})</small></span>
                <span style="background:#eef2ff;color:#4338ca;padding:2px 8px;border-radius:6px;font-weight:800;">#${esc(p.chest_no)}</span>
              </button>`;
          }).join('')}
        </div>`;
      return;
    }

    window.msShowStudentCard(matches[0].id);
  };

  window.msShowStudentCard = async function (participantId) {
    const out = document.getElementById('msStudentOutput');
    const data = await loadFullDataset();
    const p = data.partMap[String(participantId)];
    if (!p || !out) return;

    const team = data.teamMap[String(p.team_id)];
    const cat = data.catMap[String(p.category_id)];
    // Strictly show ONLY Published (P) results in Student Pass
    const myResults = data.results.filter(r => {
      if (String(r.participant_id) !== String(p.id)) return false;
      const it = data.itemMap[String(r.item_id)];
      return isItemPublished(it);
    });

    let artsPts = 0, sportsPts = 0;
    myResults.forEach(r => {
      const it = data.itemMap[String(r.item_id)];
      const itemCat = it && data.catMap[String(it.category_id)];
      if (!isStrictIndividual(it, itemCat)) return;
      const w = r.wing || (it && it.wing) || 'Arts';
      if (w === 'Sports') sportsPts += Number(r.points) || 0;
      else artsPts += Number(r.points) || 0;
    });

    const verifyUrl = `${window.location.origin}/?chest=${encodeURIComponent(p.chest_no || p.name)}`;
    const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(verifyUrl)}`;
    const brand = typeof window.getFestBranding === 'function' ? window.getFestBranding() : null;

    out.innerHTML = `
      <div style="text-align:left;border:1.5px solid #e2e8f0;border-radius:16px;padding:16px;">
        ${(brand && (brand.logo || brand.name)) ? `
          <div style="display:flex;align-items:center;gap:8px;padding-bottom:10px;margin-bottom:10px;border-bottom:1px solid #e2e8f0;">
            ${brand.logo ? `<img src="${brand.logo}" alt="Logo" style="width:28px;height:28px;object-fit:contain;border-radius:6px;" />` : ''}
            <span style="font-size:12px;font-weight:800;opacity:0.85;">${esc(brand.name)}</span>
          </div>
        ` : ''}
        <div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap;">
          <div>
            <span style="display:inline-block;background:#4f46e5;color:#fff;font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;">CHEST #${esc(p.chest_no)}</span>
            <h4 style="margin:6px 0 2px;font-size:20px;font-weight:900;">${esc(p.name)}</h4>
            <div style="font-size:12px;opacity:0.8;">${esc(team ? team.name : '')} ${cat ? ' • ' + esc(cat.name) : ''}</div>
          </div>
          <img src="${qrSrc}" alt="Verified QR Pass" style="width:92px;height:92px;border-radius:10px;border:1px solid #cbd5e1;background:#fff;padding:4px;" />
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:14px 0 8px;">
          <div style="background:#eef2ff;color:#312e81;padding:10px;border-radius:12px;text-align:center;">
            <div style="font-size:11px;font-weight:800;">🎨 INDIVIDUAL ARTS PTS</div>
            <div style="font-size:24px;font-weight:900;">${artsPts}</div>
          </div>
          <div style="background:#ecfdf5;color:#065f46;padding:10px;border-radius:12px;text-align:center;">
            <div style="font-size:11px;font-weight:800;">⚽ INDIVIDUAL SPORTS PTS</div>
            <div style="font-size:24px;font-weight:900;">${sportsPts}</div>
          </div>
        </div>
        <div style="font-size:10.5px;opacity:0.7;margin-bottom:12px;text-align:center;">
          Official Published (P) results only • Group, Team, General &amp; Kulliyya points count toward Team Totals.
        </div>

        <div style="font-weight:800;font-size:12px;margin-bottom:6px;">🏆 Published Achievements (${myResults.length})</div>
        ${myResults.length === 0
          ? `<div style="font-size:12px;opacity:0.7;padding:8px 0;">No published results yet for this student.</div>`
          : myResults.map(r => {
              const it = data.itemMap[String(r.item_id)];
              const itemCat = it && data.catMap[String(it.category_id)];
              const indOk = isStrictIndividual(it, itemCat);
              const w = r.wing || (it && it.wing) || 'Arts';
              return `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:rgba(100,116,139,0.08);margin-bottom:6px;font-size:12px;">
                  <span>
                    ${w === 'Sports' ? '⚽' : '🎨'} <strong>${esc(it ? it.name : 'Item')}</strong>
                    ${!indOk ? `<span style="margin-left:5px;font-size:10px;font-weight:800;padding:2px 6px;border-radius:6px;background:#fef3c7;color:#92400e;">Team Score Only</span>` : ''}
                  </span>
                  <span style="font-weight:800;white-space:nowrap;">
                    ${esc(r.position || '')} ${r.grade && r.grade !== 'None' ? '• ' + esc(r.grade) : ''}
                    ${indOk ? `(+${Number(r.points) || 0})` : `(+${Number(r.points) || 0} Team)`}
                  </span>
                </div>`;
            }).join('')
        }

        <div style="display:flex;gap:8px;margin-top:12px;">
          <a href="/certificates.html" style="flex:1;text-align:center;text-decoration:none;padding:9px;border-radius:10px;background:#4f46e5;color:#fff;font-weight:700;font-size:12px;">🎓 Download Certificate</a>
          <button onclick="navigator.clipboard && navigator.clipboard.writeText('${esc(verifyUrl)}').then(()=>alert('Verified Student Pass link copied!'))" style="flex:1;padding:9px;border:none;border-radius:10px;background:#0f172a;color:#fff;font-weight:700;font-size:12px;cursor:pointer;">🔗 Copy Pass Link</button>
        </div>
      </div>
    `;
  };

  // 7. ADMIN POWER TOOLS
  async function ensureSheetJS() {
    if (window.XLSX) return window.XLSX;
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
    return window.XLSX;
  }

  window.msExportMasterExcel = async function () {
    const btn = document.getElementById('msExcelExportBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Generating Report...'; }
    try {
      const XLSX = await ensureSheetJS();
      const data = await loadFullDataset(true);
      const wb = XLSX.utils.book_new();

      const artsStand = computeWingStandings(data, 'Arts', true).map((t, i) => ({
        Rank: i + 1, Team: t.name, Code: t.code, '1st': t.first, '2nd': t.second, '3rd': t.third, 'Published Arts Points': t.points
      }));
      const sportsStand = computeWingStandings(data, 'Sports', true).map((t, i) => ({
        Rank: i + 1, Team: t.name, Code: t.code, '1st': t.first, '2nd': t.second, '3rd': t.third, 'Published Sports Points': t.points
      }));
      const artsInd = computeStrictIndividualChampions(data, 'Arts', '', true).map((p, i) => ({
        Wing: 'Arts', Rank: i + 1, 'Chest No': p.chest_no, Name: p.name, Team: p.team, Category: p.category, Wins: p.wins, 'Published Individual Points': p.points
      }));
      const sportsInd = computeStrictIndividualChampions(data, 'Sports', '', true).map((p, i) => ({
        Wing: 'Sports', Rank: i + 1, 'Chest No': p.chest_no, Name: p.name, Team: p.team, Category: p.category, Wins: p.wins, 'Published Individual Points': p.points
      }));
      const allResults = data.results.map(r => {
        const it = data.itemMap[String(r.item_id)];
        const part = data.partMap[String(r.participant_id)];
        const team = data.teamMap[String(r.team_id || (part && part.team_id))];
        const cat = it && data.catMap[String(it.category_id)];
        const indOk = isStrictIndividual(it, cat);
        return {
          Wing: r.wing || (it && it.wing) || 'Arts',
          Item: it ? it.name : '',
          'Result Status': formatStatusLabel(it),
          Type: getItemType(it) || 'Individual',
          Category: cat ? cat.name : '',
          Participant: part ? part.name : '(Team/Group)',
          'Chest No': part ? part.chest_no : '',
          Team: team ? team.name : '',
          Position: r.position || '',
          Grade: r.grade || '',
          Points: Number(r.points) || 0,
          'Counted In': indOk ? 'Individual + Team' : 'Team Total Only'
        };
      });
      const allParts = data.participants.map(p => ({
        'Chest No': p.chest_no,
        Name: p.name,
        Team: data.teamMap[String(p.team_id)]?.name || '',
        Category: data.catMap[String(p.category_id)]?.name || ''
      }));
      const allItems = data.items.map(i => ({
        Wing: i.wing || 'Arts',
        Code: i.item_code || '',
        Item: i.name,
        Category: data.catMap[String(i.category_id)]?.name || '',
        Type: getItemType(i) || 'Individual',
        'Result Status': formatStatusLabel(i)
      }));
      const allSchedules = data.schedules.map(s => {
        const it = data.itemMap[String(s.item_id)];
        return {
          Wing: s.wing || (it && it.wing) || 'Arts',
          Item: it ? it.name : '',
          Stage: s.stage || '',
          Date: s.date || '',
          Time: s.time || '',
          Status: s.status || ''
        };
      });

      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(artsStand), 'Arts_Published_Standings');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sportsStand), 'Sports_Published_Standings');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...artsInd, ...sportsInd]), 'Individual_Champions');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(allResults), 'All_Results');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(allParts), 'Participants');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(allItems), 'Items');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(allSchedules), 'Stage_Schedules');

      const fname = `Fest_Master_Report_${new Date().toISOString().slice(0, 10)}.xlsx`;
      XLSX.writeFile(wb, fname);
    } catch (err) {
      alert('Export error: ' + err.message);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '📊 Master Excel Report'; }
    }
  };

  window.msOpenAdminBroadcastModal = async function () {
    const existing = document.getElementById('msModalWrap');
    if (existing) existing.remove();

    let currentMsg = '';
    try {
      const { data } = await db.from('fest_settings').select('id, announcement').limit(1);
      if (data && data[0] && data[0].announcement) currentMsg = data[0].announcement;
    } catch (_) {}

    const wrap = document.createElement('div');
    wrap.id = 'msModalWrap';
    wrap.className = 'ms-modal-backdrop';
    wrap.innerHTML = `
      <div class="ms-modal-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:800;">📢 Live Campus Alert Broadcaster</h3>
            <p style="margin:2px 0 0;font-size:12px;color:#64748b;">Flashes instantly at the top of the Public Portal for all students & parents</p>
          </div>
          <button onclick="document.getElementById('msModalWrap').remove()" style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>
        <textarea id="msAlertInput" class="ms-input" rows="3" placeholder="e.g. Stage 1: Oppana starts in 10 minutes! All participants report backstage.">${esc(currentMsg)}</textarea>
        <div style="display:flex;gap:10px;margin-top:12px;">
          <button onclick="msSaveAlert(false)" style="flex:1;padding:10px;border:none;border-radius:12px;background:#dc2626;color:#fff;font-weight:800;cursor:pointer;">📢 Broadcast Live</button>
          <button onclick="msSaveAlert(true)" style="padding:10px 16px;border:none;border-radius:12px;background:#e2e8f0;color:#0f172a;font-weight:700;cursor:pointer;">Clear Alert</button>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
  };

  window.msSaveAlert = async function (clear) {
    const val = clear ? '' : (document.getElementById('msAlertInput')?.value || '').trim();
    try {
      const { data: existing, error: e1 } = await db.from('fest_settings').select('id').limit(1);
      if (e1) throw e1;
      let res;
      if (existing && existing.length > 0) {
        res = await db.from('fest_settings').update({ announcement: val }).eq('id', existing[0].id);
      } else {
        res = await db.from('fest_settings').insert({ name: 'Arts & Sports Fest', announcement: val });
      }
      if (res.error) throw res.error;
      alert(clear ? 'Live alert cleared!' : 'Live campus alert broadcasted! (Visible on public site within 30 seconds)');
      document.getElementById('msModalWrap')?.remove();
    } catch (err) {
      alert('Could not save alert: ' + err.message);
    }
  };

  window.msOpenQRKitModal = function () {
    const existing = document.getElementById('msModalWrap');
    if (existing) existing.remove();
    const origin = window.location.origin;
    const links = [
      { title: '👨‍👩‍👧‍👦 Public Live Portal', sub: 'Parents, Students & Certificates', url: origin },
      { title: '🔐 Secured Staff Portal', sub: 'Admin & Team Leaders Only', url: origin + '/portal' },
      { title: '📺 TV Live Scoreboard', sub: 'Projectors & Campus TVs', url: origin + '/tv' }
    ];

    const wrap = document.createElement('div');
    wrap.id = 'msModalWrap';
    wrap.className = 'ms-modal-backdrop';
    wrap.innerHTML = `
      <div class="ms-modal-card" style="max-width:680px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:800;">📱 Campus QR Poster Kit</h3>
            <p style="margin:2px 0 0;font-size:12px;color:#64748b;">Print and display these QR codes on notice boards & stages</p>
          </div>
          <button onclick="document.getElementById('msModalWrap').remove()" style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;">
          ${links.map(l => `
            <div style="border:1.5px solid #e2e8f0;border-radius:14px;padding:12px;text-align:center;">
              <div style="font-weight:800;font-size:13px;">${l.title}</div>
              <div style="font-size:11px;color:#64748b;margin-bottom:8px;">${l.sub}</div>
              <img src="https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(l.url)}" style="width:140px;height:140px;margin:0 auto 8px;display:block;background:#fff;padding:6px;border-radius:10px;border:1px solid #cbd5e1;" />
              <div style="font-size:10px;word-break:break-all;color:#4f46e5;font-weight:700;">${esc(l.url)}</div>
            </div>
          `).join('')}
        </div>

        <div style="margin-top:14px;text-align:right;">
          <button onclick="msPrintQRPoster()" style="padding:10px 18px;border:none;border-radius:12px;background:#4f46e5;color:#fff;font-weight:800;cursor:pointer;">🖨️ Print Public QR Poster (A4)</button>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
  };

  window.msPrintQRPoster = async function () {
    const origin = window.location.origin;
    const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
    const data = await loadFullDataset(true);
    const isSports = activeWing === 'Sports';
    const festTitle = isSports
      ? (data.fest.sports_name || data.fest.arts_name || data.fest.name || 'SPORTS MEET')
      : (data.fest.arts_name || data.fest.name || 'ARTS FEST');
    const sub = [
      isSports ? (data.fest.sports_venue || data.fest.arts_venue || data.fest.venue) : (data.fest.arts_venue || data.fest.venue),
      isSports ? (data.fest.sports_year || data.fest.arts_year || data.fest.year) : (data.fest.arts_year || data.fest.year)
    ].filter(Boolean).join(' • ');
    const logo = isSports ? (data.fest.sports_logo || '') : (data.fest.arts_logo || '');
    const accent = isSports ? '#065f46' : '#312e81';
    const qr = `https://api.qrserver.com/v1/create-qr-code/?size=420x420&data=${encodeURIComponent(origin)}`;

    const w = window.open('', '_blank');
    w.document.write(`
      <html><head><title>${esc(festTitle)} — Scan for Live Results</title></head>
      <body style="font-family:system-ui,sans-serif;text-align:center;padding:40px;color:#0f172a;">
        <div style="border:6px solid ${accent};border-radius:32px;padding:40px;max-width:640px;margin:0 auto;">
          ${logo ? `<img src="${logo}" style="height:100px;max-width:220px;object-fit:contain;margin:0 auto 12px;display:block;" />` : ''}
          <div style="font-size:24px;font-weight:900;color:${accent};letter-spacing:1.5px;text-transform:uppercase;">${esc(festTitle)}</div>
          ${sub ? `<div style="font-size:14px;font-weight:700;color:#64748b;margin-top:4px;">${esc(sub)}</div>` : ''}
          <h1 style="font-size:38px;margin:16px 0 6px;">Scan for Live Results</h1>
          <p style="font-size:17px;color:#475569;margin-bottom:24px;">Point Table • Stage Schedule • Top Scorers • Certificates</p>
          <img src="${qr}" style="width:320px;height:320px;border:2px solid #cbd5e1;padding:14px;border-radius:20px;" />
          <div style="font-size:21px;font-weight:800;color:${accent};margin-top:22px;">${esc(origin)}</div>
        </div>
        <script>window.onload=function(){setTimeout(function(){window.print();},400);}<\/script>
      </body></html>
    `);
    w.document.close();
  };

  // 8. MOUNT DOCK & POWER BAR
  function mountUI() {
    initTheme();
    const darkOn = document.body.classList.contains('fest-dark');

    if (isPublic) {
      document.body.style.paddingBottom = '82px';
      const dock = document.createElement('div');
      dock.id = 'msPublicDock';
      dock.innerHTML = `
        <button class="ms-dock-btn primary" onclick="msOpenStudentModal()">🔍 Student Pass</button>
        <button class="ms-dock-btn green" onclick="msOpenPosterModal()">🎨 Share Poster</button>
        <button class="ms-dock-btn ms-theme-btn" onclick="msToggleDarkMode()">${darkOn ? '☀️ Light' : '🌙 Dark'}</button>
        <button id="msInstallBtn" class="ms-dock-btn" onclick="msInstallApp()" style="display:none;background:#f59e0b;color:#0f172a;">📲 Install App</button>
      `;
      document.body.appendChild(dock);

      loadLiveAnnouncement();
      setTimeout(() => window.msRenderStrictIndividualBoard(), 550);
      document.addEventListener('click', e => {
        const btn = e.target && e.target.closest('button');
        if (btn && /top scorer|ടോപ് സ്കോറേഴ്സ്|individual/i.test(btn.textContent || '')) {
          setTimeout(() => window.msRenderStrictIndividualBoard(), 120);
        }
      });

      const chestQ = new URLSearchParams(window.location.search).get('chest');
      if (chestQ) setTimeout(() => window.msOpenStudentModal(chestQ), 450);
    }

    if (isAdmin) {
      const bar = document.createElement('div');
      bar.id = 'msAdminPowerBar';
      bar.style.cssText = 'max-width:1280px;margin:12px auto 0;padding:0 16px;display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;font-family:system-ui,sans-serif;';
      bar.innerHTML = `
        <button type="button" onclick="msOpenAdminBroadcastModal()" style="padding:7px 13px;border:none;border-radius:10px;background:#dc2626;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">📢 Live Alert</button>
        <button id="msExcelExportBtn" type="button" onclick="msExportMasterExcel()" style="padding:7px 13px;border:none;border-radius:10px;background:#059669;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">📊 Master Excel Report</button>
        <button type="button" onclick="msOpenQRKitModal()" style="padding:7px 13px;border:none;border-radius:10px;background:#4f46e5;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">📱 Campus QR Kit</button>
        <button type="button" onclick="msOpenPosterModal()" style="padding:7px 13px;border:none;border-radius:10px;background:#7c3aed;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">🎨 Share Poster</button>
        <button type="button" class="ms-theme-btn" onclick="msToggleDarkMode()" style="padding:7px 13px;border:1px solid #cbd5e1;border-radius:10px;background:#0f172a;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">${darkOn ? '☀️ Light' : '🌙 Dark'}</button>
      `;

      const switcher = document.getElementById('festWingSwitcherBar');
      if (switcher && switcher.parentNode) {
        switcher.parentNode.insertBefore(bar, switcher.nextSibling);
      } else {
        document.body.insertBefore(bar, document.body.firstChild);
      }
    }
  }

  setupPWA();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountUI);
  } else {
    mountUI();
  }
})();