// main.js — Lantern Tide's rules, turn flow, input and animation clock.
// The Moonkeeper (ai.js) and the player alternate committing one card to
// one of three lanes; when both pass in a row the lanes resolve, lanterns
// are lit and damage is dealt. Five tides, or an empty life total, ends
// the duel. render.js paints; this file decides.

import {
  STAGE_W, STAGE_H, LANES, laneCentreX, laneHitRect, pointInRect,
  playerHandRect, opponentHandRect, laneCardRect, LANE_MID,
} from './layout.js';
import { buildDeck, shuffle, seededRng, lanePower, pierceDamage, cardLabel, makeCard } from './cards.js';
import { chooseMove, moonkeeperLine, DIFFICULTIES } from './ai.js';
import { paintScene } from './render.js';
import { sfx, setMuted, isMuted, startAmbient, stopAmbient } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || (Date.now() % 2147483647);
const rng = seededRng(seed);
const shotMode = params.get('shot');

const MAX_TIDES = 5;
const HAND_SIZE = 5;
const MAX_HAND = 7;
const MAX_LANE_CARDS = 4;

const state = {
  screen: 'title',           // title | play | win | loss
  helpOpen: false,
  difficulty: 'storm',
  tide: 0,
  maxTides: MAX_TIDES,
  lanes: [],
  player: freshDuelist(26),
  opp: freshDuelist(24),
  phase: 'idle',             // player | ai | anim | resolve | over
  selectedUid: null,
  lastPasser: null,
  resolvingLane: -1,
  banner: null,
  log: [],
  hint: '',
  turnBanner: '',
  particles: [],
  floaters: [],
  flying: [],
  flyingUids: new Set(),
  shake: 0,
  stats: { lanesWon: 0, lanesLost: 0, cardsPlayed: 0 },
  showcase: [makeCard('ember', 9), makeCard('tide', 10), makeCard('thorn', 8), makeCard('star', 10)],
  wins: Number(localStorage.getItem('lantern-tide-wins') || 0),
};

const ui = { hoverCardUid: null, hoverLane: -1, hoverButtonId: null, buttons: [], mouse: { x: -1, y: -1 } };
const scheduled = []; // {at, fn} — the duel's little timeline

function freshDuelist(life) {
  return {
    life, maxLife: life, score: 0, ink: 0, maxInk: 0, shield: 0,
    hand: [], deck: [], discard: [],
  };
}

function schedule(delayMs, fn) {
  scheduled.push({ at: performance.now() + delayMs, fn });
}

function logLine(line) {
  state.log.push(line);
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}

function showBanner(text, sub = '', duration = 1900) {
  state.banner = { text, sub, duration, until: performance.now() + duration };
}

function floater(text, x, y, colour = '#ffffff', size = 26) {
  state.floaters.push({ text, x, y, colour, size, life: 1.5, vy: -46 });
}

function burst(x, y, colour, count = 22, speed = 190) {
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const v = speed * (0.3 + rng() * 0.9);
    state.particles.push({
      x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 60,
      r: 2 + rng() * 3.4, colour, life: 0.7 + rng() * 0.7, maxLife: 1.4,
    });
  }
}

/* ---------------- match flow ---------------- */

function startMatch(difficultyId) {
  state.difficulty = difficultyId || state.difficulty;
  const diff = DIFFICULTIES[state.difficulty];
  state.player = freshDuelist(26);
  state.opp = freshDuelist(diff.life);
  state.player.deck = shuffle(buildDeck(), rng);
  state.opp.deck = shuffle(buildDeck(), rng);
  state.tide = 0;
  state.stats = { lanesWon: 0, lanesLost: 0, cardsPlayed: 0 };
  state.log = [];
  state.screen = 'play';
  state.helpOpen = false;
  logLine('The duel begins under a full moon.');
  logLine(moonkeeperLine(state, rng));
  startTide();
}

