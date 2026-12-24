import crypto from 'node:crypto';
import os from 'node:os';
import { canProctorTakeSlot } from '../rules/validator.js';
import { ensureCheckinTable, handleTelegramCheckinCallback } from './checkin.js';

let cachedBotUsername = (process.env.TELEGRAM_BOT_USERNAME || '').replace(/^@/, '').trim();
let pollingStarted = false;
let pollingOffset = 0;

export function isTelegramConfigured() {
  return Boolean(String(process.env.TELEGRAM_BOT_TOKEN || '').trim());
}

function getBotToken() {
  return String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
}

export function getPublicBaseUrl() {
  const configured = String(process.env.PUBLIC_BASE_URL || '').trim().replace(/\/$/, '');
  if (configured) return configured;
  const port = Number(process.env.PORT) || 8080;
  try {
    const ifaces = os.networkInterfaces();
    for (const name of Object.keys(ifaces)) {
      for (const net of ifaces[name] || []) {
        if (net.family === 'IPv4' && !net.internal) {
          return `http://${net.address}:${port}`;
        }
      }
    }
  } catch (e) {}
  return `http://localhost:${port}`;
}

function buildSwapDocUrl(reqRow, role) {
  const base = getPublicBaseUrl();
  const tok = role === 'a'
    ? reqRow.sign_token_a
    : (role === 'b' ? reqRow.sign_token_b : reqRow.view_token_approver);
  return `${base}/swap-doc?id=${encodeURIComponent(reqRow.id)}&role=${encodeURIComponent(role)}&token=${encodeURIComponent(tok || '')}`;
}

function isPublicHttpsUrl(url) {
  return /^https:\/\//i.test(String(url || ''));
}

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function callTelegramApi(method, payload = {}) {
  const token = getBotToken();
  if (!token) return { ok: false, error: 'TELEGRAM_BOT_TOKEN not configured' };
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return res.json();
}

export async function getBotUsername() {
  if (cachedBotUsername) return cachedBotUsername;
  if (!isTelegramConfigured()) return '';
  try {
    const me = await callTelegramApi('getMe', {});
    if (me?.ok && me.result?.username) {
      cachedBotUsername = me.result.username;
      return cachedBotUsername;
    }
  } catch (e) {}
  return '';
}

export async function sendTelegramMessage(chatId, htmlText, inlineKeyboard = null) {
  if (!chatId || !isTelegramConfigured()) return { ok: false };
  const payload = {
    chat_id: chatId,
    text: htmlText,
    parse_mode: 'HTML'
  };
  if (Array.isArray(inlineKeyboard) && inlineKeyboard.length > 0) {
    payload.reply_markup = { inline_keyboard: inlineKeyboard };
  }
  try {
    const out = await callTelegramApi('sendMessage', payload);
    if (!out?.ok) console.error('⚠️ [Telegram] sendMessage failed:', out?.description || out);
    return out;
  } catch (e) {
    console.error('⚠️ [Telegram] sendMessage error:', e.message);
    return { ok: false, error: e.message };
  }
}

async function answerCallback(callbackQueryId, text = '') {
  if (!callbackQueryId || !isTelegramConfigured()) return;
  try {
    await callTelegramApi('answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      text: text.slice(0, 180)
    });
  } catch (e) {}
}

async function clearInlineButtons(chatId, messageId) {
  if (!chatId || !messageId || !isTelegramConfigured()) return;
  try {
    await callTelegramApi('editMessageReplyMarkup', {
      chat_id: chatId,
      message_id: messageId,
      reply_markup: { inline_keyboard: [] }
    });
  } catch (e) {}
}

function isSharedTestMode() {
  return String(process.env.ALLOW_SHARED_TEST_TELEGRAM || '').toLowerCase() === 'true';
}

