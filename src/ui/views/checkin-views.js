/**
 * ระบบเช็คอินวันสอบจริงสำหรับผู้ดูแลระบบ (Admin Live Exam-Day Check-in Card & Single-Level Modal)
 * - หน้าข้อมูลผู้ดูแลระบบ: แสดงเป็นแถวรายการรอบที่เปิดเช็คอินแล้ว (สไตล์เดียวกับคำขอสลับตัวออนไลน์)
 * - ดับเบิลคลิกแถว หรือกดปุ่ม 👁: เปิดหน้าต่าง Modal ตาราง 10 ห้องชั้นเดียวจบ (ไม่ต้องเปิดซ้อน)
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
          const canRenderNow = (!this.activeModal || this.activeModal.type === 'checkin-session-board') && !this._isDragging;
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
        const shouldPoll = this.currentTab === 'checkin' || this.currentTab === 'my-profile' || this.activeModal?.type === 'checkin-session-board';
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

    // การ์ดเช็คอินวันสอบจริงในหน้า "ข้อมูลผู้ดูแลระบบ" (สไตล์เดียวกับคำขอสลับตัวออนไลน์: แถวเรียบ ดับเบิลคลิกหรือกด 👁 เปิด Modal ตาราง 10 ห้องชั้นเดียวจบ)
    renderAdminCheckinCard() {
      if (!appState.isExamDayCheckinEnabled()) return '';
      this.ensureCheckinsLoaded(false);
      this._startCheckinLivePoll();

      const sessions = appState.sessions || [];
      const openSet = new Set((this._openCheckinSessions || []).map(String));
      const hasRecordsSet = new Set((this._checkinsList || []).map(c => String(c.sessionId)));

      const activeSessions = sessions.filter(s => openSet.has(String(s.id)) || hasRecordsSet.has(String(s.id)));
      const showQuickPicker = Boolean(this._showCheckinQuickOpenPicker);
      const closedSessions = sessions.filter(s => !openSet.has(String(s.id)));

      return `
        <div class="card" id="admin-exam-checkin-card">
          <div class="card-header" style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
            <div>
              <div class="card-title">เช็คอินวันสอบจริง (${activeSessions.length} รอบ)</div>
              <div class="card-subtitle">แสดงเฉพาะรอบที่เปิดเช็คอินแล้ว • ดับเบิลคลิกที่แถวหรือกดปุ่มรูปตาเพื่อเปิดตาราง 10 ห้อง</div>
            </div>
            <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
              ${closedSessions.length > 0 ? `
                <button type="button" class="btn btn-secondary btn-sm" id="btn-toggle-checkin-quick-open" style="font-weight: 600;">
                  ${showQuickPicker ? 'ยกเลิก' : '+ เปิดรอบเช็คอิน'}
                </button>
              ` : ''}
            </div>
          </div>

          <div class="card-body">
            ${showQuickPicker && closedSessions.length > 0 ? `
              <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 10px 12px; margin-bottom: 12px; border-radius: 8px; border: 1px dashed var(--border-subtle); background: var(--bg-surface-elevated);">
                <span style="font-size: 12.5px; font-weight: 700; color: var(--text-main);">เลือกรอบสอบ:</span>
                <select class="form-select" id="select-quick-open-checkin-session" style="flex: 1; min-width: 210px; max-width: 360px; height: 34px; font-size: 12.5px;">
                  ${closedSessions.map(s => `<option value="${this.escapeHtml(s.id)}">${this.escapeHtml(s.id)} — ${this.escapeHtml(s.name)} (${formatThaiDate(s.date)})</option>`).join('')}
                </select>
                <button type="button" class="btn btn-primary btn-sm" id="btn-confirm-quick-open-web" style="background: #059669; border-color: #059669; font-weight: 700;">
                  เปิดรับเช็คอินบนเว็บ
                </button>
                <button type="button" class="btn btn-primary btn-sm" id="btn-confirm-quick-open-tg" style="background: #0284C7; border-color: #0284C7; font-weight: 700;">
                  เปิด + เรียกทาง Telegram
                </button>
              </div>
            ` : ''}

            ${activeSessions.length === 0 ? `
              <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; text-align: center; padding: 24px 16px; border: 1px dashed var(--border-subtle); border-radius: 10px; background: var(--bg-surface-elevated, #F8FAFC); color: var(--text-muted);">
                <div style="opacity: 0.45;">${icon('check-circle', 24)}</div>
                <div style="font-size: 13.5px; font-weight: 600; color: var(--text-main);">ยังไม่มีรอบสอบที่เปิดรับเช็คอินในขณะนี้</div>
                <div style="font-size: 12px;">กดปุ่ม <strong>ส่งแจ้งเตือน (Telegram) ➔ เรียกเช็คอินวันสอบจริง</strong> หรือปุ่ม <strong>+ เปิดรอบเช็คอิน</strong> ด้านบนเพื่อเริ่มติดตามการรายงานตัว</div>
              </div>
            ` : `
              <div style="display: flex; flex-direction: column; gap: 0;">
                ${activeSessions.map(s => {
                  const m = this._buildCheckinBoardModel(s.id);
                  const isOpen = openSet.has(String(s.id));
                  const allReady = m.totalRoomsActive > 0 && m.readyRoomsCount >= m.totalRoomsActive;
                  return `
                    <div class="admin-swap-row admin-checkin-session-row" data-checkin-session-open="${this.escapeHtml(s.id)}" title="ดับเบิลคลิกเพื่อเปิดตารางเช็คอิน 10 ห้อง">
                      <div style="font-size: 13px; line-height: 1.45; min-width: 0; flex: 1;">
                        <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                          <strong>${this.escapeHtml(s.name)}</strong>
                          <span style="font-size: 12px; color: var(--text-muted);">(${this.escapeHtml(s.id)} • ${this.escapeHtml(formatThaiDate(s.date))})</span>
                          <span class="badge" style="font-size: 11px; font-weight: 700; ${isOpen ? 'background: #ECFDF5; color: #065F46; border: 1px solid #A7F3D0;' : 'background: #F1F5F9; color: #475569; border: 1px solid #CBD5E1;'}">
                            ${isOpen ? 'เปิดรับเช็คอินอยู่' : 'ปิดรับแล้ว'}
                          </span>
                          ${allReady ? `<span class="badge" style="font-size: 11px; font-weight: 700; background: #DCFCE7; color: #15803D; border: 1px solid #86EFAC;">พร้อมสอบครบ</span>` : ''}
                        </div>
                        <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
                          เวลา ${this.escapeHtml(formatThaiTimeRange(s.startTime, s.endTime))}
                          • พร้อมสอบ <strong style="color: var(--text-main);">${m.readyRoomsCount}/${m.totalRoomsActive || m.rooms.length}</strong> ห้อง
                          • รายงานตัวแล้ว <strong style="color: #059669;">${m.totalCheckedIn}/${m.totalProctors}</strong> คน
                          ${m.totalLate > 0 ? `• กำลังเดินทาง <strong style="color: #B45309;">${m.totalLate}</strong> คน` : ''}
                        </div>
                      </div>
                      <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
                        <button type="button" class="btn btn-secondary btn-sm btn-open-checkin-session-modal" data-checkin-session-open="${this.escapeHtml(s.id)}" title="เปิดตารางเช็คอิน 10 ห้อง" aria-label="เปิดตารางเช็คอิน 10 ห้อง" style="padding: 5px 8px;">
                          ${icon('eye', 14)}
                        </button>
                        <button type="button" class="btn btn-secondary btn-sm btn-reset-checkin-session-row" data-checkin-session-reset="${this.escapeHtml(s.id)}" title="ล้างและปิดรอบเช็คอินนี้" aria-label="ล้างและปิดรอบเช็คอินนี้" style="padding: 5px 8px; color: #DC2626; border-color: rgba(220, 38, 38, 0.25);">
                          ${icon('trash', 14)}
                        </button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          </div>
        </div>
      `;
    }

    // Modal ตารางเช็คอิน 10 ห้องแบบชั้นเดียวจบ (เปิดจากดับเบิลคลิกแถวหรือกดปุ่ม 👁 — ไม่ต้องเปิดหน้าต่างซ้อนอีก)
    renderCheckinSessionBoardModal(modalData) {
      const sid = modalData?.sessionId || this.checkinSessionId;
      const m = this._buildCheckinBoardModel(sid);
      const {
        selectedSession, rooms, roomCardsData, reserveAssigns,
        totalRoomsActive, readyRoomsCount, totalProctors, totalCheckedIn,
        totalLate, totalPending, checkedPct, reserveCheckedIn, isSelectedOpen
      } = m;

      const curFilter = this.checkinRoomFilter || 'all';
      const filteredRooms = roomCardsData.filter(rc => {
        if (curFilter === 'ready') return rc.roomState === 'ready';
        if (curFilter === 'pending') return rc.roomState !== 'ready';
        return true;
      });
      const lastSyncStr = this._checkinsLoadedAt ? formatCheckinTimeHHMM(new Date(this._checkinsLoadedAt)) : '';
      const broadcastRes = this._checkinBroadcastResult && this._checkinBroadcastResult.sessionId === m.sid
        ? this._checkinBroadcastResult
        : null;

      const sourceBadge = (src) => {
        if (src === 'telegram') return '<span class="checkin-source-tag is-tg">Telegram</span>';
        if (src === 'admin') return '<span class="checkin-source-tag is-admin">Admin</span>';
        return '<span class="checkin-source-tag is-web">เว็บ</span>';
      };

      return `
        <div class="modal-overlay">
          <div class="modal-content checkin-board-modal-content" style="max-width: 1020px; width: 96vw;">
            <div class="modal-header" style="gap: 10px; flex-wrap: wrap;">
              <div style="min-width: 0; flex: 1;">
                <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                  <div class="card-title" style="margin: 0; font-size: 16.5px;">
                    ตารางเช็คอินวันสอบจริง — ${this.escapeHtml(selectedSession?.name || m.sid)} (${this.escapeHtml(m.sid)})
                  </div>
                  <span class="checkin-live-pill">
                    <span class="checkin-live-dot"></span>
                    <span>อัปเดตสด${lastSyncStr ? ` • ${lastSyncStr} น.` : ''}</span>
                  </span>
                </div>
                <div class="card-subtitle" style="margin-top: 2px;">
                  ${selectedSession ? `${this.escapeHtml(formatThaiDate(selectedSession.date))} • เวลา ${this.escapeHtml(formatThaiTimeRange(selectedSession.startTime, selectedSession.endTime))}` : ''}
                  • สถานะหน้าอาจารย์: <strong style="color: ${isSelectedOpen ? '#059669' : 'var(--text-muted)'};">${isSelectedOpen ? 'เปิดรับเช็คอินอยู่' : 'ปิดรับอยู่'}</strong>
                </div>
              </div>
              <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <button type="button" class="btn btn-primary btn-sm" id="btn-checkin-broadcast-telegram" data-session-id="${this.escapeHtml(m.sid)}" ${this._checkinBroadcasting || !m.sid ? 'disabled' : ''} style="background: #0284C7; border-color: #0284C7; font-weight: 700; display: inline-flex; align-items: center; gap: 5px;">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                  <span>${this._checkinBroadcasting ? 'กำลังส่ง...' : 'เรียกเช็คอิน Telegram'}</span>
                </button>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-checkin-toggle-session-open" data-session-id="${this.escapeHtml(m.sid)}" data-next-open="${isSelectedOpen ? '0' : '1'}" style="font-weight: 600;">
                  ${isSelectedOpen ? 'ปิดรับเช็คอิน' : 'เปิดรับบนเว็บ'}
                </button>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-checkin-reset-session" data-session-id="${this.escapeHtml(m.sid)}" ${totalCheckedIn === 0 && totalLate === 0 && !isSelectedOpen ? 'disabled' : ''} style="font-weight: 600; color: #B91C1C; border-color: rgba(220, 38, 38, 0.3);">
                  ล้างรอบนี้
                </button>
                <button class="btn btn-secondary btn-sm" id="btn-close-modal" aria-label="ปิด">${icon('close', 14)}</button>
              </div>
            </div>

            <div class="modal-body" style="display: flex; flex-direction: column; gap: 12px; max-height: 78vh; overflow-y: auto; padding: 14px 18px;">
              ${broadcastRes ? `
                <div style="padding: 8px 12px; border-radius: 8px; border: 1px solid var(--border-subtle); border-left: 3.5px solid ${broadcastRes.sentCount > 0 ? '#0284C7' : '#D97706'}; background: var(--bg-surface-elevated); display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; font-size: 12.5px;">
                  <div>
                    <strong>ส่งเรียกเช็คอิน Telegram แล้ว:</strong>
                    ส่งสำเร็จ <strong style="color: #0284C7;">${broadcastRes.sentCount} ท่าน</strong>
                    ${broadcastRes.skippedCheckedInCount > 0 ? ` • รายงานตัวแล้ว <strong>${broadcastRes.skippedCheckedInCount} ท่าน</strong>` : ''}
                    ${broadcastRes.unlinkedCount > 0 ? ` • ยังไม่เชื่อม Telegram <strong style="color: #B45309;">${broadcastRes.unlinkedCount} ท่าน</strong>` : ''}
                  </div>
                  <button type="button" class="btn btn-secondary btn-sm" id="btn-dismiss-checkin-broadcast" style="padding: 2px 8px; font-size: 11.5px;">ปิด</button>
                </div>
              ` : ''}

              <!-- กล่อง KPI 4 ช่องแบบกะทัดรัด พอดีสายตา ไม่ใหญ่เทอะทะ -->
              <div class="checkin-kpi-strip">
                <button type="button" class="checkin-kpi-tile is-slate ${curFilter === 'all' ? 'is-active' : ''}" data-checkin-filter="all" title="คลิกเพื่อแสดงทุกห้องสอบ">
                  <div class="checkin-kpi-tile-top">
                    <span class="checkin-kpi-tile-lbl">ห้องพร้อมสอบครบ</span>
                    <span class="checkin-kpi-tile-tag">${curFilter === 'all' ? 'ทั้งหมด' : 'ดูทั้งหมด'}</span>
                  </div>
                  <div class="checkin-kpi-tile-val">${readyRoomsCount}/${totalRoomsActive || rooms.length} <span>ห้อง</span></div>
                </button>

                <button type="button" class="checkin-kpi-tile is-teal ${curFilter === 'ready' ? 'is-active' : ''}" data-checkin-filter="ready" title="คลิกเพื่อกรองเฉพาะห้องที่พร้อมครบ">
                  <div class="checkin-kpi-tile-top">
                    <span class="checkin-kpi-tile-lbl">รายงานตัวแล้ว</span>
                    <span class="checkin-kpi-tile-tag">${checkedPct}%</span>
                  </div>
                  <div class="checkin-kpi-tile-val" style="color: #059669;">${totalCheckedIn}/${totalProctors} <span>คน</span></div>
                  <div class="checkin-kpi-progress" style="margin-top: 5px; height: 4px;"><span style="width: ${checkedPct}%;"></span></div>
                </button>

                <button type="button" class="checkin-kpi-tile is-amber ${curFilter === 'pending' ? 'is-active' : ''}" data-checkin-filter="pending" title="คลิกเพื่อกรองเฉพาะห้องที่ยังไม่ครบ">
                  <div class="checkin-kpi-tile-top">
                    <span class="checkin-kpi-tile-lbl">รอรายงานตัว / เดินทาง</span>
                    <span class="checkin-kpi-tile-tag">${totalLate > 0 ? `เดินทาง ${totalLate}` : 'ยังไม่ครบ'}</span>
                  </div>
                  <div class="checkin-kpi-tile-val" style="color: ${totalPending > 0 ? '#B45309' : '#059669'};">${totalPending} <span>คน</span></div>
                </button>

                <div class="checkin-kpi-tile is-indigo" style="cursor: default;">
                  <div class="checkin-kpi-tile-top">
                    <span class="checkin-kpi-tile-lbl">ผู้คุมสำรองรอบนี้</span>
                    <span class="checkin-kpi-tile-tag">สำรอง</span>
                  </div>
                  <div class="checkin-kpi-tile-val" style="color: #4338CA;">${reserveAssigns.length} <span>คน${reserveAssigns.length > 0 ? ` (มา ${reserveCheckedIn})` : ''}</span></div>
                </div>
              </div>

              <!-- ตาราง 10 ห้องครบจบในหน้าต่างเดียว (เห็นชื่อ สถานะ และกดเช็คอิน/เปลี่ยนตัวได้ทันที) -->
              <div class="checkin-table-wrap">
                ${filteredRooms.length === 0 ? `
                  <div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 13px;">
                    ไม่พบห้องสอบที่ตรงกับเงื่อนไขที่กรองอยู่
                  </div>
                ` : `
                  <table class="data-table checkin-summary-table checkin-modal-direct-table">
                    <thead>
                      <tr>
                        <th style="width: 175px;">ห้องสอบ</th>
                        <th style="width: 112px; text-align: center;">ความพร้อม</th>
                        <th>กรรมการคุมสอบ • สถานะ • จัดการ</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${filteredRooms.map(rc => {
                        const rCode = rc.room.roomCode || rc.room.code || rc.room.id;
                        const stateLabel = rc.roomState === 'ready'
                          ? `พร้อม (${rc.checkedCount}/${rc.total})`
                          : (rc.lateCount > 0
                            ? `เดินทาง (${rc.checkedCount}/${rc.total})`
                            : (rc.roomState === 'partial'
                              ? `บางส่วน (${rc.checkedCount}/${rc.total})`
                              : `รอ (${rc.checkedCount}/${rc.total})`));
                        return `
                          <tr class="checkin-direct-row is-${rc.roomState}">
                            <td>
                              <div class="checkin-tbl-room-code">ห้อง ${rc.room.roomNumber || ''} • <strong>${this.escapeHtml(rCode)}</strong></div>
                              <div class="checkin-tbl-room-sub">${this.escapeHtml(rc.room.officialName || rc.room.name || '')} • ชั้น ${rc.room.floor || 1}</div>
                            </td>
                            <td style="text-align: center; white-space: nowrap;">
                              <span class="checkin-room-badge is-${rc.roomState}">${stateLabel}</span>
                            </td>
                            <td>
                              <div class="checkin-inline-proctor-list">
                                ${rc.items.map(({ assign, proctor, checkin }) => {
                                  const pName = proctor ? appState.formatProctorDisplayName(proctor) : String(assign.proctorId);
                                  const roleTag = assign.role === 'chief' ? 'หัวหน้า' : 'ผู้ช่วย';
                                  const status = checkin?.status || 'pending';
                                  const timeStr = checkin ? formatCheckinTimeHHMM(checkin.updatedAt || checkin.checkedInAt) : '';
                                  return `
                                    <div class="checkin-inline-proctor-item is-${status}">
                                      <div class="checkin-inline-proctor-left">
                                        <span class="checkin-chip-role ${assign.role === 'chief' ? 'is-chief' : ''}">${roleTag}</span>
                                        <strong class="checkin-inline-name">${this.escapeHtml(pName)}</strong>
                                        ${proctor?.phone && proctor.phone !== '081-000-0000'
                                          ? `<a href="tel:${this.escapeHtml(proctor.phone)}" class="checkin-phone-link">${icon('phone', 11)} ${this.escapeHtml(proctor.phone)}</a>`
                                          : ''}
                                        ${status === 'checked_in'
                                          ? `<span class="checkin-status-text is-ok">✓ ${timeStr ? `${timeStr} น.` : 'รายงานตัวแล้ว'}</span> ${sourceBadge(checkin.source)}`
                                          : (status === 'late'
                                            ? `<span class="checkin-status-text is-late">🕒 กำลังเดินทาง</span> ${sourceBadge(checkin.source)}`
                                            : `<span class="checkin-status-text is-pending">รอรายงานตัว</span>`)}
                                      </div>
                                      <div class="checkin-inline-proctor-btns">
                                        ${status !== 'checked_in' ? `
                                          <button type="button" class="btn btn-sm checkin-act-ok" style="height: 26px; font-size: 11.5px !important; padding: 0 9px !important;"
                                            data-action="admin-checkin"
                                            data-session-id="${this.escapeHtml(m.sid)}"
                                            data-proctor-id="${this.escapeHtml(assign.proctorId)}"
                                            data-room-id="${this.escapeHtml(rc.room.id)}"
                                            data-role="${this.escapeHtml(assign.role || 'assistant')}"
                                            data-status="checked_in">
                                            ✓ เช็คอิน
                                          </button>
                                        ` : `
                                          <button type="button" class="btn btn-secondary btn-sm checkin-act-undo" style="height: 26px; font-size: 11.5px !important; padding: 0 8px !important;"
                                            data-action="admin-checkin"
                                            data-session-id="${this.escapeHtml(m.sid)}"
                                            data-proctor-id="${this.escapeHtml(assign.proctorId)}"
                                            data-room-id="${this.escapeHtml(rc.room.id)}"
                                            data-role="${this.escapeHtml(assign.role || 'assistant')}"
                                            data-status="clear">
                                            ยกเลิก
                                          </button>
                                        `}
                                        <button type="button" class="btn btn-secondary btn-sm checkin-act-swap" style="height: 26px; font-size: 11.5px !important; padding: 0 8px !important;"
                                          data-action="checkin-open-slot"
                                          data-session-id="${this.escapeHtml(m.sid)}"
                                          data-allocation-id="${this.escapeHtml(assign.allocationId || '')}"
                                          data-room-id="${this.escapeHtml(rc.room.id)}"
                                          data-role="${this.escapeHtml(assign.role || 'assistant')}"
                                          data-assign-id="${this.escapeHtml(assign.id || '')}">
                                          เปลี่ยนตัว
                                        </button>
                                      </div>
                                    </div>
                                  `;
                                }).join('')}
                              </div>
                            </td>
                          </tr>
                        `;
                      }).join('')}
                      ${reserveAssigns.length > 0 && curFilter === 'all' ? `
                        <tr class="checkin-direct-row is-${reserveCheckedIn >= reserveAssigns.length ? 'ready' : (reserveCheckedIn > 0 ? 'partial' : 'pending')}">
                          <td>
                            <div class="checkin-tbl-room-code"><strong>ผู้คุมสำรอง</strong></div>
                            <div class="checkin-tbl-room-sub">กองอำนวยการ • อาคาร 17</div>
                          </td>
                          <td style="text-align: center; white-space: nowrap;">
                            <span class="checkin-room-badge is-${reserveCheckedIn >= reserveAssigns.length ? 'ready' : (reserveCheckedIn > 0 ? 'partial' : 'pending')}">สำรอง (${reserveCheckedIn}/${reserveAssigns.length})</span>
                          </td>
                          <td>
                            <div class="checkin-inline-proctor-list">
                              ${reserveAssigns.map(({ assign, proctor, checkin }) => {
                                const pName = proctor ? appState.formatProctorDisplayName(proctor) : String(assign.proctorId);
                                const status = checkin?.status || 'pending';
                                const timeStr = checkin ? formatCheckinTimeHHMM(checkin.updatedAt || checkin.checkedInAt) : '';
                                return `
                                  <div class="checkin-inline-proctor-item is-${status}">
                                    <div class="checkin-inline-proctor-left">
                                      <span class="checkin-chip-role">สำรอง</span>
                                      <strong class="checkin-inline-name">${this.escapeHtml(pName)}</strong>
                                      ${status === 'checked_in'
                                        ? `<span class="checkin-status-text is-ok">✓ ${timeStr ? `${timeStr} น.` : 'รายงานตัวแล้ว'}</span> ${sourceBadge(checkin.source)}`
                                        : `<span class="checkin-status-text is-pending">รอรายงานตัว</span>`}
                                    </div>
                                    <div class="checkin-inline-proctor-btns">
                                      ${status !== 'checked_in' ? `
                                        <button type="button" class="btn btn-sm checkin-act-ok" style="height: 26px; font-size: 11.5px !important; padding: 0 9px !important;"
                                          data-action="admin-checkin"
                                          data-session-id="${this.escapeHtml(m.sid)}"
                                          data-proctor-id="${this.escapeHtml(assign.proctorId)}"
                                          data-room-id=""
                                          data-role="reserve"
                                          data-status="checked_in">
                                          ✓ เช็คอิน
                                        </button>
                                      ` : `
                                        <button type="button" class="btn btn-secondary btn-sm checkin-act-undo" style="height: 26px; font-size: 11.5px !important; padding: 0 8px !important;"
                                          data-action="admin-checkin"
                                          data-session-id="${this.escapeHtml(m.sid)}"
                                          data-proctor-id="${this.escapeHtml(assign.proctorId)}"
                                          data-room-id=""
                                          data-role="reserve"
                                          data-status="clear">
                                          ยกเลิก
                                        </button>
                                      `}
                                    </div>
                                  </div>
                                `;
                              }).join('')}
                            </div>
                          </td>
                        </tr>
                      ` : ''}
                    </tbody>
                  </table>
                `}
              </div>
            </div>
          </div>
        </div>
      `;
    }

    renderCheckinTab() {
      return this.renderAdminCheckinCard();
    }
  };

  for (const name of Object.getOwnPropertyNames(Mixin.prototype)) {
    if (name !== 'constructor') {
      AppViewClass.prototype[name] = Mixin.prototype[name];
    }
  }
}
