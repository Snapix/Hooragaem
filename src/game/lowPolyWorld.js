import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  HOUSE,
  BASEMENT,
  LIGHT_SWITCHES,
  POND,
  INITIAL_DOORS,
  INTERACT_TARGETS,
  PARENTS_START,
  PARENTS_SOFA,
  HOTEL_ORIGIN,
  isInsideHouse,
  shouldCullByDistance,
  walkableFloorY,
  groundHeightAt,
} from './worldLogic.js';

const texLoader = new THREE.TextureLoader();
const gltfLoader = new GLTFLoader();

function loadTileTexture(path, repeatX = 2, repeatY = 2, isColor = true) {
  const tex = texLoader.load(path);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createPlaqueTexture(text, bgColor = '#3a2d24', fgColor = '#e8dfd0', borderColor = '#bda057') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 240, 80);
  ctx.fillStyle = fgColor;
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 50);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPortraitDecalTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 192);
  grad.addColorStop(0, '#9cb8c7');
  grad.addColorStop(0.62, '#d8d4be');
  grad.addColorStop(1, '#5d7a56');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 192);
  // Distant hills & warm cottage silhouette
  ctx.fillStyle = '#4e694a';
  ctx.beginPath();
  ctx.moveTo(0, 145);
  ctx.lineTo(75, 95);
  ctx.lineTo(155, 130);
  ctx.lineTo(220, 88);
  ctx.lineTo(256, 125);
  ctx.lineTo(256, 192);
  ctx.lineTo(0, 192);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e0d9c8';
  ctx.fillRect(104, 118, 44, 30);
  ctx.fillStyle = '#a65f4d';
  ctx.beginPath();
  ctx.moveTo(96, 118);
  ctx.lineTo(126, 94);
  ctx.lineTo(156, 118);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function loadPolyHavenProp(url, { parent, x = 0, y = 0, z = 0, rotY = 0, targetHeight = 0.8, castShadow = true }) {
  const anchor = new THREE.Group();
  anchor.position.set(x, y, z);
  anchor.rotation.y = rotY;
  parent.add(anchor);

  gltfLoader.load(
    url,
    (gltf) => {
      const model = gltf.scene;
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const scale = targetHeight / Math.max(0.01, size.y);
      model.scale.setScalar(scale);
      model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      model.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = castShadow;
          child.receiveShadow = true;
          child.frustumCulled = true;
        }
      });
      anchor.add(model);
    },
    undefined,
    () => {}
  );
  return anchor;
}

// Simple deterministic pseudo-random generator for reproducible garden layouts.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lowPolyMat(color, roughness = 0.85, metalness = 0.0, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
    ...extra,
  });
}

function addBox(parent, x, y, z, w, h, d, mat, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = opts.cast !== false;
  mesh.receiveShadow = opts.receive !== false;
  if (opts.rx) mesh.rotation.x = opts.rx;
  if (opts.ry) mesh.rotation.y = opts.ry;
  if (opts.rz) mesh.rotation.z = opts.rz;
  parent.add(mesh);
  return mesh;
}

function addCyl(parent, x, y, z, rt, rb, h, segs, mat, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = opts.cast !== false;
  mesh.receiveShadow = opts.receive !== false;
  if (opts.rx) mesh.rotation.x = opts.rx;
  if (opts.ry) mesh.rotation.y = opts.ry;
  if (opts.rz) mesh.rotation.z = opts.rz;
  parent.add(mesh);
  return mesh;
}

function addIco(parent, x, y, z, r, detail, mat, sx = 1, sy = 1, sz = 1) {
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail), mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function makePineTree(trunkMat, needleMatA, needleMatB, scale = 1) {
  const g = new THREE.Group();
  addCyl(g, 0, 0.55 * scale, 0, 0.14 * scale, 0.24 * scale, 1.1 * scale, 6, trunkMat);
  const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.15 * scale, 1.9 * scale, 7), needleMatA);
  c1.position.y = 1.65 * scale;
  c1.castShadow = true;
  c1.receiveShadow = true;
  g.add(c1);
  const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.9 * scale, 1.6 * scale, 7), needleMatB);
  c2.position.y = 2.65 * scale;
  c2.castShadow = true;
  c2.receiveShadow = true;
  g.add(c2);
  const c3 = new THREE.Mesh(new THREE.ConeGeometry(0.6 * scale, 1.3 * scale, 6), needleMatA);
  c3.position.y = 3.5 * scale;
  c3.castShadow = true;
  g.add(c3);
  return g;
}

function makeLeafTree(trunkMat, crownMatA, crownMatB, appleMat = null, scale = 1) {
  const g = new THREE.Group();
  addCyl(g, 0, 0.85 * scale, 0, 0.18 * scale, 0.3 * scale, 1.7 * scale, 6, trunkMat);
  addIco(g, 0, 2.35 * scale, 0, 1.18 * scale, 0, crownMatA, 1.12, 0.96, 1.08);
  addIco(g, 0.72 * scale, 2.05 * scale, 0.38 * scale, 0.72 * scale, 0, crownMatB, 1.0, 0.92, 1.0);
  addIco(g, -0.68 * scale, 2.2 * scale, -0.35 * scale, 0.78 * scale, 0, crownMatB, 1.05, 0.9, 1.0);
  addIco(g, 0.1 * scale, 3.05 * scale, -0.15 * scale, 0.68 * scale, 0, crownMatA, 1.0, 0.85, 1.0);
  if (appleMat) {
    const spots = [
      [0.65, 2.3, 0.82],
      [-0.55, 2.0, 0.78],
      [0.2, 2.6, 0.95],
      [-0.78, 2.45, 0.25],
      [0.88, 2.05, -0.25],
    ];
    for (const [ax, ay, az] of spots) {
      addIco(g, ax * scale, ay * scale, az * scale, 0.11 * scale, 0, appleMat);
    }
  }
  return g;
}

function makeWindowUnit(parent, x, y, z, w, h, rotY, trimMat, shutterMat, glassMat, flowerBoxMats) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  // Glass pane
  addBox(g, 0, 0, 0, w, h, 0.06, glassMat, { cast: false, receive: false });
  // Frame bars
  addBox(g, -w / 2 - 0.05, 0, 0.04, 0.1, h + 0.16, 0.16, trimMat);
  addBox(g, w / 2 + 0.05, 0, 0.04, 0.1, h + 0.16, 0.16, trimMat);
  addBox(g, 0, h / 2 + 0.05, 0.04, w + 0.22, 0.1, 0.16, trimMat);
  addBox(g, 0, -h / 2 - 0.06, 0.08, w + 0.28, 0.12, 0.28, trimMat);
  // Cross mullions
  addBox(g, 0, 0, 0.05, 0.05, h, 0.06, trimMat, { cast: false });
  addBox(g, 0, 0, 0.05, w, 0.05, 0.06, trimMat, { cast: false });
  // Exterior shutters
  const sw = Math.min(0.42, w * 0.24);
  addBox(g, -w / 2 - sw / 2 - 0.11, 0, 0.16, sw, h + 0.06, 0.06, shutterMat);
  addBox(g, w / 2 + sw / 2 + 0.11, 0, 0.16, sw, h + 0.06, 0.06, shutterMat);
  // Cute flower box on exterior sill
  if (flowerBoxMats) {
    addBox(g, 0, -h / 2 - 0.19, 0.28, w * 0.82, 0.22, 0.26, flowerBoxMats.box);
    const count = 4;
    for (let i = 0; i < count; i++) {
      const fx = -w * 0.28 + (i / (count - 1)) * w * 0.56;
      addIco(g, fx, -h / 2 - 0.02, 0.28, 0.11, 0, flowerBoxMats.leaf, 1.2, 0.85, 1.0);
      addIco(
        g,
        fx + (i % 2 === 0 ? 0.04 : -0.04),
        -h / 2 + 0.08,
        0.3,
        0.065,
        0,
        flowerBoxMats.blossoms[i % flowerBoxMats.blossoms.length]
      );
    }
  }
  parent.add(g);
}

function makeLowPolyParent({
  skinMat,
  blushMat,
  hairMat,
  eyeMat,
  scleraMat,
  irisMat,
  topMat,
  accentMat,
  innerMat,
  pantsMat,
  shoeMat,
  bagMat,
  trimMat,
  brassMat,
  heightScale = 1,
  style = 'mother', // 'mother' | 'father'
  bagSide = 1,
}) {
  const root = new THREE.Group();
  const s = heightScale;

  // Subtle grounded contact shadow disc beneath feet (helps visually anchor them indoors & in hotel)
  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.32, 16),
    new THREE.MeshBasicMaterial({ color: 0x161a18, transparent: true, opacity: 0.26, depthWrite: false })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.012;
  root.add(contactShadow);

  // --- Sculpted articulated legs with knee bend for natural seated & walking poses ---
  const buildLeg = (xSign) => {
    const leg = new THREE.Group();
    leg.position.set(xSign * 0.102, 0.78 * s, 0);
    // Thigh segment
    addCyl(leg, 0, -0.15 * s, 0, 0.074, 0.06, 0.32 * s, 10, pantsMat);
    const knee = new THREE.Group();
    knee.position.set(0, -0.3 * s, 0);
    addIco(knee, 0, 0, 0, 0.058, 1, pantsMat, 0.96, 0.95, 0.98);
    // Calf segment
    addCyl(knee, 0, -0.21 * s, 0, 0.06, 0.048, 0.43 * s, 10, pantsMat);
    // Tailored hem cuff
    addCyl(knee, 0, -0.4 * s, 0, 0.054, 0.055, 0.05 * s, 10, innerMat, { cast: false });
    // Sculpted shoe/boot with rounded toe box + heel + stitched sole
    const footY = -0.44 * s;
    addCyl(knee, 0, footY, 0.012, 0.056, 0.06, 0.088, 9, shoeMat);
    addIco(knee, 0, footY - 0.006, 0.082, 0.054, 1, shoeMat, 0.92, 0.62, 1.38);
    addBox(knee, 0, -0.47 * s, 0.045, 0.108, 0.024, 0.21, trimMat, { cast: false });
    leg.add(knee);
    return { leg, knee };
  };
  const leftLegBuilt = buildLeg(-1);
  const rightLegBuilt = buildLeg(1);
  const leftLeg = leftLegBuilt.leg;
  const rightLeg = rightLegBuilt.leg;
  const leftKnee = leftLegBuilt.knee;
  const rightKnee = rightLegBuilt.knee;
  root.add(leftLeg, rightLeg);

  let skirt = null;
  // --- Sculpted torso / tailored outerwear ---
  if (style === 'mother') {
    // Soft flared midi skirt with subtle waist pleats
    skirt = addCyl(root, 0, 0.72 * s, 0, 0.158, 0.246, 0.43 * s, 12, pantsMat);
    skirt.scale.set(1.12, 1, 0.86);
    // Contoured cardigan torso + belt sash
    const torso = addCyl(root, 0, 1.075 * s, 0, 0.178, 0.146, 0.46 * s, 12, topMat);
    torso.scale.set(1.12, 1, 0.78);
    const waistSash = addCyl(root, 0, 0.875 * s, 0, 0.154, 0.16, 0.055 * s, 12, accentMat);
    waistSash.scale.set(1.12, 1, 0.82);
    // Soft shoulder yoke
    addIco(root, 0, 1.28 * s, 0, 0.162, 1, topMat, 1.26, 0.4, 0.78);
    // Front V-blouse & delicate gold necklace pendant
    addCyl(root, 0, 1.16 * s, 0.088, 0.056, 0.02, 0.23 * s, 8, innerMat, { cast: false });
    addBox(root, 0, 1.0 * s, 0.132, 0.022, 0.18 * s, 0.016, topMat, { cast: false });
    for (const by of [0.97, 1.055, 1.14]) {
      addIco(root, 0.032, by * s, 0.139, 0.013, 0, brassMat);
    }
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.102, 0.036, 8, 12), accentMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.set(0, 1.325 * s, 0.008);
    scarf.scale.set(1.06, 0.92, 0.88);
    root.add(scarf);
    const scarfTail = addCyl(root, 0.042, 1.245 * s, 0.118, 0.022, 0.026, 0.11 * s, 8, accentMat, {
      rz: 0.08,
      rx: -0.06,
      cast: false,
    });
    scarfTail.scale.set(1.12, 1, 0.55);
  } else {
    // Waist belt with brass buckle
    const belt = addCyl(root, 0, 0.82 * s, 0, 0.172, 0.175, 0.06 * s, 12, trimMat);
    belt.scale.set(1.12, 1, 0.82);
    addBox(root, 0, 0.82 * s, 0.146, 0.056, 0.048, 0.018, brassMat, { cast: false });
    // Tapered tailored overshirt / coat
    const torso = addCyl(root, 0, 1.075 * s, 0, 0.205, 0.17, 0.47 * s, 12, topMat);
    torso.scale.set(1.14, 1, 0.82);
    addIco(root, 0, 1.29 * s, 0, 0.184, 1, topMat, 1.26, 0.42, 0.82);
    // Crisp collar V + structured lapels
    addCyl(root, 0, 1.245 * s, 0.104, 0.068, 0.018, 0.15 * s, 8, innerMat, { cast: false });
    addBox(root, -0.056, 1.26 * s, 0.134, 0.048, 0.13 * s, 0.024, accentMat, { rz: 0.36, cast: false });
    addBox(root, 0.056, 1.26 * s, 0.134, 0.048, 0.13 * s, 0.024, accentMat, { rz: -0.36, cast: false });
    addBox(root, 0, 1.01 * s, 0.15, 0.016, 0.3 * s, 0.012, accentMat, { cast: false });
    addBox(root, -0.108, 1.135 * s, 0.15, 0.074, 0.065, 0.018, accentMat, { cast: false });
    addBox(root, -0.108, 1.168 * s, 0.154, 0.078, 0.02, 0.02, topMat, { cast: false });
    for (const by of [0.95, 1.045, 1.135]) {
      addIco(root, 0.022, by * s, 0.154, 0.012, 0, trimMat);
    }
  }

  // --- Articulated arms with forearm + thumb/hand silhouette + wristwatch on Father ---
  const buildArm = (xSign) => {
    const arm = new THREE.Group();
    const shX = xSign * (style === 'mother' ? 0.198 : 0.23);
    arm.position.set(shX, 1.265 * s, 0);
    addIco(arm, 0, 0, 0, 0.062, 1, topMat, 1.0, 0.96, 0.94);
    addCyl(arm, 0, -0.115 * s, 0, 0.056, 0.048, 0.23 * s, 9, topMat);
    // Slight natural elbow curve
    addIco(arm, 0, -0.22 * s, -0.005, 0.046, 1, topMat, 0.95, 0.95, 0.95);
    addCyl(arm, 0, -0.325 * s, 0.012, 0.047, 0.041, 0.21 * s, 9, topMat, { rx: -0.08 });
    // Cuff
    addCyl(arm, 0, -0.43 * s, 0.022, 0.046, 0.044, 0.038, 9, innerMat, { cast: false });
    if (style === 'father' && xSign < 0) {
      addCyl(arm, 0, -0.41 * s, 0.02, 0.048, 0.048, 0.024, 10, trimMat, { cast: false });
      addBox(arm, -0.036, -0.41 * s, 0.028, 0.018, 0.024, 0.024, brassMat, { cast: false });
    }
    // Hand + articulated thumb nub
    addIco(arm, 0, -0.478 * s, 0.028, 0.04, 1, skinMat, 0.85, 1.08, 0.78);
    addIco(arm, -xSign * 0.028, -0.465 * s, 0.05, 0.018, 0, skinMat, 0.85, 1.15, 0.95);
    arm.rotation.z = xSign * 0.095;
    return arm;
  };
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  root.add(leftArm, rightArm);

  // --- Detailed travel bags ---
  const bagArm = bagSide < 0 ? leftArm : rightArm;
  const bag = new THREE.Group();
  bag.position.set(bagSide * 0.06, -0.66 * s, 0.03);
  if (style === 'mother') {
    const body = addIco(bag, 0, -0.02, 0, 0.18, 1, bagMat, 0.65, 0.85, 1.3);
    body.castShadow = true;
    addBox(bag, 0, -0.02, -0.09, 0.24, 0.28, 0.035, trimMat, { cast: false });
    addBox(bag, 0, -0.02, 0.09, 0.24, 0.28, 0.035, trimMat, { cast: false });
    addBox(bag, -0.125, -0.02, -0.09, 0.02, 0.04, 0.045, brassMat, { cast: false });
    addBox(bag, -0.125, -0.02, 0.09, 0.02, 0.04, 0.045, brassMat, { cast: false });
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.018, 5, 8, Math.PI), trimMat);
    handle.rotation.y = Math.PI / 2;
    handle.position.set(0, 0.11, 0);
    bag.add(handle);
  } else {
    addBox(bag, 0, -0.02, 0, 0.18, 0.34, 0.44, bagMat);
    addBox(bag, 0, -0.02, -0.12, 0.195, 0.35, 0.04, trimMat, { cast: false });
    addBox(bag, 0, -0.02, 0.12, 0.195, 0.35, 0.04, trimMat, { cast: false });
    addBox(bag, 0, 0.155, -0.08, 0.05, 0.025, 0.04, brassMat, { cast: false });
    addBox(bag, 0, 0.155, 0.08, 0.05, 0.025, 0.04, brassMat, { cast: false });
    addBox(bag, 0, 0.195, 0, 0.038, 0.07, 0.14, trimMat);
    addBox(bag, 0, 0.225, 0, 0.042, 0.03, 0.18, trimMat);
    addBox(bag, 0.08, 0.1, 0.23, 0.02, 0.07, 0.04, accentMat, { cast: false });
  }
  bagArm.add(bag);

  // --- Sculpted neck + contoured face with sclera/iris/catchlight eyes ---
  addCyl(root, 0, 1.36 * s, 0, 0.046, 0.058, 0.12 * s, 9, skinMat);

  const head = new THREE.Group();
  head.position.set(0, 1.54 * s, 0.01);
  // Cranium + tapered jawline contour
  addIco(head, 0, 0.012, -0.005, 0.148, 2, skinMat, 0.92, 1.02, 0.95);
  addIco(head, 0, -0.058, 0.016, 0.112, 1, skinMat, 0.84, 0.82, 0.88);
  // Natural ears
  addIco(head, -0.138, -0.006, 0.0, 0.032, 1, skinMat, 0.52, 0.95, 0.72);
  addIco(head, 0.138, -0.006, 0.0, 0.032, 1, skinMat, 0.52, 0.95, 0.72);
  if (style === 'mother') {
    // Tiny pearl stud earrings
    addIco(head, -0.144, -0.032, 0.005, 0.012, 0, innerMat, 1, 1, 1);
    addIco(head, 0.144, -0.032, 0.005, 0.012, 0, innerMat, 1, 1, 1);
  }
  // Sculpted nose bridge
  addIco(head, 0, -0.014, 0.136, 0.022, 1, skinMat, 0.74, 1.15, 1.15);

  // Expressive eyes: sclera disc + colored iris + pupil + glint + sculpted brow
  for (const ex of [-0.048, 0.048]) {
    addCyl(head, ex, 0.018, 0.129, 0.022, 0.022, 0.01, 10, scleraMat, { rx: Math.PI / 2, cast: false });
    addCyl(head, ex, 0.018, 0.134, 0.013, 0.013, 0.009, 10, irisMat, { rx: Math.PI / 2, cast: false });
    addCyl(head, ex, 0.018, 0.137, 0.007, 0.007, 0.008, 8, eyeMat, { rx: Math.PI / 2, cast: false });
    addIco(head, ex + 0.005, 0.023, 0.141, 0.0038, 0, scleraMat);
    // Natural arched brow
    addBox(head, ex, 0.052, 0.128, 0.042, 0.0085, 0.012, hairMat, {
      rz: ex < 0 ? 0.09 : -0.09,
      cast: false,
    });
    if (style === 'mother') {
      // Subtle upper lash line & cheek warmth
      addBox(head, ex, 0.034, 0.133, 0.038, 0.005, 0.008, eyeMat, { cast: false });
      addCyl(head, ex * 1.48, -0.022, 0.12, 0.019, 0.019, 0.006, 8, blushMat, {
        rx: Math.PI / 2,
        cast: false,
      });
    }
  }

  // Soft natural mouth arc
  const mouthMat = lowPolyMat(0x7c4a3e, 0.72);
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0028, 6, 10, Math.PI), mouthMat);
  smile.rotation.z = Math.PI;
  smile.position.set(0, -0.056, 0.121);
  head.add(smile);

  if (style === 'mother') {
    // Rich sculpted chestnut hair crown + side part + soft framing strands + low bun
    addIco(head, 0, 0.056, -0.022, 0.156, 2, hairMat, 0.99, 0.86, 1.02);
    addIco(head, -0.058, 0.098, 0.082, 0.068, 1, hairMat, 1.12, 0.46, 0.78);
    addIco(head, 0.07, 0.094, 0.078, 0.064, 1, hairMat, 1.08, 0.44, 0.76);
    addIco(head, -0.122, -0.008, -0.018, 0.056, 1, hairMat, 0.62, 1.38, 0.92);
    addIco(head, 0.122, -0.008, -0.018, 0.056, 1, hairMat, 0.62, 1.38, 0.92);
    const scrunchie = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.016, 6, 10), accentMat);
    scrunchie.rotation.x = Math.PI / 2;
    scrunchie.position.set(0, -0.022, -0.172);
    head.add(scrunchie);
    addIco(head, 0, -0.012, -0.208, 0.076, 1, hairMat, 1.0, 0.9, 0.92);
  } else {
    // Sculpted dark espresso hair + textured top wave + sideburns + thin eyeglasses
    addIco(head, 0, 0.068, -0.02, 0.154, 2, hairMat, 0.98, 0.76, 1.0);
    addIco(head, 0.032, 0.132, 0.072, 0.068, 1, hairMat, 1.24, 0.48, 0.86);
    addIco(head, -0.066, 0.118, 0.068, 0.052, 1, hairMat, 1.0, 0.44, 0.78);
    // Neat sideburns
    addBox(head, -0.13, 0.018, 0.038, 0.014, 0.058, 0.036, hairMat, { cast: false });
    addBox(head, 0.13, 0.018, 0.038, 0.014, 0.058, 0.036, hairMat, { cast: false });
    // Slim dark metal glasses
    for (const gx of [-0.048, 0.048]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.0044, 6, 14), trimMat);
      rim.position.set(gx, 0.018, 0.139);
      head.add(rim);
    }
    addBox(head, 0, 0.02, 0.139, 0.034, 0.005, 0.005, trimMat, { cast: false });
    addBox(head, -0.095, 0.019, 0.078, 0.005, 0.005, 0.128, trimMat, { ry: 0.24, cast: false });
    addBox(head, 0.095, 0.019, 0.078, 0.005, 0.005, 0.128, trimMat, { ry: -0.24, cast: false });
    // Neat trimmed mustache
    addBox(head, -0.018, -0.039, 0.132, 0.038, 0.011, 0.012, hairMat, { rz: 0.12, cast: false });
    addBox(head, 0.018, -0.039, 0.132, 0.038, 0.011, 0.012, hairMat, { rz: -0.12, cast: false });
  }

  root.add(head);

  return {
    root,
    head,
    leftLeg,
    rightLeg,
    leftKnee,
    rightKnee,
    leftArm,
    rightArm,
    skirt,
    bag,
    bagSide,
    heightScale: s,
  };
}