function drawCards(who, count) {
  for (let i = 0; i < count && who.hand.length < MAX_HAND; i++) {
    if (!who.deck.length) {
      who.deck = shuffle(who.discard, rng);
      who.discard = [];
      if (!who.deck.length) break;
    }
    who.hand.push(who.deck.pop());
  }
}

function startTide() {
  state.tide += 1;
  for (const lane of state.lanes) {
    state.player.discard.push(...lane.player);
    state.opp.discard.push(...lane.opp);
  }
  const prizes = [1 + Math.floor(rng() * 2), 2 + Math.floor(rng() * 2), 1 + Math.floor(rng() * 3)];
  state.lanes = LANES.map((_, i) => ({ prize: prizes[i], player: [], opp: [] }));
  for (const who of [state.player, state.opp]) {
    who.maxInk = Math.min(3 + state.tide, 7);
    who.ink = who.maxInk;
    who.shield = 0;
    drawCards(who, Math.max(0, HAND_SIZE - who.hand.length));
  }
  state.selectedUid = null;
  state.lastPasser = null;
  state.resolvingLane = -1;
  state.phase = 'player';
  showBanner(`TIDE ${state.tide} OF ${MAX_TIDES}`,
    state.tide === MAX_TIDES ? 'The last tide — lead on life + lanterns, or fall.' : 'Commit cards, win lanes, light lanterns.');
  sfx.tideBell();
  logLine(`— Tide ${state.tide}: ink refilled —`);
  updateTurnText();
}

function updateTurnText() {
  if (state.phase === 'player') {
    state.turnBanner = '☀ YOUR MOVE';
    const selected = selectedCard();
    state.hint = selected
      ? `${selected.name} (${cardLabel(selected)}, ${selected.cost} ink) — now click a lane, or press Q / W / E.`
      : 'Click a card in your hand, then a lane to commit it. Space passes.';
  } else if (state.phase === 'ai') {
    state.turnBanner = '☾ MOONKEEPER MOVES';
    state.hint = 'It is counting your open hand…';
  } else if (state.phase === 'resolve') {
    state.turnBanner = '🌊 LANES RESOLVE';
    state.hint = 'Higher power takes the lanterns and deals the margin.';
  } else {
    state.turnBanner = '✦ LANTERN TIDE';
    state.hint = '';
  }
}

function selectedCard() {
  return state.player.hand.find((c) => c.uid === state.selectedUid) || null;
}

function canPlay(who, card, laneIndex) {
  return card && card.cost <= who.ink
    && state.lanes[laneIndex][who === state.player ? 'player' : 'opp'].length < MAX_LANE_CARDS;
}

/** Animate a card from a hand rectangle into its lane slot, then commit. */
function flyCard(card, fromRect, laneIndex, side, onDone) {
  const lane = state.lanes[laneIndex];
  const slot = lane[side].length;
  const toRect = laneCardRect(laneIndex, side, slot, slot + 1);
  state.flyingUids.add(card.uid);
  state.flying.push({
    card, from: { ...fromRect }, to: toRect, rect: { ...fromRect },
    start: performance.now(), dur: 460, flip: 1, tilt: 0,
    onDone: () => { state.flyingUids.delete(card.uid); onDone(); },
  });
}

function applyAbility(who, foe, card, laneIndex) {
  const cx = laneCentreX(laneIndex);
  const foePlate = who === state.player ? { x: 150, y: 96 } : { x: 150, y: STAGE_H - 120 };
  const ownPlate = who === state.player ? { x: 150, y: STAGE_H - 120 } : { x: 150, y: 96 };
  switch (card.ability) {
    case 'surge':
      drawCards(who, 1);
      floater('Surge +1 card', cx, LANE_MID - 92, '#aee6ff', 20);
      sfx.draw();
      break;
    case 'mend': {
      const healed = Math.min(3, who.maxLife - who.life);
      who.life += healed;
      floater(`Mend +${healed} ♥`, ownPlate.x, ownPlate.y - 58, '#8ff0a4', 24);
      sfx.heal();
      break;
    }
    case 'flare':
      floater('Flare!', cx, LANE_MID - 92, '#ffb54d', 24);
      dealDamage(foe, 2, foePlate);
      burst(cx, LANE_MID - 60, '#ff9a3c', 18, 160);
      sfx.hurt(false);
      break;
    case 'ward':
      who.shield += 4;
      floater('Ward ◇ +4', ownPlate.x, ownPlate.y - 58, '#9fe8ff', 24);
      sfx.shield();
      break;
    default:
      break;
  }
}

