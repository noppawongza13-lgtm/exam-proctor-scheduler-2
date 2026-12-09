import pg from 'pg';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const { Client, Pool } = pg;

const dbHost = process.env.DB_HOST || 'localhost';
const dbPort = parseInt(process.env.DB_PORT || '5432', 10);
const dbUser = process.env.DB_USER || 'postgres';
const dbPassword = process.env.DB_PASSWORD || '1234';
const dbName = process.env.DB_NAME || 'etms';

async function ensureDatabaseExists() {
  const adminClient = new Client({
    host: dbHost,
    port: dbPort,
    user: dbUser,
    password: dbPassword,
    database: 'postgres'
  });
  try {
    await adminClient.connect();
    const checkDb = await adminClient.query('SELECT 1 FROM pg_database WHERE datname = $1;', [dbName]);
    if (checkDb.rowCount === 0) {
      if (!/^[a-zA-Z0-9_]+$/.test(dbName)) {
        throw new Error(`Invalid database name: ${dbName}`);
      }
      await adminClient.query(`CREATE DATABASE ${dbName};`);
      console.log(`✅ Created database "${dbName}" automatically.`);
    }
  } finally {
    await adminClient.end().catch(() => {});
  }
}

async function migrate() {
  await ensureDatabaseExists();

  const pool = new Pool({
    host: dbHost,
    port: dbPort,
    user: dbUser,
    password: dbPassword,
    database: dbName
  });

  const client = await pool.connect();
  try {
    console.log(`🔄 Connected to database "${dbName}". Applying schema...`);

    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await client.query(schemaSql);
    await client.query(`
      ALTER TABLE sessions ALTER COLUMN start_time TYPE VARCHAR(100);
      ALTER TABLE sessions ALTER COLUMN end_time TYPE VARCHAR(100);
      ALTER TABLE sessions ALTER COLUMN date TYPE VARCHAR(100);
      ALTER TABLE assignments ALTER COLUMN id TYPE VARCHAR(100);
    `);
    console.log('✅ Schema created/verified successfully!');

    const statePath = path.join(__dirname, '..', 'data', 'shared_state.json');
    if (!fs.existsSync(statePath)) {
      console.log('⚠️ shared_state.json not found, skipping data seed.');
      return;
    }

    const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    console.log('📦 Reading data/shared_state.json...');

    await client.query('BEGIN');

    // 1. Save app_state snapshot
    const updatedAt = state.updatedAt || Date.now();
    await client.query(
      `INSERT INTO app_state (id, state_data, updated_at)
       VALUES ('current', $1, $2)
       ON CONFLICT (id) DO UPDATE SET state_data = $1, updated_at = $2;`,
      [JSON.stringify(state), updatedAt]
    );

    // 2. Sync Master Personnel (801 staff)
    if (Array.isArray(state.masterStaff) && state.masterStaff.length > 0) {
      for (const m of state.masterStaff) {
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
            String(m.id),
            m.academicTitle || '',
            m.firstName || '',
            m.lastName || '',
            m.department || m.unit || '',
            m.unit || m.department || '',
            m.subUnit || '',
            m.email || '',
            m.phone || '',
            m.position || '',
            JSON.stringify(m)
          ]
        );
      }
    }

    // 3. Clear assignments first so proctors/rooms/sessions can sync cleanly without FK locks
    await client.query('DELETE FROM assignments;');

    // 4. Sync Proctors
    if (Array.isArray(state.proctors)) {
      const activeIds = state.proctors.map(p => String(p.id));
      for (const p of state.proctors) {
        await client.query(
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
            String(p.id), p.academicTitle || '', p.firstName || '', p.lastName || '', p.proctorType || '', p.level || '',
            p.seniorityRank || 99, p.department || p.unit || '', p.unit || p.department || '', p.subUnit || '',
            p.email || '', p.phone || '',
            p.projectQuota ?? 6, p.dailyQuota ?? 2, p.maxHours ?? 8, p.isActive !== false,
            p.position || '', p.systemRole || 'proctor', JSON.stringify(p)
          ]
        );
      }
      if (activeIds.length > 0) {
        await client.query('DELETE FROM proctors WHERE NOT (id = ANY($1::varchar[]));', [activeIds]);
      }
    }

    // 5. Sync Rooms
    if (Array.isArray(state.rooms)) {
      for (const r of state.rooms) {
        await client.query(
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
            r.id, r.roomNumber || '', r.roomCode || '', r.officialName || r.name, r.name, r.building || '', r.floor || 1,
            r.capacity || 0, r.seatStart || 0, r.seatEnd || 0, r.roomType || 'cbt', r.isActive !== false,
            JSON.stringify(r)
          ]
        );
      }
    }

    // 6. Sync Sessions
    if (Array.isArray(state.sessions)) {
      for (const s of state.sessions) {
        await client.query(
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
            s.id, s.name, s.date, s.startTime, s.endTime, s.totalExaminees || 0, s.organization || '',
            JSON.stringify(s)
          ]
        );
      }
    }

    // 7. Sync Assignments
    if (Array.isArray(state.assignments)) {
      for (const a of state.assignments) {
        await client.query(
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
            a.id, a.allocationId || '', a.sessionId || null, a.roomId || null, a.proctorId || null,
            a.role || 'proctor', a.orderIndex || 0, a.status || 'draft', JSON.stringify(a)
          ]
        );
      }
    }

    // 8. Sync Examinees
    await client.query('DELETE FROM examinees;');
    if (Array.isArray(state.examinees)) {
      for (const ex of state.examinees) {
        const fullName = `${ex.title ? ex.title + ' ' : ''}${ex.firstName || ''} ${ex.lastName || ''}`.trim();
        await client.query(
          `INSERT INTO examinees (
            id, citizen_id, full_name, seat_number, room_id, session_id, raw_data
          ) VALUES ($1, $2, $3, $4, $5, $6, $7)
          ON CONFLICT (id) DO UPDATE SET
            citizen_id = EXCLUDED.citizen_id,
            full_name = EXCLUDED.full_name,
            seat_number = EXCLUDED.seat_number,
            room_id = EXCLUDED.room_id,
            session_id = EXCLUDED.session_id,
            raw_data = EXCLUDED.raw_data;`,
          [
            String(ex.id), ex.citizenId || '', fullName, ex.seatNumber != null ? String(ex.seatNumber) : '',
            ex.roomId || '', ex.sessionId || '', JSON.stringify(ex)
          ]
        );
      }
    }

    // 9. Sync Audit Logs (latest entries)
    if (Array.isArray(state.auditLogs)) {
      for (const log of state.auditLogs) {
        await client.query(
          `INSERT INTO audit_logs (
            id, timestamp, actor, action, entity_type, entity_id, before_value, after_value, reason
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          ON CONFLICT (id) DO NOTHING;`,
          [
            String(log.id || `log_${log.timestamp || Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
            Number(log.timestamp) || Date.now(),
            String(log.actor || 'SYSTEM').slice(0, 100),
            String(log.action || 'INFO').slice(0, 100),
            String(log.entityType || '').slice(0, 100),
            String(log.entityId || '').slice(0, 100),
            log.beforeValue !== undefined ? JSON.stringify(log.beforeValue) : null,
            log.afterValue !== undefined ? JSON.stringify(log.afterValue) : null,
            log.reason ? String(log.reason) : null
          ]
        );
      }
    }

    await client.query('COMMIT');

    const counts = await client.query(`
      SELECT 'app_state' AS tbl, COUNT(*) FROM app_state
      UNION ALL SELECT 'master_personnel', COUNT(*) FROM master_personnel
      UNION ALL SELECT 'proctors', COUNT(*) FROM proctors
      UNION ALL SELECT 'rooms', COUNT(*) FROM rooms
      UNION ALL SELECT 'sessions', COUNT(*) FROM sessions
      UNION ALL SELECT 'assignments', COUNT(*) FROM assignments
      UNION ALL SELECT 'examinees', COUNT(*) FROM examinees
      UNION ALL SELECT 'audit_logs', COUNT(*) FROM audit_logs;
    `);
    console.log('\n🎉 --- Migration to PostgreSQL Summary ---');
    for (const row of counts.rows) {
      console.log(`- ${row.tbl}: ${row.count}`);
    }
    console.log('-------------------------------------------');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('❌ Migration error:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
