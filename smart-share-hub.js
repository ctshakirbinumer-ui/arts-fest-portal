// smart-share-hub.js - Universal Multi-Format Share & Live Student-Details Export Hub
// Upgrades:
// 1) Fixes 0/0/0 PDF & Excel downloads in Team Participants & Admin Student-Details views using LIVE registrations
// 2) Includes exact "Registered Programs" (codes + names) in ALL Student-Details PDF, Excel, Copy/Paste, Email & WhatsApp exports
// 3) Applies ONLY to student-details menus (Team Participants; Admin 5. Participants -> Directory, Status & Points, Compliance Monitor)
//    while preserving all other modules' native PDF/Excel exports and universal 3-format Email/WhatsApp sharing!
(function () {
  if (window.__sshModuleLoaded) return;
  window.__sshModuleLoaded = true;

  const path = window.location.pathname.toLowerCase();
  const isAdminPage = path.includes('admin');
  const isTeamPage = path.includes('team') && !isAdminPage;
  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const origFetch = window.fetch.bind(window);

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

  function getAdmNo(p) {
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
  }

  function getStudentClass(p) {
    if (!p) return '';
    return String(p.class_name || p.student_class || p.class || p.std || p.division || '').trim();
  }

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || 'Individual'
    ).trim() || 'Individual';
  }

  function isNonStageItem(item) {
    return /non[\s_-]*stage/i.test(String((item && item.stage_type) || ''));
  }

  function isCategoryOpenObj(cat) {
    if (!cat) return false;
    const nm = String(cat.name || '').trim().toLowerCase();
    const cd = String(cat.code || '').trim().toLowerCase();
    return /(general|kulliy+a|common|open\s*category)/i.test(nm) ||
           /^(gen|gn|kul|kl|kly|all|open)$/i.test(cd);
  }

  function isExcludedFromIndividualCount(item, catsById) {
    if (!item) return false;
    if (item.is_group === true) return true;
    const t = getItemType(item).trim().toLowerCase();
    if (/(group|team|general|kulliy+a|common|open)/i.test(t)) return true;
    const cat = catsById ? catsById[String(item.category_id)] : null;
    return isCategoryOpenObj(cat);
  }

  function positiveOrDefault(val, def) {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? n : def;
  }

  function getCatLimits(cat) {
    return {
      minStage: Math.max(0, Number(cat?.min_stage) || 0),
      maxStage: positiveOrDefault(cat?.max_stage, 5),
      minNonStage: Math.max(0, Number(cat?.min_non_stage) || 0),
      maxNonStage: positiveOrDefault(cat?.max_non_stage, 5),
      minSports: Math.max(0, Number(cat?.min_sports) || 0),
      maxSports: positiveOrDefault(cat?.max_sports, 3),
      maxTotal: Math.max(0, Number(cat?.max_total) || 0)
    };
  }

  function formatRegTs(reg) {
    const raw = reg && (reg.registered_at || reg.created_at || reg.inserted_at || reg.updated_at);
    if (!raw) return '—';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true
    });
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
  // 2. LIVE STUDENT & REGISTERED PROGRAMS DATA ENGINE (ADMIN & TEAM)
  // =========================================================
  function getSupaCreds() {
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    return { baseUrl, apiKey };
  }

  async function getAuthBearer() {
    const { apiKey } = getSupaCreds();
    try {
      if (typeof db !== 'undefined' && db && db.auth && typeof db.auth.getSession === 'function') {
        const { data } = await db.auth.getSession();
        if (data && data.session && data.session.access_token) return data.session.access_token;
      }
    } catch (_) {}
    return apiKey || '';
  }

  async function fetchAllRows(tableName, orderCol = null) {
    try {
      if (typeof db !== 'undefined' && db && typeof db.from === 'function') {
        const all = [];
        const pageSize = 1000;
        for (let from = 0; from < 10000; from += pageSize) {
          let q = db.from(tableName).select('*');
          if (orderCol) q = q.order(orderCol, { ascending: true });
          const { data, error } = await q.range(from, from + pageSize - 1);
          if (error) break;
          if (!Array.isArray(data) || data.length === 0) break;
          all.push(...data);
          if (data.length < pageSize) break;
        }
        if (all.length > 0) return all;
      }
    } catch (_) {}

    const { baseUrl, apiKey } = getSupaCreds();
    if (!baseUrl || !apiKey) return [];
    try {
      const token = await getAuthBearer();
      const orderQ = orderCol ? `&order=${encodeURIComponent(orderCol)}.asc` : '';
      const res = await origFetch(`${baseUrl}/rest/v1/${tableName}?select=*${orderQ}`, {
        headers: { apikey: apiKey, Authorization: 'Bearer ' + (token || apiKey) }
      });
      if (res.ok) {
        const j = await res.json();
        return Array.isArray(j) ? j : [];
      }
    } catch (_) {}
    return [];
  }

  async function callRpcRaw(fnName, params) {
    const { baseUrl, apiKey } = getSupaCreds();
    if (!baseUrl || !apiKey) throw new Error('Supabase not ready');
    const res = await origFetch(`${baseUrl}/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });
    if (!res.ok) throw new Error(`RPC ${fnName} HTTP ${res.status}`);
    return res.json();
  }

  function detectTeamPortalActiveTeam(teamsList) {
    if (!Array.isArray(teamsList) || !teamsList.length) return null;
    if (typeof window.fpDetectActiveTeam === 'function') {
      try {
        const hit = window.fpDetectActiveTeam(teamsList);
        if (hit) return hit;
      } catch (_) {}
    }
    const directId =
      window.__FP_ACTIVE_TEAM_ID ||
      sessionStorage.getItem('rac_active_team_id') ||
      sessionStorage.getItem('team_id') ||
      sessionStorage.getItem('active_team_id') ||
      localStorage.getItem('rac_active_team_id');
    if (directId) {
      const hit = teamsList.find(t => String(t.id) === String(directId));
      if (hit) return hit;
    }
    const bodyText = String((document.body && document.body.innerText) || '');
    const codeMatch = bodyText.match(/Code:\s*([A-Za-z0-9_-]{2,20})/i);
    if (codeMatch && codeMatch[1]) {
      const c = codeMatch[1].trim().toLowerCase();
      const hit = teamsList.find(t => String(t.code || '').trim().toLowerCase() === c);
      if (hit) return hit;
    }
    const tpMatch = bodyText.match(/([^\n]{2,40})\s*[—–-]\s*Team\s+Participants/i);
    if (tpMatch && tpMatch[1]) {
      const nm = tpMatch[1].trim().toLowerCase();
      const hit = teamsList.find(t => String(t.name || '').trim().toLowerCase() === nm);
      if (hit) return hit;
    }
    return null;
  }

  function extractTeamPin(team) {
    const t = team || {};
    const fromTeam = t.pin || t.team_pin || t.passcode || t.login_pin || t.password || '';
    if (String(fromTeam).trim()) return String(fromTeam).trim();
    try {
      return String(
        sessionStorage.getItem('tpr_team_pin') ||
        sessionStorage.getItem('team_pin') ||
        sessionStorage.getItem('rac_active_team_pin') ||
        ''
      ).trim();
    } catch (_) {
      return '';
    }
  }

  async function fetchLiveStudentDirectoryData() {
    const [festArr, teams, cats, allItems, parts] = await Promise.all([
      fetchAllRows('fest_settings'),
      fetchAllRows('teams', 'name'),
      fetchAllRows('categories', 'name'),
      fetchAllRows('items', 'name'),
      fetchAllRows('participants')
    ]);

    const activeTeam = isTeamPage ? detectTeamPortalActiveTeam(teams) : null;

    let rawRegs = [];
    if (isTeamPage && activeTeam) {
      const pin = extractTeamPin(activeTeam);
      const rpcParams = { p_team_id: String(activeTeam.id), p_pin: pin, p_wing: activeWing };
      try {
        const res = await callRpcRaw('team_get_registrations', rpcParams);
        if (Array.isArray(res)) rawRegs = res;
      } catch (_) {}
      if (!rawRegs.length) {
        try {
          const res = await callRpcRaw('team_get_all_registrations', rpcParams);
          if (Array.isArray(res)) rawRegs = res;
        } catch (_) {}
      }
      if (!rawRegs.length) {
        // Fallback via bridged fetch
        try {
          const { baseUrl, apiKey } = getSupaCreds();
          const r = await window.fetch(`${baseUrl}/rest/v1/registrations?select=*`, {
            headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey }
          });
          if (r.ok) {
            const j = await r.json();
            if (Array.isArray(j)) rawRegs = j;
          }
        } catch (_) {}
      }
    } else {
      rawRegs = await fetchAllRows('registrations');
    }

    const teamsById = {};
    teams.forEach(t => { teamsById[String(t.id)] = t; });
    const catsById = {};
    cats.forEach(c => { catsById[String(c.id)] = c; });

    const wingItemsById = {};
    allItems.forEach(it => {
      const w = String(it.wing || 'Arts').trim().toLowerCase();
      const match = isSports ? w === 'sports' : (w === '' || w === 'arts');
      if (match) wingItemsById[String(it.id)] = it;
    });

    const scopedParts = isTeamPage && activeTeam
      ? parts.filter(p => String(p.team_id) === String(activeTeam.id))
      : parts;

    const regsByPartId = {};
    rawRegs.forEach(r => {
      if (!r) return;
      const iId = r.item_id ?? r.program_id;
      if (!wingItemsById[String(iId)]) return;
      const pId = String(r.participant_id ?? r.student_id ?? '');
      if (!pId) return;
      if (!regsByPartId[pId]) regsByPartId[pId] = [];
      regsByPartId[pId].push(r);
    });

    const stuByAdm = {};
    const stuById = {};

    scopedParts.forEach(p => {
      const pid = String(p.id);
      const cat = catsById[String(p.category_id)] || null;
      const team = teamsById[String(p.team_id)] || null;
      const lim = getCatLimits(cat);
      const regs = regsByPartId[pid] || [];

      let stageCnt = 0;
      let nonStageCnt = 0;
      let sportsCnt = 0;
      let groupCnt = 0;
      const progEntries = [];

      regs.forEach(r => {
        const it = wingItemsById[String(r.item_id ?? r.program_id)];
        if (!it) return;
        const isGrp = isExcludedFromIndividualCount(it, catsById);
        if (isGrp) groupCnt++;
        else if (isSports) sportsCnt++;
        else if (isNonStageItem(it)) nonStageCnt++;
        else stageCnt++;
        progEntries.push({ reg: r, item: it, isGrp });
      });

      progEntries.sort((a, b) =>
        String(a.item.item_code || a.item.name).localeCompare(String(b.item.item_code || b.item.name))
      );

      const indTotal = isSports ? sportsCnt : (stageCnt + nonStageCnt);
      const stageMaxed = !isSports && stageCnt >= lim.maxStage;
      const nonStageMaxed = !isSports && nonStageCnt >= lim.maxNonStage;
      const sportsMaxed = isSports && sportsCnt >= lim.maxSports;
      const totalMaxed = lim.maxTotal > 0 && indTotal >= lim.maxTotal;

      const stageShort = !isSports && lim.minStage > 0 && stageCnt < lim.minStage;
      const nsShort = !isSports && lim.minNonStage > 0 && nonStageCnt < lim.minNonStage;
      const sportsShort = isSports && lim.minSports > 0 && sportsCnt < lim.minSports;

      const isLimitReached = isSports
        ? (sportsMaxed || totalMaxed)
        : ((stageMaxed && nonStageMaxed) || totalMaxed);

      let incomplete = false;
      if (isSports) incomplete = lim.minSports > 0 ? sportsShort : sportsCnt === 0;
      else incomplete = (lim.minStage > 0 || lim.minNonStage > 0) ? (stageShort || nsShort) : (indTotal === 0);

      const colorTier = incomplete ? 'red' : (isLimitReached ? 'black' : 'blue');

      let statusText = isLimitReached ? 'Limit Full' : 'Minimum Met';
      if (incomplete) {
        if (isSports) {
          statusText = sportsShort ? `Sports ${sportsCnt}/${lim.minSports} (Need ${lim.minSports - sportsCnt})` : 'Not Registered';
        } else if (stageShort && nsShort) {
          statusText = `Stage ${stageCnt}/${lim.minStage}, Non-Stage ${nonStageCnt}/${lim.minNonStage}`;
        } else if (stageShort) {
          statusText = `Stage Min Short (${stageCnt}/${lim.minStage})`;
        } else if (nsShort) {
          statusText = `Non-Stage Min Short (${nonStageCnt}/${lim.minNonStage})`;
        } else {
          statusText = 'Not Registered';
        }
      }

      const programLabels = progEntries.map(({ item, isGrp }) => {
        const code = item.item_code ? `[${item.item_code}] ` : '';
        const tag = isGrp ? ' (Grp)' : '';
        return `${code}${item.name}${tag}`;
      });

      const info = {
        p, cat, team, lim, progEntries,
        admNo: getAdmNo(p),
        name: String(p.name || '').trim(),
        catName: cat ? cat.name : '—',
        teamName: team ? team.name : '—',
        stuClass: getStudentClass(p) || '—',
        stageCnt, nonStageCnt, sportsCnt, groupCnt, indTotal,
        totalEntries: progEntries.length,
        stageShort, nsShort, sportsShort,
        isLimitReached, incomplete, colorTier, statusText,
        programsText: programLabels.length ? programLabels.join(', ') : '—'
      };

      stuById[pid] = info;
      const admKey = info.admNo.toLowerCase();
      if (admKey) {
        if (!stuByAdm[admKey]) stuByAdm[admKey] = [];
        stuByAdm[admKey].push(info);
      }
    });

    return {
      fest: (Array.isArray(festArr) && festArr[0]) || null,
      activeTeam,
      stuByAdm,
      stuById
    };
  }

  function resolveLiveStudent(liveData, admRaw, rowText) {
    const key = String(admRaw || '').trim().replace(/^#/, '').toLowerCase();
    if (!key) return null;
    const list = liveData.stuByAdm[key];
    if (!list || !list.length) return null;
    if (list.length === 1) return list[0];
    const upper = String(rowText || '').toUpperCase();
    return list.find(s =>
      upper.includes(s.name.toUpperCase()) &&
      (!s.team || upper.includes(s.teamName.toUpperCase()))
    ) || list[0];
  }

  // =========================================================
  // 3. DETECT STUDENT-DETAILS CONTAINERS ONLY (TEAM + ADMIN)
  // =========================================================
  function detectStudentDetailsContainer(btn) {
    if (!btn || btn.closest('#sshModalWrap')) return null;

    // Strictly exclude non-student-details views
    if (btn.closest('#rvhAdminRegRoot, #tprStudioRoot, #rvhOtherTeamsRoot, #section-judging-list, #section-all-teams-programs, #section-entered-results, #section-print-results, #section-search-hub')) {
      return null;
    }

    if (isAdminPage) {
      const statusSec = btn.closest('#section-participants-status');
      if (statusSec) {
        return {
          kind: 'admin_status',
          container: statusSec,
          title: `${getFestBrand().name} — ${activeWing} Participants Status & Points`
        };
      }
      const compHost = btn.closest('#amComplianceHost');
      if (compHost) {
        return {
          kind: 'admin_compliance',
          container: compHost,
          title: `${getFestBrand().name} — ${activeWing} Student Compliance & Registered Programs`
        };
      }
      const dirStudio = btn.closest('#phParticipantsStudio');
      if (dirStudio) {
        return {
          kind: 'admin_directory',
          container: dirStudio,
          title: `${getFestBrand().name} — ${activeWing} Participants Directory & Programs`
        };
      }
      const secParts = btn.closest('#section-participants');
      if (secParts) {
        const panel = btn.closest('div[id], section') || secParts;
        const tbl = panel.querySelector('table');
        if (tbl && tbl.offsetParent !== null) {
          const thTxt = Array.from(tbl.querySelectorAll('thead th')).map(th => cleanText(th.textContent).toUpperCase()).join(' ');
          if ((thTxt.includes('ADMISSION') || thTxt.includes('ADM')) && (thTxt.includes('STUDENT') || thTxt.includes('NAME')) && !thTxt.includes('PROGRAM & CATEGORY')) {
            return {
              kind: 'admin_participants',
              container: panel,
              title: `${getFestBrand().name} — ${activeWing} Participants Details & Programs`
            };
          }
        }
      }
      return null;
    }

    if (isTeamPage) {
      let cur = btn.parentElement;
      let steps = 0;
      while (cur && cur !== document.body && steps++ < 7) {
        if (/Team\s+Participants\s*\(\d+/i.test(cur.textContent || '')) {
          const tbl = cur.querySelector('table');
          if (tbl) {
            const thTxt = Array.from(tbl.querySelectorAll('thead th')).map(th => cleanText(th.textContent).toUpperCase()).join(' ');
            if ((thTxt.includes('ADMISSION') || thTxt.includes('ADM')) && (thTxt.includes('STUDENT') || thTxt.includes('NAME'))) {
              const hEl = Array.from(cur.querySelectorAll('h1, h2, h3, div')).find(el =>
                el.children.length <= 3 && /Team\s+Participants\s*\(\d+/i.test(cleanText(el.textContent))
              );
              const cleanHead = cleanText(hEl ? hEl.textContent : `${activeWing} Team Participants`)
                .replace(/^👥\s*/, '')
                .replace(/\s*\(\d+\s*\/\s*\d+\)\s*$/, '');
              return {
                kind: 'team_participants',
                container: cur,
                title: `${cleanHead} (${activeWing})`
              };
            }
          }
        }
        cur = cur.parentElement;
      }
    }

    return null;
  }

  async function buildLiveStudentDetailsDataset(ctx) {
    const liveData = await fetchLiveStudentDirectoryData();
    const tbl = ctx.container.querySelector('table');
    if (!tbl) return null;

    const ths = Array.from(tbl.querySelectorAll('thead th')).map(th => cleanText(th.textContent).toUpperCase());
    const admCol = ths.findIndex(t => t.includes('ADMISSION') || t.includes('ADM'));
    const pointsCol = ths.findIndex(t => t.includes('POINTS'));
    if (admCol < 0) return null;

    const matchedStudents = [];
    Array.from(tbl.querySelectorAll('tbody tr')).forEach(tr => {
      if (tr.offsetParent === null) return;
      if (getComputedStyle(tr).display === 'none') return;
      const tds = Array.from(tr.querySelectorAll('td'));
      if (tds.length <= admCol) return;

      const sInfo = resolveLiveStudent(liveData, tds[admCol].textContent, tr.textContent);
      if (!sInfo) return;

      const ptsVal = pointsCol >= 0 && tds[pointsCol] ? cleanText(tds[pointsCol].textContent) || '0' : '0';
      matchedStudents.push({ sInfo, ptsVal });
    });

    if (!matchedStudents.length) return null;

    const includeTeamCol = isAdminPage;
    const headers = isSports
      ? (includeTeamCol
          ? ['Sl', 'Adm No', 'Student Name', 'Team', 'Category', 'Class', 'Sports', 'Total', 'Pts', 'Registered Programs', 'Status']
          : ['Sl', 'Adm No', 'Student Name', 'Category', 'Class', 'Sports', 'Total', 'Pts', 'Registered Programs', 'Status'])
      : (includeTeamCol
          ? ['Sl', 'Adm No', 'Student Name', 'Team', 'Category', 'Class', 'Stage', 'Non-Stage', 'Total', 'Pts', 'Registered Programs', 'Status']
          : ['Sl', 'Adm No', 'Student Name', 'Category', 'Class', 'Stage', 'Non-Stage', 'Total', 'Pts', 'Registered Programs', 'Status']);

    const rows = [];
    const breakdownRows = [];
    let bSl = 0;

    matchedStudents.forEach(({ sInfo, ptsVal }, idx) => {
      const totLabel = sInfo.groupCnt > 0 ? `${sInfo.indTotal} (+${sInfo.groupCnt} Grp)` : String(sInfo.indTotal);
      const row = [String(idx + 1), `#${sInfo.admNo}`, sInfo.name];
      if (includeTeamCol) row.push(sInfo.teamName);
      row.push(sInfo.catName, sInfo.stuClass);
      if (isSports) {
        row.push(`${sInfo.sportsCnt}/${sInfo.lim.maxSports}`);
      } else {
        row.push(`${sInfo.stageCnt}/${sInfo.lim.maxStage}`, `${sInfo.nonStageCnt}/${sInfo.lim.maxNonStage}`);
      }
      row.push(totLabel, ptsVal, sInfo.programsText, sInfo.statusText);
      rows.push(row);

      sInfo.progEntries.forEach(({ reg, item, isGrp }) => {
        bSl++;
        breakdownRows.push([
          String(bSl),
          `#${sInfo.admNo}`,
          sInfo.name,
          sInfo.teamName,
          sInfo.catName,
          item.item_code || '',
          item.name,
          item.stage_type || 'Stage',
          isGrp ? `${getItemType(item)} (Grp)` : getItemType(item),
          reg.item_title || '',
          formatRegTs(reg)
        ]);
      });
    });

    const belowMinCnt = matchedStudents.filter(x => x.sInfo.colorTier === 'red').length;
    const minMetCnt = matchedStudents.filter(x => x.sInfo.colorTier === 'blue').length;
    const limitFullCnt = matchedStudents.filter(x => x.sInfo.colorTier === 'black').length;
    const totalEntriesCnt = breakdownRows.length;

    const sheets = [{ name: 'Student_Details', headers, rows }];
    if (breakdownRows.length > 0) {
      sheets.push({
        name: 'Program_Breakdown',
        headers: ['Sl', 'Adm No', 'Student Name', 'Team', 'Category', 'Program Code', 'Program Name', 'Stage / Non-Stage', 'Type', 'Song / Topic', 'Registered Date & Time'],
        rows: breakdownRows
      });
    }

    return {
      isStudentDetails: true,
      fest: liveData.fest,
      activeTeam: liveData.activeTeam,
      matchedStudents,
      counts: { total: matchedStudents.length, belowMinCnt, minMetCnt, limitFullCnt, totalEntriesCnt },
      title: ctx.title,
      subtitle: `${matchedStudents.length} Students • ${totalEntriesCnt} Program Entries • Min Met: ${minMetCnt} • Limit Full: ${limitFullCnt} • Below Min: ${belowMinCnt}`,
      defaultOrientation: 'landscape',
      sheets
    };
  }

  // Branded Print / Save PDF for direct "📄 PDF" click on Student-Details menus
  function openBrandedStudentDetailsPDF(dataset) {
    const brand = getFestBrand();
    const f = dataset.fest || {};
    const logo = brand.logo || (isSports ? (f.sports_logo || '') : (f.arts_logo || ''));
    const venueLine = [brand.venue || f.venue || '', brand.year || f.year || ''].filter(Boolean).join(' • ');
    const accent = isSports ? '#065f46' : '#312e81';
    const includeTeam = isAdminPage;

    const w = window.open('', '_blank');
    if (!w) {
      notify('Please allow pop-ups to print / save PDF.', true);
      return;
    }

    w.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>${esc(dataset.title)}</title>
        <style>
          @page { size: A4 landscape; margin: 10mm; }
          body { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; color: #0f172a; margin: 0; }
          .hdr { text-align: center; border-bottom: 2.5px solid ${accent}; padding-bottom: 9px; margin-bottom: 12px; }
          .hdr img { height: 50px; max-width: 140px; object-fit: contain; margin: 0 auto 5px; display: block; }
          .hdr h1 { margin: 0; font-size: 18px; color: ${accent}; text-transform: uppercase; letter-spacing: 0.02em; }
          .hdr .venue { font-size: 10.5px; color: #475569; margin-top: 2px; font-weight: 700; }
          .hdr .pill {
            display: inline-block; margin-top: 6px; padding: 4px 16px; border-radius: 999px;
            background: ${accent}; color: #ffffff; font-size: 11.5px; font-weight: 800;
          }
          .hdr .meta { font-size: 10px; color: #475569; margin-top: 5px; font-weight: 600; }
          table { width: 100%; border-collapse: collapse; font-size: 9.8px; }
          th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: left; vertical-align: top; }
          th { background: #f1f5f9; font-size: 8.8px; text-transform: uppercase; color: #1e293b; }
          td.num, th.num { text-align: center; white-space: nowrap; }
          tr.tier-blue td { background: #eff6ff; color: #1d4ed8; }
          tr.tier-black td { background: #f1f5f9; color: #000000; }
          tr.tier-red td { background: #fef2f2; color: #b91c1c; }
          .progs { font-size: 9.2px; line-height: 1.38; font-weight: 600; }
          .st { font-weight: 800; white-space: nowrap; }
        </style>
      </head>
      <body>
        <div class="hdr">
          ${logo ? `<img src="${esc(logo)}" alt="Logo" />` : ''}
          <h1>${esc(brand.name)}</h1>
          ${venueLine ? `<div class="venue">${esc(venueLine)}</div>` : ''}
          <div class="pill">${esc(dataset.title)} • ${dataset.counts.total} Students</div>
          <div class="meta">
            Total Entries: ${dataset.counts.totalEntriesCnt} • 🔵 Min Met: ${dataset.counts.minMetCnt} • ⚫ Limit Full: ${dataset.counts.limitFullCnt} • 🔴 Below Min: ${dataset.counts.belowMinCnt} • Printed: ${new Date().toLocaleString('en-IN')}
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th class="num" style="width:4%;">#</th>
              <th style="width:6%;">Adm No</th>
              <th style="width:13%;">Name</th>
              ${includeTeam ? '<th style="width:10%;">Team</th>' : ''}
              <th style="width:8%;">Category</th>
              <th class="num" style="width:5%;">Class</th>
              <th class="num" style="width:10%;">${isSports ? 'Sports / Tot' : 'Stg / NS / Tot'}</th>
              <th class="num" style="width:4%;">Pts</th>
              <th style="width:${includeTeam ? '27%' : '37%'};">Registered Programs</th>
              <th style="width:13%;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${dataset.matchedStudents.map(({ sInfo, ptsVal }, idx) => {
              const rowCls = sInfo.colorTier === 'black' ? 'tier-black' : (sInfo.colorTier === 'blue' ? 'tier-blue' : 'tier-red');
              const cntStr = isSports
                ? `${sInfo.sportsCnt}/${sInfo.lim.maxSports} • Tot ${sInfo.indTotal}${sInfo.groupCnt > 0 ? ' (+' + sInfo.groupCnt + ' Grp)' : ''}`
                : `${sInfo.stageCnt}/${sInfo.lim.maxStage} • ${sInfo.nonStageCnt}/${sInfo.lim.maxNonStage} • ${sInfo.indTotal}${sInfo.groupCnt > 0 ? ' (+' + sInfo.groupCnt + 'G)' : ''}`;
              return `
                <tr class="${rowCls}">
                  <td class="num">${idx + 1}</td>
                  <td><strong>#${esc(sInfo.admNo)}</strong></td>
                  <td><strong>${esc(sInfo.name)}</strong></td>
                  ${includeTeam ? `<td><strong>${esc(sInfo.teamName)}</strong></td>` : ''}
                  <td>${esc(sInfo.catName)}</td>
                  <td class="num">${esc(sInfo.stuClass)}</td>
                  <td class="num"><strong>${esc(cntStr)}</strong></td>
                  <td class="num"><strong>${esc(ptsVal)}</strong></td>
                  <td class="progs">${esc(sInfo.programsText)}</td>
                  <td class="st">${esc(sInfo.statusText)}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
        <script>window.onload=function(){setTimeout(function(){window.print();},350);}<\/script>
      </body>
      </html>
    `);
    w.document.close();
  }

  // =========================================================
  // 4. STYLES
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
        html body button.ssh-inj-btn.copy[type="button"] {
          border: 1.5px solid #c7d2fe !important;
          background-color: #eef2ff !important;
          color: #3730a3 !important;
          -webkit-text-fill-color: #3730a3 !important;
        }
        html body button.ssh-inj-btn.pdf[type="button"] {
          background-color: #e11d48 !important;
          background-image: linear-gradient(135deg, #e11d48, #be123c) !important;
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

        .ssh-fmt-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 9px;
        }
        @media (max-width: 520px) { .ssh-fmt-grid { grid-template-columns: 1fr; } }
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
        .ssh-status-note.ok { display: block; background: #dcfce7; color: #166534; border: 1px solid #86efac; }
        .ssh-status-note.err { display: block; background: #fee2e2; color: #b91c1c; border: 1px solid #fca5a5; }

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
        html body button.ssh-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 5. UNIVERSAL DATA EXTRACTORS (NON-STUDENT & TEAM PROG REG)
  // =========================================================
  function extractCleanCellValue(td) {
    if (!td) return '';
    const sel = td.querySelector('select');
    if (sel) {
      const opt = sel.options[sel.selectedIndex];
      return cleanText(opt ? opt.textContent : sel.value);
    }
    const inp = td.querySelector('input[type="text"], input[type="number"]');
    if (inp) return cleanText(inp.value);

    const clone = td.cloneNode(true);
    clone.querySelectorAll('script, style, input[type="checkbox"], button').forEach(el => {
      if (/link|xlink|prog-link|stu-link/i.test(String(el.className || ''))) return;
      el.remove();
    });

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
      if (isActionOrPick) skipColIndices.add(idx);
      else headers.push(txt);
    });
    if (!headers.length) return null;

    const rows = [];
    Array.from(table.querySelectorAll('tbody tr')).forEach(tr => {
      if (tr.offsetParent === null || getComputedStyle(tr).display === 'none') return;
      const rowChk = tr.querySelector('input[type="checkbox"]');
      if (rowChk && !rowChk.checked) return;
      const tds = Array.from(tr.querySelectorAll('td'));
      if (tds.length === 1 && tds[0].colSpan > 1) return;

      const rowArr = [];
      if (tds.length < rawThs.length && rows.length > 0) {
        const offset = rawThs.length - tds.length;
        const prevRow = rows[rows.length - 1];
        let pIdx = 0;
        for (let c = 0; c < rawThs.length; c++) {
          if (skipColIndices.has(c)) continue;
          rowArr.push(c < offset ? (prevRow[pIdx] || '') : extractCleanCellValue(tds[c - offset]));
          pIdx++;
        }
      } else {
        tds.forEach((td, idx) => {
          if (!skipColIndices.has(idx)) rowArr.push(extractCleanCellValue(td));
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
    const progsByAdm = {};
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
      const progTag = code ? `[${code}] ${progName}` : progName;

      filledSlots.forEach((slot, idx) => {
        sl++;
        const nameLine = cleanText(slot.querySelector('.tpr-slot-row > div > div:first-child')?.textContent || '');
        const topicInp = slot.querySelector('[data-tpr-topic-inp]');
        const topic = topicInp ? cleanText(topicInp.value) : '';
        progRows.push([String(sl), code, progName, cat, type, stage, String(idx + 1), nameLine, topic]);

        const m = nameLine.match(/#([A-Za-z0-9_-]+)/);
        if (m) {
          const k = m[1].toLowerCase();
          if (!progsByAdm[k]) progsByAdm[k] = [];
          progsByAdm[k].push(progTag);
        }
      });
    });

    const stuHeaders = ['Sl', 'Adm No', 'Student Name', 'Section', 'Counts', 'Registered Programs'];
    const stuRows = [];
    Array.from(root.querySelectorAll('.tpr-stu-card')).forEach((card, idx) => {
      const topTxt = cleanText(card.querySelector('.tpr-stu-top > div')?.textContent || '');
      const m = topTxt.match(/#([^\s]+)\s+(.+)/);
      const adm = m ? `#${m[1]}` : '';
      const admKey = m ? m[1].toLowerCase() : '';
      const name = m ? m[2] : topTxt;
      const sec = cleanText(card.querySelector('.tpr-stu-top .tpr-badge')?.textContent || '');
      const pills = Array.from(card.querySelectorAll('.tpr-cnt-pill')).map(p => cleanText(p.textContent)).join(' | ');
      const regProgs = (progsByAdm[admKey] || []).join(', ') || '—';
      stuRows.push([String(idx + 1), adm, name, sec, pills, regProgs]);
    });

    const sheets = [{ name: 'Program_Wise_List', headers: progHeaders, rows: progRows }];
    if (stuRows.length) sheets.push({ name: 'Student_Summary', headers: stuHeaders, rows: stuRows });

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
                String(sl), code, progName, cat, status, dt,
                extractCleanCellValue(tds[0]), extractCleanCellValue(tds[1]),
                extractCleanCellValue(tds[2]), extractCleanCellValue(tds[3])
              ]);
            }
          });
        }
      });
      return { title, subtitle: sub || `${rows.length} Result Entries`, defaultOrientation: 'landscape', sheets: [{ name: 'Results_List', headers, rows }] };
    }
    return extractFromHtmlTable(sec.querySelector('table.pr-table'), title, sub);
  }

  function extractSearchHubData(sec) {
    const brand = getFestBrand();
    const sheets = [];
    [
      { id: 'shCardCandidate', sheetName: 'Candidate_Search' },
      { id: 'shCardProgram', sheetName: 'Program_Search' },
      { id: 'shCardTeam', sheetName: 'Team_Search' }
    ].forEach(({ id, sheetName }) => {
      const card = sec.querySelector(`#${id}`);
      if (!card || card.offsetParent === null) return;
      const tbl = card.querySelector('table');
      if (!tbl) return;
      const heading = cleanText(card.querySelector('.sh-card-title')?.textContent || sheetName);
      const infoText = Array.from(card.querySelectorAll('.sh-info-box .sh-kv, .sh-info-box .sh-metric'))
        .map(el => cleanText(el.textContent)).filter(Boolean).slice(0, 6).join(' | ');
      const extracted = extractFromHtmlTable(tbl, heading, infoText);
      if (extracted && extracted.sheets[0] && extracted.sheets[0].rows.length > 0) {
        sheets.push({ name: sheetName, headers: extracted.sheets[0].headers, rows: extracted.sheets[0].rows, summaryLine: infoText });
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

  function extractGenericContextForButton(btn) {
    const tprRoot = btn.closest('#tprStudioRoot');
    if (tprRoot) return extractTeamProgramRegData(tprRoot);
    const printSec = btn.closest('#section-print-results');
    if (printSec) return extractPrintHubData(printSec);
    const searchSec = btn.closest('#section-search-hub');
    if (searchSec) return extractSearchHubData(searchSec);

    const container =
      btn.closest('#rvhAdminRegRoot, #arafAllTeamsRoot, #section-entered-results, section, .ph-panel, .er-panel, .card, main') ||
      document.body;

    const titleEl = container.querySelector('h1, h2, h3, .ph-title, .er-title, .araf-title, .rvh-title');
    const title = cleanText(titleEl ? titleEl.textContent : `${getFestBrand().name} — ${activeWing} Report`);
    const subEl = container.querySelector('.ph-sub, .er-sub, .araf-sub, .rvh-sub, p');
    const subtitle = cleanText(subEl ? subEl.textContent : '').slice(0, 140);

    const visibleTables = Array.from(container.querySelectorAll('table')).filter(t => t.offsetParent !== null);
    const bestTable = visibleTables.sort((a, b) =>
      b.querySelectorAll('tbody tr').length - a.querySelectorAll('tbody tr').length
    )[0];

    return bestTable ? extractFromHtmlTable(bestTable, title, subtitle) : null;
  }

  // =========================================================
  // 6. FORMAT GENERATORS (COPY TEXT, REAL PDF FILE, REAL EXCEL FILE)
  // =========================================================
  function buildFormattedShareText(dataset, forWhatsApp = true) {
    const brand = getFestBrand();
    const b = s => (forWhatsApp ? `*${s}*` : s);

    // Rich dedicated Student-Details format (clearly shows Registered Programs per student!)
    if (dataset.isStudentDetails && Array.isArray(dataset.matchedStudents)) {
      const lines = [
        `📋 ${b(dataset.title || `${brand.name} — ${activeWing} Student Details`)}`,
        dataset.subtitle || '',
        `Generated: ${new Date().toLocaleString('en-IN')}`,
        '────────────────────'
      ].filter(Boolean);

      dataset.matchedStudents.slice(0, 120).forEach(({ sInfo, ptsVal }, idx) => {
        const meta = [
          isAdminPage ? sInfo.teamName : '',
          sInfo.catName,
          sInfo.stuClass !== '—' ? `Class ${sInfo.stuClass}` : ''
        ].filter(Boolean).join(' • ');

        const cntStr = isSports
          ? `Sports: ${sInfo.sportsCnt}/${sInfo.lim.maxSports} | Tot: ${sInfo.indTotal}${sInfo.groupCnt > 0 ? ` (+${sInfo.groupCnt} Grp)` : ''}`
          : `Stg: ${sInfo.stageCnt}/${sInfo.lim.maxStage} | NS: ${sInfo.nonStageCnt}/${sInfo.lim.maxNonStage} | Tot: ${sInfo.indTotal}${sInfo.groupCnt > 0 ? ` (+${sInfo.groupCnt} Grp)` : ''}`;

        lines.push(`${idx + 1}. ${b(`#${sInfo.admNo} ${sInfo.name}`)} (${meta})`);
        lines.push(`   ${cntStr} | Pts: ${ptsVal} | ${sInfo.statusText}`);
        lines.push(`   Programs (${sInfo.totalEntries}): ${sInfo.programsText}`);
      });

      if (dataset.matchedStudents.length > 120) {
        lines.push('');
        lines.push(`...and ${dataset.matchedStudents.length - 120} more students (Use PDF or Excel for complete list).`);
      }
      return lines.join('\n');
    }

    const mainSheet = dataset.sheets[0];
    const lines = [
      `📋 ${b(dataset.title || `${brand.name} — ${activeWing} Report`)}`,
      dataset.subtitle || '',
      `Generated: ${new Date().toLocaleString('en-IN')}`,
      '────────────────────'
    ].filter(Boolean);

    if (mainSheet && mainSheet.rows.length > 0) {
      const headers = mainSheet.headers;
      mainSheet.rows.slice(0, 80).forEach((row, idx) => {
        const parts = [];
        row.forEach((val, cIdx) => {
          const v = cleanText(val);
          if (!v || v === '-' || v === '—') return;
          const h = headers[cIdx] || '';
          if (/^sl$/i.test(h)) return;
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
      dataset.subtitle || '',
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

    // For student-details PDF attachments, export Sheet 1 (with full Registered Programs column) cleanly
    const sheetsToPrint = dataset.isStudentDetails ? [dataset.sheets[0]] : dataset.sheets;

    sheetsToPrint.forEach((sheet, sIdx) => {
      if (sIdx > 0) doc.addPage();

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(accent[0], accent[1], accent[2]);
      doc.text(pdfSafe(dataset.title || `${brand.name} - ${activeWing} Report`), pageW / 2, 13, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(71, 85, 105);
      const metaLine = [
        sheet.summaryLine || dataset.subtitle,
        `Rows: ${sheet.rows.length}`,
        `Date: ${new Date().toLocaleString('en-IN')}`
      ].filter(Boolean).join('  |  ');
      doc.text(pdfSafe(metaLine), pageW / 2, 19, { align: 'center' });

      if (sheetsToPrint.length > 1) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(15, 23, 42);
        doc.text(pdfSafe(sheet.name.replace(/_/g, ' ')), 12, 25);
      }

      const head = [sheet.headers.map(pdfSafe)];
      const body = sheet.rows.map(r => r.map(pdfSafe));

      // Give Registered Programs generous wrapping width so program lists look crisp!
      const colStyles = {};
      const progColIdx = sheet.headers.findIndex(h => /registered\s+programs/i.test(h));
      if (progColIdx >= 0) {
        colStyles[progColIdx] = { cellWidth: orientation === 'landscape' ? 80 : 52 };
      }

      doc.autoTable({
        startY: sheetsToPrint.length > 1 ? 28 : 23,
        head,
        body,
        theme: 'grid',
        margin: { left: 9, right: 9, bottom: 11 },
        styles: {
          font: 'helvetica',
          fontSize: sheet.headers.length >= 10 ? 7.2 : 8.2,
          cellPadding: 2,
          overflow: 'linebreak',
          textColor: [15, 23, 42]
        },
        headStyles: {
          fillColor: accent,
          textColor: [255, 255, 255],
          fontStyle: 'bold'
        },
        columnStyles: colStyles,
        didParseCell: data => {
          if (dataset.isStudentDetails && data.section === 'body' && dataset.matchedStudents[data.row.index]) {
            const tier = dataset.matchedStudents[data.row.index].sInfo.colorTier;
            if (tier === 'blue') {
              data.cell.styles.fillColor = [239, 246, 255];
              data.cell.styles.textColor = [29, 78, 216];
            } else if (tier === 'black') {
              data.cell.styles.fillColor = [241, 245, 249];
              data.cell.styles.textColor = [0, 0, 0];
            } else {
              data.cell.styles.fillColor = [254, 242, 242];
              data.cell.styles.textColor = [185, 28, 28];
            }
          }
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
      ws['!cols'] = sheet.headers.map((h, cIdx) => {
        if (/registered\s+programs/i.test(String(h || ''))) return { wch: 52 };
        const maxLen = Math.max(
          String(h || '').length,
          ...sheet.rows.slice(0, 80).map(r => String(r[cIdx] || '').length)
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
      window.open(`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(sub)}&body=${encodeURIComponent(text)}`, '_blank');
      return;
    }
    const to = String(opts.to || '').trim();
    const sub = String(opts.subject || '').trim();
    window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(sub)}&body=${encodeURIComponent(text)}`;
  }

  // =========================================================
  // 7. UNIFIED 3-FORMAT SHARE MODAL (COPY / PDF / EXCEL)
  // =========================================================
  function openUniversalShareModal(channel, dataset) {
    document.getElementById('sshModalWrap')?.remove();
    injectStyles();

    const isWa = channel === 'whatsapp';
    let activeFormat = 'text';
    let pdfOrientation = dataset.defaultOrientation || 'landscape';

    const mainRowsCount = dataset.sheets[0] ? dataset.sheets[0].rows.length : 0;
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
                ${esc(dataset.title)} • ${mainRowsCount} row${mainRowsCount !== 1 ? 's' : ''}${dataset.isStudentDetails ? ' (Includes Registered Programs)' : ''}
              </div>
            </div>
            <button type="button" id="sshCloseX"
              style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:900;cursor:pointer;">✕</button>
          </div>

          <div class="ssh-body">
            <div>
              <div style="font-size:11px;font-weight:900;text-transform:uppercase;letter-spacing:0.04em;opacity:0.68;margin-bottom:7px;">
                Choose Share Format:
              </div>
              <div class="ssh-fmt-grid">
                <button type="button" class="ssh-fmt-card ${activeFormat === 'text' ? 'active' : ''}" data-ssh-fmt="text">
                  <span style="font-size:22px;line-height:1;">📋</span>
                  <div>
                    <div style="font-weight:900;font-size:12.5px;">Copy / Paste</div>
                    <div style="font-size:10.5px;opacity:0.74;">With Program List</div>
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
                        ${mainRowsCount} rows • Clean print-ready PDF${dataset.isStudentDetails ? ' with Registered Programs' : ''}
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

        triggerBlobDownload(built.blob, built.fileName);
        setNote(`✅ Downloaded "${built.fileName}"! Attach it in the ${targetChannel === 'whatsapp' ? 'WhatsApp' : (targetChannel === 'gmail' ? 'Gmail' : 'Email')} window now.`);
        setTimeout(() => {
          openChannelUrl(targetChannel, { phone: rec.phone, to: rec.to, subject: rec.subject, text: cover });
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
        btn.onclick = () => { activeFormat = btn.dataset.sshFmt; renderModalContent(); };
      });
      document.getElementById('sshPdfOrient')?.addEventListener('change', e => { pdfOrientation = e.target.value; });

      const doCopy = () => {
        const txt = document.getElementById('sshBodyTxt')?.value || initialText;
        navigator.clipboard?.writeText(txt);
        setNote('✅ Formatted text copied to clipboard!');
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
        } finally { b.disabled = false; }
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
        } finally { b.disabled = false; }
      });

      document.getElementById('sshPrimarySendBtn')?.addEventListener('click', () => {
        const target = isWa ? 'whatsapp' : 'email';
        if (activeFormat === 'text') {
          const rec = readRecipientInputs();
          openChannelUrl(target, { phone: rec.phone, to: rec.to, subject: rec.subject, text: document.getElementById('sshBodyTxt')?.value || initialText });
        } else {
          handleFileShare(target, activeFormat);
        }
      });

      document.getElementById('sshGmailSendBtn')?.addEventListener('click', () => {
        if (activeFormat === 'text') {
          const rec = readRecipientInputs();
          openChannelUrl('gmail', { to: rec.to, subject: rec.subject, text: document.getElementById('sshBodyTxt')?.value || initialText });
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
  // 8. AUTO-INJECT MISSING COPY / EMAIL / WHATSAPP / EXPORT BUTTONS
  // =========================================================
  function makeInjBtn(id, cls, text) {
    const b = document.createElement('button');
    if (id) b.id = id;
    b.type = 'button';
    b.className = `ssh-inj-btn ${cls}`;
    b.textContent = text;
    return b;
  }

  function ensureShareButtonsBesideToolbars() {
    // 1. Admin -> 10. Entered Results
    const erXls = document.getElementById('erExpXlsBtn');
    if (erXls && erXls.parentElement && !document.getElementById('sshErEmailBtn')) {
      erXls.insertAdjacentElement('afterend', makeInjBtn('sshErWaBtn', 'wa', '💬 WhatsApp'));
      erXls.insertAdjacentElement('afterend', makeInjBtn('sshErEmailBtn', 'email', '📧 Email'));
    }

    // 2. Admin -> 5. Participants Directory (#phDirXlsBtn) -> add Copy + Email + WhatsApp
    const dirXls = document.getElementById('phDirXlsBtn');
    if (dirXls && dirXls.parentElement && !document.getElementById('sshDirEmailBtn')) {
      dirXls.insertAdjacentElement('afterend', makeInjBtn('sshDirWaBtn', 'wa', '💬 WhatsApp'));
      dirXls.insertAdjacentElement('afterend', makeInjBtn('sshDirEmailBtn', 'email', '📧 Email'));
      dirXls.insertAdjacentElement('afterend', makeInjBtn('sshDirCopyBtn', 'copy', '📋 Copy'));
    }

    // 3. Admin -> 5. Participants -> Compliance Monitor (#amComplianceHost) -> add Copy, PDF, Excel, Email, WhatsApp
    const compHost = document.getElementById('amComplianceHost');
    if (compHost && compHost.offsetParent !== null && !document.getElementById('sshCompPdfBtn')) {
      const syncBtn = Array.from(compHost.querySelectorAll('button')).find(b => /Sync\s+Counts/i.test(cleanText(b.textContent)));
      if (syncBtn && syncBtn.parentElement) {
        const bar = syncBtn.parentElement;
        bar.insertBefore(makeInjBtn('sshCompCopyBtn', 'copy', '📋 Copy'), bar.firstChild);
        bar.insertBefore(makeInjBtn('sshCompPdfBtn', 'pdf', '📄 PDF'), bar.firstChild.nextSibling);
        bar.insertBefore(makeInjBtn('sshCompXlsBtn', 'excel', '📊 Excel'), bar.children[2] || null);
        bar.insertBefore(makeInjBtn('sshCompEmailBtn', 'email', '📧 Email'), bar.children[3] || null);
        bar.insertBefore(makeInjBtn('sshCompWaBtn', 'wa', '💬 WhatsApp'), bar.children[4] || null);
      }
    }

    // 4. Admin -> 13. Search Hub (#shPrintBtn)
    const shPrint = document.getElementById('shPrintBtn');
    if (shPrint && shPrint.parentElement && !document.getElementById('sshShEmailBtn')) {
      const xls = makeInjBtn('sshShXlsBtn', 'excel', '📊 Excel');
      xls.onclick = async () => {
        const data = extractGenericContextForButton(xls);
        if (!data || !data.sheets.some(s => s.rows.length > 0)) {
          notify('Select a Candidate, Program, or Team first to export Excel.', true);
          return;
        }
        try {
          const { blob, fileName } = await buildRealExcelFile(data);
          triggerBlobDownload(blob, fileName);
          notify('✅ Excel downloaded!');
        } catch (err) { notify('Excel error: ' + err.message, true); }
      };
      shPrint.insertAdjacentElement('afterend', makeInjBtn('sshShWaBtn', 'wa', '💬 WhatsApp'));
      shPrint.insertAdjacentElement('afterend', makeInjBtn('sshShEmailBtn', 'email', '📧 Email'));
      shPrint.insertAdjacentElement('afterend', xls);
    }

    // 5. Add "📋 Copy" button on Team Participants & Admin Status & Points toolbars (beside PDF/Excel/Email/WhatsApp)
    const pdfBtns = Array.from(document.querySelectorAll('button')).filter(b =>
      b.offsetParent !== null &&
      !b.closest('#sshModalWrap') &&
      /^(📄\s*)?PDF(\s*\(\d+\))?$/i.test(cleanText(b.textContent))
    );
    pdfBtns.forEach(pb => {
      const bar = pb.parentElement;
      if (!bar || bar.dataset.sshCopyAdded === '1') return;
      const studentCtx = detectStudentDetailsContainer(pb);
      if (!studentCtx) return;
      const hasCopy = Array.from(bar.querySelectorAll('button')).some(b => /\bCopy\b/i.test(b.textContent || ''));
      if (!hasCopy) {
        bar.dataset.sshCopyAdded = '1';
        pb.insertAdjacentElement('beforebegin', makeInjBtn('', 'copy', '📋 Copy'));
      }
    });

    // 6. Generic toolbar check: add Email & WhatsApp beside PDF+Excel toolbars where missing
    const xlsButtons = Array.from(document.querySelectorAll('button')).filter(b =>
      b.offsetParent !== null &&
      !b.closest('#sshModalWrap') &&
      /^(📊\s*)?Excel(\s*\(\d+\))?$/i.test(cleanText(b.textContent))
    );
    xlsButtons.forEach(xb => {
      const bar = xb.parentElement;
      if (!bar || bar.dataset.sshBarChecked === '1') return;
      const siblings = Array.from(bar.querySelectorAll('button'));
      const hasPdf = siblings.some(b => /PDF/i.test(b.textContent || ''));
      const hasEmail = siblings.some(b => /\bEmail\b/i.test(b.textContent || ''));
      const hasWa = siblings.some(b => /WhatsApp/i.test(b.textContent || ''));
      if (hasPdf && !hasEmail && !hasWa) {
        bar.dataset.sshBarChecked = '1';
        xb.insertAdjacentElement('afterend', makeInjBtn('', 'wa', '💬 WhatsApp'));
        xb.insertAdjacentElement('afterend', makeInjBtn('', 'email', '📧 Email'));
      }
    });
  }

  // =========================================================
  // 9. GLOBAL CAPTURE INTERCEPTOR
  //    - Student-Details Menus: Intercepts PDF, Excel, Copy, Email & WhatsApp with LIVE Registered Programs!
  //    - All Other Menus: Intercepts Email & WhatsApp (3-Format Share Modal), leaves native PDF/Excel untouched!
  // =========================================================
  function classifyToolbarAction(btn) {
    if (!btn || btn.disabled) return null;
    if (btn.closest('#sshModalWrap')) return null;
    if (btn.closest('aside, nav, [id*="sidebar" i], [class*="sidebar" i]')) return null;

    const id = String(btn.id || '');
    const txt = cleanText(btn.textContent);
    if (/Poster|Certificate|Sign\s*In|Login|Send\s*Test|Open\s*WhatsApp|Open\s*Email|Download\s*\/\s*Print/i.test(txt)) return null;

    if (/EmailBtn$/i.test(id) || /^(📧\s*|✉️\s*|📨\s*)?(Share\s+via\s+)?Email(\s*\(\d+\))?$/i.test(txt)) return 'email';
    if (/WaBtn$/i.test(id) || /^(💬\s*|📱\s*)?(Share\s+via\s+|Share\s+on\s+)?WhatsApp(\s*\(\d+\))?$/i.test(txt)) return 'whatsapp';
    if (/PdfBtn$/i.test(id) || /^(📄\s*)?PDF(\s*\(\d+\))?$/i.test(txt)) return 'pdf';
    if (/XlsBtn$/i.test(id) || /^(📊\s*)?Excel(\s*\(\d+\))?$/i.test(txt)) return 'excel';
    if (/CopyBtn$/i.test(id) || /^(📋\s*)?Copy(\s*\/\s*Paste|\s*List)?$/i.test(txt)) return 'copy';
    return null;
  }

  function installGlobalShareInterceptor() {
    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      const action = classifyToolbarAction(btn);
      if (!action) return;

      const studentCtx = detectStudentDetailsContainer(btn);

      // CASE A: Student-Details Menu (Team Participants OR Admin 5. Participants Directory / Status / Compliance)
      // Intercepts ALL 5 actions (PDF, Excel, Copy, Email, WhatsApp) with LIVE counts + Registered Programs!
      if (studentCtx) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        (async () => {
          const origLabel = btn.textContent;
          btn.disabled = true;
          btn.textContent = '⏳ Loading...';
          try {
            const dataset = await buildLiveStudentDetailsDataset(studentCtx);
            if (!dataset || !dataset.matchedStudents.length) {
              notify('No students found in the current view.', true);
              return;
            }
            if (action === 'pdf') {
              openBrandedStudentDetailsPDF(dataset);
            } else if (action === 'excel') {
              const { blob, fileName } = await buildRealExcelFile(dataset);
              triggerBlobDownload(blob, fileName);
              notify(`✅ Excel downloaded (${dataset.counts.total} students with Registered Programs)!`);
            } else if (action === 'copy') {
              const txt = buildFormattedShareText(dataset, false);
              await navigator.clipboard?.writeText(txt);
              notify(`✅ Copied ${dataset.counts.total} students with Registered Programs!`);
            } else {
              openUniversalShareModal(action, dataset);
            }
          } catch (err) {
            notify('Export error: ' + (err.message || err), true);
          } finally {
            btn.disabled = false;
            btn.textContent = origLabel;
          }
        })();
        return;
      }

      // CASE B: All Other Menus -> Intercept ONLY Email & WhatsApp (leave native PDF/Excel untouched!)
      if (action !== 'email' && action !== 'whatsapp') return;

      const dataset = extractGenericContextForButton(btn);
      if (!dataset) return;

      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      const totalRows = dataset.sheets.reduce((s, sh) => s + sh.rows.length, 0);
      if (totalRows === 0) {
        notify('No data available in the current view to share yet.', true);
        return;
      }
      openUniversalShareModal(action, dataset);
    }, true);
  }

  // =========================================================
  // 10. BOOTSTRAP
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