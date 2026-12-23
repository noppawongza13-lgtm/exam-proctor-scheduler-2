/**
 * Unified 10-Room Architectural Floorplan Layout Engine (920 x 540 Canvas)
 * Matches the official BRU Building 17 Exam Room PDF blueprints 1:1 and supports
 * freeform drag-and-drop seat placement within room boundaries with WYSIWYG sync
 * across Admin Editor, Room Detail Modal, and A4 Landscape Print.
 */

export const ARCH_CANVAS_W = 920;
export const ARCH_CANVAS_H = 540;

/**
 * Returns the safe inner floor boundary inside walls/doors/projector for a room.
 */
export function getRoomFloorBounds(room) {
  const isRightSide = room?.doorPosition === 'right-side-two' || room?.doorPosition === 'right-side';
  const isLeftSide = room?.doorPosition === 'left-side-two' || room?.doorPosition === 'left-side';
  const isSlantedRight = room?.layoutType === 'trapezoid-rows' || room?.roomCode === '17201' || room?.code === '17201' || room?.id === 'R05';

  return {
    minX: isLeftSide ? 78 : 18,
    maxX: isRightSide ? (isSlantedRight ? 824 : 834) : 902,
    minY: 82,
    maxY: 526
  };
}

/**
 * Architectural SVG primitives shared by Admin Editor, Room Detail, and A4 Print.
 */
