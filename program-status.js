// program-status.js - Modern Visual Program Status Dashboard & Manager inside 1. Fest Info
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const wingIcon = activeWing === 'Sports' ? '⚽' : '🎨';

  let itemsCache = [];
  let resultCountByItem = {};
  let catsById = {};
  let isLoading = false;

  const METRICS = [
    {
      key: 'total',
      label: 'Total',
      sub: 'All Programs',
      icon: '🎯',
      theme: 'ps-c-indigo'
    },
    {
      key: 'entering',
      label: 'Entering... (Drafts)',
      sub: 'In Progress',
      icon: '✍️',
      theme: 'ps-c-amber'
    },
    {
      key: 'entered',
      label: 'Entered',
      sub: 'Results Started',
      icon: '📥',
      theme: 'ps-c-blue'
    },
    {
      key: 'checked',
      label: 'Checked to Publish',
      sub: 'Verified & Ready',
      icon: '✅',
      theme: 'ps-c-cyan'
    },
    {
      key: 'published',
      label: 'Published',
      sub: 'Live on Portal',
      icon: '🚀',
      theme: 'ps-c-emerald'
    },
    {
      key: 'doubleEntered',
      label: 'Double Entered',
      sub: '2nd Check Done',
      icon: '🔁',
      theme: 'ps-c-purple'
    },
    {
      key: 'locked',
      label: 'Locked',
      sub: 'Editing Frozen',
      icon: '🔒',
      theme: 'ps-c-rose'
    },
    {
      key: 'notPorCp',
      label: 'Not P or CP (Drafts)',
      sub: 'Pending Check',
      icon: '⏳',
      theme: 'ps-c-orange'
    },
    {
      key: 'notEntered',
      label: 'Not entered',
      sub: 'Awaiting Results',
      icon: '📋',
      theme: 'ps-c-slate'
    }
  ];

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else alert(msg);
  }

  function getEffectiveStatus(item) {
    const raw = String(item.result_status || 'not_entered').toLowerCase();
    if (raw === 'published' || raw === 'checked' || raw === 'entering') return raw;
    const hasResults = (resultCountByItem[String(item.id)] || 0) > 0;
    return hasResults ? 'entering' : 'not_entered';
  }

  function matchesFilter(item, key) {
    const st = getEffectiveStatus(item);
    switch (key) {
      case 'total': return true;
      case 'entering': return st === 'entering';
      case 'entered': return st !== 'not_entered';
      case 'checked': return st === 'checked';
      case 'published': return st === 'published';
      case 'doubleEntered': return Boolean(item.is_double_entered);
      case 'locked': return Boolean(item.is_locked);
      case 'notPorCp': return st !== 'not_entered' && st !== 'published' && st !== 'checked';
      case 'notEntered': return st === 'not_entered';
      default: return true;
    }
  }

  function computeCounts() {
    const counts = {
      total: itemsCache.length,
      entering: 0,
      entered: 0,
      checked: 0,
      published: 0,
      doubleEntered: 0,
      locked: 0,
      notPorCp: 0,
      notEntered: 0
    };

    itemsCache.forEach(item => {
      const st = getEffectiveStatus(item);
      if (st === 'not_entered') {
        counts.notEntered++;
      } else {
        counts.entered++;
        if (st === 'entering') counts.entering++;
        if (st === 'checked') counts.checked++;
        if (st === 'published') counts.published++;
        if (st !== 'published' && st !== 'checked') counts.notPorCp++;
      }
      if (item.is_double_entered) counts.doubleEntered++;
      if (item.is_locked) counts.locked++;
    });

    return counts;
  }

  // =========================================================
  // 1. PREMIUM BENTO DASHBOARD STYLES
  // =========================================================
  function injectStyles() {
    if (document.getElementById('programStatusStyles')) return;
    const style = document.createElement('style');
    style.id = 'programStatusStyles';
    style.textContent = `
      #psDashboardBox {
        margin-top: 22px;
        padding: 20px;
        border-radius: 22px;
        border: 1px solid rgba(226, 232, 240, 0.95);
        background: linear-gradient(145deg, rgba(255, 255, 255, 0.96) 0%, rgba(248, 250, 252, 0.92) 100%);
        box-shadow: 0 12px 32px -12px rgba(15, 23, 42, 0.08);
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      body.fest-dark #psDashboardBox {
        background: linear-gradient(145deg, rgba(15, 23, 42, 0.92) 0%, rgba(15, 23, 42, 0.78) 100%);
        border-color: rgba(51, 65, 85, 0.8);
      }

      .ps-header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 16px;
      }
      .ps-title-wrap {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      .ps-title-icon {
        width: 44px;
        height: 44px;
        border-radius: 14px;
        background: linear-gradient(135deg, #4f46e5, #7c3aed);
        color: #ffffff;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 20px;
        box-shadow: 0 8px 20px -6px rgba(79, 70, 229, 0.45);
        flex-shrink: 0;
      }
      body[data-fest-wing="Sports"] .ps-title-icon {
        background: linear-gradient(135deg, #059669, #0d9488);
        box-shadow: 0 8px 20px -6px rgba(5, 150, 105, 0.45);
      }
      .ps-title {
        margin: 0;
        font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
        font-size: 18px;
        font-weight: 800;
        color: #0f172a;
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      body.fest-dark .ps-title { color: #f8fafc; }
      .ps-live-pill {
        font-size: 10.5px;
        font-weight: 800;
        padding: 3px 9px;
        border-radius: 999px;
        background: #ecfdf5;
        color: #047857;
        border: 1px solid #a7f3d0;
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }
      body.fest-dark .ps-live-pill {
        background: rgba(6, 95, 70, 0.35);
        color: #6ee7b7;
        border-color: rgba(16, 185, 129, 0.4);
      }
      .ps-live-dot {
        width: 6px;
        height: 6px;
        border-radius: 999px;
        background: #10b981;
      }
      .ps-subtitle {
        margin: 2px 0 0;
        font-size: 12px;
        color: #64748b;
        font-weight: 500;
      }
      body.fest-dark .ps-subtitle { color: #94a3b8; }

      .ps-head-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .ps-btn-soft {
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #334155;
        font-size: 12px;
        font-weight: 700;
        padding: 8px 13px;
        border-radius: 11px;
        cursor: pointer;
        transition: all 0.16s ease;
      }
      .ps-btn-soft:hover {
        border-color: #4f46e5;
        color: #4f46e5;
        transform: translateY(-1px);
      }
      body.fest-dark .ps-btn-soft {
        background: #1e293b;
        border-color: #334155;
        color: #e2e8f0;
      }
      .ps-btn-primary {
        border: none;
        background: linear-gradient(135deg, #4f46e5, #6d28d9);
        color: #ffffff;
        font-size: 12px;
        font-weight: 800;
        padding: 8px 15px;
        border-radius: 11px;
        cursor: pointer;
        box-shadow: 0 6px 16px -4px rgba(79, 70, 229, 0.4);
        transition: all 0.16s ease;
      }
      body[data-fest-wing="Sports"] .ps-btn-primary {
        background: linear-gradient(135deg, #059669, #0d9488);
        box-shadow: 0 6px 16px -4px rgba(5, 150, 105, 0.4);
      }
      .ps-btn-primary:hover { filter: brightness(1.08); transform: translateY(-1px); }

      /* Multi-segment Progress Overview Bar */
      .ps-progress-wrap {
        margin-bottom: 18px;
        padding: 13px 15px;
        border-radius: 15px;
        background: #ffffff;
        border: 1px solid #e2e8f0;
      }
      body.fest-dark .ps-progress-wrap {
        background: rgba(30, 41, 59, 0.55);
        border-color: #334155;
      }
      .ps-progress-top {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        font-size: 12px;
        font-weight: 700;
        margin-bottom: 8px;
      }
      .ps-bar-track {
        height: 11px;
        width: 100%;
        border-radius: 999px;
        background: #e2e8f0;
        overflow: hidden;
        display: flex;
      }
      body.fest-dark .ps-bar-track { background: #1e293b; }
      .ps-seg-pub { background: linear-gradient(90deg, #10b981, #059669); transition: width 0.4s ease; }
      .ps-seg-chk { background: linear-gradient(90deg, #06b6d4, #0284c7); transition: width 0.4s ease; }
      .ps-seg-ent { background: linear-gradient(90deg, #f59e0b, #fbbf24); transition: width 0.4s ease; }
      .ps-legend {
        display: flex;
        flex-wrap: wrap;
        gap: 14px;
        margin-top: 8px;
        font-size: 11px;
        font-weight: 600;
        color: #64748b;
      }
      body.fest-dark .ps-legend { color: #94a3b8; }
      .ps-dot {
        display: inline-block;
        width: 8px;
        height: 8px;
        border-radius: 999px;
        margin-right: 5px;
      }

      /* 9-Card Bento Grid */
      .ps-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 13px;
      }
      @media (max-width: 960px) {
        .ps-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
      @media (max-width: 560px) {
        .ps-grid { grid-template-columns: 1fr; }
      }

      .ps-card {
        position: relative;
        overflow: hidden;
        border-radius: 17px;
        padding: 15px 16px;
        border: 1.5px solid var(--ps-bdr, #e2e8f0);
        background: var(--ps-bg, #ffffff);
        cursor: pointer;
        text-align: left;
        transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 10px;
      }
      .ps-card::before {
        content: '';
        position: absolute;
        left: 0;
        top: 0;
        bottom: 0;
        width: 4.5px;
        background: var(--ps-accent, #4f46e5);
      }
      .ps-card:hover {
        transform: translateY(-3px);
        box-shadow: 0 14px 28px -12px var(--ps-glow, rgba(79, 70, 229, 0.25));
        border-color: var(--ps-accent, #4f46e5);
      }

      .ps-card-top {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 10px;
      }
      .ps-card-icon {
        width: 36px;
        height: 36px;
        border-radius: 11px;
        background: var(--ps-icon-bg, rgba(79, 70, 229, 0.12));
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 17px;
        flex-shrink: 0;
      }
      .ps-card-label {
        font-size: 13px;
        font-weight: 800;
        color: #1e293b;
        line-height: 1.25;
      }
      body.fest-dark .ps-card-label { color: #f8fafc; }
      .ps-card-sub {
        font-size: 11px;
        font-weight: 600;
        color: #64748b;
        margin-top: 2px;
      }
      body.fest-dark .ps-card-sub { color: #94a3b8; }

      .ps-card-bottom {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 8px;
      }
      .ps-card-num {
        font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
        font-size: 30px;
        font-weight: 900;
        line-height: 1;
        color: var(--ps-num, #0f172a);
        font-variant-numeric: tabular-nums;
      }
      .ps-card-pct {
        font-size: 11px;
        font-weight: 800;
        padding: 3px 8px;
        border-radius: 999px;
        background: var(--ps-icon-bg, rgba(79, 70, 229, 0.12));
        color: var(--ps-num, #4f46e5);
      }
      .ps-mini-bar {
        height: 5px;
        width: 100%;
        border-radius: 999px;
        background: rgba(148, 163, 184, 0.22);
        overflow: hidden;
      }
      .ps-mini-fill {
        height: 100%;
        border-radius: 999px;
        background: var(--ps-accent, #4f46e5);
        transition: width 0.35s ease;
      }

      /* Individual Card Color Themes (Light) */
      .ps-c-indigo  { --ps-accent:#4f46e5; --ps-num:#3730a3; --ps-bg:linear-gradient(135deg,#eef2ff 0%,#ffffff 100%); --ps-bdr:#c7d2fe; --ps-icon-bg:rgba(79,70,229,0.13); --ps-glow:rgba(79,70,229,0.28); }
      .ps-c-amber   { --ps-accent:#d97706; --ps-num:#b45309; --ps-bg:linear-gradient(135deg,#fffbeb 0%,#ffffff 100%); --ps-bdr:#fde68a; --ps-icon-bg:rgba(217,119,6,0.13); --ps-glow:rgba(217,119,6,0.25); }
      .ps-c-blue    { --ps-accent:#2563eb; --ps-num:#1d4ed8; --ps-bg:linear-gradient(135deg,#eff6ff 0%,#ffffff 100%); --ps-bdr:#bfdbfe; --ps-icon-bg:rgba(37,99,235,0.13); --ps-glow:rgba(37,99,235,0.25); }
      .ps-c-cyan    { --ps-accent:#0284c7; --ps-num:#0369a1; --ps-bg:linear-gradient(135deg,#f0f9ff 0%,#ffffff 100%); --ps-bdr:#bae6fd; --ps-icon-bg:rgba(2,132,199,0.13); --ps-glow:rgba(2,132,199,0.25); }
      .ps-c-emerald { --ps-accent:#059669; --ps-num:#047857; --ps-bg:linear-gradient(135deg,#ecfdf5 0%,#ffffff 100%); --ps-bdr:#a7f3d0; --ps-icon-bg:rgba(5,150,105,0.14); --ps-glow:rgba(5,150,105,0.28); }
      .ps-c-purple  { --ps-accent:#7c3aed; --ps-num:#6d28d9; --ps-bg:linear-gradient(135deg,#f5f3ff 0%,#ffffff 100%); --ps-bdr:#ddd6fe; --ps-icon-bg:rgba(124,58,237,0.13); --ps-glow:rgba(124,58,237,0.25); }
      .ps-c-rose    { --ps-accent:#e11d48; --ps-num:#be123c; --ps-bg:linear-gradient(135deg,#fff1f2 0%,#ffffff 100%); --ps-bdr:#fecdd3; --ps-icon-bg:rgba(225,29,72,0.13); --ps-glow:rgba(225,29,72,0.25); }
      .ps-c-orange  { --ps-accent:#ea580c; --ps-num:#c2410c; --ps-bg:linear-gradient(135deg,#fff7ed 0%,#ffffff 100%); --ps-bdr:#fed7aa; --ps-icon-bg:rgba(234,88,12,0.13); --ps-glow:rgba(234,88,12,0.25); }
      .ps-c-slate   { --ps-accent:#64748b; --ps-num:#334155; --ps-bg:linear-gradient(135deg,#f8fafc 0%,#ffffff 100%); --ps-bdr:#cbd5e1; --ps-icon-bg:rgba(100,116,139,0.13); --ps-glow:rgba(100,116,139,0.22); }

      /* Dark Mode Harmony for Cards */
      body.fest-dark .ps-c-indigo  { --ps-bg:rgba(49,46,129,0.26);  --ps-bdr:rgba(99,102,241,0.38);  --ps-num:#a5b4fc; }
      body.fest-dark .ps-c-amber   { --ps-bg:rgba(120,53,15,0.26);  --ps-bdr:rgba(245,158,11,0.38);  --ps-num:#fcd34d; }
      body.fest-dark .ps-c-blue    { --ps-bg:rgba(30,58,138,0.26);  --ps-bdr:rgba(59,130,246,0.38);  --ps-num:#93c5fd; }
      body.fest-dark .ps-c-cyan    { --ps-bg:rgba(12,74,110,0.26);  --ps-bdr:rgba(14,165,233,0.38);  --ps-num:#7dd3fc; }
      body.fest-dark .ps-c-emerald { --ps-bg:rgba(6,78,59,0.26);    --ps-bdr:rgba(16,185,129,0.38);  --ps-num:#6ee7b7; }
      body.fest-dark .ps-c-purple  { --ps-bg:rgba(76,29,149,0.26);  --ps-bdr:rgba(168,85,247,0.38);  --ps-num:#d8b4fe; }
      body.fest-dark .ps-c-rose    { --ps-bg:rgba(136,19,55,0.26);  --ps-bdr:rgba(244,63,94,0.38);   --ps-num:#fda4af; }
      body.fest-dark .ps-c-orange  { --ps-bg:rgba(124,45,18,0.26);  --ps-bdr:rgba(249,115,22,0.38);  --ps-num:#fdba74; }
      body.fest-dark .ps-c-slate   { --ps-bg:rgba(30,41,59,0.55);   --ps-bdr:rgba(100,116,139,0.42); --ps-num:#cbd5e1; }

      /* Interactive Program Status Manager Modal */
      .ps-backdrop {
        position: fixed;
        inset: 0;
        z-index: 10080;
        background: rgba(2, 6, 23, 0.74);
        backdrop-filter: blur(6px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 14px;
        font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      }
      .ps-modal {
        background: #ffffff;
        color: #0f172a;
        width: 100%;
        max-width: 860px;
        max-height: 90vh;
        display: flex;
        flex-direction: column;
        border-radius: 22px;
        box-shadow: 0 28px 64px rgba(0, 0, 0, 0.45);
        overflow: hidden;
      }
      body.fest-dark .ps-modal {
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
      }
      .ps-modal-head {
        padding: 18px 22px 14px;
        border-bottom: 1px solid #e2e8f0;
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 12px;
      }
      body.fest-dark .ps-modal-head { border-color: #1e293b; }
      .ps-modal-tools {
        padding: 12px 22px;
        border-bottom: 1px solid #f1f5f9;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      body.fest-dark .ps-modal-tools { border-color: #1e293b; }
      .ps-filter-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .ps-fpill {
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #334155;
        font-size: 11px;
        font-weight: 700;
        padding: 5px 10px;
        border-radius: 999px;
        cursor: pointer;
      }
      .ps-fpill.active {
        background: #4f46e5;
        border-color: #4f46e5;
        color: #ffffff;
      }
      body[data-fest-wing="Sports"] .ps-fpill.active {
        background: #059669;
        border-color: #059669;
      }
      body.fest-dark .ps-fpill:not(.active) {
        background: #1e293b;
        border-color: #334155;
        color: #cbd5e1;
      }
      .ps-modal-body {
        padding: 14px 22px 20px;
        overflow-y: auto;
        flex: 1;
      }
      .ps-item-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 11px 13px;
        border-radius: 14px;
        border: 1px solid #e2e8f0;
        background: #f8fafc;
        margin-bottom: 8px;
      }
      body.fest-dark .ps-item-row {
        background: rgba(30, 41, 59, 0.55);
        border-color: #334155;
      }
      .ps-row-controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 7px;
      }
      .ps-status-sel {
        border: 1.5px solid #cbd5e1;
        border-radius: 10px;
        padding: 6px 10px;
        font-size: 12px;
        font-weight: 700;
        background: #ffffff;
        color: #0f172a;
        cursor: pointer;
      }
      body.fest-dark .ps-status-sel {
        background: #0f172a;
        border-color: #475569;
        color: #f8fafc;
      }
      .ps-flag-btn {
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #475569;
        font-size: 11px;
        font-weight: 800;
        padding: 6px 10px;
        border-radius: 10px;
        cursor: pointer;
        transition: all 0.14s ease;
      }
      .ps-flag-btn.dbl-on {
        background: #f5f3ff;
        border-color: #a78bfa;
        color: #6d28d9;
      }
      .ps-flag-btn.lock-on {
        background: #fff1f2;
        border-color: #fda4af;
        color: #be123c;
      }
      body.fest-dark .ps-flag-btn:not(.dbl-on):not(.lock-on) {
        background: #0f172a;
        border-color: #334155;
        color: #94a3b8;
      }
    `;
    document.head.appendChild(style);
  }

  // =========================================================
  // 2. LOAD LIVE PROGRAM STATUS DATA FROM SUPABASE
  // =========================================================
  async function loadStatusData(silent = false) {
    if (typeof db === 'undefined' || isLoading) return;
    isLoading = true;

    const refBtn = document.getElementById('psRefreshBtn');
    if (refBtn && !silent) {
      refBtn.disabled = true;
      refBtn.textContent = '⏳ Syncing...';
    }

    try {
      const [itemsRes, resRes, catsRes] = await Promise.all([
        db.from('items').select('*').order('name', { ascending: true }),
        db.from('results').select('id, item_id'),
        db.from('categories').select('id, name, code')
      ]);

      itemsCache = Array.isArray(itemsRes.data) ? itemsRes.data : [];

      const rMap = {};
      if (Array.isArray(resRes.data)) {
        resRes.data.forEach(r => {
          const k = String(r.item_id || '');
          if (k) rMap[k] = (rMap[k] || 0) + 1;
        });
      }
      resultCountByItem = rMap;

      const cMap = {};
      if (Array.isArray(catsRes.data)) {
        catsRes.data.forEach(c => { cMap[String(c.id)] = c; });
      }
      catsById = cMap;

      renderDashboard();
    } catch (_) {
      renderDashboard();
    } finally {
      isLoading = false;
      if (refBtn) {
        refBtn.disabled = false;
        refBtn.textContent = '🔄 Refresh';
      }
    }
  }

  // =========================================================
  // 3. RENDER MODERN PROGRAM STATUS BENTO DASHBOARD IN FEST INFO
  // =========================================================
  function ensureMountPoint() {
    const festSection = document.getElementById('section-fest');
    if (!festSection) return null;

    let box = document.getElementById('psDashboardBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'psDashboardBox';
    }

    // Place cleanly right before Custom Point Rules (below Basic Details & Logo Uploader)
    const rulesBox = document.getElementById('customPointRulesBox');
    if (rulesBox && rulesBox.parentNode === festSection) {
      if (box.nextElementSibling !== rulesBox) {
        festSection.insertBefore(box, rulesBox);
      }
    } else if (box.parentNode !== festSection) {
      festSection.appendChild(box);
    }

    return box;
  }

  function renderDashboard() {
    const box = ensureMountPoint();
    if (!box) return;

    const c = computeCounts();
    const total = Math.max(1, c.total);
    const pubPct = Math.round((c.published / total) * 100);
    const chkPct = Math.round((c.checked / total) * 100);
    const entPct = Math.round((c.entering / total) * 100);

    box.innerHTML = `
      <div class="ps-header">
        <div class="ps-title-wrap">
          <div class="ps-title-icon">📊</div>
          <div>
            <h3 class="ps-title">
              ${wingIcon} ${activeWing} Program Status
              <span class="ps-live-pill"><span class="ps-live-dot"></span>Live Overview</span>
            </h3>
            <p class="ps-subtitle">Click any status card below to view or update program status instantly</p>
          </div>
        </div>
        <div class="ps-head-actions">
          <button id="psRefreshBtn" type="button" class="ps-btn-soft">🔄 Refresh</button>
          <button id="psManageAllBtn" type="button" class="ps-btn-primary">🎛️ Manage Status</button>
        </div>
      </div>

      <div class="ps-progress-wrap">
        <div class="ps-progress-top">
          <span>Overall Result Progress</span>
          <span style="color:#059669;">${pubPct}% Published &nbsp;•&nbsp; ${c.entered} / ${c.total} Entered</span>
        </div>
        <div class="ps-bar-track">
          <div class="ps-seg-pub" style="width:${pubPct}%" title="Published: ${c.published}"></div>
          <div class="ps-seg-chk" style="width:${chkPct}%" title="Checked to Publish: ${c.checked}"></div>
          <div class="ps-seg-ent" style="width:${entPct}%" title="Entering (Drafts): ${c.entering}"></div>
        </div>
        <div class="ps-legend">
          <span><i class="ps-dot" style="background:#10b981;"></i>Published (${c.published})</span>
          <span><i class="ps-dot" style="background:#0284c7;"></i>Checked to Publish (${c.checked})</span>
          <span><i class="ps-dot" style="background:#f59e0b;"></i>Entering / Drafts (${c.entering})</span>
          <span><i class="ps-dot" style="background:#94a3b8;"></i>Not entered (${c.notEntered})</span>
        </div>
      </div>

      <div class="ps-grid">
        ${METRICS.map(m => {
          const val = c[m.key] || 0;
          const pct = c.total > 0 ? Math.round((val / c.total) * 100) : 0;
          const barW = m.key === 'total' ? (c.total > 0 ? 100 : 0) : pct;
          return `
            <button type="button" class="ps-card ${m.theme}" data-ps-key="${m.key}">
              <div class="ps-card-top">
                <div>
                  <div class="ps-card-label">${esc(m.label)}</div>
                  <div class="ps-card-sub">${esc(m.sub)}</div>
                </div>
                <div class="ps-card-icon">${m.icon}</div>
              </div>
              <div>
                <div class="ps-card-bottom">
                  <div class="ps-card-num">${val}</div>
                  <div class="ps-card-pct">${m.key === 'total' ? '100%' : pct + '%'}</div>
                </div>
                <div class="ps-mini-bar" style="margin-top:8px;">
                  <div class="ps-mini-fill" style="width:${barW}%"></div>
                </div>
              </div>
            </button>
          `;
        }).join('')}
      </div>
    `;

    document.getElementById('psRefreshBtn')?.addEventListener('click', () => loadStatusData(false));
    document.getElementById('psManageAllBtn')?.addEventListener('click', () => openManagerModal('total'));
    box.querySelectorAll('.ps-card').forEach(card => {
      card.addEventListener('click', () => openManagerModal(card.dataset.psKey || 'total'));
    });
  }

  // =========================================================
  // 4. INTERACTIVE PROGRAM STATUS MANAGER MODAL
  // =========================================================
  async function updateItemStatus(item, patch, onSuccess) {
    const prev = {
      result_status: item.result_status,
      is_double_entered: item.is_double_entered,
      is_locked: item.is_locked
    };

    Object.assign(item, patch);
    renderDashboard();
    if (onSuccess) onSuccess();

    try {
      const { error } = await db.from('items').update(patch).eq('id', item.id);
      if (error) throw error;
      notify(`Updated status for "${item.name}"!`);
    } catch (err) {
      Object.assign(item, prev);
      renderDashboard();
      if (onSuccess) onSuccess();
      notify('Error: ' + err.message, true);
    }
  }

  function openManagerModal(initialFilter = 'total') {
    document.getElementById('psModalWrap')?.remove();
    let currentFilter = initialFilter;

    const wrap = document.createElement('div');
    wrap.id = 'psModalWrap';
    wrap.className = 'ps-backdrop';
    wrap.innerHTML = `
      <div class="ps-modal">
        <div class="ps-modal-head">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:900;">🎛️ ${wingIcon} ${activeWing} Program Status Manager</h3>
            <p style="margin:3px 0 0;font-size:12px;opacity:0.75;">
              Update program stages (Draft, Checked to Publish, Published) and toggle Double Entered or Locked
            </p>
          </div>
          <button type="button" id="psCloseModal"
            style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div class="ps-modal-tools">
          <input id="psSearchInput" type="text" placeholder="Search program name or category..."
            style="width:100%;border:1.5px solid #cbd5e1;border-radius:11px;padding:8px 12px;font-size:13px;box-sizing:border-box;" />
          <div id="psFilterPills" class="ps-filter-pills"></div>
        </div>

        <div id="psModalList" class="ps-modal-body"></div>
      </div>
    `;
    document.body.appendChild(wrap);

    const searchInp = document.getElementById('psSearchInput');
    const pillsEl = document.getElementById('psFilterPills');
    const listEl = document.getElementById('psModalList');

    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('psCloseModal').onclick = () => wrap.remove();

    function renderModalContent() {
      const counts = computeCounts();
      pillsEl.innerHTML = METRICS.map(m => `
        <button type="button" class="ps-fpill ${currentFilter === m.key ? 'active' : ''}" data-fk="${m.key}">
          ${m.icon} ${esc(m.label)} (${counts[m.key] || 0})
        </button>
      `).join('');

      pillsEl.querySelectorAll('.ps-fpill').forEach(btn => {
        btn.onclick = () => {
          currentFilter = btn.dataset.fk;
          renderModalContent();
        };
      });

      const q = (searchInp.value || '').trim().toLowerCase();
      const filtered = itemsCache.filter(item => {
        if (!matchesFilter(item, currentFilter)) return false;
        if (!q) return true;
        const cat = catsById[String(item.category_id)];
        const hay = `${item.name || ''} ${cat ? cat.name : ''} ${cat ? cat.code : ''}`.toLowerCase();
        return hay.includes(q);
      });

      if (filtered.length === 0) {
        listEl.innerHTML = `
          <div style="text-align:center;padding:34px 12px;opacity:0.7;font-size:13px;">
            No programs found in this status filter.
          </div>
        `;
        return;
      }

      listEl.innerHTML = filtered.map(item => {
        const st = getEffectiveStatus(item);
        const cat = catsById[String(item.category_id)];
        const resCount = resultCountByItem[String(item.id)] || 0;
        const dbl = Boolean(item.is_double_entered);
        const locked = Boolean(item.is_locked);

        return `
          <div class="ps-item-row" data-item-id="${esc(item.id)}">
            <div style="min-width:190px;flex:1;">
              <div style="font-weight:800;font-size:13.5px;">${esc(item.name)}</div>
              <div style="font-size:11.5px;opacity:0.75;margin-top:2px;">
                ${cat ? esc(cat.name) + (cat.code ? ' (' + esc(cat.code) + ')' : '') : 'General'}
                &nbsp;•&nbsp; ${resCount > 0 ? `${resCount} result${resCount > 1 ? 's' : ''} entered` : 'No results yet'}
              </div>
            </div>
            <div class="ps-row-controls">
              <select class="ps-status-sel" data-act="status">
                <option value="not_entered" ${st === 'not_entered' ? 'selected' : ''}>📋 Not entered</option>
                <option value="entering" ${st === 'entering' ? 'selected' : ''}>✍️ Entering... (Draft)</option>
                <option value="checked" ${st === 'checked' ? 'selected' : ''}>✅ Checked to Publish</option>
                <option value="published" ${st === 'published' ? 'selected' : ''}>🚀 Published</option>
              </select>
              <button type="button" class="ps-flag-btn ${dbl ? 'dbl-on' : ''}" data-act="double" title="Toggle Double Entered">
                🔁 ${dbl ? 'Double: Yes' : 'Double'}
              </button>
              <button type="button" class="ps-flag-btn ${locked ? 'lock-on' : ''}" data-act="lock" title="Toggle Locked">
                ${locked ? '🔒 Locked' : '🔓 Lock'}
              </button>
            </div>
          </div>
        `;
      }).join('');

      listEl.querySelectorAll('.ps-item-row').forEach(row => {
        const item = itemsCache.find(it => String(it.id) === row.dataset.itemId);
        if (!item) return;

        row.querySelector('[data-act="status"]').onchange = e => {
          updateItemStatus(item, { result_status: e.target.value }, renderModalContent);
        };
        row.querySelector('[data-act="double"]').onclick = () => {
          updateItemStatus(item, { is_double_entered: !item.is_double_entered }, renderModalContent);
        };
        row.querySelector('[data-act="lock"]').onclick = () => {
          updateItemStatus(item, { is_locked: !item.is_locked }, renderModalContent);
        };
      });
    }

    searchInp.addEventListener('input', renderModalContent);
    renderModalContent();
  }

  // =========================================================
  // 5. BOOTSTRAP & AUTO-SYNC
  // =========================================================
  function boot() {
    injectStyles();
    renderDashboard();
    loadStatusData(true);

    // Ensure clean positioning after point-rules.js & fest-branding.js mount
    setTimeout(() => {
      ensureMountPoint();
      loadStatusData(true);
    }, 650);

    // Silently refresh counts whenever returning to "1. Fest Info" tab
    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (btn && /1\.\s*Fest Info/i.test(btn.textContent || '')) {
        loadStatusData(true);
      }
    });

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) setTimeout(() => loadStatusData(true), 350);
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();