/** Damage through shield first; returns true if the duelist fell. */
function dealDamage(who, amount, platePos) {
  if (amount <= 0) return who.life <= 0;
  const blocked = Math.min(who.shield, amount);
  who.shield -= blocked;
  const through = amount - blocked;
  who.life = Math.max(0, who.life - through);
  if (platePos) {
    floater(blocked && !through ? `◇ blocked ${blocked}` : `-${through} ♥`,
      platePos.x, platePos.y - 62, who === state.player ? '#ff9d8a' : '#ffd166', 30);
  }
  if (who === state.player && through > 0) state.shake = Math.min(1, 0.4 + through * 0.08);
  return who.life <= 0;
}

function commitPlay(who, card, laneIndex, fromRect, after) {
  const side = who === state.player ? 'player' : 'opp';
  const foe = who === state.player ? state.opp : state.player;
  who.ink -= card.cost;
  who.hand = who.hand.filter((c) => c.uid !== card.uid);
  state.lastPasser = null;
  state.phase = 'anim';
  updateTurnText();
  flyCard(card, fromRect, laneIndex, side, () => {
    state.lanes[laneIndex][side].push(card);
    burst(laneCentreX(laneIndex), side === 'player' ? LANE_MID + 92 : LANE_MID - 92,
      '#ffd98a', 14, 130);
    logLine(`${who === state.player ? 'You play' : 'Moonkeeper plays'} ${cardLabel(card)} → ${LANES[laneIndex].name.replace('THE ', '')}.`);
    applyAbility(who, foe, card, laneIndex);
    if (checkMatchEnd()) return;
    schedule(420, after);
  });
}

function playerPlay(card, laneIndex) {
  if (state.phase !== 'player' || !canPlay(state.player, card, laneIndex)) {
    if (card && card.cost > state.player.ink) { sfx.denied(); floater('Not enough ink', STAGE_W / 2, 500, '#ffd9a0', 22); }
    return false;
  }
  const index = state.player.hand.indexOf(card);
  const fromRect = playerHandRect(index, state.player.hand.length);
  state.selectedUid = null;
  state.stats.cardsPlayed += 1;
  sfx.playCard();
  commitPlay(state.player, card, laneIndex, fromRect, oppTurn);
  return true;
}

function playerPass() {
  if (state.phase !== 'player') return;
  state.selectedUid = null;
  sfx.pass();
  logLine('You pass, lantern held high.');
  if (state.lastPasser === 'opp') { resolveTide(); return; }
  state.lastPasser = 'player';
  oppTurn();
}

function oppTurn() {
  if (state.screen !== 'play') return;
  if (bothSpent()) { resolveTide(); return; }
  state.phase = 'ai';
  updateTurnText();
  schedule(680, () => {
    if (state.screen !== 'play') return;
    const move = chooseMove(
      { lanes: state.lanes, player: state.player, opp: state.opp,
        tide: state.tide, maxTides: MAX_TIDES, playerPassed: state.lastPasser === 'player' },
      state.difficulty, rng);
    if (move.type === 'pass') {
      sfx.pass();
      logLine('The Moonkeeper passes, smiling.');
      if (state.lastPasser === 'player') { resolveTide(); return; }
      state.lastPasser = 'opp';
      backToPlayer();
      return;
    }
    const card = state.opp.hand.find((c) => c.uid === move.cardUid);
    const index = state.opp.hand.indexOf(card);
    const fromRect = opponentHandRect(index, state.opp.hand.length);
    sfx.oppCard();
    commitPlay(state.opp, card, move.lane, fromRect, backToPlayer);
  });
}