export function getArchSvgAssets() {
  return {
    projectorSvg: `<svg width="58" height="28" viewBox="0 0 64 30" fill="none" aria-hidden="true">
      <rect x="2" y="4" width="60" height="22" rx="3" stroke="#334155" stroke-width="1.8" fill="#E5E7EB"/>
      <line x1="6" y1="9" x2="26" y2="9" stroke="#334155" stroke-width="1.5"/>
      <line x1="6" y1="13" x2="26" y2="13" stroke="#334155" stroke-width="1.5"/>
      <line x1="6" y1="17" x2="26" y2="17" stroke="#334155" stroke-width="1.5"/>
      <line x1="6" y1="21" x2="26" y2="21" stroke="#334155" stroke-width="1.5"/>
      <circle cx="43" cy="15" r="8" stroke="#334155" stroke-width="1.8" fill="#FFFFFF"/>
      <circle cx="43" cy="15" r="4.5" stroke="#334155" stroke-width="1.5"/>
      <circle cx="43" cy="15" r="1.8" fill="#334155"/>
      <circle cx="56" cy="9" r="1.8" stroke="#334155" stroke-width="1.2"/>
      <rect x="8" y="26" width="6" height="3" fill="#334155"/>
      <rect x="50" y="26" width="6" height="3" fill="#334155"/>
    </svg>`,
    frontDoorLeftSvg: `<svg width="56" height="38" viewBox="0 0 64 44" fill="none" aria-hidden="true">
      <rect x="2" y="0" width="4" height="8" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
      <rect x="44" y="0" width="4" height="8" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
      <line x1="44" y1="6" x2="44" y2="42" stroke="#64748B" stroke-width="1.4"/>
      <path d="M 6 6 A 38 38 0 0 0 44 42" stroke="#64748B" stroke-width="1.2" fill="none"/>
    </svg>`,
    frontDoorRightSvg: `<svg width="56" height="38" viewBox="0 0 64 44" fill="none" aria-hidden="true">
      <rect x="16" y="0" width="4" height="8" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
      <rect x="58" y="0" width="4" height="8" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
      <line x1="20" y1="6" x2="20" y2="42" stroke="#64748B" stroke-width="1.4"/>
      <path d="M 58 6 A 38 38 0 0 1 20 42" stroke="#64748B" stroke-width="1.2" fill="none"/>
    </svg>`,
    sideDoorRightTopSvg: `<svg width="42" height="56" viewBox="0 0 44 60" fill="none" aria-hidden="true">
      <rect x="36" y="4" width="8" height="4" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
      <rect x="36" y="50" width="8" height="4" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
      <line x1="38" y1="8" x2="2" y2="8" stroke="#64748B" stroke-width="1.4"/>
      <path d="M 2 8 A 38 42 0 0 0 38 50" stroke="#64748B" stroke-width="1.2" fill="none"/>
    </svg>`,
    sideDoorRightBottomSvg: `<svg width="42" height="56" viewBox="0 0 44 60" fill="none" aria-hidden="true">
      <rect x="36" y="4" width="8" height="4" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
      <rect x="36" y="50" width="8" height="4" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
      <line x1="38" y1="50" x2="2" y2="50" stroke="#64748B" stroke-width="1.4"/>
      <path d="M 2 50 A 38 42 0 0 1 38 8" stroke="#64748B" stroke-width="1.2" fill="none"/>
    </svg>`,
    sideDoorLeftTopSvg: `<svg width="42" height="56" viewBox="0 0 44 60" fill="none" aria-hidden="true">
      <rect x="0" y="4" width="8" height="4" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
      <rect x="0" y="50" width="8" height="4" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
      <line x1="6" y1="8" x2="42" y2="8" stroke="#64748B" stroke-width="1.4"/>
      <path d="M 42 8 A 38 42 0 0 1 6 50" stroke="#64748B" stroke-width="1.2" fill="none"/>
    </svg>`,
    sideDoorLeftBottomSvg: `<svg width="42" height="56" viewBox="0 0 44 60" fill="none" aria-hidden="true">
      <rect x="0" y="4" width="8" height="4" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
      <rect x="0" y="50" width="8" height="4" fill="#FFFFFF" stroke="#64748B" stroke-width="1.2"/>
      <line x1="6" y1="50" x2="42" y2="50" stroke="#64748B" stroke-width="1.4"/>
      <path d="M 42 50 A 38 42 0 0 0 6 8" stroke="#64748B" stroke-width="1.2" fill="none"/>
    </svg>`,
    arrowDownSvg: `<svg width="18" height="28" viewBox="0 0 20 32" fill="none" aria-hidden="true"><path d="M7 1H13V19H18.5L10 30L1.5 19H7V1Z" fill="#F3F4F6" stroke="#CBD5E1" stroke-width="1.2"/></svg>`,
    arrowRightSvg: `<svg width="24" height="16" viewBox="0 0 28 18" fill="none" aria-hidden="true"><path d="M1 6H17V1.5L26.5 9L17 16.5V12H1V6Z" fill="#F3F4F6" stroke="#CBD5E1" stroke-width="1.2"/></svg>`
  };
}

/**
 * Generates the default PDF-faithful architectural layout (x, y, w, h, group)
 * for any of the 10 Building 17 exam rooms (or custom fallback room).
 */
