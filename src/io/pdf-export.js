/**
 * โมดูลส่งออก PDF และใบลงนามผู้คุมสอบ (PDF & Sign-off Sheet Exporter)
 * ตามข้อกำหนด 7.10:
 * "ส่งออก PDF สำหรับพิมพ์ ใช้ฟอนต์ไทย Sarabun ให้แสดงถูกต้อง
 *  มีใบลงนามผู้คุมสอบ (รายห้อง/รายรอบ) พร้อมช่องลายมือชื่อและเวลามา-กลับ"
 */

import { formatThaiDate, formatThaiTimeRange, formatThaiTime } from '../utils/thai-date.js';
import { getSessionDutyTime } from '../data/models.js';
import { BRU_LOGO_DATA_URI, THAI_GARUDA_LOGO_DATA_URI } from '../data/branding.js';
import { icon } from '../ui/icons.js';
import { computeFreeformSeatNumberMap, renderArchRoomShellHtml } from './floorplan-layout.js';

/**
 * เปิดหน้าต่างใบลงนามผู้คุมสอบพร้อมพิมพ์ (Printable Sign-off Sheets)
 * @param {Object} params
 * @param {import('../data/models.js').ProctorAssignment[]} params.assignments
 * @param {import('../data/models.js').ExamSession[]} params.sessions
 * @param {import('../data/models.js').Proctor[]} params.proctors
 * @param {import('../data/models.js').Room[]} params.rooms
 * @param {import('../data/models.js').RoomAllocation[]} params.allocations
 * @param {typeof import('../data/settings.js').DEFAULT_SETTINGS} params.settings
 */
export function openPrintableSignoffSheets({ assignments = [], sessions = [], proctors = [], rooms = [], allocations = [], settings }) {
  const sessionMap = new Map(sessions.map(s => [s.id, s]));
  const proctorMap = new Map(proctors.map(p => [p.id, p]));
  const roomMap = new Map(rooms.map(r => [r.id, r]));

  // สร้าง HTML Document สำหรับพิมพ์
  let html = `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <title>ใบลงนามและบัญชีรายชื่อผู้คุมสอบ</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Sarabun:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400&display=swap" rel="stylesheet">
  <style>
    @page {
      size: A4 portrait;
      margin: 15mm 15mm 15mm 15mm;
    }
    * {
      box-sizing: border-box;
      font-family: 'Sarabun', sans-serif;
    }
    body {
      margin: 0;
      color: #1e293b;
      background: #f8fafc;
      font-size: 13pt;
      line-height: 1.4;
    }
    .page-sheet {
      background: white;
      padding: 20px;
      margin: 20px auto;
      max-width: 210mm;
      min-height: 297mm;
      box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1);
      page-break-after: always;
    }
    .order-table-scroll {
      width: 100%;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
    }

    @media (max-width: 640px) {
      .document-page-wrap {
        padding: 16px 14px !important;
      }
      .order-divider {
        letter-spacing: 0 !important;
        white-space: nowrap !important;
        overflow: hidden !important;
      }
      .order-preamble {
        text-align: left !important;
        text-indent: 24px !important;
        font-size: 14px !important;
      }
      table.order-table {
        min-width: 560px;
        font-size: 13px !important;
      }
    }

    @media print {
      body { background: white; }
      .page-sheet {
        margin: 0;
        padding: 0;
        box-shadow: none;
        page-break-after: always;
      }
      .no-print { display: none !important; }
    }
    .header {
      text-align: center;
      margin-bottom: 20px;
      border-bottom: 2px solid #334155;
      padding-bottom: 12px;
    }
    .header h2 { margin: 0 0 6px 0; font-size: 17pt; font-weight: 700; }
    .header h3 { margin: 0 0 6px 0; font-size: 14pt; font-weight: 600; color: #334155; }
    .header p { margin: 0; font-size: 12pt; color: #475569; }
    .meta-box {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px 16px;
      background: #f1f5f9;
      padding: 10px 14px;
      border-radius: 6px;
      margin-bottom: 16px;
      font-size: 12pt;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 10px;
    }
    th, td {
      border: 1px solid #475569;
      padding: 8px 10px;
      text-align: left;
    }
    th {
      background: #e2e8f0;
      font-weight: 600;
      text-align: center;
      font-size: 12pt;
    }
    td.center { text-align: center; }
    .sig-cell {
      height: 48px;
      vertical-align: bottom;
      text-align: center;
      color: #94a3b8;
      font-size: 10pt;
    }
    .notes-section {
      margin-top: 24px;
      border: 1px dashed #94a3b8;
      padding: 12px;
      border-radius: 4px;
      font-size: 11pt;
    }
    .sign-footer {
      display: flex;
      justify-content: flex-end;
      margin-top: 36px;
      padding-right: 20px;
      font-size: 12pt;
      text-align: center;
    }
    .print-bar {
      position: sticky;
      top: 0;
      background: #1e40af;
      color: white;
      padding: 12px 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      z-index: 1000;
      box-shadow: 0 2px 4px rgba(0,0,0,0.15);
    }
    .btn-print {
      background: #22c55e;
      color: white;
      border: none;
      padding: 8px 20px;
      font-size: 14pt;
      font-weight: 600;
      border-radius: 6px;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .btn-print:hover { background: #16a34a; }
  </style>
</head>
<body>
  <div class="print-bar no-print">
    <div style="font-size: 14pt; font-weight: 600;">🖨️ แสดงตัวอย่างเอกสารสำหรับพิมพ์ / บันทึกเป็น PDF</div>
    <button class="btn-print" onclick="window.print()">กดพิมพ์หน้านี้ (Print / Save as PDF)</button>
  </div>
`;

  // สร้างใบลงนามแยกตามรอบสอบและห้อง
  for (const session of sessions) {
    const duty = getSessionDutyTime(session);
    const sessionAllocs = allocations
      .filter(al => al.sessionId === session.id)
      .slice()
      .sort((a, b) => {
        const ra = roomMap.get(a.roomId);
        const rb = roomMap.get(b.roomId);
        const na = ra?.roomNumber != null ? Number(ra.roomNumber) : 9999;
        const nb = rb?.roomNumber != null ? Number(rb.roomNumber) : 9999;
        return na !== nb ? na - nb : String(a.roomId || '').localeCompare(String(b.roomId || ''));
      });

    for (const alloc of sessionAllocs) {
      const room = roomMap.get(alloc.roomId);
      const roomAssigns = assignments.filter(a => a.allocationId === alloc.id);

      html += `
  <div class="page-sheet">
    <div class="header">
      <h2>ใบลงนามปฏิบัติหน้าที่ผู้คุมสอบ</h2>
      <h3>${settings.project.universityName}</h3>
      <p>${settings.project.name} (${settings.project.clientOrganization})</p>
    </div>

    <div class="meta-box">
      <div><strong>การสอบ:</strong> ${session.name}</div>
      <div><strong>วันที่:</strong> ${formatThaiDate(session.date, true)}</div>
      <div><strong>เวลาสอบจริง:</strong> ${formatThaiTimeRange(session.startTime, session.endTime)}</div>
      <div><strong>เวลาปฏิบัติงาน:</strong> ${formatThaiTimeRange(duty.dutyStart, duty.dutyEnd)}</div>
      <div><strong>ห้องสอบ:</strong> ${room ? room.name : alloc.roomId} (${room ? room.building : ''})</div>
      <div><strong>จำนวนผู้เข้าสอบในห้อง:</strong> ${alloc.examineesInRoom} คน</div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width: 8%;">ลำดับ</th>
          <th style="width: 15%;">บทบาท</th>
          <th style="width: 25%;">ชื่อ - นามสกุล</th>
          <th style="width: 20%;">สังกัด / คณะ</th>
          <th style="width: 12%;">เวลามา</th>
          <th style="width: 12%;">เวลากลับ</th>
          <th style="width: 18%;">ลายมือชื่อ</th>
        </tr>
      </thead>
      <tbody>
`;

      if (roomAssigns.length === 0) {
        html += `<tr><td colspan="7" class="center" style="padding: 20px; color: #ef4444;">-- ยังไม่ได้จัดผู้คุมสอบในห้องนี้ --</td></tr>`;
      } else {
        // เรียงให้ chief อยู่ลำดับแรก
        const sorted = [...roomAssigns].sort((x, y) => (x.role === 'chief' ? -1 : 1));
        sorted.forEach((a, idx) => {
          const p = proctorMap.get(a.proctorId);
          const roleBadge = a.role === 'chief' ? 'หัวหน้าห้องสอบ' : 'ผู้คุมร่วม';
          html += `
        <tr>
          <td class="center">${idx + 1}</td>
          <td class="center"><strong>${roleBadge}</strong></td>
          <td>${p ? `${p.firstName} ${p.lastName}` : a.proctorId}</td>
          <td>${p ? p.department : '-'}</td>
          <td class="center">.... : ....</td>
          <td class="center">.... : ....</td>
          <td class="sig-cell">ลงชื่อ ...............................</td>
        </tr>`;
        });
      }

      html += `
      </tbody>
    </table>

    <div class="notes-section">
      <strong>ข้อปฏิบัติสำหรับผู้คุมสอบ:</strong><br>
      1. กรุณามารายงานตัวและรับแบบทดสอบก่อนเวลาสอบอย่างน้อย ${session.prepMinutes} นาที (${formatThaiTime(duty.dutyStart)})<br>
      2. ตรวจสอบบัตรประจำตัวผู้เข้าสอบ และห้ามนำอุปกรณ์สื่อสารทุกชนิดเข้าห้องสอบโดยเด็ดขาด<br>
      3. เมื่อหมดเวลาสอบ กรุณานับจำนวนกระดาษคำตอบให้ครบถ้วนก่อนปล่อยผู้เข้าสอบ และส่งคืน ณ กองกลาง
    </div>

    <div class="sign-footer">
      <div>
        ลงชื่อ ..............................................................<br>
        (..............................................................)<br>
        หัวหน้ากองอำนวยการประสานงานสอบ
      </div>
    </div>
  </div>`;
    }

    // สร้างใบรายชื่อผู้คุมสำรองประจำรอบ
    const reserves = assignments.filter(a => a.sessionId === session.id && a.role === 'reserve');
    if (reserves.length > 0) {
      html += `
  <div class="page-sheet">
    <div class="header">
      <h2>บัญชีรายชื่อผู้คุมสอบสำรอง (Reserve Proctors)</h2>
      <h3>${settings.project.universityName}</h3>
      <p>${session.name} | วันที่ ${formatThaiDate(session.date, true)} (${formatThaiTimeRange(session.startTime, session.endTime)})</p>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width: 8%;">ลำดับ</th>
          <th style="width: 25%;">ชื่อ - นามสกุล</th>
          <th style="width: 22%;">สังกัด / คณะ</th>
          <th style="width: 15%;">เบอร์โทรศัพท์</th>
          <th style="width: 15%;">เวลามาถึง</th>
          <th style="width: 15%;">ลายมือชื่อ</th>
        </tr>
      </thead>
      <tbody>
`;
      reserves.forEach((r, idx) => {
        const p = proctorMap.get(r.proctorId);
        html += `
        <tr>
          <td class="center">${idx + 1}</td>
          <td>${p ? `${p.firstName} ${p.lastName}` : r.proctorId}</td>
          <td>${p ? p.department : '-'}</td>
          <td class="center">${p ? p.phone : '-'}</td>
          <td class="center">.... : ....</td>
          <td class="sig-cell">ลงชื่อ .......................</td>
        </tr>`;
      });
      html += `
      </tbody>
    </table>
    <div class="notes-section" style="margin-top: 30px;">
      * ผู้คุมสอบสำรองกรุณาพร้อมปฏิบัติหน้าที่ ณ ห้องกองกลาง หากมีห้องสอบใดเกิดเหตุขัดข้อง ผู้ประสานงานจะมอบหมายให้เข้าปฏิบัติหน้าที่แทนทันที
    </div>
  </div>`;
    }
  }

  html += `
</body>
</html>`;

  renderAndPrintHTML(html);
}

/**
 * เปิดหน้าต่างใบแจ้งตารางปฏิบัติหน้าที่คุมสอบเฉพาะบุคคล (Personal Duty Schedule & Sign-off Sheet)
 * @param {Object} params
 * @param {import('../data/models.js').Proctor} params.proctor
 * @param {import('../data/models.js').ProctorAssignment[]} params.assignments
 * @param {import('../data/models.js').ExamSession[]} params.sessions
 * @param {import('../data/models.js').Room[]} params.rooms
 * @param {typeof import('../data/settings.js').DEFAULT_SETTINGS} params.settings
 */
export function openPersonalDutySheet({ proctor, assignments, sessions, rooms, settings }) {
  if (!proctor) return;
  const sessionMap = new Map(sessions.map(s => [s.id, s]));
  const roomMap = new Map(rooms.map(r => [r.id, r]));

  // ดึงเฉพาะรอบสอบของ proctor คนนี้
  const myAssigns = assignments.filter(a => a.proctorId === proctor.id);

  let html = `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <title>ตารางปฏิบัติหน้าที่คุมสอบ - ${proctor.firstName} ${proctor.lastName}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Sarabun:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400&display=swap" rel="stylesheet">
  <style>
    @page {
      size: A4 portrait;
      margin: 15mm 15mm 15mm 15mm;
    }
    * {
      box-sizing: border-box;
      font-family: 'Sarabun', sans-serif;
    }
    body {
      margin: 0;
      color: #1e293b;
      background: #f8fafc;
      font-size: 13pt;
      line-height: 1.4;
    }
    .page-sheet {
      background: white;
      padding: 24px;
      margin: 20px auto;
      max-width: 210mm;
      min-height: 297mm;
      box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1);
    }
    .order-table-scroll {
      width: 100%;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
    }

    @media (max-width: 640px) {
      .document-page-wrap {
        padding: 16px 14px !important;
      }
      .order-divider {
        letter-spacing: 0 !important;
        white-space: nowrap !important;
        overflow: hidden !important;
      }
      .order-preamble {
        text-align: left !important;
        text-indent: 24px !important;
        font-size: 14px !important;
      }
      table.order-table {
        min-width: 560px;
        font-size: 13px !important;
      }
    }

    @media print {
      body { background: white; }
      .page-sheet {
        margin: 0;
        padding: 0;
        box-shadow: none;
      }
      .no-print { display: none !important; }
    }
    .header {
      text-align: center;
      margin-bottom: 20px;
      border-bottom: 2px solid #334155;
      padding-bottom: 12px;
    }
    .header h2 { margin: 0 0 6px 0; font-size: 17pt; font-weight: 700; }
    .header h3 { margin: 0 0 6px 0; font-size: 14pt; font-weight: 600; color: #334155; }
    .header p { margin: 0; font-size: 12pt; color: #475569; }
    .meta-box {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px 16px;
      background: #f1f5f9;
      padding: 12px 16px;
      border-radius: 6px;
      margin-bottom: 18px;
      font-size: 12pt;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 10px;
    }
    th, td {
      border: 1px solid #475569;
      padding: 8px 10px;
      text-align: left;
    }
    th {
      background: #e2e8f0;
      font-weight: 600;
      text-align: center;
      font-size: 12pt;
    }
    td.center { text-align: center; }
    .notes-section {
      margin-top: 24px;
      border: 1px dashed #94a3b8;
      padding: 12px;
      border-radius: 4px;
      font-size: 11pt;
    }
    .sign-footer {
      margin-top: 40px;
      display: flex;
      justify-content: space-between;
      text-align: center;
      font-size: 12pt;
    }
    .print-bar {
      position: sticky;
      top: 0;
      background: #0f172a;
      color: white;
      padding: 12px 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      z-index: 1000;
    }
    .btn-print {
      background: #22c55e;
      color: white;
      border: none;
      padding: 8px 16px;
      border-radius: 6px;
      font-size: 12pt;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-print:hover { background: #16a34a; }
  </style>
</head>
<body>
  <div class="print-bar no-print">
    <div style="font-size: 14pt; font-weight: 600;">🖨️ ตารางคุมสอบส่วนบุคคล: ${proctor.firstName} ${proctor.lastName}</div>
    <button class="btn-print" onclick="window.print()">กดพิมพ์หน้านี้ (Print / Save as PDF)</button>
  </div>

  <div class="page-sheet">
    <div class="header">
      <h2>ใบแจ้งตารางและคำสั่งปฏิบัติหน้าที่คุมสอบ (รายบุคคล)</h2>
      <h3>${settings.project.universityName}</h3>
      <p>${settings.project.name} (${settings.project.clientOrganization})</p>
    </div>

    <div class="meta-box">
      <div><strong>ชื่อ - สกุล:</strong> ${proctor.firstName} ${proctor.lastName}</div>
      <div><strong>รหัสผู้คุมสอบ:</strong> ${proctor.id}</div>
      <div><strong>สังกัด / ส่วนงาน:</strong> ${proctor.department || '-'}</div>
      <div><strong>ประเภท:</strong> ${(proctor.proctorType === 'faculty' || proctor.role === 'teacher') ? 'อาจารย์ / ผู้คุมหลัก' : 'เจ้าหน้าที่ / ผู้คุมสอบ'}</div>
      <div><strong>เบอร์โทรศัพท์:</strong> ${proctor.phone || '-'}</div>
      <div><strong>อีเมล:</strong> ${proctor.email || '-'}</div>
    </div>

    <div style="font-weight: 600; font-size: 13pt; margin-bottom: 6px;">
      📋 รายการรอบสอบและห้องที่ได้รับมอบหมาย (รวม ${myAssigns.length} รอบ):
    </div>

    <table>
      <thead>
        <tr>
          <th style="width: 6%;">ลำดับ</th>
          <th style="width: 14%;">วันที่</th>
          <th style="width: 22%;">เวลาปฏิบัติงาน</th>
          <th style="width: 24%;">วิชา / การสอบ</th>
          <th style="width: 18%;">ห้องสอบ / อาคาร</th>
          <th style="width: 16%;">หน้าที่</th>
        </tr>
      </thead>
      <tbody>
`;

  if (myAssigns.length === 0) {
    html += `<tr><td colspan="6" class="center" style="padding: 24px; color: #64748b;">-- ยังไม่มีรอบสอบที่ได้รับมอบหมายในขณะนี้ --</td></tr>`;
  } else {
    // เรียงตามเวลาเริ่มสอบ
    const sorted = [...myAssigns].sort((a, b) => {
      const sa = sessionMap.get(a.sessionId);
      const sb = sessionMap.get(b.sessionId);
      if (!sa || !sb) return 0;
      return new Date(sa.startTime) - new Date(sb.startTime);
    });

    sorted.forEach((a, idx) => {
      const s = sessionMap.get(a.sessionId);
      const r = roomMap.get(a.roomId);
      if (!s) return;
      const duty = getSessionDutyTime(s);
      const roleText = a.role === 'chief' ? 'หัวหน้าห้องสอบ' : (a.role === 'reserve' ? 'ผู้คุมสอบสำรอง' : 'ผู้ช่วยคุมสอบ');
      const roomText = a.role === 'reserve' ? 'ห้องกองกลาง' : (r ? `${r.name} (${r.building})` : a.roomId);

      html += `
        <tr>
          <td class="center">${idx + 1}</td>
          <td class="center">${formatThaiDate(s.date)}</td>
          <td class="center">
            <strong>${formatThaiTimeRange(duty.dutyStart, duty.dutyEnd)}</strong><br>
            <span style="font-size: 10pt; color: #475569;">(เวลาสอบ: ${formatThaiTimeRange(s.startTime, s.endTime)})</span>
          </td>
          <td><strong>${s.name}</strong></td>
          <td class="center">${roomText}</td>
          <td class="center"><strong>${roleText}</strong></td>
        </tr>`;
    });
  }

  html += `
      </tbody>
    </table>

    <div class="notes-section">
      <strong>คำชี้แจงและแนวปฏิบัติสำหรับกรรมการคุมสอบ:</strong><br>
      1. กรุณาเข้ารายงานตัวและรับอุปกรณ์การสอบก่อนเริ่มเวลาสอบจริงอย่างน้อย 30 นาที ณ กองอำนวยการประสานงานสอบ<br>
      2. หากมีเหตุจำเป็นสุดวิสัยไม่สามารถมาปฏิบัติหน้าที่ได้ กรุณาติดต่อกองกลางล่วงหน้าเพื่อจัดผู้คุมสอบสำรองเข้าแทน<br>
      3. ปฏิบัติตามระเบียบการจัดสอบและรักษาความลับของข้อสอบอย่างเคร่งครัด
    </div>

    <div class="sign-footer">
      <div>
        ลงชื่อ ..............................................................<br>
        ( ${proctor.firstName} ${proctor.lastName} )<br>
        ผู้ปฏิบัติหน้าที่คุมสอบ
      </div>
      <div>
        ลงชื่อ ..............................................................<br>
        (..............................................................)<br>
        หัวหน้ากองอำนวยการประสานงานสอบ
      </div>
    </div>
  </div>
</body>
</html>`;

  renderAndPrintHTML(html);
}

