/**
 * All Modals, Interactive Room Floorplan & Capacity Modals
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

export function installModalsRender(AppViewClass) {
  const Mixin = class {
  // --- Modal Dialogs (แก้ไขผู้คุมด้วยมือ, แนะนำตัวแทน, ลากะทันหัน) ---
  renderModal() {
    if (!this.activeModal) return '';

    if (this.activeModal.type === 'edit-slot') {
      const { sessionId, allocationId, roomId, role, orderIndex } = this.activeModal.data;
      const snapshotAssign = this.activeModal.data.currentAssign;
      const liveAssign = snapshotAssign?.id
        ? (appState.assignments.find(a => a.id === snapshotAssign.id) || null)
        : (appState.assignments.find(a => {
            if (role === 'reserve') {
              return a.sessionId === sessionId && a.allocationId === allocationId && a.role === 'reserve' && (!orderIndex || (a.orderIndex || 1) === orderIndex);
            }
            if (orderIndex && role === 'proctor') {
              return a.allocationId === allocationId && a.role === 'proctor' && (a.orderIndex || 2) === orderIndex;
            }
            return a.allocationId === allocationId && a.role === role;
          }) || null);
      const currentAssign = liveAssign;
      const allCandidates = appState.getRecommendedSubstitutes(sessionId, allocationId, role, currentAssign ? currentAssign.proctorId : null);

      const sessionObj = (appState.sessions || []).find(s => s.id === sessionId);
      const roomObj = roomId ? (appState.rooms || []).find(r => r.id === roomId) : null;
      const roomDisplay = roomObj ? (roomObj.roomCode || roomObj.code || roomObj.name || roomId) : (roomId || 'สำรองประจำรอบ');
      const roleLabel = role === 'chief'
        ? 'หัวหน้าห้อง'
        : (role === 'reserve'
          ? 'ผู้คุมสำรอง'
          : `ผู้ช่วยคนที่ ${Math.max(1, (Number(orderIndex) || 2) - 1)}`);
      const slotOrderBadge = role === 'chief' ? '1' : (role === 'reserve' ? 'ส' : String(Number(orderIndex) || 2));
      const sessionDisplay = sessionObj
        ? `${sessionObj.name || sessionObj.id} (${formatThaiTimeRange(sessionObj.startTime, sessionObj.endTime)})`
        : sessionId;
      const curProctor = currentAssign ? (appState.proctors || []).find(x => x.id === currentAssign.proctorId) : null;
      const curProctorName = curProctor
        ? `${curProctor.academicTitle ? curProctor.academicTitle + ' ' : ''}${curProctor.firstName} ${curProctor.lastName}`
        : (currentAssign ? currentAssign.proctorId : '');
      const curProctorMeta = curProctor
        ? `${curProctor.department || curProctor.unit || 'มรภ.บุรีรัมย์'} • ${curProctor.position || (curProctor.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่')}`
        : '';

      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 600px; width: 95vw; border-radius: 10px; overflow: hidden;">
            <div class="modal-header" style="padding: 16px 20px; border-bottom: 1px solid var(--border-subtle); background: var(--bg-surface); align-items: flex-start;">
              <div>
                <div class="card-title" style="display: flex; align-items: center; gap: 8px; font-size: 17px; color: var(--brand-purple, #3B1F54);">
                  <span style="display: inline-flex; color: var(--brand-purple, #3B1F54);">${icon('user-plus', 19)}</span>
                  <span>เลือกและเปลี่ยนตัวกรรมการกำกับการสอบ</span>
                </div>
                <div style="font-size: 12.5px; color: var(--text-muted); margin-top: 4px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                  <span>${roomObj ? `ห้อง ${this.escapeHtml(roomDisplay)}` : this.escapeHtml(roomDisplay)}</span>
                  <span>&bull;</span>
                  <strong style="color: var(--brand-purple, #3B1F54);">${roleLabel}</strong>
                  <span>&bull;</span>
                  <span>รอบ: ${this.escapeHtml(sessionDisplay)}</span>
                </div>
              </div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด" style="padding: 4px 8px;">${icon('close', 14)}</button>
            </div>

            <div class="modal-body" style="padding: 16px 20px; display: flex; flex-direction: column; gap: 14px; background: var(--bg-surface);">
              ${currentAssign ? `
                <div style="background: #FAF5FF; padding: 12px 14px; border-radius: 8px; border: 1px solid #E9D5FF; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                  <div style="display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1;">
                    <div style="width: 34px; height: 34px; border-radius: 50%; background: #3B1F54; color: #FFFFFF; font-weight: 700; font-size: 13px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;">
                      ${slotOrderBadge}
                    </div>
                    <div style="min-width: 0;">
                      <div style="font-size: 11px; color: #6B21A8; font-weight: 600;">ผู้คุมสอบปัจจุบัน</div>
                      <div style="font-size: 15.5px; font-weight: 700; color: var(--text-main); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                        ${this.escapeHtml(curProctorName)}
                      </div>
                      ${curProctorMeta ? `<div style="font-size: 12px; color: var(--text-muted);">${this.escapeHtml(curProctorMeta)}</div>` : ''}
                    </div>
                  </div>
                  <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
                    <button type="button" class="btn btn-secondary btn-sm" data-action="toggle-lock" data-assign-id="${currentAssign.id}" style="font-size: 12px; padding: 5px 10px; border-radius: 6px;" title="ล็อกตำแหน่งไม่ให้อัลกอริทึมเปลี่ยน">
                      ${icon('lock', 12)} ${currentAssign.status === 'locked' ? 'ปลดล็อก' : 'ล็อก'}
                    </button>
                    <button type="button" class="btn btn-sm" data-action="remove-assign" data-assign-id="${currentAssign.id}" style="background: #FEF2F2; border: 1px solid #FECACA; color: #B91C1C; font-weight: 600; font-size: 12px; padding: 5px 10px; border-radius: 6px; display: inline-flex; align-items: center; gap: 5px;" title="นำผู้คุมออกจากตำแหน่งนี้เพื่อให้ตำแหน่งว่าง">
                      ${icon('user-minus', 13)} ยกเลิกการมอบหมาย
                    </button>
                  </div>
                </div>
              ` : ''}

              <div>
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 8px;">
                  <label for="modal-slot-proctor-search" style="font-size: 13px; font-weight: 700; color: var(--text-main);">
                    ค้นหาและเลือกบุคลากรใหม่ (ฐานข้อมูลบุคลากรในระบบ ${allCandidates.length} คน)
                  </label>
                  <button type="button" class="btn btn-sm" id="btn-auto-pick-slot" style="background: #FFFBEB; border: 1px solid #F59E0B; color: #92400E; font-weight: 700; font-size: 11.5px; padding: 4px 10px; border-radius: 6px;">
                    สุ่มเลือกผู้คุมให้เลย
                  </button>
                </div>

                <div style="position: relative; display: flex; align-items: center;">
                  <span style="position: absolute; left: 11px; color: var(--text-muted); display: inline-flex; pointer-events: none;">${icon('search', 15)}</span>
                  <input type="text" id="modal-slot-proctor-search" class="form-input" placeholder="พิมพ์ชื่อ สกุล สังกัด หรือตำแหน่งเพื่อค้นหา..." autocomplete="off" style="width: 100%; padding: 8px 12px 8px 34px; font-size: 13px; border-radius: 6px;">
                </div>
                <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 5px;">
                  * ระบบตรวจสอบสถานะความพร้อม กฎ H1-H9 และภาระงานอัตโนมัติ เพื่อป้องกันการมอบหมายซ้ำซ้อนในรอบสอบเดียวกัน
                </div>
              </div>

              <div id="slot-candidates-list" style="display: flex; flex-direction: column; gap: 8px; max-height: 310px; overflow-y: auto; padding-right: 4px;">
                ${allCandidates.map(c => {
                  const p = c.proctor;
                  const fullName = `${p.academicTitle ? p.academicTitle + ' ' : ''}${p.firstName} ${p.lastName}`.trim();
                  const deptPos = `${p.department || p.unit || 'มรภ.บุรีรัมย์'} • ${p.position || (p.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่')}`;
                  const levelText = p.level === 'chief' ? 'หัวหน้า' : 'ผู้ช่วย';
                  let statusPillHtml = '';
                  let actionBtnHtml = '';

                  if (c.allowed) {
                    const readyText = c.isReserve ? 'สำรองประจำรอบ • ว่างพร้อมทำหน้าที่' : 'ว่าง พร้อมปฏิบัติหน้าที่';
                    statusPillHtml = `<span style="font-size: 11px; font-weight: 700; padding: 1px 8px; border-radius: 999px; background: #ECFDF5; color: #15803D; border: 1px solid #A7F3D0;">${readyText}</span>`;
                    actionBtnHtml = `<button type="button" class="btn btn-primary btn-sm" data-action="confirm-assign" data-proctor-id="${p.id}" data-swap="false" style="white-space: nowrap; font-weight: 700; padding: 6px 14px; border-radius: 6px;">เลือกท่านนี้</button>`;
                  } else if (c.assignedInSameSession) {
                    const sameRoleText = c.assignedInSameSession.role === 'chief'
                      ? 'หัวหน้า'
                      : (c.assignedInSameSession.role === 'reserve'
                        ? 'สำรอง'
                        : `คนที่ ${Math.max(1, (Number(c.assignedInSameSession.orderIndex) || 2) - 1)}`);
                    const roomLabelShort = String(c.assignedRoomName || '').replace(/^ห้องสอบที่\s*\d+\s*/, '').trim() || c.assignedRoomName;
                    statusPillHtml = `<span style="font-size: 11px; font-weight: 700; padding: 1px 8px; border-radius: 999px; background: #FEFCE8; color: #B45309; border: 1px solid #FDE68A;">ติดคุม${this.escapeHtml(roomLabelShort)} (${sameRoleText})</span>`;
                    const moveLabel = currentAssign ? 'สลับมาห้องนี้' : 'ย้ายมาห้องนี้';
                    actionBtnHtml = `<button type="button" class="btn btn-sm" data-action="confirm-assign" data-proctor-id="${p.id}" data-swap="${currentAssign ? 'true' : 'false'}" style="white-space: nowrap; font-weight: 700; padding: 6px 12px; border-radius: 6px; background: #FFFBEB; border: 1px solid #F59E0B; color: #B45309;">${moveLabel}</button>`;
                  } else {
                    statusPillHtml = `<span style="font-size: 11px; font-weight: 700; padding: 1px 8px; border-radius: 999px; background: #FEF2F2; color: #B91C1C; border: 1px solid #FECACA;">${this.escapeHtml(c.blockedReason || 'เต็มโควต้า / ไม่ว่าง')}</span>`;
                    actionBtnHtml = `<button type="button" class="btn btn-secondary btn-sm" data-action="confirm-assign" data-proctor-id="${p.id}" data-swap="false" style="white-space: nowrap; font-weight: 600; padding: 6px 12px; border-radius: 6px; color: #475569;" title="${this.escapeHtml(c.blockedReason || 'ไม่ผ่านเกณฑ์')}">เลือกแทน</button>`;
                  }

                  const searchBlob = `${p.id} ${fullName} ${deptPos} ${levelText} ${c.assignedRoomName || ''} ${c.blockedReason || ''}`.toLowerCase();
                  return `
                    <div class="slot-candidate-row" data-search="${this.escapeHtml(searchBlob)}" style="display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid var(--border-subtle); border-radius: 8px; background: var(--bg-surface);">
                      <div style="min-width: 0; flex: 1;">
                        <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                          <strong style="font-size: 13.5px; color: var(--text-main);">${this.escapeHtml(fullName)}</strong>
                          ${statusPillHtml}
                        </div>
                        <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">
                          ${this.escapeHtml(deptPos)} &bull; ระดับ: ${levelText} &bull; ภาระงาน ${c.workload}/${p.projectQuota || 6} รอบ
                        </div>
                      </div>
                      <div style="flex-shrink: 0;">
                        ${actionBtnHtml}
                      </div>
                    </div>
                  `;
                }).join('')}
                <div id="slot-candidates-empty" style="display: none; text-align: center; padding: 20px; color: var(--text-muted); font-size: 13px; background: var(--bg-surface-elevated); border-radius: 8px;">
                  ไม่พบรายชื่อผู้คุมสอบตามคำค้นหา
                </div>
              </div>
            </div>

            <div class="modal-footer" style="padding: 12px 20px; border-top: 1px solid var(--border-subtle); display: flex; justify-content: flex-end; background: var(--bg-surface);">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-close-modal" style="font-weight: 600; padding: 6px 14px; border-radius: 6px;">ปิดหน้าต่าง</button>
            </div>
          </div>
        </div>
      `;
    }

    if (this.activeModal.type === 'sudden-leave') {
      if (!appState.isAdmin()) {
        const me = appState.getLoggedInProctor();
        const myId = me?.id || appState.currentUser?.proctorId || '';
        this.ensureTelegramStatusLoaded(myId);
        const tg = this._telegramStatus || { configured: false, linked: false };
        const linkInfo = this._telegramLinkInfo;
        const sessionMap = new Map(appState.sessions.map(s => [s.id, s]));
        const roomMap = new Map(appState.rooms.map(r => [r.id, r]));
        const proctorMap = new Map(appState.proctors.map(p => [String(p.id), p]));
        const sortBySessionOrder = (a, b) => {
          const sa = sessionMap.get(a.sessionId);
          const sb = sessionMap.get(b.sessionId);
          const ta = sa?.startTime ? new Date(sa.startTime).getTime() : 0;
          const tb = sb?.startTime ? new Date(sb.startTime).getTime() : 0;
          if (ta !== tb) return ta - tb;
          return String(a.sessionId || '').localeCompare(String(b.sessionId || ''), undefined, { numeric: true });
        };
        const myAssigns = (appState.assignments && appState.assignments.length > 0 ? appState.assignments : (appState.confirmedAssignments || []))
          .filter(a => String(a.proctorId) === String(myId))
          .sort(sortBySessionOrder);
        const otherProctors = (appState.proctors || []).filter(p => p.isActive !== false && String(p.id) !== String(myId));
        const reqs = this._swapRequests || [];
        const statusLabelMap = {
          PENDING_REQUESTER_CONFIRM: 'รอยืนยันใน Telegram ของคุณ',
          PENDING_TARGET: 'รอผู้รับแทนตอบรับ',
          PENDING_APPROVAL: 'รออาจารย์ผู้อนุมัติ',
          APPROVED: 'อนุมัติแล้ว',
          REJECTED_BY_TARGET: 'ผู้รับแทนปฏิเสธ',
          DECLINED_BY_APPROVER: 'ไม่อนุมัติ',
          CANCELLED: 'ยกเลิกแล้ว',
          INVALIDATED: 'ตารางเปลี่ยนแปลงก่อนอนุมัติ'
        };

        return `
          <div class="modal-overlay">
            <div class="modal-content online-swap-modal-content" style="max-width: 660px; width: 95vw; border-radius: 14px; overflow: hidden;">
              <div class="modal-header" style="padding: 16px 20px; border-bottom: 1px solid var(--border-subtle, #E3E0EB);">
                <div>
                  <div class="card-title" style="font-size: 16.5px; font-weight: 800;">ขอสลับตัว / เปลี่ยนตัวผู้คุมสอบออนไลน์</div>
                  <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">แจ้งเตือนผ่าน Telegram และส่งอนุมัติออนไลน์</div>
                </div>
                <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
              </div>
              <div class="modal-body online-swap-modal-body" style="gap: 14px; padding: 18px 20px; max-height: 75vh; overflow-y: auto;">
                <!-- Telegram Connection Banner -->
                <div style="padding: 12px 14px; border-radius: 8px; border: 1px solid ${tg.linked ? '#A7F3D0' : '#FECACA'}; border-left: 4px solid ${tg.linked ? '#10B981' : '#DC2626'}; background: ${tg.linked ? '#ECFDF5' : '#FEF2F2'}; display: flex; flex-direction: column; gap: 8px;">
                  <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
                    <div style="font-size: 13px; font-weight: 700; color: ${tg.linked ? '#065F46' : '#B91C1C'}; display: flex; align-items: center; gap: 6px;">
                      <svg width="16" height="16" viewBox="-1.5 -1.5 27 27" fill="currentColor" aria-hidden="true" style="flex-shrink: 0; overflow: visible;"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>
                      <span>${tg.linked
                        ? `เชื่อมต่อ Telegram แล้ว ${tg.telegramUsername ? `(@${this.escapeHtml(tg.telegramUsername)})` : ''} ✓`
                        : 'ยังไม่ได้เชื่อมต่อ Telegram สำหรับรับ-ส่งคำขออัตโนมัติ'}</span>
                    </div>
                    <div style="display: flex; align-items: center; gap: 10px;">
                      <button type="button" class="tg-connect-text-link ${tg.linked ? 'is-linked' : ''}" id="btn-gen-telegram-link">
                        ${tg.linked ? 'เปลี่ยนบัญชี Telegram' : 'เชื่อมต่อ Telegram'}
                      </button>
                      ${tg.linked ? `<button type="button" class="tg-connect-text-link is-muted" id="btn-unlink-telegram">ยกเลิกเชื่อม</button>` : ''}
                    </div>
                  </div>
                  ${!tg.configured ? `<div style="font-size: 11.5px; color: #7F1D1D;">หมายเหตุ: เซิร์ฟเวอร์ยังไม่ได้ใส่ <code>TELEGRAM_BOT_TOKEN</code> ใน <code>.env</code> (ยังส่งและตอบรับคำขอผ่านหน้าเว็บได้ตามปกติ)</div>` : ''}
                  ${this.renderTelegramLinkBoxHtml(linkInfo, '#3B1F54')}
                </div>

                <!-- Form ส่งคำขอเปลี่ยนตัว / แลกเวร -->
                <form id="form-online-swap-request" style="display: flex; flex-direction: column; gap: 12px;">
                  <div class="form-group" style="margin: 0;">
                    <label class="form-label">เลือกรูปแบบการขอเปลี่ยนตัว</label>
                    <input type="hidden" id="input-online-swap-mode" value="swap">
                    <div class="app-subtab-bar online-swap-mode-bar" style="width: 100%; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));">
                      <button type="button" class="btn btn-sm app-subtab-btn is-active btn-online-swap-mode" data-swap-mode="swap">
                        สลับหน้าที่ระหว่างกัน
                      </button>
                      <button type="button" class="btn btn-sm app-subtab-btn btn-online-swap-mode" data-swap-mode="replace">
                        ให้มาปฏิบัติหน้าที่แทน
                      </button>
                    </div>
                  </div>

                  <div class="form-group" style="margin: 0;">
                    <label class="form-label">เลือกรอบคุมสอบของคุณที่ต้องการขอเปลี่ยน</label>
                    <select class="form-select online-swap-select" id="select-online-swap-assign" required>
                      ${myAssigns.length > 0
                        ? myAssigns.map(a => {
                            const s = sessionMap.get(a.sessionId);
                            const r = roomMap.get(a.roomId);
                            const sName = (s?.name || a.sessionId).replace(/\s*\([^)]*\)/g, '').trim();
                            return `<option value="${this.escapeHtml(a.sessionId)}|${this.escapeHtml(a.allocationId || '')}|${this.escapeHtml(a.roomId || '')}|${this.escapeHtml(a.role || 'proctor')}">${this.escapeHtml(a.sessionId)} • ${this.escapeHtml(sName)} (${formatThaiDate(s?.date || '')}) ห้อง ${this.escapeHtml(r?.roomCode || r?.name || a.roomId || 'สำรอง')}</option>`;
                          }).join('')
                        : `<option value="">-- ยังไม่มีรอบคุมสอบที่ได้รับมอบหมายในตารางปัจจุบัน --</option>`}
                    </select>
                  </div>

                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" id="label-online-swap-target">เลือกอาจารย์ / บุคลากรคู่สลับ</label>
                    <div style="position: relative;" id="wrap-online-swap-target-autocomplete">
                      <input type="text" class="form-input" id="input-online-swap-target-search" autocomplete="off" placeholder="พิมพ์ชื่อ-สกุล หรือสังกัด..." required style="width: 100%;">
                      <input type="hidden" id="select-online-swap-target" value="">
                      <div id="online-swap-target-suggestions" style="display: none; max-height: 200px; overflow-y: auto; border: 1px solid #DDD3EE; border-radius: 8px; margin-top: 4px; background: var(--bg-surface, #FFFFFF); box-shadow: 0 8px 20px rgba(15, 23, 42, 0.08);">
                        ${otherProctors.map(p => {
                          const label = `${appState.formatProctorDisplayName(p)} (${p.unit || p.department || ''})`;
                          const searchText = `${label} ${p.id}`.toLowerCase();
                          return `<button type="button" class="online-swap-target-option" data-id="${this.escapeHtml(p.id)}" data-label="${this.escapeHtml(label)}" data-search="${this.escapeHtml(searchText)}" style="width: 100%; text-align: left; padding: 8px 12px; border: none; border-bottom: 1px solid var(--border-subtle, #F1F5F9); background: transparent; cursor: pointer; font-size: 13px; color: var(--text-main); display: block;">${this.escapeHtml(label)}</button>`;
                        }).join('')}
                        <div id="online-swap-target-empty" style="display: none; padding: 10px 12px; font-size: 12.5px; color: var(--text-muted); text-align: center;">ไม่พบรายชื่อที่ตรงกับคำค้นหา</div>
                      </div>
                    </div>
                  </div>

                  <div class="form-group" id="wrap-online-swap-target-assign" style="margin: 0; display: block;">
                    <label class="form-label">เลือกรอบคุมสอบของคู่สลับที่ต้องการแลกเปลี่ยน</label>
                    <select class="form-select online-swap-select" id="select-online-swap-target-assign">
                      <option value="">-- กรุณาเลือกอาจารย์ / บุคลากรคู่สลับด้านบนก่อน --</option>
                    </select>
                  </div>

                  <div class="form-group" style="margin: 0;">
                    <label class="form-label">เหตุผลการขอเปลี่ยนตัว</label>
                    <input type="text" class="form-input" id="input-online-swap-reason" placeholder="เช่น ติดราชการ / ประชุมด่วน / ป่วย" required>
                  </div>

                  <div class="form-group" style="margin: 0;">
                    <div class="online-swap-sig-toolbar" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; gap: 6px; flex-wrap: wrap;">
                      <label class="form-label" style="margin: 0;">ลงลายมือชื่อผู้ขอเปลี่ยนตัว เพื่อแนบในบันทึกข้อความ</label>
                      <div class="online-swap-sig-actions" style="display: inline-flex; align-items: center; justify-content: flex-end; gap: 6px; margin-left: auto;">
                        <label class="btn btn-secondary btn-sm online-swap-sig-btn" style="font-size: 11.5px; padding: 3px 10px; cursor: pointer; margin: 0;">
                          แนบรูปลายเซ็น
                          <input type="file" id="file-swap-sig-a" accept="image/png,image/jpeg,image/webp" style="display: none;">
                        </label>
                        <button type="button" class="btn btn-secondary btn-sm online-swap-sig-btn" id="btn-clear-swap-sig-a" style="font-size: 11.5px; padding: 3px 10px;">ล้างลายเซ็น</button>
                      </div>
                    </div>
                    <div style="border: 1.5px dashed #CBD5E1; border-radius: 8px; background: #FAF9FC; overflow: hidden; touch-action: none;">
                      <canvas id="canvas-swap-sig-a" class="online-swap-sig-canvas" style="display: block; width: 100%; height: 115px; cursor: crosshair; touch-action: none;"></canvas>
                    </div>
                  </div>

                  <div class="online-swap-submit-row" style="display: flex; justify-content: flex-end;">
                    <button type="submit" class="btn btn-primary btn-sm online-swap-submit-btn" ${myAssigns.length === 0 ? 'disabled' : ''} style="background: #3B1F54; border-color: #3B1F54; font-weight: 700;">
                      เซ็นชื่อและส่งคำขอ
                    </button>
                  </div>
                </form>

                <!-- รายการคำขอของฉัน / ที่รอฉันตอบรับ (อิงสไตล์กระชับเดียวกับหน้าหลัก) -->
                <div style="border-top: 1px solid var(--border-subtle); padding-top: 10px;">
                  <div style="font-size: 13px; font-weight: 700; margin-bottom: 8px;">รายการคำขอเปลี่ยนตัว (${reqs.length})</div>
                  ${reqs.length === 0
                    ? `<div style="font-size: 12.5px; color: var(--text-muted);">ยังไม่มีคำขอเปลี่ยนตัว</div>`
                    : `<div style="display: flex; flex-direction: column; gap: 7px;">
                        ${reqs.map(rq => {
                          const s = sessionMap.get(rq.session_id);
                          const reqP = proctorMap.get(String(rq.requester_id));
                          const tgtP = proctorMap.get(String(rq.target_id));
                          const isMeRequester = String(rq.requester_id) === String(myId);
                          const isMeTarget = String(rq.target_id) === String(myId);
                          const isMutual = rq.swap_mode === 'swap' && rq.target_session_id;
                          const ts = isMutual ? sessionMap.get(rq.target_session_id) : null;
                          const modalStatusColors = {
                            PENDING_REQUESTER_CONFIRM: { bg: '#FEF3C7', color: '#92400E', border: '#FDE68A' },
                            PENDING_TARGET: { bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' },
                            PENDING_APPROVAL: { bg: '#F5F3FF', color: '#5B21B6', border: '#DDD6FE' },
                            APPROVED: { bg: '#ECFDF5', color: '#065F46', border: '#A7F3D0' },
                            REJECTED_BY_TARGET: { bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
                            DECLINED_BY_APPROVER: { bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
                            CANCELLED: { bg: '#F1F5F9', color: '#475569', border: '#CBD5E1' },
                            INVALIDATED: { bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' }
                          };
                          const stC = modalStatusColors[rq.status] || { bg: '#F1F5F9', color: '#334155', border: '#CBD5E1' };
                          return `
                            <div class="compact-swap-req-card">
                              <div class="compact-swap-req-top">
                                <div class="compact-swap-req-title">
                                  ${isMutual
                                    ? `แลกเวร ${this.escapeHtml(s?.id || rq.session_id)} ↔ ${this.escapeHtml(ts?.id || rq.target_session_id)} • ${reqP ? appState.formatProctorDisplayName(reqP) : rq.requester_id} ↔ ${tgtP ? appState.formatProctorDisplayName(tgtP) : rq.target_id}`
                                    : `เปลี่ยนตัว ${this.escapeHtml(s?.id || rq.session_id)} • ${reqP ? appState.formatProctorDisplayName(reqP) : rq.requester_id} → ${tgtP ? appState.formatProctorDisplayName(tgtP) : rq.target_id}`}
                                </div>
                                <span class="compact-swap-req-badge" style="background: ${stC.bg}; color: ${stC.color}; border: 1px solid ${stC.border};">
                                  ${this.escapeHtml(statusLabelMap[rq.status] || rq.status)}
                                </span>
                              </div>
                              <div class="compact-swap-req-bottom">
                                <div class="compact-swap-req-reason">${rq.reason ? `เหตุผล: ${this.escapeHtml(rq.reason)}` : ''}</div>
                                <div class="compact-swap-req-actions">
                                  <a href="/swap-doc?id=${this.escapeHtml(rq.id)}&role=${isMeTarget && rq.status === 'PENDING_TARGET' ? 'b' : (isMeRequester && rq.status === 'PENDING_REQUESTER_CONFIRM' ? 'a' : 'view')}&token=${this.escapeHtml(isMeTarget && rq.status === 'PENDING_TARGET' ? (rq.sign_token_b || '') : (isMeRequester && rq.status === 'PENDING_REQUESTER_CONFIRM' ? (rq.sign_token_a || '') : (rq.view_token_approver || '')))}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm compact-swap-action-btn">
                                    ${icon('file-text', 12)} ${isMeTarget && rq.status === 'PENDING_TARGET' ? 'อ่าน & เซ็นยินยอม' : 'ดูบันทึกข้อความ'}
                                  </a>
                                  ${isMeRequester && rq.status === 'PENDING_REQUESTER_CONFIRM' ? `<button type="button" class="btn btn-primary btn-sm compact-swap-action-btn" data-swap-action="req_ok" data-swap-id="${this.escapeHtml(rq.id)}">ยืนยันส่ง</button>` : ''}
                                  ${isMeTarget && rq.status === 'PENDING_TARGET' ? `
                                    <button type="button" class="btn btn-primary btn-sm compact-swap-action-btn" data-swap-action="tgt_accept" data-swap-id="${this.escapeHtml(rq.id)}">ยอมรับ</button>
                                    <button type="button" class="btn btn-secondary btn-sm compact-swap-action-btn" data-swap-action="tgt_reject" data-swap-id="${this.escapeHtml(rq.id)}">ปฏิเสธ</button>
                                  ` : ''}
                                  ${isMeRequester && ['PENDING_REQUESTER_CONFIRM', 'PENDING_TARGET', 'PENDING_APPROVAL'].includes(rq.status) ? `<button type="button" class="btn btn-secondary btn-sm compact-swap-action-btn" data-swap-action="req_cancel" data-swap-id="${this.escapeHtml(rq.id)}">ยกเลิก</button>` : ''}
                                </div>
                              </div>
                            </div>
                          `;
                        }).join('')}
                      </div>`
                  }
                </div>
              </div>
            </div>
          </div>
        `;
      }

      return `
        <div class="modal-overlay">
          <div class="modal-content">
            <div class="modal-header">
              <div class="card-title">ขอสลับตัว / เปลี่ยนตัวผู้คุมสอบ & เสนอตัวแทน</div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
            </div>
            <div class="modal-body">
              <div class="form-group">
                <label class="form-label">เลือกรอบการสอบ</label>
                <select class="form-select" id="select-leave-session">
                  ${appState.sessions.map(s => `<option value="${s.id}">${s.name} (${formatThaiDate(s.date)})</option>`).join('')}
                </select>
              </div>

              <div class="form-group">
                <label class="form-label">เลือกผู้คุมที่ต้องการลา</label>
                <select class="form-select" id="select-leave-proctor">
                  ${appState.proctors.map(p => `<option value="${p.id}">${p.firstName} ${p.lastName} (${p.department})</option>`).join('')}
                </select>
              </div>

              <div class="form-group">
                <label class="form-label">เหตุผลการลา</label>
                <input type="text" class="form-input" id="input-leave-reason" placeholder="เช่น ป่วยกะทันหัน / ติดภารกิจด่วน">
              </div>

              <div style="border-top: 1px solid var(--border-subtle); padding-top: 14px;">
                <label class="form-label" style="margin-bottom: 6px;">ระบบเสนอตัวแทนเข้าปฏิบัติหน้าที่แทนทันที (เริ่มจากผู้คุมสำรอง):</label>
                <div id="substitute-candidates-box" style="display: flex; flex-direction: column; gap: 8px;">
                  <!-- จะเติม candidate ผ่าน JS -->
                </div>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    // Modal: แจ้งผลการดำเนินการแบบเป็นทางการ (ใช้ร่วมกันทั้งระบบ)
    if (this.activeModal.type === 'official-notice') {
      const d = this.activeModal.data || {};
      const isErr = d.variant === 'error';
      const isWarn = d.variant === 'warning';
      const accentColor = isErr ? '#DC2626' : (isWarn ? '#D97706' : '#059669');
      const headerBg = isErr ? 'rgba(220, 38, 38, 0.08)' : (isWarn ? 'rgba(217, 119, 6, 0.08)' : 'rgba(5, 150, 105, 0.08)');
      const metrics = Array.isArray(d.metrics) ? d.metrics : [];
      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 500px; padding: 0; overflow: hidden;">
            <div style="padding: 16px 20px; background: ${headerBg}; border-bottom: 1px solid var(--border-subtle); display: flex; align-items: center; justify-content: space-between; gap: 12px;">
              <div style="display: flex; align-items: center; gap: 10px;">
                <div style="width: 34px; height: 34px; border-radius: 50%; background: ${accentColor}; color: #FFFFFF; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;">
                  ${isErr ? icon('close', 16) : (isWarn ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="6" x2="12" y2="14"></line><circle cx="12" cy="18.5" r="1.2" fill="currentColor" stroke="none"></circle></svg>' : icon('check', 16))}
                </div>
                <div>
                  <div style="font-size: 15.5px; font-weight: 800; color: var(--text-main);">${this.escapeHtml(d.title || 'แจ้งผลการดำเนินการ')}</div>
                  ${d.subtitle ? `<div style="font-size: 12px; color: var(--text-muted); margin-top: 1px;">${this.escapeHtml(d.subtitle)}</div>` : ''}
                </div>
              </div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" type="button" aria-label="ปิด">${icon('close', 14)}</button>
            </div>
            <div class="modal-body" style="padding: 18px 20px; display: flex; flex-direction: column; gap: 14px;">
              ${metrics.length > 0 ? `
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 10px;">
                  ${metrics.map(m => `
                    <div style="padding: 10px 12px; border: 1px solid var(--border-subtle); border-radius: 8px; background: var(--bg-surface-elevated, #F8FAFC);">
                      <div style="font-size: 11.5px; color: var(--text-muted); font-weight: 600;">${this.escapeHtml(m.label)}</div>
                      <div style="font-size: 18px; font-weight: 800; color: ${m.color || 'var(--text-main)'}; margin-top: 2px;">${this.escapeHtml(m.value)}</div>
                    </div>
                  `).join('')}
                </div>
              ` : ''}
              ${d.message ? `
                <div style="font-size: 13.5px; line-height: 1.65; color: var(--text-main); white-space: pre-line;">${this.escapeHtml(d.message)}</div>
              ` : ''}
              ${d.note ? `
                <div style="padding: 10px 12px; border-left: 3px solid #3B1F54; background: var(--bg-surface-elevated, #F8FAFC); font-size: 12.5px; line-height: 1.55; color: var(--text-muted);">
                  ${this.escapeHtml(d.note)}
                </div>
              ` : ''}
              <div style="display: flex; justify-content: flex-end; padding-top: 4px;">
                <button type="button" class="btn btn-primary btn-sm" id="btn-close-modal" style="min-width: 110px; font-weight: 700; background: #3B1F54; border-color: #3B1F54;">ตกลง</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    // Modal: เปิดดูเอกสารคำขอเปลี่ยนตัวในหน้านี้เลย (ไม่ต้องเด้งไปแท็บใหม่)
    if (this.activeModal.type === 'swap-doc-preview') {
      const docUrl = this.activeModal.data?.url || '';
      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 900px; width: 95vw; height: 88vh; display: flex; flex-direction: column; padding: 0; overflow: hidden;">
            <div class="modal-header" style="padding: 12px 18px; border-bottom: 1px solid var(--border-subtle); flex-shrink: 0;">
              <div class="card-title">บันทึกข้อความขอเปลี่ยนตัวผู้คุมสอบ</div>
              <div style="display: flex; align-items: center; gap: 8px;">
                <a href="${this.escapeHtml(docUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm" style="font-size: 12px; text-decoration: none;">เปิดหน้าต่างแยก</a>
                <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
              </div>
            </div>
            <div style="flex: 1; min-height: 0; background: #F1F5F9;">
              <iframe src="${this.escapeHtml(docUrl)}" title="บันทึกข้อความขอเปลี่ยนตัวผู้คุมสอบ" style="width: 100%; height: 100%; border: none;"></iframe>
            </div>
          </div>
        </div>
      `;
    }

    // Modal: ส่งแจ้งเตือนตารางคุมสอบเข้า Telegram (Admin)
    if (this.activeModal.type === 'telegram-notify-schedule') {
      const res = this._notifyScheduleResult;
      const sessions = appState.sessions || [];
      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 560px;">
            <div class="modal-header">
              <div>
                <div class="card-title">ส่งแจ้งเตือนตารางคุมสอบเข้า Telegram</div>
                <div class="card-subtitle">แจ้งเตือนรายชื่อผู้คุมสอบที่เชื่อมต่อ Telegram แล้ว และสรุปรายชื่อผู้ที่ยังไม่ได้เชื่อมต่อ</div>
              </div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
            </div>
            <div class="modal-body" style="display: flex; flex-direction: column; gap: 14px;">
              <div class="form-group" style="margin: 0;">
                <label class="form-label">เลือกรอบสอบที่ต้องการแจ้งเตือน</label>
                <select class="form-select" id="select-notify-session" ${this._notifyScheduleSending ? 'disabled' : ''}>
                  <option value="all" ${this._notifyScheduleSessionId === 'all' ? 'selected' : ''}>ทุกรอบสอบที่จัดไว้ในตารางปัจจุบัน</option>
                  ${sessions.map(s => `<option value="${this.escapeHtml(s.id)}" ${this._notifyScheduleSessionId === s.id ? 'selected' : ''}>${this.escapeHtml(s.id)} — ${this.escapeHtml(s.name)} (${formatThaiDate(s.date)})</option>`).join('')}
                </select>
              </div>

              <div style="display: flex; justify-content: flex-end; gap: 8px;">
                <button type="button" class="btn btn-primary btn-sm" id="btn-submit-notify-schedule" ${this._notifyScheduleSending ? 'disabled' : ''} style="background: #0EA5E9; border-color: #0EA5E9; font-weight: 700;">
                  ${this._notifyScheduleSending ? 'กำลังส่งแจ้งเตือน...' : 'ส่งแจ้งเตือนเข้า Telegram'}
                </button>
              </div>

              ${res ? `
                <div style="border-top: 1px solid var(--border-subtle); padding-top: 12px; display: flex; flex-direction: column; gap: 10px;">
                  ${!res.configured ? `
                    <div style="padding: 10px 12px; border-radius: 8px; background: rgba(239, 68, 68, 0.08); border: 1px solid rgba(239, 68, 68, 0.3); color: var(--danger-500, #DC2626); font-size: 13px;">
                      ระบบยังไม่ได้ตั้งค่า Telegram Bot Token ในไฟล์ .env จึงไม่สามารถส่งข้อความได้
                    </div>
                  ` : `
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px;">
                      <div style="padding: 10px 12px; border-radius: 8px; background: rgba(16, 185, 129, 0.08); border: 1px solid rgba(16, 185, 129, 0.3);">
                        <div style="font-size: 11.5px; color: var(--success-500, #059669); font-weight: 600;">ส่งแจ้งเตือนสำเร็จ</div>
                        <div style="font-size: 20px; font-weight: 800; color: var(--success-500, #059669);">${res.sentCount} <span style="font-size: 12px; font-weight: 600;">ท่าน</span></div>
                      </div>
                      <div style="padding: 10px 12px; border-radius: 8px; background: rgba(245, 158, 11, 0.09); border: 1px solid rgba(245, 158, 11, 0.32);">
                        <div style="font-size: 11.5px; color: var(--warning-500, #D97706); font-weight: 600;">ยังไม่ได้เชื่อม Telegram (ข้าม)</div>
                        <div style="font-size: 20px; font-weight: 800; color: var(--warning-500, #D97706);">${res.unlinkedCount} <span style="font-size: 12px; font-weight: 600;">ท่าน</span></div>
                      </div>
                      ${res.failedCount > 0 ? `
                        <div style="padding: 10px 12px; border-radius: 8px; background: rgba(239, 68, 68, 0.08); border: 1px solid rgba(239, 68, 68, 0.3);">
                          <div style="font-size: 11.5px; color: var(--danger-500, #DC2626); font-weight: 600;">ส่งไม่สำเร็จ</div>
                          <div style="font-size: 20px; font-weight: 800; color: var(--danger-500, #DC2626);">${res.failedCount} <span style="font-size: 12px; font-weight: 600;">ท่าน</span></div>
                        </div>
                      ` : ''}
                    </div>

                    ${res.unlinkedList && res.unlinkedList.length > 0 ? `
                      <div>
                        <div style="font-size: 12.5px; font-weight: 700; color: var(--text-main); margin-bottom: 6px;">
                          รายชื่อผู้คุมสอบที่ยังไม่ได้เชื่อม Telegram (${res.unlinkedList.length} ท่าน)
                        </div>
                        <div style="max-height: 180px; overflow-y: auto; border: 1px solid var(--border-subtle); border-radius: 8px; background: var(--bg-surface-elevated, #FAF9FC);">
                          ${res.unlinkedList.map(u => `
                            <div style="display: flex; justify-content: space-between; align-items: center; padding: 7px 10px; border-bottom: 1px solid var(--border-subtle); font-size: 12.5px;">
                              <div>
                                <strong>${this.escapeHtml(u.name)}</strong>
                                ${u.department ? `<span style="color: var(--text-muted); font-size: 11.5px;"> (${this.escapeHtml(u.department)})</span>` : ''}
                              </div>
                              <span class="badge badge-warning" style="font-size: 11px;">${u.roundsCount} รอบ</span>
                            </div>
                          `).join('')}
                        </div>
                      </div>
                    ` : ''}
                  `}
                </div>
              ` : ''}
            </div>
          </div>
        </div>
      `;
    }

    // Modal: เข้าสู่ระบบ (BRU SSO สำหรับอาจารย์/บุคลากร + สลับเข้าหน้าแอดมิน)
    if (this.activeModal.type === 'modal-login') {
      return renderLoginModal(appState, this);
    }

    // Modal: ดึงบุคลากรเข้าโครงการสอบ (จากฐานข้อมูลมหาวิทยาลัย 854 คน / BRU SSO)
    if (this.activeModal.type === 'modal-pull-staff') {
      return renderPullStaffModal(appState, this);
    }

    // Modal: แก้ไข/เพิ่ม ผู้เข้าสอบ
    if (this.activeModal.type === 'modal-master-examinees') {
      return renderExamineeModal(this.activeModal.data, appState, this);
    }

    // Modal: แก้ไข/เพิ่ม ข้อมูลบุคลากรกลาง (Master Staff Directory — ตามแบบภาพที่ 2 สีอิงระบบ BRU)
    if (this.activeModal.type === 'modal-master-staff') {
      const p = this.activeModal.data || {};
      const isEdit = Boolean(p.id);
      const fullName = `${p.academicTitle ? p.academicTitle + ' ' : ''}${p.firstName || ''} ${p.lastName || ''}`.trim();

      const orgMainList = (typeof ORG_MAIN_UNITS !== 'undefined' && Array.isArray(ORG_MAIN_UNITS) && ORG_MAIN_UNITS.length > 0)
        ? ORG_MAIN_UNITS
        : ((appState.orgUnits && appState.orgUnits.mainUnits) ? appState.orgUnits.mainUnits : []);
      const allUnitsSet = new Set(orgMainList);
      (appState.masterStaff || []).forEach(x => { if (x.unit) allUnitsSet.add(x.unit); if (x.department) allUnitsSet.add(x.department); });
      (appState.proctors || []).forEach(x => { if (x.unit) allUnitsSet.add(x.unit); if (x.department) allUnitsSet.add(x.department); });
      const unitOptions = Array.from(allUnitsSet).filter(Boolean).sort((a, b) => a.localeCompare(b, 'th'));

      const orgSubList = (typeof ORG_SUB_UNITS !== 'undefined' && Array.isArray(ORG_SUB_UNITS) && ORG_SUB_UNITS.length > 0)
        ? ORG_SUB_UNITS
        : ((appState.orgUnits && appState.orgUnits.subUnits) ? appState.orgUnits.subUnits : []);
      const allSubUnitsSet = new Set(orgSubList);
      (appState.masterStaff || []).forEach(x => { if (x.subUnit) allSubUnitsSet.add(x.subUnit); });
      (appState.proctors || []).forEach(x => { if (x.subUnit) allSubUnitsSet.add(x.subUnit); });
      const subUnitOptions = Array.from(allSubUnitsSet).filter(Boolean).sort((a, b) => a.localeCompare(b, 'th'));

      const currentUnit = p.unit || p.department || 'มหาวิทยาลัยราชภัฏบุรีรัมย์';
      const currentSubUnit = p.subUnit || '';
      const isCustomSubUnit = Boolean(this.staffModalCustomSubUnit);
      const isActive = p.isActive !== false;
      const currentPhone = (p.phone && p.phone !== '081-000-0000') ? p.phone : '';

      return `
        <div class="modal-overlay">
          <div class="modal-content teacher-settings-modal-content" style="max-width: 640px; width: 95vw; border-radius: 14px; overflow: hidden;">
            <div class="modal-header" style="padding: 18px 24px; border-bottom: 1px solid var(--border-subtle, #E3E0EB); background: #FFFFFF;">
              <div class="card-title" style="display: flex; align-items: center; gap: 10px; font-size: 18px; font-weight: 700; color: var(--text-main, #1E1B4B);">
                <span style="display: inline-flex; color: var(--brand-purple, #3B1F54);">${icon(isEdit ? 'edit' : 'plus', 19)}</span>
                <span>${isEdit ? 'แก้ไขข้อมูลบุคลากร' : 'เพิ่มข้อมูลบุคลากร'}</span>
              </div>
              <button type="button" id="btn-close-modal" aria-label="ปิด" style="width: 34px; height: 34px; border-radius: 8px; border: 1.5px solid var(--brand-purple, #3B1F54); background: var(--primary-50, #F5F2F9); color: var(--brand-purple, #3B1F54); display: inline-flex; align-items: center; justify-content: center; cursor: pointer;">
                ${icon('close', 16)}
              </button>
            </div>
            <form id="form-master-staff">
              <input type="hidden" name="originalId" value="${this.escapeHtml(p.id || '')}">
              <div class="modal-body" style="padding: 20px 24px; gap: 16px; background: #FFFFFF;">
                <!-- แถว 1: รหัสพนักงาน / ชื่อผู้ใช้งาน SSO + เลขประจำตัวประชาชน (13 หลัก) -->
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px;">
                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13.5px; color: var(--text-main); margin-bottom: 6px;">
                      รหัสพนักงาน / ชื่อผู้ใช้งาน SSO <span style="color: #dc2626;">*</span>
                    </label>
                    <input type="text" class="form-input" name="id" value="${this.escapeHtml(p.id || '')}" required placeholder="เช่น 5400057" style="border-radius: 8px; padding: 9px 12px; font-size: 14px;">
                  </div>
                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13.5px; color: var(--text-main); margin-bottom: 6px;">
                      เลขประจำตัวประชาชน (13 หลัก)
                    </label>
                    <input type="text" class="form-input" name="nationalId" maxlength="13" value="${this.escapeHtml(p.nationalId || '')}" placeholder="ระบุ 13 หลัก (ถ้ามี)" style="border-radius: 8px; padding: 9px 12px; font-size: 14px;">
                  </div>
                </div>

                <!-- แถว 2: ชื่อ - นามสกุล (พร้อมคำนำหน้า) + ตำแหน่งงาน / ตำแหน่งวิชาการ -->
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px;">
                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13.5px; color: var(--text-main); margin-bottom: 6px;">
                      ชื่อ - นามสกุล (พร้อมคำนำหน้า) <span style="color: #dc2626;">*</span>
                    </label>
                    <input type="text" class="form-input" name="fullName" value="${this.escapeHtml(fullName)}" required placeholder="เช่น ผศ.ดร. สมชาย ใจดี" style="border-radius: 8px; padding: 9px 12px; font-size: 14px;">
                  </div>
                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13.5px; color: var(--text-main); margin-bottom: 6px;">
                      ตำแหน่งงาน / ตำแหน่งวิชาการ
                    </label>
                    <input type="text" class="form-input" name="position" value="${this.escapeHtml(p.position || (p.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่'))}" placeholder="เช่น อาจารย์, ครู, นักวิชาการศึกษา" style="border-radius: 8px; padding: 9px 12px; font-size: 14px;">
                  </div>
                </div>

                <!-- แถว 3: หน่วยงานหลัก (คณะ / สำนัก) + หน่วยงานย่อย (สาขาวิชา / งาน) -->
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px;">
                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13.5px; color: var(--text-main); margin-bottom: 6px;">
                      หน่วยงานหลัก (คณะ / สำนัก) <span style="color: #dc2626;">*</span>
                    </label>
                    <select class="form-select" name="unit" required style="border-radius: 8px; padding: 9px 12px; font-size: 14px;">
                      <option value="">-- เลือกหน่วยงานหลัก --</option>
                      ${unitOptions.map(u => `
                        <option value="${this.escapeHtml(u)}" ${currentUnit === u ? 'selected' : ''}>${this.escapeHtml(u)}</option>
                      `).join('')}
                      ${(currentUnit && !unitOptions.includes(currentUnit)) ? `<option value="${this.escapeHtml(currentUnit)}" selected>${this.escapeHtml(currentUnit)}</option>` : ''}
                    </select>
                  </div>
                  <div class="form-group" style="margin: 0;">
                    <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px;">
                      <label class="form-label" style="font-weight: 700; font-size: 13.5px; color: var(--text-main); margin: 0;">
                        หน่วยงานย่อย (สาขาวิชา / งาน)
                      </label>
                      <button type="button" id="btn-toggle-custom-subunit" style="background: transparent; border: none; color: var(--brand-purple, #3B1F54); font-size: 12.5px; font-weight: 600; cursor: pointer; padding: 0; text-decoration: underline;">
                        ${isCustomSubUnit ? 'เลือกจากรายการ' : 'พิมพ์ระบุเอง'}
                      </button>
                    </div>
                    ${isCustomSubUnit ? `
                      <input type="text" class="form-input" name="subUnit" id="input-staff-subunit-custom" value="${this.escapeHtml(currentSubUnit)}" placeholder="พิมพ์ชื่อสาขาวิชา / หน่วยงานย่อย" style="border-radius: 8px; padding: 9px 12px; font-size: 14px;">
                    ` : `
                      <select class="form-select" name="subUnit" id="select-staff-subunit" style="border-radius: 8px; padding: 9px 12px; font-size: 14px;">
                        <option value="">-- ไม่ระบุ / เลือกหน่วยงานย่อย --</option>
                        ${subUnitOptions.map(su => `
                          <option value="${this.escapeHtml(su)}" ${currentSubUnit === su ? 'selected' : ''}>${this.escapeHtml(su)}</option>
                        `).join('')}
                        ${(currentSubUnit && !subUnitOptions.includes(currentSubUnit)) ? `<option value="${this.escapeHtml(currentSubUnit)}" selected>${this.escapeHtml(currentSubUnit)}</option>` : ''}
                      </select>
                    `}
                  </div>
                </div>

                <!-- แถว 4: เบอร์โทรศัพท์มือถือ + อีเมล -->
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px;">
                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13.5px; color: var(--text-main); margin-bottom: 6px;">
                      เบอร์โทรศัพท์มือถือ
                    </label>
                    <input type="text" class="form-input" id="input-modal-staff-phone" name="phone" value="${this.escapeHtml(currentPhone)}" placeholder="เช่น 0812345678" style="border-radius: 8px; padding: 9px 12px; font-size: 14px;">
                    <span id="staff-phone-validation-error" style="color: #dc2626; font-size: 11px; display: none; margin-top: 3px;">รูปแบบเบอร์โทรไม่ถูกต้อง (ต้องเป็นเลข 9-10 หลัก)</span>
                  </div>
                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13.5px; color: var(--text-main); margin-bottom: 6px;">
                      อีเมล
                    </label>
                    <input type="email" class="form-input" name="email" value="${this.escapeHtml(p.email || '')}" placeholder="เช่น user@bru.ac.th" style="border-radius: 8px; padding: 9px 12px; font-size: 14px;">
                  </div>
                </div>

                <!-- แถว 5: สิทธิ์การใช้งาน + บทบาท (อาจารย์ / เจ้าหน้าที่) -->
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start;">
                  <div class="form-group" style="margin: 0;">
                    <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px;">
                      <label class="form-label" style="font-weight: 700; font-size: 13.5px; color: var(--text-main); margin: 0;">
                        สิทธิ์การใช้งาน
                      </label>
                      ${appState.canManageAdminRoles() ? `
                        <button type="button" id="btn-staff-modal-admin-roles" style="background: transparent; border: none; color: var(--brand-purple, #3B1F54); font-size: 12.5px; font-weight: 600; cursor: pointer; padding: 0;">
                          กำหนดสิทธิ์รายด้าน &rarr;
                        </button>
                      ` : ''}
                    </div>
                    ${appState.canManageAdminRoles() ? `
                      <select class="form-select" name="systemRole" style="border-radius: 8px; padding: 9px 12px; font-size: 14px;" ${appState.isHeadAdminId(p.id) ? 'disabled' : ''}>
                        <option value="proctor" ${p.systemRole !== 'admin' && p.systemRole !== 'head_admin' ? 'selected' : ''}>ผู้คุมสอบ (PROCTOR)</option>
                        <option value="admin" ${p.systemRole === 'admin' ? 'selected' : ''}>ผู้ดูแลระบบ (ADMIN)</option>
                        <option value="head_admin" ${(p.systemRole === 'head_admin' || appState.isHeadAdminId(p.id)) ? 'selected' : ''}>หัวหน้าผู้ดูแลระบบ (HEAD ADMIN)</option>
                      </select>
                      ${appState.isHeadAdminId(p.id) ? `<input type="hidden" name="systemRole" value="head_admin">` : ''}
                    ` : `
                      <div style="border: 1px solid var(--border-subtle, #E3E0EB); border-radius: 8px; padding: 8px 12px; font-size: 13.5px; background: var(--bg-surface-elevated, #F8FAFC); color: var(--text-main); font-weight: 600;">
                        ${(p.systemRole === 'head_admin' || appState.isHeadAdminId(p.id)) ? 'หัวหน้าผู้ดูแลระบบ (HEAD ADMIN)' : (p.systemRole === 'admin' ? 'ผู้ดูแลระบบ (ADMIN)' : 'ผู้คุมสอบ (PROCTOR)')}
                        <div style="font-size: 11px; color: var(--text-muted); font-weight: 400; margin-top: 2px;">* เฉพาะ Head Admin เท่านั้นที่ปรับสิทธิ์ได้</div>
                      </div>
                      <input type="hidden" name="systemRole" value="${appState.isHeadAdminId(p.id) ? 'head_admin' : (p.systemRole || 'proctor')}">
                    `}
                  </div>
                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13.5px; color: var(--text-main); margin-bottom: 6px;">
                      บทบาทบุคลากร
                    </label>
                    <select class="form-select" name="proctorType" style="border-radius: 8px; padding: 9px 12px; font-size: 14px;">
                      <option value="faculty" ${p.proctorType === 'faculty' ? 'selected' : ''}>อาจารย์ (หัวหน้าห้องได้)</option>
                      <option value="staff" ${p.proctorType !== 'faculty' ? 'selected' : ''}>เจ้าหน้าที่ (สายสนับสนุน)</option>
                    </select>
                  </div>
                </div>

                <!-- แถว 6: สถานะความพร้อมปฏิบัติหน้าที่ (Toggle Switch) -->
                <div style="display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--primary-50, #F5F2F9); border: 1px solid var(--primary-200, #D5C7E6); border-radius: 10px;">
                  <span style="font-weight: 700; font-size: 13.5px; color: var(--text-main);">สถานะความพร้อมปฏิบัติหน้าที่</span>
                  <label style="display: inline-flex; align-items: center; gap: 10px; cursor: pointer; margin: 0;">
                    <input type="checkbox" id="chk-staff-modal-active" name="isActive" ${isActive ? 'checked' : ''} style="position: absolute; opacity: 0; width: 0; height: 0;">
                    <span id="staff-active-switch-track" style="position: relative; width: 44px; height: 24px; border-radius: 999px; transition: background 0.2s ease; background: ${isActive ? 'var(--brand-purple, #3B1F54)' : '#CBD5E1'}; display: inline-block;">
                      <span id="staff-active-switch-knob" style="position: absolute; top: 3px; left: ${isActive ? '23px' : '3px'}; width: 18px; height: 18px; border-radius: 50%; background: #FFFFFF; box-shadow: 0 1px 3px rgba(0,0,0,0.2); transition: left 0.2s ease;"></span>
                    </span>
                    <span id="staff-active-switch-label" style="font-weight: 700; font-size: 13.5px; color: ${isActive ? 'var(--brand-purple, #3B1F54)' : '#64748B'};">
                      ${isActive ? 'เปิดใช้งาน (พร้อมคุมสอบ)' : 'ปิดใช้งาน'}
                    </span>
                  </label>
                </div>
              </div>

              <div class="modal-footer" style="padding: 14px 24px; border-top: 1px solid var(--border-subtle, #E3E0EB); background: #FFFFFF; display: flex; justify-content: flex-end; gap: 10px;">
                <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-modal" style="padding: 8px 20px; border-radius: 8px; font-weight: 600; font-size: 14px;">ยกเลิก</button>
                <button type="submit" class="btn btn-primary btn-sm" style="background: var(--brand-purple, #3B1F54); color: #FFFFFF; border: none; padding: 8px 24px; border-radius: 8px; font-weight: 700; font-size: 14px; box-shadow: 0 2px 6px rgba(59, 31, 84, 0.25);">บันทึกข้อมูล</button>
              </div>
            </form>
          </div>
        </div>
      `;
    }

    // Modal: แก้ไข/เพิ่ม ผู้คุมสอบ
    if (this.activeModal.type === 'modal-master-proctors') {
      const p = this.activeModal.data || {};
      const isEdit = Boolean(p.id);
      const uniqueDates = Array.from(new Set((appState.sessions || []).map(s => s.date).filter(Boolean)));
      const examDateList = uniqueDates.length > 0 ? uniqueDates : ['2026-03-27', '2026-03-28', '2026-03-29'];

      if (isEdit) {
        const fullName = `${p.academicTitle ? `${p.academicTitle} ` : ''}${p.firstName || ''} ${p.lastName || ''}`.trim();
        const unitDisplay = [p.unit || p.department || '', p.subUnit ? `(${p.subUnit})` : ''].filter(Boolean).join(' ');
        return `
          <div class="modal-overlay">
            <div class="modal-content" style="max-width: 600px; width: 95vw;">
              <div class="modal-header">
                <div class="card-title">${icon('edit', 14)} แก้ไขกลุ่มและโควต้าผู้คุมสอบ (${this.escapeHtml(p.id)})</div>
                <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
              </div>
              <form id="form-master-proctor">
                <input type="hidden" name="id" value="${this.escapeHtml(p.id || '')}">
                <input type="hidden" name="quotaOnly" value="1">
                <div class="modal-body" style="gap: 14px;">
                  <!-- สรุปข้อมูลบุคลากรแบบอ่านอย่างเดียว (แก้ไขข้อมูลส่วนตัวได้ที่หน้าข้อมูลบุคลากร) -->
                  <div style="background: var(--bg-surface-elevated, #f8fafc); border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 10px 14px; display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
                    <div>
                      <div style="font-size: 14.5px; font-weight: 800; color: var(--text-main);">${this.escapeHtml(fullName || p.id)}</div>
                      <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
                        <span class="role-tag ${p.proctorType === 'faculty' ? 'teacher' : 'proctor'}" style="font-size: 10.5px; padding: 1px 6px;">${p.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่'}</span>
                        ${unitDisplay ? ` • ${this.escapeHtml(unitDisplay)}` : ''}
                      </div>
                    </div>
                    <span style="font-size: 11px; color: var(--text-muted);">แก้ไขข้อมูลส่วนตัวได้ที่หน้าข้อมูลบุคลากร</span>
                  </div>

                  <!-- แถว 1: กลุ่มบุคลากร (Core / Reserve), ระดับหน้าที่, สถานะการใช้งาน -->
                  <div style="display: grid; grid-template-columns: 1.2fr 1fr 1fr; gap: 10px;">
                    <div class="form-group">
                      <label class="form-label">กลุ่มบุคลากร (Pool)</label>
                      <select class="form-select" name="pool">
                        <option value="core" ${p.pool !== 'reserve' ? 'selected' : ''}>กลุ่มหลัก (Core Pool)</option>
                        <option value="reserve" ${p.pool === 'reserve' ? 'selected' : ''}>กลุ่มสำรอง (Reserve Pool)</option>
                      </select>
                    </div>
                    <div class="form-group">
                      <label class="form-label">ระดับหน้าที่</label>
                      <select class="form-select" name="level">
                        <option value="chief" ${p.level === 'chief' ? 'selected' : ''}>หัวหน้าห้องได้</option>
                        <option value="assistant" ${p.level !== 'chief' ? 'selected' : ''}>ผู้ช่วยผู้คุม</option>
                      </select>
                    </div>
                    <div class="form-group">
                      <label class="form-label">สถานะการใช้งาน</label>
                      <select class="form-select" name="isActive">
                        <option value="1" ${p.isActive !== false ? 'selected' : ''}>เปิดใช้งาน</option>
                        <option value="0" ${p.isActive === false ? 'selected' : ''}>ปิดใช้งาน</option>
                      </select>
                    </div>
                  </div>

                  <!-- แถว 2: รูปแบบกะที่ต้องการ -->
                  <div class="form-group">
                    <label class="form-label">รูปแบบกะที่ต้องการ</label>
                    <select class="form-select" name="sessionPattern">
                      <option value="" ${(!p.sessionPattern || p.sessionPattern === '') ? 'selected' : ''}>- แบบไม่ระบุ</option>
                      <option value="FULL_DAY_PAIRED" ${p.sessionPattern === 'FULL_DAY_PAIRED' ? 'selected' : ''}>เช้า + บ่าย คู่กัน</option>
                      <option value="SINGLE_PER_DAY" ${p.sessionPattern === 'SINGLE_PER_DAY' ? 'selected' : ''}>ขอคุมวันละ 1 รอบเท่านั้น</option>
                      <option value="ANY" ${p.sessionPattern === 'ANY' ? 'selected' : ''}>ยืดหยุ่น รอบใดก็ได้</option>
                    </select>
                  </div>

                  <!-- แถว 3: วันที่สะดวกปฏิบัติหน้าที่ -->
                  <div style="background: var(--bg-surface-elevated, #f8fafc); border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 10px 12px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; flex-wrap: wrap; gap: 4px;">
                      <label class="form-label" style="font-weight: 600; margin: 0; font-size: 13px;">วันที่สะดวกปฏิบัติหน้าที่:</label>
                      <span style="font-size: 11px; color: var(--text-muted);">* สำหรับผู้ที่ขอคุมวันเดียว ให้เลือกเฉพาะวันนั้น</span>
                    </div>
                    <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                      ${examDateList.map(d => `
                        <label style="display: inline-flex; align-items: center; gap: 6px; cursor: pointer; font-size: 13px; background: var(--bg-surface); padding: 4px 10px; border-radius: 6px; border: 1px solid var(--border-subtle);">
                          <input type="checkbox" name="availableDates" value="${d}" ${(!p.availableDates || p.availableDates.length === 0 || p.availableDates.includes(d)) ? 'checked' : ''}>
                          <span>${formatThaiDate(d)}</span>
                        </label>
                      `).join('')}
                    </div>
                  </div>

                  <!-- แถว 4: โควต้า และ ชั่วโมงสูงสุด -->
                  <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; border-top: 1px solid var(--border-subtle); padding-top: 10px;">
                    <div class="form-group">
                      <label class="form-label">โควต้า/วัน (รอบ)</label>
                      <input type="number" class="form-input" name="dailyQuota" min="1" max="5" value="${p.dailyQuota ?? 2}" required>
                    </div>
                    <div class="form-group">
                      <label class="form-label">โควต้าโครงการ (รอบ)</label>
                      <select class="form-select" name="projectQuota" required>
                        ${[1, 2, 3, 4, 5, 6].map(q => `
                          <option value="${q}" ${p.projectQuota === q ? 'selected' : ''}>${q} รอบ ${q === 6 ? '(เต็ม 3 วัน)' : ''}</option>
                        `).join('')}
                        <option value="0" ${p.projectQuota === 0 ? 'selected' : ''}>0 รอบ (งดรับงาน)</option>
                      </select>
                    </div>
                    <div class="form-group">
                      <label class="form-label">ชั่วโมงสูงสุด</label>
                      <input type="number" class="form-input" name="maxHours" min="1" max="50" step="0.5" value="${p.maxHours ?? 18}" required>
                    </div>
                  </div>
                </div>
                <div class="modal-footer">
                  <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-modal">ยกเลิก</button>
                  <button type="submit" class="btn btn-primary btn-sm">บันทึกกลุ่มและโควต้า</button>
                </div>
              </form>
            </div>
          </div>
        `;
      }

      const orgMainList = (typeof ORG_MAIN_UNITS !== 'undefined' && Array.isArray(ORG_MAIN_UNITS) && ORG_MAIN_UNITS.length > 0)
        ? ORG_MAIN_UNITS
        : ((appState.orgUnits && appState.orgUnits.mainUnits) ? appState.orgUnits.mainUnits : []);
      const allUnitsSet = new Set(orgMainList);
      appState.proctors.forEach(x => { if (x.unit) allUnitsSet.add(x.unit); if (x.department) allUnitsSet.add(x.department); });
      const unitOptions = Array.from(allUnitsSet).filter(Boolean).sort((a, b) => a.localeCompare(b, 'th')).map(u => ({ value: u, label: u }));

      const orgSubList = (typeof ORG_SUB_UNITS !== 'undefined' && Array.isArray(ORG_SUB_UNITS) && ORG_SUB_UNITS.length > 0)
        ? ORG_SUB_UNITS
        : ((appState.orgUnits && appState.orgUnits.subUnits) ? appState.orgUnits.subUnits : []);
      const allSubUnitsSet = new Set(orgSubList);
      appState.proctors.forEach(x => { if (x.subUnit) allSubUnitsSet.add(x.subUnit); });
      const subUnitOptions = Array.from(allSubUnitsSet).filter(Boolean).sort((a, b) => a.localeCompare(b, 'th')).map(su => ({ value: su, label: su }));

      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 680px; width: 95vw;">
            <div class="modal-header">
              <div class="card-title">${isEdit ? `${icon('edit', 14)} แก้ไขข้อมูลบุคลากร (${p.id})` : `${icon('plus', 14)} เพิ่มบุคลากรใหม่`}</div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
            </div>
            <form id="form-master-proctor">
              <input type="hidden" name="id" value="${p.id || ''}">
              <div class="modal-body" style="gap: 12px;">
                <!-- แถว 1: คำนำหน้า, ชื่อ, นามสกุล (3 คอลัมน์) -->
                <div style="display: grid; grid-template-columns: 1.1fr 1.5fr 1.5fr; gap: 10px;">
                  <div class="form-group">
                    <label class="form-label">คำนำหน้า</label>
                    <input type="text" class="form-input" name="academicTitle" value="${p.academicTitle || ''}" placeholder="เช่น ผศ.ดร. หรือ อาจารย์">
                  </div>
                  <div class="form-group">
                    <label class="form-label">ชื่อ <span style="color:var(--danger-500);">*</span></label>
                    <input type="text" class="form-input" name="firstName" value="${p.firstName || ''}" required placeholder="เช่น สมชาย">
                  </div>
                  <div class="form-group">
                    <label class="form-label">นามสกุล <span style="color:var(--danger-500);">*</span></label>
                    <input type="text" class="form-input" name="lastName" value="${p.lastName || ''}" required placeholder="เช่น สุขใจ">
                  </div>
                </div>

                <!-- แถว 2: ตำแหน่ง, ประเภทบุคลากร, ระดับหน้าที่ -->
                <div style="display: grid; grid-template-columns: 1.2fr 1fr 1fr; gap: 10px;">
                  <div class="form-group">
                    <label class="form-label">ตำแหน่ง</label>
                    <input type="text" class="form-input" name="position" value="${p.position || (p.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่')}" placeholder="เช่น อาจารย์, ครู, นักวิชาการศึกษา">
                  </div>
                  <div class="form-group">
                    <label class="form-label">ประเภทบุคลากร</label>
                    <select class="form-select" name="proctorType">
                      <option value="faculty" ${p.proctorType === 'faculty' ? 'selected' : ''}>อาจารย์</option>
                      <option value="staff" ${p.proctorType === 'staff' ? 'selected' : ''}>เจ้าหน้าที่</option>
                    </select>
                  </div>
                  <div class="form-group">
                    <label class="form-label">ระดับหน้าที่</label>
                    <select class="form-select" name="level">
                      <option value="chief" ${p.level === 'chief' ? 'selected' : ''}>หัวหน้าห้องได้</option>
                      <option value="assistant" ${p.level === 'assistant' ? 'selected' : ''}>ผู้ช่วยผู้คุม</option>
                    </select>
                  </div>
                </div>

                <!-- แถว 3: คณะ/สำนัก และ สาขาวิชา/หน่วยงานย่อย (เลือกแบบมาตรฐานจาก org-units) -->
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                  <div class="form-group">
                    <label class="form-label">คณะ / สำนัก (หน่วยงานหลัก)</label>
                    <select class="form-select" name="unit" id="modal-select-proctor-unit">
                      <option value="">-- เลือกคณะ / สำนัก --</option>
                      ${unitOptions.map(opt => `
                        <option value="${this.escapeHtml(opt.value)}" ${(p.unit === opt.value || p.department === opt.value) ? 'selected' : ''}>${this.escapeHtml(opt.label)}</option>
                      `).join('')}
                      ${((p.unit || p.department) && !unitOptions.some(o => o.value === (p.unit || p.department))) ? `<option value="${this.escapeHtml(p.unit || p.department)}" selected>${this.escapeHtml(p.unit || p.department)} (เดิม)</option>` : ''}
                    </select>
                  </div>
                  <div class="form-group">
                    <label class="form-label">สาขาวิชา / หน่วยงานย่อย</label>
                    <select class="form-select" name="subUnit" id="modal-select-proctor-subunit">
                      <option value="">-- เลือกสาขาวิชา / หน่วยงานย่อย --</option>
                      ${subUnitOptions.map(opt => `
                        <option value="${this.escapeHtml(opt.value)}" ${p.subUnit === opt.value ? 'selected' : ''}>${this.escapeHtml(opt.label)}</option>
                      `).join('')}
                      ${(p.subUnit && !subUnitOptions.some(o => o.value === p.subUnit)) ? `<option value="${this.escapeHtml(p.subUnit)}" selected>${this.escapeHtml(p.subUnit)} (เดิม)</option>` : ''}
                    </select>
                  </div>
                </div>

                <!-- แถว 4: เบอร์โทรศัพท์ และ อีเมล -->
                <div style="display: grid; grid-template-columns: 1fr 1.3fr; gap: 10px;">
                  <div class="form-group">
                    <label class="form-label">เบอร์โทรศัพท์ <span style="font-size:11px; color:var(--text-muted);">(9-10 หลัก)</span></label>
                    <input type="text" class="form-input" id="input-modal-proctor-phone" name="phone" value="${p.phone || ''}" placeholder="เช่น 081-234-5678">
                    <span id="phone-validation-error" style="color: #dc2626; font-size: 11px; display: none;">รูปแบบเบอร์โทรไม่ถูกต้อง (ต้องเป็นเลข 9-10 หลัก)</span>
                  </div>
                  <div class="form-group">
                    <label class="form-label">อีเมล</label>
                    <input type="email" class="form-input" name="email" value="${p.email || ''}" placeholder="example@bru.ac.th">
                  </div>
                </div>

                <!-- แถว 5: สิทธิ์ในระบบ, สถานะเปิด/ปิด, รูปแบบกะ -->
                <div style="display: grid; grid-template-columns: 1fr 1fr 1.2fr; gap: 10px;">
                  <div class="form-group">
                    <label class="form-label">สิทธิ์ในระบบ</label>
                    ${appState.canManageAdminRoles() ? `
                      <select class="form-select" name="systemRole" ${appState.isHeadAdminId(p.id) ? 'disabled' : ''}>
                        <option value="proctor" ${p.systemRole !== 'admin' && p.systemRole !== 'head_admin' ? 'selected' : ''}>ผู้คุมสอบ</option>
                        <option value="admin" ${p.systemRole === 'admin' ? 'selected' : ''}>ผู้ดูแลระบบ (Admin)</option>
                        <option value="head_admin" ${(p.systemRole === 'head_admin' || appState.isHeadAdminId(p.id)) ? 'selected' : ''}>หัวหน้าผู้ดูแลระบบ (Head Admin)</option>
                      </select>
                      ${appState.isHeadAdminId(p.id) ? `<input type="hidden" name="systemRole" value="head_admin">` : ''}
                    ` : `
                      <div style="border: 1px solid var(--border-subtle, #E3E0EB); border-radius: 6px; padding: 7px 10px; font-size: 13px; background: var(--bg-surface-elevated, #F8FAFC); font-weight: 600;">
                        ${(p.systemRole === 'head_admin' || appState.isHeadAdminId(p.id)) ? 'Head Admin' : (p.systemRole === 'admin' ? 'ผู้ดูแลระบบ (Admin)' : 'ผู้คุมสอบ')}
                      </div>
                      <input type="hidden" name="systemRole" value="${appState.isHeadAdminId(p.id) ? 'head_admin' : (p.systemRole || 'proctor')}">
                    `}
                  </div>
                  <div class="form-group">
                    <label class="form-label">สถานะการใช้งาน</label>
                    <select class="form-select" name="isActive">
                      <option value="1" ${p.isActive !== false ? 'selected' : ''}>เปิดใช้งาน</option>
                      <option value="0" ${p.isActive === false ? 'selected' : ''}>ปิดใช้งาน</option>
                    </select>
                  </div>
                  <div class="form-group">
                    <label class="form-label">รูปแบบกะที่ต้องการ</label>
                    <select class="form-select" name="sessionPattern">
                      <option value="" ${(!p.sessionPattern || p.sessionPattern === '') ? 'selected' : ''}>- แบบไม่ระบุ</option>
                      <option value="FULL_DAY_PAIRED" ${p.sessionPattern === 'FULL_DAY_PAIRED' ? 'selected' : ''}>เช้า + บ่าย คู่กัน</option>
                      <option value="SINGLE_PER_DAY" ${p.sessionPattern === 'SINGLE_PER_DAY' ? 'selected' : ''}>ขอคุมวันละ 1 รอบเท่านั้น</option>
                      <option value="ANY" ${p.sessionPattern === 'ANY' ? 'selected' : ''}>ยืดหยุ่น รอบใดก็ได้</option>
                    </select>
                  </div>
                </div>

                <!-- แถว 6: วันที่สะดวกปฏิบัติหน้าที่ -->
                <div style="background: var(--bg-surface-elevated, #f8fafc); border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 8px 12px;">
                  <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; flex-wrap: wrap; gap: 4px;">
                    <label class="form-label" style="font-weight: 600; margin: 0; font-size: 13px;">วันที่สะดวกปฏิบัติหน้าที่:</label>
                    <span style="font-size: 11px; color: var(--text-muted);">* สำหรับผู้ที่ขอคุมวันเดียว ให้เลือกเฉพาะวันนั้น ระบบจะล็อกไม่ให้จัดวันอื่น</span>
                  </div>
                  <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                    <label style="display: inline-flex; align-items: center; gap: 6px; cursor: pointer; font-size: 13px; background: var(--bg-surface); padding: 4px 10px; border-radius: 6px; border: 1px solid var(--border-subtle);">
                      <input type="checkbox" name="availableDates" value="2026-03-27" ${(!p.availableDates || p.availableDates.length === 0 || p.availableDates.includes('2026-03-27')) ? 'checked' : ''}>
                      <span>ศุกร์ 27 มี.ค. 2569</span>
                    </label>
                    <label style="display: inline-flex; align-items: center; gap: 6px; cursor: pointer; font-size: 13px; background: var(--bg-surface); padding: 4px 10px; border-radius: 6px; border: 1px solid var(--border-subtle);">
                      <input type="checkbox" name="availableDates" value="2026-03-28" ${(!p.availableDates || p.availableDates.length === 0 || p.availableDates.includes('2026-03-28')) ? 'checked' : ''}>
                      <span>เสาร์ 28 มี.ค. 2569</span>
                    </label>
                    <label style="display: inline-flex; align-items: center; gap: 6px; cursor: pointer; font-size: 13px; background: var(--bg-surface); padding: 4px 10px; border-radius: 6px; border: 1px solid var(--border-subtle);">
                      <input type="checkbox" name="availableDates" value="2026-03-29" ${(!p.availableDates || p.availableDates.length === 0 || p.availableDates.includes('2026-03-29')) ? 'checked' : ''}>
                      <span>อาทิตย์ 29 มี.ค. 2569</span>
                    </label>
                  </div>
                </div>

                <!-- แถว 7: โควต้า และ ชั่วโมงสูงสุด -->
                <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; border-top: 1px solid var(--border-subtle); padding-top: 10px;">
                  <div class="form-group">
                    <label class="form-label">โควต้า/วัน (รอบ)</label>
                    <input type="number" class="form-input" name="dailyQuota" min="1" max="5" value="${p.dailyQuota ?? 2}" required>
                  </div>
                  <div class="form-group">
                    <label class="form-label">โควต้าโครงการ (รอบ)</label>
                    <select class="form-select" name="projectQuota" required>
                      ${[1, 2, 3, 4, 5, 6].map(q => `
                        <option value="${q}" ${p.projectQuota === q ? 'selected' : ''}>${q} รอบ ${q === 6 ? '(เต็ม 3 วัน)' : ''}</option>
                      `).join('')}
                      <option value="0" ${p.projectQuota === 0 ? 'selected' : ''}>0 รอบ (งดรับงาน)</option>
                    </select>
                  </div>
                  <div class="form-group">
                    <label class="form-label">ชั่วโมงสูงสุด</label>
                    <input type="number" class="form-input" name="maxHours" min="1" max="50" step="0.5" value="${p.maxHours ?? 18}" required>
                  </div>
                </div>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-modal">ยกเลิก</button>
                <button type="submit" class="btn btn-primary btn-sm">บันทึกข้อมูลบุคลากร</button>
              </div>
            </form>
          </div>
        </div>
      `;
    }

    // Modal: ตั้งค่าสิทธิ์ผู้ดูแลระบบ (เฉพาะ Head Admin เท่านั้น)
    if (this.activeModal.type === 'modal-admin-roles') {
      if (!appState.canManageAdminRoles()) {
        this.activeModal = null;
        return '';
      }
      const staffMap = new Map();
      (appState.masterStaff || []).forEach(s => staffMap.set(String(s.id), s));
      (appState.proctors || []).forEach(p => {
        const key = String(p.id);
        if (!staffMap.has(key)) staffMap.set(key, p);
      });
      const roleRank = (p) => {
        if (p.systemRole === 'head_admin' || appState.isHeadAdminId(p.id)) return 0;
        if (p.systemRole === 'admin') return 1;
        return 2;
      };
      const allPersonnel = Array.from(staffMap.values()).sort((a, b) => {
        const ra = roleRank(a);
        const rb = roleRank(b);
        if (ra !== rb) return ra - rb;
        return String(a.id || '').localeCompare(String(b.id || ''));
      });
      const headAdminCount = allPersonnel.filter(p => p.systemRole === 'head_admin' || appState.isHeadAdminId(p.id)).length;
      const adminCount = allPersonnel.filter(p => p.systemRole === 'admin').length;

      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 660px; width: 95vw;">
            <div class="modal-header">
              <div class="card-title">${icon('shield', 15)} ตั้งค่าสิทธิ์ผู้ดูแลระบบ (เฉพาะ Head Admin)</div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
            </div>
            <div class="modal-body" style="gap: 14px;">
              <div style="background: rgba(59, 31, 84, 0.05); border: 1px solid rgba(59, 31, 84, 0.15); border-radius: 6px; padding: 10px 14px; font-size: 13px; line-height: 1.5;">
                <div style="font-weight: 700; color: var(--brand-purple, #3B1F54); margin-bottom: 2px;">
                  Head Admin: ${headAdminCount} บัญชี • Admin ทั่วไป: ${adminCount} บัญชี (บุคลากรทั้งหมด ${allPersonnel.length} คน)
                </div>
                <div style="color: var(--text-muted); font-size: 12px;">
                  * เฉพาะ Head Admin เท่านั้นที่แต่งตั้งหรือถอดถอนสิทธิ์ Admin ได้ • Admin ทั่วไปจัดการระบบสอบได้ทั้งหมดแต่ไม่สามารถแต่งตั้ง Admin ได้
                </div>
              </div>

              <div>
                <input type="text" id="input-search-admin-modal" class="form-input" style="font-size: 13px;" placeholder="ค้นหาชื่อ หรือรหัสพนักงาน...">
              </div>

              <div id="admin-roles-list" style="max-height: 360px; overflow-y: auto; border: 1px solid var(--border-subtle); border-radius: 6px;">
                ${allPersonnel.map(p => {
                  const isHead = p.systemRole === 'head_admin' || appState.isHeadAdminId(p.id);
                  const isAdmin = p.systemRole === 'admin';
                  return `
                    <div class="admin-role-row" data-proctor-id="${p.id}" style="display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; border-bottom: 1px solid var(--border-subtle); gap: 10px;">
                      <div style="display: flex; flex-direction: column; gap: 2px; min-width: 0;">
                        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                          <span class="badge badge-normal" style="font-weight: 700; font-size: 11px;">${p.id}</span>
                          <strong style="font-size: 13px; color: var(--text-main);">${p.academicTitle ? p.academicTitle + ' ' : ''}${p.firstName} ${p.lastName}</strong>
                        </div>
                        <div style="font-size: 11.5px; color: var(--text-muted);">
                          ${p.position || '-'} • ${p.unit || p.department || '-'}
                        </div>
                      </div>
                      <div style="flex-shrink: 0;">
                        ${isHead ? `
                          <span style="display: inline-flex; align-items: center; justify-content: center; background: #FEF3C7; color: #92400E; border: 1px solid #F59E0B; border-radius: 6px; padding: 4px 12px; font-size: 12px; font-weight: 800; min-width: 115px;">
                            ★ Head Admin
                          </span>
                        ` : `
                          <button type="button" class="btn btn-sm ${isAdmin ? 'btn-primary' : 'btn-secondary'}" data-action="toggle-admin-role-modal" data-id="${p.id}" data-is-admin="${isAdmin ? 'true' : 'false'}" style="font-size: 12px; padding: 4px 12px; min-width: 115px; justify-content: center;">
                            ${isAdmin ? '✓ Admin ทั่วไป' : 'ตั้งเป็น Admin'}
                          </button>
                        `}
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
            <div class="modal-footer" style="justify-content: space-between; align-items: center;">
              <span style="font-size: 12px; color: var(--text-muted);">สิทธิ์ถูกซิงก์ไปยัง PostgreSQL ทันที</span>
              <button type="button" class="btn btn-primary btn-sm" id="btn-close-modal-done">เสร็จสิ้น</button>
            </div>
          </div>
        </div>
      `;
    }

    // Modal: ดึงข้อมูลจาก BRU SSO (นำเข้าจากไฟล์)
    if (this.activeModal.type === 'modal-sync-sso') {
      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 640px; width: 95vw;">
            <div class="modal-header">
              <div class="card-title">${icon('refresh', 14)} ดึงข้อมูลบุคลากรจาก BRU SSO (นำเข้าจากไฟล์)</div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
            </div>
            <div class="modal-body" style="gap: 14px;">
              <div style="background: rgba(229, 168, 35, 0.08); border: 1px solid rgba(229, 168, 35, 0.25); border-radius: 6px; padding: 10px 14px; font-size: 13px; line-height: 1.45;">
                <div style="font-weight: 700; color: #B45309; margin-bottom: 2px;">
                  ระบบนำเข้าไฟล์ฐานข้อมูลบุคลากร (BRU SSO Directory)
                </div>
                <div style="color: var(--text-muted); font-size: 12px;">
                  จับคู่คอลัมน์มาตรฐาน: รหัสพนักงาน, ชื่อ-นามสกุล, ตำแหน่ง, คณะ/สำนัก, สาขาวิชา, เบอร์โทรศัพท์
                </div>
              </div>

              <div>
                <label class="form-label" style="font-weight: 600;">เลือกไฟล์ข้อมูลบุคลากร (.csv หรือ .xlsx):</label>
                <input type="file" id="input-sso-file" class="form-input" accept=".csv" style="padding: 8px;">
              </div>

              <div id="sso-preview-area" style="display: none; flex-direction: column; gap: 10px;">
                <div style="font-weight: 700; font-size: 13px; color: var(--text-main);">สรุปผลการตรวจสอบไฟล์:</div>
                <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px;">
                  <div style="background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.3); border-radius: 6px; padding: 10px; text-align: center;">
                    <div style="font-size: 11px; color: #047857; font-weight: 600;">รายการใหม่</div>
                    <div id="sso-count-new" style="font-size: 20px; font-weight: 800; color: #047857;">0</div>
                  </div>
                  <div style="background: rgba(245, 158, 11, 0.1); border: 1px solid rgba(245, 158, 11, 0.3); border-radius: 6px; padding: 10px; text-align: center;">
                    <div style="font-size: 11px; color: #B45309; font-weight: 600;">รหัสซ้ำเดิม</div>
                    <div id="sso-count-dup" style="font-size: 20px; font-weight: 800; color: #B45309;">0</div>
                  </div>
                  <div style="background: rgba(100, 116, 139, 0.1); border: 1px solid rgba(100, 116, 139, 0.3); border-radius: 6px; padding: 10px; text-align: center;">
                    <div style="font-size: 11px; color: #475569; font-weight: 600;">ทั้งหมด</div>
                    <div id="sso-count-total" style="font-size: 20px; font-weight: 800; color: #475569;">0</div>
                  </div>
                </div>

                <div style="display: flex; align-items: center; gap: 8px; margin-top: 6px;">
                  <label style="display: inline-flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer;">
                    <input type="checkbox" id="chk-sso-skip-duplicates" checked>
                    <span>ไม่ทับข้อมูลเดิมกรณีพบรหัสพนักงานซ้ำ</span>
                  </label>
                </div>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-modal">ยกเลิก</button>
              <button type="button" class="btn btn-primary btn-sm" id="btn-confirm-sso-import" disabled>ยืนยันการนำเข้า</button>
            </div>
          </div>
        </div>
      `;
    }

    if (this.activeModal.type === 'modal-master-rooms') {
      const r = this.activeModal.data || {};
      const isEdit = Boolean(r.id);
      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 520px;">
            <div class="modal-header">
              <div class="card-title">${isEdit ? `${icon('edit', 13)} แก้ไขข้อมูลห้องสอบ (${r.id})` : 'เพิ่มห้องสอบใหม่'}</div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
            </div>
            <form id="form-master-room">
              <input type="hidden" name="id" value="${r.id || ''}">
              <div class="modal-body">
                <div class="form-group">
                  <label class="form-label">ชื่อห้องสอบ <span style="color:var(--danger-500);">*</span></label>
                  <input type="text" class="form-input" name="name" value="${r.name || ''}" required placeholder="เช่น ห้องปฏิบัติการคอมพิวเตอร์ LAB 1">
                </div>

                <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 12px;">
                  <div class="form-group">
                    <label class="form-label">อาคาร</label>
                    <input type="text" class="form-input" name="building" value="${r.building || 'อาคารปฏิบัติการ'}" required>
                  </div>
                  <div class="form-group">
                    <label class="form-label">ชั้น</label>
                    <input type="number" class="form-input" name="floor" min="1" max="20" value="${r.floor ?? 1}" required>
                  </div>
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                  <div class="form-group">
                    <label class="form-label">ความจุเครื่องคอมพิวเตอร์ <span style="color:var(--danger-500);">*</span></label>
                    <input type="number" class="form-input" name="capacity" min="5" max="200" value="${r.capacity ?? 35}" required>
                  </div>
                  <div class="form-group">
                    <label class="form-label">ประเภทห้อง</label>
                    <select class="form-select" name="roomType">
                      <option value="computer" ${r.roomType === 'computer' || !r.roomType ? 'selected' : ''}>ห้องคอมพิวเตอร์ (CBT)</option>
                      <option value="normal" ${r.roomType === 'normal' ? 'selected' : ''}>ห้องปกติ</option>
                    </select>
                  </div>
                </div>

                <div style="display: flex; flex-direction: column; gap: 8px; border-top: 1px solid var(--border-subtle); padding-top: 12px;">
                  <label class="form-label" style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
                    <input type="checkbox" name="accessibleForDisabled" value="1" ${r.accessibleForDisabled ? 'checked' : ''}>
                    <span>รองรับผู้พิการ (ทางลาด/ลิฟต์)</span>
                  </label>
                  <label class="form-label" style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
                    <input type="checkbox" name="isActive" value="1" ${r.isActive !== false ? 'checked' : ''}>
                    <span>สถานะพร้อมใช้งาน (Active)</span>
                  </label>
                </div>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-modal">ยกเลิก</button>
                <button type="submit" class="btn btn-primary btn-sm">บันทึกข้อมูลห้อง</button>
              </div>
            </form>
          </div>
        </div>
      `;
    }

    // Modal: แก้ไข/เพิ่ม รอบการสอบ
    if (this.activeModal.type === 'modal-master-sessions') {
      const s = this.activeModal.data || {};
      const isEdit = Boolean(s.id);
      let startTimeStr = '09:00';
      let endTimeStr = '12:00';
      if (s.startTime) {
        const m = s.startTime.match(/T(\d{2}:\d{2})/);
        if (m) startTimeStr = m[1];
      }
      if (s.endTime) {
        const m = s.endTime.match(/T(\d{2}:\d{2})/);
        if (m) endTimeStr = m[1];
      }

      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 540px;">
            <div class="modal-header">
              <div class="card-title">${isEdit ? `${icon('edit', 13)} แก้ไขรอบการสอบ (${s.id})` : 'เพิ่มรอบการสอบใหม่'}</div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
            </div>
            <form id="form-master-session">
              <input type="hidden" name="id" value="${s.id || ''}">
              <div class="modal-body">
                <div class="form-group">
                  <label class="form-label">โครงการสอบ <span style="color:var(--danger-500);">*</span></label>
                  <select class="form-input" name="examProject" required>
                    <option value="OCSC_69" ${appState.inferSessionExamProject(s) !== 'KSP_69' ? 'selected' : ''}>โครงการสอบ ก.พ. 69 (ภาค ก. • สำนักงาน ก.พ.)</option>
                    <option value="KSP_69" ${appState.inferSessionExamProject(s) === 'KSP_69' ? 'selected' : ''}>โครงการสอบคุรุสภา 69 (วิชาชีพครู • สำนักงานเลขาธิการคุรุสภา)</option>
                  </select>
                </div>

                <div class="form-group">
                  <label class="form-label">ชื่อรอบ / วิชาการสอบ <span style="color:var(--danger-500);">*</span></label>
                  <input type="text" class="form-input" name="name" value="${s.name || ''}" required placeholder="เช่น การทดสอบวัดความรู้เฉพาะทาง รอบเช้า">
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px;">
                  <div class="form-group">
                    <label class="form-label">วันที่สอบ</label>
                    <input type="date" class="form-input" name="date" value="${s.date || '2026-10-24'}" required>
                  </div>
                  <div class="form-group">
                    <label class="form-label">เวลาเริ่มสอบ</label>
                    <input type="time" class="form-input" name="startTime" value="${startTimeStr}" required>
                  </div>
                  <div class="form-group">
                    <label class="form-label">เวลาเสร็จสิ้น</label>
                    <input type="time" class="form-input" name="endTime" value="${endTimeStr}" required>
                  </div>
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                  <div class="form-group">
                    <label class="form-label">เวลาเตรียมห้องก่อนสอบ (นาที)</label>
                    <input type="number" class="form-input" name="prepMinutes" min="0" max="120" value="${s.prepMinutes ?? 30}" required>
                  </div>
                  <div class="form-group">
                    <label class="form-label">เวลาสรุปงานหลังสอบ (นาที)</label>
                    <input type="number" class="form-input" name="wrapMinutes" min="0" max="120" value="${s.wrapMinutes ?? 15}" required>
                  </div>
                </div>

                <div class="form-group">
                  <label class="form-label">หน่วยงานเจ้าของข้อสอบ / ผู้จัด</label>
                  <input type="text" class="form-input" name="organization" value="${s.organization || 'ศูนย์สอบมหาวิทยาลัย'}" required>
                </div>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-modal">ยกเลิก</button>
                <button type="submit" class="btn btn-primary btn-sm">บันทึกรอบการสอบ</button>
              </div>
            </form>
          </div>
        </div>
      `;
    }

    // Modal: แก้ไข/เพิ่ม ช่วงเวลาไม่ว่าง
    if (this.activeModal.type === 'modal-master-unavail') {
      const u = this.activeModal.data || {};
      const isEdit = Boolean(u.id);
      let dateStr = '2026-10-24';
      let startTimeStr = '08:00';
      let endTimeStr = '12:00';
      if (u.startTime) {
        const parts = u.startTime.split('T');
        if (parts[0]) dateStr = parts[0];
        if (parts[1]) startTimeStr = parts[1].substring(0, 5);
      }
      if (u.endTime) {
        const parts = u.endTime.split('T');
        if (parts[1]) endTimeStr = parts[1].substring(0, 5);
      }

      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 500px;">
            <div class="modal-header">
              <div class="card-title">${isEdit ? `${icon('edit', 14)} แก้ไขช่วงเวลาไม่ว่าง` : `${icon('plus', 14)} บันทึกช่วงเวลาไม่ว่างของผู้คุม`}</div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
            </div>
            <form id="form-master-unavail">
              <input type="hidden" name="id" value="${u.id || ''}">
              <div class="modal-body">
                <div class="form-group">
                  <label class="form-label">ผู้คุมสอบ <span style="color:var(--danger-500);">*</span></label>
                  <select class="form-select" name="proctorId" required>
                    ${appState.proctors.map(p => `
                      <option value="${p.id}" ${u.proctorId === p.id ? 'selected' : ''}>
                        ${p.id} - ${p.firstName} ${p.lastName} (${p.department})
                      </option>
                    `).join('')}
                  </select>
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px;">
                  <div class="form-group">
                    <label class="form-label">วันที่ไม่ว่าง</label>
                    <input type="date" class="form-input" name="date" value="${dateStr}" required>
                  </div>
                  <div class="form-group">
                    <label class="form-label">ตั้งแต่เวลา</label>
                    <input type="time" class="form-input" name="startTime" value="${startTimeStr}" required>
                  </div>
                  <div class="form-group">
                    <label class="form-label">ถึงเวลา</label>
                    <input type="time" class="form-input" name="endTime" value="${endTimeStr}" required>
                  </div>
                </div>

                <div class="form-group">
                  <label class="form-label">เหตุผลความจำเป็น</label>
                  <input type="text" class="form-input" name="reason" value="${u.reason || ''}" placeholder="เช่น ติดสอน / ติดราชการ / ลาป่วย">
                </div>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-modal">ยกเลิก</button>
                <button type="submit" class="btn btn-primary btn-sm">บันทึกช่วงเวลา</button>
              </div>
            </form>
          </div>
        </div>
      `;
    }

    // Modal: สลับบทบาท / เข้าสู่ระบบ (User & Role Switcher)
    if (this.activeModal.type === 'switch-user') {
      const accounts = appState.getAvailableAccounts();
      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 680px;">
            <div class="modal-header">
              <div>
                <div class="card-title" style="display: flex; align-items: center; gap: 8px;">
                  เข้าสู่ระบบ / สลับบัญชีผู้ใช้งาน
                </div>
                <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
                  เลือกว่าต้องการใช้งานในฐานะ Admin หรือ อาจารย์ หรือ ผู้คุมสอบ เพื่อทดสอบระบบได้ทันที
                </div>
              </div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
            </div>
            <div class="modal-body" style="display: flex; flex-direction: column; gap: 16px;">
              <!-- บทบาทที่ 1: แอดมิน (Admin) -->
              <div style="border: 2px solid var(--accent-500); background: linear-gradient(135deg, var(--bg-surface), var(--accent-50)); padding: 16px; border-radius: var(--radius-md); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                <div>
                  <div style="display: flex; align-items: center; gap: 8px;">
                    <span style="display: inline-flex; color: var(--text-muted);">${icon('user', 20)}</span>
                    <strong style="font-size: 16px;">ผู้ดูแลระบบ (Admin)</strong>
                    <span class="role-tag admin">สิทธิ์เต็ม 100%</span>
                  </div>
                  <div style="font-size: 12px; color: var(--text-muted); margin-top: 4px;">
                    สิทธิ์เต็ม: แก้ไขผู้คุม, แก้เวลาสอบ, แก้ห้องสอบ CBT, แก้ตาราง, ล้างตาราง, สลับคน, ตั้งค่าระบบ
                  </div>
                </div>
                <button class="btn btn-accent" data-action="confirm-switch-user" data-user-id="admin">
                  เข้าสู่ระบบเป็น Admin
                </button>
              </div>

              <!-- บทบาทที่ 2: บัญชีทดลองอาจารย์ (สำหรับสลับทดสอบระบบ & Telegram) -->
              <div>
                <div style="font-size: 14px; font-weight: 700; color: var(--primary-600); margin-bottom: 8px; display: flex; align-items: center; gap: 6px;">
                  บัญชีทดลองอาจารย์ (Test Accounts)
                </div>
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px;">
                  ${[
                    { id: 'TEST_TEACHER_1', name: 'Test Teacher 1', dept: 'คณะครุศาสตร์ (บัญชีทดลอง)' },
                    { id: 'TEST_TEACHER_2', name: 'Test Teacher 2', dept: 'คณะวิทยาศาสตร์ (บัญชีทดลอง)' },
                    { id: 'TEST_TEACHER_3', name: 'Test Teacher 3', dept: 'คณะวิทยาการจัดการ (บัญชีทดลอง)' }
                  ].map(t => `
                    <div style="background: var(--bg-surface-elevated); border: 1px solid var(--border-subtle); padding: 12px; border-radius: var(--radius-md); display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                      <div style="min-width: 0;">
                        <strong>${t.name}</strong>
                        <div style="font-size: 11px; color: var(--text-muted);">${t.dept}</div>
                      </div>
                      <button class="btn btn-primary btn-sm" data-action="confirm-switch-user" data-user-id="${t.id}">
                        เข้าสู่ระบบ
                      </button>
                    </div>
                  `).join('')}
                </div>
              </div>

              <!-- หรือเลือกจากผู้คุมสอบคนอื่นในระบบ -->
              <div style="border-top: 1px solid var(--border-subtle); padding-top: 12px;">
                <div style="font-size: 12px; font-weight: 600; color: var(--text-muted); margin-bottom: 6px;">
                  หรือเลือกบัญชีผู้คุมสอบคนอื่นในระบบ (${appState.proctors.length} คน):
                </div>
                <div style="display: flex; gap: 8px;">
                  <select class="form-select" id="select-any-proctor-user" style="flex: 1;">
                    ${appState.proctors.filter(p => p.isActive).map(p => `
                      <option value="${p.id}" ${appState.currentUser?.proctorId === p.id ? 'selected' : ''}>
                        ${p.id}: ${p.firstName} ${p.lastName} (${p.department}) - ${p.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่'}
                      </option>
                    `).join('')}
                  </select>
                  <button class="btn btn-secondary btn-sm" id="btn-select-custom-proctor">เข้าสู่ระบบ</button>
                </div>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-close-modal">ปิด</button>
            </div>
          </div>
        </div>
      `;
    }

    // Modal: ตั้งค่าและแก้ไขข้อมูลส่วนตัวของอาจารย์/ผู้คุมสอบ (ซิงค์กับทะเบียนข้อมูลบุคลากรหน้า Admin)
    if (this.activeModal.type === 'edit-my-profile') {
      const p = appState.getLoggedInProctor();
      if (!p) return '';

      const orgMainList = (typeof ORG_MAIN_UNITS !== 'undefined' && Array.isArray(ORG_MAIN_UNITS) && ORG_MAIN_UNITS.length > 0)
        ? ORG_MAIN_UNITS
        : ((appState.orgUnits && appState.orgUnits.mainUnits) ? appState.orgUnits.mainUnits : []);
      const allUnitsSet = new Set(orgMainList);
      (appState.masterStaff || []).forEach(x => { if (x.unit) allUnitsSet.add(x.unit); if (x.department) allUnitsSet.add(x.department); });
      (appState.proctors || []).forEach(x => { if (x.unit) allUnitsSet.add(x.unit); if (x.department) allUnitsSet.add(x.department); });
      const unitOptions = Array.from(allUnitsSet).filter(Boolean).sort((a, b) => a.localeCompare(b, 'th'));

      const orgSubList = (typeof ORG_SUB_UNITS !== 'undefined' && Array.isArray(ORG_SUB_UNITS) && ORG_SUB_UNITS.length > 0)
        ? ORG_SUB_UNITS
        : ((appState.orgUnits && appState.orgUnits.subUnits) ? appState.orgUnits.subUnits : []);
      const allSubUnitsSet = new Set(orgSubList);
      (appState.masterStaff || []).forEach(x => { if (x.subUnit) allSubUnitsSet.add(x.subUnit); });
      (appState.proctors || []).forEach(x => { if (x.subUnit) allSubUnitsSet.add(x.subUnit); });
      const subUnitOptions = Array.from(allSubUnitsSet).filter(Boolean).sort((a, b) => a.localeCompare(b, 'th'));

      const currentUnit = p.unit || p.department || 'มหาวิทยาลัยราชภัฏบุรีรัมย์';
      const currentSubUnit = p.subUnit || '';
      const currentPhone = (p.phone && p.phone !== '081-000-0000') ? p.phone : '';
      const currentTheme = (typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark') ? 'dark' : 'light';

      return `
        <div class="modal-overlay">
          <div class="modal-content teacher-settings-modal-content" style="max-width: 640px; width: 95vw; border-radius: 14px; overflow: hidden;">
            <div class="modal-header" style="padding: 16px 20px; border-bottom: 1px solid var(--border-subtle, #E3E0EB);">
              <div class="card-title" style="display: flex; align-items: center; gap: 8px; font-size: 16.5px; font-weight: 800; color: var(--text-main);">
                <span style="display: inline-flex; color: var(--brand-purple, #3B1F54);">${this.svgIcon('settings')}</span>
                <span>ตั้งค่า &amp; แก้ไขข้อมูลส่วนตัว (${this.escapeHtml(p.id)})</span>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
            </div>
            <form id="form-edit-my-profile">
              <input type="hidden" name="id" value="${this.escapeHtml(p.id)}">
              <div class="modal-body" style="gap: 14px; padding: 18px 20px;">
                <div class="teacher-sync-banner">
                  <span style="flex-shrink: 0; color: #3B1F54; margin-top: 1px;">${icon('info', 16)}</span>
                  <div>
                    หากชื่อ-สกุล คำนำหน้า ตำแหน่ง หรือสังกัดไม่ตรงกับข้อมูลจริง สามารถแก้ไขได้ที่นี่ <strong>ระบบจะบันทึกและเชื่อมโยงอัปเดตไปยังข้อมูลบุคลากรในหน้า Admin โดยอัตโนมัติ</strong>
                  </div>
                </div>

                <div class="teacher-profile-modal-grid">
                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13px;">รหัสพนักงาน / ชื่อผู้ใช้งาน SSO</label>
                    <input type="text" class="form-input" value="${this.escapeHtml(p.id)}" disabled style="background: var(--bg-surface-elevated, #F8FAFC); color: var(--text-muted); cursor: not-allowed;">
                  </div>
                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13px;">เลขประจำตัวประชาชน (13 หลัก)</label>
                    <input type="text" class="form-input" id="input-my-national-id" name="nationalId" maxlength="13" value="${this.escapeHtml(p.nationalId || '')}" placeholder="ระบุ 13 หลัก (ถ้ามี)">
                    <span id="my-nid-validation-error" style="color: #dc2626; font-size: 11px; display: none; margin-top: 3px;">เลขประจำตัวประชาชนต้องเป็นตัวเลข 13 หลัก</span>
                  </div>

                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13px;">คำนำหน้า / ตำแหน่งวิชาการ</label>
                    <input type="text" class="form-input" name="academicTitle" list="my-academic-title-list" value="${this.escapeHtml(p.academicTitle || '')}" placeholder="เช่น ผศ.ดร., อาจารย์, นาย">
                    <datalist id="my-academic-title-list">
                      <option value="ศาสตราจารย์ ดร.">
                      <option value="รองศาสตราจารย์ ดร.">
                      <option value="ผู้ช่วยศาสตราจารย์ ดร.">
                      <option value="ผู้ช่วยศาสตราจารย์">
                      <option value="อาจารย์ ดร.">
                      <option value="อาจารย์">
                      <option value="ดร.">
                      <option value="นาย">
                      <option value="นางสาว">
                      <option value="นาง">
                    </datalist>
                  </div>
                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13px;">ตำแหน่งงาน / ตำแหน่งวิชาการ</label>
                    <input type="text" class="form-input" name="position" value="${this.escapeHtml(p.position || (p.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่'))}" placeholder="เช่น อาจารย์, ผู้ช่วยศาสตราจารย์, เจ้าหน้าที่">
                  </div>

                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13px;">ชื่อ <span style="color: var(--danger-500, #dc2626);">*</span></label>
                    <input type="text" class="form-input" name="firstName" value="${this.escapeHtml(p.firstName || '')}" required>
                  </div>
                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13px;">นามสกุล <span style="color: var(--danger-500, #dc2626);">*</span></label>
                    <input type="text" class="form-input" name="lastName" value="${this.escapeHtml(p.lastName || '')}" required>
                  </div>

                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13px;">หน่วยงานหลัก (คณะ / สำนัก) <span style="color: var(--danger-500, #dc2626);">*</span></label>
                    <div style="position: relative;" id="wrap-my-profile-unit-autocomplete">
                      <input type="text" class="form-input" name="unit" id="input-my-profile-unit" autocomplete="off" value="${this.escapeHtml(currentUnit)}" placeholder="พิมพ์หรือเลือกคณะ / สำนัก..." required style="width: 100%;">
                      <div id="my-profile-unit-suggestions" class="searchable-dropdown-list" style="display: none;">
                        ${unitOptions.map(u => `
                          <button type="button" class="searchable-dropdown-option my-profile-unit-option" data-value="${this.escapeHtml(u)}" data-search="${this.escapeHtml(u.toLowerCase())}">${this.escapeHtml(u)}</button>
                        `).join('')}
                        <div id="my-profile-unit-empty" class="searchable-dropdown-empty" style="display: none;">ไม่พบในรายการ (สามารถพิมพ์ระบุเองได้)</div>
                      </div>
                    </div>
                  </div>
                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13px;">หน่วยงานย่อย (สาขาวิชา / งาน)</label>
                    <div style="position: relative;" id="wrap-my-profile-subunit-autocomplete">
                      <input type="text" class="form-input" name="subUnitSelect" id="input-my-profile-subunit" autocomplete="off" value="${this.escapeHtml(currentSubUnit)}" placeholder="พิมพ์หรือเลือกสาขาวิชา / งาน..." style="width: 100%;">
                      <div id="my-profile-subunit-suggestions" class="searchable-dropdown-list" style="display: none;">
                        ${subUnitOptions.map(su => `
                          <button type="button" class="searchable-dropdown-option my-profile-subunit-option" data-value="${this.escapeHtml(su)}" data-search="${this.escapeHtml(su.toLowerCase())}">${this.escapeHtml(su)}</button>
                        `).join('')}
                        <div id="my-profile-subunit-empty" class="searchable-dropdown-empty" style="display: none;">ไม่พบในรายการ (สามารถพิมพ์ระบุเองได้)</div>
                      </div>
                    </div>
                  </div>

                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13px;">เบอร์โทรศัพท์มือถือ</label>
                    <input type="text" class="form-input" id="input-my-profile-phone" name="phone" value="${this.escapeHtml(currentPhone)}" placeholder="เช่น 0812345678">
                    <span id="my-phone-validation-error" style="color: #dc2626; font-size: 11px; display: none; margin-top: 3px;">รูปแบบเบอร์โทรไม่ถูกต้อง (ต้องเป็นเลข 9-10 หลัก)</span>
                  </div>
                  <div class="form-group" style="margin: 0;">
                    <label class="form-label" style="font-weight: 700; font-size: 13px;">อีเมล</label>
                    <input type="email" class="form-input" name="email" value="${this.escapeHtml(p.email || '')}" placeholder="เช่น user@bru.ac.th">
                  </div>
                </div>

                <!-- การแจ้งเตือน Telegram -->
                ${(() => {
                  this.ensureTelegramStatusLoaded(p.id);
                  const tg = this._telegramStatus || { configured: false, linked: false };
                  const linkInfo = this._telegramLinkInfo;
                  return `
                    <div style="display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border-radius: 8px; border: 1px solid ${tg.linked ? '#A7F3D0' : '#FECACA'}; border-left: 4px solid ${tg.linked ? '#10B981' : '#DC2626'}; background: ${tg.linked ? '#ECFDF5' : '#FEF2F2'};">
                      <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
                        <div style="font-size: 12.5px; font-weight: 700; color: ${tg.linked ? '#065F46' : '#B91C1C'}; display: flex; align-items: center; gap: 6px;">
                          <svg width="16" height="16" viewBox="-1.5 -1.5 27 27" fill="currentColor" aria-hidden="true" style="flex-shrink: 0; overflow: visible;"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>
                          <span>${tg.linked ? `การแจ้งเตือน Telegram: เชื่อมต่อแล้ว ${tg.telegramUsername ? `(@${this.escapeHtml(tg.telegramUsername)})` : ''} ✓` : 'การแจ้งเตือน Telegram: ยังไม่ได้เชื่อมต่อ'}</span>
                        </div>
                        <div style="display: flex; align-items: center; gap: 10px;">
                          <button type="button" class="tg-connect-text-link ${tg.linked ? 'is-linked' : ''}" id="btn-gen-telegram-link">
                            ${tg.linked ? 'เปลี่ยนบัญชี Telegram' : 'เชื่อมต่อ Telegram'}
                          </button>
                          ${tg.linked ? `<button type="button" class="tg-connect-text-link is-muted" id="btn-unlink-telegram">ยกเลิกเชื่อม</button>` : ''}
                        </div>
                      </div>
                      ${this.renderTelegramLinkBoxHtml(linkInfo, '#3B1F54')}
                    </div>
                  `;
                })()}

                <!-- ตั้งค่าการแสดงผลหน้าจอ (Theme) -->
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border-subtle, #E2E8F0); background: var(--bg-surface-elevated, #F8FAFC);">
                  <div style="display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--text-main); font-weight: 600;">
                    ${this.svgIcon('sun-moon')}
                    <span>โหมดสีหน้าจอ</span>
                  </div>
                  <button type="button" class="btn btn-secondary btn-sm" id="btn-modal-toggle-theme" style="font-size: 12px; font-weight: 600;">
                    ${currentTheme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}
                  </button>
                </div>
              </div>
              <div class="modal-footer" style="padding: 14px 20px; border-top: 1px solid var(--border-subtle, #E2E8F0);">
                <button type="button" class="btn btn-secondary btn-sm" id="btn-close-modal">ยกเลิก</button>
                <button type="submit" class="btn btn-primary btn-sm" style="background: #3B1F54; border-color: #3B1F54; font-weight: 700;">บันทึกข้อมูลส่วนตัว</button>
              </div>
            </form>
          </div>
        </div>
      `;
    }

    // Modal: เพิ่มห้องสอบ CBT ในรอบ (Admin Only)
    if (this.activeModal.type === 'modal-add-room-session') {
      const sessionId = this.activeModal.data?.sessionId;
      const session = appState.sessions.find(s => s.id === sessionId);
      const usedRoomIds = new Set(appState.allocations.filter(a => a.sessionId === sessionId).map(a => a.roomId));
      const availableRooms = appState.rooms.filter(r => r.isActive && !usedRoomIds.has(r.id));

      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 500px;">
            <div class="modal-header">
              <div class="card-title">เพิ่มห้องสอบ CBT ในรอบ (${sessionId})</div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
            </div>
            <form id="form-add-room-session">
              <input type="hidden" name="sessionId" value="${sessionId}">
              <div class="modal-body">
                <div style="font-size: 13px; color: var(--text-muted); margin-bottom: 8px;">
                  รอบสอบ: <strong>${session ? session.name : sessionId}</strong>
                </div>

                <div class="form-group">
                  <label class="form-label">เลือกห้องปฏิบัติการคอมพิวเตอร์ที่ว่างในรอบนี้</label>
                  <select class="form-select" name="roomId" required>
                    ${availableRooms.map(r => `
                      <option value="${r.id}">
                        ${r.name} (${r.building} ชั้น ${r.floor}) - จุ ${r.capacity} เครื่อง
                      </option>
                    `).join('')}
                    ${availableRooms.length === 0 ? '<option disabled>ไม่มีห้องว่างเหลือในรอบนี้</option>' : ''}
                  </select>
                </div>

                <div class="form-group">
                  <label class="form-label">จำนวนผู้เข้าสอบในห้องนี้ (คน)</label>
                  <input type="number" class="form-input" name="examinees" min="1" max="100" value="30" required>
                </div>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-secondary btn-sm" id="btn-close-modal">ยกเลิก</button>
                <button type="submit" class="btn btn-primary btn-sm" ${availableRooms.length === 0 ? 'disabled' : ''}>เพิ่มห้องนี้</button>
              </div>
            </form>
          </div>
        </div>
      `;
    }

    // Modal: ปรับจำนวนผู้เข้าสอบ / ห้องสอบ (Admin Only)
    if (this.activeModal.type === 'modal-edit-alloc') {
      const allocId = this.activeModal.data?.allocId;
      const alloc = appState.allocations.find(a => a.id === allocId);

      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 480px;">
            <div class="modal-header">
              <div class="card-title">ปรับจำนวนผู้สอบ / ห้อง (${alloc?.roomId})</div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
            </div>
            <form id="form-edit-alloc">
              <input type="hidden" name="allocId" value="${allocId}">
              <div class="modal-body">
                <div class="form-group">
                  <label class="form-label">ห้องสอบ</label>
                  <select class="form-select" name="roomId">
                    ${appState.rooms.filter(r => r.isActive).map(r => `
                      <option value="${r.id}" ${r.id === alloc?.roomId ? 'selected' : ''}>
                        ${r.name} (${r.building} ชั้น ${r.floor}) - จุ ${r.capacity} เครื่อง
                      </option>
                    `).join('')}
                  </select>
                </div>

                <div class="form-group">
                  <label class="form-label">จำนวนผู้เข้าสอบในห้อง (คน)</label>
                  <input type="number" class="form-input" name="examinees" min="1" max="100" value="${alloc?.examineesInRoom || 30}" required>
                  <div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">
                    * หากเกิน ${appState.settings.hardConstraints.h5_examinee_threshold_for_two_proctors} คน ระบบจะจัดผู้คุม 2 คนอัตโนมัติ
                  </div>
                </div>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-secondary btn-sm" id="btn-close-modal">ยกเลิก</button>
                <button type="submit" class="btn btn-primary btn-sm">บันทึก</button>
              </div>
            </form>
          </div>
        </div>
      `;
    }

    // Modal: เพิ่มช่วงเวลาไม่ว่างส่วนตัว (My Unavailability)
    if (this.activeModal.type === 'modal-add-my-unavail') {
      const proctor = appState.getLoggedInProctor();
      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 500px;">
            <div class="modal-header">
              <div class="card-title">แจ้งวัน-เวลาที่ไม่สะดวกคุมสอบ</div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
            </div>
            <form id="form-add-my-unavail">
              <input type="hidden" name="proctorId" value="${proctor ? proctor.id : ''}">
              <div class="modal-body">
                <div class="form-group">
                  <label class="form-label">วันที่ติดภารกิจ</label>
                  <input type="date" class="form-input" name="date" value="2026-10-24" required>
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                  <div class="form-group">
                    <label class="form-label">ตั้งแต่เวลา</label>
                    <input type="time" class="form-input" name="startTime" value="08:00" required>
                  </div>
                  <div class="form-group">
                    <label class="form-label">ถึงเวลา</label>
                    <input type="time" class="form-input" name="endTime" value="12:00" required>
                  </div>
                </div>

                <div class="form-group">
                  <label class="form-label">เหตุผล / ภารกิจ</label>
                  <input type="text" class="form-input" name="reason" placeholder="เช่น ติดสอนวิชาสัมมนา, ติดราชการต่างจังหวัด" required>
                </div>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn btn-secondary btn-sm" id="btn-close-modal">ยกเลิก</button>
                <button type="submit" class="btn btn-primary btn-sm">บันทึกช่วงไม่สะดวก</button>
              </div>
            </form>
          </div>
        </div>
      `;
    }

    // Modal: เลือกลักษณะเอกสาร PDF (เฉพาะบุคคล หรือ รวมทุกห้อง)
    if (this.activeModal.type === 'choose-pdf-type') {
      const proctor = this.activeModal.proctor;
      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 520px;">
            <div class="modal-header">
              <div class="card-title">เลือกรูปแบบเอกสาร PDF ที่ต้องการพิมพ์</div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
            </div>
            <div class="modal-body" style="display: flex; flex-direction: column; gap: 14px;">
              <div style="font-size: 13px; color: var(--text-muted);">
                ผู้ใช้งานปัจจุบัน: <strong style="color: var(--text-main);">${proctor.firstName} ${proctor.lastName}</strong>
              </div>

              <!-- ทางเลือกที่ 1: ตารางคุมสอบของฉัน -->
              <div style="padding: 16px; border: 2px solid var(--primary-300); background: var(--bg-surface-elevated); border-radius: var(--radius-md); display: flex; flex-direction: column; gap: 8px;">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                  <strong style="font-size: 15px; color: var(--primary-700);">ตารางและใบแจ้งปฏิบัติหน้าที่ของฉัน</strong>
                  <button class="btn btn-primary btn-sm" id="btn-do-print-personal">
                    พิมพ์เอกสารนี้
                  </button>
                </div>
                <div style="font-size: 12px; color: var(--text-muted); line-height: 1.4;">
                  แสดงเฉพาะชื่อของคุณ พร้อมรายการห้องสอบ วันเวลา และบทบาทหน้าที่ที่คุณต้องไปปฏิบัติงานคุมสอบ (สำหรับพกติดตัวหรือเซ็นรับรอง)
                </div>
              </div>

              <!-- ทางเลือกที่ 2: ใบลงนามรวมทุกห้องสอบ (ของส่วนกลาง) -->
              <div style="padding: 16px; border: 1px solid var(--border-subtle); background: var(--bg-surface); border-radius: var(--radius-md); display: flex; flex-direction: column; gap: 8px;">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                  <strong style="font-size: 15px; color: var(--text-main);">ใบลงนามประจำห้องสอบทั้งหมด (ของศูนย์สอบ)</strong>
                  <button class="btn btn-secondary btn-sm" id="btn-do-print-all-rooms">
                    พิมพ์เอกสารนี้
                  </button>
                </div>
                <div style="font-size: 12px; color: var(--text-muted); line-height: 1.4;">
                  เอกสารชุดใหญ่สำหรับศูนย์สอบ (1 หน้า = 1 ห้องสอบ) เพื่อนำไปวางหน้าห้องสอบ โดยหน้าแรกจะเป็นห้องที่ 1 ของรอบแรก (ซึ่งแสดงชื่อกรรมการประจำห้องนั้น)
                </div>
              </div>

              <!-- ทางเลือกที่ 3: ชุดป้ายติดบอร์ดหน้าห้องสอบ & ผังที่นั่ง (สำนักงาน ก.พ.) -->
              <div style="padding: 16px; border: 2px solid var(--accent-300); background: var(--accent-50); border-radius: var(--radius-md); display: flex; flex-direction: column; gap: 8px;">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                  <strong style="font-size: 15px; color: var(--accent-700);">ชุดป้ายติดบอร์ดหน้าห้องสอบ & ผังที่นั่ง (สนามสอบ ก.พ.)</strong>
                  <button class="btn btn-accent btn-sm" id="btn-do-print-door-signs" style="font-weight: 700;">
                    พิมพ์เอกสารนี้
                  </button>
                </div>
                <div style="font-size: 12px; color: var(--text-muted); line-height: 1.4;">
                  ชุดป้ายติดบอร์ดหน้าห้องสอบจริง (ป้ายหัวห้องสอบตัวโต, แผนผังห้องสอบแสดงเลขที่นั่ง 1-520, ป้ายห้ามนำเข้า และป้ายสิ่งที่อนุญาต สำนักงาน ก.พ.)
                </div>
              </div>

              <!-- ทางเลือกที่ 4: คำสั่งแต่งตั้งคณะกรรมการกำกับการสอบ (ก.พ.) ฉบับทางการตราครุฑ -->
              <div style="padding: 16px; border: 2px solid var(--primary-300); background: var(--bg-surface-elevated); border-radius: var(--radius-md); display: flex; flex-direction: column; gap: 8px;">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                  <strong style="font-size: 15px; color: var(--primary-700);">คำสั่งแต่งตั้งคณะกรรมการคุมสอบ (ก.พ.)</strong>
                  <button class="btn btn-primary btn-sm" id="btn-do-print-appointment-order" style="font-weight: 700;">
                    พิมพ์เอกสารนี้
                  </button>
                </div>
                <div style="font-size: 12px; color: var(--text-muted); line-height: 1.4;">
                  คำสั่งมหาวิทยาลัยราชภัฏบุรีรัมย์ ฉบับทางการตราครุฑ พร้อมตารางรายชื่ออาจารย์คุมสอบแยกตามวันและห้องสอบ CBT อาคาร 17
                </div>
              </div>
            </div>
            <div class="modal-footer">
              <button class="btn btn-secondary btn-sm" id="btn-close-modal">ปิดหน้าต่าง</button>
            </div>
          </div>
        </div>
      `;
    }

    // Modal: ดูผังที่นั่งสอบจริง (Seating Plan Chart)
    if (this.activeModal.type === 'modal-non-exam-room') {
      return renderNonExamRoomModal(this.activeModal);
    }

    if (this.activeModal.type === 'modal-room-detail' || this.activeModal.type === 'modal-seating-plan') {
      return this.renderRoomDetailModal(this.activeModal.room);
    }

    // Modal: สัญญาอนุญาต Open Source (MIT License)
    if (this.activeModal.type === 'modal-license') {
      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 620px;">
            <div class="modal-header">
              <div class="card-title">สัญญาอนุญาต Open Source (MIT License)</div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
            </div>
            <div class="modal-body" style="display: flex; flex-direction: column; gap: 14px;">
              <div style="background: var(--bg-surface-elevated); padding: 14px; border-radius: var(--radius-md); border-left: 4px solid var(--accent-500);">
                <strong style="color: var(--primary-700); font-size: 14px;">MIT License — Open Source 100%</strong>
                <p style="font-size: 13px; color: var(--text-color); margin: 6px 0 0 0; line-height: 1.5;">
                  ระบบจัดตารางผู้คุมสอบนี้เป็นซอฟต์แวร์เสรีและเปิดเผยรหัสต้นฉบับ (Open Source) ภายใต้ใบอนุญาตสากล <strong>MIT License</strong> สามารถนำไปใช้งาน, คัดลอก, ปรับแต่ง หรือต่อยอดในสถาบันการศึกษาและหน่วยงานต่าง ๆ ได้อย่างอิสระ
                </p>
              </div>

              <div>
                <strong style="font-size: 13px;">การรับประกันความเป็นส่วนตัวระดับสูงสุด (Local-First):</strong>
                <ul style="font-size: 12px; color: var(--text-muted); margin: 4px 0 0 16px; line-height: 1.5;">
                  <li>ระบบทำงานบนเบราว์เซอร์ของคุณ 100% (Client-Side Only)</li>
                  <li>ข้อมูลส่วนบุคคลผู้คุมสอบ (PDPA), ตารางสอบ และคะแนน จะไม่ถูกส่งออกไปยังเซิร์ฟเวอร์ภายนอก</li>
                  <li>ทำงานแบบ Standalone เปิดผ่านไฟล์ index.html หรือ start.bat ได้ทันทีโดยไม่ต้องเชื่อมต่ออินเทอร์เน็ต</li>
                </ul>
              </div>

              <div style="background: var(--bg-surface); padding: 12px; border-radius: var(--radius-sm); border: 1px solid var(--border-subtle); font-family: monospace; font-size: 11px; color: var(--text-muted); max-height: 110px; overflow-y: auto;">
Copyright (c) 2026 Exam Proctor Scheduler Contributors<br><br>
Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software...
              </div>
            </div>
            <div class="modal-footer">
              <button class="btn btn-primary btn-sm" id="btn-close-modal">รับทราบและปิดหน้าต่าง</button>
            </div>
          </div>
        </div>
      `;
    }

    // Modal: KPI 1 - ข้อมูลห้องปฏิบัติการคอมพิวเตอร์ (CBT)
    if (this.activeModal.type === 'modal-kpi-rooms') {
      return renderKpiRoomsModal(appState);
    }

    // Modal: KPI 2 - ข้อมูลผู้คุมสอบในระบบ
    if (this.activeModal.type === 'modal-kpi-proctors') {
      return renderKpiProctorsModal(appState);
    }

    // Modal: ใบเซ็นสลับ/เปลี่ยนตัวผู้คุมสอบ (จาก ผศ.ดร.ณัฐพล แสนคำ)
    if (this.activeModal.type === 'swap-document') {
      const mData = this.activeModal.data || {};
      const isHistory = mData.mode === 'history';
      const historyList = appState.swapDocHistory || [];
      const activeHistoryDoc = isHistory
        ? (historyList.find(d => d.id === mData.docId) || mData.doc || historyList[0] || null)
        : null;
      const swaps = isHistory ? (activeHistoryDoc?.swaps || []) : (appState.pendingSwaps || []);
      const docNumber = isHistory
        ? (activeHistoryDoc?.docNumber || 'บส. 001/2569')
        : (appState.swapDocIssued && historyList[0]?.docNumber
          ? historyList[0].docNumber
          : appState.getNextSwapDocNumber());
      const issuedDate = isHistory ? activeHistoryDoc?.issuedAt : new Date().toISOString();
      const note = mData.note !== undefined ? mData.note : (isHistory ? (activeHistoryDoc?.note || '') : '');
      const alreadyIssued = isHistory || Boolean(appState.swapDocIssued);
      const swapTypeText = (t) => t === 'SWAP' ? 'สลับตัว' : (t === 'MOVE' ? 'ย้ายตำแหน่ง' : 'เปลี่ยนตัว');

      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 900px;">
            <div class="modal-header">
              <div>
                <div class="card-title" style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                  <span>เอกสารขออนุมัติเปลี่ยนตัว / สลับหน้าที่ผู้คุมสอบ</span>
                  <span class="badge ${alreadyIssued ? 'badge-normal' : 'badge-warning'}">
                    ${isHistory ? `ประวัติเอกสาร (${docNumber})` : (alreadyIssued ? `ส่งตรวจแล้ว (${docNumber})` : `รอส่งตรวจ (${swaps.length} รายการ)`)}
                  </span>
                </div>
                <div style="font-size: 12px; color: var(--text-muted); margin-top: 3px;">
                  เสนอขออนุมัติต่อ: <strong>ผศ.ดร.ณัฐพล แสนคำ</strong> (ผู้ช่วยศาสตราจารย์ ดร.ณัฐพล แสนคำ — ผู้อนุมัติ)
                </div>
              </div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" type="button" aria-label="ปิด">${icon('close', 14)}</button>
            </div>

            <div class="modal-body" style="display: flex; flex-direction: column; gap: 12px; max-height: 70vh; overflow-y: auto;">
              ${!isHistory ? `
                <!-- แผงจัดการรายการในใบสลับตัว (เอาออกทีละรายการหรือล้างทั้งหมด กรณีทดสอบ/สลับผิด) -->
                <div class="swap-manage-panel">
                  <div class="swap-manage-header">
                    <div>
                      <strong>รายการในใบสลับตัว (${swaps.length} รายการ)</strong>
                      <div style="font-size: 11.5px; color: var(--text-muted);">
                        กรณีทดสอบหรือสลับผิด สามารถกดเอาออกทีละรายการ หรือล้างใบสลับทั้งหมดได้
                      </div>
                    </div>
                    ${swaps.length > 0 ? `
                      <button class="btn btn-ghost btn-sm swap-clear-btn" id="btn-clear-pending-swaps-modal" type="button">
                        ล้างใบสลับทั้งหมด
                      </button>
                    ` : ''}
                  </div>
                  ${swaps.length > 0 ? `
                    <div class="swap-manage-list">
                      ${swaps.map((sw, i) => `
                        <div class="swap-manage-item">
                          <div class="swap-manage-item-text">
                            <span class="swap-manage-index">${i + 1}.</span>
                            <span class="badge badge-normal" style="font-size: 10.5px; padding: 1px 6px;">${swapTypeText(sw.type)}</span>
                            <span>
                              <strong>${sw.sessionId || ''}</strong>:
                              ${sw.type === 'SWAP'
                                ? `${sw.fromProctorName} ⇄ ${sw.toProctorName}`
                                : (sw.type === 'MOVE'
                                  ? `${sw.fromProctorName} (${sw.fromRoomLabel} → ${sw.toRoomLabel})`
                                  : `${sw.fromProctorName} → ${sw.toProctorName}`)}
                            </span>
                          </div>
                          <button
                            class="btn btn-ghost btn-sm swap-remove-item-btn"
                            type="button"
                            data-action="remove-pending-swap"
                            data-swap-id="${sw.id}"
                            title="เอารายการนี้ออกจากใบสลับตัว"
                          >
                            เอาออก
                          </button>
                        </div>
                      `).join('')}
                    </div>
                  ` : `
                    <div style="font-size: 12.5px; color: var(--text-muted); padding: 8px 0;">ไม่มีรายการสลับตัวค้างอยู่แล้ว</div>
                  `}
                </div>

                <div class="swap-doc-modal-note-bar">
                  <label for="input-swap-doc-note" style="font-size: 12.5px; font-weight: 700; color: var(--brand-purple); display: block; margin-bottom: 4px;">
                    หมายเหตุ / เหตุผลประกอบในบันทึกข้อความ (แก้ไขได้ก่อนพิมพ์หรือส่งตรวจ):
                  </label>
                  <input
                    type="text"
                    id="input-swap-doc-note"
                    class="form-input"
                    value="${String(note).replace(/"/g, '&quot;')}"
                    placeholder="เช่น เพื่อความเหมาะสมและสอดคล้องกับภารกิจของกรรมการกำกับการสอบ..."
                  >
                </div>
              ` : `
                <!-- แถบเลือกดู / ลบประวัติเอกสารใบเซ็นสลับ -->
                <div class="swap-manage-panel">
                  <div class="swap-manage-header">
                    <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap; flex: 1;">
                      <strong style="font-size: 13px;">ประวัติใบเซ็นสลับ (${historyList.length} ฉบับ):</strong>
                      ${historyList.length > 0 ? `
                        <select id="select-swap-doc-history" class="form-select" style="max-width: 320px; padding: 5px 10px; font-size: 12.5px;">
                          ${historyList.map(d => `
                            <option value="${d.id}" ${activeHistoryDoc && d.id === activeHistoryDoc.id ? 'selected' : ''}>
                              ${d.docNumber} — ${d.swaps?.length || 0} รายการ (${formatThaiDate((d.issuedAt || '').slice(0, 10))})
                            </option>
                          `).join('')}
                        </select>
                      ` : ''}
                    </div>
                    <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                      ${activeHistoryDoc ? `
                        <button class="btn btn-ghost btn-sm swap-clear-btn" id="btn-delete-swap-doc-history" data-doc-id="${activeHistoryDoc.id}" type="button" title="ลบเอกสารใบเซ็นสลับฉบับนี้ออกจากประวัติ">
                          ${icon('trash', 13)} ลบฉบับนี้
                        </button>
                      ` : ''}
                      ${historyList.length > 1 ? `
                        <button class="btn btn-ghost btn-sm swap-clear-btn" id="btn-clear-swap-doc-history" type="button" title="ล้างประวัติเอกสารใบเซ็นสลับทั้งหมด (กรณีทดสอบ)">
                          ล้างประวัติทั้งหมด
                        </button>
                      ` : ''}
                    </div>
                  </div>
                </div>
              `}

              <div class="swap-doc-preview-frame" id="swap-doc-preview-inner">
                ${renderSwapMemoDocumentHtml({
                  swaps,
                  docNumber,
                  issuedDate,
                  note,
                  settings: appState.settings
                })}
              </div>
            </div>

            <div class="modal-footer" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
              <button class="btn btn-secondary btn-sm" id="btn-print-swap-memo" type="button" ${swaps.length === 0 ? 'disabled' : ''}>
                ${icon('print', 14)} พิมพ์ / บันทึก PDF ใบเซ็นสลับ
              </button>
              <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
                <button class="btn btn-secondary btn-sm" id="btn-close-modal" type="button">ปิดหน้าต่าง</button>
                ${!isHistory && swaps.length > 0 ? (alreadyIssued ? `
                  <button class="btn btn-primary btn-sm" id="btn-close-modal-ready" type="button">
                     ส่งตรวจแล้ว — กลับไปกดยืนยันตาราง
                  </button>
                ` : `
                  <button class="btn btn-accent btn-sm" id="btn-mark-swap-doc-issued" type="button">
                     ยืนยันส่งใบเซ็นสลับให้ตรวจสอบแล้ว (ปลดล็อกยืนยันตาราง)
                  </button>
                `) : ''}
              </div>
            </div>
          </div>
        </div>
      `;
    }

    // Modal: KPI 3 - สถานะความคืบหน้าการจัดตาราง (คำนวณสดจาก appState เสมอ)
    if (this.activeModal.type === 'modal-kpi-schedule-status') {
      const useConfirmed = Boolean(this.activeModal.data?.useConfirmed);
      const modalAssigns = useConfirmed ? (appState.confirmedAssignments || []) : (appState.assignments || []);
      const liveVal = validateSchedule({
        assignments: modalAssigns,
        allocations: appState.allocations,
        sessions: appState.sessions,
        proctors: appState.proctors,
        rooms: appState.rooms,
        unavailabilities: appState.unavailabilities,
        settings: appState.settings
      });
      const liveTotalSlots = this.getTotalRequiredSlots();
      const liveAssignedSlots = modalAssigns.length;
      const liveIsComplete = liveAssignedSlots >= liveTotalSlots && liveVal.isValid;
      const stateForModal = useConfirmed
        ? { ...appState, assignments: modalAssigns }
        : appState;
      return renderKpiScheduleStatusModal(stateForModal, {
        valResult: liveVal,
        totalSlots: liveTotalSlots,
        assignedSlots: liveAssignedSlots,
        isComplete: liveIsComplete,
        useConfirmed
      });
    }

    // Modal: KPI 4 - รายงานการตรวจสอบกฎ (คำนวณสดจาก appState เสมอ)
    if (this.activeModal.type === 'modal-kpi-rules-audit') {
      const useConfirmed = this.activeModal.data?.useConfirmed !== false;
      const modalAssigns = useConfirmed ? (appState.confirmedAssignments || []) : (appState.assignments || []);
      const liveVal = validateSchedule({
        assignments: modalAssigns,
        allocations: appState.allocations,
        sessions: appState.sessions,
        proctors: appState.proctors,
        rooms: appState.rooms,
        unavailabilities: appState.unavailabilities,
        settings: appState.settings
      });
      return renderKpiRulesAuditModal(appState, liveVal);
    }

    // Modal: ผังห้องสอบใหญ่และปรับแต่งสถานะที่นั่ง (Interactive Large Seating Plan)
    if (this.activeModal.type === 'room-floorplan' || this.activeModal.type === 'large-room-floorplan') {
      const room = (appState.rooms || []).find(r => r.id === this.activeModal.roomId || r.roomCode === this.activeModal.roomId || r.code === this.activeModal.roomId) || appState.rooms[0];
      if (room) {
        return this.renderLargeRoomFloorplanModal(room.id);
      }
    }

    // Modal: ปรับความจุและเลื่อนเลขที่นั่งสอบอัตโนมัติ (ตามรูปที่ 3)
    if (this.activeModal.type === 'capacity-adjustment') {
      return this.renderCapacityAdjustmentModal();
    }

    return '';
  }

  // --- ผังห้องสอบใหญ่และปรับแต่งสถานะที่นั่ง (Interactive Large Seating Plan - มีแค่ผังใหญ่สบายตา) ---
  renderLargeRoomFloorplanModal(roomId) {
    const room = (appState.rooms || []).find(r => r.id === roomId || r.roomCode === roomId || r.code === roomId) || appState.rooms[0];
    if (!room) return '';

    // Auto-heal check: หากห้องเคยสูญเสียโต๊ะเดิมไปเนื่องจากบั๊กการบันทึก ให้กู้คืนผังเดิมครบถ้วน 100%
    const cfg = (REAL_EXAM_ROOM_CONFIGS || []).find(c => c.code === (room.roomCode || room.code || room.id));
    if (cfg && cfg.blocks && room.blocks) {
      let curCount = 0;
      room.blocks.forEach(b => { if (b.columns) b.columns.forEach(col => curCount += col.length); });
      if (curCount < cfg.capacity) {
        const restoredBlocks = JSON.parse(JSON.stringify(cfg.blocks));
        let curDesks = [];
        room.blocks.forEach(b => { if (b.columns) b.columns.forEach(col => curDesks.push(...col)); });
        let defDesks = [];
        cfg.blocks.forEach(b => { if (b.columns) b.columns.forEach(col => defDesks.push(...col)); });
        const addedDesks = curDesks.filter(d => !defDesks.includes(d));
        if (addedDesks.length > 0) {
          const lastBlock = restoredBlocks[restoredBlocks.length - 1];
          lastBlock.columns[lastBlock.columns.length - 1].push(...addedDesks);
        }
        room.blocks = restoredBlocks;
        room.capacity = defDesks.length + addedDesks.length;
      }
    }

    room.disabledSeats = room.disabledSeats || [];
    room.accessibleSeats = room.accessibleSeats || [];

    const disabledSet = new Set(room.disabledSeats);
    const accessibleSet = new Set(room.accessibleSeats);
    const totalCap = room.capacity || 0;
    const disabledCount = disabledSet.size;
    const accessibleCount = accessibleSet.size;
    const usableCount = Math.max(0, totalCap - disabledCount);

    const roomCode = room.roomCode || room.code || room.id;
    const officialName = room.officialName || room.name;
    const floor = room.floor || 1;
    const pCount = totalCap >= 70 ? 3 : 2;

    const isFrontBoth = room.doorPosition === 'front-both';
    const isRightSide = room.doorPosition === 'right-side-two' || room.doorPosition === 'right-side';
    const isLeftSide = room.doorPosition === 'left-side-two' || room.doorPosition === 'left-side';

    // Helper to calculate seat number offset if capacity or start seat was changed
    let baseMinSeat = 1;
    if (room.rows && room.rows.length > 0) {
      const allS = [];
      room.rows.forEach(r => {
        if (r.left) allS.push(...r.left);
        if (r.right) allS.push(...r.right);
      });
      if (allS.length > 0) baseMinSeat = Math.min(...allS);
    } else if (room.blocks && room.blocks.length > 0) {
      const allS = [];
      room.blocks.forEach(b => {
        if (b.columns) b.columns.forEach(col => allS.push(...col));
      });
      if (allS.length > 0) baseMinSeat = Math.min(...allS);
    }
    const curStart = room.seatStart !== undefined ? room.seatStart : baseMinSeat;
    const seatOffset = curStart - baseMinSeat;

    // Helper to render interactive seat workstation node with permanent data-desk-id and real-time active sequential numbering
    let activeSeatSeq = curStart;
    const renderInteractiveSeatNode = (rawSeat, bIdx, cIdx, sIdx, side) => {
      const deskId = Number(rawSeat);
      const isDisabled = disabledSet.has(deskId);
      const isAccessible = accessibleSet.has(deskId);
      const statusCls = isDisabled ? 'seat-status-disabled' : (isAccessible ? 'seat-status-accessible' : 'seat-status-normal');
      const nodeIcon = isDisabled ? icon('ban', 14) : (isAccessible ? icon('star', 14) : icon('monitor', 14));
      const badgeText = isDisabled ? 'ปิด' : (isAccessible ? 'พิเศษ' : 'ปกติ');
      const assignedSeat = isDisabled ? '' : String(activeSeatSeq++);
      const displayText = isDisabled ? '—' : assignedSeat;

      return `
        <div class="interactive-seat-node ${statusCls}" 
             draggable="true" 
             data-desk-id="${deskId}" 
             data-seat="${assignedSeat}" 
             data-room-id="${room.id}"
             ${bIdx !== undefined ? `data-block-idx="${bIdx}"` : ''}
             ${cIdx !== undefined ? `data-col-idx="${cIdx}"` : ''}
             ${sIdx !== undefined ? `data-seat-idx="${sIdx}"` : ''}
             ${side ? `data-side="${side}"` : ''}
             title="${isDisabled ? `โต๊ะตัวที่ ${deskId} (ปิดการใช้งาน / ชำรุด — คลิกเพื่อเปิดใช้งาน)` : `ที่นั่งสอบ #${assignedSeat} [โต๊ะที่ ${deskId}] (ลากเพื่อสลับตำแหน่ง | คลิกซ้าย: รายละเอียด | คลิกขวา: เมนู)`}">
          <div class="seat-node-top">
            <span class="seat-node-icon">${nodeIcon}</span>
            <span class="seat-node-badge">${badgeText}</span>
          </div>
          <div class="seat-node-num" style="${isDisabled ? 'color: #DC2626; font-weight: 800;' : ''}">${displayText}</div>
        </div>
      `;
    };

    // Render physical layout diagrams matching the official 10-room PDF while preserving 100% of drag/drop, add, special & disable functions
    const adminWalkwayDownArrow = `<svg class="pdf-walkway-arrow" width="14" height="22" viewBox="0 0 14 22" fill="none" aria-hidden="true"><path d="M5 1H9V13H13L7 20.5L1 13H5V1Z" fill="#F1F5F9" stroke="#94A3B8" stroke-width="1.1"/></svg>`;
    const adminWalkwayRightArrow = `<svg class="pdf-row-arrow" width="18" height="12" viewBox="0 0 18 12" fill="none" aria-hidden="true"><path d="M1 4H11V1L17 6L11 11V8H1V4Z" fill="#F1F5F9" stroke="#94A3B8" stroke-width="1.1"/></svg>`;
    const adminSideDoorRail = (side) => `
      <div class="pdf-side-wall-rail is-${side}" style="display: flex; flex-direction: column; justify-content: space-between; align-items: center; padding: 16px 5px; border-${side === 'left' ? 'right' : 'left'}: 2px solid #94A3B8; background: #F8FAFC; flex-shrink: 0; gap: 16px;">
        <div class="pdf-side-door-tag" style="writing-mode: vertical-rl; font-size: 10.5px; font-weight: 700; color: #92400E; background: #FEF3C7; border: 1px solid #F59E0B; border-radius: 4px; padding: 6px 3px; white-space: nowrap;">ประตูทางเข้า/ออก</div>
        <div class="pdf-side-door-tag" style="writing-mode: vertical-rl; font-size: 10.5px; font-weight: 700; color: #92400E; background: #FEF3C7; border: 1px solid #F59E0B; border-radius: 4px; padding: 6px 3px; white-space: nowrap;">ประตูทางเข้า/ออก</div>
      </div>
    `;

    let desksHtml = '';

    if (room.layoutType === 'trapezoid-rows' && room.rows) {
      // 17201: หงส์พันธ์ สโลปใหญ่ 80 ที่นั่ง (6 แถว แถวละ 8-20 ที่นั่ง)
      desksHtml = `
        <div class="trapezoid-interactive-wrapper admin-pdf-rows-layout" style="display: flex; flex-direction: column; gap: 8px; align-items: center; width: 100%; margin: 10px 0;">
          ${room.rows.map((r, rIdx) => `
            <div class="interactive-row-wrapper" data-row-idx="${rIdx}" style="display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%;">
              <div style="font-size: 11.5px; color: #64748B; width: 46px; text-align: right; font-weight: 700; white-space: nowrap;">แถวที่ ${r.rowNum}</div>
              ${adminWalkwayRightArrow}
              <div class="interactive-seat-col col-seat-list admin-pdf-row-group" data-row-idx="${rIdx}" data-side="left" style="display: flex; gap: 0; padding: 0; border-radius: 0; border: 1px dashed transparent;">
                ${r.left.map((s, sIdx) => renderInteractiveSeatNode(s, undefined, undefined, sIdx, 'left')).join('')}
              </div>
              <div style="min-width: 24px; text-align: center; font-size: 10px; color: #94A3B8; font-weight: 600;">ทางเดิน</div>
              <div class="interactive-seat-col col-seat-list admin-pdf-row-group" data-row-idx="${rIdx}" data-side="right" style="display: flex; gap: 0; padding: 0; border-radius: 0; border: 1px dashed transparent;">
                ${r.right.map((s, sIdx) => renderInteractiveSeatNode(s, undefined, undefined, sIdx, 'right')).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      `;
    } else if ((room.layoutType === 'grid-rows' || room.layoutType === 'staggered-rows') && room.rows) {
      // 17205 (สุตปัญญา 40 ที่นั่ง สับหว่าง) / 17206 (วงษ์แก้ว 40 ที่นั่ง 5 แถว)
      desksHtml = `
        <div class="admin-pdf-rows-layout" style="display: flex; flex-direction: column; gap: 10px; align-items: center; width: 100%; margin: 10px 0;">
          ${room.rows.map((r, rIdx) => `
            <div class="interactive-row-wrapper" data-row-idx="${rIdx}" style="display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%;">
              <div style="font-size: 12px; color: #64748B; width: 52px; text-align: right; font-weight: 700; white-space: nowrap;">แถวที่ ${r.rowNum}</div>
              <div style="width: 18px; display: inline-flex; justify-content: center;">${r.left ? adminWalkwayRightArrow : ''}</div>
              ${r.left ? `
                <div class="interactive-seat-col col-seat-list admin-pdf-row-group" data-row-idx="${rIdx}" data-side="left" style="display: flex; gap: 0; padding: 0; border-radius: 0; border: 1px dashed transparent;">
                  ${r.left.map((s, sIdx) => renderInteractiveSeatNode(s, undefined, undefined, sIdx, 'left')).join('')}
                </div>
              ` : `
                <div style="display: flex; gap: 0; visibility: hidden;" aria-hidden="true">
                  <div style="width: 216px; height: 46px;"></div>
                </div>
              `}
              <div style="min-width: 34px; display: inline-flex; justify-content: center;">${r.right ? adminWalkwayRightArrow : ''}</div>
              ${r.right ? `
                <div class="interactive-seat-col col-seat-list admin-pdf-row-group" data-row-idx="${rIdx}" data-side="right" style="display: flex; gap: 0; padding: 0; border-radius: 0; border: 1px dashed transparent;">
                  ${r.right.map((s, sIdx) => renderInteractiveSeatNode(s, undefined, undefined, sIdx, 'right')).join('')}
                </div>
              ` : `
                <div style="display: flex; gap: 0; visibility: hidden;" aria-hidden="true">
                  <div style="width: 216px; height: 46px;"></div>
                </div>
              `}
            </div>
          `).join('')}
        </div>
      `;
    } else if (room.blocks && room.blocks.length > 0) {
      // 17108, 17109, 17110, 17111, 17211, 17212, 17213 (ผังคอลัมน์ติดกันพร้อมทางเดินและลูกศร ↓ ตามแบบ PDF)
      const isRoom9BottomAlign = room.roomCode === '17212' || room.id === 'R09';
      let adminRowNum = 1;
      const renderAdminWalkway = () => `
        <div class="pdf-walkway-lane admin-pdf-walkway" title="ทางเดิน" style="display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: 28px 2px 34px 2px; min-width: 28px; flex-shrink: 0;">
          ${adminWalkwayDownArrow}
          ${adminWalkwayDownArrow}
        </div>
      `;
      desksHtml = `
        <div class="interactive-blocks-container admin-pdf-blocks-container ${isRoom9BottomAlign ? 'is-bottom-aligned' : ''}" style="display: flex; justify-content: center; align-items: ${isRoom9BottomAlign ? 'flex-end' : 'stretch'}; gap: 8px; width: 100%; margin: 10px 0; flex-wrap: nowrap;">
          ${room.blocks.map((block, bIdx) => `
            ${renderAdminWalkway()}
            <div class="interactive-block-wrapper admin-pdf-block-unit" data-block-idx="${bIdx}" style="display: flex; flex-direction: column; align-items: stretch; border: none; padding: 0; border-radius: 0; background: transparent; box-shadow: none;">
              <div style="display: flex; gap: 0;">
                ${block.columns.map((col, cIdx) => {
                  const colLabel = `แถวที่ ${adminRowNum++}`;
                  return `
                    <div class="interactive-seat-col admin-pdf-seat-col" data-block-idx="${bIdx}" data-col-idx="${cIdx}" style="display: flex; flex-direction: column; align-items: stretch; gap: 0; min-width: 58px; min-height: 80px; padding: 0; border-radius: 0; background: transparent; border: 1px dashed transparent; transition: all 0.2s;">
                      <div style="font-size: 11px; color: #64748B; font-weight: 700; text-align: center; padding: 0 2px 5px 2px; white-space: nowrap;">${colLabel}</div>
                      <div class="col-seat-list admin-pdf-col-list" style="display: flex; flex-direction: column; gap: 0; width: 100%; align-items: stretch;">
                        ${col.map((s, sIdx) => renderInteractiveSeatNode(s, bIdx, cIdx, sIdx)).join('')}
                      </div>
                      <button type="button" class="btn btn-sm btn-col-add-seat" data-block-idx="${bIdx}" data-col-idx="${cIdx}" title="เพิ่มที่นั่งต่อท้ายคอลัมน์นี้" style="margin-top: 6px; font-size: 10px; padding: 3px 4px; border-radius: 4px; background: #FFFFFF; border: 1px dashed #94A3B8; color: #475569; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 2px; width: 100%;">
                        <span>+ เพิ่ม</span>
                      </button>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          `).join('')}
          ${isLeftSide ? renderAdminWalkway() : ''}
        </div>
      `;
    } else {
      // Fallback
      const sStart = room.seatStart || 1;
      const sEnd = room.seatEnd || (sStart + totalCap - 1);
      const seatsArr = [];
      for (let s = sStart; s <= sEnd; s++) seatsArr.push(s);
      desksHtml = `
        <div class="interactive-blocks-container col-seat-list" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(52px, 1fr)); gap: 8px; padding: 12px; max-width: 650px; margin: 0 auto; width: 100%;">
          ${seatsArr.map((s, sIdx) => renderInteractiveSeatNode(s, 0, 0, sIdx)).join('')}
        </div>
      `;
    }

    return `
      <div class="modal-overlay" style="position: fixed; inset: 0; background: rgba(15, 23, 42, 0.72); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; z-index: 99999; padding: 24px 20px; overflow-y: auto;">
        <div class="modal-content" style="background: #FFFFFF; border-radius: 12px; width: 92vw; max-width: 1040px; height: 88vh; max-height: 88vh; display: flex; flex-direction: column; box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.35); border: 1px solid var(--border-subtle); overflow: hidden; margin: auto;">
          
          <!-- Modal Header -->
          <div class="modal-header" style="padding: 14px 22px; border-bottom: 1px solid var(--border-subtle); display: flex; justify-content: space-between; align-items: center; background: #F8FAFC; flex-shrink: 0;">
            <div>
              <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                <span style="display: inline-flex; color: var(--text-muted);">${icon('room', 20)}</span>
                <h3 style="margin: 0; font-size: 18px; font-weight: 800; color: var(--text-main);">
                  ผังที่นั่งสอบห้อง ${roomCode} : ${officialName}
                </h3>
                <span class="badge" style="background: #E2E8F0; color: #475569; font-size: 11px; padding: 2px 7px;">ชั้น ${floor}</span>
                <span class="badge" style="${pCount === 3 ? 'background: #FEF3C7; color: #92400E;' : 'background: #DCFCE7; color: #166534;'} font-size: 11px; padding: 2px 7px;">กรรมการ ${pCount} คน</span>
              </div>
              <div id="modal-floorplan-subtitle" style="font-size: 12px; color: var(--text-muted); margin-top: 3px;">
                ความจุ <strong style="color: #15803D;" id="hdr-usable-cap">${usableCount}</strong> / <span id="hdr-total-cap">${totalCap}</span> ที่นั่ง • ช่วงเลขที่นั่ง: <strong style="color: var(--primary-700);">${curStart} - ${usableCount > 0 ? (curStart + usableCount - 1) : curStart}</strong> • ${room.building || 'อาคาร 17'}
              </div>
            </div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-modal-reset-room-floorplan" style="font-size: 11.5px; font-weight: 700; padding: 5px 11px; border-radius: 6px; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; background: #FFFFFF; border: 1px solid var(--border-subtle); color: #B91C1C;" title="คืนค่าผังโต๊ะของห้องนี้เป็นผังมาตรฐานเริ่มต้น (ป้องกันโต๊ะสูญหาย)">
                <span>↺</span>
                <span>คืนค่าผังเดิม</span>
              </button>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-modal-resequence-seats" style="font-size: 11.5px; font-weight: 700; padding: 5px 11px; border-radius: 6px; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; background: #FFFFFF; border: 1px solid var(--border-subtle);" title="จัดเรียงเลขที่นั่งโต๊ะที่พร้อมใช้ใหม่ เริ่มนับ 1 ที่โต๊ะแรก">
                
                <span>เรียงเลขที่นั่ง 1..N</span>
              </button>
              <button type="button" class="btn btn-primary btn-sm" id="btn-modal-add-seat-top" style="background: #16A34A !important; border: 1px solid #15803D !important; font-weight: 700; font-size: 12px; padding: 5px 12px; border-radius: 6px; box-shadow: 0 1px 3px rgba(22,163,74,0.3); cursor: pointer; display: inline-flex; align-items: center; gap: 5px;">
                
                <span>เพิ่มที่นั่งสอบ</span>
              </button>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-close-room-floorplan-modal" aria-label="ปิด" title="ปิดหน้าต่าง" style="min-width: 34px; height: 34px; padding: 0; border-radius: 6px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; justify-content: center;">
                ${icon('close', 14)}
              </button>
            </div>
          </div>

          <!-- แถบควบคุมและรายละเอียดที่นั่ง (ปักหมุดด้านบนตลอดเวลา เลื่อนลงล่างก็กดลบ/เปลี่ยนสถานะได้ทันที) -->
          <div style="padding: 10px 22px; border-bottom: 1px solid var(--border-subtle); background: #FFFFFF; flex-shrink: 0;">
            <div id="seat-detail-container" style="background: #F8FAFC; border: 1px solid #CBD5E1; border-radius: 8px; padding: 10px 16px; display: flex; flex-direction: column; justify-content: center; gap: 8px; min-height: 48px;">
              <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                <div style="font-size: 12.5px; color: #475569; display: flex; align-items: center; gap: 8px;">
                  <span>คลิกซ้ายที่นั่งเพื่อดูรายละเอียด/เลื่อนตำแหน่ง/ลบ หรือ <strong>ลากเมาส์ (Drag & Drop)</strong> เพื่อสลับตำแหน่งได้อย่างอิสระ</span>
                </div>
                <div style="display: flex; align-items: center; gap: 10px; font-size: 12px; color: #64748B;">
                  <span>ปกติ</span>
                  <span>ปิดที่นั่ง</span>
                  <span>ที่นั่งพิเศษ</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Modal Body (พื้นที่เลื่อนดูผังที่นั่งสอบ) -->
          <div class="modal-body" style="padding: 14px 22px; overflow-y: auto; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column;">

            <!-- กล่องผังที่นั่งใหญ่ (ตามแบบ PDF + ประตูผนังจริง) -->
            <div class="admin-pdf-room-box" style="background: #FFFFFF; border: 1.5px solid #CBD5E1; border-radius: 10px; box-shadow: 0 1px 3px rgba(0,0,0,0.03); flex: 0 0 auto; display: flex; flex-direction: column; width: 100%; box-sizing: border-box;">
              
              <!-- ผนังหน้าห้อง: จอโปรเจคเตอร์ & ประตูหน้าห้อง (สำหรับห้อง 1-4) -->
              <div style="display: flex; justify-content: space-between; align-items: center; min-height: 46px; padding: 8px 16px; border-bottom: 2px solid #94A3B8; background: #F8FAFC; gap: 10px; border-radius: 8px 8px 0 0;">
                <div style="flex: 1 1 0%; display: flex; justify-content: flex-start;">
                  ${isFrontBoth ? `<div class="door-badge" style="font-size: 11px; padding: 4px 10px; background: #FEF3C7; border: 1px solid #F59E0B; color: #92400E; border-radius: 5px; font-weight: 700; white-space: nowrap;">ประตูทางเข้า/ออก</div>` : ''}
                </div>
                <div style="background: #E2E8F0; border: 1px solid #CBD5E1; color: #334155; padding: 6px 26px; border-radius: 4px; font-weight: 800; font-size: 13px; display: inline-flex; align-items: center; gap: 7px; white-space: nowrap;">
                  <span>${icon('monitor', 14)}</span>
                  <span>จอโปรเจคเตอร์</span>
                </div>
                <div style="flex: 1 1 0%; display: flex; justify-content: flex-end;">
                  ${isFrontBoth ? `<div class="door-badge" style="font-size: 11px; padding: 4px 10px; background: #FEF3C7; border: 1px solid #F59E0B; color: #92400E; border-radius: 5px; font-weight: 700; white-space: nowrap;">ประตูทางเข้า/ออก</div>` : ''}
                </div>
              </div>

              <!-- พื้นที่ผังโต๊ะพร้อมผนังประตูซ้าย/ขวาตามห้องจริง -->
              <div style="display: flex; align-items: stretch; width: 100%; box-sizing: border-box;">
                ${isLeftSide ? adminSideDoorRail('left') : ''}
                <div style="flex: 1 1 auto; min-width: 0; overflow-x: auto; padding: 14px 12px; display: flex; justify-content: center; align-items: flex-start;">
                  ${desksHtml}
                </div>
                ${isRightSide ? adminSideDoorRail('right') : ''}
              </div>
            </div>

          </div>

          <!-- Modal Footer (สรุปและปุ่มบันทึกซิงค์ข้อมูล) -->
          <div class="modal-footer" style="padding: 12px 22px; border-top: 1px solid var(--border-subtle); display: flex; justify-content: space-between; align-items: center; background: #F8FAFC; flex-shrink: 0; flex-wrap: wrap; gap: 10px;">
            <div style="font-size: 13px;">
              <strong style="color: var(--text-main);">สถานะห้อง:</strong>
              <span style="margin-left: 6px; color: #15803D; font-weight: 700;">พร้อมใช้ <span id="summary-floorplan-usable">${usableCount}</span> / <span id="summary-floorplan-total">${totalCap}</span> ที่</span>
              <span id="summary-floorplan-badges" style="margin-left: 6px;">
                ${disabledCount > 0 ? `<span class="badge" style="background: #FEE2E2; color: #991B1B; font-weight: 700;">ปิด ${disabledCount} ที่</span>` : ''}
                ${accessibleCount > 0 ? `<span class="badge" style="background: #DBEAFE; color: #1E40AF; font-weight: 700; margin-left: 4px;">ที่นั่งพิเศษ ${accessibleCount} ที่</span>` : ''}
              </span>
            </div>

            <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-print-room-plan-modal" data-room-id="${room.id}" style="font-size: 12px;">
                ${icon('print', 14)} พิมพ์ผังที่นั่งห้องนี้ (A4)
              </button>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-print-room-slips-modal" data-room-id="${room.id}" style="font-size: 12px;">
                ${icon('id-card', 14)} พิมพ์บัตรประจำตัวที่นั่งเฉพาะห้องนี้
              </button>
              <button type="button" class="btn btn-primary btn-save-confirm btn-sm" id="btn-save-floorplan-custom" data-room-id="${room.id}">
                ยืนยันและซิงค์ข้อมูลห้อง
              </button>
            </div>
          </div>

        </div>
      </div>
    `;
  }

  renderCapacityAdjustmentModal() {
    const rooms = (appState.rooms || []).slice().sort((a, b) => {
      const codeA = a.roomCode || a.code || a.id;
      const codeB = b.roomCode || b.code || b.id;
      return codeA.localeCompare(codeB, undefined, { numeric: true });
    });

    const activeRooms = rooms.filter(r => r.isActive !== false);
    const totalCap = activeRooms.reduce((s, r) => s + (r.capacity || 0), 0);
    const totalProctors = activeRooms.reduce((s, r) => s + ((r.capacity || 0) >= 70 ? 3 : 2), 0);
    const minSeat = activeRooms.length > 0 ? (activeRooms[0].seatStart || 1) : 1;
    const maxSeat = activeRooms.length > 0 ? (activeRooms[activeRooms.length - 1].seatEnd || totalCap) : totalCap;

    return `
      <div class="modal-overlay" style="position: fixed; inset: 0; background: rgba(15, 23, 42, 0.7); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; z-index: 9999; padding: 16px; overflow-y: auto;">
        <div class="modal-content" style="background: #FFFFFF; border-radius: 12px; width: 100%; max-width: 980px; height: 90vh; max-height: 90vh; display: flex; flex-direction: column; box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.35); border: 1px solid var(--border-subtle); overflow: hidden; margin: auto;">
          
          <!-- Modal Header -->
          <div class="modal-header" style="padding: 14px 22px; border-bottom: 1px solid var(--border-subtle); display: flex; justify-content: space-between; align-items: center; background: #F8FAFC; flex-shrink: 0;">
            <div>
              <div style="display: flex; align-items: center; gap: 8px;">
                
                <h3 style="margin: 0; font-size: 17.5px; font-weight: 800; color: var(--text-main);">
                  ปรับความจุและคำนวณเลื่อนเลขที่นั่งสอบอัตโนมัติ
                </h3>
              </div>
              <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
                ระบบคำนวณและเลื่อน (Shift) ลำดับเลขที่นั่งสอบของห้องถัดไปอัตโนมัติเมื่อปรับจำนวนที่นั่ง
              </div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-cap-modal" style="padding: 5px 12px; border-radius: 6px; font-weight: 700; cursor: pointer;">
              ปิด
            </button>
          </div>

          <!-- Modal Body (เลื่อนลงได้อย่างราบรื่น 100%) -->
          <div class="modal-body" style="padding: 16px 22px; overflow-y: auto; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 12px;">
            
            <!-- แถบควบคุมทางลัดและเลขเริ่มต้นแบบกะทัดรัด -->
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; background: #F1F5F9; padding: 10px 14px; border-radius: 8px; border: 1px solid var(--border-subtle); flex-shrink: 0;">
              <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                <span style="font-size: 12px; font-weight: 700; color: #475569;">ทางลัดผังสอบ:</span>
                <button type="button" class="btn btn-secondary btn-sm btn-cap-preset" data-preset="standard" style="background: #FFFFFF; font-size: 12px; padding: 4px 10px; border-radius: 6px; font-weight: 600; cursor: pointer;">
                  ↺ มาตรฐานเดิม (10 ห้อง 520 ที่นั่ง)
                </button>
                <button type="button" class="btn btn-secondary btn-sm btn-cap-preset" data-preset="floor1" style="background: #FFFFFF; font-size: 12px; padding: 4px 10px; border-radius: 6px; font-weight: 600; cursor: pointer;">
                  ⊞ เฉพาะชั้น 1 (4 ห้อง 210 ที่นั่ง)
                </button>
                <button type="button" class="btn btn-secondary btn-sm btn-cap-preset" data-preset="floor2" style="background: #FFFFFF; font-size: 12px; padding: 4px 10px; border-radius: 6px; font-weight: 600; cursor: pointer;">
                  ⊞ เฉพาะชั้น 2 (6 ห้อง 310 ที่นั่ง)
                </button>
              </div>
              <div style="display: flex; align-items: center; gap: 8px;">
                <span style="font-size: 12px; font-weight: 700; color: #92400E;">เลขเริ่มต้น:</span>
                <input type="number" id="input-start-seat-num" value="${minSeat || 1}" min="1" max="99999" style="width: 75px; padding: 4px 8px; font-size: 13px; font-weight: 800; text-align: center; border-radius: 6px; border: 1.5px solid #F59E0B; background: #FFFBEB; color: #78350F;">
              </div>
            </div>

            <!-- กล่องตารางห้องสอบ 10 ห้อง ที่เลื่อนดูได้อย่างชัดเจน -->
            <div class="table-wrapper" style="border: 1px solid var(--border-subtle); border-radius: 8px; overflow-y: auto; flex: 1 1 auto; min-height: 220px; background: #FFFFFF; box-shadow: inset 0 1px 3px rgba(0,0,0,0.03);">
              <table class="data-table" id="table-adjust-capacity" style="margin: 0; width: 100%; border-collapse: separate; border-spacing: 0;">
                <thead style="position: sticky; top: 0; z-index: 5; background: #F8FAFC;">
                  <tr style="border-bottom: 1.5px solid #E2E8F0;">
                    <th style="padding: 10px 14px; width: 28%; font-size: 12.5px; font-weight: 700; color: #475569; background: #F8FAFC; border-bottom: 1.5px solid #E2E8F0;">ห้องสอบ</th>
                    <th style="padding: 10px 10px; width: 12%; text-align: center; font-size: 12.5px; font-weight: 700; color: #475569; background: #F8FAFC; border-bottom: 1.5px solid #E2E8F0;">เปิดใช้งาน</th>
                    <th style="padding: 10px 14px; width: 22%; text-align: center; font-size: 12.5px; font-weight: 700; color: #475569; background: #F8FAFC; border-bottom: 1.5px solid #E2E8F0;">ความจุที่นั่ง</th>
                    <th style="padding: 10px 14px; width: 18%; text-align: center; font-size: 12.5px; font-weight: 700; color: #475569; background: #F8FAFC; border-bottom: 1.5px solid #E2E8F0;">ช่วงเลขที่นั่ง (สด)</th>
                    <th style="padding: 10px 10px; width: 10%; text-align: center; font-size: 12.5px; font-weight: 700; color: #475569; background: #F8FAFC; border-bottom: 1.5px solid #E2E8F0;">กรรมการ</th>
                    <th style="padding: 10px 10px; width: 10%; text-align: center; font-size: 12.5px; font-weight: 700; color: #475569; background: #F8FAFC; border-bottom: 1.5px solid #E2E8F0;">โต๊ะทะเบียน</th>
                  </tr>
                </thead>
                <tbody>
                  ${rooms.map((r, idx) => {
                    const isActive = r.isActive !== false;
                    const cap = r.capacity || 0;
                    const pCount = cap >= 70 ? 3 : 2;
                    const disCount = (r.disabledSeats || []).length;
                    const accCount = (r.accessibleSeats || []).length;
                    const usableCap = Math.max(0, cap - disCount);

                    return `
                      <tr class="room-cap-row" data-room-id="${r.id}" data-disabled-count="${disCount}" style="border-bottom: 1px solid #F1F5F9; transition: background 0.15s; ${!isActive ? 'opacity: 0.45; background: #F8FAFC;' : ''}">
                        <td style="padding: 9px 14px;">
                          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                            <span style="font-weight: 800; color: var(--text-main); font-size: 13.5px;">ห้อง ${r.roomCode || r.code || r.id}</span>
                            <span class="badge" style="font-size: 10px; padding: 1px 5px; background: #E2E8F0; color: #475569;">ชั้น ${r.floor || 1}</span>
                            ${disCount > 0 ? `<span class="badge" style="font-size: 10px; padding: 1px 5px; background: #FEE2E2; color: #991B1B; font-weight: 700; border: 1px solid #FCA5A5;">ปิด ${disCount} ที่</span>` : ''}
                            ${accCount > 0 ? `<span class="badge" style="font-size: 10px; padding: 1px 5px; background: #DBEAFE; color: #1E40AF; font-weight: 700; border: 1px solid #BFDBFE;">รองรับผู้พิการ ${accCount} ที่</span>` : ''}
                          </div>
                          <div style="font-size: 11px; color: var(--primary-700); font-weight: 600; margin-top: 1px;">
                            ${r.officialName || r.name}
                          </div>
                        </td>
                        <td style="text-align: center; padding: 9px 10px;">
                          <input type="checkbox" class="toggle-room-active" data-room-id="${r.id}" ${isActive ? 'checked' : ''} style="width: 18px; height: 18px; accent-color: #16A34A; cursor: pointer;">
                        </td>
                        <td style="text-align: center; padding: 9px 14px;">
                          <div style="display: inline-flex; align-items: center; gap: 4px;">
                            <button type="button" class="btn btn-secondary btn-sm btn-cap-step" data-dir="-1" data-room-id="${r.id}" style="width: 28px; height: 28px; padding: 0; font-size: 14px; font-weight: 700; line-height: 1; border-radius: 4px; cursor: pointer;">-</button>
                            <input type="number" class="form-input input-room-capacity" data-room-id="${r.id}" value="${cap}" min="1" max="500" style="width: 65px; height: 28px; text-align: center; font-weight: 800; font-size: 13.5px; padding: 2px 4px; border-radius: 4px; border: 1px solid var(--border-subtle);">
                            <button type="button" class="btn btn-secondary btn-sm btn-cap-step" data-dir="1" data-room-id="${r.id}" style="width: 28px; height: 28px; padding: 0; font-size: 14px; font-weight: 700; line-height: 1; border-radius: 4px; cursor: pointer;">+</button>
                          </div>
                          <div class="usable-cap-note" data-room-id="${r.id}" style="font-size: 11px; margin-top: 3px;">
                            ${disCount > 0 ? `<strong style="color: #15803D;">พร้อมใช้: <span class="usable-cap-val">${usableCap}</span> ที่</strong>` : `<span style="color: #64748B;">พร้อมใช้เต็ม (${cap} ที่)</span>`}
                          </div>
                        </td>
                        <td style="text-align: center; padding: 9px 14px;">
                          <span class="seat-range-display" data-room-id="${r.id}" style="font-weight: 800; font-size: 13px; color: var(--primary-700);">
                            ${isActive ? `${r.seatStart || 1} - ${r.seatEnd || cap}` : '-'}
                          </span>
                        </td>
                        <td style="text-align: center; padding: 9px 10px;">
                          <span class="badge proctors-badge-display" data-room-id="${r.id}" style="${pCount === 3 ? 'background: #FEF3C7; color: #92400E; border: 1px solid #FDE68A;' : 'background: #DCFCE7; color: #166534; border: 1px solid #BBF7D0;'} font-size: 11px; font-weight: 700; padding: 2px 7px;">
                            ${isActive ? `${pCount} คน` : '-'}
                          </span>
                        </td>
                        <td style="text-align: center; padding: 9px 10px;">
                          <span class="desk-display" data-room-id="${r.id}" style="font-size: 11.5px; color: var(--text-muted); font-weight: 600;">
                            ${isActive ? `โต๊ะ ${idx + 1}` : '-'}
                          </span>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>

            <!-- สรุปผลการปรับตั้งค่าแบบกะทัดรัด & ตัวเลือก Re-allocate -->
            ${(() => {
              const totalDis = activeRooms.reduce((s, r) => s + ((r.disabledSeats || []).length), 0);
              const totalUsable = Math.max(0, totalCap - totalDis);
              return `
                <div id="capacity-modal-summary" style="padding: 10px 16px; background: #F8FAFC; border: 1px solid var(--border-subtle); border-radius: 8px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; flex-shrink: 0;">
                  <div style="font-size: 13px;">
                    <strong style="color: var(--text-main);">สรุปผล:</strong>
                    <span id="summary-active-rooms" style="margin-left: 6px; color: #334155;">เปิดสอบ ${activeRooms.length} ห้อง</span> • 
                    <span id="summary-total-cap" style="color: #475569; font-weight: 700;">ความจุโต๊ะรวม ${totalCap} ที่นั่ง</span> • 
                    <span id="summary-usable-cap" style="color: #15803D; font-weight: 800;">พร้อมใช้จริง ${totalUsable} ที่นั่ง${totalDis > 0 ? ` <span style="color: #DC2626; font-size: 11.5px; font-weight: 700;">(ปิด ${totalDis} ที่)</span>` : ''}</span> • 
                    <span id="summary-seat-range" style="color: #1D4ED8; font-weight: 800;">ช่วงเลขที่นั่ง: ${minSeat} - ${maxSeat}</span>
                  </div>
                  <div style="font-size: 13px;">
                    <span style="color: var(--text-muted);">กรรมการคุมสอบรวม:</span>
                    <strong id="summary-total-proctors" style="color: #B45309; font-size: 14px; margin-left: 4px;">${totalProctors} คน</strong>
                  </div>
                </div>
              `;
            })()}

            <label style="display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; cursor: pointer; color: var(--text-muted); margin-top: -4px; flex-shrink: 0;">
              <input type="checkbox" id="chk-auto-reallocate" checked style="width: 15px; height: 15px; accent-color: #16A34A;">
              <span>ปรับเลื่อนเลขที่นั่งของผู้เข้าสอบที่จัดสรรไว้แล้วโดยอัตโนมัติ (Re-allocate examinees)</span>
            </label>

          </div>

          <!-- Modal Footer (ตรึงอยู่ด้านล่างเสมอ) -->
          <div class="modal-footer" style="padding: 12px 22px; border-top: 1px solid var(--border-subtle); display: flex; justify-content: space-between; align-items: center; background: #F8FAFC; flex-shrink: 0;">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-reset-cap-modal-default" style="font-weight: 600; font-size: 12px;">
              ↺ คืนค่ามาตรฐานเดิม (520 ที่นั่ง)
            </button>
            <div style="display: flex; gap: 8px;">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-cap-modal-2" style="font-weight: 600; font-size: 12px;">
                ยกเลิก
              </button>
              <button type="button" class="btn btn-primary btn-sm" id="btn-save-cap-modal" style="background-color: #16A34A !important; border: 1px solid #15803D !important; font-weight: 700; font-size: 12.5px; box-shadow: 0 1px 3px rgba(22,163,74,0.3);">
                บันทึกและคำนวณเลขที่นั่งสอบใหม่ทั้งหมด
              </button>
            </div>
          </div>

        </div>
      </div>
    `;
  }


  };
  const proto = Mixin.prototype;
  for (const key of Object.getOwnPropertyNames(proto)) {
    if (key !== 'constructor') {
      Object.defineProperty(AppViewClass.prototype, key, Object.getOwnPropertyDescriptor(proto, key));
    }
  }
}
