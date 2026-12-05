import * as THREE from '../vendor/three.module.min.js';

// The survey rover as a visible machine: a six-wheel chassis with a sensor
// mast, twin-lens head, beacon lamp, striped pennant and an ARUNIKA
// nameplate on each flank. This module only assembles the meshes and mirrors
// the rover state onto them; the driving itself lives in world.js, and the
// cameras that look at the rover live in render.js.
export function createRover() {
  const rig = new THREE.Group();
  const rollers = [];
  const lampFaces = [];

  // Shared factory for the dull, flat-shaded metals and plastics of the
  // chassis. `tone` is the base colour and `grip` the roughness; pass a
  // `glow` colour and the part also shines with that tint.
  function finish(tone, grip = 0.75, glow = null, glowPower = 1) {
    const recipe = { color: tone, roughness: grip, flatShading: true };
    if (glow !== null) {
      recipe.emissive = glow;
      recipe.emissiveIntensity = glowPower;
    }
    return new THREE.MeshStandardMaterial(recipe);
  }

  // Bolt one piece onto the rig. `at` is an [x, y, z] position and `tilt`
  // an optional [x, y, z] rotation in radians.
  function bolt(shape, skin, at, tilt) {
    const piece = new THREE.Mesh(shape, skin);
    piece.position.set(at[0], at[1], at[2]);
    if (tilt) piece.rotation.set(tilt[0], tilt[1], tilt[2]);
    rig.add(piece);
    return piece;
  }

  // Hull and deck, stacked from the belly upward, in the order they sit.
  // Each entry is a shape, a skin and a position; the loop bolts them on.
  const hullSpecs = [
    { shape: new THREE.BoxGeometry(2.2, 0.55, 3.2), skin: finish(0xe8e4da, 0.6), at: [0, 0.95, 0] },
    { shape: new THREE.BoxGeometry(2.0, 0.35, 2.9), skin: finish(0xc96a2e), at: [0, 0.55, 0] },
    { shape: new THREE.BoxGeometry(1.6, 0.3, 2.0), skin: finish(0x3a3f4a), at: [0, 1.35, 0] },
    { shape: new THREE.CylinderGeometry(0.07, 0.09, 1.3, 12), skin: finish(0x3a3f4a), at: [0.55, 2.1, -0.9] },
    { shape: new THREE.BoxGeometry(0.5, 0.22, 0.28), skin: finish(0x20242c), at: [0.55, 2.8, -0.9] },
  ];
  for (const spec of hullSpecs) bolt(spec.shape, spec.skin, spec.at);

  // Twin lenses on the mast head, sharing one glowing cyan skin.
  const lensSkin = finish(0x66d9ff, 0.35, 0x66d9ff, 1.5);
  for (const lx of [0.43, 0.67]) {
    bolt(new THREE.BoxGeometry(0.08, 0.07, 0.03), lensSkin, [lx, 2.8, -0.745]);
  }

  // Beacon aerial and its red tip lamp at the rear corner of the deck.
  bolt(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 8), finish(0x3a3f4a), [-0.7, 2.2, -1.1]);
  bolt(
    new THREE.SphereGeometry(0.055, 10, 8),
    finish(0xff5a3c, 0.35, 0xff5a3c, 1.5),
    [-0.7, 2.75, -1.1],
  );

  // Two grab handles on the right flank, slightly splayed outward.
  bolt(new THREE.BoxGeometry(0.09, 0.55, 0.09), finish(0x8a8f9a), [1.0, 0.8, 0.9], [0, 0, 0.45]);
  bolt(new THREE.BoxGeometry(0.075, 0.42, 0.075), finish(0x8a8f9a), [1.22, 0.4, 0.98], [0, 0, 0.35]);

  // Six wheels: a pair on each side, front, middle and rear. Every wheel is
  // a dark tyre with an orange hub on both faces, grouped on its own axle so
  // the update step can spin it around the axle.
  const tyreSkin = finish(0x26262b, 0.9);
  const hubSkin = finish(0xc96a2e, 0.75);
  for (const side of [-1.15, 1.15]) {
    for (const along of [-1.15, 0, 1.15]) {
      const axle = new THREE.Group();
      axle.position.set(side, 0.42, along);
      rig.add(axle);

      const tyre = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.35, 18), tyreSkin);
      tyre.rotation.z = Math.PI / 2;
      axle.add(tyre);

      for (const face of [-1, 1]) {
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 12), hubSkin);
        hub.rotation.z = Math.PI / 2;
        hub.position.x = face * 0.205;
        axle.add(hub);
      }

      rollers.push(axle);
    }
  }

  // Headlamp lenses on the nose, warm white and dim until the lamps switch
  // on. Each side gets its own material so the glow can be driven per lamp.
  for (const side of [-0.7, 0.7]) {
    const face = finish(0xfff2c8, 0.35, 0xfff2c8, 0.4);
    lampFaces.push(face);
    bolt(new THREE.BoxGeometry(0.22, 0.14, 0.08), face, [side, 0.95, 1.62]);
  }

  // The beam itself: a spotlight aimed far ahead, dark until switched on.
  const beam = new THREE.SpotLight(0xffe9b0, 0, 45, 0.5, 0.5);
  beam.position.set(0, 1.1, 1.6);
  beam.target.position.set(0, 0, 12);
  rig.add(beam);
  rig.add(beam.target);

  // Side nameplates: the word ARUNIKA painted on a transparent canvas and
  // wrapped onto both flanks of the hull.
  const plate = document.createElement('canvas');
  plate.width = 512;
  plate.height = 128;
  const plateInk = plate.getContext('2d');
  plateInk.clearRect(0, 0, plate.width, plate.height);
  plateInk.fillStyle = '#20242c';
  plateInk.font = 'bold 76px sans-serif';
  plateInk.textAlign = 'center';
  plateInk.textBaseline = 'middle';
  plateInk.fillText('ARUNIKA', plate.width / 2, plate.height / 2);

  const plateImage = new THREE.CanvasTexture(plate);
  if (THREE.SRGBColorSpace) plateImage.colorSpace = THREE.SRGBColorSpace;
  const plateSkin = new THREE.MeshStandardMaterial({
    map: plateImage,
    transparent: true,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  bolt(new THREE.PlaneGeometry(1.6, 0.4), plateSkin, [-1.11, 0.95, 0], [0, -Math.PI / 2, 0]);
  bolt(new THREE.PlaneGeometry(1.6, 0.4), plateSkin, [1.11, 0.95, 0], [0, Math.PI / 2, 0]);

  // Pennant: four red-and-cream stripes on a short pole at the rear.
  const pennant = document.createElement('canvas');
  pennant.width = 256;
  pennant.height = 160;
  const pennantInk = pennant.getContext('2d');
  const stripe = pennant.height / 4;
  for (let band = 0; band < 4; band += 1) {
    pennantInk.fillStyle = band % 2 === 0 ? '#e53935' : '#f5f2e9';
    pennantInk.fillRect(0, band * stripe, pennant.width, stripe);
  }
  const pennantImage = new THREE.CanvasTexture(pennant);
  if (THREE.SRGBColorSpace) pennantImage.colorSpace = THREE.SRGBColorSpace;
  const pennantSkin = new THREE.MeshStandardMaterial({
    map: pennantImage,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  bolt(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 8), finish(0x8a8f9a), [-0.9, 1.9, -1.5]);
  bolt(new THREE.PlaneGeometry(0.45, 0.3), pennantSkin, [-0.65, 2.12, -1.5]);

  rig.rotation.order = 'YXZ';

  // Mirror the physics state onto the meshes: position, heading, pitch and
  // roll, plus wheel spin from the road speed and the lamp state.
  function refresh(pose, step, lamps) {
    const safe = pose ?? {};
    const px = Number.isFinite(safe.x) ? safe.x : 0;
    const py = Number.isFinite(safe.y) ? safe.y : 0;
    const pz = Number.isFinite(safe.z) ? safe.z : 0;
    const yaw = Number.isFinite(safe.heading) ? safe.heading : 0;
    const nose = Number.isFinite(safe.pitch) ? safe.pitch : 0;
    const lean = Number.isFinite(safe.roll) ? safe.roll : 0;
    const road = Number.isFinite(safe.speed) ? safe.speed : 0;
    const tick = Number.isFinite(step) ? step : 0;

    rig.position.set(px, py, pz);
    rig.rotation.set(-nose, yaw, lean, 'YXZ');

    const spin = (road * tick) / 0.42;
    for (const axle of rollers) axle.rotation.x += spin;

    beam.intensity = lamps ? 60 : 0;
    const shine = lamps ? 2.5 : 0.4;
    for (const face of lampFaces) face.emissiveIntensity = shine;
  }

  return { group: rig, update: refresh, headlight: beam };
}
