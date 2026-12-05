import { fbm2D, mulberry32, range, rangeInt } from './random.js';

export const WORLD_SIZE = 400;
export const SITE_RADIUS = 14;

export const SITES = [
  { id: 1, name: 'Sumba Ridge', x: -141, z: -51, sample: 'quartz', note: 'Wind-carved quartz veins thread the ridge.' },
  { id: 2, name: 'Flores Crater', x: -51, z: -141, sample: 'basalt', note: 'Basalt shelves ring a shadowed crater.' },
  { id: 3, name: 'Banda Dunes', x: 75, z: -130, sample: 'silica', note: 'Silica dunes whisper beneath the rover’s wheels.' },
  { id: 4, name: 'Komodo Springs', x: 141, z: -51, sample: 'sulfur', note: 'Sulfur springs steam through ochre stone.' },
  { id: 5, name: 'Timor Basin', x: 141, z: 51, sample: 'ice', note: 'Pale ice crystals persist in the basin shade.' },
  { id: 6, name: 'Sumbawa Peaks', x: 51, z: 141, sample: 'iron', note: 'Iron-rich spires catch the red horizon.' },
  { id: 7, name: 'Lombok Hollow', x: -75, z: 130, sample: 'clay', note: 'Clay hollows hold prints from ancient floods.' },
  { id: 8, name: 'Alor Fields', x: -141, z: 51, sample: 'magnetite', note: 'Magnetite grains glint across the dark soil.' },
];

const HALF_WORLD = WORLD_SIZE / 2;
const MIN_HEIGHT = -6;
const MAX_HEIGHT = 14;
const CRATER_RADIUS = 26;
const BASE_FLATTEN_RADIUS = 18;
const SITE_FLATTEN_RADIUS = 12;
const TAU = Math.PI * 2;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(edge0, edge1, value) {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function mix(a, b, weight) {
  return a + (b - a) * weight;
}

function rawHeightAt(x, z, seed) {
  const hills =
    fbm2D(x * 0.012, z * 0.012, seed, 4) * 6 +
    fbm2D(x * 0.03 + 7, z * 0.03, seed + 9, 3) * 2.5;

  const crater = SITES[1];
  const craterDistance = Math.hypot(x - crater.x, z - crater.z);
  const craterFalloff = 1 - smoothstep(0, CRATER_RADIUS, craterDistance);

  return hills - 4 * craterFalloff;
}

export function heightAt(x, z, seed) {
  let height = rawHeightAt(x, z, seed);

  const baseDistance = Math.hypot(x, z);
  const baseWeight = 1 - smoothstep(0, BASE_FLATTEN_RADIUS, baseDistance);
  height = mix(height, 0, baseWeight);

  for (const site of SITES) {
    const siteDistance = Math.hypot(x - site.x, z - site.z);
    if (siteDistance < SITE_FLATTEN_RADIUS) {
      const siteBaseHeight = clamp(
        rawHeightAt(site.x, site.z, seed),
        MIN_HEIGHT,
        MAX_HEIGHT,
      );
      const siteWeight = 1 - smoothstep(0, SITE_FLATTEN_RADIUS, siteDistance);
      height = mix(height, siteBaseHeight, siteWeight);
    }
  }

  return clamp(height, MIN_HEIGHT, MAX_HEIGHT);
}

export function terrainColor(x, z, seed) {
  const height = heightAt(x, z, seed);
  const sampleDistance = 1.5;
  const dx =
    (heightAt(x + sampleDistance, z, seed) -
      heightAt(x - sampleDistance, z, seed)) /
    (2 * sampleDistance);
  const dz =
    (heightAt(x, z + sampleDistance, seed) -
      heightAt(x, z - sampleDistance, seed)) /
    (2 * sampleDistance);
  const slope = Math.hypot(dx, dz);

  const low = [0xc9 / 255, 0x8d / 255, 0x5a / 255];
  const mid = [0xa0 / 255, 0x5f / 255, 0x3c / 255];
  const high = [0xc9 / 255, 0xa3 / 255, 0x7e / 255];
  const basalt = [0x5d / 255, 0x44 / 255, 0x38 / 255];

  const lowToMid = smoothstep(-2, 5, height);
  const midToHigh = smoothstep(5, 12, height);
  const steepness = smoothstep(0.45, 1.1, slope);

  const color = low.map((channel, index) => {
    const lowMidColor = mix(channel, mid[index], lowToMid);
    const heightColor = mix(lowMidColor, high[index], midToHigh);
    return mix(heightColor, basalt[index], steepness);
  });

  return color.map((channel) => clamp(channel, 0, 1));
}

function distanceToSegment(x, z, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSquared = dx * dx + dz * dz;
  const projection = lengthSquared === 0
    ? 0
    : clamp(((x - ax) * dx + (z - az) * dz) / lengthSquared, 0, 1);
  const nearestX = ax + projection * dx;
  const nearestZ = az + projection * dz;
  return Math.hypot(x - nearestX, z - nearestZ);
}

function isValidRockLocation(x, z) {
  if (Math.hypot(x, z) <= 20) {
    return false;
  }

  for (const site of SITES) {
    if (Math.hypot(x - site.x, z - site.z) <= 16) {
      return false;
    }

    if (distanceToSegment(x, z, 0, 0, site.x, site.z) <= 6) {
      return false;
    }
  }

  return true;
}

export function createTerrain(seed) {
  const terrainHeight = (x, z) => heightAt(x, z, seed);
  const sites = SITES.map((site) => ({
    ...site,
    y: terrainHeight(site.x, site.z),
  }));
  const base = { x: 0, z: 0, y: terrainHeight(0, 0) };

  const rockRng = mulberry32(seed + 500);
  const rocks = [];
  let attempts = 0;

  while (rocks.length < 130 && attempts < 10000) {
    attempts += 1;
    const x = range(rockRng, -HALF_WORLD, HALF_WORLD);
    const z = range(rockRng, -HALF_WORLD, HALF_WORLD);

    if (!isValidRockLocation(x, z)) {
      continue;
    }

    rocks.push({
      x,
      z,
      y: terrainHeight(x, z),
      r: range(rockRng, 0.8, 3.2),
      rot: range(rockRng, 0, TAU),
      sx: range(rockRng, 0.7, 1.4),
      sy: range(rockRng, 0.5, 1.1),
      sz: range(rockRng, 0.7, 1.4),
    });
  }

  const crystalRng = mulberry32(seed + 1000);
  const crystals = [];

  for (const site of SITES) {
    const count = rangeInt(crystalRng, 5, 8);

    for (let i = 0; i < count; i += 1) {
      const distance = range(crystalRng, 6, 11);
      const angle = range(crystalRng, 0, TAU);
      const x = site.x + Math.cos(angle) * distance;
      const z = site.z + Math.sin(angle) * distance;

      crystals.push({
        siteId: site.id,
        x,
        z,
        y: terrainHeight(x, z),
        h: range(crystalRng, 1.2, 3.4),
        r: range(crystalRng, 0.35, 0.8),
        rot: range(crystalRng, 0, TAU),
        tilt: range(crystalRng, 0, 0.25),
      });
    }
  }

  return {
    size: WORLD_SIZE,
    sites,
    base,
    rocks,
    crystals,
    heightAt: terrainHeight,
  };
}