/**
 * ฟังก์ชันเปิดหน้าต่างและสั่งพิมพ์เอกสารอย่างปลอดภัย (ป้องกัน about:blank#blocked ใน Chrome)
 * @param {string} html 
 */
function renderAndPrintHTML(html) {
  try {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const printWindow = window.open(blobUrl, '_blank');
    if (!printWindow || printWindow.closed || typeof printWindow.closed === 'undefined') {
      printViaHiddenIframe(html);
    }
  } catch (e) {
    printViaHiddenIframe(html);
  }
}

/**
 * สำรอง: พิมพ์ผ่าน iframe ซ่อนในหน้าเดิมกรณีบราวเซอร์บล็อกป๊อปอัป
 * @param {string} html 
 */
function printViaHiddenIframe(html) {
  let iframe = document.getElementById('print-service-iframe');
  if (!iframe) {
    iframe = document.createElement('iframe');
    iframe.id = 'print-service-iframe';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
  }
  const frameDoc = iframe.contentWindow.document;
  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();
  setTimeout(() => {
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
  }, 250);
}

/**
 * สร้าง HTML Diagram ของผังห้องสอบ (Seating Chart Diagram) สำหรับแสดงใน UI หรือพิมพ์ PDF
 * @param {import('../data/models.js').Room} room
 * @returns {string}
 */
