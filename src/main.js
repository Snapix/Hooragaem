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
  PARENTS_SOFA,
  HOTEL_ORIGIN,
  HOTBAR_ITEMS,
  PARENT_DIALOGUE,
  POST_GLITCH_DIALOGUE,
  KNOCK_WAKE_DIALOGUE,
  DOOR_CHECK_DIALOGUE,
  HOTEL_DIALOGUE,
  GLITCH_DELAY_SEC,
  GLITCH_DURATION_SEC,
  getStoryObjective,
  stepParentsToDoor,
  stepParentsWalk,
  getGlitchState,
  getActiveTask,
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

const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 98);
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
const elTaskPanel = document.querySelector('#task-panel');
const elTaskProgress = document.querySelector('#task-progress');
const elActiveTaskLabel = document.querySelector('#active-task-label');
const elActiveTaskMeta = document.querySelector('#active-task-meta');
const elDialogue = document.querySelector('#dialogue');
const elDialogueSpeaker = document.querySelector('#dialogue-speaker');
const elDialogueStep = document.querySelector('#dialogue-step');
const elDialogueText = document.querySelector('#dialogue-text');
const btnDialogueNext = document.querySelector('#dialogue-next');
const elGlitchOverlay = document.querySelector('#glitch-overlay');
const elSleepOverlay = document.querySelector('#sleep-overlay');
const btnSkipTasks = document.querySelector('#btn-skip-tasks');
const elHotbar = document.querySelector('#hotbar');
const elSlot1 = document.querySelector('#slot-1');
const elSlot2 = document.querySelector('#slot-2');
const elSlot3 = document.querySelector('#slot-3');
const btnInv = document.querySelector('#btn-inv');
const elInvModal = document.querySelector('#inventory-modal');
const elInvList = document.querySelector('#inv-list');
const btnInvClose = document.querySelector('#btn-inv-close');
const elCrosshair = document.querySelector('#crosshair');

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
let parentsState = 'sitting'; // 'sitting' | 'to_door' | 'idle' | 'talking' | 'walking' | 'gone'
let parentsToDoorProgress = 0;
let dialogueMode = 'parents'; // 'parents' | 'monologue'
let dialogueIndex = 0;
let parentsWalkStarted = false;
let parentsWalkProgress = 0;
let parentsLastZ = PARENTS_START.z;
let parentsDoorOpened = false;
let parentsDoorClosed = false;
let afterLeaveElapsed = 0;
let glitchPhase = 'idle'; // 'idle' | 'waiting' | 'glitching' | 'monologue' | 'done'
let lastGlitchTick = -1;
let runSeconds = 0;
let lastHudClock = '';
let lastZone = '';
let draggingLook = false;
let lastDragX = 0;
let lastDragY = 0;
let toastTimer = 0;
let interactCooldown = 0;

// Hotbar, inventory, TV, evening & post-glitch story chapter state
let hasFood = false;
let selectedSlot = 2; // 1 = food, 2 = flashlight, 3 = key
let invOpen = false;
let tvOn = false;
let isEvening = false;
let storyStage = 'none'; // 'none' | 'take_food' | 'tv_sit' | 'watching_tv' | 'sleep_black' | 'knock_wake' | 'check_door' | 'door_lines' | 'cut_to_hotel' | 'hotel' | 'cut_to_ending' | 'ending'
let stageTimer = 0;
let knockShakeTimer = 0;
let hotelFatherWalkT = 0;
let hotelCamPos = new THREE.Vector3(HOTEL_ORIGIN.x + 0.55, HOTEL_ORIGIN.y + 1.55, HOTEL_ORIGIN.z + 3.0);
let hotelCamLook = new THREE.Vector3(HOTEL_ORIGIN.x + 0.6, HOTEL_ORIGIN.y + 1.25, HOTEL_ORIGIN.z - 0.35);

// Base lighting/fog colors cached for liminal glitch tinting, evening dusk & hotel interior
const BASE_SKY_HEX = 0xa8c3d1;
const BASE_FOG_HEX = 0xc2d3dc;
const BASE_FOG_DENSITY = 0.012;
const BASE_EXPOSURE = 0.9;
const GLITCH_SKY_COL = new THREE.Color(0x414a4c);
const GLITCH_FOG_COL = new THREE.Color(0x4c5452);
const EVENING_SKY_HEX = 0x161d2e;
const EVENING_FOG_HEX = 0x1a2030;
const EVENING_FOG_DENSITY = 0.019;
const HOTEL_BG_HEX = 0x0e0c0c;
const _baseSkyCol = new THREE.Color(BASE_SKY_HEX);
const _baseFogCol = new THREE.Color(BASE_FOG_HEX);

// Pre-allocated scratch math helpers (zero GC inside render loop)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _ndcCenter = new THREE.Vector2(0, 0);
const _ray = new THREE.Raycaster();
const _lookTarget = new THREE.Vector3();
const _frustum = new THREE.Frustum();
const _projScreenMatrix = new THREE.Matrix4();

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

