/**
 * ระบบเช็คอินวันสอบจริง (Live Exam-Day Check-in Service)
 * รองรับ PostgreSQL (ตาราง exam_checkins) + JSON fallback (data/checkins.json)
 * และเชื่อมแจ้งเตือน + ปุ่มกดรายงานตัวผ่าน Telegram Bot อัตโนมัติ
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_CHECKIN_FILE = path.join(__dirname, '..', '..', 'data', 'checkins.json');

const VALID_STATUSES = new Set(['checked_in', 'late', 'incident']);

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatRoleLabel(role) {
  if (role === 'chief') return 'หัวหน้าห้องสอบ';
  if (role === 'reserve') return 'ผู้คุมสำรอง';
  return 'ผู้ช่วยคุมสอบ';
}

function formatName(proctor, fallbackId) {
  if (!proctor) return String(fallbackId || '-');
  const title = proctor.academicTitle ? String(proctor.academicTitle).trim() : '';
  const fn = String(proctor.firstName || '').trim();
  const ln = String(proctor.lastName || '').trim();
  const full = `${title}${title && !title.endsWith('.') ? '' : ''}${fn} ${ln}`.trim();
  return full || String(fallbackId || '-');
}

function formatThaiTimeHHMM(isoOrDate) {
  try {
    const d = isoOrDate ? new Date(isoOrDate) : new Date();
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Bangkok'
    });
  } catch (e) {
    return '';
  }
}

function formatThaiDateShort(dateStr) {
  if (!dateStr) return '-';
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return String(dateStr);
    const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear() + 543}`;
  } catch (e) {
    return String(dateStr);
  }
}

export function isExamDayCheckinEnabled(state) {
  return state?.settings?.features?.enableExamDayCheckin !== false;
}

function normalizeRow(row) {
  if (!row) return null;
  const sessionId = String(row.session_id ?? row.sessionId ?? '');
  const proctorId = String(row.proctor_id ?? row.proctorId ?? '');
  const roomId = row.room_id ?? row.roomId ?? null;
  const role = row.role ?? null;
  const status = String(row.status || 'checked_in');
  const note = String(row.note || '');
  const source = String(row.source || 'web');
  const checkedInAt = row.checked_in_at
    ? new Date(row.checked_in_at).toISOString()
    : (row.checkedInAt || new Date().toISOString());
  const updatedAt = row.updated_at
    ? new Date(row.updated_at).toISOString()
    : (row.updatedAt || checkedInAt);
  return {
    sessionId,
    proctorId,
    roomId,
    role,
    status,
    note,
    source,
    checkedInAt,
    updatedAt
  };
}

function readFallbackList(fallbackFile = DEFAULT_CHECKIN_FILE) {
  try {
    if (!fs.existsSync(fallbackFile)) return [];
    const raw = fs.readFileSync(fallbackFile, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizeRow).filter(Boolean) : [];
  } catch (e) {
    return [];
  }
}

function writeFallbackList(list, fallbackFile = DEFAULT_CHECKIN_FILE) {
  try {
    const dir = path.dirname(fallbackFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(fallbackFile, JSON.stringify(list, null, 2), 'utf8');
  } catch (e) {}
}

function getSessionsFallbackFile(fallbackFile = DEFAULT_CHECKIN_FILE) {
  return String(fallbackFile).replace(/\.json$/i, '_sessions.json');
}

function readFallbackOpenSessions(fallbackFile = DEFAULT_CHECKIN_FILE) {
  try {
    const sf = getSessionsFallbackFile(fallbackFile);
    if (!fs.existsSync(sf)) return [];
    const parsed = JSON.parse(fs.readFileSync(sf, 'utf8'));
    return Array.isArray(parsed) ? Array.from(new Set(parsed.map(x => String(x).trim()).filter(Boolean))) : [];
  } catch (e) {
    return [];
  }
}

function writeFallbackOpenSessions(list, fallbackFile = DEFAULT_CHECKIN_FILE) {
  try {
    const sf = getSessionsFallbackFile(fallbackFile);
    const dir = path.dirname(sf);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const uniq = Array.from(new Set((list || []).map(x => String(x).trim()).filter(Boolean)));
    fs.writeFileSync(sf, JSON.stringify(uniq, null, 2), 'utf8');
  } catch (e) {}
}

export async function ensureCheckinTable(pool) {
  if (!pool) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS exam_checkins (
      session_id VARCHAR(80) NOT NULL,
      proctor_id VARCHAR(50) NOT NULL,
      room_id VARCHAR(80),
      role VARCHAR(40),
      status VARCHAR(30) NOT NULL DEFAULT 'checked_in',
      note TEXT DEFAULT '',
      source VARCHAR(30) NOT NULL DEFAULT 'web',
      checked_in_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (session_id, proctor_id)
    );
    CREATE INDEX IF NOT EXISTS idx_exam_checkins_session ON exam_checkins(session_id);
    CREATE TABLE IF NOT EXISTS exam_checkin_sessions (
      session_id VARCHAR(80) PRIMARY KEY,
      is_open BOOLEAN NOT NULL DEFAULT TRUE,
      opened_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
}

export async function getOpenCheckinSessions({ pool, fallbackFile = DEFAULT_CHECKIN_FILE } = {}) {
  if (pool) {
    try {
      const res = await pool.query('SELECT session_id FROM exam_checkin_sessions WHERE is_open = TRUE ORDER BY session_id ASC');
      return res.rows.map(r => String(r.session_id));
    } catch (e) {
      // fallback below
    }
  }
  return readFallbackOpenSessions(fallbackFile);
}

export async function setCheckinSessionOpen({ pool, sessionId, isOpen = true, fallbackFile = DEFAULT_CHECKIN_FILE } = {}) {
  const sid = String(sessionId || '').trim();
  if (!sid) return { ok: false, error: 'กรุณาระบุรอบสอบ' };
  const openFlag = Boolean(isOpen);

  if (pool) {
    try {
      if (sid === 'all' && !openFlag) {
        await pool.query('UPDATE exam_checkin_sessions SET is_open = FALSE, updated_at = NOW()');
      } else {
        await pool.query(
          `INSERT INTO exam_checkin_sessions (session_id, is_open, opened_at, updated_at)
           VALUES ($1, $2, NOW(), NOW())
           ON CONFLICT (session_id) DO UPDATE SET is_open = EXCLUDED.is_open, updated_at = NOW()`,
          [sid, openFlag]
        );
      }
      const openSessions = await getOpenCheckinSessions({ pool, fallbackFile });
      return { ok: true, sessionId: sid, isOpen: openFlag, openSessions, storage: 'postgres' };
    } catch (e) {
      // fallback below
    }
  }

  let cur = readFallbackOpenSessions(fallbackFile);
  if (sid === 'all' && !openFlag) {
    cur = [];
  } else if (openFlag) {
    if (!cur.includes(sid)) cur.push(sid);
  } else {
    cur = cur.filter(x => x !== sid);
  }
  writeFallbackOpenSessions(cur, fallbackFile);
  return { ok: true, sessionId: sid, isOpen: openFlag, openSessions: cur, storage: 'json' };
}

export async function getCheckins({ pool, sessionId = null, fallbackFile = DEFAULT_CHECKIN_FILE } = {}) {
  const sid = sessionId && sessionId !== 'all' ? String(sessionId).trim() : null;
  const openSessions = await getOpenCheckinSessions({ pool, fallbackFile });
  if (pool) {
    try {
      const res = sid
        ? await pool.query(
            'SELECT * FROM exam_checkins WHERE session_id = $1 ORDER BY updated_at DESC',
            [sid]
          )
        : await pool.query('SELECT * FROM exam_checkins ORDER BY updated_at DESC');
      return { ok: true, checkins: res.rows.map(normalizeRow).filter(Boolean), openSessions, storage: 'postgres' };
    } catch (e) {
      // Fallback to JSON file if PostgreSQL is temporarily unavailable
    }
  }
  const all = readFallbackList(fallbackFile);
  const filtered = sid ? all.filter(c => c.sessionId === sid) : all;
  return { ok: true, checkins: filtered, openSessions, storage: 'json' };
}

export async function markCheckin({
  pool,
  state = null,
  sessionId,
  proctorId,
  roomId = null,
  role = null,
  status = 'checked_in',
  note = '',
  source = 'web',
  bypassFlag = false,
  fallbackFile = DEFAULT_CHECKIN_FILE
} = {}) {
  if (!bypassFlag && state && !isExamDayCheckinEnabled(state)) {
    return {
      ok: false,
      disabled: true,
      error: 'ระบบเช็คอินวันสอบจริงถูกปิดใช้งานอยู่ (สามารถเปิดได้ที่หน้าตั้งค่าระบบ)'
    };
  }

  const sid = String(sessionId || '').trim();
  const pid = String(proctorId || '').trim();
  if (!sid || !pid) {
    return { ok: false, error: 'กรุณาระบุรอบสอบและรหัสผู้คุมสอบ' };
  }

  const normalizedStatus = String(status || 'checked_in').trim().toLowerCase();

  // Clear / Undo check-in
  if (normalizedStatus === 'clear' || normalizedStatus === 'pending' || normalizedStatus === 'none') {
    if (pool) {
      try {
        await pool.query(
          'DELETE FROM exam_checkins WHERE session_id = $1 AND proctor_id = $2',
          [sid, pid]
        );
        return { ok: true, cleared: true, sessionId: sid, proctorId: pid, storage: 'postgres' };
      } catch (e) {
        // fallback below
      }
    }
    const list = readFallbackList(fallbackFile).filter(c => !(c.sessionId === sid && c.proctorId === pid));
    writeFallbackList(list, fallbackFile);
    return { ok: true, cleared: true, sessionId: sid, proctorId: pid, storage: 'json' };
  }

  const finalStatus = VALID_STATUSES.has(normalizedStatus) ? normalizedStatus : 'checked_in';
  const cleanNote = String(note || '').slice(0, 400);
  const cleanSource = ['web', 'telegram', 'admin'].includes(String(source)) ? String(source) : 'web';
  const nowIso = new Date().toISOString();

  if (pool) {
    try {
      const res = await pool.query(
        `INSERT INTO exam_checkins (session_id, proctor_id, room_id, role, status, note, source, checked_in_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
         ON CONFLICT (session_id, proctor_id) DO UPDATE SET
           room_id = COALESCE(EXCLUDED.room_id, exam_checkins.room_id),
           role = COALESCE(EXCLUDED.role, exam_checkins.role),
           status = EXCLUDED.status,
           note = EXCLUDED.note,
           source = EXCLUDED.source,
           checked_in_at = CASE WHEN EXCLUDED.status = 'checked_in' THEN NOW() ELSE exam_checkins.checked_in_at END,
           updated_at = NOW()
         RETURNING *`,
        [sid, pid, roomId || null, role || null, finalStatus, cleanNote, cleanSource]
      );
      return { ok: true, checkin: normalizeRow(res.rows[0]), storage: 'postgres' };
    } catch (e) {
      // fallback below
    }
  }

  const list = readFallbackList(fallbackFile);
  const idx = list.findIndex(c => c.sessionId === sid && c.proctorId === pid);
  const record = normalizeRow({
    sessionId: sid,
    proctorId: pid,
    roomId: roomId || (idx >= 0 ? list[idx].roomId : null),
    role: role || (idx >= 0 ? list[idx].role : null),
    status: finalStatus,
    note: cleanNote,
    source: cleanSource,
    checkedInAt: finalStatus === 'checked_in' ? nowIso : (idx >= 0 ? list[idx].checkedInAt : nowIso),
    updatedAt: nowIso
  });
  if (idx >= 0) list[idx] = record;
  else list.unshift(record);
  writeFallbackList(list, fallbackFile);
  return { ok: true, checkin: record, storage: 'json' };
}

export async function resetSessionCheckins({ pool, sessionId = 'all', closeSession = true, fallbackFile = DEFAULT_CHECKIN_FILE } = {}) {
  const sid = String(sessionId || 'all').trim();
  let deletedCount = 0;
  let storage = 'json';
  if (pool) {
    try {
      const res = sid === 'all'
        ? await pool.query('DELETE FROM exam_checkins')
        : await pool.query('DELETE FROM exam_checkins WHERE session_id = $1', [sid]);
      deletedCount = res.rowCount || 0;
      storage = 'postgres';
    } catch (e) {
      const all = readFallbackList(fallbackFile);
      const kept = sid === 'all' ? [] : all.filter(c => c.sessionId !== sid);
      deletedCount = all.length - kept.length;
      writeFallbackList(kept, fallbackFile);
    }
  } else {
    const all = readFallbackList(fallbackFile);
    const kept = sid === 'all' ? [] : all.filter(c => c.sessionId !== sid);
    deletedCount = all.length - kept.length;
    writeFallbackList(kept, fallbackFile);
  }

  let openSessions = [];
  if (closeSession) {
    const closed = await setCheckinSessionOpen({ pool, sessionId: sid, isOpen: false, fallbackFile });
    openSessions = closed.openSessions || [];
  } else {
    openSessions = await getOpenCheckinSessions({ pool, fallbackFile });
  }
  return { ok: true, deletedCount, sessionId: sid, openSessions, storage };
}

export function parseCheckinCallbackData(cbData) {
  const raw = String(cbData || '').trim();
  if (!raw.startsWith('checkin_')) return null;
  const parts = raw.split(':');
  if (parts.length < 3) return null;
  const action = parts[0];
  const sessionId = parts[1];
  const proctorId = parts.slice(2).join(':');
  if (!['checkin_ok', 'checkin_late'].includes(action) || !sessionId || !proctorId) {
    return null;
  }
  return { action, sessionId, proctorId };
}

export async function broadcastCheckinPrompts({
  pool,
  state,
  sessionId,
  onlyPending = true,
  sendTelegramMessageFn,
  isTelegramConfiguredFn,
  publicBaseUrl = '',
  fallbackFile = DEFAULT_CHECKIN_FILE
} = {}) {
  if (!isExamDayCheckinEnabled(state)) {
    return {
      ok: false,
      disabled: true,
      error: 'ระบบเช็คอินวันสอบจริงถูกปิดใช้งานอยู่ กรุณาเปิดใช้งานในหน้าตั้งค่าระบบก่อนส่งแจ้งเตือน'
    };
  }

  const configured = typeof isTelegramConfiguredFn === 'function' ? Boolean(isTelegramConfiguredFn()) : false;
  const sid = String(sessionId || '').trim();
  if (!sid) {
    return { ok: false, error: 'กรุณาเลือกรอบสอบที่ต้องการส่งแจ้งเตือนเช็คอิน' };
  }

  // เปิดรับเช็คอินสำหรับรอบสอบนี้บนหน้าเว็บอาจารย์โดยอัตโนมัติทันทีที่แอดมินสั่งแจ้งเตือน
  const openedRes = await setCheckinSessionOpen({ pool, sessionId: sid, isOpen: true, fallbackFile });
  const openSessions = openedRes.openSessions || [sid];

  const proctors = Array.isArray(state?.proctors) ? state.proctors : [];
  const sessions = Array.isArray(state?.sessions) ? state.sessions : [];
  const rooms = Array.isArray(state?.rooms) ? state.rooms : [];
  const rawAssigns = (Array.isArray(state?.assignments) && state.assignments.length > 0)
    ? state.assignments
    : (Array.isArray(state?.confirmedAssignments) ? state.confirmedAssignments : []);

  const session = sessions.find(s => String(s.id) === sid);
  const sessionAssigns = rawAssigns.filter(a => String(a.sessionId) === sid);

  const proctorMap = new Map(proctors.map(p => [String(p.id), p]));
  const roomMap = new Map(rooms.map(r => [String(r.id), r]));

  // ดึงรายการที่เช็คอินแล้วเพื่อไม่ส่งซ้ำให้คนที่รายงานตัวแล้ว (เมื่อ onlyPending = true)
  const existingRes = await getCheckins({ pool, sessionId: sid, fallbackFile });
  const checkedInSet = new Set(
    (existingRes.checkins || [])
      .filter(c => c.status === 'checked_in')
      .map(c => String(c.proctorId))
  );

  // ดึง telegram_links
  const linkMap = new Map();
  if (pool) {
    try {
      const linkRes = await pool.query('SELECT proctor_id, chat_id FROM telegram_links');
      for (const row of linkRes.rows) {
        linkMap.set(String(row.proctor_id), String(row.chat_id));
      }
    } catch (e) {}
  }

  const sentList = [];
  const skippedCheckedInList = [];
  const unlinkedList = [];
  const failedList = [];

  // Deduplicate by proctorId per session
  const uniqueAssignByProctor = new Map();
  for (const a of sessionAssigns) {
    const pid = String(a.proctorId || '').trim();
    if (pid && !uniqueAssignByProctor.has(pid)) {
      uniqueAssignByProctor.set(pid, a);
    }
  }

  const sessionTitle = session?.name || sid;
  const dateLabel = formatThaiDateShort(session?.date);
  const timeRange = (session?.startTime && session?.endTime)
    ? `${formatThaiTimeHHMM(session.startTime)}–${formatThaiTimeHHMM(session.endTime)} น.`
    : '';

  for (const [pid, a] of uniqueAssignByProctor.entries()) {
    const p = proctorMap.get(pid);
    const fullName = formatName(p, pid);
    const room = roomMap.get(String(a.roomId || ''));
    const roomLabel = room ? (room.roomCode || room.name || room.id) : (a.role === 'reserve' ? 'กองอำนวยการ (สำรอง)' : (a.roomId || '-'));
    const floorLabel = room?.floor ? ` (ชั้น ${room.floor})` : '';
    const roleLabel = formatRoleLabel(a.role);

    if (onlyPending && checkedInSet.has(pid)) {
      skippedCheckedInList.push({ id: pid, name: fullName, room: roomLabel });
      continue;
    }

    const chatId = linkMap.get(pid);
    if (!chatId) {
      unlinkedList.push({ id: pid, name: fullName, room: roomLabel });
      continue;
    }

    if (!configured || typeof sendTelegramMessageFn !== 'function') {
      failedList.push({ id: pid, name: fullName, reason: 'ยังไม่ได้ตั้งค่า TELEGRAM_BOT_TOKEN' });
      continue;
    }

    const msgLines = [
      `<b>📍 เรียกเช็คอินรายงานตัววันสอบจริง (ETMS)</b>`,
      `เรียน <b>${escapeHtml(fullName)}</b>`,
      '',
      `🗓 <b>${escapeHtml(sessionTitle)}</b> (${escapeHtml(dateLabel)}${timeRange ? ` • ${escapeHtml(timeRange)}` : ''})`,
      `🚪 ห้องสอบ: <b>${escapeHtml(roomLabel)}${escapeHtml(floorLabel)}</b>`,
      `👤 หน้าที่: <b>${escapeHtml(roleLabel)}</b>`,
      '',
      `กรุณากดปุ่มด้านล่างเพื่อรายงานตัวเมื่อถึงหน้าห้องสอบ (หรือแจ้งกรณีที่กำลังเดินทาง):`
    ];
    if (publicBaseUrl) {
      msgLines.push(`<a href="${escapeHtml(publicBaseUrl)}">เปิดระบบ ETMS บนเว็บ</a>`);
    }

    const keyboard = [
      [{ text: '✅ รายงานตัวถึงห้องสอบแล้ว', callback_data: `checkin_ok:${sid}:${pid}` }],
      [{ text: '🕒 กำลังเดินทาง', callback_data: `checkin_late:${sid}:${pid}` }]
    ];

    const sendRes = await sendTelegramMessageFn(chatId, msgLines.join('\n'), keyboard);
    if (sendRes?.ok) {
      sentList.push({ id: pid, name: fullName, room: roomLabel });
    } else {
      failedList.push({ id: pid, name: fullName, reason: sendRes?.description || sendRes?.error || 'ส่งไม่สำเร็จ' });
    }
  }

  return {
    ok: true,
    configured,
    sessionId: sid,
    sessionName: sessionTitle,
    openSessions,
    totalAssigned: uniqueAssignByProctor.size,
    sentCount: sentList.length,
    skippedCheckedInCount: skippedCheckedInList.length,
    unlinkedCount: unlinkedList.length,
    failedCount: failedList.length,
    sentList,
    skippedCheckedInList,
    unlinkedList,
    failedList
  };
}

export async function handleTelegramCheckinCallback({
  pool,
  getAppState,
  stateFile,
  cbData,
  fromChatId,
  fallbackFile = DEFAULT_CHECKIN_FILE
} = {}) {
  const parsed = parseCheckinCallbackData(cbData);
  if (!parsed) {
    return { ok: false, matched: false };
  }

  const { action, sessionId, proctorId } = parsed;
  const state = typeof getAppState === 'function'
    ? await getAppState(stateFile).catch(() => null)
    : null;

  if (state && !isExamDayCheckinEnabled(state)) {
    return {
      ok: false,
      matched: true,
      disabled: true,
      clearButtons: true,
      toastText: 'ระบบเช็คอินวันสอบจริงถูกปิดใช้งานอยู่',
      notifyText: 'ℹ️ ขณะนี้ผู้ดูแลระบบได้ปิดโหมดเช็คอินวันสอบจริงไว้ชั่วคราวครับ'
    };
  }

  // ตรวจสอบสิทธิ์เจ้าของ chat_id (ถ้ามีข้อมูลใน telegram_links)
  if (pool && fromChatId) {
    try {
      const linkRes = await pool.query(
        'SELECT chat_id FROM telegram_links WHERE proctor_id = $1',
        [String(proctorId)]
      );
      if (linkRes.rows.length > 0 && String(linkRes.rows[0].chat_id) !== String(fromChatId)) {
        return {
          ok: false,
          matched: true,
          toastText: 'บัญชี Telegram นี้ไม่ตรงกับเจ้าของรายการเช็คอิน'
        };
      }
    } catch (e) {}
  }

  const rawAssigns = (Array.isArray(state?.assignments) && state.assignments.length > 0)
    ? state.assignments
    : (Array.isArray(state?.confirmedAssignments) ? state.confirmedAssignments : []);
  const assign = rawAssigns.find(a => String(a.sessionId) === sessionId && String(a.proctorId) === proctorId) || null;
  const proctor = (state?.proctors || []).find(p => String(p.id) === proctorId) || null;
  const session = (state?.sessions || []).find(s => String(s.id) === sessionId) || null;
  const room = assign ? (state?.rooms || []).find(r => String(r.id) === String(assign.roomId)) : null;

  const nextStatus = action === 'checkin_late' ? 'late' : 'checked_in';
  const noteText = nextStatus === 'late' ? 'กำลังเดินทาง (แจ้งผ่าน Telegram)' : 'รายงานตัวผ่าน Telegram';

  const saved = await markCheckin({
    pool,
    state,
    sessionId,
    proctorId,
    roomId: assign?.roomId || null,
    role: assign?.role || null,
    status: nextStatus,
    note: noteText,
    source: 'telegram',
    fallbackFile
  });

  if (!saved.ok) {
    return {
      ok: false,
      matched: true,
      toastText: saved.error || 'บันทึกเช็คอินไม่สำเร็จ'
    };
  }

  const fullName = formatName(proctor, proctorId);
  const roomLabel = room ? (room.roomCode || room.name || room.id) : (assign?.role === 'reserve' ? 'กองอำนวยการ (สำรอง)' : (assign?.roomId || '-'));
  const sessionLabel = session?.name || sessionId;
  const timeStr = formatThaiTimeHHMM(saved.checkin?.updatedAt || new Date());

  if (nextStatus === 'late') {
    return {
      ok: true,
      matched: true,
      clearButtons: false,
      status: 'late',
      toastText: `บันทึกสถานะ "กำลังเดินทาง" เวลา ${timeStr} น. แล้ว`,
      notifyText: `🕒 <b>รับทราบครับ (${escapeHtml(timeStr)} น.)</b>\n<b>${escapeHtml(fullName)}</b> • ${escapeHtml(sessionLabel)} • ห้อง ${escapeHtml(roomLabel)}\nระบบแจ้งสถานะ <b>กำลังเดินทาง</b> บนกระดานศูนย์สอบแล้ว เมื่อถึงห้องสอบสามารถกดปุ่ม <b>✅ รายงานตัวถึงห้องสอบแล้ว</b> ด้านบนซ้ำได้เลยครับ`
    };
  }

  return {
    ok: true,
    matched: true,
    clearButtons: true,
    status: 'checked_in',
    toastText: `รายงานตัวสำเร็จ เวลา ${timeStr} น.`,
    notifyText: `✅ <b>บันทึกรายงานตัวเรียบร้อยแล้ว (${escapeHtml(timeStr)} น.)</b>\n<b>${escapeHtml(fullName)}</b>\n🗓 ${escapeHtml(sessionLabel)} • ห้อง <b>${escapeHtml(roomLabel)}</b>\nสถานะบนกระดานผู้ดูแลระบบเปลี่ยนเป็นสีเขียวพร้อมสอบเรียบร้อยครับ`
  };
}

export async function notifyEmergencySubstitute({
  pool,
  state,
  sessionId,
  roomId = null,
  role = 'assistant',
  oldProctorId = null,
  newProctorId,
  sendTelegramMessageFn,
  isTelegramConfiguredFn,
  publicBaseUrl = '',
  fallbackFile = DEFAULT_CHECKIN_FILE
} = {}) {
  if (!isExamDayCheckinEnabled(state)) {
    return {
      ok: false,
      disabled: true,
      error: 'ระบบเช็คอินวันสอบจริงถูกปิดใช้งานอยู่ (ไม่ส่งแจ้งเตือนฉุกเฉิน)'
    };
  }

  const sid = String(sessionId || '').trim();
  const newPid = String(newProctorId || '').trim();
  const oldPid = oldProctorId ? String(oldProctorId).trim() : '';
  if (!sid || !newPid) {
    return { ok: false, error: 'กรุณาระบุรอบสอบและรหัสผู้คุมคนใหม่' };
  }

  // ล้างสถานะเช็คอินเดิมของผู้คุมคนเก่าในรอบนี้ (ถ้ามีและไม่ใช่คนเดียวกัน)
  let oldCleared = false;
  if (oldPid && oldPid !== newPid) {
    const clr = await markCheckin({
      pool,
      state,
      sessionId: sid,
      proctorId: oldPid,
      status: 'clear',
      bypassFlag: true,
      fallbackFile
    });
    oldCleared = Boolean(clr?.ok);
  }

  const configured = typeof isTelegramConfiguredFn === 'function' ? Boolean(isTelegramConfiguredFn()) : false;
  const proctors = Array.isArray(state?.proctors) ? state.proctors : [];
  const sessions = Array.isArray(state?.sessions) ? state.sessions : [];
  const rooms = Array.isArray(state?.rooms) ? state.rooms : [];

  const session = sessions.find(s => String(s.id) === sid) || null;
  const room = roomId ? (rooms.find(r => String(r.id) === String(roomId)) || null) : null;
  const newProctor = proctors.find(p => String(p.id) === newPid) || null;
  const oldProctor = oldPid ? (proctors.find(p => String(p.id) === oldPid) || null) : null;

  const sessionTitle = session?.name || sid;
  const dateLabel = formatThaiDateShort(session?.date);
  const timeRange = (session?.startTime && session?.endTime)
    ? `${formatThaiTimeHHMM(session.startTime)}–${formatThaiTimeHHMM(session.endTime)} น.`
    : '';
  const roomLabel = room ? (room.roomCode || room.name || room.id) : (role === 'reserve' ? 'กองอำนวยการ (สำรอง)' : (roomId || '-'));
  const floorLabel = room?.floor ? ` (ชั้น ${room.floor})` : '';
  const roleLabel = formatRoleLabel(role);
  const newFullName = formatName(newProctor, newPid);
  const oldFullName = oldPid ? formatName(oldProctor, oldPid) : '';

  const linkMap = new Map();
  if (pool) {
    try {
      const ids = [newPid, oldPid].filter(Boolean);
      const linkRes = await pool.query(
        'SELECT proctor_id, chat_id FROM telegram_links WHERE proctor_id = ANY($1::varchar[])',
        [ids]
      );
      for (const row of linkRes.rows) {
        linkMap.set(String(row.proctor_id), String(row.chat_id));
      }
    } catch (e) {}
  }

  const newChatId = linkMap.get(newPid) || '';
  const oldChatId = (oldPid && oldPid !== newPid) ? (linkMap.get(oldPid) || '') : '';
  let newNotified = false;
  let oldNotified = false;

  if (configured && typeof sendTelegramMessageFn === 'function') {
    // 1. แจ้งผู้คุมคนใหม่ พร้อมปุ่มกดรับทราบและรายงานตัวทันที
    if (newChatId) {
      const newLines = [
        `<b>🚨 แจ้งมอบหมายปฏิบัติหน้าที่คุมสอบแทน (กรณีเร่งด่วน)</b>`,
        `เรียน <b>${escapeHtml(newFullName)}</b>`,
        `ผู้ดูแลศูนย์สอบได้มอบหมายให้ท่านปฏิบัติหน้าที่คุมสอบแทนในรอบนี้:`,
        '',
        `🗓 <b>${escapeHtml(sessionTitle)}</b> (${escapeHtml(dateLabel)}${timeRange ? ` • ${escapeHtml(timeRange)}` : ''})`,
        `🚪 ห้องสอบ: <b>${escapeHtml(roomLabel)}${escapeHtml(floorLabel)}</b>`,
        `👤 หน้าที่: <b>${escapeHtml(roleLabel)}</b>`,
        '',
        `กรุณากดปุ่มด้านล่างเพื่อรับทราบและรายงานตัวเมื่อถึงห้องสอบ:`
      ];
      if (publicBaseUrl) {
        newLines.push(`<a href="${escapeHtml(publicBaseUrl)}">เปิดระบบ ETMS บนเว็บ</a>`);
      }
      const keyboard = [
        [{ text: '✅ รับทราบและรายงานตัวถึงห้องสอบ', callback_data: `checkin_ok:${sid}:${newPid}` }],
        [{ text: '🕒 รับทราบ (กำลังเดินทาง)', callback_data: `checkin_late:${sid}:${newPid}` }]
      ];
      const sendNew = await sendTelegramMessageFn(newChatId, newLines.join('\n'), keyboard);
      newNotified = Boolean(sendNew?.ok);
    }

    // 2. แจ้งผู้คุมคนเดิมว่าถูกเปลี่ยนตัวและถอดชื่อออกจากรอบนี้แล้ว
    if (oldChatId) {
      const oldLines = [
        `<b>ℹ️ แจ้งการเปลี่ยนแปลงผู้ปฏิบัติหน้าที่คุมสอบ</b>`,
        `เรียน <b>${escapeHtml(oldFullName)}</b>`,
        '',
        `ผู้ดูแลศูนย์สอบได้ดำเนินการเปลี่ยนตัวและถอดชื่อท่านออกจากการปฏิบัติหน้าที่ในรอบนี้เรียบร้อยแล้ว:`,
        `🗓 <b>${escapeHtml(sessionTitle)}</b> (${escapeHtml(dateLabel)}${timeRange ? ` • ${escapeHtml(timeRange)}` : ''})`,
        `🚪 ห้องสอบ: <b>${escapeHtml(roomLabel)}${escapeHtml(floorLabel)}</b>`,
        `👤 ผู้ปฏิบัติหน้าที่แทน: <b>${escapeHtml(newFullName)}</b>`,
        '',
        `ท่านไม่ต้องเข้าปฏิบัติหน้าที่ในรอบและห้องสอบดังกล่าวแล้วครับ`
      ];
      const sendOld = await sendTelegramMessageFn(oldChatId, oldLines.join('\n'));
      oldNotified = Boolean(sendOld?.ok);
    }
  }

  return {
    ok: true,
    configured,
    sessionId: sid,
    roomId,
    oldProctorId: oldPid || null,
    newProctorId: newPid,
    oldCleared,
    newLinked: Boolean(newChatId),
    oldLinked: Boolean(oldChatId),
    newNotified,
    oldNotified
  };
}
