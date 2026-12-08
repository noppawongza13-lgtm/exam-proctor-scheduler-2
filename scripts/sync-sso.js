import pg from 'pg';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const { Pool } = pg;

const SSO_BASE_URL = 'https://sso.bru.ac.th';
const SSO_API_KEY = process.env.BRU_SSO_API_KEY || 'bru_qpBjMoQw8n8_wIBgDPUzp7zW3ks0Wyz6QoRZTGWxUlg';
const SSO_AUTH_USER = process.env.BRU_SSO_USER || '660112230048';
const SSO_AUTH_PASS = process.env.BRU_SSO_PASS || 'udkn#bA1';
const HEAD_ADMIN_IDS = new Set(['500284', '100114', '660112230048']);

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '1234',
  database: process.env.DB_NAME || 'etms'
});

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function cleanText(val) {
  return String(val || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
}

function cleanOptional(val) {
  const s = cleanText(val);
  return (!s || s === '-') ? '' : s;
}

function cleanEmail(val) {
  let s = cleanOptional(val);
  if (!s) return '';
  // Remove accidental leading Thai tone/vowel marks and internal spaces
  s = s.replace(/^[\u0E00-\u0E7F]+/, '').replace(/\s+/g, '');
  return s.includes('@') ? s : '';
}

function normalizeUnit(val) {
  const s = cleanText(val);
  if (!s || s === '-') return 'มหาวิทยาลัยราชภัฏบุรีรัมย์';
  return s.replace('สำนักงานส่งเสริมวิชาการและงานทะบียน', 'สำนักงานส่งเสริมวิชาการและงานทะเบียน');
}

function normalizePosition(val) {
  const s = cleanOptional(val);
  if (!s || s === 'ไม่ระบุ') return '';
  return s.replace('อารจารย์', 'อาจารย์');
}

function loadBruReferenceCsvMap() {
  const csvPath = path.join(__dirname, '..', 'data', 'bru_personnel_reference.csv');
  const map = new Map();
  if (!fs.existsSync(csvPath)) return map;

  const raw = fs.readFileSync(csvPath, 'utf8');
  const lines = raw.split(/\r?\n/).filter(Boolean);
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const id = cleanText(cols[1]);
    if (!id) continue;
    const isActive = cleanText(cols[10]) !== 'ปิดใช้งาน';
    const record = {
      id,
      nationalId: cleanOptional(cols[2]),
      fullName: cleanText(cols[3]),
      position: normalizePosition(cols[4]),
      unit: normalizeUnit(cols[5]),
      subUnit: cleanOptional(cols[6]),
      phone: cleanOptional(cols[7]),
      email: cleanEmail(cols[8]),
      systemRole: cleanText(cols[9]) === 'ผู้ดูแลระบบ' ? 'admin' : 'proctor',
      isActive
    };
    if (!map.has(id) || (!map.get(id).isActive && record.isActive)) {
      map.set(id, record);
    }
  }
  return map;
}

export function parseThaiName(fullName) {
  if (!fullName) return { title: '', firstName: '', lastName: '' };
  const raw = cleanText(fullName);

  const titles = [
    'ศาสตราจารย์ ดร.', 'ศาสตราจารย์',
    'รองศาสตราจารย์ ดร.', 'รองศาสตราจารย์',
    'ผู้ช่วยศาสตราจารย์ ดร.', 'ผู้ช่วยศาสตราจารย์',
    'อาจารย์ ดร.', 'อาจารย์',
    'ผศ.ดร.', 'รศ.ดร.', 'ศ.ดร.', 'ผศ.', 'รศ.', 'ศ.',
    'ว่าที่ร้อยตรีหญิง', 'ว่าที่ร้อยตรี', 'ว่าที่ ร.ต.หญิง', 'ว่าที่ร.ต.หญิง', 'ว่าที่ ร.ต.', 'ว่าที่ร.ต.',
    'จ.ส.ต.', 'ส.อ.',
    'นาย ดร.', 'นางสาว ดร.', 'นาง ดร.', 'ดร.',
    'นาย', 'นางสาว', 'น.ส.', 'นาง',
    'MISS', 'MRS.', 'MR.', 'Miss', 'Mrs.', 'Mr.', 'Ms.'
  ];

  let title = '';
  let rest = raw;

  for (const t of titles) {
    if (rest.startsWith(t)) {
      title = t;
      rest = rest.slice(t.length).trim();
      break;
    }
  }

  const parts = rest.split(/\s+/).filter(Boolean);
  const firstName = parts[0] || '';
  const lastName = parts.slice(1).join(' ') || '';

  return { title, firstName, lastName };
}

