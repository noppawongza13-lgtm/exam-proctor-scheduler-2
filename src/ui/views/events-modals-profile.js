/**
 * Event Handlers: Modals, Master Data, Examinees, Teacher Profile & Online Swap
 * Extracted from AppView via prototype mixin pattern.
 */
import { ORG_MAIN_UNITS, ORG_SUB_UNITS } from '../../config/org-units.js';
import { appState } from '../../store/state.js';
import { formatThaiDate, formatThaiTimeRange, formatThaiTime } from '../../utils/thai-date.js';
import { validateSchedule, canProctorTakeSlot } from '../../rules/validator.js';
import { exportExcelWorkbook } from '../../io/excel-export.js';
import { openPrintableSignoffSheets, openPersonalDutySheet, openPrintableDoorSignsAndSeatingPlan, renderSeatingPlanInnerDiagram, renderSwapMemoDocumentHtml, openPrintableSwapMemo, renderAppointmentOrderHtml, openPrintableAppointmentOrder, openPrintableSeatSlips } from '../../io/pdf-export.js';
import { exportToCSV, triggerCSVDownload, parseCSV, CSV_TEMPLATES } from '../../data/csv-io.js';
import { SEED_PRESETS, BUILDING_17_DIRECTORY, REAL_EXAM_ROOM_CONFIGS } from '../../data/seed.js';
import { runAllTests } from '../../../tests/run-tests.js';
import { ProctorAIAgent } from '../../agent/proctor-agent.js';
import { icon } from '../icons.js';
import {
  renderFloor1Blueprint,
  renderFloor2Blueprint,
  renderNonExamRoomModal,
  renderBuildingDirectoryTable,
  renderRoomDetailModal
} from '../building-floor-plan.js';
import {
  renderKpiRoomsModal,
  renderKpiProctorsModal,
  renderKpiScheduleStatusModal,
  renderKpiRulesAuditModal
} from '../kpi-modals.js';
import {
  renderUniversityHeader,
  getUniversityEmblem
} from '../visitor-portal.js';
import {
  EXAM_PROJECTS,
  inferExamProject,
  getStandardizedExamTrack,
  renderExamineesSubTab,
  renderExamineeModal,
  renderExamineeOfficialSheetsPreview,
  renderCSVPreviewModal,
  parseCSVWithEncoding,
  generateExamineeCSVTemplate,
  exportExamineesToCSV,
  openPrintableExamineeAttendanceSheet,
  openExamineeOfficialSheetsNewWindow
} from '../../features/examinees.js';
import {
  renderPullStaffModal,
  attachPullStaffModalEvents
} from '../../features/pull-staff-modal.js';
import {
  renderLoginModal,
  attachLoginModalEvents
} from '../../features/login-modal.js';