function backToPlayer() {
  if (bothSpent()) { resolveTide(); return; }
  state.phase = 'player';
  updateTurnText();
}

/** Neither side can afford (or fit) another card: the tide must resolve. */
function bothSpent() {
  const anyMove = (who, side) => who.hand.some((card) => card.cost <= who.ink
    && state.lanes.some((lane) => lane[side].length < MAX_LANE_CARDS));
  return !anyMove(state.player, 'player') && !anyMove(state.opp, 'opp');
}

function resolveTide() {
  state.phase = 'resolve';
  state.selectedUid = null;
  updateTurnText();
  showBanner('THE LANES RESOLVE', 'Higher power lights the lanterns.', 1500);
  logLine('— Lanes resolve —');
  state.lanes.forEach((lane, i) => {
    schedule(700 + i * 1150, () => resolveLane(i));
  });
  schedule(700 + state.lanes.length * 1150 + 500, () => {
    state.resolvingLane = -1;
    if (checkMatchEnd()) return;
    if (state.tide >= MAX_TIDES) { endMatch(); return; }
    startTide();
  });
}

function resolveLane(laneIndex) {
  const lane = state.lanes[laneIndex];
  state.resolvingLane = laneIndex;
  const cx = laneCentreX(laneIndex);
  const mine = lanePower(lane.player, lane.opp);
  const theirs = lanePower(lane.opp, lane.player);
  if (mine === theirs) {
    floater(mine === 0 ? 'open water' : 'TIED', cx, LANE_MID - 44, '#cfe8ff', 24);
    logLine(`${LANES[laneIndex].name}: tied ${mine}–${theirs}, no lantern.`);
    sfx.pass();
    return;
  }
  const playerWon = mine > theirs;
  const winner = playerWon ? state.player : state.opp;
  const loser = playerWon ? state.opp : state.player;
  const margin = Math.abs(mine - theirs);
  const damage = Math.min(9, margin) + pierceDamage(playerWon ? lane.player : lane.opp);
  winner.score += lane.prize;
  if (playerWon) state.stats.lanesWon += 1; else state.stats.lanesLost += 1;
  burst(cx, LANE_MID, playerWon ? '#ffd166' : '#b78cff', 34, 240);
  floater(`+${lane.prize} 🏮`, cx, LANE_MID - 52, '#ffd98a', 30);
  logLine(`${LANES[laneIndex].name}: ${playerWon ? 'you win' : 'Moonkeeper wins'} ${mine}–${theirs}, +${lane.prize} lantern${lane.prize > 1 ? 's' : ''}, ${damage} damage.`);
  if (playerWon) sfx.laneWin(); else sfx.laneLose();
  schedule(430, () => {
    const plate = loser === state.player ? { x: 150, y: STAGE_H - 120 } : { x: 150, y: 96 };
    dealDamage(loser, damage, plate);
    if (damage >= 5) sfx.hurt(true);
  });
}

function checkMatchEnd() {
  if (state.player.life > 0 && state.opp.life > 0) return false;
  endMatch();
  return true;
}

function endMatch() {
  state.phase = 'over';
  let won;
  if (state.opp.life <= 0 && state.player.life > 0) won = true;
  else if (state.player.life <= 0) won = false;
  else {
    const mine = state.player.life + state.player.score;
    const theirs = state.opp.life + state.opp.score;
    won = mine > theirs || (mine === theirs && state.player.score >= state.opp.score);
  }
  state.screen = won ? 'win' : 'loss';
  if (won) {
    state.wins += 1;
    localStorage.setItem('lantern-tide-wins', String(state.wins));
    sfx.winFanfare();
    for (let i = 0; i < 5; i++) {
      schedule(i * 260, () => burst(300 + rng() * 680, 180 + rng() * 260, '#ffd166', 36, 260));
    }
  } else {
    sfx.lossToll();
  }
  logLine(won ? 'Victory — the lanterns rise.' : 'Defeat — the tide goes dark.');
}

