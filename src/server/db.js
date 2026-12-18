import pg from 'pg';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ensureTelegramTables } from './telegram.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const { Pool } = pg;

// PostgreSQL Connection Pool Config
const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '1234',
  database: process.env.DB_NAME || 'etms',
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 3000
};

export const pool = new Pool(dbConfig);

let isPostgresHealthy = false;

// Test connection on startup
async function checkConnection() {
  try {
    const client = await pool.connect();
    isPostgresHealthy = true;
    client.release();
    await ensureTelegramTables(pool).catch(() => {});
    console.log('🐘 [PostgreSQL] Connected to database "etms" successfully!');
  } catch (err) {
    isPostgresHealthy = false;
    console.warn('⚠️ [PostgreSQL] Database not reachable, using fallback to JSON file. Error:', err.message);
  }
}

checkConnection();

const VERIFIED_BRU_MASTER_DEPTS = {
  '61': 'สำนักวิทยบริการและเทคโนโลยีสารสนเทศ',
  '79': 'คณะครุศาสตร์',
  '1': 'สำนักงานอธิการบดี',
  '40': 'สำนักงานอธิการบดี',
  '76': 'สำนักงานส่งเสริมวิชาการและงานทะเบียน'
};

const HEAD_ADMIN_IDS = new Set(['500284', '100114', '660112230048']);

const VERIFIED_BRU_SUB_DEPTS = {
  '12': 'กองการบริหารงานบุคคล',
  '66': 'ศูนย์คอมพิวเตอร์และอินเทอร์เน็ต',
  '86': 'โรงเรียนสาธิต',
  '271': 'งานวิเทศสัมพันธ์'
};

/**
 * Map a row from master_personnel table to frontend staff model
 */
