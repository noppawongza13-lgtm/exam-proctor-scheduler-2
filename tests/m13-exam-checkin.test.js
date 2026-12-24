import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  isExamDayCheckinEnabled,
  getCheckins,
  markCheckin,
  resetSessionCheckins,
  getOpenCheckinSessions,
  setCheckinSessionOpen,
  parseCheckinCallbackData,
  broadcastCheckinPrompts,
  handleTelegramCheckinCallback,
  notifyEmergencySubstitute
} from '../src/server/checkin.js';
import { AppState } from '../src/store/state.js';

function makeTempFile(name) {
  return path.join(os.tmpdir(), `etms_checkin_test_${Date.now()}_${Math.random().toString(36).slice(2)}_${name}.json`);
}

function makeSampleState(enableExamDayCheckin = true) {
  return {
    settings: {
      features: { enableExamDayCheckin }
    },
    sessions: [
      { id: 'S01', name: 'วันที่ 1 - รอบเช้า', date: '2026-03-27', startTime: '2026-03-27T09:00:00+07:00', endTime: '2026-03-27T12:00:00+07:00' }
    ],
    rooms: [
      { id: 'R01', roomCode: '17108', name: 'ห้องสอบที่ 1 (17108)', floor: 1, capacity: 40 }
    ],
    proctors: [
      { id: 'TEST_TEACHER_1', academicTitle: 'อ.', firstName: 'ทดสอบ', lastName: 'หนึ่ง' },
      { id: 'TEST_TEACHER_2', academicTitle: 'อ.', firstName: 'ทดสอบ', lastName: 'สอง' }
    ],
    assignments: [
      { id: 'A1', sessionId: 'S01', roomId: 'R01', proctorId: 'TEST_TEACHER_1', role: 'chief' },
      { id: 'A2', sessionId: 'S01', roomId: 'R01', proctorId: 'TEST_TEACHER_2', role: 'assistant' }
    ]
  };
}

