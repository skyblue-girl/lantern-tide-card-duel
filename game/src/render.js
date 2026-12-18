// render.js — paints Lantern Tide: the tide-table with both open hands,
// big readable cards (rank, suit glyph, ink cost, ability), life and
// score lanterns, the chronicle, and the title / win / loss screens.
// It only reads state; main.js owns every rule and mutation.

import {
  STAGE_W, STAGE_H, LANES, LANE_TOP, LANE_MID, LANE_BOTTOM,
  LEFT_PANEL, RIGHT_PANEL, laneCentreX, laneHitRect, roundRectPath,
  playerHandRect, opponentHandRect, laneCardRect,
} from './layout.js';
import { SUITS, ABILITIES, lanePower } from './cards.js';
import { paintBackdrop, paintLantern, paintSuitGlyph, paintMoonkeeper, paintLanternKeeper } from './art.js';
import { DIFFICULTIES } from './ai.js';

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Trebuchet MS", Verdana, sans-serif';

function text(ctx, str, x, y, { font = `16px ${SERIF}`, colour = '#eaf4ff', align = 'center', alpha = 1, shadow = false } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = font;
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (shadow) {
    ctx.shadowColor = 'rgba(2,10,22,0.9)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
  }
  ctx.fillText(str, x, y);
  ctx.restore();
}

function panel(ctx, rect, fill = 'rgba(6,24,42,0.78)') {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 5;
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 16);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(150,205,240,0.35)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

/** A brass-rimmed button; ui.buttons carries the rects main.js hit-tests. */
export function paintButton(ctx, button, hovered) {
  const { x, y, w, h } = button.rect;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = hovered && !button.disabled ? 16 : 8;
  ctx.shadowOffsetY = 3;
  roundRectPath(ctx, x, y, w, h, 12);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  if (button.disabled) { g.addColorStop(0, '#33465c'); g.addColorStop(1, '#22344a'); }
  else if (button.primary) { g.addColorStop(0, hovered ? '#ffb54d' : '#f59a2e'); g.addColorStop(1, '#c46a12'); }
  else { g.addColorStop(0, hovered ? '#1d5a80' : '#14476a'); g.addColorStop(1, '#0b2f4a'); }
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = button.disabled ? 'rgba(160,180,200,0.3)' : 'rgba(255,214,150,0.75)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  text(ctx, button.label, x + w / 2, y + h / 2 + 1, {
    font: `bold ${button.fontSize || 17}px ${SANS}`,
    colour: button.disabled ? '#93a9bd' : button.primary ? '#3d1e04' : '#eaf6ff',
  });
  if (button.sub) {
    text(ctx, button.sub, x + w / 2, y + h / 2 + 19, { font: `12px ${SANS}`, colour: 'rgba(220,240,255,0.8)' });
  }
  ctx.restore();
}

/**
 * One card, face up. Rank and suit glyph dominate; the ink cost sits in a
 * brass orb, the ability in a pill at the foot. `opts` carries lift,
 * glow, dimming (unaffordable) and a flip squash for flying cards.
 */
