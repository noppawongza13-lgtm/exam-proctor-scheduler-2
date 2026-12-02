import { icon } from '../ui/icons.js';

/**
 * หน้าต่างเข้าสู่ระบบหลัก (BRU SSO สำหรับอาจารย์/บุคลากร + สลับเข้าหน้าแอดมิน)
 */
export function renderLoginModal(appState, view) {
  const isAdminMode = view.loginMode === 'admin';

  return `
    <div class="modal-overlay" id="login-modal-overlay" style="position: fixed; inset: 0; background: rgba(26, 13, 46, 0.62); display: flex; align-items: center; justify-content: center; z-index: 9999; backdrop-filter: blur(4px); padding: 16px;">
      <div class="modal-content" style="max-width: 440px; width: 100%; border-radius: 16px; background: #ffffff; box-shadow: 0 25px 50px -12px rgba(26, 13, 46, 0.35); overflow: hidden; animation: modalFadeIn 0.2s ease-out;">

        <!-- Top Brand Banner -->
        <div style="background: linear-gradient(135deg, #2D1445 0%, #3B1F54 60%, #4A2868 100%); padding: 22px 24px 20px; position: relative; color: #ffffff; border-bottom: 3px solid ${isAdminMode ? '#E5A823' : '#6E4990'};">
          <button type="button" id="btn-close-login-modal" aria-label="ปิดหน้าต่าง" style="position: absolute; top: 14px; right: 14px; width: 32px; height: 32px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.22); background: rgba(255,255,255,0.1); color: #ffffff; display: inline-flex; align-items: center; justify-content: center; cursor: pointer;">
            ${icon('close', 16)}
          </button>

          <div style="display: flex; align-items: center; gap: 14px;">
            <div style="width: 46px; height: 46px; border-radius: 12px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; ${isAdminMode ? 'background: #E5A823; color: #1A0D2E;' : 'background: rgba(255,255,255,0.14); color: #E5A823; border: 1px solid rgba(229,168,35,0.45);'}">
              ${icon(isAdminMode ? 'shield' : 'user', 24)}
            </div>
            <div>
              <div style="font-size: 11px; font-weight: 700; letter-spacing: 0.6px; text-transform: uppercase; color: #FDE047; margin-bottom: 2px;">
                ${isAdminMode ? 'ADMINISTRATOR PORTAL' : 'BURIRAM RAJABHAT UNIVERSITY • BRU SSO'}
              </div>
              <h3 style="margin: 0; font-size: 18px; font-weight: 700; color: #ffffff; line-height: 1.25;">
                ${isAdminMode ? 'เข้าสู่ระบบผู้ดูแลระบบ (Admin)' : 'เข้าสู่ระบบอาจารย์ / บุคลากร'}
              </h3>
              <p style="margin: 3px 0 0; font-size: 12.5px; color: rgba(255,255,255,0.82);">
                ${isAdminMode ? 'สำหรับผู้ดูแลระบบศูนย์สอบ ETMS เพื่อจัดการข้อมูลและตารางสอบ' : 'เข้าสู่ระบบด้วยบัญชี BRU SSO เพื่อตรวจสอบตารางคุมสอบและแจ้งวันสะดวก'}
              </p>
            </div>
          </div>
        </div>

        <!-- Form Body -->
        <form id="form-bru-login" style="padding: 22px 24px 18px; display: flex; flex-direction: column; gap: 15px;">
          <!-- Error Alert -->
          <div id="login-error-alert" style="display: none; padding: 10px 12px; border-radius: 8px; background: #FEF2F2; border: 1px solid #FECACA; color: #B91C1C; font-size: 13px; font-weight: 600; align-items: center; gap: 8px;">
            <span style="display: inline-flex; flex-shrink: 0;">${icon('alert-circle', 16)}</span>
            <span id="login-error-text">ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง</span>
          </div>

          <!-- Top Field: Username -->
          <div class="form-group" style="margin: 0;">
            <label for="input-login-username" style="display: block; font-size: 13.5px; font-weight: 700; color: var(--text-main, #1E1B4B); margin-bottom: 6px;">
              ${isAdminMode ? 'รหัสผู้ดูแลระบบ (Admin ID)' : 'รหัสพนักงาน / ชื่อผู้ใช้งาน BRU SSO'}
            </label>
            <div style="position: relative;">
              <span style="position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: var(--text-muted, #5B5370); display: inline-flex;">
                ${icon(isAdminMode ? 'shield' : 'user', 16)}
              </span>
              <input type="text" id="input-login-username" name="username" autocomplete="username" required
                placeholder="${isAdminMode ? 'กรอกรหัสผู้ดูแลระบบ' : 'เช่น 100199 หรือ teacher'}"
                style="width: 100%; box-sizing: border-box; padding: 10px 12px 10px 38px; border: 1.5px solid var(--border-subtle, #E3E0EB); border-radius: 9px; font-size: 14px; outline: none; font-family: inherit; transition: border-color 0.15s;">
            </div>
          </div>

          <!-- Bottom Field: Password -->
          <div class="form-group" style="margin: 0;">
            <label for="input-login-password" style="display: block; font-size: 13.5px; font-weight: 700; color: var(--text-main, #1E1B4B); margin-bottom: 6px;">
              รหัสผ่าน (Password)
            </label>
            <div style="position: relative;">
              <span style="position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: var(--text-muted, #5B5370); display: inline-flex;">
                ${icon('lock', 16)}
              </span>
              <input type="password" id="input-login-password" name="password" autocomplete="current-password" required
                placeholder="${isAdminMode ? 'กรอกรหัสผ่านผู้ดูแลระบบ' : 'กรอกรหัสผ่าน BRU SSO'}"
                style="width: 100%; box-sizing: border-box; padding: 10px 42px 10px 38px; border: 1.5px solid var(--border-subtle, #E3E0EB); border-radius: 9px; font-size: 14px; outline: none; font-family: inherit; transition: border-color 0.15s;">
              <button type="button" id="btn-toggle-login-password" aria-label="แสดง/ซ่อนรหัสผ่าน" style="position: absolute; right: 10px; top: 50%; transform: translateY(-50%); background: transparent; border: none; color: var(--text-muted, #5B5370); cursor: pointer; padding: 4px; display: inline-flex;">
                ${icon('eye', 16)}
              </button>
            </div>
          </div>

          <!-- Submit Button -->
          <button type="submit" id="btn-submit-login" style="width: 100%; padding: 11px 16px; border-radius: 9px; border: none; font-size: 14.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 8px; transition: all 0.15s; ${isAdminMode ? 'background: #E5A823; color: #1A0D2E; box-shadow: 0 3px 10px rgba(229, 168, 35, 0.3);' : 'background: #3B1F54; color: #ffffff; box-shadow: 0 3px 10px rgba(59, 31, 84, 0.25);'}">
            ${icon(isAdminMode ? 'shield' : 'lock', 16)}
            <span id="btn-submit-login-text">${isAdminMode ? 'เข้าสู่ระบบผู้ดูแลระบบ (Admin)' : 'เข้าสู่ระบบอาจารย์ / บุคลากร'}</span>
          </button>

          ${!isAdminMode ? `
            <!-- Test Teacher Account Helper Box -->
            <div style="background: #F5F2F9; border: 1px dashed #D5C7E6; border-radius: 10px; padding: 10px 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
              <div style="font-size: 12px; color: #3B1F54; line-height: 1.4;">
                <div style="font-weight: 700;">บัญชีทดลองสำหรับดูหน้าอาจารย์:</div>
                <div style="color: #5B5370;">Username: <strong style="color: #3B1F54;">teacher</strong> &bull; Password: <strong style="color: #3B1F54;">1234</strong></div>
              </div>
              <button type="button" id="btn-fill-demo-teacher" style="background: #ffffff; color: #3B1F54; border: 1px solid #D5C7E6; border-radius: 7px; padding: 5px 10px; font-size: 12px; font-weight: 700; cursor: pointer; white-space: nowrap;">
                กรอกทดลองอาจารย์
              </button>
            </div>
          ` : ''}
        </form>

        <!-- Bottom Switch Link -->
        <div style="padding: 13px 24px 16px; background: #F9F8FC; border-top: 1px solid #E3E0EB; text-align: center;">
          ${isAdminMode ? `
            <button type="button" id="btn-switch-login-mode" style="background: transparent; border: none; color: #3B1F54; font-size: 13px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; padding: 2px 6px;">
              ${icon('chevron-left', 14)}
              <span>กลับไปหน้าเข้าสู่ระบบสำหรับอาจารย์ / บุคลากร</span>
            </button>
          ` : `
            <div style="display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 13px; color: #5B5370;">
              <span>สำหรับผู้ดูแลระบบศูนย์สอบ:</span>
              <button type="button" id="btn-switch-login-mode" style="background: transparent; border: none; color: #3B1F54; font-size: 13px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; text-decoration: underline; padding: 2px 4px;">
                <span>เข้าสู่ระบบแอดมิน (Admin Login)</span>
                ${icon('chevron-right', 14)}
              </button>
            </div>
          `}
        </div>

      </div>
    </div>
  `;
}