describe('M13: Live Exam-Day Check-in System & Feature Flag', () => {
  it('Feature Flag: ค่าเริ่มต้นเป็นเปิด (true) และปิดได้สะอาดเมื่อตั้งค่าเป็น false', () => {
    assert.equal(isExamDayCheckinEnabled({}), true);
    assert.equal(isExamDayCheckinEnabled({ settings: {} }), true);
    assert.equal(isExamDayCheckinEnabled({ settings: { features: { enableExamDayCheckin: true } } }), true);
    assert.equal(isExamDayCheckinEnabled({ settings: { features: { enableExamDayCheckin: false } } }), false);
  });

  it('บันทึกเช็คอิน (checked_in / late), ยกเลิก (clear) และล้างรอบสอบได้ถูกต้อง (JSON fallback)', async () => {
    const tmpFile = makeTempFile('crud');
    const state = makeSampleState(true);
    try {
      const r1 = await markCheckin({
        pool: null,
        state,
        sessionId: 'S01',
        proctorId: 'TEST_TEACHER_1',
        roomId: 'R01',
        role: 'chief',
        status: 'late',
        note: 'กำลังเดินทาง',
        source: 'web',
        fallbackFile: tmpFile
      });
      assert.equal(r1.ok, true);
      assert.equal(r1.checkin.status, 'late');

      const r2 = await markCheckin({
        pool: null,
        state,
        sessionId: 'S01',
        proctorId: 'TEST_TEACHER_1',
        roomId: 'R01',
        role: 'chief',
        status: 'checked_in',
        source: 'web',
        fallbackFile: tmpFile
      });
      assert.equal(r2.ok, true);
      assert.equal(r2.checkin.status, 'checked_in');

      const listed = await getCheckins({ pool: null, sessionId: 'S01', fallbackFile: tmpFile });
      assert.equal(listed.ok, true);
      assert.equal(listed.checkins.length, 1);
      assert.equal(listed.checkins[0].status, 'checked_in');

      const cleared = await markCheckin({
        pool: null,
        state,
        sessionId: 'S01',
        proctorId: 'TEST_TEACHER_1',
        status: 'clear',
        fallbackFile: tmpFile
      });
      assert.equal(cleared.ok, true);
      assert.equal(cleared.cleared, true);

      await markCheckin({ pool: null, state, sessionId: 'S01', proctorId: 'TEST_TEACHER_2', status: 'checked_in', fallbackFile: tmpFile });
      const resetRes = await resetSessionCheckins({ pool: null, sessionId: 'S01', fallbackFile: tmpFile });
      assert.equal(resetRes.ok, true);
      assert.equal(resetRes.deletedCount, 1);
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  });

  it('เมื่อแอดมินปิด Feature Flag: ห้ามบันทึกเช็คอินและห้ามส่งแจ้งเตือน Telegram', async () => {
    const tmpFile = makeTempFile('disabled');
    const disabledState = makeSampleState(false);
    try {
      const mRes = await markCheckin({
        pool: null,
        state: disabledState,
        sessionId: 'S01',
        proctorId: 'TEST_TEACHER_1',
        status: 'checked_in',
        fallbackFile: tmpFile
      });
      assert.equal(mRes.ok, false);
      assert.equal(mRes.disabled, true);

      const bRes = await broadcastCheckinPrompts({
        pool: null,
        state: disabledState,
        sessionId: 'S01',
        sendTelegramMessageFn: async () => ({ ok: true }),
        isTelegramConfiguredFn: () => true,
        fallbackFile: tmpFile
      });
      assert.equal(bRes.ok, false);
      assert.equal(bRes.disabled, true);

      const cbRes = await handleTelegramCheckinCallback({
        pool: null,
        getAppState: async () => disabledState,
        cbData: 'checkin_ok:S01:TEST_TEACHER_1',
        fromChatId: '9207282368',
        fallbackFile: tmpFile
      });
      assert.equal(cbRes.ok, false);
      assert.equal(cbRes.disabled, true);
      assert.equal(cbRes.clearButtons, true);
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  });

  it('ส่งแจ้งเตือนเช็คอินทาง Telegram และรับ Callback ปุ่มกดรายงานตัว/มาสาย ได้สมบูรณ์', async () => {
    const tmpFile = makeTempFile('tg');
    const state = makeSampleState(true);
    const mockPool = {
      query: async (sql, params) => {
        if (sql.includes('FROM telegram_links WHERE proctor_id')) {
          if (params[0] === 'TEST_TEACHER_1') return { rows: [{ chat_id: '9207282368' }] };
          return { rows: [] };
        }
        if (sql.includes('FROM telegram_links')) {
          return { rows: [{ proctor_id: 'TEST_TEACHER_1', chat_id: '9207282368' }] };
        }
        throw new Error('force json fallback for exam_checkins in mock');
      }
    };

    try {
      const sentPayloads = [];
      const bRes = await broadcastCheckinPrompts({
        pool: mockPool,
        state,
        sessionId: 'S01',
        sendTelegramMessageFn: async (chatId, html, keyboard) => {
          sentPayloads.push({ chatId, html, keyboard });
          return { ok: true };
        },
        isTelegramConfiguredFn: () => true,
        publicBaseUrl: 'http://localhost:8080',
        fallbackFile: tmpFile
      });

      assert.equal(bRes.ok, true);
      assert.equal(bRes.sentCount, 1);
      assert.equal(bRes.unlinkedCount, 1);
      assert.equal(sentPayloads.length, 1);
      assert.equal(sentPayloads[0].keyboard[0][0].callback_data, 'checkin_ok:S01:TEST_TEACHER_1');
      assert.equal(sentPayloads[0].keyboard[1][0].callback_data, 'checkin_late:S01:TEST_TEACHER_1');

      const parsed = parseCheckinCallbackData('checkin_late:S01:TEST_TEACHER_1');
      assert.deepEqual(parsed, { action: 'checkin_late', sessionId: 'S01', proctorId: 'TEST_TEACHER_1' });

      // 1. กดปุ่ม "กำลังเดินทาง" -> บันทึก late แต่ยังไม่ลบปุ่ม เพื่อให้กดเช็คอินตอนถึงห้องต่อได้
      const lateCb = await handleTelegramCheckinCallback({
        pool: mockPool,
        getAppState: async () => state,
        cbData: 'checkin_late:S01:TEST_TEACHER_1',
        fromChatId: '9207282368',
        fallbackFile: tmpFile
      });
      assert.equal(lateCb.ok, true);
      assert.equal(lateCb.status, 'late');
      assert.equal(lateCb.clearButtons, false);

      // 2. กดปุ่ม "รายงานตัวถึงห้องสอบแล้ว" -> บันทึก checked_in และลบปุ่ม
      const okCb = await handleTelegramCheckinCallback({
        pool: mockPool,
        getAppState: async () => state,
        cbData: 'checkin_ok:S01:TEST_TEACHER_1',
        fromChatId: '9207282368',
        fallbackFile: tmpFile
      });
      assert.equal(okCb.ok, true);
      assert.equal(okCb.status, 'checked_in');
      assert.equal(okCb.clearButtons, true);

      // 3. ส่งแจ้งเตือนซ้ำอีกรอบ -> ข้าม TEST_TEACHER_1 เพราะเช็คอินแล้ว และต้องเปิดรับเช็คอินเฉพาะ S01
      assert.deepEqual(bRes.openSessions, ['S01']);
      const bRes2 = await broadcastCheckinPrompts({
        pool: mockPool,
        state,
        sessionId: 'S01',
        onlyPending: true,
        sendTelegramMessageFn: async () => ({ ok: true }),
        isTelegramConfiguredFn: () => true,
        fallbackFile: tmpFile
      });
      assert.equal(bRes2.sentCount, 0);
      assert.equal(bRes2.skippedCheckedInCount, 1);

      // 4. ปิดรับเช็คอินรอบ S01 และตรวจว่า openSessions ว่าง
      const closed = await setCheckinSessionOpen({ pool: null, sessionId: 'S01', isOpen: false, fallbackFile: tmpFile });
      assert.equal(closed.ok, true);
      assert.deepEqual(closed.openSessions, []);
      assert.deepEqual(await getOpenCheckinSessions({ pool: null, fallbackFile: tmpFile }), []);
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      const sf = tmpFile.replace(/\.json$/i, '_sessions.json');
      if (fs.existsSync(sf)) fs.unlinkSync(sf);
    }
  });

  it('เปลี่ยนตัวผู้คุมฉุกเฉิน: ส่งแจ้งเตือน Telegram หาคนใหม่ (พร้อมปุ่มเช็คอิน) + แจ้งคนเก่า และไม่ส่งเมื่อปิด Feature Flag', async () => {
    const tmpFile = makeTempFile('emerg');
    const stateOn = makeSampleState(true);
    const stateOff = makeSampleState(false);
    const mockPool = {
      query: async (sql) => {
        if (sql.includes('FROM telegram_links')) {
          return {
            rows: [
              { proctor_id: 'TEST_TEACHER_1', chat_id: '111' },
              { proctor_id: 'TEST_TEACHER_2', chat_id: '222' }
            ]
          };
        }
        throw new Error('force json fallback');
      }
    };

    try {
      // ปิด Feature Flag -> ห้ามส่งแจ้งเตือนฉุกเฉิน
      const sentOff = [];
      const offRes = await notifyEmergencySubstitute({
        pool: mockPool,
        state: stateOff,
        sessionId: 'S01',
        roomId: 'R01',
        role: 'chief',
        oldProctorId: 'TEST_TEACHER_1',
        newProctorId: 'TEST_TEACHER_2',
        sendTelegramMessageFn: async (chatId, html, kb) => { sentOff.push({ chatId, html, kb }); return { ok: true }; },
        isTelegramConfiguredFn: () => true,
        fallbackFile: tmpFile
      });
      assert.equal(offRes.ok, false);
      assert.equal(offRes.disabled, true);
      assert.equal(sentOff.length, 0);

      // เปิด Feature Flag -> ล้างเช็คอินคนเก่า + ส่งหาคนใหม่ (มีปุ่ม) + ส่งแจ้งคนเก่า
      await markCheckin({ pool: null, state: stateOn, sessionId: 'S01', proctorId: 'TEST_TEACHER_1', status: 'checked_in', fallbackFile: tmpFile });
      const sentOn = [];
      const onRes = await notifyEmergencySubstitute({
        pool: mockPool,
        state: stateOn,
        sessionId: 'S01',
        roomId: 'R01',
        role: 'chief',
        oldProctorId: 'TEST_TEACHER_1',
        newProctorId: 'TEST_TEACHER_2',
        sendTelegramMessageFn: async (chatId, html, kb) => { sentOn.push({ chatId, html, kb }); return { ok: true }; },
        isTelegramConfiguredFn: () => true,
        fallbackFile: tmpFile
      });
      assert.equal(onRes.ok, true);
      assert.equal(onRes.oldCleared, true);
      assert.equal(onRes.newNotified, true);
      assert.equal(onRes.oldNotified, true);
      assert.equal(sentOn.length, 2);
      assert.equal(sentOn[0].chatId, '222');
      assert.equal(sentOn[0].kb[0][0].callback_data, 'checkin_ok:S01:TEST_TEACHER_2');
      assert.equal(sentOn[0].kb[1][0].callback_data, 'checkin_late:S01:TEST_TEACHER_2');
      assert.equal(sentOn[1].chatId, '111');
      assert.equal(sentOn[1].kb, undefined);

      const afterCheckins = await getCheckins({ pool: null, sessionId: 'S01', fallbackFile: tmpFile });
      assert.equal(afterCheckins.checkins.length, 0);
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      const sf = tmpFile.replace(/\.json$/i, '_sessions.json');
      if (fs.existsSync(sf)) fs.unlinkSync(sf);
    }
  });

  it('Backup & Restore JSON: ส่งออก ตรวจสอบ และกู้คืนข้อมูลทั้งศูนย์สอบได้ครบถ้วนโดยไม่หลุดล็อกอิน', () => {
    const st = new AppState();
    const backup = st.exportBackupPayload();
    assert.equal(backup.format, 'ETMS_BACKUP_V1');
    assert.equal(backup.summary.rooms, st.rooms.length);
    assert.equal(backup.summary.proctors, st.proctors.length);

    // ปฏิเสธไฟล์ที่โครงสร้างไม่ถูกต้อง
    assert.equal(st.validateBackupPayload(null).valid, false);
    assert.equal(st.validateBackupPayload({ foo: 'bar' }).valid, false);

    // ทดสอบแก้ไขแล้วกู้คืนกลับ
    const origProctorCount = st.proctors.length;
    st.proctors = st.proctors.slice(0, 2);
    const restored = st.restoreFromBackupPayload(backup);
    assert.equal(restored.ok, true);
    assert.equal(st.proctors.length, origProctorCount);
    assert.equal(st.currentUser?.role, 'admin');
  });
});
