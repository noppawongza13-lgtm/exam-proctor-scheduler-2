/**
 * ชุดทดสอบระบบจัดตารางผู้คุมสอบ (Comprehensive Test Suite)
 * ตามข้อกำหนด 11:
 * - 11.1 Unit test ตัวตรวจกฎ H1 - H8 (ผ่าน และ ไม่ผ่าน)
 * - 11.2 Edge cases กรณีขอบ
 * - 11.3 Property test
 * - 11.4 Benchmark matrix (3 ขนาด 20/40/80 x 5 seeds)
 */

import { generateSeedData } from '../src/data/seed.js';
import { cloneSettings, DEFAULT_SETTINGS } from '../src/data/settings.js';
import {
  checkH1_ProctorTimeOverlap,
  checkH2_RoomOverlapAndCapacity,
  checkH3_QuotaLimits,
  checkH4_Unavailability,
  checkH5_RequiredProctorsAndChief,
  checkH6_RestPeriodBetweenSessions,
  checkH7_SpecialRoomNeeds,
  checkH8_ReserveProctors,
  checkH9_ConflictOfInterest,
  checkH10_MutuallyExclusiveProctors
} from '../src/rules/hard-constraints.js';
import { validateSchedule, canProctorTakeSlot } from '../src/rules/validator.js';
import { solveSchedule } from '../src/solver/greedy-solver.js';
import { calculateMinimumProctors } from '../src/solver/min-proctor-calc.js';
import { AppState } from '../src/store/state.js';
import { maskCitizenId, parseCSVWithEncoding, parseCSVString, exportExamineesToCSV, generateExamineeCSVTemplate, repairCorruptedThaiText, buildExamineeOfficialSheetsStandaloneHtml } from '../src/features/examinees.js';
import { findExamineesForVisitor, renderExamineePassCard, maskCitizenIdForVisitor } from '../src/ui/visitor-portal.js';

