import { icon } from '../ui/icons.js';

/**
 * ฟังก์ชันแสดงผลหน้าต่าง Modal "ดึงบุคลากรเข้าโครงการสอบ"
 * ให้ผู้ใช้สามารถค้นหาและเลือกดึงบุคลากรจากฐานข้อมูลมหาวิทยาลัย (854 คน / BRU SSO) เข้ามาเป็นผู้คุมสอบในโครงการนี้
 */
export function renderPullStaffModal(appState, view) {
  if (!view.pullStaffSelectedIds) {
    view.pullStaffSelectedIds = new Set();
  }
  const targetPool = view.pullStaffTargetPool || 'core';
  const query = (view.pullStaffSearchQuery || '').trim().toLowerCase();

  const masterList = appState.masterStaff && appState.masterStaff.length > 0
    ? appState.masterStaff
    : [];

  // กรองรายชื่อบุคลากรตามคำค้นหา
  const filteredStaff = masterList.filter(s => {
    if (!query) return true;
    const fullName = `${s.academicTitle || ''} ${s.firstName || ''} ${s.lastName || ''}`.toLowerCase();
    const id = String(s.id || '').toLowerCase();
    const dept = String(s.department || s.unit || s.subUnit || '').toLowerCase();
    const pos = String(s.position || '').toLowerCase();
    return fullName.includes(query) || id.includes(query) || dept.includes(query) || pos.includes(query);
  });

  // สร้าง Map ตรวจสอบว่าใครอยู่ในโครงการสอบปัจจุบันแล้วบ้าง
  const currentProctorsMap = new Map();
  (appState.proctors || []).forEach(p => {
    currentProctorsMap.set(String(p.id), p.pool || 'core');
  });

  const escapeAttr = (val) => String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const visibleStaff = filteredStaff.slice(0, 150);
  const selectedCount = view.pullStaffSelectedIds.size;
  const isAllSelected = visibleStaff.length > 0 && visibleStaff.every(s => view.pullStaffSelectedIds.has(String(s.id)));

  return `
    <div class="modal-overlay" style="position: fixed; inset: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 9999; backdrop-filter: blur(2px); padding: 16px;">
      <div class="modal-content" style="max-width: 860px; width: 100%; max-height: 90vh; display: flex; flex-direction: column; background: #ffffff; border-radius: 12px; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04); overflow: hidden; animation: modalFadeIn 0.2s ease-out;">
        
        <!-- Header -->
        <div style="display: flex; align-items: center; justify-content: space-between; padding: 16px 22px; border-bottom: 1px solid #e5e7eb;">
          <div style="display: flex; align-items: center; gap: 10px;">
            <span style="display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 8px; background: var(--primary-50, #F5F2F9); color: var(--brand-purple, #3B1F54); border: 1px solid var(--primary-200, #D5C7E6);">
              ${icon('user-plus', 18)}
            </span>
            <h3 style="margin: 0; font-size: 17px; font-weight: 700; color: var(--text-main, #1E1B4B);">ดึงบุคลากรเข้าโครงการสอบ</h3>
          </div>
          <button type="button" id="btn-close-pull-modal" aria-label="ปิด" style="background: var(--primary-50, #F5F2F9); border: 1px solid var(--primary-200, #D5C7E6); font-size: 16px; color: var(--brand-purple, #3B1F54); cursor: pointer; width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center; border-radius: 8px; line-height: 1;">
            ✕
          </button>
        </div>

        <!-- Body -->
        <div style="padding: 18px 22px; display: flex; flex-direction: column; gap: 14px; overflow-y: hidden; flex: 1;">
          
          <!-- Search & Sync Toolbar -->
          <div style="display: flex; gap: 10px; align-items: center;">
            <div style="flex: 1; position: relative;">
              <span style="position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: #9ca3af; display: inline-flex;">
                ${icon('search', 16)}
              </span>
              <input type="text" id="pull-staff-search" value="${escapeAttr(view.pullStaffSearchQuery || '')}" placeholder="ค้นหาชื่อ-สกุล, ตำแหน่ง, รหัสผู้ใช้, หรือสังกัด..." style="width: 100%; box-sizing: border-box; padding: 9px 12px 9px 36px; border: 1px solid #d1d5db; border-radius: 8px; font-size: 13.5px; outline: none; font-family: inherit;">
            </div>
            <button id="btn-pull-sso-sync" type="button" style="display: inline-flex; align-items: center; gap: 6px; padding: 9px 14px; background: #ffffff; border: 1px solid #d1d5db; border-radius: 8px; font-size: 13px; font-weight: 600; color: #374151; cursor: pointer; white-space: nowrap; transition: all 0.15s ease;" title="ดึงข้อมูลอัปเดตล่าสุดจาก BRU SSO">
              <span id="sso-sync-icon" style="display: inline-flex;">${icon('refresh-cw', 14)}</span> ซิงค์ SSO
            </button>
          </div>

          <!-- Target Pool Selector -->
          <div style="display: flex; align-items: center; gap: 12px;">
            <span style="font-size: 13px; font-weight: 600; color: #374151;">กลุ่มเป้าหมาย:</span>
            <div style="display: inline-flex; align-items: center; gap: 8px; background: #f9fafb; padding: 3px 6px; border-radius: 20px; border: 1px solid #e5e7eb;">
              <label style="display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px; border-radius: 16px; cursor: pointer; font-size: 12.5px; font-weight: 600; ${targetPool === 'core' ? 'background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0;' : 'color: #4b5563;'}">
                <input type="radio" name="pull-target-pool" value="core" ${targetPool === 'core' ? 'checked' : ''} style="accent-color: #059669; cursor: pointer;">
                <span style="color: #059669; font-size: 10px;">●</span> กลุ่มหลัก (Core)
              </label>
              <label style="display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px; border-radius: 16px; cursor: pointer; font-size: 12.5px; font-weight: 600; ${targetPool === 'reserve' ? 'background: #fffbeb; color: #92400e; border: 1px solid #fde68a;' : 'color: #4b5563;'}">
                <input type="radio" name="pull-target-pool" value="reserve" ${targetPool === 'reserve' ? 'checked' : ''} style="accent-color: #d97706; cursor: pointer;">
                <span style="color: #d97706; font-size: 10px;">●</span> กลุ่มสำรอง (Reserve)
              </label>
            </div>
          </div>

          <!-- Selection Summary Bar -->
          <div style="display: flex; align-items: center; justify-content: space-between; padding: 0 4px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" id="chk-pull-select-all" ${isAllSelected ? 'checked' : ''} style="accent-color: #3B1F54; width: 16px; height: 16px; cursor: pointer;">
              <label for="chk-pull-select-all" style="cursor: pointer; font-weight: 600; font-size: 13px; color: #374151;">เลือกทั้งหมด</label>
              <span style="color: #d1d5db;">|</span>
              <span style="color: #6b7280; font-size: 13px;">พบ <strong>${filteredStaff.length}</strong> ท่าน • เลือกไว้ <strong id="lbl-pull-header-selected-count" style="color: #3B1F54;">${selectedCount}</strong> ท่าน</span>
            </div>
          </div>

          <!-- Table Container -->
          <div style="max-height: 380px; overflow-y: auto; border: 1px solid #e5e7eb; border-radius: 8px; background: #ffffff;">
            <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
              <thead style="position: sticky; top: 0; background: #f9fafb; z-index: 5; border-bottom: 1px solid #e5e7eb;">
                <tr>
                  <th style="width: 44px; padding: 10px 12px; text-align: center;"></th>
                  <th style="padding: 10px 12px; text-align: left; font-weight: 600; color: #4b5563;">ชื่อ-นามสกุล</th>
                  <th style="padding: 10px 12px; text-align: left; font-weight: 600; color: #4b5563;">สังกัด / คณะ</th>
                  <th style="padding: 10px 12px; text-align: left; font-weight: 600; color: #4b5563;">ตำแหน่ง</th>
                  <th style="padding: 10px 12px; text-align: center; font-weight: 600; color: #4b5563;">สถานะในโครงการนี้</th>
                </tr>
              </thead>
              <tbody>
                ${filteredStaff.length === 0 ? `
                  <tr>
                    <td colspan="5" style="text-align: center; padding: 40px 16px; color: #9ca3af;">
                      ${view._loadingMasterStaff ? `
                        <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px;">
                          <span style="font-size: 22px; animation: spin 1s linear infinite;">⏳</span>
                          <span style="font-weight: 600; color: #4b5563;">กำลังโหลดรายชื่อบุคลากรจากฐานข้อมูลมหาวิทยาลัย (854 ท่าน)...</span>
                        </div>
                      ` : 'ไม่พบบุคลากรที่ตรงกับคำค้นหา'}
                    </td>
                  </tr>
                ` : filteredStaff.slice(0, 150).map(s => {
                  const sId = String(s.id);
                  const isChecked = view.pullStaffSelectedIds.has(sId);
                  const inProjectPool = currentProctorsMap.get(sId);
                  const fullName = `${s.academicTitle ? s.academicTitle + ' ' : ''}${s.firstName || ''} ${s.lastName || ''}`.trim();
                  const dept = s.unit || s.department || 'มหาวิทยาลัยราชภัฏบุรีรัมย์';
                  const pos = s.position || (s.academicTitle?.includes('อาจารย์') || s.academicTitle?.includes('ศ.') || s.academicTitle?.includes('รศ.') || s.academicTitle?.includes('ผศ.') ? 'อาจารย์' : 'เจ้าหน้าที่');

                  return `
                    <tr style="border-bottom: 1px solid #f3f4f6; transition: background 0.1s ease; ${isChecked ? 'background: #F5F2F9;' : ''}">
                      <td style="padding: 10px 12px; text-align: center;">
                        <input type="checkbox" class="chk-pull-row" data-id="${sId}" ${isChecked ? 'checked' : ''} style="accent-color: #3B1F54; width: 16px; height: 16px; cursor: pointer;">
                      </td>
                      <td style="padding: 10px 12px; color: #111827;">
                        <span style="font-weight: 600;">${fullName}</span>
                        <span style="color: #6b7280; font-size: 12px; margin-left: 4px;">(${sId})</span>
                      </td>
                      <td style="padding: 10px 12px; color: #4b5563;">
                        ${dept}
                      </td>
                      <td style="padding: 10px 12px; color: #4b5563;">
                        ${pos}
                      </td>
                      <td style="padding: 10px 12px; text-align: center;">
                        ${inProjectPool === 'core' ? `
                          <span style="display: inline-block; background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; padding: 3px 10px; border-radius: 12px; font-size: 11.5px; font-weight: 600;">
                            อยู่ในกลุ่มหลัก (Core)
                          </span>
                        ` : (inProjectPool === 'reserve' ? `
                          <span style="display: inline-block; background: #fffbeb; color: #92400e; border: 1px solid #fde68a; padding: 3px 10px; border-radius: 12px; font-size: 11.5px; font-weight: 600;">
                            อยู่ในกลุ่มสำรอง (Reserve)
                          </span>
                        ` : `
                          <span style="color: #9ca3af; font-size: 12px;">—</span>
                        `)}
                      </td>
                    </tr>
                  `;
                }).join('')}
                ${filteredStaff.length > 150 ? `
                  <tr>
                    <td colspan="5" style="text-align: center; padding: 12px; background: #f9fafb; color: #6b7280; font-size: 12px;">
                      แสดง 150 รายการแรกจากทั้งหมด ${filteredStaff.length} ท่าน (ใช้ช่องค้นหาเพื่อค้นหาเฉพาะบุคคลหรือคณะได้)
                    </td>
                  </tr>
                ` : ''}
              </tbody>
            </table>
          </div>

        </div>

        <!-- Footer -->
        <div style="display: flex; justify-content: space-between; align-items: center; padding: 14px 22px; border-top: 1px solid #e5e7eb; background: #fafafa;">
          <div style="font-size: 13.5px; color: #4b5563;">
            เลือกแล้ว <strong style="color: #3B1F54; font-size: 15px;" id="lbl-pull-footer-count">${selectedCount}</strong> ท่าน
          </div>
          <div style="display: flex; gap: 10px;">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-pull-cancel" style="padding: 8px 18px; font-weight: 600; border-radius: 6px; font-size: 13.5px;">
              ยกเลิก
            </button>
            <button type="button" class="btn btn-primary btn-sm" id="btn-pull-confirm" style="background: var(--brand-purple, #3B1F54); color: white; border: none; padding: 8px 18px; font-weight: 700; border-radius: 6px; display: inline-flex; align-items: center; gap: 6px; font-size: 13.5px; cursor: pointer; ${selectedCount === 0 ? 'opacity: 0.5; cursor: not-allowed;' : 'box-shadow: 0 2px 6px rgba(59,31,84,0.25);'}" ${selectedCount === 0 ? 'disabled' : ''}>
              <span style="display: inline-flex;">${icon('user-plus', 16)}</span> เพิ่มบุคลากร (<span id="btn-pull-count-badge">${selectedCount}</span>)
            </button>
          </div>
        </div>

      </div>
    </div>
  `;
}

