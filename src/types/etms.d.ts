// Formal TypeScript Data Models for BRU ETMS Proctor Scheduling System

export type UserRole = 'admin' | 'teacher' | 'proctor';
export type SystemRole = 'head_admin' | 'admin' | 'proctor';
export type ProctorLevel = 'chief' | 'assistant';
export type ProctorPool = 'core' | 'reserve';
export type ProctorType = 'faculty' | 'staff';

export interface ExamRoom {
  id: string;
  roomCode?: string;
  name: string;
  building?: string;
  floor: number;
  capacity: number;
  seatStart?: number;
  seatEnd?: number;
  disabledSeats?: number[];
  isActive?: boolean;
}

export interface Proctor {
  id: string;
  academicTitle?: string;
  firstName: string;
  lastName: string;
  proctorType: ProctorType;
  level: ProctorLevel;
  pool: ProctorPool;
  department?: string;
  unit?: string;
  subUnit?: string;
  email?: string;
  phone?: string;
  dailyQuota: number;
  projectQuota: number;
  availableDates?: string[];
  isActive?: boolean;
  systemRole?: SystemRole;
}

export interface ExamSession {
  id: string;
  name: string;
  date: string;
  startTime: string;
  endTime: string;
  prepMinutes?: number;
  wrapMinutes?: number;
  totalExaminees?: number;
}

export interface Assignment {
  id: string;
  sessionId: string;
  allocationId: string;
  roomId?: string;
  proctorId: string;
  role: 'chief' | 'assistant' | 'reserve';
  source?: 'auto' | 'manual';
  reason?: string;
}

export interface WorkloadAnalyticsResult {
  ok: boolean;
  engine: string;
  totalAssignments: number;
  activeProctors: number;
  fairnessIndex: number;
  workloadStats: {
    mean: number;
    stdev: number;
    min: number;
    max: number;
  };
  overQuotaCount: number;
  overQuotaProctors: Array<{
    proctorId: string;
    name: string;
    assigned: number;
    quota: number;
  }>;
  sessionSummary: Array<{
    sessionId: string;
    name: string;
    required: number;
    assigned: number;
    fillRatePercent: number;
  }>;
}