/**
 * จัดการ Event ของหน้าต่าง Login
 */
export function attachLoginModalEvents(root, appState, view) {
  const overlay = root.querySelector('#login-modal-overlay');
  if (!overlay) return;

  const closeModal = () => {
    view.activeModal = null;
    view.loginMode = 'teacher';
    view.render();
  };

  const closeBtn = root.querySelector('#btn-close-login-modal');
  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeModal();
  });

  // Focus input on mount
  const userInput = root.querySelector('#input-login-username');
  const passInput = root.querySelector('#input-login-password');
  if (userInput) setTimeout(() => userInput.focus(), 40);

  // Show/Hide Password toggle
  const togglePassBtn = root.querySelector('#btn-toggle-login-password');
  if (togglePassBtn && passInput) {
    togglePassBtn.addEventListener('click', () => {
      const isHidden = passInput.type === 'password';
      passInput.type = isHidden ? 'text' : 'password';
      togglePassBtn.innerHTML = icon(isHidden ? 'eye-off' : 'eye', 16);
    });
  }

  // Autofill Demo Teacher
  const demoBtn = root.querySelector('#btn-fill-demo-teacher');
  if (demoBtn && userInput && passInput) {
    demoBtn.addEventListener('click', () => {
      userInput.value = 'teacher';
      passInput.value = '1234';
      const errBox = root.querySelector('#login-error-alert');
      if (errBox) errBox.style.display = 'none';
      passInput.focus();
    });
  }

  // Switch between Teacher Mode and Admin Mode
  const switchBtn = root.querySelector('#btn-switch-login-mode');
  if (switchBtn) {
    switchBtn.addEventListener('click', () => {
      view.loginMode = view.loginMode === 'admin' ? 'teacher' : 'admin';
      const modalRoot = root.querySelector('#modal-root');
      if (modalRoot) {
        modalRoot.innerHTML = renderLoginModal(appState, view);
        attachLoginModalEvents(root, appState, view);
      }
    });
  }

  // Handle Login Form Submit
  const form = root.querySelector('#form-bru-login');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = (userInput?.value || '').trim();
      const password = passInput?.value || '';
      const errBox = root.querySelector('#login-error-alert');
      const errText = root.querySelector('#login-error-text');
      const submitBtn = root.querySelector('#btn-submit-login');
      const submitText = root.querySelector('#btn-submit-login-text');

      if (!username || !password) {
        if (errText) errText.textContent = 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน';
        if (errBox) errBox.style.display = 'flex';
        return;
      }

      if (errBox) errBox.style.display = 'none';
      if (submitBtn) submitBtn.disabled = true;
      const origLabel = submitText ? submitText.textContent : '';
      if (submitText) submitText.textContent = 'กำลังตรวจสอบข้อมูล...';

      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username,
            password,
            loginType: view.loginMode === 'admin' ? 'admin' : 'teacher'
          })
        });

        const data = await res.json();
        if (!res.ok || !data.ok || !data.user) {
          if (errText) errText.textContent = data.error || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง';
          if (errBox) errBox.style.display = 'flex';
          if (submitBtn) submitBtn.disabled = false;
          if (submitText) submitText.textContent = origLabel;
          return;
        }

        // Save profile on user if needed for SSO users not yet in proctors pool
        const userSession = {
          ...data.user,
          profile: data.profile || null
        };
        appState.setCurrentUser(userSession);
        view.activeModal = null;
        view.loginMode = 'teacher';
        view.currentTab = userSession.role === 'admin' ? 'dashboard' : 'my-profile';
        view.showToast(`ยินดีต้อนรับ ${userSession.name}`, 'success');
        view.render();
      } catch (err) {
        if (errText) errText.textContent = 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ยืนยันตัวตนได้';
        if (errBox) errBox.style.display = 'flex';
        if (submitBtn) submitBtn.disabled = false;
        if (submitText) submitText.textContent = origLabel;
      }
    });
  }
}
