import pg from 'pg';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const { Pool } = pg;

const pool = new Pool({
  host: 'localhost',
  port: 5432,
  user: 'postgres',
  password: '1234',
  database: 'etms'
});

async function migrate() {
  const client = await pool.connect();
  try {
    console.log('🔄 Connected to database "etms". Applying schema...');
    
    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await client.query(schemaSql);
    await client.query(`
      ALTER TABLE sessions ALTER COLUMN start_time TYPE VARCHAR(100);
      ALTER TABLE sessions ALTER COLUMN end_time TYPE VARCHAR(100);
      ALTER TABLE sessions ALTER COLUMN date TYPE VARCHAR(100);
    `);
    console.log('✅ Schema created/verified successfully!');

    // Read shared_state.json
    const statePath = path.join(__dirname, '..', 'data', 'shared_state.json');
    if (!fs.existsSync(statePath)) {
      console.log('⚠️ shared_state.json not found, skipping data seed.');
      return;
    }

    const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    console.log('📦 Reading shared_state.json...');

    // 1. Save app_state
    const updatedAt = state.updatedAt || Date.now();
    await client.query(
      `INSERT INTO app_state (id, state_data, updated_at) 
       VALUES ('current', $1, $2)
       ON CONFLICT (id) DO UPDATE SET state_data = $1, updated_at = $2;`,
      [JSON.stringify(state), updatedAt]
    );
    console.log('✅ Saved app_state snapshot.');

    // 2. Sync Proctors
    if (Array.isArray(state.proctors)) {
      for (const p of state.proctors) {
        await client.query(
          `INSERT INTO proctors (
            id, academic_title, first_name, last_name, proctor_type, level,
            seniority_rank, department, unit, sub_unit, email, phone,
            project_quota, daily_quota, max_hours, is_active, position, system_role, raw_data
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
          ON CONFLICT (id) DO UPDATE SET
            academic_title = EXCLUDED.academic_title,
            first_name = EXCLUDED.first_name,
            last_name = EXCLUDED.last_name,
            unit = EXCLUDED.unit,
            sub_unit = EXCLUDED.sub_unit,
            email = EXCLUDED.email,
            phone = EXCLUDED.phone,
            raw_data = EXCLUDED.raw_data;`,
          [
            p.id, p.academicTitle || '', p.firstName, p.lastName, p.proctorType || '', p.level || '',
            p.seniorityRank || 99, p.department || '', p.unit || '', p.subUnit || '', p.email || '', p.phone || '',
            p.projectQuota || 6, p.dailyQuota || 2, p.maxHours || 8, p.isActive !== false, p.position || '', p.systemRole || 'proctor',
            JSON.stringify(p)
          ]
        );
      }
      console.log(`✅ Synced ${state.proctors.length} proctors into PostgreSQL.`);
    }

    // 3. Sync Rooms
    if (Array.isArray(state.rooms)) {
      for (const r of state.rooms) {
        await client.query(
          `INSERT INTO rooms (
            id, room_number, room_code, official_name, name, building, floor,
            capacity, seat_start, seat_end, room_type, is_active, raw_data
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
          ON CONFLICT (id) DO UPDATE SET
            official_name = EXCLUDED.official_name,
            capacity = EXCLUDED.capacity,
            raw_data = EXCLUDED.raw_data;`,
          [
            r.id, r.roomNumber || '', r.roomCode || '', r.officialName || r.name, r.name, r.building || '', r.floor || 1,
            r.capacity || 0, r.seatStart || 0, r.seatEnd || 0, r.roomType || 'cbt', r.isActive !== false,
            JSON.stringify(r)
          ]
        );
      }
      console.log(`✅ Synced ${state.rooms.length} rooms into PostgreSQL.`);
    }

    // 4. Sync Sessions
    if (Array.isArray(state.sessions)) {
      for (const s of state.sessions) {
        await client.query(
          `INSERT INTO sessions (
            id, name, date, start_time, end_time, total_examinees, organization, raw_data
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          ON CONFLICT (id) DO UPDATE SET
            name = EXCLUDED.name,
            date = EXCLUDED.date,
            total_examinees = EXCLUDED.total_examinees,
            raw_data = EXCLUDED.raw_data;`,
          [
            s.id, s.name, s.date, s.startTime, s.endTime, s.totalExaminees || 0, s.organization || '',
            JSON.stringify(s)
          ]
        );
      }
      console.log(`✅ Synced ${state.sessions.length} sessions into PostgreSQL.`);
    }

    // 5. Sync Assignments
    if (Array.isArray(state.assignments)) {
      for (const a of state.assignments) {
        await client.query(
          `INSERT INTO assignments (
            id, allocation_id, session_id, room_id, proctor_id, role, order_index, status, raw_data
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          ON CONFLICT (id) DO UPDATE SET
            role = EXCLUDED.role,
            status = EXCLUDED.status,
            raw_data = EXCLUDED.raw_data;`,
          [
            a.id, a.allocationId || '', a.sessionId, a.roomId, a.proctorId, a.role, a.orderIndex || 0, a.status || 'draft',
            JSON.stringify(a)
          ]
        );
      }
      console.log(`✅ Synced ${state.assignments.length} assignments into PostgreSQL.`);
    }

    // Check counts
    const proctorCount = await client.query('SELECT COUNT(*) FROM proctors;');
    const roomCount = await client.query('SELECT COUNT(*) FROM rooms;');
    const sessionCount = await client.query('SELECT COUNT(*) FROM sessions;');
    const assignmentCount = await client.query('SELECT COUNT(*) FROM assignments;');

    console.log('\n🎉 --- Migration to PostgreSQL (etms) Summary ---');
    console.log(`- Database Name: etms`);
    console.log(`- Total Proctors in DB: ${proctorCount.rows[0].count}`);
    console.log(`- Total Rooms in DB: ${roomCount.rows[0].count}`);
    console.log(`- Total Sessions in DB: ${sessionCount.rows[0].count}`);
    console.log(`- Total Assignments in DB: ${assignmentCount.rows[0].count}`);
    console.log('--------------------------------------------------');

  } catch (err) {
    console.error('❌ Migration error:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
