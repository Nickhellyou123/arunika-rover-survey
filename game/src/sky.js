import * as THREE from '../vendor/three.module.min.js';

function mulberry32(seed) {
  let state = seed >>> 0;

  return function nextRandom() {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(edge0, edge1, value) {
  const x = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return x * x * (3 - 2 * x);
}

const SKY_STOPS = [
  { time: 0.0, top: new THREE.Color(0x2a1e4a), bottom: new THREE.Color(0xff7a3c) },
  { time: 0.15, top: new THREE.Color(0x3a4a7a), bottom: new THREE.Color(0xffb36a) },
  { time: 0.5, top: new THREE.Color(0x4a90d8), bottom: new THREE.Color(0xbcd8e8) },
  { time: 0.75, top: new THREE.Color(0x3a3a6a), bottom: new THREE.Color(0xff6a3c) },
  { time: 0.9, top: new THREE.Color(0x060a18), bottom: new THREE.Color(0x1a2340) },
  { time: 1.0, top: new THREE.Color(0x04060f), bottom: new THREE.Color(0x0e1428) },
];

function lerpSkyColors(time, topTarget, bottomTarget) {
  if (time <= SKY_STOPS[0].time) {
    topTarget.copy(SKY_STOPS[0].top);
    bottomTarget.copy(SKY_STOPS[0].bottom);
    return;
  }

  const lastStop = SKY_STOPS[SKY_STOPS.length - 1];
  if (time >= lastStop.time) {
    topTarget.copy(lastStop.top);
    bottomTarget.copy(lastStop.bottom);
    return;
  }

  for (let i = 0; i < SKY_STOPS.length - 1; i += 1) {
    const start = SKY_STOPS[i];
    const end = SKY_STOPS[i + 1];

    if (time <= end.time) {
      const amount = (time - start.time) / (end.time - start.time);
      topTarget.copy(start.top).lerp(end.top, amount);
      bottomTarget.copy(start.bottom).lerp(end.bottom, amount);
      return;
    }
  }
}

export function createSky(scene) {
  const skyTopColor = new THREE.Color();
  const skyBottomColor = new THREE.Color();
  const skySunColor = new THREE.Color();

  const skyMaterial = new THREE.ShaderMaterial({
    uniforms: {
      topColor: { value: skyTopColor },
      bottomColor: { value: skyBottomColor },
      sunDirection: { value: new THREE.Vector3(0, 1, 0) },
      sunColor: { value: skySunColor },
      sunIntensity: { value: 0 },
    },
    vertexShader: `
      varying vec3 vDirection;

      void main() {
        vDirection = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDirection;
      uniform vec3 sunColor;
      uniform float sunIntensity;

      varying vec3 vDirection;

      void main() {
        vec3 dir = normalize(vDirection);
        float height = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 color = mix(bottomColor, topColor, height);

        float sunGlow = pow(max(dot(dir, normalize(sunDirection)), 0.0), 350.0);
        color += sunGlow * sunColor * sunIntensity;

        float horizonHaze = pow(1.0 - abs(dir.y), 6.0);
        color += horizonHaze * bottomColor * 0.6;

        gl_FragColor = vec4(color, 1.0);
      }
    `,
    side: THREE.BackSide,
    fog: false,
  });

  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(900, 24, 16),
    skyMaterial,
  );
  scene.add(skyDome);

  const planetGroup = new THREE.Group();
  // South-west of site 1, low in the sky (about 7 degrees up): the cover
  // camera looks south-west from the rover, so the ringed planet sits in
  // the cover frame above the ridge; the night camera looks north-west
  // and has the aurora instead.
  planetGroup.position.set(-300, 80, 600);

  // Cool teal-gold so the ringed planet reads against the warm dawn sky.
  const planetMaterial = new THREE.MeshBasicMaterial({
    color: 0x9fd8c8,
    transparent: true,
    opacity: 0.95,
    fog: false,
  });
  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(85, 32, 24),
    planetMaterial,
  );
  planetGroup.add(planet);

  const ringMaterial = new THREE.MeshBasicMaterial({
    // Warm gold: reads as a Saturn ring against the orange dawn sky and
    // the pale planet disc.
    color: 0xe8c878,
    transparent: true,
    opacity: 0.95,
    fog: false,
    // The ring is seen from both sides as the rover moves around the map.
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(110, 175, 64),
    ringMaterial,
  );
  // Tilted mostly face-on to the south-west (the cover camera's direction),
  // so the ring reads as an ellipse around the planet instead of a line.
  ring.rotation.x = 0.35;
  ring.rotation.z = 0.2;
  planetGroup.add(ring);
  scene.add(planetGroup);

  const random = mulberry32(0x6d2b79f5);
  const starPositions = new Float32Array(1400 * 3);

  for (let i = 0; i < 1400; i += 1) {
    const y = random();
    const angle = random() * Math.PI * 2;
    const horizontalRadius = Math.sqrt(1 - y * y);
    const offset = i * 3;

    starPositions[offset] = Math.cos(angle) * horizontalRadius * 880;
    starPositions[offset + 1] = y * 880;
    starPositions[offset + 2] = Math.sin(angle) * horizontalRadius * 880;
  }

  const starsGeometry = new THREE.BufferGeometry();
  starsGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(starPositions, 3),
  );

  const starsMaterial = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 1.6,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const stars = new THREE.Points(starsGeometry, starsMaterial);
  scene.add(stars);

  const sunLight = new THREE.DirectionalLight(0xfff2d8, 0);
  scene.add(sunLight);

  const hemiLight = new THREE.HemisphereLight(0xbcd8ff, 0x4a3428, 0.25);
  scene.add(hemiLight);

  const lowSunColor = new THREE.Color(0xff9a3c);
  const highSunColor = new THREE.Color(0xfff2d8);
  const skySunLowColor = new THREE.Color(0xff8a2a);
  const skySunHighColor = new THREE.Color(0xfff6d8);
  const hemiSkyLowColor = new THREE.Color(0xffd9a0);
  const hemiSkyHighColor = new THREE.Color(0xbcd8ff);
  const hemiGroundLowColor = new THREE.Color(0x7a4a30);
  const hemiGroundHighColor = new THREE.Color(0x4a3428);
  const sunDirection = new THREE.Vector3();

  function setCameraPosition(x, y, z) {
    skyDome.position.set(x, y, z);
    stars.position.set(x, y, z);
  }

  function update(timeOfDay, elapsed) {
    const time = clamp(timeOfDay, 0, 1);
    const sunElevation = Math.max(
      -0.15,
      Math.sin(((time - 0.02) / 0.9) * Math.PI) * 0.9,
    );
    const azimuth = (1 - time) * Math.PI * 0.9 + 0.1;

    // Negative X is east and positive X is west, so this sweeps east to west.
    sunDirection.set(Math.cos(azimuth), sunElevation, 0.25).normalize();

    const elevationFactor = clamp(sunElevation, 0, 1);
    sunLight.position.copy(sunDirection).multiplyScalar(300);
    sunLight.intensity = clamp(sunElevation * 2.2, 0, 2.2);
    sunLight.color.copy(lowSunColor).lerp(highSunColor, elevationFactor);

    hemiLight.intensity = 0.25 + 0.55 * elevationFactor;
    hemiLight.color.copy(hemiSkyLowColor).lerp(hemiSkyHighColor, elevationFactor);
    hemiLight.groundColor
      .copy(hemiGroundLowColor)
      .lerp(hemiGroundHighColor, elevationFactor);

    lerpSkyColors(time, skyTopColor, skyBottomColor);
    skyMaterial.uniforms.topColor.value.copy(skyTopColor);
    skyMaterial.uniforms.bottomColor.value.copy(skyBottomColor);
    skyMaterial.uniforms.sunDirection.value.copy(sunDirection);
    skyMaterial.uniforms.sunColor.value
      .copy(skySunLowColor)
      .lerp(skySunHighColor, elevationFactor);
    skyMaterial.uniforms.sunIntensity.value = clamp(sunElevation * 3, 0, 1.2);

    starsMaterial.opacity = smoothstep(0.72, 0.85, time);

    const planetNightFactor = smoothstep(0.7, 0.9, time);
    const planetOpacity = 0.85 + (1.0 - 0.85) * planetNightFactor;
    planetMaterial.opacity = planetOpacity;
    ringMaterial.opacity = planetOpacity;
    ring.rotation.z = 0.3 + elapsed * 0.025;

    return { sunElevation };
  }

  return {
    update,
    setCameraPosition,
    sunLight,
    hemiLight,
  };
}
