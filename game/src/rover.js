import * as THREE from '../vendor/three.module.min.js';

export function createRover() {
  const group = new THREE.Group();
  const wheels = [];
  const headlightMaterials = [];

  const standardMaterial = (color, roughness = 0.75, extra = {}) =>
    new THREE.MeshStandardMaterial({
      color,
      roughness,
      flatShading: true,
      ...extra
    });

  const addMesh = (geometry, material, position, rotation) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(position[0], position[1], position[2]);
    if (rotation) {
      mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
    }
    group.add(mesh);
    return mesh;
  };

  addMesh(
    new THREE.BoxGeometry(2.2, 0.55, 3.2),
    standardMaterial(0xe8e4da, 0.6),
    [0, 0.95, 0]
  );

  addMesh(
    new THREE.BoxGeometry(2.0, 0.35, 2.9),
    standardMaterial(0xc96a2e),
    [0, 0.55, 0]
  );

  addMesh(
    new THREE.BoxGeometry(1.6, 0.3, 2.0),
    standardMaterial(0x3a3f4a),
    [0, 1.35, 0]
  );

  addMesh(
    new THREE.CylinderGeometry(0.07, 0.09, 1.3, 12),
    standardMaterial(0x3a3f4a),
    [0.55, 2.1, -0.9]
  );

  addMesh(
    new THREE.BoxGeometry(0.5, 0.22, 0.28),
    standardMaterial(0x20242c),
    [0.55, 2.8, -0.9]
  );

  const lensMaterial = standardMaterial(0x66d9ff, 0.35, {
    emissive: 0x66d9ff,
    emissiveIntensity: 1.5
  });

  addMesh(
    new THREE.BoxGeometry(0.08, 0.07, 0.03),
    lensMaterial,
    [0.43, 2.8, -0.745]
  );
  addMesh(
    new THREE.BoxGeometry(0.08, 0.07, 0.03),
    lensMaterial,
    [0.67, 2.8, -0.745]
  );

  addMesh(
    new THREE.CylinderGeometry(0.02, 0.02, 1.1, 8),
    standardMaterial(0x3a3f4a),
    [-0.7, 2.2, -1.1]
  );

  addMesh(
    new THREE.SphereGeometry(0.055, 10, 8),
    standardMaterial(0xff5a3c, 0.35, {
      emissive: 0xff5a3c,
      emissiveIntensity: 1.5
    }),
    [-0.7, 2.75, -1.1]
  );

  addMesh(
    new THREE.BoxGeometry(0.09, 0.55, 0.09),
    standardMaterial(0x8a8f9a),
    [1.0, 0.8, 0.9],
    [0, 0, 0.45]
  );

  addMesh(
    new THREE.BoxGeometry(0.075, 0.42, 0.075),
    standardMaterial(0x8a8f9a),
    [1.22, 0.4, 0.98],
    [0, 0, 0.35]
  );

  const wheelMaterial = standardMaterial(0x26262b, 0.9);
  const hubMaterial = standardMaterial(0xc96a2e, 0.75);

  for (const x of [-1.15, 1.15]) {
    for (const z of [-1.15, 0, 1.15]) {
      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(x, 0.42, z);
      group.add(wheelGroup);

      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 0.35, 18),
        wheelMaterial
      );
      wheel.rotation.z = Math.PI / 2;
      wheelGroup.add(wheel);

      for (const side of [-1, 1]) {
        const hub = new THREE.Mesh(
          new THREE.CylinderGeometry(0.18, 0.18, 0.08, 12),
          hubMaterial
        );
        hub.rotation.z = Math.PI / 2;
        hub.position.x = side * 0.205;
        wheelGroup.add(hub);
      }

      wheels.push(wheelGroup);
    }
  }

  for (const x of [-0.7, 0.7]) {
    const material = standardMaterial(0xfff2c8, 0.35, {
      emissive: 0xfff2c8,
      emissiveIntensity: 0.4
    });
    headlightMaterials.push(material);

    addMesh(
      new THREE.BoxGeometry(0.22, 0.14, 0.08),
      material,
      [x, 0.95, 1.62]
    );
  }

  const headlight = new THREE.SpotLight(0xffe9b0, 0, 45, 0.5, 0.5);
  headlight.position.set(0, 1.1, 1.6);
  headlight.target.position.set(0, 0, 12);
  group.add(headlight);
  group.add(headlight.target);

  const decalCanvas = document.createElement('canvas');
  decalCanvas.width = 512;
  decalCanvas.height = 128;
  const decalContext = decalCanvas.getContext('2d');
  decalContext.clearRect(0, 0, decalCanvas.width, decalCanvas.height);
  decalContext.fillStyle = '#20242c';
  decalContext.font = 'bold 76px sans-serif';
  decalContext.textAlign = 'center';
  decalContext.textBaseline = 'middle';
  decalContext.fillText('ARUNIKA', decalCanvas.width / 2, decalCanvas.height / 2);

  const decalTexture = new THREE.CanvasTexture(decalCanvas);
  if (THREE.SRGBColorSpace) decalTexture.colorSpace = THREE.SRGBColorSpace;

  const decalMaterial = new THREE.MeshStandardMaterial({
    map: decalTexture,
    transparent: true,
    roughness: 0.8,
    side: THREE.DoubleSide
  });

  addMesh(
    new THREE.PlaneGeometry(1.6, 0.4),
    decalMaterial,
    [-1.11, 0.95, 0],
    [0, -Math.PI / 2, 0]
  );
  addMesh(
    new THREE.PlaneGeometry(1.6, 0.4),
    decalMaterial,
    [1.11, 0.95, 0],
    [0, Math.PI / 2, 0]
  );

  const flagCanvas = document.createElement('canvas');
  flagCanvas.width = 256;
  flagCanvas.height = 160;
  const flagContext = flagCanvas.getContext('2d');
  const stripeHeight = flagCanvas.height / 4;

  for (let i = 0; i < 4; i += 1) {
    flagContext.fillStyle = i % 2 === 0 ? '#e53935' : '#f5f2e9';
    flagContext.fillRect(0, i * stripeHeight, flagCanvas.width, stripeHeight);
  }

  const flagTexture = new THREE.CanvasTexture(flagCanvas);
  if (THREE.SRGBColorSpace) flagTexture.colorSpace = THREE.SRGBColorSpace;

  const flagMaterial = new THREE.MeshStandardMaterial({
    map: flagTexture,
    roughness: 0.8,
    side: THREE.DoubleSide
  });

  addMesh(
    new THREE.CylinderGeometry(0.025, 0.025, 0.7, 8),
    standardMaterial(0x8a8f9a),
    [-0.9, 1.9, -1.5]
  );

  addMesh(
    new THREE.PlaneGeometry(0.45, 0.3),
    flagMaterial,
    [-0.65, 2.12, -1.5]
  );

  group.rotation.order = 'YXZ';

  function update(roverState, dt, headlightsOn) {
    const state = roverState ?? {};
    const x = Number.isFinite(state.x) ? state.x : 0;
    const y = Number.isFinite(state.y) ? state.y : 0;
    const z = Number.isFinite(state.z) ? state.z : 0;
    const heading = Number.isFinite(state.heading) ? state.heading : 0;
    const pitch = Number.isFinite(state.pitch) ? state.pitch : 0;
    const roll = Number.isFinite(state.roll) ? state.roll : 0;
    const speed = Number.isFinite(state.speed) ? state.speed : 0;
    const deltaTime = Number.isFinite(dt) ? dt : 0;

    group.position.set(x, y, z);
    group.rotation.set(-pitch, heading, roll, 'YXZ');

    const wheelRotation = (speed * deltaTime) / 0.42;
    for (const wheel of wheels) {
      wheel.rotation.x += wheelRotation;
    }

    headlight.intensity = headlightsOn ? 60 : 0;
    const emissiveIntensity = headlightsOn ? 2.5 : 0.4;
    for (const material of headlightMaterials) {
      material.emissiveIntensity = emissiveIntensity;
    }
  }

  return { group, update, headlight };
}
