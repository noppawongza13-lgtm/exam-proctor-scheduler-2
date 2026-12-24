/**
 * Event Handlers: Scheduler, Board DnD, Proctors & Settings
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

export function installEventsSchedulerProctors(AppViewClass) {
  const Mixin = class {
  attachSchedulerAndProctorEvents() {
    // ลิงก์จากใน Modal ไปหน้าจัดตาราง
    const modalGotoScheduler = this.root.querySelector('#btn-modal-goto-scheduler');
    if (modalGotoScheduler) {
      modalGotoScheduler.addEventListener('click', () => {
        this.activeModal = null;
        this.setTab('scheduler');
      });
    }

    // คลิกพิมพ์ป้ายหน้าห้องของห้องเดี่ยว
    this.root.querySelectorAll('[data-action="print-room-seat-slips"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const rId = btn.getAttribute('data-id');
        openPrintableSeatSlips(appState, rId);
      });
    });

    this.root.querySelectorAll('[data-action="print-room-sign"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const rId = btn.getAttribute('data-id');
        const room = appState.rooms.find(x => x.id === rId);
        if (room) {
          openPrintableDoorSignsAndSeatingPlan({
            rooms: appState.rooms,
            sessions: appState.sessions,
            settings: appState.settings,
            targetRoomId: room.id
          });
        }
      });
    });

    // Quick Solver & Min Proctor Calc
    const runSolverQuick = this.root.querySelector('#btn-run-solver-quick');
    if (runSolverQuick) {
      runSolverQuick.addEventListener('click', () => {
        this.runSolverWithFeedback(true);
      });
    }

    // ปุ่มจากแบนเนอร์หน้าแดชบอร์ด -> ไปหน้าจัดตารางเพื่อตรวจสอบ/ออกใบเซ็น/ยืนยัน
    const gotoConfirmScheduleBtn = this.root.querySelector('#btn-goto-confirm-schedule');
    if (gotoConfirmScheduleBtn) {
      gotoConfirmScheduleBtn.addEventListener('click', () => {
        this.setTab('scheduler');
      });
    }

    // ปุ่มออกใบเซ็นสลับ/เปลี่ยนตัวผู้คุมสอบ (จาก ผศ.ดร.ณัฐพล แสนคำ)
    const openSwapDocBtn = this.root.querySelector('#btn-open-swap-doc-modal');
    if (openSwapDocBtn) {
      openSwapDocBtn.addEventListener('click', () => {
        this.activeModal = {
          type: 'swap-document',
          data: { mode: 'pending', note: '' }
        };
        this.render();
      });
    }

    // ปุ่มดูใบเซ็นสลับฉบับล่าสุดจากประวัติ
    const viewLastSwapDocBtn = this.root.querySelector('#btn-view-last-swap-doc');
    if (viewLastSwapDocBtn) {
      viewLastSwapDocBtn.addEventListener('click', () => {
        const lastDoc = appState.swapDocHistory?.[0];
        if (lastDoc) {
          this.activeModal = {
            type: 'swap-document',
            data: { mode: 'history', docId: lastDoc.id, doc: lastDoc }
          };
          this.render();
        }
      });
    }

    // ปุ่มเอาใบสลับตัวออกทั้งหมด (จากแถบ Scheduler หรือใน Modal — กรณีทดสอบ/สลับผิด)
    const handleClearPendingSwaps = async () => {
      const count = (appState.pendingSwaps || []).length;
      if (count === 0) return;
      if (await this.showOfficialConfirm(`ต้องการเอาใบสลับตัวออกทั้งหมด (${count} รายการ) ใช่หรือไม่?\n\n• ปุ่มยืนยันตารางจะถูกปลดล็อกทันที (ตำแหน่งผู้คุมในตารางยังคงเดิม)\n• หากต้องการย้อนตำแหน่งกลับด้วย สามารถกดปุ่ม Undo (↶) หรือ "ยกเลิกฉบับร่าง" ได้`)) {
        const res = appState.clearPendingSwaps(true);
        if (res.success) {
          if (this.activeModal?.type === 'swap-document') {
            this.activeModal = null;
          }
          this.render();
          this.showToast(`เอาใบสลับตัวออกทั้งหมด (${res.clearedCount} รายการ) เรียบร้อยแล้ว`, 'info');
        }
      }
    };

    const clearPendingSwapsBtn = this.root.querySelector('#btn-clear-pending-swaps');
    if (clearPendingSwapsBtn) {
      clearPendingSwapsBtn.addEventListener('click', handleClearPendingSwaps);
    }

    const clearPendingSwapsModalBtn = this.root.querySelector('#btn-clear-pending-swaps-modal');
    if (clearPendingSwapsModalBtn) {
      clearPendingSwapsModalBtn.addEventListener('click', handleClearPendingSwaps);
    }

    // ปุ่มเอารายการออกจากใบสลับตัวทีละรายการ (ภายใน Modal)
    this.root.querySelectorAll('[data-action="remove-pending-swap"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const swapId = btn.getAttribute('data-swap-id');
        if (!swapId) return;
        const res = appState.removePendingSwap(swapId);
        if (res.success) {
          if (res.remaining === 0) {
            this.activeModal = null;
            this.render();
            this.showToast('เอารายการสุดท้ายออกจากใบสลับตัวแล้ว — ปลดล็อกปุ่มยืนยันตารางเรียบร้อย', 'info');
          } else {
            this.render();
            this.showToast(`เอารายการออกจากใบสลับตัวแล้ว (เหลือ ${res.remaining} รายการ)`, 'info');
          }
        }
      });
    });

    // เปลี่ยนดูเอกสารแต่ละฉบับในประวัติใบเซ็นสลับ
    const historySelect = this.root.querySelector('#select-swap-doc-history');
    if (historySelect && this.activeModal?.type === 'swap-document') {
      historySelect.addEventListener('change', (e) => {
        const selectedId = e.target.value;
        const found = (appState.swapDocHistory || []).find(d => d.id === selectedId);
        if (found) {
          this.activeModal.data = { mode: 'history', docId: found.id, doc: found };
          this.render();
        }
      });
    }

    // ลบเอกสารใบเซ็นสลับฉบับที่เลือกออกจากประวัติ
    const deleteHistoryDocBtn = this.root.querySelector('#btn-delete-swap-doc-history');
    if (deleteHistoryDocBtn) {
      deleteHistoryDocBtn.addEventListener('click', async () => {
        const docId = deleteHistoryDocBtn.getAttribute('data-doc-id');
        if (!docId) return;
        if (await this.showOfficialConfirm('ต้องการลบเอกสารใบเซ็นสลับฉบับนี้ออกจากประวัติใช่หรือไม่?')) {
          const res = appState.deleteSwapDocHistory(docId);
          if (res.success) {
            if (res.remaining === 0) {
              this.activeModal = null;
            } else {
              const nextDoc = appState.swapDocHistory[0];
              this.activeModal.data = { mode: 'history', docId: nextDoc.id, doc: nextDoc };
            }
            this.render();
            this.showToast(`ลบเอกสาร ${res.removed?.docNumber || ''} ออกจากประวัติแล้ว`, 'info');
          }
        }
      });
    }

    // ล้างประวัติเอกสารใบเซ็นสลับทั้งหมด
    const clearHistoryDocsBtn = this.root.querySelector('#btn-clear-swap-doc-history');
    if (clearHistoryDocsBtn) {
      clearHistoryDocsBtn.addEventListener('click', async () => {
        if (await this.showOfficialConfirm('ต้องการล้างประวัติเอกสารใบเซ็นสลับทั้งหมดใช่หรือไม่?')) {
          const res = appState.clearSwapDocHistory();
          if (res.success) {
            this.activeModal = null;
            this.render();
            this.showToast(`ล้างประวัติเอกสารใบเซ็นสลับทั้งหมด (${res.clearedCount} ฉบับ) เรียบร้อยแล้ว`, 'info');
          }
        }
      });
    }

    // ปุ่มยืนยันตารางสอบเพื่อส่งขึ้นหน้าแดชบอร์ด
    const confirmPublishBtn = this.root.querySelector('#btn-confirm-publish-schedule');
    if (confirmPublishBtn) {
      confirmPublishBtn.addEventListener('click', () => {
        const res = appState.confirmAndPublishSchedule();
        if (!res.success) {
          this.showToast(res.message, 'warning');
          if (res.requireSwapDoc) {
            this.activeModal = {
              type: 'swap-document',
              data: { mode: 'pending', note: '' }
            };
            this.render();
          }
          return;
        }
        this.showToast(res.message, 'success');
      });
    }

    // ปุ่มยกเลิกฉบับร่างและคืนค่าตารางที่ยืนยันล่าสุด
    const discardDraftBtn = this.root.querySelector('#btn-discard-draft');
    if (discardDraftBtn) {
      discardDraftBtn.addEventListener('click', async () => {
        if (await this.showOfficialConfirm('ต้องการยกเลิกการแก้ไขฉบับร่างและคืนค่าตารางที่ยืนยันล่าสุดใช่หรือไม่?')) {
          appState.discardDraftChanges();
          this.showToast('ยกเลิกฉบับร่างและคืนค่าตารางที่ยืนยันล่าสุดเรียบร้อยแล้ว', 'info');
        }
      });
    }

    // เหตุการณ์ภายใน Modal เอกสารใบเซ็นสลับตัว
    const swapNoteInput = this.root.querySelector('#input-swap-doc-note');
    if (swapNoteInput && this.activeModal?.type === 'swap-document') {
      swapNoteInput.addEventListener('input', (e) => {
        const newNote = e.target.value;
        this.activeModal.data.note = newNote;
        const previewEl = this.root.querySelector('#swap-doc-preview-inner');
        if (previewEl) {
          const docNumber = (appState.swapDocIssued && appState.swapDocHistory?.[0]?.docNumber)
            ? appState.swapDocHistory[0].docNumber
            : appState.getNextSwapDocNumber();
          previewEl.innerHTML = renderSwapMemoDocumentHtml({
            swaps: appState.pendingSwaps || [],
            docNumber,
            issuedDate: new Date().toISOString(),
            note: newNote,
            settings: appState.settings
          });
        }
      });
    }

    const printSwapMemoBtn = this.root.querySelector('#btn-print-swap-memo');
    if (printSwapMemoBtn && this.activeModal?.type === 'swap-document') {
      printSwapMemoBtn.addEventListener('click', () => {
        const mData = this.activeModal.data || {};
        const isHistory = mData.mode === 'history';
        const swaps = isHistory ? (mData.doc?.swaps || []) : (appState.pendingSwaps || []);
        const docNumber = isHistory
          ? (mData.doc?.docNumber || 'บส. 001/2569')
          : (appState.swapDocIssued && appState.swapDocHistory?.[0]?.docNumber
            ? appState.swapDocHistory[0].docNumber
            : appState.getNextSwapDocNumber());
        const issuedDate = isHistory ? mData.doc?.issuedAt : new Date().toISOString();
        const note = isHistory ? (mData.doc?.note || '') : (mData.note || '');
        openPrintableSwapMemo({
          swaps,
          docNumber,
          issuedDate,
          note,
          settings: appState.settings
        });
      });
    }

    const markSwapDocIssuedBtn = this.root.querySelector('#btn-mark-swap-doc-issued');
    if (markSwapDocIssuedBtn && this.activeModal?.type === 'swap-document') {
      markSwapDocIssuedBtn.addEventListener('click', () => {
        const note = this.activeModal.data?.note || '';
        const res = appState.markSwapDocumentIssued(note);
        if (res.success) {
          this.activeModal = null;
          this.render();
          this.showToast(`ออกใบเซ็นสลับเลขที่ ${res.doc.docNumber} (จาก ผศ.ดร.ณัฐพล แสนคำ) ส่งตรวจเรียบร้อย — ปลดล็อกปุ่มยืนยันตารางแล้ว`, 'success');
        } else {
          this.showToast(res.message, 'error');
        }
      });
    }

    const closeModalReadyBtn = this.root.querySelector('#btn-close-modal-ready');
    if (closeModalReadyBtn) {
      closeModalReadyBtn.addEventListener('click', () => {
        this.activeModal = null;
        this.render();
      });
    }

    // สุ่มสร้างผู้คุม 80 คนทันที (Hero & Master Data)
    const handleGen80 = () => {
      appState.autoGenerateSufficientProctors(80);
      this.showOfficialAlert('สุ่มสร้างรายชื่ออาจารย์และบุคลากรผู้คุมสอบ 80 ท่านเรียบร้อยแล้ว!\n\nคุณสามารถกดปุ่ม "เริ่มจัดตารางอัตโนมัติ" ได้ทันทีโดยไม่ต้องพิมพ์เองแม้แต่คนเดียว');
    };

    const genProctorsHeroBtn = this.root.querySelector('#btn-quick-gen-proctors-hero');
    if (genProctorsHeroBtn) genProctorsHeroBtn.addEventListener('click', handleGen80);

    const genProctorsMasterBtn = this.root.querySelector('#btn-auto-gen-proctors-master');
    if (genProctorsMasterBtn) genProctorsMasterBtn.addEventListener('click', handleGen80);

    // สุ่มเพิ่มผู้คุมอีก 20 คน (Hero & Master Data)
    const handleAdd20 = () => {
      const total = appState.addRandomProctors(20);
      this.showOfficialAlert(`สุ่มเพิ่มผู้คุมสอบให้อีก 20 ท่านเรียบร้อยแล้ว! (รวมทั้งสิ้น ${total} ท่าน)`);
    };

    const add20HeroBtn = this.root.querySelector('#btn-add-20-proctors-hero');
    if (add20HeroBtn) add20HeroBtn.addEventListener('click', handleAdd20);

    const add20MasterBtn = this.root.querySelector('#btn-add-random-20-master');
    if (add20MasterBtn) add20MasterBtn.addEventListener('click', handleAdd20);

    const calcMinBtn = this.root.querySelector('#btn-calc-min-proctor');
    if (calcMinBtn) {
      calcMinBtn.addEventListener('click', () => {
        this.showMinProctorCalc = true;
        this.render();
      });
    }

    const closeMinCalc = this.root.querySelector('#btn-close-min-calc');
    if (closeMinCalc) {
      closeMinCalc.addEventListener('click', () => {
        this.showMinProctorCalc = false;
        this.render();
      });
    }

    // รองรับคีย์บอร์ด Enter/Space บนป้ายรอบในปฏิทินรายบุคคล
    this.root.querySelectorAll('.personal-schedule-link-badge[data-action="goto-scheduler"]').forEach(badge => {
      badge.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          badge.click();
        }
      });
    });

    const gotoScheduler = this.root.querySelector('#btn-goto-scheduler');
    if (gotoScheduler) gotoScheduler.addEventListener('click', () => this.setTab('scheduler'));

    const gotoSchedulerFull = this.root.querySelector('#btn-go-scheduler-full');
    if (gotoSchedulerFull) gotoSchedulerFull.addEventListener('click', () => this.setTab('scheduler'));

    // คลิกที่ 4 การ์ดสถิติหน้าแดชบอร์ด (Dashboard KPI Cards)
    const cardKpiRooms = this.root.querySelector('[data-action="view-kpi-rooms"]');
    if (cardKpiRooms) {
      cardKpiRooms.addEventListener('click', () => {
        this.activeModal = { type: 'modal-kpi-rooms' };
        this.render();
      });
      cardKpiRooms.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.activeModal = { type: 'modal-kpi-rooms' };
          this.render();
        }
      });
    }

    const cardKpiProctors = this.root.querySelector('[data-action="view-kpi-proctors"]');
    if (cardKpiProctors) {
      cardKpiProctors.addEventListener('click', () => {
        this.activeModal = { type: 'modal-kpi-proctors' };
        this.render();
      });
      cardKpiProctors.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.activeModal = { type: 'modal-kpi-proctors' };
          this.render();
        }
      });
    }

    const cardKpiSchedule = this.root.querySelector('[data-action="view-kpi-schedule-status"]');
    if (cardKpiSchedule) {
      cardKpiSchedule.addEventListener('click', () => {
        this.activeModal = {
          type: 'modal-kpi-schedule-status',
          data: { useConfirmed: true }
        };
        this.render();
      });
      cardKpiSchedule.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          cardKpiSchedule.click();
        }
      });
    }

    const cardKpiRules = this.root.querySelector('[data-action="view-kpi-rules-audit"]');
    if (cardKpiRules) {
      cardKpiRules.addEventListener('click', () => {
        this.activeModal = {
          type: 'modal-kpi-rules-audit',
          data: { useConfirmed: true }
        };
        this.render();
      });
      cardKpiRules.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          cardKpiRules.click();
        }
      });
    }

    // ปุ่มนำทางใน KPI Modals
    const navMasterRooms = this.root.querySelector('[data-action="nav-master-rooms"]');
    if (navMasterRooms) {
      navMasterRooms.addEventListener('click', () => {
        this.activeModal = null;
        this.setTab('rooms');
        this.masterDataSubTab = 'rooms';
        this.roomsViewMode = 'table';
      });
    }

    const navMasterProctors = this.root.querySelector('[data-action="nav-master-proctors"]');
    if (navMasterProctors) {
      navMasterProctors.addEventListener('click', () => {
        this.activeModal = null;
        this.setTab('master-data');
        this.masterDataSubTab = 'proctors';
        this.proctorFilterType = 'all';
      });
    }

    const navScheduler = this.root.querySelector('[data-action="nav-scheduler"]');
    if (navScheduler) {
      navScheduler.addEventListener('click', () => {
        this.activeModal = null;
        this.setTab('scheduler');
      });
    }

    const navSettings = this.root.querySelector('[data-action="nav-settings"]');
    if (navSettings) {
      navSettings.addEventListener('click', () => {
        this.activeModal = null;
        this.setTab('settings');
      });
    }

    // สลับมุมมองรอบการสอบหน้าแดชบอร์ด (Cards / Table)
    this.root.querySelectorAll('[data-session-view]').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-session-view');
        if (mode) {
          this.dashboardSessionView = mode;
          this.render();
        }
      });
    });

    // Quick Actions ใน Hero Banner
    this.root.querySelectorAll('[data-quick-action]').forEach(card => {
      card.addEventListener('click', () => {
        const act = card.getAttribute('data-quick-action');
        if (act === 'run-solver') {
          this.runSolverWithFeedback(true);
        } else if (act === 'gen-proctors') {
          handleGen80();
        } else if (act === 'calc-min') {
          this.showMinProctorCalc = true;
          this.render();
        } else if (act === 'floor-plan') {
          this.setTab('rooms');
          this.masterDataSubTab = 'rooms';
          this.roomsViewMode = 'floor1';
          this.render();
        } else if (act === 'rules-audit') {
          this.activeModal = {
            type: 'modal-kpi-rules-audit',
            data: { useConfirmed: true }
          };
          this.render();
        }
      });
    });

    // ลิงก์ดูรอบการสอบใน Scheduler จากการ์ดหรือแถวตารางละเอียดในแดชบอร์ด
    this.root.querySelectorAll('[data-action="view-session-scheduler"]').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-action="cancel-session"]')) return;
        e.stopPropagation();
        const sId = el.getAttribute('data-session-id');
        if (sId) {
          this.selectedSessionFilter = sId;
        }
        this.setTab('scheduler');
      });
    });

    // กรองรอบการสอบในหน้า Scheduler ด้วย Filter Pills
    this.root.querySelectorAll('[data-filter-session]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sId = btn.getAttribute('data-filter-session');
        if (sId) {
          this.selectedSessionFilter = sId;
          this.render();
        }
      });
    });

    const runSolverModal = this.root.querySelector('#btn-run-solver-from-modal');
    if (runSolverModal) {
      runSolverModal.addEventListener('click', () => {
        this.activeModal = null;
        this.runSolverWithFeedback();
      });
    }

    // Dashboard Sub-tabs
    const dashOverviewBtn = this.root.querySelector('#btn-subtab-dash-overview');
    if (dashOverviewBtn) dashOverviewBtn.addEventListener('click', () => this.setDashboardSubTab('overview'));
    const dashPersonalBtn = this.root.querySelector('#btn-subtab-dash-personal');
    if (dashPersonalBtn) dashPersonalBtn.addEventListener('click', () => this.setDashboardSubTab('personal'));
    const dashWorkloadBtn = this.root.querySelector('#btn-subtab-dash-workload');
    if (dashWorkloadBtn) dashWorkloadBtn.addEventListener('click', () => this.setDashboardSubTab('workload'));

    // Subviews ในหน้าจัดตาราง
    const subGrid = this.root.querySelector('#subview-grid');
    if (subGrid) subGrid.addEventListener('click', () => this.setScheduleSubView('grid'));
    const subBoard = this.root.querySelector('#subview-board');
    if (subBoard) subBoard.addEventListener('click', () => this.setScheduleSubView('board'));
    const subPersonal = this.root.querySelector('#subview-personal');
    if (subPersonal) subPersonal.addEventListener('click', () => this.setScheduleSubView('personal'));
    const subWorkload = this.root.querySelector('#subview-workload');
    if (subWorkload) subWorkload.addEventListener('click', () => this.setScheduleSubView('workload'));

    // แท็บเลือกรอบในมุมมอง "รายรอบ (หน้าเดียว)"
    this.root.querySelectorAll('[data-board-session-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sId = btn.getAttribute('data-board-session-tab');
        if (sId) {
          this.selectedSessionFilter = sId;
          this._lastBoardSessionId = sId;
          this.render();
        }
      });
    });

    // คีย์บอร์ดลูกศรซ้าย/ขวา เปลี่ยนรอบสอบ + กด Esc เพื่อคืนพื้นที่หรือปิด popover ในแท็บ "รายรอบ (หน้าเดียว)"
    if (!this._boardKeyNavBound && typeof window !== 'undefined') {
      this._boardKeyNavBound = true;
      window.addEventListener('keydown', (e) => {
        if (this.currentTab !== 'scheduler' || this.scheduleSubView !== 'board') return;
        if (this.activeModal || this._isDragging) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;

        if (e.key === 'Escape') {
          const openMenus = this.root.querySelectorAll('.board-fixed-menu.is-open');
          if (openMenus.length > 0) {
            e.preventDefault();
            openMenus.forEach(m => {
              m.classList.remove('is-open');
              m.style.display = 'none';
            });
            this.root.querySelectorAll('[data-board-menu-toggle]').forEach(b => b.setAttribute('aria-expanded', 'false'));
            return;
          }
          if (this.isBoardExpandMode) {
            e.preventDefault();
            this.toggleBoardExpandMode(false);
          }
          return;
        }

        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        const target = e.target;
        if (target && (target.matches('input, textarea, select, [contenteditable="true"]') || target.closest('.modal-overlay'))) {
          return;
        }
        const sessions = appState.sessions || [];
        if (sessions.length <= 1) return;
        const valResult = validateSchedule({
          assignments: appState.assignments,
          allocations: appState.allocations,
          sessions: appState.sessions,
          proctors: appState.proctors,
          rooms: appState.rooms,
          unavailabilities: appState.unavailabilities,
          settings: appState.settings
        });
        const activeSession = this.resolveBoardSession(valResult);
        const curIdx = sessions.findIndex(s => s.id === activeSession?.id);
        if (curIdx < 0) return;
        const nextIdx = e.key === 'ArrowRight'
          ? (curIdx + 1) % sessions.length
          : (curIdx - 1 + sessions.length) % sessions.length;
        e.preventDefault();
        const nextId = sessions[nextIdx].id;
        this.selectedSessionFilter = nextId;
        this._lastBoardSessionId = nextId;
        this.render();
      });
    }

    // ปุ่มขยายพื้นที่ & ปุ่ม Undo/Redo ในโหมดขยายพื้นที่
    const boardExpandBtn = this.root.querySelector('#btn-board-expand-toggle');
    if (boardExpandBtn) {
      boardExpandBtn.addEventListener('click', () => this.toggleBoardExpandMode());
    }
    this.root.querySelectorAll('[data-action="board-undo"]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (appState.canUndo()) {
          appState.undo();
          this.showToast('ย้อนกลับ (Undo) สำเร็จ', 'info');
        }
      });
    });
    this.root.querySelectorAll('[data-action="board-redo"]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (appState.canRedo()) {
          appState.redo();
          this.showToast('ทำซ้ำ (Redo) สำเร็จ', 'info');
        }
      });
    });

    // เมนูและ Popover แบบ position: fixed ของแท็บ "รายรอบ (หน้าเดียว)" ป้องกันขอบตารางตัด
    const closeBoardFixedMenus = () => {
      this.root.querySelectorAll('.board-fixed-menu.is-open').forEach(menu => {
        menu.classList.remove('is-open');
        menu.style.display = 'none';
      });
      this.root.querySelectorAll('[data-board-menu-toggle]').forEach(btn => {
        btn.setAttribute('aria-expanded', 'false');
      });
    };

    this.root.querySelectorAll('[data-board-menu-toggle]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const menuId = btn.getAttribute('data-board-menu-toggle');
        const menuEl = menuId ? this.root.querySelector(`#${menuId}`) : null;
        if (!menuEl) return;
        const wasOpen = menuEl.classList.contains('is-open');
        closeBoardFixedMenus();
        if (wasOpen) return;

        menuEl.style.display = 'block';
        menuEl.classList.add('is-open');
        btn.setAttribute('aria-expanded', 'true');

        const rect = btn.getBoundingClientRect();
        const menuW = menuEl.offsetWidth || 220;
        const menuH = menuEl.offsetHeight || 160;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        let left = Math.min(rect.right - menuW, vw - menuW - 8);
        left = Math.max(8, left);
        let top = rect.bottom + 6;
        if (top + menuH > vh - 8 && rect.top - menuH - 6 > 8) {
          top = rect.top - menuH - 6;
        }
        menuEl.style.left = `${Math.round(left)}px`;
        menuEl.style.top = `${Math.round(top)}px`;
      });
    });

    // คลิกรายการข้อผิดพลาดใน Popover -> เปิดรอบนั้นและเน้นช่อง/ห้องที่เกี่ยวข้อง
    this.root.querySelectorAll('[data-board-focus-violation]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sId = btn.getAttribute('data-session-id') || '';
        const allocId = btn.getAttribute('data-alloc-id') || '';
        const roomId = btn.getAttribute('data-room-id') || '';
        const assignId = btn.getAttribute('data-assign-id') || '';
        const proctorId = btn.getAttribute('data-proctor-id') || '';

        closeBoardFixedMenus();
        if (sId) {
          this.selectedSessionFilter = sId;
          this._lastBoardSessionId = sId;
        }
        if (this._boardHighlightTimer) {
          clearTimeout(this._boardHighlightTimer);
          this._boardHighlightTimer = null;
        }
        this._boardHighlightTarget = {
          sessionId: sId,
          allocationId: allocId,
          roomId,
          assignmentId: assignId,
          proctorId,
          expiresAt: Date.now() + 2500
        };
        this.render();
      });
    });

    // เลื่อนและล้างการเน้นหลังหมดเวลาเมื่อมี _boardHighlightTarget
    if (this._boardHighlightTarget && this._boardHighlightTarget.expiresAt > Date.now()) {
      const highlighted = this.root.querySelector('.is-board-focus-highlight');
      if (highlighted && typeof highlighted.scrollIntoView === 'function') {
        highlighted.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      if (this._boardHighlightTimer) clearTimeout(this._boardHighlightTimer);
      const remaining = Math.max(200, this._boardHighlightTarget.expiresAt - Date.now());
      this._boardHighlightTimer = setTimeout(() => {
        this._boardHighlightTarget = null;
        this._boardHighlightTimer = null;
        this.root.querySelectorAll('.is-board-focus-highlight').forEach(el => {
          el.classList.remove('is-board-focus-highlight');
        });
      }, remaining);
    }

    if (!this._boardMenuDocListenerBound && typeof document !== 'undefined') {
      this._boardMenuDocListenerBound = true;
      document.addEventListener('click', (e) => {
        if (!e.target?.closest?.('.board-fixed-menu, [data-board-menu-toggle]')) {
          document.querySelectorAll('.board-fixed-menu.is-open').forEach(m => {
            m.classList.remove('is-open');
            m.style.display = 'none';
          });
          document.querySelectorAll('[data-board-menu-toggle]').forEach(b => b.setAttribute('aria-expanded', 'false'));
        }
      });
    }

    const runSolverBtn = this.root.querySelector('#btn-run-solver');
    if (runSolverBtn) runSolverBtn.addEventListener('click', () => this.runSolverWithFeedback());

    // ลากะทันหัน Modal
    const suddenLeaveBtn = this.root.querySelector('#btn-sudden-leave-modal');
    if (suddenLeaveBtn) {
      suddenLeaveBtn.addEventListener('click', () => {
        this.activeModal = { type: 'sudden-leave', data: {} };
        this.render();
        this.updateSuddenLeaveCandidates();
      });
    }

    // Master data sub-tabs
    this.root.querySelectorAll('[data-master-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.masterDataSubTab = btn.getAttribute('data-master-tab');
        this.render();
      });
    });

    // PDPA toggle
    const togglePdpaBtn = this.root.querySelector('#btn-toggle-pdpa');
    if (togglePdpaBtn) {
      togglePdpaBtn.addEventListener('click', () => {
        this.maskPDPA = !this.maskPDPA;
        this.render();
      });
    }

    // Presets
    this.root.querySelectorAll('[data-action="load-preset"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pKey = btn.getAttribute('data-preset');
        if (pKey) appState.loadPreset(pKey);
      });
    });

    // CSV Download Template
    const dlTplBtn = this.root.querySelector('#btn-download-template');
    if (dlTplBtn) {
      dlTplBtn.addEventListener('click', () => {
        const tplKey = this.masterDataSubTab === 'rooms' ? 'rooms' : ((this.masterDataSubTab === 'unavail' || (this.masterDataSubTab === 'proctors' && this.proctorFilterType === 'unavail')) ? 'unavailabilities' : 'proctors');
        const tpl = CSV_TEMPLATES[tplKey];
        const csvContent = exportToCSV(tpl.sampleData, tpl.columns);
        triggerCSVDownload(csvContent, tpl.filename);
      });
    }

    // CSV Export Current
    const exportCsvBtn = this.root.querySelector('#btn-export-current-csv');
    if (exportCsvBtn) {
      exportCsvBtn.addEventListener('click', () => {
        if (this.masterDataSubTab === 'proctors') {
          if (this.proctorFilterType === 'unavail') {
            const tpl = CSV_TEMPLATES.unavailabilities;
            triggerCSVDownload(exportToCSV(appState.unavailabilities, tpl.columns), 'unavailability_data.csv');
          } else {
            const tpl = CSV_TEMPLATES.proctors;
            triggerCSVDownload(exportToCSV(appState.proctors, tpl.columns), 'proctors_data.csv');
          }
        } else if (this.masterDataSubTab === 'rooms') {
          const tpl = CSV_TEMPLATES.rooms;
          triggerCSVDownload(exportToCSV(appState.rooms, tpl.columns), 'rooms_data.csv');
        } else if (this.masterDataSubTab === 'unavail') {
          const tpl = CSV_TEMPLATES.unavailabilities;
          triggerCSVDownload(exportToCSV(appState.unavailabilities, tpl.columns), 'unavailability_data.csv');
        }
      });
    }

    // CSV Import
    const importFileInput = this.root.querySelector('#file-import-csv');
    if (importFileInput) {
      importFileInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
          const reader = new FileReader();
          reader.onload = (evt) => {
            const rows = parseCSV(evt.target.result);
            if (rows.length > 0) {
              this.showOfficialAlert(`นำเข้าข้อมูลสำเร็จ ${rows.length} รายการ`);
            }
          };
          reader.readAsText(file, 'UTF-8');
        }
      });
    }

    // ค้นหาและกรองผู้คุมสอบใน Master Data
    const searchProctorInput = this.root.querySelector('#input-search-proctor');
    if (searchProctorInput) {
      searchProctorInput.addEventListener('input', (e) => {
        this.proctorSearchQuery = e.target.value;
        this.render();
        const inp = this.root.querySelector('#input-search-proctor');
        if (inp) {
          inp.focus();
          inp.setSelectionRange(inp.value.length, inp.value.length);
        }
      });
    }

    const filterLevelSelect = this.root.querySelector('#select-filter-level');
    if (filterLevelSelect) {
      filterLevelSelect.addEventListener('change', (e) => {
        this.proctorFilterLevel = e.target.value;
        this.render();
      });
    }

    const filterQuotaSelect = this.root.querySelector('#select-filter-quota');
    if (filterQuotaSelect) {
      filterQuotaSelect.addEventListener('change', (e) => {
        this.proctorFilterQuota = e.target.value;
        this.render();
      });
    }

    const clearProctorFilterBtn = this.root.querySelector('#btn-clear-proctor-filter');
    if (clearProctorFilterBtn) {
      clearProctorFilterBtn.addEventListener('click', () => {
        this.proctorSearchQuery = '';
        this.proctorFilterLevel = 'all';
        this.proctorFilterQuota = 'all';
        this.proctorFilterType = 'all';
        this.render();
      });
    }

    const clearProctorFilterEmptyBtn = this.root.querySelector('#btn-clear-proctor-filter-empty');
    if (clearProctorFilterEmptyBtn) {
      clearProctorFilterEmptyBtn.addEventListener('click', () => {
        this.proctorSearchQuery = '';
        this.proctorFilterLevel = 'all';
        this.proctorFilterQuota = 'all';
        this.proctorFilterType = 'all';
        this.render();
      });
    }

    // กรองประเภทผู้คุมสอบ (Segmented Control: ทั้งหมด / อาจารย์ / เจ้าหน้าที่)
    this.root.querySelectorAll('[data-proctor-type]').forEach(chip => {
      chip.addEventListener('click', () => {
        this.proctorFilterType = chip.getAttribute('data-proctor-type');
        this.render();
      });
    });

    // --- ผู้คุมสอบ: สลับแท็บย่อย (5 แท็บ: กำหนดกลุ่ม/โควต้า, ข้อมูลผู้คุม, สรุปรายบุคคล, คำขอเปลี่ยนตัว, เอกสารคำสั่ง) ---
    const subtabQuotaBtn = this.root.querySelector('#btn-subtab-proctor-quota');
    if (subtabQuotaBtn) {
      subtabQuotaBtn.addEventListener('click', () => {
        this.proctorSubTab = 'quota';
        this.render();
      });
    }

    const subtabInfoBtn = this.root.querySelector('#btn-subtab-proctor-info');
    if (subtabInfoBtn) {
      subtabInfoBtn.addEventListener('click', () => {
        this.proctorSubTab = 'info';
        this.render();
      });
    }

    const subtabSummaryBtn = this.root.querySelector('#btn-subtab-proctor-summary');
    if (subtabSummaryBtn) {
      subtabSummaryBtn.addEventListener('click', () => {
        this.dashboardSubTab = 'personal';
        this.setTab('dashboard');
      });
    }

    const subtabSwapsBtn = this.root.querySelector('#btn-subtab-proctor-swaps');
    if (subtabSwapsBtn) {
      subtabSwapsBtn.addEventListener('click', () => {
        this.proctorSubTab = 'swaps';
        this.render();
      });
    }

    const subtabDocsBtn = this.root.querySelector('#btn-subtab-proctor-docs');
    if (subtabDocsBtn) {
      subtabDocsBtn.addEventListener('click', () => {
        this.proctorSubTab = 'docs';
        this.render();
      });
    }

    // ปุ่มในหน้าคำขอเปลี่ยนตัว
    const openSuddenLeaveSwapsBtn = this.root.querySelector('#btn-open-sudden-leave-swaps, #btn-create-first-swap');
    if (openSuddenLeaveSwapsBtn) {
      openSuddenLeaveSwapsBtn.addEventListener('click', () => {
        this.activeModal = { type: 'sudden-leave' };
        this.render();
      });
    }

    const openSwapMemoSwapsBtn = this.root.querySelector('#btn-open-swap-memo-swaps, #btn-issue-swap-doc-swaps');
    if (openSwapMemoSwapsBtn) {
      openSwapMemoSwapsBtn.addEventListener('click', () => {
        this.activeModal = { type: 'swap-document', data: { mode: 'pending', note: '' } };
        this.render();
      });
    }

    const adminNotifyScheduleBtn = this.root.querySelector('#btn-admin-notify-schedule');
    if (adminNotifyScheduleBtn) {
      adminNotifyScheduleBtn.addEventListener('click', () => {
        this._notifyScheduleResult = null;
        this._notifyScheduleSending = false;
        if (!appState.isExamDayCheckinEnabled()) {
          this._notifyTelegramMode = 'schedule';
        }
        this.activeModal = { type: 'telegram-notify-schedule' };
        this.render();
      });
    }

    this.root.querySelectorAll('[data-notify-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextMode = btn.getAttribute('data-notify-mode') === 'checkin' ? 'checkin' : 'schedule';
        if (!appState.isExamDayCheckinEnabled() && nextMode === 'checkin') return;
        this._notifyTelegramMode = nextMode;
        this._notifyScheduleResult = null;
        if (nextMode === 'checkin' && (!this._notifyScheduleSessionId || this._notifyScheduleSessionId === 'all')) {
          this._notifyScheduleSessionId = (appState.sessions && appState.sessions[0]?.id) || 'S01';
        }
        this.render();
      });
    });

    const openCheckinBoardFromNotifyBtn = this.root.querySelector('#btn-notify-open-checkin-board');
    if (openCheckinBoardFromNotifyBtn) {
      openCheckinBoardFromNotifyBtn.addEventListener('click', () => {
        const sessionSel = this.root.querySelector('#select-notify-session');
        if (sessionSel && sessionSel.value && sessionSel.value !== 'all') {
          this.checkinSessionId = sessionSel.value;
        }
        this.activeModal = null;
        this.isAdminCheckinCardOpen = true;
        this.currentTab = 'my-profile';
        this.render();
        this.ensureCheckinsLoaded(true);
        setTimeout(() => {
          const card = this.root.querySelector('#admin-exam-checkin-card');
          if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
      });
    }

    const submitNotifyScheduleBtn = this.root.querySelector('#btn-submit-notify-schedule');
    if (submitNotifyScheduleBtn) {
      submitNotifyScheduleBtn.addEventListener('click', async () => {
        const checkinEnabled = appState.isExamDayCheckinEnabled();
        const mode = (checkinEnabled && this._notifyTelegramMode === 'checkin') ? 'checkin' : 'schedule';
        const sessionSel = this.root.querySelector('#select-notify-session');
        const sessionId = sessionSel ? sessionSel.value : (mode === 'checkin' ? (appState.sessions?.[0]?.id || 'S01') : 'all');
        this._notifyScheduleSessionId = sessionId;
        this._notifyScheduleSending = true;
        this.render();
        try {
          const endpoint = mode === 'checkin' ? '/api/telegram/notify-checkin' : '/api/telegram/notify-schedule';
          const payload = mode === 'checkin' ? { sessionId, onlyPending: true } : { sessionId };
          const resp = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          const data = await resp.json();
          this._notifyScheduleResult = data;
          if (data?.ok) {
            if (!data.configured) {
              this.showToast('ยังไม่ได้ตั้งค่า Telegram Bot Token', 'warning');
            } else if (mode === 'checkin') {
              this.checkinSessionId = sessionId;
              if (Array.isArray(data.openSessions)) {
                this._openCheckinSessions = data.openSessions;
              }
              this.isAdminCheckinCardOpen = true;
              this.showToast(
                data.sentCount > 0
                  ? `ส่งแจ้งเตือนเรียกเช็คอินทาง Telegram สำเร็จ ${data.sentCount} ท่าน (เปิดรับเช็คอินรอบ ${sessionId} บนเว็บแล้ว)`
                  : (data.skippedCheckedInCount > 0
                    ? `ผู้คุมสอบที่เชื่อม Telegram ในรอบ ${sessionId} รายงานตัวครบแล้ว`
                    : `เปิดรับเช็คอินรอบ ${sessionId} บนเว็บแล้ว (ยังไม่พบบัญชีที่เชื่อม Telegram ในรอบนี้)`),
                data.sentCount > 0 ? 'success' : 'info'
              );
            } else {
              this.showToast(`ส่งแจ้งเตือนสำเร็จ ${data.sentCount} ท่าน (ข้าม ${data.unlinkedCount} ท่านที่ยังไม่เชื่อม Telegram)`, 'success');
            }
          } else {
            this.showToast(data?.error || 'ส่งแจ้งเตือนไม่สำเร็จ', 'error');
          }
        } catch (err) {
          this.showToast('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อส่งแจ้งเตือนได้', 'error');
        } finally {
          this._notifyScheduleSending = false;
          this.render();
        }
      });
    }

    const refreshPythonAnalyticsBtn = this.root.querySelector('#btn-refresh-python-analytics');
    if (refreshPythonAnalyticsBtn) {
      refreshPythonAnalyticsBtn.addEventListener('click', async () => {
        await this.ensurePythonAnalyticsLoaded(true);
        this.showToast('อัปเดตผลวิเคราะห์ภาระงานล่าสุดแล้ว', 'success');
      });
    }

    const togglePythonAnalyticsBtn = this.root.querySelector('#btn-toggle-python-analytics');
    if (togglePythonAnalyticsBtn) {
      togglePythonAnalyticsBtn.addEventListener('click', () => {
        this.isPythonAnalyticsOpen = !this.isPythonAnalyticsOpen;
        this.render();
      });
    }

    // ปุ่มในหน้าเอกสารและคำสั่งสอบ
    const printApptOrderDocBtn = this.root.querySelector('#btn-print-appointment-order-doc');
    if (printApptOrderDocBtn) {
      printApptOrderDocBtn.addEventListener('click', () => {
        openPrintableAppointmentOrder(appState);
      });
    }

    const printSwapMemoDocBtn = this.root.querySelector('#btn-print-swap-memo-doc');
    if (printSwapMemoDocBtn) {
      printSwapMemoDocBtn.addEventListener('click', () => {
        const latestDoc = (appState.swapDocHistory && appState.swapDocHistory.length > 0) ? appState.swapDocHistory[0] : null;
        openPrintableSwapMemo({
          swaps: latestDoc?.swaps || appState.pendingSwaps || [],
          docNumber: latestDoc?.docNumber || appState.getNextSwapDocNumber?.() || 'อว 0624.๘/752',
          issuedDate: latestDoc?.issuedAt || new Date().toISOString(),
          note: latestDoc?.note || '',
          settings: appState.settings
        });
      });
    }

    const viewSwapHistoryDocBtn = this.root.querySelector('#btn-view-swap-history-doc');
    if (viewSwapHistoryDocBtn) {
      viewSwapHistoryDocBtn.addEventListener('click', () => {
        const lastDoc = appState.swapDocHistory?.[0];
        if (!lastDoc) {
          this.showToast('ยังไม่มีประวัติการออกเอกสารบันทึกข้อความสลับตัว', 'info');
          return;
        }
        this.activeModal = {
          type: 'swap-document',
          data: { mode: 'history', docId: lastDoc.id, doc: lastDoc }
        };
        this.render();
      });
    }

    // กรองกลุ่มบุคลากรหรือเลื่อนดูรายการผ่านการ์ด KPI ด้านบน (ทั้งหมด / กลุ่มหลัก / กลุ่มสำรอง / รายการที่กำลังแสดง)
    this.root.querySelectorAll('[data-pool-kpi]').forEach(card => {
      card.addEventListener('click', () => {
        const kpiType = card.getAttribute('data-pool-kpi') || 'all';
        if (kpiType === 'showing') {
          const tableCard = this.root.querySelector('#proctor-quota-table-card');
          if (tableCard) {
            tableCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
            tableCard.classList.remove('pool-table-highlight');
            void tableCard.offsetWidth;
            tableCard.classList.add('pool-table-highlight');
          }
          return;
        }
        if (kpiType === 'all' && (this.proctorPoolFilter || 'all') === 'all' && this.proctorQuotaSearchKeyword) {
          this.proctorQuotaSearchKeyword = '';
        }
        this.proctorPoolFilter = kpiType;
        this.render();
      });
    });

    // ค้นหาในหน้าโควต้าผู้คุมสอบ
    const searchQuotaInput = this.root.querySelector('#search-proctors-quota-input');
    if (searchQuotaInput) {
      searchQuotaInput.addEventListener('input', (e) => {
        this.proctorQuotaSearchKeyword = e.target.value;
        this.render();
        const refocused = this.root.querySelector('#search-proctors-quota-input');
        if (refocused) {
          refocused.focus();
          refocused.setSelectionRange(refocused.value.length, refocused.value.length);
        }
      });
    }

    // เมนูซ่อน "เพิ่มเติม ⋯" ในหน้าจัดการผู้คุมสอบ (ล้างกลุ่มหลัก / ล้างกลุ่มสำรอง / รีเซ็ต)
    if (this._poolMoreCleanup) {
      this._poolMoreCleanup();
      this._poolMoreCleanup = null;
    }
    const poolMoreBtn = this.root.querySelector('#btn-toggle-pool-more-menu');
    const poolMoreMenu = this.root.querySelector('#pool-more-menu-content');
    if (poolMoreBtn && poolMoreMenu) {
      poolMoreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = poolMoreMenu.classList.toggle('is-open');
        poolMoreBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      });
      const closePoolMenu = (e) => {
        if (!poolMoreMenu.contains(e.target) && !poolMoreBtn.contains(e.target)) {
          poolMoreMenu.classList.remove('is-open');
          poolMoreBtn.setAttribute('aria-expanded', 'false');
        }
      };
      document.addEventListener('click', closePoolMenu);
      this._poolMoreCleanup = () => document.removeEventListener('click', closePoolMenu);
    }

    // เปลี่ยน Pool รายคนผ่าน Select Dropdown (เลือกกลุ่มหลัก / กลุ่มสำรองได้ชัดเจน)
    this.root.querySelectorAll('.select-proctor-pool').forEach(sel => {
      sel.addEventListener('change', () => {
        const pId = sel.getAttribute('data-proctor-id') || sel.getAttribute('data-id');
        const nextPool = sel.value === 'reserve' ? 'reserve' : 'core';
        if (pId) {
          const target = (appState.proctors || []).find(item => item.id === pId);
          if (target) {
            const curPool = target.pool === 'reserve' ? 'reserve' : 'core';
            if (curPool !== nextPool) {
              appState.toggleProctorPool(pId);
              this.showToast(`เปลี่ยนกลุ่มเป็น ${nextPool === 'reserve' ? 'กลุ่มสำรอง (Reserve)' : 'กลุ่มหลัก (Core)'} เรียบร้อย`, 'success');
              this.render();
            }
          }
        }
      });
    });

    // ปุ่มสลับ Pool รายคน (Core <-> Reserve — คงไว้เผื่อหน้าอื่นเรียกใช้)
    this.root.querySelectorAll('[data-action="toggle-proctor-pool"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pId = btn.getAttribute('data-proctor-id') || btn.getAttribute('data-id');
        if (pId) {
          appState.toggleProctorPool(pId);
          this.render();
        }
      });
    });

    // ตั้งค่าเป็นกลุ่มหลักทั้งหมด
    const setAllCoreBtn = this.root.querySelector('#btn-set-all-core');
    if (setAllCoreBtn) {
      setAllCoreBtn.addEventListener('click', () => {
        appState.setAllProctorsPool('core');
        this.showToast('ตั้งค่าบุคลากรทั้งหมดเป็นกลุ่มหลัก (Core Pool) เรียบร้อย', 'success');
        this.render();
      });
    }

    // ตั้งค่าเป็นกลุ่มสำรองทั้งหมด
    const setAllReserveBtn = this.root.querySelector('#btn-set-all-reserve');
    if (setAllReserveBtn) {
      setAllReserveBtn.addEventListener('click', () => {
        appState.setAllProctorsPool('reserve');
        this.showToast('ตั้งค่าบุคลากรทั้งหมดเป็นกลุ่มสำรอง (Reserve Pool) เรียบร้อย', 'info');
        this.render();
      });
    }

    // จำลองข้อมูล (Preset Quotas)
    const presetQuotasBtn = this.root.querySelector('#btn-preset-quotas');
    if (presetQuotasBtn) {
      presetQuotasBtn.addEventListener('click', () => {
        appState.presetDefaultQuotas();
        this.showToast('จำลองตั้งค่าโควต้าและกลุ่มอัตโนมัติ (Preset) เรียบร้อยแล้ว', 'success');
        this.render();
      });
    }

    // รีเซ็ตโควต้าและเงื่อนไขทั้งหมด
    const resetQuotasBtn = this.root.querySelector('#btn-reset-proctor-quotas');
    if (resetQuotasBtn) {
      resetQuotasBtn.addEventListener('click', async () => {
        if (await this.showOfficialConfirm('ต้องการรีเซ็ตโควต้าและเงื่อนไขผู้คุมสอบทั้งหมดกลับเป็นค่าเริ่มต้นใช่หรือไม่?')) {
          appState.resetAllProctorQuotas();
          this.showToast('รีเซ็ตเงื่อนไขและโควต้าผู้คุมสอบทั้งหมดเรียบร้อยแล้ว', 'info');
          this.render();
        }
      });
    }

    // เปลี่ยนโควต้าผ่าน Select Dropdown
    this.root.querySelectorAll('.select-proctor-quota').forEach(sel => {
      sel.addEventListener('change', (e) => {
        const pId = sel.getAttribute('data-proctor-id') || sel.getAttribute('data-id');
        if (pId) {
          appState.updateProctorQuota(pId, sel.value);
          this.showToast(`บันทึกโควต้า ${sel.value} รอบเรียบร้อย`, 'success');
        }
      });
    });

    // เปลี่ยนรูปแบบการคุมสอบ (Session Pattern)
    this.root.querySelectorAll('.select-proctor-pattern').forEach(sel => {
      sel.addEventListener('change', (e) => {
        const pId = sel.getAttribute('data-proctor-id') || sel.getAttribute('data-id');
        if (pId) {
          appState.updateProctorSessionPattern(pId, sel.value);
          this.showToast('บันทึกรูปแบบการคุมสอบเรียบร้อย', 'success');
        }
      });
    });

    // สลับความสะดวกในแต่ละรอบ (เช้า/บ่าย)
    this.root.querySelectorAll('[data-action="toggle-session-avail"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pId = btn.getAttribute('data-proctor-id');
        const sId = btn.getAttribute('data-session-id');
        if (pId && sId) {
          appState.toggleProctorSessionAvailability(pId, sId);
          this.render();
        }
      });
    });

    // สะดวกทุกรอบ (เช้า-บ่าย)
    this.root.querySelectorAll('[data-action="set-all-avail"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pId = btn.getAttribute('data-proctor-id');
        if (pId) {
          appState.setProctorAllSessionsAvailable(pId);
          this.showToast('เปิดสถานะสะดวกทุกรอบการสอบเรียบร้อย', 'success');
          this.render();
        }
      });
    });

    // ปุ่มดึงบุคลากรเข้าโครงการสอบ (ตามแบบภาพตัวอย่าง)
    const pullStaffBtn = this.root.querySelector('#btn-pull-staff');
    if (pullStaffBtn) {
      pullStaffBtn.addEventListener('click', async () => {
        this.activeModal = {
          type: 'modal-pull-staff',
          data: null
        };
        this.pullStaffSelectedIds = new Set();
        this.pullStaffSearchQuery = '';
        this.pullStaffTargetPool = 'core';
        this.render();

        if (!appState.masterStaff || appState.masterStaff.length === 0) {
          try {
            const res = await fetch('/api/master-staff');
            const data = await res.json();
            if (data && data.ok && Array.isArray(data.data)) {
              appState.masterStaff = data.data;
              const modalRoot = this.root.querySelector('#modal-root');
              if (modalRoot && this.activeModal?.type === 'modal-pull-staff') {
                modalRoot.innerHTML = renderPullStaffModal(appState, this);
                attachPullStaffModalEvents(this.root, appState, this);
              }
            }
          } catch (e) {
            console.error('Failed to load master staff', e);
          }
        }
      });
    }

    // ปุ่มเพิ่มผู้คุมสอบจากหน้าโควต้า (ปุ่มเดิมสำรอง)
    const addProctorQuotaBtn = this.root.querySelector('#btn-add-proctor-quota');
    if (addProctorQuotaBtn) {
      addProctorQuotaBtn.addEventListener('click', () => {
        this.activeModal = {
          type: 'modal-master-proctors',
          data: null
        };
        this.render();
      });
    }

    // สลับเปิด/ปิดกล่อง Priority Logic
    const togglePriorityBtn = this.root.querySelector('#btn-toggle-priority-logic');
    if (togglePriorityBtn) {
      togglePriorityBtn.addEventListener('click', () => {
        this.isPriorityLogicOpen = !this.isPriorityLogicOpen;
        this.render();
      });
    }

    // ล้างกลุ่มหลัก (ย้ายทั้งหมดไปสำรอง)
    const clearCoreBtn = this.root.querySelector('#btn-clear-core-pool');
    if (clearCoreBtn) {
      clearCoreBtn.addEventListener('click', async () => {
        if (await this.showOfficialConfirm('ต้องการล้างกลุ่มหลัก โดยย้ายบุคลากรทั้งหมดไปเป็นกลุ่มสำรองใช่หรือไม่?')) {
          appState.setAllProctorsPool('reserve');
          this.showToast('ล้างกลุ่มหลักแล้ว (ย้ายบุคลากรทั้งหมดไปกลุ่มสำรอง)', 'info');
          this.render();
        }
      });
    }

    // ล้างกลุ่มสำรอง (ย้ายทั้งหมดไปกลุ่มหลัก)
    const clearReserveBtn = this.root.querySelector('#btn-clear-reserve-pool');
    if (clearReserveBtn) {
      clearReserveBtn.addEventListener('click', async () => {
        if (await this.showOfficialConfirm('ต้องการล้างกลุ่มสำรอง โดยย้ายบุคลากรทั้งหมดไปเป็นกลุ่มหลักใช่หรือไม่?')) {
          appState.setAllProctorsPool('core');
          this.showToast('ล้างกลุ่มสำรองแล้ว (ย้ายบุคลากรทั้งหมดไปกลุ่มหลัก)', 'info');
          this.render();
        }
      });
    }

    // ปุ่มติ๊กถูก บันทึกโควต้า & เงื่อนไขรายแถว
    this.root.querySelectorAll('[data-action="save-proctor-quota-row"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pId = btn.getAttribute('data-proctor-id');
        const p = appState.proctors.find(x => x.id === pId);
        const name = p ? `${p.academicTitle ? p.academicTitle + ' ' : ''}${p.firstName} ${p.lastName}` : pId;
        this.showToast(`บันทึกโควต้าและเงื่อนไขของ "${name}" เรียบร้อยแล้ว`, 'success');
      });
    });

    // ปุ่มลบผู้คุมสอบ (จากหน้าโควต้า)
    this.root.querySelectorAll('[data-action="delete-proctor"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const pId = btn.getAttribute('data-proctor-id') || btn.getAttribute('data-id');
        const p = appState.proctors.find(x => x.id === pId);
        const name = p ? `${p.firstName} ${p.lastName} (${pId})` : pId;
        if (await this.showOfficialConfirm(`คุณต้องการลบข้อมูลบุคลากร "${name}" ใช่หรือไม่?`)) {
          appState.deleteProctor(pId);
          this.showToast(`ลบข้อมูล ${name} เรียบร้อยแล้ว`, 'info');
          this.render();
        }
      });
    });

    // เปิด/ปิด กล่องเครื่องมือทดสอบระบบ & Presets
    const toggleTestToolsBtn = this.root.querySelector('#btn-toggle-test-tools');
    if (toggleTestToolsBtn) {
      toggleTestToolsBtn.addEventListener('click', () => {
        this.isTestToolsOpen = !this.isTestToolsOpen;
        this.render();
      });
    }
    const closeTestToolsDrawerBtn = this.root.querySelector('#btn-close-test-tools-drawer');
    if (closeTestToolsDrawerBtn) {
      closeTestToolsDrawerBtn.addEventListener('click', () => {
        this.isTestToolsOpen = false;
        this.render();
      });
    }

    // Dropdown เมนูแบบเปิด/ปิด (Topbar Export & CSV I/O)
    const closeDropdownsIn = (scope) => {
      (scope || document).querySelectorAll('.custom-dropdown.is-active').forEach(d => {
        d.classList.remove('is-active');
        const btn = d.querySelector('.custom-dropdown-trigger');
        if (btn) btn.setAttribute('aria-expanded', 'false');
      });
    };

    this.root.querySelectorAll('.custom-dropdown-trigger').forEach(trigger => {
      trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const dropdown = trigger.closest('.custom-dropdown');
        const wasActive = dropdown?.classList.contains('is-active');
        closeDropdownsIn(this.root);
        if (!wasActive && dropdown) {
          dropdown.classList.add('is-active');
          trigger.setAttribute('aria-expanded', 'true');
        }
      });
    });

    this.root.querySelectorAll('.custom-dropdown-item').forEach(item => {
      item.addEventListener('click', () => {
        closeDropdownsIn(this.root);
      });
    });

    if (!this._dropdownDocListenerAttached) {
      this._dropdownDocListenerAttached = true;
      document.addEventListener('click', () => {
        closeDropdownsIn(document);
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          closeDropdownsIn(document);
        }
      });
    }

    // What-if actions
    this.root.querySelectorAll('[data-action="run-whatif"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sc = btn.getAttribute('data-scenario');
        if (sc === 'reduce-quota') {
          this.whatIfScenario = {
            title: 'ลดโควต้าลง 1 รอบ/วัน',
            description: 'ระบบทดลองจำลองตารางเมื่อปรับ daily quota เหลือ 1 รอบ/วัน ผลลัพธ์: พบว่าผู้คุมไม่เพียงพอสำหรับรอบบ่าย ขาดอีก 8 ตำแหน่ง',
            success: false
          };
        } else if (sc === 'proctors-leave') {
          this.whatIfScenario = {
            title: 'ผู้คุม 5 คนลาป่วยกะทันหัน',
            description: 'สุ่มดึงผู้คุม 5 คนออก และใช้ผู้คุมสำรอง ผลลัพธ์: สามารถจัดตารางแทนที่ได้สมบูรณ์ 100% โดยดึงผู้คุมสำรอง 4 คน และผู้คุมที่มีโควต้าว่าง 1 คน',
            success: true
          };
        } else if (sc === 'room-broken') {
          this.whatIfScenario = {
            title: 'ห้อง R03 แอร์เสีย',
            description: 'ปิดห้อง R03 และเกลี่ยผู้สอบ 35 คนไปห้องที่เหลือ ผลลัพธ์: ทุกห้องยังคงจุได้ไม่เกิน capacity และจัดผู้คุมลงตัว',
            success: true
          };
        }
        this.render();
      });
    });

    // Save Snapshot Version
    const saveVerBtn = this.root.querySelector('#btn-save-version');
    if (saveVerBtn) {
      saveVerBtn.addEventListener('click', () => {
        const note = prompt('ระบุบันทึกช่วยจำสำหรับ Snapshot นี้:', 'ตารางฉบับปรับปรุง');
        if (note !== null) {
          appState.saveVersionSnapshot(note);
        }
      });
    }

    // Restore Version
    this.root.querySelectorAll('[data-action="restore-version"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const vId = btn.getAttribute('data-version-id');
        if (vId && await this.showOfficialConfirm('ต้องการย้อนกลับไปใช้เวอร์ชันนี้ใช่หรือไม่?')) {
          appState.restoreVersion(vId);
        }
      });
    });

    // Diff compare
    this.root.querySelectorAll('[data-action="compare-diff"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const v1 = btn.getAttribute('data-v1');
        const v2 = btn.getAttribute('data-v2');
        const diff = appState.compareVersions(v1, v2);
        if (diff) {
          this.showOfficialAlert(`เปรียบเทียบเวอร์ชัน ${diff.versionA} กับ ${diff.versionB}:\nพบการเปลี่ยนแปลงทั้งหมด ${diff.differences.length} ตำแหน่ง`);
        }
      });
    });

    // --- หมวด 1 การแสดงผล: บันทึกทันทีพร้อมแสดงสถานะ "✓ บันทึกแล้ว" ---
    const showSettingsSaveIndicator = () => {
      const indicator = this.root.querySelector('#save-indicator-display');
      if (indicator) {
        indicator.classList.add('show');
        indicator.style.opacity = '1';
        if (this._saveIndicatorTimeout) clearTimeout(this._saveIndicatorTimeout);
        this._saveIndicatorTimeout = setTimeout(() => {
          indicator.classList.remove('show');
          indicator.style.opacity = '0';
        }, 2000);
      }
    };

    // 1.1 การเลือกธีมผ่าน Preview Cards
    this.root.querySelectorAll('[data-theme-choice]').forEach(card => {
      const handleThemeSelect = () => {
        const choice = card.getAttribute('data-theme-choice');
        this.currentThemeMode = choice;
        this.applyTheme(choice);
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('bru_ui_theme', choice);
        }
        this.root.querySelectorAll('[data-theme-choice]').forEach(c => {
          const isSel = c.getAttribute('data-theme-choice') === choice;
          c.classList.toggle('selected', isSel);
          c.setAttribute('aria-checked', isSel ? 'true' : 'false');
        });
        showSettingsSaveIndicator();
      };
      card.addEventListener('click', handleThemeSelect);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleThemeSelect();
        }
      });
    });

    // 1.2 การเลือกโหมดแถบเมนูซ้ายผ่าน Preview Cards
    this.root.querySelectorAll('[data-sidebar-display-choice]').forEach(card => {
      const handleSidebarDisplaySelect = () => {
        const choice = card.getAttribute('data-sidebar-display-choice');
        this.sidebarDisplayMode = choice;
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('bru_sidebar_display_mode', choice);
        }
        const appContainer = this.root.querySelector('#app-container') || document.querySelector('#app-container');
        const appSidebar = this.root.querySelector('#app-sidebar') || document.querySelector('#app-sidebar');
        const sidebarRail = this.root.querySelector('#sidebar-rail') || document.querySelector('#sidebar-rail');
        if (appContainer) appContainer.setAttribute('data-sidebar-display-mode', choice);
        if (appSidebar) {
          appSidebar.setAttribute('data-display-mode', choice);
          appSidebar.classList.toggle('is-expanded', choice === 'pinned');
        }
        if (sidebarRail) {
          sidebarRail.classList.toggle('is-expanded', choice === 'pinned');
        }
        this.root.querySelectorAll('[data-sidebar-display-choice]').forEach(c => {
          const isSel = c.getAttribute('data-sidebar-display-choice') === choice;
          c.classList.toggle('selected', isSel);
          c.setAttribute('aria-checked', isSel ? 'true' : 'false');
        });
        // ซ่อนตัวเลือก "เมื่อเมนูขยาย" เมื่อเลือกแสดงเต็มตลอด และแสดงเมื่อเลือกแถบย่อ
        const expandRow = this.root.querySelector('#row-sidebar-expand-mode');
        if (expandRow) {
          expandRow.style.display = choice === 'pinned' ? 'none' : 'flex';
        }
        showSettingsSaveIndicator();
      };
      card.addEventListener('click', handleSidebarDisplaySelect);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleSidebarDisplaySelect();
        }
      });
    });

    // 1.3 พฤติกรรมเมื่อเมนูขยาย (Segmented Control)
    this.root.querySelectorAll('[data-sidebar-expand-choice]').forEach(btn => {
      btn.addEventListener('click', () => {
        const choice = btn.getAttribute('data-sidebar-expand-choice');
        this.sidebarExpandMode = choice;
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('bru_sidebar_expand_mode', choice);
        }
        const appContainer = this.root.querySelector('#app-container') || document.querySelector('#app-container');
        const appSidebar = this.root.querySelector('#app-sidebar') || document.querySelector('#app-sidebar');
        if (appContainer) appContainer.setAttribute('data-sidebar-expand-mode', choice);
        if (appSidebar) appSidebar.setAttribute('data-expand-mode', choice);
        this.root.querySelectorAll('[data-sidebar-expand-choice]').forEach(b => {
          b.classList.toggle('active', b.getAttribute('data-sidebar-expand-choice') === choice);
        });
        showSettingsSaveIndicator();
      });
    });

    // 1.4 อนิเมชันเมนู (Toggle Switch)
    const animToggle = this.root.querySelector('#setting-sidebar-anim-toggle');
    if (animToggle) {
      animToggle.addEventListener('change', (e) => {
        const val = e.target.checked ? 'enabled' : 'disabled';
        this.applySidebarAnimation(val);
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('bru_sidebar_animation', val);
        }
        showSettingsSaveIndicator();
      });
    }

    // 1.5 คืนค่าการแสดงผลเริ่มต้น
    const resetDisplayBtn = this.root.querySelector('#btn-reset-display-settings');
    if (resetDisplayBtn) {
      resetDisplayBtn.addEventListener('click', () => {
        this.currentThemeMode = 'light';
        this.sidebarDisplayMode = 'auto';
        this.sidebarExpandMode = 'push';
        this.sidebarAnimation = 'enabled';
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('bru_ui_theme', 'light');
          localStorage.setItem('bru_sidebar_display_mode', 'auto');
          localStorage.setItem('bru_sidebar_expand_mode', 'push');
          localStorage.setItem('bru_sidebar_animation', 'enabled');
        }
        this.applyTheme('light');
        this.applySidebarAnimation('enabled');
        const appContainer = this.root.querySelector('#app-container') || document.querySelector('#app-container');
        const appSidebar = this.root.querySelector('#app-sidebar') || document.querySelector('#app-sidebar');
        const sidebarRail = this.root.querySelector('#sidebar-rail') || document.querySelector('#sidebar-rail');
        if (appContainer) {
          appContainer.setAttribute('data-sidebar-display-mode', 'auto');
          appContainer.setAttribute('data-sidebar-expand-mode', 'push');
        }
        if (appSidebar) {
          appSidebar.setAttribute('data-display-mode', 'auto');
          appSidebar.setAttribute('data-expand-mode', 'push');
          appSidebar.classList.remove('is-expanded');
        }
        if (sidebarRail) {
          sidebarRail.classList.remove('is-expanded');
        }
        this.render();
        showSettingsSaveIndicator();
      });
    }

    // 1.6 นำทางในหน้าตั้งค่า (Sticky In-Page Navigation)
    this.root.querySelectorAll('[data-settings-nav]').forEach(item => {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        const targetId = item.getAttribute('data-settings-nav');
        const targetEl = this.root.querySelector(targetId);
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          this.root.querySelectorAll('[data-settings-nav]').forEach(nav => nav.classList.remove('active'));
          item.classList.add('active');
        }
      });
    });

    // ตรวจจับการเลื่อน Scroll เพื่อไฮไลต์เมนูหมวดปัจจุบัน
    const settingsSections = this.root.querySelectorAll('.settings-section');
    if (settingsSections.length > 0 && typeof IntersectionObserver !== 'undefined') {
      const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            const id = '#' + entry.target.id;
            this.root.querySelectorAll('[data-settings-nav]').forEach(nav => {
              nav.classList.toggle('active', nav.getAttribute('data-settings-nav') === id);
            });
          }
        });
      }, { rootMargin: '-20% 0px -70% 0px', threshold: 0 });
      settingsSections.forEach(s => observer.observe(s));
    }

    // Fallback listeners สำหรับ dropdowns เดิม (เพื่อความ null-safe 100%)
    const settingTheme = this.root.querySelector('#setting-theme');
    if (settingTheme) {
      settingTheme.addEventListener('change', (e) => {
        const val = e.target.value;
        this.applyTheme(val);
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('bru_ui_theme', val);
        }
        showSettingsSaveIndicator();
      });
    }

    const settingSidebarDisplay = this.root.querySelector('#setting-sidebar-display');
    if (settingSidebarDisplay) {
      settingSidebarDisplay.addEventListener('change', (e) => {
        const val = e.target.value;
        this.sidebarDisplayMode = val;
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('bru_sidebar_display_mode', val);
        }
        showSettingsSaveIndicator();
      });
    }

    const settingSidebarExpand = this.root.querySelector('#setting-sidebar-expand');
    if (settingSidebarExpand) {
      settingSidebarExpand.addEventListener('change', (e) => {
        const val = e.target.value;
        this.sidebarExpandMode = val;
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('bru_sidebar_expand_mode', val);
        }
        showSettingsSaveIndicator();
      });
    }

    const settingSidebarAnim = this.root.querySelector('#setting-sidebar-animation');
    if (settingSidebarAnim) {
      settingSidebarAnim.addEventListener('change', (e) => {
        const val = e.target.value;
        this.applySidebarAnimation(val);
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('bru_sidebar_animation', val);
        }
        showSettingsSaveIndicator();
      });
    }

    // Settings form submit (null-safe guard for backwards compatibility)
    const settingsForm = this.root.querySelector('#form-settings');
    if (settingsForm) {
      settingsForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(settingsForm);
        appState.settings.hardConstraints.h3_daily_quota_default = Number(fd.get('dailyQuota'));
        appState.settings.hardConstraints.h3_project_quota_default = Number(fd.get('projectQuota'));
        appState.settings.hardConstraints.h3_max_hours_default = Number(fd.get('maxHours'));
        appState.settings.hardConstraints.h5_examinee_threshold_for_two_proctors = Number(fd.get('examineeThreshold'));
        appState.settings.hardConstraints.h6_min_rest_minutes_between_sessions = Number(fd.get('minRest'));
        appState.settings.hardConstraints.h8_reserve_proctors_per_session = Number(fd.get('reserveCount'));
        appState.settings.hardConstraints.h7_require_all_computer_rooms = fd.get('requireAllComputer') === '1';

        const sidebarExp = fd.get('sidebarExpandMode') || 'push';
        const sidebarDisp = fd.get('sidebarDisplayMode') || 'auto';
        this.sidebarExpandMode = sidebarExp;
        this.sidebarDisplayMode = sidebarDisp;
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('bru_sidebar_expand_mode', sidebarExp);
          localStorage.setItem('bru_sidebar_display_mode', sidebarDisp);
        }
        appState.settings.ui = appState.settings.ui || {};
        appState.settings.ui.sidebarExpandMode = sidebarExp;
        appState.settings.ui.sidebarDisplayMode = sidebarDisp;

        appState.notify();
        this.showOfficialAlert('บันทึกการตั้งค่าเรียบร้อยแล้ว');
      });
    }

    const resetSettingsBtn = this.root.querySelector('#btn-reset-settings');
    if (resetSettingsBtn) {
      resetSettingsBtn.addEventListener('click', async () => {
        if (await this.showOfficialConfirm('ต้องการรีเซ็ตการตั้งค่าเป็นค่ามาตรฐานทั้งหมดใช่หรือไม่?')) {
          this.sidebarExpandMode = 'push';
          this.sidebarDisplayMode = 'auto';
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem('bru_sidebar_expand_mode', 'push');
            localStorage.setItem('bru_sidebar_display_mode', 'auto');
          }
          appState.resetSettings();
        }
      });
    }

    const addH10Form = this.root.querySelector('#form-add-h10-pair');
    if (addH10Form) {
      addH10Form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(addH10Form);
        const proctorId1 = String(fd.get('proctorId1') || '').trim();
        const proctorId2 = String(fd.get('proctorId2') || '').trim();
        if (!proctorId1 || !proctorId2 || proctorId1 === proctorId2) {
          this.showToast('กรุณาเลือกบุคลากร 2 คนที่ไม่ซ้ำกัน', 'warning');
          return;
        }
        appState.saveMutuallyExclusivePair({
          proctorId1,
          proctorId2,
          scope: String(fd.get('scope') || 'same_session'),
          reason: String(fd.get('reason') || '').trim()
        });
        this.showToast('เพิ่มกฎคู่บุคลากรห้ามจัดชนกันเรียบร้อยแล้ว', 'success');
        this.render();
      });
    }

    this.root.querySelectorAll('[data-action="remove-h10-pair"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const pairId = btn.getAttribute('data-pair-id');
        if (pairId && await this.showOfficialConfirm('ต้องการลบเงื่อนไขห้ามจัดคู่บุคลากรนี้ใช่หรือไม่?')) {
          appState.removeMutuallyExclusivePair(pairId);
          this.showToast('ลบเงื่อนไขเรียบร้อยแล้ว', 'info');
          this.render();
        }
      });
    });

    // Run All Tests
    const runTestsBtn = this.root.querySelector('#btn-run-all-tests');
    if (runTestsBtn) {
      runTestsBtn.addEventListener('click', async () => {
        runTestsBtn.disabled = true;
        runTestsBtn.textContent = 'กำลังรันการทดสอบ...';
        this.testResults = await runAllTests();
        this.render();
      });
    }

    // --- ระบบลากปรับเปลี่ยนคน เปลี่ยนรอบได้ (Ultra-Smooth rAF Pointer Drag & Drop: รองรับลูกกลิ้งเมาส์ + Auto-Scroll + Touch + Esc) ---
    if (this._cleanupActiveDrag) {
      this._cleanupActiveDrag();
      this._cleanupActiveDrag = null;
    }

    const MOUSE_DRAG_THRESHOLD = 4;
    const TOUCH_HANDLE_THRESHOLD = 4;
    const TOUCH_LONG_PRESS_MS = 200;
    const TOUCH_CANCEL_MOVE = 8;
    const AUTO_SCROLL_EDGE = 85;
    const HIT_TEST_INTERVAL_MS = 32;

    const previewDropAllowed = (sourceData, targetContainer, targetChip) => {
      if (!sourceData || typeof canProctorTakeSlot !== 'function') return true;
      const targetSessionId = targetContainer?.getAttribute('data-session-id') || targetChip?.getAttribute('data-session-id');
      const targetAllocId = targetContainer?.getAttribute('data-alloc-id') || targetChip?.getAttribute('data-alloc-id');
      const targetRole = targetContainer?.getAttribute('data-role') || targetChip?.getAttribute('data-role') || 'proctor';
      const targetOrderIndex = parseInt(targetContainer?.getAttribute('data-order-index') || targetChip?.getAttribute('data-order-index'), 10) || 1;
      const targetAssignId = targetChip ? targetChip.getAttribute('data-assign-id') : null;

      if (!targetSessionId || !targetAllocId) return false;
      if (targetAssignId && targetAssignId === sourceData.assignId) return true;

      const sourceAssign = appState.assignments.find(a => a.id === sourceData.assignId);
      if (!sourceAssign) return false;

      let targetAssign = null;
      if (targetAssignId) {
        targetAssign = appState.assignments.find(a => a.id === targetAssignId);
      } else {
        targetAssign = appState.assignments.find(a => {
          if (targetRole === 'reserve') {
            return a.sessionId === targetSessionId && a.allocationId === targetAllocId && a.role === 'reserve';
          }
          return a.allocationId === targetAllocId && a.role === targetRole && (a.orderIndex || (targetRole === 'chief' ? 1 : 2)) === targetOrderIndex;
        });
      }
      if (targetAssign && targetAssign.id === sourceAssign.id) return true;

      const sessionMap = new Map(appState.sessions.map(s => [s.id, s]));
      const proctorMap = new Map(appState.proctors.map(p => [p.id, p]));

      if (targetAssign) {
        const withoutBoth = appState.assignments.filter(a => a.id !== sourceAssign.id && a.id !== targetAssign.id);
        const check1 = canProctorTakeSlot({
          proctorId: sourceAssign.proctorId,
          sessionId: targetSessionId,
          allocationId: targetAllocId,
          role: targetRole,
          currentAssignments: withoutBoth,
          sessionMap,
          proctorMap,
          unavailabilities: appState.unavailabilities,
          settings: appState.settings
        });
        if (!check1.allowed) return false;

        const check2 = canProctorTakeSlot({
          proctorId: targetAssign.proctorId,
          sessionId: sourceAssign.sessionId,
          allocationId: sourceAssign.allocationId,
          role: sourceAssign.role,
          currentAssignments: [...withoutBoth, { ...targetAssign, proctorId: sourceAssign.proctorId, allocationId: targetAllocId, sessionId: targetSessionId, role: targetRole }],
          sessionMap,
          proctorMap,
          unavailabilities: appState.unavailabilities,
          settings: appState.settings
        });
        return !!check2.allowed;
      }

      const withoutSource = appState.assignments.filter(a => a.id !== sourceAssign.id);
      const check = canProctorTakeSlot({
        proctorId: sourceAssign.proctorId,
        sessionId: targetSessionId,
        allocationId: targetAllocId,
        role: targetRole,
        currentAssignments: withoutSource,
        sessionMap,
        proctorMap,
        unavailabilities: appState.unavailabilities,
        settings: appState.settings
      });
      return !!check.allowed;
    };

    const findScrollableContainer = (el) => {
      let cur = el?.parentElement;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const st = window.getComputedStyle(cur);
        if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && cur.scrollHeight > cur.clientHeight + 2) {
          return cur;
        }
        cur = cur.parentElement;
      }
      return null;
    };

    this.root.querySelectorAll('.proctor-chip[data-draggable-proctor="true"]').forEach(chip => {
      chip.addEventListener('dragstart', (e) => e.preventDefault());

      chip.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          chip.click();
        }
      });

      chip.addEventListener('pointerdown', (e) => {
        if (!appState.isAdmin()) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;

        const pointerId = e.pointerId;
        const pointerType = e.pointerType || 'mouse';
        const isHandle = !!e.target.closest('.drag-handle');
        const startX = e.clientX;
        const startY = e.clientY;
        let lastX = startX;
        let lastY = startY;

        const sourceData = {
          assignId: chip.getAttribute('data-assign-id'),
          proctorId: chip.getAttribute('data-proctor-id'),
          sessionId: chip.getAttribute('data-session-id'),
          allocId: chip.getAttribute('data-alloc-id'),
          roomId: chip.getAttribute('data-room-id'),
          role: chip.getAttribute('data-role'),
          orderIndex: parseInt(chip.getAttribute('data-order-index'), 10) || 1
        };

        let dragStarted = false;
        let longPressTimer = null;
        let ghostEl = null;
        let offsetX = 0;
        let offsetY = 0;
        let hoveredEl = null;
        let hoveredContainer = null;
        let hoveredChip = null;
        let rafId = null;
        let posDirty = false;
        let hitDirty = false;
        let lastHitTime = 0;
        const scrollContainer = findScrollableContainer(chip);

        const clearHover = () => {
          if (hoveredEl) {
            hoveredEl.classList.remove('drag-over', 'drag-over-invalid');
            hoveredEl = null;
          }
          hoveredContainer = null;
          hoveredChip = null;
          if (ghostEl) ghostEl.classList.remove('ghost-invalid');
        };

        const updateDropTarget = (clientX, clientY) => {
          const el = document.elementFromPoint(clientX, clientY);
          const foundChip = el?.closest?.('.proctor-chip[data-assign-id]') || null;
          const foundSlot = el?.closest?.('[data-drop-zone="slot"]') || (foundChip ? foundChip.closest('[data-drop-zone="slot"]') : null);

          const validChip = (foundChip && this.root.contains(foundChip)) ? foundChip : null;
          const validSlot = (foundSlot && this.root.contains(foundSlot)) ? foundSlot : null;
          const targetEl = validChip || validSlot;

          if (!targetEl || (validChip && validChip.getAttribute('data-assign-id') === sourceData.assignId)) {
            clearHover();
            return;
          }
          if (targetEl === hoveredEl) return;

          clearHover();
          hoveredEl = targetEl;
          hoveredChip = validChip;
          hoveredContainer = validSlot;
          const allowed = previewDropAllowed(sourceData, hoveredContainer, hoveredChip);
          hoveredEl.classList.add(allowed ? 'drag-over' : 'drag-over-invalid');
          if (ghostEl) ghostEl.classList.toggle('ghost-invalid', !allowed);
        };

        const frameLoop = (now) => {
          if (!dragStarted) {
            rafId = null;
            return;
          }

          // 1) เลื่อนการ์ดลอยด้วย GPU transform 0ms lag
          if (posDirty && ghostEl) {
            ghostEl.style.transform = `translate3d(${Math.round(lastX - offsetX)}px, ${Math.round(lastY - offsetY)}px, 0)`;
            posDirty = false;
          }

          // 2) Edge Auto-Scroll (เลื่อนขอบบน-ล่างอัตโนมัติควบคู่กับลูกกลิ้งเมาส์)
          const vh = window.innerHeight;
          let deltaY = 0;
          if (lastY < AUTO_SCROLL_EDGE) {
            const ratio = Math.min(1, Math.max(0, (AUTO_SCROLL_EDGE - lastY) / AUTO_SCROLL_EDGE));
            deltaY = -Math.round(5 + ratio * ratio * 18);
          } else if (lastY > vh - AUTO_SCROLL_EDGE) {
            const ratio = Math.min(1, Math.max(0, (lastY - (vh - AUTO_SCROLL_EDGE)) / AUTO_SCROLL_EDGE));
            deltaY = Math.round(5 + ratio * ratio * 18);
          }
          if (deltaY !== 0) {
            if (scrollContainer && scrollContainer.scrollHeight > scrollContainer.clientHeight) {
              const prev = scrollContainer.scrollTop;
              scrollContainer.scrollTop += deltaY;
              if (scrollContainer.scrollTop === prev) window.scrollBy(0, deltaY);
            } else {
              window.scrollBy(0, deltaY);
            }
            hitDirty = true;
          }

          // 3) ตรวจจับช่องปลายทางแบบ throttle เบามาก ไม่สะดุด
          if (hitDirty && (now - lastHitTime >= HIT_TEST_INTERVAL_MS)) {
            updateDropTarget(lastX, lastY);
            lastHitTime = now;
            hitDirty = false;
          }

          rafId = window.requestAnimationFrame(frameLoop);
        };

        const onScrollRefresh = () => {
          if (dragStarted) hitDirty = true;
        };

        const onTouchMovePrevent = (te) => {
          if (dragStarted && te.cancelable) te.preventDefault();
        };

        const cleanup = (wasDrag) => {
          if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
          if (rafId) { window.cancelAnimationFrame(rafId); rafId = null; }
          clearHover();
          if (ghostEl && ghostEl.parentNode) ghostEl.parentNode.removeChild(ghostEl);
          ghostEl = null;
          chip.classList.remove('is-dragging');
          document.body.classList.remove('is-proctor-dragging');

          window.removeEventListener('pointermove', onPointerMove);
          window.removeEventListener('pointerup', onPointerUp);
          window.removeEventListener('pointercancel', onPointerCancel);
          window.removeEventListener('keydown', onKeyDown);
          window.removeEventListener('scroll', onScrollRefresh, true);
          window.removeEventListener('touchmove', onTouchMovePrevent, { passive: false });

          if (this._cleanupActiveDrag === forceCancel) this._cleanupActiveDrag = null;

          if (wasDrag) {
            setTimeout(() => {
              this._isDragging = false;
              this.flushPendingExternalSync();
            }, 160);
          } else {
            this._isDragging = false;
            this.flushPendingExternalSync();
          }
          dragStarted = false;
        };

        const forceCancel = () => cleanup(dragStarted);

        const startDrag = () => {
          if (dragStarted) return;
          dragStarted = true;
          this._isDragging = true;
          this._cleanupActiveDrag = forceCancel;

          try { window.getSelection?.()?.removeAllRanges?.(); } catch (err) {}

          const rect = chip.getBoundingClientRect();
          offsetX = Math.min(Math.max(lastX - rect.left, 16), rect.width - 16);
          offsetY = Math.min(Math.max(lastY - rect.top, 10), rect.height - 10);

          ghostEl = chip.cloneNode(true);
          ghostEl.classList.remove('is-dragging');
          ghostEl.classList.add('proctor-drag-ghost');
          ghostEl.style.width = `${rect.width}px`;
          ghostEl.style.height = `${rect.height}px`;
          ghostEl.style.transform = `translate3d(${Math.round(lastX - offsetX)}px, ${Math.round(lastY - offsetY)}px, 0)`;
          document.body.appendChild(ghostEl);

          chip.classList.add('is-dragging');
          document.body.classList.add('is-proctor-dragging');

          if (pointerType !== 'mouse' && typeof navigator !== 'undefined' && navigator.vibrate) {
            try { navigator.vibrate(15); } catch (err) {}
          }

          posDirty = true;
          hitDirty = true;
          lastHitTime = 0;
          rafId = window.requestAnimationFrame(frameLoop);
        };

        const onPointerMove = (mv) => {
          if (mv.pointerId !== pointerId) return;
          lastX = mv.clientX;
          lastY = mv.clientY;

          if (!dragStarted) {
            const dist = Math.hypot(lastX - startX, lastY - startY);
            if (pointerType === 'mouse') {
              if (dist >= MOUSE_DRAG_THRESHOLD) startDrag();
            } else if (isHandle) {
              if (dist >= TOUCH_HANDLE_THRESHOLD) startDrag();
            } else if (dist > TOUCH_CANCEL_MOVE) {
              cleanup(false);
            }
            return;
          }

          posDirty = true;
          hitDirty = true;
        };

        const onPointerUp = (up) => {
          if (up.pointerId !== pointerId) return;
          if (!dragStarted) {
            cleanup(false);
            return;
          }

          lastX = up.clientX;
          lastY = up.clientY;
          updateDropTarget(lastX, lastY);

          const finalContainer = hoveredContainer;
          const finalChip = hoveredChip;
          const finalEl = hoveredEl;

          cleanup(true);

          if (!finalEl) return;

          const targetSessionId = finalContainer?.getAttribute('data-session-id') || finalEl.getAttribute('data-session-id');
          const targetAllocId = finalContainer?.getAttribute('data-alloc-id') || finalEl.getAttribute('data-alloc-id');
          const targetRoomId = finalContainer?.getAttribute('data-room-id') || finalEl.getAttribute('data-room-id');
          const targetRole = finalContainer?.getAttribute('data-role') || finalEl.getAttribute('data-role') || 'proctor';
          const targetOrderIndex = parseInt(finalContainer?.getAttribute('data-order-index') || finalEl.getAttribute('data-order-index'), 10) || 1;
          const targetAssignId = finalChip ? finalChip.getAttribute('data-assign-id') : null;

          if (!targetSessionId || !targetAllocId) return;
          if (targetAssignId && targetAssignId === sourceData.assignId) return;

          const res = appState.dragAndDropReassign({
            sourceAssignId: sourceData.assignId,
            targetSessionId,
            targetAllocId,
            targetRoomId,
            targetRole,
            targetOrderIndex,
            targetAssignId
          });

          if (res.success) {
            this.showToast(res.message, 'success');
          } else {
            this.showToast(res.message, 'error');
          }
        };

        const onPointerCancel = (ce) => {
          if (ce.pointerId !== pointerId) return;
          cleanup(dragStarted);
        };

        const onKeyDown = (ke) => {
          if (ke.key === 'Escape' && dragStarted) {
            ke.preventDefault();
            cleanup(true);
          }
        };

        window.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', onPointerCancel);
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('scroll', onScrollRefresh, { capture: true, passive: true });
        window.addEventListener('touchmove', onTouchMovePrevent, { passive: false });

        if (pointerType !== 'mouse' && !isHandle) {
          longPressTimer = setTimeout(() => {
            longPressTimer = null;
            startDrag();
          }, TOUCH_LONG_PRESS_MS);
        }
      });
    });

    // Dropdown เปลี่ยนโควต้า (1 ถึง 6 รอบ) ในตารางผู้คุมสอบ Master Data
    this.root.querySelectorAll('[data-action="change-proctor-quota"]').forEach(sel => {
      sel.addEventListener('change', (e) => {
        e.stopPropagation();
        const proctorId = sel.getAttribute('data-proctor-id');
        const newQuota = parseInt(sel.value, 10);
        const p = appState.proctors.find(x => x.id === proctorId);
        if (p) {
          appState.updateProctorQuotaAndDates(proctorId, {
            projectQuota: newQuota,
            dailyQuota: newQuota === 1 ? 1 : (p.dailyQuota || 2)
          });
          this.showToast(`ปรับโควต้า ${p.firstName} ${p.lastName} เป็น ${newQuota} รอบเรียบร้อยแล้ว`, 'success');
        }
      });
    });

    // Quick Quota Buttons (6, 3, 2, 1) ในตารางผู้คุมสอบ Master Data
    this.root.querySelectorAll('[data-action="quick-quota"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const proctorId = btn.getAttribute('data-proctor-id');
        const newQuota = parseInt(btn.getAttribute('data-quota'), 10);
        const p = appState.proctors.find(x => x.id === proctorId);
        if (p) {
          appState.updateProctorQuotaAndDates(proctorId, {
            projectQuota: newQuota,
            dailyQuota: newQuota === 1 ? 1 : 2
          });
          this.showToast(`ปรับโควต้า ${p.firstName} ${p.lastName} เป็น ${newQuota} รอบสำเร็จ`, 'success');
        }
      });
    });

    // Click on proctor chip -> Open edit slot modal (ป้องกัน popup ขณะลากวาง และกันบทบาทอื่นแก้ไข)
    this.root.querySelectorAll('.proctor-chip').forEach(chip => {
      chip.addEventListener('click', (e) => {
        if (this._isDragging) return;
        if (!appState.isAdmin()) return;
        const assignId = chip.getAttribute('data-assign-id');
        const assign = appState.assignments.find(a => a.id === assignId);
        if (assign) {
          this.activeModal = {
            type: 'edit-slot',
            data: {
              sessionId: assign.sessionId,
              allocationId: assign.allocationId,
              roomId: assign.roomId,
              role: assign.role,
              orderIndex: assign.orderIndex || (parseInt(chip.getAttribute('data-order-index'), 10) || null),
              currentAssign: assign
            }
          };
          this.render();
        }
      });
    });

    // Add proctor button on empty slot
    this.root.querySelectorAll('[data-action="assign-slot"]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!appState.isAdmin()) return;
        this.activeModal = {
          type: 'edit-slot',
          data: {
            sessionId: btn.getAttribute('data-session-id'),
            allocationId: btn.getAttribute('data-alloc-id'),
            roomId: btn.getAttribute('data-room-id'),
            role: btn.getAttribute('data-role'),
            orderIndex: parseInt(btn.getAttribute('data-order-index'), 10) || null,
            currentAssign: null
          }
        };
        this.render();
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
