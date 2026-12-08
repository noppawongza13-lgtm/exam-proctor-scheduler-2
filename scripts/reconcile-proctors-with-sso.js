/**
 * Reconcile active project `proctors` with real BRU SSO `masterStaff` records.
 *
 * - Matches existing proctors by `id` or exact `(firstName + ' ' + lastName)`.
 * - Replaces non-SSO mock proctors (e.g. fictional P017/P028/P043-P052) with real
 *   active `masterStaff` records of compatible type/role and zero H9 conflicts.
 * - Remaps all references across assignments, confirmedAssignments, unavailabilities,
 *   pendingSwaps, and saved version snapshots, then persists to PostgreSQL & JSON.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateSchedule } from '../src/rules/validator.js';
import { checkH9_ConflictOfInterest } from '../src/rules/hard-constraints.js';
import { getAppState, saveAppState, pool } from '../src/server/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STATE_FILE = path.join(__dirname, '..', 'data', 'shared_state.json');

function fullNameKey(person) {
  return `${person?.firstName || ''} ${person?.lastName || ''}`.trim();
}

function isMobilePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 9 && /^0[689]/.test(digits);
}

function scoreCandidate(candidate, requiredType, requiredLevel) {
  let score = 0;
  if (candidate.proctorType === requiredType) score += 100;
  if (candidate.level === requiredLevel) score += 80;
  if (candidate.phone) score += 40;
  if (isMobilePhone(candidate.phone)) score += 30;
  if (candidate.email) score += 20;
  if (candidate.unit && candidate.unit !== 'มหาวิทยาลัยราชภัฏบุรีรัมย์') score += 10;
  return score;
}

function mergeProctorWithMaster(oldProctor, master) {
  return {
    ...oldProctor,
    id: String(master.id),
    nationalId: master.nationalId || oldProctor.nationalId || '',
    academicTitle: master.academicTitle || '',
    firstName: master.firstName || '',
    lastName: master.lastName || '',
    proctorType: master.proctorType || oldProctor.proctorType,
    level: master.level || (master.proctorType === 'faculty' ? 'chief' : 'assistant'),
    seniorityRank: Number(master.seniorityRank) || oldProctor.seniorityRank || (master.proctorType === 'faculty' ? 7 : 4),
    department: master.unit || master.department || oldProctor.department || 'มหาวิทยาลัยราชภัฏบุรีรัมย์',
    unit: master.unit || oldProctor.unit || 'มหาวิทยาลัยราชภัฏบุรีรัมย์',
    subUnit: master.subUnit !== undefined ? master.subUnit : (oldProctor.subUnit || ''),
    email: master.email || '',
    phone: master.phone || '',
    position: master.position || (master.proctorType === 'faculty' ? 'อาจารย์' : 'เจ้าหน้าที่'),
    systemRole: master.systemRole || oldProctor.systemRole || 'proctor',
    isActive: master.isActive !== false,
    projectQuota: oldProctor.projectQuota !== undefined ? oldProctor.projectQuota : (master.projectQuota || 6),
    dailyQuota: oldProctor.dailyQuota !== undefined ? oldProctor.dailyQuota : (master.dailyQuota || 2),
    maxHours: oldProctor.maxHours !== undefined ? oldProctor.maxHours : (master.maxHours || 18),
    availableDates: Array.isArray(oldProctor.availableDates) && oldProctor.availableDates.length > 0
      ? oldProctor.availableDates
      : (master.availableDates || ['2026-03-27', '2026-03-28', '2026-03-29']),
    sessionPattern: oldProctor.sessionPattern || 'FULL_DAY_PAIRED'
  };
}

function remapIdReferences(state, idMap) {
  const mapId = (id) => (id !== undefined && id !== null && idMap.has(String(id))) ? idMap.get(String(id)) : id;

  if (Array.isArray(state.assignments)) {
    state.assignments = state.assignments.map(a => ({ ...a, proctorId: mapId(a.proctorId) }));
  }
  if (Array.isArray(state.confirmedAssignments)) {
    state.confirmedAssignments = state.confirmedAssignments.map(a => ({ ...a, proctorId: mapId(a.proctorId) }));
  }
  if (Array.isArray(state.unavailabilities)) {
    state.unavailabilities = state.unavailabilities.map(u => ({ ...u, proctorId: mapId(u.proctorId) }));
  }
  if (Array.isArray(state.pendingSwaps)) {
    state.pendingSwaps = state.pendingSwaps.map(sw => ({
      ...sw,
      proctorId: mapId(sw.proctorId),
      fromProctorId: mapId(sw.fromProctorId),
      toProctorId: mapId(sw.toProctorId)
    }));
  }
  if (Array.isArray(state.versions)) {
    state.versions = state.versions.map(v => {
      if (!v || typeof v !== 'object') return v;
      const snap = v.snapshot ? { ...v.snapshot } : null;
      if (snap) {
        if (Array.isArray(snap.assignments)) {
          snap.assignments = snap.assignments.map(a => ({ ...a, proctorId: mapId(a.proctorId) }));
        }
        if (Array.isArray(snap.unavailabilities)) {
          snap.unavailabilities = snap.unavailabilities.map(u => ({ ...u, proctorId: mapId(u.proctorId) }));
        }
      }
      return { ...v, snapshot: snap };
    });
  }
}

export function reconcileStateProctorsWithSso(state) {
  const proctors = Array.isArray(state.proctors) ? state.proctors : [];
  const masterStaff = Array.isArray(state.masterStaff) ? state.masterStaff : [];
  const assignments = Array.isArray(state.assignments) ? state.assignments : [];
  const examinees = Array.isArray(state.examinees) ? state.examinees : [];

  const masterById = new Map(masterStaff.map(m => [String(m.id), m]));
  const masterByName = new Map();
  for (const m of masterStaff) {
    const key = fullNameKey(m);
    if (key && !masterByName.has(key)) masterByName.set(key, m);
  }

  // Index examinee surnames per (sessionId, roomId) to enforce zero H9 conflict when picking replacements
  const roomSessionSurnames = new Map();
  for (const ex of examinees) {
    if (!ex.sessionId || !ex.roomId || !ex.lastName) continue;
    const key = `${ex.sessionId}|${ex.roomId}`;
    if (!roomSessionSurnames.has(key)) roomSessionSurnames.set(key, new Set());
    roomSessionSurnames.get(key).add(String(ex.lastName).trim());
  }

  const usedMasterIds = new Set();
  const idMap = new Map();
  const matchedById = [];
  const matchedByName = [];
  const unmatchedQueue = [];

  // Pass 1: Lock exact ID and exact name matches first so we don't accidentally reassign someone else into a slot owned by a real person
  const reconciledByOldIndex = new Array(proctors.length);
  proctors.forEach((p, idx) => {
    const oldId = String(p.id);
    const byId = masterById.get(oldId);
    if (byId && !usedMasterIds.has(String(byId.id))) {
      usedMasterIds.add(String(byId.id));
      idMap.set(oldId, String(byId.id));
      reconciledByOldIndex[idx] = mergeProctorWithMaster(p, byId);
      matchedById.push({ oldId, newId: String(byId.id), name: fullNameKey(byId) });
      return;
    }

    const byName = masterByName.get(fullNameKey(p));
    if (byName && !usedMasterIds.has(String(byName.id))) {
      usedMasterIds.add(String(byName.id));
      idMap.set(oldId, String(byName.id));
      reconciledByOldIndex[idx] = mergeProctorWithMaster(p, byName);
      matchedByName.push({ oldId, newId: String(byName.id), name: fullNameKey(byName) });
      return;
    }

    unmatchedQueue.push({ proctor: p, idx });
  });

  // Pass 2: Replace unmatched mock seed records with real active SSO personnel
  const replacedMock = [];
  for (const { proctor, idx } of unmatchedQueue) {
    const oldId = String(proctor.id);
    const oldAssigns = assignments.filter(a => String(a.proctorId) === oldId);
    const holdsChiefRole = oldAssigns.some(a => a.role === 'chief');
    const needType = holdsChiefRole ? 'faculty' : (proctor.proctorType === 'staff' ? 'staff' : 'faculty');
    const needLevel = holdsChiefRole || proctor.level === 'chief'
      ? (needType === 'faculty' ? 'chief' : 'assistant')
      : 'assistant';

    const hasExamineeConflict = (candidate) => {
      const surname = String(candidate.lastName || '').trim();
      if (!surname) return false;
      return oldAssigns.some(a => {
        const set = roomSessionSurnames.get(`${a.sessionId}|${a.roomId}`);
        return set ? set.has(surname) : false;
      });
    };

    const candidates = masterStaff
      .filter(m =>
        !usedMasterIds.has(String(m.id)) &&
        m.isActive !== false &&
        m.proctorType === needType &&
        !hasExamineeConflict(m)
      )
      .sort((a, b) => scoreCandidate(b, needType, needLevel) - scoreCandidate(a, needType, needLevel));

    if (candidates.length === 0) {
      throw new Error(`No compatible SSO replacement found for ${oldId} (${fullNameKey(proctor)})`);
    }

    const chosen = candidates[0];
    usedMasterIds.add(String(chosen.id));
    idMap.set(oldId, String(chosen.id));
    reconciledByOldIndex[idx] = mergeProctorWithMaster(proctor, chosen);
    replacedMock.push({
      oldId,
      oldName: fullNameKey(proctor),
      newId: String(chosen.id),
      newName: fullNameKey(chosen),
      unit: chosen.unit,
      phone: chosen.phone
    });
  }

  state.proctors = reconciledByOldIndex;
  remapIdReferences(state, idMap);
  state.updatedAt = Date.now();
  state.dataRevision = (Number(state.dataRevision) || 0) + 1;

  const valResult = validateSchedule(state);
  const proctorMap = new Map(state.proctors.map(p => [String(p.id), p]));
  const h9Violations = checkH9_ConflictOfInterest(state.assignments || [], state.allocations || [], proctorMap, state.settings);

  return {
    totalProctors: state.proctors.length,
    matchedByIdCount: matchedById.length,
    matchedByNameCount: matchedByName.length,
    replacedMockCount: replacedMock.length,
    replacedMock,
    validation: {
      isValid: valResult.isValid && h9Violations.length === 0,
      errorCount: valResult.errorCount,
      warningCount: valResult.warningCount,
      h9Count: h9Violations.length
    }
  };
}

async function main() {
  // Small initial wait so async DB checkConnection in db.js completes
  await new Promise(resolve => setTimeout(resolve, 600));

  const state = (await getAppState(STATE_FILE)) || JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  const summary = reconcileStateProctorsWithSso(state);

  const saveRes = await saveAppState(state, STATE_FILE);

  // Update PostgreSQL normalized proctors & JSON/app_state cleanly before closing pool
  if (saveRes.source === 'postgresql') {
    const validIds = state.proctors.map(p => String(p.id));
    await pool.query('DELETE FROM proctors WHERE id <> ALL($1::text[])', [validIds]);
    // Give the non-awaited background sync in saveAppState a moment to finish before pool.end()
    await new Promise(resolve => setTimeout(resolve, 600));
  }

  console.log(JSON.stringify({ summary, saveRes }, null, 2));
  await pool.end();
  process.exit(0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  main().catch(async (err) => {
    console.error('Reconciliation failed:', err);
    try { await pool.end(); } catch (e) {}
    process.exit(1);
  });
}