export function renderSeatingPlanInnerDiagram(room, highlightSeat = null) {
  const isFrontBoth = room.doorPosition === 'front-both';
  const isRightSide = room.doorPosition === 'right-side-two' || room.doorPosition === 'right-side';
  const isLeftSide = room.doorPosition === 'left-side-two' || room.doorPosition === 'left-side';

  const disabledSet = new Set((room.disabledSeats || []).map(Number));
  const accessibleSet = new Set((room.accessibleSeats || []).map(Number));

  // หากผู้ดูแลปรับจัดวางผังอิสระ/สลับโต๊ะ/เพิ่ม-ลบที่นั่ง (Freeform Layout) แสดงตำแหน่งและลำดับตรงกันทันที (WYSIWYG)
  if (room.freeformLayout && (room.freeformLayout.isCustomized || room.freeformLayout.hasEdits) && Array.isArray(room.freeformLayout.seats) && room.freeformLayout.seats.length > 0) {
    const fSeats = room.freeformLayout.seats;
    const seatMap = computeFreeformSeatNumberMap(room, fSeats);
    const roomCodeAttr = room.roomCode || room.code || room.id;
    const seatsHtml = fSeats.map(s => {
      const dId = Number(s.deskId);
      const isDis = disabledSet.has(dId);
      const isAcc = accessibleSet.has(dId);
      const assignedSeat = isDis ? '—' : String(seatMap.get(dId) ?? dId);
      const isHl = highlightSeat !== null && !isDis && (String(assignedSeat) === String(highlightSeat) || String(dId) === String(highlightSeat));
      const status = isDis ? 'disabled' : (isAcc ? 'accessible' : 'normal');
      const cls = `seat-cell arch-viewer-seat ${s.w <= 42 ? 'is-compact' : ''} ${isDis ? 'seat-cell-disabled' : (isAcc ? 'seat-cell-accessible' : '')} ${isHl ? 'is-seat-selected' : ''}`;
      return `
        <div class="${cls}"
             data-seat="${isDis ? '' : assignedSeat}"
             data-desk="${dId}"
             data-desk-id="${dId}"
             data-room="${roomCodeAttr}"
             data-room-id="${room.id}"
             data-status="${status}"
             style="left: ${s.x}px; top: ${s.y}px; width: ${s.w}px; height: ${s.h}px;"
             title="${isDis ? `โต๊ะตัวที่ ${dId} (ปิดที่นั่ง / ชำรุด)` : `ที่นั่งสอบ #${assignedSeat} (โต๊ะที่ ${dId}) • คลิกเพื่อดูรายละเอียด`}">
          ${assignedSeat}
        </div>
      `;
    }).join('');

    const stageHtml = renderArchRoomShellHtml(room, {
      seatsHtml,
      labels: room.freeformLayout.labels || [],
      arrows: room.freeformLayout.arrows || [],
      blanks: room.freeformLayout.blanks || [],
      showGrid: false,
      showBoundsHint: false
    });

    return `
      <div class="seating-plan-room-box pdf-style-room-box" style="width: 100%; box-sizing: border-box; border: 1.5px solid var(--border-subtle, #CBD5E1); border-radius: 12px; background: #FFFFFF; box-shadow: 0 2px 6px rgba(0,0,0,0.05); overflow: hidden; padding: 10px 8px;">
        <div class="arch-stage-scroll-wrap">
          ${stageHtml}
        </div>
        ${(disabledSet.size > 0 || accessibleSet.size > 0) ? `
          <div style="display: flex; justify-content: center; gap: 16px; margin-top: 10px; font-size: 11.5px; color: #64748B; flex-wrap: wrap; padding-top: 8px; border-top: 1px dashed #E2E8F0; width: 100%;">
            <span style="display: flex; align-items: center; gap: 5px;">
              <span style="width: 14px; height: 12px; border: 1px solid #475569; display: inline-block; background: #FFFFFF;"></span> ใช้งานปกติ
            </span>
            ${disabledSet.size > 0 ? `<span style="display: flex; align-items: center; gap: 5px;"><span style="width: 14px; height: 12px; border: 1px solid #EF4444; display: inline-block; background: #FEE2E2;"></span> ปิดที่นั่ง (${disabledSet.size} ที่)</span>` : ''}
            ${accessibleSet.size > 0 ? `<span style="display: flex; align-items: center; gap: 5px;"><span style="width: 14px; height: 12px; border: 1px solid #3B82F6; display: inline-block; background: #EFF6FF;"></span> ที่นั่งพิเศษ (${accessibleSet.size} ที่)</span>` : ''}
          </div>
        ` : ''}
      </div>
    `;
  }

  // Pre-calculate active sequential numbering for usable desks (so printed door sign & seating plan match examinee cards)
  let activeExamineeSeq = room.seatStart !== undefined ? room.seatStart : 1;
  const deskToExamineeMap = new Map();
  if (room.layoutType === 'trapezoid-rows' && room.rows) {
    room.rows.forEach(r => {
      (r.left || []).forEach(d => { if (!disabledSet.has(d)) deskToExamineeMap.set(d, activeExamineeSeq++); });
      (r.right || []).forEach(d => { if (!disabledSet.has(d)) deskToExamineeMap.set(d, activeExamineeSeq++); });
    });
  } else if ((room.layoutType === 'grid-rows' || room.layoutType === 'staggered-rows') && room.rows) {
    room.rows.forEach(r => {
      (r.left || []).forEach(d => { if (!disabledSet.has(d)) deskToExamineeMap.set(d, activeExamineeSeq++); });
      (r.right || []).forEach(d => { if (!disabledSet.has(d)) deskToExamineeMap.set(d, activeExamineeSeq++); });
    });
  } else if (room.blocks) {
    room.blocks.forEach(b => {
      (b.columns || []).forEach(col => {
        col.forEach(d => { if (!disabledSet.has(d)) deskToExamineeMap.set(d, activeExamineeSeq++); });
      });
    });
  }

  // Helper: subtle walkway arrow SVG matching the official 10-room PDF
  const walkwayDownArrow = `<svg class="pdf-walkway-arrow" width="14" height="22" viewBox="0 0 14 22" fill="none" aria-hidden="true"><path d="M5 1H9V13H13L7 20.5L1 13H5V1Z" fill="#F1F5F9" stroke="#94A3B8" stroke-width="1.1"/></svg>`;
  const walkwayRightArrow = `<svg class="pdf-row-arrow" width="18" height="12" viewBox="0 0 18 12" fill="none" aria-hidden="true"><path d="M1 4H11V1L17 6L11 11V8H1V4Z" fill="#F1F5F9" stroke="#94A3B8" stroke-width="1.1"/></svg>`;

  // Helper to render seat cell with synced status (closed/disabled or accessible)
  const renderCell = (s, compact = false) => {
    const isDisabled = disabledSet.has(s);
    const isAcc = accessibleSet.has(s);
    const assignedSeat = isDisabled ? '—' : (deskToExamineeMap.get(s) || s);
    let cls = compact ? 'seat-cell seat-cell-compact pdf-table-seat' : 'seat-cell pdf-table-seat';
    let title = isDisabled ? `โต๊ะตัวที่ ${s} (ปิดที่นั่ง / ชำรุด)` : `ที่นั่งสอบ #${assignedSeat} (โต๊ะที่ ${s}) • คลิกเพื่อดูรายละเอียดผู้เข้าสอบ`;
    const baseSizeStyle = compact
      ? 'min-width: 38px; height: 32px; font-size: 13px; border-radius: 0; padding: 0 3px;'
      : 'min-width: 58px; height: 36px; font-size: 14.5px; border-radius: 0; padding: 0 6px;';
    let extraStyle = `position: relative; display: inline-flex; align-items: center; justify-content: center; ${baseSizeStyle} font-weight: 700; box-sizing: border-box; cursor: pointer; user-select: none; background: #FFFFFF; color: #0F172A; border: 1px solid #475569; transition: background-color 0.15s ease, box-shadow 0.15s ease;`;

    const isTargetSeat = highlightSeat !== null && highlightSeat !== undefined && String(highlightSeat) !== '' && !isDisabled && String(assignedSeat) === String(highlightSeat);
    if (isDisabled) {
      cls += ' seat-cell-disabled';
      extraStyle += ' background: #FEE2E2 !important; border-color: #EF4444 !important; color: #DC2626 !important; font-weight: 800; z-index: 1;';
    } else if (isTargetSeat) {
      cls += ' seat-cell-highlighted';
      title = `ตำแหน่งที่นั่งสอบของท่าน: #${assignedSeat} (โต๊ะที่ ${s})`;
      extraStyle += ' background: #FEF3C7 !important; border: 2px solid #D97706 !important; color: #92400E !important; font-weight: 800; box-shadow: inset 0 0 0 1px #F59E0B; z-index: 3;';
    } else if (isAcc) {
      cls += ' seat-cell-accessible';
      title += ' • ที่นั่งพิเศษ (Priority seat)';
      extraStyle += ' background: #EFF6FF !important; border-color: #3B82F6 !important; color: #1E40AF !important; font-weight: 800; z-index: 1;';
    }

    const badge = isDisabled
      ? `<span style="position: absolute; top: 1px; right: 1px; background: #EF4444; color: white; border-radius: 50%; width: 11px; height: 11px; font-size: 7.5px; display: inline-flex; align-items: center; justify-content: center; font-weight: 800; line-height: 1;">${icon('close', 8)}</span>`
      : (isAcc ? `<span style="position: absolute; top: 1px; right: 2px; font-size: 9px; line-height: 1; color: #2563EB;">${icon('star', 9)}</span>` : '');

    const rCode = room.roomCode || room.code || room.id;
    return `<div class="${cls}" data-seat="${assignedSeat}" data-desk="${s}" data-room="${rCode}" title="${title}" style="${extraStyle}">${assignedSeat}${badge}</div>`;
  };

  let desksHtml = '';

  if (room.layoutType === 'trapezoid-rows' && room.rows) {
    // ห้อง 5 (17201 - หงส์พันธ์ สโลปใหญ่ 80 ที่นั่ง)
    desksHtml = `
      <div class="trapezoid-rows-wrapper pdf-rows-layout" style="display: flex; flex-direction: column; gap: 10px; align-items: center; width: 100%; margin-top: 10px;">
        ${room.rows.map(r => `
          <div class="trapezoid-row pdf-row-line" style="display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%;">
            <div class="trapezoid-row-label" style="font-size: 11.5px; color: #64748B; width: 46px; text-align: right; font-weight: 700; white-space: nowrap; flex-shrink: 0;">แถวที่ ${r.rowNum}</div>
            ${walkwayRightArrow}
            <div class="pdf-row-group" style="display: inline-flex; gap: 0;">
              ${r.left.map(s => renderCell(s, true)).join('')}
            </div>
            <div class="trapezoid-aisle pdf-center-aisle" style="min-width: 28px; display: inline-flex; align-items: center; justify-content: center; font-size: 10px; color: #94A3B8; font-weight: 600;"></div>
            <div class="pdf-row-group" style="display: inline-flex; gap: 0;">
              ${r.right.map(s => renderCell(s, true)).join('')}
            </div>
          </div>
        `).join('')}
      </div>
    `;
  } else if ((room.layoutType === 'grid-rows' || room.layoutType === 'staggered-rows') && room.rows) {
    // ห้อง 6 (17205 - สุตปัญญา สับหว่าง 40 ที่นั่ง) หรือ ห้อง 7 (17206 - วงษ์แก้ว 5 แถว 40 ที่นั่ง)
    desksHtml = `
      <div class="pdf-rows-layout" style="display: flex; flex-direction: column; gap: 12px; align-items: center; width: 100%; margin-top: 10px;">
        ${room.rows.map(r => `
          <div class="pdf-row-line" style="display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%;">
            <div class="trapezoid-row-label" style="font-size: 11.5px; color: #64748B; width: 46px; text-align: right; font-weight: 700; white-space: nowrap; flex-shrink: 0;">แถวที่ ${r.rowNum}</div>
            <div style="width: 18px; display: inline-flex; justify-content: center;">${r.left ? walkwayRightArrow : ''}</div>
            ${r.left ? `
              <div class="pdf-row-group" style="display: inline-flex; gap: 0;">
                ${r.left.map(s => renderCell(s)).join('')}
              </div>
            ` : `
              <div class="pdf-row-group" style="display: inline-flex; gap: 0; visibility: hidden;" aria-hidden="true">
                <div class="seat-cell pdf-table-seat" style="min-width: 58px; height: 36px;">000</div>
                <div class="seat-cell pdf-table-seat" style="min-width: 58px; height: 36px;">000</div>
                <div class="seat-cell pdf-table-seat" style="min-width: 58px; height: 36px;">000</div>
                <div class="seat-cell pdf-table-seat" style="min-width: 58px; height: 36px;">000</div>
              </div>
            `}
            <div class="pdf-center-aisle" style="min-width: 34px; display: inline-flex; align-items: center; justify-content: center;">${r.right ? walkwayRightArrow : ''}</div>
            ${r.right ? `
              <div class="pdf-row-group" style="display: inline-flex; gap: 0;">
                ${r.right.map(s => renderCell(s)).join('')}
              </div>
            ` : `
              <div class="pdf-row-group" style="display: inline-flex; gap: 0; visibility: hidden;" aria-hidden="true">
                <div class="seat-cell pdf-table-seat" style="min-width: 58px; height: 36px;">000</div>
                <div class="seat-cell pdf-table-seat" style="min-width: 58px; height: 36px;">000</div>
                <div class="seat-cell pdf-table-seat" style="min-width: 58px; height: 36px;">000</div>
                <div class="seat-cell pdf-table-seat" style="min-width: 58px; height: 36px;">000</div>
              </div>
            `}
          </div>
        `).join('')}
      </div>
    `;
  } else if (room.blocks) {
    // คอลัมน์บล็อกตามแบบ PDF (ห้อง 1, 2, 3, 4, 8, 9, 10) — โต๊ะชิดติดกันในบล็อก + ช่องทางเดินพร้อมลูกศร ↓
    const isRoom9BottomAlign = room.roomCode === '17212' || room.id === 'R09';
    const isRoom4EmptyRightCol = room.roomCode === '17111' || room.id === 'R04';
    const blockGridCols = room.blocks.map((b, idx) => {
      const colCount = (isRoom4EmptyRightCol && idx === room.blocks.length - 1 && b.columns.length === 1) ? 2 : ((b.columns || []).length || 1);
      return `minmax(0, ${colCount}fr)`;
    });
    // Build CSS grid track template for mobile: [walkway] [block0] [walkway] [block1] ... (+ trailing walkway for left-door rooms)
    const gridTracks = [];
    room.blocks.forEach((b, idx) => {
      gridTracks.push('14px');
      gridTracks.push(blockGridCols[idx]);
    });
    if (isLeftSide) gridTracks.push('14px');

    let runningRowNum = 1;
    const renderWalkwayLane = (label = 'ทางเดิน') => `
      <div class="pdf-walkway-lane" title="${label}" style="display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: 26px 2px 6px 2px; min-width: 26px; flex-shrink: 0;">
        ${walkwayDownArrow}
        ${walkwayDownArrow}
      </div>
    `;

    desksHtml = `
      <div class="seating-blocks-grid pdf-blocks-grid ${isRoom9BottomAlign ? 'is-bottom-aligned' : ''}" data-block-count="${room.blocks.length}" style="--block-grid-cols: ${gridTracks.join(' ')}; display: flex; justify-content: center; align-items: ${isRoom9BottomAlign ? 'flex-end' : 'stretch'}; gap: 8px; width: 100%; margin-top: 8px;">
        ${room.blocks.map((block, bIdx) => {
          const colsHtml = block.columns.map(col => {
            const rowLabel = `แถวที่ ${runningRowNum++}`;
            return `
              <div class="seating-block-col pdf-table-col" style="display: flex; flex-direction: column; align-items: stretch; gap: 0;">
                <div class="pdf-col-header" style="font-size: 11px; color: #64748B; font-weight: 600; text-align: center; padding: 0 2px 5px 2px; white-space: nowrap;">${rowLabel}</div>
                <div class="pdf-col-cells" style="display: flex; flex-direction: column; gap: 0;">
                  ${col.map(s => renderCell(s)).join('')}
                </div>
              </div>
            `;
          }).join('');
          const dummyEmptyCol = (isRoom4EmptyRightCol && bIdx === room.blocks.length - 1 && block.columns.length === 1)
            ? `
              <div class="seating-block-col pdf-table-col pdf-empty-col" style="display: flex; flex-direction: column; align-items: stretch; gap: 0;">
                <div class="pdf-col-header" style="font-size: 11px; color: transparent; padding: 0 2px 5px 2px; user-select: none;">&nbsp;</div>
                <div class="pdf-col-cells" style="display: flex; flex-direction: column; gap: 0;">
                  ${block.columns[0].map(() => `<div class="seat-cell pdf-table-seat pdf-seat-blank" style="min-width: 58px; height: 36px; border: 1px solid #475569; background: #FFFFFF; box-sizing: border-box;" aria-hidden="true"></div>`).join('')}
                </div>
              </div>
            `
            : '';

          return `
            ${renderWalkwayLane()}
            <div class="seating-block-card pdf-block-unit" style="display: flex; flex-direction: column; align-items: stretch; background: transparent; border: none; padding: 0; box-shadow: none;">
              <div class="seating-block-cols pdf-table-block" style="display: flex; gap: 0;">
                ${colsHtml}
                ${dummyEmptyCol}
              </div>
            </div>
          `;
        }).join('')}
        ${isLeftSide ? renderWalkwayLane() : ''}
      </div>
    `;
  } else {
    // Fallback Grid
    const sStart = room.seatStart || 1;
    const sEnd = room.seatEnd || (sStart + (room.capacity || 40) - 1);
    const seatsArr = [];
    for (let s = sStart; s <= sEnd; s++) seatsArr.push(s);
    desksHtml = `
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(64px, 1fr)); gap: 10px; padding: 14px; max-width: 720px; margin: 0 auto;">
        ${seatsArr.map(s => renderCell(s)).join('')}
      </div>
    `;
  }

  const sideDoorRailHtml = (side) => `
    <div class="pdf-side-wall-rail is-${side}" style="display: flex; flex-direction: column; justify-content: space-between; align-items: center; padding: 16px 4px; border-${side === 'left' ? 'right' : 'left'}: 2px solid #94A3B8; background: #F8FAFC; flex-shrink: 0; gap: 16px;">
      <div class="pdf-side-door-tag" style="writing-mode: vertical-rl; font-size: 10.5px; font-weight: 700; color: #92400E; background: #FEF3C7; border: 1px solid #F59E0B; border-radius: 4px; padding: 6px 3px; white-space: nowrap;">ประตูทางเข้า/ออก</div>
      <div class="pdf-side-door-tag" style="writing-mode: vertical-rl; font-size: 10.5px; font-weight: 700; color: #92400E; background: #FEF3C7; border: 1px solid #F59E0B; border-radius: 4px; padding: 6px 3px; white-space: nowrap;">ประตูทางเข้า/ออก</div>
    </div>
  `;

  return `
    <div class="seating-plan-room-box pdf-style-room-box" style="width: 100%; box-sizing: border-box; border: 1.5px solid var(--border-subtle, #CBD5E1); border-radius: 12px; background: var(--bg-surface, #FFFFFF); box-shadow: 0 2px 6px rgba(0,0,0,0.05); overflow: hidden;">
      <!-- Front Wall (จอโปรเจคเตอร์ & ประตูหน้าห้องตามแบบ PDF) -->
      <div class="room-wall-front" style="display: flex; justify-content: space-between; align-items: center; width: 100%; min-height: 48px; padding: 8px 16px; border-bottom: 2px solid #94A3B8; background: #F8FAFC; gap: 8px; box-sizing: border-box; flex-wrap: nowrap;">
        <div class="door-slot ${isFrontBoth ? '' : 'door-placeholder-empty'}" style="flex: 1 1 0%; display: flex; justify-content: flex-start; align-items: center; min-width: 0;">
          ${isFrontBoth ? `<div class="door-badge door-left" style="white-space: nowrap; font-size: 11px; padding: 4px 10px; border-radius: 5px; background: #FEF3C7; border: 1px solid #F59E0B; color: #92400E; font-weight: 700;">ประตูทางเข้า/ออก</div>` : ''}
        </div>

        <div class="projector-slot" style="flex: 2 1 auto; display: flex; justify-content: center; align-items: center; min-width: 0;">
          <div class="projector-screen-badge" style="white-space: nowrap; font-size: 13px; font-weight: 800; background: #E2E8F0; border: 1px solid #CBD5E1; color: #334155; padding: 6px 26px; border-radius: 4px; display: inline-flex; align-items: center; gap: 6px;">
            ${icon('monitor', 14)} <span>จอโปรเจคเตอร์</span>
          </div>
        </div>

        <div class="door-slot ${isFrontBoth ? '' : 'door-placeholder-empty'}" style="flex: 1 1 0%; display: flex; justify-content: flex-end; align-items: center; min-width: 0;">
          ${isFrontBoth ? `<div class="door-badge door-right" style="white-space: nowrap; font-size: 11px; padding: 4px 10px; border-radius: 5px; background: #FEF3C7; border: 1px solid #F59E0B; color: #92400E; font-weight: 700;">ประตูทางเข้า/ออก</div>` : ''}
        </div>
      </div>

      <!-- Room Body with optional Left/Right Side Doors matching PDF -->
      <div class="pdf-room-body-shell" style="display: flex; align-items: stretch; width: 100%; box-sizing: border-box;">
        ${isLeftSide ? sideDoorRailHtml('left') : ''}

        <div class="room-main-area" style="padding: 16px 14px; flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; align-items: center; box-sizing: border-box; background: var(--bg-surface, #FFFFFF);">
          <div class="mobile-scroll-hint" style="display: none; font-size: 11px; color: #64748B; background: #F1F5F9; padding: 3px 10px; border-radius: 99px; margin-bottom: 8px; font-weight: 600;">
            ↔ เลื่อนซ้าย-ขวา เพื่อดูที่นั่งทั้งห้อง
          </div>
          <div class="room-desks-container" style="width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; padding: 2px 0;">
            <div class="room-desks-inner" style="margin: 0 auto; width: max-content; min-width: 100%; display: flex; justify-content: center;">
              ${desksHtml}
            </div>
          </div>
          ${(disabledSet.size > 0 || accessibleSet.size > 0) ? `
            <div style="display: flex; justify-content: center; gap: 16px; margin-top: 12px; font-size: 11.5px; color: #64748B; flex-wrap: wrap; padding-top: 10px; border-top: 1px dashed #E2E8F0; width: 100%;">
              <span style="display: flex; align-items: center; gap: 5px;">
                <span style="width: 14px; height: 12px; border: 1px solid #475569; display: inline-block; background: #FFFFFF;"></span> ใช้งานปกติ
              </span>
              ${disabledSet.size > 0 ? `
                <span style="display: flex; align-items: center; gap: 5px;">
                  <span style="width: 14px; height: 12px; border: 1px solid #EF4444; display: inline-block; background: #FEE2E2;"></span> ปิดที่นั่ง (${disabledSet.size} ที่)
                </span>
              ` : ''}
              ${accessibleSet.size > 0 ? `
                <span style="display: flex; align-items: center; gap: 5px;">
                  <span style="width: 14px; height: 12px; border: 1px solid #3B82F6; display: inline-block; background: #EFF6FF;"></span> ที่นั่งพิเศษ (${accessibleSet.size} ที่)
                </span>
              ` : ''}
            </div>
          ` : ''}
        </div>

        ${isRightSide ? sideDoorRailHtml('right') : ''}
      </div>
    </div>
  `;
}

/**
 * พิมพ์ชุดป้ายติดบอร์ดหน้าห้องสอบจริง (Door Signs & Seating Charts & Regulations)
 * ตามภาพถ่ายหน้าห้องสอบจริงของ สำนักงาน ก.พ. / มหาวิทยาลัย:
 * 1. ป้ายหัวห้องสอบตัวโต (ห้องสอบที่ X, เลขที่นั่งสอบที่ Y - Z)
 * 2. แผนผังห้องสอบ (Seating Plan แสดงโต๊ะและเลขที่นั่ง)
 * 3. ป้ายห้ามนำเข้าห้องสอบ (สำนักงาน ก.พ.)
 * 4. ป้ายสิ่งที่อนุญาตให้นำเข้าห้องสอบได้ (สำนักงาน ก.พ.)
 * @param {Object} params
 * @param {import('../data/models.js').Room[]} params.rooms
 * @param {import('../data/models.js').ExamSession[]} params.sessions
 * @param {typeof import('../data/settings.js').DEFAULT_SETTINGS} params.settings
 * @param {string} [params.targetRoomId] - พิมพ์เฉพาะห้องที่ระบุ หรือทั้งหมด
 */
/**
 * วาดแผนผังห้องสอบสำหรับหน้าพิมพ์ A4 แนวนอน (Architectural Blueprint Style ตรงตามเอกสาร PDF ทั้ง 10 ห้อง)
 * ใช้เฉพาะในหน้าพิมพ์เอกสารเท่านั้น ไม่กระทบ UI หน้าเว็บหรือมือถือ
 */
function renderArchitecturalPrintSeatingPlan(room) {
  const isFrontBoth = room.doorPosition === 'front-both';
  const isRightSide = room.doorPosition === 'right-side-two' || room.doorPosition === 'right-side';
  const isLeftSide = room.doorPosition === 'left-side-two' || room.doorPosition === 'left-side';
  const isSlantedRight = room.layoutType === 'trapezoid-rows' || room.roomCode === '17201' || room.id === 'R05';

  const disabledSet = new Set((room.disabledSeats || []).map(Number));
  const accessibleSet = new Set((room.accessibleSeats || []).map(Number));

  // หากห้องนี้มีการจัดวางผังอิสระ/สลับโต๊ะ/เพิ่ม-ลบที่นั่ง (Freeform Layout) พิมพ์ตามพิกัดและลำดับที่บันทึกไว้ 1:1
  if (room.freeformLayout && (room.freeformLayout.isCustomized || room.freeformLayout.hasEdits) && Array.isArray(room.freeformLayout.seats) && room.freeformLayout.seats.length > 0) {
    const fSeats = room.freeformLayout.seats;
    const seatMap = computeFreeformSeatNumberMap(room, fSeats);
    const seatsHtml = fSeats.map(s => {
      const dId = Number(s.deskId);
      const isDis = disabledSet.has(dId);
      const isAcc = accessibleSet.has(dId);
      const assignedSeat = isDis ? '—' : String(seatMap.get(dId) ?? dId);
      const cls = `arch-print-freeform-seat ${s.w <= 42 ? 'is-compact' : ''} ${isDis ? 'is-disabled' : (isAcc ? 'is-accessible' : '')}`;
      return `<div class="${cls}" style="left: ${s.x}px; top: ${s.y}px; width: ${s.w}px; height: ${s.h}px;">${assignedSeat}</div>`;
    }).join('');

    return `
      <div class="arch-print-freeform-wrap">
        ${renderArchRoomShellHtml(room, {
          seatsHtml,
          labels: room.freeformLayout.labels || [],
          arrows: room.freeformLayout.arrows || [],
          blanks: room.freeformLayout.blanks || [],
          showGrid: false,
          showBoundsHint: false
        })}
        ${(disabledSet.size > 0 || accessibleSet.size > 0) ? `
          <div class="arch-legend-bar">
            <span><i class="arch-leg-box"></i> ใช้งานปกติ</span>
            ${disabledSet.size > 0 ? `<span><i class="arch-leg-box is-disabled"></i> ปิดที่นั่ง (${disabledSet.size} ที่)</span>` : ''}
            ${accessibleSet.size > 0 ? `<span><i class="arch-leg-box is-accessible"></i> ที่นั่งพิเศษ (${accessibleSet.size} ที่)</span>` : ''}
          </div>
        ` : ''}
      </div>
    `;
  }

  // คำนวณเลขที่นั่งจริงต่อเนื่อง (ซิงค์กับที่นั่งที่ปิด/เปิดในระบบ)
  let activeExamineeSeq = room.seatStart !== undefined ? room.seatStart : 1;
  const deskToExamineeMap = new Map();
  if ((room.layoutType === 'trapezoid-rows' || room.layoutType === 'grid-rows' || room.layoutType === 'staggered-rows') && room.rows) {
    room.rows.forEach(r => {
      (r.left || []).forEach(d => { if (!disabledSet.has(d)) deskToExamineeMap.set(d, activeExamineeSeq++); });
      (r.right || []).forEach(d => { if (!disabledSet.has(d)) deskToExamineeMap.set(d, activeExamineeSeq++); });
    });
  } else if (room.blocks) {
    room.blocks.forEach(b => {
      (b.columns || []).forEach(col => {
        col.forEach(d => { if (!disabledSet.has(d)) deskToExamineeMap.set(d, activeExamineeSeq++); });
      });
    });
  }

  // SVG ไอคอนโปรเจคเตอร์แบบเส้นลายเส้นเหมือน PDF ต้นฉบับ
  const projectorSvg = `<svg width="64" height="30" viewBox="0 0 64 30" fill="none" aria-hidden="true">
    <rect x="2" y="4" width="60" height="22" rx="3" stroke="#334155" stroke-width="1.8" fill="#E5E7EB"/>
    <line x1="6" y1="9" x2="26" y2="9" stroke="#334155" stroke-width="1.5"/>
    <line x1="6" y1="13" x2="26" y2="13" stroke="#334155" stroke-width="1.5"/>
    <line x1="6" y1="17" x2="26" y2="17" stroke="#334155" stroke-width="1.5"/>
    <line x1="6" y1="21" x2="26" y2="21" stroke="#334155" stroke-width="1.5"/>
    <circle cx="43" cy="15" r="8" stroke="#334155" stroke-width="1.8" fill="#FFFFFF"/>
    <circle cx="43" cy="15" r="4.5" stroke="#334155" stroke-width="1.5"/>
    <circle cx="43" cy="15" r="1.8" fill="#334155"/>
    <circle cx="56" cy="9" r="1.8" stroke="#334155" stroke-width="1.2"/>
    <rect x="8" y="26" width="6" height="3" fill="#334155"/>
    <rect x="50" y="26" width="6" height="3" fill="#334155"/>
  </svg>`;

  // SVG ประตูโค้งสถาปัตยกรรม (Quarter-circle swing door)
  const frontDoorLeftSvg = `<svg width="64" height="44" viewBox="0 0 64 44" fill="none" aria-hidden="true">
    <rect x="2" y="0" width="4" height="8" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
    <rect x="44" y="0" width="4" height="8" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
    <line x1="44" y1="6" x2="44" y2="42" stroke="#64748B" stroke-width="1.4"/>
    <path d="M 6 6 A 38 38 0 0 0 44 42" stroke="#64748B" stroke-width="1.2" fill="none"/>
  </svg>`;
  const frontDoorRightSvg = `<svg width="64" height="44" viewBox="0 0 64 44" fill="none" aria-hidden="true">
    <rect x="16" y="0" width="4" height="8" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
    <rect x="58" y="0" width="4" height="8" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
    <line x1="20" y1="6" x2="20" y2="42" stroke="#64748B" stroke-width="1.4"/>
    <path d="M 58 6 A 38 38 0 0 1 20 42" stroke="#64748B" stroke-width="1.2" fill="none"/>
  </svg>`;
  const sideDoorRightTopSvg = `<svg width="44" height="60" viewBox="0 0 44 60" fill="none" aria-hidden="true">
    <rect x="36" y="4" width="8" height="4" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
    <rect x="36" y="50" width="8" height="4" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
    <line x1="38" y1="8" x2="2" y2="8" stroke="#64748B" stroke-width="1.4"/>
    <path d="M 2 8 A 38 42 0 0 0 38 50" stroke="#64748B" stroke-width="1.2" fill="none"/>
  </svg>`;
  const sideDoorRightBottomSvg = `<svg width="44" height="60" viewBox="0 0 44 60" fill="none" aria-hidden="true">
    <rect x="36" y="4" width="8" height="4" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
    <rect x="36" y="50" width="8" height="4" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
    <line x1="38" y1="50" x2="2" y2="50" stroke="#64748B" stroke-width="1.4"/>
    <path d="M 2 50 A 38 42 0 0 1 38 8" stroke="#64748B" stroke-width="1.2" fill="none"/>
  </svg>`;
  const sideDoorLeftTopSvg = `<svg width="44" height="60" viewBox="0 0 44 60" fill="none" aria-hidden="true">
    <rect x="0" y="4" width="8" height="4" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
    <rect x="0" y="50" width="8" height="4" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
    <line x1="6" y1="8" x2="42" y2="8" stroke="#64748B" stroke-width="1.4"/>
    <path d="M 42 8 A 38 42 0 0 1 6 50" stroke="#64748B" stroke-width="1.2" fill="none"/>
  </svg>`;
  const sideDoorLeftBottomSvg = `<svg width="44" height="60" viewBox="0 0 44 60" fill="none" aria-hidden="true">
    <rect x="0" y="4" width="8" height="4" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
    <rect x="0" y="50" width="8" height="4" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
    <line x1="6" y1="50" x2="42" y2="50" stroke="#64748B" stroke-width="1.4"/>
    <path d="M 42 50 A 38 42 0 0 0 6 8" stroke="#64748B" stroke-width="1.2" fill="none"/>
  </svg>`;

  // ลูกศรทางเดินสีเทาอ่อนขอบบางตาม PDF
  const arrowDownSvg = `<svg width="20" height="32" viewBox="0 0 20 32" fill="none" aria-hidden="true"><path d="M7 1H13V19H18.5L10 30L1.5 19H7V1Z" fill="#F3F4F6" stroke="#CBD5E1" stroke-width="1.2"/></svg>`;
  const arrowRightSvg = `<svg width="28" height="18" viewBox="0 0 28 18" fill="none" aria-hidden="true"><path d="M1 6H17V1.5L26.5 9L17 16.5V12H1V6Z" fill="#F3F4F6" stroke="#CBD5E1" stroke-width="1.2"/></svg>`;

  const renderPrintSeat = (s, extraCls = '') => {
    const isDisabled = disabledSet.has(s);
    const isAcc = accessibleSet.has(s);
    const assignedSeat = isDisabled ? '—' : (deskToExamineeMap.get(s) || s);
    let cls = `arch-seat ${extraCls}`;
    if (isDisabled) cls += ' is-disabled';
    else if (isAcc) cls += ' is-accessible';
    return `<div class="${cls}">${assignedSeat}</div>`;
  };

  let bodyHtml = '';

  if (room.layoutType === 'trapezoid-rows' && room.rows) {
    // ห้อง 5 (17201 หงส์พันธ์ สโลป 80 ที่นั่ง 6 แถวขยายออก)
    bodyHtml = `
      <div class="arch-trapezoid-wrap">
        ${room.rows.map(r => `
          <div class="arch-trap-row">
            <div class="arch-trap-left-meta">
              <span class="arch-row-tag">แถวที่ ${r.rowNum}</span>
              <span class="arch-trap-arrow">${arrowRightSvg}</span>
            </div>
            <div class="arch-row-cells">
              ${r.left.map(s => renderPrintSeat(s, 'is-trap')).join('')}
            </div>
            <div class="arch-trap-aisle"></div>
            <div class="arch-row-cells">
              ${r.right.map(s => renderPrintSeat(s, 'is-trap')).join('')}
            </div>
          </div>
        `).join('')}
      </div>
    `;
  } else if ((room.layoutType === 'grid-rows' || room.layoutType === 'staggered-rows') && room.rows) {
    // ห้อง 6 (17205 สุตปัญญา สับหว่าง 6 แถว) และ ห้อง 7 (17206 วงษ์แก้ว 5 แถว)
    bodyHtml = `
      <div class="arch-hrows-wrap">
        ${room.rows.map(r => {
          const onlyRight = !r.left && r.right;
          return `
            <div class="arch-hrow-line">
              <div class="arch-hrow-label">${onlyRight ? '' : `แถวที่ ${r.rowNum}`}</div>
              <div class="arch-hrow-arrow">${r.left ? arrowRightSvg : ''}</div>
              ${r.left ? `
                <div class="arch-row-cells">
                  ${r.left.map(s => renderPrintSeat(s, 'is-hrow')).join('')}
                </div>
              ` : `
                <div class="arch-row-cells is-phantom" aria-hidden="true">
                  <div class="arch-seat is-hrow">000</div><div class="arch-seat is-hrow">000</div><div class="arch-seat is-hrow">000</div><div class="arch-seat is-hrow">000</div>
                </div>
              `}
              <div class="arch-hrow-mid">
                ${onlyRight ? `<span class="arch-row-tag" style="margin-right: 4px;">แถวที่ ${r.rowNum}</span>` : ''}
                ${r.right ? arrowRightSvg : ''}
              </div>
              ${r.right ? `
                <div class="arch-row-cells">
                  ${r.right.map(s => renderPrintSeat(s, 'is-hrow')).join('')}
                </div>
              ` : `
                <div class="arch-row-cells is-phantom" aria-hidden="true">
                  <div class="arch-seat is-hrow">000</div><div class="arch-seat is-hrow">000</div><div class="arch-seat is-hrow">000</div><div class="arch-seat is-hrow">000</div>
                </div>
              `}
            </div>
          `;
        }).join('')}
      </div>
    `;
  } else if (room.blocks) {
    // ห้อง 1, 2, 3, 4, 8, 9, 10 (ผังคอลัมน์ 2 หรือ 3 บล็อกตาม PDF)
    const isRoom9 = room.roomCode === '17212' || room.id === 'R09';
    const isRoom4 = room.roomCode === '17111' || room.id === 'R04';
    const is2Block = room.blocks.length === 2;
    let runningRow = 1;

    const walkwayHtml = `
      <div class="arch-walkway ${is2Block ? 'is-wide' : ''}">
        ${arrowDownSvg}
        ${arrowDownSvg}
      </div>
    `;

    bodyHtml = `
      <div class="arch-blocks-wrap ${isRoom9 ? 'is-bottom-aligned' : ''} ${is2Block ? 'is-two-block' : ''}">
        ${room.blocks.map((block, bIdx) => {
          const colsHtml = block.columns.map(col => {
            const rLabel = `แถวที่ ${runningRow++}`;
            return `
              <div class="arch-col">
                <div class="arch-col-vlabel">${rLabel}</div>
                <div class="arch-col-cells">
                  ${col.map(s => renderPrintSeat(s, is2Block ? 'is-2blk' : 'is-3blk')).join('')}
                </div>
              </div>
            `;
          }).join('');

          const blankColHtml = (isRoom4 && bIdx === room.blocks.length - 1 && block.columns.length === 1)
            ? `
              <div class="arch-col">
                <div class="arch-col-vlabel" style="visibility: hidden;">แถวที่ 6</div>
                <div class="arch-col-cells">
                  ${block.columns[0].map(() => `<div class="arch-seat is-3blk is-blank"></div>`).join('')}
                </div>
              </div>
            `
            : '';

          return `
            ${walkwayHtml}
            <div class="arch-block-table">
              ${colsHtml}
              ${blankColHtml}
            </div>
          `;
        }).join('')}
        ${isLeftSide ? walkwayHtml : ''}
      </div>
    `;
  }

  return `
    <div class="arch-blueprint-canvas ${isLeftSide ? 'has-left-wall' : ''} ${isRightSide ? 'has-right-wall' : ''} ${isSlantedRight ? 'has-slanted-right' : ''}">
      <!-- ผนังด้านหน้า (Double-line Wall + ประตูหน้าสำหรับห้อง 1-4) -->
      <div class="arch-top-wall-wrap">
        ${isFrontBoth ? `
          <div class="arch-front-door-labels">
            <span class="arch-door-text" style="margin-left: 34px;">ประตูทางเข้า/ออก</span>
            <span class="arch-door-text" style="margin-right: 34px;">ประตูทางเข้า/ออก</span>
          </div>
        ` : ''}
        <div class="arch-double-wall-h"></div>
        <div class="arch-front-fixtures">
          <div class="arch-front-door-slot is-left">${isFrontBoth ? frontDoorLeftSvg : ''}</div>
          <div class="arch-projector-bar">
            ${projectorSvg}
            <span>จอโปรเจคเตอร์</span>
          </div>
          <div class="arch-front-door-slot is-right">${isFrontBoth ? frontDoorRightSvg : ''}</div>
        </div>
      </div>

      <!-- พื้นที่ผังโต๊ะ + ผนังประตูซ้าย/ขวา -->
      <div class="arch-room-floor">
        ${isLeftSide ? `
          <div class="arch-side-wall is-left">
            <div class="arch-side-door-labels is-left">
              <span class="arch-door-text-v">ประตูทางเข้า/ออก</span>
              <span class="arch-door-text-v">ประตูทางเข้า/ออก</span>
            </div>
            <div class="arch-double-wall-v"></div>
            <div class="arch-side-door-swings is-left">
              ${sideDoorLeftTopSvg}
              ${sideDoorLeftBottomSvg}
            </div>
          </div>
        ` : ''}

        <div class="arch-desks-stage">
          ${bodyHtml}
        </div>

        ${isRightSide ? `
          <div class="arch-side-wall is-right ${isSlantedRight ? 'is-slanted' : ''}">
            <div class="arch-side-door-swings is-right">
              ${sideDoorRightTopSvg}
              ${sideDoorRightBottomSvg}
            </div>
            <div class="arch-double-wall-v"></div>
            <div class="arch-side-door-labels is-right">
              <span class="arch-door-text-v">ประตูทางเข้า/ออก</span>
              ${isSlantedRight ? '' : '<span class="arch-door-text-v">ประตูทางเข้า/ออก</span>'}
            </div>
          </div>
        ` : ''}
      </div>

      ${(disabledSet.size > 0 || accessibleSet.size > 0) ? `
        <div class="arch-legend-bar">
          <span><i class="arch-leg-box"></i> ใช้งานปกติ</span>
          ${disabledSet.size > 0 ? `<span><i class="arch-leg-box is-disabled"></i> ปิดที่นั่ง (${disabledSet.size} ที่)</span>` : ''}
          ${accessibleSet.size > 0 ? `<span><i class="arch-leg-box is-accessible"></i> ที่นั่งพิเศษ (${accessibleSet.size} ที่)</span>` : ''}
        </div>
      ` : ''}
    </div>
  `;
}

export function openPrintableDoorSignsAndSeatingPlan({ rooms, sessions, settings, targetRoomId = null, mode = 'all' }) {
  const targetRooms = targetRoomId
    ? rooms.filter(r => r.id === targetRoomId)
    : rooms.filter(r => r.isActive !== false);

  if (targetRooms.length === 0) {
    alert('ไม่พบห้องสอบที่ต้องการพิมพ์');
    return;
  }

  const includeDoorSigns = mode === 'all' || mode === 'door-signs';
  const includeSeatingPlans = mode === 'all' || mode === 'seating-plans';
  const includeRegulations = mode === 'all' || mode === 'regulations';
  const docTitle = mode === 'door-signs'
    ? 'ชุดป้ายติดบอร์ดหน้าห้องสอบ (ทั้ง 10 ห้อง)'
    : (mode === 'regulations'
      ? 'ป้ายระเบียบการเข้าห้องสอบ (ห้ามนำเข้า / สิ่งที่อนุญาต)'
      : (mode === 'seating-plans'
        ? 'แผนผังที่นั่งสอบมาตรฐาน A4 (สำนักงาน ก.พ.)'
        : 'ชุดป้ายติดบอร์ดหน้าห้องสอบและผังที่นั่งสอบ (สำนักงาน ก.พ.)'));

  let html = `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <title>${docTitle}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700;800&display=swap" rel="stylesheet">
  <style>
    @page {
      size: ${mode === 'seating-plans' ? 'A4 landscape' : 'A4 portrait'};
      margin: ${mode === 'seating-plans' ? '10mm 12mm' : '12mm 15mm'};
    }
    @page seating-landscape {
      size: A4 landscape;
      margin: 10mm 12mm;
    }
    * {
      box-sizing: border-box;
      font-family: 'Sarabun', sans-serif;
    }
    body {
      margin: 0;
      color: #0f172a;
      background: #f1f5f9;
      font-size: 13pt;
      line-height: 1.4;
    }
    .page-sheet {
      background: white;
      padding: 30px;
      margin: 20px auto;
      max-width: 210mm;
      min-height: 297mm;
      box-shadow: 0 4px 10px rgba(0,0,0,0.1);
      page-break-after: always;
      display: flex;
      flex-direction: column;
      position: relative;
    }
    .page-sheet.is-landscape {
      page: seating-landscape;
      max-width: 297mm;
      width: 297mm;
      min-height: 204mm;
      padding: 16px 28px 18px 28px;
    }
    .page-sheet:last-of-type {
      page-break-after: auto;
    }
    .order-table-scroll {
      width: 100%;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
    }

    @media (max-width: 640px) {
      .document-page-wrap {
        padding: 16px 14px !important;
      }
      .order-divider {
        letter-spacing: 0 !important;
        white-space: nowrap !important;
        overflow: hidden !important;
      }
      .order-preamble {
        text-align: left !important;
        text-indent: 24px !important;
        font-size: 14px !important;
      }
      table.order-table {
        min-width: 560px;
        font-size: 13px !important;
      }
    }

    @media print {
      html, body {
        background: white;
        margin: 0;
        padding: 0;
      }
      .page-sheet {
        margin: 0 !important;
        padding: 10mm 10mm !important;
        width: 100% !important;
        max-width: none !important;
        min-height: 0 !important;
        height: 268mm !important;
        max-height: 268mm !important;
        overflow: hidden !important;
        box-shadow: none !important;
        page-break-after: always;
        break-after: page;
        page-break-inside: avoid;
        break-inside: avoid;
      }
      .page-sheet.is-landscape {
        width: 100% !important;
        max-width: none !important;
        min-height: 0 !important;
        height: 186mm !important;
        max-height: 186mm !important;
        padding: 2mm 4mm !important;
        overflow: hidden !important;
      }
      .page-sheet:last-of-type {
        page-break-after: auto !important;
        break-after: auto !important;
      }
      .no-print { display: none !important; }
    }

    /* แผ่นที่ 1: ป้ายหัวห้องสอบขนาดใหญ่ (Room Header Sign) */
    .door-sign-container {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      flex: 1;
      text-align: center;
      padding: 40px 20px;
    }
    .door-sign-room-title {
      font-size: 58pt;
      font-weight: 800;
      color: #000;
      letter-spacing: -1px;
      margin-bottom: 50px;
      line-height: 1.1;
    }
    .door-sign-seat-range {
      font-size: 42pt;
      font-weight: 800;
      color: #000;
      letter-spacing: -0.5px;
      line-height: 1.2;
    }
    .door-sign-meta {
      margin-top: 70px;
      font-size: 15pt;
      color: #475569;
      font-weight: 600;
    }

    /* แผ่นที่ 2: แผนผังห้องสอบ (Room Seating Plan) */
    .plan-header {
      text-align: center;
      margin-bottom: 12px;
    }
    .plan-header h2 {
      margin: 0;
      font-size: 16pt;
      font-weight: 800;
      color: #0f172a;
    }
    .plan-header p {
      margin: 3px 0 0 0;
      font-size: 12pt;
      color: #475569;
      font-weight: 600;
    }
    .seating-plan-room-box {
      border: 1.5px solid #0f172a;
      border-radius: 8px;
      padding: 0 !important;
      background: #ffffff;
      flex: 1;
      display: flex;
      flex-direction: column;
      position: relative;
      overflow: hidden;
    }
    .room-wall-front {
      border-bottom: 2px solid #334155;
      padding: 8px 14px !important;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      position: relative;
    }
    .projector-screen-badge {
      background: #e2e8f0;
      border: 1px solid #94a3b8;
      border-radius: 4px;
      padding: 4px 18px;
      font-size: 11pt;
      font-weight: 700;
      color: #1e293b;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .door-badge {
      font-size: 9pt;
      color: #92400e;
      font-weight: 700;
      border: 1px solid #f59e0b;
      padding: 3px 8px;
      border-radius: 4px;
      background: #fef3c7;
      white-space: nowrap;
    }
    .pdf-room-body-shell {
      flex: 1;
      display: flex !important;
      align-items: stretch !important;
      width: 100%;
    }
    .room-main-area {
      display: flex;
      flex: 1;
      min-width: 0;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      position: relative;
      padding: 14px 8px !important;
    }
    .room-desks-container {
      width: 100%;
      overflow: visible !important;
      display: flex;
      justify-content: center;
      align-items: center;
    }
    .room-desks-inner {
      width: auto !important;
      min-width: 0 !important;
      max-width: 100%;
      margin: 0 auto !important;
    }
    .seat-cell {
      min-width: 50px !important;
      width: 50px !important;
      height: 34px !important;
      border: 1px solid #1e293b;
      background: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 11pt !important;
      font-weight: 700;
      color: #0f172a;
      border-radius: 0 !important;
      padding: 0 2px !important;
    }
    /* ห้อง 5 (17201 หงส์พันธ์ สโลป 80 ที่นั่ง แถวที่ 6 กว้าง 20 ที่นั่ง) ย่อพอดีหน้า A4 แนวตั้ง 100% */
    .trapezoid-rows-wrapper {
      gap: 7px !important;
    }
    .trapezoid-rows-wrapper .trapezoid-row {
      gap: 4px !important;
    }
    .trapezoid-rows-wrapper .trapezoid-row-label {
      width: 34px !important;
      font-size: 8.5pt !important;
    }
    .trapezoid-rows-wrapper .pdf-row-arrow {
      width: 11px !important;
      height: 8px !important;
    }
    .trapezoid-rows-wrapper .pdf-center-aisle {
      min-width: 14px !important;
    }
    .trapezoid-rows-wrapper .seat-cell.seat-cell-compact {
      min-width: 24px !important;
      width: 24px !important;
      height: 24px !important;
      font-size: 8.5pt !important;
      padding: 0 !important;
    }
    /* ห้อง 6 (17205) และ ห้อง 7 (17206) แถวละ 8 ที่นั่ง จัดกึ่งกลางพอดีหน้า A4 */
    .pdf-rows-layout:not(.trapezoid-rows-wrapper) .pdf-row-line {
      gap: 6px !important;
    }
    .pdf-rows-layout:not(.trapezoid-rows-wrapper) .pdf-center-aisle {
      min-width: 22px !important;
    }
    .pdf-rows-layout:not(.trapezoid-rows-wrapper) .seat-cell {
      min-width: 44px !important;
      width: 44px !important;
      height: 32px !important;
      font-size: 10.5pt !important;
    }
    .pdf-rows-layout:not(.trapezoid-rows-wrapper) .pdf-row-group[aria-hidden="true"] .seat-cell {
      min-width: 44px !important;
      width: 44px !important;
      height: 32px !important;
    }
    .pdf-col-cells .pdf-table-seat + .pdf-table-seat {
      margin-top: -1px;
    }
    .pdf-table-block .pdf-table-col + .pdf-table-col .pdf-table-seat {
      margin-left: -1px;
    }
    .pdf-row-group .pdf-table-seat + .pdf-table-seat {
      margin-left: -1px;
    }
    .pdf-blocks-grid.is-bottom-aligned {
      align-items: flex-end !important;
    }
    .projector-screen-badge,
    .door-badge,
    .pdf-side-door-tag,
    .seat-cell-disabled,
    .seat-cell-accessible,
    .arch-projector-bar,
    .arch-seat.is-disabled,
    .arch-seat.is-accessible,
    .reg-poster,
    .reg-title-box,
    .reg-icon-box,
    .ocsc-badge {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    /* ======================================================================
       Architectural Blueprint Seating Plan (1:1 Official 10-Room PDF Print)
       ====================================================================== */
    .arch-plan-header {
      text-align: center;
      margin-bottom: 6px;
    }
    .arch-plan-header h2 {
      margin: 0;
      font-size: 18.5pt;
      font-weight: 700;
      color: #000000;
      line-height: 1.2;
    }
    .arch-plan-header p {
      margin: 3px 0 0 0;
      font-size: 12.5pt;
      font-weight: 500;
      color: #1e293b;
    }
    .arch-blueprint-canvas {
      flex: 1;
      display: flex;
      flex-direction: column;
      width: 100%;
      padding: 4px 10px;
    }
    .arch-top-wall-wrap {
      width: 100%;
      position: relative;
      margin-bottom: 6px;
    }
    .arch-front-door-labels {
      display: flex;
      justify-content: space-between;
      margin-bottom: 4px;
    }
    .arch-door-text {
      font-size: 11.5pt;
      color: #64748b;
      font-weight: 500;
    }
    .arch-double-wall-h {
      width: 100%;
      height: 7px;
      border-top: 1.4px solid #475569;
      border-bottom: 1.4px solid #475569;
      background: #ffffff;
    }
    .arch-front-fixtures {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      margin-top: -1px;
    }
    .arch-front-door-slot {
      width: 140px;
      display: flex;
      justify-content: center;
    }
    .arch-projector-bar {
      background: #e5e7eb;
      padding: 8px 46px;
      min-width: 340px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 14px;
      font-size: 16pt;
      font-weight: 700;
      color: #64748b;
      margin: 0 auto;
    }
    .arch-room-floor {
      flex: 1;
      display: flex;
      align-items: stretch;
      justify-content: center;
      position: relative;
      padding-top: 4px;
    }
    .arch-desks-stage {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 6px 8px;
    }
    .arch-side-wall {
      display: flex;
      align-items: stretch;
      margin-top: -56px;
      position: relative;
    }
    .arch-side-wall.is-slanted {
      transform: skewX(12deg);
      margin-right: 14px;
    }
    .arch-double-wall-v {
      width: 7px;
      border-left: 1.4px solid #475569;
      border-right: 1.4px solid #475569;
      background: #ffffff;
    }
    .arch-side-door-swings {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 24px 0 18px 0;
    }
    .arch-side-door-swings.is-right { margin-right: -4px; }
    .arch-side-door-swings.is-left { margin-left: -4px; }
    .arch-side-door-labels {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 24px 6px 18px 6px;
    }
    .arch-door-text-v {
      writing-mode: vertical-rl;
      transform: rotate(180deg);
      font-size: 11pt;
      color: #64748b;
      white-space: nowrap;
    }

    /* Column Blocks (Rooms 1-4, 8-10) */
    .arch-blocks-wrap {
      display: flex;
      align-items: flex-start;
      justify-content: center;
      gap: 10px;
      width: 100%;
    }
    .arch-blocks-wrap.is-bottom-aligned {
      align-items: flex-end;
    }
    .arch-walkway {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      align-self: stretch;
      padding: 58px 16px 8px 16px;
      min-width: 54px;
    }
    .arch-walkway.is-wide {
      padding: 58px 34px 8px 34px;
      min-width: 96px;
    }
    .arch-block-table {
      display: flex;
      gap: 0;
    }
    .arch-col {
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .arch-col-vlabel {
      writing-mode: vertical-rl;
      transform: rotate(180deg);
      font-size: 10.5pt;
      color: #64748b;
      height: 50px;
      display: flex;
      align-items: center;
      justify-content: flex-start;
      padding-bottom: 6px;
      white-space: nowrap;
    }
    .arch-col-cells {
      display: flex;
      flex-direction: column;
    }
    .arch-seat {
      width: 64px;
      height: 33px;
      border: 1px solid #1e293b;
      background: #ffffff;
      color: #000000;
      font-size: 13.5pt;
      font-weight: 500;
      display: flex;
      align-items: center;
      justify-content: center;
      line-height: 1;
    }
    .arch-seat.is-2blk {
      width: 74px;
      height: 34px;
      font-size: 14pt;
    }
    .arch-seat.is-3blk {
      width: 64px;
      height: 33px;
      font-size: 13.5pt;
    }
    .arch-col-cells .arch-seat + .arch-seat {
      margin-top: -1px;
    }
    .arch-block-table .arch-col + .arch-col .arch-seat {
      margin-left: -1px;
    }
    .arch-seat.is-disabled {
      background: #fee2e2;
      color: #b91c1c;
      border-color: #dc2626;
      font-weight: 700;
    }
    .arch-seat.is-accessible {
      background: #eff6ff;
      color: #1d4ed8;
      border-color: #2563eb;
      font-weight: 700;
    }

    /* Trapezoid Slope Room 5 (17201 - 80 seats, 6 expanding rows) */
    .arch-trapezoid-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 14px;
      width: 100%;
    }
    .arch-trap-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
    }
    .arch-trap-left-meta {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .arch-row-tag {
      font-size: 11pt;
      color: #64748b;
      white-space: nowrap;
    }
    .arch-trap-aisle {
      width: 30px;
    }
    .arch-row-cells {
      display: inline-flex;
      gap: 0;
    }
    .arch-row-cells .arch-seat + .arch-seat {
      margin-left: -1px;
    }
    .arch-seat.is-trap {
      width: 34px;
      height: 33px;
      font-size: 11.5pt;
    }

    /* Horizontal Row Rooms 6 & 7 (17205 staggered, 17206 grid) */
    .arch-hrows-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 16px;
      width: 100%;
    }
    .arch-hrow-line {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
    }
    .arch-hrow-label {
      width: 52px;
      text-align: right;
      font-size: 11.5pt;
      color: #64748b;
      white-space: nowrap;
    }
    .arch-hrow-arrow {
      width: 28px;
      display: inline-flex;
      justify-content: center;
    }
    .arch-hrow-mid {
      min-width: 72px;
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
    }
    .arch-seat.is-hrow {
      width: 62px;
      height: 42px;
      font-size: 15pt;
    }
    .arch-row-cells.is-phantom {
      visibility: hidden;
    }
    .arch-legend-bar {
      display: flex;
      justify-content: center;
      gap: 18px;
      font-size: 10.5pt;
      color: #475569;
      margin-top: 6px;
    }
    .arch-leg-box {
      display: inline-block;
      width: 13px;
      height: 11px;
      border: 1px solid #1e293b;
      background: #ffffff;
      vertical-align: middle;
      margin-right: 4px;
    }
    .arch-leg-box.is-disabled { background: #fee2e2; border-color: #dc2626; }
    .arch-leg-box.is-accessible { background: #eff6ff; border-color: #2563eb; }

    /* Freeform Architectural Print Stage (WYSIWYG 920x540 -> fits A4 Landscape cleanly) */
    .arch-print-freeform-wrap {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      width: 100%;
    }
    .arch-freeform-stage {
      position: relative;
      background: #ffffff;
      overflow: hidden;
      margin: 0 auto;
    }
    .arch-stage-wall-h {
      position: absolute;
      height: 7px;
      border-top: 1.4px solid #475569;
      border-bottom: 1.4px solid #475569;
      background: #ffffff;
      z-index: 2;
    }
    .arch-stage-wall-v {
      position: absolute;
      width: 7px;
      border-left: 1.4px solid #475569;
      border-right: 1.4px solid #475569;
      background: #ffffff;
      z-index: 2;
    }
    .arch-stage-right-wall-group {
      position: absolute;
      right: 0;
      width: 80px;
      z-index: 2;
    }
    .arch-stage-right-wall-group.is-slanted {
      transform: skewX(11deg);
      transform-origin: top right;
      right: 34px;
    }
    .arch-stage-fixture {
      position: absolute;
      z-index: 2;
      line-height: 0;
    }
    .arch-stage-projector {
      position: absolute;
      left: 50%;
      transform: translateX(-50%);
      background: #e5e7eb;
      padding: 7px 38px;
      min-width: 310px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      font-size: 15pt;
      font-weight: 700;
      color: #64748b;
      z-index: 2;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .arch-stage-door-label {
      position: absolute;
      font-size: 11pt;
      color: #64748b;
      font-weight: 500;
      white-space: nowrap;
      z-index: 3;
    }
    .arch-stage-door-label.is-vertical {
      writing-mode: vertical-rl;
      transform: rotate(180deg);
    }
    .arch-stage-decor-layer,
    .arch-stage-seats-layer {
      position: absolute;
      inset: 0;
    }
    .arch-stage-label {
      position: absolute;
      font-size: 10.5pt;
      color: #64748b;
      white-space: nowrap;
    }
    .arch-stage-label.is-vertical {
      writing-mode: vertical-rl;
      transform: rotate(180deg);
    }
    .arch-stage-arrow {
      position: absolute;
      line-height: 0;
    }
    .arch-stage-blank-cell {
      position: absolute;
      border: 1px solid #94a3b8;
      background: #ffffff;
    }
    .arch-print-freeform-seat {
      position: absolute;
      border: 1px solid #1e293b;
      background: #ffffff;
      color: #000000;
      font-size: 13.5pt;
      font-weight: 500;
      display: flex;
      align-items: center;
      justify-content: center;
      line-height: 1;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .arch-print-freeform-seat.is-compact { font-size: 11pt; }
    .arch-print-freeform-seat.is-disabled { background: #fee2e2; color: #b91c1c; border-color: #dc2626; font-weight: 700; }
    .arch-print-freeform-seat.is-accessible { background: #eff6ff; color: #1d4ed8; border-color: #2563eb; font-weight: 700; }

    /* แผ่นที่ 3 & 4: ป้ายระเบียบ ก.พ. (ห้ามนำเข้า / สิ่งที่อนุญาต) */
    .reg-poster {
      border: 3px solid #dc2626;
      border-radius: 12px;
      padding: 24px;
      flex: 1;
      display: flex;
      flex-direction: column;
      position: relative;
      background: #ffffff;
    }
    .reg-poster.allowed {
      border-color: #16a34a;
    }
    .reg-title-box {
      border: 2px solid #dc2626;
      border-radius: 8px;
      padding: 10px 20px;
      text-align: center;
      margin-bottom: 24px;
    }
    .reg-poster.allowed .reg-title-box {
      border-color: #16a34a;
    }
    .reg-title-box h1 {
      margin: 0;
      font-size: 25pt;
      font-weight: 800;
      color: #dc2626;
      letter-spacing: 0.3px;
      line-height: 1.25;
    }
    .reg-poster.allowed .reg-title-box h1 {
      color: #16a34a;
    }
    .reg-body-grid {
      display: grid;
      grid-template-columns: 1.15fr 1fr;
      gap: 20px;
      align-items: center;
      flex: 1;
      padding-bottom: 36px;
    }
    .reg-icon-box {
      border: 2px solid #cbd5e1;
      border-radius: 10px;
      padding: 12px;
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 10px;
      background: #f8fafc;
    }
    .reg-cross-line {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
    }
    .reg-desc-text {
      font-size: 14.5pt;
      line-height: 1.65;
      color: #1e293b;
      font-weight: 600;
    }
    .reg-allowed-list {
      font-size: 15pt;
      line-height: 1.7;
      color: #0f172a;
      font-weight: 700;
      padding-left: 0;
      list-style-type: none;
    }
    .reg-allowed-list li {
      margin-bottom: 12px;
      display: flex;
      gap: 8px;
      align-items: flex-start;
    }
    .ocsc-badge {
      position: absolute;
      bottom: 20px;
      right: 24px;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: #fef3c7;
      border: 1px solid #f59e0b;
      padding: 4px 12px;
      border-radius: 6px;
      font-size: 12pt;
      font-weight: 700;
      color: #92400e;
    }
  </style>
</head>
<body>
  <div class="no-print" style="position: fixed; top: 12px; right: 12px; background: white; padding: 10px 16px; border-radius: 10px; box-shadow: 0 4px 12px rgba(0,0,0,0.15); z-index: 9999; display: flex; gap: 10px; align-items: center; border: 1px solid #e2e8f0;">
    <span style="font-weight: 700; font-size: 13.5px; color: #1e293b;">${docTitle}${mode === 'regulations' ? ' (2 แผ่น)' : ` (${targetRooms.length} ห้อง)`}</span>
    <button onclick="window.print()" style="padding: 7px 14px; background: #3B1F54; color: white; border: none; border-radius: 6px; font-weight: 700; cursor: pointer; font-size: 13px;">สั่งพิมพ์เอกสาร (PDF)</button>
  </div>
`;

  // วนลูปสร้างเอกสารของแต่ละห้องตามโหมดที่เลือก (door-signs / seating-plans / all)
  targetRooms.forEach(room => {
    if (includeDoorSigns) {
      // แผ่นที่ 1: ป้ายหัวห้องสอบตัวโต
      html += `
  <div class="page-sheet">
    <div class="door-sign-container">
      <div class="door-sign-room-title">
        ห้องสอบที่ ${room.roomNumber || room.id.replace('R', '')}
      </div>
      <div class="door-sign-seat-range">
        เลขที่นั่งสอบที่ ${room.seatStart || 1} - ${room.seatEnd || room.capacity}
      </div>
      <div class="door-sign-meta">
        ${room.name} • ${room.building} (ชั้น ${room.floor}) • ความจุ ${room.capacity} ที่นั่ง
      </div>
    </div>
  </div>
`;
    }

    if (includeSeatingPlans) {
      const usableCap = (room.capacity || 0) - (room.disabledSeats || []).length;
      const seatStart = room.seatStart || 1;
      const seatEnd = room.seatEnd || (seatStart + (room.capacity || 0) - 1);
      // แผ่นที่ 2: แผนผังห้องสอบ (Architectural Blueprint A4 Landscape ตรงตาม PDF ทั้ง 10 ห้อง)
      html += `
  <div class="page-sheet is-landscape">
    <div class="arch-plan-header">
      <h2><u>แผนผังห้องสอบที่ ${room.roomNumber || room.id.replace('R', '')}</u> (ห้อง ${room.roomCode || room.name})</h2>
      <p>จำนวน ${usableCap} ที่นั่ง เริ่มที่ ${seatStart} ถึง ${seatEnd}</p>
    </div>
    ${renderArchitecturalPrintSeatingPlan(room)}
  </div>
`;
    }
  });

  if (includeRegulations) {
    // แผ่นที่ 3: ป้ายห้ามนำเข้าห้องสอบ (สำนักงาน ก.พ.)
    html += `
  <div class="page-sheet">
    <div class="reg-poster">
      <div class="reg-title-box">
        <h1>ห้ามนำเข้าห้องสอบ</h1>
      </div>
      <div class="reg-body-grid">
        <div class="reg-icon-box">
          <svg class="reg-cross-line" viewBox="0 0 100 100" preserveAspectRatio="none">
            <line x1="0" y1="0" x2="100" y2="100" stroke="#dc2626" stroke-width="3" />
            <line x1="100" y1="0" x2="0" y2="100" stroke="#dc2626" stroke-width="3" />
          </svg>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; text-align: center; font-size: 11pt; font-weight: 700; color: #475569; position: relative; z-index: 1;">
            <div style="background: white; padding: 7px 5px; border-radius: 6px; border: 1px solid #cbd5e1;">📱 โทรศัพท์มือถือ</div>
            <div style="background: white; padding: 7px 5px; border-radius: 6px; border: 1px solid #cbd5e1;">⌚ นาฬิกาทุกชนิด</div>
            <div style="background: white; padding: 7px 5px; border-radius: 6px; border: 1px solid #cbd5e1;">📷 กล้องถ่ายภาพ</div>
            <div style="background: white; padding: 7px 5px; border-radius: 6px; border: 1px solid #cbd5e1;">🎙️ เครื่องบันทึกเสียง</div>
            <div style="background: white; padding: 7px 5px; border-radius: 6px; border: 1px solid #cbd5e1;">🧮 เครื่องคำนวณ</div>
            <div style="background: white; padding: 7px 5px; border-radius: 6px; border: 1px solid #cbd5e1;">📚 หนังสือ / ตำรา</div>
            <div style="background: white; padding: 7px 5px; border-radius: 6px; border: 1px solid #cbd5e1;">👜 กระเป๋า / เป้</div>
            <div style="background: white; padding: 7px 5px; border-radius: 6px; border: 1px solid #cbd5e1;">📻 วิทยุสื่อสาร</div>
          </div>
        </div>
        <div>
          <div class="reg-desc-text">
            เครื่องมือสื่อสาร เครื่องบันทึกภาพ<br>
            เครื่องบันทึกเสียง อุปกรณ์ที่ใช้คำนวณได้<br>
            อุปกรณ์อิเล็กทรอนิกส์ นาฬิกาทุกชนิด<br>
            รวมทั้งเอกสาร ตำรา หนังสือ<br>
            บันทึกข้อความ กระเป๋า หรืออุปกรณ์อื่นใด<br>
            นอกเหนือจากที่กำหนดในระเบียบฯ
          </div>
        </div>
      </div>
      <div class="ocsc-badge">
        🏛️ สำนักงาน ก.พ. (Office of the Civil Service Commission)
      </div>
    </div>
  </div>
`;

  // แผ่นที่ 4: ป้ายสิ่งที่อนุญาตให้นำเข้าห้องสอบได้ (สำนักงาน ก.พ.)
  html += `
  <div class="page-sheet">
    <div class="reg-poster allowed">
      <div class="reg-title-box">
        <h1>สิ่งที่อนุญาตให้นำเข้าห้องสอบได้</h1>
      </div>
      <div class="reg-body-grid">
        <div style="display: flex; flex-direction: column; gap: 10px; background: #f0fdf4; border: 2px solid #bbf7d0; border-radius: 10px; padding: 16px;">
          <div style="display: flex; align-items: center; gap: 10px; background: white; padding: 8px 12px; border-radius: 6px; border: 1px solid #86efac; font-weight: 700; color: #166534;">
            <span style="color: #16a34a; font-size: 18pt;">✔️</span> 🪪 บัตรประจำตัวประชาชน
          </div>
          <div style="display: flex; align-items: center; gap: 10px; background: white; padding: 8px 12px; border-radius: 6px; border: 1px solid #86efac; font-weight: 700; color: #166534;">
            <span style="color: #16a34a; font-size: 18pt;">✔️</span> 📄 บัตรประจำตัวสอบ
          </div>
          <div style="display: flex; align-items: center; gap: 10px; background: white; padding: 8px 12px; border-radius: 6px; border: 1px solid #86efac; font-weight: 700; color: #166534;">
            <span style="color: #16a34a; font-size: 18pt;">✔️</span> 🏷️ บัตรหมายเลขที่นั่งสอบ
          </div>
          <div style="display: flex; align-items: center; gap: 10px; background: white; padding: 8px 12px; border-radius: 6px; border: 1px solid #86efac; font-weight: 700; color: #166534;">
            <span style="color: #16a34a; font-size: 18pt;">✔️</span> ✏️ ปากกา ดินสอ ยางลบ
          </div>
          <div style="display: flex; align-items: center; gap: 10px; background: white; padding: 8px 12px; border-radius: 6px; border: 1px solid #86efac; font-weight: 700; color: #166534;">
            <span style="color: #16a34a; font-size: 18pt;">✔️</span> 🔑 กุญแจตู้เก็บของ (ถ้ามี)
          </div>
        </div>
        <div>
          <ol class="reg-allowed-list">
            <li><span>1.</span> <div><strong>บัตรประจำตัวประชาชน</strong><br><span style="font-size: 13pt; font-weight: 500; color: #475569;">หรือบัตรอื่นตามระเบียบฯ</span></div></li>
            <li><span>2.</span> <div><strong>บัตรประจำตัวสอบ</strong></div></li>
            <li><span>3.</span> <div><strong>บัตรหมายเลขที่นั่งสอบ</strong></div></li>
            <li><span>4.</span> <div><strong>ปากกา ดินสอ ยางลบ</strong> <span style="font-size: 13pt; font-weight: 500; color: #475569;">(สำหรับทด)</span></div></li>
            <li><span>5.</span> <div><strong>กุญแจตู้เก็บของ</strong> <span style="font-size: 13pt; font-weight: 500; color: #475569;">(ถ้ามี)</span></div></li>
          </ol>
        </div>
      </div>
      <div class="ocsc-badge" style="background: #dcfce7; border-color: #22c55e; color: #166534;">
        🏛️ สำนักงาน ก.พ. (Office of the Civil Service Commission)
      </div>
    </div>
  </div>
`;
  }

  html += `
</body>
</html>`;

  renderAndPrintHTML(html);
}

/**
 * สร้างเนื้อหาเอกสารบันทึกข้อความขอแจ้งเปลี่ยนแปลงผู้ปฏิบัติหน้าที่กรรมการกำกับการสอบ
 * อ้างอิงตามแบบฟอร์มทางการบันทึกข้อความ (ฉบับตราครุฑ) ของ มหาวิทยาลัยราชภัฏบุรีรัมย์
 */
export function renderSwapMemoDocumentHtml(options = {}) {
  const {
    swaps = [],
    docNumber = 'อว 0624.๘/752',
    issuedDate = null,
    note = '',
    settings = null,
    reason = '',
    originalProctorName = ''
  } = options || {};

  const escHtml = (val) => String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const uniName = settings?.project?.universityName || 'มหาวิทยาลัยราชภัฏบุรีรัมย์';
  const examName = settings?.project?.examName || 'สอบ ก.พ. (e-Exam) 1/2570';
  const campusLoc = settings?.project?.campusLocation || 'อาคารนวัตปัญญา มหาวิทยาลัยราชภัฏบุรีรัมย์';
  const orderNumber = settings?.project?.orderNumber || '520/2569';
  const dateIso = issuedDate ? String(issuedDate).slice(0, 10) : new Date().toISOString().slice(0, 10);
  const thaiDateStr = issuedDate ? formatThaiDate(dateIso, true) : '27 มีนาคม 2570';

  // Determine original proctors who cannot perform duties
  let unableProctorText = '';
  if (originalProctorName) {
    unableProctorText = originalProctorName;
  } else if (swaps && swaps.length > 0) {
    const fromNames = Array.from(new Set(swaps.map(s => s.fromProctorName).filter(Boolean)));
    unableProctorText = fromNames.join(', ');
  }
  if (!unableProctorText) {
    unableProctorText = 'อาจารย์ ดร. ชาติวุฒิ ธนาจิรันธร';
  }

  let reasonText = reason;
  if (!reasonText && swaps && swaps.length > 0) {
    const reasons = Array.from(new Set(swaps.map(s => s.reason).filter(Boolean)));
    if (reasons.length > 0) reasonText = reasons.join(', ');
  }
  if (!reasonText) {
    reasonText = 'มีอาการปวดศีรษะและเป็นไข้หวัด แพทย์ให้พักผ่อนรักษาตัว';
  }

  // 4-column Table rows: ชื่อผู้ปฏิบัติหน้าที่แทน | ตำแหน่ง/สังกัด | วันที่ปฏิบัติงาน | รอบสอบ
  let tableRowsHtml = '';
  if (swaps && swaps.length > 0) {
    tableRowsHtml = swaps.map(sw => {
      const repName = sw.toProctorName || sw.replacementName || 'นายชานนท์ การวิชา';
      const repPos = sw.toProctorPosition || sw.replacementPosition || 'เจ้าหน้าที่บริหารงานทั่วไป (สำนักวิทยบริการและเทคโนโลยีสารสนเทศ)';
      const repDate = sw.sessionDate ? formatThaiDate(sw.sessionDate, true) : thaiDateStr;
      const repRound = sw.sessionName || (sw.sessionStartTime ? `รอบที่ ${sw.sessionId || 1} (${formatThaiTimeRange(sw.sessionStartTime, sw.sessionEndTime)})` : 'รอบที่ 2 (รอบบ่าย)');

      return `
        <tr>
          <td style="border: 1px solid #000000; padding: 7px 10px; text-align: center; white-space: nowrap;">${escHtml(repName)}</td>
          <td style="border: 1px solid #000000; padding: 7px 10px; text-align: center;">${escHtml(repPos)}</td>
          <td style="border: 1px solid #000000; padding: 7px 10px; text-align: center; white-space: nowrap;">${escHtml(repDate)}</td>
          <td style="border: 1px solid #000000; padding: 7px 10px; text-align: center; white-space: nowrap;">${escHtml(repRound)}</td>
        </tr>
      `;
    }).join('');
  } else {
    // Default template row matching docx:
    tableRowsHtml = `
      <tr>
        <td style="border: 1px solid #000000; padding: 7px 10px; text-align: center; white-space: nowrap;">นายชานนท์ การวิชา</td>
        <td style="border: 1px solid #000000; padding: 7px 10px; text-align: center;">เจ้าหน้าที่บริหารงานทั่วไป (สำนักวิทยบริการและเทคโนโลยีสารสนเทศ)</td>
        <td style="border: 1px solid #000000; padding: 7px 10px; text-align: center; white-space: nowrap;">27 มีนาคม 2570</td>
        <td style="border: 1px solid #000000; padding: 7px 10px; text-align: center; white-space: nowrap;">รอบที่ 2 (รอบบ่าย)</td>
      </tr>
    `;
  }

  const garudaUri = (typeof THAI_GARUDA_LOGO_DATA_URI !== 'undefined' && THAI_GARUDA_LOGO_DATA_URI)
    ? THAI_GARUDA_LOGO_DATA_URI
    : '';

  const garudaImg = garudaUri
    ? `<img src="${garudaUri}" alt="ตราครุฑ" style="height: 68px; width: auto; object-fit: contain; position: absolute; left: 0; top: 0;" />`
    : '';

  return `
    <div class="swap-memo-sheet" style="font-family: 'Sarabun', 'TH Sarabun PSK', sans-serif; color: #000000; background: #ffffff; padding: 24mm 20mm 24mm 25mm; line-height: 1.6; font-size: 16px; position: relative; box-sizing: border-box;">
      <!-- Header with Garuda and Title -->
      <div style="position: relative; min-height: 75px; margin-bottom: 18px; text-align: center;">
        ${garudaImg}
        <div style="font-size: 29px; font-weight: 700; letter-spacing: 1px; padding-top: 14px;">บันทึกข้อความ</div>
      </div>

      <!-- Government Metadata Block -->
      <div style="font-size: 16px; line-height: 1.85; margin-bottom: 14px;">
        <div><strong>ส่วนราชการ</strong>&nbsp;&nbsp;สำนักวิทยบริการและเทคโนโลยีสารสนเทศ &nbsp;&nbsp;&nbsp;&nbsp;<strong>โทร.</strong> 7901</div>
        <div style="display: flex; justify-content: space-between; flex-wrap: wrap;">
          <div><strong>ที่</strong>&nbsp;&nbsp;${escHtml(docNumber || 'อว 0624.๘/752')}</div>
          <div style="margin-right: 15%;"><strong>วันที่</strong>&nbsp;&nbsp;${escHtml(thaiDateStr)}</div>
        </div>
        <div><strong>เรื่อง</strong>&nbsp;&nbsp;ขอแจ้งเปลี่ยนแปลงผู้ปฏิบัติหน้าที่กรรมการกำกับการสอบ</div>
        <div><strong>เรียน</strong>&nbsp;&nbsp;อธิการบดีมหาวิทยาลัยราชภัฏบุรีรัมย์</div>
      </div>

      <!-- Body Paragraphs -->
      <div style="line-height: 1.85; font-size: 16px; word-break: break-word;">
        <p style="text-indent: 2.5cm; margin: 0 0 10px 0;">
          ตามคำสั่งมหาวิทยาลัยราชภัฏบุรีรัมย์ ที่ ${escHtml(orderNumber)} เรื่อง แต่งตั้งคณะกรรมการกำกับการสอบ ${escHtml(examName)} ซึ่งกำหนดจัดสอบระหว่างวันที่ ${escHtml(thaiDateStr)} ณ <span style="white-space: nowrap;">${escHtml(campusLoc)}</span> นั้น
        </p>
        <p style="text-indent: 2.5cm; margin: 0 0 10px 0;">
          เนื่องด้วย ${escHtml(unableProctorText)} ซึ่งได้รับการแต่งตั้งให้ปฏิบัติหน้าที่กรรมการกำกับการสอบ ไม่สามารถปฏิบัติหน้าที่ได้เนื่องจาก ${escHtml(reasonText)}
        </p>
        <p style="text-indent: 2.5cm; margin: 0 0 14px 0;">
          ในการนี้ เพื่อให้การดำเนินงานเป็นไปด้วยความเรียบร้อย จึงขอแจ้งเปลี่ยนแปลงผู้ปฏิบัติหน้าที่กำกับการสอบ โดยมอบหมายให้บุคลากรปฏิบัติหน้าที่แทน ดังรายละเอียดต่อไปนี้:
        </p>
      </div>

      <!-- 4-column Table -->
      <table style="width: 100%; border-collapse: collapse; margin: 16px 0 18px 0; font-size: 15px;">
        <thead>
          <tr style="background: #f8fafc;">
            <th style="border: 1px solid #000000; padding: 7px 8px; text-align: center; font-weight: 700; width: 26%; white-space: nowrap;">ชื่อผู้ปฏิบัติหน้าที่แทน</th>
            <th style="border: 1px solid #000000; padding: 7px 8px; text-align: center; font-weight: 700; width: 36%;">ตำแหน่ง/สังกัด</th>
            <th style="border: 1px solid #000000; padding: 7px 8px; text-align: center; font-weight: 700; width: 19%; white-space: nowrap;">วันที่ปฏิบัติงาน</th>
            <th style="border: 1px solid #000000; padding: 7px 8px; text-align: center; font-weight: 700; width: 19%; white-space: nowrap;">รอบสอบ</th>
          </tr>
        </thead>
        <tbody>
          ${tableRowsHtml}
        </tbody>
      </table>

      ${note ? `
        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-left: 3px solid #3B1F54; padding: 8px 12px; margin-bottom: 14px; font-size: 13.5px;">
          <strong>หมายเหตุเพิ่มเติม:</strong> ${escHtml(note)}
        </div>
      ` : ''}

      <!-- Closing Paragraph -->
      <p style="text-indent: 2.5cm; margin: 16px 0 28px 0; font-size: 16px; line-height: 1.85;">
        จึงเรียนมาเพื่อโปรดทราบและพิจารณาให้ความเห็นชอบ
      </p>

      <!-- Signer Block -->
      <div style="margin-left: auto; width: 420px; text-align: center; line-height: 1.75; font-size: 16px; margin-top: 36px;">
        <div>ลงชื่อ......................................................</div>
        <div style="margin-top: 4px;">( ${escHtml(settings?.approver?.primaryName || 'อาจารย์ ดร.ณัฐพล แสนคำ')} )</div>
        <div style="white-space: nowrap;">${escHtml(settings?.approver?.primaryTitle || 'ผู้อำนวยการสำนักวิทยบริการและเทคโนโลยีสารสนเทศ')}</div>
      </div>
    </div>
  `;
}

/**
 * เปิดหน้าต่างพิมพ์ / บันทึก PDF เอกสารบันทึกข้อความเปลี่ยนตัว-สลับหน้าที่ผู้คุมสอบ
 */
export function openPrintableSwapMemo(firstArg = {}, secondArg = null, thirdArg = null) {
  let opts = {};
  const isPositional = Boolean(
    firstArg
    && (firstArg.assignments || firstArg.rooms)
    && !Object.prototype.hasOwnProperty.call(firstArg, 'swaps')
  );
  if (isPositional) {
    // Positional call: openPrintableSwapMemo(appState, swaps, docNumber)
    opts = {
      settings: firstArg.settings,
      swaps: Array.isArray(secondArg) ? secondArg : (firstArg.pendingSwaps || []),
      docNumber: thirdArg || 'อว 0624.๘/752'
    };
  } else if (typeof firstArg === 'object' && firstArg !== null) {
    opts = { ...firstArg };
  }

  const docNumber = opts.docNumber || 'อว 0624.๘/752';
  const innerHtml = renderSwapMemoDocumentHtml(opts);
  const html = `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <title>บันทึกข้อความขอแจ้งเปลี่ยนแปลงผู้ปฏิบัติหน้าที่กรรมการกำกับการสอบ (${docNumber})</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Sarabun:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400&display=swap" rel="stylesheet">
  <style>
    @page {
      size: A4 portrait;
      margin: 15mm 20mm;
    }
    * {
      box-sizing: border-box;
      font-family: 'Sarabun', sans-serif;
    }
    body {
      margin: 0;
      background: #f1f5f9;
      padding: 16px;
      color: #000000;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .print-wrap {
      max-width: 210mm;
      margin: 0 auto;
      background: #ffffff;
      box-shadow: 0 4px 18px rgba(0,0,0,0.1);
    }
    .no-print-bar {
      max-width: 210mm;
      margin: 0 auto 12px auto;
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #3B1F54;
      color: #ffffff;
      padding: 10px 18px;
      border-radius: 8px;
      font-size: 13.5px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.15);
    }
    .no-print-bar .bar-title {
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .no-print-bar .bar-actions {
      display: flex;
      gap: 8px;
    }
    .no-print-bar button {
      background: #E5A823;
      color: #1F1230;
      border: none;
      padding: 7px 16px;
      border-radius: 6px;
      font-weight: 700;
      font-family: 'Sarabun', sans-serif;
      cursor: pointer;
      transition: background 0.15s;
    }
    .no-print-bar button:hover {
      background: #f0b537;
    }
    .no-print-bar .btn-close {
      background: #475569;
      color: #ffffff;
    }
    .no-print-bar .btn-close:hover {
      background: #64748b;
    }
    .order-table-scroll {
      width: 100%;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
    }

    @media (max-width: 640px) {
      .document-page-wrap {
        padding: 16px 14px !important;
      }
      .order-divider {
        letter-spacing: 0 !important;
        white-space: nowrap !important;
        overflow: hidden !important;
      }
      .order-preamble {
        text-align: left !important;
        text-indent: 24px !important;
        font-size: 14px !important;
      }
      table.order-table {
        min-width: 560px;
        font-size: 13px !important;
      }
    }

    @media print {
      body {
        background: #ffffff;
        padding: 0;
      }
      .no-print-bar {
        display: none !important;
      }
      .print-wrap {
        box-shadow: none !important;
        max-width: 100% !important;
        margin: 0 !important;
      }
      .swap-memo-sheet {
        border: none !important;
        padding: 0 !important;
      }
    }
  </style>
</head>
<body>
  <div class="no-print-bar">
    <div class="bar-title">
      <span>📄 บันทึกข้อความขอแจ้งเปลี่ยนแปลงผู้ปฏิบัติหน้าที่กรรมการกำกับการสอบ — เลขที่ ${docNumber}</span>
    </div>
    <div class="bar-actions">
      <button onclick="window.print()">🖨️ พิมพ์ / บันทึกเป็น PDF</button>
      <button class="btn-close" onclick="window.close()">ปิดหน้าต่าง</button>
    </div>
  </div>
  <div class="print-wrap">
    ${innerHtml}
  </div>
</body>
</html>`;

  renderAndPrintHTML(html);
}

/**
 * แปลงตัวเลขเป็นเลขไทย ๐-๙
 * @param {string|number} val
 * @returns {string}
 */
export function toThaiDigits(val) {
  if (val == null) return '';
  const digits = ['๐', '๑', '๒', '๓', '๔', '๕', '๖', '๗', '๘', '๙'];
  return String(val).replace(/[0-9]/g, (d) => digits[+d]);
}

/**
 * สร้าง HTML สำหรับพิมพ์คำสั่งแต่งตั้งคณะกรรมการกำกับการสอบภาคความรู้ความสามารถทั่วไป (ก.พ.)
 * อ้างอิงตามแบบฟอร์มทางการของ มหาวิทยาลัยราชภัฏบุรีรัมย์ ฉบับตราครุฑ
 * @param {Object} params
 * @param {import('../data/models.js').ProctorAssignment[]} params.assignments
 * @param {import('../data/models.js').ExamSession[]} params.sessions
 * @param {import('../data/models.js').Proctor[]} params.proctors
 * @param {import('../data/models.js').Room[]} params.rooms
 * @param {import('../data/models.js').RoomAllocation[]} [params.allocations]
 * @param {typeof import('../data/settings.js').DEFAULT_SETTINGS} [params.settings]
 * @param {string} [params.orderNumber]
 * @param {string|Date} [params.issueDate]
 * @param {string} [params.approverName]
 * @param {string} [params.approverRole]
 * @returns {string}
 */
export function renderAppointmentOrderHtml({
  assignments = [],
  sessions = [],
  proctors = [],
  rooms = [],
  allocations = [],
  settings = null,
  orderNumber = '',
  issueDate = null,
  approverName = '',
  approverRole = ''
}) {
  const sessionMap = new Map((sessions || []).map(s => [s.id, s]));
  const proctorMap = new Map((proctors || []).map(p => [p.id, p]));
  const roomMap = new Map((rooms || []).map(r => [r.id, r]));
  const allocMap = new Map((allocations || []).map(a => [a.id, a]));

  const escHtml = (val) => String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  // กำหนดปี พ.ศ. และช่วงวันที่สอบ
  const dates = [...new Set((sessions || []).map(s => s.date).filter(Boolean))].sort();
  let examYearBE = 2569;
  if (dates.length > 0) {
    const dObj = new Date(dates[0]);
    if (!isNaN(dObj.getTime())) {
      examYearBE = dObj.getFullYear() + 543;
    }
  }

  // คำนวณช่วงวันที่สอบ เช่น "๒๗ - ๒๙ มีนาคม พ.ศ. ๒๕๖๙"
  let dateRangeText = `๒๗ - ๒๙ มีนาคม พ.ศ. ${toThaiDigits(examYearBE)}`;
  if (dates.length > 0) {
    const dStart = new Date(dates[0]);
    const dEnd = new Date(dates[dates.length - 1]);
    const thaiMonths = [
      'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
      'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
    ];
    const sDay = dStart.getDate();
    const eDay = dEnd.getDate();
    const sMonth = thaiMonths[dStart.getMonth()] || 'มีนาคม';
    const eMonth = thaiMonths[dEnd.getMonth()] || 'มีนาคม';
    const sYear = dStart.getFullYear() + 543;
    const eYear = dEnd.getFullYear() + 543;

    if (dates.length === 1) {
      dateRangeText = `${toThaiDigits(sDay)} ${sMonth} พ.ศ. ${toThaiDigits(sYear)}`;
    } else if (sMonth === eMonth && sYear === eYear) {
      dateRangeText = `${toThaiDigits(sDay)} - ${toThaiDigits(eDay)} ${sMonth} พ.ศ. ${toThaiDigits(sYear)}`;
    } else {
      dateRangeText = `${toThaiDigits(sDay)} ${sMonth} พ.ศ. ${toThaiDigits(sYear)} - ${toThaiDigits(eDay)} ${eMonth} พ.ศ. ${toThaiDigits(eYear)}`;
    }
  }

  // จำนวนห้องสอบ
  const activeRooms = [...(rooms || [])].filter(r => r.isActive !== false).sort((a, b) => {
    const codeA = a.roomCode || a.code || a.id;
    const codeB = b.roomCode || b.code || b.id;
    return codeA.localeCompare(codeB, undefined, { numeric: true });
  });
  const roomCountNum = activeRooms.length || 10;
  const roomCountText = `${toThaiDigits(roomCountNum)} ห้องสอบ`;

  // ผู้อนุมัติ / อธิการบดี
  const finalApproverName = approverName || settings?.project?.presidentName || settings?.project?.approverName || 'รองศาสตราจารย์ ดร.ศิราณี  จุโฑปะมา';
  const finalApproverRole = approverRole || settings?.project?.presidentRole || 'อธิการบดีมหาวิทยาลัยราชภัฏบุรีรัมย์';

  // เลขที่คำสั่ง
  const orderNumberSlot = orderNumber ? `ที่ ${toThaiDigits(orderNumber)}/${toThaiDigits(examYearBE)}` : `ที่ &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/${toThaiDigits(examYearBE)}`;

  // วันที่ลงนามคำสั่ง (ตามต้นฉบับ ๑๒ กุมภาพันธ์ พ.ศ. ๒๕๖๙)
  let signDateHtml = `สั่ง ณ วันที่ ๑๒ กุมภาพันธ์ พ.ศ. ${toThaiDigits(examYearBE)}`;
  if (issueDate) {
    const dSign = new Date(issueDate);
    if (!isNaN(dSign.getTime())) {
      const thaiMonths = [
        'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
        'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
      ];
      const signDay = toThaiDigits(dSign.getDate());
      const signMonth = thaiMonths[dSign.getMonth()];
      const signYear = toThaiDigits(dSign.getFullYear() + 543);
      signDateHtml = `สั่ง ณ วันที่ ${signDay} ${signMonth} พ.ศ. ${signYear}`;
    }
  }

  // รูปแบบเวลา
  const formatTimeRangeThai = (session) => {
    let sTime = '08.00';
    let eTime = '12.30';
    if (session.startTime) {
      const m = String(session.startTime).match(/(\d{1,2}):(\d{2})/);
      if (m) sTime = `${m[1].padStart(2, '0')}.${m[2]}`;
    }
    if (session.endTime) {
      const m = String(session.endTime).match(/(\d{1,2}):(\d{2})/);
      if (m) eTime = `${m[1].padStart(2, '0')}.${m[2]}`;
    }
    return `${toThaiDigits(sTime)} น. - ${toThaiDigits(eTime)} น.`;
  };

  const formatRoundName = (session) => {
    if (session.name.includes('เช้า')) return 'รอบเช้า';
    if (session.name.includes('บ่าย')) return 'รอบบ่าย';
    return session.name;
  };

  // จัดกลุ่มรอบสอบตามวันที่
  const dateSessionMap = new Map();
  for (const s of (sessions || [])) {
    if (!dateSessionMap.has(s.date)) dateSessionMap.set(s.date, []);
    dateSessionMap.get(s.date).push(s);
  }

  // สร้างแถวตาราง
  let tableRowsHtml = '';

  for (const [date, dateSessions] of dateSessionMap.entries()) {
    dateSessions.sort((a, b) => String(a.startTime || '').localeCompare(String(b.startTime || '')));

    const roomRows = [];
    for (const room of activeRooms) {
      const validSessions = dateSessions.filter(s => {
        return assignments.some(a => a.sessionId === s.id && (a.roomId === room.id || (a.allocationId && allocMap.get(a.allocationId)?.roomId === room.id)));
      });
      if (validSessions.length > 0) {
        roomRows.push({ room, sessions: validSessions });
      }
    }

    const reserveSessions = dateSessions.filter(s => {
      return assignments.some(a => a.sessionId === s.id && a.role === 'reserve');
    });

    const dateTotalRows = roomRows.reduce((sum, item) => sum + item.sessions.length, 0) + reserveSessions.length;
    let isFirstRowOfDate = true;

    const dObj = new Date(date);
    const thaiMonths = [
      'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
      'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
    ];
    const dayVal = !isNaN(dObj.getTime()) ? dObj.getDate() : '';
    const dayStr = toThaiDigits(dayVal);
    const monthStr = !isNaN(dObj.getTime()) ? thaiMonths[dObj.getMonth()] : '';
    const yearStr = toThaiDigits(examYearBE);
    const thaiDateLabel = `${dayStr} ${monthStr} ${yearStr}`;

    for (const { room, sessions: rSessions } of roomRows) {
      const roomCode = room.roomCode || room.code || (room.name.match(/\d{5}/) ? room.name.match(/\d{5}/)[0] : room.name);
      let isFirstRowOfRoom = true;

      for (const s of rSessions) {
        const roomAssigns = assignments.filter(a => {
          return a.sessionId === s.id && (a.roomId === room.id || (a.allocationId && allocMap.get(a.allocationId)?.roomId === room.id));
        });

        roomAssigns.sort((x, y) => {
          if (x.role === 'chief' && y.role !== 'chief') return -1;
          if (x.role !== 'chief' && y.role === 'chief') return 1;
          return (x.orderIndex || 0) - (y.orderIndex || 0);
        });

        const proctorNamesList = roomAssigns.map((a, pIdx) => {
          const p = proctorMap.get(a.proctorId);
          let pName = '-';
          if (p) {
            const title = p.academicTitle ? `${p.academicTitle} ` : (p.title ? `${p.title} ` : '');
            pName = `${title}${p.firstName || ''} ${p.lastName || ''}`.trim();
          }
          const numLabel = toThaiDigits(pIdx + 1);
          return `<div class="proctor-name-item">${numLabel}. ${escHtml(pName)}</div>`;
        }).join('');

        tableRowsHtml += '<tr>';

        if (isFirstRowOfDate) {
          tableRowsHtml += `<td class="cell-center cell-date" rowspan="${dateTotalRows}">${thaiDateLabel}</td>`;
          isFirstRowOfDate = false;
        }

        if (isFirstRowOfRoom) {
          tableRowsHtml += `<td class="cell-center cell-room" rowspan="${rSessions.length}">${escHtml(toThaiDigits(roomCode))}</td>`;
          isFirstRowOfRoom = false;
        }

        tableRowsHtml += `<td class="cell-center cell-round">${escHtml(formatRoundName(s))}</td>`;
        tableRowsHtml += `<td class="cell-center cell-time">${formatTimeRangeThai(s)}</td>`;
        tableRowsHtml += `<td class="cell-left cell-proctors">${proctorNamesList || '-'}</td>`;
        tableRowsHtml += '</tr>\n';
      }
    }

    for (const s of reserveSessions) {
      const reserveAssigns = assignments.filter(a => a.sessionId === s.id && a.role === 'reserve');
      const reserveNamesList = reserveAssigns.map((a, pIdx) => {
        const p = proctorMap.get(a.proctorId);
        let pName = '-';
        if (p) {
          const title = p.academicTitle ? `${p.academicTitle} ` : (p.title ? `${p.title} ` : '');
          pName = `${title}${p.firstName || ''} ${p.lastName || ''}`.trim();
        }
        const numLabel = toThaiDigits(pIdx + 1);
        return `<div class="proctor-name-item">${numLabel}. ${escHtml(pName)} (สำรอง)</div>`;
      }).join('');

      tableRowsHtml += '<tr>';
      if (isFirstRowOfDate) {
        tableRowsHtml += `<td class="cell-center cell-date" rowspan="${dateTotalRows}">${thaiDateLabel}</td>`;
        isFirstRowOfDate = false;
      }
      tableRowsHtml += `<td class="cell-center cell-room">ห้องกองกลาง</td>`;
      tableRowsHtml += `<td class="cell-center cell-round">${escHtml(formatRoundName(s))}</td>`;
      tableRowsHtml += `<td class="cell-center cell-time">${formatTimeRangeThai(s)}</td>`;
      tableRowsHtml += `<td class="cell-left cell-proctors">${reserveNamesList || '-'}</td>`;
      tableRowsHtml += '</tr>\n';
    }
  }

  const garudaUri = (typeof THAI_GARUDA_LOGO_DATA_URI !== 'undefined' && THAI_GARUDA_LOGO_DATA_URI)
    ? THAI_GARUDA_LOGO_DATA_URI
    : '';

  const garudaHtml = garudaUri
    ? `<img src="${garudaUri}" alt="ตราครุฑ" class="garuda-logo" />`
    : `<div style="text-align: center; font-size: 26px; font-weight: bold; margin-bottom: 8px;">[ ตราครุฑ ]</div>`;

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <title>คำสั่งแต่งตั้งคณะกรรมการกำกับการสอบภาคความรู้ความสามารถทั่วไป (ก.พ.)</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Sarabun:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400&display=swap" rel="stylesheet">
  <style>
    @page {
      size: A4 portrait;
      margin: 18mm 15mm 18mm 15mm;
    }
    * {
      box-sizing: border-box;
      font-family: 'Sarabun', sans-serif;
    }
    body {
      margin: 0;
      padding: 0;
      color: #000000;
      background: #f1f5f9;
      font-size: 15px;
      line-height: 1.5;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .no-print-bar {
      position: sticky;
      top: 0;
      z-index: 1000;
      background: #1e293b;
      color: #ffffff;
      padding: 10px 24px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      box-shadow: 0 2px 10px rgba(0,0,0,0.3);
      font-size: 14px;
    }
    .no-print-bar .bar-title {
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .no-print-bar .bar-actions {
      display: flex;
      gap: 10px;
    }
    .no-print-bar button {
      cursor: pointer;
      font-family: 'Sarabun', sans-serif;
      font-size: 13.5px;
      font-weight: 700;
      padding: 7px 18px;
      border-radius: 6px;
      border: none;
      transition: all 0.15s;
    }
    .btn-print-order {
      background: #3B1F54;
      color: #ffffff;
      border: 1px solid #7c3aed !important;
    }
    .btn-print-order:hover {
      background: #4c286d;
    }
    .btn-close-order {
      background: #475569;
      color: #ffffff;
    }
    .btn-close-order:hover {
      background: #64748b;
    }

    .document-page-wrap {
      max-width: 210mm;
      margin: 24px auto;
      background: #ffffff;
      padding: 24mm 20mm 24mm 20mm;
      box-shadow: 0 4px 18px rgba(0,0,0,0.1);
      box-sizing: border-box;
    }

    .garuda-logo {
      display: block;
      margin: 0 auto 10px auto;
      height: 96px;
      width: auto;
      object-fit: contain;
    }

    .order-title {
      text-align: center;
      font-size: 19px;
      font-weight: 700;
      line-height: 1.35;
      margin-bottom: 2px;
    }
    .order-number {
      text-align: center;
      font-size: 16px;
      line-height: 1.4;
      margin-bottom: 6px;
    }
    .order-subject {
      text-align: center;
      font-size: 16px;
      font-weight: 700;
      line-height: 1.45;
      max-width: 95%;
      margin: 0 auto;
    }
    .order-divider {
      text-align: center;
      letter-spacing: 2px;
      margin: 6px 0 14px 0;
      font-size: 14px;
    }

    .order-preamble {
      text-align: justify;
      text-justify: inter-cluster;
      text-indent: 52px;
      font-size: 15.5px;
      line-height: 1.6;
      margin-bottom: 16px;
    }

    table.order-table {
      width: 100%;
      border-collapse: collapse;
      margin: 16px 0;
      font-size: 14.5px;
      line-height: 1.4;
    }
    table.order-table th, table.order-table td {
      border: 1px solid #000000;
      padding: 6px 8px;
      vertical-align: top;
      color: #000000;
    }
    table.order-table th {
      font-weight: 700;
      text-align: center;
      background: #ffffff;
    }
    table.order-table thead {
      display: table-header-group;
    }
    table.order-table tr {
      page-break-inside: avoid;
    }

    .cell-center {
      text-align: center;
    }
    .cell-left {
      text-align: left;
    }
    .cell-date {
      width: 18%;
      vertical-align: top;
      font-weight: 500;
    }
    .cell-room {
      width: 13%;
      vertical-align: top;
      font-weight: 600;
    }
    .cell-round {
      width: 13%;
      vertical-align: top;
    }
    .cell-time {
      width: 21%;
      vertical-align: top;
      white-space: nowrap;
    }
    .cell-proctors {
      width: 35%;
      vertical-align: top;
    }
    .proctor-name-item {
      margin-bottom: 4px;
    }
    .proctor-name-item:last-child {
      margin-bottom: 0;
    }

    .order-duties-block {
      margin-top: 20px;
      font-size: 15.5px;
      line-height: 1.65;
      text-align: justify;
      text-justify: inter-cluster;
      page-break-inside: avoid;
    }
    .order-duties-block p {
      text-indent: 52px;
      margin: 0 0 12px 0;
    }

    .order-signature-block {
      margin-top: 26px;
      page-break-inside: avoid;
      font-size: 15.5px;
      line-height: 1.6;
    }
    .order-date-row {
      text-align: right;
      padding-right: 40px;
      margin-bottom: 30px;
    }
    .order-sign-box {
      width: 340px;
      margin-left: auto;
      text-align: center;
    }

    .order-table-scroll {
      width: 100%;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
    }

    @media (max-width: 640px) {
      .document-page-wrap {
        padding: 16px 14px !important;
      }
      .order-divider {
        letter-spacing: 0 !important;
        white-space: nowrap !important;
        overflow: hidden !important;
      }
      .order-preamble {
        text-align: left !important;
        text-indent: 24px !important;
        font-size: 14px !important;
      }
      table.order-table {
        min-width: 560px;
        font-size: 13px !important;
      }
    }

    @media print {
      body {
        background: #ffffff !important;
        font-size: 14.5px;
      }
      .no-print-bar {
        display: none !important;
      }
      .document-page-wrap {
        margin: 0 !important;
        padding: 0 !important;
        max-width: 100% !important;
        box-shadow: none !important;
        border: none !important;
      }
      table.order-table th {
        background: #ffffff !important;
      }
    }
  </style>
</head>
<body>
  <div class="no-print-bar">
    <div class="bar-title">
      <span>📜 คำสั่งแต่งตั้งคณะกรรมการกำกับการสอบภาคความรู้ความสามารถทั่วไป (ก.พ.) ฉบับทางการ</span>
    </div>
    <div class="bar-actions">
      <button class="btn-print-order" onclick="window.print()">🖨️ สั่งพิมพ์เอกสาร (Print / Save PDF)</button>
      <button class="btn-close-order" onclick="window.close()">✕ ปิดหน้าต่าง</button>
    </div>
  </div>

  <div class="document-page-wrap">
    <!-- ตราครุฑ -->
    ${garudaHtml}

    <!-- หัวเรื่องคำสั่ง -->
    <div class="order-title">คำสั่งมหาวิทยาลัยราชภัฏบุรีรัมย์</div>
    <div class="order-number">${orderNumberSlot}</div>
    <div class="order-subject">
      เรื่อง แต่งตั้งคณะกรรมการกำกับการสอบภาคความรู้ความสามารถทั่วไป ด้วยระบบอิเล็กทรอนิกส์<br>
      ของสำนักงาน ก.พ. ประจำปี ${toThaiDigits(examYearBE)} ศูนย์สอบมหาวิทยาลัยราชภัฏบุรีรัมย์ ครั้งที่ ๑
    </div>
    <div class="order-divider">------------------------------------------------</div>

    <!-- ข้อความเกริ่นนำ -->
    <div class="order-preamble">
      ด้วย มหาวิทยาลัยราชภัฏบุรีรัมย์ ได้ร่วมกับสำนักงาน ก.พ. ดำเนินงานบริหารการจัดสอบ ภาคความรู้ความสามารถทั่วไป ด้วยระบบอิเล็กทรอนิกส์ของสำนักงาน ก.พ. ประจำปี ${toThaiDigits(examYearBE)} ศูนย์สอบมหาวิทยาลัยราชภัฏบุรีรัมย์ ครั้งที่ ๑ ระหว่างวันที่ ${dateRangeText} จำนวน ${roomCountText} ณ อาคารนวัตปัญญา มหาวิทยาลัยราชภัฏบุรีรัมย์ ดังนั้น เพื่อให้การกำกับการสอบความรู้ ความสามารถทั่วไป ด้วยระบบอิเล็กทรอนิกส์ของสำนักงาน ก.พ. ประจำปี ${toThaiDigits(examYearBE)} ดำเนินไปด้วยความเรียบร้อย มหาวิทยาลัยฯ จึงแต่งตั้งคณะกรรมการกำกับการสอบภาคความรู้ความสามารถทั่วไป ด้วยระบบอิเล็กทรอนิกส์ของสำนักงาน ก.พ. ประจำปี ${toThaiDigits(examYearBE)} ศูนย์สอบมหาวิทยาลัยราชภัฏบุรีรัมย์ ดังรายชื่อต่อไปนี้
    </div>

    <!-- ตารางรายชื่ออาจารย์คุมสอบ -->
    <div class="order-table-scroll">
    <table class="order-table">
      <thead>
        <tr>
          <th style="width: 18%;">วัน/เดือน/ปี<br>ที่สอบ</th>
          <th style="width: 14%;">หมายเลข<br>ห้องสอบ</th>
          <th style="width: 14%;">รอบ<br>การสอบ</th>
          <th style="width: 20%;">เวลา</th>
          <th style="width: 34%;">รายชื่ออาจารย์คุมสอบ</th>
        </tr>
      </thead>
      <tbody>
        ${tableRowsHtml}
      </tbody>
    </table>
    </div>

    <!-- ส่วนท้าย: หน้าที่ความรับผิดชอบ -->
    <div class="order-duties-block">
      <p>
        <strong>มีหน้าที่ :</strong> ควบคุม ดูแล และกำกับการสอบห้องสอบในการสอบภาคความรู้ความสามารถทั่วไป ด้วยระบบอิเล็กทรอนิกส์ของสำนักงาน ก.พ. ประจำปี ${toThaiDigits(examYearBE)} ศูนย์สอบมหาวิทยาลัยราชภัฏบุรีรัมย์ ครั้งที่ ๑ ระหว่างวันที่ ${dateRangeText} ตั้งแต่เวลา ๐๘.๐๐ น. - ๑๗.๓๐ น. ณ ชั้น ๑ และชั้น ๒ อาคารนวัตปัญญา (อาคาร ๑๗) มหาวิทยาลัยราชภัฏบุรีรัมย์ ตามวัน เวลา และสถานที่ที่กำหนดในตารางสอบ เพื่อให้การดำเนินการสอบเป็นไปด้วยความเรียบร้อย รวมถึงแก้ไขปัญหาที่เกิดขึ้นในระหว่างการสอบ
      </p>
      <p>
        ทั้งนี้ ขอให้ผู้ที่ได้รับมอบหมายปฏิบัติหน้าที่อย่างสุดความสามารถ เพื่อให้การดำเนินการกำกับการสอบภาคความรู้ความสามารถทั่วไป ด้วยระบบอิเล็กทรอนิกส์ของสำนักงาน ก.พ. ประจำปี ${toThaiDigits(examYearBE)} ศูนย์สอบมหาวิทยาลัยราชภัฏบุรีรัมย์ เกิดประสิทธิภาพสูงสุด เพื่อให้เกิดผลดีต่อทางราชการ
      </p>
    </div>

    <!-- ส่วนลงนาม -->
    <div class="order-signature-block">
      <div class="order-date-row">
        ${signDateHtml}
      </div>
      <div class="order-sign-box">
        <div style="height: 48px;"></div>
        <div>(${escHtml(finalApproverName)})</div>
        <div style="font-weight: 600;">${escHtml(finalApproverRole)}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export function openPrintableAppointmentOrder({
  assignments = [],
  sessions = [],
  proctors = [],
  rooms = [],
  allocations = [],
  settings = null,
  orderNumber = '',
  issueDate = null,
  approverName = '',
  approverRole = ''
}) {
  const html = renderAppointmentOrderHtml({
    assignments,
    sessions,
    proctors,
    rooms,
    allocations,
    settings,
    orderNumber,
    issueDate,
    approverName,
    approverRole
  });
  renderAndPrintHTML(html);
}

/**
 * เปิดหน้าต่างพิมพ์บัตรประจำตัวที่นั่งสอบ (Seat Slips / Desk Cards)
 * วางผังตัด 8 ที่นั่งต่อ 1 หน้ากระดาษ A4 (2 คอลัมน์ x 4 แถว) มีเส้นประสำหรับตัด
 * @param {Object} appState
 * @param {string|null} filterRoomId - ระบุ id ห้องสอบเฉพาะเจาะจง หรือ null เพื่อพิมพ์ทุกห้อง
 */
export function openPrintableSeatSlips(appState, filterRoomId = null) {
  const rooms = filterRoomId
    ? (appState.rooms || []).filter(r => r.id === filterRoomId)
    : (appState.rooms || []).filter(r => r.isActive !== false);

  if (!rooms || rooms.length === 0) {
    alert('ไม่พบห้องสอบที่ต้องการพิมพ์บัตรที่นั่งสอบ');
    return;
  }

  // กำหนดปี พ.ศ. จากรอบสอบ
  let examYear = 2569;
  if (appState.sessions && appState.sessions.length > 0 && appState.sessions[0].date) {
    const d = new Date(appState.sessions[0].date);
    if (!isNaN(d.getTime())) {
      examYear = d.getFullYear() + 543;
    }
  }

  const examTitle = `การจัดสอบภาคความรู้ความสามารถทั่วไป ด้วยระบบอิเล็กทรอนิกส์ (e-Exam) สำนักงาน ก.พ. ประจำปี ${examYear} ครั้งที่ 1`;

  // สร้างรายการบัตรทั้งหมด (นับเลขต่อเนื่อง 1..N บนโต๊ะที่พร้อมใช้จริง ไม่แหว่ง ไม่ข้ามเลข)
  const sortedActiveRooms = (appState.rooms || []).filter(r => r.isActive !== false).sort((a, b) => {
    const codeA = a.roomCode || a.code || a.id;
    const codeB = b.roomCode || b.code || b.id;
    return codeA.localeCompare(codeB, undefined, { numeric: true });
  });

  // คำนวณลำดับเลขที่นั่งเริ่มต้นของแต่ละห้อง โดยนับเฉพาะโต๊ะที่พร้อมใช้จริงอย่างต่อเนื่อง
  let nextCardSeq = sortedActiveRooms.length > 0 && sortedActiveRooms[0].seatStart ? sortedActiveRooms[0].seatStart : 1;
  const roomCardStartMap = new Map();
  sortedActiveRooms.forEach(r => {
    roomCardStartMap.set(r.id, nextCardSeq);
    const usableCount = Math.max(0, (r.capacity || 0) - (r.disabledSeats || []).length);
    nextCardSeq += usableCount;
  });

  const allCards = [];
  for (const r of rooms) {
    const curStartSeat = roomCardStartMap.get(r.id) || (r.seatStart || 1);
    const usableCount = Math.max(0, (r.capacity || 0) - (r.disabledSeats || []).length);
    const roomCode = r.roomCode || r.code || r.name;
    const floor = r.floor || 1;
    const building = r.building || 'อาคาร 17';
    const buildingFull = building.includes('อาคาร') ? (building.includes('นวัตปัญญา') ? building : `อาคารนวัตปัญญา (${building})`) : `อาคารนวัตปัญญา (อาคาร ${building})`;
    const disabledSet = new Set((r.disabledSeats || []).map(Number));
    const accessibleSet = new Set((r.accessibleSeats || []).map(Number));
    const orderedUsableDesks = [];
    if (r.freeformLayout && Array.isArray(r.freeformLayout.seats) && r.freeformLayout.seats.length > 0) {
      r.freeformLayout.seats.forEach(s => {
        const dId = Number(s.deskId);
        if (!disabledSet.has(dId)) orderedUsableDesks.push(dId);
      });
    } else if ((r.layoutType === 'trapezoid-rows' || r.layoutType === 'grid-rows' || r.layoutType === 'staggered-rows') && r.rows) {
      r.rows.forEach(row => {
        (row.left || []).forEach(d => { if (!disabledSet.has(d)) orderedUsableDesks.push(d); });
        (row.right || []).forEach(d => { if (!disabledSet.has(d)) orderedUsableDesks.push(d); });
      });
    } else if (r.blocks) {
      r.blocks.forEach(b => {
        (b.columns || []).forEach(col => {
          col.forEach(d => { if (!disabledSet.has(d)) orderedUsableDesks.push(d); });
        });
      });
    }

    // รันเลขที่นั่งต่อเนื่องบนโต๊ะที่พร้อมใช้จริง เริ่มต้นที่ 1 (หรือเลขเริ่มต้นของห้องนั้น)
    for (let i = 0; i < usableCount; i++) {
      const assignedSeatNum = curStartSeat + i;
      const deskNum = orderedUsableDesks.length > 0 ? orderedUsableDesks[i] : (i + 1);
      const isAcc = accessibleSet.has(deskNum) || accessibleSet.has(assignedSeatNum);
      allCards.push({
        seatNum: assignedSeatNum,
        roomCode,
        floor,
        building: isAcc ? `${buildingFull} • ★ ที่นั่งพิเศษ (Priority seat)` : buildingFull
      });
    }
  }

  if (allCards.length === 0) {
    alert('ไม่พบข้อมูลที่นั่งสอบสำหรับพิมพ์บัตร');
    return;
  }

  // แบ่งออกเป็นหน้าละ 8 ใบ (2 คอลัมน์ x 4 แถว)
  const pageSize = 8;
  const totalPages = Math.ceil(allCards.length / pageSize);

  let pagesHtml = '';
  for (let pIdx = 0; pIdx < totalPages; pIdx++) {
    const pageCards = allCards.slice(pIdx * pageSize, (pIdx + 1) * pageSize);
    const cardsHtml = pageCards.map(card => `
      <div class="seat-slip-card">
        <div class="slip-label">เลขที่นั่ง</div>
        <div class="slip-seat-num">${card.seatNum}</div>
        <div class="slip-footer">ห้อง ${card.roomCode} ชั้น ${card.floor} ${card.building}</div>
        <div class="slip-uni-corner">มหาวิทยาลัยราชภัฏบุรีรัมย์</div>
      </div>
    `).join('');

    pagesHtml += `
      <div class="a4-page">
        <div class="cards-grid">
          ${cardsHtml}
        </div>
        <div class="page-footer">แผ่นที่ ${pIdx + 1} / ${totalPages}</div>
      </div>
    `;
  }

  const html = `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <title>บัตรประจำตัวที่นั่งสอบ (8 ที่นั่งต่อแผ่น A4) — ศูนย์สอบ CBT อาคาร 17 มรภ.บุรีรัมย์</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Sarabun:ital,wght@0,400;0,600;0,700;0,800;1,400&family=Inter:wght@400;600;700;800;900&display=swap" rel="stylesheet">
  <style>
    @page {
      size: A4 portrait;
      margin: 8mm 6mm;
    }
    * {
      box-sizing: border-box;
      font-family: 'Sarabun', 'Inter', -apple-system, sans-serif;
    }
    body {
      margin: 0;
      padding: 0;
      background: #f1f5f9;
      color: #0f172a;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .print-toolbar {
      position: sticky;
      top: 0;
      background: #1e293b;
      color: white;
      padding: 10px 24px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      box-shadow: 0 2px 10px rgba(0,0,0,0.3);
      z-index: 1000;
    }
    .print-btn {
      background: #3B1F54;
      color: #FFFFFF;
      border: 1px solid #7c3aed;
      padding: 8px 20px;
      font-size: 14px;
      font-weight: 700;
      border-radius: 6px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      transition: all 0.15s;
    }
    .print-btn:hover {
      background: #4c286d;
    }
    .close-btn {
      background: #475569;
      color: white;
      border: none;
      padding: 8px 16px;
      font-size: 13.5px;
      border-radius: 6px;
      cursor: pointer;
    }
    .close-btn:hover {
      background: #64748b;
    }
    .a4-page {
      width: 198mm;
      height: 278mm;
      max-height: 278mm;
      margin: 18px auto;
      background: #ffffff;
      padding: 4mm 3mm 2mm 3mm;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      box-shadow: 0 4px 14px rgba(0,0,0,0.1);
      page-break-after: always;
      page-break-inside: avoid;
    }
    .a4-page:last-child {
      page-break-after: auto;
    }
    .cards-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      grid-template-rows: repeat(4, 1fr);
      gap: 5mm;
      height: 268mm;
    }
    .seat-slip-card {
      border: 1.5px dashed #475569;
      border-radius: 6px;
      padding: 8px 12px 18px 12px;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      text-align: center;
      background: #ffffff;
      position: relative;
      gap: 2px;
    }
    .slip-label {
      font-size: 16px;
      font-weight: 700;
      color: #334155;
      letter-spacing: 0.5px;
    }
    .slip-seat-num {
      font-size: 118px;
      font-weight: 900;
      color: #000000;
      line-height: 0.92;
      margin: 4px 0;
      font-family: 'Inter', 'Sarabun', sans-serif;
      letter-spacing: -2px;
    }
    .slip-footer {
      font-size: 11.5px;
      color: #1e293b;
      font-weight: 600;
      line-height: 1.3;
      margin-top: 2px;
    }
    .slip-uni-corner {
      position: absolute;
      bottom: 6px;
      right: 10px;
      font-size: 10px;
      font-weight: 700;
      color: #334155;
      letter-spacing: 0.1px;
    }
    .page-footer {
      text-align: center;
      font-size: 9.5px;
      color: #94a3b8;
      height: 4mm;
      line-height: 4mm;
    }
    .order-table-scroll {
      width: 100%;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
    }

    @media (max-width: 640px) {
      .document-page-wrap {
        padding: 16px 14px !important;
      }
      .order-divider {
        letter-spacing: 0 !important;
        white-space: nowrap !important;
        overflow: hidden !important;
      }
      .order-preamble {
        text-align: left !important;
        text-indent: 24px !important;
        font-size: 14px !important;
      }
      table.order-table {
        min-width: 560px;
        font-size: 13px !important;
      }
    }

    @media print {
      body {
        background: #ffffff;
      }
      .no-print {
        display: none !important;
      }
      .a4-page {
        margin: 0 !important;
        padding: 4mm 3mm 2mm 3mm !important;
        box-shadow: none !important;
        width: 100% !important;
        height: 278mm !important;
      }
    }
  </style>
</head>
<body>
  <div class="print-toolbar no-print">
    <div style="display: flex; align-items: center; gap: 12px;">
      <span style="font-size: 18px;">🖨️</span>
      <div>
        <div style="font-weight: 700; font-size: 15px;">พิมพ์บัตรประจำตัวที่นั่งสอบ (สำหรับตัดแจก/ติดโต๊ะผู้เข้าสอบ)</div>
        <div style="font-size: 12px; color: #94a3b8;">รวมทั้งหมด ${allCards.length} ที่นั่ง (${totalPages} แผ่น A4 • 8 ที่นั่งต่อ 1 แผ่น)</div>
      </div>
    </div>
    <div style="display: flex; gap: 10px;">
      <button class="print-btn" onclick="window.print()">
        <span>🖨️ สั่งพิมพ์ออกเครื่องพิมพ์ (A4)</span>
      </button>
      <button class="close-btn" onclick="window.close()">ปิดหน้าต่าง</button>
    </div>
  </div>

  ${pagesHtml}
</body>
</html>`;

  renderAndPrintHTML(html);
}


