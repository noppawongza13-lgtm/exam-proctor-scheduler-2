import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { computeWorkloadAnalyticsFallback, analyzeWorkloadWithPython } from '../src/server/analytics-bridge.js';

describe('M11: Polyglot Python Analytics & Node Fallback Parity', () => {
  const sampleState = {
    proctors: [
      { id: 'P1', firstName: 'สมชาย', lastName: 'ใจดี', isActive: true, projectQuota: 6 },
      { id: 'P2', firstName: 'สมหญิง', lastName: 'รักเรียน', isActive: true, projectQuota: 6 },
      { id: 'P3', firstName: 'ไม่พร้อม', lastName: 'ลาออก', isActive: false, projectQuota: 6 }
    ],
    sessions: [
      { id: 'S01', name: 'รอบเช้า' },
      { id: 'S02', name: 'รอบบ่าย' }
    ],
    allocations: [
      { id: 'AL1', sessionId: 'S01', requiredProctors: 2 },
      { id: 'AL2', sessionId: 'S02', requiredProctors: 2 }
    ],
    assignments: [
      { id: 'A1', sessionId: 'S01', allocationId: 'AL1', proctorId: 'P1', role: 'chief' },
      { id: 'A2', sessionId: 'S01', allocationId: 'AL1', proctorId: 'P2', role: 'assistant' },
      { id: 'A3', sessionId: 'S02', allocationId: 'AL2', proctorId: 'P1', role: 'chief' }
    ]
  };

  it('Node fallback คำนวณ Fairness Index และสถิติได้ถูกต้องเมื่อ Python service ปิดอยู่', async () => {
    const res = await analyzeWorkloadWithPython(sampleState, {
      pythonUrl: 'http://127.0.0.1:59999',
      timeoutMs: 150
    });
    assert.equal(res.ok, true);
    assert.equal(res.engine, 'node-fallback');
    assert.equal(res.activeProctors, 2);
    assert.equal(res.totalAssignments, 3);
    assert.equal(res.workloadStats.min, 1);
    assert.equal(res.workloadStats.max, 2);
    assert.equal(res.fairnessIndex, 0.9);
    assert.equal(res.overQuotaCount, 0);
    assert.equal(res.sessionSummary.length, 2);
  });

  it('Python Analytics Service คำนวณผลลัพธ์ตรงกับ Node.js 100%', () => {
    const nodeRes = computeWorkloadAnalyticsFallback(sampleState);
    const pyStdout = execFileSync('python', ['services/python_analytics/app.py', '--stdin'], {
      input: JSON.stringify(sampleState),
      encoding: 'utf8'
    });
    const pyRes = JSON.parse(pyStdout);

    assert.equal(pyRes.ok, true);
    assert.match(pyRes.engine, /^python-3\./);
    assert.equal(pyRes.fairnessIndex, nodeRes.fairnessIndex);
    assert.deepEqual(pyRes.workloadStats, nodeRes.workloadStats);
    assert.equal(pyRes.totalAssignments, nodeRes.totalAssignments);
    assert.equal(pyRes.activeProctors, nodeRes.activeProctors);
    assert.deepEqual(pyRes.sessionSummary, nodeRes.sessionSummary);
  });
});
