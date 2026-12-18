# Lantern Tide — Duel of the Moonkeeper

[![make.fun bounty](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/skyblue-girl/lantern-tide-card-duel/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/skyblue-girl/lantern-tide-card-duel/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000)

![Lantern Tide mid-duel: three lanes of moonlit water, both hands open, lanterns on the line](screenshots/2-table.jpg)

An **open-hand card duel** on three lanes of moonlit water. You are the
Lantern Keeper; across the table sits the Moonkeeper, an owl sage who has
counted every card you hold — because in Lantern Tide both hands lie face
up. Every decision is readable, and every counter can be countered.

Commit cards to **the Reef, the Shoal and the Deep**. Win a lane's power
contest to light its lantern prize as score and deal damage equal to the
margin. Empty the Moonkeeper's life before the fifth tide ends — or lead
on life + lanterns when it does.

Everything is procedural: the sea, the moon, the duelists and every card
are painted on canvas, and every sound — card snaps, lane chimes, the win
arpeggio, the loss toll — is synthesized with WebAudio. No image, font or
audio assets, no network requests; `game/index.html` plays offline.

## The cards

Four suits, told apart by colour **and** shape, in a suit wheel:

- 🔥 **Ember** (flame) burns 🌿 **Thorn** (leaf) for +2 power
- 🌿 **Thorn** drinks 🌊 **Tide** (droplet) for +2
- 🌊 **Tide** drowns 🔥 **Ember** for +2
- ★ **Star** answers to no suit: +1 against anything, but costs extra ink

Each card shows a big rank (its power), its suit, an **ink cost** in the
brass orb, a name, and one ability:

- **Surge** draw a card · **Mend** heal 3 · **Flare** deal 2 at once
- **Ward** gain a shield of 4 · **Echo** +2 per ally in its lane
- **Pierce** winning its lane deals +3 damage

## How a duel flows

1. **Five tides.** Each tide refills your ink (growing 4 → 7), draws you
   back up to five cards, and sets a lantern prize on each lane.
2. **Alternate commits.** Play one card to a lane, paying its ink, or
   pass. When both duelists pass in a row, the lanes resolve.
3. **Resolution.** Higher lane power (suit bonuses and Echo included)
   takes the prize lanterns and deals the margin as damage. Ties light
   nothing.
4. **The night ends** when a life total empties, or after the fifth tide
   on life + lanterns.

Three difficulties — **Calm, Storm and Abyss Tide** — change how far
ahead the Moonkeeper looks: it values prizes, counts suit advantage,
hoards ink when ahead, and on Abyss it prices your strongest reply
before committing. Its cards and ink never change; only its attention.

## Controls

- **Mouse:** click a card in your hand, then click a lane. Pass, help,
  sound and restart live in the right-hand panel.
- **Keyboard:** `1`–`7` select a card, `Q`/`W`/`E` commit to a lane,
  `Enter` plays to the best lane, `Space` passes, `←`/`→` cycle cards,
  `H` help, `M` sound, `Esc` deselects.

## Run it

Open `game/index.html` in a desktop browser — that's all. To hand the
entry in the make.fun way:

```sh
MAKEFUN_OUTPUT_DIR=/tmp/lantern-tide-out node main.ts
```

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` beside itself into the output directory and writes
`dossier.json` with the vendored `vendor/makefun-game.ts`.

## Source layout

- `game/src/cards.js` — suits, names, costs, abilities, lane-power rules
- `game/src/ai.js` — the Moonkeeper's evaluation and move choice
- `game/src/art.js` — the painted sea, moon, lanterns and duelists
- `game/src/render.js` — cards, table, chronicle, title/win/loss screens
- `game/src/audio.js` — synthesized WebAudio sound and sea ambience
- `game/src/layout.js` — every stage rectangle, shared by paint + input
- `game/src/main.js` — rules, turn flow, input, animation clock

MIT licensed; see `LICENSE`.
