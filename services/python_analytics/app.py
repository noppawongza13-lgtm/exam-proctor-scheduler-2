#!/usr/bin/env python3
"""
ETMS Python Analytics & Fairness Microservice
-------------------------------------------
บริการเสริมภาษา Python 3 สำหรับคำนวณดัชนีความยุติธรรม (Jain's Fairness Index),
ค่าทางสถิติภาระงานผู้คุมสอบ และสรุปความสมดุลรายรอบสอบ
ทำงานร่วมกับ Node.js server.js ผ่าน HTTP JSON (พร้อม Node.js Fallback อัตโนมัติ)
"""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import math
import os
import statistics
import sys
from typing import Any, Dict, List


def compute_workload_analytics(state: Dict[str, Any]) -> Dict[str, Any]:
    proctors: List[Dict[str, Any]] = state.get("proctors") or []
    sessions: List[Dict[str, Any]] = state.get("sessions") or []
    allocations: List[Dict[str, Any]] = state.get("allocations") or []
    confirmed = state.get("confirmedAssignments")
    assignments: List[Dict[str, Any]] = (
        confirmed if isinstance(confirmed, list) and len(confirmed) > 0
        else (state.get("assignments") or [])
    )

    active_proctors = [p for p in proctors if p.get("isActive", True) is not False]
    counts: Dict[str, int] = {str(p.get("id")): 0 for p in active_proctors if p.get("id") is not None}

    for a in assignments:
        pid = str(a.get("proctorId") or "")
        if pid:
            counts[pid] = counts.get(pid, 0) + 1

    workloads = list(counts.values())
    n = len(workloads)
    sum_x = sum(workloads)
    sum_x2 = sum(w * w for w in workloads)

    # Jain's Fairness Index: (sum(x)^2) / (n * sum(x^2))
    if n == 0 or sum_x2 == 0:
        fairness_index = 1.0
    else:
        fairness_index = round((sum_x * sum_x) / (n * sum_x2), 4)

    mean_val = round(statistics.mean(workloads), 2) if n > 0 else 0.0
    stdev_val = round(statistics.pstdev(workloads), 2) if n > 0 else 0.0
    min_val = min(workloads) if n > 0 else 0
    max_val = max(workloads) if n > 0 else 0

    # Quota compliance check
    over_quota: List[Dict[str, Any]] = []
    for p in active_proctors:
        pid = str(p.get("id") or "")
        assigned = counts.get(pid, 0)
        max_q = p.get("projectQuota")
        if max_q is None:
            max_q = 6
        if assigned > int(max_q):
            over_quota.append({
                "proctorId": pid,
                "name": f"{p.get('firstName', '')} {p.get('lastName', '')}".strip(),
                "assigned": assigned,
                "quota": int(max_q),
            })

    # Per-session coverage summary
    alloc_by_session: Dict[str, int] = {}
    for al in allocations:
        sid = str(al.get("sessionId") or "")
        if sid:
            alloc_by_session[sid] = alloc_by_session.get(sid, 0) + int(al.get("requiredProctors") or 2)

    assign_by_session: Dict[str, int] = {}
    for a in assignments:
        sid = str(a.get("sessionId") or "")
        if sid:
            assign_by_session[sid] = assign_by_session.get(sid, 0) + 1

    session_summary = []
    for s in sessions:
        sid = str(s.get("id") or "")
        req = alloc_by_session.get(sid, 0)
        got = assign_by_session.get(sid, 0)
        rate = round((got / req) * 100, 1) if req > 0 else 100.0
        session_summary.append({
            "sessionId": sid,
            "name": s.get("name", sid),
            "required": req,
            "assigned": got,
            "fillRatePercent": rate,
        })

    return {
        "ok": True,
        "engine": f"python-{sys.version_info.major}.{sys.version_info.minor}",
        "totalAssignments": len(assignments),
        "activeProctors": len(active_proctors),
        "fairnessIndex": fairness_index,
        "workloadStats": {
            "mean": mean_val,
            "stdev": stdev_val,
            "min": min_val,
            "max": max_val,
        },
        "overQuotaCount": len(over_quota),
        "overQuotaProctors": over_quota,
        "sessionSummary": session_summary,
    }


class AnalyticsHandler(BaseHTTPRequestHandler):
    def _send_json(self, status: int, payload: Dict[str, Any]) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        if self.path.split("?")[0] == "/health":
            self._send_json(200, {
                "ok": True,
                "service": "etms-python-analytics",
                "python": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
            })
            return
        self._send_json(404, {"ok": False, "error": "Not found"})

    def do_POST(self) -> None:
        if self.path.split("?")[0] != "/analyze":
            self._send_json(404, {"ok": False, "error": "Not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0") or 0)
            body = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
            state = json.loads(body or "{}")
            result = compute_workload_analytics(state)
            self._send_json(200, result)
        except Exception as exc:
            self._send_json(400, {"ok": False, "error": str(exc)})

    def log_message(self, format: str, *args: Any) -> None:
        return


def main() -> None:
    if "--stdin" in sys.argv:
        raw = sys.stdin.read()
        state = json.loads(raw or "{}")
        print(json.dumps(compute_workload_analytics(state), ensure_ascii=False))
        return

    host = os.environ.get("PYTHON_ANALYTICS_HOST", "127.0.0.1")
    port = int(os.environ.get("PYTHON_ANALYTICS_PORT", "8001"))
    server = ThreadingHTTPServer((host, port), AnalyticsHandler)
    print(f"🐍 [Python Analytics] Listening on http://{host}:{port}/")
    server.serve_forever()


if __name__ == "__main__":
    main()
