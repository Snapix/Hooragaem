import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import './style.css';
import {
  SPAWN,
  EYE_HEIGHT,
  HOUSE,
  HOUSE_ROOMS,
  TASK_LIST,
  INTERACT_TARGETS,
  POND,
  WORLD_BOUNDS,
  resolvePlayerMove,
  walkableFloorY,
  isNearGenerator,
  updateSeenRooms,
  PARENTS_START,
  PARENT_DIALOGUE,
  stepParentsWalk,
  getZoneName,
  formatClock,
} from './game/worldLogic.js';
import { buildLowPolyWorld } from './game/lowPolyWorld.js';
import { SoundEngine } from './game/audio.js';

// Detect software WebGL (headless SwiftShader / llvmpipe) to adjust only rendering cost
const isSoftwareGl = (() => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
})();

// ===========================================================================
// 1. RENDERER, SCENE, ENVIRONMENT & CALM LIGHTING RIG
// ===========================================================================
const mountEl = document.querySelector('#game');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa8c3d1);
scene.fog = new THREE.FogExp2(0xc2d3dc, 0.012);

const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 140);
camera.rotation.order = 'YXZ';

const renderer = new THREE.WebGLRenderer({
  antialias: !isSoftwareGl,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.shadowMap.enabled = !isSoftwareGl;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
mountEl.appendChild(renderer.domElement);

// Soft studio environment reflections
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.22;
pmrem.dispose();

// Slightly subdued afternoon lighting rig (1 shadow caster)
const hemi = new THREE.HemisphereLight(0xb6c9d4, 0x607556, 0.65);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xf2e5ce, 1.48);
sun.position.set(-22, 28, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.near = 2;
sun.shadow.camera.far = 90;
sun.shadow.camera.left = -28;
sun.shadow.camera.right = 28;
sun.shadow.camera.top = 28;
sun.shadow.camera.bottom = -28;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.04;
scene.add(sun);

const rimLight = new THREE.DirectionalLight(0xb8cbd6, 0.3);
rimLight.position.set(24, 16, -22);
scene.add(rimLight);

// Soft warm interior lights
const livingGlow = new THREE.PointLight(0xe8cfa8, 2.2, 12, 2);
livingGlow.position.set(-4.2, HOUSE.floorY + 2.7, 2.5);
scene.add(livingGlow);

const kitchenGlow = new THREE.PointLight(0xede0c2, 2.2, 12, 2);
kitchenGlow.position.set(4.2, HOUSE.floorY + 2.7, 2.5);
scene.add(kitchenGlow);

const backGlow = new THREE.PointLight(0xe6d1b0, 2.0, 13, 2);
backGlow.position.set(0, HOUSE.floorY + 2.7, -2.5);
scene.add(backGlow);

// Portable lantern / flashlight attached to camera
const flashlight = new THREE.SpotLight(0xf0e3c5, 0, 18, Math.PI / 5, 0.55, 1.4);
flashlight.visible = false;
const flashTarget = new THREE.Object3D();
flashTarget.position.set(0, 0, -1);
camera.add(flashlight);
camera.add(flashTarget);
flashlight.target = flashTarget;
scene.add(camera);

// Build low-poly cottage & garden
const world = buildLowPolyWorld(scene);
scene.updateMatrixWorld(true);
const sound = new SoundEngine();

if (!isSoftwareGl) {
  renderer.compile(scene, camera);
}

// ===========================================================================
// 2. GAME STATE & DOM REFS
// ===========================================================================
const elIntro = document.querySelector('#intro');
const elHud = document.querySelector('#hud');
const elPause = document.querySelector('#pause');
const elZone = document.querySelector('#zone-name');
const elClock = document.querySelector('#clock');
const elPrompt = document.querySelector('#prompt');
const elToast = document.querySelector('#toast');
const elMuteWaves = document.querySelector('#mute-waves');
const elMuteSlash = document.querySelector('#mute-slash');
const elPauseZone = document.querySelector('#pause-zone');
const elPauseTime = document.querySelector('#pause-time');
const elPauseTasks = document.querySelector('#pause-tasks');
const elTaskProgress = document.querySelector('#task-progress');
const elRoomsCount = document.querySelector('#rooms-count');
const elDialogue = document.querySelector('#dialogue');
const elDialogueSpeaker = document.querySelector('#dialogue-speaker');
const elDialogueStep = document.querySelector('#dialogue-step');
const elDialogueText = document.querySelector('#dialogue-text');
const btnDialogueNext = document.querySelector('#dialogue-next');
const taskItemEls = {
  rooms: document.querySelector('[data-task="rooms"]'),
  microwave: document.querySelector('[data-task="microwave"]'),
  generator: document.querySelector('[data-task="generator"]'),
  ac: document.querySelector('[data-task="ac"]'),
};
const minimapCanvas = document.querySelector('#minimap');
const minimapCtx = minimapCanvas.getContext('2d');

let gameState = 'title'; // 'title' | 'playing' | 'paused'
const player = {
  x: SPAWN.x,
  y: walkableFloorY(SPAWN.x, SPAWN.z) + EYE_HEIGHT,
  z: SPAWN.z,
  yaw: SPAWN.yaw,
  pitch: SPAWN.pitch,
  speed: 5.4,
  bobDist: 0,
  stepAccum: 0,
  flash: false,
  pointerLocked: false,
};

const keysHeld = new Set();
const openDoorIds = new Set();
const seenRooms = new Set();
const completedTasks = new Set();
let microwaveState = 'idle'; // 'idle' | 'running' | 'done'
let microwaveTimer = 0;
let acOn = false;
let generatorChecked = false;
let parentsState = 'idle'; // 'idle' | 'talking' | 'walking' | 'gone'
let dialogueIndex = 0;
let parentsWalkStarted = false;
let parentsWalkProgress = 0;
let parentsLastZ = PARENTS_START.z;
let parentsDoorOpened = false;
let parentsDoorClosed = false;
let runSeconds = 0;
let lastHudClock = '';
let lastZone = '';
let draggingLook = false;
let lastDragX = 0;
let lastDragY = 0;
let toastTimer = 0;
let interactCooldown = 0;

// Pre-allocated scratch math helpers (zero GC inside render loop)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _ndcCenter = new THREE.Vector2(0, 0);
const _ray = new THREE.Raycaster();
const _lookTarget = new THREE.Vector3();

function setBodyState(state) {
  gameState = state;
  document.body.dataset.state = state;
  elIntro.classList.toggle('hidden', state !== 'title');
  elHud.classList.toggle('hidden', state !== 'playing');
  elPause.classList.toggle('hidden', state !== 'paused');
  if (state !== 'playing') {
    keysHeld.clear();
    draggingLook = false;
    elPrompt.textContent = '';
    if (document.pointerLockElement === renderer.domElement) {
      document.exitPointerLock?.();
    }
  }
}

function showToast(msg) {
  elToast.textContent = msg;
  elToast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => elToast.classList.remove('show'), 2200);
}

function updateTaskUi() {
  const doneCount = completedTasks.size;
  const totalCount = TASK_LIST.length;
  elTaskProgress.textContent = `${doneCount}/${totalCount}`;
  elRoomsCount.textContent = `${seenRooms.size}/${HOUSE_ROOMS.length}`;
  for (const t of TASK_LIST) {
    const el = taskItemEls[t.id];
    if (el) el.classList.toggle('done', completedTasks.has(t.id));
  }
}

function completeTask(id, message) {
  if (completedTasks.has(id)) return;
  completedTasks.add(id);
  updateTaskUi();
  sound.playTaskDone();
  if (completedTasks.size === TASK_LIST.length) {
    showToast(`${message} — All tasks done!`);
  } else {
    showToast(message);
  }
}

function setDoorOpen(id, open) {
  const door = world.doors.find((d) => d.id === id);
  if (!door || door.open === open) return;
  door.open = open;
  door.targetAngle = open ? door.baseAngle + door.openAngle : door.baseAngle;
  if (open) openDoorIds.add(id);
  else openDoorIds.delete(id);
  sound.playDoor(open);
}

function updateDialogueUi() {
  if (parentsState !== 'talking') {
    elDialogue.classList.add('hidden');
    return;
  }
  const line = PARENT_DIALOGUE[dialogueIndex];
  elDialogueSpeaker.textContent = line.speaker;
  elDialogueSpeaker.dataset.role = line.role;
  elDialogueStep.textContent = `${dialogueIndex + 1}/${PARENT_DIALOGUE.length}`;
  elDialogueText.textContent = line.text;
  btnDialogueNext.innerHTML =
    dialogueIndex === PARENT_DIALOGUE.length - 1 ? 'Done <kbd>E</kbd>' : 'Next <kbd>E</kbd>';
  elDialogue.classList.remove('hidden');
}

function startParentsDialogue() {
  if (parentsState !== 'idle') return;
  parentsState = 'talking';
  dialogueIndex = 0;
  keysHeld.clear();
  elPrompt.textContent = '';
  if (document.pointerLockElement === renderer.domElement) {
    document.exitPointerLock?.();
  }
  updateDialogueUi();
}

function advanceParentsDialogue() {
  if (parentsState !== 'talking') return;
  if (dialogueIndex + 1 < PARENT_DIALOGUE.length) {
    dialogueIndex += 1;
    // Start walking out right as they say "sureeeee" -> player's parting thought
    if (dialogueIndex === PARENT_DIALOGUE.length - 1 && !parentsWalkStarted) {
      parentsWalkStarted = true;
    }
    updateDialogueUi();
  } else {
    parentsWalkStarted = true;
    parentsState = 'walking';
    updateDialogueUi();
  }
}

function resetRun() {
  player.x = SPAWN.x;
  player.z = SPAWN.z;
  player.y = walkableFloorY(SPAWN.x, SPAWN.z) + EYE_HEIGHT;
  player.yaw = SPAWN.yaw;
  player.pitch = SPAWN.pitch;
  player.bobDist = 0;
  player.stepAccum = 0;
  openDoorIds.clear();
  seenRooms.clear();
  completedTasks.clear();
  microwaveState = 'idle';
  microwaveTimer = 0;
  acOn = false;
  generatorChecked = false;
  parentsState = 'idle';
  dialogueIndex = 0;
  parentsWalkStarted = false;
  parentsWalkProgress = 0;
  parentsLastZ = PARENTS_START.z;
  parentsDoorOpened = false;
  parentsDoorClosed = false;
  interactCooldown = 0;
  world.resetDoors();
  world.resetParents();
  world.setMicrowaveState('idle');
  world.setAcOn(false);
  world.setGeneratorChecked(false);
  updateDialogueUi();
  updateTaskUi();
  runSeconds = 0;
  lastHudClock = '';
  lastZone = '';
  elClock.textContent = '00:00';
  elZone.textContent = getZoneName(player.x, player.z);
  elPrompt.textContent = '';
}

function startGame({ fresh = false, silent = false } = {}) {
  if (!silent) sound.unlock();
  if (fresh) resetRun();
  document.activeElement?.blur?.();
  setBodyState('playing');
  camera.position.set(player.x, player.y, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
  camera.updateMatrixWorld(true);
  if (fresh) {
    showToast('Check all rooms & complete your tasks');
  }
}

function pauseGame() {
  if (gameState !== 'playing') return;
  elPauseTasks.textContent = `${completedTasks.size}/${TASK_LIST.length}`;
  elPauseZone.textContent = getZoneName(player.x, player.z);
  elPauseTime.textContent = formatClock(runSeconds);
  setBodyState('paused');
}

function resumeGame() {
  if (gameState !== 'paused') return;
  document.activeElement?.blur?.();
  setBodyState('playing');
}

// ===========================================================================
// 3. INTERACTION & INPUT HUB (PointerLock optional + seamless mouse drag!)
// ===========================================================================
function getNearbyInteractable() {
  const fx = -Math.sin(player.yaw);
  const fz = -Math.cos(player.yaw);
  const isFacing = (tx, tz, minDot = 0.35) => {
    const dx = tx - player.x;
    const dz = tz - player.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.001) return true;
    return (dx * fx + dz * fz) / len >= minDot;
  };

  // Prioritize Mom & Dad when standing in front of them so aiming between them starts dialogue
  if (parentsState === 'idle') {
    const pDist = Math.hypot(player.x - PARENTS_START.x, player.z - PARENTS_START.z);
    if (pDist < PARENTS_START.interactRange && isFacing(PARENTS_START.x, PARENTS_START.z, 0.45)) {
      return { kind: 'parents', meta: { label: PARENTS_START.label } };
    }
  }

  // Raycast recursively through doors, microwave, AC unit, generator, and parents
  _ray.far = 3.8;
  _ray.setFromCamera(_ndcCenter, camera);
  const hits = _ray.intersectObjects(world.interactables, true);
  if (hits.length > 0 && hits[0].distance <= 3.6) {
    const obj = hits[0].object;
    if (obj.userData.interactive?.type === 'parents') {
      if (parentsState === 'idle') return { kind: 'parents', meta: obj.userData.interactive };
    } else if (obj.userData.interactive) {
      return { kind: obj.userData.interactive.type, meta: obj.userData.interactive };
    } else if (obj.userData.door) {
      return { kind: 'door', door: obj.userData.door };
    }
  }

  let best = null;
  let bestDist = Infinity;

  const microDist = Math.hypot(player.x - INTERACT_TARGETS.microwave.x, player.z - INTERACT_TARGETS.microwave.z);
  if (microDist < INTERACT_TARGETS.microwave.interactRange && isFacing(INTERACT_TARGETS.microwave.x, INTERACT_TARGETS.microwave.z, 0.25) && microDist < bestDist) {
    bestDist = microDist;
    best = { kind: 'microwave', meta: { label: INTERACT_TARGETS.microwave.label } };
  }

  const acDist = Math.hypot(player.x - INTERACT_TARGETS.ac.x, player.z - INTERACT_TARGETS.ac.z);
  if (acDist < INTERACT_TARGETS.ac.interactRange && isFacing(INTERACT_TARGETS.ac.x, INTERACT_TARGETS.ac.z, 0.25) && acDist < bestDist) {
    bestDist = acDist;
    best = { kind: 'ac', meta: { label: INTERACT_TARGETS.ac.label } };
  }

  for (const d of world.doors) {
    const cx = (d.collider.minX + d.collider.maxX) * 0.5;
    const cz = (d.collider.minZ + d.collider.maxZ) * 0.5;
    const dist = Math.hypot(player.x - cx, player.z - cz);
    if (dist < 2.15 && isFacing(cx, cz, 0.35) && dist < bestDist) {
      bestDist = dist;
      best = { kind: 'door', door: d };
    }
  }

  const genDist = Math.hypot(player.x - INTERACT_TARGETS.generator.x, player.z - INTERACT_TARGETS.generator.z);
  if (genDist < INTERACT_TARGETS.generator.checkRange && isFacing(INTERACT_TARGETS.generator.x, INTERACT_TARGETS.generator.z, 0.2) && genDist < bestDist) {
    best = { kind: 'generator', meta: { label: INTERACT_TARGETS.generator.label } };
  }

  return best;
}

function getPromptText(target) {
  if (!target || parentsState === 'talking') return '';
  if (target.kind === 'parents') {
    return '[E] Talk to Mom & Dad';
  }
  if (target.kind === 'door') {
    return `[E] ${target.door.open ? 'Close' : 'Open'} ${target.door.label}`;
  }
  if (target.kind === 'microwave') {
    if (microwaveState === 'running') return `Heating food... ${Math.ceil(microwaveTimer)}s`;
    if (microwaveState === 'done') return '[E] Reheat food';
    return '[E] Make food (Microwave)';
  }
  if (target.kind === 'ac') {
    return acOn ? '[E] Turn off AC' : '[E] Turn on AC';
  }
  if (target.kind === 'generator') {
    return '[E] Generator running';
  }
  return '';
}

function triggerInteract() {
  if (parentsState === 'talking') {
    advanceParentsDialogue();
    return;
  }
  if (interactCooldown > 0) return;
  const target = getNearbyInteractable();
  if (!target) return;

  if (target.kind === 'parents') {
    startParentsDialogue();
    interactCooldown = 0.2;
    return;
  }

  if (target.kind === 'door') {
    const door = target.door;
    setDoorOpen(door.id, !door.open);
    interactCooldown = 0.22;
    showToast(`${door.open ? 'Opened' : 'Closed'} ${door.label}`);
    return;
  }

  if (target.kind === 'microwave') {
    if (microwaveState === 'running') {
      showToast(`Still heating... ${Math.ceil(microwaveTimer)}s left`);
      return;
    }
    microwaveState = 'running';
    microwaveTimer = 4.0;
    world.setMicrowaveState('running');
    sound.playMicrowaveStart();
    interactCooldown = 0.25;
    showToast('Microwave started — warming food');
    return;
  }

  if (target.kind === 'ac') {
    acOn = !acOn;
    world.setAcOn(acOn);
    sound.playAc(acOn);
    interactCooldown = 0.25;
    if (acOn && !completedTasks.has('ac')) {
      completeTask('ac', 'AC is now cooling the room');
    } else {
      showToast(acOn ? 'AC turned on' : 'AC turned off');
    }
    return;
  }

  if (target.kind === 'generator') {
    interactCooldown = 0.25;
    if (!generatorChecked) {
      generatorChecked = true;
      world.setGeneratorChecked(true);
      completeTask('generator', 'Generator is working fine');
    } else {
      showToast('Generator is humming steadily');
    }
  }
}

function toggleFlashlight() {
  player.flash = !player.flash;
  flashlight.visible = player.flash;
  flashlight.intensity = player.flash ? 20 : 0;
  sound.playFlashlight(player.flash);
  showToast(player.flash ? 'Lantern on' : 'Lantern off');
}

function updateMuteUi() {
  elMuteWaves.classList.toggle('hidden', sound.muted);
  elMuteSlash.classList.toggle('hidden', !sound.muted);
}

// Button handlers
document.querySelector('#start').addEventListener('click', () => startGame({ fresh: true }));
document.querySelector('#resume').addEventListener('click', () => resumeGame());
document.querySelector('#pause-restart').addEventListener('click', () => startGame({ fresh: true }));
document.querySelector('#pause-title-btn').addEventListener('click', () => {
  resetRun();
  setBodyState('title');
});

document.querySelector('#btn-mute').addEventListener('click', (e) => {
  e.currentTarget.blur();
  sound.unlock();
  sound.toggleMute();
  updateMuteUi();
});
document.querySelector('#btn-pause').addEventListener('click', (e) => {
  e.currentTarget.blur();
  pauseGame();
});
document.querySelector('#btn-restart').addEventListener('click', (e) => {
  e.currentTarget.blur();
  startGame({ fresh: true });
});
btnDialogueNext.addEventListener('click', (e) => {
  e.currentTarget.blur();
  sound.unlock();
  advanceParentsDialogue();
});

// PointerLock OR smooth drag look on the canvas
renderer.domElement.addEventListener('mousedown', (e) => {
  if (gameState !== 'playing') return;
  sound.unlock();
  draggingLook = true;
  lastDragX = e.clientX;
  lastDragY = e.clientY;
});

window.addEventListener('mouseup', () => {
  draggingLook = false;
});

renderer.domElement.addEventListener('dblclick', () => {
  if (gameState === 'playing' && !isSoftwareGl) {
    renderer.domElement.requestPointerLock?.();
  }
});

document.addEventListener('pointerlockchange', () => {
  player.pointerLocked = document.pointerLockElement === renderer.domElement;
});

window.addEventListener('mousemove', (e) => {
  if (gameState !== 'playing') return;
  if (player.pointerLocked) {
    player.yaw -= e.movementX * 0.0024;
    player.pitch = THREE.MathUtils.clamp(player.pitch - e.movementY * 0.0021, -1.25, 1.25);
  } else if (draggingLook) {
    const dx = e.clientX - lastDragX;
    const dy = e.clientY - lastDragY;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
    player.yaw -= dx * 0.0042;
    player.pitch = THREE.MathUtils.clamp(player.pitch - dy * 0.0036, -1.25, 1.25);
  }
});

// Keyboard handling on window
window.addEventListener('keydown', (e) => {
  if (gameState === 'title') {
    if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      startGame({ fresh: true });
    }
    return;
  }

  if (e.code === 'KeyM') {
    sound.unlock();
    sound.toggleMute();
    updateMuteUi();
    return;
  }

  if (e.code === 'Escape' || e.code === 'KeyP') {
    e.preventDefault();
    if (gameState === 'playing') pauseGame();
    else if (gameState === 'paused') resumeGame();
    return;
  }

  if (gameState !== 'playing') return;

  if (parentsState === 'talking') {
    if (!e.repeat && (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      advanceParentsDialogue();
    }
    return;
  }

  keysHeld.add(e.code);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  if (!e.repeat) {
    if (e.code === 'KeyE') triggerInteract();
    if (e.code === 'KeyF') toggleFlashlight();
    if (e.code === 'KeyR') startGame({ fresh: true });
  }
});

window.addEventListener('keyup', (e) => {
  keysHeld.delete(e.code);
});

// Clear stuck keys on focus loss (never auto-pause on blur for seamless testing/iframes)
window.addEventListener('blur', () => {
  keysHeld.clear();
  draggingLook = false;
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    keysHeld.clear();
    draggingLook = false;
  }
});

renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
});

// ===========================================================================
// 4. COMPACT RADAR MINIMAP RENDERER (Live map geometry + doors + player arrow)
// ===========================================================================
function drawMinimap() {
  const ctx = minimapCtx;
  const W = minimapCanvas.width;
  const H = minimapCanvas.height;
  const span = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX; // 46
  const toX = (wx) => ((wx - WORLD_BOUNDS.minX) / span) * W;
  const toY = (wz) => ((wz - WORLD_BOUNDS.minZ) / span) * H;
  const sc = W / span;

  // Muted sage meadow backdrop
  ctx.fillStyle = '#759663';
  ctx.fillRect(0, 0, W, H);

  // Fence border
  ctx.strokeStyle = '#e8e4da';
  ctx.lineWidth = 2;
  ctx.strokeRect(toX(-21.5), toY(-21.5), 43 * sc, 43 * sc);

  // Stepping path hint
  ctx.strokeStyle = '#c8c2b2';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(toX(0), toY(19.5));
  ctx.lineTo(toX(0), toY(7.4));
  ctx.stroke();

  // Pond & bridge
  ctx.fillStyle = '#629ca8';
  ctx.beginPath();
  ctx.ellipse(toX(POND.cx), toY(POND.cz), POND.rx * sc, POND.rz * sc, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8f6b47';
  ctx.fillRect(toX(POND.cx - POND.rx - 0.5), toY(POND.bridgeZ - 0.9), (POND.rx + 0.5) * 2 * sc, 1.8 * sc);

  // Campfire glade dot
  ctx.fillStyle = '#d97d42';
  ctx.beginPath();
  ctx.arc(toX(-7.5), toY(-13.5), 3.4, 0, Math.PI * 2);
  ctx.fill();

  // Windmill landmark
  ctx.fillStyle = '#4c5d6b';
  ctx.beginPath();
  ctx.arc(toX(11.5), toY(-14.5), 5.2, 0, Math.PI * 2);
  ctx.fill();

  // Patio & veggie beds
  ctx.fillStyle = '#b56b5e';
  ctx.beginPath();
  ctx.arc(toX(12.2), toY(-7.2), 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5f4a39';
  ctx.fillRect(toX(12.3), toY(1.2), 2.4 * sc, 1.2 * sc);
  ctx.fillRect(toX(12.3), toY(-1.0), 2.4 * sc, 1.2 * sc);

  // Cottage footprint with interior divider hints
  ctx.fillStyle = '#a65f4d';
  ctx.fillRect(toX(HOUSE.minX), toY(HOUSE.minZ), 14 * sc, 10 * sc);
  ctx.strokeStyle = 'rgba(240, 235, 224, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(toX(-1.5), toY(-5));
  ctx.lineTo(toX(-1.5), toY(5));
  ctx.moveTo(toX(1.5), toY(-5));
  ctx.lineTo(toX(1.5), toY(5));
  ctx.moveTo(toX(-7), toY(0));
  ctx.lineTo(toX(-1.5), toY(0));
  ctx.moveTo(toX(1.5), toY(0));
  ctx.lineTo(toX(7), toY(0));
  ctx.stroke();
  ctx.strokeStyle = '#2c382f';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(toX(HOUSE.minX), toY(HOUSE.minZ), 14 * sc, 10 * sc);

  // Outdoor generator marker (amber until visited, sage once checked)
  const gp = INTERACT_TARGETS.generator;
  ctx.fillStyle = generatorChecked ? '#6ea66d' : '#d4ad53';
  ctx.strokeStyle = '#2c382f';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(toX(gp.x), toY(gp.z), 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Mother & Father markers while inside or walking out
  if (parentsState !== 'gone') {
    ctx.fillStyle = '#b86c5a';
    ctx.beginPath();
    ctx.arc(toX(-0.35), toY(parentsLastZ), 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4c6b80';
    ctx.beginPath();
    ctx.arc(toX(0.35), toY(parentsLastZ), 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Player directional arrow
  const px = toX(player.x);
  const py = toY(player.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-player.yaw);
  ctx.fillStyle = '#f0ebe0';
  ctx.strokeStyle = '#2c382f';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(5.2, 5.5);
  ctx.lineTo(0, 3);
  ctx.lineTo(-5.2, 5.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// ===========================================================================
// 5. SIMULATION & RENDER LOOP (with software-WebGL afterDraw pacing!)
// ===========================================================================
function updatePlaying(dt) {
  runSeconds += dt;
  if (interactCooldown > 0) interactCooldown = Math.max(0, interactCooldown - dt);

  if (microwaveState === 'running') {
    microwaveTimer -= dt;
    if (microwaveTimer <= 0) {
      microwaveTimer = 0;
      microwaveState = 'done';
      world.setMicrowaveState('done');
      sound.playDing();
      if (!completedTasks.has('microwave')) {
        completeTask('microwave', 'Ding! Food is ready');
      } else {
        showToast('Ding! Food is warm');
      }
    }
  }

  if (parentsWalkStarted && parentsState !== 'gone') {
    const step = stepParentsWalk(parentsWalkProgress, dt);
    parentsWalkProgress = step.progress;
    parentsLastZ = step.z;
    if (step.shouldOpenDoor && !parentsDoorOpened) {
      parentsDoorOpened = true;
      setDoorOpen('front', true);
    }
    if (step.shouldCloseDoor && !parentsDoorClosed) {
      parentsDoorClosed = true;
      setDoorOpen('front', false);
    }
    world.setParentsPose({
      motherX: step.motherX,
      fatherX: step.fatherX,
      z: step.z,
      yaw: step.yaw,
      walking: step.walking,
      visible: !step.done,
    });
    if (step.done) {
      parentsState = 'gone';
      parentsWalkStarted = false;
    }
  }

  if (keysHeld.has('KeyJ')) player.yaw += dt * 1.9;
  if (keysHeld.has('KeyL')) player.yaw -= dt * 1.9;

  _forward.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  _right.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
  _move.set(0, 0, 0);
  if (parentsState !== 'talking') {
    if (keysHeld.has('KeyW') || keysHeld.has('ArrowUp')) _move.add(_forward);
    if (keysHeld.has('KeyS') || keysHeld.has('ArrowDown')) _move.sub(_forward);
    if (keysHeld.has('KeyD') || keysHeld.has('ArrowRight')) _move.add(_right);
    if (keysHeld.has('KeyA') || keysHeld.has('ArrowLeft')) _move.sub(_right);
  }

  let movedDist = 0;
  if (_move.lengthSq() > 0) {
    _move.normalize().multiplyScalar(player.speed * dt);
    const resolved = resolvePlayerMove(
      player.x,
      player.z,
      player.x + _move.x,
      player.z + _move.z,
      openDoorIds
    );
    movedDist = Math.hypot(resolved.x - player.x, resolved.z - player.z);
    player.x = resolved.x;
    player.z = resolved.z;
    player.bobDist += movedDist;
    player.stepAccum += movedDist;
    if (player.stepAccum >= 1.85) {
      player.stepAccum = 0;
      const inHouse = Math.abs(player.x) < 7 && Math.abs(player.z) < 5;
      sound.playStep(inHouse);
    }
  }

  const targetY = walkableFloorY(player.x, player.z) + EYE_HEIGHT;
  player.y = THREE.MathUtils.damp(player.y, targetY, 12, dt);

  const bob = movedDist > 0.001 ? Math.sin(player.bobDist * 3.1) * 0.04 : 0;
  camera.position.set(player.x, player.y + bob, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
  camera.updateMatrixWorld(true);

  // Task 1: Track seen rooms inside the house
  const newRooms = updateSeenRooms(seenRooms, player.x, player.z, player.yaw, openDoorIds);
  if (newRooms.length > 0) {
    updateTaskUi();
    if (seenRooms.size === HOUSE_ROOMS.length && !completedTasks.has('rooms')) {
      completeTask('rooms', 'Checked every room inside');
    } else if (!completedTasks.has('rooms')) {
      showToast(`Checked ${newRooms[newRooms.length - 1]} (${seenRooms.size}/${HOUSE_ROOMS.length})`);
    }
  }

  // Task 3: Locate player near outside generator
  if (!generatorChecked && isNearGenerator(player.x, player.z)) {
    generatorChecked = true;
    world.setGeneratorChecked(true);
    completeTask('generator', 'Generator is working fine');
  }

  // Update contextual interaction prompt
  const nearTarget = getNearbyInteractable();
  elPrompt.textContent = getPromptText(nearTarget);

  // Throttled HUD text updates
  const clockStr = formatClock(runSeconds);
  if (clockStr !== lastHudClock) {
    lastHudClock = clockStr;
    elClock.textContent = clockStr;
  }
  const zone = getZoneName(player.x, player.z);
  if (zone !== lastZone) {
    lastZone = zone;
    elZone.textContent = zone;
  }

  drawMinimap();
}

function updateTitleFlyover(elapsed) {
  const angle = Math.sin(elapsed * 0.14) * 0.38 + 0.38;
  const dist = 21.5;
  camera.position.set(
    Math.sin(angle) * dist,
    8.2 + Math.sin(elapsed * 0.3) * 0.45,
    Math.cos(angle) * dist + 1.5
  );
  _lookTarget.set(1.2, 2.25, -1.5);
  camera.lookAt(_lookTarget);
}

let frameId = 0;
let lastTime = performance.now();
let elapsed = 0;

function afterDraw(cb) {
  const gl = renderer.getContext();
  if (!gl || !gl.fenceSync) {
    frameId = window.setTimeout(cb, 80);
    return;
  }
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (state === gl.UNSIGNALED) {
      frameId = window.setTimeout(poll, 5);
    } else {
      if (sync) gl.deleteSync(sync);
      frameId = window.setTimeout(cb, 80);
    }
  };
  frameId = window.setTimeout(poll, 5);
}

function tick(now = performance.now()) {
  const rawDt = (now - lastTime) / 1000;
  lastTime = now;
  const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
  elapsed += dt;

  world.updateAnimations(dt, elapsed);

  if (gameState === 'title') {
    updateTitleFlyover(elapsed);
  } else if (gameState === 'playing') {
    updatePlaying(dt);
  }

  renderer.render(scene, camera);

  if (isSoftwareGl) {
    afterDraw(() => tick(performance.now()));
  } else {
    frameId = window.requestAnimationFrame(tick);
  }
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
});

const autostart = new URLSearchParams(window.location.search).get('autostart') === '1';
resetRun();
if (autostart) {
  startGame({ fresh: true, silent: true });
} else {
  setBodyState('title');
  updateTitleFlyover(0);
}

if (isSoftwareGl) {
  frameId = window.setTimeout(() => tick(performance.now()), 20);
} else {
  frameId = window.requestAnimationFrame(tick);
}

window.addEventListener('beforeunload', () => {
  window.cancelAnimationFrame(frameId);
  window.clearTimeout(frameId);
  renderer.dispose();
});
