// public-hub.js - Modern Edge-to-Edge Left Sidebar Public Portal (7 Sections)
// + Dedicated Admin "9. Gallery" Tab for Uploading Photos to Arts / Sports / Both Sites
(function () {
  const path = window.location.pathname.toLowerCase();
  const isAdmin = path.includes('admin');
  const isTV = path.includes('tv');
  const isPrintOrCert = path.includes('print') || path.includes('certificates');
  const isPortal = path.includes('portal');
  const isPublic = !isAdmin && !isTV && !isPrintOrCert && !isPortal;

  if (!isPublic && !isAdmin) return;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const isSports = activeWing === 'Sports';
  const wingIcon = isSports ? '⚽' : '🎨';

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

  function fmtDateTime(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return '';
      return d.toLocaleString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: true
      });
    } catch (_) {
      return '';
    }
  }

  function getItemType(item) {
    if (!item) return 'Individual';
    return String(
      item.type || item.item_type || item.program_type || item.event_type || item.kind || 'Individual'
    ).trim() || 'Individual';
  }

  function isItemPublished(item) {
    return Boolean(item && String(item.result_status || '').toLowerCase() === 'published');
  }

  function isStrictIndividual(item, catsById) {
    if (!item) return false;
    if (item.is_group === true) return false;
    const t = getItemType(item);
    if (/group|team|general|kulliy|kuliy|ഗ്രൂപ്പ്|ടീം|ജനറൽ|ജനറല്|കുല്ലിയ/i.test(t)) return false;
    const cat = catsById && catsById[String(item.category_id)];
    const cTxt = `${cat ? cat.name : ''} ${cat ? cat.code : ''}`;
    if (/\bgeneral\b|kulliy|kuliy|\bgroup\b|\bteam\b|ജനറൽ|ജനറല്|കുല്ലിയ/i.test(cTxt)) return false;
    return true;
  }

  function getStudentCode(p) {
    return String((p && (p.admission_no || p.chest_no)) || '').trim();
  }

  async function restGet(endpoint) {
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    if (!baseUrl || !apiKey) return [];
    try {
      const res = await fetch(`${baseUrl}/rest/v1/${endpoint}`, {
        headers: { apikey: apiKey, Authorization: 'Bearer ' + apiKey }
      });
      return res.ok ? res.json() : [];
    } catch (_) {
      return [];
    }
  }

  // =========================================================================
  // PART A: ADMIN PANEL — DEDICATED "9. Gallery" TAB (REMOVED FROM FEST INFO)
  // =========================================================================
  if (isAdmin) {
    let adminPhotos = [];
    let filterWing = activeWing; // 'Arts' | 'Sports' | 'All'
    let filterTag = 'All';
    let galleryTabOpen = false;
    let showTabHooked = false;

    function injectAdminGalleryStyles() {
      if (document.getElementById('phAdminGalleryCss')) return;
      const st = document.createElement('style');
      st.id = 'phAdminGalleryCss';
      st.textContent = `
        #section-gallery {
          font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
        }
        .ph-ag-card {
          padding: 22px;
          border-radius: 20px;
          border: 1px solid #e2e8f0;
          background: rgba(255, 255, 255, 0.97);
          box-shadow: 0 12px 30px -14px rgba(15, 23, 42, 0.08);
        }
        body.fest-dark .ph-ag-card {
          background: rgba(15, 23, 42, 0.94);
          border-color: #334155;
          color: #f8fafc;
        }
        .ph-ag-form {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
          gap: 11px;
          padding: 16px;
          border-radius: 16px;
          background: #f8fafc;
          border: 1.5px dashed #cbd5e1;
          margin-top: 14px;
        }
        body.fest-dark .ph-ag-form {
          background: rgba(30, 41, 59, 0.55);
          border-color: #475569;
        }
        .ph-ag-inp, .ph-ag-sel {
          width: 100%;
          border: 1.5px solid #cbd5e1 !important;
          border-radius: 11px !important;
          padding: 9px 12px !important;
          font-size: 13px !important;
          background: #ffffff !important;
          color: #0f172a !important;
          outline: none;
          box-sizing: border-box;
        }
        .ph-ag-inp:focus, .ph-ag-sel:focus {
          border-color: #4f46e5 !important;
          box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.14) !important;
        }
        body.fest-dark .ph-ag-inp, body.fest-dark .ph-ag-sel {
          background: #0f172a !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
        }

        html body button.ph-ag-btn[type="button"],
        html body button.ph-ag-btn[type="submit"],
        html body a.ph-ag-link {
          border: 1px solid #cbd5e1 !important;
          background-color: #ffffff !important;
          color: #0f172a !important;
          -webkit-text-fill-color: #0f172a !important;
          padding: 9px 15px;
          border-radius: 11px;
          font-size: 12.5px;
          font-weight: 800;
          cursor: pointer;
          text-decoration: none;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          white-space: nowrap;
          transition: all 0.15s ease;
        }
        body.fest-dark button.ph-ag-btn[type="button"],
        body.fest-dark button.ph-ag-btn[type="submit"],
        body.fest-dark a.ph-ag-link {
          background-color: #1e293b !important;
          border-color: #475569 !important;
          color: #f8fafc !important;
          -webkit-text-fill-color: #f8fafc !important;
        }
        html body button.ph-ag-btn.primary[type="submit"],
        html body button.ph-ag-btn.primary[type="button"] {
          border: none !important;
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
          box-shadow: 0 8px 18px -6px rgba(79, 70, 229, 0.5) !important;
        }
        html body[data-fest-wing="Sports"] button.ph-ag-btn.primary[type="submit"],
        html body[data-fest-wing="Sports"] button.ph-ag-btn.primary[type="button"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #0d9488) !important;
          box-shadow: 0 8px 18px -6px rgba(5, 150, 105, 0.5) !important;
        }
        html body button.ph-ag-btn.active[type="button"] {
          border-color: transparent !important;
          background-color: #4f46e5 !important;
          background-image: linear-gradient(135deg, #4f46e5, #6d28d9) !important;
          color: #ffffff !important;
          -webkit-text-fill-color: #ffffff !important;
        }
        html body[data-fest-wing="Sports"] button.ph-ag-btn.active[type="button"] {
          background-color: #059669 !important;
          background-image: linear-gradient(135deg, #059669, #0d9488) !important;
        }
        html body button.ph-ag-btn.danger[type="button"] {
          border: 1px solid #fecdd3 !important;
          background-color: #fff1f2 !important;
          color: #be123c !important;
          -webkit-text-fill-color: #be123c !important;
          padding: 6px 10px;
          font-size: 11.5px;
        }
        html body button.ph-ag-btn:disabled { opacity: 0.5; cursor: not-allowed; }

        .ph-ag-filters {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          margin: 16px 0 12px;
        }
        .ph-ag-pills {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .ph-ag-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
          gap: 14px;
          margin-top: 10px;
        }
        .ph-ag-item {
          border: 1.5px solid #e2e8f0;
          border-radius: 15px;
          overflow: hidden;
          background: #ffffff;
          display: flex;
          flex-direction: column;
          transition: transform 0.16s ease, box-shadow 0.16s ease;
        }
        .ph-ag-item:hover {
          transform: translateY(-2px);
          box-shadow: 0 12px 24px -12px rgba(15, 23, 42, 0.18);
        }
        body.fest-dark .ph-ag-item {
          background: #1e293b;
          border-color: #334155;
        }
        .ph-ag-thumb {
          width: 100%;
          height: 155px;
          object-fit: cover;
          background: #0f172a;
          cursor: pointer;
        }
        .ph-ag-meta {
          padding: 10px 12px;
          display: flex;
          flex-direction: column;
          gap: 6px;
          flex: 1;
        }
        .ph-ag-badge {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 10.5px;
          font-weight: 800;
          white-space: nowrap;
        }
        .ph-ag-b-arts { background: #eef2ff; color: #3730a3; }
        .ph-ag-b-sports { background: #ecfdf5; color: #065f46; }
        .ph-ag-b-tag { background: #f1f5f9; color: #475569; }
        body.fest-dark .ph-ag-b-tag { background: #0f172a; color: #cbd5e1; }
      `;
      document.head.appendChild(st);
    }

    function compressGalleryPhoto(file) {
      return new Promise((resolve, reject) => {
        if (!file || !file.type.startsWith('image/')) {
          reject(new Error('Please select a valid image file (JPG, PNG, WebP).'));
          return;
        }
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Could not read photo.'));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error('Invalid image file.'));
          img.onload = () => {
            const maxDim = 1280;
            let w = img.naturalWidth || img.width;
            let h = img.naturalHeight || img.height;
            if (w > maxDim || h > maxDim) {
              const s = Math.min(maxDim / w, maxDim / h);
              w = Math.max(1, Math.round(w * s));
              h = Math.max(1, Math.round(h * s));
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL('image/jpeg', 0.80));
          };
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      });
    }

    function getAllAdminSections() {
      return Array.from(document.querySelectorAll('[id^="section-"]'));
    }

    function ensureGallerySection() {
      // Remove any old inline gallery card from Fest Info
      document.getElementById('phAdminGalleryCard')?.remove();

      let sec = document.getElementById('section-gallery');
      if (sec) return sec;

      const festSec = document.getElementById('section-fest');
      if (!festSec || !festSec.parentElement) return null;

      sec = document.createElement('div');
      sec.id = 'section-gallery';
      sec.className = 'hidden';
      sec.style.display = 'none';

      const allSecs = getAllAdminSections().filter(s => s.parentElement === festSec.parentElement);
      const lastSec = allSecs[allSecs.length - 1] || festSec;
      lastSec.insertAdjacentElement('afterend', sec);
      return sec;
    }

    function findSidebarRefButton() {
      const allBtns = Array.from(document.querySelectorAll('button'));
      return (
        allBtns.find(b => b.id !== 'phAdminGalleryTabBtn' && /8\.\s*Stage Schedule/i.test(b.textContent || '')) ||
        allBtns.find(b => b.id !== 'phAdminGalleryTabBtn' && /7\.\s*Results/i.test(b.textContent || '')) ||
        allBtns.find(b => b.id !== 'phAdminGalleryTabBtn' && /1\.\s*Fest Info/i.test(b.textContent || '')) ||
        null
      );
    }

    function setGalleryTabVisualActive(isActive) {
      const btn = document.getElementById('phAdminGalleryTabBtn');
      if (!btn) return;
      const activeClasses = [
        'active', 'as-active', 'bg-indigo-600', 'bg-indigo-50', 'bg-indigo-100',
        'bg-emerald-600', 'bg-emerald-50', 'text-white', 'text-indigo-700', 'text-emerald-700'
      ];

      if (isActive) {
        const container = btn.parentElement;
        if (container) {
          Array.from(container.querySelectorAll('button')).forEach(b => {
            if (b === btn) return;
            b.removeAttribute('data-as-active-item');
            activeClasses.forEach(c => b.classList.remove(c));
          });
        }
        btn.setAttribute('data-as-active-item', '1');
        btn.classList.add('active', 'as-active');
      } else {
        btn.removeAttribute('data-as-active-item');
        activeClasses.forEach(c => btn.classList.remove(c));
      }
    }

    function closeAdminGalleryTab() {
      galleryTabOpen = false;
      const galSec = document.getElementById('section-gallery');
      if (galSec) {
        galSec.classList.add('hidden');
        galSec.style.display = 'none';
      }
      // Clear inline display overrides on native sections so native showTab() works normally
      getAllAdminSections().forEach(s => {
        if (s.id !== 'section-gallery' && s.dataset.phHiddenByGal === '1') {
          s.style.display = '';
          delete s.dataset.phHiddenByGal;
        }
      });
      setGalleryTabVisualActive(false);
    }

    function openAdminGalleryTab() {
      const galSec = ensureGallerySection();
      if (!galSec) return;

      galleryTabOpen = true;
      getAllAdminSections().forEach(s => {
        if (s.id === 'section-gallery') return;
        s.classList.add('hidden');
        s.style.display = 'none';
        s.dataset.phHiddenByGal = '1';
      });

      galSec.classList.remove('hidden');
      galSec.style.display = 'block';
      setGalleryTabVisualActive(true);
      renderAdminGallerySection();
      loadAdminGallery();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function ensureGalleryTabButton() {
      const refBtn = findSidebarRefButton();
      if (!refBtn || !refBtn.parentElement) return;

      let btn = document.getElementById('phAdminGalleryTabBtn');
      if (btn) {
        // Keep it positioned right after 8. Stage Schedule even if sidebar re-mounts
        if (btn.parentElement !== refBtn.parentElement) {
          refBtn.insertAdjacentElement('afterend', btn);
        }
        return;
      }

      btn = refBtn.cloneNode(true);
      btn.id = 'phAdminGalleryTabBtn';
      btn.type = 'button';
      btn.removeAttribute('onclick');
      btn.removeAttribute('data-as-active-item');
      btn.setAttribute('data-as-nav-item', '1');
      btn.setAttribute('data-ph-gallery-tab', '1');
      btn.setAttribute('title', 'Gallery — Upload & Manage Public Photos');

      const activeClasses = [
        'active', 'as-active', 'bg-indigo-600', 'bg-indigo-50', 'bg-indigo-100',
        'bg-emerald-600', 'bg-emerald-50', 'text-white', 'text-indigo-700', 'text-emerald-700'
      ];
      activeClasses.forEach(c => btn.classList.remove(c));

      // Preserve icon + label span structure if present in cloned sidebar button
      const childSpans = Array.from(btn.querySelectorAll('span'));
      if (childSpans.length >= 2) {
        childSpans[0].textContent = '🖼️';
        childSpans[1].textContent = '9. Gallery';
        for (let i = 2; i < childSpans.length; i++) childSpans[i].remove();
      } else {
        btn.innerHTML = '🖼️ 9. Gallery';
      }

      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        openAdminGalleryTab();
      });

      refBtn.insertAdjacentElement('afterend', btn);
    }

    function hookNativeTabSwitching() {
      if (!showTabHooked && typeof window.showTab === 'function') {
        showTabHooked = true;
        const origShowTab = window.showTab;
        window.showTab = function (tabName) {
          if (String(tabName || '').toLowerCase() === 'gallery') {
            openAdminGalleryTab();
            return;
          }
          closeAdminGalleryTab();
          return origShowTab.apply(this, arguments);
        };
      }
    }

    function openAdminPhotoPreview(ph) {
      document.getElementById('phAdminPhotoModal')?.remove();
      const wrap = document.createElement('div');
      wrap.id = 'phAdminPhotoModal';
      wrap.style.cssText = 'position:fixed;inset:0;z-index:10150;background:rgba(2,6,23,0.88);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:18px;font-family:system-ui,sans-serif;';
      wrap.innerHTML = `
        <div style="max-width:860px;width:100%;background:#0f172a;color:#f8fafc;border-radius:20px;overflow:hidden;border:1px solid rgba(255,255,255,0.14);">
          <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid rgba(255,255,255,0.12);">
            <div>
              <strong>${esc(ph.title || 'Photo')}</strong>
              <span style="margin-left:8px;font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(99,102,241,0.3);">${esc(ph.wing)} • ${esc(ph.tag || 'Highlights')}</span>
            </div>
            <button type="button" id="phAdminPhotoClose" style="border:none;background:rgba(255,255,255,0.16);color:#fff;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
          </div>
          <div style="background:#020617;text-align:center;">
            <img src="${esc(ph.image_url)}" alt="${esc(ph.title)}" style="max-height:70vh;max-width:100%;object-fit:contain;margin:0 auto;display:block;" />
          </div>
          ${ph.caption ? `<div style="padding:11px 16px;font-size:12.5px;color:#cbd5e1;">${esc(ph.caption)}</div>` : ''}
        </div>
      `;
      wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
      document.body.appendChild(wrap);
      document.getElementById('phAdminPhotoClose').onclick = () => wrap.remove();
    }

    async function loadAdminGallery() {
      if (typeof db === 'undefined') return;
      try {
        const { data, error } = await db
          .from('fest_gallery')
          .select('*')
          .order('created_at', { ascending: false });
        if (!error && Array.isArray(data)) adminPhotos = data;
      } catch (_) {}
      if (galleryTabOpen) renderAdminGallerySection();
    }

    function renderAdminGallerySection() {
      const sec = ensureGallerySection();
      if (!sec) return;

      const tags = isSports
        ? ['Highlights', 'Track & Field', 'Winners', 'Team Events', 'Campus', 'Stage Events']
        : ['Highlights', 'Stage Events', 'Winners', 'Backstage', 'Campus', 'Track & Field'];

      const wingFiltered = filterWing === 'All'
        ? adminPhotos
        : adminPhotos.filter(p => (p.wing || 'Arts') === filterWing);

      const usedTags = ['All', ...Array.from(new Set(wingFiltered.map(p => p.tag || 'Highlights')))];
      const visiblePhotos = filterTag === 'All'
        ? wingFiltered
        : wingFiltered.filter(p => (p.tag || 'Highlights') === filterTag);

      const artsCnt = adminPhotos.filter(p => (p.wing || 'Arts') === 'Arts').length;
      const sportsCnt = adminPhotos.filter(p => p.wing === 'Sports').length;

      sec.innerHTML = `
        <div class="ph-ag-card">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;">
            <div>
              <h2 style="margin:0;font-size:20px;font-weight:900;">🖼️ Public Photo Gallery Manager</h2>
              <p style="margin:3px 0 0;font-size:12.5px;opacity:0.76;">
                Upload event photos here — they appear immediately in the Public Portal's <strong>Gallery</strong> section.
              </p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <a href="/?tab=gallery&mode=${activeWing.toLowerCase()}" target="_blank" class="ph-ag-link">👁️ View Live Gallery ↗</a>
              <button type="button" id="phAgRefresh" class="ph-ag-btn">🔄 Refresh</button>
            </div>
          </div>

          <!-- Upload Form -->
          <form id="phAgForm" class="ph-ag-form">
            <div>
              <label style="display:block;font-size:11px;font-weight:800;margin-bottom:4px;">Photo Title *</label>
              <input id="phAgTitle" class="ph-ag-inp" type="text" placeholder="e.g. Oppana Final / 100m Winners" required />
            </div>

            <div>
              <label style="display:block;font-size:11px;font-weight:800;margin-bottom:4px;">Publish to Site</label>
              <select id="phAgTargetWing" class="ph-ag-sel" style="font-weight:700;">
                <option value="Arts" ${activeWing === 'Arts' ? 'selected' : ''}>🎨 Arts Fest Public Site</option>
                <option value="Sports" ${activeWing === 'Sports' ? 'selected' : ''}>⚽ Sports Meet Public Site</option>
                <option value="Both">🌐 Both Arts &amp; Sports Sites</option>
              </select>
            </div>

            <div>
              <label style="display:block;font-size:11px;font-weight:800;margin-bottom:4px;">Category Tag</label>
              <select id="phAgTag" class="ph-ag-sel" style="font-weight:700;">
                ${tags.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}
              </select>
            </div>

            <div>
              <label style="display:block;font-size:11px;font-weight:800;margin-bottom:4px;">Short Caption (Optional)</label>
              <input id="phAgCaption" class="ph-ag-inp" type="text" placeholder="e.g. Stage 1 — Day 2 Highlights" />
            </div>

            <div>
              <label style="display:block;font-size:11px;font-weight:800;margin-bottom:4px;">Choose Photo(s) from Device</label>
              <input id="phAgFile" class="ph-ag-inp" type="file" accept="image/*" multiple style="padding:6px 9px!important;" />
            </div>

            <div>
              <label style="display:block;font-size:11px;font-weight:800;margin-bottom:4px;">OR Paste Image Link</label>
              <input id="phAgUrl" class="ph-ag-inp" type="url" placeholder="https://..." />
            </div>

            <div style="grid-column:1/-1;display:flex;justify-content:flex-end;padding-top:2px;">
              <button id="phAgUploadBtn" type="submit" class="ph-ag-btn primary" style="padding:10px 22px;font-size:13px;">
                📤 Upload to Gallery
              </button>
            </div>
          </form>

          <!-- Filter Bar -->
          <div class="ph-ag-filters">
            <div class="ph-ag-pills">
              <button type="button" class="ph-ag-btn ${filterWing === 'Arts' ? 'active' : ''}" data-ag-wing="Arts">🎨 Arts (${artsCnt})</button>
              <button type="button" class="ph-ag-btn ${filterWing === 'Sports' ? 'active' : ''}" data-ag-wing="Sports">⚽ Sports (${sportsCnt})</button>
              <button type="button" class="ph-ag-btn ${filterWing === 'All' ? 'active' : ''}" data-ag-wing="All">🌐 All (${adminPhotos.length})</button>
            </div>

            ${usedTags.length > 1 ? `
              <div class="ph-ag-pills">
                ${usedTags.map(tg => `
                  <button type="button" class="ph-ag-btn ${filterTag === tg ? 'active' : ''}" data-ag-tag="${esc(tg)}" style="padding:6px 11px;font-size:11.5px;">
                    ${esc(tg)}
                  </button>
                `).join('')}
              </div>
            ` : ''}
          </div>

          <!-- Uploaded Photos Grid -->
          <div class="ph-ag-grid">
            ${visiblePhotos.length === 0
              ? `<div style="grid-column:1/-1;text-align:center;padding:34px 14px;border:1.5px dashed #cbd5e1;border-radius:14px;font-size:13px;opacity:0.75;">
                   📷 No photos found in this filter yet. Select photo(s) above and click <strong>Upload to Gallery</strong>!
                 </div>`
              : visiblePhotos.map((ph, idx) => `
                  <div class="ph-ag-item">
                    <img src="${esc(ph.image_url)}" alt="${esc(ph.title)}" class="ph-ag-thumb" data-ag-prev="${idx}" loading="lazy" />
                    <div class="ph-ag-meta">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                        <span class="ph-ag-badge ${ph.wing === 'Sports' ? 'ph-ag-b-sports' : 'ph-ag-b-arts'}">
                          ${ph.wing === 'Sports' ? '⚽ Sports' : '🎨 Arts'}
                        </span>
                        <span class="ph-ag-badge ph-ag-b-tag">${esc(ph.tag || 'Highlights')}</span>
                      </div>
                      <div style="font-weight:800;font-size:13px;line-height:1.3;">${esc(ph.title || 'Photo')}</div>
                      ${ph.caption ? `<div style="font-size:11.5px;opacity:0.75;">${esc(ph.caption)}</div>` : ''}
                      <div style="font-size:10.5px;opacity:0.6;">${fmtDateTime(ph.created_at)}</div>
                      <button type="button" class="ph-ag-btn danger" data-del-photo="${esc(ph.id)}" style="margin-top:auto;width:100%;">
                        🗑️ Delete Photo
                      </button>
                    </div>
                  </div>
                `).join('')
            }
          </div>
        </div>
      `;

      document.getElementById('phAgRefresh')?.addEventListener('click', loadAdminGallery);

      sec.querySelectorAll('[data-ag-wing]').forEach(b => {
        b.onclick = () => {
          filterWing = b.dataset.agWing;
          filterTag = 'All';
          renderAdminGallerySection();
        };
      });
      sec.querySelectorAll('[data-ag-tag]').forEach(b => {
        b.onclick = () => {
          filterTag = b.dataset.agTag;
          renderAdminGallerySection();
        };
      });
      sec.querySelectorAll('[data-ag-prev]').forEach(img => {
        img.onclick = () => {
          const ph = visiblePhotos[Number(img.dataset.agPrev)];
          if (ph) openAdminPhotoPreview(ph);
        };
      });

      document.getElementById('phAgForm')?.addEventListener('submit', async e => {
        e.preventDefault();
        const title = document.getElementById('phAgTitle').value.trim();
        const targetWing = document.getElementById('phAgTargetWing').value;
        const tag = document.getElementById('phAgTag').value;
        const caption = document.getElementById('phAgCaption').value.trim();
        const files = Array.from(document.getElementById('phAgFile').files || []);
        const urlVal = document.getElementById('phAgUrl').value.trim();
        const btn = document.getElementById('phAgUploadBtn');

        if (!files.length && !urlVal) {
          notify('Please choose photo file(s) or paste an image link.', true);
          return;
        }

        btn.disabled = true;
        btn.textContent = 'Uploading...';

        try {
          const wingsToPublish = targetWing === 'Both' ? ['Arts', 'Sports'] : [targetWing];
          const preparedImages = [];

          if (files.length > 0) {
            for (let i = 0; i < files.length; i++) {
              const dataUrl = await compressGalleryPhoto(files[i]);
              preparedImages.push({
                title: files.length > 1 ? `${title} (${i + 1})` : title,
                image_url: dataUrl
              });
            }
          } else {
            preparedImages.push({ title, image_url: urlVal });
          }

          const rows = [];
          wingsToPublish.forEach(w => {
            preparedImages.forEach(imgObj => {
              rows.push({
                wing: w,
                title: imgObj.title,
                caption,
                tag,
                image_url: imgObj.image_url
              });
            });
          });

          const { error } = await db.from('fest_gallery').insert(rows);
          if (error) throw error;

          if (targetWing !== 'Both') filterWing = targetWing;
          notify(`✅ Uploaded ${preparedImages.length} photo${preparedImages.length > 1 ? 's' : ''} to ${targetWing === 'Both' ? 'Arts & Sports' : targetWing} Gallery!`);
          await loadAdminGallery();
        } catch (err) {
          notify('Gallery upload error: ' + err.message, true);
          btn.disabled = false;
          btn.textContent = '📤 Upload to Gallery';
        }
      });

      sec.querySelectorAll('[data-del-photo]').forEach(btn => {
        btn.onclick = async () => {
          if (!confirm('Delete this photo from the Public Gallery?')) return;
          try {
            const { error } = await db.from('fest_gallery').delete().eq('id', btn.dataset.delPhoto);
            if (error) throw error;
            notify('Photo deleted.');
            await loadAdminGallery();
          } catch (err) {
            notify('Error: ' + err.message, true);
          }
        };
      });
    }

    function mountAdminPowerGalleryShortcut() {
      const bar = document.getElementById('msAdminPowerBar');
      if (!bar || document.getElementById('phPowerGalleryBtn')) return;
      const btn = document.createElement('button');
      btn.id = 'phPowerGalleryBtn';
      btn.type = 'button';
      btn.textContent = '🖼️ Gallery';
      btn.style.cssText = 'padding:7px 13px;border:none;border-radius:10px;background:#0284c7;color:#fff;font-size:12px;font-weight:700;cursor:pointer;';
      btn.onclick = () => openAdminGalleryTab();
      bar.insertBefore(btn, bar.firstChild);
    }

    function bootAdmin() {
      injectAdminGalleryStyles();
      ensureGallerySection();
      ensureGalleryTabButton();
      hookNativeTabSwitching();
      loadAdminGallery();

      setTimeout(() => {
        ensureGallerySection();
        ensureGalleryTabButton();
        hookNativeTabSwitching();
        mountAdminPowerGalleryShortcut();
      }, 400);

      setTimeout(() => {
        ensureGalleryTabButton();
        hookNativeTabSwitching();
        mountAdminPowerGalleryShortcut();
      }, 1000);

      // Automatically hide Gallery tab whenever any other sidebar tab button is clicked
      document.addEventListener('click', e => {
        const clickedBtn = e.target && e.target.closest('button');
        if (!clickedBtn || clickedBtn.id === 'phAdminGalleryTabBtn' || clickedBtn.id === 'phPowerGalleryBtn') return;
        const txt = clickedBtn.textContent || '';
        const oc = clickedBtn.getAttribute('onclick') || '';
        const isOtherTab =
          /\b[1-8]\.\s/.test(txt) ||
          /showTab|switchTab|openTab/i.test(oc) ||
          clickedBtn.getAttribute('data-as-nav-item') === '1';
        if (isOtherTab && galleryTabOpen) {
          closeAdminGalleryTab();
        }
      }, true);

      // Keep the Gallery tab button attached inside the sidebar if DOM updates
      let obsTimer = null;
      const obs = new MutationObserver(() => {
        if (document.getElementById('phAdminGalleryTabBtn')) return;
        clearTimeout(obsTimer);
        obsTimer = setTimeout(() => {
          ensureGallerySection();
          ensureGalleryTabButton();
          hookNativeTabSwitching();
        }, 120);
      });
      if (document.body) obs.observe(document.body, { childList: true, subtree: true });

      if (typeof db !== 'undefined' && db.auth) {
        db.auth.onAuthStateChange((_e, session) => {
          if (session) {
            setTimeout(() => {
              ensureGallerySection();
              ensureGalleryTabButton();
              hookNativeTabSwitching();
              loadAdminGallery();
            }, 350);
          }
        });
      }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootAdmin);
    else bootAdmin();
    return;
  }

  // =========================================================================
  // PART B: PUBLIC PORTAL — MODERN EDGE-TO-EDGE LEFT SIDEBAR HUB
  // =========================================================================
  const NAV_ITEMS = [
    {
      id: 'overview',
      label: 'Overview',
      desc: 'Live Standings',
      tint: 'indigo',
      svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.21 15.89A10 10 0 1 1 8 2.83"/><path d="M22 12A10 10 0 0 0 12 2v10z"/></svg>'
    },
    {
      id: 'feed',
      label: 'Latest Feed',
      desc: 'New Results',
      tint: 'rose',
      svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>'
    },
    {
      id: 'programs',
      label: 'Programs',
      desc: 'All Events',
      tint: 'sky',
      svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="4" rx="1"/><rect x="3" y="10" width="18" height="4" rx="1"/><rect x="3" y="16" width="18" height="4" rx="1"/></svg>'
    },
    {
      id: 'toppers',
      label: 'Toppers',
      desc: 'Champions',
      tint: 'amber',
      svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>'
    },
    {
      id: 'profile',
      label: 'Profile Search',
      desc: 'Student Pass',
      tint: 'violet',
      svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>'
    },
    {
      id: 'gallery',
      label: 'Gallery',
      desc: 'Event Photos',
      tint: 'emerald',
      svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>'
    },
    {
      id: 'schedule',
      label: 'Schedule',
      desc: 'Stage Timings',
      tint: 'teal',
      svg: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/></svg>'
    }
  ];

  const pub = {
    fest: null,
    teams: [],
    categories: [],
    allItems: [],
    wingItems: [],
    participants: [],
    allPublishedResults: [],
    wingPublishedResults: [],
    schedules: [],
    registrations: [],
    adjustments: [],
    gallery: [],
    teamsById: {},
    catsById: {},
    itemsById: {},
    partsById: {},
    resultsByItem: {},
    schedulesByItem: {},
    loaded: false
  };

  const ui = {
    tab: 'overview',
    collapsed: localStorage.getItem('ph_sidebar_collapsed') === '1',
    overviewCatView: false,
    feedSearch: '',
    feedCat: '',
    progSearch: '',
    progCat: '',
    progStage: '',
    progType: '',
    progStatus: '',
    topCat: '',
    topTeam: '',
    profileQuery: '',
    selectedParticipantId: '',
    galleryTag: 'All',
    schedStatus: 'all',
    schedSearch: ''
  };

  function injectPublicStyles() {
    if (document.getElementById('phPublicStyles')) return;
    const st = document.createElement('style');
    st.id = 'phPublicStyles';
    st.textContent = `
      #phAppRoot {
        width: 100%;
        max-width: 100%;
        margin: 0;
        padding: 0;
        font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      }
      .ph-shell {
        display: flex;
        align-items: stretch;
        width: 100%;
        min-height: calc(100vh - 140px);
      }

      .ph-sidebar {
        width: 268px;
        flex-shrink: 0;
        margin: 0;
        border-radius: 0;
        background: linear-gradient(180deg, rgba(255, 255, 255, 0.96) 0%, rgba(248, 250, 252, 0.98) 100%);
        border-right: 1px solid rgba(203, 213, 225, 0.75);
        box-shadow: 6px 0 28px -14px rgba(15, 23, 42, 0.08);
        transition: width 0.22s cubic-bezier(0.4, 0, 0.2, 1);
        position: relative;
        z-index: 25;
      }
      body.fest-dark .ph-sidebar {
        background: linear-gradient(180deg, rgba(15, 23, 42, 0.97) 0%, rgba(2, 6, 23, 0.99) 100%);
        border-right: 1px solid rgba(51, 65, 85, 0.72);
        box-shadow: 8px 0 32px -12px rgba(0, 0, 0, 0.55);
      }
      .ph-sidebar.collapsed {
        width: 80px;
      }
      .ph-sidebar-inner {
        position: sticky;
        top: 56px;
        max-height: calc(100vh - 60px);
        overflow-y: auto;
        padding: 18px 13px 26px;
        display: flex;
        flex-direction: column;
        gap: 14px;
        scrollbar-width: thin;
      }

      .ph-sb-hero {
        position: relative;
        padding: 13px 13px 12px;
        border-radius: 16px;
        background: linear-gradient(135deg, rgba(79, 70, 229, 0.09) 0%, rgba(124, 58, 237, 0.05) 100%);
        border: 1px solid rgba(99, 102, 241, 0.22);
      }
      body[data-fest-wing="Sports"] .ph-sb-hero {
        background: linear-gradient(135deg, rgba(5, 150, 105, 0.10) 0%, rgba(13, 148, 136, 0.05) 100%);
        border-color: rgba(16, 185, 129, 0.25);
      }
      body.fest-dark .ph-sb-hero {
        background: linear-gradient(135deg, rgba(79, 70, 229, 0.22) 0%, rgba(15, 23, 42, 0.6) 100%);
        border-color: rgba(129, 140, 248, 0.28);
      }
      body.fest-dark[data-fest-wing="Sports"] .ph-sb-hero {
        background: linear-gradient(135deg, rgba(5, 150, 105, 0.22) 0%, rgba(15, 23, 42, 0.6) 100%);
        border-color: rgba(52, 211, 153, 0.28);
      }
      .ph-sb-top-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .ph-live-tag {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 10.5px;
        font-weight: 900;
        letter-spacing: 0.07em;
        text-transform: uppercase;
        color: #059669;
      }
      body.fest-dark .ph-live-tag { color: #34d399; }
      .ph-live-dot {
        width: 7px;
        height: 7px;
        border-radius: 999px;
        background: #10b981;
        box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.25);
        animation: phPulseDot 1.6s infinite;
      }
      @keyframes phPulseDot {
        0%, 100% { transform: scale(1); opacity: 1; }
        50% { transform: scale(1.25); opacity: 0.6; }
      }

      html body button.ph-collapse-btn[type="button"] {
        width: 28px;
        height: 28px;
        border-radius: 9px;
        border: 1px solid rgba(148, 163, 184, 0.35);
        background-color: rgba(255, 255, 255, 0.9) !important;
        color: #334155 !important;
        -webkit-text-fill-color: #334155 !important;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 12px;
        font-weight: 900;
        cursor: pointer;
        flex-shrink: 0;
        transition: all 0.15s ease;
      }
      body.fest-dark button.ph-collapse-btn[type="button"] {
        background-color: rgba(30, 41, 59, 0.9) !important;
        color: #e2e8f0 !important;
        -webkit-text-fill-color: #e2e8f0 !important;
        border-color: rgba(148, 163, 184, 0.25);
      }
      html body button.ph-collapse-btn[type="button"]:hover {
        border-color: #4f46e5;
        transform: scale(1.06);
      }

      .ph-sb-wing-title {
        font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
        font-size: 15px;
        font-weight: 900;
        margin-top: 6px;
        color: #0f172a;
      }
      body.fest-dark .ph-sb-wing-title { color: #f8fafc; }
      .ph-sb-mini-prog { margin-top: 9px; }
      .ph-sb-mini-row {
        display: flex;
        justify-content: space-between;
        font-size: 10.5px;
        font-weight: 700;
        color: #475569;
        margin-bottom: 4px;
      }
      body.fest-dark .ph-sb-mini-row { color: #94a3b8; }
      .ph-sb-mini-track {
        height: 6px;
        border-radius: 999px;
        background: rgba(148, 163, 184, 0.24);
        overflow: hidden;
      }
      .ph-sb-mini-fill {
        height: 100%;
        border-radius: 999px;
        background: linear-gradient(90deg, #4f46e5, #8b5cf6);
        transition: width 0.4s ease;
      }
      body[data-fest-wing="Sports"] .ph-sb-mini-fill {
        background: linear-gradient(90deg, #059669, #14b8a6);
      }

      .ph-sb-section-lbl {
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.09em;
        text-transform: uppercase;
        color: #64748b;
        padding: 0 8px;
        margin-bottom: -6px;
      }

      .ph-nav-list {
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      html body button.ph-nav-btn[type="button"] {
        width: 100%;
        border: 1px solid transparent !important;
        background-color: transparent !important;
        color: #1e293b !important;
        -webkit-text-fill-color: #1e293b !important;
        display: flex;
        align-items: center;
        gap: 11px;
        padding: 8px 10px;
        border-radius: 14px;
        font-size: 13.5px;
        font-weight: 700;
        cursor: pointer;
        text-align: left;
        white-space: nowrap;
        position: relative;
        transition: all 0.18s cubic-bezier(0.4, 0, 0.2, 1);
      }
      body.fest-dark button.ph-nav-btn[type="button"] {
        color: #cbd5e1 !important;
        -webkit-text-fill-color: #cbd5e1 !important;
      }
      html body button.ph-nav-btn[type="button"]:hover {
        background-color: rgba(79, 70, 229, 0.07) !important;
        border-color: rgba(99, 102, 241, 0.16) !important;
        transform: translateX(3px);
      }
      body[data-fest-wing="Sports"] button.ph-nav-btn[type="button"]:hover {
        background-color: rgba(5, 150, 105, 0.08) !important;
        border-color: rgba(16, 185, 129, 0.18) !important;
      }
      body.fest-dark button.ph-nav-btn[type="button"]:hover {
        background-color: rgba(255, 255, 255, 0.06) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }

      html body button.ph-nav-btn.active[type="button"] {
        background-color: #4f46e5 !important;
        background-image: linear-gradient(135deg, #4f46e5 0%, #6d28d9 60%, #7c3aed 100%) !important;
        border-color: rgba(255, 255, 255, 0.15) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
        box-shadow: 0 10px 22px -8px rgba(79, 70, 229, 0.58) !important;
        transform: translateX(2px);
      }
      html body[data-fest-wing="Sports"] button.ph-nav-btn.active[type="button"] {
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669 0%, #0d9488 60%, #0284c7 100%) !important;
        box-shadow: 0 10px 22px -8px rgba(5, 150, 105, 0.55) !important;
      }

      .ph-nav-ico {
        width: 34px;
        height: 34px;
        border-radius: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        transition: all 0.18s ease;
      }
      .ph-t-indigo  { background: #eef2ff; color: #4f46e5; }
      .ph-t-rose    { background: #fff1f2; color: #e11d48; }
      .ph-t-sky     { background: #f0f9ff; color: #0284c7; }
      .ph-t-amber   { background: #fffbeb; color: #d97706; }
      .ph-t-violet  { background: #f5f3ff; color: #7c3aed; }
      .ph-t-emerald { background: #ecfdf5; color: #059669; }
      .ph-t-teal    { background: #f0fdfa; color: #0d9488; }

      body.fest-dark .ph-t-indigo  { background: rgba(79, 70, 229, 0.22); color: #a5b4fc; }
      body.fest-dark .ph-t-rose    { background: rgba(225, 29, 72, 0.22); color: #fda4af; }
      body.fest-dark .ph-t-sky     { background: rgba(2, 132, 199, 0.22); color: #7dd3fc; }
      body.fest-dark .ph-t-amber   { background: rgba(217, 119, 6, 0.22); color: #fcd34d; }
      body.fest-dark .ph-t-violet  { background: rgba(124, 58, 237, 0.22); color: #d8b4fe; }
      body.fest-dark .ph-t-emerald { background: rgba(5, 150, 105, 0.22); color: #6ee7b7; }
      body.fest-dark .ph-t-teal    { background: rgba(13, 148, 136, 0.22); color: #5eead4; }

      .ph-nav-btn.active .ph-nav-ico {
        background: rgba(255, 255, 255, 0.20) !important;
        color: #ffffff !important;
      }

      .ph-nav-text {
        display: flex;
        flex-direction: column;
        min-width: 0;
        line-height: 1.2;
      }
      .ph-nav-lbl { font-size: 13.5px; font-weight: 800; }
      .ph-nav-desc { font-size: 10.5px; font-weight: 600; opacity: 0.62; margin-top: 1px; }
      .ph-nav-btn.active .ph-nav-desc {
        opacity: 0.86;
        color: #e0e7ff !important;
        -webkit-text-fill-color: #e0e7ff !important;
      }

      .ph-nav-count {
        margin-left: auto;
        font-size: 11px;
        font-weight: 800;
        padding: 2px 8px;
        border-radius: 999px;
        background: rgba(148, 163, 184, 0.16);
        color: #334155 !important;
        -webkit-text-fill-color: #334155 !important;
      }
      body.fest-dark .ph-nav-count {
        background: rgba(255, 255, 255, 0.10);
        color: #cbd5e1 !important;
        -webkit-text-fill-color: #cbd5e1 !important;
      }
      .ph-nav-btn.active .ph-nav-count {
        background: rgba(255, 255, 255, 0.22) !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }

      .ph-sb-footer {
        margin-top: 4px;
        padding-top: 12px;
        border-top: 1px dashed rgba(148, 163, 184, 0.35);
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      .ph-sb-cert-link {
        text-decoration: none;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 7px;
        padding: 9px 12px;
        border-radius: 12px;
        font-size: 12px;
        font-weight: 800;
        background: linear-gradient(135deg, #fef3c7, #fde68a);
        color: #78350f !important;
        -webkit-text-fill-color: #78350f !important;
        border: 1px solid #fcd34d;
        transition: transform 0.15s ease;
      }
      .ph-sb-cert-link:hover { transform: translateY(-1px); }
      html body button.ph-sb-sync-btn[type="button"] {
        width: 100%;
        padding: 8px 10px;
        border-radius: 11px;
        border: 1px solid rgba(148, 163, 184, 0.35);
        background-color: rgba(241, 245, 249, 0.85) !important;
        color: #1e293b !important;
        -webkit-text-fill-color: #1e293b !important;
        font-size: 11.5px;
        font-weight: 800;
        cursor: pointer;
      }
      body.fest-dark button.ph-sb-sync-btn[type="button"] {
        background-color: rgba(30, 41, 59, 0.85) !important;
        color: #e2e8f0 !important;
        -webkit-text-fill-color: #e2e8f0 !important;
      }

      .ph-sidebar.collapsed .ph-sb-wing-title,
      .ph-sidebar.collapsed .ph-sb-mini-prog,
      .ph-sidebar.collapsed .ph-live-tag,
      .ph-sidebar.collapsed .ph-sb-section-lbl,
      .ph-sidebar.collapsed .ph-nav-text,
      .ph-sidebar.collapsed .ph-nav-count,
      .ph-sidebar.collapsed .ph-sb-footer-txt {
        display: none !important;
      }
      .ph-sidebar.collapsed .ph-sb-hero {
        padding: 10px 6px;
        display: flex;
        justify-content: center;
      }
      .ph-sidebar.collapsed .ph-nav-btn {
        justify-content: center !important;
        padding: 8px !important;
      }
      .ph-sidebar.collapsed .ph-sb-cert-link { padding: 9px 6px; }

      @media (max-width: 920px) {
        .ph-shell { flex-direction: column; }
        .ph-sidebar, .ph-sidebar.collapsed {
          width: 100% !important;
          border-right: none;
          border-bottom: 1px solid rgba(203, 213, 225, 0.75);
          position: sticky;
          top: 50px;
          z-index: 45;
          box-shadow: 0 8px 20px -12px rgba(15, 23, 42, 0.14);
        }
        body.fest-dark .ph-sidebar { border-bottom-color: rgba(51, 65, 85, 0.75); }
        .ph-sidebar-inner {
          position: static;
          max-height: none;
          padding: 9px 10px;
          gap: 0;
        }
        .ph-sb-hero, .ph-sb-section-lbl, .ph-sb-footer { display: none !important; }
        .ph-nav-list {
          flex-direction: row;
          overflow-x: auto;
          gap: 6px;
          scrollbar-width: none;
        }
        .ph-nav-list::-webkit-scrollbar { display: none; }
        html body button.ph-nav-btn[type="button"] {
          width: auto !important;
          padding: 6px 12px 6px 7px !important;
          border-radius: 999px !important;
          gap: 7px !important;
          transform: none !important;
          background-color: rgba(241, 245, 249, 0.9) !important;
        }
        body.fest-dark button.ph-nav-btn[type="button"] {
          background-color: rgba(30, 41, 59, 0.85) !important;
        }
        .ph-nav-ico { width: 26px; height: 26px; border-radius: 999px; }
        .ph-nav-ico svg { width: 14px; height: 14px; }
        .ph-nav-desc, .ph-nav-count { display: none !important; }
        .ph-nav-lbl { font-size: 12.5px; }
      }

      .ph-main {
        flex: 1;
        min-width: 0;
        padding: 22px 26px 40px;
      }
      @media (max-width: 920px) {
        .ph-main { padding: 14px 12px 36px; }
      }
      .ph-main-inner { max-width: 1180px; margin: 0 auto; }

      .ph-card {
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 20px;
        padding: 20px;
        margin-bottom: 16px;
        box-shadow: 0 10px 28px -14px rgba(15, 23, 42, 0.08);
      }
      body.fest-dark .ph-card {
        background: #0f172a;
        border-color: #1e293b;
        color: #f8fafc;
      }
      .ph-h2 {
        margin: 0;
        font-family: 'Outfit', 'Plus Jakarta Sans', sans-serif;
        font-size: 20px;
        font-weight: 900;
      }
      .ph-sub { margin: 3px 0 0; font-size: 12.5px; opacity: 0.72; font-weight: 500; }

      .ph-kpi-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 12px;
        margin-bottom: 16px;
      }
      @media (max-width: 780px) { .ph-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      .ph-kpi {
        border-radius: 17px;
        padding: 15px 16px;
        border: 1px solid #e2e8f0;
        background: #ffffff;
        box-shadow: 0 6px 18px -10px rgba(15, 23, 42, 0.08);
      }
      body.fest-dark .ph-kpi { background: #0f172a; border-color: #1e293b; }
      .ph-kpi-lbl { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; opacity: 0.68; }
      .ph-kpi-val { font-family: 'Outfit', sans-serif; font-size: 26px; font-weight: 900; margin-top: 4px; line-height: 1.1; }
      .ph-kpi-hint { font-size: 11px; font-weight: 600; opacity: 0.72; margin-top: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

      .ph-team-row {
        padding: 14px 16px;
        border-radius: 15px;
        border: 1.5px solid #e2e8f0;
        background: #f8fafc;
        margin-bottom: 10px;
      }
      .ph-team-row.first {
        background: linear-gradient(135deg, #fffbeb 0%, #ffffff 100%);
        border-color: #fcd34d;
      }
      body.fest-dark .ph-team-row { background: rgba(30, 41, 59, 0.55); border-color: #334155; }
      body.fest-dark .ph-team-row.first { background: rgba(120, 53, 15, 0.25); border-color: rgba(251, 191, 36, 0.5); }

      .ph-bar-bg { height: 8px; border-radius: 999px; background: rgba(148, 163, 184, 0.22); overflow: hidden; margin-top: 9px; }
      .ph-bar-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #4f46e5, #7c3aed); transition: width 0.4s ease; }
      body[data-fest-wing="Sports"] .ph-bar-fill { background: linear-gradient(90deg, #059669, #10b981); }

      .ph-filters {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin: 14px 0;
        align-items: center;
      }
      .ph-inp, .ph-sel {
        border: 1.5px solid #cbd5e1 !important;
        border-radius: 11px !important;
        padding: 8px 12px !important;
        font-size: 13px !important;
        background: #ffffff !important;
        color: #0f172a !important;
        outline: none;
      }
      body.fest-dark .ph-inp, body.fest-dark .ph-sel {
        background: #1e293b !important;
        border-color: #475569 !important;
        color: #f8fafc !important;
      }

      .ph-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 9px;
        border-radius: 999px;
        font-size: 11px;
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

      html body button.ph-pill[type="button"] {
        border: 1px solid #cbd5e1;
        background-color: #ffffff !important;
        color: #1e293b !important;
        -webkit-text-fill-color: #1e293b !important;
        padding: 6px 13px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      body.fest-dark button.ph-pill[type="button"] {
        background-color: #1e293b !important;
        border-color: #334155 !important;
        color: #e2e8f0 !important;
        -webkit-text-fill-color: #e2e8f0 !important;
      }
      html body button.ph-pill.active[type="button"] {
        background-color: #4f46e5 !important;
        background-image: linear-gradient(135deg, #4f46e5, #7c3aed) !important;
        border-color: transparent !important;
        color: #ffffff !important;
        -webkit-text-fill-color: #ffffff !important;
      }
      html body[data-fest-wing="Sports"] button.ph-pill.active[type="button"] {
        background-color: #059669 !important;
        background-image: linear-gradient(135deg, #059669, #0d9488) !important;
      }

      .ph-feed-card {
        border: 1.5px solid #e2e8f0;
        border-radius: 16px;
        padding: 16px;
        margin-bottom: 12px;
        background: #ffffff;
      }
      body.fest-dark .ph-feed-card { background: #0f172a; border-color: #1e293b; }

      .ph-winner-line {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 8px 11px;
        border-radius: 11px;
        background: #f8fafc;
        margin-top: 7px;
        font-size: 12.5px;
      }
      body.fest-dark .ph-winner-line { background: rgba(30, 41, 59, 0.65); }

      .ph-prog-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
        gap: 12px;
      }
      .ph-prog-card {
        border: 1.5px solid #e2e8f0;
        border-radius: 15px;
        padding: 14px;
        background: #ffffff;
        display: flex;
        flex-direction: column;
        gap: 8px;
        transition: all 0.15s ease;
      }
      .ph-prog-card.clickable { cursor: pointer; }
      .ph-prog-card.clickable:hover { border-color: #4f46e5; transform: translateY(-2px); }
      body.fest-dark .ph-prog-card { background: #0f172a; border-color: #1e293b; }

      .ph-gallery-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
        gap: 14px;
      }
      .ph-photo-card {
        border-radius: 16px;
        overflow: hidden;
        border: 1px solid #e2e8f0;
        background: #ffffff;
        cursor: pointer;
        transition: transform 0.18s ease, box-shadow 0.18s ease;
      }
      .ph-photo-card:hover { transform: translateY(-3px); box-shadow: 0 14px 28px -12px rgba(15, 23, 42, 0.22); }
      body.fest-dark .ph-photo-card { background: #0f172a; border-color: #1e293b; }
      .ph-photo-img { width: 100%; height: 180px; object-fit: cover; display: block; background: #0f172a; }

      .ph-lightbox {
        position: fixed;
        inset: 0;
        z-index: 10100;
        background: rgba(2, 6, 23, 0.90);
        backdrop-filter: blur(8px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 18px;
      }
      .ph-lightbox-box {
        max-width: 900px;
        width: 100%;
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid rgba(255, 255, 255, 0.14);
        border-radius: 20px;
        overflow: hidden;
      }
      .ph-table-wrap { width: 100%; overflow-x: auto; border: 1px solid #e2e8f0; border-radius: 14px; }
      body.fest-dark .ph-table-wrap { border-color: #1e293b; }
      .ph-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
      .ph-table th {
        background: #f1f5f9; padding: 10px 11px; text-align: left;
        font-size: 11px; font-weight: 800; text-transform: uppercase;
        border-bottom: 1.5px solid #e2e8f0; white-space: nowrap;
      }
      .ph-table td { padding: 9px 11px; border-bottom: 1px solid #f1f5f9; }
      body.fest-dark .ph-table th { background: #1e293b; border-color: #334155; }
      body.fest-dark .ph-table td { border-color: rgba(51, 65, 85, 0.5); }
    `;
    document.head.appendChild(st);
  }

  async function loadPublicData() {
    const [festArr, teams, cats, allItems, parts, allResults, scheds, regs, adjs, gallery] = await Promise.all([
      restGet('fest_settings?select=*&limit=1'),
      restGet('teams?select=*&order=name.asc'),
      restGet('categories?select=*&order=name.asc'),
      restGet('items?select=*&wing=in.(Arts,Sports)&order=name.asc'),
      restGet('participants?select=*&order=chest_no.asc'),
      restGet('results?select=*&wing=in.(Arts,Sports)'),
      restGet(`stage_schedules?select=*&wing=eq.${activeWing}`),
      restGet('registrations?select=id,item_id,participant_id,team_id,wing&wing=in.(Arts,Sports)'),
      restGet(`point_adjustments?select=*&wing=eq.${activeWing}`),
      restGet(`fest_gallery?select=*&wing=eq.${activeWing}&order=created_at.desc`)
    ]);

    pub.fest = (Array.isArray(festArr) && festArr[0]) || null;
    pub.teams = Array.isArray(teams) ? teams : [];
    pub.categories = Array.isArray(cats) ? cats : [];
    pub.allItems = Array.isArray(allItems) ? allItems : [];
    pub.wingItems = pub.allItems.filter(it => (it.wing || 'Arts') === activeWing);
    pub.participants = Array.isArray(parts) ? parts : [];
    pub.schedules = Array.isArray(scheds) ? scheds : [];
    pub.registrations = Array.isArray(regs) ? regs : [];
    pub.adjustments = Array.isArray(adjs) ? adjs : [];
    pub.gallery = Array.isArray(gallery) ? gallery : [];

    pub.teamsById = {};
    pub.teams.forEach(t => { pub.teamsById[String(t.id)] = t; });
    pub.catsById = {};
    pub.categories.forEach(c => { pub.catsById[String(c.id)] = c; });
    pub.itemsById = {};
    pub.allItems.forEach(it => { pub.itemsById[String(it.id)] = it; });
    pub.partsById = {};
    pub.participants.forEach(p => { pub.partsById[String(p.id)] = p; });

    const rawRes = Array.isArray(allResults) ? allResults : [];
    pub.allPublishedResults = rawRes.filter(r => isItemPublished(pub.itemsById[String(r.item_id)]));
    pub.wingPublishedResults = pub.allPublishedResults.filter(r => {
      const it = pub.itemsById[String(r.item_id)];
      return (r.wing || (it && it.wing) || 'Arts') === activeWing;
    });

    pub.resultsByItem = {};
    pub.wingPublishedResults.forEach(r => {
      const k = String(r.item_id || '');
      if (!pub.resultsByItem[k]) pub.resultsByItem[k] = [];
      pub.resultsByItem[k].push(r);
    });

    pub.schedulesByItem = {};
    pub.schedules.forEach(s => {
      const k = String(s.item_id || '');
      if (!pub.schedulesByItem[k]) pub.schedulesByItem[k] = [];
      pub.schedulesByItem[k].push(s);
    });

    pub.loaded = true;
    renderPublicHub();
  }

  function computeTeamStandings() {
    const map = {};
    pub.teams.forEach(t => {
      const byCat = {};
      pub.categories.forEach(c => { byCat[String(c.id)] = 0; });
      map[String(t.id)] = {
        team: t, points: 0, adj: 0, first: 0, second: 0, third: 0, byCat
      };
    });

    pub.wingPublishedResults.forEach(r => {
      const it = pub.itemsById[String(r.item_id)];
      const part = pub.partsById[String(r.participant_id)];
      const tid = String(r.team_id || (part && part.team_id) || '');
      if (!tid || !map[tid]) return;
      const pts = Number(r.points) || 0;
      map[tid].points += pts;
      const cid = String((it && it.category_id) || (part && part.category_id) || '');
      if (cid && cid in map[tid].byCat) map[tid].byCat[cid] += pts;
      const pos = String(r.position || '').toLowerCase();
      if (pos.startsWith('1')) map[tid].first++;
      else if (pos.startsWith('2')) map[tid].second++;
      else if (pos.startsWith('3')) map[tid].third++;
    });

    pub.adjustments.forEach(a => {
      if (a.target_type !== 'team') return;
      const tid = String(a.team_id || '');
      if (!tid || !map[tid]) return;
      const pts = Number(a.points) || 0;
      map[tid].points += pts;
      map[tid].adj += pts;
      const cid = String(a.category_id || '');
      if (cid && cid in map[tid].byCat) map[tid].byCat[cid] += pts;
    });

    const list = Object.values(map).sort((a, b) =>
      b.points - a.points || b.first - a.first || String(a.team.name).localeCompare(String(b.team.name))
    );
    list.forEach((row, idx) => {
      row.rank = (idx > 0 && row.points === list[idx - 1].points) ? list[idx - 1].rank : idx + 1;
    });
    return list;
  }

  function computeIndividualToppers() {
    const map = {};
    pub.wingPublishedResults.forEach(r => {
      const it = pub.itemsById[String(r.item_id)];
      if (!isStrictIndividual(it, pub.catsById)) return;
      const pid = String(r.participant_id || '');
      const p = pub.partsById[pid];
      if (!p) return;
      if (!map[pid]) {
        map[pid] = {
          participant: p,
          team: pub.teamsById[String(p.team_id)] || null,
          cat: pub.catsById[String(p.category_id)] || null,
          points: 0,
          wins: 0,
          firsts: 0
        };
      }
      map[pid].points += Number(r.points) || 0;
      map[pid].wins++;
      if (String(r.position || '').startsWith('1')) map[pid].firsts++;
    });

    pub.adjustments.forEach(a => {
      if (a.target_type !== 'participant') return;
      const pid = String(a.participant_id || '');
      const p = pub.partsById[pid];
      if (!p) return;
      if (!map[pid]) {
        map[pid] = {
          participant: p,
          team: pub.teamsById[String(p.team_id)] || null,
          cat: pub.catsById[String(p.category_id)] || null,
          points: 0, wins: 0, firsts: 0
        };
      }
      map[pid].points += Number(a.points) || 0;
    });

    const list = Object.values(map)
      .filter(x => x.points > 0)
      .sort((a, b) => b.points - a.points || b.firsts - a.firsts || b.wins - a.wins || String(a.participant.name).localeCompare(String(b.participant.name)));

    list.forEach((r, idx) => {
      r.overallRank = (idx > 0 && r.points === list[idx - 1].points) ? list[idx - 1].overallRank : idx + 1;
    });

    const byCat = {};
    list.forEach(r => {
      const cid = String(r.participant.category_id || 'none');
      if (!byCat[cid]) byCat[cid] = [];
      byCat[cid].push(r);
    });
    Object.values(byCat).forEach(arr => {
      arr.forEach((r, idx) => {
        r.catRank = (idx > 0 && r.points === arr[idx - 1].points) ? arr[idx - 1].catRank : idx + 1;
      });
    });

    return { list, byCat };
  }

  function getPublishedItemsChronological() {
    return pub.wingItems
      .filter(it => isItemPublished(it))
      .sort((a, b) => {
        const ta = new Date(a.published_at || a.updated_at || a.created_at || 0).getTime();
        const tb = new Date(b.published_at || b.updated_at || b.created_at || 0).getTime();
        return tb - ta;
      });
  }

  function sortWinners(rows) {
    const posNum = r => {
      const m = String(r.position || '').match(/\d+/);
      return m ? parseInt(m[0], 10) : 99;
    };
    return [...rows].sort((a, b) => posNum(a) - posNum(b) || (Number(b.points) || 0) - (Number(a.points) || 0));
  }

  function renderOverview() {
    const standings = computeTeamStandings();
    const pubItems = getPublishedItemsChronological();
    const totalItems = pub.wingItems.length;
    const pubPct = totalItems > 0 ? Math.round((pubItems.length / totalItems) * 100) : 0;
    const leader = standings[0] || null;
    const maxPts = Math.max(1, ...standings.map(s => s.points));
    const medals = ['🥇', '🥈', '🥉'];

    return `
      <div class="ph-kpi-grid">
        <div class="ph-kpi">
          <div class="ph-kpi-lbl">Published Programs</div>
          <div class="ph-kpi-val" style="color:${isSports ? '#059669' : '#4f46e5'};">${pubItems.length} <span style="font-size:14px;opacity:0.55;">/ ${totalItems}</span></div>
          <div class="ph-kpi-hint">${pubPct}% results declared</div>
        </div>
        <div class="ph-kpi">
          <div class="ph-kpi-lbl">Leading Team</div>
          <div class="ph-kpi-val" style="font-size:20px;color:#d97706;">${leader && leader.points > 0 ? esc(leader.team.name) : '—'}</div>
          <div class="ph-kpi-hint">${leader && leader.points > 0 ? `${fmtNum(leader.points)} Points` : 'Awaiting published results'}</div>
        </div>
        <div class="ph-kpi">
          <div class="ph-kpi-lbl">Participating Teams</div>
          <div class="ph-kpi-val">${pub.teams.length}</div>
          <div class="ph-kpi-hint">${pub.categories.length} Categories active</div>
        </div>
        <div class="ph-kpi">
          <div class="ph-kpi-lbl">Total Participants</div>
          <div class="ph-kpi-val">${pub.participants.length}</div>
          <div class="ph-kpi-hint">Official ${activeWing} Live Portal</div>
        </div>
      </div>

      <div class="ph-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;">
          <div>
            <h2 class="ph-h2">🏆 ${wingIcon} ${activeWing} Team Standings</h2>
            <p class="ph-sub">Official Published (P) results only • Updated live</p>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="ph-pill ${!ui.overviewCatView ? 'active' : ''}" data-ov-view="standings">Overall Board</button>
            <button type="button" class="ph-pill ${ui.overviewCatView ? 'active' : ''}" data-ov-view="category">Category Breakdown</button>
          </div>
        </div>

        <div style="margin-bottom:16px;">
          <div style="display:flex;justify-content:space-between;font-size:11.5px;font-weight:700;opacity:0.8;margin-bottom:5px;">
            <span>Publishing Progress</span>
            <span>${pubItems.length} of ${totalItems} programs published (${pubPct}%)</span>
          </div>
          <div class="ph-bar-bg" style="height:9px;margin-top:0;">
            <div class="ph-bar-fill" style="width:${pubPct}%;"></div>
          </div>
        </div>

        ${!ui.overviewCatView
          ? (standings.length === 0
              ? `<div style="text-align:center;padding:24px;opacity:0.7;">No teams configured yet.</div>`
              : standings.map(s => {
                  const pct = Math.max(3, Math.round((Math.max(0, s.points) / maxPts) * 100));
                  return `
                    <div class="ph-team-row ${s.rank === 1 && s.points > 0 ? 'first' : ''}">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
                        <div style="display:flex;align-items:center;gap:12px;min-width:0;">
                          <div style="width:40px;height:40px;border-radius:12px;background:rgba(79,70,229,0.12);display:flex;align-items:center;justify-content:center;font-weight:900;font-size:17px;flex-shrink:0;">
                            ${medals[s.rank - 1] || ('#' + s.rank)}
                          </div>
                          <div style="min-width:0;">
                            <div style="font-weight:900;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                              ${esc(s.team.name)}
                              ${s.team.code ? `<span class="ph-badge ph-b-slate" style="margin-left:6px;">${esc(s.team.code)}</span>` : ''}
                            </div>
                            <div style="font-size:11.5px;opacity:0.75;margin-top:2px;">
                              🥇 ${s.first} &nbsp;•&nbsp; 🥈 ${s.second} &nbsp;•&nbsp; 🥉 ${s.third}
                              ${s.adj !== 0 ? ` &nbsp;•&nbsp; Adj: ${s.adj > 0 ? '+' : ''}${fmtNum(s.adj)}` : ''}
                            </div>
                          </div>
                        </div>
                        <div style="text-align:right;flex-shrink:0;">
                          <div style="font-family:'Outfit',sans-serif;font-size:28px;font-weight:900;line-height:1;color:${isSports ? '#059669' : '#4f46e5'};">${fmtNum(s.points)}</div>
                          <div style="font-size:10px;font-weight:800;opacity:0.65;text-transform:uppercase;">Points</div>
                        </div>
                      </div>
                      <div class="ph-bar-bg"><div class="ph-bar-fill" style="width:${pct}%;"></div></div>
                    </div>
                  `;
                }).join(''))
          : `<div class="ph-table-wrap">
               <table class="ph-table">
                 <thead>
                   <tr>
                     <th>Rank</th>
                     <th>Team</th>
                     ${pub.categories.map(c => `<th style="text-align:center;">${esc(c.code || c.name)}</th>`).join('')}
                     <th style="text-align:center;">Total</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${standings.map(s => `
                     <tr>
                       <td style="font-weight:900;">${medals[s.rank - 1] || ('#' + s.rank)}</td>
                       <td style="font-weight:800;">${esc(s.team.name)}</td>
                       ${pub.categories.map(c => `<td style="text-align:center;font-weight:700;">${fmtNum(s.byCat[String(c.id)] || 0)}</td>`).join('')}
                       <td style="text-align:center;font-weight:900;color:${isSports ? '#059669' : '#4f46e5'};">${fmtNum(s.points)}</td>
                     </tr>
                   `).join('')}
                 </tbody>
               </table>
             </div>`
        }
      </div>

      ${pubItems.length > 0 ? `
        <div class="ph-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
            <div>
              <h3 style="margin:0;font-size:16px;font-weight:900;">⚡ Recently Published Results</h3>
              <p class="ph-sub">Latest official declarations</p>
            </div>
            <button type="button" class="ph-pill active" data-goto-tab="feed">View Latest Feed →</button>
          </div>
          ${pubItems.slice(0, 3).map(it => renderPublishedItemCard(it)).join('')}
        </div>
      ` : ''}
    `;
  }

  function renderPublishedItemCard(item) {
    const cat = pub.catsById[String(item.category_id)];
    const winners = sortWinners(pub.resultsByItem[String(item.id)] || []);
    const pubTime = fmtDateTime(item.published_at || item.updated_at);
    const medals = { '1': '🥇', '2': '🥈', '3': '🥉' };

    return `
      <div class="ph-feed-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:8px;">
          <div>
            <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin-bottom:5px;">
              ${item.item_code ? `<span class="ph-badge ph-b-blue">${esc(item.item_code)}</span>` : ''}
              ${cat ? `<span class="ph-badge ph-b-slate">${esc(cat.name)}</span>` : ''}
              <span class="ph-badge ph-b-purple">${esc(getItemType(item))}</span>
              ${!isSports ? `<span class="ph-badge ph-b-amber">${item.stage_type === 'Non-Stage' ? '✍️ Non-Stage' : '🎭 Stage'}</span>` : ''}
            </div>
            <div style="font-size:16px;font-weight:900;">${esc(item.name)}</div>
          </div>
          <div style="text-align:right;">
            <span class="ph-badge ph-b-green">🚀 Published</span>
            ${pubTime ? `<div style="font-size:10.5px;opacity:0.65;margin-top:4px;">🕒 ${esc(pubTime)}</div>` : ''}
          </div>
        </div>

        ${winners.length === 0
          ? `<div style="font-size:12px;opacity:0.65;margin-top:8px;">Result declared.</div>`
          : winners.map(r => {
              const part = pub.partsById[String(r.participant_id)];
              const team = pub.teamsById[String(r.team_id || (part && part.team_id))];
              const posKey = String(r.position || '').charAt(0);
              const badge = medals[posKey] || '🏅';
              return `
                <div class="ph-winner-line" ${part ? `style="cursor:pointer;" data-open-part="${esc(part.id)}"` : ''}>
                  <div style="display:flex;align-items:center;gap:9px;min-width:0;">
                    <span style="font-size:16px;">${badge}</span>
                    <div style="min-width:0;">
                      <div style="font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                        ${part ? esc(part.name) : esc(team ? team.name : 'Team Winner')}
                        ${part ? `<span style="opacity:0.65;font-size:11px;font-weight:700;"> (#${esc(getStudentCode(part))})</span>` : ''}
                      </div>
                      <div style="font-size:11px;opacity:0.72;">${esc(team ? team.name : '')}</div>
                    </div>
                  </div>
                  <div style="text-align:right;flex-shrink:0;">
                    <span class="ph-badge ph-b-blue">${esc(r.position || '')}${r.grade && r.grade !== 'None' ? ' • ' + esc(r.grade) : ''}</span>
                    <span class="ph-badge ph-b-green" style="margin-left:4px;">+${fmtNum(r.points)} pts</span>
                  </div>
                </div>
              `;
            }).join('')
        }
      </div>
    `;
  }

  function renderLatestFeed() {
    const pubItems = getPublishedItemsChronological();
    const q = ui.feedSearch.trim().toLowerCase();
    const filtered = pubItems.filter(it => {
      if (ui.feedCat && String(it.category_id) !== ui.feedCat) return false;
      if (q) {
        const winnersTxt = (pub.resultsByItem[String(it.id)] || []).map(r => {
          const p = pub.partsById[String(r.participant_id)];
          const t = pub.teamsById[String(r.team_id || (p && p.team_id))];
          return `${p ? p.name + ' ' + getStudentCode(p) : ''} ${t ? t.name : ''}`;
        }).join(' ');
        const hay = `${it.item_code || ''} ${it.name || ''} ${winnersTxt}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const ann = pub.fest && pub.fest.announcement ? String(pub.fest.announcement).trim() : '';

    return `
      <div class="ph-card">
        <h2 class="ph-h2">⚡ Latest Feed — ${wingIcon} ${activeWing}</h2>
        <p class="ph-sub">Real-time chronological feed of newly published results &amp; live updates</p>

        ${ann ? `
          <div style="margin-top:12px;padding:11px 14px;border-radius:13px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;font-size:12.5px;font-weight:800;">
            📢 LIVE ANNOUNCEMENT: ${esc(ann)}
          </div>
        ` : ''}

        <div class="ph-filters">
          <input id="phFeedSearch" class="ph-inp" type="text" value="${esc(ui.feedSearch)}"
            placeholder="Search program, winner name, admission no, or team..." style="flex:1;min-width:200px;" />
          <select id="phFeedCat" class="ph-sel">
            <option value="">All Categories</option>
            ${pub.categories.map(c => `<option value="${esc(c.id)}" ${ui.feedCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>

        ${filtered.length === 0
          ? `<div style="text-align:center;padding:34px 12px;opacity:0.72;font-size:13.5px;">No published ${activeWing} results found yet. Check back soon!</div>`
          : filtered.map(it => renderPublishedItemCard(it)).join('')
        }
      </div>
    `;
  }

  function renderPrograms() {
    const q = ui.progSearch.trim().toLowerCase();
    const enriched = pub.wingItems.map(it => {
      const published = isItemPublished(it);
      const scheds = pub.schedulesByItem[String(it.id)] || [];
      const ongoing = scheds.find(s => /ongoing|live/i.test(String(s.status || '')));
      const upcoming = scheds.find(s => !/completed|done/i.test(String(s.status || '')));
      let stCode = 'pending';
      let stLabel = '⏳ Pending';
      let stClass = 'ph-b-slate';
      if (published) { stCode = 'published'; stLabel = '🚀 Result Published'; stClass = 'ph-b-green'; }
      else if (ongoing) { stCode = 'ongoing'; stLabel = '🔴 Ongoing Now'; stClass = 'ph-b-red'; }
      else if (upcoming) { stCode = 'upcoming'; stLabel = '📅 Scheduled'; stClass = 'ph-b-blue'; }

      return { item: it, published, stCode, stLabel, stClass, sched: ongoing || upcoming || scheds[0] || null };
    });

    const filtered = enriched.filter(row => {
      const it = row.item;
      if (ui.progCat && String(it.category_id) !== ui.progCat) return false;
      if (!isSports && ui.progStage) {
        const s = it.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage';
        if (s !== ui.progStage) return false;
      }
      if (ui.progType && getItemType(it).toLowerCase() !== ui.progType.toLowerCase()) return false;
      if (ui.progStatus && row.stCode !== ui.progStatus) return false;
      if (q) {
        const cat = pub.catsById[String(it.category_id)];
        const hay = `${it.item_code || ''} ${it.name || ''} ${cat ? cat.name : ''} ${getItemType(it)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return `
      <div class="ph-card">
        <h2 class="ph-h2">📋 ${wingIcon} ${activeWing} Programs Directory (${filtered.length})</h2>
        <p class="ph-sub">Browse all competition programs. Click any <strong>Result Published</strong> program to view winners.</p>

        <div class="ph-filters">
          <input id="phProgSearch" class="ph-inp" type="text" value="${esc(ui.progSearch)}"
            placeholder="Search program code or name..." style="flex:1;min-width:190px;" />
          <select id="phProgCat" class="ph-sel">
            <option value="">All Categories</option>
            ${pub.categories.map(c => `<option value="${esc(c.id)}" ${ui.progCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          ${!isSports ? `
            <select id="phProgStage" class="ph-sel">
              <option value="">Stage &amp; Non-Stage</option>
              <option value="Stage" ${ui.progStage === 'Stage' ? 'selected' : ''}>🎭 Stage</option>
              <option value="Non-Stage" ${ui.progStage === 'Non-Stage' ? 'selected' : ''}>✍️ Non-Stage</option>
            </select>
          ` : ''}
          <select id="phProgType" class="ph-sel">
            <option value="">All Types</option>
            <option value="Individual" ${ui.progType === 'Individual' ? 'selected' : ''}>Individual</option>
            <option value="Group" ${ui.progType === 'Group' ? 'selected' : ''}>Group</option>
            <option value="General" ${ui.progType === 'General' ? 'selected' : ''}>General</option>
            <option value="Kulliyya" ${ui.progType === 'Kulliyya' ? 'selected' : ''}>Kulliyya</option>
          </select>
          <select id="phProgStatus" class="ph-sel">
            <option value="">All Status</option>
            <option value="published" ${ui.progStatus === 'published' ? 'selected' : ''}>🚀 Published</option>
            <option value="ongoing" ${ui.progStatus === 'ongoing' ? 'selected' : ''}>🔴 Ongoing</option>
            <option value="upcoming" ${ui.progStatus === 'upcoming' ? 'selected' : ''}>📅 Scheduled</option>
            <option value="pending" ${ui.progStatus === 'pending' ? 'selected' : ''}>⏳ Pending</option>
          </select>
        </div>

        ${filtered.length === 0
          ? `<div style="text-align:center;padding:30px;opacity:0.7;">No programs match your filter.</div>`
          : `<div class="ph-prog-grid">
              ${filtered.map(row => {
                const it = row.item;
                const cat = pub.catsById[String(it.category_id)];
                const resCount = (pub.resultsByItem[String(it.id)] || []).length;
                return `
                  <div class="ph-prog-card ${row.published ? 'clickable' : ''}" ${row.published ? `data-view-item="${esc(it.id)}"` : ''}>
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;">
                      <span class="ph-badge ${row.stClass}">${row.stLabel}</span>
                      ${it.item_code ? `<span class="ph-badge ph-b-blue">${esc(it.item_code)}</span>` : ''}
                    </div>
                    <div style="font-size:15px;font-weight:900;line-height:1.3;">${esc(it.name)}</div>
                    <div style="display:flex;flex-wrap:wrap;gap:4px;">
                      ${cat ? `<span class="ph-badge ph-b-slate">${esc(cat.name)}</span>` : ''}
                      <span class="ph-badge ph-b-purple">${esc(getItemType(it))}</span>
                      ${!isSports ? `<span class="ph-badge ph-b-amber">${it.stage_type === 'Non-Stage' ? 'Non-Stage' : 'Stage'}</span>` : ''}
                    </div>
                    <div style="margin-top:auto;padding-top:6px;font-size:11.5px;opacity:0.75;border-top:1px dashed rgba(148,163,184,0.3);display:flex;justify-content:space-between;">
                      <span>${row.sched ? `📍 ${esc(row.sched.stage || 'Stage')} ${row.sched.time ? '• ' + esc(row.sched.time) : ''}` : 'Schedule TBA'}</span>
                      ${row.published ? `<strong style="color:#059669;">View ${resCount} Winners →</strong>` : ''}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>`
        }
      </div>
    `;
  }

  function renderToppers() {
    const { list, byCat } = computeIndividualToppers();
    const medals = ['🥇', '🥈', '🥉'];

    const catLeaders = pub.categories
      .map(c => ({ cat: c, top: (byCat[String(c.id)] && byCat[String(c.id)][0]) || null }))
      .filter(x => x.top);

    const filtered = list.filter(r => {
      if (ui.topCat && String(r.participant.category_id) !== ui.topCat) return false;
      if (ui.topTeam && String(r.participant.team_id) !== ui.topTeam) return false;
      return true;
    });

    return `
      ${catLeaders.length > 0 ? `
        <div class="ph-card">
          <h3 style="margin:0 0 12px;font-size:16px;font-weight:900;">👑 Category Champions (${activeWing})</h3>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px;">
            ${catLeaders.map(({ cat, top }) => `
              <div style="padding:13px;border-radius:14px;border:1.5px solid #fcd34d;background:rgba(254,243,199,0.28);cursor:pointer;" data-open-part="${esc(top.participant.id)}">
                <div style="font-size:10.5px;font-weight:800;text-transform:uppercase;color:#b45309;">🥇 ${esc(cat.name)} Topper</div>
                <div style="font-size:15px;font-weight:900;margin-top:4px;">${esc(top.participant.name)}</div>
                <div style="font-size:11.5px;opacity:0.78;">#${esc(getStudentCode(top.participant))} • ${esc(top.team ? top.team.name : '')}</div>
                <div style="font-size:18px;font-weight:900;color:${isSports ? '#059669' : '#4f46e5'};margin-top:6px;">${fmtNum(top.points)} pts</div>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <div class="ph-card">
        <h2 class="ph-h2">🏆 ${wingIcon} ${activeWing} Individual Toppers</h2>
        <p class="ph-sub">Based strictly on Published Individual items • Click any student to view their full profile</p>

        <div class="ph-filters">
          <select id="phTopCat" class="ph-sel">
            <option value="">All Categories</option>
            ${pub.categories.map(c => `<option value="${esc(c.id)}" ${ui.topCat === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
          <select id="phTopTeam" class="ph-sel">
            <option value="">All Teams</option>
            ${pub.teams.map(t => `<option value="${esc(t.id)}" ${ui.topTeam === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
          </select>
        </div>

        ${filtered.length === 0
          ? `<div style="text-align:center;padding:30px;opacity:0.72;">No published individual ${activeWing} toppers yet.</div>`
          : `<div class="ph-table-wrap">
              <table class="ph-table">
                <thead>
                  <tr>
                    <th style="text-align:center;">Rank</th>
                    <th>Student</th>
                    <th>Team &amp; Category</th>
                    <th style="text-align:center;">Wins</th>
                    <th style="text-align:center;">Points</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered.slice(0, 60).map((r, idx) => `
                    <tr style="cursor:pointer;" data-open-part="${esc(r.participant.id)}">
                      <td style="text-align:center;font-weight:900;font-size:15px;">${medals[idx] || ('#' + (idx + 1))}</td>
                      <td>
                        <div style="font-weight:800;">${esc(r.participant.name)}</div>
                        <div style="font-size:11px;opacity:0.7;">Admission No #${esc(getStudentCode(r.participant))}</div>
                      </td>
                      <td>
                        <div style="font-weight:700;">${esc(r.team ? r.team.name : '-')}</div>
                        <div style="font-size:11px;opacity:0.7;">${esc(r.cat ? r.cat.name : '-')}</div>
                      </td>
                      <td style="text-align:center;font-weight:700;">${r.wins}</td>
                      <td style="text-align:center;font-weight:900;font-size:16px;color:${isSports ? '#059669' : '#4f46e5'};">${fmtNum(r.points)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>`
        }
      </div>
    `;
  }

  function renderProfileSearch() {
    const q = ui.profileQuery.trim().toLowerCase();
    const matches = q
      ? pub.participants.filter(p =>
          String(p.admission_no || '').toLowerCase() === q ||
          String(p.chest_no || '').toLowerCase() === q ||
          String(p.name || '').toLowerCase().includes(q)
        )
      : [];

    let selected = ui.selectedParticipantId ? pub.partsById[ui.selectedParticipantId] : null;
    if (!selected && matches.length === 1) selected = matches[0];
    if (!selected && q) {
      const exact = matches.find(p =>
        String(p.admission_no || '').toLowerCase() === q || String(p.chest_no || '').toLowerCase() === q
      );
      if (exact) selected = exact;
    }

    let detailHtml = '';
    if (selected) {
      const team = pub.teamsById[String(selected.team_id)];
      const cat = pub.catsById[String(selected.category_id)];
      const code = getStudentCode(selected);
      const myPubRes = pub.allPublishedResults.filter(r => String(r.participant_id) === String(selected.id));
      const myRegs = pub.registrations.filter(r => String(r.participant_id) === String(selected.id));

      let artsPts = 0, sportsPts = 0;
      myPubRes.forEach(r => {
        const it = pub.itemsById[String(r.item_id)];
        if (!isStrictIndividual(it, pub.catsById)) return;
        const w = r.wing || (it && it.wing) || 'Arts';
        if (w === 'Sports') sportsPts += Number(r.points) || 0;
        else artsPts += Number(r.points) || 0;
      });

      const { list: toppers } = computeIndividualToppers();
      const topEntry = toppers.find(t => String(t.participant.id) === String(selected.id));
      const verifyUrl = `${window.location.origin}/?chest=${encodeURIComponent(code || selected.name)}`;
      const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(verifyUrl)}`;

      detailHtml = `
        <div style="margin-top:16px;padding:18px;border-radius:18px;border:1.5px solid #c7d2fe;background:rgba(238,242,255,0.28);">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:14px;">
            <div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                <span class="ph-badge ph-b-blue">Adm No #${esc(code || '-')}</span>
                ${team ? `<span class="ph-badge ph-b-purple">${esc(team.name)}</span>` : ''}
                ${cat ? `<span class="ph-badge ph-b-slate">${esc(cat.name)}</span>` : ''}
                ${topEntry ? `<span class="ph-badge ph-b-amber">🏆 Overall #${topEntry.overallRank} • Cat #${topEntry.catRank}</span>` : ''}
              </div>
              <h3 style="margin:0;font-size:22px;font-weight:900;">${esc(selected.name)}</h3>
            </div>
            <img src="${qrSrc}" alt="Verified QR" style="width:94px;height:94px;border-radius:12px;background:#fff;padding:5px;border:1px solid #cbd5e1;" />
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin:16px 0;">
            <div style="padding:12px;border-radius:13px;background:#eef2ff;color:#312e81;text-align:center;">
              <div style="font-size:11px;font-weight:800;">🎨 ARTS INDIVIDUAL PTS</div>
              <div style="font-size:26px;font-weight:900;">${fmtNum(artsPts)}</div>
            </div>
            <div style="padding:12px;border-radius:13px;background:#ecfdf5;color:#065f46;text-align:center;">
              <div style="font-size:11px;font-weight:800;">⚽ SPORTS INDIVIDUAL PTS</div>
              <div style="font-size:26px;font-weight:900;">${fmtNum(sportsPts)}</div>
            </div>
            <div style="padding:12px;border-radius:13px;background:#fffbeb;color:#92400e;text-align:center;">
              <div style="font-size:11px;font-weight:800;">📋 REGISTERED PROGRAMS</div>
              <div style="font-size:26px;font-weight:900;">${myRegs.length}</div>
            </div>
          </div>

          <div style="font-weight:800;font-size:13px;margin-bottom:8px;">🏆 Official Published Achievements (${myPubRes.length})</div>
          ${myPubRes.length === 0
            ? `<div style="font-size:12.5px;opacity:0.7;margin-bottom:14px;">No published results yet for this student.</div>`
            : myPubRes.map(r => {
                const it = pub.itemsById[String(r.item_id)];
                const ind = isStrictIndividual(it, pub.catsById);
                return `
                  <div class="ph-winner-line">
                    <span>
                      ${(it && it.wing === 'Sports') ? '⚽' : '🎨'} <strong>${esc(it ? it.name : 'Program')}</strong>
                      ${!ind ? `<span class="ph-badge ph-b-amber" style="margin-left:5px;">Team Score</span>` : ''}
                    </span>
                    <span>
                      <span class="ph-badge ph-b-blue">${esc(r.position || '')}${r.grade && r.grade !== 'None' ? ' • ' + esc(r.grade) : ''}</span>
                      <span class="ph-badge ph-b-green">+${fmtNum(r.points)} pts</span>
                    </span>
                  </div>
                `;
              }).join('')
          }

          ${myRegs.length > 0 ? `
            <div style="font-weight:800;font-size:13px;margin:16px 0 8px;">📝 Registered Programs (${myRegs.length})</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              ${myRegs.map(rg => {
                const it = pub.itemsById[String(rg.item_id)];
                return it ? `<span class="ph-badge ph-b-slate">${it.wing === 'Sports' ? '⚽' : '🎨'} ${esc(it.name)}</span>` : '';
              }).join('')}
            </div>
          ` : ''}

          <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:16px;">
            <a href="/certificates.html" style="flex:1;min-width:170px;text-align:center;text-decoration:none;padding:10px 14px;border-radius:11px;background:#4f46e5;color:#fff;font-weight:800;font-size:12.5px;">🎓 Download Certificate</a>
            <button type="button" id="phCopyProfileBtn" data-copy-url="${esc(verifyUrl)}" class="ph-pill active" style="flex:1;min-width:170px;padding:10px 14px;border-radius:11px;">🔗 Copy Profile Link</button>
          </div>
        </div>
      `;
    } else if (q && matches.length > 1) {
      detailHtml = `
        <div style="margin-top:14px;">
          <div style="font-weight:800;font-size:13px;margin-bottom:8px;">Select a student (${matches.length} matches):</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px;">
            ${matches.slice(0, 30).map(p => {
              const t = pub.teamsById[String(p.team_id)];
              const c = pub.catsById[String(p.category_id)];
              return `
                <div style="padding:11px 13px;border-radius:12px;border:1px solid #cbd5e1;cursor:pointer;" data-open-part="${esc(p.id)}">
                  <div style="font-weight:800;">${esc(p.name)}</div>
                  <div style="font-size:11.5px;opacity:0.75;">#${esc(getStudentCode(p))} • ${esc(t ? t.name : '')} ${c ? '• ' + esc(c.name) : ''}</div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    } else if (q && matches.length === 0) {
      detailHtml = `<div style="margin-top:14px;padding:16px;border-radius:12px;background:#fef2f2;color:#b91c1c;font-weight:700;text-align:center;">No participant found matching "${esc(ui.profileQuery)}".</div>`;
    } else {
      detailHtml = `<div style="margin-top:18px;text-align:center;padding:28px 12px;opacity:0.7;font-size:13px;">Enter a student's <strong>Admission No. or Name</strong> above to view their live points, rank, registered programs &amp; verified QR pass.</div>`;
    }

    return `
      <div class="ph-card">
        <h2 class="ph-h2">🔍 Student Profile Search</h2>
        <p class="ph-sub">Check any participant's published points, achievements, registered programs &amp; verified QR pass</p>

        <div class="ph-filters">
          <input id="phProfSearch" class="ph-inp" type="text" value="${esc(ui.profileQuery)}"
            placeholder="Enter Admission No (e.g. 1001) or Student Name..." style="flex:1;min-width:220px;" />
          <button type="button" id="phProfSearchBtn" class="ph-pill active" style="padding:9px 18px;">Search</button>
          ${selected ? `<button type="button" id="phProfClearBtn" class="ph-pill">Clear</button>` : ''}
        </div>

        ${detailHtml}
      </div>
    `;
  }

  function renderGallery() {
    const tags = ['All', ...Array.from(new Set(pub.gallery.map(g => g.tag || 'Highlights')))];
    const filtered = ui.galleryTag === 'All'
      ? pub.gallery
      : pub.gallery.filter(g => (g.tag || 'Highlights') === ui.galleryTag);

    return `
      <div class="ph-card">
        <h2 class="ph-h2">🖼️ ${wingIcon} ${activeWing} Event Gallery (${filtered.length})</h2>
        <p class="ph-sub">Official photos &amp; memorable moments — tap any photo to view full screen</p>

        ${pub.gallery.length > 0 ? `
          <div class="ph-filters">
            ${tags.map(tag => `
              <button type="button" class="ph-pill ${ui.galleryTag === tag ? 'active' : ''}" data-gal-tag="${esc(tag)}">
                ${esc(tag)}
              </button>
            `).join('')}
          </div>
        ` : ''}

        ${filtered.length === 0
          ? `<div style="text-align:center;padding:42px 14px;border:1.5px dashed #cbd5e1;border-radius:16px;margin-top:14px;opacity:0.75;">
               <div style="font-size:38px;margin-bottom:8px;">📷</div>
               <div style="font-weight:800;font-size:15px;">No ${activeWing} photos uploaded yet</div>
               <div style="font-size:12px;margin-top:4px;">Photos uploaded by the Admin will appear here live!</div>
             </div>`
          : `<div class="ph-gallery-grid" style="margin-top:14px;">
              ${filtered.map((ph, idx) => `
                <div class="ph-photo-card" data-open-photo="${idx}">
                  <img src="${esc(ph.image_url)}" alt="${esc(ph.title)}" class="ph-photo-img" loading="lazy" />
                  <div style="padding:11px 13px;">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                      <span class="ph-badge ph-b-blue">${esc(ph.tag || 'Highlights')}</span>
                      <span style="font-size:10.5px;opacity:0.6;">${fmtDateTime(ph.created_at).split(',')[0]}</span>
                    </div>
                    <div style="font-weight:800;font-size:13.5px;margin-top:6px;">${esc(ph.title || 'Fest Moment')}</div>
                    ${ph.caption ? `<div style="font-size:11.5px;opacity:0.75;margin-top:2px;">${esc(ph.caption)}</div>` : ''}
                  </div>
                </div>
              `).join('')}
            </div>`
        }
      </div>
    `;
  }

  function renderSchedule() {
    const q = ui.schedSearch.trim().toLowerCase();
    const sorted = [...pub.schedules].sort((a, b) => {
      const rank = s => {
        const st = String(s.status || '').toLowerCase();
        if (st === 'ongoing') return 0;
        if (st !== 'completed') return 1;
        return 2;
      };
      return rank(a) - rank(b);
    });

    const filtered = sorted.filter(s => {
      const st = String(s.status || 'upcoming').toLowerCase();
      if (ui.schedStatus === 'ongoing' && st !== 'ongoing') return false;
      if (ui.schedStatus === 'upcoming' && (st === 'ongoing' || st === 'completed')) return false;
      if (ui.schedStatus === 'completed' && st !== 'completed') return false;
      if (q) {
        const it = pub.itemsById[String(s.item_id)];
        const hay = `${it ? it.name : ''} ${s.stage || ''} ${s.date || ''} ${s.time || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return `
      <div class="ph-card">
        <h2 class="ph-h2">📅 ${wingIcon} ${activeWing} Live Schedule</h2>
        <p class="ph-sub">Real-time stage &amp; ground timings</p>

        <div class="ph-filters">
          <button type="button" class="ph-pill ${ui.schedStatus === 'all' ? 'active' : ''}" data-sc-st="all">All (${pub.schedules.length})</button>
          <button type="button" class="ph-pill ${ui.schedStatus === 'ongoing' ? 'active' : ''}" data-sc-st="ongoing">🔴 Ongoing</button>
          <button type="button" class="ph-pill ${ui.schedStatus === 'upcoming' ? 'active' : ''}" data-sc-st="upcoming">📅 Upcoming</button>
          <button type="button" class="ph-pill ${ui.schedStatus === 'completed' ? 'active' : ''}" data-sc-st="completed">✅ Completed</button>
          <input id="phSchedSearch" class="ph-inp" type="text" value="${esc(ui.schedSearch)}"
            placeholder="Search stage or program..." style="flex:1;min-width:170px;" />
        </div>

        ${filtered.length === 0
          ? `<div style="text-align:center;padding:30px;opacity:0.72;">No stage schedules available for this filter.</div>`
          : `<div class="ph-prog-grid">
              ${filtered.map(s => {
                const it = pub.itemsById[String(s.item_id)];
                const cat = it ? pub.catsById[String(it.category_id)] : null;
                const st = String(s.status || 'Upcoming').toLowerCase();
                const isLive = st === 'ongoing';
                const isDone = st === 'completed';
                return `
                  <div class="ph-prog-card" style="${isLive ? 'border-color:#f43f5e;background:rgba(255,228,230,0.22);' : ''}">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                      <span class="ph-badge ${isLive ? 'ph-b-red' : (isDone ? 'ph-b-green' : 'ph-b-blue')}">
                        ${isLive ? '🔴 ONGOING NOW' : (isDone ? '✅ Completed' : '📅 Upcoming')}
                      </span>
                      <span class="ph-badge ph-b-amber">📍 ${esc(s.stage || 'Main Stage')}</span>
                    </div>
                    <div style="font-size:15.5px;font-weight:900;">${esc(it ? it.name : 'Program')}</div>
                    <div style="font-size:12px;opacity:0.75;">
                      ${cat ? esc(cat.name) + ' • ' : ''}${esc([s.date, s.time].filter(Boolean).join(' • ') || 'Time TBA')}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>`
        }
      </div>
    `;
  }

  function openItemResultModal(itemId) {
    const it = pub.itemsById[String(itemId)];
    if (!it) return;
    document.getElementById('phItemModal')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'phItemModal';
    wrap.className = 'ph-lightbox';
    wrap.innerHTML = `
      <div style="max-width:600px;width:100%;max-height:88vh;overflow-y:auto;border-radius:20px;background:#fff;color:#0f172a;padding:18px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <strong style="font-size:15px;">🏆 Official Published Result</strong>
          <button type="button" id="phCloseItemModal" style="border:none;background:#e2e8f0;color:#0f172a;width:30px;height:30px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>
        ${renderPublishedItemCard(it)}
      </div>
    `;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.getElementById('phCloseItemModal').onclick = () => wrap.remove();
    wrap.querySelectorAll('[data-open-part]').forEach(el => {
      el.onclick = () => {
        wrap.remove();
        ui.selectedParticipantId = el.dataset.openPart;
        ui.tab = 'profile';
        renderPublicHub();
      };
    });
  }

  function openPhotoLightbox(list, startIdx) {
    let idx = startIdx;
    document.getElementById('phLightbox')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'phLightbox';
    wrap.className = 'ph-lightbox';

    function draw() {
      const ph = list[idx];
      if (!ph) return;
      wrap.innerHTML = `
        <div class="ph-lightbox-box">
          <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid rgba(255,255,255,0.12);">
            <div>
              <strong style="font-size:15px;">${esc(ph.title || 'Event Photo')}</strong>
              <span class="ph-badge ph-b-blue" style="margin-left:8px;">${esc(ph.tag || 'Highlights')}</span>
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              <a href="${esc(ph.image_url)}" download="${esc((ph.title || 'fest-photo').replace(/\s+/g, '_'))}.jpg"
                style="text-decoration:none;background:#059669;color:#fff;padding:6px 12px;border-radius:9px;font-size:12px;font-weight:800;">⬇️ Download</a>
              <button type="button" id="phLbClose" style="border:none;background:rgba(255,255,255,0.16);color:#fff;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
            </div>
          </div>
          <div style="position:relative;background:#020617;text-align:center;">
            <img src="${esc(ph.image_url)}" alt="${esc(ph.title)}" style="max-height:68vh;max-width:100%;object-fit:contain;margin:0 auto;display:block;" />
            ${list.length > 1 ? `
              <button type="button" id="phLbPrev" style="position:absolute;left:12px;top:50%;transform:translateY(-50%);border:none;background:rgba(15,23,42,0.8);color:#fff;width:40px;height:40px;border-radius:999px;font-size:18px;cursor:pointer;">◀</button>
              <button type="button" id="phLbNext" style="position:absolute;right:12px;top:50%;transform:translateY(-50%);border:none;background:rgba(15,23,42,0.8);color:#fff;width:40px;height:40px;border-radius:999px;font-size:18px;cursor:pointer;">▶</button>
            ` : ''}
          </div>
          ${ph.caption ? `<div style="padding:12px 16px;font-size:13px;color:#cbd5e1;">${esc(ph.caption)}</div>` : ''}
        </div>
      `;
      document.getElementById('phLbClose').onclick = () => wrap.remove();
      document.getElementById('phLbPrev')?.addEventListener('click', () => { idx = (idx - 1 + list.length) % list.length; draw(); });
      document.getElementById('phLbNext')?.addEventListener('click', () => { idx = (idx + 1) % list.length; draw(); });
    }

    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    document.body.appendChild(wrap);
    draw();
  }

  function ensurePublicMount() {
    let root = document.getElementById('phAppRoot');
    if (root) return root;

    const oldMain = document.querySelector('main');
    if (oldMain) {
      oldMain.style.display = 'none';
    } else {
      Array.from(document.body.children).forEach(ch => {
        if (ch.tagName === 'HEADER' || ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE') return;
        if (['festWingSwitcherBar', 'msAlertBanner', 'msPublicDock', 'phAppRoot'].includes(ch.id)) return;
        if (ch.tagName === 'FOOTER') return;
        ch.style.display = 'none';
      });
    }

    root = document.createElement('div');
    root.id = 'phAppRoot';

    if (oldMain && oldMain.parentNode) {
      oldMain.parentNode.insertBefore(root, oldMain.nextSibling);
    } else {
      const header = document.querySelector('header') || document.getElementById('msAlertBanner') || document.getElementById('festWingSwitcherBar');
      if (header && header.parentNode) header.parentNode.insertBefore(root, header.nextSibling);
      else document.body.appendChild(root);
    }
    return root;
  }

  function renderPublicHub() {
    const root = ensurePublicMount();
    if (!root) return;

    const pubCount = getPublishedItemsChronological().length;
    const totalCount = pub.wingItems.length;
    const pct = totalCount > 0 ? Math.round((pubCount / totalCount) * 100) : 0;

    const counts = {
      feed: pubCount,
      programs: totalCount,
      gallery: pub.gallery.length,
      schedule: pub.schedules.length
    };

    let viewHtml = '';
    if (!pub.loaded) {
      viewHtml = `<div class="ph-card" style="text-align:center;padding:40px;">Loading ${wingIcon} ${activeWing} Live Portal...</div>`;
    } else if (ui.tab === 'overview') viewHtml = renderOverview();
    else if (ui.tab === 'feed') viewHtml = renderLatestFeed();
    else if (ui.tab === 'programs') viewHtml = renderPrograms();
    else if (ui.tab === 'toppers') viewHtml = renderToppers();
    else if (ui.tab === 'profile') viewHtml = renderProfileSearch();
    else if (ui.tab === 'gallery') viewHtml = renderGallery();
    else if (ui.tab === 'schedule') viewHtml = renderSchedule();

    root.innerHTML = `
      <div class="ph-shell">
        <aside class="ph-sidebar ${ui.collapsed ? 'collapsed' : ''}" aria-label="Portal Navigation">
          <div class="ph-sidebar-inner">
            <div class="ph-sb-hero">
              <div class="ph-sb-top-row">
                <span class="ph-live-tag"><span class="ph-live-dot"></span>Live Portal</span>
                <button type="button" id="phToggleCollapse" class="ph-collapse-btn" title="${ui.collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}">
                  ${ui.collapsed ? '»' : '«'}
                </button>
              </div>
              <div class="ph-sb-wing-title">${wingIcon} ${activeWing} Center</div>
              <div class="ph-sb-mini-prog">
                <div class="ph-sb-mini-row">
                  <span>Published</span>
                  <span>${pubCount} / ${totalCount} (${pct}%)</span>
                </div>
                <div class="ph-sb-mini-track">
                  <div class="ph-sb-mini-fill" style="width:${pct}%;"></div>
                </div>
              </div>
            </div>

            <div class="ph-sb-section-lbl">Explore</div>
            <div class="ph-nav-list">
              ${NAV_ITEMS.map(nav => `
                <button type="button" class="ph-nav-btn ${ui.tab === nav.id ? 'active' : ''}" data-ph-nav="${nav.id}" title="${nav.label}">
                  <span class="ph-nav-ico ph-t-${nav.tint}">${nav.svg}</span>
                  <span class="ph-nav-text">
                    <span class="ph-nav-lbl">${nav.label}</span>
                    <span class="ph-nav-desc">${nav.desc}</span>
                  </span>
                  ${counts[nav.id] !== undefined ? `<span class="ph-nav-count">${counts[nav.id]}</span>` : ''}
                </button>
              `).join('')}
            </div>

            <div class="ph-sb-footer">
              <a href="/certificates.html" class="ph-sb-cert-link" title="Download Digital Certificates">
                <span>🎓</span>
                <span class="ph-sb-footer-txt">Certificates</span>
              </a>
              <button type="button" id="phSbSyncBtn" class="ph-sb-sync-btn" title="Refresh Live Scores">
                🔄 <span class="ph-sb-footer-txt">Refresh Live</span>
              </button>
            </div>
          </div>
        </aside>
        <section class="ph-main">
          <div class="ph-main-inner">${viewHtml}</div>
        </section>
      </div>
    `;

    document.getElementById('phToggleCollapse')?.addEventListener('click', () => {
      ui.collapsed = !ui.collapsed;
      try { localStorage.setItem('ph_sidebar_collapsed', ui.collapsed ? '1' : '0'); } catch (_) {}
      renderPublicHub();
    });

    document.getElementById('phSbSyncBtn')?.addEventListener('click', () => loadPublicData());

    root.querySelectorAll('[data-ph-nav]').forEach(btn => {
      btn.onclick = () => {
        ui.tab = btn.dataset.phNav;
        renderPublicHub();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      };
    });
    root.querySelectorAll('[data-goto-tab]').forEach(btn => {
      btn.onclick = () => { ui.tab = btn.dataset.gotoTab; renderPublicHub(); };
    });

    root.querySelectorAll('[data-ov-view]').forEach(btn => {
      btn.onclick = () => { ui.overviewCatView = btn.dataset.ovView === 'category'; renderPublicHub(); };
    });

    bindLiveInput('phFeedSearch', v => { ui.feedSearch = v; });
    document.getElementById('phFeedCat')?.addEventListener('change', e => { ui.feedCat = e.target.value; renderPublicHub(); });

    bindLiveInput('phProgSearch', v => { ui.progSearch = v; });
    document.getElementById('phProgCat')?.addEventListener('change', e => { ui.progCat = e.target.value; renderPublicHub(); });
    document.getElementById('phProgStage')?.addEventListener('change', e => { ui.progStage = e.target.value; renderPublicHub(); });
    document.getElementById('phProgType')?.addEventListener('change', e => { ui.progType = e.target.value; renderPublicHub(); });
    document.getElementById('phProgStatus')?.addEventListener('change', e => { ui.progStatus = e.target.value; renderPublicHub(); });
    root.querySelectorAll('[data-view-item]').forEach(el => {
      el.onclick = () => openItemResultModal(el.dataset.viewItem);
    });

    document.getElementById('phTopCat')?.addEventListener('change', e => { ui.topCat = e.target.value; renderPublicHub(); });
    document.getElementById('phTopTeam')?.addEventListener('change', e => { ui.topTeam = e.target.value; renderPublicHub(); });

    root.querySelectorAll('[data-open-part]').forEach(el => {
      el.onclick = () => {
        ui.selectedParticipantId = el.dataset.openPart;
        const p = pub.partsById[ui.selectedParticipantId];
        if (p) ui.profileQuery = getStudentCode(p) || p.name;
        ui.tab = 'profile';
        renderPublicHub();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      };
    });

    const pInp = document.getElementById('phProfSearch');
    if (pInp) {
      pInp.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          ui.profileQuery = pInp.value;
          ui.selectedParticipantId = '';
          renderPublicHub();
        }
      });
    }
    document.getElementById('phProfSearchBtn')?.addEventListener('click', () => {
      ui.profileQuery = document.getElementById('phProfSearch')?.value || '';
      ui.selectedParticipantId = '';
      renderPublicHub();
    });
    document.getElementById('phProfClearBtn')?.addEventListener('click', () => {
      ui.profileQuery = '';
      ui.selectedParticipantId = '';
      renderPublicHub();
    });
    document.getElementById('phCopyProfileBtn')?.addEventListener('click', function () {
      const url = this.dataset.copyUrl;
      if (navigator.clipboard && url) {
        navigator.clipboard.writeText(url).then(() => alert('Profile link copied!'));
      }
    });

    root.querySelectorAll('[data-gal-tag]').forEach(btn => {
      btn.onclick = () => { ui.galleryTag = btn.dataset.galTag; renderPublicHub(); };
    });
    root.querySelectorAll('[data-open-photo]').forEach(el => {
      el.onclick = () => {
        const filtered = ui.galleryTag === 'All'
          ? pub.gallery
          : pub.gallery.filter(g => (g.tag || 'Highlights') === ui.galleryTag);
        openPhotoLightbox(filtered, parseInt(el.dataset.openPhoto, 10) || 0);
      };
    });

    root.querySelectorAll('[data-sc-st]').forEach(btn => {
      btn.onclick = () => { ui.schedStatus = btn.dataset.scSt; renderPublicHub(); };
    });
    bindLiveInput('phSchedSearch', v => { ui.schedSearch = v; });
  }

  function bindLiveInput(id, setter) {
    const el = document.getElementById(id);
    if (!el) return;
    el.oninput = e => {
      setter(e.target.value);
      renderPublicHub();
      const fresh = document.getElementById(id);
      if (fresh) {
        fresh.focus();
        fresh.setSelectionRange(fresh.value.length, fresh.value.length);
      }
    };
  }

  function bootPublic() {
    injectPublicStyles();

    const params = new URLSearchParams(window.location.search);
    const reqTab = (params.get('tab') || '').toLowerCase();
    if (NAV_ITEMS.some(n => n.id === reqTab)) ui.tab = reqTab;
    const chestQ = params.get('chest');
    if (chestQ) {
      ui.tab = 'profile';
      ui.profileQuery = chestQ;
    }

    renderPublicHub();
    loadPublicData();
    setInterval(loadPublicData, 45000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootPublic);
  else bootPublic();
})();