// Canyon Courier — the hand-in program (Node 22, standard library only).
// It copies the game and its screenshots from beside this file into the
// output directory and writes the dossier the judge reads, using the
// vendored make.fun library. It runs twice on the grader and both runs must
// write the same bytes, so it does nothing time-dependent and nothing
// networked: a copy, a caps check, a dossier write.
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

// The scorer's caps, mirrored here so a bad hand-in fails loudly at home
// instead of silently on the server.
const CAPS = {
  dossierTextBytes: 163840,
  screenshotMax: 4,
  screenshotMaxBytes: 262144,
  gameMaxFiles: 993,
  gameMaxBytes: 50331648,
  gamePathMaxBytes: 1000,
};

function fail(message) {
  throw new Error(`canyon-courier hand-in: ${message}`);
}

function walkFiles(dir, base) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...walkFiles(full, base));
    else if (entry.isFile()) found.push(full.slice(base.length + 1));
  }
  return found;
}

function checkCaps(repoRoot, outDir) {
  const gameDir = join(repoRoot, 'game');
  const shotsDir = join(repoRoot, 'screenshots');
  const indexHtml = join(gameDir, 'index.html');
  if (!existsSync(indexHtml)) fail('game/index.html is missing');
  if (statSync(indexHtml).size > 1024 * 1024) fail('game/index.html is over 1 MiB');

  const gameFiles = walkFiles(gameDir, gameDir);
  if (gameFiles.length > CAPS.gameMaxFiles) fail(`game/ holds ${gameFiles.length} files, over ${CAPS.gameMaxFiles}`);
  let gameBytes = 0;
  for (const rel of gameFiles) {
    if (Buffer.byteLength(rel, 'utf8') > CAPS.gamePathMaxBytes) fail(`game path over 1000 bytes: ${rel}`);
    gameBytes += statSync(join(gameDir, rel)).size;
  }
  if (gameBytes > CAPS.gameMaxBytes) fail(`game/ is ${gameBytes} bytes, over ${CAPS.gameMaxBytes}`);

  if (!existsSync(shotsDir)) fail('screenshots/ is missing');
  const shots = readdirSync(shotsDir).filter((name) => !name.startsWith('.'));
  if (shots.length < 3 || shots.length > CAPS.screenshotMax) {
    fail(`screenshots/ holds ${shots.length} images, need 3 or 4`);
  }
  for (const name of shots) {
    const size = statSync(join(shotsDir, name)).size;
    if (size > CAPS.screenshotMaxBytes) fail(`screenshot ${name} is ${size} bytes, over 256 KiB`);
  }
  return { gameFiles: gameFiles.length, gameBytes, shots: shots.length };
}

function handIn(repoRoot, outDir) {
  mkdirSync(outDir, { recursive: true });
  cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });
  cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
  const dossier = buildDossier(outDir, {
    text_max_bytes: CAPS.dossierTextBytes,
    screenshots: { max: CAPS.screenshotMax, max_bytes: CAPS.screenshotMaxBytes },
    game_max_files: CAPS.gameMaxFiles,
    game_max_bytes: CAPS.gameMaxBytes,
    game_path_max_bytes: CAPS.gamePathMaxBytes,
  });
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  return dossier;
}

const repoRoot = resolve(fileURLToPath(new URL('.', import.meta.url)));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const counts = checkCaps(repoRoot, outDir);
const dossier = handIn(repoRoot, outDir);
console.log(
  `canyon-courier: handed in ${counts.gameFiles} game files ` +
    `(${counts.gameBytes} bytes) and ${counts.shots} screenshots; ` +
    `dossier.json is ${Buffer.byteLength(dossier, 'utf8')} bytes.`,
);
