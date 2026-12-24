/**
 * ระบบจัดการสถานะและข้อมูลของแอปพลิเคชัน (Application State Management)
 * รองรับ:
 * - Reactive state พร้อม Persistence (localStorage)
 * - Undo / Redo ขั้นต่ำ 30 ขั้น (ข้อกำหนด 7.5)
 * - Version Snapshots & Diffing (ข้อกำหนด 7.8, 7.9)
 * - Audit Log อัตโนมัติ (ข้อกำหนด 3.9, 7.12)
 * - การจัดตารางแบบ What-if Simulator (ข้อกำหนด 7.7)
 * - ระบบจัดการผู้คุมลากะทันหันและเสนอตัวแทน (ข้อกำหนด 7.6)
 */

import { PRNG } from '../utils/prng.js';
import { generateSeedData, SEED_PRESETS, REAL_BRU_PERSONNEL, REAL_EXAM_ROOM_CONFIGS } from '../data/seed.js';
import { DEFAULT_SETTINGS, cloneSettings } from '../data/settings.js';
import { validateSchedule, canProctorTakeSlot } from '../rules/validator.js';
import { solveSchedule } from '../solver/greedy-solver.js';
import { calculateCandidateScore } from '../solver/scorer.js';
import { generateAssignmentReason } from '../solver/explain.js';
import { calculateMinimumProctors } from '../solver/min-proctor-calc.js';
import { ORG_MAIN_UNITS, ORG_SUB_UNITS, ORG_SUSPECTED_DUPLICATES } from '../config/org-units.js';
import {
  EXAM_PROJECTS,
  OCSC_LEVEL_OPTIONS,
  KSP_SUBJECT_GROUPS,
  repairCorruptedThaiText,
  inferExamProject,
  getOCSCLevelCode,
  formatExamineeExamId,
  getStandardizedExamTrack
} from '../features/examinees.js';