export async function runAllTests(logger = console.log) {
  let passed = 0;
  let failed = 0;
  const results = [];

  function assert(condition, testName, message = '') {
    if (condition) {
      passed++;
      results.push({ name: testName, status: 'PASS', message });
      logger(`✅ [PASS] ${testName}`);
    } else {
      failed++;
      results.push({ name: testName, status: 'FAIL', message });
      logger(`❌ [FAIL] ${testName}: ${message}`);
    }
  }

  logger('=== เริ่มต้นรันชุดทดสอบ (Test Suite) ===\n');

  // ==========================================
  // 11.1 Unit Test: Hard Constraints (H1 - H8)
  // ==========================================
  logger('--- 11.1 Unit Tests: H1 - H8 ---');
  const baseData = generateSeedData({ seed: 100, proctorCount: 20 });
  const settings = cloneSettings(DEFAULT_SETTINGS);
  const sessionMap = new Map(baseData.sessions.map(s => [s.id, s]));
  const proctorMap = new Map(baseData.proctors.map(p => [p.id, p]));
  const roomMap = new Map(baseData.rooms.map(r => [r.id, r]));

  // H1: ซ้อนเวลา
  const h1PassAssigns = [
    { id: 'a1', sessionId: baseData.sessions[0].id, proctorId: 'P001', role: 'chief' },
    { id: 'a2', sessionId: baseData.sessions[1].id, proctorId: 'P001', role: 'chief' } // คนละรอบ
  ];
  assert(checkH1_ProctorTimeOverlap(h1PassAssigns, sessionMap, proctorMap, settings).length === 0, 'H1 ผ่าน: คนเดียวกันแต่คนละรอบสอบ');

  const h1FailAssigns = [
    { id: 'a1', sessionId: baseData.sessions[0].id, proctorId: 'P001', role: 'chief' },
    { id: 'a2', sessionId: baseData.sessions[0].id, proctorId: 'P001', role: 'proctor' } // รอบเดียวกัน
  ];
  assert(checkH1_ProctorTimeOverlap(h1FailAssigns, sessionMap, proctorMap, settings).length > 0, 'H1 ตรวจจับได้: คนเดียวกันถูกจัดในรอบเวลาทับซ้อนกัน');

  // H2: ห้องซ้อน & ความจุ
  const h2AllocationsOk = [
    { id: 'al1', sessionId: 'S01', roomId: 'R01', examineesInRoom: 30, specialNeeds: 'none' }
  ];
  assert(checkH2_RoomOverlapAndCapacity(h2AllocationsOk, sessionMap, roomMap, settings).length === 0, 'H2 ผ่าน: ผู้เข้าสอบไม่เกินความจุห้อง');

  const h2AllocationsOver = [
    { id: 'al1', sessionId: 'S01', roomId: 'R01', examineesInRoom: 999, specialNeeds: 'none' }
  ];
  assert(checkH2_RoomOverlapAndCapacity(h2AllocationsOver, sessionMap, roomMap, settings).length > 0, 'H2 ตรวจจับได้: จำนวนผู้เข้าสอบเกินความจุห้อง');

  // H3: โควต้า
  const h3AssignsOk = [
    { id: 'a1', sessionId: baseData.sessions[0].id, proctorId: 'P001', role: 'chief' }
  ];
  assert(checkH3_QuotaLimits(h3AssignsOk, sessionMap, proctorMap, settings).length === 0, 'H3 ผ่าน: ภาระงานอยู่ภายใต้โควต้า');

  // สร้าง assignments ที่เกินโควต้าต่อวัน (3 รอบในวันเดียวกัน สมมติโควต้าวันละ 2)
  const modifiedDailySessionMap = new Map(sessionMap);
  const s2SameDay = { ...baseData.sessions[2], date: baseData.sessions[0].date };
  modifiedDailySessionMap.set(s2SameDay.id, s2SameDay);
  const h3AssignsOver = [
    { id: 'a1', sessionId: baseData.sessions[0].id, proctorId: 'P001', role: 'chief' },
    { id: 'a2', sessionId: baseData.sessions[1].id, proctorId: 'P001', role: 'chief' },
    { id: 'a3', sessionId: s2SameDay.id, proctorId: 'P001', role: 'chief' }
  ];
  assert(checkH3_QuotaLimits(h3AssignsOver, modifiedDailySessionMap, proctorMap, settings).length > 0, 'H3 ตรวจจับได้: เกินโควต้าต่อวัน');

  // H4: Unavailability
  const h4Unavail = [
    { id: 'u1', proctorId: 'P001', startTime: baseData.sessions[0].startTime, endTime: baseData.sessions[0].endTime, reason: 'ติดสอน' }
  ];
  const h4AssignsFail = [
    { id: 'a1', sessionId: baseData.sessions[0].id, proctorId: 'P001', role: 'chief' }
  ];
  assert(checkH4_Unavailability(h4AssignsFail, sessionMap, proctorMap, h4Unavail, settings).length > 0, 'H4 ตรวจจับได้: จัดงานตรงช่วงไม่ว่าง');

  // H5: หัวหน้าห้อง และ ผู้คุมครบเกณฑ์ (ELMS: ห้อง < 70 ที่นั่งใช้ 2 คน, ห้อง >= 70 ที่นั่งใช้ 3 คน)
  const h5AllocNeed2 = [{ id: 'al_h5', sessionId: 'S01', roomId: 'R01', examineesInRoom: 40, specialNeeds: 'none' }];
  const h5AssignsIncomplete = [
    { id: 'a1', allocationId: 'al_h5', sessionId: 'S01', proctorId: 'P001', role: 'chief' }
  ]; // มีแค่ 1 คน ขาดอีก 1 คน
  assert(checkH5_RequiredProctorsAndChief(h5AllocNeed2, h5AssignsIncomplete, proctorMap, settings).length > 0, 'H5 ตรวจจับได้: ห้องสอบต้องการผู้คุม 2 คน แต่จัดเพียง 1 คน');

  const h5AllocNeed3 = [{ id: 'al_h5_3', sessionId: 'S01', roomId: 'R17201', examineesInRoom: 80, specialNeeds: 'none' }];
  const h5AssignsOnly2 = [
    { id: 'a1', allocationId: 'al_h5_3', sessionId: 'S01', proctorId: 'P001', role: 'chief' },
    { id: 'a2', allocationId: 'al_h5_3', sessionId: 'S01', proctorId: 'P002', role: 'proctor' }
  ];
  assert(checkH5_RequiredProctorsAndChief(h5AllocNeed3, h5AssignsOnly2, proctorMap, settings).length > 0, 'H5 ตรวจจับได้: ห้องสอบขนาดใหญ่ (>= 70 คน เช่น 17201) ต้องการผู้คุม 3 คน แต่จัดเพียง 2 คน');
  const h5AssignsFull3 = [
    ...h5AssignsOnly2,
    { id: 'a3', allocationId: 'al_h5_3', sessionId: 'S01', proctorId: 'P003', role: 'proctor' }
  ];
  assert(checkH5_RequiredProctorsAndChief(h5AllocNeed3, h5AssignsFull3, proctorMap, settings).length === 0, 'H5 ผ่าน: ห้องสอบ 80 คนจัดผู้คุม 3 คนครบถ้วนตามเกณฑ์ ELMS');

  const pStaffAssistant = { ...baseData.proctors[0], id: 'P_STAFF_ASST', firstName: 'สมชาย', lastName: 'ผู้ช่วย', proctorType: 'staff', level: 'assistant' };
  const pFacultyLead = { ...baseData.proctors[0], id: 'P_FAC_LEAD', firstName: 'วิชัย', lastName: 'อาจารย์', proctorType: 'faculty', level: 'chief' };
  const proctorMapH5Role = new Map(proctorMap);
  proctorMapH5Role.set(pStaffAssistant.id, pStaffAssistant);
  proctorMapH5Role.set(pFacultyLead.id, pFacultyLead);
  const h5StaffInChiefAssigns = [
    { id: 'a_bad_chief', allocationId: 'al_h5', sessionId: 'S01', proctorId: 'P_STAFF_ASST', role: 'chief' },
    { id: 'a_fac_asst', allocationId: 'al_h5', sessionId: 'S01', proctorId: 'P_FAC_LEAD', role: 'proctor' }
  ];
  assert(checkH5_RequiredProctorsAndChief(h5AllocNeed2, h5StaffInChiefAssigns, proctorMapH5Role, settings).length > 0, 'H5 ตรวจจับได้: ผู้ช่วย/เจ้าหน้าที่อยู่ในตำแหน่งหัวหน้าห้อง (chief) ไม่ได้ แม้มีอาจารย์เป็นผู้ช่วยในห้อง');

  // H6: เวลาพักระหว่างรอบ
  // แก้ไขให้ session 0 และ session 1 ติดกันโดยพักน้อยกว่า 30 นาที (พักเพียง 15 นาที)
  const h6Settings = cloneSettings(settings);
  h6Settings.hardConstraints.h6_min_rest_minutes_between_sessions = 30;
  const modifiedSessionMap = new Map(sessionMap);
  const s0Date = baseData.sessions[0].date;
  const s0 = { ...baseData.sessions[0], startTime: `${s0Date}T08:00:00+07:00`, endTime: `${s0Date}T12:00:00+07:00` };
  const s1 = { ...baseData.sessions[1], date: s0Date, startTime: `${s0Date}T12:15:00+07:00`, endTime: `${s0Date}T16:00:00+07:00` };
  modifiedSessionMap.set(s0.id, s0);
  modifiedSessionMap.set(s1.id, s1);
  const h6Assigns = [
    { id: 'a1', sessionId: s0.id, proctorId: 'P001', role: 'chief' },
    { id: 'a2', sessionId: s1.id, proctorId: 'P001', role: 'chief' }
  ];
  assert(checkH6_RestPeriodBetweenSessions(h6Assigns, modifiedSessionMap, proctorMap, h6Settings).length > 0, 'H6 ตรวจจับได้: เวลาพักระหว่างรอบน้อยกว่า 30 นาที');

  // H7: ความต้องการพิเศษ
  const h7AllocSpecial = [{ id: 'al_spec', sessionId: 'S01', roomId: 'R01', examineesInRoom: 25, specialNeeds: 'computer' }];
  const normalRoomMap = new Map([['R01', { id: 'R01', name: 'ห้องปกติ', roomType: 'normal', accessibleForDisabled: false, capacity: 40 }]]);
  assert(checkH7_SpecialRoomNeeds(h7AllocSpecial, normalRoomMap, settings).length > 0, 'H7 ตรวจจับได้: ต้องการห้องคอมพิวเตอร์แต่ใช้ห้องปกติ');

  // H8: ผู้คุมสำรอง
  const h8AssignsFail = [
    { id: 'a1', sessionId: 'S01', allocationId: 'al1', proctorId: 'P001', role: 'chief' },
    { id: 'a2', sessionId: 'S01', allocationId: 'RESERVE_S01', proctorId: 'P001', role: 'reserve' }
  ];
  assert(checkH8_ReserveProctors(h8AssignsFail, sessionMap, proctorMap, settings).length > 0, 'H8 ตรวจจับได้: ผู้คุมคนเดียวกันเป็นทั้งผู้คุมหลักและสำรองในรอบเดียว');

  // H9: ผลประโยชน์ทับซ้อนและเครือญาติผู้เข้าสอบ (PDPA / Conflict of Interest)
  const h9Settings = cloneSettings(settings);
  h9Settings.h9_enforce_no_conflict_of_interest = true;
  if (h9Settings.hardConstraints) h9Settings.hardConstraints.h9_enforce_no_conflict_of_interest = true;
  const pWithConflict = {
    ...baseData.proctors[0],
    id: 'P_CONFLICT',
    conflictExamineeIds: ['EX_999']
  };
  const proctorMapH9 = new Map(proctorMap);
  proctorMapH9.set(pWithConflict.id, pWithConflict);

  const h9AllocWithExaminee = [
    { id: 'al_h9', sessionId: 'S01', roomId: 'R01', examineesInRoom: 30, specialNeeds: 'none', examineeIds: ['EX_999'] }
  ];
  const h9AssignConflict = [
    { id: 'a1', allocationId: 'al_h9', roomId: 'R01', sessionId: 'S01', proctorId: 'P_CONFLICT', role: 'chief' }
  ];
  assert(checkH9_ConflictOfInterest(h9AssignConflict, h9AllocWithExaminee, proctorMapH9, h9Settings).length > 0, 'H9 ตรวจจับได้: ผู้คุมมีรายชื่อเครือญาติ/ผลประโยชน์ทับซ้อนกับผู้เข้าสอบในห้องเดียวกัน');

  const h9AllocNoConflict = [
    { id: 'al_h9', sessionId: 'S01', roomId: 'R01', examineesInRoom: 30, specialNeeds: 'none', examineeIds: ['EX_888'] }
  ];
  assert(checkH9_ConflictOfInterest(h9AssignConflict, h9AllocNoConflict, proctorMapH9, h9Settings).length === 0, 'H9 ผ่าน: ผู้คุมไม่มีความเกี่ยวข้องกับผู้เข้าสอบในห้อง');

  // H10: คู่บุคลากรห้ามจัดปฏิบัติหน้าที่รอบเดียวกัน (เช่น 660071 อาณัติ กับ 660072 ปณวัชร์)
  const p660071 = { ...baseData.proctors[0], id: '660071', firstName: 'อาณัติ', lastName: 'กึมรัมย์', level: 'assistant', proctorType: 'staff', isActive: true };
  const p660072 = { ...baseData.proctors[1] || baseData.proctors[0], id: '660072', firstName: 'ปณวัชร์', lastName: 'อะโรคา', level: 'assistant', proctorType: 'staff', isActive: true };
  const proctorMapH10 = new Map(proctorMap);
  proctorMapH10.set('660071', p660071);
  proctorMapH10.set('660072', p660072);
  const h10AssignSameSession = [
    { id: 'h10_a1', allocationId: 'al1', roomId: 'R01', sessionId: 'S02', proctorId: '660071', role: 'proctor' },
    { id: 'h10_a2', allocationId: 'al2', roomId: 'R02', sessionId: 'S02', proctorId: '660072', role: 'proctor' }
  ];
  assert(checkH10_MutuallyExclusiveProctors(h10AssignSameSession, sessionMap, proctorMapH10, settings).length > 0, 'H10 ตรวจจับได้: 660071 และ 660072 ถูกจัดในรอบเดียวกัน (S02)');
  const h10AssignDiffSessionSameDay = [
    { id: 'h10_a3', allocationId: 'al1', roomId: 'R01', sessionId: 'S01', proctorId: '660072', role: 'proctor' },
    { id: 'h10_a4', allocationId: 'al2', roomId: 'R02', sessionId: 'S02', proctorId: '660071', role: 'proctor' }
  ];
  assert(checkH10_MutuallyExclusiveProctors(h10AssignDiffSessionSameDay, sessionMap, proctorMapH10, settings).length === 0, 'H10 ผ่าน: 660071 และ 660072 อยู่คนละรอบในวันเดียวกัน (S01 กับ S02)');
  const h10SlotCheck = canProctorTakeSlot({
    proctorId: '660071',
    sessionId: 'S01',
    allocationId: 'al_test',
    role: 'proctor',
    currentAssignments: [h10AssignDiffSessionSameDay[0]],
    sessionMap,
    proctorMap: proctorMapH10,
    unavailabilities: [],
    settings
  });
  assert(!h10SlotCheck.allowed, 'H10 ตรวจจับได้ใน canProctorTakeSlot: บล็อกการจัด 660071 ลงรอบเดียวกับ 660072');

  // ==========================================
  // 11.2 Edge Cases (กรณีขอบ)
  // ==========================================
  logger('\n--- 11.2 Edge Cases Tests ---');

  // Edge 1: ผู้คุมไม่พอ (มีเพียง 2 คน แต่ต้องการ 10 คน)
  const scarceProctors = baseData.proctors.slice(0, 2);
  const scarceRes = solveSchedule({
    allocations: baseData.allocations,
    sessions: baseData.sessions,
    proctors: scarceProctors,
    rooms: baseData.rooms,
    settings
  });
  assert(!scarceRes.success, 'Edge Case 1: ผู้คุมไม่พอ solver ต้องรายงานไม่สำเร็จพร้อมระบุคอขวด');

  // Edge 2: ผู้เข้าสอบเท่ากับความจุห้องพอดี (Boundary value)
  const r01Cap = baseData.rooms[0].capacity;
  const exactAlloc = [{ id: 'al_exact', sessionId: 'S01', roomId: baseData.rooms[0].id, examineesInRoom: r01Cap, specialNeeds: 'none' }];
  assert(checkH2_RoomOverlapAndCapacity(exactAlloc, sessionMap, roomMap, settings).length === 0, 'Edge Case 2: ผู้เข้าสอบเท่ากับความจุพอดี ต้องผ่าน');

  // Edge 3: ผู้คุมหัวหน้าห้อง (chief) มีเพียงคนเดียวทั้งระบบ แต่ต้องการ 5 ห้อง
  const oneChiefProctors = baseData.proctors.map((p, idx) => ({
    ...p,
    level: idx === 0 ? 'chief' : 'assistant',
    proctorType: idx === 0 ? 'faculty' : 'staff'
  }));
  const oneChiefRes = solveSchedule({
    allocations: baseData.allocations.slice(0, 5),
    sessions: [baseData.sessions[0]],
    proctors: oneChiefProctors,
    rooms: baseData.rooms,
    settings
  });
  assert(!oneChiefRes.success, 'Edge Case 3: มี chief เพียงคนเดียวสำหรับ 5 ห้อง ต้องจัดไม่สำเร็จพร้อมเตือน');

  // ==========================================
  // 11.3 Property Test
  // ==========================================
  logger('\n--- 11.3 Property Test (Soundness Guarantee) ---');
  // Property: สำหรับทุก seed ที่ solver รายงานว่า success === true -> validator ต้องไม่พบข้อผิดพลาดใดๆ
  let propertyPassed = true;
  for (let s = 1; s <= 3; s++) {
    const testData = generateSeedData({ seed: 777 + s, proctorCount: 40, dayCount: 1, sessionsPerDay: 2, roomCount: 6 });
    const sol = solveSchedule({
      allocations: testData.allocations,
      sessions: testData.sessions,
      proctors: testData.proctors,
      rooms: testData.rooms,
      unavailabilities: testData.unavailabilities,
      settings
    });

    if (sol.success) {
      const val = validateSchedule({
        assignments: sol.assignments,
        allocations: testData.allocations,
        sessions: testData.sessions,
        proctors: testData.proctors,
        rooms: testData.rooms,
        unavailabilities: testData.unavailabilities,
        settings
      });
      if (!val.isValid || val.errorCount > 0) {
        propertyPassed = false;
        break;
      }
    }
  }
  assert(propertyPassed, 'Property Test: ทุกผลลัพธ์ที่ Solver จัดสำเร็จ ต้องผ่าน Validator 100% เสมอ');

  // ==========================================
  // 11.5 Examinees Management Tests
  // ==========================================
  logger('\n--- 11.5 Examinees Management Tests ---');

  // Test 1: PDPA Masking
  const rawCitId = '1319900123456';
  const maskedCit = maskCitizenId(rawCitId, true);
  const unmaskedCit = maskCitizenId(rawCitId, false);
  assert(maskedCit === '1-xxxx-xxxxx-45-6', 'Examinee PDPA Masking: เลขบัตรถูกซ่อนตามมาตรฐาน PDPA', `Expected 1-xxxx-xxxxx-45-6 but got ${maskedCit}`);
  assert(unmaskedCit === '1-3199-00123-45-6', 'Examinee PDPA Formatting: เลขบัตรแสดง 13 หลักเมื่อปิดการซ่อน', `Expected 1-3199-00123-45-6 but got ${unmaskedCit}`);

  // Test 2: CSV Template & Parser
  const tpl = generateExamineeCSVTemplate();
  assert(tpl.includes('รหัสประจำตัวสอบ') && tpl.includes('เลขที่นั่ง') && tpl.includes('โครงการสอบ'), 'Examinee CSV Template: มีหัวตารางภาษาไทยครบถ้วน');
  const parsedTpl = parseCSVString(tpl);
  assert(parsedTpl.length >= 3 && /^(102000001|TEST-EX-001)$/.test(parsedTpl[0].id) && parsedTpl[0].examProject === 'OCSC_69', 'Examinee CSV Parser: แปลงหัวตารางภาษาไทยและรูปแบบรหัสผู้เข้าสอบในเทมเพลตถูกต้อง');

  // Test 3: AppState Examinee CRUD
  const testState = new AppState();
  testState.examinees = [];
  const ex1 = testState.saveExaminee({
    id: '102000102',
    citizenId: '1-3199-00999-99-1',
    title: 'นาย',
    firstName: 'สมชาย',
    lastName: 'ใจดี',
    examProject: 'OCSC_69',
    faculty: 'สอบ ก.พ. (ระดับปริญญาตรี)',
    major: 'สาขาวิชานิติศาสตร์',
    sessionId: 'S01',
    roomCode: '17108',
    seatNumber: 1
  });
  assert(testState.examinees.length === 1 && testState.examinees[0].firstName === 'สมชาย' && testState.examinees[0].major === '', 'Examinee CRUD: เพิ่มผู้เข้าสอบ ก.พ. (รหัส 102000102) พร้อมตัดสาขาวิชาออกสำเร็จ');

  testState.saveExaminee({
    id: '102000102',
    firstName: 'สมชาย',
    lastName: 'ใจดีมาก',
    examProject: 'OCSC_69',
    faculty: 'สอบ ก.พ. (ระดับปริญญาตรี)',
    sessionId: 'S01',
    roomCode: '17108',
    seatNumber: 1
  });
  assert(testState.examinees.length === 1 && testState.examinees[0].lastName === 'ใจดีมาก', 'Examinee CRUD: แก้ไขข้อมูลผู้เข้าสอบสำเร็จ');

  // Test 4: Mock Generation & Building 17 Seat Range Allocation + Project Isolation
  testState.generateMockExaminees(20, 'S01', { examProject: 'OCSC_69' });
  const mockItems = testState.examinees.filter(e => e.isMock);
  assert(mockItems.length === 20 && mockItems.every(e => e.examProject === 'OCSC_69' && !e.major && /^10[1-4]\d{6}$/.test(e.id)), 'Examinee Mock: สร้างข้อมูล ก.พ. แยกโครงการ รหัส 9 หลัก (10[1-4]XXXXXX) ไม่มีสาขาวิชาสำเร็จ');
  const blockedMixedMock = testState.generateMockExaminees(5, 'S01', { examProject: 'KSP_69' });
  const blockedEmptyWrongSession = testState.saveExaminee({
    id: '201000999',
    firstName: 'ทดลอง',
    lastName: 'คุรุสภา',
    examProject: 'KSP_69',
    faculty: 'สอบคุรุสภา (วิชาชีพครู)',
    major: 'กลุ่มวิชาภาษาไทย',
    sessionId: 'S02',
    roomCode: '17108',
    seatNumber: 1
  });
  const okKspInS05 = testState.saveExaminee({
    id: '201000999',
    firstName: 'ทดลอง',
    lastName: 'คุรุสภา',
    examProject: 'KSP_69',
    faculty: 'สอบคุรุสภา (วิชาชีพครู)',
    major: 'กลุ่มวิชาภาษาไทย',
    sessionId: 'S05',
    roomCode: '17108',
    seatNumber: 1
  });
  assert(blockedMixedMock.length === 0 && Boolean(blockedEmptyWrongSession?.error) && okKspInS05 && !okKspInS05.error, 'Examinee Project Isolation: แยกรอบสอบ ก.พ. (S01-S04) และ คุรุสภา (S05-S06) ออกจากกันตั้งแต่แรก ไม่ปะปนรอบ/ห้องเดียวกัน');
  if (okKspInS05 && !okKspInS05.error) testState.deleteExaminee('201000999');
  const seatsValid = mockItems.every(e => e.seatNumber >= 1 && e.seatNumber <= 520 && e.roomCode);
  assert(seatsValid, 'Examinee Mock Allocation: ที่นั่งกระจายลงห้อง CBT อาคาร 17 ในช่วง 1-520 ถูกต้อง');

  // Test 5: Clear Mock Leaves Real Records
  const clearedMockCount = testState.clearMockExaminees();
  assert(clearedMockCount === 20 && testState.examinees.length === 1 && testState.examinees[0].id === '102000102', 'Examinee Mock Cleanup: ลบเฉพาะข้อมูลจำลอง โดยคงข้อมูลจริงไว้ 100%');

  // Test 6: Auto Allocation
  testState.saveExaminee({
    id: '102000103',
    firstName: 'สมหญิง',
    lastName: 'รักเรียน',
    examProject: 'OCSC_69',
    faculty: 'สอบ ก.พ. (ระดับปริญญาตรี)',
    sessionId: 'S01',
    seatNumber: null // unseated
  });
  const allocatedCount = testState.autoAllocateSeats('S01', 'OCSC_69');
  const unseatedEx = testState.examinees.find(e => e.id === '102000103');
  assert(allocatedCount === 1 && unseatedEx.seatNumber !== null && unseatedEx.roomCode, 'Examinee Auto Allocation: จัดที่นั่งว่างให้อัตโนมัติสำเร็จ');

  // Test 7: Repair corrupted Thai names & idempotency
  const fixed1 = repairCorruptedThaiText('กิตติศักดิณณณณณณณณ์');
  const fixed2 = repairCorruptedThaiText('กัญญารัตนณณณณณณณ์');
  const fixed3 = repairCorruptedThaiText('ภูมินทรณณณณณณณ์');
  const fixed4 = repairCorruptedThaiText('รัตนาภรณ์์');
  const idem1 = repairCorruptedThaiText(fixed1);
  assert(
    fixed1 === 'กิตติศักดิ์' && fixed2 === 'กัญญารัตน์' && fixed3 === 'ภูมินทร์' && fixed4 === 'รัตนาภรณ์' && idem1 === 'กิตติศักดิ์',
    'Examinee Name Repair: แก้ชื่อที่ผิดเพี้ยน (ณณณณ์ / ณ์์) กลับเป็นชื่อปกติและไม่เพี้ยนซ้ำ'
  );

  // Test 8: Clear All Examinees
  const clearedAllCount = testState.clearAllExaminees();
  assert(clearedAllCount >= 1 && testState.examinees.length === 0, 'Examinee Clear All: ล้างข้อมูลผู้เข้าสอบทั้งหมดสำเร็จ');

  // Test 9: Unique Mock Names (520 Examinees & Migration Deduplication)
  testState.generateMockExaminees(520, 'S01', { examProject: 'OCSC_69' });
  const gen520Names = testState.examinees.map(e => `${e.firstName} ${e.lastName}`);
  const unique520Set = new Set(gen520Names);
  assert(testState.examinees.length === 520 && unique520Set.size === 520, `Examinee Unique Names (520): ชื่อ-สกุลจำลอง 520 คนไม่ซ้ำกันเลย (${unique520Set.size}/520)`);

  // Simulate legacy duplicate mock names then run migrateExamineesStructure()
  testState.examinees[1].firstName = testState.examinees[0].firstName;
  testState.examinees[1].lastName = testState.examinees[0].lastName;
  testState.examinees[2].firstName = testState.examinees[0].firstName;
  testState.examinees[2].lastName = testState.examinees[0].lastName;
  const dedupChanged = testState.migrateExamineesStructure();
  const afterMigUniqueSet = new Set(testState.examinees.map(e => `${e.firstName} ${e.lastName}`));
  assert(dedupChanged && afterMigUniqueSet.size === 520, 'Examinee Migration Deduplication: ปรับชื่อจำลองที่เคยซ้ำให้ไม่ซ้ำกันอัตโนมัติ');

  // Test 10: Visitor Portal Citizen ID Lookup & Strict Privacy Masking
  const targetEx = testState.examinees[0];
  const rawCidDigits = String(targetEx.citizenId).replace(/\D/g, '');
  const foundNoDash = findExamineesForVisitor(testState.examinees, rawCidDigits);
  const foundWithDash = findExamineesForVisitor(testState.examinees, targetEx.citizenId);
  const blockedPartialCid = findExamineesForVisitor(testState.examinees, rawCidDigits.slice(0, 10));
  const foundRoomSeat = findExamineesForVisitor(testState.examinees, `${targetEx.roomCode} ${targetEx.seatNumber}`);
  const passHtml = renderExamineePassCard(foundNoDash.matches[0], testState);
  const expectedMaskedCid = maskCitizenIdForVisitor(targetEx.citizenId);
  assert(
    foundNoDash.matches.length === 1 &&
    foundNoDash.matches[0].id === targetEx.id &&
    foundWithDash.matches.length === 1 &&
    blockedPartialCid.matches.length === 0 &&
    foundRoomSeat.matches.some(m => m.id === targetEx.id) &&
    passHtml.includes(targetEx.firstName) &&
    passHtml.includes(expectedMaskedCid) &&
    !passHtml.includes(rawCidDigits) &&
    !passHtml.includes(targetEx.citizenId),
    'Visitor Portal Citizen ID Finder: ค้นด้วยเลขบัตร 13 หลัก (มี/ไม่มีขีด) แสดงชื่อเจ้าของบัตรและปิดบังเลขบัตรบนหน้าเว็บเสมอ'
  );

  // Test 11: Standalone New-Window HTML for Registration Desk & Attendance Sign-in Sheets
  const regWindowHtml = buildExamineeOfficialSheetsStandaloneHtml({ mode: 'examinee-reg', appState: testState, sessionId: 'S01', roomCode: '17108', maskPDPA: false });
  const roomWindowHtml = buildExamineeOfficialSheetsStandaloneHtml({ mode: 'examinee-room', appState: testState, sessionId: 'S01', roomCode: '17108', maskPDPA: true });
  assert(
    regWindowHtml.startsWith('<!DOCTYPE html>') &&
    regWindowHtml.includes('ใบรายชื่อลงทะเบียนรับบัตรที่นั่งสอบ') &&
    regWindowHtml.includes('data-mode="examinee-reg"') &&
    roomWindowHtml.includes('ใบเซ็นชื่อผู้มีสิทธิเข้ารับการทดสอบ') &&
    roomWindowHtml.includes('data-mode="examinee-room"') &&
    roomWindowHtml.includes('data-cid-masked=') &&
    !roomWindowHtml.includes('ชุดข้อมูลจำลอง'),
    'Examinee Standalone Print Window: สร้างหน้าต่างใหม่สำหรับใบรับบัตรและใบเซ็นชื่อเข้าสอบ A4 ครบถ้วน'
  );
  testState.clearAllExaminees();

  // ==========================================
  // 11.4 Benchmark Matrix (3 ขนาด x Seeds)
  // ==========================================
  logger('\n--- 11.4 Benchmark Matrix (3 ขนาด x Seeds) ---');
  const benchmarkRows = [];
  const sizes = [
    { label: '20 คน (6 ห้อง / 1 วัน 2 รอบ)', proctors: 20, days: 1, sessions: 2, rooms: 6 },
    { label: '40 คน (10 ห้อง / 2 วัน 3 รอบ)', proctors: 40, days: 2, sessions: 3, rooms: 10 },
    { label: '80 คน (10 ห้อง / 4 วัน 3 รอบ)', proctors: 80, days: 4, sessions: 3, rooms: 10 }
  ];
  const testSeeds = [101, 202];

  for (const sz of sizes) {
    for (const sd of testSeeds) {
      const data = generateSeedData({
        seed: sd,
        proctorCount: sz.proctors,
        dayCount: sz.days,
        sessionsPerDay: sz.sessions,
        roomCount: sz.rooms
      });

      const startTime = Date.now();
      const sol = solveSchedule({
        allocations: data.allocations,
        sessions: data.sessions,
        proctors: data.proctors,
        rooms: data.rooms,
        unavailabilities: data.unavailabilities,
        settings: { ...settings, solver: { ...settings.solver, timeoutMs: 2500, maxBacktrackDepth: 150 } }
      });
      const elapsed = Date.now() - startTime;

      // คำนวณผู้คุมขั้นต่ำ
      let minNeeded = '-';
      try {
        const minP = calculateMinimumProctors({
          allocations: data.allocations,
          sessions: data.sessions,
          proctors: data.proctors,
          rooms: data.rooms,
          unavailabilities: data.unavailabilities,
          settings: { ...settings, solver: { ...settings.solver, timeoutMs: 800, maxBacktrackDepth: 50 } }
        });
        minNeeded = minP.minProctorsNeeded;
      } catch (err) {
        minNeeded = '-';
      }

      benchmarkRows.push({
        size: sz.label,
        seed: sd,
        success: sol.success ? 'สำเร็จ' : 'ไม่สำเร็จ',
        durationMs: elapsed,
        sdWorkload: sol.standardDeviation.toFixed(2),
        minProctors: minNeeded
      });
    }
  }

  logger('\n📊 ตารางผลทดสอบประสิทธิภาพ (Benchmark Matrix):');
  console.table ? console.table(benchmarkRows) : logger(JSON.stringify(benchmarkRows, null, 2));

  logger(`\n=== สรุปผลการทดสอบ: ผ่าน ${passed} ข้อ, ล้มเหลว ${failed} ข้อ ===\n`);

  return {
    passed,
    failed,
    total: passed + failed,
    results,
    benchmarkRows
  };
}

if (typeof process !== 'undefined' && process.argv && process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('tests/run-tests.js')) {
  runAllTests().then(res => {
    if (res.failed > 0) {
      process.exit(1);
    } else {
      process.exit(0);
    }
  }).catch(err => {
    console.error('Test execution error:', err);
    process.exit(1);
  });
}
