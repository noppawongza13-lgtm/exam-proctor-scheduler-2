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
  renderFloor1Blueprint,
  renderFloor2Blueprint,
  renderNonExamRoomModal,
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

import { installProfileViews } from './views/profile-views.js';
import { installDashboardViews } from './views/dashboard-views.js';
import { installSchedulerViews } from './views/scheduler-views.js';
import { installProctorsViews } from './views/proctors-views.js';
import { installRoomsViews } from './views/rooms-views.js';
import { installMasterDataViews } from './views/master-data-views.js';
import { installToolsAndSettingsViews } from './views/tools-and-settings-views.js';
import { installCheckinViews } from './views/checkin-views.js';
import { installModalsRender } from './views/modals-render.js';
import { installEventsCoreRooms } from './views/events-core-rooms.js';
import { installEventsSchedulerProctors } from './views/events-scheduler-proctors.js';
import { installEventsModalsProfile } from './views/events-modals-profile.js';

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
    this.checkinSessionId = null;
    this._checkinsList = [];
    this._checkinsLoadedAt = 0;
    this._checkinsFingerprint = '';
    this._checkinsFetching = false;
    this._checkinPollTimer = null;
    this._checkinBroadcastResult = null;
    this._checkinBroadcasting = false;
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
    if (this.currentTab === 'checkin' && appState.isExamDayCheckinEnabled()) {
      this._startCheckinLivePoll();
    } else {
      this._stopCheckinLivePoll();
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
      const adminOnlyTabs = ['dashboard', 'scheduler', 'checkin', 'proctors', 'rooms', 'rooms-overview', 'master-data', 'what-if', 'versions', 'audit', 'settings', 'tests'];
      if (adminOnlyTabs.includes(this.currentTab)) {
        this.currentTab = 'my-profile';
      }
    }

    // หากผู้ดูแลระบบปิดฟีเจอร์เช็คอินวันสอบจริง ให้ย้ายออกจากหน้า checkin อัตโนมัติ
    if (this.currentTab === 'checkin' && !appState.isExamDayCheckinEnabled()) {
      this._stopCheckinLivePoll();
      this.currentTab = 'dashboard';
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
                  ${appState.isExamDayCheckinEnabled() ? `
                    <li class="nav-item ${this.currentTab === 'checkin' ? 'active' : ''}" data-tab="checkin" title="เช็คอินวันสอบจริง">
                      <span class="icon" aria-hidden="true">${this.svgIcon('check-circle')}</span>
                      <span>เช็คอินวันสอบจริง</span>
                    </li>
                  ` : ''}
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
              <button type="button" class="admin-bottom-nav-item ${['checkin', 'rooms', 'master-data', 'export-print', 'settings', 'audit', 'tests'].includes(this.currentTab) ? 'active' : ''}" id="btn-admin-bottom-more">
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
      case 'checkin': return 'เช็คอินวันสอบจริง (Live Exam-Day Check-in)';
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
      case 'checkin':
        return this.renderCheckinTab();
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


  // --- ผูก Event Handlers ทั้งหมด (กระจายไปยังโมดูลย่อยใน src/ui/views/) ---
  attachEvents() {
    this.attachCoreAndRoomsEvents();
    this.attachSchedulerAndProctorEvents();
    this.attachModalsAndProfileEvents();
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

// Install modular AppView prototype mixins
installProfileViews(AppView);
installDashboardViews(AppView);
installSchedulerViews(AppView);
installProctorsViews(AppView);
installRoomsViews(AppView);
installMasterDataViews(AppView);
installToolsAndSettingsViews(AppView);
installCheckinViews(AppView);
installModalsRender(AppView);
installEventsCoreRooms(AppView);
installEventsSchedulerProctors(AppView);
installEventsModalsProfile(AppView);