export function paintCard(ctx, card, rect, opts = {}) {
  const suit = SUITS[card.suit];
  const { lift = 0, glow = false, dim = false, selected = false, flip = 1, tilt = 0 } = opts;
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2 - lift;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);
  ctx.scale(Math.max(0.06, Math.abs(flip)), 1);
  const w = rect.w, h = rect.h, x = -w / 2, y = -h / 2;

  ctx.shadowColor = glow || selected ? suit.colour : 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = glow || selected ? 26 : 12;
  ctx.shadowOffsetY = lift > 0 ? 12 : 5;
  roundRectPath(ctx, x, y, w, h, w * 0.09);
  const face = ctx.createLinearGradient(0, y, 0, y + h);
  face.addColorStop(0, '#fffdf4');
  face.addColorStop(0.55, suit.pale);
  face.addColorStop(1, '#f3e7cf');
  ctx.fillStyle = face;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = selected ? 4 : 2.4;
  ctx.strokeStyle = selected ? '#ffd166' : suit.deep;
  ctx.stroke();

  // Inner frame + suit-coloured header band.
  roundRectPath(ctx, x + 4, y + 4, w - 8, h - 8, w * 0.07);
  ctx.strokeStyle = 'rgba(90,70,40,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.save();
  roundRectPath(ctx, x + 4, y + 4, w - 8, h * 0.30, w * 0.07);
  ctx.clip();
  const band = ctx.createLinearGradient(x, y, x + w, y + h * 0.3);
  band.addColorStop(0, suit.deep);
  band.addColorStop(1, suit.colour);
  ctx.fillStyle = band;
  ctx.fillRect(x, y, w, h * 0.34);
  ctx.restore();

  const big = w >= 100;
  // Rank, huge, top-left inside the band; suit glyph beside it.
  text(ctx, String(card.rank), x + w * 0.24, y + h * 0.17, {
    font: `bold ${big ? 40 : w * 0.36}px ${SERIF}`, colour: '#ffffff',
  });
  paintSuitGlyph(ctx, card.suit, x + w * 0.52, y + h * 0.165, big ? 16 : w * 0.14, '#ffffff');

  // Ink cost orb, overlapping the top-right corner.
  const orbR = big ? 17 : 14;
  const orbX = x + w - orbR * 0.55, orbY = y + orbR * 0.55;
  const orb = ctx.createRadialGradient(orbX - 5, orbY - 6, 3, orbX, orbY, orbR + 3);
  orb.addColorStop(0, '#ffe9a8'); orb.addColorStop(0.6, '#f5b93f'); orb.addColorStop(1, '#b97a14');
  ctx.fillStyle = orb;
  ctx.beginPath(); ctx.arc(orbX, orbY, orbR, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#7a4d08'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, String(card.cost), orbX, orbY - 2, { font: `bold ${big ? 20 : 16}px ${SANS}`, colour: '#4a2c04' });
  text(ctx, 'INK', orbX, orbY + orbR * 0.62, { font: `bold 7.5px ${SANS}`, colour: '#6b4306' });

  // Central artwork: a big suit glyph over a painted motif per suit.
  paintCardMotif(ctx, card, 0, y + h * 0.50, w * 0.21);
  paintSuitGlyph(ctx, card.suit, 0, y + h * 0.50, big ? 26 : w * 0.23, suit.colour);
  // Rank pips along the motif's base.
  const pips = Math.min(card.rank, 10);
  for (let i = 0; i < pips; i++) {
    const px = (i - (pips - 1) / 2) * (big ? 10.5 : 8);
    ctx.fillStyle = suit.deep;
    ctx.beginPath(); ctx.arc(px, y + h * 0.695, big ? 3.2 : 2.5, 0, Math.PI * 2); ctx.fill();
  }

  // Name + ability pill.
  text(ctx, card.name, 0, y + h * 0.775, {
    font: `bold ${big ? 14.5 : 10.5}px ${SERIF}`, colour: suit.ink,
  });
  const ability = ABILITIES[card.ability];
  if (card.ability !== 'none') {
    const pillW = w * 0.88, pillH = big ? 22 : 18;
    roundRectPath(ctx, -pillW / 2, y + h - pillH - 7, pillW, pillH, pillH / 2);
    ctx.fillStyle = suit.deep;
    ctx.fill();
    const pillText = `${ability.icon} ${ability.text}`;
    let pillFont = big ? 12.5 : 10;
    ctx.font = `bold ${pillFont}px ${SANS}`;
    while (ctx.measureText(pillText).width > pillW - 10 && pillFont > 7.5) {
      pillFont -= 0.5;
      ctx.font = `bold ${pillFont}px ${SANS}`;
    }
    text(ctx, pillText, 0, y + h - pillH / 2 - 6, {
      font: `bold ${pillFont}px ${SANS}`, colour: '#ffffff',
    });
  } else {
    text(ctx, suit.motto, 0, y + h * 0.905, {
      font: `italic ${big ? 11.5 : 9.5}px ${SERIF}`, colour: 'rgba(70,55,35,0.75)',
    });
  }

  if (dim) {
    roundRectPath(ctx, x, y, w, h, w * 0.09);
    ctx.fillStyle = 'rgba(10,24,40,0.52)';
    ctx.fill();
    text(ctx, 'NEEDS INK', 0, 0, { font: `bold ${big ? 15 : 11}px ${SANS}`, colour: '#ffd9a0' });
  }
  ctx.restore();
}

