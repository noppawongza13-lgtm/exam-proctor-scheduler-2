/**
 * What-If, Versions, Export/Print, Settings, Audit, Tests & AI Agent Views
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

export function installToolsAndSettingsViews(AppViewClass) {
  const Mixin = class {
  // --- 7.7 หน้าจำลอง What-if (Modern Scenario Cards) ---
  renderWhatIfTab() {
    return `
      <div class="card">
        <div class="card-header" style="background: var(--bg-surface-elevated);">
          <div>
            <div class="card-title">เครื่องมือทดลองจำลองสถานการณ์ (What-if Simulation Engine)</div>
            <div style="font-size: 13px; color: var(--text-muted); margin-top: 3px;">
              ทดลองเปลี่ยนตัวแปรเพื่อประเมินความเสี่ยงและเตรียมแผนสำรอง โดย<strong>ไม่กระทบต่อตารางการสอบจริง</strong>
            </div>
          </div>
        </div>
        <div class="card-body">
          <div class="scenario-cards-grid">
            <!-- Scenario 1: ลดโควต้า -->
            <div class="scenario-card-modern">
              <div class="scenario-card-top">
                <div class="scenario-icon-box" style="background: hsl(268, 90%, 96%); color: var(--primary-600);">${icon('clock', 20)}</div>
                <div class="scenario-card-title">1. ถ้าลดโควต้าลง 1 รอบ/วัน</div>
              </div>
              <div class="scenario-card-desc">
                จำลองว่าหากผู้คุมทุกคนสามารถคุมสอบได้ไม่เกิน 1 รอบต่อวัน จะเกิดคอขวดที่รอบใด และขาดผู้คุมจำนวนเท่าใด
              </div>
              <button class="btn btn-secondary btn-sm" data-action="run-whatif" data-scenario="reduce-quota" style="width: 100%; justify-content: center; font-weight: 600;">
                เริ่มจำลองสถานการณ์นี้
              </button>
            </div>

            <!-- Scenario 2: ผู้คุม 5 คนลาป่วย -->
            <div class="scenario-card-modern">
              <div class="scenario-card-top">
                <div class="scenario-icon-box" style="background: hsl(355, 90%, 96%); color: var(--danger-600);">${icon('alert-triangle', 20)}</div>
                <div class="scenario-card-title">2. ถ้าผู้คุม 5 คนลาป่วยกะทันหัน</div>
              </div>
              <div class="scenario-card-desc">
                สุ่มให้ผู้คุม 5 คนติดภารกิจด่วนในวันสอบ เพื่อทดสอบว่าระบบผู้คุมสำรองและบุคลากรที่เหลือจะรองรับได้สมบูรณ์หรือไม่
              </div>
              <button class="btn btn-secondary btn-sm" data-action="run-whatif" data-scenario="proctors-leave" style="width: 100%; justify-content: center; font-weight: 600;">
                เริ่มจำลองสถานการณ์นี้
              </button>
            </div>

            <!-- Scenario 3: ห้อง R03 ใช้ไม่ได้ -->
            <div class="scenario-card-modern">
              <div class="scenario-card-top">
                <div class="scenario-icon-box" style="background: hsl(210, 95%, 96%); color: #2563eb;">${icon('room', 20)}</div>
                <div class="scenario-card-title">3. ถ้าห้องสอบ R03 แอร์เสีย</div>
              </div>
              <div class="scenario-card-desc">
                ปิดการใช้งานห้องปฏิบัติการ CBT R03 แล้วเกลี่ยผู้เข้าสอบ 35 คนไปยังห้องอื่นเพื่อดูความจุห้องที่เหลือ
              </div>
              <button class="btn btn-secondary btn-sm" data-action="run-whatif" data-scenario="room-broken" style="width: 100%; justify-content: center; font-weight: 600;">
                เริ่มจำลองสถานการณ์นี้
              </button>
            </div>
          </div>

          ${this.whatIfScenario ? `
            <div style="margin-top: 24px; padding: 20px; background: var(--bg-surface-elevated); border-radius: var(--radius-lg); border: 1px solid var(--border-subtle); border-left: 5px solid ${this.whatIfScenario.success ? 'var(--success-500)' : 'var(--danger-500)'};">
              <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                <h4 style="font-size: 16px; margin: 0; color: var(--text-main);">
                  ผลการจำลอง: ${this.whatIfScenario.title}
                </h4>
                <span class="badge ${this.whatIfScenario.success ? 'badge-normal' : 'badge-danger'}" style="font-size: 12px;">
                  ${this.whatIfScenario.success ? 'ผ่านเกณฑ์สมบูรณ์' : 'พบข้อขัดข้อง'}
                </span>
              </div>
              <p style="font-size: 14px; line-height: 1.6; margin-bottom: 12px; color: var(--text-main);">
                ${this.whatIfScenario.description}
              </p>
              <div style="font-size: 13px; font-weight: 600; color: ${this.whatIfScenario.success ? 'var(--success-600)' : 'var(--danger-600)'};">
                ${this.whatIfScenario.success 
                  ? ' ข้อเสนอแนะ: ระบบและกำลังพลสำรองมีความยืดหยุ่นเพียงพอ สามารถรับมือสถานการณ์นี้ได้โดยไม่ต้องเพิ่มบุคลากรภายนอก' 
                  : ' ข้อเสนอแนะ: แนะนำให้สำรองรายชื่อผู้ช่วยคุมสอบเพิ่มเติมอย่างน้อย 8 คน หรือคงโควต้า 2 รอบ/วันตามเดิม'}
              </div>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  // --- 7.8 & 7.9 หน้าเวอร์ชันและเปรียบเทียบ (Version Timeline) ---
  renderVersionsTab() {
    return `
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 20px;">
        <!-- รายการเวอร์ชัน (Timeline View) -->
        <div class="card">
          <div class="card-header" style="background: var(--bg-surface-elevated);">
            <div style="display: flex; align-items: center; gap: 8px;">
              
              <div class="card-title">ไทม์ไลน์ Snapshot (${appState.versions.length} เวอร์ชัน)</div>
            </div>
            <button class="btn btn-primary btn-sm" id="btn-save-version">บันทึก Snapshot</button>
          </div>
          <div class="card-body" style="padding: 20px;">
            ${appState.versions.length === 0 ? `
              <div style="padding: 30px 20px; text-align: center; color: var(--text-muted); border: 2px dashed var(--border-subtle); border-radius: var(--radius-md);">
                ยังไม่มีการบันทึก Snapshot ไว้<br>
                <small style="font-size: 12px; color: var(--text-muted);">กดปุ่ม "บันทึก Snapshot" ด้านบน เพื่อเก็บประวัติตารางปัจจุบันไว้เปรียบเทียบหรือย้อนคืนได้ตลอดเวลา</small>
              </div>
            ` : `
              <div class="timeline-flow">
                ${appState.versions.map((v, idx) => `
                  <div class="timeline-item">
                    <div class="timeline-dot" style="${idx === 0 ? 'background: var(--success-500); box-shadow: 0 0 0 2px var(--success-50);' : ''}"></div>
                    <div class="timeline-header">
                      <strong class="timeline-title">เวอร์ชันที่ ${v.versionNumber} ${idx === 0 ? '<span class="badge badge-normal" style="font-size: 10px;">ล่าสุด</span>' : ''}</strong>
                      <span class="timeline-time">${formatThaiDate(v.createdAt)} ${formatThaiTime(v.createdAt)}</span>
                    </div>
                    <div class="timeline-desc">${v.note || 'ไม่มีบันทึกช่วยจำ'}</div>
                    <div style="display: flex; gap: 6px;">
                      <button class="btn btn-secondary btn-sm" data-action="restore-version" data-version-id="${v.id}" style="font-size: 12px; padding: 3px 10px;">
                        ↺ ย้อนกลับไปใช้เวอร์ชันนี้
                      </button>
                    </div>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
        </div>

        <!-- กล่องเปรียบเทียบ Diff -->
        <div class="card">
          <div class="card-header" style="background: var(--bg-surface-elevated);">
            <div style="display: flex; align-items: center; gap: 8px;">
              
              <div class="card-title">เปรียบเทียบความแตกต่าง (Version Diff)</div>
            </div>
          </div>
          <div class="card-body">
            <p style="font-size: 13px; color: var(--text-muted); margin-bottom: 16px; line-height: 1.5;">
              เปรียบเทียบตารางปัจจุบันกับ Snapshot ในอดีต เพื่อตรวจสอบว่ามีผู้คุมคนใดถูกโยกย้ายหรือสลับห้องสอบไปบ้าง
            </p>
            ${appState.versions.length > 0 ? `
              <div style="display: flex; flex-direction: column; gap: 10px;">
                <button class="btn btn-secondary btn-sm" data-action="compare-diff" data-v1="${appState.versions[0].id}" data-v2="current" style="justify-content: center; padding: 10px;">
                  เปรียบเทียบตารางปัจจุบันกับเวอร์ชันที่ ${appState.versions[0].versionNumber}
                </button>
              </div>
            ` : '<div style="font-size: 13px; color: var(--text-muted); text-align: center; padding: 20px;">ต้องบันทึกอย่างน้อย 1 Snapshot เพื่อเริ่มเปรียบเทียบ Diff</div>'}
          </div>
        </div>
      </div>
    `;
  }

  // --- 7.10 ศูนย์รวมเอกสารพิมพ์และส่งออก (Export & Printing Center) ---
  renderExportPrintTab() {
    if (this.exportPreviewMode === 'examinee-reg' || this.exportPreviewMode === 'examinee-room') {
      return renderExamineeOfficialSheetsPreview({
        mode: this.exportPreviewMode,
        appState,
        sessionId: this.exportPreviewSessionId,
        roomCode: this.exportPreviewRoomCode || '17108',
        maskPDPA: Boolean(this.exportPreviewMaskPDPA)
      });
    }

    const activeCat = this.exportHubCategory || 'all';
    const proctorCount = (appState.proctors || []).length;
    const examineeCount = (appState.examinees || []).length;
    const roomCount = (appState.rooms || []).length;

    const categories = [
      { id: 'all', label: 'ทั้งหมดทุกหมวด', count: 12, iconName: 'grid' },
      { id: 'proctor', label: '1. เอกสารผู้คุมสอบ', count: 3, iconName: 'clipboard' },
      { id: 'examinee', label: '2. เอกสารผู้เข้าสอบ', count: 3, iconName: 'users' },
      { id: 'room', label: '3. ป้ายห้อง & ผังที่นั่ง', count: 3, iconName: 'building' },
      { id: 'digital', label: '4. ไฟล์ Excel / CSV', count: 3, iconName: 'download' }
    ];

    const showSection = (catId) => activeCat === 'all' || activeCat === catId;

    const renderDocRow = ({ title, tag, desc, actionHtml, isLast = false }) => `
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px 14px; padding: 13px 18px; ${isLast ? '' : 'border-bottom: 1px solid var(--border-subtle);'}">
        <div style="flex: 1 1 220px; min-width: 0;">
          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 3px;">
            <strong style="font-size: 13.5px; color: var(--text-main);">${title}</strong>
            ${tag ? `<span style="font-size: 11px; font-weight: 600; padding: 1px 7px; border-radius: 999px; background: #F1F5F9; color: #475569; border: 1px solid #E2E8F0; white-space: nowrap;">${tag}</span>` : ''}
          </div>
          <div style="font-size: 12px; color: var(--text-muted); line-height: 1.45;">
            ${desc}
          </div>
        </div>
        <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
          ${actionHtml}
        </div>
      </div>
    `;

    return `
      <div class="export-print-hub" style="display: flex; flex-direction: column; gap: 18px; width: 100%; max-width: 100%;">
        <!-- Header Banner -->
        <div class="card" style="background: var(--bg-surface); border: 1px solid var(--border-subtle); border-top: 3px solid var(--brand-purple, #3B1F54); border-radius: 6px; padding: 18px 22px;">
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px;">
            <div>
              <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 4px; flex-wrap: wrap;">
                <span style="display: inline-flex; color: var(--brand-purple, #3B1F54);">${icon('print', 20)}</span>
                <h2 style="font-size: 19px; font-weight: 700; color: var(--text-main); margin: 0;">
                  ศูนย์ส่งออกและพิมพ์เอกสารทางการ
                </h2>
                <span class="badge badge-normal" style="font-size: 11.5px; font-weight: 600;">แยก 4 หมวดหมู่ตามการใช้งาน</span>
              </div>
              <p style="font-size: 13px; color: var(--text-muted); margin: 0;">
                ฐานข้อมูลปัจจุบัน: ผู้คุมสอบ <strong>${proctorCount}</strong> คน • ผู้เข้าสอบ <strong>${examineeCount}</strong> คน • ห้องสอบ <strong>${roomCount}</strong> ห้อง (อาคาร 17)
              </p>
            </div>
            <div class="export-hero-actions" style="display: flex; gap: 8px; flex-wrap: wrap;">
              <button class="btn btn-primary btn-sm" id="btn-hub-print-appointment-order-top" style="font-weight: 700; padding: 7px 14px; display: inline-flex; align-items: center; gap: 6px; border-radius: 6px;">
                ${icon('print', 14)} พิมพ์คำสั่งแต่งตั้ง (ก.พ.)
              </button>
              <button class="btn btn-secondary btn-sm" id="btn-hub-export-excel-top" style="font-weight: 600; padding: 7px 14px; display: inline-flex; align-items: center; gap: 6px; border-radius: 6px;">
                ${icon('download', 14)} ดาวน์โหลด Excel
              </button>
            </div>
          </div>

          <!-- Category Filter Tabs -->
          <div class="export-cat-grid" style="display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--border-subtle);" role="tablist" aria-label="หมวดหมู่เอกสารส่งออก">
            ${categories.map(cat => {
              const isAct = activeCat === cat.id;
              return `
                <button type="button" class="export-cat-pill" data-export-cat="${cat.id}" role="tab" aria-selected="${isAct}"
                  style="display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 6px; font-size: 12.5px; font-weight: ${isAct ? '700' : '600'}; cursor: pointer; border: 1px solid ${isAct ? '#3B1F54' : '#CBD5E1'}; background: ${isAct ? '#3B1F54' : '#F8FAFC'}; color: ${isAct ? '#FFFFFF' : '#334155'};">
                  <span class="export-cat-label" style="display: inline-flex; align-items: center; gap: 6px; min-width: 0;">
                    ${icon(cat.iconName, 14)}
                    <span>${cat.label}</span>
                  </span>
                  <span class="export-cat-count" style="font-size: 11px; padding: 0 6px; border-radius: 999px; background: ${isAct ? 'rgba(255,255,255,0.2)' : '#E2E8F0'}; color: ${isAct ? '#FFFFFF' : '#334155'};">${cat.count}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <!-- กริดหมวดหมู่แบบ 2x2 สมส่วนเท่ากัน -->
        <div class="${activeCat === 'all' ? 'export-hub-grid-2col' : 'export-hub-grid-single'}">

          <!-- กล่อง 1: เอกสารสำหรับกรรมการคุมสอบ -->
          ${showSection('proctor') ? `
            <section class="card" style="border: 1px solid var(--border-subtle); border-top: 3px solid #3B1F54; border-radius: 6px; background: var(--bg-surface); display: flex; flex-direction: column; height: 100%; overflow: hidden;">
              <div class="card-header" style="background: #FAF5FF; padding: 13px 18px; border-bottom: 1px solid #E9D5FF; display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                <div style="display: flex; align-items: center; gap: 10px; min-width: 0;">
                  <span style="display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 6px; background: #3B1F54; color: #FFFFFF; flex-shrink: 0;">${icon('clipboard', 15)}</span>
                  <div style="min-width: 0;">
                    <div style="font-size: 14.5px; font-weight: 700; color: #3B1F54;">1. เอกสารสำหรับกรรมการคุมสอบ</div>
                    <div style="font-size: 11.5px; color: #6B21A8;">คำสั่งแต่งตั้ง ใบเซ็นปฏิบัติงาน และสลับเวร</div>
                  </div>
                </div>
                <span class="badge" style="background: #F3E8FF; color: #3B1F54; border: 1px solid #D8B4FE; font-weight: 700; white-space: nowrap;">3 เอกสาร</span>
              </div>
              <div style="display: flex; flex-direction: column; flex: 1; justify-content: flex-start;">
                ${renderDocRow({
                  title: 'คำสั่งแต่งตั้งคณะกรรมการกำกับการสอบ (ฉบับตราครุฑ)',
                  tag: 'ก่อนวันสอบ',
                  desc: 'คำสั่ง มรภ.บุรีรัมย์ ตราครุฑทางการ พร้อมตารางมอบหมายกรรมการรายห้องและรอบสอบ',
                  actionHtml: `<button class="btn btn-secondary btn-sm" id="btn-hub-print-appointment-order" style="white-space: nowrap; font-weight: 600; padding: 6px 12px; border-radius: 6px;">${icon('print', 14)} พิมพ์คำสั่ง (PDF)</button>`
                })}
                ${renderDocRow({
                  title: 'ใบลงนามปฏิบัติหน้าที่ผู้คุมสอบ (Sign-off Sheet)',
                  tag: 'วันสอบ',
                  desc: 'แบบฟอร์มลงลายมือชื่อปฏิบัติหน้าที่รายห้องและรายรอบ พร้อมสรุปยอดภาระงาน',
                  actionHtml: `<button class="btn btn-secondary btn-sm" id="btn-hub-print-signoff" style="white-space: nowrap; font-weight: 600; padding: 6px 12px; border-radius: 6px;">${icon('print', 14)} พิมพ์ใบลงนาม (PDF)</button>`
                })}
                ${renderDocRow({
                  title: 'บันทึกข้อความขอเปลี่ยนตัว / สลับหน้าที่ (Swap Memo)',
                  tag: 'สลับเวร',
                  desc: 'บันทึกข้อความขออนุมัติเปลี่ยนตัวกรรมการคุมสอบ พร้อมส่วนลงนามผู้อนุมัติ',
                  isLast: true,
                  actionHtml: `<button class="btn btn-secondary btn-sm" id="btn-hub-print-swap-memo" style="white-space: nowrap; font-weight: 600; padding: 6px 12px; border-radius: 6px;">${icon('print', 14)} พิมพ์ใบสลับหน้าที่ (PDF)</button>`
                })}
              </div>
            </section>
          ` : ''}

          <!-- กล่อง 2: เอกสารสำหรับผู้เข้าสอบและจุดลงทะเบียน -->
          ${showSection('examinee') ? `
            <section class="card" style="border: 1px solid var(--border-subtle); border-top: 3px solid #D97706; border-radius: 6px; background: var(--bg-surface); display: flex; flex-direction: column; height: 100%; overflow: hidden;">
              <div class="card-header" style="background: #FFFBEB; padding: 13px 18px; border-bottom: 1px solid #FDE68A; display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                <div style="display: flex; align-items: center; gap: 10px; min-width: 0;">
                  <span style="display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 6px; background: #D97706; color: #FFFFFF; flex-shrink: 0;">${icon('users', 15)}</span>
                  <div style="min-width: 0;">
                    <div style="font-size: 14.5px; font-weight: 700; color: #92400E;">2. เอกสารสำหรับผู้เข้าสอบ</div>
                    <div style="font-size: 11.5px; color: #B45309;">ใบรับบัตรหน้าอาคาร ใบเซ็นชื่อเข้าสอบในห้อง และบัตรติดโต๊ะ</div>
                  </div>
                </div>
                <span class="badge" style="background: #FEF3C7; color: #92400E; border: 1px solid #FCD34D; font-weight: 700; white-space: nowrap;">3 เอกสาร</span>
              </div>
              <div style="display: flex; flex-direction: column; flex: 1; justify-content: flex-start;">
                ${renderDocRow({
                  title: 'ใบรายชื่อลงทะเบียนรับบัตรที่นั่งสอบ (โต๊ะที่ 1–10)',
                  tag: 'จุดลงทะเบียน',
                  desc: 'ใบลงชื่อรับบัตรประจำโต๊ะหน้าอาคาร แยกตามโต๊ะและห้องสอบ อาคาร 17 (เปิดหน้าใหม่)',
                  actionHtml: `<button class="btn btn-secondary btn-sm" id="btn-hub-preview-examinee-reg" style="white-space: nowrap; font-weight: 600; padding: 6px 12px; border-radius: 6px;">${icon('print', 14)} พิมพ์ลงทะเบียน (PDF)</button>`
                })}
                ${renderDocRow({
                  title: 'ใบเซ็นชื่อผู้มีสิทธิเข้ารับการทดสอบ (Attendance Sign-in)',
                  tag: 'ในห้องสอบ',
                  desc: 'ดึงกรรมการคุมสอบประจำห้อง 2–3 คนลงหัว/ท้ายกระดาษอัตโนมัติ (เปิดหน้าใหม่)',
                  actionHtml: `<button class="btn btn-secondary btn-sm" id="btn-hub-print-examinees" style="white-space: nowrap; font-weight: 600; padding: 6px 12px; border-radius: 6px;">${icon('print', 14)} พิมพ์ใบเซ็นชื่อ (PDF)</button>`
                })}
                <div style="padding: 13px 18px; display: flex; flex-direction: column; gap: 9px;">
                  <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px 14px;">
                    <div style="flex: 1 1 200px; min-width: 0;">
                      <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 3px;">
                        <strong style="font-size: 13.5px; color: var(--text-main);">บัตรประจำตัวที่นั่งสอบติดโต๊ะ (Seat Slips 1–520)</strong>
                        <span style="font-size: 11px; font-weight: 600; padding: 1px 7px; border-radius: 999px; background: #F1F5F9; color: #475569; border: 1px solid #E2E8F0; white-space: nowrap;">ติดโต๊ะสอบ</span>
                      </div>
                      <div style="font-size: 12px; color: var(--text-muted); line-height: 1.45;">
                        พิมพ์บัตรตัด 8 ใบ/หน้า A4 เลขที่นั่ง 1–520 ระบุห้อง ชั้น และสัญลักษณ์ที่นั่งพิเศษ
                      </div>
                    </div>
                    <button class="btn btn-secondary btn-sm" id="btn-hub-print-seat-slips-all" style="white-space: nowrap; font-weight: 600; padding: 6px 12px; border-radius: 6px;">
                      ${icon('print', 14)} พิมพ์ครบทุกห้อง (520 ใบ)
                    </button>
                  </div>
                  <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; background: var(--bg-surface-elevated); padding: 7px 10px; border-radius: 6px; border: 1px solid var(--border-subtle);">
                    <span style="font-size: 11.5px; color: var(--text-muted); font-weight: 600; white-space: nowrap;">พิมพ์เฉพาะห้อง:</span>
                    <select class="form-input" id="hub-select-seat-slip-room" style="font-size: 12px; padding: 3px 8px; height: 28px; flex: 1; min-width: 150px;">
                      ${appState.rooms.map(r => `<option value="${r.id}">${r.name} (${r.capacity} ที่นั่ง)</option>`).join('')}
                    </select>
                    <button class="btn btn-secondary btn-sm" id="btn-hub-print-seat-slips-room" style="font-size: 12px; padding: 4px 10px; white-space: nowrap; border-radius: 6px;">
                      ${icon('id-card', 12)} พิมพ์ห้องนี้
                    </button>
                  </div>
                </div>
              </div>
            </section>
          ` : ''}

          <!-- กล่อง 3: ป้ายหน้าห้องสอบและผังที่นั่ง -->
          ${showSection('room') ? `
            <section class="card" style="border: 1px solid var(--border-subtle); border-top: 3px solid #2563EB; border-radius: 6px; background: var(--bg-surface); display: flex; flex-direction: column; height: 100%; overflow: hidden;">
              <div class="card-header" style="background: #EFF6FF; padding: 13px 18px; border-bottom: 1px solid #BFDBFE; display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                <div style="display: flex; align-items: center; gap: 10px; min-width: 0;">
                  <span style="display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 6px; background: #2563EB; color: #FFFFFF; flex-shrink: 0;">${icon('building', 15)}</span>
                  <div style="min-width: 0;">
                    <div style="font-size: 14.5px; font-weight: 700; color: #1E40AF;">3. ป้ายหน้าห้องสอบและผังที่นั่ง</div>
                    <div style="font-size: 11.5px; color: #1D4ED8;">ป้ายติดบอร์ดหน้าห้องและผังโต๊ะคอมพิวเตอร์ทั้ง 10 ห้อง</div>
                  </div>
                </div>
                <span class="badge" style="background: #DBEAFE; color: #1E40AF; border: 1px solid #93C5FD; font-weight: 700; white-space: nowrap;">3 เอกสาร</span>
              </div>
              <div style="display: flex; flex-direction: column; flex: 1; justify-content: flex-start;">
                ${renderDocRow({
                  title: 'ชุดป้ายหัวห้องสอบ (Door Signs ทั้ง 10 ห้อง)',
                  tag: 'หน้าห้องสอบ',
                  desc: 'ป้ายหัวห้องตัวโตระบุเลขห้อง ช่วงเลขที่นั่ง และความจุครบทั้ง 10 ห้อง สำหรับติดหน้าประตู',
                  actionHtml: `<button class="btn btn-secondary btn-sm" id="btn-hub-print-door-signs" style="white-space: nowrap; font-weight: 600; padding: 6px 12px; border-radius: 6px;">${icon('print', 14)} พิมพ์ป้ายหน้าห้อง (10 ห้อง)</button>`
                })}
                ${renderDocRow({
                  title: 'ป้ายระเบียบการเข้าห้องสอบ (ห้ามนำเข้า / สิ่งที่อนุญาต)',
                  tag: 'ระเบียบ ก.พ.',
                  desc: 'แยกพิมพ์เฉพาะป้ายห้ามนำเข้าและป้ายสิ่งที่อนุญาต (2 แผ่น A4) สั่งพิมพ์ซ้ำหลายชุดได้สะดวก',
                  actionHtml: `<button class="btn btn-secondary btn-sm" id="btn-hub-print-regulations" style="white-space: nowrap; font-weight: 600; padding: 6px 12px; border-radius: 6px;">${icon('print', 14)} พิมพ์ป้ายระเบียบ (2 แผ่น)</button>`
                })}
                <div style="padding: 13px 18px; display: flex; flex-direction: column; gap: 9px;">
                  <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px 14px;">
                    <div style="flex: 1 1 200px; min-width: 0;">
                      <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 3px;">
                        <strong style="font-size: 13.5px; color: var(--text-main);">ผังที่นั่งสอบมาตรฐาน (Room Seating Plan A4)</strong>
                        <span style="font-size: 11px; font-weight: 600; padding: 1px 7px; border-radius: 999px; background: #F1F5F9; color: #475569; border: 1px solid #E2E8F0; white-space: nowrap;">ผังคอมพิวเตอร์</span>
                      </div>
                      <div style="font-size: 12px; color: var(--text-muted); line-height: 1.45;">
                        แผนผังโต๊ะคอมพิวเตอร์ครบทั้ง 10 ห้อง พร้อมช่องทางเดิน ลูกศร ประตูจริง และตำแหน่งที่นั่งพิเศษ/ปิดที่นั่ง
                      </div>
                    </div>
                    <button class="btn btn-secondary btn-sm" id="btn-hub-print-seating-plan" style="white-space: nowrap; font-weight: 600; padding: 6px 12px; border-radius: 6px;">
                      ${icon('layout', 14)} พิมพ์ผังครบ 10 ห้อง
                    </button>
                  </div>
                  <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; background: var(--bg-surface-elevated); padding: 7px 10px; border-radius: 6px; border: 1px solid var(--border-subtle);">
                    <span style="font-size: 11.5px; color: var(--text-muted); font-weight: 600; white-space: nowrap;">พิมพ์ผังเฉพาะห้อง:</span>
                    <select class="form-input" id="hub-select-seating-plan-room" style="font-size: 12px; padding: 3px 8px; height: 28px; flex: 1; min-width: 150px;">
                      ${appState.rooms.map(r => `<option value="${r.id}">${r.name} (${r.capacity} ที่นั่ง)</option>`).join('')}
                    </select>
                    <button class="btn btn-secondary btn-sm" id="btn-hub-print-seating-plan-room" style="font-size: 12px; padding: 4px 10px; white-space: nowrap; border-radius: 6px;">
                      ${icon('print', 12)} พิมพ์ห้องนี้
                    </button>
                  </div>
                </div>
              </div>
            </section>
          ` : ''}

          <!-- กล่อง 4: ส่งออกไฟล์ข้อมูลดิจิทัล -->
          ${showSection('digital') ? `
            <section class="card" style="border: 1px solid var(--border-subtle); border-top: 3px solid #0F766E; border-radius: 6px; background: var(--bg-surface); display: flex; flex-direction: column; height: 100%; overflow: hidden;">
              <div class="card-header" style="background: #F0FDFA; padding: 13px 18px; border-bottom: 1px solid #99F6E4; display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                <div style="display: flex; align-items: center; gap: 10px; min-width: 0;">
                  <span style="display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 6px; background: #0F766E; color: #FFFFFF; flex-shrink: 0;">${icon('download', 15)}</span>
                  <div style="min-width: 0;">
                    <div style="font-size: 14.5px; font-weight: 700; color: #115E59;">4. ส่งออกไฟล์ข้อมูลดิจิทัล (Excel & CSV)</div>
                    <div style="font-size: 11.5px; color: #0F766E;">ดาวน์โหลดตารางคุมสอบ โควต้า และข้อมูลผู้เข้าสอบ</div>
                  </div>
                </div>
                <span class="badge" style="background: #CCFBF1; color: #115E59; border: 1px solid #5EEAD4; font-weight: 700; white-space: nowrap;">3 รูปแบบ</span>
              </div>
              <div style="display: flex; flex-direction: column; flex: 1; justify-content: flex-start;">
                ${renderDocRow({
                  title: 'ตารางคุมสอบรวมสมบูรณ์ (Excel .xlsx)',
                  tag: 'Excel หลายชีต',
                  desc: 'ส่งออกตารางจัดผู้คุมสอบทุกรอบ ทุกห้องสอบ พร้อมสถิติโควต้าและสรุปภาระงานรายบุคคล',
                  actionHtml: `<button class="btn btn-secondary btn-sm" id="btn-hub-export-excel" style="white-space: nowrap; font-weight: 600; padding: 6px 12px; border-radius: 6px;">${icon('file-text', 14)} ดาวน์โหลด Excel</button>`
                })}
                ${renderDocRow({
                  title: 'ข้อมูลผู้คุมสอบและภาระงาน (Proctors CSV)',
                  tag: 'CSV บุคลากร',
                  desc: 'ส่งออกรายชื่อผู้คุมสอบ คณะ/สาขา โควต้าภาระงาน และสถานะความพร้อมปฏิบัติหน้าที่',
                  actionHtml: `<button class="btn btn-secondary btn-sm" id="btn-hub-export-csv" style="white-space: nowrap; font-weight: 600; padding: 6px 12px; border-radius: 6px;">${icon('download', 14)} ดาวน์โหลด CSV</button>`
                })}
                ${renderDocRow({
                  title: 'รายชื่อผู้เข้าสอบและเลขที่นั่งสอบ (Examinees CSV)',
                  tag: 'CSV ผู้เข้าสอบ',
                  desc: `ส่งออกบัญชีผู้เข้าสอบทั้งหมด (${examineeCount} คน) พร้อมรหัสโครงการ ห้อง รอบ และที่นั่งสอบ`,
                  isLast: true,
                  actionHtml: `<button class="btn btn-secondary btn-sm" id="btn-hub-export-examinees-csv" style="white-space: nowrap; font-weight: 600; padding: 6px 12px; border-radius: 6px;">${icon('download', 14)} ดาวน์โหลด CSV ผู้เข้าสอบ</button>`
                })}
              </div>
            </section>
          ` : ''}

        </div>
      </div>
    `;
  }

  // --- 7.11 หน้าตั้งค่าระบบ (System Settings) ---
  renderSettingsTab() {
    const s = appState.settings;

    return `
      <div class="settings-page-wrapper">
        <div class="settings-layout">
          <!-- เมนูหมวดย่อยในหน้า (Sticky Navigation) -->
          <nav class="settings-nav" aria-label="หมวดการตั้งค่า">
            <a class="settings-nav-item active" data-settings-nav="#section-display">
              <span class="icon">${icon('monitor', 16)}</span>
              <span>การแสดงผล</span>
            </a>
            ${appState.isAdmin() ? `
              <a class="settings-nav-item" data-settings-nav="#section-features">
                <span class="icon">${icon('check-circle', 16)}</span>
                <span>ฟีเจอร์วันสอบจริง</span>
              </a>
              <a class="settings-nav-item" data-settings-nav="#section-backup">
                <span class="icon">${icon('database', 16)}</span>
                <span>ข้อมูล & การสำรอง</span>
              </a>
              <a class="settings-nav-item" data-settings-nav="#section-organization">
                <span class="icon">${icon('building', 16)}</span>
                <span>ข้อมูลหน่วยงาน & เอกสาร</span>
              </a>
              <a class="settings-nav-item" data-settings-nav="#section-rules">
                <span class="icon">${icon('sliders', 16)}</span>
                <span>กฎห้ามจัดคู่ชนกัน (H10)</span>
              </a>
              <a class="settings-nav-item" data-settings-nav="#section-security">
                <span class="icon">${icon('shield', 16)}</span>
                <span>ความปลอดภัย</span>
              </a>
            ` : ''}
            <a class="settings-nav-item" data-settings-nav="#section-about">
              <span class="icon">${icon('info', 16)}</span>
              <span>เกี่ยวกับระบบ</span>
            </a>
            ${appState.isAdmin() ? `
              <a class="settings-nav-item" data-settings-nav="#section-danger" style="color: var(--danger-600);">
                <span class="icon">${icon('alert-triangle', 16)}</span>
                <span>โซนอันตราย</span>
              </a>
            ` : ''}
          </nav>

          <!-- เนื้อหาการตั้งค่า (Settings Content Panels) -->
          <div class="settings-content-panels" style="display: flex; flex-direction: column; gap: 4px; min-width: 0;">
            <!-- หมวด 1: การแสดงผล -->
            <section class="settings-section" id="section-display">
              <div class="settings-section-header">
                <div>
                  <h2 class="settings-section-title">
                    <span style="color: var(--brand-purple);">${icon('monitor', 18)}</span>
                    <span>การแสดงผล</span>
                  </h2>
                  <div class="settings-section-desc">ปรับแต่งธีมสี โหมดแถบเมนูด้านซ้าย และความลื่นไหลของการแสดงผลตามความต้องการของคุณ</div>
                </div>
                <div style="display: flex; align-items: center; gap: 10px;">
                  <span id="save-indicator-display" class="settings-save-pill">
                    ${icon('check-circle', 13)} บันทึกแล้ว
                  </span>
                </div>
              </div>

              <!-- แถว 1: ธีมของระบบ -->
              <div class="settings-row">
                <div class="settings-row-info">
                  <span class="settings-row-label">ธีมของระบบ</span>
                  <span class="settings-row-desc">เลือกชุดสีที่สบายตาสำหรับการใช้งานบนอุปกรณ์ของคุณ</span>
                </div>
                <div class="settings-row-control">
                  <div class="theme-preview-cards" role="radiogroup" aria-label="เลือกธีมของระบบ">
                    <!-- สว่าง -->
                    <div class="theme-preview-card ${this.currentThemeMode === 'light' ? 'selected' : ''}" data-theme-choice="light" role="radio" aria-checked="${this.currentThemeMode === 'light'}" tabindex="0" title="ธีมสว่าง">
                      <div class="theme-preview-badge">${icon('check', 11)}</div>
                      <div class="theme-miniature-box" style="background: #ffffff; border: 1px solid #cbd5e1;">
                        <div style="width: 14px; height: 100%; background: #3B1F54; border-right: 1px solid #4a2868;"></div>
                        <div style="flex: 1; display: flex; flex-direction: column;">
                          <div style="height: 8px; background: #f1f5f9; border-bottom: 1px solid #e2e8f0;"></div>
                          <div style="flex: 1; padding: 4px; display: flex; flex-direction: column; gap: 3px;">
                            <div style="width: 70%; height: 4px; background: #e2e8f0; border-radius: 2px;"></div>
                            <div style="width: 45%; height: 4px; background: #f1f5f9; border-radius: 2px;"></div>
                          </div>
                        </div>
                      </div>
                      <span class="theme-card-caption">สว่าง</span>
                    </div>

                    <!-- มืด -->
                    <div class="theme-preview-card ${this.currentThemeMode === 'dark' ? 'selected' : ''}" data-theme-choice="dark" role="radio" aria-checked="${this.currentThemeMode === 'dark'}" tabindex="0" title="ธีมมืด">
                      <div class="theme-preview-badge">${icon('check', 11)}</div>
                      <div class="theme-miniature-box" style="background: #161120; border: 1px solid #322745;">
                        <div style="width: 14px; height: 100%; background: #251238; border-right: 1px solid #362552;"></div>
                        <div style="flex: 1; display: flex; flex-direction: column;">
                          <div style="height: 8px; background: #1E172C; border-bottom: 1px solid #322745;"></div>
                          <div style="flex: 1; padding: 4px; display: flex; flex-direction: column; gap: 3px;">
                            <div style="width: 70%; height: 4px; background: #322745; border-radius: 2px;"></div>
                            <div style="width: 45%; height: 4px; background: #251C36; border-radius: 2px;"></div>
                          </div>
                        </div>
                      </div>
                      <span class="theme-card-caption">มืด</span>
                    </div>

                    <!-- ตามอุปกรณ์ -->
                    <div class="theme-preview-card ${this.currentThemeMode === 'system' ? 'selected' : ''}" data-theme-choice="system" role="radio" aria-checked="${this.currentThemeMode === 'system'}" tabindex="0" title="ปรับตามอุปกรณ์อัตโนมัติ">
                      <div class="theme-preview-badge">${icon('check', 11)}</div>
                      <div class="theme-miniature-box" style="background: linear-gradient(135deg, #ffffff 50%, #161120 50%); border: 1px solid #94a3b8;">
                        <div style="width: 14px; height: 100%; background: linear-gradient(135deg, #3B1F54 50%, #251238 50%); border-right: 1px solid rgba(0,0,0,0.1);"></div>
                        <div style="flex: 1; display: flex; align-items: center; justify-content: center; font-size: 13px;">🌓</div>
                      </div>
                      <span class="theme-card-caption">ตามอุปกรณ์</span>
                    </div>
                  </div>
                </div>
              </div>

              <!-- แถว 2: โหมดเมนูซ้าย -->
              <div class="settings-row">
                <div class="settings-row-info">
                  <span class="settings-row-label">โหมดเมนูซ้าย</span>
                  <span class="settings-row-desc">กำหนดให้แถบเมนูด้านซ้ายย่อเป็นไอคอนเพื่อประหยัดพื้นที่ หรือกางเต็มตลอดเวลา</span>
                </div>
                <div class="settings-row-control">
                  <div class="sidebar-preview-cards" role="radiogroup" aria-label="เลือกโหมดเมนูซ้าย">
                    <!-- แถบย่อ (ย่ออัตโนมัติ) -->
                    <div class="sidebar-preview-card ${this.sidebarDisplayMode === 'auto' ? 'selected' : ''}" data-sidebar-display-choice="auto" role="radio" aria-checked="${this.sidebarDisplayMode === 'auto'}" tabindex="0" title="แถบย่อ (ชี้เมาส์เพื่อขยาย)">
                      <div class="theme-preview-badge">${icon('check', 11)}</div>
                      <div class="theme-miniature-box" style="background: #ffffff; border: 1px solid #cbd5e1; width: 100px;">
                        <div style="width: 10px; height: 100%; background: #3B1F54; display: flex; flex-direction: column; align-items: center; padding-top: 4px; gap: 3px;">
                          <div style="width: 4px; height: 4px; background: #E5A823; border-radius: 1px;"></div>
                          <div style="width: 4px; height: 4px; background: rgba(255,255,255,0.7); border-radius: 1px;"></div>
                          <div style="width: 4px; height: 4px; background: rgba(255,255,255,0.7); border-radius: 1px;"></div>
                        </div>
                        <div style="flex: 1; display: flex; flex-direction: column; padding: 4px; gap: 4px;">
                          <div style="width: 80%; height: 5px; background: #e2e8f0; border-radius: 2px;"></div>
                          <div style="width: 60%; height: 5px; background: #f1f5f9; border-radius: 2px;"></div>
                        </div>
                      </div>
                      <span class="theme-card-caption">แถบย่อ (ชี้เพื่อขยาย)</span>
                    </div>

                    <!-- แสดงเต็มตลอด -->
                    <div class="sidebar-preview-card ${this.sidebarDisplayMode === 'pinned' ? 'selected' : ''}" data-sidebar-display-choice="pinned" role="radio" aria-checked="${this.sidebarDisplayMode === 'pinned'}" tabindex="0" title="แสดงแถบเมนูกว้างเต็มตลอดเวลา">
                      <div class="theme-preview-badge">${icon('check', 11)}</div>
                      <div class="theme-miniature-box" style="background: #ffffff; border: 1px solid #cbd5e1; width: 100px;">
                        <div style="width: 32px; height: 100%; background: #3B1F54; display: flex; flex-direction: column; padding: 4px 3px; gap: 3px;">
                          <div style="width: 100%; height: 4px; background: #E5A823; border-radius: 1px;"></div>
                          <div style="width: 80%; height: 3px; background: rgba(255,255,255,0.7); border-radius: 1px;"></div>
                          <div style="width: 70%; height: 3px; background: rgba(255,255,255,0.7); border-radius: 1px;"></div>
                        </div>
                        <div style="flex: 1; display: flex; flex-direction: column; padding: 4px; gap: 4px;">
                          <div style="width: 75%; height: 5px; background: #e2e8f0; border-radius: 2px;"></div>
                          <div style="width: 50%; height: 5px; background: #f1f5f9; border-radius: 2px;"></div>
                        </div>
                      </div>
                      <span class="theme-card-caption">แสดงเต็มตลอด</span>
                    </div>
                  </div>
                </div>
              </div>

              <!-- แถว 3: เมื่อเมนูขยาย (แสดงเฉพาะเมื่อเลือกโหมดแถบย่ออัตโนมัติ) -->
              <div class="settings-row" id="row-sidebar-expand-mode" style="${this.sidebarDisplayMode === 'pinned' ? 'display: none;' : ''}">
                <div class="settings-row-info">
                  <span class="settings-row-label">เมื่อเมนูขยาย</span>
                  <span class="settings-row-desc">เลือกให้แถบเมนูดันเนื้อหาหลักให้ขยับตาม หรือขยายทับบนเนื้อหา</span>
                </div>
                <div class="settings-row-control">
                  <div class="segmented-control" role="group" aria-label="พฤติกรรมเมื่อเมนูขยาย">
                    <button type="button" class="segmented-btn ${this.sidebarExpandMode === 'push' ? 'active' : ''}" data-sidebar-expand-choice="push">
                      ดันเนื้อหาให้ขยับตาม (ค่าเริ่มต้น)
                    </button>
                    <button type="button" class="segmented-btn ${this.sidebarExpandMode === 'overlay' ? 'active' : ''}" data-sidebar-expand-choice="overlay">
                      ขยายทับเนื้อหา
                    </button>
                  </div>
                </div>
              </div>

              <!-- แถว 4: อนิเมชันเมนู -->
              <div class="settings-row">
                <div class="settings-row-info">
                  <span class="settings-row-label">อนิเมชันเมนู</span>
                  <span class="settings-row-desc">เปิดหรือปิดการเคลื่อนไหวแบบนุ่มนวลของแถบเมนูนำทาง (ลดการกระตุกบนเครื่องสเปกประหยัด)</span>
                </div>
                <div class="settings-row-control">
                  <label class="toggle-switch" title="เปิด/ปิด อนิเมชันเมนู">
                    <input type="checkbox" id="setting-sidebar-anim-toggle" ${this.sidebarAnimation === 'enabled' ? 'checked' : ''}>
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <!-- แถว 5: เปิด/ปิด มุมมอง ตามรอบ x ห้อง (กริด) ในหน้าจัดตาราง -->
              <div class="settings-row">
                <div class="settings-row-info">
                  <span class="settings-row-label">มุมมองตารางแบบ "ตามรอบ x ห้อง (กริด)"</span>
                  <span class="settings-row-desc">เปิดใช้งานแท็บสลับไปมุมมองแบบกริดในหน้าจัดตาราง (ค่าเริ่มต้นจะแสดงเฉพาะมุมมอง "รายรอบ (หน้าเดียว)" เพื่อความกระชับ)</span>
                </div>
                <div class="settings-row-control">
                  <label class="toggle-switch" title="เปิด/ปิด มุมมอง ตามรอบ x ห้อง (กริด)">
                    <input type="checkbox" id="setting-enable-schedule-grid-toggle" ${this.showScheduleGridOption ? 'checked' : ''}>
                    <span class="toggle-slider"></span>
                  </label>
                </div>
              </div>

              <!-- ท้ายหมวดการแสดงผล: ปุ่มคืนค่าการแสดงผลเริ่มต้น -->
              <div style="margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--border); display: flex; justify-content: flex-end;">
                <button type="button" class="btn-outline-display-reset" id="btn-reset-display-settings" title="คืนค่าธีม แถบเมนู และอนิเมชันเป็นค่าเริ่มต้น">
                  ${this.svgIcon('undo')}
                  <span>คืนค่าการแสดงผลเริ่มต้น</span>
                </button>
              </div>
            </section>

            <!-- โครงร่างหมวด 2-6 (สำหรับขั้น ข: หลังจากผู้ใช้ตรวจรายงานการตรวจสอบหมวด 3) -->
            ${appState.isAdmin() ? `
              <!-- หมวด 1.5: สวิตช์เปิด-ปิดฟีเจอร์วันสอบจริง (Feature Flags) -->
              <section class="settings-section" id="section-features">
                <div class="settings-section-header">
                  <div>
                    <h2 class="settings-section-title">
                      <span style="color: var(--brand-purple);">${icon('check-circle', 18)}</span>
                      <span>ฟีเจอร์วันสอบจริง (เปิด-ปิดการแสดงผลได้)</span>
                    </h2>
                    <div class="settings-section-desc">ควบคุมการแสดงผลฟีเจอร์เสริมของระบบสำหรับทั้งผู้ดูแลระบบและอาจารย์ผู้คุมสอบ โดยไม่ต้องลบโค้ด</div>
                  </div>
                  <span class="badge ${appState.isExamDayCheckinEnabled() ? 'badge-normal' : ''}" style="font-size: 11.5px; font-weight: 700; ${appState.isExamDayCheckinEnabled() ? 'background: #ECFDF5; color: #065F46; border: 1px solid #A7F3D0;' : 'background: #F1F5F9; color: #475569; border: 1px solid #CBD5E1;'}">
                    ${appState.isExamDayCheckinEnabled() ? 'เปิดใช้งานอยู่' : 'ปิดการแสดงผลอยู่'}
                  </span>
                </div>

                <div class="settings-row">
                  <div class="settings-row-info">
                    <span class="settings-row-label">ระบบเช็คอินวันสอบจริง (Live Exam-Day Check-in)</span>
                    <span class="settings-row-desc">
                      แสดงเมนู "เช็คอินวันสอบจริง" ในฝั่งผู้ดูแลระบบ ปุ่มกดรายงานตัวในหน้าตารางของอาจารย์ (ทั้งคอมและมือถือ) และรองรับการกดเช็คอินผ่าน Telegram
                      — <strong>หากปิดสวิตช์นี้</strong> ปุ่มและหน้าเช็คอินทั้งหมดจะถูกซ่อนจากทุกหน้าจอทันที
                    </span>
                  </div>
                  <div class="settings-row-control">
                    <label class="toggle-switch" title="เปิด/ปิด ระบบเช็คอินวันสอบจริง">
                      <input type="checkbox" id="setting-enable-exam-checkin-toggle" ${appState.isExamDayCheckinEnabled() ? 'checked' : ''}>
                      <span class="toggle-slider"></span>
                    </label>
                  </div>
                </div>
              </section>

              <!-- หมวด 2: ข้อมูลและการสำรอง (1-Click Backup & Restore JSON) -->
              <section class="settings-section" id="section-backup">
                <div class="settings-section-header">
                  <div>
                    <h2 class="settings-section-title">
                      <span style="color: var(--brand-purple);">${icon('database', 18)}</span>
                      <span>ข้อมูลและการสำรอง (Backup &amp; Restore)</span>
                    </h2>
                    <div class="settings-section-desc">ดาวน์โหลดไฟล์สำรองข้อมูลทั้งศูนย์สอบ (.json), กู้คืนข้อมูลจากไฟล์สำรอง และตรวจสอบสถานะฐานข้อมูล PostgreSQL</div>
                  </div>
                  <span class="badge badge-normal" style="font-size: 11.5px; font-weight: 700; background: #ECFDF5; color: #065F46; border: 1px solid #A7F3D0;">พร้อมใช้งาน</span>
                </div>

                ${(() => {
                  let storageKb = 0;
                  try {
                    if (typeof localStorage !== 'undefined') {
                      const raw = localStorage.getItem('EXAM_PROCTOR_SCHEDULER_V1') || '';
                      storageKb = Math.round((new Blob([raw]).size / 1024) * 10) / 10;
                    }
                  } catch (e) {}
                  const dbSt = this._settingsDbStatus;
                  return `
                    <div style="display: flex; flex-wrap: wrap; gap: 8px; padding: 10px 12px; margin-bottom: 4px; border-radius: 8px; background: var(--bg-surface-elevated); border: 1px solid var(--border-subtle); font-size: 12.5px; color: var(--text-muted);">
                      <span>ผู้คุมสอบ <strong style="color: var(--text-main);">${(appState.proctors || []).length}</strong> คน</span>
                      <span>•</span>
                      <span>ห้องสอบ <strong style="color: var(--text-main);">${(appState.rooms || []).length}</strong> ห้อง</span>
                      <span>•</span>
                      <span>รอบสอบ <strong style="color: var(--text-main);">${(appState.sessions || []).length}</strong> รอบ</span>
                      <span>•</span>
                      <span>ตารางที่จัด <strong style="color: var(--text-main);">${(appState.assignments || []).length}</strong> ตำแหน่ง</span>
                      <span>•</span>
                      <span>ผู้เข้าสอบ <strong style="color: var(--text-main);">${(appState.examinees || []).length}</strong> คน</span>
                      ${storageKb > 0 ? `<span>•</span><span>ขนาดข้อมูลในเบราว์เซอร์ <strong style="color: var(--text-main);">${storageKb} KB</strong></span>` : ''}
                    </div>

                    <div class="settings-row">
                      <div class="settings-row-info">
                        <span class="settings-row-label">สำรองข้อมูลทั้งศูนย์สอบ (Backup JSON)</span>
                        <span class="settings-row-desc">ดาวน์โหลดข้อมูลทั้งหมด (ผู้คุมสอบ ตารางคุมสอบ ผังห้องสอบ 10 ห้อง ผู้เข้าสอบ และการตั้งค่ากฎ H1–H10) เก็บไว้เป็นไฟล์เดียว</span>
                      </div>
                      <div class="settings-row-control">
                        <button type="button" class="btn btn-primary btn-sm" id="btn-settings-backup-json" style="background: #3B1F54; border-color: #3B1F54; font-weight: 700; display: inline-flex; align-items: center; gap: 6px;">
                          ${icon('download', 14)} ดาวน์โหลดไฟล์สำรอง (.json)
                        </button>
                      </div>
                    </div>

                    <div class="settings-row">
                      <div class="settings-row-info">
                        <span class="settings-row-label">กู้คืนข้อมูลจากไฟล์สำรอง (Restore JSON)</span>
                        <span class="settings-row-desc">เลือกไฟล์สำรอง <code>.json</code> ที่เคยบันทึกไว้ ระบบจะตรวจโครงสร้างและให้ยืนยันก่อนนำเข้า พร้อมซิงก์ลงฐานข้อมูล PostgreSQL อัตโนมัติ</span>
                      </div>
                      <div class="settings-row-control">
                        <input type="file" id="input-settings-restore-json" accept=".json,application/json" style="display: none;">
                        <button type="button" class="btn btn-secondary btn-sm" id="btn-settings-restore-json" style="font-weight: 600; display: inline-flex; align-items: center; gap: 6px;">
                          ${icon('upload', 14)} เลือกไฟล์กู้คืน (.json)
                        </button>
                      </div>
                    </div>

                    <div class="settings-row">
                      <div class="settings-row-info">
                        <span class="settings-row-label">สถานะการเชื่อมต่อฐานข้อมูล (PostgreSQL / Server)</span>
                        <span class="settings-row-desc">
                          ${dbSt
                            ? (dbSt.connected
                              ? `<span style="color: #059669; font-weight: 700;">✓ เชื่อมต่อ PostgreSQL สำเร็จ (${this.escapeHtml(dbSt.database || 'etms')})</span>`
                              : `<span style="color: #B45309; font-weight: 700;">โหมดสำรองไฟล์ JSON (${this.escapeHtml(dbSt.error || 'PostgreSQL ไม่ได้เชื่อมต่อ')})</span>`)
                            : 'กดปุ่มเพื่อตรวจสอบการเชื่อมต่อฐานข้อมูล PostgreSQL บนเซิร์ฟเวอร์ปัจจุบัน'}
                        </span>
                      </div>
                      <div class="settings-row-control">
                        <button type="button" class="btn btn-secondary btn-sm" id="btn-settings-check-db" style="font-weight: 600;">
                          ตรวจสอบฐานข้อมูล
                        </button>
                      </div>
                    </div>
                  `;
                })()}
              </section>

              <!-- หมวด 3: ข้อมูลหน่วยงานสำหรับเอกสารพิมพ์ -->
              <section class="settings-section" id="section-organization" style="opacity: 0.95;">
                <div class="settings-section-header">
                  <div>
                    <h2 class="settings-section-title">
                      <span style="color: var(--brand-purple);">${icon('building', 18)}</span>
                      <span>ข้อมูลหน่วยงานสำหรับเอกสารพิมพ์</span>
                    </h2>
                    <div class="settings-section-desc">กำหนดชื่อหน่วยงาน โครงการสอบ และชื่อ-ตำแหน่งผู้ลงนามสำหรับเอกสารทางการ</div>
                  </div>
                  <span class="badge badge-normal" style="font-size: 11px;">ขั้นตอนถัดไป (ขั้น ข)</span>
                </div>
                <div style="padding: 12px 0; color: var(--text-muted); font-size: 13.5px;">
                  หมวดนี้จะเปิดให้แก้ไขค่าและเชื่อมโยงกับเอกสารพิมพ์ในขั้นตอนถัดไป พร้อมรายงานจุดอ้างอิงเดิมให้ผู้ใช้ตรวจทาน
                </div>
              </section>

              <!-- หมวด 3.5: กฎคู่บุคลากรห้ามปฏิบัติหน้าที่ชนกัน (H10) -->
              <section class="settings-section" id="section-rules">
                <div class="settings-section-header">
                  <div>
                    <h2 class="settings-section-title">
                      <span style="color: var(--brand-purple);">${icon('sliders', 18)}</span>
                      <span>กฎคู่บุคลากรห้ามปฏิบัติหน้าที่ชนกัน (H10)</span>
                    </h2>
                    <div class="settings-section-desc">กำหนดรายชื่อคู่บุคลากรที่ต้องสลับหน้าที่กัน ห้ามจัดลงคุมสอบในรอบเดียวกันหรือวันเดียวกัน</div>
                  </div>
                  <span class="badge badge-normal" style="font-size: 11px; background: #F5F2F9; color: #3B1F54; border: 1px solid #D5C7E6;">เปิดใช้งานอัตโนมัติ</span>
                </div>
                ${(() => {
                  const pairs = Array.isArray(s?.hardConstraints?.h10_mutually_exclusive_pairs)
                    ? s.hardConstraints.h10_mutually_exclusive_pairs
                    : [];
                  const proctorList = (appState.proctors || []).slice().sort((a, b) =>
                    String(a.firstName || '').localeCompare(String(b.firstName || ''), 'th')
                  );
                  const nameOf = (pid) => {
                    const p = (appState.proctors || []).find(x => String(x.id) === String(pid))
                      || (appState.masterStaff || []).find(x => String(x.id) === String(pid));
                    return p ? `${appState.formatProctorDisplayName(p)} (${pid})` : pid;
                  };
                  return `
                    <div style="display: flex; flex-direction: column; gap: 10px; margin-top: 10px;">
                      ${pairs.length === 0 ? `
                        <div style="padding: 12px; border-radius: 8px; background: var(--bg-surface-elevated); color: var(--text-muted); font-size: 13px;">
                          ยังไม่มีกฎห้ามจัดคู่บุคลากร
                        </div>
                      ` : pairs.map(pair => `
                        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; padding: 10px 14px; border-radius: 10px; border: 1px solid var(--border-subtle); background: var(--bg-surface-elevated);">
                          <div style="display: flex; flex-direction: column; gap: 3px; min-width: 0;">
                            <div style="display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 13.5px; font-weight: 700; color: var(--text-main);">
                              <span>${this.escapeHtml(nameOf(pair.proctorId1))}</span>
                              <span style="color: #B91C1C;">&#8646;</span>
                              <span>${this.escapeHtml(nameOf(pair.proctorId2))}</span>
                              <span class="badge" style="font-size: 11px; background: #FEF2F2; color: #B91C1C; border: 1px solid #FECACA;">
                                ${pair.scope === 'same_day' ? 'ห้ามอยู่วันเดียวกัน' : 'ห้ามอยู่รอบเดียวกัน'}
                              </span>
                            </div>
                            ${pair.reason ? `<div style="font-size: 12px; color: var(--text-muted);">เหตุผล: ${this.escapeHtml(pair.reason)}</div>` : ''}
                          </div>
                          <button type="button" class="btn btn-secondary btn-sm" data-action="remove-h10-pair" data-pair-id="${this.escapeHtml(pair.id)}" style="color: #B91C1C; border-color: #FECACA;">
                            ลบเงื่อนไข
                          </button>
                        </div>
                      `).join('')}

                      <form id="form-add-h10-pair" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px; align-items: end; padding: 12px; border-radius: 10px; border: 1px dashed var(--border-subtle); background: var(--bg-surface);">
                        <div>
                          <label class="form-label" style="font-size: 12px; font-weight: 700;">บุคลากรคนที่ 1</label>
                          <select class="form-select" name="proctorId1" required>
                            <option value="">-- เลือกบุคลากร --</option>
                            ${proctorList.map(p => `<option value="${this.escapeHtml(p.id)}">${this.escapeHtml(appState.formatProctorDisplayName(p))} (${this.escapeHtml(p.id)})</option>`).join('')}
                          </select>
                        </div>
                        <div>
                          <label class="form-label" style="font-size: 12px; font-weight: 700;">บุคลากรคนที่ 2</label>
                          <select class="form-select" name="proctorId2" required>
                            <option value="">-- เลือกบุคลากร --</option>
                            ${proctorList.map(p => `<option value="${this.escapeHtml(p.id)}">${this.escapeHtml(appState.formatProctorDisplayName(p))} (${this.escapeHtml(p.id)})</option>`).join('')}
                          </select>
                        </div>
                        <div>
                          <label class="form-label" style="font-size: 12px; font-weight: 700;">เงื่อนไขห้ามชนกัน</label>
                          <select class="form-select" name="scope">
                            <option value="same_session">ห้ามอยู่รอบเดียวกัน (คนละรอบในวันเดียวได้)</option>
                            <option value="same_day">ห้ามอยู่วันเดียวกันเลย</option>
                          </select>
                        </div>
                        <div>
                          <label class="form-label" style="font-size: 12px; font-weight: 700;">หมายเหตุ / เหตุผล</label>
                          <input type="text" class="form-input" name="reason" placeholder="เช่น ต้องสลับดูแลระบบศูนย์สอบ">
                        </div>
                        <div>
                          <button type="submit" class="btn btn-primary btn-sm" style="width: 100%; background: #3B1F54; border-color: #3B1F54;">+ เพิ่มกฎห้ามจัดคู่</button>
                        </div>
                      </form>
                    </div>
                  `;
                })()}
              </section>

              <!-- หมวด 4: ความปลอดภัยการใช้งาน -->
              <section class="settings-section" id="section-security" style="opacity: 0.95;">
                <div class="settings-section-header">
                  <div>
                    <h2 class="settings-section-title">
                      <span style="color: var(--brand-purple);">${icon('shield', 18)}</span>
                      <span>ความปลอดภัยการใช้งาน</span>
                    </h2>
                    <div class="settings-section-desc">ตั้งค่าการยืนยันก่อนทำรายการสำคัญเพื่อป้องกันการทำงานผิดพลาด</div>
                  </div>
                  <span class="badge badge-normal" style="font-size: 11px;">ขั้นตอนถัดไป (ขั้น ข)</span>
                </div>
                <div style="padding: 12px 0; color: var(--text-muted); font-size: 13.5px;">
                  หมวดนี้จะเปิดให้เปิด/ปิดสวิตช์ยืนยันก่อนล้างตารางหรือจัดตารางทับของเดิมในขั้นตอนถัดไป
                </div>
              </section>
            ` : ''}

            <!-- หมวด 5: เกี่ยวกับระบบ -->
            <section class="settings-section" id="section-about" style="opacity: 0.95;">
              <div class="settings-section-header">
                <div>
                  <h2 class="settings-section-title">
                    <span style="color: var(--brand-purple);">${icon('info', 18)}</span>
                    <span>เกี่ยวกับระบบ</span>
                  </h2>
                  <div class="settings-section-desc">ข้อมูลเวอร์ชัน วันที่อัปเดตระบบ และลิงก์ไปยังชุดทดสอบระบบ</div>
                </div>
                <span class="badge badge-normal" style="font-size: 11px;">ขั้นตอนถัดไป (ขั้น ข)</span>
              </div>
              <div style="padding: 12px 0; color: var(--text-muted); font-size: 13.5px;">
                หมวดนี้จะแสดงเลขเวอร์ชัน (5.2), วันที่ build และปุ่มเปิดชุดทดสอบระบบในขั้นตอนถัดไป
              </div>
            </section>

            ${appState.isAdmin() ? `
              <!-- หมวด 6: โซนอันตราย -->
              <section class="settings-section" id="section-danger" style="border-color: var(--danger-200, #fecaca); background: var(--bg-surface); opacity: 0.95;">
                <div class="settings-section-header" style="border-bottom-color: var(--danger-200, #fecaca);">
                  <div>
                    <h2 class="settings-section-title" style="color: var(--danger-600);">
                      <span style="color: var(--danger-600);">${icon('alert-triangle', 18)}</span>
                      <span>โซนอันตราย</span>
                    </h2>
                    <div class="settings-section-desc">ล้างข้อมูลทั้งหมดและเริ่มใหม่ พร้อมระบบป้องกันการกดพลาด</div>
                  </div>
                  <span class="badge badge-normal" style="font-size: 11px;">ขั้นตอนถัดไป (ขั้น ข)</span>
                </div>
                <div style="padding: 12px 0; color: var(--text-muted); font-size: 13.5px;">
                  หมวดนี้จะเปิดปุ่มแดงทึบสำหรับล้างข้อมูล พร้อมการพิมพ์ยืนยันและปุ่มสำรองข้อมูลก่อนเริ่มใหม่ในขั้นตอนถัดไป
                </div>
              </section>
            ` : ''}
          </div>
        </div>

        <!-- การ์ด 1-3 เดิม (ซ่อนออกจากหน้าเพื่อความกระชับ ไม่ลบโค้ด และคงค่าเริ่มต้นสำหรับ solver)
        <div class="card" style="display: none;" aria-hidden="true">
          <div class="card-header" style="background: var(--bg-surface-elevated);">
            <div class="card-title">1. โควต้าภาระงานผู้คุมสอบ</div>
          </div>
          <div class="card-body">
            <input type="number" name="dailyQuota" value="${s.hardConstraints.h3_daily_quota_default}">
            <input type="number" name="projectQuota" value="${s.hardConstraints.h3_project_quota_default}">
            <input type="number" name="maxHours" value="${s.hardConstraints.h3_max_hours_default}">
          </div>
        </div>
        <div class="card" style="display: none;" aria-hidden="true">
          <div class="card-header" style="background: var(--bg-surface-elevated);">
            <div class="card-title">2. เกณฑ์ห้องสอบและเวลาพัก</div>
          </div>
          <div class="card-body">
            <input type="number" name="examineeThreshold" value="${s.hardConstraints.h5_examinee_threshold_for_two_proctors}">
            <input type="number" name="minRest" value="${s.hardConstraints.h6_min_rest_minutes_between_sessions}">
            <input type="number" name="reserveCount" value="${s.hardConstraints.h8_reserve_proctors_per_session}">
            <input type="checkbox" name="requireAllComputer" value="1" ${s.hardConstraints.h7_require_all_computer_rooms ? 'checked' : ''}>
          </div>
        </div>
        <div class="card" style="display: none;" aria-hidden="true">
          <div class="card-header" style="background: var(--bg-surface-elevated);">
            <div class="card-title">3. น้ำหนักคะแนนความพึงพอใจและความเป็นธรรม</div>
          </div>
          <div class="card-body">
            <input type="range" name="s1_weight" value="${s.softWeights.s1_workload_balance}">
            <input type="range" name="s2_weight" value="${s.softWeights.s2_concentrate_days}">
            <input type="range" name="s4_weight" value="${s.softWeights.s4_same_room_all_day}">
            <input type="range" name="s5_weight" value="${s.softWeights.s5_mix_faculty_and_staff}">
          </div>
        </div>
        -->
      </div>
    `;
  }

  // --- 7.12 หน้า Audit Log (Modern Activity Feed) ---
  renderAuditTab() {
    return `
      <div class="card">
        <div class="card-header" style="background: var(--bg-surface-elevated); display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;">
          <div style="display: flex; align-items: center; gap: 8px;">
            
            <div class="card-title">บันทึกประวัติการเปลี่ยนแปลง (Audit Activity Feed)</div>
          </div>
          <span class="badge badge-normal">${appState.auditLogs.length} รายการ</span>
        </div>
        <div class="card-body" style="padding: 0;">
          ${appState.auditLogs.length === 0 ? `
            <div style="padding: 40px 20px; text-align: center; color: var(--text-muted);">
              ยังไม่มีบันทึกประวัติกิจกรรมในระบบ
            </div>
          ` : `
            <div class="activity-feed-list">
              ${[...appState.auditLogs].reverse().map(log => {
                let logIcon = '';
                let iconBg = 'var(--bg-surface-elevated)';
                let actionColor = 'var(--primary-600)';

                const act = (log.action || '').toLowerCase();
                if (act.includes('create') || act.includes('add') || act.includes('insert')) {
                  logIcon = '';
                  iconBg = 'var(--success-50)';
                  actionColor = 'var(--success-600)';
                } else if (act.includes('delete') || act.includes('remove') || act.includes('cancel') || act.includes('clear')) {
                  logIcon = '';
                  iconBg = 'var(--danger-50)';
                  actionColor = 'var(--danger-600)';
                } else if (act.includes('solve') || act.includes('auto')) {
                  logIcon = '';
                  iconBg = 'var(--primary-50)';
                  actionColor = 'var(--primary-600)';
                } else if (act.includes('edit') || act.includes('update') || act.includes('swap') || act.includes('reassign')) {
                  logIcon = '';
                  iconBg = 'hsl(210, 95%, 96%)';
                  actionColor = '#2563EB';
                }

                return `
                  <div class="activity-feed-item">
                    <div class="activity-feed-icon" style="background: ${iconBg};">
                      ${logIcon}
                    </div>
                    <div class="activity-feed-content">
                      <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
                        <div class="activity-feed-title">
                          <strong>${log.actor}</strong>
                          <span class="badge" style="margin-left: 6px; background: ${iconBg}; color: ${actionColor}; font-weight: 700; border: 1px solid var(--border-subtle);">${log.action}</span>
                          <span style="font-size: 12px; color: var(--text-muted); margin-left: 4px;">(${log.entityType})</span>
                        </div>
                        <span class="activity-feed-time">
                          ${formatThaiDate(log.timestamp)} &bull; ${formatThaiTime(log.timestamp)}
                        </span>
                      </div>
                      <div class="activity-feed-detail" style="margin-top: 4px; line-height: 1.5;">
                        ${log.reason || (typeof log.afterValue === 'string' ? log.afterValue : JSON.stringify(log.afterValue || ''))}
                      </div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </div>
      </div>
    `;
  }

  // --- หน้าทดสอบระบบ Automated Test Suite ---
  renderTestsTab() {
    return `
      <div class="card">
        <div class="card-header">
          <div class="card-title">รันชุดทดสอบอัตโนมัติ (Automated Test Suite)</div>
          <button class="btn btn-primary btn-sm" id="btn-run-all-tests">
            ${icon('play', 13)} รันการทดสอบทั้งหมดทันที
          </button>
        </div>
        <div class="card-body">
          <p style="font-size: 14px; color: var(--text-muted); margin-bottom: 16px;">
            ทดสอบครอบคลุม: Unit Tests กฎ H1-H8 (ผ่านและไม่ผ่าน), Edge cases กรณีขอบ, Property tests, และ Benchmark 3 ขนาด (20/40/80 คน x 5 seeds)
          </p>

          ${this.testResults ? `
            <div style="margin-bottom: 20px; padding: 14px 18px; border-radius: var(--radius-md); background: ${this.testResults.failed === 0 ? 'var(--success-50)' : 'var(--danger-50)'};">
              <strong style="color: ${this.testResults.failed === 0 ? 'var(--success-500)' : 'var(--danger-500)'}; font-size: 16px;">
                ${this.testResults.failed === 0 ? 'การทดสอบทั้งหมดผ่านสมบูรณ์ 100%' : `มีข้อผิดพลาด ${this.testResults.failed} ข้อ`}
              </strong>
              <div>ผ่าน ${this.testResults.passed} จาก ${this.testResults.total} การทดสอบ</div>
            </div>

            <!-- ตาราง Benchmark Matrix จากผลทดสอบ 11.4 -->
            <h3 style="font-size: 15px; margin-bottom: 8px;">ตารางผลทดสอบประสิทธิภาพ (Benchmark Matrix 3 ขนาด x 5 seeds):</h3>
            <div class="table-wrapper" style="margin-bottom: 20px;">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>ขนาดการทดสอบ</th>
                    <th>Seed</th>
                    <th>ผลการจัด</th>
                    <th>เวลาที่ใช้ (ms)</th>
                    <th>SD ภาระงาน</th>
                    <th>ผู้คุมขั้นต่ำที่คำนวณได้</th>
                  </tr>
                </thead>
                <tbody>
                  ${this.testResults.benchmarkRows.map(r => `
                    <tr>
                      <td>${r.size}</td>
                      <td>${r.seed}</td>
                      <td><span class="badge badge-normal">${r.success}</span></td>
                      <td>${r.durationMs} ms</td>
                      <td>${r.sdWorkload}</td>
                      <td><strong>${r.minProctors} คน</strong></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : `
            <div style="padding: 30px; text-align: center; color: var(--text-muted); border: 2px dashed var(--border-subtle); border-radius: var(--radius-md);">
              กดปุ่ม "${icon('play', 13)} รันการทดสอบทั้งหมดทันที" เพื่อเริ่มรันการทดสอบและดูตาราง Benchmark
            </div>
          `}
        </div>
      </div>
    `;
  }

  // --- หน้า AI Agent (ผู้ช่วยจัดตารางอัจฉริยะแบบ Modern Web AI) ---
  renderAIAgentTab() {
    // คำนวณ Live Health Telemetry
    const val = validateSchedule({
      assignments: appState.assignments,
      allocations: appState.allocations,
      sessions: appState.sessions,
      proctors: appState.proctors,
      rooms: appState.rooms,
      unavailabilities: appState.unavailabilities,
      settings: appState.settings
    });

    const totalRequiredSlots = appState.allocations.reduce((acc, al) => {
      return acc + (al.examineesInRoom > (appState.settings.hardConstraints.h5_examinees_per_assistant || 30) ? 2 : 1);
    }, 0);
    const assignedSlots = appState.assignments.filter(a => a.role !== 'reserve').length;
    const completeness = totalRequiredSlots > 0 ? Math.round((assignedSlots / totalRequiredSlots) * 100) : 0;
    const totalProctors = appState.proctors.filter(p => p.isActive).length;
    const minCalc = appState.calculateMinProctors();

    // คำนวณ SD ภาระงาน
    const counts = appState.proctors.map(p => appState.assignments.filter(a => a.proctorId === p.id).length);
    const avg = counts.length > 0 ? counts.reduce((a, b) => a + b, 0) / counts.length : 0;
    const variance = counts.length > 0 ? counts.reduce((acc, c) => acc + Math.pow(c - avg, 2), 0) / counts.length : 0;
    const sdWorkload = Math.sqrt(variance).toFixed(2);

    const isInitialChat = this.aiAgent.chatHistory.length <= 1;

    return `
      <!-- Ultra-Modern AI Web App Interface (ChatGPT / Claude / Perplexity Style) -->
      <div class="agent-chat-wrapper">
        <!-- Top App Bar -->
        <div class="agent-chat-header">
          <div class="agent-brand-group">
            <div class="agent-avatar-badge">
              ${icon('sliders', 18)}
            </div>
            <div>
              <div class="agent-title-row">
                <span class="agent-title-text">ระบบวิเคราะห์และตรวจสอบตารางสอบ</span>
                <span class="agent-status-beacon" title="พร้อมทำงาน (Offline Local Engine)"></span>
                <span class="agent-tag-copilot">v2.0</span>
              </div>
              <div class="agent-sub-text">
                ประมวลผลภายในศูนย์สอบ (Local Engine) • สอดคล้องตามมาตรฐานความปลอดภัย PDPA
              </div>
            </div>
          </div>

          <!-- Topbar Telemetry Status Chips -->
          <div class="agent-header-telemetry">
            <div class="agent-telemetry-pill" data-quick-prompt="วิเคราะห์สุขภาพและความสมบูรณ์ของตารางปัจจุบันหน่อย" title="คลิกเพื่อให้ AI วิเคราะห์สุขภาพตาราง">
              <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background: ${val.isValid && completeness === 100 ? '#86efac' : '#fca5a5'}; margin-right:4px;"></span>
              <span>ตาราง: <strong>${val.isValid && completeness === 100 ? '100% สมบูรณ์' : `${completeness}% (${val.errorCount} ข้อผิด)`}</strong></span>
            </div>

            <div class="agent-telemetry-pill" data-quick-prompt="จัดตารางคุมสอบอัตโนมัติให้หน่อย" title="คลิกเพื่อให้ AI จัดการตำแหน่งที่ยังว่าง">
              <span>จัดแล้ว: <strong>${assignedSlots}/${totalRequiredSlots}</strong></span>
            </div>

            <div class="agent-telemetry-pill" data-quick-prompt="โครงการนี้ต้องใช้ผู้คุมสอบขั้นต่ำกี่คน?" title="คลิกเพื่อให้ AI วิเคราะห์ความจุบุคลากร">
              <span>บุคลากร: <strong>${totalProctors} คน</strong> (ขั้นต่ำ ${minCalc.minProctorsNeeded})</span>
            </div>

            <div class="agent-telemetry-pill" data-quick-prompt="การเกลี่ยภาระงานของผู้คุมสอบยุติธรรมและสมดุลแค่ไหน?" title="คลิกเพื่อให้ AI วิเคราะห์ความยุติธรรม SD">
              <span>SD: <strong>${sdWorkload}</strong></span>
            </div>

            <div class="agent-header-actions">
              <button class="btn btn-secondary btn-sm" id="btn-clear-chat" style="padding: 4px 10px; font-size: 11px; background: rgba(255,255,255,0.1); color: white; border: 1px solid rgba(255,255,255,0.2); border-radius: 8px;" title="ล้างประวัติการสนทนา">
                ล้างแชท
              </button>
            </div>
          </div>
        </div>

        <!-- Scrollable Messages Area -->
        <div class="agent-chat-messages" id="agent-messages-box">
          <div class="agent-messages-inner">
            ${isInitialChat ? `
              <!-- ChatGPT / Claude Style Welcome Hero & Prompt Cards -->
              <div class="agent-hero-card-container">
                <div class="agent-hero-logo">${icon('shield', 28)}</div>
                <div class="agent-hero-title">สวัสดีครับ มีอะไรให้ ProctorAI ช่วยจัดตารางวันนี้?</div>
                <div class="agent-hero-subtitle">
                  ระบบวิเคราะห์และตรวจสอบความสมบูรณ์ของตารางคุมสอบ คำนวณผู้คุมขั้นต่ำ และเกลี่ยภาระงานตามระเบียบ ก.พ. (100% Local Offline)
                </div>

                <!-- 4 Quick Starter Prompt Cards (2x2 Grid) -->
                <div class="agent-hero-grid">
                  <div class="agent-hero-prompt-card" data-quick-prompt="วิเคราะห์สุขภาพและความสมบูรณ์ของตารางปัจจุบันหน่อย">
                    <div class="agent-hero-card-icon">${icon('check-circle', 20)}</div>
                    <div class="agent-hero-card-content">
                      <div class="agent-hero-card-title">
                        <span>ตรวจสุขภาพตาราง (Audit)</span>
                        <span style="opacity: 0.5; font-size: 12px;">→</span>
                      </div>
                      <div class="agent-hero-card-desc">สแกนหาข้อผิดพลาดตามกฎ H1-H8, ตรวจห้องว่าง และวิเคราะห์ความพร้อม</div>
                    </div>
                  </div>

                  <div class="agent-hero-prompt-card" data-quick-prompt="จัดตารางคุมสอบอัตโนมัติให้หน่อย">
                    <div class="agent-hero-card-icon">${icon('refresh', 20)}</div>
                    <div class="agent-hero-card-content">
                      <div class="agent-hero-card-title">
                        <span>จัดตารางอัตโนมัติ (AI Solver)</span>
                        <span style="opacity: 0.5; font-size: 12px;">→</span>
                      </div>
                      <div class="agent-hero-card-desc">สั่งรัน AI Constraint Solver จัดตำแหน่งที่เหลือ พร้อมเกลี่ยภาระงานให้เท่าเทียม</div>
                    </div>
                  </div>

                  <div class="agent-hero-prompt-card" data-quick-prompt="โครงการนี้ต้องใช้ผู้คุมสอบขั้นต่ำกี่คน?">
                    <div class="agent-hero-card-icon">${icon('users', 20)}</div>
                    <div class="agent-hero-card-content">
                      <div class="agent-hero-card-title">
                        <span>คำนวณผู้คุมขั้นต่ำ (Capacity)</span>
                        <span style="opacity: 0.5; font-size: 12px;">→</span>
                      </div>
                      <div class="agent-hero-card-desc">วิเคราะห์จำนวนผู้คุมสอบขั้นต่ำที่ต้องใช้ และชี้เป้าช่วงเวลาที่เป็นคอขวด</div>
                    </div>
                  </div>

                  <div class="agent-hero-prompt-card" data-quick-prompt="ถ้ามีผู้คุมลาป่วยกะทันหัน ระบบมีแนวทางรับมืออย่างไร?">
                    <div class="agent-hero-card-icon"></div>
                    <div class="agent-hero-card-content">
                      <div class="agent-hero-card-title">
                        <span>รับมือผู้คุมลาฉุกเฉิน (Substitute)</span>
                        <span style="opacity: 0.5; font-size: 12px;">→</span>
                      </div>
                      <div class="agent-hero-card-desc">ค้นหาตัวแทนที่มีคุณสมบัติเหมาะสม ไม่ติดคุมสอบ และไม่ผิดกฎ H1-H8</div>
                    </div>
                  </div>
                </div>
              </div>
            ` : ''}

            <!-- Conversation Messages Stream -->
            ${this.aiAgent.chatHistory.map(m => `
              <div class="agent-message-row ${m.sender}">
                <div class="agent-msg-avatar" title="${m.sender === 'agent' ? 'ProctorAI Agent' : (appState.currentUser?.name || 'คุณ')}">
                  ${m.sender === 'agent' ? 'AI' : 'ผู้ใช้'}
                </div>
                <div class="agent-bubble ${m.sender}">
                  <div class="agent-bubble-meta">
                    <strong>${m.sender === 'agent' ? 'ProctorAI' : (appState.currentUser?.name || 'คุณ')}</strong>
                    <span>• ${formatThaiTime(m.timestamp)}</span>
                  </div>
                  <div class="agent-msg-content" style="line-height: 1.65;">
                    ${this.formatAgentMarkdown(m.message)}
                  </div>
                  ${m.actions && m.actions.length > 0 ? `
                    <div class="agent-actions-box">
                      ${m.actions.map(act => `
                        <button class="agent-action-btn" data-agent-prompt="${act.prompt || ''}" data-agent-action="${act.actionId || ''}">
                          <span>${act.label}</span>
                          <span style="opacity: 0.5; font-size: 11px;">→</span>
                        </button>
                      `).join('')}
                    </div>
                  ` : ''}
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Bottom Floating Input Dock -->
        <div class="agent-chat-footer">
          <div class="agent-footer-inner">
            <!-- Suggestion Chips -->
            <div class="agent-quick-prompts">
              <span style="font-size: 11.5px; color: var(--text-muted); font-weight: 700; margin-right: 2px;">แนะนำ:</span>
              <button class="agent-prompt-chip" data-quick-prompt="วิเคราะห์สุขภาพและความสมบูรณ์ของตารางปัจจุบันหน่อย">ตรวจสุขภาพตาราง</button>
              <button class="agent-prompt-chip" data-quick-prompt="จัดตารางคุมสอบอัตโนมัติให้หน่อย">สั่งจัดตารางอัตโนมัติ</button>
              <button class="agent-prompt-chip" data-quick-prompt="โครงการนี้ต้องใช้ผู้คุมสอบขั้นต่ำกี่คน?">คำนวณผู้คุมขั้นต่ำ</button>
              <button class="agent-prompt-chip" data-quick-prompt="ถ้ามีผู้คุมลาป่วยกะทันหัน ระบบมีแนวทางรับมืออย่างไร?"> แนะนำคนลากะทันหัน</button>
              <button class="agent-prompt-chip" data-quick-prompt="การเกลี่ยภาระงานของผู้คุมสอบยุติธรรมและสมดุลแค่ไหน?">วิเคราะห์การเกลี่ยงาน</button>
              <button class="agent-prompt-chip" data-quick-prompt="สรุปกฎข้อบังคับเด็ดขาด H1 ถึง H8 ให้ฟังหน่อย">อธิบายกฎ H1-H8</button>
              <button class="agent-prompt-chip" data-quick-prompt="ระบบนี้เป็น Open Source อย่างไร และมีสิทธิ์การใช้งานแบบไหน?">สิทธิ์ Open Source (MIT)</button>
            </div>

            <!-- Capsule Input Form -->
            <form id="form-agent-chat" class="agent-input-dock">
              <span style="font-size: 14px; color: var(--primary-500); margin-left: 2px; display: inline-flex; align-items: center;">${icon('search', 14)}</span>
              <input type="text" id="input-agent-chat" class="agent-input-field" placeholder="พิมพ์คำถาม หรือสั่งการ ProctorAI (เช่น 'ตรวจสุขภาพตาราง', 'ใครว่างวันที่ 24 บ้าง', 'คำนวณผู้คุมขั้นต่ำ')..." autocomplete="off" required>
              <button type="submit" class="agent-send-btn" title="ส่งคำสั่ง (Enter)">
                ↑
              </button>
            </form>

            <div class="agent-disclaimer">
              ProctorAI ประมวลผลบนเครื่องของคุณแบบ Local 100% • ปลอดภัย ข้อมูลไม่รั่วไหล • MIT License
            </div>
          </div>
        </div>
      </div>
    `;
  }

  formatAgentMarkdown(text) {
    if (!text) return '';
    return text
      .replace(/`([^`]+)`/g, '<code style="background: rgba(168,85,247,0.12); color: var(--primary-700); padding: 2px 6px; border-radius: 4px; font-size: 12px; font-family: monospace; font-weight: 600;">$1</code>')
      .replace(/^### (.*$)/gim, '<div style="margin: 12px 0 6px 0; font-size: 15px; color: var(--primary-700); font-weight: 800; display: flex; align-items: center; gap: 6px;">$1</div>')
      .replace(/^## (.*$)/gim, '<div style="margin: 14px 0 8px 0; font-size: 16px; color: var(--text-main); font-weight: 800; display: flex; align-items: center; gap: 6px;">$1</div>')
      .replace(/\*\*(.*?)\*\*/g, '<strong style="color: var(--text-main); font-weight: 700;">$1</strong>')
      .replace(/\*(.*?)\*/g, '<em style="color: var(--text-muted);">$1</em>')
      .replace(/^• (.*$)/gim, '<div style="margin: 3px 0 3px 12px; display: flex; align-items: flex-start; gap: 6px;"><span style="color: var(--primary-500); font-weight: bold;">•</span><div>$1</div></div>')
      .replace(/^\- (.*$)/gim, '<div style="margin: 3px 0 3px 12px; display: flex; align-items: flex-start; gap: 6px;"><span style="color: var(--accent-500); font-weight: bold;">-</span><div>$1</div></div>')
      .replace(/\n\n/g, '<div style="height: 10px;"></div>')
      .replace(/\n/g, '<br>');
  }


  };
  const proto = Mixin.prototype;
  for (const key of Object.getOwnPropertyNames(proto)) {
    if (key !== 'constructor') {
      Object.defineProperty(AppViewClass.prototype, key, Object.getOwnPropertyDescriptor(proto, key));
    }
  }
}
