import { ORG_MAIN_UNITS, ORG_SUB_UNITS } from '../config/org-units.js';
/**
 * แอปพลิเคชัน UI หลัก (Main Application View Controller)
 * จัดการหน้าจอทั้งหมด (Dashboard, Scheduler, 3 Views, Manual Edit, What-if, Versions, Settings, Audit Log, Test Suite)
 */

import { appState } from '../store/state.js';
import { formatThaiDate, formatThaiTimeRange, formatThaiTime } from '../utils/thai-date.js';
import { validateSchedule, canProctorTakeSlot } from '../rules/validator.js';
import { exportExcelWorkbook } from '../io/excel-export.js';
import { openPrintableSignoffSheets, openPersonalDutySheet, openPrintableDoorSignsAndSeatingPlan, renderSeatingPlanInnerDiagram, renderSwapMemoDocumentHtml, openPrintableSwapMemo, renderAppointmentOrderHtml, openPrintableAppointmentOrder, openPrintableSeatSlips } from '../io/pdf-export.js';
import { exportToCSV, triggerCSVDownload, parseCSV, CSV_TEMPLATES } from '../data/csv-io.js';
import { SEED_PRESETS, BUILDING_17_DIRECTORY, REAL_EXAM_ROOM_CONFIGS } from '../data/seed.js';
import { runAllTests } from '../../tests/run-tests.js';
import { ProctorAIAgent } from '../agent/proctor-agent.js';
import { icon } from './icons.js';
import {
  renderBlueprintRoomCell,
  renderDirectorySidebar,
  renderFloor1Blueprint,
  renderFloor2Blueprint,
  renderBuildingDirectoryTable,
  renderRoomDetailModal
} from './building-floor-plan.js';
import {
  renderKpiRoomsModal,
  renderKpiProctorsModal,
  renderKpiScheduleStatusModal,
  renderKpiRulesAuditModal
} from './kpi-modals.js';
import {
  renderUniversityHeader,
  getUniversityEmblem
} from './visitor-portal.js';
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
} from '../features/examinees.js';
import {
  renderPullStaffModal,
  attachPullStaffModalEvents
} from '../features/pull-staff-modal.js';
import {
  renderLoginModal,
  attachLoginModalEvents
} from '../features/login-modal.js';

