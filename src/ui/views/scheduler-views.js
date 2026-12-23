/**
 * Exam Scheduler, Grid & Board Views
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

export function installSchedulerViews(AppViewClass) {
  const Mixin = class {
  // --- 7.3 & 7.4 หน้าจัดตารางและ 3 มุมมอง ---
  renderSchedulerTab(valResult, totalSlots, assignedSlots) {
    const pendingSwaps = appState.pendingSwaps || [];
    const pendingSwapsCount = pendingSwaps.length;
    const swapDocIssued = Boolean(appState.swapDocIssued);
    const needsSwapDoc = pendingSwapsCount > 0 && !swapDocIssued;
    const hasDraftChanges = Boolean(appState.hasUnconfirmedChanges) || ((appState.confirmedAssignments || []).length === 0 && assignedSlots > 0);
    const confirmedCount = (appState.confirmedAssignments || []).length;
    const latestDoc = (appState.swapDocHistory && appState.swapDocHistory.length > 0) ? appState.swapDocHistory[0] : null;

    const activeRooms = appState.rooms.filter(r => r.isActive).length;
    const activeProctors = appState.proctors.filter(p => p.isActive).length;
    const totalCapacity = appState.rooms.reduce((s, r) => s + r.capacity, 0);

    let confirmBarClass = 'is-synced';
    let confirmBadgeText = 'ยืนยันแล้ว';
    let confirmTitle = `ตารางสอบยืนยันใช้งานแล้ว (${confirmedCount}/${totalSlots} ตำแหน่ง)`;
    let confirmDesc = 'ข้อมูลบนหน้าแดชบอร์ดตรงกับตารางฉบับนี้เรียบร้อยแล้ว';

    if (needsSwapDoc) {
      confirmBarClass = 'is-swap-required';
      confirmBadgeText = `รอออกใบเซ็นสลับ (${pendingSwapsCount})`;
      confirmTitle = `มีการสลับ/เปลี่ยนตัวผู้คุมสอบ ${pendingSwapsCount} รายการ — ต้องออกใบเซ็นสลับส่งตรวจก่อนยืนยัน`;
      confirmDesc = 'กรุณากด "ออกใบเซ็นสลับส่งตรวจ" (เอกสารบันทึกข้อความจาก ผศ.ดร.ณัฐพล แสนคำ) เพื่อปลดล็อกปุ่มยืนยันตาราง';
    } else if (pendingSwapsCount > 0 && swapDocIssued) {
      confirmBarClass = 'is-ready';
      confirmBadgeText = `ออกใบเซ็นแล้ว (${latestDoc?.docNumber || ''})`;
      confirmTitle = `ออกใบเซ็นสลับ ${pendingSwapsCount} รายการส่งตรวจเรียบร้อยแล้ว — พร้อมยืนยันตาราง`;
      confirmDesc = 'กดปุ่ม "ยืนยันตารางสอบ" ด้านขวา เพื่อบันทึกและส่งข้อมูลตารางล่าสุดขึ้นหน้าแดชบอร์ด';
    } else if (hasDraftChanges) {
      confirmBarClass = 'is-draft';
      confirmBadgeText = 'ฉบับร่างรอยืนยัน';
      confirmTitle = `ตารางฉบับร่าง (${assignedSlots}/${totalSlots} ตำแหน่ง) — ยังไม่ถูกส่งขึ้นหน้าแดชบอร์ด`;
      confirmDesc = 'เมื่อตรวจสอบความเรียบร้อยแล้ว กรุณากดปุ่ม "ยืนยันตารางสอบ" เพื่อให้ข้อมูลแสดงบนหน้าแดชบอร์ด';
    }

    const liveMinProctorResult = (appState.isAdmin() && this.showMinProctorCalc)
      ? appState.calculateMinProctors()
      : null;

    if (this.scheduleSubView === 'board') {
      return `
        ${this.renderBoardToolbar(valResult, {
          totalSlots,
          assignedSlots,
          confirmBarClass,
          confirmBadgeText,
          pendingSwapsCount,
          swapDocIssued,
          needsSwapDoc,
          hasDraftChanges,
          confirmedCount,
          latestDoc,
          activeRooms,
          activeProctors,
          totalCapacity
        })}
        ${liveMinProctorResult ? `
          <div class="card board-min-calc-card" style="border-left: 4px solid var(--primary-500); margin-bottom: 0; flex-shrink: 0;">
            <div class="card-header" style="padding: 8px 12px;">
              <div class="card-title" style="font-size: 13.5px;">ผลการประเมินจำนวนผู้คุมขั้นต่ำ</div>
              <button class="btn btn-secondary btn-sm" id="btn-close-min-calc" type="button">ปิด</button>
            </div>
            <div class="card-body" style="padding: 8px 12px; font-size: 13px;">
              <p style="margin: 0 0 4px;">${(liveMinProctorResult.explanation || '').replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')}</p>
              <ul style="margin: 0; padding-left: 18px;">
                ${liveMinProctorResult.recommendations.map(r => `<li>${r.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')}</li>`).join('')}
              </ul>
            </div>
          </div>
        ` : ''}
        ${this.renderBoardSessionTabs(valResult)}
        ${this.renderBoardView(valResult)}
      `;
    }

    return `
      <!-- แถบสลับมุมมอง -->
      <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; min-height: 44px; margin-bottom: 8px;">
        <div style="display: flex; background-color: var(--bg-surface); padding: 4px; border-radius: var(--radius-md); border: 1px solid var(--border-subtle); gap: 4px; flex-wrap: wrap;">
          <button class="btn btn-sm ${this.scheduleSubView !== 'board' ? 'btn-primary' : 'btn-secondary'}" id="subview-grid" type="button">
            ⊞ ตามรอบ x ห้อง (กริด)
          </button>
          <button class="btn btn-sm ${this.scheduleSubView === 'board' ? 'btn-primary' : 'btn-secondary'}" id="subview-board" type="button" style="display: inline-flex; align-items: center; gap: 6px;">
            ${icon('table', 14)}
            <span>รายรอบ (หน้าเดียว)</span>
          </button>
        </div>
      </div>

      ${appState.isAdmin() ? `
        <!-- ศูนย์สั่งการจัดตาราง (Quick Command Center) รวมไว้ในหน้าตารางผู้คุมสอบ -->
        <div class="hero-action-panel" style="margin-bottom: 12px;">
          <div class="hero-action-header">
            <div>
              <div class="hero-action-title">
                <span>ศูนย์สั่งการจัดตาราง (Quick Command Center)</span>
              </div>
              <div class="hero-action-desc">
                ระบบจัดตารางและเกลี่ยภาระงานอัตโนมัติตามเกณฑ์ OCSC (ตรวจสอบกฎข้อบังคับ H1-H8)
              </div>
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">
              <button class="btn btn-accent" id="btn-run-solver" style="padding: 8px 18px; font-weight: 700;">
                จัดอัตโนมัติ (Auto-Schedule)
              </button>
              <button class="btn btn-secondary" id="btn-calc-min-proctor" style="padding: 8px 14px; font-weight: 600;">
                คำนวณผู้คุมขั้นต่ำ
              </button>
              <button class="btn btn-secondary" id="btn-add-session-quick" style="padding: 8px 14px; font-weight: 600;">
                เพิ่มรอบสอบใหม่
              </button>
              <!-- เมนูคำสั่งเพิ่มเติม (More Options Dropdown) -->
              <div style="position: relative; display: inline-block;">
                <button class="btn btn-secondary btn-sm" id="btn-toggle-sched-more" type="button" onclick="const m=document.getElementById('sched-more-menu-content'); if(m) m.style.display=(m.style.display==='none'||!m.style.display)?'block':'none'; event.stopPropagation();" style="padding: 8px 12px;" title="คำสั่งเพิ่มเติม">
                  เพิ่มเติม ⋯
                </button>
                <div id="sched-more-menu-content" style="display: none; position: absolute; right: 0; top: 100%; margin-top: 6px; background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: 8px; box-shadow: 0 10px 25px rgba(0,0,0,0.15); z-index: 100; min-width: 230px; padding: 6px;">
                  <button id="btn-sudden-leave-modal" type="button" style="width: 100%; text-align: left; padding: 9px 12px; background: none; border: none; font-size: 13px; cursor: pointer; border-radius: 6px; display: flex; align-items: center; gap: 8px; color: var(--text-main);" onmouseover="this.style.background='var(--bg-hover)'" onmouseout="this.style.background='none'">
                    แจ้งผู้คุมลากะทันหัน
                  </button>
                  <button id="btn-quick-gen-proctors-hero" type="button" style="width: 100%; text-align: left; padding: 9px 12px; background: none; border: none; font-size: 13px; cursor: pointer; border-radius: 6px; display: flex; align-items: center; gap: 8px; color: var(--text-main);" onmouseover="this.style.background='var(--bg-hover)'" onmouseout="this.style.background='none'">
                    สุ่มสร้างผู้คุมให้พอดี (80 คน)
                  </button>
                  <button id="btn-add-20-proctors-hero" type="button" style="width: 100%; text-align: left; padding: 9px 12px; background: none; border: none; font-size: 13px; cursor: pointer; border-radius: 6px; display: flex; align-items: center; gap: 8px; color: var(--text-main);" onmouseover="this.style.background='var(--bg-hover)'" onmouseout="this.style.background='none'">
                    สุ่มเพิ่ม 20 คน
                  </button>
                  <div style="border-top: 1px solid var(--border-subtle); margin: 4px 0;"></div>
                  <button id="btn-clear-schedule" type="button" style="width: 100%; text-align: left; padding: 8px 12px; background: none; border: none; font-size: 13px; cursor: pointer; border-radius: 6px; display: flex; align-items: center; gap: 8px; color: #DC2626;" onmouseover="this.style.background='rgba(220, 38, 38, 0.08)'" onmouseout="this.style.background='none'" title="ล้างตารางที่จัดไว้เพื่อจัดใหม่หรือแก้ไขอย่างอิสระ">
                    ล้างตารางที่จัดไว้
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        ${liveMinProctorResult ? `
        <!-- กล่องแสดงผลลัพธ์การคำนวณจำนวนผู้คุมขั้นต่ำ -->
        <div class="card" style="border-left: 4px solid var(--primary-500); margin-bottom: 12px;">
          <div class="card-header">
            <div class="card-title">ผลการประเมินจำนวนผู้คุมขั้นต่ำ (Minimum Proctor Calculation)</div>
            <button class="btn btn-secondary btn-sm" id="btn-close-min-calc">ปิด</button>
          </div>
          <div class="card-body">
            <p style="font-size: 14.5px; margin-bottom: 12px; line-height: 1.6;">${(liveMinProctorResult.explanation || '').replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')}</p>
            <div style="font-weight: 600; margin-bottom: 6px;">คำแนะนำและทางเลือก:</div>
            <ul style="padding-left: 20px; line-height: 1.6;">
              ${liveMinProctorResult.recommendations.map(r => `<li>${r.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')}</li>`).join('')}
            </ul>
          </div>
        </div>` : ''}
      ` : `
        <div class="scheduler-top-controls" style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; margin-bottom: 12px;">
          <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
            <button class="btn btn-accent btn-sm" id="btn-goto-my-profile">
              ไปที่ข้อมูลและตารางของฉัน
            </button>
            <button class="btn btn-secondary btn-sm" id="btn-sudden-leave-modal">
              แจ้งขอสลับเวร / ลา
            </button>
          </div>
        </div>
      `}

      ${appState.isAdmin() ? `
        <!-- แถบขั้นตอนยืนยันตาราง & ออกใบเซ็นสลับตัว (Formal Confirmation Workflow Bar) -->
        <div class="schedule-confirm-bar ${confirmBarClass}">
          <div class="schedule-confirm-info">
            <span class="schedule-confirm-badge">${confirmBadgeText}</span>
            <div class="schedule-confirm-text">
              <div class="schedule-confirm-title">${confirmTitle}</div>
              <div class="schedule-confirm-desc">${confirmDesc}</div>
            </div>
          </div>

          <div class="schedule-confirm-actions">
            ${pendingSwapsCount > 0 ? `
              <button class="btn btn-sm ${needsSwapDoc ? 'btn-accent' : 'btn-secondary'}" id="btn-open-swap-doc-modal" type="button">
                ${needsSwapDoc ? `ออกใบเซ็นสลับส่งตรวจ (${pendingSwapsCount} รายการ)` : `ดู/พิมพ์ใบเซ็นสลับ (${latestDoc?.docNumber || ''})`}
              </button>
              <button class="btn btn-ghost btn-sm swap-clear-btn" id="btn-clear-pending-swaps" type="button" title="เอาใบสลับตัวออกทั้งหมด (กรณีทดสอบหรือสลับผิด)">
                เอาใบสลับออก
              </button>
            ` : (latestDoc ? `
              <button class="btn btn-secondary btn-sm" id="btn-view-last-swap-doc" type="button" title="เปิดดูหรือลบประวัติบันทึกข้อความขอสลับตัว">
                ประวัติใบเซ็นสลับ (${appState.swapDocHistory.length})
              </button>
            ` : '')}

            ${hasDraftChanges ? `
              <button
                class="btn btn-sm ${needsSwapDoc ? 'btn-secondary' : 'btn-primary'}"
                id="btn-confirm-publish-schedule"
                type="button"
                ${needsSwapDoc ? 'disabled title="ต้องออกใบเซ็นสลับตัวจาก ผศ.ดร.ณัฐพล แสนคำ ส่งตรวจก่อนจึงจะยืนยันได้"' : 'title="ยืนยันตารางสอบฉบับนี้เพื่อส่งข้อมูลขึ้นหน้าแดชบอร์ด"'}
              >
                ${needsSwapDoc ? 'ยืนยันตาราง (รอออกใบเซ็นสลับ)' : ' ยืนยันตารางสอบ (ส่งขึ้นแดชบอร์ด)'}
              </button>
              ${confirmedCount > 0 ? `
                <button class="btn btn-ghost btn-sm" id="btn-discard-draft" type="button" title="ยกเลิกการแก้ไขฉบับร่างและกลับไปใช้ตารางที่ยืนยันล่าสุด">
                  ยกเลิกฉบับร่าง
                </button>
              ` : ''}
            ` : `
              <button class="btn btn-secondary btn-sm" id="btn-confirm-publish-schedule" type="button" disabled title="ตารางปัจจุบันถูกยืนยันขึ้นแดชบอร์ดเรียบร้อยแล้ว">
                ยืนยันขึ้นแดชบอร์ดแล้ว
              </button>
            `}
          </div>
        </div>
      ` : ''}

      <!-- แถบแจ้งเตือนสถานะบทบาท (Role Notice) -->
      ${!appState.isAdmin() ? `
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; background: linear-gradient(135deg, var(--primary-50), var(--accent-50)); border: 1px solid var(--accent-500); padding: 10px 16px; border-radius: var(--radius-md); font-size: 13px;">
          <div style="display: flex; align-items: center; gap: 8px;">
            
            <span>
              คุณกำลังดูตารางในฐานะ <strong>"${appState.currentUser?.name}"</strong> 
              (ตำแหน่งที่ได้รับมอบหมายของคุณจะถูกเน้น <strong style="color: var(--accent-600);">สีทอง</strong> อย่างชัดเจนในตาราง)
            </span>
          </div>
          <button class="btn btn-sm btn-secondary" id="btn-open-user-modal-notice">สลับเป็น Admin เพื่อแก้ไขระบบ</button>
        </div>
      ` : ''}

      <!-- แถวสัญลักษณ์และคำอธิบายสี (ลดขนาดให้เท่ากัน เรียง: อาคาร 17 -> กฎ -> ผู้คุมพร้อม -> คำอธิบาย) -->
      <div class="scheduler-legend-strip" style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; background: var(--bg-surface); padding: 6px 14px; border-radius: var(--radius-md); border: 1px solid var(--border-subtle); font-size: 12px;">
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          <span class="dash-status-item" data-quick-action="floor-plan" role="button" tabindex="0" title="คลิกเพื่อดูผังห้องสอบอาคาร 17" style="display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--text-muted); cursor: pointer;">
            อาคาร 17 (${activeRooms} ห้อง ${totalCapacity} เครื่อง)
          </span>
          <span style="color: var(--border-subtle); font-size: 11px;">•</span>
          <span class="dash-status-item" data-quick-action="rules-audit" role="button" tabindex="0" title="คลิกเพื่อตรวจสอบรายงานกฎ H1-H8" style="display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--text-muted); cursor: pointer;">
            กฎ H1-H8 ${valResult?.errorCount === 0 ? 'ผ่านครบถ้วน' : `พบข้อผิดพลาด ${valResult?.errorCount || 0} ข้อ`}
          </span>
          <span style="color: var(--border-subtle); font-size: 11px;">•</span>
          <span class="dash-status-item" data-quick-action="run-solver" role="button" tabindex="0" title="คลิกเพื่อเริ่มจัดตาราง" style="display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--text-muted); cursor: pointer;">
            ผู้คุมพร้อม ${activeProctors} คน
          </span>
          <span style="color: var(--border-subtle); font-size: 11px;">•</span>
          <div style="position: relative; display: inline-block;">
            <button class="btn btn-ghost btn-sm" id="btn-toggle-legend-pop" type="button" onclick="const p=document.getElementById('legend-popout-content'); if(p) p.style.display=(p.style.display==='none'||!p.style.display)?'block':'none'; event.stopPropagation();" style="font-size: 12px; color: var(--text-muted); padding: 2px 8px; border: 1px solid var(--border-subtle); border-radius: 4px; display: inline-flex; align-items: center; gap: 4px; height: 26px;">
              ${icon('info', 13)} คำอธิบายสัญลักษณ์และสี ${icon('chevron-down', 10)}
            </button>
            <div id="legend-popout-content" style="display: none; position: absolute; left: 0; top: 100%; margin-top: 6px; background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: 8px; box-shadow: 0 10px 25px rgba(0,0,0,0.15); z-index: 100; min-width: 320px; padding: 12px;">
              <div style="font-weight: 700; font-size: 12.5px; margin-bottom: 8px; color: var(--text-main);">คำอธิบายสัญลักษณ์และสี:</div>
              <div style="display: flex; flex-direction: column; gap: 6px; font-size: 12px;">
                <div><span class="badge badge-normal">ปกติ / ผ่าน</span> จัดผู้คุมถูกต้องตามกฎ H1-H8 ครบถ้วน</div>
                <div><span class="badge badge-warning">ใกล้เต็ม</span> ภาระงานใกล้ถึงโควต้าสะสม</div>
                <div><span class="badge badge-danger">ผิดกฎ</span> ขัดต่อเงื่อนไข Hard Constraints</div>
                <div><span class="badge badge-locked">ล็อกไว้</span> ตำแหน่งนี้ถูกตรึงคงที่ไม่ถูกเปลี่ยน</div>
                <div><span class="badge" style="border: 1px solid var(--accent-500); background: var(--accent-50); color: var(--accent-600); font-weight: 700;">ตำแหน่งของคุณ</span> ตำแหน่งที่ได้รับมอบหมาย</div>
              </div>
              <div style="margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--border-subtle); font-size: 11.5px; color: var(--text-muted);">
                คลิกที่ชื่อผู้คุมเพื่อเปลี่ยนตัว / สลับห้อง / ปลดล็อก ได้ทันที
              </div>
            </div>
          </div>
        </div>

        <span style="font-size: 12px; color: var(--text-muted); display: inline-flex; align-items: center; gap: 6px;">
          <em>คลิกที่ชื่อผู้คุมเพื่อเปลี่ยนตัว หรือลากชิปเพื่อสลับห้อง</em>
        </span>
      </div>

      ${this.scheduleSubView === 'board' ? `
        ${this.renderBoardSessionTabs(valResult)}
        ${this.renderBoardView(valResult)}
      ` : `
        <!-- แถบกรองรอบการสอบ (Session Filter) แบบเลื่อนแนวนอนบรรทัดเดียว ไม่ล้นจอ -->
        <div class="scheduler-filter-scroll-wrapper" style="display: flex; align-items: center; justify-content: space-between; gap: 10px; background: var(--bg-surface); border: 1px solid var(--border-subtle); padding: 6px 14px; border-radius: var(--radius-md);">
          <div class="scheduler-filter-scroll" style="display: flex; align-items: center; gap: 6px; overflow-x: auto; white-space: nowrap; padding: 2px 0; flex: 1;">
            <span style="font-size: 12.5px; font-weight: 700; color: var(--text-muted); margin-right: 4px; flex-shrink: 0;">กรองรอบ:</span>
            <button class="btn btn-sm ${this.selectedSessionFilter === 'all' ? 'btn-primary' : 'btn-secondary'}" data-filter-session="all">
              ทุกรอบ (${appState.sessions.length})
            </button>
            ${appState.sessions.map(s => `
              <button class="btn btn-sm ${this.selectedSessionFilter === s.id ? 'btn-primary' : 'btn-secondary'}" data-filter-session="${s.id}" title="${s.name}">
                ${s.id}: ${s.name.length > 18 ? s.name.slice(0, 16) + '...' : s.name}
              </button>
            `).join('')}
          </div>
          ${this.selectedSessionFilter !== 'all' ? `
            <button class="btn btn-ghost btn-sm" data-filter-session="all" style="font-size: 12px; padding: 3px 8px; white-space: nowrap; flex-shrink: 0;">
              ล้างตัวกรอง
            </button>
          ` : ''}
        </div>

        <!-- สลับเนื้อหาตามมุมมองที่เลือก (ตารางผู้คุมสอบแสดงมุมมองกริดเป็นหลัก ส่วนสรุปย้ายไปแดชบอร์ด) -->
        ${this.renderGridView(valResult)}
      `}
      <!-- ย้ายไปหน้าแดชบอร์ดภาพรวมแล้ว
      ${this.scheduleSubView === 'personal' ? this.renderPersonalView() : ''}
      ${this.scheduleSubView === 'workload' ? this.renderWorkloadView() : ''}
      -->
    `;
  }

  // มุมมอง (ก) รอบ x ห้อง (Grid View)
  renderGridView(valResult) {
    const proctorMap = new Map(appState.proctors.map(p => [p.id, p]));
    const sessionsToRender = (this.selectedSessionFilter && this.selectedSessionFilter !== 'all')
      ? appState.sessions.filter(s => s.id === this.selectedSessionFilter)
      : appState.sessions;

    const activeSessions = sessionsToRender.length > 0 ? sessionsToRender : appState.sessions;

    return `
      <div style="display: flex; flex-direction: column; gap: 20px;">
        ${activeSessions.map(session => {
          const sessionAllocs = this.sortSessionAllocations(appState.allocations.filter(al => al.sessionId === session.id));
          const reserves = appState.assignments.filter(a => a.sessionId === session.id && a.role === 'reserve');

          return `
            <div class="card session-grid-card" style="border-top: 3.5px solid var(--primary-500); overflow: visible;">
              <!-- ส่วนหัวรอบสอบ: จัด 2 บรรทัดสะอาดตา + เมนูจัดการรอบ -->
              <div class="card-header session-grid-header" style="background-color: var(--bg-surface-elevated); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; padding: 12px 18px;">
                <div>
                  <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                    <strong style="font-size: 15.5px; color: var(--text-main);">${session.id}: ${session.name}</strong>
                    <span class="badge badge-normal" style="font-size: 11px;">${sessionAllocs.length} ห้อง (${session.totalExaminees || 0} คน)</span>
                  </div>
                  <div style="font-size: 12.5px; color: var(--text-muted); margin-top: 4px;">
                    ${formatThaiDate(session.date)} &bull; เวลาสอบ <strong>${formatThaiTimeRange(session.startTime, session.endTime)}</strong>
                    <span style="opacity: 0.8; font-size: 11.5px;">(เตรียมตัว ${session.prepMinutes} น. / สรุป ${session.wrapMinutes} น.)</span>
                  </div>
                </div>

                <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                  <!-- ผู้คุมสำรองประจำรอบ -->
                  <div style="display: flex; align-items: center; gap: 6px;">
                    <span style="font-size: 12px; font-weight: 600; color: var(--text-muted);">สำรอง:</span>
                    ${reserves.map(r => {
                      const p = proctorMap.get(r.proctorId);
                      const isCurrentUser = appState.currentUser?.proctorId === r.proctorId;
                      return `
                        <span class="proctor-chip ${r.status === 'locked' ? 'is-locked' : ''} ${isCurrentUser ? 'is-current-user' : ''}" data-assign-id="${r.id}" style="font-size: 12px; padding: 3px 8px;">
                          <span>${isCurrentUser ? `${icon('star', 12)} ` : (r.status === 'locked' ? `${icon('lock', 12)} ` : '')}${p ? `${p.firstName} ${p.lastName}` : r.proctorId}</span>
                        </span>
                      `;
                    }).join('')}
                    ${appState.isAdmin() && reserves.length < appState.settings.hardConstraints.h8_reserve_proctors_per_session ? `
                      <button class="btn btn-secondary btn-sm" data-action="add-reserve" data-session-id="${session.id}" style="font-size: 11.5px; padding: 2px 7px;">+ สำรอง</button>
                    ` : ''}
                  </div>

                  <!-- เมนูจัดการรอบ (ย้ายปุ่มแก้เวลา/เพิ่มห้อง/ล้าง/ยกเลิก รวมในเมนูเดียว) -->
                  ${appState.isAdmin() ? `
                    <div style="position: relative; display: inline-block;">
                      <button class="btn btn-secondary btn-sm" type="button" onclick="const m=document.getElementById('sess-menu-${session.id}'); if(m) m.style.display=(m.style.display==='none'||!m.style.display)?'block':'none'; event.stopPropagation();" style="font-size: 12px; padding: 4px 10px;" title="จัดการรอบสอบนี้">
                        จัดการรอบ ⋯
                      </button>
                      <div id="sess-menu-${session.id}" style="display: none; position: absolute; right: 0; top: 100%; margin-top: 6px; background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: 8px; box-shadow: 0 10px 25px rgba(0,0,0,0.15); z-index: 100; min-width: 190px; padding: 6px;">
                        <button data-action="edit-session" data-session-id="${session.id}" type="button" style="width: 100%; text-align: left; padding: 8px 10px; background: none; border: none; font-size: 12.5px; cursor: pointer; border-radius: 4px; display: flex; align-items: center; gap: 6px; color: var(--text-main);" onmouseover="this.style.background='var(--bg-hover)'" onmouseout="this.style.background='none'">
                          ${icon('edit', 13)} แก้เวลา/ข้อมูลรอบ
                        </button>
                        <button data-action="add-room-to-session" data-session-id="${session.id}" type="button" style="width: 100%; text-align: left; padding: 8px 10px; background: none; border: none; font-size: 12.5px; cursor: pointer; border-radius: 4px; display: flex; align-items: center; gap: 6px; color: var(--text-main);" onmouseover="this.style.background='var(--bg-hover)'" onmouseout="this.style.background='none'">
                          เพิ่มห้องในรอบนี้
                        </button>
                        <button data-action="clear-session-assigns" data-session-id="${session.id}" type="button" style="width: 100%; text-align: left; padding: 8px 10px; background: none; border: none; font-size: 12.5px; cursor: pointer; border-radius: 4px; display: flex; align-items: center; gap: 6px; color: var(--text-main);" onmouseover="this.style.background='var(--bg-hover)'" onmouseout="this.style.background='none'">
                          ล้างผู้คุมรอบนี้
                        </button>
                        <div style="border-top: 1px solid var(--border-subtle); margin: 4px 0;"></div>
                        <button data-action="cancel-session" data-session-id="${session.id}" type="button" style="width: 100%; text-align: left; padding: 8px 10px; background: none; border: none; font-size: 12.5px; cursor: pointer; border-radius: 4px; display: flex; align-items: center; gap: 6px; color: #DC2626;" onmouseover="this.style.background='rgba(220, 38, 38, 0.08)'" onmouseout="this.style.background='none'">
                          ยกเลิกรอบนี้
                        </button>
                      </div>
                    </div>
                  ` : ''}
                </div>
              </div>

              <!-- รายการห้องสอบในการ์ดกริด (Room Grid Cards: 2 คอลัมน์เดสก์ท็อป, 1 คอลัมน์มือถือ, 3 คอลัมน์ >=1600px) -->
              <div class="card-body" style="padding: 16px;">
                <div class="rooms-grid-container">
                  ${sessionAllocs.map(alloc => {
                    const room = appState.rooms.find(r => r.id === alloc.roomId);
                    const roomAssigns = appState.assignments.filter(a => a.allocationId === alloc.id);
                    const chiefAssign = roomAssigns.find(a => a.role === 'chief');
                    const proctorAssigns = roomAssigns.filter(a => a.role === 'proctor');
                    const regularAssign1 = proctorAssigns.find(a => a.orderIndex === 2) || proctorAssigns[0];
                    const regularAssign2 = proctorAssigns.find(a => a.orderIndex === 3) || (proctorAssigns.length > 1 ? proctorAssigns[1] : null);

                    const rawRoomCode = room ? (room.roomCode || room.code || '') : '';
                    const rawRoomName = room ? (room.name || alloc.roomId) : alloc.roomId;
                    const roomDisplayTitle = (rawRoomCode && !rawRoomName.includes(rawRoomCode))
                      ? `${rawRoomCode} · ${rawRoomName}`
                      : rawRoomName;
                    
                    const examinees = alloc.examineesInRoom || 0;
                    const threshold3 = appState.settings.hardConstraints.h5_examinee_threshold_for_three_proctors ?? 61;
                    const needThree = examinees >= threshold3; // เช่น ห้อง 17201 (80 ที่นั่ง) คุม 3 คน
                    const neededCount = needThree ? 3 : 2;
                    const isMissing = roomAssigns.length < neededCount;
                    
                    // ตรวจหาข้อผิดพลาดในห้องนี้
                    const roomViolations = valResult?.violations?.filter(v => v.sessionId === session.id && (v.roomId === alloc.roomId || v.allocationId === alloc.id)) || [];
                    const hasViolation = roomViolations.length > 0;
                    const isWarning = hasViolation || isMissing;

                    return `
                      <div class="grid-cell room-card-modern ${isWarning ? 'room-card-warning' : ''}" style="border: 1px solid ${hasViolation ? 'var(--danger-500)' : (isMissing ? 'var(--warning-500)' : 'var(--border-subtle)')}; ${needThree ? 'border-top: 3px solid var(--brand-gold);' : ''}">
                        <!-- ส่วนหัวการ์ดห้อง: ชื่อห้อง + รหัส + จำนวนคน/ผู้คุม (ไม่เกิน 2 บรรทัด ไม่มี undefined) -->
                        <div class="room-card-header">
                          <div class="room-card-title-wrap">
                            <strong class="room-card-title" title="${roomDisplayTitle}">${roomDisplayTitle}</strong>
                            <div class="room-card-meta">
                              ${examinees} คน &bull; ${needThree ? 'คุม 3 คน (ห้องใหญ่)' : 'คุม 2 คน'}
                              ${isMissing ? `<span style="color: var(--warning-600); font-weight: 700; margin-left: 4px;">(ขาด ${neededCount - roomAssigns.length} คน)</span>` : ''}
                            </div>
                          </div>

                          ${appState.isAdmin() ? `
                            <div style="position: relative; display: inline-block; flex-shrink: 0;">
                              <button class="btn btn-ghost btn-sm" type="button" onclick="const m=document.getElementById('alloc-menu-${alloc.id}'); if(m) m.style.display=(m.style.display==='none'||!m.style.display)?'block':'none'; event.stopPropagation();" style="padding: 2px 7px; font-size: 12px; color: var(--text-muted);" title="จัดการห้องนี้" aria-label="จัดการห้องนี้">
                                ⋯
                              </button>
                              <div id="alloc-menu-${alloc.id}" style="display: none; position: absolute; right: 0; top: 100%; margin-top: 4px; background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: 6px; box-shadow: 0 8px 20px rgba(0,0,0,0.15); z-index: 100; min-width: 140px; padding: 4px;">
                                <button data-action="edit-alloc" data-alloc-id="${alloc.id}" type="button" style="width: 100%; text-align: left; padding: 6px 8px; background: none; border: none; font-size: 12px; cursor: pointer; border-radius: 4px; color: var(--text-main);" onmouseover="this.style.background='var(--bg-hover)'" onmouseout="this.style.background='none'">
                                  ${icon('edit', 13)} แก้ไขจำนวนคน
                                </button>
                                <button data-action="remove-alloc" data-alloc-id="${alloc.id}" type="button" style="width: 100%; text-align: left; padding: 6px 8px; background: none; border: none; font-size: 12px; cursor: pointer; border-radius: 4px; color: var(--danger-500);" onmouseover="this.style.background='var(--danger-50)'" onmouseout="this.style.background='none'">
                                  ถอดห้องออก
                                </button>
                              </div>
                            </div>
                          ` : ''}
                        </div>

                        <!-- ตำแหน่ง 1: หัวหน้าห้อง -->
                        <div class="proctor-slot-wrapper is-chief-slot">
                          <div class="proctor-slot-label is-chief-label" style="color: var(--brand-purple); font-weight: 600;">
                            <span>หัวหน้าห้อง:</span>
                          </div>
                          <div class="proctor-slot-container"
                               data-drop-zone="slot"
                               data-session-id="${session.id}"
                               data-alloc-id="${alloc.id}"
                               data-room-id="${alloc.roomId}"
                               data-role="chief"
                               data-order-index="1">
                            ${chiefAssign ? this.renderProctorChip(chiefAssign, proctorMap, valResult) : `
                              <button class="btn btn-secondary btn-sm slot-empty-placeholder"
                                      style="border-style: dashed; padding: 6px 8px; font-size: 12px;"
                                      data-action="assign-slot"
                                      data-session-id="${session.id}"
                                      data-alloc-id="${alloc.id}"
                                      data-room-id="${alloc.roomId}"
                                      data-role="chief"
                                      data-order-index="1">
                                ระบุหัวหน้าห้อง (แตะเพื่อเลือก)
                              </button>
                            `}
                          </div>
                        </div>

                        <!-- ตำแหน่ง 2: ผู้ช่วยผู้คุมคนที่ 1 -->
                        <div class="proctor-slot-wrapper">
                          <div class="proctor-slot-label">
                            <span>ผู้ช่วยคนที่ 1:</span>
                          </div>
                          <div class="proctor-slot-container"
                               data-drop-zone="slot"
                               data-session-id="${session.id}"
                               data-alloc-id="${alloc.id}"
                               data-room-id="${alloc.roomId}"
                               data-role="proctor"
                               data-order-index="2">
                            ${regularAssign1 ? this.renderProctorChip(regularAssign1, proctorMap, valResult) : `
                              <button class="btn btn-secondary btn-sm slot-empty-placeholder"
                                      style="border-style: dashed; padding: 6px 8px; font-size: 12px;"
                                      data-action="assign-slot"
                                      data-session-id="${session.id}"
                                      data-alloc-id="${alloc.id}"
                                      data-room-id="${alloc.roomId}"
                                      data-role="proctor"
                                      data-order-index="2">
                                ระบุผู้ช่วยคนที่ 1 (แตะเพื่อเลือก)
                              </button>
                            `}
                          </div>
                        </div>

                        <!-- ตำแหน่ง 3: ผู้ช่วยผู้คุมคนที่ 2 (Assistant 2 สำหรับห้องใหญ่) -->
                        ${needThree ? `
                          <div class="proctor-slot-wrapper is-large-room-slot">
                            <div class="proctor-slot-label" style="color: var(--warning-600); font-weight: 600;">
                              <span>ผู้ช่วยคนที่ 2 (ห้องใหญ่):</span>
                            </div>
                            <div class="proctor-slot-container"
                                 data-drop-zone="slot"
                                 data-session-id="${session.id}"
                                 data-alloc-id="${alloc.id}"
                                 data-room-id="${alloc.roomId}"
                                 data-role="proctor"
                                 data-order-index="3">
                              ${regularAssign2 ? this.renderProctorChip(regularAssign2, proctorMap, valResult) : `
                                <button class="btn btn-secondary btn-sm slot-empty-placeholder"
                                        style="border-style: dashed; padding: 6px 8px; font-size: 12px; background: rgba(229, 168, 35, 0.08);"
                                        data-action="assign-slot"
                                        data-session-id="${session.id}"
                                        data-alloc-id="${alloc.id}"
                                        data-room-id="${alloc.roomId}"
                                        data-role="proctor"
                                        data-order-index="3">
                                  ระบุผู้ช่วยคนที่ 2 (แตะเพื่อเลือก)
                                </button>
                              `}
                            </div>
                          </div>
                        ` : ''}
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  renderBoardToolbar(valResult, opts) {
    const {
      confirmBarClass,
      confirmBadgeText,
      pendingSwapsCount,
      needsSwapDoc,
      hasDraftChanges,
      confirmedCount,
      latestDoc,
      activeRooms,
      activeProctors,
      totalCapacity
    } = opts;

    const isAdmin = appState.isAdmin();
    const violations = valResult?.violations || [];
    const errorCount = valResult?.errorCount || 0;
    const isExpanded = Boolean(this.isBoardExpandMode);

    const resolveViolationTarget = (v) => {
      const d = v?.details || {};
      let sessionId = v?.sessionId || d.sessionId || d.session1 || '';
      let allocationId = v?.allocationId || d.allocationId || d.allocation1 || '';
      let roomId = v?.roomId || d.roomId || '';
      let assignmentId = d.assignmentId || d.assignmentId1 || '';
      const proctorId = d.proctorId || '';
      if (!sessionId && allocationId) {
        const alloc = (appState.allocations || []).find(al => al.id === allocationId);
        if (alloc) {
          sessionId = alloc.sessionId || '';
          roomId = roomId || alloc.roomId || '';
        }
      }
      if (!sessionId && assignmentId) {
        const assign = (appState.assignments || []).find(a => a.id === assignmentId);
        if (assign) {
          sessionId = assign.sessionId || '';
          allocationId = allocationId || assign.allocationId || '';
          roomId = roomId || assign.roomId || '';
        }
      }
      if (!sessionId && proctorId) {
        const hit = (appState.assignments || []).find(a => a.proctorId === proctorId);
        if (hit) {
          sessionId = hit.sessionId || '';
          allocationId = allocationId || hit.allocationId || '';
          roomId = roomId || hit.roomId || '';
          assignmentId = assignmentId || hit.id || '';
        }
      }
      return { sessionId, allocationId, roomId, assignmentId, proctorId };
    };

    return `
      <div class="board-toolbar" role="toolbar" aria-label="แถบเครื่องมือจัดตารางรายรอบ" style="background: transparent; border: none; padding: 0; border-radius: 0; min-height: 44px; align-items: center; margin-bottom: 8px; gap: 12px; flex-wrap: wrap; overflow: visible;">
        <div class="board-toolbar-left" style="gap: 10px; flex-wrap: wrap;">
          ${this.showScheduleGridOption ? `
            <div style="display: flex; background-color: var(--bg-surface); padding: 4px; border-radius: var(--radius-md); border: 1px solid var(--border-subtle); gap: 4px; flex-wrap: wrap;">
              <button class="btn btn-sm btn-primary" id="subview-board" type="button" style="display: inline-flex; align-items: center; gap: 6px;" title="มุมมองรายรอบในหน้าเดียว">
                ${icon('table', 14)}
                <span>รายรอบ (หน้าเดียว)</span>
              </button>
              <button class="btn btn-sm btn-secondary" id="subview-grid" type="button" title="สลับไปมุมมองกริดทุกรอบ">
                ⊞ ตามรอบ x ห้อง (กริด)
              </button>
            </div>
          ` : ''}
          <span class="board-status-pill ${confirmBarClass}">${this.escapeHtml(confirmBadgeText)}</span>
          ${!isAdmin ? `
            <span class="board-role-notice-pill" title="ตำแหน่งของคุณถูกเน้นด้วยกรอบทองในตาราง">
              <span>ดูในฐานะ <strong>${this.escapeHtml(appState.currentUser?.name || '')}</strong></span>
              <button type="button" class="board-role-switch-btn" id="btn-open-user-modal-notice">สลับ Admin</button>
            </span>
          ` : ''}
        </div>

        <div class="board-toolbar-actions" style="background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 4px 8px; flex-wrap: wrap;">
          <!-- ปุ่มข้อผิดพลาด เปิดรายการเพื่อคลิกเน้นช่องที่เกี่ยวข้อง -->
          <div class="board-menu-wrap">
            <button type="button"
                    class="btn btn-sm board-tb-btn board-errors-btn ${errorCount > 0 ? 'has-errors' : 'is-ok'}"
                    id="btn-board-errors-pop"
                    data-board-menu-toggle="board-errors-popover"
                    aria-haspopup="dialog"
                    aria-expanded="false"
                    title="ดูรายการข้อผิดพลาดกฎ H1-H8">
              ${icon(errorCount > 0 ? 'alert-circle' : 'check-circle', 13)}
              <span>ข้อผิดพลาด ${errorCount}</span>
            </button>
            <div id="board-errors-popover" class="board-fixed-menu board-popover board-errors-popover" role="dialog" aria-label="รายการข้อผิดพลาด">
              <div class="board-popover-title">รายการตรวจสอบกฎ H1-H8 (${violations.length})</div>
              ${violations.length === 0 ? `
                <div class="board-popover-empty">ผ่านเกณฑ์ทุกข้อ ไม่พบข้อผิดพลาด</div>
              ` : `
                <div class="board-errors-list">
                  ${violations.map(v => {
                    const t = resolveViolationTarget(v);
                    return `
                      <button type="button"
                              class="board-error-item ${v.severity === 'error' ? 'is-error' : 'is-warning'}"
                              data-board-focus-violation
                              data-session-id="${this.escapeHtml(t.sessionId)}"
                              data-alloc-id="${this.escapeHtml(t.allocationId)}"
                              data-room-id="${this.escapeHtml(t.roomId)}"
                              data-assign-id="${this.escapeHtml(t.assignmentId)}"
                              data-proctor-id="${this.escapeHtml(t.proctorId)}">
                        <div class="board-error-item-head">
                          <span class="board-error-code">${this.escapeHtml(v.ruleCode || v.rule || 'กฎ')}</span>
                          ${t.sessionId ? `<span class="board-error-sess">${this.escapeHtml(t.sessionId)}</span>` : ''}
                        </div>
                        <div class="board-error-msg">${this.escapeHtml(v.message || '')}</div>
                      </button>
                    `;
                  }).join('')}
                </div>
              `}
            </div>
          </div>

          ${isAdmin ? `
            <button class="btn btn-sm board-tb-btn" id="btn-run-solver" type="button" style="background: #E5A823; border-color: #D49312; color: #1A0D2E; font-weight: 700;" title="จัดตารางผู้คุมสอบอัตโนมัติตามกฎ H1–H10">
              จัดอัตโนมัติ (Auto-Schedule)
            </button>

            ${pendingSwapsCount > 0 ? `
              <button class="btn btn-sm board-tb-btn ${needsSwapDoc ? 'btn-secondary board-swap-needed-btn' : 'btn-secondary'}" id="btn-open-swap-doc-modal" type="button" title="${needsSwapDoc ? 'ออกใบเซ็นสลับส่งตรวจ' : 'ดู/พิมพ์ใบเซ็นสลับ'}">
                ${needsSwapDoc ? `ใบเซ็นสลับ (${pendingSwapsCount})` : `ดูใบเซ็นสลับ (${latestDoc?.docNumber || ''})`}
              </button>
            ` : ''}

            ${hasDraftChanges ? `
              <button class="btn btn-sm board-tb-btn ${needsSwapDoc ? 'btn-secondary' : 'btn-primary'}"
                      id="btn-confirm-publish-schedule"
                      type="button"
                      ${needsSwapDoc ? 'disabled title="ต้องออกใบเซ็นสลับส่งตรวจก่อนยืนยัน"' : 'title="ยืนยันตารางสอบฉบับนี้เพื่อส่งข้อมูลขึ้นหน้าแดชบอร์ด"'}>
                ${needsSwapDoc ? 'รอออกใบเซ็นสลับ' : 'ยืนยันตารางสอบ (ส่งขึ้นแดชบอร์ด)'}
              </button>
              ${confirmedCount > 0 ? `
                <button class="btn btn-ghost btn-sm board-tb-btn" id="btn-discard-draft" type="button" title="ยกเลิกการแก้ไขฉบับร่างและคืนค่าตารางที่ยืนยันล่าสุด">
                  ยกเลิกฉบับร่าง
                </button>
              ` : ''}
            ` : `
              <button class="btn btn-secondary btn-sm board-tb-btn" id="btn-confirm-publish-schedule" type="button" disabled title="ตารางปัจจุบันถูกยืนยันขึ้นแดชบอร์ดเรียบร้อยแล้ว">
                ยืนยันขึ้นแดชบอร์ดแล้ว
              </button>
            `}

            ${isExpanded ? `
              <button type="button" class="btn btn-secondary btn-sm board-tb-btn board-tb-icon-btn" data-action="board-undo" ${!appState.canUndo() ? 'disabled' : ''} title="ย้อนกลับ (Undo)">
                ${this.svgIcon('undo')}
              </button>
              <button type="button" class="btn btn-secondary btn-sm board-tb-btn board-tb-icon-btn" data-action="board-redo" ${!appState.canRedo() ? 'disabled' : ''} title="ทำซ้ำ (Redo)">
                ${this.svgIcon('redo')}
              </button>
            ` : ''}

            <!-- เมนูคำสั่งเพิ่มเติม (รวมเครื่องมือรอง & ล้างตารางไว้ไม่ให้รกแถบเครื่องมือ) -->
            <div class="board-menu-wrap">
              <button type="button"
                      class="btn btn-secondary btn-sm board-tb-btn"
                      id="btn-board-more-menu"
                      data-board-menu-toggle="board-more-menu-popover"
                      aria-haspopup="menu"
                      aria-expanded="false"
                      title="คำสั่งเพิ่มเติม">
                เพิ่มเติม ⋯
              </button>
              <div id="board-more-menu-popover" class="board-fixed-menu" role="menu" style="min-width: 210px; padding: 6px;">
                <button id="btn-calc-min-proctor" type="button" role="menuitem" style="width: 100%; text-align: left; padding: 8px 10px; background: none; border: none; font-size: 13px; cursor: pointer; border-radius: 6px; color: var(--text-main);" onmouseover="this.style.background='var(--bg-hover)'" onmouseout="this.style.background='none'">
                  คำนวณผู้คุมขั้นต่ำ
                </button>
                <button id="btn-add-session-quick" type="button" role="menuitem" style="width: 100%; text-align: left; padding: 8px 10px; background: none; border: none; font-size: 13px; cursor: pointer; border-radius: 6px; color: var(--text-main);" onmouseover="this.style.background='var(--bg-hover)'" onmouseout="this.style.background='none'">
                  เพิ่มรอบสอบใหม่
                </button>
                <button id="btn-sudden-leave-modal" type="button" role="menuitem" style="width: 100%; text-align: left; padding: 8px 10px; background: none; border: none; font-size: 13px; cursor: pointer; border-radius: 6px; color: var(--text-main);" onmouseover="this.style.background='var(--bg-hover)'" onmouseout="this.style.background='none'">
                  แจ้งผู้คุมลากะทันหัน
                </button>
                <div style="border-top: 1px solid var(--border-subtle); margin: 4px 0;"></div>
                <button id="btn-clear-schedule" type="button" role="menuitem" style="width: 100%; text-align: left; padding: 8px 10px; background: none; border: none; font-size: 13px; font-weight: 600; cursor: pointer; border-radius: 6px; color: #DC2626;" onmouseover="this.style.background='rgba(220, 38, 38, 0.08)'" onmouseout="this.style.background='none'" title="ล้างตารางที่จัดไว้เพื่อจัดใหม่หรือแก้ไขอย่างอิสระ">
                  ล้างตารางที่จัดไว้
                </button>
              </div>
            </div>
          ` : `
            <button class="btn btn-secondary btn-sm board-tb-btn" id="btn-goto-my-profile" type="button">
              ตารางของฉัน
            </button>
            <button class="btn btn-secondary btn-sm board-tb-btn" id="btn-sudden-leave-modal" type="button">
              แจ้งขอสลับเวร / ลา
            </button>
          `}

          <button type="button"
                  class="btn btn-secondary btn-sm board-tb-btn ${isExpanded ? 'is-expanded-active' : ''}"
                  id="btn-board-expand-toggle"
                  aria-pressed="${isExpanded ? 'true' : 'false'}"
                  title="${isExpanded ? 'คืนแถบด้านบน (หรือกด Esc)' : 'ซ่อนส่วนหัวด้านบนชั่วคราวเพื่อเพิ่มพื้นที่ตาราง'}">
            ${this.svgIcon(isExpanded ? 'minimize' : 'maximize')}
            <span>${isExpanded ? 'คืนขนาด' : 'ขยายพื้นที่'}</span>
          </button>
        </div>
      </div>
    `;
  }

  sortSessionAllocations(allocs = []) {
    const roomMap = new Map((appState.rooms || []).map(r => [r.id, r]));
    const getRank = (roomId) => {
      const r = roomMap.get(roomId);
      if (r && r.roomNumber != null) return Number(r.roomNumber);
      if (r && r.seatStart != null) return Number(r.seatStart) + 1000;
      const m = String(roomId || '').match(/(\d+)/);
      return m ? parseInt(m[1], 10) + 2000 : 99999;
    };
    return [...allocs].sort((a, b) => {
      const ra = getRank(a.roomId);
      const rb = getRank(b.roomId);
      if (ra !== rb) return ra - rb;
      return String(a.roomId || '').localeCompare(String(b.roomId || ''));
    });
  }

  getSessionBoardStats(session, valResult) {
    const threshold3 = appState.settings?.hardConstraints?.h5_examinee_threshold_for_three_proctors ?? 61;
    const sessionAllocs = this.sortSessionAllocations(appState.allocations.filter(al => al.sessionId === session.id));
    let needed = 0;
    let assigned = 0;

    for (const alloc of sessionAllocs) {
      const reqCount = (alloc.examineesInRoom || 0) >= threshold3 ? 3 : 2;
      needed += reqCount;
      const roomAssigns = appState.assignments.filter(a => a.allocationId === alloc.id && a.role !== 'reserve');
      assigned += Math.min(reqCount, roomAssigns.length);
    }

    const missing = Math.max(0, needed - assigned);
    const violCount = (valResult?.violations || []).filter(v => v.sessionId === session.id && v.severity !== 'info').length;
    const totalExaminees = sessionAllocs.reduce((sum, al) => sum + (al.examineesInRoom || 0), 0) || session.totalExaminees || 0;

    return {
      sessionAllocs,
      needed,
      assigned,
      missing,
      violCount,
      totalExaminees,
      isComplete: needed > 0 && missing === 0 && violCount === 0
    };
  }

  resolveBoardSession(valResult) {
    const sessions = appState.sessions || [];
    if (sessions.length === 0) return null;

    if (this.selectedSessionFilter && this.selectedSessionFilter !== 'all') {
      const explicit = sessions.find(s => s.id === this.selectedSessionFilter);
      if (explicit) {
        this._lastBoardSessionId = explicit.id;
        return explicit;
      }
    }

    if (this._lastBoardSessionId) {
      const remembered = sessions.find(s => s.id === this._lastBoardSessionId);
      if (remembered) return remembered;
    }

    // ค่า 'all' ให้เปิดรอบแรกที่ยังไม่ครบหรือมีข้อผิดพลาด หากครบทุกรอบให้เปิดรอบแรก
    const firstIncomplete = sessions.find(s => {
      const st = this.getSessionBoardStats(s, valResult);
      return st.missing > 0 || st.violCount > 0;
    });
    const chosen = firstIncomplete || sessions[0];
    this._lastBoardSessionId = chosen.id;
    return chosen;
  }

  formatBoardTabLabel(session) {
    const rawName = String(session.name || '').trim();
    const dayMatch = rawName.match(/วันที่\s*\d+/);
    const shiftMatch = rawName.match(/เช้า|บ่าย|เย็น/);
    if (dayMatch && shiftMatch) {
      return `${session.id} ${dayMatch[0]} ${shiftMatch[0]}`;
    }
    const clean = rawName.replace(/\([^)]*\)/g, '').trim();
    return `${session.id} ${clean.length > 16 ? clean.slice(0, 15) + '…' : clean}`;
  }

  renderBoardSessionTabs(valResult) {
    const sessions = appState.sessions || [];
    const activeSession = this.resolveBoardSession(valResult);
    const activeId = activeSession?.id || '';

    return `
      <div class="board-session-tabs-wrap" role="tablist" aria-label="เลือกรอบสอบ">
        <div class="board-session-tabs-scroll">
          ${sessions.map(session => {
            const st = this.getSessionBoardStats(session, valResult);
            const isActive = session.id === activeId;
            let statusClass = 'is-complete';
            let statusIcon = icon('check-circle', 12);
            let statusText = 'ครบ';

            if (st.violCount > 0) {
              statusClass = 'is-violation';
              statusIcon = icon('alert-circle', 12);
              statusText = `ผิดกฎ ${st.violCount}`;
            } else if (st.missing > 0) {
              statusClass = 'is-missing';
              statusIcon = icon('alert-triangle', 12);
              statusText = `ขาด ${st.missing}`;
            } else if (st.needed === 0) {
              statusClass = 'is-empty';
              statusIcon = icon('info', 12);
              statusText = 'ไม่มีห้อง';
            }

            return `
              <button type="button"
                      role="tab"
                      aria-selected="${isActive ? 'true' : 'false'}"
                      class="board-session-tab ${isActive ? 'active' : ''}"
                      data-board-session-tab="${session.id}"
                      title="${this.escapeHtml(session.id)}: ${this.escapeHtml(session.name)} (${st.assigned}/${st.needed}) — กดลูกศรซ้าย/ขวาเพื่อสลับรอบ">
                <span class="board-session-tab-name">${this.escapeHtml(this.formatBoardTabLabel(session))}</span>
                <span class="board-session-tab-ratio">${st.assigned}/${st.needed}</span>
                <span class="board-session-tab-status ${statusClass}">${statusIcon}<span>${statusText}</span></span>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  renderBoardView(valResult) {
    const session = this.resolveBoardSession(valResult);
    if (!session) {
      return `
        <div class="board-empty-state">
          ไม่มีรอบสอบในโครงการปัจจุบัน กรุณากด "เพิ่มรอบสอบใหม่" เพื่อเริ่มต้น
        </div>
      `;
    }

    const proctorMap = new Map(appState.proctors.map(p => [p.id, p]));
    const threshold3 = appState.settings?.hardConstraints?.h5_examinee_threshold_for_three_proctors ?? 61;
    const stats = this.getSessionBoardStats(session, valResult);
    const sessionAllocs = stats.sessionAllocs;
    const reserves = appState.assignments.filter(a => a.sessionId === session.id && a.role === 'reserve');
    const reserveMax = Math.max(2, Number(appState.settings?.hardConstraints?.h8_reserve_proctors_per_session || 0));
    const hasPrepOrWrap = Number(session.prepMinutes || 0) > 0 || Number(session.wrapMinutes || 0) > 0;
    const isAdmin = appState.isAdmin();

    let headerBadgeClass = 'is-complete';
    let headerBadgeIcon = icon('check-circle', 13);
    let headerBadgeText = `ตำแหน่ง ${stats.assigned}/${stats.needed} ครบ`;
    if (stats.violCount > 0) {
      headerBadgeClass = 'is-violation';
      headerBadgeIcon = icon('alert-circle', 13);
      headerBadgeText = `ตำแหน่ง ${stats.assigned}/${stats.needed} ผิดกฎ ${stats.violCount}`;
    } else if (stats.missing > 0) {
      headerBadgeClass = 'is-missing';
      headerBadgeIcon = icon('alert-triangle', 13);
      headerBadgeText = `ตำแหน่ง ${stats.assigned}/${stats.needed} ขาด ${stats.missing}`;
    }

    const renderMissingSlot = (alloc, role, orderIndex, disabledReason = false) => {
      if (disabledReason) {
        return `<div class="board-slot-unused">ไม่ใช้ (คุม 2 คน)</div>`;
      }
      if (!isAdmin) {
        return `<div class="board-slot-empty is-readonly"><span>ยังไม่มีผู้คุม</span><span class="board-missing-tag">ขาด</span></div>`;
      }
      return `
        <button type="button"
                class="slot-empty-placeholder board-slot-empty"
                data-action="assign-slot"
                data-session-id="${session.id}"
                data-alloc-id="${alloc.id}"
                data-room-id="${alloc.roomId}"
                data-role="${role}"
                data-order-index="${orderIndex}"
                title="คลิกเพื่อเลือกผู้คุมในตำแหน่งนี้">
          <span>เลือกผู้คุม</span>
          <span class="board-missing-tag">ขาด</span>
        </button>
      `;
    };

    return `
      <div class="board-panel" data-board-session-id="${session.id}">
        <!-- ส่วนหัวรอบสอบบรรทัดเดียว -->
        <div class="board-session-header">
          <div class="board-session-header-left">
            <strong class="board-session-title">${this.escapeHtml(session.id)}: ${this.escapeHtml(session.name)}</strong>
            <span class="board-session-meta">
              ${formatThaiDate(session.date)} &bull; ${formatThaiTimeRange(session.startTime, session.endTime)} &bull; ${sessionAllocs.length} ห้อง ${stats.totalExaminees} คน${hasPrepOrWrap ? ` &bull; เตรียมตัว ${session.prepMinutes || 0} น. / สรุป ${session.wrapMinutes || 0} น.` : ''}
            </span>
          </div>
          <div class="board-session-header-right">
            <span class="board-completion-pill ${headerBadgeClass}">${headerBadgeIcon}<span>${headerBadgeText}</span></span>
            ${isAdmin ? `
              <div class="board-menu-wrap">
                <button type="button"
                        class="btn btn-secondary btn-sm board-manage-btn"
                        data-board-menu-toggle="board-sess-menu-${session.id}"
                        aria-haspopup="menu"
                        aria-expanded="false"
                        title="จัดการรอบสอบนี้">
                  จัดการรอบ ⋯
                </button>
                <div id="board-sess-menu-${session.id}" class="board-fixed-menu" role="menu">
                  <button data-action="edit-session" data-session-id="${session.id}" type="button" class="board-fixed-menu-item">
                    ${icon('edit', 13)} <span>แก้เวลา/ข้อมูลรอบ</span>
                  </button>
                  <button data-action="add-room-to-session" data-session-id="${session.id}" type="button" class="board-fixed-menu-item">
                    ${icon('plus', 13)} <span>เพิ่มห้องในรอบนี้</span>
                  </button>
                  <button data-action="clear-session-assigns" data-session-id="${session.id}" type="button" class="board-fixed-menu-item">
                    ${icon('refresh', 13)} <span>ล้างผู้คุมรอบนี้</span>
                  </button>
                  <div class="board-fixed-menu-sep"></div>
                  <button data-action="cancel-session" data-session-id="${session.id}" type="button" class="board-fixed-menu-item is-danger">
                    ${icon('trash', 13)} <span>ยกเลิกรอบนี้</span>
                  </button>
                </div>
              </div>
            ` : ''}
          </div>
        </div>

        <!-- ตารางห้องสอบ (แถวละห้อง) -->
        <div class="board-table-wrap">
          <div class="board-table-head">
            <div class="board-th">ห้องสอบ</div>
            <div class="board-th">หัวหน้าห้อง</div>
            <div class="board-th">ผู้ช่วย 1</div>
            <div class="board-th">ผู้ช่วย 2</div>
          </div>

          <div class="board-table-body" style="--board-room-count: ${Math.max(1, sessionAllocs.length)};">
            ${sessionAllocs.length === 0 ? `
              <div class="board-empty-rooms">ยังไม่มีห้องสอบในรอบนี้</div>
            ` : sessionAllocs.map((alloc, idx) => {
              const room = appState.rooms.find(r => r.id === alloc.roomId);
              const roomAssigns = appState.assignments.filter(a => a.allocationId === alloc.id && a.role !== 'reserve');
              const chiefAssign = roomAssigns.find(a => a.role === 'chief');
              const proctorAssigns = roomAssigns.filter(a => a.role === 'proctor');
              const regularAssign1 = proctorAssigns.find(a => a.orderIndex === 2) || proctorAssigns[0] || null;
              const regularAssign2 = proctorAssigns.find(a => a.orderIndex === 3) || (proctorAssigns.length > 1 ? proctorAssigns.find(a => a.id !== regularAssign1?.id) : null);

              const rawRoomCode = room ? (room.roomCode || room.code || '') : '';
              const rawRoomName = room ? (room.name || alloc.roomId) : alloc.roomId;
              const cleanRoomName = rawRoomCode && rawRoomName.startsWith(rawRoomCode)
                ? rawRoomName.slice(rawRoomCode.length).trim()
                : rawRoomName;
              const roomTitle = rawRoomCode ? `${rawRoomCode}${cleanRoomName && cleanRoomName !== rawRoomCode ? ` ${cleanRoomName}` : ''}` : rawRoomName;

              const examinees = alloc.examineesInRoom || 0;
              const needThree = examinees >= threshold3;
              const neededCount = needThree ? 3 : 2;
              const isMissing = roomAssigns.length < neededCount;
              const roomViolations = valResult?.violations?.filter(v => v.sessionId === session.id && (v.roomId === alloc.roomId || v.allocationId === alloc.id)) || [];
              const hasViolation = roomViolations.length > 0;
              const ht = (this._boardHighlightTarget && this._boardHighlightTarget.expiresAt > Date.now()) ? this._boardHighlightTarget : null;
              const isRowFocused = Boolean(
                ht &&
                (!ht.assignmentId && !ht.proctorId) &&
                ((ht.allocationId && ht.allocationId === alloc.id) || (ht.roomId && ht.roomId === alloc.roomId && (!ht.sessionId || ht.sessionId === session.id)))
              );

              return `
                <div class="grid-cell board-room-row ${hasViolation ? 'is-violation' : (isMissing ? 'is-missing' : '')} ${isRowFocused ? 'is-board-focus-highlight' : ''}"
                     data-session-id="${session.id}"
                     data-alloc-id="${alloc.id}"
                     data-room-id="${alloc.roomId}">
                  <div class="board-cell-room">
                    <div class="board-room-info">
                      <div class="board-room-name-line" title="ห้องสอบที่ ${idx + 1} ${this.escapeHtml(roomTitle)}">
                        <span class="board-room-seq">ห้องสอบที่ ${idx + 1}</span>
                        <span class="board-room-code">${this.escapeHtml(roomTitle)}</span>
                      </div>
                      <div class="board-room-subline">
                        <span>${examinees} คน &bull; คุม ${neededCount} คน</span>
                        ${hasViolation ? `<span class="board-room-flag is-violation" title="${this.escapeHtml(roomViolations[0]?.message || '')}">ผิดกฎ</span>` : (isMissing ? `<span class="board-room-flag is-missing">ขาด ${neededCount - roomAssigns.length}</span>` : '')}
                      </div>
                    </div>
                    ${isAdmin ? `
                      <div class="board-menu-wrap">
                        <button type="button"
                                class="board-row-menu-btn"
                                data-board-menu-toggle="board-alloc-menu-${alloc.id}"
                                aria-label="จัดการห้อง ${this.escapeHtml(roomTitle)}"
                                title="แก้ไข / ถอดห้อง">
                          ⋯
                        </button>
                        <div id="board-alloc-menu-${alloc.id}" class="board-fixed-menu" role="menu">
                          <button data-action="edit-alloc" data-alloc-id="${alloc.id}" type="button" class="board-fixed-menu-item">
                            ${icon('edit', 13)} <span>แก้ไขจำนวนคน</span>
                          </button>
                          <button data-action="remove-alloc" data-alloc-id="${alloc.id}" type="button" class="board-fixed-menu-item is-danger">
                            ${icon('trash', 13)} <span>ถอดห้องออก</span>
                          </button>
                        </div>
                      </div>
                    ` : ''}
                  </div>

                  <div class="board-cell-slot" data-col-label="หัวหน้าห้อง">
                    <div class="proctor-slot-container"
                         data-drop-zone="slot"
                         data-session-id="${session.id}"
                         data-alloc-id="${alloc.id}"
                         data-room-id="${alloc.roomId}"
                         data-role="chief"
                         data-order-index="1">
                      ${chiefAssign ? this.renderProctorChip(chiefAssign, proctorMap, valResult) : renderMissingSlot(alloc, 'chief', 1, false)}
                    </div>
                  </div>

                  <div class="board-cell-slot" data-col-label="ผู้ช่วย 1">
                    <div class="proctor-slot-container"
                         data-drop-zone="slot"
                         data-session-id="${session.id}"
                         data-alloc-id="${alloc.id}"
                         data-room-id="${alloc.roomId}"
                         data-role="proctor"
                         data-order-index="2">
                      ${regularAssign1 ? this.renderProctorChip(regularAssign1, proctorMap, valResult) : renderMissingSlot(alloc, 'proctor', 2, false)}
                    </div>
                  </div>

                  <div class="board-cell-slot" data-col-label="ผู้ช่วย 2">
                    ${needThree ? `
                      <div class="proctor-slot-container"
                           data-drop-zone="slot"
                           data-session-id="${session.id}"
                           data-alloc-id="${alloc.id}"
                           data-room-id="${alloc.roomId}"
                           data-role="proctor"
                           data-order-index="3">
                        ${regularAssign2 ? this.renderProctorChip(regularAssign2, proctorMap, valResult) : renderMissingSlot(alloc, 'proctor', 3, false)}
                      </div>
                    ` : renderMissingSlot(alloc, 'proctor', 3, true)}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- แถบผู้คุมสำรองหนึ่งแถวใต้ตาราง -->
        <div class="board-reserve-bar">
          <span class="board-reserve-label">ผู้คุมสำรอง</span>
          <div class="board-reserve-chips">
            ${reserves.map((r, rIdx) => `
              <div class="proctor-slot-container board-reserve-slot"
                   data-drop-zone="slot"
                   data-session-id="${session.id}"
                   data-alloc-id="${r.allocationId || `RESERVE_${session.id}`}"
                   data-room-id=""
                   data-role="reserve"
                   data-order-index="${r.orderIndex || (rIdx + 1)}">
                ${this.renderProctorChip(r, proctorMap, valResult)}
              </div>
            `).join('')}
            ${reserves.length === 0 && !isAdmin ? `<span style="font-size: 12.5px; color: var(--text-muted);">-</span>` : ''}
            ${isAdmin && reserves.length < reserveMax ? `
              <button type="button" class="btn btn-secondary btn-sm board-add-reserve-btn" data-action="add-reserve" data-session-id="${session.id}" data-order-index="${reserves.length + 1}">
                ${icon('plus', 13)}
                <span>เพิ่มสำรอง</span>
              </button>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  }

  renderProctorChip(assignment, proctorMap, valResult) {
    const p = proctorMap.get(assignment.proctorId);
    const hasViolation = valResult?.assignmentViolations?.has(assignment.id);
    const violMessages = hasViolation ? (valResult.assignmentViolations.get(assignment.id) || []) : [];
    const isCurrentUser = appState.currentUser?.proctorId === assignment.proctorId;
    const isBoard = this.scheduleSubView === 'board';
    const ht = (isBoard && this._boardHighlightTarget && this._boardHighlightTarget.expiresAt > Date.now()) ? this._boardHighlightTarget : null;
    const isFocusHighlighted = Boolean(
      ht &&
      ((ht.assignmentId && ht.assignmentId === assignment.id) ||
       (!ht.assignmentId && ht.proctorId && ht.proctorId === assignment.proctorId && (!ht.sessionId || ht.sessionId === assignment.sessionId)))
    );
    const fullNameText = p ? `${p.academicTitle ? `${p.academicTitle} ` : ''}${p.firstName} ${p.lastName}` : assignment.proctorId;
    const roleTagHtml = isBoard
      ? `
        ${assignment.role === 'chief' ? '<span class="badge badge-chief board-chief-pill">หัวหน้า</span>' : ''}
        ${assignment.status === 'locked' ? `<span class="board-lock-icon" title="ล็อกไว้">${icon('lock', 12)}</span>` : ''}
      `
      : `
        <span style="flex-shrink: 0; display: inline-flex; align-items: center;">${isCurrentUser ? icon('star', 12) : (assignment.status === 'locked' ? icon('lock', 12) : (assignment.role === 'chief' ? '<span class="badge badge-chief" style="font-size:9.5px; padding:1px 5px;">หัวหน้า</span>' : ''))}</span>
      `;
    const tooltipText = isBoard && hasViolation && violMessages.length > 0
      ? violMessages.join(' | ')
      : (isCurrentUser ? `${fullNameText} — ตำแหน่งคุมสอบของคุณ` : `${fullNameText}${assignment.reason ? ` (${assignment.reason})` : ''}`);

    return `
      <div class="proctor-chip ${assignment.role === 'chief' ? 'is-chief' : ''} ${assignment.status === 'locked' ? 'is-locked' : ''} ${hasViolation ? 'border-danger' : ''} ${isCurrentUser ? 'is-current-user' : ''} ${isFocusHighlighted ? 'is-board-focus-highlight' : ''}" 
           draggable="false"
           tabindex="0"
           role="button"
           data-draggable-proctor="true"
           data-assign-id="${assignment.id}" 
           data-proctor-id="${assignment.proctorId}"
           data-session-id="${assignment.sessionId}"
           data-alloc-id="${assignment.allocationId || (assignment.role === 'reserve' ? `RESERVE_${assignment.sessionId}` : '')}"
           data-room-id="${assignment.roomId || ''}"
           data-role="${assignment.role}"
           data-order-index="${assignment.orderIndex || 1}"
           title="${this.escapeHtml(tooltipText)}">
        <div class="proctor-chip-main" style="display: flex; align-items: center; gap: 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; min-width: 0;">
          <span class="drag-handle" title="ลากเพื่อย้ายหรือสลับรอบ/ห้อง" aria-hidden="true">⠿</span>
          ${roleTagHtml}
          <span class="proctor-chip-name" title="${this.escapeHtml(fullNameText)}" style="font-weight: 600; font-size: 13px; overflow: hidden; text-overflow: ellipsis;">${isCurrentUser ? '<strong>คุณ: </strong>' : ''}${this.escapeHtml(fullNameText)}</span>
        </div>
        <div style="display: flex; align-items: center; gap: 4px; flex-shrink: 0;">
          ${isBoard && hasViolation ? `<span class="board-chip-violation-tag">ผิดกฎ</span>` : ''}
          <span class="proctor-type-pill ${p?.proctorType === 'faculty' ? 'type-faculty' : 'type-staff'}" style="font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 4px;">
            ${p ? (p.proctorType === 'faculty' ? 'อ.' : 'จนท.') : ''}
          </span>
        </div>
      </div>
    `;
  }

  // มุมมอง (ข) รายบุคคล (Personal Calendar View)
  renderPersonalView() {
    const sessionMap = new Map(appState.sessions.map(s => [s.id, s]));
    const roomMap = new Map(appState.rooms.map(r => [r.id, r]));

    return `
      <div class="card">
        <div class="card-header">
          <div class="card-title">ปฏิทินตารางคุมสอบรายบุคคล</div>
          <input type="text" id="input-search-proctor" class="form-input" style="max-width: 250px;" placeholder="ค้นหาชื่อผู้คุม...">
        </div>
        <div class="card-body" style="padding: 0;">
          <div class="table-wrapper" style="border: none;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>ผู้คุมสอบ</th>
                  <th>สังกัด</th>
                  <th>ประเภท</th>
                  <th>รอบที่ได้รับมอบหมาย</th>
                  <th>ชั่วโมงสะสม</th>
                  <th>ภาระงานเทียบโควต้า</th>
                </tr>
              </thead>
              <tbody>
                ${appState.proctors.map(p => {
                  const assigns = appState.assignments.filter(a => a.proctorId === p.id);
                  const quota = p.projectQuota || 6;
                  const ratio = assigns.length / quota;

                  return `
                    <tr>
                      <td>
                        <strong>${p.firstName} ${p.lastName}</strong>
                        <div style="font-size: 11px; color: var(--text-muted);">${p.id} • ${p.level === 'chief' ? 'หัวหน้าห้องได้' : 'ผู้ช่วย'}</div>
                      </td>
                      <td>${p.department}</td>
                      <td>${p.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่'}</td>
                      <td>
                        <div style="display: flex; flex-wrap: wrap; gap: 6px;">
                          ${assigns.map(a => {
                            const s = sessionMap.get(a.sessionId);
                            const r = a.roomId ? roomMap.get(a.roomId) : null;
                            return `
                              <span class="badge ${a.status === 'locked' ? 'badge-locked' : 'badge-normal'}" title="${a.reason}">
                                ${s ? s.name.split(' - ')[1] || s.name : a.sessionId} (${r ? r.name : 'สำรอง'})
                              </span>
                            `;
                          }).join('') || '<span style="color: var(--text-muted); font-size: 12px;">(ไม่มีงาน)</span>'}
                        </div>
                      </td>
                      <td>${(assigns.length * 3.5).toFixed(1)} ชม.</td>
                      <td style="min-width: 140px;">
                        <div class="workload-bar-container">
                          <div style="display: flex; justify-content: space-between; font-size: 11px;">
                            <span>${assigns.length} / ${quota} รอบ</span>
                            <span>${Math.round(ratio * 100)}%</span>
                          </div>
                          <div class="workload-bar-track">
                            <div class="workload-bar-fill ${ratio > 1 ? 'workload-fill-danger' : (ratio >= 0.8 ? 'workload-fill-warning' : 'workload-fill-normal')}" 
                                 style="width: ${Math.min(100, Math.round(ratio * 100))}%;"></div>
                          </div>
                        </div>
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

  // มุมมอง (ค) สรุปภาระงาน (Workload Bar Chart View)
  renderWorkloadView() {
    // คำนวณสถิติภาระงาน
    const counts = appState.proctors.map(p => appState.assignments.filter(a => a.proctorId === p.id).length);
    const mean = counts.reduce((a, b) => a + b, 0) / Math.max(1, counts.length);
    const variance = counts.reduce((sum, c) => sum + Math.pow(c - mean, 2), 0) / Math.max(1, counts.length);
    const sd = Math.sqrt(variance);

    return `
      <div class="metrics-grid">
        <div class="metric-card">
          <div class="metric-label">ภาระงานเฉลี่ย</div>
          <div class="metric-value">${mean.toFixed(1)} <span style="font-size: 15px; font-weight: normal;">รอบ/คน</span></div>
          <div class="metric-sub">จากจำนวนรอบสอบทั้งหมด</div>
        </div>

        <div class="metric-card">
          <div class="metric-label">ส่วนเบี่ยงเบนมาตรฐาน (SD)</div>
          <div class="metric-value" style="color: ${sd < 1.0 ? 'var(--success-500)' : 'var(--warning-500)'}">
            ${sd.toFixed(2)}
          </div>
          <div class="metric-sub">${sd < 1.0 ? 'กระจายงานดีเยี่ยมมาก' : 'กระจายงานอยู่ในเกณฑ์ปกติ'}</div>
        </div>

        <div class="metric-card">
          <div class="metric-label">สัดส่วนอาจารย์ : เจ้าหน้าที่</div>
          <div class="metric-value">50 : 50</div>
          <div class="metric-sub">ผสมผสานตามเกณฑ์ soft constraint S5</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="card-title">กราฟแท่งเปรียบเทียบภาระงานรายคนเทียบกับโควต้า</div>
        </div>
        <div class="card-body">
          <div style="display: flex; flex-direction: column; gap: 12px;">
            ${appState.proctors.map(p => {
              const count = appState.assignments.filter(a => a.proctorId === p.id).length;
              const quota = p.projectQuota || 6;
              const percent = Math.min(100, Math.round((count / quota) * 100));

              return `
                <div style="display: grid; grid-template-columns: 200px 1fr 60px; gap: 16px; align-items: center;">
                  <div style="font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    <strong>${p.firstName} ${p.lastName}</strong>
                    <span style="color: var(--text-muted); font-size: 11px;">(${p.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่'})</span>
                  </div>
                  <div class="workload-bar-track" style="height: 14px;">
                    <div class="workload-bar-fill ${count > quota ? 'workload-fill-danger' : (count >= quota - 1 ? 'workload-fill-warning' : 'workload-fill-normal')}" 
                         style="width: ${percent}%;"></div>
                  </div>
                  <div style="font-size: 12px; font-weight: 600; text-align: right;">${count} / ${quota}</div>
                </div>
              `;
            }).join('')}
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
