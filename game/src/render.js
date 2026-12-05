import * as THREE from '../vendor/three.module.min.js';
import { createSky } from './sky.js';
import { createEffects } from './effects.js';
import { createRover } from './rover.js';
import { buildProps } from './props.js';
import { terrainColor } from './terrain.js';

let elapsed = 0;

function smoothstep(edge0, edge1, value) {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function createRenderer(canvas, terrain, seed) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x1a1210, 0.0035);

  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 2000);
  const sky = createSky(scene);
  const effects = createEffects(scene);
  const rover = createRover();
  scene.add(rover.group);

  const geometry = new THREE.PlaneGeometry(400, 400, 150, 150);
  const positions = geometry.attributes.position;
  const vertexColors = new Float32Array(positions.count * 3);
  const colorScratch = new THREE.Color();

  // PlaneGeometry starts in XY. After rotateX(-PI / 2), local y maps to world -z
  // and the displaced local z coordinate maps to world height (y).
  for (let i = 0; i < positions.count; i += 1) {
    const worldX = positions.getX(i);
    const worldZ = -positions.getY(i);
    positions.setZ(i, terrain.heightAt(worldX, worldZ));

    const value = terrainColor(worldX, worldZ, seed);
    if (Array.isArray(value)) {
      colorScratch.setRGB(value[0], value[1], value[2]);
    } else if (value && typeof value === 'object' && 'r' in value) {
      colorScratch.setRGB(value.r, value.g, value.b);
    } else {
      colorScratch.set(value);
    }

    const offset = i * 3;
    vertexColors[offset] = colorScratch.r;
    vertexColors[offset + 1] = colorScratch.g;
    vertexColors[offset + 2] = colorScratch.b;
  }

  positions.needsUpdate = true;
  geometry.setAttribute(
    'color',
    new THREE.Float32BufferAttribute(vertexColors, 3)
  );
  geometry.rotateX(-Math.PI / 2);
  geometry.computeVertexNormals();

  const terrainMesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.95,
      metalness: 0
    })
  );
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  const props = buildProps(scene, terrain);

  const sunLight = sky.sunLight;
  sunLight.castShadow = true;
  sunLight.shadow.camera.left = -60;
  sunLight.shadow.camera.right = 60;
  sunLight.shadow.camera.top = 60;
  sunLight.shadow.camera.bottom = -60;
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 700;
  sunLight.shadow.camera.updateProjectionMatrix();
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.bias = -0.0005;

  const smoothedCameraPosition = new THREE.Vector3(55, 26, 0);
  const desiredCameraPosition = new THREE.Vector3();
  const cameraLookTarget = new THREE.Vector3();
  const orbitLookTarget = new THREE.Vector3(0, 2, 0);
  const fogWarm = new THREE.Color(0xd8a06a);
  const fogCool = new THREE.Color(0x0a0f1e);
  const fogColor = new THREE.Color();

  camera.position.copy(smoothedCameraPosition);
  camera.lookAt(orbitLookTarget);

  let lastWidth = -1;
  let lastHeight = -1;

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;

    if (width !== lastWidth || height !== lastHeight) {
      lastWidth = width;
      lastHeight = height;
      camera.aspect = width / Math.max(height, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    }
  }

  function draw(state, screen, cam = { mode: 'chase' }, dt = 0) {
    resize();
    elapsed += dt;

    const stormStrength = state.storm.strength;
    const headlightsOn = state.timeOfDay > 0.72 || stormStrength > 0.4;

    const { sunElevation } = sky.update(state.timeOfDay, elapsed);
    effects.update(state.timeOfDay, stormStrength, elapsed);

    scene.fog.density =
      0.0032 +
      stormStrength * 0.012 +
      (state.timeOfDay > 0.8 ? 0.001 : 0);
    fogColor.copy(fogWarm).lerp(
      fogCool,
      smoothstep(0.72, 0.85, state.timeOfDay)
    );
    scene.fog.color.copy(fogColor);

    rover.update(state.rover, dt, headlightsOn);
    props.update(state, elapsed);

    const roverPos = rover.group.position;
    const heading =
      state.rover.heading !== undefined
        ? state.rover.heading
        : rover.group.rotation.y;
    const forwardX = Math.sin(heading);
    const forwardZ = Math.cos(heading);
    const mode = cam?.mode || 'chase';

    switch (mode) {
      case 'orbit': {
        const angle = elapsed * 0.05;
        camera.position.set(
          Math.cos(angle) * 55,
          26,
          Math.sin(angle) * 55
        );
        camera.up.set(0, 1, 0);
        camera.lookAt(orbitLookTarget);
        break;
      }

      case 'top':
        camera.position.set(roverPos.x, 90, roverPos.z + 0.1);
        camera.up.set(0, 0, -1);
        camera.lookAt(roverPos);
        break;

      case 'fixed':
        camera.position.set(...cam.pos);
        camera.up.set(0, 1, 0);
        camera.lookAt(new THREE.Vector3(...cam.look));
        break;

      case 'chase':
      default: {
        desiredCameraPosition.set(
          roverPos.x - forwardX * 9.5,
          roverPos.y + 4.2,
          roverPos.z - forwardZ * 9.5
        );
        smoothedCameraPosition.lerp(
          desiredCameraPosition,
          1 - Math.exp(-6 * Math.max(dt, 1 / 60))
        );
        camera.position.copy(smoothedCameraPosition);
        camera.up.set(0, 1, 0);

        cameraLookTarget.set(
          roverPos.x + forwardX * 7,
          roverPos.y + 1.2,
          roverPos.z + forwardZ * 7
        );
        camera.lookAt(cameraLookTarget);
        camera.position.y += Math.sin(elapsed * 61) * (state.bump || 0) * 0.15;
        break;
      }
    }

    sky.setCameraPosition(
      camera.position.x,
      camera.position.y,
      camera.position.z
    );

    sunLight.position.add(roverPos);
    sunLight.target.position.copy(roverPos);
    sunLight.target.updateMatrixWorld();

    renderer.render(scene, camera);
  }

  return { draw, resize, scene, camera };
}