export function mapMasterPersonnelRow(r) {
  const raw = (r.raw_data && typeof r.raw_data === 'object') ? r.raw_data : {};
  const title = r.academic_title || raw.academicTitle || '';
  const pos = (r.position || raw.position || '').replace('อารจารย์', 'อาจารย์');
  const staffTypeNum = raw.stafftype !== null && raw.stafftype !== undefined ? Number(raw.stafftype) : null;
  const academicRegex = /ศ\.|รศ\.|ผศ\.|ศาสตราจารย์|รองศาสตราจารย์|ผู้ช่วยศาสตราจารย์|อาจารย์|^ครู/;
  const hasExplicitStaffPos = Boolean(pos && !['สายวิชาการ', 'สายสนับสนุน', 'ไม่ระบุ'].includes(pos) && !academicRegex.test(pos));
  const isFacultyByTitle = academicRegex.test(title);
  const isFacultyByType = [1, 4, 6, 8, 9].includes(staffTypeNum);
  const isFacultyByRaw = raw.proctorType === 'faculty' || raw.proctorType === 'อาจารย์' || academicRegex.test(pos) || pos === 'สายวิชาการ';
  const proctorType = (raw.proctorType === 'faculty' || raw.proctorType === 'staff')
    ? raw.proctorType
    : (hasExplicitStaffPos ? 'staff' : ((isFacultyByRaw || isFacultyByTitle || isFacultyByType) ? 'faculty' : 'staff'));
  const level = (raw.level === 'chief' || raw.level === 'assistant')
    ? raw.level
    : (proctorType === 'faculty' ? 'chief' : 'assistant');
  const cleanPhone = (r.phone === '081-000-0000' || r.phone === '-') ? '' : (r.phone || raw.phone || '');
  const rawDeptId = raw.departmentid ? String(raw.departmentid).trim() : '';
  const rawMasterDeptId = raw.masterdepartmentid ? String(raw.masterdepartmentid).trim() : rawDeptId;
  const unitFallback = VERIFIED_BRU_MASTER_DEPTS[rawMasterDeptId] || 'มหาวิทยาลัยราชภัฏบุรีรัมย์';
  const resolvedUnit = (r.unit && r.unit !== 'มหาวิทยาลัยราชภัฏบุรีรัมย์')
    ? String(r.unit).replace('สำนักงานส่งเสริมวิชาการและงานทะบียน', 'สำนักงานส่งเสริมวิชาการและงานทะเบียน')
    : (raw.unit && raw.unit !== 'มหาวิทยาลัยราชภัฏบุรีรัมย์' ? raw.unit : unitFallback);
  const hasDbSub = r.sub_unit !== undefined && r.sub_unit !== null && !String(r.sub_unit).startsWith('Dept-');
  const rawSub = hasDbSub ? (r.sub_unit === '-' ? '' : r.sub_unit) : (raw.subUnit || '');
  const resolvedSubUnit = hasDbSub
    ? rawSub
    : (VERIFIED_BRU_SUB_DEPTS[rawDeptId] || (VERIFIED_BRU_MASTER_DEPTS[rawMasterDeptId] && rawDeptId === rawMasterDeptId ? '' : rawSub));

  return {
    id: r.id,
    nationalId: raw.nationalId || '',
    academicTitle: title,
    firstName: r.first_name || raw.firstName || '',
    lastName: r.last_name || raw.lastName || '',
    fullName: `${title ? title + ' ' : ''}${r.first_name || ''} ${r.last_name || ''}`.trim(),
    department: r.department || raw.department || resolvedUnit,
    unit: resolvedUnit,
    subUnit: resolvedSubUnit,
    email: (r.email !== undefined && r.email !== null) ? r.email : (raw.email || ''),
    phone: cleanPhone,
    position: pos && !['สายวิชาการ', 'สายสนับสนุน'].includes(pos) ? pos : (proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่'),
    proctorType,
    level,
    seniorityRank: Number(raw.seniorityRank) || (proctorType === 'faculty' ? 7 : 4),
    systemRole: HEAD_ADMIN_IDS.has(String(r.id)) ? 'head_admin' : (raw.systemRole || 'proctor'),
    isActive: raw.isActive !== undefined ? Boolean(raw.isActive) : true,
    projectQuota: raw.projectQuota !== undefined ? Number(raw.projectQuota) : 6,
    dailyQuota: raw.dailyQuota !== undefined ? Number(raw.dailyQuota) : 2,
    maxHours: raw.maxHours !== undefined ? Number(raw.maxHours) : 18,
    availableDates: Array.isArray(raw.availableDates) ? raw.availableDates : ['2026-03-27', '2026-03-28', '2026-03-29']
  };
}

/**
 * Upsert a single master personnel record into PostgreSQL
 */
export async function upsertMasterPersonnel(staff) {
  if (!isPostgresHealthy || !staff || !staff.id) return false;
  const resolvedRole = HEAD_ADMIN_IDS.has(String(staff.id)) ? 'head_admin' : (staff.systemRole || 'proctor');
  const mergedRaw = {
    ...staff,
    systemRole: resolvedRole,
    _manualRoleEdited: true
  };
  await pool.query(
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
      String(staff.id),
      staff.academicTitle || '',
      staff.firstName || '',
      staff.lastName || '',
      staff.unit || staff.department || 'มหาวิทยาลัยราชภัฏบุรีรัมย์',
      staff.unit || staff.department || 'มหาวิทยาลัยราชภัฏบุรีรัมย์',
      staff.subUnit || '',
      staff.email || '',
      staff.phone || '',
      staff.position || (staff.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่'),
      JSON.stringify(mergedRaw)
    ]
  );
  return true;
}

/**
 * Delete a single master personnel record from PostgreSQL
 */
export async function deleteMasterPersonnel(id) {
  if (!isPostgresHealthy || !id) return false;
  await pool.query('DELETE FROM master_personnel WHERE id = $1', [String(id)]);
  return true;
}

export async function getAppStateUpdatedAt() {
  if (!isPostgresHealthy) return 0;
  try {
    const res = await pool.query("SELECT updated_at FROM app_state WHERE id = 'current';");
    if (res.rows.length > 0 && res.rows[0].updated_at != null) {
      return Number(res.rows[0].updated_at) || 0;
    }
  } catch (e) {}
  return 0;
}

/**
 * Get the current app state from PostgreSQL or fallback to file
 */
export async function getAppState(fallbackFilePath) {
  if (isPostgresHealthy) {
    try {
      const res = await pool.query("SELECT state_data, updated_at FROM app_state WHERE id = 'current';");
      if (res.rows.length > 0) {
        const state = res.rows[0].state_data;
        state.updatedAt = Number(res.rows[0].updated_at);
        state._source = 'postgresql';

        // Always attach masterStaff from master_personnel table
        try {
          const masterRes = await pool.query('SELECT * FROM master_personnel ORDER BY id ASC');
          if (masterRes.rows.length > 0) {
            state.masterStaff = masterRes.rows.map(mapMasterPersonnelRow);
          }
        } catch (e) {}

        return state;
      }
    } catch (err) {
      console.error('⚠️ [PostgreSQL] Error reading app_state, falling back to JSON:', err.message);
    }
  }

  // Fallback to shared_state.json
  if (fs.existsSync(fallbackFilePath)) {
    const content = fs.readFileSync(fallbackFilePath, 'utf8');
    const state = JSON.parse(content);
    state._source = 'json_file';
    return state;
  }

  return null;
}

/**
 * Save app state to PostgreSQL AND JSON file (dual-write for safety)
 */
export async function saveAppState(stateObj, fallbackFilePath) {
  const updatedAt = stateObj.updatedAt || Date.now();
  stateObj.updatedAt = updatedAt;

  // Preserve existing masterStaff if client did not send it
  if (!stateObj.masterStaff || stateObj.masterStaff.length === 0) {
    try {
      if (isPostgresHealthy) {
        const masterRes = await pool.query('SELECT * FROM master_personnel ORDER BY id ASC');
        if (masterRes.rows.length > 0) {
          stateObj.masterStaff = masterRes.rows.map(mapMasterPersonnelRow);
        }
      }
    } catch (e) {}
  }

  // 1. Dual-write to local JSON backup file first
  try {
    fs.writeFileSync(fallbackFilePath, JSON.stringify(stateObj, null, 2), 'utf8');
  } catch (err) {
    console.error('❌ Failed writing JSON fallback:', err.message);
  }

  // 2. Write to PostgreSQL
  if (isPostgresHealthy) {
    try {
      await pool.query(
        `INSERT INTO app_state (id, state_data, updated_at)
         VALUES ('current', $1, $2)
         ON CONFLICT (id) DO UPDATE SET state_data = $1, updated_at = $2;`,
        [JSON.stringify(stateObj), updatedAt]
      );

      // Async sync normalized tables in background
      syncNormalizedEntities(stateObj).catch(err => {
        console.warn('⚠️ Background sync to normalized tables warning:', err.message);
      });

      return { success: true, source: 'postgresql' };
    } catch (err) {
      console.error('⚠️ [PostgreSQL] Error writing state to PostgreSQL:', err.message);
      return { success: true, source: 'json_file_fallback', warning: err.message };
    }
  }

  return { success: true, source: 'json_file' };
}

/**
 * Background sync into individual relational tables (proctors, rooms, sessions, assignments)
 */
async function syncNormalizedEntities(state) {
  if (!isPostgresHealthy) return;

  // 1. Sync proctors
  if (Array.isArray(state.proctors) && state.proctors.length > 0) {
    const activeIds = [];
    for (const p of state.proctors) {
      if (!p || !p.id) continue;
      activeIds.push(String(p.id));
      await pool.query(
        `INSERT INTO proctors (
          id, academic_title, first_name, last_name, proctor_type, level,
          seniority_rank, department, unit, sub_unit, email, phone,
          project_quota, daily_quota, max_hours, is_active, position, system_role, raw_data, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, NOW())
        ON CONFLICT (id) DO UPDATE SET
          academic_title = EXCLUDED.academic_title,
          first_name = EXCLUDED.first_name,
          last_name = EXCLUDED.last_name,
          proctor_type = EXCLUDED.proctor_type,
          level = EXCLUDED.level,
          seniority_rank = EXCLUDED.seniority_rank,
          department = EXCLUDED.department,
          unit = EXCLUDED.unit,
          sub_unit = EXCLUDED.sub_unit,
          email = EXCLUDED.email,
          phone = EXCLUDED.phone,
          project_quota = EXCLUDED.project_quota,
          daily_quota = EXCLUDED.daily_quota,
          max_hours = EXCLUDED.max_hours,
          is_active = EXCLUDED.is_active,
          position = EXCLUDED.position,
          system_role = EXCLUDED.system_role,
          raw_data = EXCLUDED.raw_data,
          updated_at = NOW();`,
        [
          p.id, p.academicTitle || '', p.firstName || '', p.lastName || '', p.proctorType || '', p.level || '',
          p.seniorityRank ?? 99, p.department || '', p.unit || '', p.subUnit || '', p.email || '', p.phone || '',
          p.projectQuota ?? 6, p.dailyQuota ?? 2, p.maxHours ?? 8, p.isActive !== false, p.position || '', p.systemRole || 'proctor',
          JSON.stringify(p)
        ]
      );
    }
    if (activeIds.length > 0) {
      await pool.query('DELETE FROM proctors WHERE NOT (id = ANY($1::text[]))', [activeIds]);
    }
  }

  // 2. Sync rooms
  if (Array.isArray(state.rooms) && state.rooms.length > 0) {
    for (const r of state.rooms) {
      if (!r || !r.id) continue;
      await pool.query(
        `INSERT INTO rooms (
          id, room_number, room_code, official_name, name, building, floor,
          capacity, seat_start, seat_end, room_type, is_active, raw_data
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        ON CONFLICT (id) DO UPDATE SET
          room_number = EXCLUDED.room_number,
          room_code = EXCLUDED.room_code,
          official_name = EXCLUDED.official_name,
          name = EXCLUDED.name,
          building = EXCLUDED.building,
          floor = EXCLUDED.floor,
          capacity = EXCLUDED.capacity,
          seat_start = EXCLUDED.seat_start,
          seat_end = EXCLUDED.seat_end,
          room_type = EXCLUDED.room_type,
          is_active = EXCLUDED.is_active,
          raw_data = EXCLUDED.raw_data;`,
        [
          r.id, r.roomNumber != null ? String(r.roomNumber) : '', r.roomCode || r.code || '',
          r.officialName || '', r.name || '', r.building || '', r.floor ?? 1,
          r.capacity ?? 0, r.seatStart ?? 1, r.seatEnd ?? (r.capacity ?? 0),
          r.roomType || '', r.isActive !== false, JSON.stringify(r)
        ]
      );
    }
  }

  // 3. Sync sessions
  if (Array.isArray(state.sessions) && state.sessions.length > 0) {
    for (const s of state.sessions) {
      if (!s || !s.id) continue;
      await pool.query(
        `INSERT INTO sessions (
          id, name, date, start_time, end_time, total_examinees, organization, raw_data
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          date = EXCLUDED.date,
          start_time = EXCLUDED.start_time,
          end_time = EXCLUDED.end_time,
          total_examinees = EXCLUDED.total_examinees,
          organization = EXCLUDED.organization,
          raw_data = EXCLUDED.raw_data;`,
        [
          s.id, s.name || s.id, s.date || '', s.startTime || '', s.endTime || '',
          s.totalExaminees ?? 0, s.organization || '', JSON.stringify(s)
        ]
      );
    }
  }

  // 4. Sync assignments
  if (Array.isArray(state.assignments)) {
    const proctorSet = new Set((state.proctors || []).map(p => String(p.id)));
    const sessionSet = new Set((state.sessions || []).map(s => String(s.id)));
    const roomSet = new Set((state.rooms || []).map(r => String(r.id)));
    const assignIds = [];
    for (const a of state.assignments) {
      if (!a || !a.id) continue;
      const pid = a.proctorId && proctorSet.has(String(a.proctorId)) ? a.proctorId : null;
      const sid = a.sessionId && sessionSet.has(String(a.sessionId)) ? a.sessionId : null;
      const rid = a.roomId && roomSet.has(String(a.roomId)) ? a.roomId : null;
      assignIds.push(String(a.id));
      await pool.query(
        `INSERT INTO assignments (
          id, allocation_id, session_id, room_id, proctor_id, role, order_index, status, raw_data
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT (id) DO UPDATE SET
          allocation_id = EXCLUDED.allocation_id,
          session_id = EXCLUDED.session_id,
          room_id = EXCLUDED.room_id,
          proctor_id = EXCLUDED.proctor_id,
          role = EXCLUDED.role,
          order_index = EXCLUDED.order_index,
          status = EXCLUDED.status,
          raw_data = EXCLUDED.raw_data;`,
        [
          String(a.id), a.allocationId || '', sid, rid, pid,
          a.role || '', a.orderIndex ?? 1, a.status || 'draft', JSON.stringify(a)
        ]
      );
    }
    if (assignIds.length > 0) {
      await pool.query('DELETE FROM assignments WHERE NOT (id = ANY($1::text[]))', [assignIds]);
    } else {
      await pool.query('DELETE FROM assignments');
    }
  }
}

/**
 * Sync staff records fetched from University SSO into PostgreSQL proctors
 */
export async function syncSsoPersonnel(personnelList) {
  if (!Array.isArray(personnelList) || personnelList.length === 0) return { count: 0 };

  let insertedOrUpdated = 0;
  for (const staff of personnelList) {
    const id = staff.id || staff.citizenId || staff.employeeCode;
    if (!id) continue;

    await pool.query(
      `INSERT INTO proctors (
        id, academic_title, first_name, last_name, department, unit, sub_unit,
        email, phone, position, is_active, raw_data, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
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
        staff.academicTitle || staff.title || '',
        staff.firstName || staff.first_name || '',
        staff.lastName || staff.last_name || '',
        staff.department || '',
        staff.unit || staff.faculty || '',
        staff.subUnit || staff.department || '',
        staff.email || '',
        staff.phone || staff.mobile || '',
        staff.position || '',
        staff.isActive !== false,
        JSON.stringify(staff)
      ]
    );
    insertedOrUpdated++;
  }

  return { count: insertedOrUpdated };
}

/**
 * Get DB statistics
 */
export async function getDbStatus() {
  if (!isPostgresHealthy) {
    return { connected: false, message: 'PostgreSQL offline, operating on JSON backup' };
  }
  try {
    const pCount = await pool.query('SELECT COUNT(*) FROM proctors;');
    const rCount = await pool.query('SELECT COUNT(*) FROM rooms;');
    const sCount = await pool.query('SELECT COUNT(*) FROM sessions;');
    const aCount = await pool.query('SELECT COUNT(*) FROM assignments;');
    return {
      connected: true,
      database: dbConfig.database,
      counts: {
        proctors: parseInt(pCount.rows[0].count, 10),
        rooms: parseInt(rCount.rows[0].count, 10),
        sessions: parseInt(sCount.rows[0].count, 10),
        assignments: parseInt(aCount.rows[0].count, 10)
      }
    };
  } catch (err) {
    return { connected: false, error: err.message };
  }
}
