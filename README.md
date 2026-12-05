# ARUNIKA — Rover Survey of Planet Nusa

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/Nickhellyou123/arunika-rover-survey/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/Nickhellyou123/arunika-rover-survey/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

A complete original space exploration game: drive a six-wheel survey rover across the
golden-hour surface of the fictional planet Nusa, visit 8 survey sites named after
Indonesian islands, scan anomalies and log samples before your 240-second mission
window (and your oxygen) runs out.

## How to play

- **W / ↑** drive forward, **S / ↓** reverse, **A D / ← →** steer, **Space** brake.
- **E** scan when you are inside a site's beacon ring. **M** opens the survey map.
- **P / Esc** pause, **Enter** or click to start, **N** mute.
- Energy drains while driving and scanning, and recharges when you sit still near
  the base pad. Dust storms roll in on a fixed schedule and cut visibility.
- Survey all 8 sites to complete the mission.

## Running it

Serve `game/` with any static server — no build step, no network requests:

```
node serve.ts
```

then open http://localhost:8080. Or open `game/index.html` through any static host.

## Screenshots

The four screenshots in `screenshots/` are deterministic renders of the game's own
code (`?shot=cover|scan|night|map&seed=7`): ridge at sunrise, a crystal-site scan,
headlights under an aurora, and the survey map with the full log.

## Tech

- Three.js r170, vendored under `game/vendor/three.module.min.js` (MIT).
- Seeded procedural terrain (deterministic), simple rover physics, day-to-night
  cycle, procedural WebAudio sounds (engine, scan, chimes, wind). No assets are
  fetched from the network.
- `main.ts` hands the entry in: it copies `game/` and `screenshots/` to `/output`
  and writes `/output/dossier.json`.

## License

MIT. Original game, art, sounds and names — no commercial game was copied.

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
