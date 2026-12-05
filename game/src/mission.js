import { SITE_RADIUS } from './terrain.js';
import { mulberry32 } from './random.js';

export const MISSION_TIME = 240;
export const SCAN_TIME = 1.2;
export const EVENT_SCAN = 1;
export const EVENT_COMPLETE = 4;
export const EVENT_OVER = 8;
export const EVENT_STORM = 16;

function distanceToSite(state, site) {
  return Math.hypot(state.rover.x - site.x, state.rover.z - site.z);
}

export function createMissionState(seed) {
  const stormRng = mulberry32(seed + 77);
  const firstStorm = 40 + stormRng() * 15;

  return {
    time: 0,
    energy: 100,
    o2: 100,
    samples: 0,
    scanned: Array(8).fill(false),
    scan: null,
    log: [
      {
        t: 0,
        text: 'ARUNIKA online: survey of Planet Nusa begins. 8 sites to scan.',
      },
    ],
    status: 'playing',
    storm: {
      active: false,
      strength: 0,
      nextAt: firstStorm,
      endAt: 0,
    },
    _stormRng: stormRng,
  };
}

export function nearestSite(state) {
  let nearest = null;

  for (const site of state.terrain.sites) {
    if (state.scanned[site.id - 1]) continue;

    const dist = distanceToSite(state, site);
    if (dist > SITE_RADIUS + 6) continue;

    if (nearest === null || dist < nearest.dist) {
      nearest = { site, dist };
    }
  }

  return nearest;
}

export function updateMission(state, dt, input) {
  if (state.status !== 'playing') return 0;

  state.time += dt;
  if (state.time >= MISSION_TIME) {
    state.status = 'over';
    return EVENT_OVER;
  }

  state.o2 = Math.max(0, state.o2 - (100 / MISSION_TIME) * dt);
  if (state.o2 <= 0) {
    state.status = 'over';
    return EVENT_OVER;
  }

  if (state.scan !== null) {
    state.energy = Math.max(0, Math.min(100, state.energy - 2 * dt));
  }

  if (input?.scan && state.scan === null && state.energy > 5) {
    let nearest = null;

    for (const site of state.terrain.sites) {
      if (state.scanned[site.id - 1]) continue;

      const dist = distanceToSite(state, site);
      if (dist > SITE_RADIUS) continue;

      if (nearest === null || dist < nearest.dist) {
        nearest = { site, dist };
      }
    }

    if (nearest !== null) {
      state.scan = { siteId: nearest.site.id, progress: 0 };
    }
  }

  let events = 0;

  if (state.scan !== null) {
    const site = state.terrain.sites.find(
      (candidate) => candidate.id === state.scan.siteId,
    );

    if (!site) {
      state.scan = null;
    } else {
      state.scan.progress += dt / SCAN_TIME;

      if (distanceToSite(state, site) > SITE_RADIUS + 2) {
        state.scan = null;
      } else if (state.scan.progress >= 1) {
        const siteId = state.scan.siteId;
        state.scanned[siteId - 1] = true;
        state.samples += 1;
        state.log.push({
          t: state.time,
          text: `Site 0${siteId}: ${site.name}: ${site.sample} sample logged`,
        });
        state.log.push({ t: state.time, text: site.note });
        state.scan = null;
        events |= EVENT_SCAN;

        if (state.samples === 8) {
          state.status = 'complete';
          events |= EVENT_COMPLETE;
        }
      }
    }
  }

  const storm = state.storm;

  if (!storm.active && state.time >= storm.nextAt) {
    storm.active = true;
    storm.endAt = state.time + 12;
    events |= EVENT_STORM;
  }

  if (storm.active) {
    storm.strength = Math.min(1, (state.time - (storm.endAt - 12)) / 3);
    storm.strength = Math.min(storm.strength, (storm.endAt - state.time) / 3);

    if (state.time >= storm.endAt) {
      storm.active = false;
      storm.strength = 0;
      storm.nextAt = state.time + 45 + state._stormRng() * 15;
    }
  }

  return events;
}

export function formatClock(seconds) {
  const totalSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(totalSeconds / 60);
  const remainingSeconds = totalSeconds % 60;

  return `${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`;
}
