/**
 * Dashboard & Workload Analytics Views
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

export function installDashboardViews(AppViewClass) {
  const Mixin = class {
  // --- 7.0.2 หน้าข้อมูลอาคาร 17 และห้องสอบ สำหรับผู้คุมสอบ ---
  renderRoomsOverviewTab() {
    return `
      <div style="display: flex; flex-direction: column; gap: 16px;">
        <div class="card" style="border-top: 4px solid var(--primary-500); background: var(--bg-surface);">
          <div class="card-body" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
            <div style="display: flex; align-items: center; gap: 14px;">
              <div style="width: 48px; height: 48px; border-radius: 50%; background: var(--primary-600); color: white; display: flex; align-items: center; justify-content: center; font-size: 24px;">
                ${icon('building', 24)}
              </div>
              <div>
                <h2 style="font-size: 18px; font-weight: 700; margin: 0;">ทำเนียบห้องปฏิบัติการคอมพิวเตอร์และผังอาคาร 17 (CBT Center)</h2>
                <div style="font-size: 13px; color: var(--text-muted); margin-top: 2px;">
                  ศูนย์สอบคอมพิวเตอร์มาตรฐาน 10 ห้องสอบ 520 ที่นั่ง สำหรับผู้คุมสอบตรวจสอบผังโต๊ะสอบ สเปกห้อง และสิ่งอำนวยความสะดวก
                </div>
              </div>
            </div>

            <!-- Floor Switcher Buttons -->
            <div style="display: flex; gap: 8px;">
              <button class="btn btn-sm ${this.roomOverviewFloor === 1 ? 'btn-primary' : 'btn-secondary'}" data-action="switch-room-floor" data-floor="1" style="font-weight: 700;">
                ผังชั้น 1 (ห้อง 1 - 4)
              </button>
              <button class="btn btn-sm ${this.roomOverviewFloor === 2 ? 'btn-primary' : 'btn-secondary'}" data-action="switch-room-floor" data-floor="2" style="font-weight: 700;">
                ผังชั้น 2 (ห้อง 5 - 10)
              </button>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-body" style="padding: 16px;">
            ${this.roomOverviewFloor === 2 ? this.renderFloor2Blueprint() : this.renderFloor1Blueprint()}
          </div>
        </div>
      </div>
    `;
  }
  renderDashboardTab(valResult, totalSlots, assignedSlots, isComplete) {
    // แดชบอร์ดแสดงเฉพาะข้อมูลตารางที่กดยืนยันแล้วเท่านั้น (Confirmed Schedule Isolation)
    const confirmedAssigns = appState.confirmedAssignments || [];
    const dashValResult = validateSchedule({
      assignments: confirmedAssigns,
      allocations: appState.allocations,
      sessions: appState.sessions,
      proctors: appState.proctors,
      rooms: appState.rooms,
      unavailabilities: appState.unavailabilities,
      settings: appState.settings
    });
    const dashAssignedSlots = confirmedAssigns.length;
    const dashIsComplete = dashAssignedSlots >= totalSlots && dashValResult.isValid;
    const percentAssigned = totalSlots > 0 ? Math.round((dashAssignedSlots / totalSlots) * 100) : 0;

    const pendingSwapsCount = (appState.pendingSwaps || []).length;
    const needsSwapDoc = pendingSwapsCount > 0 && !appState.swapDocIssued;
    const hasDraftPending = Boolean(appState.hasUnconfirmedChanges) || (dashAssignedSlots === 0 && appState.assignments.length > 0);

    const activeRooms = appState.rooms.filter(r => r.isActive).length;
    const activeProctors = appState.proctors.filter(p => p.isActive).length;
    const chiefCount = appState.proctors.filter(p => p.isActive && p.level === 'chief').length;
    const totalCapacity = appState.rooms.reduce((s, r) => s + r.capacity, 0);

    // จัดกลุ่มรอบสอบตามวันที่
    const sessionsByDate = {};
    appState.sessions.forEach(s => {
      if (!sessionsByDate[s.date]) sessionsByDate[s.date] = [];
      sessionsByDate[s.date].push(s);
    });
    const sortedDates = Object.keys(sessionsByDate).sort();

    return `
      ${hasDraftPending ? `
        <div class="dashboard-draft-notice ${needsSwapDoc ? 'is-swap-locked' : ''}">
          <div class="dashboard-draft-notice-body">
            <span class="dashboard-draft-badge">${needsSwapDoc ? 'รอออกใบเซ็นสลับ' : 'ตารางฉบับร่างรอยืนยัน'}</span>
            <div class="dashboard-draft-text">
              <strong>${needsSwapDoc
                ? `มีการสลับ/เปลี่ยนตัวผู้คุมสอบ ${pendingSwapsCount} รายการในฉบับร่าง — ต้องออกใบเซ็นสลับจาก ผศ.ดร.ณัฐพล แสนคำ ส่งตรวจก่อนจึงจะยืนยันได้`
                : `มีตารางฉบับร่างที่จัดไว้แล้ว (${appState.assignments.length}/${totalSlots} ตำแหน่ง) แต่ยังไม่ได้กดยืนยัน`}</strong>
              <span>หน้าแดชบอร์ดนี้แสดงเฉพาะข้อมูลที่ยืนยันแล้ว (${dashAssignedSlots} ตำแหน่ง) เพื่อความเป็นระบบ กรุณาตรวจสอบและกดยืนยันตารางก่อน</span>
            </div>
          </div>
          <button class="btn btn-accent btn-sm" id="btn-goto-confirm-schedule" type="button" style="white-space: nowrap;">
            ${needsSwapDoc ? 'ไปออกใบเซ็นและยืนยัน →' : 'ไปตรวจสอบและยืนยันตาราง →'}
          </button>
        </div>
      ` : ''}

      <!-- แถบสลับมุมมองย่อยในหน้าแดชบอร์ด 3 แท็บ -->
      <div style="display: flex; flex-direction: column; gap: 8px; margin-bottom: 16px;">
        <div class="dashboard-subtab-bar app-subtab-bar">
          <button type="button" class="btn btn-sm app-subtab-btn ${this.dashboardSubTab === 'overview' ? 'btn-primary is-active' : 'btn-secondary'}" id="btn-subtab-dash-overview" data-dashboard-subtab="overview">
            ภาพรวม & รอบสอบ
          </button>
          <button type="button" class="btn btn-sm app-subtab-btn ${this.dashboardSubTab === 'personal' ? 'btn-primary is-active' : 'btn-secondary'}" id="btn-subtab-dash-personal" data-dashboard-subtab="personal">
            ตารางคุมสอบรายบุคคล
          </button>
          <button type="button" class="btn btn-sm app-subtab-btn ${this.dashboardSubTab === 'workload' ? 'btn-primary is-active' : 'btn-secondary'}" id="btn-subtab-dash-workload" data-dashboard-subtab="workload">
            ภาระงาน & สถิติ
          </button>
        </div>
      </div>

      ${this.dashboardSubTab === 'personal' ? this.renderDashboardPersonalView(confirmedAssigns) : ''}
      ${this.dashboardSubTab === 'workload' ? this.renderDashboardWorkloadView(confirmedAssigns) : ''}
      ${this.dashboardSubTab === 'overview' ? `
      <!-- สรุปตัวชี้วัดหลัก 4 การ์ด (Modern KPI Cards v2) -->
      <div class="metrics-grid-modern">
        <!-- การ์ด 1: ห้องสอบ CBT -->
        <div class="kpi-card-v2 accent-primary" data-action="view-kpi-rooms" role="button" tabindex="0" title="คลิกเพื่อดูรายละเอียดห้องปฏิบัติการคอมพิวเตอร์ (CBT) ทั้ง 10 ห้อง">
          <div class="kpi-card-v2-header">
            <div class="kpi-icon-circle cbt">${icon('monitor', 20)}</div>
            <span class="kpi-click-badge">ดูห้อง ${icon('external-link', 11)}</span>
          </div>
          <div class="kpi-title-text">ห้องปฏิบัติการ CBT (อาคาร 17)</div>
          <div class="kpi-value-row">
            <div class="kpi-huge-number">${activeRooms} <span class="kpi-unit-label">ห้อง</span></div>
            ${(() => {
              const totalDis = (appState.rooms || []).reduce((s, r) => s + ((r.disabledSeats || []).length), 0);
              const totalUsable = Math.max(0, totalCapacity - totalDis);
              return totalDis > 0 
                ? `<div style="font-size: 13px; font-weight: 700; color: #15803D;">${totalUsable} เครื่อง (พร้อมใช้) / รวม ${totalCapacity}</div>`
                : `<div style="font-size: 13px; font-weight: 700; color: var(--primary-600);">${totalCapacity} เครื่อง</div>`;
            })()}
          </div>
          <div class="kpi-sub-detail">
            <span>ชั้น 1 (4 ห้อง) &bull; ชั้น 2 (6 ห้อง)</span>
          </div>
        </div>

        <!-- การ์ด 2: ผู้คุมสอบในระบบ -->
        <div class="kpi-card-v2 accent-primary" data-action="view-kpi-proctors" role="button" tabindex="0" title="คลิกเพื่อดูรายชื่อและสถานะผู้คุมสอบทั้งหมด">
          <div class="kpi-card-v2-header">
            <div class="kpi-icon-circle proctors">${icon('users', 20)}</div>
            <span class="kpi-click-badge">ดูรายชื่อ ${icon('external-link', 11)}</span>
          </div>
          <div class="kpi-title-text">ผู้คุมสอบในระบบ</div>
          <div class="kpi-value-row">
            <div class="kpi-huge-number">${activeProctors} <span class="kpi-unit-label">คน</span></div>
            <div style="font-size: 13px; font-weight: 700; color: var(--brand-purple);">หัวหน้า ${chiefCount} คน</div>
          </div>
          <div class="kpi-sub-detail">
            <span>หัวหน้าห้อง ${chiefCount} &bull; ผู้ช่วย ${activeProctors - chiefCount} คน</span>
          </div>
        </div>

        <!-- การ์ด 3: สถานะการจัดตาราง (เฉพาะที่ยืนยันแล้ว) -->
        <div class="kpi-card-v2 ${dashIsComplete ? 'accent-success' : 'accent-warning'}" data-action="view-kpi-schedule-status" role="button" tabindex="0" title="คลิกเพื่อดูสถานะความคืบหน้าการจัดตารางรายรอบ (เฉพาะตารางที่ยืนยันแล้ว)">
          <div class="kpi-card-v2-header">
            <div class="kpi-icon-circle schedule">${icon('calendar', 20)}</div>
            <span class="kpi-click-badge">ความคืบหน้า ${icon('external-link', 11)}</span>
          </div>
          <div class="kpi-title-text">ความคืบหน้าจัดตาราง (ยืนยันแล้ว)</div>
          <div class="kpi-value-row">
            <div class="kpi-huge-number" style="color: ${dashIsComplete ? 'var(--success-500)' : 'var(--warning-600)'};">
              ${percentAssigned}%
            </div>
            <div style="font-size: 13px; font-weight: 700; color: var(--text-muted);">${dashAssignedSlots} / ${totalSlots} ที่นั่ง</div>
          </div>
          <div class="kpi-sub-detail">
            <div class="session-progress-track" style="flex: 1; height: 5px;">
              <div class="session-progress-fill ${dashIsComplete ? 'complete' : 'incomplete'}" style="width: ${percentAssigned}%;"></div>
            </div>
            <span style="font-weight: 600;">${dashIsComplete ? 'ยืนยันครบสมบูรณ์' : (dashAssignedSlots === 0 ? 'รอยืนยันตาราง' : `ขาด ${totalSlots - dashAssignedSlots}`)}</span>
          </div>
        </div>

        <!-- การ์ด 4: ตรวจสอบกฎเกณฑ์ H1-H8 (เฉพาะที่ยืนยันแล้ว) -->
        <div class="kpi-card-v2 ${dashValResult.errorCount > 0 ? 'accent-danger' : (dashValResult.warningCount > 0 ? 'accent-warning' : 'accent-success')}" data-action="view-kpi-rules-audit" role="button" tabindex="0" title="คลิกเพื่อดูรายงานการตรวจสอบกฎ H1-H8 และ S1-S7">
          <div class="kpi-card-v2-header">
            <div class="kpi-icon-circle rules">${icon('shield', 20)}</div>
            <span class="kpi-click-badge">ผลตรวจสอบ ${icon('external-link', 11)}</span>
          </div>
          <div class="kpi-title-text">ผลตรวจสอบกฎระเบียบ</div>
          <div class="kpi-value-row">
            <div class="kpi-huge-number" style="color: ${dashValResult.errorCount > 0 ? 'var(--danger-500)' : 'var(--success-500)'};">
              ${dashValResult.errorCount} <span class="kpi-unit-label" style="font-size: 14px;">ข้อผิดพลาด</span>
            </div>
            <div style="font-size: 12px; font-weight: 600; color: var(--text-muted);">${dashValResult.warningCount} คำเตือน (Soft)</div>
          </div>
          <div class="kpi-sub-detail">
            <span>${dashValResult.errorCount > 0 ? ' ต้องแก้ไขก่อนใช้งานจริง' : (dashAssignedSlots === 0 ? 'ยังไม่มีตารางที่ยืนยัน' : ' ผ่านเกณฑ์ Hard Rules H1-H8 ครบถ้วน')}</span>
          </div>
        </div>
      </div>

      ${dashValResult.violations.length > 0 ? `
      <!-- กล่องสรุปข้อผิดพลาดและคำเตือนแบบกระชับ -->
      <div class="violations-summary-card ${dashValResult.errorCount > 0 ? 'has-error' : ''}">
        <div class="violations-summary-header">
          <div style="display: flex; align-items: center; gap: 10px;">
            <span style="font-size: 18px;">${dashValResult.errorCount > 0 ? '' : ''}</span>
            <div>
              <strong style="color: ${dashValResult.errorCount > 0 ? 'var(--danger-600)' : 'var(--warning-600)'};">
                ${dashValResult.errorCount > 0 ? `พบข้อผิดพลาดที่ขัดกฎ Hard Constraints (${dashValResult.errorCount} ข้อ)` : `พบข้อสังเกต Soft Constraints (${dashValResult.warningCount} รายการ)`}
              </strong>
              <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
                แสดงตัวอย่าง 3 รายการแรก — คลิกปุ่มขวามือเพื่อดูและแก้ไขแบบเจาะลึก
              </div>
            </div>
          </div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span class="violations-badge-counter">${dashValResult.violations.length} รายการ</span>
            <button class="btn btn-secondary btn-sm" data-action="view-kpi-rules-audit">
              ดูทั้งหมด ${icon('external-link', 11)}
            </button>
          </div>
        </div>
        <div style="padding: 14px 18px; display: flex; flex-direction: column; gap: 8px; background: var(--bg-surface);">
          ${dashValResult.violations.slice(0, 3).map(v => `
            <div class="alert ${v.severity === 'error' ? 'alert-danger' : 'alert-warning'}" style="margin: 0; padding: 10px 14px;">
              <div>
                <strong>[${v.ruleCode}] ${v.ruleName}:</strong> ${v.message}<br>
                <span style="font-size: 12px; opacity: 0.9;">แนะนำ: ${v.suggestion}</span>
              </div>
            </div>
          `).join('')}
        </div>
      </div>` : ''}

      <!-- รายการรอบการสอบ (Sessions Master Section) จัดกลุ่มตามวันที่ สะอาด สบายตา (โหมดดูข้อมูลอย่างเดียว) -->
      <div class="card">
        <div class="card-header" style="flex-wrap: wrap; gap: 10px;">
          <div>
            <div class="card-title">รายการรอบการทดสอบ (${appState.sessions.length} รอบ)</div>
            <div class="card-subtitle">แสดงเฉพาะข้อมูลตารางผู้คุมสอบที่ผ่านการกดยืนยันแล้ว (${dashAssignedSlots}/${totalSlots} ตำแหน่ง)</div>
          </div>
          <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
            <!-- สลับมุมมอง: ตารางละเอียด vs การ์ดสรุป -->
            <div class="view-toggle-group">
              <button class="view-toggle-btn ${this.dashboardSessionView === 'table' ? 'active' : ''}" data-session-view="table" title="แสดงตารางข้อมูลแบบละเอียด">
                ตารางละเอียด
              </button>
              <button class="view-toggle-btn ${this.dashboardSessionView === 'cards' ? 'active' : ''}" data-session-view="cards" title="แสดงการ์ดข้อมูลแบบกระชับ">
                การ์ดสรุป
              </button>
            </div>
            <button class="btn btn-primary btn-sm" id="btn-go-scheduler-full">
              ดูการจัดตารางคุมสอบ →
            </button>
          </div>
        </div>

        <div class="card-body">
          ${this.dashboardSessionView === 'cards' ? `
            <!-- มุมมองการ์ดจัดกลุ่มตามวันที่ (Grouped by Date) -->
            <div class="session-date-groups-wrapper">
              ${sortedDates.map((dateStr, dateIdx) => {
                const daySessions = sessionsByDate[dateStr];
                return `
                  <div class="session-date-group">
                    <div class="session-date-header">
                      <span class="session-date-day-badge">วันที่ ${dateIdx + 1}</span>
                      <strong class="session-date-text">${formatThaiDate(dateStr, true)}</strong>
                      <span class="session-date-count">(${daySessions.length} รอบสอบ)</span>
                    </div>

                    <div class="session-cards-grid">
                      ${daySessions.map(s => {
                        const sAllocs = appState.allocations.filter(a => a.sessionId === s.id);
                        const sAssigns = confirmedAssigns.filter(a => a.sessionId === s.id);
                        const neededInSession = this.getSessionRequiredSlots(s.id);
                        const isFull = sAssigns.length >= neededInSession;
                        const percentFull = neededInSession > 0 ? Math.min(100, Math.round((sAssigns.length / neededInSession) * 100)) : 0;

                        return `
                          <div class="session-card-modern ${isFull ? 'session-full' : 'session-incomplete'}">
                            <div class="session-card-header-clean">
                              <div style="display: flex; align-items: center; gap: 8px;">
                                <span class="session-id-pill ${isFull ? 'pill-success' : 'pill-warning'}">${s.id}</span>
                                <h4 class="session-card-title-clean">${s.name}</h4>
                              </div>
                              <span class="session-time-badge">
                                ${formatThaiTimeRange(s.startTime, s.endTime)}
                              </span>
                            </div>

                            <div class="session-meta-strip">
                              <span><strong>${sAllocs.length}</strong> ห้อง</span>
                              <span>&bull;</span>
                              <span><strong>${s.totalExaminees}</strong> คน</span>
                              <span>&bull;</span>
                              <span style="font-size: 11.5px; color: var(--text-muted);">เตรียมตัว ${s.prepMinutes} น. / สรุปงาน ${s.wrapMinutes} น.</span>
                            </div>

                            <!-- แถบสถานะผู้คุมสอบประจำรอบ -->
                            <div class="session-proctor-meter-clean">
                              <div style="display: flex; justify-content: space-between; align-items: center; font-size: 12px; margin-bottom: 4px;">
                                <span style="color: var(--text-muted);">${s.prepMinutes ? 'ผู้คุมสอบประจำรอบ:' : 'ผู้คุมสอบ:'}</span>
                                <span class="session-status-badge ${isFull ? 'badge-complete' : 'badge-incomplete'}">
                                  ${isFull ? `ยืนยันครบแล้ว (${sAssigns.length}/${neededInSession})` : (sAssigns.length === 0 ? `รอยืนยันตาราง (0/${neededInSession})` : ` ขาด ${neededInSession - sAssigns.length} คน (${sAssigns.length}/${neededInSession})`)}
                                </span>
                              </div>
                              <div class="session-progress-track" style="height: 6px;">
                                <div class="session-progress-fill ${isFull ? 'complete' : 'incomplete'}" style="width: ${percentFull}%;"></div>
                              </div>
                            </div>

                            <!-- ปุ่มดำเนินการประจำการ์ด (โหมดดูข้อมูล) -->
                            <div class="session-card-actions-clean">
                              <button class="btn btn-primary btn-sm" data-action="view-session-scheduler" data-session-id="${s.id}" style="width: 100%; font-size: 12px; justify-content: center;">
                                ดูตาราง →
                              </button>
                            </div>
                          </div>
                        `;
                      }).join('')}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : `
            <!-- มุมมองตารางแบบละเอียด (Table View) -->
            <div class="table-wrapper" style="border: none;">
              <table class="data-table dashboard-sessions-table">
                <thead>
                  <tr>
                    <th>รหัสรอบ</th>
                    <th>ชื่อการสอบ</th>
                    <th>วันที่</th>
                    <th>เวลาสอบจริง</th>
                    <th>เวลาปฏิบัติงาน (รวม prep/wrap)</th>
                    <th>จำนวนห้อง</th>
                    <th>ผู้เข้าสอบรวม</th>
                    <th>สถานะผู้คุม</th>
                    <th style="text-align: center;">จัดการ</th>
                  </tr>
                </thead>
                <tbody>
                  ${appState.sessions.map(s => {
                    const sAllocs = appState.allocations.filter(a => a.sessionId === s.id);
                    const sAssigns = confirmedAssigns.filter(a => a.sessionId === s.id);
                    const neededInSession = this.getSessionRequiredSlots(s.id);
                    const isFull = sAssigns.length >= neededInSession;

                    return `
                      <tr class="dashboard-session-row-clickable" data-action="view-session-scheduler" data-session-id="${s.id}" title="คลิกเพื่อดูรายละเอียดและตารางผู้คุมสอบของรอบนี้">
                        <td class="dash-td-id" data-label="รหัสรอบ"><strong>${s.id}</strong></td>
                        <td class="dash-td-name" data-label="ชื่อการสอบ"><strong style="color: var(--brand-purple);">${s.name}</strong></td>
                        <td class="dash-td-field" data-label="วันที่">${formatThaiDate(s.date)}</td>
                        <td class="dash-td-field" data-label="เวลาสอบจริง">${formatThaiTimeRange(s.startTime, s.endTime)}</td>
                        <td class="dash-td-field" data-label="เวลาปฏิบัติงาน">${formatThaiTimeRange(new Date(new Date(s.startTime).getTime() - s.prepMinutes * 60000), new Date(new Date(s.endTime).getTime() + s.wrapMinutes * 60000))}</td>
                        <td class="dash-td-field" data-label="จำนวนห้อง">${sAllocs.length} ห้อง</td>
                        <td class="dash-td-field" data-label="ผู้เข้าสอบรวม">${s.totalExaminees} คน</td>
                        <td class="dash-td-field" data-label="สถานะผู้คุม">
                          <span class="badge ${isFull ? 'badge-normal' : 'badge-warning'}">
                            ${isFull ? 'ยืนยันครบแล้ว' : (sAssigns.length === 0 ? 'รอยืนยันตาราง' : `ขาดอีก ${neededInSession - sAssigns.length} คน`)} (${sAssigns.length}/${neededInSession})
                          </span>
                        </td>
                        <td class="dash-td-actions" data-label="จัดการ" style="text-align: center; white-space: nowrap;">
                          <button class="btn btn-secondary btn-sm" type="button" data-action="view-session-scheduler" data-session-id="${s.id}" style="padding: 3px 10px; font-size: 12px;" title="ดูรายละเอียดและตารางผู้คุมรอบนี้">
                            ดูรายละเอียด →
                          </button>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          `}
        </div>
      </div>
      ` : ''}
    `;
  }

  // --- แดชบอร์ด: ตารางคุมสอบรายบุคคล (ย้ายมาจากตารางผู้คุมสอบ/ผู้คุมสอบ) ---
  renderDashboardPersonalView(confirmedAssigns) {
    const sessionMap = new Map(appState.sessions.map(s => [s.id, s]));
    const roomMap = new Map(appState.rooms.map(r => [r.id, r]));
    const proctors = appState.proctors || [];
    const isUsingDraft = (!confirmedAssigns || confirmedAssigns.length === 0) && (appState.assignments || []).length > 0;
    const assignments = (confirmedAssigns && confirmedAssigns.length > 0) ? confirmedAssigns : (appState.assignments || []);

    const assignedProctorIds = new Set(assignments.map(a => a.proctorId));
    const assignedCount = assignedProctorIds.size;
    const avgWorkload = proctors.length > 0 ? (assignments.length / proctors.length).toFixed(1) : 0;

    const query = (this.proctorSearchQuery || '').trim().toLowerCase();
    let displayProctors = proctors;
    if (query) {
      displayProctors = proctors.filter(p => {
        const fullName = `${p.academicTitle || ''} ${p.firstName || ''} ${p.lastName || ''}`.toLowerCase();
        const id = (p.id || '').toLowerCase();
        const dept = (p.department || '').toLowerCase();
        return fullName.includes(query) || id.includes(query) || dept.includes(query);
      });
    }

    return `
      <div style="display: flex; flex-direction: column; gap: 14px;">
        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;">
          <div>
            <h2 style="margin: 0; font-size: 20px; font-weight: 800; color: var(--text-main); display: flex; align-items: center; gap: 8px;">
              <span>ตารางคุมสอบรายบุคคล และภาระงาน</span>
              ${isUsingDraft ? '<span class="badge badge-warning" style="font-size: 11px; font-weight: normal;">(ข้อมูลจากฉบับร่างรอยืนยัน)</span>' : '<span class="badge badge-normal" style="font-size: 11px; font-weight: normal;">(ตารางยืนยันแล้ว)</span>'}
            </h2>
            <p style="margin: 3px 0 0; font-size: 13px; color: var(--text-muted);">
              ตรวจสอบรายการรอบสอบที่ได้รับมอบหมาย และชั่วโมงปฏิบัติงานของกรรมการแต่ละท่าน
            </p>
          </div>
          <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
            <button class="btn btn-primary btn-sm" id="btn-goto-scheduler-from-dash-personal" data-action="goto-scheduler" type="button" style="font-weight: 700; display: inline-flex; align-items: center; gap: 6px;">
              <span>ไปที่จัดตารางคุมสอบ</span>
              <span>→</span>
            </button>
            <button class="btn btn-secondary btn-sm" id="btn-export-workload-csv" data-action="export-csv-proctors" type="button" style="font-size: 12.5px; display: inline-flex; align-items: center; gap: 6px;">
              ${icon('download', 14)} ส่งออกรายงาน CSV
            </button>
          </div>
        </div>

        <!-- 3 KPI Cards -->
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px;">
          <div class="card kpi-hover-card is-accent-purple" style="border-left: 4px solid var(--brand-purple, #3B1F54);">
            <div class="card-body" style="padding: 12px 16px;">
              <div style="font-size: 12px; color: var(--text-muted); font-weight: 600;">บุคลากรทั้งหมด</div>
              <div style="font-size: 22px; font-weight: 800; color: var(--text-main); margin-top: 2px;">
                ${proctors.length} <span style="font-size: 13px; font-weight: 500; color: var(--text-muted);">ท่าน</span>
              </div>
            </div>
          </div>
          <div class="card kpi-hover-card is-accent-green" style="border-left: 4px solid #15803D;">
            <div class="card-body" style="padding: 12px 16px;">
              <div style="font-size: 12px; color: #15803D; font-weight: 600;">ได้รับมอบหมายแล้ว</div>
              <div style="font-size: 22px; font-weight: 800; color: #15803d; margin-top: 2px;">
                ${assignedCount} <span style="font-size: 13px; font-weight: 500; color: var(--text-muted);">ท่าน (${Math.round((assignedCount / (proctors.length || 1)) * 100)}%)</span>
              </div>
            </div>
          </div>
          <div class="card kpi-hover-card is-accent-gold" style="border-left: 4px solid #D97706;">
            <div class="card-body" style="padding: 12px 16px;">
              <div style="font-size: 12px; color: #B45309; font-weight: 600;">ภาระงานเฉลี่ย</div>
              <div style="font-size: 22px; font-weight: 800; color: #B45309; margin-top: 2px;">
                ${avgWorkload} <span style="font-size: 13px; font-weight: 500; color: var(--text-muted);">รอบ/ท่าน (รวม ${assignments.length} ตำแหน่ง)</span>
              </div>
            </div>
          </div>
        </div>

        <!-- รายการตารางรายบุคคล พร้อมช่องค้นหา -->
        <div class="card">
          <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
            <div class="card-title">ปฏิทินตารางคุมสอบรายบุคคล (${displayProctors.length} ท่าน)</div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <div style="position: relative;">
                <input type="text" id="input-search-proctor" class="form-input" style="max-width: 250px; padding-left: 30px;" placeholder="ค้นหาชื่อผู้คุม..." value="${this.proctorSearchQuery || ''}">
                <span style="position: absolute; left: 9px; top: 50%; transform: translateY(-50%); color: var(--text-muted); pointer-events: none;">${icon('search', 14)}</span>
              </div>
              ${query ? `
                <button class="btn btn-ghost btn-sm" id="btn-clear-proctor-search" type="button" style="font-size: 12px; padding: 4px 8px;">
                  ล้างค้นหา
                </button>
              ` : ''}
            </div>
          </div>
          <div class="card-body" style="padding: 0; overflow-x: auto;">
            <table class="data-table" style="width: 100%; border-collapse: collapse; font-size: 13px;">
              <thead>
                <tr style="background: var(--bg-surface-elevated, #f8fafc); border-bottom: 2px solid var(--border-subtle); text-align: left;">
                  <th style="padding: 10px 14px; width: 50px; text-align: center;">ลำดับ</th>
                  <th style="padding: 10px 14px; min-width: 180px;">ผู้คุมสอบ (ชื่อ-สกุล)</th>
                  <th style="padding: 10px 14px; width: 120px;">ประเภท/สังกัด</th>
                  <th style="padding: 10px 14px; min-width: 250px;">รอบการสอบที่ได้รับมอบหมาย</th>
                  <th style="padding: 10px 14px; width: 100px; text-align: center;">ชั่วโมงรวม</th>
                  <th style="padding: 10px 14px; width: 150px;">ภาระงานเทียบโควต้า</th>
                  <th style="padding: 10px 14px; width: 100px; text-align: center;">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                ${displayProctors.length === 0 ? `
                  <tr>
                    <td colspan="7" style="text-align: center; padding: 32px; color: var(--text-muted);">
                      ไม่พบข้อมูลผู้คุมสอบที่ตรงกับคำค้นหา "${query}"
                    </td>
                  </tr>
                ` : displayProctors.map((p, idx) => {
                  const assigns = assignments.filter(a => a.proctorId === p.id);
                  const quota = p.projectQuota || 6;
                  const ratio = assigns.length / quota;
                  const totalHrs = (assigns.length * 3.5).toFixed(1);

                  return `
                    <tr style="border-bottom: 1px solid var(--border-subtle);">
                      <td style="padding: 10px 14px; text-align: center; color: var(--text-muted); font-weight: 600;">${idx + 1}</td>
                      <td style="padding: 10px 14px;">
                        <div style="font-weight: 700; color: var(--text-main);">${p.academicTitle ? p.academicTitle + ' ' : ''}${p.firstName} ${p.lastName}</div>
                        <div style="font-size: 11px; color: var(--text-muted);">${p.id} • ${p.level === 'chief' ? 'หัวหน้าห้องได้' : 'ผู้ช่วย'}</div>
                      </td>
                      <td style="padding: 10px 14px;">
                        <span class="role-tag ${p.proctorType === 'faculty' ? 'teacher' : 'proctor'}" style="font-size: 10px; padding: 1px 6px;">
                          ${p.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่'}
                        </span>
                        <div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">${p.department}</div>
                      </td>
                      <td style="padding: 10px 14px;">
                        <div style="display: flex; flex-wrap: wrap; gap: 5px;">
                          ${assigns.map(a => {
                            const s = sessionMap.get(a.sessionId);
                            const r = a.roomId ? roomMap.get(a.roomId) : null;
                            const dStr = s ? formatThaiDate(s.date).replace('2569', '69') : '';
                            return `
                              <span class="badge ${a.status === 'locked' ? 'badge-locked' : 'badge-normal'} personal-schedule-link-badge"
                                    role="button"
                                    tabindex="0"
                                    data-action="goto-scheduler"
                                    data-proctor-id="${p.id}"
                                    data-session-id="${a.sessionId}"
                                    data-assign-id="${a.id}"
                                    data-alloc-id="${a.allocationId || ''}"
                                    style="font-size: 11px; padding: 2px 7px; cursor: pointer;"
                                    title="คลิกเพื่อดูตำแหน่งของ ${p.firstName} ${p.lastName} ในรอบ ${s?.id || a.sessionId} ห้อง ${r?.name || 'สำรอง'}">
                                ${dStr} ${s?.name?.includes('เช้า') ? 'เช้า' : 'บ่าย'} (${r ? r.name : 'สำรอง'})
                              </span>
                            `;
                          }).join('') || '<span style="color: var(--text-muted); font-size: 12px;">(ยังไม่มีรอบมอบหมาย)</span>'}
                        </div>
                      </td>
                      <td style="padding: 10px 14px; text-align: center; font-weight: 700; color: var(--text-main);">${totalHrs} ชม.</td>
                      <td style="padding: 10px 14px;">
                        <div class="workload-bar-container">
                          <div style="display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 2px;">
                            <span>${assigns.length} / ${quota} รอบ</span>
                            <span style="font-weight: 700;">${Math.round(ratio * 100)}%</span>
                          </div>
                          <div class="workload-bar-track" style="height: 6px; background: #e2e8f0; border-radius: 3px; overflow: hidden;">
                            <div class="workload-bar-fill ${ratio > 1 ? 'workload-fill-danger' : (ratio >= 0.8 ? 'workload-fill-warning' : 'workload-fill-normal')}" 
                                 style="width: ${Math.min(100, Math.round(ratio * 100))}%; height: 100%; border-radius: 3px;"></div>
                          </div>
                        </div>
                      </td>
                      <td style="padding: 10px 14px; text-align: center; white-space: nowrap;">
                        <button class="btn btn-secondary btn-sm" data-action="goto-scheduler" data-proctor-id="${p.id}" type="button" style="padding: 3px 10px; font-size: 12px;" title="ไปจัดการ/แก้ไขที่ตารางผู้คุมสอบ">
                          ไปแก้ไข →
                        </button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  // --- แดชบอร์ด: สรุปภาระงานและสถิติ (ย้ายมาจากตารางผู้คุมสอบ) ---
  renderDashboardWorkloadView(confirmedAssigns) {
    const proctors = appState.proctors || [];
    const isUsingDraft = (!confirmedAssigns || confirmedAssigns.length === 0) && (appState.assignments || []).length > 0;
    const assignments = (confirmedAssigns && confirmedAssigns.length > 0) ? confirmedAssigns : (appState.assignments || []);

    const analyticsKey = `${assignments.length}:${proctors.length}`;
    if (this._pythonAnalyticsKey !== analyticsKey && !this._pythonAnalyticsLoading) {
      this.ensurePythonAnalyticsLoaded(false, analyticsKey);
    }

    const counts = proctors.map(p => assignments.filter(a => a.proctorId === p.id).length);
    const mean = counts.reduce((a, b) => a + b, 0) / Math.max(1, counts.length);
    const variance = counts.reduce((sum, c) => sum + Math.pow(c - mean, 2), 0) / Math.max(1, counts.length);
    const sd = Math.sqrt(variance);
    const pa = this._pythonAnalytics;
    const fairnessPct = pa && typeof pa.fairnessIndex === 'number' ? (Math.round(pa.fairnessIndex * 1000) / 10).toFixed(1) : null;

    return `
      <div style="display: flex; flex-direction: column; gap: 14px;">
        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;">
          <div>
            <h2 style="margin: 0; font-size: 20px; font-weight: 800; color: var(--text-main); display: flex; align-items: center; gap: 8px;">
              <span>สรุปภาระงานและสถิติการกระจายงาน (Workload & Fairness)</span>
              ${isUsingDraft ? '<span class="badge badge-warning" style="font-size: 11px; font-weight: normal;">(ข้อมูลจากฉบับร่างรอยืนยัน)</span>' : '<span class="badge badge-normal" style="font-size: 11px; font-weight: normal;">(ตารางยืนยันแล้ว)</span>'}
            </h2>
            <p style="margin: 3px 0 0; font-size: 13px; color: var(--text-muted);">
              สถิติการกระจายภาระงาน ค่าเฉลี่ย ส่วนเบี่ยงเบนมาตรฐาน (SD) และสัดส่วนอาจารย์ : เจ้าหน้าที่
            </p>
          </div>
          <div>
            <button class="btn btn-primary btn-sm" id="btn-goto-scheduler-from-dash-workload" data-action="goto-scheduler" type="button" style="font-weight: 700; display: inline-flex; align-items: center; gap: 6px;">
              <span>ไปที่จัดตารางคุมสอบ</span>
              <span>→</span>
            </button>
          </div>
        </div>

        <div class="metrics-grid">
          <div class="metric-card">
            <div class="metric-label">ภาระงานเฉลี่ย</div>
            <div class="metric-value">${mean.toFixed(1)} <span style="font-size: 15px; font-weight: normal;">รอบ/คน</span></div>
            <div class="metric-sub">จากจำนวนรอบสอบทั้งหมด (รวม ${assignments.length} ตำแหน่ง)</div>
          </div>

          <div class="metric-card">
            <div class="metric-label">ส่วนเบี่ยงเบนมาตรฐาน (SD)</div>
            <div class="metric-value" style="color: ${sd < 1.0 ? 'var(--success-500)' : 'var(--warning-500)'}">
              ${sd.toFixed(2)}
            </div>
            <div class="metric-sub">${sd < 1.0 ? 'กระจายงานดีเยี่ยมมาก (เกณฑ์ SD < 1.0)' : 'กระจายงานอยู่ในเกณฑ์ปกติ'}</div>
          </div>

          <div class="metric-card">
            <div class="metric-label">สัดส่วนอาจารย์ : เจ้าหน้าที่</div>
            <div class="metric-value">50 : 50</div>
            <div class="metric-sub">ผสมผสานตามเกณฑ์ soft constraint S5</div>
          </div>
        </div>

        <!-- ผลวิเคราะห์เชิงลึกจาก Python Analytics Microservice -->
        <div class="card" id="python-analytics-card" style="border-left: 4px solid #3B1F54;">
          <div class="card-header" style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
            <div>
              <div class="card-title" style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                <span>ผลวิเคราะห์ความยุติธรรมและภาระงาน (Python Analytics)</span>
                ${pa?.engine ? `<span class="badge ${pa.engine.startsWith('python') ? 'badge-normal' : 'badge-warning'}" style="font-size: 11px;">${pa.engine.startsWith('python') ? `ประมวลผลโดย ${this.escapeHtml(pa.engine)}` : 'ประมวลผลโดย Node.js Fallback'}</span>` : ''}
              </div>
              <div class="card-subtitle">คำนวณดัชนีความยุติธรรม (Jain's Fairness Index) และการกระจายตัวของภาระงานรายบุคคล</div>
            </div>
            <div style="display: flex; align-items: center; gap: 8px;">
              ${this.isPythonAnalyticsOpen ? `
                <button type="button" class="btn btn-secondary btn-sm" id="btn-refresh-python-analytics" ${this._pythonAnalyticsLoading ? 'disabled' : ''} style="font-weight: 600;">
                  ${this._pythonAnalyticsLoading ? 'กำลังคำนวณ...' : 'คำนวณใหม่'}
                </button>
              ` : ''}
              <button type="button" class="btn btn-secondary btn-sm" id="btn-toggle-python-analytics" aria-expanded="${this.isPythonAnalyticsOpen ? 'true' : 'false'}" style="font-weight: 600; display: inline-flex; align-items: center; gap: 4px;">
                ${this.isPythonAnalyticsOpen ? `${icon('chevron-up', 12)} ซ่อน` : `${icon('chevron-down', 12)} เปิดดู`}
              </button>
            </div>
          </div>
          <div class="card-body" style="${this.isPythonAnalyticsOpen ? '' : 'display: none;'}">
            ${pa ? `
              <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px;">
                <div style="padding: 12px 14px; border-radius: 10px; background: var(--bg-surface-elevated, #F8FAFC); border: 1px solid var(--border-subtle, #E2E8F0);">
                  <div style="font-size: 12px; color: var(--text-muted); font-weight: 600;">ดัชนีความยุติธรรม (Fairness Index)</div>
                  <div style="font-size: 22px; font-weight: 800; color: var(--brand-purple-light, #5B2C82); margin-top: 4px;">${fairnessPct}% <span style="font-size: 12px; font-weight: 500; color: var(--text-muted);">(${pa.fairnessIndex})</span></div>
                  <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">ผู้ปฏิบัติหน้าที่ ${pa.activeProctors} ท่าน / ${pa.totalAssignments} ตำแหน่ง</div>
                </div>
                <div style="padding: 12px 14px; border-radius: 10px; background: var(--bg-surface-elevated, #F8FAFC); border: 1px solid var(--border-subtle, #E2E8F0);">
                  <div style="font-size: 12px; color: var(--text-muted); font-weight: 600;">ภาระงานเฉลี่ย ± ส่วนเบี่ยงเบน (SD)</div>
                  <div style="font-size: 22px; font-weight: 800; color: var(--text-main); margin-top: 4px;">${pa.workloadStats?.mean ?? '-'} ± ${pa.workloadStats?.stdev ?? '-'} <span style="font-size: 12px; font-weight: 500; color: var(--text-muted);">รอบ</span></div>
                  <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">ต่ำสุด ${pa.workloadStats?.min ?? 0} รอบ • สูงสุด ${pa.workloadStats?.max ?? 0} รอบ</div>
                </div>
                <div style="padding: 12px 14px; border-radius: 10px; background: ${pa.overQuotaCount > 0 ? 'rgba(239, 68, 68, 0.08)' : 'rgba(16, 185, 129, 0.08)'}; border: 1px solid ${pa.overQuotaCount > 0 ? 'rgba(239, 68, 68, 0.28)' : 'rgba(16, 185, 129, 0.28)'};">
                  <div style="font-size: 12px; color: ${pa.overQuotaCount > 0 ? 'var(--danger-500, #DC2626)' : 'var(--success-500, #059669)'}; font-weight: 600;">ผู้คุมสอบที่เกินโควต้า</div>
                  <div style="font-size: 22px; font-weight: 800; color: ${pa.overQuotaCount > 0 ? 'var(--danger-500, #DC2626)' : 'var(--success-500, #059669)'}; margin-top: 4px;">${pa.overQuotaCount ?? 0} <span style="font-size: 13px; font-weight: 600;">ท่าน</span></div>
                  <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">${pa.overQuotaCount > 0 ? 'ควรปรับเกลี่ยรอบคุมสอบในตาราง' : 'ทุกท่านอยู่ในเกณฑ์โควต้าที่กำหนด'}</div>
                </div>
              </div>
            ` : `
              <div style="display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 20px 16px; text-align: center; border: 1px dashed var(--border-subtle); border-radius: 10px; background: var(--bg-surface-elevated, #F8FAFC); color: var(--text-muted); font-size: 13px;">
                <div style="opacity: 0.45;">${icon('info', 22)}</div>
                <div>${this._pythonAnalyticsLoading ? 'กำลังดึงผลวิเคราะห์จาก Python Analytics...' : 'ยังไม่มีข้อมูลผลวิเคราะห์ — กดปุ่ม "คำนวณใหม่" เพื่อประมวลผล'}</div>
              </div>
            `}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div class="card-title">กราฟแท่งเปรียบเทียบภาระงานรายคนเทียบกับโควต้า</div>
          </div>
          <div class="card-body">
            <div style="display: flex; flex-direction: column; gap: 12px;">
              ${proctors.map(p => {
                const count = assignments.filter(a => a.proctorId === p.id).length;
                const quota = p.projectQuota || 6;
                const percent = Math.min(100, Math.round((count / quota) * 100));

                return `
                  <div style="display: grid; grid-template-columns: 200px 1fr 60px 80px; gap: 16px; align-items: center;">
                    <div style="font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                      <strong>${p.firstName} ${p.lastName}</strong>
                      <span style="color: var(--text-muted); font-size: 11px;">(${p.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่'})</span>
                    </div>
                    <div class="workload-bar-track" style="height: 14px;">
                      <div class="workload-bar-fill ${count > quota ? 'workload-fill-danger' : (count >= quota - 1 ? 'workload-fill-warning' : 'workload-fill-normal')}" 
                           style="width: ${percent}%;"></div>
                    </div>
                    <div style="font-size: 12px; font-weight: 600; text-align: right;">${count} / ${quota}</div>
                    <div style="text-align: right;">
                      <button class="btn btn-ghost btn-sm" data-action="goto-scheduler" data-proctor-id="${p.id}" type="button" style="padding: 2px 8px; font-size: 11px;" title="ไปที่ตารางผู้คุมสอบ">
                        แก้ไข →
                      </button>
                    </div>
                  </div>
                `;
              }).join('')}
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
