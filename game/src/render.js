import * as THREE from '../vendor/three.module.min.js';
import { createSky } from './sky.js';
import { createEffects } from './effects.js';
import { createRover } from './rover.js';
import { buildProps } from './props.js';
import { terrainColor } from './terrain.js';

// Softens a value into 0..1 between two edges, eased at both ends.
function fade(low, high, value) {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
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

  // The ground: a 400 by 400 plane cut into 150 by 150 segments, every
  // vertex dropped onto the terrain height and tinted by the terrain colour
  // function, so the surface reads as hills and valleys rather than a flat
  // sheet.
  const groundGeo = new THREE.PlaneGeometry(400, 400, 150, 150);
  const verts = groundGeo.attributes.position;
  const tints = new Float32Array(verts.count * 3);
  const tmpColor = new THREE.Color();

  // PlaneGeometry starts in XY. After rotateX(-PI / 2), local y maps to
  // world -z and the displaced local z maps to world height (y).
  for (let i = 0; i < verts.count; i += 1) {
    const wx = verts.getX(i);
    const wz = -verts.getY(i);
    verts.setZ(i, terrain.heightAt(wx, wz));

    const shade = terrainColor(wx, wz, seed);
    if (Array.isArray(shade)) {
      tmpColor.setRGB(shade[0], shade[1], shade[2]);
    } else if (shade && typeof shade === 'object' && 'r' in shade) {
      tmpColor.setRGB(shade.r, shade.g, shade.b);
    } else {
      tmpColor.set(shade);
    }

    const slot = i * 3;
    tints[slot] = tmpColor.r;
    tints[slot + 1] = tmpColor.g;
    tints[slot + 2] = tmpColor.b;
  }

  verts.needsUpdate = true;
  groundGeo.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3));
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.computeVertexNormals();

  const ground = new THREE.Mesh(
    groundGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0 }),
  );
  ground.receiveShadow = true;
  scene.add(ground);

  // Rocks, crystals, beacons and the base pad, all placed by props.js.
  const dressing = buildProps(scene, terrain);

  // The sun casts the scene's shadows; the shadow frustum follows the
  // rover, so the shadow map stays tight around the action.
  const sun = sky.sunLight;
  sun.castShadow = true;
  sun.shadow.camera.left = -60;
  sun.shadow.camera.right = 60;
  sun.shadow.camera.top = 60;
  sun.shadow.camera.bottom = -60;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 700;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;

  // Camera state, kept between frames so the chase view glides instead of
  // snapping. The haze colours are the two ends of the fog's day blend.
  const camEase = new THREE.Vector3(55, 26, 0);
  const camGoal = new THREE.Vector3();
  const camAim = new THREE.Vector3();
  const orbitAim = new THREE.Vector3(0, 2, 0);
  const hazeWarm = new THREE.Color(0xd8a06a);
  const hazeCold = new THREE.Color(0x0a0f1e);
  const hazeMix = new THREE.Color();
  let elapsed = 0;

  camera.position.copy(camEase);
  camera.lookAt(orbitAim);

  let prevW = -1;
  let prevH = -1;

  // Keep the drawing buffer matched to the canvas box; cheap to call every
  // frame because it only resizes when the size actually changed.
  function fit() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w !== prevW || h !== prevH) {
      prevW = w;
      prevH = h;
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }
  }

  // One frame: advance the clock, refresh sky, dust and rover, pick the
  // camera for the current screen, then render. `cam` picks the view:
  // orbit for the title, chase while driving, top for the map, fixed for
  // the composed screenshot stills.
  function paint(state, screen, cam = { mode: 'chase' }, dt = 0) {
    fit();
    elapsed += dt;

    const storm = state.storm.strength;
    const lamps = state.timeOfDay > 0.72 || storm > 0.4;

    const { sunElevation } = sky.update(state.timeOfDay, elapsed);
    effects.update(state.timeOfDay, storm, elapsed);

    scene.fog.density = 0.0032 + storm * 0.012 + (state.timeOfDay > 0.8 ? 0.001 : 0);
    hazeMix.copy(hazeWarm).lerp(hazeCold, fade(0.72, 0.85, state.timeOfDay));
    scene.fog.color.copy(hazeMix);

    rover.update(state.rover, dt, lamps);
    dressing.update(state, elapsed);

    const roverPos = rover.group.position;
    const heading = state.rover.heading !== undefined ? state.rover.heading : rover.group.rotation.y;
    const fwdX = Math.sin(heading);
    const fwdZ = Math.cos(heading);
    const mode = cam?.mode || 'chase';

    if (mode === 'orbit') {
      // Slow turntable around the base for the title screen.
      const angle = elapsed * 0.05;
      camera.position.set(Math.cos(angle) * 55, 26, Math.sin(angle) * 55);
      camera.up.set(0, 1, 0);
      camera.lookAt(orbitAim);
    } else if (mode === 'top') {
      // Straight down over the rover for the survey map.
      camera.position.set(roverPos.x, 90, roverPos.z + 0.1);
      camera.up.set(0, 0, -1);
      camera.lookAt(roverPos);
    } else if (mode === 'fixed') {
      // A staged camera, used only by the screenshot stills.
      camera.position.set(...cam.pos);
      camera.up.set(0, 1, 0);
      camera.lookAt(new THREE.Vector3(...cam.look));
    } else {
      // Chase: glide behind the rover and look a little ahead of it.
      camGoal.set(roverPos.x - fwdX * 9.5, roverPos.y + 4.2, roverPos.z - fwdZ * 9.5);
      camEase.lerp(camGoal, 1 - Math.exp(-6 * Math.max(dt, 1 / 60)));
      camera.position.copy(camEase);
      camera.up.set(0, 1, 0);
      camAim.set(roverPos.x + fwdX * 7, roverPos.y + 1.2, roverPos.z + fwdZ * 7);
      camera.lookAt(camAim);
      camera.position.y += Math.sin(elapsed * 61) * (state.bump || 0) * 0.15;
    }

    // The sky dome and the stars ride with the camera; the planet does not.
    sky.setCameraPosition(camera.position.x, camera.position.y, camera.position.z);

    // The sun's shadow frustum stays centred on the rover.
    sun.position.add(roverPos);
    sun.target.position.copy(roverPos);
    sun.target.updateMatrixWorld();

    renderer.render(scene, camera);
  }

  return { draw: paint, resize: fit, scene, camera };
}