function applyLightingPreset(mode) {
  if (mode === 'evening') {
    isEvening = true;
    world.setEvening(true);
    scene.background.setHex(EVENING_SKY_HEX);
    scene.fog.color.setHex(EVENING_FOG_HEX);
    scene.fog.density = EVENING_FOG_DENSITY;
    hemi.color.setHex(0x364463);
    hemi.groundColor.setHex(0x13161a);
    hemi.intensity = 0.16;
    sun.color.setHex(0x7c96c4);
    sun.intensity = 0.12;
    rimLight.intensity = 0.06;
    livingGlow.color.setHex(0xffb870);
    livingGlow.intensity = 0.95;
    kitchenGlow.color.setHex(0xffc98a);
    kitchenGlow.intensity = 0.72;
    backGlow.color.setHex(0xffb870);
    backGlow.intensity = 0.58;
    renderer.toneMappingExposure = 0.66;
    scene.environmentIntensity = 0.04;
  } else if (mode === 'hotel') {
    world.setEvening(false);
    scene.background.setHex(HOTEL_BG_HEX);
    scene.fog.color.setHex(HOTEL_BG_HEX);
    scene.fog.density = 0.032;
    hemi.color.setHex(0x524c48);
    hemi.groundColor.setHex(0x241d1a);
    hemi.intensity = 0.28;
    sun.intensity = 0.0;
    rimLight.intensity = 0.0;
    livingGlow.intensity = 0;
    kitchenGlow.intensity = 0;
    backGlow.intensity = 0;
    renderer.toneMappingExposure = 0.96;
    scene.environmentIntensity = 0.06;
  } else {
    isEvening = false;
    world.setEvening(false);
    scene.background.setHex(BASE_SKY_HEX);
    scene.fog.color.setHex(BASE_FOG_HEX);
    scene.fog.density = BASE_FOG_DENSITY;
    hemi.color.setHex(0xb6c9d4);
    hemi.groundColor.setHex(0x607556);
    hemi.intensity = 0.65;
    sun.color.setHex(0xf2e5ce);
    sun.intensity = 1.48;
    rimLight.intensity = 0.3;
    livingGlow.color.setHex(0xe8cfa8);
    livingGlow.intensity = 2.2;
    kitchenGlow.color.setHex(0xede0c2);
    kitchenGlow.intensity = 2.2;
    backGlow.color.setHex(0xe6d1b0);
    backGlow.intensity = 2.0;
    renderer.toneMappingExposure = BASE_EXPOSURE;
    scene.environmentIntensity = 0.22;
  }
}

function setSleepOverlay(active) {
  elSleepOverlay.classList.toggle('hidden', !active);
  if (active) {
    // Force layout frame so CSS opacity fades smoothly when needed
    elSleepOverlay.classList.add('active');
  } else {
    elSleepOverlay.classList.remove('active');
  }
}

function updateHotbarUi() {
  const hideHotbar =
    parentsState === 'talking' ||
    glitchPhase === 'glitching' ||
    glitchPhase === 'monologue' ||
    storyStage === 'watching_tv' ||
    storyStage === 'sleep_black' ||
    storyStage === 'knock_wake' ||
    storyStage === 'door_lines' ||
    storyStage === 'cut_to_hotel' ||
    storyStage === 'hotel' ||
    storyStage === 'cut_to_ending' ||
    storyStage === 'ending';

  elHotbar.classList.toggle('hidden', hideHotbar);
  elCrosshair.classList.toggle('hidden', hideHotbar || invOpen);

  elSlot1.classList.toggle('empty', !hasFood);
  elSlot1.querySelector('.slot-label').textContent = hasFood ? 'Food' : 'Empty';
  elSlot1.classList.toggle('active', selectedSlot === 1 && hasFood);
  elSlot2.classList.toggle('active', selectedSlot === 2);
  elSlot3.classList.toggle('active', selectedSlot === 3);
}

function renderInventoryList() {
  const entries = [
    { item: HOTBAR_ITEMS.food, key: '1', owned: hasFood },
    { item: HOTBAR_ITEMS.flashlight, key: '2 / F', owned: true },
    { item: HOTBAR_ITEMS.key, key: '3', owned: true },
  ];
  elInvList.innerHTML = '';
  for (const entry of entries) {
    const row = document.createElement('div');
    row.className = `inv-row${entry.owned ? '' : ' missing'}`;
    const info = document.createElement('div');
    const name = document.createElement('div');
    name.className = 'inv-row-name';
    name.textContent = entry.owned ? entry.item.name : `${entry.item.name} (not picked up)`;
    const desc = document.createElement('div');
    desc.className = 'inv-row-desc';
    desc.textContent = entry.item.desc;
    info.appendChild(name);
    info.appendChild(desc);
    const k = document.createElement('span');
    k.className = 'inv-row-key';
    k.textContent = entry.key;
    row.appendChild(info);
    row.appendChild(k);
    elInvList.appendChild(row);
  }
}

function toggleInventory(forceOpen) {
  const next = typeof forceOpen === 'boolean' ? forceOpen : !invOpen;
  if (next === invOpen) return;
  invOpen = next;
  elInvModal.classList.toggle('hidden', !invOpen);
  if (invOpen) {
    keysHeld.clear();
    if (document.pointerLockElement === renderer.domElement) {
      document.exitPointerLock?.();
    }
    renderInventoryList();
  }
  updateHotbarUi();
}

function selectHotbarSlot(slot) {
  if (slot === 1) {
    if (!hasFood) {
      showToast('No food yet — take it out of the oven');
      return;
    }
    selectedSlot = 1;
    showToast('Holding Heated Food');
  } else if (slot === 2) {
    selectedSlot = 2;
    toggleFlashlight();
  } else if (slot === 3) {
    selectedSlot = 3;
    showToast('Holding House Key');
  }
  updateHotbarUi();
}