export function installEventsModalsProfile(AppViewClass) {
  const Mixin = class {
  attachModalsAndProfileEvents() {
    // Modal Close
    this.root.querySelectorAll('#btn-close-modal, #btn-cancel-modal, [data-action="close-modal"]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.activeModal = null;
        this.render();
        this.flushPendingExternalSync();
      });
    });

    // คลิกที่นั่งสอบในผังห้องสอบ (Room Detail Modal) เพื่อดูรายละเอียดผู้เข้าสอบ + คลิกพื้นที่ว่างเพื่อยกเลิกการเลือก
    const roomDetailSeatBox = this.root.querySelector('#room-modal-seat-detail-box');
    if (roomDetailSeatBox && !roomDetailSeatBox.dataset.defaultHtml) {
      roomDetailSeatBox.dataset.defaultHtml = roomDetailSeatBox.innerHTML;
    }
    const seatingPlanBox = this.root.querySelector('.modal-overlay .seating-plan-room-box');
    if (seatingPlanBox) {
      seatingPlanBox.addEventListener('click', (e) => {
        if (e.target.closest('.seat-cell[data-seat], button, a')) return;
        const selected = this.root.querySelectorAll('.modal-overlay .seat-cell.is-seat-selected');
        if (selected.length === 0) return;
        selected.forEach(c => {
          c.classList.remove('is-seat-selected');
          c.style.outline = '';
          c.style.transform = '';
          c.style.zIndex = '';
        });
        const detailBox = this.root.querySelector('#room-modal-seat-detail-box');
        if (detailBox && detailBox.dataset.defaultHtml) {
          detailBox.innerHTML = detailBox.dataset.defaultHtml;
        }
      });
    }

    this.root.querySelectorAll('.modal-overlay .seat-cell[data-seat]').forEach(seatEl => {
      seatEl.addEventListener('click', (e) => {
        e.stopPropagation();
        const sNum = seatEl.getAttribute('data-seat');
        const deskId = seatEl.getAttribute('data-desk') || sNum;
        const rCode = seatEl.getAttribute('data-room');
        const detailBox = this.root.querySelector('#room-modal-seat-detail-box');
        if (!detailBox) return;

        // Visual selection highlight on clicked seat (clean flush fill, no overlapping scale)
        this.root.querySelectorAll('.modal-overlay .seat-cell').forEach(c => {
          c.classList.remove('is-seat-selected');
          c.style.outline = '';
          c.style.transform = '';
          c.style.zIndex = '';
        });
        seatEl.classList.add('is-seat-selected');

        const isDisabled = seatEl.classList.contains('seat-cell-disabled');
        const examinee = !isDisabled ? (appState.examinees || []).find(ex => 
          (String(ex.roomCode) === String(rCode) || String(ex.roomId) === String(rCode)) &&
          (String(ex.seatNumber) === String(sNum) || String(ex.seatNumber) === String(deskId))
        ) : null;

        const maskCitizenId = (cid) => {
          if (!cid) return '-';
          const clean = String(cid).replace(/[^0-9]/g, '');
          if (clean.length === 13) {
            return `${clean.slice(0, 1)}-${clean.slice(1, 5)}-XXXXX-${clean.slice(10, 12)}-${clean.slice(12)}`;
          }
          return cid;
        };

        if (examinee) {
          detailBox.innerHTML = `
            <div style="display: flex; align-items: center; justify-content: space-between; width: 100%; flex-wrap: wrap; gap: 10px;">
              <div style="display: flex; align-items: center; gap: 12px;">
                <span style="display: inline-flex; color: var(--text-muted);">${icon('user', 24)}</span>
                <div>
                  <div style="font-size: 14px; font-weight: 800; color: #1E293B;">
                    ที่นั่งสอบ #${sNum} (โต๊ะตัวที่ ${deskId}) : <span style="color: #6D28D9;">${examinee.title || ''}${examinee.firstName} ${examinee.lastName}</span>
                    <span class="badge" style="background: #DCFCE7; color: #15803D; border: 1px solid #86EFAC; font-size: 11px; margin-left: 6px;">จัดที่นั่งแล้ว</span>
                  </div>
                  <div class="seat-detail-meta-list" style="font-size: 12px; color: #475569; margin-top: 4px; display: flex; align-items: center; gap: 4px 10px; flex-wrap: wrap;">
                    <span>เลขประจำตัวผู้เข้าสอบ: <strong style="color: #1E293B;">${examinee.id}</strong></span>
                    <span>เลขประจำตัว ปชช: <strong>${maskCitizenId(examinee.citizenId)}</strong></span>
                    ${(examinee.faculty || examinee.major) ? `<span>${examinee.faculty || ''} ${examinee.major ? `(${examinee.major})` : ''}</span>` : ''}
                    ${examinee.specialNeeds ? `<span class="badge" style="background: #FEF3C7; color: #B45309; border: 1px solid #FCD34D;">${icon('star', 12)} ${examinee.specialNeeds}</span>` : ''}
                  </div>
                </div>
              </div>
              <div style="font-size: 11.5px; color: #64748B;">
                ห้อง ${rCode} • CBT Client พร้อมใช้งาน
              </div>
            </div>
          `;
          detailBox.style.background = '#FAF5FF';
          detailBox.style.borderColor = '#C084FC';
        } else if (isDisabled) {
          detailBox.innerHTML = `
            <div style="display: flex; align-items: center; gap: 10px;">
              <span style="display: inline-flex; color: var(--danger-500);">${icon('ban', 20)}</span>
              <div>
                <strong style="color: #DC2626;">โต๊ะตัวที่ ${deskId} (ปิดการใช้งาน / ชำรุด)</strong>
                <div style="font-size: 11.5px; color: #64748B;">ที่นั่งนี้ไม่เปิดให้จัดผู้เข้าสอบ</div>
              </div>
            </div>
          `;
          detailBox.style.background = '#FEF2F2';
          detailBox.style.borderColor = '#FCA5A5';
        } else {
          detailBox.innerHTML = `
            <div style="display: flex; align-items: center; gap: 10px;">
              <span style="display: inline-flex; color: var(--primary-600);">${icon('monitor', 20)}</span>
              <div>
                <strong style="color: #1E293B;">ที่นั่งสอบ #${sNum} (โต๊ะตัวที่ ${deskId})</strong>
                <span class="badge" style="background: #F1F5F9; color: #475569; font-size: 11px; margin-left: 6px;">ที่นั่งว่าง (ยังไม่มีผู้เข้าสอบจัดนั่ง)</span>
                <div style="font-size: 11.5px; color: #64748B;">สถานะเครื่องคอมพิวเตอร์ CBT ปกติ พร้อมใช้งาน</div>
              </div>
            </div>
          `;
          detailBox.style.background = '#F8FAFC';
          detailBox.style.borderColor = '#CBD5E1';
        }
      });
    });

    // Modal: Live search filter inside edit-slot proctor picker
    const slotProctorSearchInput = this.root.querySelector('#modal-slot-proctor-search');
    if (slotProctorSearchInput) {
      slotProctorSearchInput.addEventListener('input', (e) => {
        const q = String(e.target.value || '').trim().toLowerCase();
        const rows = this.root.querySelectorAll('.slot-candidate-row');
        let visibleCount = 0;
        rows.forEach(row => {
          const hay = row.getAttribute('data-search') || '';
          const match = !q || hay.includes(q);
          row.style.display = match ? 'flex' : 'none';
          if (match) visibleCount++;
        });
        const emptyBox = this.root.querySelector('#slot-candidates-empty');
        if (emptyBox) {
          emptyBox.style.display = visibleCount === 0 ? 'block' : 'none';
        }
      });
    }

    // ตัวช่วยส่งแจ้งเตือน Telegram เมื่อแอดมินเปลี่ยนตัวผู้คุมฉุกเฉินจากตารางเช็คอิน (ทำงานเฉพาะเมื่อเปิดฟีเจอร์เช็คอินวันสอบจริง)
    const triggerEmergencyReplaceNotify = async ({ sessionId, roomId, role, oldProctorId, newProctorId }) => {
      if (!appState.isExamDayCheckinEnabled() || !sessionId || !newProctorId) return;
      try {
        const res = await fetch('/api/telegram/notify-emergency-replace', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, roomId, role, oldProctorId, newProctorId })
        }).then(r => r.json());
        if (res?.ok) {
          if (res.newNotified && res.oldNotified) {
            this.showToast('เปลี่ยนตัวเรียบร้อย — ส่งแจ้งเตือน Telegram หาผู้คุมคนใหม่และผู้คุมคนเดิมแล้ว', 'success');
          } else if (res.newNotified) {
            this.showToast('เปลี่ยนตัวเรียบร้อย — ส่งแจ้งเตือน Telegram พร้อมปุ่มรายงานตัวหาผู้คุมคนใหม่แล้ว', 'success');
          } else if (res.oldNotified) {
            this.showToast('เปลี่ยนตัวเรียบร้อย — แจ้งผู้คุมคนเดิมทาง Telegram แล้ว (ผู้คุมคนใหม่ยังไม่เชื่อม Telegram)', 'info');
          } else {
            this.showToast('เปลี่ยนตัวผู้คุมเรียบร้อยแล้ว (ทั้งสองท่านยังไม่ได้เชื่อม Telegram)', 'info');
          }
          await this.ensureCheckinsLoaded(true);
        }
      } catch (e) {}
    };

    // Modal: Confirm Assign candidate (รองรับการสลับตัว swap + แจ้งเตือน Telegram กรณีเปลี่ยนตัวฉุกเฉิน)
    this.root.querySelectorAll('[data-action="confirm-assign"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pId = btn.getAttribute('data-proctor-id');
        const doSwap = btn.getAttribute('data-swap') === 'true';
        const data = this.activeModal.data;
        const oldProctorId = data.currentAssign?.proctorId || null;
        appState.assignProctorManually({
          sessionId: data.sessionId,
          allocationId: data.allocationId,
          roomId: data.roomId,
          proctorId: pId,
          role: data.role,
          orderIndex: data.orderIndex || null,
          reason: data.fromCheckinEmergency ? 'เปลี่ยนตัวผู้คุมฉุกเฉินจากตารางเช็คอิน' : (doSwap ? 'สลับตัวผู้คุมระหว่างห้อง' : 'เลือกด้วยตนเองจากรายการ'),
          doSwap
        });
        if (data.fromCheckinEmergency && appState.isExamDayCheckinEnabled()) {
          const returnSid = data.returnCheckinSessionId || data.sessionId;
          this.activeModal = { type: 'checkin-session-board', data: { sessionId: returnSid } };
          this.render();
          triggerEmergencyReplaceNotify({
            sessionId: data.sessionId,
            roomId: data.roomId,
            role: data.role,
            oldProctorId,
            newProctorId: pId
          });
          return;
        }
        this.activeModal = null;
        this.render();
      });
    });

    // Modal: Auto-Pick Proctor for Slot (สุ่มเลือกผู้คุมที่ผ่านเกณฑ์ทันที)
    const autoPickBtn = this.root.querySelector('#btn-auto-pick-slot');
    if (autoPickBtn && this.activeModal?.type === 'edit-slot') {
      autoPickBtn.addEventListener('click', () => {
        const { sessionId, allocationId, roomId, role, currentAssign, orderIndex, fromCheckinEmergency, returnCheckinSessionId } = this.activeModal.data;
        const oldProctorId = currentAssign?.proctorId || null;
        const res = appState.autoPickProctorForSlot(sessionId, allocationId, roomId, role, currentAssign?.id, orderIndex || null);
        if (res.success) {
          if (fromCheckinEmergency && appState.isExamDayCheckinEnabled()) {
            const returnSid = returnCheckinSessionId || sessionId;
            this.activeModal = { type: 'checkin-session-board', data: { sessionId: returnSid } };
            this.render();
            triggerEmergencyReplaceNotify({
              sessionId,
              roomId,
              role,
              oldProctorId,
              newProctorId: res.proctor.id
            });
            return;
          }
          this.activeModal = null;
          this.render();
          this.showOfficialAlert(`สุ่มเลือก "${res.proctor.firstName} ${res.proctor.lastName}" (${res.proctor.academicTitle || ''}) เข้าคุมตำแหน่งนี้เรียบร้อยแล้ว!\nเหตุผล: ${res.reason || 'ผ่านเกณฑ์ Hard Rules H1-H8 สมบูรณ์'}`);
        } else {
          this.showOfficialAlert(res.message || 'ไม่สามารถสุ่มเลือกได้');
        }
      });
    }

    // เพิ่มผู้คุมสำรองประจำรอบ
    this.root.querySelectorAll('[data-action="add-reserve"]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!appState.isAdmin()) return;
        const sId = btn.getAttribute('data-session-id');
        const nextOrder = parseInt(btn.getAttribute('data-order-index'), 10) || (appState.assignments.filter(a => a.sessionId === sId && a.role === 'reserve').length + 1);
        this.activeModal = {
          type: 'edit-slot',
          data: {
            sessionId: sId,
            allocationId: `RESERVE_${sId}`,
            roomId: null,
            role: 'reserve',
            orderIndex: nextOrder,
            currentAssign: null
          }
        };
        this.render();
      });
    });

    // Quick Add Session (จากหน้าจัดตาราง หรือ หน้าแดชบอร์ด)
    const openAddSessionModal = () => {
      this.activeModal = {
        type: 'modal-master-sessions',
        data: {}
      };
      this.render();
    };
    const addQuickBtn = this.root.querySelector('#btn-add-session-quick');
    if (addQuickBtn) addQuickBtn.addEventListener('click', openAddSessionModal);
    const addDashBtn = this.root.querySelector('#btn-add-session-dash');
    if (addDashBtn) addDashBtn.addEventListener('click', openAddSessionModal);

    // ล้างตารางที่จัดไว้ทั้งหมด (Clear Schedule)
    const clearSchedBtn = this.root.querySelector('#btn-clear-schedule');
    if (clearSchedBtn) {
      clearSchedBtn.addEventListener('click', async () => {
        if (await this.showOfficialConfirm('คุณต้องการล้างตารางการจัดสอบทั้งหมดหรือไม่?\n\n(ระบบจะล้างคำขอสลับตัวที่ค้างอยู่ของตารางชุดเดิมออกด้วย เพื่อเริ่มจัดใหม่ได้อย่างสะอาด)')) {
          appState.clearSchedule(true);
          this.clearOnlineSwapHistoryOnServer();
          this.render();
        }
      });
    }

    const clearSwapHistoryBtn = this.root.querySelector('#btn-clear-swap-history');
    if (clearSwapHistoryBtn) {
      clearSwapHistoryBtn.addEventListener('click', async () => {
        if (!await this.showOfficialConfirm('ต้องการล้างประวัติคำขอสลับตัวออนไลน์ทั้งหมดใช่หรือไม่?\n(ไม่กระทบตารางคุมสอบที่จัดไว้แล้ว)')) return;
        await this.clearOnlineSwapHistoryOnServer();
        this.showToast('ล้างประวัติคำขอสลับตัวออนไลน์เรียบร้อยแล้ว', 'success');
        this.render();
      });
    }

    // ล้างผู้คุมเฉพาะในรอบที่ระบุ
    this.root.querySelectorAll('[data-action="clear-session-assigns"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const sId = btn.getAttribute('data-session-id');
        const sess = appState.sessions.find(s => s.id === sId);
        const name = sess ? sess.name : sId;
        if (await this.showOfficialConfirm(`คุณต้องการล้างผู้คุมทั้งหมดเฉพาะในรอบ "${name}" ใช่หรือไม่?`)) {
          appState.clearSessionAssignments(sId);
          this.render();
        }
      });
    });

    // ยกเลิก/ลบรอบการสอบออกจากระบบ
    this.root.querySelectorAll('[data-action="cancel-session"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const sId = btn.getAttribute('data-session-id');
        const sess = appState.sessions.find(s => s.id === sId);
        const name = sess ? `${sess.name} (${sId})` : sId;
        if (await this.showOfficialConfirm(`คุณต้องการยกเลิกและลบรอบการสอบ "${name}" ออกจากระบบใช่หรือไม่?\n\n(ข้อมูลการจัดผู้คุมและห้องสอบในรอบนี้จะถูกลบออกทั้งหมด)`)) {
          appState.deleteSession(sId);
          this.render();
        }
      });
    });

    // Modal: Toggle Lock
    this.root.querySelectorAll('[data-action="toggle-lock"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const aId = btn.getAttribute('data-assign-id');
        appState.toggleLockAssignment(aId);
        this.activeModal = null;
        this.render();
      });
    });

    // Modal: Remove Assignment
    this.root.querySelectorAll('[data-action="remove-assign"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const aId = btn.getAttribute('data-assign-id');
        appState.removeAssignment(aId);
        this.activeModal = null;
        this.render();
      });
    });

    // Sudden leave selects
    const leaveSessionSelect = this.root.querySelector('#select-leave-session');
    const leaveProctorSelect = this.root.querySelector('#select-leave-proctor');
    if (leaveSessionSelect && leaveProctorSelect) {
      leaveSessionSelect.addEventListener('change', () => this.updateSuddenLeaveCandidates());
      leaveProctorSelect.addEventListener('change', () => this.updateSuddenLeaveCandidates());
    }

    // Modal Cancel Button (ซิงก์ค้างจากการแก้ไขจากแท็บอื่นเมื่อปิดโมดอล)
    const cancelModalBtn = this.root.querySelector('#btn-cancel-modal');
    if (cancelModalBtn) {
      cancelModalBtn.addEventListener('click', () => {
        this.activeModal = null;
        this.render();
        this.flushPendingExternalSync();
      });
    }

    // Master Data: Add Button
    const addMasterBtn = this.root.querySelector('#btn-add-master-item');
    if (addMasterBtn) {
      addMasterBtn.addEventListener('click', () => {
        const itemType = (this.masterDataSubTab === 'proctors' && this.proctorFilterType === 'unavail') ? 'unavail' : this.masterDataSubTab;
        this.activeModal = {
          type: 'modal-master-' + itemType,
          data: null
        };
        this.render();
      });
    }

    // Master Data: Edit Buttons
    this.root.querySelectorAll('[data-action="edit-master"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const type = btn.getAttribute('data-type');
        const id = btn.getAttribute('data-id');
        let item = null;
        if (type === 'master-staff') {
          item = (appState.masterStaff || []).find(p => String(p.id) === String(id))
            || (appState.proctors || []).find(p => String(p.id) === String(id));
          this.staffModalCustomSubUnit = false;
        } else if (type === 'proctors') {
          item = appState.proctors.find(p => String(p.id) === String(id));
        } else if (type === 'rooms') item = appState.rooms.find(r => r.id === id);
        else if (type === 'sessions') item = appState.sessions.find(s => s.id === id);
        else if (type === 'unavail') item = appState.unavailabilities.find(u => u.id === id);
        else if (type === 'examinees') item = (appState.examinees || []).find(e => String(e.id) === String(id));

        if (item) {
          this.activeModal = {
            type: 'modal-' + type,
            data: JSON.parse(JSON.stringify(item))
          };
          if (type !== 'master-staff') {
            this.activeModal.type = 'modal-master-' + type;
          }
          this.render();
        }
      });
    });

    // Master Data: Delete Buttons
    this.root.querySelectorAll('[data-action="delete-master"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const type = btn.getAttribute('data-type');
        const id = btn.getAttribute('data-id');
        let name = id;
        if (type === 'master-staff') {
          const p = (appState.masterStaff || []).find(x => String(x.id) === String(id))
            || (appState.proctors || []).find(x => String(x.id) === String(id));
          if (p) name = `${p.academicTitle ? p.academicTitle + ' ' : ''}${p.firstName} ${p.lastName} (${id})`.trim();
        } else if (type === 'proctors') {
          const p = appState.proctors.find(x => x.id === id);
          if (p) name = `${p.firstName} ${p.lastName} (${id})`;
        } else if (type === 'rooms') {
          const r = appState.rooms.find(x => x.id === id);
          if (r) name = `${r.name} (${id})`;
        } else if (type === 'sessions') {
          const s = appState.sessions.find(x => x.id === id);
          if (s) name = `${s.name} (${id})`;
        } else if (type === 'unavail') {
          const u = (appState.unavailabilities || []).find(x => x.id === id);
          const p = u ? appState.proctors.find(x => x.id === u.proctorId) : null;
          name = p ? `ช่วงเวลาไม่ว่างของ ${p.firstName} ${p.lastName}` : `ช่วงเวลาไม่ว่าง (${id})`;
        } else if (type === 'examinees') {
          const ex = (appState.examinees || []).find(x => String(x.id) === String(id));
          name = ex ? `ผู้เข้าสอบ ${ex.firstName} ${ex.lastName} (${id})` : `ผู้เข้าสอบ (${id})`;
        }

        if (await this.showOfficialConfirm(`คุณต้องการลบข้อมูล "${name}" ใช่หรือไม่?`)) {
          if (type === 'master-staff') appState.deleteMasterStaff(id);
          else if (type === 'proctors') appState.deleteProctor(id);
          else if (type === 'rooms') appState.deleteRoom(id);
          else if (type === 'sessions') appState.deleteSession(id);
          else if (type === 'unavail') appState.deleteUnavailability(id);
          else if (type === 'examinees') appState.deleteExaminee(id);
          this.showToast(`ลบข้อมูล "${name}" เรียบร้อยแล้ว`, 'info');
          this.render();
        }
      });
    });

    // Master Staff Directory Modal: Handlers
    const masterStaffForm = this.root.querySelector('#form-master-staff');
    if (masterStaffForm) {
      // Toggle พิมพ์ระบุเองสำหรับหน่วยงานย่อย
      const toggleSubUnitBtn = this.root.querySelector('#btn-toggle-custom-subunit');
      if (toggleSubUnitBtn) {
        toggleSubUnitBtn.addEventListener('click', () => {
          const fd = new FormData(masterStaffForm);
          const fullNameVal = (fd.get('fullName') || '').trim();
          const parsed = this.parseFullNameString(fullNameVal);
          this.activeModal.data = {
            ...(this.activeModal.data || {}),
            id: (fd.get('id') || '').trim(),
            nationalId: (fd.get('nationalId') || '').trim(),
            academicTitle: parsed.academicTitle,
            firstName: parsed.firstName,
            lastName: parsed.lastName,
            position: (fd.get('position') || '').trim(),
            unit: (fd.get('unit') || '').trim(),
            subUnit: (fd.get('subUnit') || '').trim(),
            phone: (fd.get('phone') || '').trim(),
            email: (fd.get('email') || '').trim(),
            systemRole: fd.get('systemRole') || 'proctor',
            proctorType: fd.get('proctorType') || 'staff',
            isActive: Boolean(this.root.querySelector('#chk-staff-modal-active')?.checked)
          };
          this.staffModalCustomSubUnit = !this.staffModalCustomSubUnit;
          this.render();
        });
      }

      // Live Toggle Switch styling for สถานะความพร้อมปฏิบัติหน้าที่
      const activeSwitch = this.root.querySelector('#chk-staff-modal-active');
      if (activeSwitch) {
        activeSwitch.addEventListener('change', (e) => {
          const on = e.target.checked;
          const track = this.root.querySelector('#staff-active-switch-track');
          const knob = this.root.querySelector('#staff-active-switch-knob');
          const label = this.root.querySelector('#staff-active-switch-label');
          if (track) track.style.background = on ? 'var(--brand-purple, #3B1F54)' : '#CBD5E1';
          if (knob) knob.style.left = on ? '23px' : '3px';
          if (label) {
            label.textContent = on ? 'เปิดใช้งาน (พร้อมคุมสอบ)' : 'ปิดใช้งาน';
            label.style.color = on ? 'var(--brand-purple, #3B1F54)' : '#64748B';
          }
        });
      }

      // Link: กำหนดสิทธิ์รายด้าน -> open Admin Roles modal
      const modalAdminLink = this.root.querySelector('#btn-staff-modal-admin-roles');
      if (modalAdminLink) {
        modalAdminLink.addEventListener('click', () => {
          this.activeModal = { type: 'modal-admin-roles' };
          this.render();
        });
      }

      // Submit Form
      masterStaffForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(masterStaffForm);
        const phone = (fd.get('phone') || '').trim();
        const phoneErr = this.root.querySelector('#staff-phone-validation-error');
        const phoneInput = this.root.querySelector('#input-modal-staff-phone');
        if (phone) {
          const digits = phone.replace(/[-\s]/g, '');
          if (!/^[0-9]{9,10}$/.test(digits)) {
            if (phoneErr) phoneErr.style.display = 'block';
            if (phoneInput) {
              phoneInput.focus();
              phoneInput.style.borderColor = '#dc2626';
            }
            return;
          }
        }
        if (phoneErr) phoneErr.style.display = 'none';
        if (phoneInput) phoneInput.style.borderColor = '';

        const unitVal = (fd.get('unit') || '').trim();
        const subUnitVal = (fd.get('subUnit') || '').trim();
        if (unitVal && appState.addOrgUnit) appState.addOrgUnit('main', unitVal);
        if (subUnitVal && appState.addOrgUnit) appState.addOrgUnit('sub', subUnitVal);

        const parsed = this.parseFullNameString((fd.get('fullName') || '').trim());
        const proctorType = fd.get('proctorType') || 'staff';
        const level = proctorType === 'faculty' ? 'chief' : 'assistant';
        const positionVal = (fd.get('position') || '').trim() || (proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่');
        const isActiveVal = Boolean(this.root.querySelector('#chk-staff-modal-active')?.checked);

        appState.saveMasterStaff({
          originalId: (fd.get('originalId') || '').trim(),
          id: (fd.get('id') || '').trim(),
          nationalId: (fd.get('nationalId') || '').trim(),
          academicTitle: parsed.academicTitle,
          firstName: parsed.firstName,
          lastName: parsed.lastName,
          position: positionVal,
          proctorType,
          level,
          unit: unitVal,
          department: unitVal,
          subUnit: subUnitVal,
          phone,
          email: (fd.get('email') || '').trim(),
          systemRole: fd.get('systemRole') || 'proctor',
          isActive: isActiveVal
        });

        this.staffModalCustomSubUnit = false;
        this.activeModal = null;
        this.showToast('บันทึกข้อมูลบุคลากรเรียบร้อยแล้ว', 'success');
        this.render();
      });
    }

    // Master Data: Submit Proctor Form
    const proctorForm = this.root.querySelector('#form-master-proctor');
    if (proctorForm) {
      proctorForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(proctorForm);
        const isQuotaOnly = fd.get('quotaOnly') === '1';
        const existingId = fd.get('id');
        const existingP = existingId ? appState.proctors.find(p => String(p.id) === String(existingId)) : null;

        // 1. Phone validation (9-10 digits) if provided in full-edit mode
        const phone = isQuotaOnly ? (existingP?.phone || '') : (fd.get('phone') || '').trim();
        if (!isQuotaOnly) {
          const phoneErr = this.root.querySelector('#phone-validation-error');
          const phoneInput = this.root.querySelector('#input-modal-proctor-phone');
          if (phone) {
            const digits = phone.replace(/[-\s]/g, '');
            if (!/^[0-9]{9,10}$/.test(digits)) {
              if (phoneErr) phoneErr.style.display = 'block';
              if (phoneInput) {
                phoneInput.focus();
                phoneInput.style.borderColor = '#dc2626';
              }
              return;
            }
          }
          if (phoneErr) phoneErr.style.display = 'none';
          if (phoneInput) phoneInput.style.borderColor = '';
        }

        // 2. Deactivation check: if changing active -> inactive, warn if active assignments exist
        const isActivating = fd.get('isActive') === '1';
        if (existingId && !isActivating) {
          if (existingP && existingP.isActive !== false) {
            const shiftCount = appState.getProctorActiveAssignmentsCount(existingId);
            if (shiftCount > 0) {
              const ok = await this.showOfficialConfirm(`บุคลากรท่านนี้มีตารางปฏิบัติหน้าที่อยู่จำนวน ${shiftCount} กะ\n\nการปิดใช้งานจะไม่ลบกะที่มีอยู่แล้ว แต่จะไม่ถูกจัดเข้าตารางใหม่\n\nต้องการปิดใช้งานใช่หรือไม่?`);
              if (!ok) return;
            }
          }
        }

        const selectedDates = fd.getAll('availableDates');
        if (isQuotaOnly) {
          appState.saveProctor({
            id: existingId || undefined,
            pool: fd.get('pool') || existingP?.pool || 'core',
            level: fd.get('level') || existingP?.level || 'assistant',
            dailyQuota: Number(fd.get('dailyQuota')) || 2,
            projectQuota: Number(fd.get('projectQuota')) ?? 6,
            maxHours: Number(fd.get('maxHours')) || 18,
            availableDates: selectedDates,
            sessionPattern: fd.get('sessionPattern') !== null ? fd.get('sessionPattern') : '',
            isActive: isActivating
          });
          this.activeModal = null;
          this.showToast('บันทึกกลุ่มและโควต้าผู้คุมสอบเรียบร้อยแล้ว', 'success');
          this.render();
          return;
        }

        const unitVal = (fd.get('unit') || fd.get('department') || '').trim();
        const subUnitVal = (fd.get('subUnit') || '').trim();

        // Seed custom unit/subunit if newly entered
        if (unitVal && appState.addOrgUnit) appState.addOrgUnit('main', unitVal);
        if (subUnitVal && appState.addOrgUnit) appState.addOrgUnit('sub', subUnitVal);

        appState.saveProctor({
          id: existingId || undefined,
          academicTitle: fd.get('academicTitle'),
          firstName: fd.get('firstName'),
          lastName: fd.get('lastName'),
          position: (fd.get('position') || '').trim() || (fd.get('proctorType') === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่'),
          proctorType: fd.get('proctorType'),
          level: fd.get('level'),
          department: unitVal,
          unit: unitVal,
          subUnit: subUnitVal,
          email: fd.get('email'),
          phone: phone,
          systemRole: fd.get('systemRole') || 'proctor',
          dailyQuota: Number(fd.get('dailyQuota')) || 2,
          projectQuota: Number(fd.get('projectQuota')) ?? 6,
          maxHours: Number(fd.get('maxHours')) || 18,
          availableDates: selectedDates,
          sessionPattern: fd.get('sessionPattern') !== null ? fd.get('sessionPattern') : '',
          isActive: isActivating
        });

        this.activeModal = null;
        this.showToast('บันทึกข้อมูลบุคลากรเรียบร้อยแล้ว', 'success');
        this.render();
      });
    }


    // --- 10. Staff Directory Interactive Handlers ---
    // (A) Search with debounce (150ms)
    const staffSearchInput = this.root.querySelector('#input-search-staff');
    if (staffSearchInput) {
      staffSearchInput.addEventListener('input', (e) => {
        clearTimeout(this._staffSearchTimeout);
        const query = e.target.value;
        this._staffSearchTimeout = setTimeout(() => {
          this.staffSearchQuery = query;
          this.staffPage = 1;
          this.render();
          const nextInput = this.root.querySelector('#input-search-staff');
          if (nextInput) {
            nextInput.focus();
            const len = nextInput.value.length;
            nextInput.setSelectionRange(len, len);
          }
        }, 150);
      });
    }

    // (B) Summary Cards click to filter
    this.root.querySelectorAll('[data-staff-summary]').forEach(card => {
      card.addEventListener('click', () => {
        const type = card.getAttribute('data-staff-summary');
        this.staffSummaryFilter = type;
        this.staffPage = 1;
        this.render();
      });
    });

    // (C) Status filter dropdown
    const filterStaffUnitSelect = this.root.querySelector('#filter-staff-unit');
    if (filterStaffUnitSelect) {
      filterStaffUnitSelect.addEventListener('change', (e) => {
        this.staffFilterUnit = e.target.value;
        this.staffFilterSubUnit = '';
        this.staffPage = 1;
        this.render();
      });
    }

    const filterStaffSubUnitSelect = this.root.querySelector('#filter-staff-subunit');
    if (filterStaffSubUnitSelect) {
      filterStaffSubUnitSelect.addEventListener('change', (e) => {
        this.staffFilterSubUnit = e.target.value;
        this.staffPage = 1;
        this.render();
      });
    }

    const staffStatusSelect = this.root.querySelector('#select-filter-status');
    if (staffStatusSelect) {
      staffStatusSelect.addEventListener('change', (e) => {
        this.staffFilterStatus = e.target.value;
        this.staffSummaryFilter = 'all';
        this.staffPage = 1;
        this.render();
      });
    }

    // (D) Proctor type segmented chips
    this.root.querySelectorAll('.proctor-type-chip[data-proctor-type]').forEach(chip => {
      chip.addEventListener('click', () => {
        this.proctorFilterType = chip.getAttribute('data-proctor-type');
        this.staffPage = 1;
        this.render();
      });
    });

    // (E) Level & Quota filters
    const staffLevelSelect = this.root.querySelector('#select-filter-level');
    if (staffLevelSelect) {
      staffLevelSelect.addEventListener('change', (e) => {
        this.proctorFilterLevel = e.target.value;
        this.staffPage = 1;
        this.render();
      });
    }
    const staffQuotaSelect = this.root.querySelector('#select-filter-quota');
    if (staffQuotaSelect) {
      staffQuotaSelect.addEventListener('change', (e) => {
        this.proctorFilterQuota = e.target.value;
        this.staffPage = 1;
        this.render();
      });
    }

    // (F) Clear filters button
    const clearStaffFiltersBtn = this.root.querySelector('#btn-clear-staff-filters, #btn-clear-staff-filters-empty');
    if (clearStaffFiltersBtn) {
      clearStaffFiltersBtn.addEventListener('click', () => {
        this.staffSearchQuery = '';
        this.staffFilterUnit = '';
        this.staffFilterSubUnit = '';
        this.staffFilterStatus = 'all';
        this.staffSummaryFilter = 'all';
        this.proctorFilterType = 'all';
        this.proctorFilterLevel = 'all';
        this.proctorFilterQuota = 'all';
        this.staffPage = 1;
        this.render();
      });
    }

    // (G) Toggle active status pill
    this.root.querySelectorAll('[data-action="toggle-proctor-active"]').forEach(pill => {
      pill.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const id = pill.getAttribute('data-id');
        const m = (appState.masterStaff || []).find(x => String(x.id) === String(id));
        const p = (appState.proctors || []).find(x => String(x.id) === String(id));
        const target = m || p;
        if (!target) return;

        const willDeactivate = (target.isActive !== false);
        if (willDeactivate) {
          const shiftCount = appState.getProctorActiveAssignmentsCount(id);
          if (shiftCount > 0) {
            const ok = await this.showOfficialConfirm(`บุคลากรท่านนี้มีตารางปฏิบัติหน้าที่อยู่จำนวน ${shiftCount} กะ\n\nการปิดใช้งานจะไม่ลบกะที่มีอยู่แล้ว แต่จะไม่ถูกจัดเข้าตารางใหม่\n\nต้องการปิดใช้งานใช่หรือไม่?`);
            if (!ok) return;
          }
          target.isActive = false;
          this.showToast(`ปิดใช้งาน ${target.firstName} ${target.lastName} แล้ว (ไม่ลบกะเดิม)`, 'info');
        } else {
          target.isActive = true;
          this.showToast(`เปิดใช้งาน ${target.firstName} ${target.lastName} แล้ว`, 'success');
        }

        if (m) {
          appState.saveMasterStaff(m);
        } else if (p) {
          appState.saveProctor(p);
        }
        this.render();
      });
    });

    // (H) Pagination controls
    const staffPageSizeSelect = this.root.querySelector('#select-staff-page-size');
    if (staffPageSizeSelect) {
      staffPageSizeSelect.addEventListener('change', (e) => {
        this.staffPageSize = Number(e.target.value) || 20;
        this.staffPage = 1;
        this.render();
      });
    }
    this.root.querySelectorAll('[data-staff-page]').forEach(pageBtn => {
      pageBtn.addEventListener('click', () => {
        const val = pageBtn.getAttribute('data-staff-page');
        const allCount = ((appState.masterStaff && appState.masterStaff.length > 0) ? appState.masterStaff : (appState.proctors || [])).length;
        const totalP = Math.ceil(allCount / (this.staffPageSize || 20)) || 1;
        if (val === 'prev') {
          if (this.staffPage > 1) this.staffPage--;
        } else if (val === 'next') {
          if (this.staffPage < totalP) this.staffPage++;
        } else {
          this.staffPage = Number(val) || 1;
        }
        this.render();
      });
    });

    // (I) Top Special Buttons (Excel, Admin, BRU SSO, Add Gold)
    const addGoldBtn = this.root.querySelector('#btn-add-proctor-gold');
    if (addGoldBtn) {
      addGoldBtn.addEventListener('click', () => {
        this.staffModalCustomSubUnit = false;
        this.activeModal = { type: 'modal-master-staff', data: null };
        this.render();
      });
    }
    const exportStaffExcelBtn = this.root.querySelector('#btn-export-staff-excel');
    if (exportStaffExcelBtn) {
      exportStaffExcelBtn.addEventListener('click', () => {
        this.exportStaffToExcel();
        this.showToast('ส่งออกข้อมูลบุคลากรเป็นไฟล์ Excel เรียบร้อยแล้ว', 'success');
      });
    }
    const manageAdminBtn = this.root.querySelector('#btn-manage-admin-roles');
    if (manageAdminBtn) {
      manageAdminBtn.addEventListener('click', () => {
        if (!appState.canManageAdminRoles()) {
          this.showToast('เฉพาะ Head Admin เท่านั้นที่สามารถกำหนดสิทธิ์ Admin ได้', 'error');
          return;
        }
        this.activeModal = { type: 'modal-admin-roles' };
        this.render();
      });
    }
    const syncSsoBtn = this.root.querySelector('#btn-sync-bru-sso');
    if (syncSsoBtn) {
      syncSsoBtn.addEventListener('click', () => {
        this.activeModal = { type: 'modal-sync-sso' };
        this.render();
      });
    }

    // (J) Interactive Combobox (.bru-combobox)
    this.root.querySelectorAll('.bru-combobox').forEach(combo => {
      const comboId = combo.getAttribute('data-combobox-id');
      const allowCustom = combo.getAttribute('data-allow-custom') === 'true';
      const textInput = combo.querySelector('.bru-combobox-input');
      const hiddenInput = combo.querySelector(`#${comboId}`);
      const toggleBtn = combo.querySelector('.bru-combobox-toggle');
      const dropdown = combo.querySelector('.bru-combobox-dropdown');
      const addNewEl = combo.querySelector('.bru-combobox-add-new');
      const customTextSpan = combo.querySelector('.bru-combobox-custom-text');

      const openDropdown = () => {
        this.root.querySelectorAll('.bru-combobox-dropdown.show').forEach(d => {
          if (d !== dropdown) d.classList.remove('show');
        });
        if (dropdown) dropdown.classList.add('show');
      };

      const closeDropdown = () => {
        if (dropdown) dropdown.classList.remove('show');
      };

      if (textInput) {
        textInput.addEventListener('focus', openDropdown);
        textInput.addEventListener('click', openDropdown);
        textInput.addEventListener('input', (e) => {
          openDropdown();
          const filter = e.target.value.toLowerCase().trim();
          let matchCount = 0;
          let exactMatch = false;

          dropdown.querySelectorAll('.bru-combobox-item').forEach(item => {
            const val = (item.getAttribute('data-value') || '').toLowerCase();
            const text = (item.textContent || '').toLowerCase();
            if (!filter || val.includes(filter) || text.includes(filter)) {
              item.style.display = 'flex';
              matchCount++;
              if (val === filter || text === filter) exactMatch = true;
            } else {
              item.style.display = 'none';
            }
          });

          if (allowCustom && addNewEl) {
            if (filter && !exactMatch) {
              addNewEl.style.display = 'flex';
              if (customTextSpan) customTextSpan.textContent = e.target.value.trim();
            } else {
              addNewEl.style.display = 'none';
            }
          }
        });
      }

      if (toggleBtn) {
        toggleBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (dropdown && dropdown.classList.contains('show')) {
            closeDropdown();
          } else {
            openDropdown();
            if (textInput) textInput.focus();
          }
        });
      }

      // Option item click
      if (dropdown) {
        dropdown.addEventListener('click', (e) => {
          const item = e.target.closest('.bru-combobox-item');
          if (item) {
            e.stopPropagation();
            const val = item.getAttribute('data-value') || '';
            const label = item.querySelector('span') ? item.querySelector('span').textContent.trim() : val;
            if (hiddenInput) hiddenInput.value = val;
            if (textInput) textInput.value = label;
            closeDropdown();

            // Trigger change event for filters
            if (comboId === 'filter-staff-unit') {
              this.staffFilterUnit = val;
              this.staffFilterSubUnit = '';
              this.staffPage = 1;
              this.render();
            } else if (comboId === 'filter-staff-subunit') {
              this.staffFilterSubUnit = val;
              this.staffPage = 1;
              this.render();
            }
            return;
          }

          const addNew = e.target.closest('.bru-combobox-add-new');
          if (addNew && textInput) {
            e.stopPropagation();
            const customVal = textInput.value.trim();
            if (customVal) {
              if (hiddenInput) hiddenInput.value = customVal;
              closeDropdown();
              if (comboId === 'filter-staff-unit') {
                if (appState.addOrgUnit) appState.addOrgUnit('main', customVal);
                this.staffFilterUnit = customVal;
                this.staffFilterSubUnit = '';
                this.staffPage = 1;
                this.render();
              } else if (comboId === 'filter-staff-subunit') {
                if (appState.addOrgUnit) appState.addOrgUnit('sub', customVal);
                this.staffFilterSubUnit = customVal;
                this.staffPage = 1;
                this.render();
              }
            }
          }
        });
      }
    });

    // Close combobox when clicking outside
    if (!this._comboboxDocClickBound) {
      this._comboboxDocClickBound = true;
      document.addEventListener('click', (e) => {
        if (!e.target.closest('.bru-combobox')) {
          document.querySelectorAll('.bru-combobox-dropdown.show').forEach(d => d.classList.remove('show'));
        }
      });
    }

    // (K) Admin Roles Modal handlers
    const adminSearchInput = this.root.querySelector('#input-search-admin-modal');
    if (adminSearchInput) {
      adminSearchInput.addEventListener('input', (e) => {
        const q = e.target.value.toLowerCase().trim();
        this.root.querySelectorAll('.admin-role-row').forEach(row => {
          const text = row.textContent.toLowerCase();
          row.style.display = text.includes(q) ? 'flex' : 'none';
        });
      });
    }

    this.root.querySelectorAll('[data-action="toggle-admin-role-modal"]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!appState.canManageAdminRoles()) {
          this.showToast('เฉพาะ Head Admin เท่านั้นที่ปรับสิทธิ์ผู้ดูแลได้', 'error');
          return;
        }
        const id = btn.getAttribute('data-id');
        if (appState.isHeadAdminId(id)) {
          this.showToast('ไม่สามารถลดสิทธิ์บัญชี Head Admin หลักได้', 'error');
          return;
        }
        const isAdmin = btn.getAttribute('data-is-admin') === 'true';
        const masterTarget = (appState.masterStaff || []).find(x => String(x.id) === String(id));
        const proctorTarget = (appState.proctors || []).find(x => String(x.id) === String(id));
        const target = masterTarget || proctorTarget;
        if (!target) return;

        const nextRole = isAdmin ? 'proctor' : 'admin';
        if (masterTarget) {
          appState.saveMasterStaff({ ...masterTarget, systemRole: nextRole });
        } else if (proctorTarget) {
          appState.saveProctor({ ...proctorTarget, systemRole: nextRole });
        }
        this.showToast(
          isAdmin
            ? `เปลี่ยนสิทธิ์ของ ${target.firstName} ${target.lastName} เป็นผู้คุมสอบแล้ว`
            : `ตั้งค่าให้ ${target.firstName} ${target.lastName} เป็นผู้ดูแลระบบ (Admin) แล้ว`,
          isAdmin ? 'info' : 'success'
        );
        this.render();
      });
    });

    const closeAdminModalDoneBtn = this.root.querySelector('#btn-close-modal-done');
    if (closeAdminModalDoneBtn) {
      closeAdminModalDoneBtn.addEventListener('click', () => {
        this.activeModal = null;
        this.render();
      });
    }

    // (L) BRU SSO Sync Modal handlers (CSV Import)
    const ssoFileInput = this.root.querySelector('#input-sso-file');
    const ssoConfirmBtn = this.root.querySelector('#btn-confirm-sso-import');
    if (ssoFileInput) {
      ssoFileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (re) => {
          const text = re.target.result;
          const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
          if (lines.length <= 1) {
            this.showOfficialAlert('ไฟล์ไม่มีข้อมูลหรือมีเฉพาะหัวตาราง');
            return;
          }

          const headerCols = lines[0].split(',').map(c => c.trim().replace(/^["']|["']$/g, ''));
          const existingIds = new Set((appState.proctors || []).map(p => p.id));
          const parsed = [];
          let dupCount = 0;
          let newCount = 0;

          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(',').map(c => c.trim().replace(/^["']|["']$/g, ''));
            if (cols.length < 2) continue;

            const row = {};
            headerCols.forEach((h, idx) => { row[h] = cols[idx] || ''; });

            const id = row['รหัส'] || row['รหัสพนักงาน'] || row['id'] || cols[0];
            const name = row['ชื่อ'] || row['ชื่อ - นามสกุล'] || row['name'] || cols[1] || '';
            const pos = row['ตำแหน่ง'] || row['position'] || cols[2] || 'อาจารย์';
            const unit = row['คณะ'] || row['คณะ / สำนัก'] || row['unit'] || row['department'] || cols[3] || '';
            const subUnit = row['สาขา'] || row['สาขาวิชา'] || row['subUnit'] || cols[4] || '';
            const phone = row['เบอร์โทร'] || row['เบอร์โทรศัพท์'] || row['phone'] || cols[5] || '';

            if (existingIds.has(id)) {
              dupCount++;
            } else {
              newCount++;
            }

            parsed.push({ id, name, pos, unit, subUnit, phone });
          }

          this._pendingSsoList = parsed;

          const previewArea = this.root.querySelector('#sso-preview-area');
          if (previewArea) previewArea.style.display = 'flex';
          const newEl = this.root.querySelector('#sso-count-new');
          const dupEl = this.root.querySelector('#sso-count-dup');
          const totalEl = this.root.querySelector('#sso-count-total');
          if (newEl) newEl.textContent = newCount;
          if (dupEl) dupEl.textContent = dupCount;
          if (totalEl) totalEl.textContent = parsed.length;
          if (ssoConfirmBtn) ssoConfirmBtn.disabled = false;
        };
        reader.readAsText(file, 'utf-8');
      });
    }

    if (ssoConfirmBtn) {
      ssoConfirmBtn.addEventListener('click', () => {
        if (!this._pendingSsoList || this._pendingSsoList.length === 0) return;
        const skipDup = this.root.querySelector('#chk-sso-skip-duplicates')?.checked ?? true;
        const existingMap = new Map((appState.proctors || []).map(p => [p.id, p]));
        let imported = 0;

        this._pendingSsoList.forEach(item => {
          if (existingMap.has(item.id)) {
            if (!skipDup) {
              const p = existingMap.get(item.id);
              if (item.pos) p.position = item.pos;
              if (item.unit) { p.unit = item.unit; p.department = item.unit; }
              if (item.subUnit) p.subUnit = item.subUnit;
              if (item.phone) p.phone = item.phone;
              imported++;
            }
          } else {
            // New proctor
            const nameParts = (item.name || '').trim().split(/\s+/);
            const academicTitle = nameParts[0]?.includes('.') ? nameParts[0] : '';
            const firstName = academicTitle ? (nameParts[1] || '') : (nameParts[0] || item.id);
            const lastName = academicTitle ? nameParts.slice(2).join(' ') : nameParts.slice(1).join(' ');

            appState.proctors.push({
              id: item.id,
              academicTitle: academicTitle,
              firstName: firstName || item.id,
              lastName: lastName || '',
              position: item.pos || 'อาจารย์',
              unit: item.unit || 'ไม่ระบุ',
              department: item.unit || 'ไม่ระบุ',
              subUnit: item.subUnit || '',
              phone: item.phone || '',
              email: `${item.id.toLowerCase()}@bru.ac.th`,
              proctorType: item.pos?.includes('เจ้าหน้าที่') ? 'staff' : 'faculty',
              level: 'chief',
              dailyQuota: 2,
              projectQuota: 6,
              maxHours: 18,
              availableDates: ['2026-03-27', '2026-03-28', '2026-03-29'],
              sessionPattern: '',
              isActive: true,
              systemRole: 'proctor'
            });
            imported++;
          }
        });

        appState.notify();
        this.activeModal = null;
        this.showToast(`นำเข้าข้อมูลบุคลากรสำเร็จ ${imported} ท่าน`, 'success');
        this.render();
      });
    }


    // Master Data: Submit Room Form
    const roomForm = this.root.querySelector('#form-master-room');
    if (roomForm) {
      roomForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(roomForm);
        appState.saveRoom({
          id: fd.get('id') || undefined,
          name: fd.get('name'),
          building: fd.get('building'),
          floor: fd.get('floor'),
          capacity: fd.get('capacity'),
          roomType: fd.get('roomType'),
          accessibleForDisabled: fd.get('accessibleForDisabled') === '1',
          isActive: fd.get('isActive') === '1'
        });
        this.activeModal = null;
        this.render();
      });
    }

    // Master Data: Submit Session Form
    const sessionForm = this.root.querySelector('#form-master-session');
    if (sessionForm) {
      sessionForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(sessionForm);
        const date = fd.get('date');
        const startTime = fd.get('startTime');
        const endTime = fd.get('endTime');
        appState.saveSession({
          id: fd.get('id') || undefined,
          examProject: fd.get('examProject') || 'OCSC_69',
          name: fd.get('name'),
          date,
          startTime: `${date}T${startTime}:00+07:00`,
          endTime: `${date}T${endTime}:00+07:00`,
          prepMinutes: fd.get('prepMinutes'),
          wrapMinutes: fd.get('wrapMinutes'),
          organization: fd.get('organization')
        });
        this.activeModal = null;
        this.render();
      });
    }

    // Master Data: Submit Unavailability Form
    const unavailForm = this.root.querySelector('#form-master-unavail');
    if (unavailForm) {
      unavailForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(unavailForm);
        const date = fd.get('date');
        const startTime = fd.get('startTime');
        const endTime = fd.get('endTime');
        appState.saveUnavailability({
          id: fd.get('id') || undefined,
          proctorId: fd.get('proctorId'),
          startTime: `${date}T${startTime}:00+07:00`,
          endTime: `${date}T${endTime}:00+07:00`,
          reason: fd.get('reason')
        });
        this.activeModal = null;
        this.render();
      });
    }

    // Master Data: Switch Project inside Examinee Modal
    const examineeModalProjSel = this.root.querySelector('#examinee-modal-project');
    if (examineeModalProjSel && this.activeModal?.type === 'modal-master-examinees') {
      examineeModalProjSel.addEventListener('change', (e) => {
        const form = this.root.querySelector('#form-master-examinee');
        const nextProj = e.target.value === 'KSP_69' ? 'KSP_69' : 'OCSC_69';
        const fd = form ? new FormData(form) : null;
        this.activeModal.data = {
          ...(this.activeModal.data || {}),
          examProject: nextProj,
          id: fd ? fd.get('id') : (this.activeModal.data?.id || ''),
          citizenId: fd ? fd.get('citizenId') : (this.activeModal.data?.citizenId || ''),
          title: fd ? fd.get('title') : (this.activeModal.data?.title || 'นาย'),
          firstName: fd ? fd.get('firstName') : (this.activeModal.data?.firstName || ''),
          lastName: fd ? fd.get('lastName') : (this.activeModal.data?.lastName || ''),
          faculty: nextProj === 'KSP_69' ? 'สอบคุรุสภา (วิชาชีพครู)' : 'สอบ ก.พ. (ระดับปริญญาตรี)',
          major: nextProj === 'KSP_69' ? 'กลุ่มวิชาคอมพิวเตอร์ศึกษา' : '',
          roomCode: fd ? fd.get('roomCode') : (this.activeModal.data?.roomCode || ''),
          seatNumber: fd && fd.get('seatNumber') !== '' ? fd.get('seatNumber') : (this.activeModal.data?.seatNumber ?? ''),
          status: fd ? fd.get('status') : (this.activeModal.data?.status || 'confirmed'),
          specialNeeds: fd ? fd.get('specialNeeds') : (this.activeModal.data?.specialNeeds || ''),
          notes: fd ? fd.get('notes') : (this.activeModal.data?.notes || '')
        };
        this.render();
      });
    }

    // Master Data: Submit Examinee Form
    const examineeForm = this.root.querySelector('#form-master-examinee');
    if (examineeForm) {
      examineeForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(examineeForm);
        const seatVal = fd.get('seatNumber');
        const examProject = fd.get('examProject') === 'KSP_69' ? 'KSP_69' : 'OCSC_69';
        const res = appState.saveExaminee({
          id: fd.get('id'),
          citizenId: fd.get('citizenId'),
          title: fd.get('title'),
          firstName: fd.get('firstName'),
          lastName: fd.get('lastName'),
          examProject,
          faculty: fd.get('faculty'),
          major: examProject === 'OCSC_69' ? '' : fd.get('major'),
          sessionId: fd.get('sessionId'),
          roomCode: fd.get('roomCode'),
          seatNumber: seatVal !== '' && seatVal !== null ? Number(seatVal) : null,
          status: fd.get('status'),
          specialNeeds: fd.get('specialNeeds'),
          notes: fd.get('notes')
        }, { enforceProjectIsolation: true });
        if (res && res.error) {
          this.showOfficialAlert(res.error);
          return;
        }
        this.activeModal = null;
        this.render();
      });
    }

    // Examinees Events: Edit & Delete buttons
    this.root.querySelectorAll('[data-action="edit-examinee"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        const ex = (appState.examinees || []).find(e => String(e.id) === String(id));
        if (ex) {
          this.activeModal = {
            type: 'modal-master-examinees',
            data: JSON.parse(JSON.stringify(ex))
          };
          this.render();
        }
      });
    });

    this.root.querySelectorAll('[data-action="delete-examinee"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        const ex = (appState.examinees || []).find(e => String(e.id) === String(id));
        const name = ex ? `${ex.firstName} ${ex.lastName} (${id})` : id;
        if (await this.showOfficialConfirm(`คุณต้องการลบข้อมูลผู้เข้าสอบ "${name}" ใช่หรือไม่?`)) {
          appState.deleteExaminee(id);
          this.render();
        }
      });
    });

    // Examinees: CSV Download Template
    const dlExTplBtn = this.root.querySelector('#btn-download-examinee-template');
    if (dlExTplBtn) {
      dlExTplBtn.addEventListener('click', () => {
        triggerCSVDownload(generateExamineeCSVTemplate(), 'examinees_template.csv');
      });
    }

    // Examinees: CSV Export (ตามโครงการที่เลือก)
    const expExCsvBtn = this.root.querySelector('#btn-export-examinees-csv');
    if (expExCsvBtn) {
      expExCsvBtn.addEventListener('click', () => {
        const activeProj = this.examineeProject === 'KSP_69' ? 'KSP_69' : 'OCSC_69';
        const list = (appState.examinees || []).filter(ex => inferExamProject(ex) === activeProj);
        triggerCSVDownload(exportExamineesToCSV(list), `examinees_${activeProj}_${Date.now()}.csv`);
      });
    }

    // Examinees: CSV Import with Preview
    const importExCsvInp = this.root.querySelector('#file-import-examinees-csv');
    if (importExCsvInp) {
      importExCsvInp.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
          const reader = new FileReader();
          reader.onload = (evt) => {
            const rows = parseCSVWithEncoding(evt.target.result);
            if (rows.length > 0) {
              renderCSVPreviewModal(rows, appState, this);
            } else {
              this.showOfficialAlert('ไม่พบข้อมูลในไฟล์ CSV หรือไฟล์ว่างเปล่า');
            }
          };
          reader.readAsArrayBuffer(file);
        }
      });
    }

    // Examinees: Helper สำหรับดึงรายชื่อตามโครงการ/รอบ/ห้อง/ระดับวุฒิ เพื่อพิมพ์ A4
    const getExamineesForPrint = (overrideRoomCode = null) => {
      const activeProj = this.examineeProject === 'KSP_69' ? 'KSP_69' : 'OCSC_69';
      const targetRoom = overrideRoomCode || (this.examineeFilterRoom !== 'all' && this.examineeFilterRoom !== 'unassigned' ? this.examineeFilterRoom : null);
      const lvlFilter = this.examineeFilterLevel || 'all';
      return (appState.examinees || []).filter(ex => {
        if (inferExamProject(ex) !== activeProj) return false;
        if (this.examineeFilterSession !== 'all' && String(ex.sessionId || '').toUpperCase() !== String(this.examineeFilterSession).toUpperCase()) return false;
        if (targetRoom && (ex.roomCode || ex.roomId) !== targetRoom) return false;
        if (lvlFilter !== 'all') {
          const std = getStandardizedExamTrack({ ...ex });
          if (activeProj === 'OCSC_69' && std.track !== lvlFilter) return false;
          if (activeProj === 'KSP_69' && (std.major || std.track) !== lvlFilter) return false;
        }
        return true;
      });
    };

    // Examinees: Print Attendance Sheet (A4)
    const onPrintExaminees = () => {
      const activeProj = this.examineeProject === 'KSP_69' ? 'KSP_69' : 'OCSC_69';
      const list = getExamineesForPrint();
      const fallbackSessId = list[0]?.sessionId || appState.sessions[0]?.id || 'S01';
      const sessId = this.examineeFilterSession !== 'all' ? this.examineeFilterSession : fallbackSessId;
      const sess = appState.sessions.find(s => String(s.id).toUpperCase() === String(sessId).toUpperCase());
      const rm = (this.examineeFilterRoom !== 'all' && this.examineeFilterRoom !== 'unassigned')
        ? appState.rooms.find(r => (r.roomCode || r.code) === this.examineeFilterRoom)
        : null;
      openPrintableExamineeAttendanceSheet({
        appState,
        session: sess,
        room: rm,
        examinees: list,
        masked: Boolean(this.maskPDPA),
        examProject: activeProj
      });
    };
    this.root.querySelector('#btn-print-examinees-sheet')?.addEventListener('click', onPrintExaminees);
    this.root.querySelector('#btn-quick-print-examinees')?.addEventListener('click', onPrintExaminees);

    // Examinees: Clear Session Examinees
    this.root.querySelector('#btn-clear-session-examinees-menu')?.addEventListener('click', async () => {
      if (this.examineeFilterSession !== 'all') {
        if (await this.showOfficialConfirm(`คุณต้องการลบข้อมูลผู้เข้าสอบในรอบ "${this.examineeFilterSession}" ทั้งหมดใช่หรือไม่?`)) {
          const count = appState.clearSessionExaminees(this.examineeFilterSession);
          this.showOfficialAlert(`ลบข้อมูลผู้เข้าสอบรอบนี้สำเร็จ ${count} คน`);
          this.render();
        }
      }
    });

    // Examinees: Search Debounce & Filters
    const exSearchInp = this.root.querySelector('#input-search-examinees');
    if (exSearchInp) {
      exSearchInp.addEventListener('input', (e) => {
        this.examineeSearchQuery = e.target.value;
        this.examineeCurrentPage = 1;
        if (this._exSearchTimer) clearTimeout(this._exSearchTimer);
        this._exSearchTimer = setTimeout(() => {
          this.render();
          const reFocus = this.root.querySelector('#input-search-examinees');
          if (reFocus) {
            reFocus.focus();
            reFocus.setSelectionRange(reFocus.value.length, reFocus.value.length);
          }
        }, 250);
      });
    }

    this.root.querySelector('#select-filter-examinee-session')?.addEventListener('change', (e) => {
      this.examineeFilterSession = e.target.value;
      this.examineeCurrentPage = 1;
      this.render();
    });

    this.root.querySelector('#select-filter-examinee-room')?.addEventListener('change', (e) => {
      this.examineeFilterRoom = e.target.value;
      this.examineeCurrentPage = 1;
      this.render();
    });

    this.root.querySelector('#select-filter-examinee-level')?.addEventListener('change', (e) => {
      this.examineeFilterLevel = e.target.value;
      this.examineeCurrentPage = 1;
      this.render();
    });

    this.root.querySelector('#chk-filter-unseated')?.addEventListener('change', (e) => {
      this.examineeFilterUnseatedOnly = e.target.checked;
      this.examineeSummaryFilter = e.target.checked ? 'unseated' : 'all';
      this.examineeCurrentPage = 1;
      this.render();
    });

    this.root.querySelector('#chk-filter-special')?.addEventListener('change', (e) => {
      this.examineeFilterSpecialNeedsOnly = e.target.checked;
      this.examineeCurrentPage = 1;
      this.render();
    });

    this.root.querySelector('#btn-toggle-examinee-pdpa')?.addEventListener('change', (e) => {
      this.maskPDPA = e.target.checked;
      if (!this.maskPDPA && this.examineeUnmaskedIds instanceof Set) {
        this.examineeUnmaskedIds.clear();
      }
      this.render();
    });

    this.root.querySelector('#btn-clear-examinee-filters')?.addEventListener('click', () => {
      this.examineeSearchQuery = '';
      this.examineeFilterSession = 'all';
      this.examineeFilterRoom = 'all';
      this.examineeFilterLevel = 'all';
      this.examineeSummaryFilter = 'all';
      this.examineeFilterUnseatedOnly = false;
      this.examineeFilterSpecialNeedsOnly = false;
      this.examineeCurrentPage = 1;
      this.render();
    });

    this.root.querySelector('#btn-examinee-prev-page')?.addEventListener('click', () => {
      this.examineeCurrentPage = Math.max(1, (this.examineeCurrentPage || 1) - 1);
      this.render();
    });

    this.root.querySelector('#btn-examinee-next-page')?.addEventListener('click', () => {
      this.examineeCurrentPage = (this.examineeCurrentPage || 1) + 1;
      this.render();
    });

    // Examinees: Page Size Selector
    this.root.querySelector('#select-examinee-page-size')?.addEventListener('change', (e) => {
      this.examineePageSize = e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10);
      this.examineeCurrentPage = 1;
      this.render();
    });

    // Examinees: Print This Room Sheet (A4)
    this.root.querySelector('#btn-print-this-room')?.addEventListener('click', (e) => {
      const rCode = e.currentTarget.getAttribute('data-room');
      const rm = appState.rooms.find(r => (r.roomCode || r.code) === rCode) || { roomCode: rCode, code: rCode, capacity: 40 };
      const list = getExamineesForPrint(rCode);
      const activeProj = this.examineeProject === 'KSP_69' ? 'KSP_69' : 'OCSC_69';
      const fallbackSessId = list[0]?.sessionId || appState.sessions[0]?.id || 'S01';
      const sessId = this.examineeFilterSession !== 'all' ? this.examineeFilterSession : fallbackSessId;
      const sess = appState.sessions.find(s => String(s.id).toUpperCase() === String(sessId).toUpperCase());
      openPrintableExamineeAttendanceSheet({
        appState,
        session: sess,
        room: rm,
        examinees: list,
        masked: Boolean(this.maskPDPA),
        examProject: activeProj
      });
    });

    // Examinees: Quick View Room Seating Plan
    this.root.querySelector('#btn-quick-goto-room-grid')?.addEventListener('click', (e) => {
      const rCode = e.currentTarget.getAttribute('data-room');
      this.currentTab = 'rooms';
      this.roomsSubTab = 'seating-grid';
      this.activeSeatingRoomId = rCode;
      this.render();
    });

    // สลับบัญชี (เฉพาะ Admin ที่ล็อกอินแล้วเท่านั้น) หรือเปิดหน้าล็อกอิน
    const openUserModal = () => {
      if (appState.isAdmin()) {
        this.activeModal = { type: 'switch-user', data: null };
      } else {
        this.loginMode = 'admin';
        this.activeModal = { type: 'modal-login', data: null };
      }
      this.render();
    };
    const openUserBtn = this.root.querySelector('#btn-open-user-modal');
    if (openUserBtn) {
      openUserBtn.addEventListener('click', () => {
        if (appState.isAdmin()) {
          openUserModal();
        }
      });
    }
    const openUserBtnInline = this.root.querySelector('#btn-open-user-modal-inline');
    if (openUserBtnInline) openUserBtnInline.addEventListener('click', openUserModal);
    const openUserBtnNotice = this.root.querySelector('#btn-open-user-modal-notice');
    if (openUserBtnNotice) openUserBtnNotice.addEventListener('click', openUserModal);

    // Confirm Switch User
    const DEMO_TEACHER_PROFILES = {
      TEST_TEACHER_1: {
        id: 'TEST_TEACHER_1', academicTitle: '', firstName: 'Test', lastName: 'Teacher 1',
        proctorType: 'faculty', level: 'chief', department: 'คณะครุศาสตร์ (บัญชีทดลอง)',
        unit: 'คณะครุศาสตร์ (บัญชีทดลอง)', subUnit: 'สาขาวิชาคอมพิวเตอร์ศึกษา', position: 'อาจารย์ (ทดลอง)',
        email: 'test.teacher1@bru.ac.th', phone: '080-000-0001', dailyQuota: 2, projectQuota: 6,
        availableDates: ['2026-03-27', '2026-03-28', '2026-03-29']
      },
      TEST_TEACHER_2: {
        id: 'TEST_TEACHER_2', academicTitle: '', firstName: 'Test', lastName: 'Teacher 2',
        proctorType: 'faculty', level: 'chief', department: 'คณะวิทยาศาสตร์ (บัญชีทดลอง)',
        unit: 'คณะวิทยาศาสตร์ (บัญชีทดลอง)', subUnit: 'สาขาวิชาวิทยาการคอมพิวเตอร์', position: 'อาจารย์ (ทดลอง)',
        email: 'test.teacher2@bru.ac.th', phone: '080-000-0002', dailyQuota: 2, projectQuota: 6,
        availableDates: ['2026-03-27', '2026-03-28', '2026-03-29']
      },
      TEST_TEACHER_3: {
        id: 'TEST_TEACHER_3', academicTitle: '', firstName: 'Test', lastName: 'Teacher 3',
        proctorType: 'faculty', level: 'chief', department: 'คณะวิทยาการจัดการ (บัญชีทดลอง)',
        unit: 'คณะวิทยาการจัดการ (บัญชีทดลอง)', subUnit: 'สาขาวิชาบริหารธุรกิจ', position: 'อาจารย์ (ทดลอง)',
        email: 'test.teacher3@bru.ac.th', phone: '080-000-0003', dailyQuota: 2, projectQuota: 6,
        availableDates: ['2026-03-27', '2026-03-28', '2026-03-29']
      }
    };

    const resetTelegramUiState = () => {
      this._telegramStatus = null;
      this._telegramLinkInfo = null;
      this._telegramLoadedForId = null;
      this._swapRequests = [];
      if (this._tgPollTimer) {
        clearInterval(this._tgPollTimer);
        this._tgPollTimer = null;
      }
    };

    this.root.querySelectorAll('[data-action="confirm-switch-user"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const uId = btn.getAttribute('data-user-id');
        resetTelegramUiState();
        if (uId === 'admin') {
          const restored = this._savedAdminSession || {
            id: 'admin',
            role: 'admin',
            name: 'ผู้ดูแลระบบ (Admin)',
            proctorId: null,
            systemRole: 'admin'
          };
          appState.setCurrentUser(restored);
          this._savedAdminSession = null;
          this.activeViewingProctorId = null;
          this.currentTab = 'my-profile';
        } else if (DEMO_TEACHER_PROFILES[uId]) {
          if (appState.isAdmin() && !this._savedAdminSession) {
            this._savedAdminSession = { ...appState.currentUser };
          }
          const prof = DEMO_TEACHER_PROFILES[uId];
          appState.setCurrentUser({
            id: prof.id,
            role: 'teacher',
            name: `${prof.firstName} ${prof.lastName} (ทดลอง)`,
            proctorId: prof.id,
            profile: prof
          });
          this.currentTab = 'my-profile';
        } else {
          if (appState.isAdmin() && !this._savedAdminSession) {
            this._savedAdminSession = { ...appState.currentUser };
          }
          const p = appState.proctors.find(x => x.id === uId);
          if (p) {
            appState.setCurrentUser({
              id: p.id,
              role: p.proctorType === 'faculty' ? 'teacher' : 'proctor',
              name: `${p.proctorType === 'faculty' ? 'อ.' : ''}${p.firstName} ${p.lastName}`,
              proctorId: p.id
            });
            this.currentTab = 'my-profile';
          }
        }
        this.activeModal = null;
        this.render();
      });
    });

    // Switch custom proctor from dropdown
    const customProctorBtn = this.root.querySelector('#btn-select-custom-proctor');
    if (customProctorBtn) {
      customProctorBtn.addEventListener('click', () => {
        if (appState.isAdmin() && !this._savedAdminSession) {
          this._savedAdminSession = { ...appState.currentUser };
        }
        const pId = this.root.querySelector('#select-any-proctor-user')?.value;
        const p = appState.proctors.find(x => x.id === pId);
        if (p) {
          appState.setCurrentUser({
            id: p.id,
            role: p.proctorType === 'faculty' ? 'teacher' : 'proctor',
            name: `${p.proctorType === 'faculty' ? 'อ.' : ''}${p.firstName} ${p.lastName}`,
            proctorId: p.id
          });
          this.currentTab = 'my-profile';
          this.activeModal = null;
          this.render();
        }
      });
    }

    // ไปที่โปรไฟล์ของฉัน
    const gotoProfileBtn = this.root.querySelector('#btn-goto-my-profile');
    if (gotoProfileBtn) {
      gotoProfileBtn.addEventListener('click', () => {
        this.setTab('my-profile');
      });
    }

    // กลับหน้าตารางของฉันจากแท็บเอกสารคำสั่งแต่งตั้ง
    const backToProfileBtn = this.root.querySelector('#btn-teacher-back-to-profile');
    if (backToProfileBtn) {
      backToProfileBtn.addEventListener('click', () => {
        this.setTab('my-profile');
      });
    }

    // โหลดเนื้อหาเอกสารคำสั่งแต่งตั้งลง iframe เมื่อเปิดแท็บ appointment-order
    const apptIframe = this.root.querySelector('#teacher-appointment-iframe');
    if (apptIframe) {
      const activeAssignments = (appState.confirmedAssignments && appState.confirmedAssignments.length > 0)
        ? appState.confirmedAssignments
        : (appState.assignments || []);
      const rawHtml = renderAppointmentOrderHtml({
        assignments: activeAssignments,
        sessions: appState.sessions,
        proctors: appState.proctors,
        rooms: appState.rooms,
        allocations: appState.allocations || [],
        settings: appState.settings
      });
      const inlineOverrides = `<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  .no-print-bar { display: none !important; }
  html, body { background: #FFFFFF !important; padding: 0 !important; margin: 0 !important; max-width: 100% !important; overflow-x: hidden !important; }
  .document-page-wrap { margin: 0 auto !important; box-shadow: none !important; max-width: 210mm !important; width: 100% !important; box-sizing: border-box !important; }
  @media (max-width: 768px) {
    .document-page-wrap { padding: 12px 10px !important; font-size: 12.5px !important; line-height: 1.5 !important; }
    .garuda-logo { height: 54px !important; }
    .order-title { font-size: 15px !important; }
    .order-number, .order-subject { font-size: 12.5px !important; max-width: 100% !important; }
    .order-preamble { text-indent: 20px !important; font-size: 12.5px !important; margin-bottom: 10px !important; }
    .order-table-scroll { overflow-x: visible !important; width: 100% !important; }
    table.order-table { font-size: 10.5px !important; width: 100% !important; min-width: 0 !important; table-layout: fixed !important; display: table !important; }
    table.order-table th, table.order-table td { padding: 4px 3px !important; overflow-wrap: break-word; word-break: break-word; line-height: 1.35 !important; }
    .cell-date { width: 17% !important; }
    .cell-room { width: 15% !important; }
    .cell-round { width: 12% !important; }
    .cell-time { width: 17% !important; white-space: normal !important; }
    .cell-proctors { width: 39% !important; }
  }
  @media (max-width: 420px) {
    .document-page-wrap { padding: 10px 6px !important; font-size: 12px !important; }
    table.order-table { font-size: 9.5px !important; }
    table.order-table th, table.order-table td { padding: 3px 2px !important; }
    .cell-date { width: 16% !important; }
    .cell-room { width: 14% !important; }
    .cell-round { width: 11% !important; }
    .cell-time { width: 17% !important; }
    .cell-proctors { width: 42% !important; }
  }
</style>`;
      apptIframe.srcdoc = rawHtml.includes('</head>')
        ? rawHtml.replace('</head>', `${inlineOverrides}\n</head>`)
        : `${inlineOverrides}${rawHtml}`;
      apptIframe.addEventListener('load', () => {
        try {
          const docH = apptIframe.contentDocument?.documentElement?.scrollHeight;
          if (docH && docH > 300) {
            apptIframe.style.height = `${docH + 24}px`;
          }
        } catch (_) {}
      }, { once: true });
    }

    const appointmentOrderBtns = this.root.querySelectorAll('#btn-goto-scheduler-from-profile, #btn-teacher-print-appointment-order');
    appointmentOrderBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const activeAssignments = (appState.confirmedAssignments && appState.confirmedAssignments.length > 0)
          ? appState.confirmedAssignments
          : (appState.assignments || []);
        openPrintableAppointmentOrder({
          assignments: activeAssignments,
          sessions: appState.sessions,
          proctors: appState.proctors,
          rooms: appState.rooms,
          allocations: appState.allocations || [],
          settings: appState.settings
        });
      });
    });

    // แก้ไขข้อมูลส่วนตัวของฉัน (Proctor / Teacher)
    const editMyProfileBtn = this.root.querySelector('#btn-edit-my-profile');
    if (editMyProfileBtn) {
      editMyProfileBtn.addEventListener('click', () => {
        this.activeModal = { type: 'edit-my-profile', data: null };
        this.render();
      });
    }

    // ปรับวันเวลาสะดวก & โควต้า (จากปุ่มบนการ์ด หรือในหน้า my-profile)
    const gotoAvailBtns = this.root.querySelectorAll('#btn-goto-my-availability, #btn-goto-my-availability-top');
    gotoAvailBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        this.setTab('my-availability');
      });
    });

    // กลับไปยังโปรไฟล์ของฉัน
    const backToProfileBtns = this.root.querySelectorAll('#btn-back-to-my-profile, #btn-cancel-my-preferences');
    backToProfileBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        this.setTab('my-profile');
      });
    });

    // พิมพ์ตารางคุมสอบของฉันจาก Topbar Header
    const topbarPrintBtn = this.root.querySelector('#btn-topbar-print-my-schedule');
    if (topbarPrintBtn) {
      topbarPrintBtn.addEventListener('click', () => {
        const p = appState.getLoggedInProctor();
        if (p) {
          openPersonalDutySheet({
            proctor: p,
            assignments: appState.assignments,
            sessions: appState.sessions,
            rooms: appState.rooms,
            settings: appState.settings
          });
        }
      });
    }

    // แจ้งขอสลับเวร / ลา จาก Sidebar
    const sidebarLeaveBtn = this.root.querySelector('#btn-sidebar-sudden-leave');
    if (sidebarLeaveBtn) {
      sidebarLeaveBtn.addEventListener('click', () => {
        this.activeModal = { type: 'sudden-leave', data: null };
        this.render();
      });
    }

    // สลับชั้นในหน้าข้อมูลอาคาร 17 (Rooms Overview)
    this.root.querySelectorAll('[data-action="switch-room-floor"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const floor = Number(btn.getAttribute('data-floor')) || 1;
        this.roomOverviewFloor = floor;
        this.render();
      });
    });

    // เลือกทุกวัน / ล้างการเลือกวันสะดวก
    const selectAllDatesBtn = this.root.querySelector('[data-action="select-all-dates"]');
    if (selectAllDatesBtn) {
      selectAllDatesBtn.addEventListener('click', () => {
        this.root.querySelectorAll('input[name="availableDates"]').forEach(cb => cb.checked = true);
      });
    }
    const clearAllDatesBtn = this.root.querySelector('[data-action="clear-all-dates"]');
    if (clearAllDatesBtn) {
      clearAllDatesBtn.addEventListener('click', () => {
        this.root.querySelectorAll('input[name="availableDates"]').forEach(cb => cb.checked = false);
      });
    }

    // โควต้า Presets (0, 2, 4, 6)
    this.root.querySelectorAll('[data-action="set-quota-preset"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const q = btn.getAttribute('data-quota');
        const input = this.root.querySelector('input[name="projectQuota"]');
        if (input) input.value = q;
      });
    });

    // บันทึกความพร้อม & โควต้า จากฟอร์มหน้า my-availability
    const myPrefForm = this.root.querySelector('#form-my-availability-preferences');
    if (myPrefForm) {
      myPrefForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(myPrefForm);
        const pId = fd.get('proctorId');
        const checkedDates = [];
        myPrefForm.querySelectorAll('input[name="availableDates"]:checked').forEach(cb => {
          checkedDates.push(cb.value);
        });

        appState.saveProctor({
          id: pId,
          availableDates: checkedDates,
          sessionPattern: fd.get('sessionPattern') !== null ? fd.get('sessionPattern') : '',
          dailyQuota: Number(fd.get('dailyQuota')) || 2,
          projectQuota: Number(fd.get('projectQuota')) || 0,
          maxHours: Number(fd.get('maxHours')) || 18,
          keepSameRoom: myPrefForm.querySelector('input[name="keepSameRoom"]')?.checked ?? true,
          isActive: myPrefForm.querySelector('input[name="isActive"]')?.checked ?? false
        });

        this.showOfficialAlert('บันทึกวันเวลาที่สะดวกและโควต้าคุมสอบเรียบร้อยแล้ว');
        this.setTab('my-profile');
      });
    }

    // Submit edit my profile (ซิงค์เข้าทะเบียนข้อมูลบุคลากรหน้า Admin โดยตรง)
    const editMyProfileForm = this.root.querySelector('#form-edit-my-profile');
    if (editMyProfileForm) {
      const setupProfileAutocomplete = (wrapSel, inputSel, listSel, optSel, emptySel) => {
        const wrap = editMyProfileForm.querySelector(wrapSel);
        const input = editMyProfileForm.querySelector(inputSel);
        const list = editMyProfileForm.querySelector(listSel);
        const emptyEl = editMyProfileForm.querySelector(emptySel);
        if (!wrap || !input || !list) return;
        const opts = Array.from(list.querySelectorAll(optSel));

        const filterList = (showAll = false) => {
          const q = showAll ? '' : String(input.value || '').trim().toLowerCase();
          let shown = 0;
          opts.forEach(btn => {
            const text = btn.getAttribute('data-search') || '';
            const ok = !q || text.includes(q);
            btn.style.display = ok ? 'block' : 'none';
            if (ok) shown++;
          });
          if (emptyEl) emptyEl.style.display = shown === 0 ? 'block' : 'none';
          list.style.display = 'block';
        };

        input.addEventListener('focus', () => filterList(true));
        input.addEventListener('click', () => filterList(true));
        input.addEventListener('input', () => filterList(false));

        opts.forEach(btn => {
          btn.addEventListener('click', () => {
            input.value = btn.getAttribute('data-value') || '';
            list.style.display = 'none';
          });
        });

        const onDocOutsideClick = (ev) => {
          if (!wrap.isConnected) {
            document.removeEventListener('click', onDocOutsideClick);
            return;
          }
          if (!wrap.contains(ev.target)) {
            list.style.display = 'none';
          }
        };
        document.addEventListener('click', onDocOutsideClick);
      };

      setupProfileAutocomplete('#wrap-my-profile-unit-autocomplete', '#input-my-profile-unit', '#my-profile-unit-suggestions', '.my-profile-unit-option', '#my-profile-unit-empty');
      setupProfileAutocomplete('#wrap-my-profile-subunit-autocomplete', '#input-my-profile-subunit', '#my-profile-subunit-suggestions', '.my-profile-subunit-option', '#my-profile-subunit-empty');

      const modalThemeBtn = editMyProfileForm.querySelector('#btn-modal-toggle-theme');
      if (modalThemeBtn) {
        modalThemeBtn.addEventListener('click', () => {
          const currentEffective = document.documentElement.getAttribute('data-theme') || 'light';
          const nextTheme = currentEffective === 'dark' ? 'light' : 'dark';
          this.applyTheme(nextTheme);
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem('bru_ui_theme', nextTheme);
          }
          modalThemeBtn.textContent = nextTheme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด';
        });
      }

      editMyProfileForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(editMyProfileForm);

        const phone = String(fd.get('phone') || '').trim();
        const phoneErr = editMyProfileForm.querySelector('#my-phone-validation-error');
        const phoneInput = editMyProfileForm.querySelector('#input-my-profile-phone');
        if (phone) {
          const digits = phone.replace(/[-\s]/g, '');
          if (!/^[0-9]{9,10}$/.test(digits)) {
            if (phoneErr) phoneErr.style.display = 'block';
            if (phoneInput) {
              phoneInput.focus();
              phoneInput.style.borderColor = '#dc2626';
            }
            return;
          }
        }
        if (phoneErr) phoneErr.style.display = 'none';
        if (phoneInput) phoneInput.style.borderColor = '';

        const nationalIdRaw = String(fd.get('nationalId') || '').replace(/[-\s]/g, '').trim();
        const nidErr = editMyProfileForm.querySelector('#my-nid-validation-error');
        const nidInput = editMyProfileForm.querySelector('#input-my-national-id');
        if (nationalIdRaw && !/^[0-9]{13}$/.test(nationalIdRaw)) {
          if (nidErr) nidErr.style.display = 'block';
          if (nidInput) {
            nidInput.focus();
            nidInput.style.borderColor = '#dc2626';
          }
          return;
        }
        if (nidErr) nidErr.style.display = 'none';
        if (nidInput) nidInput.style.borderColor = '';

        const subSelVal = String(fd.get('subUnitSelect') || '').trim();
        const subUnit = subSelVal === '__CUSTOM__'
          ? String(fd.get('subUnitCustom') || '').trim()
          : subSelVal;

        appState.updateSelfProfile({
          id: String(fd.get('id') || '').trim(),
          nationalId: nationalIdRaw,
          academicTitle: String(fd.get('academicTitle') || '').trim(),
          firstName: String(fd.get('firstName') || '').trim(),
          lastName: String(fd.get('lastName') || '').trim(),
          position: String(fd.get('position') || '').trim(),
          unit: String(fd.get('unit') || '').trim(),
          subUnit,
          phone,
          email: String(fd.get('email') || '').trim()
        });

        this.activeModal = null;
        this.showToast('บันทึกข้อมูลส่วนตัวและเชื่อมโยงไปยังข้อมูลบุคลากรแล้ว', 'success');
        this.render();
      });
    }

    // เพิ่มช่วงไม่สะดวกส่วนตัว (My Unavailability)
    const addMyUnavailBtn = this.root.querySelector('#btn-add-my-unavail');
    if (addMyUnavailBtn) {
      addMyUnavailBtn.addEventListener('click', () => {
        this.activeModal = { type: 'modal-add-my-unavail', data: null };
        this.render();
      });
    }

    // Submit My Unavailability
    const addMyUnavailForm = this.root.querySelector('#form-add-my-unavail');
    if (addMyUnavailForm) {
      addMyUnavailForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(addMyUnavailForm);
        const date = fd.get('date');
        const startTime = fd.get('startTime');
        const endTime = fd.get('endTime');
        appState.saveUnavailability({
          proctorId: fd.get('proctorId'),
          startTime: `${date}T${startTime}:00+07:00`,
          endTime: `${date}T${endTime}:00+07:00`,
          reason: fd.get('reason')
        });
        this.activeModal = null;
        this.render();
        this.showOfficialAlert('บันทึกช่วงเวลาที่คุณไม่สะดวกเรียบร้อยแล้ว');
      });
    }

    // ลบช่วงเวลาไม่สะดวกของฉัน
    this.root.querySelectorAll('[data-action="delete-my-unavail"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const uId = btn.getAttribute('data-unavail-id');
        if (await this.showOfficialConfirm('ต้องการลบช่วงเวลาไม่สะดวกนี้ใช่หรือไม่?')) {
          appState.deleteUnavailability(uId);
          this.render();
        }
      });
    });

    // Admin: แก้ไขเวลา/ข้อมูลรอบการสอบ
    this.root.querySelectorAll('[data-action="edit-session"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sId = btn.getAttribute('data-session-id');
        const s = appState.sessions.find(x => x.id === sId);
        if (s) {
          this.activeModal = {
            type: 'modal-master-sessions',
            data: JSON.parse(JSON.stringify(s))
          };
          this.render();
        }
      });
    });

    // Admin: เพิ่มห้องในรอบการสอบ
    this.root.querySelectorAll('[data-action="add-room-to-session"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sId = btn.getAttribute('data-session-id');
        this.activeModal = {
          type: 'modal-add-room-session',
          data: { sessionId: sId }
        };
        this.render();
      });
    });

    const addRoomSessionForm = this.root.querySelector('#form-add-room-session');
    if (addRoomSessionForm) {
      addRoomSessionForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(addRoomSessionForm);
        appState.addRoomToSession(fd.get('sessionId'), fd.get('roomId'), fd.get('examinees'));
        this.activeModal = null;
        this.render();
      });
    }

    // Admin: ปรับจำนวนคน / ห้องในรอบสอบ
    this.root.querySelectorAll('[data-action="edit-alloc"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const allocId = btn.getAttribute('data-alloc-id');
        this.activeModal = {
          type: 'modal-edit-alloc',
          data: { allocId }
        };
        this.render();
      });
    });

    const editAllocForm = this.root.querySelector('#form-edit-alloc');
    if (editAllocForm) {
      editAllocForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(editAllocForm);
        appState.updateAllocation(fd.get('allocId'), {
          roomId: fd.get('roomId'),
          examineesInRoom: fd.get('examinees')
        });
        this.activeModal = null;
        this.render();
      });
    }

    // Admin: ถอดห้องออกจากรอบการสอบ
    this.root.querySelectorAll('[data-action="remove-alloc"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const allocId = btn.getAttribute('data-alloc-id');
        const alloc = appState.allocations.find(a => a.id === allocId);
        const room = alloc ? appState.rooms.find(r => r.id === alloc.roomId) : null;
        const name = room ? room.name : allocId;
        if (await this.showOfficialConfirm(`คุณต้องการถอดห้อง "${name}" ออกจากรอบการสอบนี้ใช่หรือไม่?`)) {
          appState.removeRoomFromSession(allocId);
          this.render();
        }
      });
    });

    // Modal: ดึงบุคลากรเข้าโครงการสอบ (Event attachment)
    if (this.activeModal?.type === 'modal-pull-staff') {
      attachPullStaffModalEvents(this.root, appState, this);
    }

    // Modal: เข้าสู่ระบบ (BRU SSO + Admin Login Event attachment)
    if (this.activeModal?.type === 'modal-login') {
      attachLoginModalEvents(this.root, appState, this);
    }

    // ปุ่มออกจากระบบในแถบบน (Logout)
    const logoutBtn = this.root.querySelector('#btn-topbar-logout');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => {
        this._savedAdminSession = null;
        this._telegramStatus = null;
        this._telegramLinkInfo = null;
        this._swapRequests = [];
        this._telegramLoadedForId = null;
        appState.logout();
        this.currentTab = 'my-profile';
        this.activeModal = null;
        this.loginMode = 'teacher';
        this.showToast('ออกจากระบบเรียบร้อยแล้ว', 'info');
        this.render();
      });
    }

    // สวิตช์เปิด/ปิด มุมมอง "ตามรอบ x ห้อง (กริด)" ในหน้าตั้งค่า
    const enableGridToggle = this.root.querySelector('#setting-enable-schedule-grid-toggle');
    if (enableGridToggle) {
      enableGridToggle.addEventListener('change', (e) => {
        this.showScheduleGridOption = Boolean(e.target.checked);
        try {
          localStorage.setItem('bru_enable_schedule_grid', this.showScheduleGridOption ? '1' : '0');
        } catch (err) {}
        if (!this.showScheduleGridOption && this.scheduleSubView === 'grid') {
          this.scheduleSubView = 'board';
          try { localStorage.setItem('bru_schedule_subview', 'board'); } catch (err) {}
        }
        this.showToast(
          this.showScheduleGridOption
            ? 'เปิดใช้งานมุมมอง "ตามรอบ x ห้อง (กริด)" ในหน้าจัดตารางแล้ว'
            : 'ปิดมุมมองกริดแล้ว (แสดงเฉพาะมุมมอง "รายรอบ (หน้าเดียว)")',
          'success'
        );
        this.render();
      });
    }

    // สวิตช์เปิด/ปิด ฟีเจอร์ "ระบบเช็คอินวันสอบจริง" (Feature Flag ซิงก์ทุกอุปกรณ์ผ่าน appState.settings.features)
    const enableExamCheckinToggle = this.root.querySelector('#setting-enable-exam-checkin-toggle');
    if (enableExamCheckinToggle) {
      enableExamCheckinToggle.addEventListener('change', (e) => {
        const nextEnabled = Boolean(e.target.checked);
        appState.setFeatureFlag('enableExamDayCheckin', nextEnabled);
        if (!nextEnabled) {
          this._stopCheckinLivePoll();
          if (this.currentTab === 'checkin') {
            this.currentTab = 'dashboard';
          }
        }
        this.showToast(
          nextEnabled
            ? 'เปิดใช้งานระบบ "เช็คอินวันสอบจริง" แล้ว (แสดงเมนูแอดมิน ปุ่มหน้าอาจารย์ และ Telegram)'
            : 'ปิดการแสดงผลระบบ "เช็คอินวันสอบจริง" แล้ว (ซ่อนจากทุกหน้าจอโดยไม่ลบข้อมูล)',
          nextEnabled ? 'success' : 'info'
        );
        this.render();
      });
    }

    // --- Event Handlers สำหรับหมวด ข้อมูลและการสำรอง (Backup & Restore JSON) ในหน้าตั้งค่า ---
    const backupJsonBtn = this.root.querySelector('#btn-settings-backup-json');
    if (backupJsonBtn) {
      backupJsonBtn.addEventListener('click', () => {
        try {
          const payload = appState.exportBackupPayload();
          const jsonStr = JSON.stringify(payload, null, 2);
          const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const now = new Date();
          const pad = (n) => String(n).padStart(2, '0');
          const fname = `etms-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}.json`;
          const a = document.createElement('a');
          a.href = url;
          a.download = fname;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          this.showToast(`ดาวน์โหลดไฟล์สำรอง "${fname}" เรียบร้อยแล้ว`, 'success');
        } catch (err) {
          this.showToast('ไม่สามารถสร้างไฟล์สำรองข้อมูลได้', 'error');
        }
      });
    }

    const restoreJsonBtn = this.root.querySelector('#btn-settings-restore-json');
    const restoreJsonInput = this.root.querySelector('#input-settings-restore-json');
    if (restoreJsonBtn && restoreJsonInput) {
      restoreJsonBtn.addEventListener('click', () => {
        restoreJsonInput.value = '';
        restoreJsonInput.click();
      });
      restoreJsonInput.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const text = await file.text();
          let parsed = null;
          try {
            parsed = JSON.parse(text);
          } catch (parseErr) {
            this.showToast('ไฟล์ที่เลือกไม่ใช่รูปแบบ JSON ที่ถูกต้อง', 'error');
            return;
          }
          const check = appState.validateBackupPayload(parsed);
          if (!check.valid) {
            this.showToast(check.error || 'โครงสร้างไฟล์สำรองไม่ถูกต้อง', 'error');
            return;
          }
          const sm = check.summary;
          const ok = await this.showOfficialConfirm(
            `ยืนยันการกู้คืนข้อมูลจากไฟล์ "${file.name}"?\n\n` +
            `• ผู้คุมสอบ: ${sm.proctors} คน • ห้องสอบ: ${sm.rooms} ห้อง • รอบสอบ: ${sm.sessions} รอบ\n` +
            `• ตารางคุมสอบ: ${sm.assignments} ตำแหน่ง • ผู้เข้าสอบ: ${sm.examinees} คน\n\n` +
            `(ข้อมูลปัจจุบันจะถูกแทนที่และซิงก์ไปยังฐานข้อมูลทันที)`
          );
          if (!ok) return;
          const res = appState.restoreFromBackupPayload(parsed);
          if (res.ok) {
            this.showToast('กู้คืนข้อมูลจากไฟล์สำรองและซิงก์เรียบร้อยแล้ว!', 'success');
            this.render();
          } else {
            this.showToast(res.error || 'กู้คืนข้อมูลไม่สำเร็จ', 'error');
          }
        } catch (err) {
          this.showToast('ไม่สามารถอ่านไฟล์สำรองได้', 'error');
        }
      });
    }

    const checkDbBtn = this.root.querySelector('#btn-settings-check-db');
    if (checkDbBtn) {
      checkDbBtn.addEventListener('click', async () => {
        checkDbBtn.disabled = true;
        try {
          const res = await fetch('/api/db-status').then(r => r.json());
          this._settingsDbStatus = res;
          this.showToast(
            res?.connected
              ? `เชื่อมต่อฐานข้อมูล PostgreSQL (${res.database || 'etms'}) ปกติ`
              : 'ระบบกำลังทำงานในโหมดสำรองไฟล์ JSON',
            res?.connected ? 'success' : 'warning'
          );
        } catch (err) {
          this._settingsDbStatus = { connected: false, error: 'ไม่สามารถติดต่อเซิร์ฟเวอร์ได้' };
          this.showToast('ตรวจสอบสถานะฐานข้อมูลไม่สำเร็จ', 'error');
        } finally {
          this.render();
        }
      });
    }

    const openTestsFromSettingsBtn = this.root.querySelector('#btn-settings-open-tests');
    if (openTestsFromSettingsBtn) {
      openTestsFromSettingsBtn.addEventListener('click', () => this.setTab('tests'));
    }

    // --- Event Handlers สำหรับการ์ดเช็คอินวันสอบจริง & Modal ตาราง 10 ห้อง (Admin & Teacher) ---
    const toggleQuickOpenBtn = this.root.querySelector('#btn-toggle-checkin-quick-open');
    if (toggleQuickOpenBtn) {
      toggleQuickOpenBtn.addEventListener('click', () => {
        this._showCheckinQuickOpenPicker = !this._showCheckinQuickOpenPicker;
        this.render();
      });
    }

    const confirmQuickOpenWebBtn = this.root.querySelector('#btn-confirm-quick-open-web');
    if (confirmQuickOpenWebBtn) {
      confirmQuickOpenWebBtn.addEventListener('click', async () => {
        const sel = this.root.querySelector('#select-quick-open-checkin-session');
        const sid = sel?.value;
        if (!sid) return;
        confirmQuickOpenWebBtn.disabled = true;
        this._showCheckinQuickOpenPicker = false;
        this.checkinSessionId = sid;
        await this.toggleCheckinSessionOpen(sid, true);
      });
    }

    const confirmQuickOpenTgBtn = this.root.querySelector('#btn-confirm-quick-open-tg');
    if (confirmQuickOpenTgBtn) {
      confirmQuickOpenTgBtn.addEventListener('click', async () => {
        const sel = this.root.querySelector('#select-quick-open-checkin-session');
        const sid = sel?.value;
        if (!sid) return;
        confirmQuickOpenTgBtn.disabled = true;
        this._showCheckinQuickOpenPicker = false;
        this.checkinSessionId = sid;
        try {
          const res = await fetch('/api/telegram/notify-checkin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId: sid, onlyPending: true })
          }).then(r => r.json());
          if (Array.isArray(res?.openSessions)) this._openCheckinSessions = res.openSessions;
          this._checkinBroadcastResult = res;
          if (res?.ok) {
            this.showToast(
              res.sentCount > 0
                ? `เปิดรอบ ${sid} และส่งแจ้งเตือน Telegram สำเร็จ ${res.sentCount} ท่าน`
                : `เปิดรับเช็คอินรอบ ${sid} บนหน้าเว็บแล้ว (ยังไม่เชื่อม Telegram ${res.unlinkedCount || 0} ท่าน)`,
              'success'
            );
          } else {
            this.showToast(res?.error || 'ส่งแจ้งเตือนไม่สำเร็จ', 'error');
          }
        } catch (err) {
          this.showToast('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้', 'error');
        } finally {
          this.render();
        }
      });
    }

    const openCheckinSessionModal = (sessionId) => {
      if (!sessionId) return;
      this.checkinSessionId = sessionId;
      this.checkinRoomFilter = 'all';
      this.activeModal = { type: 'checkin-session-board', data: { sessionId } };
      this.render();
      this.ensureCheckinsLoaded(true);
    };

    this.root.querySelectorAll('.btn-open-checkin-session-modal').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openCheckinSessionModal(btn.getAttribute('data-checkin-session-open'));
      });
    });

    this.root.querySelectorAll('.admin-checkin-session-row').forEach(row => {
      row.addEventListener('dblclick', (e) => {
        if (e.target.closest('button, a')) return;
        openCheckinSessionModal(row.getAttribute('data-checkin-session-open'));
      });
    });

    this.root.querySelectorAll('.btn-reset-checkin-session-row').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const sid = btn.getAttribute('data-checkin-session-reset');
        if (!sid) return;
        const sess = (appState.sessions || []).find(s => String(s.id) === String(sid));
        const ok = await this.showOfficialConfirm(`ต้องการล้างข้อมูลและปิดรอบเช็คอิน "${sess?.name || sid}" ใช่หรือไม่?`);
        if (!ok) return;
        try {
          const res = await fetch('/api/checkins/reset', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId: sid, closeSession: true })
          }).then(r => r.json());
          if (res?.ok) {
            this._checkinsList = (this._checkinsList || []).filter(c => String(c.sessionId) !== String(sid));
            if (Array.isArray(res.openSessions)) this._openCheckinSessions = res.openSessions;
            this._checkinBroadcastResult = null;
            this.showToast(`ล้างและปิดรอบเช็คอิน ${sid} เรียบร้อยแล้ว`, 'info');
            this.render();
          } else {
            this.showToast(res?.error || 'ล้างข้อมูลไม่สำเร็จ', 'error');
          }
        } catch (err) {
          this.showToast('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้', 'error');
        }
      });
    });

    const toggleSessionOpenBtn = this.root.querySelector('#btn-checkin-toggle-session-open');
    if (toggleSessionOpenBtn) {
      toggleSessionOpenBtn.addEventListener('click', async () => {
        const sid = toggleSessionOpenBtn.getAttribute('data-session-id');
        const nextOpen = toggleSessionOpenBtn.getAttribute('data-next-open') === '1';
        if (!sid) return;
        toggleSessionOpenBtn.disabled = true;
        await this.toggleCheckinSessionOpen(sid, nextOpen);
      });
    }

    // คลิกกล่อง KPI กะทัดรัดใน Modal เพื่อกรองตาราง 10 ห้อง (ทั้งหมด / พร้อมครบ / ยังไม่ครบ)
    this.root.querySelectorAll('[data-checkin-filter]').forEach(card => {
      const applyFilter = () => {
        const nextF = card.getAttribute('data-checkin-filter') || 'all';
        this.checkinRoomFilter = (this.checkinRoomFilter === nextF && nextF !== 'all') ? 'all' : nextF;
        this.render();
      };
      card.addEventListener('click', applyFilter);
    });

    const checkinGotoSettingsBtn = this.root.querySelector('#btn-checkin-goto-settings');
    if (checkinGotoSettingsBtn) {
      checkinGotoSettingsBtn.addEventListener('click', () => this.setTab('settings'));
    }

    this.root.querySelectorAll('[data-checkin-session]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sid = btn.getAttribute('data-checkin-session');
        if (sid && sid !== this.checkinSessionId) {
          this.checkinSessionId = sid;
          this.render();
          this.ensureCheckinsLoaded(true);
        }
      });
    });

    const checkinRefreshBtn = this.root.querySelector('#btn-checkin-refresh');
    if (checkinRefreshBtn) {
      checkinRefreshBtn.addEventListener('click', async () => {
        await this.ensureCheckinsLoaded(true);
        this.showToast('อัปเดตสถานะเช็คอินล่าสุดแล้ว', 'info');
      });
    }

    const dismissBroadcastBtn = this.root.querySelector('#btn-dismiss-checkin-broadcast');
    if (dismissBroadcastBtn) {
      dismissBroadcastBtn.addEventListener('click', () => {
        this._checkinBroadcastResult = null;
        this.render();
      });
    }

    const checkinBroadcastBtn = this.root.querySelector('#btn-checkin-broadcast-telegram');
    if (checkinBroadcastBtn) {
      checkinBroadcastBtn.addEventListener('click', async () => {
        const sid = checkinBroadcastBtn.getAttribute('data-session-id') || this.checkinSessionId;
        if (!sid || this._checkinBroadcasting) return;
        const sess = (appState.sessions || []).find(s => String(s.id) === String(sid));
        const ok = await this.showOfficialConfirm(
          `ส่งข้อความแจ้งเตือนเรียกเช็คอินทาง Telegram ไปยังกรรมการคุมสอบในรอบ "${sess?.name || sid}" (เฉพาะผู้ที่ยังไม่ได้เช็คอินและเชื่อม Telegram แล้ว) ใช่หรือไม่?`
        );
        if (!ok) return;
        this._checkinBroadcasting = true;
        this.render();
        try {
          const res = await fetch('/api/telegram/notify-checkin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId: sid, onlyPending: true })
          }).then(r => r.json());
          this._checkinBroadcastResult = res;
          if (Array.isArray(res?.openSessions)) {
            this._openCheckinSessions = res.openSessions;
          }
          if (!res?.ok) {
            this.showToast(res?.error || 'ส่งแจ้งเตือนไม่สำเร็จ', 'error');
          } else if (res.sentCount > 0) {
            this.showToast(`ส่งแจ้งเตือนเช็คอินทาง Telegram สำเร็จ ${res.sentCount} ท่าน (เปิดรับเช็คอินรอบ ${sid} แล้ว)`, 'success');
          } else if (res.skippedCheckedInCount > 0 && res.unlinkedCount === 0) {
            this.showToast('ผู้คุมสอบที่เชื่อม Telegram ในรอบนี้รายงานตัวครบแล้ว', 'info');
          } else {
            this.showToast(`เปิดรับเช็คอินรอบ ${sid} บนหน้าเว็บแล้ว (ยังไม่เชื่อม Telegram ${res.unlinkedCount || 0} ท่าน)`, 'info');
          }
        } catch (err) {
          this.showToast('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อส่ง Telegram ได้', 'error');
        } finally {
          this._checkinBroadcasting = false;
          this.render();
        }
      });
    }

    const checkinResetBtn = this.root.querySelector('#btn-checkin-reset-session');
    if (checkinResetBtn) {
      checkinResetBtn.addEventListener('click', async () => {
        const sid = checkinResetBtn.getAttribute('data-session-id') || this.checkinSessionId;
        if (!sid) return;
        const sess = (appState.sessions || []).find(s => String(s.id) === String(sid));
        const ok = await this.showOfficialConfirm(`ต้องการล้างข้อมูลและปิดรับเช็คอินทั้งหมดของรอบ "${sess?.name || sid}" ใช่หรือไม่?`);
        if (!ok) return;
        try {
          const res = await fetch('/api/checkins/reset', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId: sid, closeSession: true })
          }).then(r => r.json());
          if (res?.ok) {
            this._checkinsList = (this._checkinsList || []).filter(c => String(c.sessionId) !== String(sid));
            if (Array.isArray(res.openSessions)) {
              this._openCheckinSessions = res.openSessions;
            }
            this._checkinBroadcastResult = null;
            if (this.activeModal?.type === 'checkin-session-board') {
              this.activeModal = null;
            }
            this.showToast(`ล้างและปิดรับเช็คอินรอบ ${sid} เรียบร้อยแล้ว (${res.deletedCount || 0} รายการ)`, 'info');
            this.render();
          } else {
            this.showToast(res?.error || 'ล้างข้อมูลไม่สำเร็จ', 'error');
          }
        } catch (err) {
          this.showToast('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้', 'error');
        }
      });
    }

    // ปิดเมนูลอย 3 จุดของตารางเช็คอิน (ถ้ามีค้างอยู่จากการ render รอบก่อน)
    const closeCheckinPopover = () => {
      const existing = document.getElementById('checkin-proctor-popover');
      if (existing) existing.remove();
    };
    closeCheckinPopover();

    // ปุ่ม ⋯ (3 จุด) ในตารางเช็คอิน 10 ห้อง: เปิดเมนูลอยจัดการเช็คอินแทน / กำลังเดินทาง / ยกเลิก / เปลี่ยนตัว
    this.root.querySelectorAll('.btn-checkin-proctor-more').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();

        const existing = document.getElementById('checkin-proctor-popover');
        const btnKey = `${btn.getAttribute('data-session-id')}|${btn.getAttribute('data-proctor-id')}`;
        if (existing && existing.getAttribute('data-key') === btnKey) {
          existing.remove();
          return;
        }
        closeCheckinPopover();

        const sessionId = btn.getAttribute('data-session-id') || '';
        const proctorId = btn.getAttribute('data-proctor-id') || '';
        const proctorName = btn.getAttribute('data-proctor-name') || proctorId;
        const roomId = btn.getAttribute('data-room-id') || '';
        const allocationId = btn.getAttribute('data-allocation-id') || '';
        const role = btn.getAttribute('data-role') || 'assistant';
        const assignId = btn.getAttribute('data-assign-id') || '';
        const status = btn.getAttribute('data-status') || 'pending';
        const isReserve = btn.getAttribute('data-is-reserve') === '1';

        const pop = document.createElement('div');
        pop.id = 'checkin-proctor-popover';
        pop.className = 'checkin-proctor-popover';
        pop.setAttribute('data-key', btnKey);
        pop.innerHTML = `
          <div class="checkin-popover-header">${this.escapeHtml(proctorName)}</div>
          ${status !== 'checked_in' ? `
            <button type="button" class="checkin-popover-item is-ok" data-pop-act="checked_in">
              <span>✓</span><span>เช็คอินแทน (รายงานตัวแล้ว)</span>
            </button>
          ` : ''}
          ${status === 'pending' ? `
            <button type="button" class="checkin-popover-item is-late" data-pop-act="late">
              <span>🕒</span><span>บันทึกว่ากำลังเดินทาง</span>
            </button>
          ` : ''}
          ${status !== 'pending' ? `
            <button type="button" class="checkin-popover-item is-danger" data-pop-act="clear">
              <span>↺</span><span>ยกเลิกสถานะเช็คอิน</span>
            </button>
          ` : ''}
          ${!isReserve ? `
            <div class="checkin-popover-divider"></div>
            <button type="button" class="checkin-popover-item" data-pop-act="swap">
              <span>⇄</span><span>เปลี่ยนตัวผู้คุม (ฉุกเฉิน)</span>
            </button>
          ` : ''}
        `;
        document.body.appendChild(pop);

        const rect = btn.getBoundingClientRect();
        const popRect = pop.getBoundingClientRect();
        const margin = 10;
        let left = rect.right - popRect.width;
        if (left < margin) left = margin;
        if (left + popRect.width > window.innerWidth - margin) {
          left = window.innerWidth - popRect.width - margin;
        }
        let top = rect.bottom + 6;
        if (top + popRect.height > window.innerHeight - margin) {
          top = Math.max(margin, rect.top - popRect.height - 6);
        }
        pop.style.left = `${Math.round(left)}px`;
        pop.style.top = `${Math.round(top)}px`;

        pop.querySelectorAll('[data-pop-act]').forEach(item => {
          item.addEventListener('click', async (ev) => {
            ev.stopPropagation();
            const act = item.getAttribute('data-pop-act');
            closeCheckinPopover();
            if (act === 'swap') {
              if (!appState.isAdmin()) return;
              const currentAssign = (appState.assignments || []).find(a => String(a.id) === String(assignId)) || null;
              this.activeModal = {
                type: 'edit-slot',
                data: {
                  sessionId,
                  allocationId,
                  roomId,
                  role,
                  currentAssign,
                  fromCheckinEmergency: true,
                  returnCheckinSessionId: sessionId
                }
              };
              this.render();
              return;
            }
            await this.submitCheckinMark({
              sessionId,
              proctorId,
              roomId: roomId || null,
              role,
              status: act,
              note: act === 'late' ? 'บันทึกกำลังเดินทางโดยผู้ดูแลระบบ' : 'เช็คอินแทนโดยผู้ดูแลระบบ',
              source: 'admin'
            });
          });
        });

        const cleanupListeners = () => {
          document.removeEventListener('click', onDocClick);
          document.removeEventListener('keydown', onKeyDown);
          const modalBody = this.root.querySelector('.checkin-board-modal-content .modal-body');
          if (modalBody) modalBody.removeEventListener('scroll', onScroll);
        };
        const onDocClick = (ev) => {
          if (!pop.isConnected) { cleanupListeners(); return; }
          if (!pop.contains(ev.target) && ev.target !== btn) {
            closeCheckinPopover();
            cleanupListeners();
          }
        };
        const onKeyDown = (ev) => {
          if (ev.key === 'Escape') {
            closeCheckinPopover();
            cleanupListeners();
          }
        };
        const onScroll = () => {
          closeCheckinPopover();
          cleanupListeners();
        };
        setTimeout(() => {
          document.addEventListener('click', onDocClick);
          document.addEventListener('keydown', onKeyDown);
          const modalBody = this.root.querySelector('.checkin-board-modal-content .modal-body');
          if (modalBody) modalBody.addEventListener('scroll', onScroll, { passive: true });
        }, 0);
      });
    });

    this.root.querySelectorAll('[data-action="admin-checkin"], [data-action="teacher-checkin"]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const isAdminAction = btn.getAttribute('data-action') === 'admin-checkin';
        const sessionId = btn.getAttribute('data-session-id') || '';
        const proctorId = btn.getAttribute('data-proctor-id') || '';
        const roomId = btn.getAttribute('data-room-id') || null;
        const role = btn.getAttribute('data-role') || 'assistant';
        const status = btn.getAttribute('data-status') || 'checked_in';
        if (!sessionId || !proctorId) return;
        btn.disabled = true;
        await this.submitCheckinMark({
          sessionId,
          proctorId,
          roomId,
          role,
          status,
          note: isAdminAction ? 'บันทึกโดยผู้ดูแลระบบ' : (status === 'late' ? 'แจ้งกำลังเดินทางจากหน้าเว็บ' : 'รายงานตัวผ่านหน้าเว็บ'),
          source: isAdminAction ? 'admin' : 'web'
        });
      });
    });

    this.root.querySelectorAll('[data-action="checkin-open-slot"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!appState.isAdmin()) return;
        const sessionId = btn.getAttribute('data-session-id') || '';
        const allocationId = btn.getAttribute('data-allocation-id') || '';
        const roomId = btn.getAttribute('data-room-id') || '';
        const role = btn.getAttribute('data-role') || 'assistant';
        const assignId = btn.getAttribute('data-assign-id') || '';
        const currentAssign = (appState.assignments || []).find(a => String(a.id) === String(assignId)) || null;
        this.activeModal = {
          type: 'edit-slot',
          data: {
            sessionId,
            allocationId,
            roomId,
            role,
            currentAssign
          }
        };
        this.render();
      });
    });

    // ปุ่มลัดในหน้าข้อมูลผู้ดูแลระบบ (Admin Profile)
    const adminRolesBtn = this.root.querySelector('#btn-admin-profile-roles');
    if (adminRolesBtn) {
      adminRolesBtn.addEventListener('click', () => {
        this.activeModal = { type: 'modal-admin-roles' };
        this.render();
      });
    }
    const adminSettingsBtn = this.root.querySelector('#btn-admin-profile-settings');
    if (adminSettingsBtn) {
      adminSettingsBtn.addEventListener('click', () => this.setTab('settings'));
    }
    const adminSchedulerBtn = this.root.querySelector('#btn-admin-profile-scheduler');
    if (adminSchedulerBtn) {
      adminSchedulerBtn.addEventListener('click', () => this.setTab('scheduler'));
    }
    // เปิดดูเอกสารในหน้านี้ (คลิกปุ่มตา หรือ ดับเบิ้ลคลิกแถว)
    const openSwapDocInModal = (url) => {
      if (!url) return;
      this.activeModal = { type: 'swap-doc-preview', data: { url } };
      this.render();
    };

    this.root.querySelectorAll('.btn-view-swap-doc').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openSwapDocInModal(btn.getAttribute('data-swap-doc-url'));
      });
    });

    this.root.querySelectorAll('.admin-swap-row').forEach(row => {
      row.addEventListener('dblclick', (e) => {
        if (e.target.closest('button, a')) return;
        openSwapDocInModal(row.getAttribute('data-swap-doc-url'));
      });
    });

    this.root.querySelectorAll('.btn-delete-swap-req').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-swap-id');
        if (!id) return;
        if (!await this.showOfficialConfirm('ต้องการลบคำขอสลับตัวรายการนี้ใช่หรือไม่?')) return;
        try {
          const resp = await fetch('/api/swap-requests/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id })
          });
          const data = await resp.json();
          if (data?.ok) {
            this._swapRequests = (this._swapRequests || []).filter(r => String(r.id) !== String(id));
            this.showToast('ลบคำขอสลับตัวรายการนี้เรียบร้อยแล้ว', 'success');
            this.render();
          } else {
            this.showToast(data?.error || 'ลบรายการไม่สำเร็จ', 'error');
          }
        } catch (err) {
          this.showToast('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อลบรายการได้', 'error');
        }
      });
    });

    // ค้นหาและเลือกผู้คุมสอบในกล่องตรวจสอบตารางคุมสอบรายบุคคล
    const previewWrap = this.root.querySelector('#wrap-admin-preview-proctor');
    const previewSearchInput = this.root.querySelector('#input-admin-preview-proctor-search');
    const previewListEl = this.root.querySelector('#admin-preview-proctor-suggestions');
    const previewToggleBtn = this.root.querySelector('#btn-toggle-admin-preview-list');
    const previewEmptyEl = this.root.querySelector('#admin-preview-proctor-empty');
    if (previewWrap && previewSearchInput && previewListEl) {
      const filterPreviewOptions = (kw) => {
        const q = String(kw || '').trim().toLowerCase();
        let vis = 0;
        previewListEl.querySelectorAll('.admin-preview-proctor-option').forEach(opt => {
          const hay = opt.getAttribute('data-search') || '';
          const match = !q || hay.includes(q);
          opt.style.display = match ? 'block' : 'none';
          if (match) vis++;
        });
        if (previewEmptyEl) previewEmptyEl.style.display = vis === 0 ? 'block' : 'none';
      };

      previewSearchInput.addEventListener('focus', () => {
        previewSearchInput.select();
        filterPreviewOptions('');
        previewListEl.style.display = 'block';
      });

      previewSearchInput.addEventListener('input', (e) => {
        filterPreviewOptions(e.target.value);
        previewListEl.style.display = 'block';
      });

      if (previewToggleBtn) {
        previewToggleBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const isOpen = previewListEl.style.display === 'block';
          if (isOpen) {
            previewListEl.style.display = 'none';
          } else {
            filterPreviewOptions('');
            previewListEl.style.display = 'block';
            previewSearchInput.focus();
          }
        });
      }

      previewListEl.querySelectorAll('.admin-preview-proctor-option').forEach(opt => {
        opt.addEventListener('click', () => {
          const pid = opt.getAttribute('data-id');
          if (pid) {
            this.activeViewingProctorId = pid;
            this.render();
          }
        });
      });

      const onPreviewOutsideClick = (e) => {
        if (!previewWrap.isConnected) {
          document.removeEventListener('click', onPreviewOutsideClick);
          return;
        }
        if (!previewWrap.contains(e.target)) {
          previewListEl.style.display = 'none';
        }
      };
      document.addEventListener('click', onPreviewOutsideClick);
    }

    // การ์ดสถิติ 4 กล่องในหน้าจัดการห้องสอบ (คลิกดูรายละเอียดแต่ละกล่องได้)
    this.root.querySelectorAll('[data-room-kpi]').forEach(card => {
      const handleRoomKpi = () => {
        const nextKpi = card.getAttribute('data-room-kpi') || 'all';
        this.roomKpiFilter = (this.roomKpiFilter === nextKpi && nextKpi !== 'all') ? 'all' : nextKpi;
        this.render();
      };
      card.addEventListener('click', handleRoomKpi);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleRoomKpi();
        }
      });
    });

    // การ์ดสถิติ 4 กล่องในหน้าข้อมูลผู้ดูแลระบบ (กดเพื่อดูข้อมูลแบบพรีวิวในหน้านี้ก่อน ไม่เด้งออกทันที)
    this.root.querySelectorAll('[data-admin-stat]').forEach(card => {
      const handleStatClick = () => {
        const statType = card.getAttribute('data-admin-stat');
        this.adminStatView = (this.adminStatView === statType) ? null : statType;
        this.render();
      };
      card.addEventListener('click', handleStatClick);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleStatClick();
        }
      });
    });

    // ปุ่มปิดกล่องพรีวิวในหน้าข้อมูลผู้ดูแลระบบ
    this.root.querySelectorAll('[data-admin-stat-close]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.adminStatView = null;
        this.render();
      });
    });

    // ปุ่ม "แก้ไข / จัดการ →" ภายในกล่องพรีวิวของหน้าข้อมูลผู้ดูแลระบบ (กดแล้วค่อยเด้งไปหน้านั้นๆ เพื่อแก้ไข)
    this.root.querySelectorAll('[data-admin-goto]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-admin-goto');
        if (target === 'proctors') {
          this.setTab('proctors');
        } else if (target === 'scheduler') {
          this.setTab('scheduler');
        } else if (target === 'swaps') {
          this.adminStatView = null;
          this.render();
          const swapCard = this.root.querySelector('#admin-online-swap-card');
          if (swapCard) {
            swapCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
            swapCard.classList.remove('pool-table-highlight');
            void swapCard.offsetWidth;
            swapCard.classList.add('pool-table-highlight');
          }
        } else if (target === 'admins') {
          if (appState.isHeadAdmin()) {
            this.activeModal = { type: 'modal-admin-roles' };
            this.render();
          } else {
            this.masterDataSubTab = 'proctors';
            this.staffSummaryFilter = 'admin';
            this.setTab('master-data');
          }
        }
      });
    });

    // ปุ่มเชื่อม Telegram บนการ์ดโปรไฟล์อาจารย์ (เปิด modal ตั้งค่าส่วนตัว)
    const tgBadgeBtn = this.root.querySelector('#btn-teacher-telegram-badge');
    if (tgBadgeBtn) {
      tgBadgeBtn.addEventListener('click', () => {
        this.activeModal = { type: 'edit-my-profile' };
        this.render();
      });
    }

    // ปุ่มสร้างลิงก์เชื่อม Telegram (ในหน้าตั้งค่าส่วนตัว & หน้าขอสลับตัว)
    const genTgBtn = this.root.querySelector('#btn-gen-telegram-link');
    if (genTgBtn) {
      genTgBtn.addEventListener('click', async () => {
        const me = appState.getLoggedInProctor();
        const proctorId = me?.id || appState.currentUser?.proctorId || appState.currentUser?.id;
        if (!proctorId) return;
        try {
          const res = await fetch('/api/telegram/link-token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ proctorId })
          }).then(r => r.json());
          if (res.ok) {
            this._telegramLinkInfo = res;
            if (!res.configured) {
              this.showToast('ยังไม่ได้ตั้งค่า TELEGRAM_BOT_TOKEN ใน .env — สร้างรหัส 6 หลักชั่วคราวแล้ว', 'info');
            } else {
              this.showToast('พร้อมเชื่อม Telegram แล้ว — กดปุ่มเปิดแชทบอท หรือพิมพ์รหัส 6 หลักส่งในแชทบอทได้เลย', 'success');
              this._startTelegramLinkAutoPoll(proctorId, this.currentTab === 'my-profile' && appState.isAdmin?.());
            }
            this.render();
          } else {
            this.showToast(res.error || 'สร้างลิงก์ไม่สำเร็จ', 'error');
          }
        } catch (e) {
          this.showToast('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ Telegram ได้', 'error');
        }
      });
    }

    // ปุ่มยกเลิกการเชื่อม Telegram
    const unlinkTgBtn = this.root.querySelector('#btn-unlink-telegram');
    if (unlinkTgBtn) {
      unlinkTgBtn.addEventListener('click', async () => {
        const me = appState.getLoggedInProctor();
        const proctorId = me?.id || appState.currentUser?.proctorId || appState.currentUser?.id;
        if (!proctorId) return;
        await fetch('/api/telegram/unlink', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ proctorId })
        }).catch(() => {});
        this._telegramLinkInfo = null;
        this._telegramLoadedForId = null;
        await this.ensureTelegramStatusLoaded(proctorId, true);
        this.showToast('ยกเลิกการเชื่อมต่อ Telegram แล้ว', 'info');
      });
    }

    this.root.querySelectorAll('.btn-copy-tg-cmd').forEach(btn => {
      btn.addEventListener('click', async () => {
        const cmd = btn.getAttribute('data-cmd') || '';
        if (!cmd) return;
        try {
          await navigator.clipboard.writeText(cmd);
          this.showToast('คัดลอกรหัส 6 หลักแล้ว นำไปวางส่งในแชทบอทได้เลย', 'success');
        } catch (e) {
          this.showToast(`รหัส 6 หลักของคุณ: ${cmd}`, 'info');
        }
      });
    });

    this.root.querySelectorAll('.btn-refresh-tg-status').forEach(btn => {
      btn.addEventListener('click', async () => {
        const me = this.getCurrentProctorProfile?.();
        const proctorId = me?.id || appState.currentUser?.proctorId || appState.currentUser?.id;
        if (!proctorId) return;
        await this.ensureTelegramStatusLoaded(proctorId, true, this.currentTab === 'my-profile' && appState.isAdmin?.());
        if (this._telegramStatus?.linked) {
          this._telegramLinkInfo = null;
          this.showToast('เชื่อมต่อ Telegram สำเร็จแล้ว!', 'success');
          this.render();
        } else {
          this.showToast('กำลังรอรับรหัสจากแชทบอท — พิมพ์เลข 6 หลักส่งให้บอทได้เลย', 'info');
        }
      });
    });

    // สลับโหมด ขอให้มาคุมแทน (replace) vs แลกเวรกัน (swap) + เติมรอบของ B อัตโนมัติ
    const swapModeInput = this.root.querySelector('#input-online-swap-mode');
    const swapModeBtns = this.root.querySelectorAll('.btn-online-swap-mode');
    const targetAssignWrap = this.root.querySelector('#wrap-online-swap-target-assign');
    const targetAssignSelect = this.root.querySelector('#select-online-swap-target-assign');

    const populateTargetAssigns = (targetProctorId) => {
      if (!targetAssignSelect) return;
      if (!targetProctorId) {
        targetAssignSelect.innerHTML = `<option value="">-- กรุณาเลือกอาจารย์ / บุคลากรคู่สลับด้านบนก่อน --</option>`;
        return;
      }
      const sMap = new Map(appState.sessions.map(s => [s.id, s]));
      const rMap = new Map(appState.rooms.map(r => [r.id, r]));
      const list = (appState.assignments && appState.assignments.length > 0 ? appState.assignments : (appState.confirmedAssignments || []))
        .filter(a => String(a.proctorId) === String(targetProctorId))
        .sort((a, b) => {
          const sa = sMap.get(a.sessionId);
          const sb = sMap.get(b.sessionId);
          const ta = sa?.startTime ? new Date(sa.startTime).getTime() : 0;
          const tb = sb?.startTime ? new Date(sb.startTime).getTime() : 0;
          if (ta !== tb) return ta - tb;
          return String(a.sessionId || '').localeCompare(String(b.sessionId || ''), undefined, { numeric: true });
        });
      if (list.length === 0) {
        targetAssignSelect.innerHTML = `<option value="">-- อาจารย์ท่านนี้ยังไม่มีรอบคุมสอบให้แลก --</option>`;
        return;
      }
      targetAssignSelect.innerHTML = list.map(a => {
        const s = sMap.get(a.sessionId);
        const r = rMap.get(a.roomId);
        const val = `${this.escapeHtml(a.sessionId)}|${this.escapeHtml(a.allocationId || '')}|${this.escapeHtml(a.roomId || '')}|${this.escapeHtml(a.role || 'proctor')}`;
        const sName = (s?.name || a.sessionId).replace(/\s*\([^)]*\)/g, '').trim();
        const label = `${this.escapeHtml(a.sessionId)} • ${this.escapeHtml(sName)} (${formatThaiDate(s?.date || '')}) ห้อง ${this.escapeHtml(r?.roomCode || r?.name || a.roomId || 'สำรอง')}`;
        return `<option value="${val}">${label}</option>`;
      }).join('');
    };

    const targetLabelEl = this.root.querySelector('#label-online-swap-target');
    if (swapModeInput && swapModeBtns.length > 0 && targetAssignWrap) {
      swapModeBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const mode = btn.getAttribute('data-swap-mode') === 'swap' ? 'swap' : 'replace';
          swapModeInput.value = mode;
          swapModeBtns.forEach(b => b.classList.toggle('is-active', b === btn));
          targetAssignWrap.style.display = mode === 'swap' ? 'block' : 'none';
          if (targetLabelEl) {
            targetLabelEl.textContent = mode === 'swap'
              ? 'เลือกอาจารย์ / บุคลากรคู่สลับ'
              : 'เลือกอาจารย์ / บุคลากรผู้ปฏิบัติหน้าที่แทน';
          }
          if (mode === 'swap') {
            populateTargetAssigns(this.root.querySelector('#select-online-swap-target')?.value || '');
          }
        });
      });
    }

    // ช่องพิมพ์ค้นหาและเลือกรายชื่ออาจารย์/บุคลากร (B) แบบ Autocomplete ในหน้าต่างขอสลับตัวออนไลน์
    const swapTargetWrap = this.root.querySelector('#wrap-online-swap-target-autocomplete');
    const swapTargetSearch = this.root.querySelector('#input-online-swap-target-search');
    const swapTargetCloseBtn = this.root.querySelector('#btn-close-swap-target-list');
    const swapTargetHidden = this.root.querySelector('#select-online-swap-target');
    const swapTargetBox = this.root.querySelector('#online-swap-target-suggestions');
    const swapTargetEmpty = this.root.querySelector('#online-swap-target-empty');
    if (swapTargetSearch && swapTargetHidden && swapTargetBox) {
      const optionBtns = Array.from(swapTargetBox.querySelectorAll('.online-swap-target-option'));
      const closeSuggestions = () => {
        swapTargetBox.style.display = 'none';
        if (swapTargetCloseBtn) swapTargetCloseBtn.style.display = 'none';
      };
      const filterAndShowOptions = () => {
        const kw = swapTargetSearch.value.trim().toLowerCase();
        const scored = [];
        optionBtns.forEach(btn => {
          const haystack = btn.getAttribute('data-search') || '';
          const label = (btn.getAttribute('data-label') || '').toLowerCase();
          if (!kw || haystack.includes(kw)) {
            const rank = kw && label.startsWith(kw) ? 0 : 1;
            scored.push({ btn, rank });
          } else {
            btn.style.display = 'none';
          }
        });
        scored.sort((a, b) => a.rank - b.rank);
        scored.forEach(({ btn }) => {
          btn.style.display = 'block';
          swapTargetBox.appendChild(btn);
        });
        if (swapTargetEmpty) {
          swapTargetBox.appendChild(swapTargetEmpty);
          swapTargetEmpty.style.display = scored.length === 0 ? 'block' : 'none';
        }
        swapTargetBox.style.display = 'block';
        if (swapTargetCloseBtn) swapTargetCloseBtn.style.display = 'inline-flex';
      };

      swapTargetSearch.addEventListener('focus', filterAndShowOptions);
      swapTargetSearch.addEventListener('input', () => {
        swapTargetHidden.value = '';
        populateTargetAssigns('');
        filterAndShowOptions();
      });

      if (swapTargetCloseBtn) {
        swapTargetCloseBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          closeSuggestions();
        });
      }

      const modalEl = this.root.querySelector('.modal-content');
      if (modalEl) {
        modalEl.addEventListener('click', (e) => {
          if (swapTargetWrap && !swapTargetWrap.contains(e.target)) {
            closeSuggestions();
          }
        });
      }

      optionBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const chosenId = btn.getAttribute('data-id') || '';
          swapTargetHidden.value = chosenId;
          swapTargetSearch.value = btn.getAttribute('data-label') || '';
          closeSuggestions();
          populateTargetAssigns(chosenId);
        });
      });
    }

    // ช่องวาดลายมือชื่อผู้ขอเปลี่ยนตัว (A) ในหน้าต่างขอสลับตัวออนไลน์
    const sigCanvasA = this.root.querySelector('#canvas-swap-sig-a');
    let sigAHasInk = false;
    if (sigCanvasA) {
      const ctxA = sigCanvasA.getContext('2d');
      const rectA = sigCanvasA.getBoundingClientRect();
      const dprA = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
      sigCanvasA.width = Math.max(300, Math.floor((rectA.width || 480) * dprA));
      sigCanvasA.height = Math.floor(115 * dprA);
      ctxA.setTransform(dprA, 0, 0, dprA, 0, 0);
      ctxA.lineWidth = 2.2;
      ctxA.lineCap = 'round';
      ctxA.lineJoin = 'round';
      ctxA.strokeStyle = '#0F172A';
      let drawingA = false;
      const getPosA = (ev) => {
        const r = sigCanvasA.getBoundingClientRect();
        const pt = ev.touches ? ev.touches[0] : ev;
        return { x: pt.clientX - r.left, y: pt.clientY - r.top };
      };
      sigCanvasA.addEventListener('pointerdown', (ev) => {
        drawingA = true;
        sigAHasInk = true;
        const p = getPosA(ev);
        ctxA.beginPath();
        ctxA.moveTo(p.x, p.y);
        ev.preventDefault();
      });
      sigCanvasA.addEventListener('pointermove', (ev) => {
        if (!drawingA) return;
        const p = getPosA(ev);
        ctxA.lineTo(p.x, p.y);
        ctxA.stroke();
        ev.preventDefault();
      });
      const stopDrawA = () => { drawingA = false; };
      sigCanvasA.addEventListener('pointerup', stopDrawA);
      sigCanvasA.addEventListener('pointerleave', stopDrawA);

      const clearSigABtn = this.root.querySelector('#btn-clear-swap-sig-a');
      if (clearSigABtn) {
        clearSigABtn.addEventListener('click', () => {
          ctxA.clearRect(0, 0, sigCanvasA.width, sigCanvasA.height);
          sigAHasInk = false;
        });
      }

      const fileSigAInp = this.root.querySelector('#file-swap-sig-a');
      if (fileSigAInp) {
        fileSigAInp.addEventListener('change', (ev) => {
          const file = ev.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            const img = new Image();
            img.onload = () => {
              const cssW = sigCanvasA.getBoundingClientRect().width || 480;
              const cssH = 115;
              const pad = 8;
              const scale = Math.min((cssW - pad * 2) / img.width, (cssH - pad * 2) / img.height);
              const drawW = Math.max(1, img.width * scale);
              const drawH = Math.max(1, img.height * scale);
              const off = document.createElement('canvas');
              off.width = Math.max(1, Math.round(drawW * 2));
              off.height = Math.max(1, Math.round(drawH * 2));
              const octx = off.getContext('2d');
              octx.drawImage(img, 0, 0, off.width, off.height);
              try {
                const imgData = octx.getImageData(0, 0, off.width, off.height);
                const d = imgData.data;
                for (let i = 0; i < d.length; i += 4) {
                  if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) d[i + 3] = 0;
                }
                octx.putImageData(imgData, 0, 0);
              } catch (e) {}
              ctxA.clearRect(0, 0, sigCanvasA.width, sigCanvasA.height);
              ctxA.drawImage(off, (cssW - drawW) / 2, (cssH - drawH) / 2, drawW, drawH);
              sigAHasInk = true;
            };
            img.src = reader.result;
          };
          reader.readAsDataURL(file);
          ev.target.value = '';
        });
      }
    }

    // ส่งคำขอเปลี่ยนตัวออนไลน์ (อาจารย์ A -> B -> ผู้อนุมัติ)
    const onlineSwapForm = this.root.querySelector('#form-online-swap-request');
    if (onlineSwapForm) {
      onlineSwapForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const me = appState.getLoggedInProctor();
        const requesterId = me?.id || appState.currentUser?.proctorId;
        const swapMode = swapModeInput?.value === 'swap' ? 'swap' : 'replace';
        const assignVal = this.root.querySelector('#select-online-swap-assign')?.value || '';
        const targetAssignVal = targetAssignSelect?.value || '';
        const targetId = this.root.querySelector('#select-online-swap-target')?.value || '';
        const reason = this.root.querySelector('#input-online-swap-reason')?.value?.trim() || '';
        if (!requesterId || !assignVal || !targetId) {
          this.showToast('กรุณาเลือกรอบคุมสอบและผู้ปฏิบัติหน้าที่แทนให้ครบถ้วน', 'warning');
          return;
        }
        if (swapMode === 'swap' && !targetAssignVal) {
          this.showToast('กรุณาเลือกรอบคุมสอบของอาจารย์ (B) ที่ต้องการแลกเวรด้วย', 'warning');
          return;
        }
        if (sigCanvasA && !sigAHasInk) {
          this.showToast('กรุณาลงลายมือชื่อผู้ขอเปลี่ยนตัว (A) ในกรอบก่อนส่งคำขอ', 'warning');
          return;
        }
        const signatureA = (sigCanvasA && sigAHasInk) ? sigCanvasA.toDataURL('image/png') : '';
        const [sessionId, allocationId, roomId, role] = assignVal.split('|');
        const [targetSessionId, targetAllocationId, targetRoomId, targetRole] = targetAssignVal ? targetAssignVal.split('|') : ['', '', '', ''];
        try {
          const res = await fetch('/api/swap-requests', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              requesterId, targetId, sessionId, allocationId, roomId, role, reason,
              swapMode, targetSessionId, targetAllocationId, targetRoomId, targetRole,
              signatureA
            })
          }).then(r => r.json());
          if (res.ok) {
            this.activeModal = null;
            if (typeof document !== 'undefined') document.body.style.overflow = '';
            this.currentTab = 'my-profile';
            this.showToast('ลงนามและส่งคำขอเรียบร้อยแล้ว — แสดงสถานะล่าสุดที่หน้าหลัก', 'success');
            this._telegramLoadedForId = null;
            await this.ensureTelegramStatusLoaded(requesterId, true);
            this.render();
          } else {
            this.showToast(res.error || 'ส่งคำขอไม่สำเร็จ', 'error');
          }
        } catch (err) {
          this.showToast('ไม่สามารถส่งคำขอเปลี่ยนตัวได้', 'error');
        }
      });
    }

    const openSwapFromCardBtn = this.root.querySelector('#btn-open-online-swap-from-card');
    if (openSwapFromCardBtn) {
      openSwapFromCardBtn.addEventListener('click', () => {
        this.activeModal = 'online-swap';
        this.render();
      });
    }

    // ปุ่มตอบรับ / ปฏิเสธ / ยกเลิกคำขอเปลี่ยนตัว
    this.root.querySelectorAll('[data-swap-action]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const action = btn.getAttribute('data-swap-action');
        const requestId = btn.getAttribute('data-swap-id');
        const me = appState.getLoggedInProctor();
        const actorProctorId = me?.id || appState.currentUser?.proctorId || null;
        try {
          const res = await fetch('/api/swap-requests/action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action, requestId, actorProctorId, isAdmin: appState.isAdmin() })
          }).then(r => r.json());
          if (res.ok) {
            this.showToast('ดำเนินการคำขอเปลี่ยนตัวเรียบร้อยแล้ว', 'success');
            this._telegramLoadedForId = null;
            await this.ensureTelegramStatusLoaded(actorProctorId || appState.currentUser?.id, true, appState.isAdmin());
            if (res.status === 'APPROVED') {
              await appState.syncWithServer(true);
            }
          } else {
            this.showToast(res.message || 'ไม่สามารถดำเนินการได้', 'error');
          }
        } catch (err) {
          this.showToast('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์', 'error');
        }
      });
    });
  }

  };
  const proto = Mixin.prototype;
  for (const key of Object.getOwnPropertyNames(proto)) {
    if (key !== 'constructor') {
      Object.defineProperty(AppViewClass.prototype, key, Object.getOwnPropertyDescriptor(proto, key));
    }
  }
}
