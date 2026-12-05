// props.js — the dressing of the planet: scattered rocks, crystal spikes
// at each survey site, a beacon pole per site, the base pad, and the scan
// ring that blooms while a sample is being taken. Built once from the
// terrain data; update() only animates what changes (beacon pulse, scanned
// colours, the scan ring).
import * as THREE from '../vendor/three.module.min.js';

const AMBER = 0xffb03c;
const GREEN = 0x39d98a;
const CRYSTAL = 0x7fd8e8;
const CRYSTAL_GLOW = 0x2a8aa8;

function standard(color, rough, glow = null, power = 1) {
  const opts = { color, roughness: rough, flatShading: true };
  if (glow !== null) {
    opts.emissive = glow;
    opts.emissiveIntensity = power;
  }
  return new THREE.MeshStandardMaterial(opts);
}

export function buildProps(scene, terrain) {
  // Rocks: one shared dark shape, drawn as a single instanced mesh so the
  // 130 stones cost one draw call instead of 130 (SwiftShader is slow
  // enough already). Each instance keeps its own squash and tilt.
  const rockShape = new THREE.IcosahedronGeometry(1, 0);
  const rockSkin = standard(0x4a3428, 1);
  const rockMesh = new THREE.InstancedMesh(rockShape, rockSkin, terrain.rocks.length);
  const dummy = new THREE.Object3D();
  terrain.rocks.forEach((rock, i) => {
    dummy.position.set(rock.x, rock.y + rock.r * rock.sy * 0.25, rock.z);
    dummy.rotation.set(0, rock.rot, 0);
    dummy.scale.set(rock.r * rock.sx, rock.r * rock.sy, rock.r * rock.sz);
    dummy.updateMatrix();
    rockMesh.setMatrixAt(i, dummy.matrix);
  });
  rockMesh.instanceMatrix.needsUpdate = true;
  scene.add(rockMesh);

  // Crystals: pale blue spikes leaning out of the ground near each site,
  // also one instanced mesh.
  const spikeShape = new THREE.ConeGeometry(1, 1, 6);
  const spikeSkin = new THREE.MeshStandardMaterial({
    color: CRYSTAL,
    emissive: CRYSTAL_GLOW,
    emissiveIntensity: 0.55,
    roughness: 0.25,
    transparent: true,
    opacity: 0.92,
    flatShading: true,
  });
  const spikeMesh = new THREE.InstancedMesh(spikeShape, spikeSkin, terrain.crystals.length);
  terrain.crystals.forEach((crystal, i) => {
    dummy.position.set(crystal.x, crystal.y + crystal.h / 2 - 0.1, crystal.z);
    dummy.rotation.set(0, crystal.rot, crystal.tilt);
    dummy.scale.set(crystal.r, crystal.h, crystal.r);
    dummy.updateMatrix();
    spikeMesh.setMatrixAt(i, dummy.matrix);
  });
  spikeMesh.instanceMatrix.needsUpdate = true;
  scene.add(spikeMesh);

  // One beacon per site: a dark pole, a glowing orb on top, and a ring
  // painted on the ground around its foot. Amber while the site still
  // needs a scan, green once its sample is logged.
  const poleShape = new THREE.CylinderGeometry(0.09, 0.12, 4.2, 8);
  const poleSkin = standard(0x3a3f4a, 0.6);
  const orbShape = new THREE.SphereGeometry(0.55, 16, 12);
  const ringShape = new THREE.RingGeometry(1.2, 1.6, 32);
  const beacons = [];
  for (const site of terrain.sites) {
    const post = new THREE.Group();
    post.position.set(site.x, site.y, site.z);

    const pole = new THREE.Mesh(poleShape, poleSkin);
    pole.position.y = 2.1;
    post.add(pole);

    const orbSkin = new THREE.MeshStandardMaterial({
      color: AMBER,
      emissive: AMBER,
      emissiveIntensity: 1.4,
      roughness: 0.3,
    });
    const orb = new THREE.Mesh(orbShape, orbSkin);
    orb.position.y = 4.4;
    post.add(orb);

    const ringSkin = new THREE.MeshBasicMaterial({
      color: AMBER,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringShape, ringSkin);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.15;
    post.add(ring);

    scene.add(post);
    beacons.push({ siteId: site.id, orbSkin, ringSkin });
  }

  // The base pad: a low disc where the rover starts, with an orange rim.
  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(4, 4.4, 0.3, 24),
    standard(0x2e2a28, 0.9),
  );
  pad.position.set(terrain.base.x, terrain.base.y + 0.1, terrain.base.z);
  scene.add(pad);
  const rim = new THREE.Mesh(
    new THREE.RingGeometry(4.1, 4.5, 48),
    new THREE.MeshBasicMaterial({
      color: 0xff7a24,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
    }),
  );
  rim.rotation.x = -Math.PI / 2;
  rim.position.set(terrain.base.x, terrain.base.y + 0.28, terrain.base.z);
  scene.add(rim);

  // The scan ring: a single ring that blooms outward from the site being
  // scanned and fades as the scan completes.
  const scanSkin = new THREE.MeshBasicMaterial({
    color: 0x9fe8d8,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const scanRing = new THREE.Mesh(new THREE.RingGeometry(1, 1.15, 48), scanSkin);
  scanRing.rotation.x = -Math.PI / 2;
  scanRing.visible = false;
  scene.add(scanRing);

  // Per frame: pulse the beacons, flip their colours when a site is
  // surveyed, and grow the scan ring over the active scan.
  function update(state, elapsed) {
    for (const beacon of beacons) {
      const surveyed = state.scanned?.[beacon.siteId - 1] === true;
      const tint = surveyed ? GREEN : AMBER;
      beacon.orbSkin.color.setHex(tint);
      beacon.orbSkin.emissive.setHex(tint);
      beacon.orbSkin.emissiveIntensity = 1.2 + Math.sin(elapsed * 2 + beacon.siteId) * 0.5;
      beacon.ringSkin.color.setHex(tint);
      beacon.ringSkin.opacity = surveyed ? 0.45 : 0.75;
    }

    const scan = state.scan;
    if (scan) {
      const site = state.terrain?.sites?.find((place) => place.id === scan.siteId);
      if (site) {
        const progress = Math.max(0, Math.min(1, Number(scan.progress) || 0));
        scanRing.visible = true;
        scanRing.position.set(site.x, (site.y ?? 0) + 0.2, site.z);
        const size = 2 + progress * 12;
        scanRing.scale.set(size, size, 1);
        scanSkin.opacity = (1 - progress) * 0.9;
        return;
      }
    }
    scanRing.visible = false;
  }

  return { update };
}
