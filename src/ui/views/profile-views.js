/**
 * Teacher & Admin Profile Views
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

export function installProfileViews(AppViewClass) {
  const Mixin = class {
  // --- 7.0B หน้าข้อมูลผู้ดูแลระบบ & จัดการคำขอเปลี่ยนตัวออนไลน์ (สำหรับ Admin / Head Admin) ---
  renderAdminProfileTab() {
    const user = appState.currentUser || { id: 'admin', name: 'ผู้ดูแลระบบ', systemRole: 'admin' };
    const adminId = String(user.id || 'admin');
    const isHeadAdmin = appState.isHeadAdmin();
    const matchedStaff = (appState.masterStaff || []).find(m => String(m.id) === adminId)
      || (appState.proctors || []).find(p => String(p.id) === adminId);

    this.ensureTelegramStatusLoaded(adminId, false, true);
    const tg = this._telegramStatus || { configured: false, linked: false };
    const linkInfo = this._telegramLinkInfo;
    const allReqs = this._swapRequests || [];
    const pendingApprovalReqs = allReqs.filter(r => r.status === 'PENDING_APPROVAL');

    const totalSlots = appState.allocations.reduce((sum, al) => {
      const ex = al.examineesInRoom || 0;
      const th3 = appState.settings.hardConstraints.h5_examinee_threshold_for_three_proctors ?? 61;
      const th2 = appState.settings.hardConstraints.h5_examinee_threshold_for_two_proctors ?? 0;
      return sum + (ex >= th3 ? 3 : (ex > th2 ? 2 : 1));
    }, 0);
    const confirmedCount = (appState.confirmedAssignments || []).length;
    const adminCount = (appState.masterStaff || []).filter(m => m.systemRole === 'admin' || m.systemRole === 'head_admin').length;

    const previewProctorId = this.activeViewingProctorId || appState.proctors[0]?.id || '';
    const previewProctor = appState.proctors.find(p => String(p.id) === String(previewProctorId)) || appState.proctors[0] || null;
    const sessionMap = new Map(appState.sessions.map(s => [s.id, s]));
    const roomMap = new Map(appState.rooms.map(r => [r.id, r]));
    const proctorMap = new Map(appState.proctors.map(p => [String(p.id), p]));
    const previewAssigns = previewProctor
      ? (appState.assignments || []).filter(a => String(a.proctorId) === String(previewProctor.id))
      : [];

    const statusLabelMap = {
      PENDING_REQUESTER_CONFIRM: 'รอยืนยันจากผู้ขอ (A)',
      PENDING_TARGET: 'รอผู้รับแทน (B) ตอบรับ',
      PENDING_APPROVAL: 'รออนุมัติ',
      APPROVED: 'อนุมัติแล้ว',
      REJECTED_BY_TARGET: 'ผู้รับแทนปฏิเสธ',
      DECLINED_BY_APPROVER: 'ไม่อนุมัติ',
      CANCELLED: 'ยกเลิกแล้ว',
      INVALIDATED: 'ตารางเปลี่ยนก่อนอนุมัติ'
    };

    const tgSvg = `<svg width="15" height="15" viewBox="-1.5 -1.5 27 27" fill="currentColor" aria-hidden="true" style="flex-shrink: 0; overflow: visible;"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>`;

    return `
      <div style="display: flex; flex-direction: column; gap: 18px;">
        <!-- การ์ดข้อมูลผู้ดูแลระบบ (สไตล์ Executive Slate / แตกต่างจากหน้าอาจารย์) -->
        <div class="card" style="border-top: 3px solid #1E293B; overflow: hidden;">
          <div class="card-body" style="padding: 20px 22px; display: flex; flex-direction: column; gap: 16px;">
            <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap;">
              <div style="display: flex; align-items: flex-start; gap: 14px; min-width: 0; flex: 1;">
                <div style="width: 52px; height: 52px; border-radius: 12px; background: linear-gradient(135deg, #1E293B 0%, #334155 100%); color: #F59E0B; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; box-shadow: 0 4px 12px rgba(15, 23, 42, 0.14);">
                  ${this.svgIcon('shield')}
                </div>
                <div style="min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4px;">
                  <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                    <h2 style="margin: 0; font-size: 19px; font-weight: 800; color: var(--text-main); line-height: 1.25;">${this.escapeHtml(user.name || adminId)}</h2>
                    <span style="display: inline-flex; align-items: center; padding: 2px 9px; border-radius: 6px; font-size: 11px; font-weight: 700; background: ${isHeadAdmin ? '#FEF3C7' : '#E2E8F0'}; color: ${isHeadAdmin ? '#92400E' : '#334155'};">
                      ${isHeadAdmin ? 'Head Admin • สิทธิ์สูงสุด' : 'Admin • ผู้ดูแลศูนย์สอบ'}
                    </span>
                  </div>
                  <div style="font-size: 13px; color: var(--text-muted); line-height: 1.4;">
                    ${this.escapeHtml(matchedStaff?.unit || matchedStaff?.department || 'ศูนย์สอบมาตรฐานวิชาการและดิจิทัล มหาวิทยาลัยราชภัฏบุรีรัมย์')}
                  </div>
                  <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; font-size: 12.5px; color: var(--text-muted);">
                    <span style="white-space: nowrap;">รหัสบัญชีของคุณ <strong style="color: var(--text-main);">${this.escapeHtml(adminId)}</strong></span>
                    ${matchedStaff?.email ? `<span style="white-space: nowrap;">อีเมล <strong style="color: var(--text-main);">${this.escapeHtml(matchedStaff.email)}</strong></span>` : ''}
                  </div>
                  <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; font-size: 12px; color: var(--text-muted); margin-top: 2px;">
                    <span style="white-space: nowrap;">ผู้อนุมัติหลัก: <strong style="color: var(--text-main);">${this.escapeHtml(appState.settings?.approver?.primaryName || 'อาจารย์ ดร.ณัฐพล แสนคำ')} (${this.escapeHtml(appState.settings?.approver?.primaryProctorId || '100114')})</strong></span>
                    <span style="white-space: nowrap;">ผู้อนุมัติสำรอง (ทดลอง): <strong style="color: var(--text-main);">${this.escapeHtml(appState.settings?.approver?.backupProctorId || '660112230048')}</strong></span>
                  </div>
                </div>
              </div>

              <!-- ปุ่มลัดผู้ดูแลระบบ -->
              <div class="admin-profile-shortcuts" style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                ${isHeadAdmin ? `
                  <button type="button" class="btn btn-primary btn-sm" id="btn-admin-profile-roles" style="background: #1E293B; border-color: #1E293B; font-weight: 700;">
                    ${this.svgIcon('shield')} จัดการสิทธิ์ Admin
                  </button>
                ` : ''}
                <button type="button" class="btn btn-secondary btn-sm" id="btn-admin-profile-settings" style="font-weight: 600;">
                  ${this.svgIcon('settings')} ตั้งค่าระบบ
                </button>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-admin-profile-scheduler" style="font-weight: 600;">
                  ไปหน้าจัดตาราง →
                </button>
              </div>
            </div>

            <!-- แถบเชื่อมต่อ Telegram สำหรับ Admin / ผู้อนุมัติ -->
            <div style="padding: 10px 14px; border-radius: 8px; border: 1px solid ${tg.linked ? '#A7F3D0' : '#FECACA'}; border-left: 4px solid ${tg.linked ? '#10B981' : '#DC2626'}; background: ${tg.linked ? '#ECFDF5' : '#FEF2F2'}; display: flex; flex-direction: column; gap: 8px;">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
                <div style="font-size: 12.5px; font-weight: 700; color: ${tg.linked ? '#065F46' : '#B91C1C'}; display: flex; align-items: center; gap: 7px;">
                  ${tgSvg}
                  <span>${tg.linked ? `แจ้งเตือน Telegram (ผู้ดูแล/ผู้อนุมัติ): เชื่อมต่อแล้ว ${tg.telegramUsername ? `(@${this.escapeHtml(tg.telegramUsername)})` : ''} ✓` : 'แจ้งเตือน Telegram (ผู้ดูแล/ผู้อนุมัติ): ยังไม่ได้เชื่อมต่อ'}</span>
                </div>
                <div style="display: flex; align-items: center; gap: 10px;">
                  <button type="button" class="tg-connect-text-link ${tg.linked ? 'is-linked' : ''}" id="btn-gen-telegram-link">
                    ${tg.linked ? 'เปลี่ยนบัญชี Telegram' : 'เชื่อมต่อ Telegram'}
                  </button>
                  ${tg.linked ? `<button type="button" class="tg-connect-text-link is-muted" id="btn-unlink-telegram">ยกเลิกเชื่อม</button>` : ''}
                </div>
              </div>
              ${this.renderTelegramLinkBoxHtml(linkInfo, '#1E293B')}
            </div>
          </div>
        </div>

        <!-- การ์ดสถิติผู้ดูแลระบบ 4 ช่อง (กดเพื่อดูข้อมูลแบบพรีวิวในหน้านี้ก่อน แล้วค่อยกดปุ่มแก้ไขเพื่อไปหน้านั้นๆ) -->
        ${(() => {
          const av = this.adminStatView || null;
          const coreProctors = (appState.proctors || []).filter(p => (p.pool || p.poolType || 'core') !== 'reserve');
          const reserveProctors = (appState.proctors || []).filter(p => (p.pool || p.poolType || 'core') === 'reserve');
          const adminAccountsMap = new Map();
          const defaultHeadAdmins = [
            { id: '500284', name: 'ผู้ช่วยศาสตราจารย์ ดร.โกวิทย์ เชื่อมกลาง', role: 'head_admin', unit: 'ศูนย์สอบมาตรฐานวิชาการและดิจิทัล' },
            { id: '100114', name: 'อาจารย์ ดร.ณัฐพล แสนคำ', role: 'head_admin', unit: 'ผู้อนุมัติหลัก • ศูนย์สอบ ETMS' },
            { id: '660112230048', name: 'Head Admin (660112230048)', role: 'head_admin', unit: 'หัวหน้าผู้ดูแลระบบ (ทดลอง)' }
          ];
          defaultHeadAdmins.forEach(a => adminAccountsMap.set(String(a.id), a));
          (appState.masterStaff || []).forEach(m => {
            if (m.systemRole === 'head_admin' || m.systemRole === 'admin' || appState.isHeadAdminId(m.id)) {
              adminAccountsMap.set(String(m.id), {
                id: String(m.id),
                name: appState.formatProctorDisplayName ? appState.formatProctorDisplayName(m) : `${m.academicTitle || ''}${m.firstName || ''} ${m.lastName || ''}`.trim(),
                role: (m.systemRole === 'head_admin' || appState.isHeadAdminId(m.id)) ? 'head_admin' : 'admin',
                unit: m.unit || m.department || 'มหาวิทยาลัยราชภัฏบุรีรัมย์'
              });
            }
          });
          const adminAccounts = Array.from(adminAccountsMap.values()).sort((a, b) => (a.role === 'head_admin' ? 0 : 1) - (b.role === 'head_admin' ? 0 : 1));
          const displayAdminCount = Math.max(adminAccounts.length, adminCount, 3);
          const swapsAccent = pendingApprovalReqs.length > 0 ? 'is-accent-gold' : 'is-accent-slate';
          const swapsEye = pendingApprovalReqs.length > 0 ? 'is-gold' : 'is-slate';

          let previewHtml = '';
          if (av === 'proctors') {
            const assignCountByProctor = new Map();
            (appState.assignments || []).forEach(a => {
              const pid = String(a.proctorId);
              assignCountByProctor.set(pid, (assignCountByProctor.get(pid) || 0) + 1);
            });
            previewHtml = `
              <div class="card" style="border-left: 4px solid #334155; background: var(--bg-surface);">
                <div class="card-body" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 12px;">
                  <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
                    <div>
                      <div style="font-size: 14.5px; font-weight: 800; color: var(--text-main);">ข้อมูลบุคลากรผู้คุมสอบ (${appState.proctors.length} ท่าน)</div>
                      <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">กลุ่มหลัก (Core) <strong>${coreProctors.length}</strong> ท่าน • กลุ่มสำรอง (Reserve) <strong>${reserveProctors.length}</strong> ท่าน • ทะเบียนกลางทั้งหมด ${(appState.masterStaff || []).length} คน</div>
                    </div>
                    <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                      <button type="button" class="btn btn-primary btn-sm" data-admin-goto="proctors" style="background: #1E293B; border-color: #1E293B; font-weight: 700; display: inline-flex; align-items: center; gap: 5px;">
                        ${icon('edit', 13)} แก้ไขข้อมูลผู้คุมสอบ →
                      </button>
                      <button type="button" class="btn btn-secondary btn-sm" data-admin-stat-close style="display: inline-flex; align-items: center; gap: 4px;">
                        ${icon('x', 13)} ปิด
                      </button>
                    </div>
                  </div>
                  <div style="max-height: 240px; overflow: auto; border: 1px solid var(--border-subtle); border-radius: 8px; -webkit-overflow-scrolling: touch;">
                    <table style="width: 100%; min-width: 500px; border-collapse: collapse; font-size: 12.5px;">
                      <thead style="position: sticky; top: 0; background: var(--bg-surface-elevated, #F8FAFC); z-index: 1;">
                        <tr style="border-bottom: 1px solid var(--border-subtle); text-align: left;">
                          <th style="padding: 8px 10px; width: 44px;">#</th>
                          <th style="padding: 8px 10px;">ชื่อ-นามสกุล</th>
                          <th style="padding: 8px 10px;">สังกัด</th>
                          <th style="padding: 8px 10px;">กลุ่ม</th>
                          <th style="padding: 8px 10px; text-align: center;">เวร / โควต้า</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${(appState.proctors || []).map((p, idx) => {
                          const isRes = (p.pool || p.poolType || 'core') === 'reserve';
                          const used = assignCountByProctor.get(String(p.id)) || 0;
                          const quota = p.projectQuota ?? 6;
                          return `
                            <tr style="border-bottom: 1px solid var(--border-subtle);">
                              <td style="padding: 7px 10px; color: var(--text-muted);">${idx + 1}</td>
                              <td style="padding: 7px 10px; font-weight: 600; color: var(--text-main);">${appState.formatProctorDisplayName(p)}</td>
                              <td style="padding: 7px 10px; color: var(--text-muted);">${this.escapeHtml(p.department || p.unit || '-')}</td>
                              <td style="padding: 7px 10px;">
                                <span style="display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; background: ${isRes ? '#FEF3C7' : '#DCFCE7'}; color: ${isRes ? '#B45309' : '#15803D'};">
                                  ${isRes ? 'สำรอง (Reserve)' : 'หลัก (Core)'}
                                </span>
                              </td>
                              <td style="padding: 7px 10px; text-align: center; font-weight: 700; color: var(--text-main);">${used} / ${quota} รอบ</td>
                            </tr>
                          `;
                        }).join('')}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            `;
          } else if (av === 'scheduler') {
            const th3 = appState.settings.hardConstraints.h5_examinee_threshold_for_three_proctors ?? 61;
            const th2 = appState.settings.hardConstraints.h5_examinee_threshold_for_two_proctors ?? 0;
            previewHtml = `
              <div class="card" style="border-left: 4px solid #0F766E; background: var(--bg-surface);">
                <div class="card-body" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 12px;">
                  <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
                    <div>
                      <div style="font-size: 14.5px; font-weight: 800; color: var(--text-main);">สรุปตารางคุมสอบที่เผยแพร่แล้ว (${confirmedCount}/${totalSlots} ตำแหน่ง)</div>
                      <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">${appState.rooms.length} ห้องสอบ • ${appState.sessions.length} รอบสอบ • สถานะปัจจุบัน: <strong>${appState.currentStatus === 'published' ? 'เผยแพร่แล้ว' : (appState.currentStatus === 'review' ? 'รอตรวจสอบ' : 'แบบร่าง')}</strong></div>
                    </div>
                    <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                      <button type="button" class="btn btn-primary btn-sm" data-admin-goto="scheduler" style="background: #0F766E; border-color: #0F766E; font-weight: 700; display: inline-flex; align-items: center; gap: 5px;">
                        ${icon('edit', 13)} แก้ไขตารางคุมสอบ →
                      </button>
                      <button type="button" class="btn btn-secondary btn-sm" data-admin-stat-close style="display: inline-flex; align-items: center; gap: 4px;">
                        ${icon('x', 13)} ปิด
                      </button>
                    </div>
                  </div>
                  <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 8px;">
                    ${(appState.sessions || []).map(s => {
                      const sAllocs = (appState.allocations || []).filter(al => al.sessionId === s.id);
                      const sNeed = sAllocs.reduce((sum, al) => sum + ((al.examineesInRoom || 0) >= th3 ? 3 : ((al.examineesInRoom || 0) > th2 ? 2 : 1)), 0);
                      const sFilled = (appState.confirmedAssignments || []).filter(a => a.sessionId === s.id).length;
                      const isFull = sNeed > 0 && sFilled >= sNeed;
                      return `
                        <div style="padding: 10px 12px; border: 1px solid var(--border-subtle); border-radius: 8px; background: var(--bg-surface-elevated, #F8FAFC); display: flex; flex-direction: column; gap: 4px;">
                          <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                            <strong style="font-size: 12.5px; color: var(--text-main);">${this.escapeHtml(s.name || s.id)}</strong>
                            <span style="font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 999px; background: ${isFull ? '#DCFCE7' : '#FEF3C7'}; color: ${isFull ? '#15803D' : '#B45309'};">${sFilled}/${sNeed}</span>
                          </div>
                          <div style="font-size: 11.5px; color: var(--text-muted);">${this.escapeHtml(formatThaiDate(s.date))} • ${this.escapeHtml(formatThaiTimeRange(s.startTime, s.endTime))}</div>
                        </div>
                      `;
                    }).join('')}
                  </div>
                </div>
              </div>
            `;
          } else if (av === 'swaps') {
            previewHtml = `
              <div class="card" style="border-left: 4px solid ${pendingApprovalReqs.length > 0 ? '#D97706' : '#64748B'}; background: var(--bg-surface);">
                <div class="card-body" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 12px;">
                  <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
                    <div>
                      <div style="font-size: 14.5px; font-weight: 800; color: var(--text-main);">ภาพรวมคำขอสลับตัว (${pendingApprovalReqs.length} รออนุมัติ / ทั้งหมด ${allReqs.length} รายการ)</div>
                      <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">ตรวจสอบรายการคำขอสลับตัวออนไลน์และประวัติการสลับตัวในระบบ</div>
                    </div>
                    <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                      <button type="button" class="btn btn-primary btn-sm" data-admin-goto="swaps" style="background: #B45309; border-color: #B45309; font-weight: 700; display: inline-flex; align-items: center; gap: 5px;">
                        ${icon('edit', 13)} จัดการคำขอสลับตัวด้านล่าง ↓
                      </button>
                      <button type="button" class="btn btn-secondary btn-sm" data-admin-stat-close style="display: inline-flex; align-items: center; gap: 4px;">
                        ${icon('x', 13)} ปิด
                      </button>
                    </div>
                  </div>
                  ${allReqs.length === 0 ? `
                    <div style="padding: 14px; border: 1px dashed var(--border-subtle); border-radius: 8px; text-align: center; font-size: 12.5px; color: var(--text-muted);">
                      ขณะนี้ยังไม่มีคำขอสลับตัวออนไลน์รออนุมัติในระบบ
                    </div>
                  ` : `
                    <div style="display: flex; flex-direction: column; gap: 6px; max-height: 220px; overflow-y: auto;">
                      ${allReqs.slice(0, 8).map(rq => {
                        const s = sessionMap.get(rq.session_id);
                        const r = roomMap.get(rq.room_id);
                        const reqP = proctorMap.get(String(rq.requester_id));
                        const tgtP = proctorMap.get(String(rq.target_id));
                        return `
                          <div style="padding: 8px 12px; border: 1px solid var(--border-subtle); border-radius: 8px; background: var(--bg-surface-elevated, #F8FAFC); display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 12.5px;">
                            <div>
                              <strong>${this.escapeHtml(s?.name || rq.session_id)}</strong>${r ? ` • ห้อง ${this.escapeHtml(r.roomCode || r.name)}` : ''} —
                              ${reqP ? appState.formatProctorDisplayName(reqP) : this.escapeHtml(rq.requester_id)} → <strong>${tgtP ? appState.formatProctorDisplayName(tgtP) : this.escapeHtml(rq.target_id)}</strong>
                            </div>
                            <span class="badge badge-normal">${this.escapeHtml(statusLabelMap[rq.status] || rq.status)}</span>
                          </div>
                        `;
                      }).join('')}
                    </div>
                  `}
                </div>
              </div>
            `;
          } else if (av === 'admins') {
            previewHtml = `
              <div class="card" style="border-left: 4px solid #4F46E5; background: var(--bg-surface);">
                <div class="card-body" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 12px;">
                  <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
                    <div>
                      <div style="font-size: 14.5px; font-weight: 800; color: var(--text-main);">รายชื่อบัญชีผู้ดูแลระบบ (${displayAdminCount} บัญชี)</div>
                      <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">แสดงบัญชีที่มีสิทธิ์ Head Admin และ Admin ศูนย์สอบทั้งหมด</div>
                    </div>
                    <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                      <button type="button" class="btn btn-primary btn-sm" data-admin-goto="admins" style="background: #4338CA; border-color: #4338CA; font-weight: 700; display: inline-flex; align-items: center; gap: 5px;">
                        ${icon('edit', 13)} แก้ไข / จัดการสิทธิ์ Admin →
                      </button>
                      <button type="button" class="btn btn-secondary btn-sm" data-admin-stat-close style="display: inline-flex; align-items: center; gap: 4px;">
                        ${icon('x', 13)} ปิด
                      </button>
                    </div>
                  </div>
                  <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px;">
                    ${adminAccounts.map(acc => `
                      <div style="padding: 10px 12px; border: 1px solid var(--border-subtle); border-radius: 8px; background: var(--bg-surface-elevated, #F8FAFC); display: flex; flex-direction: column; gap: 4px;">
                        <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                          <strong style="font-size: 12.5px; color: var(--text-main);">${this.escapeHtml(acc.name)}</strong>
                          <span style="font-size: 10.5px; font-weight: 700; padding: 2px 7px; border-radius: 6px; background: ${acc.role === 'head_admin' ? '#FEF3C7' : '#E0E7FF'}; color: ${acc.role === 'head_admin' ? '#92400E' : '#3730A3'}; white-space: nowrap;">
                            ${acc.role === 'head_admin' ? 'Head Admin' : 'Admin'}
                          </span>
                        </div>
                        <div style="font-size: 11.5px; color: var(--text-muted);">รหัส ${this.escapeHtml(acc.id)} • ${this.escapeHtml(acc.unit)}</div>
                      </div>
                    `).join('')}
                  </div>
                </div>
              </div>
            `;
          }

          return `
            <div class="unified-kpi-grid">
              <div class="card admin-stat-card-clickable is-accent-slate ${av === 'proctors' ? 'is-active' : ''}" data-admin-stat="proctors" role="button" tabindex="0" aria-pressed="${av === 'proctors'}" title="คลิกเพื่อดูข้อมูลบุคลากรในระบบ" style="border-left: 4px solid #334155;">
                <div class="card-body" style="padding: 14px 16px;">
                  <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                    <span style="font-size: 12px; font-weight: 700; color: var(--text-muted); white-space: nowrap;">บุคลากรในระบบ</span>
                    ${av === 'proctors' ? `<span class="kpi-active-eye is-slate" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : `<span style="font-size: 11px; font-weight: 600; color: #334155; white-space: nowrap;">ดูข้อมูล</span>`}
                  </div>
                  <div style="font-size: 22px; font-weight: 800; color: var(--text-main); margin-top: 4px;">${appState.proctors.length} <span style="font-size: 13px; font-weight: 600; color: var(--text-muted);">ผู้คุม</span></div>
                  <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">ทะเบียนกลางทั้งหมด ${(appState.masterStaff || []).length} คน</div>
                </div>
              </div>
              <div class="card admin-stat-card-clickable is-accent-teal ${av === 'scheduler' ? 'is-active' : ''}" data-admin-stat="scheduler" role="button" tabindex="0" aria-pressed="${av === 'scheduler'}" title="คลิกเพื่อดูข้อมูลตารางที่เผยแพร่แล้ว" style="border-left: 4px solid #0F766E;">
                <div class="card-body" style="padding: 14px 16px;">
                  <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                    <span style="font-size: 12px; font-weight: 700; color: var(--text-muted); white-space: nowrap;">ตารางที่เผยแพร่แล้ว</span>
                    ${av === 'scheduler' ? `<span class="kpi-active-eye is-teal" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : `<span style="font-size: 11px; font-weight: 600; color: #0F766E; white-space: nowrap;">ดูข้อมูล</span>`}
                  </div>
                  <div style="font-size: 22px; font-weight: 800; color: #0F766E; margin-top: 4px;">${confirmedCount}/${totalSlots} <span style="font-size: 13px; font-weight: 600; color: var(--text-muted);">ตำแหน่ง</span></div>
                  <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">${appState.rooms.length} ห้องสอบ • ${appState.sessions.length} รอบ</div>
                </div>
              </div>
              <div class="card admin-stat-card-clickable ${swapsAccent} ${av === 'swaps' ? 'is-active' : ''}" data-admin-stat="swaps" role="button" tabindex="0" aria-pressed="${av === 'swaps'}" title="คลิกเพื่อดูข้อมูลคำขอสลับตัว" style="border-left: 4px solid ${pendingApprovalReqs.length > 0 ? '#D97706' : '#64748B'};">
                <div class="card-body" style="padding: 14px 16px;">
                  <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                    <span style="font-size: 12px; font-weight: 700; color: var(--text-muted); white-space: nowrap;">คำขอสลับตัวรออนุมัติ</span>
                    ${av === 'swaps' ? `<span class="kpi-active-eye ${swapsEye}" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : `<span style="font-size: 11px; font-weight: 600; color: ${pendingApprovalReqs.length > 0 ? '#B45309' : '#64748B'}; white-space: nowrap;">ดูข้อมูล</span>`}
                  </div>
                  <div style="font-size: 22px; font-weight: 800; color: ${pendingApprovalReqs.length > 0 ? '#B45309' : 'var(--text-main)'}; margin-top: 4px;">${pendingApprovalReqs.length} <span style="font-size: 13px; font-weight: 600; color: var(--text-muted);">รายการ</span></div>
                  <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">คำขอทั้งหมดในระบบ ${allReqs.length} รายการ</div>
                </div>
              </div>
              <div class="card admin-stat-card-clickable is-accent-indigo ${av === 'admins' ? 'is-active' : ''}" data-admin-stat="admins" role="button" tabindex="0" aria-pressed="${av === 'admins'}" title="คลิกเพื่อดูรายชื่อบัญชีผู้ดูแลระบบ" style="border-left: 4px solid #4F46E5;">
                <div class="card-body" style="padding: 14px 16px;">
                  <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                    <span style="font-size: 12px; font-weight: 700; color: var(--text-muted); white-space: nowrap;">บัญชีผู้ดูแลระบบ</span>
                    ${av === 'admins' ? `<span class="kpi-active-eye is-indigo" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : `<span style="font-size: 11px; font-weight: 600; color: #4338CA; white-space: nowrap;">ดูข้อมูล</span>`}
                  </div>
                  <div style="font-size: 22px; font-weight: 800; color: #4338CA; margin-top: 4px;">${displayAdminCount} <span style="font-size: 13px; font-weight: 600; color: var(--text-muted);">บัญชี</span></div>
                  <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">Head Admin &amp; Admin ศูนย์สอบ</div>
                </div>
              </div>
            </div>
            ${previewHtml}
          `;
        })()}

        <!-- ตารางคำขอสลับตัวออนไลน์ (สำหรับ Admin / ผู้อนุมัติ) -->
        <div class="card" id="admin-online-swap-card">
          <div class="card-header" style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
            <div>
              <div class="card-title">คำขอสลับตัวผู้คุมสอบออนไลน์ (${allReqs.length} รายการ)</div>
              <div class="card-subtitle">สามารถอนุมัติหรือไม่อนุมัติแทนผ่านหน้าเว็บได้ทันที หากผู้อนุมัติยังไม่ได้เชื่อม Telegram</div>
            </div>
            <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
              <button type="button" class="btn btn-primary btn-sm" id="btn-admin-notify-schedule" style="font-weight: 700; display: inline-flex; align-items: center; gap: 5px; background: #0EA5E9; border-color: #0EA5E9;">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                ${appState.isExamDayCheckinEnabled() ? 'ส่งแจ้งเตือน (Telegram)' : 'ส่งแจ้งเตือนตาราง (Telegram)'}
              </button>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-open-swap-memo-swaps" style="font-weight: 600; display: inline-flex; align-items: center; gap: 5px;">
                ${icon('print', 13)} ใบเซ็นสลับราชการ
                ${(appState.pendingSwaps?.length || 0) > 0 ? `<span style="background: #D97706; color: #fff; border-radius: 999px; padding: 0 6px; font-size: 11px; font-weight: 700;">${appState.pendingSwaps.length}</span>` : ''}
              </button>
              ${allReqs.length > 0 ? `
                <button type="button" class="btn btn-secondary btn-sm" id="btn-clear-swap-history" style="font-weight: 600; color: #DC2626; border-color: rgba(220, 38, 38, 0.3);" title="ล้างประวัติคำขอสลับตัว">
                  ล้างประวัติ
                </button>
              ` : ''}
            </div>
          </div>
          <div class="card-body">
            ${allReqs.length === 0 ? `
              <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; text-align: center; padding: 26px 16px; border: 1px dashed var(--border-subtle); border-radius: 10px; background: var(--bg-surface-elevated, #F8FAFC); color: var(--text-muted);">
                <div style="opacity: 0.45;">${icon('check', 24)}</div>
                <div style="font-size: 13.5px; font-weight: 600; color: var(--text-main);">ยังไม่มีคำขอสลับตัวออนไลน์ในระบบ</div>
                <div style="font-size: 12px;">เมื่ออาจารย์หรือผู้คุมสอบส่งคำขอเปลี่ยนตัว รายการจะปรากฏที่นี่เพื่อรอการอนุมัติ</div>
              </div>
            ` : `
              <div style="display: flex; flex-direction: column; gap: 0;">
                ${allReqs.map(rq => {
                  const s = sessionMap.get(rq.session_id);
                  const r = roomMap.get(rq.room_id);
                  const reqP = proctorMap.get(String(rq.requester_id));
                  const tgtP = proctorMap.get(String(rq.target_id));
                  const docUrl = `/swap-doc?id=${encodeURIComponent(rq.id)}&role=approver&token=${encodeURIComponent(rq.view_token_approver || '')}`;
                  return `
                    <div class="admin-swap-row" data-swap-doc-url="${this.escapeHtml(docUrl)}" title="ดับเบิ้ลคลิกเพื่อเปิดดูเอกสาร">
                      <div style="font-size: 13px; line-height: 1.45;">
                        <div>
                          <strong>${this.escapeHtml(s?.name || rq.session_id)}</strong>
                          ${r ? ` • ห้อง ${this.escapeHtml(r.roomCode || r.name)}` : ''}
                          <span class="badge badge-normal" style="margin-left: 6px;">${this.escapeHtml(statusLabelMap[rq.status] || rq.status)}</span>
                        </div>
                        <div style="margin-top: 3px; color: var(--text-muted);">
                          ${reqP ? appState.formatProctorDisplayName(reqP) : this.escapeHtml(rq.requester_id)} → <strong>${tgtP ? appState.formatProctorDisplayName(tgtP) : this.escapeHtml(rq.target_id)}</strong>
                          ${rq.reason ? ` • เหตุผล: ${this.escapeHtml(rq.reason)}` : ''}
                        </div>
                      </div>
                      <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
                        <button type="button" class="btn btn-secondary btn-sm btn-view-swap-doc" data-swap-doc-url="${this.escapeHtml(docUrl)}" title="ดูเอกสาร" aria-label="ดูเอกสาร" style="display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 30px; padding: 0;">
                          ${icon('eye', 15)}
                        </button>
                        <button type="button" class="btn btn-secondary btn-sm btn-delete-swap-req" data-swap-id="${this.escapeHtml(rq.id)}" title="ลบคำขอนี้" aria-label="ลบคำขอนี้" style="display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 30px; padding: 0; color: #DC2626; border-color: rgba(220, 38, 38, 0.25);">
                          ${icon('trash', 14)}
                        </button>
                        ${rq.status === 'PENDING_APPROVAL' ? `
                          <button type="button" class="btn btn-primary btn-sm" data-swap-action="app_approve" data-swap-id="${this.escapeHtml(rq.id)}" style="background: #0F766E; border-color: #0F766E;">อนุมัติเปลี่ยนตัว</button>
                          <button type="button" class="btn btn-secondary btn-sm" data-swap-action="app_decline" data-swap-id="${this.escapeHtml(rq.id)}">ไม่อนุมัติ</button>
                        ` : ''}
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          </div>
        </div>

        <!-- ตรวจสอบตารางรายบุคคลแบบรวดเร็วสำหรับผู้ดูแลระบบ -->
        <!-- การ์ดเช็คอินวันสอบจริง (กาง/ย่อได้ในหน้านี้ทันที และซ่อนอัตโนมัติเมื่อปิดสวิตช์ในตั้งค่า) -->
        ${appState.isExamDayCheckinEnabled() ? this.renderAdminCheckinCard() : ''}

        <div class="card">
          <div class="card-header" style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
            <div>
              <div class="card-title">ตรวจสอบตารางคุมสอบรายบุคคล</div>
              <div class="card-subtitle">พิมพ์ค้นหาหรือเลือกชื่อผู้คุมสอบเพื่อดูรายละเอียดเวรปฏิบัติงานของแต่ละท่าน</div>
            </div>
            <div style="position: relative; width: 100%; max-width: 340px;" id="wrap-admin-preview-proctor">
              <div style="position: relative; display: flex; align-items: center;">
                <input type="text" class="form-input" id="input-admin-preview-proctor-search" autocomplete="off" placeholder="พิมพ์ชื่อ หรือรหัสผู้คุมเพื่อค้นหา..." value="${previewProctor ? this.escapeHtml(`${appState.formatProctorDisplayName(previewProctor)} (${previewProctor.id})`) : ''}" style="font-size: 13px; padding-right: 30px; width: 100%;">
                <button type="button" id="btn-toggle-admin-preview-list" title="แสดงรายชื่อทั้งหมด" style="position: absolute; right: 6px; background: transparent; border: none; color: var(--text-muted); cursor: pointer; display: inline-flex; align-items: center; padding: 4px;">
                  ${icon('chevron-down', 14)}
                </button>
              </div>
              <div id="admin-preview-proctor-suggestions" style="display: none; position: absolute; left: 0; right: 0; top: calc(100% + 4px); z-index: 40; max-height: 240px; overflow-y: auto; border: 1px solid var(--border-subtle, #DDD3EE); border-radius: 8px; background: var(--bg-surface, #FFFFFF); box-shadow: 0 10px 24px rgba(15, 23, 42, 0.14);">
                ${appState.proctors.map(p => {
                  const label = `${appState.formatProctorDisplayName(p)} (${p.id})`;
                  const searchText = `${label} ${p.department || ''} ${p.unit || ''}`.toLowerCase();
                  const isSel = previewProctor && String(previewProctor.id) === String(p.id);
                  return `<button type="button" class="admin-preview-proctor-option" data-id="${this.escapeHtml(p.id)}" data-search="${this.escapeHtml(searchText)}" style="width: 100%; text-align: left; padding: 8px 12px; border: none; border-bottom: 1px solid var(--border-subtle, #F1F5F9); background: ${isSel ? 'rgba(91, 44, 130, 0.08)' : 'transparent'}; cursor: pointer; font-size: 13px; color: var(--text-main); font-weight: ${isSel ? '700' : '400'}; display: block;">${this.escapeHtml(label)}</button>`;
                }).join('')}
                <div id="admin-preview-proctor-empty" style="display: none; padding: 10px 12px; font-size: 12.5px; color: var(--text-muted); text-align: center;">ไม่พบรายชื่อที่ตรงกับคำค้นหา</div>
              </div>
            </div>
          </div>
          <div class="card-body" style="padding: 0; overflow-x: auto;">
            ${previewAssigns.length === 0 ? `
              <div style="text-align: center; padding: 24px; color: var(--text-muted); font-size: 13.5px;">ผู้คุมท่านนี้ยังไม่มีรอบคุมสอบที่ได้รับมอบหมาย</div>
            ` : `
              <table class="data-table" style="width: 100%; border-collapse: collapse; font-size: 13px;">
                <thead>
                  <tr>
                    <th style="padding: 10px 14px;">รอบสอบ</th>
                    <th style="padding: 10px 14px;">วันที่</th>
                    <th style="padding: 10px 14px;">ห้องสอบ</th>
                    <th style="padding: 10px 14px;">หน้าที่</th>
                  </tr>
                </thead>
                <tbody>
                  ${previewAssigns.map(a => {
                    const s = sessionMap.get(a.sessionId);
                    const r = roomMap.get(a.roomId);
                    return `
                      <tr>
                        <td style="padding: 10px 14px; font-weight: 600;">${this.escapeHtml(s?.name || a.sessionId)}</td>
                        <td style="padding: 10px 14px;">${s?.date ? formatThaiDate(s.date) : '-'}</td>
                        <td style="padding: 10px 14px;">${this.escapeHtml(r ? `${r.roomCode || r.name}` : (a.roomId || 'สำรอง'))}</td>
                        <td style="padding: 10px 14px;">${a.role === 'chief' ? 'หัวหน้าห้อง' : (a.role === 'reserve' ? 'ผู้คุมสำรอง' : 'ผู้ช่วยคุมสอบ')}</td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            `}
          </div>
        </div>
      </div>
    `;
  }

  // --- 7.0 หน้าข้อมูลและตารางส่วนบุคคล (สำหรับอาจารย์ และ ผู้คุมสอบ) ---
  renderMyProfileTab() {
    if (appState.isAdmin()) {
      return this.renderAdminProfileTab();
    }
    let proctor = appState.getLoggedInProctor();
    // อำนวยความสะดวกสำหรับอาจารย์/ผู้คุมสอบ และ Admin เมื่อเปิดดูหน้าโปรไฟล์
    if (!proctor && appState.proctors.length > 0) {
      const targetId = this.activeViewingProctorId || (appState.currentUser?.proctorId) || appState.proctors[0].id;
      proctor = appState.proctors.find(p => p.id === targetId) || appState.proctors[0];
    }
    if (!proctor) {
      return `
        <div class="card" style="text-align: center; padding: 40px; border-top: 4px solid var(--accent-500);">
          <div style="display: flex; justify-content: center; margin-bottom: 12px; color: var(--text-muted);">${icon('user', 44)}</div>
          <h2 style="margin-bottom: 8px;">ยังไม่พบข้อมูลผู้คุมสอบในระบบ</h2>
          <p style="color: var(--text-muted); font-size: 15px;">กรุณาเพิ่มข้อมูลผู้คุมสอบในระบบก่อน</p>
        </div>
      `;
    }

    const sessionMap = new Map(appState.sessions.map(s => [s.id, s]));
    const roomMap = new Map(appState.rooms.map(r => [r.id, r]));

    // เรียงรอบสอบตามวันและเวลาจากเช้าไปบ่าย
    const myAssignments = appState.assignments
      .filter(a => a.proctorId === proctor.id)
      .slice()
      .sort((a, b) => {
        const sa = sessionMap.get(a.sessionId);
        const sb = sessionMap.get(b.sessionId);
        const ta = sa?.startTime ? new Date(sa.startTime).getTime() : 0;
        const tb = sb?.startTime ? new Date(sb.startTime).getTime() : 0;
        if (ta !== tb) return ta - tb;
        return String(a.sessionId || '').localeCompare(String(b.sessionId || ''));
      });
    const myUnavails = appState.unavailabilities.filter(u => u.proctorId === proctor.id);

    // คำนวณชั่วโมงปฏิบัติงาน
    let totalMinutes = 0;
    for (const a of myAssignments) {
      const s = sessionMap.get(a.sessionId);
      if (s) {
        const prepM = Number(s.prepMinutes) || 0;
        const wrapM = Number(s.wrapMinutes) || 0;
        const start = new Date(new Date(s.startTime).getTime() - prepM * 60000);
        const end = new Date(new Date(s.endTime).getTime() + wrapM * 60000);
        totalMinutes += (end - start) / 60000;
      }
    }
    const totalHours = (totalMinutes / 60).toFixed(1);
    const projectQuota = proctor.projectQuota || 6;

    const quotaPct = projectQuota > 0 ? Math.min(100, Math.round((myAssignments.length / projectQuota) * 100)) : 0;
    const isCheckinEnabled = appState.isExamDayCheckinEnabled();
    if (isCheckinEnabled) {
      this.ensureCheckinsLoaded(false);
      this._startCheckinLivePoll();
    }
    const fmtCheckinTime = (iso) => {
      if (!iso) return '';
      try {
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return '';
        return d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false });
      } catch (e) { return ''; }
    };
    const hasAnyVisibleCheckinRow = isCheckinEnabled && myAssignments.some(a =>
      this.isCheckinSessionOpen(a.sessionId) || Boolean(this.getCheckinRecord(a.sessionId, proctor.id))
    );

    return `
      <!-- โปรไฟล์และสรุปภาระงานส่วนบุคคล (BRU Purple & Gold Teacher Portal) -->
      <div class="teacher-overview-grid">
        <!-- การ์ดข้อมูลอาจารย์และปุ่มดำเนินการ -->
        <div class="card teacher-profile-card">
          <div class="card-body" style="padding: 18px 20px; display: flex; flex-direction: column; justify-content: ${appState.isAdmin() ? 'space-between' : 'center'}; gap: 14px; height: 100%; box-sizing: border-box;">
            <div style="display: flex; align-items: flex-start; gap: 14px; min-width: 0;">
              <div class="teacher-profile-avatar" style="margin-top: 2px;">
                ${icon('user', 26)}
              </div>
              <div style="min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4px;">
                <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                  <h2 class="teacher-profile-name" style="font-size: 18.5px; font-weight: 800; margin: 0; color: var(--text-main); line-height: 1.25;">${appState.formatProctorDisplayName(proctor)}</h2>
                  <span style="display: inline-flex; align-items: center; font-size: 11.5px; font-weight: 700; line-height: 1; color: var(--brand-gold-dark, #92400E); white-space: nowrap;">
                    ${proctor.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่'} &bull; ${proctor.level === 'chief' ? 'หัวหน้าห้องได้' : 'ผู้ช่วย'}
                  </span>
                </div>
                <div class="teacher-profile-meta" style="font-size: 13px; color: var(--text-muted); line-height: 1.4;">
                  ${this.escapeHtml(proctor.unit || proctor.department || 'มรภ.บุรีรัมย์')}${proctor.subUnit ? ` &bull; ${this.escapeHtml(proctor.subUnit)}` : ''}
                </div>
                <div class="teacher-profile-meta" style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; font-size: 12.5px; color: var(--text-muted); line-height: 1.4;">
                  <span style="white-space: nowrap;">รหัสพนักงาน <strong style="color: var(--text-main);">${this.escapeHtml(proctor.id)}</strong></span>
                  ${(proctor.phone && proctor.phone !== '081-000-0000') ? `<span style="white-space: nowrap;">โทร <strong style="color: var(--text-main);">${this.escapeHtml(proctor.phone)}</strong></span>` : ''}
                </div>
                <div style="margin-top: 4px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                  ${(() => {
                    this.ensureTelegramStatusLoaded(proctor.id);
                    const tg = this._telegramStatus;
                    const isLinked = Boolean(tg && tg.linked);
                    return `
                      <button type="button" id="btn-teacher-telegram-badge" class="tg-connect-text-link ${isLinked ? 'is-linked' : ''}" style="display: inline-flex; align-items: center; gap: 6px; padding: 2px 0; font-size: 12.5px; text-decoration: none;">
                        <svg width="14" height="14" viewBox="-1.5 -1.5 27 27" fill="currentColor" aria-hidden="true" style="flex-shrink: 0; overflow: visible;"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>
                        <span>${isLinked ? 'Telegram: เชื่อมต่อแล้ว' : 'Telegram: ยังไม่ได้เชื่อมต่อ'}</span>
                        ${isLinked
                          ? `<span style="text-decoration: underline; text-underline-offset: 3px;">${tg.telegramUsername ? `(@${this.escapeHtml(tg.telegramUsername)}) • ` : ''}เปลี่ยนบัญชี</span>`
                          : `<span style="text-decoration: underline; text-underline-offset: 3px;">เชื่อมต่อ Telegram</span>`}
                      </button>
                    `;
                  })()}
                </div>
              </div>
            </div>

            ${appState.isAdmin() ? `
              <div class="teacher-profile-actions">
                <button class="btn btn-primary btn-sm" id="btn-print-my-schedule" style="background: #3B1F54; border-color: #3B1F54; font-weight: 700; padding: 7px 14px; border-radius: 8px;">
                  ${icon('print', 14)} พิมพ์ตารางของฉัน (PDF)
                </button>
                <button class="btn btn-secondary btn-sm" id="btn-sudden-leave-modal" style="font-weight: 700; border-color: #E5A823; color: #92400E; background: #FFFBEB; padding: 7px 14px; border-radius: 8px;">
                  ขอสลับตัวออนไลน์
                </button>
                <button class="btn btn-secondary btn-sm" id="btn-goto-scheduler-from-profile" style="font-weight: 600; border-color: #D5C7E6; color: #3B1F54; background: #FAF5FF; padding: 7px 14px; border-radius: 8px;" title="ดูคำสั่งแต่งตั้งคณะกรรมการกำกับการสอบฉบับทางการ">
                  ${icon('file-text', 14)} คำสั่งแต่งตั้งรวม (PDF)
                </button>
              </div>
            ` : ''}
          </div>
        </div>

        <!-- การ์ดสถิติภาระงาน 3 ใบ (สีสันชัดเจน อ่านง่ายทันที) -->
        <div class="teacher-kpi-stack">
          <div class="teacher-kpi-card is-purple">
            <div class="teacher-kpi-label">รอบที่ได้รับมอบหมาย</div>
            <div class="teacher-kpi-val">${myAssignments.length} <span>รอบ</span></div>
            <div class="teacher-kpi-sub">เรียงตามลำดับวันสอบ</div>
          </div>
          <div class="teacher-kpi-card is-gold">
            <div class="teacher-kpi-label">ชั่วโมงปฏิบัติงานรวม</div>
            <div class="teacher-kpi-val">${totalHours} <span>ชม.</span></div>
            <div class="teacher-kpi-sub">รวมเวลาเตรียมและสรุปผล</div>
          </div>
          <div class="teacher-kpi-card is-emerald">
            <div class="teacher-kpi-label">โควต้าที่ใช้ไป</div>
            <div class="teacher-kpi-val">${myAssignments.length}/${projectQuota} <span>รอบ</span></div>
            <div class="teacher-quota-bar"><span style="width: ${quotaPct}%;"></span></div>
          </div>
        </div>
      </div>

      <!-- สถานะคำขอสลับตัว / เปลี่ยนตัวออนไลน์ล่าสุด (แสดงทันทีหลังกดส่งคำขอ) -->
      ${(() => {
        const swapReqs = this._swapRequests || [];
        if (swapReqs.length === 0) return '';
        const pMap = new Map((appState.proctors || []).map(p => [String(p.id), p]));
        const statusMetaMap = {
          PENDING_REQUESTER_CONFIRM: { label: 'รอผู้ขอลงนาม', bg: '#FEF3C7', color: '#92400E', border: '#FDE68A' },
          PENDING_TARGET: { label: 'รอผู้รับแทนลงนาม', bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' },
          PENDING_APPROVAL: { label: 'รอผู้อนุมัติ', bg: '#F5F3FF', color: '#5B21B6', border: '#DDD6FE' },
          APPROVED: { label: 'อนุมัติแล้ว', bg: '#ECFDF5', color: '#065F46', border: '#A7F3D0' },
          REJECTED_BY_TARGET: { label: 'ผู้รับแทนปฏิเสธ', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
          DECLINED_BY_APPROVER: { label: 'ไม่อนุมัติ', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
          CANCELLED: { label: 'ยกเลิกแล้ว', bg: '#F1F5F9', color: '#475569', border: '#CBD5E1' },
          INVALIDATED: { label: 'ตารางเปลี่ยนก่อนอนุมัติ', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' }
        };
        return `
          <div class="card" id="teacher-swap-status-card" style="border-left: 4px solid var(--brand-purple, #3B1F54);">
            <div class="card-header" style="padding: 10px 14px; display: flex; justify-content: space-between; align-items: center; gap: 8px;">
              <div class="card-title" style="font-size: 14.5px; margin: 0;">สถานะคำขอสลับตัว / เปลี่ยนตัวออนไลน์ (${swapReqs.length})</div>
            </div>
            <div class="card-body" style="padding: 10px 12px; display: flex; flex-direction: column; gap: 8px;">
              ${swapReqs.slice(0, 5).map(rq => {
                const s = sessionMap.get(rq.session_id);
                const isMutual = rq.swap_mode === 'swap' && rq.target_session_id;
                const ts = isMutual ? sessionMap.get(rq.target_session_id) : null;
                const reqP = pMap.get(String(rq.requester_id));
                const tgtP = pMap.get(String(rq.target_id));
                const isMeReq = String(rq.requester_id) === String(proctor.id);
                const isMeTgt = String(rq.target_id) === String(proctor.id);
                const st = statusMetaMap[rq.status] || { label: rq.status, bg: '#F1F5F9', color: '#334155', border: '#CBD5E1' };
                const docRole = isMeTgt && rq.status === 'PENDING_TARGET' ? 'b' : (isMeReq && rq.status === 'PENDING_REQUESTER_CONFIRM' ? 'a' : 'view');
                const docTok = docRole === 'b' ? (rq.sign_token_b || '') : (docRole === 'a' ? (rq.sign_token_a || '') : (rq.view_token_approver || ''));
                return `
                  <div class="compact-swap-req-card">
                    <div class="compact-swap-req-top">
                      <div class="compact-swap-req-title">
                        ${isMutual
                          ? `แลกเวร ${this.escapeHtml(s?.id || rq.session_id)} ↔ ${this.escapeHtml(ts?.id || rq.target_session_id)} • ${this.escapeHtml(reqP ? appState.formatProctorDisplayName(reqP) : rq.requester_id)} ↔ ${this.escapeHtml(tgtP ? appState.formatProctorDisplayName(tgtP) : rq.target_id)}`
                          : `เปลี่ยนตัว ${this.escapeHtml(s?.id || rq.session_id)} • ${this.escapeHtml(reqP ? appState.formatProctorDisplayName(reqP) : rq.requester_id)} → ${this.escapeHtml(tgtP ? appState.formatProctorDisplayName(tgtP) : rq.target_id)}`}
                      </div>
                      <span class="compact-swap-req-badge" style="background: ${st.bg}; color: ${st.color}; border: 1px solid ${st.border};">
                        ${this.escapeHtml(st.label)}
                      </span>
                    </div>
                    <div class="compact-swap-req-bottom">
                      <div class="compact-swap-req-reason">${rq.reason ? `เหตุผล: ${this.escapeHtml(rq.reason)}` : ''}</div>
                      <div class="compact-swap-req-actions">
                        <a href="/swap-doc?id=${this.escapeHtml(rq.id)}&role=${docRole}&token=${this.escapeHtml(docTok)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm compact-swap-action-btn">
                          ${icon('file-text', 12)} ${isMeTgt && rq.status === 'PENDING_TARGET' ? 'อ่าน & เซ็นยินยอม' : 'ดูบันทึกข้อความ'}
                        </a>
                        ${isMeTgt && rq.status === 'PENDING_TARGET' ? `
                          <button type="button" class="btn btn-primary btn-sm compact-swap-action-btn" data-swap-action="tgt_accept" data-swap-id="${this.escapeHtml(rq.id)}">ยอมรับ</button>
                          <button type="button" class="btn btn-secondary btn-sm compact-swap-action-btn" data-swap-action="tgt_reject" data-swap-id="${this.escapeHtml(rq.id)}">ปฏิเสธ</button>
                        ` : ''}
                        ${isMeReq && ['PENDING_REQUESTER_CONFIRM', 'PENDING_TARGET', 'PENDING_APPROVAL'].includes(rq.status) ? `
                          <button type="button" class="btn btn-secondary btn-sm compact-swap-action-btn" data-swap-action="req_cancel" data-swap-id="${this.escapeHtml(rq.id)}">ยกเลิก</button>
                        ` : ''}
                      </div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      })()}

      <!-- ส่วนที่ 1: ตารางคุมสอบที่ได้รับมอบหมาย -->
      <div class="card teacher-schedule-card">
        <div class="card-header teacher-schedule-header">
          <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
            <span class="teacher-schedule-accent-dot"></span>
            <div class="card-title" style="font-size: 16.5px;">ตารางปฏิบัติงานคุมสอบของคุณ (${myAssignments.length} รอบ)</div>
          </div>
          <span class="desktop-only" style="font-size: 12.5px; color: var(--text-muted);">เรียงตามวันและเวลาสอบ &bull; คลิกชื่อห้องสอบเพื่อดูผังที่นั่ง</span>
          <span class="mobile-only" style="font-size: 12px; color: var(--text-muted);">เรียงตามวันและเวลาสอบ &bull; แตะปุ่มผังที่นั่งเพื่อดูตำแหน่งโต๊ะ</span>
        </div>
        <div class="card-body" style="padding: 0;">
          <!-- Desktop View: ตารางพอดีกรอบหน้าจอ ไม่ต้องเลื่อนซ้าย-ขวา -->
          <div class="table-wrapper desktop-only" style="border: none; overflow-x: auto;">
            <table class="data-table teacher-duty-table" style="width: 100%; min-width: 0; table-layout: auto;">
              <thead>
                <tr>
                  <th style="white-space: nowrap;">วันที่</th>
                  <th>รอบสอบ</th>
                  <th style="white-space: nowrap;">เวลาปฏิบัติงาน</th>
                  <th>ห้องสอบ / อาคาร</th>
                  <th style="text-align: center; white-space: nowrap;">หน้าที่</th>
                  <th>ผู้ร่วมคุมห้อง</th>
                  <th style="text-align: center; white-space: nowrap;">${hasAnyVisibleCheckinRow ? 'เช็คอินวันสอบ' : 'สถานะ'}</th>
                </tr>
              </thead>
              <tbody>
                ${myAssignments.map(a => {
                  const s = sessionMap.get(a.sessionId);
                  const r = roomMap.get(a.roomId);
                  if (!s) return '';
                  const prepM = Number(s.prepMinutes) || 0;
                  const wrapM = Number(s.wrapMinutes) || 0;
                  const startWithPrep = new Date(new Date(s.startTime).getTime() - prepM * 60000);
                  const endWithWrap = new Date(new Date(s.endTime).getTime() + wrapM * 60000);

                  const coAssigns = appState.assignments.filter(other => 
                    other.sessionId === a.sessionId && 
                    other.roomId === a.roomId && 
                    other.proctorId !== proctor.id
                  );
                  const coProctorHtml = coAssigns.map(other => {
                    const cp = appState.proctors.find(x => x.id === other.proctorId);
                    if (!cp) return null;
                    const roleTxt = other.role === 'chief' ? 'หัวหน้าห้อง' : (other.role === 'reserve' ? 'สำรอง' : 'ผู้ช่วย');
                    return `
                      <div class="teacher-co-row">
                        <span class="teacher-co-name">${appState.formatProctorDisplayName(cp)} <span class="teacher-co-role">(${roleTxt})</span></span>
                        ${cp.phone ? `<a href="tel:${cp.phone}" class="teacher-co-phone">${icon('phone', 11)} ${cp.phone}</a>` : ''}
                      </div>
                    `;
                  }).filter(Boolean).join('') || '<span style="color: var(--text-muted);">-</span>';

                  const roleClass = a.role === 'chief' ? 'is-chief' : (a.role === 'reserve' ? 'is-reserve' : 'is-assistant');
                  const roleLabel = a.role === 'chief' ? 'หัวหน้าห้อง' : (a.role === 'reserve' ? 'ผู้คุมสำรอง' : 'ผู้ช่วย');

                  return `
                    <tr>
                      <td style="white-space: nowrap;">
                        <span class="teacher-date-pill">${formatThaiDate(s.date)}</span>
                      </td>
                      <td>
                        <div style="font-weight: 700; color: var(--text-main); font-size: 13px; line-height: 1.35;">${s.name}</div>
                        <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">รหัสรอบ ${s.id}</div>
                      </td>
                      <td style="white-space: nowrap;">
                        <div style="font-weight: 800; color: #3B1F54; font-size: 13.5px;">${formatThaiTimeRange(startWithPrep, endWithWrap)}</div>
                        ${(prepM > 0 || wrapM > 0) ? `<div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">เวลาสอบจริง: ${formatThaiTimeRange(s.startTime, s.endTime)}</div>` : ''}
                      </td>
                      <td>
                        ${r ? `
                          <div class="teacher-room-cell-stack">
                            <button type="button" class="teacher-room-pill btn-view-room-plan" data-room-id="${r.id}" title="คลิกเพื่อเปิดดูผังที่นั่งห้องนี้">
                              <span>${r.name}</span>
                              ${icon('external-link', 12)}
                            </button>
                            <span class="teacher-room-bldg-sub">${r.building} (ชั้น ${r.floor})</span>
                          </div>
                        ` : `
                          <span class="teacher-room-pill is-static">${a.role === 'reserve' ? 'กองอำนวยการ' : a.roomId}</span>
                        `}
                      </td>
                      <td style="text-align: center; white-space: nowrap;">
                        <span class="teacher-duty-role-badge ${roleClass}">${roleLabel}</span>
                      </td>
                      <td>
                        <div class="teacher-co-list">${coProctorHtml}</div>
                      </td>
                      <td style="text-align: center; white-space: nowrap;">
                        ${(() => {
                          const isRowOpen = isCheckinEnabled && this.isCheckinSessionOpen(a.sessionId);
                          const ck = isCheckinEnabled ? this.getCheckinRecord(a.sessionId, proctor.id) : null;
                          const st = ck?.status || 'pending';
                          const tm = ck ? fmtCheckinTime(ck.updatedAt || ck.checkedInAt) : '';

                          if (isCheckinEnabled && st === 'checked_in') {
                            return `
                              <div class="teacher-checkin-desktop-cell">
                                <span class="teacher-checkin-done-pill">✓ รายงานตัวแล้ว${tm ? ` (${tm})` : ''}</span>
                                ${isRowOpen ? `<button type="button" class="teacher-checkin-undo-link" data-action="teacher-checkin" data-session-id="${this.escapeHtml(a.sessionId)}" data-proctor-id="${this.escapeHtml(proctor.id)}" data-room-id="${this.escapeHtml(a.roomId || '')}" data-role="${this.escapeHtml(a.role || 'assistant')}" data-status="clear">ยกเลิก</button>` : ''}
                              </div>
                            `;
                          }
                          if (isRowOpen && st === 'late') {
                            return `
                              <div class="teacher-checkin-desktop-cell">
                                <span class="teacher-checkin-late-pill">🕒 กำลังเดินทาง</span>
                                <button type="button" class="btn btn-sm btn-checkin-primary" data-action="teacher-checkin" data-session-id="${this.escapeHtml(a.sessionId)}" data-proctor-id="${this.escapeHtml(proctor.id)}" data-room-id="${this.escapeHtml(a.roomId || '')}" data-role="${this.escapeHtml(a.role || 'assistant')}" data-status="checked_in">✓ ถึงห้องแล้ว</button>
                              </div>
                            `;
                          }
                          if (isRowOpen) {
                            return `
                              <div class="teacher-checkin-desktop-cell">
                                <button type="button" class="btn btn-sm btn-checkin-primary" data-action="teacher-checkin" data-session-id="${this.escapeHtml(a.sessionId)}" data-proctor-id="${this.escapeHtml(proctor.id)}" data-room-id="${this.escapeHtml(a.roomId || '')}" data-role="${this.escapeHtml(a.role || 'assistant')}" data-status="checked_in">✓ รายงานตัว</button>
                                <button type="button" class="btn btn-sm btn-checkin-late" data-action="teacher-checkin" data-session-id="${this.escapeHtml(a.sessionId)}" data-proctor-id="${this.escapeHtml(proctor.id)}" data-room-id="${this.escapeHtml(a.roomId || '')}" data-role="${this.escapeHtml(a.role || 'assistant')}" data-status="late" title="แจ้งศูนย์สอบว่ากำลังเดินทางมาห้องสอบ">🕒 กำลังเดินทาง</button>
                              </div>
                            `;
                          }
                          return `
                            <span class="badge ${a.status === 'locked' ? 'badge-locked' : 'badge-normal'}" style="font-weight: 700;">
                              ${a.status === 'locked' ? 'ยืนยันแล้ว' : 'ปกติ'}
                            </span>
                          `;
                        })()}
                      </td>
                    </tr>
                  `;
                }).join('')}
                ${myAssignments.length === 0 ? `
                  <tr>
                    <td colspan="7" style="text-align: center; padding: 32px; color: var(--text-muted); font-size: 14px;">
                      ยังไม่มีรอบสอบที่ได้รับมอบหมายในขณะนี้
                    </td>
                  </tr>
                ` : ''}
              </tbody>
            </table>
          </div>

          <!-- Mobile View: การ์ดภาระงานอ่านง่ายพิเศษสำหรับมือถือ (จัดกลุ่มแยกวันสอบชัดเจน) -->
          <div class="mobile-schedule-cards mobile-only" style="padding: 10px; display: flex; flex-direction: column; gap: 16px;">
            ${(() => {
              const dayGroups = [];
              const dayMap = new Map();
              myAssignments.forEach(a => {
                const s = sessionMap.get(a.sessionId);
                if (!s) return;
                const dKey = s.date || 'ไม่ระบุวัน';
                if (!dayMap.has(dKey)) {
                  const grp = { dateKey: dKey, items: [] };
                  dayMap.set(dKey, grp);
                  dayGroups.push(grp);
                }
                dayMap.get(dKey).items.push({ a, s });
              });

              return dayGroups.map((grp, grpIdx) => `
                <div class="m-schedule-day-group">
                  <div class="m-schedule-day-header">
                    <div class="m-schedule-day-left">
                      <span class="m-schedule-day-dot"></span>
                      <span class="m-schedule-day-title">${formatThaiDate(grp.dateKey)}</span>
                    </div>
                    <span class="m-schedule-day-count">${grp.items.length} รอบ</span>
                  </div>
                  <div class="m-schedule-day-cards">
                    ${grp.items.map(({ a, s }) => {
                      const r = roomMap.get(a.roomId);
                      const prepM = Number(s.prepMinutes) || 0;
                      const wrapM = Number(s.wrapMinutes) || 0;
                      const startWithPrep = new Date(new Date(s.startTime).getTime() - prepM * 60000);
                      const endWithWrap = new Date(new Date(s.endTime).getTime() + wrapM * 60000);

                      const coAssigns = appState.assignments.filter(other => 
                        other.sessionId === a.sessionId && 
                        other.roomId === a.roomId && 
                        other.proctorId !== proctor.id
                      );
                      const coProctors = coAssigns.map(other => {
                        const cp = appState.proctors.find(x => x.id === other.proctorId);
                        if (!cp) return null;
                        return {
                          name: appState.formatProctorDisplayName(cp),
                          role: other.role === 'chief' ? 'หัวหน้าห้อง' : (other.role === 'reserve' ? 'สำรอง' : 'ผู้ช่วย'),
                          phone: cp.phone || ''
                        };
                      }).filter(Boolean);

                      const roomCodeText = (r ? r.name : (a.role === 'reserve' ? 'กองอำนวยการ' : a.roomId)).replace(/\s+(\d+\)?)$/g, '\u00A0$1');
                      const roomSubText = r ? `${r.building || 'อาคาร 17'} • ชั้น ${r.floor || 1}` : 'ศูนย์ประสานงานกลาง อาคาร 17';
                      const roleBadgeStyle = a.role === 'chief'
                        ? 'background: #3B1F54; color: #FDE047; border: 1px solid #E5A823;'
                        : (a.role === 'reserve'
                          ? 'background: #FEF3C7; color: #92400E; border: 1px solid #F59E0B;'
                          : 'background: #EFF6FF; color: #1E40AF; border: 1px solid #BFDBFE;');
                      const roleDisplay = a.role === 'chief' ? 'หัวหน้าห้อง' : (a.role === 'reserve' ? 'ผู้คุมสำรอง' : 'ผู้ช่วยคุมสอบ');

                      return `
                        <div class="m-card-schedule" style="border-left: 4px solid ${a.role === 'chief' ? '#3B1F54' : '#E5A823'} !important; border-radius: 10px; padding: 11px 12px; gap: 8px;">
                          <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 8px;">
                            <div style="display: flex; align-items: flex-start; gap: 6px; min-width: 0; flex: 1;">
                              <span class="badge" style="background: #F5F2F9; color: #3B1F54; border: 1px solid #D5C7E6; font-weight: 800; font-size: 11.5px; padding: 2px 7px; flex-shrink: 0; margin-top: 1px;">${s.id}</span>
                              <strong class="m-card-round-title" style="font-size: 13.5px; font-weight: 800; color: var(--text-main); line-height: 1.35; word-break: break-word;">${s.name}</strong>
                            </div>
                            <span style="${roleBadgeStyle} font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 999px; white-space: nowrap; flex-shrink: 0;">
                              ${roleDisplay}
                            </span>
                          </div>

                          <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12.5px; color: var(--text-muted); padding: 0 2px; flex-wrap: wrap;">
                            <span>${formatThaiDate(s.date)}</span>
                            <span style="font-weight: 700; color: #3B1F54;">${formatThaiTimeRange(startWithPrep, endWithWrap)}</span>
                          </div>

                          <div class="m-card-room-box" style="background: #FFFBEB; border: 1px solid #F4DA88; border-radius: 8px; padding: 8px 10px; display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                            <div style="min-width: 0; flex: 1;">
                              <div style="font-size: 13.5px; font-weight: 800; color: #3B1F54; line-height: 1.3; text-wrap: balance;">${roomCodeText}</div>
                              <div style="font-size: 11.5px; color: #78350F; margin-top: 2px;">${roomSubText}</div>
                            </div>
                            ${r ? `
                              <button type="button" class="btn btn-secondary btn-sm btn-view-room-plan m-card-seat-btn" data-room-id="${r.id}" style="font-size: 12px; font-weight: 700; padding: 7px 11px; min-height: 38px; border-radius: 8px; background: #FFFFFF; border-color: #E5A823; color: #3B1F54; white-space: nowrap; flex-shrink: 0; display: inline-flex; align-items: center; gap: 5px;">
                                ${icon('external-link', 13)} ผังที่นั่ง
                              </button>
                            ` : ''}
                          </div>

                          ${coProctors.length > 0 ? `
                            <div style="padding-top: 7px; border-top: 1px dashed var(--border-subtle); display: flex; flex-direction: column; gap: 6px;">
                              ${coProctors.map(cp => `
                                <div style="font-size: 12.5px; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
                                  <span style="color: var(--text-muted); line-height: 1.35;">ร่วมคุม: <strong style="color: var(--text-main);">${cp.name}</strong> <span style="font-size: 11.5px;">(${cp.role})</span></span>
                                  ${cp.phone ? `<a href="tel:${cp.phone}" class="m-card-phone-link" style="color: #3B1F54; background: #F5F2F9; border: 1px solid #DDD3EE; border-radius: 999px; padding: 5px 10px; min-height: 34px; text-decoration: none; font-size: 12px; font-weight: 700; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;">${icon('phone', 12)} ${cp.phone}</a>` : ''}
                                </div>
                              `).join('')}
                            </div>
                          ` : ''}

                          ${isCheckinEnabled ? (() => {
                            const isRowOpen = this.isCheckinSessionOpen(a.sessionId);
                            const ck = this.getCheckinRecord(a.sessionId, proctor.id);
                            const st = ck?.status || 'pending';
                            const tm = ck ? fmtCheckinTime(ck.updatedAt || ck.checkedInAt) : '';
                            if (st === 'checked_in') {
                              return `
                                <div class="teacher-checkin-mobile-bar is-done">
                                  <span class="teacher-checkin-mobile-status">✓ รายงานตัวถึงห้องสอบแล้ว${tm ? ` (${tm} น.)` : ''}</span>
                                  ${isRowOpen ? `<button type="button" class="teacher-checkin-undo-link" data-action="teacher-checkin" data-session-id="${this.escapeHtml(a.sessionId)}" data-proctor-id="${this.escapeHtml(proctor.id)}" data-room-id="${this.escapeHtml(a.roomId || '')}" data-role="${this.escapeHtml(a.role || 'assistant')}" data-status="clear">ยกเลิก</button>` : ''}
                                </div>
                              `;
                            }
                            if (!isRowOpen) return '';
                            if (st === 'late') {
                              return `
                                <div class="teacher-checkin-mobile-bar is-late">
                                  <span class="teacher-checkin-mobile-status">🕒 แจ้งกำลังเดินทาง${tm ? ` (${tm} น.)` : ''}</span>
                                  <button type="button" class="btn btn-sm btn-checkin-primary" data-action="teacher-checkin" data-session-id="${this.escapeHtml(a.sessionId)}" data-proctor-id="${this.escapeHtml(proctor.id)}" data-room-id="${this.escapeHtml(a.roomId || '')}" data-role="${this.escapeHtml(a.role || 'assistant')}" data-status="checked_in">✓ ถึงห้องแล้ว</button>
                                </div>
                              `;
                            }
                            return `
                              <div class="teacher-checkin-mobile-bar is-actions">
                                <button type="button" class="btn btn-sm btn-checkin-primary teacher-checkin-mobile-btn" data-action="teacher-checkin" data-session-id="${this.escapeHtml(a.sessionId)}" data-proctor-id="${this.escapeHtml(proctor.id)}" data-room-id="${this.escapeHtml(a.roomId || '')}" data-role="${this.escapeHtml(a.role || 'assistant')}" data-status="checked_in">✓ รายงานตัวเข้าห้อง</button>
                                <button type="button" class="btn btn-sm btn-checkin-late teacher-checkin-mobile-btn" data-action="teacher-checkin" data-session-id="${this.escapeHtml(a.sessionId)}" data-proctor-id="${this.escapeHtml(proctor.id)}" data-room-id="${this.escapeHtml(a.roomId || '')}" data-role="${this.escapeHtml(a.role || 'assistant')}" data-status="late">🕒 กำลังเดินทาง</button>
                              </div>
                            `;
                          })() : ''}
                        </div>
                      `;
                    }).join('')}
                  </div>
                </div>
              `).join('');
            })()}
            ${myAssignments.length === 0 ? `
              <div style="text-align: center; padding: 28px 16px; color: var(--text-muted); font-size: 13.5px; background: var(--bg-surface-elevated); border-radius: 8px;">
                ยังไม่มีรอบสอบที่ได้รับมอบหมายในขณะนี้
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  }

  // --- 7.0.0 หน้าเปิดดูเอกสารคำสั่งแต่งตั้งคณะกรรมการกำกับการสอบภายในหน้า (Inline Viewer) ---
  renderTeacherAppointmentOrderTab() {
    const activeAssignments = (appState.confirmedAssignments && appState.confirmedAssignments.length > 0)
      ? appState.confirmedAssignments
      : (appState.assignments || []);
    const isConfirmed = appState.confirmedAssignments && appState.confirmedAssignments.length > 0;

    return `
      <div class="teacher-doc-card">
        <div class="teacher-doc-toolbar">
          <div class="teacher-doc-toolbar-info">
            <h2 class="teacher-doc-toolbar-title">
              ${icon('file-text', 18)}
              <span>เอกสารคำสั่งแต่งตั้งคณะกรรมการกำกับการสอบ</span>
            </h2>
            <div class="teacher-doc-toolbar-sub">
              ${isConfirmed
                ? 'เอกสารคำสั่งฉบับยืนยันทางการ • เปิดอ่านได้ทันทีในหน้านี้'
                : `แสดงข้อมูลจากตารางปัจจุบัน (${activeAssignments.length} รายการ) • เปิดอ่านได้ทันทีในหน้านี้`}
            </div>
          </div>
          <div class="teacher-doc-toolbar-actions">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-teacher-back-to-profile">
              กลับตารางของฉัน
            </button>
            <button type="button" class="btn btn-primary btn-sm" id="btn-teacher-print-appointment-order" style="background: #3B1F54; border-color: #3B1F54; font-weight: 700;">
              ${icon('print', 14)} พิมพ์ / ดาวน์โหลด PDF
            </button>
          </div>
        </div>
        <div class="teacher-doc-iframe-wrap">
          <iframe id="teacher-appointment-iframe" class="teacher-doc-iframe" title="เอกสารคำสั่งแต่งตั้งคณะกรรมการกำกับการสอบ"></iframe>
        </div>
      </div>
    `;
  }

  // --- 7.0.1 หน้าเลือกวันเวลาสะดวก & โควต้าคุมสอบของฉัน (สำหรับอาจารย์ และ เจ้าหน้าที่) ---
  renderMyAvailabilityTab() {
    let proctor = appState.getLoggedInProctor();
    if (!proctor && appState.proctors.length > 0) {
      const targetId = this.activeViewingProctorId || appState.proctors[0].id;
      proctor = appState.proctors.find(p => p.id === targetId) || appState.proctors[0];
    }
    if (!proctor) {
      return `
        <div class="card" style="text-align: center; padding: 40px; border-top: 4px solid var(--accent-500);">
          <div style="display: flex; justify-content: center; margin-bottom: 12px; color: var(--text-muted);">${icon('user', 44)}</div>
          <h2 style="margin-bottom: 8px;">ยังไม่พบข้อมูลผู้คุมสอบในระบบ</h2>
          <p style="color: var(--text-muted); font-size: 15px;">กรุณาเพิ่มข้อมูลผู้คุมสอบในระบบก่อน</p>
        </div>
      `;
    }

    // ดึงวันสอบทั้งหมดที่มีในระบบ
    const allExamDates = Array.from(new Set(appState.sessions.map(s => s.date))).sort();
    const availableDates = proctor.availableDates || [];

    return `
      <div style="max-width: 900px; margin: 0 auto; display: flex; flex-direction: column; gap: 20px;">
        <!-- แถบเลือกชื่ออาจารย์/ผู้คุมสอบ (สำหรับปรับความพร้อม & โควต้า) -->
        <div class="card mobile-proctor-quickbar" style="border-left: 4.5px solid var(--accent-500); background: linear-gradient(135deg, var(--bg-surface), rgba(245,158,11,0.06));">
          <div class="card-body" style="padding: 12px 14px;">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
              <div style="display: flex; align-items: center; gap: 8px;">
                <span style="display: inline-flex; color: var(--text-muted);">${icon('calendar', 24)}</span>
                <div>
                  <strong style="font-size: 15px; color: var(--text-main);">เลือกวันสะดวก & โควต้าของ:</strong>
                  <div style="font-size: 11.5px; color: var(--text-muted);">แตะเลือกชื่ออาจารย์เพื่อดูหรือกำหนดวันสะดวกและโควต้า</div>
                </div>
              </div>
              <div style="flex: 1; min-width: 240px; max-width: 100%; display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
                <select id="select-active-proctor-avail" class="form-select mobile-proctor-select" style="flex: 1; min-width: 200px; font-size: 14px; font-weight: 600; padding: 8px 12px; border: 2px solid var(--accent-500); border-radius: var(--radius-md); background-color: var(--bg-surface-elevated); color: var(--text-main); cursor: pointer;">
                  <optgroup label="สิทธิ์ผู้ดูแลระบบ">
                    <option value="admin" ${appState.isAdmin() && !this.activeViewingProctorId ? 'selected' : ''}>ผู้ดูแลระบบ (Admin) - กลับแดชบอร์ดภาพรวม</option>
                  </optgroup>
                  <optgroup label="อาจารย์ผู้คุมสอบ (Faculty)">
                    ${appState.proctors.filter(p => p.proctorType === 'faculty').map(p => `
                      <option value="${p.id}" ${proctor && proctor.id === p.id ? 'selected' : ''}>
                        ${appState.formatProctorDisplayName(p)} (${p.department || 'อาจารย์'})
                      </option>
                    `).join('')}
                  </optgroup>
                  <optgroup label="เจ้าหน้าที่ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต (Staff)">
                    ${appState.proctors.filter(p => p.proctorType === 'staff').map(p => `
                      <option value="${p.id}" ${proctor && proctor.id === p.id ? 'selected' : ''}>
                        ${appState.formatProctorDisplayName(p)} (${p.department || 'เจ้าหน้าที่'})
                      </option>
                    `).join('')}
                  </optgroup>
                </select>
                <button class="btn btn-secondary btn-sm" id="btn-open-user-modal-inline" type="button" style="white-space: nowrap; font-size: 12.5px;" title="เปิดหน้าต่างสลับบทบาทหรือเข้าสู่ระบบ">
                  สลับบัญชี
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Header Card -->
        <div class="card" style="border-top: 4px solid var(--accent-500); background: var(--bg-surface);">
          <div class="card-body" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;">
            <div style="display: flex; align-items: center; gap: 14px;">
              <div style="width: 52px; height: 52px; border-radius: 50%; background: var(--brand-purple); color: white; display: flex; align-items: center; justify-content: center; font-size: 26px; box-shadow: var(--shadow-md);">
                ${icon('calendar', 24)}
              </div>
              <div>
                <h2 style="font-size: 20px; font-weight: 700; margin: 0;">ตั้งค่าวันเวลาสะดวก & โควต้าคุมสอบของฉัน</h2>
                <div style="font-size: 13px; color: var(--text-muted); margin-top: 2px;">
                  ผู้คุมสอบ: <strong>${proctor.academicTitle ? proctor.academicTitle + ' ' : ''}${proctor.firstName} ${proctor.lastName}</strong> (${proctor.id}) | สังกัด: <strong>${proctor.department}</strong>
                </div>
              </div>
            </div>
            <button class="btn btn-secondary btn-sm" id="btn-back-to-my-profile">
              กลับไปยังตารางของฉัน
            </button>
          </div>
        </div>

        <form id="form-my-availability-preferences">
          <input type="hidden" name="proctorId" value="${proctor.id}">

          <!-- ส่วนที่ 1: เลือกวันที่สะดวกปฏิบัติหน้าที่ -->
          <div class="card" style="margin-bottom: 20px;">
            <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
              <div>
                <div class="card-title">1. เลือกวันที่สะดวกปฏิบัติหน้าที่ (Available Exam Dates)</div>
                <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
                  ระบบจะจัดตารางเฉพาะวันที่ท่านติ๊กเลือกเท่านั้น (Hard Rule H4: ห้ามจัดในวันไม่สะดวกเด็ดขาด)
                </div>
              </div>
              <div style="display: flex; gap: 6px;">
                <button type="button" class="btn btn-secondary btn-sm" data-action="select-all-dates">เลือกทุกวัน</button>
                <button type="button" class="btn btn-secondary btn-sm" data-action="clear-all-dates">ล้างการเลือก</button>
              </div>
            </div>
            <div class="card-body">
              <div style="display: flex; flex-direction: column; gap: 10px;">
                ${allExamDates.map(dStr => {
                  const isChecked = availableDates.length === 0 || availableDates.includes(dStr);
                  const sessionsOnDate = appState.sessions.filter(s => s.date === dStr);
                  return `
                    <label style="display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; background: var(--bg-surface-elevated, #f8fafc); border: 2px solid ${isChecked ? 'var(--primary-500)' : 'var(--border-subtle)'}; border-radius: var(--radius-md); cursor: pointer; transition: all 0.2s;">
                      <div style="display: flex; align-items: center; gap: 12px;">
                        <input type="checkbox" name="availableDates" value="${dStr}" ${isChecked ? 'checked' : ''} style="width: 18px; height: 18px; accent-color: var(--primary-600);">
                        <div>
                          <div style="font-weight: 700; font-size: 15px; color: var(--text-main);">
                            ${formatThaiDate(dStr)}
                          </div>
                          <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
                            ${sessionsOnDate.map(s => `• ${s.name} (${s.startTime.includes('T') ? s.startTime.split('T')[1].slice(0,5) : s.startTime} - ${s.endTime.includes('T') ? s.endTime.split('T')[1].slice(0,5) : s.endTime} น.)`).join(' ')}
                          </div>
                        </div>
                      </div>
                      <span class="badge" style="background: ${isChecked ? 'var(--success-50)' : 'var(--bg-surface)'}; color: ${isChecked ? 'var(--success-700)' : 'var(--text-muted)'}; border: 1px solid ${isChecked ? 'var(--success-200)' : 'var(--border-subtle)'}; font-weight: 600;">
                        ${isChecked ? 'ยินดีรับงาน' : 'ไม่สะดวก'}
                      </span>
                    </label>
                  `;
                }).join('')}
              </div>
            </div>
          </div>

          <!-- ส่วนที่ 2: รูปแบบกะ/ช่วงเวลาที่ต้องการ -->
          <div class="card" style="margin-bottom: 20px;">
            <div class="card-header">
              <div class="card-title">2. รูปแบบกะที่ต้องการ (Session Pattern)</div>
              <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
                ระบุลักษณะการจัดรอบสอบต่อวันที่เหมาะสมกับตารางงานของท่าน
              </div>
            </div>
            <div class="card-body">
              <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px;">
                <label style="display: flex; flex-direction: column; gap: 6px; padding: 14px; background: var(--bg-surface-elevated, #f8fafc); border: 2px solid ${proctor.sessionPattern === 'FULL_DAY_PAIRED' ? 'var(--primary-500)' : 'var(--border-subtle)'}; border-radius: var(--radius-md); cursor: pointer;">
                  <div style="display: flex; align-items: center; justify-content: space-between;">
                    <div style="display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 14px;">
                      <input type="radio" name="sessionPattern" value="FULL_DAY_PAIRED" ${proctor.sessionPattern === 'FULL_DAY_PAIRED' ? 'checked' : ''} style="accent-color: var(--primary-600);">
                      <span>เช้า + บ่าย คู่กัน</span>
                    </div>
                    <span class="badge badge-normal" style="font-size: 10px;">แนะนำ</span>
                  </div>
                  <div style="font-size: 12px; color: var(--text-muted); line-height: 1.4; padding-left: 24px;">
                    คุมทั้งวันจบในวันเดียว ลดจำนวนวันที่ต้องเดินทางมามหาวิทยาลัย
                  </div>
                </label>

                <label style="display: flex; flex-direction: column; gap: 6px; padding: 14px; background: var(--bg-surface-elevated, #f8fafc); border: 2px solid ${proctor.sessionPattern === 'SINGLE_PER_DAY' ? 'var(--primary-500)' : 'var(--border-subtle)'}; border-radius: var(--radius-md); cursor: pointer;">
                  <div style="display: flex; align-items: center; justify-content: space-between;">
                    <div style="display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 14px;">
                      <input type="radio" name="sessionPattern" value="SINGLE_PER_DAY" ${proctor.sessionPattern === 'SINGLE_PER_DAY' ? 'checked' : ''} style="accent-color: var(--primary-600);">
                      <span>วันละ 1 รอบเท่านั้น</span>
                    </div>
                  </div>
                  <div style="font-size: 12px; color: var(--text-muted); line-height: 1.4; padding-left: 24px;">
                    รับงานวันละ 1 รอบเท่านั้น สำหรับท่านที่ติดภารกิจอื่นในวันเดียวกัน
                  </div>
                </label>

                <label style="display: flex; flex-direction: column; gap: 6px; padding: 14px; background: var(--bg-surface-elevated, #f8fafc); border: 2px solid ${proctor.sessionPattern === 'ANY' ? 'var(--primary-500)' : 'var(--border-subtle)'}; border-radius: var(--radius-md); cursor: pointer;">
                  <div style="display: flex; align-items: center; justify-content: space-between;">
                    <div style="display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 14px;">
                      <input type="radio" name="sessionPattern" value="ANY" ${proctor.sessionPattern === 'ANY' ? 'checked' : ''} style="accent-color: var(--primary-600);">
                      <span>ยืดหยุ่น รอบใดก็ได้</span>
                    </div>
                  </div>
                  <div style="font-size: 12px; color: var(--text-muted); line-height: 1.4; padding-left: 24px;">
                    ยินดีรับงานเช้าหรือบ่าย หรือทั้งวันตามที่ระบบเห็นสมควร
                  </div>
                </label>
              </div>
            </div>
          </div>

          <!-- ส่วนที่ 3: เลือกโควต้าในการคุมสอบของตัวเอง -->
          <div class="card" style="margin-bottom: 20px;">
            <div class="card-header">
              <div class="card-title">3. เลือกโควต้าในการคุมสอบของตัวเอง (Personal Quota Limits)</div>
              <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
                ระบบจะคำนวณและล็อกไม่ให้จัดเกินเพดานโควต้าที่ท่านเลือกอย่างเด็ดขาด (Hard Rule H3)
              </div>
            </div>
            <div class="card-body">
              <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px;">
                <div class="form-group">
                  <label class="form-label" style="font-weight: 700;">
                    โควต้าสูงสุดต่อวัน (รอบ/วัน) <span style="color:var(--danger-500);">*</span>
                  </label>
                  <select class="form-select" name="dailyQuota" required>
                    <option value="1" ${proctor.dailyQuota === 1 ? 'selected' : ''}>1 รอบ / วัน (คุมไม่เกินวันละ 1 รอบ)</option>
                    <option value="2" ${proctor.dailyQuota !== 1 ? 'selected' : ''}>2 รอบ / วัน (คุมได้ทั้งเช้าและบ่าย)</option>
                  </select>
                  <div style="font-size: 11px; color: var(--text-muted); margin-top: 4px;">
                    * หากเลือก 1 รอบ ระบบจะไม่จัดให้ท่านคุมสองรอบในวันเดียวกัน
                  </div>
                </div>

                <div class="form-group">
                  <label class="form-label" style="font-weight: 700;">
                    โควต้ารวมสูงสุดทั้งโครงการ (รอบ) <span style="color:var(--danger-500);">*</span>
                  </label>
                  <select class="form-select" name="projectQuota" id="select-my-project-quota" style="font-size: 13px; font-weight: 600;" required>
                    ${[1, 2, 3, 4, 5, 6].map(q => `
                      <option value="${q}" ${(proctor.projectQuota === q || (!proctor.projectQuota && q === 6)) ? 'selected' : ''}>
                        โควต้า ${q} รอบ ${q === 6 ? '(เต็มโครงการ 3 วัน)' : ''}
                      </option>
                    `).join('')}
                    <option value="0" ${proctor.projectQuota === 0 ? 'selected' : ''}>0 รอบ (งดรับงาน / พักงาน)</option>
                  </select>
                  <div style="font-size: 11px; color: var(--text-muted); margin-top: 4px;">
                    * เลือกจำนวนรอบที่ท่านสะดวกคุมสอบตลอดทั้งโครงการ (1 - 6 รอบ)
                  </div>
                </div>

                <div class="form-group">
                  <label class="form-label" style="font-weight: 700;">
                    จำนวนชั่วโมงปฏิบัติงานสูงสุด (ชั่วโมง)
                  </label>
                  <input type="number" class="form-input" name="maxHours" min="1" max="50" step="0.5" value="${proctor.maxHours ?? 18}" required>
                  <div style="font-size: 11px; color: var(--text-muted); margin-top: 4px;">
                    เพดานสะสมชั่วโมงคุมสอบจริง (รวมเวลาเตรียมตัว)
                  </div>
                </div>
              </div>

              <div style="margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--border-subtle); display: flex; flex-direction: column; gap: 10px;">
                <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; font-size: 14px;">
                  <input type="checkbox" name="keepSameRoom" value="1" ${proctor.keepSameRoom !== false ? 'checked' : ''} style="width: 16px; height: 16px; accent-color: var(--primary-600);">
                  <span><strong>ขอคุมห้องเดิมตลอดวัน (Room Stickiness):</strong> หากมีงานทั้งเช้าและบ่าย ขอประจำห้องเดิม ไม่ต้องย้ายห้องสอบ</span>
                </label>

                <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; font-size: 14px;">
                  <input type="checkbox" name="isActive" value="1" ${proctor.isActive !== false ? 'checked' : ''} style="width: 16px; height: 16px; accent-color: var(--success-600);">
                  <span><strong>สถานะพร้อมปฏิบัติหน้าที่ (Active):</strong> พร้อมรับการจัดสรรงานในโครงการนี้ (หากไม่ติ๊ก = งดรับงานทุกกรณี)</span>
                </label>
              </div>
            </div>
          </div>

          <!-- ปุ่มบันทึก -->
          <div style="display: flex; justify-content: flex-end; gap: 10px; margin-bottom: 30px;">
            <button type="button" class="btn btn-secondary" id="btn-cancel-my-preferences" style="padding: 10px 20px;">
              ยกเลิก
            </button>
            <button type="submit" class="btn btn-primary" style="padding: 10px 28px; font-weight: 700; font-size: 15px; box-shadow: 0 4px 12px rgba(126,34,206,0.3);">
              บันทึกความพร้อม & โควต้าของฉัน
            </button>
          </div>
        </form>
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
