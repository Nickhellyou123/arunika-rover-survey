import * as THREE from '../vendor/three.module.min.js';

// A small seeded generator for the star field, kept local so the sky never
// depends on the terrain's random module. Same sequence as the classic
// mulberry32 generator, written out here in full.
function seeded(seed) {
  let cursor = seed >>> 0;

  return function draw() {
    cursor += 0x6D2B79F5;
    let mix = cursor;
    mix = Math.imul(mix ^ (mix >>> 15), mix | 1);
    mix ^= mix + Math.imul(mix ^ (mix >>> 7), mix | 61);
    return ((mix ^ (mix >>> 14)) >>> 0) / 4294967296;
  };
}

function clampNum(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

// Smooth 0..1 ramp between two edges, eased at both ends.
function ease(low, high, value) {
  const t = clampNum((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
}

// Sky colours through the mission day, keyed by time of day (0 is dawn,
// 1 is deep night). `high` is the zenith colour and `low` the horizon glow;
// the two are turned into THREE colours once, at load time.
const DAY_STOPS = [
  { at: 0.0, high: 0x2a1e4a, low: 0xff7a3c },
  { at: 0.15, high: 0x3a4a7a, low: 0xffb36a },
  { at: 0.5, high: 0x4a90d8, low: 0xbcd8e8 },
  { at: 0.75, high: 0x3a3a6a, low: 0xff6a3c },
  { at: 0.9, high: 0x060a18, low: 0x1a2340 },
  { at: 1.0, high: 0x04060f, low: 0x0e1428 },
].map((stop) => ({
  at: stop.at,
  high: new THREE.Color(stop.high),
  low: new THREE.Color(stop.low),
}));

// Pick the sky colours for a moment in the day by blending the two stops
// that bracket it. Writes into the two target colours the caller owns.
function blendSky(moment, highTarget, lowTarget) {
  const first = DAY_STOPS[0];
  if (moment <= first.at) {
    highTarget.copy(first.high);
    lowTarget.copy(first.low);
    return;
  }

  const last = DAY_STOPS[DAY_STOPS.length - 1];
  if (moment >= last.at) {
    highTarget.copy(last.high);
    lowTarget.copy(last.low);
    return;
  }

  for (let i = 0; i < DAY_STOPS.length - 1; i += 1) {
    const start = DAY_STOPS[i];
    const end = DAY_STOPS[i + 1];
    if (moment <= end.at) {
      const share = (moment - start.at) / (end.at - start.at);
      highTarget.copy(start.high).lerp(end.high, share);
      lowTarget.copy(start.low).lerp(end.low, share);
      return;
    }
  }
}

export function createSky(scene) {
  const topTint = new THREE.Color();
  const lowTint = new THREE.Color();
  const sunTint = new THREE.Color();

  // The sky dome: a gradient shell with a sun glow and a warm haze hugging
  // the horizon, all driven by uniforms the update step rewrites each frame.
  const domeMaterial = new THREE.ShaderMaterial({
    uniforms: {
      skyTop: { value: topTint },
      skyLow: { value: lowTint },
      sunVec: { value: new THREE.Vector3(0, 1, 0) },
      sunGlow: { value: sunTint },
      sunPower: { value: 0 },
    },
    vertexShader: `
      varying vec3 vRay;
      void main() {
        vRay = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 skyTop;
      uniform vec3 skyLow;
      uniform vec3 sunVec;
      uniform vec3 sunGlow;
      uniform float sunPower;
      varying vec3 vRay;
      void main() {
        vec3 dir = normalize(vRay);
        float height = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 shade = mix(skyLow, skyTop, height);
        float flare = pow(max(dot(dir, normalize(sunVec)), 0.0), 350.0);
        shade += flare * sunGlow * sunPower;
        float haze = pow(1.0 - abs(dir.y), 6.0);
        shade += haze * skyLow * 0.6;
        gl_FragColor = vec4(shade, 1.0);
      }
    `,
    side: THREE.BackSide,
    fog: false,
  });

  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), domeMaterial);
  scene.add(dome);

  // The ringed planet hangs south-west of the first survey site, low over
  // the ridge, so the cover camera catches it above the dawn horizon. The
  // night camera faces the other way and gets the aurora instead.
  const planetGroup = new THREE.Group();
  planetGroup.position.set(-300, 80, 600);

  // Cool teal-gold so the ringed planet reads against the warm dawn sky.
  const planetSkin = new THREE.MeshBasicMaterial({
    color: 0x9fd8c8,
    transparent: true,
    opacity: 0.95,
    fog: false,
  });
  const planet = new THREE.Mesh(new THREE.SphereGeometry(85, 32, 24), planetSkin);
  planetGroup.add(planet);

  const ringSkin = new THREE.MeshBasicMaterial({
    // Warm gold: reads as a Saturn ring against the orange dawn sky and
    // the pale planet disc.
    color: 0xe8c878,
    transparent: true,
    opacity: 0.95,
    fog: false,
    // The ring is seen from both sides as the rover moves around the map.
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(110, 175, 64), ringSkin);
  // Tilted mostly face-on to the south-west (the cover camera's direction),
  // so the ring reads as an ellipse around the planet instead of a line.
  ring.rotation.x = 0.35;
  ring.rotation.z = 0.2;
  planetGroup.add(ring);
  scene.add(planetGroup);

  // Stars: fourteen hundred points on a shell, drawn from a fixed seed so
  // the night sky never changes between runs.
  const starDraw = seeded(0x6d2b79f5);
  const starCoords = new Float32Array(1400 * 3);
  for (let i = 0; i < 1400; i += 1) {
    const up = starDraw();
    const turn = starDraw() * Math.PI * 2;
    const flat = Math.sqrt(1 - up * up);
    const slot = i * 3;
    starCoords[slot] = Math.cos(turn) * flat * 880;
    starCoords[slot + 1] = up * 880;
    starCoords[slot + 2] = Math.sin(turn) * flat * 880;
  }

  const starShape = new THREE.BufferGeometry();
  starShape.setAttribute('position', new THREE.BufferAttribute(starCoords, 3));
  const starSkin = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 1.6,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const stars = new THREE.Points(starShape, starSkin);
  scene.add(stars);

  // The two lights that shape the whole scene: a sun that climbs through
  // the day and a soft hemisphere fill from sky and ground.
  const sun = new THREE.DirectionalLight(0xfff2d8, 0);
  scene.add(sun);
  const ambient = new THREE.HemisphereLight(0xbcd8ff, 0x4a3428, 0.25);
  scene.add(ambient);

  // Colour ramps for the sun and the hemisphere light as the sun climbs.
  const sunLow = new THREE.Color(0xff9a3c);
  const sunHigh = new THREE.Color(0xfff2d8);
  const glowLow = new THREE.Color(0xff8a2a);
  const glowHigh = new THREE.Color(0xfff6d8);
  const skyLowTint = new THREE.Color(0xffd9a0);
  const skyHighTint = new THREE.Color(0xbcd8ff);
  const groundLowTint = new THREE.Color(0x7a4a30);
  const groundHighTint = new THREE.Color(0x4a3428);
  const sunDir = new THREE.Vector3();

  // The dome and the stars travel with the camera so the shell never runs
  // out; the planet stays fixed in the world.
  function placeDome(x, y, z) {
    dome.position.set(x, y, z);
    stars.position.set(x, y, z);
  }

  // Advance the sky to a time of day. Returns the sun's elevation so the
  // caller can use it (the renderer currently only needs the lights set).
  function refresh(timeOfDay, elapsed) {
    const moment = clampNum(timeOfDay, 0, 1);
    const rise = Math.max(-0.15, Math.sin(((moment - 0.02) / 0.9) * Math.PI) * 0.9);
    const bearing = (1 - moment) * Math.PI * 0.9 + 0.1;

    // Negative X is east and positive X is west, so this sweeps east to west.
    sunDir.set(Math.cos(bearing), rise, 0.25).normalize();

    const daylight = clampNum(rise, 0, 1);
    sun.position.copy(sunDir).multiplyScalar(300);
    sun.intensity = clampNum(rise * 2.2, 0, 2.2);
    sun.color.copy(sunLow).lerp(sunHigh, daylight);

    ambient.intensity = 0.25 + 0.55 * daylight;
    ambient.color.copy(skyLowTint).lerp(skyHighTint, daylight);
    ambient.groundColor.copy(groundLowTint).lerp(groundHighTint, daylight);

    blendSky(moment, topTint, lowTint);
    domeMaterial.uniforms.skyTop.value.copy(topTint);
    domeMaterial.uniforms.skyLow.value.copy(lowTint);
    domeMaterial.uniforms.sunVec.value.copy(sunDir);
    domeMaterial.uniforms.sunGlow.value.copy(glowLow).lerp(glowHigh, daylight);
    domeMaterial.uniforms.sunPower.value = clampNum(rise * 3, 0, 1.2);

    starSkin.opacity = ease(0.72, 0.85, moment);

    const nightShare = ease(0.7, 0.9, moment);
    const discGlow = 0.85 + (1.0 - 0.85) * nightShare;
    planetSkin.opacity = discGlow;
    ringSkin.opacity = discGlow;
    ring.rotation.z = 0.3 + elapsed * 0.025;

    return { sunElevation: rise };
  }

  return { update: refresh, setCameraPosition: placeDome, sunLight: sun, hemiLight: ambient };
}
