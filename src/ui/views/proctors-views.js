/**
 * Proctor Management, Quota & Swap Views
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

export function installProctorsViews(AppViewClass) {
  const Mixin = class {
  // --- 7.2.1 หน้าจัดการผู้คุมสอบ (แสดงหน้ากำหนดกลุ่ม Core/Reserve & โควต้าโดยตรง — คำขอเปลี่ยนตัวรวมศูนย์ไว้ที่หน้าข้อมูลผู้ดูแลระบบแล้ว) ---
  renderProctorsPage() {
    this.proctorSubTab = 'quota';
    return this.renderProctorQuotaView();
  }

  renderProctorSubTabContent() {
    return this.renderProctorQuotaView();
  }

  // --- มุมมองที่ 1: กำหนดโควต้า & เงื่อนไขการคุมสอบ (Core & Reserve Pool) ---
  renderProctorQuotaView() {
    const allProctors = appState.proctors || [];
    const coreCount = allProctors.filter(p => p.pool !== 'reserve').length;
    const reserveCount = allProctors.filter(p => p.pool === 'reserve').length;

    const filterPool = this.proctorPoolFilter || 'all';
    let filteredProctors = allProctors.filter(p => {
      if (filterPool === 'core') return p.pool !== 'reserve';
      if (filterPool === 'reserve') return p.pool === 'reserve';
      return true;
    });

    const keyword = (this.proctorQuotaSearchKeyword || '').trim().toLowerCase();
    if (keyword) {
      filteredProctors = filteredProctors.filter(p => {
        const name = `${p.academicTitle || ''} ${p.firstName || ''} ${p.lastName || ''}`.toLowerCase();
        const dept = (p.department || '').toLowerCase();
        const subDept = (p.subDepartment || '').toLowerCase();
        const id = (p.id || '').toLowerCase();
        return name.includes(keyword) || dept.includes(keyword) || subDept.includes(keyword) || id.includes(keyword);
      });
    }

    const sessions = appState.sessions || [];
    const datesMap = new Map();
    sessions.forEach(s => {
      const d = s.date;
      if (!datesMap.has(d)) datesMap.set(d, []);
      datesMap.get(d).push(s);
    });
    const examDates = Array.from(datesMap.entries());

    return `
      <div style="display: flex; flex-direction: column; gap: 14px;">
        <!-- Header Title + Action Buttons Row (ชิดขวา + ซ่อนปุ่มล้าง/รีเซ็ตในเมนูเพิ่มเติมหลังจำลองข้อมูล) -->
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 2px;">
          <div style="display: flex; align-items: center; gap: 10px; min-width: 0;">
            <span style="display: inline-flex; color: var(--primary-700); flex-shrink: 0;">${icon('users', 24)}</span>
            <h2 style="margin: 0; font-size: 20px; font-weight: 800; color: var(--text-main);">
              จัดการกลุ่มบุคลากร &amp; เงื่อนไขการคุมสอบ (Core &amp; Reserve Pool)
            </h2>
          </div>

          <!-- Action Buttons Group (ชิดขวา: ดึงบุคลากร + จำลองข้อมูล + เมนูซ่อน ล้างกลุ่มหลัก/สำรอง/รีเซ็ต) -->
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-left: auto;">
            <button class="btn btn-primary btn-sm" id="btn-pull-staff" style="background: var(--brand-purple, #3B1F54); color: #ffffff; border: 1px solid var(--brand-purple, #3B1F54); font-weight: 700; border-radius: 7px; padding: 7px 14px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; box-shadow: 0 2px 6px rgba(59, 31, 84, 0.22); font-size: 13px;" title="ดึงบุคลากรจากฐานข้อมูลมหาวิทยาลัยหรือ SSO เข้าสู่โครงการสอบนี้">
              <span style="display: inline-flex;">${icon('user-plus', 15)}</span> ดึงบุคลากร
            </button>
            <button class="btn btn-gold-primary btn-sm" id="btn-preset-quotas" style="background: var(--brand-gold, #E5A823); color: var(--brand-ink-on-gold, #1A0D2E); border: 1px solid var(--brand-gold-hover, #D49617); font-weight: 700; border-radius: 7px; padding: 7px 14px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; box-shadow: 0 2px 6px rgba(229, 168, 35, 0.22); font-size: 13px;" title="จำลองข้อมูลโควต้าและเงื่อนไขเริ่มต้น">
              <span style="display: inline-flex;">${icon('sparkles', 15)}</span> จำลองข้อมูล (Preset)
            </button>
            <div class="pool-more-menu-wrap">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-toggle-pool-more-menu" aria-haspopup="menu" aria-expanded="false" title="เครื่องมือจัดการกลุ่มและรีเซ็ต" style="border-radius: 7px; padding: 7px 12px; font-size: 13px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;">
                เพิ่มเติม ⋯
              </button>
              <div id="pool-more-menu-content" class="pool-more-dropdown" role="menu">
                <button type="button" class="pool-more-item is-danger" id="btn-clear-core-pool" role="menuitem" title="ย้ายบุคลากรกลุ่มหลักทั้งหมดไปเป็นกลุ่มสำรอง">
                  <span style="display: inline-flex;">${icon('trash', 14)}</span> ล้างกลุ่มหลัก (ย้ายไปสำรอง)
                </button>
                <button type="button" class="pool-more-item is-warning" id="btn-clear-reserve-pool" role="menuitem" title="ย้ายบุคลากรกลุ่มสำรองทั้งหมดไปเป็นกลุ่มหลัก">
                  <span style="display: inline-flex;">${icon('trash', 14)}</span> ล้างกลุ่มสำรอง (ย้ายไปหลัก)
                </button>
                <div style="border-top: 1px solid var(--border-subtle); margin: 3px 0;"></div>
                <button type="button" class="pool-more-item" id="btn-reset-proctor-quotas" role="menuitem" title="รีเซ็ตโควต้าและเงื่อนไขทั้งหมด">
                  <span style="display: inline-flex;">${icon('refresh-cw', 14)}</span> รีเซ็ตโควต้า &amp; เงื่อนไข
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 4 KPI Stat Cards (ขนาดเต็ม 4 ช่องเท่ากับทุกหน้า + อนิเมชั่นชี้/กด + ไอคอนรูปตาเมื่อกำลังดู) -->
        <div class="unified-kpi-grid pool-kpi-grid">
          <button type="button" class="card pool-kpi-card pool-kpi-all ${filterPool === 'all' ? 'active' : ''}" data-pool-kpi="all" aria-pressed="${filterPool === 'all'}" title="คลิกเพื่อแสดงบุคลากรทั้งหมด" style="border-left: 4px solid var(--brand-purple, #3B1F54);">
            <div class="card-body pool-kpi-body">
              <div style="width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                <span class="pool-kpi-label" style="color: var(--text-muted); font-weight: 700;">บุคลากรทั้งหมด</span>
                ${filterPool === 'all' ? `<span class="kpi-active-eye" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : `<span style="font-size: 11px; font-weight: 600; color: var(--brand-purple, #3B1F54);">ดูทั้งหมด →</span>`}
              </div>
              <div class="pool-kpi-value" style="color: var(--text-main); font-size: 22px; margin-top: 4px;">
                ${allProctors.length} <span>ท่าน</span>
              </div>
            </div>
          </button>
          <button type="button" class="card pool-kpi-card pool-kpi-core ${filterPool === 'core' ? 'active' : ''}" data-pool-kpi="core" aria-pressed="${filterPool === 'core'}" title="คลิกเพื่อกรองเฉพาะกลุ่มหลัก (Core)" style="border-left: 4px solid #15803D;">
            <div class="card-body pool-kpi-body">
              <div style="width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                <span class="pool-kpi-label" style="color: #15803D; font-weight: 700;">กลุ่มหลัก (Core)</span>
                ${filterPool === 'core' ? `<span class="kpi-active-eye is-green" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : `<span style="font-size: 11px; font-weight: 600; color: #15803D;">กรองกลุ่ม →</span>`}
              </div>
              <div class="pool-kpi-value" style="color: #15803D; font-size: 22px; margin-top: 4px;">
                ${coreCount} <span>ท่าน</span>
              </div>
            </div>
          </button>
          <button type="button" class="card pool-kpi-card pool-kpi-reserve ${filterPool === 'reserve' ? 'active' : ''}" data-pool-kpi="reserve" aria-pressed="${filterPool === 'reserve'}" title="คลิกเพื่อกรองเฉพาะกลุ่มสำรอง (Reserve)" style="border-left: 4px solid #D97706;">
            <div class="card-body pool-kpi-body">
              <div style="width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                <span class="pool-kpi-label" style="color: #B45309; font-weight: 700;">กลุ่มสำรอง (Reserve)</span>
                ${filterPool === 'reserve' ? `<span class="kpi-active-eye is-gold" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : `<span style="font-size: 11px; font-weight: 600; color: #B45309;">กรองกลุ่ม →</span>`}
              </div>
              <div class="pool-kpi-value" style="color: #B45309; font-size: 22px; margin-top: 4px;">
                ${reserveCount} <span>ท่าน</span>
              </div>
            </div>
          </button>
          <button type="button" class="card pool-kpi-card pool-kpi-showing" data-pool-kpi="showing" title="คลิกเพื่อเลื่อนดูรายการที่กำลังแสดงในตารางด้านล่าง" style="border-left: 4px solid #6E4990;">
            <div class="card-body pool-kpi-body">
              <div style="width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                <span class="pool-kpi-label" style="color: var(--brand-purple, #3B1F54); font-weight: 700;">รายการที่กำลังแสดง</span>
                <span style="font-size: 11px; font-weight: 600; color: var(--brand-purple, #3B1F54);">ดูตาราง ↓</span>
              </div>
              <div class="pool-kpi-value" style="color: var(--brand-purple, #3B1F54); font-size: 22px; margin-top: 4px;">
                ${filteredProctors.length} <span>ท่าน</span>
              </div>
            </div>
          </button>
        </div>

        <!-- Bulk Action & Search Toolbar -->
        <div class="card">
          <div class="card-body" style="padding: 12px 18px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px;">
            <div style="display: flex; align-items: center; gap: 14px; flex-wrap: wrap;">
              <!-- ปรับทั้งชุด -->
              <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                <span style="font-size: 13px; font-weight: 600; color: var(--text-muted);">ปรับทั้งชุด:</span>
                <button class="btn btn-secondary btn-sm" id="btn-set-all-core" style="color: #15803d; border-color: rgba(22, 163, 74, 0.4); font-size: 12.5px; padding: 5px 10px;" title="ตั้งบุคลากรทั้งหมดเป็นกลุ่มหลัก">
                  ตั้งเป็นกลุ่มหลักทั้งหมด
                </button>
                <button class="btn btn-secondary btn-sm" id="btn-set-all-reserve" style="color: #b45309; border-color: rgba(217, 119, 6, 0.4); font-size: 12.5px; padding: 5px 10px;" title="ตั้งบุคลากรทั้งหมดเป็นกลุ่มสำรอง">
                  ตั้งเป็นกลุ่มสำรองทั้งหมด
                </button>
              </div>
            </div>

            <!-- ค้นหาด้านขวา -->
            <div style="min-width: 260px; max-width: 380px; flex: 1;">
              <input type="text" class="form-input" id="search-proctors-quota-input" placeholder="ค้นหาชื่อ-สกุล, คณะ/สำนัก, หรือสาขาวิชา..." value="${this.proctorQuotaSearchKeyword || ''}" style="padding: 7px 12px; font-size: 13px; width: 100%;">
            </div>
          </div>
        </div>

        <!-- Priority Logic Box (กดซ่อน/แสดงได้ เพื่อไม่ให้เปลืองพื้นที่) -->
        <div class="proctor-priority-box">
          <div id="btn-toggle-priority-logic" style="display: flex; justify-content: space-between; align-items: center; cursor: pointer;" title="คลิกเพื่อเปิด/ซ่อนคำอธิบายเงื่อนไข">
            <div style="display: flex; align-items: center; gap: 8px;">
              
              <span style="font-weight: 700; color: #92400e; font-size: 13.5px;">ลำดับความสำคัญของเงื่อนไขการจัดคุมสอบ (Priority Logic)</span>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" style="font-size: 11.5px; padding: 2px 8px; border-radius: var(--radius-sm); pointer-events: none;">
              ${this.isPriorityLogicOpen ? `${icon('chevron-up', 12)} ซ่อนคำอธิบาย` : `${icon('chevron-down', 12)} เปิดดูคำอธิบาย`}
            </button>
          </div>
          ${this.isPriorityLogicOpen ? `
            <div class="proctor-priority-grid" style="margin-top: 12px;">
              <div class="proctor-priority-item">
                <strong style="color: var(--primary-800);">โควต้ารอบสูงสุด (ข้อกำหนดหลัก):</strong>
                ต้องระบุจำนวนรอบ (> 0) เพื่อให้ระบบจัดคุมสอบ หากไม่ระบุหรือระบุ 0 ระบบจะไม่จัดเข้าคุมสอบทุกรอบ
              </div>
              <div class="proctor-priority-item">
                <strong style="color: var(--primary-800);">รอบและวันที่สะดวก (ข้อกำหนดหลัก):</strong>
                ไม่ระบุ = สะดวกทุกรอบ / เลือกระบุวัน = สะดวกเฉพาะรอบเช้า-บ่ายที่เลือกเปิดไว้เท่านั้น
              </div>
              <div class="proctor-priority-item">
                <strong style="color: var(--primary-800);">รูปแบบการคุมสอบ (Option):</strong>
                นำมาพิจารณาประกอบ (เช่น เช้า-บ่ายห้องเดิม, วันละรอบ) หากไม่ขัดแย้งกับข้อกำหนดหลัก
              </div>
            </div>
          ` : ''}
        </div>

        <!-- Main Quota Table -->
        <div class="card" id="proctor-quota-table-card">
          <div class="card-body" style="padding: 0; overflow-x: auto;">
            <table class="data-table pool-quota-table" style="width: 100%; min-width: 1060px; table-layout: fixed; border-collapse: collapse; font-size: 13px;">
              <colgroup>
                <col style="width: 5%;">
                <col style="width: 25%;">
                <col style="width: 14%;">
                <col style="width: 11%;">
                <col style="width: 18%;">
                <col style="width: 18%;">
                <col style="width: 9%;">
              </colgroup>
              <thead>
                <tr style="background: var(--bg-surface-elevated, #f8fafc); border-bottom: 2px solid var(--border-subtle); text-align: left;">
                  <th style="padding: 11px 8px; text-align: center; white-space: nowrap;">ลำดับ</th>
                  <th style="padding: 11px 12px;">ชื่อ-นามสกุล / ตำแหน่ง / สังกัด</th>
                  <th style="padding: 11px 10px; text-align: center; white-space: nowrap;">กลุ่มบุคลากร</th>
                  <th style="padding: 11px 10px; text-align: center; white-space: nowrap;">โควต้ารอบสูงสุด</th>
                  <th style="padding: 11px 10px; text-align: center; white-space: nowrap;">รอบและวันที่สะดวกปฏิบัติหน้าที่</th>
                  <th style="padding: 11px 12px; white-space: nowrap;">รูปแบบการคุมสอบ (Option)</th>
                  <th style="padding: 11px 8px; text-align: center; white-space: nowrap;">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                ${filteredProctors.length === 0 ? `
                  <tr>
                    <td colspan="7" style="text-align: center; padding: 40px; color: var(--text-muted);">
                      ไม่พบข้อมูลผู้คุมสอบที่ตรงกับเงื่อนไขค้นหา
                    </td>
                  </tr>
                ` : filteredProctors.map((p, idx) => {
                  const isCore = p.pool !== 'reserve';
                  return `
                    <tr style="border-bottom: 1px solid var(--border-subtle); transition: background 0.15s ease;">
                      <td class="pool-td-index" data-label="ลำดับ" style="padding: 12px 8px; text-align: center; color: var(--text-muted); font-weight: 600; font-variant-numeric: tabular-nums;">
                        ${idx + 1}
                      </td>
                      <td class="pool-td-name" data-label="บุคลากร" style="padding: 12px 12px;">
                        <div style="font-weight: 700; color: var(--text-main); font-size: 13.5px; line-height: 1.3;">
                          ${p.academicTitle ? p.academicTitle + ' ' : ''}${p.firstName} ${p.lastName}
                        </div>
                        <div style="font-size: 12px; color: var(--text-muted); margin-top: 3px; line-height: 1.35;">
                          <span class="role-tag ${p.proctorType === 'faculty' ? 'teacher' : 'proctor'}" style="font-size: 10px; padding: 1px 6px;">
                            ${p.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่'}
                          </span>
                          • ${p.department}${p.subDepartment ? ' (' + p.subDepartment + ')' : ''}
                        </div>
                        <div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">
                          โทร: ${p.phone || '-'} | อีเมล: ${this.maskPDPA ? '•••••••@••••••' : (p.email || '-')}
                        </div>
                        ${(() => {
                          const assignedNow = (appState.assignments || []).filter(a => a.proctorId === p.id).length;
                          const quotaLimit = Number(p.projectQuota ?? 6);
                          const isOver = assignedNow > quotaLimit;
                          return `
                            <div style="font-size: 11px; margin-top: 3px; font-weight: 600; color: ${isOver ? '#DC2626' : 'var(--brand-purple, #3B1F54)'};">
                              เวรปัจจุบัน: ${assignedNow} / ${quotaLimit} รอบ
                            </div>
                          `;
                        })()}
                      </td>
                      <td class="pool-td-field" data-label="กลุ่มบุคลากร" style="padding: 12px 10px; text-align: center;">
                        <select class="form-select select-proctor-pool ${isCore ? 'is-core' : 'is-reserve'}" data-proctor-id="${p.id}" title="เลือกกลุ่มบุคลากร (กลุ่มหลัก / กลุ่มสำรอง)">
                          <option value="core" ${isCore ? 'selected' : ''}>กลุ่มหลัก (Core)</option>
                          <option value="reserve" ${!isCore ? 'selected' : ''}>กลุ่มสำรอง (Reserve)</option>
                        </select>
                      </td>
                      <td class="pool-td-field" data-label="โควต้ารอบสูงสุด" style="padding: 12px 10px; text-align: center;">
                        <select class="form-select select-proctor-quota" data-proctor-id="${p.id}" style="font-weight: 600; text-align: center; padding: 4px 8px; height: 32px; font-size: 12.5px; width: 100%; max-width: 124px; margin: 0 auto; border-radius: 7px; border: 1px solid var(--border); background-color: var(--bg-surface);">
                          <option value="1" ${p.projectQuota === 1 ? 'selected' : ''}>1 รอบ</option>
                          <option value="2" ${p.projectQuota === 2 ? 'selected' : ''}>2 รอบ</option>
                          <option value="3" ${p.projectQuota === 3 ? 'selected' : ''}>3 รอบ</option>
                          <option value="4" ${p.projectQuota === 4 ? 'selected' : ''}>4 รอบ</option>
                          <option value="5" ${p.projectQuota === 5 ? 'selected' : ''}>5 รอบ</option>
                          <option value="6" ${p.projectQuota >= 6 ? 'selected' : ''}>6 รอบ (สูงสุด)</option>
                          <option value="0" ${p.projectQuota === 0 ? 'selected' : ''}>0 รอบ (งดจัด)</option>
                        </select>
                      </td>
                      <td class="pool-td-avail" data-label="รอบและวันที่สะดวก" style="padding: 12px 10px; text-align: center;">
                        <div class="avail-schedule-matrix">
                          ${examDates.map(([dateStr, dSessions]) => {
                            const thaiDateShort = formatThaiDate(dateStr).replace('2569', '69');
                            const mSession = dSessions.find(s => s.name?.includes('เช้า') || s.startTime?.includes('08:') || s.id === 'S01' || s.id === 'S03' || s.id === 'S05');
                            const aSession = dSessions.find(s => s.name?.includes('บ่าย') || s.startTime?.includes('12:') || s.startTime?.includes('13:') || s.id === 'S02' || s.id === 'S04' || s.id === 'S06');

                            const mUnavail = mSession ? (appState.unavailabilities || []).some(u => u.proctorId === p.id && u.sessionId === mSession.id) : false;
                            const aUnavail = aSession ? (appState.unavailabilities || []).some(u => u.proctorId === p.id && u.sessionId === aSession.id) : false;

                            return `
                              <div class="avail-day-row">
                                <span class="avail-day-label">${thaiDateShort}</span>
                                <div class="avail-pill-pair">
                                  ${mSession ? `
                                    <button type="button" class="btn-session-chip ${!mUnavail ? 'chip-active-morning' : 'chip-inactive'}" data-action="toggle-session-avail" data-proctor-id="${p.id}" data-session-id="${mSession.id}" title="${!mUnavail ? 'รอบเช้า: สะดวก (คลิกเพื่อแจ้งไม่สะดวก)' : 'รอบเช้า: ไม่สะดวก (คลิกเพื่อเปิดรับงาน)'}">
                                      เช้า
                                    </button>
                                  ` : ''}
                                  ${aSession ? `
                                    <button type="button" class="btn-session-chip ${!aUnavail ? 'chip-active-afternoon' : 'chip-inactive'}" data-action="toggle-session-avail" data-proctor-id="${p.id}" data-session-id="${aSession.id}" title="${!aUnavail ? 'รอบบ่าย: สะดวก (คลิกเพื่อแจ้งไม่สะดวก)' : 'รอบบ่าย: ไม่สะดวก (คลิกเพื่อเปิดรับงาน)'}">
                                      บ่าย
                                    </button>
                                  ` : ''}
                                </div>
                              </div>
                            `;
                          }).join('')}
                        </div>
                      </td>
                      <td class="pool-td-field" data-label="รูปแบบการคุมสอบ" style="padding: 12px 12px;">
                        <select class="form-select select-proctor-pattern" data-proctor-id="${p.id}" style="font-size: 12.5px; height: 32px; padding: 4px 8px; width: 100%; border-radius: 7px;">
                          <option value="" ${(!p.sessionPattern || p.sessionPattern === '' || p.sessionPattern === 'UNSPECIFIED') ? 'selected' : ''}>- แบบไม่ระบุ</option>
                          <option value="FULL_DAY_PAIRED" ${p.sessionPattern === 'FULL_DAY_PAIRED' ? 'selected' : ''}>เช้า-บ่ายห้องเดิม</option>
                          <option value="SINGLE_PER_DAY" ${p.sessionPattern === 'SINGLE_PER_DAY' ? 'selected' : ''}>ขอคุมวันละรอบ</option>
                          <option value="ANY" ${p.sessionPattern === 'ANY' ? 'selected' : ''}>สลับคุมรอบใดก็ได้</option>
                          <option value="EVERY_SESSION" ${p.sessionPattern === 'EVERY_SESSION' ? 'selected' : ''}>คุมทุกรอบตลอดโครงการ</option>
                        </select>
                      </td>
                      <td class="pool-td-actions" data-label="จัดการ" style="padding: 12px 8px; text-align: center; white-space: nowrap;">
                        <div style="display: inline-flex; gap: 5px; justify-content: center; align-items: center;">
                          <button class="btn btn-secondary btn-sm" data-action="edit-master" data-type="proctors" data-id="${p.id}" title="แก้ไขข้อมูลผู้คุมท่านนี้" style="padding: 5px 8px; height: 30px; font-size: 12px; display: inline-flex; align-items: center; gap: 4px; font-weight: 600; white-space: nowrap;">
                            ${icon('edit', 13)} แก้ไข
                          </button>
                          <button class="btn btn-sm" data-action="delete-proctor" data-proctor-id="${p.id}" title="ลบผู้คุมสอบ" style="background: var(--bg-surface); border: 1px solid var(--border-subtle); color: #b91c1c; height: 30px; width: 30px; padding: 0; display: inline-flex; align-items: center; justify-content: center; border-radius: var(--radius-sm); cursor: pointer;">
                            ${icon('trash', 13)}
                          </button>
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

  // --- มุมมองที่ 2: ข้อมูลผู้คุมสอบ (หน้าเดิมตาม Image 2) ---
  renderProctorInfoView() {
    this.masterDataSubTab = 'proctors';
    return `
      <div style="display: flex; flex-direction: column; gap: 14px;">
        <!-- แถบเครื่องมือจัดการผู้คุมสอบ (เดิม) -->
        <div class="master-header-controls">
          <div class="master-subtabs-row">
            <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">
              <div style="display: flex; align-items: center; gap: 8px;">
                <span style="display: inline-flex; color: var(--primary-700);">${icon('users', 20)}</span>
                <div>
                  <h3 style="margin: 0; font-size: 16px; font-weight: 700; color: var(--text-main);">จัดการข้อมูลผู้คุมสอบ (${appState.proctors.length} ท่าน)</h3>
                  <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
                    อาจารย์ ${appState.proctors.filter(p => p.proctorType === 'faculty').length} ท่าน • เจ้าหน้าที่ ${appState.proctors.filter(p => p.proctorType !== 'faculty').length} ท่าน
                  </div>
                </div>
              </div>
            </div>
            <div class="master-action-buttons">
              <button class="btn btn-primary btn-sm" id="btn-add-master-item" style="font-weight: 700; box-shadow: 0 2px 8px rgba(124,58,237,0.25);">
                เพิ่มผู้คุมสอบ
              </button>
              <div class="custom-dropdown" id="dropdown-master-csv">
                <button class="btn btn-secondary btn-sm custom-dropdown-trigger" type="button" aria-haspopup="true" aria-expanded="false" title="จัดการไฟล์ CSV">
                  <span>นำเข้า/ส่งออก CSV</span>
                  <span style="display:inline-flex; align-items:center; margin-left: 2px;">${icon('chevron-down', 10)}</span>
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
                </div>
              </div>
            </div>
          </div>

          <!-- เครื่องมือทดสอบระบบ & Presets -->
          <div class="test-tools-collapsible ${this.isTestToolsOpen ? 'is-open' : ''}" id="test-tools-accordion">
            <button class="test-tools-header" type="button" id="btn-toggle-test-tools" aria-expanded="${this.isTestToolsOpen ? 'true' : 'false'}">
              <div style="display: flex; align-items: center; gap: 8px;">
                <span class="badge badge-warning" style="font-size: 10px; padding: 2px 6px;">ทดสอบระบบ</span>
                <span style="font-size: 13px; font-weight: 600; color: var(--text-main);">เครื่องมือทดสอบระบบ & ชุดข้อมูลจำลอง</span>
              </div>
              <span class="accordion-arrow" style="font-size: 12px; color: var(--text-muted); font-weight: 600;">
                ${this.isTestToolsOpen ? `${icon('chevron-up', 12)} ซ่อน` : `${icon('chevron-down', 12)} เปิดดู`}
              </span>
            </button>
            <div class="test-tools-body" style="${this.isTestToolsOpen ? 'display: block;' : 'display: none;'}">
              <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; padding: 10px 14px; background: rgba(245, 158, 11, 0.05); border: 1px dashed rgba(245, 158, 11, 0.35); border-radius: var(--radius-md);">
                <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                  <span style="font-size: 12px; font-weight: 600; color: #92400e;">สุ่มเพิ่มบุคลากร:</span>
                  <button class="btn btn-secondary btn-sm" id="btn-add-random-20-master" title="สุ่มเพิ่มอาจารย์และบุคลากรอีก 20 ท่าน" style="background: var(--bg-surface); font-size: 12px;">
                    สุ่มเพิ่ม 20 คน
                  </button>
                </div>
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
        </div>

        <!-- ตารางข้อมูลผู้คุมสอบ (เดิม 100%) -->
        <div class="card">
          <div class="card-body" style="padding: 0;">
            <div class="table-wrapper" style="border: none;">
              ${this.renderMasterDataTable()}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // --- มุมมองที่ 3: สรุปคุมสอบรายบุคคล ---
  renderProctorSummaryView() {
    const sessionMap = new Map(appState.sessions.map(s => [s.id, s]));
    const roomMap = new Map(appState.rooms.map(r => [r.id, r]));
    const proctors = appState.proctors || [];
    const assignments = appState.assignments || [];

    const assignedProctorIds = new Set(assignments.map(a => a.proctorId));
    const assignedCount = assignedProctorIds.size;
    const avgWorkload = proctors.length > 0 ? (assignments.length / proctors.length).toFixed(1) : 0;

    return `
      <div style="display: flex; flex-direction: column; gap: 14px;">
        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;">
          <div>
            <h2 style="margin: 0; font-size: 20px; font-weight: 800; color: var(--text-main);">
              สรุปตารางคุมสอบรายบุคคล และภาระงาน (Workload Summary)
            </h2>
            <p style="margin: 3px 0 0; font-size: 13px; color: var(--text-muted);">
              ตรวจสอบการกระจายงาน รายการรอบสอบที่ได้รับมอบหมาย และชั่วโมงปฏิบัติงานของกรรมการแต่ละท่าน
            </p>
          </div>
          <div style="display: flex; gap: 8px;">
            <button class="btn btn-secondary btn-sm" id="btn-export-workload-csv" data-action="export-csv-proctors" style="font-size: 12.5px;">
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

        <!-- รายการตารางรายบุคคล -->
        <div class="card">
          <div class="card-body" style="padding: 0; overflow-x: auto;">
            <table class="data-table" style="width: 100%; border-collapse: collapse; font-size: 13px;">
              <thead>
                <tr style="background: var(--bg-surface-elevated, #f8fafc); border-bottom: 2px solid var(--border-subtle); text-align: left;">
                  <th style="padding: 10px 14px; width: 50px; text-align: center;">ลำดับ</th>
                  <th style="padding: 10px 14px; min-width: 200px;">ผู้คุมสอบ (ชื่อ-สกุล)</th>
                  <th style="padding: 10px 14px; width: 130px;">ประเภท/สังกัด</th>
                  <th style="padding: 10px 14px; min-width: 280px;">รอบการสอบที่ได้รับมอบหมาย</th>
                  <th style="padding: 10px 14px; width: 110px; text-align: center;">ชั่วโมงรวม</th>
                  <th style="padding: 10px 14px; width: 160px;">ภาระงานเทียบโควต้า</th>
                </tr>
              </thead>
              <tbody>
                ${proctors.map((p, idx) => {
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

  // --- มุมมองที่ 4: คำขอเปลี่ยนตัว ---
  renderProctorSwapsView() {
    const pendingSwaps = appState.pendingSwaps || [];
    const swapDocIssued = Boolean(appState.swapDocIssued);
    const sessionMap = new Map(appState.sessions.map(s => [s.id, s]));
    const roomMap = new Map(appState.rooms.map(r => [r.id, r]));
    const proctorMap = new Map(appState.proctors.map(p => [p.id, p]));

    return `
      <div style="display: flex; flex-direction: column; gap: 14px;">
        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;">
          <div>
            <h2 style="margin: 0; font-size: 20px; font-weight: 800; color: var(--text-main);">
              ⇄ คำขอสลับตัว / เปลี่ยนตัวผู้คุมสอบ (Swap Requests)
            </h2>
            <p style="margin: 3px 0 0; font-size: 13px; color: var(--text-muted);">
              จัดการคำขอสลับเวรคุมสอบ แจ้งลากะทันหัน พร้อมเสนอตัวแทนและออกใบเซ็นสลับราชการ
            </p>
          </div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            <button class="btn btn-primary btn-sm" id="btn-open-sudden-leave-swaps" style="font-weight: 700; box-shadow: 0 2px 8px rgba(59,31,84,0.2);">
              แจ้งขอสลับตัว / เปลี่ยนตัว
            </button>
            <button class="btn btn-secondary btn-sm" id="btn-open-swap-memo-swaps" style="font-weight: 600;">
              ดู/พิมพ์ใบเซ็นสลับราชการ
            </button>
          </div>
        </div>

        ${pendingSwaps.length === 0 ? `
          <div class="card" style="text-align: center; padding: 48px 20px; border-top: 4px solid var(--primary-600);">
            <div style="font-size: 40px; margin-bottom: 10px;"></div>
            <h3 style="margin: 0 0 6px; font-size: 17px; font-weight: 700; color: var(--text-main);">ไม่มีคำขอสลับตัวค้างอยู่ในระบบ</h3>
            <p style="margin: 0; font-size: 13.5px; color: var(--text-muted);">กรรมการทุกท่านมีตารางปฏิบัติหน้าที่ครบถ้วนและพร้อมคุมสอบตามกำหนดการ</p>
            <div style="margin-top: 16px;">
              <button class="btn btn-primary btn-sm" id="btn-create-first-swap">
                ยื่นคำขอสลับตัว / เปลี่ยนตัว
              </button>
            </div>
          </div>
        ` : `
          <div class="card" style="border-top: 4px solid #f59e0b;">
            <div class="card-header" style="display: flex; justify-content: space-between; align-items: center;">
              <div>
                <strong style="color: #b45309; font-size: 14.5px;">รายการคำขอที่รอจัดการ (${pendingSwaps.length} รายการ)</strong>
                <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
                  ${swapDocIssued ? ' ออกใบเซ็นสลับส่งตรวจเรียบร้อยแล้ว' : 'ต้องออกใบเซ็นสลับราชการก่อนยืนยันตาราง'}
                </div>
              </div>
              <button class="btn btn-accent btn-sm" id="btn-issue-swap-doc-swaps">
                ${swapDocIssued ? 'ดูใบเซ็นสลับ' : 'ออกใบเซ็นสลับส่งตรวจ'}
              </button>
            </div>
            <div class="card-body" style="padding: 0; overflow-x: auto;">
              <table class="data-table" style="width: 100%; border-collapse: collapse; font-size: 13px;">
                <thead>
                  <tr style="background: var(--bg-surface-elevated, #f8fafc); border-bottom: 2px solid var(--border-subtle); text-align: left;">
                    <th style="padding: 10px 14px; width: 50px; text-align: center;">#</th>
                    <th style="padding: 10px 14px; min-width: 180px;">ผู้คุมเดิม</th>
                    <th style="padding: 10px 14px; min-width: 180px;">ผู้คุมแทน</th>
                    <th style="padding: 10px 14px; min-width: 200px;">รอบสอบ & ห้องสอบ</th>
                    <th style="padding: 10px 14px; min-width: 180px;">เหตุผลการขอเปลี่ยนตัว</th>
                    <th style="padding: 10px 14px; width: 110px; text-align: center;">สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  ${pendingSwaps.map((sw, idx) => {
                    const orig = proctorMap.get(sw.originalProctorId);
                    const sub = proctorMap.get(sw.newProctorId);
                    const s = sessionMap.get(sw.sessionId);
                    const r = roomMap.get(sw.roomId);
                    const origName = orig ? `${orig.academicTitle ? orig.academicTitle + ' ' : ''}${orig.firstName} ${orig.lastName}` : sw.originalProctorId;
                    const subName = sub ? `${sub.academicTitle ? sub.academicTitle + ' ' : ''}${sub.firstName} ${sub.lastName}` : sw.newProctorId;

                    return `
                      <tr style="border-bottom: 1px solid var(--border-subtle);">
                        <td style="padding: 12px 14px; text-align: center; color: var(--text-muted); font-weight: 600;">${idx + 1}</td>
                        <td style="padding: 12px 14px;">
                          <div style="font-weight: 700; color: #b91c1c;">${origName}</div>
                          <div style="font-size: 11px; color: var(--text-muted);">${orig?.department || '-'}</div>
                        </td>
                        <td style="padding: 12px 14px;">
                          <div style="font-weight: 700; color: #15803d;">${subName}</div>
                          <div style="font-size: 11px; color: var(--text-muted);">${sub?.department || '-'}</div>
                        </td>
                        <td style="padding: 12px 14px;">
                          <strong>${s ? formatThaiDate(s.date) : ''}</strong>
                          <div style="font-size: 11.5px; color: var(--text-muted);">${s?.name || sw.sessionId} • ${r?.name || 'ห้องสอบ'}</div>
                        </td>
                        <td style="padding: 12px 14px; color: var(--text-main); font-size: 12.5px;">
                          ${sw.reason || 'ติดภารกิจราชการ'}
                        </td>
                        <td style="padding: 12px 14px; text-align: center;">
                          <span class="badge ${swapDocIssued ? 'badge-normal' : 'badge-danger'}" style="font-size: 11px;">
                            ${swapDocIssued ? 'ออกใบแล้ว' : 'รอออกใบ'}
                          </span>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `}
      </div>
    `;
  }

  // --- มุมมองที่ 5: เอกสารและคำสั่งสอบ ---
  renderProctorDocsView() {
    const swapDocHistory = appState.swapDocHistory || [];

    return `
      <div style="display: flex; flex-direction: column; gap: 16px;">
        <div>
          <h2 style="margin: 0; font-size: 20px; font-weight: 800; color: var(--text-main);">
            เอกสารและคำสั่งแต่งตั้งคณะกรรมการกำกับการสอบ
          </h2>
          <p style="margin: 3px 0 0; font-size: 13px; color: var(--text-muted);">
            ออกเอกสารคำสั่งแต่งตั้งทางการของมหาวิทยาลัย และบันทึกข้อความขออนุมัติเปลี่ยนแปลงกรรมการคุมสอบ
          </p>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px;">
          <!-- Card 1: คำสั่งแต่งตั้งทางการ -->
          <div class="card" style="border-top: 4px solid var(--primary-600); display: flex; flex-direction: column; justify-content: space-between;">
            <div class="card-body" style="padding: 20px;">
              <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px;">
                <div style="display: flex; justify-content: center; margin-bottom: 8px; color: var(--primary-600);">${icon('clipboard', 28)}</div>
                <div>
                  <h3 style="margin: 0; font-size: 16px; font-weight: 700; color: var(--text-main);">
                    คำสั่งแต่งตั้งคณะกรรมการกำกับการสอบ
                  </h3>
                  <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
                    มหาวิทยาลัยราชภัฏบุรีรัมย์ • ระบบจัดห้องคุมสอบ กพ. และคุรุสภา
                  </div>
                </div>
              </div>
              <p style="font-size: 13px; color: var(--text-muted); line-height: 1.6; margin: 0 0 16px;">
                เอกสารทางการระบุรายชื่อคณะกรรมการกำกับการสอบ หัวหน้าห้อง ผู้ช่วยคุมสอบ และกรรมการกองอำนวยการ ครบทุกห้องและทุกรอบสอบตามระเบียบ
              </p>
              <div style="display: flex; gap: 8px;">
                <button class="btn btn-primary btn-sm" id="btn-print-appointment-order-doc" style="flex: 1; font-weight: 700;">
                  ${icon('print', 14)} พิมพ์คำสั่งทางการ (PDF)
                </button>
              </div>
            </div>
          </div>

          <!-- Card 2: บันทึกข้อความขอสลับตัว (ใบเซ็นสลับ) -->
          <div class="card" style="border-top: 4px solid var(--accent-500); display: flex; flex-direction: column; justify-content: space-between;">
            <div class="card-body" style="padding: 20px;">
              <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px;">
                <div style="display: flex; justify-content: center; margin-bottom: 8px; color: var(--primary-600);">${icon('file-text', 28)}</div>
                <div>
                  <h3 style="margin: 0; font-size: 16px; font-weight: 700; color: var(--text-main);">
                    บันทึกข้อความขอเปลี่ยนแปลงกรรมการ (ใบเซ็นสลับ)
                  </h3>
                  <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
                    เอกสารราชการเสนอ อธิการบดีมหาวิทยาลัยราชภัฏบุรีรัมย์
                  </div>
                </div>
              </div>
              <p style="font-size: 13px; color: var(--text-muted); line-height: 1.6; margin: 0 0 16px;">
                บันทึกข้อความจากหัวหน้าศูนย์สอบ (ผศ.ดร.ณัฐพล แสนคำ) ขออนุมัติปรับเปลี่ยนกรรมการคุมสอบกรณีลากะทันหันหรือสลับเวร พร้อมเสนอตัวแทน
              </p>
              <div style="display: flex; gap: 8px;">
                <button class="btn btn-accent btn-sm" id="btn-print-swap-memo-doc" style="flex: 1; font-weight: 700;">
                  ${icon('print', 14)} ดู/พิมพ์ใบเซ็นสลับ (PDF)
                </button>
                <button class="btn btn-secondary btn-sm" id="btn-view-swap-history-doc">
                  ประวัติ (${swapDocHistory.length})
                </button>
              </div>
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
