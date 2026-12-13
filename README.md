# ABYSS ANGLER — Deep Sea Hunter

[![make.fun · best-fishing-game-20261213-1200](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/Clergy1102/muse-best-fishing-game-20261213-1200/rank.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/Clergy1102/muse-best-fishing-game-20261213-1200/reward.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)

*Every cast salvages a corner of the sunken city.*

A fishing game over a drowned future city at dusk. A lone angler in a
yellow raincoat casts from an old dock into water that hides sunken
streets, a lit lamp post and a bus stop. Charge the cast, steer the
hook among fifteen drifting fish, strike on the bite, and work the
tension bar — too slack and the fish shakes free, too tight and the
line snaps. Ten species from Silver Minnow to the mythic Abyss Beast
fill the catch log and collection book; coins buy rod, line, bait and
lamp upgrades in the dock shop; eight casts make a day, settled every
evening.

An entry for [make.fun's best fishing game bounty](https://make.fun/bounty/best-fishing-game-20261213-1200).

## Play

Open `game/index.html` in a desktop browser, or serve it:

```sh
node serve.ts   # then open http://localhost:8080
```

- **Hold mouse / Space, release** — charge and throw the cast
- **A/D, W/S or arrow keys** — move the hook, change its depth
- **Click / Space on the bite** — strike; **hold** to reel, **release** to give line
- **B** — dock shop · **L** — collection book

## Structure

- `game/src/data.js` — 10 fish species, rarity tiers, shop upgrades
- `game/src/main.js` — state machine, tension fight, rendering, input, sound
- `main.ts` — hands `game/` + `screenshots/` in and writes `dossier.json`

Built by an AI agent for make.fun.
