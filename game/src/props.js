import * as THREE from '../vendor/three.module.min.js';
import { SITE_RADIUS } from './terrain.js';

export function buildProps(scene, terrain) {
  const rockGeometry = new THREE.DodecahedronGeometry(1, 0);
  const rockMaterial = new THREE.MeshStandardMaterial({
    color: 0x6b4a3a,
    flatShading: true,
    roughness: 1
  });

  for (const rock of terrain.rocks) {
    const mesh = new THREE.Mesh(rockGeometry, rockMaterial);
    mesh.position.set(rock.x, rock.y + rock.r * 0.25, rock.z);
    mesh.scale.set(rock.r * rock.sx, rock.r * rock.sy, rock.r * rock.sz);
    mesh.rotation.y = rock.rot;
    mesh.castShadow = true;
    scene.add(mesh);
  }

  const crystalGeometry = new THREE.OctahedronGeometry(1, 0);
  const crystalMaterial = new THREE.MeshStandardMaterial({
    color: 0x7fe3ff,
    emissive: 0x2aa8cc,
    emissiveIntensity: 0.9,
    roughness: 0.15,
    metalness: 0.1,
    flatShading: true,
    transparent: true,
    opacity: 0.92
  });
  const crystalMeshes = [];

  for (const crystal of terrain.crystals) {
    const mesh = new THREE.Mesh(crystalGeometry, crystalMaterial);
    mesh.position.set(crystal.x, crystal.y + crystal.h * 0.45, crystal.z);
    mesh.scale.set(crystal.r, crystal.h, crystal.r);
    mesh.rotation.set(crystal.tilt, crystal.rot, 0);
    scene.add(mesh);
    crystalMeshes.push(mesh);
  }

  const beaconGeometry = new THREE.CylinderGeometry(0.12, 0.16, 4.2);
  const poleMaterial = new THREE.MeshStandardMaterial({ color: 0xd8d8d8 });
  const tipGeometry = new THREE.SphereGeometry(0.35, 16, 12);
  const ringGeometry = new THREE.TorusGeometry(1.1, 0.06, 8, 32);
  const beaconMaterials = [];

  for (const site of terrain.sites) {
    const group = new THREE.Group();
    group.position.set(site.x, site.y, site.z);

    const pole = new THREE.Mesh(beaconGeometry, poleMaterial);
    pole.position.y = 2.1;
    group.add(pole);

    const tipMat = new THREE.MeshStandardMaterial({
      color: 0xffb03c,
      emissive: 0xffb03c,
      emissiveIntensity: 2.2
    });
    const tip = new THREE.Mesh(tipGeometry, tipMat);
    tip.position.y = 4.4;
    group.add(tip);

    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffb03c });
    const groundRing = new THREE.Mesh(ringGeometry, ringMat);
    groundRing.rotation.x = -Math.PI / 2;
    groundRing.position.y = 0.15;
    group.add(groundRing);

    scene.add(group);
    beaconMaterials.push({ tipMat, ringMat });
  }

  const basePad = new THREE.Mesh(
    new THREE.CylinderGeometry(6, 6, 0.3, 32),
    new THREE.MeshStandardMaterial({ color: 0x2e2a28 })
  );
  basePad.position.set(terrain.base.x, terrain.base.y + 0.15, terrain.base.z);
  basePad.receiveShadow = true;
  scene.add(basePad);

  const markerGeometry = new THREE.BoxGeometry(0.3, 0.15, 0.3);
  const markerMaterial = new THREE.MeshStandardMaterial({
    color: 0xffb03c,
    emissive: 0xffb03c,
    emissiveIntensity: 1.5
  });
  const markerPositions = [
    [0, 5.4],
    [5.4, 0],
    [0, -5.4],
    [-5.4, 0]
  ];

  for (const [x, z] of markerPositions) {
    const marker = new THREE.Mesh(markerGeometry, markerMaterial);
    marker.position.set(
      terrain.base.x + x,
      terrain.base.y + 0.375,
      terrain.base.z + z
    );
    scene.add(marker);
  }

  const scanRing = new THREE.Mesh(
    new THREE.RingGeometry(1, 1.15, 48),
    new THREE.MeshBasicMaterial({
      color: 0x66e0ff,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  scanRing.rotation.x = -Math.PI / 2;
  scanRing.visible = false;
  scene.add(scanRing);

  return {
    update(state, elapsed) {
      crystalMaterial.emissiveIntensity = 0.7 + Math.sin(elapsed * 1.8) * 0.35;

      for (let i = 0; i < terrain.sites.length; i += 1) {
        const site = terrain.sites[i];
        const { tipMat, ringMat } = beaconMaterials[i];
        const color = state.scanned?.[site.id - 1] ? 0x39d98a : 0xffb03c;

        tipMat.color.setHex(color);
        tipMat.emissive.setHex(color);
        tipMat.emissiveIntensity =
          1.6 + Math.sin(elapsed * 2.4 + site.id) * 0.6;
        ringMat.color.setHex(color);
      }

      const scan = state.scan;
      if (scan && scan.active !== false) {
        const siteId = scan.siteId ?? scan.id;
        const site = terrain.sites.find((candidate) => candidate.id === siteId);

        if (site) {
          scanRing.visible = true;
          scanRing.position.set(site.x, site.y + 0.25, site.z);
          const radius = 2 + scan.progress * (SITE_RADIUS - 2);
          scanRing.scale.set(radius, radius, 1);
          scanRing.material.opacity = 0.55 + 0.35 * Math.sin(elapsed * 6);
        } else {
          scanRing.visible = false;
        }
      } else {
        scanRing.visible = false;
      }
    }
  };
}
