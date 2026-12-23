/**
 * Rooms Management, Seating & Building 17 Blueprint Views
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

export function installRoomsViews(AppViewClass) {
  const Mixin = class {
  // --- 7.2.2 หน้าจัดการห้องสอบ (แยกเป็นเมนูอิสระ) ---
  renderRoomsPage() {
    this.roomsSubTab = this.roomsSubTab || 'seating-grid';
    this.blueprintFloor = this.blueprintFloor || 1;

    const totalCapacity = (appState.rooms || []).reduce((s, r) => s + (r.isActive !== false ? (r.capacity || 0) : 0), 0);

    return `
      <!-- แถบสลับหน้าย่อย 4 แท็บ สไตล์เดียวกับหน้าแดชบอร์ดและข้อมูลพื้นฐาน -->
      <div style="display: flex; flex-direction: column; gap: 8px; margin-bottom: 16px;">
        <div class="rooms-subtab-bar app-subtab-bar">
          <button type="button" class="btn btn-sm app-subtab-btn ${this.roomsSubTab === 'seating-grid' ? 'btn-primary is-active' : 'btn-secondary'}" id="btn-subtab-rooms-seating">
            ผังห้องสอบและที่นั่ง
          </button>
          <button type="button" class="btn btn-sm app-subtab-btn ${this.roomsSubTab === 'table' ? 'btn-primary is-active' : 'btn-secondary'}" id="btn-subtab-rooms-table">
            ตารางห้องสอบ (${appState.rooms.length} ห้อง)
          </button>
          <button type="button" class="btn btn-sm app-subtab-btn ${this.roomsSubTab === 'blueprint' ? 'btn-primary is-active' : 'btn-secondary'}" id="btn-subtab-rooms-blueprint">
            ผังอาคาร 17
          </button>
          <button type="button" class="btn btn-sm app-subtab-btn ${this.roomsSubTab === 'directory' ? 'btn-primary is-active' : 'btn-secondary'}" id="btn-subtab-rooms-directory">
            สารบบอาคาร 17 (Directory)
          </button>
        </div>
      </div>

      ${this.renderRoomsSubTabContent()}
    `;
  }

  renderRoomsSubTabContent() {
    switch (this.roomsSubTab) {
      case 'seating-grid':
        return this.renderRoomsSeatingGridView();
      case 'table':
        return this.renderRoomsTableView();
      case 'blueprint':
        return this.renderRoomsBlueprintView();
      case 'directory':
        return this.renderBuildingDirectoryTable();
      default:
        return this.renderRoomsSeatingGridView();
    }
  }

    // --- มุมมองที่ 1: ผังห้องสอบและที่นั่ง (10 ห้องมาตรฐาน แถวละ 5 ห้อง พร้อมปุ่มจัดการและพิมพ์บัตร 8 ที่นั่ง/A4) ---
  renderRoomsSeatingGridView() {
    // ปรับปรุงลำดับเลขที่นั่งของทุกห้องที่เปิดสอบให้นับต่อเนื่องกันอัตโนมัติ (ไม่แหว่ง ไม่ทับซ้อน)
    const sortedRooms = [...(appState.rooms || [])].sort((a, b) => {
      const codeA = a.roomCode || a.code || a.id;
      const codeB = b.roomCode || b.code || b.id;
      return codeA.localeCompare(codeB, undefined, { numeric: true });
    });

    let curSeqSeat = sortedRooms.length > 0 && sortedRooms[0].seatStart ? sortedRooms[0].seatStart : 1;
    sortedRooms.forEach(r => {
      if (r.isActive !== false) {
        const rDis = (r.disabledSeats || []).length;
        const effectiveSeats = rDis > 0 ? Math.max(0, (r.capacity || 0) - rDis) : (r.capacity || 0);
        r.seatStart = curSeqSeat;
        r.seatEnd = curSeqSeat + effectiveSeats - 1;
        curSeqSeat = r.seatEnd + 1;
      } else {
        r.seatStart = 0;
        r.seatEnd = 0;
      }
    });

    const activeRooms = (appState.rooms || []).filter(r => r.isActive !== false);
    const totalCapacity = activeRooms.reduce((s, r) => s + (r.capacity || 0), 0);
    const totalUsableCapacity = activeRooms.reduce((s, r) => s + Math.max(0, (r.capacity || 0) - ((r.disabledSeats || []).length)), 0);
    const totalDisabledSeats = activeRooms.reduce((s, r) => s + ((r.disabledSeats || []).length), 0);
    const totalProctorsNeeded = activeRooms.reduce((s, r) => s + ((r.capacity || 0) >= 70 ? 3 : 2), 0);
    const minSeat = activeRooms.length > 0 ? (activeRooms[0].seatStart || 1) : 1;
    const maxSeat = activeRooms.length > 0 ? (activeRooms[activeRooms.length - 1].seatEnd || totalCapacity) : totalCapacity;

    return `
      <!-- หัวข้อและปุ่มคำสั่งหลัก -->
      <div class="card" style="margin-bottom: 16px;">
        <div class="card-body" style="padding: 16px 20px;">
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px;">
            <div>
              <div style="display: flex; align-items: center; gap: 8px;">
                <span style="display: inline-flex; color: var(--text-muted);">${icon('room', 20)}</span>
                <h2 style="margin: 0; font-size: 18px; font-weight: 800; color: var(--text-main);">
                  ห้องสอบและผังที่นั่ง (10 ห้องสอบมาตรฐาน)
                </h2>
              </div>
              <div style="font-size: 13px; color: var(--text-muted); margin-top: 4px;">
                ศูนย์สอบมหาวิทยาลัยราชภัฏบุรีรัมย์ อาคารนวัตปัญญา • รองรับการปรับเพิ่ม/ลดที่นั่งและเลื่อนลำดับเลขที่นั่งสอบอัตโนมัติ
              </div>
            </div>

            <!-- ปุ่มคำสั่ง 3 ปุ่ม -->
            <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">
              <button type="button" class="btn btn-secondary btn-sm" id="btn-reset-standard-capacity" style="font-weight: 600; padding: 6px 14px; font-size: 12.5px; border-radius: 6px; cursor: pointer;">
                ↺ คืนค่าผังมาตรฐาน (520 ที่นั่ง)
              </button>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-open-capacity-modal" style="background-color: var(--brand-gold, #E5A823) !important; color: var(--brand-purple, #3B1F54) !important; font-weight: 700; border: 1px solid #D97706 !important; padding: 6px 14px; font-size: 12.5px; border-radius: 6px; cursor: pointer; box-shadow: 0 1px 3px rgba(217,119,6,0.25);">
                ปรับความจุ / เลื่อนเลขที่นั่งสอบ
              </button>
              <button type="button" class="btn btn-primary btn-sm" id="btn-print-seat-slips" style="background-color: var(--brand-purple, #3B1F54) !important; color: #FFFFFF !important; font-weight: 700; border: 1px solid var(--brand-purple, #3B1F54) !important; padding: 6px 14px; font-size: 12.5px; border-radius: 6px; cursor: pointer; box-shadow: 0 1px 3px rgba(59,31,84,0.25);">
                ${icon('print', 14)} พิมพ์บัตรประจำตัวที่นั่งสอบ
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 4 KPI Stat Cards (คลิกดูรายละเอียดแต่ละกล่องได้ + ไฮไลต์ชัดว่ากำลังดูกล่องไหนอยู่) -->
      ${(() => {
        const rk = this.roomKpiFilter || 'all';
        const largeRooms = sortedRooms.filter(r => (r.capacity || 0) >= 70);
        const normalRooms = sortedRooms.filter(r => (r.capacity || 0) < 70);
        return `
          <div class="unified-kpi-grid" style="margin-bottom: 14px;">
            <div class="card unified-kpi-card ${rk === 'all' ? 'is-active' : ''}" data-room-kpi="all" role="button" tabindex="0" aria-pressed="${rk === 'all'}" title="คลิกเพื่อดูห้องสอบที่เปิดใช้ทั้งหมด 10 ห้อง" style="border-left: 4px solid var(--brand-purple, #3B1F54);">
              <div class="card-body" style="padding: 14px 16px;">
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                  <span style="font-size: 12px; color: var(--text-muted); font-weight: 700;">จำนวนห้องสอบที่เปิดใช้</span>
                  ${rk === 'all' ? `<span class="kpi-active-eye" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : `<span style="font-size: 11px; font-weight: 600; color: var(--brand-purple, #3B1F54);">ดูทั้งหมด →</span>`}
                </div>
                <div style="font-size: 22px; font-weight: 800; color: var(--text-main); margin-top: 4px;">
                  ${activeRooms.length} / ${appState.rooms.length} <span style="font-size: 13px; font-weight: 600; color: var(--text-muted);">ห้อง</span>
                </div>
              </div>
            </div>

            <div class="card unified-kpi-card is-accent-green ${rk === 'capacity' ? 'is-active' : ''}" data-room-kpi="capacity" role="button" tabindex="0" aria-pressed="${rk === 'capacity'}" title="คลิกเพื่อดูสรุปความจุที่นั่งพร้อมใช้ของแต่ละห้อง" style="border-left: 4px solid #15803D;">
              <div class="card-body" style="padding: 14px 16px;">
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                  <span style="font-size: 12px; color: #15803D; font-weight: 700;">ความจุที่นั่งสอบรวม (พร้อมใช้)</span>
                  ${rk === 'capacity' ? `<span class="kpi-active-eye is-green" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : `<span style="font-size: 11px; font-weight: 600; color: #15803D;">ดูความจุ →</span>`}
                </div>
                <div style="font-size: 22px; font-weight: 800; color: #15803D; margin-top: 4px;">
                  ${totalDisabledSeats > 0 ? `${totalUsableCapacity} <span style="font-size: 13px; font-weight: 600; color: var(--text-muted);">/ ${totalCapacity} ที่</span>` : `${totalCapacity} <span style="font-size: 13px; font-weight: 600; color: var(--text-muted);">ที่นั่ง</span>`}
                </div>
                ${totalDisabledSeats > 0 ? `<div style="font-size: 11px; color: #DC2626; font-weight: 600; margin-top: 2px;">(ปิดที่นั่ง/ชำรุด ${totalDisabledSeats} ที่นั่ง)</div>` : ''}
              </div>
            </div>

            <div class="card unified-kpi-card ${rk === 'seats' ? 'is-active' : ''}" data-room-kpi="seats" role="button" tabindex="0" aria-pressed="${rk === 'seats'}" title="คลิกเพื่อดูช่วงเลขที่นั่งต่อเนื่องของแต่ละห้อง (1–520)" style="border-left: 4px solid #6E4990;">
              <div class="card-body" style="padding: 14px 16px;">
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                  <span style="font-size: 12px; color: var(--brand-purple, #3B1F54); font-weight: 700;">ช่วงเลขที่นั่งสอบทั้งหมด</span>
                  ${rk === 'seats' ? `<span class="kpi-active-eye" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : `<span style="font-size: 11px; font-weight: 600; color: var(--brand-purple, #3B1F54);">ดูช่วงเลข →</span>`}
                </div>
                <div style="font-size: 22px; font-weight: 800; color: var(--brand-purple, #3B1F54); margin-top: 4px;">
                  ${minSeat} - ${maxSeat}
                </div>
              </div>
            </div>

            <div class="card unified-kpi-card is-accent-gold ${rk === 'proctors' ? 'is-active' : ''}" data-room-kpi="proctors" role="button" tabindex="0" aria-pressed="${rk === 'proctors'}" title="คลิกเพื่อดูสรุปอัตรากำลังกรรมการคุมสอบรายห้อง (2–3 คน/ห้อง)" style="border-left: 4px solid #D97706;">
              <div class="card-body" style="padding: 14px 16px;">
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                  <span style="font-size: 12px; color: #B45309; font-weight: 700;">กรรมการคุมสอบที่ต้องใช้</span>
                  ${rk === 'proctors' ? `<span class="kpi-active-eye is-gold" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : `<span style="font-size: 11px; font-weight: 600; color: #B45309;">ดูอัตรากำลัง →</span>`}
                </div>
                <div style="font-size: 22px; font-weight: 800; color: #B45309; margin-top: 4px;">
                  ${totalProctorsNeeded} <span style="font-size: 13px; font-weight: 600; color: var(--text-muted);">คน</span>
                </div>
              </div>
            </div>
          </div>

          ${rk !== 'all' ? `
            <div class="card" style="margin-bottom: 16px; border-left: 4px solid ${rk === 'capacity' ? '#15803D' : (rk === 'proctors' ? '#D97706' : 'var(--brand-purple, #3B1F54)')}; background: var(--bg-surface-elevated, #FAF9FC);">
              <div class="card-body" style="padding: 12px 16px; display: flex; flex-direction: column; gap: 10px;">
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
                  <div style="font-size: 13.5px; font-weight: 700; color: var(--text-main);">
                    ${rk === 'capacity' ? `รายละเอียดความจุที่นั่งพร้อมใช้รายห้อง (พร้อมใช้ ${totalUsableCapacity} / รวม ${totalCapacity} ที่นั่ง${totalDisabledSeats > 0 ? ` • ปิด/ชำรุด ${totalDisabledSeats} ที่` : ''})` : ''}
                    ${rk === 'seats' ? `ตารางช่วงเลขที่นั่งต่อเนื่องทั้ง 10 ห้อง (${minSeat} – ${maxSeat}) — คลิกชื่อห้องเพื่อเปิดผังที่นั่ง` : ''}
                    ${rk === 'proctors' ? `สรุปอัตรากำลังกรรมการคุมสอบรายห้อง: ห้องปกติ ${normalRooms.length} ห้อง (2 คน/ห้อง) + ห้องใหญ่ ${largeRooms.length} ห้อง (3 คน/ห้อง) = รวม ${totalProctorsNeeded} คน/รอบ` : ''}
                  </div>
                  <button type="button" class="btn btn-secondary btn-sm" data-room-kpi="all" style="font-size: 12px; padding: 4px 10px;">แสดงมุมมองรวมทั้งหมด</button>
                </div>
                <div style="display: flex; flex-wrap: wrap; gap: 8px;">
                  ${sortedRooms.map((rm, rIdx) => {
                    const rmDis = (rm.disabledSeats || []).length;
                    const rmUsable = Math.max(0, (rm.capacity || 0) - rmDis);
                    const rmProctors = (rm.capacity || 0) >= 70 ? 3 : 2;
                    const rmCode = rm.roomCode || rm.code || rm.name;
                    const detailText = rk === 'capacity'
                      ? `${rmUsable}/${rm.capacity || 0} ที่${rmDis > 0 ? ` (ปิด ${rmDis})` : ''}`
                      : (rk === 'seats'
                        ? `เลขที่นั่ง ${rm.seatStart || 1}–${rm.seatEnd || rm.capacity || 0}`
                        : `คุม ${rmProctors} คน${rmProctors === 3 ? ' (ห้องใหญ่)' : ''}`);
                    return `
                      <button type="button" class="btn-open-room-floorplan" data-action="open-room-floorplan" data-room-id="${this.escapeHtml(rm.id)}" style="display: inline-flex; align-items: center; gap: 6px; padding: 6px 11px; border-radius: 8px; border: 1px solid ${rk === 'proctors' && rmProctors === 3 ? '#F59E0B' : 'var(--border-subtle)'}; background: ${rk === 'proctors' && rmProctors === 3 ? '#FFFBEB' : 'var(--bg-surface)'}; cursor: pointer; font-size: 12px; color: var(--text-main);">
                        <strong style="color: var(--brand-purple, #3B1F54);">ห้อง ${rIdx + 1} (${this.escapeHtml(rmCode)})</strong>
                        <span style="color: var(--text-muted);">${this.escapeHtml(detailText)}</span>
                      </button>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>
          ` : ''}
        `;
      })()}

      <!-- ผังการ์ดห้องสอบ จัดแบบ แถวละ 5 ห้อง (2 แถว x 5 คอลัมน์) ตามผังเดิมและสเปกจริง -->
      <div style="display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 14px; margin-bottom: 24px;" class="room-grid-5-col">
        ${sortedRooms.map((r, idx) => {
          const pCount = (r.capacity || 0) >= 70 ? 3 : 2;
          const isLarge = (r.capacity || 0) >= 70;
          const isActive = r.isActive !== false;
          
          let layoutDesc = 'บล็อกคอลัมน์มาตรฐาน';
          if (r.layoutType === 'trapezoid-rows' || (r.capacity || 0) >= 70) {
            layoutDesc = 'สโลปใหญ่ทรงพัด (6 แถว)';
          } else if (r.layoutType === 'staggered-rows') {
            layoutDesc = 'ผังสับหว่างแนวนอน (6 แถว)';
          } else if (r.layoutType === 'grid-rows') {
            layoutDesc = 'ผังแนวนอน (5 แถว)';
          } else if (r.blocks && r.blocks.length > 0) {
            layoutDesc = `${r.blocks.length} บล็อก (${r.blocks.map(b => b.name.replace(/\s*\(แถว.*?\)/, '')).join('-')})`;
          }

          const disabledCount = (r.disabledSeats || []).length;
          const accessibleCount = (r.accessibleSeats || []).length;
          const usableCap = Math.max(0, (r.capacity || 0) - disabledCount);

          return `
            <div class="card room-card-item btn-open-room-floorplan" data-action="open-room-floorplan" data-room-id="${r.id}" style="border: 1px solid var(--border-subtle); border-radius: 10px; padding: 14px; display: flex; flex-direction: column; justify-content: space-between; background: var(--bg-surface); transition: all 0.2s ease; cursor: pointer; box-shadow: 0 1px 3px rgba(0,0,0,0.04); ${!isActive ? 'opacity: 0.5; filter: grayscale(0.6);' : ''}">
              <div>
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; flex-wrap: wrap; gap: 4px;">
                  <div style="display: flex; gap: 4px; align-items: center;">
                    <span class="badge" style="background: #F1F5F9; color: #475569; font-weight: 700; font-size: 11px; padding: 2px 7px;">ชั้น ${r.floor || 1}</span>
                    <span class="badge" style="${pCount === 3 ? 'background: #FEF3C7; color: #92400E; border: 1px solid #FCD34D;' : 'background: #ECFDF5; color: #15803D; border: 1px solid #A7F3D0;'} font-size: 11px; font-weight: 700; padding: 2px 7px;">กรรมการ ${pCount} คน</span>
                  </div>
                  <div style="display: flex; gap: 4px; align-items: center;">
                    ${disabledCount > 0 ? `<span class="badge" style="background: #FEE2E2; color: #991B1B; font-weight: 700; font-size: 10.5px; padding: 2px 6px;">ปิด ${disabledCount} ที่</span>` : ''}
                    ${accessibleCount > 0 ? `<span class="badge" style="background: #DBEAFE; color: #1E40AF; font-weight: 700; font-size: 10.5px; padding: 2px 6px;">ที่นั่งพิเศษ ${accessibleCount} ที่</span>` : ''}
                  </div>
                </div>
                <div style="display: flex; align-items: baseline; justify-content: space-between; gap: 4px; margin-bottom: 2px;">
                  <div style="font-size: 16px; font-weight: 800; color: var(--text-main);">
                    ห้อง ${r.roomCode || r.code || r.id}
                  </div>
                  <div style="font-size: 12px; font-weight: 700; color: var(--primary-700); text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                    ${r.officialName || ''}
                  </div>
                </div>
                <div style="font-size: 11px; color: var(--text-muted); margin-bottom: 8px;">
                  ห้องสอบที่ ${r.roomNumber || (idx + 1)} • โต๊ะลงทะเบียนที่ ${r.roomNumber || (idx + 1)}
                </div>
                <div style="border-top: 1px solid var(--border-subtle); padding-top: 8px; display: flex; flex-direction: column; gap: 6px;">
                  <div style="display: flex; justify-content: space-between; align-items: center; font-size: 12px;">
                    <span style="color: var(--text-muted); white-space: nowrap;">ความจุที่นั่ง:</span>
                    <strong style="color: var(--text-main); font-weight: 700; white-space: nowrap;">
                      ${disabledCount > 0 ? `<span style="color: #15803D;">${usableCap}</span> / ${r.capacity || 0} ที่` : `${r.capacity || 0} ที่นั่ง`}
                    </strong>
                  </div>
                  <div style="display: flex; justify-content: space-between; align-items: center; font-size: 12px;">
                    <span style="color: var(--text-muted); white-space: nowrap;">ช่วงเลขที่นั่ง:</span>
                    <strong style="color: var(--primary-700); font-weight: 700; white-space: nowrap;">${r.seatStart || 1} - ${r.seatEnd || r.capacity}</strong>
                  </div>
                  <div style="display: flex; justify-content: space-between; align-items: center; font-size: 12px;">
                    <span style="color: var(--text-muted); white-space: nowrap;">รูปแบบผัง:</span>
                    <span style="color: #475569; font-size: 11px; text-align: right; max-width: 62%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${layoutDesc}">${layoutDesc}</span>
                  </div>
                </div>
              </div>
              <button type="button" class="btn btn-secondary btn-sm btn-open-room-floorplan" data-action="open-room-floorplan" data-room-id="${r.id}" style="width: 100%; margin-top: 10px; justify-content: center; font-size: 12px; font-weight: 600; border-radius: 6px; padding: 6px 10px; background: #FFFFFF; border: 1px solid var(--border-subtle);">
                ⊞ ดูและปรับแต่งผังที่นั่ง
              </button>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  // --- มุมมองที่ 2: ผังอาคาร 17 (เวกเตอร์ SVG คมชัด เอาเฉพาะผัง ไม่เอาตัวหนังสือหัวเรื่อง) ---
  renderRoomsBlueprintView() {
    this.blueprintFloor = this.blueprintFloor || 1;
    return `
      <div class="card" style="margin-bottom: 20px;">
        <div class="card-body" style="padding: 16px 20px;">
          <!-- Floor Switcher inside Blueprint tab -->
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; flex-wrap: wrap; gap: 10px;">
            <div style="display: inline-flex; background: var(--bg-surface-elevated, #F1F5F9); padding: 4px; border-radius: 8px; border: 1px solid var(--border-subtle); gap: 6px;">
              <button type="button" class="btn btn-sm btn-select-blueprint-floor ${this.blueprintFloor === 1 ? 'btn-primary' : 'btn-secondary'}" data-floor="1" style="${this.blueprintFloor === 1 ? 'background-color: var(--brand-purple, #3B1F54) !important; color: #FFFFFF !important; font-weight: 700;' : 'background-color: transparent !important; color: var(--text-main); font-weight: 600; border: none;'} padding: 6px 14px; font-size: 13px; border-radius: 6px; cursor: pointer;">
                ผังอาคาร 17 ชั้น 1 (ห้องสอบ 1 - 4)
              </button>
              <button type="button" class="btn btn-sm btn-select-blueprint-floor ${this.blueprintFloor === 2 ? 'btn-primary' : 'btn-secondary'}" data-floor="2" style="${this.blueprintFloor === 2 ? 'background-color: var(--brand-purple, #3B1F54) !important; color: #FFFFFF !important; font-weight: 700;' : 'background-color: transparent !important; color: var(--text-main); font-weight: 600; border: none;'} padding: 6px 14px; font-size: 13px; border-radius: 6px; cursor: pointer;">
                ผังอาคาร 17 ชั้น 2 (ห้องสอบ 5 - 10)
              </button>
            </div>
            <div style="font-size: 12.5px; color: var(--text-muted); display: flex; align-items: center; gap: 14px; flex-wrap: wrap;">
              <span style="display: inline-flex; align-items: center; gap: 6px;">
                <span style="display: inline-block; width: 14px; height: 14px; background: #EDE9FE; border: 1.5px solid #7C3AED; border-radius: 3px;"></span>
                <span style="color: var(--brand-purple, #3B1F54); font-weight: 600;">ห้องสอบ CBT (คลิกดูผังที่นั่ง)</span>
              </span>
              <span style="display: inline-flex; align-items: center; gap: 6px;">
                <span style="display: inline-block; width: 14px; height: 14px; background: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 3px;"></span>
                <span>ห้องทั่วไป (คลิกดูชื่อห้อง)</span>
              </span>
            </div>
          </div>

          <!-- Native SVG Blueprint render (เอาแค่ผัง ไม่เอาตัวหนังสือหัวเรื่อง) -->
          ${this.blueprintFloor === 2 ? this.renderFloor2Blueprint() : this.renderFloor1Blueprint()}
        </div>
      </div>
    `;
  }

  // --- มุมมองที่ 3: ตารางข้อมูลห้องสอบ (เครื่องมือเพิ่ม/นำเข้า/ส่งออก และตาราง) ---
  renderRoomsTableView() {
    return `
      <!-- แถบเครื่องมือจัดการห้องสอบ -->
      <div class="master-header-controls">
        <div class="master-subtabs-row">
          <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="display: inline-flex; color: var(--text-muted);">${icon('building', 20)}</span>
              <div>
                <h3 style="margin: 0; font-size: 16px; font-weight: 700; color: var(--text-main);">จัดการข้อมูลห้องสอบ (${appState.rooms.length} ห้อง)</h3>
                <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
                  ศูนย์สอบ CBT อาคาร 17 • ความจุรวม ${appState.rooms.reduce((s, r) => s + (r.capacity || 0), 0)} ที่นั่ง • <span style="color: var(--primary-700); font-weight: 600;">ดับเบิ้ลคลิกที่แถวห้องสอบเพื่อดูรายละเอียดได้ทันที</span>
                </div>
              </div>
            </div>
          </div>
          <div class="master-action-buttons">
            <button class="btn btn-primary btn-sm" id="btn-add-master-item" style="font-weight: 700; box-shadow: 0 2px 8px rgba(124,58,237,0.25);">
              เพิ่มห้องสอบ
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

        <!-- เครื่องมือทดสอบระบบ & Presets (แบบพับเก็บได้ ปิดไว้เป็นค่าเริ่มต้น) -->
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
            <div style="display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 12px; padding: 10px 14px; background: rgba(245, 158, 11, 0.05); border: 1px dashed rgba(245, 158, 11, 0.35); border-radius: var(--radius-md);">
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

      <!-- ตารางข้อมูลห้องสอบ -->
      <div class="card">
        <div class="card-body" style="padding: 0;">
          <div class="table-wrapper" style="border: none;">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="white-space: nowrap;">รหัสห้อง</th>
                  <th>ชื่อห้องสอบ / ชื่อทางการ</th>
                  <th style="white-space: nowrap;">ชั้น</th>
                  <th style="white-space: nowrap;">ความจุ</th>
                  <th style="white-space: nowrap;">เลขที่นั่งสอบ</th>
                  <th style="white-space: nowrap;">ประเภทห้อง</th>
                  <th style="white-space: nowrap;">ที่นั่งพิเศษ</th>
                  <th style="white-space: nowrap;">สถานะ</th>
                  <th style="text-align: center; width: 185px; white-space: nowrap;">การจัดการ</th>
                </tr>
              </thead>
              <tbody>
                ${appState.rooms.map(r => `
                  <tr class="room-table-row" data-id="${r.id}" style="cursor: pointer;" title="ดับเบิ้ลคลิกเพื่อเปิดดูรายละเอียดและผังที่นั่งห้องนี้">
                    <td style="white-space: nowrap;">
                      <button class="btn btn-link btn-sm" data-action="view-room-detail" data-id="${r.id}" style="font-weight: 800; padding: 0; text-decoration: underline;" title="คลิกเพื่อดูรายละเอียดห้องสอบ">
                        ${r.roomCode || r.id}
                      </button>
                    </td>
                    <td>
                      <div style="cursor: pointer;" data-action="view-room-detail" data-id="${r.id}">
                        <strong>${r.name}</strong>
                        ${r.officialName && !r.name.includes(r.officialName) ? `<div style="font-size: 11px; color: var(--text-muted);">${r.officialName}</div>` : ''}
                      </div>
                    </td>
                    <td style="white-space: nowrap;">ชั้น ${r.floor || 1}</td>
                    <td style="white-space: nowrap;">
                      <strong>${(r.disabledSeats || []).length > 0 ? `<span style="color: #15803D;">${(r.capacity || 0) - r.disabledSeats.length}</span> / ${r.capacity}` : `${r.capacity}`}</strong> ที่นั่ง
                      ${(r.disabledSeats || []).length > 0 ? `<div style="font-size: 10.5px; color: #DC2626; font-weight: 700;">(ปิด ${r.disabledSeats.length} ที่)</div>` : ''}
                    </td>
                    <td style="white-space: nowrap;"><span class="badge badge-normal" style="font-weight: 700; color: var(--primary-700);">${r.seatStart && r.seatEnd ? `${r.seatStart} - ${r.seatEnd}` : `${r.capacity} ที่`}</span></td>
                    <td style="white-space: nowrap;"><span class="badge ${r.roomType === 'computer' ? 'badge-primary' : 'badge-normal'}">${r.roomType === 'computer' ? 'CBT' : 'บรรยาย'}</span></td>
                    <td style="white-space: nowrap;">
                      <span class="badge ${r.accessibleForDisabled ? 'badge-success' : 'badge-normal'}">${r.accessibleForDisabled ? 'รองรับ' : 'ไม่รองรับ'}</span>
                      ${(r.accessibleSeats || []).length > 0 ? `<div style="font-size: 10.5px; color: #1E40AF; font-weight: 700; margin-top: 2px;">(ที่นั่งพิเศษ ${r.accessibleSeats.length} ที่)</div>` : ''}
                    </td>
                    <td style="white-space: nowrap;"><span class="badge ${r.isActive !== false ? 'badge-success' : 'badge-danger'}">${r.isActive !== false ? 'เปิดสอบ' : 'ปิด'}</span></td>
                    <td style="text-align: center; white-space: nowrap;">
                      <div style="display: inline-flex; gap: 4px; align-items: center; justify-content: center;">
                        <button class="btn btn-secondary btn-sm" data-action="view-room-detail" data-id="${r.id}" style="padding: 3px 8px; font-size: 12px; font-weight: 600;" title="ดูข้อมูลผังและสเปกห้อง">${icon('eye', 13)} รายละเอียด</button>
                        <button class="btn btn-secondary btn-sm" data-action="print-room-sign" data-id="${r.id}" style="padding: 3px 8px; font-size: 12px;" title="พิมพ์ป้ายติดหน้าห้องสอบ">${icon('print', 13)} ป้ายห้อง</button>
                        <button class="btn btn-secondary btn-sm" data-action="edit-master" data-type="rooms" data-id="${r.id}" style="padding: 3px 7px; font-size: 12px;" title="แก้ไขข้อมูลห้อง" title="แก้ไข" aria-label="แก้ไข">${icon('edit', 13)}</button>
                        <button class="btn btn-danger btn-sm" data-action="delete-master" data-type="rooms" data-id="${r.id}" style="padding: 3px 7px; font-size: 12px;" title="ลบห้องสอบ" title="ลบ" aria-label="ลบ">${icon('trash', 13)}</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }


  renderRoomsContentByMode() {
    if (this.roomsViewMode === 'floor1') {
      return this.renderFloor1Blueprint();
    }
    if (this.roomsViewMode === 'floor2') {
      return this.renderFloor2Blueprint();
    }
    if (this.roomsViewMode === 'directory') {
      return this.renderBuildingDirectoryTable();
    }

    // Default: Table view
    return `
      <table class="data-table">
        <thead>
          <tr>
            <th>รหัสห้อง</th>
            <th>ชื่อห้องสอบ / ชื่อทางการ</th>
            <th>อาคาร / ชั้น</th>
            <th>ความจุ</th>
            <th>เลขที่นั่งสอบ</th>
            <th>ประเภทห้อง</th>
            <th>รองรับคนพิการ</th>
            <th>สถานะ</th>
            <th style="text-align: center; width: 270px;">การจัดการ</th>
          </tr>
        </thead>
        <tbody>
          ${appState.rooms.map(r => `
            <tr>
              <td>
                <button class="btn btn-link btn-sm" data-action="view-room-detail" data-id="${r.id}" style="font-weight: 800; padding: 0; text-decoration: underline;" title="คลิกเพื่อดูรายละเอียดห้องสอบ">
                  ${r.roomCode || r.id}
                </button>
              </td>
              <td>
                <div style="cursor: pointer;" data-action="view-room-detail" data-id="${r.id}">
                  <strong>${r.name}</strong>
                  ${r.officialName && !r.name.includes(r.officialName) ? `<div style="font-size: 11px; color: var(--text-muted);">${r.officialName}</div>` : ''}
                </div>
              </td>
              <td>${r.building} (ชั้น ${r.floor})</td>
              <td><strong>${r.capacity}</strong> ที่นั่ง</td>
              <td><span class="badge badge-normal" style="font-weight: 700; color: var(--primary-700);">${r.seatStart && r.seatEnd ? `${r.seatStart} - ${r.seatEnd}` : `${r.capacity} ที่`}</span></td>
              <td><span class="badge ${r.roomType === 'computer' ? 'badge-primary' : 'badge-normal'}">${r.roomType === 'computer' ? 'CBT คอมพิวเตอร์' : 'ห้องปกติ'}</span></td>
              <td>${r.accessibleForDisabled ? 'รองรับ' : '-'}</td>
              <td><span class="badge ${r.isActive ? 'badge-normal' : 'badge-danger'}">${r.isActive ? 'พร้อมใช้' : 'ปิดปรับปรุง'}</span></td>
              <td style="text-align: center; white-space: nowrap;">
                <button class="btn btn-secondary btn-sm" data-action="view-room-detail" data-id="${r.id}" style="padding: 3px 8px; font-size: 12px; margin-right: 4px;" title="ดูข้อมูลห้อง ผังที่นั่ง สเปก และผู้คุมสอบ">${icon('eye', 13)} รายละเอียด</button>
                <button class="btn btn-primary btn-sm" data-action="view-seating-plan" data-id="${r.id}" style="padding: 3px 8px; font-size: 12px; margin-right: 4px;" title="ดูแผนผังโต๊ะสอบและเลขที่นั่ง">${icon('layout', 13)} ผังที่นั่ง</button>
                <button class="btn btn-secondary btn-sm" data-action="print-room-sign" data-id="${r.id}" style="padding: 3px 8px; font-size: 12px; margin-right: 4px;" title="พิมพ์ป้ายหน้าห้องและผังที่นั่งห้องนี้">ป้ายห้อง</button>
                <button class="btn btn-secondary btn-sm" data-action="edit-master" data-type="rooms" data-id="${r.id}" style="padding: 3px 8px; font-size: 12px;" title="แก้ไข" aria-label="แก้ไข">${icon('edit', 13)}</button>
                <button class="btn btn-danger btn-sm" data-action="delete-master" data-type="rooms" data-id="${r.id}" style="padding: 3px 8px; font-size: 12px;" title="ลบ" aria-label="ลบ">${icon('trash', 13)}</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  renderBlueprintRoomCell(roomCode) {
    return renderBlueprintRoomCell(roomCode, appState);
  }

  renderDirectorySidebar(floor) {
    return renderDirectorySidebar(floor, appState);
  }

  renderFloor1Blueprint() {
    return renderFloor1Blueprint(appState);
  }

  renderFloor2Blueprint() {
    return renderFloor2Blueprint(appState);
  }

  renderBuildingDirectoryTable() {
    return renderBuildingDirectoryTable(appState);
  }

  renderRoomDetailModal(room) {
    return renderRoomDetailModal({
      room,
      subTab: this.roomDetailSubTab,
      appState,
      maskPDPA: this.maskPDPA,
      isVisitor: false,
      highlightSeatNumber: this.activeModal?.highlightSeatNumber ?? null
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
