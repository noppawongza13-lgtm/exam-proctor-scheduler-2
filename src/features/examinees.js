import { icon } from '../ui/icons.js';
/**
 * ระบบจัดการข้อมูลผู้เข้าสอบ (Examinee Management System)
 * ศูนย์สอบคอมพิวเตอร์ (CBT) อาคาร 17 มหาวิทยาลัยราชภัฏบุรีรัมย์
 * รองรับ:
 * - เพิ่ม/แก้ไข/ลบ/ลบจำนวนมาก ข้อมูลผู้เข้าสอบ
 * - นำเข้าและส่งออก CSV รองรับทั้ง UTF-8 with BOM และ Windows-874 / TIS-620
 * - หน้าต่างตรวจทานก่อนนำเข้า (Import Preview) พร้อมระบบตรวจจับความขัดแย้ง (Conflict Resolution)
 * - ใบเซ็นชื่อเข้าสอบมาตรฐาน มรภ.บุรีรัมย์ พิมพ์ A4 แยกห้องและรอบอัตโนมัติ
 * - เครื่องมือสร้างข้อมูลจำลอง (Mock Generator) และปุ่มล้างเฉพาะข้อมูลจำลอง
 * - มาตรการความปลอดภัยข้อมูลส่วนบุคคล (PDPA Masking)
 */

import { formatThaiDate, formatThaiTimeRange } from '../utils/thai-date.js';
import { REAL_EXAM_ROOM_CONFIGS } from '../data/seed.js';
import { triggerCSVDownload } from '../data/csv-io.js';
import { BRU_LOGO_DATA_URI } from '../data/branding.js';

// --- ค่าคงที่โครงการสอบและมาตรฐานรหัสสอบ (ก.พ. vs คุรุสภา แยกอิสระ) ---
export const EXAM_PROJECTS = {
  OCSC_69: {
    id: 'OCSC_69',
    shortName: 'ก.พ. 69',
    name: 'โครงการสอบ ก.พ. 69 (ภาค ก.)',
    agency: 'สำนักงาน ก.พ.',
    centerCode: '10',
    subjectCode: 'OCSC-CBT',
    subjectName: 'การสอบวัดความรู้ความสามารถทั่วไป (ก.พ. ภาค ก CBT)',
    ruleNote: 'สอบรวม 3 ชม. (นั่งคละระดับวุฒิในห้องเดียวกันได้ ไม่แยกสาขาวิชา • แยกรอบ/ห้องสอบจากคุรุสภา)',
    idHint: 'เช่น 102000102 = [10 ศูนย์สอบ (เช่น 10/13/14)][2 ระดับวุฒิ (1=ปวช./ปวท./ปวส., 2=ป.ตรี, 3=ป.โท, 4=ป.เอก)][000102 ลำดับ 6 หลัก]'
  },
  KSP_69: {
    id: 'KSP_69',
    shortName: 'คุรุสภา 69',
    name: 'โครงการสอบคุรุสภา 69 (วิชาชีพครู)',
    agency: 'สำนักงานเลขาธิการคุรุสภา',
    centerCode: '20',
    subjectCode: 'KSP-CBT',
    subjectName: 'การทดสอบและประเมินสมรรถนะทางวิชาชีพครู (คุรุสภา CBT)',
    ruleNote: 'แบ่งสอบเป็นรายวิชา/กลุ่มวิชาชีพครู (คนละวันและคนละสนาม/รอบสอบกับ ก.พ.)',
    idHint: 'เช่น 201000001 = [20 ศูนย์สอบ][1 กลุ่มวิชา][000001 ลำดับ 6 หลัก]'
  }
};

export const OCSC_LEVEL_OPTIONS = [
  { code: '1', label: 'สอบ ก.พ. (ระดับ ปวช./ปวท./ปวส.)' },
  { code: '2', label: 'สอบ ก.พ. (ระดับปริญญาตรี)' },
  { code: '3', label: 'สอบ ก.พ. (ระดับปริญญาโท)' },
  { code: '4', label: 'สอบ ก.พ. (ระดับปริญญาเอก)' }
];

export const KSP_SUBJECT_GROUPS = [
  'กลุ่มวิชาคอมพิวเตอร์ศึกษา',
  'กลุ่มวิชาภาษาไทย',
  'กลุ่มวิชาคณิตศาสตร์',
  'กลุ่มวิชาภาษาอังกฤษ',
  'กลุ่มวิชาการศึกษาปฐมวัย',
  'กลุ่มวิชาวิทยาศาสตร์ทั่วไป'
];

export function repairCorruptedThaiText(value) {
  if (!value) return '';
  let text = String(value).trim();

  // ซ่อมคำลงท้าย "ณ...ณ์" หรือ "ณ์์" ที่เกิดจากการแปลงซ้ำ (เช่น กิตติศักดิณณณณ์ -> กิตติศักดิ์)
  const karanNameFixes = [
    [/^กิตติศักดิณ+์*$/, 'กิตติศักดิ์'],
    [/^อดิศักดิณ+์*$/, 'อดิศักดิ์'],
    [/^กัญญารัตนณ+์*$/, 'กัญญารัตน์'],
    [/^ภูมินทรณ+์*$/, 'ภูมินทร์'],
    [/^ชนิกานตณ+์*$/, 'ชนิกานต์'],
    [/^อธิวัฒนณ+์*$/, 'อธิวัฒน์'],
    [/^ศุภกิตติณ+์*$/, 'ศุภกิตติ์'],
    [/^รัตนาภรณ+์+$/, 'รัตนาภรณ์'],
    [/^รัตนโกสินทรณ+์*$/, 'รัตนโกสินทร์'],
    [/^ปัญญาวงศณ+์*$/, 'ปัญญาวงศ์'],
    [/^สมบูรณ+์+$/, 'สมบูรณ์'],
    [/^กาญจนรักษณ+์*$/, 'กาญจนรักษ์'],
    [/^วัฒนานนทณ+์*$/, 'วัฒนานนท์'],
    [/^ศิริพัฒนณ+์*$/, 'ศิริพัฒน์'],
    [/^เกียรติสกุลณ+์*$/, 'เกียรติสกุล']
  ];
  for (const [rx, fixed] of karanNameFixes) {
    if (rx.test(text)) {
      text = fixed;
      break;
    }
  }
  if (/ณ{2,}์+$/.test(text)) {
    text = text.replace(/ณ{2,}์+$/, '์');
  }
  text = text.replace(/์{2,}$/g, '์');

  if (!text.includes('\uFFFD')) return text;

  const exactPairs = [
    [/^นางสา\uFFFD+$/g, 'นางสาว'],
    [/นางสา\uFFFD+/g, 'นางสาว'],
    [/กัญญ\uFFFD+รัตน์/g, 'กัญญารัตน์'],
    [/รัตนาภ\uFFFD+ร์/g, 'รัตนาภรณ์'],
    [/รัตนาภร\uFFFD+/g, 'รัตนาภรณ์'],
    [/ภาคภ\uFFFD+มิ/g, 'ภาคภูมิ'],
    [/ศุ\uFFFD+ิสรา/g, 'ศุภิสรา']
  ];
  for (const [pattern, replacement] of exactPairs) {
    text = text.replace(pattern, replacement);
  }
  if (!text.includes('\uFFFD')) return text;

  if (/คุรุสภา/.test(text) || /^สอ.*คุรุสภา/.test(text)) {
    return 'สอบคุรุสภา (วิชาชีพครู)';
  }
  if (/ก\.พ\./.test(text)) {
    if (/เอก/.test(text)) return 'สอบ ก.พ. (ระดับปริญญาเอก)';
    if (/โท/.test(text)) return 'สอบ ก.พ. (ระดับปริญญาโท)';
    if (/ปวช|ปวท|ปวส|อนุปริญญา/.test(text)) return 'สอบ ก.พ. (ระดับ ปวช./ปวท./ปวส.)';
    return 'สอบ ก.พ. (ระดับปริญญาตรี)';
  }
  if (/วิทยา.*ทั่วไป/.test(text)) return 'กลุ่มวิชาวิทยาศาสตร์ทั่วไป';
  if (/คอมพิวเตอร์ศึกษา/.test(text)) return 'กลุ่มวิชาคอมพิวเตอร์ศึกษา';
  if (/ภาษาไทย/.test(text)) return 'กลุ่มวิชาภาษาไทย';
  if (/คณิตศาสตร์/.test(text)) return 'กลุ่มวิชาคณิตศาสตร์';
  if (/ภาษาอังกฤษ/.test(text)) return 'กลุ่มวิชาภาษาอังกฤษ';
  if (/ปฐมวัย/.test(text)) return 'กลุ่มวิชาการศึกษาปฐมวัย';

  // Match against known mock Thai first/last names by replacing \uFFFD+ with wildcard
  const knownNames = [
    'กิตติศักดิ์', 'ชุติมา', 'ธีรภัทร', 'พรพิมล', 'ณัฐวุฒิ', 'ศุภิสรา', 'วรัญญู', 'พิชญา', 'ธนพล', 'ปิยะดา',
    'อัครเดช', 'กัญญารัตน์', 'ศตวรรษ', 'อรทัย', 'ภูมินทร์', 'ชนิกานต์', 'พงศกร', 'กมลวรรณ', 'ชวลิต', 'รัตนาภรณ์',
    'ปวเรศ', 'จิรภิญญา', 'ชลธวัช', 'สุดารัตน์', 'ธนทัต', 'วาสนา', 'ภาคภูมิ', 'เพ็ญนภา', 'กฤษฎา', 'สุชาดา',
    'ปัญญาวุฒิ', 'มัทนี', 'จักรพันธ์', 'อังคณา', 'อดิศักดิ์', 'ชลธิชา', 'ธีระพงษ์', 'สุภาพร', 'อธิวัฒน์', 'ชญานิศ',
    'เจริญผล', 'สายชล', 'รัตนโกสินทร์', 'ทองดี', 'วงศ์สุวรรณ', 'จันทร์กระจ่าง', 'ศรีสวัสดิ์', 'บุญชู', 'มีชัย', 'คงเกษม',
    'อินทร์ศรี', 'สว่างวงศ์', 'แซ่ลิ้ม', 'ปัญญาวงศ์', 'สุขเกษม', 'มั่นคง', 'รัตนประเสริฐ', 'ดวงใจ', 'ทองใบ', 'ประเสริฐสุข',
    'สมบูรณ์', 'วัฒนานนท์', 'กาญจนรักษ์', 'ทวีโชค', 'ชัยมงคล', 'ศิริพัฒน์', 'วงค์ไทย', 'พิทักษ์ธรรม', 'เพชรรัตน์', 'เกียรติสกุล'
  ];
  const regexStr = '^' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\uFFFD+/g, '.+') + '$';
  try {
    const rx = new RegExp(regexStr);
    const matched = knownNames.find(n => rx.test(n));
    if (matched) return matched;
  } catch (e) {}

  return text.replace(/\uFFFD+/g, '').trim();
}

export function inferExamProject(examinee) {
  if (!examinee) return 'OCSC_69';
  if (examinee.examProject === 'KSP_69' || examinee.examProject === 'OCSC_69') {
    return examinee.examProject;
  }
  const fac = repairCorruptedThaiText(examinee.faculty || '');
  const maj = repairCorruptedThaiText(examinee.major || '');
  const subCode = String(examinee.subjectCode || '').toUpperCase();
  const idStr = String(examinee.id || '');
  if (subCode.includes('KSP') || fac.includes('คุรุสภา') || fac.includes('ครุศาสตร์') || idStr.startsWith('02-') || /^20\d{7}$/.test(idStr) || (!fac.includes('ก.พ.') && maj.includes('กลุ่มวิชา'))) {
    return 'KSP_69';
  }
  return 'OCSC_69';
}

export function getOCSCLevelCode(faculty = '') {
  const f = repairCorruptedThaiText(faculty);
  if (f.includes('เอก')) return '4';
  if (f.includes('โท')) return '3';
  if (f.includes('ปวช') || f.includes('ปวท') || f.includes('ปวส') || f.includes('อนุปริญญา')) return '1';
  return '2';
}

export function getSessionProject(session) {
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

export function formatExamineeExamId(projectId = 'OCSC_69', levelOrGroupCode = '2', seqNum = 1, centerCodeOverride = null) {
  const proj = EXAM_PROJECTS[projectId] || EXAM_PROJECTS.OCSC_69;
  const center = String(centerCodeOverride || proj.centerCode).padStart(2, '0');
  const codePart = String(levelOrGroupCode || (projectId === 'KSP_69' ? '1' : '2')).slice(0, 1);
  return `${center}${codePart}${String(Math.max(1, Number(seqNum) || 1)).padStart(6, '0')}`;
}

// --- ฟังก์ชันช่วยเหลือเกี่ยวกับ PDPA และการจัดรูปแบบ ---
export function maskCitizenId(id, masked = true) {
  if (!id) return '-';
  const clean = String(id).replace(/[\s-]/g, '');
  if (!masked) {
    if (clean.length === 13) {
      return `${clean[0]}-${clean.slice(1, 5)}-${clean.slice(5, 10)}-${clean.slice(10, 12)}-${clean[12]}`;
    }
    return id;
  }
  // PDPA Format: 1-xxxx-xxxxx-45-6
  if (clean.length === 13) {
    return `${clean[0]}-xxxx-xxxxx-${clean.slice(10, 12)}-${clean[12]}`;
  }
  return 'x-xxxx-xxxxx-xx-x';
}

export function getStandardizedExamTrack(examinee) {
  if (!examinee) return { examProject: 'OCSC_69', track: '-', major: '', subLabel: '' };
  const examProject = inferExamProject(examinee);
  let track = repairCorruptedThaiText(examinee.faculty || '');
  let major = repairCorruptedThaiText(examinee.major || '');

  if (examProject === 'KSP_69') {
    track = 'สอบคุรุสภา (วิชาชีพครู)';
    if (!major || major.includes('สาขาวิชา')) {
      if (major.includes('คอม')) major = 'กลุ่มวิชาคอมพิวเตอร์ศึกษา';
      else if (major.includes('คณิต')) major = 'กลุ่มวิชาคณิตศาสตร์';
      else if (major.includes('ภาษาไทย')) major = 'กลุ่มวิชาภาษาไทย';
      else if (major.includes('ภาษาอังกฤษ')) major = 'กลุ่มวิชาภาษาอังกฤษ';
      else if (major.includes('ปฐมวัย')) major = 'กลุ่มวิชาการศึกษาปฐมวัย';
      else major = 'กลุ่มวิชาชีพครู';
    }
    examinee.examProject = 'KSP_69';
    examinee.faculty = track;
    examinee.major = major;
    return { examProject: 'KSP_69', track, major, subLabel: major };
  }

  // โครงการสอบ ก.พ. (ภาค ก.): แสดงเฉพาะระดับวุฒิ ไม่แสดงสาขาวิชา
  if (!track || !track.includes('ก.พ.')) {
    track = 'สอบ ก.พ. (ระดับปริญญาตรี)';
  } else if (track.includes('เอก')) {
    track = 'สอบ ก.พ. (ระดับปริญญาเอก)';
  } else if (track.includes('โท')) {
    track = 'สอบ ก.พ. (ระดับปริญญาโท)';
  } else if (track.includes('ปวช') || track.includes('ปวท') || track.includes('ปวส') || track.includes('อนุปริญญา')) {
    track = 'สอบ ก.พ. (ระดับ ปวช./ปวท./ปวส.)';
  } else {
    track = 'สอบ ก.พ. (ระดับปริญญาตรี)';
  }
  examinee.examProject = 'OCSC_69';
  examinee.faculty = track;
  examinee.major = '';
  return {
    examProject: 'OCSC_69',
    track,
    major: '',
    subLabel: 'ก.พ. ภาค ก. • สอบรวม 3 ชม.'
  };
}

// --- การจัดการไฟล์ CSV พร้อมตัวถอดรหัส UTF-8 และ Windows-874 ---
export function parseCSVWithEncoding(arrayBuffer) {
  let text = '';
  try {
    const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
    text = utf8Decoder.decode(arrayBuffer);
  } catch (e) {
    // กรณีที่พบ non-UTF8 เช่น รหัสภาษาไทย ANSI/Windows-874 จาก Excel ไทย
    try {
      const thaiDecoder = new TextDecoder('windows-874');
      text = thaiDecoder.decode(arrayBuffer);
    } catch (e2) {
      const fallbackDecoder = new TextDecoder('utf-8');
      text = fallbackDecoder.decode(arrayBuffer);
    }
  }
  // ลบ BOM ถ้ามี
  if (text.charCodeAt(0) === 0xFEFF) {
    text = text.slice(1);
  }
  return parseCSVString(text);
}

export function parseCSVString(csvText) {
  const lines = csvText.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length === 0) return [];

  const parseRow = (line) => {
    const row = [];
    let insideQuote = false;
    let currentCell = '';
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (insideQuote && line[i + 1] === '"') {
          currentCell += '"';
          i++;
        } else {
          insideQuote = !insideQuote;
        }
      } else if (char === ',' && !insideQuote) {
        row.push(currentCell.trim());
        currentCell = '';
      } else {
        currentCell += char;
      }
    }
    row.push(currentCell.trim());
    return row;
  };

  const rawHeaders = parseRow(lines[0]);
  const headers = rawHeaders.map(h => h.trim().toLowerCase());

  // แมปหัวตารางภาษาไทยและภาษาอังกฤษ
  const columnMap = {
    'โครงการสอบ': 'examProject',
    'examproject': 'examProject',
    'รหัสประจำตัวสอบ': 'id',
    'รหัสนักศึกษา': 'id',
    'id': 'id',
    'เลขบัตรประชาชน': 'citizenId',
    'citizenid': 'citizenId',
    'คำนำหน้า': 'title',
    'title': 'title',
    'ชื่อ': 'firstName',
    'firstname': 'firstName',
    'นามสกุล': 'lastName',
    'lastname': 'lastName',
    'ประเภทการสอบ / ระดับวุฒิ': 'faculty',
    'ระดับวุฒิ': 'faculty',
    'คณะ': 'faculty',
    'faculty': 'faculty',
    'กลุ่มวิชา': 'major',
    'สาขาวิชา': 'major',
    'major': 'major',
    'รหัสรอบสอบ': 'sessionId',
    'sessionid': 'sessionId',
    'รหัสห้องสอบ': 'roomCode',
    'roomcode': 'roomCode',
    'เลขที่นั่ง': 'seatNumber',
    'seatnumber': 'seatNumber',
    'สถานะ': 'status',
    'status': 'status',
    'ความต้องการพิเศษ': 'specialNeeds',
    'specialneeds': 'specialNeeds'
  };

  const mappedKeys = headers.map(h => columnMap[h] || h);

  const results = [];
  for (let i = 1; i < lines.length; i++) {
    const rowData = parseRow(lines[i]);
    if (rowData.length === 0 || (rowData.length === 1 && !rowData[0])) continue;
    const obj = {};
    mappedKeys.forEach((key, idx) => {
      obj[key] = rowData[idx] !== undefined ? rowData[idx] : '';
    });
    results.push(obj);
  }
  return results;
}