export function isRankOrAcademicTitle(title) {
  return /ศาสตราจารย์|รองศาสตราจารย์|ผู้ช่วยศาสตราจารย์|ผศ\.|รศ\.|ศ\.|อาจารย์|ดร\.|ว่าที่|จ\.ส\.ต\.|ส\.อ\./.test(String(title || ''));
}

export function resolvePersonNameParts(ssoFullName, csvFullName) {
  const ssoParsed = parseThaiName(ssoFullName);
  const csvParsed = csvFullName ? parseThaiName(csvFullName) : { title: '', firstName: '', lastName: '' };

  let title = '';
  if (isRankOrAcademicTitle(ssoParsed.title)) {
    title = ssoParsed.title;
  } else if (isRankOrAcademicTitle(csvParsed.title)) {
    title = csvParsed.title;
  } else {
    title = ssoParsed.title || csvParsed.title || '';
  }

  const firstName = ssoParsed.firstName || csvParsed.firstName || '';
  const lastName = ssoParsed.lastName || csvParsed.lastName || '';
  return { title, firstName, lastName };
}

const VERIFIED_BRU_MASTER_DEPTS = {
  '61': 'สำนักวิทยบริการและเทคโนโลยีสารสนเทศ',
  '79': 'คณะครุศาสตร์',
  '1': 'สำนักงานอธิการบดี',
  '40': 'สำนักงานอธิการบดี',
  '76': 'สำนักงานส่งเสริมวิชาการและงานทะเบียน'
};

const VERIFIED_BRU_SUB_DEPTS = {
  '12': 'กองการบริหารงานบุคคล',
  '66': 'ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต',
  '86': 'โรงเรียนสาธิต',
  '271': 'งานวิเทศสัมพันธ์'
};

function classifyPerson(p, title, explicitPos = '') {
  const pos = normalizePosition(explicitPos);
  const staffTypeNum = p.stafftype !== null && p.stafftype !== undefined ? Number(p.stafftype) : null;
  const academicRegex = /ศ\.|รศ\.|ผศ\.|ศาสตราจารย์|รองศาสตราจารย์|ผู้ช่วยศาสตราจารย์|อาจารย์|^ครู/;
  const hasAcademicPos = pos ? academicRegex.test(pos) : false;
  const hasExplicitStaffPos = Boolean(pos) && !hasAcademicPos;
  const hasAcademicTitle = academicRegex.test(title);
  const isAcademicStaffType = [1, 4, 6, 8, 9].includes(staffTypeNum);

  const isFaculty = (hasExplicitStaffPos && !hasAcademicTitle)
    ? false
    : (hasAcademicPos || hasAcademicTitle || isAcademicStaffType);
  const proctorType = isFaculty ? 'faculty' : 'staff';
  const level = isFaculty ? 'chief' : 'assistant';

  // Prefer higher/more specific academic rank from SSO title when available
  let finalPosition = pos || (isFaculty ? 'อาจารย์' : 'เจ้าหน้าที่');
  if (/รองศาสตราจารย์|รศ\./.test(title)) {
    finalPosition = 'รองศาสตราจารย์';
  } else if (/ผู้ช่วยศาสตราจารย์|ผศ\./.test(title)) {
    finalPosition = 'ผู้ช่วยศาสตราจารย์';
  } else if (/ศาสตราจารย์|ศ\./.test(title)) {
    finalPosition = 'ศาสตราจารย์';
  } else if (/อาจารย์/.test(title) && (!pos || pos === 'ไม่ระบุ' || hasExplicitStaffPos)) {
    finalPosition = 'อาจารย์';
  }

  let seniorityRank = 4;
  if (/ศ\.|รศ\.|ผศ\.|ศาสตราจารย์|รองศาสตราจารย์|ผู้ช่วยศาสตราจารย์/.test(finalPosition) || /ศ\.|รศ\.|ผศ\.|ศาสตราจารย์|รองศาสตราจารย์|ผู้ช่วยศาสตราจารย์/.test(title)) {
    seniorityRank = 8;
  } else if (isFaculty) {
    seniorityRank = 7;
  } else if (/ผู้อำนวยการ|หัวหน้าสำนักงาน/.test(finalPosition)) {
    seniorityRank = 6;
  }
  return { proctorType, level, position: finalPosition, seniorityRank };
}