export function buildDefaultFreeformLayout(room) {
  const seats = [];
  const labels = [];
  const arrows = [];
  const blanks = [];

  if (!room) {
    return { canvasW: ARCH_CANVAS_W, canvasH: ARCH_CANVAS_H, isCustomized: false, seats, labels, arrows, blanks };
  }

  const roomCode = String(room.roomCode || room.code || room.id || '');
  const isLeftSide = room.doorPosition === 'left-side-two' || room.doorPosition === 'left-side';
  const isRightSide = room.doorPosition === 'right-side-two' || room.doorPosition === 'right-side';
  const isRoom4 = roomCode === '17111' || room.id === 'R04';
  const isRoom9 = roomCode === '17212' || room.id === 'R09';

  if (room.layoutType === 'trapezoid-rows' && Array.isArray(room.rows)) {
    // Room 5 (17201 - หงส์พันธ์ สโลป 80 ที่นั่ง 6 แถวขยายออก)
    const seatW = 34;
    const seatH = 36;
    const stepX = seatW - 1; // 33px (-1px shared border)
    const cx = 446;
    const aisleHalf = 17;
    const startY = 116;
    const pitchY = 66;

    room.rows.forEach((r, rIdx) => {
      const y = startY + rIdx * pitchY;
      const leftArr = Array.isArray(r.left) ? r.left : [];
      const rightArr = Array.isArray(r.right) ? r.right : [];
      const groupId = `row-${r.rowNum || rIdx + 1}`;

      const leftStartX = cx - aisleHalf - (leftArr.length * stepX + 1);
      leftArr.forEach((deskId, i) => {
        seats.push({
          deskId: Number(deskId),
          x: Math.round(leftStartX + i * stepX),
          y: Math.round(y),
          w: seatW,
          h: seatH,
          group: groupId
        });
      });

      const rightStartX = cx + aisleHalf;
      rightArr.forEach((deskId, i) => {
        seats.push({
          deskId: Number(deskId),
          x: Math.round(rightStartX + i * stepX),
          y: Math.round(y),
          w: seatW,
          h: seatH,
          group: groupId
        });
      });

      labels.push({
        text: `แถวที่ ${r.rowNum || rIdx + 1}`,
        x: Math.max(20, Math.round(leftStartX - 60)),
        y: Math.round(y + 9),
        orientation: 'horizontal'
      });
      if (rIdx < room.rows.length - 1) {
        arrows.push({
          dir: 'right',
          x: Math.max(36, Math.round(leftStartX - 30)),
          y: Math.round(y + seatH + 7)
        });
      }
    });
  } else if ((room.layoutType === 'staggered-rows' || room.layoutType === 'grid-rows') && Array.isArray(room.rows)) {
    // Room 6 (17205 - สุตปัญญา สับหว่าง 6 แถว) & Room 7 (17206 - วงษ์แก้ว 5 แถว)
    const isStaggered = room.layoutType === 'staggered-rows';
    const seatW = 60;
    const seatH = isStaggered ? 42 : 44;
    const stepX = seatW - 1; // 59px
    const leftStartX = 186;
    const rightStartX = 516;
    const startY = isStaggered ? 112 : 134;
    const pitchY = isStaggered ? 64 : 74;

    room.rows.forEach((r, rIdx) => {
      const y = startY + rIdx * pitchY;
      const leftArr = Array.isArray(r.left) ? r.left : null;
      const rightArr = Array.isArray(r.right) ? r.right : null;
      const groupId = `row-${r.rowNum || rIdx + 1}`;

      if (leftArr && leftArr.length > 0) {
        leftArr.forEach((deskId, i) => {
          seats.push({
            deskId: Number(deskId),
            x: Math.round(leftStartX + i * stepX),
            y: Math.round(y),
            w: seatW,
            h: seatH,
            group: groupId
          });
        });
        labels.push({
          text: `แถวที่ ${r.rowNum || rIdx + 1}`,
          x: leftStartX - 88,
          y: Math.round(y + 12),
          orientation: 'horizontal'
        });
        arrows.push({
          dir: 'right',
          x: leftStartX - 34,
          y: Math.round(y + seatH / 2 - 8)
        });
      }

      if (rightArr && rightArr.length > 0) {
        rightArr.forEach((deskId, i) => {
          seats.push({
            deskId: Number(deskId),
            x: Math.round(rightStartX + i * stepX),
            y: Math.round(y),
            w: seatW,
            h: seatH,
            group: groupId
          });
        });
        if (!leftArr) {
          labels.push({
            text: `แถวที่ ${r.rowNum || rIdx + 1}`,
            x: rightStartX - 86,
            y: Math.round(y + 12),
            orientation: 'horizontal'
          });
        }
        arrows.push({
          dir: 'right',
          x: rightStartX - 34,
          y: Math.round(y + seatH / 2 - 8)
        });
      }
    });
  } else if (Array.isArray(room.blocks) && room.blocks.length > 0) {
    // Rooms 1-4, 8-10 (Column block layouts)
    const is2Block = room.blocks.length === 2;
    const maxRows = Math.max(
      ...room.blocks.flatMap(b => (b.columns || []).map(c => c.length)),
      8
    );

    const seatW = is2Block ? 72 : 64;
    const seatH = maxRows >= 10 ? 36 : (maxRows === 9 ? 38 : 40);
    const stepX = seatW - 1;
    const stepY = seatH - 1;
    const startY = maxRows >= 10 ? 152 : (maxRows === 9 ? 150 : 158);
    const bottomY = startY + maxRows * stepY + 1;

    let blockStartXs = [];
    let walkwayXs = [];

    if (is2Block) {
      // Room 1 (17108): 2 blocks, centered with wide walkways
      blockStartXs = [214, 560];
      walkwayXs = [154, 458];
    } else if (isLeftSide) {
      // Rooms 9 & 10 (17212, 17213): left side doors -> shift slightly right
      blockStartXs = [190, 416, 642];
      walkwayXs = [138, 364, 590, 804];
    } else if (isRightSide) {
      // Room 8 (17211): right side doors -> shift slightly left
      blockStartXs = [148, 376, 604];
      walkwayXs = [96, 324, 552];
    } else {
      // Rooms 2, 3, 4 (17109, 17110, 17111): front doors -> centered 3 blocks
      blockStartXs = [166, 396, 626];
      walkwayXs = [114, 344, 574];
    }

    let runningRowNum = 1;
    room.blocks.forEach((block, bIdx) => {
      const bx = blockStartXs[bIdx] !== undefined ? blockStartXs[bIdx] : (166 + bIdx * 230);
      const cols = block.columns || [];
      const groupId = `block-${bIdx + 1}`;

      cols.forEach((col, cIdx) => {
        const cx = bx + cIdx * stepX;
        const colY0 = isRoom9 ? (bottomY - (col.length * stepY + 1)) : startY;

        labels.push({
          text: `แถวที่ ${runningRowNum++}`,
          x: Math.round(cx + seatW / 2 - 9),
          y: Math.round(startY - 52),
          orientation: 'vertical'
        });

        col.forEach((deskId, sIdx) => {
          seats.push({
            deskId: Number(deskId),
            x: Math.round(cx),
            y: Math.round(colY0 + sIdx * stepY),
            w: seatW,
            h: seatH,
            group: groupId
          });
        });
      });

      // Room 4 (17111): 6th column is blank table cells in official PDF
      if (isRoom4 && bIdx === room.blocks.length - 1 && cols.length === 1) {
        const blankX = bx + stepX;
        cols[0].forEach((_, sIdx) => {
          blanks.push({
            x: Math.round(blankX),
            y: Math.round(startY + sIdx * stepY),
            w: seatW,
            h: seatH
          });
        });
      }
    });

    walkwayXs.forEach(wx => {
      arrows.push({ dir: 'down', x: wx, y: startY + 8 });
      arrows.push({ dir: 'down', x: wx, y: Math.max(startY + 180, bottomY - 46) });
    });
  } else {
    // Fallback generic grid
    const total = room.capacity || 40;
    const sStart = room.seatStart || 1;
    const cols = 8;
    const seatW = 62;
    const seatH = 38;
    for (let i = 0; i < total; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      seats.push({
        deskId: sStart + i,
        x: 160 + c * 68,
        y: 120 + r * 46,
        w: seatW,
        h: seatH,
        group: `row-${r + 1}`
      });
    }
  }

  return {
    canvasW: ARCH_CANVAS_W,
    canvasH: ARCH_CANVAS_H,
    isCustomized: false,
    seats,
    labels,
    arrows,
    blanks
  };
}