const STORAGE_KEY = 'EXAM_PROCTOR_SCHEDULER_V1';
const AUTH_STORAGE_KEY = 'ETMS_AUTH_SESSION_V1';
const SYNC_CHANNEL_NAME = 'ETMS_STATE_SYNC_V1';
const TAB_ID = `tab_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;

const MOCK_MALE_FIRST_NAMES = [
  'กิตติศักดิ์', 'ธีรภัทร', 'ณัฐวุฒิ', 'วรัญญู', 'ธนพล', 'อัครเดช', 'ศตวรรษ', 'ภูมินทร์', 'พงศกร', 'ชวลิต',
  'ปวเรศ', 'ชลธวัช', 'ธนทัต', 'ภาคภูมิ', 'กฤษฎา', 'ปัญญาวุฒิ', 'จักรพันธ์', 'อดิศักดิ์', 'ธีระพงษ์', 'อธิวัฒน์',
  'กิตติกร', 'ชัยวัฒน์', 'ดนัย', 'นเรศ', 'ภัทรดนัย', 'ยุทธภูมิ', 'ณัฐภัทร', 'พีรพัฒน์', 'สิทธิชัย', 'รัชชานนท์',
  'วุฒิชัย', 'สุรศักดิ์', 'อภิสิทธิ์', 'เอกรัฐ', 'ศิริชัย', 'นพดล', 'อนุชา', 'ประวิทย์', 'ปริวัฒน์', 'วีระยุทธ',
  'ชาคริต', 'เกรียงไกร', 'ทรงพล', 'บวรวิชญ์', 'คมสันต์', 'เจษฎา', 'ตะวัน', 'พิชิตชัย', 'มนตรี', 'วรากร',
  'สิรวิชญ์', 'อนันตชัย'
];

const MOCK_FEMALE_FIRST_NAMES = [
  'ชุติมา', 'พรพิมล', 'ศุภิสรา', 'พิชญา', 'ปิยะดา', 'กัญญารัตน์', 'อรทัย', 'ชนิกานต์', 'กมลวรรณ', 'รัตนาภรณ์',
  'จิรภิญญา', 'สุดารัตน์', 'วาสนา', 'เพ็ญนภา', 'สุชาดา', 'มัทนี', 'อังคณา', 'ชลธิชา', 'สุภาพร', 'ชญานิศ',
  'จารุวรรณ', 'ณัฐภัสสร', 'ธนภรณ์', 'ปวีณา', 'มัลลิกา', 'รัตนาวลี', 'ลลิตา', 'นภัสสร', 'กนกวรรณ', 'กรกนก',
  'จิราพร', 'ฐิติมา', 'ดวงพร', 'ทิพวรรณ', 'ธิดารัตน์', 'นฤมล', 'นันทวัน', 'นิภาพร', 'เบญจมาศ', 'ปนัดดา',
  'พิมพ์ชนก', 'พิมพ์ลภัส', 'ภัทราพร', 'วรัญญา', 'วิไลวรรณ', 'ศิริพร', 'สิริยากร', 'สุนิสา', 'หทัยชนก', 'อริสรา',
  'อัญชลี', 'แพรวา'
];

const MOCK_THAI_LAST_NAMES = [
  'เจริญผล', 'สายชล', 'รัตนโกสินทร์', 'ทองดี', 'วงศ์สุวรรณ', 'จันทร์กระจ่าง', 'ศรีสวัสดิ์', 'บุญชู', 'มีชัย', 'คงเกษม',
  'อินทร์ศรี', 'สว่างวงศ์', 'แซ่ลิ้ม', 'ปัญญาวงศ์', 'สุขเกษม', 'มั่นคง', 'รัตนประเสริฐ', 'ดวงใจ', 'ทองใบ', 'ประเสริฐสุข',
  'สมบูรณ์', 'วัฒนานนท์', 'กาญจนรักษ์', 'ทวีโชค', 'ชัยมงคล', 'ศิริพัฒน์', 'วงค์ไทย', 'พิทักษ์ธรรม', 'เพชรรัตน์', 'เกียรติสกุล',
  'วัฒนสุนทร', 'ประเสริฐผล', 'ศิริโภคิน', 'รุ่งเรืองกิจ', 'พรหมดี', 'ศรีสุข', 'เทพทอง', 'แก้วมณี', 'มีโชค', 'ชัยชนะ',
  'บุญมี', 'แซ่ตั้ง', 'คงแก้ว', 'อัมพวา', 'ชูตระกูล', 'สุวรรณโชติ', 'พูลสวัสดิ์', 'งามขำ', 'ใจดี', 'ศรีสมบูรณ์',
  'จันทร์เพ็ญ', 'สุขสำราญ', 'เหลืองอ่อน'
];

function buildUniqueThaiNameGenerator(usedFullNames = new Set()) {
  let maleCursor = 0;
  let femaleCursor = 0;
  const totalPerGender = MOCK_MALE_FIRST_NAMES.length * MOCK_THAI_LAST_NAMES.length; // 52 * 53 = 2756 (gcd(373, 2756) = 1)

  const take = (isMale) => {
    const firstList = isMale ? MOCK_MALE_FIRST_NAMES : MOCK_FEMALE_FIRST_NAMES;
    const lastList = MOCK_THAI_LAST_NAMES;
    const offset = isMale ? 17 : 137;
    let cursor = isMale ? maleCursor : femaleCursor;

    for (let attempt = 0; attempt < totalPerGender; attempt++) {
      const pos = ((cursor * 373) + offset) % totalPerGender;
      cursor += 1;
      const fn = firstList[pos % firstList.length];
      const ln = lastList[Math.floor(pos / firstList.length) % lastList.length];
      const key = `${fn} ${ln}`;
      if (!usedFullNames.has(key)) {
        usedFullNames.add(key);
        if (isMale) maleCursor = cursor;
        else femaleCursor = cursor;
        return { firstName: fn, lastName: ln };
      }
    }

    const fallbackIdx = cursor;
    if (isMale) maleCursor = cursor + 1;
    else femaleCursor = cursor + 1;
    return {
      firstName: firstList[fallbackIdx % firstList.length],
      lastName: lastList[(fallbackIdx * 7) % lastList.length]
    };
  };

  return { nextName: take };
}

export class AppState {
  constructor() {
    this.listeners = new Set();
    this.undoStack = [];
    this.redoStack = [];
    this.maxUndoDepth = 30;
    this.dataRevision = 0;
    this.pendingExternalRevision = null;
    this._lastPersistRejectedByConflict = false;
    this._isEditBusyCheck = null;
    this._pendingSyncHooks = new Set();
    this._conflictHooks = new Set();
    this._syncChannel = null;
    this._serverSyncReady = typeof window === 'undefined' || typeof fetch !== 'function';

    // โหลดข้อมูลเริ่มต้นหรือจาก LocalStorage (ห้ามส่ง seed ทับเซิร์ฟเวอร์ก่อนซิงค์รอบแรกเสร็จ)
    this.loadInitialData();

    // ซิงค์ข้ามแท็บ/หน้าต่างด้วย BroadcastChannel (สำรองด้วย storage event) และซิงค์เซิร์ฟเวอร์เฉพาะแท็บต้นเหตุ
    if (typeof window !== 'undefined') {
      this.setupCrossTabSync();
      this.syncWithServer(true);
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) {
            this.syncWithServer(false);
          }
        });
      }
      window.addEventListener('focus', () => {
        this.syncWithServer(false);
      });
      setInterval(() => {
        if (typeof document !== 'undefined' && !document.hidden) {
          this.syncWithServer(false);
        }
      }, 2000);
    }
  }

  loadInitialData() {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        this.rooms = parsed.rooms || [];
        this.proctors = parsed.proctors || [];
        this.masterStaff = parsed.masterStaff || [];
        this.sessions = parsed.sessions || [];
        this.allocations = parsed.allocations || [];
        this.unavailabilities = parsed.unavailabilities || [];
        this.assignments = parsed.assignments || [];
        this.settings = parsed.settings || cloneSettings(DEFAULT_SETTINGS);
        if (!this.settings?.project?.universityName || this.settings.project.universityName === 'มหาวิทยาลัย' || this.settings.project.universityName === 'มหาวิทยาลัยธรรมสถิต') {
          this.settings.project.universityName = 'มหาวิทยาลัยราชภัฏบุรีรัมย์';
          this.settings.project.universityNameEn = 'Buriram Rajabhat University';
          this.settings.project.campusLocation = 'ศูนย์สอบคอมพิวเตอร์ อาคาร 17 มหาวิทยาลัยราชภัฏบุรีรัมย์';
        }
        this.versions = parsed.versions || [];
        this.auditLogs = parsed.auditLogs || [];
        this.examinees = Array.isArray(parsed.examinees) ? parsed.examinees : [];
        this.currentStatus = parsed.currentStatus || 'draft'; // draft | review | published
        this.confirmedAssignments = Array.isArray(parsed.confirmedAssignments)
          ? parsed.confirmedAssignments
          : (this.currentStatus === 'published' ? JSON.parse(JSON.stringify(this.assignments)) : []);
        this.pendingSwaps = Array.isArray(parsed.pendingSwaps) ? parsed.pendingSwaps : [];
        this.swapDocIssued = Boolean(parsed.swapDocIssued);
        this.swapDocHistory = Array.isArray(parsed.swapDocHistory) ? parsed.swapDocHistory : [];
        this.lastConfirmedAt = parsed.lastConfirmedAt || null;
        this.hasUnconfirmedChanges = parsed.hasUnconfirmedChanges !== undefined
          ? Boolean(parsed.hasUnconfirmedChanges)
          : (this.assignments.length > 0 && this.currentStatus !== 'published');
        this.currentUser = this.loadAuthSession();
        this.orgUnits = parsed.orgUnits || {
          mainUnits: [...ORG_MAIN_UNITS],
          subUnits: [...ORG_SUB_UNITS],
          suspectedDuplicates: [...ORG_SUSPECTED_DUPLICATES]
        };
        this.updatedAt = Number(parsed.updatedAt) || 0;
        this.dataRevision = Number(parsed.dataRevision) || 0;
        // ตรวจสอบและอัปเกรดเป็นชุดข้อมูลบุคลากรจริง 42 ท่านและ 6 รอบสอบ (27-29 มี.ค. 2569) 10 ห้อง CBT 520 ที่นั่ง
        const hasRealPersonnel = this.proctors && this.proctors.some(p => p.firstName === 'เลอสันต์');
        const hasSixSessions = this.sessions && this.sessions.length === 6 && this.sessions[0].date === '2026-03-27';
        if (!hasRealPersonnel || !hasSixSessions || !this.rooms || this.rooms.length < 10 || !this.rooms[0].officialName) {
          const freshSeed = generateSeedData({ seed: 42, proctorCount: 52 });
          this.rooms = freshSeed.rooms;
          this.proctors = freshSeed.proctors;
          this.sessions = freshSeed.sessions;
          this.allocations = freshSeed.allocations;
          this.unavailabilities = freshSeed.unavailabilities;
          this.assignments = [];
          this.confirmedAssignments = [];
          this.pendingSwaps = [];
          this.swapDocIssued = false;
          this.hasUnconfirmedChanges = false;
          this.lastConfirmedAt = null;
          this.persist({ skipConflictCheck: true, skipServerSync: true });
        }

        // ตรวจสอบความสมบูรณ์ของผังที่นั่งห้องสอบ (กู้คืนโต๊ะเดิมหากมีกรณีโต๊ะสูญหายจากการบันทึก)
        if (Array.isArray(this.rooms)) {
          let healedAny = false;
          this.rooms.forEach(r => {
            const cfg = (REAL_EXAM_ROOM_CONFIGS || []).find(c => c.code === (r.roomCode || r.code || r.id));
            if (cfg && cfg.blocks && r.blocks && !r.freeformLayout) {
              let curCount = 0;
              r.blocks.forEach(b => { if (b.columns) b.columns.forEach(col => curCount += col.length); });
              if (curCount < cfg.capacity) {
                const restoredBlocks = JSON.parse(JSON.stringify(cfg.blocks));
                let curDesks = [];
                r.blocks.forEach(b => { if (b.columns) b.columns.forEach(col => curDesks.push(...col)); });
                let defDesks = [];
                cfg.blocks.forEach(b => { if (b.columns) b.columns.forEach(col => defDesks.push(...col)); });
                const addedDesks = curDesks.filter(d => !defDesks.includes(d));
                if (addedDesks.length > 0) {
                  const lastBlock = restoredBlocks[restoredBlocks.length - 1];
                  lastBlock.columns[lastBlock.columns.length - 1].push(...addedDesks);
                }
                r.blocks = restoredBlocks;
                r.capacity = defDesks.length + addedDesks.length;
                healedAny = true;
              }
            }
          });
          if (healedAny) {
            this.persist({ skipConflictCheck: true, skipServerSync: true });
          }
        }

        // ตรวจสอบและอัปเดตรายละเอียดเจ้าหน้าที่ศูนย์คอมพิวเตอร์และอินเทอร์เน็ตให้ถูกต้อง
        if (this.proctors && Array.isArray(this.proctors)) {
          const compCenterStaffMap = {
            'P029': { academicTitle: 'นาย', firstName: 'ยุทธนา', lastName: 'อาจทวีกุล', department: 'ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต' },
            'P030': { academicTitle: 'นาย', firstName: 'พัฒนพงษ์', lastName: 'จงปัตนา', department: 'ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต' },
            'P031': { academicTitle: 'นาย', firstName: 'สนทนา', lastName: 'สัตตารัมย์', department: 'ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต' },
            'P032': { academicTitle: 'นางสาว', firstName: 'วีราพัชร์', lastName: 'ปุญญพัฒนศิริ', department: 'ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต' },
            'P033': { academicTitle: 'นาย', firstName: 'อดิสรณ์', lastName: 'แก้วดวง', department: 'ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต' },
            'P034': { academicTitle: 'นาย', firstName: 'รักเกียรติ', lastName: 'เสาร์วงศ์', department: 'ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต' },
            'P035': { academicTitle: 'นาย', firstName: 'ฐาปกรณ์', lastName: 'เสียงวังเวง', department: 'ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต' },
            'P036': { academicTitle: 'นาย', firstName: 'ปณวัชร์', lastName: 'อะโรคา', department: 'ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต' },
            'P037': { academicTitle: 'นาย', firstName: 'วัชรินทร์', lastName: 'เมื่อประโคน', department: 'ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต' },
            'P038': { academicTitle: 'นาย', firstName: 'อาณัติ', lastName: 'กึมรัมย์', department: 'ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต' },
            'P040': { academicTitle: 'นาย', firstName: 'พรพิสุทธิ์', lastName: 'ธิราช', department: 'ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต' },
            'P041': { academicTitle: 'นาย', firstName: 'อภิสิทธิ์ธำรง', lastName: 'แสงเสดาะ', department: 'ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต' },
            'P042': { academicTitle: 'นาย', firstName: 'ธนกฤต', lastName: 'ทะนวนรัมย์', department: 'ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต' }
          };

          for (const p of this.proctors) {
            if (compCenterStaffMap[p.id]) {
              p.department = compCenterStaffMap[p.id].department;
              p.lastName = compCenterStaffMap[p.id].lastName;
              p.firstName = compCenterStaffMap[p.id].firstName;
              p.academicTitle = compCenterStaffMap[p.id].academicTitle;
            } else if (p.department === 'สำนักบริการคอมพิวเตอร์') {
              p.department = 'ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต';
            }
          }

          // เพิ่มรายชื่อเจ้าหน้าที่ที่ยังไม่มีในระบบ (ถ้ามี)
          if (typeof REAL_BRU_PERSONNEL !== 'undefined' && Array.isArray(REAL_BRU_PERSONNEL)) {
            for (const [id, info] of Object.entries(compCenterStaffMap)) {
              const exists = this.proctors.some(p => p.id === id || (p.firstName === info.firstName && (p.lastName === info.lastName || p.lastName === 'กัมรัมย์')));
              if (!exists) {
                const seedP = REAL_BRU_PERSONNEL.find(x => x.id === id);
                if (seedP) {
                  this.proctors.push({
                    ...seedP,
                    ...info,
                    pool: 'core',
                    keepSameRoom: true,
                    maxHours: (seedP.projectQuota || 6) * 4.5,
                    isActive: true
                  });
                }
              }
            }
          }
        }

        if (this.sessions) {
          for (const s of this.sessions) {
            s.prepMinutes = 0;
            s.wrapMinutes = 0;
          }
        }
        if (this.settings?.hardConstraints) {
          this.settings.hardConstraints.h6_min_rest_minutes_between_sessions = 0;
        }

        // ปรับปรุงโครงสร้างข้อมูลผู้เข้าสอบ (แยกโครงการ ก.พ. / คุรุสภา ลบสาขาจาก ก.พ. และซ่อมข้อความที่เพี้ยน)
        const examineeMigrated = this.migrateExamineesStructure();
        const rulesMigrated = this.ensureDefaultRuleSettings();

        // ปรับปรุงโครงสร้างข้อมูลบุคลากรเดิมให้รองรับโมเดลองค์กรใหม่ (Staff Directory Migration)
        const proctorInitMigrated = this.migrateProctorsStructure();
        const allocSorted = this.sortRoomAllocations();
        if (examineeMigrated || rulesMigrated || proctorInitMigrated || allocSorted) {
          this.persist({ skipConflictCheck: true, skipServerSync: true });
        }
        return;
      } catch (e) {
        console.warn('Failed to parse saved state, creating fresh seed data');
      }
    }

    // สร้างข้อมูลเริ่มต้นชั่วคราว (ห้าม POST ทับฐานข้อมูลเซิร์ฟเวอร์ — รอ syncWithServer(true) ดึงข้อมูลจริงจาก PostgreSQL)
    const seed = generateSeedData({ seed: 42, proctorCount: 52 });
    this.rooms = seed.rooms;
    this.proctors = seed.proctors;
    this.sessions = seed.sessions;
    this.allocations = seed.allocations;
    this.unavailabilities = seed.unavailabilities;
    this.assignments = [];
    this.confirmedAssignments = [];
    this.pendingSwaps = [];
    this.swapDocIssued = false;
    this.swapDocHistory = [];
    this.hasUnconfirmedChanges = false;
    this.lastConfirmedAt = null;
    this.settings = cloneSettings(DEFAULT_SETTINGS);
    this.versions = [];
    this.auditLogs = [];
    this.examinees = [];
    this.currentStatus = 'draft';
    this.currentUser = this.loadAuthSession();
    this.orgUnits = {
      mainUnits: [...ORG_MAIN_UNITS],
      subUnits: [...ORG_SUB_UNITS],
      suspectedDuplicates: [...ORG_SUSPECTED_DUPLICATES]
    };
    this.updatedAt = 0;
    this.dataRevision = 0;
    this.migrateProctorsStructure();

    this.logAudit('SYSTEM', 'INITIALIZE', 'APP', 'init', null, 'สร้างข้อมูลเริ่มต้นสำเร็จ (บุคลากรจริง มรภ.บุรีรัมย์ 42 ท่าน / 10 ห้อง CBT 520 ที่นั่ง / 6 รอบ)');
    this.persist({ skipConflictCheck: true, skipServerSync: true, preserveZeroUpdatedAt: true });
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  setEditBusyChecker(fn) {
    this._isEditBusyCheck = typeof fn === 'function' ? fn : null;
  }

  isEditingBusy() {
    try {
      return Boolean(this._isEditBusyCheck && this._isEditBusyCheck());
    } catch (e) {
      return false;
    }
  }

  onPendingExternalSync(fn) {
    this._pendingSyncHooks.add(fn);
    return () => this._pendingSyncHooks.delete(fn);
  }

  onStaleWriteConflict(fn) {
    this._conflictHooks.add(fn);
    return () => this._conflictHooks.delete(fn);
  }

  emitPendingExternalSync() {
    for (const hook of this._pendingSyncHooks) {
      try { hook(this.pendingExternalRevision); } catch (e) {}
    }
  }

  emitStaleWriteConflict(info) {
    for (const hook of this._conflictHooks) {
      try { hook(info); } catch (e) {}
    }
  }

  emitListenersOnly() {
    for (const listener of this.listeners) {
      try {
        listener(this);
      } catch (err) {
        console.error('State listener error:', err);
      }
    }
  }

  notify() {
    const savedOk = this.persist();
    if (!savedOk) return;
    this.emitListenersOnly();
  }

  readDiskRevision() {
    if (typeof localStorage === 'undefined') return 0;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return 0;
      const parsed = JSON.parse(raw);
      return Number(parsed?.dataRevision) || 0;
    } catch (e) {
      return 0;
    }
  }

  broadcastRevisionSignal(revision, updatedAt) {
    if (typeof window === 'undefined' || !this._syncChannel) return;
    try {
      this._syncChannel.postMessage({
        type: 'STATE_UPDATED',
        revision,
        sourceTabId: TAB_ID,
        updatedAt
      });
    } catch (e) {}
  }

  setupCrossTabSync() {
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this._syncChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
        this._syncChannel.addEventListener('message', (event) => {
          const msg = event?.data;
          if (!msg || msg.type !== 'STATE_UPDATED') return;
          if (msg.sourceTabId === TAB_ID) return;
          this.handleRemoteRevisionSignal(Number(msg.revision) || 0);
        });
      } catch (e) {
        this._syncChannel = null;
      }
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event) => {
        if (event.key !== STORAGE_KEY || !event.newValue) return;
        try {
          const parsed = JSON.parse(event.newValue);
          const rev = Number(parsed?.dataRevision) || 0;
          this.handleRemoteRevisionSignal(rev);
        } catch (e) {}
      });
    }
  }

  handleRemoteRevisionSignal(incomingRevision) {
    const diskRev = this.readDiskRevision();
    const targetRev = Math.max(incomingRevision || 0, diskRev);
    if (targetRev <= (this.dataRevision || 0)) return;

    if (this.isEditingBusy()) {
      this.pendingExternalRevision = targetRev;
      this.emitPendingExternalSync();
      return;
    }

    this.reloadFromLocalStorage();
  }

  applyPendingExternalSync() {
    if (this.pendingExternalRevision === null) return false;
    return this.reloadFromLocalStorage();
  }

  reloadFromLocalStorage() {
    if (typeof localStorage === 'undefined') return false;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return false;

      const preservedUser = this.currentUser;
      this.rooms = Array.isArray(parsed.rooms) ? parsed.rooms : (this.rooms || []);
      this.proctors = Array.isArray(parsed.proctors) ? parsed.proctors : (this.proctors || []);
      this.masterStaff = Array.isArray(parsed.masterStaff) ? parsed.masterStaff : (this.masterStaff || []);
      this.sessions = Array.isArray(parsed.sessions) ? parsed.sessions : (this.sessions || []);
      this.allocations = Array.isArray(parsed.allocations) ? parsed.allocations : (this.allocations || []);
      this.unavailabilities = Array.isArray(parsed.unavailabilities) ? parsed.unavailabilities : (this.unavailabilities || []);
      this.assignments = Array.isArray(parsed.assignments) ? parsed.assignments : [];
      this.confirmedAssignments = Array.isArray(parsed.confirmedAssignments) ? parsed.confirmedAssignments : [];
      this.pendingSwaps = Array.isArray(parsed.pendingSwaps) ? parsed.pendingSwaps : [];
      if (parsed.swapDocIssued !== undefined) this.swapDocIssued = Boolean(parsed.swapDocIssued);
      if (Array.isArray(parsed.swapDocHistory)) this.swapDocHistory = parsed.swapDocHistory;
      if (parsed.hasUnconfirmedChanges !== undefined) this.hasUnconfirmedChanges = Boolean(parsed.hasUnconfirmedChanges);
      this.lastConfirmedAt = parsed.lastConfirmedAt || null;
      if (parsed.currentStatus) this.currentStatus = parsed.currentStatus;
      if (parsed.settings) this.settings = parsed.settings;
      if (parsed.orgUnits) this.orgUnits = parsed.orgUnits;
      if (Array.isArray(parsed.versions)) this.versions = parsed.versions;
      if (Array.isArray(parsed.auditLogs)) this.auditLogs = parsed.auditLogs;
      if (Array.isArray(parsed.examinees)) this.examinees = parsed.examinees;
      this.migrateExamineesStructure();
      this.ensureDefaultRuleSettings();
      this.migrateProctorsStructure();
      this.sortRoomAllocations();

      this.updatedAt = Number(parsed.updatedAt) || Date.now();
      this.dataRevision = Number(parsed.dataRevision) || this.dataRevision || 0;
      if (preservedUser) this.currentUser = preservedUser;

      // ล้างประวัติ Undo/Redo เพื่อไม่ให้ย้อนกลับทับข้อมูลล่าสุดจากแท็บอื่น และไม่ยิง POST ซ้ำไปเซิร์ฟเวอร์
      this.undoStack = [];
      this.redoStack = [];
      this.pendingExternalRevision = null;
      this.emitPendingExternalSync();
      this.emitListenersOnly();
      return true;
    } catch (e) {
      console.warn('Reload from localStorage failed:', e);
      return false;
    }
  }

  persist(options = {}) {
    try {
      this._lastPersistRejectedByConflict = false;
      const diskRev = this.readDiskRevision();
      if (!options.skipConflictCheck && typeof localStorage !== 'undefined' && diskRev > (this.dataRevision || 0)) {
        const heldRev = this.dataRevision || 0;
        this._lastPersistRejectedByConflict = true;
        this.reloadFromLocalStorage();
        this.emitStaleWriteConflict({ heldRevision: heldRev, diskRevision: diskRev });
        return false;
      }

      this.dataRevision = options.preserveZeroUpdatedAt ? 0 : (Math.max(this.dataRevision || 0, diskRev) + 1);
      this.updatedAt = options.preserveZeroUpdatedAt ? 0 : Date.now();
      const savedRev = this.dataRevision;
      const stateToSave = {
        rooms: this.rooms,
        proctors: this.proctors,
        sessions: this.sessions,
        allocations: this.allocations,
        unavailabilities: this.unavailabilities,
        assignments: this.assignments,
        confirmedAssignments: this.confirmedAssignments,
        pendingSwaps: this.pendingSwaps,
        swapDocIssued: this.swapDocIssued,
        swapDocHistory: (this.swapDocHistory || []).slice(0, 30),
        hasUnconfirmedChanges: this.hasUnconfirmedChanges,
        lastConfirmedAt: this.lastConfirmedAt,
        settings: this.settings,
        orgUnits: this.orgUnits,
        versions: this.versions,
        auditLogs: this.auditLogs.slice(-200), // เก็บ 200 รายการล่าสุด
        examinees: this.examinees || [],
        masterStaff: this.masterStaff || [],
        currentStatus: this.currentStatus,
        currentUser: this.currentUser,
        updatedAt: this.updatedAt,
        dataRevision: savedRev,
        lastSourceTabId: TAB_ID
      };
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
      }
      this.pendingExternalRevision = null;
      this.broadcastRevisionSignal(savedRev, this.updatedAt);

      // เฉพาะแท็บต้นเหตุที่แก้ไขเท่านั้นที่ส่งข้อมูลไปยังเซิร์ฟเวอร์ (และห้ามส่งระหว่าง boot/seed ก่อนซิงค์เซิร์ฟเวอร์เสร็จ)
      const allowServerPost = !options.skipServerSync && this._serverSyncReady !== false;
      if (allowServerPost && typeof window !== 'undefined' && typeof fetch === 'function') {
        if (this._syncTimer) clearTimeout(this._syncTimer);
        this._syncTimer = setTimeout(() => {
          this._syncTimer = null;
          this._isPostingState = true;
          fetch('/api/state', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(stateToSave)
          })
          .then(res => res.json())
          .then(data => {
            if (data && data.updatedAt) {
              if ((this.dataRevision || 0) === savedRev) {
                this.updatedAt = data.updatedAt;
              }
              try {
                const cur = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
                if (Number(cur.dataRevision) === savedRev) {
                  cur.updatedAt = data.updatedAt;
                  localStorage.setItem(STORAGE_KEY, JSON.stringify(cur));
                }
              } catch (e) {}
            }
          })
          .catch(() => {})
          .finally(() => {
            this._isPostingState = false;
          });
        }, 100);
      }
      return true;
    } catch (e) {
      console.warn('LocalStorage save error:', e);
      return false;
    }
  }

  async syncWithServer(force = false) {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return;
    if (!force && (this._syncTimer || this._isPostingState)) return;
    try {
      // 1. ตรวจสอบเวอร์ชันผ่าน endpoint check ก่อน เพื่อความรวดเร็วและประหยัด bandwidth
      const checkRes = await fetch('/api/state?check=1');
      if (!checkRes.ok) return;
      const checkData = await checkRes.json();
      const serverUpdatedAt = Number(checkData.updatedAt) || 0;
      const localUpdatedAt = Number(this.updatedAt) || 0;

      // ถ้าเซิร์ฟเวอร์ไม่ได้ใหม่กว่าอุปกรณ์นี้ และไม่ได้บังคับโหลด ก็ไม่ต้องดึงข้อมูลเต็ม
      if (!force && serverUpdatedAt <= localUpdatedAt && localUpdatedAt > 0) {
        return;
      }

      if (!force && (this._syncTimer || this._isPostingState)) return;

      // 2. ดึงข้อมูลตารางเวอร์ชันล่าสุดจากเซิร์ฟเวอร์
      const res = await fetch('/api/state');
      if (!res.ok) return;
      const serverState = await res.json();
      if (!serverState || typeof serverState !== 'object') return;

      const resolvedServerUpdatedAt = Math.max(serverUpdatedAt, Number(serverState.updatedAt) || 0);
      if (!force && resolvedServerUpdatedAt <= localUpdatedAt && localUpdatedAt > 0) {
        return;
      }

      // หากข้อมูลบนเซิร์ฟเวอร์มี updatedAt ภายใน payload และ dataRevision ไม่ได้ใหม่กว่าหน่วยความจำปัจจุบัน
      // (กรณี stat.mtimeMs ของไฟล์บนดิสก์ช้ากว่า Date.now() ตอนบันทึกไม่กี่ ms หรือแท็บเพื่อนบ้านซิงก์ผ่าน localStorage แล้ว)
      // ให้อัปเดตเฉพาะ updatedAt เพื่อปิดรอบ check โดยไม่เขียนทับ state, ไม่ล้าง Undo/Redo และไม่ broadcast ซ้ำ
      const serverPayloadUpdatedAt = Number(serverState.updatedAt) || 0;
      const serverRev = Number(serverState.dataRevision) || 0;
      const alreadyAppliedLocally = localUpdatedAt > 0 && serverPayloadUpdatedAt <= localUpdatedAt && (
        serverState.lastSourceTabId === TAB_ID ||
        (serverRev > 0 && serverRev <= (this.dataRevision || 0))
      );
      if (!force && alreadyAppliedLocally) {
        this.updatedAt = Math.max(localUpdatedAt, resolvedServerUpdatedAt);
        if (typeof localStorage !== 'undefined') {
          try {
            const cur = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
            if (Number(cur.dataRevision) === (this.dataRevision || 0)) {
              cur.updatedAt = this.updatedAt;
              localStorage.setItem(STORAGE_KEY, JSON.stringify(cur));
            }
          } catch (e) {}
        }
        this._serverSyncReady = true;
        return;
      }

      if (!force && this.isEditingBusy()) {
        this.pendingExternalRevision = Math.max(this.dataRevision || 0, this.readDiskRevision()) + 1;
        this.emitPendingExternalSync();
        return;
      }

      const preservedUser = this.currentUser;

      if (Array.isArray(serverState.rooms)) {
        this.rooms = serverState.rooms;
        this.rooms.forEach(r => {
          const cfg = (REAL_EXAM_ROOM_CONFIGS || []).find(c => c.code === (r.roomCode || r.code || r.id));
          if (cfg && cfg.blocks && r.blocks && !r.freeformLayout) {
            let curCount = 0;
            r.blocks.forEach(b => { if (b.columns) b.columns.forEach(col => curCount += col.length); });
            if (curCount < cfg.capacity) {
              const restoredBlocks = JSON.parse(JSON.stringify(cfg.blocks));
              let curDesks = [];
              r.blocks.forEach(b => { if (b.columns) b.columns.forEach(col => curDesks.push(...col)); });
              let defDesks = [];
              cfg.blocks.forEach(b => { if (b.columns) b.columns.forEach(col => defDesks.push(...col)); });
              const addedDesks = curDesks.filter(d => !defDesks.includes(d));
              if (addedDesks.length > 0) {
                const lastBlock = restoredBlocks[restoredBlocks.length - 1];
                lastBlock.columns[lastBlock.columns.length - 1].push(...addedDesks);
              }
              r.blocks = restoredBlocks;
              r.capacity = defDesks.length + addedDesks.length;
            }
          }
        });
      }
      if (Array.isArray(serverState.proctors)) this.proctors = serverState.proctors;
      if (Array.isArray(serverState.sessions)) this.sessions = serverState.sessions;
      if (Array.isArray(serverState.allocations)) this.allocations = serverState.allocations;
      if (Array.isArray(serverState.unavailabilities)) this.unavailabilities = serverState.unavailabilities;
      if (Array.isArray(serverState.assignments)) this.assignments = serverState.assignments;
      if (Array.isArray(serverState.confirmedAssignments)) this.confirmedAssignments = serverState.confirmedAssignments;
      if (Array.isArray(serverState.pendingSwaps)) this.pendingSwaps = serverState.pendingSwaps;
      if (serverState.swapDocIssued !== undefined) this.swapDocIssued = serverState.swapDocIssued;
      if (Array.isArray(serverState.swapDocHistory)) this.swapDocHistory = serverState.swapDocHistory;
      if (serverState.hasUnconfirmedChanges !== undefined) this.hasUnconfirmedChanges = serverState.hasUnconfirmedChanges;
      this.lastConfirmedAt = serverState.lastConfirmedAt || null;
      if (serverState.currentStatus) this.currentStatus = serverState.currentStatus;
      if (serverState.settings) this.settings = serverState.settings;
      if (serverState.orgUnits) this.orgUnits = serverState.orgUnits;
      if (Array.isArray(serverState.versions)) this.versions = serverState.versions;
      if (Array.isArray(serverState.examinees)) this.examinees = serverState.examinees;
      if (Array.isArray(serverState.masterStaff)) this.masterStaff = serverState.masterStaff;
      const serverMigrated = this.migrateExamineesStructure();
      const rulesMigrated = this.ensureDefaultRuleSettings();
      const proctorMigrated = this.migrateProctorsStructure();
      this.sortRoomAllocations();

      const isNewerFromServer = resolvedServerUpdatedAt > localUpdatedAt || localUpdatedAt === 0;
      this.updatedAt = Math.max(resolvedServerUpdatedAt, localUpdatedAt);
      if (isNewerFromServer) {
        this.dataRevision = Math.max(this.dataRevision || 0, this.readDiskRevision(), Number(serverState.dataRevision) || 0) + 1;
        this.undoStack = [];
        this.redoStack = [];
      } else {
        this.dataRevision = Math.max(this.dataRevision || 0, this.readDiskRevision(), Number(serverState.dataRevision) || 0);
      }

      // คงสถานะผู้ใช้ที่ล็อกอินอยู่บนอุปกรณ์ปัจจุบัน
      if (preservedUser) {
        this.currentUser = preservedUser;
      }

      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify({
            rooms: this.rooms,
            proctors: this.proctors,
            masterStaff: this.masterStaff || [],
            sessions: this.sessions,
            allocations: this.allocations,
            unavailabilities: this.unavailabilities,
            assignments: this.assignments,
            confirmedAssignments: this.confirmedAssignments,
            pendingSwaps: this.pendingSwaps,
            swapDocIssued: this.swapDocIssued,
            swapDocHistory: (this.swapDocHistory || []).slice(0, 30),
            hasUnconfirmedChanges: this.hasUnconfirmedChanges,
            lastConfirmedAt: this.lastConfirmedAt,
            settings: this.settings,
            orgUnits: this.orgUnits,
            versions: this.versions,
            auditLogs: this.auditLogs.slice(-200),
            examinees: this.examinees || [],
            currentStatus: this.currentStatus,
            currentUser: this.currentUser,
            updatedAt: this.updatedAt,
            dataRevision: this.dataRevision
          }));
        } catch (e) {}
      }

      if (serverMigrated || rulesMigrated || proctorMigrated) {
        this.persist();
      } else if (isNewerFromServer) {
        this.broadcastRevisionSignal(this.dataRevision, this.updatedAt);
      }

      this._serverSyncReady = true;
      this.emitListenersOnly();
    } catch (err) {
      // โหมดออฟไลน์ — คง _serverSyncReady ไว้ไม่ให้ส่งข้อมูลเก่าทับเซิร์ฟเวอร์
    }
  }

  // --- การจัดการสิทธิ์และผู้ใช้งาน (User & Role Authentication) ---
  loadAuthSession() {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
      return {
        id: 'admin',
        role: 'admin',
        name: 'ผู้ดูแลระบบ (Admin)',
        proctorId: null
      };
    }
    try {
      const raw = localStorage.getItem(AUTH_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.id && parsed.role) return parsed;
      }
    } catch (e) {}
    return null;
  }

  isAuthenticated() {
    return Boolean(this.currentUser && this.currentUser.id && this.currentUser.role);
  }

  setCurrentUser(user) {
    this.currentUser = user;
    if (typeof localStorage !== 'undefined') {
      try {
        if (user) {
          localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
        } else {
          localStorage.removeItem(AUTH_STORAGE_KEY);
        }
      } catch (e) {}
    }
    // ซิงก์ข้อมูลล่าสุดจาก localStorage ก่อนบันทึกประวัติการเข้าสู่ระบบ — ห้าม POST ข้อมูลเก่าจากเบราว์เซอร์ไปทับฐานข้อมูลเซิร์ฟเวอร์ตอน Login/Logout
    if (typeof localStorage !== 'undefined' && this.readDiskRevision() > (this.dataRevision || 0)) {
      this.reloadFromLocalStorage();
    }
    if (user) {
      this.logAudit(user.id, 'AUTH_LOGIN', 'USER', user.id, null, user.name, `เข้าสู่ระบบเป็น: ${user.name} (${user.role})`);
    }
    this.persist({ skipConflictCheck: true, skipServerSync: true });
    this.emitListenersOnly();
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      this.syncWithServer(true);
    }
  }

  logout() {
    const prev = this.currentUser;
    this.currentUser = null;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(AUTH_STORAGE_KEY);
      } catch (e) {}
    }
    if (typeof localStorage !== 'undefined' && this.readDiskRevision() > (this.dataRevision || 0)) {
      this.reloadFromLocalStorage();
    }
    if (prev) {
      this.logAudit(prev.id, 'AUTH_LOGOUT', 'USER', prev.id, prev.name, null, `ออกจากระบบ: ${prev.name}`);
    }
    this.persist({ skipConflictCheck: true, skipServerSync: true });
    this.emitListenersOnly();
  }

  isAdmin() {
    return this.currentUser?.role === 'admin';
  }

  isHeadAdminId(id) {
    return ['500284', '100114', '660112230048'].includes(String(id || '').trim());
  }

  isHeadAdmin() {
    return this.isAdmin() && (
      this.currentUser?.systemRole === 'head_admin' ||
      this.isHeadAdminId(this.currentUser?.id)
    );
  }

  canManageAdminRoles() {
    return this.isHeadAdmin();
  }

  resolveSystemRole(targetId, requestedRole, existingRole = 'proctor') {
    if (this.isHeadAdminId(targetId)) return 'head_admin';
    if (!this.canManageAdminRoles()) return existingRole || 'proctor';
    if (requestedRole === 'head_admin' || requestedRole === 'admin' || requestedRole === 'proctor') {
      return requestedRole;
    }
    return existingRole || 'proctor';
  }

  isTeacher() {
    return this.currentUser?.role === 'teacher';
  }

  isProctor() {
    return this.currentUser?.role === 'proctor' || this.currentUser?.role === 'teacher';
  }

  canEditEverything() {
    return this.isAdmin();
  }

  canEditProctor(proctorId) {
    return this.isAdmin() || (this.currentUser?.proctorId === proctorId);
  }

  getLoggedInProctor() {
    if (!this.currentUser?.proctorId) return null;
    const pId = String(this.currentUser.proctorId);
    const inProject = this.proctors.find(p => String(p.id) === pId);
    if (inProject) return inProject;
    const inMaster = (this.masterStaff || []).find(m => String(m.id) === pId);
    if (inMaster) return { ...inMaster, availableDates: inMaster.availableDates || ['2026-03-27', '2026-03-28', '2026-03-29'] };
    if (this.currentUser.profile) return this.currentUser.profile;
    return {
      id: pId,
      academicTitle: '',
      firstName: this.currentUser.name || pId,
      lastName: '',
      proctorType: this.currentUser.role === 'teacher' ? 'faculty' : 'staff',
      department: 'มหาวิทยาลัยราชภัฏบุรีรัมย์',
      unit: 'มหาวิทยาลัยราชภัฏบุรีรัมย์',
      availableDates: ['2026-03-27', '2026-03-28', '2026-03-29'],
      projectQuota: 6,
      dailyQuota: 2
    };
  }

  getAvailableAccounts() {
    // รายชื่อบัญชีตัวอย่างที่สามารถสลับเพื่อทดสอบการใช้งานได้ทันที
    const facultyProctors = this.proctors.filter(p => p.proctorType === 'faculty' && p.isActive).slice(0, 4);
    const staffProctors = this.proctors.filter(p => p.proctorType === 'staff' && p.isActive).slice(0, 4);

    return {
      admin: {
        id: 'admin',
        role: 'admin',
        name: 'ผู้ดูแลระบบ (Admin)',
        proctorId: null,
        description: 'สิทธิ์สูงสุด: แก้ไขตาราง เวลา ห้อง ผู้คุม กฎเกณฑ์ และจัดตารางอัตโนมัติ'
      },
      teachers: facultyProctors.map(p => ({
        id: p.id,
        role: 'teacher',
        name: `อ.${p.firstName} ${p.lastName}`,
        proctorId: p.id,
        department: p.department,
        description: `อาจารย์ (${p.department}) - ดูตารางสอน/สอบ แจ้งช่วงไม่ว่าง และแก้ไขข้อมูลส่วนตัว`
      })),
      staff: staffProctors.map(p => ({
        id: p.id,
        role: 'proctor',
        name: `${p.firstName} ${p.lastName}`,
        proctorId: p.id,
        department: p.department,
        description: `เจ้าหน้าที่คุมสอบ (${p.department}) - ดูตารางคุมสอบ แจ้งช่วงไม่ว่าง และแก้ไขข้อมูลส่วนตัว`
      }))
    };
  }

  // --- Snapshot สำหรับ Undo/Redo ---
  pushUndo(actionDescription = 'แก้ไขตาราง') {
    this.undoStack.push({
      assignments: JSON.parse(JSON.stringify(this.assignments)),
      allocations: JSON.parse(JSON.stringify(this.allocations || [])),
      sessions: JSON.parse(JSON.stringify(this.sessions || [])),
      pendingSwaps: JSON.parse(JSON.stringify(this.pendingSwaps || [])),
      swapDocIssued: Boolean(this.swapDocIssued),
      hasUnconfirmedChanges: Boolean(this.hasUnconfirmedChanges),
      currentStatus: this.currentStatus,
      description: actionDescription
    });
    if (this.undoStack.length > this.maxUndoDepth) {
      this.undoStack.shift();
    }
    this.redoStack = []; // เคลียร์ redo เมื่อมีการเปลี่ยนแปลงใหม่
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }

  undo() {
    if (!this.canUndo()) return false;
    const previous = this.undoStack.pop();
    this.redoStack.push({
      assignments: JSON.parse(JSON.stringify(this.assignments)),
      allocations: JSON.parse(JSON.stringify(this.allocations || [])),
      sessions: JSON.parse(JSON.stringify(this.sessions || [])),
      pendingSwaps: JSON.parse(JSON.stringify(this.pendingSwaps || [])),
      swapDocIssued: Boolean(this.swapDocIssued),
      hasUnconfirmedChanges: Boolean(this.hasUnconfirmedChanges),
      currentStatus: this.currentStatus,
      description: previous.description
    });
    this.assignments = previous.assignments;
    if (Array.isArray(previous.allocations)) this.allocations = previous.allocations;
    if (Array.isArray(previous.sessions)) this.sessions = previous.sessions;
    if (Array.isArray(previous.pendingSwaps)) this.pendingSwaps = previous.pendingSwaps;
    if (previous.swapDocIssued !== undefined) this.swapDocIssued = previous.swapDocIssued;
    if (previous.hasUnconfirmedChanges !== undefined) this.hasUnconfirmedChanges = previous.hasUnconfirmedChanges;
    if (previous.currentStatus) this.currentStatus = previous.currentStatus;
    this.logAudit('ADMIN', 'UNDO', 'ASSIGNMENT', 'batch', null, `ย้อนกลับ: ${previous.description}`);
    this.notify();
    return true;
  }

  redo() {
    if (!this.canRedo()) return false;
    const next = this.redoStack.pop();
    this.undoStack.push({
      assignments: JSON.parse(JSON.stringify(this.assignments)),
      allocations: JSON.parse(JSON.stringify(this.allocations || [])),
      sessions: JSON.parse(JSON.stringify(this.sessions || [])),
      pendingSwaps: JSON.parse(JSON.stringify(this.pendingSwaps || [])),
      swapDocIssued: Boolean(this.swapDocIssued),
      hasUnconfirmedChanges: Boolean(this.hasUnconfirmedChanges),
      currentStatus: this.currentStatus,
      description: next.description
    });
    this.assignments = next.assignments;
    if (Array.isArray(next.allocations)) this.allocations = next.allocations;
    if (Array.isArray(next.sessions)) this.sessions = next.sessions;
    if (Array.isArray(next.pendingSwaps)) this.pendingSwaps = next.pendingSwaps;
    if (next.swapDocIssued !== undefined) this.swapDocIssued = next.swapDocIssued;
    if (next.hasUnconfirmedChanges !== undefined) this.hasUnconfirmedChanges = next.hasUnconfirmedChanges;
    if (next.currentStatus) this.currentStatus = next.currentStatus;
    this.logAudit('ADMIN', 'REDO', 'ASSIGNMENT', 'batch', null, `ทำซ้ำ: ${next.description}`);
    this.notify();
    return true;
  }

  // --- ระบบบันทึกการสลับ/เปลี่ยนตัว ออกใบเซ็นสลับ และยืนยันตารางขึ้นแดชบอร์ด ---
  formatProctorDisplayName(proctorOrId) {
    const p = typeof proctorOrId === 'string'
      ? this.proctors.find(item => item.id === proctorOrId)
      : proctorOrId;
    if (!p) return proctorOrId || '-';
    const title = p.academicTitle ? `${p.academicTitle} ` : '';
    return `${title}${p.firstName || ''} ${p.lastName || ''}`.trim();
  }

  getRoomDisplayLabel(roomId, role = 'proctor') {
    if (role === 'reserve' || !roomId) return 'กองอำนวยการ (สำรอง)';
    const r = this.rooms.find(item => item.id === roomId);
    if (!r) return roomId;
    const code = r.roomCode || r.code || r.id;
    return r.name ? `${code} (${r.name})` : code;
  }

  recordPendingSwap({
    type = 'SWAP',
    sessionId,
    targetSessionId = null,
    fromProctorId = null,
    toProctorId = null,
    fromRoomId = null,
    toRoomId = null,
    fromRole = 'proctor',
    toRole = 'proctor',
    reason = ''
  }) {
    const session = this.sessions.find(s => s.id === sessionId);
    const targetSession = targetSessionId ? this.sessions.find(s => s.id === targetSessionId) : session;
    const record = {
      id: `SW_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString(),
      type,
      sessionId: sessionId || '',
      sessionName: session?.name || '',
      sessionDate: session?.date || '',
      sessionStartTime: session?.startTime || '',
      sessionEndTime: session?.endTime || '',
      targetSessionId: targetSessionId || sessionId || '',
      targetSessionName: targetSession?.name || session?.name || '',
      fromProctorId,
      fromProctorName: this.formatProctorDisplayName(fromProctorId),
      toProctorId,
      toProctorName: toProctorId ? this.formatProctorDisplayName(toProctorId) : '',
      fromRoomId,
      fromRoomLabel: this.getRoomDisplayLabel(fromRoomId, fromRole),
      toRoomId,
      toRoomLabel: this.getRoomDisplayLabel(toRoomId, toRole),
      fromRole,
      toRole,
      reason: reason || (type === 'SWAP' ? 'สลับหน้าที่กรรมการกำกับการสอบ (ลากวาง)' : (type === 'MOVE' ? 'ย้ายตำแหน่งห้องสอบ (ลากวาง)' : 'เปลี่ยนตัวผู้ปฏิบัติหน้าที่แทน'))
    };
    if (!Array.isArray(this.pendingSwaps)) this.pendingSwaps = [];
    this.pendingSwaps.push(record);
    this.swapDocIssued = false;
    this.hasUnconfirmedChanges = true;
    this.currentStatus = 'draft';
    return record;
  }

  getNextSwapDocNumber() {
    const thaiYear = new Date().getFullYear() + 543;
    const seq = String((this.swapDocHistory?.length || 0) + 1).padStart(3, '0');
    return `บส. ${seq}/${thaiYear}`;
  }

  markSwapDocumentIssued(note = '') {
    if (!this.pendingSwaps || this.pendingSwaps.length === 0) {
      return { success: false, message: 'ไม่มีรายการสลับ/เปลี่ยนตัวที่ต้องออกใบเซ็น' };
    }
    const docNumber = this.getNextSwapDocNumber();
    const doc = {
      id: `DOC_${Date.now()}`,
      docNumber,
      issuedAt: new Date().toISOString(),
      issuedByShort: 'ผศ.ดร.ณัฐพล แสนคำ',
      issuedByFull: 'ผู้ช่วยศาสตราจารย์ ดร.ณัฐพล แสนคำ',
      note: (note || '').trim() || 'เพื่อความเหมาะสมและความเรียบร้อยในการปฏิบัติหน้าที่กรรมการกำกับการสอบ',
      swaps: JSON.parse(JSON.stringify(this.pendingSwaps))
    };
    if (!Array.isArray(this.swapDocHistory)) this.swapDocHistory = [];
    this.swapDocHistory.unshift(doc);
    this.swapDocHistory = this.swapDocHistory.slice(0, 30);
    this.swapDocIssued = true;
    this.currentStatus = 'review';
    this.logAudit(
      'ADMIN',
      'ISSUE_SWAP_DOC',
      'DOCUMENT',
      docNumber,
      null,
      { docNumber, count: doc.swaps.length, issuedBy: doc.issuedByFull },
      `ออกใบเซ็นสลับ/เปลี่ยนตัวผู้คุมสอบ (${doc.swaps.length} รายการ) จาก ${doc.issuedByShort}`
    );
    this.notify();
    return { success: true, doc };
  }

  confirmAndPublishSchedule(note = '') {
    if (this.pendingSwaps && this.pendingSwaps.length > 0 && !this.swapDocIssued) {
      return {
        success: false,
        requireSwapDoc: true,
        message: 'กรุณาออกใบเซ็นสลับ/เปลี่ยนตัวผู้คุมสอบ (จาก ผศ.ดร.ณัฐพล แสนคำ) ส่งตรวจก่อน จึงจะสามารถกดยืนยันตารางได้'
      };
    }

    const swapsConfirmedCount = this.pendingSwaps ? this.pendingSwaps.length : 0;
    const latestDocNum = (swapsConfirmedCount > 0 && this.swapDocHistory?.length > 0)
      ? this.swapDocHistory[0].docNumber
      : null;

    this.confirmedAssignments = JSON.parse(JSON.stringify(this.assignments));
    this.hasUnconfirmedChanges = false;
    this.currentStatus = 'published';
    this.lastConfirmedAt = new Date().toISOString();
    this.pendingSwaps = [];
    this.swapDocIssued = false;

    const versionNumber = this.versions.length + 1;
    const versionNote = note
      || (latestDocNum
        ? `ยืนยันตารางสอบ (พร้อมใบเซ็นสลับ ${latestDocNum} จำนวน ${swapsConfirmedCount} รายการ)`
        : `ยืนยันตารางสอบส่งขึ้นแดชบอร์ด (${this.confirmedAssignments.length} ตำแหน่ง)`);
    this.versions.push({
      id: `VER_${versionNumber}_${Date.now()}`,
      versionNumber,
      createdAt: this.lastConfirmedAt,
      scheduleStatus: 'published',
      note: versionNote,
      assignments: JSON.parse(JSON.stringify(this.confirmedAssignments))
    });

    this.logAudit(
      'ADMIN',
      'CONFIRM_PUBLISH_SCHEDULE',
      'SCHEDULE',
      'published',
      null,
      { count: this.confirmedAssignments.length, swapsConfirmedCount, docNumber: latestDocNum },
      versionNote
    );
    this.notify();
    return {
      success: true,
      confirmedCount: this.confirmedAssignments.length,
      swapsConfirmedCount,
      docNumber: latestDocNum,
      message: `ยืนยันตารางสอบสำเร็จ (${this.confirmedAssignments.length} ตำแหน่ง) — อัปเดตข้อมูลขึ้นหน้าแดชบอร์ดเรียบร้อยแล้ว`
    };
  }

  discardDraftChanges() {
    this.pushUndo('ยกเลิกฉบับร่างและคืนค่าตารางที่ยืนยันล่าสุด');
    this.assignments = JSON.parse(JSON.stringify(this.confirmedAssignments || []));
    this.pendingSwaps = [];
    this.swapDocIssued = false;
    this.hasUnconfirmedChanges = false;
    this.currentStatus = this.confirmedAssignments.length > 0 ? 'published' : 'draft';
    this.logAudit('ADMIN', 'DISCARD_DRAFT', 'SCHEDULE', 'draft', null, { restoredCount: this.assignments.length }, 'ยกเลิกการแก้ไขฉบับร่างและคืนค่าตารางที่ยืนยันล่าสุด');
    this.notify();
    return { success: true };
  }

  // เอาใบสลับตัวออกทีละรายการ (กรณีทดสอบหรือสลับผิด)
  removePendingSwap(swapId) {
    if (!Array.isArray(this.pendingSwaps)) return { success: false, message: 'ไม่พบรายการใบสลับตัว' };
    const idx = this.pendingSwaps.findIndex(s => s.id === swapId);
    if (idx < 0) return { success: false, message: 'ไม่พบรายการที่ต้องการเอาออก' };

    this.pushUndo('เอารายการออกจากใบสลับตัว');
    const removed = this.pendingSwaps.splice(idx, 1)[0];
    this.swapDocIssued = false;
    if (this.pendingSwaps.length === 0 && this.currentStatus === 'review') {
      this.currentStatus = 'draft';
    }
    this.logAudit('ADMIN', 'REMOVE_PENDING_SWAP', 'DOCUMENT', swapId, removed, null, 'เอารายการออกจากใบเซ็นสลับตัว (ทดสอบ/แก้ไข)');
    this.notify();
    return { success: true, remaining: this.pendingSwaps.length, removed };
  }

  // ล้างรายการใบสลับตัวทั้งหมด (ปลดล็อกกรณีทดสอบหรือสลับผิด)
  clearPendingSwaps(alsoRemoveUnconfirmedIssuedDoc = true) {
    const count = (this.pendingSwaps || []).length;
    if (count === 0 && !this.swapDocIssued) {
      return { success: false, message: 'ไม่มีรายการใบสลับตัวที่ค้างอยู่' };
    }

    this.pushUndo(`ล้างใบสลับตัวทั้งหมด (${count} รายการ)`);
    if (alsoRemoveUnconfirmedIssuedDoc && this.swapDocIssued && Array.isArray(this.swapDocHistory) && this.swapDocHistory.length > 0) {
      this.swapDocHistory.shift();
    }
    this.pendingSwaps = [];
    this.swapDocIssued = false;
    if (this.currentStatus === 'review') {
      this.currentStatus = 'draft';
    }
    this.logAudit('ADMIN', 'CLEAR_PENDING_SWAPS', 'DOCUMENT', 'all', count, 0, 'ล้างรายการใบสลับตัวทั้งหมด (กรณีทดสอบ/สลับผิด)');
    this.notify();
    return { success: true, clearedCount: count };
  }

  // ลบเอกสารใบเซ็นสลับที่ออกไปแล้วออกจากประวัติ (กรณีทดสอบ)
  deleteSwapDocHistory(docId) {
    if (!Array.isArray(this.swapDocHistory)) return { success: false, message: 'ไม่พบประวัติเอกสาร' };
    const idx = this.swapDocHistory.findIndex(d => d.id === docId);
    if (idx < 0) return { success: false, message: 'ไม่พบเอกสารที่ต้องการลบ' };

    const removed = this.swapDocHistory.splice(idx, 1)[0];
    if (idx === 0 && this.pendingSwaps && this.pendingSwaps.length > 0) {
      this.swapDocIssued = false;
    }
    this.logAudit('ADMIN', 'DELETE_SWAP_DOC_HISTORY', 'DOCUMENT', removed.docNumber || docId, removed, null, `ลบเอกสารใบเซ็นสลับ ${removed.docNumber || ''} ออกจากประวัติ`);
    this.notify();
    return { success: true, removed, remaining: this.swapDocHistory.length };
  }

  // ล้างประวัติเอกสารใบเซ็นสลับทั้งหมด
  clearSwapDocHistory() {
    const count = (this.swapDocHistory || []).length;
    if (count === 0) return { success: false, message: 'ไม่มีประวัติเอกสารให้ล้าง' };
    this.swapDocHistory = [];
    if (this.pendingSwaps && this.pendingSwaps.length > 0) {
      this.swapDocIssued = false;
    }
    this.logAudit('ADMIN', 'CLEAR_SWAP_DOC_HISTORY', 'DOCUMENT', 'all', count, 0, `ล้างประวัติเอกสารใบเซ็นสลับทั้งหมด (${count} ฉบับ)`);
    this.notify();
    return { success: true, clearedCount: count };
  }

  // --- บันทึก Audit Log (ข้อกำหนด 3.9 & 7.12) ---
  logAudit(actor, action, entityType, entityId, beforeValue, afterValue, reason = '') {
    const logItem = {
      id: `LOG_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString(),
      actor,
      action,
      entityType,
      entityId,
      beforeValue,
      afterValue,
      reason
    };
    this.auditLogs.unshift(logItem);
  }

  // --- การจัดตารางอัตโนมัติ (Solver) พร้อมระบบแก้ปัญหาขาดแคลนผู้คุมอัตโนมัติ 1-Click ---
  runAutoSchedule(onProgress) {
    this.pushUndo('จัดตารางอัตโนมัติ');

    let autoGeneratedNotice = false;

    // หากมีผู้คุมน้อยกว่า 42 คน หรือไม่พอกับรอบสอบทั้งหมด สุ่มสร้างผู้คุม 52 คนให้ทันที
    const activeProctors = this.proctors.filter(p => p.isActive);
    if (activeProctors.length < 42) {
      this.autoGenerateSufficientProctors(52, false);
      autoGeneratedNotice = true;
    }

    // เก็บเฉพาะ locked assignments
    const locked = this.assignments.filter(a => a.status === 'locked');

    let result = solveSchedule({
      allocations: this.allocations,
      sessions: this.sessions,
      proctors: this.proctors,
      rooms: this.rooms,
      unavailabilities: this.unavailabilities,
      lockedAssignments: locked,
      settings: this.settings,
      onProgress
    });

    // หากยังขาดตำแหน่งเนื่องจากติดเงื่อนไขโควต้า ให้สุ่มเพิ่มผู้คุมเป็น 85 คนและรันใหม่อัตโนมัติทันที
    if (!result.success && result.missingSlots > 0) {
      this.autoGenerateSufficientProctors(85, false);
      autoGeneratedNotice = true;

      result = solveSchedule({
        allocations: this.allocations,
        sessions: this.sessions,
        proctors: this.proctors,
        rooms: this.rooms,
        unavailabilities: this.unavailabilities,
        lockedAssignments: locked,
        settings: this.settings,
        onProgress
      });
    }

    result.autoGeneratedNotice = autoGeneratedNotice;

    if (result.success) {
      this.assignments = result.assignments;
      this.currentStatus = 'draft';
      this.hasUnconfirmedChanges = true;
      this.pendingSwaps = [];
      this.swapDocIssued = false;
      this.logAudit('SYSTEM', 'AUTO_SCHEDULE', 'SCHEDULE', 'all', null, `จัดตารางสำเร็จ (${result.assignments.length} ตำแหน่ง ในเวลา ${result.durationMs}ms, คุณภาพ ${result.qualityScore}/100) — รอการยืนยัน`);
      this.notify();
    }

    return result;
  }

  // --- สุ่มสร้างผู้คุมสอบให้เพียงพอกับสนามสอบ CBT อัตโนมัติ (80 คน) ---
  autoGenerateSufficientProctors(count = 80, pushToUndo = true) {
    if (pushToUndo) {
      this.pushUndo(`สุ่มสร้างผู้คุมสอบ ${count} คน`);
    }

    const uniqueDates = new Set(this.sessions.map(s => s.date));
    const dayCount = uniqueDates.size || 2;
    const sessionsPerDay = Math.ceil(this.sessions.length / Math.max(dayCount, 1)) || 3;

    const fresh = generateSeedData({
      seed: Date.now(),
      proctorCount: count,
      dayCount,
      sessionsPerDay,
      roomCount: this.rooms.length || 10
    });

    this.proctors = fresh.proctors;
    this.unavailabilities = fresh.unavailabilities;

    // ล้างเฉพาะการจัดตำแหน่งที่ไม่ตรงกับ ID ผู้คุมชุดใหม่
    const newProctorIds = new Set(this.proctors.map(p => p.id));
    this.assignments = this.assignments.filter(a => newProctorIds.has(a.proctorId));

    this.logAudit('ADMIN', 'AUTO_GENERATE_PROCTORS', 'PROCTORS', 'all', null, `สุ่มสร้างรายชื่ออาจารย์และบุคลากรผู้คุมสอบอัตโนมัติ ${count} ท่าน`);
    this.notify();
    return this.proctors.length;
  }

  // --- สุ่มเพิ่มผู้คุมสอบอีกชุดเข้าไปในระบบ (โดยไม่ลบคนเก่า) ---
  addRandomProctors(count = 20) {
    this.pushUndo(`สุ่มเพิ่มผู้คุมสอบ ${count} คน`);

    const prng = new PRNG(Date.now());
    const existingMaxId = this.proctors.reduce((max, p) => {
      const num = parseInt(p.id.replace(/\D/g, ''), 10) || 0;
      return Math.max(max, num);
    }, 0);

    const FIRST_NAMES = [
      'กิตติศักดิ์', 'ขวัญชัย', 'จิราพร', 'ฉัตรชัย', 'ชลธิชา',
      'ฐิติมา', 'ณัฐพงษ์', 'ดนัย', 'ทศพร', 'ธนากร',
      'นภัสสร', 'ปิยะวัฒน์', 'พงศกร', 'ภัทรดนัย', 'มนัสวี',
      'ยุวดี', 'รังสรรค์', 'ลลิตา', 'วรวิทย์', 'ศิริพร',
      'สมศักดิ์', 'อนันต์', 'อารียา', 'เอกชัย', 'กมลชนก',
      'จิรวัฒน์', 'ชนินทร์', 'ดารินทร์', 'ทรงพล', 'ธวัลรัตน์'
    ];
    const LAST_NAMES = [
      'เจริญสุข', 'พัฒนาวงศ์', 'เลิศวิริยะ', 'สิริวัฒนา', 'มงคลรัตน์',
      'ประเสริฐผล', 'จงบริบูรณ์', 'ทรัพย์มหาศาล', 'วิทยากร', 'รุ่งเรืองกิจ',
      'ธนารักษ์', 'บุญญานุรักษ์', 'เกษมสุข', 'วัฒนเมธี', 'อัครเดชากร'
    ];
    const DEPARTMENTS = [
      'คณะวิทยาศาสตร์และเทคโนโลยี', 'คณะวิศวกรรมศาสตร์', 'คณะบริหารธุรกิจและการบัญชี',
      'คณะมนุษยศาสตร์และสังคมศาสตร์', 'คณะครุศาสตร์และศึกษาศาสตร์', 'ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต',
      'กองบริหารงานวิชาการและการสอบ', 'สำนักวิทยบริการและหอสมุด'
    ];

    const newProctors = [];
    for (let i = 1; i <= count; i++) {
      const idx = existingMaxId + i;
      const proctorId = `P${String(idx).padStart(3, '0')}`;
      const fName = prng.choice(FIRST_NAMES);
      const lName = prng.choice(LAST_NAMES);
      const isFaculty = prng.next() < 0.6;
      const dept = prng.choice(DEPARTMENTS);
      const level = isFaculty || prng.next() < 0.3 ? 'chief' : 'assistant';
      const academicTitle = isFaculty ? prng.choice(['ผศ.ดร.', 'ผศ.', 'อาจารย์ ดร.', 'อาจารย์']) : 'นักวิชาการศึกษา';

      newProctors.push({
        id: proctorId,
        firstName: fName,
        lastName: lName,
        academicTitle,
        seniorityRank: isFaculty ? 8 : 4,
        pool: prng.next() < 0.85 ? 'core' : 'reserve',
        sessionPattern: 'FULL_DAY_PAIRED',
        availableDates: [],
        keepSameRoom: true,
        proctorType: isFaculty ? 'faculty' : 'staff',
        department: dept,
        email: `proctor_${idx}@univ-exam.ac.th`,
        phone: `08${prng.nextInt(10, 99)}-${prng.nextInt(100, 999)}-${prng.nextInt(1000, 9999)}`,
        dailyQuota: 2,
        projectQuota: 6,
        maxHours: 21,
        isActive: true,
        level,
      });
    }

    this.proctors.push(...newProctors);
    this.logAudit('ADMIN', 'ADD_RANDOM_PROCTORS', 'PROCTORS', 'multiple', null, `สุ่มเพิ่มผู้คุมสอบอีก ${count} ท่าน (รวมเป็น ${this.proctors.length} ท่าน)`);
    this.notify();
    return this.proctors.length;
  }

  // --- สุ่มเลือกผู้คุมที่ผ่านเกณฑ์ทันที 1 ท่านใส่ลงในตำแหน่งที่เลือก (Auto-Pick Proctor for Slot) ---
  autoPickProctorForSlot(sessionId, allocationId, roomId, role, currentAssignId, orderIndex = null) {
    let candidates = this.getRecommendedSubstitutes(sessionId, allocationId, role, currentAssignId);
    let allowed = candidates.filter(c => c.allowed);

    // หากไม่มีผู้คุมว่าง ให้สุ่มเพิ่มผู้คุมใหม่ 5 คนทันที
    if (allowed.length === 0) {
      this.addRandomProctors(5);
      candidates = this.getRecommendedSubstitutes(sessionId, allocationId, role, currentAssignId);
      allowed = candidates.filter(c => c.allowed);
    }

    if (allowed.length > 0) {
      const topPick = allowed[0];
      this.assignProctorManually({
        sessionId,
        allocationId,
        roomId,
        role,
        orderIndex,
        proctorId: topPick.proctor.id
      });
      return { success: true, proctor: topPick.proctor, reason: topPick.reason };
    }

    return { success: false, message: 'ไม่สามารถหาผู้คุมที่ผ่านเกณฑ์ได้' };
  }

  // --- การคำนวณจำนวนผู้คุมขั้นต่ำ (Min Proctor Calculator) ---
  calculateMinProctors() {
    return calculateMinimumProctors({
      allocations: this.allocations,
      sessions: this.sessions,
      proctors: this.proctors,
      rooms: this.rooms,
      unavailabilities: this.unavailabilities,
      settings: this.settings
    });
  }

  // --- การแก้ด้วยมือ (Manual Override) ---
  assignProctorManually({ sessionId, allocationId, roomId, proctorId, role, orderIndex = null, reason = '', doSwap = true }) {
    this.pushUndo(`เปลี่ยนผู้คุมในห้อง ${roomId || 'สำรอง'}`);
    const resolvedOrderIndex = orderIndex || (role === 'chief' ? 1 : (role === 'reserve' ? 1 : 2));

    // ค้นหาผู้คุมเดิมในตำแหน่งนี้ (แยกผู้ช่วย 1/2 และสำรองหลายคนด้วย orderIndex เมื่อระบุ)
    const existingInSlotIndex = this.assignments.findIndex(a => {
      if (role === 'reserve') {
        if (orderIndex != null) {
          return a.sessionId === sessionId && a.role === 'reserve' && (a.orderIndex || 1) === resolvedOrderIndex;
        }
        return a.sessionId === sessionId && a.allocationId === allocationId && a.role === 'reserve';
      }
      if (orderIndex != null && role === 'proctor') {
        return a.allocationId === allocationId && a.role === role && (a.orderIndex || 2) === resolvedOrderIndex;
      }
      return a.allocationId === allocationId && a.role === role;
    });

    const previousProctorId = existingInSlotIndex >= 0 ? this.assignments[existingInSlotIndex].proctorId : null;

    // ตรวจสอบว่า proctorId ใหม่ที่เลือกมา มีตำแหน่งอื่นในรอบเดียวกันนี้อยู่แล้วหรือไม่
    const otherSlotIndex = this.assignments.findIndex(a => a.sessionId === sessionId && a.proctorId === proctorId);
    const otherSlotSnapshot = otherSlotIndex >= 0 ? { ...this.assignments[otherSlotIndex] } : null;

    if (otherSlotIndex >= 0) {
      const otherSlot = this.assignments[otherSlotIndex];
      const prevProctor = previousProctorId ? this.proctors.find(p => p.id === previousProctorId) : null;
      const canPrevTakeOther = Boolean(
        doSwap && previousProctorId && prevProctor && (
          otherSlot.role !== 'chief' || prevProctor.level === 'chief' || prevProctor.proctorType === 'faculty'
        )
      );
      if (canPrevTakeOther) {
        const sessionMap = new Map(this.sessions.map(s => [s.id, s]));
        const proctorMap = new Map(this.proctors.map(p => [p.id, p]));
        const tempAssigns = this.assignments.filter((_, idx) => idx !== existingInSlotIndex && idx !== otherSlotIndex);
        const swapCheck = canProctorTakeSlot({
          proctorId: previousProctorId,
          sessionId: otherSlot.sessionId,
          allocationId: otherSlot.allocationId,
          role: otherSlot.role,
          currentAssignments: tempAssigns,
          sessionMap,
          proctorMap,
          unavailabilities: this.unavailabilities,
          settings: this.settings
        });
        if (swapCheck.allowed) {
          this.assignments[otherSlotIndex].proctorId = previousProctorId;
          this.assignments[otherSlotIndex].status = 'confirmed';
          this.assignments[otherSlotIndex].source = 'manual';
          this.assignments[otherSlotIndex].reason = `สลับตัวกับ ${proctorId}`;
        } else {
          this.assignments.splice(otherSlotIndex, 1);
        }
      } else {
        // นำออกจากตำแหน่งเดิม
        this.assignments.splice(otherSlotIndex, 1);
      }
    }

    // ลบการจัดเดิมในตำแหน่งนี้ออก (ถ้ามี)
    const currentSlotAfterIndex = this.assignments.findIndex(a => {
      if (role === 'reserve') {
        if (orderIndex != null) {
          return a.sessionId === sessionId && a.role === 'reserve' && (a.orderIndex || 1) === resolvedOrderIndex;
        }
        return a.sessionId === sessionId && a.allocationId === allocationId && a.role === 'reserve';
      }
      if (orderIndex != null && role === 'proctor') {
        return a.allocationId === allocationId && a.role === role && (a.orderIndex || 2) === resolvedOrderIndex;
      }
      return a.allocationId === allocationId && a.role === role;
    });
    if (currentSlotAfterIndex >= 0) {
      this.assignments.splice(currentSlotAfterIndex, 1);
    }

    // สร้าง assignment ใหม่
    const newAssignment = {
      id: `assign_manual_${sessionId}_${proctorId}_${Date.now()}`,
      allocationId: allocationId || `RESERVE_${sessionId}`,
      sessionId,
      roomId,
      proctorId,
      role,
      orderIndex: resolvedOrderIndex,
      status: 'confirmed',
      source: 'manual',
      reason: reason || 'ปรับเปลี่ยนด้วยตนเองโดยผู้ประสานงาน'
    };

    this.assignments.push(newAssignment);
    if (previousProctorId && previousProctorId !== proctorId) {
      if (otherSlotSnapshot && doSwap) {
        this.recordPendingSwap({
          type: 'SWAP',
          sessionId,
          targetSessionId: otherSlotSnapshot.sessionId,
          fromProctorId: previousProctorId,
          toProctorId: proctorId,
          fromRoomId: roomId,
          toRoomId: otherSlotSnapshot.roomId,
          fromRole: role,
          toRole: otherSlotSnapshot.role,
          reason: reason || 'สลับตัวกรรมการกำกับการสอบ (เลือกเปลี่ยนตัว)'
        });
      } else {
        this.recordPendingSwap({
          type: 'REPLACE',
          sessionId,
          fromProctorId: previousProctorId,
          toProctorId: proctorId,
          fromRoomId: roomId,
          toRoomId: roomId,
          fromRole: role,
          toRole: role,
          reason: reason || 'เปลี่ยนตัวกรรมการกำกับการสอบ'
        });
      }
    } else {
      this.hasUnconfirmedChanges = true;
      this.currentStatus = 'draft';
    }
    this.logAudit('ADMIN', 'MANUAL_EDIT', 'ASSIGNMENT', newAssignment.id, previousProctorId, newAssignment, reason);
    this.notify();
  }

  // --- การลากวางเพื่อย้ายหรือสลับตัวผู้คุมสอบ (Drag & Drop Reassign / Swap) ---
  dragAndDropReassign({
    sourceAssignId,
    targetSessionId,
    targetAllocId,
    targetRoomId,
    targetRole,
    targetOrderIndex = 1,
    targetAssignId = null
  }) {
    const sourceAssign = this.assignments.find(a => a.id === sourceAssignId);
    if (!sourceAssign) {
      return { success: false, message: 'ไม่พบข้อมูลผู้คุมที่ถูกลาก' };
    }

    const proctor1 = this.proctors.find(p => p.id === sourceAssign.proctorId);
    if (!proctor1) {
      return { success: false, message: 'ไม่พบประวัติผู้คุมสอบ' };
    }

    const sessionMap = new Map(this.sessions.map(s => [s.id, s]));
    const proctorMap = new Map(this.proctors.map(p => [p.id, p]));

    // ตรวจสอบว่าช่องปลายทางมีผู้คุมอยู่แล้วหรือไม่
    let targetAssign = null;
    if (targetAssignId) {
      targetAssign = this.assignments.find(a => a.id === targetAssignId);
    } else {
      targetAssign = this.assignments.find(a => {
        if (targetRole === 'reserve') {
          if (targetOrderIndex != null) {
            return a.sessionId === targetSessionId && a.role === 'reserve' && (a.orderIndex || 1) === targetOrderIndex;
          }
          return a.sessionId === targetSessionId && a.allocationId === targetAllocId && a.role === 'reserve';
        }
        return a.allocationId === targetAllocId && a.role === targetRole && (a.orderIndex || (targetRole === 'chief' ? 1 : 2)) === targetOrderIndex;
      });
    }

    // กรณีที่ 1: ลากมาช่องเดิมของตัวเอง
    if (targetAssign && targetAssign.id === sourceAssign.id) {
      return { success: true, message: 'ตำแหน่งเดิม' };
    }

    // กรณีที่ 2: สลับตัวผู้คุม (SWAP) เมื่อช่องปลายทางมีคนอยู่แล้ว
    if (targetAssign) {
      const proctor2 = this.proctors.find(p => p.id === targetAssign.proctorId);
      if (!proctor2) {
        return { success: false, message: 'ไม่พบข้อมูลผู้คุมในตำแหน่งปลายทาง' };
      }

      // ตรวจสอบเงื่อนไข proctor1 ในตำแหน่งปลายทาง
      const assignmentsWithoutBoth = this.assignments.filter(a => a.id !== sourceAssign.id && a.id !== targetAssign.id);

      const check1 = canProctorTakeSlot({
        proctorId: proctor1.id,
        sessionId: targetSessionId,
        allocationId: targetAllocId,
        role: targetRole,
        currentAssignments: assignmentsWithoutBoth,
        sessionMap,
        proctorMap,
        unavailabilities: this.unavailabilities,
        settings: this.settings
      });

      if (!check1.allowed) {
        return {
          success: false,
          message: `ไม่สามารถสลับได้: ${proctor1.firstName} ${check1.reason}`
        };
      }

      // ตรวจสอบเงื่อนไข proctor2 ในตำแหน่งต้นทาง
      const check2 = canProctorTakeSlot({
        proctorId: proctor2.id,
        sessionId: sourceAssign.sessionId,
        allocationId: sourceAssign.allocationId,
        role: sourceAssign.role,
        currentAssignments: [...assignmentsWithoutBoth, { ...targetAssign, proctorId: proctor1.id, allocationId: targetAllocId, sessionId: targetSessionId, role: targetRole }],
        sessionMap,
        proctorMap,
        unavailabilities: this.unavailabilities,
        settings: this.settings
      });

      if (!check2.allowed) {
        return {
          success: false,
          message: `ไม่สามารถสลับได้: ${proctor2.firstName} ${check2.reason}`
        };
      }

      // ผ่านเกณฑ์ทั้งคู่ ดำเนินการสลับตัว!
      this.pushUndo(`สลับตัว ${proctor1.firstName} ⇄ ${proctor2.firstName}`);
      const origSourceSessionId = sourceAssign.sessionId;
      const origSourceRoomId = sourceAssign.roomId;
      const origSourceRole = sourceAssign.role;
      const origTargetSessionId = targetAssign.sessionId;
      const origTargetRoomId = targetAssign.roomId;
      const origTargetRole = targetAssign.role;

      const tempP1 = sourceAssign.proctorId;
      sourceAssign.proctorId = targetAssign.proctorId;
      sourceAssign.status = 'confirmed';
      sourceAssign.source = 'manual';
      sourceAssign.reason = `สลับตัวกับ ${proctor1.firstName} (ลากวาง Swap)`;

      targetAssign.proctorId = tempP1;
      targetAssign.status = 'confirmed';
      targetAssign.source = 'manual';
      targetAssign.reason = `สลับตัวกับ ${proctor2.firstName} (ลากวาง Swap)`;

      this.recordPendingSwap({
        type: 'SWAP',
        sessionId: origSourceSessionId,
        targetSessionId: origTargetSessionId,
        fromProctorId: proctor1.id,
        toProctorId: proctor2.id,
        fromRoomId: origSourceRoomId,
        toRoomId: origTargetRoomId,
        fromRole: origSourceRole,
        toRole: origTargetRole,
        reason: `ลากสลับตัวระหว่าง ${proctor1.firstName} กับ ${proctor2.firstName}`
      });

      this.logAudit('ADMIN', 'DRAG_SWAP', 'ASSIGNMENT', sourceAssign.id, null, { p1: proctor1.id, p2: proctor2.id }, `ลากสลับตัว ${proctor1.firstName} กับ ${proctor2.firstName}`);
      this.notify();
      if (this._lastPersistRejectedByConflict) {
        return {
          success: false,
          message: 'ข้อมูลถูกแก้ไขจากอีกหน้าต่าง การสลับล่าสุดยังไม่ถูกบันทึก กรุณาทำซ้ำบนข้อมูลล่าสุด'
        };
      }
      return {
        success: true,
        requiresSwapDoc: true,
        message: `สลับตัว ${proctor1.firstName} กับ ${proctor2.firstName} สำเร็จ — กรุณาออกใบเซ็นสลับส่งตรวจก่อนยืนยันตาราง`
      };
    }

    // กรณีที่ 3: ย้ายไปยังช่องว่าง (MOVE)
    const assignmentsWithoutSource = this.assignments.filter(a => a.id !== sourceAssign.id);
    const checkMove = canProctorTakeSlot({
      proctorId: proctor1.id,
      sessionId: targetSessionId,
      allocationId: targetAllocId,
      role: targetRole,
      currentAssignments: assignmentsWithoutSource,
      sessionMap,
      proctorMap,
      unavailabilities: this.unavailabilities,
      settings: this.settings
    });

    if (!checkMove.allowed) {
      return {
        success: false,
        message: `ไม่สามารถย้ายได้: ${proctor1.firstName} ${checkMove.reason}`
      };
    }

    // ดำเนินการย้าย
    this.pushUndo(`ย้าย ${proctor1.firstName} ไปห้อง ${targetRoomId || 'สำรอง'}`);
    const prevSessionId = sourceAssign.sessionId;
    const prevRoomId = sourceAssign.roomId;
    const prevRole = sourceAssign.role;

    sourceAssign.sessionId = targetSessionId;
    sourceAssign.allocationId = targetAllocId;
    sourceAssign.roomId = targetRoomId;
    sourceAssign.role = targetRole;
    sourceAssign.orderIndex = targetOrderIndex;
    sourceAssign.status = 'confirmed';
    sourceAssign.source = 'manual';
    sourceAssign.reason = `ลากย้ายตำแหน่งมายังห้อง ${targetRoomId || 'สำรอง'}`;

    this.recordPendingSwap({
      type: 'MOVE',
      sessionId: prevSessionId,
      targetSessionId,
      fromProctorId: proctor1.id,
      toProctorId: null,
      fromRoomId: prevRoomId,
      toRoomId: targetRoomId,
      fromRole: prevRole,
      toRole: targetRole,
      reason: `ลากย้ายตำแหน่ง ${proctor1.firstName} ไปยัง ${this.getRoomDisplayLabel(targetRoomId, targetRole)}`
    });

    this.logAudit('ADMIN', 'DRAG_MOVE', 'ASSIGNMENT', sourceAssign.id, null, sourceAssign, `ลากย้าย ${proctor1.firstName} ไปรอบ ${targetSessionId} ห้อง ${targetRoomId}`);
    this.notify();
    if (this._lastPersistRejectedByConflict) {
      return {
        success: false,
        message: 'ข้อมูลถูกแก้ไขจากอีกหน้าต่าง การย้ายล่าสุดยังไม่ถูกบันทึก กรุณาทำซ้ำบนข้อมูลล่าสุด'
      };
    }
    return {
      success: true,
      requiresSwapDoc: true,
      message: `ย้าย ${proctor1.firstName} ไปยังห้อง ${targetRoomId || 'สำรอง'} สำเร็จ — กรุณาออกใบเซ็นสลับส่งตรวจก่อนยืนยันตาราง`
    };
  }

  // --- ปรับโควต้าและวันที่สะดวกของผู้คุมสอบแบบรวดเร็ว (Update Quota & Available Dates) ---
  updateProctorQuotaAndDates(proctorId, { dailyQuota, projectQuota, availableDates, sessionPattern }) {
    const p = this.proctors.find(item => item.id === proctorId);
    if (!p) return false;

    this.pushUndo(`ปรับโควต้า/วันที่ของ ${p.firstName}`);
    if (dailyQuota !== undefined) p.dailyQuota = Number(dailyQuota);
    if (projectQuota !== undefined) p.projectQuota = Number(projectQuota);
    if (availableDates !== undefined) p.availableDates = availableDates;
    if (sessionPattern !== undefined) p.sessionPattern = sessionPattern;

    this.logAudit('ADMIN', 'UPDATE_QUOTA_DATES', 'PROCTOR', proctorId, null, { dailyQuota, projectQuota, availableDates, sessionPattern }, `ปรับโควต้าเป็น ${p.projectQuota} รอบ, วันสะดวก: ${p.availableDates?.join(', ') || 'ทุกวัน'}`);
    this.notify();
    return true;
  }

  // สลับ Pool (Core / Reserve) ของผู้คุมสอบรายคน
  toggleProctorPool(proctorId) {
    const p = this.proctors.find(item => item.id === proctorId);
    if (!p) return false;
    this.pushUndo(`เปลี่ยนกลุ่มของ ${p.firstName}`);
    p.pool = p.pool === 'reserve' ? 'core' : 'reserve';
    this.logAudit('ADMIN', 'TOGGLE_POOL', 'PROCTOR', proctorId, null, { pool: p.pool }, `เปลี่ยนกลุ่มบุคลากรเป็น ${p.pool === 'reserve' ? 'กลุ่มสำรอง (Reserve)' : 'กลุ่มหลัก (Core)'}`);
    this.notify();
    return true;
  }

  // ตั้งค่า Pool ของผู้คุมสอบทั้งหมดพร้อมกัน
  setAllProctorsPool(poolType = 'core') {
    this.pushUndo(`ตั้งบุคลากรทั้งหมดเป็น ${poolType}`);
    this.proctors.forEach(p => {
      p.pool = poolType;
    });
    this.logAudit('ADMIN', 'SET_ALL_POOL', 'PROCTOR', 'ALL', null, { pool: poolType }, `ตั้งบุคลากรทั้งหมดเป็น ${poolType === 'reserve' ? 'กลุ่มสำรอง' : 'กลุ่มหลัก'}`);
    this.notify();
  }

  // ดึงบุคลากรจากฐานข้อมูลมหาวิทยาลัย (Master Staff) เข้าสู่โครงการสอบปัจจุบัน
  addProctorsFromMaster(staffIds, targetPool = 'core') {
    if (!Array.isArray(staffIds) || staffIds.length === 0) return 0;
    const staffIdSet = new Set(staffIds.map(String));
    let affectedCount = 0;

    this.pushUndo(`ดึงบุคลากร ${staffIds.length} ท่านเข้าสู่โครงการสอบ`);

    const existingMap = new Map();
    this.proctors.forEach(p => existingMap.set(String(p.id), p));

    (this.masterStaff || []).forEach(staff => {
      const sId = String(staff.id);
      if (staffIdSet.has(sId)) {
        if (existingMap.has(sId)) {
          const p = existingMap.get(sId);
          p.pool = targetPool;
          p.isActive = true;
          affectedCount++;
        } else {
          const isFaculty = staff.academicTitle?.includes('อาจารย์') || staff.academicTitle?.includes('ศ.') || staff.academicTitle?.includes('รศ.') || staff.academicTitle?.includes('ผศ.');
          const newProctor = {
            id: sId,
            academicTitle: staff.academicTitle || '',
            firstName: staff.firstName || '',
            lastName: staff.lastName || '',
            proctorType: staff.proctorType || (isFaculty ? 'faculty' : 'staff'),
            level: (staff.level === 'chief' || staff.level === 'standard') ? staff.level : (isFaculty ? 'chief' : 'standard'),
            seniorityRank: staff.seniorityRank || (staff.academicTitle?.includes('ศ.') || staff.academicTitle?.includes('รศ.') ? 1 : staff.academicTitle?.includes('ผศ.') ? 2 : 3),
            department: staff.department || 'มหาวิทยาลัยราชภัฏบุรีรัมย์',
            unit: staff.unit || staff.department || 'มหาวิทยาลัยราชภัฏบุรีรัมย์',
            subUnit: staff.subUnit || staff.department || 'มหาวิทยาลัยราชภัฏบุรีรัมย์',
            email: staff.email || `${sId}@bru.ac.th`,
            phone: staff.phone || '',
            projectQuota: 6,
            dailyQuota: 2,
            availableDates: ['2026-03-27', '2026-03-28', '2026-03-29'],
            sessionPattern: 'any',
            pool: targetPool,
            keepSameRoom: false,
            maxHours: 8,
            isActive: true,
            position: staff.position || '',
            systemRole: staff.systemRole || 'proctor'
          };
          this.proctors.push(newProctor);
          existingMap.set(sId, newProctor);
          affectedCount++;
        }
      }
    });

    this.logAudit('ADMIN', 'IMPORT_PROCTORS', 'PROCTOR', targetPool, null, `ดึงบุคลากรเข้าโครงการสอบ ${affectedCount} ท่าน (กลุ่ม ${targetPool === 'core' ? 'หลัก Core' : 'สำรอง Reserve'})`);
    this.notify();
    return affectedCount;
  }

  // ปรับโควต้าของผู้คุมสอบรายคน
  updateProctorQuota(proctorId, quota) {
    const p = this.proctors.find(item => item.id === proctorId);
    if (!p) return false;
    this.pushUndo(`ปรับโควต้าของ ${p.firstName}`);
    p.projectQuota = Number(quota);
    this.logAudit('ADMIN', 'UPDATE_QUOTA', 'PROCTOR', proctorId, null, { projectQuota: p.projectQuota }, `ปรับโควต้าสูงสุดเป็น ${p.projectQuota} รอบ`);
    this.notify();
    return true;
  }

  // ปรับ Session Pattern ของผู้คุมสอบ
  updateProctorSessionPattern(proctorId, pattern) {
    const p = this.proctors.find(item => item.id === proctorId);
    if (!p) return false;
    this.pushUndo(`ปรับรูปแบบคุมสอบของ ${p.firstName}`);
    p.sessionPattern = pattern;
    this.logAudit('ADMIN', 'UPDATE_PATTERN', 'PROCTOR', proctorId, null, { sessionPattern: pattern }, `ปรับรูปแบบคุมสอบเป็น ${pattern || 'ไม่ระบุ'}`);
    this.notify();
    return true;
  }

  // สลับความสะดวกในแต่ละรอบการสอบ (Toggle Availability per Session)
  toggleProctorSessionAvailability(proctorId, sessionId) {
    const p = this.proctors.find(item => item.id === proctorId);
    const session = this.sessions.find(s => s.id === sessionId);
    if (!p || !session) return false;

    this.pushUndo(`ปรับความสะดวกของ ${p.firstName}`);
    const existingIdx = this.unavailabilities.findIndex(u => u.proctorId === proctorId && u.sessionId === sessionId);
    if (existingIdx >= 0) {
      this.unavailabilities.splice(existingIdx, 1);
      this.logAudit('ADMIN', 'SET_AVAILABLE', 'PROCTOR', proctorId, null, { sessionId }, `แจ้งสะดวกในรอบ ${session.name || sessionId}`);
    } else {
      this.unavailabilities.push({
        id: `U_${proctorId}_${sessionId}_${Date.now()}`,
        proctorId: proctorId,
        sessionId: sessionId,
        startTime: session.startTime,
        endTime: session.endTime,
        reason: 'ติดภารกิจ/แจ้งไม่สะดวก'
      });
      this.logAudit('ADMIN', 'SET_UNAVAILABLE', 'PROCTOR', proctorId, null, { sessionId }, `แจ้งไม่สะดวกในรอบ ${session.name || sessionId}`);
    }
    this.notify();
    return true;
  }

  // ตั้งค่าให้สะดวกทุกรอบการสอบ
  setProctorAllSessionsAvailable(proctorId) {
    const p = this.proctors.find(item => item.id === proctorId);
    if (!p) return false;
    this.pushUndo(`ตั้ง ${p.firstName} สะดวกทุกรอบ`);
    this.unavailabilities = this.unavailabilities.filter(u => u.proctorId !== proctorId);
    this.logAudit('ADMIN', 'SET_ALL_SESSIONS_AVAILABLE', 'PROCTOR', proctorId, null, null, `เปิดสถานะสะดวกทุกรอบ`);
    this.notify();
  }

  // จำลองข้อมูลโควต้าและเงื่อนไขเริ่มต้น (Preset Quota & Conditions)
  presetDefaultQuotas() {
    this.pushUndo('จำลองข้อมูลโควต้าและเงื่อนไข');
    this.proctors.forEach((p, idx) => {
      p.pool = idx < 45 ? 'core' : 'reserve';
      p.projectQuota = p.proctorType === 'faculty' ? 4 : 2;
      p.sessionPattern = idx % 3 === 0 ? 'FULL_DAY_PAIRED' : (idx % 3 === 1 ? 'SINGLE_PER_DAY' : 'ANY');
    });
    this.logAudit('ADMIN', 'PRESET_QUOTAS', 'SYSTEM', 'ALL', null, null, 'จำลองโควต้าและเงื่อนไขเริ่มต้น (อาจารย์ 4 รอบ, เจ้าหน้าที่ 2 รอบ)');
    this.notify();
  }

  // รีเซ็ตโควต้าและเงื่อนไขทั้งหมด
  resetAllProctorQuotas() {
    this.pushUndo('รีเซ็ตโควต้าทั้งหมด');
    this.proctors.forEach(p => {
      p.pool = 'core';
      p.projectQuota = 3;
      p.sessionPattern = '';
    });
    this.logAudit('ADMIN', 'RESET_QUOTAS', 'SYSTEM', 'ALL', null, null, 'รีเซ็ตโควต้าทั้งหมดเป็น 3 รอบ และกลุ่มหลัก');
    this.notify();
  }

  // ลบผู้คุมออกจากตำแหน่ง
  removeAssignment(assignmentId) {
    const idx = this.assignments.findIndex(a => a.id === assignmentId);
    if (idx >= 0) {
      this.pushUndo('ลบผู้คุมออกจากห้อง');
      const removed = this.assignments.splice(idx, 1)[0];
      this.hasUnconfirmedChanges = true;
      this.currentStatus = 'draft';
      this.logAudit('ADMIN', 'REMOVE_ASSIGNMENT', 'ASSIGNMENT', assignmentId, removed, null);
      this.notify();
    }
  }

  // สลับหรือล็อก (Toggle Lock)
  toggleLockAssignment(assignmentId) {
    const a = this.assignments.find(item => item.id === assignmentId);
    if (a) {
      this.pushUndo(`เปลี่ยนสถานะล็อก ${a.proctorId}`);
      a.status = a.status === 'locked' ? 'confirmed' : 'locked';
      this.hasUnconfirmedChanges = true;
      this.currentStatus = 'draft';
      this.logAudit('ADMIN', 'TOGGLE_LOCK', 'ASSIGNMENT', assignmentId, null, a.status);
      this.notify();
    }
  }

  // ล้างการจัดตารางทั้งหมด (Clear Schedule)
  clearSchedule(clearLocked = false) {
    this.pushUndo('ล้างตารางการจัดสอบทั้งหมด');
    const beforeCount = this.assignments.length;
    if (clearLocked) {
      this.assignments = [];
      this.confirmedAssignments = [];
    } else {
      this.assignments = this.assignments.filter(a => a.status === 'locked');
      this.confirmedAssignments = (this.confirmedAssignments || []).filter(a => a.status === 'locked');
    }
    this.currentStatus = 'draft';
    this.hasUnconfirmedChanges = false;
    this.pendingSwaps = [];
    this.swapDocIssued = false;
    this.lastConfirmedAt = null;
    this.updatedAt = Date.now();
    this.logAudit('ADMIN', 'CLEAR_SCHEDULE', 'SCHEDULE', 'all', beforeCount, this.assignments.length, 'ล้างผลการจัดตาราง');
    this.notify();
  }

  // ล้างผู้คุมเฉพาะในรอบสอบที่ระบุ
  clearSessionAssignments(sessionId) {
    this.pushUndo(`ล้างผู้คุมในรอบ ${sessionId}`);
    const beforeCount = this.assignments.length;
    this.assignments = this.assignments.filter(a => a.sessionId !== sessionId);
    this.confirmedAssignments = (this.confirmedAssignments || []).filter(a => a.sessionId !== sessionId);
    this.hasUnconfirmedChanges = true;
    this.currentStatus = 'draft';
    this.updatedAt = Date.now();
    this.logAudit('ADMIN', 'CLEAR_SESSION', 'SESSION', sessionId, beforeCount, this.assignments.length, `ล้างผู้คุมในรอบ ${sessionId}`);
    this.notify();
  }

  // --- การจัดการข้อมูลบุคลากรกลาง (Master Staff Directory CRUD) ---
  saveMasterStaff(data) {
    if (!Array.isArray(this.masterStaff)) this.masterStaff = [];
    const oldId = data.originalId ? String(data.originalId).trim() : '';
    let id = data.id ? String(data.id).trim() : '';
    if (!id) {
      const maxNum = this.masterStaff.reduce((max, p) => {
        const num = parseInt(String(p.id).replace(/\D/g, ''), 10);
        return isNaN(num) ? max : Math.max(max, num);
      }, 0);
      id = `P${String(maxNum + 1).padStart(3, '0')}`;
    }

    const searchId = oldId || id;
    const mIdx = this.masterStaff.findIndex(p => String(p.id) === String(searchId));
    const existing = mIdx >= 0 ? this.masterStaff[mIdx] : null;

    const unitVal = (data.unit !== undefined ? data.unit : (data.department || existing?.unit || existing?.department || 'มหาวิทยาลัยราชภัฏบุรีรัมย์')).trim();
    const proctorType = data.proctorType || existing?.proctorType || 'staff';
    const level = data.level || (proctorType === 'faculty' ? 'chief' : 'assistant');

    const staffObj = {
      ...(existing || {}),
      id,
      nationalId: data.nationalId !== undefined ? String(data.nationalId).trim() : (existing?.nationalId || ''),
      academicTitle: data.academicTitle !== undefined ? data.academicTitle : (existing?.academicTitle || ''),
      firstName: data.firstName || existing?.firstName || '',
      lastName: data.lastName || existing?.lastName || '',
      fullName: `${data.academicTitle ? data.academicTitle + ' ' : ''}${data.firstName || ''} ${data.lastName || ''}`.trim(),
      position: data.position !== undefined ? data.position : (existing?.position || (proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่')),
      proctorType,
      level,
      seniorityRank: data.seniorityRank !== undefined ? Number(data.seniorityRank) : (existing?.seniorityRank || (proctorType === 'faculty' ? 7 : 4)),
      unit: unitVal,
      department: unitVal,
      subUnit: data.subUnit !== undefined ? data.subUnit : (existing?.subUnit || ''),
      email: data.email !== undefined ? data.email : (existing?.email || ''),
      phone: data.phone !== undefined ? data.phone : (existing?.phone || ''),
      systemRole: this.resolveSystemRole(id, data.systemRole, existing?.systemRole || 'proctor'),
      isActive: data.isActive !== undefined ? Boolean(data.isActive) : (existing?.isActive !== false),
      dailyQuota: data.dailyQuota !== undefined ? Number(data.dailyQuota) : (existing?.dailyQuota ?? 2),
      projectQuota: data.projectQuota !== undefined ? Number(data.projectQuota) : (existing?.projectQuota ?? 6),
      maxHours: data.maxHours !== undefined ? Number(data.maxHours) : (existing?.maxHours ?? 18),
      availableDates: Array.isArray(data.availableDates) ? data.availableDates : (existing?.availableDates || ['2026-03-27', '2026-03-28', '2026-03-29'])
    };

    if (mIdx >= 0) {
      this.masterStaff[mIdx] = staffObj;
    } else {
      this.masterStaff.unshift(staffObj);
    }

    // ถ้าบุคคลนี้อยู่ในผู้คุมสอบของโครงการสอบปัจจุบันด้วย ให้อัปเดตข้อมูลตรงกัน
    const pIdx = this.proctors.findIndex(p => String(p.id) === String(searchId));
    if (pIdx >= 0) {
      this.proctors[pIdx] = {
        ...this.proctors[pIdx],
        id: staffObj.id,
        nationalId: staffObj.nationalId,
        academicTitle: staffObj.academicTitle,
        firstName: staffObj.firstName,
        lastName: staffObj.lastName,
        position: staffObj.position,
        proctorType: staffObj.proctorType,
        level: staffObj.level,
        unit: staffObj.unit,
        department: staffObj.department,
        subUnit: staffObj.subUnit,
        email: staffObj.email,
        phone: staffObj.phone,
        systemRole: staffObj.systemRole,
        isActive: staffObj.isActive
      };
    }

    // Sync directly to PostgreSQL master_personnel table
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      fetch('/api/master-staff/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(staffObj)
      }).catch(err => console.warn('Sync master staff failed:', err));
    }

    this.logAudit('ADMIN', mIdx >= 0 ? 'UPDATE' : 'CREATE', 'MASTER_STAFF', id, existing, staffObj, mIdx >= 0 ? 'แก้ไขข้อมูลบุคลากร' : 'เพิ่มบุคลากรใหม่');
    this.notify();
    return staffObj;
  }

  deleteMasterStaff(staffId) {
    if (this.isHeadAdminId(staffId)) return false;
    if (!Array.isArray(this.masterStaff)) return false;
    const idx = this.masterStaff.findIndex(p => String(p.id) === String(staffId));
    if (idx >= 0) {
      const removed = this.masterStaff.splice(idx, 1)[0];
      // ลบออกจากผู้คุมสอบในโครงการสอบปัจจุบันด้วย (ถ้ามี)
      const pIdx = this.proctors.findIndex(p => String(p.id) === String(staffId));
      if (pIdx >= 0) {
        this.proctors.splice(pIdx, 1);
        this.assignments = this.assignments.filter(a => String(a.proctorId) !== String(staffId));
        this.unavailabilities = this.unavailabilities.filter(u => String(u.proctorId) !== String(staffId));
      }
      if (typeof window !== 'undefined' && typeof fetch === 'function') {
        fetch('/api/master-staff/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: staffId })
        }).catch(err => console.warn('Delete master staff sync failed:', err));
      }
      this.logAudit('ADMIN', 'DELETE', 'MASTER_STAFF', staffId, removed, null, 'ลบข้อมูลบุคลากรออกจากระบบ');
      this.notify();
      return true;
    }
    return false;
  }

  // --- การจัดการข้อมูลหลัก (Master Data CRUD) ---
  saveProctor(data) {
    const isNew = !data.id || !this.proctors.some(p => p.id === data.id);
    let id = data.id;
    if (isNew && !id) {
      const maxNum = this.proctors.reduce((max, p) => {
        const num = parseInt(p.id.replace(/\D/g, ''), 10);
        return isNaN(num) ? max : Math.max(max, num);
      }, 0);
      id = `P${String(maxNum + 1).padStart(3, '0')}`;
    }

    const idx = this.proctors.findIndex(p => p.id === id);
    const existing = idx >= 0 ? this.proctors[idx] : null;

    // หากผู้ใช้ทั่วไปแก้ไขข้อมูลตนเอง (ไม่ใช่ Admin) จะไม่อนุญาตให้แก้ไขสิทธิ์บริหารหรือลำดับอาวุโส (แต่ปรับโควต้าและความพร้อมของตนเองได้)
    const isSelfEdit = !this.isAdmin() && this.currentUser?.proctorId === id;

    const unitVal = data.unit !== undefined ? data.unit : (data.department || existing?.unit || existing?.department || 'ทั่วไป');
    const proctorObj = {
      id,
      academicTitle: data.academicTitle !== undefined ? data.academicTitle : (existing?.academicTitle || ''),
      firstName: data.firstName !== undefined ? (data.firstName || existing?.firstName || 'ไม่ระบุชื่อ') : (existing?.firstName || 'ไม่ระบุชื่อ'),
      lastName: data.lastName !== undefined ? data.lastName : (existing?.lastName || ''),
      position: data.position !== undefined ? data.position : (existing?.position || ((data.proctorType || existing?.proctorType) === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่')),
      proctorType: isSelfEdit ? (existing?.proctorType || 'faculty') : (data.proctorType || existing?.proctorType || 'faculty'),
      level: isSelfEdit ? (existing?.level || 'assistant') : (data.level || existing?.level || 'assistant'),
      seniorityRank: isSelfEdit ? (existing?.seniorityRank || 4) : (data.seniorityRank !== undefined ? Number(data.seniorityRank) : (existing?.seniorityRank || ((data.proctorType || existing?.proctorType) === 'faculty' ? 7 : 4))),
      unit: unitVal,
      subUnit: data.subUnit !== undefined ? data.subUnit : (existing?.subUnit || ''),
      unitNeedsReview: data.unitNeedsReview !== undefined ? Boolean(data.unitNeedsReview) : (existing?.unitNeedsReview || false),
      department: unitVal,
      email: data.email !== undefined ? (data.email || existing?.email || `${id.toLowerCase()}@bru.ac.th`) : (existing?.email || `${id.toLowerCase()}@bru.ac.th`),
      phone: data.phone !== undefined
        ? (data.phone === '081-000-0000' ? '' : (data.phone || ''))
        : (existing?.phone === '081-000-0000' ? '' : (existing?.phone || '')),
      dailyQuota: data.dailyQuota !== undefined ? Number(data.dailyQuota) : (existing?.dailyQuota ?? 2),
      projectQuota: data.projectQuota !== undefined ? Number(data.projectQuota) : (existing?.projectQuota ?? 6),
      maxHours: data.maxHours !== undefined ? Number(data.maxHours) : (existing?.maxHours ?? 18),
      availableDates: data.availableDates !== undefined ? data.availableDates : (existing?.availableDates || []),
      sessionPattern: data.sessionPattern !== undefined ? data.sessionPattern : (existing?.sessionPattern || ''),
      keepSameRoom: data.keepSameRoom !== undefined ? Boolean(data.keepSameRoom) : (existing?.keepSameRoom !== undefined ? existing.keepSameRoom : true),
      pool: isSelfEdit ? (existing?.pool || 'core') : (data.pool || existing?.pool || 'core'),
      isActive: data.isActive !== undefined ? Boolean(data.isActive) : (existing?.isActive !== false),
      systemRole: isSelfEdit
        ? (existing?.systemRole || 'proctor')
        : this.resolveSystemRole(id, data.systemRole !== undefined ? data.systemRole : existing?.systemRole, existing?.systemRole || 'proctor')
    };

    if (idx >= 0) {
      const before = this.proctors[idx];
      this.proctors[idx] = proctorObj;
      this.logAudit(this.currentUser?.name || 'USER', 'UPDATE', 'PROCTOR', id, before, proctorObj, 'แก้ไขข้อมูลผู้คุมสอบ');
    } else {
      this.proctors.push(proctorObj);
      this.logAudit('ADMIN', 'CREATE', 'PROCTOR', id, null, proctorObj, 'เพิ่มผู้คุมสอบใหม่');
    }

    // อัปเดตชื่อใน currentUser ทันทีหากเป็นการแก้ไขโปรไฟล์ตัวเอง
    if (this.currentUser?.proctorId === id) {
      this.currentUser.name = this.formatProctorDisplayName(proctorObj) || `${proctorObj.firstName} ${proctorObj.lastName}`.trim();
    }

    this.notify();
    return proctorObj;
  }

  // --- อัปเดตข้อมูลส่วนตัวโดยอาจารย์/ผู้คุมสอบ และซิงค์ไปยังข้อมูลบุคลากร (Master Staff Directory) ของ Admin ---
  updateSelfProfile(data = {}) {
    const targetId = String(data.id || this.currentUser?.proctorId || '').trim();
    if (!targetId) return null;

    if (!Array.isArray(this.masterStaff)) this.masterStaff = [];
    const mIdx = this.masterStaff.findIndex(p => String(p.id) === targetId);
    const pIdx = this.proctors.findIndex(p => String(p.id) === targetId);
    const existingMaster = mIdx >= 0 ? this.masterStaff[mIdx] : null;
    const existingProctor = pIdx >= 0 ? this.proctors[pIdx] : null;
    const base = existingMaster || existingProctor || this.currentUser?.profile || {};

    const cleanStr = (val, fallback = '') => (val !== undefined && val !== null ? String(val).trim() : String(fallback || '').trim());
    const academicTitle = cleanStr(data.academicTitle, base.academicTitle || '');
    const firstName = cleanStr(data.firstName, base.firstName || 'ไม่ระบุชื่อ') || base.firstName || 'ไม่ระบุชื่อ';
    const lastName = cleanStr(data.lastName, base.lastName || '');
    const fullName = `${academicTitle ? academicTitle + ' ' : ''}${firstName} ${lastName}`.trim();
    const proctorType = base.proctorType || (this.isTeacher() ? 'faculty' : 'staff');
    const level = base.level || (proctorType === 'faculty' ? 'chief' : 'assistant');
    const unitVal = cleanStr(data.unit !== undefined ? data.unit : data.department, base.unit || base.department || 'มหาวิทยาลัยราชภัฏบุรีรัมย์')
      || 'มหาวิทยาลัยราชภัฏบุรีรัมย์';
    const subUnitVal = cleanStr(data.subUnit, base.subUnit || '');
    const positionVal = cleanStr(data.position, base.position || (proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่'))
      || (proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่');
    const phoneVal = cleanStr(data.phone, base.phone || '');
    const emailVal = cleanStr(data.email, base.email || '');
    const nationalIdVal = cleanStr(data.nationalId, base.nationalId || '');

    if (typeof this.addOrgUnit === 'function') {
      if (unitVal) this.addOrgUnit('main', unitVal);
      if (subUnitVal) this.addOrgUnit('sub', subUnitVal);
    }

    const masterObj = {
      ...(existingMaster || base || {}),
      id: targetId,
      nationalId: nationalIdVal,
      academicTitle,
      firstName,
      lastName,
      fullName,
      position: positionVal,
      proctorType,
      level,
      seniorityRank: base.seniorityRank || (proctorType === 'faculty' ? 7 : 4),
      unit: unitVal,
      department: unitVal,
      subUnit: subUnitVal,
      email: emailVal,
      phone: phoneVal,
      systemRole: this.resolveSystemRole(targetId, base.systemRole, base.systemRole || 'proctor'),
      isActive: base.isActive !== false,
      dailyQuota: base.dailyQuota ?? 2,
      projectQuota: base.projectQuota ?? 6,
      maxHours: base.maxHours ?? 18,
      availableDates: Array.isArray(base.availableDates) ? base.availableDates : ['2026-03-27', '2026-03-28', '2026-03-29']
    };

    if (mIdx >= 0) {
      this.masterStaff[mIdx] = masterObj;
    } else {
      this.masterStaff.unshift(masterObj);
    }

    if (pIdx >= 0) {
      this.proctors[pIdx] = {
        ...this.proctors[pIdx],
        nationalId: nationalIdVal,
        academicTitle,
        firstName,
        lastName,
        position: positionVal,
        unit: unitVal,
        department: unitVal,
        subUnit: subUnitVal,
        phone: phoneVal,
        email: emailVal || this.proctors[pIdx].email
      };
    }

    if (this.currentUser && String(this.currentUser.proctorId) === targetId) {
      this.currentUser.name = this.formatProctorDisplayName(masterObj) || fullName;
      if (this.currentUser.profile) {
        this.currentUser.profile = {
          ...this.currentUser.profile,
          nationalId: nationalIdVal,
          academicTitle,
          firstName,
          lastName,
          fullName,
          position: positionVal,
          unit: unitVal,
          department: unitVal,
          subUnit: subUnitVal,
          phone: phoneVal,
          email: emailVal
        };
      }
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(this.currentUser));
        } catch (e) {}
      }
    }

    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      fetch('/api/master-staff/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(masterObj)
      }).catch(err => console.warn('Sync self profile to master staff failed:', err));
    }

    this.logAudit(this.currentUser?.name || targetId, 'UPDATE', 'MASTER_STAFF', targetId, existingMaster || existingProctor || null, masterObj, 'อาจารย์/ผู้คุมสอบอัปเดตข้อมูลส่วนตัวให้ตรงกับทะเบียนบุคลากร');
    this.notify();
    return masterObj;
  }

  deleteProctor(proctorId) {
    const idx = this.proctors.findIndex(p => p.id === proctorId);
    if (idx >= 0) {
      const removed = this.proctors.splice(idx, 1)[0];
      this.assignments = this.assignments.filter(a => a.proctorId !== proctorId);
      this.unavailabilities = this.unavailabilities.filter(u => u.proctorId !== proctorId);
      this.logAudit('ADMIN', 'DELETE', 'PROCTOR', proctorId, removed, null, 'ลบผู้คุมสอบออกจากระบบ');
      this.notify();
      return true;
    }
    return false;
  }

  sortRoomAllocations() {
    if (!Array.isArray(this.allocations) || this.allocations.length <= 1) return false;
    const roomMap = new Map((this.rooms || []).map(r => [r.id, r]));
    const sessOrder = new Map((this.sessions || []).map((s, idx) => [s.id, idx]));
    const getRoomRank = (roomId) => {
      const r = roomMap.get(roomId);
      if (r && r.roomNumber != null) return Number(r.roomNumber);
      if (r && r.seatStart != null) return Number(r.seatStart) + 1000;
      const m = String(roomId || '').match(/(\d+)/);
      return m ? parseInt(m[1], 10) + 2000 : 99999;
    };
    const beforeIds = this.allocations.map(a => `${a.sessionId}:${a.roomId}`).join(',');
    this.allocations.sort((a, b) => {
      const sa = sessOrder.has(a.sessionId) ? sessOrder.get(a.sessionId) : 9999;
      const sb = sessOrder.has(b.sessionId) ? sessOrder.get(b.sessionId) : 9999;
      if (sa !== sb) return sa - sb;
      if (a.sessionId !== b.sessionId) return String(a.sessionId).localeCompare(String(b.sessionId));
      const ra = getRoomRank(a.roomId);
      const rb = getRoomRank(b.roomId);
      if (ra !== rb) return ra - rb;
      return String(a.roomId || '').localeCompare(String(b.roomId || ''));
    });
    const afterIds = this.allocations.map(a => `${a.sessionId}:${a.roomId}`).join(',');
    return beforeIds !== afterIds;
  }

  // --- ฟังก์ชันสำหรับการย้ายข้อมูลและจัดการหน่วยงาน (Org Units & Staff Directory) ---

  migrateProctorsStructure() {
    if (!Array.isArray(this.proctors)) return;
    let changed = false;
    const mainUnits = (this.orgUnits && Array.isArray(this.orgUnits.mainUnits)) ? this.orgUnits.mainUnits : ORG_MAIN_UNITS;
    const subUnits = (this.orgUnits && Array.isArray(this.orgUnits.subUnits)) ? this.orgUnits.subUnits : ORG_SUB_UNITS;
    const masterById = new Map((this.masterStaff || []).map(m => [String(m.id), m]));
    const seedById = new Map((REAL_BRU_PERSONNEL || []).map(b => [String(b.id), b]));

    for (const p of this.proctors) {
      const m = masterById.get(String(p.id)) || seedById.get(String(p.id));
      if (m) {
        ['academicTitle', 'firstName', 'lastName', 'position', 'unit', 'department', 'subUnit', 'email'].forEach(f => {
          const pv = String(p[f] || '');
          const mv = String(m[f] || '');
          if (pv.includes('\uFFFD') && mv && !mv.includes('\uFFFD')) {
            p[f] = mv;
            changed = true;
          }
        });
      }

      // 1. ตำแหน่ง (position)
      if (p.position === undefined) {
        p.position = (m && m.position) ? m.position : (p.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่');
        changed = true;
      }
      // 2. สถานะการใช้งาน (isActive)
      if (p.isActive === undefined) {
        p.isActive = true;
        changed = true;
      }
      // 3. สิทธิ์ในระบบ (systemRole: 'proctor' | 'admin')
      if (p.systemRole === undefined) {
        p.systemRole = (m && m.systemRole) ? m.systemRole : ((p.id === 'admin' || p.role === 'admin') ? 'admin' : 'proctor');
        changed = true;
      }
      // 4. เบอร์โทรศัพท์ (phone) — ไม่สร้างเบอร์ปลอม '081-000-0000' และซิงค์จาก masterStaff
      if (p.phone === '081-000-0000' || p.phone === undefined || String(p.phone || '').includes('\uFFFD')) {
        const cleanPhone = (m && m.phone && m.phone !== '081-000-0000') ? String(m.phone).trim() : '';
        if (p.phone !== cleanPhone) {
          p.phone = cleanPhone;
          changed = true;
        }
      }
      // 5. จับคู่ คณะ/สำนัก (unit) และ สาขาวิชา/หน่วยงานย่อย (subUnit)
      if (p.unit === undefined) {
        const rawDept = (p.department || '').trim();
        if (mainUnits.includes(rawDept)) {
          p.unit = rawDept;
          p.unitNeedsReview = false;
        } else if (subUnits.includes(rawDept)) {
          // หากตรงกับหน่วยงานย่อย เช่น ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต
          p.subUnit = rawDept;
          p.unit = rawDept;
          p.unitNeedsReview = true;
        } else {
          // จับคู่ไม่ได้: เก็บข้อความเดิมไว้ และทำเครื่องหมายรอตรวจสอบ
          p.unit = rawDept || 'ทั่วไป';
          p.unitNeedsReview = Boolean(rawDept && rawDept !== 'ทั่วไป');
        }
        if (p.subUnit === undefined) {
          p.subUnit = '';
        }
        changed = true;
      }
      if (p.subUnit === undefined) {
        p.subUnit = '';
        changed = true;
      }
    }

    if (changed) {
      this.persist();
    }
    return changed;
  }

  getProctorActiveAssignmentsCount(proctorId) {
    if (!Array.isArray(this.assignments) || !proctorId) return 0;
    return this.assignments.filter(a => a.proctorId === proctorId).length;
  }

  addOrgUnit(type, name) {
    if (!name || typeof name !== 'string') return false;
    const trimmed = name.trim();
    if (!trimmed) return false;
    if (!this.orgUnits) {
      this.orgUnits = {
        mainUnits: [...ORG_MAIN_UNITS],
        subUnits: [...ORG_SUB_UNITS],
        suspectedDuplicates: [...ORG_SUSPECTED_DUPLICATES]
      };
    }
    if (type === 'main') {
      if (!this.orgUnits.mainUnits.includes(trimmed)) {
        this.orgUnits.mainUnits.push(trimmed);
        this.persist();
        this.notify();
        return true;
      }
    } else if (type === 'sub') {
      if (!this.orgUnits.subUnits.includes(trimmed)) {
        this.orgUnits.subUnits.push(trimmed);
        this.persist();
        this.notify();
        return true;
      }
    }
    return false;
  }

  saveRoom(data) {
    const isNew = !data.id || !this.rooms.some(r => r.id === data.id);
    let id = data.id;
    if (isNew && !id) {
      const maxNum = this.rooms.reduce((max, r) => {
        const num = parseInt(r.id.replace(/\D/g, ''), 10);
        return isNaN(num) ? max : Math.max(max, num);
      }, 0);
      id = `R${String(maxNum + 1).padStart(2, '0')}`;
    }

    const roomObj = {
      id,
      name: data.name || `ห้องปฏิบัติการคอมพิวเตอร์ LAB ${id}`,
      building: data.building || 'อาคารปฏิบัติการ',
      floor: Number(data.floor) || 1,
      capacity: Number(data.capacity) || 35,
      roomType: data.roomType || 'computer',
      accessibleForDisabled: Boolean(data.accessibleForDisabled),
      isActive: data.isActive !== false
    };

    const idx = this.rooms.findIndex(r => r.id === id);
    if (idx >= 0) {
      const before = this.rooms[idx];
      this.rooms[idx] = roomObj;
      this.logAudit('ADMIN', 'UPDATE', 'ROOM', id, before, roomObj, 'แก้ไขข้อมูลห้องสอบ');
    } else {
      this.rooms.push(roomObj);
      this.logAudit('ADMIN', 'CREATE', 'ROOM', id, null, roomObj, 'เพิ่มห้องสอบใหม่');
    }

    this.notify();
    return roomObj;
  }

  deleteRoom(roomId) {
    const idx = this.rooms.findIndex(r => r.id === roomId);
    if (idx >= 0) {
      const removed = this.rooms.splice(idx, 1)[0];
      const removedAllocIds = new Set(this.allocations.filter(a => a.roomId === roomId).map(a => a.id));
      this.allocations = this.allocations.filter(a => a.roomId !== roomId);
      this.assignments = this.assignments.filter(a => !removedAllocIds.has(a.allocationId));
      this.logAudit('ADMIN', 'DELETE', 'ROOM', roomId, removed, null, 'ลบห้องสอบออกจากระบบ');
      this.notify();
      return true;
    }
    return false;
  }

  saveSession(data) {
    const isNew = !data.id || !this.sessions.some(s => s.id === data.id);
    let id = data.id;
    if (isNew && !id) {
      const maxNum = this.sessions.reduce((max, s) => {
        const num = parseInt(s.id.replace(/\D/g, ''), 10);
        return isNaN(num) ? max : Math.max(max, num);
      }, 0);
      id = `S${String(maxNum + 1).padStart(2, '0')}`;
    }

    const sessionObj = {
      id,
      examProject: data.examProject === 'KSP_69' ? 'KSP_69' : (data.examProject === 'OCSC_69' ? 'OCSC_69' : this.inferSessionExamProject(data)),
      name: data.name || `รอบการสอบ ${id}`,
      date: data.date || '2026-10-24',
      startTime: data.startTime || `${data.date || '2026-10-24'}T09:00:00+07:00`,
      endTime: data.endTime || `${data.date || '2026-10-24'}T12:00:00+07:00`,
      totalExaminees: Number(data.totalExaminees) || 0,
      prepMinutes: Number(data.prepMinutes) || 30,
      wrapMinutes: Number(data.wrapMinutes) || 15,
      organization: data.organization || (data.examProject === 'KSP_69' ? 'สำนักงานเลขาธิการคุรุสภา / ศูนย์สอบมหาวิทยาลัยราชภัฏบุรีรัมย์' : 'สำนักงาน ก.พ. / ศูนย์สอบมหาวิทยาลัยราชภัฏบุรีรัมย์')
    };

    const idx = this.sessions.findIndex(s => s.id === id);
    if (idx >= 0) {
      const before = this.sessions[idx];
      this.sessions[idx] = sessionObj;
      this.logAudit('ADMIN', 'UPDATE', 'SESSION', id, before, sessionObj, 'แก้ไขรอบการสอบ');
    } else {
      this.sessions.push(sessionObj);
      for (const r of this.rooms.filter(room => room.isActive)) {
        this.allocations.push({
          id: `A_${id}_${r.id}`,
          sessionId: id,
          roomId: r.id,
          examineesInRoom: Math.min(r.capacity, 30),
          specialNeeds: 'computer'
        });
      }
      this.logAudit('ADMIN', 'CREATE', 'SESSION', id, null, sessionObj, 'เพิ่มรอบการสอบใหม่');
    }

    this.notify();
    return sessionObj;
  }

  deleteSession(sessionId) {
    const idx = this.sessions.findIndex(s => s.id === sessionId);
    if (idx >= 0) {
      const removed = this.sessions.splice(idx, 1)[0];
      this.allocations = this.allocations.filter(a => a.sessionId !== sessionId);
      this.assignments = this.assignments.filter(a => a.sessionId !== sessionId);
      this.confirmedAssignments = (this.confirmedAssignments || []).filter(a => a.sessionId !== sessionId);
      this.updatedAt = Date.now();
      this.logAudit('ADMIN', 'DELETE', 'SESSION', sessionId, removed, null, 'ลบรอบการสอบออกจากระบบ');
      this.notify();
      return true;
    }
    return false;
  }

  // --- การจัดการห้องสอบประจำรอบ (Room Allocations) สำหรับ Admin ---
  syncSessionTotalExaminees(sessionId) {
    const sess = this.sessions.find(s => s.id === sessionId);
    if (sess) {
      sess.totalExaminees = this.allocations
        .filter(a => a.sessionId === sessionId)
        .reduce((sum, a) => sum + (Number(a.examineesInRoom) || 0), 0);
    }
  }

  addRoomToSession(sessionId, roomId, examinees = 30) {
    if (this.allocations.some(a => a.sessionId === sessionId && a.roomId === roomId)) {
      return false; // มีห้องนี้ในรอบแล้ว
    }
    const room = this.rooms.find(r => r.id === roomId);
    const capacity = room ? room.capacity : 35;
    const newAlloc = {
      id: `A_${sessionId}_${roomId}`,
      sessionId,
      roomId,
      examineesInRoom: Math.min(Number(examinees) || capacity, capacity),
      specialNeeds: 'computer'
    };
    this.pushUndo(`เพิ่มห้อง ${roomId} ในรอบ ${sessionId}`);
    this.allocations.push(newAlloc);
    this.syncSessionTotalExaminees(sessionId);
    this.hasUnconfirmedChanges = true;
    this.currentStatus = 'draft';
    this.logAudit('ADMIN', 'ADD_ROOM_SESSION', 'ALLOCATION', newAlloc.id, null, newAlloc, `เพิ่มห้อง ${roomId} ในรอบ ${sessionId}`);
    this.notify();
    return newAlloc;
  }

  removeRoomFromSession(allocationId) {
    const idx = this.allocations.findIndex(a => a.id === allocationId);
    if (idx >= 0) {
      this.pushUndo('ถอดห้องสอบออกจากรอบ');
      const removed = this.allocations.splice(idx, 1)[0];
      this.assignments = this.assignments.filter(a => a.allocationId !== allocationId);
      if (removed?.sessionId) {
        this.syncSessionTotalExaminees(removed.sessionId);
      }
      this.hasUnconfirmedChanges = true;
      this.currentStatus = 'draft';
      this.logAudit('ADMIN', 'REMOVE_ROOM_SESSION', 'ALLOCATION', allocationId, removed, null, 'ถอดห้องออกจากรอบการสอบ');
      this.notify();
      return true;
    }
    return false;
  }

  updateAllocation(allocationId, { examineesInRoom, roomId }) {
    const alloc = this.allocations.find(a => a.id === allocationId);
    if (alloc) {
      this.pushUndo('แก้ไขข้อมูลห้องสอบในรอบ');
      if (examineesInRoom !== undefined) {
        alloc.examineesInRoom = Number(examineesInRoom);
      }
      if (roomId && roomId !== alloc.roomId) {
        alloc.roomId = roomId;
        this.assignments.filter(a => a.allocationId === allocationId).forEach(a => a.roomId = roomId);
      }
      this.syncSessionTotalExaminees(alloc.sessionId);
      this.hasUnconfirmedChanges = true;
      this.currentStatus = 'draft';
      this.logAudit('ADMIN', 'UPDATE_ALLOCATION', 'ALLOCATION', allocationId, null, alloc, 'แก้ไขจำนวนผู้เข้าสอบหรือห้อง');
      this.notify();
      return true;
    }
    return false;
  }

  saveUnavailability(data) {
    const isNew = !data.id || !this.unavailabilities.some(u => u.id === data.id);
    const id = data.id || `U_${Date.now()}`;
    const unavailObj = {
      id,
      proctorId: data.proctorId,
      startTime: data.startTime,
      endTime: data.endTime,
      reason: data.reason || ''
    };

    const idx = this.unavailabilities.findIndex(u => u.id === id);
    if (idx >= 0) {
      const before = this.unavailabilities[idx];
      this.unavailabilities[idx] = unavailObj;
      this.logAudit('ADMIN', 'UPDATE', 'UNAVAILABILITY', id, before, unavailObj, 'แก้ไขช่วงเวลาไม่ว่าง');
    } else {
      this.unavailabilities.push(unavailObj);
      this.logAudit('ADMIN', 'CREATE', 'UNAVAILABILITY', id, null, unavailObj, 'เพิ่มช่วงเวลาไม่ว่าง');
    }

    this.notify();
    return unavailObj;
  }

  deleteUnavailability(unavailId) {
    const idx = this.unavailabilities.findIndex(u => u.id === unavailId);
    if (idx >= 0) {
      const removed = this.unavailabilities.splice(idx, 1)[0];
      this.logAudit('ADMIN', 'DELETE', 'UNAVAILABILITY', unavailId, removed, null, 'ลบช่วงเวลาไม่ว่าง');
      this.notify();
      return true;
    }
    return false;
  }

  // --- การจัดการข้อมูลผู้เข้าสอบ (Examinee Management CRUD & Auto Allocation) ---
  inferSessionExamProject(session) {
    if (!session) return 'OCSC_69';
    if (session.examProject === 'KSP_69' || session.examProject === 'OCSC_69') {
      return session.examProject;
    }
    const org = String(session.organization || '');
    const nm = String(session.name || '');
    const sid = String(session.id || '').toUpperCase();
    if (org.includes('คุรุสภา') || nm.includes('คุรุสภา') || sid === 'S05' || sid === 'S06') {
      return 'KSP_69';
    }
    return 'OCSC_69';
  }

  findSessionProjectConflict(sessionId, examProject, excludeExamineeId = null) {
    if (!sessionId || !examProject) return null;
    const sKey = String(sessionId).toUpperCase();
    const targetSess = (this.sessions || []).find(s => String(s.id || '').toUpperCase() === sKey);
    if (targetSess) {
      const sessProj = this.inferSessionExamProject(targetSess);
      if (sessProj !== examProject) return sessProj;
    }
    const conflict = (this.examinees || []).find(e => {
      if (excludeExamineeId && String(e.id) === String(excludeExamineeId)) return false;
      if (String(e.sessionId || '').toUpperCase() !== sKey) return false;
      return inferExamProject(e) !== examProject;
    });
    return conflict ? inferExamProject(conflict) : null;
  }

  migrateExamineesStructure() {
    let changed = false;

    // 1. แยกโครงการสอบของรอบสอบ (S01-S04 = ก.พ., S05-S06 = คุรุสภา) และซ่อมข้อความ UTF-8 ที่เพี้ยน
    const canonicalSessionNames = {
      S01: 'วันที่ 1 - รอบเช้า (ก.พ. ภาค ก.)',
      S02: 'วันที่ 1 - รอบบ่าย (ก.พ. ภาค ก.)',
      S03: 'วันที่ 2 - รอบเช้า (ก.พ. ภาค ก.)',
      S04: 'วันที่ 2 - รอบบ่าย (ก.พ. ภาค ก.)',
      S05: 'วันที่ 3 - รอบเช้า (คุรุสภา วิชาชีพครู)',
      S06: 'วันที่ 3 - รอบบ่าย (คุรุสภา กลุ่มวิชาเฉพาะ)'
    };
    if (Array.isArray(this.sessions)) {
      this.sessions.forEach(s => {
        const expectedProj = this.inferSessionExamProject(s);
        if (s.examProject !== expectedProj) {
          s.examProject = expectedProj;
          changed = true;
        }
        const sid = String(s.id || '').toUpperCase();
        const curName = String(s.name || '');
        if ((curName.includes('\uFFFD') || /รอบบ่า(?!ย)/.test(curName)) && canonicalSessionNames[sid]) {
          s.name = canonicalSessionNames[sid];
          changed = true;
        } else if (curName.includes('\uFFFD')) {
          s.name = curName
            .replace(/รอบบ่า\uFFFD*/g, 'รอบบ่าย')
            .replace(/รอบเช้\uFFFD*/g, 'รอบเช้า')
            .replace(/\uFFFD+/g, '');
          changed = true;
        }
        if (String(s.organization || '').includes('\uFFFD')) {
          s.organization = expectedProj === 'KSP_69'
            ? 'สำนักงานเลขาธิการคุรุสภา / ศูนย์สอบมหาวิทยาลัยราชภัฏบุรีรัมย์'
            : 'สำนักงาน ก.พ. / ศูนย์สอบมหาวิทยาลัยราชภัฏบุรีรัมย์';
          changed = true;
        }
        if (expectedProj === 'KSP_69' && (sid === 'S05' || sid === 'S06') && String(s.organization || '').includes('สำนักงาน ก.พ.')) {
          s.organization = 'สำนักงานเลขาธิการคุรุสภา / ศูนย์สอบมหาวิทยาลัยราชภัฏบุรีรัมย์';
          s.name = sid === 'S05' ? 'วันที่ 3 - รอบเช้า (คุรุสภา วิชาชีพครู)' : 'วันที่ 3 - รอบบ่าย (คุรุสภา กลุ่มวิชาเฉพาะ)';
          changed = true;
        } else if (expectedProj === 'OCSC_69' && ['S01', 'S02', 'S03', 'S04'].includes(sid) && String(s.name || '').includes('วิชาความรู้ทั่วไป')) {
          s.name = s.name.replace('วิชาความรู้ทั่วไป', 'ก.พ. ภาค ก.');
          changed = true;
        } else if (expectedProj === 'OCSC_69' && ['S01', 'S02', 'S03', 'S04'].includes(sid) && String(s.name || '').includes('วิชาเฉพาะตำแหน่ง')) {
          s.name = s.name.replace('วิชาเฉพาะตำแหน่ง', 'ก.พ. ภาค ก.');
          changed = true;
        }
      });
    }

    // 1.1 ซ่อมข้อความที่ติด \uFFFD ใน rooms, proctors, orgUnits, unavailabilities จากข้อมูลต้นฉบับที่สะอาด
    if (Array.isArray(this.rooms) && Array.isArray(REAL_EXAM_ROOM_CONFIGS)) {
      const cfgByCode = new Map(REAL_EXAM_ROOM_CONFIGS.map(rc => [String(rc.code), rc]));
      this.rooms.forEach(r => {
        const rc = cfgByCode.get(String(r.roomCode || r.code || ''));
        if (!rc) return;
        ['location', 'notes', 'description', 'accessibilityNote', 'doorDescription', 'officialName', 'name', 'roomType', 'wing', 'building'].forEach(field => {
          if (String(r[field] || '').includes('\uFFFD') && rc[field]) {
            r[field] = rc[field];
            changed = true;
          }
        });
        if (Array.isArray(r.nearby) && r.nearby.some(n => String(n).includes('\uFFFD')) && Array.isArray(rc.nearby)) {
          r.nearby = rc.nearby.slice();
          changed = true;
        }
      });
    }

    if (Array.isArray(this.proctors)) {
      const masterById = new Map((this.masterStaff || []).map(m => [String(m.id), m]));
      const seedById = new Map((REAL_BRU_PERSONNEL || []).map(b => [String(b.id), b]));
      this.proctors.forEach(p => {
        const cleanSrc = masterById.get(String(p.id)) || seedById.get(String(p.id));
        ['academicTitle', 'firstName', 'lastName', 'position', 'unit', 'department', 'subUnit', 'phone', 'email'].forEach(field => {
          if (String(p[field] || '').includes('\uFFFD')) {
            if (cleanSrc && cleanSrc[field] !== undefined && !String(cleanSrc[field] || '').includes('\uFFFD')) {
              p[field] = cleanSrc[field];
              changed = true;
            } else if (field === 'position') {
              p[field] = p.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่';
              changed = true;
            }
          }
        });
      });
    }

    if (this.orgUnits) {
      if (Array.isArray(this.orgUnits.mainUnits) && this.orgUnits.mainUnits.some(u => String(u).includes('\uFFFD'))) {
        this.orgUnits.mainUnits = Array.from(new Set([
          ...(ORG_MAIN_UNITS || []),
          ...this.orgUnits.mainUnits.filter(u => !String(u).includes('\uFFFD'))
        ]));
        changed = true;
      }
      if (Array.isArray(this.orgUnits.subUnits) && this.orgUnits.subUnits.some(u => String(u).includes('\uFFFD'))) {
        this.orgUnits.subUnits = Array.from(new Set([
          ...(ORG_SUB_UNITS || []),
          ...this.orgUnits.subUnits.filter(u => !String(u).includes('\uFFFD'))
        ]));
        changed = true;
      }
    }

    if (Array.isArray(this.unavailabilities)) {
      this.unavailabilities.forEach(u => {
        if (String(u.reason || '').includes('\uFFFD')) {
          u.reason = String(u.reason)
            .replace(/ฉุกเ\uFFFD*ิน/g, 'ฉุกเฉิน')
            .replace(/\uFFFD+/g, '');
          changed = true;
        }
      });
    }

    if (!Array.isArray(this.examinees) || this.examinees.length === 0) return changed;

    const sessMapClean = new Map((this.sessions || []).map(s => [String(s.id || '').toUpperCase(), s]));
    const roomMapClean = new Map((this.rooms || []).map(r => [String(r.id || ''), r]));
    const seqByProject = { OCSC_69: 0, KSP_69: 0 };
    this.examinees.forEach(e => {
      const idStr = String(e.id || '');
      const mNew = idStr.match(/^(\d{2})(\d)(\d{6})$/);
      if (mNew) {
        const projKey = mNew[1] === '20' ? 'KSP_69' : 'OCSC_69';
        seqByProject[projKey] = Math.max(seqByProject[projKey], parseInt(mNew[3], 10) || 0);
      }
    });

    this.examinees.forEach(e => {
      const beforeTitle = e.title;
      const beforeFirst = e.firstName;
      const beforeLast = e.lastName;
      const beforeNotes = e.notes;
      const beforeSpec = e.specialNeeds;
      const beforeFac = e.faculty;
      const beforeMaj = e.major;
      const beforeProj = e.examProject;
      if (e.isMock && /^ชุดข้อมูลจำลอง/.test(String(e.notes || '').trim())) {
        e.notes = '';
        changed = true;
      }
      if (e.title) e.title = repairCorruptedThaiText(e.title);
      if (e.firstName) e.firstName = repairCorruptedThaiText(e.firstName);
      if (e.lastName) e.lastName = repairCorruptedThaiText(e.lastName);
      if (e.notes) e.notes = repairCorruptedThaiText(e.notes);
      if (e.specialNeeds) e.specialNeeds = repairCorruptedThaiText(e.specialNeeds);
      const std = getStandardizedExamTrack(e);
      const projMeta = EXAM_PROJECTS[std.examProject] || EXAM_PROJECTS.OCSC_69;
      if (
        e.title !== beforeTitle || e.firstName !== beforeFirst || e.lastName !== beforeLast ||
        e.notes !== beforeNotes || e.specialNeeds !== beforeSpec ||
        e.faculty !== beforeFac || e.major !== beforeMaj || e.examProject !== beforeProj
      ) {
        changed = true;
      }
      if (e.subjectCode !== projMeta.subjectCode || String(e.subjectName || '').includes('\uFFFD')) {
        e.subjectCode = projMeta.subjectCode;
        e.subjectName = projMeta.subjectName;
        changed = true;
      }
      if (String(e.sessionName || '').includes('\uFFFD')) {
        const cleanS = sessMapClean.get(String(e.sessionId || '').toUpperCase());
        if (cleanS?.name) {
          e.sessionName = cleanS.name;
          changed = true;
        }
      }
      if (String(e.roomName || '').includes('\uFFFD')) {
        const cleanR = roomMapClean.get(String(e.roomId || ''));
        if (cleanR) {
          e.roomName = cleanR.officialName
            ? `ห้อง ${cleanR.roomCode || e.roomCode} (${cleanR.officialName})`
            : (cleanR.name || e.roomName);
          changed = true;
        }
      }
      if (String(e.seatLabel || '').includes('\uFFFD') && e.seatNumber !== null && e.seatNumber !== undefined) {
        e.seatLabel = `ที่นั่ง ${e.seatNumber}`;
        changed = true;
      }
      const idStr = String(e.id || '');
      if (e.isMock && (/^69011234\d+$/.test(idStr) || /^(01|02)-\d-\d+$/.test(idStr))) {
        seqByProject[std.examProject] += 1;
        const levelCode = std.examProject === 'KSP_69' ? '1' : getOCSCLevelCode(std.track);
        e.id = formatExamineeExamId(std.examProject, levelCode, seqByProject[std.examProject]);
        changed = true;
      }
    });

    // 1.5 กระจายชื่อ-นามสกุลผู้เข้าสอบจำลองที่ซ้ำกันให้ไม่ซ้ำซ้อน (คงชื่อจริงที่ไม่ใช่ Mock ไว้ทั้งหมด)
    const seenFullNames = new Set();
    this.examinees.forEach(e => {
      if (!e.isMock) {
        const key = `${String(e.firstName || '').trim()} ${String(e.lastName || '').trim()}`.trim();
        if (key) seenFullNames.add(key);
      }
    });
    const nameGen = buildUniqueThaiNameGenerator(seenFullNames);
    this.examinees.forEach(e => {
      if (!e.isMock) return;
      const curFirst = String(e.firstName || '').trim();
      const curLast = String(e.lastName || '').trim();
      const key = `${curFirst} ${curLast}`.trim();
      if (!key || seenFullNames.has(key)) {
        const isMale = String(e.title || '').trim() === 'นาย';
        const next = nameGen.nextName(isMale);
        e.firstName = next.firstName;
        e.lastName = next.lastName;
        changed = true;
      } else {
        seenFullNames.add(key);
      }
    });

    // 2. ย้ายผู้เข้าสอบ Mock ที่อยู่ผิดโครงการรอบสอบ (เช่น KSP ไปอยู่ในรอบ OCSC หรือปะปนกัน) ออกไปยังรอบของโครงการตนเอง
    const findDedicatedSession = (projId) => {
      return (this.sessions || []).find(s => this.inferSessionExamProject(s) === projId)
        || (this.sessions || [])[0];
    };

    const touchedSessions = new Set();
    this.examinees.forEach(e => {
      if (!e.isMock) return;
      const exProj = inferExamProject(e);
      const curSess = (this.sessions || []).find(s => String(s.id || '').toUpperCase() === String(e.sessionId || '').toUpperCase());
      const curSessProj = curSess ? this.inferSessionExamProject(curSess) : exProj;
      if (curSessProj !== exProj) {
        const targetSess = findDedicatedSession(exProj);
        if (targetSess && targetSess.id !== e.sessionId) {
          touchedSessions.add(String(e.sessionId || '').toUpperCase());
          touchedSessions.add(String(targetSess.id || '').toUpperCase());
          e.sessionId = targetSess.id;
          e.sessionName = targetSess.name;
          changed = true;
        }
      }
    });

    // หากมีรอบที่ใช้เฉพาะข้อมูล Mock และยังมีช่องเลขที่นั่งฟันหลอจากการแยกรอบ (เช่น 1..520 มี 390 คน) ให้เรียงชิด 1..N
    const sessionKeysAll = new Set(this.examinees.map(e => String(e.sessionId || '').toUpperCase()).filter(Boolean));
    for (const sKey of sessionKeysAll) {
      const inSess = this.examinees.filter(e => String(e.sessionId || '').toUpperCase() === sKey && e.seatNumber !== null);
      const hasReal = inSess.some(e => !e.isMock);
      if (!hasReal && inSess.length > 0) {
        const maxSeat = inSess.reduce((m, e) => Math.max(m, Number(e.seatNumber) || 0), 0);
        if (maxSeat > inSess.length) {
          touchedSessions.add(sKey);
        }
      }
    }

    // จัดเลขที่นั่งให้เรียงต่อเนื่อง 1..N (ไม่มีช่องฟันหลอจากการย้าย) สำหรับรอบที่ถูกแยกใหม่
    if (touchedSessions.size > 0) {
      changed = true;
      const roomConfigs = (REAL_EXAM_ROOM_CONFIGS || []).slice(0, 10);
      const seatSlots = [];
      roomConfigs.forEach(rc => {
        const room = (this.rooms || []).find(r => (r.roomCode || r.code) === rc.code) || {
          id: `R${String(rc.roomNumber).padStart(2, '0')}`,
          roomCode: rc.code,
          officialName: rc.officialName,
          name: rc.name,
          floor: rc.floor
        };
        for (let seat = rc.seatStart; seat <= rc.seatEnd; seat++) {
          seatSlots.push({
            roomId: room.id,
            roomCode: rc.code,
            roomName: rc.officialName ? `ห้อง ${rc.code} (${rc.officialName})` : room.name,
            floor: rc.floor,
            seatNumber: seat
          });
        }
      });

      for (const sKey of touchedSessions) {
        const group = this.examinees
          .filter(e => e.isMock && String(e.sessionId || '').toUpperCase() === sKey && e.seatNumber !== null)
          .sort((a, b) => (Number(a.seatNumber) || 9999) - (Number(b.seatNumber) || 9999));
        group.forEach((e, idx) => {
          const slot = seatSlots[idx];
          if (slot) {
            e.roomId = slot.roomId;
            e.roomCode = slot.roomCode;
            e.roomName = slot.roomName;
            e.floor = slot.floor;
            e.seatNumber = slot.seatNumber;
            e.seatLabel = `ที่นั่ง ${slot.seatNumber}`;
          }
        });
      }
    }

    return changed;
  }

  saveExaminee(data, options = {}) {
    if (!data) return null;
    const isNew = !data.id || !this.examinees.some(e => e.id === data.id);
    const std = getStandardizedExamTrack({
      ...data,
      faculty: repairCorruptedThaiText(data.faculty || ''),
      major: repairCorruptedThaiText(data.major || '')
    });
    const projMeta = EXAM_PROJECTS[std.examProject] || EXAM_PROJECTS.OCSC_69;

    const targetSessionId = data.sessionId || (
      (this.sessions || []).find(s => this.inferSessionExamProject(s) === std.examProject)?.id
      || (this.sessions[0]?.id || 'S01')
    );
    if (!options.skipProjectCheck) {
      const conflictProj = this.findSessionProjectConflict(targetSessionId, std.examProject, isNew ? null : data.id);
      if (conflictProj) {
        return {
          error: `รอบสอบ ${targetSessionId} เป็นรอบของ "${EXAM_PROJECTS[conflictProj]?.name || conflictProj}" ไม่สามารถจัด "${projMeta.name}" ลงรอบหรือห้องสอบเดียวกันได้`
        };
      }
    }

    let id = data.id;
    if (isNew && !id) {
      const maxSeq = this.examinees.reduce((max, e) => {
        const m = String(e.id || '').match(/^\d{2}\d(\d{6})$/);
        if (m) return Math.max(max, parseInt(m[1], 10) || 0);
        return max;
      }, 0);
      const levelCode = std.examProject === 'KSP_69' ? '1' : getOCSCLevelCode(std.track);
      id = formatExamineeExamId(std.examProject, levelCode, maxSeq + 1);
    }

    // Resolve room details
    let room = null;
    if (data.roomId) {
      room = this.rooms.find(r => r.id === data.roomId || r.roomCode === data.roomId || r.code === data.roomId);
    } else if (data.roomCode) {
      room = this.rooms.find(r => r.roomCode === data.roomCode || r.code === data.roomCode || r.id === data.roomCode);
    }
    const roomId = room ? room.id : (data.roomId || '');
    const roomCode = room ? (room.roomCode || room.code || '') : (data.roomCode || '');
    const roomName = room ? (room.officialName ? `ห้อง ${room.roomCode || room.code} (${room.officialName})` : room.name) : (data.roomName || '');
    const floor = room ? room.floor : (data.floor ? Number(data.floor) : 1);

    // Resolve session
    const session = this.sessions.find(s => String(s.id).toLowerCase() === String(targetSessionId).toLowerCase());
    const sessionName = session ? session.name : (data.sessionName || '');

    const examineeObj = {
      id: String(id),
      citizenId: data.citizenId || '',
      title: data.title || 'นาย',
      firstName: data.firstName || '',
      lastName: data.lastName || '',
      examProject: std.examProject,
      faculty: std.track,
      major: std.major,
      sessionId: targetSessionId,
      sessionName,
      subjectCode: data.subjectCode || projMeta.subjectCode,
      subjectName: data.subjectName || projMeta.subjectName,
      roomId,
      roomCode,
      roomName,
      floor,
      seatNumber: data.seatNumber !== undefined && data.seatNumber !== '' && data.seatNumber !== null ? Number(data.seatNumber) : null,
      seatLabel: data.seatLabel || (data.seatNumber ? `ที่นั่ง ${data.seatNumber}` : 'ยังไม่ระบุที่นั่ง'),
      status: data.status || 'confirmed',
      specialNeeds: data.specialNeeds || '',
      isMock: Boolean(data.isMock),
      notes: data.notes || '',
      updatedAt: new Date().toISOString()
    };

    const idx = this.examinees.findIndex(e => e.id === id);
    if (idx >= 0) {
      const before = this.examinees[idx];
      this.examinees[idx] = examineeObj;
      if (!options.skipAudit) {
        this.logAudit('ADMIN', 'UPDATE', 'EXAMINEE', id, before, examineeObj, `แก้ไขข้อมูลผู้เข้าสอบ ${examineeObj.firstName} ${examineeObj.lastName}`);
      }
    } else {
      examineeObj.createdAt = new Date().toISOString();
      this.examinees.push(examineeObj);
      if (!options.skipAudit) {
        this.logAudit('ADMIN', 'CREATE', 'EXAMINEE', id, null, examineeObj, `เพิ่มผู้เข้าสอบใหม่ ${examineeObj.firstName} ${examineeObj.lastName}`);
      }
    }

    if (!options.skipNotify) {
      this.notify();
    }
    return examineeObj;
  }

  deleteExaminee(examineeId) {
    const idx = this.examinees.findIndex(e => e.id === examineeId);
    if (idx >= 0) {
      const removed = this.examinees.splice(idx, 1)[0];
      this.logAudit('ADMIN', 'DELETE', 'EXAMINEE', examineeId, removed, null, `ลบผู้เข้าสอบ ${removed.firstName} ${removed.lastName} (${examineeId})`);
      this.notify();
      return true;
    }
    return false;
  }

  deleteExaminees(examineeIds) {
    if (!Array.isArray(examineeIds) || examineeIds.length === 0) return 0;
    const set = new Set(examineeIds.map(String));
    const initialLen = this.examinees.length;
    this.examinees = this.examinees.filter(e => !set.has(String(e.id)));
    const deletedCount = initialLen - this.examinees.length;
    if (deletedCount > 0) {
      this.logAudit('ADMIN', 'BATCH_DELETE', 'EXAMINEE', null, null, null, `ลบผู้เข้าสอบหลายรายการจำนวน ${deletedCount} คน`);
      this.notify();
    }
    return deletedCount;
  }

  clearSessionExaminees(sessionId) {
    const initialLen = this.examinees.length;
    this.examinees = this.examinees.filter(e => e.sessionId !== sessionId);
    const count = initialLen - this.examinees.length;
    this.logAudit('ADMIN', 'CLEAR_SESSION', 'EXAMINEE', sessionId, null, null, `ล้างข้อมูลผู้เข้าสอบรอบ ${sessionId} ทั้งหมด (${count} คน)`);
    this.notify();
    return count;
  }

  clearMockExaminees() {
    const initialLen = this.examinees.length;
    this.examinees = this.examinees.filter(e => !e.isMock);
    const count = initialLen - this.examinees.length;
    this.logAudit('ADMIN', 'CLEAR_MOCK', 'EXAMINEE', null, null, null, `ล้างข้อมูลผู้เข้าสอบจำลองทั้งหมด (${count} คน)`);
    this.notify();
    return count;
  }

  clearAllExaminees() {
    const initialLen = (this.examinees || []).length;
    this.examinees = [];
    this.logAudit('ADMIN', 'CLEAR_ALL', 'EXAMINEE', null, null, null, `ล้างข้อมูลผู้เข้าสอบทั้งหมด (${initialLen} คน)`);
    this.notify();
    return initialLen;
  }

  generateMockExaminees(count = 20, sessionId = null, options = {}) {
    const projectId = (options.examProject === 'KSP_69') ? 'KSP_69' : 'OCSC_69';
    const projMeta = EXAM_PROJECTS[projectId];
    const targetSessionId = sessionId || (
      this.sessions.find(s => !this.findSessionProjectConflict(s.id, projectId))?.id
      || (this.sessions && this.sessions[0] ? this.sessions[0].id : 'S01')
    );

    const conflictProj = this.findSessionProjectConflict(targetSessionId, projectId);
    if (conflictProj && !options.allowMixedSession) {
      return [];
    }

    const targetSession = this.sessions.find(s => s.id === targetSessionId);
    const sessionName = targetSession ? targetSession.name : targetSessionId;

    const roomConfigs = (REAL_EXAM_ROOM_CONFIGS || []).slice(0, 10);
    const seatSlots = [];
    roomConfigs.forEach(rc => {
      const room = this.rooms.find(r => (r.roomCode || r.code) === rc.code || r.roomNumber === rc.roomNumber) || {
        id: `R${String(rc.roomNumber).padStart(2, '0')}`,
        roomCode: rc.code,
        officialName: rc.officialName,
        name: rc.name,
        floor: rc.floor
      };
      for (let s = rc.seatStart; s <= rc.seatEnd; s++) {
        seatSlots.push({
          roomId: room.id,
          roomCode: rc.code,
          roomName: rc.officialName ? `ห้อง ${rc.code} (${rc.officialName})` : room.name,
          floor: rc.floor,
          seatNumber: s
        });
      }
    });

    const occupiedSeats = new Set(
      (this.examinees || [])
        .filter(e => String(e.sessionId || '').toUpperCase() === String(targetSessionId).toUpperCase() && e.seatNumber !== null && e.seatNumber !== undefined)
        .map(e => `${e.roomCode}_${e.seatNumber}`)
    );
    const availableSlots = seatSlots.filter(slot => !occupiedSeats.has(`${slot.roomCode}_${slot.seatNumber}`));

    const existingNames = new Set(
      (this.examinees || [])
        .map(e => `${String(e.firstName || '').trim()} ${String(e.lastName || '').trim()}`.trim())
        .filter(Boolean)
    );
    const nameGen = buildUniqueThaiNameGenerator(existingNames);

    // ก.พ. (OCSC): นั่งคละระดับวุฒิในห้องเดียวกันได้ ไม่แยกสาขาวิชา (รหัสวุฒิ 1=ปวช./ปวท./ปวส., 2=ป.ตรี, 3=ป.โท, 4=ป.เอก)
    const ocscLevels = [
      { code: '2', track: 'สอบ ก.พ. (ระดับปริญญาตรี)' },
      { code: '3', track: 'สอบ ก.พ. (ระดับปริญญาโท)' },
      { code: '1', track: 'สอบ ก.พ. (ระดับ ปวช./ปวท./ปวส.)' },
      { code: '2', track: 'สอบ ก.พ. (ระดับปริญญาตรี)' },
      { code: '4', track: 'สอบ ก.พ. (ระดับปริญญาเอก)' }
    ];

    let maxSeq = 0;
    this.examinees.forEach(e => {
      const m = String(e.id || '').match(/^(\d{2})\d(\d{6})$/);
      if (m) {
        const isSameProj = (m[1] === '20' ? 'KSP_69' : 'OCSC_69') === projectId;
        if (isSameProj) maxSeq = Math.max(maxSeq, parseInt(m[2], 10) || 0);
      }
    });

    const newExaminees = [];
    const actualCount = Math.min(Math.max(1, count), 520);

    for (let i = 0; i < actualCount; i++) {
      maxSeq += 1;
      const isMale = (i % 2 === 0);
      const title = isMale ? 'นาย' : 'นางสาว';
      const { firstName: fn, lastName: ln } = nameGen.nextName(isMale);

      let faculty = '';
      let major = '';
      let levelCode = '2';

      if (projectId === 'KSP_69') {
        faculty = 'สอบคุรุสภา (วิชาชีพครู)';
        const grpIdx = i % KSP_SUBJECT_GROUPS.length;
        major = KSP_SUBJECT_GROUPS[grpIdx];
        levelCode = String(grpIdx + 1);
      } else {
        const lvl = ocscLevels[i % ocscLevels.length];
        faculty = lvl.track;
        major = '';
        levelCode = lvl.code;
      }

      const id = formatExamineeExamId(projectId, levelCode, maxSeq);
      const citSeed = maxSeq - 1;
      const citMid = String(100000000 + (citSeed * 179 + 4321)).slice(-9);
      const citizenId = `1-3199-${citMid.slice(0, 5)}-${citMid.slice(5, 7)}-${(citSeed % 9) + 1}`;

      const slot = availableSlots[i] || null;

      newExaminees.push({
        id,
        citizenId,
        title,
        firstName: fn,
        lastName: ln,
        examProject: projectId,
        faculty,
        major,
        sessionId: targetSessionId,
        sessionName,
        subjectCode: projMeta.subjectCode,
        subjectName: projMeta.subjectName,
        roomId: slot ? slot.roomId : '',
        roomCode: slot ? slot.roomCode : '',
        roomName: slot ? slot.roomName : '',
        floor: slot ? slot.floor : 1,
        seatNumber: slot ? slot.seatNumber : null,
        seatLabel: slot ? `ที่นั่ง ${slot.seatNumber}` : 'ยังไม่ระบุที่นั่ง',
        status: (i === 15 || i === 45) ? 'special_needs' : 'confirmed',
        specialNeeds: (i === 15) ? 'ต้องการจอขยายและแสงสว่างเพิ่มเติม' : ((i === 45) ? 'เก้าอี้เพื่อสุขภาพ/ทางลาดวิวแชร์' : ''),
        isMock: true,
        notes: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
    }

    this.examinees.push(...newExaminees);
    this.logAudit('ADMIN', 'GENERATE_MOCK', 'EXAMINEE', targetSessionId, null, null, `สร้างข้อมูลผู้เข้าสอบจำลอง (${projMeta.shortName}) จำนวน ${newExaminees.length} คน ในรอบ ${targetSessionId}`);
    this.notify();
    return newExaminees;
  }

  autoAllocateSeats(sessionId, examProject = null) {
    const targetSessionId = sessionId || (this.sessions && this.sessions[0] ? this.sessions[0].id : 's1');
    const examineesInSession = this.examinees.filter(e => {
      if (String(e.sessionId || '').toLowerCase() !== String(targetSessionId).toLowerCase()) return false;
      if (examProject && inferExamProject(e) !== examProject) return false;
      return true;
    });
    if (examineesInSession.length === 0) return 0;

    // ตรวจสอบว่าไม่มีผู้สมัครต่างโครงการอยู่ในรอบนี้แล้ว
    const activeProj = examProject || inferExamProject(examineesInSession[0]);
    if (this.findSessionProjectConflict(targetSessionId, activeProj)) {
      return 0;
    }

    const roomConfigs = (REAL_EXAM_ROOM_CONFIGS || []).slice(0, 10);
    const seatSlots = [];
    roomConfigs.forEach(rc => {
      const room = this.rooms.find(r => (r.roomCode || r.code) === rc.code || r.roomNumber === rc.roomNumber) || {
        id: `R${String(rc.roomNumber).padStart(2, '0')}`,
        roomCode: rc.code,
        officialName: rc.officialName,
        name: rc.name,
        floor: rc.floor
      };
      for (let s = rc.seatStart; s <= rc.seatEnd; s++) {
        seatSlots.push({
          roomId: room.id,
          roomCode: rc.code,
          roomName: rc.officialName ? `ห้อง ${rc.code} (${rc.officialName})` : room.name,
          floor: rc.floor,
          seatNumber: s
        });
      }
    });

    const occupiedSeats = new Set(
      examineesInSession
        .filter(e => e.seatNumber !== null && e.seatNumber !== undefined)
        .map(e => `${e.roomCode}_${e.seatNumber}`)
    );

    let allocatedCount = 0;
    let slotIdx = 0;
    for (const ex of examineesInSession) {
      if (ex.seatNumber === null || ex.seatNumber === undefined) {
        while (slotIdx < seatSlots.length && occupiedSeats.has(`${seatSlots[slotIdx].roomCode}_${seatSlots[slotIdx].seatNumber}`)) {
          slotIdx++;
        }
        if (slotIdx < seatSlots.length) {
          const slot = seatSlots[slotIdx];
          ex.roomId = slot.roomId;
          ex.roomCode = slot.roomCode;
          ex.roomName = slot.roomName;
          ex.floor = slot.floor;
          ex.seatNumber = slot.seatNumber;
          ex.seatLabel = `ที่นั่ง ${slot.seatNumber}`;
          ex.updatedAt = new Date().toISOString();
          occupiedSeats.add(`${slot.roomCode}_${slot.seatNumber}`);
          allocatedCount++;
          slotIdx++;
        }
      }
    }

    if (allocatedCount > 0) {
      this.logAudit('ADMIN', 'AUTO_ALLOCATE', 'EXAMINEE', targetSessionId, null, null, `จัดที่นั่งอัตโนมัติให้ผู้เข้าสอบรอบ ${targetSessionId} จำนวน ${allocatedCount} คน`);
      this.notify();
    }
    return allocatedCount;
  }

  // --- แนะนำตัวแทน (Recommend Candidates) ---
  getRecommendedSubstitutes(sessionId, allocationId, role, currentProctorId = null) {
    const sessionMap = new Map(this.sessions.map(s => [s.id, s]));
    const proctorMap = new Map(this.proctors.map(p => [p.id, p]));
    const targetSession = sessionMap.get(sessionId);
    const alloc = allocationId ? this.allocations.find(a => a.id === allocationId) : null;

    // 1. ตรวจสอบผู้คุมสำรองในรอบเดียวกันก่อน (ตามข้อกำหนด 7.6: "เริ่มจากผู้คุมสำรอง")
    const reserveAssignments = this.assignments.filter(a => a.sessionId === sessionId && a.role === 'reserve');
    const reserveProctorIds = new Set(reserveAssignments.map(a => a.proctorId));

    // นับรอบงานของผู้คุมปัจจุบัน
    const counts = new Map();
    for (const a of this.assignments) {
      counts.set(a.proctorId, (counts.get(a.proctorId) || 0) + 1);
    }

    const candidates = [];
    const busyCandidates = [];

    for (const p of this.proctors) {
      if (!p.isActive || p.id === currentProctorId) continue;

      const check = canProctorTakeSlot({
        proctorId: p.id,
        sessionId,
        allocationId,
        role,
        currentAssignments: this.assignments.filter(a => a.proctorId !== currentProctorId),
        sessionMap,
        proctorMap,
        unavailabilities: this.unavailabilities,
        settings: this.settings
      });

      // ตรวจสอบว่าในรอบเดียวกันนี้ คนนี้ถูกจัดในห้องไหนอยู่หรือไม่
      const existingInSession = this.assignments.find(a => a.sessionId === sessionId && a.proctorId === p.id);
      let assignedRoomName = '';
      if (existingInSession) {
        if (existingInSession.role === 'reserve') {
          assignedRoomName = 'ผู้คุมสำรองประจำรอบ';
        } else {
          const r = this.rooms.find(rm => rm.id === existingInSession.roomId);
          assignedRoomName = r ? r.name : (existingInSession.roomId || 'ห้องสอบอื่น');
        }
      }

      if (check.allowed) {
        const isReserve = reserveProctorIds.has(p.id);
        const { totalScore } = calculateCandidateScore({
          proctor: p,
          session: targetSession,
          allocation: alloc,
          roomPartners: [],
          proctorAssignmentCounts: counts,
          proctorWorkedDates: new Map(),
          proctorDateRooms: new Map(),
          isDirectlyConsecutive: false,
          totalSessions: this.sessions.length,
          totalProctors: this.proctors.length,
          settings: this.settings
        });

        const finalScore = isReserve ? totalScore + 100 : totalScore;

        candidates.push({
          proctor: p,
          score: finalScore,
          isReserve,
          allowed: true,
          workload: counts.get(p.id) || 0,
          assignedInSameSession: existingInSession,
          assignedRoomName,
          reason: isReserve
            ? `⭐ ผู้คุมสำรองประจำรอบนี้ (พร้อมเข้าแทนทันที)`
            : `ผู้คุมว่าง (ภาระงาน ${counts.get(p.id) || 0} รอบ, คะแนน ${totalScore.toFixed(1)})`
        });
      } else {
        busyCandidates.push({
          proctor: p,
          score: -100,
          isReserve: false,
          allowed: false,
          workload: counts.get(p.id) || 0,
          assignedInSameSession: existingInSession,
          assignedRoomName,
          blockedReason: check.reason || 'ไม่ผ่านเกณฑ์',
          reason: existingInSession
            ? `📌 กำลังคุมอยู่: ${assignedRoomName}`
            : (check.reason || 'ไม่ผ่านเกณฑ์การจัดสรร')
        });
      }
    }

    // เรียงผู้คุมที่ว่างตามคะแนนความเหมาะสมสูงสุด
    candidates.sort((a, b) => b.score - a.score);
    // รวมผู้คุมที่ไม่ว่างไว้ต่อท้ายเพื่อให้เลือกสลับตัวหรือตรวจดูได้
    return [...candidates, ...busyCandidates];
  }

  // --- ผู้คุมลากะทันหัน (Sudden Leave Handler - ข้อกำหนด 7.6) ---
  handleSuddenLeave(proctorId, sessionId, replacementProctorId, reason = '') {
    this.pushUndo(`แจ้งลากะทันหัน: ${proctorId}`);

    // หา assignments ทั้งหมดของคนนี้ในรอบดังกล่าว
    const targetAssigns = this.assignments.filter(a => a.sessionId === sessionId && a.proctorId === proctorId);

    const sessionMap = new Map(this.sessions.map(s => [s.id, s]));
    const proctorMap = new Map(this.proctors.map(p => [p.id, p]));

    for (let tIdx = 0; tIdx < targetAssigns.length; tIdx++) {
      const target = targetAssigns[tIdx];
      const origRole = target.role;
      const repProctor = proctorMap.get(replacementProctorId);
      const repIsChief = Boolean(repProctor && (repProctor.level === 'chief' || repProctor.proctorType === 'faculty'));

      // หาคู่ร่วมห้องที่เป็น Chief ได้ล่วงหน้า (สำหรับกรณีต้องสลับตำแหน่งแทน)
      const qualifiedPartner = (target.role === 'chief' && !repIsChief && target.allocationId)
        ? this.assignments.find(a => {
            if (a.id === target.id || a.allocationId !== target.allocationId || a.role === 'reserve') return false;
            const pp = proctorMap.get(a.proctorId);
            return pp && (pp.level === 'chief' || pp.proctorType === 'faculty');
          })
        : null;

      // ตรวจสอบสิทธิ์ผู้มาแทนด้วย canProctorTakeSlot ก่อนแทนที่จริง
      const roleForCheck = (target.role === 'chief' && !repIsChief && qualifiedPartner) ? 'proctor' : target.role;
      const otherAssigns = this.assignments.filter(a => a.id !== target.id);
      const canTake = canProctorTakeSlot({
        proctorId: replacementProctorId,
        sessionId,
        allocationId: target.allocationId,
        role: roleForCheck,
        currentAssignments: otherAssigns,
        sessionMap,
        proctorMap,
        unavailabilities: this.unavailabilities,
        settings: this.settings
      });
      if (!canTake.allowed) {
        continue;
      }

      // บันทึก unavailability เพิ่มเติมอัตโนมัติ (สร้าง ID ไม่ซ้ำกันในลูป)
      const session = sessionMap.get(sessionId);
      if (session) {
        this.unavailabilities.push({
          id: `U_SUDDEN_${Date.now()}_${tIdx}_${Math.random().toString(36).slice(2, 6)}`,
          proctorId,
          startTime: session.startTime,
          endTime: session.endTime,
          reason: `ลากะทันหัน: ${reason || 'เหตุฉุกเฉิน'}`
        });
      }

      // เปลี่ยนตัวเป็นผู้คุมคนใหม่
      target.proctorId = replacementProctorId;
      target.source = 'manual';
      target.reason = `เข้าปฏิบัติหน้าที่แทน ${proctorId} เนื่องจากลากะทันหัน (${reason || 'เหตุจำเป็น'})`;

      // หากตำแหน่งเดิมเป็นหัวหน้าห้อง (chief) แต่ตัวแทนไม่ใช่ระดับ Chief/อาจารย์ ให้เลื่อนอาจารย์ร่วมห้องขึ้นมาเป็นหัวหน้าห้องแทนอัตโนมัติ
      if (target.role === 'chief' && !repIsChief && qualifiedPartner) {
        const origPartnerOrder = qualifiedPartner.orderIndex || 2;
        qualifiedPartner.role = 'chief';
        qualifiedPartner.orderIndex = 1;
        target.role = 'proctor';
        target.orderIndex = origPartnerOrder;
      }

      this.recordPendingSwap({
        type: 'REPLACE',
        sessionId,
        fromProctorId: proctorId,
        toProctorId: replacementProctorId,
        fromRoomId: target.roomId,
        toRoomId: target.roomId,
        fromRole: origRole,
        toRole: target.role,
        reason: `ลากะทันหัน: ${reason || 'เหตุจำเป็น'}`
      });
    }

    this.logAudit('ADMIN', 'SUDDEN_LEAVE', 'PROCTOR', proctorId, proctorId, replacementProctorId, `ลากะทันหันในรอบ ${sessionId}: ${reason}`);
    this.notify();
  }

  // --- การจัดการเวอร์ชัน (Versioning & Diff - ข้อกำหนด 7.9) ---
  saveVersionSnapshot(note = '') {
    const versionNumber = this.versions.length + 1;
    const newVersion = {
      id: `VER_${versionNumber}_${Date.now()}`,
      versionNumber,
      createdAt: new Date().toISOString(),
      scheduleStatus: this.currentStatus,
      note: note || `เวอร์ชันที่ ${versionNumber} (${this.currentStatus})`,
      assignments: JSON.parse(JSON.stringify(this.assignments))
    };
    this.versions.push(newVersion);
    this.logAudit('ADMIN', 'SAVE_VERSION', 'VERSION', newVersion.id, null, `บันทึกเวอร์ชัน ${versionNumber}: ${note}`);
    this.notify();
    return newVersion;
  }

  restoreVersion(versionId) {
    const targetVer = this.versions.find(v => v.id === versionId);
    if (!targetVer) return false;

    this.pushUndo(`ย้อนกลับไปใช้เวอร์ชัน ${targetVer.versionNumber}`);
    this.assignments = JSON.parse(JSON.stringify(targetVer.assignments));
    this.currentStatus = 'draft';
    this.hasUnconfirmedChanges = true;
    this.pendingSwaps = [];
    this.swapDocIssued = false;
    this.logAudit('ADMIN', 'RESTORE_VERSION', 'VERSION', versionId, null, `ย้อนกลับไปใช้เวอร์ชัน ${targetVer.versionNumber}`);
    this.notify();
    return true;
  }

  // เปรียบเทียบสองเวอร์ชัน (Diff)
  compareVersions(versionIdA, versionIdB) {
    const verA = versionIdA === 'current'
      ? { versionNumber: 'ปัจจุบัน', assignments: this.assignments }
      : this.versions.find(v => v.id === versionIdA);

    const verB = versionIdB === 'current'
      ? { versionNumber: 'ปัจจุบัน', assignments: this.assignments }
      : this.versions.find(v => v.id === versionIdB);

    if (!verA || !verB) return null;

    const verKey = (a) => `${a.sessionId}_${a.roomId || 'reserve'}_${a.role}_${a.orderIndex || (a.role === 'chief' ? 1 : (a.role === 'reserve' ? 1 : 2))}`;
    const mapA = new Map();
    for (const a of verA.assignments) {
      mapA.set(verKey(a), a);
    }

    const mapB = new Map();
    for (const b of verB.assignments) {
      mapB.set(verKey(b), b);
    }

    const allKeys = new Set([...mapA.keys(), ...mapB.keys()]);
    const differences = [];

    for (const key of allKeys) {
      const itemA = mapA.get(key);
      const itemB = mapB.get(key);

      if (!itemA && itemB) {
        differences.push({
          type: 'added',
          slotKey: key,
          before: null,
          after: itemB
        });
      } else if (itemA && !itemB) {
        differences.push({
          type: 'removed',
          slotKey: key,
          before: itemA,
          after: null
        });
      } else if (itemA && itemB && itemA.proctorId !== itemB.proctorId) {
        differences.push({
          type: 'changed',
          slotKey: key,
          before: itemA,
          after: itemB
        });
      }
    }

    return {
      versionA: verA.versionNumber,
      versionB: verB.versionNumber,
      differences
    };
  }

  // เปลี่นสถานะตาราง (ร่าง -> รอตรวจ -> เผยแพร่)
  updateScheduleStatus(newStatus, reason = '') {
    const oldStatus = this.currentStatus;
    this.currentStatus = newStatus;
    this.logAudit('ADMIN', 'CHANGE_STATUS', 'SCHEDULE', 'status', oldStatus, newStatus, reason);
    this.notify();
  }

  // สลับใช้ Preset ข้อมูลจำลอง (20 / 40 / 80 / stress)
  loadPreset(presetKey) {
    const preset = SEED_PRESETS[presetKey];
    if (!preset) return;

    this.pushUndo(`โหลดชุดข้อมูล ${preset.label}`);
    const data = generateSeedData(preset.options);
    this.rooms = data.rooms;
    this.proctors = data.proctors;
    this.sessions = data.sessions;
    this.allocations = data.allocations;
    this.unavailabilities = data.unavailabilities;
    this.assignments = [];
    this.confirmedAssignments = [];
    this.pendingSwaps = [];
    this.swapDocIssued = false;
    this.hasUnconfirmedChanges = false;
    this.lastConfirmedAt = null;
    this.currentStatus = 'draft';

    this.logAudit('ADMIN', 'LOAD_PRESET', 'DATA', presetKey, null, `โหลดชุดข้อมูล: ${preset.label}`);
    this.notify();
  }

  // --- กฎคู่บุคลากรที่ห้ามปฏิบัติหน้าที่ชนกัน (H10: Mutual Exclusion Pairs) และ Feature Flags ---
  ensureDefaultRuleSettings() {
    if (!this.settings) this.settings = cloneSettings(DEFAULT_SETTINGS);
    if (!this.settings.hardConstraints) this.settings.hardConstraints = cloneSettings(DEFAULT_SETTINGS).hardConstraints;
    const hc = this.settings.hardConstraints;
    let changed = false;

    if (hc.h10_enforce_mutually_exclusive_pairs === undefined) {
      hc.h10_enforce_mutually_exclusive_pairs = true;
      changed = true;
    }
    if (!Array.isArray(hc.h10_mutually_exclusive_pairs)) {
      hc.h10_mutually_exclusive_pairs = JSON.parse(
        JSON.stringify(DEFAULT_SETTINGS.hardConstraints.h10_mutually_exclusive_pairs || [])
      );
      changed = true;
    }
    if (!this.settings.features || typeof this.settings.features !== 'object') {
      this.settings.features = { enableExamDayCheckin: true };
      changed = true;
    } else if (this.settings.features.enableExamDayCheckin === undefined) {
      this.settings.features.enableExamDayCheckin = true;
      changed = true;
    }
    return changed;
  }

  isExamDayCheckinEnabled() {
    return this.settings?.features?.enableExamDayCheckin !== false;
  }

  setFeatureFlag(flagName, enabled) {
    this.ensureDefaultRuleSettings();
    const prev = Boolean(this.settings.features[flagName]);
    const next = Boolean(enabled);
    this.settings.features[flagName] = next;
    this.logAudit(
      this.currentUser?.id || 'ADMIN',
      'UPDATE_FEATURE_FLAG',
      'SETTINGS',
      String(flagName),
      prev,
      next,
      `ตั้งค่าฟีเจอร์ ${flagName}: ${next ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}`
    );
    this.notify();
    return next;
  }

  saveMutuallyExclusivePair({ id = '', proctorId1, proctorId2, scope = 'same_session', reason = '' } = {}) {
    this.ensureDefaultRuleSettings();
    const id1 = String(proctorId1 || '').trim();
    const id2 = String(proctorId2 || '').trim();
    if (!id1 || !id2 || id1 === id2) return null;

    const pairs = this.settings.hardConstraints.h10_mutually_exclusive_pairs;
    const normalizedScope = scope === 'same_day' ? 'same_day' : 'same_session';
    const existingIdx = pairs.findIndex(p =>
      (id && p.id === id) ||
      (String(p.proctorId1) === id1 && String(p.proctorId2) === id2) ||
      (String(p.proctorId1) === id2 && String(p.proctorId2) === id1)
    );

    const record = {
      id: id || `EX_${[id1, id2].sort().join('_')}`,
      proctorId1: id1,
      proctorId2: id2,
      scope: normalizedScope,
      reason: String(reason || '').trim() || (normalizedScope === 'same_day' ? 'ห้ามลงคุมสอบวันเดียวกัน' : 'ห้ามลงคุมสอบรอบเดียวกัน')
    };

    if (existingIdx >= 0) {
      pairs[existingIdx] = record;
    } else {
      pairs.push(record);
    }
    this.settings.hardConstraints.h10_enforce_mutually_exclusive_pairs = true;
    this.logAudit('ADMIN', 'UPDATE', 'RULE_H10', record.id, null, record, `บันทึกกฎห้ามจัดคู่ผู้คุมสอบ: ${id1} ↔ ${id2} (${normalizedScope})`);
    this.notify();
    return record;
  }

  removeMutuallyExclusivePair(pairId) {
    this.ensureDefaultRuleSettings();
    const pairs = this.settings.hardConstraints.h10_mutually_exclusive_pairs;
    const idx = pairs.findIndex(p => p.id === pairId);
    if (idx < 0) return false;
    const removed = pairs.splice(idx, 1)[0];
    this.logAudit('ADMIN', 'DELETE', 'RULE_H10', pairId, removed, null, `ลบกฎห้ามจัดคู่ผู้คุมสอบ: ${removed.proctorId1} ↔ ${removed.proctorId2}`);
    this.notify();
    return true;
  }

  // รีเซ็ตการตั้งค่าเป็นค่าเริ่มต้น
  resetSettings() {
    this.settings = cloneSettings(DEFAULT_SETTINGS);
    this.logAudit('ADMIN', 'RESET_SETTINGS', 'SETTINGS', 'default', null, 'รีเซ็ตการตั้งค่าเป็นค่ามาตรฐาน');
    this.notify();
  }

  // --- สำรองและกู้คืนข้อมูลทั้งศูนย์สอบ (1-Click JSON Backup & Restore) ---
  exportBackupPayload() {
    const data = {
      rooms: JSON.parse(JSON.stringify(this.rooms || [])),
      proctors: JSON.parse(JSON.stringify(this.proctors || [])),
      masterStaff: JSON.parse(JSON.stringify(this.masterStaff || [])),
      sessions: JSON.parse(JSON.stringify(this.sessions || [])),
      allocations: JSON.parse(JSON.stringify(this.allocations || [])),
      unavailabilities: JSON.parse(JSON.stringify(this.unavailabilities || [])),
      assignments: JSON.parse(JSON.stringify(this.assignments || [])),
      confirmedAssignments: JSON.parse(JSON.stringify(this.confirmedAssignments || [])),
      pendingSwaps: JSON.parse(JSON.stringify(this.pendingSwaps || [])),
      swapDocIssued: Boolean(this.swapDocIssued),
      swapDocHistory: JSON.parse(JSON.stringify((this.swapDocHistory || []).slice(0, 30))),
      hasUnconfirmedChanges: Boolean(this.hasUnconfirmedChanges),
      lastConfirmedAt: this.lastConfirmedAt || null,
      settings: JSON.parse(JSON.stringify(this.settings || cloneSettings(DEFAULT_SETTINGS))),
      orgUnits: JSON.parse(JSON.stringify(this.orgUnits || {})),
      versions: JSON.parse(JSON.stringify(this.versions || [])),
      examinees: JSON.parse(JSON.stringify(this.examinees || [])),
      currentStatus: this.currentStatus || 'draft'
    };
    return {
      format: 'ETMS_BACKUP_V1',
      exportedAt: new Date().toISOString(),
      exportedBy: this.currentUser?.id || 'ADMIN',
      university: this.settings?.project?.universityName || 'มหาวิทยาลัยราชภัฏบุรีรัมย์',
      summary: {
        rooms: data.rooms.length,
        proctors: data.proctors.length,
        masterStaff: data.masterStaff.length,
        sessions: data.sessions.length,
        assignments: data.assignments.length,
        confirmedAssignments: data.confirmedAssignments.length,
        examinees: data.examinees.length
      },
      data
    };
  }

  validateBackupPayload(rawObj) {
    if (!rawObj || typeof rawObj !== 'object') {
      return { valid: false, error: 'โครงสร้างไฟล์ไม่ถูกต้อง (ไม่ใช่ไฟล์ JSON ของระบบ ETMS)' };
    }
    const src = (rawObj.format === 'ETMS_BACKUP_V1' && rawObj.data && typeof rawObj.data === 'object')
      ? rawObj.data
      : rawObj;
    if (!Array.isArray(src.rooms) || !Array.isArray(src.proctors) || !Array.isArray(src.sessions)) {
      return { valid: false, error: 'ไม่พบข้อมูลหลัก (ห้องสอบ / ผู้คุมสอบ / รอบสอบ) ในไฟล์สำรองนี้' };
    }
    if (src.rooms.length === 0 || src.sessions.length === 0) {
      return { valid: false, error: 'ไฟล์สำรองไม่มีข้อมูลห้องสอบหรือรอบสอบที่สมบูรณ์' };
    }
    return {
      valid: true,
      exportedAt: rawObj.exportedAt || null,
      summary: {
        rooms: src.rooms.length,
        proctors: src.proctors.length,
        masterStaff: Array.isArray(src.masterStaff) ? src.masterStaff.length : 0,
        sessions: src.sessions.length,
        assignments: Array.isArray(src.assignments) ? src.assignments.length : 0,
        confirmedAssignments: Array.isArray(src.confirmedAssignments) ? src.confirmedAssignments.length : 0,
        examinees: Array.isArray(src.examinees) ? src.examinees.length : 0
      },
      data: src
    };
  }

  restoreFromBackupPayload(rawObj) {
    if (!this.isAdmin()) {
      return { ok: false, error: 'เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถกู้คืนข้อมูลได้' };
    }
    const checked = this.validateBackupPayload(rawObj);
    if (!checked.valid) {
      return { ok: false, error: checked.error };
    }
    const src = checked.data;
    this.pushUndo('กู้คืนข้อมูลจากไฟล์สำรอง (.json)');

    this.rooms = JSON.parse(JSON.stringify(src.rooms));
    this.proctors = JSON.parse(JSON.stringify(src.proctors));
    if (Array.isArray(src.masterStaff)) this.masterStaff = JSON.parse(JSON.stringify(src.masterStaff));
    this.sessions = JSON.parse(JSON.stringify(src.sessions));
    if (Array.isArray(src.allocations)) this.allocations = JSON.parse(JSON.stringify(src.allocations));
    if (Array.isArray(src.unavailabilities)) this.unavailabilities = JSON.parse(JSON.stringify(src.unavailabilities));
    this.assignments = Array.isArray(src.assignments) ? JSON.parse(JSON.stringify(src.assignments)) : [];
    this.confirmedAssignments = Array.isArray(src.confirmedAssignments) ? JSON.parse(JSON.stringify(src.confirmedAssignments)) : [];
    this.pendingSwaps = Array.isArray(src.pendingSwaps) ? JSON.parse(JSON.stringify(src.pendingSwaps)) : [];
    this.swapDocIssued = Boolean(src.swapDocIssued);
    this.swapDocHistory = Array.isArray(src.swapDocHistory) ? JSON.parse(JSON.stringify(src.swapDocHistory)) : [];
    this.hasUnconfirmedChanges = Boolean(src.hasUnconfirmedChanges);
    this.lastConfirmedAt = src.lastConfirmedAt || null;
    if (src.settings && typeof src.settings === 'object') {
      this.settings = JSON.parse(JSON.stringify(src.settings));
    }
    if (src.orgUnits && typeof src.orgUnits === 'object') {
      this.orgUnits = JSON.parse(JSON.stringify(src.orgUnits));
    }
    if (Array.isArray(src.versions)) this.versions = JSON.parse(JSON.stringify(src.versions));
    if (Array.isArray(src.examinees)) this.examinees = JSON.parse(JSON.stringify(src.examinees));
    if (src.currentStatus) this.currentStatus = src.currentStatus;

    this.migrateExamineesStructure();
    this.ensureDefaultRuleSettings();
    this.migrateProctorsStructure();
    this.sortRoomAllocations();

    this.logAudit(
      this.currentUser?.id || 'ADMIN',
      'RESTORE_BACKUP',
      'SYSTEM',
      'json_backup',
      null,
      checked.summary,
      `กู้คืนข้อมูลทั้งศูนย์สอบจากไฟล์สำรอง (ผู้คุม ${checked.summary.proctors} คน, ตาราง ${checked.summary.assignments} ตำแหน่ง, ผู้เข้าสอบ ${checked.summary.examinees} คน)`
    );
    this.persist({ skipConflictCheck: true });
    this.emitListenersOnly();
    return { ok: true, summary: checked.summary };
  }
}

// Global Singleton Instance
export const appState = new AppState();
