// art.js — all of Lantern Tide's scenery is painted procedurally on canvas:
// the moonlit sea behind the table, drifting lanterns, the two duelists'
// portraits and the four suit glyphs. No image assets anywhere.

import { STAGE_W, STAGE_H } from './layout.js';
import { SUITS } from './cards.js';

// Fixed star field so every frame (and every screenshot) agrees.
const STARS = [];
{
  let s = 987654321;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  for (let i = 0; i < 170; i++) {
    STARS.push({ x: rnd() * STAGE_W, y: rnd() * 430, r: 0.6 + rnd() * 1.7, tw: rnd() * Math.PI * 2 });
  }
}

/** Vertical gradient helper. */
function vgrad(ctx, y0, y1, stops) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [at, colour] of stops) g.addColorStop(at, colour);
  return g;
}

/**
 * The full backdrop: night sky, a huge pale moon, layered sea with a
 * moon-road of light, distant headlands and floating paper lanterns.
 * `mood` is 'calm' | 'title' | 'win' | 'loss' and recolours the scene.
 */
export function paintBackdrop(ctx, time, mood = 'calm') {
  const palettes = {
    calm:  ['#06182e', '#0a2a47', '#0d3a5c', '#082238'],
    title: ['#050f24', '#0b2447', '#123a63', '#0a2745'],
    win:   ['#0a1e33', '#14406b', '#1a5a86', '#0e3355'],
    loss:  ['#040a16', '#081426', '#0b1e33', '#050f1d'],
  };
  const [skyTop, skyMid, seaTop, seaDeep] = palettes[mood] || palettes.calm;
  ctx.fillStyle = vgrad(ctx, 0, STAGE_H, [[0, skyTop], [0.42, skyMid], [0.55, seaTop], [1, seaDeep]]);
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);

  // Stars, gently twinkling.
  for (const star of STARS) {
    const a = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(time * 1.4 + star.tw));
    ctx.fillStyle = `rgba(220,238,255,${mood === 'loss' ? a * 0.45 : a})`;
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // The moon, high over the shoal, with a soft halo.
  const moonX = STAGE_W / 2, moonY = mood === 'title' ? 68 : 92, moonR = mood === 'title' ? 46 : 52;
  const halo = ctx.createRadialGradient(moonX, moonY, moonR * 0.4, moonX, moonY, moonR * 3.4);
  halo.addColorStop(0, mood === 'loss' ? 'rgba(150,175,205,0.20)' : 'rgba(255,240,200,0.34)');
  halo.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(moonX - moonR * 3.4, moonY - moonR * 3.4, moonR * 6.8, moonR * 6.8);
  ctx.fillStyle = mood === 'loss' ? '#b9c6d4' : '#fdf3d0';
  ctx.beginPath(); ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(210,190,150,0.35)';
  for (const [dx, dy, r] of [[-0.35, -0.2, 0.16], [0.3, 0.28, 0.12], [0.12, -0.45, 0.09], [-0.5, 0.35, 0.1]]) {
    ctx.beginPath(); ctx.arc(moonX + dx * moonR, moonY + dy * moonR, r * moonR, 0, Math.PI * 2); ctx.fill();
  }
  if (mood === 'loss') { // a cloud eats the moon
    ctx.fillStyle = 'rgba(6,14,26,0.78)';
    ctx.beginPath(); ctx.arc(moonX + moonR * 0.45, moonY - moonR * 0.3, moonR * 0.92, 0, Math.PI * 2); ctx.fill();
  }

  // Headlands left and right, with a lighthouse on the left point.
  ctx.fillStyle = 'rgba(5,18,32,0.92)';
  ctx.beginPath();
  ctx.moveTo(0, 470); ctx.lineTo(0, 330); ctx.quadraticCurveTo(90, 300, 170, 352);
  ctx.quadraticCurveTo(240, 396, 300, 470); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(STAGE_W, 470); ctx.lineTo(STAGE_W, 318); ctx.quadraticCurveTo(1180, 292, 1106, 350);
  ctx.quadraticCurveTo(1040, 400, 980, 470); ctx.closePath(); ctx.fill();
  paintLighthouse(ctx, 96, 318, time, mood !== 'loss');

  // Sea: horizontal shimmer bands + the moon-road down the middle.
  const horizon = 452;
  for (let i = 0; i < 46; i++) {
    const y = horizon + i * 6.2;
    const wobble = Math.sin(time * 1.1 + i * 1.7) * 14;
    const spread = 60 + i * 9;
    ctx.strokeStyle = `rgba(190,225,255,${0.20 - i * 0.0032})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(moonX - spread + wobble, y);
    ctx.lineTo(moonX + spread - wobble, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(120,180,225,0.13)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 26; i++) {
    const y = horizon + 8 + i * 10.5;
    const x = ((i * 173) % STAGE_W) + Math.sin(time * 0.8 + i) * 10;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 46 + (i % 5) * 16, y); ctx.stroke();
  }

  // Paper lanterns drifting on the water and rising on the title/win screens.
  const lanternCount = mood === 'win' ? 26 : mood === 'title' ? 18 : 10;
  for (let i = 0; i < lanternCount; i++) {
    const seed = i * 137.5;
    const rising = mood === 'win' || mood === 'title';
    const x = (seed * 7.3) % STAGE_W + Math.sin(time * 0.5 + i * 2.1) * 16;
    const baseY = rising
      ? STAGE_H + 40 - ((time * (14 + (i % 5) * 4) + seed * 3) % (STAGE_H + 140))
      : 486 + ((i * 53) % 190) + Math.sin(time * 1.3 + i) * 4;
    paintLantern(ctx, x, baseY, 9 + (i % 4) * 3.2, mood === 'loss' ? 0.35 : 0.95);
  }

  // Vignette to seat the table in the scene.
  const vig = ctx.createRadialGradient(STAGE_W / 2, STAGE_H / 2, 380, STAGE_W / 2, STAGE_H / 2, 860);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(2,8,18,0.52)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
}

function paintLighthouse(ctx, x, y, time, lit) {
  ctx.fillStyle = '#0a2036';
  ctx.beginPath();
  ctx.moveTo(x - 13, y + 66); ctx.lineTo(x - 8, y); ctx.lineTo(x + 8, y); ctx.lineTo(x + 13, y + 66);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(240,230,210,0.85)';
  ctx.fillRect(x - 10.5, y + 18, 21, 9);
  ctx.fillRect(x - 12, y + 42, 24, 9);
  ctx.fillStyle = '#123453';
  ctx.fillRect(x - 9, y - 12, 18, 12);
  if (lit) {
    const sweep = Math.sin(time * 0.45) * 0.5;
    const beam = ctx.createLinearGradient(x, y - 6, x + 330, y - 6 + sweep * 160);
    beam.addColorStop(0, 'rgba(255,238,180,0.34)');
    beam.addColorStop(1, 'rgba(255,238,180,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(x + 6, y - 10);
    ctx.lineTo(x + 340, y - 34 + sweep * 160);
    ctx.lineTo(x + 340, y + 26 + sweep * 160);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(x, y - 6, 5, 0, Math.PI * 2); ctx.fill();
  }
}

/** One glowing paper lantern with a little flame heart. */
export function paintLantern(ctx, x, y, r, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const glow = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 3.1);
  glow.addColorStop(0, 'rgba(255,196,96,0.5)');
  glow.addColorStop(1, 'rgba(255,196,96,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - r * 3.1, y - r * 3.1, r * 6.2, r * 6.2);
  const body = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.15, x, y, r * 1.15);
  body.addColorStop(0, '#fff3cf');
  body.addColorStop(0.55, '#ffc46b');
  body.addColorStop(1, '#e07f2e');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(x, y, r * 0.82, r, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(146,74,20,0.55)';
  ctx.lineWidth = Math.max(1, r * 0.09);
  for (const t of [-0.55, 0, 0.55]) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.abs(t) * r * 0.82 + r * 0.12, r, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#7a3d12';
  ctx.fillRect(x - r * 0.34, y - r * 1.12, r * 0.68, r * 0.2);
  ctx.fillRect(x - r * 0.34, y + r * 0.94, r * 0.68, r * 0.2);
  ctx.restore();
}

/**
 * The four suit glyphs, drawn as bold silhouettes so suits read by shape
 * alone at thumbnail size: flame, leaf, droplet, star.
 */
export function paintSuitGlyph(ctx, suitId, x, y, size, colour) {
  const suit = SUITS[suitId];
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = colour || suit.colour;
  const s = size;
  ctx.beginPath();
  if (suit.shape === 'flame') {
    ctx.moveTo(0, -s);
    ctx.bezierCurveTo(s * 0.72, -s * 0.25, s * 0.62, s * 0.35, s * 0.42, s * 0.72);
    ctx.bezierCurveTo(s * 0.2, s * 1.02, -s * 0.2, s * 1.02, -s * 0.42, s * 0.72);
    ctx.bezierCurveTo(-s * 0.66, s * 0.3, -s * 0.4, -s * 0.15, -s * 0.12, -s * 0.42);
    ctx.bezierCurveTo(-s * 0.04, -s * 0.2, s * 0.1, -s * 0.14, s * 0.16, -s * 0.3);
    ctx.bezierCurveTo(s * 0.12, -s * 0.58, s * 0.02, -s * 0.8, 0, -s);
  } else if (suit.shape === 'leaf') {
    ctx.moveTo(s * 0.78, -s * 0.85);
    ctx.bezierCurveTo(-s * 0.55, -s * 0.8, -s * 0.85, s * 0.1, -s * 0.72, s * 0.78);
    ctx.bezierCurveTo(-s * 0.1, s * 0.86, s * 0.72, s * 0.55, s * 0.78, -s * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,40,18,0.65)';
    ctx.lineWidth = s * 0.13;
    ctx.beginPath();
    ctx.moveTo(-s * 0.6, s * 0.66);
    ctx.quadraticCurveTo(0, 0, s * 0.62, -s * 0.7);
    ctx.stroke();
    ctx.restore();
    return;
  } else if (suit.shape === 'drop') {
    ctx.moveTo(0, -s);
    ctx.bezierCurveTo(s * 0.55, -s * 0.28, s * 0.78, s * 0.18, s * 0.78, s * 0.42);
    ctx.bezierCurveTo(s * 0.78, s * 0.86, s * 0.42, s * 1.02, 0, s * 1.02);
    ctx.bezierCurveTo(-s * 0.42, s * 1.02, -s * 0.78, s * 0.86, -s * 0.78, s * 0.42);
    ctx.bezierCurveTo(-s * 0.78, s * 0.18, -s * 0.55, -s * 0.28, 0, -s);
  } else { // star: a five-pointed sparkle
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? s : s * 0.42;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const px = Math.cos(a) * r, py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
}

/** The Moonkeeper: a serene crescent-masked owl sage in violet robes. */
export function paintMoonkeeper(ctx, x, y, r, time, mood = 'calm') {
  ctx.save();
  ctx.translate(x, y);
  const bob = Math.sin(time * 1.6) * r * 0.03;
  ctx.translate(0, bob);
  // Robe
  const robe = ctx.createLinearGradient(0, -r, 0, r * 1.25);
  robe.addColorStop(0, '#4c2a8f'); robe.addColorStop(1, '#241047');
  ctx.fillStyle = robe;
  ctx.beginPath();
  ctx.moveTo(-r * 0.95, r * 1.2);
  ctx.quadraticCurveTo(-r * 0.9, -r * 0.25, -r * 0.42, -r * 0.62);
  ctx.lineTo(r * 0.42, -r * 0.62);
  ctx.quadraticCurveTo(r * 0.9, -r * 0.25, r * 0.95, r * 1.2);
  ctx.closePath(); ctx.fill();
  // Star speckles on the robe
  ctx.fillStyle = 'rgba(230,220,255,0.8)';
  for (const [dx, dy] of [[-0.5, 0.5], [0.35, 0.75], [0.05, 0.2], [-0.2, 0.95], [0.6, 0.25]]) {
    ctx.beginPath(); ctx.arc(dx * r, dy * r, r * 0.045, 0, Math.PI * 2); ctx.fill();
  }
  // Hood + face disc
  ctx.fillStyle = '#3a1f73';
  ctx.beginPath(); ctx.arc(0, -r * 0.55, r * 0.62, 0, Math.PI * 2); ctx.fill();
  const face = ctx.createRadialGradient(0, -r * 0.62, r * 0.1, 0, -r * 0.55, r * 0.55);
  face.addColorStop(0, '#f6ecd2'); face.addColorStop(1, '#d9c49a');
  ctx.fillStyle = face;
  ctx.beginPath(); ctx.arc(0, -r * 0.55, r * 0.5, 0, Math.PI * 2); ctx.fill();
  // Crescent mask marking
  ctx.fillStyle = '#b78cff';
  ctx.beginPath(); ctx.arc(r * 0.16, -r * 0.86, r * 0.17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f1e4c4';
  ctx.beginPath(); ctx.arc(r * 0.24, -r * 0.9, r * 0.14, 0, Math.PI * 2); ctx.fill();
  // Eyes: calm arcs, or sharp when winning
  ctx.strokeStyle = '#2c1660';
  ctx.lineWidth = r * 0.055;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    if (mood === 'winning') {
      ctx.moveTo(side * r * 0.3, -r * 0.66);
      ctx.lineTo(side * r * 0.1, -r * 0.56);
    } else {
      ctx.arc(side * r * 0.2, -r * 0.6, r * 0.11, Math.PI * 1.12, Math.PI * 1.88);
    }
    ctx.stroke();
  }
  // Small beak + serene mouth
  ctx.fillStyle = '#e8a33c';
  ctx.beginPath();
  ctx.moveTo(-r * 0.09, -r * 0.42); ctx.lineTo(r * 0.09, -r * 0.42); ctx.lineTo(0, -r * 0.3);
  ctx.closePath(); ctx.fill();
  // A held lantern
  paintLantern(ctx, r * 0.78, r * 0.55, r * 0.3, mood === 'losing' ? 0.55 : 1);
  ctx.restore();
}

/** You, the Lantern Keeper: a hooded figure with a bright brass lantern. */
export function paintLanternKeeper(ctx, x, y, r, time, mood = 'calm') {
  ctx.save();
  ctx.translate(x, y);
  const bob = Math.sin(time * 1.6 + 2) * r * 0.03;
  ctx.translate(0, bob);
  const cloak = ctx.createLinearGradient(0, -r, 0, r * 1.25);
  cloak.addColorStop(0, '#14607e'); cloak.addColorStop(1, '#082a3d');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(-r * 0.95, r * 1.2);
  ctx.quadraticCurveTo(-r * 0.9, -r * 0.25, -r * 0.42, -r * 0.62);
  ctx.lineTo(r * 0.42, -r * 0.62);
  ctx.quadraticCurveTo(r * 0.9, -r * 0.25, r * 0.95, r * 1.2);
  ctx.closePath(); ctx.fill();
  // Golden trim
  ctx.strokeStyle = 'rgba(255,196,96,0.85)';
  ctx.lineWidth = r * 0.06;
  ctx.beginPath();
  ctx.moveTo(-r * 0.4, -r * 0.58);
  ctx.quadraticCurveTo(0, -r * 0.2, r * 0.4, -r * 0.58);
  ctx.stroke();
  // Hood + warm face
  ctx.fillStyle = '#0d4a63';
  ctx.beginPath(); ctx.arc(0, -r * 0.55, r * 0.62, 0, Math.PI * 2); ctx.fill();
  const face = ctx.createRadialGradient(0, -r * 0.62, r * 0.1, 0, -r * 0.55, r * 0.55);
  face.addColorStop(0, '#ffe0bd'); face.addColorStop(1, '#e8b183');
  ctx.fillStyle = face;
  ctx.beginPath(); ctx.arc(0, -r * 0.55, r * 0.5, 0, Math.PI * 2); ctx.fill();
  // Hair sweep + determined eyes
  ctx.fillStyle = '#4a2c17';
  ctx.beginPath();
  ctx.arc(0, -r * 0.72, r * 0.46, Math.PI * 1.02, Math.PI * 1.98);
  ctx.quadraticCurveTo(0, -r * 0.86, -r * 0.46, -r * 0.72);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2a1a0e';
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.arc(side * r * 0.18, -r * 0.55, r * 0.055, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#8a4d24';
  ctx.lineWidth = r * 0.045;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (mood === 'winning') ctx.arc(0, -r * 0.4, r * 0.14, Math.PI * 0.15, Math.PI * 0.85);
  else { ctx.moveTo(-r * 0.1, -r * 0.34); ctx.lineTo(r * 0.1, -r * 0.34); }
  ctx.stroke();
  // The brass lantern, held high
  ctx.strokeStyle = '#c98a2e';
  ctx.lineWidth = r * 0.05;
  ctx.beginPath();
  ctx.moveTo(r * 0.55, r * 0.1); ctx.lineTo(r * 0.8, r * 0.32);
  ctx.stroke();
  paintLantern(ctx, r * 0.82, r * 0.62, r * 0.34, mood === 'losing' ? 0.6 : 1);
  ctx.restore();
}