/**
 * Returns the active layout for a room: saved freeformLayout if valid,
 * otherwise freshly generated PDF-faithful default layout.
 */
export function getRoomFreeformLayout(room) {
  if (room?.freeformLayout && Array.isArray(room.freeformLayout.seats) && room.freeformLayout.seats.length > 0) {
    return {
      canvasW: room.freeformLayout.canvasW || ARCH_CANVAS_W,
      canvasH: room.freeformLayout.canvasH || ARCH_CANVAS_H,
      isCustomized: Boolean(room.freeformLayout.isCustomized),
      seats: room.freeformLayout.seats.map(s => ({ ...s })),
      labels: Array.isArray(room.freeformLayout.labels) ? room.freeformLayout.labels.map(l => ({ ...l })) : [],
      arrows: Array.isArray(room.freeformLayout.arrows) ? room.freeformLayout.arrows.map(a => ({ ...a })) : [],
      blanks: Array.isArray(room.freeformLayout.blanks) ? room.freeformLayout.blanks.map(b => ({ ...b })) : []
    };
  }
  return buildDefaultFreeformLayout(room);
}

/**
 * Computes deterministic active seat numbering (deskId -> sequential seat number)
 * respecting disabled seats and room.seatStart.
 */
export function computeFreeformSeatNumberMap(room, seats) {
  const disabledSet = new Set((room?.disabledSeats || []).map(Number));
  let seq = room?.seatStart !== undefined && room.seatStart > 0 ? Number(room.seatStart) : 1;
  const map = new Map();
  (seats || []).forEach(s => {
    const dId = Number(s.deskId);
    if (!disabledSet.has(dId)) {
      map.set(dId, seq++);
    }
  });
  return map;
}