export async function ensureTelegramTables(pool) {
  if (!pool) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS telegram_links (
      proctor_id VARCHAR(50) PRIMARY KEY,
      chat_id VARCHAR(100) NOT NULL,
      telegram_username VARCHAR(100),
      linked_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS telegram_link_tokens (
      token VARCHAR(100) PRIMARY KEY,
      proctor_id VARCHAR(50) NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL
    );
    CREATE TABLE IF NOT EXISTS swap_requests (
      id VARCHAR(80) PRIMARY KEY,
      requester_id VARCHAR(50) NOT NULL,
      target_id VARCHAR(50) NOT NULL,
      approver_id VARCHAR(50),
      session_id VARCHAR(80) NOT NULL,
      allocation_id VARCHAR(80),
      room_id VARCHAR(80),
      role VARCHAR(40),
      reason TEXT,
      status VARCHAR(50) NOT NULL,
      doc_number VARCHAR(100),
      swap_mode VARCHAR(20) DEFAULT 'replace',
      target_session_id VARCHAR(80),
      target_allocation_id VARCHAR(80),
      target_room_id VARCHAR(80),
      target_role VARCHAR(40),
      signature_a TEXT,
      signature_a_at TIMESTAMPTZ,
      signature_b TEXT,
      signature_b_at TIMESTAMPTZ,
      sign_token_a VARCHAR(80),
      sign_token_b VARCHAR(80),
      view_token_approver VARCHAR(80),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    ALTER TABLE swap_requests ADD COLUMN IF NOT EXISTS swap_mode VARCHAR(20) DEFAULT 'replace';
    ALTER TABLE swap_requests ADD COLUMN IF NOT EXISTS target_session_id VARCHAR(80);
    ALTER TABLE swap_requests ADD COLUMN IF NOT EXISTS target_allocation_id VARCHAR(80);
    ALTER TABLE swap_requests ADD COLUMN IF NOT EXISTS target_room_id VARCHAR(80);
    ALTER TABLE swap_requests ADD COLUMN IF NOT EXISTS target_role VARCHAR(40);
    ALTER TABLE swap_requests ADD COLUMN IF NOT EXISTS signature_a TEXT;
    ALTER TABLE swap_requests ADD COLUMN IF NOT EXISTS signature_a_at TIMESTAMPTZ;
    ALTER TABLE swap_requests ADD COLUMN IF NOT EXISTS signature_b TEXT;
    ALTER TABLE swap_requests ADD COLUMN IF NOT EXISTS signature_b_at TIMESTAMPTZ;
    ALTER TABLE swap_requests ADD COLUMN IF NOT EXISTS sign_token_a VARCHAR(80);
    ALTER TABLE swap_requests ADD COLUMN IF NOT EXISTS sign_token_b VARCHAR(80);
    ALTER TABLE swap_requests ADD COLUMN IF NOT EXISTS view_token_approver VARCHAR(80);
  `);
  await ensureCheckinTable(pool);
}

export async function getTelegramLinkStatus(pool, proctorId) {
  const configured = isTelegramConfigured();
  const botUsername = configured ? await getBotUsername() : '';
  if (!pool || !proctorId) {
    return { configured, botUsername, linked: false, telegramUsername: null };
  }
  try {
    const res = await pool.query(
      'SELECT telegram_username, linked_at FROM telegram_links WHERE proctor_id = $1',
      [String(proctorId)]
    );
    if (res.rows.length > 0) {
      return {
        configured,
        botUsername,
        linked: true,
        telegramUsername: res.rows[0].telegram_username || null,
        linkedAt: res.rows[0].linked_at
      };
    }
  } catch (e) {}
  return { configured, botUsername, linked: false, telegramUsername: null };
}

export async function createTelegramLinkToken(pool, proctorId) {
  const token = String(crypto.randomInt(100000, 1000000));
  await pool.query('DELETE FROM telegram_link_tokens WHERE expires_at < NOW() OR proctor_id = $1', [String(proctorId)]);
  await pool.query(
    "INSERT INTO telegram_link_tokens (token, proctor_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL '15 minutes')",
    [token, String(proctorId)]
  );
  const botUsername = await getBotUsername();
  const deepLink = botUsername ? `https://t.me/${botUsername}?start=${token}` : '';
  return { token, deepLink, botUsername, configured: isTelegramConfigured() };
}

export async function unlinkTelegram(pool, proctorId) {
  if (!pool || !proctorId) return false;
  await pool.query('DELETE FROM telegram_links WHERE proctor_id = $1', [String(proctorId)]);
  return true;
}

export async function clearSwapRequests(pool) {
  if (!pool) return { ok: true, deletedCount: 0 };
  try {
    const res = await pool.query('DELETE FROM swap_requests');
    return { ok: true, deletedCount: res.rowCount || 0 };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export async function deleteSwapRequest(pool, requestId) {
  if (!pool) return { ok: false, error: 'Database unavailable' };
  const id = String(requestId || '').trim();
  if (!id) return { ok: false, error: 'Missing requestId' };
  try {
    const res = await pool.query('DELETE FROM swap_requests WHERE id = $1', [id]);
    return { ok: true, deletedCount: res.rowCount || 0 };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export async function broadcastScheduleNotifications({ pool, state, sessionId = 'all' }) {
  const configured = isTelegramConfigured();
  const proctors = Array.isArray(state?.proctors) ? state.proctors : [];
  const sessions = Array.isArray(state?.sessions) ? state.sessions : [];
  const rooms = Array.isArray(state?.rooms) ? state.rooms : [];
  const rawAssigns = (Array.isArray(state?.assignments) && state.assignments.length > 0)
    ? state.assignments
    : (Array.isArray(state?.confirmedAssignments) ? state.confirmedAssignments : []);

  const targetAssigns = sessionId && sessionId !== 'all'
    ? rawAssigns.filter(a => a.sessionId === sessionId)
    : rawAssigns;

  const proctorMap = new Map(proctors.map(p => [String(p.id), p]));
  const sessionMap = new Map(sessions.map(s => [s.id, s]));
  const roomMap = new Map(rooms.map(r => [r.id, r]));

  const byProctor = new Map();
  for (const a of targetAssigns) {
    const pid = String(a.proctorId || '');
    if (!pid) continue;
    if (!byProctor.has(pid)) byProctor.set(pid, []);
    byProctor.get(pid).push(a);
  }

  const linkMap = new Map();
  if (pool) {
    try {
      const linkRes = await pool.query('SELECT proctor_id, chat_id FROM telegram_links');
      for (const row of linkRes.rows) {
        linkMap.set(String(row.proctor_id), row.chat_id);
      }
    } catch (e) {}
  }

  const baseUrl = getPublicBaseUrl();
  const sentList = [];
  const unlinkedList = [];
  const failedList = [];

  for (const [pid, list] of byProctor.entries()) {
    const p = proctorMap.get(pid);
    const fullName = formatName(p, pid);
    const dept = p?.unit || p?.department || '';
    const chatId = linkMap.get(pid);

    if (!chatId) {
      unlinkedList.push({ id: pid, name: fullName, department: dept, roundsCount: list.length });
      continue;
    }

    const sorted = [...list].sort((a, b) => {
      const sa = sessionMap.get(a.sessionId);
      const sb = sessionMap.get(b.sessionId);
      const ta = sa?.startTime ? new Date(sa.startTime).getTime() : 0;
      const tb = sb?.startTime ? new Date(sb.startTime).getTime() : 0;
      return ta - tb;
    });

    const lines = sorted.map((a, idx) => {
      const s = sessionMap.get(a.sessionId);
      const r = roomMap.get(a.roomId);
      const roomLabel = r ? (r.roomCode || r.name || r.id) : (a.roomId || 'สำรอง');
      const roleLabel = formatRoleLabel(a.role);
      return `${idx + 1}. <b>${escapeHtml(s?.name || a.sessionId)}</b> (${escapeHtml(formatThaiDateFormal(s?.date))})\n    ห้อง ${escapeHtml(roomLabel)} • หน้าที่: ${escapeHtml(roleLabel)}`;
    }).join('\n');

    const msg = [
      `<b>แจ้งกำหนดการปฏิบัติหน้าที่กรรมการกำกับการสอบ</b>`,
      `เรียน ${escapeHtml(fullName)}`,
      `ท่านได้รับมอบหมายให้ปฏิบัติหน้าที่คุมสอบจำนวน ${sorted.length} รอบ ดังนี้:`,
      '',
      lines,
      '',
      `<a href="${escapeHtml(baseUrl)}">เข้าสู่ระบบ ETMS เพื่อตรวจสอบรายละเอียดเพิ่มเติม</a>`
    ].join('\n');

    if (!configured) {
      failedList.push({ id: pid, name: fullName, reason: 'ยังไม่ได้ตั้งค่า TELEGRAM_BOT_TOKEN' });
      continue;
    }

    const sendRes = await sendTelegramMessage(chatId, msg);
    if (sendRes?.ok) {
      sentList.push({ id: pid, name: fullName, roundsCount: sorted.length });
    } else {
      failedList.push({ id: pid, name: fullName, reason: sendRes?.description || sendRes?.error || 'ส่งไม่สำเร็จ' });
    }
  }

  return {
    ok: true,
    configured,
    sessionId,
    totalAssignedProctors: byProctor.size,
    sentCount: sentList.length,
    unlinkedCount: unlinkedList.length,
    failedCount: failedList.length,
    sentList,
    unlinkedList,
    failedList
  };
}

function formatName(proctor, fallbackId) {
  if (!proctor) return fallbackId || '-';
  return `${proctor.academicTitle ? proctor.academicTitle + ' ' : ''}${proctor.firstName || ''} ${proctor.lastName || ''}`.trim() || proctor.id;
}

function formatRoleLabel(role) {
  return role === 'chief' ? 'หัวหน้าห้อง' : (role === 'reserve' ? 'ผู้คุมสำรอง' : 'ผู้ช่วยคุมสอบ');
}

function formatThaiDateFormal(dateStr) {
  if (!dateStr) return '-';
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear() + 543}`;
}

function buildSwapSummaryLines(reqRow, state) {
  const proctorMap = new Map((state?.proctors || []).map(p => [String(p.id), p]));
  const session = (state?.sessions || []).find(s => s.id === reqRow.session_id);
  const room = (state?.rooms || []).find(r => r.id === reqRow.room_id);
  const requester = proctorMap.get(String(reqRow.requester_id));
  const target = proctorMap.get(String(reqRow.target_id));
  const roleLabel = formatRoleLabel(reqRow.role);

  if (reqRow.swap_mode === 'swap' && reqRow.target_session_id) {
    const tSession = (state?.sessions || []).find(s => s.id === reqRow.target_session_id);
    const tRoom = (state?.rooms || []).find(r => r.id === reqRow.target_room_id);
    const tRoleLabel = formatRoleLabel(reqRow.target_role);
    return [
      `<b>ประเภทคำขอ:</b> ขอสลับหน้าที่คุมสอบระหว่างกัน`,
      `<b>ผู้ขอสลับหน้าที่:</b> ${escapeHtml(formatName(requester, reqRow.requester_id))}`,
      `<b>รอบปฏิบัติหน้าที่เดิม:</b> ${escapeHtml(session?.name || reqRow.session_id)} (${escapeHtml(formatThaiDateFormal(session?.date))}) ห้อง ${escapeHtml(room ? (room.roomCode || room.name || room.id) : (reqRow.room_id || 'สำรอง'))} (${escapeHtml(roleLabel)})`,
      `<b>ผู้รับสลับหน้าที่:</b> ${escapeHtml(formatName(target, reqRow.target_id))}`,
      `<b>รอบปฏิบัติหน้าที่คู่สลับ:</b> ${escapeHtml(tSession?.name || reqRow.target_session_id)} (${escapeHtml(formatThaiDateFormal(tSession?.date))}) ห้อง ${escapeHtml(tRoom ? (tRoom.roomCode || tRoom.name || tRoom.id) : (reqRow.target_room_id || 'สำรอง'))} (${escapeHtml(tRoleLabel)})`,
      reqRow.reason ? `<b>เหตุผลความจำเป็น:</b> ${escapeHtml(reqRow.reason)}` : null
    ].filter(Boolean).join('\n');
  }

  return [
    `<b>ประเภทคำขอ:</b> ขอเปลี่ยนแปลงผู้ปฏิบัติหน้าที่แทน`,
    `<b>รอบสอบ:</b> ${escapeHtml(session?.name || reqRow.session_id)} (${escapeHtml(formatThaiDateFormal(session?.date))})`,
    `<b>ห้องสอบ:</b> ห้อง ${escapeHtml(room ? (room.roomCode || room.name || room.id) : (reqRow.room_id || 'สำรอง'))} (${escapeHtml(roleLabel)})`,
    `<b>ผู้ขอเปลี่ยนแปลง:</b> ${escapeHtml(formatName(requester, reqRow.requester_id))}`,
    `<b>ผู้ปฏิบัติหน้าที่แทน:</b> ${escapeHtml(formatName(target, reqRow.target_id))}`,
    reqRow.reason ? `<b>เหตุผลความจำเป็น:</b> ${escapeHtml(reqRow.reason)}` : null
  ].filter(Boolean).join('\n');
}

async function getChatId(pool, proctorId) {
  if (!pool || !proctorId) return null;
  const res = await pool.query('SELECT chat_id FROM telegram_links WHERE proctor_id = $1', [String(proctorId)]);
  return res.rows[0]?.chat_id || null;
}

function validateSwapCandidate(state, {
  swapMode,
  requesterId,
  targetId,
  sessionId,
  allocationId,
  targetSessionId,
  targetAllocationId
}) {
  const sessionMap = new Map((state.sessions || []).map(s => [s.id, s]));
  const proctorMap = new Map((state.proctors || []).map(p => [String(p.id), p]));

  const assignA = (state.assignments || []).find(a =>
    a.sessionId === sessionId
    && String(a.proctorId) === String(requesterId)
    && (!allocationId || a.allocationId === allocationId)
  );
  if (!assignA) {
    return { ok: false, reason: 'ไม่พบตำแหน่งคุมสอบเดิมของผู้ขอในรอบนี้', invalidated: true };
  }

  if (swapMode === 'swap') {
    const assignB = (state.assignments || []).find(a =>
      a.sessionId === targetSessionId
      && String(a.proctorId) === String(targetId)
      && (!targetAllocationId || a.allocationId === targetAllocationId)
    );
    if (!assignB) {
      return { ok: false, reason: 'ไม่พบตำแหน่งคุมสอบของอาจารย์ (B) ในรอบที่เลือกแลก', invalidated: true };
    }
    const baseWithoutBoth = (state.assignments || []).filter(a => a.id !== assignA.id && a.id !== assignB.id);
    const checkBIntoA = canProctorTakeSlot({
      proctorId: targetId,
      sessionId: assignA.sessionId,
      allocationId: assignA.allocationId,
      role: assignA.role,
      currentAssignments: baseWithoutBoth,
      sessionMap,
      proctorMap,
      unavailabilities: state.unavailabilities || [],
      settings: state.settings
    });
    if (!checkBIntoA.allowed) {
      return { ok: false, reason: `ฝั่งผู้รับแลก (${targetId}) ไม่ผ่านเงื่อนไข: ${checkBIntoA.reason}` };
    }
    const withBInA = [...baseWithoutBoth, { ...assignA, id: 'TEMP_SWAP_B', proctorId: targetId }];
    const checkAIntoB = canProctorTakeSlot({
      proctorId: requesterId,
      sessionId: assignB.sessionId,
      allocationId: assignB.allocationId,
      role: assignB.role,
      currentAssignments: withBInA,
      sessionMap,
      proctorMap,
      unavailabilities: state.unavailabilities || [],
      settings: state.settings
    });
    if (!checkAIntoB.allowed) {
      return { ok: false, reason: `ฝั่งผู้ขอ (${requesterId}) ไม่ผ่านเงื่อนไขรอบของ B: ${checkAIntoB.reason}` };
    }
    return { ok: true, assignA, assignB };
  }

  const check = canProctorTakeSlot({
    proctorId: targetId,
    sessionId: assignA.sessionId,
    allocationId: assignA.allocationId,
    role: assignA.role,
    currentAssignments: (state.assignments || []).filter(a => a.id !== assignA.id),
    sessionMap,
    proctorMap,
    unavailabilities: state.unavailabilities || [],
    settings: state.settings
  });
  if (!check.allowed) {
    return { ok: false, reason: check.reason };
  }
  return { ok: true, assignA, assignB: null };
}

export async function createSwapRequestRecord({
  pool,
  state,
  requesterId,
  targetId,
  sessionId,
  allocationId,
  roomId,
  role,
  reason,
  swapMode = 'replace',
  targetSessionId = '',
  targetAllocationId = '',
  targetRoomId = '',
  targetRole = '',
  signatureA = ''
}) {
  const mode = swapMode === 'swap' ? 'swap' : 'replace';
  // ตรวจล่วงหน้าว่าสามารถเปลี่ยน/แลกเวรได้ตามกฎ H1-H10 หรือไม่
  if (state && Array.isArray(state.assignments)) {
    const v = validateSwapCandidate(state, {
      swapMode: mode,
      requesterId,
      targetId,
      sessionId,
      allocationId,
      targetSessionId,
      targetAllocationId
    });
    if (!v.ok) {
      throw new Error(`ไม่สามารถส่งคำขอได้: ${v.reason}`);
    }
  }

  const id = `SWAP_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const approverId = state?.settings?.approver?.primaryProctorId || '100114';
  const reqChatId = await getChatId(pool, requesterId);
  const cleanSigA = (typeof signatureA === 'string' && signatureA.startsWith('data:image/')) ? signatureA : null;
  const signTokenA = crypto.randomBytes(12).toString('hex');
  const signTokenB = crypto.randomBytes(12).toString('hex');
  const viewTokenApprover = crypto.randomBytes(12).toString('hex');
  const initialStatus = (!cleanSigA && isTelegramConfigured() && reqChatId)
    ? 'PENDING_REQUESTER_CONFIRM'
    : 'PENDING_TARGET';

  await pool.query(
    `INSERT INTO swap_requests (
       id, requester_id, target_id, approver_id, session_id, allocation_id, room_id, role, reason, status,
       swap_mode, target_session_id, target_allocation_id, target_room_id, target_role,
       signature_a, signature_a_at, sign_token_a, sign_token_b, view_token_approver
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, ${cleanSigA ? 'NOW()' : 'NULL'}, $17, $18, $19)`,
    [
      id, String(requesterId), String(targetId), approverId ? String(approverId) : null,
      String(sessionId), allocationId || '', roomId || '', role || 'proctor', reason || '', initialStatus,
      mode, targetSessionId || null, targetAllocationId || null, targetRoomId || null, targetRole || null,
      cleanSigA, signTokenA, signTokenB, viewTokenApprover
    ]
  );

  const rowRes = await pool.query('SELECT * FROM swap_requests WHERE id = $1', [id]);
  const reqRow = rowRes.rows[0];

  if (initialStatus === 'PENDING_REQUESTER_CONFIRM' && reqChatId) {
    await notifyRequesterToSign(reqRow, state, reqChatId);
  } else {
    await notifyTargetToSign(pool, reqRow, state);
  }

  return reqRow;
}

async function notifyRequesterToSign(reqRow, state, reqChatId) {
  if (!reqChatId) return;
  const summary = buildSwapSummaryLines(reqRow, state);
  const docUrlA = buildSwapDocUrl(reqRow, 'a');
  const kb = [];
  if (isPublicHttpsUrl(docUrlA)) {
    kb.push([{ text: 'เปิดอ่านบันทึกข้อความและลงนาม', url: docUrlA }]);
  }
  kb.push([{ text: 'ยกเลิกคำขอ', callback_data: `req_cancel:${reqRow.id}` }]);
  await sendTelegramMessage(
    reqChatId,
    `<b>แจ้งลงนามยืนยันคำขอเปลี่ยนตัวผู้คุมสอบ</b>\n\n${summary}\n\n<a href="${escapeHtml(docUrlA)}">เปิดอ่านบันทึกข้อความและลงนามส่งต่อ</a>`,
    kb
  );
}

async function notifyTargetToSign(pool, reqRow, state) {
  const tgtChatId = await getChatId(pool, reqRow.target_id);
  if (!tgtChatId) return;
  const summary = buildSwapSummaryLines(reqRow, state);
  const docUrlB = buildSwapDocUrl(reqRow, 'b');
  const kb = [];
  if (isPublicHttpsUrl(docUrlB)) {
    kb.push([{ text: 'เปิดอ่านบันทึกข้อความและลงนามยินยอม', url: docUrlB }]);
  }
  kb.push([{ text: 'ปฏิเสธคำขอ', callback_data: `tgt_reject:${reqRow.id}` }]);
  await sendTelegramMessage(
    tgtChatId,
    `<b>แจ้งพิจารณาคำขอ${reqRow.swap_mode === 'swap' ? 'สลับหน้าที่คุมสอบ' : 'เปลี่ยนตัวผู้คุมสอบ'}</b>\n<i>ผู้ขอได้ลงนามในบันทึกข้อความเรียบร้อยแล้ว</i>\n\n${summary}\n\n<a href="${escapeHtml(docUrlB)}">เปิดอ่านบันทึกข้อความและลงนามยินยอม</a>`,
    kb
  );
}

async function notifyApproverAfterBSigned(pool, reqRow, state) {
  const summary = buildSwapSummaryLines(reqRow, state);
  const docUrlView = buildSwapDocUrl(reqRow, 'view');
  const primaryApproverId = reqRow.approver_id || state?.settings?.approver?.primaryProctorId || '100114';
  const backupApproverId = state?.settings?.approver?.backupProctorId || '660112230048';
  const primaryChatId = await getChatId(pool, primaryApproverId);
  const backupChatId = backupApproverId && backupApproverId !== primaryApproverId
    ? await getChatId(pool, backupApproverId)
    : null;
  const approverTargets = Array.from(new Set([primaryChatId, backupChatId].filter(Boolean)));
  const kb = [];
  if (isPublicHttpsUrl(docUrlView)) {
    kb.push([{ text: 'เปิดดูบันทึกข้อความ (ลงนามครบทั้งสองฝ่าย)', url: docUrlView }]);
  }
  kb.push([
    { text: 'อนุมัติ', callback_data: `app_approve:${reqRow.id}` },
    { text: 'ไม่อนุมัติ', callback_data: `app_decline:${reqRow.id}` }
  ]);
  for (const chatId of approverTargets) {
    await sendTelegramMessage(
      chatId,
      `<b>เสนอขออนุมัติ${reqRow.swap_mode === 'swap' ? 'สลับหน้าที่คุมสอบ' : 'เปลี่ยนแปลงผู้คุมสอบ'}</b>\n<i>ผู้ขอและผู้ปฏิบัติหน้าที่แทนได้ลงนามยินยอมครบทั้งสองฝ่ายแล้ว</i>\n\n${summary}\n\n<a href="${escapeHtml(docUrlView)}">เปิดดูบันทึกข้อความฉบับลงนามครบทั้งสองฝ่าย</a>\n\nกรุณาพิจารณาอนุมัติ:`,
      kb
    );
  }
}

export async function getSwapRequestForDoc({ pool, requestId, role, token }) {
  const res = await pool.query('SELECT * FROM swap_requests WHERE id = $1', [String(requestId || '')]);
  if (res.rows.length === 0) return { ok: false, error: 'ไม่พบเอกสารคำขอนี้' };
  const row = res.rows[0];
  const expected = role === 'a'
    ? row.sign_token_a
    : (role === 'b' ? row.sign_token_b : row.view_token_approver);
  if (expected && String(token || '') !== String(expected)) {
    return { ok: false, error: 'ลิงก์เอกสารไม่ถูกต้องหรือไม่มีสิทธิ์เข้าถึง' };
  }
  return { ok: true, request: row };
}

export async function handleSwapDocumentSign({ pool, getAppState, stateFile, requestId, role, token, signatureDataUrl, decline = false }) {
  const access = await getSwapRequestForDoc({ pool, requestId, role, token });
  if (!access.ok) return access;
  const reqRow = access.request;
  const state = await getAppState(stateFile);
  const summary = buildSwapSummaryLines(reqRow, state);

  if (role === 'a') {
    if (reqRow.status !== 'PENDING_REQUESTER_CONFIRM') {
      return { ok: false, message: 'คำขอนี้ผ่านขั้นตอนการลงนามของผู้ขอ (A) ไปแล้ว' };
    }
    if (!signatureDataUrl || !String(signatureDataUrl).startsWith('data:image/')) {
      return { ok: false, message: 'กรุณาวาดลายมือชื่อให้เรียบร้อยก่อนส่ง' };
    }
    const upd = await pool.query(
      "UPDATE swap_requests SET signature_a = $2, signature_a_at = NOW(), status = 'PENDING_TARGET', updated_at = NOW() WHERE id = $1 AND status = 'PENDING_REQUESTER_CONFIRM' RETURNING *",
      [reqRow.id, String(signatureDataUrl)]
    );
    if (upd.rowCount === 0) return { ok: false, message: 'ไม่สามารถบันทึกได้' };
    await notifyTargetToSign(pool, upd.rows[0], state);
    return { ok: true, status: 'PENDING_TARGET', request: upd.rows[0] };
  }

  if (role === 'b') {
    if (reqRow.status !== 'PENDING_TARGET') {
      return { ok: false, message: 'คำขอนี้ถูกดำเนินการไปแล้ว' };
    }
    if (decline) {
      const upd = await pool.query(
        "UPDATE swap_requests SET status = 'REJECTED_BY_TARGET', updated_at = NOW() WHERE id = $1 AND status = 'PENDING_TARGET' RETURNING *",
        [reqRow.id]
      );
      if (upd.rowCount === 0) return { ok: false, message: 'ไม่สามารถดำเนินการได้' };
      const reqChatId = await getChatId(pool, reqRow.requester_id);
      if (reqChatId) await sendTelegramMessage(reqChatId, `❌ <b>ผู้รับแทนปฏิเสธคำขอเปลี่ยนตัว</b>\n\n${summary}`);
      return { ok: true, status: 'REJECTED_BY_TARGET', request: upd.rows[0] };
    }
    if (!signatureDataUrl || !String(signatureDataUrl).startsWith('data:image/')) {
      return { ok: false, message: 'กรุณาวาดลายมือชื่อยินยอมก่อนกดยืนยัน' };
    }
    const upd = await pool.query(
      "UPDATE swap_requests SET signature_b = $2, signature_b_at = NOW(), status = 'PENDING_APPROVAL', updated_at = NOW() WHERE id = $1 AND status = 'PENDING_TARGET' RETURNING *",
      [reqRow.id, String(signatureDataUrl)]
    );
    if (upd.rowCount === 0) return { ok: false, message: 'ไม่สามารถบันทึกได้' };
    await notifyApproverAfterBSigned(pool, upd.rows[0], state);
    return { ok: true, status: 'PENDING_APPROVAL', request: upd.rows[0] };
  }

  return { ok: false, message: 'สิทธิ์ของลิงก์นี้สำหรับเปิดดูเอกสารเท่านั้น' };
}

export async function handleSwapRequestAction({ action, requestId, actorProctorId = null, isAdmin = false, pool, getAppState, saveAppState, stateFile }) {
  const curRes = await pool.query('SELECT * FROM swap_requests WHERE id = $1', [String(requestId)]);
  if (curRes.rows.length === 0) return { ok: false, message: 'ไม่พบคำขอเปลี่ยนตัวนี้' };
  const reqRow = curRes.rows[0];
  const state = await getAppState(stateFile);
  const summary = buildSwapSummaryLines(reqRow, state);

  if (action === 'req_cancel') {
    const upd = await pool.query(
      "UPDATE swap_requests SET status = 'CANCELLED', updated_at = NOW() WHERE id = $1 AND status IN ('PENDING_REQUESTER_CONFIRM', 'PENDING_TARGET', 'PENDING_APPROVAL') RETURNING *",
      [reqRow.id]
    );
    if (upd.rowCount === 0) return { ok: false, message: 'คำขอนี้ถูกดำเนินการไปแล้ว' };
    return { ok: true, status: 'CANCELLED', request: upd.rows[0] };
  }

  if (action === 'req_ok') {
    const upd = await pool.query(
      "UPDATE swap_requests SET status = 'PENDING_TARGET', updated_at = NOW() WHERE id = $1 AND status = 'PENDING_REQUESTER_CONFIRM' RETURNING *",
      [reqRow.id]
    );
    if (upd.rowCount === 0) return { ok: false, message: 'คำขอนี้ถูกยืนยันไปแล้ว' };
    await notifyTargetToSign(pool, upd.rows[0], state);
    return { ok: true, status: 'PENDING_TARGET', request: upd.rows[0] };
  }

  if (action === 'tgt_reject') {
    const upd = await pool.query(
      "UPDATE swap_requests SET status = 'REJECTED_BY_TARGET', updated_at = NOW() WHERE id = $1 AND status = 'PENDING_TARGET' RETURNING *",
      [reqRow.id]
    );
    if (upd.rowCount === 0) return { ok: false, message: 'รายการนี้ถูกดำเนินการไปแล้ว' };
    const reqChatId = await getChatId(pool, reqRow.requester_id);
    if (reqChatId) {
      await sendTelegramMessage(reqChatId, `❌ <b>ผู้รับแทนปฏิเสธคำขอเปลี่ยนตัว</b>\n\n${summary}`);
    }
    return { ok: true, status: 'REJECTED_BY_TARGET', request: upd.rows[0] };
  }

  if (action === 'tgt_accept') {
    const upd = await pool.query(
      "UPDATE swap_requests SET status = 'PENDING_APPROVAL', updated_at = NOW() WHERE id = $1 AND status = 'PENDING_TARGET' RETURNING *",
      [reqRow.id]
    );
    if (upd.rowCount === 0) return { ok: false, message: 'รายการนี้ถูกดำเนินการไปแล้ว' };
    await notifyApproverAfterBSigned(pool, upd.rows[0], state);
    return { ok: true, status: 'PENDING_APPROVAL', request: upd.rows[0] };
  }

  if (action === 'app_decline') {
    const upd = await pool.query(
      "UPDATE swap_requests SET status = 'DECLINED_BY_APPROVER', updated_at = NOW() WHERE id = $1 AND status = 'PENDING_APPROVAL' RETURNING *",
      [reqRow.id]
    );
    if (upd.rowCount === 0) return { ok: false, message: 'รายการนี้ถูกดำเนินการไปแล้ว' };
    const reqChatId = await getChatId(pool, reqRow.requester_id);
    const tgtChatId = await getChatId(pool, reqRow.target_id);
    if (reqChatId) await sendTelegramMessage(reqChatId, `❌ <b>คำขอเปลี่ยนตัวไม่ได้รับอนุมัติ</b>\n\n${summary}`);
    if (tgtChatId && tgtChatId !== reqChatId) await sendTelegramMessage(tgtChatId, `❌ <b>คำขอเปลี่ยนตัวไม่ได้รับอนุมัติ</b>\n\n${summary}`);
    return { ok: true, status: 'DECLINED_BY_APPROVER', request: upd.rows[0] };
  }

  if (action === 'app_approve') {
    if (reqRow.status !== 'PENDING_APPROVAL') {
      return { ok: false, clearButtons: true, message: 'รายการนี้ถูกดำเนินการไปแล้ว' };
    }
    if (!state || !Array.isArray(state.assignments)) {
      return { ok: false, message: 'ไม่พบข้อมูลตารางสอบในระบบ' };
    }

    const mode = reqRow.swap_mode === 'swap' ? 'swap' : 'replace';
    const validation = validateSwapCandidate(state, {
      swapMode: mode,
      requesterId: reqRow.requester_id,
      targetId: reqRow.target_id,
      sessionId: reqRow.session_id,
      allocationId: reqRow.allocation_id,
      targetSessionId: reqRow.target_session_id,
      targetAllocationId: reqRow.target_allocation_id
    });

    if (!validation.ok) {
      await pool.query(
        "UPDATE swap_requests SET status = 'INVALIDATED', updated_at = NOW() WHERE id = $1 AND status = 'PENDING_APPROVAL'",
        [reqRow.id]
      );
      return {
        ok: false,
        clearButtons: true,
        notifyText: `⚠️ <b>ไม่สามารถอนุมัติคำขอเปลี่ยนตัวได้</b>\n\n${summary}\n\n<b>สาเหตุ:</b> ${escapeHtml(validation.reason)}\n\n<i>คำขอนี้ถูกปิดอัตโนมัติแล้ว</i>`,
        message: validation.reason
      };
    }

    const upd = await pool.query(
      "UPDATE swap_requests SET status = 'APPROVED', updated_at = NOW() WHERE id = $1 AND status = 'PENDING_APPROVAL' RETURNING *",
      [reqRow.id]
    );
    if (upd.rowCount === 0) return { ok: false, clearButtons: true, message: 'รายการนี้ถูกดำเนินการไปแล้ว' };

    const { assignA, assignB } = validation;
    const reasonLabel = mode === 'swap'
      ? `แลกเวรออนไลน์ (${reqRow.requester_id} ↔ ${reqRow.target_id}): ${reqRow.reason || '-'}`
      : `เปลี่ยนตัวออนไลน์ (${reqRow.requester_id} -> ${reqRow.target_id}): ${reqRow.reason || '-'}`;

    assignA.proctorId = reqRow.target_id;
    assignA.source = 'manual';
    assignA.reason = reasonLabel;
    if (mode === 'swap' && assignB) {
      assignB.proctorId = reqRow.requester_id;
      assignB.source = 'manual';
      assignB.reason = reasonLabel;
    }

    if (Array.isArray(state.confirmedAssignments)) {
      const confA = state.confirmedAssignments.find(a => a.id === assignA.id);
      if (confA) {
        confA.proctorId = reqRow.target_id;
        confA.source = 'manual';
        confA.reason = reasonLabel;
      }
      if (mode === 'swap' && assignB) {
        const confB = state.confirmedAssignments.find(a => a.id === assignB.id);
        if (confB) {
          confB.proctorId = reqRow.requester_id;
          confB.source = 'manual';
          confB.reason = reasonLabel;
        }
      }
    }

    state.auditLogs = Array.isArray(state.auditLogs) ? state.auditLogs : [];
    state.auditLogs.push({
      id: `AUD_${Date.now()}`,
      timestamp: new Date().toISOString(),
      actor: isAdmin ? 'ADMIN' : (actorProctorId || 'APPROVER'),
      action: mode === 'swap' ? 'TELEGRAM_MUTUAL_SWAP_APPROVED' : 'TELEGRAM_SWAP_APPROVED',
      entityType: 'ASSIGNMENT',
      entityId: assignA.id,
      oldValue: reqRow.requester_id,
      newValue: reqRow.target_id,
      details: mode === 'swap'
        ? `อนุมัติแลกเวร ${reqRow.requester_id} (${reqRow.session_id}) ↔ ${reqRow.target_id} (${reqRow.target_session_id})`
        : `อนุมัติเปลี่ยนตัว ${reqRow.requester_id} → ${reqRow.target_id} (${reqRow.session_id})`
    });
    state.dataRevision = (Number(state.dataRevision) || 0) + 1;
    state.updatedAt = Date.now();
    await saveAppState(state, stateFile);

    const reqChatId = await getChatId(pool, reqRow.requester_id);
    const tgtChatId = await getChatId(pool, reqRow.target_id);
    const doneMsg = `✅ <b>อนุมัติเปลี่ยนตัวผู้คุมสอบเรียบร้อยแล้ว</b>\n\n${summary}\n\nตารางคุมสอบในระบบได้รับการอัปเดตแล้ว`;
    if (reqChatId) await sendTelegramMessage(reqChatId, doneMsg);
    if (tgtChatId && tgtChatId !== reqChatId) await sendTelegramMessage(tgtChatId, doneMsg);

    return { ok: true, status: 'APPROVED', request: upd.rows[0] };
  }

  return { ok: false, message: 'คำสั่งไม่ถูกต้อง' };
}

export function startTelegramPolling({ pool, getAppState, saveAppState, stateFile }) {
  if (pollingStarted || !isTelegramConfigured()) return;
  pollingStarted = true;
  console.log('🤖 [Telegram] Long Polling started');

  const pollLoop = async () => {
    while (pollingStarted) {
      try {
        const res = await fetch(`https://api.telegram.org/bot${getBotToken()}/getUpdates?timeout=25&offset=${pollingOffset}`);
        const data = await res.json();
        if (data?.ok && Array.isArray(data.result)) {
          for (const update of data.result) {
            pollingOffset = update.update_id + 1;
            console.log('📩 [Telegram] Update received:', update.update_id, update.message?.text || update.callback_query?.data || 'other');

            if (update.message?.text) {
              const text = update.message.text.trim();
              const chatId = String(update.message.chat.id);
              const username = update.message.from?.username || null;
              const cmdMatch = text.match(/^\/(?:start|link)(?:@[A-Za-z0-9_]+)?(?:\s+([A-Za-z0-9_-]+))?$/i);
              const pinMatch = text.match(/^(\d{6})$/);
              const token = (cmdMatch?.[1] || pinMatch?.[1] || '').trim();

              if (token) {
                const tokRes = await pool.query(
                  'SELECT proctor_id FROM telegram_link_tokens WHERE token = $1 AND expires_at > NOW()',
                  [token]
                );
                if (tokRes.rows.length > 0) {
                  const proctorId = tokRes.rows[0].proctor_id;
                  if (!isSharedTestMode()) {
                    await pool.query('DELETE FROM telegram_links WHERE chat_id = $1 AND proctor_id <> $2', [chatId, proctorId]);
                  }
                  await pool.query(
                    `INSERT INTO telegram_links (proctor_id, chat_id, telegram_username, linked_at)
                     VALUES ($1, $2, $3, NOW())
                     ON CONFLICT (proctor_id) DO UPDATE SET chat_id = EXCLUDED.chat_id, telegram_username = EXCLUDED.telegram_username, linked_at = NOW()`,
                    [proctorId, chatId, username]
                  );
                  await pool.query('DELETE FROM telegram_link_tokens WHERE token = $1', [token]);
                  await sendTelegramMessage(chatId, `✅ <b>เชื่อมต่อบัญชี ETMS เรียบร้อยแล้ว</b>\nรหัสบุคลากร: <b>${escapeHtml(proctorId)}</b>\n\nท่านสามารถกลับไปดูหน้าเว็บ ETMS ได้เลย ระบบอัปเดตสถานะให้อัตโนมัติแล้วครับ`);
                } else {
                  await sendTelegramMessage(chatId, '⚠️ รหัสเชื่อมบัญชีหมดอายุหรือไม่ถูกต้อง กรุณากดปุ่ม <b>เชื่อมต่อ Telegram</b> ในหน้าเว็บ ETMS เพื่อรับรหัส 6 หลักใหม่ครับ');
                }
              } else {
                await sendTelegramMessage(
                  chatId,
                  '👋 <b>สวัสดีครับ! นี่คือบอทศูนย์สอบ ETMS</b>\n\nวิธีเชื่อมต่อบัญชี:\nกรุณาพิมพ์ <b>รหัสตัวเลข 6 หลัก</b> ที่แสดงบนหน้าเว็บ ETMS แล้วส่งมาในแชทนี้ได้เลยครับ (เช่น <code>482915</code>)'
                );
              }
            }

            if (update.callback_query) {
              const cb = update.callback_query;
              const cbData = String(cb.data || '');
              const fromChatId = String(cb.from?.id || '');

              if (cbData.startsWith('checkin_')) {
                const checkinResult = await handleTelegramCheckinCallback({
                  pool,
                  getAppState,
                  stateFile,
                  cbData,
                  fromChatId
                });
                await answerCallback(cb.id, checkinResult.toastText || (checkinResult.ok ? 'บันทึกเช็คอินเรียบร้อย' : 'ไม่สามารถเช็คอินได้'));
                if (checkinResult.clearButtons && cb.message?.chat?.id && cb.message?.message_id) {
                  await clearInlineButtons(cb.message.chat.id, cb.message.message_id);
                }
                if (checkinResult.notifyText && cb.message?.chat?.id) {
                  await sendTelegramMessage(cb.message.chat.id, checkinResult.notifyText);
                }
                continue;
              }

              const [action, reqId] = cbData.split(':');
              const reqRes = await pool.query('SELECT * FROM swap_requests WHERE id = $1', [reqId || '']);
              if (reqRes.rows.length === 0) {
                await answerCallback(cb.id, 'ไม่พบคำขอนี้ในระบบ');
                continue;
              }
              const row = reqRes.rows[0];
              let allowedActorIds = [];
              if (action.startsWith('req_')) {
                allowedActorIds = [row.requester_id];
              } else if (action.startsWith('tgt_')) {
                allowedActorIds = [row.target_id];
              } else {
                const curState = await getAppState(stateFile).catch(() => null);
                allowedActorIds = [
                  row.approver_id || curState?.settings?.approver?.primaryProctorId || '100114',
                  curState?.settings?.approver?.backupProctorId || '660112230048'
                ].filter(Boolean);
              }
              const allowedChatMap = new Map();
              for (const aid of allowedActorIds) {
                const cid = await getChatId(pool, aid);
                if (cid) allowedChatMap.set(cid, aid);
              }
              if (allowedChatMap.size > 0 && !allowedChatMap.has(fromChatId)) {
                await answerCallback(cb.id, 'บัญชี Telegram นี้ไม่มีสิทธิ์กดรายการนี้');
                continue;
              }
              const expectedId = allowedChatMap.get(fromChatId) || allowedActorIds[0] || null;
              const result = await handleSwapRequestAction({
                action,
                requestId: reqId,
                actorProctorId: expectedId,
                isAdmin: false,
                pool,
                getAppState,
                saveAppState,
                stateFile
              });
              await answerCallback(cb.id, result.ok ? 'บันทึกเรียบร้อย' : (result.message || 'ไม่สามารถดำเนินการได้'));
              if ((result.ok || result.clearButtons) && cb.message?.chat?.id && cb.message?.message_id) {
                await clearInlineButtons(cb.message.chat.id, cb.message.message_id);
              }
              if (result.notifyText && cb.message?.chat?.id) {
                await sendTelegramMessage(cb.message.chat.id, result.notifyText);
              }
            }
          }
        }
        if (data && !data.ok) {
          console.error('⚠️ [Telegram] getUpdates error:', data.description || data);
          await new Promise(r => setTimeout(r, 3000));
        }
      } catch (e) {
        console.error('⚠️ [Telegram] Polling error:', e.message);
        await new Promise(r => setTimeout(r, 3000));
      }
    }
  };
  pollLoop();
}
