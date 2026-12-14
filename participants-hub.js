// participants-hub.js - Dual Upgrade for Admin Panel:
// 1) Inside "5. Participants": Bulk & Individual Student Photo Upload + Full Multi-Filter Directory (Team, Category, Class, Photo, Gender, Sort)
// 2) Dedicated New Sidebar Menu "11. Participants Status & Points": Relocates Master Participants Explorer out of 5. Participants
//    and adds live Category Rank & Overall Rank (All Rank), Student Photos, PDF/Excel/Email/WhatsApp Exports, and Profile Inspector
(function () {
  if (!window.location.pathname.toLowerCase().includes('admin')) return;
  if (window.__phModuleLoaded) return;
  window.__phModuleLoaded = true;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const wingIcon = isSports ? '⚽' : '🎨';

  const SIDEBAR_ACTIVE_CLASSES = [
    'active', 'asb-active', 'tab-active', 'active-tab', 'is-active', 'selected',
    'bg-indigo-600', 'bg-purple-600', 'bg-violet-600', 'bg-emerald-600', 'bg-blue-600', 'text-white'
  ];

  const st = {
    fest: null,
    teams: [],
    categories: [],
    items: [],
    participants: [],
    registrations: [],
    results: [],
    adjustments: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    partsById: {},
    classCol: 'class_name',
    genderCol: '',
    loading: false,
    loaded: false,
    isStatusTabActive: false
  };

  // Filters for 5. Participants (Directory & Photo Manager)
  const dirUi = {
    search: '',
    team: '',
    cat: '',
    cls: '',
    photo: 'all',    // all | has | missing
    gender: '',
    sort: 'adm'      // adm | name | team | cat | cls | photo_missing
  };

  // Filters for 11. Participants Status & Points
  const spUi = {
    search: '',
    team: '',
    cat: '',
    cls: '',
    status: 'all',     // all | incomplete | complete | zero
    program: '',
    points: 'all',     // all | gt0 | zero | top3_cat | top10_all
    sort: 'adm',       // adm | all_rank | cat_rank | points | name | total
    pointsMode: 'published' // published | entered
  };

  let singleUploadTargetId = '';

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else alert(msg);
  }

  function fmtNum(n) {
    const num = Number(n) || 0;
    return Number.isInteger(num) ? String(num) : num.toFixed(1);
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

  function getAdmSortKey(p) {
    const raw = getAdmNo(p);
    const numMatch = raw.match(/\d+/);
    return {
      num: numMatch ? parseInt(numMatch[0], 10) : 999999999,
      raw: raw.toLowerCase()
    };
  }

  function compareAdm(a, b) {
    const ka = getAdmSortKey(a);
    const kb = getAdmSortKey(b);
    return ka.num - kb.num || ka.raw.localeCompare(kb.raw) || String(a.name || '').localeCompare(String(b.name || ''));
  }

  function getStudentClass(p) {
    if (!p) return '';
    return String(
      p[st.classCol] || p.class_name || p.student_class || p.class || p.std || p.division || p.grade_class || ''
    ).trim();
  }

  function getStudentGender(p) {
    if (!p || !st.genderCol) return '';
    return String(p[st.genderCol] || '').trim();
  }

  function getStudentPhoto(p) {
    if (!p) return '';
    return String(p.photo_url || p.photo || p.avatar_url || '').trim();
  }

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || 'Individual'
    ).trim() || 'Individual';
  }

  function isItemPublished(item) {
    return Boolean(item && String(item.result_status || '').trim().toLowerCase() === 'published');
  }

  function getCatLimits(cat) {
    return {
      minStage: Math.max(0, Number(cat?.min_stage) || 0),
      maxStage: Math.max(0, Number(cat?.max_stage ?? 5)),
      minNonStage: Math.max(0, Number(cat?.min_non_stage) || 0),
      maxNonStage: Math.max(0, Number(cat?.max_non_stage ?? 5)),
      minSports: Math.max(0, Number(cat?.min_sports) || 0),
      maxSports: Math.max(0, Number(cat?.max_sports ?? 3)),
      maxTotal: Math.max(0, Number(cat?.max_total) || 0)
    };
  }

  function formatRankBadge(rank, kind = 'cat') {
    if (!rank) return `<span class="ph-rank-empty">—</span>`;
    const medals = { 1: '🥇', 2: '🥈', 3: '🥉' };
    const cls = rank === 1 ? 'r1' : (rank === 2 ? 'r2' : (rank === 3 ? 'r3' : (kind === 'all' ? 'rall' : 'rcat')));
    const icon = medals[rank] ? `${medals[rank]} ` : '';
    return `<span class="ph-rank-pill ${cls}">${icon}#${rank}</span>`;
  }

  async function ensureSheetJS() {
    if (window.XLSX) return window.XLSX;
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
      s.onload = resolve;
      s.onerror = () => reject(new Error('Could not load Excel library.'));
      document.head.appendChild(s);
    });
    return window.XLSX;
  }

  // =========================================================
  // 1. NETWORK HELPER & AUTO-SYNC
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

    const res = await prevFetch(input, init);

    if (res.ok && ['POST', 'PATCH', 'DELETE'].includes(method) &&
        /\/rest\/v1\/(participants|items|results|registrations|teams|categories|point_adjustments)/.test(rawUrl)) {
      clearTimeout(window.__phSyncTimer);
      window.__phSyncTimer = setTimeout(() => loadAllData(true), 420);
    }

    return res;
  };

  // =========================================================
  // 2. PHOTO COMPRESSION & FILENAME AUTO-MATCHING
  // =========================================================
  function compressPhotoFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        reject(new Error('Please select a valid image file (JPG, PNG, or WebP).'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read the image file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image file.'));
        img.onload = () => {
          const maxDim = 220;
          let w = img.naturalWidth || img.width || maxDim;
          let h = img.naturalHeight || img.height || maxDim;
          if (w > maxDim || h > maxDim) {
            const sc = Math.min(maxDim / w, maxDim / h);
            w = Math.max(1, Math.round(w * sc));
            h = Math.max(1, Math.round(h * sc));
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          resolve(dataUrl);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function matchFileToStudent(fileName) {
    const base = String(fileName || '').replace(/\.[^.]+$/, '').trim();
    if (!base) return null;
    const baseLower = base.toLowerCase();
    const baseCompact = normCompact(base);

    // 1. Exact Admission / Chest No match
    let hit = st.participants.find(p => {
      const a = String(p.admission_no || '').trim().toLowerCase();
      const c = String(p.chest_no || '').trim().toLowerCase();
      return (a && a === baseLower) || (c && c === baseLower);
    });
    if (hit) return { student: hit, via: 'Adm No' };

    // 2. Compact alphanumeric Admission / Chest No match (handles ADM-101 vs ADM101)
    hit = st.participants.find(p => {
      const a = normCompact(p.admission_no);
      const c = normCompact(p.chest_no);
      return (a && a === baseCompact) || (c && c === baseCompact);
    });
    if (hit) return { student: hit, via: 'Adm No' };

    // 3. Leading number token match (e.g. "101_Rashif.jpg", "#12 Rashif.png", "001.jpg")
    const leadNum = base.match(/^#?\s*(?:adm[\s_-]*)?0*(\d+)(?:[^0-9]|$)/i);
    if (leadNum && leadNum[1]) {
      const targetNum = leadNum[1];
      hit = st.participants.find(p => {
        const a = String(p.admission_no || '').trim().replace(/^0+/, '') || '0';
        const c = String(p.chest_no || '').trim().replace(/^0+/, '') || '0';
        return a === targetNum || c === targetNum;
      });
      if (hit) return { student: hit, via: 'Adm No' };
    }

    // 4. Exact / Compact Student Name match
    const nameMatches = st.participants.filter(p => {
      const nm = normCompact(p.name);
      return nm.length >= 3 && nm === baseCompact;
    });
    if (nameMatches.length === 1) return { student: nameMatches[0], via: 'Name' };

    return null;
  }

  async function saveStudentPhotoToDb(participantId, photoDataUrl) {
    const { error } = await db
      .from('participants')
      .update({ photo_url: photoDataUrl })
      .eq('id', participantId);

    if (error) {
      const msg = String(error.message || '');
      if (/photo_url/i.test(msg)) {
        throw new Error('Supabase "participants" table needs "photo_url" column. Run: ALTER TABLE public.participants ADD COLUMN IF NOT EXISTS photo_url TEXT;');
      }
      throw error;
    }

    const p = st.partsById[String(participantId)];
    if (p) p.photo_url = photoDataUrl;
  }

  // =========================================================
  // 3. STYLES
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('phModuleStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'phModuleStyles';
      style.textContent = `
        /* Hide relocated Master Participants Explorer & redundant plain native table inside 5. Participants */
        [data-ph-relocated-explorer="1"],
        [data-ph-native-list-hidden="1"],
        [data-ph-hidden-section="1"] {
          display: none !important;
        }

        /* Single Pseudo-Icon Override & Exact Alignment for 11. Participants Status & Points Sidebar Button */
        html body button[data-ph-pseudo-ico]::before {
          content: attr(data-ph-pseudo-ico) !important;
        }
        html body #phStatusNavBtn {
          width: 100% !important;
          max-width: 100% !important;
          box-sizing: border-box !important;
          display: flex !important;
          align-items: center !important;
          justify-content: flex-start !important;
          margin-left: 0 !important;
          margin-right: 0 !important;
          overflow: hidden !important;
          transform: none !important;
        }
        #phStatusNavBtn .ph-sb-lbl {
          flex: 1 1 auto;
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          text-align: left;
        }
        #phStatusNavBtn #phNavTotalCount {
          margin-left: 6px;
          font-size: 10px;
          font-weight: 800;
          padding: 2px 6px;
          border-radius: 999px;
          background: rgba(99, 102, 241, 0.14);
          flex-shrink: 0;
          line-height: 1.2;
        }

        /* Active Highlight for 11. Participants Status & Points */
        html body #phStatusNavBtn.ph-sb-active,
        html body #phStatusNavBtn.ph-sb-active[type="button"] {
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5 0%, #6366f1 55%, #7c3aed 100%) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          border-color: transparent !important;
          outline: none !important;
          box-shadow: 0 8px 20px -6px rgba(79, 70, 229, 0.52) !important;
          transform: none !important;
        }
        html body[data-fest-wing="Sports"] #phStatusNavBtn.ph-sb-active,
        html body[data-fest-wing="Sports"] #phStatusNavBtn.ph-sb-active[type="button"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669 0%, #0d9488 60%, #0284c7 100%) !important;
          box-shadow: 0 8px 20px -6px rgba(5, 150, 105, 0.50) !important;
        }
        html body #phStatusNavBtn.ph-sb-active * {
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body #phStatusNavBtn.ph-sb-active #phNavTotalCount {
          background: rgba(255, 255, 255, 0.24) !important;
        }

        /* Cleanly De-Highlight Other Sidebar Buttons when 11. Participants Status & Points is Active */
        html body aside button[data-ph-inactive="1"],
        html body [id*="sidebar" i] button[data-ph-inactive="1"],
        html body [class*="sidebar" i] button[data-ph-inactive="1"],
        html body button[data-ph-inactive="1"] {
          background-color: transparent !important;
          background-image: none !important;
          color: #334155 !important;
          -webkit-text-fill-color: #334155 !important;
          box-shadow: none !important;
          border-color: transparent !important;
          outline: none !important;
          transform: none !important;
        }
        html body button[data-ph-inactive="1"] * {
          color: inherit !important;
          -webkit-text-fill-color: inherit !important;
        }
        html body.fest-dark button[data-ph-inactive="1"] {
          color: #cbd5e1 !important;
          -webkit-text-fill-color: #cbd5e1 !important;
        }

        /* Shared Panel & Card Styling */
        #phParticipantsStudio,
        #section-participants-status {
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
        }
        .ph-panel {
          background: rgba(255, 255, 255, 0.98);
          border: 1px solid #e2e8f0;
          border-radius: 22px;
          padding: 20px 22px;
          margin-top: 16px;
          box-shadow: 0 14px 36px -16px rgba(15, 23, 42, 0.09);
        }
        #section-participants-status .ph-panel { margin-top: 0; }
        body.fest-dark .ph-panel {
          background: rgba(15, 23, 42, 0.94);
          border-color: #334155;
          color: #f8fafc;
        }
        .ph-head {
          display: flex;
          flex-wrap: wrap;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 14px;
        }
        .ph-title {
          margin: 0;
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 19.5px;
          font-weight: 900;
          line-height: 1.25;
        }
        .ph-sub {
          margin: 4px 0 0;
          font-size: 12.5px;
          opacity: 0.76;
          font-weight: 500;
        }

        /* Action Buttons */
        .ph-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
          align-items: center;
          margin-bottom: 14px;
        }
        html body button.ph-btn[type="button"],
        html body button.ph-btn[type="submit"] {
          border: 1px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          padding: 7px 13px;
          border-radius: 10px;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          white-space: nowrap;
          transition: all 0.14s ease;
        }
        body.fest-dark button.ph-btn[type="button"],
        body.fest-dark button.ph-btn[type="submit"] {
          background-color: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }
        html body button.ph-btn.primary[type="button"],
        html body button.ph-btn.primary[type="submit"] {
          border: none !important;
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          box-shadow: 0 5px 14px -5px rgba(79, 70, 229, 0.45);
        }
        html body[data-fest-wing="Sports"] button.ph-btn.primary[type="button"],
        html body[data-fest-wing="Sports"] button.ph-btn.primary[type="submit"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        }
        html body button.ph-btn.pdf[type="button"] {
          border: none !important;
          background-color: #e11d48 !important;
          background-image: linear-gradient(135deg, #e11d48, #be123c) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.ph-btn.excel[type="button"] {
          border: none !important;
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #047857) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.ph-btn.email[type="button"] {
          border: none !important;
          background-color: #0284c7 !important;
          background-image: linear-gradient(135deg, #0284c7, #0369a1) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.ph-btn.wa[type="button"] {
          border: none !important;
          background-color: #16a34a !important;
          background-image: linear-gradient(135deg, #16a34a, #15803d) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.ph-btn.danger[type="button"] {
          border: 1px solid #fecdd3 !important;
          background-color: #fff1f2 !important;
          color: #be123c !important;
          -webkit-text-fill-color: #be123c !important;
        }
        html body button.ph-btn.mini[type="button"] {
          padding: 4px 8px;
          font-size: 11px;
          border-radius: 8px;
        }
        html body button.ph-btn:disabled { opacity: 0.48; cursor: not-allowed; }

        /* Filter Box */
        .ph-filter-box {
          padding: 13px 14px;
          border-radius: 16px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          margin-bottom: 14px;
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          align-items: center;
        }
        body.fest-dark .ph-filter-box {
          background: rgba(30, 41, 59, 0.55);
          border-color: #334155;
        }
        .ph-inp, .ph-sel {
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 11px !important;
          padding: 8px 11px !important;
          font-size: 12.5px !important;
          background: #ffffff !important;
          color: #0f172a !important;
          outline: none;
          box-sizing: border-box;
          font-family: inherit;
        }
        .ph-filter-box .ph-inp { flex: 2 1 210px !important; width: auto !important; min-width: 175px !important; }
        .ph-filter-box .ph-sel { flex: 1 1 135px !important; width: auto !important; min-width: 125px !important; }
        body.fest-dark .ph-inp, body.fest-dark .ph-sel {
          background: #0f172a !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
        }

        /* Photo Avatars */
        .ph-avatar-wrap {
          display: inline-flex;
          align-items: center;
          gap: 9px;
        }
        .ph-avatar {
          width: 42px;
          height: 42px;
          border-radius: 12px;
          object-fit: cover;
          border: 1.5px solid #cbd5e1;
          background: #f1f5f9;
          flex-shrink: 0;
          cursor: pointer;
        }
        .ph-avatar-sm {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          object-fit: cover;
          border: 1.5px solid #cbd5e1;
          background: #f1f5f9;
          flex-shrink: 0;
        }
        .ph-avatar-placeholder {
          width: 42px;
          height: 42px;
          border-radius: 12px;
          border: 1.5px dashed #cbd5e1;
          background: #f8fafc;
          color: #64748b;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-weight: 900;
          font-size: 14px;
          flex-shrink: 0;
          cursor: pointer;
        }
        .ph-avatar-placeholder.sm {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          font-size: 12px;
        }
        body.fest-dark .ph-avatar-placeholder {
          background: #1e293b;
          border-color: #475569;
          color: #94a3b8;
        }

        /* Table */
        .ph-table-wrap {
          width: 100%;
          overflow-x: auto;
          border: 1.5px solid #e2e8f0;
          border-radius: 16px;
        }
        body.fest-dark .ph-table-wrap { border-color: #334155; }
        .ph-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 12.5px;
        }
        .ph-table th {
          background: #f1f5f9 !important;
          padding: 11px 11px !important;
          text-align: left;
          font-size: 11px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          border-bottom: 1.5px solid #e2e8f0 !important;
          white-space: nowrap;
        }
        .ph-table th.num, .ph-table td.num { text-align: center; }
        .ph-table td {
          padding: 10px 11px !important;
          border-bottom: 1px solid #f1f5f9 !important;
          vertical-align: middle;
        }
        .ph-table tbody tr:hover { background: rgba(238, 242, 255, 0.45); }
        .ph-table tbody tr.ph-row-incomplete {
          background: rgba(254, 242, 242, 0.72) !important;
          box-shadow: inset 4px 0 0 #ef4444;
        }
        body.fest-dark .ph-table th { background: #1e293b !important; border-color: #334155 !important; }
        body.fest-dark .ph-table td { border-color: rgba(51, 65, 85, 0.5) !important; }
        body.fest-dark .ph-table tbody tr.ph-row-incomplete {
          background: rgba(153, 27, 27, 0.20) !important;
        }

        /* Status & Rank Pills */
        .ph-pill-cnt {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 38px;
          padding: 3px 9px;
          border-radius: 999px;
          font-size: 11.5px;
          font-weight: 800;
          border: 1px solid #cbd5e1;
          background: #f8fafc;
          color: #334155;
        }
        .ph-pill-cnt.bad { background: #fee2e2; border-color: #fca5a5; color: #b91c1c; }
        .ph-pill-cnt.ok { background: #dcfce7; border-color: #86efac; color: #166534; }
        body.fest-dark .ph-pill-cnt { background: #1e293b; border-color: #475569; color: #e2e8f0; }

        .ph-rank-pill {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 3px 9px;
          border-radius: 999px;
          font-size: 11.5px;
          font-weight: 900;
          white-space: nowrap;
        }
        .ph-rank-pill.r1 { background: #fef3c7; color: #92400e; border: 1px solid #f59e0b; }
        .ph-rank-pill.r2 { background: #e2e8f0; color: #334155; border: 1px solid #94a3b8; }
        .ph-rank-pill.r3 { background: #ffedd5; color: #9a3412; border: 1px solid #fb923c; }
        .ph-rank-pill.rcat { background: #dbeafe; color: #1d4ed8; }
        .ph-rank-pill.rall { background: #f3e8ff; color: #6b21a8; }
        .ph-rank-empty { opacity: 0.45; font-weight: 700; }

        .ph-badge {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 10.5px;
          font-weight: 800;
          white-space: nowrap;
        }
        .ph-b-green { background: #dcfce7; color: #166534; }
        .ph-b-blue { background: #dbeafe; color: #1d4ed8; }
        .ph-b-amber { background: #fef3c7; color: #92400e; }
        .ph-b-red { background: #fee2e2; color: #b91c1c; }
        .ph-b-purple { background: #f3e8ff; color: #6b21a8; }
        .ph-b-slate { background: #f1f5f9; color: #475569; }
        body.fest-dark .ph-b-slate { background: #1e293b; color: #cbd5e1; }

        html body button.ph-stu-link[type="button"] {
          border: none !important;
          background: transparent !important;
          padding: 0 !important;
          font-size: 13.5px;
          font-weight: 900;
          text-align: left;
          cursor: pointer;
          text-decoration: underline;
          text-underline-offset: 2px;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
        }
        .ph-row-incomplete button.ph-stu-link[type="button"] {
          color: #b91c1c !important;
          -webkit-text-fill-color: #b91c1c !important;
        }
        body.fest-dark button.ph-stu-link[type="button"] {
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }
        body.fest-dark .ph-row-incomplete button.ph-stu-link[type="button"] {
          color: #fca5a5 !important;
          -webkit-text-fill-color: #fca5a5 !important;
        }

        /* Mode Toggle Pills */
        .ph-seg {
          display: inline-flex;
          padding: 3px;
          border-radius: 11px;
          background: #f1f5f9;
          border: 1px solid #e2e8f0;
          gap: 4px;
        }
        body.fest-dark .ph-seg { background: #1e293b; border-color: #334155; }
        html body button.ph-seg-btn[type="button"] {
          border: none !important;
          background: transparent !important;
          color: #475569 !important;
          -webkit-text-fill-color: #475569 !important;
          padding: 5px 10px;
          border-radius: 8px;
          font-size: 11.5px;
          font-weight: 800;
          cursor: pointer;
        }
        html body button.ph-seg-btn.active[type="button"] {
          background: #4f46e5 !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body[data-fest-wing="Sports"] button.ph-seg-btn.active[type="button"] {
          background: #059669 !important;
        }

        /* Dropzone & Modals */
        .ph-modal-bg {
          position: fixed;
          inset: 0;
          z-index: 10170;
          background: rgba(2, 6, 23, 0.78);
          backdrop-filter: blur(6px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
        }
        .ph-modal-box {
          background: #ffffff;
          color: #0f172a;
          width: 100%;
          max-width: 860px;
          max-height: 92vh;
          display: flex;
          flex-direction: column;
          border-radius: 22px;
          overflow: hidden;
          box-shadow: 0 28px 68px rgba(0, 0, 0, 0.5);
        }
        body.fest-dark .ph-modal-box {
          background: #0f172a;
          color: #f8fafc;
          border: 1px solid #334155;
        }
        .ph-modal-head {
          padding: 17px 22px;
          border-bottom: 1px solid #e2e8f0;
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 12px;
        }
        body.fest-dark .ph-modal-head { border-color: #1e293b; }
        .ph-modal-body {
          padding: 16px 22px 20px;
          overflow-y: auto;
          flex: 1;
        }
        .ph-modal-foot {
          padding: 13px 22px;
          border-top: 1px solid #e2e8f0;
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          background: #f8fafc;
        }
        body.fest-dark .ph-modal-foot { background: #0f172a; border-color: #1e293b; }
        .ph-dropzone {
          border: 2px dashed #a5b4fc;
          border-radius: 16px;
          padding: 22px 16px;
          text-align: center;
          background: #f8fafc;
          cursor: pointer;
          transition: all 0.16s ease;
        }
        .ph-dropzone:hover, .ph-dropzone.drag {
          border-color: #4f46e5;
          background: #eef2ff;
        }
        body.fest-dark .ph-dropzone {
          background: rgba(30, 41, 59, 0.55);
          border-color: #475569;
        }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 4. RELOCATE EXPLORER FROM 5. PARTICIPANTS + CREATE NEW MENU
  // =========================================================
  function hideRelocatedExplorerInParticipantsTab() {
    const secPart = document.getElementById('section-participants');
    if (!secPart) return;

    // 1. Hide Master Participants Explorer & Student Profiles (now moved to "11. Participants Status & Points")
    const headings = Array.from(secPart.querySelectorAll('h1, h2, h3, h4, div')).filter(el => {
      if (el.closest('#phParticipantsStudio')) return false;
      const t = (el.textContent || '').trim();
      return t.length < 180 && /Master\s+Participants\s+Explorer/i.test(t);
    });

    headings.forEach(h => {
      let target = h;
      let cur = h.parentElement;
      while (cur && cur !== secPart) {
        if (cur.id === 'phParticipantsStudio' || cur.querySelector('form') || /Bulk\s*Import/i.test(cur.id || '')) {
          break;
        }
        target = cur;
        cur = cur.parentElement;
      }
      if (target && target !== secPart && target.id !== 'phParticipantsStudio' && !target.querySelector('form')) {
        target.setAttribute('data-ph-relocated-explorer', '1');
      }
    });

    // 2. Cleanly hide plain un-filtered native participants table so there are no duplicate lists
    //    (NEVER touches Add Participant <form> or Bulk Excel Import panel)
    Array.from(secPart.children).forEach(ch => {
      if (ch.id === 'phParticipantsStudio' || ch.getAttribute('data-ph-relocated-explorer') === '1') return;
      if (ch.querySelector('form')) return;
      if (/bulk|import|sample\s*excel/i.test((ch.id || '') + ' ' + (ch.className || ''))) return;
      if (ch.querySelector('#bulkImportBtn, [id*="bulk" i], [id*="biOpen" i]')) return;

      const hasTableOrList = Boolean(
        ch.tagName === 'TABLE' ||
        ch.querySelector('table') ||
        /participantsList|participantsTable/i.test(ch.id || '') ||
        ch.querySelector('#participantsList, #participantsTable')
      );
      if (hasTableOrList && !/Add\s+(New\s+)?Participant/i.test(ch.textContent || '')) {
        ch.setAttribute('data-ph-native-list-hidden', '1');
      }
    });
  }

  function ensureParticipantsStudioMount() {
    const secPart = document.getElementById('section-participants');
    if (!secPart) return null;
    let studio = document.getElementById('phParticipantsStudio');
    if (!studio) {
      studio = document.createElement('div');
      studio.id = 'phParticipantsStudio';
      secPart.appendChild(studio);
    }
    return studio;
  }

  function ensureStatusPointsSection() {
    let sec = document.getElementById('section-participants-status');
    if (sec) return sec;

    const refSec = document.getElementById('section-participants') || document.getElementById('section-results');
    if (!refSec || !refSec.parentElement) return null;

    sec = document.createElement('section');
    sec.id = 'section-participants-status';
    sec.className = 'hidden';
    sec.style.display = 'none';
    refSec.parentElement.appendChild(sec);
    return sec;
  }

  function findSidebarContainerAndAnchor() {
    const btns = Array.from(document.querySelectorAll('aside button, nav button, [id*="sidebar" i] button, [class*="sidebar" i] button'));
    if (!btns.length) return null;

    const galleryBtn = btns.find(b => /\bGallery\b/i.test((b.textContent || '').trim()));
    if (galleryBtn) return { container: galleryBtn.parentElement, anchorBtn: galleryBtn, templateBtn: galleryBtn };

    const schedBtn = btns.find(b => /Stage\s*Schedule/i.test((b.textContent || '').trim()));
    if (schedBtn) return { container: schedBtn.parentElement, anchorBtn: schedBtn, templateBtn: schedBtn };

    const erBtn = document.getElementById('erAdminNavBtn');
    if (erBtn) return { container: erBtn.parentElement, anchorBtn: erBtn, templateBtn: erBtn };

    const partBtn = btns.find(b => /5\.\s*Participants/i.test((b.textContent || '').trim()));
    if (partBtn) return { container: partBtn.parentElement, anchorBtn: partBtn, templateBtn: partBtn };

    return null;
  }

  function setSingleSidebarIcon(btn, emoji, label, badgeHtml) {
    if (!btn) return;
    const beforeContent = getComputedStyle(btn, '::before').content;
    const hasPseudoIcon = Boolean(
      beforeContent &&
      beforeContent !== 'none' &&
      beforeContent !== 'normal' &&
      beforeContent !== '""' &&
      beforeContent !== "''"
    );

    Array.from(btn.attributes).forEach(attr => {
      if (attr.name.startsWith('data-') && !attr.name.startsWith('data-ph-')) {
        const val = String(attr.value || '').trim();
        if (val && val.length <= 6 && !/[a-zA-Z0-9]/.test(val)) {
          btn.setAttribute(attr.name, emoji);
        }
      }
    });

    if (hasPseudoIcon) {
      btn.setAttribute('data-ph-pseudo-ico', emoji);
      btn.innerHTML = `<span class="ph-sb-lbl">${esc(label)}</span>${badgeHtml || ''}`;
      return;
    }

    const iconChild = Array.from(btn.children).find(ch =>
      ch.querySelector('svg') ||
      /ico|icon/i.test(ch.className || '') ||
      (ch.children.length === 0 && ch.textContent.trim().length > 0 && ch.textContent.trim().length <= 6 && !/[a-zA-Z0-9]/.test(ch.textContent.trim()))
    );

    if (iconChild) {
      const preserved = iconChild.cloneNode(true);
      preserved.textContent = emoji;
      btn.innerHTML = '';
      btn.appendChild(preserved);
      const lbl = document.createElement('span');
      lbl.className = 'ph-sb-lbl';
      lbl.textContent = label;
      btn.appendChild(lbl);
      if (badgeHtml) {
        const tmp = document.createElement('div');
        tmp.innerHTML = badgeHtml;
        if (tmp.firstElementChild) btn.appendChild(tmp.firstElementChild);
      }
    } else {
      btn.innerHTML =
        `<span style="margin-right:8px;flex-shrink:0;">${emoji}</span>` +
        `<span class="ph-sb-lbl">${esc(label)}</span>` +
        (badgeHtml || '');
    }
  }

  function updateNavCountBadge() {
    const b = document.getElementById('phNavTotalCount');
    if (b && st.loaded) b.textContent = String(st.participants.length);
  }

  function ensureStatusPointsSidebarButton() {
    const navInfo = findSidebarContainerAndAnchor();
    if (!navInfo || !navInfo.container || !navInfo.anchorBtn) return null;

    let btn = document.getElementById('phStatusNavBtn');
    if (btn) {
      // Keep positioned right after 10. Gallery if Gallery mounted later
      if (navInfo.anchorBtn !== btn && btn.previousElementSibling !== navInfo.anchorBtn) {
        navInfo.anchorBtn.insertAdjacentElement('afterend', btn);
      }
      updateNavCountBadge();
      return btn;
    }

    // Prefer cloning a clean standard button (like 5. Participants or 7. Results) for exact native height & padding
    const standardTpl = Array.from(navInfo.container.querySelectorAll('button')).find(b =>
      /5\.\s*Participants|7\.\s*Results/i.test((b.textContent || '').trim())
    ) || navInfo.templateBtn;

    btn = standardTpl.cloneNode(true);
    btn.id = 'phStatusNavBtn';
    btn.type = 'button';
    btn.removeAttribute('onclick');
    btn.removeAttribute('data-section');
    btn.removeAttribute('data-target');
    btn.removeAttribute('data-tab');
    btn.removeAttribute('data-er-pseudo-ico');
    btn.removeAttribute('data-er-is-gallery-btn');
    btn.classList.remove(...SIDEBAR_ACTIVE_CLASSES, 'er-sb-active', 'er-gallery-nav-btn');
    btn.title = '11. Participants Status & Points — Category Rank & Overall Rank';

    navInfo.anchorBtn.insertAdjacentElement('afterend', btn);

    const cnt = st.loaded ? String(st.participants.length) : '0';
    setSingleSidebarIcon(btn, '🏅', '11. Participants Status & Points', `<span id="phNavTotalCount">${cnt}</span>`);

    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      openStatusPointsTab();
    });

    return btn;
  }

  function setSidebarHighlightForStatusTab(activeBtn) {
    const navInfo = findSidebarContainerAndAnchor();
    if (!navInfo || !navInfo.container) return;

    Array.from(navInfo.container.querySelectorAll('button')).forEach(b => {
      if (b === activeBtn) {
        b.removeAttribute('data-ph-inactive');
        b.removeAttribute('data-er-inactive');
        b.style.removeProperty('background');
        b.style.removeProperty('background-color');
        b.style.removeProperty('background-image');
        b.style.removeProperty('box-shadow');
        b.style.removeProperty('border-color');
        b.style.removeProperty('transform');
        b.classList.add('ph-sb-active');
      } else {
        b.classList.remove('ph-sb-active', 'er-sb-active', ...SIDEBAR_ACTIVE_CLASSES);
        b.setAttribute('data-ph-inactive', '1');
        b.style.setProperty('background', 'transparent', 'important');
        b.style.setProperty('background-image', 'none', 'important');
        b.style.setProperty('box-shadow', 'none', 'important');
        b.style.setProperty('border-color', 'transparent', 'important');
        b.style.setProperty('transform', 'none', 'important');
      }
    });
  }

  function clearSidebarHighlightForStatusTab() {
    const navInfo = findSidebarContainerAndAnchor();
    if (!navInfo || !navInfo.container) return;

    Array.from(navInfo.container.querySelectorAll('button')).forEach(b => {
      b.classList.remove('ph-sb-active');
      b.removeAttribute('data-ph-inactive');
      b.style.removeProperty('background');
      b.style.removeProperty('background-color');
      b.style.removeProperty('background-image');
      b.style.removeProperty('box-shadow');
      b.style.removeProperty('border-color');
      b.style.removeProperty('transform');
    });
  }

  function openStatusPointsTab() {
    const sec = ensureStatusPointsSection();
    if (!sec) return;
    st.isStatusTabActive = true;

    const parent = sec.parentElement;
    if (parent) {
      Array.from(parent.children).forEach(ch => {
        if (ch === sec) return;
        if (ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE' || ch.tagName === 'HEADER' || ch.tagName === 'ASIDE') return;
        if (ch.id === 'festWingSwitcherBar' || ch.id === 'msAdminPowerBar') return;
        ch.setAttribute('data-ph-hidden-section', '1');
      });
    }

    const galSec = document.getElementById('section-gallery') || document.querySelector('[data-er-gal-root="1"]');
    if (galSec && galSec !== sec) galSec.setAttribute('data-ph-hidden-section', '1');

    sec.classList.remove('hidden');
    sec.style.display = 'block';

    const btn = document.getElementById('phStatusNavBtn');
    if (btn) {
      setSidebarHighlightForStatusTab(btn);
      setTimeout(() => { if (st.isStatusTabActive) setSidebarHighlightForStatusTab(btn); }, 80);
    }

    renderStatusAndPointsView();
    loadAllData(true);
  }

  function closeStatusPointsTab() {
    if (!st.isStatusTabActive) return;
    st.isStatusTabActive = false;

    document.querySelectorAll('[data-ph-hidden-section="1"]').forEach(el => {
      el.removeAttribute('data-ph-hidden-section');
    });

    const sec = document.getElementById('section-participants-status');
    if (sec) {
      sec.style.display = 'none';
      sec.classList.add('hidden');
    }

    clearSidebarHighlightForStatusTab();
  }

  // =========================================================
  // 5. DATA LOADER & ANALYTICS (STAGE/NON-STAGE + CATEGORY RANK + ALL RANK)
  // =========================================================
  function detectParticipantColumns() {
    if (!st.participants.length) return;
    const keys = new Set();
    st.participants.forEach(p => Object.keys(p || {}).forEach(k => keys.add(k)));
    st.classCol = ['class_name', 'student_class', 'class', 'std', 'division', 'grade_class'].find(k => keys.has(k)) || 'class_name';
    st.genderCol = ['gender', 'sex'].find(k => keys.has(k)) || '';
  }

  async function loadAllData(silent = false) {
    if (st.loading) return;
    st.loading = true;
    try {
      const [festArr, teams, cats, items, parts, regs, results, adjs] = await Promise.all([
        restGet('fest_settings?select=*&limit=1'),
        restGet('teams?select=*&order=name.asc'),
        restGet('categories?select=*&order=name.asc'),
        restGet(`items?select=*&wing=eq.${activeWing}&order=name.asc`),
        restGet('participants?select=*'),
        restGet(`registrations?select=*&wing=eq.${activeWing}`),
        restGet(`results?select=*&wing=eq.${activeWing}`),
        restGet(`point_adjustments?select=*&wing=eq.${activeWing}`)
      ]);

      st.fest = (Array.isArray(festArr) && festArr[0]) || null;
      st.teams = Array.isArray(teams) ? teams : [];
      st.categories = Array.isArray(cats) ? cats : [];
      st.items = Array.isArray(items) ? items : [];
      st.participants = Array.isArray(parts) ? parts : [];
      st.registrations = Array.isArray(regs) ? regs : [];
      st.results = Array.isArray(results) ? results : [];
      st.adjustments = Array.isArray(adjs) ? adjs : [];

      detectParticipantColumns();

      st.teamsById = {};
      st.teams.forEach(t => { st.teamsById[String(t.id)] = t; });
      st.catsById = {};
      st.categories.forEach(c => { st.catsById[String(c.id)] = c; });
      st.itemsById = {};
      st.items.forEach(it => { st.itemsById[String(it.id)] = it; });
      st.partsById = {};
      st.participants.forEach(p => { st.partsById[String(p.id)] = p; });

      st.loaded = true;
      ensureStatusPointsSidebarButton();
      updateNavCountBadge();
      hideRelocatedExplorerInParticipantsTab();
      renderParticipantsDirectory();

      if (st.isStatusTabActive) {
        renderStatusAndPointsView();
      }
    } catch (_) {
    } finally {
      st.loading = false;
    }
  }

  function getDistinctClasses() {
    const set = new Set();
    st.participants.forEach(p => {
      const c = getStudentClass(p);
      if (c) set.add(c);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }

  function getDistinctGenders() {
    if (!st.genderCol) return [];
    const set = new Set();
    st.participants.forEach(p => {
      const g = getStudentGender(p);
      if (g) set.add(g);
    });
    return Array.from(set).sort();
  }

  function computeStatusAndRankModel() {
    const map = {};
    st.participants.forEach(p => {
      const cat = st.catsById[String(p.category_id)] || null;
      const team = st.teamsById[String(p.team_id)] || null;
      map[String(p.id)] = {
        p,
        team,
        cat,
        cls: getStudentClass(p),
        photo: getStudentPhoto(p),
        limits: getCatLimits(cat),
        stageCnt: 0,
        nonStageCnt: 0,
        sportsCnt: 0,
        totalRegs: 0,
        regs: [],
        itemIds: new Set(),
        pubPoints: 0,
        allPoints: 0,
        points: 0,
        wonResults: [],
        catRank: null,
        allRank: null,
        incomplete: false
      };
    });

    // Count registrations in active wing
    st.registrations.forEach(r => {
      const pid = String(r.participant_id || '');
      const row = map[pid];
      const it = st.itemsById[String(r.item_id)];
      if (!row || !it) return;
      row.regs.push({ reg: r, item: it });
      row.itemIds.add(String(it.id));
      row.totalRegs++;
      if (isSports) row.sportsCnt++;
      else if (it.stage_type === 'Non-Stage') row.nonStageCnt++;
      else row.stageCnt++;
    });

    // Sum individual points (Published & All Entered)
    st.results.forEach(r => {
      const pid = String(r.participant_id || '');
      const row = map[pid];
      const it = st.itemsById[String(r.item_id)];
      if (!row || !it) return;

      // Individual ranks exclude Group items so team group points don't distort individual ranking
      const iType = getItemType(it).toLowerCase();
      const isGroupItem = Boolean(it.is_group || iType === 'group');
      if (isGroupItem) return;

      const pts = Number(r.points) || 0;
      const pub = isItemPublished(it);
      row.allPoints += pts;
      if (pub) row.pubPoints += pts;
      row.wonResults.push({ res: r, item: it, published: pub });
    });

    // Apply participant-level point adjustments
    st.adjustments.forEach(a => {
      if (a.target_type !== 'participant') return;
      const pid = String(a.participant_id || '');
      if (!map[pid]) return;
      const pts = Number(a.points) || 0;
      map[pid].pubPoints += pts;
      map[pid].allPoints += pts;
    });

    const allRows = Object.values(map);

    allRows.forEach(row => {
      row.points = spUi.pointsMode === 'entered' ? row.allPoints : row.pubPoints;
      const lim = row.limits;
      if (isSports) {
        row.incomplete = lim.minSports > 0 ? row.sportsCnt < lim.minSports : row.sportsCnt === 0;
      } else {
        const hasMin = lim.minStage > 0 || lim.minNonStage > 0;
        row.incomplete = hasMin
          ? (row.stageCnt < lim.minStage || row.nonStageCnt < lim.minNonStage)
          : (row.totalRegs === 0);
      }
    });

    // Compute OVERALL RANK (All Rank) across all categories (tie-aware, points > 0 only)
    const positiveOverall = allRows
      .filter(r => r.points > 0)
      .sort((a, b) => b.points - a.points || b.wonResults.length - a.wonResults.length || compareAdm(a.p, b.p));

    positiveOverall.forEach((row, idx) => {
      if (idx > 0 && row.points === positiveOverall[idx - 1].points) {
        row.allRank = positiveOverall[idx - 1].allRank;
      } else {
        row.allRank = idx + 1;
      }
    });

    // Compute CATEGORY RANK per category (tie-aware, points > 0 only)
    const byCat = {};
    allRows.forEach(r => {
      const ck = String(r.p.category_id || '__none__');
      if (!byCat[ck]) byCat[ck] = [];
      if (r.points > 0) byCat[ck].push(r);
    });

    Object.values(byCat).forEach(list => {
      list.sort((a, b) => b.points - a.points || b.wonResults.length - a.wonResults.length || compareAdm(a.p, b.p));
      list.forEach((row, idx) => {
        if (idx > 0 && row.points === list[idx - 1].points) {
          row.catRank = list[idx - 1].catRank;
        } else {
          row.catRank = idx + 1;
        }
      });
    });

    const totalIncomplete = allRows.filter(r => r.incomplete).length;

    // Apply Filters
    const q = spUi.search.trim().toLowerCase();
    let filtered = allRows.filter(r => {
      if (spUi.team && String(r.p.team_id) !== spUi.team) return false;
      if (spUi.cat && String(r.p.category_id) !== spUi.cat) return false;
      if (spUi.cls && r.cls !== spUi.cls) return false;
      if (spUi.status === 'incomplete' && !r.incomplete) return false;
      if (spUi.status === 'complete' && r.incomplete) return false;
      if (spUi.status === 'zero' && r.totalRegs > 0) return false;
      if (spUi.program && !r.itemIds.has(spUi.program)) return false;
      if (spUi.points === 'gt0' && r.points <= 0) return false;
      if (spUi.points === 'zero' && r.points > 0) return false;
      if (spUi.points === 'top3_cat' && (!r.catRank || r.catRank > 3)) return false;
      if (spUi.points === 'top10_all' && (!r.allRank || r.allRank > 10)) return false;
      if (q) {
        const hay = `${getAdmNo(r.p)} ${r.p.chest_no || ''} ${r.p.name || ''} ${r.team ? r.team.name : ''} ${r.cat ? r.cat.name : ''} ${r.cls}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Apply Sorting
    filtered.sort((a, b) => {
      if (spUi.sort === 'all_rank' || spUi.sort === 'points') {
        const ra = a.allRank ?? 999999;
        const rb = b.allRank ?? 999999;
        return ra - rb || b.points - a.points || compareAdm(a.p, b.p);
      }
      if (spUi.sort === 'cat_rank') {
        const cn = String(a.cat?.name || '').localeCompare(String(b.cat?.name || ''));
        if (cn !== 0) return cn;
        const ra = a.catRank ?? 999999;
        const rb = b.catRank ?? 999999;
        return ra - rb || b.points - a.points || compareAdm(a.p, b.p);
      }
      if (spUi.sort === 'name') {
        return String(a.p.name || '').localeCompare(String(b.p.name || ''));
      }
      if (spUi.sort === 'total') {
        return b.totalRegs - a.totalRegs || compareAdm(a.p, b.p);
      }
      return compareAdm(a.p, b.p);
    });

    return { allRows, filtered, totalIncomplete };
  }

  // =========================================================
  // 6. PART 1: "5. PARTICIPANTS" — PHOTO UPLOAD & MULTI-FILTER STUDIO
  // =========================================================
  function ensureHiddenSinglePhotoInput() {
    let inp = document.getElementById('phSinglePhotoFileInp');
    if (inp) return inp;
    inp = document.createElement('input');
    inp.id = 'phSinglePhotoFileInp';
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.style.display = 'none';
    document.body.appendChild(inp);

    inp.onchange = async e => {
      const file = e.target.files && e.target.files[0];
      const pid = singleUploadTargetId;
      inp.value = '';
      if (!file || !pid) return;
      const stu = st.partsById[String(pid)];
      try {
        notify(`Uploading photo for ${stu ? stu.name : 'student'}...`);
        const dataUrl = await compressPhotoFile(file);
        await saveStudentPhotoToDb(pid, dataUrl);
        notify(`✅ Photo saved for ${stu ? stu.name : 'student'}!`);
        renderParticipantsDirectory();
        if (st.isStatusTabActive) renderStatusAndPointsView();
      } catch (err) {
        notify(err.message, true);
      }
    };
    return inp;
  }

  function triggerSinglePhotoUpload(participantId) {
    singleUploadTargetId = String(participantId);
    ensureHiddenSinglePhotoInput().click();
  }

  function renderParticipantsDirectory() {
    const studio = ensureParticipantsStudioMount();
    if (!studio) return;

    const classes = getDistinctClasses();
    const genders = getDistinctGenders();
    const withPhotoCnt = st.participants.filter(p => Boolean(getStudentPhoto(p))).length;

    const q = dirUi.search.trim().toLowerCase();
    let filtered = st.participants.filter(p => {
      if (dirUi.team && String(p.team_id) !== dirUi.team) return false;
      if (dirUi.cat && String(p.category_id) !== dirUi.cat) return false;
      if (dirUi.cls && getStudentClass(p) !== dirUi.cls) return false;
      const hasPh = Boolean(getStudentPhoto(p));
      if (dirUi.photo === 'has' && !hasPh) return false;
      if (dirUi.photo === 'missing' && hasPh) return false;
      if (dirUi.gender && getStudentGender(p) !== dirUi.gender) return false;
      if (q) {
        const t = st.teamsById[String(p.team_id)];
        const c = st.catsById[String(p.category_id)];
        const hay = `${getAdmNo(p)} ${p.chest_no || ''} ${p.name || ''} ${t ? t.name : ''} ${c ? c.name : ''} ${getStudentClass(p)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (dirUi.sort === 'name') return String(a.name || '').localeCompare(String(b.name || ''));
      if (dirUi.sort === 'team') {
        const ta = st.teamsById[String(a.team_id)]?.name || '';
        const tb = st.teamsById[String(b.team_id)]?.name || '';
        return ta.localeCompare(tb) || compareAdm(a, b);
      }
      if (dirUi.sort === 'cat') {
        const ca = st.catsById[String(a.category_id)]?.name || '';
        const cb = st.catsById[String(b.category_id)]?.name || '';
        return ca.localeCompare(cb) || compareAdm(a, b);
      }
      if (dirUi.sort === 'cls') return getStudentClass(a).localeCompare(getStudentClass(b), undefined, { numeric: true }) || compareAdm(a, b);
      if (dirUi.sort === 'photo_missing') {
        const pa = getStudentPhoto(a) ? 1 : 0;
        const pb = getStudentPhoto(b) ? 1 : 0;
        return pa - pb || compareAdm(a, b);
      }
      return compareAdm(a, b);
    });

    const hasActiveFilter = Boolean(dirUi.search || dirUi.team || dirUi.cat || dirUi.cls || dirUi.photo !== 'all' || dirUi.gender);

    studio.innerHTML = `
      <div class="ph-panel">
        <div class="ph-head">
          <div>
            <h2 class="ph-title">👥 Participants Directory &amp; Photo Manager (${filtered.length} / ${st.participants.length})</h2>
            <p class="ph-sub">
              Upload student photos individually or in bulk (auto-matches by Admission No / Name) • Photos uploaded: <strong>${withPhotoCnt} / ${st.participants.length}</strong>
            </p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:7px;align-items:center;">
            <button type="button" id="phOpenBulkPhotoBtn" class="ph-btn primary">📸 Bulk Upload Photos</button>
            <button type="button" id="phDirPdfBtn" class="ph-btn pdf">📄 PDF</button>
            <button type="button" id="phDirXlsBtn" class="ph-btn excel">📊 Excel</button>
            <button type="button" id="phDirSyncBtn" class="ph-btn">🔄 Sync</button>
          </div>
        </div>

        <!-- Multi-Criteria Filter Bar -->
        <div class="ph-filter-box">
          <input id="phDirSearch" class="ph-inp" type="text" value="${esc(dirUi.search)}"
            placeholder="🔍 Search Adm No., Chest No., Name, Class..." />
          <select id="phDirTeam" class="ph-sel">
            <option value="">🚩 All Teams (${st.teams.length})</option>
            ${st.teams.map(t => `<option value="${esc(t.id)}" ${dirUi.team === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
          </select>
          <select id="phDirCat" class="ph-sel">
            <option value="">🏷️ All Categories (${st.categories.length})</option>
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${dirUi.cat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          <select id="phDirCls" class="ph-sel">
            <option value="">🏫 All Classes (${classes.length})</option>
            ${classes.map(cl => `<option value="${esc(cl)}" ${dirUi.cls === cl ? 'selected' : ''}>${esc(cl)}</option>`).join('')}
          </select>
          <select id="phDirPhoto" class="ph-sel">
            <option value="all" ${dirUi.photo === 'all' ? 'selected' : ''}>📸 All Photos</option>
            <option value="has" ${dirUi.photo === 'has' ? 'selected' : ''}>✅ Has Photo (${withPhotoCnt})</option>
            <option value="missing" ${dirUi.photo === 'missing' ? 'selected' : ''}>❌ No Photo (${st.participants.length - withPhotoCnt})</option>
          </select>
          ${genders.length > 0 ? `
            <select id="phDirGender" class="ph-sel">
              <option value="">⚥ All Genders</option>
              ${genders.map(g => `<option value="${esc(g)}" ${dirUi.gender === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}
            </select>
          ` : ''}
          <select id="phDirSort" class="ph-sel">
            <option value="adm" ${dirUi.sort === 'adm' ? 'selected' : ''}>↕️ Sort: Admission No</option>
            <option value="name" ${dirUi.sort === 'name' ? 'selected' : ''}>↕️ Sort: Name (A–Z)</option>
            <option value="team" ${dirUi.sort === 'team' ? 'selected' : ''}>↕️ Sort: Team</option>
            <option value="cat" ${dirUi.sort === 'cat' ? 'selected' : ''}>↕️ Sort: Category</option>
            <option value="cls" ${dirUi.sort === 'cls' ? 'selected' : ''}>↕️ Sort: Class</option>
            <option value="photo_missing" ${dirUi.sort === 'photo_missing' ? 'selected' : ''}>↕️ Sort: Missing Photo First</option>
          </select>
          ${hasActiveFilter ? `<button type="button" id="phDirResetBtn" class="ph-btn danger mini">✕ Clear</button>` : ''}
        </div>

        <!-- Filtered Participants Directory Table -->
        <div class="ph-table-wrap">
          <table class="ph-table">
            <thead>
              <tr>
                <th>Photo</th>
                <th>Adm No</th>
                <th>Student Name</th>
                <th>Team</th>
                <th>Category</th>
                <th>Class</th>
                <th class="num">Photo &amp; Actions</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0
                ? `<tr><td colspan="7" style="text-align:center;padding:30px;opacity:0.72;">No participants match the current filters.</td></tr>`
                : filtered.map(p => {
                    const team = st.teamsById[String(p.team_id)];
                    const cat = st.catsById[String(p.category_id)];
                    const cls = getStudentClass(p);
                    const photo = getStudentPhoto(p);
                    const initials = String(p.name || '?').trim().slice(0, 2).toUpperCase();
                    return `
                      <tr>
                        <td>
                          ${photo
                            ? `<img src="${esc(photo)}" alt="${esc(p.name)}" class="ph-avatar" data-ph-preview="${esc(p.id)}" title="Click to preview / change photo" />`
                            : `<span class="ph-avatar-placeholder" data-ph-up-one="${esc(p.id)}" title="Click to upload photo">${esc(initials)}</span>`
                          }
                        </td>
                        <td style="font-family:ui-monospace,monospace;font-weight:800;">#${esc(getAdmNo(p) || '—')}</td>
                        <td style="font-weight:800;">${esc(p.name || '—')}</td>
                        <td style="font-weight:700;">${esc(team ? team.name : '—')}</td>
                        <td><span class="ph-badge ph-b-slate">${esc(cat ? cat.name : '—')}</span></td>
                        <td>${cls ? `<span class="ph-badge ph-b-blue">${esc(cls)}</span>` : '<span style="opacity:0.5;">—</span>'}</td>
                        <td class="num" style="white-space:nowrap;">
                          <button type="button" class="ph-btn mini ${photo ? '' : 'primary'}" data-ph-up-one="${esc(p.id)}">
                            ${photo ? '🔄 Photo' : '📷 Upload'}
                          </button>
                          ${photo ? `<button type="button" class="ph-btn danger mini" data-ph-rm-photo="${esc(p.id)}" title="Remove Photo">✕</button>` : ''}
                          <button type="button" class="ph-btn mini" data-ph-edit-stu="${esc(p.id)}" title="Edit Student">✏️</button>
                          <button type="button" class="ph-btn danger mini" data-ph-del-stu="${esc(p.id)}" title="Delete Student">🗑️</button>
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

    // Bind Directory Events
    const sInp = studio.querySelector('#phDirSearch');
    if (sInp) {
      sInp.oninput = e => {
        dirUi.search = e.target.value;
        renderParticipantsDirectory();
        const fresh = studio.querySelector('#phDirSearch');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }
    studio.querySelector('#phDirTeam')?.addEventListener('change', e => { dirUi.team = e.target.value; renderParticipantsDirectory(); });
    studio.querySelector('#phDirCat')?.addEventListener('change', e => { dirUi.cat = e.target.value; renderParticipantsDirectory(); });
    studio.querySelector('#phDirCls')?.addEventListener('change', e => { dirUi.cls = e.target.value; renderParticipantsDirectory(); });
    studio.querySelector('#phDirPhoto')?.addEventListener('change', e => { dirUi.photo = e.target.value; renderParticipantsDirectory(); });
    studio.querySelector('#phDirGender')?.addEventListener('change', e => { dirUi.gender = e.target.value; renderParticipantsDirectory(); });
    studio.querySelector('#phDirSort')?.addEventListener('change', e => { dirUi.sort = e.target.value; renderParticipantsDirectory(); });
    studio.querySelector('#phDirResetBtn')?.addEventListener('click', () => {
      dirUi.search = ''; dirUi.team = ''; dirUi.cat = ''; dirUi.cls = ''; dirUi.photo = 'all'; dirUi.gender = '';
      renderParticipantsDirectory();
    });

    studio.querySelector('#phOpenBulkPhotoBtn')?.addEventListener('click', openBulkPhotoModal);
    studio.querySelector('#phDirSyncBtn')?.addEventListener('click', () => loadAllData(false));
    studio.querySelector('#phDirPdfBtn')?.addEventListener('click', () => exportDirectoryPDF(filtered));
    studio.querySelector('#phDirXlsBtn')?.addEventListener('click', () => exportDirectoryExcel(filtered));

    studio.querySelectorAll('[data-ph-up-one]').forEach(el => {
      el.onclick = () => triggerSinglePhotoUpload(el.dataset.phUpOne);
    });
    studio.querySelectorAll('[data-ph-preview]').forEach(el => {
      el.onclick = () => openPhotoLightbox(el.dataset.phPreview);
    });
    studio.querySelectorAll('[data-ph-rm-photo]').forEach(btn => {
      btn.onclick = async () => {
        const stu = st.partsById[btn.dataset.phRmPhoto];
        if (!confirm(`Remove photo of ${stu ? stu.name : 'this student'}?`)) return;
        try {
          await saveStudentPhotoToDb(btn.dataset.phRmPhoto, '');
          notify('✅ Photo removed.');
          renderParticipantsDirectory();
          if (st.isStatusTabActive) renderStatusAndPointsView();
        } catch (err) {
          notify(err.message, true);
        }
      };
    });
    studio.querySelectorAll('[data-ph-edit-stu]').forEach(btn => {
      btn.onclick = () => openEditStudentModal(btn.dataset.phEditStu);
    });
    studio.querySelectorAll('[data-ph-del-stu]').forEach(btn => {
      btn.onclick = async () => {
        const stu = st.partsById[btn.dataset.phDelStu];
        if (!stu) return;
        if (!confirm(`Delete student "${stu.name}" (#${getAdmNo(stu)})?`)) return;
        btn.disabled = true;
        try {
          const { error } = await db.from('participants').delete().eq('id', stu.id);
          if (error) throw error;
          notify(`✅ "${stu.name}" deleted.`);
          await loadAllData(true);
        } catch (err) {
          notify('Delete failed: ' + err.message, true);
          btn.disabled = false;
        }
      };
    });
  }

  // =========================================================
  // 7. BULK PHOTO UPLOAD MODAL (MULTI-FILE / FOLDER / AUTO-MATCH)
  // =========================================================
  function openBulkPhotoModal() {
    document.getElementById('phModalWrap')?.remove();
    let queue = []; // { id, file, fileName, previewUrl, matchedId, matchVia }

    const sortedStudents = st.participants.slice().sort(compareAdm);

    const wrap = document.createElement('div');
    wrap.id = 'phModalWrap';
    wrap.className = 'ph-modal-bg';
    wrap.innerHTML = `
      <div class="ph-modal-box">
        <div class="ph-modal-head">
          <div>
            <h3 style="margin:0;font-size:18.5px;font-weight:900;">📸 Bulk Upload Student Photos</h3>
            <p style="margin:3px 0 0;font-size:12px;opacity:0.76;">
              Name photo files by <strong>Admission No.</strong> (e.g. <code>101.jpg</code>, <code>101_Name.png</code>) or <strong>Student Name</strong> — auto-matches &amp; compresses automatically!
            </p>
          </div>
          <button type="button" id="phBulkCloseX" style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div class="ph-modal-body">
          <div id="phPhotoDrop" class="ph-dropzone">
            <input id="phMultiFileInp" type="file" accept="image/*" multiple style="display:none;" />
            <input id="phFolderFileInp" type="file" accept="image/*" webkitdirectory multiple style="display:none;" />
            <div style="font-size:32px;margin-bottom:5px;">🖼️</div>
            <div style="font-weight:900;font-size:14px;">Drag &amp; Drop Student Photos Here</div>
            <div style="font-size:11.5px;opacity:0.75;margin-top:3px;">
              Supports JPG, PNG, WebP • Auto-resized cleanly for fast loading across Portal, Profiles &amp; Certificates
            </div>
            <div style="margin-top:12px;display:flex;justify-content:center;gap:8px;flex-wrap:wrap;">
              <button type="button" id="phPickMultiBtn" class="ph-btn primary">📁 Select Multiple Photos</button>
              <button type="button" id="phPickFolderBtn" class="ph-btn">📂 Select Photo Folder</button>
            </div>
          </div>

          <div id="phBulkQueueWrap" style="display:none;margin-top:14px;">
            <div id="phBulkSummary" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;padding:10px 13px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:12px;font-weight:800;"></div>
            <div class="ph-table-wrap" style="max-height:330px;overflow:auto;">
              <table class="ph-table">
                <thead>
                  <tr>
                    <th>Photo</th>
                    <th>File Name</th>
                    <th>Matched Student (Editable)</th>
                    <th>Status</th>
                    <th class="num">Remove</th>
                  </tr>
                </thead>
                <tbody id="phBulkTbody"></tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="ph-modal-foot">
          <div id="phBulkProgress" style="font-size:12px;font-weight:800;opacity:0.8;">Select photos to preview auto-matching</div>
          <div style="display:flex;gap:8px;">
            <button type="button" id="phBulkCancelBtn" class="ph-btn">Cancel</button>
            <button type="button" id="phBulkStartBtn" class="ph-btn primary" disabled>🚀 Upload Matched Photos</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);

    const multiInp = document.getElementById('phMultiFileInp');
    const folderInp = document.getElementById('phFolderFileInp');
    const drop = document.getElementById('phPhotoDrop');
    const startBtn = document.getElementById('phBulkStartBtn');
    const progEl = document.getElementById('phBulkProgress');

    function closeAndCleanup() {
      queue.forEach(item => { try { URL.revokeObjectURL(item.previewUrl); } catch (_) {} });
      wrap.remove();
    }

    wrap.addEventListener('click', e => { if (e.target === wrap) closeAndCleanup(); });
    document.getElementById('phBulkCloseX').onclick = closeAndCleanup;
    document.getElementById('phBulkCancelBtn').onclick = closeAndCleanup;
    document.getElementById('phPickMultiBtn').onclick = e => { e.stopPropagation(); multiInp.click(); };
    document.getElementById('phPickFolderBtn').onclick = e => { e.stopPropagation(); folderInp.click(); };
    drop.onclick = () => multiInp.click();

    function renderQueue() {
      const qWrap = document.getElementById('phBulkQueueWrap');
      const sum = document.getElementById('phBulkSummary');
      const tbody = document.getElementById('phBulkTbody');

      if (!queue.length) {
        qWrap.style.display = 'none';
        startBtn.disabled = true;
        startBtn.textContent = '🚀 Upload Matched Photos';
        progEl.textContent = 'Select photos to preview auto-matching';
        return;
      }

      const matched = queue.filter(q => Boolean(q.matchedId));
      const unmatched = queue.length - matched.length;

      qWrap.style.display = 'block';
      sum.innerHTML = `
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <span>Total Selected: <strong>${queue.length}</strong></span>
          <span class="ph-badge ph-b-green">✅ Matched: ${matched.length}</span>
          ${unmatched ? `<span class="ph-badge ph-b-amber">⚠️ Unmatched: ${unmatched}</span>` : ''}
        </div>
        <button type="button" id="phClearQueueBtn" class="ph-btn danger mini">🗑️ Clear All</button>
      `;

      const studentOptionsHtml = sortedStudents.map(p => {
        const t = st.teamsById[String(p.team_id)];
        return `<option value="${esc(p.id)}">#${esc(getAdmNo(p))} — ${esc(p.name)}${t ? ' (' + esc(t.code || t.name) + ')' : ''}</option>`;
      }).join('');

      tbody.innerHTML = queue.map((item, idx) => {
        const stu = item.matchedId ? st.partsById[String(item.matchedId)] : null;
        const alreadyHas = stu && Boolean(getStudentPhoto(stu));
        return `
          <tr>
            <td><img src="${item.previewUrl}" class="ph-avatar-sm" alt="" /></td>
            <td style="font-family:ui-monospace,monospace;font-size:11.5px;max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(item.fileName)}">${esc(item.fileName)}</td>
            <td>
              <select class="ph-sel" data-q-sel="${idx}" style="width:100%;max-width:300px;padding:5px 8px !important;font-size:11.5px !important;">
                <option value="">-- Select Student --</option>
                ${studentOptionsHtml}
              </select>
            </td>
            <td>
              ${stu
                ? `<span class="ph-badge ${alreadyHas ? 'ph-b-blue' : 'ph-b-green'}">${alreadyHas ? '🔄 Replace Photo' : '✅ Ready'} (${esc(item.matchVia)})</span>`
                : `<span class="ph-badge ph-b-amber">⚠️ Pick Student</span>`
              }
            </td>
            <td class="num"><button type="button" class="ph-btn danger mini" data-q-rm="${idx}">✕</button></td>
          </tr>
        `;
      }).join('');

      // Set selected values safely
      queue.forEach((item, idx) => {
        const sel = tbody.querySelector(`[data-q-sel="${idx}"]`);
        if (sel && item.matchedId) sel.value = String(item.matchedId);
        if (sel) {
          sel.onchange = () => {
            item.matchedId = sel.value;
            item.matchVia = sel.value ? 'Manual' : '';
            renderQueue();
          };
        }
      });

      tbody.querySelectorAll('[data-q-rm]').forEach(btn => {
        btn.onclick = () => {
          const idx = Number(btn.dataset.qRm);
          if (queue[idx]) {
            try { URL.revokeObjectURL(queue[idx].previewUrl); } catch (_) {}
            queue.splice(idx, 1);
            renderQueue();
          }
        };
      });

      document.getElementById('phClearQueueBtn')?.addEventListener('click', () => {
        queue.forEach(item => { try { URL.revokeObjectURL(item.previewUrl); } catch (_) {} });
        queue = [];
        renderQueue();
      });

      startBtn.disabled = matched.length === 0;
      startBtn.textContent = matched.length > 0
        ? `🚀 Upload ${matched.length} Photo${matched.length > 1 ? 's' : ''}`
        : '🚀 Nothing Matched';
      progEl.textContent = matched.length > 0
        ? `Ready to upload ${matched.length} matched student photo${matched.length > 1 ? 's' : ''}.`
        : 'Assign students from the dropdown to upload.';
    }

    function addFiles(fileList) {
      const files = Array.from(fileList || []).filter(f => f && f.type.startsWith('image/'));
      if (!files.length) {
        notify('No image files found in selection.', true);
        return;
      }
      files.forEach(file => {
        const hit = matchFileToStudent(file.name);
        queue.push({
          file,
          fileName: file.name,
          previewUrl: URL.createObjectURL(file),
          matchedId: hit ? String(hit.student.id) : '',
          matchVia: hit ? hit.via : ''
        });
      });
      renderQueue();
    }

    multiInp.onchange = e => { addFiles(e.target.files); multiInp.value = ''; };
    folderInp.onchange = e => { addFiles(e.target.files); folderInp.value = ''; };

    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('drag'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
    drop.addEventListener('drop', e => {
      e.preventDefault();
      drop.classList.remove('drag');
      addFiles(e.dataTransfer.files);
    });

    startBtn.onclick = async () => {
      const targets = queue.filter(q => Boolean(q.matchedId));
      if (!targets.length) return;

      startBtn.disabled = true;
      let done = 0;
      let failed = 0;
      let schemaErr = '';

      for (const item of targets) {
        progEl.textContent = `Uploading ${done + 1} / ${targets.length}...`;
        try {
          const dataUrl = await compressPhotoFile(item.file);
          await saveStudentPhotoToDb(item.matchedId, dataUrl);
          done++;
        } catch (err) {
          failed++;
          if (/photo_url/i.test(err.message || '')) {
            schemaErr = err.message;
            break;
          }
        }
      }

      if (schemaErr) {
        notify(schemaErr, true);
        progEl.textContent = schemaErr;
        startBtn.disabled = false;
        return;
      }

      closeAndCleanup();
      notify(`✅ Uploaded ${done} student photo${done !== 1 ? 's' : ''}${failed ? ` (${failed} failed)` : ''}!`);
      renderParticipantsDirectory();
      if (st.isStatusTabActive) renderStatusAndPointsView();
    };
  }

  // =========================================================
  // 8. PHOTO LIGHTBOX & EDIT STUDENT MODAL
  // =========================================================
  function openPhotoLightbox(participantId) {
    const p = st.partsById[String(participantId)];
    if (!p) return;
    const photo = getStudentPhoto(p);
    document.getElementById('phModalWrap')?.remove();

    const wrap = document.createElement('div');
    wrap.id = 'phModalWrap';
    wrap.className = 'ph-modal-bg';
    wrap.innerHTML = `
      <div class="ph-modal-box" style="max-width:400px;">
        <div class="ph-modal-head">
          <div>
            <h3 style="margin:0;font-size:17px;font-weight:900;">${esc(p.name)}</h3>
            <div style="font-size:12px;opacity:0.72;">#${esc(getAdmNo(p))} • ${esc(st.teamsById[String(p.team_id)]?.name || '')}</div>
          </div>
          <button type="button" id="phLbClose" style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>
        <div class="ph-modal-body" style="text-align:center;">
          ${photo
            ? `<img src="${esc(photo)}" alt="${esc(p.name)}" style="max-width:260px;max-height:260px;border-radius:16px;border:2px solid #cbd5e1;object-fit:cover;" />`
            : `<div style="padding:36px;opacity:0.6;">No photo uploaded yet.</div>`
          }
        </div>
        <div class="ph-modal-foot" style="justify-content:center;">
          <button type="button" id="phLbChange" class="ph-btn primary">🔄 Change Photo</button>
          ${photo ? `<button type="button" id="phLbRemove" class="ph-btn danger">🗑️ Remove</button>` : ''}
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('phLbClose').onclick = () => wrap.remove();
    document.getElementById('phLbChange').onclick = () => { wrap.remove(); triggerSinglePhotoUpload(p.id); };
    document.getElementById('phLbRemove')?.addEventListener('click', async () => {
      if (!confirm(`Remove photo of ${p.name}?`)) return;
      try {
        await saveStudentPhotoToDb(p.id, '');
        wrap.remove();
        notify('✅ Photo removed.');
        renderParticipantsDirectory();
        if (st.isStatusTabActive) renderStatusAndPointsView();
      } catch (err) {
        notify(err.message, true);
      }
    });
  }

  function openEditStudentModal(participantId) {
    const p = st.partsById[String(participantId)];
    if (!p) return;
    document.getElementById('phModalWrap')?.remove();

    let draftPhoto = getStudentPhoto(p);

    const wrap = document.createElement('div');
    wrap.id = 'phModalWrap';
    wrap.className = 'ph-modal-bg';
    wrap.innerHTML = `
      <div class="ph-modal-box" style="max-width:520px;">
        <div class="ph-modal-head">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:900;">✏️ Edit Participant Details</h3>
            <div style="font-size:12px;opacity:0.75;">Update student info &amp; photo</div>
          </div>
          <button type="button" id="phEdClose" style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <form id="phEditStuForm" class="ph-modal-body" style="display:flex;flex-direction:column;gap:11px;">
          <div style="display:flex;align-items:center;gap:14px;padding:12px;border-radius:14px;background:#f8fafc;border:1px solid #e2e8f0;">
            <img id="phEdPhotoPreview" src="${esc(draftPhoto || '')}" style="width:68px;height:68px;border-radius:14px;object-fit:cover;border:1.5px solid #cbd5e1;${draftPhoto ? '' : 'display:none;'}" />
            <div id="phEdPhotoEmpty" style="width:68px;height:68px;border-radius:14px;border:1.5px dashed #cbd5e1;display:${draftPhoto ? 'none' : 'flex'};align-items:center;justify-content:center;font-size:24px;opacity:0.6;">👤</div>
            <div style="flex:1;">
              <input id="phEdPhotoFile" type="file" accept="image/*" style="display:none;" />
              <div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:6px;">
                <button type="button" id="phEdPickPhoto" class="ph-btn primary mini">📷 Choose Photo</button>
                <button type="button" id="phEdClrPhoto" class="ph-btn danger mini" style="${draftPhoto ? '' : 'display:none;'}">✕ Remove</button>
              </div>
              <input id="phEdPhotoUrl" class="ph-inp" type="text" value="${draftPhoto.startsWith('http') ? esc(draftPhoto) : ''}" placeholder="Or paste photo URL (optional)" style="width:100%;padding:6px 9px !important;font-size:11.5px !important;" />
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1.6fr;gap:10px;">
            <div>
              <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px;">Admission No</label>
              <input id="phEdAdm" class="ph-inp" type="text" value="${esc(getAdmNo(p))}" required style="width:100%;" />
            </div>
            <div>
              <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px;">Student Name</label>
              <input id="phEdName" class="ph-inp" type="text" value="${esc(p.name || '')}" required style="width:100%;" />
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <div>
              <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px;">Team</label>
              <select id="phEdTeam" class="ph-sel" style="width:100%;">
                ${st.teams.map(t => `<option value="${esc(t.id)}" ${String(p.team_id) === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px;">Category</label>
              <select id="phEdCat" class="ph-sel" style="width:100%;">
                ${st.categories.map(c => `<option value="${esc(c.id)}" ${String(p.category_id) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div>
            <label style="display:block;font-size:11.5px;font-weight:800;margin-bottom:4px;">Class / Division</label>
            <input id="phEdCls" class="ph-inp" type="text" value="${esc(getStudentClass(p))}" placeholder="e.g. Class 10" style="width:100%;" />
          </div>

          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px;">
            <button type="button" id="phEdCancel" class="ph-btn">Cancel</button>
            <button type="submit" id="phEdSaveBtn" class="ph-btn primary">💾 Save Changes</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(wrap);

    const prevImg = document.getElementById('phEdPhotoPreview');
    const emptyBox = document.getElementById('phEdPhotoEmpty');
    const clrBtn = document.getElementById('phEdClrPhoto');
    const fileInp = document.getElementById('phEdPhotoFile');
    const urlInp = document.getElementById('phEdPhotoUrl');

    function syncPreview(src) {
      draftPhoto = src || '';
      if (draftPhoto) {
        prevImg.src = draftPhoto;
        prevImg.style.display = 'block';
        emptyBox.style.display = 'none';
        clrBtn.style.display = 'inline-flex';
      } else {
        prevImg.style.display = 'none';
        emptyBox.style.display = 'flex';
        clrBtn.style.display = 'none';
      }
    }

    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('phEdClose').onclick = () => wrap.remove();
    document.getElementById('phEdCancel').onclick = () => wrap.remove();
    document.getElementById('phEdPickPhoto').onclick = () => fileInp.click();
    clrBtn.onclick = () => { urlInp.value = ''; syncPreview(''); };

    fileInp.onchange = async e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const dataUrl = await compressPhotoFile(f);
        urlInp.value = '';
        syncPreview(dataUrl);
      } catch (err) {
        notify(err.message, true);
      }
    };

    urlInp.oninput = () => {
      const v = urlInp.value.trim();
      if (v) syncPreview(v);
    };

    document.getElementById('phEditStuForm').onsubmit = async e => {
      e.preventDefault();
      const saveBtn = document.getElementById('phEdSaveBtn');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';

      const adm = document.getElementById('phEdAdm').value.trim();
      const name = document.getElementById('phEdName').value.trim();
      const team_id = document.getElementById('phEdTeam').value;
      const category_id = document.getElementById('phEdCat').value;
      const clsVal = document.getElementById('phEdCls').value.trim();

      const payload = { name, team_id, category_id };
      if ('admission_no' in p) payload.admission_no = adm;
      if ('chest_no' in p) payload.chest_no = adm;
      if (st.classCol) payload[st.classCol] = clsVal;
      if (draftPhoto !== getStudentPhoto(p)) payload.photo_url = draftPhoto;

      try {
        let attempts = 0;
        while (attempts < 4) {
          attempts++;
          const { error } = await db.from('participants').update(payload).eq('id', p.id);
          if (!error) break;
          const msg = String(error.message || '');
          const colMatch = msg.match(/Could not find the '([^']+)' column/i) ||
                           msg.match(/column "([^"]+)" of relation "participants" does not exist/i);
          if (colMatch && colMatch[1] && colMatch[1] !== 'name') {
            if (colMatch[1] === 'photo_url') {
              throw new Error('Run SQL in Supabase to enable photos: ALTER TABLE public.participants ADD COLUMN IF NOT EXISTS photo_url TEXT;');
            }
            delete payload[colMatch[1]];
          } else {
            throw error;
          }
        }
        wrap.remove();
        notify(`✅ "${name}" updated!`);
        await loadAllData(true);
      } catch (err) {
        notify(err.message, true);
        saveBtn.disabled = false;
        saveBtn.textContent = '💾 Save Changes';
      }
    };
  }

  // =========================================================
  // 9. PART 2: NEW MENU "11. PARTICIPANTS STATUS & POINTS"
  //    (WITH CATEGORY RANK & OVERALL RANK / ALL RANK)
  // =========================================================
  function renderStatusAndPointsView() {
    const sec = ensureStatusPointsSection();
    if (!sec) return;

    const { allRows, filtered, totalIncomplete } = computeStatusAndRankModel();
    const classes = getDistinctClasses();

    sec.innerHTML = `
      <div class="ph-panel">
        <div class="ph-head">
          <div>
            <h2 class="ph-title">🏅 ${wingIcon} Participants Status &amp; Points (${filtered.length} / ${allRows.length})</h2>
            <p class="ph-sub">
              Click any student's name to view registered programs, points breakdown, <strong>Category Rank</strong> &amp; <strong>All Rank</strong>.
              Students below required ${isSports ? 'Sports' : 'Stage / Non-Stage'} minimums are highlighted in <strong style="color:#dc2626;">RED</strong> (${totalIncomplete} incomplete).
            </p>
          </div>
          <div class="ph-seg" title="Switch points calculation between Official Published (P) and All Entered results">
            <button type="button" class="ph-seg-btn ${spUi.pointsMode === 'published' ? 'active' : ''}" data-ph-pmode="published">🚀 Published (P)</button>
            <button type="button" class="ph-seg-btn ${spUi.pointsMode === 'entered' ? 'active' : ''}" data-ph-pmode="entered">📥 All Entered</button>
          </div>
        </div>

        <!-- Export & Action Buttons -->
        <div class="ph-actions">
          <button type="button" id="phSpPdfBtn" class="ph-btn pdf">📄 PDF</button>
          <button type="button" id="phSpXlsBtn" class="ph-btn excel">📊 Excel</button>
          <button type="button" id="phSpEmailBtn" class="ph-btn email">📧 Email</button>
          <button type="button" id="phSpWaBtn" class="ph-btn wa">💬 WhatsApp</button>
          <button type="button" id="phSpSyncBtn" class="ph-btn">🔄 Sync</button>
        </div>

        <!-- Filters -->
        <div class="ph-filter-box">
          <input id="phSpSearch" class="ph-inp" type="text" value="${esc(spUi.search)}"
            placeholder="🔍 Search Adm No. or Name..." />
          <select id="phSpTeam" class="ph-sel">
            <option value="">🚩 All Teams</option>
            ${st.teams.map(t => `<option value="${esc(t.id)}" ${spUi.team === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
          </select>
          <select id="phSpCat" class="ph-sel">
            <option value="">🏷️ All Categories</option>
            ${st.categories.map(c => `<option value="${esc(c.id)}" ${spUi.cat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          <select id="phSpCls" class="ph-sel">
            <option value="">🏫 All Classes (${classes.length})</option>
            ${classes.map(cl => `<option value="${esc(cl)}" ${spUi.cls === cl ? 'selected' : ''}>${esc(cl)}</option>`).join('')}
          </select>
          <select id="phSpStatus" class="ph-sel">
            <option value="all" ${spUi.status === 'all' ? 'selected' : ''}>🚦 All Status (${allRows.length})</option>
            <option value="incomplete" ${spUi.status === 'incomplete' ? 'selected' : ''}>🔴 Incomplete (${totalIncomplete})</option>
            <option value="complete" ${spUi.status === 'complete' ? 'selected' : ''}>✅ Complete (${allRows.length - totalIncomplete})</option>
            <option value="zero" ${spUi.status === 'zero' ? 'selected' : ''}>⚪ 0 Programs</option>
          </select>
          <select id="phSpProg" class="ph-sel">
            <option value="">📋 All Programs</option>
            ${st.items.map(it => `<option value="${esc(it.id)}" ${spUi.program === String(it.id) ? 'selected' : ''}>${it.item_code ? '[' + esc(it.item_code) + '] ' : ''}${esc(it.name)}</option>`).join('')}
          </select>
          <select id="phSpPoints" class="ph-sel">
            <option value="all" ${spUi.points === 'all' ? 'selected' : ''}>🏆 Any Points</option>
            <option value="gt0" ${spUi.points === 'gt0' ? 'selected' : ''}>🏆 Point Holders (&gt; 0)</option>
            <option value="top3_cat" ${spUi.points === 'top3_cat' ? 'selected' : ''}>🏅 Top 3 in Category</option>
            <option value="top10_all" ${spUi.points === 'top10_all' ? 'selected' : ''}>🌟 Top 10 Overall</option>
            <option value="zero" ${spUi.points === 'zero' ? 'selected' : ''}>0 Points Only</option>
          </select>
          <select id="phSpSort" class="ph-sel">
            <option value="adm" ${spUi.sort === 'adm' ? 'selected' : ''}>↕️ Sort: Admission No</option>
            <option value="all_rank" ${spUi.sort === 'all_rank' ? 'selected' : ''}>🌟 Sort: All Rank (Overall)</option>
            <option value="cat_rank" ${spUi.sort === 'cat_rank' ? 'selected' : ''}>🏅 Sort: Category Rank</option>
            <option value="points" ${spUi.sort === 'points' ? 'selected' : ''}>🏆 Sort: Points (High → Low)</option>
            <option value="name" ${spUi.sort === 'name' ? 'selected' : ''}>🔤 Sort: Name (A–Z)</option>
            <option value="total" ${spUi.sort === 'total' ? 'selected' : ''}>📊 Sort: Total Programs</option>
          </select>
        </div>

        <!-- Status & Rank Table -->
        <div class="ph-table-wrap">
          <table class="ph-table">
            <thead>
              <tr>
                <th>Admission No</th>
                <th>Student Name (Click for Details)</th>
                <th>Team</th>
                <th>Category &amp; Class</th>
                ${isSports
                  ? `<th class="num">⚽ Sports</th>`
                  : `<th class="num">🎭 Stage</th>
                     <th class="num">✍️ Non-Stage</th>`
                }
                <th class="num">📊 Total</th>
                <th class="num">🏆 Points</th>
                <th class="num">🏅 Cat Rank</th>
                <th class="num">🌟 All Rank</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0
                ? `<tr><td colspan="${isSports ? 9 : 10}" style="text-align:center;padding:30px;opacity:0.72;">No students match the selected filters.</td></tr>`
                : filtered.map(r => {
                    const lim = r.limits;
                    const stageBad = !isSports && (lim.minStage > 0 ? r.stageCnt < lim.minStage : r.totalRegs === 0);
                    const nsBad = !isSports && (lim.minNonStage > 0 ? r.nonStageCnt < lim.minNonStage : r.totalRegs === 0);
                    const spBad = isSports && (lim.minSports > 0 ? r.sportsCnt < lim.minSports : r.sportsCnt === 0);
                    const initials = String(r.p.name || '?').trim().slice(0, 2).toUpperCase();

                    return `
                      <tr class="${r.incomplete ? 'ph-row-incomplete' : ''}">
                        <td style="font-family:ui-monospace,monospace;font-weight:800;">#${esc(getAdmNo(r.p) || '—')}</td>
                        <td>
                          <div class="ph-avatar-wrap">
                            ${r.photo
                              ? `<img src="${esc(r.photo)}" alt="${esc(r.p.name)}" class="ph-avatar-sm" />`
                              : `<span class="ph-avatar-placeholder sm">${esc(initials)}</span>`
                            }
                            <div>
                              <button type="button" class="ph-stu-link" data-ph-profile="${esc(r.p.id)}">${esc(r.p.name || '—')}</button>
                              <div style="font-size:11px;opacity:0.72;margin-top:2px;">
                                ${r.totalRegs} ${activeWing} program${r.totalRegs !== 1 ? 's' : ''} registered
                              </div>
                            </div>
                          </div>
                        </td>
                        <td style="font-weight:800;">${esc(r.team ? r.team.name : '—')}</td>
                        <td>
                          <div style="font-weight:800;">${esc(r.cat ? r.cat.name : '—')}</div>
                          ${r.cls ? `<div style="font-size:11px;opacity:0.72;">${esc(r.cls)}</div>` : ''}
                        </td>
                        ${isSports
                          ? `<td class="num"><span class="ph-pill-cnt ${spBad ? 'bad' : 'ok'}">${r.sportsCnt}/${lim.maxSports}</span></td>`
                          : `<td class="num"><span class="ph-pill-cnt ${stageBad ? 'bad' : 'ok'}">${r.stageCnt}/${lim.maxStage}</span></td>
                             <td class="num"><span class="ph-pill-cnt ${nsBad ? 'bad' : 'ok'}">${r.nonStageCnt}/${lim.maxNonStage}</span></td>`
                        }
                        <td class="num"><span class="ph-pill-cnt ${r.incomplete ? 'bad' : 'ok'}">${r.totalRegs}</span></td>
                        <td class="num" style="font-weight:900;font-size:14px;color:${r.points > 0 ? '#059669' : 'inherit'};">${fmtNum(r.points)}</td>
                        <td class="num">${formatRankBadge(r.catRank, 'cat')}</td>
                        <td class="num">${formatRankBadge(r.allRank, 'all')}</td>
                      </tr>
                    `;
                  }).join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    // Bind Events
    const sInp = sec.querySelector('#phSpSearch');
    if (sInp) {
      sInp.oninput = e => {
        spUi.search = e.target.value;
        renderStatusAndPointsView();
        const fresh = sec.querySelector('#phSpSearch');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      };
    }

    sec.querySelectorAll('[data-ph-pmode]').forEach(btn => {
      btn.onclick = () => { spUi.pointsMode = btn.dataset.phPmode; renderStatusAndPointsView(); };
    });

    sec.querySelector('#phSpTeam')?.addEventListener('change', e => { spUi.team = e.target.value; renderStatusAndPointsView(); });
    sec.querySelector('#phSpCat')?.addEventListener('change', e => { spUi.cat = e.target.value; renderStatusAndPointsView(); });
    sec.querySelector('#phSpCls')?.addEventListener('change', e => { spUi.cls = e.target.value; renderStatusAndPointsView(); });
    sec.querySelector('#phSpStatus')?.addEventListener('change', e => { spUi.status = e.target.value; renderStatusAndPointsView(); });
    sec.querySelector('#phSpProg')?.addEventListener('change', e => { spUi.program = e.target.value; renderStatusAndPointsView(); });
    sec.querySelector('#phSpPoints')?.addEventListener('change', e => { spUi.points = e.target.value; renderStatusAndPointsView(); });
    sec.querySelector('#phSpSort')?.addEventListener('change', e => { spUi.sort = e.target.value; renderStatusAndPointsView(); });

    sec.querySelector('#phSpSyncBtn')?.addEventListener('click', () => loadAllData(false));
    sec.querySelector('#phSpPdfBtn')?.addEventListener('click', () => exportStatusPointsPDF(filtered));
    sec.querySelector('#phSpXlsBtn')?.addEventListener('click', () => exportStatusPointsExcel(filtered));
    sec.querySelector('#phSpEmailBtn')?.addEventListener('click', () => openEmailReportModal(filtered));
    sec.querySelector('#phSpWaBtn')?.addEventListener('click', () => shareWhatsAppReport(filtered));

    sec.querySelectorAll('[data-ph-profile]').forEach(btn => {
      btn.onclick = () => {
        const row = allRows.find(x => String(x.p.id) === btn.dataset.phProfile);
        if (row) openStudentProfileModal(row);
      };
    });
  }

  // =========================================================
  // 10. STUDENT PROFILE & POINTS BREAKDOWN MODAL
  // =========================================================
  function openStudentProfileModal(row) {
    document.getElementById('phModalWrap')?.remove();
    const p = row.p;
    const initials = String(p.name || '?').trim().slice(0, 2).toUpperCase();
    const visibleWins = spUi.pointsMode === 'entered'
      ? row.wonResults
      : row.wonResults.filter(w => w.published);

    const wrap = document.createElement('div');
    wrap.id = 'phModalWrap';
    wrap.className = 'ph-modal-bg';
    wrap.innerHTML = `
      <div class="ph-modal-box" style="max-width:700px;">
        <div class="ph-modal-head">
          <div style="display:flex;align-items:center;gap:14px;">
            ${row.photo
              ? `<img src="${esc(row.photo)}" alt="${esc(p.name)}" style="width:66px;height:66px;border-radius:16px;object-fit:cover;border:2px solid #cbd5e1;" />`
              : `<div style="width:66px;height:66px;border-radius:16px;background:#eef2ff;color:#4f46e5;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:22px;">${esc(initials)}</div>`
            }
            <div>
              <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:4px;">
                <span class="ph-badge ph-b-blue">#${esc(getAdmNo(p))}</span>
                ${row.team ? `<span class="ph-badge ph-b-purple">${esc(row.team.name)}</span>` : ''}
                ${row.cat ? `<span class="ph-badge ph-b-slate">${esc(row.cat.name)}</span>` : ''}
                ${row.cls ? `<span class="ph-badge ph-b-slate">${esc(row.cls)}</span>` : ''}
              </div>
              <h3 style="margin:0;font-size:20px;font-weight:900;">${esc(p.name)}</h3>
            </div>
          </div>
          <button type="button" id="phProfClose" style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div class="ph-modal-body">
          <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:16px;">
            <div style="padding:11px;border-radius:13px;background:#f0fdf4;border:1px solid #bbf7d0;text-align:center;">
              <div style="font-size:10.5px;font-weight:800;color:#166534;">POINTS</div>
              <div style="font-size:22px;font-weight:900;color:#15803d;">${fmtNum(row.points)}</div>
            </div>
            <div style="padding:11px;border-radius:13px;background:#eff6ff;border:1px solid #bfdbfe;text-align:center;">
              <div style="font-size:10.5px;font-weight:800;color:#1d4ed8;">CATEGORY RANK</div>
              <div style="font-size:20px;font-weight:900;margin-top:2px;">${row.catRank ? '#' + row.catRank : '—'}</div>
            </div>
            <div style="padding:11px;border-radius:13px;background:#f5f3ff;border:1px solid #ddd6fe;text-align:center;">
              <div style="font-size:10.5px;font-weight:800;color:#6d28d9;">ALL RANK</div>
              <div style="font-size:20px;font-weight:900;margin-top:2px;">${row.allRank ? '#' + row.allRank : '—'}</div>
            </div>
            <div style="padding:11px;border-radius:13px;background:#f8fafc;border:1px solid #e2e8f0;text-align:center;">
              <div style="font-size:10.5px;font-weight:800;opacity:0.7;">PROGRAMS</div>
              <div style="font-size:22px;font-weight:900;">${row.totalRegs}</div>
            </div>
          </div>

          <div style="font-weight:900;font-size:14px;margin-bottom:8px;">🏆 Earned Individual Points (${visibleWins.length})</div>
          ${visibleWins.length === 0
            ? `<div style="padding:12px;border-radius:11px;background:#f8fafc;border:1px solid #e2e8f0;font-size:12.5px;opacity:0.72;margin-bottom:16px;">No ${spUi.pointsMode === 'published' ? 'published' : 'entered'} individual points yet.</div>`
            : `<div class="ph-table-wrap" style="margin-bottom:16px;">
                 <table class="ph-table">
                   <thead><tr><th>Program</th><th class="num">Position &amp; Grade</th><th class="num">Points</th></tr></thead>
                   <tbody>
                     ${visibleWins.map(w => `
                       <tr>
                         <td style="font-weight:800;">${w.item.item_code ? `[${esc(w.item.item_code)}] ` : ''}${esc(w.item.name)}</td>
                         <td class="num"><span class="ph-badge ph-b-blue">${esc(w.res.position || '—')}${w.res.grade && w.res.grade !== 'None' ? ' • ' + esc(w.res.grade) : ''}</span></td>
                         <td class="num" style="font-weight:900;color:#059669;">+${fmtNum(w.res.points)}</td>
                       </tr>
                     `).join('')}
                   </tbody>
                 </table>
               </div>`
          }

          <div style="font-weight:900;font-size:14px;margin-bottom:8px;">📋 Registered ${activeWing} Programs (${row.regs.length})</div>
          ${row.regs.length === 0
            ? `<div style="padding:12px;border-radius:11px;background:#fef2f2;border:1px solid #fecaca;color:#991b1b;font-size:12.5px;font-weight:700;">No ${activeWing} programs registered yet.</div>`
            : `<div class="ph-table-wrap">
                 <table class="ph-table">
                   <thead><tr><th>Code</th><th>Program</th><th>Stage / Type</th><th>Song / Topic</th></tr></thead>
                   <tbody>
                     ${row.regs.map(x => `
                       <tr>
                         <td style="font-family:ui-monospace,monospace;font-weight:800;">${esc(x.item.item_code || '—')}</td>
                         <td style="font-weight:800;">${esc(x.item.name)}</td>
                         <td><span class="ph-badge ph-b-slate">${esc(x.item.stage_type || 'Stage')} • ${esc(getItemType(x.item))}</span></td>
                         <td style="font-size:12px;">${esc(x.reg.item_title || '—')}</td>
                       </tr>
                     `).join('')}
                   </tbody>
                 </table>
               </div>`
          }
        </div>

        <div class="ph-modal-foot">
          <button type="button" id="phProfPhotoBtn" class="ph-btn">📷 ${row.photo ? 'Change Photo' : 'Upload Photo'}</button>
          <button type="button" id="phProfDone" class="ph-btn primary">Close</button>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('phProfClose').onclick = () => wrap.remove();
    document.getElementById('phProfDone').onclick = () => wrap.remove();
    document.getElementById('phProfPhotoBtn').onclick = () => {
      wrap.remove();
      triggerSinglePhotoUpload(p.id);
    };
  }

  // =========================================================
  // 11. EXPORTS (PDF, EXCEL, EMAIL, WHATSAPP)
  // =========================================================
  function getFestTitle() {
    const f = st.fest || {};
    return isSports ? (f.sports_name || f.name || 'Sports Meet') : (f.name || 'Arts Fest');
  }

  function exportDirectoryPDF(list) {
    if (!list.length) { notify('No participants to export.', true); return; }
    const w = window.open('', '_blank');
    if (!w) { notify('Please allow pop-ups to print/save PDF.', true); return; }

    w.document.write(`
      <!DOCTYPE html><html><head><meta charset="UTF-8" />
      <title>${esc(getFestTitle())} — Participants List</title>
      <style>
        @page { size: A4 portrait; margin: 10mm; }
        body { font-family: system-ui, sans-serif; color: #0f172a; margin: 0; }
        h1 { margin: 0 0 4px; font-size: 18px; text-align: center; text-transform: uppercase; color: #312e81; }
        p { margin: 0 0 12px; font-size: 11px; color: #475569; text-align: center; }
        table { width: 100%; border-collapse: collapse; font-size: 11px; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: middle; }
        th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; }
        img { width: 32px; height: 32px; border-radius: 6px; object-fit: cover; }
      </style></head><body>
      <h1>${esc(getFestTitle())} — Participants Directory</h1>
      <p>Generated ${new Date().toLocaleString('en-IN')} • Total: ${list.length} students</p>
      <table>
        <thead><tr><th>#</th><th>Photo</th><th>Adm No</th><th>Student Name</th><th>Team</th><th>Category</th><th>Class</th></tr></thead>
        <tbody>
          ${list.map((p, i) => {
            const ph = getStudentPhoto(p);
            return `<tr>
              <td>${i + 1}</td>
              <td>${ph ? `<img src="${esc(ph)}" />` : '—'}</td>
              <td><strong>#${esc(getAdmNo(p))}</strong></td>
              <td><strong>${esc(p.name)}</strong></td>
              <td>${esc(st.teamsById[String(p.team_id)]?.name || '—')}</td>
              <td>${esc(st.catsById[String(p.category_id)]?.name || '—')}</td>
              <td>${esc(getStudentClass(p) || '—')}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
      <script>window.onload=function(){setTimeout(function(){window.print();},300);}<\/script>
      </body></html>
    `);
    w.document.close();
  }

  async function exportDirectoryExcel(list) {
    if (!list.length) { notify('No participants to export.', true); return; }
    try {
      const XLSX = await ensureSheetJS();
      const rows = list.map((p, i) => ({
        'Sl.No': i + 1,
        'Admission No': getAdmNo(p),
        'Student Name': p.name || '',
        'Team': st.teamsById[String(p.team_id)]?.name || '',
        'Category': st.catsById[String(p.category_id)]?.name || '',
        'Class': getStudentClass(p),
        'Photo Uploaded': getStudentPhoto(p) ? 'Yes' : 'No'
      }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Participants');
      XLSX.writeFile(wb, `Participants_Directory_${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify('✅ Excel downloaded!');
    } catch (err) {
      notify('Excel error: ' + err.message, true);
    }
  }

  function exportStatusPointsPDF(list) {
    if (!list.length) { notify('No students in current filter to export.', true); return; }
    const w = window.open('', '_blank');
    if (!w) { notify('Please allow pop-ups to print/save PDF.', true); return; }

    w.document.write(`
      <!DOCTYPE html><html><head><meta charset="UTF-8" />
      <title>${esc(getFestTitle())} — ${activeWing} Participants Status &amp; Points</title>
      <style>
        @page { size: A4 landscape; margin: 10mm; }
        body { font-family: system-ui, sans-serif; color: #0f172a; margin: 0; }
        h1 { margin: 0 0 4px; font-size: 18px; text-align: center; text-transform: uppercase; color: ${isSports ? '#065f46' : '#312e81'}; }
        p { margin: 0 0 12px; font-size: 11px; color: #475569; text-align: center; }
        table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
        th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; }
        th { background: #f1f5f9; font-size: 9.5px; text-transform: uppercase; }
        td.num, th.num { text-align: center; }
        tr.inc { background: #fef2f2; }
      </style></head><body>
      <h1>${esc(getFestTitle())} — ${activeWing} Participants Status, Points &amp; Ranks</h1>
      <p>Generated ${new Date().toLocaleString('en-IN')} • Showing ${list.length} students • Mode: ${spUi.pointsMode === 'entered' ? 'All Entered' : 'Official Published (P)'}</p>
      <table>
        <thead>
          <tr>
            <th>Adm No</th><th>Student Name</th><th>Team</th><th>Category</th><th>Class</th>
            ${isSports ? '<th class="num">Sports</th>' : '<th class="num">Stage</th><th class="num">Non-Stage</th>'}
            <th class="num">Total</th><th class="num">Points</th><th class="num">Cat Rank</th><th class="num">All Rank</th>
          </tr>
        </thead>
        <tbody>
          ${list.map(r => `
            <tr class="${r.incomplete ? 'inc' : ''}">
              <td><strong>#${esc(getAdmNo(r.p))}</strong></td>
              <td><strong>${esc(r.p.name)}</strong></td>
              <td>${esc(r.team ? r.team.name : '—')}</td>
              <td>${esc(r.cat ? r.cat.name : '—')}</td>
              <td>${esc(r.cls || '—')}</td>
              ${isSports
                ? `<td class="num">${r.sportsCnt}/${r.limits.maxSports}</td>`
                : `<td class="num">${r.stageCnt}/${r.limits.maxStage}</td><td class="num">${r.nonStageCnt}/${r.limits.maxNonStage}</td>`
              }
              <td class="num">${r.totalRegs}</td>
              <td class="num"><strong>${fmtNum(r.points)}</strong></td>
              <td class="num"><strong>${r.catRank ? '#' + r.catRank : '—'}</strong></td>
              <td class="num"><strong>${r.allRank ? '#' + r.allRank : '—'}</strong></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      <script>window.onload=function(){setTimeout(function(){window.print();},300);}<\/script>
      </body></html>
    `);
    w.document.close();
  }

  async function exportStatusPointsExcel(list) {
    if (!list.length) { notify('No students to export.', true); return; }
    try {
      const XLSX = await ensureSheetJS();
      const rows = list.map((r, i) => {
        const obj = {
          'Sl.No': i + 1,
          'Admission No': getAdmNo(r.p),
          'Student Name': r.p.name || '',
          'Team': r.team ? r.team.name : '',
          'Category': r.cat ? r.cat.name : '',
          'Class': r.cls || ''
        };
        if (isSports) {
          obj['Sports'] = `${r.sportsCnt}/${r.limits.maxSports}`;
        } else {
          obj['Stage'] = `${r.stageCnt}/${r.limits.maxStage}`;
          obj['Non-Stage'] = `${r.nonStageCnt}/${r.limits.maxNonStage}`;
        }
        obj['Total Programs'] = r.totalRegs;
        obj['Status'] = r.incomplete ? 'Incomplete' : 'Complete';
        obj['Points'] = r.points;
        obj['Category Rank'] = r.catRank ? `#${r.catRank}` : '—';
        obj['All Rank'] = r.allRank ? `#${r.allRank}` : '—';
        return obj;
      });
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), `${activeWing}_Status_Points`);
      XLSX.writeFile(wb, `${activeWing}_Participants_Status_Points_${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify('✅ Excel downloaded!');
    } catch (err) {
      notify('Excel error: ' + err.message, true);
    }
  }

  function buildShareReportText(list) {
    const title = `${getFestTitle()} — ${activeWing} Participants Status & Points`;
    const ranked = list.filter(r => r.points > 0).sort((a, b) => (a.allRank || 999) - (b.allRank || 999));
    const incCnt = list.filter(r => r.incomplete).length;
    const lines = [
      `🏅 *${title}*`,
      `Total Shown: ${list.length} | Incomplete: ${incCnt}`,
      ''
    ];
    if (ranked.length > 0) {
      lines.push('*🌟 Top Overall Rankers:*');
      ranked.slice(0, 15).forEach(r => {
        lines.push(`#${r.allRank} ${r.p.name} (#${getAdmNo(r.p)}) — ${r.team ? r.team.name : ''} | ${r.cat ? r.cat.name : ''} (Cat #${r.catRank}) — *${fmtNum(r.points)} pts*`);
      });
    } else {
      lines.push('*📋 Filtered Students (First 20):*');
      list.slice(0, 20).forEach(r => {
        lines.push(`#${getAdmNo(r.p)} ${r.p.name} — ${r.team ? r.team.name : ''} (${r.cat ? r.cat.name : ''}) • ${r.totalRegs} items`);
      });
    }
    return lines.join('\n');
  }

  function shareWhatsAppReport(list) {
    if (!list.length) { notify('No students in current filter.', true); return; }
    const text = buildShareReportText(list);
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  }

  function openEmailReportModal(list) {
    if (!list.length) { notify('No students in current filter.', true); return; }
    document.getElementById('phModalWrap')?.remove();
    const subject = `${getFestTitle()} — ${activeWing} Participants Status & Points Report`;
    const bodyText = buildShareReportText(list).replace(/\*/g, '');

    const wrap = document.createElement('div');
    wrap.id = 'phModalWrap';
    wrap.className = 'ph-modal-bg';
    wrap.innerHTML = `
      <div class="ph-modal-box" style="max-width:560px;">
        <div class="ph-modal-head">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:900;">📧 Email Participants Report</h3>
            <div style="font-size:12px;opacity:0.74;">Send summary &amp; rankings via email or copy text</div>
          </div>
          <button type="button" id="phEmClose" style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>
        <div class="ph-modal-body" style="display:flex;flex-direction:column;gap:10px;">
          <input id="phEmTo" class="ph-inp" type="email" placeholder="Recipient Email (optional)" style="width:100%;" />
          <input id="phEmSub" class="ph-inp" type="text" value="${esc(subject)}" style="width:100%;" />
          <textarea id="phEmBody" class="ph-inp" rows="10" style="width:100%;font-family:ui-monospace,monospace;font-size:12px;">${esc(bodyText)}</textarea>
        </div>
        <div class="ph-modal-foot">
          <button type="button" id="phEmCopy" class="ph-btn">📋 Copy Report</button>
          <button type="button" id="phEmSend" class="ph-btn primary">✉️ Open Email App</button>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('phEmClose').onclick = () => wrap.remove();
    document.getElementById('phEmCopy').onclick = () => {
      navigator.clipboard?.writeText(document.getElementById('phEmBody').value);
      notify('✅ Report copied to clipboard!');
    };
    document.getElementById('phEmSend').onclick = () => {
      const to = document.getElementById('phEmTo').value.trim();
      const sub = document.getElementById('phEmSub').value.trim();
      const b = document.getElementById('phEmBody').value;
      window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(sub)}&body=${encodeURIComponent(b)}`;
    };
  }

  // =========================================================
  // 12. BOOTSTRAP & SEAMLESS SIDEBAR INTEROPERABILITY
  // =========================================================
  function boot() {
    injectStyles();
    ensureHiddenSinglePhotoInput();
    ensureStatusPointsSection();
    ensureStatusPointsSidebarButton();
    hideRelocatedExplorerInParticipantsTab();
    loadAllData(true);

    setTimeout(() => {
      injectStyles();
      ensureStatusPointsSidebarButton();
      hideRelocatedExplorerInParticipantsTab();
      renderParticipantsDirectory();
    }, 650);
    setTimeout(() => {
      injectStyles();
      ensureStatusPointsSidebarButton();
      hideRelocatedExplorerInParticipantsTab();
    }, 1500);

    // Close "11. Participants Status & Points" cleanly whenever ANY OTHER admin sidebar button is clicked
    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (!btn || btn.id === 'phStatusNavBtn') return;
      if (btn.closest('#section-participants-status') || btn.closest('#phParticipantsStudio') || btn.closest('#phModalWrap')) return;

      const txt = (btn.textContent || '').trim();
      const inSidebar = Boolean(btn.closest('aside, nav, [id*="sidebar" i], [class*="sidebar" i]'));
      const isNavLike = inSidebar ||
        /^(1\.|2\.|3\.|4\.|5\.|6\.|7\.|8\.|9\.|10\.|11\.|⚖️|📊)/i.test(txt) ||
        (btn.getAttribute('onclick') || '').includes('showSection');

      if (isNavLike && st.isStatusTabActive) {
        closeStatusPointsTab();
      }
    }, true);

    let obsTimer = null;
    const obs = new MutationObserver(() => {
      clearTimeout(obsTimer);
      obsTimer = setTimeout(() => {
        hideRelocatedExplorerInParticipantsTab();
        if (!document.getElementById('phStatusNavBtn')) {
          ensureStatusPointsSidebarButton();
        }
        if (st.isStatusTabActive) {
          const phBtn = document.getElementById('phStatusNavBtn');
          if (phBtn) setSidebarHighlightForStatusTab(phBtn);
        }
      }, 150);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) {
          setTimeout(() => {
            injectStyles();
            ensureStatusPointsSidebarButton();
            hideRelocatedExplorerInParticipantsTab();
            loadAllData(true);
          }, 450);
        }
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();