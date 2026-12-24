import './src/server/load-env.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';
import { getAppState, getAppStateUpdatedAt, saveAppState, getDbStatus, syncSsoPersonnel, mapMasterPersonnelRow, upsertMasterPersonnel, deleteMasterPersonnel, pool } from './src/server/db.js';
import { syncAllPersonnel } from './scripts/sync-sso.js';
import {
  getTelegramLinkStatus,
  createTelegramLinkToken,
  unlinkTelegram,
  createSwapRequestRecord,
  handleSwapRequestAction,
  getSwapRequestForDoc,
  handleSwapDocumentSign,
  clearSwapRequests,
  deleteSwapRequest,
  broadcastScheduleNotifications,
  sendTelegramMessage,
  isTelegramConfigured,
  getPublicBaseUrl,
  startTelegramPolling
} from './src/server/telegram.js';
import {
  ensureCheckinTable,
  getCheckins,
  markCheckin,
  resetSessionCheckins,
  setCheckinSessionOpen,
  broadcastCheckinPrompts,
  notifyEmergencySubstitute
} from './src/server/checkin.js';
import { renderSwapDocSignaturePage } from './src/server/swap-doc-html.js';
import { analyzeWorkloadWithPython } from './src/server/analytics-bridge.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 8080;

// บัญชี Head Admin (สามารถเข้าถึงทุกอย่างและแต่งตั้ง/ถอดถอน Admin ธรรมดาได้)
const HEAD_ADMIN_IDS = new Set(['500284', '100114', '660112230048']);

function isHeadAdminId(id) {
  return HEAD_ADMIN_IDS.has(String(id || '').trim());
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf'
};

