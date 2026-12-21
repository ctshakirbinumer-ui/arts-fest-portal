// gallery-multi-uploader.js
// Multi-Mode Public Photo Gallery Manager (Admin Panel + Public Portal Live Viewer)
// Supports 7 upload methods:
// 1) Multi-Photo File Picker  2) Whole Folder Upload  3) Drag & Drop (Files & Folders)
// 4) Clipboard Paste (Ctrl+V) 5) Live Camera Capture  6) Image URLs & Google Drive Auto-Convert
// 7) ZIP Archive Extraction   + Auto Compression, Rotation, Albums, Bulk Actions & Public Lightbox!
(function () {
  if (window.__gmuModuleLoaded) return;
  window.__gmuModuleLoaded = true;

  const path = window.location.pathname.toLowerCase();
  const isAdminPage = path.includes('admin');
  const isTeamPage = path.includes('team') && !isAdminPage;
  const isPublicPage = !isAdminPage && !isTeamPage;
  if (isTeamPage) return;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const BUCKET = 'fest-gallery';
  const RT_CHANNEL = 'fest-gallery-live-sync-v1';
  const BC_NAME = 'fest_gallery_bc_v1';
  const DEFAULT_ALBUMS = [
    'General', 'Inauguration', 'Stage Programs', 'Non-Stage',
    'Prize Distribution', 'Candid Moments', 'Team Highlights', 'Sports Events'
  ];

  let bc = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') bc = new BroadcastChannel(BC_NAME);
  } catch (_) {}

  const st = {
    photos: [],
    loaded: false,
    loading: false,
    queue: [],            // Pending items before publishing
    uploading: false,
    uploadDone: 0,
    uploadTotal: 0,
    adminViewTab: 'studio', // 'studio' | 'classic'
    uploadMode: 'files',    // 'files' | 'url' | 'camera' | 'zip'
    quality: '1600',        // '1600' | '1200' | '800' | 'orig'
    defaultAlbum: 'General',
    defaultWing: activeWing,
    defaultCredit: '',
    defaultCaptionPrefix: '',
    // Gallery Filters
    search: '',
    filterAlbum: '',
    filterWing: '',
    filterStatus: 'all',    // 'all' | 'visible' | 'hidden' | 'featured'
    layout: 'grid',         // 'grid' | 'masonry' | 'compact'
    selectedIds: new Set(),
    // Public Filters
    pubAlbum: '',
    pubLayout: 'masonry',
    // Camera stream
    camStream: null,
    camFacing: 'environment',
    rtChannel: null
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

  function fmtBytes(n) {
    const b = Number(n || 0);
    if (!b) return '';
    if (b < 1024) return `${b} B`;
    if (b < 1048576) return `${(b / 1024).toFixed(0)} KB`;
    return `${(b / 1048576).toFixed(1)} MB`;
  }

  function fmtDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
  }

  function cleanTitleFromFilename(name) {
    return String(name || '')
      .replace(/\.[^/.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 90);
  }

  function isImageFilename(name) {
    return /\.(jpe?g|png|webp|gif|bmp|svg|avif|jfif|heic|heif)$/i.test(String(name || ''));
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

  async function restReq(endpoint, opts = {}) {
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
      if (!res.ok) {
        let err = '';
        try { err = await res.text(); } catch (_) {}
        return { ok: false, status: res.status, error: err, data: null };
      }
      if (res.status === 204) return { ok: true, status: 204, data: null };
      const txt = await res.text();
      return { ok: true, status: res.status, data: txt ? JSON.parse(txt) : null };
    } catch (e) {
      return { ok: false, status: 0, error: String(e && e.message || e), data: null };
    }
  }

  function convertSmartImageUrl(rawUrl) {
    const u = String(rawUrl || '').trim();
    if (!u) return null;

    // Google Drive file link -> direct embeddable high-res image URL
    const gdMatch =
      u.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,})/i) ||
      u.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]{10,})/i) ||
      u.match(/drive\.google\.com\/uc\?(?:[^#]*&)?id=([a-zA-Z0-9_-]{10,})/i) ||
      u.match(/drive\.google\.com\/thumbnail\?(?:[^#]*&)?id=([a-zA-Z0-9_-]{10,})/i);
    if (gdMatch && gdMatch[1]) {
      return { url: `https://lh3.googleusercontent.com/d/${gdMatch[1]}=w1600`, source: 'drive' };
    }

    // Dropbox share link -> raw direct image
    if (/dropbox\.com\/s\//i.test(u) || /dropbox\.com\/scl\/fi\//i.test(u)) {
      const cleaned = u.replace(/[?&]dl=[01]/i, '');
      const sep = cleaned.includes('?') ? '&' : '?';
      return { url: `${cleaned}${sep}raw=1`, source: 'url' };
    }

    if (/^https?:\/\//i.test(u) || /^data:image\//i.test(u)) {
      return { url: u, source: 'url' };
    }
    return null;
  }

  // Lazy-load JSZip only when Admin uploads a .zip archive
  async function ensureJSZip() {
    if (window.JSZip) return window.JSZip;
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';
      s.onload = resolve;
      s.onerror = () => reject(new Error('Could not load ZIP extractor library.'));
      document.head.appendChild(s);
    });
    return window.JSZip;
  }

  // =========================================================
  // 1. CLIENT-SIDE IMAGE PROCESSING (COMPRESS & ROTATE)
  // =========================================================
  function fileToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.onerror = () => reject(new Error('Failed to read image file.'));
      r.readAsDataURL(blob);
    });
  }

  async function processImageFileForUpload(file, qualityMode, rotationDeg = 0) {
    const mime = String(file.type || '').toLowerCase();
    const isAnimatedOrVector = /gif|svg/i.test(mime) || /\.(gif|svg)$/i.test(file.name || '');

    // Preserve animated GIFs & SVGs untouched if no rotation requested
    if (isAnimatedOrVector && rotationDeg === 0) {
      return { blob: file, ext: mime.includes('svg') ? 'svg' : 'gif', contentType: file.type || 'image/gif' };
    }

    // Original quality & no rotation -> return original blob directly
    if (qualityMode === 'orig' && rotationDeg === 0) {
      const ext = (file.name && file.name.split('.').pop()?.toLowerCase()) || 'jpg';
      return { blob: file, ext: ext.replace(/[^a-z0-9]/g, '') || 'jpg', contentType: file.type || 'image/jpeg' };
    }

    const maxDim = qualityMode === 'orig' ? 4096 : (parseInt(qualityMode, 10) || 1600);
    const jpegQ = qualityMode === '800' ? 0.78 : (qualityMode === '1200' ? 0.84 : 0.88);

    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error('Unsupported image format'));
        i.src = imgUrl;
      });

      const rot = ((rotationDeg % 360) + 360) % 360;
      const swap = rot === 90 || rot === 270;
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;

      const longest = Math.max(w, h);
      if (longest > maxDim) {
        const ratio = maxDim / longest;
        w = Math.max(1, Math.round(w * ratio));
        h = Math.max(1, Math.round(h * ratio));
      }

      const canvas = document.createElement('canvas');
      canvas.width = swap ? h : w;
      canvas.height = swap ? w : h;
      const ctx = canvas.getContext('2d');
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);

      const blob = await new Promise(resolve => canvas.toBlob(b => resolve(b), 'image/webp', jpegQ));
      if (blob && blob.size > 0) {
        return { blob, ext: 'webp', contentType: 'image/webp' };
      }
      const jpgBlob = await new Promise(resolve => canvas.toBlob(b => resolve(b), 'image/jpeg', jpegQ));
      return { blob: jpgBlob || file, ext: 'jpg', contentType: 'image/jpeg' };
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  }

  async function uploadProcessedBlob(blob, ext, contentType) {
    const uid = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const storagePath = `${activeWing.toLowerCase()}/${uid}.${ext}`;

    // 1) Primary: Upload to Supabase Storage bucket "fest-gallery"
    try {
      if (typeof db !== 'undefined' && db && db.storage) {
        const { error } = await db.storage.from(BUCKET).upload(storagePath, blob, {
          contentType,
          cacheControl: '31536000',
          upsert: false
        });
        if (!error) {
          const pub = db.storage.from(BUCKET).getPublicUrl(storagePath);
          if (pub && pub.data && pub.data.publicUrl) {
            return { imageUrl: pub.data.publicUrl, storagePath };
          }
        }
      }
    } catch (_) {}

    // 2) Fallback: Direct REST upload to Storage
    try {
      const { baseUrl, apiKey } = getSupaCreds();
      const token = await getAuthBearer();
      if (baseUrl && apiKey) {
        const res = await window.fetch(`${baseUrl}/storage/v1/object/${BUCKET}/${storagePath}`, {
          method: 'POST',
          headers: {
            apikey: apiKey,
            Authorization: 'Bearer ' + (token || apiKey),
            'Content-Type': contentType,
            'x-upsert': 'false'
          },
          body: blob
        });
        if (res.ok) {
          return {
            imageUrl: `${baseUrl}/storage/v1/object/public/${BUCKET}/${storagePath}`,
            storagePath
          };
        }
      }
    } catch (_) {}

    // 3) Guaranteed Fallback: Compact WebP/JPEG Data URL so upload NEVER fails
    const dataUrl = await fileToDataUrl(blob);
    return { imageUrl: dataUrl, storagePath: '' };
  }

  // =========================================================
  // 2. DATA SYNC & REALTIME
  // =========================================================
  function broadcastGalleryChange() {
    const payload = { ts: Date.now() };
    try { if (bc) bc.postMessage(payload); } catch (_) {}
    if (stateChannelReady()) {
      try { st.rtChannel.send({ type: 'broadcast', event: 'gallery_changed', payload }); } catch (_) {}
    }
  }

  function stateChannelReady() {
    return Boolean(st.rtChannel);
  }

  function connectRealtime() {
    if (st.rtChannel || typeof db === 'undefined' || !db || typeof db.channel !== 'function') return;
    try {
      st.rtChannel = db
        .channel(RT_CHANNEL, { config: { broadcast: { self: false } } })
        .on('broadcast', { event: 'gallery_changed' }, () => loadPhotos(true))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'fest_gallery_photos' }, () => loadPhotos(true))
        .subscribe(status => {
          if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            st.rtChannel = null;
            setTimeout(connectRealtime, 3000);
          }
        });
    } catch (_) {}
  }

  if (bc) bc.onmessage = () => loadPhotos(true);

  async function loadPhotos(force = false) {
    if (st.loading && !force) return;
    st.loading = true;
    try {
      const res = await restReq(
        'fest_gallery_photos?select=*&order=is_featured.desc,sort_order.asc,created_at.desc',
        { useAuth: isAdminPage }
      );
      if (res.ok && Array.isArray(res.data)) {
        st.photos = res.data;
        st.loaded = true;
      }
      if (isAdminPage) mountAdminGalleryStudio();
      if (isPublicPage) mountPublicGalleryViewer();
    } finally {
      st.loading = false;
    }
  }

  // =========================================================
  // 3. STYLES
  // =========================================================
  function injectStyles() {
    let style = document.getElementById('gmuGalleryStyles');
    if (!style) {
      style = document.createElement('style');
      style.id = 'gmuGalleryStyles';
      style.textContent = `
        [data-gmu-classic-hidden="1"] { display: none !important; }
        .gmu-root {
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
          color: #0f172a;
          margin: 6px 0 24px;
        }
        body.fest-dark .gmu-root { color: #f8fafc; }

        .gmu-top-switch {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 10px 14px;
          margin-bottom: 14px;
          border-radius: 16px;
          background: #ffffff;
          border: 1.5px solid #e2e8f0;
        }
        body.fest-dark .gmu-top-switch { background: #0f172a; border-color: #334155; }

        .gmu-card {
          background: #ffffff;
          border: 1.5px solid #e2e8f0;
          border-radius: 20px;
          padding: 18px 20px;
          margin-bottom: 16px;
          box-shadow: 0 10px 28px -20px rgba(15, 23, 42, 0.16);
        }
        body.fest-dark .gmu-card { background: #0f172a; border-color: #334155; }

        .gmu-title {
          margin: 0;
          font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
          font-size: 19px;
          font-weight: 900;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .gmu-sub { margin: 3px 0 0; font-size: 12px; opacity: 0.76; font-weight: 600; }

        .gmu-mode-bar {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
          margin: 14px 0;
        }
        html body button.gmu-btn[type="button"] {
          border: 1.5px solid #cbd5e1 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          padding: 7.5px 13px;
          border-radius: 11px;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
        }
        body.fest-dark button.gmu-btn[type="button"] {
          background: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }
        html body button.gmu-btn.active[type="button"],
        html body button.gmu-btn.primary[type="button"] {
          border-color: transparent !important;
          background: linear-gradient(135deg, #4f46e5, #7c3aed) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body[data-fest-wing="Sports"] button.gmu-btn.active[type="button"],
        html body[data-fest-wing="Sports"] button.gmu-btn.primary[type="button"] {
          background: linear-gradient(135deg, #059669, #0d9488) !important;
        }
        html body button.gmu-btn.success[type="button"] {
          border-color: transparent !important;
          background: linear-gradient(135deg, #059669, #047857) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.gmu-btn.danger[type="button"] {
          border-color: transparent !important;
          background: linear-gradient(135deg, #dc2626, #b91c1c) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body button.gmu-btn.mini[type="button"] {
          padding: 4.5px 9px;
          font-size: 11px;
          border-radius: 8px;
        }
        html body button.gmu-btn:disabled { opacity: 0.55; cursor: not-allowed; }

        .gmu-grid-form {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
          gap: 10px;
          margin-bottom: 12px;
        }
        .gmu-lbl {
          display: block;
          font-size: 10.8px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          opacity: 0.72;
          margin-bottom: 4px;
        }
        .gmu-inp, .gmu-sel, .gmu-txt {
          width: 100% !important;
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 10px !important;
          padding: 7.5px 10px !important;
          font-size: 12.5px !important;
          font-weight: 700 !important;
          background: #ffffff !important;
          color: #0f172a !important;
          outline: none;
          box-sizing: border-box;
          font-family: inherit;
        }
        body.fest-dark .gmu-inp, body.fest-dark .gmu-sel, body.fest-dark .gmu-txt {
          background: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
        }

        /* Universal Drag & Drop Zone */
        .gmu-dropzone {
          border: 2px dashed #818cf8;
          border-radius: 18px;
          padding: 24px 18px;
          text-align: center;
          background: linear-gradient(135deg, #eef2ff 0%, #f8fafc 100%);
          transition: border-color 0.14s ease, background 0.14s ease;
        }
        .gmu-dropzone.over {
          border-color: #4f46e5;
          background: #e0e7ff;
        }
        body.fest-dark .gmu-dropzone {
          background: rgba(30, 41, 59, 0.75);
          border-color: #6366f1;
        }
        body.fest-dark .gmu-dropzone.over { background: rgba(79, 70, 229, 0.25); }

        .gmu-dz-actions {
          display: flex;
          flex-wrap: wrap;
          justify-content: center;
          gap: 8px;
          margin-top: 12px;
        }

        /* Queue Preview Grid */
        .gmu-queue-box {
          margin-top: 14px;
          padding: 14px;
          border-radius: 16px;
          background: #f8fafc;
          border: 1.5px solid #cbd5e1;
        }
        body.fest-dark .gmu-queue-box { background: #1e293b; border-color: #475569; }
        .gmu-queue-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
          gap: 10px;
          margin-top: 10px;
        }
        .gmu-q-item {
          background: #ffffff;
          border: 1.5px solid #e2e8f0;
          border-radius: 13px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
        }
        body.fest-dark .gmu-q-item { background: #0f172a; border-color: #334155; }
        .gmu-q-thumb-wrap {
          position: relative;
          height: 126px;
          background: #0f172a;
          overflow: hidden;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .gmu-q-thumb-wrap img {
          max-width: 100%;
          max-height: 100%;
          object-fit: cover;
          width: 100%;
          height: 100%;
        }
        .gmu-progress-bar {
          width: 100%;
          height: 10px;
          border-radius: 999px;
          background: #e2e8f0;
          overflow: hidden;
          margin-top: 10px;
        }
        .gmu-progress-fill {
          height: 100%;
          background: linear-gradient(90deg, #4f46e5, #10b981);
          transition: width 0.2s ease;
        }

        /* Live Camera Box */
        .gmu-cam-box {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
          padding: 14px;
          border-radius: 16px;
          background: #0f172a;
          color: #ffffff;
        }
        .gmu-cam-video {
          width: 100%;
          max-width: 520px;
          max-height: 320px;
          border-radius: 12px;
          background: #020617;
          object-fit: cover;
        }

        /* Gallery Layouts (Grid, Masonry, Compact) */
        .gmu-gal-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(235px, 1fr));
          gap: 14px;
        }
        .gmu-gal-compact {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
          gap: 10px;
        }
        .gmu-gal-masonry {
          column-count: 4;
          column-gap: 14px;
        }
        @media (max-width: 1100px) { .gmu-gal-masonry { column-count: 3; } }
        @media (max-width: 760px) { .gmu-gal-masonry { column-count: 2; } }
        @media (max-width: 460px) { .gmu-gal-masonry { column-count: 1; } }

        .gmu-photo-card {
          background: #ffffff;
          border: 1.5px solid #e2e8f0;
          border-radius: 16px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          break-inside: avoid;
          margin-bottom: 14px;
        }
        .gmu-gal-grid .gmu-photo-card,
        .gmu-gal-compact .gmu-photo-card { margin-bottom: 0; }
        .gmu-photo-card.selected { border-color: #4f46e5; box-shadow: 0 0 0 2.5px rgba(79, 70, 229, 0.35); }
        .gmu-photo-card.hidden-photo { opacity: 0.62; }
        body.fest-dark .gmu-photo-card { background: #0f172a; border-color: #334155; }

        .gmu-photo-media {
          position: relative;
          background: #0f172a;
          cursor: pointer;
          overflow: hidden;
        }
        .gmu-gal-grid .gmu-photo-media { aspect-ratio: 4 / 3; }
        .gmu-gal-compact .gmu-photo-media { aspect-ratio: 1 / 1; }
        .gmu-photo-media img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .gmu-gal-masonry .gmu-photo-media img { height: auto; }

        .gmu-pill {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 10px;
          font-weight: 900;
          white-space: nowrap;
        }
        .gmu-p-indigo { background: #e0e7ff; color: #3730a3; }
        .gmu-p-amber { background: #fef3c7; color: #92400e; }
        .gmu-p-green { background: #dcfce7; color: #166534; }
        .gmu-p-red { background: #fee2e2; color: #b91c1c; }
        .gmu-p-slate { background: #e2e8f0; color: #334155; }

        /* Fullscreen Lightbox */
        #gmuLightbox {
          position: fixed !important;
          inset: 0 !important;
          z-index: 2147483647 !important;
          background: rgba(2, 6, 23, 0.94) !important;
          display: flex !important;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 18px;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
          color: #ffffff;
        }
        .gmu-lb-img {
          max-width: 92vw;
          max-height: 76vh;
          border-radius: 14px;
          object-fit: contain;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7);
        }
        .gmu-lb-nav {
          position: fixed;
          top: 50%;
          transform: translateY(-50%);
          border: none;
          width: 44px;
          height: 44px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.16);
          color: #ffffff;
          font-size: 20px;
          font-weight: 900;
          cursor: pointer;
        }

        /* Edit Modal */
        #gmuEditModal {
          position: fixed !important;
          inset: 0 !important;
          z-index: 2147483640 !important;
          background: rgba(2, 6, 23, 0.76) !important;
          backdrop-filter: blur(5px);
          display: flex !important;
          align-items: center;
          justify-content: center;
          padding: 16px;
        }
        .gmu-edit-box {
          width: 100%;
          max-width: 480px;
          background: #ffffff;
          color: #0f172a;
          border-radius: 20px;
          padding: 18px 20px;
          box-shadow: 0 25px 60px rgba(0, 0, 0, 0.45);
        }
        body.fest-dark .gmu-edit-box { background: #0f172a; color: #f8fafc; border: 1px solid #334155; }
      `;
    }
    document.head.appendChild(style);
  }

  // =========================================================
  // 4. QUEUE INGESTION (FILES, FOLDERS, DROP, PASTE, CAMERA, URL, ZIP)
  // =========================================================
  function addFilesToQueue(fileList, sourceType = 'upload') {
    const arr = Array.from(fileList || []).filter(f =>
      f && (String(f.type || '').startsWith('image/') || isImageFilename(f.name))
    );
    if (!arr.length) {
      notify('No valid image files found.', true);
      return;
    }

    arr.forEach(f => {
      const baseTitle = cleanTitleFromFilename(f.name);
      const caption = st.defaultCaptionPrefix
        ? `${st.defaultCaptionPrefix} — ${baseTitle}`
        : baseTitle;
      st.queue.push({
        qid: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        kind: 'file',
        file: f,
        previewUrl: URL.createObjectURL(f),
        title: caption,
        album: st.defaultAlbum || 'General',
        wing: st.defaultWing || activeWing,
        photographer: st.defaultCredit || '',
        sourceType,
        rotation: 0,
        size: f.size || 0
      });
    });

    notify(`✅ Added ${arr.length} photo${arr.length > 1 ? 's' : ''} to upload queue.`);
    renderAdminStudio();
  }

  async function extractDroppedEntries(dataTransfer) {
    const collected = [];
    const items = Array.from(dataTransfer.items || []);

    async function walkEntry(entry) {
      if (!entry) return;
      if (entry.isFile) {
        const file = await new Promise(res => entry.file(res, () => res(null)));
        if (file && (String(file.type || '').startsWith('image/') || isImageFilename(file.name))) {
          collected.push(file);
        }
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        let batch;
        do {
          batch = await new Promise(res => reader.readEntries(res, () => res([])));
          for (const child of batch) await walkEntry(child);
        } while (batch && batch.length > 0);
      }
    }

    const entries = items.map(it => (typeof it.webkitGetAsEntry === 'function' ? it.webkitGetAsEntry() : null)).filter(Boolean);
    if (entries.length > 0) {
      for (const e of entries) await walkEntry(e);
    } else {
      Array.from(dataTransfer.files || []).forEach(f => collected.push(f));
    }

    // Also allow dropping a .zip directly onto the Dropzone!
    const zipFile = Array.from(dataTransfer.files || []).find(f => /\.zip$/i.test(f.name || ''));
    if (zipFile) {
      await handleZipFile(zipFile);
      return;
    }

    if (collected.length) addFilesToQueue(collected, 'drop');
    else notify('Please drop image files, a folder of images, or a .zip archive.', true);
  }

  async function handleZipFile(file) {
    if (!file) return;
    notify('⏳ Extracting photos from ZIP archive...');
    try {
      const JSZip = await ensureJSZip();
      const zip = await JSZip.loadAsync(file);
      const extracted = [];
      const entries = Object.values(zip.files);
      for (const zf of entries) {
        if (zf.dir) continue;
        if (zf.name.startsWith('__MACOSX/') || zf.name.includes('/._')) continue;
        const baseName = zf.name.split('/').pop() || zf.name;
        if (!isImageFilename(baseName)) continue;
        const blob = await zf.async('blob');
        const ext = (baseName.split('.').pop() || 'jpg').toLowerCase();
        const mime = ext === 'png' ? 'image/png' : (ext === 'webp' ? 'image/webp' : (ext === 'gif' ? 'image/gif' : 'image/jpeg'));
        extracted.push(new File([blob], baseName, { type: mime }));
      }
      if (!extracted.length) {
        notify('No image files were found inside that ZIP archive.', true);
        return;
      }
      addFilesToQueue(extracted, 'zip');
    } catch (err) {
      notify('ZIP extraction failed: ' + (err.message || err), true);
    }
  }

  async function handleClipboardButtonClick() {
    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      notify('Press Ctrl + V anywhere on this page to paste a copied image!', false);
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const imgs = [];
      for (const ci of items) {
        const imgType = ci.types.find(t => t.startsWith('image/'));
        if (imgType) {
          const blob = await ci.getType(imgType);
          const ext = imgType.split('/')[1] || 'png';
          imgs.push(new File([blob], `Pasted_${Date.now()}.${ext}`, { type: imgType }));
        }
      }
      if (imgs.length) addFilesToQueue(imgs, 'paste');
      else notify('No image found in clipboard. Copy an image first or press Ctrl + V.', true);
    } catch (_) {
      notify('Press Ctrl + V directly to paste your copied image!', false);
    }
  }

  function addBulkUrlsToQueue(rawText) {
    const lines = String(rawText || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (!lines.length) {
      notify('Please paste at least one image or Google Drive link.', true);
      return;
    }
    let added = 0;
    lines.forEach((line, idx) => {
      const parsed = convertSmartImageUrl(line);
      if (!parsed) return;
      added++;
      st.queue.push({
        qid: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        kind: 'url',
        directUrl: parsed.url,
        previewUrl: parsed.url,
        title: st.defaultCaptionPrefix ? `${st.defaultCaptionPrefix} ${idx + 1}` : `Photo ${idx + 1}`,
        album: st.defaultAlbum || 'General',
        wing: st.defaultWing || activeWing,
        photographer: st.defaultCredit || '',
        sourceType: parsed.source,
        rotation: 0,
        size: 0
      });
    });
    if (!added) {
      notify('No valid http(s) or Google Drive links detected.', true);
      return;
    }
    notify(`✅ Added ${added} link${added > 1 ? 's' : ''} to upload queue.`);
    renderAdminStudio();
  }

  function stopLiveCamera() {
    if (st.camStream) {
      st.camStream.getTracks().forEach(t => t.stop());
      st.camStream = null;
    }
  }

  async function startLiveCamera(videoEl) {
    stopLiveCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      notify('Live camera preview is not supported in this browser. Use "Mobile Camera" button below.', true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: st.camFacing, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      st.camStream = stream;
      if (videoEl) {
        videoEl.srcObject = stream;
        await videoEl.play();
      }
    } catch (err) {
      notify('Camera access denied or unavailable: ' + (err.message || err), true);
    }
  }

  function captureFromCameraVideo(videoEl) {
    if (!videoEl || !videoEl.videoWidth) {
      notify('Start the camera first before capturing.', true);
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = videoEl.videoWidth;
    canvas.height = videoEl.videoHeight;
    canvas.getContext('2d').drawImage(videoEl, 0, 0);
    canvas.toBlob(blob => {
      if (!blob) return;
      const f = new File([blob], `Camera_${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.jpg`, { type: 'image/jpeg' });
      addFilesToQueue([f], 'camera');
    }, 'image/jpeg', 0.9);
  }

  // =========================================================
  // 5. UPLOAD ALL QUEUED PHOTOS TO SUPABASE
  // =========================================================
  async function uploadAllQueued() {
    if (st.uploading || !st.queue.length) return;
    st.uploading = true;
    st.uploadDone = 0;
    st.uploadTotal = st.queue.length;
    renderAdminStudio();

    let successCount = 0;
    let failCount = 0;
    const remaining = [];

    for (const qItem of st.queue) {
      try {
        let imageUrl = '';
        let storagePath = '';

        if (qItem.kind === 'url') {
          imageUrl = qItem.directUrl;
        } else {
          const processed = await processImageFileForUpload(qItem.file, st.quality, qItem.rotation);
          const up = await uploadProcessedBlob(processed.blob, processed.ext, processed.contentType);
          imageUrl = up.imageUrl;
          storagePath = up.storagePath;
        }

        const ins = await restReq('fest_gallery_photos', {
          method: 'POST',
          useAuth: true,
          headers: { Prefer: 'return=representation' },
          body: {
            title: (qItem.title || '').trim(),
            album: (qItem.album || st.defaultAlbum || 'General').trim() || 'General',
            wing: qItem.wing || st.defaultWing || activeWing,
            image_url: imageUrl,
            storage_path: storagePath,
            source_type: qItem.sourceType || 'upload',
            photographer: (qItem.photographer || st.defaultCredit || '').trim(),
            is_featured: false,
            is_visible: true
          }
        });

        if (!ins.ok) throw new Error(ins.error || 'Database insert failed');
        if (qItem.kind === 'file' && qItem.previewUrl) {
          try { URL.revokeObjectURL(qItem.previewUrl); } catch (_) {}
        }
        successCount++;
      } catch (_) {
        failCount++;
        remaining.push(qItem);
      }

      st.uploadDone++;
      const fillEl = document.getElementById('gmuProgFill');
      const txtEl = document.getElementById('gmuProgTxt');
      if (fillEl) fillEl.style.width = `${Math.round((st.uploadDone / st.uploadTotal) * 100)}%`;
      if (txtEl) txtEl.textContent = `Uploading ${st.uploadDone} / ${st.uploadTotal}...`;
    }

    st.queue = remaining;
    st.uploading = false;
    broadcastGalleryChange();

    if (successCount > 0 && failCount === 0) {
      notify(`✅ Uploaded ${successCount} photo${successCount > 1 ? 's' : ''} live to Public Gallery!`);
    } else if (successCount > 0) {
      notify(`Uploaded ${successCount} photo(s), ${failCount} failed. Please verify SQL setup.`, true);
    } else {
      notify('Upload failed! Please run Step 1 SQL in Supabase SQL Editor first.', true);
    }

    await loadPhotos(true);
  }

  // =========================================================
  // 6. FULL-SCREEN LIGHTBOX VIEWER (ADMIN & PUBLIC)
  // =========================================================
  function openLightbox(photoList, startIdx) {
    document.getElementById('gmuLightbox')?.remove();
    if (!photoList.length) return;
    let idx = Math.max(0, Math.min(startIdx, photoList.length - 1));

    const wrap = document.createElement('div');
    wrap.id = 'gmuLightbox';

    function renderLb() {
      const p = photoList[idx];
      wrap.innerHTML = `
        <div style="position:fixed;top:14px;right:18px;display:flex;gap:8px;z-index:5;">
          <a href="${esc(p.image_url)}" download target="_blank" rel="noopener"
            style="text-decoration:none;background:#16a34a;color:#fff;padding:7px 13px;border-radius:10px;font-size:12px;font-weight:800;">⬇️ Download</a>
          <button type="button" id="gmuLbClose"
            style="border:none;background:rgba(255,255,255,0.18);color:#fff;padding:7px 13px;border-radius:10px;font-size:13px;font-weight:900;cursor:pointer;">✕ Close</button>
        </div>
        ${photoList.length > 1 ? `
          <button type="button" class="gmu-lb-nav" id="gmuLbPrev" style="left:16px;">‹</button>
          <button type="button" class="gmu-lb-nav" id="gmuLbNext" style="right:16px;">›</button>
        ` : ''}
        <img src="${esc(p.image_url)}" class="gmu-lb-img" alt="${esc(p.title || 'Photo')}" />
        <div style="margin-top:12px;text-align:center;max-width:760px;">
          <div style="font-size:15px;font-weight:900;">${esc(p.title || p.album || 'Fest Photo')}</div>
          <div style="font-size:12px;opacity:0.78;margin-top:3px;">
            📁 ${esc(p.album || 'General')} • ${esc(p.wing || 'Arts')}
            ${p.photographer ? ` • 📷 ${esc(p.photographer)}` : ''}
            • ${idx + 1} / ${photoList.length}
          </div>
        </div>
      `;
      document.getElementById('gmuLbClose').onclick = closeLb;
      document.getElementById('gmuLbPrev')?.addEventListener('click', () => { idx = (idx - 1 + photoList.length) % photoList.length; renderLb(); });
      document.getElementById('gmuLbNext')?.addEventListener('click', () => { idx = (idx + 1) % photoList.length; renderLb(); });
    }

    function onKey(e) {
      if (e.key === 'Escape') closeLb();
      else if (e.key === 'ArrowLeft' && photoList.length > 1) { idx = (idx - 1 + photoList.length) % photoList.length; renderLb(); }
      else if (e.key === 'ArrowRight' && photoList.length > 1) { idx = (idx + 1) % photoList.length; renderLb(); }
    }
    function closeLb() {
      document.removeEventListener('keydown', onKey);
      wrap.remove();
    }

    wrap.addEventListener('click', e => { if (e.target === wrap) closeLb(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap);
    renderLb();
  }

  function openEditPhotoModal(photo) {
    document.getElementById('gmuEditModal')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'gmuEditModal';
    const albums = getAllAlbums();

    wrap.innerHTML = `
      <div class="gmu-edit-box">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h3 style="margin:0;font-size:17px;font-weight:900;">✏️ Edit Photo Details</h3>
          <button type="button" id="gmuEdClose" class="gmu-btn mini">✕</button>
        </div>
        <div style="margin-bottom:10px;text-align:center;">
          <img src="${esc(photo.image_url)}" style="max-height:150px;border-radius:10px;object-fit:contain;" />
        </div>
        <div style="margin-bottom:9px;">
          <label class="gmu-lbl">Caption / Title</label>
          <input id="gmuEdTitle" class="gmu-inp" type="text" value="${esc(photo.title || '')}" />
        </div>
        <div class="gmu-grid-form" style="margin-bottom:9px;">
          <div>
            <label class="gmu-lbl">Album / Category</label>
            <input id="gmuEdAlbum" class="gmu-inp" type="text" list="gmuAlbumList" value="${esc(photo.album || 'General')}" />
          </div>
          <div>
            <label class="gmu-lbl">Wing</label>
            <select id="gmuEdWing" class="gmu-sel">
              <option value="Arts" ${photo.wing === 'Arts' ? 'selected' : ''}>Arts</option>
              <option value="Sports" ${photo.wing === 'Sports' ? 'selected' : ''}>Sports</option>
              <option value="All" ${photo.wing === 'All' ? 'selected' : ''}>All</option>
            </select>
          </div>
        </div>
        <div style="margin-bottom:14px;">
          <label class="gmu-lbl">Photographer / Credit</label>
          <input id="gmuEdCredit" class="gmu-inp" type="text" value="${esc(photo.photographer || '')}" placeholder="Optional credit" />
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" id="gmuEdCancel" class="gmu-btn">Cancel</button>
          <button type="button" id="gmuEdSave" class="gmu-btn primary">💾 Save Changes</button>
        </div>
      </div>
    `;
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.body.appendChild(wrap);

    const close = () => wrap.remove();
    document.getElementById('gmuEdClose').onclick = close;
    document.getElementById('gmuEdCancel').onclick = close;
    document.getElementById('gmuEdSave').onclick = async () => {
      const title = document.getElementById('gmuEdTitle').value.trim();
      const album = document.getElementById('gmuEdAlbum').value.trim() || 'General';
      const wing = document.getElementById('gmuEdWing').value;
      const photographer = document.getElementById('gmuEdCredit').value.trim();

      const res = await restReq(`fest_gallery_photos?id=eq.${encodeURIComponent(photo.id)}`, {
        method: 'PATCH',
        useAuth: true,
        body: { title, album, wing, photographer, updated_at: new Date().toISOString() }
      });
      if (res.ok) {
        close();
        broadcastGalleryChange();
        notify('✅ Photo details updated!');
        loadPhotos(true);
      } else {
        notify('Could not update photo.', true);
      }
    };
  }

  function getAllAlbums() {
    const set = new Set(DEFAULT_ALBUMS);
    st.photos.forEach(p => { if (p.album) set.add(p.album); });
    return Array.from(set);
  }

  // =========================================================
  // 7. ADMIN PANEL STUDIO RENDERER (INSIDE "14. Gallery")
  // =========================================================
  function findAdminGallerySection() {
    return (
      document.getElementById('section-gallery') ||
      document.querySelector('[data-er-gal-root="1"]') ||
      Array.from(document.querySelectorAll('section[id^="section-"]')).find(s =>
        /Public\s+Photo\s+Gallery\s+Manager/i.test(s.textContent || '')
      ) || null
    );
  }

  function mountAdminGalleryStudio() {
    if (!isAdminPage) return;
    const galSec = findAdminGallerySection();
    if (!galSec) return;
    injectStyles();

    let root = document.getElementById('gmuAdminRoot');
    if (!root) {
      root = document.createElement('div');
      root.id = 'gmuAdminRoot';
      root.className = 'gmu-root';
      galSec.insertBefore(root, galSec.firstChild);
    }

    // Toggle visibility of legacy classic gallery children cleanly
    Array.from(galSec.children).forEach(ch => {
      if (ch === root || ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE') return;
      if (st.adminViewTab === 'studio') ch.setAttribute('data-gmu-classic-hidden', '1');
      else ch.removeAttribute('data-gmu-classic-hidden');
    });

    renderAdminStudio();
  }

  function getFilteredAdminPhotos() {
    const q = st.search.trim().toLowerCase();
    return st.photos.filter(p => {
      if (st.filterAlbum && p.album !== st.filterAlbum) return false;
      if (st.filterWing && p.wing !== st.filterWing) return false;
      if (st.filterStatus === 'visible' && !p.is_visible) return false;
      if (st.filterStatus === 'hidden' && p.is_visible) return false;
      if (st.filterStatus === 'featured' && !p.is_featured) return false;
      if (q) {
        const hay = `${p.title || ''} ${p.album || ''} ${p.photographer || ''} ${p.wing || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderAdminStudio() {
    const root = document.getElementById('gmuAdminRoot');
    if (!root) return;

    const albums = getAllAlbums();
    const filtered = getFilteredAdminPhotos();
    const visibleCount = st.photos.filter(p => p.is_visible).length;

    const topSwitchHtml = `
      <div class="gmu-top-switch">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <button type="button" class="gmu-btn ${st.adminViewTab === 'studio' ? 'active' : ''}" data-gmu-view="studio">
            📸 Multi-Mode Photo Gallery Manager (${st.photos.length})
          </button>
          <button type="button" class="gmu-btn ${st.adminViewTab === 'classic' ? 'active' : ''}" data-gmu-view="classic">
            🗂️ Classic Gallery View
          </button>
        </div>
        <div style="font-size:12px;font-weight:700;opacity:0.74;">
          Live on Public Portal: <strong>${visibleCount}</strong> photo${visibleCount === 1 ? '' : 's'}
        </div>
      </div>
    `;

    if (st.adminViewTab === 'classic') {
      stopLiveCamera();
      root.innerHTML = topSwitchHtml;
      bindTopSwitchEvents(root);
      return;
    }

    // Active Upload Method Area
    let modeAreaHtml = '';
    if (st.uploadMode === 'files') {
      modeAreaHtml = `
        <div class="gmu-dropzone" id="gmuDropzone">
          <div style="font-size:34px;line-height:1;">🖼️</div>
          <div style="font-size:15px;font-weight:900;margin-top:6px;">
            Drag &amp; Drop Photos, Whole Folders, or ZIP Archives Here
          </div>
          <div style="font-size:12px;opacity:0.78;margin-top:3px;font-weight:600;">
            Supports JPG, PNG, WEBP, GIF, AVIF, HEIC • Press <strong>Ctrl + V</strong> anywhere to paste screenshots or copied photos!
          </div>
          <div class="gmu-dz-actions">
            <button type="button" id="gmuPickFilesBtn" class="gmu-btn primary">📁 Select Photos (Single / Multiple)</button>
            <button type="button" id="gmuPickFolderBtn" class="gmu-btn">📂 Upload Entire Folder</button>
            <button type="button" id="gmuPasteClipBtn" class="gmu-btn">📋 Paste from Clipboard</button>
            <button type="button" id="gmuQuickCamBtn" class="gmu-btn">📷 Mobile / Quick Camera</button>
          </div>
          <input id="gmuFilesInput" type="file" accept="image/*" multiple style="display:none;" />
          <input id="gmuFolderInput" type="file" accept="image/*" webkitdirectory directory multiple style="display:none;" />
          <input id="gmuMobileCamInput" type="file" accept="image/*" capture="environment" style="display:none;" />
        </div>
      `;
    } else if (st.uploadMode === 'url') {
      modeAreaHtml = `
        <div style="padding:14px;border-radius:16px;background:#f8fafc;border:1.5px solid #cbd5e1;" class="gmu-url-panel">
          <label class="gmu-lbl">Paste Image URLs or Google Drive Share Links (One link per line — Bulk Supported)</label>
          <textarea id="gmuUrlTextarea" class="gmu-txt" rows="4"
            placeholder="https://drive.google.com/file/d/1ABC.../view?usp=sharing&#10;https://example.com/photo1.jpg&#10;https://example.com/photo2.png"></textarea>
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-top:9px;">
            <span style="font-size:11.5px;opacity:0.78;font-weight:600;">
              ✨ Google Drive &amp; Dropbox share links are automatically converted to direct high-res photos!
            </span>
            <button type="button" id="gmuAddUrlsBtn" class="gmu-btn primary">➕ Add Links to Queue</button>
          </div>
        </div>
      `;
    } else if (st.uploadMode === 'camera') {
      modeAreaHtml = `
        <div class="gmu-cam-box">
          <video id="gmuCamVideo" class="gmu-cam-video" autoplay playsinline muted></video>
          <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;">
            <button type="button" id="gmuCamStartBtn" class="gmu-btn primary">▶️ Start Live Camera</button>
            <button type="button" id="gmuCamSnapBtn" class="gmu-btn success">📸 Capture Photo</button>
            <button type="button" id="gmuCamFlipBtn" class="gmu-btn">🔄 Switch Front/Back</button>
            <button type="button" id="gmuCamStopBtn" class="gmu-btn danger">⏹️ Stop</button>
            <button type="button" id="gmuCamNativeBtn" class="gmu-btn">📱 Open Phone Camera App</button>
          </div>
          <input id="gmuMobileCamInput2" type="file" accept="image/*" capture="environment" style="display:none;" />
        </div>
      `;
    } else if (st.uploadMode === 'zip') {
      modeAreaHtml = `
        <div class="gmu-dropzone" id="gmuZipZone">
          <div style="font-size:34px;line-height:1;">🗜️</div>
          <div style="font-size:15px;font-weight:900;margin-top:6px;">Bulk Upload Photos from a .ZIP Archive</div>
          <div style="font-size:12px;opacity:0.78;margin-top:3px;font-weight:600;">
            Select any .zip file containing event photos — all images will be extracted and queued automatically.
          </div>
          <div class="gmu-dz-actions">
            <button type="button" id="gmuPickZipBtn" class="gmu-btn primary">🗜️ Choose .ZIP File</button>
          </div>
          <input id="gmuZipInput" type="file" accept=".zip,application/zip" style="display:none;" />
        </div>
      `;
    }

    // Pending Upload Queue HTML
    const queueHtml = st.queue.length > 0 ? `
      <div class="gmu-queue-box">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
          <div style="font-weight:900;font-size:14px;">
            📥 Upload Queue (${st.queue.length} photo${st.queue.length > 1 ? 's' : ''} ready)
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:7px;">
            <button type="button" id="gmuApplyDefaultsBtn" class="gmu-btn mini">🏷️ Apply Album/Credit to All</button>
            <button type="button" id="gmuClearQueueBtn" class="gmu-btn mini" ${st.uploading ? 'disabled' : ''}>🗑️ Clear Queue</button>
            <button type="button" id="gmuUploadAllBtn" class="gmu-btn success" ${st.uploading ? 'disabled' : ''}>
              ${st.uploading ? `⏳ Uploading ${st.uploadDone}/${st.uploadTotal}...` : `🚀 Upload All (${st.queue.length}) to Public Gallery`}
            </button>
          </div>
        </div>
        ${st.uploading ? `
          <div id="gmuProgTxt" style="font-size:12px;font-weight:800;margin-top:8px;">Uploading ${st.uploadDone} / ${st.uploadTotal}...</div>
          <div class="gmu-progress-bar">
            <div id="gmuProgFill" class="gmu-progress-fill" style="width:${Math.round((st.uploadDone / Math.max(1, st.uploadTotal)) * 100)}%;"></div>
          </div>
        ` : ''}
        <div class="gmu-queue-grid">
          ${st.queue.map(q => `
            <div class="gmu-q-item">
              <div class="gmu-q-thumb-wrap">
                <img src="${esc(q.previewUrl)}" style="transform:rotate(${q.rotation}deg);" alt="" />
                <span class="gmu-pill gmu-p-indigo" style="position:absolute;top:6px;left:6px;">${esc(q.sourceType.toUpperCase())}</span>
                <div style="position:absolute;top:6px;right:6px;display:flex;gap:4px;">
                  ${q.kind === 'file' ? `<button type="button" class="gmu-btn mini" data-gmu-qrot="${esc(q.qid)}" title="Rotate 90°">↻</button>` : ''}
                  <button type="button" class="gmu-btn danger mini" data-gmu-qrm="${esc(q.qid)}" title="Remove">✕</button>
                </div>
              </div>
              <div style="padding:8px;display:flex;flex-direction:column;gap:5px;">
                <input type="text" class="gmu-inp" data-gmu-qtitle="${esc(q.qid)}" value="${esc(q.title)}"
                  placeholder="Caption..." style="padding:5px 7px !important;font-size:11.5px !important;" />
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:10.5px;opacity:0.75;font-weight:700;">
                  <span>📁 ${esc(q.album)} • ${esc(q.wing)}</span>
                  <span>${q.size ? fmtBytes(q.size) : 'Link'}</span>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    ` : '';

    // Layout class for uploaded photos gallery
    const galLayoutClass =
      st.layout === 'masonry' ? 'gmu-gal-masonry' : (st.layout === 'compact' ? 'gmu-gal-compact' : 'gmu-gal-grid');

    root.innerHTML = `
      ${topSwitchHtml}

      <datalist id="gmuAlbumList">
        ${albums.map(a => `<option value="${esc(a)}"></option>`).join('')}
      </datalist>

      <!-- UPLOAD STUDIO CARD -->
      <div class="gmu-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px;">
          <div>
            <h2 class="gmu-title">📸 Public Photo Gallery Manager — Universal Uploader</h2>
            <p class="gmu-sub">
              Upload photos any way you want: Multi-File, Whole Folder, Drag &amp; Drop, Ctrl+V Paste, Live Camera, Google Drive / Image Links, or ZIP Archive.
            </p>
          </div>
          <button type="button" id="gmuSyncBtn" class="gmu-btn">🔄 Sync Live</button>
        </div>

        <div class="gmu-mode-bar">
          <button type="button" class="gmu-btn ${st.uploadMode === 'files' ? 'active' : ''}" data-gmu-mode="files">📁 Files / Folder / Drop / Paste</button>
          <button type="button" class="gmu-btn ${st.uploadMode === 'url' ? 'active' : ''}" data-gmu-mode="url">🔗 Image URL / Google Drive</button>
          <button type="button" class="gmu-btn ${st.uploadMode === 'camera' ? 'active' : ''}" data-gmu-mode="camera">📷 Live Camera</button>
          <button type="button" class="gmu-btn ${st.uploadMode === 'zip' ? 'active' : ''}" data-gmu-mode="zip">🗜️ ZIP Archive</button>
        </div>

        <div class="gmu-grid-form">
          <div>
            <label class="gmu-lbl">Album / Category</label>
            <input id="gmuDefAlbum" class="gmu-inp" type="text" list="gmuAlbumList" value="${esc(st.defaultAlbum)}" placeholder="e.g. Stage Programs" />
          </div>
          <div>
            <label class="gmu-lbl">Wing</label>
            <select id="gmuDefWing" class="gmu-sel">
              <option value="Arts" ${st.defaultWing === 'Arts' ? 'selected' : ''}>🎨 Arts Fest</option>
              <option value="Sports" ${st.defaultWing === 'Sports' ? 'selected' : ''}>⚽ Sports Meet</option>
              <option value="All" ${st.defaultWing === 'All' ? 'selected' : ''}>🌐 All Wings</option>
            </select>
          </div>
          <div>
            <label class="gmu-lbl">Image Quality / Optimization</label>
            <select id="gmuQualitySel" class="gmu-sel">
              <option value="1600" ${st.quality === '1600' ? 'selected' : ''}>⚡ High WebP (1600px — Recommended)</option>
              <option value="1200" ${st.quality === '1200' ? 'selected' : ''}>🚀 Fast WebP (1200px)</option>
              <option value="800" ${st.quality === '800' ? 'selected' : ''}>📦 Compact (800px — Ultra Fast)</option>
              <option value="orig" ${st.quality === 'orig' ? 'selected' : ''}>🖼️ Original Quality (No Resize)</option>
            </select>
          </div>
          <div>
            <label class="gmu-lbl">Caption Prefix (Optional)</label>
            <input id="gmuDefPrefix" class="gmu-inp" type="text" value="${esc(st.defaultCaptionPrefix)}" placeholder="e.g. Day 1 Inauguration" />
          </div>
          <div>
            <label class="gmu-lbl">Photographer Credit (Optional)</label>
            <input id="gmuDefCredit" class="gmu-inp" type="text" value="${esc(st.defaultCredit)}" placeholder="e.g. Media Wing" />
          </div>
        </div>

        ${modeAreaHtml}
        ${queueHtml}
      </div>

      <!-- PUBLISHED GALLERY MANAGER CARD -->
      <div class="gmu-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
          <div>
            <h3 class="gmu-title" style="font-size:17px;">🖼️ Published Public Gallery (${filtered.length} / ${st.photos.length})</h3>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            <button type="button" class="gmu-btn mini ${st.layout === 'grid' ? 'active' : ''}" data-gmu-lay="grid">▦ Grid</button>
            <button type="button" class="gmu-btn mini ${st.layout === 'masonry' ? 'active' : ''}" data-gmu-lay="masonry">🧱 Masonry</button>
            <button type="button" class="gmu-btn mini ${st.layout === 'compact' ? 'active' : ''}" data-gmu-lay="compact">⊞ Compact</button>
          </div>
        </div>

        <div class="gmu-grid-form" style="margin-bottom:10px;">
          <input id="gmuSearchInp" class="gmu-inp" type="text" value="${esc(st.search)}" placeholder="🔍 Search caption, album, or credit..." />
          <select id="gmuFilAlbum" class="gmu-sel">
            <option value="">📁 All Albums (${albums.length})</option>
            ${albums.map(a => `<option value="${esc(a)}" ${st.filterAlbum === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}
          </select>
          <select id="gmuFilWing" class="gmu-sel">
            <option value="">🌐 All Wings</option>
            <option value="Arts" ${st.filterWing === 'Arts' ? 'selected' : ''}>🎨 Arts</option>
            <option value="Sports" ${st.filterWing === 'Sports' ? 'selected' : ''}>⚽ Sports</option>
            <option value="All" ${st.filterWing === 'All' ? 'selected' : ''}>All</option>
          </select>
          <select id="gmuFilStatus" class="gmu-sel">
            <option value="all" ${st.filterStatus === 'all' ? 'selected' : ''}>All Status</option>
            <option value="visible" ${st.filterStatus === 'visible' ? 'selected' : ''}>👁️ Visible Only</option>
            <option value="hidden" ${st.filterStatus === 'hidden' ? 'selected' : ''}>🙈 Hidden Only</option>
            <option value="featured" ${st.filterStatus === 'featured' ? 'selected' : ''}>⭐ Featured Only</option>
          </select>
        </div>

        ${filtered.length > 0 ? `
          <div style="display:flex;flex-wrap:wrap;gap:7px;align-items:center;margin-bottom:12px;padding:8px 11px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;">
            <button type="button" id="gmuSelAllBtn" class="gmu-btn mini">☑️ Select All (${filtered.length})</button>
            ${st.selectedIds.size > 0 ? `
              <span style="font-size:12px;font-weight:800;color:#4f46e5;">${st.selectedIds.size} selected</span>
              <button type="button" id="gmuClearSelBtn" class="gmu-btn mini">Clear</button>
              <button type="button" id="gmuBulkAlbumBtn" class="gmu-btn mini">📁 Move Album</button>
              <button type="button" id="gmuBulkShowBtn" class="gmu-btn mini">👁️ Show</button>
              <button type="button" id="gmuBulkHideBtn" class="gmu-btn mini">🙈 Hide</button>
              <button type="button" id="gmuBulkDelBtn" class="gmu-btn danger mini">🗑️ Delete Selected</button>
            ` : `<span style="font-size:11.5px;opacity:0.7;font-weight:700;">Tip: Click any photo to open Fullscreen Lightbox, or tick checkboxes for bulk actions.</span>`}
          </div>
        ` : ''}

        ${filtered.length === 0 ? `
          <div style="padding:36px 16px;text-align:center;border:1.5px dashed #cbd5e1;border-radius:16px;opacity:0.76;font-weight:700;">
            No photos found yet. Upload photos using any method above!
          </div>
        ` : `
          <div class="${galLayoutClass}">
            ${filtered.map((p, idx) => {
              const isSel = st.selectedIds.has(String(p.id));
              return `
                <div class="gmu-photo-card ${isSel ? 'selected' : ''} ${p.is_visible ? '' : 'hidden-photo'}">
                  <div class="gmu-photo-media" data-gmu-lb="${idx}">
                    <img src="${esc(p.image_url)}" loading="lazy" alt="${esc(p.title || 'Photo')}" />
                    <label style="position:absolute;top:7px;left:7px;background:rgba(15,23,42,0.72);padding:3px 6px;border-radius:8px;cursor:pointer;" onclick="event.stopPropagation();">
                      <input type="checkbox" data-gmu-chk="${esc(p.id)}" ${isSel ? 'checked' : ''} />
                    </label>
                    <div style="position:absolute;top:7px;right:7px;display:flex;gap:4px;">
                      ${p.is_featured ? `<span class="gmu-pill gmu-p-amber">⭐ Featured</span>` : ''}
                      ${!p.is_visible ? `<span class="gmu-pill gmu-p-red">🙈 Hidden</span>` : ''}
                    </div>
                  </div>
                  <div style="padding:10px 11px;display:flex;flex-direction:column;gap:6px;">
                    <div style="display:flex;flex-wrap:wrap;gap:4px;">
                      <span class="gmu-pill gmu-p-indigo">${esc(p.album || 'General')}</span>
                      <span class="gmu-pill gmu-p-slate">${esc(p.wing || 'Arts')}</span>
                    </div>
                    <div style="font-weight:800;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(p.title || '')}">
                      ${esc(p.title || 'Untitled Photo')}
                    </div>
                    <div style="font-size:10.5px;opacity:0.72;font-weight:700;">
                      ${p.photographer ? `📷 ${esc(p.photographer)} • ` : ''}${esc(fmtDate(p.created_at))}
                    </div>
                    <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:2px;">
                      <button type="button" class="gmu-btn mini" data-gmu-feat="${esc(p.id)}" title="Pin / Featured">${p.is_featured ? '⭐' : '☆'}</button>
                      <button type="button" class="gmu-btn mini" data-gmu-vis="${esc(p.id)}" title="Show / Hide">${p.is_visible ? '👁️' : '🙈'}</button>
                      <button type="button" class="gmu-btn mini" data-gmu-edit="${esc(p.id)}" title="Edit">✏️</button>
                      <button type="button" class="gmu-btn mini" data-gmu-cp="${esc(p.image_url)}" title="Copy Link">🔗</button>
                      <button type="button" class="gmu-btn danger mini" data-gmu-del="${esc(p.id)}" title="Delete">🗑️</button>
                    </div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    `;

    bindTopSwitchEvents(root);
    bindAdminStudioEvents(root, filtered);
  }

  function bindTopSwitchEvents(root) {
    root.querySelectorAll('[data-gmu-view]').forEach(btn => {
      btn.onclick = () => {
        st.adminViewTab = btn.dataset.gmuView;
        mountAdminGalleryStudio();
      };
    });
  }

  function bindAdminStudioEvents(root, filtered) {
    root.querySelector('#gmuSyncBtn')?.addEventListener('click', () => loadPhotos(true));

    root.querySelectorAll('[data-gmu-mode]').forEach(btn => {
      btn.onclick = () => {
        if (st.uploadMode === 'camera' && btn.dataset.gmuMode !== 'camera') stopLiveCamera();
        st.uploadMode = btn.dataset.gmuMode;
        renderAdminStudio();
      };
    });

    root.querySelector('#gmuDefAlbum')?.addEventListener('input', e => { st.defaultAlbum = e.target.value; });
    root.querySelector('#gmuDefWing')?.addEventListener('change', e => { st.defaultWing = e.target.value; });
    root.querySelector('#gmuQualitySel')?.addEventListener('change', e => { st.quality = e.target.value; });
    root.querySelector('#gmuDefPrefix')?.addEventListener('input', e => { st.defaultCaptionPrefix = e.target.value; });
    root.querySelector('#gmuDefCredit')?.addEventListener('input', e => { st.defaultCredit = e.target.value; });

    // Mode 1: Files / Folder / Drop / Paste
    const dz = root.querySelector('#gmuDropzone');
    if (dz) {
      dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('over'));
      dz.addEventListener('drop', e => {
        e.preventDefault();
        dz.classList.remove('over');
        extractDroppedEntries(e.dataTransfer);
      });
    }
    const fInp = root.querySelector('#gmuFilesInput');
    const dirInp = root.querySelector('#gmuFolderInput');
    const mobCamInp = root.querySelector('#gmuMobileCamInput');
    root.querySelector('#gmuPickFilesBtn')?.addEventListener('click', () => fInp?.click());
    root.querySelector('#gmuPickFolderBtn')?.addEventListener('click', () => dirInp?.click());
    root.querySelector('#gmuPasteClipBtn')?.addEventListener('click', handleClipboardButtonClick);
    root.querySelector('#gmuQuickCamBtn')?.addEventListener('click', () => mobCamInp?.click());
    fInp?.addEventListener('change', e => { if (e.target.files?.length) addFilesToQueue(e.target.files, 'upload'); e.target.value = ''; });
    dirInp?.addEventListener('change', e => { if (e.target.files?.length) addFilesToQueue(e.target.files, 'folder'); e.target.value = ''; });
    mobCamInp?.addEventListener('change', e => { if (e.target.files?.length) addFilesToQueue(e.target.files, 'camera'); e.target.value = ''; });

    // Mode 2: URLs / Google Drive
    root.querySelector('#gmuAddUrlsBtn')?.addEventListener('click', () => {
      const ta = root.querySelector('#gmuUrlTextarea');
      if (ta) addBulkUrlsToQueue(ta.value);
    });

    // Mode 3: Live Camera
    const vid = root.querySelector('#gmuCamVideo');
    const mobCam2 = root.querySelector('#gmuMobileCamInput2');
    root.querySelector('#gmuCamStartBtn')?.addEventListener('click', () => startLiveCamera(vid));
    root.querySelector('#gmuCamSnapBtn')?.addEventListener('click', () => captureFromCameraVideo(vid));
    root.querySelector('#gmuCamFlipBtn')?.addEventListener('click', () => {
      st.camFacing = st.camFacing === 'environment' ? 'user' : 'environment';
      startLiveCamera(vid);
    });
    root.querySelector('#gmuCamStopBtn')?.addEventListener('click', () => { stopLiveCamera(); if (vid) vid.srcObject = null; });
    root.querySelector('#gmuCamNativeBtn')?.addEventListener('click', () => mobCam2?.click());
    mobCam2?.addEventListener('change', e => { if (e.target.files?.length) addFilesToQueue(e.target.files, 'camera'); e.target.value = ''; });

    // Mode 4: ZIP Archive
    const zInp = root.querySelector('#gmuZipInput');
    root.querySelector('#gmuPickZipBtn')?.addEventListener('click', () => zInp?.click());
    zInp?.addEventListener('change', e => { if (e.target.files?.[0]) handleZipFile(e.target.files[0]); e.target.value = ''; });
    const zZone = root.querySelector('#gmuZipZone');
    if (zZone) {
      zZone.addEventListener('dragover', e => { e.preventDefault(); zZone.classList.add('over'); });
      zZone.addEventListener('dragleave', () => zZone.classList.remove('over'));
      zZone.addEventListener('drop', e => {
        e.preventDefault();
        zZone.classList.remove('over');
        if (e.dataTransfer.files?.[0]) handleZipFile(e.dataTransfer.files[0]);
      });
    }

    // Queue Controls
    root.querySelector('#gmuApplyDefaultsBtn')?.addEventListener('click', () => {
      st.queue.forEach(q => {
        q.album = (st.defaultAlbum || 'General').trim() || 'General';
        q.wing = st.defaultWing || activeWing;
        q.photographer = st.defaultCredit || '';
      });
      notify('✅ Applied current Album, Wing & Credit to all queued photos.');
      renderAdminStudio();
    });
    root.querySelector('#gmuClearQueueBtn')?.addEventListener('click', () => {
      st.queue.forEach(q => { if (q.kind === 'file' && q.previewUrl) try { URL.revokeObjectURL(q.previewUrl); } catch (_) {} });
      st.queue = [];
      renderAdminStudio();
    });
    root.querySelector('#gmuUploadAllBtn')?.addEventListener('click', uploadAllQueued);

    root.querySelectorAll('[data-gmu-qrot]').forEach(btn => {
      btn.onclick = () => {
        const q = st.queue.find(x => x.qid === btn.dataset.gmuQrot);
        if (q) { q.rotation = (q.rotation + 90) % 360; renderAdminStudio(); }
      };
    });
    root.querySelectorAll('[data-gmu-qrm]').forEach(btn => {
      btn.onclick = () => {
        const idx = st.queue.findIndex(x => x.qid === btn.dataset.gmuQrm);
        if (idx >= 0) {
          if (st.queue[idx].kind === 'file' && st.queue[idx].previewUrl) try { URL.revokeObjectURL(st.queue[idx].previewUrl); } catch (_) {}
          st.queue.splice(idx, 1);
          renderAdminStudio();
        }
      };
    });
    root.querySelectorAll('[data-gmu-qtitle]').forEach(inp => {
      inp.oninput = e => {
        const q = st.queue.find(x => x.qid === inp.dataset.gmuQtitle);
        if (q) q.title = e.target.value;
      };
    });

    // Gallery Filters & Layout
    root.querySelectorAll('[data-gmu-lay]').forEach(btn => {
      btn.onclick = () => { st.layout = btn.dataset.gmuLay; renderAdminStudio(); };
    });
    const sr = root.querySelector('#gmuSearchInp');
    if (sr) {
      sr.oninput = e => {
        st.search = e.target.value;
        renderAdminStudio();
        const f = root.querySelector('#gmuSearchInp');
        if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
      };
    }
    root.querySelector('#gmuFilAlbum')?.addEventListener('change', e => { st.filterAlbum = e.target.value; renderAdminStudio(); });
    root.querySelector('#gmuFilWing')?.addEventListener('change', e => { st.filterWing = e.target.value; renderAdminStudio(); });
    root.querySelector('#gmuFilStatus')?.addEventListener('change', e => { st.filterStatus = e.target.value; renderAdminStudio(); });

    // Bulk Selection & Bulk Actions
    root.querySelector('#gmuSelAllBtn')?.addEventListener('click', () => {
      filtered.forEach(p => st.selectedIds.add(String(p.id)));
      renderAdminStudio();
    });
    root.querySelector('#gmuClearSelBtn')?.addEventListener('click', () => {
      st.selectedIds.clear();
      renderAdminStudio();
    });
    root.querySelector('#gmuBulkAlbumBtn')?.addEventListener('click', async () => {
      const targetAlbum = prompt('Enter destination Album / Category name:', st.defaultAlbum || 'General');
      if (!targetAlbum || !targetAlbum.trim()) return;
      for (const id of Array.from(st.selectedIds)) {
        await restReq(`fest_gallery_photos?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH', useAuth: true, body: { album: targetAlbum.trim(), updated_at: new Date().toISOString() }
        });
      }
      st.selectedIds.clear();
      broadcastGalleryChange();
      notify(`✅ Moved selected photos to "${targetAlbum.trim()}".`);
      loadPhotos(true);
    });
    root.querySelector('#gmuBulkShowBtn')?.addEventListener('click', async () => {
      for (const id of Array.from(st.selectedIds)) {
        await restReq(`fest_gallery_photos?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH', useAuth: true, body: { is_visible: true, updated_at: new Date().toISOString() }
        });
      }
      st.selectedIds.clear();
      broadcastGalleryChange();
      notify('✅ Selected photos are now visible on Public Portal.');
      loadPhotos(true);
    });
    root.querySelector('#gmuBulkHideBtn')?.addEventListener('click', async () => {
      for (const id of Array.from(st.selectedIds)) {
        await restReq(`fest_gallery_photos?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH', useAuth: true, body: { is_visible: false, updated_at: new Date().toISOString() }
        });
      }
      st.selectedIds.clear();
      broadcastGalleryChange();
      notify('🙈 Selected photos hidden from Public Portal.');
      loadPhotos(true);
    });
    root.querySelector('#gmuBulkDelBtn')?.addEventListener('click', async () => {
      if (!confirm(`Delete ${st.selectedIds.size} selected photo(s) permanently?`)) return;
      for (const id of Array.from(st.selectedIds)) {
        const photo = st.photos.find(x => String(x.id) === id);
        if (photo && photo.storage_path && typeof db !== 'undefined' && db.storage) {
          try { await db.storage.from(BUCKET).remove([photo.storage_path]); } catch (_) {}
        }
        await restReq(`fest_gallery_photos?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', useAuth: true });
      }
      st.selectedIds.clear();
      broadcastGalleryChange();
      notify('🗑️ Deleted selected photos.');
      loadPhotos(true);
    });

    // Individual Card Actions
    root.querySelectorAll('[data-gmu-lb]').forEach(el => {
      el.onclick = () => openLightbox(filtered, parseInt(el.dataset.gmuLb, 10) || 0);
    });
    root.querySelectorAll('[data-gmu-chk]').forEach(chk => {
      chk.onchange = () => {
        const id = chk.dataset.gmuChk;
        if (chk.checked) st.selectedIds.add(id);
        else st.selectedIds.delete(id);
        renderAdminStudio();
      };
    });
    root.querySelectorAll('[data-gmu-feat]').forEach(btn => {
      btn.onclick = async () => {
        const p = st.photos.find(x => String(x.id) === btn.dataset.gmuFeat);
        if (!p) return;
        await restReq(`fest_gallery_photos?id=eq.${encodeURIComponent(p.id)}`, {
          method: 'PATCH', useAuth: true, body: { is_featured: !p.is_featured, updated_at: new Date().toISOString() }
        });
        broadcastGalleryChange();
        loadPhotos(true);
      };
    });
    root.querySelectorAll('[data-gmu-vis]').forEach(btn => {
      btn.onclick = async () => {
        const p = st.photos.find(x => String(x.id) === btn.dataset.gmuVis);
        if (!p) return;
        await restReq(`fest_gallery_photos?id=eq.${encodeURIComponent(p.id)}`, {
          method: 'PATCH', useAuth: true, body: { is_visible: !p.is_visible, updated_at: new Date().toISOString() }
        });
        broadcastGalleryChange();
        loadPhotos(true);
      };
    });
    root.querySelectorAll('[data-gmu-edit]').forEach(btn => {
      btn.onclick = () => {
        const p = st.photos.find(x => String(x.id) === btn.dataset.gmuEdit);
        if (p) openEditPhotoModal(p);
      };
    });
    root.querySelectorAll('[data-gmu-cp]').forEach(btn => {
      btn.onclick = () => {
        navigator.clipboard?.writeText(btn.dataset.gmuCp || '');
        notify('🔗 Photo link copied!');
      };
    });
    root.querySelectorAll('[data-gmu-del]').forEach(btn => {
      btn.onclick = async () => {
        const p = st.photos.find(x => String(x.id) === btn.dataset.gmuDel);
        if (!p || !confirm(`Delete "${p.title || 'this photo'}"?`)) return;
        if (p.storage_path && typeof db !== 'undefined' && db.storage) {
          try { await db.storage.from(BUCKET).remove([p.storage_path]); } catch (_) {}
        }
        await restReq(`fest_gallery_photos?id=eq.${encodeURIComponent(p.id)}`, { method: 'DELETE', useAuth: true });
        st.selectedIds.delete(String(p.id));
        broadcastGalleryChange();
        notify('🗑️ Photo deleted.');
        loadPhotos(true);
      };
    });
  }

  // Global Ctrl+V Paste Listener when Admin Gallery is Open
  if (isAdminPage) {
    document.addEventListener('paste', e => {
      const galSec = findAdminGallerySection();
      if (!galSec || galSec.offsetParent === null || st.adminViewTab !== 'studio') return;
      const items = Array.from((e.clipboardData && e.clipboardData.items) || []);
      const imgFiles = items
        .filter(it => it.type && it.type.startsWith('image/'))
        .map(it => it.getAsFile())
        .filter(Boolean);
      if (imgFiles.length > 0) {
        e.preventDefault();
        addFilesToQueue(imgFiles, 'paste');
      }
    });
  }

  // =========================================================
  // 8. PUBLIC PORTAL LIVE PHOTO GALLERY VIEWER
  // =========================================================
  function mountPublicGalleryViewer() {
    if (!isPublicPage) return;
    injectStyles();

    const wingPhotos = st.photos.filter(p => {
      if (!p || !p.is_visible) return false;
      const w = String(p.wing || 'Arts').toLowerCase();
      return w === 'all' || w === activeWing.toLowerCase();
    });

    const existing = document.getElementById('gmuPublicGalleryRoot');
    if (!wingPhotos.length) {
      existing?.remove();
      return;
    }

    let root = existing;
    if (!root) {
      root = document.createElement('section');
      root.id = 'gmuPublicGalleryRoot';
      root.className = 'gmu-root';
      root.style.cssText = 'max-width:1240px;margin:26px auto;padding:0 16px;';

      const nativeGal =
        document.getElementById('section-gallery') ||
        document.getElementById('public-gallery') ||
        document.querySelector('[id*="gallery" i]');
      if (nativeGal && nativeGal.parentElement) {
        nativeGal.insertAdjacentElement('beforebegin', root);
      } else {
        const mainEl = document.querySelector('main') || document.body;
        const footer = mainEl.querySelector('footer');
        if (footer) mainEl.insertBefore(root, footer);
        else mainEl.appendChild(root);
      }
    }

    const pubAlbums = Array.from(new Set(wingPhotos.map(p => p.album || 'General')));
    const shown = st.pubAlbum ? wingPhotos.filter(p => (p.album || 'General') === st.pubAlbum) : wingPhotos;
    const layoutCls = st.pubLayout === 'masonry' ? 'gmu-gal-masonry' : 'gmu-gal-grid';

    root.innerHTML = `
      <div class="gmu-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
          <div>
            <h2 class="gmu-title">📸 ${activeWing} Fest Photo Gallery (${shown.length})</h2>
            <p class="gmu-sub">Click any photo to view full screen or download.</p>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="gmu-btn mini ${st.pubLayout === 'masonry' ? 'active' : ''}" data-gmu-play="masonry">🧱 Masonry</button>
            <button type="button" class="gmu-btn mini ${st.pubLayout === 'grid' ? 'active' : ''}" data-gmu-play="grid">▦ Grid</button>
          </div>
        </div>

        ${pubAlbums.length > 1 ? `
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px;">
            <button type="button" class="gmu-btn mini ${!st.pubAlbum ? 'active' : ''}" data-gmu-palb="">All (${wingPhotos.length})</button>
            ${pubAlbums.map(a => {
              const cnt = wingPhotos.filter(p => (p.album || 'General') === a).length;
              return `<button type="button" class="gmu-btn mini ${st.pubAlbum === a ? 'active' : ''}" data-gmu-palb="${esc(a)}">${esc(a)} (${cnt})</button>`;
            }).join('')}
          </div>
        ` : ''}

        <div class="${layoutCls}">
          ${shown.map((p, idx) => `
            <div class="gmu-photo-card">
              <div class="gmu-photo-media" data-gmu-plb="${idx}">
                <img src="${esc(p.image_url)}" loading="lazy" alt="${esc(p.title || 'Fest Photo')}" />
                ${p.is_featured ? `<span class="gmu-pill gmu-p-amber" style="position:absolute;top:8px;left:8px;">⭐ Featured</span>` : ''}
              </div>
              ${(p.title || p.photographer || p.album) ? `
                <div style="padding:9px 11px;">
                  ${p.title ? `<div style="font-weight:800;font-size:12.5px;">${esc(p.title)}</div>` : ''}
                  <div style="font-size:11px;opacity:0.74;font-weight:700;margin-top:2px;">
                    📁 ${esc(p.album || 'General')}${p.photographer ? ` • 📷 ${esc(p.photographer)}` : ''}
                  </div>
                </div>
              ` : ''}
            </div>
          `).join('')}
        </div>
      </div>
    `;

    root.querySelectorAll('[data-gmu-play]').forEach(b => {
      b.onclick = () => { st.pubLayout = b.dataset.gmuPlay; mountPublicGalleryViewer(); };
    });
    root.querySelectorAll('[data-gmu-palb]').forEach(b => {
      b.onclick = () => { st.pubAlbum = b.dataset.gmuPalb; mountPublicGalleryViewer(); };
    });
    root.querySelectorAll('[data-gmu-plb]').forEach(el => {
      el.onclick = () => openLightbox(shown, parseInt(el.dataset.gmuPlb, 10) || 0);
    });
  }

  // =========================================================
  // 9. BOOTSTRAP
  // =========================================================
  function boot() {
    injectStyles();
    connectRealtime();

    if (isPublicPage) {
      setTimeout(() => loadPhotos(false), 600);
      return;
    }

    // Admin Page: mount lazily when 14. Gallery is opened (keeps login instant!)
    setTimeout(() => loadPhotos(false), 1400);

    document.addEventListener('click', e => {
      const btn = e.target && e.target.closest('button');
      if (!btn) return;
      const txt = (btn.textContent || '').trim();
      if (/Gallery/i.test(txt) || btn.hasAttribute('data-er-is-gallery-btn') || btn.classList.contains('er-gallery-nav-btn')) {
        setTimeout(() => {
          if (!st.loaded) loadPhotos(true);
          else mountAdminGalleryStudio();
        }, 120);
      } else if (st.camStream && btn.closest('aside, nav, [id*="sidebar" i]')) {
        stopLiveCamera();
      }
    }, true);

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) setTimeout(() => { connectRealtime(); loadPhotos(true); }, 900);
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();