/**
 * Renders the outer architectural room shell (double walls, swing doors, projector bar,
 * optional labels/arrows/blanks) wrapping any inner seats HTML inside a 920x540 stage.
 */
export function renderArchRoomShellHtml(room, { seatsHtml = '', labels = [], arrows = [], blanks = [], stageId = '', extraStageClass = '', showGrid = false, showBoundsHint = false } = {}) {
  const svg = getArchSvgAssets();
  const isFrontBoth = room?.doorPosition === 'front-both';
  const isRightSide = room?.doorPosition === 'right-side-two' || room?.doorPosition === 'right-side';
  const isLeftSide = room?.doorPosition === 'left-side-two' || room?.doorPosition === 'left-side';
  const isSlantedRight = room?.layoutType === 'trapezoid-rows' || room?.roomCode === '17201' || room?.code === '17201' || room?.id === 'R05';
  const bounds = getRoomFloorBounds(room);

  const labelsHtml = (labels || []).map(lb => `
    <div class="arch-stage-label ${lb.orientation === 'vertical' ? 'is-vertical' : ''}" style="left: ${lb.x}px; top: ${lb.y}px;">
      ${lb.text}
    </div>
  `).join('');

  const arrowsHtml = (arrows || []).map(ar => `
    <div class="arch-stage-arrow" style="left: ${ar.x}px; top: ${ar.y}px;">
      ${ar.dir === 'right' ? svg.arrowRightSvg : svg.arrowDownSvg}
    </div>
  `).join('');

  const blanksHtml = (blanks || []).map(bl => `
    <div class="arch-stage-blank-cell" style="left: ${bl.x}px; top: ${bl.y}px; width: ${bl.w}px; height: ${bl.h}px;" aria-hidden="true"></div>
  `).join('');

  const topWallY = isFrontBoth ? 22 : 12;

  return `
    <div ${stageId ? `id="${stageId}"` : ''} class="arch-freeform-stage ${showGrid ? 'has-grid' : ''} ${extraStageClass}" data-canvas-w="${ARCH_CANVAS_W}" data-canvas-h="${ARCH_CANVAS_H}" style="width: ${ARCH_CANVAS_W}px; height: ${ARCH_CANVAS_H}px;">
      <!-- Top Wall (Double-Line Architectural Wall + Front Doors & Projector) -->
      ${isFrontBoth ? `
        <div class="arch-stage-door-label" style="left: 40px; top: 2px;">ประตูทางเข้า/ออก</div>
        <div class="arch-stage-door-label" style="right: 40px; top: 2px;">ประตูทางเข้า/ออก</div>
      ` : ''}
      <div class="arch-stage-wall-h" style="top: ${topWallY}px; left: ${isLeftSide ? 28 : 10}px; right: ${isRightSide ? (isSlantedRight ? 62 : 28) : 10}px;"></div>

      ${isFrontBoth ? `
        <div class="arch-stage-fixture" style="left: 58px; top: ${topWallY + 6}px;">${svg.frontDoorLeftSvg}</div>
        <div class="arch-stage-fixture" style="right: 58px; top: ${topWallY + 6}px;">${svg.frontDoorRightSvg}</div>
      ` : ''}

      <div class="arch-stage-projector" style="top: ${topWallY + 6}px;">
        ${svg.projectorSvg}
        <span>จอโปรเจคเตอร์</span>
      </div>

      <!-- Left Side Wall & 2 Swing Doors (Rooms 9-10) -->
      ${isLeftSide ? `
        <div class="arch-stage-wall-v" style="left: 28px; top: ${topWallY}px; bottom: 8px;"></div>
        <div class="arch-stage-door-label is-vertical" style="left: 4px; top: 46px;">ประตูทางเข้า/ออก</div>
        <div class="arch-stage-door-label is-vertical" style="left: 4px; bottom: 44px;">ประตูทางเข้า/ออก</div>
        <div class="arch-stage-fixture" style="left: 33px; top: 56px;">${svg.sideDoorLeftTopSvg}</div>
        <div class="arch-stage-fixture" style="left: 33px; bottom: 32px;">${svg.sideDoorLeftBottomSvg}</div>
      ` : ''}

      <!-- Right Side Wall & 2 Swing Doors (Rooms 5-8, slanted for Room 5) -->
      ${isRightSide ? `
        <div class="arch-stage-right-wall-group ${isSlantedRight ? 'is-slanted' : ''}" style="top: ${topWallY}px; bottom: 8px;">
          <div class="arch-stage-fixture" style="right: 33px; top: ${isSlantedRight ? 96 : 44}px;">${svg.sideDoorRightTopSvg}</div>
          <div class="arch-stage-fixture" style="right: 33px; bottom: ${isSlantedRight ? 180 : 24}px;">${svg.sideDoorRightBottomSvg}</div>
          <div class="arch-stage-wall-v" style="right: 28px; top: 0; bottom: 0;"></div>
          <div class="arch-stage-door-label is-vertical" style="right: 4px; top: ${isSlantedRight ? 132 : 34}px;">ประตูทางเข้า/ออก</div>
          ${isSlantedRight ? '' : `<div class="arch-stage-door-label is-vertical" style="right: 4px; bottom: 36px;">ประตูทางเข้า/ออก</div>`}
        </div>
      ` : ''}

      <!-- Safe Draggable Room Boundary Box (visible subtly in editor) -->
      ${showBoundsHint ? `
        <div class="arch-stage-bounds-box" style="left: ${bounds.minX}px; top: ${bounds.minY}px; width: ${bounds.maxX - bounds.minX}px; height: ${bounds.maxY - bounds.minY}px;" aria-hidden="true"></div>
      ` : ''}

      <!-- Alignment Guides (shown dynamically during freeform drag) -->
      <div class="arch-align-guide is-v" id="arch-guide-v" style="display: none;"></div>
      <div class="arch-align-guide is-h" id="arch-guide-h" style="display: none;"></div>

      <!-- Static Blueprint Decorations (Row Labels, Walkway Arrows, Room 4 Blank Cells) -->
      <div class="arch-stage-decor-layer" aria-hidden="true">
        ${labelsHtml}
        ${arrowsHtml}
        ${blanksHtml}
      </div>

      <!-- Interactive / Printable Seat Nodes Layer -->
      <div class="arch-stage-seats-layer">
        ${seatsHtml}
      </div>
    </div>
  `;
}
