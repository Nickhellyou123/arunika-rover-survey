// world.js — the live simulation: rover driving, energy, terrain pose and
// the mission clock. It owns the mutable state every other module reads
// (the rover pose, the time of day, the bump that shakes the camera) and it
// is the single entry point that advances the mission rules each step.
import { createTerrain } from './terrain.js';
import { createMissionState, updateMission, MISSION_TIME } from './mission.js';

// One physics step, in seconds. The screenshot driver and the live loop
// both step through this same function.
export const STEP = 1 / 60;

// How the rover moves: top speeds, how hard it pushes, and how sharply it
// can turn at rest versus at full speed.
const TOP_SPEED = 9;
const BACK_SPEED = 3;
const PUSH = 7;
const DRAG = 7;
const STOP = 12;
const TURN_REST = 1.6;
const TURN_ROLL = 0.8;
const ROVER_HALF = 1.3;
const EDGE = 195;

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

// Move `value` toward `goal` by at most `allow` this step.
function approach(value, goal, allow) {
  if (value < goal) return Math.min(goal, value + allow);
  if (value > goal) return Math.max(goal, value - allow);
  return value;
}

function wrapHeading(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export function createWorld(seed = 7) {
  const terrain = createTerrain(seed);
  const state = {};

  let lastGroundY = 0;
  let energyWarned = false;

  function freshRover() {
    const y = terrain.heightAt(0, 0);
    lastGroundY = y;
    return { x: 0, y, z: 0, heading: 0, pitch: 0, roll: 0, speed: 0 };
  }

  // Rebuild the mission part of the state in place (the terrain object and
  // the state reference itself stay put, so the renderer and the HUD keep
  // working after a reset).
  function reset() {
    const mission = createMissionState(seed);
    Object.assign(state, mission, {
      terrain,
      seed,
      rover: freshRover(),
      timeOfDay: 0,
      bump: 0,
    });
    energyWarned = false;
  }

  // Set the rover's height, pitch and roll from the ground under it.
  function placeRover() {
    const rover = state.rover;
    const groundY = terrain.heightAt(rover.x, rover.z);
    const ahead = terrain.heightAt(
      rover.x + Math.sin(rover.heading) * 1.6,
      rover.z + Math.cos(rover.heading) * 1.6,
    );
    const behind = terrain.heightAt(
      rover.x - Math.sin(rover.heading) * 1.6,
      rover.z - Math.cos(rover.heading) * 1.6,
    );
    const left = terrain.heightAt(
      rover.x - Math.cos(rover.heading) * 1.2,
      rover.z + Math.sin(rover.heading) * 1.2,
    );
    const right = terrain.heightAt(
      rover.x + Math.cos(rover.heading) * 1.2,
      rover.z - Math.sin(rover.heading) * 1.2,
    );
    rover.y = groundY;
    rover.pitch = Math.atan2(ahead - behind, 3.2);
    rover.roll = Math.atan2(left - right, 2.4);
    return groundY;
  }

  // Push the rover out of any rock it overlaps, and bend its heading
  // toward the rock's tangent so it slides around the stone instead of
  // grinding against it. (A plain speed cut leaves the rover wedged: the
  // driver keeps aiming at the site through the rock and the speed never
  // recovers.)
  function shoveOutOfRocks() {
    const rover = state.rover;
    for (const rock of terrain.rocks) {
      const dx = rover.x - rock.x;
      const dz = rover.z - rock.z;
      const gap = Math.hypot(dx, dz);
      const minGap = rock.r + ROVER_HALF;
      if (gap >= minGap || gap < 0.001) continue;
      const nx = dx / gap;
      const nz = dz / gap;
      rover.x = rock.x + nx * minGap;
      rover.z = rock.z + nz * minGap;
      const fx = Math.sin(rover.heading);
      const fz = Math.cos(rover.heading);
      let tx = -nz;
      let tz = nx;
      if (fx * tx + fz * tz < 0) {
        tx = -tx;
        tz = -tz;
      }
      const bx = fx + tx * 1.2;
      const bz = fz + tz * 1.2;
      rover.heading = Math.atan2(bx, bz);
      rover.speed *= 0.85;
    }
  }

  function moveRover(dt, drive) {
    const rover = state.rover;
    const throttle = clamp(Number(drive.throttle) || 0, -1, 1);
    // While a scan is running the rover plants itself: it holds its
    // heading and lets the sample finish, instead of chasing the site
    // centre as it creeps past it (which used to leave it facing the
    // wrong way for the cover camera).
    const steer = state.scan ? 0 : clamp(Number(drive.steer) || 0, -1, 1);
    const braking = Boolean(drive.brake);

    // Parked at a surveyed site: the rover is ambling, within a few metres
    // of a site whose sample is already logged, and the driver is only
    // creeping — so hold it still instead of orbiting the site. A firm
    // steering demand (turning away toward the next site) releases the
    // hold at once, so leaving a site is never blocked.
    let parked = false;
    if (Math.abs(rover.speed) < 4 && Math.abs(throttle) < 0.5) {
      for (const site of state.terrain.sites) {
        if (!state.scanned?.[site.id - 1]) continue;
        if (Math.hypot(site.x - rover.x, site.z - rover.z) < 8) {
          parked = true;
          break;
        }
      }
      if (parked && Math.abs(steer) > 0.8) parked = false;
    }

    if (parked) {
      rover.speed = approach(rover.speed, 0, STOP * dt);
    } else {
      // The speed the throttle asks for: forward up to TOP_SPEED, reverse up
      // to BACK_SPEED. Energy spent means limping home at walking pace.
      let target = throttle >= 0 ? throttle * TOP_SPEED : throttle * BACK_SPEED;
      if (state.energy <= 0) target = clamp(target, -2, 2);

      let rate;
      if (braking) {
        rate = STOP;
        target = 0;
      } else if (target * rover.speed < 0) {
        rate = DRAG;
      } else if (Math.abs(target) > Math.abs(rover.speed)) {
        rate = PUSH;
      } else {
        rate = DRAG;
      }
      rover.speed = approach(rover.speed, target, rate * dt);

      // The rover can turn on the spot, slowly; at speed it carves tighter.
      const turnRate = TURN_REST + TURN_ROLL * Math.min(Math.abs(rover.speed) / TOP_SPEED, 1);
      rover.heading = wrapHeading(rover.heading + steer * turnRate * dt);

      rover.x += Math.sin(rover.heading) * rover.speed * dt;
      rover.z += Math.cos(rover.heading) * rover.speed * dt;

      // Stay inside the survey area.
      const wasX = rover.x;
      const wasZ = rover.z;
      rover.x = clamp(rover.x, -EDGE, EDGE);
      rover.z = clamp(rover.z, -EDGE, EDGE);
      if (rover.x !== wasX || rover.z !== wasZ) rover.speed *= 0.3;

      shoveOutOfRocks();
    }

    const groundY = placeRover();
    const verticalSpeed = dt > 0 ? (groundY - lastGroundY) / dt : 0;
    lastGroundY = groundY;
    const bumpTarget = clamp(Math.abs(verticalSpeed) * 0.4, 0, 1);
    state.bump += (bumpTarget - state.bump) * Math.min(1, dt * 6);
  }

  function drainEnergy(dt) {
    const rover = state.rover;
    const moving = Math.abs(rover.speed);
    if (moving <= 0.1) return;
    state.energy = Math.max(
      0,
      state.energy - (0.12 + (0.28 * moving) / TOP_SPEED) * dt,
    );
    if (state.energy <= 0 && !energyWarned) {
      energyWarned = true;
      state.log.push({ t: state.time, text: 'Energy depleted — limp back to base.' });
    }
  }

  // Advance the world by `dt` seconds. `drive` carries the throttle,
  // steering, brake and scan pulse for this step. Returns the mission
  // event bitmask for this step (scan done, mission complete, and so on).
  function step(dt, drive = {}) {
    const events = updateMission(state, dt, { scan: Boolean(drive.scan) });
    if (state.status === 'playing') {
      moveRover(dt, drive);
      drainEnergy(dt);
    } else {
      state.rover.speed = approach(state.rover.speed, 0, DRAG * dt);
      placeRover();
    }
    state.timeOfDay = clamp(state.time / MISSION_TIME, 0, 1);
    return events;
  }

  reset();

  return { state, reset, step };
}
