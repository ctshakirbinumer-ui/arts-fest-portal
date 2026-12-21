// reg-timer-ticker.js
// 1) Scheduled Registration Auto-Close Timer (Admin sets Date & Time -> Live Countdown -> Automatic DB & UI Lock on expiry)
// 2) Live Breaking News Scrolling Ticker (Admin publishes/edits/toggles -> Instant TV-style bottom ticker on Team & Public Portals)
// 3) 100% English Admin UI Labels (including automatic English conversion for native Malayalam headings/empty states)
(function () {
  if (window.__rttModuleLoaded) return;
  window.__rttModuleLoaded = true;

  const path = window.location.pathname.toLowerCase();
  const isAdminPage = path.includes('admin');
  const isTeamPage = path.includes('team') && !isAdminPage;
  const isPublicPage = !isAdminPage && !isTeamPage;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';

  const RT_CHANNEL = 'fest-timer-ticker-sync-v1';
  const LOCK_RT_CHANNEL = 'fest-instant-lock-sync-v1';
  const BC_TICKER = 'fest_rtt_bc_v1';
  const BC_LOCK = 'fest_instant_lock_bc_v1';
  const LS_LOCK_PING = 'fest_ils_last_ping';
  const LS_RTT_PING = 'fest_rtt_last_ping';

  let bcRtt = null;
  let bcLock = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bcRtt = new BroadcastChannel(BC_TICKER);
      bcLock = new BroadcastChannel(BC_LOCK);
    }
  } catch (_) {}

  const state = {
    serverOffsetMs: 0,
    teams: [],
    teamsById: {},
    schedules: [],
    announcements: [],
    activeTeamId: '',
    editingAnnId: null,
    tickerMinimized: false,
    tickerLastSig: '',
    closingInFlight: false,
    rtChannel: null,
    lockRtChannel: null
  };

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else if (isError) alert(msg);
  }

  function serverNowMs() {
    return Date.now() + state.serverOffsetMs;
  }

  function syncServerClock(isoStr) {
    if (!isoStr) return;
    const ms = Date.parse(isoStr);
    if (Number.isFinite(ms)) state.serverOffsetMs = ms - Date.now();
  }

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

  async function restRequest(endpoint, opts = {}) {
    const { baseUrl, apiKey } = getSupaCreds();
    if (!baseUrl || !apiKey) return { ok: false, status: 0, data: null };
    try {
      const token = opts.useAuth ? await getAuthBearer() : apiKey;
      const headers = Object.assign({
        apikey: apiKey,
        Authorization: 'Bearer ' + (token || apiKey),
        'Cache-Control': 'no-cache, no-store, must-revalidate'
      }, opts.headers || {});
      if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';

      const res = await window.fetch(`${baseUrl}/rest/v1/${endpoint}`, {
        method: opts.method || 'GET',
        cache: 'no-store',
        headers,
        body: opts.body ? JSON.stringify(opts.body) : undefined
      });

      const dateHdr = res.headers && res.headers.get('date');
      if (dateHdr) syncServerClock(dateHdr);

      if (!res.ok) {
        let errTxt = '';
        try { errTxt = await res.text(); } catch (_) {}
        return { ok: false, status: res.status, error: errTxt, data: null };
      }
      if (res.status === 204) return { ok: true, status: 204, data: null };
      const text = await res.text();
      return { ok: true, status: res.status, data: text ? JSON.parse(text) : null };
    } catch (e) {
      return { ok: false, status: 0, error: String(e && e.message || e), data: null };
    }
  }

  function formatDateTimeIN(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true
    });
  }

  function toLocalInputValue(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    if (Number.isNaN(d.getTime())) return '';
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function formatCountdown(msRemaining) {
    const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
    const days = Math.floor(totalSec / 86400);
    const hrs = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = n => String(n).padStart(2, '0');
    if (days > 0) return `${days}d ${pad(hrs)}h ${pad(mins)}m ${pad(secs)}s`;
    return `${pad(hrs)}h ${pad(mins)}m ${pad(secs)}s`;
  }

  function describeScope(sc) {
    const parts = [];
    if (sc.wing === 'Sports') {
      if (sc.lock_sports) parts.push('⚽ Sports');
    } else {
      if (sc.lock_stage) parts.push('🎭 Stage');
      if (sc.lock_non_stage) parts.push('✍️ Non-Stage');
    }
    if (sc.lock_students) parts.push('👤 Students');
    return parts.join(' • ') || 'Registration';
  }

  // =========================================================
  // 0. ADMIN NATIVE MALAYALAM UI -> ENGLISH CONVERTER
  //    Cleanly replaces native Malayalam UI headings, labels & empty messages
  //    in 5. Participants and 6. Registration & Codes (never touches user data!)
  // =========================================================
  const NATIVE_ML_UI_REPLACEMENTS = [
    [/മത്സരാർത്ഥികളുടെ\s+രജിസ്ട്രേഷൻ\s*\(\s*Participants\s*&\s*Admission\s*No\s*\)/g, 'Participant Registration (Participants & Admission No)'],
    [/മത്സരാർത്ഥികളുടെ\s+രജിസ്ട്രേഷൻ/g, 'Participant Registration'],
    [/2\.\s*മത്സരാർത്ഥി\s*\(\s*Admission\s*No\s*\)/g, '2. Participant (Admission No)'],
    [/മത്സരാർത്ഥി\s*\(\s*Admission\s*No\s*\)/g, 'Participant (Admission No)'],
    [/രജിസ്ട്രേഷനുകൾ\s+ഒന്നും\s+കണ്ടെത്തിയില്ല\.?/g, 'No registrations found.']
  ];

  function translateNativeAdminUiToEnglish() {
    if (!isAdminPage || !document.body) return;
    const targets = document.querySelectorAll(
      '#section-participants h1, #section-participants h2, #section-participants h3, #section-participants label, ' +
      '#section-registrations h1, #section-registrations h2, #section-registrations h3, #section-registrations label, #section-registrations td, ' +
      '#section-registration h1, #section-registration h2, #section-registration h3, #section-registration label, #section-registration td, ' +
      '#section-codes h1, #section-codes h2, #section-codes h3, #section-codes label, #section-codes td, ' +
      'main h1, main h2, main h3, main label, main td'
    );

    for (let i = 0; i < targets.length; i++) {
      const el = targets[i];
      if (!el || el.closest('#rttAdminNewsHost, #rttNewsModalWrap, #arafAllTeamsRoot, #arafQuickRegRoot')) continue;
      const raw = el.textContent || '';
      if (!/[\u0D00-\u0D7F]/.test(raw)) continue;

      // Only modify leaf text nodes matching our exact UI labels
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        let val = node.nodeValue || '';
        if (!/[\u0D00-\u0D7F]/.test(val)) continue;
        let next = val;
        for (let r = 0; r < NATIVE_ML_UI_REPLACEMENTS.length; r++) {
          next = next.replace(NATIVE_ML_UI_REPLACEMENTS[r][0], NATIVE_ML_UI_REPLACEMENTS[r][1]);
        }
        if (next !== val) node.nodeValue = next;
      }
    }
  }

  // =========================================================
  // 1. REALTIME BROADCAST HELPERS
  // =========================================================
  function connectBroadcastChannels() {
    if (typeof db === 'undefined' || !db || typeof db.channel !== 'function') return;
    if (!state.rtChannel) {
      try {
        state.rtChannel = db
          .channel(RT_CHANNEL, { config: { broadcast: { self: false } } })
          .on('broadcast', { event: 'rtt_changed' }, () => {
            refreshAllData();
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'fest_reg_schedules' }, () => {
            refreshAllData();
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'fest_announcements' }, () => {
            refreshAllData();
          })
          .subscribe(status => {
            if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              state.rtChannel = null;
              setTimeout(connectBroadcastChannels, 2500);
            }
          });
      } catch (_) {}
    }
    if (!state.lockRtChannel) {
      try {
        state.lockRtChannel = db.channel(LOCK_RT_CHANNEL, { config: { broadcast: { self: false } } });
        state.lockRtChannel.subscribe();
      } catch (_) {}
    }
  }

  function pingAllPortals(kind, alsoPingLocks = false) {
    const payload = { ts: Date.now(), kind, nonce: Math.random().toString(36).slice(2, 8) };
    try { if (bcRtt) bcRtt.postMessage(payload); } catch (_) {}
    try { localStorage.setItem(LS_RTT_PING, JSON.stringify(payload)); } catch (_) {}
    if (state.rtChannel) {
      try { state.rtChannel.send({ type: 'broadcast', event: 'rtt_changed', payload }); } catch (_) {}
    }

    if (alsoPingLocks) {
      try { if (bcLock) bcLock.postMessage(payload); } catch (_) {}
      try { localStorage.setItem(LS_LOCK_PING, JSON.stringify(payload)); } catch (_) {}
      if (state.lockRtChannel) {
        try { state.lockRtChannel.send({ type: 'broadcast', event: 'lock_changed', payload }); } catch (_) {}
      }
      if (typeof window.__aspClearReadCache === 'function') window.__aspClearReadCache();
    }
  }

  if (bcRtt) {
    bcRtt.onmessage = () => refreshAllData();
  }
  window.addEventListener('storage', e => {
    if (e.key === LS_RTT_PING) refreshAllData();
  });

  // =========================================================
  // 2. SERVER-VERIFIED AUTO-CLOSE TRIGGER
  // =========================================================
  async function runServerAutoCloseCheck(announce = true) {
    if (state.closingInFlight) return null;
    state.closingInFlight = true;
    try {
      const res = await restRequest('rpc/apply_expired_reg_schedules', { method: 'POST', body: {} });
      if (res.ok && res.data) {
        if (res.data.server_now) syncServerClock(res.data.server_now);
        const closedCnt = Number(res.data.closed_schedules || 0);
        if (closedCnt > 0) {
          pingAllPortals('auto_closed', true);
          if (announce) {
            notify('⏰ Deadline reached! Registration has been automatically locked.', true);
          }
          if (isAdminPage && typeof window.loadTeams === 'function') {
            try { window.loadTeams(); } catch (_) {}
          }
          await refreshAllData(true);
        }
        return res.data;
      }
      return null;
    } finally {
      state.closingInFlight = false;
    }
  }

  // =========================================================
  // 3. SHARED DATA LOADER
  // =========================================================
  async function refreshAllData(skipAutoCloseCheck = false) {
    const reqs = [
      restRequest('fest_announcements?select=*&order=sort_order.asc,created_at.desc')
    ];
    if (isAdminPage || isTeamPage) {
      reqs.push(restRequest('fest_reg_schedules?select=*&order=close_at.asc'));
      reqs.push(restRequest('teams?select=id,name,code&order=name.asc'));
    }

    const [annRes, schRes, tmRes] = await Promise.all(reqs);

    if (annRes && annRes.ok && Array.isArray(annRes.data)) {
      state.announcements = annRes.data;
    }
    if (schRes && schRes.ok && Array.isArray(schRes.data)) {
      state.schedules = schRes.data;
    }
    if (tmRes && tmRes.ok && Array.isArray(tmRes.data)) {
      state.teams = tmRes.data;
      state.teamsById = {};
      tmRes.data.forEach(t => { state.teamsById[String(t.id)] = t; });
    }

    if (!skipAutoCloseCheck && (isAdminPage || isTeamPage)) {
      const now = serverNowMs();
      const hasExpired = state.schedules.some(s => s.is_active && !s.auto_closed && Date.parse(s.close_at) <= now);
      if (hasExpired) {
        await runServerAutoCloseCheck(true);
        return;
      }
    }

    if (isAdminPage) {
      mountAdminPanels();
      translateNativeAdminUiToEnglish();
    } else if (isTeamPage) {
      renderTeamCountdownBanner();
      renderBottomTicker();
    } else if (isPublicPage) {
      renderBottomTicker();
    }
  }

  // =========================================================
  // 4. STYLES (TICKER + COUNTDOWN + ADMIN PANELS)
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('rttAllStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'rttAllStyles';
      style.textContent = `
        body.rtt-has-ticker {
          padding-bottom: 52px !important;
        }
        #rttTickerBar {
          position: fixed !important;
          left: 0 !important;
          right: 0 !important;
          bottom: 0 !important;
          z-index: 99990 !important;
          height: 44px;
          background: linear-gradient(90deg, #0b1120 0%, #111827 50%, #0b1120 100%) !important;
          border-top: 2px solid #dc2626 !important;
          box-shadow: 0 -8px 28px rgba(0, 0, 0, 0.35);
          display: flex !important;
          align-items: center;
          overflow: hidden;
          font-family: 'Plus Jakarta Sans', 'Noto Sans Malayalam', system-ui, -apple-system, sans-serif;
          color: #ffffff;
        }
        #rttTickerBar.rtt-theme-blue { border-top-color: #2563eb !important; }
        #rttTickerBar.rtt-theme-amber { border-top-color: #d97706 !important; }
        #rttTickerBar.rtt-theme-green { border-top-color: #16a34a !important; }

        .rtt-badge-box {
          flex-shrink: 0;
          height: 100%;
          padding: 0 15px 0 13px;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          font-size: 11.5px;
          font-weight: 900;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          background: linear-gradient(135deg, #dc2626 0%, #991b1b 100%);
          position: relative;
          z-index: 3;
          box-shadow: 6px 0 16px rgba(0, 0, 0, 0.45);
        }
        .rtt-badge-box.blue { background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); }
        .rtt-badge-box.amber { background: linear-gradient(135deg, #d97706 0%, #b45309 100%); }
        .rtt-badge-box.green { background: linear-gradient(135deg, #16a34a 0%, #15803d 100%); }

        .rtt-live-dot {
          width: 8px;
          height: 8px;
          border-radius: 999px;
          background: #ffffff;
          box-shadow: 0 0 0 0 rgba(255, 255, 255, 0.9);
          animation: rttPulse 1.3s ease-in-out infinite !important;
        }
        @keyframes rttPulse {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.35); opacity: 0.45; }
        }

        .rtt-viewport {
          flex: 1 1 auto;
          min-width: 0;
          height: 100%;
          overflow: hidden;
          display: flex;
          align-items: center;
          position: relative;
        }
        .rtt-track {
          display: inline-flex;
          align-items: center;
          white-space: nowrap;
          will-change: transform;
          animation: rttMarquee var(--rtt-dur, 26s) linear infinite !important;
        }
        #rttTickerBar:hover .rtt-track,
        #rttTickerBar:active .rtt-track {
          animation-play-state: paused !important;
        }
        @keyframes rttMarquee {
          0% { transform: translate3d(0, 0, 0); }
          100% { transform: translate3d(-50%, 0, 0); }
        }

        .rtt-item {
          display: inline-flex;
          align-items: center;
          gap: 9px;
          padding-right: 36px;
          font-size: 13.5px;
          font-weight: 700;
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }
        .rtt-item-tag {
          display: inline-flex;
          align-items: center;
          padding: 2px 8px;
          border-radius: 6px;
          font-size: 10.5px;
          font-weight: 900;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          background: #dc2626;
        }
        .rtt-item-tag.blue { background: #2563eb; }
        .rtt-item-tag.amber { background: #d97706; }
        .rtt-item-tag.green { background: #16a34a; }
        .rtt-sep {
          color: #facc15 !important;
          -webkit-text-fill-color: #facc15 !important;
          font-weight: 900;
          margin-left: 16px;
        }

        .rtt-controls {
          flex-shrink: 0;
          height: 100%;
          padding: 0 8px;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: #0b1120;
          border-left: 1px solid rgba(148, 163, 184, 0.22);
          z-index: 3;
        }
        html body button.rtt-min-btn[type="button"] {
          border: 1px solid rgba(255, 255, 255, 0.22) !important;
          background: rgba(255, 255, 255, 0.08) !important;
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
          width: 28px;
          height: 28px;
          border-radius: 8px;
          font-size: 13px;
          font-weight: 900;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }

        #rttTickerMiniPill {
          position: fixed !important;
          right: 14px !important;
          bottom: 14px !important;
          z-index: 99990 !important;
          border: none !important;
          border-radius: 999px !important;
          padding: 9px 15px !important;
          background: linear-gradient(135deg, #dc2626, #991b1b) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          font-size: 12px !important;
          font-weight: 900 !important;
          cursor: pointer;
          box-shadow: 0 10px 26px rgba(220, 38, 38, 0.45);
          display: inline-flex;
          align-items: center;
          gap: 7px;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
        }

        #rttTeamCountdownBar {
          margin: 10px 0 14px;
          padding: 11px 16px;
          border-radius: 15px;
          border: 1.5px solid #93c5fd;
          background: linear-gradient(135deg, #eff6ff 0%, #eef2ff 100%);
          color: #1e3a8a;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          font-family: 'Plus Jakarta Sans', 'Noto Sans Malayalam', system-ui, sans-serif;
        }
        #rttTeamCountdownBar.warn {
          border-color: #f59e0b;
          background: linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%);
          color: #92400e;
        }
        #rttTeamCountdownBar.urgent {
          border-color: #dc2626;
          background: linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%);
          color: #991b1b;
        }
        body.fest-dark #rttTeamCountdownBar {
          background: rgba(30, 58, 138, 0.32);
          border-color: #3b82f6;
          color: #dbeafe;
        }
        body.fest-dark #rttTeamCountdownBar.urgent {
          background: rgba(153, 27, 27, 0.38);
          border-color: #ef4444;
          color: #fecaca;
        }
        .rtt-cd-clock {
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          font-size: 16px;
          font-weight: 900;
          padding: 5px 12px;
          border-radius: 10px;
          background: #1e3a8a;
          color: #ffffff;
          letter-spacing: 0.04em;
          white-space: nowrap;
        }
        #rttTeamCountdownBar.warn .rtt-cd-clock { background: #b45309; }
        #rttTeamCountdownBar.urgent .rtt-cd-clock { background: #dc2626; }

        .rtt-admin-card {
          margin: 14px 0 18px;
          padding: 18px 20px;
          border-radius: 20px;
          background: #ffffff;
          border: 1.5px solid #e2e8f0;
          box-shadow: 0 10px 28px -18px rgba(15, 23, 42, 0.16);
          font-family: 'Plus Jakarta Sans', 'Noto Sans Malayalam', system-ui, sans-serif;
          color: #0f172a;
        }
        body.fest-dark .rtt-admin-card {
          background: #0f172a;
          border-color: #334155;
          color: #f8fafc;
        }
        .rtt-card-title {
          margin: 0;
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 17.5px;
          font-weight: 900;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .rtt-card-sub {
          margin: 3px 0 14px;
          font-size: 12px;
          opacity: 0.76;
          font-weight: 600;
        }
        .rtt-form-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
          gap: 10px;
          margin-bottom: 12px;
        }
        .rtt-lbl {
          display: block;
          font-size: 11px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          opacity: 0.75;
          margin-bottom: 4px;
        }
        .rtt-inp, .rtt-sel {
          width: 100% !important;
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 10px !important;
          padding: 8px 10px !important;
          font-size: 12.5px !important;
          font-weight: 700 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          outline: none;
          box-sizing: border-box;
          font-family: inherit;
        }
        body.fest-dark .rtt-inp, body.fest-dark .rtt-sel {
          background: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
        }
        .rtt-chk-row {
          display: flex;
          flex-wrap: wrap;
          gap: 12px;
          align-items: center;
          margin: 8px 0 12px;
          padding: 9px 12px;
          border-radius: 12px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          font-size: 12.5px;
          font-weight: 800;
        }
        body.fest-dark .rtt-chk-row { background: #1e293b; border-color: #334155; }
        .rtt-chk-row label {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          cursor: pointer;
        }
        .rtt-btn-row {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          align-items: center;
        }
        html body button.rtt-btn[type="button"] {
          border: 1px solid #cbd5e1 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          padding: 8px 14px;
          border-radius: 10px;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
        }
        body.fest-dark button.rtt-btn[type="button"] {
          background: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }
        html body button.rtt-btn.primary[type="button"] {
          border: none !important;
          background: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.rtt-btn.success[type="button"] {
          border: none !important;
          background: linear-gradient(135deg, #059669, #047857) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.rtt-btn.danger[type="button"] {
          border: none !important;
          background: linear-gradient(135deg, #dc2626, #b91c1c) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.rtt-btn.mini[type="button"] {
          padding: 4.5px 9px;
          font-size: 11px;
          border-radius: 8px;
        }

        .rtt-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
          margin-top: 14px;
        }
        .rtt-row-item {
          padding: 10px 13px;
          border-radius: 13px;
          border: 1.5px solid #e2e8f0;
          background: #f8fafc;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .rtt-row-item.active-timer {
          border-color: #93c5fd;
          background: #eff6ff;
        }
        .rtt-row-item.closed-timer {
          border-color: #cbd5e1;
          opacity: 0.78;
        }
        body.fest-dark .rtt-row-item { background: #1e293b; border-color: #334155; }
        body.fest-dark .rtt-row-item.active-timer { background: rgba(37, 99, 235, 0.18); border-color: #60a5fa; }

        .rtt-pill {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 2.5px 9px;
          border-radius: 999px;
          font-size: 10.5px;
          font-weight: 900;
          white-space: nowrap;
        }
        .rtt-pill.red { background: #fee2e2; color: #b91c1c; }
        .rtt-pill.blue { background: #dbeafe; color: #1d4ed8; }
        .rtt-pill.amber { background: #fef3c7; color: #92400e; }
        .rtt-pill.green { background: #dcfce7; color: #166534; }
        .rtt-pill.slate { background: #e2e8f0; color: #334155; }

        html body button#rttQuickNewsBtn[type="button"] {
          border: none !important;
          background: linear-gradient(135deg, #dc2626, #b91c1c) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          padding: 6.5px 13px;
          border-radius: 999px;
          font-size: 12px;
          font-weight: 900;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
        }

        #rttNewsModalWrap {
          position: fixed !important;
          inset: 0 !important;
          z-index: 2147483600 !important;
          background: rgba(2, 6, 23, 0.76) !important;
          backdrop-filter: blur(6px) !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          padding: 14px !important;
        }
        .rtt-news-modal {
          width: 100%;
          max-width: 780px;
          max-height: 90vh;
          overflow-y: auto;
          background: #ffffff;
          border-radius: 22px;
          padding: 18px 20px;
          box-shadow: 0 28px 70px rgba(0, 0, 0, 0.5);
        }
        body.fest-dark .rtt-news-modal { background: #0f172a; border: 1px solid #334155; color: #f8fafc; }

        @media print {
          #rttTickerBar, #rttTickerMiniPill, #rttTeamCountdownBar { display: none !important; }
          body.rtt-has-ticker { padding-bottom: 0 !important; }
        }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 5. BOTTOM BREAKING NEWS TICKER RENDERER (TEAM & PUBLIC PORTALS)
  // =========================================================
  function getVisibleAnnouncementsForPortal() {
    const portalKey = isTeamPage ? 'team' : 'public';
    const now = serverNowMs();
    return state.announcements.filter(a => {
      if (!a || !a.is_active) return false;
      if (!String(a.message || '').trim()) return false;
      const target = String(a.target_portal || 'both').toLowerCase();
      if (target !== 'both' && target !== portalKey) return false;
      const w = String(a.wing || 'All');
      if (w !== 'All' && w.toLowerCase() !== activeWing.toLowerCase()) return false;
      if (a.expires_at && Date.parse(a.expires_at) <= now) return false;
      return true;
    });
  }

  function renderBottomTicker() {
    if (isAdminPage) return;
    injectStyles();

    const items = getVisibleAnnouncementsForPortal();
    const existingBar = document.getElementById('rttTickerBar');
    const existingMini = document.getElementById('rttTickerMiniPill');

    if (!items.length) {
      existingBar?.remove();
      existingMini?.remove();
      document.body.classList.remove('rtt-has-ticker');
      state.tickerLastSig = '';
      return;
    }

    const sig = `${state.tickerMinimized ? 'M' : 'F'}::` + items.map(a => `${a.id}:${a.badge_text}:${a.badge_style}:${a.message}`).join('|');
    if (state.tickerLastSig === sig && (existingBar || existingMini)) return;
    state.tickerLastSig = sig;

    if (state.tickerMinimized) {
      existingBar?.remove();
      document.body.classList.remove('rtt-has-ticker');
      let pill = existingMini;
      if (!pill) {
        pill = document.createElement('button');
        pill.id = 'rttTickerMiniPill';
        pill.type = 'button';
        document.body.appendChild(pill);
      }
      pill.innerHTML = `<span class="rtt-live-dot"></span><span>📢 Breaking News (${items.length})</span>`;
      pill.onclick = () => {
        state.tickerMinimized = false;
        state.tickerLastSig = '';
        renderBottomTicker();
      };
      return;
    }

    existingMini?.remove();
    document.body.classList.add('rtt-has-ticker');

    const primary = items[0];
    const primaryStyle = ['red', 'blue', 'amber', 'green'].includes(primary.badge_style) ? primary.badge_style : 'red';
    const totalChars = items.reduce((sum, a) => sum + String(a.message || '').length + String(a.badge_text || '').length + 10, 0);
    const durSec = Math.max(18, Math.min(85, Math.round(totalChars * 0.28)));

    const itemsHtml = items.map(a => {
      const stCls = ['red', 'blue', 'amber', 'green'].includes(a.badge_style) ? a.badge_style : 'red';
      return `
        <span class="rtt-item">
          <span class="rtt-item-tag ${stCls}">${esc(a.badge_text || 'BREAKING')}</span>
          <span>${esc(a.message)}</span>
          <span class="rtt-sep">★</span>
        </span>
      `;
    }).join('');

    let bar = existingBar;
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'rttTickerBar';
      document.body.appendChild(bar);
    }
    bar.className = `rtt-theme-${primaryStyle}`;
    bar.style.setProperty('--rtt-dur', `${durSec}s`);
    bar.innerHTML = `
      <div class="rtt-badge-box ${primaryStyle}">
        <span class="rtt-live-dot"></span>
        <span>${esc(primary.badge_text || 'BREAKING NEWS')}</span>
      </div>
      <div class="rtt-viewport" title="Hover to pause">
        <div class="rtt-track">${itemsHtml}${itemsHtml}</div>
      </div>
      <div class="rtt-controls">
        <button type="button" class="rtt-min-btn" id="rttHideTickerBtn" title="Minimize ticker">▾</button>
      </div>
    `;

    const hideBtn = document.getElementById('rttHideTickerBtn');
    if (hideBtn) {
      hideBtn.onclick = () => {
        state.tickerMinimized = true;
        state.tickerLastSig = '';
        renderBottomTicker();
      };
    }
  }

  // =========================================================
  // 6. TEAM PORTAL LIVE AUTO-CLOSE COUNTDOWN BANNER
  // =========================================================
  function isTeamLoginVisible() {
    const pwd = document.querySelector('input[type="password"]');
    return Boolean(pwd && pwd.offsetParent !== null);
  }

  function detectTeamPortalTeamId() {
    if (isTeamLoginVisible()) return '';
    if (state.activeTeamId && state.teamsById[state.activeTeamId]) return state.activeTeamId;

    if (typeof window.fpDetectActiveTeam === 'function' && state.teams.length) {
      try {
        const hit = window.fpDetectActiveTeam(state.teams);
        if (hit && hit.id) { state.activeTeamId = String(hit.id); return state.activeTeamId; }
      } catch (_) {}
    }

    const directId =
      window.__FP_ACTIVE_TEAM_ID ||
      sessionStorage.getItem('rac_active_team_id') ||
      sessionStorage.getItem('team_id') ||
      sessionStorage.getItem('active_team_id') ||
      localStorage.getItem('rac_active_team_id');
    if (directId) { state.activeTeamId = String(directId); return state.activeTeamId; }

    const bodyText = String((document.body && document.body.innerText) || '');
    const codeMatch = bodyText.match(/Code:\s*([A-Za-z0-9_-]{2,20})/i);
    if (codeMatch && codeMatch[1] && state.teams.length) {
      const c = codeMatch[1].trim().toLowerCase();
      const hit = state.teams.find(t => String(t.code || '').trim().toLowerCase() === c);
      if (hit) { state.activeTeamId = String(hit.id); return state.activeTeamId; }
    }
    return '';
  }

  function getActiveScheduleForTeam() {
    const myTid = detectTeamPortalTeamId();
    const list = state.schedules.filter(s => {
      if (!s || !s.is_active || s.auto_closed) return false;
      if (String(s.wing || 'Arts').toLowerCase() !== activeWing.toLowerCase()) return false;
      if (!s.team_id) return true;
      return myTid && String(s.team_id) === String(myTid);
    });
    if (!list.length) return null;
    list.sort((a, b) => Date.parse(a.close_at) - Date.parse(b.close_at));
    return list[0];
  }

  function renderTeamCountdownBanner() {
    if (!isTeamPage) return;
    if (isTeamLoginVisible()) {
      document.getElementById('rttTeamCountdownBar')?.remove();
      return;
    }

    const sc = getActiveScheduleForTeam();
    const existing = document.getElementById('rttTeamCountdownBar');
    if (!sc) {
      existing?.remove();
      return;
    }

    const msLeft = Date.parse(sc.close_at) - serverNowMs();
    if (msLeft <= 0) {
      runServerAutoCloseCheck(true);
      existing?.remove();
      return;
    }

    let bar = existing;
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'rttTeamCountdownBar';
      const accessBar = Array.from(document.querySelectorAll('div, section')).find(el =>
        el.offsetParent !== null &&
        !el.closest('#tprStudioRoot') &&
        /Portal\s+Access:/i.test(el.textContent || '') &&
        (el.textContent || '').length < 280
      );
      if (accessBar && accessBar.parentElement) {
        accessBar.insertAdjacentElement('afterend', bar);
      } else {
        const mainEl = document.querySelector('main') || document.body;
        mainEl.insertBefore(bar, mainEl.firstChild);
      }
    }

    const urgency = msLeft <= 5 * 60 * 1000 ? 'urgent' : (msLeft <= 30 * 60 * 1000 ? 'warn' : '');
    bar.className = urgency;
    bar.innerHTML = `
      <div>
        <div style="font-size:13.5px;font-weight:900;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span>⏳ ${activeWing} Registration Auto-Close Timer Active</span>
          <span style="font-size:11.5px;opacity:0.85;font-weight:800;">(${esc(describeScope(sc))})</span>
        </div>
        <div style="font-size:11.8px;font-weight:700;opacity:0.86;margin-top:2px;">
          Closing Date &amp; Time: <strong>${esc(formatDateTimeIN(sc.close_at))}</strong>
          ${sc.note ? ` • ${esc(sc.note)}` : ''}
        </div>
      </div>
      <div class="rtt-cd-clock" id="rttTeamClockTxt">${esc(formatCountdown(msLeft))}</div>
    `;
  }

  // =========================================================
  // 7. ADMIN PANEL UI: AUTO-CLOSE TIMER CARD (IN "2. Teams & Pin") — 100% ENGLISH
  // =========================================================
  function renderAdminTimerCard(host) {
    if (!host) return;
    const wingSchedules = state.schedules.filter(s => String(s.wing || 'Arts').toLowerCase() === activeWing.toLowerCase());
    const activeList = wingSchedules.filter(s => s.is_active && !s.auto_closed);
    const closedList = wingSchedules.filter(s => s.auto_closed).slice(-5).reverse();

    const defaultDt = toLocalInputValue(new Date(serverNowMs() + 2 * 60 * 60 * 1000));
    const prevDt = host.querySelector('#rttCloseAtInp')?.value || defaultDt;
    const prevTeam = host.querySelector('#rttTargetTeamSel')?.value || '';
    const prevNote = host.querySelector('#rttScheduleNote')?.value || '';

    host.innerHTML = `
      <div class="rtt-admin-card">
        <h3 class="rtt-card-title">⏰ ${activeWing} Registration Auto-Close Timer (Date &amp; Time)</h3>
        <p class="rtt-card-sub">
          Set a scheduled closing date and time — team registration will automatically lock the exact moment the timer expires.
        </p>

        <div class="rtt-form-grid">
          <div>
            <label class="rtt-lbl">Target Team</label>
            <select id="rttTargetTeamSel" class="rtt-sel">
              <option value="">🌐 All Teams</option>
              ${state.teams.map(t => `<option value="${esc(t.id)}" ${prevTeam === String(t.id) ? 'selected' : ''}>🚩 ${esc(t.name)}${t.code ? ' (' + esc(t.code) + ')' : ''}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="rtt-lbl">Auto-Close Date &amp; Time</label>
            <input id="rttCloseAtInp" class="rtt-inp" type="datetime-local" value="${esc(prevDt)}" />
          </div>
          <div>
            <label class="rtt-lbl">Optional Note (Visible to Teams)</label>
            <input id="rttScheduleNote" class="rtt-inp" type="text" value="${esc(prevNote)}"
              placeholder="e.g. Final deadline — register before closing" />
          </div>
        </div>

        <div class="rtt-btn-row" style="margin-bottom:8px;">
          <span style="font-size:11px;font-weight:800;opacity:0.7;">Quick Presets:</span>
          <button type="button" class="rtt-btn mini" data-rtt-preset="30m">+30 Min</button>
          <button type="button" class="rtt-btn mini" data-rtt-preset="1h">+1 Hour</button>
          <button type="button" class="rtt-btn mini" data-rtt-preset="3h">+3 Hours</button>
          <button type="button" class="rtt-btn mini" data-rtt-preset="today6">Today 6:00 PM</button>
          <button type="button" class="rtt-btn mini" data-rtt-preset="tom5">Tomorrow 5:00 PM</button>
        </div>

        <div class="rtt-chk-row">
          <span style="font-size:11.5px;opacity:0.75;">Auto-Close When Time Ends:</span>
          ${isSports ? `
            <label><input type="checkbox" id="rttChkSports" checked /> ⚽ Sports Registration</label>
          ` : `
            <label><input type="checkbox" id="rttChkStage" checked /> 🎭 Stage Registration</label>
            <label><input type="checkbox" id="rttChkNonStage" checked /> ✍️ Non-Stage Registration</label>
          `}
          <label><input type="checkbox" id="rttChkStudents" checked /> 👤 Students (+ Add Student)</label>
        </div>

        <div class="rtt-btn-row">
          <button type="button" id="rttOpenAndStartBtn" class="rtt-btn success">🚀 Open Registration &amp; Start Auto-Close Timer</button>
          <button type="button" id="rttSaveTimerOnlyBtn" class="rtt-btn primary">⏰ Set Auto-Close Timer Only</button>
        </div>

        ${activeList.length > 0 ? `
          <div class="rtt-list">
            <div style="font-size:11.5px;font-weight:900;text-transform:uppercase;opacity:0.7;">Active Countdowns (${activeList.length}):</div>
            ${activeList.map(sc => {
              const tName = sc.team_id ? (state.teamsById[String(sc.team_id)]?.name || 'Team') : '🌐 All Teams';
              const msLeft = Math.max(0, Date.parse(sc.close_at) - serverNowMs());
              return `
                <div class="rtt-row-item active-timer">
                  <div>
                    <div style="font-weight:900;font-size:13px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                      <span>${esc(tName)}</span>
                      <span class="rtt-pill blue">${esc(describeScope(sc))}</span>
                    </div>
                    <div style="font-size:11.5px;font-weight:700;opacity:0.82;margin-top:2px;">
                      Closes: <strong>${esc(formatDateTimeIN(sc.close_at))}</strong>
                      ${sc.note ? ` • ${esc(sc.note)}` : ''}
                    </div>
                  </div>
                  <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
                    <span class="rtt-pill red" data-rtt-admin-cd="${esc(sc.close_at)}" style="font-family:monospace;font-size:12px;">
                      ⏳ ${esc(formatCountdown(msLeft))}
                    </span>
                    <button type="button" class="rtt-btn danger mini" data-rtt-del-sc="${esc(sc.id)}">✕ Cancel</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}

        ${closedList.length > 0 ? `
          <div class="rtt-list">
            <div style="font-size:11px;font-weight:900;text-transform:uppercase;opacity:0.65;">Recently Auto-Closed:</div>
            ${closedList.map(sc => {
              const tName = sc.team_id ? (state.teamsById[String(sc.team_id)]?.name || 'Team') : '🌐 All Teams';
              return `
                <div class="rtt-row-item closed-timer">
                  <div style="font-size:12px;font-weight:700;">
                    <span class="rtt-pill green">✅ Auto-Closed</span>
                    <strong style="margin-left:5px;">${esc(tName)}</strong> (${esc(describeScope(sc))}) — ${esc(formatDateTimeIN(sc.close_at))}
                  </div>
                  <button type="button" class="rtt-btn mini" data-rtt-del-sc="${esc(sc.id)}">🗑️ Remove</button>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}
      </div>
    `;

    host.querySelectorAll('[data-rtt-preset]').forEach(btn => {
      btn.onclick = () => {
        const inp = host.querySelector('#rttCloseAtInp');
        if (!inp) return;
        const p = btn.dataset.rttPreset;
        const d = new Date(serverNowMs());
        if (p === '30m') d.setMinutes(d.getMinutes() + 30);
        else if (p === '1h') d.setHours(d.getHours() + 1);
        else if (p === '3h') d.setHours(d.getHours() + 3);
        else if (p === 'today6') { d.setHours(18, 0, 0, 0); if (d.getTime() <= serverNowMs()) d.setDate(d.getDate() + 1); }
        else if (p === 'tom5') { d.setDate(d.getDate() + 1); d.setHours(17, 0, 0, 0); }
        inp.value = toLocalInputValue(d);
      };
    });

    async function saveSchedule(openTeamsFirst) {
      const rawDt = host.querySelector('#rttCloseAtInp')?.value;
      if (!rawDt) { notify('Please select a closing date and time.', true); return; }
      const targetDate = new Date(rawDt);
      if (Number.isNaN(targetDate.getTime()) || targetDate.getTime() <= serverNowMs() + 10000) {
        notify('Please select a future date and time.', true);
        return;
      }

      const teamId = host.querySelector('#rttTargetTeamSel')?.value || null;
      const note = (host.querySelector('#rttScheduleNote')?.value || '').trim();
      const lockStage = isSports ? false : Boolean(host.querySelector('#rttChkStage')?.checked);
      const lockNonStage = isSports ? false : Boolean(host.querySelector('#rttChkNonStage')?.checked);
      const lockSports = isSports ? Boolean(host.querySelector('#rttChkSports')?.checked) : false;
      const lockStudents = Boolean(host.querySelector('#rttChkStudents')?.checked);

      if (!lockStage && !lockNonStage && !lockSports && !lockStudents) {
        notify('Please check at least one option (Stage / Non-Stage / Sports / Students).', true);
        return;
      }

      if (openTeamsFirst) {
        const openRes = await restRequest('rpc/admin_open_teams_for_schedule', {
          method: 'POST',
          useAuth: true,
          body: {
            p_wing: activeWing,
            p_team_id: teamId,
            p_open_stage: lockStage,
            p_open_non_stage: lockNonStage,
            p_open_sports: lockSports,
            p_open_students: lockStudents
          }
        });
        if (!openRes.ok) {
          notify('Could not open teams: ' + (openRes.error || 'Please verify SQL setup in Supabase.'), true);
          return;
        }
      }

      const dupes = state.schedules.filter(s =>
        s.is_active && !s.auto_closed &&
        String(s.wing || 'Arts').toLowerCase() === activeWing.toLowerCase() &&
        String(s.team_id || '') === String(teamId || '')
      );
      for (const old of dupes) {
        await restRequest(`fest_reg_schedules?id=eq.${encodeURIComponent(old.id)}`, { method: 'DELETE', useAuth: true });
      }

      const ins = await restRequest('fest_reg_schedules', {
        method: 'POST',
        useAuth: true,
        headers: { Prefer: 'return=representation' },
        body: {
          wing: activeWing,
          team_id: teamId,
          close_at: targetDate.toISOString(),
          lock_stage: lockStage,
          lock_non_stage: lockNonStage,
          lock_sports: lockSports,
          lock_students: lockStudents,
          is_active: true,
          auto_closed: false,
          note
        }
      });

      if (!ins.ok) {
        notify('Could not save timer. Please verify SQL setup in Supabase.', true);
        return;
      }

      pingAllPortals('schedule_saved', openTeamsFirst);
      notify(openTeamsFirst
        ? `✅ Registration opened! It will auto-close on ${formatDateTimeIN(targetDate.toISOString())}.`
        : `⏰ Auto-close timer set for ${formatDateTimeIN(targetDate.toISOString())}.`);
      if (openTeamsFirst && typeof window.loadTeams === 'function') {
        try { window.loadTeams(); } catch (_) {}
      }
      await refreshAllData(true);
    }

    host.querySelector('#rttOpenAndStartBtn').onclick = () => saveSchedule(true);
    host.querySelector('#rttSaveTimerOnlyBtn').onclick = () => saveSchedule(false);

    host.querySelectorAll('[data-rtt-del-sc]').forEach(btn => {
      btn.onclick = async () => {
        await restRequest(`fest_reg_schedules?id=eq.${encodeURIComponent(btn.dataset.rttDelSc)}`, {
          method: 'DELETE',
          useAuth: true
        });
        pingAllPortals('schedule_deleted', false);
        notify('Timer removed.');
        await refreshAllData(true);
      };
    });
  }

  // =========================================================
  // 8. ADMIN PANEL UI: BREAKING NEWS TICKER MANAGER — 100% ENGLISH
  // =========================================================
  function renderBreakingNewsManager(host, isModal = false) {
    if (!host) return;
    const editing = state.editingAnnId
      ? state.announcements.find(a => String(a.id) === String(state.editingAnnId))
      : null;

    const badgeVal = editing ? (editing.badge_text || 'BREAKING NEWS') : 'BREAKING NEWS';
    const styleVal = editing ? (editing.badge_style || 'red') : 'red';
    const targetVal = editing ? (editing.target_portal || 'both') : 'both';
    const wingVal = editing ? (editing.wing || 'All') : 'All';
    const expVal = editing && editing.expires_at ? toLocalInputValue(editing.expires_at) : '';
    const msgVal = editing ? (editing.message || '') : '';

    const activeCount = state.announcements.filter(a => a.is_active && (!a.expires_at || Date.parse(a.expires_at) > serverNowMs())).length;

    host.innerHTML = `
      <div class="${isModal ? '' : 'rtt-admin-card'}">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
          <div>
            <h3 class="rtt-card-title">📢 Breaking News / Live Notification Ticker</h3>
            <p class="rtt-card-sub">
              Notifications published here will scroll live as a breaking news ticker at the bottom of the Team and Public portals.
              (Active Live: <strong>${activeCount}</strong>)
            </p>
          </div>
          ${isModal ? `<button type="button" id="rttModalCloseX" class="rtt-btn mini">✕ Close</button>` : ''}
        </div>

        <div class="rtt-form-grid">
          <div>
            <label class="rtt-lbl">Badge Label</label>
            <input id="rttAnnBadge" class="rtt-inp" type="text" list="rttBadgePresets" value="${esc(badgeVal)}" placeholder="BREAKING NEWS" />
            <datalist id="rttBadgePresets">
              <option value="BREAKING NEWS"></option>
              <option value="LIVE UPDATE"></option>
              <option value="IMPORTANT NOTICE"></option>
              <option value="RESULT ALERT"></option>
              <option value="STAGE CALL"></option>
              <option value="ANNOUNCEMENT"></option>
            </datalist>
          </div>
          <div>
            <label class="rtt-lbl">Badge Color</label>
            <select id="rttAnnStyle" class="rtt-sel">
              <option value="red" ${styleVal === 'red' ? 'selected' : ''}>🔴 Red (Breaking News)</option>
              <option value="blue" ${styleVal === 'blue' ? 'selected' : ''}>🔵 Blue (Live Update)</option>
              <option value="amber" ${styleVal === 'amber' ? 'selected' : ''}>🟠 Amber (Urgent Notice)</option>
              <option value="green" ${styleVal === 'green' ? 'selected' : ''}>🟢 Green (Result Alert)</option>
            </select>
          </div>
          <div>
            <label class="rtt-lbl">Show On Portal</label>
            <select id="rttAnnTarget" class="rtt-sel">
              <option value="both" ${targetVal === 'both' ? 'selected' : ''}>🌐 Both (Public &amp; Team Portals)</option>
              <option value="team" ${targetVal === 'team' ? 'selected' : ''}>👥 Team Portal Only</option>
              <option value="public" ${targetVal === 'public' ? 'selected' : ''}>📢 Public Portal Only</option>
            </select>
          </div>
          <div>
            <label class="rtt-lbl">Wing &amp; Optional Auto-Hide</label>
            <div style="display:flex;gap:6px;">
              <select id="rttAnnWing" class="rtt-sel" style="flex:0 0 84px;min-width:84px;">
                <option value="All" ${wingVal === 'All' ? 'selected' : ''}>All</option>
                <option value="Arts" ${wingVal === 'Arts' ? 'selected' : ''}>Arts</option>
                <option value="Sports" ${wingVal === 'Sports' ? 'selected' : ''}>Sports</option>
              </select>
              <input id="rttAnnExpires" class="rtt-inp" type="datetime-local" value="${esc(expVal)}" title="Optional Auto-Hide Date & Time" style="flex:1;min-width:0;" />
            </div>
          </div>
        </div>

        <div style="margin-bottom:11px;">
          <label class="rtt-lbl">Notification Message</label>
          <input id="rttAnnMsg" class="rtt-inp" type="text" value="${esc(msgVal)}"
            placeholder="e.g. Notice — Registration closes today at 5:00 PM / Aliya category results published!" />
        </div>

        <div class="rtt-btn-row">
          <button type="button" id="rttPublishAnnBtn" class="rtt-btn danger">
            ${editing ? '💾 Update Live Notification' : '🚀 Publish Live Breaking News'}
          </button>
          ${editing ? `<button type="button" id="rttCancelEditAnnBtn" class="rtt-btn">Cancel Edit</button>` : ''}
        </div>

        <div class="rtt-list">
          ${state.announcements.length === 0
            ? `<div style="padding:14px;text-align:center;border:1.5px dashed #cbd5e1;border-radius:12px;font-size:12px;font-weight:700;opacity:0.7;">No live notifications right now.</div>`
            : state.announcements.map(a => {
                const expired = Boolean(a.expires_at && Date.parse(a.expires_at) <= serverNowMs());
                const live = a.is_active && !expired;
                const tLbl = a.target_portal === 'team' ? '👥 Team Only' : (a.target_portal === 'public' ? '📢 Public Only' : '🌐 Public + Team');
                return `
                  <div class="rtt-row-item ${live ? 'active-timer' : 'closed-timer'}">
                    <div style="flex:1;min-width:220px;">
                      <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin-bottom:4px;">
                        <span class="rtt-pill ${esc(a.badge_style || 'red')}">${esc(a.badge_text || 'BREAKING')}</span>
                        <span class="rtt-pill slate">${tLbl}</span>
                        <span class="rtt-pill slate">${esc(a.wing || 'All')}</span>
                        <span class="rtt-pill ${live ? 'green' : 'slate'}">${live ? '● LIVE' : (expired ? 'Expired' : 'Paused')}</span>
                      </div>
                      <div style="font-size:13px;font-weight:800;">${esc(a.message)}</div>
                      ${a.expires_at ? `<div style="font-size:10.5px;opacity:0.72;margin-top:2px;">Auto-Hide: ${esc(formatDateTimeIN(a.expires_at))}</div>` : ''}
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                      <button type="button" class="rtt-btn mini ${a.is_active ? '' : 'success'}" data-rtt-toggle-ann="${esc(a.id)}" data-rtt-cur="${a.is_active ? '1' : '0'}">
                        ${a.is_active ? '⏸️ Pause' : '▶️ Go Live'}
                      </button>
                      <button type="button" class="rtt-btn mini" data-rtt-edit-ann="${esc(a.id)}">✏️ Edit</button>
                      <button type="button" class="rtt-btn danger mini" data-rtt-del-ann="${esc(a.id)}">🗑️</button>
                    </div>
                  </div>
                `;
              }).join('')
          }
        </div>
      </div>
    `;

    host.querySelector('#rttModalCloseX')?.addEventListener('click', () => {
      state.editingAnnId = null;
      document.getElementById('rttNewsModalWrap')?.remove();
    });

    host.querySelector('#rttCancelEditAnnBtn')?.addEventListener('click', () => {
      state.editingAnnId = null;
      renderBreakingNewsManager(host, isModal);
    });

    host.querySelector('#rttPublishAnnBtn').onclick = async () => {
      const msg = (host.querySelector('#rttAnnMsg')?.value || '').trim();
      if (!msg) { notify('Please enter a notification message.', true); return; }

      const badge_text = (host.querySelector('#rttAnnBadge')?.value || 'BREAKING NEWS').trim() || 'BREAKING NEWS';
      const badge_style = host.querySelector('#rttAnnStyle')?.value || 'red';
      const target_portal = host.querySelector('#rttAnnTarget')?.value || 'both';
      const wing = host.querySelector('#rttAnnWing')?.value || 'All';
      const rawExp = host.querySelector('#rttAnnExpires')?.value || '';
      const expires_at = rawExp ? new Date(rawExp).toISOString() : null;

      let res;
      if (state.editingAnnId) {
        res = await restRequest(`fest_announcements?id=eq.${encodeURIComponent(state.editingAnnId)}`, {
          method: 'PATCH',
          useAuth: true,
          body: { badge_text, badge_style, message: msg, target_portal, wing, expires_at, is_active: true, updated_at: new Date().toISOString() }
        });
      } else {
        res = await restRequest('fest_announcements', {
          method: 'POST',
          useAuth: true,
          body: { badge_text, badge_style, message: msg, target_portal, wing, expires_at, is_active: true }
        });
      }

      if (!res.ok) {
        notify('Could not save notification. Please verify SQL setup in Supabase.', true);
        return;
      }

      state.editingAnnId = null;
      pingAllPortals('announcement_updated', false);
      notify('✅ Breaking news ticker updated live!');
      await refreshAllData(true);
      if (isModal) renderBreakingNewsManager(host, true);
    };

    host.querySelectorAll('[data-rtt-toggle-ann]').forEach(btn => {
      btn.onclick = async () => {
        const nextActive = btn.dataset.rttCur !== '1';
        await restRequest(`fest_announcements?id=eq.${encodeURIComponent(btn.dataset.rttToggleAnn)}`, {
          method: 'PATCH',
          useAuth: true,
          body: { is_active: nextActive, updated_at: new Date().toISOString() }
        });
        pingAllPortals('announcement_toggled', false);
        notify(nextActive ? '✅ Notification is now live!' : '⏸️ Notification paused.');
        await refreshAllData(true);
        if (isModal) renderBreakingNewsManager(host, true);
      };
    });

    host.querySelectorAll('[data-rtt-edit-ann]').forEach(btn => {
      btn.onclick = () => {
        state.editingAnnId = btn.dataset.rttEditAnn;
        renderBreakingNewsManager(host, isModal);
      };
    });

    host.querySelectorAll('[data-rtt-del-ann]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Delete this notification?')) return;
        await restRequest(`fest_announcements?id=eq.${encodeURIComponent(btn.dataset.rttDelAnn)}`, {
          method: 'DELETE',
          useAuth: true
        });
        if (state.editingAnnId === btn.dataset.rttDelAnn) state.editingAnnId = null;
        pingAllPortals('announcement_deleted', false);
        notify('🗑️ Notification deleted.');
        await refreshAllData(true);
        if (isModal) renderBreakingNewsManager(host, true);
      };
    });
  }

  function openBreakingNewsModal() {
    document.getElementById('rttNewsModalWrap')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'rttNewsModalWrap';
    const box = document.createElement('div');
    box.className = 'rtt-news-modal';
    wrap.appendChild(box);
    wrap.addEventListener('click', e => {
      if (e.target === wrap) { state.editingAnnId = null; wrap.remove(); }
    });
    document.body.appendChild(wrap);
    renderBreakingNewsManager(box, true);
  }

  function mountAdminPanels() {
    if (!isAdminPage) return;
    injectStyles();

    const secTeams = document.getElementById('section-teams');
    if (secTeams) {
      let timerHost = document.getElementById('rttAdminTimerHost');
      if (!timerHost) {
        timerHost = document.createElement('div');
        timerHost.id = 'rttAdminTimerHost';
        secTeams.insertBefore(timerHost, secTeams.firstChild);
      }
      renderAdminTimerCard(timerHost);
    }

    const secFest =
      document.getElementById('section-fest-info') ||
      document.getElementById('section-fest') ||
      document.getElementById('section-info') ||
      document.querySelector('section[id^="section-"]');
    if (secFest && secFest.id !== 'section-teams') {
      let newsHost = document.getElementById('rttAdminNewsHost');
      if (!newsHost) {
        newsHost = document.createElement('div');
        newsHost.id = 'rttAdminNewsHost';
        secFest.appendChild(newsHost);
      }
      renderBreakingNewsManager(newsHost, false);
    }

    const wingBar = document.getElementById('festWingSwitcherBar');
    if (wingBar) {
      let qBtn = document.getElementById('rttQuickNewsBtn');
      if (!qBtn) {
        qBtn = document.createElement('button');
        qBtn.id = 'rttQuickNewsBtn';
        qBtn.type = 'button';
        qBtn.onclick = openBreakingNewsModal;
        wingBar.appendChild(qBtn);
      }
      const liveCnt = state.announcements.filter(a => a.is_active && (!a.expires_at || Date.parse(a.expires_at) > serverNowMs())).length;
      qBtn.textContent = `📢 Breaking News${liveCnt > 0 ? ` (${liveCnt})` : ''}`;
    }
  }

  // =========================================================
  // 9. 1-SECOND LIVE CLOCK TICKER (COUNTDOWNS & EXACT AUTO-CLOSE)
  // =========================================================
  function startOneSecondTick() {
    setInterval(() => {
      const now = serverNowMs();

      if (isTeamPage) {
        const sc = getActiveScheduleForTeam();
        if (sc) {
          const left = Date.parse(sc.close_at) - now;
          if (left <= 0) {
            runServerAutoCloseCheck(true);
          } else {
            const clk = document.getElementById('rttTeamClockTxt');
            if (clk) clk.textContent = formatCountdown(left);
            else renderTeamCountdownBanner();
          }
        }
        const hasExpiredAnn = state.announcements.some(a => a.is_active && a.expires_at && Date.parse(a.expires_at) <= now);
        if (hasExpiredAnn) renderBottomTicker();
      }

      if (isPublicPage) {
        const hasExpiredAnn = state.announcements.some(a => a.is_active && a.expires_at && Date.parse(a.expires_at) <= now);
        if (hasExpiredAnn) renderBottomTicker();
      }

      if (isAdminPage) {
        const badges = document.querySelectorAll('[data-rtt-admin-cd]');
        let expiredFound = false;
        badges.forEach(b => {
          const msLeft = Date.parse(b.dataset.rttAdminCd) - now;
          if (msLeft <= 0) {
            expiredFound = true;
            b.textContent = '⏳ Closing...';
          } else {
            b.textContent = `⏳ ${formatCountdown(msLeft)}`;
          }
        });
        if (expiredFound) runServerAutoCloseCheck(true);
      }
    }, 1000);
  }

  // =========================================================
  // 10. BOOTSTRAP
  // =========================================================
  function boot() {
    injectStyles();
    connectBroadcastChannels();
    refreshAllData(false);
    startOneSecondTick();

    if (isAdminPage) {
      translateNativeAdminUiToEnglish();
      setTimeout(translateNativeAdminUiToEnglish, 600);
      setTimeout(translateNativeAdminUiToEnglish, 1800);

      // Re-apply English labels whenever Admin switches tabs or updates the registration table
      document.addEventListener('click', e => {
        const btn = e.target && e.target.closest('button');
        if (!btn) return;
        setTimeout(translateNativeAdminUiToEnglish, 120);
        setTimeout(translateNativeAdminUiToEnglish, 450);
      }, true);

      let mlObsTimer = null;
      const mlObs = new MutationObserver(() => {
        if (typeof window.__aspShouldYield === 'function' && window.__aspShouldYield()) return;
        clearTimeout(mlObsTimer);
        mlObsTimer = setTimeout(translateNativeAdminUiToEnglish, 250);
      });
      if (document.body) mlObs.observe(document.body, { childList: true, subtree: true });
    }

    setTimeout(() => { connectBroadcastChannels(); refreshAllData(false); }, 1200);

    setInterval(() => {
      if (!document.hidden) refreshAllData(false);
    }, 15000);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refreshAllData(false);
    });

    window.addEventListener('fp:team-detected', () => {
      state.activeTeamId = '';
      setTimeout(() => refreshAllData(false), 250);
    });

    if (isAdminPage && typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) setTimeout(() => { connectBroadcastChannels(); refreshAllData(false); }, 600);
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();