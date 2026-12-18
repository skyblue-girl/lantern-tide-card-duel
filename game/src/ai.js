// ai.js — the Moonkeeper's brain. Hands are open in Lantern Tide, so the
// opponent reads the same table you do: it values each lane's lantern
// prize, counts suit advantage, saves ink when a lane is already won and
// spends hard when a lane is about to flip. Difficulty changes how far
// ahead (and how greedily) it looks, never its cards or its ink.

import { lanePower, pierceDamage } from './cards.js';

export const DIFFICULTIES = {
  calm:  { id: 'calm',  label: 'Calm Tide',  blurb: 'The Moonkeeper daydreams. Learn the ropes.', life: 18, noise: 8,  foresight: 0 },
  storm: { id: 'storm', label: 'Storm Tide', blurb: 'A fair, sharp duel under a rising moon.',    life: 20, noise: 3.2, foresight: 1 },
  abyss: { id: 'abyss', label: 'Abyss Tide', blurb: 'It has counted every card you hold.',       life: 23, noise: 0.6, foresight: 2 },
};

/** What winning one lane is worth right now, in rough "points". */
function laneValue(state, laneIndex) {
  const lane = state.lanes[laneIndex];
  // The lantern prize, plus the damage a win would deal.
  return lane.prize * 1.6 + 3;
}

/**
 * Score the whole table from the Moonkeeper's side: positive is good for
 * it. Used to compare "play this card there" against "pass".
 */
export function evaluateTable(state) {
  let score = 0;
  for (let i = 0; i < state.lanes.length; i++) {
    const lane = state.lanes[i];
    const mine = lanePower(lane.opp, lane.player);
    const theirs = lanePower(lane.player, lane.opp);
    const value = laneValue(state, i);
    if (mine > theirs) {
      const margin = Math.min(8, mine - theirs);
      score += value + margin * 0.55 + pierceDamage(lane.opp) * 0.8;
      // Winning by a mile wastes cards: a huge margin is worth less.
      if (mine - theirs > 7) score -= (mine - theirs - 7) * 0.35;
    } else if (theirs > mine) {
      const margin = Math.min(8, theirs - mine);
      score -= value + margin * 0.55 + pierceDamage(lane.player) * 0.8;
    } else if (mine > 0) {
      score -= value * 0.25; // a tied lane lights no lantern
    }
  }
  // Life and score are the real currency; ink left over is a small asset.
  score += (state.opp.life - state.player.life) * 0.9;
  score += (state.opp.score - state.player.score) * 0.7;
  score += state.opp.shield * 0.5 - state.player.shield * 0.5;
  return score;
}

/** Clone just enough of the state to try a hypothetical play. */
function tryPlay(state, card, laneIndex) {
  const lanes = state.lanes.map((lane, i) => ({
    prize: lane.prize,
    player: lane.player.slice(),
    opp: i === laneIndex ? [...lane.opp, card] : lane.opp.slice(),
  }));
  return { ...state, lanes };
}

/** Immediate ability value of playing a card, beyond its lane power. */
function abilityValue(state, card) {
  switch (card.ability) {
    case 'flare': return state.player.life <= 4 ? 9 : 3.4;
    case 'mend': return state.opp.life <= 10 ? 3.6 : 1.6;
    case 'ward': return state.opp.life <= 10 ? 3.2 : 1.8;
    case 'surge': return 1.9;
    case 'pierce': return 1.2;
    case 'echo': return 0.8;
    default: return 0;
  }
}

/**
 * Choose the Moonkeeper's move: { type:'play', cardUid, lane } or
 * { type:'pass' }. `rng` injects the difficulty's daydreaming.
 */
export function chooseMove(state, difficultyId, rng) {
  const diff = DIFFICULTIES[difficultyId] || DIFFICULTIES.storm;
  const hand = state.opp.hand.filter((c) => c.cost <= state.opp.ink);
  const baseScore = evaluateTable(state);

  // Passing is attractive when already ahead on the table: keep the ink
  // and the cards for the next tide. It is never attractive when behind
  // and holding an affordable answer.
  let passScore = baseScore + (state.playerPassed ? 1.2 : 0);
  const lanesAhead = state.lanes.filter(
    (l) => lanePower(l.opp, l.player) > lanePower(l.player, l.opp)).length;
  if (lanesAhead >= 2) passScore += 2.4;
  if (state.opp.hand.length <= 2) passScore += 1.0; // hoard for later tides

  let best = { type: 'pass', score: passScore + (rng() - 0.5) * diff.noise };
  for (const card of hand) {
    for (let laneIndex = 0; laneIndex < state.lanes.length; laneIndex++) {
      // No more than four cards a side in one lane.
      if (state.lanes[laneIndex].opp.length >= 4) continue;
      const after = evaluateTable(tryPlay(state, card, laneIndex));
      let score = after + abilityValue(state, card);
      // Ink is precious early, cheap on the last tide.
      const inkPrice = state.tide >= state.maxTides ? 0.15 : 0.55;
      score -= card.cost * inkPrice;
      // Foresight: will the player just flip this lane back with the
      // strongest affordable card in their (open) hand?
      if (diff.foresight >= 1 && !state.playerPassed) {
        const reply = strongestReply(state, laneIndex);
        if (reply > 0) score -= reply * (diff.foresight === 2 ? 0.85 : 0.5);
      }
      score += (rng() - 0.5) * diff.noise;
      if (score > best.score) best = { type: 'play', cardUid: card.uid, lane: laneIndex, score };
    }
  }
  // Even a daydreaming Moonkeeper plays a card that wins the match.
  if (best.type === 'pass' && state.player.life <= 3) {
    const flare = hand.find((c) => c.ability === 'flare');
    if (flare) return { type: 'play', cardUid: flare.uid, lane: 1 };
  }
  return best.type === 'play' ? { type: 'play', cardUid: best.cardUid, lane: best.lane } : { type: 'pass' };
}

/** How much the player could swing a lane back on their next play. */
function strongestReply(state, laneIndex) {
  const lane = state.lanes[laneIndex];
  const mine = lanePower(lane.opp, lane.player);
  const theirs = lanePower(lane.player, lane.opp);
  if (mine <= theirs) return 0;
  let swing = 0;
  for (const card of state.player.hand) {
    if (card.cost > state.player.ink) continue;
    const after = lanePower([...lane.player, card], lane.opp);
    if (after > mine) swing = Math.max(swing, Math.min(6, after - mine + 2));
  }
  return swing;
}

/** A one-line taunt or musing for the chronicle, by situation. */
export function moonkeeperLine(state, rng) {
  const lines = state.opp.life < state.player.life
    ? ['“The tide owes me a lantern.”', '“Count again, keeper.”', '“The moon is patient. I am not.”']
    : state.opp.life > state.player.life
      ? ['“Your lanterns dim nicely.”', '“The sea keeps what it is owed.”', '“Shall I dim another?”']
      : ['“Even water, even light.”', '“The moon watches us both.”', '“A pretty balance. Shame to break it.”'];
  return lines[Math.floor(rng() * lines.length) % lines.length];
}
