/**
 * ระบบกระดานเช็คอินวันสอบจริงสำหรับผู้ดูแลระบบ (Admin Live Exam-Day Check-in Card & Table)
 * แสดงเป็นการ์ดแบบกาง/ย่อได้ภายในหน้า "ข้อมูลผู้ดูแลระบบ" พร้อมตาราง 10 ห้องกระชับ + ดับเบิลคลิก/กดปุ่มตาเปิด Modal
 * Extracted as an AppView prototype mixin.
 */
import { appState } from '../../store/state.js';
import { formatThaiDate, formatThaiTimeRange } from '../../utils/thai-date.js';
import { icon } from '../icons.js';

function formatCheckinTimeHHMM(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  } catch (e) {
    return '';
  }
}

export function installCheckinViews(AppViewClass) {
  const Mixin = class {
    getCheckinRecord(sessionId, proctorId) {
      const list = Array.isArray(this._checkinsList) ? this._checkinsList : [];
      const sid = String(sessionId || '');
      const pid = String(proctorId || '');
      return list.find(c => String(c.sessionId) === sid && String(c.proctorId) === pid) || null;
    }

    isCheckinSessionOpen(sessionId) {
      if (!appState.isExamDayCheckinEnabled()) return false;
      const openList = Array.isArray(this._openCheckinSessions) ? this._openCheckinSessions : [];
      return openList.some(id => String(id) === String(sessionId || ''));
    }

    async ensureCheckinsLoaded(force = false) {
      if (typeof fetch !== 'function') return;
      if (!appState.isExamDayCheckinEnabled()) return;
      const now = Date.now();
      if (!force && this._checkinsLoadedAt && (now - this._checkinsLoadedAt) < 2500) return;
      if (this._checkinsFetching) return;
      this._checkinsFetching = true;
      try {
        const res = await fetch('/api/checkins').then(r => r.json());
        if (res?.ok && Array.isArray(res.checkins)) {
          const openSessions = Array.isArray(res.openSessions) ? res.openSessions : [];
          const prevSig = this._checkinsFingerprint || '';
          const nextSig = JSON.stringify({
            open: openSessions,
            rows: res.checkins.map(c => `${c.sessionId}|${c.proctorId}|${c.status}|${c.updatedAt}`)
          });
          this._checkinsList = res.checkins;
          this._openCheckinSessions = openSessions;
          this._checkinsLoadedAt = Date.now();
          this._checkinsFingerprint = nextSig;
          const canRenderNow = (!this.activeModal || this.activeModal.type === 'checkin-room-detail') && !this._isDragging;
          if ((force || prevSig !== nextSig) && canRenderNow) {
            this.render();
          }
        }
      } catch (e) {
        // Offline / server busy
      } finally {
        this._checkinsFetching = false;
      }
    }

    _startCheckinLivePoll() {
      if (this._checkinPollTimer) return;
      if (typeof window === 'undefined' || !appState.isExamDayCheckinEnabled()) return;
      this.ensureCheckinsLoaded(false);
      this._checkinPollTimer = setInterval(() => {
        if (!appState.isExamDayCheckinEnabled()) {
          this._stopCheckinLivePoll();
          return;
        }
        const shouldPoll = this.currentTab === 'checkin' || this.currentTab === 'my-profile';
        if (!shouldPoll) {
          this._stopCheckinLivePoll();
          return;
        }
        if (typeof document !== 'undefined' && document.hidden) return;
        this.ensureCheckinsLoaded(false);
      }, 4500);
    }

    _stopCheckinLivePoll() {
      if (this._checkinPollTimer) {
        clearInterval(this._checkinPollTimer);
        this._checkinPollTimer = null;
      }
    }

    async toggleCheckinSessionOpen(sessionId, isOpen) {
      if (!sessionId) return false;
      try {
        const res = await fetch('/api/checkins/session-toggle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, isOpen: Boolean(isOpen) })
        }).then(r => r.json());
        if (!res?.ok) {
          this.showToast(res?.error || 'เปลี่ยนสถานะรอบเช็คอินไม่สำเร็จ', 'error');
          return false;
        }
        this._openCheckinSessions = Array.isArray(res.openSessions) ? res.openSessions : [];
        this._checkinsLoadedAt = Date.now();
        this._checkinsFingerprint = JSON.stringify({
          open: this._openCheckinSessions,
          rows: (this._checkinsList || []).map(c => `${c.sessionId}|${c.proctorId}|${c.status}|${c.updatedAt}`)
        });
        this.showToast(
          isOpen
            ? `เปิดรับเช็คอินรอบ ${sessionId} แล้ว (ปุ่มรายงานตัวจะแสดงบนหน้าอาจารย์เฉพาะรอบนี้)`
            : `ปิดรับเช็คอินรอบ ${sessionId} แล้ว`,
          isOpen ? 'success' : 'info'
        );
        this.render();
        return true;
      } catch (e) {
        this.showToast('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้', 'error');
        return false;
      }
    }

    async submitCheckinMark({ sessionId, proctorId, roomId = null, role = null, status = 'checked_in', note = '', source = 'web' }) {
      try {
        const res = await fetch('/api/checkins/mark', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, proctorId, roomId, role, status, note, source })
        }).then(r => r.json());

        if (!res?.ok) {
          this.showToast(res?.error || 'ไม่สามารถบันทึกการเช็คอินได้', 'error');
          return false;
        }

        const sid = String(sessionId);
        const pid = String(proctorId);
        const cur = Array.isArray(this._checkinsList)
          ? this._checkinsList.filter(c => !(String(c.sessionId) === sid && String(c.proctorId) === pid))
          : [];
        if (!res.cleared && res.checkin) {
          cur.unshift(res.checkin);
        }
        this._checkinsList = cur;
        this._checkinsLoadedAt = Date.now();
        this._checkinsFingerprint = JSON.stringify({
          open: this._openCheckinSessions || [],
          rows: cur.map(c => `${c.sessionId}|${c.proctorId}|${c.status}|${c.updatedAt}`)
        });

        if (res.cleared) {
          this.showToast('ยกเลิกสถานะเช็คอินแล้ว', 'info');
        } else if (status === 'late') {
          this.showToast('บันทึกสถานะ "กำลังเดินทาง" เรียบร้อยแล้ว', 'warning');
        } else {
          this.showToast('บันทึกรายงานตัวเข้าห้องสอบเรียบร้อยแล้ว', 'success');
        }
        this.render();
        return true;
      } catch (e) {
        this.showToast('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อบันทึกเช็คอินได้', 'error');
        return false;
      }
    }

    _buildCheckinBoardModel(overrideSessionId = null) {
      const sessions = appState.sessions || [];
      const activeAssigns = (appState.assignments && appState.assignments.length > 0)
        ? appState.assignments
        : (appState.confirmedAssignments || []);

      if (!overrideSessionId && (!this.checkinSessionId || !sessions.some(s => String(s.id) === String(this.checkinSessionId)))) {
        const firstOpen = sessions.find(s => this.isCheckinSessionOpen(s.id));
        const firstWithAssign = sessions.find(s => activeAssigns.some(a => String(a.sessionId) === String(s.id)));
        this.checkinSessionId = (firstOpen || firstWithAssign || sessions[0])?.id || '';
      }

      const targetSid = overrideSessionId || this.checkinSessionId;
      const selectedSession = sessions.find(s => String(s.id) === String(targetSid)) || null;
      const sid = selectedSession?.id || '';
      const sessionAssigns = activeAssigns.filter(a => String(a.sessionId) === String(sid));
      const proctorMap = new Map((appState.proctors || []).map(p => [String(p.id), p]));

      const rooms = (appState.rooms || []).slice().sort((a, b) => {
        const na = Number(a.roomNumber) || 999;
        const nb = Number(b.roomNumber) || 999;
        return na - nb;
      });

      const roomCardsData = rooms.map(room => {
        const rAssigns = sessionAssigns
          .filter(a => String(a.roomId) === String(room.id) && a.role !== 'reserve')
          .sort((a, b) => (a.role === 'chief' ? 0 : 1) - (b.role === 'chief' ? 0 : 1));
        const items = rAssigns.map(a => {
          const p = proctorMap.get(String(a.proctorId));
          const ck = this.getCheckinRecord(sid, a.proctorId);
          return { assign: a, proctor: p, checkin: ck };
        });
        const total = items.length;
        const checkedCount = items.filter(x => x.checkin?.status === 'checked_in').length;
        const lateCount = items.filter(x => x.checkin?.status === 'late').length;
        let roomState = 'pending';
        if (total > 0 && checkedCount >= total) roomState = 'ready';
        else if (checkedCount > 0 || lateCount > 0) roomState = 'partial';
        return { room, items, total, checkedCount, lateCount, roomState };
      });

      const reserveAssigns = sessionAssigns
        .filter(a => a.role === 'reserve')
        .map(a => ({
          assign: a,
          proctor: proctorMap.get(String(a.proctorId)),
          checkin: this.getCheckinRecord(sid, a.proctorId)
        }));

      const totalRoomsActive = roomCardsData.filter(rc => rc.total > 0).length;
      const readyRoomsCount = roomCardsData.filter(rc => rc.roomState === 'ready').length;
      const totalProctors = sessionAssigns.length;
      const totalCheckedIn = sessionAssigns.filter(a => this.getCheckinRecord(sid, a.proctorId)?.status === 'checked_in').length;
      const totalLate = sessionAssigns.filter(a => this.getCheckinRecord(sid, a.proctorId)?.status === 'late').length;
      const totalPending = Math.max(0, totalProctors - totalCheckedIn);
      const checkedPct = totalProctors > 0 ? Math.round((totalCheckedIn / totalProctors) * 100) : 0;
      const reserveCheckedIn = reserveAssigns.filter(x => x.checkin?.status === 'checked_in').length;
      const isSelectedOpen = this.isCheckinSessionOpen(sid);

      return {
        sessions,
        activeAssigns,
        selectedSession,
        sid,
        rooms,
        roomCardsData,
        reserveAssigns,
        totalRoomsActive,
        readyRoomsCount,
        totalProctors,
        totalCheckedIn,
        totalLate,
        totalPending,
        checkedPct,
        reserveCheckedIn,
        isSelectedOpen
      };
    }

    _formatBuildingLabel(building) {
      const b = String(building || 'อาคาร 17').trim();
      return b.startsWith('อาคาร') ? b : `อาคาร ${b}`;
    }

    _renderCheckinBoardInner(m) {
      const {
        sessions, activeAssigns, selectedSession, sid, rooms,
        roomCardsData, reserveAssigns, totalRoomsActive, readyRoomsCount,
        totalProctors, totalCheckedIn, totalLate, totalPending,
        checkedPct, reserveCheckedIn, isSelectedOpen
      } = m;

      const curFilter = this.checkinRoomFilter || 'all';
      const filteredRooms = roomCardsData.filter(rc => {
        if (curFilter === 'ready') return rc.roomState === 'ready';
        if (curFilter === 'pending') return rc.roomState !== 'ready';
        return true;
      });

      const broadcastRes = this._checkinBroadcastResult && this._checkinBroadcastResult.sessionId === sid
        ? this._checkinBroadcastResult
        : null;

      return `
        <div style="display: flex; flex-direction: column; gap: 14px;">
          <!-- แถบเลือกรอบสอบและปุ่มควบคุม -->
          <div style="display: flex; flex-direction: column; gap: 10px;">
            <div class="checkin-session-pills" role="tablist" aria-label="เลือกรอบสอบ">
              ${sessions.map(s => {
                const isAct = String(s.id) === String(sid);
                const isOpen = this.isCheckinSessionOpen(s.id);
                const sTotal = activeAssigns.filter(a => String(a.sessionId) === String(s.id)).length;
                const sDone = activeAssigns.filter(a => String(a.sessionId) === String(s.id) && this.getCheckinRecord(s.id, a.proctorId)?.status === 'checked_in').length;
                return `
                  <button type="button" class="checkin-session-pill ${isAct ? 'active' : ''}" data-checkin-session="${this.escapeHtml(s.id)}" role="tab" aria-selected="${isAct}">
                    ${isOpen ? `<span class="checkin-pill-open-dot" title="เปิดรับเช็คอินอยู่"></span>` : ''}
                    <span class="checkin-pill-id">${this.escapeHtml(s.id)}</span>
                    <span class="checkin-pill-date">${this.escapeHtml(formatThaiDate(s.date))}</span>
                    <span class="checkin-pill-count ${sTotal > 0 && sDone >= sTotal ? 'is-full' : ''}">${sDone}/${sTotal}</span>
                  </button>
                `;
              }).join('')}
            </div>

            <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
              <div style="font-size: 12.5px; color: var(--text-muted); display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                ${selectedSession ? `
                  <span>รอบที่เลือก: <strong style="color: var(--text-main);">${this.escapeHtml(selectedSession.name)}</strong> (${this.escapeHtml(formatThaiTimeRange(selectedSession.startTime, selectedSession.endTime))})</span>
                ` : ''}
                <span class="badge" style="font-size: 11px; font-weight: 700; ${isSelectedOpen ? 'background: #ECFDF5; color: #065F46; border: 1px solid #A7F3D0;' : 'background: #F1F5F9; color: #475569; border: 1px solid #CBD5E1;'}">
                  ${isSelectedOpen ? 'เปิดให้เช็คอินหน้าอาจารย์อยู่' : 'ยังไม่เปิดเช็คอินหน้าอาจารย์'}
                </span>
              </div>

              <div class="checkin-top-actions" style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <button type="button" class="btn btn-primary btn-sm" id="btn-checkin-broadcast-telegram" ${this._checkinBroadcasting || !sid ? 'disabled' : ''} style="background: #0284C7; border-color: #0284C7; font-weight: 700; display: inline-flex; align-items: center; gap: 5px;">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                  <span>${this._checkinBroadcasting ? 'กำลังส่ง Telegram...' : 'เรียกเช็คอินทาง Telegram'}</span>
                </button>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-checkin-toggle-session-open" data-session-id="${this.escapeHtml(sid)}" data-next-open="${isSelectedOpen ? '0' : '1'}" style="font-weight: 600;">
                  ${isSelectedOpen ? 'ปิดรับเช็คอินรอบนี้' : 'เปิดเช็คอินรอบนี้ (หน้าเว็บ)'}
                </button>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-checkin-refresh" style="font-weight: 600;">
                  รีเฟรชสด
                </button>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-checkin-reset-session" ${totalCheckedIn === 0 && totalLate === 0 && !isSelectedOpen ? 'disabled' : ''} style="font-weight: 600; color: #B91C1C; border-color: rgba(220, 38, 38, 0.3);">
                  ล้างเช็คอินรอบนี้
                </button>
              </div>
            </div>
          </div>

          ${broadcastRes ? `
            <div style="padding: 10px 14px; border-radius: 8px; border: 1px solid var(--border-subtle); border-left: 4px solid ${broadcastRes.sentCount > 0 ? '#0284C7' : '#D97706'}; background: var(--bg-surface-elevated); display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
              <div style="font-size: 12.5px; color: var(--text-main); line-height: 1.5;">
                <strong>ส่งแจ้งเตือนเรียกเช็คอิน (${this.escapeHtml(broadcastRes.sessionName || sid)}):</strong>
                ส่งสำเร็จ <strong style="color: #0284C7;">${broadcastRes.sentCount} ท่าน</strong>
                ${broadcastRes.skippedCheckedInCount > 0 ? ` • รายงานตัวแล้ว <strong>${broadcastRes.skippedCheckedInCount} ท่าน</strong>` : ''}
                ${broadcastRes.unlinkedCount > 0 ? ` • ยังไม่เชื่อม Telegram <strong style="color: #B45309;">${broadcastRes.unlinkedCount} ท่าน</strong>` : ''}
                • เปิดปุ่มรายงานตัวบนหน้าเว็บอาจารย์เฉพาะรอบ <strong>${this.escapeHtml(sid)}</strong> แล้ว
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-dismiss-checkin-broadcast">ปิด</button>
            </div>
          ` : ''}

          <!-- กล่อง KPI 4 ช่อง สไตล์เดียวกับหน้าข้อมูลผู้ดูแลระบบ (กดกรองตารางด้านล่างได้) -->
          <div class="unified-kpi-grid">
            <div class="card admin-stat-card-clickable is-accent-slate ${curFilter === 'all' ? 'is-active' : ''}" data-checkin-filter="all" role="button" tabindex="0" aria-pressed="${curFilter === 'all'}" title="คลิกเพื่อแสดงทุกห้องสอบ" style="border-left: 4px solid #334155;">
              <div class="card-body" style="padding: 13px 15px;">
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                  <span style="font-size: 12px; font-weight: 700; color: var(--text-muted); white-space: nowrap;">ห้องพร้อมสอบครบ</span>
                  ${curFilter === 'all' ? `<span class="kpi-active-eye is-slate" title="แสดงทั้งหมด">${icon('eye', 14)}</span>` : `<span style="font-size: 11px; font-weight: 600; color: #334155; white-space: nowrap;">ดูทั้งหมด</span>`}
                </div>
                <div style="font-size: 21px; font-weight: 800; color: ${totalRoomsActive > 0 && readyRoomsCount >= totalRoomsActive ? '#059669' : 'var(--text-main)'}; margin-top: 4px;">
                  ${readyRoomsCount}/${totalRoomsActive || rooms.length} <span style="font-size: 12.5px; font-weight: 600; color: var(--text-muted);">ห้อง</span>
                </div>
                <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">อาคาร 17 ศูนย์สอบ CBT</div>
              </div>
            </div>

            <div class="card admin-stat-card-clickable is-accent-teal ${curFilter === 'ready' ? 'is-active' : ''}" data-checkin-filter="ready" role="button" tabindex="0" aria-pressed="${curFilter === 'ready'}" title="คลิกเพื่อกรองเฉพาะห้องที่พร้อมสอบครบ" style="border-left: 4px solid #0F766E;">
              <div class="card-body" style="padding: 13px 15px;">
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                  <span style="font-size: 12px; font-weight: 700; color: var(--text-muted); white-space: nowrap;">รายงานตัวแล้ว</span>
                  ${curFilter === 'ready' ? `<span class="kpi-active-eye is-teal" title="กำลังกรองห้องพร้อมครบ">${icon('eye', 14)}</span>` : `<span style="font-size: 11px; font-weight: 600; color: #0F766E; white-space: nowrap;">กรองพร้อมครบ</span>`}
                </div>
                <div style="font-size: 21px; font-weight: 800; color: #0F766E; margin-top: 4px;">
                  ${totalCheckedIn}/${totalProctors} <span style="font-size: 12.5px; font-weight: 600; color: var(--text-muted);">คน (${checkedPct}%)</span>
                </div>
                <div class="checkin-kpi-progress"><span style="width: ${checkedPct}%;"></span></div>
              </div>
            </div>

            <div class="card admin-stat-card-clickable ${totalPending > 0 ? 'is-accent-gold' : 'is-accent-slate'} ${curFilter === 'pending' ? 'is-active' : ''}" data-checkin-filter="pending" role="button" tabindex="0" aria-pressed="${curFilter === 'pending'}" title="คลิกเพื่อกรองเฉพาะห้องที่ยังรายงานตัวไม่ครบ" style="border-left: 4px solid ${totalPending > 0 ? '#D97706' : '#64748B'};">
              <div class="card-body" style="padding: 13px 15px;">
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                  <span style="font-size: 12px; font-weight: 700; color: var(--text-muted); white-space: nowrap;">รอรายงานตัว / เดินทาง</span>
                  ${curFilter === 'pending' ? `<span class="kpi-active-eye is-gold" title="กำลังกรองห้องที่ยังไม่ครบ">${icon('eye', 14)}</span>` : `<span style="font-size: 11px; font-weight: 600; color: ${totalPending > 0 ? '#B45309' : '#64748B'}; white-space: nowrap;">กรองยังไม่ครบ</span>`}
                </div>
                <div style="font-size: 21px; font-weight: 800; color: ${totalPending > 0 ? '#B45309' : '#059669'}; margin-top: 4px;">
                  ${totalPending} <span style="font-size: 12.5px; font-weight: 600; color: var(--text-muted);">คน</span>
                </div>
                <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">
                  ${totalLate > 0 ? `กำลังเดินทาง ${totalLate} คน` : (totalPending === 0 && totalProctors > 0 ? 'รายงานตัวครบทุกคนแล้ว' : 'ยังไม่มีแจ้งกำลังเดินทาง')}
                </div>
              </div>
            </div>

            <div class="card is-accent-indigo" style="border-left: 4px solid #4F46E5;">
              <div class="card-body" style="padding: 13px 15px;">
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                  <span style="font-size: 12px; font-weight: 700; color: var(--text-muted); white-space: nowrap;">ผู้คุมสำรองรอบนี้</span>
                  <span style="font-size: 11px; font-weight: 600; color: #4338CA; white-space: nowrap;">สำรอง</span>
                </div>
                <div style="font-size: 21px; font-weight: 800; color: #4338CA; margin-top: 4px;">
                  ${reserveAssigns.length} <span style="font-size: 12.5px; font-weight: 600; color: var(--text-muted);">คน</span>
                </div>
                <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">
                  ${reserveAssigns.length > 0 ? `รายงานตัวแล้ว ${reserveCheckedIn}/${reserveAssigns.length} คน` : 'ไม่มีตำแหน่งสำรองในรอบนี้'}
                </div>
              </div>
            </div>
          </div>

          <!-- ตารางเช็คอิน 10 ห้องแบบกระชับ (ดับเบิลคลิกแถว หรือกดไอคอนตาเพื่อเปิด Modal รายละเอียด/จัดการ) -->
          ${totalProctors === 0 ? `
            <div style="padding: 20px; text-align: center; color: var(--text-muted); border: 1px dashed var(--border-subtle); border-radius: 8px; font-size: 13px;">
              ยังไม่มีการมอบหมายผู้คุมสอบในรอบ <strong>${this.escapeHtml(selectedSession?.name || sid)}</strong>
            </div>
          ` : `
            <div class="checkin-table-wrap">
              <div class="checkin-table-hint">
                <span>แสดง <strong>${filteredRooms.length}</strong> จาก ${rooms.length} ห้องสอบ</span>
                <span>ดับเบิลคลิกที่แถวห้อง หรือกดปุ่ม ${icon('eye', 12)} เพื่อดูรายละเอียดและเช็คอิน/เปลี่ยนตัว</span>
              </div>
              ${filteredRooms.length === 0 ? `
                <div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 13px;">
                  ไม่พบห้องสอบที่ตรงกับเงื่อนไขที่กรองอยู่
                </div>
              ` : `
                <table class="data-table checkin-summary-table">
                  <thead>
                    <tr>
                      <th style="width: 205px;">ห้องสอบ</th>
                      <th style="width: 126px; text-align: center;">ความพร้อม</th>
                      <th>ผู้คุมสอบในห้อง &amp; สถานะรายงานตัว</th>
                      <th style="width: 58px; text-align: center;">ดู</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${filteredRooms.map(rc => {
                      const rCode = rc.room.roomCode || rc.room.code || rc.room.id;
                      const stateLabel = rc.roomState === 'ready'
                        ? `พร้อม (${rc.checkedCount}/${rc.total})`
                        : (rc.lateCount > 0
                          ? `กำลังเดินทาง (${rc.checkedCount}/${rc.total})`
                          : (rc.roomState === 'partial'
                            ? `บางส่วน (${rc.checkedCount}/${rc.total})`
                            : `รอ (${rc.checkedCount}/${rc.total})`));
                      return `
                        <tr class="checkin-table-row is-${rc.roomState}" data-checkin-room-id="${this.escapeHtml(rc.room.id)}" data-checkin-session-id="${this.escapeHtml(sid)}" title="ดับเบิลคลิกเพื่อดูและจัดการเช็คอินห้อง ${this.escapeHtml(rCode)}">
                          <td>
                            <div class="checkin-tbl-room-code">ห้อง ${rc.room.roomNumber || ''} • <strong>${this.escapeHtml(rCode)}</strong></div>
                            <div class="checkin-tbl-room-sub">${this.escapeHtml(rc.room.officialName || rc.room.name || '')} • ชั้น ${rc.room.floor || 1}</div>
                          </td>
                          <td style="text-align: center; white-space: nowrap;">
                            <span class="checkin-room-badge is-${rc.roomState}">${stateLabel}</span>
                          </td>
                          <td>
                            <div class="checkin-chips-row">
                              ${rc.items.map(({ assign, proctor, checkin }) => {
                                const pName = proctor ? appState.formatProctorDisplayName(proctor) : String(assign.proctorId);
                                const status = checkin?.status || 'pending';
                                const timeStr = checkin ? formatCheckinTimeHHMM(checkin.updatedAt || checkin.checkedInAt) : '';
                                const roleTag = assign.role === 'chief' ? 'หัวหน้า' : 'ผู้ช่วย';
                                const statusMark = status === 'checked_in'
                                  ? `✓ ${timeStr || 'แล้ว'}`
                                  : (status === 'late' ? '🕒 กำลังเดินทาง' : '');
                                return `
                                  <span class="checkin-name-chip is-${status}">
                                    <span class="checkin-chip-role ${assign.role === 'chief' ? 'is-chief' : ''}">${roleTag}</span>
                                    <span class="checkin-chip-name">${this.escapeHtml(pName)}</span>
                                    ${statusMark ? `<span class="checkin-chip-time">${this.escapeHtml(statusMark)}</span>` : ''}
                                  </span>
                                `;
                              }).join('')}
                            </div>
                          </td>
                          <td style="text-align: center;">
                            <button type="button" class="btn btn-secondary btn-sm btn-view-checkin-room" data-checkin-room-id="${this.escapeHtml(rc.room.id)}" data-checkin-session-id="${this.escapeHtml(sid)}" title="ดูรายละเอียดและเช็คอินห้อง ${this.escapeHtml(rCode)}" aria-label="ดูรายละเอียดห้อง ${this.escapeHtml(rCode)}" style="padding: 4px 8px;">
                              ${icon('eye', 14)}
                            </button>
                          </td>
                        </tr>
                      `;
                    }).join('')}
                    ${reserveAssigns.length > 0 && curFilter === 'all' ? `
                      <tr class="checkin-table-row is-${reserveCheckedIn >= reserveAssigns.length ? 'ready' : (reserveCheckedIn > 0 ? 'partial' : 'pending')}" data-checkin-room-id="__RESERVE__" data-checkin-session-id="${this.escapeHtml(sid)}" title="ดับเบิลคลิกเพื่อดูและจัดการผู้คุมสำรอง">
                        <td>
                          <div class="checkin-tbl-room-code"><strong>ผู้คุมสำรองประจำรอบ</strong></div>
                          <div class="checkin-tbl-room-sub">กองอำนวยการ • อาคาร 17</div>
                        </td>
                        <td style="text-align: center; white-space: nowrap;">
                          <span class="checkin-room-badge is-${reserveCheckedIn >= reserveAssigns.length ? 'ready' : (reserveCheckedIn > 0 ? 'partial' : 'pending')}">สำรอง (${reserveCheckedIn}/${reserveAssigns.length})</span>
                        </td>
                        <td>
                          <div class="checkin-chips-row">
                            ${reserveAssigns.map(({ assign, proctor, checkin }) => {
                              const pName = proctor ? appState.formatProctorDisplayName(proctor) : String(assign.proctorId);
                              const status = checkin?.status || 'pending';
                              const timeStr = checkin ? formatCheckinTimeHHMM(checkin.updatedAt || checkin.checkedInAt) : '';
                              return `
                                <span class="checkin-name-chip is-${status}">
                                  <span class="checkin-chip-role">สำรอง</span>
                                  <span class="checkin-chip-name">${this.escapeHtml(pName)}</span>
                                  ${status === 'checked_in' ? `<span class="checkin-chip-time">✓ ${this.escapeHtml(timeStr || 'แล้ว')}</span>` : ''}
                                </span>
                              `;
                            }).join('')}
                          </div>
                        </td>
                        <td style="text-align: center;">
                          <button type="button" class="btn btn-secondary btn-sm btn-view-checkin-room" data-checkin-room-id="__RESERVE__" data-checkin-session-id="${this.escapeHtml(sid)}" title="ดูรายละเอียดผู้คุมสำรอง" style="padding: 4px 8px;">
                            ${icon('eye', 14)}
                          </button>
                        </td>
                      </tr>
                    ` : ''}
                  </tbody>
                </table>
              `}
            </div>
          `}
        </div>
      `;
    }

    // Modal รายละเอียดและจัดการเช็คอินรายห้อง (เปิดเมื่อดับเบิลคลิกแถวห้องหรือกดปุ่มรูปตา)
    renderCheckinRoomDetailModal(modalData) {
      const sid = modalData?.sessionId || this.checkinSessionId;
      const roomId = modalData?.roomId || '';
      const m = this._buildCheckinBoardModel(sid);
      const isReserve = roomId === '__RESERVE__';
      const rc = isReserve
        ? null
        : m.roomCardsData.find(x => String(x.room.id) === String(roomId)) || null;
      const items = isReserve ? m.reserveAssigns : (rc?.items || []);
      const total = items.length;
      const checkedCount = items.filter(x => x.checkin?.status === 'checked_in').length;
      const lateCount = items.filter(x => x.checkin?.status === 'late').length;
      const roomState = total > 0 && checkedCount >= total ? 'ready' : ((checkedCount > 0 || lateCount > 0) ? 'partial' : 'pending');
      const stateLabel = roomState === 'ready'
        ? `พร้อมสอบครบ (${checkedCount}/${total})`
        : (lateCount > 0 ? `กำลังเดินทาง (${checkedCount}/${total})` : `รอรายงานตัว (${checkedCount}/${total})`);

      const rCode = rc ? (rc.room.roomCode || rc.room.code || rc.room.id) : 'กองอำนวยการ';
      const title = isReserve
        ? 'ผู้คุมสำรองประจำรอบ'
        : `ห้องสอบที่ ${rc?.room?.roomNumber || ''} • ${rCode}${rc?.room?.officialName ? ` : ${rc.room.officialName}` : ''}`;
      const subTitle = isReserve
        ? `กองอำนวยการ อาคาร 17 • ${m.selectedSession?.name || sid}`
        : `${this._formatBuildingLabel(rc?.room?.building)} ชั้น ${rc?.room?.floor || 1} • ความจุ ${rc?.room?.capacity || 0} ที่นั่ง • ${m.selectedSession?.name || sid}`;

      const sourceBadge = (src) => {
        if (src === 'telegram') return '<span class="checkin-source-tag is-tg">Telegram</span>';
        if (src === 'admin') return '<span class="checkin-source-tag is-admin">Admin</span>';
        return '<span class="checkin-source-tag is-web">เว็บ</span>';
      };

      return `
        <div class="modal-overlay">
          <div class="modal-content" style="max-width: 620px;">
            <div class="modal-header">
              <div style="min-width: 0; flex: 1;">
                <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                  <div class="card-title" style="margin: 0;">${this.escapeHtml(title)}</div>
                  <span class="checkin-room-badge is-${roomState}">${stateLabel}</span>
                </div>
                <div class="card-subtitle" style="margin-top: 3px;">${this.escapeHtml(subTitle)}</div>
              </div>
              <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
            </div>
            <div class="modal-body" style="display: flex; flex-direction: column; gap: 10px;">
              ${m.selectedSession ? `
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; padding: 8px 12px; border-radius: 8px; background: var(--bg-surface-elevated); border: 1px solid var(--border-subtle); font-size: 12.5px;">
                  <span>🗓 ${this.escapeHtml(formatThaiDate(m.selectedSession.date))} • เวลา <strong>${this.escapeHtml(formatThaiTimeRange(m.selectedSession.startTime, m.selectedSession.endTime))}</strong></span>
                  <span class="badge" style="font-size: 11px; font-weight: 700; ${m.isSelectedOpen ? 'background: #ECFDF5; color: #065F46; border: 1px solid #A7F3D0;' : 'background: #F1F5F9; color: #475569; border: 1px solid #CBD5E1;'}">
                    ${m.isSelectedOpen ? 'เปิดเช็คอินรอบนี้อยู่' : 'ยังไม่เปิดเช็คอินหน้าอาจารย์'}
                  </span>
                </div>
              ` : ''}

              ${items.length === 0 ? `
                <div style="padding: 20px; text-align: center; color: var(--text-muted); font-size: 13px;">ยังไม่มีผู้คุมสอบในรายการนี้</div>
              ` : items.map(({ assign, proctor, checkin }) => {
                const pName = proctor ? appState.formatProctorDisplayName(proctor) : String(assign.proctorId);
                const roleLbl = assign.role === 'chief' ? 'หัวหน้าห้อง' : (assign.role === 'reserve' ? 'สำรอง' : 'ผู้ช่วย');
                const roleCls = assign.role === 'chief' ? 'is-chief' : (assign.role === 'reserve' ? 'is-reserve' : 'is-assistant');
                const status = checkin?.status || 'pending';
                const timeStr = checkin ? formatCheckinTimeHHMM(checkin.updatedAt || checkin.checkedInAt) : '';
                return `
                  <div class="checkin-proctor-row is-${status}" style="padding: 11px 13px;">
                    <div class="checkin-proctor-info">
                      <div class="checkin-proctor-name-line">
                        <span class="checkin-role-pill ${roleCls}">${roleLbl}</span>
                        <strong class="checkin-proctor-name" style="font-size: 13.5px;">${this.escapeHtml(pName)}</strong>
                      </div>
                      <div class="checkin-proctor-meta">
                        ${status === 'checked_in'
                          ? `<span class="checkin-status-text is-ok">✓ รายงานตัวแล้ว ${timeStr ? `${timeStr} น.` : ''}</span> ${sourceBadge(checkin.source)}`
                          : (status === 'late'
                            ? `<span class="checkin-status-text is-late">🕒 กำลังเดินทาง ${timeStr ? `(${timeStr} น.)` : ''}</span> ${sourceBadge(checkin.source)}`
                            : `<span class="checkin-status-text is-pending">รอรายงานตัว</span>`)}
                        ${proctor?.phone && proctor.phone !== '081-000-0000'
                          ? `<a href="tel:${this.escapeHtml(proctor.phone)}" class="checkin-phone-link">${icon('phone', 11)} ${this.escapeHtml(proctor.phone)}</a>`
                          : ''}
                      </div>
                    </div>
                    <div class="checkin-proctor-actions">
                      ${status !== 'checked_in' ? `
                        <button type="button" class="btn btn-sm checkin-act-ok"
                          data-action="admin-checkin"
                          data-session-id="${this.escapeHtml(sid)}"
                          data-proctor-id="${this.escapeHtml(assign.proctorId)}"
                          data-room-id="${this.escapeHtml(isReserve ? '' : (rc?.room?.id || ''))}"
                          data-role="${this.escapeHtml(assign.role || 'assistant')}"
                          data-status="checked_in">
                          ✓ เช็คอินแทน
                        </button>
                      ` : ''}
                      ${status === 'pending' ? `
                        <button type="button" class="btn btn-sm btn-checkin-late"
                          data-action="admin-checkin"
                          data-session-id="${this.escapeHtml(sid)}"
                          data-proctor-id="${this.escapeHtml(assign.proctorId)}"
                          data-room-id="${this.escapeHtml(isReserve ? '' : (rc?.room?.id || ''))}"
                          data-role="${this.escapeHtml(assign.role || 'assistant')}"
                          data-status="late">
                          🕒 กำลังเดินทาง
                        </button>
                      ` : ''}
                      ${status !== 'pending' ? `
                        <button type="button" class="btn btn-secondary btn-sm checkin-act-undo"
                          data-action="admin-checkin"
                          data-session-id="${this.escapeHtml(sid)}"
                          data-proctor-id="${this.escapeHtml(assign.proctorId)}"
                          data-room-id="${this.escapeHtml(isReserve ? '' : (rc?.room?.id || ''))}"
                          data-role="${this.escapeHtml(assign.role || 'assistant')}"
                          data-status="clear">
                          ยกเลิก
                        </button>
                      ` : ''}
                      ${!isReserve ? `
                        <button type="button" class="btn btn-secondary btn-sm checkin-act-swap"
                          data-action="checkin-open-slot"
                          data-session-id="${this.escapeHtml(sid)}"
                          data-allocation-id="${this.escapeHtml(assign.allocationId || '')}"
                          data-room-id="${this.escapeHtml(rc?.room?.id || '')}"
                          data-role="${this.escapeHtml(assign.role || 'assistant')}"
                          data-assign-id="${this.escapeHtml(assign.id || '')}">
                          เปลี่ยนตัว
                        </button>
                      ` : ''}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      `;
    }

    // การ์ดเช็คอินวันสอบจริงแบบกาง/ย่อได้ วางในหน้า "ข้อมูลผู้ดูแลระบบ" คู่กับกล่องคำขอสลับตัวออนไลน์
    renderAdminCheckinCard() {
      if (!appState.isExamDayCheckinEnabled()) return '';
      this.ensureCheckinsLoaded(false);
      this._startCheckinLivePoll();

      const m = this._buildCheckinBoardModel();
      const openList = Array.isArray(this._openCheckinSessions) ? this._openCheckinSessions : [];
      const isExpanded = Boolean(this.isAdminCheckinCardOpen);
      const lastSyncStr = this._checkinsLoadedAt ? formatCheckinTimeHHMM(new Date(this._checkinsLoadedAt)) : '';

      return `
        <div class="card" id="admin-exam-checkin-card">
          <div class="card-header" style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
            <div style="min-width: 0; flex: 1;">
              <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                <div class="card-title" style="margin: 0;">เช็คอินวันสอบจริง (10 ห้องสอบ)</div>
                ${isExpanded ? `
                  <span class="checkin-live-pill">
                    <span class="checkin-live-dot"></span>
                    <span>อัปเดตสด${lastSyncStr ? ` • ${lastSyncStr} น.` : ''}</span>
                  </span>
                ` : ''}
                ${openList.length > 0 ? `
                  <span class="badge" style="font-size: 11px; font-weight: 700; background: #ECFDF5; color: #065F46; border: 1px solid #A7F3D0;">
                    เปิดรับเช็คอิน: ${openList.map(id => this.escapeHtml(id)).join(', ')}
                  </span>
                ` : `
                  <span class="badge" style="font-size: 11px; font-weight: 600; background: #F1F5F9; color: #475569; border: 1px solid #CBD5E1;">
                    ยังไม่ได้เปิดรอบเช็คอิน
                  </span>
                `}
              </div>
              <div class="card-subtitle" style="margin-top: 2px;">
                รอบ ${this.escapeHtml(m.sid || '-')} • พร้อมสอบ <strong>${m.readyRoomsCount}/${m.totalRoomsActive || m.rooms.length}</strong> ห้อง • รายงานตัวแล้ว <strong>${m.totalCheckedIn}/${m.totalProctors}</strong> คน
                ${m.totalLate > 0 ? ` • กำลังเดินทาง <strong>${m.totalLate}</strong> คน` : ''}
              </div>
            </div>
            <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
              <button type="button" class="btn ${isExpanded ? 'btn-secondary' : 'btn-primary'} btn-sm" id="btn-toggle-admin-checkin-card" style="font-weight: 700; ${isExpanded ? '' : 'background: #3B1F54; border-color: #3B1F54;'}">
                ${isExpanded ? 'ซ่อนตาราง ▴' : 'เปิดดู 10 ห้อง ▾'}
              </button>
            </div>
          </div>

          ${isExpanded ? `
            <div class="card-body" style="padding: 16px;">
              ${this._renderCheckinBoardInner(m)}
            </div>
          ` : ''}
        </div>
      `;
    }

    renderCheckinTab() {
      if (!appState.isExamDayCheckinEnabled()) {
        return `
          <div class="card" style="padding: 36px 24px; text-align: center; max-width: 620px; margin: 20px auto;">
            <div style="color: var(--text-muted); margin-bottom: 12px;">${icon('check-circle', 40)}</div>
            <h3 style="margin: 0 0 8px 0; font-size: 18px; color: var(--text-main);">ระบบเช็คอินวันสอบจริงถูกปิดใช้งานอยู่</h3>
            <p style="margin: 0 0 18px 0; font-size: 13.5px; color: var(--text-muted); line-height: 1.55;">
              ผู้ดูแลระบบสามารถเปิดใช้งานฟีเจอร์นี้ได้ทุกเมื่อที่หน้า <strong>ตั้งค่าระบบ → ฟีเจอร์วันสอบจริง</strong>
            </p>
            <button type="button" class="btn btn-primary btn-sm" id="btn-checkin-goto-settings">
              ไปที่หน้าตั้งค่าระบบ
            </button>
          </div>
        `;
      }
      this.ensureCheckinsLoaded(false);
      const m = this._buildCheckinBoardModel();
      return `
        <div class="card">
          <div class="card-body" style="padding: 18px 20px;">
            ${this._renderCheckinBoardInner(m)}
          </div>
        </div>
      `;
    }
  };

  for (const name of Object.getOwnPropertyNames(Mixin.prototype)) {
    if (name !== 'constructor') {
      AppViewClass.prototype[name] = Mixin.prototype[name];
    }
  }
}