export function generateExamineeCSVTemplate() {
  const headers = [
    'โครงการสอบ',
    'รหัสประจำตัวสอบ',
    'เลขบัตรประชาชน',
    'คำนำหน้า',
    'ชื่อ',
    'นามสกุล',
    'ประเภทการสอบ / ระดับวุฒิ',
    'กลุ่มวิชา',
    'รหัสรอบสอบ',
    'รหัสห้องสอบ',
    'เลขที่นั่ง',
    'สถานะ',
    'ความต้องการพิเศษ'
  ];

  const sampleRows = [
    ['OCSC_69', 'TEST-EX-001', '1-3199-00901-01-1', 'นาย', 'กิตติศักดิ์', 'เจริญผล', 'สอบ ก.พ. (ระดับปริญญาตรี)', '', 'S01', '17108', '1', 'confirmed', ''],
    ['OCSC_69', 'TEST-EX-002', '1-3199-00901-02-2', 'นางสาว', 'ชุติมา', 'สายชล', 'สอบ ก.พ. (ระดับปริญญาโท)', '', 'S01', '17108', '2', 'confirmed', ''],
    ['OCSC_69', 'TEST-EX-003', '1-3199-00901-03-3', 'นาย', 'ธีรภัทร', 'รัตนโกสินทร์', 'สอบ ก.พ. (ระดับ ปวช./ปวท./ปวส.)', '', 'S01', '17108', '3', 'special_needs', 'ต้องการจอภาพขนาดใหญ่'],
    ['KSP_69', 'TEST-EX-004', '1-3199-00901-04-4', 'นางสาว', 'ณัฐิดา', 'วงศ์สุวรรณ', 'สอบคุรุสภา (วิชาชีพครู)', 'กลุ่มวิชาภาษาไทย', 'S05', '17201', '1', 'confirmed', ''],
    ['KSP_69', 'TEST-EX-005', '1-3199-00901-05-5', 'นาย', 'ภาณุวัฒน์', 'ศรีสุวรรณ', 'สอบคุรุสภา (วิชาชีพครู)', 'กลุ่มวิชาคณิตศาสตร์', 'S05', '17201', '2', 'confirmed', ''],
    ['KSP_69', 'TEST-EX-006', '1-3199-00901-06-6', 'นางสาว', 'วราภรณ์', 'ใจดี', 'สอบคุรุสภา (กลุ่มวิชาเฉพาะ)', 'กลุ่มวิชาคอมพิวเตอร์', 'S06', '17202', '1', 'confirmed', '']
  ];

  const csvRows = [headers.join(',')];
  sampleRows.forEach(row => {
    csvRows.push(row.map(val => `"${String(val).replace(/"/g, '""')}"`).join(','));
  });

  return '\uFEFF' + csvRows.join('\r\n');
}

export function exportExamineesToCSV(examinees = []) {
  const headers = [
    'โครงการสอบ',
    'รหัสประจำตัวสอบ',
    'เลขบัตรประชาชน',
    'คำนำหน้า',
    'ชื่อ',
    'นามสกุล',
    'ประเภทการสอบ / ระดับวุฒิ',
    'กลุ่มวิชา',
    'รหัสรอบสอบ',
    'รหัสห้องสอบ',
    'เลขที่นั่ง',
    'สถานะ',
    'ความต้องการพิเศษ'
  ];

  const csvRows = [headers.join(',')];
  examinees.forEach(e => {
    const std = getStandardizedExamTrack({ ...e });
    const row = [
      std.examProject,
      e.id || '',
      e.citizenId || '',
      e.title || '',
      e.firstName || '',
      e.lastName || '',
      std.track || '',
      std.major || '',
      e.sessionId || '',
      e.roomCode || '',
      e.seatNumber !== null && e.seatNumber !== undefined ? e.seatNumber : '',
      e.status || 'confirmed',
      e.specialNeeds || ''
    ];
    csvRows.push(row.map(val => `"${String(val).replace(/"/g, '""')}"`).join(','));
  });

  return '\uFEFF' + csvRows.join('\r\n');
}

// --- ระบบพิมพ์ใบเซ็นชื่อเข้าสอบ (A4 Portrait Print Sheet) ---
/**
 * สร้างโครงสร้างเอกสาร "ใบลงนามเข้าสอบ / ใบลงทะเบียนรับบัตรที่นั่งสอบ" แบบฟอร์มทางการ มหาวิทยาลัยราชภัฏบุรีรัมย์
 */
