// fest-branding.js - Separate Arts & Sports Logo Upload + Site-wide Branding (Headers, Certificates, Print Sheets, Portals, Favicon)
(function () {
  if (window.__fbBrandingLoaded) return;
  window.__fbBrandingLoaded = true;

  const path = window.location.pathname.toLowerCase();
  const isAdmin = path.includes('admin');
  const isTV = path.includes('tv');
  const isCert = path.includes('certificates');
  const isPrint = path.includes('print');
  const isTeamPortal = path.includes('team-portal');
  const isPortal = path.includes('portal') && !isTeamPortal;
  const isPublic = !isAdmin && !isTV && !isCert && !isPrint && !isTeamPortal && !isPortal;

  const activeWing = window.ACTIVE_FEST_WING === 'Sports' ? 'Sports' : 'Arts';
  const logoCol = activeWing === 'Sports' ? 'sports_logo' : 'arts_logo';

  let brandData = {
    id: null,
    arts: { name: '', venue: '', year: '', logo: '' },
    sports: { name: '', venue: '', year: '', logo: '' }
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

  function getActiveBrand(wingOverride) {
    const w = wingOverride || activeWing;
    if (w === 'Sports') {
      return {
        wing: 'Sports',
        name: brandData.sports.name || brandData.arts.name || 'Sports Meet',
        venue: brandData.sports.venue || brandData.arts.venue || '',
        year: brandData.sports.year || brandData.arts.year || '',
        logo: brandData.sports.logo || ''
      };
    }
    return {
      wing: 'Arts',
      name: brandData.arts.name || 'Arts Fest Portal',
      venue: brandData.arts.venue || '',
      year: brandData.arts.year || '',
      logo: brandData.arts.logo || ''
    };
  }

  window.getFestBranding = getActiveBrand;

  // 1. Fetch true Arts & Sports branding from Supabase (aliases protect arts_name in Sports mode)
  async function fetchBranding() {
    const baseUrl = typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : (window.db && window.db.supabaseUrl);
    const apiKey = typeof SUPABASE_KEY !== 'undefined' ? SUPABASE_KEY : (window.db && window.db.supabaseKey);
    if (!baseUrl || !apiKey) return brandData;

    const headers = { apikey: apiKey, Authorization: 'Bearer ' + apiKey };
    const cols = 'id,arts_name:name,arts_venue:venue,arts_year:year,sports_name,sports_venue,sports_year,arts_logo,sports_logo';

    try {
      let res = await fetch(`${baseUrl}/rest/v1/fest_settings?select=${encodeURIComponent(cols)}&limit=1`, { headers });
      if (!res.ok) {
        res = await fetch(`${baseUrl}/rest/v1/fest_settings?select=*&limit=1`, { headers });
      }
      if (!res.ok) return brandData;
      const rows = await res.json();
      const row = Array.isArray(rows) && rows[0] ? rows[0] : null;
      if (row) {
        brandData = {
          id: row.id || null,
          arts: {
            name: String(row.arts_name || row.name || '').trim(),
            venue: String(row.arts_venue || row.venue || '').trim(),
            year: String(row.arts_year || row.year || '').trim(),
            logo: String(row.arts_logo || '').trim()
          },
          sports: {
            name: String(row.sports_name || '').trim(),
            venue: String(row.sports_venue || '').trim(),
            year: String(row.sports_year || '').trim(),
            logo: String(row.sports_logo || '').trim()
          }
        };
        window.FEST_BRANDING = brandData;
      }
    } catch (_) {}
    return brandData;
  }

  // 2. Inject Brand Styles
  function injectStyles() {
    if (document.getElementById('festBrandingStyles')) return;
    const style = document.createElement('style');
    style.id = 'festBrandingStyles';
    style.textContent = `
      .fb-logo-uploader {
        margin-top: 18px;
        padding: 16px;
        border-radius: 16px;
        border: 1.5px dashed #cbd5e1;
        background: rgba(248, 250, 252, 0.85);
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 16px;
      }
      body.fest-dark .fb-logo-uploader {
        background: rgba(15, 23, 42, 0.7);
        border-color: #334155;
      }
      .fb-logo-preview-box {
        width: 80px;
        height: 80px;
        border-radius: 16px;
        border: 1.5px solid #e2e8f0;
        background: #ffffff;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        flex-shrink: 0;
        box-shadow: 0 4px 12px rgba(15, 23, 42, 0.06);
      }
      body.fest-dark .fb-logo-preview-box {
        background: #1e293b;
        border-color: #334155;
      }
      .fb-logo-preview-box img {
        width: 100%;
        height: 100%;
        object-fit: contain;
        padding: 6px;
      }
      .fb-upload-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 9px 15px;
        border-radius: 11px;
        border: none;
        background: linear-gradient(135deg, #4f46e5, #6d28d9);
        color: #ffffff;
        font-size: 12.5px;
        font-weight: 700;
        cursor: pointer;
        box-shadow: 0 4px 12px rgba(79, 70, 229, 0.25);
      }
      body[data-fest-wing="Sports"] .fb-upload-btn {
        background: linear-gradient(135deg, #059669, #0d9488);
        box-shadow: 0 4px 12px rgba(5, 150, 105, 0.25);
      }
      .fb-upload-btn:hover { filter: brightness(1.08); }
      .fb-remove-btn {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 8px 13px;
        border-radius: 11px;
        border: 1px solid #fecdd3;
        background: #fff1f2;
        color: #be123c;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      .fb-remove-btn:hover { background: #ffe4e6; }

      /* Header Brand Logo Badge */
      .fb-header-logo {
        width: 52px;
        height: 52px;
        border-radius: 14px;
        background: rgba(255, 255, 255, 0.96);
        border: 2px solid rgba(255, 255, 255, 0.45);
        padding: 4px;
        object-fit: contain;
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.22);
        flex-shrink: 0;
      }
      .fb-header-logo-sm {
        width: 38px;
        height: 38px;
        border-radius: 10px;
        background: #ffffff;
        border: 1.5px solid rgba(255, 255, 255, 0.35);
        padding: 3px;
        object-fit: contain;
        flex-shrink: 0;
      }
      .fb-header-logo-center {
        width: 72px;
        height: 72px;
        border-radius: 18px;
        background: rgba(255, 255, 255, 0.96);
        border: 2px solid rgba(255, 255, 255, 0.55);
        padding: 6px;
        object-fit: contain;
        margin: 0 auto 10px;
        display: block;
        box-shadow: 0 8px 22px rgba(0, 0, 0, 0.2);
      }

      /* Print Sheet & Certificate Logos */
      .fb-print-logo {
        height: 68px;
        max-width: 160px;
        object-fit: contain;
        margin: 0 auto 8px;
        display: block;
      }
      .fb-cert-brand-wrap {
        text-align: center;
        margin: 0 auto 6px;
      }
      .fb-cert-logo {
        height: 58px;
        max-width: 140px;
        object-fit: contain;
        margin: 0 auto 4px;
        display: block;
      }
      .fb-cert-festname {
        font-size: 15px;
        font-weight: 800;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: #1e1b4b;
      }
    `;
    document.head.appendChild(style);
  }

  // 3. Compress uploaded logo cleanly while keeping transparent PNG background
  function compressLogoFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        reject(new Error('Please select a valid image file (PNG, JPG, WebP, or SVG).'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read the selected image.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image file.'));
        img.onload = () => {
          const maxDim = 360;
          let w = img.naturalWidth || img.width || maxDim;
          let h = img.naturalHeight || img.height || maxDim;
          if (w > maxDim || h > maxDim) {
            const scale = Math.min(maxDim / w, maxDim / h);
            w = Math.max(1, Math.round(w * scale));
            h = Math.max(1, Math.round(h * scale));
          }

          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          const isOpaqueJpg = file.type === 'image/jpeg' || file.type === 'image/jpg';
          let dataUrl = isOpaqueJpg
            ? canvas.toDataURL('image/jpeg', 0.88)
            : canvas.toDataURL('image/png');

          // If PNG is unusually heavy (>260KB), gently resize to 240px for fast page loads
          if (dataUrl.length > 350000 && !isOpaqueJpg) {
            const s2 = Math.min(240 / w, 240 / h);
            canvas.width = Math.max(1, Math.round(w * s2));
            canvas.height = Math.max(1, Math.round(h * s2));
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            dataUrl = canvas.toDataURL('image/png');
          }
          resolve(dataUrl);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // 4. Save Logo to Supabase
  async function saveLogoToDb(logoDataUrl) {
    if (typeof db === 'undefined') throw new Error('Database not connected.');
    const { data: existing, error: e1 } = await db.from('fest_settings').select('id').limit(1);
    if (e1) throw e1;

    let res;
    if (existing && existing.length > 0) {
      const payload = { updated_at: new Date().toISOString() };
      payload[logoCol] = logoDataUrl;
      res = await db.from('fest_settings').update(payload).eq('id', existing[0].id);
    } else {
      const payload = {
        name: document.getElementById('festName')?.value.trim() || 'Arts Fest Portal',
        venue: document.getElementById('festVenue')?.value.trim() || '',
        year: document.getElementById('festYear')?.value.trim() || '',
        updated_at: new Date().toISOString()
      };
      payload[logoCol] = logoDataUrl;
      res = await db.from('fest_settings').insert(payload);
    }
    if (res.error) throw res.error;

    if (activeWing === 'Sports') brandData.sports.logo = logoDataUrl;
    else brandData.arts.logo = logoDataUrl;
    window.FEST_BRANDING = brandData;
  }

  // 5. Inject Logo Upload UI inside Admin Panel -> 1. Fest Info
  function mountAdminLogoUploader() {
    if (!isAdmin) return;
    const section = document.getElementById('section-fest');
    if (!section) return;

    const currentLogo = activeWing === 'Sports' ? brandData.sports.logo : brandData.arts.logo;
    const isSports = activeWing === 'Sports';
    const icon = isSports ? '⚽' : '🎨';

    let box = document.getElementById('fbLogoUploaderBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'fbLogoUploaderBox';
      box.className = 'fb-logo-uploader';

      const rulesBox = document.getElementById('customPointRulesBox');
      if (rulesBox && rulesBox.parentNode === section) {
        section.insertBefore(box, rulesBox);
      } else {
        section.appendChild(box);
      }
    }

    box.innerHTML = `
      <div class="fb-logo-preview-box" id="fbLogoPreviewBox">
        ${currentLogo
          ? `<img src="${currentLogo}" alt="${activeWing} Logo" />`
          : `<span style="font-size:30px;opacity:0.55;">${icon}</span>`
        }
      </div>
      <div style="flex:1;min-width:220px;">
        <div style="font-size:14px;font-weight:800;margin-bottom:3px;">
          ${icon} ${activeWing} Official Logo
        </div>
        <div style="font-size:12px;color:#64748b;margin-bottom:10px;line-height:1.45;">
          Upload your <strong>${activeWing}</strong> logo (PNG with transparent background works best). It will appear automatically across the Public Portal, TV Scoreboard, Certificates, Print Sheets, and WhatsApp Posters.
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <input id="fbLogoFileInput" type="file" accept="image/*" style="display:none;" />
          <button id="fbUploadBtn" type="button" class="fb-upload-btn" onclick="document.getElementById('fbLogoFileInput').click()">
            📤 ${currentLogo ? `Change ${activeWing} Logo` : `Upload ${activeWing} Logo`}
          </button>
          ${currentLogo ? `
            <button id="fbRemoveBtn" type="button" class="fb-remove-btn" onclick="fbRemoveActiveLogo()">
              🗑️ Remove Logo
            </button>
          ` : ''}
        </div>
      </div>
    `;

    const fileInput = document.getElementById('fbLogoFileInput');
    if (fileInput) {
      fileInput.onchange = async function (e) {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const btn = document.getElementById('fbUploadBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Uploading...'; }
        try {
          const dataUrl = await compressLogoFile(file);
          await saveLogoToDb(dataUrl);
          mountAdminLogoUploader();
          applySiteBranding();
          notify(`${activeWing} logo uploaded! Now active across all pages, certificates & posters.`);
        } catch (err) {
          notify('Logo upload failed: ' + err.message, true);
          if (btn) { btn.disabled = false; btn.textContent = `📤 Upload ${activeWing} Logo`; }
        }
      };
    }

    // Also refresh header branding immediately whenever Save Details is clicked
    const saveBtn = Array.from(section.querySelectorAll('button')).find(
      b => !b.closest('#customPointRulesBox') && !b.closest('#fbLogoUploaderBox') && /save/i.test(b.textContent)
    );
    if (saveBtn && !saveBtn.dataset.fbBound) {
      saveBtn.dataset.fbBound = '1';
      saveBtn.addEventListener('click', () => {
        setTimeout(async () => {
          await fetchBranding();
          applySiteBranding();
        }, 700);
      });
    }
  }

  window.fbRemoveActiveLogo = async function () {
    if (!confirm(`Remove the ${activeWing} logo?`)) return;
    try {
      await saveLogoToDb('');
      mountAdminLogoUploader();
      applySiteBranding();
      notify(`${activeWing} logo removed.`);
    } catch (err) {
      notify('Error removing logo: ' + err.message, true);
    }
  };

  // 6. Apply Favicon + Document Title
  function applyFaviconAndTitle(brand) {
    if (brand.logo) {
      let ico = document.querySelector('link[rel="icon"]');
      if (!ico) {
        ico = document.createElement('link');
        ico.rel = 'icon';
        document.head.appendChild(ico);
      }
      ico.href = brand.logo;
    }

    if (brand.name && !/^(Arts Fest Portal|Sports Meet)$/i.test(brand.name)) {
      if (isAdmin) document.title = `${brand.name} — Admin Panel`;
      else if (isCert) document.title = `${brand.name} — Digital Certificates`;
      else if (isPrint) document.title = `${brand.name} — Print Center`;
      else if (isTeamPortal) document.title = `${brand.name} — Team Leader Portal`;
      else if (isPortal) document.title = `${brand.name} — Secured Portal`;
      else if (isPublic) document.title = `${brand.name} — Live Portal`;
    }
  }

  // Helper to insert/update a SINGLE logo inside a header container beside an H1 (prevents duplicates)
  function attachLogoToHeading(h1, logoUrl, sizeClass = 'fb-header-logo', container = null) {
    if (!h1) return;
    const scope =
      container ||
      h1.closest('.fp-hero-header, header, nav, .fb-logo-flex-wrapped') ||
      h1.parentElement;

    const existingNodes = scope
      ? Array.from(scope.querySelectorAll('.fb-brand-logo-node'))
      : [];

    if (!logoUrl) {
      existingNodes.forEach(node => node.remove());
      return;
    }

    if (existingNodes.length > 0) {
      existingNodes[0].src = logoUrl;
      for (let i = 1; i < existingNodes.length; i++) {
        existingNodes[i].remove();
      }
      return;
    }

    const align = getComputedStyle(h1).textAlign;
    const img = document.createElement('img');
    img.src = logoUrl;
    img.alt = 'Festival Logo';
    img.className = 'fb-brand-logo-node ' + (align === 'center' ? 'fb-header-logo-center' : sizeClass);

    if (align === 'center') {
      h1.parentNode.insertBefore(img, h1);
    } else {
      const parent = h1.parentElement;
      const alreadyWrapped =
        !parent ||
        parent.classList.contains('fb-logo-flex-wrapped') ||
        (parent.parentElement && parent.parentElement.classList.contains('fb-logo-flex-wrapped'));

      if (parent && parent.children.length <= 3 && !alreadyWrapped) {
        const wrapper = document.createElement('div');
        wrapper.className = 'fb-logo-flex-wrapped';
        wrapper.style.cssText = 'display:flex;align-items:center;gap:14px;';
        parent.parentNode.insertBefore(wrapper, parent);
        wrapper.appendChild(img);
        wrapper.appendChild(parent);
      } else if (parent && parent.parentElement && parent.parentElement.classList.contains('fb-logo-flex-wrapped')) {
        parent.parentElement.insertBefore(img, parent);
      } else {
        h1.parentNode.insertBefore(img, h1);
      }
    }
  }

  // 7. Apply Branding to Admin, Public, Portal, Team Portal, Certificates, Print Center
  function applySiteBranding() {
    if (isTV) return;
    const brand = getActiveBrand(activeWing);
    const fallbackLogo = brand.logo || (isPortal ? (brandData.arts.logo || brandData.sports.logo) : '');
    const displayName = brand.name;
    const subText = [brand.venue, brand.year].filter(Boolean).join(' • ');

    applyFaviconAndTitle(brand);

    // A) ADMIN PANEL HEADER
    if (isAdmin) {
      const hero = document.querySelector('.fp-hero-header') ||
        Array.from(document.querySelectorAll('header, nav, body > div, #adminDashboard > div')).find(el =>
          el.id !== 'festWingSwitcherBar' &&
          el.id !== 'msAdminPowerBar' &&
          (el.textContent || '').includes('Admin Control Panel') &&
          el.offsetHeight < 200
        );
      if (hero) {
        const h1 = hero.querySelector('h1, h2');
        if (h1) {
          if (displayName) h1.textContent = displayName;
          attachLogoToHeading(h1, brand.logo, 'fb-header-logo', hero);
        }
      }
      return;
    }

    // B) PUBLIC PORTAL HEADER
    if (isPublic) {
      const hero = document.querySelector('header') || document.querySelector('nav') || document.body;
      const h1 = hero.querySelector('h1');
      if (h1) {
        if (displayName) h1.textContent = displayName;
        attachLogoToHeading(h1, brand.logo, 'fb-header-logo', hero !== document.body ? hero : null);
      }
      return;
    }

    // C) SECURED PORTAL (/portal)
    if (isPortal) {
      const header = document.querySelector('header');
      if (header) {
        const h1 = header.querySelector('h1');
        if (h1 && displayName) {
          h1.textContent = `${displayName} — Secured Portal`;
        }
        const iconSpan = header.querySelector('span.text-xl');
        if (fallbackLogo) {
          let img = header.querySelector('.fb-brand-logo-node');
          if (!img) {
            img = document.createElement('img');
            img.className = 'fb-brand-logo-node fb-header-logo-sm';
            img.alt = 'Logo';
            if (iconSpan) iconSpan.replaceWith(img);
            else if (h1) h1.parentNode.insertBefore(img, h1);
          }
          img.src = fallbackLogo;
        }
      }
      return;
    }

    // D) TEAM LEADER PORTAL (team-portal.html)
    if (isTeamPortal) {
      const badge = Array.from(document.querySelectorAll('div, span')).find(el =>
        /TEAM LEADER PORTAL/i.test(el.textContent || '') && el.children.length === 0
      );
      if (badge && badge.parentElement) {
        let wrap = document.getElementById('fbTeamBrandHeader');
        if (!wrap) {
          wrap = document.createElement('div');
          wrap.id = 'fbTeamBrandHeader';
          wrap.style.cssText = 'text-align:center;margin-bottom:12px;';
          badge.parentElement.insertBefore(wrap, badge);
        }
        wrap.innerHTML = `
          ${brand.logo ? `<img src="${brand.logo}" alt="Logo" style="height:64px;max-width:150px;object-fit:contain;margin:0 auto 6px;display:block;" />` : ''}
          ${displayName ? `<div style="font-size:15px;font-weight:900;color:#1e1b4b;">${esc(displayName)}</div>` : ''}
          ${subText ? `<div style="font-size:11px;color:#64748b;font-weight:600;">${esc(subText)}</div>` : ''}
        `;
      }

      // Also update Team Dashboard header after login
      const dashHeader = document.querySelector('header');
      if (dashHeader) {
        const h1 = dashHeader.querySelector('h1, h2');
        if (h1) attachLogoToHeading(h1, brand.logo, 'fb-header-logo-sm', dashHeader);
      }
      return;
    }

    // E) PRINT CENTER (print.html)
    if (isPrint) {
      // Top control bar heading
      const topH = Array.from(document.querySelectorAll('h1, h2')).find(el =>
        /Print Center/i.test(el.textContent || '')
      );
      if (topH) {
        if (displayName) topH.textContent = `${displayName} — Print Center`;
        attachLogoToHeading(topH, brand.logo, 'fb-header-logo-sm');
      }
      brandPrintSheets(brand, subText);
      return;
    }

    // F) CERTIFICATES PAGE (certificates.html)
    if (isCert) {
      const topH = Array.from(document.querySelectorAll('h1, h2')).find(el =>
        /Certificate Generator/i.test(el.textContent || '')
      );
      if (topH) {
        if (displayName && !topH.textContent.includes(displayName)) {
          topH.textContent = `${displayName} — Digital Certificates`;
        }
        attachLogoToHeading(topH, brand.logo, 'fb-header-logo-sm');
      }
      brandCertificates(brand, subText);
    }
  }

  function brandPrintSheets(brand, subText) {
    if (!isPrint) return;
    const candidates = Array.from(document.querySelectorAll('h1, h2, h3, div')).filter(el => {
      if (el.children.length > 0) return false;
      const t = (el.textContent || '').trim();
      return /^(ARTS FEST PORTAL|SPORTS MEET PORTAL|SPORTS MEET)$/i.test(t) ||
             (brand.name && t.toUpperCase() === brand.name.toUpperCase() && !el.closest('.no-print'));
    });

    candidates.forEach(el => {
      if (brand.name) el.textContent = brand.name.toUpperCase();
      const parent = el.parentElement;
      if (!parent) return;

      let logoEl = parent.querySelector('.fb-print-logo');
      if (brand.logo) {
        if (!logoEl) {
          logoEl = document.createElement('img');
          logoEl.className = 'fb-print-logo';
          logoEl.alt = 'Festival Logo';
          parent.insertBefore(logoEl, el);
        }
        logoEl.src = brand.logo;
      } else if (logoEl) {
        logoEl.remove();
      }

      if (subText) {
        let subEl = parent.querySelector('.fb-print-sub');
        if (!subEl) {
          subEl = document.createElement('div');
          subEl.className = 'fb-print-sub';
          subEl.style.cssText = 'font-size:12px;font-weight:700;color:#475569;margin:2px 0 8px;letter-spacing:0.06em;text-transform:uppercase;';
          el.insertAdjacentElement('afterend', subEl);
        }
        subEl.textContent = subText;
      }
    });
  }

  function brandCertificates(brand, subText) {
    if (!isCert) return;

    // 1. Replace any default "ARTS FEST PORTAL" text inside certificates
    document.querySelectorAll('h1, h2, h3, h4, p, div, span').forEach(el => {
      if (el.children.length > 0) return;
      const t = (el.textContent || '').trim();
      if (/^(ARTS FEST PORTAL|SPORTS MEET PORTAL)$/i.test(t) && brand.name) {
        el.textContent = brand.name;
      }
    });

    // 2. Find rendered certificate cards and insert logo at the top of each certificate
    const certCards = Array.from(document.querySelectorAll('.certificate, .cert-card, .cert-page, .cert-sheet, [class*="cert-"]'))
      .filter(el => /Certificate of/i.test(el.textContent || '') && el.offsetWidth > 320);

    // Fallback detection if certificates don't have a "cert" class name
    const targets = certCards.length > 0
      ? certCards.filter(el => !certCards.some(other => other !== el && el.contains(other)))
      : Array.from(document.querySelectorAll('div')).filter(el => {
          const txt = el.textContent || '';
          if (!/Certificate of (Merit|Participation)/i.test(txt)) return false;
          if (!/Signatory|Convener|Principal|Chairman|awarded to|presented to/i.test(txt)) return false;
          if (el.querySelector('select, input')) return false;
          return el.offsetWidth > 420;
        });

    const leafCerts = targets.filter(el => !targets.some(other => other !== el && el.contains(other)));

    leafCerts.forEach(card => {
      // Find the inner border box if certificate has a decorative frame
      const inner = card.querySelector('.cert-inner, .border-double, .border-4, .border-2') || card;

      // Replace standalone emoji badge (like 🏆 / 🎓) at top if logo is uploaded
      const firstChild = inner.firstElementChild;
      if (brand.logo && firstChild && firstChild.children.length === 0 && firstChild.textContent.trim().length <= 4) {
        firstChild.style.display = 'none';
      }

      let wrap = inner.querySelector('.fb-cert-brand-wrap');
      if (!brand.logo) {
        if (wrap) wrap.remove();
        return;
      }

      if (!wrap) {
        wrap = document.createElement('div');
        wrap.className = 'fb-cert-brand-wrap';
        inner.insertBefore(wrap, inner.firstChild);
      }

      const alreadyHasName = brand.name && inner.textContent.toLowerCase().includes(brand.name.toLowerCase());
      wrap.innerHTML = `
        <img src="${brand.logo}" alt="Logo" class="fb-cert-logo" />
        ${(!alreadyHasName && brand.name) ? `<div class="fb-cert-festname">${esc(brand.name)}</div>` : ''}
        ${(!alreadyHasName && subText) ? `<div style="font-size:11px;color:#475569;font-weight:600;">${esc(subText)}</div>` : ''}
      `;
    });
  }

  function startDynamicObserver() {
    if (!isCert && !isPrint) return;
    let t = null;
    const obs = new MutationObserver(() => {
      clearTimeout(t);
      t = setTimeout(() => {
        const brand = getActiveBrand(activeWing);
        const subText = [brand.venue, brand.year].filter(Boolean).join(' • ');
        if (isPrint) brandPrintSheets(brand, subText);
        if (isCert) brandCertificates(brand, subText);
      }, 150);
    });
    if (document.body) obs.observe(document.body, { childList: true, subtree: true });
  }

  async function boot() {
    injectStyles();
    await fetchBranding();
    applySiteBranding();
    if (isAdmin) {
      mountAdminLogoUploader();
      setTimeout(mountAdminLogoUploader, 500);
    }
    startDynamicObserver();
    setTimeout(applySiteBranding, 500);
    setTimeout(applySiteBranding, 1400);

    if (isAdmin && typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        if (session) {
          fetchBranding().then(() => {
            mountAdminLogoUploader();
            applySiteBranding();
          });
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();