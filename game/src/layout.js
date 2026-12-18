// layout.js — every fixed rectangle of the 1280x720 stage in one place,
// so the painter, the hit-testing and the screenshot staging can never
// disagree about where a card, a lane or a button lives.

export const STAGE_W = 1280;
export const STAGE_H = 720;

// The three lanes of the tide-table, left to right.
export const LANES = [
  { id: 'reef',  name: 'THE REEF',  sub: 'shallow water',   x: 318, w: 196 },
  { id: 'shoal', name: 'THE SHOAL', sub: 'the lantern road', x: 542, w: 196 },
  { id: 'deep',  name: 'THE DEEP',  sub: 'where moons drown', x: 766, w: 196 },
];
export const LANE_TOP = 196;      // opponent side of a lane starts here
export const LANE_MID = 344;      // the waterline between the two sides
export const LANE_BOTTOM = 492;   // player side of a lane ends here

export const CARD_W = 116;        // a card in the player's hand
export const CARD_H = 162;
export const SMALL_W = 82;        // a card in the Moonkeeper's open hand
export const SMALL_H = 114;
export const LANE_CARD_W = 74;    // a card committed to a lane
export const LANE_CARD_H = 104;

export const PLAYER_HAND_Y = 524;
export const OPP_HAND_Y = 44;

// Side panels: chronicle on the left, tide + controls on the right.
export const LEFT_PANEL = { x: 18, y: 150, w: 262, h: 356 };
export const RIGHT_PANEL = { x: 990, y: 150, w: 272, h: 356 };

/** Centre x of a lane column. */
export function laneCentreX(laneIndex) {
  const lane = LANES[laneIndex];
  return lane.x + lane.w / 2;
}

/** Rectangle of the i-th card of a centred, overlapping hand fan. */
export function handCardRect(index, count, cardW, cardH, y, spread) {
  const step = count <= 1 ? 0 : Math.min(spread, (cardW + 26) * (count - 1) / Math.max(1, count - 1));
  const totalW = cardW + step * (count - 1);
  const startX = STAGE_W / 2 - totalW / 2;
  return { x: startX + index * step, y, w: cardW, h: cardH };
}

/** Fan geometry for the player's big hand along the bottom edge. */
export function playerHandRect(index, count) {
  const step = count <= 5 ? 128 : count === 6 ? 112 : 98;
  const totalW = CARD_W + step * (count - 1);
  return { x: STAGE_W / 2 - totalW / 2 + index * step, y: PLAYER_HAND_Y, w: CARD_W, h: CARD_H };
}

/** Fan geometry for the Moonkeeper's open hand along the top edge. */
export function opponentHandRect(index, count) {
  const step = count <= 5 ? 92 : count === 6 ? 82 : 72;
  const totalW = SMALL_W + step * (count - 1);
  return { x: STAGE_W / 2 - totalW / 2 + index * step, y: OPP_HAND_Y, w: SMALL_W, h: SMALL_H };
}

/** Where the n-th card committed to one side of a lane comes to rest. */
export function laneCardRect(laneIndex, side, slot, totalInLane) {
  const cx = laneCentreX(laneIndex);
  const step = totalInLane <= 2 ? 82 : 58;
  const startX = cx - (LANE_CARD_W + step * (totalInLane - 1)) / 2;
  const y = side === 'opp' ? LANE_TOP + 34 : LANE_MID + 40;
  return { x: startX + slot * step, y, w: LANE_CARD_W, h: LANE_CARD_H };
}

/** The clickable column of a whole lane. */
export function laneHitRect(laneIndex) {
  const lane = LANES[laneIndex];
  return { x: lane.x, y: LANE_TOP, w: lane.w, h: LANE_BOTTOM - LANE_TOP };
}

export function pointInRect(px, py, rect) {
  return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}

/** Rounded-rectangle path helper shared by every painter. */
export function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}
