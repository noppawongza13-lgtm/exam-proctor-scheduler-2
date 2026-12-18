import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSwapRequestRecord, handleSwapRequestAction, handleSwapDocumentSign } from '../src/server/telegram.js';
import { renderSwapDocSignaturePage } from '../src/server/swap-doc-html.js';

describe('M12: Telegram Online Replacement & Mutual 2-Way Swap', () => {
  const baseState = () => ({
    sessions: [
      { id: 'S04', name: 'วันที่ 2 - รอบบ่าย', date: '2026-03-28', startTime: '2026-03-28T13:00:00', endTime: '2026-03-28T17:00:00' },
      { id: 'S06', name: 'วันที่ 3 - รอบบ่าย', date: '2026-03-29', startTime: '2026-03-29T13:00:00', endTime: '2026-03-29T17:00:00' }
    ],
    rooms: [
      { id: 'R01', roomCode: '17108', name: 'ห้อง 1' },
      { id: 'R06', roomCode: '17202', name: 'ห้อง 6' }
    ],
    proctors: [
      {
        id: 'T1', firstName: 'Test', lastName: 'Teacher 1', proctorType: 'faculty', level: 'chief',
        isActive: true, projectQuota: 6, dailyQuota: 2, availableDates: ['2026-03-28', '2026-03-29']
      },
      {
        id: 'T2', firstName: 'Test', lastName: 'Teacher 2', proctorType: 'faculty', level: 'chief',
        isActive: true, projectQuota: 6, dailyQuota: 2, availableDates: ['2026-03-28', '2026-03-29']
      }
    ],
    assignments: [
      { id: 'A1', sessionId: 'S06', allocationId: 'AL_S06_R01', roomId: 'R01', proctorId: 'T1', role: 'chief' },
      { id: 'A2', sessionId: 'S04', allocationId: 'AL_S04_R06', roomId: 'R06', proctorId: 'T2', role: 'chief' }
    ],
    confirmedAssignments: [
      { id: 'A1', sessionId: 'S06', allocationId: 'AL_S06_R01', roomId: 'R01', proctorId: 'T1', role: 'chief' },
      { id: 'A2', sessionId: 'S04', allocationId: 'AL_S04_R06', roomId: 'R06', proctorId: 'T2', role: 'chief' }
    ],
    unavailabilities: [],
    settings: { hardConstraints: { h3_max_project_hours: 18 } }
  });

  it('แลกเวร 2 ทาง (swap) สำเร็จและอัปเดตทั้ง 2 ช่องในตารางเมื่ออนุมัติ', async () => {
    const state = baseState();
    let storedRow = null;
    const mockPool = {
      query: async (sql, params) => {
        if (sql.includes('INSERT INTO swap_requests')) {
          storedRow = {
            id: params[0], requester_id: params[1], target_id: params[2], approver_id: params[3],
            session_id: params[4], allocation_id: params[5], room_id: params[6], role: params[7],
            reason: params[8], status: params[9], swap_mode: params[10],
            target_session_id: params[11], target_allocation_id: params[12], target_room_id: params[13], target_role: params[14],
            signature_a: params[15], sign_token_a: params[16], sign_token_b: params[17], view_token_approver: params[18]
          };
          return { rowCount: 1, rows: [storedRow] };
        }
        if (sql.startsWith('SELECT * FROM swap_requests')) {
          return { rows: storedRow ? [storedRow] : [] };
        }
        if (sql.startsWith('UPDATE swap_requests SET signature_b')) {
          storedRow.signature_b = params[1];
          storedRow.signature_b_at = new Date().toISOString();
          storedRow.status = 'PENDING_APPROVAL';
          return { rowCount: 1, rows: [storedRow] };
        }
        if (sql.startsWith('UPDATE swap_requests SET status =')) {
          const newStatus = sql.match(/status = '([A-Z_]+)'/)?.[1];
          storedRow.status = newStatus;
          return { rowCount: 1, rows: [storedRow] };
        }
        return { rowCount: 0, rows: [] };
      }
    };

    const sigPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const created = await createSwapRequestRecord({
      pool: mockPool,
      state,
      requesterId: 'T1',
      targetId: 'T2',
      sessionId: 'S06',
      allocationId: 'AL_S06_R01',
      roomId: 'R01',
      role: 'chief',
      reason: 'ขอแลกเวรทดสอบ',
      swapMode: 'swap',
      targetSessionId: 'S04',
      targetAllocationId: 'AL_S04_R06',
      targetRoomId: 'R06',
      targetRole: 'chief',
      signatureA: sigPng
    });
    assert.equal(created.swap_mode, 'swap');
    assert.equal(created.status, 'PENDING_TARGET');
    assert.equal(created.signature_a, sigPng);

    // ทดสอบสร้างหน้าเอกสาร e-Exam สำหรับ B อ่านและเซ็น
    const docHtmlB = renderSwapDocSignaturePage({ reqRow: created, state, role: 'b', token: created.sign_token_b });
    assert.match(docHtmlB, /บันทึกข้อความ/);
    assert.match(docHtmlB, /\(e-Exam\)/);
    assert.match(docHtmlB, /sig-canvas/);

    // ทดสอบ B ลงนามผ่านเอกสาร
    const signedB = await handleSwapDocumentSign({
      pool: mockPool,
      getAppState: async () => state,
      stateFile: '',
      requestId: created.id,
      role: 'b',
      token: created.sign_token_b,
      signatureDataUrl: sigPng
    });
    assert.equal(signedB.ok, true);
    assert.equal(signedB.status, 'PENDING_APPROVAL');
    assert.equal(signedB.request.signature_b, sigPng);

    const approved = await handleSwapRequestAction({
      action: 'app_approve',
      requestId: created.id,
      pool: mockPool,
      getAppState: async () => state,
      saveAppState: async () => {},
      stateFile: ''
    });

    assert.equal(approved.ok, true);
    assert.equal(approved.status, 'APPROVED');
    assert.equal(state.assignments.find(a => a.id === 'A1').proctorId, 'T2');
    assert.equal(state.assignments.find(a => a.id === 'A2').proctorId, 'T1');
    assert.equal(state.confirmedAssignments.find(a => a.id === 'A1').proctorId, 'T2');
    assert.equal(state.confirmedAssignments.find(a => a.id === 'A2').proctorId, 'T1');
  });
});
