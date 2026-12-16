// admin-min-alerts.js - Admin Portal Specific Per-Item Minimum Shortfall Alerts
// Works across Admin Portal:
// 1) 5. Participants -> Status & Points (#section-participants-status)
// 2) 5. Participants -> Student Registration Count & Compliance Monitor (#amComplianceHost)
// 3) 13. Search -> Candidate Info Card (#section-search-hub)
// Highlights:
// - Exact shortfall alert badge right next to the student's name (e.g. "⚠️ Non-Stage Min Not Met (1/2 • Need 1)")
// - Sharp Red warning pill ONLY on the missing item (e.g. "⚠️ 1/5 • Min 2") while keeping the met item clearly OK ("✓ 3/5")
// - Clickable quick-filter chips (All | Below Min | Stage Min Short | Non-Stage Min Short | Min Met | Limit Full)
// - Excludes Group / Team / General / Kulliya items from Individual Stage / Non-Stage / Sports limits!
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__amaModuleLoaded) return;
  window.__amaModuleLoaded = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const origFetch = window.fetch.bind(window);

  const st = {
    teams: [],
    categories: [],
    items: [],
    participants: [],
    registrations: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    stuByAdm: {},     // admLower -> array of student stats
    stuById: {},
    summary: null,
    loading: false,
    loaded: false,
    realtimeBound: false
  };

  const filters = {
    statusTable: 'all',     // 'all' | 'incomplete' | 'stage_short' | 'ns_short' | 'blue' | 'black'
    compTable: 'all'
  };

  let isUpdatingDom = false;

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function getAdmNo(p) {
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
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

  function isExcludedFromIndividualCount(item) {
    if (!item) return false;
    if (item.is_group === true) return true;
    const t = getItemType(item).trim().toLowerCase();
    if (/(group|team|general|kulliy+a|common|open)/i.test(t)) return true;
    const cat = st.catsById[String(item.category_id)] || null;
    if (isCategoryOpenObj(cat)) return true;
    return false;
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

  function buildNameAlertText(s) {
    if (!s || !s.incomplete) return '';
    if (isSports) {
      return s.sportsShort
        ? `⚠️ Sports Min Not Met (${s.sportsCnt}/${s.lim.minSports} • Need ${s.sportsNeed})`
        : '⚠️ No Sports Program Registered';
    }
    if (s.stageShort && s.nsShort) {
      return `⚠️ Stage (${s.stageCnt}/${s.lim.minStage}) & Non-Stage (${s.nonStageCnt}/${s.lim.minNonStage}) Min Not Met`;
    }
    if (s.stageShort) {
      return `⚠️ Stage Min Not Met (${s.stageCnt}/${s.lim.minStage} • Need ${s.stageNeed})`;
    }
    if (s.nsShort) {
      return `⚠️ Non-Stage Min Not Met (${s.nonStageCnt}/${s.lim.minNonStage} • Need ${s.nsNeed})`;
    }
    return '⚠️ No Individual Program Registered';
  }

  function buildStatusText(s) {
    if (!s.incomplete) {
      return s.isLimitReached ? '⚫ Limit Full' : '🔵 Minimum Met';
    }
    if (isSports) {
      return s.sportsShort
        ? `🔴 Sports Min Short: ${s.sportsCnt}/${s.lim.minSports} (Need ${s.sportsNeed})`
        : '🔴 Not Registered';
    }
    if (s.stageShort && s.nsShort) {
      return `🔴 Stage ${s.stageCnt}/${s.lim.minStage} (-${s.stageNeed}) • NS ${s.nonStageCnt}/${s.lim.minNonStage} (-${s.nsNeed})`;
    }
    if (s.stageShort) {
      return `🔴 Stage Min Short: ${s.stageCnt}/${s.lim.minStage} (Need ${s.stageNeed})`;
    }
    if (s.nsShort) {
      return `🔴 Non-Stage Min Short: ${s.nonStageCnt}/${s.lim.minNonStage} (Need ${s.nsNeed})`;
    }
    return '🔴 Not Registered';
  }

  function matchesFilter(s, mode) {
    if (mode === 'all') return true;
    if (mode === 'incomplete') return s.incomplete;
    if (mode === 'stage_short') return s.stageShort;
    if (mode === 'ns_short') return s.nsShort;
    if (mode === 'blue') return s.colorTier === 'blue';
    if (mode === 'black') return s.colorTier === 'black';
    return true;
  }

  // =========================================================
  // 1. STYLES
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('amaMinAlertStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'amaMinAlertStyles';
      style.textContent = `
        .ama-filter-strip {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
          align-items: center;
          margin: 10px 0 12px;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
        }
        html body button.ama-chip[type="button"] {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 5px 11px;
          border-radius: 999px;
          font-size: 11.5px;
          font-weight: 800;
          cursor: pointer;
          white-space: nowrap;
          transition: transform 0.12s ease, box-shadow 0.12s ease;
        }
        html body button.ama-chip[type="button"]:hover { transform: translateY(-1px); }
        html body button.ama-chip.active[type="button"] {
          box-shadow: 0 0 0 2.5px #4f46e5 !important;
          transform: translateY(-1px);
        }
        html body button.ama-c-all[type="button"] { background: #f1f5f9 !important; color: #334155 !important; -webkit-text-fill-color: #334155 !important; border: 1px solid #cbd5e1 !important; }
        html body button.ama-c-red[type="button"] { background: #fee2e2 !important; color: #b91c1c !important; -webkit-text-fill-color: #b91c1c !important; border: 1px solid #fca5a5 !important; }
        html body button.ama-c-warn[type="button"] { background: #fff1f2 !important; color: #9f1239 !important; -webkit-text-fill-color: #9f1239 !important; border: 1.5px solid #e11d48 !important; }
        html body button.ama-c-blue[type="button"] { background: #dbeafe !important; color: #1d4ed8 !important; -webkit-text-fill-color: #1d4ed8 !important; border: 1px solid #93c5fd !important; }
        html body button.ama-c-black[type="button"] { background: #e2e8f0 !important; color: #000000 !important; -webkit-text-fill-color: #000000 !important; border: 1px solid #475569 !important; }

        /* Inline Alert Badge Right Next to Student Name */
        .ama-name-badge {
          display: inline-flex !important;
          align-items: center;
          gap: 4px;
          margin-left: 6px;
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 10.5px;
          font-weight: 900;
          background-color: #dc2626 !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          border: 1px solid #991b1b !important;
          white-space: nowrap;
          vertical-align: middle;
          line-height: 1.35;
        }

        /* Specific Pill States inside Admin Tables */
        html body .ama-pill-short {
          background-color: #dc2626 !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          border: 1.5px solid #991b1b !important;
          font-weight: 900 !important;
          box-shadow: 0 2px 7px rgba(220, 38, 38, 0.28) !important;
        }
        html body .ama-pill-met {
          background-color: #dbeafe !important;
          color: #1d4ed8 !important;
          -webkit-text-fill-color: #1d4ed8 !important;
          border: 1.5px solid #60a5fa !important;
          font-weight: 900 !important;
        }
        html body .ama-pill-full {
          background-color: #e2e8f0 !important;
          color: #000000 !important;
          -webkit-text-fill-color: #000000 !important;
          border: 1.5px solid #475569 !important;
          font-weight: 900 !important;
        }
        html body.fest-dark .ama-pill-met {
          background-color: rgba(37, 99, 235, 0.35) !important;
          color: #dbeafe !important;
          -webkit-text-fill-color: #dbeafe !important;
          border-color: #60a5fa !important;
        }
        html body.fest-dark .ama-pill-full {
          background-color: #020617 !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          border-color: #64748b !important;
        }

        /* Subtle Full-Row 3-Color Tint for Admin Status & Compliance Rows */
        html body tr.ama-row-blue td {
          background-color: #eff6ff !important;
        }
        html body tr.ama-row-blue td:first-child {
          border-left: 4px solid #2563eb !important;
        }
        html body tr.ama-row-black td {
          background-color: #f1f5f9 !important;
        }
        html body tr.ama-row-black td:first-child {
          border-left: 4px solid #000000 !important;
        }
        html body tr.ama-row-red td:first-child {
          border-left: 4px solid #dc2626 !important;
        }
        html body.fest-dark tr.ama-row-blue td {
          background-color: rgba(37, 99, 235, 0.14) !important;
        }
        html body.fest-dark tr.ama-row-black td {
          background-color: rgba(15, 23, 42, 0.85) !important;
        }
        html body.fest-dark tr.ama-row-black td:first-child {
          border-left: 4px solid #cbd5e1 !important;
        }

        /* Candidate Search Hub Shortfall Banner */
        .ama-search-alert {
          margin-top: 8px;
          padding: 8px 12px;
          border-radius: 11px;
          background: #dc2626;
          color: #ffffff;
          font-size: 12px;
          font-weight: 900;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 2. LIVE DATA LOADER & PER-ITEM SHORTFALL COMPUTATION
  // =========================================================
  async function restGet(endpoint) {
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    if (!baseUrl || !apiKey) return [];
    try {
      const res = await origFetch(`${baseUrl}/rest/v1/${endpoint}`, {
        headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey }
      });
      return res.ok ? res.json() : [];
    } catch (_) {
      return [];
    }
  }

  function recomputeStats() {
    const regsByPartId = {};
    st.registrations.forEach(r => {
      const iId = r.item_id ?? r.program_id;
      if (!st.itemsById[String(iId)]) return;
      const pId = String(r.participant_id ?? r.student_id ?? '');
      if (!pId) return;
      if (!regsByPartId[pId]) regsByPartId[pId] = [];
      regsByPartId[pId].push(r);
    });

    st.stuByAdm = {};
    st.stuById = {};

    let totalIncomplete = 0;
    let totalStageShort = 0;
    let totalNsShort = 0;
    let totalMinMet = 0;
    let totalLimitReached = 0;

    st.participants.forEach(p => {
      const pid = String(p.id);
      const cat = st.catsById[String(p.category_id)] || null;
      const team = st.teamsById[String(p.team_id)] || null;
      const lim = getCatLimits(cat);
      const regs = regsByPartId[pid] || [];

      let stageCnt = 0;
      let nonStageCnt = 0;
      let sportsCnt = 0;
      let groupCnt = 0;

      regs.forEach(r => {
        const it = st.itemsById[String(r.item_id ?? r.program_id)];
        if (!it) return;
        if (isExcludedFromIndividualCount(it)) {
          groupCnt++;
        } else if (isSports) {
          sportsCnt++;
        } else if (isNonStageItem(it)) {
          nonStageCnt++;
        } else {
          stageCnt++;
        }
      });

      const indTotal = isSports ? sportsCnt : (stageCnt + nonStageCnt);
      const stageMaxed = !isSports && stageCnt >= lim.maxStage;
      const nonStageMaxed = !isSports && nonStageCnt >= lim.maxNonStage;
      const sportsMaxed = isSports && sportsCnt >= lim.maxSports;
      const totalMaxed = lim.maxTotal > 0 && indTotal >= lim.maxTotal;

      const stageShort = !isSports && lim.minStage > 0 && stageCnt < lim.minStage;
      const stageNeed = stageShort ? (lim.minStage - stageCnt) : 0;
      const stageMet = !isSports && ((lim.minStage > 0 && stageCnt >= lim.minStage) || (lim.minStage === 0 && stageCnt > 0));

      const nsShort = !isSports && lim.minNonStage > 0 && nonStageCnt < lim.minNonStage;
      const nsNeed = nsShort ? (lim.minNonStage - nonStageCnt) : 0;
      const nsMet = !isSports && ((lim.minNonStage > 0 && nonStageCnt >= lim.minNonStage) || (lim.minNonStage === 0 && nonStageCnt > 0));

      const sportsShort = isSports && lim.minSports > 0 && sportsCnt < lim.minSports;
      const sportsNeed = sportsShort ? (lim.minSports - sportsCnt) : 0;

      const isLimitReached = isSports
        ? (sportsMaxed || totalMaxed)
        : ((stageMaxed && nonStageMaxed) || totalMaxed);

      let incomplete = false;
      if (isSports) {
        incomplete = lim.minSports > 0 ? sportsShort : sportsCnt === 0;
      } else {
        const hasMin = lim.minStage > 0 || lim.minNonStage > 0;
        incomplete = hasMin ? (stageShort || nsShort) : (indTotal === 0);
      }

      if (stageShort) totalStageShort++;
      if (nsShort) totalNsShort++;

      let colorTier = 'blue';
      if (incomplete) {
        colorTier = 'red';
        totalIncomplete++;
      } else if (isLimitReached) {
        colorTier = 'black';
        totalLimitReached++;
      } else {
        colorTier = 'blue';
        totalMinMet++;
      }

      const info = {
        p, cat, team, lim,
        stageCnt, nonStageCnt, sportsCnt, groupCnt, indTotal,
        totalEntries: regs.length,
        stageShort, stageNeed, stageMet,
        nsShort, nsNeed, nsMet,
        sportsShort, sportsNeed,
        isLimitReached,
        incomplete,
        colorTier
      };

      st.stuById[pid] = info;
      const admKey = getAdmNo(p).toLowerCase();
      if (admKey) {
        if (!st.stuByAdm[admKey]) st.stuByAdm[admKey] = [];
        st.stuByAdm[admKey].push(info);
      }
    });

    st.summary = {
      totalStudents: st.participants.length,
      totalIncomplete,
      totalStageShort,
      totalNsShort,
      totalMinMet,
      totalLimitReached
    };
  }

  function resolveStudentForRow(admRaw, rowText) {
    const key = String(admRaw || '').trim().replace(/^#/, '').toLowerCase();
    if (!key) return null;
    const list = st.stuByAdm[key];
    if (!list || !list.length) return null;
    if (list.length === 1) return list[0];
    const upperRow = String(rowText || '').toUpperCase();
    return list.find(s =>
      (s.p && upperRow.includes(String(s.p.name || '').trim().toUpperCase())) &&
      (!s.team || upperRow.includes(String(s.team.name || '').trim().toUpperCase()))
    ) || list[0];
  }

  async function loadAdminData() {
    if (st.loading) return;
    st.loading = true;
    try {
      const [teams, cats, items, parts, regs] = await Promise.all([
        restGet('teams?select=*'),
        restGet('categories?select=*'),
        restGet(`items?select=*&wing=eq.${activeWing}`),
        restGet('participants?select=*'),
        restGet('registrations?select=*')
      ]);

      st.teams = Array.isArray(teams) ? teams : [];
      st.categories = Array.isArray(cats) ? cats : [];
      st.items = Array.isArray(items) ? items : [];
      st.participants = Array.isArray(parts) ? parts : [];
      st.registrations = Array.isArray(regs) ? regs : [];

      st.teamsById = {};
      st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });
      st.catsById = {};
      st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
      st.itemsById = {};
      st.items.forEach(it => { st.itemsById[String(it.id)] = it; });

      recomputeStats();
      st.loaded = true;
      bindRealtime();
      applyAllAdminEnhancements();
    } catch (_) {
    } finally {
      st.loading = false;
    }
  }

  function bindRealtime() {
    if (st.realtimeBound || typeof db === 'undefined' || typeof db.channel !== 'function') return;
    st.realtimeBound = true;
    try {
      db.channel('ama-min-alerts-sync')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'registrations' }, () => {
          clearTimeout(window.__amaRt);
          window.__amaRt = setTimeout(loadAdminData, 500);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, () => {
          clearTimeout(window.__amaRt);
          window.__amaRt = setTimeout(loadAdminData, 500);
        })
        .subscribe();
    } catch (_) {}
  }

  // =========================================================
  // 3. SHARED ADMIN TABLE ENHANCER (Status & Points + Compliance Monitor)
  // =========================================================
  function enhanceAdminStudentTable(container, filterKey) {
    if (!container || !st.loaded || !st.summary) return;
    const tbl = container.querySelector('table');
    if (!tbl || tbl.offsetParent === null) return;

    const ths = Array.from(tbl.querySelectorAll('thead th')).map(th => (th.textContent || '').trim().toUpperCase());
    const admCol = ths.findIndex(t => t.includes('ADMISSION') || t.includes('ADM'));
    const nameCol = ths.findIndex(t => t.includes('STUDENT') || t.includes('NAME'));
    const stageCol = ths.findIndex(t => t.includes('STAGE') && !t.includes('NON-STAGE'));
    const nsCol = ths.findIndex(t => t.includes('NON-STAGE'));
    const sportsCol = ths.findIndex(t => t.includes('SPORTS'));
    const totCol = ths.findIndex(t => t.includes('TOTAL'));
    const statusCol = ths.findIndex(t => t.includes('STATUS') || t.includes('COMPLIANCE'));

    if (admCol < 0 || nameCol < 0) return;

    // 1) Mount / refresh clickable shortfall filter strip right above the table wrapper
    const tblHost = tbl.closest('div') || tbl;
    const stripId = `amaStrip_${filterKey}`;
    let strip = container.querySelector(`#${stripId}`);
    if (!strip && tblHost.parentElement) {
      strip = document.createElement('div');
      strip.id = stripId;
      strip.className = 'ama-filter-strip';
      tblHost.parentElement.insertBefore(strip, tblHost);
    }

    const activeMode = filters[filterKey] || 'all';
    const sm = st.summary;
    if (strip) {
      const sSig = `${sm.totalStudents}_${sm.totalIncomplete}_${sm.totalStageShort}_${sm.totalNsShort}_${sm.totalMinMet}_${sm.totalLimitReached}_${activeMode}`;
      if (strip.dataset.amaStripSig !== sSig) {
        strip.dataset.amaStripSig = sSig;
        strip.innerHTML = `
          <button type="button" class="ama-chip ama-c-all ${activeMode === 'all' ? 'active' : ''}" data-ama-m="all">👥 All (${sm.totalStudents})</button>
          <button type="button" class="ama-chip ama-c-red ${activeMode === 'incomplete' ? 'active' : ''}" data-ama-m="incomplete">🔴 Below Min (${sm.totalIncomplete})</button>
          ${!isSports ? `
            <button type="button" class="ama-chip ama-c-warn ${activeMode === 'stage_short' ? 'active' : ''}" data-ama-m="stage_short">🎭 Stage Min Short (${sm.totalStageShort})</button>
            <button type="button" class="ama-chip ama-c-warn ${activeMode === 'ns_short' ? 'active' : ''}" data-ama-m="ns_short">✍️ Non-Stage Min Short (${sm.totalNsShort})</button>
          ` : ''}
          <button type="button" class="ama-chip ama-c-blue ${activeMode === 'blue' ? 'active' : ''}" data-ama-m="blue">🔵 Min Reached (${sm.totalMinMet})</button>
          <button type="button" class="ama-chip ama-c-black ${activeMode === 'black' ? 'active' : ''}" data-ama-m="black">⚫ Limit Full (${sm.totalLimitReached})</button>
        `;
        strip.querySelectorAll('[data-ama-m]').forEach(btn => {
          btn.onclick = () => {
            filters[filterKey] = btn.dataset.amaM;
            strip.dataset.amaStripSig = '';
            applyAllAdminEnhancements();
          };
        });
      }
    }

    // 2) Enhance every visible row with exact shortfall badges & specific item pill colors
    Array.from(tbl.querySelectorAll('tbody tr')).forEach(tr => {
      const tds = Array.from(tr.querySelectorAll('td'));
      if (tds.length <= Math.max(admCol, nameCol)) return;

      const sInfo = resolveStudentForRow(tds[admCol].textContent, tr.textContent);
      if (!sInfo) return;

      // Apply quick filter
      if (!matchesFilter(sInfo, activeMode)) {
        tr.style.setProperty('display', 'none', 'important');
        return;
      } else if (tr.style.display === 'none') {
        tr.style.removeProperty('display');
      }

      const sig = `${sInfo.stageCnt}_${sInfo.nonStageCnt}_${sInfo.sportsCnt}_${sInfo.groupCnt}_${sInfo.colorTier}_${sInfo.stageShort}_${sInfo.nsShort}`;
      if (tr.dataset.amaSig === sig) return;
      tr.dataset.amaSig = sig;

      tr.classList.remove('ama-row-blue', 'ama-row-black', 'ama-row-red');
      tr.classList.add(
        sInfo.colorTier === 'black'
          ? 'ama-row-black'
          : (sInfo.colorTier === 'blue' ? 'ama-row-blue' : 'ama-row-red')
      );

      // A) Specific shortfall badge RIGHT NEXT TO STUDENT NAME
      const nameTd = tds[nameCol];
      nameTd.querySelector('.ama-name-badge')?.remove();
      const alertTxt = buildNameAlertText(sInfo);
      if (alertTxt) {
        const nameAnchor =
          nameTd.querySelector('a, button, span[onclick], strong') ||
          Array.from(nameTd.querySelectorAll('div, span')).find(el =>
            el.children.length === 0 &&
            (el.textContent || '').trim().length > 1 &&
            !/programs?\s+registered/i.test(el.textContent || '')
          );
        const badge = document.createElement('span');
        badge.className = 'ama-name-badge';
        badge.textContent = alertTxt;
        if (nameAnchor && nameAnchor.parentElement) {
          nameAnchor.insertAdjacentElement('afterend', badge);
        } else {
          nameTd.appendChild(badge);
        }
      }

      const cleanPill = el => {
        if (!el) return;
        el.classList.remove('ama-pill-short', 'ama-pill-met', 'ama-pill-full');
      };

      // B) STAGE column
      if (stageCol >= 0 && tds[stageCol]) {
        const pill = tds[stageCol].querySelector('span, div') || tds[stageCol];
        cleanPill(pill);
        if (sInfo.stageShort) {
          pill.textContent = `⚠️ ${sInfo.stageCnt}/${sInfo.lim.maxStage} • Min ${sInfo.lim.minStage}`;
          pill.classList.add('ama-pill-short');
        } else if (sInfo.stageMet) {
          pill.textContent = `✓ ${sInfo.stageCnt}/${sInfo.lim.maxStage}`;
          pill.classList.add(sInfo.colorTier === 'black' ? 'ama-pill-full' : 'ama-pill-met');
        } else {
          pill.textContent = `${sInfo.stageCnt}/${sInfo.lim.maxStage}`;
        }
      }

      // C) NON-STAGE column
      if (nsCol >= 0 && tds[nsCol]) {
        const pill = tds[nsCol].querySelector('span, div') || tds[nsCol];
        cleanPill(pill);
        if (sInfo.nsShort) {
          pill.textContent = `⚠️ ${sInfo.nonStageCnt}/${sInfo.lim.maxNonStage} • Min ${sInfo.lim.minNonStage}`;
          pill.classList.add('ama-pill-short');
        } else if (sInfo.nsMet) {
          pill.textContent = `✓ ${sInfo.nonStageCnt}/${sInfo.lim.maxNonStage}`;
          pill.classList.add(sInfo.colorTier === 'black' ? 'ama-pill-full' : 'ama-pill-met');
        } else {
          pill.textContent = `${sInfo.nonStageCnt}/${sInfo.lim.maxNonStage}`;
        }
      }

      // D) SPORTS column
      if (sportsCol >= 0 && tds[sportsCol]) {
        const pill = tds[sportsCol].querySelector('span, div') || tds[sportsCol];
        cleanPill(pill);
        if (sInfo.sportsShort) {
          pill.textContent = `⚠️ ${sInfo.sportsCnt}/${sInfo.lim.maxSports} • Min ${sInfo.lim.minSports}`;
          pill.classList.add('ama-pill-short');
        } else if (sInfo.sportsCnt > 0) {
          pill.textContent = `✓ ${sInfo.sportsCnt}/${sInfo.lim.maxSports}`;
          pill.classList.add(sInfo.colorTier === 'black' ? 'ama-pill-full' : 'ama-pill-met');
        }
      }

      // E) TOTAL column (Individual count + optional Grp badge)
      if (totCol >= 0 && tds[totCol]) {
        const totCell = tds[totCol];
        totCell.querySelector('.ama-grp-pill')?.remove();
        const pill = totCell.querySelector('span, div') || totCell;
        cleanPill(pill);
        pill.textContent = String(sInfo.indTotal);
        if (!sInfo.incomplete) {
          pill.classList.add(sInfo.colorTier === 'black' ? 'ama-pill-full' : 'ama-pill-met');
        }
        if (sInfo.groupCnt > 0) {
          const gp = document.createElement('span');
          gp.className = 'ama-grp-pill';
          gp.textContent = `+${sInfo.groupCnt} Grp`;
          gp.style.cssText = 'display:inline-block;margin-left:4px;padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:800;background:#f3e8ff;color:#6b21a8;border:1px solid #d8b4fe;white-space:nowrap;';
          totCell.appendChild(gp);
        }
      }

      // F) COMPLIANCE / STATUS column
      if (statusCol >= 0 && tds[statusCol]) {
        const pill = tds[statusCol].querySelector('span, div') || tds[statusCol];
        cleanPill(pill);
        pill.textContent = buildStatusText(sInfo);
        if (sInfo.incomplete) {
          pill.classList.add('ama-pill-short');
        } else {
          pill.classList.add(sInfo.colorTier === 'black' ? 'ama-pill-full' : 'ama-pill-met');
        }
      }
    });
  }

  // =========================================================
  // 4. ENHANCE ADMIN "13. Search" -> CANDIDATE CARD
  // =========================================================
  function enhanceAdminSearchCandidateCard() {
    if (!st.loaded) return;
    const candCard = document.getElementById('shCardCandidate');
    if (!candCard || candCard.offsetParent === null) return;
    const infoBox = candCard.querySelector('.sh-info-box');
    if (!infoBox) return;

    const m = (infoBox.textContent || '').match(/#([A-Za-z0-9_-]{1,12})/);
    if (!m) {
      infoBox.querySelector('.ama-search-alert')?.remove();
      return;
    }

    const sInfo = resolveStudentForRow(m[1], infoBox.textContent);
    infoBox.querySelector('.ama-search-alert')?.remove();
    if (!sInfo || !sInfo.incomplete) return;

    const alertTxt = buildNameAlertText(sInfo);
    if (!alertTxt) return;

    const banner = document.createElement('div');
    banner.className = 'ama-search-alert';
    banner.innerHTML = `
      <span>${esc(alertTxt)}</span>
      <span style="font-size:11px;opacity:0.95;">
        ${isSports
          ? `Sports: ${sInfo.sportsCnt}/${sInfo.lim.maxSports} (Min ${sInfo.lim.minSports})`
          : `Stage: ${sInfo.stageCnt}/${sInfo.lim.maxStage} (Min ${sInfo.lim.minStage}) • Non-Stage: ${sInfo.nonStageCnt}/${sInfo.lim.maxNonStage} (Min ${sInfo.lim.minNonStage})`
        }
      </span>
    `;
    infoBox.appendChild(banner);
  }

  function applyAllAdminEnhancements() {
    if (!st.loaded || isUpdatingDom) return;
    injectStyles();
    isUpdatingDom = true;
    try {
      const statusSec = document.getElementById('section-participants-status');
      if (statusSec && statusSec.offsetParent !== null) {
        enhanceAdminStudentTable(statusSec, 'statusTable');
      }

      const compHost = document.getElementById('amComplianceHost');
      if (compHost && compHost.offsetParent !== null) {
        enhanceAdminStudentTable(compHost, 'compTable');
      }

      enhanceAdminSearchCandidateCard();
    } finally {
      isUpdatingDom = false;
    }
  }

  // =========================================================
  // 5. BOOTSTRAP
  // =========================================================
  function boot() {
    injectStyles();
    loadAdminData();
    setTimeout(loadAdminData, 900);
    setTimeout(applyAllAdminEnhancements, 2000);

    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (!btn) return;
      const txt = (btn.textContent || '').trim();
      if (/Sync/i.test(txt)) {
        setTimeout(loadAdminData, 350);
      } else if (btn.closest('aside, nav, #amPartSubBar, #rvhAdminPartTabs')) {
        setTimeout(applyAllAdminEnhancements, 220);
        setTimeout(applyAllAdminEnhancements, 650);
      }
    }, true);

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      if (isUpdatingDom || !st.loaded) return;
      clearTimeout(obsTimer);
      obsTimer = setTimeout(applyAllAdminEnhancements, 220);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) setTimeout(loadAdminData, 600);
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();