/**
 * Builds the entire faceted low-poly Hooragaem cottage & sunny garden world.
 * Returns handles for doors, stars, animated props, burst particles, and raycast interactables.
 */
export function buildLowPolyWorld(scene) {
  const rand = mulberry32(42026);
  const world = new THREE.Group();
  scene.add(world);

  // Load CC0 Poly Haven 1k textures locally for crisp tactile surfaces
  const woodFloorDiff = loadTileTexture('/polyhaven/tex/wood_floor_diff.jpg', 3.2, 3.2, true);
  const woodFloorRough = loadTileTexture('/polyhaven/tex/wood_floor_rough.jpg', 3.2, 3.2, false);
  const wallPlasterDiff = loadTileTexture('/polyhaven/tex/wall_plaster_diff.jpg', 2.5, 1.5, true);
  const wallPlasterRough = loadTileTexture('/polyhaven/tex/wall_plaster_rough.jpg', 2.5, 1.5, false);
  const chimneyBrickDiff = loadTileTexture('/polyhaven/tex/chimney_brick_diff.jpg', 1.5, 2.5, true);
  const basementWallDiff = loadTileTexture('/polyhaven/tex/basement_wall_diff.jpg', 3.2, 1.6, true);
  const basementFloorDiff = loadTileTexture('/polyhaven/tex/basement_floor_diff.jpg', 3.5, 4.5, true);

  // Shared calibrated low-poly palette + Poly Haven surface maps
  const M = {
    stucco: lowPolyMat(0xf4efe3, 0.94, 0, { map: wallPlasterDiff, roughnessMap: wallPlasterRough }),
    stuccoShade: lowPolyMat(0xe8e0cf, 0.94, 0, { map: wallPlasterDiff, roughnessMap: wallPlasterRough }),
    trim: lowPolyMat(0xf0ebe0, 0.78),
    roof: lowPolyMat(0xa65f4d, 0.86),
    roofDark: lowPolyMat(0x884c3d, 0.88),
    chimney: lowPolyMat(0xddb8ab, 0.94, 0, { map: chimneyBrickDiff }),
    foundation: lowPolyMat(0x73746d, 0.96),
    woodFloor: lowPolyMat(0xe5d3be, 0.82, 0, { map: woodFloorDiff, roughnessMap: woodFloorRough }),
    woodFloorAlt: lowPolyMat(0xd9c3aa, 0.84, 0, { map: woodFloorDiff, roughnessMap: woodFloorRough }),
    porchWood: lowPolyMat(0x8f6b47, 0.85),
    darkWood: lowPolyMat(0x523c29, 0.78),
    basementWall: lowPolyMat(0xe8e4dc, 0.9, 0, { map: basementWallDiff }),
    basementFloor: lowPolyMat(0xdedbd2, 0.88, 0, { map: basementFloorDiff }),
    tileCream: lowPolyMat(0xddd7c9, 0.6),
    tileSage: lowPolyMat(0x97a892, 0.6),
    tileBathA: lowPolyMat(0xb2cdd0, 0.48),
    tileBathB: lowPolyMat(0xdce4e3, 0.48),
    shutter: lowPolyMat(0x4c6b80, 0.74),
    doorBlue: lowPolyMat(0x425f73, 0.62),
    doorBluePanel: lowPolyMat(0x354d5e, 0.66),
    doorWood: lowPolyMat(0xa17652, 0.72),
    doorWoodPanel: lowPolyMat(0x896243, 0.75),
    doorBasement: lowPolyMat(0x4d3828, 0.8),
    doorBasementPanel: lowPolyMat(0x38281c, 0.84),
    brass: lowPolyMat(0xbda057, 0.34, 0.7),
    steel: lowPolyMat(0x8f999b, 0.36, 0.72),
    ceramic: lowPolyMat(0xe8e4da, 0.4),
    glass: new THREE.MeshStandardMaterial({
      color: 0x9abccb,
      roughness: 0.16,
      metalness: 0.08,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    sage: lowPolyMat(0x66826e, 0.9),
    sageDark: lowPolyMat(0x526b59, 0.92),
    coral: lowPolyMat(0xb86c5a, 0.86),
    sunYellow: lowPolyMat(0xd4ad53, 0.8),
    skyBlue: lowPolyMat(0x5b89a3, 0.85),
    teal: lowPolyMat(0x467373, 0.88),
    mintFridge: lowPolyMat(0x85a89b, 0.4, 0.1),
    creamFabric: lowPolyMat(0xded5c4, 0.94),
    black: lowPolyMat(0x282d31, 0.48, 0.14),
    trunk: lowPolyMat(0x614732, 0.95),
    pineA: lowPolyMat(0x3e6346, 0.9),
    pineB: lowPolyMat(0x4b7352, 0.88),
    leafA: lowPolyMat(0x5a7f4e, 0.88),
    leafB: lowPolyMat(0x698f5a, 0.86),
    apple: lowPolyMat(0xb0584c, 0.54),
    stone: lowPolyMat(0x828781, 0.94),
    stoneLight: lowPolyMat(0xb0ac9c, 0.94),
    water: new THREE.MeshStandardMaterial({
      color: 0x629ca8,
      roughness: 0.22,
      metalness: 0.05,
      transparent: true,
      opacity: 0.82,
      flatShading: true,
    }),
    lily: lowPolyMat(0x568252, 0.78),
    lotus: lowPolyMat(0xcf94a3, 0.76),
    carrot: lowPolyMat(0xc47e42, 0.8),
    pumpkin: lowPolyMat(0xc47a43, 0.72),
    cabbage: lowPolyMat(0x678f5a, 0.82),
    soil: lowPolyMat(0x5f4a39, 0.96),
    cloud: lowPolyMat(0xebf0f2, 0.98),
    fence: lowPolyMat(0xe8e4da, 0.86),
    flameOuter: new THREE.MeshBasicMaterial({ color: 0xd97d42 }),
    flameInner: new THREE.MeshBasicMaterial({ color: 0xebc66c }),
    lanternGlow: new THREE.MeshBasicMaterial({ color: 0xf0e0a8 }),
    smoke: new THREE.MeshBasicMaterial({
      color: 0xe3e9ec,
      transparent: true,
      opacity: 0.65,
    }),
    rugBase: lowPolyMat(0xd6ccb8, 0.95),
    rugInner: lowPolyMat(0x7e968a, 0.95),
    umbrellaRed: lowPolyMat(0xb56b5e, 0.88),
    umbrellaCream: lowPolyMat(0xe8e1d2, 0.9),
    duckYellow: lowPolyMat(0xd9b85b, 0.52),
    duckOrange: lowPolyMat(0xc47843, 0.6),
    roofSlate: lowPolyMat(0x4c5d6b, 0.82),
  };

  const flowerColors = [0xd9be6f, 0xc98b88, 0xe8e4dc, 0x8f89b5, 0xcf9a6e];
  const flowerBoxMats = {
    box: M.darkWood,
    leaf: M.leafA,
    blossoms: [lowPolyMat(0xc98b88, 0.8), lowPolyMat(0xd9be6f, 0.8), lowPolyMat(0xe8e4dc, 0.82)],
  };

  // =========================================================================
  // 1. TERRAIN & SURROUNDING ROLLING LOW-POLY HILLS
  // =========================================================================
  const terrainGeo = new THREE.PlaneGeometry(160, 160, 40, 40);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    let x = posAttr.getX(i);
    let z = posAttr.getZ(i);
    // Align inner ring of terrain vertices flush inside the house perimeter [-6.9..6.9, -4.9..4.9]
    if (Math.abs(x + 4) < 0.01) { x = -6.9; posAttr.setX(i, x); }
    else if (Math.abs(x - 4) < 0.01) { x = 6.9; posAttr.setX(i, x); }
    if (Math.abs(z + 4) < 0.01) { z = -4.9; posAttr.setZ(i, z); }
    else if (Math.abs(z - 4) < 0.01) { z = 4.9; posAttr.setZ(i, z); }
    let y = groundHeightAt(x, z);
    // Subtle recessed pond bed
    const pnx = (x - POND.cx) / POND.rx;
    const pnz = (z - POND.cz) / POND.rz;
    const pd = Math.hypot(pnx, pnz);
    if (pd < 1.05) {
      y -= (1 - pd / 1.05) * 0.85;
    }
    posAttr.setY(i, y);
  }
  const rawFaceted = terrainGeo.toNonIndexed();
  terrainGeo.dispose();

  // Remove grass triangles inside the house/basement footprint so stairwell & basement remain clear
  const rawPos = rawFaceted.attributes.position;
  const keptCoords = [];
  for (let i = 0; i < rawPos.count; i += 3) {
    const cx = (rawPos.getX(i) + rawPos.getX(i + 1) + rawPos.getX(i + 2)) / 3;
    const cz = (rawPos.getZ(i) + rawPos.getZ(i + 1) + rawPos.getZ(i + 2)) / 3;
    if (Math.abs(cx) < 6.88 && Math.abs(cz) < 4.88) continue;
    for (let k = 0; k < 3; k++) {
      keptCoords.push(rawPos.getX(i + k), rawPos.getY(i + k), rawPos.getZ(i + k));
    }
  }
  rawFaceted.dispose();
  const facetedTerrain = new THREE.BufferGeometry();
  facetedTerrain.setAttribute('position', new THREE.Float32BufferAttribute(keptCoords, 3));
  facetedTerrain.computeVertexNormals();

  // Per-triangle vertex coloring for crisp low-poly meadow & hills
  const tPos = facetedTerrain.attributes.position;
  const tCol = new Float32Array(tPos.count * 3);
  const _c = new THREE.Color();
  for (let i = 0; i < tPos.count; i += 3) {
    const cx = (tPos.getX(i) + tPos.getX(i + 1) + tPos.getX(i + 2)) / 3;
    const cy = (tPos.getY(i) + tPos.getY(i + 1) + tPos.getY(i + 2)) / 3;
    const cz = (tPos.getZ(i) + tPos.getZ(i + 1) + tPos.getZ(i + 2)) / 3;
    const pnx = (cx - POND.cx) / (POND.rx + 0.5);
    const pnz = (cz - POND.cz) / (POND.rz + 0.5);
    if (cy < -0.1 && Math.hypot(pnx, pnz) < 1.1) {
      _c.setHex(0xab9a73); // muted sandy pond bed
    } else if (cy > 5.5) {
      _c.setHex(rand() > 0.5 ? 0x57704c : 0x617a55);
    } else if (cy > 2.2) {
      _c.setHex(rand() > 0.5 ? 0x638254 : 0x6c8c5d);
    } else {
      const palette = [0x6e915b, 0x678a55, 0x769963, 0x6a8d58];
      _c.setHex(palette[Math.floor(rand() * palette.length)]);
    }
    for (let k = 0; k < 3; k++) {
      tCol[(i + k) * 3] = _c.r;
      tCol[(i + k) * 3 + 1] = _c.g;
      tCol[(i + k) * 3 + 2] = _c.b;
    }
  }
  facetedTerrain.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
  const terrainMesh = new THREE.Mesh(
    facetedTerrain,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0,
      flatShading: true,
    })
  );
  terrainMesh.receiveShadow = true;
  world.add(terrainMesh);

  // =========================================================================
  // 2. STEPPING-STONE GARDEN PATHS (Leading eyes from Spawn -> Porch -> Garden)
  // =========================================================================
  const stonePoints = [];
  // Spawn straight to front porch steps
  for (let z = 19.2; z >= 9.0; z -= 1.2) {
    stonePoints.push([Math.sin(z * 0.45) * 0.35, z, 0.72 + (rand() - 0.5) * 0.25]);
  }
  // West curve to pond bridge
  const westCurve = [
    [-2.4, 10.6], [-4.2, 9.6], [-5.8, 8.2], [-7.2, 6.4], [-8.0, 4.6], [-8.6, 3.2],
  ];
  for (const [x, z] of westCurve) stonePoints.push([x, z, 0.56]);
  // East curve to veggie beds & patio
  const eastCurve = [
    [2.5, 10.2], [4.6, 9.4], [6.8, 8.2], [8.8, 6.6], [10.3, 4.8], [11.2, 3.0],
    [11.4, 0.8], [11.4, -1.6], [11.6, -4.0], [11.8, -5.8],
  ];
  for (const [x, z] of eastCurve) stonePoints.push([x, z, 0.54]);
  // Back deck to campfire & windmill
  for (const [x, z] of [
    [-1.4, -9.2], [-2.8, -10.5], [-4.5, -11.6], [-5.9, -12.4],
    [1.6, -9.2], [3.6, -10.2], [5.8, -11.2], [8.0, -12.0], [9.6, -12.4],
  ]) {
    stonePoints.push([x, z, 0.52]);
  }
  for (const [sx, sz, sr] of stonePoints) {
    const sy = Math.max(0.02, groundHeightAt(sx, sz) + 0.025);
    const stone = addCyl(world, sx, sy, sz, sr, sr * 1.08, 0.07, 6, rand() > 0.4 ? M.stoneLight : M.stone, {
      cast: false,
      ry: rand() * Math.PI,
    });
    stone.scale.set(1 + (rand() - 0.5) * 0.25, 1, 0.85 + rand() * 0.35);
  }

  // =========================================================================
  // 3. COTTAGE ARCHITECTURE (Exact match to worldLogic.js colliders!)
  // =========================================================================
  const houseGroup = new THREE.Group();
  world.add(houseGroup);

  const fy = HOUSE.floorY; // 0.22
  const wh = HOUSE.wallHeight; // 3.3
  const wt = HOUSE.wallThick; // 0.3

  // Solid stone foundation plinth split cleanly around the basement stairwell opening [x:1.5..4.4, z:-1.52..0.0]
  const floorKeep = new Set();
  const markFloor = (m) => { floorKeep.add(m); return m; };
  markFloor(addBox(houseGroup, -2.825, fy / 2, 0, 8.65, fy, 10.3, M.foundation, { cast: false })); // West half + Hallway [-7.15..1.5]
  markFloor(addBox(houseGroup, 4.325, fy / 2, -3.335, 5.65, fy, 3.63, M.foundation, { cast: false })); // NE under Bath [1.5..7.15, -5.15..-1.52]
  markFloor(addBox(houseGroup, 4.325, fy / 2, 2.575, 5.65, fy, 5.15, M.foundation, { cast: false })); // SE under Kitchen [1.5..7.15, 0.0..5.15]
  markFloor(addBox(houseGroup, 5.775, fy / 2, -0.76, 2.75, fy, 1.52, M.foundation, { cast: false })); // Far-East Bath [4.4..7.15, -1.52..0.0]

  // Distinct room floors (offset slightly above foundation to avoid Z-fighting)
  const floorTopY = fy + 0.005;
  // Central hallway wood floor
  markFloor(addBox(houseGroup, 0, floorTopY - 0.02, 0, 3.02, 0.04, 9.8, M.woodFloor, { cast: false }));
  // Living room wood floor
  markFloor(addBox(houseGroup, -4.25, floorTopY - 0.02, 2.5, 5.5, 0.04, 4.9, M.woodFloorAlt, { cast: false }));
  // Bedroom wood floor
  markFloor(addBox(houseGroup, -4.25, floorTopY - 0.02, -2.5, 5.5, 0.04, 4.9, M.woodFloor, { cast: false }));
  // Kitchen checkered tile floor
  for (let x = 1.85; x < 6.75; x += 0.85) {
    for (let z = 0.4; z < 4.75; z += 0.85) {
      const even = (Math.round(x / 0.85) + Math.round(z / 0.85)) % 2 === 0;
      markFloor(addBox(houseGroup, x, floorTopY - 0.02, z, 0.84, 0.04, 0.84, even ? M.tileCream : M.tileSage, { cast: false }));
    }
  }
  // Bathroom cool tile floor (skipping enclosed basement stairwell corner x < 4.4 && z > -1.52)
  for (let x = 1.85; x < 6.75; x += 0.85) {
    for (let z = -4.55; z < -0.25; z += 0.85) {
      if (x < 4.42 && z > -1.55) continue;
      const even = (Math.round(x / 0.85) + Math.round(z / 0.85)) % 2 === 0;
      markFloor(addBox(houseGroup, x, floorTopY - 0.02, z, 0.84, 0.04, 0.84, even ? M.tileBathA : M.tileBathB, { cast: false }));
    }
  }

  // Helper: build a wall segment with exact center & cutout support
  const wallBox = (x, yCenter, z, w, h, d, mat = M.stucco) =>
    addBox(houseGroup, x, yCenter, z, w, h, d, mat);

  // Exterior South Wall (z = +5): door [-0.85, 0.85] h=2.4; windows [-5.4..-3.0] & [3.0..5.4] y=[1.15..2.55]
  // Solid segments below/above door
  wallBox(0, fy + 2.4 + (wh - 2.4) / 2, 5, 1.7, wh - 2.4, wt);
  // Left wall section [-7..-0.85]
  wallBox(-6.2, fy + wh / 2, 5, 1.6, wh, wt); // [-7..-5.4]
  wallBox(-1.925, fy + wh / 2, 5, 2.15, wh, wt); // [-3.0..-0.85]
  wallBox(-4.2, fy + 0.525, 5, 2.4, 1.05, wt); // under window
  wallBox(-4.2, fy + 2.9, 5, 2.4, 0.8, wt); // above window
  // Right wall section [0.85..7]
  wallBox(6.2, fy + wh / 2, 5, 1.6, wh, wt); // [5.4..7]
  wallBox(1.925, fy + wh / 2, 5, 2.15, wh, wt); // [0.85..3.0]
  wallBox(4.2, fy + 0.525, 5, 2.4, 1.05, wt);
  wallBox(4.2, fy + 2.9, 5, 2.4, 0.8, wt);

  // Exterior North Wall (z = -5): door [-0.85..0.85] h=2.4; bedroom win [-5.3..-3.1], bath win [3.4..5.0]
  wallBox(0, fy + 2.4 + (wh - 2.4) / 2, -5, 1.7, wh - 2.4, wt);
  wallBox(-6.15, fy + wh / 2, -5, 1.7, wh, wt);
  wallBox(-1.975, fy + wh / 2, -5, 2.25, wh, wt);
  wallBox(-4.2, fy + 0.525, -5, 2.2, 1.05, wt);
  wallBox(-4.2, fy + 2.9, -5, 2.2, 0.8, wt);
  wallBox(6.0, fy + wh / 2, -5, 2.0, wh, wt);
  wallBox(2.125, fy + wh / 2, -5, 2.55, wh, wt);
  wallBox(4.2, fy + 0.725, -5, 1.6, 1.45, wt);
  wallBox(4.2, fy + 2.9, -5, 1.6, 0.8, wt);

  // Exterior West Wall (x = -7): windows z=[1.4..3.6] & z=[-3.5..-1.5]
  wallBox(-7, fy + wh / 2, 4.35, wt, wh, 1.5);
  wallBox(-7, fy + wh / 2, 0, wt, wh, 2.8);
  wallBox(-7, fy + wh / 2, -4.3, wt, wh, 1.6);
  wallBox(-7, fy + 0.525, 2.5, wt, 1.05, 2.2);
  wallBox(-7, fy + 2.9, 2.5, wt, 0.8, 2.2);
  wallBox(-7, fy + 0.525, -2.5, wt, 1.05, 2.0);
  wallBox(-7, fy + 2.9, -2.5, wt, 0.8, 2.0);

  // Exterior East Wall (x = +7): windows z=[1.4..3.6] & z=[-3.2..-1.8]
  wallBox(7, fy + wh / 2, 4.35, wt, wh, 1.5);
  wallBox(7, fy + wh / 2, -0.2, wt, wh, 3.2);
  wallBox(7, fy + wh / 2, -4.15, wt, wh, 1.9);
  wallBox(7, fy + 0.65, 2.5, wt, 1.3, 2.2);
  wallBox(7, fy + 2.9, 2.5, wt, 0.8, 2.2);
  wallBox(7, fy + 0.725, -2.5, wt, 1.45, 1.4);
  wallBox(7, fy + 2.9, -2.5, wt, 0.8, 1.4);

  // Corner quoins for handcrafted low-poly cottage silhouette
  for (const cx of [-7.05, 7.05]) {
    for (const cz of [-5.05, 5.05]) {
      for (let qy = 0.55; qy < wh + 0.1; qy += 0.62) {
        addBox(houseGroup, cx, qy, cz, 0.38, 0.34, 0.38, M.trim);
      }
    }
  }

  // Real windows with shutters & flower boxes
  makeWindowUnit(houseGroup, -4.2, fy + 1.78, 5.06, 2.4, 1.45, 0, M.trim, M.shutter, M.glass, flowerBoxMats);
  makeWindowUnit(houseGroup, 4.2, fy + 1.78, 5.06, 2.4, 1.45, 0, M.trim, M.shutter, M.glass, flowerBoxMats);
  makeWindowUnit(houseGroup, -4.2, fy + 1.78, -5.06, 2.2, 1.45, Math.PI, M.trim, M.shutter, M.glass, flowerBoxMats);
  makeWindowUnit(houseGroup, 4.2, fy + 1.98, -5.06, 1.6, 1.05, Math.PI, M.trim, M.shutter, M.glass, null);
  makeWindowUnit(houseGroup, -7.06, fy + 1.78, 2.5, 2.2, 1.45, -Math.PI / 2, M.trim, M.shutter, M.glass, flowerBoxMats);
  makeWindowUnit(houseGroup, -7.06, fy + 1.78, -2.5, 2.0, 1.45, -Math.PI / 2, M.trim, M.shutter, M.glass, null);
  makeWindowUnit(houseGroup, 7.06, fy + 1.9, 2.5, 2.2, 1.2, Math.PI / 2, M.trim, M.shutter, M.glass, flowerBoxMats);
  makeWindowUnit(houseGroup, 7.06, fy + 1.98, -2.5, 1.4, 1.05, Math.PI / 2, M.trim, M.shutter, M.glass, null);

  // Interior room walls (matching STATIC_COLLIDERS)
  const iw = 0.24;
  // West hallway wall (x = -1.5): solid [-5..-3.1], door [-3.1..-1.7], solid [-1.7..1.4], open arch [1.4..3.6], solid [3.6..5]
  wallBox(-1.5, fy + wh / 2, -4.05, iw, wh, 1.9, M.stuccoShade);
  wallBox(-1.5, fy + 2.4 + (wh - 2.4) / 2, -2.4, iw, wh - 2.4, 1.4, M.stuccoShade); // door lintel
  wallBox(-1.5, fy + wh / 2, -0.15, iw, wh, 3.1, M.stuccoShade);
  wallBox(-1.5, fy + 2.55 + (wh - 2.55) / 2, 2.5, iw, wh - 2.55, 2.2, M.stuccoShade); // arch lintel
  wallBox(-1.5, fy + wh / 2, 4.3, iw, wh, 1.4, M.stuccoShade);
  // Decorative arch trim
  addBox(houseGroup, -1.5, fy + 2.52, 2.5, 0.3, 0.1, 2.28, M.trim);
  addBox(houseGroup, -1.5, fy + 1.26, 1.4, 0.3, 2.52, 0.1, M.trim);
  addBox(houseGroup, -1.5, fy + 1.26, 3.6, 0.3, 2.52, 0.1, M.trim);

  // East hallway wall (x = +1.5): solid [-5..-3.1], bathroom [-3.1..-1.7], stub [-1.7..-1.5], basement door [-1.5..-0.1], solid [-0.1..1.4], open arch [1.4..3.6], solid [3.6..5]
  wallBox(1.5, fy + wh / 2, -4.05, iw, wh, 1.9, M.stuccoShade);
  wallBox(1.5, fy + 2.4 + (wh - 2.4) / 2, -2.4, iw, wh - 2.4, 1.4, M.stuccoShade);
  wallBox(1.5, fy + wh / 2, -1.6, iw, wh, 0.2, M.stuccoShade);
  wallBox(1.5, fy + 2.4 + (wh - 2.4) / 2, -0.8, iw, wh - 2.4, 1.4, M.stuccoShade); // basement door lintel
  wallBox(1.5, fy + wh / 2, 0.65, iw, wh, 1.5, M.stuccoShade);
  wallBox(1.5, fy + 2.55 + (wh - 2.55) / 2, 2.5, iw, wh - 2.55, 2.2, M.stuccoShade);
  wallBox(1.5, fy + wh / 2, 4.3, iw, wh, 1.4, M.stuccoShade);
  addBox(houseGroup, 1.5, fy + 2.52, 2.5, 0.3, 0.1, 2.28, M.trim);
  addBox(houseGroup, 1.5, fy + 1.26, 1.4, 0.3, 2.52, 0.1, M.trim);
  addBox(houseGroup, 1.5, fy + 1.26, 3.6, 0.3, 2.52, 0.1, M.trim);

  // Enclosed basement stairwell walls in SW Bathroom corner (keeps Bathroom private & stairwell framed cleanly to ceiling)
  const stairwellBackTex = loadTileTexture('/polyhaven/tex/basement_wall_diff.jpg', 1.1, 1.9, true);
  const stairwellBackMat = lowPolyMat(0xd6d2c9, 0.92, 0, { map: stairwellBackTex });
  wallBox(2.96, fy + (wh + 0.08) / 2, -1.59, 2.92, wh + 0.08, 0.16, M.stuccoShade);
  wallBox(4.38, fy + (wh + 0.08) / 2, -0.78, 0.18, wh + 0.08, 1.66, stairwellBackMat);

  // Cross walls dividing front/back rooms (z = 0)
  wallBox(-4.25, fy + wh / 2, 0, 5.5, wh, iw, M.stuccoShade);
  wallBox(4.25, fy + wh / 2, 0, 5.5, wh, iw, M.stuccoShade);

  // Interior baseboards along hallway & living/bedroom walls for architectural polish
  for (const bz of [-4.86, 4.86]) {
    addBox(houseGroup, -4.25, fy + 0.06, bz, 5.4, 0.12, 0.05, M.trim, { cast: false });
    addBox(houseGroup, 4.25, fy + 0.06, bz, 5.4, 0.12, 0.05, M.trim, { cast: false });
  }
  for (const bx of [-1.36, 1.36]) {
    addBox(houseGroup, bx, fy + 0.06, -4.05, 0.05, 0.12, 1.85, M.trim, { cast: false });
    addBox(houseGroup, bx, fy + 0.06, 4.3, 0.05, 0.12, 1.38, M.trim, { cast: false });
  }

  // Flat interior ceiling slab
  addBox(houseGroup, 0, fy + wh + 0.06, 0, 14.1, 0.14, 10.1, M.trim, { cast: false });
  // Exposed ceiling beams inside
  for (const bx of [-4.2, 0, 4.2]) {
    addBox(houseGroup, bx, fy + wh - 0.08, 0, 0.22, 0.18, 9.7, M.darkWood, { cast: false });
  }

  // =========================================================================
  // 3b. GLOBAL BASEMENT CHAMBER & DESCENDING STAIRWELL (Built into house)
  // =========================================================================
  const basementGroup = new THREE.Group();
  world.add(basementGroup);
  const bFloorY = BASEMENT.floorY; // -2.55
  const bCeilY = -0.02;
  const bHeight = bCeilY - bFloorY;

  // Concrete basement floor + cinderblock perimeter walls
  addBox(basementGroup, 4.2, bFloorY - 0.08, 0, 5.8, 0.16, 10.0, M.basementFloor, { cast: false });
  addBox(basementGroup, 1.48, bFloorY + bHeight / 2, 0, 0.24, bHeight, 10.0, M.basementWall, { cast: false }); // West wall under hallway
  addBox(basementGroup, 6.95, bFloorY + bHeight / 2, 0, 0.24, bHeight, 10.0, M.basementWall, { cast: false }); // East outer foundation wall
  addBox(basementGroup, 4.2, bFloorY + bHeight / 2, -4.95, 5.6, bHeight, 0.24, M.basementWall, { cast: false }); // North foundation wall
  addBox(basementGroup, 4.2, bFloorY + bHeight / 2, 4.95, 5.6, bHeight, 0.24, M.basementWall, { cast: false }); // South foundation wall
  // Stairwell side concrete walls below ground level
  addBox(basementGroup, 2.95, bFloorY + bHeight / 2, -1.59, 2.9, bHeight, 0.16, M.basementWall, { cast: false });
  addBox(basementGroup, 2.95, bFloorY + bHeight / 2, -0.02, 2.9, bHeight, 0.16, M.basementWall, { cast: false });

  // Heavy wood joists & utility iron pipes running under the first floor
  for (const jz of [-3.6, -2.2, 0.8, 2.2, 3.6]) {
    addBox(basementGroup, 4.2, bCeilY - 0.1, jz, 5.3, 0.18, 0.18, M.darkWood, { cast: false });
  }
  addCyl(basementGroup, 2.2, bCeilY - 0.28, 0, 0.05, 0.05, 9.5, 8, M.steel, { rx: Math.PI / 2, cast: false });
  addCyl(basementGroup, 2.55, bCeilY - 0.28, 0, 0.035, 0.035, 9.5, 8, M.chimney, { rx: Math.PI / 2, cast: false });

  // 11 stone/concrete cellar stairs descending from Hallway threshold (x: 1.55 -> 4.35, z: -0.80)
  const stairSteps = 11;
  const stairLipMat = lowPolyMat(0x9a9184, 0.84);
  for (let i = 0; i < stairSteps; i++) {
    const t = (i + 0.5) / stairSteps;
    const sx = BASEMENT.stairStartX + t * (BASEMENT.stairEndX - BASEMENT.stairStartX);
    const sy = fy + (bFloorY - fy) * t;
    addBox(basementGroup, sx, sy - 0.12, -0.8, 0.28, 0.24, 1.4, M.basementFloor);
    // Worn contrasting tread nosing so every descending step reads clearly
    addBox(basementGroup, sx - 0.125, sy + 0.006, -0.8, 0.045, 0.024, 1.4, stairLipMat, { cast: false });
  }
  // Wooden stairwell handrail along south stair wall
  addBox(basementGroup, 2.95, (fy + bFloorY) * 0.5 + 0.86, -0.16, 3.15, 0.06, 0.06, M.doorWood, { rz: -0.78 });

  // Caged hanging bulb cord + glowing filament bulb tucked cleanly inside the Poly Haven lamp cage
  addCyl(basementGroup, 3.15, 3.04, -0.8, 0.016, 0.016, 1.15, 6, M.black, { cast: false });
  const basementBulbMat = new THREE.MeshStandardMaterial({
    color: 0xede6d5,
    emissive: 0xd9e6f2,
    emissiveIntensity: 0.04,
    roughness: 0.28,
  });
  const basementBulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), basementBulbMat);
  basementBulbMesh.position.set(3.15, 1.96, -0.8);
  basementGroup.add(basementBulbMesh);

  // Dual eerie cellar lights (balanced stairwell cage + deeper chamber bounce revealing stairs & basement)
  const basementLight = new THREE.PointLight(0xbcd1e3, 0.0, 14.5, 1.55);
  basementLight.position.set(3.15, 1.82, -0.8);
  basementGroup.add(basementLight);
  const basementDeepLight = new THREE.PointLight(0x88a6bf, 0.0, 14.0, 1.38);
  basementDeepLight.position.set(4.55, -1.1, -0.8);
  basementGroup.add(basementDeepLight);

  // Poly Haven CC0 props inside the Basement chamber
  loadPolyHavenProp('/polyhaven/models/caged_hanging_light/caged_hanging_light.gltf', {
    parent: basementGroup,
    x: 3.15,
    y: 1.9,
    z: -0.8,
    rotY: 0,
    targetHeight: 0.65,
    castShadow: false,
  });
  loadPolyHavenProp('/polyhaven/models/Shelf_01/Shelf_01.gltf', {
    parent: basementGroup,
    x: 5.55,
    y: bFloorY,
    z: -2.95,
    rotY: -Math.PI / 2,
    targetHeight: 1.85,
  });
  loadPolyHavenProp('/polyhaven/models/barrel_03/barrel_03.gltf', {
    parent: basementGroup,
    x: 5.4,
    y: bFloorY,
    z: 0.72,
    rotY: 0.4,
    targetHeight: 0.92,
  });
  loadPolyHavenProp('/polyhaven/models/barrel_03/barrel_03.gltf', {
    parent: basementGroup,
    x: 4.85,
    y: bFloorY,
    z: 1.48,
    rotY: 1.2,
    targetHeight: 0.92,
  });

  // Pitched terracotta gabled roof with wide cozy eaves
  const roofBaseY = fy + wh + 0.12; // 3.64
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-5.25, 0);
  gableShape.lineTo(5.25, 0);
  gableShape.lineTo(0, 2.9);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.32, bevelEnabled: false });
  gableGeo.rotateY(Math.PI / 2);
  const westGable = new THREE.Mesh(gableGeo, M.stucco);
  westGable.position.set(-7.16, roofBaseY, 0);
  westGable.castShadow = true;
  westGable.receiveShadow = true;
  houseGroup.add(westGable);
  const eastGable = new THREE.Mesh(gableGeo, M.stucco);
  eastGable.position.set(6.84, roofBaseY, 0);
  eastGable.castShadow = true;
  eastGable.receiveShadow = true;
  houseGroup.add(eastGable);

  // Circular attic vents on both gables
  for (const gx of [-7.18, 7.18]) {
    addCyl(houseGroup, gx, roofBaseY + 1.25, 0, 0.44, 0.44, 0.12, 8, M.trim, { rz: Math.PI / 2 });
    addCyl(houseGroup, gx + (gx < 0 ? -0.04 : 0.04), roofBaseY + 1.25, 0, 0.31, 0.31, 0.1, 8, M.shutter, { rz: Math.PI / 2 });
  }

  // Two pitched roof slopes
  const slopeAngle = Math.atan2(2.9, 5.25); // ~28.9 deg
  const slopeLen = Math.hypot(5.25, 2.9) + 0.8;
  addBox(houseGroup, 0, roofBaseY + 1.38, 2.86, 15.6, 0.28, slopeLen, M.roof, { rx: slopeAngle });
  addBox(houseGroup, 0, roofBaseY + 1.38, -2.86, 15.6, 0.28, slopeLen, M.roofDark, { rx: -slopeAngle });
  // Roof ridge beam & shingle ribs for low-poly texture
  addBox(houseGroup, 0, roofBaseY + 2.94, 0, 15.85, 0.26, 0.34, M.roofDark);
  for (let rx = -6.8; rx <= 6.8; rx += 1.7) {
    addBox(houseGroup, rx, roofBaseY + 1.5, 2.86, 0.1, 0.1, slopeLen - 0.15, M.roofDark, { rx: slopeAngle, cast: false });
    addBox(houseGroup, rx, roofBaseY + 1.5, -2.86, 0.1, 0.1, slopeLen - 0.15, M.roof, { rx: -slopeAngle, cast: false });
  }

  // Charming brick chimney on West roof slope
  const chimX = -4.2;
  const chimZ = -1.6;
  addBox(houseGroup, chimX, roofBaseY + 2.5, chimZ, 1.05, 2.8, 1.05, M.chimney);
  addBox(houseGroup, chimX, roofBaseY + 3.92, chimZ, 1.24, 0.22, 1.24, M.trim);
  addCyl(houseGroup, chimX, roofBaseY + 4.18, chimZ, 0.26, 0.3, 0.35, 6, M.stone);

  // Chimney smoke puffs (animated!)
  const smokePuffs = [];
  for (let i = 0; i < 6; i++) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), M.smoke);
    puff.position.set(chimX, roofBaseY + 4.5 + i * 0.55, chimZ);
    world.add(puff);
    smokePuffs.push({ mesh: puff, phase: i / 6 });
  }

  // Front Porch (z = 5.0 -> 7.4)
  addBox(houseGroup, 0, fy / 2, 6.2, 6.2, fy, 2.4, M.porchWood, { cast: false });
  // Porch steps leading down to path
  addBox(houseGroup, 0, fy * 0.55, 7.65, 3.8, fy * 0.6, 0.55, M.porchWood, { cast: false });
  addBox(houseGroup, 0, fy * 0.2, 8.15, 3.8, fy * 0.35, 0.55, M.stoneLight, { cast: false });
  // Porch pillars (matching colliders at ±2.9, 7.15)
  for (const px of [-2.9, 2.9]) {
    addBox(houseGroup, px, fy + 0.14, 7.15, 0.42, 0.28, 0.42, M.trim);
    addBox(houseGroup, px, fy + 1.38, 7.15, 0.26, 2.25, 0.26, M.trim);
    addBox(houseGroup, px, fy + 2.58, 7.15, 0.38, 0.18, 0.38, M.trim);
  }
  // Porch handrailings (left & right sides, leaving center steps open)
  for (const side of [-1, 1]) {
    addBox(houseGroup, side * 2.35, fy + 0.82, 7.15, 1.0, 0.08, 0.1, M.trim);
    addBox(houseGroup, side * 2.35, fy + 0.18, 7.15, 1.0, 0.08, 0.1, M.trim);
    for (const bx of [1.95, 2.2, 2.45, 2.7]) {
      addBox(houseGroup, side * bx, fy + 0.5, 7.15, 0.07, 0.62, 0.07, M.trim);
    }
  }
  // Sloped porch canopy roof
  addBox(houseGroup, 0, fy + 2.95, 6.25, 6.75, 0.22, 2.85, M.roof, { rx: 0.22 });
  // Cozy porch welcome mat
  addBox(houseGroup, 0, fy + 0.02, 5.85, 1.5, 0.04, 0.85, M.coral, { cast: false });
  // Hanging porch lantern
  addCyl(houseGroup, 1.35, fy + 2.42, 5.55, 0.02, 0.02, 0.34, 5, M.black);
  addBox(houseGroup, 1.35, fy + 2.18, 5.55, 0.24, 0.28, 0.24, M.black);
  addBox(houseGroup, 1.35, fy + 2.16, 5.55, 0.16, 0.18, 0.16, M.lanternGlow, { cast: false });

  // Mailbox near front garden entrance
  const mailbox = new THREE.Group();
  mailbox.position.set(2.9, 0, 14.2);
  addBox(mailbox, 0, 0.62, 0, 0.14, 1.24, 0.14, M.darkWood);
  addBox(mailbox, 0, 1.26, 0, 0.42, 0.3, 0.62, M.shutter);
  addCyl(mailbox, 0, 1.41, 0, 0.21, 0.21, 0.62, 6, M.shutter, { rx: Math.PI / 2 });
  addBox(mailbox, 0.24, 1.36, 0.08, 0.04, 0.28, 0.08, M.coral);
  world.add(mailbox);

  // Subtle soft low-poly sun disc high in the western sky
  const sunDisc = new THREE.Mesh(
    new THREE.IcosahedronGeometry(3.4, 1),
    new THREE.MeshBasicMaterial({ color: 0xede3bd, fog: false })
  );
  sunDisc.position.set(-46, 40, -52);
  world.add(sunDisc);

  // Back Deck (z = -5.0 -> -7.4)
  addBox(houseGroup, 0, fy / 2, -6.2, 6.2, fy, 2.4, M.porchWood, { cast: false });
  addBox(houseGroup, 0, fy * 0.55, -7.65, 3.8, fy * 0.6, 0.55, M.porchWood, { cast: false });
  addBox(houseGroup, 0, fy * 0.2, -8.15, 3.8, fy * 0.35, 0.55, M.stoneLight, { cast: false });
  for (const px of [-2.9, 2.9]) {
    addBox(houseGroup, px, fy + 1.25, -7.15, 0.24, 2.4, 0.24, M.trim);
  }
  addBox(houseGroup, 0, fy + 2.75, -6.2, 6.5, 0.2, 2.65, M.roofDark, { rx: -0.18 });

  // =========================================================================
  // 4. INTERACTIVE SWINGING DOORS (Exact match to INITIAL_DOORS)
  // =========================================================================
  const doorObjects = [];
  const interactables = [];

  const basementPlaqueMat = new THREE.MeshStandardMaterial({
    map: createPlaqueTexture('BASEMENT', '#2c221b', '#e6dac5', '#a88c4a'),
    emissive: 0x221b14,
    emissiveIntensity: 0.16,
    roughness: 0.88,
  });

  for (const def of INITIAL_DOORS) {
    const pivot = new THREE.Group();
    pivot.position.set(def.hingeX, fy, def.hingeZ);
    pivot.rotation.y = def.baseAngle;

    const isBasementDoor = def.id === 'basement';
    const dMat = def.color === 0x3b729c ? M.doorBlue : isBasementDoor ? M.doorBasement : M.doorWood;
    const panelMat = def.color === 0x3b729c ? M.doorBluePanel : isBasementDoor ? M.doorBasementPanel : M.doorWoodPanel;
    const w = def.width;
    const h = 2.38;
    addBox(pivot, w / 2, h / 2, 0, w, h, 0.12, dMat);
    // Recessed panels & brass kickplate
    addBox(pivot, w / 2, h * 0.29, 0.068, w * 0.68, 0.72, 0.02, panelMat, { cast: false });
    addBox(pivot, w / 2, h * 0.29, -0.068, w * 0.68, 0.72, 0.02, panelMat, { cast: false });
    addBox(pivot, w / 2, 0.12, 0.07, w * 0.86, 0.16, 0.02, M.brass, { cast: false });
    if (def.id === 'front' || def.id === 'back') {
      addBox(pivot, w / 2, h * 0.72, 0, w * 0.54, 0.7, 0.14, M.glass, { cast: false });
      addBox(pivot, w / 2, h * 0.72, 0.072, w * 0.62, 0.06, 0.03, M.trim, { cast: false });
      addBox(pivot, w / 2, h * 0.72, 0.072, 0.06, 0.76, 0.03, M.trim, { cast: false });
    } else {
      addBox(pivot, w / 2, h * 0.72, 0.068, w * 0.68, 0.72, 0.02, panelMat, { cast: false });
      addBox(pivot, w / 2, h * 0.72, -0.068, w * 0.68, 0.72, 0.02, panelMat, { cast: false });
    }
    if (isBasementDoor) {
      // Heavy iron cellar latch & hallway-side plaque decal (+Z in local door space faces -X Hallway)
      addBox(pivot, w * 0.5, h * 0.68, 0.084, 0.44, 0.17, 0.014, basementPlaqueMat, { cast: false });
      addBox(pivot, w - 0.16, 1.32, 0.084, 0.14, 0.05, 0.03, M.black, { cast: false });
    }
    // Door handles on both sides
    addIco(pivot, w - 0.18, 1.04, 0.11, 0.065, 0, M.brass);
    addIco(pivot, w - 0.18, 1.04, -0.11, 0.065, 0, M.brass);

    houseGroup.add(pivot);

    // Door frame trim around opening
    const frame = new THREE.Group();
    frame.position.set(def.hingeX, fy, def.hingeZ);
    frame.rotation.y = def.baseAngle;
    const frameMat = isBasementDoor ? M.darkWood : M.trim;
    addBox(frame, 0, h / 2, 0, 0.12, h + 0.08, 0.36, frameMat, { cast: false });
    addBox(frame, w, h / 2, 0, 0.12, h + 0.08, 0.36, frameMat, { cast: false });
    addBox(frame, w / 2, h + 0.06, 0, w + 0.24, 0.12, 0.38, frameMat, { cast: false });
    houseGroup.add(frame);

    const doorEntry = {
      ...def,
      pivot,
      open: false,
      targetAngle: def.baseAngle,
    };
    pivot.traverse((child) => {
      if (child.isMesh) {
        child.userData.door = doorEntry;
      }
    });
    interactables.push(pivot);
    doorObjects.push(doorEntry);
  }

  // =========================================================================
  // 4b. MOTHER & FATHER NPCs (Upgraded stylized sculpted models)
  // =========================================================================
  const skinMat = lowPolyMat(0xe5c5a8, 0.82);
  const blushMat = new THREE.MeshStandardMaterial({
    color: 0xd99b8d,
    roughness: 0.92,
    transparent: true,
    opacity: 0.34,
    flatShading: true,
  });
  const eyeMat = lowPolyMat(0x221915, 0.45);
  const scleraMat = lowPolyMat(0xf5f1eb, 0.4);
  const motherIrisMat = lowPolyMat(0x523929, 0.48);
  const fatherIrisMat = lowPolyMat(0x3a4d5c, 0.48);
  const motherHair = lowPolyMat(0x52362a, 0.84);
  const fatherHair = lowPolyMat(0x3a2e27, 0.86);
  const mother = makeLowPolyParent({
    skinMat,
    blushMat,
    hairMat: motherHair,
    eyeMat,
    scleraMat,
    irisMat: motherIrisMat,
    topMat: M.coral,
    accentMat: M.creamFabric,
    innerMat: M.trim,
    pantsMat: M.shutter,
    shoeMat: M.darkWood,
    bagMat: M.sunYellow,
    trimMat: M.darkWood,
    brassMat: M.brass,
    heightScale: 0.96,
    style: 'mother',
    bagSide: 1,
  });
  const father = makeLowPolyParent({
    skinMat,
    blushMat,
    hairMat: fatherHair,
    eyeMat,
    scleraMat,
    irisMat: fatherIrisMat,
    topMat: M.shutter,
    accentMat: M.doorBluePanel,
    innerMat: M.trim,
    pantsMat: M.foundation,
    shoeMat: M.darkWood,
    bagMat: M.doorWood,
    trimMat: M.black,
    brassMat: M.brass,
    heightScale: 1.04,
    style: 'father',
    bagSide: -1,
  });
  const parentsMeta = { type: 'parents', id: 'parents', label: PARENTS_START.label };
  for (const npc of [mother, father]) {
    npc.root.traverse((child) => {
      if (child.isMesh) child.userData.interactive = parentsMeta;
    });
    world.add(npc.root);
    interactables.push(npc.root);
  }
  // Start seated on living room sofa discussing in a loop (travel bags hidden until leaving)
  mother.bag.visible = false;
  father.bag.visible = false;
  mother.root.position.set(PARENTS_SOFA.motherX, PARENTS_SOFA.seatY - 0.78 * mother.heightScale + 0.02, PARENTS_SOFA.z);
  father.root.position.set(PARENTS_SOFA.fatherX, PARENTS_SOFA.seatY - 0.78 * father.heightScale + 0.02, PARENTS_SOFA.z);
  mother.root.rotation.y = PARENTS_SOFA.motherYaw;
  father.root.rotation.y = PARENTS_SOFA.fatherYaw;

  // =========================================================================
  // 5. COZY LOW-POLY INTERIOR FURNITURE (Exact match to STATIC_COLLIDERS)
  // =========================================================================
  // --- Living Room (Front-West) ---
  // Patterned rug
  markFloor(addBox(houseGroup, -4.2, floorTopY + 0.02, 2.5, 4.1, 0.03, 3.0, M.rugBase, { cast: false }));
  markFloor(addBox(houseGroup, -4.2, floorTopY + 0.04, 2.5, 3.5, 0.02, 2.4, M.rugInner, { cast: false }));
  // Sofa at (-4.2, 4.15) facing north (-Z)
  const sofa = new THREE.Group();
  sofa.position.set(-4.2, fy, 4.15);
  for (const lx of [-1.05, 1.05]) for (const lz of [-0.34, 0.34]) {
    addBox(sofa, lx, 0.12, lz, 0.12, 0.24, 0.12, M.darkWood);
  }
  addBox(sofa, 0, 0.36, 0, 2.4, 0.32, 0.9, M.sage);
  addBox(sofa, 0, 0.72, 0.34, 2.4, 0.76, 0.24, M.sageDark);
  for (const ax of [-1.08, 1.08]) addBox(sofa, ax, 0.56, 0, 0.26, 0.48, 0.92, M.sageDark);
  for (const cx of [-0.62, 0, 0.62]) addBox(sofa, cx, 0.54, -0.05, 0.58, 0.12, 0.64, M.sage);
  addBox(sofa, -0.78, 0.76, 0.12, 0.46, 0.36, 0.14, M.coral, { rz: 0.15 });
  addBox(sofa, 0.82, 0.76, 0.12, 0.46, 0.36, 0.14, M.sunYellow, { rz: -0.18 });
  const sofaMeta = { type: 'sofa', id: 'sofa', label: INTERACT_TARGETS.sofa.label };
  sofa.traverse((child) => {
    if (child.isMesh) child.userData.interactive = sofaMeta;
  });
  houseGroup.add(sofa);
  interactables.push(sofa);
  // Warm dinner bowl shown in front of player when sitting down on sofa with heated food
  const sofaBowl = new THREE.Group();
  sofaBowl.position.set(-4.2, fy + 0.94, 3.06);
  addCyl(sofaBowl, 0, 0, 0, 0.135, 0.088, 0.085, 8, M.ceramic);
  addCyl(sofaBowl, 0, 0.028, 0, 0.115, 0.1, 0.024, 8, M.coral);
  addBox(sofaBowl, 0.06, 0.052, 0.02, 0.02, 0.012, 0.17, M.porchWood, { rx: 0.36, ry: 0.35 });
  const bowlSteamMat = new THREE.MeshBasicMaterial({
    color: 0xe6edf5,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  const bowlSteam = [];
  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.02, 0), bowlSteamMat);
    puff.position.set((i - 1) * 0.032, 0.09, 0);
    sofaBowl.add(puff);
    bowlSteam.push({ mesh: puff, phase: i * 0.34 });
  }
  sofaBowl.visible = false;
  houseGroup.add(sofaBowl);
  // Coffee table at (-4.2, 2.5) + Poly Haven Lantern_01
  const ctable = new THREE.Group();
  ctable.position.set(-4.2, fy, 2.5);
  addBox(ctable, 0, 0.48, 0, 1.45, 0.09, 0.82, M.porchWood);
  for (const lx of [-0.6, 0.6]) for (const lz of [-0.3, 0.3]) {
    addBox(ctable, lx, 0.22, lz, 0.09, 0.44, 0.09, M.darkWood);
  }
  addCyl(ctable, 0.38, 0.59, 0.15, 0.075, 0.068, 0.13, 6, M.ceramic);
  addBox(ctable, -0.35, 0.56, -0.08, 0.38, 0.07, 0.28, M.coral);
  loadPolyHavenProp('/polyhaven/models/Lantern_01/Lantern_01.gltf', {
    parent: ctable,
    x: 0.08,
    y: 0.525,
    z: -0.05,
    rotY: 0.4,
    targetHeight: 0.26,
  });
  houseGroup.add(ctable);
  // Framed landscape painting decal in Living Room above TV
  const livingArt = new THREE.Group();
  livingArt.position.set(-6.84, fy + 1.95, 2.5);
  livingArt.rotation.y = Math.PI / 2;
  addBox(livingArt, 0, 0, 0, 1.2, 0.86, 0.05, M.darkWood, { cast: false });
  addBox(
    livingArt,
    0,
    0,
    0.03,
    1.04,
    0.72,
    0.02,
    new THREE.MeshStandardMaterial({ map: createPortraitDecalTexture(), roughness: 0.72 }),
    { cast: false }
  );
  houseGroup.add(livingArt);
  // TV console at (-4.2, 0.65)
  const tv = new THREE.Group();
  tv.position.set(-4.2, fy, 0.65);
  addBox(tv, 0, 0.34, 0, 2.05, 0.58, 0.48, M.darkWood);
  addBox(tv, 0, 1.05, -0.05, 1.55, 0.92, 0.08, M.black);
  const tvScreenMat = new THREE.MeshStandardMaterial({
    color: 0x2a343b,
    emissive: 0x76b1d6,
    emissiveIntensity: 0,
    roughness: 0.32,
    flatShading: true,
  });
  addBox(tv, 0, 1.05, 0.0, 1.42, 0.78, 0.02, tvScreenMat, { cast: false });
  // Subtle broadcast shapes visible on the TV screen when switched on
  const tvShowGroup = new THREE.Group();
  tvShowGroup.position.set(0, 1.05, 0.015);
  const tvHorizonMat = new THREE.MeshBasicMaterial({ color: 0x4b748f });
  const tvBarMat = new THREE.MeshBasicMaterial({ color: 0xead49d });
  const tvSunDotMat = new THREE.MeshBasicMaterial({ color: 0xf4a87f });
  addBox(tvShowGroup, 0, -0.17, 0, 1.38, 0.42, 0.008, tvHorizonMat, { cast: false });
  const tvSunDot = addBox(tvShowGroup, 0.32, 0.14, 0.004, 0.22, 0.22, 0.008, tvSunDotMat, { cast: false });
  const tvMover = addBox(tvShowGroup, -0.22, -0.08, 0.006, 0.46, 0.2, 0.008, tvBarMat, { cast: false });
  tvShowGroup.visible = false;
  tv.add(tvShowGroup);
  const tvLight = new THREE.PointLight(0x88bde0, 0, 8.5, 2);
  tvLight.position.set(0, 1.05, 0.55);
  tv.add(tvLight);
  addBox(tv, 0, 0.63, -0.05, 0.22, 0.08, 0.16, M.steel);
  const tvMeta = { type: 'tv', id: 'tv', label: INTERACT_TARGETS.tv.label };
  tv.traverse((child) => {
    if (child.isMesh) child.userData.interactive = tvMeta;
  });
  houseGroup.add(tv);
  interactables.push(tv);
  // Bookshelf at (-6.5, 0.95)
  const shelf = new THREE.Group();
  shelf.position.set(-6.5, fy, 0.95);
  shelf.rotation.y = Math.PI / 2;
  addBox(shelf, 0, 1.05, -0.18, 1.1, 2.1, 0.06, M.porchWood); // back panel
  addBox(shelf, -0.52, 1.05, 0, 0.06, 2.1, 0.42, M.porchWood); // left side
  addBox(shelf, 0.52, 1.05, 0, 0.06, 2.1, 0.42, M.porchWood); // right side
  addBox(shelf, 0, 2.07, 0, 1.1, 0.06, 0.42, M.porchWood); // top cap
  for (const sy of [0.35, 0.85, 1.35, 1.85]) {
    addBox(shelf, 0, sy, 0.02, 1.0, 0.06, 0.38, M.darkWood);
  }
  const bookMats = [M.coral, M.skyBlue, M.sunYellow, M.sage, M.teal];
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 6; i++) {
      const bh = 0.28 + ((i + row) % 3) * 0.06;
      addBox(shelf, -0.38 + i * 0.15, 0.38 + row * 0.5 + bh / 2, 0.08, 0.11, bh, 0.24, bookMats[(i + row) % bookMats.length]);
    }
  }
  houseGroup.add(shelf);
  // Floor lamp in living room corner
  const fLamp = new THREE.Group();
  fLamp.position.set(-6.2, fy, 4.25);
  addCyl(fLamp, 0, 0.06, 0, 0.2, 0.22, 0.1, 6, M.brass);
  addCyl(fLamp, 0, 0.85, 0, 0.035, 0.04, 1.55, 6, M.brass);
  addCyl(fLamp, 0, 1.65, 0, 0.18, 0.32, 0.34, 7, M.creamFabric);
  addIco(fLamp, 0, 1.55, 0, 0.09, 0, M.lanternGlow);
  houseGroup.add(fLamp);

  // --- Kitchen & Dining (Front-East) ---
  // L-shaped counter & stove + upper cabinets
  addBox(houseGroup, 6.35, fy + 0.45, 2.45, 0.82, 0.9, 3.7, M.tileSage);
  addBox(houseGroup, 6.35, fy + 0.93, 2.45, 0.88, 0.08, 3.76, M.porchWood);
  addBox(houseGroup, 4.2, fy + 0.45, 0.62, 3.05, 0.9, 0.78, M.tileSage);
  addBox(houseGroup, 4.2, fy + 0.93, 0.62, 3.12, 0.08, 0.84, M.porchWood);
  addBox(houseGroup, 4.2, fy + 2.38, 0.42, 2.6, 0.75, 0.42, M.tileCream); // upper cabinets
  addBox(houseGroup, 6.55, fy + 2.38, 3.75, 0.42, 0.75, 1.4, M.tileCream);
  // Sink & faucet on east counter
  addBox(houseGroup, 6.35, fy + 0.98, 2.5, 0.56, 0.04, 0.72, M.steel);
  addCyl(houseGroup, 6.62, fy + 1.15, 2.5, 0.03, 0.035, 0.34, 6, M.steel);
  // Cooktop & cozy yellow kettle on north counter
  addBox(houseGroup, 4.1, fy + 0.98, 0.62, 0.72, 0.04, 0.54, M.black);
  addIco(houseGroup, 4.25, fy + 1.14, 0.62, 0.14, 0, M.sunYellow);
  // Mint retro fridge at (6.3, 0.65)
  addBox(houseGroup, 6.3, fy + 0.98, 0.65, 0.88, 1.96, 0.86, M.mintFridge);
  addBox(houseGroup, 5.83, fy + 1.25, 0.92, 0.06, 0.52, 0.06, M.steel);
  // Dining table & 4 low-poly chairs at (3.9, 2.95)
  const dining = new THREE.Group();
  dining.position.set(3.9, fy, 2.95);
  addBox(dining, 0, 0.76, 0, 1.5, 0.1, 1.0, M.porchWood);
  for (const lx of [-0.62, 0.62]) for (const lz of [-0.38, 0.38]) {
    addBox(dining, lx, 0.36, lz, 0.1, 0.72, 0.1, M.darkWood);
  }
  for (const [cx, cz, rot] of [
    [-0.95, 0, Math.PI / 2],
    [0.95, 0, -Math.PI / 2],
    [0, -0.78, 0],
    [0, 0.78, Math.PI],
  ]) {
    const ch = new THREE.Group();
    ch.position.set(cx, 0, cz);
    ch.rotation.y = rot;
    addBox(ch, 0, 0.44, 0, 0.46, 0.07, 0.46, M.doorWood);
    addBox(ch, 0, 0.78, -0.2, 0.46, 0.64, 0.07, M.doorWood);
    for (const lx of [-0.18, 0.18]) for (const lz of [-0.18, 0.18]) {
      addBox(ch, lx, 0.21, lz, 0.06, 0.42, 0.06, M.darkWood);
    }
    dining.add(ch);
  }
  addCyl(dining, 0, 0.85, 0, 0.24, 0.16, 0.09, 7, M.ceramic);
  addIco(dining, -0.07, 0.92, 0.03, 0.07, 0, M.apple);
  addIco(dining, 0.08, 0.91, -0.02, 0.07, 0, M.sunYellow);
  houseGroup.add(dining);

  // --- Interactive Microwave (Kitchen North Counter) ---
  const microPos = INTERACT_TARGETS.microwave;
  const microGroup = new THREE.Group();
  microGroup.position.set(microPos.x, fy + 0.97, microPos.z);
  addBox(microGroup, 0, 0.2, 0, 0.72, 0.4, 0.46, M.ceramic); // main body
  addBox(microGroup, -0.08, 0.2, 0.235, 0.44, 0.26, 0.03, M.black, { cast: false }); // door frame
  const microWindowMat = new THREE.MeshStandardMaterial({
    color: 0x3b4448,
    emissive: 0xd99b43,
    emissiveIntensity: 0,
    roughness: 0.25,
    flatShading: true,
  });
  addBox(microGroup, -0.08, 0.2, 0.252, 0.36, 0.19, 0.015, microWindowMat, { cast: false });
  const microFood = addCyl(microGroup, -0.08, 0.16, 0.18, 0.09, 0.06, 0.08, 6, M.coral, { cast: false });
  addBox(microGroup, 0.24, 0.2, 0.235, 0.14, 0.28, 0.025, M.stoneLight, { cast: false });
  const microLedMat = new THREE.MeshBasicMaterial({ color: 0x828781 });
  addBox(microGroup, 0.24, 0.29, 0.252, 0.08, 0.04, 0.015, microLedMat, { cast: false });
  addBox(microGroup, 0.24, 0.19, 0.252, 0.06, 0.1, 0.015, M.steel, { cast: false }); // start button
  const microMeta = { type: 'microwave', id: 'microwave', label: microPos.label };
  microGroup.traverse((child) => {
    if (child.isMesh) child.userData.interactive = microMeta;
  });
  houseGroup.add(microGroup);
  interactables.push(microGroup);

  // --- Interactive Split-AC Unit (Living Room North Wall above TV) ---
  const acPos = INTERACT_TARGETS.ac;
  const acGroup = new THREE.Group();
  acGroup.position.set(acPos.x, fy + 2.52, acPos.z);
  addBox(acGroup, 0, 0, 0, 1.48, 0.42, 0.32, M.ceramic); // main casing
  addBox(acGroup, 0, 0.11, 0.165, 1.28, 0.12, 0.02, M.stoneLight, { cast: false }); // intake grille
  addBox(acGroup, 0, 0.11, 0.175, 1.22, 0.03, 0.015, M.black, { cast: false });
  addBox(acGroup, 0, -0.11, 0.165, 1.28, 0.08, 0.02, M.black, { cast: false }); // air outlet slot
  const acLouver = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.025, 0.12), M.trim);
  acLouver.position.set(0, -0.14, 0.18);
  acGroup.add(acLouver);
  const acLedMat = new THREE.MeshBasicMaterial({ color: 0x737873 });
  addBox(acGroup, 0.56, 0.02, 0.172, 0.08, 0.04, 0.015, acLedMat, { cast: false });
  const acBreezeMat = new THREE.MeshBasicMaterial({
    color: 0xc2dce8,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const acBreeze = [];
  for (let i = 0; i < 3; i++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.48), acBreezeMat);
    strip.position.set(-0.36 + i * 0.36, -0.25, 0.45);
    strip.rotation.x = 0.35;
    strip.visible = false;
    acGroup.add(strip);
    acBreeze.push({ mesh: strip, phase: i * 0.33 });
  }
  const acMeta = { type: 'ac', id: 'ac', label: acPos.label };
  acGroup.traverse((child) => {
    if (child.isMesh && !acBreeze.some((b) => b.mesh === child)) {
      child.userData.interactive = acMeta;
    }
  });
  houseGroup.add(acGroup);
  interactables.push(acGroup);

  // --- Bedroom (Back-West) ---
  // Interactive Bed at (-5.45, -2.5)
  const bed = new THREE.Group();
  bed.position.set(-5.45, fy, -2.5);
  addBox(bed, 0, 0.24, 0, 2.3, 0.36, 1.85, M.darkWood);
  addBox(bed, -1.08, 0.75, 0, 0.18, 1.15, 1.92, M.darkWood); // headboard against west wall
  addBox(bed, 0.02, 0.5, 0, 2.15, 0.26, 1.72, M.ceramic);
  addBox(bed, 0.3, 0.62, 0, 1.56, 0.14, 1.78, M.teal); // folded duvet
  addBox(bed, -0.78, 0.68, -0.4, 0.48, 0.16, 0.68, M.creamFabric);
  addBox(bed, -0.78, 0.68, 0.4, 0.48, 0.16, 0.68, M.creamFabric);
  addBox(bed, 0.78, 0.7, 0, 0.52, 0.09, 1.8, M.coral); // throw blanket
  const bedMeta = { type: 'bed', id: 'bed', label: INTERACT_TARGETS.bed.label };
  bed.traverse((child) => {
    if (child.isMesh) child.userData.interactive = bedMeta;
  });
  houseGroup.add(bed);
  interactables.push(bed);
  // Cozy Poly Haven ArmChair_01 in Bedroom SW corner
  const bedChair = loadPolyHavenProp('/polyhaven/models/ArmChair_01/ArmChair_01.gltf', {
    parent: houseGroup,
    x: -6.15,
    y: fy,
    z: -0.82,
    rotY: 0.72,
    targetHeight: 0.9,
  });
  // Nightstand, lamp & Poly Haven alarm_clock_01
  const night = new THREE.Group();
  night.position.set(-6.3, fy, -4.35);
  addBox(night, 0, 0.32, 0, 0.65, 0.64, 0.62, M.porchWood);
  addCyl(night, -0.1, 0.78, -0.08, 0.12, 0.18, 0.24, 6, M.sunYellow);
  addIco(night, -0.1, 0.72, -0.08, 0.06, 0, M.lanternGlow);
  loadPolyHavenProp('/polyhaven/models/alarm_clock_01/alarm_clock_01.gltf', {
    parent: night,
    x: 0.14,
    y: 0.64,
    z: 0.12,
    rotY: 0.6,
    targetHeight: 0.16,
  });
  houseGroup.add(night);
  // Wardrobe
  const ward = new THREE.Group();
  ward.position.set(-2.35, fy, -4.45);
  addBox(ward, 0, 1.1, 0, 1.4, 2.2, 0.65, M.porchWood);
  addBox(ward, -0.34, 1.1, 0.34, 0.64, 2.0, 0.04, M.doorWood);
  addBox(ward, 0.34, 1.1, 0.34, 0.64, 2.0, 0.04, M.doorWood);
  addIco(ward, -0.08, 1.08, 0.39, 0.045, 0, M.brass);
  addIco(ward, 0.08, 1.08, 0.39, 0.045, 0, M.brass);
  houseGroup.add(ward);
  // Framed mountain painting on Bedroom south divider wall
  const art = new THREE.Group();
  art.position.set(-4.2, fy + 1.85, -0.18);
  art.rotation.y = Math.PI;
  addBox(art, 0, 0, 0, 1.35, 0.95, 0.08, M.darkWood);
  addBox(art, 0, 0, 0.045, 1.18, 0.78, 0.02, M.skyBlue, { cast: false });
  const mtn = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.56, 3), M.sageDark);
  mtn.position.set(-0.22, -0.08, 0.06);
  art.add(mtn);
  const mtn2 = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.44, 3), M.roof);
  mtn2.position.set(0.24, -0.14, 0.065);
  art.add(mtn2);
  houseGroup.add(art);

  // --- Bathroom (Back-East) ---
  const tub = new THREE.Group();
  tub.position.set(5.75, fy, -4.15);
  addBox(tub, 0, 0.34, 0, 1.88, 0.68, 0.98, M.ceramic);
  addBox(tub, 0, 0.62, 0, 1.62, 0.16, 0.72, M.water, { cast: false });
  addCyl(tub, 0.82, 0.82, 0, 0.04, 0.04, 0.32, 6, M.steel);
  houseGroup.add(tub);
  const vanity = new THREE.Group();
  vanity.position.set(2.5, fy, -4.4);
  addBox(vanity, 0, 0.44, 0, 1.18, 0.88, 0.6, M.doorWood);
  addBox(vanity, 0, 0.91, 0, 1.24, 0.09, 0.64, M.ceramic);
  addBox(vanity, 0, 1.56, -0.25, 0.96, 0.96, 0.06, M.trim);
  addBox(vanity, 0, 1.56, -0.21, 0.82, 0.82, 0.02, M.glass, { cast: false });
  houseGroup.add(vanity);
  const toilet = new THREE.Group();
  toilet.position.set(5.9, fy, -1.0);
  addCyl(toilet, -0.12, 0.24, 0, 0.26, 0.22, 0.48, 7, M.ceramic);
  addBox(toilet, 0.24, 0.54, 0, 0.3, 0.68, 0.5, M.ceramic);
  houseGroup.add(toilet);

  // --- Interactive Room Ceiling Fixtures & Wall Light Switches ---
  const roomLightCoords = {
    living: [-4.2, 2.5],
    kitchen: [4.2, 2.5],
    hallway: [0, 0.2],
    bedroom: [-4.2, -2.5],
    bathroom: [4.2, -2.9],
  };
  const roomFixtureBulbs = {};
  for (const [roomId, [lx, lz]] of Object.entries(roomLightCoords)) {
    addCyl(houseGroup, lx, fy + wh - 0.02, lz, 0.28, 0.18, 0.12, 8, M.brass, { cast: false });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xf7edd2,
      emissive: 0xffe4a8,
      emissiveIntensity: 0.95,
      roughness: 0.35,
      flatShading: true,
    });
    const bulb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.115, 0), bulbMat);
    bulb.position.set(lx, fy + wh - 0.1, lz);
    houseGroup.add(bulb);
    roomFixtureBulbs[roomId] = bulbMat;
  }

  const switchObjects = {};
  for (const sw of LIGHT_SWITCHES) {
    const swGroup = new THREE.Group();
    swGroup.position.set(sw.x, sw.y, sw.z);
    swGroup.rotation.y = sw.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    addBox(swGroup, 0, 0, 0.008, 0.14, 0.21, 0.034, M.trim, { cast: false });
    const paddle = addBox(swGroup, 0, 0, 0.026, 0.05, 0.078, 0.028, M.ceramic, { rx: -0.25, cast: false });
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xf4c462 });
    addBox(swGroup, 0, 0.07, 0.024, 0.024, 0.024, 0.014, ledMat, { cast: false });
    const swMeta = { type: 'switch', id: sw.id, label: sw.label };
    swGroup.traverse((child) => {
      if (child.isMesh) child.userData.interactive = swMeta;
    });
    houseGroup.add(swGroup);
    interactables.push(swGroup);
    switchObjects[sw.id] = { paddle, ledMat };
  }

  // =========================================================================
  // 6. WEST GARDEN: LILY POND, WOODEN FOOTBRIDGE & DRIFTING DUCK
  // =========================================================================
  const waterGeo = new THREE.CircleGeometry(1, 14);
  waterGeo.rotateX(-Math.PI / 2);
  const pondWater = new THREE.Mesh(waterGeo, M.water);
  pondWater.scale.set(POND.rx, 1, POND.rz);
  pondWater.position.set(POND.cx, -0.02, POND.cz);
  pondWater.receiveShadow = true;
  world.add(pondWater);

  // Faceted rocks rimming the pond
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const rx = POND.cx + Math.cos(a) * (POND.rx + 0.15 + (rand() - 0.5) * 0.4);
    const rz = POND.cz + Math.sin(a) * (POND.rz + 0.15 + (rand() - 0.5) * 0.4);
    if (Math.abs(rz - POND.bridgeZ) < 1.25) continue; // keep bridge approaches open
    const rock = addIco(world, rx, 0.05, rz, 0.42 + rand() * 0.35, 0, i % 3 === 0 ? M.stoneLight : M.stone, 1.25, 0.65, 1.0);
    rock.rotation.y = rand() * Math.PI;
  }

  // Lily pads & pink lotus blossoms
  for (let i = 0; i < 8; i++) {
    const a = rand() * Math.PI * 2;
    const r = 0.25 + rand() * 0.55;
    const lx = POND.cx + Math.cos(a) * POND.rx * r;
    const lz = POND.cz + Math.sin(a) * POND.rz * r;
    if (Math.abs(lz - POND.bridgeZ) < 1.3) continue;
    addCyl(world, lx, 0.015, lz, 0.36 + rand() * 0.16, 0.36, 0.04, 7, M.lily, { cast: false });
    if (i % 2 === 0) {
      addIco(world, lx, 0.08, lz, 0.13, 0, M.lotus, 1.1, 0.65, 1.1);
    }
  }

  // Cute low-poly duck drifting around the pond
  const duck = new THREE.Group();
  addIco(duck, 0, 0.14, 0, 0.2, 0, M.duckYellow, 1.3, 0.85, 0.9);
  addIco(duck, 0.18, 0.32, 0, 0.12, 0, M.duckYellow);
  addBox(duck, 0.3, 0.3, 0, 0.12, 0.06, 0.1, M.duckOrange);
  world.add(duck);

  // Wooden arched footbridge spanning the pond horizontally at z = POND.bridgeZ
  const bridgeLen = (POND.rx + 0.85) * 2;
  const planks = 14;
  for (let i = 0; i < planks; i++) {
    const t = i / (planks - 1) - 0.5;
    const bx = POND.cx + t * bridgeLen;
    const archY = 0.08 + (1 - (t * 2) * (t * 2)) * 0.28;
    addBox(world, bx, archY, POND.bridgeZ, (bridgeLen / planks) * 0.9, 0.12, 2.05, i % 2 === 0 ? M.porchWood : M.doorWood);
    if (i % 3 === 0 || i === planks - 1) {
      for (const side of [-1, 1]) {
        addBox(world, bx, archY + 0.45, POND.bridgeZ + side * 0.95, 0.12, 0.88, 0.12, M.darkWood);
      }
    }
  }
  for (const side of [-1, 1]) {
    addBox(world, POND.cx, 0.96, POND.bridgeZ + side * 0.95, bridgeLen - 0.3, 0.08, 0.08, M.darkWood);
  }

  // Pondside reeds
  for (let i = 0; i < 12; i++) {
    const a = 0.4 + rand() * 1.4;
    const sign = i % 2 === 0 ? 1 : -1;
    const rx = POND.cx + Math.cos(a * sign) * (POND.rx - 0.1);
    const rz = POND.cz + Math.sin(a * sign) * (POND.rz - 0.1);
    addCyl(world, rx, 0.55, rz, 0.03, 0.045, 1.15, 5, M.pineB);
    addCyl(world, rx, 1.0, rz, 0.055, 0.055, 0.24, 5, M.darkWood);
  }

  // =========================================================================
  // 7. EAST GARDEN: VEGGIE BEDS & SUNNY PATIO WITH UMBRELLA
  // =========================================================================
  for (const bz of [1.8, -0.4]) {
    const bedBox = new THREE.Group();
    bedBox.position.set(13.5, 0, bz);
    addBox(bedBox, 0, 0.22, 0, 2.35, 0.44, 1.15, M.darkWood);
    addBox(bedBox, 0, 0.42, 0, 2.15, 0.08, 0.96, M.soil, { cast: false });
    if (bz > 0) {
      for (let i = 0; i < 4; i++) {
        addIco(bedBox, -0.75 + i * 0.5, 0.56, 0, 0.22, 0, M.cabbage, 1.05, 0.78, 1.05);
      }
    } else {
      addIco(bedBox, -0.62, 0.62, 0, 0.28, 0, M.pumpkin, 1.15, 0.85, 1.15);
      addIco(bedBox, 0.05, 0.58, 0.1, 0.23, 0, M.pumpkin, 1.1, 0.8, 1.1);
      addCyl(bedBox, 0.68, 0.5, -0.1, 0.09, 0.04, 0.18, 6, M.carrot);
      addCyl(bedBox, 0.84, 0.52, 0.18, 0.08, 0.04, 0.16, 6, M.carrot);
    }
    world.add(bedBox);
  }

  // Outdoor Backup Generator on concrete pad beside the East cottage wall
  const genPos = INTERACT_TARGETS.generator;
  const genGroup = new THREE.Group();
  genGroup.position.set(genPos.x, 0, genPos.z);
  addBox(genGroup, 0, 0.08, 0, 1.85, 0.16, 2.25, M.stoneLight, { cast: false }); // concrete pad
  addBox(genGroup, 0, 0.62, 0, 1.18, 0.92, 1.56, M.shutter); // steel housing
  addBox(genGroup, 0, 1.1, 0, 1.24, 0.09, 1.62, M.sunYellow); // ochre weather cap
  addBox(genGroup, 0.6, 0.64, -0.25, 0.04, 0.46, 0.56, M.black, { cast: false }); // vent grille
  addBox(genGroup, 0.6, 0.64, 0.42, 0.05, 0.34, 0.32, M.stone, { cast: false }); // control panel
  const genLedMat = new THREE.MeshBasicMaterial({ color: 0x6ea66d });
  addBox(genGroup, 0.635, 0.72, 0.42, 0.02, 0.07, 0.07, genLedMat, { cast: false }); // green running light
  addCyl(genGroup, -0.25, 1.28, -0.45, 0.07, 0.08, 0.36, 6, M.black); // exhaust stack
  addCyl(genGroup, 0.25, 1.17, 0.4, 0.1, 0.1, 0.08, 6, M.black); // fuel cap
  // Power conduit connecting generator to house wall
  addBox(genGroup, -1.25, 0.22, -0.35, 1.35, 0.08, 0.08, M.black, { cast: false });
  // Subtle status ring on pad (amber until checked, soft sage after)
  const genRingMat = new THREE.MeshBasicMaterial({
    color: 0xd4ad53,
    transparent: true,
    opacity: 0.7,
  });
  const genRing = new THREE.Mesh(new THREE.RingGeometry(1.18, 1.34, 24), genRingMat);
  genRing.rotation.x = -Math.PI / 2;
  genRing.position.y = 0.03;
  genGroup.add(genRing);
  // Subtle running exhaust puffs
  const genPuffs = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 0), M.smoke);
    p.position.set(-0.25, 1.5 + i * 0.22, -0.45);
    genGroup.add(p);
    genPuffs.push({ mesh: p, phase: i / 3 });
  }
  const genMeta = { type: 'generator', id: 'generator', label: genPos.label };
  genGroup.traverse((child) => {
    if (child.isMesh && child !== genRing && !genPuffs.some((p) => p.mesh === child)) {
      child.userData.interactive = genMeta;
    }
  });
  world.add(genGroup);
  interactables.push(genGroup);

  // Patio pad, wooden table & striped umbrella at (12.2, -7.2)
  const patio = new THREE.Group();
  patio.position.set(12.2, 0, -7.2);
  addCyl(patio, 0, 0.04, 0, 2.9, 3.0, 0.09, 8, M.stoneLight, { cast: false });
  addCyl(patio, 0, 0.74, 0, 0.92, 0.92, 0.1, 8, M.porchWood);
  addCyl(patio, 0, 0.36, 0, 0.12, 0.2, 0.72, 6, M.darkWood);
  // Umbrella pole & alternating low-poly canopy wedges
  addCyl(patio, 0, 1.65, 0, 0.05, 0.06, 2.2, 6, M.darkWood);
  const segs = 8;
  for (let i = 0; i < segs; i++) {
    const wedge = new THREE.Mesh(
      new THREE.ConeGeometry(1.75, 0.65, 1, 1, false, (i / segs) * Math.PI * 2, (Math.PI * 2) / segs),
      i % 2 === 0 ? M.umbrellaRed : M.umbrellaCream
    );
    wedge.position.y = 2.68;
    wedge.castShadow = true;
    patio.add(wedge);
  }
  world.add(patio);

  // =========================================================================
  // 8. NORTH-WEST: CAMPFIRE GLADE & LOG SEATS
  // =========================================================================
  const fire = new THREE.Group();
  fire.position.set(-7.5, 0, -13.5);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    addIco(fire, Math.cos(a) * 0.62, 0.1, Math.sin(a) * 0.62, 0.18, 0, i % 2 === 0 ? M.stone : M.stoneLight, 1.2, 0.7, 1.0);
  }
  for (let i = 0; i < 3; i++) {
    const log = addCyl(fire, 0, 0.12, 0, 0.08, 0.09, 0.9, 6, M.darkWood, { rx: Math.PI / 2, ry: (i / 3) * Math.PI });
    log.position.y = 0.11 + i * 0.03;
  }
  const flameOuter = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.85, 6), M.flameOuter);
  flameOuter.position.y = 0.48;
  fire.add(flameOuter);
  const flameInner = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.56, 5), M.flameInner);
  flameInner.position.y = 0.36;
  fire.add(flameInner);
  // 3 log benches around the campfire
  for (const a of [0.3, 2.3, 4.3]) {
    const bench = addCyl(fire, Math.cos(a) * 2.15, 0.24, Math.sin(a) * 2.15, 0.22, 0.22, 1.65, 6, M.trunk, {
      rx: Math.PI / 2,
      ry: -a,
    });
    bench.castShadow = true;
  }
  world.add(fire);

  // =========================================================================
  // 9. NORTH-EAST LANDMARK: TALL LOW-POLY WINDMILL ON MOUND
  // =========================================================================
  const wx = 11.5;
  const wz = -14.5;
  const wy = groundHeightAt(wx, wz);
  const windmill = new THREE.Group();
  windmill.position.set(wx, wy, wz);
  // Stone base plinth
  addCyl(windmill, 0, 0.5, 0, 1.75, 2.05, 1.1, 8, M.stoneLight);
  // Cream tapered tower
  addCyl(windmill, 0, 3.3, 0, 1.05, 1.68, 4.6, 8, M.stucco);
  // Wooden arched door
  addBox(windmill, 0, 1.35, 1.65, 0.9, 1.5, 0.18, M.doorWood);
  // Conical slate cap
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.38, 1.9, 8), M.roofSlate);
  cap.position.y = 6.5;
  cap.castShadow = true;
  windmill.add(cap);
  // Rotating 4-blade sail hub
  const windmillBlades = new THREE.Group();
  windmillBlades.position.set(0, 5.15, 1.25);
  addCyl(windmillBlades, 0, 0, 0, 0.28, 0.34, 0.45, 7, M.darkWood, { rx: Math.PI / 2 });
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI) / 2;
    addBox(arm, 0, 1.9, 0.12, 0.18, 3.8, 0.12, M.darkWood);
    addBox(arm, 0.36, 2.25, 0.16, 0.58, 2.6, 0.04, M.creamFabric);
    addBox(arm, 0.36, 2.25, 0.18, 0.58, 0.06, 0.06, M.coral);
    windmillBlades.add(arm);
  }
  windmill.add(windmillBlades);
  world.add(windmill);

  // =========================================================================
  // 10. WHITE PICKET FENCE AROUND GARDEN PERIMETER (Open front gate at X=[-2.6,2.6])
  // =========================================================================
  const fz = 21.5;
  const fMin = -21.5;
  const fMax = 21.5;
  const fenceGeoPost = new THREE.BoxGeometry(0.14, 0.95, 0.09);
  const fenceMatrices = [];
  const _dummy = new THREE.Object3D();

  const queueFenceLine = (x1, z1, x2, z2) => {
    const dist = Math.hypot(x2 - x1, z2 - z1);
    const count = Math.floor(dist / 0.65);
    const angle = Math.atan2(x2 - x1, z2 - z1);
    // Horizontal rails
    const mx = (x1 + x2) / 2;
    const mz = (z1 + z2) / 2;
    const railTop = addBox(world, mx, 0.72, mz, 0.06, 0.08, dist, M.fence, { ry: angle, cast: false });
    const railBot = addBox(world, mx, 0.3, mz, 0.06, 0.08, dist, M.fence, { ry: angle, cast: false });
    railTop.receiveShadow = true;
    railBot.receiveShadow = true;
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const px = x1 + (x2 - x1) * t;
      const pz = z1 + (z2 - z1) * t;
      _dummy.position.set(px, 0.48, pz);
      _dummy.rotation.set(0, angle + Math.PI / 2, 0);
      _dummy.scale.set(1, 0.92 + (i % 2 === 0 ? 0.14 : 0), 1);
      _dummy.updateMatrix();
      fenceMatrices.push(_dummy.matrix.clone());
    }
  };

  queueFenceLine(fMin, fz, -2.8, fz);
  queueFenceLine(2.8, fz, fMax, fz);
  queueFenceLine(fMin, -fz, fMax, -fz);
  queueFenceLine(fMin, -fz, fMin, fz);
  queueFenceLine(fMax, -fz, fMax, fz);

  const fenceInst = new THREE.InstancedMesh(fenceGeoPost, M.fence, fenceMatrices.length);
  fenceMatrices.forEach((m, i) => fenceInst.setMatrixAt(i, m));
  fenceInst.instanceMatrix.needsUpdate = true;
  fenceInst.computeBoundingSphere();
  world.add(fenceInst);

  // Welcoming gateposts flanking the entrance
  for (const gx of [-2.8, 2.8]) {
    addBox(world, gx, 0.7, fz, 0.36, 1.4, 0.36, M.trim);
    addIco(world, gx, 1.5, fz, 0.2, 0, M.sunYellow);
  }

  // =========================================================================
  // 11. TREES, BUSHES, FLOWERS & OUTER LOW-POLY FOREST
  // =========================================================================
  // Hand-placed hero garden trees framing vistas cleanly without blocking paths
  const heroTrees = [
    { type: 'apple', x: -10.8, z: 12.2, s: 1.15 },
    { type: 'leaf', x: 10.2, z: 13.5, s: 1.2 },
    { type: 'pine', x: -17.5, z: -7.5, s: 1.35 },
    { type: 'pine', x: -15.5, z: -13.5, s: 1.15 },
    { type: 'apple', x: -16.8, z: 11.5, s: 1.05 },
    { type: 'leaf', x: 17.5, z: 7.8, s: 1.18 },
    { type: 'pine', x: 17.8, z: -4.2, s: 1.28 },
    { type: 'pine', x: 18.2, z: -12.5, s: 1.4 },
    { type: 'leaf', x: 3.5, z: -16.8, s: 1.12 },
    { type: 'pine', x: -2.2, z: -17.5, s: 1.25 },
  ];
  const heroTreeObjects = [];
  for (const t of heroTrees) {
    const tree =
      t.type === 'pine'
        ? makePineTree(M.trunk, M.pineA, M.pineB, t.s)
        : makeLeafTree(M.trunk, M.leafA, M.leafB, t.type === 'apple' ? M.apple : null, t.s);
    const ty = Math.max(0, groundHeightAt(t.x, t.z) - 0.05);
    tree.position.set(t.x, ty, t.z);
    tree.rotation.y = rand() * Math.PI * 2;
    world.add(tree);
    heroTreeObjects.push({ obj: tree, sphere: new THREE.Sphere(new THREE.Vector3(t.x, ty + 2.4 * t.s, t.z), 3.6 * t.s) });
  }

  // Outer rolling-hill pine forest via InstancedMesh (fast & crisp!)
  const forestCount = 135;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.8, 6);
  const coneGeo = new THREE.ConeGeometry(1.55, 4.2, 6);
  const trunkInst = new THREE.InstancedMesh(trunkGeo, M.trunk, forestCount);
  const coneInst = new THREE.InstancedMesh(coneGeo, M.pineA, forestCount);
  const _col = new THREE.Color();
  const pinePalette = [0x3d6145, 0x476b4c, 0x517554, 0x36543d];
  let placed = 0;
  for (let i = 0; i < forestCount * 2 && placed < forestCount; i++) {
    const a = rand() * Math.PI * 2;
    const rad = 26 + rand() * 34;
    const tx = Math.cos(a) * rad;
    const tz = Math.sin(a) * rad;
    const ty = groundHeightAt(tx, tz);
    const sc = 0.85 + rand() * 0.9;
    _dummy.position.set(tx, ty + 0.85 * sc, tz);
    _dummy.rotation.set(0, rand() * Math.PI, 0);
    _dummy.scale.set(sc, sc, sc);
    _dummy.updateMatrix();
    trunkInst.setMatrixAt(placed, _dummy.matrix);

    _dummy.position.set(tx, ty + 3.1 * sc, tz);
    _dummy.scale.set(sc, sc * (0.9 + rand() * 0.3), sc);
    _dummy.updateMatrix();
    coneInst.setMatrixAt(placed, _dummy.matrix);
    _col.setHex(pinePalette[Math.floor(rand() * pinePalette.length)]);
    coneInst.setColorAt(placed, _col);
    placed++;
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  coneInst.instanceMatrix.needsUpdate = true;
  if (coneInst.instanceColor) coneInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  coneInst.computeBoundingSphere();
  world.add(trunkInst);
  world.add(coneInst);

  // Cute instanced wildflowers dotting the sunny lawn
  const flowerCount = 150;
  const flowerGeo = new THREE.IcosahedronGeometry(0.11, 0);
  const stemGeo = new THREE.CylinderGeometry(0.018, 0.022, 0.28, 4);
  const flowerInst = new THREE.InstancedMesh(flowerGeo, lowPolyMat(0xffffff, 0.72), flowerCount);
  const stemInst = new THREE.InstancedMesh(stemGeo, M.leafA, flowerCount);
  let fPlaced = 0;
  for (let i = 0; i < 400 && fPlaced < flowerCount; i++) {
    const fx = (rand() - 0.5) * 39;
    const fz = (rand() - 0.5) * 39;
    // Skip inside house footprint, path center, generator pad, or pond
    if (Math.abs(fx) < 8.4 && Math.abs(fz) < 8.6) continue;
    if (fx > 7.4 && fx < 10.5 && fz > 0.6 && fz < 3.8) continue;
    if (Math.abs(fx) < 2.2 && fz > 6) continue;
    if (Math.hypot((fx - POND.cx) / (POND.rx + 0.9), (fz - POND.cz) / (POND.rz + 0.9)) < 1) continue;
    const fy0 = Math.max(0, groundHeightAt(fx, fz));
    const sc = 0.8 + rand() * 0.6;
    _dummy.position.set(fx, fy0 + 0.14 * sc, fz);
    _dummy.rotation.set(0, rand() * Math.PI, 0);
    _dummy.scale.setScalar(sc);
    _dummy.updateMatrix();
    stemInst.setMatrixAt(fPlaced, _dummy.matrix);
    _dummy.position.set(fx, fy0 + 0.29 * sc, fz);
    _dummy.updateMatrix();
    flowerInst.setMatrixAt(fPlaced, _dummy.matrix);
    _col.setHex(flowerColors[Math.floor(rand() * flowerColors.length)]);
    flowerInst.setColorAt(fPlaced, _col);
    fPlaced++;
  }
  stemInst.instanceMatrix.needsUpdate = true;
  flowerInst.instanceMatrix.needsUpdate = true;
  if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
  stemInst.count = fPlaced;
  flowerInst.count = fPlaced;
  stemInst.computeBoundingSphere();
  flowerInst.computeBoundingSphere();
  world.add(stemInst);
  world.add(flowerInst);

  // Drifting low-poly clouds
  const clouds = [];
  for (let i = 0; i < 10; i++) {
    const c = new THREE.Group();
    addIco(c, 0, 0, 0, 2.2 + rand() * 1.1, 0, M.cloud, 1.5, 0.72, 1.0);
    addIco(c, 2.1, -0.35, 0.3, 1.5, 0, M.cloud, 1.3, 0.68, 0.95);
    addIco(c, -2.0, -0.28, -0.2, 1.6, 0, M.cloud, 1.25, 0.65, 0.9);
    const angle = (i / 10) * Math.PI * 2;
    const dist = 26 + rand() * 28;
    c.position.set(Math.cos(angle) * dist, 16 + rand() * 7, Math.sin(angle) * dist);
    world.add(c);
    clouds.push({ group: c, speed: 0.45 + rand() * 0.55 });
  }

  function updateAnimations(dt, elapsed) {
    // Windmill rotor spin
    windmillBlades.rotation.z -= dt * 0.55;

    // Gentle low-poly flame flicker
    const flicker = 0.92 + Math.sin(elapsed * 11) * 0.08 + Math.cos(elapsed * 17) * 0.05;
    flameOuter.scale.set(1, flicker, 1);
    flameInner.scale.set(1, 0.95 + Math.sin(elapsed * 14 + 1) * 0.12, 1);

    // Pond duck glides in a calm loop
    const da = elapsed * 0.34;
    duck.position.set(POND.cx + Math.cos(da) * 1.9, -0.02 + Math.sin(elapsed * 3) * 0.015, POND.cz - 2.3 + Math.sin(da) * 1.0);
    duck.rotation.y = -da - Math.PI / 2;

    // Chimney smoke puffs drift upward & curl
    for (const s of smokePuffs) {
      const t = (elapsed * 0.24 + s.phase) % 1;
      s.mesh.position.set(chimX + Math.sin(t * 4) * 0.35 + t * 1.1, roofBaseY + 4.4 + t * 3.8, chimZ + Math.cos(t * 3) * 0.22);
      const sc = 0.65 + t * 1.25;
      s.mesh.scale.setScalar(sc * (1 - Math.max(0, (t - 0.7) / 0.3)));
    }

    // Drifting clouds
    for (const c of clouds) {
      c.group.position.x += c.speed * dt;
      if (c.group.position.x > 65) c.group.position.x = -65;
    }

    // Doors smooth damping
    for (const d of doorObjects) {
      d.pivot.rotation.y = THREE.MathUtils.damp(d.pivot.rotation.y, d.targetAngle, 7.5, dt);
    }

    // Microwave interior turntable & glow while running
    if (microState === 'running') {
      microFood.rotation.y += dt * 2.8;
      microWindowMat.emissiveIntensity = 0.85 + Math.sin(elapsed * 14) * 0.12;
    } else if (microState === 'done') {
      microWindowMat.emissiveIntensity = 0.25;
    } else {
      microWindowMat.emissiveIntensity = 0;
    }

    // AC louver flap & cool air ribbons
    const louverTarget = acOn ? 0.85 : 0.0;
    acLouver.rotation.x = THREE.MathUtils.damp(acLouver.rotation.x, louverTarget, 6.5, dt);
    for (const b of acBreeze) {
      b.mesh.visible = acOn;
      if (acOn) {
        const t = (elapsed * 0.95 + b.phase) % 1;
        b.mesh.position.set(b.mesh.position.x, -0.2 - t * 0.55, 0.26 + t * 1.15);
        b.mesh.scale.setScalar(0.8 + t * 0.45);
      }
    }

    // Generator subtle running exhaust puff & beacon pulse
    const pulse = 0.45 + Math.sin(elapsed * 3.2) * 0.25;
    genRingMat.opacity = genChecked ? 0.22 : pulse;
    genLedMat.color.setHex(Math.sin(elapsed * 5) > -0.2 ? 0x6ea66d : 0x456b44);
    for (const p of genPuffs) {
      const t = (elapsed * 0.65 + p.phase) % 1;
      p.mesh.position.set(-0.25 + t * 0.22, 1.48 + t * 0.95, -0.45);
      const sc = 0.5 + t * 0.95;
      p.mesh.scale.setScalar(sc * (1 - Math.max(0, (t - 0.65) / 0.35)));
    }

    // Mother & Father animation loops: seated discussing, walking, or standing idle
    for (const [idx, npc] of [mother, father].entries()) {
      if (!npc.root.visible) continue;
      if (parentsMode === 'sitting') {
        const talkPhase = elapsed * (idx === 0 ? 2.8 : 2.35) + idx * 1.9;
        // Legs bent comfortably 90° forward on sofa cushion, calves down toward rug
        npc.leftLeg.rotation.x = -Math.PI * 0.48;
        npc.rightLeg.rotation.x = -Math.PI * 0.48;
        npc.leftKnee.rotation.x = Math.PI * 0.48;
        npc.rightKnee.rotation.x = Math.PI * 0.48;
        if (npc.skirt) {
          npc.skirt.rotation.x = -0.78;
          npc.skirt.position.set(0, 0.75 * npc.heightScale, 0.14);
        }
        // Subtle discussing gestures & nods toward each other
        const inward = idx === 0 ? 0.34 : -0.34;
        npc.head.rotation.y = inward + Math.sin(talkPhase * 0.7) * 0.11;
        npc.head.rotation.x = Math.sin(talkPhase * 1.45) * 0.075;
        const turnBoost = Math.max(0, Math.sin(talkPhase * 0.85));
        npc.leftArm.rotation.x = -0.34 - turnBoost * (idx === 0 ? 0.24 : 0.1) + Math.sin(talkPhase * 1.8) * 0.06;
        npc.rightArm.rotation.x = -0.34 - turnBoost * (idx === 1 ? 0.24 : 0.1) + Math.cos(talkPhase * 1.6) * 0.06;
        npc.leftArm.rotation.z = -0.12 - turnBoost * 0.05;
        npc.rightArm.rotation.z = 0.12 + turnBoost * 0.05;
      } else if (parentsMode === 'walking') {
        const phase = elapsed * 8.5 + idx * 0.9;
        const swing = Math.sin(phase) * 0.42;
        npc.leftLeg.rotation.x = swing;
        npc.rightLeg.rotation.x = -swing;
        npc.leftKnee.rotation.x = Math.max(0, swing * 0.45);
        npc.rightKnee.rotation.x = Math.max(0, -swing * 0.45);
        if (npc.skirt) {
          npc.skirt.rotation.x = 0;
          npc.skirt.position.set(0, 0.72 * npc.heightScale, 0);
        }
        npc.head.rotation.y = THREE.MathUtils.damp(npc.head.rotation.y, 0, 8, dt);
        npc.head.rotation.x = THREE.MathUtils.damp(npc.head.rotation.x, 0, 8, dt);
        npc.leftArm.rotation.x = npc.bagSide < 0 ? swing * 0.18 : -swing * 0.42;
        npc.rightArm.rotation.x = npc.bagSide > 0 ? swing * 0.18 : swing * 0.42;
        npc.leftArm.rotation.z = -0.1;
        npc.rightArm.rotation.z = 0.1;
      } else {
        npc.leftLeg.rotation.x = THREE.MathUtils.damp(npc.leftLeg.rotation.x, 0, 8, dt);
        npc.rightLeg.rotation.x = THREE.MathUtils.damp(npc.rightLeg.rotation.x, 0, 8, dt);
        npc.leftKnee.rotation.x = THREE.MathUtils.damp(npc.leftKnee.rotation.x, 0, 8, dt);
        npc.rightKnee.rotation.x = THREE.MathUtils.damp(npc.rightKnee.rotation.x, 0, 8, dt);
        if (npc.skirt) {
          npc.skirt.rotation.x = THREE.MathUtils.damp(npc.skirt.rotation.x, 0, 8, dt);
          npc.skirt.position.set(0, 0.72 * npc.heightScale, 0);
        }
        npc.head.rotation.y = THREE.MathUtils.damp(npc.head.rotation.y, idx === 0 ? 0.14 : -0.14, 6, dt);
        npc.head.rotation.x = THREE.MathUtils.damp(npc.head.rotation.x, 0, 6, dt);
        npc.leftArm.rotation.x = THREE.MathUtils.damp(npc.leftArm.rotation.x, Math.sin(elapsed * 1.4 + idx) * 0.03, 6, dt);
        npc.rightArm.rotation.x = THREE.MathUtils.damp(npc.rightArm.rotation.x, -Math.sin(elapsed * 1.4 + idx) * 0.03, 6, dt);
        npc.leftArm.rotation.z = THREE.MathUtils.damp(npc.leftArm.rotation.z, -0.1, 6, dt);
        npc.rightArm.rotation.z = THREE.MathUtils.damp(npc.rightArm.rotation.z, 0.1, 6, dt);
      }
    }

    // TV broadcast animation & warm ambient screen glow when turned on
    if (tvOn) {
      tvShowGroup.visible = true;
      const calm = 0.72 + Math.sin(elapsed * 2.1) * 0.14 + Math.cos(elapsed * 0.85) * 0.08;
      tvScreenMat.emissiveIntensity = calm;
      tvLight.intensity = 2.6 + Math.sin(elapsed * 1.9) * 0.45;
      tvMover.position.x = Math.sin(elapsed * 0.75) * 0.36;
      tvSunDot.position.y = 0.13 + Math.sin(elapsed * 1.1) * 0.05;
      const hueShift = (Math.sin(elapsed * 0.45) + 1) * 0.5;
      tvScreenMat.emissive.setRGB(
        0.38 + hueShift * 0.22,
        0.58 + (1 - hueShift) * 0.18,
        0.78 + hueShift * 0.12
      );
      tvLight.color.copy(tvScreenMat.emissive);
    } else {
      tvShowGroup.visible = false;
      tvScreenMat.emissiveIntensity = 0;
      tvLight.intensity = 0;
    }

    // Soft steam curls rising from warm dinner bowl while seated eating
    if (sofaBowl.visible) {
      for (const s of bowlSteam) {
        const t = (elapsed * 0.48 + s.phase) % 1;
        s.mesh.position.set(
          Math.sin(t * 5.2 + s.phase * 6) * 0.045,
          0.08 + t * 0.26,
          Math.cos(t * 4.1 + s.phase * 5) * 0.03
        );
        const sc = 0.65 + t * 0.9;
        s.mesh.scale.setScalar(sc * (1 - Math.max(0, (t - 0.6) / 0.4)));
      }
    }

    // Subtle twinkling stars in evening/night sky
    if (nightStars.visible) {
      starMat.opacity = 0.72 + Math.sin(elapsed * 1.1) * 0.16;
    }

    // Subtle eerie cellar light hum when basement is lit
    if (basementLightEnabled) {
      const flicker = Math.sin(elapsed * 6.4) * 0.42 + Math.cos(elapsed * 15.2) * 0.18;
      basementLight.intensity = 5.4 + flicker;
      basementDeepLight.intensity = 10.6 + flicker * 0.8;
      basementBulbMat.emissiveIntensity = 1.45 + flicker * 0.2;
    }
  }

  // Night sky stars (hidden until evening transition)
  const starRng = mulberry32(44201);
  const starCount = 140;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = starRng() * Math.PI * 2;
    const elev = 0.18 + starRng() * 0.92;
    const rad = 64 + starRng() * 20;
    starPos[i * 3] = Math.cos(theta) * Math.cos(elev) * rad;
    starPos[i * 3 + 1] = 16 + Math.sin(elev) * rad * 0.78;
    starPos[i * 3 + 2] = Math.sin(theta) * Math.cos(elev) * rad;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xeef2ff,
    size: 0.75,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    fog: false,
  });
  const nightStars = new THREE.Points(starGeo, starMat);
  nightStars.visible = false;
  world.add(nightStars);

  // =========================================================================
  // 5b. SMALL LOW-POLY HOTEL ROOM (Separate cutaway scene at HOTEL_ORIGIN)
  // =========================================================================
  const hotelGroup = new THREE.Group();
  hotelGroup.position.set(HOTEL_ORIGIN.x, HOTEL_ORIGIN.y, HOTEL_ORIGIN.z);
  hotelGroup.visible = false;
  world.add(hotelGroup);

  const hotelWallMat = lowPolyMat(0x524c44, 0.92);
  const hotelWallDarkMat = lowPolyMat(0x3f3a34, 0.94);
  const hotelTrimMat = lowPolyMat(0x2e241d, 0.88);
  const hotelCarpetMat = lowPolyMat(0x473a38, 0.96);
  const hotelRunnerMat = lowPolyMat(0x61463e, 0.95);
  const hotelCeilingMat = lowPolyMat(0x363331, 0.95);
  const hotelBlanketMat = lowPolyMat(0x5f6b70, 0.92);
  const hotelSheetMat = lowPolyMat(0xcac2b4, 0.9);
  const hotelDoorMat = lowPolyMat(0x4d3426, 0.82);
  const hotelLampShadeMat = new THREE.MeshStandardMaterial({
    color: 0xf2d19e,
    emissive: 0xffaa52,
    emissiveIntensity: 1.05,
    roughness: 0.75,
    flatShading: true,
  });

  // Room shell (7.6m wide x 7.2m deep x 3.1m tall)
  addBox(hotelGroup, 0, -0.05, 0, 7.6, 0.1, 7.2, hotelCarpetMat, { cast: false });
  addBox(hotelGroup, 0.55, 0.01, 0.65, 2.2, 0.02, 3.8, hotelRunnerMat, { cast: false });
  addBox(hotelGroup, 0, 3.15, 0, 7.8, 0.1, 7.4, hotelCeilingMat, { cast: false });
  // Walls
  addBox(hotelGroup, 0, 1.55, -3.55, 7.6, 3.1, 0.18, hotelWallMat, { cast: false }); // back (north)
  addBox(hotelGroup, 0, 1.55, 3.55, 7.6, 3.1, 0.18, hotelWallDarkMat, { cast: false }); // front (south behind cam)
  addBox(hotelGroup, -3.75, 1.55, 0, 0.18, 3.1, 7.2, hotelWallDarkMat, { cast: false }); // west (bed wall)
  addBox(hotelGroup, 3.75, 1.55, 0, 0.18, 3.1, 7.2, hotelWallMat, { cast: false }); // east (door wall)
  // Dark wood baseboards
  addBox(hotelGroup, 0, 0.09, -3.44, 7.4, 0.18, 0.06, hotelTrimMat, { cast: false });
  addBox(hotelGroup, -3.64, 0.09, 0, 0.06, 0.18, 7.0, hotelTrimMat, { cast: false });
  addBox(hotelGroup, 3.64, 0.09, 0, 0.06, 0.18, 7.0, hotelTrimMat, { cast: false });

  // Motel Bed against west wall
  const hBed = new THREE.Group();
  hBed.position.set(-2.05, 0, -1.25);
  addBox(hBed, -1.48, 0.62, 0, 0.14, 1.24, 1.92, hotelTrimMat); // headboard
  addBox(hBed, 0, 0.24, 0, 2.86, 0.34, 1.88, hotelTrimMat); // frame
  addBox(hBed, 0.02, 0.49, 0, 2.74, 0.24, 1.76, hotelSheetMat); // mattress
  addBox(hBed, 0.48, 0.56, 0, 1.92, 0.19, 1.84, hotelBlanketMat); // blanket
  addBox(hBed, -1.04, 0.68, -0.42, 0.54, 0.16, 0.68, hotelSheetMat, { rz: -0.06 }); // pillow 1
  addBox(hBed, -1.04, 0.68, 0.42, 0.54, 0.16, 0.68, hotelSheetMat, { rz: 0.04 }); // pillow 2
  hotelGroup.add(hBed);

  // Crooked framed painting above bed
  const hArt = new THREE.Group();
  hArt.position.set(-3.63, 1.88, -1.2);
  hArt.rotation.y = Math.PI / 2;
  hArt.rotation.z = 0.085;
  addBox(hArt, 0, 0, 0, 1.32, 0.86, 0.05, hotelTrimMat, { cast: false });
  addBox(hArt, 0, 0, 0.02, 1.14, 0.68, 0.02, lowPolyMat(0x2d3538, 0.9), { cast: false });
  addBox(hArt, -0.15, -0.06, 0.032, 0.46, 0.28, 0.01, lowPolyMat(0x6e4a44, 0.9), { cast: false });
  hotelGroup.add(hArt);

  // Nightstand + warm amber bedside lamp beside bed
  const hNight = new THREE.Group();
  hNight.position.set(-2.95, 0, -2.72);
  addBox(hNight, 0, 0.3, 0, 0.68, 0.6, 0.56, hotelTrimMat);
  addBox(hNight, 0, 0.32, 0.29, 0.56, 0.16, 0.03, hotelDoorMat);
  addCyl(hNight, 0, 0.66, 0, 0.1, 0.14, 0.12, 7, M.brass);
  addCyl(hNight, 0, 0.85, 0, 0.035, 0.04, 0.28, 6, M.brass);
  addCyl(hNight, 0, 1.06, 0, 0.16, 0.24, 0.28, 8, hotelLampShadeMat);
  hotelGroup.add(hNight);

  const hotelLampLight = new THREE.PointLight(0xffb569, 6.4, 12.5, 1.65);
  hotelLampLight.position.set(-2.85, 1.35, -2.6);
  hotelGroup.add(hotelLampLight);

  // Subtle cool moonlight fill from back window
  const hotelWindowLight = new THREE.PointLight(0x526b8c, 2.2, 9.5, 1.9);
  hotelWindowLight.position.set(1.1, 1.85, -2.85);
  hotelGroup.add(hotelWindowLight);

  // Night window with dark sky & muted curtains on back wall
  const hWin = new THREE.Group();
  hWin.position.set(1.05, 1.65, -3.44);
  addBox(hWin, 0, 0, 0, 1.9, 1.35, 0.08, hotelTrimMat, { cast: false });
  addBox(hWin, 0, 0, 0.02, 1.68, 1.15, 0.04, new THREE.MeshBasicMaterial({ color: 0x0f1622 }), { cast: false });
  addBox(hWin, 0, 0, 0.05, 0.05, 1.18, 0.03, hotelTrimMat, { cast: false });
  addBox(hWin, -0.92, -0.05, 0.12, 0.34, 1.65, 0.1, lowPolyMat(0x3a2f2e, 0.94), { cast: false });
  addBox(hWin, 0.92, -0.05, 0.12, 0.34, 1.65, 0.1, lowPolyMat(0x3a2f2e, 0.94), { cast: false });
  hotelGroup.add(hWin);

  // Closed motel door on east wall
  const hDoor = new THREE.Group();
  hDoor.position.set(3.64, 0, 0.25);
  hDoor.rotation.y = -Math.PI / 2;
  addBox(hDoor, 0, 1.12, 0, 1.06, 2.24, 0.08, hotelTrimMat, { cast: false });
  addBox(hDoor, 0, 1.1, 0.03, 0.92, 2.16, 0.06, hotelDoorMat, { cast: false });
  addBox(hDoor, 0.33, 1.02, 0.08, 0.065, 0.065, 0.08, M.brass, { cast: false });
  addBox(hDoor, 0, 1.64, 0.07, 0.22, 0.1, 0.02, M.brass, { cast: false }); // room number plaque
  hotelGroup.add(hDoor);

  // Travel suitcase beside bed foot (clear of Mother's feet)
  addBox(hotelGroup, -2.25, 0.22, 0.45, 0.6, 0.42, 0.24, M.doorWood, { ry: 0.24 });
  addBox(hotelGroup, -2.25, 0.46, 0.45, 0.2, 0.05, 0.05, M.brass, { ry: 0.24 });

  // Hotel Mother & Father clones (same upgraded sculpted look, zero interference with cottage NPCs)
  const hotelMother = makeLowPolyParent({
    skinMat,
    blushMat,
    hairMat: motherHair,
    eyeMat,
    scleraMat,
    irisMat: motherIrisMat,
    topMat: M.coral,
    accentMat: M.creamFabric,
    innerMat: M.trim,
    pantsMat: M.shutter,
    shoeMat: M.darkWood,
    bagMat: M.sunYellow,
    trimMat: M.darkWood,
    brassMat: M.brass,
    heightScale: 0.96,
    style: 'mother',
    bagSide: 1,
  });
  const hotelFather = makeLowPolyParent({
    skinMat,
    blushMat,
    hairMat: fatherHair,
    eyeMat,
    scleraMat,
    irisMat: fatherIrisMat,
    topMat: M.shutter,
    accentMat: M.doorBluePanel,
    innerMat: M.trim,
    pantsMat: M.foundation,
    shoeMat: M.darkWood,
    bagMat: M.doorWood,
    trimMat: M.black,
    brassMat: M.brass,
    heightScale: 1.04,
    style: 'father',
    bagSide: -1,
  });
  hotelMother.bag.visible = false;
  hotelFather.bag.visible = false;
  hotelMother.root.position.set(-0.92, 0, -0.35);
  hotelMother.root.rotation.y = Math.PI * 0.42; // facing toward Father near door
  hotelFather.root.position.set(2.8, 0, 0.22);
  hotelFather.root.rotation.y = -Math.PI * 0.46; // facing Mother near bed
  hotelGroup.add(hotelMother.root);
  hotelGroup.add(hotelFather.root);

  function updateHotelScene({ fatherWalkT = 0, twitchAmount = 0, elapsed: t = 0 } = {}) {
    const wt = Math.max(0, Math.min(1, fatherWalkT));
    const smooth = wt * wt * (3 - 2 * wt);
    const fx = 2.8 + (0.68 - 2.8) * smooth;
    const fz = 0.22 + (-0.28 - 0.22) * smooth;
    hotelFather.root.position.set(fx, 0, fz);
    hotelFather.root.rotation.y = -Math.PI * 0.46 + (Math.PI * 0.04) * smooth;

    // Subtle walk stride while Father walks from door toward Mother
    if (wt > 0.02 && wt < 0.98) {
      const swing = Math.sin(t * 7.2) * 0.34;
      hotelFather.leftLeg.rotation.x = swing;
      hotelFather.rightLeg.rotation.x = -swing;
      hotelFather.leftKnee.rotation.x = Math.max(0, swing * 0.4);
      hotelFather.rightKnee.rotation.x = Math.max(0, -swing * 0.4);
      hotelFather.leftArm.rotation.x = -swing * 0.28;
      hotelFather.rightArm.rotation.x = swing * 0.28;
    } else {
      hotelFather.leftLeg.rotation.x = 0;
      hotelFather.rightLeg.rotation.x = 0;
      hotelFather.leftKnee.rotation.x = 0;
      hotelFather.rightKnee.rotation.x = 0;
      hotelFather.leftArm.rotation.x = 0;
      hotelFather.rightArm.rotation.x = 0;
    }

    // Subtle tense breathing on Mother
    hotelMother.head.rotation.x = Math.sin(t * 1.4) * 0.025;
    hotelMother.head.rotation.y = 0.14 + Math.sin(t * 0.85) * 0.05;
    hotelMother.leftArm.rotation.x = -0.1 + Math.sin(t * 1.1) * 0.02;
    hotelMother.rightArm.rotation.x = -0.12 - Math.sin(t * 1.1) * 0.02;

    // Sharp eerie neck/head twitch on Father when triggered ("dont ! say that WORD ! , BUT YEA")
    if (twitchAmount > 0.01) {
      const snapA = Math.sin(t * 28.0) > 0.15 ? 1 : -0.65;
      const snapB = Math.cos(t * 19.0) > 0.2 ? 1 : -0.5;
      hotelFather.head.rotation.z = snapA * 0.44 * twitchAmount;
      hotelFather.head.rotation.y = snapB * 0.38 * twitchAmount;
      hotelFather.head.rotation.x = -0.16 * twitchAmount;
      hotelFather.leftArm.rotation.z = -0.18 * twitchAmount;
      hotelFather.rightArm.rotation.z = 0.18 * twitchAmount;
    } else {
      hotelFather.head.rotation.z = 0;
      hotelFather.head.rotation.y = Math.sin(t * 0.9) * 0.06;
      hotelFather.head.rotation.x = 0.04;
      hotelFather.leftArm.rotation.z = -0.09;
      hotelFather.rightArm.rotation.z = 0.09;
    }

    // Warm subtle lamp hum
    hotelLampLight.intensity = 6.2 + Math.sin(t * 2.3) * 0.28;
  }

  // Snapshot all house walls, doors, trim, roof, furniture & appliances for the liminal house-collision glitch.
  // Keeps a clear viewing bubble around the player camera so walls/appliances visibly collide into neighbors without blocking the lens!
  const glitchRand = mulberry32(99107);
  const glitchTargets = [];
  for (const child of houseGroup.children) {
    if (floorKeep.has(child)) continue;
    // Skip porch & back deck ground slabs so player feet stay grounded visually
    if (child.isMesh && child.position.y < fy * 0.75) continue;

    const isCeilingOrRoof = child.position.y >= fy + wh - 0.15;
    const isDoorPivot = doorObjects.some((d) => d.pivot === child);
    const isExteriorWindow =
      child.isGroup &&
      !isDoorPivot &&
      (Math.abs(child.position.x) > 6.85 || Math.abs(child.position.z) > 4.85);
    const isFurnitureOrAppliance =
      (child.isGroup && !isDoorPivot && !isExteriorWindow) ||
      (child.isMesh &&
        !isCeilingOrRoof &&
        child.position.y < fy + 2.1 &&
        child.position.y > fy + 0.12 &&
        Math.abs(child.position.x) > 2.2 &&
        Math.abs(child.position.x) < 6.8 &&
        Math.abs(child.position.z) < 4.8);

    // Measure local horizontal span so wide slabs/ceiling never sweep down through the camera lens
    let halfW = 0.6;
    let halfD = 0.6;
    if (child.isMesh && child.geometry) {
      child.geometry.computeBoundingBox();
      const bb = child.geometry.boundingBox;
      if (bb) {
        halfW = Math.max(0.25, (bb.max.x - bb.min.x) * 0.5);
        halfD = Math.max(0.25, (bb.max.z - bb.min.z) * 0.5);
      }
    }
    const maxSpan = Math.max(halfW, halfD);
    const isHugeSlab = maxSpan >= 3.2;

    let dx = 0;
    let dy = 0;
    let dz = 0;
    let rx = 0;
    let ry = 0;
    let rz = 0;
    let sx = 0;
    let sy = 0;
    let sz = 0;

    if (isCeilingOrRoof) {
      // Beams skew wildly overhead; giant roof/ceiling sheet stays elevated & cracks slightly open
      dx = (glitchRand() - 0.5) * (isHugeSlab ? 1.1 : 2.2);
      dy = isHugeSlab ? 0.18 + glitchRand() * 0.35 : -0.18 + glitchRand() * 0.35;
      dz = (glitchRand() - 0.5) * (isHugeSlab ? 0.9 : 1.8);
      rx = (glitchRand() - 0.5) * (isHugeSlab ? 0.05 : 0.24);
      ry = (glitchRand() - 0.5) * (isHugeSlab ? 0.06 : 0.22);
      rz = (glitchRand() - 0.5) * (isHugeSlab ? 0.05 : 0.28);
      sx = (glitchRand() - 0.35) * (isHugeSlab ? 0.08 : 0.32);
      sy = (glitchRand() - 0.35) * 0.18;
      sz = (glitchRand() - 0.35) * (isHugeSlab ? 0.08 : 0.3);
    } else if (isFurnitureOrAppliance || isDoorPivot) {
      // Violently slam furniture, doors, TV, fridge, counters, shelves & appliances into each other!
      dx = (glitchRand() - 0.5) * 2.1;
      dz = (glitchRand() - 0.5) * 1.9;
      dy = (glitchRand() - 0.3) * 0.65;
      rx = (glitchRand() - 0.5) * 0.68;
      ry = (glitchRand() - 0.5) * 1.08;
      rz = (glitchRand() - 0.5) * 0.64;
      sx = (glitchRand() - 0.25) * 0.42;
      sy = (glitchRand() - 0.3) * 0.38;
      sz = (glitchRand() - 0.25) * 0.42;
    } else {
      // Exterior walls, windows & hallway trim: crack open & skew dramatically without crossing the lens
      const outX = Math.sign(child.position.x || (glitchRand() > 0.5 ? 1 : -1));
      const outZ = Math.sign(child.position.z || (glitchRand() > 0.5 ? 1 : -1));
      dx = outX * (isHugeSlab ? 1.1 : 0.45) + (glitchRand() - 0.5) * 0.75;
      dz = outZ * (isHugeSlab ? 0.85 : 0.35) + (glitchRand() - 0.5) * 0.75;
      dy = (glitchRand() - 0.45) * 0.48;
      rx = (glitchRand() - 0.5) * (isHugeSlab ? 0.12 : 0.3);
      ry = (glitchRand() - 0.5) * (isHugeSlab ? 0.1 : 0.28);
      rz = (glitchRand() - 0.5) * (isHugeSlab ? 0.12 : 0.3);
      sx = (glitchRand() - 0.3) * (isHugeSlab ? 0.14 : 0.28);
      sy = (glitchRand() - 0.32) * 0.24;
      sz = (glitchRand() - 0.3) * (isHugeSlab ? 0.14 : 0.28);
    }

    glitchTargets.push({
      obj: child,
      pos0: child.position.clone(),
      rot0: child.rotation.clone(),
      scale0: child.scale.clone(),
      dx,
      dy,
      dz,
      rx,
      ry,
      rz,
      sx,
      sy,
      sz,
      phase: glitchRand() * Math.PI * 2,
      isWall: !isCeilingOrRoof,
      isCeilingOrRoof,
      isHugeSlab,
      halfW,
      halfD,
    });
  }

  let glitchActive = false;
  function setGlitchAmount(intensity, timeSec, tickPulse = 0, viewX = 0, viewZ = 2.65) {
    if (intensity <= 0.001) {
      if (glitchActive) resetGlitch();
      return;
    }
    glitchActive = true;
    const snap = 1 + tickPulse * 0.34;
    for (let i = 0; i < glitchTargets.length; i++) {
      const g = glitchTargets[i];
      const wobble = Math.sin(timeSec * 3.1 + g.phase) * 0.24;
      const amt = intensity * (0.86 + Math.abs(wobble) * 0.4) * snap;
      let tx = g.pos0.x + g.dx * amt;
      let ty = g.pos0.y + g.dy * amt * 0.72;
      let tz = g.pos0.z + g.dz * amt;

      if (g.isCeilingOrRoof) {
        ty = Math.max(g.isHugeSlab ? fy + wh + 0.05 : fy + wh - 0.48, ty);
      } else {
        ty = Math.max(fy * 0.15, ty);
      }

      // Keep hallway camera lens completely unobstructed by ANY wall, window, or furniture center
      if (!g.isCeilingOrRoof && !g.isHugeSlab) {
        const vx = tx - viewX;
        const vz = tz - viewZ;
        const dist = Math.hypot(vx, vz);
        if (dist < 2.25) {
          const push = (2.25 - dist) * intensity;
          tx += (dist > 0.01 ? vx / dist : Math.sign(g.pos0.x - viewX || 1)) * push;
          tz += (dist > 0.01 ? vz / dist : 0) * push;
        }
      }

      g.obj.position.set(tx, ty, tz);
      g.obj.rotation.set(
        g.rot0.x + g.rx * intensity * (1 + wobble * 0.35 + tickPulse * 0.24),
        g.rot0.y + g.ry * intensity * (1 - wobble * 0.3),
        g.rot0.z + g.rz * intensity * (1 + tickPulse * 0.32)
      );
      g.obj.scale.set(
        Math.max(0.45, g.scale0.x * (1 + g.sx * intensity * snap)),
        Math.max(0.45, g.scale0.y * (1 + g.sy * intensity)),
        Math.max(0.45, g.scale0.z * (1 + g.sz * intensity * snap))
      );
    }
  }

  function resetGlitch() {
    glitchActive = false;
    for (let i = 0; i < glitchTargets.length; i++) {
      const g = glitchTargets[i];
      g.obj.position.copy(g.pos0);
      g.obj.rotation.copy(g.rot0);
      g.obj.scale.copy(g.scale0);
    }
  }

  // Ensure every mesh participates in Three.js hardware frustum culling
  world.traverse((obj) => {
    if (obj.isMesh || obj.isInstancedMesh) {
      obj.frustumCulled = true;
    }
  });

  // Precomputed bounding spheres for fast zero-GC camera frustum + distance culling
  const cullEntries = [
    { obj: pondWater, sphere: new THREE.Sphere(new THREE.Vector3(POND.cx, 0, POND.cz), 6.2), maxDist: 44 },
    { obj: duck, sphere: new THREE.Sphere(new THREE.Vector3(POND.cx, 0.2, POND.cz - 2.3), 2.8), maxDist: 38 },
    { obj: patio, sphere: new THREE.Sphere(new THREE.Vector3(12.2, 1.2, -7.2), 3.8), maxDist: 42 },
    { obj: fire, sphere: new THREE.Sphere(new THREE.Vector3(-7.5, 0.6, -13.5), 3.6), maxDist: 44 },
    { obj: windmill, sphere: new THREE.Sphere(new THREE.Vector3(wx, wy + 3.5, wz), 6.2), maxDist: 65 },
    { obj: mailbox, sphere: new THREE.Sphere(new THREE.Vector3(2.9, 0.8, 14.2), 1.6), maxDist: 38 },
    { obj: genGroup, sphere: new THREE.Sphere(new THREE.Vector3(genPos.x, 0.9, genPos.z), 2.6), maxDist: 44 },
    { obj: stemInst, sphere: new THREE.Sphere(new THREE.Vector3(0, 0.2, 0), 28), maxDist: 34, indoorTight: true },
    { obj: flowerInst, sphere: new THREE.Sphere(new THREE.Vector3(0, 0.35, 0), 28), maxDist: 34, indoorTight: true },
    { obj: fenceInst, sphere: new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 32), maxDist: 64 },
    { obj: trunkInst, sphere: new THREE.Sphere(new THREE.Vector3(0, 1.5, 0), 66), maxDist: 80 },
    { obj: coneInst, sphere: new THREE.Sphere(new THREE.Vector3(0, 3.2, 0), 66), maxDist: 80 },
    ...heroTreeObjects.map((t) => ({ obj: t.obj, sphere: t.sphere, maxDist: 56 })),
    ...clouds.map((c) => ({ obj: c.group, sphere: new THREE.Sphere(c.group.position, 4.8), maxDist: 92, dynamic: true })),
  ];

  // Small indoor decorative groups culled when camera is far outdoors away from the house
  const indoorCullGroups = [sofa, ctable, livingArt, tv, shelf, fLamp, dining, bed, bedChair, night, ward, art, tub, vanity, toilet];
  const _houseCenter = new THREE.Vector3(0, 1.6, 0);

  function updateCulling(frustum, camX, camZ, isGlitching = false) {
    const inside = isInsideHouse(camX, camZ);
    const houseDist = Math.hypot(camX - _houseCenter.x, camZ - _houseCenter.z);

    // Outdoor prop & instanced cluster culling via camera frustum + distance
    for (let i = 0; i < cullEntries.length; i++) {
      const e = cullEntries[i];
      if (e.dynamic) e.sphere.center.copy(e.obj.position);
      const maxD = e.indoorTight && inside ? 22 : e.maxDist;
      const tooFar = shouldCullByDistance(camX, camZ, e.sphere.center.x, e.sphere.center.z, e.sphere.radius, maxD);
      e.obj.visible = !tooFar && frustum.intersectsSphere(e.sphere);
    }

    // Small interior furniture & basement chamber culled when player is far outside walking the garden
    const showIndoorDetails = inside || isGlitching || houseDist < 19;
    for (let i = 0; i < indoorCullGroups.length; i++) {
      indoorCullGroups[i].visible = showIndoorDetails;
    }
    basementGroup.visible = inside || houseDist < 18;
  }

  let microState = 'idle';
  let acOn = false;
  let genChecked = false;
  let tvOn = false;
  let parentsMode = 'sitting'; // 'sitting' | 'walking' | 'idle'
  let basementLightEnabled = false;

  // Keep hotel lights invisible outside cutaway so WebGL keeps active light count fast
  hotelLampLight.visible = false;
  hotelWindowLight.visible = false;

  return {
    world,
    doors: doorObjects,
    interactables,
    updateAnimations,
    updateCulling,
    setGlitchAmount,
    resetGlitch,
    setMicrowaveState(state) {
      microState = state;
      if (state === 'running') microLedMat.color.setHex(0xd99b43);
      else if (state === 'done') microLedMat.color.setHex(0x6ea66d);
      else microLedMat.color.setHex(0x828781);
    },
    setMicrowaveFoodVisible(visible) {
      microFood.visible = Boolean(visible);
    },
    setTvOn(on) {
      tvOn = Boolean(on);
      if (!tvOn) {
        tvShowGroup.visible = false;
        tvScreenMat.emissiveIntensity = 0;
        tvLight.intensity = 0;
      }
    },
    setSofaBowlVisible(visible) {
      sofaBowl.visible = Boolean(visible);
    },
    setEvening(isEvening) {
      nightStars.visible = Boolean(isEvening);
    },
    setRoomLight(roomId, on) {
      const bulbMat = roomFixtureBulbs[roomId];
      if (bulbMat) {
        bulbMat.emissiveIntensity = on ? 0.95 : 0.04;
        bulbMat.color.setHex(on ? 0xf7edd2 : 0x5c5b57);
      }
      const sw = switchObjects[roomId];
      if (sw) {
        sw.paddle.rotation.x = on ? -0.25 : 0.25;
        sw.ledMat.color.setHex(on ? 0xf0be5c : 0x426652);
      }
    },
    setAllHouseLights(on) {
      for (const sw of LIGHT_SWITCHES) {
        this.setRoomLight(sw.id, on);
      }
    },
    setBasementLightOn(on) {
      basementLightEnabled = Boolean(on);
      basementLight.intensity = basementLightEnabled ? 5.6 : 0.0;
      basementDeepLight.intensity = basementLightEnabled ? 10.8 : 0.0;
      basementBulbMat.emissiveIntensity = basementLightEnabled ? 1.5 : 0.04;
    },
    setDoorImmediate(id, open) {
      const d = doorObjects.find((entry) => entry.id === id);
      if (!d) return;
      d.open = Boolean(open);
      d.targetAngle = d.open ? d.baseAngle + d.openAngle : d.baseAngle;
      d.pivot.rotation.y = d.targetAngle;
    },
    setHotelActive(active) {
      hotelGroup.visible = Boolean(active);
      hotelLampLight.visible = Boolean(active);
      hotelWindowLight.visible = Boolean(active);
      if (active) {
        updateHotelScene({ fatherWalkT: 0, twitchAmount: 0, elapsed: 0 });
      }
    },
    updateHotelScene,
    setAcOn(on) {
      acOn = Boolean(on);
      acLedMat.color.setHex(acOn ? 0x6eaec7 : 0x737873);
    },
    setGeneratorChecked(checked) {
      genChecked = Boolean(checked);
      genRingMat.color.setHex(genChecked ? 0x6ea66d : 0xd4ad53);
    },
    setParentsPose({ motherX, fatherX, z, yaw, mode, walking, visible, showBags = true }) {
      parentsMode = mode || (walking ? 'walking' : 'idle');
      mother.root.visible = visible;
      father.root.visible = visible;
      mother.bag.visible = visible && showBags;
      father.bag.visible = visible && showBags;
      if (visible) {
        if (parentsMode === 'sitting') {
          mother.root.position.set(motherX, PARENTS_SOFA.seatY - 0.78 * mother.heightScale + 0.02, z);
          father.root.position.set(fatherX, PARENTS_SOFA.seatY - 0.78 * father.heightScale + 0.02, z);
          mother.root.rotation.y = PARENTS_SOFA.motherYaw;
          father.root.rotation.y = PARENTS_SOFA.fatherYaw;
        } else {
          mother.root.position.set(motherX, walkableFloorY(motherX, z), z);
          father.root.position.set(fatherX, walkableFloorY(fatherX, z), z);
          mother.root.rotation.y = yaw;
          father.root.rotation.y = yaw;
        }
      }
    },
    resetParents() {
      parentsMode = 'sitting';
      mother.root.visible = true;
      father.root.visible = true;
      mother.bag.visible = false;
      father.bag.visible = false;
      mother.root.position.set(PARENTS_SOFA.motherX, PARENTS_SOFA.seatY - 0.78 * mother.heightScale + 0.02, PARENTS_SOFA.z);
      father.root.position.set(PARENTS_SOFA.fatherX, PARENTS_SOFA.seatY - 0.78 * father.heightScale + 0.02, PARENTS_SOFA.z);
      mother.root.rotation.y = PARENTS_SOFA.motherYaw;
      father.root.rotation.y = PARENTS_SOFA.fatherYaw;
    },
    resetDoors() {
      for (const d of doorObjects) {
        d.open = false;
        d.targetAngle = d.baseAngle;
        d.pivot.rotation.y = d.baseAngle;
      }
    },
  };
}
