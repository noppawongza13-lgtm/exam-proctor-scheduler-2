import { icon } from '../ui/icons.js';
import { getUniversityEmblem } from '../ui/visitor-portal.js';

/**
 * หน้าต่างเข้าสู่ระบบหลัก (BRU SSO สำหรับอาจารย์/บุคลากร + สลับเข้าหน้าแอดมิน)
 * ดีไซน์มินิมอลเรียบหรูตามธีม มหาวิทยาลัยราชภัฏบุรีรัมย์ (ม่วง-ทอง)
 */
export function renderLoginModal(appState, view, options = {}) {
  const isAdminMode = view.loginMode === 'admin';
  const standalone = Boolean(options.standalone);

  const formCardHtml = `
    <div class="login-card-clean" style="max-width: 440px; width: 100%; border-radius: 20px; background: #FFFFFF; box-shadow: 0 28px 60px -15px rgba(13, 5, 24, 0.55); overflow: hidden; animation: modalFadeIn 0.22s ease-out; padding: 24px 30px 22px; box-sizing: border-box; position: relative;">
      ${!standalone ? `
        <button type="button" id="btn-close-login-modal" aria-label="ปิดหน้าต่าง" style="position: absolute; top: 14px; right: 14px; width: 32px; height: 32px; border-radius: 999px; border: 1px solid #E5E1EE; background: #F8F7FC; color: #4A3F62; display: inline-flex; align-items: center; justify-content: center; cursor: pointer;">
          ${icon('close', 16)}
        </button>
      ` : ''}

      <!-- Clean Left-Aligned Header Typography -->
      <div style="margin-bottom: 14px;">
        <div style="display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; font-size: 10.5px; font-weight: 700; letter-spacing: 0.4px; margin-bottom: 8px; ${isAdminMode ? 'background: #FEF3C7; color: #92400E; border: 1px solid #F59E0B;' : 'background: #F3EFFA; color: #3B1F54; border: 1px solid #DDD3EE;'}">
          <span style="display: inline-flex;">${icon(isAdminMode ? 'shield' : 'lock', 11)}</span>
          <span>${isAdminMode ? 'ADMINISTRATOR ACCESS • ETMS' : 'BRU SSO AUTHENTICATION'}</span>
        </div>
        <h2 style="margin: 0 0 4px 0; font-size: 21px; font-weight: 800; color: #1E1330; line-height: 1.25; letter-spacing: -0.2px;">
          ${isAdminMode ? 'เข้าสู่ระบบผู้ดูแลศูนย์สอบ' : 'เข้าสู่ระบบอาจารย์ / บุคลากร'}
        </h2>
        <p style="margin: 0; font-size: 13px; color: #5C5470; line-height: 1.45;">
          ${isAdminMode
            ? 'สำหรับ Head Admin และ Admin เพื่อจัดการตารางสอบ ข้อมูลบุคลากร และตรวจสอบกฎระบบ'
            : 'เข้าสู่ระบบด้วยบัญชี BRU SSO ของมหาวิทยาลัย เพื่อตรวจสอบตารางคุมสอบและห้องสอบของท่าน'}
        </p>
      </div>

      <!-- Form Body -->
      <form id="form-bru-login" style="display: flex; flex-direction: column; gap: 11px;">
        <!-- Error Alert -->
        <div id="login-error-alert" style="display: none; padding: 9px 12px; border-radius: 10px; background: #FEF2F2; border: 1px solid #FECACA; color: #B91C1C; font-size: 12.5px; font-weight: 600; align-items: center; gap: 8px;">
          <span style="display: inline-flex; flex-shrink: 0;">${icon('alert-circle', 15)}</span>
          <span id="login-error-text">ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง</span>
        </div>

        <!-- Username -->
        <div class="form-group" style="margin: 0;">
          <label for="input-login-username" style="display: block; font-size: 12.5px; font-weight: 700; color: #2D2242; margin-bottom: 5px;">
            ${isAdminMode ? 'รหัสพนักงาน / บัญชี Admin (BRU SSO)' : 'รหัสพนักงาน / ชื่อผู้ใช้งาน (BRU SSO)'}
          </label>
          <div style="position: relative;">
            <span style="position: absolute; left: 13px; top: 50%; transform: translateY(-50%); color: #7B7192; display: inline-flex;">
              ${icon(isAdminMode ? 'shield' : 'user', 15)}
            </span>
            <input type="text" id="input-login-username" name="username" autocomplete="username" required
              placeholder="${isAdminMode ? 'เช่น 500284 หรือ 100114' : 'เช่น 100114 หรือ teacher1'}"
              style="width: 100%; box-sizing: border-box; padding: 10px 14px 10px 40px; border: 1.5px solid #E3DFEC; background: #FAF9FC; border-radius: 11px; font-size: 14px; color: #1E1330; outline: none; font-family: inherit; transition: border-color 0.15s, background-color 0.15s;">
          </div>
        </div>

        <!-- Password -->
        <div class="form-group" style="margin: 0;">
          <label for="input-login-password" style="display: block; font-size: 12.5px; font-weight: 700; color: #2D2242; margin-bottom: 5px;">
            รหัสผ่าน (Password)
          </label>
          <div style="position: relative;">
            <span style="position: absolute; left: 13px; top: 50%; transform: translateY(-50%); color: #7B7192; display: inline-flex;">
              ${icon('lock', 15)}
            </span>
            <input type="password" id="input-login-password" name="password" autocomplete="current-password" required
              placeholder="กรอกรหัสผ่าน BRU SSO"
              style="width: 100%; box-sizing: border-box; padding: 10px 42px 10px 40px; border: 1.5px solid #E3DFEC; background: #FAF9FC; border-radius: 11px; font-size: 14px; color: #1E1330; outline: none; font-family: inherit; transition: border-color 0.15s, background-color 0.15s;">
            <button type="button" id="btn-toggle-login-password" aria-label="แสดง/ซ่อนรหัสผ่าน" style="position: absolute; right: 11px; top: 50%; transform: translateY(-50%); background: transparent; border: none; color: #7B7192; cursor: pointer; padding: 4px; display: inline-flex;">
              ${icon('eye', 15)}
            </button>
          </div>
        </div>

        <!-- Primary Pill Submit CTA -->
        <button type="submit" id="btn-submit-login" class="login-pill-btn" style="width: 100%; margin-top: 4px; padding: 11px 18px; border-radius: 999px; border: none; font-size: 14.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 8px; transition: transform 0.12s, box-shadow 0.15s, opacity 0.15s; ${isAdminMode ? 'background: linear-gradient(135deg, #E5A823 0%, #D49312 100%); color: #1A0D2E; box-shadow: 0 8px 20px -4px rgba(212, 147, 18, 0.45);' : 'background: #3B1F54; color: #FFFFFF; box-shadow: 0 8px 20px -4px rgba(59, 31, 84, 0.4);'}">
          ${icon(isAdminMode ? 'shield' : 'lock', 15)}
          <span id="btn-submit-login-text">${isAdminMode ? 'เข้าสู่ระบบแอดมิน (Admin)' : 'เข้าสู่ระบบด้วย BRU SSO'}</span>
        </button>

        <!-- Secondary Pill Role Switch Button -->
        <button type="button" id="btn-switch-login-mode" class="login-pill-outline" style="width: 100%; padding: 9px 16px; border-radius: 999px; border: 1.5px solid #DDD8E8; background: #FFFFFF; color: #3B1F54; font-size: 13px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; transition: background-color 0.15s, border-color 0.15s;">
          ${isAdminMode
            ? `${icon('chevron-left', 14)}<span>สลับไปหน้าเข้าสู่ระบบอาจารย์ / บุคลากร</span>`
            : `${icon('shield', 14)}<span>สำหรับผู้ดูแลระบบ (Admin Login)</span>`}
        </button>

        ${!isAdminMode ? `
          <!-- Subtle Demo Teacher Box -->
          <div style="margin-top: 2px; background: #F7F5FB; border: 1px dashed #D9CEE9; border-radius: 11px; padding: 8px 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
            <div style="font-size: 11.5px; color: #5B5370; line-height: 1.35;">
              <div style="font-weight: 700; color: #3B1F54;">บัญชีทดลองหน้าอาจารย์ (รหัสผ่าน: 1234)</div>
              <div>Username: <strong>teacher1</strong>, <strong>teacher2</strong>, <strong>teacher3</strong></div>
            </div>
            <div style="display: flex; align-items: center; gap: 5px;">
              <button type="button" class="btn-fill-demo-teacher-item" data-demo-user="teacher1" style="background: #FFFFFF; color: #3B1F54; border: 1px solid #D5C7E6; border-radius: 999px; padding: 4px 9px; font-size: 11px; font-weight: 700; cursor: pointer; white-space: nowrap;">
                Test 1
              </button>
              <button type="button" class="btn-fill-demo-teacher-item" data-demo-user="teacher2" style="background: #FFFFFF; color: #3B1F54; border: 1px solid #D5C7E6; border-radius: 999px; padding: 4px 9px; font-size: 11px; font-weight: 700; cursor: pointer; white-space: nowrap;">
                Test 2
              </button>
              <button type="button" class="btn-fill-demo-teacher-item" data-demo-user="teacher3" style="background: #FFFFFF; color: #3B1F54; border: 1px solid #D5C7E6; border-radius: 999px; padding: 4px 9px; font-size: 11px; font-weight: 700; cursor: pointer; white-space: nowrap;">
                Test 3
              </button>
            </div>
          </div>
        ` : ''}
      </form>
    </div>
  `;

  if (standalone) {
    return `
      <div id="login-modal-overlay" data-standalone="true" style="width: 100%; max-width: 440px; margin: 0 auto; display: flex; flex-direction: column; align-items: center;">
        <!-- Single Centered BRU Crest & System Title Floating Above Card (No Circle Frame) -->
        <div style="width: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; margin-bottom: 14px; color: #FFFFFF;">
          <div style="display: flex; align-items: center; justify-content: center; margin: 0 auto 8px; filter: drop-shadow(0 6px 16px rgba(0, 0, 0, 0.38));">
            ${getUniversityEmblem(64, 'login-stage-seal')}
          </div>
          <div style="font-size: 16.5px; font-weight: 700; color: #FFFFFF; letter-spacing: 0.2px; line-height: 1.25; text-align: center;">
            มหาวิทยาลัยราชภัฏบุรีรัมย์
          </div>
          <div style="margin-top: 4px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 3px 12px; border-radius: 999px; background: rgba(229, 168, 35, 0.16); border: 1px solid rgba(229, 168, 35, 0.45); color: #FDE68A; font-size: 11.5px; font-weight: 600;">
            ศูนย์สอบ ETMS • ก.พ. และคุรุสภา (อาคาร 17)
          </div>
        </div>

        ${formCardHtml}

        <div style="width: 100%; margin-top: 12px; text-align: center; font-size: 11.5px; color: rgba(255, 255, 255, 0.65); line-height: 1.4;">
          ระบบภายในสำหรับอาจารย์ เจ้าหน้าที่คุมสอบ และผู้ดูแลระบบศูนย์สอบเท่านั้น
        </div>
      </div>
    `;
  }

  return `
    <div class="modal-overlay" id="login-modal-overlay" style="position: fixed; inset: 0; background: rgba(20, 8, 34, 0.68); display: flex; align-items: center; justify-content: center; z-index: 9999; backdrop-filter: blur(5px); padding: 16px;">
      ${formCardHtml}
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
    if (overlay.getAttribute('data-standalone') === 'true') return;
    view.activeModal = null;
    view.loginMode = 'teacher';
    view.render();
  };

  const closeBtn = root.querySelector('#btn-close-login-modal');
  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay && overlay.getAttribute('data-standalone') !== 'true') closeModal();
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

  // Autofill Demo Teacher (Test Teacher 1, 2, 3)
  root.querySelectorAll('.btn-fill-demo-teacher-item').forEach(btn => {
    btn.addEventListener('click', () => {
      if (userInput && passInput) {
        userInput.value = btn.getAttribute('data-demo-user') || 'teacher1';
        passInput.value = '1234';
        const errBox = root.querySelector('#login-error-alert');
        if (errBox) errBox.style.display = 'none';
        passInput.focus();
      }
    });
  });

  // Switch between Teacher Mode and Admin Mode
  const switchBtn = root.querySelector('#btn-switch-login-mode');
  if (switchBtn) {
    switchBtn.addEventListener('click', () => {
      view.loginMode = view.loginMode === 'admin' ? 'teacher' : 'admin';
      const isStandalone = overlay.getAttribute('data-standalone') === 'true';
      if (isStandalone) {
        view.render();
        return;
      }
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
        view.activeModal = null;
        view.loginMode = 'teacher';
        view.currentTab = 'my-profile';
        appState.setCurrentUser(userSession);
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
