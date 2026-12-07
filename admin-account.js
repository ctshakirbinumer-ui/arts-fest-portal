// admin-account.js - Supports simple Usernames (e.g. "admin") OR Emails + Password/Username updates
(function () {
  const path = window.location.pathname.toLowerCase();
  const isAdminPage = path.includes('admin');
  const isPortalPage = path.includes('portal');
  if (!isAdminPage && !isPortalPage) return;

  const VIRTUAL_DOMAIN = '@fest.app';

  function toAuthEmail(input) {
    const clean = String(input || '').trim().toLowerCase();
    if (!clean) return '';
    if (clean.includes('@')) return clean;
    return clean.replace(/\s+/g, '') + VIRTUAL_DOMAIN;
  }

  function toDisplayId(email) {
    const clean = String(email || '').trim();
    if (clean.toLowerCase().endsWith(VIRTUAL_DOMAIN)) {
      return clean.slice(0, -VIRTUAL_DOMAIN.length);
    }
    return clean;
  }

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else alert(msg);
  }

  // Upgrade login inputs on admin.html & portal.html so plain usernames work without "@"
  function upgradeLoginInputs() {
    document.querySelectorAll('input[type="email"]').forEach(inp => {
      if (inp.id === 'aaNewEmail') return;
      inp.type = 'text';
      inp.setAttribute('autocapitalize', 'none');
      inp.setAttribute('spellcheck', 'false');
      if (inp.placeholder && inp.placeholder.includes('@')) {
        inp.placeholder = 'Username or Email (e.g. admin)';
      }
    });
  }

  // Intercept Supabase signInWithPassword so plain usernames automatically work everywhere
  let authPatched = false;
  function patchSupabaseAuth() {
    if (authPatched || typeof db === 'undefined' || !db.auth) return;
    authPatched = true;
    const origSignIn = db.auth.signInWithPassword.bind(db.auth);
    db.auth.signInWithPassword = function (creds) {
      if (creds && typeof creds.email === 'string') {
        creds = Object.assign({}, creds, { email: toAuthEmail(creds.email) });
      }
      return origSignIn(creds);
    };
  }

  function injectStyles() {
    if (document.getElementById('adminAccountStyles')) return;
    const style = document.createElement('style');
    style.id = 'adminAccountStyles';
    style.textContent = `
      .aa-backdrop {
        position: fixed;
        inset: 0;
        z-index: 10050;
        background: rgba(2, 6, 23, 0.72);
        backdrop-filter: blur(6px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        font-family: system-ui, -apple-system, sans-serif;
      }
      .aa-card {
        background: #ffffff;
        color: #0f172a;
        width: 100%;
        max-width: 500px;
        max-height: 90vh;
        overflow-y: auto;
        border-radius: 20px;
        box-shadow: 0 25px 60px rgba(0, 0, 0, 0.45);
        padding: 22px;
      }
      body.fest-dark .aa-card {
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
      }
      .aa-tabs {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
        background: rgba(100, 116, 139, 0.14);
        padding: 4px;
        border-radius: 12px;
        margin-bottom: 16px;
      }
      .aa-tab-btn {
        border: none;
        padding: 9px 10px;
        border-radius: 9px;
        font-size: 12px;
        font-weight: 800;
        cursor: pointer;
        background: transparent;
        color: inherit;
        opacity: 0.75;
      }
      .aa-tab-btn.active {
        background: #4f46e5;
        color: #ffffff;
        opacity: 1;
      }
      .aa-field {
        margin-bottom: 12px;
      }
      .aa-label {
        display: block;
        font-size: 12px;
        font-weight: 700;
        margin-bottom: 5px;
        opacity: 0.85;
      }
      .aa-input-wrap {
        position: relative;
        display: flex;
        align-items: center;
      }
      .aa-input {
        width: 100%;
        border: 1.5px solid #cbd5e1;
        border-radius: 11px;
        padding: 10px 38px 10px 12px;
        font-size: 13px;
        outline: none;
        box-sizing: border-box;
        background: #ffffff;
        color: #0f172a;
      }
      .aa-input:focus { border-color: #4f46e5; }
      body.fest-dark .aa-input {
        background: #1e293b;
        color: #f8fafc;
        border-color: #334155;
      }
      .aa-eye {
        position: absolute;
        right: 10px;
        border: none;
        background: transparent;
        cursor: pointer;
        font-size: 15px;
        padding: 2px;
      }
      .aa-btn {
        width: 100%;
        border: none;
        border-radius: 12px;
        padding: 11px 16px;
        font-size: 13px;
        font-weight: 800;
        color: #ffffff;
        background: #4f46e5;
        cursor: pointer;
      }
      .aa-btn:hover { background: #4338ca; }
      .aa-btn:disabled { opacity: 0.6; cursor: not-allowed; }
      .aa-msg {
        margin-top: 10px;
        padding: 10px 12px;
        border-radius: 10px;
        font-size: 12px;
        font-weight: 700;
        display: none;
        line-height: 1.45;
      }
      .aa-msg.ok {
        display: block;
        background: #ecfdf5;
        color: #065f46;
        border: 1px solid #a7f3d0;
      }
      .aa-msg.err {
        display: block;
        background: #fef2f2;
        color: #b91c1c;
        border: 1px solid #fecaca;
      }
      @media print {
        #aaSecurityBtn, #aaFallbackBar { display: none !important; }
      }
    `;
    document.head.appendChild(style);
  }

  function showMsg(id, text, isError) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'aa-msg ' + (isError ? 'err' : 'ok');
  }

  function clearMsg(id) {
    const el = document.getElementById(id);
    if (el) { el.textContent = ''; el.className = 'aa-msg'; }
  }

  window.aaToggleEye = function (inputId, btn) {
    const inp = document.getElementById(inputId);
    if (!inp) return;
    const isPwd = inp.type === 'password';
    inp.type = isPwd ? 'text' : 'password';
    btn.textContent = isPwd ? '🙈' : '👁️';
  };

  window.aaSwitchTab = function (tab) {
    const pTab = document.getElementById('aaPanelPwd');
    const uTab = document.getElementById('aaPanelUser');
    const bPwd = document.getElementById('aaTabPwd');
    const bUser = document.getElementById('aaTabUser');
    if (!pTab || !uTab) return;

    const showUser = tab === 'user';
    pTab.style.display = showUser ? 'none' : 'block';
    uTab.style.display = showUser ? 'block' : 'none';
    bPwd.className = 'aa-tab-btn' + (showUser ? '' : ' active');
    bUser.className = 'aa-tab-btn' + (showUser ? ' active' : '');
  };

  window.aaOpenAccountModal = async function () {
    if (typeof db === 'undefined' || !db.auth) {
      notify('Database connection not ready.', true);
      return;
    }

    const { data } = await db.auth.getUser();
    const user = data && data.user;
    if (!user) {
      notify('Please sign in as Admin first.', true);
      return;
    }

    const existing = document.getElementById('aaModalWrap');
    if (existing) existing.remove();

    const currentLoginId = toDisplayId(user.email || '');
    const currentName = (user.user_metadata && (user.user_metadata.username || user.user_metadata.full_name)) || 'Admin';

    const wrap = document.createElement('div');
    wrap.id = 'aaModalWrap';
    wrap.className = 'aa-backdrop';
    wrap.innerHTML = `
      <div class="aa-card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:14px;">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:900;">🔐 Admin Account & Security</h3>
            <p style="margin:3px 0 0;font-size:12px;opacity:0.75;">
              Current Login Username: <strong>${esc(currentLoginId)}</strong>
            </p>
          </div>
          <button type="button" onclick="document.getElementById('aaModalWrap').remove()"
            style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div class="aa-tabs">
          <button id="aaTabPwd" type="button" class="aa-tab-btn active" onclick="aaSwitchTab('pwd')">🔑 Change Password</button>
          <button id="aaTabUser" type="button" class="aa-tab-btn" onclick="aaSwitchTab('user')">👤 Change Username</button>
        </div>

        <!-- TAB 1: CHANGE PASSWORD -->
        <form id="aaPanelPwd" onsubmit="aaHandlePasswordUpdate(event)">
          <div class="aa-field">
            <label class="aa-label">Current Password</label>
            <div class="aa-input-wrap">
              <input id="aaCurPwd1" class="aa-input" type="password" required placeholder="Enter current password" />
              <button type="button" class="aa-eye" onclick="aaToggleEye('aaCurPwd1', this)">👁️</button>
            </div>
          </div>

          <div class="aa-field">
            <label class="aa-label">New Password (minimum 6 characters)</label>
            <div class="aa-input-wrap">
              <input id="aaNewPwd" class="aa-input" type="password" required minlength="6" placeholder="Enter new password" />
              <button type="button" class="aa-eye" onclick="aaToggleEye('aaNewPwd', this)">👁️</button>
            </div>
          </div>

          <div class="aa-field">
            <label class="aa-label">Confirm New Password</label>
            <div class="aa-input-wrap">
              <input id="aaConfPwd" class="aa-input" type="password" required minlength="6" placeholder="Re-enter new password" />
              <button type="button" class="aa-eye" onclick="aaToggleEye('aaConfPwd', this)">👁️</button>
            </div>
          </div>

          <button id="aaSavePwdBtn" type="submit" class="aa-btn">🔑 Update Password</button>
          <div id="aaPwdMsg" class="aa-msg"></div>
        </form>

        <!-- TAB 2: CHANGE USERNAME (NO EMAIL NEEDED) -->
        <form id="aaPanelUser" style="display:none;" onsubmit="aaHandleProfileUpdate(event)">
          <div class="aa-field">
            <label class="aa-label">New Login Username (e.g. admin, shakir, fest2026)</label>
            <input id="aaNewEmail" class="aa-input" style="padding-right:12px;" type="text" required autocapitalize="none" spellcheck="false"
              value="${esc(currentLoginId)}" placeholder="e.g. admin" />
          </div>

          <div class="aa-field">
            <label class="aa-label">Admin Display Name</label>
            <input id="aaDisplayName" class="aa-input" style="padding-right:12px;" type="text" required
              value="${esc(currentName)}" placeholder="e.g. Fest Convener" />
          </div>

          <div class="aa-field">
            <label class="aa-label">Confirm Current Password</label>
            <div class="aa-input-wrap">
              <input id="aaCurPwd2" class="aa-input" type="password" required placeholder="Enter your current password" />
              <button type="button" class="aa-eye" onclick="aaToggleEye('aaCurPwd2', this)">👁️</button>
            </div>
          </div>

          <button id="aaSaveUserBtn" type="submit" class="aa-btn" style="background:#059669;">💾 Save New Username</button>
          <div id="aaUserMsg" class="aa-msg"></div>
        </form>
      </div>
    `;
    document.body.appendChild(wrap);
  };

  window.aaHandlePasswordUpdate = async function (e) {
    e.preventDefault();
    clearMsg('aaPwdMsg');

    const curPwd = document.getElementById('aaCurPwd1').value;
    const newPwd = document.getElementById('aaNewPwd').value;
    const confPwd = document.getElementById('aaConfPwd').value;
    const btn = document.getElementById('aaSavePwdBtn');

    if (newPwd.length < 6) {
      showMsg('aaPwdMsg', 'New password must be at least 6 characters long.', true);
      return;
    }
    if (newPwd !== confPwd) {
      showMsg('aaPwdMsg', 'New password and Confirm password do not match.', true);
      return;
    }
    if (curPwd === newPwd) {
      showMsg('aaPwdMsg', 'New password must be different from your current password.', true);
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Updating Password...';

    try {
      const { data: userData } = await db.auth.getUser();
      const email = userData && userData.user && userData.user.email;
      if (!email) throw new Error('Active admin session not found.');

      const { error: verifyErr } = await db.auth.signInWithPassword({ email, password: curPwd });
      if (verifyErr) throw new Error('Current password is incorrect.');

      const { error: updErr } = await db.auth.updateUser({ password: newPwd });
      if (updErr) throw updErr;

      document.getElementById('aaCurPwd1').value = '';
      document.getElementById('aaNewPwd').value = '';
      document.getElementById('aaConfPwd').value = '';

      showMsg('aaPwdMsg', '✅ Password updated successfully! Use your new password on your next login.', false);
      notify('Admin password updated successfully!');
    } catch (err) {
      showMsg('aaPwdMsg', 'Error: ' + err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = '🔑 Update Password';
    }
  };

  window.aaHandleProfileUpdate = async function (e) {
    e.preventDefault();
    clearMsg('aaUserMsg');

    const rawNewId = document.getElementById('aaNewEmail').value.trim();
    const newName = document.getElementById('aaDisplayName').value.trim();
    const curPwd = document.getElementById('aaCurPwd2').value;
    const btn = document.getElementById('aaSaveUserBtn');

    if (!rawNewId || rawNewId.length < 3) {
      showMsg('aaUserMsg', 'Please enter a username with at least 3 characters.', true);
      return;
    }

    const targetEmail = toAuthEmail(rawNewId);
    const displayUsername = toDisplayId(targetEmail);

    btn.disabled = true;
    btn.textContent = 'Saving Username...';

    try {
      const { data: userData } = await db.auth.getUser();
      const currentEmail = (userData && userData.user && userData.user.email || '').toLowerCase();
      if (!currentEmail) throw new Error('Active admin session not found.');

      // 1. Verify current password
      const { error: verifyErr } = await db.auth.signInWithPassword({ email: currentEmail, password: curPwd });
      if (verifyErr) throw new Error('Current password is incorrect.');

      // 2. Update username / login ID
      const payload = { data: { username: displayUsername, full_name: newName } };
      const idChanged = targetEmail !== currentEmail;
      if (idChanged) payload.email = targetEmail;

      const { data: updData, error: updErr } = await db.auth.updateUser(payload);
      if (updErr) throw updErr;

      document.getElementById('aaCurPwd2').value = '';

      if (idChanged && updData && updData.user && updData.user.new_email) {
        showMsg(
          'aaUserMsg',
          '⚠️ Supabase-ൽ "Confirm email" ഓൺ ആയി കിടക്കുന്നതിനാൽ പുതിയ യൂസർനെയിം പെൻഡിംഗിലാണ്. Supabase Dashboard → Authentication → Providers → Email എന്നതിൽ "Confirm email" ഓഫ് ചെയ്ത് Save അമർത്തുക.',
          true
        );
      } else {
        showMsg(
          'aaUserMsg',
          '✅ Username updated successfully! Next time log in using Username: "' + displayUsername + '"',
          false
        );
        notify('Admin username updated to "' + displayUsername + '"!');
      }
    } catch (err) {
      showMsg('aaUserMsg', 'Error: ' + err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = '💾 Save New Username';
    }
  };

  function renderButton(visible) {
    if (!isAdminPage) return;
    const existingBtn = document.getElementById('aaSecurityBtn');
    if (!visible) {
      if (existingBtn) existingBtn.remove();
      const fb = document.getElementById('aaFallbackBar');
      if (fb) fb.remove();
      return;
    }
    if (existingBtn) return;

    const btn = document.createElement('button');
    btn.id = 'aaSecurityBtn';
    btn.type = 'button';
    btn.onclick = window.aaOpenAccountModal;
    btn.textContent = '🔐 Admin Security';
    btn.style.cssText = 'padding:7px 13px;border:none;border-radius:10px;background:#d97706;color:#fff;font-size:12px;font-weight:700;cursor:pointer;';

    const powerBar = document.getElementById('msAdminPowerBar');
    if (powerBar) {
      powerBar.appendChild(btn);
      return;
    }

    let fb = document.getElementById('aaFallbackBar');
    if (!fb) {
      fb = document.createElement('div');
      fb.id = 'aaFallbackBar';
      fb.style.cssText = 'max-width:1280px;margin:10px auto 0;padding:0 16px;display:flex;justify-content:flex-end;font-family:system-ui,sans-serif;';
      const switcher = document.getElementById('festWingSwitcherBar');
      if (switcher && switcher.parentNode) {
        switcher.parentNode.insertBefore(fb, switcher.nextSibling);
      } else {
        document.body.insertBefore(fb, document.body.firstChild);
      }
    }
    fb.appendChild(btn);
  }

  async function syncAuthButton() {
    if (!isAdminPage || typeof db === 'undefined' || !db.auth) return;
    try {
      const { data } = await db.auth.getSession();
      renderButton(Boolean(data && data.session));
    } catch (_) {}
  }

  function boot() {
    injectStyles();
    upgradeLoginInputs();
    patchSupabaseAuth();

    setTimeout(() => {
      upgradeLoginInputs();
      patchSupabaseAuth();
      syncAuthButton();
    }, 250);

    if (typeof db !== 'undefined' && db.auth) {
      db.auth.onAuthStateChange((_e, session) => {
        setTimeout(() => renderButton(Boolean(session)), 150);
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();