/** A simple painted scene behind the suit glyph, one per suit. */
function paintCardMotif(ctx, card, cx, cy, r) {
  ctx.save();
  ctx.translate(cx, cy);
  const suit = SUITS[card.suit];
  const disc = ctx.createRadialGradient(0, -r * 0.4, r * 0.2, 0, 0, r * 1.5);
  disc.addColorStop(0, 'rgba(255,255,255,0.95)');
  disc.addColorStop(1, suit.pale);
  ctx.fillStyle = disc;
  ctx.beginPath(); ctx.arc(0, 0, r * 1.42, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = suit.colour;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = suit.colour;
  if (card.suit === 'tide') {
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(0, r * (0.55 + i * 0.34), r * (1.05 - i * 0.16), r * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (card.suit === 'ember') {
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * r * 0.42, r * 1.15);
      ctx.quadraticCurveTo(i * r * 0.42 + r * 0.2, r * 0.4, i * r * 0.3, -r * 0.5 - Math.abs(i) * -r * 0.12);
      ctx.quadraticCurveTo(i * r * 0.42 - r * 0.24, r * 0.45, i * r * 0.42, r * 1.15);
      ctx.fill();
    }
  } else if (card.suit === 'thorn') {
    ctx.strokeStyle = suit.colour;
    ctx.lineWidth = r * 0.13;
    ctx.beginPath();
    ctx.moveTo(-r * 0.9, r * 1.1);
    ctx.bezierCurveTo(-r * 0.9, -r * 0.2, r * 0.9, r * 0.2, r * 0.9, -r * 1.05);
    ctx.stroke();
    for (const [dx, dy] of [[-0.75, 0.35], [0.1, 0.05], [0.8, -0.55]]) {
      ctx.beginPath(); ctx.ellipse(dx * r, dy * r, r * 0.3, r * 0.16, -0.7, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    for (const [dx, dy, s] of [[-0.85, -0.7, 0.16], [0.8, -0.85, 0.2], [-0.95, 0.55, 0.13], [0.95, 0.5, 0.15], [0, 1.05, 0.14]]) {
      paintSuitGlyph(ctx, 'star', dx * r, dy * r, s * r, suit.deep);
    }
    ctx.beginPath(); ctx.arc(r * 0.55, -r * 0.55, r * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath(); ctx.arc(r * 0.72, -r * 0.68, r * 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.restore();
}

/** Card back: deep violet with a gold lantern sigil (deck + discard piles). */
export function paintCardBack(ctx, rect, label = '') {
  const { x, y, w, h } = rect;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
  roundRectPath(ctx, x, y, w, h, w * 0.09);
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#2a4a73'); g.addColorStop(0.55, '#17365c'); g.addColorStop(1, '#0d2440');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#d9a84e'; ctx.lineWidth = 2.2; ctx.stroke();
  roundRectPath(ctx, x + 6, y + 6, w - 12, h - 12, w * 0.07);
  ctx.strokeStyle = 'rgba(217,168,78,0.55)'; ctx.lineWidth = 1.2; ctx.stroke();
  paintLantern(ctx, x + w / 2, y + h * 0.44, w * 0.21, 1);
  text(ctx, 'LANTERN', x + w / 2, y + h * 0.76, { font: `bold ${Math.max(9, w * 0.13)}px ${SANS}`, colour: '#f2d492' });
  text(ctx, 'TIDE', x + w / 2, y + h * 0.76 + Math.max(11, w * 0.16), { font: `bold ${Math.max(9, w * 0.13)}px ${SANS}`, colour: '#f2d492' });
  if (label) {
    text(ctx, label, x + w / 2, y + h + 14, { font: `bold 13px ${SANS}`, colour: '#cfe8ff' });
  }
  ctx.restore();
}

/** A duelist's plate: portrait, life total + bar, lantern score, ink. */
function paintDuelistPlate(ctx, who, side, state, time) {
  const isOpp = side === 'opp';
  const x = 18, y = isOpp ? 14 : STAGE_H - 132, w = 264, h = 118;
  panel(ctx, { x, y, w, h }, isOpp ? 'rgba(30,16,58,0.85)' : 'rgba(5,34,52,0.85)');
  const foe = isOpp ? state.player : state.opp;
  const mood = who.life > foe.life ? 'winning' : who.life < foe.life ? 'losing' : 'calm';
  if (isOpp) paintMoonkeeper(ctx, x + 48, y + 58, 40, time, mood);
  else paintLanternKeeper(ctx, x + 48, y + 58, 40, time, mood);
  const tx = x + 98;
  text(ctx, isOpp ? 'THE MOONKEEPER' : 'YOU · KEEPER', tx, y + 20, {
    font: `bold 13.5px ${SANS}`, colour: isOpp ? '#d9c6ff' : '#aee6ff', align: 'left',
  });
  text(ctx, `♥ LIFE ${who.life}/${who.maxLife}`, tx, y + 44, {
    font: `bold 19px ${SANS}`, colour: who.life <= 6 ? '#ff9d8a' : '#ffffff', align: 'left',
  });
  if (who.shield > 0) {
    text(ctx, `◇ shield ${who.shield}`, tx + 118, y + 44, { font: `bold 12.5px ${SANS}`, colour: '#9fe8ff', align: 'left' });
  }
  // Life bar: green-gold when healthy, ember-red when low.
  const barW = 150;
  roundRectPath(ctx, tx, y + 58, barW, 9, 4.5);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fill();
  const frac = Math.max(0, who.life / who.maxLife);
  if (frac > 0) {
    roundRectPath(ctx, tx, y + 58, Math.max(9, barW * frac), 9, 4.5);
    ctx.fillStyle = frac > 0.45 ? '#57c96b' : frac > 0.22 ? '#f5b93f' : '#ff6b4a';
    ctx.fill();
  }
  text(ctx, `🏮 LANTERNS ${who.score}`, tx, y + 84, {
    font: `bold 15.5px ${SANS}`, colour: '#ffd98a', align: 'left',
  });
  text(ctx, 'INK', tx, y + 104, { font: `bold 11px ${SANS}`, colour: '#9fc6e8', align: 'left' });
  for (let i = 0; i < who.maxInk; i++) {
    paintSuitGlyph(ctx, 'tide', tx + 38 + i * 16, y + 104, 6.5, i < who.ink ? '#57c8ff' : 'rgba(120,150,180,0.35)');
  }
  text(ctx, `${who.ink}/${who.maxInk}`, tx + 42 + who.maxInk * 16, y + 104, {
    font: `bold 11.5px ${SANS}`, colour: 'rgba(190,225,255,0.85)', align: 'left',
  });
}

function paintLane(ctx, state, laneIndex, ui, time) {
  const lane = state.lanes[laneIndex];
  const rect = laneHitRect(laneIndex);
  const cx = laneCentreX(laneIndex);
  const hovered = ui.hoverLane === laneIndex && state.selectedUid != null;
  const resolving = state.resolvingLane === laneIndex;

  ctx.save();
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 18);
  const g = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.h);
  g.addColorStop(0, 'rgba(58,32,96,0.66)');
  g.addColorStop(0.5, 'rgba(10,42,70,0.72)');
  g.addColorStop(1, 'rgba(7,58,84,0.66)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = resolving ? '#ffd166' : hovered ? '#ffe1a0' : 'rgba(150,205,240,0.4)';
  ctx.lineWidth = resolving || hovered ? 3.2 : 1.6;
  ctx.stroke();
  ctx.restore();

  // Lane name + prize lanterns across the waterline.
  text(ctx, LANES[laneIndex].name, cx, LANE_TOP - 26, { font: `bold 17px ${SANS}`, colour: '#eaf6ff' });
  text(ctx, LANES[laneIndex].sub, cx, LANE_TOP - 7, { font: `italic 12.5px ${SERIF}`, colour: 'rgba(190,220,245,0.85)' });
  for (let i = 0; i < lane.prize; i++) {
    paintLantern(ctx, cx + (i - (lane.prize - 1) / 2) * 30, LANE_MID, 11, 1);
  }
  text(ctx, `prize ${lane.prize}`, cx, LANE_MID + 24, { font: `bold 11px ${SANS}`, colour: '#ffd98a' });

  const oppPower = lanePower(lane.opp, lane.player);
  const playerPower = lanePower(lane.player, lane.opp);
  // Power totals: opponent above the waterline, player below it.
  const powerBadge = (power, y, winning, colour) => {
    ctx.save();
    roundRectPath(ctx, cx - 44, y - 17, 88, 34, 17);
    ctx.fillStyle = winning ? colour : 'rgba(8,26,44,0.88)';
    ctx.fill();
    ctx.strokeStyle = winning ? '#ffe1a0' : 'rgba(150,205,240,0.5)';
    ctx.lineWidth = winning ? 2.4 : 1.4;
    ctx.stroke();
    text(ctx, `⚔ ${power}`, cx, y + 1, { font: `bold 20px ${SANS}`, colour: '#ffffff' });
    ctx.restore();
  };
  powerBadge(oppPower, LANE_TOP + 20, oppPower > playerPower && oppPower > 0, '#6a3fb5');
  powerBadge(playerPower, LANE_BOTTOM - 20, playerPower > oppPower && playerPower > 0, '#0f7d9e');
  if (oppPower === playerPower && oppPower > 0) {
    text(ctx, 'TIED — no lantern', cx, LANE_MID - 26, { font: `bold 12px ${SANS}`, colour: '#ffd9a0' });
  }

  // Committed cards, opponent side then player side.
  lane.opp.forEach((card, slot) => {
    if (state.flyingUids.has(card.uid)) return;
    paintCard(ctx, card, laneCardRect(laneIndex, 'opp', slot, lane.opp.length), {
      tilt: (slot - (lane.opp.length - 1) / 2) * 0.035,
    });
  });
  lane.player.forEach((card, slot) => {
    if (state.flyingUids.has(card.uid)) return;
    paintCard(ctx, card, laneCardRect(laneIndex, 'player', slot, lane.player.length), {
      tilt: (slot - (lane.player.length - 1) / 2) * 0.035,
    });
  });
  if (!lane.opp.length && !lane.player.length) {
    text(ctx, hovered ? 'click to commit' : 'open water', cx, LANE_MID - 62, {
      font: `italic 14px ${SERIF}`, colour: hovered ? '#ffe1a0' : 'rgba(180,215,245,0.55)',
    });
  }
}

function paintChronicle(ctx, state) {
  panel(ctx, LEFT_PANEL);
  text(ctx, '✦ CHRONICLE', LEFT_PANEL.x + LEFT_PANEL.w / 2, LEFT_PANEL.y + 24, {
    font: `bold 15px ${SANS}`, colour: '#ffd98a',
  });
  const lines = state.log.slice(-11);
  lines.forEach((line, i) => {
    const alpha = 0.45 + 0.55 * ((i + 1) / lines.length);
    text(ctx, line, LEFT_PANEL.x + 16, LEFT_PANEL.y + 56 + i * 26, {
      font: `14px ${SERIF}`, colour: '#dcefff', align: 'left', alpha,
    });
  });
  // Suit wheel reminder at the foot of the chronicle.
  const wy = LEFT_PANEL.y + LEFT_PANEL.h - 34;
  text(ctx, 'Ember burns Thorn · Thorn drinks Tide', LEFT_PANEL.x + LEFT_PANEL.w / 2, wy - 12, {
    font: `12.5px ${SANS}`, colour: 'rgba(200,228,255,0.9)',
  });
  text(ctx, 'Tide drowns Ember · Star answers to none', LEFT_PANEL.x + LEFT_PANEL.w / 2, wy + 8, {
    font: `12.5px ${SANS}`, colour: 'rgba(200,228,255,0.9)',
  });
}

function paintRightPanel(ctx, state, ui) {
  panel(ctx, RIGHT_PANEL);
  const cx = RIGHT_PANEL.x + RIGHT_PANEL.w / 2;
  text(ctx, `🌊 TIDE ${state.tide} OF ${state.maxTides}`, cx, RIGHT_PANEL.y + 30, {
    font: `bold 19px ${SANS}`, colour: '#aee6ff',
  });
  // Tide pips.
  for (let i = 0; i < state.maxTides; i++) {
    ctx.fillStyle = i < state.tide ? '#57c8ff' : 'rgba(120,160,200,0.3)';
    ctx.beginPath();
    ctx.arc(cx + (i - (state.maxTides - 1) / 2) * 30, RIGHT_PANEL.y + 58, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  text(ctx, state.turnBanner, cx, RIGHT_PANEL.y + 92, {
    font: `bold 16.5px ${SERIF}`, colour: '#ffe9b8',
  });
  const hintLines = wrapText(state.hint, 30);
  hintLines.slice(0, 3).forEach((line, i) => {
    text(ctx, line, cx, RIGHT_PANEL.y + 120 + i * 20, { font: `13.5px ${SERIF}`, colour: 'rgba(215,238,255,0.92)' });
  });
  for (const button of ui.buttons) {
    if (button.zone === 'right') paintButton(ctx, button, ui.hoverButtonId === button.id);
  }
}

function wrapText(str, maxChars) {
  const words = String(str).split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length > maxChars && line) { lines.push(line); line = word; }
    else line = (line + ' ' + word).trim();
  }
  if (line) lines.push(line);
  return lines;
}

function paintTable(ctx, state, ui, time) {
  paintDuelistPlate(ctx, state.opp, 'opp', state, time);
  paintDuelistPlate(ctx, state.player, 'player', state, time);

  // Match card, top right: difficulty + what winning takes.
  const info = { x: 990, y: 20, w: 272, h: 118 };
  panel(ctx, info);
  text(ctx, 'LANTERN TIDE', info.x + info.w / 2, info.y + 26, { font: `bold 20px ${SERIF}`, colour: '#ffe9b8' });
  text(ctx, DIFFICULTIES[state.difficulty].label, info.x + info.w / 2, info.y + 52, {
    font: `bold 14px ${SANS}`, colour: '#aee6ff',
  });
  text(ctx, 'Win lanes · light lanterns', info.x + info.w / 2, info.y + 76, { font: `13.5px ${SERIF}`, colour: '#dcefff' });
  text(ctx, 'Empty their life, or lead after 5 tides', info.x + info.w / 2, info.y + 96, { font: `13.5px ${SERIF}`, colour: '#dcefff' });

  // Opponent's open hand across the top — readable on purpose.
  text(ctx, "THE MOONKEEPER'S HAND — open, count it well", STAGE_W / 2, 26, {
    font: `bold 13px ${SANS}`, colour: 'rgba(220,205,255,0.95)',
  });
  state.opp.hand.forEach((card, i) => {
    if (state.flyingUids.has(card.uid)) return;
    const rect = opponentHandRect(i, state.opp.hand.length);
    paintCard(ctx, card, rect, { tilt: (i - (state.opp.hand.length - 1) / 2) * 0.045 });
  });

  for (let i = 0; i < 3; i++) paintLane(ctx, state, i, ui, time);
  paintChronicle(ctx, state);
  paintRightPanel(ctx, state, ui);

  // Deck + spent piles in the gap under the chronicle.
  paintCardBack(ctx, { x: 30, y: 514, w: 46, h: 64 });
  text(ctx, `deck ${state.player.deck.length}`, 88, 538, { font: `bold 13px ${SANS}`, colour: '#cfe8ff', align: 'left' });
  text(ctx, `spent ${state.player.discard.length}`, 88, 560, { font: `bold 13px ${SANS}`, colour: 'rgba(190,225,255,0.8)', align: 'left' });
  if (state.player.discard.length) {
    paintCard(ctx, state.player.discard[state.player.discard.length - 1],
      { x: 196, y: 514, w: 46, h: 64 }, {});
  }

  // The player's hand, big and fanned along the bottom.
  state.player.hand.forEach((card, i) => {
    if (state.flyingUids.has(card.uid)) return;
    const rect = playerHandRect(i, state.player.hand.length);
    const selected = state.selectedUid === card.uid;
    const hovered = ui.hoverCardUid === card.uid;
    paintCard(ctx, card, rect, {
      lift: selected ? 34 : hovered ? 16 : 0,
      selected,
      glow: hovered && !selected,
      dim: card.cost > state.player.ink && state.phase === 'player',
      tilt: (i - (state.player.hand.length - 1) / 2) * 0.03,
    });
    text(ctx, String(i + 1), rect.x + rect.w / 2, rect.y + rect.h + 12 - (selected ? 34 : hovered ? 16 : 0), {
      font: `bold 13px ${SANS}`, colour: selected ? '#ffd166' : 'rgba(190,225,255,0.8)',
    });
  });
  text(ctx, 'YOUR HAND — click a card, then a lane · keys 1–7, Q/W/E, Enter, Space to pass',
    STAGE_W / 2, 508, { font: `bold 13px ${SANS}`, colour: 'rgba(200,235,255,0.97)', shadow: true });
}

function paintTitle(ctx, state, ui, time) {
  // A fanned showcase of four suit aces behind the title.
  const showcase = state.showcase;
  showcase.forEach((card, i) => {
    const rect = { x: STAGE_W / 2 - 300 + i * 158, y: 302 + Math.abs(i - 1.5) * 20, w: 142, h: 198 };
    paintCard(ctx, card, rect, { tilt: (i - 1.5) * 0.09, glow: true });
  });
  text(ctx, 'L A N T E R N   T I D E', STAGE_W / 2, 118, {
    font: `bold 74px ${SERIF}`, colour: '#fff3cf', shadow: true,
  });
  text(ctx, '— Duel of the Moonkeeper —', STAGE_W / 2, 172, {
    font: `italic 30px ${SERIF}`, colour: '#aee6ff', shadow: true,
  });
  text(ctx, 'An open-hand card duel on three lanes of moonlit water.', STAGE_W / 2, 216, {
    font: `19px ${SERIF}`, colour: '#e6f4ff',
  });
  text(ctx, 'Out-power the Moonkeeper lane by lane, light the lanterns, and empty its life before the fifth tide ends.',
    STAGE_W / 2, 244, { font: `16.5px ${SERIF}`, colour: 'rgba(210,235,255,0.92)' });
  for (const button of ui.buttons) paintButton(ctx, button, ui.hoverButtonId === button.id);
  text(ctx, 'Mouse or keyboard · 1–7 pick a card · Q/W/E choose a lane · Enter plays · Space passes · H help · M sound',
    STAGE_W / 2, STAGE_H - 24, { font: `13.5px ${SANS}`, colour: 'rgba(190,225,255,0.85)' });
}

function paintEndScreen(ctx, state, ui, time, won) {
  const cx = STAGE_W / 2;
  if (won) paintLanternKeeper(ctx, cx, 196, 88, time, 'winning');
  else paintMoonkeeper(ctx, cx, 196, 88, time, 'winning');
  text(ctx, won ? '★ VICTORY ★' : '☾ DEFEAT ☾', cx, 322, {
    font: `bold 24px ${SANS}`, colour: won ? '#ffd166' : '#8fb4d8', shadow: true,
  });
  text(ctx, won ? 'THE LANTERNS ARE LIT' : 'THE TIDE TAKES THE LIGHT', cx, 364, {
    font: `bold 54px ${SERIF}`, colour: won ? '#ffe9a8' : '#b9cfe8', shadow: true,
  });
  text(ctx, won
    ? 'The Moonkeeper bows, and a hundred lanterns rise over the shoal.'
    : 'The Moonkeeper gathers your last lantern and the sea goes dark.',
  cx, 406, { font: `italic 20px ${SERIF}`, colour: '#dcefff', shadow: true });

  // Final tally plate.
  const plate = { x: cx - 330, y: 432, w: 660, h: 132 };
  panel(ctx, plate, won ? 'rgba(8,40,58,0.85)' : 'rgba(10,18,34,0.85)');
  const s = state.stats;
  const rows = [
    [`♥ Your life  ${state.player.life}`, `🏮 Your lanterns  ${state.player.score}`],
    [`♥ Moonkeeper life  ${state.opp.life}`, `🏮 Its lanterns  ${state.opp.score}`],
    [`⚔ Lanes won  ${s.lanesWon} – ${s.lanesLost}`, `🌊 Tides played  ${state.tide} of ${state.maxTides}`],
  ];
  rows.forEach((row, i) => {
    text(ctx, row[0], plate.x + 40, plate.y + 34 + i * 38, { font: `bold 18px ${SANS}`, colour: '#eaf6ff', align: 'left' });
    text(ctx, row[1], plate.x + plate.w - 40, plate.y + 34 + i * 38, { font: `bold 18px ${SANS}`, colour: '#ffd98a', align: 'right' });
  });
  for (const button of ui.buttons) paintButton(ctx, button, ui.hoverButtonId === button.id);
}

function paintHelp(ctx, state, ui) {
  ctx.save();
  ctx.fillStyle = 'rgba(3,10,20,0.72)';
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  const box = { x: 240, y: 64, w: 800, h: 592 };
  panel(ctx, box, 'rgba(7,28,48,0.97)');
  const cx = STAGE_W / 2;
  text(ctx, 'HOW TO PLAY LANTERN TIDE', cx, box.y + 42, { font: `bold 30px ${SERIF}`, colour: '#ffe9b8' });
  const lines = [
    ['The duel', 'You and the Moonkeeper fight over three lanes — the Reef, the Shoal and the Deep.'],
    ['', 'Hands are OPEN: you can see every card it holds, and it can see yours. Count well.'],
    ['A tide', 'Each tide you refill ink and draw back up to five cards. Take turns committing'],
    ['', 'one card to a lane (paying its INK cost) or passing. When both pass, lanes resolve.'],
    ['Winning a lane', 'Higher total power wins the lane’s lantern prize as score, and deals damage'],
    ['', 'equal to the winning margin (plus Pierce). Ties light nothing.'],
    ['Suits', 'Ember burns Thorn (+2), Thorn drinks Tide (+2), Tide drowns Ember (+2).'],
    ['', 'Star answers to no suit: +1 against anything, but costs extra ink.'],
    ['Abilities', 'Surge draws · Mend heals 3 · Flare deals 2 at once · Ward shields 4 ·'],
    ['', 'Echo gains +2 per ally in its lane · Pierce adds +3 damage on a lane win.'],
    ['The match', 'Empty the Moonkeeper’s life to win at once. After five tides, whoever leads'],
    ['', 'on life + lanterns takes the night. Lose your life and the tide goes dark.'],
    ['Controls', 'Click a card, then a lane. Keys 1–7 select, Q/W/E aim, Enter plays,'],
    ['', 'Space passes, H help, M sound, Esc deselects.'],
  ];
  lines.forEach(([head, body], i) => {
    const y = box.y + 96 + i * 30;
    if (head) text(ctx, head, box.x + 44, y, { font: `bold 16px ${SANS}`, colour: '#ffd98a', align: 'left' });
    text(ctx, body, box.x + 196, y, { font: `16px ${SERIF}`, colour: '#e6f4ff', align: 'left' });
  });
  // Suit glyphs row as a visual key.
  ['ember', 'thorn', 'tide', 'star'].forEach((suitId, i) => {
    const x = cx - 270 + i * 180;
    paintSuitGlyph(ctx, suitId, x, box.y + box.h - 86, 20, SUITS[suitId].colour);
    text(ctx, `${SUITS[suitId].name} — ${SUITS[suitId].motto}`, x, box.y + box.h - 52, {
      font: `13.5px ${SANS}`, colour: '#dcefff',
    });
  });
  for (const button of ui.buttons) {
    if (button.zone === 'help') paintButton(ctx, button, ui.hoverButtonId === button.id);
  }
  ctx.restore();
}

function paintBanner(ctx, state, now) {
  const banner = state.banner;
  if (!banner || now > banner.until) return;
  const age = 1 - (banner.until - now) / banner.duration;
  const alpha = age < 0.15 ? age / 0.15 : age > 0.8 ? (1 - age) / 0.2 : 1;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const w = Math.max(430, banner.text.length * 21);
  roundRectPath(ctx, STAGE_W / 2 - w / 2, 286, w, banner.sub ? 96 : 72, 18);
  ctx.fillStyle = 'rgba(5,20,38,0.88)';
  ctx.fill();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  text(ctx, banner.text, STAGE_W / 2, banner.sub ? 318 : 322, { font: `bold 34px ${SERIF}`, colour: '#ffe9b8' });
  if (banner.sub) text(ctx, banner.sub, STAGE_W / 2, 354, { font: `italic 17px ${SERIF}`, colour: '#cfe8ff' });
  ctx.restore();
}

function paintParticlesAndFloaters(ctx, state) {
  for (const p of state.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.colour;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  for (const f of state.floaters) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life / 0.5));
    ctx.font = `bold ${f.size}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(4,14,26,0.85)';
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.colour;
    ctx.fillText(f.text, f.x, f.y);
    ctx.restore();
  }
  // Flying cards on top of everything.
  for (const fly of state.flying) {
    paintCard(ctx, fly.card, fly.rect, { flip: fly.flip, glow: true, tilt: fly.tilt || 0 });
  }
}

/** Paint one whole frame for the current screen. */
export function paintScene(ctx, state, ui, time, now) {
  const mood = state.screen === 'title' ? 'title'
    : state.screen === 'win' ? 'win'
    : state.screen === 'loss' ? 'loss' : 'calm';
  ctx.save();
  if (state.shake > 0) {
    const s = state.shake * 9;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  paintBackdrop(ctx, time, mood);
  if (state.screen === 'title') paintTitle(ctx, state, ui, time);
  else if (state.screen === 'win') paintEndScreen(ctx, state, ui, time, true);
  else if (state.screen === 'loss') paintEndScreen(ctx, state, ui, time, false);
  else paintTable(ctx, state, ui, time);
  paintParticlesAndFloaters(ctx, state);
  if (state.screen === 'play') paintBanner(ctx, state, now);
  ctx.restore();
  if (state.helpOpen) paintHelp(ctx, state, ui);
}
