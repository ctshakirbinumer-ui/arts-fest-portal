// admin-account.js - Custom Username Login (no email required) + Instant Username & Password Change
(function () {
  const path = window.location.pathname.toLowerCase();
  const isAdminPage = path.includes('admin');
  const isPortalPage = path.includes('portal');
  if (!isAdminPage && !isPortalPage) return;

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function notify(msg, isError = false) {
    if (typeof showToast === 'function') showToast(msg, isError);
    else alert(msg);
  }

  // 1. Patch Supabase signInWithPassword so normal usernames (like "admin") work on both /portal and /admin.html
  function patchSupabaseLogin() {
    if (typeof db === 'undefined' || !db.auth || db.auth.__usernamePatched) return;
    const origSignIn = db.auth.signInWithPassword.bind(db.auth);

    db.auth.signInWithPassword = async function (creds) {
      if (creds && creds.email && !String(creds.email).includes('@')) {
        const cleanUser = String(creds.email).trim();
        const { data: resolvedEmail, error } = await db.rpc('resolve_admin_username', {
          p_username: cleanUser
        });
        if (error || !resolvedEmail) {
          return {
            data: { user: null, session: null },
            error: { message: 'Invalid username or password.' }
          };
        }
        creds = Object.assign({}, creds, { email: resolvedEmail });
      }
      return origSignIn(creds);
    };
    db.auth.__usernamePatched = true;
  }

  // 2. Allow typing a plain username (without @) in login forms on /portal and /admin.html
  function patchLoginInputs() {
    const emailInputs = document.querySelectorAll('input[type="email"]');
    emailInputs.forEach(inp => {
      if (inp.closest('#aaModalWrap')) return;
      inp.type = 'text';
      inp.setAttribute('autocomplete', 'username');
      inp.setAttribute('placeholder', 'Username (e.g. admin) or Email');

      const parent = inp.parentElement;
      const lbl = (inp.id && document.querySelector(`label[for="${inp.id}"]`)) ||
                  (parent && parent.querySelector('label'));
      if (lbl && /email|ഇമെയിൽ/i.test(lbl.textContent)) {
        lbl.textContent = 'Admin Username (or Email)';
      }
    });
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
        max-width: 480px;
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
      .aa-field { margin-bottom: 12px; }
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
    const uTab = document.getElementById('aaPanelUser');
    const pTab = document.getElementById('aaPanelPwd');
    const bUser = document.getElementById('aaTabUser');
    const bPwd = document.getElementById('aaTabPwd');
    if (!pTab || !uTab) return;

    const showPwd = tab === 'pwd';
    uTab.style.display = showPwd ? 'none' : 'block';
    pTab.style.display = showPwd ? 'block' : 'none';
    bUser.className = 'aa-tab-btn' + (showPwd ? '' : ' active');
    bPwd.className = 'aa-tab-btn' + (showPwd ? ' active' : '');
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

    let currentUsername = 'admin';
    try {
      const { data: row } = await db
        .from('admin_usernames')
        .select('username')
        .eq('user_id', user.id)
        .maybeSingle();
      if (row && row.username) currentUsername = row.username;
    } catch (_) {}

    const existing = document.getElementById('aaModalWrap');
    if (existing) existing.remove();

    const wrap = document.createElement('div');
    wrap.id = 'aaModalWrap';
    wrap.className = 'aa-backdrop';
    wrap.innerHTML = `
      <div class="aa-card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:14px;">
          <div>
            <h3 style="margin:0;font-size:18px;font-weight:900;">🔐 Admin Security Settings</h3>
            <p style="margin:4px 0 0;font-size:12px;opacity:0.8;">
              Current Username: <strong id="aaCurrentUserBadge" style="color:#4f46e5;">${esc(currentUsername)}</strong>
            </p>
          </div>
          <button type="button" onclick="document.getElementById('aaModalWrap').remove()"
            style="border:none;background:#e2e8f0;color:#0f172a;width:32px;height:32px;border-radius:999px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div class="aa-tabs">
          <button id="aaTabUser" type="button" class="aa-tab-btn active" onclick="aaSwitchTab('user')">👤 Change Username</button>
          <button id="aaTabPwd" type="button" class="aa-tab-btn" onclick="aaSwitchTab('pwd')">🔑 Change Password</button>
        </div>

        <!-- TAB 1: CHANGE USERNAME (INSTANT, NO EMAIL NEEDED) -->
        <form id="aaPanelUser" onsubmit="aaHandleUsernameUpdate(event)">
          <div class="aa-field">
            <label class="aa-label">New Username (letters, numbers, _ or - only)</label>
            <input id="aaNewUsername" class="aa-input" style="padding-right:12px;" type="text" required minlength="3"
              value="${esc(currentUsername)}" placeholder="e.g. festadmin, convener2026" />
          </div>

          <div class="aa-field">
            <label class="aa-label">Current Password (for verification)</label>
            <div class="aa-input-wrap">
              <input id="aaCurPwdUser" class="aa-input" type="password" required placeholder="Enter your current password" />
              <button type="button" class="aa-eye" onclick="aaToggleEye('aaCurPwdUser', this)">👁️</button>
            </div>
          </div>

          <p style="font-size:11px;opacity:0.75;margin:0 0 12px;line-height:1.45;">
            ⚡ Updates instantly! Next time you log in at <code>/portal</code>, simply enter this new Username and your Password.
          </p>

          <button id="aaSaveUserBtn" type="submit" class="aa-btn" style="background:#059669;">💾 Update Username</button>
          <div id="aaUserMsg" class="aa-msg"></div>
        </form>

        <!-- TAB 2: CHANGE PASSWORD -->
        <form id="aaPanelPwd" style="display:none;" onsubmit="aaHandlePasswordUpdate(event)">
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
      </div>
    `;
    document.body.appendChild(wrap);
  };

  window.aaHandleUsernameUpdate = async function (e) {
    e.preventDefault();
    clearMsg('aaUserMsg');

    const newUsername = document.getElementById('aaNewUsername').value.trim();
    const curPwd = document.getElementById('aaCurPwdUser').value;
    const btn = document.getElementById('aaSaveUserBtn');

    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(newUsername)) {
      showMsg('aaUserMsg', 'Username must be 3–32 characters (letters, numbers, dot, _ or - only, no spaces).', true);
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Updating Username...';

    try {
      const { data: userData } = await db.auth.getUser();
      const user = userData && userData.user;
      if (!user || !user.email) throw new Error('Active admin session not found.');

      // 1. Verify current password
      const { error: verifyErr } = await db.auth.signInWithPassword({ email: user.email, password: curPwd });
      if (verifyErr) throw new Error('Current password is incorrect.');

      // 2. Save new username instantly
      const { error: upsErr } = await db
        .from('admin_usernames')
        .upsert(
          {
            user_id: user.id,
            username: newUsername,
            email: user.email,
            updated_at: new Date().toISOString()
          },
          { onConflict: 'user_id' }
        );

      if (upsErr) {
        if (String(upsErr.message || '').toLowerCase().includes('duplicate')) {
          throw new Error('This username is already taken.');
        }
        throw upsErr;
      }

      document.getElementById('aaCurPwdUser').value = '';
      const badge = document.getElementById('aaCurrentUserBadge');
      if (badge) badge.textContent = newUsername;

      showMsg('aaUserMsg', `✅ Username changed to "${newUsername}"! You can log in with "${newUsername}" immediately.`, false);
      notify('Admin username updated to: ' + newUsername);
    } catch (err) {
      showMsg('aaUserMsg', 'Error: ' + err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = '💾 Update Username';
    }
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
    patchSupabaseLogin();
    patchLoginInputs();
    setTimeout(patchLoginInputs, 300);

    if (isAdminPage) {
      injectStyles();
      setTimeout(syncAuthButton, 250);
      if (typeof db !== 'undefined' && db.auth) {
        db.auth.onAuthStateChange((_e, session) => {
          setTimeout(() => renderButton(Boolean(session)), 150);
        });
      }
    }
  }

  patchSupabaseLogin();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();