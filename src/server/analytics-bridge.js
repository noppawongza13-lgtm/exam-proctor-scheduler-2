/**
 * @fileoverview Bridge between Node.js server and Python Analytics Microservice
 * Uses Python service when available, with automatic deterministic Node.js fallback.
 */

/**
 * @param {Record<string, any>} state
 * @returns {import('../types/etms.d.ts').WorkloadAnalyticsResult}
 */
export function computeWorkloadAnalyticsFallback(state = {}) {
  const proctors = Array.isArray(state.proctors) ? state.proctors : [];
  const sessions = Array.isArray(state.sessions) ? state.sessions : [];
  const allocations = Array.isArray(state.allocations) ? state.allocations : [];
  const confirmed = state.confirmedAssignments;
  const assignments = (Array.isArray(confirmed) && confirmed.length > 0)
    ? confirmed
    : (Array.isArray(state.assignments) ? state.assignments : []);

  const activeProctors = proctors.filter(p => p && p.isActive !== false);
  const counts = new Map();
  for (const p of activeProctors) {
    if (p.id !== undefined && p.id !== null) counts.set(String(p.id), 0);
  }
  for (const a of assignments) {
    const pid = String(a?.proctorId || '');
    if (pid) counts.set(pid, (counts.get(pid) || 0) + 1);
  }

  const workloads = Array.from(counts.values());
  const n = workloads.length;
  const sumX = workloads.reduce((acc, v) => acc + v, 0);
  const sumX2 = workloads.reduce((acc, v) => acc + v * v, 0);

  const fairnessIndex = (n === 0 || sumX2 === 0)
    ? 1.0
    : Number(((sumX * sumX) / (n * sumX2)).toFixed(4));

  const mean = n > 0 ? Number((sumX / n).toFixed(2)) : 0;
  const variance = n > 0 ? workloads.reduce((acc, v) => acc + (v - mean) ** 2, 0) / n : 0;
  const stdev = n > 0 ? Number(Math.sqrt(variance).toFixed(2)) : 0;
  const min = n > 0 ? Math.min(...workloads) : 0;
  const max = n > 0 ? Math.max(...workloads) : 0;

  const overQuotaProctors = [];
  for (const p of activeProctors) {
    const pid = String(p.id || '');
    const assigned = counts.get(pid) || 0;
    const quota = p.projectQuota !== undefined && p.projectQuota !== null ? Number(p.projectQuota) : 6;
    if (assigned > quota) {
      overQuotaProctors.push({
        proctorId: pid,
        name: `${p.firstName || ''} ${p.lastName || ''}`.trim(),
        assigned,
        quota
      });
    }
  }

  const allocBySession = new Map();
  for (const al of allocations) {
    const sid = String(al?.sessionId || '');
    if (sid) allocBySession.set(sid, (allocBySession.get(sid) || 0) + Number(al.requiredProctors || 2));
  }

  const assignBySession = new Map();
  for (const a of assignments) {
    const sid = String(a?.sessionId || '');
    if (sid) assignBySession.set(sid, (assignBySession.get(sid) || 0) + 1);
  }

  const sessionSummary = sessions.map(s => {
    const sid = String(s.id || '');
    const req = allocBySession.get(sid) || 0;
    const got = assignBySession.get(sid) || 0;
    const fillRatePercent = req > 0 ? Number(((got / req) * 100).toFixed(1)) : 100.0;
    return {
      sessionId: sid,
      name: s.name || sid,
      required: req,
      assigned: got,
      fillRatePercent
    };
  });

  return {
    ok: true,
    engine: 'node-fallback',
    totalAssignments: assignments.length,
    activeProctors: activeProctors.length,
    fairnessIndex,
    workloadStats: { mean, stdev, min, max },
    overQuotaCount: overQuotaProctors.length,
    overQuotaProctors,
    sessionSummary
  };
}

/**
 * @param {Record<string, any>} state
 * @param {{ pythonUrl?: string, timeoutMs?: number }} [options]
 * @returns {Promise<import('../types/etms.d.ts').WorkloadAnalyticsResult>}
 */
export async function analyzeWorkloadWithPython(state, options = {}) {
  const baseUrl = (options.pythonUrl || process.env.PYTHON_ANALYTICS_URL || 'http://127.0.0.1:8001').replace(/\/$/, '');
  const timeoutMs = Number(options.timeoutMs || 1200);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state || {}),
      signal: controller.signal
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.ok) return data;
    }
  } catch (e) {
    // Python microservice offline — transparent fallback to Node.js
  } finally {
    clearTimeout(timer);
  }
  return computeWorkloadAnalyticsFallback(state);
}
