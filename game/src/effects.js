import * as THREE from '../vendor/three.module.min.js';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(edge0, edge1, value) {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function mulberry32(seed) {
  let state = seed >>> 0;

  return function nextRandom() {
    let value = state += 0x6D2B79F5;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function createEffects(scene) {
  const auroraPlanes = [];
  const azimuths = [0.4, 2.4, 4.4];

  const vertexShader = `
    uniform float uTime;
    uniform float uPhase;

    varying vec2 vUv;
    varying vec3 vWorldPosition;

    void main() {
      vUv = uv;

      vec3 displacedPosition = position;
      displacedPosition.y += sin(
        uv.x * 6.2831 * 2.0 + uTime * 0.35 + uPhase
      ) * 18.0 * uv.y;

      vec4 worldPosition = modelMatrix * vec4(displacedPosition, 1.0);
      vWorldPosition = worldPosition.xyz;
      gl_Position = projectionMatrix * viewMatrix * worldPosition;
    }
  `;

  const fragmentShader = `
    uniform float uTime;
    uniform float uOpacity;
    uniform float uPhase;

    varying vec2 vUv;
    varying vec3 vWorldPosition;

    void main() {
      vec3 bottomColor = vec3(0.2235294, 1.0, 0.5333333);
      vec3 topColor = vec3(0.2156863, 0.7843137, 1.0);
      vec3 color = mix(bottomColor, topColor, vUv.y);

      float verticalFalloff =
        smoothstep(0.0, 0.12, vUv.y) *
        (1.0 - smoothstep(0.82, 1.0, vUv.y));
      float alpha = (1.0 - vUv.y) * verticalFalloff;
      alpha *= 0.6 + 0.4 * sin(vUv.x * 25.1327 + uTime * 0.5 + uPhase);

      gl_FragColor = vec4(color * alpha, alpha) * uOpacity;
    }
  `;

  for (const phase of azimuths) {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uPhase: { value: phase },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      fog: false,
    });

    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(520, 100, 48, 1),
      material,
    );

    plane.position.set(
      Math.cos(phase) * 620,
      120,
      Math.sin(phase) * 620,
    );
    plane.lookAt(0, 40, 0);
    scene.add(plane);
    auroraPlanes.push(plane);
  }

  const random = mulberry32(0x5EED1234);
  const positions = new Float32Array(900 * 3);

  for (let i = 0; i < 900; i += 1) {
    const offset = i * 3;
    positions[offset] = random() * 260 - 130;
    positions[offset + 1] = 10 + random() * 40 - 20;
    positions[offset + 2] = random() * 260 - 130;
  }

  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(positions, 3),
  );

  const dustMaterial = new THREE.PointsMaterial({
    color: 0xd8a06a,
    size: 1.6,
    transparent: true,
    opacity: 0.05,
    depthWrite: false,
  });

  const dust = new THREE.Points(dustGeometry, dustMaterial);
  scene.add(dust);

  return {
    update(timeOfDay, stormStrength, elapsed) {
      const auroraOpacity =
        smoothstep(0.78, 0.9, timeOfDay) *
        0.75 *
        (1 - stormStrength * 0.7);

      for (const plane of auroraPlanes) {
        plane.material.uniforms.uOpacity.value = auroraOpacity;
        plane.material.uniforms.uTime.value = elapsed;
      }

      dustMaterial.opacity = 0.05 + stormStrength * 0.5;
      dust.position.x = ((elapsed * 8 * (0.2 + stormStrength)) % 60) - 30;
      dust.position.z = ((elapsed * 3) % 60) - 30;
      dust.rotation.y = elapsed * 0.01 * (0.5 + stormStrength);
    },
  };
}
