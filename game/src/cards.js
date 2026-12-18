// cards.js — the deck of Lantern Tide: four suits told apart by colour AND
// shape, poetic original names, ink costs, and the small set of abilities
// that make one card combine with another. Pure data + pure rules helpers;
// nothing here draws or touches the DOM.

export const SUITS = {
  ember: {
    id: 'ember', name: 'Ember', shape: 'flame',
    colour: '#ff7a3c', deep: '#8f2d12', pale: '#ffe3c2', ink: '#571d08',
    beats: 'thorn', motto: 'burns the briar',
  },
  thorn: {
    id: 'thorn', name: 'Thorn', shape: 'leaf',
    colour: '#57c96b', deep: '#1d5c2e', pale: '#dcf5d8', ink: '#123d1e',
    beats: 'tide', motto: 'roots drink the sea',
  },
  tide: {
    id: 'tide', name: 'Tide', shape: 'drop',
    colour: '#3fa9e0', deep: '#14507e', pale: '#d6efff', ink: '#0b3352',
    beats: 'ember', motto: 'drowns the flame',
  },
  star: {
    id: 'star', name: 'Star', shape: 'star',
    colour: '#b78cff', deep: '#4c2a8f', pale: '#eee4ff', ink: '#2c1660',
    beats: null, motto: 'answers to no suit',
  },
};
export const SUIT_IDS = ['ember', 'thorn', 'tide', 'star'];

// Abilities: short enough to read on the card, strong enough to plan around.
export const ABILITIES = {
  none:   { id: 'none',   icon: '·',  text: '',                 hint: '' },
  surge:  { id: 'surge',  icon: '≋',  text: 'Surge · draw 1',    hint: 'draw a card when played' },
  mend:   { id: 'mend',   icon: '✚',  text: 'Mend · heal 3',     hint: 'restore 3 life when played' },
  flare:  { id: 'flare',  icon: '✦',  text: 'Flare · deal 2',    hint: 'deal 2 damage at once' },
  ward:   { id: 'ward',   icon: '◇',  text: 'Ward · block 4',    hint: 'gain a shield of 4' },
  echo:   { id: 'echo',   icon: '◎',  text: 'Echo · +2/ally', hint: '+2 power for each other ally here' },
  pierce: { id: 'pierce', icon: '➤',  text: 'Pierce · +3 dmg',   hint: 'winning this lane deals +3' },
};

// One name per suit and rank (2..10). All invented for this game.
const NAMES = {
  ember: ['Cinder Verse', 'Ashen Comet', 'Kiln Song', 'Spark Herald', 'Ember Fox',
          'Coal Crown', 'Wildfire Waltz', 'Sunforge', 'The Last Hearth'],
  thorn: ['Briar Post', 'Moss Lantern', 'Thorn Scribe', 'Root Choir', 'Bramble Gate',
          'Verdant Duel', 'Old Orchard', 'Thornwall', 'The Green Court'],
  tide:  ['Salt Letter', 'Moonpool', 'Tide Runner', 'Pearl Ledger', 'Undertow Hymn',
          'Harbour Bell', 'Silver Current', 'Drowned Stair', 'The Ninth Wave'],
  star:  ['Pale Comet', 'Star Chart', 'Violet Omen', 'Night Ferry', 'Astral Key',
          'Comet Tailor', 'Eclipse Waltz', 'Northlight', 'The Moonkeeper'],
};

// Which ranks carry which ability, per suit flavour.
const ABILITY_BY_RANK = {
  2: 'surge', 3: 'none', 4: 'ward', 5: 'echo', 6: 'mend',
  7: 'flare', 8: 'pierce', 9: 'surge', 10: 'flare',
};

let nextCardUid = 1;

/** Build one card object. power is its printed value; cost is paid in ink. */
export function makeCard(suitId, rank) {
  const suit = SUITS[suitId];
  const ability = ABILITY_BY_RANK[rank] || 'none';
  // Star cards answer to no suit, so they cost one extra ink for the freedom.
  const cost = Math.max(1, Math.ceil(rank / 2) + (suitId === 'star' ? 1 : 0) - (rank >= 9 ? 1 : 0));
  return {
    uid: nextCardUid++,
    suit: suitId,
    rank,
    power: rank,
    cost,
    ability,
    name: NAMES[suitId][rank - 2],
    suitName: suit.name,
  };
}

/** A fresh 36-card deck: every suit, ranks 2 through 10. */
export function buildDeck() {
  const deck = [];
  for (const suitId of SUIT_IDS) {
    for (let rank = 2; rank <= 10; rank++) deck.push(makeCard(suitId, rank));
  }
  return deck;
}

/** Deterministic shuffle so ?seed= screenshots and playtests are stable. */
export function shuffle(deck, rng) {
  const out = deck.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** mulberry32: tiny seeded PRNG, good enough for dealing cards. */
export function seededRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Suit advantage between two committed sides of one lane.
 * Ember > Thorn > Tide > Ember grants +2 per advantaged card;
 * a Star card grants +1 against anything. Returns the bonus for `mine`.
 */
export function suitBonus(mine, theirs) {
  let bonus = 0;
  for (const card of mine) {
    if (card.suit === 'star') { bonus += theirs.length ? 1 : 0; continue; }
    const prey = SUITS[card.suit].beats;
    if (theirs.some((other) => other.suit === prey)) bonus += 2;
  }
  return bonus;
}

/** Total fighting power of one side of a lane, abilities included. */
export function lanePower(mine, theirs) {
  let total = 0;
  for (const card of mine) {
    total += card.power;
    if (card.ability === 'echo') total += 2 * (mine.length - 1);
  }
  total += suitBonus(mine, theirs);
  return total;
}

/** Extra damage a winning side deals thanks to Pierce cards. */
export function pierceDamage(cards) {
  return cards.filter((c) => c.ability === 'pierce').length * 3;
}

/** Short label like "7 Tide" used in the chronicle log. */
export function cardLabel(card) {
  return `${card.rank} ${SUITS[card.suit].name}`;
}
