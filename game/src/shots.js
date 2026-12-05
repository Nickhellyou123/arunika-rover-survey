import { STEP } from './world.js';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function wrapAngle(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function findSite(state, siteId) {
  return state.terrain?.sites?.find((site) => site.id === siteId);
}

function isSiteScanned(state, siteId) {
  // The world keeps scanned flags as state.scanned[siteId - 1] (see mission.js).
  return state.scanned?.[siteId - 1] === true;
}

function driveTo(world, targetX, targetZ, seconds, scanSiteId) {
  const steps = Math.ceil(seconds / STEP);

  for (let i = 0; i < steps; i += 1) {
    const state = world.state;
    const rover = state.rover;
    const dx = targetX - rover.x;
    const dz = targetZ - rover.z;
    const distance = Math.hypot(dx, dz);
    const desiredHeading = Math.atan2(dx, dz);
    const angleDiff = wrapAngle(desiredHeading - rover.heading);

    let scan = false;
    if (scanSiteId != null && !isSiteScanned(state, scanSiteId)) {
      const site = findSite(state, scanSiteId);
      if (site) {
        scan = Math.hypot(site.x - rover.x, site.z - rover.z) <= 13;
      }
    }

    // Throttle scales with alignment so the rover slows to turn instead of
    // carving wide arcs past the target (measured: 3 sites in ~106s vs 2 in 120s).
    const throttle = scan ? 0 : (distance < 8 ? 0.35 : Math.max(0.12, Math.cos(angleDiff)));
    world.step(STEP, {
      steer: clamp(angleDiff * 1.4, -1, 1),
      throttle,
      scan,
    });
  }
}

function nearestUnscannedSite(state) {
  const rover = state.rover;
  let nearest;
  let nearestDistance = Infinity;

  for (const site of state.terrain?.sites ?? []) {
    if (isSiteScanned(state, site.id)) continue;

    const distance = Math.hypot(site.x - rover.x, site.z - rover.z);
    if (distance < nearestDistance) {
      nearest = site;
      nearestDistance = distance;
    }
  }

  return nearest;
}

export function stageShot(name, world, renderer, hud) {
  world.reset();

  const state = world.state;
  let screen = 'play';
  let cam;
  let mapOpen = false;

  if (name === 'scan') {
    driveTo(world, -141, -51, 26, 1);

    const scanSteps = Math.ceil(34 / STEP);
    for (let i = 0; i < scanSteps; i += 1) {
      driveTo(world, 75, -130, STEP, 3);

      const scan = world.state.scan;
      if (scan?.siteId === 3 && scan.progress >= 0.55) break;
    }

    let scanSite = findSite(world.state, 3);
    const activeScan = world.state.scan;
    if (!(activeScan?.siteId === 3 && activeScan.progress >= 0.55)) {
      if (isSiteScanned(world.state, 3)) {
        scanSite = nearestUnscannedSite(world.state);
      }

      if (scanSite) {
        world.state.scan = { siteId: scanSite.id, progress: 0.6 };
      }
    }

    scanSite ??= findSite(world.state, 3) ?? {
      x: 75,
      y: 0,
      z: -130,
    };

    const siteY = scanSite.y ?? 0;
    // Camera behind the rover, looking past it at the site: the rover sits
    // in the foreground, the crystals and the beacon beyond it.
    const rover = world.state.rover;
    const dirX = scanSite.x - rover.x;
    const dirZ = scanSite.z - rover.z;
    const dirLen = Math.hypot(dirX, dirZ) || 1;
    cam = {
      mode: 'fixed',
      pos: [
        rover.x - (dirX / dirLen) * 11,
        rover.y + 4.5,
        rover.z - (dirZ / dirLen) * 11,
      ],
      look: [scanSite.x, siteY + 1.5, scanSite.z],
    };
    world.state.timeOfDay = 0.35;
  } else if (name === 'night') {
    driveTo(world, -141, -51, 26, 1);
    driveTo(world, 141, 51, 40, 5);

    const rover = world.state.rover;
    const sinHeading = Math.sin(rover.heading);
    const cosHeading = Math.cos(rover.heading);

    world.state.timeOfDay = 0.88;
    // Side three-quarter view: the site beacon stands at the site centre,
    // so a straight rear camera hides the rover behind the beacon pole.
    cam = {
      mode: 'fixed',
      pos: [
        rover.x - sinHeading * 9 - cosHeading * 7,
        rover.y + 3.5,
        rover.z - cosHeading * 9 + sinHeading * 7,
      ],
      look: [
        rover.x + sinHeading * 6,
        rover.y + 1,
        rover.z + cosHeading * 6,
      ],
    };
  } else if (name === 'map') {
    const route = [
      { id: 1, x: -141, z: -51 },
      { id: 3, x: 75, z: -130 },
      { id: 5, x: 141, z: 51 },
    ];
    let routeIndex = 0;
    const maxSteps = Math.ceil(110 / STEP);

    for (let i = 0; i < maxSteps && routeIndex < route.length; i += 1) {
      const target = route[routeIndex];

      if (isSiteScanned(world.state, target.id)) {
        routeIndex += 1;
        continue;
      }

      driveTo(world, target.x, target.z, STEP, target.id);

      if (isSiteScanned(world.state, target.id)) {
        routeIndex += 1;
      }
    }

    world.state.timeOfDay = 0.5;
    mapOpen = true;
    cam = { mode: 'top' };
  } else {
    driveTo(world, -141, -51, 26, 1);

    const rover = world.state.rover;
    const sinHeading = Math.sin(rover.heading);
    const cosHeading = Math.cos(rover.heading);

    world.state.timeOfDay = 0.06;
    // Front three-quarter view: the rover's sunlit front (the sun is ahead
    // at dawn) faces the lens, with the ringed planet in the sky behind it.
    cam = {
      mode: 'fixed',
      pos: [
        rover.x + sinHeading * 5 - cosHeading * 8,
        rover.y + 4.5,
        rover.z + cosHeading * 5 + sinHeading * 8,
      ],
      look: [
        rover.x + sinHeading * 4,
        rover.y + 1.5,
        rover.z + cosHeading * 4,
      ],
    };
  }

  // Park the rover for the still: the HUD speedometer reads 0 km/h and the
  // frame is a composed still, not a mid-drive blur.
  world.state.rover.speed = 0;

  hud.update(world.state, screen, { mapOpen: !!mapOpen, muted: true });
  if (mapOpen) hud.drawMap(world.state);
  renderer.draw(world.state, screen, cam, 0);

  return mapOpen ? { screen, cam, mapOpen: true } : { screen, cam };
}