export async function syncAllPersonnel() {
  console.log('🔄 [SSO Sync] Starting BRU SSO Personnel Sync...');

  // 1. Authenticate to obtain Bearer token
  console.log('🔑 Authenticating with BRU SSO...');
  const loginRes = await fetch(`${SSO_BASE_URL}/api/login`, {
    method: 'POST',
    headers: {
      'X-API-Key': SSO_API_KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      username: SSO_AUTH_USER,
      password: SSO_AUTH_PASS
    })
  });

  if (!loginRes.ok) {
    throw new Error(`SSO Login failed: ${loginRes.status} ${loginRes.statusText}`);
  }

  const loginData = await loginRes.json();
  const token = loginData.token;
  console.log('✅ Authenticated successfully with BRU SSO!');

  // 2. Fetch all users using pagination
  console.log('📥 Fetching personnel records from BRU SSO (/api/users)...');
  let offset = 0;
  const limit = 200;
  const allPersonnel = [];

  while (true) {
    const res = await fetch(`${SSO_BASE_URL}/api/users?limit=${limit}&offset=${offset}`, {
      headers: {
        'X-API-Key': SSO_API_KEY,
        'Authorization': `Bearer ${token}`
      }
    });

    if (!res.ok) {
      throw new Error(`Failed to fetch users at offset ${offset}: ${res.status}`);
    }

    const json = await res.json();
    const batch = json.data || [];
    if (batch.length === 0) break;

    allPersonnel.push(...batch);
    offset += batch.length;
    console.log(`  - Fetched ${allPersonnel.length} records so far...`);
    if (batch.length < limit) break;
  }

  // Deduplicate live SSO users by userlogin so we mirror exact unique SSO accounts
  const uniqueSsoMap = new Map();
  for (const p of allPersonnel) {
    const id = cleanText(p.userlogin);
    if (!id) continue;
    if (!uniqueSsoMap.has(id)) {
      uniqueSsoMap.set(id, p);
    }
  }
  const uniquePersonnel = [...uniqueSsoMap.values()];
  console.log(`🎉 Total fetched: ${allPersonnel.length} rows (${uniquePersonnel.length} unique real BRU SSO accounts)`);

  // Load BRU CSV enrichment map (ONLY applied to personnel who exist in real BRU SSO)
  const csvMap = loadBruReferenceCsvMap();
  console.log(`📄 Loaded CSV reference map: ${csvMap.size} rows (filtering strictly to ${uniquePersonnel.length} SSO accounts)`);

  // Derive verified SSO departmentId -> name dictionaries from matched CSV records
  const masterFreq = new Map();
  const subFreq = new Map();
  for (const p of uniquePersonnel) {
    const id = cleanText(p.userlogin);
    const csv = csvMap.get(id);
    if (!csv) continue;
    const rawDeptId = p.departmentid ? String(p.departmentid).trim() : '';
    const rawMasterId = p.masterdepartmentid ? String(p.masterdepartmentid).trim() : rawDeptId;
    if (rawMasterId && csv.unit && csv.unit !== 'มหาวิทยาลัยราชภัฏบุรีรัมย์') {
      if (!masterFreq.has(rawMasterId)) masterFreq.set(rawMasterId, new Map());
      masterFreq.get(rawMasterId).set(csv.unit, (masterFreq.get(rawMasterId).get(csv.unit) || 0) + 1);
    }
    if (rawDeptId && csv.subUnit) {
      if (!subFreq.has(rawDeptId)) subFreq.set(rawDeptId, new Map());
      subFreq.get(rawDeptId).set(csv.subUnit, (subFreq.get(rawDeptId).get(csv.subUnit) || 0) + 1);
    }
  }
  const inferredMasterDepts = { ...VERIFIED_BRU_MASTER_DEPTS };
  for (const [k, freq] of masterFreq) {
    if (!inferredMasterDepts[k]) {
      const top = [...freq.entries()].sort((a, b) => b[1] - a[1])[0];
      if (top) inferredMasterDepts[k] = top[0];
    }
  }
  const inferredSubDepts = { ...VERIFIED_BRU_SUB_DEPTS };
  for (const [k, freq] of subFreq) {
    if (!inferredSubDepts[k]) {
      const top = [...freq.entries()].sort((a, b) => b[1] - a[1])[0];
      if (top) inferredSubDepts[k] = top[0];
    }
  }

  // 3. Upsert real SSO personnel into PostgreSQL 'master_personnel' (remove non-SSO stale/seed rows)
  const client = await pool.connect();
  let inserted = 0;
  let updated = 0;
  let removedNonSso = 0;

  try {
    await client.query('BEGIN');

    // Load existing overrides (systemRole, custom UI edits via _manualRoleEdited)
    const existingRes = await client.query('SELECT id, unit, sub_unit, position, email, phone, raw_data FROM master_personnel');
    const existingMap = new Map();
    const ssoIdSet = new Set(uniqueSsoMap.keys());
    const idsToDelete = [];
    for (const row of existingRes.rows) {
      const rid = String(row.id);
      if (!ssoIdSet.has(rid)) {
        idsToDelete.push(rid);
      } else {
        existingMap.set(rid, row);
      }
    }

    if (idsToDelete.length > 0) {
      await client.query('DELETE FROM master_personnel WHERE id = ANY($1::text[])', [idsToDelete]);
      removedNonSso = idsToDelete.length;
      console.log(`🧹 Removed ${removedNonSso} non-SSO records from master_personnel`);
    }

    for (const p of uniquePersonnel) {
      const id = cleanText(p.userlogin);
      if (!id) continue;

      const csv = csvMap.get(id) || null;
      const { title, firstName, lastName } = resolvePersonNameParts(p.full_name, csv ? csv.fullName : '');
      const { proctorType, level, position: classifiedPos, seniorityRank } = classifyPerson(p, title, csv ? csv.position : '');
      const existing = existingMap.get(id);
      const existingRaw = (existing && existing.raw_data && typeof existing.raw_data === 'object') ? existing.raw_data : {};
      const isManualEdit = Boolean(existingRaw._manualRoleEdited);

      const ssoPhone = cleanOptional(p.phone);
      const existingPhone = (existing && existing.phone && existing.phone !== '081-000-0000') ? cleanOptional(existing.phone) : '';
      const phone = (isManualEdit && existingPhone) ? existingPhone : ((csv && csv.phone) || ssoPhone || existingPhone);

      const ssoEmail = cleanEmail(p.email);
      const existingEmail = existing ? cleanEmail(existing.email) : '';
      const isSyntheticExisting = existingEmail === `${id}@bru.ac.th`;
      const email = (isManualEdit && existingEmail && !isSyntheticExisting)
        ? existingEmail
        : ((csv && csv.email) || ssoEmail || (existingEmail && !isSyntheticExisting ? existingEmail : ''));

      const rawDeptId = p.departmentid ? String(p.departmentid).trim() : '';
      const rawMasterDeptId = p.masterdepartmentid ? String(p.masterdepartmentid).trim() : rawDeptId;
      const deptId = rawDeptId ? `Dept-${rawDeptId}` : 'ทั่วไป';
      const masterDeptId = rawMasterDeptId ? `Dept-${rawMasterDeptId}` : deptId;

      const mappedUnit = (csv && csv.unit) || inferredMasterDepts[rawMasterDeptId] || 'มหาวิทยาลัยราชภัฏบุรีรัมย์';
      const mappedSubUnit = csv
        ? csv.subUnit
        : (inferredSubDepts[rawDeptId] || '');

      const unitVal = (isManualEdit && existing && existing.unit && existing.unit !== 'มหาวิทยาลัยราชภัฏบุรีรัมย์') ? existing.unit : mappedUnit;
      const subUnitVal = (isManualEdit && existing && existing.sub_unit !== undefined && !String(existing.sub_unit).startsWith('Dept-')) ? existing.sub_unit : mappedSubUnit;
      const finalPosition = (isManualEdit && existing && existing.position) ? existing.position : classifiedPos;

      const mergedRaw = {
        ...existingRaw,
        ...p,
        id,
        nationalId: (isManualEdit && existingRaw.nationalId) ? existingRaw.nationalId : ((csv && csv.nationalId) || existingRaw.nationalId || ''),
        academicTitle: title,
        firstName,
        lastName,
        unit: unitVal,
        subUnit: subUnitVal,
        email,
        phone,
        proctorType: (isManualEdit && (existingRaw.proctorType === 'faculty' || existingRaw.proctorType === 'staff')) ? existingRaw.proctorType : proctorType,
        level: (isManualEdit && (existingRaw.level === 'chief' || existingRaw.level === 'assistant')) ? existingRaw.level : level,
        seniorityRank,
        position: finalPosition,
        systemRole: HEAD_ADMIN_IDS.has(id) ? 'head_admin' : (existingRaw.systemRole || (csv && csv.systemRole) || 'proctor'),
        isActive: isManualEdit
          ? (existingRaw.isActive !== undefined ? Boolean(existingRaw.isActive) : true)
          : (csv ? csv.isActive : (existingRaw.isActive !== undefined ? Boolean(existingRaw.isActive) : true))
      };

      const isNew = !existing;

      await client.query(
        `INSERT INTO master_personnel (
          id, academic_title, first_name, last_name, department, unit, sub_unit,
          email, phone, position, raw_data, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
        ON CONFLICT (id) DO UPDATE SET
          academic_title = EXCLUDED.academic_title,
          first_name = EXCLUDED.first_name,
          last_name = EXCLUDED.last_name,
          department = EXCLUDED.department,
          unit = EXCLUDED.unit,
          sub_unit = EXCLUDED.sub_unit,
          email = EXCLUDED.email,
          phone = EXCLUDED.phone,
          position = EXCLUDED.position,
          raw_data = EXCLUDED.raw_data,
          updated_at = NOW();`,
        [
          id,
          title,
          firstName,
          lastName,
          unitVal || masterDeptId,
          unitVal,
          subUnitVal,
          email,
          phone,
          finalPosition,
          JSON.stringify(mergedRaw)
        ]
      );

      if (isNew) inserted++;
      else updated++;
    }

    await client.query('COMMIT');
    console.log(`✅ Master Personnel Sync Complete! Unique SSO: ${uniquePersonnel.length}, Newly Added: ${inserted}, Updated: ${updated}, Removed Non-SSO: ${removedNonSso}`);

    const totalMasterInDb = await syncMasterStaffIntoAppState(client);

    return {
      totalFetched: allPersonnel.length,
      uniqueSsoCount: uniquePersonnel.length,
      inserted,
      updated,
      removedNonSso,
      totalMasterInDb
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function syncMasterStaffIntoAppState(client) {
  const allMasterRes = await client.query('SELECT * FROM master_personnel ORDER BY id ASC');
  const mappedMaster = allMasterRes.rows.map(r => {
    const raw = (r.raw_data && typeof r.raw_data === 'object') ? r.raw_data : {};
    const isFaculty = raw.proctorType === 'faculty';
    return {
      id: r.id,
      nationalId: raw.nationalId || '',
      academicTitle: r.academic_title || '',
      firstName: r.first_name || '',
      lastName: r.last_name || '',
      fullName: `${r.academic_title ? r.academic_title + ' ' : ''}${r.first_name || ''} ${r.last_name || ''}`.trim(),
      proctorType: isFaculty ? 'faculty' : 'staff',
      level: raw.level || (isFaculty ? 'chief' : 'assistant'),
      seniorityRank: Number(raw.seniorityRank) || (isFaculty ? 7 : 4),
      department: r.unit || r.department || 'มหาวิทยาลัยราชภัฏบุรีรัมย์',
      unit: r.unit || 'มหาวิทยาลัยราชภัฏบุรีรัมย์',
      subUnit: r.sub_unit || '',
      email: r.email || '',
      phone: r.phone || '',
      position: r.position || (isFaculty ? 'อาจารย์' : 'เจ้าหน้าที่'),
      systemRole: HEAD_ADMIN_IDS.has(String(r.id)) ? 'head_admin' : (raw.systemRole || 'proctor'),
      isActive: raw.isActive !== undefined ? Boolean(raw.isActive) : true
    };
  });

  const stateRes = await client.query("SELECT state_data FROM app_state WHERE id = 'current'");
  if (stateRes.rows.length > 0) {
    const stateObj = stateRes.rows[0].state_data;
    stateObj.masterStaff = mappedMaster;
    stateObj.updatedAt = Date.now();
    await client.query("UPDATE app_state SET state_data = $1, updated_at = $2 WHERE id = 'current'", [
      JSON.stringify(stateObj),
      stateObj.updatedAt
    ]);
    const statePath = path.join(__dirname, '..', 'data', 'shared_state.json');
    fs.writeFileSync(statePath, JSON.stringify(stateObj, null, 2), 'utf8');
    console.log(`✅ Synced ${mappedMaster.length} masterStaff (kept ${stateObj.proctors?.length || 0} active proctors intact)!`);
  }
  return allMasterRes.rowCount;
}

/**
 * Restore academic titles/ranks & doctorates directly from stored SSO `raw_data.full_name`
 * across `master_personnel`, `app_state.masterStaff`, and `data/shared_state.json`.
 */
export async function restoreTitlesFromStoredSso() {
  const csvMap = loadBruReferenceCsvMap();
  const client = await pool.connect();
  let updated = 0;

  try {
    await client.query('BEGIN');
    const res = await client.query('SELECT * FROM master_personnel ORDER BY id ASC');

    for (const row of res.rows) {
      const raw = (row.raw_data && typeof row.raw_data === 'object') ? row.raw_data : {};
      const csv = csvMap.get(row.id) || null;
      const ssoFullName = raw.full_name || `${row.academic_title ? row.academic_title + ' ' : ''}${row.first_name || ''} ${row.last_name || ''}`.trim();
      const { title, firstName, lastName } = resolvePersonNameParts(ssoFullName, csv ? csv.fullName : '');
      const { proctorType, level, position: classifiedPos, seniorityRank } = classifyPerson(raw, title, csv ? csv.position : (row.position || ''));

      const isManualEdit = Boolean(raw._manualRoleEdited);
      const nextPos = (isManualEdit && row.position) ? row.position : classifiedPos;
      const nextProctorType = (isManualEdit && (raw.proctorType === 'faculty' || raw.proctorType === 'staff')) ? raw.proctorType : proctorType;
      const nextLevel = (isManualEdit && (raw.level === 'chief' || raw.level === 'assistant')) ? raw.level : level;
      const nextFullName = `${title ? title + ' ' : ''}${firstName} ${lastName}`.trim();

      const nextRaw = {
        ...raw,
        academicTitle: title,
        firstName,
        lastName,
        fullName: nextFullName,
        proctorType: nextProctorType,
        level: nextLevel,
        seniorityRank,
        position: nextPos,
        systemRole: HEAD_ADMIN_IDS.has(String(row.id)) ? 'head_admin' : (raw.systemRole || 'proctor')
      };

      const changed = (row.academic_title || '') !== title ||
        (row.first_name || '') !== firstName ||
        (row.last_name || '') !== lastName ||
        (row.position || '') !== nextPos ||
        raw.academicTitle !== title ||
        raw.systemRole !== nextRaw.systemRole;

      if (changed) {
        await client.query(
          `UPDATE master_personnel
           SET academic_title = $2,
               first_name = $3,
               last_name = $4,
               position = $5,
               raw_data = $6,
               updated_at = NOW()
           WHERE id = $1`,
          [row.id, title, firstName, lastName, nextPos, JSON.stringify(nextRaw)]
        );
        updated++;
      }
    }

    await client.query('COMMIT');
    const totalMasterInDb = await syncMasterStaffIntoAppState(client);
    return { totalMasterInDb, updatedTitlesCount: updated };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Run directly if called from CLI
if (process.argv[1] && process.argv[1].endsWith('sync-sso.js')) {
  const restoreOnly = process.argv.includes('--restore-titles');
  const task = restoreOnly ? restoreTitlesFromStoredSso() : syncAllPersonnel();
  task
    .then(res => {
      console.log('Result:', res);
      pool.end();
      process.exit(0);
    })
    .catch(err => {
      console.error('❌ Sync failed:', err);
      pool.end();
      process.exit(1);
    });
}