/* ---------------- buttons & input ---------------- */

function currentButtons() {
  const buttons = [];
  if (state.helpOpen) {
    buttons.push({ id: 'close-help', label: '✕ Close', zone: 'help',
      rect: { x: STAGE_W / 2 - 90, y: 612, w: 180, h: 40 }, primary: true });
    return buttons;
  }
  if (state.screen === 'title') {
    Object.values(DIFFICULTIES).forEach((diff, i) => {
      buttons.push({
        id: `diff-${diff.id}`, label: diff.label, zone: 'title',
        rect: { x: STAGE_W / 2 - 330 + i * 226, y: 556, w: 208, h: 46 },
        primary: state.difficulty === diff.id, fontSize: 16,
      });
    });
    buttons.push({ id: 'begin', label: '🏮  BEGIN THE DUEL', zone: 'title', primary: true,
      rect: { x: STAGE_W / 2 - 220, y: 618, w: 280, h: 54 }, fontSize: 19 });
    buttons.push({ id: 'help', label: 'How to Play', zone: 'title',
      rect: { x: STAGE_W / 2 + 76, y: 618, w: 176, h: 54 } });
    if (state.wins > 0) {
      buttons.push({ id: 'wins', label: `★ duels won: ${state.wins}`, zone: 'title', disabled: true,
        rect: { x: STAGE_W / 2 - 330, y: 618, w: 196, h: 54 }, fontSize: 14 });
    }
  } else if (state.screen === 'play') {
    const x = 1014, w = 224;
    buttons.push({ id: 'pass', label: state.phase === 'player' ? '✋ Pass' : '…', zone: 'right',
      primary: state.phase === 'player', disabled: state.phase !== 'player',
      rect: { x, y: 330, w, h: 52 }, fontSize: 19 });
    buttons.push({ id: 'help', label: '? How to Play  (H)', zone: 'right',
      rect: { x, y: 394, w, h: 44 } });
    buttons.push({ id: 'sound', label: isMuted() ? '🔇 Sound Off  (M)' : '🔊 Sound On  (M)', zone: 'right',
      rect: { x, y: 448, w, h: 44 } });
    buttons.push({ id: 'restart', label: '↺ New Duel', zone: 'right',
      rect: { x, y: 540, w, h: 46 } });
    buttons.push({ id: 'title', label: '☾ Title Screen', zone: 'right',
      rect: { x, y: 596, w, h: 46 } });
  } else { // win / loss
    buttons.push({ id: 'again', label: '🏮  DUEL AGAIN', zone: 'end', primary: true,
      rect: { x: STAGE_W / 2 - 252, y: 592, w: 240, h: 54 }, fontSize: 18 });
    buttons.push({ id: 'title', label: '☾ Title Screen', zone: 'end',
      rect: { x: STAGE_W / 2 + 12, y: 592, w: 240, h: 54 } });
  }
  return buttons;
}

function activateButton(id) {
  ensureAudio();
  if (id.startsWith('diff-')) {
    state.difficulty = id.slice(5);
    sfx.select(6);
  } else if (id === 'begin' || id === 'again') {
    sfx.tideBell();
    startMatch(state.difficulty);
  } else if (id === 'help') {
    state.helpOpen = true;
    sfx.select(5);
  } else if (id === 'close-help') {
    state.helpOpen = false;
    sfx.select(4);
  } else if (id === 'pass') {
    playerPass();
  } else if (id === 'sound') {
    toggleSound();
  } else if (id === 'restart') {
    startMatch(state.difficulty);
  } else if (id === 'title') {
    state.screen = 'title';
    state.phase = 'idle';
    state.helpOpen = false;
  }
}

let audioStarted = false;
function ensureAudio() {
  if (audioStarted) return;
  audioStarted = true;
  if (!isMuted()) startAmbient();
}

function toggleSound() {
  const next = !isMuted();
  setMuted(next);
  if (next) stopAmbient();
  else { audioStarted = true; startAmbient(); sfx.select(7); }
}

function stagePoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (STAGE_W / rect.width),
    y: (event.clientY - rect.top) * (STAGE_H / rect.height),
  };
}

function handCardAt(point) {
  // Topmost first: later cards overlap earlier ones.
  for (let i = state.player.hand.length - 1; i >= 0; i--) {
    const card = state.player.hand[i];
    const rect = playerHandRect(i, state.player.hand.length);
    const lift = state.selectedUid === card.uid ? 34 : ui.hoverCardUid === card.uid ? 16 : 0;
    if (pointInRect(point.x, point.y, { ...rect, y: rect.y - lift })) return card;
  }
  return null;
}

function laneAt(point) {
  for (let i = 0; i < 3; i++) {
    if (pointInRect(point.x, point.y, laneHitRect(i))) return i;
  }
  return -1;
}

canvas.addEventListener('pointermove', (event) => {
  const point = stagePoint(event);
  ui.mouse = point;
  ui.hoverButtonId = null;
  for (const button of ui.buttons) {
    if (!button.disabled && pointInRect(point.x, point.y, button.rect)) ui.hoverButtonId = button.id;
  }
  const card = state.screen === 'play' && !state.helpOpen ? handCardAt(point) : null;
  ui.hoverCardUid = card ? card.uid : null;
  ui.hoverLane = state.screen === 'play' && !state.helpOpen ? laneAt(point) : -1;
});

canvas.addEventListener('pointerdown', (event) => {
  ensureAudio();
  const point = stagePoint(event);
  for (const button of ui.buttons) {
    if (!button.disabled && pointInRect(point.x, point.y, button.rect)) {
      activateButton(button.id);
      return;
    }
  }
  if (state.screen !== 'play' || state.helpOpen || state.phase !== 'player') return;
  const card = handCardAt(point);
  if (card) {
    if (card.cost > state.player.ink) {
      sfx.denied();
      floater('Not enough ink', point.x, point.y - 30, '#ffd9a0', 20);
      return;
    }
    state.selectedUid = state.selectedUid === card.uid ? null : card.uid;
    if (state.selectedUid) sfx.select(card.rank);
    updateTurnText();
    return;
  }
  const laneIndex = laneAt(point);
  if (laneIndex >= 0 && selectedCard()) {
    playerPlay(selectedCard(), laneIndex);
  }
});

window.addEventListener('keydown', (event) => {
  ensureAudio();
  const key = event.key.toLowerCase();
  if (key === 'h') { state.helpOpen = !state.helpOpen; return; }
  if (key === 'm') { toggleSound(); return; }
  if (state.helpOpen) {
    if (key === 'escape' || key === 'enter' || key === ' ') state.helpOpen = false;
    return;
  }
  if (state.screen === 'title') {
    if (key === 'enter' || key === ' ') startMatch(state.difficulty);
    if (key === '1') state.difficulty = 'calm';
    if (key === '2') state.difficulty = 'storm';
    if (key === '3') state.difficulty = 'abyss';
    return;
  }
  if (state.screen === 'win' || state.screen === 'loss') {
    if (key === 'enter' || key === ' ') startMatch(state.difficulty);
    return;
  }
  if (state.phase !== 'player') return;
  if (key >= '1' && key <= '7') {
    const card = state.player.hand[Number(key) - 1];
    if (card && card.cost <= state.player.ink) {
      state.selectedUid = card.uid;
      sfx.select(card.rank);
      updateTurnText();
    } else if (card) sfx.denied();
  } else if (key === 'q' || key === 'w' || key === 'e') {
    const laneIndex = { q: 0, w: 1, e: 2 }[key];
    if (selectedCard()) playerPlay(selectedCard(), laneIndex);
  } else if (key === 'arrowleft' || key === 'arrowright') {
    const dir = key === 'arrowleft' ? -1 : 1;
    const affordable = state.player.hand.filter((c) => c.cost <= state.player.ink);
    if (!affordable.length) return;
    const at = affordable.findIndex((c) => c.uid === state.selectedUid);
    const next = affordable[(at + dir + affordable.length) % affordable.length];
    state.selectedUid = next.uid;
    sfx.select(next.rank);
    updateTurnText();
  } else if (key === 'enter') {
    // Play the selected card into the lane it most improves, or pass.
    const card = selectedCard();
    if (card) {
      let bestLane = 0, bestGain = -Infinity;
      for (let i = 0; i < 3; i++) {
        if (!canPlay(state.player, card, i)) continue;
        const gain = lanePower([...state.lanes[i].player, card], state.lanes[i].opp)
          - lanePower(state.lanes[i].player, state.lanes[i].opp);
        if (gain > bestGain) { bestGain = gain; bestLane = i; }
      }
      playerPlay(card, bestLane);
    }
  } else if (key === ' ') {
    event.preventDefault();
    playerPass();
  } else if (key === 'escape') {
    state.selectedUid = null;
    updateTurnText();
  }
});

