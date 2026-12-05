// ARUNIKA — Rover Survey of Planet Nusa. Entry for the make.fun
// best-space-exploration-game bounty (house, $175, 50 places).
//
// What this program does: it hands the game in. The game itself is plain
// static files under game/ (game/index.html + ES modules, Three.js vendored
// under game/vendor/, no build step, no network request), and the screenshots
// in screenshots/ are real renders of the game's own code. This program
// copies both trees to /output (or MAKEFUN_OUTPUT_DIR outside the grader)
// and writes /output/dossier.json with the kit's vendored buildDossier.
//
// Run it from this directory:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Serve the game locally with: node serve.ts  (http://localhost:8080)

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const ENTRY = 'arunika-rover-survey';
const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

console.log(`[${ENTRY}] handing in game/ + screenshots/ -> ${out}`);

// The scorer's own caps (from the kit's reference/gate.json, as the starter
// documents them): only text_max_bytes shapes the dossier bytes; the rest
// refuse an entry the scorer would refuse.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function fail(message: string): never {
  console.error(`[${ENTRY}] REFUSED: ${message}`);
  process.exit(1);
}

// ---- pre-flight checks (fail fast, with a plain reason, before dossier) ----

const gameDir = join(here, 'game');
const shotsDir = join(here, 'screenshots');
if (!existsSync(join(gameDir, 'index.html'))) fail('game/index.html is missing');
const indexBytes = lstatSync(join(gameDir, 'index.html')).size;
if (indexBytes > INDEX_HTML_MAX_BYTES) fail(`game/index.html is ${indexBytes} bytes (max ${INDEX_HTML_MAX_BYTES})`);

if (!existsSync(shotsDir)) fail('screenshots/ is missing');
const shots = readdirSync(shotsDir)
  .filter((name) => !name.startsWith('.'))
  .sort();
if (shots.length === 0) fail('screenshots/ holds no image (the first by name is the cover)');
if (shots.length > Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES)) {
  fail(`screenshots/ has ${shots.length} files (max ${DOSSIER_MAX_IMAGES})`);
}
for (const name of shots) {
  const size = lstatSync(join(shotsDir, name)).size;
  const maxShot = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (size > maxShot) fail(`screenshots/${name} is ${size} bytes (max ${maxShot})`);
  const head = readFileSync(join(shotsDir, name)).subarray(0, 8);
  const isPng = head.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  if (!isPng && !isJpeg) fail(`screenshots/${name} is neither a PNG nor a JPEG`);
}
console.log(`[${ENTRY}] pre-flight OK: index.html ${indexBytes} bytes, ${shots.length} screenshots (${shots.join(', ')})`);

// ---- copy the entry ----

mkdirSync(out, { recursive: true });
cpSync(gameDir, join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });

// ---- dossier ----

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`[${ENTRY}] buildDossier refused the entry: ${err.message}`);
  console.error(`[${ENTRY}] re-check the caps: game/ files <= ${caps.game_max_files}, game/ bytes <= ${caps.game_max_bytes}, screenshots <= ${caps.screenshots?.max} x ${caps.screenshots?.max_bytes} bytes, index.html <= ${INDEX_HTML_MAX_BYTES} bytes, no path under game/ over ${GAME_PATH_MAX_BYTES} bytes.`);
  process.exitCode = 1;
  process.exit(1);
}

const gameFiles = readdirSync(join(out, 'game'), { recursive: true });
let gameBytes = 0;
for (const entry of gameFiles) {
  const full = join(out, 'game', String(entry));
  if (lstatSync(full).isFile()) gameBytes += lstatSync(full).size;
}
console.log(`[${ENTRY}] done: ${gameFiles.length} entries under game/ (${gameBytes} bytes), ${shots.length} screenshots, dossier.json written.`);
