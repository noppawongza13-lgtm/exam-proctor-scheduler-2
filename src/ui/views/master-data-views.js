/**
 * Master Data, Staff Directory & Unavailability Views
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

export function installMasterDataViews(AppViewClass) {
  const Mixin = class {
  // --- 7.2 หน้าข้อมูลหลัก (Master Data: ข้อมูลผู้คุมสอบ, รอบการสอบ & ช่วงเวลาไม่ว่าง) ---
  renderMasterDataTab() {
    if (this.masterDataSubTab === 'unavail') {
      this.masterDataSubTab = 'proctors';
      this.proctorFilterType = 'unavail';
    } else if (this.masterDataSubTab !== 'sessions' && this.masterDataSubTab !== 'proctors' && this.masterDataSubTab !== 'examinees') {
      this.masterDataSubTab = 'sessions';
    }

    const examineesCount = (appState.examinees || []).length;
    const activeExProj = this.examineeProject === 'KSP_69' ? 'KSP_69' : 'OCSC_69';
    const exProjItems = (appState.examinees || []).filter(e => inferExamProject(e) === activeExProj);
    const exMockCount = exProjItems.filter(e => e.isMock === true).length;
    const exSessionFilter = this.examineeFilterSession || 'all';

    const subtabsPillsHtml = `
      <div class="master-subtabs-pills" style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
        <button class="btn btn-sm app-subtab-btn ${this.masterDataSubTab === 'sessions' ? 'btn-primary is-active' : 'btn-secondary'}" data-master-tab="sessions">
          รอบการสอบ (${appState.sessions.length})
        </button>
        <button class="btn btn-sm app-subtab-btn ${this.masterDataSubTab === 'proctors' ? 'btn-primary is-active' : 'btn-secondary'}" data-master-tab="proctors">
          ข้อมูลบุคลากร (${(appState.masterStaff && appState.masterStaff.length > 0) ? appState.masterStaff.length : appState.proctors.length})
        </button>
        <button class="btn btn-sm app-subtab-btn ${this.masterDataSubTab === 'examinees' ? 'btn-primary is-active' : 'btn-secondary'}" data-master-tab="examinees">
          ข้อมูลผู้เข้าสอบ (${examineesCount})
        </button>
      </div>
    `;

    // ปุ่มการทำงานด้านขวาที่เป็นมาตรฐานเดียวกันทั้งหน้า ข้อมูลบุคลากร / ข้อมูลผู้เข้าสอบ / รอบการสอบ
    let rightActionButtonsHtml = '';
    if (this.masterDataSubTab === 'proctors') {
      rightActionButtonsHtml = `
        <div class="master-action-buttons" style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-left: auto;">
          <div class="custom-dropdown" id="dropdown-add-proctor">
            <button class="btn btn-primary btn-sm custom-dropdown-trigger" type="button" aria-haspopup="true" aria-expanded="false" style="background: var(--brand-purple, #3B1F54); color: #ffffff; border: 1px solid var(--brand-purple, #3B1F54); font-weight: 700; border-radius: 7px; padding: 7px 14px; display: inline-flex; align-items: center; gap: 6px; box-shadow: 0 2px 6px rgba(59, 31, 84, 0.22); font-size: 13px;">
              ${icon('plus', 14)} <span>เพิ่มบุคลากร</span> ${icon('chevron-down', 12)}
            </button>
            <div class="custom-dropdown-menu" role="menu" style="min-width: 245px;">
              <button class="custom-dropdown-item" id="btn-add-proctor-gold" type="button" role="menuitem">
                <span class="dropdown-item-icon">${icon('plus', 14)}</span>
                <div>
                  <div class="dropdown-item-title">เพิ่มบุคลากรเอง</div>
                  <div class="dropdown-item-desc">กรอกข้อมูลบุคลากรทีละรายบุคคล</div>
                </div>
              </button>
              <label class="custom-dropdown-item" style="cursor: pointer; margin: 0;" role="menuitem">
                <span class="dropdown-item-icon">${icon('upload', 14)}</span>
                <div>
                  <div class="dropdown-item-title">นำเข้าไฟล์ CSV</div>
                  <div class="dropdown-item-desc">อัปโหลดไฟล์ข้อมูลบุคลากรเข้าระบบ</div>
                </div>
                <input type="file" id="file-import-csv" accept=".csv" style="display: none;">
              </label>
            </div>
          </div>
          <button class="btn btn-gold-primary btn-sm" id="btn-sync-bru-sso" type="button" style="background: var(--brand-gold, #E5A823); color: var(--brand-ink-on-gold, #1A0D2E); border: 1px solid var(--brand-gold-hover, #D49617); font-weight: 700; border-radius: 7px; padding: 7px 14px; display: inline-flex; align-items: center; gap: 6px; box-shadow: 0 2px 6px rgba(229, 168, 35, 0.22); font-size: 13px;">
            ${icon('refresh', 14)} <span>ดึงจาก BRU SSO</span>
          </button>
          <div class="custom-dropdown" id="dropdown-master-csv">
            <button class="btn btn-secondary btn-sm custom-dropdown-trigger" type="button" aria-haspopup="true" aria-expanded="false" title="คำสั่งเพิ่มเติม: นำเข้า/ส่งออก, ทดสอบระบบ" style="border-radius: 7px; padding: 7px 12px; font-size: 13px; font-weight: 600;">
              <span>เพิ่มเติม ⋯</span>
            </button>
            <div class="custom-dropdown-menu custom-dropdown-menu-right" role="menu">
              <button class="custom-dropdown-item" id="btn-export-staff-excel" type="button" role="menuitem">
                <span class="dropdown-item-icon">${icon('download', 14)}</span>
                <div>
                  <div class="dropdown-item-title">ส่งออก Excel (.xlsx)</div>
                  <div class="dropdown-item-desc">ดาวน์โหลดทะเบียนบุคลากรเป็นไฟล์ Excel</div>
                </div>
              </button>
              <div class="custom-dropdown-divider"></div>
              <button class="custom-dropdown-item" id="btn-download-template" type="button" role="menuitem">
                <span class="dropdown-item-icon">${icon('upload', 14)}</span>
                <div>
                  <div class="dropdown-item-title">ดาวน์โหลดแม่แบบ CSV</div>
                  <div class="dropdown-item-desc">โครงสร้างตารางข้อมูลบุคลากร</div>
                </div>
              </button>
              <button class="custom-dropdown-item" id="btn-export-current-csv" type="button" role="menuitem">
                <span class="dropdown-item-icon">${icon('download', 14)}</span>
                <div>
                  <div class="dropdown-item-title">ส่งออกข้อมูลเป็น CSV</div>
                  <div class="dropdown-item-desc">ดาวน์โหลดข้อมูลบุคลากรปัจจุบัน</div>
                </div>
              </button>
              <div class="custom-dropdown-divider"></div>
              <button class="custom-dropdown-item" id="btn-toggle-test-tools" type="button" role="menuitem">
                <span class="dropdown-item-icon">${icon('sparkles', 14)}</span>
                <div>
                  <div class="dropdown-item-title">${this.isTestToolsOpen ? 'ซ่อนเครื่องมือทดสอบ & จำลอง' : 'เครื่องมือทดสอบ & จำลองข้อมูล'}</div>
                  <div class="dropdown-item-desc">สุ่มเพิ่มบุคลากรและชุดข้อมูลจำลอง (Preset)</div>
                </div>
              </button>
            </div>
          </div>
        </div>
      `;
    } else if (this.masterDataSubTab === 'examinees') {
      rightActionButtonsHtml = `
        <div class="master-action-buttons" style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-left: auto;">
          <div class="custom-dropdown" id="dropdown-add-examinee">
            <button class="btn btn-primary btn-sm custom-dropdown-trigger" type="button" aria-haspopup="true" aria-expanded="false" style="background: var(--brand-purple, #3B1F54); color: #ffffff; border: 1px solid var(--brand-purple, #3B1F54); font-weight: 700; border-radius: 7px; padding: 7px 14px; display: inline-flex; align-items: center; gap: 6px; box-shadow: 0 2px 6px rgba(59, 31, 84, 0.22); font-size: 13px;">
              ${icon('plus', 14)} <span>เพิ่มผู้เข้าสอบ</span> ${icon('chevron-down', 12)}
            </button>
            <div class="custom-dropdown-menu" role="menu" style="min-width: 245px;">
              <button class="custom-dropdown-item" id="btn-add-examinee-direct" type="button" role="menuitem">
                <span class="dropdown-item-icon">${icon('plus', 14)}</span>
                <div>
                  <div class="dropdown-item-title">เพิ่มผู้เข้าสอบเอง</div>
                  <div class="dropdown-item-desc">กรอกข้อมูลผู้เข้าสอบทีละรายบุคคล</div>
                </div>
              </button>
              <label class="custom-dropdown-item" style="cursor: pointer; margin: 0;" role="menuitem">
                <span class="dropdown-item-icon">${icon('upload', 14)}</span>
                <div>
                  <div class="dropdown-item-title">นำเข้าไฟล์ CSV</div>
                  <div class="dropdown-item-desc">รองรับ UTF-8 with BOM และ Windows-874</div>
                </div>
                <input type="file" id="file-import-examinees-csv" accept=".csv" style="display: none;">
              </label>
            </div>
          </div>
          <button class="btn btn-gold-primary btn-sm" id="btn-auto-allocate-seats-direct" type="button" style="background: var(--brand-gold, #E5A823); color: var(--brand-ink-on-gold, #1A0D2E); border: 1px solid var(--brand-gold-hover, #D49617); font-weight: 700; border-radius: 7px; padding: 7px 14px; display: inline-flex; align-items: center; gap: 6px; box-shadow: 0 2px 6px rgba(229, 168, 35, 0.22); font-size: 13px;" title="จัดที่นั่งอัตโนมัติ (1 - 520) เฉพาะโครงการที่เลือก">
            ${icon('room', 14)} <span>จัดที่นั่งอัตโนมัติ</span>
          </button>
          <div class="custom-dropdown" id="dropdown-examinees-actions">
            <button class="btn btn-secondary btn-sm custom-dropdown-trigger" type="button" aria-haspopup="true" aria-expanded="false" title="คำสั่งเพิ่มเติม: พิมพ์, จำลองข้อมูล, CSV, ล้างข้อมูล" style="border-radius: 7px; padding: 7px 12px; font-size: 13px; font-weight: 600;">
              <span>เพิ่มเติม ⋯</span>
            </button>
            <div class="custom-dropdown-menu custom-dropdown-menu-right" role="menu">
              <button class="custom-dropdown-item" id="btn-print-examinees-sheet" type="button" role="menuitem">
                <span class="dropdown-item-icon">${icon('print', 14)}</span>
                <div>
                  <div class="dropdown-item-title">พิมพ์ใบเซ็นชื่อเข้าสอบ (A4)</div>
                  <div class="dropdown-item-desc">จัดรูปแบบแยกห้องตามตัวกรองที่เลือก</div>
                </div>
              </button>
              <button class="custom-dropdown-item" id="btn-toggle-examinee-mock-tools" type="button" role="menuitem">
                <span class="dropdown-item-icon">${icon('sparkles', 14)}</span>
                <div>
                  <div class="dropdown-item-title">${this.isExamineeTestToolsOpen ? 'ซ่อนเครื่องมือจำลอง (Mock)' : 'จำลองข้อมูลผู้เข้าสอบ (Mock)'}</div>
                  <div class="dropdown-item-desc">สร้างชุดข้อมูลจำลองเฉพาะโครงการที่เลือก</div>
                </div>
              </button>
              <div class="custom-dropdown-divider"></div>
              <button class="custom-dropdown-item" id="btn-export-examinees-csv" type="button" role="menuitem">
                <span class="dropdown-item-icon">${icon('download', 14)}</span>
                <div>
                  <div class="dropdown-item-title">ส่งออกข้อมูลเป็น CSV</div>
                  <div class="dropdown-item-desc">ส่งออกรายชื่อตามโครงการ/ตัวกรองปัจจุบัน</div>
                </div>
              </button>
              <div class="custom-dropdown-divider"></div>
              ${exMockCount > 0 ? `
                <button class="custom-dropdown-item" id="btn-clear-mock-examinees-direct" type="button" role="menuitem" style="color: #b45309;">
                  <span class="dropdown-item-icon">${icon('trash', 14)}</span>
                  <div>
                    <div class="dropdown-item-title" style="color: #b45309;">ล้างเฉพาะข้อมูลจำลอง (${exMockCount} คน)</div>
                    <div class="dropdown-item-desc">ลบเฉพาะรายการ Mock ในโครงการนี้</div>
                  </div>
                </button>
              ` : ''}
              ${exSessionFilter !== 'all' ? `
                <button class="custom-dropdown-item" id="btn-clear-session-examinees-menu" type="button" role="menuitem" style="color: #dc2626;">
                  <span class="dropdown-item-icon">${icon('trash', 14)}</span>
                  <div>
                    <div class="dropdown-item-title" style="color: #dc2626;">ล้างผู้เข้าสอบรอบนี้ทั้งหมด</div>
                    <div class="dropdown-item-desc">ลบข้อมูลผู้เข้าสอบในรอบ ${exSessionFilter}</div>
                  </div>
                </button>
              ` : ''}
              <button class="custom-dropdown-item" id="btn-clear-all-examinees-main" type="button" role="menuitem" style="color: #dc2626;">
                <span class="dropdown-item-icon">${icon('trash', 14)}</span>
                <div>
                  <div class="dropdown-item-title" style="color: #dc2626; font-weight: 700;">ล้างผู้เข้าสอบทั้งหมด</div>
                  <div class="dropdown-item-desc">ล้างข้อมูลผู้เข้าสอบทั้งหมดในระบบ</div>
                </div>
              </button>
            </div>
          </div>
        </div>
      `;
    } else {
      rightActionButtonsHtml = `
        <div class="master-action-buttons" style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-left: auto;">
          <button class="btn btn-primary btn-sm" id="btn-add-master-item" style="background: var(--brand-purple, #3B1F54); color: #ffffff; border: 1px solid var(--brand-purple, #3B1F54); font-weight: 700; border-radius: 7px; padding: 7px 14px; display: inline-flex; align-items: center; gap: 6px; box-shadow: 0 2px 6px rgba(59, 31, 84, 0.22); font-size: 13px;">
            ${icon('plus', 14)} เพิ่ม${this.getMasterSubTabLabel()}
          </button>
          <div class="custom-dropdown" id="dropdown-master-csv">
            <button class="btn btn-secondary btn-sm custom-dropdown-trigger" type="button" aria-haspopup="true" aria-expanded="false" title="คำสั่งเพิ่มเติม: CSV และเครื่องมือทดสอบ" style="border-radius: 7px; padding: 7px 12px; font-size: 13px; font-weight: 600;">
              <span>เพิ่มเติม ⋯</span>
            </button>
            <div class="custom-dropdown-menu custom-dropdown-menu-right" role="menu">
              <button class="custom-dropdown-item" id="btn-download-template" type="button" role="menuitem">
                <span class="dropdown-item-icon">${icon('upload', 14)}</span>
                <div>
                  <div class="dropdown-item-title">ดาวน์โหลดแม่แบบ CSV</div>
                  <div class="dropdown-item-desc">ไฟล์ตัวอย่างพร้อมคอลัมน์มาตรฐาน</div>
                </div>
              </button>
              <label class="custom-dropdown-item" style="cursor: pointer; margin: 0;" role="menuitem">
                <span class="dropdown-item-icon">${icon('download', 14)}</span>
                <div>
                  <div class="dropdown-item-title">นำเข้าไฟล์ CSV</div>
                  <div class="dropdown-item-desc">อัปโหลดไฟล์ข้อมูลเข้าระบบ</div>
                </div>
                <input type="file" id="file-import-csv" accept=".csv" style="display: none;">
              </label>
              <div class="custom-dropdown-divider"></div>
              <button class="custom-dropdown-item" id="btn-export-current-csv" type="button" role="menuitem">
                <span class="dropdown-item-icon">${icon('download', 14)}</span>
                <div>
                  <div class="dropdown-item-title">ส่งออกข้อมูลเป็น CSV</div>
                  <div class="dropdown-item-desc">ดาวน์โหลดข้อมูลทั้งหมดในแท็บนี้</div>
                </div>
              </button>
              <div class="custom-dropdown-divider"></div>
              <button class="custom-dropdown-item" id="btn-toggle-test-tools" type="button" role="menuitem">
                <span class="dropdown-item-icon">${icon('sparkles', 14)}</span>
                <div>
                  <div class="dropdown-item-title">${this.isTestToolsOpen ? 'ซ่อนเครื่องมือทดสอบ & จำลอง' : 'เครื่องมือทดสอบ & จำลองข้อมูล'}</div>
                  <div class="dropdown-item-desc">ชุดข้อมูลจำลอง (Preset)</div>
                </div>
              </button>
            </div>
          </div>
        </div>
      `;
    }

    const testToolsDrawerHtml = (this.masterDataSubTab !== 'examinees' && this.isTestToolsOpen) ? `
      <div class="card" id="test-tools-accordion" style="border: 1.5px dashed rgba(245, 158, 11, 0.45); background: rgba(245, 158, 11, 0.03); margin-bottom: 14px;">
        <div class="card-body" style="padding: 12px 16px; display: flex; flex-direction: column; gap: 10px;">
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span class="badge badge-warning" style="font-size: 10px; padding: 2px 6px;">ทดสอบระบบ</span>
              <span style="font-size: 13px; font-weight: 700; color: var(--text-main);">เครื่องมือทดสอบระบบ &amp; ชุดข้อมูลจำลอง</span>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-close-test-tools-drawer" style="font-size: 12px; padding: 3px 10px;">ซ่อน</button>
          </div>
          <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;">
            ${this.masterDataSubTab === 'proctors' ? `
              <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                <span style="font-size: 12px; font-weight: 600; color: #92400e;">สุ่มเพิ่มบุคลากร:</span>
                <button class="btn btn-secondary btn-sm" id="btn-add-random-20-master" title="สุ่มเพิ่มอาจารย์และบุคลากรอีก 20 ท่าน" style="background: var(--bg-surface); font-size: 12px;">
                  สุ่มเพิ่ม 20 คน
                </button>
              </div>
            ` : '<div></div>'}
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <span style="font-size: 12px; font-weight: 600; color: #92400e;">ชุดข้อมูลจำลอง:</span>
              <div class="master-presets-pills">
                ${Object.entries(SEED_PRESETS).map(([key, p]) => `
                  <button class="btn btn-secondary btn-sm" data-action="load-preset" data-preset="${key}" style="background: var(--bg-surface); font-size: 11.5px; padding: 4px 8px;">
                    ${p.label}
                  </button>
                `).join('')}
              </div>
            </div>
          </div>
        </div>
      </div>
    ` : '';

    if (this.masterDataSubTab === 'examinees') {
      return `
        <div class="master-header-controls" style="margin-bottom: 14px;">
          <div class="master-subtabs-row">
            ${subtabsPillsHtml}
            ${rightActionButtonsHtml}
          </div>
        </div>
        ${renderExamineesSubTab(appState, this)}
      `;
    }

    if (this.masterDataSubTab === 'proctors') {
      return `
        <div class="master-header-controls" style="margin-bottom: 14px;">
          <div class="master-subtabs-row">
            ${subtabsPillsHtml}
            ${rightActionButtonsHtml}
          </div>
        </div>
        ${testToolsDrawerHtml}
        ${this.renderMasterDataTable()}
      `;
    }

    return `
      <div class="master-header-controls" style="margin-bottom: 14px;">
        <div class="master-subtabs-row">
          ${subtabsPillsHtml}
          ${rightActionButtonsHtml}
        </div>
      </div>
      ${testToolsDrawerHtml}

      <!-- ตารางข้อมูล -->
      <div class="card">
        <div class="card-body" style="padding: 0;">
          <div class="table-wrapper" style="border: none;">
            ${this.renderMasterDataTable()}
          </div>
        </div>
      </div>
    `;
  }

  getMasterSubTabLabel() {
    if (this.masterDataSubTab === 'examinees') return 'ข้อมูลผู้เข้าสอบ';
    if (this.masterDataSubTab === 'proctors') {
      return this.proctorFilterType === 'unavail' ? 'ช่วงเวลาไม่ว่าง' : 'บุคลากร';
    }
    switch (this.masterDataSubTab) {
      case 'rooms': return 'ห้องสอบ';
      case 'sessions': return 'รอบการสอบ';
      case 'unavail': return 'ช่วงเวลาไม่ว่าง';
      default: return 'ข้อมูล';
    }
  }

  
  // --- เครื่องมือแยกคำนำหน้า ชื่อ และนามสกุล (สำหรับฟอร์มชื่อ-นามสกุลรวม) ---
  parseFullNameString(fullName) {
    if (!fullName) return { academicTitle: '', firstName: '', lastName: '' };
    const raw = String(fullName).trim();
    const titles = [
      'ศาสตราจารย์ ดร.', 'ศาสตราจารย์',
      'รองศาสตราจารย์ ดร.', 'รองศาสตราจารย์',
      'ผู้ช่วยศาสตราจารย์ ดร.', 'ผู้ช่วยศาสตราจารย์',
      'อาจารย์ ดร.', 'อาจารย์',
      'ผศ.ดร.', 'รศ.ดร.', 'ศ.ดร.', 'ผศ.', 'รศ.', 'ศ.',
      'ดร.', 'ว่าที่ ร.ต.', 'ว่าที่ร้อยตรี',
      'นาย', 'นางสาว', 'น.ส.', 'นาง',
      'MISS', 'MRS.', 'MR.', 'Miss', 'Mrs.', 'Mr.', 'Ms.'
    ];
    let academicTitle = '';
    let rest = raw;
    for (const t of titles) {
      if (rest.startsWith(t)) {
        academicTitle = t;
        rest = rest.slice(t.length).trim();
        break;
      }
    }
    const parts = rest.split(/\s+/);
    const firstName = parts[0] || '';
    const lastName = parts.slice(1).join(' ') || '';
    return { academicTitle, firstName, lastName };
  }

  // --- เครื่องมือ Escape HTML ป้องกัน XSS ---
  escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // --- คอมโพเนนต์ตัวเลือกแบบพิมพ์ค้นหาได้ (Custom Searchable Combobox) ---
  renderCombobox({ id, name, value = '', placeholder = '', options = [], allowCustom = false, allOptionLabel = '' }) {
    const normOptions = options.map(opt => {
      if (typeof opt === 'string') return { value: opt, label: opt, count: undefined };
      return opt;
    });

    const selectedObj = normOptions.find(o => o.value === value);
    const displayVal = selectedObj ? selectedObj.label : (value || '');

    return `
      <div class="bru-combobox" data-combobox-id="${id}" data-allow-custom="${allowCustom ? 'true' : 'false'}">
        <input type="hidden" id="${id}" name="${name || id}" value="${this.escapeHtml(value)}">
        <div class="bru-combobox-input-wrapper">
          <input type="text" id="${id}-input" class="form-input bru-combobox-input" autocomplete="off" placeholder="${placeholder}" value="${this.escapeHtml(displayVal)}">
          <button type="button" class="bru-combobox-toggle" tabindex="-1" aria-label="เปิดตัวเลือก">
            ${this.svgIcon('chevron-down', 13)}
          </button>
        </div>
        <div class="bru-combobox-dropdown" id="${id}-dropdown">
          ${allOptionLabel ? `
            <div class="bru-combobox-item ${!value ? 'is-selected' : ''}" data-value="">
              <span>${allOptionLabel}</span>
            </div>
          ` : ''}
          ${normOptions.map(opt => `
            <div class="bru-combobox-item ${opt.value === value ? 'is-selected' : ''}" data-value="${this.escapeHtml(opt.value)}">
              <span>${this.escapeHtml(opt.label)}</span>
              ${opt.count !== undefined ? `<span class="bru-combobox-item-count">${opt.count} ท่าน</span>` : ''}
            </div>
          `).join('')}
          ${allowCustom ? `
            <div class="bru-combobox-add-new" id="${id}-add-new" style="display: none;">
              <span>+ เพิ่ม "<span class="bru-combobox-custom-text"></span>" เป็นหน่วยงานใหม่</span>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  // --- ส่งออกรายชื่อบุคลากรเป็นไฟล์ Excel (.xlsx) ---
  exportStaffToExcel(proctorsList) {
    if (!proctorsList || !Array.isArray(proctorsList)) {
      proctorsList = appState.proctors || [];
    }
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    const filename = `ข้อมูลบุคลากร-${yyyy}-${mm}-${dd}.xlsx`;

    const headers = [
      '#', 'รหัสพนักงาน', 'คำนำหน้า', 'ชื่อ', 'นามสกุล', 'ตำแหน่ง',
      'คณะ/สำนัก', 'สาขาวิชา/หน่วยงานย่อย', 'เบอร์โทรศัพท์', 'อีเมล',
      'ประเภทบุคลากร', 'ระดับหน้าที่', 'โควต้าโครงการ (รอบ)', 'วันที่สะดวก',
      'สิทธิ์ในระบบ', 'สถานะ'
    ];

    const rows = proctorsList.map((p, idx) => [
      idx + 1,
      p.id,
      p.academicTitle || '',
      p.firstName || '',
      p.lastName || '',
      p.position || '-',
      p.unit || p.department || '-',
      p.subUnit || '-',
      p.phone || '-',
      p.email || '-',
      p.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่',
      p.level === 'chief' ? 'หัวหน้าห้อง' : 'ผู้ช่วย',
      p.projectQuota ?? 6,
      (!p.availableDates || p.availableDates.length === 0 || p.availableDates.length === 3) ? 'ทุกวัน (27-29 มี.ค.)' : p.availableDates.join(', '),
      p.systemRole === 'head_admin' ? 'Head Admin (สิทธิ์สูงสุด)' : (p.systemRole === 'admin' ? 'ผู้ดูแลระบบ' : 'ผู้คุมสอบ'),
      p.isActive !== false ? 'ใช้งาน' : 'ปิดใช้งาน'
    ]);

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    xml += `<?mso-application progid="Excel.Sheet"?>\n`;
    xml += `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"\n`;
    xml += ` xmlns:o="urn:schemas-microsoft-com:office:office"\n`;
    xml += ` xmlns:x="urn:schemas-microsoft-com:office:excel"\n`;
    xml += ` xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"\n`;
    xml += ` xmlns:html="http://www.w3.org/TR/REC-html40">\n`;
    xml += ` <Styles>\n`;
    xml += `  <Style ss:ID="Default" ss:Name="Normal"><Alignment ss:Vertical="Center"/><Font ss:FontName="Cordia New" ss:Size="14"/></Style>\n`;
    xml += `  <Style ss:ID="Header"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Font ss:FontName="Cordia New" ss:Size="14" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#3B1F54" ss:Pattern="Solid"/></Style>\n`;
    xml += `  <Style ss:ID="Cell"><Alignment ss:Vertical="Center"/><Font ss:FontName="Cordia New" ss:Size="13"/></Style>\n`;
    xml += ` </Styles>\n`;
    xml += ` <Worksheet ss:Name="ข้อมูลบุคลากร">\n  <Table>\n`;

    xml += `   <Row ss:StyleID="Header">\n`;
    for (const h of headers) {
      xml += `    <Cell><Data ss:Type="String">${h}</Data></Cell>\n`;
    }
    xml += `   </Row>\n`;

    for (const r of rows) {
      xml += `   <Row ss:StyleID="Cell">\n`;
      for (const val of r) {
        const safe = String(val ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        xml += `    <Cell><Data ss:Type="String">${safe}</Data></Cell>\n`;
      }
      xml += `   </Row>\n`;
    }

    xml += `  </Table>\n </Worksheet>\n</Workbook>`;

    const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // --- เชื่อมโยงฐานข้อมูล BRU SSO (เว้นไว้สำหรับต่อ API จริงในอนาคต) ---
  async syncFromSso() {
    console.log('[BRU SSO] syncFromSso placeholder called');
    return null;
  }

  // --- ตารางช่วงเวลาไม่ว่างของผู้คุมสอบ ---
  renderUnavailabilityTable() {
    const query = (this.staffSearchQuery || '').toLowerCase().trim();
    const totalCount = appState.proctors.length;
    const facultyCount = appState.proctors.filter(p => p.proctorType === 'faculty').length;
    const staffCount = appState.proctors.filter(p => p.proctorType === 'staff').length;
    const unavailCount = (appState.unavailabilities || []).length;

    const proctorTypeChipsHtml = `
      <div class="proctor-type-segmented-bar" style="margin-bottom: 12px;">
        <div class="proctor-type-chips">
          <button class="proctor-type-chip ${this.proctorFilterType === 'all' ? 'active' : ''}" data-proctor-type="all" type="button">
            <span>ทั้งหมด</span>
            <span class="chip-count">${totalCount}</span>
          </button>
          <button class="proctor-type-chip ${this.proctorFilterType === 'faculty' ? 'active' : ''}" data-proctor-type="faculty" type="button">
            <span>อาจารย์</span>
            <span class="chip-count">${facultyCount}</span>
          </button>
          <button class="proctor-type-chip ${this.proctorFilterType === 'staff' ? 'active' : ''}" data-proctor-type="staff" type="button">
            <span>เจ้าหน้าที่</span>
            <span class="chip-count">${staffCount}</span>
          </button>
          <button class="proctor-type-chip ${this.proctorFilterType === 'unavail' ? 'active' : ''}" data-proctor-type="unavail" type="button" title="ดูรายการช่วงเวลาที่ผู้คุมสอบแจ้งไม่ว่าง">
            <span>ช่วงเวลาไม่ว่าง</span>
            <span class="chip-count" style="${unavailCount > 0 ? 'background: rgba(220, 38, 38, 0.12); color: #DC2626; font-weight: 700;' : ''}">${unavailCount}</span>
          </button>
        </div>
      </div>
    `;

    const proctorMap = new Map(appState.proctors.map(p => [p.id, p]));
    const filteredUnavails = (appState.unavailabilities || []).filter(u => {
      if (!query) return true;
      const p = proctorMap.get(u.proctorId);
      const fullName = p ? `${p.academicTitle ? `${p.academicTitle} ` : ''}${p.firstName} ${p.lastName}`.toLowerCase() : '';
      return u.proctorId.toLowerCase().includes(query) ||
             fullName.includes(query) ||
             (u.reason && u.reason.toLowerCase().includes(query));
    });

    return `
      ${proctorTypeChipsHtml}

      <div style="display: flex; gap: 10px; align-items: center; justify-content: space-between; padding: 12px 18px; background: var(--bg-surface-elevated); border-bottom: 1px solid var(--border-subtle); flex-wrap: wrap;">
        <div style="display: flex; gap: 10px; align-items: center; flex: 1; min-width: 260px; flex-wrap: wrap;">
          <input type="text" id="input-search-staff" class="form-input" style="max-width: 320px; font-size: 13px;" placeholder="ค้นหารหัส, ชื่อผู้คุม, หรือเหตุผล..." value="${this.staffSearchQuery || ''}">
          ${query ? `
            <button class="btn btn-secondary btn-sm" id="btn-clear-staff-filters" style="font-size: 12px;">
              ล้างคำค้นหา
            </button>
          ` : ''}
        </div>
        <div style="font-size: 13px; color: var(--text-muted); font-weight: 500;">
          แสดง <strong>${filteredUnavails.length}</strong> จาก ${unavailCount} รายการ
        </div>
      </div>

      ${filteredUnavails.length === 0 ? `
        <div style="padding: 40px 20px; text-align: center; color: var(--text-muted);">
          <div style="display: flex; justify-content: center; margin-bottom: 8px; color: var(--text-muted);">${icon('ban', 28)}</div>
          <div style="font-size: 15px; font-weight: 600;">${query ? 'ไม่พบข้อมูลช่วงเวลาไม่ว่างที่ตรงกับคำค้นหา' : 'ยังไม่มีผู้คุมสอบแจ้งช่วงเวลาไม่ว่าง'}</div>
          <div style="font-size: 13px; margin-top: 4px; margin-bottom: 14px;">
            ${query ? 'ลองเปลี่ยนคำค้นหาหรือล้างคำค้นหา' : 'สามารถกดปุ่ม "เพิ่มช่วงเวลาไม่ว่าง" เพื่อระบุวันที่และเวลาที่ผู้คุมติดภารกิจ'}
          </div>
          ${query ? `
            <button class="btn btn-secondary btn-sm" id="btn-clear-staff-filters-empty" style="font-size: 12px;">
              ล้างคำค้นหา
            </button>
          ` : ''}
        </div>
      ` : `
        <div class="staff-table-scroll-container">
          <table class="data-table proctor-master-table desktop-only">
            <thead>
              <tr>
                <th style="width: 80px;">รหัสผู้คุม</th>
                <th style="min-width: 180px;">ผู้คุมสอบ (ชื่อ-นามสกุล / สังกัด)</th>
                <th style="min-width: 180px;">ช่วงเวลาที่แจ้งไม่ว่าง</th>
                <th style="min-width: 150px;">เหตุผล / ภารกิจ</th>
                <th style="text-align: center; width: 110px;">การจัดการ</th>
              </tr>
            </thead>
            <tbody>
              ${filteredUnavails.map(u => {
                const p = proctorMap.get(u.proctorId);
                return `
                  <tr>
                    <td><span class="badge badge-normal cell-tabular" style="font-weight: 700; font-size: 11px;">${u.proctorId}</span></td>
                    <td>
                      <div style="display: flex; flex-direction: column; gap: 2px;">
                        <strong style="font-size: 13px; color: var(--text-main);">${p ? `${p.academicTitle ? `${p.academicTitle} ` : ''}${p.firstName} ${p.lastName}` : u.proctorId}</strong>
                        <div style="font-size: 11px; color: var(--text-muted);">${p ? (p.unit || p.department || '-') : '-'}</div>
                      </div>
                    </td>
                    <td>
                      <div>
                        <div style="font-weight: 600; font-size: 12.5px; color: var(--text-main);">${formatThaiDate(u.startTime)}</div>
                        <div style="font-size: 11px; color: #DC2626; font-weight: 600;">เวลา ${formatThaiTimeRange(u.startTime, u.endTime)}</div>
                      </div>
                    </td>
                    <td>
                      <div style="font-size: 12px; color: var(--text-main); line-height: 1.4;">${u.reason || '-'}</div>
                    </td>
                    <td style="text-align: center; white-space: nowrap;">
                      <div style="display: flex; gap: 4px; justify-content: center;">
                        <button class="btn btn-secondary btn-sm" data-action="edit-master" data-type="unavail" data-id="${u.id}" style="padding: 3px 8px; font-size: 12px;" title="แก้ไขช่วงเวลาไม่ว่างนี้">${icon('edit', 13)} แก้ไข</button>
                        <button class="btn btn-ghost-danger btn-sm" data-action="delete-master" data-type="unavail" data-id="${u.id}" style="padding: 3px 6px; font-size: 12px;" title="ลบ" aria-label="ลบ">${icon('trash', 13)}</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    `;
  }

  // --- หน้าจัดการข้อมูลบุคลากร (Staff Directory) ---
  renderStaffDirectory() {
    if (this.proctorFilterType === 'unavail') {
      return `
        <div class="card">
          <div class="card-body" style="padding: 0;">
            ${this.renderUnavailabilityTable()}
          </div>
        </div>
      `;
    }

    const allProctors = (appState.masterStaff && appState.masterStaff.length > 0)
      ? appState.masterStaff
      : (appState.proctors || []);
    const totalStaffCount = allProctors.length;

    // นิยาม "พร้อมปฏิบัติหน้าที่" = เปิดใช้งานและมีวันที่สะดวกอย่างน้อย 1 วัน
    const readyCount = allProctors.filter(p => p.isActive !== false && (!p.availableDates || p.availableDates.length > 0)).length;
    const notReadyCount = allProctors.filter(p => p.isActive === false || (p.availableDates && p.availableDates.length === 0)).length;
    const adminCount = allProctors.filter(p => p.systemRole === 'admin' || p.systemRole === 'head_admin' || p.id === 'admin').length || 1;

    const query = (this.staffSearchQuery || '').toLowerCase().trim();
    const typeFilter = this.proctorFilterType || 'all';
    const levelFilter = this.proctorFilterLevel || 'all';
    const quotaFilter = this.proctorFilterQuota || 'all';
    const statusFilter = this.staffFilterStatus || 'all';
    const unitFilter = this.staffFilterUnit || '';
    const subUnitFilter = this.staffFilterSubUnit || '';
    const summaryFilter = this.staffSummaryFilter || 'all';

    // กรองรายการ
    let filteredProctors = allProctors.filter(p => {
      // 1. แถบสรุป 4 ช่อง
      if (summaryFilter === 'ready') {
        if (!(p.isActive !== false && (!p.availableDates || p.availableDates.length > 0))) return false;
      } else if (summaryFilter === 'not-ready') {
        if (!(p.isActive === false || (p.availableDates && p.availableDates.length === 0))) return false;
      } else if (summaryFilter === 'admin') {
        if (!(p.systemRole === 'admin' || p.systemRole === 'head_admin' || p.id === 'admin')) return false;
      }

      // 2. ชิปประเภทบุคลากร
      if (typeFilter !== 'all' && p.proctorType !== typeFilter) return false;

      // 3. ระดับหน้าที่
      if (levelFilter !== 'all' && p.level !== levelFilter) return false;

      // 4. โควต้า
      if (quotaFilter !== 'all' && String(p.projectQuota) !== String(quotaFilter)) return false;

      // 5. สถานะเปิด/ปิดใช้งาน
      if (statusFilter === 'active' && p.isActive === false) return false;
      if (statusFilter === 'inactive' && p.isActive !== false) return false;

      // 6. คณะ/สำนัก
      if (unitFilter && (p.unit !== unitFilter && p.department !== unitFilter)) return false;

      // 7. สาขาวิชา/หน่วยงานย่อย
      if (subUnitFilter && p.subUnit !== subUnitFilter) return false;

      // 8. ค้นหา
      if (query) {
        const idMatch = (p.id || '').toLowerCase().includes(query);
        const nameMatch = `${p.academicTitle || ''} ${p.firstName || ''} ${p.lastName || ''}`.toLowerCase().includes(query);
        const emailMatch = (p.email || '').toLowerCase().includes(query);
        const phoneClean = (p.phone || '').replace(/[-\s]/g, '');
        const queryClean = query.replace(/[-\s]/g, '');
        const phoneMatch = phoneClean && queryClean && phoneClean.includes(queryClean);
        const unitMatch = (p.unit || p.department || '').toLowerCase().includes(query);
        const subUnitMatch = (p.subUnit || '').toLowerCase().includes(query);
        const posMatch = (p.position || '').toLowerCase().includes(query);
        if (!idMatch && !nameMatch && !emailMatch && !phoneMatch && !unitMatch && !subUnitMatch && !posMatch) return false;
      }

      return true;
    });

    // แบ่งหน้า (Pagination)
    const pageSize = this.staffPageSize || 20;
    const totalPages = Math.ceil(filteredProctors.length / pageSize) || 1;
    if (this.staffPage > totalPages) this.staffPage = totalPages;
    if (this.staffPage < 1) this.staffPage = 1;

    const startIndex = (this.staffPage - 1) * pageSize;
    const pagedProctors = filteredProctors.slice(startIndex, startIndex + pageSize);

    // รายชื่อหน่วยงานหลัก (จาก ORG_MAIN_UNITS ใน org-units.js และข้อมูลปัจจุบัน)
    const orgMainList = (typeof ORG_MAIN_UNITS !== 'undefined' && Array.isArray(ORG_MAIN_UNITS) && ORG_MAIN_UNITS.length > 0)
      ? ORG_MAIN_UNITS
      : ((appState.orgUnits && appState.orgUnits.mainUnits) ? appState.orgUnits.mainUnits : []);
    const allUnitsSet = new Set(orgMainList);
    allProctors.forEach(p => {
      if (p.unit) allUnitsSet.add(p.unit);
      if (p.department) allUnitsSet.add(p.department);
    });
    const sortedMainUnits = Array.from(allUnitsSet).filter(Boolean).sort((a, b) => a.localeCompare(b, 'th'));

    // รายชื่อสาขาวิชา/หน่วยงานย่อย (จาก ORG_SUB_UNITS ใน org-units.js และข้อมูลปัจจุบัน)
    const orgSubList = (typeof ORG_SUB_UNITS !== 'undefined' && Array.isArray(ORG_SUB_UNITS) && ORG_SUB_UNITS.length > 0)
      ? ORG_SUB_UNITS
      : ((appState.orgUnits && appState.orgUnits.subUnits) ? appState.orgUnits.subUnits : []);
    const allSubUnitsSet = new Set(orgSubList);
    allProctors.forEach(p => { if (p.subUnit) allSubUnitsSet.add(p.subUnit); });
    const sortedSubUnits = Array.from(allSubUnitsSet).filter(Boolean).sort((a, b) => a.localeCompare(b, 'th'));

    const isAnyFilterActive = Boolean(
      query || unitFilter || subUnitFilter || statusFilter !== 'all' ||
      typeFilter !== 'all' || levelFilter !== 'all' || quotaFilter !== 'all' || summaryFilter !== 'all'
    );

    return `
      <div style="display: flex; flex-direction: column; gap: 14px;">

        <!-- 1. แถบสรุป 4 ช่อง (คลิกเพื่อกรอง — ขนาดและระยะห่างเดียวกับหน้าข้อมูลผู้เข้าสอบ) -->
        <div class="staff-summary-grid" style="margin-bottom: 0;">
          <div class="staff-summary-card is-accent-purple ${summaryFilter === 'all' ? 'active' : ''}" data-staff-summary="all" title="คลิกเพื่อดูบุคลากรทั้งหมด" style="border-left: 4px solid var(--brand-purple, #3B1F54);">
            ${summaryFilter === 'all' ? `<span class="kpi-active-eye is-corner" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : ''}
            <div class="staff-summary-icon-box" style="background: rgba(59, 31, 84, 0.08); color: var(--brand-purple, #3B1F54);">
              ${icon('users', 22)}
            </div>
            <div class="staff-summary-info">
              <span class="staff-summary-label">บุคลากรทั้งหมด</span>
              <span class="staff-summary-value">${totalStaffCount} <span style="font-size: 13px; font-weight: 500; color: var(--text-muted);">ท่าน</span></span>
            </div>
          </div>

          <div class="staff-summary-card is-accent-green ${summaryFilter === 'ready' ? 'active' : ''}" data-staff-summary="ready" title="คลิกเพื่อดูผู้ที่พร้อมปฏิบัติหน้าที่ (เปิดใช้งานและมีวันที่สะดวก)" style="border-left: 4px solid #15803D;">
            ${summaryFilter === 'ready' ? `<span class="kpi-active-eye is-corner is-green" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : ''}
            <div class="staff-summary-icon-box" style="background: rgba(21, 128, 61, 0.1); color: #15803D;">
              ${icon('check', 22)}
            </div>
            <div class="staff-summary-info">
              <span class="staff-summary-label">พร้อมปฏิบัติหน้าที่</span>
              <span class="staff-summary-value" style="color: #15803D;">${readyCount} <span style="font-size: 13px; font-weight: 500; color: var(--text-muted);">ท่าน</span></span>
            </div>
          </div>

          <div class="staff-summary-card is-accent-slate ${summaryFilter === 'not-ready' ? 'active' : ''}" data-staff-summary="not-ready" title="คลิกเพื่อดูผู้ที่ไม่พร้อมหรือพ้นสภาพ" style="border-left: 4px solid #64748B;">
            ${summaryFilter === 'not-ready' ? `<span class="kpi-active-eye is-corner is-slate" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : ''}
            <div class="staff-summary-icon-box" style="background: rgba(100, 116, 139, 0.12); color: #475569;">
              ${icon('ban', 22)}
            </div>
            <div class="staff-summary-info">
              <span class="staff-summary-label">ไม่พร้อมหรือพ้นสภาพ</span>
              <span class="staff-summary-value" style="color: #475569;">${notReadyCount} <span style="font-size: 13px; font-weight: 500; color: var(--text-muted);">ท่าน</span></span>
            </div>
          </div>

          <div class="staff-summary-card is-accent-gold ${summaryFilter === 'admin' ? 'active' : ''}" data-staff-summary="admin" title="คลิกเพื่อดูผู้ดูแลระบบ" style="border-left: 4px solid #D97706;">
            ${summaryFilter === 'admin' ? `<span class="kpi-active-eye is-corner is-gold" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : ''}
            <div class="staff-summary-icon-box" style="background: rgba(229, 168, 35, 0.15); color: #B45309;">
              ${icon('shield', 22)}
            </div>
            <div class="staff-summary-info">
              <span class="staff-summary-label">ผู้ดูแลระบบ</span>
              <span class="staff-summary-value" style="color: #B45309;">${adminCount} <span style="font-size: 13px; font-weight: 500; color: var(--text-muted);">บัญชี</span></span>
            </div>
          </div>
        </div>

        <!-- 2. แถบกรองข้อมูลและตาราง (รวมอยู่ในการ์ดเดียวเหมือนหน้าผู้เข้าสอบ) -->
        <div class="card">
          <div class="staff-filter-card-inner" style="background: var(--bg-surface-elevated); border-bottom: 1px solid var(--border-subtle); padding: 14px 16px; display: flex; flex-direction: column; gap: 12px;">
            <!-- แถวบน: ค้นหา + หน่วยงานหลัก + สาขาวิชา + สถานะ (เลือกแบบมาตรฐาน) -->
            <div class="master-filter-grid-4" style="display: grid; grid-template-columns: 1.4fr 1.3fr 1.3fr 140px; gap: 10px; align-items: center;">
            <div>
              <input type="text" id="input-search-staff" class="form-input" style="font-size: 13px;" placeholder="ค้นหาชื่อ, รหัส, อีเมล, เบอร์โทร, สาขา..." value="${this.staffSearchQuery || ''}">
            </div>
            <div>
              <select id="filter-staff-unit" class="form-input" style="font-size: 13px;">
                <option value="">ทุกหน่วยงานหลัก (คณะ / สำนัก)</option>
                ${sortedMainUnits.map(u => `
                  <option value="${this.escapeHtml(u)}" ${unitFilter === u ? 'selected' : ''}>${this.escapeHtml(u)}</option>
                `).join('')}
              </select>
            </div>
            <div>
              <select id="filter-staff-subunit" class="form-input" style="font-size: 13px;">
                <option value="">ทุกสาขาวิชา / หน่วยงานย่อย</option>
                ${sortedSubUnits.map(su => `
                  <option value="${this.escapeHtml(su)}" ${subUnitFilter === su ? 'selected' : ''}>${this.escapeHtml(su)}</option>
                `).join('')}
              </select>
            </div>
            <div>
              <select id="select-filter-status" class="form-input" style="font-size: 13px;">
                <option value="all" ${statusFilter === 'all' ? 'selected' : ''}>สถานะทั้งหมด</option>
                <option value="active" ${statusFilter === 'active' ? 'selected' : ''}>เปิดใช้งาน</option>
                <option value="inactive" ${statusFilter === 'inactive' ? 'selected' : ''}>ปิดใช้งาน</option>
              </select>
            </div>
          </div>

          <!-- แถวล่าง: ชิปประเภท + ระดับ + โควต้า + สลับ PDPA + ปุ่มล้าง + สรุปจำนวน -->
          <div style="display: flex; gap: 10px; align-items: center; justify-content: space-between; flex-wrap: wrap;">
            <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
              <!-- Proctor Type Chips -->
              <div class="proctor-type-chips">
                <button class="proctor-type-chip ${typeFilter === 'all' ? 'active' : ''}" data-proctor-type="all" type="button">
                  <span>ทั้งหมด</span>
                  <span class="chip-count">${totalStaffCount}</span>
                </button>
                <button class="proctor-type-chip ${typeFilter === 'faculty' ? 'active' : ''}" data-proctor-type="faculty" type="button">
                  <span>อาจารย์</span>
                  <span class="chip-count">${allProctors.filter(p => p.proctorType === 'faculty').length}</span>
                </button>
                <button class="proctor-type-chip ${typeFilter === 'staff' ? 'active' : ''}" data-proctor-type="staff" type="button">
                  <span>เจ้าหน้าที่</span>
                  <span class="chip-count">${allProctors.filter(p => p.proctorType === 'staff').length}</span>
                </button>
                <button class="proctor-type-chip ${typeFilter === 'unavail' ? 'active' : ''}" data-proctor-type="unavail" type="button" title="ดูรายการช่วงเวลาที่แจ้งไม่ว่าง">
                  <span>ช่วงเวลาไม่ว่าง</span>
                  <span class="chip-count">${(appState.unavailabilities || []).length}</span>
                </button>
              </div>

              <!-- Level & Quota Filters -->
              <div class="staff-subfilter-selects" style="display: inline-flex; gap: 8px; align-items: center; flex-wrap: wrap;">
                <select id="select-filter-level" class="form-input" style="width: auto; font-size: 12.5px; height: 32px;">
                  <option value="all" ${levelFilter === 'all' ? 'selected' : ''}>ระดับทั้งหมด</option>
                  <option value="chief" ${levelFilter === 'chief' ? 'selected' : ''}>เฉพาะหัวหน้าห้อง</option>
                  <option value="assistant" ${levelFilter === 'assistant' ? 'selected' : ''}>เฉพาะผู้ช่วย</option>
                </select>

                <select id="select-filter-quota" class="form-input" style="width: auto; font-size: 12.5px; height: 32px;">
                  <option value="all" ${quotaFilter === 'all' ? 'selected' : ''}>โควต้าทั้งหมด (1 - 6 รอบ)</option>
                  ${[1, 2, 3, 4, 5, 6].map(q => `
                    <option value="${q}" ${quotaFilter === String(q) ? 'selected' : ''}>โควต้า ${q} รอบ</option>
                  `).join('')}
                </select>
              </div>

              <!-- PDPA Toggle -->
              <label class="pdpa-toggle-switch" title="คลิกเพื่อสลับการซ่อน/แสดงอีเมลตามหลัก PDPA">
                <input type="checkbox" id="btn-toggle-pdpa" ${this.maskPDPA ? 'checked' : ''}>
                <span class="pdpa-slider"></span>
                <span class="pdpa-label">${this.maskPDPA ? 'ซ่อน PDPA' : 'แสดงข้อมูล'}</span>
              </label>

              ${isAnyFilterActive ? `
                <button class="btn btn-secondary btn-sm" id="btn-clear-staff-filters" style="font-size: 12px; height: 32px;">
                  ล้างตัวกรอง
                </button>
              ` : ''}
            </div>

            <div style="font-size: 13px; color: var(--text-muted); font-weight: 500;">
              พบ <strong>${filteredProctors.length}</strong> จาก ${totalStaffCount} คน (หน้า ${this.staffPage} จาก ${totalPages})
            </div>
          </div>
        </div>

        <!-- 3. ตารางข้อมูลบุคลากร -->
        ${filteredProctors.length === 0 ? `
          <div style="padding: 48px 20px; text-align: center; color: var(--text-muted); background: var(--bg-surface); border: 1px solid var(--border-subtle); border-top: none;">
            <div style="display: flex; justify-content: center; margin-bottom: 8px; color: var(--text-muted);">${icon('search', 32)}</div>
            <div style="font-size: 16px; font-weight: 700; color: var(--text-main);">ไม่พบข้อมูลบุคลากรที่ตรงกับเงื่อนไข</div>
            <div style="font-size: 13px; margin-top: 4px; margin-bottom: 16px;">
              ลองเปลี่ยนคำค้นหา หรือกดปุ่ม "ล้างตัวกรอง" เพื่อแสดงรายชื่อทั้งหมด
            </div>
            <button class="btn btn-secondary btn-sm" id="btn-clear-staff-filters-empty" style="font-size: 12.5px;">
              ล้างตัวกรองทั้งหมด
            </button>
          </div>
        ` : `
          <div class="staff-table-scroll-container" style="background: var(--bg-surface); border: none;">
            <table class="data-table staff-table staff-table-responsive">
              <thead>
                <tr>
                  <th style="width: 48px; text-align: center;">#</th>
                  <th style="width: 100px;">รหัสพนักงาน</th>
                  <th style="min-width: 210px;">ชื่อ - นามสกุล</th>
                  <th style="min-width: 120px;">ตำแหน่ง</th>
                  <th style="min-width: 160px;">คณะ / สำนัก</th>
                  <th style="min-width: 150px;">สาขาวิชา / หน่วยงานย่อย</th>
                  <th style="min-width: 115px;">เบอร์โทรศัพท์</th>
                  <th style="width: 105px; text-align: center;">สิทธิ์</th>
                  <th style="width: 105px; text-align: center;">สถานะ</th>
                  <th style="width: 85px; text-align: center;">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                ${pagedProctors.map((p, idx) => {
                  const isHeadAdmin = p.systemRole === 'head_admin' || appState.isHeadAdminId(p.id);
                  const isAdmin = p.systemRole === 'admin' || isHeadAdmin;
                  const isFaculty = p.proctorType === 'faculty';
                  const rawPos = (p.position || '').trim();
                  const posLabel = (!rawPos || rawPos === 'สายวิชาการ' || rawPos === 'สายสนับสนุน')
                    ? ((isFaculty || rawPos === 'สายวิชาการ') ? 'อาจารย์' : 'เจ้าหน้าที่')
                    : rawPos;
                  const posBadgeHtml = `<span style="font-size: 13px; color: var(--text-main); font-weight: 500;">${this.escapeHtml(posLabel)}</span>`;

                  const rawPhone = (p.phone && p.phone !== '081-000-0000') ? String(p.phone).trim() : '';
                  const phoneDisplay = !rawPhone
                    ? '-'
                    : (this.maskPDPA ? rawPhone.replace(/^(\d{3})-?(\d{3})-?(\d+)$/, '$1-•••-$3') : rawPhone);

                  const subUnitDisplay = (p.subUnit && p.subUnit !== '-')
                    ? `<span style="display: inline-block; background: #ECFDF5; color: #059669; border: 1px solid #A7F3D0; padding: 2px 10px; border-radius: 6px; font-size: 12px; font-weight: 600;">${this.escapeHtml(p.subUnit)}</span>`
                    : `<span style="color: var(--text-muted);">-</span>`;

                  return `
                    <tr>
                      <td class="staff-td-index" data-label="ลำดับ" style="text-align: center; color: var(--text-muted); font-size: 12.5px;">${startIndex + idx + 1}</td>
                      <td class="staff-td-field cell-tabular" data-label="รหัสพนักงาน" style="font-size: 13px; font-weight: 600; color: var(--text-main);">
                        ${this.escapeHtml(p.id)}
                      </td>
                      <td class="staff-td-name" data-label="ชื่อ-นามสกุล">
                        <div style="display: flex; flex-direction: column; gap: 3px;">
                          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                            <strong style="font-size: 13.5px; color: var(--text-main);">${this.escapeHtml(p.academicTitle ? `${p.academicTitle} ` : '')}${this.escapeHtml(p.firstName)} ${this.escapeHtml(p.lastName)}</strong>
                            ${isFaculty
                              ? `<span class="badge" style="background: var(--primary-50, #F5F2F9); color: var(--brand-purple, #3B1F54); border: 1px solid var(--primary-200, #D5C7E6); font-size: 10px; padding: 1px 7px; border-radius: 999px; font-weight: 600;">อาจารย์</span>`
                              : `<span class="badge" style="background: var(--brand-gold-soft, #FDF8E7); color: var(--brand-gold-dark, #B45309); border: 1px solid var(--accent-200, #F4DA88); font-size: 10px; padding: 1px 7px; border-radius: 999px; font-weight: 600;">เจ้าหน้าที่</span>`
                            }
                          </div>
                          <div style="font-size: 11.5px; color: var(--text-muted);">${this.maskPDPA ? '•••••••@••••••' : this.escapeHtml(p.email || '-')}</div>
                        </div>
                      </td>
                      <td class="staff-td-field" data-label="ตำแหน่ง">
                        ${posBadgeHtml}
                      </td>
                      <td class="staff-td-field" data-label="คณะ / สำนัก">
                        <div style="font-size: 13px; color: var(--text-main); line-height: 1.35;">
                          ${this.escapeHtml(p.unit || p.department || '-')}
                          ${p.unitNeedsReview ? `<span class="badge" style="background: rgba(245, 158, 11, 0.15); color: #B45309; font-size: 9.5px; margin-left: 4px; padding: 1px 5px;">รอตรวจสอบ</span>` : ''}
                        </div>
                      </td>
                      <td class="staff-td-field" data-label="สาขา / หน่วยงาน">
                        ${subUnitDisplay}
                      </td>
                      <td class="staff-td-field cell-tabular" data-label="เบอร์โทรศัพท์">
                        <span style="font-size: 13px; color: var(--text-main);">${this.escapeHtml(phoneDisplay)}</span>
                      </td>
                      <td class="staff-td-field cell-nowrap" data-label="สิทธิ์" style="text-align: center;">
                        ${isHeadAdmin ? `
                          <span style="display: inline-block; background: #FEF3C7; color: #92400E; border: 1px solid #F59E0B; padding: 2px 9px; border-radius: 6px; font-size: 11px; font-weight: 800; letter-spacing: 0.3px;">
                            HEAD ADMIN
                          </span>
                        ` : isAdmin ? `
                          <span style="display: inline-block; background: var(--primary-50, #F5F2F9); color: var(--brand-purple, #3B1F54); border: 1px solid var(--brand-purple, #3B1F54); padding: 2px 9px; border-radius: 6px; font-size: 11px; font-weight: 700; letter-spacing: 0.4px;">
                            ADMIN
                          </span>
                        ` : `
                          <span style="display: inline-block; background: #FFFFFF; color: #475569; border: 1px solid #CBD5E1; padding: 2px 9px; border-radius: 6px; font-size: 11px; font-weight: 700; letter-spacing: 0.4px;">
                            PROCTOR
                          </span>
                        `}
                      </td>
                      <td class="staff-td-field cell-nowrap" data-label="สถานะ" style="text-align: center;">
                        ${p.isActive !== false ? `
                          <button type="button" class="status-pill status-pill-active" data-action="toggle-proctor-active" data-id="${p.id}" data-active="true" title="คลิกเพื่อปิดใช้งาน">
                            <span class="status-dot"></span>
                            <span>ใช้งาน</span>
                          </button>
                        ` : `
                          <button type="button" class="status-pill status-pill-inactive" data-action="toggle-proctor-active" data-id="${p.id}" data-active="false" title="คลิกเพื่อเปิดใช้งาน">
                            <span class="status-dot"></span>
                            <span>ปิดใช้งาน</span>
                          </button>
                        `}
                      </td>
                      <td class="staff-td-actions" data-label="จัดการ" style="text-align: center; white-space: nowrap;">
                        <div style="display: flex; gap: 6px; justify-content: center; align-items: center;">
                          <button type="button" class="btn-icon-ghost" data-action="edit-master" data-type="master-staff" data-id="${p.id}" style="background: transparent; border: none; color: #374151; cursor: pointer; padding: 4px; border-radius: 6px; display: inline-flex; align-items: center;" title="แก้ไขข้อมูล">${icon('edit', 15)}</button>
                          <button type="button" class="btn-icon-ghost" data-action="delete-master" data-type="master-staff" data-id="${p.id}" style="background: transparent; border: none; color: #dc2626; cursor: pointer; padding: 4px; border-radius: 6px; display: inline-flex; align-items: center;" title="ลบข้อมูล" aria-label="ลบ">${icon('trash', 15)}</button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>

          <!-- 4. แถบแบ่งหน้า (Pagination) -->
          <div class="staff-pagination">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span>แสดงแถวต่อหน้า:</span>
              <select id="select-staff-page-size" class="form-input" style="width: auto; height: 30px; font-size: 12.5px; padding: 2px 8px;">
                <option value="20" ${pageSize === 20 ? 'selected' : ''}>20</option>
                <option value="50" ${pageSize === 50 ? 'selected' : ''}>50</option>
                <option value="100" ${pageSize === 100 ? 'selected' : ''}>100</option>
              </select>
              <span>(แสดง ${startIndex + 1} - ${Math.min(startIndex + pageSize, filteredProctors.length)} จาก ${filteredProctors.length} คน)</span>
            </div>

            <div class="staff-pagination-controls">
              <button class="staff-page-btn" data-staff-page="prev" ${this.staffPage <= 1 ? 'disabled' : ''}>
                &larr; ก่อนหน้า
              </button>
              ${Array.from({ length: totalPages }, (_, i) => i + 1).map(pNum => `
                <button class="staff-page-btn ${this.staffPage === pNum ? 'active' : ''}" data-staff-page="${pNum}">
                  ${pNum}
                </button>
              `).slice(Math.max(0, this.staffPage - 3), Math.min(totalPages, this.staffPage + 2)).join('')}
              <button class="staff-page-btn" data-staff-page="next" ${this.staffPage >= totalPages ? 'disabled' : ''}>
                ถัดไป &rarr;
              </button>
            </div>
          </div>
        `}
        </div>
      </div>
    `;
  }

  renderMasterDataTable() {
    if (this.masterDataSubTab === 'examinees') return renderExamineesSubTab(appState, this);
    if (this.masterDataSubTab === 'proctors') return this.renderStaffDirectory();

    if (this.masterDataSubTab === 'rooms') {
      return `
        <!-- แถบสลับมุมมองห้องสอบ & ผังอาคาร 17 -->
        <div class="building-navigator-header">
          <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
            <button class="btn btn-sm ${this.roomsViewMode === 'table' ? 'btn-primary' : 'btn-secondary'}" data-floor-mode="table">
              ตารางห้องสอบ (${appState.rooms.length} ห้อง)
            </button>
            <button class="btn btn-sm ${this.roomsViewMode === 'floor1' ? 'btn-primary' : 'btn-secondary'}" data-floor-mode="floor1">
              ผังอาคาร 17 ชั้น 1 (ห้องสอบ 1 - 4)
            </button>
            <button class="btn btn-sm ${this.roomsViewMode === 'floor2' ? 'btn-primary' : 'btn-secondary'}" data-floor-mode="floor2">
              ผังอาคาร 17 ชั้น 2 (ห้องสอบ 5 - 10)
            </button>
            <button class="btn btn-sm ${this.roomsViewMode === 'directory' ? 'btn-primary' : 'btn-secondary'}" data-floor-mode="directory">
              สารบบอาคาร 17 (Directory)
            </button>
          </div>
          <div style="font-size: 13px; color: var(--text-muted); display: flex; align-items: center; gap: 6px;">
            
            <em>คลิกที่ห้องสอบใดก็ได้ เพื่อเปิดดูผังที่นั่ง สเปกห้อง และตารางผู้คุมสอบ</em>
          </div>
        </div>

        ${this.renderRoomsContentByMode()}
      `;
    }

    if (this.masterDataSubTab === 'sessions') {
      return `
        <table class="data-table master-sessions-table">
          <thead>
            <tr>
              <th>รหัสรอบ</th>
              <th>โครงการสอบ</th>
              <th>ชื่อรอบการสอบ</th>
              <th>วันที่</th>
              <th>เวลาเริ่ม - จบ</th>
              <th>เตรียมห้อง (นาที)</th>
              <th>หลังสอบ (นาที)</th>
              <th>ผู้เข้าสอบรวม</th>
              <th>หน่วยงานเจ้าของ</th>
              <th style="text-align: center; width: 140px;">การจัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${appState.sessions.map(s => {
              const sProj = appState.inferSessionExamProject(s);
              return `
              <tr>
                <td class="session-td-id" data-label="รหัสรอบ"><strong>${s.id}</strong></td>
                <td class="session-td-field" data-label="โครงการสอบ"><span class="badge ${sProj === 'KSP_69' ? 'badge-warning' : 'badge-primary'}" style="font-size: 11px;">${EXAM_PROJECTS[sProj]?.shortName || 'ก.พ. 69'}</span></td>
                <td class="session-td-name" data-label="ชื่อรอบการสอบ">${s.name}</td>
                <td class="session-td-field" data-label="วันที่">${formatThaiDate(s.date)}</td>
                <td class="session-td-field" data-label="เวลาสอบ">${formatThaiTimeRange(s.startTime, s.endTime)}</td>
                <td class="session-td-field" data-label="เตรียมห้อง">${s.prepMinutes} นาที</td>
                <td class="session-td-field" data-label="หลังสอบ">${s.wrapMinutes} นาที</td>
                <td class="session-td-field" data-label="ผู้เข้าสอบรวม">${s.totalExaminees} คน</td>
                <td class="session-td-field" data-label="หน่วยงาน">${s.organization}</td>
                <td class="session-td-actions" data-label="จัดการ" style="text-align: center; white-space: nowrap;">
                  <button class="btn btn-secondary btn-sm" data-action="edit-master" data-type="sessions" data-id="${s.id}" style="padding: 3px 8px; font-size: 12px;">${icon('edit', 13)} แก้ไข</button>
                  <button class="btn btn-danger btn-sm" data-action="delete-master" data-type="sessions" data-id="${s.id}" style="padding: 3px 8px; font-size: 12px;">${icon('trash', 13)} ลบ</button>
                </td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      `;
    }

    if (this.masterDataSubTab === 'unavail') {
      const proctorMap = new Map(appState.proctors.map(p => [p.id, p]));
      return `
        <table class="data-table">
          <thead>
            <tr>
              <th>รหัสผู้คุม</th>
              <th>ชื่อ - นามสกุล</th>
              <th>ช่วงเวลาที่แจ้งไม่ว่าง</th>
              <th>เหตุผล</th>
              <th style="text-align: center; width: 140px;">การจัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${appState.unavailabilities.map(u => {
              const p = proctorMap.get(u.proctorId);
              return `
                <tr>
                  <td><strong>${u.proctorId}</strong></td>
                  <td>${p ? `${p.firstName} ${p.lastName}` : u.proctorId}</td>
                  <td>${formatThaiDate(u.startTime)} เวลา ${formatThaiTimeRange(u.startTime, u.endTime)}</td>
                  <td>${u.reason || '-'}</td>
                  <td style="text-align: center; white-space: nowrap;">
                    <button class="btn btn-secondary btn-sm" data-action="edit-master" data-type="unavail" data-id="${u.id}" style="padding: 3px 8px; font-size: 12px;">${icon('edit', 13)} แก้ไข</button>
                    <button class="btn btn-danger btn-sm" data-action="delete-master" data-type="unavail" data-id="${u.id}" style="padding: 3px 8px; font-size: 12px;">${icon('trash', 13)} ลบ</button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `;
    }

    return '';
  }


  };
  const proto = Mixin.prototype;
  for (const key of Object.getOwnPropertyNames(proto)) {
    if (key !== 'constructor') {
      Object.defineProperty(AppViewClass.prototype, key, Object.getOwnPropertyDescriptor(proto, key));
    }
  }
}
