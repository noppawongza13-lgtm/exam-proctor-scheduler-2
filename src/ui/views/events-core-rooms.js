/**
 * Event Handlers: Core Navigation, Print & Interactive Room Floorplan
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

export function installEventsCoreRooms(AppViewClass) {
  const Mixin = class {
  attachCoreAndRoomsEvents() {
    // Delegated click handler for room modals, examinees, and subtabs (100% Resilient)
    if (!this._rootDelegatedBound) {
      this._rootDelegatedBound = true;
      const closeActiveModalCleanly = () => {
        const ctxMenu = document.getElementById('seat-context-menu');
        if (ctxMenu) ctxMenu.remove();
        this.activeModal = null;
        document.body.style.overflow = '';
        document.body.classList.remove('modal-open');
        this.render();
        this.flushPendingExternalSync();
      };

      // กดปุ่ม Escape เพื่อปิดเมนูคลิกขวาหรือปิดหน้าต่าง Modal ที่เปิดอยู่ได้ทันที
      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        const ctxMenu = document.getElementById('seat-context-menu');
        if (ctxMenu) {
          ctxMenu.remove();
          return;
        }
        if (this.activeModal) {
          e.preventDefault();
          closeActiveModalCleanly();
        }
      });

      this.root.addEventListener('click', async (e) => {
        // 0. Universal Modal Close & Cancel (Delegated - closes any open modal cleanly, including clicking dark backdrop)
        const modalCloseBtn = e.target.closest('#btn-cancel-cap-modal, #btn-cancel-cap-modal-2, #btn-close-room-floorplan-modal, #btn-close-room-floorplan-modal-2, #btn-close-modal, #btn-cancel-modal, #btn-close-modal-ready, #btn-close-csv-preview, #btn-cancel-csv-import, [data-action="close-modal"], .btn-close-modal, .modal-close');
        const clickedBackdrop = Boolean(
          e.target.classList &&
          (e.target.classList.contains('modal-overlay') || e.target.classList.contains('modal-backdrop'))
        );
        if (modalCloseBtn || clickedBackdrop) {
          e.preventDefault();
          e.stopPropagation();
          closeActiveModalCleanly();
          return;
        }

        // Open Room Floorplan Modal (Delegated)
        const openFloorplanBtn = e.target.closest('.btn-open-room-floorplan, [data-action="open-room-floorplan"]');
        if (openFloorplanBtn) {
          e.preventDefault();
          e.stopPropagation();
          const roomId = openFloorplanBtn.getAttribute('data-room-id');
          if (roomId) {
            this.activeModal = { type: 'room-floorplan', roomId };
            this.render();
          }
          return;
        }

        // Open Capacity Adjustment Modal (Delegated)
        const openCapBtn = e.target.closest('#btn-open-capacity-modal, [data-action="open-capacity-modal"]');
        if (openCapBtn) {
          e.preventDefault();
          e.stopPropagation();
          this.activeModal = { type: 'capacity-adjustment' };
          this.render();
          return;
        }

        // Tab Navigation on Sidebar, Teacher Portal Pills, and Mobile Bottom Bar (Delegated)
        const navItem = e.target.closest('.nav-item[data-tab], .mobile-nav-btn[data-tab], .teacher-nav-pill[data-tab]');
        if (navItem) {
          const tab = navItem.getAttribute('data-tab');
          if (tab) {
            e.preventDefault();
            this.setTab(tab);
            return;
          }
        }

        // Return to Admin Mode (when Admin is previewing Teacher Portal)
        const returnAdminBtn = e.target.closest('#btn-return-admin-mode');
        if (returnAdminBtn && this._savedAdminSession) {
          e.preventDefault();
          appState.setCurrentUser({ ...this._savedAdminSession });
          this._savedAdminSession = null;
          this.activeViewingProctorId = null;
          this.setTab('my-profile');
          return;
        }

        // Dashboard Subtab Switcher (ภาพรวม, ตารางรายบุคคล, ภาระงาน)
        const dashSubtabBtn = e.target.closest('#btn-subtab-dash-overview, #btn-subtab-dash-personal, #btn-subtab-dash-workload, [data-dashboard-subtab]');
        if (dashSubtabBtn) {
          e.preventDefault();
          e.stopPropagation();
          let subTab = dashSubtabBtn.getAttribute('data-dashboard-subtab');
          if (!subTab) {
            if (dashSubtabBtn.id === 'btn-subtab-dash-personal') subTab = 'personal';
            else if (dashSubtabBtn.id === 'btn-subtab-dash-workload') subTab = 'workload';
            else subTab = 'overview';
          }
          this.setDashboardSubTab(subTab);
          return;
        }

        // Link to Scheduler / Board Subview with optional proctor+session highlight (2s gold border)
        const gotoSchedBtn = e.target.closest('[data-action="goto-scheduler"]');
        if (gotoSchedBtn) {
          e.preventDefault();
          e.stopPropagation();
          const proctorId = gotoSchedBtn.getAttribute('data-proctor-id') || '';
          const sessionId = gotoSchedBtn.getAttribute('data-session-id') || '';
          const assignId = gotoSchedBtn.getAttribute('data-assign-id') || '';
          const allocId = gotoSchedBtn.getAttribute('data-alloc-id') || '';
          if (proctorId || sessionId) {
            this.openBoardForProctorSession({
              proctorId,
              sessionId,
              allocationId: allocId,
              assignmentId: assignId,
              durationMs: 2000
            });
          } else {
            this.setTab('scheduler');
          }
          return;
        }

        // Clear Proctor Search on Dashboard
        const clearProctorSearchBtn = e.target.closest('#btn-clear-proctor-search');
        if (clearProctorSearchBtn) {
          e.preventDefault();
          e.stopPropagation();
          this.proctorSearchQuery = '';
          this.render();
          return;
        }

        // 1. Modal Subtab Switcher (แผนผัง, สเปกห้อง, รอบการสอบ & ผู้คุมสอบ)
        const subtabBtn = e.target.closest('[data-room-detail-tab]');
        if (subtabBtn) {
          e.preventDefault();
          e.stopPropagation();
          const tab = subtabBtn.getAttribute('data-room-detail-tab');
          if (tab && this.roomDetailSubTab !== tab) {
            this.roomDetailSubTab = tab;
            this.render();
          }
          return;
        }

        // 2. Open Non-Exam Room Name Modal (สำหรับห้องทั่วไปที่ไม่ได้ใช้เป็นห้องสอบ)
        const nonExamBtn = e.target.closest('[data-action="view-non-exam-room"]');
        if (nonExamBtn) {
          e.preventDefault();
          e.stopPropagation();
          const roomCode = nonExamBtn.getAttribute('data-room-code');
          const roomName = nonExamBtn.getAttribute('data-room-name') || roomCode;
          const floor = nonExamBtn.getAttribute('data-floor') || '1';
          const desc = nonExamBtn.getAttribute('data-desc') || '';
          this.activeModal = {
            type: 'modal-non-exam-room',
            roomCode,
            roomName,
            floor,
            desc
          };
          this.render();
          return;
        }

        // 3. Open Room Detail / Seating Plan Modal
        const viewRoomBtn = e.target.closest('.btn-view-room-plan, .btn-view-examinee-blueprint, [data-action="view-room-detail"], [data-action="view-seating-plan"]');
        if (viewRoomBtn) {
          e.preventDefault();
          e.stopPropagation();
          const rId = viewRoomBtn.getAttribute('data-id') || viewRoomBtn.getAttribute('data-room-id') || viewRoomBtn.getAttribute('data-room-code');
          const room = appState.rooms.find(x =>
            (rId && (x.id === rId || x.roomCode === rId || x.code === rId || String(x.roomNumber) === rId))
          );
          if (room) {
            const action = viewRoomBtn.getAttribute('data-action');
            const highlightSeatNumber = viewRoomBtn.getAttribute('data-seat-number') || null;
            if (action === 'view-seating-plan' || viewRoomBtn.classList.contains('btn-view-examinee-blueprint')) {
              this.roomDetailSubTab = 'seating';
            }
            this.activeModal = {
              type: 'modal-room-detail',
              room,
              highlightSeatNumber
            };
            this.render();
          }
          return;
        }

        // 4. Examinees: Toggle Mock Tools Accordion
        const toggleMockBtn = e.target.closest('#btn-toggle-examinee-mock-tools');
        if (toggleMockBtn) {
          e.preventDefault();
          e.stopPropagation();
          this.isExamineeTestToolsOpen = !this.isExamineeTestToolsOpen;
          this.render();
          return;
        }

        // 5. Examinees: Close Mock Tools Accordion
        const closeMockBtn = e.target.closest('#btn-close-examinee-mock-tools');
        if (closeMockBtn) {
          e.preventDefault();
          e.stopPropagation();
          this.isExamineeTestToolsOpen = false;
          this.render();
          return;
        }

        // 6. Examinees: Clear All Examinees
        const clearAllBtn = e.target.closest('#btn-clear-all-examinees-main, #btn-clear-all-examinees-menu');
        if (clearAllBtn) {
          e.preventDefault();
          e.stopPropagation();
          const total = (appState.examinees || []).length;
          if (total === 0) {
            this.showOfficialAlert('ไม่มีข้อมูลผู้เข้าสอบในระบบ');
            return;
          }
          if (await this.showOfficialConfirm(` ยืนยันการล้างข้อมูลผู้เข้าสอบทั้งหมดหรือไม่?\n\nระบบจะลบข้อมูลผู้เข้าสอบทั้งหมด ${total} คน (ทั้งข้อมูลจริงและข้อมูลจำลอง)\nกด "ตกลง" เพื่อยืนยันการล้างข้อมูล`)) {
            const deleted = appState.clearAllExaminees();
            this.examineeCurrentPage = 1;
            this.showOfficialAlert(`ล้างข้อมูลผู้เข้าสอบทั้งหมดเรียบร้อยแล้ว (${deleted} คน)`);
            this.render();
          }
          return;
        }

        // 7. Examinees: Clear Mock Only
        const clearMockBtn = e.target.closest('#btn-clear-mock-examinees-direct');
        if (clearMockBtn) {
          e.preventDefault();
          e.stopPropagation();
          const mockCount = (appState.examinees || []).filter(ex => ex.isMock).length;
          if (await this.showOfficialConfirm(`คุณต้องการลบข้อมูลจำลอง (Mock) ทั้งหมด ${mockCount} คน ใช่หรือไม่? (ข้อมูลจริงจะไม่ถูกลบ)`)) {
            const deleted = appState.clearMockExaminees();
            this.showOfficialAlert(`ลบข้อมูลจำลองสำเร็จ ${deleted} คน`);
            this.render();
          }
          return;
        }

        // 8. Examinees: Add Direct Button
        const addExDirectBtn = e.target.closest('#btn-add-examinee-direct');
        if (addExDirectBtn) {
          e.preventDefault();
          e.stopPropagation();
          this.activeModal = {
            type: 'modal-master-examinees',
            data: null
          };
          this.render();
          return;
        }

        // 0. Examinees: Top-Level Exam Project Tabs (แยก ก.พ. / คุรุสภา)
        const projBtn = e.target.closest('[data-examinee-project]');
        if (projBtn) {
          e.preventDefault();
          e.stopPropagation();
          const nextProj = projBtn.getAttribute('data-examinee-project');
          this.examineeProject = (nextProj === 'KSP_69') ? 'KSP_69' : 'OCSC_69';
          this.examineeFilterSession = 'all';
          this.examineeFilterLevel = 'all';
          this.examineeFilterRoom = 'all';
          this.examineeSummaryFilter = 'all';
          this.examineeCurrentPage = 1;
          this.render();
          return;
        }

        // 0.5 Examinees: 4 Summary KPI Cards Click
        const exSummaryCard = e.target.closest('[data-examinee-summary]');
        if (exSummaryCard) {
          e.preventDefault();
          e.stopPropagation();
          const key = exSummaryCard.getAttribute('data-examinee-summary') || 'all';
          this.examineeSummaryFilter = (this.examineeSummaryFilter === key && key !== 'all') ? 'all' : key;
          this.examineeFilterUnseatedOnly = (this.examineeSummaryFilter === 'unseated');
          this.examineeCurrentPage = 1;
          this.render();
          return;
        }

        // 0.7 Examinees: Collapsible Floor 1 / Floor 2 Toggle
        const floorToggleBtn = e.target.closest('#btn-toggle-examinee-floor-bar');
        if (floorToggleBtn) {
          e.preventDefault();
          e.stopPropagation();
          this.isExamineeFloorPickerOpen = !this.isExamineeFloorPickerOpen;
          this.render();
          return;
        }

        // 0.8 Examinees: Per-row PDPA Eye Toggle
        const eyeBtn = e.target.closest('[data-action="toggle-examinee-eye"]');
        if (eyeBtn) {
          e.preventDefault();
          e.stopPropagation();
          const targetId = String(eyeBtn.getAttribute('data-id') || '');
          if (targetId) {
            if (!(this.examineeUnmaskedIds instanceof Set)) this.examineeUnmaskedIds = new Set();
            if (this.examineeUnmaskedIds.has(targetId)) this.examineeUnmaskedIds.delete(targetId);
            else this.examineeUnmaskedIds.add(targetId);
            this.render();
          }
          return;
        }

        // 9. Examinees: Auto Allocate Seats Direct
        const autoSeatBtn = e.target.closest('#btn-auto-allocate-seats-direct, #btn-quick-auto-seat, #btn-auto-allocate-seats-menu');
        if (autoSeatBtn) {
          e.preventDefault();
          e.stopPropagation();
          const activeProj = this.examineeProject === 'KSP_69' ? 'KSP_69' : 'OCSC_69';
          const sessId = this.examineeFilterSession !== 'all'
            ? this.examineeFilterSession
            : (appState.examinees.find(ex => inferExamProject(ex) === activeProj)?.sessionId || appState.sessions[0]?.id || 'S01');
          const conflictProj = appState.findSessionProjectConflict(sessId, activeProj);
          if (conflictProj) {
            this.showOfficialNotice({
              variant: 'warning',
              title: 'ไม่สามารถจัดที่นั่งรวมโครงการได้',
              subtitle: 'ระบบบริหารจัดการศูนย์สอบ ETMS มหาวิทยาลัยราชภัฏบุรีรัมย์',
              message: `รอบสอบ ${sessId} ถูกใช้งานโดย "${EXAM_PROJECTS[conflictProj]?.name || conflictProj}" แล้ว กรุณาเลือกรอบสอบอื่น`
            });
            return;
          }
          const count = appState.autoAllocateSeats(sessId, activeProj);
          this.showOfficialNotice({
            variant: 'success',
            title: 'จัดที่นั่งสอบอัตโนมัติเรียบร้อยแล้ว',
            subtitle: `รอบสอบ ${sessId} • ${EXAM_PROJECTS[activeProj]?.name || activeProj}`,
            metrics: [
              { label: 'จัดที่นั่งสำเร็จ', value: `${count} คน`, color: '#059669' },
              { label: 'รอบสอบ', value: sessId }
            ],
            note: 'ระบบจัดเรียงเลขที่นั่งตามลำดับห้องสอบมาตรฐาน อาคาร 17 (ห้อง 17108–17213) เรียบร้อยแล้ว'
          });
          return;
        }

        // 10. Examinees: Room Filter Chips
        const roomChipBtn = e.target.closest('[data-examinee-room]');
        if (roomChipBtn) {
          e.preventDefault();
          e.stopPropagation();
          this.examineeFilterRoom = roomChipBtn.getAttribute('data-examinee-room');
          this.examineeCurrentPage = 1;
          this.render();
          return;
        }

        // 11. Examinees: Mock Generation Presets (แยกโครงการ ไม่ปะปนในรอบเดียวกัน)
        const runMockForActiveProject = (count) => {
          const activeProj = this.examineeProject === 'KSP_69' ? 'KSP_69' : 'OCSC_69';
          let sessId = this.examineeFilterSession !== 'all'
            ? this.examineeFilterSession
            : (appState.sessions.find(s => !appState.findSessionProjectConflict(s.id, activeProj))?.id || appState.sessions[0]?.id || 'S01');
          const conflictProj = appState.findSessionProjectConflict(sessId, activeProj);
          if (conflictProj) {
            this.showOfficialAlert(`รอบสอบ ${sessId} มีผู้เข้าสอบของ "${EXAM_PROJECTS[conflictProj]?.name || conflictProj}" อยู่แล้ว\nไม่สามารถนำผู้สมัคร ก.พ. และ คุรุสภา มาจัดลงรอบเดียวกันได้ กรุณาเลือกรอบสอบอื่น`);
            return;
          }
          appState.generateMockExaminees(count, sessId, { examProject: activeProj });
          this.render();
        };
        const mock20 = e.target.closest('#btn-mock-gen-20');
        if (mock20) {
          e.preventDefault();
          e.stopPropagation();
          runMockForActiveProject(20);
          return;
        }
        const mock100 = e.target.closest('#btn-mock-gen-100');
        if (mock100) {
          e.preventDefault();
          e.stopPropagation();
          runMockForActiveProject(100);
          return;
        }
        const mock520 = e.target.closest('#btn-mock-gen-520');
        if (mock520) {
          e.preventDefault();
          e.stopPropagation();
          runMockForActiveProject(520);
          return;
        }
        const mockCustom = e.target.closest('#btn-mock-gen-custom');
        if (mockCustom) {
          e.preventDefault();
          e.stopPropagation();
          const count = parseInt(this.root.querySelector('#input-custom-mock-count')?.value || '50', 10);
          runMockForActiveProject(count);
          return;
        }
      });
    }
    // 1. จัดการเหตุการณ์ในแถบมหาวิทยาลัย (University Header & Visitor Portal)
    this.attachUniversityAndVisitorEvents();

    // นำทางแท็บหลักบน Sidebar
    this.root.querySelectorAll('.nav-item').forEach(el => {
      el.addEventListener('click', () => {
        const tab = el.getAttribute('data-tab');
        if (tab) {
          try { el.blur(); } catch (_) {}
          const sidebar = this.root.querySelector('.sidebar');
          const rail = this.root.querySelector('.sidebar-rail');
          const container = this.root.querySelector('.app-container');
          if (sidebar) sidebar.classList.remove('is-expanded');
          if (rail) rail.classList.remove('is-expanded');
          if (container) container.classList.remove('sidebar-is-expanded');
          this.setTab(tab);
        }
      });
    });

    // เริ่มการทำงานระบบควบคุม Sidebar (Hover Intent 130ms, Leave Delay 200ms, Push/Overlay Sync)
    this.attachSidebarController();

    // นำทางแท็บด่วนบน Mobile Bottom Bar
    this.root.querySelectorAll('.mobile-nav-btn[data-tab]').forEach(el => {
      el.addEventListener('click', () => {
        const tab = el.getAttribute('data-tab');
        if (tab) this.setTab(tab);
      });
    });

    // นำทางข้ามหน้าแบบ Quick Link
    this.root.querySelectorAll('[data-goto-master]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        this.setTab('master-data');
      });
    });
    this.root.querySelectorAll('[data-goto-proctors]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        this.setTab('proctors');
      });
    });
    this.root.querySelectorAll('[data-goto-rooms]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        this.setTab('rooms');
      });
    });

    // เปิด / ปิด Sidebar Drawer บนมือถือ
    const toggleMobileSidebar = (forceState) => {
      const sidebar = this.root.querySelector('.sidebar');
      const backdrop = this.root.querySelector('#sidebar-backdrop');
      if (!sidebar) return;
      const isOpen = forceState !== undefined ? forceState : !sidebar.classList.contains('mobile-open');
      sidebar.classList.toggle('mobile-open', isOpen);
      if (backdrop) backdrop.classList.toggle('active', isOpen);
      document.body.style.overflow = isOpen ? 'hidden' : '';
    };

    const mobileToggleBtn = this.root.querySelector('#btn-toggle-mobile-sidebar');
    if (mobileToggleBtn) {
      mobileToggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleMobileSidebar();
      });
    }

    const adminBottomMoreBtn = this.root.querySelector('#btn-admin-bottom-more');
    if (adminBottomMoreBtn) {
      adminBottomMoreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleMobileSidebar();
      });
    }

    this.root.querySelectorAll('.admin-bottom-nav-item[data-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextTab = btn.getAttribute('data-tab');
        if (nextTab) {
          this.setTab(nextTab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    });

    const mobileCloseBtn = this.root.querySelector('#btn-close-mobile-sidebar');
    if (mobileCloseBtn) {
      mobileCloseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleMobileSidebar(false);
      });
    }

    const backdrop = this.root.querySelector('#sidebar-backdrop');
    if (backdrop) {
      backdrop.addEventListener('click', () => toggleMobileSidebar(false));
    }

    const bottomMoreBtn = this.root.querySelector('#btn-bottom-more-menu');
    if (bottomMoreBtn) {
      bottomMoreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleMobileSidebar(true);
      });
    }

    // สลับโหมดสี Dark / Light ที่ Topbar (Quick Theme สำหรับทุกบทบาท Admin / Teacher / Proctor)
    const quickThemeBtn = this.root.querySelector('#btn-topbar-quick-theme');
    if (quickThemeBtn) {
      quickThemeBtn.addEventListener('click', () => {
        const currentEffective = document.documentElement.getAttribute('data-theme') || 'light';
        const nextTheme = currentEffective === 'dark' ? 'light' : 'dark';
        this.applyTheme(nextTheme);
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('bru_ui_theme', nextTheme);
        }
        const themeSelect = this.root.querySelector('#setting-theme');
        if (themeSelect) {
          themeSelect.value = nextTheme;
        }
        try { quickThemeBtn.blur(); } catch (_) {}
      });
    }

    // สลับโหมดสี Dark / Light (รองรับปุ่มเดิม)
    const themeBtn = this.root.querySelector('#btn-toggle-theme');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const currentEffective = document.documentElement.getAttribute('data-theme') || 'light';
        const nextTheme = currentEffective === 'dark' ? 'light' : 'dark';
        this.applyTheme(nextTheme);
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('bru_ui_theme', nextTheme);
        }
        try { themeBtn.blur(); } catch (_) {}
      });
    }

    // Show License Modal
    const showLicenseBtn = this.root.querySelector('#btn-show-license');
    if (showLicenseBtn) {
      showLicenseBtn.addEventListener('click', () => {
        this.activeModal = { type: 'modal-license' };
        this.render();
      });
    }

    // AI Agent Chat Form Submit
    const agentChatForm = this.root.querySelector('#form-agent-chat');
    if (agentChatForm) {
      agentChatForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = this.root.querySelector('#input-agent-chat');
        if (!input) return;
        const msg = input.value.trim();
        if (!msg) return;
        input.value = '';
        await this.aiAgent.processMessage(msg);
        this.render();
        setTimeout(() => {
          const box = this.root.querySelector('#agent-messages-box');
          if (box) box.scrollTop = box.scrollHeight;
        }, 50);
      });
    }

    // Quick Prompt Triggers in AI Chat (Hero Cards, Telemetry Pills, Bottom Chips)
    this.root.querySelectorAll('[data-quick-prompt]').forEach(chip => {
      chip.addEventListener('click', async () => {
        const prompt = chip.getAttribute('data-quick-prompt');
        if (prompt) {
          await this.aiAgent.processMessage(prompt);
          this.render();
          setTimeout(() => {
            const box = this.root.querySelector('#agent-messages-box');
            if (box) box.scrollTop = box.scrollHeight;
          }, 50);
        }
      });
    });

    // Action buttons inside AI Agent messages
    this.root.querySelectorAll('.agent-action-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const prompt = btn.getAttribute('data-agent-prompt');
        const actId = btn.getAttribute('data-agent-action');
        if (prompt) {
          await this.aiAgent.processMessage(prompt);
          this.render();
          setTimeout(() => {
            const box = this.root.querySelector('#agent-messages-box');
            if (box) box.scrollTop = box.scrollHeight;
          }, 50);
          return;
        }

        if (actId === 'run-auto-schedule') {
          this.runSolverWithFeedback();
        } else if (actId === 'export-pdf') {
          openPrintableSignoffSheets({
            assignments: appState.assignments,
            sessions: appState.sessions,
            proctors: appState.proctors,
            rooms: appState.rooms,
            allocations: appState.allocations,
            settings: appState.settings
          });
        } else if (actId === 'nav-what-if') {
          this.setTab('what-if');
        } else if (actId === 'nav-scheduler') {
          this.setTab('scheduler');
        } else if (actId === 'open-license-modal') {
          this.activeModal = { type: 'modal-license' };
          this.render();
        }
      });
    });

    // Clear Chat
    const clearChatBtn = this.root.querySelector('#btn-clear-chat');
    if (clearChatBtn) {
      clearChatBtn.addEventListener('click', async () => {
        if (await this.showOfficialConfirm('คุณต้องการล้างประวัติการสนทนากับ AI Agent ใช่หรือไม่?')) {
          this.aiAgent.chatHistory = this.aiAgent.chatHistory.slice(0, 1);
          this.render();
        }
      });
    }

    // Undo / Redo
    const undoBtn = this.root.querySelector('#btn-undo');
    if (undoBtn) undoBtn.addEventListener('click', () => appState.undo());
    const redoBtn = this.root.querySelector('#btn-redo');
    if (redoBtn) redoBtn.addEventListener('click', () => appState.redo());

    // Export Excel & PDF
    const exportExcelBtn = this.root.querySelector('#btn-export-excel');
    if (exportExcelBtn) {
      exportExcelBtn.addEventListener('click', () => {
        exportExcelWorkbook({
          assignments: appState.assignments,
          sessions: appState.sessions,
          proctors: appState.proctors,
          rooms: appState.rooms,
          allocations: appState.allocations
        });
      });
    }

    // สลับดูผู้คุมสอบด่วนบนมือถือ (Mobile Proctor Selector)
    const proctorMobileSelect = this.root.querySelector('#select-active-proctor-mobile');
    if (proctorMobileSelect) {
      proctorMobileSelect.addEventListener('change', (e) => {
        const val = e.target.value;
        if (val === 'admin') {
          appState.setCurrentUser({
            id: 'admin',
            role: 'admin',
            name: 'ผู้ดูแลระบบ (Admin)',
            proctorId: null
          });
          this.activeViewingProctorId = null;
          this.currentTab = 'my-profile';
        } else {
          const p = appState.proctors.find(x => x.id === val);
          if (p) {
            appState.setCurrentUser({
              id: p.id,
              role: p.proctorType === 'faculty' ? 'teacher' : 'proctor',
              name: appState.formatProctorDisplayName(p),
              proctorId: p.id
            });
            this.activeViewingProctorId = p.id;
          }
        }
        this.render();
      });
    }

    // สลับดูวันสะดวกและโควต้าของผู้คุมสอบ
    const proctorAvailSelect = this.root.querySelector('#select-active-proctor-avail');
    if (proctorAvailSelect) {
      proctorAvailSelect.addEventListener('change', (e) => {
        const val = e.target.value;
        if (val === 'admin') {
          appState.setCurrentUser({
            id: 'admin',
            role: 'admin',
            name: 'ผู้ดูแลระบบ (Admin)',
            proctorId: null
          });
          this.activeViewingProctorId = null;
          this.currentTab = 'my-profile';
        } else {
          const p = appState.proctors.find(x => x.id === val);
          if (p) {
            appState.setCurrentUser({
              id: p.id,
              role: p.proctorType === 'faculty' ? 'teacher' : 'proctor',
              name: appState.formatProctorDisplayName(p),
              proctorId: p.id
            });
            this.activeViewingProctorId = p.id;
          }
        }
        this.render();
      });
    }

    // พิมพ์ตารางคุมสอบของฉัน (PDF) จากหน้า my-profile
    const handlePrintMySchedule = () => {
      const p = appState.getLoggedInProctor() || (this.activeViewingProctorId ? appState.proctors.find(x => x.id === this.activeViewingProctorId) : appState.proctors[0]);
      if (p) {
        openPersonalDutySheet({
          proctor: p,
          assignments: appState.assignments,
          sessions: appState.sessions,
          rooms: appState.rooms,
          settings: appState.settings
        });
      }
    };

    const printMyScheduleBtn = this.root.querySelector('#btn-print-my-schedule');
    if (printMyScheduleBtn) {
      printMyScheduleBtn.addEventListener('click', handlePrintMySchedule);
    }

    this.root.querySelectorAll('[data-action="print-my-schedule"]').forEach(btn => {
      btn.addEventListener('click', handlePrintMySchedule);
    });

    this.root.querySelectorAll('[data-action="sudden-leave"]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.activeModal = { type: 'sudden-leave', data: null };
        this.render();
      });
    });

    const exportPdfBtn = this.root.querySelector('#btn-export-pdf');
    if (exportPdfBtn) {
      exportPdfBtn.addEventListener('click', () => {
        const loggedProctor = appState.getLoggedInProctor();
        if (loggedProctor) {
          // หากเป็นอาจารย์หรือผู้คุมสอบ เปิด modal ให้เลือกรูปแบบที่ต้องการพิมพ์
          this.activeModal = {
            type: 'choose-pdf-type',
            proctor: loggedProctor
          };
          this.render();
          return;
        }

        openPrintableSignoffSheets({
          assignments: appState.assignments,
          sessions: appState.sessions,
          proctors: appState.proctors,
          rooms: appState.rooms,
          allocations: appState.allocations,
          settings: appState.settings
        });
      });
    }

    // Modal: choose-pdf-type triggers
    const doPrintPersonal = this.root.querySelector('#btn-do-print-personal');
    if (doPrintPersonal && this.activeModal?.proctor) {
      doPrintPersonal.addEventListener('click', () => {
        const p = this.activeModal.proctor;
        this.activeModal = null;
        this.render();
        openPersonalDutySheet({
          proctor: p,
          assignments: appState.assignments,
          sessions: appState.sessions,
          rooms: appState.rooms,
          settings: appState.settings
        });
      });
    }

    const doPrintAllRooms = this.root.querySelector('#btn-do-print-all-rooms');
    if (doPrintAllRooms) {
      doPrintAllRooms.addEventListener('click', () => {
        this.activeModal = null;
        this.render();
        openPrintableSignoffSheets({
          assignments: appState.assignments,
          sessions: appState.sessions,
          proctors: appState.proctors,
          rooms: appState.rooms,
          allocations: appState.allocations,
          settings: appState.settings
        });
      });
    }

    // พิมพ์ชุดป้ายติดบอร์ดหน้าห้องสอบและผังที่นั่งจริง (10 ห้อง 520 ที่นั่ง) จาก Topbar
    const printDoorSignsBtn = this.root.querySelector('#btn-print-door-signs');
    if (printDoorSignsBtn) {
      printDoorSignsBtn.addEventListener('click', () => {
        openPrintableDoorSignsAndSeatingPlan({
          rooms: appState.rooms,
          sessions: appState.sessions,
          settings: appState.settings
        });
      });
    }

    // พิมพ์ชุดป้ายติดหน้าห้องสอบจาก Modal
    const doPrintDoorSigns = this.root.querySelector('#btn-do-print-door-signs');
    if (doPrintDoorSigns) {
      doPrintDoorSigns.addEventListener('click', () => {
        this.activeModal = null;
        this.render();
        openPrintableDoorSignsAndSeatingPlan({
          rooms: appState.rooms,
          sessions: appState.sessions,
          settings: appState.settings
        });
      });
    }

    // พิมพ์คำสั่งแต่งตั้งคณะกรรมการคุมสอบ (ก.พ.) ฉบับทางการตราครุฑ จาก Topbar
    const printAppointmentOrderBtn = this.root.querySelector('#btn-print-appointment-order');
    if (printAppointmentOrderBtn) {
      printAppointmentOrderBtn.addEventListener('click', () => {
        const activeAssignments = (appState.confirmedAssignments && appState.confirmedAssignments.length > 0)
          ? appState.confirmedAssignments
          : appState.assignments;
        openPrintableAppointmentOrder({
          assignments: activeAssignments,
          sessions: appState.sessions,
          proctors: appState.proctors,
          rooms: appState.rooms,
          allocations: appState.allocations,
          settings: appState.settings
        });
      });
    }

    // --- ศูนย์รวมเอกสารพิมพ์และส่งออก (Export & Printing Center Hub Events) ---
    const onPrintAppointmentOrderHub = () => {
      const activeAssignments = (appState.confirmedAssignments && appState.confirmedAssignments.length > 0)
        ? appState.confirmedAssignments
        : appState.assignments;
      openPrintableAppointmentOrder({
        assignments: activeAssignments,
        sessions: appState.sessions,
        proctors: appState.proctors,
        rooms: appState.rooms,
        allocations: appState.allocations,
        settings: appState.settings
      });
    };
    const hubPrintApptTop = this.root.querySelector('#btn-hub-print-appointment-order-top');
    if (hubPrintApptTop) hubPrintApptTop.addEventListener('click', onPrintAppointmentOrderHub);
    const hubPrintAppt = this.root.querySelector('#btn-hub-print-appointment-order');
    if (hubPrintAppt) hubPrintAppt.addEventListener('click', onPrintAppointmentOrderHub);

    const hubPrintSignoff = this.root.querySelector('#btn-hub-print-signoff');
    if (hubPrintSignoff) {
      hubPrintSignoff.addEventListener('click', () => {
        const activeAssignments = (appState.confirmedAssignments && appState.confirmedAssignments.length > 0)
          ? appState.confirmedAssignments
          : appState.assignments;
        openPrintableSignoffSheets({
          assignments: activeAssignments,
          sessions: appState.sessions,
          proctors: appState.proctors,
          rooms: appState.rooms,
          allocations: appState.allocations,
          settings: appState.settings
        });
      });
    }

    const hubPrintSwapMemo = this.root.querySelector('#btn-hub-print-swap-memo');
    if (hubPrintSwapMemo) {
      hubPrintSwapMemo.addEventListener('click', () => {
        const latestDoc = appState.swapDocHistory && appState.swapDocHistory.length > 0
          ? appState.swapDocHistory[0]
          : null;
        openPrintableSwapMemo({
          swaps: latestDoc?.swaps || appState.pendingSwaps || [],
          docNumber: latestDoc?.docNumber || appState.getNextSwapDocNumber?.() || 'อว 0624.๘/752',
          issuedDate: latestDoc?.issuedAt || new Date().toISOString(),
          note: latestDoc?.note || '',
          settings: appState.settings
        });
      });
    }

    const hubPrintDoorSigns = this.root.querySelector('#btn-hub-print-door-signs');
    if (hubPrintDoorSigns) {
      hubPrintDoorSigns.addEventListener('click', () => {
        openPrintableDoorSignsAndSeatingPlan({
          rooms: appState.rooms,
          sessions: appState.sessions,
          settings: appState.settings,
          mode: 'door-signs'
        });
      });
    }
    const hubPrintRegulations = this.root.querySelector('#btn-hub-print-regulations');
    if (hubPrintRegulations) {
      hubPrintRegulations.addEventListener('click', () => {
        openPrintableDoorSignsAndSeatingPlan({
          rooms: appState.rooms,
          sessions: appState.sessions,
          settings: appState.settings,
          mode: 'regulations'
        });
      });
    }
    const hubPrintSeatingPlan = this.root.querySelector('#btn-hub-print-seating-plan');
    if (hubPrintSeatingPlan) {
      hubPrintSeatingPlan.addEventListener('click', () => {
        openPrintableDoorSignsAndSeatingPlan({
          rooms: appState.rooms,
          sessions: appState.sessions,
          settings: appState.settings,
          mode: 'seating-plans'
        });
      });
    }
    const hubPrintSeatingPlanRoom = this.root.querySelector('#btn-hub-print-seating-plan-room');
    if (hubPrintSeatingPlanRoom) {
      hubPrintSeatingPlanRoom.addEventListener('click', () => {
        const sel = this.root.querySelector('#hub-select-seating-plan-room');
        const rId = sel ? sel.value : null;
        openPrintableDoorSignsAndSeatingPlan({
          rooms: appState.rooms,
          sessions: appState.sessions,
          settings: appState.settings,
          targetRoomId: rId,
          mode: 'seating-plans'
        });
      });
    }

    const hubPrintSeatSlipsAll = this.root.querySelector('#btn-hub-print-seat-slips-all');
    if (hubPrintSeatSlipsAll) {
      hubPrintSeatSlipsAll.addEventListener('click', () => {
        openPrintableSeatSlips(appState, null);
      });
    }

    const hubPrintSeatSlipsRoom = this.root.querySelector('#btn-hub-print-seat-slips-room');
    if (hubPrintSeatSlipsRoom) {
      hubPrintSeatSlipsRoom.addEventListener('click', () => {
        const sel = this.root.querySelector('#hub-select-seat-slip-room');
        const rId = sel ? sel.value : null;
        openPrintableSeatSlips(appState, rId);
      });
    }

    const openExamineeExportPreview = (mode) => {
      const targetSessionId = this.exportPreviewSessionId || appState.examinees?.[0]?.sessionId || appState.sessions?.[0]?.id || 'S01';
      const targetRoomCode = this.exportPreviewRoomCode || '17108';
      const opened = openExamineeOfficialSheetsNewWindow({
        mode,
        appState,
        sessionId: targetSessionId,
        roomCode: targetRoomCode,
        maskPDPA: Boolean(this.exportPreviewMaskPDPA)
      });
      if (!opened) {
        this.exportPreviewMode = mode;
        this.exportPreviewSessionId = targetSessionId;
        this.exportPreviewRoomCode = targetRoomCode;
        this.render();
      }
    };

    const hubPreviewExamineeReg = this.root.querySelector('#btn-hub-preview-examinee-reg');
    if (hubPreviewExamineeReg) {
      hubPreviewExamineeReg.addEventListener('click', () => openExamineeExportPreview('examinee-reg'));
    }

    const hubPrintExaminees = this.root.querySelector('#btn-hub-print-examinees');
    if (hubPrintExaminees) {
      hubPrintExaminees.addEventListener('click', () => openExamineeExportPreview('examinee-room'));
    }

    this.root.querySelector('#btn-export-preview-back')?.addEventListener('click', () => {
      this.exportPreviewMode = null;
      this.render();
    });

    this.root.querySelectorAll('[data-export-doc-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextMode = btn.getAttribute('data-export-doc-mode');
        if (nextMode === 'examinee-reg' || nextMode === 'examinee-room') {
          this.exportPreviewMode = nextMode;
          this.render();
        }
      });
    });

    this.root.querySelector('#select-export-preview-session')?.addEventListener('change', (e) => {
      this.exportPreviewSessionId = e.target.value;
      this.render();
    });

    this.root.querySelector('#select-export-preview-room')?.addEventListener('change', (e) => {
      this.exportPreviewRoomCode = e.target.value;
      this.render();
    });

    this.root.querySelector('#btn-export-preview-pdpa')?.addEventListener('change', (e) => {
      this.exportPreviewMaskPDPA = e.target.checked;
      this.render();
    });

    this.root.querySelector('#btn-export-preview-print')?.addEventListener('click', () => {
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.add('is-export-a4-printing');
        const cleanupPrint = () => {
          document.body.classList.remove('is-export-a4-printing');
          window.removeEventListener('afterprint', cleanupPrint);
        };
        window.addEventListener('afterprint', cleanupPrint);
        setTimeout(() => {
          window.print();
          setTimeout(cleanupPrint, 800);
        }, 60);
      }
    });

    this.root.querySelectorAll('[data-export-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextCat = btn.getAttribute('data-export-cat');
        if (nextCat && this.exportHubCategory !== nextCat) {
          this.exportHubCategory = nextCat;
          this.render();
        }
      });
    });

    const hubPrintMySchedule = this.root.querySelector('#btn-hub-print-my-schedule');
    if (hubPrintMySchedule) {
      hubPrintMySchedule.addEventListener('click', handlePrintMySchedule);
    }

    const onExportExcelHub = () => {
      exportExcelWorkbook({
        assignments: appState.assignments,
        sessions: appState.sessions,
        proctors: appState.proctors,
        rooms: appState.rooms,
        allocations: appState.allocations,
        settings: appState.settings
      });
    };
    const hubExportExcelTop = this.root.querySelector('#btn-hub-export-excel-top');
    if (hubExportExcelTop) hubExportExcelTop.addEventListener('click', onExportExcelHub);
    const hubExportExcel = this.root.querySelector('#btn-hub-export-excel');
    if (hubExportExcel) hubExportExcel.addEventListener('click', onExportExcelHub);

    const hubExportCsv = this.root.querySelector('#btn-hub-export-csv');
    if (hubExportCsv) {
      hubExportCsv.addEventListener('click', () => {
        exportToCSV('proctors', appState.proctors);
      });
    }

    const hubExportExamineesCsv = this.root.querySelector('#btn-hub-export-examinees-csv');
    if (hubExportExamineesCsv) {
      hubExportExamineesCsv.addEventListener('click', () => {
        triggerCSVDownload(exportExamineesToCSV(appState.examinees || []), `examinees_all_${Date.now()}.csv`);
      });
    }

    // พิมพ์คำสั่งแต่งตั้งคณะกรรมการคุมสอบจาก Modal
    const doPrintAppointmentOrder = this.root.querySelector('#btn-do-print-appointment-order');
    if (doPrintAppointmentOrder) {
      doPrintAppointmentOrder.addEventListener('click', () => {
        this.activeModal = null;
        this.render();
        const activeAssignments = (appState.confirmedAssignments && appState.confirmedAssignments.length > 0)
          ? appState.confirmedAssignments
          : appState.assignments;
        openPrintableAppointmentOrder({
          assignments: activeAssignments,
          sessions: appState.sessions,
          proctors: appState.proctors,
          rooms: appState.rooms,
          allocations: appState.allocations,
          settings: appState.settings
        });
      });
    }

    // คลิกดูแผนผังห้องสอบ (Seating Chart Modal)
    this.root.querySelectorAll('[data-action="view-seating-plan"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const rId = btn.getAttribute('data-id');
        const room = appState.rooms.find(x => x.id === rId);
        if (room) {
          this.roomDetailSubTab = 'seating';
          this.activeModal = {
            type: 'modal-room-detail',
            room
          };
          this.render();
        }
      });
    });

    // คลิกดูรายละเอียดห้องสอบ (Room Detail Modal)
    this.root.querySelectorAll('[data-action="view-room-detail"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const rId = btn.getAttribute('data-id');
        const room = appState.rooms.find(x => x.id === rId);
        if (room) {
          this.activeModal = {
            type: 'modal-room-detail',
            room
          };
          this.render();
        }
      });
    });

    // แสดงข้อมูลห้องแบบ Realtime เมื่อเลื่อนเมาส์ไปบนรูปทรงห้องในผังอาคาร
    this.root.querySelectorAll('.blueprint-svg-room').forEach(poly => {
      poly.addEventListener('mouseenter', () => {
        const code = poly.getAttribute('data-room-code');
        const name = poly.getAttribute('data-room-name');
        const isExam = poly.getAttribute('data-is-exam') === 'true';
        const examInfo = poly.getAttribute('data-exam-info') || '';

        const banner = this.root.querySelector('#blueprint-live-banner-f1') || this.root.querySelector('#blueprint-live-banner-f2');
        if (banner) {
          if (isExam) {
            banner.innerHTML = `
              
              <span class="banner-text"><strong>ห้อง ${code} : ${name}</strong> • <span class="badge badge-primary" style="font-size:11.5px; padding:2px 7px;">${examInfo}</span> <span style="color:var(--primary-600); font-weight:700; margin-left:8px;">คลิกเพื่อเปิดผังที่นั่ง & สเปกห้อง</span></span>
            `;
          } else {
            banner.innerHTML = `
              
              <span class="banner-text"><strong>ห้อง ${code} : ${name}</strong> ${examInfo ? `• ${examInfo}` : ''}</span>
            `;
          }
        }
      });

      poly.addEventListener('mouseleave', () => {
        const banner = this.root.querySelector('#blueprint-live-banner-f1') || this.root.querySelector('#blueprint-live-banner-f2');
        if (banner) {
          banner.innerHTML = `
            
            <span class="banner-text">เลื่อนเมาส์ไปที่ห้องเพื่อดูรายละเอียด • <strong>คลิกที่ห้องสอบ (กรอบสีม่วง)</strong> เพื่อเปิดผังที่นั่งจริงและข้อมูลห้อง</span>
          `;
        }
      });
    });

    // สลับแท็บใน Modal รายละเอียดห้องสอบ (Direct + Delegation)
    this.root.querySelectorAll('[data-room-detail-tab]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const tab = btn.getAttribute('data-room-detail-tab');
        if (tab) {
          this.roomDetailSubTab = tab;
          this.render();
        }
      });
    });

    // สลับมุมมองผังอาคาร 17 (Table / Floor 1 / Floor 2 / Directory)
    this.root.querySelectorAll('[data-floor-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.roomsViewMode = btn.getAttribute('data-floor-mode');
        this.render();
      });
    });

    // ----------------------------------------------------
    // หน้าจัดการห้องสอบ: สลับ 4 แท็บหลักระดับบน
    // 1. ผังห้องสอบและที่นั่ง (seating-grid)
    // 2. ตารางห้องสอบ (table)
    // 3. ผังอาคาร 17 (blueprint)
    // 4. สารบบอาคาร 17 (directory)
    // ----------------------------------------------------
    const btnRoomsSeating = this.root.querySelector('#btn-subtab-rooms-seating');
    if (btnRoomsSeating) {
      btnRoomsSeating.addEventListener('click', () => {
        this.roomsSubTab = 'seating-grid';
        this.render();
      });
    }
    const btnRoomsTable = this.root.querySelector('#btn-subtab-rooms-table');
    if (btnRoomsTable) {
      btnRoomsTable.addEventListener('click', () => {
        this.roomsSubTab = 'table';
        this.render();
      });
    }
    const btnRoomsBlueprint = this.root.querySelector('#btn-subtab-rooms-blueprint');
    if (btnRoomsBlueprint) {
      btnRoomsBlueprint.addEventListener('click', () => {
        this.roomsSubTab = 'blueprint';
        this.render();
      });
    }
    const btnRoomsDirectory = this.root.querySelector('#btn-subtab-rooms-directory');
    if (btnRoomsDirectory) {
      btnRoomsDirectory.addEventListener('click', () => {
        this.roomsSubTab = 'directory';
        this.render();
      });
    }

    // ปุ่มสลับชั้นในแท็บผังอาคาร 17 (ชั้น 1 / ชั้น 2)
    this.root.querySelectorAll('.btn-select-blueprint-floor').forEach(btn => {
      btn.addEventListener('click', () => {
        const floor = parseInt(btn.getAttribute('data-floor'), 10) || 1;
        this.blueprintFloor = floor;
        this.render();
      });
    });

    // ดับเบิ้ลคลิกแถวในตารางห้องสอบเพื่อเปิดดูรายละเอียดและผังที่นั่ง
    this.root.querySelectorAll('.room-table-row').forEach(tr => {
      tr.addEventListener('dblclick', (e) => {
        if (e.target.closest('button, a, input, select')) return;
        const rId = tr.getAttribute('data-id');
        const room = (appState.rooms || []).find(x => x.id === rId);
        if (room) {
          this.roomDetailSubTab = 'seating';
          this.activeModal = { type: 'modal-room-detail', room };
          this.render();
        }
      });
    });

    // ปุ่มคืนค่าผังมาตรฐาน (520 ที่นั่ง)
    const btnResetStdCap = this.root.querySelector('#btn-reset-standard-capacity');
    if (btnResetStdCap) {
      btnResetStdCap.addEventListener('click', () => {
        const standardCaps = [40, 60, 60, 50, 80, 40, 40, 50, 52, 48];
        const sortedRooms = [...(appState.rooms || [])].sort((a, b) => {
          const codeA = a.roomCode || a.code || a.id;
          const codeB = b.roomCode || b.code || b.id;
          return codeA.localeCompare(codeB, undefined, { numeric: true });
        });
        let curSeat = 1;
        sortedRooms.forEach((r, idx) => {
          const cfg = (REAL_EXAM_ROOM_CONFIGS || []).find(c => c.code === (r.roomCode || r.code || r.id));
          const cap = standardCaps[idx] !== undefined ? standardCaps[idx] : (cfg ? cfg.capacity : (r.capacity || 40));
          r.capacity = cap;
          r.isActive = true;
          r.seatStart = curSeat;
          r.seatEnd = curSeat + cap - 1;
          r.disabledSeats = [];
          r.accessibleSeats = [];
          r.usableCapacity = cap;
          if (cfg) {
            if (cfg.blocks) r.blocks = JSON.parse(JSON.stringify(cfg.blocks));
            if (cfg.rows) r.rows = JSON.parse(JSON.stringify(cfg.rows));
          }
          curSeat = r.seatEnd + 1;
        });
        appState.notify();
        this.showToast('คืนค่าผังมาตรฐาน (10 ห้อง 520 ที่นั่ง) เรียบร้อยแล้ว', 'success');
      });
    }

    // ปุ่มเปิด Modal ปรับความจุ / เลื่อนเลขที่นั่งสอบ
    const btnOpenCapModal = this.root.querySelector('#btn-open-capacity-modal');
    if (btnOpenCapModal) {
      btnOpenCapModal.addEventListener('click', () => {
        this.activeModal = { type: 'capacity-adjustment' };
        this.render();
      });
    }

    // ปุ่มพิมพ์บัตรประจำตัวที่นั่งสอบ (8 ที่นั่ง/A4) ทั้งศูนย์สอบ
    const btnPrintSeatSlips = this.root.querySelector('#btn-print-seat-slips');
    if (btnPrintSeatSlips) {
      btnPrintSeatSlips.addEventListener('click', () => {
        openPrintableSeatSlips(appState);
      });
    }

    // ปุ่มดูและปรับแต่งผังที่นั่งรายห้อง (เปิด Large Room Floorplan Modal)
    this.root.querySelectorAll('.btn-open-room-floorplan, [data-action="open-room-floorplan"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const roomId = btn.getAttribute('data-room-id');
        if (roomId) {
          this.activeModal = { type: 'room-floorplan', roomId };
          this.render();
        }
      });
    });

    // ปุ่มปิด Large Room Floorplan Modal
    const btnCloseRoomPlan = this.root.querySelector('#btn-close-room-floorplan-modal');
    if (btnCloseRoomPlan) {
      btnCloseRoomPlan.addEventListener('click', () => {
        this.activeModal = null;
        this.render();
      });
    }
    const btnCloseRoomPlan2 = this.root.querySelector('#btn-close-room-floorplan-modal-2');
    if (btnCloseRoomPlan2) {
      btnCloseRoomPlan2.addEventListener('click', () => {
        this.activeModal = null;
        this.render();
      });
    }

    // ปุ่มพิมพ์ผังที่นั่งห้องนี้ (A4) ใน Large Room Floorplan Modal
    const btnPrintRoomPlan = this.root.querySelector('#btn-print-room-plan-modal');
    if (btnPrintRoomPlan) {
      btnPrintRoomPlan.addEventListener('click', () => {
        const targetRoomId = btnPrintRoomPlan.getAttribute('data-room-id');
        openPrintableDoorSignsAndSeatingPlan({
          rooms: appState.rooms,
          sessions: appState.sessions,
          settings: appState.settings,
          targetRoomId
        });
      });
    }

    // ปุ่มพิมพ์บัตรประจำตัวที่นั่งเฉพาะห้องนี้ (8 ที่นั่ง/A4) ใน Large Room Floorplan Modal
    const btnPrintRoomSlips = this.root.querySelector('#btn-print-room-slips-modal');
    if (btnPrintRoomSlips) {
      btnPrintRoomSlips.addEventListener('click', () => {
        const targetRoomId = btnPrintRoomSlips.getAttribute('data-room-id');
        openPrintableSeatSlips(appState, targetRoomId);
      });
    }

    // ----------------------------------------------------
    // เหตุการณ์ใน Interactive Large Seating Plan Modal
    // 1. เพิ่มที่นั่งสอบ (+1 ที่นั่ง) ทั้งจากปุ่มส่วนหัวและปุ่มท้ายคอลัมน์
    // 2. ลากและปล่อย (Drag & Drop) เพื่อสลับ/ย้ายตำแหน่งที่นั่งได้อย่างอิสระ
    // 3. ปุ่มเลื่อนตำแหน่ง (ขึ้น/ลง/ซ้าย/ขวา) และลบที่นั่งในกล่องรายละเอียดและคลิกขวา
    // 4. กดยืนยัน: ซิงค์ข้อมูลผังห้อง ความจุ disabledSeats / accessibleSeats ไปยังห้องทั้งหมด
    // ----------------------------------------------------
    const curFloorplanRoomId = (this.activeModal && (this.activeModal.type === 'room-floorplan' || this.activeModal.type === 'large-room-floorplan'))
      ? this.activeModal.roomId
      : (this.root.querySelector('#btn-save-floorplan-custom')?.getAttribute('data-room-id') || null);

    const floorplanRoom = curFloorplanRoomId
      ? ((appState.rooms || []).find(r => r.id === curFloorplanRoomId || r.roomCode === curFloorplanRoomId || r.code === curFloorplanRoomId) || appState.rooms[0])
      : (appState.rooms ? appState.rooms[0] : null);

    let draggedSeatNode = null;

    const resequenceActiveSeatsRealtime = () => {
      const targetRoom = floorplanRoom || (appState.rooms ? appState.rooms[0] : { id: 'R01', seatStart: 1 });
      let activeSeq = targetRoom && targetRoom.seatStart ? targetRoom.seatStart : 1;

      this.root.querySelectorAll('.interactive-seat-node').forEach(node => {
        const deskId = node.getAttribute('data-desk-id') || node.getAttribute('data-seat') || '';
        const isDis = node.classList.contains('seat-status-disabled');
        const numEl = node.querySelector('.seat-node-num');
        const badgeEl = node.querySelector('.seat-node-badge');
        const iconEl = node.querySelector('.seat-node-icon');

        if (isDis) {
          node.setAttribute('data-seat', '');
          if (numEl) {
            numEl.textContent = '—';
            numEl.style.color = '#DC2626';
            numEl.style.fontWeight = '800';
          }
          if (badgeEl) badgeEl.textContent = 'ปิด';
          if (iconEl) iconEl.innerHTML = icon('ban', 14);
          node.setAttribute('title', `โต๊ะตัวที่ ${deskId} (ปิดการใช้งาน / โต๊ะชำรุด — คลิกเพื่อเปิดใช้งาน)`);
        } else {
          node.setAttribute('data-seat', String(activeSeq));
          if (numEl) {
            numEl.textContent = activeSeq;
            numEl.style.color = '#1E293B';
            numEl.style.fontWeight = '700';
          }
          const isAcc = node.classList.contains('seat-status-accessible');
          if (badgeEl) badgeEl.textContent = isAcc ? 'พิเศษ' : 'ปกติ';
          if (iconEl) iconEl.innerHTML = isAcc ? icon('star', 14) : icon('monitor', 14);
          node.setAttribute('title', `ที่นั่งสอบ #${activeSeq} [โต๊ะที่ ${deskId}] (ลากเพื่อย้าย/สลับตำแหน่ง | คลิกซ้าย: รายละเอียด | คลิกขวา: เมนู)`);
          activeSeq++;
        }
      });

      updateRoomFloorplanSummary();
    };

    const updateSeatNodeDisplay = (node, newStatus) => {
      node.classList.remove('seat-status-normal', 'seat-status-disabled', 'seat-status-accessible');
      const iconSpan = node.querySelector('.seat-node-icon');
      const badgeSpan = node.querySelector('.seat-node-badge');

      if (newStatus === 'disabled') {
        node.classList.add('seat-status-disabled');
        if (iconSpan) iconSpan.innerHTML = icon('ban', 14);
        if (badgeSpan) badgeSpan.textContent = 'ปิด';
      } else if (newStatus === 'accessible') {
        node.classList.add('seat-status-accessible');
        if (iconSpan) iconSpan.innerHTML = icon('star', 14);
        if (badgeSpan) badgeSpan.textContent = 'พิเศษ';
      } else {
        node.classList.add('seat-status-normal');
        if (iconSpan) iconSpan.innerHTML = icon('monitor', 14);
        if (badgeSpan) badgeSpan.textContent = 'ปกติ';
      }

      // ปรับเปลี่ยนเลขที่นั่งทันทีแบบ Real-time บนโต๊ะที่พร้อมใช้ (เช่น ปิด 1,2 -> โต๊ะ 3 กลายเป็น 1 ทันที)
      resequenceActiveSeatsRealtime();
    };

    const updateRoomFloorplanSummary = () => {
      const allNodes = Array.from(this.root.querySelectorAll('.interactive-seat-node'));
      const totalCount = allNodes.length;
      const disabledCount = this.root.querySelectorAll('.interactive-seat-node.seat-status-disabled').length;
      const accessibleCount = this.root.querySelectorAll('.interactive-seat-node.seat-status-accessible').length;
      const usableCount = Math.max(0, totalCount - disabledCount);

      const sumUsable = this.root.querySelector('#summary-floorplan-usable');
      if (sumUsable) sumUsable.textContent = usableCount;

      const sumTotal = this.root.querySelector('#summary-floorplan-total');
      if (sumTotal) sumTotal.textContent = totalCount;

      const hdrUsable = this.root.querySelector('#hdr-usable-cap');
      if (hdrUsable) hdrUsable.textContent = usableCount;

      const hdrTotal = this.root.querySelector('#hdr-total-cap');
      if (hdrTotal) hdrTotal.textContent = totalCount;

      const sumBadges = this.root.querySelector('#summary-floorplan-badges');
      if (sumBadges) {
        sumBadges.innerHTML = `
          ${disabledCount > 0 ? `<span class="badge" style="background: #FEE2E2; color: #991B1B; font-weight: 700;">ปิด ${disabledCount} ที่</span>` : ''}
          ${accessibleCount > 0 ? `<span class="badge" style="background: #DBEAFE; color: #1E40AF; font-weight: 700; margin-left: 4px;">ที่นั่งพิเศษ ${accessibleCount} ที่</span>` : ''}
        `;
      }

      // อัปเดตช่วงเลขที่นั่งในหัวเรื่องแบบ Real-time
      const targetRoom = floorplanRoom || (appState.rooms ? appState.rooms[0] : { id: 'R01', seatStart: 1 });
      const sStart = targetRoom && targetRoom.seatStart ? targetRoom.seatStart : 1;
      const sEnd = usableCount > 0 ? (sStart + usableCount - 1) : sStart;
      const subtitle = this.root.querySelector('#modal-floorplan-subtitle');
      if (subtitle) {
        subtitle.innerHTML = `ความจุ <strong style="color: #15803D;" id="hdr-usable-cap">${usableCount}</strong> / <span id="hdr-total-cap">${totalCount}</span> ที่นั่ง • ช่วงเลขที่นั่ง: <strong style="color: var(--primary-700);">${sStart} - ${sEnd}</strong> • ${targetRoom && targetRoom.building ? targetRoom.building : 'อาคาร 17'}`;
      }
    };

    const moveSeatNode = (node, dir) => {
      const sNum = node.getAttribute('data-seat');
      if (dir === 'up') {
        const prev = node.previousElementSibling;
        if (prev && prev.classList.contains('interactive-seat-node')) {
          node.parentNode.insertBefore(node, prev);
          node.classList.add('seat-just-moved');
          setTimeout(() => node.classList.remove('seat-just-moved'), 400);
          updateRoomFloorplanSummary();
        }
      } else if (dir === 'down') {
        const next = node.nextElementSibling;
        if (next && next.classList.contains('interactive-seat-node')) {
          node.parentNode.insertBefore(next, node);
          node.classList.add('seat-just-moved');
          setTimeout(() => node.classList.remove('seat-just-moved'), 400);
          updateRoomFloorplanSummary();
        }
      } else if (dir === 'left' || dir === 'right') {
        const colLists = Array.from(this.root.querySelectorAll('.col-seat-list'));
        const curColList = node.closest('.col-seat-list');
        const curIdx = colLists.indexOf(curColList);
        if (curIdx !== -1) {
          const targetIdx = dir === 'left' ? curIdx - 1 : curIdx + 1;
          if (targetIdx >= 0 && targetIdx < colLists.length) {
            colLists[targetIdx].appendChild(node);
            node.classList.add('seat-just-moved');
            setTimeout(() => node.classList.remove('seat-just-moved'), 400);
            updateRoomFloorplanSummary();
          }
        }
      }
    };

    const deleteSeatNode = (node) => {
      const deskId = node.getAttribute('data-desk-id') || node.getAttribute('data-seat') || '';
      node.remove();
      resequenceActiveSeatsRealtime();
      const container = this.root.querySelector('#seat-detail-container');
      if (container) {
        container.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; width: 100%;">
            <div style="font-size: 12.5px; color: #475569; display: flex; align-items: center; gap: 8px;">
              
              <span>ลบโต๊ะตัวที่ #${deskId} เรียบร้อยแล้ว • คลิกซ้ายที่นั่งอื่นเพื่อดูรายละเอียด หรือ <strong>ลากเมาส์ (Drag & Drop)</strong> เพื่อจัดผัง</span>
            </div>
            <div style="display: flex; align-items: center; gap: 10px; font-size: 12px; color: #64748B;">
              <span>ปกติ</span>
              <span>ปิดที่นั่ง</span>
              <span>ที่นั่งพิเศษ</span>
            </div>
          </div>
        `;
      }
      this.showToast(`ลบโต๊ะตัวที่ #${deskId} ออกจากห้องสอบเรียบร้อยแล้ว`, 'info');
    };

    const renderSeatDetailBox = (node) => {
      const deskId = node.getAttribute('data-desk-id') || node.getAttribute('data-seat') || '';
      const sNum = node.getAttribute('data-seat') || '';
      const container = this.root.querySelector('#seat-detail-container');
      if (!container) return;

      const isDisabled = node.classList.contains('seat-status-disabled');
      const isAccessible = node.classList.contains('seat-status-accessible');
      const curStatus = isDisabled ? 'disabled' : (isAccessible ? 'accessible' : 'normal');

      const targetRoom = floorplanRoom || (appState.rooms ? appState.rooms[0] : null);
      const roomCode = targetRoom ? (targetRoom.roomCode || targetRoom.code || targetRoom.id) : '';
      const roomId = targetRoom ? targetRoom.id : '';

      const examinee = !isDisabled ? (appState.examinees || []).find(ex => 
        (String(ex.roomCode) === String(roomCode) || String(ex.roomId) === String(roomId) || String(ex.roomCode) === String(roomId)) &&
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

      const statusIcon = isDisabled ? icon('ban', 14) : (examinee ? icon('user', 14) : (isAccessible ? icon('star', 14) : icon('monitor', 14)));
      const statusTitle = isDisabled ? 'ปิดการใช้งาน (ชำรุด)' : (isAccessible ? 'ที่นั่งพิเศษ (Priority seat)' : (examinee ? 'จัดที่นั่งแล้ว' : 'ใช้งานปกติ (ว่าง)'));
      const badgeStyle = isDisabled
        ? 'background: #FEE2E2; color: #991B1B; border: 1px solid #FCA5A5;'
        : (examinee ? 'background: #DCFCE7; color: #15803D; border: 1px solid #86EFAC;' : (isAccessible ? 'background: #DBEAFE; color: #1E40AF; border: 1px solid #BFDBFE;' : 'background: #DCFCE7; color: #15803D; border: 1px solid #86EFAC;'));

      let examineeInfoHtml = '';
      if (examinee) {
        examineeInfoHtml = `
          <div style="font-size: 14.5px; font-weight: 800; color: #1E293B;">
            ที่นั่งสอบ #${sNum} (โต๊ะตัวที่ ${deskId})
            <span class="badge" style="background: #F3E8FF; color: #6D28D9; border: 1px solid #D8B4FE; margin-left: 6px; font-size: 12px; font-weight: 700;">
              ${examinee.title || ''}${examinee.firstName} ${examinee.lastName}
            </span>
            <span class="badge" style="${badgeStyle} margin-left: 4px; font-size: 11px;">${statusTitle}</span>
          </div>
          <div class="seat-detail-meta-list" style="font-size: 12px; color: #475569; margin-top: 4px; display: flex; align-items: center; gap: 4px 10px; flex-wrap: wrap;">
            <span>เลขประจำตัวผู้เข้าสอบ: <strong style="color: #1E293B;">${examinee.id}</strong></span>
            <span>เลข ปชช: <strong>${maskCitizenId(examinee.citizenId)}</strong></span>
            ${(examinee.faculty || examinee.major) ? `<span>${examinee.faculty || ''} ${examinee.major ? `(${examinee.major})` : ''}</span>` : ''}
            ${examinee.specialNeeds ? `<span class="badge" style="background: #FEF3C7; color: #B45309; border: 1px solid #FCD34D;">${icon('star', 12)} ${examinee.specialNeeds}</span>` : ''}
          </div>
        `;
      } else {
        examineeInfoHtml = `
          <div style="font-size: 14.5px; font-weight: 800; color: #1E293B;">
            ${isDisabled ? `โต๊ะตัวที่ ${deskId} (ปิดการใช้งาน / ชำรุด)` : `ที่นั่งสอบ #${sNum} (โต๊ะตัวที่ ${deskId})`}
            <span class="badge" style="${badgeStyle} margin-left: 6px; font-size: 11px;">${statusTitle}</span>
          </div>
          <div style="font-size: 11.5px; color: #64748B; margin-top: 2px;">
            ${isDisabled ? 'ที่นั่งนี้ถูกปิดการใช้งาน' : 'ที่นั่งว่าง (ยังไม่มีผู้เข้าสอบจัดนั่ง) • ลากเพื่อย้ายตำแหน่ง หรือใช้ปุ่มด้านล่างเพื่อเลื่อนจัดได้อย่างอิสระ'}
          </div>
        `;
      }

      container.innerHTML = `
        <div style="display: flex; align-items: center; justify-content: space-between; width: 100%; flex-wrap: wrap; gap: 10px;">
          <div style="display: flex; align-items: center; gap: 12px;">
            <span style="font-size: 26px;">${statusIcon}</span>
            <div>
              ${examineeInfoHtml}
            </div>
          </div>

          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            <span style="font-size: 12px; font-weight: 700; color: #475569;">สถานะ:</span>
            <button type="button" class="btn btn-sm btn-quick-seat-status" data-status="normal" style="background: ${curStatus === 'normal' ? '#10B981' : '#FFFFFF'}; color: ${curStatus === 'normal' ? '#FFFFFF' : '#065F46'}; border: 1.5px solid #10B981; font-weight: 700; font-size: 11px; padding: 4px 8px; border-radius: 4px; cursor: pointer;">
              ปกติ
            </button>
            <button type="button" class="btn btn-sm btn-quick-seat-status" data-status="disabled" style="background: ${curStatus === 'disabled' ? '#EF4444' : '#FFFFFF'}; color: ${curStatus === 'disabled' ? '#FFFFFF' : '#991B1B'}; border: 1.5px solid #EF4444; font-weight: 700; font-size: 11px; padding: 4px 8px; border-radius: 4px; cursor: pointer;">
              ปิดที่นั่ง
            </button>
            <button type="button" class="btn btn-sm btn-quick-seat-status" data-status="accessible" style="background: ${curStatus === 'accessible' ? '#3B82F6' : '#FFFFFF'}; color: ${curStatus === 'accessible' ? '#FFFFFF' : '#1E40AF'}; border: 1.5px solid #3B82F6; font-weight: 700; font-size: 11px; padding: 4px 8px; border-radius: 4px; cursor: pointer;">
              ที่นั่งพิเศษ
            </button>
          </div>
        </div>

        <div style="display: flex; align-items: center; justify-content: space-between; width: 100%; border-top: 1px dashed #CBD5E1; padding-top: 8px; margin-top: 6px; flex-wrap: wrap; gap: 8px;">
          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            <span style="font-size: 11.5px; font-weight: 700; color: #475569;">เลื่อนตำแหน่ง:</span>
            <button type="button" class="btn btn-secondary btn-sm btn-move-seat-ctrl" data-dir="up" style="font-size: 11px; padding: 3px 8px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;" title="เลื่อนที่นั่งขึ้น 1 ลำดับ">
              ${icon('chevron-up', 11)} เลื่อนขึ้น
            </button>
            <button type="button" class="btn btn-secondary btn-sm btn-move-seat-ctrl" data-dir="down" style="font-size: 11px; padding: 3px 8px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;" title="เลื่อนที่นั่งลง 1 ลำดับ">
              ${icon('chevron-down', 11)} เลื่อนลง
            </button>
            <button type="button" class="btn btn-secondary btn-sm btn-move-seat-ctrl" data-dir="left" style="font-size: 11px; padding: 3px 8px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;" title="ย้ายที่นั่งไปคอลัมน์ทางซ้าย">
              ${icon('chevron-left', 11)} ย้ายไปซ้าย
            </button>
            <button type="button" class="btn btn-secondary btn-sm btn-move-seat-ctrl" data-dir="right" style="font-size: 11px; padding: 3px 8px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;" title="ย้ายที่นั่งไปคอลัมน์ทางขวา">
              ย้ายไปขวา ${icon('chevron-right', 11)}
            </button>
          </div>

          <button type="button" class="btn btn-danger btn-sm btn-delete-seat-ctrl" style="font-size: 11px; padding: 3px 10px; font-weight: 700; background: #FEE2E2 !important; color: #991B1B !important; border: 1px solid #FCA5A5 !important; border-radius: 4px; cursor: pointer;" title="ลบที่นั่งนี้ออกจากห้องสอบ">
            ${icon('trash', 13)} ลบที่นั่งนี้
          </button>
        </div>
      `;

      container.querySelectorAll('.btn-quick-seat-status').forEach(btn => {
        btn.addEventListener('click', () => {
          const st = btn.getAttribute('data-status');
          updateSeatNodeDisplay(node, st);
          renderSeatDetailBox(node);
        });
      });

      container.querySelectorAll('.btn-move-seat-ctrl').forEach(btn => {
        btn.addEventListener('click', () => {
          const dir = btn.getAttribute('data-dir');
          moveSeatNode(node, dir);
          resequenceActiveSeatsRealtime();
        });
      });

      const delBtn = container.querySelector('.btn-delete-seat-ctrl');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          if (await this.showOfficialConfirm(`คุณต้องการลบโต๊ะตัวที่ ${deskId} ออกจากห้องสอบนี้หรือไม่?`)) {
            deleteSeatNode(node);
            resequenceActiveSeatsRealtime();
          }
        });
      }
    };

    const wireInteractiveSeatNode = (node) => {
      node.addEventListener('click', (e) => {
        e.stopPropagation();
        this.root.querySelectorAll('.interactive-seat-node').forEach(n => n.classList.remove('seat-is-selected'));
        node.classList.add('seat-is-selected');
        renderSeatDetailBox(node);
      });

      node.addEventListener('dragstart', (e) => {
        draggedSeatNode = node;
        node.classList.add('seat-is-dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', node.getAttribute('data-seat'));
      });

      node.addEventListener('dragend', () => {
        node.classList.remove('seat-is-dragging');
        this.root.querySelectorAll('.seat-drop-target').forEach(el => el.classList.remove('seat-drop-target'));
        this.root.querySelectorAll('.col-drop-active').forEach(el => el.classList.remove('col-drop-active'));
        draggedSeatNode = null;
      });

      node.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (draggedSeatNode && draggedSeatNode !== node) {
          node.classList.add('seat-drop-target');
        }
      });

      node.addEventListener('dragleave', () => {
        node.classList.remove('seat-drop-target');
      });

      node.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        node.classList.remove('seat-drop-target');
        if (!draggedSeatNode || draggedSeatNode === node) return;

        const srcSeat = draggedSeatNode.getAttribute('data-seat');
        const tgtSeat = node.getAttribute('data-seat');

        const srcParent = draggedSeatNode.parentNode;
        const tgtParent = node.parentNode;
        const srcNext = draggedSeatNode.nextSibling === node ? draggedSeatNode : draggedSeatNode.nextSibling;

        tgtParent.insertBefore(draggedSeatNode, node);
        srcParent.insertBefore(node, srcNext);

        draggedSeatNode.classList.add('seat-just-moved');
        node.classList.add('seat-just-moved');
        setTimeout(() => {
          if (draggedSeatNode) draggedSeatNode.classList.remove('seat-just-moved');
          node.classList.remove('seat-just-moved');
        }, 400);

        updateRoomFloorplanSummary();
        renderSeatDetailBox(draggedSeatNode);
        this.showToast(`สลับตำแหน่งที่นั่ง #${srcSeat} ⇄ #${tgtSeat} เรียบร้อยแล้ว`, 'info');
      });

      node.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();

        const oldMenu = document.getElementById('seat-context-menu');
        if (oldMenu) oldMenu.remove();

        const sNum = node.getAttribute('data-seat');
        const menu = document.createElement('div');
        menu.id = 'seat-context-menu';
        menu.style.position = 'fixed';
        menu.style.left = `${e.clientX}px`;
        menu.style.top = `${e.clientY}px`;
        menu.style.zIndex = '100000';
        menu.style.background = '#FFFFFF';
        menu.style.borderRadius = '8px';
        menu.style.boxShadow = '0 10px 25px -5px rgba(0,0,0,0.3), 0 0 0 1px rgba(0,0,0,0.1)';
        menu.style.padding = '6px';
        menu.style.minWidth = '210px';
        menu.style.maxHeight = 'calc(100vh - 16px)';
        menu.style.overflowY = 'auto';

        menu.innerHTML = `
          <div style="padding: 6px 10px; font-size: 11.5px; font-weight: 800; color: #64748B; border-bottom: 1px solid #E2E8F0; margin-bottom: 4px;">
            ที่นั่งสอบ #${sNum}
          </div>
          <button class="ctx-opt-btn" data-action="status" data-status="normal" style="display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 10px; border: none; background: none; font-size: 12px; font-weight: 600; color: #1E293B; border-radius: 4px; cursor: pointer; text-align: left;">
            ใช้งานปกติ (Normal)
          </button>
          <button class="ctx-opt-btn" data-action="status" data-status="disabled" style="display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 10px; border: none; background: none; font-size: 12px; font-weight: 600; color: #DC2626; border-radius: 4px; cursor: pointer; text-align: left;">
            ปิดที่นั่ง / ชำรุด (Disabled)
          </button>
          <button class="ctx-opt-btn" data-action="status" data-status="accessible" style="display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 10px; border: none; background: none; font-size: 12px; font-weight: 600; color: #2563EB; border-radius: 4px; cursor: pointer; text-align: left;">
            ที่นั่งพิเศษ (Priority seat)
          </button>
          <div style="height: 1px; background: #E2E8F0; margin: 4px 0;"></div>
          <button class="ctx-opt-btn" data-action="move" data-dir="up" style="display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 10px; border: none; background: none; font-size: 12px; font-weight: 600; color: #475569; border-radius: 4px; cursor: pointer; text-align: left;">
            ${icon('chevron-up', 12)} เลื่อนขึ้น 1 ตำแหน่ง
          </button>
          <button class="ctx-opt-btn" data-action="move" data-dir="down" style="display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 10px; border: none; background: none; font-size: 12px; font-weight: 600; color: #475569; border-radius: 4px; cursor: pointer; text-align: left;">
            ${icon('chevron-down', 12)} เลื่อนลง 1 ตำแหน่ง
          </button>
          <button class="ctx-opt-btn" data-action="move" data-dir="left" style="display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 10px; border: none; background: none; font-size: 12px; font-weight: 600; color: #475569; border-radius: 4px; cursor: pointer; text-align: left;">
            ${icon('chevron-left', 12)} ย้ายไปคอลัมน์ซ้าย
          </button>
          <button class="ctx-opt-btn" data-action="move" data-dir="right" style="display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 10px; border: none; background: none; font-size: 12px; font-weight: 600; color: #475569; border-radius: 4px; cursor: pointer; text-align: left;">
            ${icon('chevron-right', 12)} ย้ายไปคอลัมน์ขวา
          </button>
          <div style="height: 1px; background: #E2E8F0; margin: 4px 0;"></div>
          <button class="ctx-opt-btn" data-action="delete" style="display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 10px; border: none; background: none; font-size: 12px; font-weight: 700; color: #DC2626; border-radius: 4px; cursor: pointer; text-align: left;">
            ${icon('trash', 13)} ลบที่นั่งนี้ออกจากห้อง
          </button>
        `;

        menu.querySelectorAll('.ctx-opt-btn').forEach(btn => {
          btn.addEventListener('mouseenter', () => btn.style.background = '#F1F5F9');
          btn.addEventListener('mouseleave', () => btn.style.background = 'none');
          btn.addEventListener('click', () => {
            const act = btn.getAttribute('data-action');
            if (act === 'status') {
              const st = btn.getAttribute('data-status');
              updateSeatNodeDisplay(node, st);
              renderSeatDetailBox(node);
            } else if (act === 'move') {
              const dir = btn.getAttribute('data-dir');
              moveSeatNode(node, dir);
            } else if (act === 'delete') {
              deleteSeatNode(node);
            }
            menu.remove();
          });
        });

        document.body.appendChild(menu);

        // คำนวณตำแหน่งจริงหลังวางลง DOM เพื่อพลิกขึ้นด้านบนอัตโนมัติหากอยู่ใกล้ขอบล่าง (ปุ่ม "ลบที่นั่งนี้ออกจากห้อง" จะไม่ตกขอบจอ)
        const rect = menu.getBoundingClientRect();
        const pad = 8;
        let finalLeft = e.clientX;
        let finalTop = e.clientY;
        if (finalLeft + rect.width + pad > window.innerWidth) {
          finalLeft = Math.max(pad, window.innerWidth - rect.width - pad);
        }
        if (finalTop + rect.height + pad > window.innerHeight) {
          finalTop = Math.max(pad, e.clientY - rect.height);
        }
        if (finalTop + rect.height + pad > window.innerHeight) {
          finalTop = Math.max(pad, window.innerHeight - rect.height - pad);
        }
        menu.style.left = `${finalLeft}px`;
        menu.style.top = `${finalTop}px`;
      });
    };

    // Attach to all existing seat nodes
    this.root.querySelectorAll('.interactive-seat-node').forEach(node => {
      wireInteractiveSeatNode(node);
    });

    // คลิกพื้นที่ว่างภายในกรอบผังห้องสอบแอดมิน เพื่อยกเลิกการเลือกที่นั่ง (deselect)
    const adminRoomBox = this.root.querySelector('.admin-pdf-room-box');
    if (adminRoomBox) {
      adminRoomBox.addEventListener('click', (e) => {
        if (e.target.closest('.interactive-seat-node, button')) return;
        const selectedNodes = this.root.querySelectorAll('.interactive-seat-node.seat-is-selected');
        if (selectedNodes.length === 0) return;
        selectedNodes.forEach(n => n.classList.remove('seat-is-selected'));
        const container = this.root.querySelector('#seat-detail-container');
        if (container) {
          container.innerHTML = `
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
          `;
        }
      });
    }

    // Wire column drop zones
    this.root.querySelectorAll('.interactive-seat-col').forEach(col => {
      col.addEventListener('dragover', (e) => {
        e.preventDefault();
        col.classList.add('col-drop-active');
      });
      col.addEventListener('dragleave', () => {
        col.classList.remove('col-drop-active');
      });
      col.addEventListener('drop', (e) => {
        e.preventDefault();
        col.classList.remove('col-drop-active');
        if (!draggedSeatNode) return;
        const seatList = col.querySelector('.col-seat-list') || col;
        if (seatList && !seatList.contains(draggedSeatNode)) {
          seatList.appendChild(draggedSeatNode);
          updateRoomFloorplanSummary();
        }
      });
    });

    // Helper: Add New Seat to Room
    const addNewSeatToRoom = (targetColList) => {
      const allNodes = Array.from(this.root.querySelectorAll('.interactive-seat-node'));
      const allDeskIds = allNodes.map(n => parseInt(n.getAttribute('data-desk-id'), 10)).filter(n => !isNaN(n));
      const maxDeskId = allDeskIds.length > 0 ? Math.max(...allDeskIds) : 0;
      const newDeskId = maxDeskId + 1;

      const currentRoom = floorplanRoom || (appState.rooms ? appState.rooms[0] : { id: 'R01' });

      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = `
        <div class="interactive-seat-node seat-status-normal seat-just-moved" 
             draggable="true" 
             data-desk-id="${newDeskId}" 
             data-seat="" 
             data-room-id="${currentRoom.id}"
             title="โต๊ะตัวที่ ${newDeskId} (ลากเพื่อย้าย/สลับตำแหน่ง | คลิกซ้าย: รายละเอียด | คลิกขวา: เมนู)">
          <div class="seat-node-top">
            <span class="seat-node-icon">${icon('monitor', 14)}</span>
            <span class="seat-node-badge">ปกติ</span>
          </div>
          <div class="seat-node-num"></div>
        </div>
      `;
      const newNode = tempDiv.firstElementChild;

      let destList = targetColList;
      if (!destList) {
        const curSelected = this.root.querySelector('.interactive-seat-node.seat-is-selected');
        if (curSelected) {
          destList = curSelected.closest('.col-seat-list');
        }
      }
      if (!destList) {
        const allLists = this.root.querySelectorAll('.col-seat-list');
        destList = allLists.length > 0 ? allLists[allLists.length - 1] : null;
      }

      if (destList) {
        destList.appendChild(newNode);
      } else {
        const grid = this.root.querySelector('.interactive-blocks-container') || this.root.querySelector('.modal-body');
        if (grid) grid.appendChild(newNode);
      }

      wireInteractiveSeatNode(newNode);
      resequenceActiveSeatsRealtime();

      this.root.querySelectorAll('.interactive-seat-node').forEach(n => n.classList.remove('seat-is-selected'));
      newNode.classList.add('seat-is-selected');
      renderSeatDetailBox(newNode);

      setTimeout(() => newNode.classList.remove('seat-just-moved'), 500);
      this.showToast(`เพิ่มโต๊ะสอบตัวที่ ${newDeskId} เรียบร้อยแล้ว (รันเลขที่นั่งสอบอัตโนมัติ ลากจัดตำแหน่งได้อย่างอิสระ)`, 'success');
    };

    // ปุ่มคืนค่าผังมาตรฐานเริ่มต้น (ป้องกันโต๊ะสูญหายหรือเริ่มผังใหม่)
    const btnResetRoomPlan = this.root.querySelector('#btn-modal-reset-room-floorplan');
    if (btnResetRoomPlan) {
      btnResetRoomPlan.addEventListener('click', async () => {
        const targetRoom = floorplanRoom || (appState.rooms ? appState.rooms[0] : null);
        if (!targetRoom) return;
        if (await this.showOfficialConfirm(`คุณต้องการคืนค่าผังห้อง ${targetRoom.roomCode || targetRoom.code} เป็นค่ามาตรฐานเริ่มต้นหรือไม่? (โต๊ะทุกตัวจะกลับมาครบถ้วน)`)) {
          const cfg = (REAL_EXAM_ROOM_CONFIGS || []).find(c => c.code === (targetRoom.roomCode || targetRoom.code || targetRoom.id));
          if (cfg) {
            if (cfg.blocks) targetRoom.blocks = JSON.parse(JSON.stringify(cfg.blocks));
            if (cfg.rows) targetRoom.rows = JSON.parse(JSON.stringify(cfg.rows));
            targetRoom.capacity = cfg.capacity;
            targetRoom.usableCapacity = cfg.capacity;
            targetRoom.disabledSeats = [];
            targetRoom.accessibleSeats = [];
            appState.notify();
            this.activeModal = { type: 'room-floorplan', roomId: targetRoom.id };
            this.render();
            this.showToast(`คืนค่าผังห้อง ${targetRoom.roomCode || targetRoom.code} เป็นค่ามาตรฐานเริ่มต้นเรียบร้อยแล้ว (โต๊ะครบ ${cfg.capacity} ตัว)`, 'success');
          }
        }
      });
    }

    // Buttons to add seat
    const btnModalAddSeatTop = this.root.querySelector('#btn-modal-add-seat-top');
    if (btnModalAddSeatTop) {
      btnModalAddSeatTop.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        addNewSeatToRoom();
      });
    }

    // ปุ่มจัดเรียงเลขที่นั่ง 1..N ใหม่บนโต๊ะที่พร้อมใช้
    const btnResequenceSeats = this.root.querySelector('#btn-modal-resequence-seats');
    if (btnResequenceSeats) {
      btnResequenceSeats.addEventListener('click', () => {
        resequenceActiveSeatsRealtime();
        this.showToast('จัดเรียงเลขที่นั่งโต๊ะที่พร้อมใช้ใหม่เรียบร้อยแล้ว (เริ่มนับ 1 ที่โต๊ะแรกที่พร้อมใช้)', 'success');
      });
    }

    this.root.querySelectorAll('.btn-col-add-seat').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const colEl = btn.closest('.interactive-seat-col');
        const colList = colEl ? (colEl.querySelector('.col-seat-list') || colEl) : null;
        addNewSeatToRoom(colList);
      });
    });

    // Close floating contextmenu on outside click (bind once to prevent listener leaks across renders)
    if (!this._seatCtxDismissBound) {
      this._seatCtxDismissBound = true;
      document.addEventListener('click', () => {
        const oldMenu = document.getElementById('seat-context-menu');
        if (oldMenu) oldMenu.remove();
      });
    }

    // Save Floorplan Changes
    const btnSaveFloorplan = this.root.querySelector('#btn-save-floorplan-custom');
    if (btnSaveFloorplan) {
      btnSaveFloorplan.addEventListener('click', () => {
        const targetRoomId = btnSaveFloorplan.getAttribute('data-room-id');
        const room = (appState.rooms || []).find(r => r.id === targetRoomId);
        if (room) {
          const disabledList = [];
          const accessibleList = [];
          const allCurrentDesks = [];

          const blockWrappers = this.root.querySelectorAll('.interactive-block-wrapper');
          if (blockWrappers.length > 0) {
            const updatedBlocks = [];
            blockWrappers.forEach((bWrap, bIdx) => {
              const originalBlock = (room.blocks && room.blocks[bIdx]) ? room.blocks[bIdx] : { name: `บล็อก ${bIdx + 1}` };
              const cols = [];
              bWrap.querySelectorAll('.interactive-seat-col').forEach(colEl => {
                const colSeats = [];
                colEl.querySelectorAll('.interactive-seat-node').forEach(node => {
                  let deskId = parseInt(node.getAttribute('data-desk-id'), 10);
                  if (isNaN(deskId)) {
                    deskId = parseInt(node.getAttribute('data-seat'), 10);
                  }
                  if (!isNaN(deskId)) {
                    colSeats.push(deskId);
                    allCurrentDesks.push(deskId);
                    if (node.classList.contains('seat-status-disabled')) disabledList.push(deskId);
                    if (node.classList.contains('seat-status-accessible')) accessibleList.push(deskId);
                  }
                });
                cols.push(colSeats);
              });
              updatedBlocks.push({
                ...originalBlock,
                columns: cols
              });
            });
            room.blocks = updatedBlocks;
          } else {
            const rowWrappers = this.root.querySelectorAll('.interactive-row-wrapper');
            if (rowWrappers.length > 0 && room.rows) {
              const updatedRows = [];
              rowWrappers.forEach((rWrap, rIdx) => {
                const originalRow = room.rows[rIdx] || { rowNum: rIdx + 1 };
                const leftDesks = [];
                const rightDesks = [];
                const leftCol = rWrap.querySelector('.interactive-seat-col[data-side="left"]');
                if (leftCol) {
                  leftCol.querySelectorAll('.interactive-seat-node').forEach(node => {
                    let dId = parseInt(node.getAttribute('data-desk-id'), 10);
                    if (isNaN(dId)) dId = parseInt(node.getAttribute('data-seat'), 10);
                    if (!isNaN(dId)) {
                      leftDesks.push(dId);
                      allCurrentDesks.push(dId);
                      if (node.classList.contains('seat-status-disabled')) disabledList.push(dId);
                      if (node.classList.contains('seat-status-accessible')) accessibleList.push(dId);
                    }
                  });
                }
                const rightCol = rWrap.querySelector('.interactive-seat-col[data-side="right"]');
                if (rightCol) {
                  rightCol.querySelectorAll('.interactive-seat-node').forEach(node => {
                    let dId = parseInt(node.getAttribute('data-desk-id'), 10);
                    if (isNaN(dId)) dId = parseInt(node.getAttribute('data-seat'), 10);
                    if (!isNaN(dId)) {
                      rightDesks.push(dId);
                      allCurrentDesks.push(dId);
                      if (node.classList.contains('seat-status-disabled')) disabledList.push(dId);
                      if (node.classList.contains('seat-status-accessible')) accessibleList.push(dId);
                    }
                  });
                }
                updatedRows.push({
                  ...originalRow,
                  left: leftDesks,
                  right: rightDesks
                });
              });
              room.rows = updatedRows;
            } else {
              this.root.querySelectorAll('.interactive-seat-node').forEach(node => {
                let dId = parseInt(node.getAttribute('data-desk-id'), 10);
                if (isNaN(dId)) dId = parseInt(node.getAttribute('data-seat'), 10);
                if (!isNaN(dId)) {
                  allCurrentDesks.push(dId);
                  if (node.classList.contains('seat-status-disabled')) disabledList.push(dId);
                  if (node.classList.contains('seat-status-accessible')) accessibleList.push(dId);
                }
              });
            }
          }

          const totalNodesCount = this.root.querySelectorAll('.interactive-seat-node').length;
          const disNodesCount = this.root.querySelectorAll('.interactive-seat-node.seat-status-disabled').length;
          const usableNodesCount = Math.max(0, totalNodesCount - disNodesCount);

          room.capacity = totalNodesCount;
          room.usableCapacity = usableNodesCount;
          room.disabledSeats = disabledList;
          room.accessibleSeats = accessibleList;

          // จัดเรียงลำดับเลขที่นั่งของทุกห้องที่เปิดสอบต่อเนื่องกันอัตโนมัติ
          // โดยนับเฉพาะที่นั่งพร้อมใช้จริง (เช่น ห้อง 1 พร้อมใช้ 42 -> ช่วงเลข 1 - 42, ห้อง 2 เริ่มที่ 43 ทันที)
          const sortedRooms = [...(appState.rooms || [])].sort((a, b) => {
            const codeA = a.roomCode || a.code || a.id;
            const codeB = b.roomCode || b.code || b.id;
            return codeA.localeCompare(codeB, undefined, { numeric: true });
          });

          let curSeqSeat = 1;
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

          appState.notify();
          this.activeModal = null;
          this.render();
          this.showToast(`บันทึกและซิงค์ผังห้อง ${room.roomCode || room.code} เรียบร้อยแล้ว (โต๊ะรวม ${room.capacity} ตัว, พร้อมใช้ ${room.usableCapacity} ที่นั่ง, โต๊ะปิดไม่สูญหาย)`, 'success');
        }
      });
    }

    // ----------------------------------------------------
    // เหตุการณ์ภายใน Capacity Adjustment Modal (คำนวณสดและบันทึก)
    // ----------------------------------------------------
    const capModalTable = this.root.querySelector('#table-adjust-capacity');
    if (capModalTable) {
      const recalcCapacityModal = () => {
        const startSeatInput = this.root.querySelector('#input-start-seat-num');
        const startSeatBase = parseInt(startSeatInput ? startSeatInput.value : 1, 10) || 1;
        let curSeat = startSeatBase;
        let activeCount = 0;
        let totalCap = 0;
        let totalUsableCap = 0;
        let totalDisabled = 0;
        let totalProctors = 0;
        let minSeat = null;
        let maxSeat = null;

        const rows = this.root.querySelectorAll('.room-cap-row');
        rows.forEach((row) => {
          const chk = row.querySelector('.toggle-room-active');
          const capInput = row.querySelector('.input-room-capacity');
          const seatRangeSpan = row.querySelector('.seat-range-display');
          const badgeSpan = row.querySelector('.proctors-badge-display');
          const deskSpan = row.querySelector('.desk-display');
          const usableNoteSpan = row.querySelector('.usable-cap-val');
          const rId = row.getAttribute('data-room-id');
          const targetRoom = (appState.rooms || []).find(r => r.id === rId);

          const isActive = chk ? chk.checked : true;
          let cap = parseInt(capInput ? capInput.value : 0, 10);
          if (isNaN(cap) || cap < 0) cap = 0;

          const disCount = targetRoom ? (targetRoom.disabledSeats || []).length : 0;
          const usableCap = Math.max(0, cap - disCount);

          if (usableNoteSpan) {
            usableNoteSpan.textContent = usableCap;
          }

          if (isActive) {
            activeCount++;
            totalCap += cap;
            totalUsableCap += usableCap;
            totalDisabled += disCount;

            const effectiveCap = disCount > 0 ? usableCap : cap;
            const sStart = curSeat;
            const sEnd = effectiveCap > 0 ? (curSeat + effectiveCap - 1) : curSeat;
            if (minSeat === null) minSeat = sStart;
            maxSeat = sEnd;
            curSeat = sEnd + 1;

            const pCount = cap >= 70 ? 3 : 2;
            totalProctors += pCount;

            if (seatRangeSpan) seatRangeSpan.textContent = `${sStart} - ${sEnd}`;
            if (badgeSpan) {
              badgeSpan.textContent = `${pCount} คน`;
              badgeSpan.style.background = pCount === 3 ? '#FEF3C7' : '#DCFCE7';
              badgeSpan.style.color = pCount === 3 ? '#92400E' : '#166534';
              badgeSpan.style.border = pCount === 3 ? '1px solid #FDE68A' : '1px solid #BBF7D0';
            }
            if (deskSpan) deskSpan.textContent = `โต๊ะ ${activeCount}`;
            row.style.opacity = '1';
          } else {
            if (seatRangeSpan) seatRangeSpan.textContent = '-';
            if (badgeSpan) {
              badgeSpan.textContent = '-';
              badgeSpan.style.background = '#F1F5F9';
              badgeSpan.style.color = '#94A3B8';
              badgeSpan.style.border = '1px solid #E2E8F0';
            }
            if (deskSpan) deskSpan.textContent = '-';
            row.style.opacity = '0.45';
          }
        });

        const sumActive = this.root.querySelector('#summary-active-rooms');
        const sumCap = this.root.querySelector('#summary-total-cap');
        const sumUsable = this.root.querySelector('#summary-usable-cap');
        const sumRange = this.root.querySelector('#summary-seat-range');
        const sumProctors = this.root.querySelector('#summary-total-proctors');

        if (sumActive) sumActive.textContent = `เปิดสอบ ${activeCount} ห้อง`;
        if (sumCap) sumCap.textContent = `ความจุโต๊ะรวม ${totalCap} ที่นั่ง`;
        if (sumUsable) {
          sumUsable.innerHTML = `พร้อมใช้จริง ${totalUsableCap} ที่นั่ง${totalDisabled > 0 ? ` <span style="color: #DC2626; font-size: 11.5px; font-weight: 700;">(ปิด ${totalDisabled} ที่)</span>` : ''}`;
        }
        if (sumRange) sumRange.textContent = activeCount > 0 ? `ช่วงเลขที่นั่ง: ${minSeat} - ${maxSeat}` : 'ช่วงเลขที่นั่ง: -';
        if (sumProctors) sumProctors.textContent = `${totalProctors} คน`;
      };

      // ปุ่ม Stepper +/-
      this.root.querySelectorAll('.btn-cap-step').forEach(btn => {
        btn.addEventListener('click', () => {
          const rId = btn.getAttribute('data-room-id');
          const dir = parseInt(btn.getAttribute('data-dir'), 10) || 0;
          const input = this.root.querySelector(`.input-room-capacity[data-room-id="${rId}"]`);
          if (input) {
            let val = parseInt(input.value, 10) || 0;
            val = Math.max(1, Math.min(500, val + dir));
            input.value = val;
            recalcCapacityModal();
          }
        });
      });

      // ตรวจจับพิมพ์ capacity
      this.root.querySelectorAll('.input-room-capacity').forEach(input => {
        input.addEventListener('input', () => recalcCapacityModal());
      });

      // ตรวจจับสลับ active
      this.root.querySelectorAll('.toggle-room-active').forEach(chk => {
        chk.addEventListener('change', () => recalcCapacityModal());
      });

      // ตรวจจับเปลี่ยนเลขที่นั่งเริ่มต้น
      const startSeatInput = this.root.querySelector('#input-start-seat-num');
      if (startSeatInput) {
        startSeatInput.addEventListener('input', () => recalcCapacityModal());
      }

      // ทางลัด Presets
      this.root.querySelectorAll('.btn-cap-preset').forEach(btn => {
        btn.addEventListener('click', () => {
          const preset = btn.getAttribute('data-preset');
          const rows = this.root.querySelectorAll('.room-cap-row');
          const stdCaps = [40, 60, 60, 50, 80, 40, 40, 50, 52, 48];

          rows.forEach((row, idx) => {
            const chk = row.querySelector('.toggle-room-active');
            const capInput = row.querySelector('.input-room-capacity');
            if (!chk || !capInput) return;

            if (preset === 'standard') {
              chk.checked = true;
              capInput.value = stdCaps[idx] || 40;
            } else if (preset === 'floor1') {
              if (idx < 4) {
                chk.checked = true;
                capInput.value = stdCaps[idx] || 40;
              } else {
                chk.checked = false;
              }
            } else if (preset === 'floor2') {
              if (idx >= 4) {
                chk.checked = true;
                capInput.value = stdCaps[idx] || 40;
              } else {
                chk.checked = false;
              }
            }
          });
          if (startSeatInput) startSeatInput.value = '1';
          recalcCapacityModal();
        });
      });

      // คืนค่ามาตรฐานเดิมใน Modal
      const btnResetCapDefault = this.root.querySelector('#btn-reset-cap-modal-default');
      if (btnResetCapDefault) {
        btnResetCapDefault.addEventListener('click', () => {
          const stdCaps = [40, 60, 60, 50, 80, 40, 40, 50, 52, 48];
          const rows = this.root.querySelectorAll('.room-cap-row');
          rows.forEach((row, idx) => {
            const chk = row.querySelector('.toggle-room-active');
            const capInput = row.querySelector('.input-room-capacity');
            if (chk) chk.checked = true;
            if (capInput) capInput.value = stdCaps[idx] || 40;
          });
          if (startSeatInput) startSeatInput.value = '1';
          recalcCapacityModal();
        });
      }

      // ปุ่มปิด / ยกเลิก Modal ปรับความจุ
      const btnCancelCap = this.root.querySelector('#btn-cancel-cap-modal');
      if (btnCancelCap) {
        btnCancelCap.addEventListener('click', () => {
          this.activeModal = null;
          this.render();
        });
      }
      const btnCancelCap2 = this.root.querySelector('#btn-cancel-cap-modal-2');
      if (btnCancelCap2) {
        btnCancelCap2.addEventListener('click', () => {
          this.activeModal = null;
          this.render();
        });
      }

      // ปุ่มบันทึกและคำนวณเลขที่นั่งสอบใหม่ทั้งหมด
      const btnSaveCapModal = this.root.querySelector('#btn-save-cap-modal');
      if (btnSaveCapModal) {
        btnSaveCapModal.addEventListener('click', () => {
          const startSeatVal = parseInt(startSeatInput ? startSeatInput.value : 1, 10) || 1;
          let curSeat = startSeatVal;

          const rows = this.root.querySelectorAll('.room-cap-row');
          const sortedRooms = [...(appState.rooms || [])].sort((a, b) => {
            const codeA = a.roomCode || a.code || a.id;
            const codeB = b.roomCode || b.code || b.id;
            return codeA.localeCompare(codeB, undefined, { numeric: true });
          });

          rows.forEach(row => {
            const rId = row.getAttribute('data-room-id');
            const chk = row.querySelector('.toggle-room-active');
            const capInput = row.querySelector('.input-room-capacity');

            const targetRoom = sortedRooms.find(r => r.id === rId || r.roomCode === rId || r.code === rId);
            if (targetRoom) {
              const isActive = chk ? chk.checked : true;
              let cap = parseInt(capInput ? capInput.value : 0, 10);
              if (isNaN(cap) || cap < 1) cap = 1;

              targetRoom.isActive = isActive;
              targetRoom.capacity = cap;
              targetRoom.usableCapacity = Math.max(0, cap - (targetRoom.disabledSeats || []).length);

              // Filter out any disabled seats that are beyond the new capacity
              if (targetRoom.disabledSeats && targetRoom.disabledSeats.length > 0) {
                targetRoom.disabledSeats = targetRoom.disabledSeats.filter(s => s <= targetRoom.capacity);
                targetRoom.usableCapacity = Math.max(0, cap - targetRoom.disabledSeats.length);
              }

              if (isActive) {
                const disCount = (targetRoom.disabledSeats || []).length;
                const effectiveSeats = disCount > 0 ? targetRoom.usableCapacity : cap;
                targetRoom.seatStart = curSeat;
                targetRoom.seatEnd = effectiveSeats > 0 ? (curSeat + effectiveSeats - 1) : curSeat;
                curSeat = effectiveSeats > 0 ? (targetRoom.seatEnd + 1) : curSeat;
              } else {
                targetRoom.seatStart = 0;
                targetRoom.seatEnd = 0;
              }
            }
          });

          appState.notify();
          this.activeModal = null;
          this.render();
          this.showToast('บันทึกและคำนวณเลขที่นั่งสอบใหม่ทั้งศูนย์สอบเรียบร้อยแล้ว', 'success');
        });
      }
    }


    // พิมพ์ใบเซ็นชื่อผู้คุมห้องนี้จากใน Modal
    const printRoomSignoffBtn = this.root.querySelector('#btn-print-room-signoff');
    if (printRoomSignoffBtn) {
      printRoomSignoffBtn.addEventListener('click', () => {
        const rId = printRoomSignoffBtn.getAttribute('data-id');
        const room = appState.rooms.find(x => x.id === rId);
        if (room) {
          openPrintableSignoffSheets({
            assignments: appState.assignments,
            sessions: appState.sessions,
            proctors: appState.proctors,
            rooms: [room],
            allocations: appState.allocations.filter(a => a.roomId === room.id),
            settings: appState.settings
          });
        }
      });
    }

  }

  };
  const proto = Mixin.prototype;
  for (const key of Object.getOwnPropertyNames(proto)) {
    if (key !== 'constructor') {
      Object.defineProperty(AppViewClass.prototype, key, Object.getOwnPropertyDescriptor(proto, key));
    }
  }
}
