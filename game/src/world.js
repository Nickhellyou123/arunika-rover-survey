import { createTerrain } from './terrain.js';
import { createMissionState, updateMission } from './mission.js';

export const STEP = 1 / 60;
export const EVENT_HIT = 2;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function buildState(seed) {
  const state = {
    ...createMissionState(seed),
    seed,
    terrain: createTerrain(seed),
    timeOfDay: 0.04,
    rover: {
      x: 0,
      z: 0,
      y: 0,
      heading: Math.atan2(-141, -51),
      speed: 0,
      pitch: 0,
      roll: 0
    },
    bump: 0
  };

  state.rover.y = state.terrain.heightAt(0, 0);
  return state;
}

export function createWorld(seed) {
  const world = {
    state: buildState(seed),

    reset() {
      world.state = buildState(seed);
      return world.state;
    },

    step(dt, input) {
      const state = world.state;

      if (state.status !== 'playing') {
        state.bump = Math.max(0, state.bump - dt * 2);
        return 0;
      }

      const rover = state.rover;
      const controls = input ?? {};
      const throttle = controls.throttle ?? 0;
      const steer = controls.steer ?? 0;

      rover.heading +=
        steer *
        1.9 *
        dt *
        clamp(Math.abs(rover.speed) / 6, 0.25, 1) *
        (rover.speed < 0 ? -1 : 1);

      rover.speed += throttle * 10 * dt;

      if (controls.brake) {
        rover.speed -=
          Math.sign(rover.speed) *
          Math.min(Math.abs(rover.speed), 22 * dt);
      }

      rover.speed *= Math.max(0, 1 - 0.6 * dt);

      const forwardX = Math.sin(rover.heading);
      const forwardZ = Math.cos(rover.heading);
      const terrain = state.terrain;
      const hAhead = terrain.heightAt(
        rover.x + forwardX * 2,
        rover.z + forwardZ * 2
      );
      const hBehind = terrain.heightAt(
        rover.x - forwardX * 2,
        rover.z - forwardZ * 2
      );
      const slope = (hAhead - hBehind) / 4;

      rover.speed -= slope * 3 * dt;
      if (throttle > 0 && slope > 0) {
        rover.speed -= slope * 8 * dt * throttle;
      }

      rover.speed = clamp(rover.speed, -5, 14);
      if (state.energy <= 0) {
        rover.speed = clamp(rover.speed, -2, 3);
      }

      rover.x += forwardX * rover.speed * dt;
      rover.z += forwardZ * rover.speed * dt;

      const clampedX = clamp(rover.x, -195, 195);
      const clampedZ = clamp(rover.z, -195, 195);
      if (clampedX !== rover.x || clampedZ !== rover.z) {
        rover.x = clampedX;
        rover.z = clampedZ;
        rover.speed *= -0.2;
      }

      let events = 0;

      for (const rock of terrain.rocks) {
        const dx = rover.x - rock.x;
        const dz = rover.z - rock.z;
        const distance = Math.hypot(dx, dz);
        const minimumDistance = rock.r * 0.9 + 1.6;

        if (distance < minimumDistance) {
          let normalX;
          let normalZ;

          if (distance > 0) {
            normalX = dx / distance;
            normalZ = dz / distance;
          } else {
            normalX = forwardX;
            normalZ = forwardZ;
          }

          rover.x = rock.x + normalX * minimumDistance;
          rover.z = rock.z + normalZ * minimumDistance;

          const impactSpeed = Math.abs(rover.speed);
          rover.speed *= 0.6;

          if (impactSpeed > 4) {
            state.bump = 1;
            events |= EVENT_HIT;
          }
        }
      }

      rover.y = terrain.heightAt(rover.x, rover.z);

      const aheadX = rover.x + forwardX * 1.6;
      const aheadZ = rover.z + forwardZ * 1.6;
      const behindX = rover.x - forwardX * 1.6;
      const behindZ = rover.z - forwardZ * 1.6;
      const leftX = rover.x - Math.cos(rover.heading) * 1.6;
      const leftZ = rover.z + Math.sin(rover.heading) * 1.6;
      const rightX = rover.x + Math.cos(rover.heading) * 1.6;
      const rightZ = rover.z - Math.sin(rover.heading) * 1.6;

      const terrainAhead = terrain.heightAt(aheadX, aheadZ);
      const terrainBehind = terrain.heightAt(behindX, behindZ);
      const terrainLeft = terrain.heightAt(leftX, leftZ);
      const terrainRight = terrain.heightAt(rightX, rightZ);

      rover.pitch = Math.atan2(terrainAhead - terrainBehind, 4) * 0.6;
      rover.roll = Math.atan2(terrainLeft - terrainRight, 4) * 0.6;

      state.bump = Math.max(0, state.bump - dt * 2);

      if (Math.abs(rover.speed) > 0.5) {
        state.energy -= 0.35 * (Math.abs(rover.speed) / 14) * dt;
      } else if (Math.hypot(rover.x, rover.z) <= 25) {
        state.energy += 1.5 * dt;
      }
      state.energy = clamp(state.energy, 0, 100);

      events |= updateMission(state, dt, input);
      state.timeOfDay = 0.04 + (state.time / 240) * 0.75;

      return events;
    }
  };

  return world;
}
