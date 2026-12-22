import { THAI_GARUDA_LOGO_DATA_URI } from '../data/branding.js';

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toThaiDigits(str) {
  const thaiDigits = ['๐', '๑', '๒', '๓', '๔', '๕', '๖', '๗', '๘', '๙'];
  return String(str ?? '').replace(/\d/g, d => thaiDigits[Number(d)]);
}

function formatThaiDateLong(dateStr) {
  if (!dateStr) return '....................';
  const months = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return toThaiDigits(String(dateStr));
  return toThaiDigits(`${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear() + 543}`);
}

function formatThaiDateTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return toThaiDigits(
    d.toLocaleString('th-TH', {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit'
    }) + ' น.'
  );
}

function formatTimePart(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatTimeRangeThai(session) {
  const st = formatTimePart(session?.startTime);
  const en = formatTimePart(session?.endTime);
  if (!st || !en) return '-';
  return toThaiDigits(`${st} - ${en} น.`);
}

function formatProctorFull(p, fallbackId) {
  if (!p) return fallbackId || '-';
  return `${p.academicTitle ? p.academicTitle + ' ' : ''}${p.firstName || ''} ${p.lastName || ''}`.trim() || p.id;
}

function getProctorPosition(p) {
  if (!p) return 'อาจารย์';
  if (p.position && String(p.position).trim()) return String(p.position).trim();
  return p.proctorType === 'staff' ? 'เจ้าหน้าที่' : 'อาจารย์';
}

export function renderSwapDocSignaturePage({ reqRow, state, role, token }) {
  const proctorMap = new Map((state?.proctors || []).map(p => [String(p.id), p]));
  const sessionMap = new Map((state?.sessions || []).map(s => [s.id, s]));
  const roomMap = new Map((state?.rooms || []).map(r => [r.id, r]));

  const reqP = proctorMap.get(String(reqRow.requester_id));
  const tgtP = proctorMap.get(String(reqRow.target_id));
  const nameA = formatProctorFull(reqP, reqRow.requester_id);
  const nameB = formatProctorFull(tgtP, reqRow.target_id);
  const posA = getProctorPosition(reqP);
  const posB = getProctorPosition(tgtP);
  const deptA = reqP?.unit || reqP?.department || 'สำนักวิทยบริการฯ';
  const deptB = tgtP?.unit || tgtP?.department || 'มหาวิทยาลัยราชภัฏบุรีรัมย์';

  const sessA = sessionMap.get(reqRow.session_id);
  const roomA = roomMap.get(reqRow.room_id);
  const roomCodeA = toThaiDigits(roomA?.roomCode || roomA?.name || reqRow.room_id || 'สำรอง');
  const dateA = formatThaiDateLong(sessA?.date);
  const timeA = formatTimeRangeThai(sessA);
  const startTimeA = toThaiDigits(formatTimePart(sessA?.startTime) || '๐๘:๐๐');

  const isMutual = reqRow.swap_mode === 'swap' && reqRow.target_session_id;
  const sessB = isMutual ? sessionMap.get(reqRow.target_session_id) : null;
  const roomB = isMutual ? roomMap.get(reqRow.target_room_id) : null;
  const roomCodeB = toThaiDigits(roomB?.roomCode || roomB?.name || reqRow.target_room_id || 'สำรอง');
  const dateB = formatThaiDateLong(sessB?.date);
  const timeB = formatTimeRangeThai(sessB);

  const docDate = formatThaiDateLong(reqRow.created_at || new Date().toISOString());
  const orderNumber = toThaiDigits(state?.settings?.project?.orderNumber || '๕๒๐/๒๕๖๙');
  const approverP = reqRow.approver_id ? proctorMap.get(String(reqRow.approver_id)) : null;
  const approverName = approverP
    ? formatProctorFull(approverP, reqRow.approver_id)
    : (state?.settings?.approver?.primaryName || 'อาจารย์ ดร.ณัฐพล แสนคำ');
  const approverTitle = state?.settings?.approver?.primaryTitle || 'ผู้อำนวยการสำนักวิทยบริการและเทคโนโลยีสารสนเทศ';
  const isApproved = reqRow.status === 'APPROVED';
  const isDeclined = reqRow.status === 'DECLINED_BY_APPROVER';
  const approvalTimeText = formatThaiDateTime(reqRow.updated_at || reqRow.created_at);

  const canSignA = role === 'a' && reqRow.status === 'PENDING_REQUESTER_CONFIRM' && !reqRow.signature_a;
  const canSignB = role === 'b' && reqRow.status === 'PENDING_TARGET' && !reqRow.signature_b;
  const canSign = canSignA || canSignB;

  const statusTextMap = {
    PENDING_REQUESTER_CONFIRM: 'รอผู้ขอเปลี่ยนแปลงลงนามยืนยัน',
    PENDING_TARGET: 'รอผู้ปฏิบัติหน้าที่แทนอ่านเอกสารและลงนามยินยอม',
    PENDING_APPROVAL: 'ลงนามครบทั้งสองฝ่ายแล้ว — รอผู้อนุมัติพิจารณา',
    APPROVED: 'อนุมัติเรียบร้อยแล้ว — อัปเดตตารางคุมสอบแล้ว',
    REJECTED_BY_TARGET: 'ผู้ปฏิบัติหน้าที่แทนปฏิเสธคำขอ',
    DECLINED_BY_APPROVER: 'อาจารย์ผู้อนุมัติไม่อนุมัติ',
    CANCELLED: 'ยกเลิกคำขอแล้ว',
    INVALIDATED: 'ตารางเปลี่ยนแปลงก่อนอนุมัติ'
  };

  const garudaHtml = THAI_GARUDA_LOGO_DATA_URI
    ? `<img src="${THAI_GARUDA_LOGO_DATA_URI}" alt="ตราครุฑ" class="garuda-img" />`
    : '';

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>บันทึกข้อความขอแจ้งเปลี่ยนแปลงผู้ปฏิบัติหน้าที่คณะกรรมการกำกับห้องสอบ (e-Exam)</title>
  <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700;800&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px 12px 44px;
      font-family: 'Sarabun', 'TH SarabunPSK', sans-serif;
      background: #F2F0F7;
      color: #0F172A;
      line-height: 1.65;
    }
    .wrap { max-width: 820px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
    .status-banner {
      background: #FFFFFF;
      border: 1px solid #DDD3EE;
      border-left: 4px solid #3B1F54;
      border-radius: 10px;
      padding: 10px 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 13.5px;
      font-weight: 700;
      color: #3B1F54;
    }
    .memo-sheet {
      background: #FFFFFF;
      border: 1px solid #CBD5E1;
      border-radius: 6px;
      padding: 46px 56px 54px;
      box-shadow: 0 8px 24px rgba(38, 22, 62, 0.07);
      font-size: 16.5px;
      color: #000000;
      line-height: 1.85;
    }
    .memo-head {
      position: relative;
      min-height: 74px;
      text-align: center;
      margin-bottom: 18px;
    }
    .garuda-img {
      height: 68px;
      width: auto;
      position: absolute;
      left: 0;
      top: 0;
    }
    .memo-title {
      font-size: 28px;
      font-weight: 700;
      padding-top: 14px;
      letter-spacing: 0.5px;
    }
    .meta-block { font-size: 16.5px; line-height: 1.95; margin-bottom: 10px; }
    .meta-grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px 16px;
    }
    .meta-label { font-weight: 700; margin-right: 10px; }
    .indent {
      text-indent: 2.5em;
      margin: 0 0 12px;
      text-align: justify;
    }
    .sig-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 24px;
      margin-top: 34px;
      text-align: center;
      font-size: 16px;
      line-height: 1.8;
    }
    .sig-box-preview {
      min-height: 62px;
      display: flex;
      align-items: flex-end;
      justify-content: center;
      margin-bottom: -4px;
    }
    .sig-box-preview img { max-height: 58px; max-width: 190px; object-fit: contain; }
    .sig-pending-tag {
      font-size: 12px;
      color: #94A3B8;
      border: 1px dashed #CBD5E1;
      padding: 4px 12px;
      border-radius: 6px;
      margin-bottom: 6px;
    }
    .sign-panel {
      background: #FFFFFF;
      border: 2px solid #3B1F54;
      border-radius: 12px;
      padding: 16px;
      box-shadow: 0 8px 24px rgba(59, 31, 84, 0.10);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .pad-wrap {
      border: 1.5px dashed #94A3B8;
      border-radius: 10px;
      background: #FAF9FC;
      overflow: hidden;
      touch-action: none;
    }
    canvas#sig-canvas {
      display: block;
      width: 100%;
      height: 170px;
      cursor: crosshair;
      touch-action: none;
    }
    .btn-row { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
    .btn {
      border: 1px solid transparent;
      border-radius: 8px;
      padding: 8px 15px;
      font-family: inherit;
      font-size: 13.5px;
      font-weight: 700;
      cursor: pointer;
    }
    .btn-primary { background: #3B1F54; color: #FFFFFF; }
    .btn-secondary { background: #FFFFFF; border-color: #CBD5E1; color: #334155; }
    .btn-danger { background: #DC2626; color: #FFFFFF; }
    .btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .msg-box { display: none; padding: 10px 12px; border-radius: 8px; font-size: 13.5px; font-weight: 600; }
    .msg-box.ok { display: block; background: #ECFDF5; color: #065F46; border: 1px solid #A7F3D0; }
    .msg-box.err { display: block; background: #FEF2F2; color: #B91C1C; border: 1px solid #FECACA; }
    @media (max-width: 600px) {
      body { padding: 10px 8px; }
      .status-banner { padding: 10px 12px; font-size: 13px; }
      .status-banner .btn { min-height: 40px; padding: 8px 14px !important; font-size: 13px !important; }
      .memo-sheet { padding: 18px 14px 24px; font-size: 14.5px; line-height: 1.75; }
      .garuda-img { height: 48px; }
      .memo-title { font-size: 22px; padding-top: 8px; }
      .meta-block { font-size: 14px; }
      .meta-dept-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 10px; }
      .meta-phone-part { white-space: nowrap; }
      .meta-grid-2 { grid-template-columns: 1fr; gap: 0; }
      .indent { text-align: left; text-indent: 1.5em; }
      .sig-grid { grid-template-columns: 1fr; gap: 22px; font-size: 14.5px; }
      .btn { min-height: 42px; }
    }
    @page {
      size: A4 portrait;
      margin: 16mm 22mm;
    }
    @media print {
      body { background: #FFFFFF; padding: 0; margin: 0; }
      .wrap { max-width: none; gap: 0; }
      .status-banner, .sign-panel, .msg-box { display: none !important; }
      .memo-sheet {
        border: none;
        box-shadow: none;
        padding: 0;
        font-size: 16px;
        line-height: 1.82;
      }
      .memo-head { min-height: 70px; margin-bottom: 16px; }
      .garuda-img { height: 68px; }
      .memo-title { font-size: 28px; padding-top: 14px; }
      .meta-block { font-size: 16px; line-height: 1.9; margin-bottom: 10px; }
      .indent { margin: 0 0 12px; }
      .sig-grid { margin-top: 22px; font-size: 15.5px; line-height: 1.75; break-inside: avoid; }
      .sig-box-preview { min-height: 52px; }
      .sig-box-preview img { max-height: 50px; }
      .sig-pending-tag { display: none !important; }
      .approval-stamp-box { margin-top: 14px !important; padding: 8px 14px !important; font-size: 13.5px !important; line-height: 1.5 !important; break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="status-banner">
      <span>สถานะ: ${esc(statusTextMap[reqRow.status] || reqRow.status)}</span>
      <div style="display: flex; gap: 6px; flex-wrap: wrap;">
        <button type="button" class="btn btn-secondary" onclick="window.print()" style="padding: 5px 12px; font-size: 12.5px;">พิมพ์ / บันทึก PDF</button>
      </div>
    </div>

    <div class="memo-sheet">
      <div class="memo-head">
        ${garudaHtml}
        <div class="memo-title">บันทึกข้อความ</div>
      </div>

      <div class="meta-block">
        <div class="meta-dept-row"><span><span class="meta-label">ส่วนราชการ</span> ${esc(deptA)}</span> <span class="meta-phone-part">โทร. ..................</span></div>
        <div class="meta-grid-2">
          <div><span class="meta-label">ที่</span> อว ............../.........</div>
          <div><span class="meta-label">วันที่</span> ${esc(docDate)}</div>
        </div>
        <div><span class="meta-label">เรื่อง</span> ${isMutual ? 'ขอแจ้งสลับผู้ปฏิบัติหน้าที่คณะกรรมการกำกับห้องสอบ' : 'ขอแจ้งเปลี่ยนแปลงผู้ปฏิบัติหน้าที่คณะกรรมการกำกับห้องสอบ'}</div>
        <div><span class="meta-label">เรียน</span> อธิการบดีมหาวิทยาลัยราชภัฏบุรีรัมย์</div>
      </div>

      <p class="indent">
        ตามคำสั่งมหาวิทยาลัยราชภัฏบุรีรัมย์ ที่ ${esc(orderNumber)} เรื่อง แต่งตั้งคณะกรรมการกำกับห้องสอบ
        การจัดสอบภาคความรู้ความสามารถทั่วไป ด้วยระบบอิเล็กทรอนิกส์ (e-Exam) สำนักงาน ก.พ. ประจำปี
        ๒๕๖๙ ครั้งที่ ๑ ซึ่งกำหนดจัดสอบระหว่างวันที่ ๒๗ มีนาคม ๒๕๖๙ - ๓๐ มีนาคม ๒๕๖๙ ณ
        อาคารนวัตปัญญา มหาวิทยาลัยราชภัฏบุรีรัมย์ นั้น
      </p>

      <p class="indent">
        เนื่องด้วย ข้าพเจ้า ${esc(nameA)} ตำแหน่ง ${esc(posA)} สังกัด
        ${esc(deptA)} ซึ่งได้รับการแต่งตั้งให้ปฏิบัติหน้าที่กรรมการกำกับห้องสอบ ประจำห้องสอบ ${esc(roomCodeA)} วันที่
        ${esc(dateA)} เวลา ${esc(timeA)} ไม่สามารถปฏิบัติหน้าที่ได้ เนื่องจาก
        ${esc(reqRow.reason || '-')}
      </p>

      ${isMutual ? `
        <p class="indent">
          ในการนี้ เพื่อให้การดำเนินงานเป็นไปด้วยความเรียบร้อย
          จึงขอแจ้งสลับผู้ปฏิบัติหน้าที่กำกับห้องสอบ โดยให้ ${esc(nameB)} ตำแหน่ง
          ${esc(posB)} สังกัด ${esc(deptB)} เข้าปฏิบัติหน้าที่กรรมการคุมสอบแทนในห้องสอบ ${esc(roomCodeA)}
          วันที่ ${esc(dateA)} เวลา ${esc(timeA)} และข้าพเจ้าจะเข้าปฏิบัติหน้าที่กรรมการคุมสอบแทนในห้องสอบ ${esc(roomCodeB)}
          วันที่ ${esc(dateB)} เวลา ${esc(timeB)}
        </p>
      ` : `
        <p class="indent">
          ในการนี้ เพื่อให้การดำเนินงานเป็นไปด้วยความเรียบร้อย
          จึงขอแจ้งเปลี่ยนแปลงผู้ปฏิบัติหน้าที่กำกับห้องสอบ โดยมอบหมายให้ ${esc(nameB)} ตำแหน่ง
          ${esc(posB)} สังกัด ${esc(deptB)} เข้าปฏิบัติหน้าที่กรรมการคุมสอบแทน ตั้งแต่เวลา ${esc(startTimeA)} น. เป็นต้นไป
        </p>
      `}

      <p class="indent">จึงเรียนมาเพื่อโปรดพิจารณา</p>

      <div class="sig-grid">
        <!-- ฝั่งซ้าย: ผู้คุมสอบแทน (B) ตามแบบฟอร์มต้นฉบับ -->
        <div>
          <div class="sig-box-preview">
            ${reqRow.signature_b
              ? `<img src="${esc(reqRow.signature_b)}" alt="ลายเซ็นผู้คุมสอบแทน" />`
              : `<span class="sig-pending-tag">${reqRow.status === 'REJECTED_BY_TARGET' ? 'ปฏิเสธคำขอ' : 'รอลงนามยินยอม'}</span>`}
          </div>
          <div>ลงชื่อ......................................................</div>
          <div>( ${esc(nameB)} )</div>
          <div>${isMutual ? 'ผู้คุมสอบสลับเวร' : 'ผู้คุมสอบแทน'}</div>
          ${reqRow.signature_b_at ? `<div style="font-size: 11.5px; color: #475569;">ลงนามเมื่อ ${esc(formatThaiDateTime(reqRow.signature_b_at))}</div>` : ''}
        </div>

        <!-- ฝั่งขวา: ผู้ขอเปลี่ยน (A) ตามแบบฟอร์มต้นฉบับ -->
        <div>
          <div class="sig-box-preview">
            ${reqRow.signature_a
              ? `<img src="${esc(reqRow.signature_a)}" alt="ลายเซ็นผู้ขอเปลี่ยน" />`
              : `<span class="sig-pending-tag">รอลงนาม</span>`}
          </div>
          <div>ลงชื่อ......................................................</div>
          <div>( ${esc(nameA)} )</div>
          <div>ตำแหน่ง ${esc(posA)}</div>
          ${reqRow.signature_a_at ? `<div style="font-size: 11.5px; color: #475569;">ลงนามเมื่อ ${esc(formatThaiDateTime(reqRow.signature_a_at))}</div>` : ''}
        </div>
      </div>

      ${(isApproved || isDeclined) ? `
        <div class="approval-stamp-box" style="margin-top: 22px; padding: 10px 16px; border: 1px solid #111111; background: #F8FAFC; font-size: 14.5px; line-height: 1.6; color: #000000;">
          <div style="font-weight: 700;">
            ผลการพิจารณาของผู้อนุมัติ:
            <span style="margin-left: 6px; color: ${isApproved ? '#065F46' : '#B91C1C'};">
              ${isApproved ? '[ / ] อนุมัติ' : '[ X ] ไม่อนุมัติ'}
            </span>
          </div>
          <div style="margin-top: 2px;">
            ยืนยันทางอิเล็กทรอนิกส์โดย: ${esc(approverName)} (${esc(approverTitle)})
          </div>
          ${approvalTimeText ? `<div style="font-size: 12.5px; color: #334155;">วันที่พิจารณา: ${esc(approvalTimeText)}</div>` : ''}
        </div>
      ` : ''}
    </div>

    <div id="sign-msg" class="msg-box"></div>

    ${canSign ? `
      <div class="sign-panel" id="sign-panel">
        <div style="font-size: 15px; font-weight: 800; color: #3B1F54;">
          ${canSignA ? 'ลงลายมือชื่อผู้ขอเปลี่ยนแปลง เพื่อส่งเอกสารให้ผู้ปฏิบัติหน้าที่แทน' : 'ลงลายมือชื่อผู้ปฏิบัติหน้าที่แทน เพื่อยืนยันยินยอมและเสนอผู้อนุมัติ'}
        </div>
        <div style="font-size: 12.5px; color: #475569;">ใช้นิ้วหรือเมาส์เซ็นชื่อในกรอบด้านล่างให้ชัดเจน</div>
        <div class="pad-wrap">
          <canvas id="sig-canvas"></canvas>
        </div>
        <div class="btn-row">
          <label class="btn btn-secondary" style="cursor: pointer; margin: 0;">
            แนบรูปลายเซ็น
            <input type="file" id="file-swap-sig-doc" accept="image/png,image/jpeg,image/webp" style="display: none;">
          </label>
          <button type="button" class="btn btn-secondary" id="btn-clear-sig">ล้างลายเซ็น</button>
          ${canSignB ? `<button type="button" class="btn btn-danger" id="btn-decline-sig">ปฏิเสธคำขอ</button>` : ''}
          <button type="button" class="btn btn-primary" id="btn-submit-sig">ยืนยันลายเซ็นและส่งต่อ</button>
        </div>
      </div>
      <script>
        (function() {
          const canvas = document.getElementById('sig-canvas');
          const ctx = canvas.getContext('2d');
          const msg = document.getElementById('sign-msg');
          let drawing = false, hasInk = false;

          function resize() {
            const rect = canvas.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            canvas.width = Math.max(300, Math.floor(rect.width * dpr));
            canvas.height = Math.floor(170 * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.lineWidth = 2.4;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.strokeStyle = '#0F172A';
          }
          resize();

          function pos(e) {
            const r = canvas.getBoundingClientRect();
            const pt = e.touches ? e.touches[0] : e;
            return { x: pt.clientX - r.left, y: pt.clientY - r.top };
          }
          function start(e) { drawing = true; hasInk = true; const p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); e.preventDefault(); }
          function move(e) { if (!drawing) return; const p = pos(e); ctx.lineTo(p.x, p.y); ctx.stroke(); e.preventDefault(); }
          function end() { drawing = false; }

          canvas.addEventListener('pointerdown', start);
          canvas.addEventListener('pointermove', move);
          window.addEventListener('pointerup', end);

          document.getElementById('btn-clear-sig').addEventListener('click', () => {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            hasInk = false;
          });

          const fileSigDoc = document.getElementById('file-swap-sig-doc');
          if (fileSigDoc) {
            fileSigDoc.addEventListener('change', (ev) => {
              const file = ev.target.files && ev.target.files[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => {
                const img = new Image();
                img.onload = () => {
                  const cssW = canvas.getBoundingClientRect().width || 480;
                  const cssH = 170;
                  const pad = 10;
                  const scale = Math.min((cssW - pad * 2) / img.width, (cssH - pad * 2) / img.height);
                  const drawW = Math.max(1, img.width * scale);
                  const drawH = Math.max(1, img.height * scale);
                  const off = document.createElement('canvas');
                  off.width = Math.max(1, Math.round(drawW * 2));
                  off.height = Math.max(1, Math.round(drawH * 2));
                  const octx = off.getContext('2d');
                  octx.drawImage(img, 0, 0, off.width, off.height);
                  try {
                    const imgData = octx.getImageData(0, 0, off.width, off.height);
                    const d = imgData.data;
                    for (let i = 0; i < d.length; i += 4) {
                      if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) d[i + 3] = 0;
                    }
                    octx.putImageData(imgData, 0, 0);
                  } catch (e) {}
                  ctx.clearRect(0, 0, canvas.width, canvas.height);
                  ctx.drawImage(off, (cssW - drawW) / 2, (cssH - drawH) / 2, drawW, drawH);
                  hasInk = true;
                };
                img.src = reader.result;
              };
              reader.readAsDataURL(file);
              ev.target.value = '';
            });
          }

          async function submitSign(decline) {
            if (!decline && !hasInk) {
              msg.className = 'msg-box err';
              msg.textContent = 'กรุณาเซ็นชื่อในกรอบก่อนกดยืนยัน';
              return;
            }
            const btn = document.getElementById('btn-submit-sig');
            btn.disabled = true;
            try {
              const res = await fetch('/api/swap-requests/sign', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  requestId: ${JSON.stringify(reqRow.id)},
                  role: ${JSON.stringify(role)},
                  token: ${JSON.stringify(token)},
                  decline: Boolean(decline),
                  signatureDataUrl: decline ? '' : canvas.toDataURL('image/png')
                })
              }).then(r => r.json());
              if (res.ok) {
                msg.className = 'msg-box ok';
                msg.textContent = decline ? 'ปฏิเสธคำขอเรียบร้อยแล้ว' : 'บันทึกลายเซ็นและส่งต่อเรียบร้อยแล้ว! กำลังรีเฟรชเอกสาร...';
                setTimeout(() => location.reload(), 900);
              } else {
                msg.className = 'msg-box err';
                msg.textContent = res.message || res.error || 'ไม่สามารถบันทึกได้';
                btn.disabled = false;
              }
            } catch (e) {
              msg.className = 'msg-box err';
              msg.textContent = 'เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์';
              btn.disabled = false;
            }
          }

          document.getElementById('btn-submit-sig').addEventListener('click', () => submitSign(false));
          const decBtn = document.getElementById('btn-decline-sig');
          if (decBtn) decBtn.addEventListener('click', () => submitSign(true));
        })();
      </script>
    ` : ''}
  </div>
</body>
</html>`;
}