function updateTaskUi() {
  const showSkip =
    completedTasks.size < TASK_LIST.length &&
    glitchPhase !== 'glitching' &&
    glitchPhase !== 'monologue' &&
    parentsState === 'sitting' &&
    storyStage === 'none';
  btnSkipTasks.classList.toggle('hidden', !showSkip);

  const storyObj = getStoryObjective(storyStage, { tvOn });
  if (storyObj) {
    elTaskPanel.classList.remove('hidden');
    elTaskProgress.textContent = storyObj.progress;
    elActiveTaskLabel.textContent = storyObj.label;
    elActiveTaskMeta.textContent = '';
    elActiveTaskMeta.classList.add('hidden');
    updateHotbarUi();
    return;
  }

  if (
    glitchPhase === 'glitching' ||
    glitchPhase === 'monologue' ||
    storyStage === 'watching_tv' ||
    storyStage === 'sleep_black' ||
    storyStage === 'knock_wake' ||
    storyStage === 'door_lines' ||
    storyStage === 'cut_to_hotel' ||
    storyStage === 'hotel' ||
    storyStage === 'cut_to_ending' ||
    storyStage === 'ending'
  ) {
    elTaskPanel.classList.add('hidden');
    updateHotbarUi();
    return;
  }
  const active = getActiveTask(completedTasks);
  if (!active) {
    if (parentsState === 'to_door' || parentsState === 'idle') {
      elTaskPanel.classList.remove('hidden');
      elTaskProgress.textContent = 'Ready';
      elActiveTaskLabel.textContent =
        parentsState === 'to_door' ? 'Meet Mom & Dad at door' : 'Talk to Mom & Dad';
      elActiveTaskMeta.textContent = '';
      elActiveTaskMeta.classList.add('hidden');
      updateHotbarUi();
      return;
    }
    elTaskPanel.classList.add('hidden');
    updateHotbarUi();
    return;
  }
  elTaskPanel.classList.remove('hidden');
  elTaskProgress.textContent = `${completedTasks.size + 1}/${active.total}`;
  elActiveTaskLabel.textContent = active.label;
  if (active.id === 'rooms') {
    elActiveTaskMeta.textContent = `${seenRooms.size}/${HOUSE_ROOMS.length}`;
    elActiveTaskMeta.classList.remove('hidden');
  } else {
    elActiveTaskMeta.textContent = '';
    elActiveTaskMeta.classList.add('hidden');
  }
  updateHotbarUi();
}

function skipTutorialTasks() {
  if (completedTasks.size >= TASK_LIST.length) return;
  for (const r of HOUSE_ROOMS) seenRooms.add(r);
  for (const t of TASK_LIST) completedTasks.add(t.id);
  microwaveState = 'done';
  microwaveTimer = 0;
  acOn = true;
  generatorChecked = true;
  world.setMicrowaveState('done');
  world.setAcOn(true);
  world.setGeneratorChecked(true);
  sound.playTaskDone();
  triggerParentsToFrontDoor();
  showToast('Tutorial skipped — Mom & Dad are heading to the door');
}

function triggerParentsToFrontDoor() {
  if (parentsState !== 'sitting') return;
  parentsState = 'to_door';
  parentsToDoorProgress = 0;
  updateTaskUi();
  showToast('Mom & Dad are heading to the front door');
}