function renderBruOfficialAttendanceSheetHtml({
  sheetType = 'room', // 'room' | 'reg'
  activeProjObj,
  targetSession,
  rm,
  deskNo = 1,
  roomExaminees = [],
  proctorsInRoom = [],
  dateStr = '',
  timeStr = '',
  formatCitizen = null,
  getCitizenAttrs = null
}) {
  const isReg = sheetType === 'reg';
  const rmCode = rm.roomCode || rm.code || rm.id || '-';
  const totalEligible = roomExaminees.length;
  const sigCount = Math.min(3, Math.max(2, proctorsInRoom.length > 0 ? proctorsInRoom.length : (Number(rm.capacity || 40) >= 70 ? 3 : 2)));
  const proctorsLine = proctorsInRoom.length > 0
    ? proctorsInRoom.map(p => p.fullName).join(', ')
    : '........................................................................................';
  const logoHtml = BRU_LOGO_DATA_URI
    ? `<img src="${BRU_LOGO_DATA_URI}" alt="ตรามหาวิทยาลัยราชภัฏบุรีรัมย์" class="bru-signin-logo" style="width: 46px; height: 46px; object-fit: contain; flex-shrink: 0;" />`
    : '';

  const badgeHtml = isReg
    ? `<span style="display: inline-block; padding: 2px 10px; border: 1.5px solid #B45309; background: #FEF3C7; color: #92400E; font-size: 11.5px; font-weight: 800; border-radius: 4px; margin-bottom: 3px;">จุดลงทะเบียนหน้าอาคาร • โต๊ะที่ ${deskNo}</span>`
    : `<span style="display: inline-block; padding: 2px 10px; border: 1.5px solid #3B1F54; background: #3B1F54; color: #FFFFFF; font-size: 11.5px; font-weight: 800; border-radius: 4px; margin-bottom: 3px;">ประจำห้องสอบ • ห้อง ${rmCode}</span>`;

  const docTitleText = isReg
    ? `ใบรายชื่อลงทะเบียนรับบัตรที่นั่งสอบ (${activeProjObj?.shortName || 'ก.พ. / คุรุสภา'})`
    : `ใบเซ็นชื่อผู้มีสิทธิเข้ารับการทดสอบ (${activeProjObj?.shortName || 'ก.พ. / คุรุสภา'})`;

  const headerBorderColor = isReg ? '#B45309' : '#111111';
  const thBg = isReg ? '#FDE68A' : '#D9D9D9';

  const tableHeadHtml = isReg ? `
        <tr>
          <th style="width: 6%; background: ${thBg}; color: #000000; font-weight: 700; text-align: center; border: 1px solid #000000; padding: 5px 6px; white-space: nowrap;">ที่</th>
          <th style="width: 15%; background: ${thBg}; color: #000000; font-weight: 700; text-align: center; border: 1px solid #000000; padding: 5px 6px; white-space: nowrap;">เลขประจำตัวสอบ</th>
          <th style="width: 18%; background: ${thBg}; color: #000000; font-weight: 700; text-align: center; border: 1px solid #000000; padding: 5px 6px; white-space: nowrap;">เลขบัตรประชาชน</th>
          <th style="width: 28%; background: ${thBg}; color: #000000; font-weight: 700; text-align: center; border: 1px solid #000000; padding: 5px 6px; white-space: nowrap;">ชื่อ - สกุล</th>
          <th style="width: 11%; background: ${thBg}; color: #000000; font-weight: 700; text-align: center; border: 1px solid #000000; padding: 5px 6px; white-space: nowrap;">ที่นั่งสอบ</th>
          <th style="width: 22%; background: ${thBg}; color: #000000; font-weight: 700; text-align: center; border: 1px solid #000000; padding: 5px 6px; white-space: nowrap;">ลายมือชื่อรับบัตรที่นั่ง</th>
        </tr>` : `
        <tr>
          <th style="width: 6%; background: ${thBg}; color: #000000; font-weight: 700; text-align: center; border: 1px solid #000000; padding: 5px 6px; white-space: nowrap;">ที่</th>
          <th style="width: 17%; background: ${thBg}; color: #000000; font-weight: 700; text-align: center; border: 1px solid #000000; padding: 5px 6px; white-space: nowrap;">เลขประจำตัวสอบ</th>
          <th style="width: 28%; background: ${thBg}; color: #000000; font-weight: 700; text-align: center; border: 1px solid #000000; padding: 5px 6px; white-space: nowrap;">ชื่อ - สกุล</th>
          <th style="width: 17%; background: ${thBg}; color: #000000; font-weight: 700; text-align: center; border: 1px solid #000000; padding: 5px 6px; white-space: nowrap;">ที่นั่ง / สถานะ</th>
          <th style="width: 18%; background: ${thBg}; color: #000000; font-weight: 700; text-align: center; border: 1px solid #000000; padding: 5px 6px; white-space: nowrap;">ลายมือชื่อผู้เข้าสอบ</th>
          <th style="width: 14%; background: ${thBg}; color: #000000; font-weight: 700; text-align: center; border: 1px solid #000000; padding: 5px 6px; white-space: nowrap;">หมายเหตุ</th>
        </tr>`;

  const tableRowsHtml = roomExaminees.length === 0 ? `
          <tr>
            <td colspan="6" style="border: 1px solid #000000; text-align: center; padding: 20px; color: #555555;">
              ${isReg
                ? `ยังไม่มีรายชื่อผู้เข้าสอบในโต๊ะลงทะเบียนที่ ${deskNo} / ห้อง ${rmCode} (รอบ ${targetSession?.id || '-'})`
                : `ยังไม่มีรายชื่อผู้เข้าสอบในห้อง ${rmCode} (รอบ ${targetSession?.id || '-'})`}
            </td>
          </tr>
        ` : roomExaminees.map((ex, idx) => {
          if (isReg) {
            const cidDisplay = formatCitizen ? formatCitizen(ex.citizenId) : maskCitizenId(ex.citizenId, true);
            const cidAttrs = getCitizenAttrs ? getCitizenAttrs(ex.citizenId) : '';
            const seatNum = (ex.seatNumber !== null && ex.seatNumber !== undefined && ex.seatNumber !== '') ? ex.seatNumber : '-';
            return `
            <tr>
              <td style="border: 1px solid #000000; padding: 5px 6px; height: 26px; text-align: center; white-space: nowrap;">${idx + 1}</td>
              <td style="border: 1px solid #000000; padding: 5px 6px; height: 26px; text-align: center; font-family: monospace; white-space: nowrap;">${ex.id || '-'}</td>
              <td style="border: 1px solid #000000; padding: 5px 6px; height: 26px; text-align: center; font-family: monospace; white-space: nowrap;"${cidAttrs}>${cidDisplay}</td>
              <td style="border: 1px solid #000000; padding: 5px 6px; height: 26px; white-space: nowrap;">${ex.title || ''}${ex.firstName || ''} ${ex.lastName || ''}</td>
              <td style="border: 1px solid #000000; padding: 5px 6px; height: 26px; text-align: center; font-weight: 700; white-space: nowrap;">${seatNum}</td>
              <td style="border: 1px solid #000000; padding: 5px 6px; height: 26px;"></td>
            </tr>
            `;
          }
          const seatTxt = (ex.seatNumber !== null && ex.seatNumber !== undefined && ex.seatNumber !== '')
            ? `ที่นั่ง ${ex.seatNumber}`
            : 'รอจัดที่นั่ง';
          const statusTxt = ex.status === 'special_needs' ? 'ดูแลพิเศษ' : (ex.status === 'absent' ? 'ขาดสอบ' : 'ปกติ');
          const rawNote = String(ex.notes || '').trim();
          const cleanNote = (!rawNote || /^ชุดข้อมูลจำลอง/.test(rawNote) || ex.isMock) ? '' : rawNote;
          return `
            <tr>
              <td style="border: 1px solid #000000; padding: 5px 6px; height: 26px; text-align: center; white-space: nowrap;">${idx + 1}</td>
              <td style="border: 1px solid #000000; padding: 5px 6px; height: 26px; text-align: center; font-family: monospace; white-space: nowrap;">${ex.id || '-'}</td>
              <td style="border: 1px solid #000000; padding: 5px 6px; height: 26px; white-space: nowrap;">${ex.title || ''}${ex.firstName || ''} ${ex.lastName || ''}</td>
              <td style="border: 1px solid #000000; padding: 5px 6px; height: 26px; text-align: center; white-space: nowrap;">${seatTxt} • ${statusTxt}</td>
              <td style="border: 1px solid #000000; padding: 5px 6px; height: 26px;"></td>
              <td style="border: 1px solid #000000; padding: 5px 6px; height: 26px; text-align: center; font-size: 11px;">${ex.status === 'absent' ? 'ขาดสอบ' : cleanNote}</td>
            </tr>
          `;
        }).join('');

  return `
    <div class="bru-signin-head" style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding-bottom: 8px; border-bottom: 2px solid ${headerBorderColor}; margin-bottom: 8px; color: #000000; font-family: 'Sarabun', 'TH SarabunPSK', sans-serif;">
      <div class="bru-signin-brand" style="display: flex; align-items: center; gap: 10px;">
        ${logoHtml}
        <div>
          <div class="bru-signin-uni" style="font-size: 14px; font-weight: 700; line-height: 1.3; color: #000000;">มหาวิทยาลัยราชภัฏบุรีรัมย์</div>
          <div class="bru-signin-sys" style="font-size: 12px; color: #111111; line-height: 1.3;">ระบบบริหารจัดการศูนย์สอบ ETMS</div>
        </div>
      </div>
      <div class="bru-signin-title-right" style="text-align: right;">
        ${badgeHtml}
        <div class="bru-signin-docname" style="font-size: 14.5px; font-weight: 700; color: #000000; line-height: 1.3;">${docTitleText}</div>
        <div class="bru-signin-center" style="font-size: 11.5px; color: #111111; line-height: 1.35;">ศูนย์สอบคอมพิวเตอร์ อาคารนวัตปัญญา (อาคาร 17) มหาวิทยาลัยราชภัฏบุรีรัมย์</div>
      </div>
    </div>

    <div class="bru-signin-meta" style="display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; font-size: 12px; line-height: 1.6; margin-bottom: 8px; color: #000000; font-family: 'Sarabun', 'TH SarabunPSK', sans-serif;">
      <div class="bru-signin-meta-left" style="flex: 1;">
        <div><strong>โครงการสอบ :</strong> ${activeProjObj?.name || 'โครงการจัดสอบ CBT'} (${activeProjObj?.agency || 'ศูนย์สอบ มรภ.บุรีรัมย์'})</div>
        <div><strong>รอบการสอบ :</strong> ${targetSession?.name || targetSession?.id || '-'}</div>
        <div><strong>วันที่สอบ :</strong> ${dateStr} &nbsp;เวลา ${timeStr}</div>
        <div><strong>${isReg ? 'กรรมการ/ผู้รับผิดชอบห้อง :' : 'กรรมการกำกับการสอบ :'}</strong> ${proctorsLine}</div>
      </div>
      <div class="bru-signin-meta-right" style="text-align: right; white-space: nowrap;">
        <div><strong>รหัสรอบ</strong> &nbsp;${targetSession?.id || '-'}</div>
        <div><strong>${isReg ? 'จุดลงทะเบียน' : 'ประเภท'}</strong> &nbsp;${isReg ? `โต๊ะที่ ${deskNo} (หน้าอาคาร 17)` : 'สอบอิเล็กทรอนิกส์ (CBT)'}</div>
        <div><strong>อาคาร 17 ห้องสอบ</strong> &nbsp;${rmCode}</div>
        <div><strong>จำนวน</strong> &nbsp;${totalEligible} &nbsp;คน</div>
      </div>
    </div>

    <table class="bru-signin-table" style="width: 100%; border-collapse: collapse; font-size: 12px; color: #000000; font-family: 'Sarabun', 'TH SarabunPSK', sans-serif;">
      <thead>
        ${tableHeadHtml}
      </thead>
      <tbody>
        ${tableRowsHtml}
      </tbody>
    </table>

    <div class="bru-signin-footer" style="display: grid; grid-template-columns: 1.15fr 1fr; gap: 12px; margin-top: 10px; align-items: stretch; break-inside: avoid; page-break-inside: avoid; font-family: 'Sarabun', 'TH SarabunPSK', sans-serif; color: #000000;">
      <div class="bru-signin-summary" style="display: flex; flex-direction: column; justify-content: space-between; gap: 5px; font-size: 12px; line-height: 1.6; padding: 4px 2px;">
        <div class="bru-signin-sum-row" style="display: flex; align-items: baseline; gap: 6px;">
          <span>${isReg ? 'จำนวนผู้มีสิทธิ์รับบัตรตามใบรายชื่อ' : 'จำนวนผู้เข้าสอบตามใบรายชื่อ'}</span>
          <span class="bru-signin-dots" style="flex: 1; border-bottom: 1px dotted #111111; text-align: center; font-weight: 700; min-height: 16px;">${totalEligible}</span>
          <span>คน</span>
        </div>
        ${isReg ? `
        <div class="bru-signin-sum-row" style="display: flex; align-items: baseline; gap: 6px;">
          <span>มารับบัตรที่นั่งสอบแล้ว</span>
          <span class="bru-signin-dots" style="flex: 1; border-bottom: 1px dotted #111111; text-align: center; min-height: 16px;">&nbsp;</span>
          <span>คน</span>
        </div>
        <div class="bru-signin-sum-row" style="display: flex; align-items: baseline; gap: 6px;">
          <span>ยังไม่มารับบัตร / ขาดลงทะเบียน</span>
          <span class="bru-signin-dots" style="flex: 1; border-bottom: 1px dotted #111111; text-align: center; min-height: 16px;">&nbsp;</span>
          <span>คน</span>
        </div>
        ` : `
        <div class="bru-signin-sum-row" style="display: flex; align-items: baseline; gap: 6px;">
          <span>จำนวนผู้เข้าสอบเพิ่มเติม/สอบร่วมตามใบรายชื่อ(ถ้ามี)</span>
          <span class="bru-signin-dots" style="flex: 1; border-bottom: 1px dotted #111111; text-align: center; min-height: 16px;">&nbsp;</span>
          <span>คน</span>
        </div>
        <div class="bru-signin-sum-row" style="display: flex; align-items: baseline; gap: 6px;">
          <span>จำนวนผู้เข้าสอบจริง</span>
          <span class="bru-signin-dots" style="flex: 1; border-bottom: 1px dotted #111111; text-align: center; min-height: 16px;">&nbsp;</span>
          <span>คน</span>
        </div>
        <div class="bru-signin-sum-row" style="display: flex; align-items: baseline; gap: 6px;">
          <span>จำนวนผู้ขาดสอบ</span>
          <span class="bru-signin-dots" style="flex: 1; border-bottom: 1px dotted #111111; text-align: center; min-height: 16px;">&nbsp;</span>
          <span>คน</span>
        </div>
        `}
        <div class="bru-signin-sum-row" style="display: flex; align-items: baseline; gap: 6px;">
          <span>ได้แก่ลำดับที่</span>
          <span class="bru-signin-dots" style="flex: 1; border-bottom: 1px dotted #111111; text-align: center; min-height: 16px;">&nbsp;</span>
        </div>
        <div class="bru-signin-sum-row" style="display: flex; align-items: baseline; gap: 6px;">
          <span class="bru-signin-dots" style="flex: 1; border-bottom: 1px dotted #111111; min-height: 16px;">&nbsp;</span>
        </div>
      </div>

      <div class="bru-signin-sigbox" style="border: 1px solid #000000; padding: 8px 12px 10px; display: flex; flex-direction: column; gap: 8px;">
        <div class="bru-signin-sigbox-title" style="text-align: center; font-size: 12px; font-weight: 700; margin-bottom: 2px;">${isReg ? 'ลงชื่อเจ้าหน้าที่ประจำโต๊ะลงทะเบียน' : 'ลงชื่อกรรมการกำกับการสอบ'}</div>
        ${Array.from({ length: sigCount }).map((_, idx) => {
          const pr = proctorsInRoom[idx];
          const nameTxt = pr ? pr.fullName : '..................................................';
          return `
            <div class="bru-signin-sig-item" style="font-size: 11.5px; line-height: 1.5;">
              <div class="bru-signin-sig-line" style="display: flex; align-items: baseline; gap: 6px; margin-top: 8px;">
                <span>${idx + 1}.</span>
                <span class="bru-signin-dots" style="flex: 1; border-bottom: 1px dotted #111111; min-height: 16px;">&nbsp;</span>
              </div>
              <div class="bru-signin-sig-name" style="text-align: center; padding-left: 14px; margin-top: 2px;">( &nbsp;${nameTxt}&nbsp; )</div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

export function openPrintableExamineeAttendanceSheet({ appState, session, room = null, examinees = [], masked = false, examProject = null }) {
  const targetSession = session || (appState.sessions && appState.sessions[0]) || { id: 'S01', name: 'รอบการสอบ', date: '2026-03-27' };
  const sessionExaminees = examinees.length > 0
    ? examinees
    : (appState.examinees || []).filter(e => {
        if (String(e.sessionId).toLowerCase() !== String(targetSession.id).toLowerCase()) return false;
        if (examProject && inferExamProject(e) !== examProject) return false;
        return true;
      });
  const activeProjObj = examProject
    ? (EXAM_PROJECTS[examProject] || EXAM_PROJECTS.OCSC_69)
    : (sessionExaminees[0] ? (EXAM_PROJECTS[inferExamProject(sessionExaminees[0])] || EXAM_PROJECTS.OCSC_69) : EXAM_PROJECTS.OCSC_69);

  // หาห้องสอบทั้งหมดที่มีผู้เข้าสอบ
  const roomsInSheet = room ? [room] : appState.rooms.filter(r => {
    const code = r.roomCode || r.code;
    return sessionExaminees.some(e => e.roomCode === code || e.roomId === r.id);
  });

  if (roomsInSheet.length === 0) {
    alert('ไม่พบข้อมูลผู้เข้าสอบในรอบ/เงื่อนไขที่เลือกสำหรับการพิมพ์');
    return;
  }

  // สร้าง DOM Container สำหรับการพิมพ์
  let container = document.getElementById('examinee-print-sheet-wrapper');
  if (!container) {
    container = document.createElement('div');
    container.id = 'examinee-print-sheet-wrapper';
    container.className = 'examinee-print-container';
    document.body.appendChild(container);
  }

  const dateStr = formatThaiDate(targetSession.date);
  const timeStr = formatThaiTimeRange(targetSession.startTime, targetSession.endTime);

  let pagesHtml = '';

  roomsInSheet.forEach((rm) => {
    const rmCode = rm.roomCode || rm.code;
    const roomExaminees = sessionExaminees
      .filter(e => (e.roomCode === rmCode || e.roomId === rm.id))
      .sort((a, b) => (Number(a.seatNumber) || 9999) - (Number(b.seatNumber) || 9999));

    const totalEligible = roomExaminees.length;

    // หาผู้คุมสอบของห้องนี้ในรอบนี้ (เรียงหัวหน้าห้องขึ้นก่อน)
    const alloc = (appState.allocations || []).find(a => a.sessionId === targetSession.id && (a.roomId === rm.id || a.roomCode === rmCode));
    const roomAssigns = (appState.assignments || [])
      .filter(a => {
        if (alloc && a.allocationId === alloc.id) return true;
        return String(a.sessionId || '').toUpperCase() === String(targetSession.id).toUpperCase()
          && (a.roomId === rm.id || a.roomCode === rmCode)
          && a.role !== 'reserve';
      })
      .sort((a, b) => {
        if (a.role === 'chief' && b.role !== 'chief') return -1;
        if (a.role !== 'chief' && b.role === 'chief') return 1;
        return (a.orderIndex || 99) - (b.orderIndex || 99);
      });
    const proctorsInRoom = roomAssigns.map(asg => {
      const p = (appState.proctors || []).find(pr => pr.id === asg.proctorId);
      if (!p) return { fullName: asg.proctorId };
      return { fullName: `${p.academicTitle ? `${p.academicTitle} ` : ''}${p.firstName} ${p.lastName}`.trim() };
    });

    pagesHtml += `
      <div class="examinee-sheet-page">
        ${renderBruOfficialAttendanceSheetHtml({
          activeProjObj,
          targetSession,
          rm,
          roomExaminees,
          proctorsInRoom,
          dateStr,
          timeStr
        })}
      </div>
    `;
  });

  container.innerHTML = pagesHtml;

  // เรียกพิมพ์
  setTimeout(() => {
    window.print();
  }, 100);
}

// --- หน้าต่างตรวจทานก่อนนำเข้าไฟล์ CSV (Import Preview Modal) ---
export function renderCSVPreviewModal(parsedRows, appState, appView) {
  const existingIds = new Set((appState.examinees || []).map(e => String(e.id)));
  const existingSessions = new Set((appState.sessions || []).map(s => String(s.id).toUpperCase()));
  const existingRooms = new Set((appState.rooms || []).map(r => r.roomCode || r.code || r.id));

  // Map each session's current examProject (จากรอบสอบและผู้เข้าสอบ) เพื่อป้องกันนำ ก.พ. กับ คุรุสภา มาปะปนกัน
  const sessionProjectMap = new Map();
  (appState.sessions || []).forEach(s => {
    const sKey = String(s.id || '').toUpperCase();
    if (sKey) sessionProjectMap.set(sKey, getSessionProject(s));
  });
  (appState.examinees || []).forEach(ex => {
    const sKey = String(ex.sessionId || '').toUpperCase();
    if (!sKey) return;
    if (!sessionProjectMap.has(sKey)) {
      sessionProjectMap.set(sKey, inferExamProject(ex));
    }
  });

  let validCount = 0;
  let duplicateCount = 0;
  let warningCount = 0;

  const analyzedRows = parsedRows.map((rawRow, idx) => {
    const r = { ...rawRow };
    const std = getStandardizedExamTrack(r);
    r.examProject = std.examProject;
    r.faculty = std.track;
    r.major = std.major;
    if (r.sessionId) r.sessionId = String(r.sessionId).toUpperCase() === 'S1' ? 'S01' : String(r.sessionId).toUpperCase();

    const errors = [];
    const warnings = [];

    if (!r.id) errors.push('ขาดรหัสประจำตัวสอบ');
    if (!r.firstName) errors.push('ขาดชื่อ');
    if (!r.lastName) errors.push('ขาดนามสกุล');

    const sKey = String(r.sessionId || '').toUpperCase();
    if (sKey) {
      if (sessionProjectMap.has(sKey) && sessionProjectMap.get(sKey) !== r.examProject) {
        const curProj = EXAM_PROJECTS[sessionProjectMap.get(sKey)]?.shortName || sessionProjectMap.get(sKey);
        const rowProj = EXAM_PROJECTS[r.examProject]?.shortName || r.examProject;
        errors.push(`รอบ ${r.sessionId} ใช้กับโครงการ ${curProj} แล้ว ห้ามปนกับ ${rowProj}`);
      } else if (!sessionProjectMap.has(sKey)) {
        sessionProjectMap.set(sKey, r.examProject);
      }
    }

    const isDuplicate = existingIds.has(String(r.id));
    if (isDuplicate) duplicateCount++;

    if (sKey && !existingSessions.has(sKey)) {
      warnings.push(`ไม่พบรหัสรอบ ${r.sessionId}`);
    }
    if (r.roomCode && !existingRooms.has(r.roomCode)) {
      warnings.push(`ไม่พบห้อง ${r.roomCode}`);
    }

    if (errors.length === 0) validCount++;
    if (warnings.length > 0) warningCount++;

    return {
      index: idx + 1,
      data: r,
      isDuplicate,
      errors,
      warnings,
      isValid: errors.length === 0
    };
  });

  const overlay = document.createElement('div');
  overlay.className = 'csv-preview-overlay';
  overlay.id = 'modal-csv-preview';

  overlay.innerHTML = `
    <div class="csv-preview-modal">
      <div class="csv-preview-header">
        <div style="font-weight: 700; font-size: 16px; display: flex; align-items: center; gap: 8px;">
          <span>ตรวจทานข้อมูลก่อนนำเข้า CSV</span>
          <span style="font-size: 13px; font-weight: normal; opacity: 0.9;">(${parsedRows.length} รายการ)</span>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-close-csv-preview" style="color: #fff; border-color: rgba(255,255,255,0.3); background: transparent;" aria-label="ปิด">${icon('close', 14)}</button>
      </div>

      <div class="csv-preview-body">
        <div class="csv-stat-banner">
          <div>พร้อมนำเข้า: <strong>${validCount}</strong> รายการ</div>
          ${duplicateCount > 0 ? `<div>รหัสซ้ำในระบบ: <strong style="color: #d97706;">${duplicateCount}</strong> รายการ</div>` : ''}
          ${warningCount > 0 ? `<div>มีข้อสังเกต: <strong>${warningCount}</strong> รายการ</div>` : ''}
          ${(parsedRows.length - validCount) > 0 ? `<div>ไม่ผ่านเกณฑ์/โครงการซ้อน: <strong style="color: #dc2626;">${parsedRows.length - validCount}</strong> รายการ</div>` : ''}
        </div>

        ${duplicateCount > 0 ? `
          <div class="csv-conflict-box">
            <div style="font-weight: 700; margin-bottom: 6px;">การจัดการข้อมูลที่รหัสประจำตัวซ้ำ (${duplicateCount} รายการ):</div>
            <label style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px; cursor: pointer;">
              <input type="radio" name="conflict-strategy" value="skip" checked>
              <span><strong>ข้ามรายการที่ซ้ำ (Skip Duplicates)</strong> - คงข้อมูลเดิมไว้ ไม่เขียนทับ</span>
            </label>
            <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
              <input type="radio" name="conflict-strategy" value="overwrite">
              <span><strong>เขียนทับข้อมูลเดิม (Overwrite)</strong> - อัปเดตข้อมูลผู้เข้าสอบด้วยค่าใหม่จากไฟล์</span>
            </label>
          </div>
        ` : ''}

        <div class="csv-table-preview-wrapper">
          <table class="data-table" style="font-size: 12.5px; width: 100%;">
            <thead>
              <tr>
                <th style="width: 40px;">#</th>
                <th>สถานะแถว</th>
                <th>โครงการ</th>
                <th>รหัสประจำตัวสอบ</th>
                <th>ชื่อ-นามสกุล</th>
                <th>ประเภท / ระดับวุฒิ</th>
                <th>รอบสอบ</th>
                <th>ห้องสอบ</th>
                <th>เลขที่นั่ง</th>
              </tr>
            </thead>
            <tbody>
              ${analyzedRows.slice(0, 100).map(ar => `
                <tr style="${!ar.isValid ? 'background: #fef2f2;' : (ar.isDuplicate ? 'background: #fffbeb;' : '')}">
                  <td style="text-align: center;">${ar.index}</td>
                  <td>
                    ${!ar.isValid ? `
                      <span class="badge" style="background:#fee2e2; color:#991b1b; font-size:10px;">${ar.errors.join(', ')}</span>
                    ` : (ar.isDuplicate ? `
                      <span class="badge" style="background:#fef3c7; color:#92400e; font-size:10px;">รหัสซ้ำ</span>
                    ` : `
                      <span class="badge" style="background:#dcfce7; color:#166534; font-size:10px;">สมบูรณ์</span>
                    `)}
                    ${ar.warnings.length > 0 ? `<div style="font-size: 10px; color: #b45309; margin-top: 2px;">${ar.warnings.join(', ')}</div>` : ''}
                  </td>
                  <td><span class="badge" style="font-size: 10.5px;">${EXAM_PROJECTS[ar.data.examProject]?.shortName || ar.data.examProject}</span></td>
                  <td style="font-weight: 600;">${ar.data.id || '-'}</td>
                  <td>${ar.data.title || ''}${ar.data.firstName || ''} ${ar.data.lastName || ''}</td>
                  <td>${ar.data.faculty || '-'}${ar.data.major ? `<br><span style="font-size: 11px; color: #666;">${ar.data.major}</span>` : ''}</td>
                  <td>${ar.data.sessionId || '-'}</td>
                  <td>${ar.data.roomCode || '-'}</td>
                  <td style="text-align: center;">${ar.data.seatNumber || '-'}</td>
                </tr>
              `).join('')}
              ${analyzedRows.length > 100 ? `
                <tr>
                  <td colspan="9" style="text-align: center; color: #64748b; padding: 10px;">
                    ... และอีก ${analyzedRows.length - 100} รายการ (แสดง 100 รายการแรก)
                  </td>
                </tr>
              ` : ''}
            </tbody>
          </table>
        </div>
      </div>

      <div class="csv-preview-footer">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-csv-import">ยกเลิก</button>
        <button type="button" class="btn btn-primary btn-sm" id="btn-confirm-csv-import" style="font-weight: 700;">
          ยืนยันนำเข้าข้อมูล (${validCount} รายการ)
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const closeDialog = () => {
    if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
  };

  overlay.querySelector('#btn-close-csv-preview')?.addEventListener('click', closeDialog);
  overlay.querySelector('#btn-cancel-csv-import')?.addEventListener('click', closeDialog);

  overlay.querySelector('#btn-confirm-csv-import')?.addEventListener('click', () => {
    const strategy = overlay.querySelector('input[name="conflict-strategy"]:checked')?.value || 'skip';

    let importedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

    analyzedRows.forEach(ar => {
      if (!ar.isValid) {
        skippedCount++;
        return;
      }
      if (ar.isDuplicate) {
        if (strategy === 'overwrite') {
          appState.saveExaminee(ar.data, { skipNotify: true, skipAudit: true });
          updatedCount++;
        } else {
          skippedCount++;
        }
      } else {
        appState.saveExaminee(ar.data, { skipNotify: true, skipAudit: true });
        importedCount++;
      }
    });

    closeDialog();
    appState.logAudit('ADMIN', 'IMPORT_CSV', 'EXAMINEE', null, null, null, `นำเข้าไฟล์ CSV สำเร็จ: เพิ่มใหม่ ${importedCount} คน, อัปเดตทับ ${updatedCount} คน, ข้าม ${skippedCount} คน`);
    if (importedCount > 0 || updatedCount > 0) {
      appState.notify();
    }
    if (typeof appView.showOfficialNotice === 'function') {
      appView.showOfficialNotice({
        variant: 'success',
        title: 'นำเข้าข้อมูลผู้เข้าสอบเรียบร้อยแล้ว',
        subtitle: 'ศูนย์สอบมาตรฐานวิชาการและดิจิทัล มหาวิทยาลัยราชภัฏบุรีรัมย์',
        metrics: [
          { label: 'เพิ่มใหม่', value: `${importedCount} คน`, color: '#059669' },
          { label: 'อัปเดตทับ', value: `${updatedCount} คน`, color: '#3B1F54' },
          { label: 'ข้ามรายการ', value: `${skippedCount} คน`, color: 'var(--text-muted)' }
        ],
        note: 'หากมีผู้เข้าสอบที่ยังไม่ได้ระบุห้องสอบ สามารถกดปุ่ม "จัดที่นั่งอัตโนมัติ" เพื่อจัดลงห้องสอบมาตรฐานได้ทันที'
      });
    } else {
      appView.render();
    }
  });
}

// --- ฟังก์ชันหลักสำหรับเรนเดอร์แท็บข้อมูลผู้เข้าสอบใน Master Data ---
export function renderExamineesSubTab(appState, appView) {
  const allExaminees = appState.examinees || [];
  const sessions = appState.sessions || [];
  const rooms = appState.rooms || [];
  const roomConfigs = (REAL_EXAM_ROOM_CONFIGS || []).slice(0, 10);

  // 1. แยกโครงการสอบตั้งแต่ระดับบนสุด (OCSC_69 = ก.พ. vs KSP_69 = คุรุสภา)
  const activeProject = (appView.examineeProject === 'KSP_69') ? 'KSP_69' : 'OCSC_69';
  const activeProjectMeta = EXAM_PROJECTS[activeProject];
  const ocscCount = allExaminees.filter(e => inferExamProject(e) === 'OCSC_69').length;
  const kspCount = allExaminees.filter(e => inferExamProject(e) === 'KSP_69').length;
  const projectExaminees = allExaminees.filter(e => inferExamProject(e) === activeProject);

  // ติดตามว่ารอบสอบใดเป็นของโครงการใด (แยก ก.พ. vs คุรุสภา ตั้งแต่ระดับรอบสอบและผู้เข้าสอบ)
  const sessionProjectUsage = new Map();
  sessions.forEach(s => {
    const sKey = String(s.id || '').toUpperCase();
    if (sKey) sessionProjectUsage.set(sKey, getSessionProject(s));
  });
  allExaminees.forEach(e => {
    const sKey = String(e.sessionId || '').toUpperCase();
    if (sKey && !sessionProjectUsage.has(sKey)) {
      sessionProjectUsage.set(sKey, inferExamProject(e));
    }
  });
  const projectSessions = sessions.filter(s => getSessionProject(s) === activeProject);

  // Filter States (scoped under selected exam project)
  const query = (appView.examineeSearchQuery || '').toLowerCase().trim();
  const rawSessionFilter = appView.examineeFilterSession || 'all';
  const sessionFilter = (rawSessionFilter !== 'all' && !projectSessions.some(s => String(s.id).toUpperCase() === String(rawSessionFilter).toUpperCase()))
    ? 'all'
    : rawSessionFilter;
  const roomFilter = appView.examineeFilterRoom || 'all';
  const levelFilter = appView.examineeFilterLevel || 'all';
  const summaryFilter = appView.examineeSummaryFilter || 'all'; // all | seated | unseated | mock
  const unseatedOnly = Boolean(appView.examineeFilterUnseatedOnly);
  const specialNeedsOnly = Boolean(appView.examineeFilterSpecialNeedsOnly);
  const currentPage = appView.examineeCurrentPage || 1;
  const userPageSize = appView.examineePageSize || 25;
  const isFloorPickerOpen = Boolean(appView.isExamineeFloorPickerOpen);
  const unmaskedSet = appView.examineeUnmaskedIds instanceof Set ? appView.examineeUnmaskedIds : new Set();

  // คำนวณสรุปสถิติ (KPIs) ของโครงการที่เลือก
  const totalCount = projectExaminees.length;
  const seatedCount = projectExaminees.filter(e => e.seatNumber !== null && e.seatNumber !== undefined && e.seatNumber !== '').length;
  const unseatedCount = totalCount - seatedCount;
  const mockCount = projectExaminees.filter(e => e.isMock).length;

  // นับจำนวนผู้เข้าสอบรายห้อง (อิงโครงการที่เลือก และรอบที่เลือกถ้าไม่ได้เลือก 'all')
  const examineesForRoomCounts = sessionFilter !== 'all'
    ? projectExaminees.filter(e => String(e.sessionId).toUpperCase() === String(sessionFilter).toUpperCase())
    : projectExaminees;
  const roomCounts = new Map();
  examineesForRoomCounts.forEach(e => {
    const code = e.roomCode || (e.roomId ? (rooms.find(r => r.id === e.roomId)?.roomCode || e.roomId) : '');
    if (code) {
      roomCounts.set(code, (roomCounts.get(code) || 0) + 1);
    }
  });
  const unassignedCount = examineesForRoomCounts.filter(e => !e.roomCode && !e.roomId).length;

  // ตัวเลือก dropdown ประเภทการสอบ / ระดับวุฒิ (สำหรับตัวกรองก่อนพิมพ์ A4)
  const levelOptionMap = new Map();
  if (activeProject === 'OCSC_69') {
    OCSC_LEVEL_OPTIONS.forEach(opt => levelOptionMap.set(opt.label, 0));
    projectExaminees.forEach(e => {
      const std = getStandardizedExamTrack({ ...e });
      levelOptionMap.set(std.track, (levelOptionMap.get(std.track) || 0) + 1);
    });
  } else {
    KSP_SUBJECT_GROUPS.forEach(g => levelOptionMap.set(g, 0));
    projectExaminees.forEach(e => {
      const std = getStandardizedExamTrack({ ...e });
      const key = std.major || std.track;
      levelOptionMap.set(key, (levelOptionMap.get(key) || 0) + 1);
    });
  }

  // ข้อมูลห้องที่กำลังเลือก (ถ้ามี)
  const selectedRoom = roomFilter !== 'all' && roomFilter !== 'unassigned'
    ? (roomConfigs.find(r => r.code === roomFilter) || rooms.find(r => (r.roomCode || r.code) === roomFilter) || { code: roomFilter, name: `ห้อง ${roomFilter}`, capacity: 40, floor: 1 })
    : null;

  // กรองข้อมูลตามเงื่อนไข
  let filtered = projectExaminees.filter(e => {
    if (sessionFilter !== 'all' && String(e.sessionId || '').toUpperCase() !== String(sessionFilter).toUpperCase()) return false;
    if (roomFilter !== 'all') {
      if (roomFilter === 'unassigned') {
        if (e.roomCode || e.roomId) return false;
      } else {
        const eCode = e.roomCode || e.roomId;
        if (eCode !== roomFilter) return false;
      }
    }
    const isSeated = e.seatNumber !== null && e.seatNumber !== undefined && e.seatNumber !== '';
    if (summaryFilter === 'seated' && !isSeated) return false;
    if ((summaryFilter === 'unseated' || unseatedOnly) && isSeated) return false;
    if (summaryFilter === 'mock' && !e.isMock) return false;
    if (specialNeedsOnly && !e.specialNeeds) return false;

    const std = getStandardizedExamTrack({ ...e });
    if (levelFilter !== 'all') {
      if (activeProject === 'OCSC_69' && std.track !== levelFilter) return false;
      if (activeProject === 'KSP_69' && (std.major || std.track) !== levelFilter) return false;
    }

    if (!query) return true;

    const fullName = `${e.title || ''}${e.firstName || ''} ${e.lastName || ''}`.toLowerCase();
    const idStr = String(e.id || '').toLowerCase();
    const citStr = String(e.citizenId || '').toLowerCase();
    const trackStr = (std.track || '').toLowerCase();
    const majStr = (std.major || '').toLowerCase();
    const roomStr = (e.roomCode || '').toLowerCase();
    const seatStr = String(e.seatNumber || '');

    return idStr.includes(query) ||
           fullName.includes(query) ||
           citStr.includes(query) ||
           trackStr.includes(query) ||
           majStr.includes(query) ||
           roomStr.includes(query) ||
           seatStr === query;
  });

  // เรียงลำดับ: ถ้าเลือกห้องเฉพาะ ให้เรียงตามเลขที่นั่ง 1, 2, 3...
  if (roomFilter !== 'all') {
    filtered.sort((a, b) => {
      const sA = (a.seatNumber !== null && a.seatNumber !== undefined && a.seatNumber !== '') ? Number(a.seatNumber) : 99999;
      const sB = (b.seatNumber !== null && b.seatNumber !== undefined && b.seatNumber !== '') ? Number(b.seatNumber) : 99999;
      return sA - sB;
    });
  }

  // ขนาดหน้า
  const effectivePageSize = (roomFilter !== 'all' && userPageSize < 100) ? 100 : (userPageSize === 'all' ? 9999 : Number(userPageSize));
  const totalPages = Math.ceil(filtered.length / effectivePageSize) || 1;
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safePage - 1) * effectivePageSize;
  const pageItems = filtered.slice(startIndex, startIndex + effectivePageSize);

  const floor1Rooms = roomConfigs.filter(r => r.floor === 1);
  const floor2Rooms = roomConfigs.filter(r => r.floor === 2);

  // HTML แสดงแท็บ (โครงสร้างเดียวกับหน้า ข้อมูลบุคลากร: 4 กล่องสรุปอยู่บนสุดตรงแนวเดียวกันเป๊ะ ตามด้วยแถบเลือกโครงการ แถบแยกห้อง และการ์ดตาราง)
  return `
    <div style="display: flex; flex-direction: column; gap: 14px;">
      <!-- 1. แถบสรุป 4 ช่อง (ตำแหน่งและขนาดตรงกับหน้า ข้อมูลบุคลากร เป๊ะทุกพิกเซล) -->
      <div class="staff-summary-grid" style="margin-bottom: 0;">
        <div class="staff-summary-card is-accent-purple ${summaryFilter === 'all' && !unseatedOnly ? 'active' : ''}" data-examinee-summary="all" title="คลิกเพื่อแสดงผู้เข้าสอบทั้งหมดในโครงการนี้" style="border-left: 4px solid var(--brand-purple, #3B1F54);">
          ${summaryFilter === 'all' && !unseatedOnly ? `<span class="kpi-active-eye is-corner" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : ''}
          <div class="staff-summary-icon-box" style="background: rgba(59, 31, 84, 0.08); color: var(--brand-purple, #3B1F54);">
            ${icon('users', 22)}
          </div>
          <div class="staff-summary-info">
            <span class="staff-summary-label">ผู้เข้าสอบทั้งหมด (${activeProjectMeta.shortName})</span>
            <span class="staff-summary-value">${totalCount.toLocaleString()} <span style="font-size: 13px; font-weight: 500; color: var(--text-muted);">คน</span></span>
          </div>
        </div>

        <div class="staff-summary-card is-accent-green ${summaryFilter === 'seated' ? 'active' : ''}" data-examinee-summary="seated" title="คลิกเพื่อกรองเฉพาะผู้เข้าสอบที่จัดที่นั่งแล้ว" style="border-left: 4px solid #15803D;">
          ${summaryFilter === 'seated' ? `<span class="kpi-active-eye is-corner is-green" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : ''}
          <div class="staff-summary-icon-box" style="background: rgba(21, 128, 61, 0.1); color: #15803D;">
            ${icon('check', 22)}
          </div>
          <div class="staff-summary-info">
            <span class="staff-summary-label">จัดที่นั่งสอบแล้ว</span>
            <span class="staff-summary-value" style="color: #15803D;">${seatedCount.toLocaleString()} <span style="font-size: 13px; font-weight: 500; color: var(--text-muted);">คน</span></span>
          </div>
        </div>

        <div class="staff-summary-card ${unseatedCount > 0 ? 'is-accent-red' : 'is-accent-gold'} ${(summaryFilter === 'unseated' || unseatedOnly) ? 'active' : ''}" data-examinee-summary="unseated" title="คลิกเพื่อกรองเฉพาะผู้เข้าสอบที่ยังไม่จัดที่นั่ง" style="border-left: 4px solid ${unseatedCount > 0 ? '#DC2626' : '#D97706'};">
          ${(summaryFilter === 'unseated' || unseatedOnly) ? `<span class="kpi-active-eye is-corner ${unseatedCount > 0 ? 'is-red' : 'is-gold'}" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : ''}
          <div class="staff-summary-icon-box" style="background: ${unseatedCount > 0 ? 'rgba(220, 38, 38, 0.1)' : 'rgba(217, 119, 6, 0.12)'}; color: ${unseatedCount > 0 ? '#dc2626' : '#b45309'};">
            ${icon('alert-circle', 22)}
          </div>
          <div class="staff-summary-info">
            <span class="staff-summary-label">ยังไม่จัดที่นั่ง</span>
            <span class="staff-summary-value" style="color: ${unseatedCount > 0 ? '#dc2626' : '#b45309'};">${unseatedCount.toLocaleString()} <span style="font-size: 13px; font-weight: 500; color: var(--text-muted);">คน</span></span>
          </div>
        </div>

        <div class="staff-summary-card is-accent-gold ${summaryFilter === 'mock' ? 'active' : ''}" data-examinee-summary="mock" title="คลิกเพื่อกรองเฉพาะข้อมูลจำลอง (Mock)" style="border-left: 4px solid #D97706;">
          ${summaryFilter === 'mock' ? `<span class="kpi-active-eye is-corner is-gold" title="กำลังดูข้อมูลนี้">${icon('eye', 14)}</span>` : ''}
          <div class="staff-summary-icon-box" style="background: rgba(229, 168, 35, 0.15); color: #B45309;">
            ${icon('clipboard-list', 22)}
          </div>
          <div class="staff-summary-info">
            <span class="staff-summary-label">ข้อมูลจำลอง (Mock)</span>
            <span class="staff-summary-value" style="color: #B45309;">${mockCount.toLocaleString()} <span style="font-size: 13px; font-weight: 500; color: var(--text-muted);">คน</span></span>
          </div>
        </div>
      </div>

      <!-- 1.5 แถบเลือกโครงการสอบแบบกะทัดรัด (วางใต้กล่องสรุป 4 ช่อง) -->
      <div class="card" style="overflow: visible;">
        <div class="card-body" style="padding: 10px 16px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
          <div class="examinee-project-tabs" role="tablist" aria-label="เลือกโครงการสอบ">
            <button type="button" role="tab" aria-selected="${activeProject === 'OCSC_69' ? 'true' : 'false'}" class="examinee-project-tab ${activeProject === 'OCSC_69' ? 'active' : ''}" data-examinee-project="OCSC_69">
              <span class="examinee-project-code">10</span>
              <span>โครงการสอบ ก.พ. 69 (ภาค ก.)</span>
              <span class="examinee-project-count">${ocscCount.toLocaleString()} คน</span>
            </button>
            <button type="button" role="tab" aria-selected="${activeProject === 'KSP_69' ? 'true' : 'false'}" class="examinee-project-tab ${activeProject === 'KSP_69' ? 'active' : ''}" data-examinee-project="KSP_69">
              <span class="examinee-project-code">20</span>
              <span>โครงการสอบคุรุสภา 69 (วิชาชีพครู)</span>
              <span class="examinee-project-count">${kspCount.toLocaleString()} คน</span>
            </button>
          </div>
          <div style="font-size: 12px; color: var(--text-muted); display: flex; align-items: center; gap: 8px; flex-wrap: wrap;" title="${activeProjectMeta.agency}: ${activeProjectMeta.ruleNote} | รูปแบบรหัส: ${activeProjectMeta.idHint}">
            <span><strong>${activeProjectMeta.agency}:</strong> ${activeProjectMeta.ruleNote}</span>
          </div>
        </div>
      </div>

      <!-- 1.8 เครื่องมือสร้างข้อมูลจำลอง (ซ่อนอยู่ใต้เมนู "เพิ่มเติม ⋯" เปิดเมื่อกดเลือกเท่านั้น) -->
      ${appView.isExamineeTestToolsOpen ? `
        <div class="card" style="border: 1.5px dashed rgba(245, 158, 11, 0.45); background: rgba(245, 158, 11, 0.03);">
          <div class="card-body" style="padding: 12px 18px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
              <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                <span class="badge badge-warning" style="font-size: 10px; padding: 2px 6px;">ทดสอบระบบ</span>
                <span style="font-weight: 700; color: var(--brand-purple); font-size: 13px;">เครื่องมือสร้างข้อมูลจำลอง (${activeProjectMeta.name})</span>
                <span style="font-size: 11.5px; color: var(--text-muted);">สร้างรหัสสอบรูปแบบ <code>${activeProjectMeta.centerCode}2000102</code> (2 หลักศูนย์สอบ + 1 หลักระดับวุฒิ + 6 หลักลำดับ) เฉพาะโครงการนี้</span>
              </div>
              <button class="btn btn-secondary btn-sm" id="btn-close-examinee-mock-tools" type="button" style="padding: 3px 10px; font-size: 12px; cursor: pointer;">
                ซ่อน
              </button>
            </div>
            <div style="font-size: 12.5px; color: var(--text-main); margin-bottom: 10px;">
              ${activeProject === 'OCSC_69'
                ? '<strong>ก.พ. ภาค ก.:</strong> สุ่มระดับ ปวช./ปวท./ปวส., ป.ตรี, ป.โท, ป.เอก นั่งคละระดับวุฒิในห้องเดียวกัน (ไม่ใส่สาขาวิชา) และไม่ปนกับคุรุสภา'
                : '<strong>คุรุสภา 69:</strong> สุ่มกลุ่มวิชาชีพครูลงรอบสอบที่ยังว่าง/ใช้กับคุรุสภาเท่านั้น (ไม่ปนกับ ก.พ.)'}
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">
              <button class="btn btn-secondary btn-sm" id="btn-mock-gen-20" type="button" style="background: var(--bg-surface); font-size: 12px;">
                20 คน (ห้อง 17108)
              </button>
              <button class="btn btn-secondary btn-sm" id="btn-mock-gen-100" type="button" style="background: var(--bg-surface); font-size: 12px;">
                100 คน (ชั้น 1 ห้อง 17108-17110)
              </button>
              <button class="btn btn-secondary btn-sm" id="btn-mock-gen-520" type="button" style="background: var(--bg-surface); font-weight: 700; border-color: var(--brand-gold); color: #b45309; font-size: 12px;">
                520 คน (เต็มทุกห้อง CBT อาคาร 17)
              </button>
              <div style="display: inline-flex; align-items: center; gap: 6px; margin-left: 6px;">
                <span style="font-size: 12px; color: var(--text-muted);">กำหนดเอง:</span>
                <input type="number" id="input-custom-mock-count" class="form-input" style="width: 65px; padding: 4px 6px; font-size: 12px;" min="1" max="520" value="50">
                <button class="btn btn-secondary btn-sm" id="btn-mock-gen-custom" type="button" style="background: var(--bg-surface); font-size: 12px;">สร้าง</button>
              </div>
              ${mockCount > 0 ? `
                <button class="btn btn-ghost-danger btn-sm" id="btn-clear-mock-examinees-direct" type="button" style="margin-left: auto; font-size: 12px;" title="ลบเฉพาะรายการที่มีสัญลักษณ์ Mock">
                  ลบเฉพาะข้อมูลจำลอง (${mockCount} คน)
                </button>
              ` : ''}
            </div>
          </div>
        </div>
      ` : ''}

      <!-- 2. เมนูเลือกดูแบบแยกชั้น / ห้องสอบ (พับเปิด-ปิดได้) -->
      <div class="card examinee-floor-picker-card">
        <div class="card-body" style="padding: 10px 16px;">
          <div class="examinee-floor-toggle-header">
            <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
              <button type="button" class="examinee-room-chip ${roomFilter === 'all' ? 'active' : ''}" data-examinee-room="all" style="cursor: pointer;">
                <span>ทั้งหมด</span>
                <span class="chip-count">${examineesForRoomCounts.length}</span>
              </button>
              ${unassignedCount > 0 ? `
                <button type="button" class="examinee-room-chip ${roomFilter === 'unassigned' ? 'active' : ''}" data-examinee-room="unassigned" style="color: #b91c1c; border-color: rgba(220,38,38,0.3); background: #fef2f2; cursor: pointer;">
                  <span>ยังไม่มีห้อง</span>
                  <span class="chip-count" style="background: #dc2626; color: #fff;">${unassignedCount}</span>
                </button>
              ` : ''}
              <span class="examinee-floor-summary-text">
                แยกห้องสอบ อาคาร 17: <strong>ชั้น 1</strong> (${floor1Rooms.length} ห้อง) · <strong>ชั้น 2</strong> (${floor2Rooms.length} ห้อง)
              </span>
              ${roomFilter !== 'all' && roomFilter !== 'unassigned' ? `
                <span class="badge badge-primary" style="font-size: 11px;">กำลังเลือก: ห้อง ${roomFilter}</span>
              ` : ''}
            </div>

            <button type="button" class="btn btn-secondary btn-sm examinee-floor-toggle-btn" id="btn-toggle-examinee-floor-bar" aria-expanded="${isFloorPickerOpen ? 'true' : 'false'}">
              ${icon('room', 14)}
              <span>${isFloorPickerOpen ? 'ปิดแถบชั้น 1 / ชั้น 2' : `เปิดดูชั้น 1 / ชั้น 2 (${roomConfigs.length} ห้อง)`}</span>
              ${icon(isFloorPickerOpen ? 'chevron-up' : 'chevron-down', 14)}
            </button>
          </div>

          ${isFloorPickerOpen ? `
            <div class="examinee-floor-drawer">
              <!-- แถวชั้น 1 -->
              <div style="display: flex; align-items: flex-start; gap: 10px;">
                <div style="width: 65px; min-width: 65px; padding-top: 5px;">
                  <span class="badge" style="background: rgba(59,31,84,0.08); color: var(--brand-purple); font-weight: 700; font-size: 11px; padding: 3px 8px; border-radius: 6px; display: inline-block;">ชั้น 1:</span>
                </div>
                <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap; flex: 1;">
                  ${floor1Rooms.map(r => {
                    const count = roomCounts.get(r.code) || 0;
                    return `
                      <button type="button" class="examinee-room-chip ${roomFilter === r.code ? 'active' : ''}" data-examinee-room="${r.code}" title="${r.officialName || r.name} (ความจุ ${r.capacity} ที่นั่ง)" style="cursor: pointer;">
                        <span>ห้อง ${r.code}</span>
                        <span class="chip-count">${count}/${r.capacity}</span>
                      </button>
                    `;
                  }).join('')}
                </div>
              </div>

              <!-- แถวชั้น 2 -->
              <div style="display: flex; align-items: flex-start; gap: 10px;">
                <div style="width: 65px; min-width: 65px; padding-top: 5px;">
                  <span class="badge" style="background: rgba(59,31,84,0.08); color: var(--brand-purple); font-weight: 700; font-size: 11px; padding: 3px 8px; border-radius: 6px; display: inline-block;">ชั้น 2:</span>
                </div>
                <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap; flex: 1;">
                  ${floor2Rooms.map(r => {
                    const count = roomCounts.get(r.code) || 0;
                    return `
                      <button type="button" class="examinee-room-chip ${roomFilter === r.code ? 'active' : ''}" data-examinee-room="${r.code}" title="${r.officialName || r.name} (ความจุ ${r.capacity} ที่นั่ง)" style="cursor: pointer;">
                        <span>ห้อง ${r.code}</span>
                        <span class="chip-count">${count}/${r.capacity}</span>
                      </button>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>
          ` : ''}
        </div>
      </div>

      <!-- 2.1 แถบข้อมูลสรุปห้องที่กำลังเลือก (Active Room Banner) -->
      ${selectedRoom ? `
        <div class="card" style="border: 1.5px solid rgba(59, 31, 84, 0.25); background: var(--bg-surface-elevated);">
          <div class="card-body" style="padding: 12px 18px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
            <div style="display: flex; align-items: center; gap: 14px;">
              <div style="width: 40px; height: 40px; border-radius: 8px; background: var(--brand-purple, #3B1F54); color: #fff; display: flex; align-items: center; justify-content: center;">
                ${icon('room', 20)}
              </div>
              <div>
                <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                  <h4 style="margin: 0; font-size: 15.5px; font-weight: 700; color: var(--brand-purple);">ห้อง ${selectedRoom.code} ${selectedRoom.officialName ? `(${selectedRoom.officialName})` : ''}</h4>
                  <span class="badge" style="background: #e0e7ff; color: #3730a3; font-size: 11px; padding: 2px 8px;">ชั้น ${selectedRoom.floor}</span>
                  <span class="badge ${filtered.length >= selectedRoom.capacity ? 'badge-normal' : 'badge-warning'}" style="font-size: 11px; padding: 2px 8px;">
                    ผู้เข้าสอบ ${filtered.length} / ${selectedRoom.capacity} คน (${Math.round((filtered.length / (selectedRoom.capacity || 1)) * 100)}%)
                  </span>
                </div>
                <div style="font-size: 12px; color: var(--text-muted); margin-top: 3px;">
                  ช่วงที่นั่ง: <strong>#${selectedRoom.seatStart || 1} - #${selectedRoom.seatEnd || selectedRoom.capacity}</strong> • ${activeProjectMeta.name}
                </div>
              </div>
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
              <button class="btn btn-primary btn-sm" id="btn-print-this-room" data-room="${selectedRoom.code}" style="font-size: 12px; font-weight: 700;">
                ${icon('print', 14)} พิมพ์ใบเซ็นชื่อห้อง ${selectedRoom.code} (A4)
              </button>
              <button class="btn btn-secondary btn-sm" id="btn-quick-goto-room-grid" data-room="${selectedRoom.code}" style="font-size: 12px;">
                ดูผังที่นั่งห้อง ${selectedRoom.code}
              </button>
            </div>
          </div>
        </div>
      ` : ''}

      <!-- 3. การ์ดแถบค้นหา + ตัวกรอง + ตารางรายชื่อ (รูปแบบเดียวกับหน้า ข้อมูลบุคลากร) -->
      <div class="card">
        <div style="background: var(--bg-surface-elevated); border-bottom: 1px solid var(--border-subtle); padding: 14px 16px; display: flex; flex-direction: column; gap: 12px;">
          <!-- แถวบน: ค้นหา + รอบสอบ + ห้องสอบ + ระดับวุฒิ (grid 4 คอลัมน์สมดุลเหมือนหน้าบุคลากร) -->
          <div class="master-filter-grid-4" style="display: grid; grid-template-columns: 1.4fr 1.2fr 1.2fr 1.1fr; gap: 10px; align-items: center;">
            <input type="text" id="input-search-examinees" class="form-input" style="font-size: 13px;" placeholder="ค้นหาชื่อ, เลขประจำตัว, ที่นั่ง..." value="${appView.examineeSearchQuery || ''}">

            <select id="select-filter-examinee-session" class="form-input" style="font-size: 13px;">
              <option value="all" ${sessionFilter === 'all' ? 'selected' : ''}>รอบสอบ${activeProjectMeta.shortName}ทั้งหมด (${projectSessions.length} รอบ)</option>
              ${projectSessions.map(s => `
                <option value="${s.id}" ${String(sessionFilter).toUpperCase() === String(s.id).toUpperCase() ? 'selected' : ''}>${s.name || s.id}</option>
              `).join('')}
            </select>

            <select id="select-filter-examinee-room" class="form-input" style="font-size: 13px;">
              <option value="all" ${roomFilter === 'all' ? 'selected' : ''}>ห้องสอบทั้งหมด (10 ห้อง)</option>
              ${rooms.map(r => {
                const code = r.roomCode || r.code;
                return `
                  <option value="${code}" ${roomFilter === code ? 'selected' : ''}>
                    ห้อง ${code} ${r.officialName ? `(${r.officialName})` : ''}
                  </option>
                `;
              }).join('')}
              <option value="unassigned" ${roomFilter === 'unassigned' ? 'selected' : ''}>ยังไม่มีห้อง</option>
            </select>

            <select id="select-filter-examinee-level" class="form-input" style="font-size: 13px;" title="กรองตามระดับวุฒิ / กลุ่มวิชา">
              <option value="all" ${levelFilter === 'all' ? 'selected' : ''}>${activeProject === 'OCSC_69' ? 'ระดับวุฒิทั้งหมด (ก.พ.)' : 'กลุ่มวิชาทั้งหมด (คุรุสภา)'}</option>
              ${Array.from(levelOptionMap.entries()).map(([label, cnt]) => `
                <option value="${label}" ${levelFilter === label ? 'selected' : ''}>${label} (${cnt})</option>
              `).join('')}
            </select>
          </div>

          <!-- แถวล่าง: ตัวกรองเสริม + PDPA + แสดงต่อหน้า + สรุปจำนวน -->
          <div style="display: flex; gap: 10px; align-items: center; justify-content: space-between; flex-wrap: wrap;">
            <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
              <span style="font-size: 12.5px; font-weight: 700; color: var(--brand-purple);">
                รายชื่อผู้เข้าสอบ • ${activeProjectMeta.shortName}
              </span>
              <label style="display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; color: var(--text-main); cursor: pointer; user-select: none;">
                <input type="checkbox" id="chk-filter-unseated" ${unseatedOnly ? 'checked' : ''}>
                <span>เฉพาะไม่มีที่นั่ง</span>
              </label>

              <label style="display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; color: var(--text-main); cursor: pointer; user-select: none;">
                <input type="checkbox" id="chk-filter-special" ${specialNeedsOnly ? 'checked' : ''}>
                <span>ต้องการดูแลพิเศษ</span>
              </label>

              <label class="pdpa-toggle-switch" title="สลับการซ่อน/แสดงเลขบัตรประชาชนทั้งหน้าตามหลัก PDPA">
                <input type="checkbox" id="btn-toggle-examinee-pdpa" ${appView.maskPDPA ? 'checked' : ''}>
                <span class="pdpa-slider"></span>
                <span class="pdpa-label">${appView.maskPDPA ? 'ซ่อน PDPA' : 'แสดงเลขบัตรทั้งหมด'}</span>
              </label>

              ${(query || sessionFilter !== 'all' || roomFilter !== 'all' || levelFilter !== 'all' || summaryFilter !== 'all' || unseatedOnly || specialNeedsOnly) ? `
                <button class="btn btn-secondary btn-sm" id="btn-clear-examinee-filters" style="font-size: 12px;">ล้างตัวกรอง</button>
              ` : ''}
            </div>

            <div style="display: flex; align-items: center; gap: 10px; font-size: 12.5px; color: var(--text-muted); margin-left: auto;">
              <div style="display: inline-flex; align-items: center; gap: 6px;">
                <span>แสดงต่อหน้า:</span>
                <select id="select-examinee-page-size" class="form-input" style="width: auto; padding: 3px 8px; font-size: 12px;">
                  <option value="25" ${userPageSize === 25 ? 'selected' : ''}>25 รายการ</option>
                  <option value="50" ${userPageSize === 50 ? 'selected' : ''}>50 รายการ</option>
                  <option value="100" ${userPageSize === 100 ? 'selected' : ''}>100 รายการ</option>
                  <option value="all" ${userPageSize === 'all' ? 'selected' : ''}>แสดงทั้งหมด</option>
                </select>
              </div>
              <div style="font-size: 12.5px; color: var(--text-muted); font-weight: 500;">
                พบ <strong>${filtered.length.toLocaleString()}</strong> คน (หน้า ${safePage} จาก ${totalPages})
              </div>
            </div>
          </div>
        </div>

        <!-- 4. ตารางข้อมูลผู้เข้าสอบ (Desktop Table View) -->
        <div class="examinee-desktop-table">
          <div class="table-wrapper" style="border: none; border-radius: 0; overflow-x: auto; background: var(--bg-surface, #fff);">
          <table class="data-table" style="width: 100%; font-size: 13px;">
            <thead>
              <tr class="examinee-table-head-row">
                <th style="width: 96px; text-align: center; white-space: nowrap;">ที่นั่ง</th>
                <th style="width: 145px;">เลขประจำตัวสอบ</th>
                <th style="width: 185px;">เลขบัตรประชาชน (PDPA)</th>
                <th style="min-width: 175px;">ชื่อ - นามสกุล</th>
                <th style="min-width: 190px;">${activeProject === 'OCSC_69' ? 'ระดับวุฒิที่สมัครสอบ (ก.พ.)' : 'ประเภทการสอบ / กลุ่มวิชา'}</th>
                <th style="width: 90px;">รอบสอบ</th>
                <th style="width: 125px;">ห้องสอบ</th>
                <th style="width: 95px; text-align: center;">สถานะ</th>
                <th style="text-align: center; width: 95px;">จัดการ</th>
              </tr>
            </thead>
            <tbody>
              ${pageItems.length === 0 ? `
                <tr>
                  <td colspan="9" style="text-align: center; padding: 40px 20px; color: var(--text-muted);">
                    <div style="font-size: 15px; font-weight: 700; color: var(--text-main);">ไม่พบข้อมูลผู้เข้าสอบใน ${activeProjectMeta.name}</div>
                    <div style="font-size: 13px; margin-top: 4px; color: var(--text-muted);">
                      ${roomFilter !== 'all' ? `ยังไม่มีผู้เข้าสอบถูกจัดลงห้อง ${roomFilter} หรือเงื่อนไขตัวกรองไม่ตรง` : 'คุณสามารถกด "เพิ่มผู้เข้าสอบ" หรือใช้ "จำลองข้อมูล (Mock)" เพื่อสร้างข้อมูลเฉพาะโครงการนี้ได้'}
                    </div>
                  </td>
                </tr>
              ` : pageItems.map(e => {
                const isRowRevealed = !appView.maskPDPA || unmaskedSet.has(String(e.id));
                const std = getStandardizedExamTrack({ ...e });
                return `
                <tr style="transition: background 0.1s ease;">
                  <td style="text-align: center; white-space: nowrap;">
                    ${e.seatNumber !== null && e.seatNumber !== undefined && e.seatNumber !== '' ? `
                      <span class="badge-seat-assigned" style="display: inline-block; white-space: nowrap; font-weight: 800; font-size: 12px; background: rgba(16, 185, 129, 0.12); color: #047857; border: 1px solid rgba(16, 185, 129, 0.3); padding: 3px 9px; border-radius: 999px;">#${e.seatNumber}</span>
                    ` : `
                      <span class="badge-unseated" style="display: inline-block; white-space: nowrap; font-size: 11.5px; font-weight: 600; background: rgba(245, 158, 11, 0.12); color: #B45309; border: 1px solid rgba(245, 158, 11, 0.35); padding: 3px 9px; border-radius: 999px;">รอจัดที่นั่ง</span>
                    `}
                  </td>
                  <td class="examinee-id-cell" style="font-family: monospace; font-weight: 700; white-space: nowrap;">
                    ${e.id}
                    ${e.isMock ? `<span class="badge-mock" style="font-size: 10px; margin-left: 3px; padding: 1px 5px; background: rgba(229, 168, 35, 0.15); color: #b45309; border: 1px solid rgba(229, 168, 35, 0.4); border-radius: 3px;" title="ข้อมูลจำลองสำหรับทดสอบระบบ">MOCK</span>` : ''}
                  </td>
                  <td style="font-family: monospace; font-size: 12px; color: var(--text-muted); white-space: nowrap;">
                    <div style="display: inline-flex; align-items: center; gap: 6px;">
                      <span>${maskCitizenId(e.citizenId, !isRowRevealed)}</span>
                      ${appView.maskPDPA ? `
                        <button type="button" class="btn-examinee-eye ${isRowRevealed ? 'is-revealed' : ''}" data-action="toggle-examinee-eye" data-id="${e.id}" title="${isRowRevealed ? 'ซ่อนเลขบัตรประชาชน' : 'ดูเลขบัตรประชาชน 13 หลัก'}" aria-label="${isRowRevealed ? 'ซ่อนเลขบัตรประชาชน' : 'ดูเลขบัตรประชาชน'}">
                          ${icon(isRowRevealed ? 'eye-off' : 'eye', 13)}
                        </button>
                      ` : ''}
                    </div>
                  </td>
                  <td>
                    <div style="font-weight: 700; color: var(--text-main);">${e.title || ''}${e.firstName} ${e.lastName}</div>
                    ${e.specialNeeds ? `<div style="font-size: 11px; color: #7e22ce; font-weight: 600; margin-top: 2px;">${e.specialNeeds}</div>` : ''}
                  </td>
                  <td>
                    <div style="font-weight: 600; color: var(--text-main);">${std.track}</div>
                    <div style="font-size: 11px; color: var(--text-muted);">${std.major || std.subLabel}</div>
                  </td>
                  <td>
                    <span class="badge badge-normal" style="font-size: 11px;">${e.sessionId || '-'}</span>
                  </td>
                  <td>
                    ${e.roomCode ? `
                      <div class="examinee-room-cell" style="font-weight: 700;">ห้อง ${e.roomCode}</div>
                      <div style="font-size: 11px; color: var(--text-muted);">ชั้น ${e.floor || 1}</div>
                    ` : `
                      <span style="color: var(--text-muted); font-size: 12px;">ยังไม่ระบุ</span>
                    `}
                  </td>
                  <td style="text-align: center;">
                    ${e.status === 'special_needs' ? `
                      <span class="badge-special-needs" style="font-size: 11px; background: rgba(147, 51, 234, 0.12); color: #7e22ce; border: 1px solid rgba(147, 51, 234, 0.3); padding: 2px 7px; border-radius: 4px;">ดูแลพิเศษ</span>
                    ` : (e.status === 'absent' ? `
                      <span class="badge" style="background:#f1f5f9; color:#475569; font-size: 11px; padding: 2px 7px; border-radius: 4px;">ขาดสอบ</span>
                    ` : `
                      <span class="badge" style="background:#ecfdf5; color:#047857; font-size: 11px; padding: 2px 7px; border-radius: 4px;">ปกติ</span>
                    `)}
                  </td>
                  <td style="text-align: center; white-space: nowrap;">
                    <button class="btn btn-secondary btn-sm" data-action="edit-examinee" data-id="${e.id}" style="padding: 3px 8px; font-size: 12px;" title="แก้ไขข้อมูล" aria-label="แก้ไข">${icon('edit', 13)}</button>
                    <button class="btn btn-ghost-danger btn-sm" data-action="delete-examinee" data-id="${e.id}" style="padding: 3px 7px; font-size: 12px;" title="ลบข้อมูล" aria-label="ลบ">${icon('trash', 13)}</button>
                  </td>
                </tr>
              `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- 7. รายการแบบการ์ดสำหรับหน้าจอมือถือ (Mobile Cards View) -->
      <div class="examinee-mobile-card-list">
        ${pageItems.length === 0 ? `
          <div style="text-align: center; padding: 24px; color: var(--text-muted);">ไม่พบข้อมูลผู้เข้าสอบใน ${activeProjectMeta.name}</div>
        ` : pageItems.map(e => {
          const isRowRevealed = !appView.maskPDPA || unmaskedSet.has(String(e.id));
          const std = getStandardizedExamTrack({ ...e });
          return `
          <div class="examinee-mobile-card" style="background: var(--bg-surface, #fff); border: 1px solid var(--border-subtle, #e2e8f0); border-radius: 8px; padding: 12px 14px; margin-bottom: 8px;">
            <div style="display: flex; justify-content: space-between; align-items: flex-start;">
              <div>
                <span style="font-weight: 700; color: var(--brand-purple); font-size: 14px;">${e.title || ''}${e.firstName} ${e.lastName}</span>
                ${e.isMock ? `<span class="badge-mock" style="font-size: 10px; margin-left: 4px; padding: 1px 4px;">MOCK</span>` : ''}
                <div style="font-size: 12px; color: var(--text-muted); font-family: monospace;">รหัส: ${e.id}</div>
              </div>
              <div>
                ${e.seatNumber !== null && e.seatNumber !== undefined && e.seatNumber !== '' ? `
                  <span class="badge-seat-assigned" style="font-size: 11.5px; font-weight: 700;">ที่นั่ง #${e.seatNumber}</span>
                ` : `
                  <span class="badge-unseated" style="display: inline-block; white-space: nowrap; font-size: 11px; font-weight: 600; background: rgba(245, 158, 11, 0.12); color: #B45309; border: 1px solid rgba(245, 158, 11, 0.35); padding: 2px 8px; border-radius: 999px;">รอจัดที่นั่ง</span>
                `}
              </div>
            </div>

            <div style="font-size: 12.5px; color: var(--text-body); margin-top: 4px;">
              <div>${std.track}${std.major ? ` (${std.major})` : ''}</div>
              <div>ห้องสอบ: <strong>${e.roomCode ? `ห้อง ${e.roomCode} (ชั้น ${e.floor || 1})` : 'ยังไม่ระบุ'}</strong> • รอบ: ${e.sessionId}</div>
              <div style="display: flex; align-items: center; gap: 6px;">
                <span>เลขบัตร: ${maskCitizenId(e.citizenId, !isRowRevealed)}</span>
                ${appView.maskPDPA ? `
                  <button type="button" class="btn-examinee-eye ${isRowRevealed ? 'is-revealed' : ''}" data-action="toggle-examinee-eye" data-id="${e.id}" title="${isRowRevealed ? 'ซ่อนเลขบัตร' : 'ดูเลขบัตร'}">
                    ${icon(isRowRevealed ? 'eye-off' : 'eye', 12)}
                  </button>
                ` : ''}
              </div>
              ${e.specialNeeds ? `<div style="color: #7e22ce; font-size: 11.5px; margin-top: 2px;">${e.specialNeeds}</div>` : ''}
            </div>

            <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; border-top: 1px solid var(--border-subtle); padding-top: 8px;">
              <button class="btn btn-secondary btn-sm" data-action="edit-examinee" data-id="${e.id}" style="font-size: 12px;">${icon('edit', 13)} แก้ไข</button>
              <button class="btn btn-ghost-danger btn-sm" data-action="delete-examinee" data-id="${e.id}" style="font-size: 12px;">${icon('trash', 13)} ลบ</button>
            </div>
          </div>
        `;
        }).join('')}
      </div>

      <!-- 8. การแบ่งหน้าแบบกะทัดรัด (Compact Pagination Controls) -->
      ${totalPages > 1 ? `
        <div style="display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-top: 1px solid var(--border-subtle); flex-wrap: wrap; gap: 10px;">
          <div style="font-size: 12.5px; color: var(--text-muted);">
            หน้า <strong>${safePage}</strong> จาก <strong>${totalPages}</strong> หน้า (ทั้งหมด ${filtered.length} คน)
          </div>
          <div style="display: flex; gap: 6px; align-items: center;">
            <button class="btn btn-secondary btn-sm" id="btn-examinee-prev-page" ${safePage <= 1 ? 'disabled' : ''} style="padding: 4px 10px; font-size: 12px; display: inline-flex; align-items: center; gap: 4px;">
              ${icon('chevron-left', 12)} หน้าก่อน
            </button>
            <span style="padding: 0 8px; font-size: 13px; font-weight: 700; color: var(--brand-purple);">${safePage} / ${totalPages}</span>
            <button class="btn btn-secondary btn-sm" id="btn-examinee-next-page" ${safePage >= totalPages ? 'disabled' : ''} style="padding: 4px 10px; font-size: 12px; display: inline-flex; align-items: center; gap: 4px;">
              หน้าถัดไป ${icon('chevron-right', 12)}
            </button>
          </div>
        </div>
      ` : ''}
      </div>
    </div>
  `;
}

// --- หน้าต่าง Modal เพิ่ม / แก้ไข ผู้เข้าสอบ ---
export function renderExamineeModal(data = null, appState, appView) {
  const ex = data || {};
  const isEdit = Boolean(ex.id);
  const sessions = appState.sessions || [];
  const rooms = appState.rooms || [];

  const modalProject = ex.examProject
    ? (ex.examProject === 'KSP_69' ? 'KSP_69' : 'OCSC_69')
    : (ex.id ? inferExamProject(ex) : (appView?.examineeProject === 'KSP_69' ? 'KSP_69' : 'OCSC_69'));
  const isKSP = modalProject === 'KSP_69';
  const std = getStandardizedExamTrack({ ...ex, examProject: modalProject });

  // ตรวจสอบรอบสอบที่เป็นของโครงการที่เลือกเท่านั้น (ห้ามจัด ก.พ. และ คุรุสภา ปะปนรอบ/ห้องเดียวกัน)
  const projectSessions = sessions.filter(s => getSessionProject(s) === modalProject);
  const selectableSessions = projectSessions.length > 0 ? projectSessions : sessions;
  const sessionProjectUsage = new Map();
  sessions.forEach(s => {
    const sKey = String(s.id || '').toUpperCase();
    if (sKey) sessionProjectUsage.set(sKey, getSessionProject(s));
  });
  (appState.examinees || []).forEach(item => {
    if (isEdit && String(item.id) === String(ex.id)) return;
    const sKey = String(item.sessionId || '').toUpperCase();
    if (sKey && !sessionProjectUsage.has(sKey)) {
      sessionProjectUsage.set(sKey, inferExamProject(item));
    }
  });

  const defaultSessionId = (ex.sessionId && selectableSessions.some(s => String(s.id).toUpperCase() === String(ex.sessionId).toUpperCase()))
    ? ex.sessionId
    : (selectableSessions[0]?.id || sessions[0]?.id || 'S01');

  const defaultIdPlaceholder = isKSP ? 'เช่น 201000001' : 'เช่น 102000102';

  return `
    <div class="modal-overlay" id="modal-examinee-form-overlay">
      <div class="modal-content" style="max-width: 650px; width: 95vw;">
        <div class="modal-header">
          <div class="card-title">${isEdit ? `${icon('edit', 13)} แก้ไขข้อมูลผู้เข้าสอบ (${ex.id})` : 'เพิ่มผู้เข้าสอบใหม่'}</div>
          <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
        </div>

        <form id="form-master-examinee" style="padding: 16px 20px;">
          <div style="margin-bottom: 12px;">
            <label class="form-label" style="font-weight: 600; font-size: 13px;">โครงการสอบ <span style="color: red;">*</span></label>
            <select name="examProject" id="examinee-modal-project" class="form-input" style="font-size: 13px; font-weight: 600;">
              <option value="OCSC_69" ${!isKSP ? 'selected' : ''}>โครงการสอบ ก.พ. 69 (ภาค ก. • สำนักงาน ก.พ.)</option>
              <option value="KSP_69" ${isKSP ? 'selected' : ''}>โครงการสอบคุรุสภา 69 (วิชาชีพครู • สำนักงานเลขาธิการคุรุสภา)</option>
            </select>
            <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 3px;">
              * แยกโครงการสอบอิสระ ห้ามจัดผู้เข้าสอบ ก.พ. และ คุรุสภา ลงในรอบหรือห้องสอบเดียวกัน
            </div>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px;">
            <div>
              <label class="form-label" style="font-weight: 600; font-size: 13px;">เลขประจำตัวผู้เข้าสอบ <span style="color: red;">*</span></label>
              <input type="text" name="id" class="form-input" style="font-size: 13px; font-family: monospace;${isEdit ? ' background:#f1f5f9;' : ''}" required value="${ex.id || ''}" placeholder="${defaultIdPlaceholder}" ${isEdit ? 'readonly' : ''}>
            </div>
            <div>
              <label class="form-label" style="font-weight: 600; font-size: 13px;">เลขประจำตัวประชาชน (13 หลัก)</label>
              <input type="text" name="citizenId" class="form-input" style="font-size: 13px;" value="${ex.citizenId || ''}" placeholder="1-3199-00123-45-6" maxlength="17">
            </div>
          </div>

          <div style="display: grid; grid-template-columns: 100px 1fr 1fr; gap: 12px; margin-bottom: 12px;">
            <div>
              <label class="form-label" style="font-weight: 600; font-size: 13px;">คำนำหน้า</label>
              <select name="title" class="form-input" style="font-size: 13px;">
                <option value="นาย" ${ex.title === 'นาย' ? 'selected' : ''}>นาย</option>
                <option value="นางสาว" ${ex.title === 'นางสาว' ? 'selected' : ''}>นางสาว</option>
                <option value="นาง" ${ex.title === 'นาง' ? 'selected' : ''}>นาง</option>
                <option value="ดร." ${ex.title === 'ดร.' ? 'selected' : ''}>ดร.</option>
              </select>
            </div>
            <div>
              <label class="form-label" style="font-weight: 600; font-size: 13px;">ชื่อ <span style="color: red;">*</span></label>
              <input type="text" name="firstName" class="form-input" style="font-size: 13px;" required value="${ex.firstName || ''}" placeholder="กิตติศักดิ์">
            </div>
            <div>
              <label class="form-label" style="font-weight: 600; font-size: 13px;">นามสกุล <span style="color: red;">*</span></label>
              <input type="text" name="lastName" class="form-input" style="font-size: 13px;" required value="${ex.lastName || ''}" placeholder="เจริญผล">
            </div>
          </div>

          <div style="display: grid; grid-template-columns: ${isKSP ? '1fr 1fr' : '1fr'}; gap: 12px; margin-bottom: 12px;">
            <div>
              <label class="form-label" style="font-weight: 600; font-size: 13px;">${isKSP ? 'ประเภทการสอบ' : 'ระดับวุฒิที่สมัครสอบ (ก.พ. ภาค ก.)'}</label>
              ${isKSP ? `
                <input type="text" name="faculty" class="form-input" style="font-size: 13px;" value="สอบคุรุสภา (วิชาชีพครู)" readonly>
              ` : `
                <select name="faculty" class="form-input" style="font-size: 13px;">
                  ${OCSC_LEVEL_OPTIONS.map(opt => `
                    <option value="${opt.label}" ${std.track === opt.label ? 'selected' : ''}>${opt.label}</option>
                  `).join('')}
                </select>
                <div style="font-size: 11px; color: var(--text-muted); margin-top: 3px;">ก.พ. ภาค ก. สอบรวม 3 ชม. (เนื้อหาเดียวกันตามระดับวุฒิ ไม่แยกสาขาวิชา และนั่งคละระดับในห้องเดียวกันได้)</div>
              `}
            </div>
            ${isKSP ? `
              <div>
                <label class="form-label" style="font-weight: 600; font-size: 13px;">กลุ่มวิชา / วิชาเอก</label>
                <select name="major" class="form-input" style="font-size: 13px;">
                  ${KSP_SUBJECT_GROUPS.map(g => `
                    <option value="${g}" ${(std.major === g || (!std.major && g === KSP_SUBJECT_GROUPS[0])) ? 'selected' : ''}>${g}</option>
                  `).join('')}
                </select>
              </div>
            ` : `<input type="hidden" name="major" value="">`}
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr 100px; gap: 12px; margin-bottom: 12px;">
            <div>
              <label class="form-label" style="font-weight: 600; font-size: 13px;">รอบการสอบ (${EXAM_PROJECTS[modalProject]?.shortName}) <span style="color: red;">*</span></label>
              <select name="sessionId" class="form-input" style="font-size: 13px;" required>
                ${selectableSessions.map(s => {
                  const usedBy = sessionProjectUsage.get(String(s.id).toUpperCase());
                  const hasConflict = usedBy && usedBy !== modalProject;
                  const conflictLabel = hasConflict ? ` (สงวนไว้สำหรับ ${EXAM_PROJECTS[usedBy]?.shortName})` : '';
                  return `<option value="${s.id}" ${hasConflict ? 'disabled' : ''} ${String(defaultSessionId).toUpperCase() === String(s.id).toUpperCase() ? 'selected' : ''}>${s.name || s.id}${conflictLabel}</option>`;
                }).join('')}
              </select>
            </div>
            <div>
              <label class="form-label" style="font-weight: 600; font-size: 13px;">ห้องสอบ</label>
              <select name="roomCode" class="form-input" style="font-size: 13px;">
                <option value="">-- ยังไม่ระบุห้อง --</option>
                ${rooms.map(r => {
                  const code = r.roomCode || r.code;
                  return `
                    <option value="${code}" ${(ex.roomCode === code || ex.roomId === r.id) ? 'selected' : ''}>
                      ห้อง ${code} ${r.officialName ? `(${r.officialName})` : ''} [1-${r.capacity}]
                    </option>
                  `;
                }).join('')}
              </select>
            </div>
            <div>
              <label class="form-label" style="font-weight: 600; font-size: 13px;">เลขที่นั่ง</label>
              <input type="number" name="seatNumber" class="form-input" style="font-size: 13px;" min="1" max="520" value="${ex.seatNumber !== null && ex.seatNumber !== undefined ? ex.seatNumber : ''}" placeholder="1-520">
            </div>
          </div>

          <div style="display: grid; grid-template-columns: 140px 1fr; gap: 12px; margin-bottom: 12px;">
            <div>
              <label class="form-label" style="font-weight: 600; font-size: 13px;">สถานะ</label>
              <select name="status" class="form-input" style="font-size: 13px;">
                <option value="confirmed" ${ex.status === 'confirmed' ? 'selected' : ''}>ยืนยันสิทธิ์สอบ</option>
                <option value="special_needs" ${ex.status === 'special_needs' ? 'selected' : ''}>ความต้องการพิเศษ</option>
                <option value="absent" ${ex.status === 'absent' ? 'selected' : ''}>ขาดสอบ</option>
              </select>
            </div>
            <div>
              <label class="form-label" style="font-weight: 600; font-size: 13px;">ความต้องการพิเศษ (ถ้ามี)</label>
              <input type="text" name="specialNeeds" class="form-input" style="font-size: 13px;" value="${ex.specialNeeds || ''}" placeholder="เช่น ทางลาดวิวแชร์, จอภาพขยายพิเศษ, แสงสว่างเสริม">
            </div>
          </div>

          <div style="margin-bottom: 16px;">
            <label class="form-label" style="font-weight: 600; font-size: 13px;">หมายเหตุเพิ่มเติม</label>
            <input type="text" name="notes" class="form-input" style="font-size: 13px;" value="${ex.notes || ''}" placeholder="บันทึกเพิ่มเติม...">
          </div>

          <div style="display: flex; justify-content: flex-end; gap: 10px; border-top: 1px solid var(--border-subtle); padding-top: 14px;">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-modal">ยกเลิก</button>
            <button type="submit" class="btn btn-primary btn-sm" style="font-weight: 700;">บันทึกข้อมูล</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

// --- พรีวิวและสั่งพิมพ์เอกสารผู้เข้าสอบทางการในหน้า ส่งออก/พิมพ์ ---
// รองรับ 2 แบบ:
// 1. mode = 'examinee-reg'  -> ใบรายชื่อลงทะเบียนรับบัตรที่นั่งสอบ (แยกโต๊ะลงทะเบียน 1-10)
// 2. mode = 'examinee-room' -> ใบเซ็นชื่อผู้มีสิทธิเข้ารับการทดสอบ (ดึงกรรมการคุมสอบประจำห้อง 2-3 คน + สรุปยอด + ช่องลงนาม)
export function renderExamineeOfficialSheetsPreview({ mode = 'examinee-room', appState, sessionId = null, roomCode = '17108', maskPDPA = false }) {
  const isRegSheet = mode === 'examinee-reg';
  const sessions = appState.sessions || [];
  const examinees = appState.examinees || [];
  const rooms = appState.rooms || [];
  const roomConfigs = (REAL_EXAM_ROOM_CONFIGS || []).slice(0, 10);

  // เลือกรอบเริ่มต้นจากรอบที่มีผู้เข้าสอบอยู่จริงก่อน
  const defaultSessId = sessionId
    || examinees[0]?.sessionId
    || sessions[0]?.id
    || 'S01';
  const targetSession = sessions.find(s => String(s.id).toUpperCase() === String(defaultSessId).toUpperCase())
    || sessions[0]
    || { id: defaultSessId, name: 'รอบที่ 1 (รอบเช้า)', date: '2026-03-27', startTime: '2026-03-27T08:00:00+07:00', endTime: '2026-03-27T12:30:00+07:00' };

  const sessProj = getSessionProject(targetSession);
  const subtitleText = sessProj === 'KSP_69'
    ? 'การทดสอบและประเมินสมรรถนะทางวิชาชีพครู ด้วยระบบอิเล็กทรอนิกส์ (e-Exam) สำนักงานเลขาธิการคุรุสภา ประจำปี 2569'
    : 'การจัดสอบภาคความรู้ความสามารถทั่วไป ด้วยระบบอิเล็กทรอนิกส์ (e-Exam) สำนักงาน ก.พ. ประจำปี 2569 ครั้งที่ 1';

  const dateThai = formatThaiDate(targetSession.date);
  const timeRange = formatThaiTimeRange(targetSession.startTime, targetSession.endTime);

  const sessionExaminees = examinees.filter(e => String(e.sessionId || '').toUpperCase() === String(targetSession.id).toUpperCase());

  // รวมรายการห้องจาก rooms + config มาตรฐาน 10 ห้อง
  const mergedRooms = (rooms.length > 0 ? rooms : roomConfigs).map((rm, idx) => {
    const code = rm.roomCode || rm.code || rm.id;
    const cfg = roomConfigs.find(c => c.code === code) || {};
    return {
      ...cfg,
      ...rm,
      code,
      roomNumber: rm.roomNumber || cfg.roomNumber || (idx + 1),
      floor: rm.floor || cfg.floor || 1,
      capacity: rm.capacity || cfg.capacity || 40
    };
  });

  const targetRooms = (!roomCode || roomCode === 'all')
    ? mergedRooms.filter(rm => sessionExaminees.some(e => (e.roomCode || e.roomId) === rm.code || (e.roomId === rm.id)))
    : mergedRooms.filter(rm => rm.code === roomCode);

  const activeAssignments = (appState.confirmedAssignments && appState.confirmedAssignments.length > 0)
    ? appState.confirmedAssignments
    : (appState.assignments || []);
  const proctorMap = new Map((appState.proctors || []).map(p => [p.id, p]));

  const formatCitizenForSheet = (citId) => {
    if (!citId) return '-';
    if (maskPDPA) return maskCitizenId(citId, true);
    const digits = String(citId).replace(/\D/g, '');
    return digits.length === 13 ? digits : citId;
  };
  const getCitizenAttrs = (citId) => {
    if (!citId) return '';
    const digits = String(citId).replace(/\D/g, '');
    const full = digits.length === 13 ? digits : String(citId);
    const masked = maskCitizenId(citId, true);
    return ` data-cid-full="${full}" data-cid-masked="${masked}"`;
  };

  const renderSingleSheetHtml = (rm, sheetMode = mode, targetSess = targetSession) => {
    const isRegMode = sheetMode === 'examinee-reg';
    const sessProjInner = getSessionProject(targetSess);
    const subtitleInner = sessProjInner === 'KSP_69'
      ? 'การทดสอบและประเมินสมรรถนะทางวิชาชีพครู ด้วยระบบอิเล็กทรอนิกส์ (e-Exam) สำนักงานเลขาธิการคุรุสภา ประจำปี 2569'
      : 'การจัดสอบภาคความรู้ความสามารถทั่วไป ด้วยระบบอิเล็กทรอนิกส์ (e-Exam) สำนักงาน ก.พ. ประจำปี 2569 ครั้งที่ 1';
    const dateInner = formatThaiDate(targetSess.date);
    const timeInner = formatThaiTimeRange(targetSess.startTime, targetSess.endTime);
    const sessExaminees = examinees.filter(e => String(e.sessionId || '').toUpperCase() === String(targetSess.id).toUpperCase());

    const rmCode = rm.code;
    const deskNo = rm.roomNumber || 1;
    const roomExaminees = sessExaminees
      .filter(e => e.roomCode === rmCode || (rm.id && e.roomId === rm.id))
      .sort((a, b) => (Number(a.seatNumber) || 9999) - (Number(b.seatNumber) || 9999));

    const totalEligible = roomExaminees.length;
    const absentCount = roomExaminees.filter(e => e.status === 'absent').length;
    const presentCount = Math.max(0, totalEligible - absentCount);

    // ดึงกรรมการคุมสอบประจำห้องสอบ (2-3 คน เรียงหัวหน้าห้องขึ้นก่อน)
    const alloc = (appState.allocations || []).find(a =>
      String(a.sessionId || '').toUpperCase() === String(targetSess.id).toUpperCase() &&
      (a.roomId === rm.id || a.roomCode === rmCode)
    );
    const roomAssigns = activeAssignments
      .filter(a => {
        if (alloc && a.allocationId === alloc.id) return true;
        return String(a.sessionId || '').toUpperCase() === String(targetSess.id).toUpperCase() &&
          (a.roomId === rm.id || a.roomCode === rmCode) &&
          a.role !== 'reserve';
      })
      .sort((a, b) => {
        if (a.role === 'chief' && b.role !== 'chief') return -1;
        if (a.role !== 'chief' && b.role === 'chief') return 1;
        return (a.orderIndex || 99) - (b.orderIndex || 99);
      });

    const proctorsInRoom = roomAssigns.map(asg => {
      const p = proctorMap.get(asg.proctorId);
      if (!p) return { fullName: asg.proctorId, dept: '' };
      const titlePrefix = p.academicTitle ? `${p.academicTitle} ` : '';
      return {
        fullName: `${titlePrefix}${p.firstName} ${p.lastName}`.trim(),
        dept: p.department || p.mainUnit || ''
      };
    });

    const defaultReq = rm.requiredProctors || (Number(rm.capacity || 40) >= 70 ? 3 : 2);
    const sigCount = Math.min(3, Math.max(2, proctorsInRoom.length > 0 ? proctorsInRoom.length : defaultReq));
    const footerHtml = `
      <footer class="a4-doc-footer a4-footer-split">
        <div class="a4-summary-box">
          <div class="a4-summary-line">จำนวนผู้มีสิทธิเข้าสอบ: <strong>${totalEligible}</strong> คน</div>
          <div class="a4-summary-line">จำนวนผู้เข้าสอบ: <span class="a4-blank-dots">......................</span> คน</div>
          <div class="a4-summary-line">จำนวนผู้ขาดสอบ: <span class="a4-blank-dots">......................</span> คน</div>
        </div>
        <div class="a4-signatures-grid cols-${sigCount}">
          ${Array.from({ length: sigCount }).map((_, idx) => {
            const pr = proctorsInRoom[idx];
            const nameText = pr ? pr.fullName : '...........................................';
            return `
              <div class="a4-sig-block">
                <div class="a4-sig-line">ลงชื่อ........................................</div>
                <div class="a4-sig-name">(${nameText})</div>
                <div class="a4-sig-role">อาจารย์ผู้คุมสอบ คนที่ ${idx + 1}</div>
              </div>
            `;
          }).join('')}
        </div>
      </footer>
    `;

    const activeProjForRoom = EXAM_PROJECTS[sessProjInner] || EXAM_PROJECTS.OCSC_69;
    if (isRegMode) {
      return `
        <article class="export-a4-page" data-room="${rmCode}" data-session="${targetSess.id}" data-mode="examinee-reg">
          ${renderBruOfficialAttendanceSheetHtml({
            sheetType: 'reg',
            activeProjObj: activeProjForRoom,
            targetSession: targetSess,
            rm,
            deskNo,
            roomExaminees,
            proctorsInRoom,
            dateStr: dateInner,
            timeStr: timeInner,
            formatCitizen: formatCitizenForSheet,
            getCitizenAttrs
          })}
        </article>
      `;
    }

    return `
      <article class="export-a4-page" data-room="${rmCode}" data-session="${targetSess.id}" data-mode="examinee-room">
        ${renderBruOfficialAttendanceSheetHtml({
          sheetType: 'room',
          activeProjObj: activeProjForRoom,
          targetSession: targetSess,
          rm,
          deskNo,
          roomExaminees,
          proctorsInRoom,
          dateStr: dateInner,
          timeStr: timeInner
        })}
      </article>
    `;
  };

  if (appState && appState._buildSheetsBundleOnly) {
    const activeSessions = sessions.filter(s =>
      String(s.id).toUpperCase() === String(targetSession.id).toUpperCase() ||
      examinees.some(e => String(e.sessionId || '').toUpperCase() === String(s.id).toUpperCase())
    );
    const allPages = [];
    (activeSessions.length ? activeSessions : [targetSession]).forEach(sess => {
      mergedRooms.forEach(rm => {
        allPages.push(renderSingleSheetHtml(rm, 'examinee-reg', sess));
        allPages.push(renderSingleSheetHtml(rm, 'examinee-room', sess));
      });
    });
    return {
      allPagesHtml: allPages.join('\n'),
      sessions: activeSessions.length ? activeSessions : [targetSession],
      targetSession,
      mergedRooms,
      examinees
    };
  }

  return `
    <div class="export-doc-preview-shell">
      <!-- Top Preview Control Bar -->
      <div class="export-doc-preview-bar">
        <div class="export-doc-bar-left">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-export-preview-back" title="กลับหน้ารวมเอกสาร">
            ${icon('chevron-left', 15)} กลับ
          </button>
          <div>
            <h2 class="export-doc-bar-title">
              ${isRegSheet ? 'ใบรายชื่อลงทะเบียนรับบัตรที่นั่งสอบ (Registration Desk Sign-in)' : 'ใบเซ็นชื่อในห้องสอบ (Attendance Sign-in Sheet)'}
            </h2>
            <p class="export-doc-bar-sub">
              ${isRegSheet
                ? 'ดึงรายชื่อผู้เข้าสอบตามโต๊ะลงทะเบียนที่ 1–10 และเลขที่นั่งจากระบบอัตโนมัติ'
                : 'ดึงรายชื่อกรรมการคุมสอบประจำห้อง (2-3 คน) จากระบบมาลงหัวกระดาษอัตโนมัติ'}
            </p>
          </div>
        </div>

        <div class="export-doc-bar-controls">
          <div class="export-doc-mode-switch" role="group" aria-label="เลือกประเภทเอกสาร">
            <button type="button" class="btn btn-sm ${isRegSheet ? 'btn-primary' : 'btn-secondary'}" data-export-doc-mode="examinee-reg">
              ใบรับบัตรหน้าโต๊ะ (ลงทะเบียน)
            </button>
            <button type="button" class="btn btn-sm ${!isRegSheet ? 'btn-primary' : 'btn-secondary'}" data-export-doc-mode="examinee-room">
              ใบเซ็นชื่อในห้องสอบ
            </button>
          </div>

          <select id="select-export-preview-session" class="form-input export-doc-select" aria-label="เลือกรอบสอบ">
            ${sessions.map(s => {
              const sProj = getSessionProject(s);
              const projLabel = EXAM_PROJECTS[sProj]?.shortName || 'ก.พ. 69';
              const sCnt = examinees.filter(e => String(e.sessionId || '').toUpperCase() === String(s.id).toUpperCase()).length;
              return `<option value="${s.id}" ${String(targetSession.id).toUpperCase() === String(s.id).toUpperCase() ? 'selected' : ''}>${s.name || s.id} [${projLabel}] (${sCnt} คน)</option>`;
            }).join('')}
          </select>

          <select id="select-export-preview-room" class="form-input export-doc-select" aria-label="เลือกห้องสอบ">
            <option value="all" ${roomCode === 'all' ? 'selected' : ''}>${isRegSheet ? 'ทุกโต๊ะลงทะเบียน' : 'ทุกห้องที่มีผู้เข้าสอบ'}</option>
            ${mergedRooms.map(rm => `
              <option value="${rm.code}" ${roomCode === rm.code ? 'selected' : ''}>
                ${isRegSheet ? `โต๊ะที่ ${rm.roomNumber} (ห้อง ${rm.code})` : `ห้อง ${rm.code} (${rm.capacity} ที่นั่ง)`}
              </option>
            `).join('')}
          </select>

          <label class="pdpa-toggle-switch" title="ซ่อนเลขบัตรประชาชน 13 หลักตาม PDPA">
            <input type="checkbox" id="btn-export-preview-pdpa" ${maskPDPA ? 'checked' : ''}>
            <span class="pdpa-slider"></span>
            <span class="pdpa-label">${maskPDPA ? 'ซ่อน PDPA' : 'เลขบัตรเต็ม'}</span>
          </label>

          <button type="button" class="btn btn-primary btn-sm" id="btn-export-preview-print" style="font-weight: 700; display: inline-flex; align-items: center; gap: 6px; padding: 6px 14px;">
            ${icon('print', 14)} สั่งพิมพ์ (Print)
          </button>
        </div>
      </div>

      <!-- A4 Document Sheet Container -->
      <div class="export-a4-sheet-container">
        ${targetRooms.length === 0 ? `
          <div class="export-doc-empty-hint">
            <div style="font-size: 15px; font-weight: 700; margin-bottom: 6px;">ไม่พบรายชื่อผู้เข้าสอบในรอบ ${targetSession.name || targetSession.id}</div>
            <div>กรุณาเลือกรอบสอบอื่นที่มีข้อมูลผู้เข้าสอบ (เช่น ${examinees[0]?.sessionId || 'S01'}) หรือสร้างรายชื่อผู้เข้าสอบในเมนู ข้อมูลพื้นฐาน &gt; ข้อมูลผู้เข้าสอบ</div>
          </div>
        ` : targetRooms.map(rm => renderSingleSheetHtml(rm)).join('')}
      </div>
    </div>
  `;
}

/**
 * สร้าง HTML ฉบับสมบูรณ์สำหรับเปิดหน้าต่าง/แท็บใหม่ (ใบรับบัตรที่นั่งสอบ / ใบเซ็นชื่อผู้เข้าสอบ)
 * รองรับการเปิดหน้าใหม่เหมือนเอกสารทางการอื่นๆ พร้อมแถบสลับประเภทเอกสาร รอบสอบ ห้องสอบ PDPA และสั่งพิมพ์ A4
 */
export function buildExamineeOfficialSheetsStandaloneHtml({ mode = 'examinee-room', appState, sessionId = null, roomCode = '17108', maskPDPA = false }) {
  const bundle = renderExamineeOfficialSheetsPreview({
    mode,
    appState: { ...appState, _buildSheetsBundleOnly: true },
    sessionId,
    roomCode,
    maskPDPA
  });

  const initialMode = mode === 'examinee-reg' ? 'examinee-reg' : 'examinee-room';
  const initialSessionId = bundle.targetSession?.id || 'S01';
  const initialRoomCode = roomCode || '17108';
  const docTitle = initialMode === 'examinee-reg'
    ? 'ใบรายชื่อลงทะเบียนรับบัตรที่นั่งสอบ - ศูนย์สอบ มรภ.บุรีรัมย์'
    : 'ใบเซ็นชื่อผู้มีสิทธิเข้ารับการทดสอบ - ศูนย์สอบ มรภ.บุรีรัมย์';

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${docTitle}</title>
  <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      background: #e2e8f0;
      font-family: 'Sarabun', 'TH Sarabun New', sans-serif;
      color: #111827;
    }
    .standalone-toolbar {
      position: sticky;
      top: 0;
      z-index: 50;
      background: #ffffff;
      border-bottom: 1px solid #cbd5e1;
      padding: 10px 18px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
    }
    .toolbar-left { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .toolbar-title { font-size: 15px; font-weight: 700; color: #3B1F54; margin: 0; }
    .toolbar-controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .btn {
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 600;
      padding: 6px 12px;
      border-radius: 6px;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      color: #1e293b;
      cursor: pointer;
    }
    .btn-primary {
      background: #3B1F54;
      border-color: #3B1F54;
      color: #ffffff;
      font-weight: 700;
    }
    .form-select {
      font-family: inherit;
      font-size: 12.5px;
      padding: 5px 10px;
      height: 32px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      background: #ffffff;
      color: #0f172a;
    }
    .pdpa-toggle {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12.5px;
      font-weight: 600;
      color: #334155;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 5px 10px;
      height: 32px;
      cursor: pointer;
    }
    .export-a4-sheet-container {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 18px;
      padding: 20px 14px 36px;
    }
    .export-a4-page {
      width: 100%;
      max-width: 245mm;
      background: #ffffff;
      color: #111827;
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      padding: 14mm 12mm;
      font-size: 12.5px;
      line-height: 1.35;
    }
    .a4-doc-header { text-align: center; margin-bottom: 12px; }
    .a4-doc-title { margin: 0 0 4px; font-size: 19px; font-weight: 700; color: #000000; }
    .a4-doc-subtitle { margin: 0 0 6px; font-size: 13.5px; font-weight: 700; color: #111827; }
    .a4-meta-row { display: flex; justify-content: center; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 12px; color: #374151; line-height: 1.45; }
    .a4-accent-desk { color: #B45309; font-weight: 700; }
    .a4-accent-room { color: #15803D; font-weight: 700; }
    .a4-proctor-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 9px 14px; margin-bottom: 12px; font-size: 12.5px; color: #0f172a; }
    .a4-proctor-box-title { font-weight: 700; margin-bottom: 3px; }
    .a4-proctor-list { display: flex; flex-wrap: wrap; gap: 6px 24px; }
    .a4-proctor-dept { color: #64748b; font-weight: 400; font-size: 11.5px; }
    .a4-doc-table { width: 100%; border-collapse: collapse; font-size: 12px; color: #000000; }
    .a4-doc-table thead { display: table-header-group; }
    .a4-doc-table tr { page-break-inside: avoid; break-inside: avoid; }
    .a4-doc-table th, .a4-doc-table td { border: 1px solid #1e293b; padding: 5px 8px; line-height: 1.3; vertical-align: middle; }
    .a4-doc-table th { background: #f8fafc; font-weight: 700; text-align: center; white-space: nowrap; }
    .a4-nowrap { white-space: nowrap; }
    .a4-doc-table td.center { text-align: center; }
    .a4-doc-table td.mono { font-family: monospace; font-size: 11.5px; }
    .a4-doc-table td.seat-bold { font-weight: 700; font-size: 13px; }
    .a4-absent-text { color: #dc2626; font-weight: 700; }
    .a4-empty-cell { text-align: center; padding: 20px !important; color: #64748b; }
    .a4-doc-footer { margin-top: 14px; page-break-inside: avoid; break-inside: avoid; }
    .a4-footer-split { display: flex; justify-content: space-between; align-items: flex-end; gap: 18px; border-top: 1.5px solid #cbd5e1; padding-top: 12px; }
    .a4-summary-box { flex: 0 0 auto; background: transparent; border: none; border-radius: 0; padding: 2px 0; font-size: 12px; color: #0f172a; line-height: 1.75; min-width: 210px; }
    .a4-summary-line { white-space: nowrap; }
    .a4-blank-dots { letter-spacing: 0.5px; color: #334155; }
    .a4-signatures-grid { flex: 1; display: grid; gap: 12px; text-align: center; font-size: 11.5px; color: #111827; align-items: end; }
    .a4-signatures-grid.cols-2 { grid-template-columns: repeat(2, 1fr); }
    .a4-signatures-grid.cols-3 { grid-template-columns: repeat(3, 1fr); font-size: 11px; gap: 8px; }
    .a4-sig-line { margin-bottom: 4px; white-space: nowrap; }
    .a4-sig-name { font-weight: 600; line-height: 1.3; }
    .a4-sig-role { font-size: 11px; color: #475569; margin-top: 2px; font-weight: 600; }
    .empty-hint-box { display: none; background: #fff; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 32px 24px; text-align: center; color: #64748b; max-width: 600px; }
    @page { size: A4 portrait; margin: 8mm 10mm; }
    @media print {
      body { background: #ffffff; }
      .standalone-toolbar, .empty-hint-box { display: none !important; }
      .export-a4-sheet-container { padding: 0; gap: 0; }
      .export-a4-page { border: none !important; margin: 0 !important; padding: 6mm 8mm !important; max-width: none !important; page-break-after: always; break-after: page; }
      .export-a4-page.is-last-visible { page-break-after: avoid; break-after: avoid; }
      .a4-doc-table { font-size: 11px; }
      .a4-doc-table th, .a4-doc-table td { padding: 3.5px 5px; }
    }
  </style>
</head>
<body>
  <header class="standalone-toolbar">
    <div class="toolbar-left">
      <h1 class="toolbar-title" id="doc-bar-title">${initialMode === 'examinee-reg' ? 'ใบรายชื่อลงทะเบียนรับบัตรที่นั่งสอบ' : 'ใบเซ็นชื่อผู้มีสิทธิเข้ารับการทดสอบ'}</h1>
      <button type="button" class="btn ${initialMode === 'examinee-reg' ? 'btn-primary' : ''}" id="btn-mode-reg">ใบรับบัตรหน้าโต๊ะ (ลงทะเบียน)</button>
      <button type="button" class="btn ${initialMode === 'examinee-room' ? 'btn-primary' : ''}" id="btn-mode-room">ใบเซ็นชื่อในห้องสอบ</button>
    </div>
    <div class="toolbar-controls">
      <select id="sel-session" class="form-select" aria-label="เลือกรอบสอบ">
        ${bundle.sessions.map(s => {
          const sCnt = bundle.examinees.filter(e => String(e.sessionId || '').toUpperCase() === String(s.id).toUpperCase()).length;
          return `<option value="${s.id}" ${String(initialSessionId).toUpperCase() === String(s.id).toUpperCase() ? 'selected' : ''}>${s.name || s.id} (${sCnt} คน)</option>`;
        }).join('')}
      </select>
      <select id="sel-room" class="form-select" aria-label="เลือกห้องสอบ">
        <option value="all" ${initialRoomCode === 'all' ? 'selected' : ''}>ทุกห้องที่มีผู้เข้าสอบ</option>
        ${bundle.mergedRooms.map(rm => `<option value="${rm.code}" ${initialRoomCode === rm.code ? 'selected' : ''}>ห้อง ${rm.code} (โต๊ะที่ ${rm.roomNumber})</option>`).join('')}
      </select>
      <label class="pdpa-toggle">
        <input type="checkbox" id="chk-pdpa" ${maskPDPA ? 'checked' : ''}>
        <span>ซ่อน PDPA</span>
      </label>
      <button type="button" class="btn btn-primary" onclick="window.print()">สั่งพิมพ์ (Print A4)</button>
      <button type="button" class="btn" onclick="window.close()">ปิดหน้าต่าง</button>
    </div>
  </header>

  <main class="export-a4-sheet-container" id="sheets-container">
    <div class="empty-hint-box" id="empty-hint">ไม่พบข้อมูลผู้เข้าสอบในรอบ/ห้องที่เลือก</div>
    ${bundle.allPagesHtml}
  </main>

  <script>
    (function() {
      let curMode = ${JSON.stringify(initialMode)};
      const selSession = document.getElementById('sel-session');
      const selRoom = document.getElementById('sel-room');
      const chkPdpa = document.getElementById('chk-pdpa');
      const btnReg = document.getElementById('btn-mode-reg');
      const btnRoom = document.getElementById('btn-mode-room');
      const titleEl = document.getElementById('doc-bar-title');
      const emptyEl = document.getElementById('empty-hint');

      function applyFilter() {
        const sVal = String(selSession.value || '').toUpperCase();
        const rVal = String(selRoom.value || 'all');
        const pages = Array.from(document.querySelectorAll('.export-a4-page'));
        let visibleCount = 0;
        let lastVisible = null;
        pages.forEach(p => {
          p.classList.remove('is-last-visible');
          const pMode = p.getAttribute('data-mode');
          const pSess = String(p.getAttribute('data-session') || '').toUpperCase();
          const pRoom = String(p.getAttribute('data-room') || '');
          const hasRows = !p.querySelector('.a4-empty-cell');
          const matchRoom = rVal === 'all' ? hasRows : (pRoom === rVal);
          const show = (pMode === curMode) && (pSess === sVal) && matchRoom;
          p.style.display = show ? 'block' : 'none';
          if (show) {
            visibleCount++;
            lastVisible = p;
          }
        });
        if (lastVisible) lastVisible.classList.add('is-last-visible');
        if (emptyEl) emptyEl.style.display = visibleCount === 0 ? 'block' : 'none';
        btnReg.classList.toggle('btn-primary', curMode === 'examinee-reg');
        btnRoom.classList.toggle('btn-primary', curMode === 'examinee-room');
        titleEl.textContent = curMode === 'examinee-reg' ? 'ใบรายชื่อลงทะเบียนรับบัตรที่นั่งสอบ' : 'ใบเซ็นชื่อผู้มีสิทธิเข้ารับการทดสอบ';
      }

      function applyPdpa() {
        const mask = Boolean(chkPdpa.checked);
        document.querySelectorAll('[data-cid-full]').forEach(td => {
          td.textContent = mask ? td.getAttribute('data-cid-masked') : td.getAttribute('data-cid-full');
        });
      }

      btnReg.addEventListener('click', () => { curMode = 'examinee-reg'; applyFilter(); });
      btnRoom.addEventListener('click', () => { curMode = 'examinee-room'; applyFilter(); });
      selSession.addEventListener('change', applyFilter);
      selRoom.addEventListener('change', applyFilter);
      chkPdpa.addEventListener('change', applyPdpa);
      applyFilter();
      applyPdpa();
    })();
  </script>
</body>
</html>`;
}

export function openExamineeOfficialSheetsNewWindow({ mode = 'examinee-room', appState, sessionId = null, roomCode = '17108', maskPDPA = false }) {
  const html = buildExamineeOfficialSheetsStandaloneHtml({ mode, appState, sessionId, roomCode, maskPDPA });
  try {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const win = window.open(blobUrl, '_blank');
    if (!win || win.closed || typeof win.closed === 'undefined') {
      // Fallback: open inline preview if popup blocked
      return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}