function readRequestUtf8Body(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;
    req.on('data', chunk => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        settled = true;
        req.destroy();
        reject(new Error('Request body too large'));
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', err => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

const server = http.createServer(async (req, res) => {
  let reqPath = req.url.split('?')[0];

  // API Route for Database Status Check
  if (reqPath === '/api/db-status') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache, no-store, must-revalidate'
    });
    const status = await getDbStatus();
    res.end(JSON.stringify(status));
    return;
  }

  // API Route for Master Staff Directory (All University Personnel)
  if (reqPath === '/api/master-staff') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache, no-store, must-revalidate'
    });
    try {
      const staffRes = await pool.query('SELECT * FROM master_personnel ORDER BY id ASC');
      res.end(JSON.stringify({
        ok: true,
        count: staffRes.rowCount,
        data: staffRes.rows.map(mapMasterPersonnelRow)
      }));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, error: e.message, data: [] }));
    }
    return;
  }

  // API Route to save/upsert a Master Staff record into PostgreSQL
  if (reqPath === '/api/master-staff/save' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    try {
      const body = await readRequestUtf8Body(req);
      const staff = JSON.parse(body || '{}');
      if (isHeadAdminId(staff.id)) {
        staff.systemRole = 'head_admin';
      }
      await upsertMasterPersonnel(staff);
      res.end(JSON.stringify({ ok: true }));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  // API Route to delete a Master Staff record from PostgreSQL
  if (reqPath === '/api/master-staff/delete' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    try {
      const body = await readRequestUtf8Body(req);
      const { id } = JSON.parse(body || '{}');
      await deleteMasterPersonnel(id);
      res.end(JSON.stringify({ ok: true }));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  // API Route for Real BRU SSO + Admin + Test Teacher Login Authentication
  if (reqPath === '/api/auth/login') {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type'
      });
      res.end();
      return;
    }

    if (req.method === 'POST') {
      try {
        const body = await readRequestUtf8Body(req);
        let parsedBody = {};
        try {
          parsedBody = JSON.parse(body || '{}');
        } catch (parseErr) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({ ok: false, error: 'รูปแบบข้อมูล JSON ไม่ถูกต้อง' }));
          return;
        }
        const { username, password, loginType } = parsedBody || {};
          const cleanUser = String(username || '').trim();
          const cleanPass = String(password || '');

          if (!cleanUser || !cleanPass) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
            res.end(JSON.stringify({ ok: false, error: 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน' }));
            return;
          }

          const stateFile = path.join(__dirname, 'data', 'shared_state.json');

          // 1. บัญชีทดลองอาจารย์ (Test Teacher 1, 2, 3 — ไม่ใช้ชื่ออาจารย์จริงในระบบ)
          const DEMO_TEACHERS = {
            teacher: {
              id: 'TEST_TEACHER_1',
              academicTitle: '',
              firstName: 'Test',
              lastName: 'Teacher 1',
              proctorType: 'faculty',
              level: 'chief',
              department: 'คณะครุศาสตร์ (บัญชีทดลอง)',
              unit: 'คณะครุศาสตร์ (บัญชีทดลอง)',
              subUnit: 'สาขาวิชาคอมพิวเตอร์ศึกษา',
              position: 'อาจารย์ (ทดลอง)',
              email: 'test.teacher1@bru.ac.th',
              phone: '080-000-0001',
              dailyQuota: 2,
              projectQuota: 6,
              availableDates: ['2026-03-27', '2026-03-28', '2026-03-29']
            },
            teacher1: {
              id: 'TEST_TEACHER_1',
              academicTitle: '',
              firstName: 'Test',
              lastName: 'Teacher 1',
              proctorType: 'faculty',
              level: 'chief',
              department: 'คณะครุศาสตร์ (บัญชีทดลอง)',
              unit: 'คณะครุศาสตร์ (บัญชีทดลอง)',
              subUnit: 'สาขาวิชาคอมพิวเตอร์ศึกษา',
              position: 'อาจารย์ (ทดลอง)',
              email: 'test.teacher1@bru.ac.th',
              phone: '080-000-0001',
              dailyQuota: 2,
              projectQuota: 6,
              availableDates: ['2026-03-27', '2026-03-28', '2026-03-29']
            },
            teacher2: {
              id: 'TEST_TEACHER_2',
              academicTitle: '',
              firstName: 'Test',
              lastName: 'Teacher 2',
              proctorType: 'faculty',
              level: 'chief',
              department: 'คณะวิทยาศาสตร์ (บัญชีทดลอง)',
              unit: 'คณะวิทยาศาสตร์ (บัญชีทดลอง)',
              subUnit: 'สาขาวิชาวิทยาการคอมพิวเตอร์',
              position: 'อาจารย์ (ทดลอง)',
              email: 'test.teacher2@bru.ac.th',
              phone: '080-000-0002',
              dailyQuota: 2,
              projectQuota: 6,
              availableDates: ['2026-03-27', '2026-03-28', '2026-03-29']
            },
            teacher3: {
              id: 'TEST_TEACHER_3',
              academicTitle: '',
              firstName: 'Test',
              lastName: 'Teacher 3',
              proctorType: 'faculty',
              level: 'chief',
              department: 'คณะมนุษยศาสตร์และสังคมศาสตร์ (บัญชีทดลอง)',
              unit: 'คณะมนุษยศาสตร์และสังคมศาสตร์ (บัญชีทดลอง)',
              subUnit: 'สาขาวิชาภาษาอังกฤษ',
              position: 'อาจารย์ (ทดลอง)',
              email: 'test.teacher3@bru.ac.th',
              phone: '080-000-0003',
              dailyQuota: 2,
              projectQuota: 6,
              availableDates: ['2026-03-27', '2026-03-28', '2026-03-29']
            }
          };

          const demoKey = cleanUser.toLowerCase();
          if (loginType !== 'admin' && DEMO_TEACHERS[demoKey] && cleanPass === '1234') {
            const demoTeacher = DEMO_TEACHERS[demoKey];
            const displayName = `${demoTeacher.firstName} ${demoTeacher.lastName}`.trim();
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
            res.end(JSON.stringify({
              ok: true,
              userlogin: demoTeacher.id,
              user: {
                id: demoTeacher.id,
                role: 'teacher',
                name: `${displayName} (ทดลอง)`,
                proctorId: demoTeacher.id,
                systemRole: 'proctor',
                isDemo: true
              },
              profile: demoTeacher
            }));
            return;
          }

          // ป้องกันบัญชีนักศึกษาเบื้องต้น (ยกเว้นบัญชี Head Admin ที่ระบุไว้ในระบบ)
          if (/^\d{10,13}$/.test(cleanUser) && !isHeadAdminId(cleanUser)) {
            res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
            res.end(JSON.stringify({
              ok: false,
              error: 'ไม่อนุญาตให้ใช้บัญชีนักศึกษาเข้าสู่ระบบ (สงวนสิทธิ์เฉพาะบุคลากรเท่านั้น)'
            }));
            return;
          }

          // 2. ตรวจสอบตัวตนจริงผ่าน BRU SSO API (https://sso.bru.ac.th/api/login)
          const ssoApiKey = process.env.BRU_SSO_API_KEY || 'bru_qpBjMoQw8n8_wIBgDPUzp7zW3ks0Wyz6QoRZTGWxUlg';
          const ssoRes = await fetch('https://sso.bru.ac.th/api/login', {
            method: 'POST',
            headers: {
              'X-API-Key': ssoApiKey,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ username: cleanUser, password: cleanPass })
          });

          const ssoData = await ssoRes.json();
          if (!ssoRes.ok || !ssoData.ok) {
            res.writeHead(ssoRes.status || 401, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
            res.end(JSON.stringify({ ok: false, error: ssoData.message || 'ชื่อผู้ใช้หรือรหัสผ่าน BRU SSO ไม่ถูกต้อง' }));
            return;
          }

          const ssoId = String(ssoData.data?.userlogin || cleanUser).trim();

          // ตรวจสอบสิทธิ์จากฐานข้อมูลบุคลากรกลาง (master_personnel) และโครงการสอบปัจจุบัน
          let masterProfile = null;
          let poolProfile = null;
          try {
            const masterRes = await pool.query('SELECT * FROM master_personnel WHERE id = $1', [ssoId]);
            if (masterRes.rows.length > 0) {
              masterProfile = mapMasterPersonnelRow(masterRes.rows[0]);
            }
          } catch (e) {}

          try {
            const currentState = await getAppState(stateFile);
            if (currentState) {
              if (Array.isArray(currentState.proctors)) {
                poolProfile = currentState.proctors.find(p => String(p.id) === ssoId) || null;
              }
              if (!masterProfile && Array.isArray(currentState.masterStaff)) {
                masterProfile = currentState.masterStaff.find(p => String(p.id) === ssoId) || null;
              }
            }
          } catch (e) {}

          const matchedProfile = masterProfile
            ? (poolProfile ? { ...masterProfile, ...poolProfile, systemRole: masterProfile.systemRole || poolProfile.systemRole, isActive: masterProfile.isActive !== false } : masterProfile)
            : poolProfile;

          const isHeadAdmin = isHeadAdminId(ssoId) || matchedProfile?.systemRole === 'head_admin';

          // กรณีบัญชี Head Admin เฉพาะระบบที่ไม่ได้อยู่ในรายชื่อบุคลากรคุมสอบ (เช่น ผู้พัฒนาระบบ 660112230048)
          if (!matchedProfile && isHeadAdmin) {
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
            res.end(JSON.stringify({
              ok: true,
              userlogin: ssoId,
              token: ssoData.token,
              user: {
                id: ssoId,
                role: 'admin',
                name: `Head Admin (${ssoId})`,
                proctorId: null,
                systemRole: 'head_admin'
              },
              profile: null
            }));
            return;
          }

          if (!matchedProfile) {
            res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
            res.end(JSON.stringify({
              ok: false,
              error: 'บัญชีนี้ไม่มีรายชื่ออยู่ในฐานข้อมูลบุคลากร (สงวนสิทธิ์เฉพาะอาจารย์และเจ้าหน้าที่เท่านั้น)'
            }));
            return;
          }

          if (matchedProfile.isActive === false) {
            res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
            res.end(JSON.stringify({
              ok: false,
              error: 'บัญชีบุคลากรนี้ถูกปิดใช้งานในระบบ กรุณาติดต่อผู้ดูแลระบบ'
            }));
            return;
          }

          const effectiveSystemRole = isHeadAdmin ? 'head_admin' : (matchedProfile.systemRole || 'proctor');
          const isSystemAdmin = effectiveSystemRole === 'admin' || effectiveSystemRole === 'head_admin';

          if (loginType === 'admin' && !isSystemAdmin) {
            res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
            res.end(JSON.stringify({ ok: false, error: 'บัญชีนี้ไม่มีสิทธิ์ผู้ดูแลระบบ (Admin)' }));
            return;
          }

          const displayName = `${matchedProfile.academicTitle ? matchedProfile.academicTitle + ' ' : ''}${matchedProfile.firstName || ''} ${matchedProfile.lastName || ''}`.trim();

          const assignedRole = loginType === 'admin'
            ? 'admin'
            : (matchedProfile.proctorType === 'staff' ? 'proctor' : 'teacher');

          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({
            ok: true,
            userlogin: ssoId,
            token: ssoData.token,
            user: {
              id: ssoId,
              role: assignedRole,
              name: displayName || ssoId,
              proctorId: assignedRole === 'admin' ? null : (matchedProfile.id || ssoId),
              systemRole: effectiveSystemRole
            },
            profile: matchedProfile
          }));
        } catch (err) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({ ok: false, error: err.message }));
        }
      return;
    }
  }

  // API Route for Telegram Account Linking & Online Swap Requests
  if ((reqPath.startsWith('/api/telegram/') || reqPath.startsWith('/api/swap-requests')) && req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  if (reqPath === '/api/telegram/status') {
    const queryStr = req.url.split('?')[1] || '';
    const params = new URLSearchParams(queryStr);
    const proctorId = params.get('proctorId') || '';
    const status = await getTelegramLinkStatus(pool, proctorId);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache' });
    res.end(JSON.stringify({ ok: true, ...status }));
    return;
  }

  if (reqPath === '/api/telegram/link-token' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    try {
      const body = await readRequestUtf8Body(req);
      const { proctorId } = JSON.parse(body || '{}');
      if (!proctorId) {
        res.end(JSON.stringify({ ok: false, error: 'Missing proctorId' }));
        return;
      }
      const data = await createTelegramLinkToken(pool, proctorId);
      res.end(JSON.stringify({ ok: true, ...data }));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  if (reqPath === '/api/telegram/unlink' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    try {
      const body = await readRequestUtf8Body(req);
      const { proctorId } = JSON.parse(body || '{}');
      await unlinkTelegram(pool, proctorId);
      res.end(JSON.stringify({ ok: true }));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  if (reqPath === '/api/telegram/notify-schedule' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    try {
      const body = await readRequestUtf8Body(req);
      const { sessionId } = JSON.parse(body || '{}');
      const stateFile = path.join(__dirname, 'data', 'shared_state.json');
      const state = await getAppState(stateFile);
      const result = await broadcastScheduleNotifications({
        pool,
        state,
        sessionId: sessionId || 'all'
      });
      res.end(JSON.stringify(result));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  // --- API ระบบเช็คอินวันสอบจริง (Live Exam-Day Check-in) ---
  if (reqPath === '/api/checkins' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache, no-store, must-revalidate'
    });
    try {
      const queryStr = req.url.split('?')[1] || '';
      const params = new URLSearchParams(queryStr);
      const sessionId = params.get('sessionId') || null;
      const result = await getCheckins({ pool, sessionId });
      res.end(JSON.stringify(result));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, checkins: [], error: e.message }));
    }
    return;
  }

  if (reqPath === '/api/checkins/mark' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    try {
      const body = await readRequestUtf8Body(req);
      const payload = JSON.parse(body || '{}');
      const stateFile = path.join(__dirname, 'data', 'shared_state.json');
      const state = await getAppState(stateFile).catch(() => null);
      const result = await markCheckin({
        pool,
        state,
        sessionId: payload.sessionId,
        proctorId: payload.proctorId,
        roomId: payload.roomId || null,
        role: payload.role || null,
        status: payload.status || 'checked_in',
        note: payload.note || '',
        source: payload.source || 'web',
        bypassFlag: Boolean(payload.bypassFlag)
      });
      res.end(JSON.stringify(result));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  if (reqPath === '/api/checkins/reset' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    try {
      const body = await readRequestUtf8Body(req);
      const { sessionId, closeSession } = JSON.parse(body || '{}');
      const result = await resetSessionCheckins({
        pool,
        sessionId: sessionId || 'all',
        closeSession: closeSession !== false
      });
      res.end(JSON.stringify(result));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  if (reqPath === '/api/checkins/session-toggle' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    try {
      const body = await readRequestUtf8Body(req);
      const { sessionId, isOpen } = JSON.parse(body || '{}');
      const result = await setCheckinSessionOpen({
        pool,
        sessionId,
        isOpen: Boolean(isOpen)
      });
      res.end(JSON.stringify(result));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  if (reqPath === '/api/telegram/notify-checkin' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    try {
      const body = await readRequestUtf8Body(req);
      const { sessionId, onlyPending } = JSON.parse(body || '{}');
      const stateFile = path.join(__dirname, 'data', 'shared_state.json');
      const state = await getAppState(stateFile);
      const result = await broadcastCheckinPrompts({
        pool,
        state,
        sessionId,
        onlyPending: onlyPending !== false,
        sendTelegramMessageFn: sendTelegramMessage,
        isTelegramConfiguredFn: isTelegramConfigured,
        publicBaseUrl: getPublicBaseUrl()
      });
      res.end(JSON.stringify(result));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  if (reqPath === '/api/telegram/notify-emergency-replace' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    try {
      const body = await readRequestUtf8Body(req);
      const { sessionId, roomId, role, oldProctorId, newProctorId } = JSON.parse(body || '{}');
      const stateFile = path.join(__dirname, 'data', 'shared_state.json');
      const state = await getAppState(stateFile);
      const result = await notifyEmergencySubstitute({
        pool,
        state,
        sessionId,
        roomId: roomId || null,
        role: role || 'assistant',
        oldProctorId: oldProctorId || null,
        newProctorId,
        sendTelegramMessageFn: sendTelegramMessage,
        isTelegramConfiguredFn: isTelegramConfigured,
        publicBaseUrl: getPublicBaseUrl()
      });
      res.end(JSON.stringify(result));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  if (reqPath === '/api/swap-requests' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache' });
    try {
      const queryStr = req.url.split('?')[1] || '';
      const params = new URLSearchParams(queryStr);
      const proctorId = params.get('proctorId') || '';
      const isAdmin = params.get('admin') === '1';
      const rowsRes = isAdmin
        ? await pool.query('SELECT * FROM swap_requests ORDER BY created_at DESC LIMIT 50')
        : await pool.query(
            'SELECT * FROM swap_requests WHERE requester_id = $1 OR target_id = $1 OR approver_id = $1 ORDER BY created_at DESC LIMIT 50',
            [String(proctorId)]
          );
      res.end(JSON.stringify({ ok: true, requests: rowsRes.rows }));
    } catch (e) {
      res.end(JSON.stringify({ ok: true, requests: [] }));
    }
    return;
  }

  if (reqPath === '/api/swap-requests' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    try {
      const body = await readRequestUtf8Body(req);
      const payload = JSON.parse(body || '{}');
      const requesterId = String(payload.requesterId || '').trim();
      const targetId = String(payload.targetId || '').trim();
      const sessionId = String(payload.sessionId || '').trim();
      if (!requesterId || !targetId || !sessionId) {
        res.end(JSON.stringify({ ok: false, error: 'กรุณาระบุผู้ขอเปลี่ยน ผู้ปฏิบัติหน้าที่แทน และรอบสอบให้ครบถ้วน' }));
        return;
      }
      if (requesterId === targetId) {
        res.end(JSON.stringify({ ok: false, error: 'ไม่สามารถขอเปลี่ยนตัวกับตนเองได้' }));
        return;
      }
      const swapMode = payload.swapMode === 'swap' ? 'swap' : 'replace';
      const targetSessionId = String(payload.targetSessionId || '').trim();
      if (swapMode === 'swap' && !targetSessionId) {
        res.end(JSON.stringify({ ok: false, error: 'กรุณาเลือกรอบคุมสอบของอาจารย์ (B) ที่ต้องการแลกเวรกัน' }));
        return;
      }
      const stateFile = path.join(__dirname, 'data', 'shared_state.json');
      const state = await getAppState(stateFile);
      const reqRecord = await createSwapRequestRecord({
        pool,
        state,
        requesterId,
        targetId,
        sessionId,
        allocationId: payload.allocationId,
        roomId: payload.roomId,
        role: payload.role,
        reason: payload.reason,
        swapMode,
        targetSessionId,
        targetAllocationId: payload.targetAllocationId,
        targetRoomId: payload.targetRoomId,
        targetRole: payload.targetRole,
        signatureA: payload.signatureA || ''
      });
      res.end(JSON.stringify({ ok: true, request: reqRecord }));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  if (reqPath === '/swap-doc' && req.method === 'GET') {
    try {
      const queryStr = req.url.split('?')[1] || '';
      const params = new URLSearchParams(queryStr);
      const id = params.get('id') || '';
      const role = params.get('role') || 'view';
      const token = params.get('token') || '';
      const access = await getSwapRequestForDoc({ pool, requestId: id, role, token });
      if (!access.ok) {
        res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!DOCTYPE html><html lang="th"><body style="font-family:sans-serif;padding:40px;text-align:center;"><h2>⚠️ ${access.error}</h2></body></html>`);
        return;
      }
      const stateFile = path.join(__dirname, 'data', 'shared_state.json');
      const state = await getAppState(stateFile);
      const html = renderSwapDocSignaturePage({ reqRow: access.request, state, role, token });
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(html);
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!DOCTYPE html><html lang="th"><body style="font-family:sans-serif;padding:40px;">เกิดข้อผิดพลาด: ${e.message}</body></html>`);
    }
    return;
  }

  if (reqPath === '/api/swap-requests/clear' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    try {
      const result = await clearSwapRequests(pool);
      res.end(JSON.stringify(result));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  if (reqPath === '/api/swap-requests/delete' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    try {
      const body = await readRequestUtf8Body(req);
      const { id } = JSON.parse(body || '{}');
      const result = await deleteSwapRequest(pool, id);
      res.end(JSON.stringify(result));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  if (reqPath === '/api/swap-requests/sign' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    try {
      const body = await readRequestUtf8Body(req);
      const { requestId, role, token, signatureDataUrl, decline } = JSON.parse(body || '{}');
      const stateFile = path.join(__dirname, 'data', 'shared_state.json');
      const result = await handleSwapDocumentSign({
        pool,
        getAppState,
        stateFile,
        requestId,
        role,
        token,
        signatureDataUrl,
        decline: Boolean(decline)
      });
      res.end(JSON.stringify(result));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  if (reqPath === '/api/swap-requests/action' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    try {
      const body = await readRequestUtf8Body(req);
      const { action, requestId, actorProctorId, isAdmin } = JSON.parse(body || '{}');
      const stateFile = path.join(__dirname, 'data', 'shared_state.json');
      const result = await handleSwapRequestAction({
        action,
        requestId,
        actorProctorId,
        isAdmin: Boolean(isAdmin),
        pool,
        getAppState,
        saveAppState,
        stateFile
      });
      res.end(JSON.stringify(result));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }

  // API Route for Workload Fairness & Statistics (Python Microservice with Node.js Fallback)
  if (reqPath === '/api/analytics/workload' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache' });
    try {
      const stateFile = path.join(__dirname, 'data', 'shared_state.json');
      const state = await getAppState(stateFile);
      const report = await analyzeWorkloadWithPython(state || {});
      res.end(JSON.stringify(report));
    } catch (err) {
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return;
  }

  // API Route for Triggering BRU SSO Sync
  if (reqPath === '/api/sso/sync') {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type'
      });
      res.end();
      return;
    }

    try {
      const result = await syncAllPersonnel();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end(JSON.stringify({ ok: true, ...result }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return;
  }

  // API Route for multi-device state synchronization (PC <-> Mobile)
  if (reqPath === '/api/state') {
    const dataDir = path.join(__dirname, 'data');
    const stateFile = path.join(dataDir, 'shared_state.json');

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Content-Length': '0'
      });
      res.end();
      return;
    }

    if (req.method === 'GET') {
      const urlQuery = req.url.split('?')[1] || '';
      // เช็คการเปลี่ยนแปลงแบบ lightweight (เฉพาะ timestamp จากทั้งไฟล์และ PostgreSQL)
      if (urlQuery.includes('check=1')) {
        let updatedAt = 0;
        if (fs.existsSync(stateFile)) {
          try {
            const stat = fs.statSync(stateFile);
            updatedAt = Math.round(stat.mtimeMs);
          } catch (e) {}
        }
        try {
          const dbTs = await getAppStateUpdatedAt();
          if (dbTs > updatedAt) updatedAt = dbTs;
        } catch (e) {}
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-cache, no-store, must-revalidate'
        });
        res.end(JSON.stringify({ updatedAt }));
        return;
      }

      try {
        const stateObj = await getAppState(stateFile);
        if (stateObj) {
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Access-Control-Allow-Origin': '*',
            'Cache-Control': 'no-cache, no-store, must-revalidate'
          });
          res.end(JSON.stringify(stateObj));
          return;
        } else {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({ error: 'State not found' }));
          return;
        }
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
        res.end(JSON.stringify({ error: 'Failed to read shared state' }));
        return;
      }
    }

    if (req.method === 'POST') {
      try {
        const body = await readRequestUtf8Body(req, 25 * 1024 * 1024);
        const parsed = JSON.parse(body);
        if (!fs.existsSync(dataDir)) {
          fs.mkdirSync(dataDir, { recursive: true });
        }
        const saveResult = await saveAppState(parsed, stateFile);
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*'
        });
        res.end(JSON.stringify({ success: true, updatedAt: parsed.updatedAt, ...saveResult }));
      } catch (e) {
        res.writeHead(400, {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*'
        });
        res.end(JSON.stringify({ error: 'Invalid JSON state' }));
      }
      return;
    }
  }

  if (reqPath === '/' || reqPath === '') {
    reqPath = '/index.html';
  }

  // ป้องกัน Directory Traversal และ Escape HTML ในหน้า 404
  const escapeHtml = (val) => String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const resolvedRoot = path.resolve(__dirname);
  const relPath = String(reqPath || '/').replace(/^[/\\]+/, '');
  const filePath = path.resolve(resolvedRoot, relPath);
  if (filePath !== resolvedRoot && !filePath.startsWith(resolvedRoot + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<h3>404 Not Found: ${escapeHtml(reqPath)}</h3><p><a href="/">กลับหน้าระบบจัดห้องคุมสอบ กพ. และคุรุสภา</a></p>`);
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    res.writeHead(200, {
      'Content-Type': contentType,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache, no-store, must-revalidate'
    });

    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  });
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    const nextPort = Number(PORT) + 1;
    console.log(`⚠️ พอร์ต ${PORT} กำลังถูกใช้งาน กำลังสลับไปพอร์ต ${nextPort}...`);
    server.listen(nextPort);
  } else {
    console.error('Server error:', err);
  }
});

server.listen(PORT, () => {
  const actualPort = server.address().port;
  const url = `http://localhost:${actualPort}/`;

  // ค้นหา Local IP สำหรับเปิดบนโทรศัพท์มือถือผ่าน Wi-Fi
  const networkInterfaces = os.networkInterfaces();
  const mobileIps = [];
  for (const interfaceName of Object.keys(networkInterfaces)) {
    for (const net of networkInterfaces[interfaceName]) {
      if (net.family === 'IPv4' && !net.internal) {
        mobileIps.push(net.address);
      }
    }
  }

  console.log('============================================================');
  console.log('🎓 ระบบจัดห้องคุมสอบ กพ. และคุรุสภา (มหาวิทยาลัยราชภัฏบุรีรัมย์)');
  console.log(`💻 สำหรับคอมพิวเตอร์เครื่องนี้: ${url}`);
  if (mobileIps.length > 0) {
    console.log('------------------------------------------------------------');
    console.log('📱 สำหรับเปิดดูในโทรศัพท์มือถือ (เชื่อมต่อ Wi-Fi วงเดียวกัน):');
    mobileIps.forEach(ip => {
      console.log(`   👉 http://${ip}:${actualPort}/`);
    });
    console.log('💡 วิธีเปิดในมือถือ: เชื่อมต่อ Wi-Fi เดียวกัน แล้วเปิดเบราว์เซอร์พิมพ์ URL ด้านบน');
  }
  console.log('------------------------------------------------------------');
  if (process.argv.includes('--open')) {
    console.log('💡 กำลังเปิดหน้าเว็บในเบราว์เซอร์ให้อัตโนมัติ... (กด Ctrl+C เพื่อหยุด)');
    console.log('============================================================\n');
    try {
      exec(`start ${url}`);
    } catch (e) {}
  } else {
    console.log(`💡 เปิดหรือรีเฟรชหน้าเว็บได้ที่ ${url} (กด Ctrl+C เพื่อหยุด)`);
    console.log('============================================================\n');
  }

  // ตรวจสอบ/สร้างตาราง exam_checkins ใน PostgreSQL อัตโนมัติ
  ensureCheckinTable(pool).catch(() => {});

  // เริ่ม Telegram Long Polling (ทำงานอัตโนมัติเมื่อตั้งค่า TELEGRAM_BOT_TOKEN ใน .env)
  startTelegramPolling({
    pool,
    getAppState,
    saveAppState,
    stateFile: path.join(__dirname, 'data', 'shared_state.json')
  });
});

