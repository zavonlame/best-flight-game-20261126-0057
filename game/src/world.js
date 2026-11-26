// Canyon Courier — the world: one sortie's state machine. It owns the plane,
// the canyon, the rings and the score sheet, and steps them together. The
// renderer only reads this; the input only steers it.

import { WORLD } from './config.js';
import { buildTerrain, insideRing } from './terrain.js';
import { newPlane, stepPlane } from './plane.js';
import { newScoreSheet, awardRing, missRing, awardLanding, closeScoreSheet, listMissions } from './missions.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_DONE = 'done';

/** A fresh sortie: mission `index` of the mission list, from `seed`. */
export function newWorld(seed, mission, missionIndex) {
  const terrain = buildTerrain(seed, mission);
  return {
    seed,
    mission,
    missionIndex,
    missionList: listMissions(),
    terrain,
    plane: newPlane(),
    sheet: newScoreSheet(mission),
    screen: SCREEN_TITLE,
    timeLeft: mission.timeLimit,
    elapsed: 0,
    events: [], // one-frame notices: {kind, text} for toasts and sound
    endReason: '',
    best: 0,
    toast: '',
    toastUntil: 0,
  };
}

/** Put a world back at its start line, keeping the same canyon and seed. */
export function resetWorld(world) {
  const fresh = newWorld(world.seed, world.mission, world.missionIndex);
  fresh.best = world.best;
  return fresh;
}

/** The next ring the pilot has not reached yet, or null past the last one. */
export function nextRing(world) {
  for (const ring of world.terrain.rings) {
    if (!ring.passed) return ring;
  }
  return null;
}

/** Metres from the plane to the next ring, or to the runway when none left. */
export function distanceToNext(world) {
  const ring = nextRing(world);
  if (ring) return Math.max(0, ring.z - world.plane.z);
  return Math.max(0, world.terrain.runway.zStart - world.plane.z);
}

/** Step the world one frame. `input` is the polled input state. */
export function stepWorld(world, input, dt) {
  world.events.length = 0;
  if (world.screen === SCREEN_TITLE) {
    // The title screen idles over the canyon: slow level flight, no score.
    world.plane.z += 12 * dt;
    if (world.plane.z > 4000) world.plane.z = 0;
    return;
  }
  if (world.screen !== SCREEN_PLAY) return;

  const plane = world.plane;
  const prevZ = plane.z;
  const event = stepPlane(plane, input, dt, world.terrain, world.mission.wind);
  world.elapsed += dt;
  world.timeLeft = Math.max(0, world.mission.timeLimit - world.elapsed);

  if (event === 'wall-scrape') {
    pushEvent(world, 'warn', 'WALL SCRAPE — ease off the canyon wall');
  } else if (event === 'ground-strike') {
    pushEvent(world, 'warn', 'HARD HIT — check the damage gauge');
  } else if (event === 'stall') {
    pushEvent(world, 'warn', 'STALL — nose down, throttle up');
  }

  // Rings: the plane crosses a ring's plane when z passes its z. A ring
  // flown through scores; a ring flown past breaks the streak.
  for (const ring of world.terrain.rings) {
    if (ring.passed) continue;
    if (prevZ < ring.z && plane.z >= ring.z) {
      ring.passed = true;
      if (insideRing(ring, plane.x, plane.y)) {
        ring.hit = true;
        const points = awardRing(world.sheet);
        pushEvent(world, 'ring', `RING ${world.sheet.ringsHit}/${world.sheet.ringsTotal}  +${points}`);
      } else {
        missRing(world.sheet);
        pushEvent(world, 'miss', `RING MISSED — streak lost`);
      }
    }
  }

  if (event === 'landed') {
    awardLanding(world.sheet, plane, world.terrain.runway);
    finishWorld(world, 'done', 'TOUCHDOWN — sortie complete');
    return;
  }
  if (event === 'crashed' || plane.damage >= 100) {
    finishWorld(world, 'over', 'CRASHED — the canyon wins this one');
    return;
  }

  // A non-landing sortie ends at the course end; a landing sortie ends
  // only on the strip, so flying past it is a go-around, not a finish.
  if (!world.mission.landing && plane.z >= WORLD.courseLength) {
    finishWorld(world, 'done', 'COURSE COMPLETE');
    return;
  }
  if (world.mission.landing && plane.z > WORLD.courseLength + 900 && !plane.landed) {
    finishWorld(world, 'over', 'OVERSHOT — the strip is behind you');
    return;
  }
  if (world.timeLeft <= 0) {
    finishWorld(world, 'over', 'OUT OF TIME');
  }
}

function finishWorld(world, screen, reason) {
  world.screen = screen;
  world.endReason = reason;
  closeScoreSheet(world.sheet, world.timeLeft, world.plane.fuel);
  if (world.sheet.total > world.best) world.best = world.sheet.total;
  pushEvent(world, screen === 'done' ? 'done' : 'over', reason);
}

function pushEvent(world, kind, text) {
  world.events.push({ kind, text });
  world.toast = text;
  world.toastUntil = world.elapsed + 2.4;
}