function completeTask(id, message) {
  if (completedTasks.has(id)) return;
  completedTasks.add(id);
  updateTaskUi();
  sound.playTaskDone();
  if (completedTasks.size === TASK_LIST.length) {
    triggerParentsToFrontDoor();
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

function getActiveDialogueList() {
  if (parentsState === 'talking') return PARENT_DIALOGUE;
  if (glitchPhase === 'monologue') return POST_GLITCH_DIALOGUE;
  if (storyStage === 'knock_wake') return KNOCK_WAKE_DIALOGUE;
  if (storyStage === 'door_lines') return DOOR_CHECK_DIALOGUE;
  if (storyStage === 'hotel') return HOTEL_DIALOGUE;
  return null;
}

function updateDialogueUi() {
  const list = getActiveDialogueList();
  if (!list) {
    elDialogue.classList.add('hidden');
    return;
  }
  const line = list[dialogueIndex];
  elDialogueSpeaker.textContent = line.speaker;
  elDialogueSpeaker.dataset.role = line.role;
  elDialogueStep.textContent = `${dialogueIndex + 1}/${list.length}`;
  elDialogueText.textContent = line.text;
  btnDialogueNext.innerHTML =
    dialogueIndex === list.length - 1 ? 'Done <kbd>E</kbd>' : 'Next <kbd>E</kbd>';
  elDialogue.classList.remove('hidden');
}

function startParentsDialogue() {
  if (parentsState !== 'idle') return;
  parentsState = 'talking';
  dialogueMode = 'parents';
  dialogueIndex = 0;
  keysHeld.clear();
  elPrompt.textContent = '';
  if (document.pointerLockElement === renderer.domElement) {
    document.exitPointerLock?.();
  }
  updateDialogueUi();
  updateHotbarUi();
}

function startPostGlitchMonologue() {
  glitchPhase = 'monologue';
  dialogueMode = 'monologue';
  dialogueIndex = 0;
  keysHeld.clear();
  elPrompt.textContent = '';
  if (document.pointerLockElement === renderer.domElement) {
    document.exitPointerLock?.();
  }
  updateTaskUi();
  updateDialogueUi();
}

function startDialogueStage(nextStage) {
  storyStage = nextStage;
  dialogueIndex = 0;
  keysHeld.clear();
  elPrompt.textContent = '';
  if (document.pointerLockElement === renderer.domElement) {
    document.exitPointerLock?.();
  }
  updateTaskUi();
  updateDialogueUi();
}

function snapHotelCamera(shot) {
  const ox = HOTEL_ORIGIN.x;
  const oy = HOTEL_ORIGIN.y;
  const oz = HOTEL_ORIGIN.z;
  const fx = 2.8 + (0.68 - 2.8) * hotelFatherWalkT;
  const fz = 0.22 + (-0.28 - 0.22) * hotelFatherWalkT;
  if (shot === 'wide') {
    hotelCamPos.set(ox + 0.55, oy + 1.56, oz + 3.05);
    hotelCamLook.set(ox + 0.55, oy + 1.28, oz - 0.35);
  } else if (shot === 'father_walk') {
    hotelCamPos.set(ox - 0.2, oy + 1.52, oz + 2.75);
    hotelCamLook.set(ox + fx, oy + 1.28, oz + fz);
  } else if (shot === 'father_closeup') {
    hotelCamPos.set(ox + 0.04, oy + 1.56, oz + 1.02);
    hotelCamLook.set(ox + 0.68, oy + 1.52, oz - 0.28);
  } else if (shot === 'mother_angle') {
    hotelCamPos.set(ox + 0.86, oy + 1.5, oz + 1.38);
    hotelCamLook.set(ox - 0.92, oy + 1.38, oz - 0.35);
  } else if (shot === 'father_twitch') {
    hotelCamPos.set(ox + 0.16, oy + 1.56, oz + 0.86);
    hotelCamLook.set(ox + 0.68, oy + 1.5, oz - 0.28);
  } else if (shot === 'mother_two') {
    hotelCamPos.set(ox + 0.02, oy + 1.48, oz + 2.48);
    hotelCamLook.set(ox - 0.16, oy + 1.34, oz - 0.32);
  } else if (shot === 'mother_tight') {
    hotelCamPos.set(ox + 0.24, oy + 1.46, oz + 0.95);
    hotelCamLook.set(ox - 0.92, oy + 1.36, oz - 0.35);
  } else if (shot === 'father_closeup_dark') {
    hotelCamPos.set(ox + 0.2, oy + 1.56, oz + 0.84);
    hotelCamLook.set(ox + 0.68, oy + 1.5, oz - 0.28);
  } else {
    hotelCamPos.set(ox + 0.0, oy + 1.52, oz + 2.9);
    hotelCamLook.set(ox - 0.12, oy + 1.28, oz - 0.35);
  }
}

function advanceActiveDialogue() {
  if (parentsState === 'talking') {
    if (dialogueIndex + 1 < PARENT_DIALOGUE.length) {
      dialogueIndex += 1;
      if (dialogueIndex === PARENT_DIALOGUE.length - 1 && !parentsWalkStarted) {
        parentsWalkStarted = true;
      }
      updateDialogueUi();
    } else {
      parentsWalkStarted = true;
      parentsState = 'walking';
      updateTaskUi();
      updateDialogueUi();
    }
    return;
  }
  if (glitchPhase === 'monologue') {
    if (dialogueIndex + 1 < POST_GLITCH_DIALOGUE.length) {
      dialogueIndex += 1;
      updateDialogueUi();
    } else {
      glitchPhase = 'done';
      storyStage = 'take_food';
      updateDialogueUi();
      updateTaskUi();
      showToast('Take out food from the oven');
    }
    return;
  }
  if (storyStage === 'knock_wake') {
    storyStage = 'check_door';
    updateDialogueUi();
    updateTaskUi();
    showToast('Check who is at the front door');
    return;
  }
  if (storyStage === 'door_lines') {
    if (dialogueIndex + 1 < DOOR_CHECK_DIALOGUE.length) {
      dialogueIndex += 1;
      updateDialogueUi();
    } else {
      storyStage = 'cut_to_hotel';
      stageTimer = 0;
      updateDialogueUi();
      updateTaskUi();
      setSleepOverlay(true);
    }
    return;
  }
  if (storyStage === 'hotel') {
    if (dialogueIndex + 1 < HOTEL_DIALOGUE.length) {
      dialogueIndex += 1;
      const line = HOTEL_DIALOGUE[dialogueIndex];
      if (dialogueIndex >= 2) hotelFatherWalkT = 1;
      snapHotelCamera(line.shot);
      updateDialogueUi();
    } else {
      storyStage = 'cut_to_ending';
      stageTimer = 0;
      updateDialogueUi();
      updateTaskUi();
      setSleepOverlay(true);
    }
  }
}

function enterHotelScene(startIndex = 0) {
  storyStage = 'hotel';
  dialogueIndex = startIndex;
  hotelFatherWalkT = startIndex >= 2 ? 1 : 0;
  world.setHotelActive(true);
  applyLightingPreset('hotel');
  setSleepOverlay(false);
  snapHotelCamera(HOTEL_DIALOGUE[dialogueIndex].shot);
  camera.position.copy(hotelCamPos);
  camera.lookAt(hotelCamLook);
  camera.updateMatrixWorld(true);
  lastZone = 'Hotel Room';
  elZone.textContent = 'Hotel Room';
  updateTaskUi();
  updateDialogueUi();
}

function enterEndingTvDinner() {
  storyStage = 'ending';
  world.setHotelActive(false);
  applyLightingPreset('evening');
  tvOn = true;
  world.setTvOn(true);
  world.setSofaBowlVisible(true);
  setDoorOpen('front', false);
  setSleepOverlay(false);
  mountEl.classList.remove('sleep-blur');
  mountEl.style.removeProperty('--sleep-blur');
  mountEl.style.removeProperty('--sleep-bright');
  player.x = -4.2;
  player.z = 3.72;
  player.y = HOUSE.floorY + 1.34;
  player.yaw = 0;
  player.pitch = -0.06;
  camera.position.set(player.x, player.y, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
  camera.updateMatrixWorld(true);
  lastZone = 'Living Room';
  elZone.textContent = 'Living Room';
  updateTaskUi();
  showToast('Evening — dinner & TV');
}

function clearGlitchVisuals() {
  world.resetGlitch();
  elGlitchOverlay.classList.remove('active', 'pulse');
  elGlitchOverlay.classList.add('hidden');
  mountEl.classList.remove('glitch-frame');
  mountEl.style.removeProperty('--gx');
  mountEl.style.removeProperty('--gy');
  mountEl.style.removeProperty('--gskew');
  mountEl.style.removeProperty('--gdesat');
  mountEl.style.removeProperty('--gcontrast');
  mountEl.style.removeProperty('--ghue');
  applyLightingPreset(isEvening ? 'evening' : 'day');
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
  parentsState = 'sitting';
  parentsToDoorProgress = 0;
  dialogueMode = 'parents';
  dialogueIndex = 0;
  parentsWalkStarted = false;
  parentsWalkProgress = 0;
  parentsLastZ = PARENTS_START.z;
  parentsDoorOpened = false;
  parentsDoorClosed = false;
  afterLeaveElapsed = 0;
  glitchPhase = 'idle';
  lastGlitchTick = -1;
  interactCooldown = 0;
  hasFood = false;
  selectedSlot = 2;
  invOpen = false;
  elInvModal.classList.add('hidden');
  tvOn = false;
  storyStage = 'none';
  stageTimer = 0;
  knockShakeTimer = 0;
  hotelFatherWalkT = 0;
  isEvening = false;
  setSleepOverlay(false);
  mountEl.classList.remove('sleep-blur');
  mountEl.style.removeProperty('--sleep-blur');
  mountEl.style.removeProperty('--sleep-bright');
  clearGlitchVisuals();
  world.setHotelActive(false);
  world.setEvening(false);
  world.setTvOn(false);
  world.setSofaBowlVisible(false);
  world.setMicrowaveFoodVisible(true);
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

  // Prioritize Mom & Dad when standing in front of them at the front door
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
      if (parentsState === 'idle' || parentsState === 'sitting') {
        return { kind: 'parents', meta: obj.userData.interactive };
      }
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

  const tvDist = Math.hypot(player.x - INTERACT_TARGETS.tv.x, player.z - INTERACT_TARGETS.tv.z);
  if (tvDist < INTERACT_TARGETS.tv.interactRange && isFacing(INTERACT_TARGETS.tv.x, INTERACT_TARGETS.tv.z, 0.28) && tvDist < bestDist) {
    bestDist = tvDist;
    best = { kind: 'tv', meta: { label: INTERACT_TARGETS.tv.label } };
  }

  const sofaDist = Math.hypot(player.x - INTERACT_TARGETS.sofa.x, player.z - INTERACT_TARGETS.sofa.z);
  if (sofaDist < INTERACT_TARGETS.sofa.interactRange && isFacing(INTERACT_TARGETS.sofa.x, INTERACT_TARGETS.sofa.z, 0.25) && sofaDist < bestDist) {
    bestDist = sofaDist;
    best = { kind: 'sofa', meta: { label: INTERACT_TARGETS.sofa.label } };
  }

  const genDist = Math.hypot(player.x - INTERACT_TARGETS.generator.x, player.z - INTERACT_TARGETS.generator.z);
  if (genDist < INTERACT_TARGETS.generator.checkRange && isFacing(INTERACT_TARGETS.generator.x, INTERACT_TARGETS.generator.z, 0.2) && genDist < bestDist) {
    best = { kind: 'generator', meta: { label: INTERACT_TARGETS.generator.label } };
  }

  return best;
}

function getPromptText(target) {
  const lockedUi =
    !target ||
    invOpen ||
    parentsState === 'talking' ||
    glitchPhase === 'glitching' ||
    glitchPhase === 'monologue' ||
    storyStage === 'watching_tv' ||
    storyStage === 'sleep_black' ||
    storyStage === 'knock_wake' ||
    storyStage === 'door_lines' ||
    storyStage === 'cut_to_hotel' ||
    storyStage === 'hotel' ||
    storyStage === 'cut_to_ending' ||
    storyStage === 'ending';
  if (lockedUi) return '';
  if (target.kind === 'parents') {
    return parentsState === 'sitting' ? '[E] Mom & Dad (talking)' : '[E] Talk to Mom & Dad';
  }
  if (target.kind === 'door') {
    return `[E] ${target.door.open ? 'Close' : 'Open'} ${target.door.label}`;
  }
  if (target.kind === 'microwave') {
    if (storyStage === 'take_food' && !hasFood) return '[E] Take out heated food';
    if (microwaveState === 'running') return `Heating food... ${Math.ceil(microwaveTimer)}s`;
    if (microwaveState === 'done') return '[E] Reheat food';
    return '[E] Make food (Microwave)';
  }
  if (target.kind === 'tv') {
    return tvOn ? '[E] Turn off TV' : '[E] Turn on TV';
  }
  if (target.kind === 'sofa') {
    if (storyStage === 'tv_sit' && tvOn && hasFood) return '[E] Sit down & eat dinner';
    if (storyStage === 'tv_sit' && !tvOn) return 'Turn on the TV first';
    return '[E] Sit on sofa';
  }
  if (target.kind === 'ac') {
    return acOn ? '[E] Turn off AC' : '[E] Turn on AC';
  }
  if (target.kind === 'generator') {
    return '[E] Generator running';
  }
  return '';
}

function isDialogueLocked() {
  return (
    parentsState === 'talking' ||
    glitchPhase === 'monologue' ||
    storyStage === 'knock_wake' ||
    storyStage === 'door_lines' ||
    storyStage === 'hotel'
  );
}

function isCutsceneLocked() {
  return (
    glitchPhase === 'glitching' ||
    storyStage === 'watching_tv' ||
    storyStage === 'sleep_black' ||
    storyStage === 'cut_to_hotel' ||
    storyStage === 'cut_to_ending' ||
    storyStage === 'ending'
  );
}

function triggerInteract() {
  if (isDialogueLocked()) {
    advanceActiveDialogue();
    return;
  }
  if (isCutsceneLocked() || invOpen || interactCooldown > 0) return;
  const target = getNearbyInteractable();
  if (!target) return;

  if (target.kind === 'parents') {
    if (parentsState === 'sitting') {
      showToast('They are discussing their trip — finish your tasks first');
      interactCooldown = 0.35;
      return;
    }
    startParentsDialogue();
    interactCooldown = 0.2;
    return;
  }

  if (target.kind === 'door') {
    const door = target.door;
    setDoorOpen(door.id, !door.open);
    interactCooldown = 0.22;
    if (storyStage === 'check_door' && door.id === 'front' && door.open) {
      startDialogueStage('door_lines');
      return;
    }
    showToast(`${door.open ? 'Opened' : 'Closed'} ${door.label}`);
    return;
  }

  if (target.kind === 'microwave') {
    if (storyStage === 'take_food' && !hasFood) {
      hasFood = true;
      selectedSlot = 1;
      world.setMicrowaveFoodVisible(false);
      sound.playPickup();
      storyStage = 'tv_sit';
      interactCooldown = 0.25;
      updateTaskUi();
      showToast('Picked up Heated Food — turn on TV & sit down');
      return;
    }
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

  if (target.kind === 'tv') {
    tvOn = !tvOn;
    world.setTvOn(tvOn);
    sound.playTvToggle(tvOn);
    interactCooldown = 0.25;
    updateTaskUi();
    showToast(tvOn ? 'TV turned on' : 'TV turned off');
    return;
  }

  if (target.kind === 'sofa') {
    interactCooldown = 0.3;
    if (storyStage === 'tv_sit') {
      if (!hasFood) {
        showToast('Take the heated food from the oven first');
        return;
      }
      if (!tvOn) {
        showToast('Turn on the TV first');
        return;
      }
      // Seat player facing the glowing TV with warm dinner bowl -> slow blur -> 3s black -> evening knock!
      storyStage = 'watching_tv';
      stageTimer = 0;
      keysHeld.clear();
      elPrompt.textContent = '';
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
      player.x = -4.2;
      player.z = 3.72;
      player.y = HOUSE.floorY + 1.34;
      player.yaw = 0;
      player.pitch = -0.06;
      world.setSofaBowlVisible(true);
      mountEl.classList.add('sleep-blur');
      updateTaskUi();
      return;
    }
    showToast('You can sit here once dinner & TV are ready');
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

btnSkipTasks.addEventListener('click', (e) => {
  e.currentTarget.blur();
  sound.unlock();
  skipTutorialTasks();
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
  advanceActiveDialogue();
});

elSlot1.addEventListener('click', (e) => {
  e.currentTarget.blur();
  sound.unlock();
  selectHotbarSlot(1);
});
elSlot2.addEventListener('click', (e) => {
  e.currentTarget.blur();
  sound.unlock();
  selectHotbarSlot(2);
});
elSlot3.addEventListener('click', (e) => {
  e.currentTarget.blur();
  sound.unlock();
  selectHotbarSlot(3);
});
btnInv.addEventListener('click', (e) => {
  e.currentTarget.blur();
  sound.unlock();
  toggleInventory();
});
btnInvClose.addEventListener('click', (e) => {
  e.currentTarget.blur();
  toggleInventory(false);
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
    if (invOpen) {
      toggleInventory(false);
      return;
    }
    if (gameState === 'playing') pauseGame();
    else if (gameState === 'paused') resumeGame();
    return;
  }

  if (gameState !== 'playing') return;

  if (isDialogueLocked()) {
    if (!e.repeat && (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      advanceActiveDialogue();
    }
    return;
  }

  if (!e.repeat && e.code === 'KeyI' && !isCutsceneLocked()) {
    e.preventDefault();
    toggleInventory();
    return;
  }

  if (invOpen) return;

  if (!e.repeat && !isCutsceneLocked()) {
    if (e.code === 'Digit1') selectHotbarSlot(1);
    if (e.code === 'Digit2') selectHotbarSlot(2);
    if (e.code === 'Digit3') selectHotbarSlot(3);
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
// 4. SIMULATION & RENDER LOOP (with software-WebGL afterDraw pacing!)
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

  if (parentsState === 'to_door') {
    const step = stepParentsToDoor(parentsToDoorProgress, dt);
    parentsToDoorProgress = step.progress;
    world.setParentsPose({
      motherX: step.motherX,
      fatherX: step.fatherX,
      z: step.z,
      yaw: step.yaw,
      mode: step.walking ? 'walking' : 'idle',
      visible: true,
      showBags: true,
    });
    if (step.done) {
      parentsState = 'idle';
      updateTaskUi();
      showToast('Mom & Dad are waiting by the front door');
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
      mode: step.walking ? 'walking' : 'idle',
      visible: !step.done,
      showBags: true,
    });
    if (step.done) {
      parentsState = 'gone';
      parentsWalkStarted = false;
      afterLeaveElapsed = 0;
      glitchPhase = 'waiting';
      lastGlitchTick = -1;
      updateTaskUi();
    }
  }

  // Post-leave 5s delay -> 10s colliding liminal house glitch + safe 1 Hz screen pulses -> monologue
  let shakeX = 0;
  let shakeY = 0;
  let shakeRoll = 0;
  if (parentsState === 'gone' && (glitchPhase === 'waiting' || glitchPhase === 'glitching')) {
    afterLeaveElapsed += dt;
    const gs = getGlitchState(afterLeaveElapsed);
    if (gs.phase === 'glitching') {
      if (glitchPhase !== 'glitching') {
        glitchPhase = 'glitching';
        keysHeld.clear();
        elPrompt.textContent = '';
        elGlitchOverlay.classList.remove('hidden');
        elGlitchOverlay.classList.add('active');
        mountEl.classList.add('glitch-frame');
        updateTaskUi();
        sound.playGlitchHit();
      }
      if (gs.tickIndex !== lastGlitchTick) {
        lastGlitchTick = gs.tickIndex;
        sound.playGlitchTick(gs.tickIndex);
        // Subtle deterministic band offsets per passing second
        const sign = gs.tickIndex % 2 === 0 ? 1 : -1;
        elGlitchOverlay.style.setProperty('--band-a-x', `${sign * (16 + ((gs.tickIndex * 7) % 14))}px`);
        elGlitchOverlay.style.setProperty('--band-b-x', `${-sign * (20 + ((gs.tickIndex * 11) % 18))}px`);
        elGlitchOverlay.style.setProperty('--band-c-x', `${sign * (12 + ((gs.tickIndex * 5) % 12))}px`);
      }

      // Apply colliding/phased house geometry (keeps clear bubble around player lens) & darker eerie liminal tint
      world.setGlitchAmount(gs.collideIntensity, elapsed, gs.tickPulse, player.x, player.z);
      const tint = Math.min(1, gs.collideIntensity * 0.88 + gs.tickPulse * 0.14);
      scene.background.lerpColors(_baseSkyCol, GLITCH_SKY_COL, tint);
      scene.fog.color.lerpColors(_baseFogCol, GLITCH_FOG_COL, tint);
      scene.fog.density = BASE_FOG_DENSITY + gs.collideIntensity * 0.032;
      renderer.toneMappingExposure = BASE_EXPOSURE - gs.collideIntensity * 0.24 + gs.tickPulse * 0.08;
      hemi.intensity = 0.65 - gs.collideIntensity * 0.34;
      // Safe 1 Hz interior light dip pulses (NO rapid strobe flashes)
      const lightDip = 0.55 + (1 - gs.tickPulse) * 1.45;
      livingGlow.intensity = lightDip;
      kitchenGlow.intensity = lightDip * 0.88;
      backGlow.intensity = lightDip * 0.82;

      // Safe 1 Hz screen frame pulse (zero rapid strobing)
      elGlitchOverlay.classList.toggle('pulse', gs.tickPulse > 0.08);
      if (gs.tickPulse > 0.05) {
        const s = (gs.tickIndex % 2 === 0 ? 1 : -1) * gs.tickPulse;
        mountEl.style.setProperty('--gx', `${(s * 12).toFixed(1)}px`);
        mountEl.style.setProperty('--gy', `${(Math.cos(gs.tickIndex * 2.1) * gs.tickPulse * 6.5).toFixed(1)}px`);
        mountEl.style.setProperty('--gskew', `${(s * 1.9).toFixed(2)}deg`);
        mountEl.style.setProperty('--gdesat', `${(0.42 + gs.tickPulse * 0.38).toFixed(2)}`);
        mountEl.style.setProperty('--gcontrast', `${(0.14 + gs.tickPulse * 0.24).toFixed(2)}`);
        mountEl.style.setProperty('--ghue', `${(s * 18).toFixed(1)}deg`);
      } else {
        mountEl.style.setProperty('--gx', '0px');
        mountEl.style.setProperty('--gy', '0px');
        mountEl.style.setProperty('--gskew', '0deg');
        mountEl.style.setProperty('--gdesat', '0.38');
        mountEl.style.setProperty('--gcontrast', '0.12');
        mountEl.style.setProperty('--ghue', '0deg');
      }

      // World shake strongest right at start + eerie aftershock per second
      const shakeAmp = gs.shakeStrength;
      shakeX = Math.sin(elapsed * 31) * 0.2 * shakeAmp;
      shakeY = Math.cos(elapsed * 27) * 0.14 * shakeAmp;
      shakeRoll = Math.sin(elapsed * 22) * 0.06 * shakeAmp;
    } else if (gs.phase === 'done') {
      clearGlitchVisuals();
      startPostGlitchMonologue();
    }
  }

  // Post-glitch story transitions: TV dinner -> sleep blur -> 3s black -> evening door knock -> hotel cutscene -> TV ending
  if (storyStage === 'watching_tv') {
    stageTimer += dt;
    const t = Math.min(1, stageTimer / 3.6);
    mountEl.style.setProperty('--sleep-blur', `${(t * t * 14).toFixed(2)}px`);
    mountEl.style.setProperty('--sleep-bright', `${(1 - t * 0.78).toFixed(2)}`);
    if (stageTimer >= 3.6) {
      storyStage = 'sleep_black';
      stageTimer = 0;
      setSleepOverlay(true);
      updateTaskUi();
    }
  } else if (storyStage === 'sleep_black') {
    stageTimer += dt;
    if (stageTimer >= 0.4 && !isEvening) {
      applyLightingPreset('evening');
      world.setSofaBowlVisible(false);
    }
    if (stageTimer >= 3.0) {
      // Lift blackout into evening cottage, KNOCK! KNOCK! at front door + small shake
      mountEl.classList.remove('sleep-blur');
      mountEl.style.removeProperty('--sleep-blur');
      mountEl.style.removeProperty('--sleep-bright');
      setSleepOverlay(false);
      sound.playDoorKnock();
      knockShakeTimer = 0.58;
      // Stand player up facing toward hallway / front door
      player.x = -2.8;
      player.z = 3.2;
      player.y = HOUSE.floorY + EYE_HEIGHT;
      player.yaw = -Math.PI * 0.56;
      player.pitch = -0.02;
      startDialogueStage('knock_wake');
    }
  } else if (storyStage === 'cut_to_hotel') {
    stageTimer += dt;
    if (stageTimer >= 0.75) {
      enterHotelScene(0);
    }
  } else if (storyStage === 'hotel') {
    const line = HOTEL_DIALOGUE[dialogueIndex];
    if (line.shot === 'father_walk') {
      hotelFatherWalkT = Math.min(1, hotelFatherWalkT + dt * 0.24);
      snapHotelCamera('father_walk');
    } else if (dialogueIndex >= 2) {
      hotelFatherWalkT = 1;
    }
    const twitchAmount = line.twitch ? 1.0 : 0.0;
    world.updateHotelScene({ fatherWalkT: hotelFatherWalkT, twitchAmount, elapsed });
    camera.position.lerp(hotelCamPos, 1 - Math.exp(-3.6 * dt));
    camera.lookAt(hotelCamLook);
    camera.updateMatrixWorld(true);
    return;
  } else if (storyStage === 'cut_to_ending') {
    stageTimer += dt;
    if (stageTimer >= 0.85) {
      enterEndingTvDinner();
    }
  } else if (storyStage === 'ending') {
    const swayYaw = Math.sin(elapsed * 0.28) * 0.03;
    const swayPitch = -0.06 + Math.sin(elapsed * 0.22) * 0.015;
    camera.position.set(player.x, player.y, player.z);
    camera.rotation.set(swayPitch, swayYaw, 0, 'YXZ');
    camera.updateMatrixWorld(true);
    return;
  }

  // Small door-knock wake shake
  if (knockShakeTimer > 0) {
    knockShakeTimer = Math.max(0, knockShakeTimer - dt);
    const amp = knockShakeTimer / 0.58;
    shakeX += Math.sin(elapsed * 42) * 0.08 * amp;
    shakeY += Math.cos(elapsed * 37) * 0.055 * amp;
    shakeRoll += Math.sin(elapsed * 29) * 0.018 * amp;
  }

  const movementLocked = invOpen || isDialogueLocked() || isCutsceneLocked();

  if (keysHeld.has('KeyJ')) player.yaw += dt * 1.9;
  if (keysHeld.has('KeyL')) player.yaw -= dt * 1.9;

  _forward.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  _right.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
  _move.set(0, 0, 0);
  if (!movementLocked) {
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

  const targetY =
    storyStage === 'watching_tv'
      ? HOUSE.floorY + 1.34
      : walkableFloorY(player.x, player.z) + EYE_HEIGHT;
  player.y = THREE.MathUtils.damp(player.y, targetY, 12, dt);

  const bob = movedDist > 0.001 ? Math.sin(player.bobDist * 3.1) * 0.04 : 0;
  camera.position.set(player.x + shakeX, player.y + bob + shakeY, player.z);
  camera.rotation.set(player.pitch, player.yaw, shakeRoll, 'YXZ');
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

  // Per-frame zero-GC camera frustum + distance culling for smooth FPS (skipped while inside hotel cutaway)
  camera.updateMatrixWorld();
  if (storyStage !== 'hotel' && storyStage !== 'cut_to_ending') {
    _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreenMatrix);
    world.updateCulling(_frustum, camera.position.x, camera.position.z, glitchPhase === 'glitching');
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

const params = new URLSearchParams(window.location.search);
const autostart = params.get('autostart') === '1';
const stageParam = params.get('stage');
resetRun();
if (autostart || stageParam) {
  startGame({ fresh: true, silent: true });
  if (stageParam === 'sofa') {
    player.x = -2.15;
    player.z = 1.95;
    player.yaw = 2.38;
    player.pitch = -0.14;
  } else if (stageParam === 'door') {
    for (const t of TASK_LIST) completedTasks.add(t.id);
    parentsState = 'idle';
    world.setParentsPose({
      motherX: PARENTS_START.motherX,
      fatherX: PARENTS_START.fatherX,
      z: PARENTS_START.z,
      yaw: Math.PI,
      mode: 'idle',
      visible: true,
      showBags: true,
    });
    updateTaskUi();
  } else if (stageParam === 'glitch') {
    for (const t of TASK_LIST) completedTasks.add(t.id);
    parentsState = 'gone';
    world.setParentsPose({
      motherX: 0,
      fatherX: 0,
      z: 22,
      yaw: 0,
      mode: 'idle',
      visible: false,
      showBags: true,
    });
    afterLeaveElapsed = GLITCH_DELAY_SEC + 0.85;
    glitchPhase = 'waiting';
    player.x = 0.0;
    player.z = 2.65;
    player.yaw = 0.58;
    player.pitch = -0.03;
    updateTaskUi();
  } else if (stageParam === 'monologue') {
    for (const t of TASK_LIST) completedTasks.add(t.id);
    parentsState = 'gone';
    world.setParentsPose({
      motherX: 0,
      fatherX: 0,
      z: 22,
      yaw: 0,
      mode: 'idle',
      visible: false,
      showBags: true,
    });
    afterLeaveElapsed = GLITCH_DELAY_SEC + GLITCH_DURATION_SEC + 0.1;
    startPostGlitchMonologue();
  } else if (stageParam === 'hotbar') {
    for (const t of TASK_LIST) completedTasks.add(t.id);
    parentsState = 'gone';
    world.setParentsPose({ motherX: 0, fatherX: 0, z: 22, yaw: 0, mode: 'idle', visible: false, showBags: false });
    glitchPhase = 'done';
    storyStage = 'take_food';
    player.x = 2.65;
    player.z = 2.6;
    player.yaw = -0.35;
    player.pitch = -0.04;
    updateTaskUi();
  } else if (stageParam === 'evening') {
    for (const t of TASK_LIST) completedTasks.add(t.id);
    parentsState = 'gone';
    world.setParentsPose({ motherX: 0, fatherX: 0, z: 22, yaw: 0, mode: 'idle', visible: false, showBags: false });
    glitchPhase = 'done';
    hasFood = true;
    selectedSlot = 1;
    tvOn = true;
    world.setTvOn(true);
    applyLightingPreset('evening');
    storyStage = 'check_door';
    player.x = 0.0;
    player.z = 2.5;
    player.yaw = Math.PI;
    player.pitch = -0.02;
    updateTaskUi();
  } else if (stageParam === 'hotel') {
    for (const t of TASK_LIST) completedTasks.add(t.id);
    parentsState = 'gone';
    world.setParentsPose({ motherX: 0, fatherX: 0, z: 22, yaw: 0, mode: 'idle', visible: false, showBags: false });
    glitchPhase = 'done';
    enterHotelScene(0);
  } else if (stageParam === 'hotel_twitch') {
    for (const t of TASK_LIST) completedTasks.add(t.id);
    parentsState = 'gone';
    world.setParentsPose({ motherX: 0, fatherX: 0, z: 22, yaw: 0, mode: 'idle', visible: false, showBags: false });
    glitchPhase = 'done';
    enterHotelScene(4);
  } else if (stageParam === 'ending') {
    for (const t of TASK_LIST) completedTasks.add(t.id);
    parentsState = 'gone';
    world.setParentsPose({ motherX: 0, fatherX: 0, z: 22, yaw: 0, mode: 'idle', visible: false, showBags: false });
    glitchPhase = 'done';
    hasFood = true;
    selectedSlot = 1;
    enterEndingTvDinner();
  }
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
