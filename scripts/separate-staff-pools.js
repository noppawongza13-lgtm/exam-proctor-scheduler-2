import pg from 'pg';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const pool = new pg.Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '1234',
  database: process.env.DB_NAME || 'etms'
});

async function separateStaff() {
  console.log('🔄 Separating Active Proctors (52) and Master Personnel (854)...');

  // 1. Read the 52 initial proctors from backup
  const backupPath = path.join(__dirname, '..', 'data', 'shared_state.backup.pre_staff_overhaul.json');
  if (!fs.existsSync(backupPath)) {
    throw new Error('Backup file not found at: ' + backupPath);
  }
  const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  const original52Proctors = backup.proctors;
  console.log(`📦 Loaded ${original52Proctors.length} original active proctors from backup.`);

  // 2. Read the 854 master personnel from PostgreSQL
  const client = await pool.connect();
  let masterStaff = [];
  try {
    const res = await client.query('SELECT * FROM proctors ORDER BY seniority_rank ASC, id ASC');
    masterStaff = res.rows.map(r => ({
      id: r.id,
      academicTitle: r.academic_title,
      firstName: r.first_name,
      lastName: r.last_name,
      fullName: `${r.academic_title ? r.academic_title + ' ' : ''}${r.first_name} ${r.last_name}`.trim(),
      proctorType: r.proctor_type,
      level: r.level,
      seniorityRank: r.seniority_rank,
      department: r.department,
      unit: r.unit || 'มหาวิทยาลัยราชภัฏบุรีรัมย์',
      subUnit: r.sub_unit,
      email: r.email,
      phone: r.phone,
      position: r.position || 'อาจารย์',
      systemRole: r.system_role || 'proctor',
      isActive: r.is_active
    }));
    console.log(`🐘 Loaded ${masterStaff.length} master personnel from PostgreSQL.`);

    // 3. Create or update master_personnel table in PostgreSQL
    await client.query(`
      CREATE TABLE IF NOT EXISTS master_personnel (
        id VARCHAR(50) PRIMARY KEY,
        academic_title VARCHAR(50),
        first_name VARCHAR(100),
        last_name VARCHAR(100),
        department VARCHAR(255),
        unit VARCHAR(255),
        sub_unit VARCHAR(255),
        email VARCHAR(255),
        phone VARCHAR(50),
        position VARCHAR(255),
        raw_data JSONB,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Copy all current proctors into master_personnel
    await client.query(`
      INSERT INTO master_personnel (id, academic_title, first_name, last_name, department, unit, sub_unit, email, phone, position, raw_data)
      SELECT id, academic_title, first_name, last_name, department, unit, sub_unit, email, phone, position, raw_data
      FROM proctors
      ON CONFLICT (id) DO UPDATE SET
        academic_title = EXCLUDED.academic_title,
        first_name = EXCLUDED.first_name,
        last_name = EXCLUDED.last_name,
        department = EXCLUDED.department,
        phone = EXCLUDED.phone,
        updated_at = NOW();
    `);
    console.log('✅ Synchronized master_personnel table in PostgreSQL.');

    // 4. Update shared_state.json and app_state:
    // - proctors = 52 original active exam proctors
    // - masterStaff = 854 master personnel
    const statePath = path.join(__dirname, '..', 'data', 'shared_state.json');
    const currentState = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    
    currentState.proctors = original52Proctors;
    currentState.masterStaff = masterStaff;
    currentState.updatedAt = Date.now();

    fs.writeFileSync(statePath, JSON.stringify(currentState, null, 2), 'utf8');
    console.log(`✅ Saved shared_state.json: ${original52Proctors.length} active proctors, ${masterStaff.length} master personnel.`);

    // Update app_state in PostgreSQL
    await client.query(
      `INSERT INTO app_state (id, state_data, updated_at)
       VALUES ('current', $1, $2)
       ON CONFLICT (id) DO UPDATE SET state_data = $1, updated_at = $2;`,
      [JSON.stringify(currentState), currentState.updatedAt]
    );
    console.log('✅ Updated app_state in PostgreSQL.');

  } finally {
    client.release();
    await pool.end();
  }
}

separateStaff().catch(err => {
  console.error('❌ Error separating staff:', err);
  process.exit(1);
});
