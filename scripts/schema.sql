-- ETMS PostgreSQL Database Schema
-- Database: etms

-- 1. App State Snapshot (For fast zero-loss state persistence and real-time multi-device sync)
CREATE TABLE IF NOT EXISTS app_state (
    id VARCHAR(50) PRIMARY KEY DEFAULT 'current',
    state_data JSONB NOT NULL,
    updated_at BIGINT NOT NULL
);

-- 1.5 Master Personnel Table (ทะเบียนบุคลากรกลาง BRU SSO)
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

-- 2. Proctors Table (Supports local staff + BRU SSO synced personnel)
CREATE TABLE IF NOT EXISTS proctors (
    id VARCHAR(50) PRIMARY KEY,
    academic_title VARCHAR(50),
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    proctor_type VARCHAR(50),
    level VARCHAR(50),
    seniority_rank INT DEFAULT 99,
    department VARCHAR(255),
    unit VARCHAR(255),
    sub_unit VARCHAR(255),
    email VARCHAR(255),
    phone VARCHAR(50),
    project_quota INT DEFAULT 6,
    daily_quota INT DEFAULT 2,
    max_hours NUMERIC DEFAULT 8,
    is_active BOOLEAN DEFAULT TRUE,
    position VARCHAR(255),
    system_role VARCHAR(50) DEFAULT 'proctor',
    raw_data JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 3. Exam Rooms Table (CBT อาคาร 17)
CREATE TABLE IF NOT EXISTS rooms (
    id VARCHAR(50) PRIMARY KEY,
    room_number VARCHAR(50),
    room_code VARCHAR(50),
    official_name VARCHAR(255),
    name VARCHAR(255),
    building VARCHAR(100),
    floor INT,
    capacity INT,
    seat_start INT,
    seat_end INT,
    room_type VARCHAR(50),
    is_active BOOLEAN DEFAULT TRUE,
    raw_data JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 4. Exam Sessions Table
CREATE TABLE IF NOT EXISTS sessions (
    id VARCHAR(100) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    date VARCHAR(100) NOT NULL,
    start_time VARCHAR(100) NOT NULL,
    end_time VARCHAR(100) NOT NULL,
    total_examinees INT DEFAULT 0,
    organization VARCHAR(255),
    raw_data JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 5. Proctor Assignments Table
CREATE TABLE IF NOT EXISTS assignments (
    id VARCHAR(100) PRIMARY KEY,
    allocation_id VARCHAR(50),
    session_id VARCHAR(50) REFERENCES sessions(id) ON DELETE CASCADE,
    room_id VARCHAR(50) REFERENCES rooms(id) ON DELETE CASCADE,
    proctor_id VARCHAR(50) REFERENCES proctors(id) ON DELETE CASCADE,
    role VARCHAR(50),
    order_index INT,
    status VARCHAR(50),
    raw_data JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 6. Examinees Table (ผู้เข้าสอบ)
CREATE TABLE IF NOT EXISTS examinees (
    id VARCHAR(50) PRIMARY KEY,
    citizen_id VARCHAR(50),
    full_name VARCHAR(255),
    seat_number VARCHAR(50),
    room_id VARCHAR(50),
    session_id VARCHAR(50),
    raw_data JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 7. Audit Logs Table (ประวัติการแก้ไข)
CREATE TABLE IF NOT EXISTS audit_logs (
    id VARCHAR(100) PRIMARY KEY,
    timestamp BIGINT NOT NULL,
    actor VARCHAR(100),
    action VARCHAR(100),
    entity_type VARCHAR(100),
    entity_id VARCHAR(100),
    before_value JSONB,
    after_value JSONB,
    reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 8. Exam-Day Live Check-ins Table (ระบบเช็คอินวันสอบจริง)
CREATE TABLE IF NOT EXISTS exam_checkins (
    session_id VARCHAR(80) NOT NULL,
    proctor_id VARCHAR(50) NOT NULL,
    room_id VARCHAR(80),
    role VARCHAR(40),
    status VARCHAR(30) NOT NULL DEFAULT 'checked_in',
    note TEXT DEFAULT '',
    source VARCHAR(30) NOT NULL DEFAULT 'web',
    checked_in_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (session_id, proctor_id)
);

-- 9. Exam-Day Open Check-in Sessions Table (รอบสอบที่แอดมินเปิดรับเช็คอินแล้ว)
CREATE TABLE IF NOT EXISTS exam_checkin_sessions (
    session_id VARCHAR(80) PRIMARY KEY,
    is_open BOOLEAN NOT NULL DEFAULT TRUE,
    opened_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_master_personnel_unit ON master_personnel(unit);
CREATE INDEX IF NOT EXISTS idx_proctors_unit ON proctors(unit);
CREATE INDEX IF NOT EXISTS idx_proctors_email ON proctors(email);
CREATE INDEX IF NOT EXISTS idx_assignments_session ON assignments(session_id);
CREATE INDEX IF NOT EXISTS idx_assignments_proctor ON assignments(proctor_id);
CREATE INDEX IF NOT EXISTS idx_examinees_session ON examinees(session_id);
CREATE INDEX IF NOT EXISTS idx_exam_checkins_session ON exam_checkins(session_id);