/**
 * จัดการ Event Listeners ของ Modal ดึงบุคลากร
 */
export function attachPullStaffModalEvents(root, appState, view) {
  const modalEl = root.querySelector('.modal-overlay');
  if (!modalEl) return;

  // ปิด modal
  const closeBtn = root.querySelector('#btn-close-pull-modal');
  const cancelBtn = root.querySelector('#btn-pull-cancel');
  const closeModal = () => {
    view.activeModal = null;
    view.pullStaffSelectedIds = new Set();
    view.pullStaffSearchQuery = '';
    view.render();
  };

  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  if (cancelBtn) cancelBtn.addEventListener('click', closeModal);

  // คลิกพื้นที่ภายนอก (Overlay Backdrop) เพื่อปิด Modal
  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl) closeModal();
  });

  // ถ้ายังไม่มีข้อมูล masterStaff ใน Client State ให้โหลดทันทีจาก /api/master-staff
  if (!appState.masterStaff || appState.masterStaff.length === 0) {
    if (!view._loadingMasterStaff) {
      view._loadingMasterStaff = true;
      fetch('/api/master-staff')
        .then(res => res.json())
        .then(data => {
          view._loadingMasterStaff = false;
          if (data && data.ok && Array.isArray(data.data)) {
            appState.masterStaff = data.data;
            const modalRoot = root.querySelector('#modal-root') || document.querySelector('#modal-root');
            if (modalRoot && view.activeModal?.type === 'modal-pull-staff') {
              modalRoot.innerHTML = renderPullStaffModal(appState, view);
              attachPullStaffModalEvents(root, appState, view);
            }
          }
        })
        .catch(err => {
          view._loadingMasterStaff = false;
          console.error('Failed to fetch master staff:', err);
        });
    }
  }

  // ค้นหา
  const searchInput = root.querySelector('#pull-staff-search');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      view.pullStaffSearchQuery = e.target.value;
      // Re-render modal only
      const modalRoot = root.querySelector('#modal-root');
      if (modalRoot) {
        modalRoot.innerHTML = renderPullStaffModal(appState, view);
        attachPullStaffModalEvents(root, appState, view);
        const newSearch = root.querySelector('#pull-staff-search');
        if (newSearch) {
          newSearch.focus();
          newSearch.setSelectionRange(newSearch.value.length, newSearch.value.length);
        }
      }
    });
  }

  // เปลี่ยนกลุ่มเป้าหมาย (Core vs Reserve)
  const poolRadios = root.querySelectorAll('input[name="pull-target-pool"]');
  poolRadios.forEach(radio => {
    radio.addEventListener('change', (e) => {
      view.pullStaffTargetPool = e.target.value;
      const modalRoot = root.querySelector('#modal-root');
      if (modalRoot) {
        modalRoot.innerHTML = renderPullStaffModal(appState, view);
        attachPullStaffModalEvents(root, appState, view);
      }
    });
  });

  // เลือกทั้งหมด
  const selectAllChk = root.querySelector('#chk-pull-select-all');
  if (selectAllChk) {
    selectAllChk.addEventListener('change', (e) => {
      const isChecked = e.target.checked;
      const query = (view.pullStaffSearchQuery || '').trim().toLowerCase();
      const masterList = appState.masterStaff || [];
      const filteredStaff = masterList.filter(s => {
        if (!query) return true;
        const fullName = `${s.academicTitle || ''} ${s.firstName || ''} ${s.lastName || ''}`.toLowerCase();
        const id = String(s.id || '').toLowerCase();
        const dept = String(s.department || s.unit || s.subUnit || '').toLowerCase();
        const pos = String(s.position || '').toLowerCase();
        return fullName.includes(query) || id.includes(query) || dept.includes(query) || pos.includes(query);
      });

      if (isChecked) {
        filteredStaff.slice(0, 150).forEach(s => view.pullStaffSelectedIds.add(String(s.id)));
      } else {
        filteredStaff.forEach(s => view.pullStaffSelectedIds.delete(String(s.id)));
      }

      const modalRoot = root.querySelector('#modal-root');
      if (modalRoot) {
        modalRoot.innerHTML = renderPullStaffModal(appState, view);
        attachPullStaffModalEvents(root, appState, view);
      }
    });
  }

  // เช็ครายแถว
  const rowCheckboxes = root.querySelectorAll('.chk-pull-row');
  rowCheckboxes.forEach(chk => {
    chk.addEventListener('change', (e) => {
      const sId = e.target.getAttribute('data-id');
      if (e.target.checked) {
        view.pullStaffSelectedIds.add(sId);
      } else {
        view.pullStaffSelectedIds.delete(sId);
      }

      const count = view.pullStaffSelectedIds.size;
      const badge = root.querySelector('#btn-pull-count-badge');
      const footerCount = root.querySelector('#lbl-pull-footer-count');
      const headerCount = root.querySelector('#lbl-pull-header-selected-count');
      const confirmBtn = root.querySelector('#btn-pull-confirm');

      if (badge) badge.textContent = count;
      if (footerCount) footerCount.textContent = count;
      if (headerCount) headerCount.textContent = count;
      if (confirmBtn) {
        confirmBtn.disabled = count === 0;
        confirmBtn.style.opacity = count === 0 ? '0.5' : '1';
        confirmBtn.style.cursor = count === 0 ? 'not-allowed' : 'pointer';
        confirmBtn.style.boxShadow = count === 0 ? 'none' : '0 2px 6px rgba(59,31,84,0.25)';
      }
    });
  });

  // ปุ่มซิงค์ SSO
  const syncSsoBtn = root.querySelector('#btn-pull-sso-sync');
  if (syncSsoBtn) {
    syncSsoBtn.addEventListener('click', async () => {
      const iconEl = syncSsoBtn.querySelector('#sso-sync-icon');
      if (iconEl) iconEl.style.animation = 'spin 1s linear infinite';
      syncSsoBtn.disabled = true;

      try {
        const res = await fetch('/api/sso/sync', { method: 'POST' });
        const data = await res.json();
        if (data && data.ok) {
          await appState.syncWithServer(true);
          view.showToast(`ซิงค์ข้อมูลจาก BRU SSO สำเร็จ (พบ ${data.totalFetched || appState.masterStaff.length} ท่าน)`, 'success');
        } else {
          view.showToast(`ซิงค์ SSO ไม่สำเร็จ: ${data.error || 'โปรดตรวจสอบการเชื่อมต่อ'}`, 'warning');
        }
      } catch (err) {
        view.showToast('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์', 'danger');
      } finally {
        if (iconEl) iconEl.style.animation = '';
        syncSsoBtn.disabled = false;
        const modalRoot = root.querySelector('#modal-root');
        if (modalRoot) {
          modalRoot.innerHTML = renderPullStaffModal(appState, view);
          attachPullStaffModalEvents(root, appState, view);
        }
      }
    });
  }

  // ปุ่มยืนยันเพิ่มบุคลากรเข้าโครงการ
  const confirmBtn = root.querySelector('#btn-pull-confirm');
  if (confirmBtn) {
    confirmBtn.addEventListener('click', () => {
      const selectedIds = Array.from(view.pullStaffSelectedIds);
      if (selectedIds.length === 0) return;

      const targetPool = view.pullStaffTargetPool || 'core';
      const affected = appState.addProctorsFromMaster(selectedIds, targetPool);

      view.showToast(`ดึงบุคลากร ${affected} ท่าน เข้าสู่โครงการสอบเรียบร้อยแล้ว`, 'success');
      view.activeModal = null;
      view.pullStaffSelectedIds = new Set();
      view.render();
    });
  }
}