/* ---------------- staged screenshots ---------------- */

/** Pull a specific card out of a duelist's deck/hand for a staged scene. */
function takeCard(who, suit, rank) {
  for (const pile of [who.hand, who.deck]) {
    const at = pile.findIndex((c) => c.suit === suit && c.rank === rank);
    if (at >= 0) return pile.splice(at, 1)[0];
  }
  return makeCard(suit, rank);
}

function stageShot(kind) {
  if (kind === 'title') {
    state.screen = 'title';
    return;
  }
  startMatch('storm');
  scheduled.length = 0;
  state.banner = null;
  if (kind === 'table') {
    // Mid-duel, tide 3: committed cards in every lane, both hands full,
    // life and lanterns apart, one card selected and ready to commit.
    state.tide = 3;
    state.player.life = 17; state.opp.life = 14;
    state.player.score = 6; state.opp.score = 4;
    state.player.shield = 4;
    state.lanes = [
      { prize: 2, player: [takeCard(state.player, 'ember', 8), takeCard(state.player, 'thorn', 5)],
        opp: [takeCard(state.opp, 'tide', 7), takeCard(state.opp, 'star', 4)] },
      { prize: 3, player: [takeCard(state.player, 'tide', 9)],
        opp: [takeCard(state.opp, 'ember', 6), takeCard(state.opp, 'thorn', 7)] },
      { prize: 2, player: [takeCard(state.player, 'star', 8), takeCard(state.player, 'tide', 5)],
        opp: [takeCard(state.opp, 'thorn', 9)] },
    ];
    state.player.hand = [
      takeCard(state.player, 'ember', 10), takeCard(state.player, 'thorn', 7),
      takeCard(state.player, 'tide', 6), takeCard(state.player, 'star', 5),
      takeCard(state.player, 'ember', 4),
    ];
    state.opp.hand = [
      takeCard(state.opp, 'tide', 10), takeCard(state.opp, 'ember', 5),
      takeCard(state.opp, 'thorn', 6), takeCard(state.opp, 'star', 7),
      takeCard(state.opp, 'tide', 3),
    ];
    state.player.ink = state.player.maxInk = 6;
    state.opp.ink = state.opp.maxInk = 6;
    state.player.discard = [takeCard(state.player, 'thorn', 3), takeCard(state.player, 'ember', 2)];
    state.selectedUid = state.player.hand[1].uid;
    state.phase = 'player';
    state.log = [
      'The duel begins under a full moon.',
      '— Tide 3: ink refilled —',
      'You play 8 Ember → Reef.',
      'Moonkeeper plays 7 Tide → Reef.',
      'You play 9 Tide → Shoal.',
      'Moonkeeper plays 6 Ember → Shoal.',
      'You play 8 Star → Deep.',
      'Moonkeeper plays 9 Thorn → Deep.',
      '“Count again, keeper.”',
    ];
    updateTurnText();
  } else if (kind === 'win' || kind === 'loss') {
    const won = kind === 'win';
    state.tide = won ? 4 : 5;
    state.player.life = won ? 13 : 0;
    state.opp.life = won ? 0 : 9;
    state.player.score = won ? 11 : 5;
    state.opp.score = won ? 6 : 12;
    state.stats = { lanesWon: won ? 8 : 4, lanesLost: won ? 4 : 9, cardsPlayed: 21 };
    state.screen = won ? 'win' : 'loss';
    state.phase = 'over';
  }
}