export class AppView {
  constructor(rootElement) {
    this.root = rootElement;
    this.currentTab = 'my-profile'; // my-profile | dashboard | scheduler | master-data | what-if | versions | settings | audit | tests | ai-agent
    this.loginMode = 'teacher'; // teacher | admin
    this.dashboardSubTab = 'overview'; // overview | personal | workload
    this.showScheduleGridOption = (typeof localStorage !== 'undefined' && localStorage.getItem('bru_enable_schedule_grid') === '1');
    const savedSubView = (typeof localStorage !== 'undefined') ? localStorage.getItem('bru_schedule_subview') : null;
    this.scheduleSubView = (this.showScheduleGridOption && savedSubView === 'grid') ? 'grid' : 'board'; // board (default) | grid (optional via Settings)
    this._lastBoardSessionId = null;
    this.proctorSubTab = 'quota'; // quota | swaps | docs (personal-summary moved to dashboard)
    this.masterDataSubTab = 'sessions'; // sessions | proctors | examinees | rooms | unavail
    this.roomsSubTab = 'seating-grid';
    this.blueprintFloor = 1;
    this.roomsViewMode = 'table'; // table | floor1 | floor2 | directory
    this.roomDetailSubTab = 'seating'; // seating | specs | proctors
    this.adminStatView = null; // null | 'proctors' | 'scheduler' | 'swaps' | 'admins'
    this.maskPDPA = true;
    this.activeModal = null;
    this.activeViewingProctorId = null;
    this.dashboardSessionView = 'table'; // table | cards
    this.selectedSessionFilter = 'all'; // 'all' or sessionId
    this.proctorSearchQuery = '';
    this.proctorFilterLevel = 'all'; // 'all' | 'chief' | 'assistant'
    this.proctorFilterQuota = 'all';
    this.proctorFilterType = 'all';
    this.isTestToolsOpen = false;
    this.examineeProject = 'OCSC_69'; // OCSC_69 | KSP_69
    this.examineeSearchQuery = '';
    this.examineeFilterSession = 'all';
    this.examineeFilterRoom = 'all';
    this.examineeFilterLevel = 'all';
    this.examineeSummaryFilter = 'all';
    this.examineeFilterUnseatedOnly = false;
    this.examineeFilterSpecialNeedsOnly = false;
    this.isExamineeFloorPickerOpen = false;
    this.examineeUnmaskedIds = new Set();
    this.examineeCurrentPage = 1;
    this.exportPreviewMode = null; // null | 'examinee-reg' | 'examinee-room'
    this.exportPreviewSessionId = null;
    this.exportPreviewRoomCode = '17108';
    this.exportPreviewMaskPDPA = false;
    this.exportHubCategory = 'all'; // all | proctor | examinee | room | digital
    this.staffPage = 1;
    this.staffPageSize = 20;
    this.staffSummaryFilter = 'all'; // all | ready | not-ready | admin
    this.staffSearchQuery = '';
    this.staffFilterUnit = '';
    this.staffFilterSubUnit = '';
    this.staffFilterStatus = 'all'; // all | active | inactive
    this.isExamineeTestToolsOpen = false; // 'all' | '1' | '2' | '3' | '4' | '5' | '6'
    this.showMinProctorCalc = false;
    this.whatIfScenario = null;
    this.aiAgent = new ProctorAIAgent(appState);
    this.testResults = null;

    this.roomOverviewFloor = 1;
    this.roomKpiFilter = 'all'; // all | capacity | seats | proctors
    this.isBoardExpandMode = (typeof localStorage !== 'undefined' && localStorage.getItem('bru_board_expand_mode') === '1');
    this._boardHighlightTarget = null;
    this._boardHighlightTimer = null;
    this._telegramStatus = null;
    this._telegramLinkInfo = null;
    this._swapRequests = [];
    this._telegramLoadedForId = null;
    this._pythonAnalytics = null;
    this._pythonAnalyticsLoading = false;
    this._pythonAnalyticsKey = null;
    this.isPythonAnalyticsOpen = true;
    this._notifyScheduleResult = null;
    this._notifyScheduleSending = false;
    this._notifyScheduleSessionId = 'all';
    this.currentThemeMode = (typeof localStorage !== 'undefined' && localStorage.getItem('bru_ui_theme')) || 'light';
    this.sidebarDisplayMode = (typeof localStorage !== 'undefined' && localStorage.getItem('bru_sidebar_display_mode')) || 'auto';
    this.sidebarExpandMode = (typeof localStorage !== 'undefined' && localStorage.getItem('bru_sidebar_expand_mode')) || 'push';
    this.sidebarAnimation = (typeof localStorage !== 'undefined' && localStorage.getItem('bru_sidebar_animation')) ||
      (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'disabled' : 'enabled');

    this.applyTheme(this.currentThemeMode);
    this.applySidebarAnimation(this.sidebarAnimation);
    if (typeof window !== 'undefined') {
      window.etmsShowAlert = (msg, opts) => this.showOfficialAlert(msg, opts);
    }

    // ติดตามการเปลี่ยนแปลงธีมของระบบเครื่องเมื่อเลือกโหมด 'system'
    if (typeof window !== 'undefined' && window.matchMedia) {
      try {
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
          if (this.currentThemeMode === 'system') {
            this.applyTheme('system');
          }
        });
      } catch (_) {}
    }

    // ลงทะเบียนตรวจสอบสถานะแก้ไข (modal เปิด / กำลังลากชิป) และจัดการซิงค์ข้ามแท็บ
    appState.setEditBusyChecker(() => Boolean(this.activeModal || this._isDragging));
    appState.onPendingExternalSync(() => this.updateExternalSyncBanner());
    appState.onStaleWriteConflict(() => {
      if (this.activeModal) {
        this.activeModal = null;
      }
      this.updateExternalSyncBanner();
      this.showToast('พบข้อมูลที่ใหม่กว่าจากอีกหน้าต่าง การแก้ไขล่าสุดยังไม่ถูกบันทึก กรุณาทำซ้ำบนข้อมูลล่าสุด', 'error');
      this.render();
    });

    // ติดตามการเปลี่ยนแปลง state
    appState.subscribe(() => {
      this.render();
      this.updateExternalSyncBanner();
    });

    if (typeof window !== 'undefined') {
      window.appView = this;
      window.appState = appState;
    }

    this.render();
  }

  // ปรับใช้ธีม (สว่าง / มืด / ตามอุปกรณ์)
  applyTheme(theme) {
    this.currentThemeMode = theme;
    if (typeof document === 'undefined') return;
    let effective = theme;
    if (theme === 'system') {
      const isDark = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      effective = isDark ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-theme', effective);
  }

  // ปรับใช้อนิเมชันแถบเมนู (เปิด / ปิด)
  applySidebarAnimation(anim) {
    this.sidebarAnimation = anim;
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-sidebar-animation', anim);
  }

  // เปลี่ยนแท็บหน้าหลัก
  setTab(tab) {
    this.currentTab = tab;
    this.activeModal = null;
    if (tab !== 'export') {
      this.exportPreviewMode = null;
    }
    if (this.currentTab === 'scheduler') {
      if (!this.showScheduleGridOption) {
        this.scheduleSubView = 'board';
      } else if (this.scheduleSubView !== 'board' && this.scheduleSubView !== 'grid') {
        this.scheduleSubView = 'board';
      }
    }
    if (this.currentTab === 'proctors' && (this.proctorSubTab === 'personal-summary' || this.proctorSubTab === 'docs')) {
      this.proctorSubTab = 'quota';
    }
    document.body.style.overflow = '';
    this.render();
    this.flushPendingExternalSync();
  }

  // เปลี่ยนแท็บย่อยในหน้าแดชบอร์ด
  setDashboardSubTab(subTab) {
    this.dashboardSubTab = subTab;
    this.render();
  }

  // เปลี่ยนมุมมองย่อยในหน้าตาราง (จำค่าเฉพาะเครื่องนี้ ไม่เก็บใน appState)
  setScheduleSubView(view) {
    const nextView = (view === 'board' || view === 'grid') ? view : 'grid';
    if (nextView === 'board' && this.scheduleSubView !== 'board' && this.selectedSessionFilter === 'all') {
      this._lastBoardSessionId = null;
    }
    this.scheduleSubView = nextView;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('bru_schedule_subview', nextView);
      } catch (e) {}
    }
    this.render();
  }

  // สลับโหมดขยายพื้นที่เฉพาะแท็บ "รายรอบ (หน้าเดียว)" และจำค่าไว้เฉพาะเครื่อง
  toggleBoardExpandMode(forceState = null) {
    const next = forceState === null ? !this.isBoardExpandMode : Boolean(forceState);
    if (this.isBoardExpandMode === next) return;
    this.isBoardExpandMode = next;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('bru_board_expand_mode', next ? '1' : '0');
      } catch (e) {}
    }
    this.render();
  }

  getAllocationRequiredSlots(al, hc = null) {
    const rules = hc || appState.settings?.hardConstraints || {};
    const threshold3 = rules.h5_examinee_threshold_for_three_proctors ?? 61;
    const threshold2 = rules.h5_examinee_threshold_for_two_proctors ?? 0;
    const ex = Number(al?.examineesInRoom) || 0;
    return ex >= threshold3 ? 3 : (ex > threshold2 ? 2 : 1);
  }

  getSessionRequiredSlots(sessionId, settingsOverride = null) {
    const hc = (settingsOverride || appState.settings)?.hardConstraints || {};
    const sAllocs = (appState.allocations || []).filter(a => a.sessionId === sessionId);
    const roomSlots = sAllocs.reduce((sum, al) => sum + this.getAllocationRequiredSlots(al, hc), 0);
    return roomSlots + (hc.h8_reserve_proctors_per_session || 0);
  }

  // คำนวณจำนวนตำแหน่งผู้คุมที่ต้องการทั้งหมดจากข้อมูล appState ปัจจุบันเสมอ (ไม่เก็บค่าค้าง)
  getTotalRequiredSlots(settingsOverride = null) {
    const hc = (settingsOverride || appState.settings)?.hardConstraints || {};
    const roomSlots = (appState.allocations || []).reduce((sum, al) => sum + this.getAllocationRequiredSlots(al, hc), 0);
    const reserveSlots = (appState.sessions || []).length * (hc.h8_reserve_proctors_per_session || 0);
    return roomSlots + reserveSlots;
  }

  // แถบแจ้งเตือนแบบไม่ทำลายฟอร์มเมื่ออีกหน้าต่างแก้ไขระหว่างเปิด Modal หรือกำลังลาก
  updateExternalSyncBanner() {
    if (typeof document === 'undefined' || !document.body) return;
    const hasPending = appState.pendingExternalRevision !== null && appState.pendingExternalRevision !== undefined;
    let bar = document.getElementById('external-sync-banner');
    if (!hasPending) {
      if (bar) bar.remove();
      return;
    }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'external-sync-banner';
      bar.className = 'external-sync-banner';
      bar.setAttribute('role', 'status');
      bar.innerHTML = `
        <span>${icon('info', 14)} ข้อมูลถูกแก้ไขจากอีกหน้าต่าง</span>
        <button type="button" class="btn btn-sm external-sync-reload-btn" id="btn-apply-external-sync">โหลดข้อมูลล่าสุด</button>
      `;
      document.body.appendChild(bar);
      const reloadBtn = bar.querySelector('#btn-apply-external-sync');
      if (reloadBtn) {
        reloadBtn.addEventListener('click', () => {
          this.activeModal = null;
          this._isDragging = false;
          appState.applyPendingExternalSync();
          this.updateExternalSyncBanner();
        });
      }
    }
  }

  flushPendingExternalSync() {
    if (appState.pendingExternalRevision !== null && !appState.isEditingBusy()) {
      appState.applyPendingExternalSync();
      this.updateExternalSyncBanner();
    }
  }

  // เปิดแท็บ "รายรอบ (หน้าเดียว)" ที่รอบเป้าหมายและเน้นผู้คุมคนนั้นด้วยกรอบทอง 2 วินาที
  openBoardForProctorSession({ proctorId = '', sessionId = '', allocationId = '', assignmentId = '', durationMs = 2000 } = {}) {
    const allAssigns = ((appState.confirmedAssignments || []).length > 0)
      ? appState.confirmedAssignments
      : (appState.assignments || []);
    let targetAssign = null;
    if (assignmentId) {
      targetAssign = allAssigns.find(a => a.id === assignmentId) || null;
    }
    if (!targetAssign && proctorId) {
      targetAssign = (sessionId
        ? allAssigns.find(a => a.proctorId === proctorId && a.sessionId === sessionId)
        : allAssigns.find(a => a.proctorId === proctorId)) || null;
    }

    const resolvedSessionId = sessionId || targetAssign?.sessionId || this._lastBoardSessionId || appState.sessions?.[0]?.id || 'all';
    this.currentTab = 'scheduler';
    this.activeModal = null;
    this.scheduleSubView = 'board';
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('bru_schedule_subview', 'board');
      } catch (e) {}
    }
    if (resolvedSessionId && resolvedSessionId !== 'all') {
      this.selectedSessionFilter = resolvedSessionId;
      this._lastBoardSessionId = resolvedSessionId;
    }
    if (proctorId || assignmentId || allocationId) {
      if (this._boardHighlightTimer) {
        clearTimeout(this._boardHighlightTimer);
        this._boardHighlightTimer = null;
      }
      this._boardHighlightTarget = {
        sessionId: resolvedSessionId,
        allocationId: allocationId || targetAssign?.allocationId || '',
        assignmentId: assignmentId || targetAssign?.id || '',
        proctorId: proctorId || targetAssign?.proctorId || '',
        expiresAt: Date.now() + durationMs
      };
    }
    document.body.style.overflow = '';
    this.render();
  }

  render() {
    // จำตำแหน่งการเลื่อนก่อนวาด DOM ใหม่ (รองรับทั้งโหมดปกติและซิงค์ข้ามแท็บ)
    const prevWinScrollY = typeof window !== 'undefined' ? window.scrollY : 0;
    const prevBoardScroll = this.root?.querySelector?.('.board-table-wrap')?.scrollTop ?? 0;
    const prevTabsScroll = this.root?.querySelector?.('.board-session-tabs-scroll')?.scrollLeft ?? 0;
    const prevModalScroll = this.root?.querySelector?.('.modal-body')?.scrollTop ?? 0;

    const valResult = validateSchedule({
      assignments: appState.assignments,
      allocations: appState.allocations,
      sessions: appState.sessions,
      proctors: appState.proctors,
      rooms: appState.rooms,
      unavailabilities: appState.unavailabilities,
      settings: appState.settings
    });

    // ตรวจสอบสถานะตาราง (อ่านสดจาก appState ทุกครั้ง)
    const totalSlots = this.getTotalRequiredSlots();
    const assignedSlots = appState.assignments.length;
    const isComplete = assignedSlots >= totalSlots && valResult.isValid;
    // ป้องกันการเข้าถึง Workspace และข้อมูลข้อสอบ/ตารางสอบทั้งหมดเมื่อยังไม่ได้เข้าสู่ระบบ (แสดงเฉพาะหน้า Login เท่านั้น)
    if (!appState.isAuthenticated()) {
      this.root.innerHTML = `
        <div class="app-viewport is-login-gate">
          <main class="login-gate-main" style="min-height: 100dvh; display: flex; align-items: center; justify-content: center; padding: 14px 16px; box-sizing: border-box; background: radial-gradient(circle at 50% 0%, #522977 0%, #2D1445 50%, #150824 100%);">
            ${renderLoginModal(appState, this, { standalone: true })}
          </main>
        </div>
      `;
      attachLoginModalEvents(this.root, appState, this);
      return;
    }

    if (this.currentTab === 'visitor') {
      this.currentTab = 'my-profile';
    }

    // ป้องกันการเข้าถึงเมนูแอดมินเมื่อเข้าสู่ระบบในฐานะอาจารย์หรือผู้คุมสอบ
    if (appState.isAuthenticated() && !appState.isAdmin()) {
      const adminOnlyTabs = ['dashboard', 'scheduler', 'proctors', 'rooms', 'rooms-overview', 'master-data', 'what-if', 'versions', 'audit', 'settings', 'tests'];
      if (adminOnlyTabs.includes(this.currentTab)) {
        this.currentTab = 'my-profile';
      }
    }

    const isBoardMode = this.currentTab === 'scheduler' && this.scheduleSubView === 'board';
    const isBoardExpanded = isBoardMode && this.isBoardExpandMode;
    const isTeacherPortal = !appState.isAdmin();

    // ล็อก scroll พื้นหลังเมื่อมี Modal เปิดอยู่ ป้องกัน scrollbar ซ้อน 2 ชั้นบนมือถือ
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('modal-open', Boolean(this.activeModal));
    }

    if (isTeacherPortal) {
      this.root.innerHTML = `
        <div class="app-viewport is-teacher-portal ${isBoardMode ? 'is-board-mode' : ''}">
          <!-- BRU Teacher Portal Header & Horizontal Navigation (อิงโทนสีหน้า Login: ม่วงราชภัฏ & ทอง ไม่มีแถบซ้าย) -->
          <header class="teacher-portal-hero">
            <div class="teacher-hero-inner">
              <!-- แถวบน: โลโก้มหาวิทยาลัย + บัญชีผู้ใช้ + ออกจากระบบ -->
              <div class="teacher-hero-top">
                <div class="teacher-hero-brand" id="btn-uni-home" role="button" tabindex="0" title="หน้าหลักตารางคุมสอบของฉัน">
                  ${getUniversityEmblem(42, 'teacher-hero-seal')}
                  <div class="teacher-hero-brand-text">
                    <div class="teacher-hero-uni">มหาวิทยาลัยราชภัฏบุรีรัมย์</div>
                    <div class="teacher-hero-badge">ศูนย์สอบ ETMS &bull; ก.พ. และคุรุสภา (อาคาร 17)</div>
                  </div>
                </div>

                <div class="teacher-hero-controls">
                  ${this._savedAdminSession ? `
                    <button type="button" class="teacher-hero-chip-btn is-gold" id="btn-return-admin-mode" title="กลับสู่มุมมองผู้ดูแลระบบ">
                      ${this.svgIcon('shield')} <span>กลับโหมด Admin</span>
                    </button>
                  ` : ''}
                  <button class="teacher-hero-icon-btn" id="btn-edit-my-profile" type="button" title="ตั้งค่า / แก้ไขข้อมูลส่วนตัว" aria-label="ตั้งค่า / แก้ไขข้อมูลส่วนตัว">
                    ${this.svgIcon('settings')}
                  </button>
                  <div class="teacher-hero-user-pill" title="บัญชีผู้ใช้งานปัจจุบัน">
                    <span class="teacher-hero-user-avatar">${this.svgIcon('user')}</span>
                    <div class="desktop-only" style="display: flex; flex-direction: column; line-height: 1.2;">
                      <span style="font-size: 13px; font-weight: 700; color: #FFFFFF;">${appState.currentUser?.name || ''}</span>
                      <span style="font-size: 11px; color: rgba(255,255,255,0.75);">${appState.isTeacher() ? 'บุคลากรสายวิชาการ' : 'บุคลากรสายสนับสนุน'}</span>
                    </div>
                    <span class="teacher-hero-role-badge">${appState.isTeacher() ? 'อาจารย์' : 'ผู้คุมสอบ'}</span>
                  </div>
                  <button type="button" class="teacher-hero-logout-btn" id="btn-topbar-logout" title="ออกจากระบบ">
                    ${icon('log-out', 14)}
                    <span class="desktop-only">ออกจากระบบ</span>
                  </button>
                </div>
              </div>

              <!-- แถวล่าง: เมนูนำทางแนวนอนชัดเจน (ไม่มีเมนูซ้ำซ้อน) -->
              <div class="teacher-hero-nav-row">
                <nav class="teacher-nav-tabs" aria-label="เมนูอาจารย์และผู้คุมสอบ">
                  <button type="button" class="teacher-nav-pill ${this.currentTab === 'my-profile' ? 'active' : ''}" data-tab="my-profile">
                    ${this.svgIcon('user')}
                    <span>ตารางคุมสอบของฉัน</span>
                  </button>
                  <button type="button" class="teacher-nav-pill ${this.currentTab === 'appointment-order' ? 'active' : ''}" id="btn-teacher-appointment-order" data-tab="appointment-order" title="เปิดดูและพิมพ์เอกสารคำสั่งแต่งตั้งคณะกรรมการกำกับการสอบ">
                    ${this.svgIcon('file-text')}
                    <span>เอกสารคำสั่งแต่งตั้ง</span>
                  </button>
                  <button type="button" class="teacher-nav-pill ${this.activeModal?.type === 'sudden-leave' ? 'active' : ''}" id="btn-sidebar-sudden-leave" title="ขอสลับตัวผู้คุมสอบออนไลน์">
                    ${this.svgIcon('alert-circle')}
                    <span>ขอสลับตัวออนไลน์</span>
                  </button>
                </nav>

                <div class="teacher-hero-actions">
                  <button type="button" class="teacher-action-gold-btn" id="btn-topbar-print-my-schedule" title="พิมพ์ตารางการปฏิบัติงานคุมสอบส่วนบุคคล (PDF)">
                    ${this.svgIcon('printer')}
                    <span>พิมพ์ตารางของฉัน (PDF)</span>
                  </button>
                </div>
              </div>
            </div>
          </header>

          <!-- Main Teacher Workspace -->
          <main class="teacher-portal-main">
            ${this.renderActiveTab(valResult, totalSlots, assignedSlots, isComplete)}
          </main>
        </div>

        <!-- Modal Container -->
        <div id="modal-root">${this.activeModal ? this.renderModal() : ''}</div>
      `;

      this.attachEvents();

      const nextBoardWrap = this.root?.querySelector?.('.board-table-wrap');
      if (nextBoardWrap && prevBoardScroll > 0) nextBoardWrap.scrollTop = prevBoardScroll;
      const nextTabsWrap = this.root?.querySelector?.('.board-session-tabs-scroll');
      if (nextTabsWrap && prevTabsScroll > 0) nextTabsWrap.scrollLeft = prevTabsScroll;
      const nextModalBody = this.root?.querySelector?.('.modal-body');
      if (nextModalBody && prevModalScroll > 0) nextModalBody.scrollTop = prevModalScroll;
      if (typeof window !== 'undefined' && prevWinScrollY > 0 && !this.root?.querySelector?.('.app-viewport.is-board-mode')) {
        window.scrollTo(0, prevWinScrollY);
      }
      return;
    }

    this.root.innerHTML = `
      <div class="app-viewport ${isBoardMode ? 'is-board-mode' : ''} ${isBoardExpanded ? 'is-board-expanded' : ''}">
      ${renderUniversityHeader({ currentTab: this.currentTab, onVisitorMode: false })}

        <!-- Staff & Scheduler Workspace Mode -->
        <div class="app-container" id="app-container" data-sidebar-expand-mode="${this.sidebarExpandMode}" data-sidebar-display-mode="${this.sidebarDisplayMode}">
          <!-- Sidebar Rail Container (Push or Overlay mode) -->
          <div class="sidebar-rail ${this.sidebarDisplayMode === 'pinned' ? 'is-expanded' : ''}" id="sidebar-rail">
            <!-- Sidebar Navigation -->
            <aside class="sidebar ${this.sidebarDisplayMode === 'pinned' ? 'is-expanded' : ''}" id="app-sidebar" data-expand-mode="${this.sidebarExpandMode}" data-display-mode="${this.sidebarDisplayMode}" aria-label="เมนูหลักของระบบ">
              <div class="sidebar-header" id="btn-sidebar-brand" style="cursor: pointer;" title="คลิกเพื่อกลับหน้าหลักระบบ">
                <div class="sidebar-brand-text" style="flex: 1; min-width: 0;">
                  <div class="brand-title">ระบบศูนย์สอบ ETMS</div>
                  <div class="brand-subtitle">${appState.settings.project.universityName}</div>
                </div>
                <button class="mobile-sidebar-close" id="btn-close-mobile-sidebar" aria-label="ปิดเมนู" title="ปิดเมนู">${icon('close', 16)}</button>
              </div>

              <ul class="nav-list">
                ${appState.isAdmin() ? `
                  <div class="nav-section-title">เมนูหลัก (ผู้ดูแลระบบ)</div>
                  <li class="nav-item ${this.currentTab === 'dashboard' ? 'active' : ''}" data-tab="dashboard" title="แดชบอร์ดภาพรวม">
                    <span class="icon" aria-hidden="true">${this.svgIcon('dashboard')}</span>
                    <span>แดชบอร์ดภาพรวม</span>
                  </li>
                  <li class="nav-item ${this.currentTab === 'scheduler' ? 'active' : ''}" data-tab="scheduler" title="จัดตารางคุมสอบ">
                    <span class="icon" aria-hidden="true">${this.svgIcon('calendar')}</span>
                    <span>จัดตารางคุมสอบ</span>
                    ${valResult.errorCount > 0 ? `<span class="badge-count">${valResult.errorCount}</span>` : ''}
                  </li>
                  <li class="nav-item ${this.currentTab === 'proctors' ? 'active' : ''}" data-tab="proctors" title="จัดการผู้คุมสอบ">
                    <span class="icon" aria-hidden="true">${this.svgIcon('user')}</span>
                    <span>จัดการผู้คุมสอบ</span>
                    <span class="badge-count">${appState.proctors.length}</span>
                  </li>
                  <li class="nav-item ${this.currentTab === 'rooms' ? 'active' : ''}" data-tab="rooms" title="จัดการห้องสอบ">
                    <span class="icon" aria-hidden="true">${this.svgIcon('building')}</span>
                    <span>จัดการห้องสอบ</span>
                    <span class="badge-count">${appState.rooms.length}</span>
                  </li>
                  <li class="nav-item ${this.currentTab === 'master-data' ? 'active' : ''}" data-tab="master-data" title="ข้อมูลพื้นฐาน">
                    <span class="icon" aria-hidden="true">${this.svgIcon('database')}</span>
                    <span>ข้อมูลพื้นฐาน</span>
                  </li>
                  <!-- ซ่อนไว้ ยังไม่ลบ -->
                  <li class="nav-item ${this.currentTab === 'what-if' ? 'active' : ''}" data-tab="what-if" style="display: none;" aria-hidden="true" title="จำลอง What-if">
                    <span class="icon" aria-hidden="true">${this.svgIcon('sliders')}</span>
                    <span>จำลอง What-if</span>
                  </li>
                  <!-- ซ่อนไว้ ยังไม่ลบ -->
                  <li class="nav-item ${this.currentTab === 'versions' ? 'active' : ''}" data-tab="versions" style="display: none;" aria-hidden="true" title="เวอร์ชัน & เปรียบเทียบ">
                    <span class="icon" aria-hidden="true">${this.svgIcon('clock')}</span>
                    <span>เวอร์ชัน & เปรียบเทียบ</span>
                  </li>
                  <!-- เมนูส่งออก/พิมพ์ (ย้ายมาแทนที่เดิมของประวัติการแก้ไขเดิม) -->
                  <li class="nav-item ${this.currentTab === 'export-print' ? 'active' : ''}" data-tab="export-print" title="ส่งออก/พิมพ์">
                    <span class="icon" aria-hidden="true">${this.svgIcon('printer')}</span>
                    <span>ส่งออก/พิมพ์</span>
                  </li>

                  <li class="nav-divider" aria-hidden="true"></li>
                  <li class="nav-item ${this.currentTab === 'my-profile' ? 'active' : ''}" data-tab="my-profile" title="ข้อมูลผู้ดูแลระบบ & คำขอเปลี่ยนตัว">
                    <span class="icon" aria-hidden="true">${this.svgIcon('shield')}</span>
                    <span>ข้อมูลผู้ดูแลระบบ</span>
                  </li>

                  <div class="nav-section-title">การตั้งค่าและทดสอบ</div>
                  <li class="nav-item ${this.currentTab === 'settings' ? 'active' : ''}" data-tab="settings" title="ตั้งค่าระบบ">
                    <span class="icon" aria-hidden="true">${this.svgIcon('settings')}</span>
                    <span>ตั้งค่าระบบ</span>
                  </li>
                  <!-- ประวัติการแก้ไข (Audit) - ย้ายมาที่กลุ่มการตั้งค่าและทดสอบ -->
                  <li class="nav-item ${this.currentTab === 'audit' ? 'active' : ''}" data-tab="audit" title="ประวัติการแก้ไข (Audit)">
                    <span class="icon" aria-hidden="true">${this.svgIcon('file-text')}</span>
                    <span>ประวัติการแก้ไข (Audit)</span>
                  </li>
                  <li class="nav-item ${this.currentTab === 'tests' ? 'active' : ''}" data-tab="tests" title="ชุดทดสอบระบบ (Test Suite)">
                    <span class="icon" aria-hidden="true">${this.svgIcon('check-circle')}</span>
                    <span>ชุดทดสอบระบบ (Test Suite)</span>
                  </li>
                ` : `
                  <!-- เมนูเฉพาะสำหรับ อาจารย์ และ เจ้าหน้าที่คุมสอบ (Proctor / Teacher) -->
                  <div class="nav-section-title">เมนูผู้คุมสอบ</div>
                  <li class="nav-item ${this.currentTab === 'my-profile' ? 'active' : ''}" data-tab="my-profile" title="ตารางการปฏิบัติงานคุมสอบของฉัน">
                    <span class="icon" aria-hidden="true">${this.svgIcon('user')}</span>
                    <span>ตารางการปฏิบัติงานคุมสอบของฉัน</span>
                  </li>
                  <li class="nav-item ${this.currentTab === 'scheduler' ? 'active' : ''}" data-tab="scheduler" title="ตารางสอบภาพรวม (อ่านอย่างเดียว)">
                    <span class="icon" aria-hidden="true">${this.svgIcon('file-text')}</span>
                    <span>ตารางสอบภาพรวม (อ่านอย่างเดียว)</span>
                  </li>
                  <li class="nav-item ${this.currentTab === 'rooms-overview' ? 'active' : ''}" data-tab="rooms-overview" title="ข้อมูลอาคาร 17 & ห้องสอบ">
                    <span class="icon" aria-hidden="true">${this.svgIcon('building')}</span>
                    <span>ข้อมูลอาคาร 17 & ห้องสอบ</span>
                  </li>

                  <div class="nav-section-title">บริการ & ช่วยเหลือ</div>
                  <li class="nav-item" id="btn-sidebar-sudden-leave" title="ขอสลับตัว / เปลี่ยนตัว">
                    <span class="icon" aria-hidden="true">${this.svgIcon('alert-circle')}</span>
                    <span>ขอสลับตัว / เปลี่ยนตัว</span>
                  </li>
                `}
              </ul>

              <div class="sidebar-footer">
                <div class="sidebar-status-row">
                  <span>สถานะตาราง:</span>
                  <strong class="sidebar-status-value ${appState.currentStatus === 'published' ? 'is-published' : ''}">
                    ${appState.currentStatus === 'published' ? 'เผยแพร่แล้ว' : (appState.currentStatus === 'review' ? 'รอตรวจสอบ' : 'แบบร่าง')}
                  </strong>
                </div>
                <div class="sidebar-license-row">
                  <span>Open Source</span>
                  <button class="btn btn-secondary btn-sm sidebar-license-btn" id="btn-show-license" type="button">
                    MIT License
                  </button>
                </div>
              </div>
            </aside>
          </div>

          <!-- Sidebar Backdrop for Mobile -->
          <div class="sidebar-backdrop" id="sidebar-backdrop"></div>

          <!-- Main Wrapper -->
          <div class="main-wrapper">
            <!-- Topbar Header -->
            <header class="topbar">
              <div class="topbar-left">
                <button class="mobile-nav-toggle" id="btn-toggle-mobile-sidebar" aria-label="เปิดเมนูนำทาง" title="เปิดเมนูนำทาง">
                  ${this.svgIcon('menu')}
                </button>
                <h1 class="page-title">${this.getPageTitle()}</h1>
              </div>

              <div class="topbar-right">
                <!-- สลับโหมดสี (สว่าง / มืด) ที่แถบบน เฉพาะบทบาทที่เข้าหน้าตั้งค่าระบบไม่ได้ (อาจารย์/ผู้คุมสอบ) -->
                ${!appState.isAdmin() ? `
                  <button class="btn btn-secondary btn-sm btn-icon-only" id="btn-topbar-quick-theme" type="button" title="สลับโหมด สว่าง / มืด" aria-label="สลับโหมด สว่าง / มืด">
                    ${this.svgIcon('sun-moon')}
                  </button>
                ` : ''}

                <!-- Desktop Only Action Buttons in Topbar (ซ่อนบนมือถือเพื่อไม่ให้ทับซ้อน/ล้นจอ) -->
                <div class="desktop-only" style="display: flex; gap: 6px; align-items: center;">
                  <!-- Quick Undo / Redo (Admin Only) -->
                  ${appState.isAdmin() ? `
                    <div style="display: flex; gap: 4px; border-left: 1px solid var(--border); padding-left: 8px;">
                      <button class="btn btn-secondary btn-sm btn-icon-only" id="btn-undo" type="button" ${!appState.canUndo() ? 'disabled' : ''} title="ย้อนกลับการแก้ไข (Undo)" aria-label="ย้อนกลับการแก้ไข (Undo)">
                        ${this.svgIcon('undo')}
                      </button>
                      <button class="btn btn-secondary btn-sm btn-icon-only" id="btn-redo" type="button" ${!appState.canRedo() ? 'disabled' : ''} title="ทำซ้ำการแก้ไข (Redo)" aria-label="ทำซ้ำการแก้ไข (Redo)">
                        ${this.svgIcon('redo')}
                      </button>
                    </div>
                  ` : ''}

                  <!-- Print schedule button for Teacher/Proctor -->
                  ${!appState.isAdmin() ? `
                    <button class="btn btn-primary btn-sm" id="btn-topbar-print-my-schedule" type="button" title="พิมพ์ตารางการปฏิบัติงานคุมสอบส่วนบุคคล (PDF)">
                      ${this.svgIcon('printer')}
                      <span>พิมพ์ตารางของฉัน</span>
                    </button>
                  ` : ''}
                </div>

                <!-- บัญชีผู้ใช้งานปัจจุบัน & ออกจากระบบ -->
                <div style="display: flex; align-items: center; gap: 8px;">
                  <div class="user-profile-badge" id="btn-open-user-modal" role="button" tabindex="0" style="cursor: ${appState.isAdmin() ? 'pointer' : 'default'};" title="${appState.isAdmin() ? 'คลิกเพื่อสลับมุมมองทดสอบหรือจัดการบัญชี' : 'ข้อมูลบัญชีผู้ใช้งาน'}">
                    <span class="user-avatar-icon" aria-hidden="true">${appState.isAdmin() ? this.svgIcon('shield') : this.svgIcon('user')}</span>
                    <div class="desktop-only" style="display: flex; flex-direction: column; line-height: 1.2;">
                      <span style="font-size: 13px; font-weight: 700; color: var(--text-main);">${appState.currentUser?.name || ''}</span>
                      <span style="font-size: 11px; color: var(--text-muted);">${appState.isHeadAdmin() ? 'หัวหน้าผู้ดูแลระบบ (Head Admin)' : (appState.isAdmin() ? 'ผู้ดูแลระบบศูนย์สอบ (Admin)' : (appState.isTeacher() ? 'บุคลากรสายวิชาการ' : 'บุคลากรสายสนับสนุน'))}</span>
                    </div>
                    <span class="role-tag ${appState.currentUser?.role || 'proctor'}" style="${appState.isHeadAdmin() ? 'background: #FEF3C7; color: #92400E; border: 1px solid #F59E0B;' : ''}">
                      ${appState.isHeadAdmin() ? 'Head Admin' : (appState.isAdmin() ? 'Admin' : (appState.isTeacher() ? 'อาจารย์' : 'ผู้คุม'))}
                    </span>
                    ${appState.isAdmin() ? `
                      <span class="user-switch-pill">
                        <span class="desktop-only">สลับ</span> ${icon('chevron-down', 11)}
                      </span>
                    ` : ''}
                  </div>
                  <button type="button" class="btn btn-secondary btn-sm" id="btn-topbar-logout" title="ออกจากระบบ" style="display: inline-flex; align-items: center; gap: 5px; font-weight: 600; font-size: 12.5px; color: #B91C1C; border-color: #FECACA; background: #FEF2F2; padding: 6px 10px;">
                    ${icon('log-out', 14)}
                    <span class="desktop-only">ออกจากระบบ</span>
                  </button>
                </div>
              </div>
            </header>

            <!-- Main Content Body -->
            <main class="content-body">
              ${this.renderActiveTab(valResult, totalSlots, assignedSlots, isComplete)}
            </main>
          </div>

          ${appState.isAdmin() ? `
            <!-- Admin Mobile Bottom Navigation Bar (แสดงเฉพาะจอมือถือ <= 768px) -->
            <nav class="admin-mobile-bottom-nav" aria-label="เมนูลัดผู้ดูแลระบบ">
              <button type="button" class="admin-bottom-nav-item ${this.currentTab === 'my-profile' ? 'active' : ''}" data-tab="my-profile">
                <span class="admin-bottom-nav-icon">${this.svgIcon('shield')}</span>
                <span>ข้อมูลฉัน</span>
              </button>
              <button type="button" class="admin-bottom-nav-item ${this.currentTab === 'dashboard' ? 'active' : ''}" data-tab="dashboard">
                <span class="admin-bottom-nav-icon">${this.svgIcon('dashboard')}</span>
                <span>แดชบอร์ด</span>
              </button>
              <button type="button" class="admin-bottom-nav-item ${this.currentTab === 'scheduler' ? 'active' : ''}" data-tab="scheduler">
                <span class="admin-bottom-nav-icon">${this.svgIcon('calendar')}</span>
                <span>จัดตาราง</span>
              </button>
              <button type="button" class="admin-bottom-nav-item ${this.currentTab === 'proctors' ? 'active' : ''}" data-tab="proctors">
                <span class="admin-bottom-nav-icon">${this.svgIcon('user')}</span>
                <span>ผู้คุมสอบ</span>
              </button>
              <button type="button" class="admin-bottom-nav-item ${['rooms', 'master-data', 'export-print', 'settings', 'audit', 'tests'].includes(this.currentTab) ? 'active' : ''}" id="btn-admin-bottom-more">
                <span class="admin-bottom-nav-icon">${this.svgIcon('menu')}</span>
                <span>เมนูอื่น</span>
              </button>
            </nav>
          ` : ''}
        </div>
      </div>

      <!-- Modal Container -->
      <div id="modal-root">${this.activeModal ? this.renderModal() : ''}</div>
    `;

    this.attachEvents();

    // คืนตำแหน่งเลื่อนเดิมหลังวาดใหม่
    const nextBoardWrap = this.root?.querySelector?.('.board-table-wrap');
    if (nextBoardWrap && prevBoardScroll > 0) nextBoardWrap.scrollTop = prevBoardScroll;
    const nextTabsWrap = this.root?.querySelector?.('.board-session-tabs-scroll');
    if (nextTabsWrap && prevTabsScroll > 0) nextTabsWrap.scrollLeft = prevTabsScroll;
    const nextModalBody = this.root?.querySelector?.('.modal-body');
    if (nextModalBody && prevModalScroll > 0) nextModalBody.scrollTop = prevModalScroll;
    if (typeof window !== 'undefined' && prevWinScrollY > 0 && !this.root?.querySelector?.('.app-viewport.is-board-mode')) {
      window.scrollTo(0, prevWinScrollY);
    }
  }

  svgIcon(name) {
    const attrs = 'viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
    const icons = {
      globe: `<svg ${attrs}><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`,
      dashboard: `<svg ${attrs}><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>`,
      calendar: `<svg ${attrs}><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
      database: `<svg ${attrs}><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>`,
      sliders: `<svg ${attrs}><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>`,
      clock: `<svg ${attrs}><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
      'file-text': `<svg ${attrs}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/></svg>`,
      settings: `<svg ${attrs}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
      'check-circle': `<svg ${attrs}><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
      user: `<svg ${attrs}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
      shield: `<svg ${attrs}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
      building: `<svg ${attrs}><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="9" y1="22" x2="9" y2="18"/><line x1="15" y1="22" x2="15" y2="18"/><line x1="8" y1="6" x2="10" y2="6"/><line x1="14" y1="6" x2="16" y2="6"/><line x1="8" y1="10" x2="10" y2="10"/><line x1="14" y1="10" x2="16" y2="10"/><line x1="8" y1="14" x2="10" y2="14"/><line x1="14" y1="14" x2="16" y2="14"/></svg>`,
      'alert-circle': `<svg ${attrs}><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
      undo: `<svg ${attrs}><polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>`,
      redo: `<svg ${attrs}><polyline points="15 14 20 9 15 4"/><path d="M4 20v-7a4 4 0 0 1 4-4h12"/></svg>`,
      download: `<svg ${attrs}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
      printer: `<svg ${attrs}><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>`,
      'sun-moon': `<svg ${attrs}><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="M4.93 4.93l1.41 1.41"/><path d="M17.66 17.66l1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="M6.34 17.66l-1.41 1.41"/><path d="M19.07 4.93l-1.41 1.41"/></svg>`,
      menu: `<svg ${attrs}><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>`,
      maximize: `<svg ${attrs}><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`,
      minimize: `<svg ${attrs}><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`
    };
    return icons[name] || '';
  }

  getPageTitle() {
    switch (this.currentTab) {
      case 'my-profile': return appState.isAdmin() ? 'ข้อมูลผู้ดูแลระบบ & คำขอเปลี่ยนตัว' : 'ตารางการปฏิบัติงานคุมสอบของฉัน';
      case 'appointment-order': return 'เอกสารคำสั่งแต่งตั้งคณะกรรมการกำกับการสอบ';
      case 'my-availability': return 'เลือกวันเวลาสะดวก & โควต้าในการคุมสอบ';
      case 'rooms-overview': return 'ข้อมูลอาคาร 17 และห้องสอบปฏิบัติการคอมพิวเตอร์ (CBT Center)';
      case 'dashboard': {
        if (this.dashboardSubTab === 'personal') return 'แดชบอร์ด: ตารางคุมสอบรายบุคคล';
        if (this.dashboardSubTab === 'workload') return 'แดชบอร์ด: ภาระงานและสถิติการกระจายงาน';
        return 'แดชบอร์ดภาพรวมการจัดสอบ';
      }
      case 'scheduler': return 'จัดตารางคุมสอบและตรวจสอบ';
      case 'proctors': {
        if (this.proctorSubTab === 'quota') return 'จัดการผู้คุมสอบ: กำหนดกลุ่มบุคลากร & โควต้า (Core & Reserve Pool)';
        if (this.proctorSubTab === 'info') return 'จัดการผู้คุมสอบ';
        if (this.proctorSubTab === 'personal-summary') return 'จัดการผู้คุมสอบ';
        if (this.proctorSubTab === 'swaps') return 'จัดการผู้คุมสอบ: คำขอเปลี่ยนตัว & สลับตัว';
        if (this.proctorSubTab === 'docs') return 'จัดการผู้คุมสอบ: เอกสารและคำสั่งแต่งตั้ง';
        return 'จัดการผู้คุมสอบ';
      }
      case 'rooms': {
        if (this.roomsSubTab === 'seating-grid') return 'จัดการห้องสอบและผังที่นั่ง (10 ห้องสอบมาตรฐาน)';
        if (this.roomsSubTab === 'table') return 'จัดการห้องสอบ (10 ห้อง)';
        if (this.roomsSubTab === 'blueprint') return 'จัดการห้องสอบ: ผังอาคาร 17 (ศูนย์สอบ CBT)';
        if (this.roomsSubTab === 'directory') return 'จัดการห้องสอบ: สารบบอาคาร 17';
        return 'จัดการห้องสอบและผังอาคาร 17';
      }
      case 'master-data': {
        if (this.masterDataSubTab === 'proctors') return 'จัดการข้อมูลบุคลากร (Staff Directory)';
        if (this.masterDataSubTab === 'sessions') return 'ข้อมูลพื้นฐาน: รอบการสอบ';
        if (this.masterDataSubTab === 'examinees') return 'ข้อมูลพื้นฐาน: ข้อมูลผู้เข้าสอบ (CBT Center อาคาร 17)';
        return 'ข้อมูลพื้นฐาน (รอบการสอบ & ช่วงเวลาไม่ว่าง)';
      }
      case 'what-if': return 'เครื่องมือจำลองสถานการณ์ (What-if Simulator)';
      case 'versions': return 'ประวัติเวอร์ชันและเปรียบเทียบการเปลี่ยนแปลง';
      case 'export-print': return 'ส่งออกและพิมพ์เอกสารทางการ (Official Printing & Export Center)';
      case 'settings': return 'ตั้งค่าระบบ';
      case 'audit': return 'บันทึกประวัติการเปลี่ยนแปลง (Audit Trail)';
      case 'tests': return 'รันชุดทดสอบอัตโนมัติ (Automated Tests & Benchmarks)';
      default: return 'ระบบศูนย์สอบ ETMS';
    }
  }

  renderActiveTab(valResult, totalSlots, assignedSlots, isComplete) {
    switch (this.currentTab) {
      case 'my-profile':
        return this.renderMyProfileTab();
      case 'appointment-order':
        return this.renderTeacherAppointmentOrderTab();
      case 'my-availability':
        return this.renderMyAvailabilityTab();
      case 'rooms-overview':
        return this.renderRoomsOverviewTab();
      case 'dashboard':
        return this.renderDashboardTab(valResult, totalSlots, assignedSlots, isComplete);
      case 'scheduler':
        return this.renderSchedulerTab(valResult, totalSlots, assignedSlots);
      case 'proctors':
        return this.renderProctorsPage();
      case 'rooms':
        return this.renderRoomsPage();
      case 'master-data':
        return this.renderMasterDataTab();
      case 'export-print':
        return this.renderExportPrintTab();
      case 'what-if':
        return this.renderWhatIfTab();
      case 'versions':
        return this.renderVersionsTab();
      case 'settings':
        return this.renderSettingsTab();
      case 'audit':
        return this.renderAuditTab();
      case 'tests':
        return this.renderTestsTab();
      default:
        return '<div>ไม่พบหน้าที่ระบุ</div>';
    }
  }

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
                ส่งแจ้งเตือนตาราง (Telegram)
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
          <!-- Desktop View: ตารางชัดเจน อ่านง่าย ไม่เบียด -->
          <div class="table-wrapper desktop-only" style="border: none;">
            <table class="data-table teacher-duty-table" style="table-layout: fixed; width: 100%; min-width: 1180px;">
              <colgroup>
                <col style="width: 104px;">
                <col style="width: 226px;">
                <col style="width: 114px;">
                <col style="width: 382px;">
                <col style="width: 102px;">
                <col style="width: 196px;">
                <col style="width: 74px;">
              </colgroup>
              <thead>
                <tr>
                  <th>วันที่</th>
                  <th>รอบสอบ</th>
                  <th>เวลาปฏิบัติงาน</th>
                  <th>ห้องสอบ / อาคาร</th>
                  <th style="text-align: center; padding-right: 16px;">หน้าที่</th>
                  <th style="padding-left: 20px;">ผู้ร่วมคุมห้อง</th>
                  <th style="text-align: center;">สถานะ</th>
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
                        <div style="font-weight: 700; color: var(--text-main); font-size: 13px; white-space: nowrap;">${s.name}</div>
                        <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">รหัสรอบ ${s.id}</div>
                      </td>
                      <td style="white-space: nowrap;">
                        <div style="font-weight: 800; color: #3B1F54; font-size: 14px;">${formatThaiTimeRange(startWithPrep, endWithWrap)}</div>
                        ${(prepM > 0 || wrapM > 0) ? `<div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">เวลาสอบจริง: ${formatThaiTimeRange(s.startTime, s.endTime)}</div>` : ''}
                      </td>
                      <td style="white-space: nowrap;">
                        ${r ? `
                          <div style="display: inline-flex; align-items: center; gap: 6px; white-space: nowrap;">
                            <button type="button" class="teacher-room-pill btn-view-room-plan" data-room-id="${r.id}" title="คลิกเพื่อเปิดดูผังที่นั่งห้องนี้" style="white-space: nowrap;">
                              <span>${r.name}</span>
                              ${icon('external-link', 12)}
                            </button>
                            <span style="font-size: 12px; color: var(--text-muted); white-space: nowrap;">${r.building} (ชั้น ${r.floor})</span>
                          </div>
                        ` : `
                          <span class="teacher-room-pill is-static" style="white-space: nowrap;">${a.role === 'reserve' ? 'กองอำนวยการ' : a.roomId}</span>
                        `}
                      </td>
                      <td style="text-align: center; white-space: nowrap; padding-right: 16px;">
                        <span class="teacher-duty-role-badge ${roleClass}">${roleLabel}</span>
                      </td>
                      <td style="padding-left: 20px;">
                        <div class="teacher-co-list">${coProctorHtml}</div>
                      </td>
                      <td style="text-align: center; white-space: nowrap;">
                        <span class="badge ${a.status === 'locked' ? 'badge-locked' : 'badge-normal'}" style="font-weight: 700;">
                          ${a.status === 'locked' ? 'ยืนยันแล้ว' : 'ปกติ'}
                        </span>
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
      { id: 'proctor', label: '1. เอกสารผู้คุมสอบ', count: 4, iconName: 'clipboard' },
      { id: 'examinee', label: '2. เอกสารผู้เข้าสอบ', count: 3, iconName: 'users' },
      { id: 'room', label: '3. ป้ายห้อง & ผังที่นั่ง', count: 2, iconName: 'building' },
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
                    <div style="font-size: 11.5px; color: #6B21A8;">คำสั่งแต่งตั้ง ใบเซ็นปฏิบัติงาน ตารางส่วนตัว และสลับเวร</div>
                  </div>
                </div>
                <span class="badge" style="background: #F3E8FF; color: #3B1F54; border: 1px solid #D8B4FE; font-weight: 700; white-space: nowrap;">4 เอกสาร</span>
              </div>
              <div style="display: flex; flex-direction: column; flex: 1; justify-content: space-between;">
                ${renderDocRow({
                  title: 'คำสั่งแต่งตั้งคณะกรรมการกำกับการสอบ (ฉบับตราครุฑ)',
                  tag: 'ก่อนวันสอบ',
                  desc: 'คำสั่ง มรภ.บุรีรัมย์ ตราครุฑทางการ พร้อมตารางมอบหมายกรรมการรายห้องและรอบสอบ',
                  actionHtml: `<button class="btn btn-primary btn-sm" id="btn-hub-print-appointment-order" style="white-space: nowrap; font-weight: 700; padding: 6px 12px; border-radius: 6px;">${icon('print', 14)} พิมพ์คำสั่ง (PDF)</button>`
                })}
                ${renderDocRow({
                  title: 'ใบลงนามปฏิบัติหน้าที่ผู้คุมสอบ (Sign-off Sheet)',
                  tag: 'วันสอบ',
                  desc: 'แบบฟอร์มลงลายมือชื่อปฏิบัติหน้าที่รายห้องและรายรอบ พร้อมสรุปยอดภาระงาน',
                  actionHtml: `<button class="btn btn-secondary btn-sm" id="btn-hub-print-signoff" style="white-space: nowrap; font-weight: 600; padding: 6px 12px; border-radius: 6px;">${icon('print', 14)} พิมพ์ใบลงนาม (PDF)</button>`
                })}
                ${renderDocRow({
                  title: 'ตารางคุมสอบส่วนบุคคล (Personal Duty Sheet)',
                  tag: 'รายบุคคล',
                  desc: 'สรุปวัน เวลา ห้องสอบ และหน้าที่ที่ได้รับมอบหมายเฉพาะรายบุคคล',
                  actionHtml: `<button class="btn btn-secondary btn-sm" id="btn-hub-print-my-schedule" style="white-space: nowrap; font-weight: 600; padding: 6px 12px; border-radius: 6px;">${icon('user', 14)} พิมพ์ตารางของฉัน (PDF)</button>`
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
              <div style="display: flex; flex-direction: column; flex: 1; justify-content: space-between;">
                ${renderDocRow({
                  title: 'ใบรายชื่อลงทะเบียนรับบัตรที่นั่งสอบ (โต๊ะที่ 1–10)',
                  tag: 'จุดลงทะเบียน',
                  desc: 'ใบลงชื่อรับบัตรประจำโต๊ะหน้าอาคาร แยกตามโต๊ะและห้องสอบ อาคาร 17 (เปิดหน้าใหม่)',
                  actionHtml: `<button class="btn btn-primary btn-sm" id="btn-hub-preview-examinee-reg" style="white-space: nowrap; font-weight: 700; padding: 6px 12px; border-radius: 6px;">${icon('print', 14)} พิมพ์ใบรับบัตร (PDF)</button>`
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
                    <button class="btn btn-primary btn-sm" id="btn-hub-print-seat-slips-all" style="white-space: nowrap; font-weight: 700; padding: 6px 12px; border-radius: 6px;">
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
                <span class="badge" style="background: #DBEAFE; color: #1E40AF; border: 1px solid #93C5FD; font-weight: 700; white-space: nowrap;">2 เอกสาร</span>
              </div>
              <div style="display: flex; flex-direction: column; flex: 1;">
                ${renderDocRow({
                  title: 'ชุดป้ายติดบอร์ดหน้าห้องสอบ (Door Signs ทั้ง 10 ห้อง)',
                  tag: 'หน้าห้องสอบ',
                  desc: 'ป้ายติดประกาศหน้าห้องสอบครบทั้ง 10 ห้อง แสดงรหัสห้อง ช่วงเลขที่นั่ง รอบเวลา และข้อมูลประจำห้อง',
                  actionHtml: `<button class="btn btn-secondary btn-sm" id="btn-hub-print-door-signs" style="white-space: nowrap; font-weight: 600; padding: 6px 12px; border-radius: 6px;">${icon('print', 14)} พิมพ์ป้ายหน้าห้อง (10 ห้อง)</button>`
                })}
                ${renderDocRow({
                  title: 'ผังที่นั่งสอบมาตรฐาน (Room Seating Plan A4)',
                  tag: 'ผังคอมพิวเตอร์',
                  desc: 'ผังจัดวางแถวโต๊ะคอมพิวเตอร์ ประตูทางเข้า-ออก จุดผู้คุมสอบ และตำแหน่งเครื่องที่ปิด/รองรับผู้พิการ',
                  isLast: true,
                  actionHtml: `<button class="btn btn-secondary btn-sm" id="btn-hub-print-seating-plan" style="white-space: nowrap; font-weight: 600; padding: 6px 12px; border-radius: 6px;">${icon('layout', 14)} ดู/พิมพ์ผังห้องสอบ</button>`
                })}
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
              <div style="display: flex; flex-direction: column; flex: 1; justify-content: space-between;">
                ${renderDocRow({
                  title: 'ตารางคุมสอบรวมสมบูรณ์ (Excel .xlsx)',
                  tag: 'Excel หลายชีต',
                  desc: 'ส่งออกตารางจัดผู้คุมสอบทุกรอบ ทุกห้องสอบ พร้อมสถิติโควต้าและสรุปภาระงานรายบุคคล',
                  actionHtml: `<button class="btn btn-primary btn-sm" id="btn-hub-export-excel" style="white-space: nowrap; font-weight: 700; padding: 6px 12px; border-radius: 6px;">${icon('file-text', 14)} ดาวน์โหลด Excel</button>`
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
              <!-- หมวด 2: ข้อมูลและการสำรอง -->
              <section class="settings-section" id="section-backup" style="opacity: 0.95;">
                <div class="settings-section-header">
                  <div>
                    <h2 class="settings-section-title">
                      <span style="color: var(--brand-purple);">${icon('database', 18)}</span>
                      <span>ข้อมูลและการสำรอง</span>
                    </h2>
                    <div class="settings-section-desc">ดาวน์โหลดไฟล์สำรอง กู้คืนข้อมูลจากไฟล์ และตรวจสอบขนาดข้อมูลในเบราว์เซอร์</div>
                  </div>
                  <span class="badge badge-normal" style="font-size: 11px;">ขั้นตอนถัดไป (ขั้น ข)</span>
                </div>
                <div style="padding: 12px 0; color: var(--text-muted); font-size: 13.5px;">
                  หมวดนี้จะเปิดให้ใช้งานเต็มรูปแบบในขั้นตอนถัดไป (ดาวน์โหลด .json, ตรวจโครงสร้างและกู้คืนไฟล์สำรอง, ขนาดข้อมูลในเครื่อง, สถานะการซิงก์)
                </div>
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

    // Render physical layout diagrams matching the room's real architecture
    let desksHtml = '';

    if (room.layoutType === 'trapezoid-rows' && room.rows) {
      // 17201: หงส์พันธ์ สโลปใหญ่ 80 ที่นั่ง (6 แถว แถวละ 8-20 ที่นั่ง)
      desksHtml = `
        <div class="trapezoid-interactive-wrapper" style="display: flex; flex-direction: column; gap: 8px; align-items: center; width: 100%; margin: 12px 0;">
          ${room.rows.map((r, rIdx) => `
            <div class="interactive-row-wrapper" data-row-idx="${rIdx}" style="display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%;">
              <div style="font-size: 11.5px; color: #64748B; width: 48px; text-align: right; font-weight: 700; white-space: nowrap;">แถว ${r.rowNum}</div>
              <div class="interactive-seat-col col-seat-list" data-row-idx="${rIdx}" data-side="left" style="display: flex; gap: 4px; padding: 4px; border-radius: 6px; border: 1px dashed transparent;">
                ${r.left.map((s, sIdx) => renderInteractiveSeatNode(s, undefined, undefined, sIdx, 'left')).join('')}
              </div>
              <div style="font-size: 10.5px; color: #94A3B8; padding: 0 6px; font-weight: 600; white-space: nowrap; writing-mode: vertical-rl; letter-spacing: 2px;">ทางเดิน</div>
              <div class="interactive-seat-col col-seat-list" data-row-idx="${rIdx}" data-side="right" style="display: flex; gap: 4px; padding: 4px; border-radius: 6px; border: 1px dashed transparent;">
                ${r.right.map((s, sIdx) => renderInteractiveSeatNode(s, undefined, undefined, sIdx, 'right')).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      `;
    } else if ((room.layoutType === 'grid-rows' || room.layoutType === 'staggered-rows') && room.rows) {
      // 17205 (สุตปัญญา 40 ที่นั่ง สับหว่าง) / 17206 (วงษ์แก้ว 40 ที่นั่ง 5 แถว)
      desksHtml = `
        <div style="display: flex; flex-direction: column; gap: 10px; align-items: center; width: 100%; margin: 12px 0;">
          ${room.rows.map((r, rIdx) => `
            <div class="interactive-row-wrapper" data-row-idx="${rIdx}" style="display: flex; align-items: center; justify-content: center; gap: 12px; width: 100%;">
              <div style="font-size: 12px; color: #64748B; width: 55px; text-align: right; font-weight: 700;">แถว ${r.rowNum} <span style="display: inline-flex; vertical-align: middle;">${icon('chevron-right', 12)}</span></div>
              ${r.left ? `
                <div class="interactive-seat-col col-seat-list" data-row-idx="${rIdx}" data-side="left" style="display: flex; gap: 5px; padding: 4px; border-radius: 6px; border: 1px dashed transparent;">
                  ${r.left.map((s, sIdx) => renderInteractiveSeatNode(s, undefined, undefined, sIdx, 'left')).join('')}
                </div>
              ` : `
                <div style="display: flex; gap: 5px; visibility: hidden;" aria-hidden="true">
                  <div style="width: 50px; height: 48px;"></div>
                </div>
              `}
              <div style="font-size: 11px; color: #94A3B8; padding: 0 4px; font-weight: 600;">ทางเดิน</div>
              ${r.right ? `
                <div class="interactive-seat-col col-seat-list" data-row-idx="${rIdx}" data-side="right" style="display: flex; gap: 5px; padding: 4px; border-radius: 6px; border: 1px dashed transparent;">
                  ${r.right.map((s, sIdx) => renderInteractiveSeatNode(s, undefined, undefined, sIdx, 'right')).join('')}
                </div>
              ` : `
                <div style="display: flex; gap: 5px; visibility: hidden;" aria-hidden="true">
                  <div style="width: 50px; height: 48px;"></div>
                </div>
              `}
            </div>
          `).join('')}
        </div>
      `;
    } else if (room.blocks && room.blocks.length > 0) {
      // 17108, 17109, 17110, 17111, 17211, 17212, 17213 (บล็อกคอลัมน์มาตรฐาน)
      desksHtml = `
        <div class="interactive-blocks-container" style="display: flex; justify-content: center; gap: 24px; width: 100%; margin: 12px 0; flex-wrap: wrap;">
          ${room.blocks.map((block, bIdx) => `
            <div class="interactive-block-wrapper" data-block-idx="${bIdx}" style="display: flex; flex-direction: column; align-items: center; border: 1.5px dashed #CBD5E1; padding: 10px 14px; border-radius: 8px; background: #F8FAFC; box-shadow: 0 1px 3px rgba(0,0,0,0.02);">
              <div class="block-title" style="font-size: 11.5px; color: #475569; margin-bottom: 8px; font-weight: 700;">${block.name}</div>
              <div style="display: flex; gap: 8px;">
                ${block.columns.map((col, cIdx) => `
                  <div class="interactive-seat-col" data-block-idx="${bIdx}" data-col-idx="${cIdx}" style="display: flex; flex-direction: column; align-items: center; gap: 6px; min-width: 52px; min-height: 80px; padding: 4px; border-radius: 6px; background: rgba(241, 245, 249, 0.4); border: 1.5px dashed transparent; transition: all 0.2s;">
                    <span style="display:inline-flex; align-items:center; color: #94A3B8; line-height: 1;">${icon('chevron-down', 11)}</span>
                    <div class="col-seat-list" style="display: flex; flex-direction: column; gap: 6px; width: 100%; align-items: center;">
                      ${col.map((s, sIdx) => renderInteractiveSeatNode(s, bIdx, cIdx, sIdx)).join('')}
                    </div>
                    <button type="button" class="btn btn-sm btn-col-add-seat" data-block-idx="${bIdx}" data-col-idx="${cIdx}" title="เพิ่มที่นั่งต่อท้ายคอลัมน์นี้" style="margin-top: 6px; font-size: 10px; padding: 3px 6px; border-radius: 4px; background: #FFFFFF; border: 1px dashed #94A3B8; color: #475569; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 3px; width: 100%;">
                      
                      <span>เพิ่ม</span>
                    </button>
                  </div>
                `).join('')}
              </div>
            </div>
          `).join('')}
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
      <div class="modal-overlay" style="position: fixed; inset: 0; background: rgba(15, 23, 42, 0.75); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; z-index: 9999; padding: 16px; overflow-y: auto;">
        <div class="modal-content" style="background: #FFFFFF; border-radius: 12px; width: 100%; max-width: 1060px; height: 92vh; max-height: 92vh; display: flex; flex-direction: column; box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.35); border: 1px solid var(--border-subtle); overflow: hidden; margin: auto;">
          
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
              <button type="button" class="btn btn-secondary btn-sm" id="btn-close-room-floorplan-modal" style="padding: 5px 12px; border-radius: 6px; font-weight: 700; cursor: pointer;">
                ปิด
              </button>
            </div>
          </div>

          <!-- Modal Body (มีแค่ผังที่นั่งใหญ่ๆ สบายตา และกล่องรายละเอียดที่นั่งพร้อมปุ่มเลื่อนจัดอย่างอิสระ) -->
          <div class="modal-body" style="padding: 16px 22px; overflow-y: auto; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column;">
            
            <!-- กล่องแสดงรายละเอียดที่นั่งเมื่อคลิก หรือคำแนะนำเมื่อยังไม่คลิก -->
            <div id="seat-detail-container" style="background: #F8FAFC; border: 1px solid #CBD5E1; border-radius: 8px; padding: 10px 16px; margin-bottom: 14px; display: flex; flex-direction: column; justify-content: center; gap: 8px; flex-shrink: 0; min-height: 48px;">
              <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                <div style="font-size: 12.5px; color: #475569; display: flex; align-items: center; gap: 8px;">
                  
                  <span>คลิกซ้ายที่นั่งเพื่อดูรายละเอียด/เลื่อนตำแหน่ง หรือ <strong>ลากเมาส์ (Drag & Drop)</strong> เพื่อสลับหรือจัดย้ายตำแหน่งได้อย่างอิสระ</span>
                </div>
                <div style="display: flex; align-items: center; gap: 10px; font-size: 12px; color: #64748B;">
                  <span>ปกติ</span>
                  <span>ปิดที่นั่ง</span>
                  <span>ที่นั่งพิเศษ</span>
                </div>
              </div>
            </div>

            <!-- กล่องผังที่นั่งใหญ่ -->
            <div style="background: #FFFFFF; border: 1.5px solid var(--border-subtle); border-radius: 10px; padding: 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.03); overflow-x: auto; flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; width: 100%; box-sizing: border-box;">
              
              <!-- จอโปรเจคเตอร์ / กระดานดำหน้าห้องสอบ & ประตูทางเข้า/ออก -->
              <div style="width: 100%; max-width: 860px; margin-bottom: 8px;">
                <div style="position: relative; display: flex; justify-content: center; align-items: center; min-height: 40px; padding: 6px 12px; border-bottom: 2px solid #E2E8F0;">
                  ${isFrontBoth ? `<div class="door-badge" style="position: absolute; left: 10px; font-size: 11px; padding: 3px 8px; background: #F1F5F9; border: 1px dashed #94A3B8; border-radius: 4px; font-weight: 600;">ประตู: ประตูหน้า (ซ้าย)</div>` : ''}
                  ${isLeftSide ? `<div class="door-badge" style="position: absolute; left: 10px; font-size: 11px; padding: 3px 8px; background: #F1F5F9; border: 1px dashed #94A3B8; border-radius: 4px; font-weight: 600;">ประตู: ประตูข้าง (ฝั่งซ้าย)</div>` : ''}
                  
                  <div style="background: var(--brand-purple); color: #FFFFFF; padding: 6px 24px; border-radius: 6px; font-weight: 700; font-size: 12.5px; display: inline-flex; align-items: center; gap: 8px; box-shadow: 0 2px 4px rgba(59,31,84,0.2);">
                    <span>${icon('monitor', 14)}</span>
                    <span>จอโปรเจคเตอร์ / กระดานดำหน้าห้องสอบ (โต๊ะกรรมการกำกับการสอบ)</span>
                  </div>

                  ${isFrontBoth ? `<div class="door-badge" style="position: absolute; right: 10px; font-size: 11px; padding: 3px 8px; background: #F1F5F9; border: 1px dashed #94A3B8; border-radius: 4px; font-weight: 600;">ประตู: ประตูหน้า (ขวา)</div>` : ''}
                  ${isRightSide ? `<div class="door-badge" style="position: absolute; right: 10px; font-size: 11px; padding: 3px 8px; background: #FFFBEB; border: 1px dashed #F59E0B; color: #92400E; border-radius: 4px; font-weight: 600;">ประตู: ประตูข้าง (ฝั่งขวา)</div>` : ''}
                </div>
              </div>

              <!-- ผังโต๊ะคอมพิวเตอร์ตามสเปกจริงของห้อง -->
              <div style="width: 100%; display: flex; justify-content: center; padding: 10px 0;">
                ${desksHtml}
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
              <button type="button" class="btn btn-secondary btn-sm" id="btn-close-room-floorplan-modal-2" style="font-size: 12px;">
                ยกเลิก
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

  // --- ผูก Event Handlers ทั้งหมด ---
  attachEvents() {
    // Delegated click handler for room modals, examinees, and subtabs (100% Resilient)
    if (!this._rootDelegatedBound) {
      this._rootDelegatedBound = true;
      this.root.addEventListener('click', async (e) => {
        // 0. Universal Modal Close & Cancel (Delegated - closes any open modal cleanly, including clicking dark backdrop)
        const modalCloseBtn = e.target.closest('#btn-cancel-cap-modal, #btn-cancel-cap-modal-2, #btn-close-room-floorplan-modal, #btn-close-room-floorplan-modal-2, #btn-close-modal, #btn-cancel-modal, #btn-close-modal-ready, #btn-close-csv-preview, #btn-cancel-csv-import, [data-action="close-modal"], .btn-close-modal, .modal-close');
        const clickedBackdrop = e.target.classList && e.target.classList.contains('modal-overlay');
        if (modalCloseBtn || clickedBackdrop) {
          e.preventDefault();
          e.stopPropagation();
          this.activeModal = null;
          document.body.style.overflow = '';
          this.render();
          return;
        }

        // Close modal when clicking directly on modal-overlay backdrop
        if (e.target.classList && e.target.classList.contains('modal-overlay') && !e.target.closest('.modal-content, .modal-dialog')) {
          this.activeModal = null;
          document.body.style.overflow = '';
          this.render();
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

    const onPrintDoorSignsHub = () => {
      openPrintableDoorSignsAndSeatingPlan({
        rooms: appState.rooms,
        sessions: appState.sessions,
        settings: appState.settings
      });
    };
    const hubPrintDoorSigns = this.root.querySelector('#btn-hub-print-door-signs');
    if (hubPrintDoorSigns) hubPrintDoorSigns.addEventListener('click', onPrintDoorSignsHub);
    const hubPrintSeatingPlan = this.root.querySelector('#btn-hub-print-seating-plan');
    if (hubPrintSeatingPlan) hubPrintSeatingPlan.addEventListener('click', onPrintDoorSignsHub);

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
        menu.style.left = `${Math.min(window.innerWidth - 220, e.clientX)}px`;
        menu.style.top = `${Math.min(window.innerHeight - 260, e.clientY)}px`;
        menu.style.zIndex = '100000';
        menu.style.background = '#FFFFFF';
        menu.style.borderRadius = '8px';
        menu.style.boxShadow = '0 10px 25px -5px rgba(0,0,0,0.3), 0 0 0 1px rgba(0,0,0,0.1)';
        menu.style.padding = '6px';
        menu.style.minWidth = '210px';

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
      });
    };

    // Attach to all existing seat nodes
    this.root.querySelectorAll('.interactive-seat-node').forEach(node => {
      wireInteractiveSeatNode(node);
    });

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

    // Close floating contextmenu on outside click
    document.addEventListener('click', () => {
      const oldMenu = document.getElementById('seat-context-menu');
      if (oldMenu) oldMenu.remove();
    });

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
        this.activeModal = { type: 'telegram-notify-schedule' };
        this.render();
      });
    }

    const submitNotifyScheduleBtn = this.root.querySelector('#btn-submit-notify-schedule');
    if (submitNotifyScheduleBtn) {
      submitNotifyScheduleBtn.addEventListener('click', async () => {
        const sessionSel = this.root.querySelector('#select-notify-session');
        const sessionId = sessionSel ? sessionSel.value : 'all';
        this._notifyScheduleSessionId = sessionId;
        this._notifyScheduleSending = true;
        this.render();
        try {
          const resp = await fetch('/api/telegram/notify-schedule', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId })
          });
          const data = await resp.json();
          this._notifyScheduleResult = data;
          if (data?.ok) {
            if (!data.configured) {
              this.showToast('ยังไม่ได้ตั้งค่า Telegram Bot Token', 'warning');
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

    // Modal Close
    this.root.querySelectorAll('#btn-close-modal, #btn-cancel-modal, [data-action="close-modal"]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.activeModal = null;
        this.render();
        this.flushPendingExternalSync();
      });
    });

    // คลิกที่นั่งสอบในผังห้องสอบ (Room Detail Modal) เพื่อดูรายละเอียดผู้เข้าสอบ
    this.root.querySelectorAll('.modal-overlay .seat-cell[data-seat]').forEach(seatEl => {
      seatEl.addEventListener('click', (e) => {
        e.stopPropagation();
        const sNum = seatEl.getAttribute('data-seat');
        const deskId = seatEl.getAttribute('data-desk') || sNum;
        const rCode = seatEl.getAttribute('data-room');
        const detailBox = this.root.querySelector('#room-modal-seat-detail-box');
        if (!detailBox) return;

        // Visual selection highlight on clicked seat
        this.root.querySelectorAll('.modal-overlay .seat-cell').forEach(c => {
          c.style.outline = 'none';
          c.style.transform = 'none';
        });
        seatEl.style.outline = '3px solid #7C3AED';
        seatEl.style.transform = 'scale(1.15)';
        seatEl.style.zIndex = '10';

        const isDisabled = seatEl.classList.contains('seat-cell-disabled');
        const examinee = !isDisabled ? (appState.examinees || []).find(ex => 
          (String(ex.roomCode) === String(rCode) || String(ex.roomId) === String(rCode)) &&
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

        if (examinee) {
          detailBox.innerHTML = `
            <div style="display: flex; align-items: center; justify-content: space-between; width: 100%; flex-wrap: wrap; gap: 10px;">
              <div style="display: flex; align-items: center; gap: 12px;">
                <span style="display: inline-flex; color: var(--text-muted);">${icon('user', 24)}</span>
                <div>
                  <div style="font-size: 14px; font-weight: 800; color: #1E293B;">
                    ที่นั่งสอบ #${sNum} (โต๊ะตัวที่ ${deskId}) : <span style="color: #6D28D9;">${examinee.title || ''}${examinee.firstName} ${examinee.lastName}</span>
                    <span class="badge" style="background: #DCFCE7; color: #15803D; border: 1px solid #86EFAC; font-size: 11px; margin-left: 6px;">จัดที่นั่งแล้ว</span>
                  </div>
                  <div class="seat-detail-meta-list" style="font-size: 12px; color: #475569; margin-top: 4px; display: flex; align-items: center; gap: 4px 10px; flex-wrap: wrap;">
                    <span>เลขประจำตัวผู้เข้าสอบ: <strong style="color: #1E293B;">${examinee.id}</strong></span>
                    <span>เลขประจำตัว ปชช: <strong>${maskCitizenId(examinee.citizenId)}</strong></span>
                    ${(examinee.faculty || examinee.major) ? `<span>${examinee.faculty || ''} ${examinee.major ? `(${examinee.major})` : ''}</span>` : ''}
                    ${examinee.specialNeeds ? `<span class="badge" style="background: #FEF3C7; color: #B45309; border: 1px solid #FCD34D;">${icon('star', 12)} ${examinee.specialNeeds}</span>` : ''}
                  </div>
                </div>
              </div>
              <div style="font-size: 11.5px; color: #64748B;">
                ห้อง ${rCode} • CBT Client พร้อมใช้งาน
              </div>
            </div>
          `;
          detailBox.style.background = '#FAF5FF';
          detailBox.style.borderColor = '#C084FC';
        } else if (isDisabled) {
          detailBox.innerHTML = `
            <div style="display: flex; align-items: center; gap: 10px;">
              <span style="display: inline-flex; color: var(--danger-500);">${icon('ban', 20)}</span>
              <div>
                <strong style="color: #DC2626;">โต๊ะตัวที่ ${deskId} (ปิดการใช้งาน / ชำรุด)</strong>
                <div style="font-size: 11.5px; color: #64748B;">ที่นั่งนี้ไม่เปิดให้จัดผู้เข้าสอบ</div>
              </div>
            </div>
          `;
          detailBox.style.background = '#FEF2F2';
          detailBox.style.borderColor = '#FCA5A5';
        } else {
          detailBox.innerHTML = `
            <div style="display: flex; align-items: center; gap: 10px;">
              <span style="display: inline-flex; color: var(--primary-600);">${icon('monitor', 20)}</span>
              <div>
                <strong style="color: #1E293B;">ที่นั่งสอบ #${sNum} (โต๊ะตัวที่ ${deskId})</strong>
                <span class="badge" style="background: #F1F5F9; color: #475569; font-size: 11px; margin-left: 6px;">ที่นั่งว่าง (ยังไม่มีผู้เข้าสอบจัดนั่ง)</span>
                <div style="font-size: 11.5px; color: #64748B;">สถานะเครื่องคอมพิวเตอร์ CBT ปกติ พร้อมใช้งาน</div>
              </div>
            </div>
          `;
          detailBox.style.background = '#F8FAFC';
          detailBox.style.borderColor = '#CBD5E1';
        }
      });
    });

    // Modal: Live search filter inside edit-slot proctor picker
    const slotProctorSearchInput = this.root.querySelector('#modal-slot-proctor-search');
    if (slotProctorSearchInput) {
      slotProctorSearchInput.addEventListener('input', (e) => {
        const q = String(e.target.value || '').trim().toLowerCase();
        const rows = this.root.querySelectorAll('.slot-candidate-row');
        let visibleCount = 0;
        rows.forEach(row => {
          const hay = row.getAttribute('data-search') || '';
          const match = !q || hay.includes(q);
          row.style.display = match ? 'flex' : 'none';
          if (match) visibleCount++;
        });
        const emptyBox = this.root.querySelector('#slot-candidates-empty');
        if (emptyBox) {
          emptyBox.style.display = visibleCount === 0 ? 'block' : 'none';
        }
      });
    }

    // Modal: Confirm Assign candidate (รองรับการสลับตัว swap)
    this.root.querySelectorAll('[data-action="confirm-assign"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pId = btn.getAttribute('data-proctor-id');
        const doSwap = btn.getAttribute('data-swap') === 'true';
        const data = this.activeModal.data;
        appState.assignProctorManually({
          sessionId: data.sessionId,
          allocationId: data.allocationId,
          roomId: data.roomId,
          proctorId: pId,
          role: data.role,
          orderIndex: data.orderIndex || null,
          reason: doSwap ? 'สลับตัวผู้คุมระหว่างห้อง' : 'เลือกด้วยตนเองจากรายการ',
          doSwap
        });
        this.activeModal = null;
        this.render();
      });
    });

    // Modal: Auto-Pick Proctor for Slot (สุ่มเลือกผู้คุมที่ผ่านเกณฑ์ทันที)
    const autoPickBtn = this.root.querySelector('#btn-auto-pick-slot');
    if (autoPickBtn && this.activeModal?.type === 'edit-slot') {
      autoPickBtn.addEventListener('click', () => {
        const { sessionId, allocationId, roomId, role, currentAssign, orderIndex } = this.activeModal.data;
        const res = appState.autoPickProctorForSlot(sessionId, allocationId, roomId, role, currentAssign?.id, orderIndex || null);
        if (res.success) {
          this.activeModal = null;
          this.render();
          this.showOfficialAlert(`สุ่มเลือก "${res.proctor.firstName} ${res.proctor.lastName}" (${res.proctor.academicTitle || ''}) เข้าคุมตำแหน่งนี้เรียบร้อยแล้ว!\nเหตุผล: ${res.reason || 'ผ่านเกณฑ์ Hard Rules H1-H8 สมบูรณ์'}`);
        } else {
          this.showOfficialAlert(res.message || 'ไม่สามารถสุ่มเลือกได้');
        }
      });
    }

    // เพิ่มผู้คุมสำรองประจำรอบ
    this.root.querySelectorAll('[data-action="add-reserve"]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!appState.isAdmin()) return;
        const sId = btn.getAttribute('data-session-id');
        const nextOrder = parseInt(btn.getAttribute('data-order-index'), 10) || (appState.assignments.filter(a => a.sessionId === sId && a.role === 'reserve').length + 1);
        this.activeModal = {
          type: 'edit-slot',
          data: {
            sessionId: sId,
            allocationId: `RESERVE_${sId}`,
            roomId: null,
            role: 'reserve',
            orderIndex: nextOrder,
            currentAssign: null
          }
        };
        this.render();
      });
    });

    // Quick Add Session (จากหน้าจัดตาราง หรือ หน้าแดชบอร์ด)
    const openAddSessionModal = () => {
      this.activeModal = {
        type: 'modal-master-sessions',
        data: {}
      };
      this.render();
    };
    const addQuickBtn = this.root.querySelector('#btn-add-session-quick');
    if (addQuickBtn) addQuickBtn.addEventListener('click', openAddSessionModal);
    const addDashBtn = this.root.querySelector('#btn-add-session-dash');
    if (addDashBtn) addDashBtn.addEventListener('click', openAddSessionModal);

    // ล้างตารางที่จัดไว้ทั้งหมด (Clear Schedule)
    const clearSchedBtn = this.root.querySelector('#btn-clear-schedule');
    if (clearSchedBtn) {
      clearSchedBtn.addEventListener('click', async () => {
        if (await this.showOfficialConfirm('คุณต้องการล้างตารางการจัดสอบทั้งหมดหรือไม่?\n\n(ระบบจะล้างคำขอสลับตัวที่ค้างอยู่ของตารางชุดเดิมออกด้วย เพื่อเริ่มจัดใหม่ได้อย่างสะอาด)')) {
          appState.clearSchedule(true);
          this.clearOnlineSwapHistoryOnServer();
          this.render();
        }
      });
    }

    const clearSwapHistoryBtn = this.root.querySelector('#btn-clear-swap-history');
    if (clearSwapHistoryBtn) {
      clearSwapHistoryBtn.addEventListener('click', async () => {
        if (!await this.showOfficialConfirm('ต้องการล้างประวัติคำขอสลับตัวออนไลน์ทั้งหมดใช่หรือไม่?\n(ไม่กระทบตารางคุมสอบที่จัดไว้แล้ว)')) return;
        await this.clearOnlineSwapHistoryOnServer();
        this.showToast('ล้างประวัติคำขอสลับตัวออนไลน์เรียบร้อยแล้ว', 'success');
        this.render();
      });
    }

    // ล้างผู้คุมเฉพาะในรอบที่ระบุ
    this.root.querySelectorAll('[data-action="clear-session-assigns"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const sId = btn.getAttribute('data-session-id');
        const sess = appState.sessions.find(s => s.id === sId);
        const name = sess ? sess.name : sId;
        if (await this.showOfficialConfirm(`คุณต้องการล้างผู้คุมทั้งหมดเฉพาะในรอบ "${name}" ใช่หรือไม่?`)) {
          appState.clearSessionAssignments(sId);
          this.render();
        }
      });
    });

    // ยกเลิก/ลบรอบการสอบออกจากระบบ
    this.root.querySelectorAll('[data-action="cancel-session"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const sId = btn.getAttribute('data-session-id');
        const sess = appState.sessions.find(s => s.id === sId);
        const name = sess ? `${sess.name} (${sId})` : sId;
        if (await this.showOfficialConfirm(`คุณต้องการยกเลิกและลบรอบการสอบ "${name}" ออกจากระบบใช่หรือไม่?\n\n(ข้อมูลการจัดผู้คุมและห้องสอบในรอบนี้จะถูกลบออกทั้งหมด)`)) {
          appState.deleteSession(sId);
          this.render();
        }
      });
    });

    // Modal: Toggle Lock
    this.root.querySelectorAll('[data-action="toggle-lock"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const aId = btn.getAttribute('data-assign-id');
        appState.toggleLockAssignment(aId);
        this.activeModal = null;
        this.render();
      });
    });

    // Modal: Remove Assignment
    this.root.querySelectorAll('[data-action="remove-assign"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const aId = btn.getAttribute('data-assign-id');
        appState.removeAssignment(aId);
        this.activeModal = null;
        this.render();
      });
    });

    // Sudden leave selects
    const leaveSessionSelect = this.root.querySelector('#select-leave-session');
    const leaveProctorSelect = this.root.querySelector('#select-leave-proctor');
    if (leaveSessionSelect && leaveProctorSelect) {
      leaveSessionSelect.addEventListener('change', () => this.updateSuddenLeaveCandidates());
      leaveProctorSelect.addEventListener('change', () => this.updateSuddenLeaveCandidates());
    }

    // Modal Cancel Button (ซิงก์ค้างจากการแก้ไขจากแท็บอื่นเมื่อปิดโมดอล)
    const cancelModalBtn = this.root.querySelector('#btn-cancel-modal');
    if (cancelModalBtn) {
      cancelModalBtn.addEventListener('click', () => {
        this.activeModal = null;
        this.render();
        this.flushPendingExternalSync();
      });
    }

    // Master Data: Add Button
    const addMasterBtn = this.root.querySelector('#btn-add-master-item');
    if (addMasterBtn) {
      addMasterBtn.addEventListener('click', () => {
        const itemType = (this.masterDataSubTab === 'proctors' && this.proctorFilterType === 'unavail') ? 'unavail' : this.masterDataSubTab;
        this.activeModal = {
          type: 'modal-master-' + itemType,
          data: null
        };
        this.render();
      });
    }

    // Master Data: Edit Buttons
    this.root.querySelectorAll('[data-action="edit-master"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const type = btn.getAttribute('data-type');
        const id = btn.getAttribute('data-id');
        let item = null;
        if (type === 'master-staff') {
          item = (appState.masterStaff || []).find(p => String(p.id) === String(id))
            || (appState.proctors || []).find(p => String(p.id) === String(id));
          this.staffModalCustomSubUnit = false;
        } else if (type === 'proctors') {
          item = appState.proctors.find(p => String(p.id) === String(id));
        } else if (type === 'rooms') item = appState.rooms.find(r => r.id === id);
        else if (type === 'sessions') item = appState.sessions.find(s => s.id === id);
        else if (type === 'unavail') item = appState.unavailabilities.find(u => u.id === id);
        else if (type === 'examinees') item = (appState.examinees || []).find(e => String(e.id) === String(id));

        if (item) {
          this.activeModal = {
            type: 'modal-' + type,
            data: JSON.parse(JSON.stringify(item))
          };
          if (type !== 'master-staff') {
            this.activeModal.type = 'modal-master-' + type;
          }
          this.render();
        }
      });
    });

    // Master Data: Delete Buttons
    this.root.querySelectorAll('[data-action="delete-master"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const type = btn.getAttribute('data-type');
        const id = btn.getAttribute('data-id');
        let name = id;
        if (type === 'master-staff') {
          const p = (appState.masterStaff || []).find(x => String(x.id) === String(id))
            || (appState.proctors || []).find(x => String(x.id) === String(id));
          if (p) name = `${p.academicTitle ? p.academicTitle + ' ' : ''}${p.firstName} ${p.lastName} (${id})`.trim();
        } else if (type === 'proctors') {
          const p = appState.proctors.find(x => x.id === id);
          if (p) name = `${p.firstName} ${p.lastName} (${id})`;
        } else if (type === 'rooms') {
          const r = appState.rooms.find(x => x.id === id);
          if (r) name = `${r.name} (${id})`;
        } else if (type === 'sessions') {
          const s = appState.sessions.find(x => x.id === id);
          if (s) name = `${s.name} (${id})`;
        } else if (type === 'unavail') {
          const u = (appState.unavailabilities || []).find(x => x.id === id);
          const p = u ? appState.proctors.find(x => x.id === u.proctorId) : null;
          name = p ? `ช่วงเวลาไม่ว่างของ ${p.firstName} ${p.lastName}` : `ช่วงเวลาไม่ว่าง (${id})`;
        } else if (type === 'examinees') {
          const ex = (appState.examinees || []).find(x => String(x.id) === String(id));
          name = ex ? `ผู้เข้าสอบ ${ex.firstName} ${ex.lastName} (${id})` : `ผู้เข้าสอบ (${id})`;
        }

        if (await this.showOfficialConfirm(`คุณต้องการลบข้อมูล "${name}" ใช่หรือไม่?`)) {
          if (type === 'master-staff') appState.deleteMasterStaff(id);
          else if (type === 'proctors') appState.deleteProctor(id);
          else if (type === 'rooms') appState.deleteRoom(id);
          else if (type === 'sessions') appState.deleteSession(id);
          else if (type === 'unavail') appState.deleteUnavailability(id);
          else if (type === 'examinees') appState.deleteExaminee(id);
          this.showToast(`ลบข้อมูล "${name}" เรียบร้อยแล้ว`, 'info');
          this.render();
        }
      });
    });

    // Master Staff Directory Modal: Handlers
    const masterStaffForm = this.root.querySelector('#form-master-staff');
    if (masterStaffForm) {
      // Toggle พิมพ์ระบุเองสำหรับหน่วยงานย่อย
      const toggleSubUnitBtn = this.root.querySelector('#btn-toggle-custom-subunit');
      if (toggleSubUnitBtn) {
        toggleSubUnitBtn.addEventListener('click', () => {
          const fd = new FormData(masterStaffForm);
          const fullNameVal = (fd.get('fullName') || '').trim();
          const parsed = this.parseFullNameString(fullNameVal);
          this.activeModal.data = {
            ...(this.activeModal.data || {}),
            id: (fd.get('id') || '').trim(),
            nationalId: (fd.get('nationalId') || '').trim(),
            academicTitle: parsed.academicTitle,
            firstName: parsed.firstName,
            lastName: parsed.lastName,
            position: (fd.get('position') || '').trim(),
            unit: (fd.get('unit') || '').trim(),
            subUnit: (fd.get('subUnit') || '').trim(),
            phone: (fd.get('phone') || '').trim(),
            email: (fd.get('email') || '').trim(),
            systemRole: fd.get('systemRole') || 'proctor',
            proctorType: fd.get('proctorType') || 'staff',
            isActive: Boolean(this.root.querySelector('#chk-staff-modal-active')?.checked)
          };
          this.staffModalCustomSubUnit = !this.staffModalCustomSubUnit;
          this.render();
        });
      }

      // Live Toggle Switch styling for สถานะความพร้อมปฏิบัติหน้าที่
      const activeSwitch = this.root.querySelector('#chk-staff-modal-active');
      if (activeSwitch) {
        activeSwitch.addEventListener('change', (e) => {
          const on = e.target.checked;
          const track = this.root.querySelector('#staff-active-switch-track');
          const knob = this.root.querySelector('#staff-active-switch-knob');
          const label = this.root.querySelector('#staff-active-switch-label');
          if (track) track.style.background = on ? 'var(--brand-purple, #3B1F54)' : '#CBD5E1';
          if (knob) knob.style.left = on ? '23px' : '3px';
          if (label) {
            label.textContent = on ? 'เปิดใช้งาน (พร้อมคุมสอบ)' : 'ปิดใช้งาน';
            label.style.color = on ? 'var(--brand-purple, #3B1F54)' : '#64748B';
          }
        });
      }

      // Link: กำหนดสิทธิ์รายด้าน -> open Admin Roles modal
      const modalAdminLink = this.root.querySelector('#btn-staff-modal-admin-roles');
      if (modalAdminLink) {
        modalAdminLink.addEventListener('click', () => {
          this.activeModal = { type: 'modal-admin-roles' };
          this.render();
        });
      }

      // Submit Form
      masterStaffForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(masterStaffForm);
        const phone = (fd.get('phone') || '').trim();
        const phoneErr = this.root.querySelector('#staff-phone-validation-error');
        const phoneInput = this.root.querySelector('#input-modal-staff-phone');
        if (phone) {
          const digits = phone.replace(/[-\s]/g, '');
          if (!/^[0-9]{9,10}$/.test(digits)) {
            if (phoneErr) phoneErr.style.display = 'block';
            if (phoneInput) {
              phoneInput.focus();
              phoneInput.style.borderColor = '#dc2626';
            }
            return;
          }
        }
        if (phoneErr) phoneErr.style.display = 'none';
        if (phoneInput) phoneInput.style.borderColor = '';

        const unitVal = (fd.get('unit') || '').trim();
        const subUnitVal = (fd.get('subUnit') || '').trim();
        if (unitVal && appState.addOrgUnit) appState.addOrgUnit('main', unitVal);
        if (subUnitVal && appState.addOrgUnit) appState.addOrgUnit('sub', subUnitVal);

        const parsed = this.parseFullNameString((fd.get('fullName') || '').trim());
        const proctorType = fd.get('proctorType') || 'staff';
        const level = proctorType === 'faculty' ? 'chief' : 'assistant';
        const positionVal = (fd.get('position') || '').trim() || (proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่');
        const isActiveVal = Boolean(this.root.querySelector('#chk-staff-modal-active')?.checked);

        appState.saveMasterStaff({
          originalId: (fd.get('originalId') || '').trim(),
          id: (fd.get('id') || '').trim(),
          nationalId: (fd.get('nationalId') || '').trim(),
          academicTitle: parsed.academicTitle,
          firstName: parsed.firstName,
          lastName: parsed.lastName,
          position: positionVal,
          proctorType,
          level,
          unit: unitVal,
          department: unitVal,
          subUnit: subUnitVal,
          phone,
          email: (fd.get('email') || '').trim(),
          systemRole: fd.get('systemRole') || 'proctor',
          isActive: isActiveVal
        });

        this.staffModalCustomSubUnit = false;
        this.activeModal = null;
        this.showToast('บันทึกข้อมูลบุคลากรเรียบร้อยแล้ว', 'success');
        this.render();
      });
    }

    // Master Data: Submit Proctor Form
    const proctorForm = this.root.querySelector('#form-master-proctor');
    if (proctorForm) {
      proctorForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(proctorForm);
        const isQuotaOnly = fd.get('quotaOnly') === '1';
        const existingId = fd.get('id');
        const existingP = existingId ? appState.proctors.find(p => String(p.id) === String(existingId)) : null;

        // 1. Phone validation (9-10 digits) if provided in full-edit mode
        const phone = isQuotaOnly ? (existingP?.phone || '') : (fd.get('phone') || '').trim();
        if (!isQuotaOnly) {
          const phoneErr = this.root.querySelector('#phone-validation-error');
          const phoneInput = this.root.querySelector('#input-modal-proctor-phone');
          if (phone) {
            const digits = phone.replace(/[-\s]/g, '');
            if (!/^[0-9]{9,10}$/.test(digits)) {
              if (phoneErr) phoneErr.style.display = 'block';
              if (phoneInput) {
                phoneInput.focus();
                phoneInput.style.borderColor = '#dc2626';
              }
              return;
            }
          }
          if (phoneErr) phoneErr.style.display = 'none';
          if (phoneInput) phoneInput.style.borderColor = '';
        }

        // 2. Deactivation check: if changing active -> inactive, warn if active assignments exist
        const isActivating = fd.get('isActive') === '1';
        if (existingId && !isActivating) {
          if (existingP && existingP.isActive !== false) {
            const shiftCount = appState.getProctorActiveAssignmentsCount(existingId);
            if (shiftCount > 0) {
              const ok = await this.showOfficialConfirm(`บุคลากรท่านนี้มีตารางปฏิบัติหน้าที่อยู่จำนวน ${shiftCount} กะ\n\nการปิดใช้งานจะไม่ลบกะที่มีอยู่แล้ว แต่จะไม่ถูกจัดเข้าตารางใหม่\n\nต้องการปิดใช้งานใช่หรือไม่?`);
              if (!ok) return;
            }
          }
        }

        const selectedDates = fd.getAll('availableDates');
        if (isQuotaOnly) {
          appState.saveProctor({
            id: existingId || undefined,
            pool: fd.get('pool') || existingP?.pool || 'core',
            level: fd.get('level') || existingP?.level || 'assistant',
            dailyQuota: Number(fd.get('dailyQuota')) || 2,
            projectQuota: Number(fd.get('projectQuota')) ?? 6,
            maxHours: Number(fd.get('maxHours')) || 18,
            availableDates: selectedDates,
            sessionPattern: fd.get('sessionPattern') !== null ? fd.get('sessionPattern') : '',
            isActive: isActivating
          });
          this.activeModal = null;
          this.showToast('บันทึกกลุ่มและโควต้าผู้คุมสอบเรียบร้อยแล้ว', 'success');
          this.render();
          return;
        }

        const unitVal = (fd.get('unit') || fd.get('department') || '').trim();
        const subUnitVal = (fd.get('subUnit') || '').trim();

        // Seed custom unit/subunit if newly entered
        if (unitVal && appState.addOrgUnit) appState.addOrgUnit('main', unitVal);
        if (subUnitVal && appState.addOrgUnit) appState.addOrgUnit('sub', subUnitVal);

        appState.saveProctor({
          id: existingId || undefined,
          academicTitle: fd.get('academicTitle'),
          firstName: fd.get('firstName'),
          lastName: fd.get('lastName'),
          position: (fd.get('position') || '').trim() || (fd.get('proctorType') === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่'),
          proctorType: fd.get('proctorType'),
          level: fd.get('level'),
          department: unitVal,
          unit: unitVal,
          subUnit: subUnitVal,
          email: fd.get('email'),
          phone: phone,
          systemRole: fd.get('systemRole') || 'proctor',
          dailyQuota: Number(fd.get('dailyQuota')) || 2,
          projectQuota: Number(fd.get('projectQuota')) ?? 6,
          maxHours: Number(fd.get('maxHours')) || 18,
          availableDates: selectedDates,
          sessionPattern: fd.get('sessionPattern') !== null ? fd.get('sessionPattern') : '',
          isActive: isActivating
        });

        this.activeModal = null;
        this.showToast('บันทึกข้อมูลบุคลากรเรียบร้อยแล้ว', 'success');
        this.render();
      });
    }


    // --- 10. Staff Directory Interactive Handlers ---
    // (A) Search with debounce (150ms)
    const staffSearchInput = this.root.querySelector('#input-search-staff');
    if (staffSearchInput) {
      staffSearchInput.addEventListener('input', (e) => {
        clearTimeout(this._staffSearchTimeout);
        const query = e.target.value;
        this._staffSearchTimeout = setTimeout(() => {
          this.staffSearchQuery = query;
          this.staffPage = 1;
          this.render();
          const nextInput = this.root.querySelector('#input-search-staff');
          if (nextInput) {
            nextInput.focus();
            const len = nextInput.value.length;
            nextInput.setSelectionRange(len, len);
          }
        }, 150);
      });
    }

    // (B) Summary Cards click to filter
    this.root.querySelectorAll('[data-staff-summary]').forEach(card => {
      card.addEventListener('click', () => {
        const type = card.getAttribute('data-staff-summary');
        this.staffSummaryFilter = type;
        this.staffPage = 1;
        this.render();
      });
    });

    // (C) Status filter dropdown
    const filterStaffUnitSelect = this.root.querySelector('#filter-staff-unit');
    if (filterStaffUnitSelect) {
      filterStaffUnitSelect.addEventListener('change', (e) => {
        this.staffFilterUnit = e.target.value;
        this.staffFilterSubUnit = '';
        this.staffPage = 1;
        this.render();
      });
    }

    const filterStaffSubUnitSelect = this.root.querySelector('#filter-staff-subunit');
    if (filterStaffSubUnitSelect) {
      filterStaffSubUnitSelect.addEventListener('change', (e) => {
        this.staffFilterSubUnit = e.target.value;
        this.staffPage = 1;
        this.render();
      });
    }

    const staffStatusSelect = this.root.querySelector('#select-filter-status');
    if (staffStatusSelect) {
      staffStatusSelect.addEventListener('change', (e) => {
        this.staffFilterStatus = e.target.value;
        this.staffSummaryFilter = 'all';
        this.staffPage = 1;
        this.render();
      });
    }

    // (D) Proctor type segmented chips
    this.root.querySelectorAll('.proctor-type-chip[data-proctor-type]').forEach(chip => {
      chip.addEventListener('click', () => {
        this.proctorFilterType = chip.getAttribute('data-proctor-type');
        this.staffPage = 1;
        this.render();
      });
    });

    // (E) Level & Quota filters
    const staffLevelSelect = this.root.querySelector('#select-filter-level');
    if (staffLevelSelect) {
      staffLevelSelect.addEventListener('change', (e) => {
        this.proctorFilterLevel = e.target.value;
        this.staffPage = 1;
        this.render();
      });
    }
    const staffQuotaSelect = this.root.querySelector('#select-filter-quota');
    if (staffQuotaSelect) {
      staffQuotaSelect.addEventListener('change', (e) => {
        this.proctorFilterQuota = e.target.value;
        this.staffPage = 1;
        this.render();
      });
    }

    // (F) Clear filters button
    const clearStaffFiltersBtn = this.root.querySelector('#btn-clear-staff-filters, #btn-clear-staff-filters-empty');
    if (clearStaffFiltersBtn) {
      clearStaffFiltersBtn.addEventListener('click', () => {
        this.staffSearchQuery = '';
        this.staffFilterUnit = '';
        this.staffFilterSubUnit = '';
        this.staffFilterStatus = 'all';
        this.staffSummaryFilter = 'all';
        this.proctorFilterType = 'all';
        this.proctorFilterLevel = 'all';
        this.proctorFilterQuota = 'all';
        this.staffPage = 1;
        this.render();
      });
    }

    // (G) Toggle active status pill
    this.root.querySelectorAll('[data-action="toggle-proctor-active"]').forEach(pill => {
      pill.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const id = pill.getAttribute('data-id');
        const m = (appState.masterStaff || []).find(x => String(x.id) === String(id));
        const p = (appState.proctors || []).find(x => String(x.id) === String(id));
        const target = m || p;
        if (!target) return;

        const willDeactivate = (target.isActive !== false);
        if (willDeactivate) {
          const shiftCount = appState.getProctorActiveAssignmentsCount(id);
          if (shiftCount > 0) {
            const ok = await this.showOfficialConfirm(`บุคลากรท่านนี้มีตารางปฏิบัติหน้าที่อยู่จำนวน ${shiftCount} กะ\n\nการปิดใช้งานจะไม่ลบกะที่มีอยู่แล้ว แต่จะไม่ถูกจัดเข้าตารางใหม่\n\nต้องการปิดใช้งานใช่หรือไม่?`);
            if (!ok) return;
          }
          target.isActive = false;
          this.showToast(`ปิดใช้งาน ${target.firstName} ${target.lastName} แล้ว (ไม่ลบกะเดิม)`, 'info');
        } else {
          target.isActive = true;
          this.showToast(`เปิดใช้งาน ${target.firstName} ${target.lastName} แล้ว`, 'success');
        }

        if (m) {
          appState.saveMasterStaff(m);
        } else if (p) {
          appState.saveProctor(p);
        }
        this.render();
      });
    });

    // (H) Pagination controls
    const staffPageSizeSelect = this.root.querySelector('#select-staff-page-size');
    if (staffPageSizeSelect) {
      staffPageSizeSelect.addEventListener('change', (e) => {
        this.staffPageSize = Number(e.target.value) || 20;
        this.staffPage = 1;
        this.render();
      });
    }
    this.root.querySelectorAll('[data-staff-page]').forEach(pageBtn => {
      pageBtn.addEventListener('click', () => {
        const val = pageBtn.getAttribute('data-staff-page');
        const allCount = ((appState.masterStaff && appState.masterStaff.length > 0) ? appState.masterStaff : (appState.proctors || [])).length;
        const totalP = Math.ceil(allCount / (this.staffPageSize || 20)) || 1;
        if (val === 'prev') {
          if (this.staffPage > 1) this.staffPage--;
        } else if (val === 'next') {
          if (this.staffPage < totalP) this.staffPage++;
        } else {
          this.staffPage = Number(val) || 1;
        }
        this.render();
      });
    });

    // (I) Top Special Buttons (Excel, Admin, BRU SSO, Add Gold)
    const addGoldBtn = this.root.querySelector('#btn-add-proctor-gold');
    if (addGoldBtn) {
      addGoldBtn.addEventListener('click', () => {
        this.staffModalCustomSubUnit = false;
        this.activeModal = { type: 'modal-master-staff', data: null };
        this.render();
      });
    }
    const exportStaffExcelBtn = this.root.querySelector('#btn-export-staff-excel');
    if (exportStaffExcelBtn) {
      exportStaffExcelBtn.addEventListener('click', () => {
        this.exportStaffToExcel();
        this.showToast('ส่งออกข้อมูลบุคลากรเป็นไฟล์ Excel เรียบร้อยแล้ว', 'success');
      });
    }
    const manageAdminBtn = this.root.querySelector('#btn-manage-admin-roles');
    if (manageAdminBtn) {
      manageAdminBtn.addEventListener('click', () => {
        if (!appState.canManageAdminRoles()) {
          this.showToast('เฉพาะ Head Admin เท่านั้นที่สามารถกำหนดสิทธิ์ Admin ได้', 'error');
          return;
        }
        this.activeModal = { type: 'modal-admin-roles' };
        this.render();
      });
    }
    const syncSsoBtn = this.root.querySelector('#btn-sync-bru-sso');
    if (syncSsoBtn) {
      syncSsoBtn.addEventListener('click', () => {
        this.activeModal = { type: 'modal-sync-sso' };
        this.render();
      });
    }

    // (J) Interactive Combobox (.bru-combobox)
    this.root.querySelectorAll('.bru-combobox').forEach(combo => {
      const comboId = combo.getAttribute('data-combobox-id');
      const allowCustom = combo.getAttribute('data-allow-custom') === 'true';
      const textInput = combo.querySelector('.bru-combobox-input');
      const hiddenInput = combo.querySelector(`#${comboId}`);
      const toggleBtn = combo.querySelector('.bru-combobox-toggle');
      const dropdown = combo.querySelector('.bru-combobox-dropdown');
      const addNewEl = combo.querySelector('.bru-combobox-add-new');
      const customTextSpan = combo.querySelector('.bru-combobox-custom-text');

      const openDropdown = () => {
        this.root.querySelectorAll('.bru-combobox-dropdown.show').forEach(d => {
          if (d !== dropdown) d.classList.remove('show');
        });
        if (dropdown) dropdown.classList.add('show');
      };

      const closeDropdown = () => {
        if (dropdown) dropdown.classList.remove('show');
      };

      if (textInput) {
        textInput.addEventListener('focus', openDropdown);
        textInput.addEventListener('click', openDropdown);
        textInput.addEventListener('input', (e) => {
          openDropdown();
          const filter = e.target.value.toLowerCase().trim();
          let matchCount = 0;
          let exactMatch = false;

          dropdown.querySelectorAll('.bru-combobox-item').forEach(item => {
            const val = (item.getAttribute('data-value') || '').toLowerCase();
            const text = (item.textContent || '').toLowerCase();
            if (!filter || val.includes(filter) || text.includes(filter)) {
              item.style.display = 'flex';
              matchCount++;
              if (val === filter || text === filter) exactMatch = true;
            } else {
              item.style.display = 'none';
            }
          });

          if (allowCustom && addNewEl) {
            if (filter && !exactMatch) {
              addNewEl.style.display = 'flex';
              if (customTextSpan) customTextSpan.textContent = e.target.value.trim();
            } else {
              addNewEl.style.display = 'none';
            }
          }
        });
      }

      if (toggleBtn) {
        toggleBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (dropdown && dropdown.classList.contains('show')) {
            closeDropdown();
          } else {
            openDropdown();
            if (textInput) textInput.focus();
          }
        });
      }

      // Option item click
      if (dropdown) {
        dropdown.addEventListener('click', (e) => {
          const item = e.target.closest('.bru-combobox-item');
          if (item) {
            e.stopPropagation();
            const val = item.getAttribute('data-value') || '';
            const label = item.querySelector('span') ? item.querySelector('span').textContent.trim() : val;
            if (hiddenInput) hiddenInput.value = val;
            if (textInput) textInput.value = label;
            closeDropdown();

            // Trigger change event for filters
            if (comboId === 'filter-staff-unit') {
              this.staffFilterUnit = val;
              this.staffFilterSubUnit = '';
              this.staffPage = 1;
              this.render();
            } else if (comboId === 'filter-staff-subunit') {
              this.staffFilterSubUnit = val;
              this.staffPage = 1;
              this.render();
            }
            return;
          }

          const addNew = e.target.closest('.bru-combobox-add-new');
          if (addNew && textInput) {
            e.stopPropagation();
            const customVal = textInput.value.trim();
            if (customVal) {
              if (hiddenInput) hiddenInput.value = customVal;
              closeDropdown();
              if (comboId === 'filter-staff-unit') {
                if (appState.addOrgUnit) appState.addOrgUnit('main', customVal);
                this.staffFilterUnit = customVal;
                this.staffFilterSubUnit = '';
                this.staffPage = 1;
                this.render();
              } else if (comboId === 'filter-staff-subunit') {
                if (appState.addOrgUnit) appState.addOrgUnit('sub', customVal);
                this.staffFilterSubUnit = customVal;
                this.staffPage = 1;
                this.render();
              }
            }
          }
        });
      }
    });

    // Close combobox when clicking outside
    if (!this._comboboxDocClickBound) {
      this._comboboxDocClickBound = true;
      document.addEventListener('click', (e) => {
        if (!e.target.closest('.bru-combobox')) {
          document.querySelectorAll('.bru-combobox-dropdown.show').forEach(d => d.classList.remove('show'));
        }
      });
    }

    // (K) Admin Roles Modal handlers
    const adminSearchInput = this.root.querySelector('#input-search-admin-modal');
    if (adminSearchInput) {
      adminSearchInput.addEventListener('input', (e) => {
        const q = e.target.value.toLowerCase().trim();
        this.root.querySelectorAll('.admin-role-row').forEach(row => {
          const text = row.textContent.toLowerCase();
          row.style.display = text.includes(q) ? 'flex' : 'none';
        });
      });
    }

    this.root.querySelectorAll('[data-action="toggle-admin-role-modal"]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!appState.canManageAdminRoles()) {
          this.showToast('เฉพาะ Head Admin เท่านั้นที่ปรับสิทธิ์ผู้ดูแลได้', 'error');
          return;
        }
        const id = btn.getAttribute('data-id');
        if (appState.isHeadAdminId(id)) {
          this.showToast('ไม่สามารถลดสิทธิ์บัญชี Head Admin หลักได้', 'error');
          return;
        }
        const isAdmin = btn.getAttribute('data-is-admin') === 'true';
        const masterTarget = (appState.masterStaff || []).find(x => String(x.id) === String(id));
        const proctorTarget = (appState.proctors || []).find(x => String(x.id) === String(id));
        const target = masterTarget || proctorTarget;
        if (!target) return;

        const nextRole = isAdmin ? 'proctor' : 'admin';
        if (masterTarget) {
          appState.saveMasterStaff({ ...masterTarget, systemRole: nextRole });
        } else if (proctorTarget) {
          appState.saveProctor({ ...proctorTarget, systemRole: nextRole });
        }
        this.showToast(
          isAdmin
            ? `เปลี่ยนสิทธิ์ของ ${target.firstName} ${target.lastName} เป็นผู้คุมสอบแล้ว`
            : `ตั้งค่าให้ ${target.firstName} ${target.lastName} เป็นผู้ดูแลระบบ (Admin) แล้ว`,
          isAdmin ? 'info' : 'success'
        );
        this.render();
      });
    });

    const closeAdminModalDoneBtn = this.root.querySelector('#btn-close-modal-done');
    if (closeAdminModalDoneBtn) {
      closeAdminModalDoneBtn.addEventListener('click', () => {
        this.activeModal = null;
        this.render();
      });
    }

    // (L) BRU SSO Sync Modal handlers (CSV Import)
    const ssoFileInput = this.root.querySelector('#input-sso-file');
    const ssoConfirmBtn = this.root.querySelector('#btn-confirm-sso-import');
    if (ssoFileInput) {
      ssoFileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (re) => {
          const text = re.target.result;
          const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
          if (lines.length <= 1) {
            this.showOfficialAlert('ไฟล์ไม่มีข้อมูลหรือมีเฉพาะหัวตาราง');
            return;
          }

          const headerCols = lines[0].split(',').map(c => c.trim().replace(/^["']|["']$/g, ''));
          const existingIds = new Set((appState.proctors || []).map(p => p.id));
          const parsed = [];
          let dupCount = 0;
          let newCount = 0;

          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(',').map(c => c.trim().replace(/^["']|["']$/g, ''));
            if (cols.length < 2) continue;

            const row = {};
            headerCols.forEach((h, idx) => { row[h] = cols[idx] || ''; });

            const id = row['รหัส'] || row['รหัสพนักงาน'] || row['id'] || cols[0];
            const name = row['ชื่อ'] || row['ชื่อ - นามสกุล'] || row['name'] || cols[1] || '';
            const pos = row['ตำแหน่ง'] || row['position'] || cols[2] || 'อาจารย์';
            const unit = row['คณะ'] || row['คณะ / สำนัก'] || row['unit'] || row['department'] || cols[3] || '';
            const subUnit = row['สาขา'] || row['สาขาวิชา'] || row['subUnit'] || cols[4] || '';
            const phone = row['เบอร์โทร'] || row['เบอร์โทรศัพท์'] || row['phone'] || cols[5] || '';

            if (existingIds.has(id)) {
              dupCount++;
            } else {
              newCount++;
            }

            parsed.push({ id, name, pos, unit, subUnit, phone });
          }

          this._pendingSsoList = parsed;

          const previewArea = this.root.querySelector('#sso-preview-area');
          if (previewArea) previewArea.style.display = 'flex';
          const newEl = this.root.querySelector('#sso-count-new');
          const dupEl = this.root.querySelector('#sso-count-dup');
          const totalEl = this.root.querySelector('#sso-count-total');
          if (newEl) newEl.textContent = newCount;
          if (dupEl) dupEl.textContent = dupCount;
          if (totalEl) totalEl.textContent = parsed.length;
          if (ssoConfirmBtn) ssoConfirmBtn.disabled = false;
        };
        reader.readAsText(file, 'utf-8');
      });
    }

    if (ssoConfirmBtn) {
      ssoConfirmBtn.addEventListener('click', () => {
        if (!this._pendingSsoList || this._pendingSsoList.length === 0) return;
        const skipDup = this.root.querySelector('#chk-sso-skip-duplicates')?.checked ?? true;
        const existingMap = new Map((appState.proctors || []).map(p => [p.id, p]));
        let imported = 0;

        this._pendingSsoList.forEach(item => {
          if (existingMap.has(item.id)) {
            if (!skipDup) {
              const p = existingMap.get(item.id);
              if (item.pos) p.position = item.pos;
              if (item.unit) { p.unit = item.unit; p.department = item.unit; }
              if (item.subUnit) p.subUnit = item.subUnit;
              if (item.phone) p.phone = item.phone;
              imported++;
            }
          } else {
            // New proctor
            const nameParts = (item.name || '').trim().split(/\s+/);
            const academicTitle = nameParts[0]?.includes('.') ? nameParts[0] : '';
            const firstName = academicTitle ? (nameParts[1] || '') : (nameParts[0] || item.id);
            const lastName = academicTitle ? nameParts.slice(2).join(' ') : nameParts.slice(1).join(' ');

            appState.proctors.push({
              id: item.id,
              academicTitle: academicTitle,
              firstName: firstName || item.id,
              lastName: lastName || '',
              position: item.pos || 'อาจารย์',
              unit: item.unit || 'ไม่ระบุ',
              department: item.unit || 'ไม่ระบุ',
              subUnit: item.subUnit || '',
              phone: item.phone || '',
              email: `${item.id.toLowerCase()}@bru.ac.th`,
              proctorType: item.pos?.includes('เจ้าหน้าที่') ? 'staff' : 'faculty',
              level: 'chief',
              dailyQuota: 2,
              projectQuota: 6,
              maxHours: 18,
              availableDates: ['2026-03-27', '2026-03-28', '2026-03-29'],
              sessionPattern: '',
              isActive: true,
              systemRole: 'proctor'
            });
            imported++;
          }
        });

        appState.notify();
        this.activeModal = null;
        this.showToast(`นำเข้าข้อมูลบุคลากรสำเร็จ ${imported} ท่าน`, 'success');
        this.render();
      });
    }


    // Master Data: Submit Room Form
    const roomForm = this.root.querySelector('#form-master-room');
    if (roomForm) {
      roomForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(roomForm);
        appState.saveRoom({
          id: fd.get('id') || undefined,
          name: fd.get('name'),
          building: fd.get('building'),
          floor: fd.get('floor'),
          capacity: fd.get('capacity'),
          roomType: fd.get('roomType'),
          accessibleForDisabled: fd.get('accessibleForDisabled') === '1',
          isActive: fd.get('isActive') === '1'
        });
        this.activeModal = null;
        this.render();
      });
    }

    // Master Data: Submit Session Form
    const sessionForm = this.root.querySelector('#form-master-session');
    if (sessionForm) {
      sessionForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(sessionForm);
        const date = fd.get('date');
        const startTime = fd.get('startTime');
        const endTime = fd.get('endTime');
        appState.saveSession({
          id: fd.get('id') || undefined,
          examProject: fd.get('examProject') || 'OCSC_69',
          name: fd.get('name'),
          date,
          startTime: `${date}T${startTime}:00+07:00`,
          endTime: `${date}T${endTime}:00+07:00`,
          prepMinutes: fd.get('prepMinutes'),
          wrapMinutes: fd.get('wrapMinutes'),
          organization: fd.get('organization')
        });
        this.activeModal = null;
        this.render();
      });
    }

    // Master Data: Submit Unavailability Form
    const unavailForm = this.root.querySelector('#form-master-unavail');
    if (unavailForm) {
      unavailForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(unavailForm);
        const date = fd.get('date');
        const startTime = fd.get('startTime');
        const endTime = fd.get('endTime');
        appState.saveUnavailability({
          id: fd.get('id') || undefined,
          proctorId: fd.get('proctorId'),
          startTime: `${date}T${startTime}:00+07:00`,
          endTime: `${date}T${endTime}:00+07:00`,
          reason: fd.get('reason')
        });
        this.activeModal = null;
        this.render();
      });
    }

    // Master Data: Switch Project inside Examinee Modal
    const examineeModalProjSel = this.root.querySelector('#examinee-modal-project');
    if (examineeModalProjSel && this.activeModal?.type === 'modal-master-examinees') {
      examineeModalProjSel.addEventListener('change', (e) => {
        const form = this.root.querySelector('#form-master-examinee');
        const nextProj = e.target.value === 'KSP_69' ? 'KSP_69' : 'OCSC_69';
        const fd = form ? new FormData(form) : null;
        this.activeModal.data = {
          ...(this.activeModal.data || {}),
          examProject: nextProj,
          id: fd ? fd.get('id') : (this.activeModal.data?.id || ''),
          citizenId: fd ? fd.get('citizenId') : (this.activeModal.data?.citizenId || ''),
          title: fd ? fd.get('title') : (this.activeModal.data?.title || 'นาย'),
          firstName: fd ? fd.get('firstName') : (this.activeModal.data?.firstName || ''),
          lastName: fd ? fd.get('lastName') : (this.activeModal.data?.lastName || ''),
          faculty: nextProj === 'KSP_69' ? 'สอบคุรุสภา (วิชาชีพครู)' : 'สอบ ก.พ. (ระดับปริญญาตรี)',
          major: nextProj === 'KSP_69' ? 'กลุ่มวิชาคอมพิวเตอร์ศึกษา' : '',
          roomCode: fd ? fd.get('roomCode') : (this.activeModal.data?.roomCode || ''),
          seatNumber: fd && fd.get('seatNumber') !== '' ? fd.get('seatNumber') : (this.activeModal.data?.seatNumber ?? ''),
          status: fd ? fd.get('status') : (this.activeModal.data?.status || 'confirmed'),
          specialNeeds: fd ? fd.get('specialNeeds') : (this.activeModal.data?.specialNeeds || ''),
          notes: fd ? fd.get('notes') : (this.activeModal.data?.notes || '')
        };
        this.render();
      });
    }

    // Master Data: Submit Examinee Form
    const examineeForm = this.root.querySelector('#form-master-examinee');
    if (examineeForm) {
      examineeForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(examineeForm);
        const seatVal = fd.get('seatNumber');
        const examProject = fd.get('examProject') === 'KSP_69' ? 'KSP_69' : 'OCSC_69';
        const res = appState.saveExaminee({
          id: fd.get('id'),
          citizenId: fd.get('citizenId'),
          title: fd.get('title'),
          firstName: fd.get('firstName'),
          lastName: fd.get('lastName'),
          examProject,
          faculty: fd.get('faculty'),
          major: examProject === 'OCSC_69' ? '' : fd.get('major'),
          sessionId: fd.get('sessionId'),
          roomCode: fd.get('roomCode'),
          seatNumber: seatVal !== '' && seatVal !== null ? Number(seatVal) : null,
          status: fd.get('status'),
          specialNeeds: fd.get('specialNeeds'),
          notes: fd.get('notes')
        }, { enforceProjectIsolation: true });
        if (res && res.error) {
          this.showOfficialAlert(res.error);
          return;
        }
        this.activeModal = null;
        this.render();
      });
    }

    // Examinees Events: Edit & Delete buttons
    this.root.querySelectorAll('[data-action="edit-examinee"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        const ex = (appState.examinees || []).find(e => String(e.id) === String(id));
        if (ex) {
          this.activeModal = {
            type: 'modal-master-examinees',
            data: JSON.parse(JSON.stringify(ex))
          };
          this.render();
        }
      });
    });

    this.root.querySelectorAll('[data-action="delete-examinee"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        const ex = (appState.examinees || []).find(e => String(e.id) === String(id));
        const name = ex ? `${ex.firstName} ${ex.lastName} (${id})` : id;
        if (await this.showOfficialConfirm(`คุณต้องการลบข้อมูลผู้เข้าสอบ "${name}" ใช่หรือไม่?`)) {
          appState.deleteExaminee(id);
          this.render();
        }
      });
    });

    // Examinees: CSV Download Template
    const dlExTplBtn = this.root.querySelector('#btn-download-examinee-template');
    if (dlExTplBtn) {
      dlExTplBtn.addEventListener('click', () => {
        triggerCSVDownload(generateExamineeCSVTemplate(), 'examinees_template.csv');
      });
    }

    // Examinees: CSV Export (ตามโครงการที่เลือก)
    const expExCsvBtn = this.root.querySelector('#btn-export-examinees-csv');
    if (expExCsvBtn) {
      expExCsvBtn.addEventListener('click', () => {
        const activeProj = this.examineeProject === 'KSP_69' ? 'KSP_69' : 'OCSC_69';
        const list = (appState.examinees || []).filter(ex => inferExamProject(ex) === activeProj);
        triggerCSVDownload(exportExamineesToCSV(list), `examinees_${activeProj}_${Date.now()}.csv`);
      });
    }

    // Examinees: CSV Import with Preview
    const importExCsvInp = this.root.querySelector('#file-import-examinees-csv');
    if (importExCsvInp) {
      importExCsvInp.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
          const reader = new FileReader();
          reader.onload = (evt) => {
            const rows = parseCSVWithEncoding(evt.target.result);
            if (rows.length > 0) {
              renderCSVPreviewModal(rows, appState, this);
            } else {
              this.showOfficialAlert('ไม่พบข้อมูลในไฟล์ CSV หรือไฟล์ว่างเปล่า');
            }
          };
          reader.readAsArrayBuffer(file);
        }
      });
    }

    // Examinees: Helper สำหรับดึงรายชื่อตามโครงการ/รอบ/ห้อง/ระดับวุฒิ เพื่อพิมพ์ A4
    const getExamineesForPrint = (overrideRoomCode = null) => {
      const activeProj = this.examineeProject === 'KSP_69' ? 'KSP_69' : 'OCSC_69';
      const targetRoom = overrideRoomCode || (this.examineeFilterRoom !== 'all' && this.examineeFilterRoom !== 'unassigned' ? this.examineeFilterRoom : null);
      const lvlFilter = this.examineeFilterLevel || 'all';
      return (appState.examinees || []).filter(ex => {
        if (inferExamProject(ex) !== activeProj) return false;
        if (this.examineeFilterSession !== 'all' && String(ex.sessionId || '').toUpperCase() !== String(this.examineeFilterSession).toUpperCase()) return false;
        if (targetRoom && (ex.roomCode || ex.roomId) !== targetRoom) return false;
        if (lvlFilter !== 'all') {
          const std = getStandardizedExamTrack({ ...ex });
          if (activeProj === 'OCSC_69' && std.track !== lvlFilter) return false;
          if (activeProj === 'KSP_69' && (std.major || std.track) !== lvlFilter) return false;
        }
        return true;
      });
    };

    // Examinees: Print Attendance Sheet (A4)
    const onPrintExaminees = () => {
      const activeProj = this.examineeProject === 'KSP_69' ? 'KSP_69' : 'OCSC_69';
      const list = getExamineesForPrint();
      const fallbackSessId = list[0]?.sessionId || appState.sessions[0]?.id || 'S01';
      const sessId = this.examineeFilterSession !== 'all' ? this.examineeFilterSession : fallbackSessId;
      const sess = appState.sessions.find(s => String(s.id).toUpperCase() === String(sessId).toUpperCase());
      const rm = (this.examineeFilterRoom !== 'all' && this.examineeFilterRoom !== 'unassigned')
        ? appState.rooms.find(r => (r.roomCode || r.code) === this.examineeFilterRoom)
        : null;
      openPrintableExamineeAttendanceSheet({
        appState,
        session: sess,
        room: rm,
        examinees: list,
        masked: Boolean(this.maskPDPA),
        examProject: activeProj
      });
    };
    this.root.querySelector('#btn-print-examinees-sheet')?.addEventListener('click', onPrintExaminees);
    this.root.querySelector('#btn-quick-print-examinees')?.addEventListener('click', onPrintExaminees);

    // Examinees: Clear Session Examinees
    this.root.querySelector('#btn-clear-session-examinees-menu')?.addEventListener('click', async () => {
      if (this.examineeFilterSession !== 'all') {
        if (await this.showOfficialConfirm(`คุณต้องการลบข้อมูลผู้เข้าสอบในรอบ "${this.examineeFilterSession}" ทั้งหมดใช่หรือไม่?`)) {
          const count = appState.clearSessionExaminees(this.examineeFilterSession);
          this.showOfficialAlert(`ลบข้อมูลผู้เข้าสอบรอบนี้สำเร็จ ${count} คน`);
          this.render();
        }
      }
    });

    // Examinees: Search Debounce & Filters
    const exSearchInp = this.root.querySelector('#input-search-examinees');
    if (exSearchInp) {
      exSearchInp.addEventListener('input', (e) => {
        this.examineeSearchQuery = e.target.value;
        this.examineeCurrentPage = 1;
        if (this._exSearchTimer) clearTimeout(this._exSearchTimer);
        this._exSearchTimer = setTimeout(() => {
          this.render();
          const reFocus = this.root.querySelector('#input-search-examinees');
          if (reFocus) {
            reFocus.focus();
            reFocus.setSelectionRange(reFocus.value.length, reFocus.value.length);
          }
        }, 250);
      });
    }

    this.root.querySelector('#select-filter-examinee-session')?.addEventListener('change', (e) => {
      this.examineeFilterSession = e.target.value;
      this.examineeCurrentPage = 1;
      this.render();
    });

    this.root.querySelector('#select-filter-examinee-room')?.addEventListener('change', (e) => {
      this.examineeFilterRoom = e.target.value;
      this.examineeCurrentPage = 1;
      this.render();
    });

    this.root.querySelector('#select-filter-examinee-level')?.addEventListener('change', (e) => {
      this.examineeFilterLevel = e.target.value;
      this.examineeCurrentPage = 1;
      this.render();
    });

    this.root.querySelector('#chk-filter-unseated')?.addEventListener('change', (e) => {
      this.examineeFilterUnseatedOnly = e.target.checked;
      this.examineeSummaryFilter = e.target.checked ? 'unseated' : 'all';
      this.examineeCurrentPage = 1;
      this.render();
    });

    this.root.querySelector('#chk-filter-special')?.addEventListener('change', (e) => {
      this.examineeFilterSpecialNeedsOnly = e.target.checked;
      this.examineeCurrentPage = 1;
      this.render();
    });

    this.root.querySelector('#btn-toggle-examinee-pdpa')?.addEventListener('change', (e) => {
      this.maskPDPA = e.target.checked;
      if (!this.maskPDPA && this.examineeUnmaskedIds instanceof Set) {
        this.examineeUnmaskedIds.clear();
      }
      this.render();
    });

    this.root.querySelector('#btn-clear-examinee-filters')?.addEventListener('click', () => {
      this.examineeSearchQuery = '';
      this.examineeFilterSession = 'all';
      this.examineeFilterRoom = 'all';
      this.examineeFilterLevel = 'all';
      this.examineeSummaryFilter = 'all';
      this.examineeFilterUnseatedOnly = false;
      this.examineeFilterSpecialNeedsOnly = false;
      this.examineeCurrentPage = 1;
      this.render();
    });

    this.root.querySelector('#btn-examinee-prev-page')?.addEventListener('click', () => {
      this.examineeCurrentPage = Math.max(1, (this.examineeCurrentPage || 1) - 1);
      this.render();
    });

    this.root.querySelector('#btn-examinee-next-page')?.addEventListener('click', () => {
      this.examineeCurrentPage = (this.examineeCurrentPage || 1) + 1;
      this.render();
    });

    // Examinees: Page Size Selector
    this.root.querySelector('#select-examinee-page-size')?.addEventListener('change', (e) => {
      this.examineePageSize = e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10);
      this.examineeCurrentPage = 1;
      this.render();
    });

    // Examinees: Print This Room Sheet (A4)
    this.root.querySelector('#btn-print-this-room')?.addEventListener('click', (e) => {
      const rCode = e.currentTarget.getAttribute('data-room');
      const rm = appState.rooms.find(r => (r.roomCode || r.code) === rCode) || { roomCode: rCode, code: rCode, capacity: 40 };
      const list = getExamineesForPrint(rCode);
      const activeProj = this.examineeProject === 'KSP_69' ? 'KSP_69' : 'OCSC_69';
      const fallbackSessId = list[0]?.sessionId || appState.sessions[0]?.id || 'S01';
      const sessId = this.examineeFilterSession !== 'all' ? this.examineeFilterSession : fallbackSessId;
      const sess = appState.sessions.find(s => String(s.id).toUpperCase() === String(sessId).toUpperCase());
      openPrintableExamineeAttendanceSheet({
        appState,
        session: sess,
        room: rm,
        examinees: list,
        masked: Boolean(this.maskPDPA),
        examProject: activeProj
      });
    });

    // Examinees: Quick View Room Seating Plan
    this.root.querySelector('#btn-quick-goto-room-grid')?.addEventListener('click', (e) => {
      const rCode = e.currentTarget.getAttribute('data-room');
      this.currentTab = 'rooms';
      this.roomsSubTab = 'seating-grid';
      this.activeSeatingRoomId = rCode;
      this.render();
    });

    // สลับบัญชี (เฉพาะ Admin ที่ล็อกอินแล้วเท่านั้น) หรือเปิดหน้าล็อกอิน
    const openUserModal = () => {
      if (appState.isAdmin()) {
        this.activeModal = { type: 'switch-user', data: null };
      } else {
        this.loginMode = 'admin';
        this.activeModal = { type: 'modal-login', data: null };
      }
      this.render();
    };
    const openUserBtn = this.root.querySelector('#btn-open-user-modal');
    if (openUserBtn) {
      openUserBtn.addEventListener('click', () => {
        if (appState.isAdmin()) {
          openUserModal();
        }
      });
    }
    const openUserBtnInline = this.root.querySelector('#btn-open-user-modal-inline');
    if (openUserBtnInline) openUserBtnInline.addEventListener('click', openUserModal);
    const openUserBtnNotice = this.root.querySelector('#btn-open-user-modal-notice');
    if (openUserBtnNotice) openUserBtnNotice.addEventListener('click', openUserModal);

    // Confirm Switch User
    const DEMO_TEACHER_PROFILES = {
      TEST_TEACHER_1: {
        id: 'TEST_TEACHER_1', academicTitle: '', firstName: 'Test', lastName: 'Teacher 1',
        proctorType: 'faculty', level: 'chief', department: 'คณะครุศาสตร์ (บัญชีทดลอง)',
        unit: 'คณะครุศาสตร์ (บัญชีทดลอง)', subUnit: 'สาขาวิชาคอมพิวเตอร์ศึกษา', position: 'อาจารย์ (ทดลอง)',
        email: 'test.teacher1@bru.ac.th', phone: '080-000-0001', dailyQuota: 2, projectQuota: 6,
        availableDates: ['2026-03-27', '2026-03-28', '2026-03-29']
      },
      TEST_TEACHER_2: {
        id: 'TEST_TEACHER_2', academicTitle: '', firstName: 'Test', lastName: 'Teacher 2',
        proctorType: 'faculty', level: 'chief', department: 'คณะวิทยาศาสตร์ (บัญชีทดลอง)',
        unit: 'คณะวิทยาศาสตร์ (บัญชีทดลอง)', subUnit: 'สาขาวิชาวิทยาการคอมพิวเตอร์', position: 'อาจารย์ (ทดลอง)',
        email: 'test.teacher2@bru.ac.th', phone: '080-000-0002', dailyQuota: 2, projectQuota: 6,
        availableDates: ['2026-03-27', '2026-03-28', '2026-03-29']
      },
      TEST_TEACHER_3: {
        id: 'TEST_TEACHER_3', academicTitle: '', firstName: 'Test', lastName: 'Teacher 3',
        proctorType: 'faculty', level: 'chief', department: 'คณะวิทยาการจัดการ (บัญชีทดลอง)',
        unit: 'คณะวิทยาการจัดการ (บัญชีทดลอง)', subUnit: 'สาขาวิชาบริหารธุรกิจ', position: 'อาจารย์ (ทดลอง)',
        email: 'test.teacher3@bru.ac.th', phone: '080-000-0003', dailyQuota: 2, projectQuota: 6,
        availableDates: ['2026-03-27', '2026-03-28', '2026-03-29']
      }
    };

    const resetTelegramUiState = () => {
      this._telegramStatus = null;
      this._telegramLinkInfo = null;
      this._telegramLoadedForId = null;
      this._swapRequests = [];
      if (this._tgPollTimer) {
        clearInterval(this._tgPollTimer);
        this._tgPollTimer = null;
      }
    };

    this.root.querySelectorAll('[data-action="confirm-switch-user"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const uId = btn.getAttribute('data-user-id');
        resetTelegramUiState();
        if (uId === 'admin') {
          const restored = this._savedAdminSession || {
            id: 'admin',
            role: 'admin',
            name: 'ผู้ดูแลระบบ (Admin)',
            proctorId: null,
            systemRole: 'admin'
          };
          appState.setCurrentUser(restored);
          this._savedAdminSession = null;
          this.activeViewingProctorId = null;
          this.currentTab = 'my-profile';
        } else if (DEMO_TEACHER_PROFILES[uId]) {
          if (appState.isAdmin() && !this._savedAdminSession) {
            this._savedAdminSession = { ...appState.currentUser };
          }
          const prof = DEMO_TEACHER_PROFILES[uId];
          appState.setCurrentUser({
            id: prof.id,
            role: 'teacher',
            name: `${prof.firstName} ${prof.lastName} (ทดลอง)`,
            proctorId: prof.id,
            profile: prof
          });
          this.currentTab = 'my-profile';
        } else {
          if (appState.isAdmin() && !this._savedAdminSession) {
            this._savedAdminSession = { ...appState.currentUser };
          }
          const p = appState.proctors.find(x => x.id === uId);
          if (p) {
            appState.setCurrentUser({
              id: p.id,
              role: p.proctorType === 'faculty' ? 'teacher' : 'proctor',
              name: `${p.proctorType === 'faculty' ? 'อ.' : ''}${p.firstName} ${p.lastName}`,
              proctorId: p.id
            });
            this.currentTab = 'my-profile';
          }
        }
        this.activeModal = null;
        this.render();
      });
    });

    // Switch custom proctor from dropdown
    const customProctorBtn = this.root.querySelector('#btn-select-custom-proctor');
    if (customProctorBtn) {
      customProctorBtn.addEventListener('click', () => {
        if (appState.isAdmin() && !this._savedAdminSession) {
          this._savedAdminSession = { ...appState.currentUser };
        }
        const pId = this.root.querySelector('#select-any-proctor-user')?.value;
        const p = appState.proctors.find(x => x.id === pId);
        if (p) {
          appState.setCurrentUser({
            id: p.id,
            role: p.proctorType === 'faculty' ? 'teacher' : 'proctor',
            name: `${p.proctorType === 'faculty' ? 'อ.' : ''}${p.firstName} ${p.lastName}`,
            proctorId: p.id
          });
          this.currentTab = 'my-profile';
          this.activeModal = null;
          this.render();
        }
      });
    }

    // ไปที่โปรไฟล์ของฉัน
    const gotoProfileBtn = this.root.querySelector('#btn-goto-my-profile');
    if (gotoProfileBtn) {
      gotoProfileBtn.addEventListener('click', () => {
        this.setTab('my-profile');
      });
    }

    // กลับหน้าตารางของฉันจากแท็บเอกสารคำสั่งแต่งตั้ง
    const backToProfileBtn = this.root.querySelector('#btn-teacher-back-to-profile');
    if (backToProfileBtn) {
      backToProfileBtn.addEventListener('click', () => {
        this.setTab('my-profile');
      });
    }

    // โหลดเนื้อหาเอกสารคำสั่งแต่งตั้งลง iframe เมื่อเปิดแท็บ appointment-order
    const apptIframe = this.root.querySelector('#teacher-appointment-iframe');
    if (apptIframe) {
      const activeAssignments = (appState.confirmedAssignments && appState.confirmedAssignments.length > 0)
        ? appState.confirmedAssignments
        : (appState.assignments || []);
      const rawHtml = renderAppointmentOrderHtml({
        assignments: activeAssignments,
        sessions: appState.sessions,
        proctors: appState.proctors,
        rooms: appState.rooms,
        allocations: appState.allocations || [],
        settings: appState.settings
      });
      const inlineOverrides = `<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  .no-print-bar { display: none !important; }
  html, body { background: #FFFFFF !important; padding: 0 !important; margin: 0 !important; max-width: 100% !important; overflow-x: hidden !important; }
  .document-page-wrap { margin: 0 auto !important; box-shadow: none !important; max-width: 210mm !important; width: 100% !important; box-sizing: border-box !important; }
  @media (max-width: 768px) {
    .document-page-wrap { padding: 12px 10px !important; font-size: 12.5px !important; line-height: 1.5 !important; }
    .garuda-logo { height: 54px !important; }
    .order-title { font-size: 15px !important; }
    .order-number, .order-subject { font-size: 12.5px !important; max-width: 100% !important; }
    .order-preamble { text-indent: 20px !important; font-size: 12.5px !important; margin-bottom: 10px !important; }
    .order-table-scroll { overflow-x: visible !important; width: 100% !important; }
    table.order-table { font-size: 10.5px !important; width: 100% !important; min-width: 0 !important; table-layout: fixed !important; display: table !important; }
    table.order-table th, table.order-table td { padding: 4px 3px !important; overflow-wrap: break-word; word-break: break-word; line-height: 1.35 !important; }
    .cell-date { width: 17% !important; }
    .cell-room { width: 15% !important; }
    .cell-round { width: 12% !important; }
    .cell-time { width: 17% !important; white-space: normal !important; }
    .cell-proctors { width: 39% !important; }
  }
  @media (max-width: 420px) {
    .document-page-wrap { padding: 10px 6px !important; font-size: 12px !important; }
    table.order-table { font-size: 9.5px !important; }
    table.order-table th, table.order-table td { padding: 3px 2px !important; }
    .cell-date { width: 16% !important; }
    .cell-room { width: 14% !important; }
    .cell-round { width: 11% !important; }
    .cell-time { width: 17% !important; }
    .cell-proctors { width: 42% !important; }
  }
</style>`;
      apptIframe.srcdoc = rawHtml.includes('</head>')
        ? rawHtml.replace('</head>', `${inlineOverrides}\n</head>`)
        : `${inlineOverrides}${rawHtml}`;
      apptIframe.addEventListener('load', () => {
        try {
          const docH = apptIframe.contentDocument?.documentElement?.scrollHeight;
          if (docH && docH > 300) {
            apptIframe.style.height = `${docH + 24}px`;
          }
        } catch (_) {}
      }, { once: true });
    }

    const appointmentOrderBtns = this.root.querySelectorAll('#btn-goto-scheduler-from-profile, #btn-teacher-print-appointment-order');
    appointmentOrderBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const activeAssignments = (appState.confirmedAssignments && appState.confirmedAssignments.length > 0)
          ? appState.confirmedAssignments
          : (appState.assignments || []);
        openPrintableAppointmentOrder({
          assignments: activeAssignments,
          sessions: appState.sessions,
          proctors: appState.proctors,
          rooms: appState.rooms,
          allocations: appState.allocations || [],
          settings: appState.settings
        });
      });
    });

    // แก้ไขข้อมูลส่วนตัวของฉัน (Proctor / Teacher)
    const editMyProfileBtn = this.root.querySelector('#btn-edit-my-profile');
    if (editMyProfileBtn) {
      editMyProfileBtn.addEventListener('click', () => {
        this.activeModal = { type: 'edit-my-profile', data: null };
        this.render();
      });
    }

    // ปรับวันเวลาสะดวก & โควต้า (จากปุ่มบนการ์ด หรือในหน้า my-profile)
    const gotoAvailBtns = this.root.querySelectorAll('#btn-goto-my-availability, #btn-goto-my-availability-top');
    gotoAvailBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        this.setTab('my-availability');
      });
    });

    // กลับไปยังโปรไฟล์ของฉัน
    const backToProfileBtns = this.root.querySelectorAll('#btn-back-to-my-profile, #btn-cancel-my-preferences');
    backToProfileBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        this.setTab('my-profile');
      });
    });

    // พิมพ์ตารางคุมสอบของฉันจาก Topbar Header
    const topbarPrintBtn = this.root.querySelector('#btn-topbar-print-my-schedule');
    if (topbarPrintBtn) {
      topbarPrintBtn.addEventListener('click', () => {
        const p = appState.getLoggedInProctor();
        if (p) {
          openPersonalDutySheet({
            proctor: p,
            assignments: appState.assignments,
            sessions: appState.sessions,
            rooms: appState.rooms,
            settings: appState.settings
          });
        }
      });
    }

    // แจ้งขอสลับเวร / ลา จาก Sidebar
    const sidebarLeaveBtn = this.root.querySelector('#btn-sidebar-sudden-leave');
    if (sidebarLeaveBtn) {
      sidebarLeaveBtn.addEventListener('click', () => {
        this.activeModal = { type: 'sudden-leave', data: null };
        this.render();
      });
    }

    // สลับชั้นในหน้าข้อมูลอาคาร 17 (Rooms Overview)
    this.root.querySelectorAll('[data-action="switch-room-floor"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const floor = Number(btn.getAttribute('data-floor')) || 1;
        this.roomOverviewFloor = floor;
        this.render();
      });
    });

    // เลือกทุกวัน / ล้างการเลือกวันสะดวก
    const selectAllDatesBtn = this.root.querySelector('[data-action="select-all-dates"]');
    if (selectAllDatesBtn) {
      selectAllDatesBtn.addEventListener('click', () => {
        this.root.querySelectorAll('input[name="availableDates"]').forEach(cb => cb.checked = true);
      });
    }
    const clearAllDatesBtn = this.root.querySelector('[data-action="clear-all-dates"]');
    if (clearAllDatesBtn) {
      clearAllDatesBtn.addEventListener('click', () => {
        this.root.querySelectorAll('input[name="availableDates"]').forEach(cb => cb.checked = false);
      });
    }

    // โควต้า Presets (0, 2, 4, 6)
    this.root.querySelectorAll('[data-action="set-quota-preset"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const q = btn.getAttribute('data-quota');
        const input = this.root.querySelector('input[name="projectQuota"]');
        if (input) input.value = q;
      });
    });

    // บันทึกความพร้อม & โควต้า จากฟอร์มหน้า my-availability
    const myPrefForm = this.root.querySelector('#form-my-availability-preferences');
    if (myPrefForm) {
      myPrefForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(myPrefForm);
        const pId = fd.get('proctorId');
        const checkedDates = [];
        myPrefForm.querySelectorAll('input[name="availableDates"]:checked').forEach(cb => {
          checkedDates.push(cb.value);
        });

        appState.saveProctor({
          id: pId,
          availableDates: checkedDates,
          sessionPattern: fd.get('sessionPattern') !== null ? fd.get('sessionPattern') : '',
          dailyQuota: Number(fd.get('dailyQuota')) || 2,
          projectQuota: Number(fd.get('projectQuota')) || 0,
          maxHours: Number(fd.get('maxHours')) || 18,
          keepSameRoom: myPrefForm.querySelector('input[name="keepSameRoom"]')?.checked ?? true,
          isActive: myPrefForm.querySelector('input[name="isActive"]')?.checked ?? false
        });

        this.showOfficialAlert('บันทึกวันเวลาที่สะดวกและโควต้าคุมสอบเรียบร้อยแล้ว');
        this.setTab('my-profile');
      });
    }

    // Submit edit my profile (ซิงค์เข้าทะเบียนข้อมูลบุคลากรหน้า Admin โดยตรง)
    const editMyProfileForm = this.root.querySelector('#form-edit-my-profile');
    if (editMyProfileForm) {
      const setupProfileAutocomplete = (wrapSel, inputSel, listSel, optSel, emptySel) => {
        const wrap = editMyProfileForm.querySelector(wrapSel);
        const input = editMyProfileForm.querySelector(inputSel);
        const list = editMyProfileForm.querySelector(listSel);
        const emptyEl = editMyProfileForm.querySelector(emptySel);
        if (!wrap || !input || !list) return;
        const opts = Array.from(list.querySelectorAll(optSel));

        const filterList = (showAll = false) => {
          const q = showAll ? '' : String(input.value || '').trim().toLowerCase();
          let shown = 0;
          opts.forEach(btn => {
            const text = btn.getAttribute('data-search') || '';
            const ok = !q || text.includes(q);
            btn.style.display = ok ? 'block' : 'none';
            if (ok) shown++;
          });
          if (emptyEl) emptyEl.style.display = shown === 0 ? 'block' : 'none';
          list.style.display = 'block';
        };

        input.addEventListener('focus', () => filterList(true));
        input.addEventListener('click', () => filterList(true));
        input.addEventListener('input', () => filterList(false));

        opts.forEach(btn => {
          btn.addEventListener('click', () => {
            input.value = btn.getAttribute('data-value') || '';
            list.style.display = 'none';
          });
        });

        document.addEventListener('click', (ev) => {
          if (!wrap.contains(ev.target)) {
            list.style.display = 'none';
          }
        });
      };

      setupProfileAutocomplete('#wrap-my-profile-unit-autocomplete', '#input-my-profile-unit', '#my-profile-unit-suggestions', '.my-profile-unit-option', '#my-profile-unit-empty');
      setupProfileAutocomplete('#wrap-my-profile-subunit-autocomplete', '#input-my-profile-subunit', '#my-profile-subunit-suggestions', '.my-profile-subunit-option', '#my-profile-subunit-empty');

      const modalThemeBtn = editMyProfileForm.querySelector('#btn-modal-toggle-theme');
      if (modalThemeBtn) {
        modalThemeBtn.addEventListener('click', () => {
          const currentEffective = document.documentElement.getAttribute('data-theme') || 'light';
          const nextTheme = currentEffective === 'dark' ? 'light' : 'dark';
          this.applyTheme(nextTheme);
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem('bru_ui_theme', nextTheme);
          }
          modalThemeBtn.textContent = nextTheme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด';
        });
      }

      editMyProfileForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(editMyProfileForm);

        const phone = String(fd.get('phone') || '').trim();
        const phoneErr = editMyProfileForm.querySelector('#my-phone-validation-error');
        const phoneInput = editMyProfileForm.querySelector('#input-my-profile-phone');
        if (phone) {
          const digits = phone.replace(/[-\s]/g, '');
          if (!/^[0-9]{9,10}$/.test(digits)) {
            if (phoneErr) phoneErr.style.display = 'block';
            if (phoneInput) {
              phoneInput.focus();
              phoneInput.style.borderColor = '#dc2626';
            }
            return;
          }
        }
        if (phoneErr) phoneErr.style.display = 'none';
        if (phoneInput) phoneInput.style.borderColor = '';

        const nationalIdRaw = String(fd.get('nationalId') || '').replace(/[-\s]/g, '').trim();
        const nidErr = editMyProfileForm.querySelector('#my-nid-validation-error');
        const nidInput = editMyProfileForm.querySelector('#input-my-national-id');
        if (nationalIdRaw && !/^[0-9]{13}$/.test(nationalIdRaw)) {
          if (nidErr) nidErr.style.display = 'block';
          if (nidInput) {
            nidInput.focus();
            nidInput.style.borderColor = '#dc2626';
          }
          return;
        }
        if (nidErr) nidErr.style.display = 'none';
        if (nidInput) nidInput.style.borderColor = '';

        const subSelVal = String(fd.get('subUnitSelect') || '').trim();
        const subUnit = subSelVal === '__CUSTOM__'
          ? String(fd.get('subUnitCustom') || '').trim()
          : subSelVal;

        appState.updateSelfProfile({
          id: String(fd.get('id') || '').trim(),
          nationalId: nationalIdRaw,
          academicTitle: String(fd.get('academicTitle') || '').trim(),
          firstName: String(fd.get('firstName') || '').trim(),
          lastName: String(fd.get('lastName') || '').trim(),
          position: String(fd.get('position') || '').trim(),
          unit: String(fd.get('unit') || '').trim(),
          subUnit,
          phone,
          email: String(fd.get('email') || '').trim()
        });

        this.activeModal = null;
        this.showToast('บันทึกข้อมูลส่วนตัวและเชื่อมโยงไปยังข้อมูลบุคลากรแล้ว', 'success');
        this.render();
      });
    }

    // เพิ่มช่วงไม่สะดวกส่วนตัว (My Unavailability)
    const addMyUnavailBtn = this.root.querySelector('#btn-add-my-unavail');
    if (addMyUnavailBtn) {
      addMyUnavailBtn.addEventListener('click', () => {
        this.activeModal = { type: 'modal-add-my-unavail', data: null };
        this.render();
      });
    }

    // Submit My Unavailability
    const addMyUnavailForm = this.root.querySelector('#form-add-my-unavail');
    if (addMyUnavailForm) {
      addMyUnavailForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(addMyUnavailForm);
        const date = fd.get('date');
        const startTime = fd.get('startTime');
        const endTime = fd.get('endTime');
        appState.saveUnavailability({
          proctorId: fd.get('proctorId'),
          startTime: `${date}T${startTime}:00+07:00`,
          endTime: `${date}T${endTime}:00+07:00`,
          reason: fd.get('reason')
        });
        this.activeModal = null;
        this.render();
        this.showOfficialAlert('บันทึกช่วงเวลาที่คุณไม่สะดวกเรียบร้อยแล้ว');
      });
    }

    // ลบช่วงเวลาไม่สะดวกของฉัน
    this.root.querySelectorAll('[data-action="delete-my-unavail"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const uId = btn.getAttribute('data-unavail-id');
        if (await this.showOfficialConfirm('ต้องการลบช่วงเวลาไม่สะดวกนี้ใช่หรือไม่?')) {
          appState.deleteUnavailability(uId);
          this.render();
        }
      });
    });

    // Admin: แก้ไขเวลา/ข้อมูลรอบการสอบ
    this.root.querySelectorAll('[data-action="edit-session"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sId = btn.getAttribute('data-session-id');
        const s = appState.sessions.find(x => x.id === sId);
        if (s) {
          this.activeModal = {
            type: 'modal-master-sessions',
            data: JSON.parse(JSON.stringify(s))
          };
          this.render();
        }
      });
    });

    // Admin: เพิ่มห้องในรอบการสอบ
    this.root.querySelectorAll('[data-action="add-room-to-session"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sId = btn.getAttribute('data-session-id');
        this.activeModal = {
          type: 'modal-add-room-session',
          data: { sessionId: sId }
        };
        this.render();
      });
    });

    const addRoomSessionForm = this.root.querySelector('#form-add-room-session');
    if (addRoomSessionForm) {
      addRoomSessionForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(addRoomSessionForm);
        appState.addRoomToSession(fd.get('sessionId'), fd.get('roomId'), fd.get('examinees'));
        this.activeModal = null;
        this.render();
      });
    }

    // Admin: ปรับจำนวนคน / ห้องในรอบสอบ
    this.root.querySelectorAll('[data-action="edit-alloc"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const allocId = btn.getAttribute('data-alloc-id');
        this.activeModal = {
          type: 'modal-edit-alloc',
          data: { allocId }
        };
        this.render();
      });
    });

    const editAllocForm = this.root.querySelector('#form-edit-alloc');
    if (editAllocForm) {
      editAllocForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(editAllocForm);
        appState.updateAllocation(fd.get('allocId'), {
          roomId: fd.get('roomId'),
          examineesInRoom: fd.get('examinees')
        });
        this.activeModal = null;
        this.render();
      });
    }

    // Admin: ถอดห้องออกจากรอบการสอบ
    this.root.querySelectorAll('[data-action="remove-alloc"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const allocId = btn.getAttribute('data-alloc-id');
        const alloc = appState.allocations.find(a => a.id === allocId);
        const room = alloc ? appState.rooms.find(r => r.id === alloc.roomId) : null;
        const name = room ? room.name : allocId;
        if (await this.showOfficialConfirm(`คุณต้องการถอดห้อง "${name}" ออกจากรอบการสอบนี้ใช่หรือไม่?`)) {
          appState.removeRoomFromSession(allocId);
          this.render();
        }
      });
    });

    // Modal: ดึงบุคลากรเข้าโครงการสอบ (Event attachment)
    if (this.activeModal?.type === 'modal-pull-staff') {
      attachPullStaffModalEvents(this.root, appState, this);
    }

    // Modal: เข้าสู่ระบบ (BRU SSO + Admin Login Event attachment)
    if (this.activeModal?.type === 'modal-login') {
      attachLoginModalEvents(this.root, appState, this);
    }

    // ปุ่มออกจากระบบในแถบบน (Logout)
    const logoutBtn = this.root.querySelector('#btn-topbar-logout');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => {
        this._savedAdminSession = null;
        this._telegramStatus = null;
        this._telegramLinkInfo = null;
        this._swapRequests = [];
        this._telegramLoadedForId = null;
        appState.logout();
        this.currentTab = 'my-profile';
        this.activeModal = null;
        this.loginMode = 'teacher';
        this.showToast('ออกจากระบบเรียบร้อยแล้ว', 'info');
        this.render();
      });
    }

    // สวิตช์เปิด/ปิด มุมมอง "ตามรอบ x ห้อง (กริด)" ในหน้าตั้งค่า
    const enableGridToggle = this.root.querySelector('#setting-enable-schedule-grid-toggle');
    if (enableGridToggle) {
      enableGridToggle.addEventListener('change', (e) => {
        this.showScheduleGridOption = Boolean(e.target.checked);
        try {
          localStorage.setItem('bru_enable_schedule_grid', this.showScheduleGridOption ? '1' : '0');
        } catch (err) {}
        if (!this.showScheduleGridOption && this.scheduleSubView === 'grid') {
          this.scheduleSubView = 'board';
          try { localStorage.setItem('bru_schedule_subview', 'board'); } catch (err) {}
        }
        this.showToast(
          this.showScheduleGridOption
            ? 'เปิดใช้งานมุมมอง "ตามรอบ x ห้อง (กริด)" ในหน้าจัดตารางแล้ว'
            : 'ปิดมุมมองกริดแล้ว (แสดงเฉพาะมุมมอง "รายรอบ (หน้าเดียว)")',
          'success'
        );
        this.render();
      });
    }

    // ปุ่มลัดในหน้าข้อมูลผู้ดูแลระบบ (Admin Profile)
    const adminRolesBtn = this.root.querySelector('#btn-admin-profile-roles');
    if (adminRolesBtn) {
      adminRolesBtn.addEventListener('click', () => {
        this.activeModal = { type: 'modal-admin-roles' };
        this.render();
      });
    }
    const adminSettingsBtn = this.root.querySelector('#btn-admin-profile-settings');
    if (adminSettingsBtn) {
      adminSettingsBtn.addEventListener('click', () => this.setTab('settings'));
    }
    const adminSchedulerBtn = this.root.querySelector('#btn-admin-profile-scheduler');
    if (adminSchedulerBtn) {
      adminSchedulerBtn.addEventListener('click', () => this.setTab('scheduler'));
    }
    // เปิดดูเอกสารในหน้านี้ (คลิกปุ่มตา หรือ ดับเบิ้ลคลิกแถว)
    const openSwapDocInModal = (url) => {
      if (!url) return;
      this.activeModal = { type: 'swap-doc-preview', data: { url } };
      this.render();
    };

    this.root.querySelectorAll('.btn-view-swap-doc').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openSwapDocInModal(btn.getAttribute('data-swap-doc-url'));
      });
    });

    this.root.querySelectorAll('.admin-swap-row').forEach(row => {
      row.addEventListener('dblclick', (e) => {
        if (e.target.closest('button, a')) return;
        openSwapDocInModal(row.getAttribute('data-swap-doc-url'));
      });
    });

    this.root.querySelectorAll('.btn-delete-swap-req').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-swap-id');
        if (!id) return;
        if (!await this.showOfficialConfirm('ต้องการลบคำขอสลับตัวรายการนี้ใช่หรือไม่?')) return;
        try {
          const resp = await fetch('/api/swap-requests/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id })
          });
          const data = await resp.json();
          if (data?.ok) {
            this._swapRequests = (this._swapRequests || []).filter(r => String(r.id) !== String(id));
            this.showToast('ลบคำขอสลับตัวรายการนี้เรียบร้อยแล้ว', 'success');
            this.render();
          } else {
            this.showToast(data?.error || 'ลบรายการไม่สำเร็จ', 'error');
          }
        } catch (err) {
          this.showToast('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อลบรายการได้', 'error');
        }
      });
    });

    // ค้นหาและเลือกผู้คุมสอบในกล่องตรวจสอบตารางคุมสอบรายบุคคล
    const previewWrap = this.root.querySelector('#wrap-admin-preview-proctor');
    const previewSearchInput = this.root.querySelector('#input-admin-preview-proctor-search');
    const previewListEl = this.root.querySelector('#admin-preview-proctor-suggestions');
    const previewToggleBtn = this.root.querySelector('#btn-toggle-admin-preview-list');
    const previewEmptyEl = this.root.querySelector('#admin-preview-proctor-empty');
    if (previewWrap && previewSearchInput && previewListEl) {
      const filterPreviewOptions = (kw) => {
        const q = String(kw || '').trim().toLowerCase();
        let vis = 0;
        previewListEl.querySelectorAll('.admin-preview-proctor-option').forEach(opt => {
          const hay = opt.getAttribute('data-search') || '';
          const match = !q || hay.includes(q);
          opt.style.display = match ? 'block' : 'none';
          if (match) vis++;
        });
        if (previewEmptyEl) previewEmptyEl.style.display = vis === 0 ? 'block' : 'none';
      };

      previewSearchInput.addEventListener('focus', () => {
        previewSearchInput.select();
        filterPreviewOptions('');
        previewListEl.style.display = 'block';
      });

      previewSearchInput.addEventListener('input', (e) => {
        filterPreviewOptions(e.target.value);
        previewListEl.style.display = 'block';
      });

      if (previewToggleBtn) {
        previewToggleBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const isOpen = previewListEl.style.display === 'block';
          if (isOpen) {
            previewListEl.style.display = 'none';
          } else {
            filterPreviewOptions('');
            previewListEl.style.display = 'block';
            previewSearchInput.focus();
          }
        });
      }

      previewListEl.querySelectorAll('.admin-preview-proctor-option').forEach(opt => {
        opt.addEventListener('click', () => {
          const pid = opt.getAttribute('data-id');
          if (pid) {
            this.activeViewingProctorId = pid;
            this.render();
          }
        });
      });

      document.addEventListener('click', (e) => {
        if (!previewWrap.isConnected) return;
        if (!previewWrap.contains(e.target)) {
          previewListEl.style.display = 'none';
        }
      });
    }

    // การ์ดสถิติ 4 กล่องในหน้าจัดการห้องสอบ (คลิกดูรายละเอียดแต่ละกล่องได้)
    this.root.querySelectorAll('[data-room-kpi]').forEach(card => {
      const handleRoomKpi = () => {
        const nextKpi = card.getAttribute('data-room-kpi') || 'all';
        this.roomKpiFilter = (this.roomKpiFilter === nextKpi && nextKpi !== 'all') ? 'all' : nextKpi;
        this.render();
      };
      card.addEventListener('click', handleRoomKpi);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleRoomKpi();
        }
      });
    });

    // การ์ดสถิติ 4 กล่องในหน้าข้อมูลผู้ดูแลระบบ (กดเพื่อดูข้อมูลแบบพรีวิวในหน้านี้ก่อน ไม่เด้งออกทันที)
    this.root.querySelectorAll('[data-admin-stat]').forEach(card => {
      const handleStatClick = () => {
        const statType = card.getAttribute('data-admin-stat');
        this.adminStatView = (this.adminStatView === statType) ? null : statType;
        this.render();
      };
      card.addEventListener('click', handleStatClick);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleStatClick();
        }
      });
    });

    // ปุ่มปิดกล่องพรีวิวในหน้าข้อมูลผู้ดูแลระบบ
    this.root.querySelectorAll('[data-admin-stat-close]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.adminStatView = null;
        this.render();
      });
    });

    // ปุ่ม "แก้ไข / จัดการ →" ภายในกล่องพรีวิวของหน้าข้อมูลผู้ดูแลระบบ (กดแล้วค่อยเด้งไปหน้านั้นๆ เพื่อแก้ไข)
    this.root.querySelectorAll('[data-admin-goto]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-admin-goto');
        if (target === 'proctors') {
          this.setTab('proctors');
        } else if (target === 'scheduler') {
          this.setTab('scheduler');
        } else if (target === 'swaps') {
          this.adminStatView = null;
          this.render();
          const swapCard = this.root.querySelector('#admin-online-swap-card');
          if (swapCard) {
            swapCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
            swapCard.classList.remove('pool-table-highlight');
            void swapCard.offsetWidth;
            swapCard.classList.add('pool-table-highlight');
          }
        } else if (target === 'admins') {
          if (appState.isHeadAdmin()) {
            this.activeModal = { type: 'modal-admin-roles' };
            this.render();
          } else {
            this.masterDataSubTab = 'proctors';
            this.staffSummaryFilter = 'admin';
            this.setTab('master-data');
          }
        }
      });
    });

    // ปุ่มเชื่อม Telegram บนการ์ดโปรไฟล์อาจารย์ (เปิด modal ตั้งค่าส่วนตัว)
    const tgBadgeBtn = this.root.querySelector('#btn-teacher-telegram-badge');
    if (tgBadgeBtn) {
      tgBadgeBtn.addEventListener('click', () => {
        this.activeModal = { type: 'edit-my-profile' };
        this.render();
      });
    }

    // ปุ่มสร้างลิงก์เชื่อม Telegram (ในหน้าตั้งค่าส่วนตัว & หน้าขอสลับตัว)
    const genTgBtn = this.root.querySelector('#btn-gen-telegram-link');
    if (genTgBtn) {
      genTgBtn.addEventListener('click', async () => {
        const me = appState.getLoggedInProctor();
        const proctorId = me?.id || appState.currentUser?.proctorId || appState.currentUser?.id;
        if (!proctorId) return;
        try {
          const res = await fetch('/api/telegram/link-token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ proctorId })
          }).then(r => r.json());
          if (res.ok) {
            this._telegramLinkInfo = res;
            if (!res.configured) {
              this.showToast('ยังไม่ได้ตั้งค่า TELEGRAM_BOT_TOKEN ใน .env — สร้างรหัส 6 หลักชั่วคราวแล้ว', 'info');
            } else {
              this.showToast('พร้อมเชื่อม Telegram แล้ว — กดปุ่มเปิดแชทบอท หรือพิมพ์รหัส 6 หลักส่งในแชทบอทได้เลย', 'success');
              this._startTelegramLinkAutoPoll(proctorId, this.currentTab === 'my-profile' && appState.isAdmin?.());
            }
            this.render();
          } else {
            this.showToast(res.error || 'สร้างลิงก์ไม่สำเร็จ', 'error');
          }
        } catch (e) {
          this.showToast('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ Telegram ได้', 'error');
        }
      });
    }

    // ปุ่มยกเลิกการเชื่อม Telegram
    const unlinkTgBtn = this.root.querySelector('#btn-unlink-telegram');
    if (unlinkTgBtn) {
      unlinkTgBtn.addEventListener('click', async () => {
        const me = appState.getLoggedInProctor();
        const proctorId = me?.id || appState.currentUser?.proctorId || appState.currentUser?.id;
        if (!proctorId) return;
        await fetch('/api/telegram/unlink', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ proctorId })
        }).catch(() => {});
        this._telegramLinkInfo = null;
        this._telegramLoadedForId = null;
        await this.ensureTelegramStatusLoaded(proctorId, true);
        this.showToast('ยกเลิกการเชื่อมต่อ Telegram แล้ว', 'info');
      });
    }

    this.root.querySelectorAll('.btn-copy-tg-cmd').forEach(btn => {
      btn.addEventListener('click', async () => {
        const cmd = btn.getAttribute('data-cmd') || '';
        if (!cmd) return;
        try {
          await navigator.clipboard.writeText(cmd);
          this.showToast('คัดลอกรหัส 6 หลักแล้ว นำไปวางส่งในแชทบอทได้เลย', 'success');
        } catch (e) {
          this.showToast(`รหัส 6 หลักของคุณ: ${cmd}`, 'info');
        }
      });
    });

    this.root.querySelectorAll('.btn-refresh-tg-status').forEach(btn => {
      btn.addEventListener('click', async () => {
        const me = this.getCurrentProctorProfile?.();
        const proctorId = me?.id || appState.currentUser?.proctorId || appState.currentUser?.id;
        if (!proctorId) return;
        await this.ensureTelegramStatusLoaded(proctorId, true, this.currentTab === 'my-profile' && appState.isAdmin?.());
        if (this._telegramStatus?.linked) {
          this._telegramLinkInfo = null;
          this.showToast('เชื่อมต่อ Telegram สำเร็จแล้ว!', 'success');
          this.render();
        } else {
          this.showToast('กำลังรอรับรหัสจากแชทบอท — พิมพ์เลข 6 หลักส่งให้บอทได้เลย', 'info');
        }
      });
    });

    // สลับโหมด ขอให้มาคุมแทน (replace) vs แลกเวรกัน (swap) + เติมรอบของ B อัตโนมัติ
    const swapModeInput = this.root.querySelector('#input-online-swap-mode');
    const swapModeBtns = this.root.querySelectorAll('.btn-online-swap-mode');
    const targetAssignWrap = this.root.querySelector('#wrap-online-swap-target-assign');
    const targetAssignSelect = this.root.querySelector('#select-online-swap-target-assign');

    const populateTargetAssigns = (targetProctorId) => {
      if (!targetAssignSelect) return;
      if (!targetProctorId) {
        targetAssignSelect.innerHTML = `<option value="">-- กรุณาเลือกอาจารย์ / บุคลากรคู่สลับด้านบนก่อน --</option>`;
        return;
      }
      const sMap = new Map(appState.sessions.map(s => [s.id, s]));
      const rMap = new Map(appState.rooms.map(r => [r.id, r]));
      const list = (appState.assignments && appState.assignments.length > 0 ? appState.assignments : (appState.confirmedAssignments || []))
        .filter(a => String(a.proctorId) === String(targetProctorId))
        .sort((a, b) => {
          const sa = sMap.get(a.sessionId);
          const sb = sMap.get(b.sessionId);
          const ta = sa?.startTime ? new Date(sa.startTime).getTime() : 0;
          const tb = sb?.startTime ? new Date(sb.startTime).getTime() : 0;
          if (ta !== tb) return ta - tb;
          return String(a.sessionId || '').localeCompare(String(b.sessionId || ''), undefined, { numeric: true });
        });
      if (list.length === 0) {
        targetAssignSelect.innerHTML = `<option value="">-- อาจารย์ท่านนี้ยังไม่มีรอบคุมสอบให้แลก --</option>`;
        return;
      }
      targetAssignSelect.innerHTML = list.map(a => {
        const s = sMap.get(a.sessionId);
        const r = rMap.get(a.roomId);
        const val = `${this.escapeHtml(a.sessionId)}|${this.escapeHtml(a.allocationId || '')}|${this.escapeHtml(a.roomId || '')}|${this.escapeHtml(a.role || 'proctor')}`;
        const sName = (s?.name || a.sessionId).replace(/\s*\([^)]*\)/g, '').trim();
        const label = `${this.escapeHtml(a.sessionId)} • ${this.escapeHtml(sName)} (${formatThaiDate(s?.date || '')}) ห้อง ${this.escapeHtml(r?.roomCode || r?.name || a.roomId || 'สำรอง')}`;
        return `<option value="${val}">${label}</option>`;
      }).join('');
    };

    const targetLabelEl = this.root.querySelector('#label-online-swap-target');
    if (swapModeInput && swapModeBtns.length > 0 && targetAssignWrap) {
      swapModeBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const mode = btn.getAttribute('data-swap-mode') === 'swap' ? 'swap' : 'replace';
          swapModeInput.value = mode;
          swapModeBtns.forEach(b => b.classList.toggle('is-active', b === btn));
          targetAssignWrap.style.display = mode === 'swap' ? 'block' : 'none';
          if (targetLabelEl) {
            targetLabelEl.textContent = mode === 'swap'
              ? 'เลือกอาจารย์ / บุคลากรคู่สลับ'
              : 'เลือกอาจารย์ / บุคลากรผู้ปฏิบัติหน้าที่แทน';
          }
          if (mode === 'swap') {
            populateTargetAssigns(this.root.querySelector('#select-online-swap-target')?.value || '');
          }
        });
      });
    }

    // ช่องพิมพ์ค้นหาและเลือกรายชื่ออาจารย์/บุคลากร (B) แบบ Autocomplete ในหน้าต่างขอสลับตัวออนไลน์
    const swapTargetWrap = this.root.querySelector('#wrap-online-swap-target-autocomplete');
    const swapTargetSearch = this.root.querySelector('#input-online-swap-target-search');
    const swapTargetCloseBtn = this.root.querySelector('#btn-close-swap-target-list');
    const swapTargetHidden = this.root.querySelector('#select-online-swap-target');
    const swapTargetBox = this.root.querySelector('#online-swap-target-suggestions');
    const swapTargetEmpty = this.root.querySelector('#online-swap-target-empty');
    if (swapTargetSearch && swapTargetHidden && swapTargetBox) {
      const optionBtns = Array.from(swapTargetBox.querySelectorAll('.online-swap-target-option'));
      const closeSuggestions = () => {
        swapTargetBox.style.display = 'none';
        if (swapTargetCloseBtn) swapTargetCloseBtn.style.display = 'none';
      };
      const filterAndShowOptions = () => {
        const kw = swapTargetSearch.value.trim().toLowerCase();
        const scored = [];
        optionBtns.forEach(btn => {
          const haystack = btn.getAttribute('data-search') || '';
          const label = (btn.getAttribute('data-label') || '').toLowerCase();
          if (!kw || haystack.includes(kw)) {
            const rank = kw && label.startsWith(kw) ? 0 : 1;
            scored.push({ btn, rank });
          } else {
            btn.style.display = 'none';
          }
        });
        scored.sort((a, b) => a.rank - b.rank);
        scored.forEach(({ btn }) => {
          btn.style.display = 'block';
          swapTargetBox.appendChild(btn);
        });
        if (swapTargetEmpty) {
          swapTargetBox.appendChild(swapTargetEmpty);
          swapTargetEmpty.style.display = scored.length === 0 ? 'block' : 'none';
        }
        swapTargetBox.style.display = 'block';
        if (swapTargetCloseBtn) swapTargetCloseBtn.style.display = 'inline-flex';
      };

      swapTargetSearch.addEventListener('focus', filterAndShowOptions);
      swapTargetSearch.addEventListener('input', () => {
        swapTargetHidden.value = '';
        populateTargetAssigns('');
        filterAndShowOptions();
      });

      if (swapTargetCloseBtn) {
        swapTargetCloseBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          closeSuggestions();
        });
      }

      const modalEl = this.root.querySelector('.modal-content');
      if (modalEl) {
        modalEl.addEventListener('click', (e) => {
          if (swapTargetWrap && !swapTargetWrap.contains(e.target)) {
            closeSuggestions();
          }
        });
      }

      optionBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const chosenId = btn.getAttribute('data-id') || '';
          swapTargetHidden.value = chosenId;
          swapTargetSearch.value = btn.getAttribute('data-label') || '';
          closeSuggestions();
          populateTargetAssigns(chosenId);
        });
      });
    }

    // ช่องวาดลายมือชื่อผู้ขอเปลี่ยนตัว (A) ในหน้าต่างขอสลับตัวออนไลน์
    const sigCanvasA = this.root.querySelector('#canvas-swap-sig-a');
    let sigAHasInk = false;
    if (sigCanvasA) {
      const ctxA = sigCanvasA.getContext('2d');
      const rectA = sigCanvasA.getBoundingClientRect();
      const dprA = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
      sigCanvasA.width = Math.max(300, Math.floor((rectA.width || 480) * dprA));
      sigCanvasA.height = Math.floor(115 * dprA);
      ctxA.setTransform(dprA, 0, 0, dprA, 0, 0);
      ctxA.lineWidth = 2.2;
      ctxA.lineCap = 'round';
      ctxA.lineJoin = 'round';
      ctxA.strokeStyle = '#0F172A';
      let drawingA = false;
      const getPosA = (ev) => {
        const r = sigCanvasA.getBoundingClientRect();
        const pt = ev.touches ? ev.touches[0] : ev;
        return { x: pt.clientX - r.left, y: pt.clientY - r.top };
      };
      sigCanvasA.addEventListener('pointerdown', (ev) => {
        drawingA = true;
        sigAHasInk = true;
        const p = getPosA(ev);
        ctxA.beginPath();
        ctxA.moveTo(p.x, p.y);
        ev.preventDefault();
      });
      sigCanvasA.addEventListener('pointermove', (ev) => {
        if (!drawingA) return;
        const p = getPosA(ev);
        ctxA.lineTo(p.x, p.y);
        ctxA.stroke();
        ev.preventDefault();
      });
      const stopDrawA = () => { drawingA = false; };
      sigCanvasA.addEventListener('pointerup', stopDrawA);
      sigCanvasA.addEventListener('pointerleave', stopDrawA);

      const clearSigABtn = this.root.querySelector('#btn-clear-swap-sig-a');
      if (clearSigABtn) {
        clearSigABtn.addEventListener('click', () => {
          ctxA.clearRect(0, 0, sigCanvasA.width, sigCanvasA.height);
          sigAHasInk = false;
        });
      }

      const fileSigAInp = this.root.querySelector('#file-swap-sig-a');
      if (fileSigAInp) {
        fileSigAInp.addEventListener('change', (ev) => {
          const file = ev.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            const img = new Image();
            img.onload = () => {
              const cssW = sigCanvasA.getBoundingClientRect().width || 480;
              const cssH = 115;
              const pad = 8;
              const scale = Math.min((cssW - pad * 2) / img.width, (cssH - pad * 2) / img.height);
              const drawW = Math.max(1, img.width * scale);
              const drawH = Math.max(1, img.height * scale);
              const off = document.createElement('canvas');
              off.width = Math.max(1, Math.round(drawW * 2));
              off.height = Math.max(1, Math.round(drawH * 2));
              const octx = off.getContext('2d');
              octx.drawImage(img, 0, 0, off.width, off.height);
              try {
                const imgData = octx.getImageData(0, 0, off.width, off.height);
                const d = imgData.data;
                for (let i = 0; i < d.length; i += 4) {
                  if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) d[i + 3] = 0;
                }
                octx.putImageData(imgData, 0, 0);
              } catch (e) {}
              ctxA.clearRect(0, 0, sigCanvasA.width, sigCanvasA.height);
              ctxA.drawImage(off, (cssW - drawW) / 2, (cssH - drawH) / 2, drawW, drawH);
              sigAHasInk = true;
            };
            img.src = reader.result;
          };
          reader.readAsDataURL(file);
          ev.target.value = '';
        });
      }
    }

    // ส่งคำขอเปลี่ยนตัวออนไลน์ (อาจารย์ A -> B -> ผู้อนุมัติ)
    const onlineSwapForm = this.root.querySelector('#form-online-swap-request');
    if (onlineSwapForm) {
      onlineSwapForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const me = appState.getLoggedInProctor();
        const requesterId = me?.id || appState.currentUser?.proctorId;
        const swapMode = swapModeInput?.value === 'swap' ? 'swap' : 'replace';
        const assignVal = this.root.querySelector('#select-online-swap-assign')?.value || '';
        const targetAssignVal = targetAssignSelect?.value || '';
        const targetId = this.root.querySelector('#select-online-swap-target')?.value || '';
        const reason = this.root.querySelector('#input-online-swap-reason')?.value?.trim() || '';
        if (!requesterId || !assignVal || !targetId) {
          this.showToast('กรุณาเลือกรอบคุมสอบและผู้ปฏิบัติหน้าที่แทนให้ครบถ้วน', 'warning');
          return;
        }
        if (swapMode === 'swap' && !targetAssignVal) {
          this.showToast('กรุณาเลือกรอบคุมสอบของอาจารย์ (B) ที่ต้องการแลกเวรด้วย', 'warning');
          return;
        }
        if (sigCanvasA && !sigAHasInk) {
          this.showToast('กรุณาลงลายมือชื่อผู้ขอเปลี่ยนตัว (A) ในกรอบก่อนส่งคำขอ', 'warning');
          return;
        }
        const signatureA = (sigCanvasA && sigAHasInk) ? sigCanvasA.toDataURL('image/png') : '';
        const [sessionId, allocationId, roomId, role] = assignVal.split('|');
        const [targetSessionId, targetAllocationId, targetRoomId, targetRole] = targetAssignVal ? targetAssignVal.split('|') : ['', '', '', ''];
        try {
          const res = await fetch('/api/swap-requests', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              requesterId, targetId, sessionId, allocationId, roomId, role, reason,
              swapMode, targetSessionId, targetAllocationId, targetRoomId, targetRole,
              signatureA
            })
          }).then(r => r.json());
          if (res.ok) {
            this.activeModal = null;
            if (typeof document !== 'undefined') document.body.style.overflow = '';
            this.currentTab = 'my-profile';
            this.showToast('ลงนามและส่งคำขอเรียบร้อยแล้ว — แสดงสถานะล่าสุดที่หน้าหลัก', 'success');
            this._telegramLoadedForId = null;
            await this.ensureTelegramStatusLoaded(requesterId, true);
            this.render();
          } else {
            this.showToast(res.error || 'ส่งคำขอไม่สำเร็จ', 'error');
          }
        } catch (err) {
          this.showToast('ไม่สามารถส่งคำขอเปลี่ยนตัวได้', 'error');
        }
      });
    }

    const openSwapFromCardBtn = this.root.querySelector('#btn-open-online-swap-from-card');
    if (openSwapFromCardBtn) {
      openSwapFromCardBtn.addEventListener('click', () => {
        this.activeModal = 'online-swap';
        this.render();
      });
    }

    // ปุ่มตอบรับ / ปฏิเสธ / ยกเลิกคำขอเปลี่ยนตัว
    this.root.querySelectorAll('[data-swap-action]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const action = btn.getAttribute('data-swap-action');
        const requestId = btn.getAttribute('data-swap-id');
        const me = appState.getLoggedInProctor();
        const actorProctorId = me?.id || appState.currentUser?.proctorId || null;
        try {
          const res = await fetch('/api/swap-requests/action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action, requestId, actorProctorId, isAdmin: appState.isAdmin() })
          }).then(r => r.json());
          if (res.ok) {
            this.showToast('ดำเนินการคำขอเปลี่ยนตัวเรียบร้อยแล้ว', 'success');
            this._telegramLoadedForId = null;
            await this.ensureTelegramStatusLoaded(actorProctorId || appState.currentUser?.id, true, appState.isAdmin());
            if (res.status === 'APPROVED') {
              await appState.syncWithServer(true);
            }
          } else {
            this.showToast(res.message || 'ไม่สามารถดำเนินการได้', 'error');
          }
        } catch (err) {
          this.showToast('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์', 'error');
        }
      });
    });
  }

  renderTelegramLinkBoxHtml(linkInfo, accentColor = '#3B1F54') {
    if (!linkInfo?.deepLink) return '';
    const botTag = linkInfo.botUsername ? `@${linkInfo.botUsername}` : 'บอทศูนย์สอบ ETMS';
    const pin = String(linkInfo.token || '');
    return `
      <div style="background: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 10px; padding: 12px 14px; font-size: 12.5px; display: flex; flex-direction: column; gap: 10px;">
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
          <div style="display: flex; flex-direction: column; gap: 2px;">
            <span style="font-weight: 700; color: var(--text-main);">วิธีที่ 1: กดปุ่มเพื่อเปิดแชทบอท <span style="color: ${accentColor};">${this.escapeHtml(botTag)}</span> แล้วกด <b>Start</b></span>
            <span style="font-size: 11.5px; color: var(--text-muted);">*(ระบบกำลังรอตรวจการเชื่อมต่อให้อัตโนมัติ ไม่ต้องรีเฟรชหน้าเว็บ)*</span>
          </div>
          <a href="${this.escapeHtml(linkInfo.deepLink)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm" style="font-size: 12.5px; font-weight: 700; background: ${accentColor}; border-color: ${accentColor};">
            เปิดแชท ${this.escapeHtml(botTag)} ↗
          </a>
        </div>
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; border-top: 1px dashed #E2E8F0; padding-top: 9px;">
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
            <span style="color: var(--text-muted); font-size: 12px;">วิธีที่ 2: พิมพ์รหัส 6 หลักนี้ส่งในแชทบอท ${this.escapeHtml(botTag)}:</span>
            <code style="background: #F1F5F9; border: 1px solid #CBD5E1; padding: 4px 12px; border-radius: 6px; font-size: 16px; font-weight: 800; letter-spacing: 3px; color: ${accentColor}; user-select: all;">${this.escapeHtml(pin)}</code>
          </div>
          <div style="display: flex; align-items: center; gap: 6px;">
            <button type="button" class="btn btn-secondary btn-sm btn-copy-tg-cmd" data-cmd="${this.escapeHtml(pin)}" style="font-size: 11.5px; padding: 4px 10px;">คัดลอกรหัส</button>
            <button type="button" class="btn btn-secondary btn-sm btn-refresh-tg-status" style="font-size: 11.5px; padding: 4px 10px;">เช็กสถานะ</button>
          </div>
        </div>
      </div>
    `;
  }

  _startTelegramLinkAutoPoll(proctorId, isAdminView = false) {
    if (this._tgPollTimer) {
      clearInterval(this._tgPollTimer);
      this._tgPollTimer = null;
    }
    let attempts = 0;
    this._tgPollTimer = setInterval(async () => {
      attempts += 1;
      if (attempts > 60 || !this._telegramLinkInfo || !appState.currentUser) {
        clearInterval(this._tgPollTimer);
        this._tgPollTimer = null;
        return;
      }
      try {
        const res = await fetch(`/api/telegram/status?proctorId=${encodeURIComponent(String(proctorId))}`).then(r => r.json());
        if (res?.ok && res.linked) {
          clearInterval(this._tgPollTimer);
          this._tgPollTimer = null;
          this._telegramStatus = res;
          this._telegramLinkInfo = null;
          await this.ensureTelegramStatusLoaded(proctorId, true, isAdminView);
          this.showToast('เชื่อมต่อ Telegram สำเร็จแล้ว!', 'success');
          this.render();
        }
      } catch (e) {}
    }, 2500);
  }

  async ensureTelegramStatusLoaded(proctorId, force = false, isAdminView = false) {
    if (!proctorId || typeof fetch !== 'function') return;
    const key = `${proctorId}:${isAdminView ? 'admin' : 'user'}`;
    if (!force && this._telegramLoadedForId === key) return;
    this._telegramLoadedForId = key;
    try {
      const reqUrl = isAdminView
        ? '/api/swap-requests?admin=1'
        : `/api/swap-requests?proctorId=${encodeURIComponent(String(proctorId))}`;
      const [tgRes, reqRes] = await Promise.all([
        fetch(`/api/telegram/status?proctorId=${encodeURIComponent(String(proctorId))}`).then(r => r.json()),
        fetch(reqUrl).then(r => r.json())
      ]);
      if (tgRes?.ok) this._telegramStatus = tgRes;
      if (reqRes?.ok && Array.isArray(reqRes.requests)) this._swapRequests = reqRes.requests;
      this.render();
    } catch (e) {}
  }

  async ensurePythonAnalyticsLoaded(force = false, analyticsKey = null) {
    if (typeof fetch !== 'function') return;
    if (!force && this._pythonAnalytics && (!analyticsKey || this._pythonAnalyticsKey === analyticsKey)) return;
    if (this._pythonAnalyticsLoading) return;
    this._pythonAnalyticsLoading = true;
    if (analyticsKey) this._pythonAnalyticsKey = analyticsKey;
    try {
      const res = await fetch('/api/analytics/workload').then(r => r.json());
      if (res?.ok) {
        this._pythonAnalytics = res;
      }
    } catch (e) {}
    finally {
      this._pythonAnalyticsLoading = false;
      this.render();
    }
  }

  // อัปเดตรายชื่อตัวแทนในกล่องลากะทันหัน
  updateSuddenLeaveCandidates() {
    const sId = this.root.querySelector('#select-leave-session')?.value;
    const pId = this.root.querySelector('#select-leave-proctor')?.value;
    const box = this.root.querySelector('#substitute-candidates-box');
    if (!sId || !pId || !box) return;

    const targetAssign = appState.assignments.find(a => a.sessionId === sId && a.proctorId === pId);
    const targetRole = targetAssign?.role || 'proctor';
    const targetAllocId = targetAssign?.allocationId || null;
    const candidates = appState.getRecommendedSubstitutes(sId, targetAllocId, targetRole, pId).filter(c => c.allowed);
    if (candidates.length === 0) {
      box.innerHTML = `<div style="color: var(--danger-500); font-size: 13px;">ไม่มี${targetRole === 'chief' ? 'หัวหน้าห้อง (อาจารย์/Chief) ' : 'ผู้คุมสำรองหรือผู้คุม'}ที่ว่างตรงเกณฑ์ในรอบนี้</div>`;
      return;
    }

    box.innerHTML = candidates.slice(0, 4).map(c => `
      <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: var(--radius-sm);">
        <div>
          <strong style="font-size: 13px;">${c.proctor.firstName} ${c.proctor.lastName}</strong>
          <span style="font-size: 11px; color: ${c.isReserve ? 'var(--success-500)' : 'var(--text-muted)'}; font-weight: ${c.isReserve ? '700' : 'normal'};">
            ${c.reason}
          </span>
        </div>
        <button class="btn btn-primary btn-sm" data-action="confirm-substitute" data-sub-id="${c.proctor.id}">
          ส่งเข้าแทนทันที
        </button>
      </div>
    `).join('');

    box.querySelectorAll('[data-action="confirm-substitute"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const subId = btn.getAttribute('data-sub-id');
        const reason = this.root.querySelector('#input-leave-reason')?.value;
        appState.handleSuddenLeave(pId, sId, subId, reason);
        this.activeModal = null;
        this.render();
      });
    });
  }

  // รัน Solver พร้อมฟีดแบ็กความคืบหน้า (จัดเข้าสู่ฉบับร่างก่อน — ต้องกดยืนยันตารางเพื่อส่งขึ้นแดชบอร์ด)
  async clearOnlineSwapHistoryOnServer() {
    this._swapRequests = [];
    this._telegramLoadedForId = null;
    if (typeof fetch !== 'function') return;
    try {
      await fetch('/api/swap-requests/clear', { method: 'POST' });
    } catch (e) {}
  }

  showOfficialNotice(options = {}) {
    this.activeModal = {
      type: 'official-notice',
      data: options
    };
    this.render();
  }

  showOfficialAlert(message, options = {}) {
    if (typeof document === 'undefined') return Promise.resolve();
    const rawMsg = String(message ?? '').trim();
    const isErr = options.variant === 'error' || /ไม่สามารถ|ไม่พบ|ผิดพลาด|ล้มเหลว|ห้าม/.test(rawMsg);
    const isWarn = !isErr && (options.variant === 'warning' || /กรุณา|ยังไม่มี|ไม่มีข้อมูล|ซ้ำ/.test(rawMsg));
    const accentColor = isErr ? '#DC2626' : (isWarn ? '#D97706' : '#059669');
    const headerBg = isErr ? 'rgba(220, 38, 38, 0.08)' : (isWarn ? 'rgba(217, 119, 6, 0.08)' : 'rgba(5, 150, 105, 0.08)');
    const title = options.title || (isErr ? 'แจ้งเตือนข้อผิดพลาด' : (isWarn ? 'แจ้งเตือนจากระบบ' : 'แจ้งผลการดำเนินการ'));

    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'modal-overlay';
      overlay.style.zIndex = '99999';
      overlay.innerHTML = `
        <div class="modal-content" style="max-width: 470px; padding: 0; overflow: hidden;">
          <div style="padding: 15px 20px; background: ${headerBg}; border-bottom: 1px solid var(--border-subtle); display: flex; align-items: center; justify-content: space-between; gap: 12px;">
            <div style="display: flex; align-items: center; gap: 10px;">
              <div style="width: 34px; height: 34px; border-radius: 50%; background: ${accentColor}; color: #FFFFFF; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;">
                ${isErr ? icon('close', 16) : (isWarn ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="6" x2="12" y2="14"></line><circle cx="12" cy="18.5" r="1.2" fill="currentColor" stroke="none"></circle></svg>' : icon('check', 16))}
              </div>
              <div>
                <div style="font-size: 15px; font-weight: 800; color: var(--text-main);">${this.escapeHtml(title)}</div>
                <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 1px;">ระบบบริหารจัดการศูนย์สอบ ETMS มหาวิทยาลัยราชภัฏบุรีรัมย์</div>
              </div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm js-official-close" aria-label="ปิด">${icon('close', 14)}</button>
          </div>
          <div class="modal-body" style="padding: 18px 20px; display: flex; flex-direction: column; gap: 16px;">
            <div style="font-size: 13.5px; line-height: 1.65; color: var(--text-main); white-space: pre-line;">${this.escapeHtml(rawMsg)}</div>
            <div style="display: flex; justify-content: flex-end;">
              <button type="button" class="btn btn-primary btn-sm js-official-ok" style="min-width: 104px; font-weight: 700; background: #3B1F54; border-color: #3B1F54;">ตกลง</button>
            </div>
          </div>
        </div>
      `;
      const cleanup = () => {
        document.removeEventListener('keydown', onKey);
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        resolve();
      };
      const onKey = (ev) => { if (ev.key === 'Escape' || ev.key === 'Enter') cleanup(); };
      overlay.querySelector('.js-official-ok')?.addEventListener('click', cleanup);
      overlay.querySelector('.js-official-close')?.addEventListener('click', cleanup);
      overlay.addEventListener('click', (ev) => { if (ev.target === overlay) cleanup(); });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(overlay);
      overlay.querySelector('.js-official-ok')?.focus();
    });
  }

  showOfficialConfirm(message, options = {}) {
    if (typeof document === 'undefined') return Promise.resolve(false);
    const rawMsg = String(message ?? '').trim();
    const isDanger = options.variant === 'danger' || /ล้าง|ลบ|ยกเลิก|รีเซ็ต|ถอด|เอา.*ออก/.test(rawMsg);
    const accentColor = isDanger ? '#DC2626' : '#3B1F54';
    const headerBg = isDanger ? 'rgba(220, 38, 38, 0.08)' : 'rgba(59, 31, 84, 0.08)';
    const title = options.title || (isDanger ? 'ยืนยันการดำเนินการ' : 'ยืนยันคำสั่ง');
    const confirmLabel = options.confirmText || (isDanger ? 'ยืนยันดำเนินการ' : 'ยืนยัน');
    const cancelLabel = options.cancelText || 'ยกเลิก';

    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'modal-overlay';
      overlay.style.zIndex = '99999';
      overlay.innerHTML = `
        <div class="modal-content" style="max-width: 480px; padding: 0; overflow: hidden;">
          <div style="padding: 15px 20px; background: ${headerBg}; border-bottom: 1px solid var(--border-subtle); display: flex; align-items: center; justify-content: space-between; gap: 12px;">
            <div style="display: flex; align-items: center; gap: 10px;">
              <div style="width: 34px; height: 34px; border-radius: 50%; background: ${accentColor}; color: #FFFFFF; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="6" x2="12" y2="14"></line><circle cx="12" cy="18.5" r="1.2" fill="currentColor" stroke="none"></circle></svg>
              </div>
              <div>
                <div style="font-size: 15px; font-weight: 800; color: var(--text-main);">${this.escapeHtml(title)}</div>
                <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 1px;">ระบบบริหารจัดการศูนย์สอบ ETMS มหาวิทยาลัยราชภัฏบุรีรัมย์</div>
              </div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm js-official-cancel" aria-label="ปิด">${icon('close', 14)}</button>
          </div>
          <div class="modal-body" style="padding: 18px 20px; display: flex; flex-direction: column; gap: 16px;">
            <div style="font-size: 13.5px; line-height: 1.65; color: var(--text-main); white-space: pre-line;">${this.escapeHtml(rawMsg)}</div>
            <div style="display: flex; justify-content: flex-end; gap: 8px;">
              <button type="button" class="btn btn-secondary btn-sm js-official-cancel" style="min-width: 92px; font-weight: 600;">${this.escapeHtml(cancelLabel)}</button>
              <button type="button" class="btn btn-primary btn-sm js-official-confirm" style="min-width: 118px; font-weight: 700; background: ${accentColor}; border-color: ${accentColor};">${this.escapeHtml(confirmLabel)}</button>
            </div>
          </div>
        </div>
      `;
      const finish = (val) => {
        document.removeEventListener('keydown', onKey);
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        resolve(val);
      };
      const onKey = (ev) => { if (ev.key === 'Escape') finish(false); };
      overlay.querySelector('.js-official-confirm')?.addEventListener('click', () => finish(true));
      overlay.querySelectorAll('.js-official-cancel').forEach(btn => btn.addEventListener('click', () => finish(false)));
      overlay.addEventListener('click', (ev) => { if (ev.target === overlay) finish(false); });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(overlay);
      overlay.querySelector('.js-official-confirm')?.focus();
    });
  }

  async runSolverWithFeedback(navigateToScheduler = false) {
    const res = appState.runAutoSchedule();
    if (res.success) {
      this.clearOnlineSwapHistoryOnServer();
      if (navigateToScheduler && this.currentTab !== 'scheduler') {
        this.setTab('scheduler');
      }
      const extraMsg = res.autoGeneratedNotice
        ? 'ระบบได้สร้างรายชื่ออาจารย์และบุคลากรผู้คุมสอบเพิ่มเติมให้เพียงพอกับ 10 ห้องสอบ CBT อัตโนมัติ\n\n'
        : '';
      this.showToast(`จัดตารางฉบับร่างสำเร็จ (${res.assignments.length} ตำแหน่ง) — กรุณากดยืนยันตารางสอบเพื่อส่งขึ้นแดชบอร์ด`, 'info');
      this.showOfficialNotice({
        variant: 'success',
        title: 'จัดตารางผู้คุมสอบอัตโนมัติเรียบร้อยแล้ว',
        subtitle: 'ศูนย์สอบมาตรฐานวิชาการและดิจิทัล มหาวิทยาลัยราชภัฏบุรีรัมย์',
        metrics: [
          { label: 'จำนวนตำแหน่งที่จัดได้', value: `${res.assignments.length} ตำแหน่ง`, color: '#059669' },
          { label: 'เวลาประมวลผล', value: `${res.durationMs} ms` },
          { label: 'คะแนนคุณภาพ', value: `${res.qualityScore}/100`, color: '#3B1F54' }
        ],
        message: `${extraMsg}ระบบได้จัดสรรกรรมการกำกับห้องสอบครบทั้ง 10 ห้องสอบ ตามกฎข้อบังคับ H1–H10 เรียบร้อยแล้ว`,
        note: 'ขั้นตอนถัดไป: ตรวจสอบรายละเอียดในหน้าจัดตาราง และกดปุ่ม "ยืนยันตารางสอบ (ส่งขึ้นแดชบอร์ด)" เพื่อเผยแพร่ข้อมูลจริง'
      });
    } else {
      if (await this.showOfficialConfirm(`ยังขาดผู้คุมสอบอีก ${res.missingSlots || 'บาง'} ตำแหน่ง\n\nต้องการให้ระบบสร้างรายชื่อผู้คุมสอบเพิ่มเติมอัตโนมัติ 80 ท่าน เพื่อจัดตารางให้เสร็จสมบูรณ์เลยหรือไม่?`)) {
        appState.autoGenerateSufficientProctors(80);
        const retry = appState.runAutoSchedule();
        if (retry.success) {
          this.clearOnlineSwapHistoryOnServer();
          if (navigateToScheduler && this.currentTab !== 'scheduler') {
            this.setTab('scheduler');
          }
          this.showToast(`จัดตารางฉบับร่างสำเร็จ (${retry.assignments.length} ตำแหน่ง) — กรุณากดยืนยันตารางสอบเพื่อส่งขึ้นแดชบอร์ด`, 'info');
          this.showOfficialNotice({
            variant: 'success',
            title: 'จัดสรรบุคลากรและสร้างตารางสอบเรียบร้อยแล้ว',
            subtitle: 'ศูนย์สอบมาตรฐานวิชาการและดิจิทัล มหาวิทยาลัยราชภัฏบุรีรัมย์',
            metrics: [
              { label: 'จำนวนตำแหน่งที่จัดได้', value: `${retry.assignments.length} ตำแหน่ง`, color: '#059669' },
              { label: 'สถานะ', value: 'ฉบับร่างพร้อมยืนยัน', color: '#3B1F54' }
            ],
            note: 'ขั้นตอนถัดไป: ตรวจสอบรายละเอียดในหน้าจัดตาราง และกดปุ่ม "ยืนยันตารางสอบ (ส่งขึ้นแดชบอร์ด)" เพื่อยืนยันการใช้งานจริง'
          });
          return;
        }
      }
      this.showOfficialNotice({
        variant: 'error',
        title: 'ไม่สามารถจัดตารางได้ครบทุกห้องสอบ',
        subtitle: 'กรุณาตรวจสอบจำนวนบุคลากรและข้อจำกัดของรอบสอบ',
        message: res.errorMessage || 'ข้อมูลผู้คุมสอบไม่เพียงพอต่อการจัดตาราง',
        note: `คำแนะนำ: ${res.diagnostic?.recommendation || 'กรุณาลองปรับเพิ่มผู้คุมสอบหรือขยายโควต้า'}`
      });
    }
  }

  // จัดการเหตุการณ์ในแถบหัวเรื่องมหาวิทยาลัย (นำทางกลับหน้าหลักระบบภายในหลังล็อกอิน)
  attachUniversityAndVisitorEvents() {
    const goHome = (e) => {
      if (e) e.preventDefault();
      if (!appState.isAuthenticated()) return;
      this.setTab(appState.isAdmin() ? 'dashboard' : 'my-profile');
    };

    const uniHome = this.root.querySelector('#btn-uni-home');
    if (uniHome) uniHome.addEventListener('click', goHome);

    const sidebarBrand = this.root.querySelector('#btn-sidebar-brand');
    if (sidebarBrand) {
      sidebarBrand.addEventListener('click', (e) => {
        if (e.target.closest('#btn-close-mobile-sidebar')) return;
        goHome(e);
      });
    }
  }

  // จัดการการขยาย/หุบ Sidebar พร้อม Hover Intent, Delay, Push/Overlay Sync และ Resize Event
  attachSidebarController() {
    const sidebar = this.root.querySelector('#app-sidebar');
    const rail = this.root.querySelector('#sidebar-rail');
    const container = this.root.querySelector('#app-container');
    if (!sidebar || !rail || !container) return;

    const displayMode = container.getAttribute('data-sidebar-display-mode') || 'auto';
    if (displayMode === 'pinned') return; // ในโหมดแสดงเต็มตลอด ให้คงสถานะกางไว้ตลอด

    let hoverIntentTimer = null;
    let leaveTimer = null;
    const HOVER_INTENT_MS = 130; // 120-150ms hover intent
    const LEAVE_DELAY_MS = 200;  // 200ms delay on mouse leave

    const expandSidebar = () => {
      if (leaveTimer) {
        clearTimeout(leaveTimer);
        leaveTimer = null;
      }
      sidebar.style.willChange = 'width';
      rail.style.willChange = 'width, flex-basis';
      container.classList.add('sidebar-is-expanded');
      rail.classList.add('is-expanded');
      sidebar.classList.add('is-expanded');
    };

    const collapseSidebar = () => {
      if (hoverIntentTimer) {
        clearTimeout(hoverIntentTimer);
        hoverIntentTimer = null;
      }
      sidebar.style.willChange = 'width';
      rail.style.willChange = 'width, flex-basis';
      container.classList.remove('sidebar-is-expanded');
      rail.classList.remove('is-expanded');
      sidebar.classList.remove('is-expanded');
    };

    sidebar.addEventListener('mouseenter', () => {
      if (leaveTimer) {
        clearTimeout(leaveTimer);
        leaveTimer = null;
      }
      if (!sidebar.classList.contains('is-expanded')) {
        hoverIntentTimer = setTimeout(() => {
          expandSidebar();
        }, HOVER_INTENT_MS);
      }
    });

    sidebar.addEventListener('mouseleave', () => {
      if (hoverIntentTimer) {
        clearTimeout(hoverIntentTimer);
        hoverIntentTimer = null;
      }
      // หากมี keyboard focus อยู่ใน sidebar ไม่ต้องหุบ
      if (sidebar.matches(':focus-within')) return;
      leaveTimer = setTimeout(() => {
        collapseSidebar();
      }, LEAVE_DELAY_MS);
    });

    // Keyboard Tab focus-within
    sidebar.addEventListener('focusin', () => {
      if (leaveTimer) {
        clearTimeout(leaveTimer);
        leaveTimer = null;
      }
      expandSidebar();
    });

    sidebar.addEventListener('focusout', () => {
      setTimeout(() => {
        if (!sidebar.contains(document.activeElement)) {
          collapseSidebar();
        }
      }, 50);
    });

    // เมื่ออนิเมชันความกว้างจบ ให้ล้าง will-change และสั่ง resize หน้าจอเพื่อให้อัปเดตกราฟ/canvas ครั้งเดียว
    sidebar.addEventListener('transitionend', (e) => {
      if (e.target === sidebar && e.propertyName === 'width') {
        sidebar.style.willChange = 'auto';
        rail.style.willChange = 'auto';
        window.dispatchEvent(new Event('resize'));
      }
    });
  }

  showToast(message, type = 'info') {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast-item toast-${type}`;
    const iconHtml = type === 'success' ? icon('check-circle', 16) : (type === 'error' ? icon('alert-circle', 16) : (type === 'warning' ? icon('alert-triangle', 16) : icon('info', 16)));
    toast.innerHTML = `
      <div style="display: flex; align-items: center; gap: 8px;">
        <span style="display: inline-flex; align-items: center;">${iconHtml}</span>
        <span>${message}</span>
      </div>
      <button style="background:none; border:none; color:inherit; display:inline-flex; align-items:center; cursor:pointer; opacity:0.8; margin-left: 8px; padding:0;" onclick="this.parentElement.remove()" aria-label="ปิด">${icon('close', 14)}</button>
    `;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px) scale(0.95)';
      setTimeout(() => toast.remove(), 300);
    }, 3800);
  }
}

// === Module: src/main.js ===
/**
 * Main Application Entry Point
 */