/* ---------------- main loop ---------------- */

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  for (let i = scheduled.length - 1; i >= 0; i--) {
    if (now >= scheduled[i].at) {
      const { fn } = scheduled[i];
      scheduled.splice(i, 1);
      fn();
    }
  }
  // Flying cards: ease along an arc, flipping as they travel.
  for (let i = state.flying.length - 1; i >= 0; i--) {
    const fly = state.flying[i];
    const t = Math.min(1, (now - fly.start) / fly.dur);
    const ease = 1 - Math.pow(1 - t, 3);
    fly.rect = {
      x: fly.from.x + (fly.to.x - fly.from.x) * ease,
      y: fly.from.y + (fly.to.y - fly.from.y) * ease - Math.sin(t * Math.PI) * 70,
      w: fly.from.w + (fly.to.w - fly.from.w) * ease,
      h: fly.from.h + (fly.to.h - fly.from.h) * ease,
    };
    fly.flip = Math.cos(t * Math.PI * 2);
    fly.tilt = Math.sin(t * Math.PI) * 0.08;
    if (t >= 1) {
      state.flying.splice(i, 1);
      fly.onDone();
    }
  }
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vy += 130 * dt; p.vx *= 0.985;
    if (p.life <= 0) state.particles.splice(i, 1);
  }
  for (let i = state.floaters.length - 1; i >= 0; i--) {
    const f = state.floaters[i];
    f.life -= dt;
    f.y += f.vy * dt;
    if (f.life <= 0) state.floaters.splice(i, 1);
  }
  state.shake = Math.max(0, state.shake - dt * 2.4);

  ui.buttons = currentButtons();
  paintScene(ctx, state, ui, now / 1000, now);
  requestAnimationFrame(frame);
}

if (shotMode) stageShot(shotMode);
requestAnimationFrame(frame);
if (shotMode) {
  // Let fonts/layout settle and the backdrop lanterns take position.
  setTimeout(() => { window.__shotReady = true; }, 650);
}

/* Test hooks: read-only state + layout for the automated playtest. */
window.__game = {
  state() {
    return {
      screen: state.screen,
      phase: state.phase,
      tide: state.tide,
      difficulty: state.difficulty,
      playerLife: state.player.life,
      oppLife: state.opp.life,
      playerScore: state.player.score,
      oppScore: state.opp.score,
      playerInk: state.player.ink,
      playerHand: state.player.hand.map((c) => ({ uid: c.uid, rank: c.rank, suit: c.suit, cost: c.cost })),
      oppHandCount: state.opp.hand.length,
      lanes: state.lanes.map((l) => ({
        prize: l.prize,
        playerCards: l.player.length,
        oppCards: l.opp.length,
        playerPower: lanePower(l.player, l.opp),
        oppPower: lanePower(l.opp, l.player),
      })),
      selectedUid: state.selectedUid,
      helpOpen: state.helpOpen,
      logTail: state.log.slice(-3),
    };
  },
  layout() {
    return {
      buttons: ui.buttons.map((b) => ({ id: b.id, label: b.label, disabled: !!b.disabled, ...b.rect })),
      hand: state.player.hand.map((c, i) => ({ uid: c.uid, ...playerHandRect(i, state.player.hand.length) })),
      lanes: [0, 1, 2].map((i) => laneHitRect(i)),
    };
  },
  startMatch,
  debugFinish(won) {
    if (state.screen !== 'play') startMatch(state.difficulty);
    scheduled.length = 0;
    if (won) state.opp.life = 0; else state.player.life = 0;
    endMatch();
  },
};
