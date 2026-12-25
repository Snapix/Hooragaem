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
  BASEMENT,
  LIGHT_SWITCHES,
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
  CHAPTER_2_TITLE,
  CH2_KNOCK_DIALOGUE,
  BASEMENT_OPEN_DIALOGUE,
  CHAPTERS,
  CHECKPOINTS,
  GLITCH_DELAY_SEC,
  GLITCH_DURATION_SEC,
  areAllHouseLightsOff,
  hasEnoughCh2LightsOn,
  isSteppedIntoBasement,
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

function getCameraFov(w, h) {
  const aspect = w / Math.max(1, h);
  if (aspect < 0.75) return 82;
  if (aspect < 1.0) return 75;
  return 68;
}

const camera = new THREE.PerspectiveCamera(
  getCameraFov(window.innerWidth, window.innerHeight),
  window.innerWidth / window.innerHeight,
  0.1,
  98
);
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

// Soft studio environment reflections (skip heavy PMREM cube-lookup on software CPU renderers)
if (!isSoftwareGl) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.22;
  pmrem.dispose();
}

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

// Per-room interior PointLights controlled by wall switches
const ROOM_LIGHT_SPECS = {
  hallway: { x: 0, z: 0.2, dayCol: 0xe8cfa8, eveCol: 0xffb870, midCol: 0xffc680, dayInt: 1.85, eveInt: 0.92, midInt: 1.95 },
  living: { x: -4.2, z: 2.5, dayCol: 0xe8cfa8, eveCol: 0xffb870, midCol: 0xffbe76, dayInt: 2.1, eveInt: 0.95, midInt: 1.25 },
  kitchen: { x: 4.2, z: 2.5, dayCol: 0xede0c2, eveCol: 0xffd296, midCol: 0xffcc8a, dayInt: 2.1, eveInt: 0.84, midInt: 1.25 },
  bedroom: { x: -4.2, z: -2.5, dayCol: 0xe6d1b0, eveCol: 0xffb870, midCol: 0xffbe76, dayInt: 1.85, eveInt: 0.72, midInt: 1.15 },
  bathroom: { x: 4.2, z: -2.9, dayCol: 0xe8e2d5, eveCol: 0xffcb8c, midCol: 0xffd296, dayInt: 1.75, eveInt: 0.7, midInt: 1.15 },
};
const roomLights = {};
for (const [roomId, spec] of Object.entries(ROOM_LIGHT_SPECS)) {
  const pt = new THREE.PointLight(spec.dayCol, spec.dayInt, 10.5, 2);
  pt.position.set(spec.x, HOUSE.floorY + 2.75, spec.z);
  scene.add(pt);
  roomLights[roomId] = pt;
}

// Portable lantern / flashlight attached to camera
// Keep SpotLight visible=true and toggle via intensity so no mid-frame shader recompile hitch happens
const flashlight = new THREE.SpotLight(0xf0e3c5, 0, 18, Math.PI / 5, 0.55, 1.4);
flashlight.visible = true;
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
const elDialogueText = document.querySelector('#dialogue-text');
const elDialogueCursor = document.querySelector('#dialogue-cursor');
const elDialogueNextHint = document.querySelector('#dialogue-next-hint');
const elGlitchOverlay = document.querySelector('#glitch-overlay');
const elSleepOverlay = document.querySelector('#sleep-overlay');
const elChapterTitle = document.querySelector('#chapter-title');
const elCh2EndCard = document.querySelector('#ch2-end-card');
const btnEndChapters = document.querySelector('#btn-end-chapters');
const btnEndMenu = document.querySelector('#btn-end-menu');
const btnSkipTasks = document.querySelector('#btn-skip-tasks');
const btnDevCp = document.querySelector('#btn-dev-cp');
const btnContinue = document.querySelector('#btn-continue');
const btnChapters = document.querySelector('#btn-chapters');
const btnMenuRestart = document.querySelector('#btn-menu-restart');
const elMenuSaveNote = document.querySelector('#menu-save-note');
const elChaptersModal = document.querySelector('#chapters-modal');
const elChapterList = document.querySelector('#chapter-list');
const elCheckpointList = document.querySelector('#checkpoint-list');
const btnChaptersClose = document.querySelector('#btn-chapters-close');
const btnPauseChapters = document.querySelector('#pause-chapters-btn');
const elHotbar = document.querySelector('#hotbar');
const elSlot1 = document.querySelector('#slot-1');
const elSlot2 = document.querySelector('#slot-2');
const elSlot3 = document.querySelector('#slot-3');
const btnInv = document.querySelector('#btn-inv');
const elInvModal = document.querySelector('#inventory-modal');
const elInvList = document.querySelector('#inv-list');
const btnInvClose = document.querySelector('#btn-inv-close');
const elCrosshair = document.querySelector('#crosshair');
const elTitleHint = document.querySelector('#title-hint');
const elTouchControls = document.querySelector('#touch-controls');
const elTouchMovePad = document.querySelector('#touch-move-pad');
const elTouchMoveKnob = document.querySelector('#touch-move-knob');
const btnTouchUse = document.querySelector('#btn-touch-use');
const elTouchUseLabel = document.querySelector('#touch-use-label');

const paramsInit = new URLSearchParams(window.location.search);
const isTouchUi = (() => {
  if (paramsInit.get('touch') === '1') return true;
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const hasTouch = (navigator.maxTouchPoints || 0) > 0;
  return coarse || (hasTouch && window.innerWidth <= 1024);
})();
if (isTouchUi && elTitleHint) {
  elTitleHint.textContent = 'Left Stick Move  ·  Drag Right Look  ·  Tap Use Interact';
}
document.body.classList.toggle('touch-ui', isTouchUi);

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

// Save checkpoint persistence & boxless typewriter state
const SAVE_KEY = 'uninvited_save_v1';
let lastSavedCheckpoint = 'start';
let chaptersModalOpen = false;
let typewriterTimer = 0;
let typewriterFullText = '';
let typewriterIndex = 0;
let typewriterDone = true;

// Multi-touch virtual joystick & camera look state
const touchMove = { pointerId: null, originX: 0, originY: 0, x: 0, y: 0, maxR: 38 };
const touchLook = { pointerId: null, lastX: 0, lastY: 0 };

function resetMoveStick() {
  touchMove.pointerId = null;
  touchMove.x = 0;
  touchMove.y = 0;
  elTouchMovePad?.classList.remove('active');
  if (elTouchMoveKnob) {
    elTouchMoveKnob.style.transform = 'translate3d(0px, 0px, 0px)';
  }
}

function resetTouchControls() {
  resetMoveStick();
  touchLook.pointerId = null;
}

// Hotbar, inventory, TV, evening & post-glitch story chapter state
let hasFood = false;
let selectedSlot = 2; // 1 = food, 2 = flashlight, 3 = key
let invOpen = false;
let tvOn = false;
let isEvening = false;
let lightingMode = 'day'; // 'day' | 'evening' | 'midnight' | 'hotel'
const houseLights = {
  hallway: true,
  living: true,
  kitchen: true,
  bedroom: true,
  bathroom: true,
};
let storyStage = 'none'; // 'none' | 'take_food' | 'tv_sit' | 'watching_tv' | 'sleep_black' | 'knock_wake' | 'check_door' | 'door_lines' | 'cut_to_hotel' | 'hotel' | 'cut_to_ending' | 'ending' | 'midnight_sleep' | 'ch2_title' | 'ch2_wake_lines' | 'ch2_lights' | 'ch2_basement_lines' | 'enter_basement' | 'ch2_blackout'
let stageTimer = 0;
let ch2EndTimer = 0;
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
  if (state === 'title') {
    stopTypewriter();
    elDialogue.classList.add('hidden');
    elInvModal.classList.add('hidden');
    invOpen = false;
    setSleepOverlay(false);
    setChapterTitle('');
    refreshMenuSaveUi();
  }
  if (state !== 'playing') {
    keysHeld.clear();
    draggingLook = false;
    resetTouchControls();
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

function refreshRoomLight(roomId) {
  const pt = roomLights[roomId];
  const spec = ROOM_LIGHT_SPECS[roomId];
  if (!pt || !spec) return;
  if (lightingMode === 'hotel' || !houseLights[roomId]) {
    pt.intensity = 0;
    return;
  }
  if (lightingMode === 'midnight') {
    pt.color.setHex(spec.midCol);
    pt.intensity = spec.midInt;
  } else if (lightingMode === 'evening') {
    pt.color.setHex(spec.eveCol);
    pt.intensity = spec.eveInt;
  } else {
    pt.color.setHex(spec.dayCol);
    pt.intensity = spec.dayInt;
  }
}

function setRoomLightState(roomId, on) {
  houseLights[roomId] = Boolean(on);
  world.setRoomLight(roomId, houseLights[roomId]);
  refreshRoomLight(roomId);
}

function setAllRoomLights(on) {
  for (const sw of LIGHT_SWITCHES) {
    setRoomLightState(sw.id, on);
  }
}

function applyLightingPreset(mode) {
  lightingMode = mode;
  if (mode === 'midnight') {
    isEvening = true;
    world.setEvening(true);
    scene.background.setHex(0x0b0f18);
    scene.fog.color.setHex(0x0e131e);
    scene.fog.density = 0.024;
    hemi.color.setHex(0x283552);
    hemi.groundColor.setHex(0x0d1014);
    hemi.intensity = 0.11;
    sun.color.setHex(0x6d87b8);
    sun.intensity = 0.09;
    rimLight.intensity = 0.04;
    renderer.toneMappingExposure = 0.74;
    scene.environmentIntensity = 0.04;
  } else if (mode === 'evening') {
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
    renderer.toneMappingExposure = BASE_EXPOSURE;
    scene.environmentIntensity = 0.22;
  }
  for (const sw of LIGHT_SWITCHES) {
    refreshRoomLight(sw.id);
  }
}

function setSleepOverlay(active) {
  elSleepOverlay.classList.toggle('hidden', !active);
  if (active) {
    elSleepOverlay.classList.add('active');
  } else {
    elSleepOverlay.classList.remove('active');
    clearTimeout(ch2EndTimer);
    ch2EndTimer = 0;
    elCh2EndCard?.classList.add('hidden');
  }
}

function setChapterTitle(text) {
  if (text) {
    elChapterTitle.textContent = text;
    elChapterTitle.classList.remove('hidden');
  } else {
    elChapterTitle.textContent = '';
    elChapterTitle.classList.add('hidden');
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
    storyStage === 'ending' ||
    storyStage === 'ch2_title' ||
    storyStage === 'ch2_wake_lines' ||
    storyStage === 'ch2_basement_lines' ||
    storyStage === 'ch2_blackout';

  elHotbar.classList.toggle('hidden', hideHotbar);
  elCrosshair.classList.toggle('hidden', hideHotbar || invOpen);
  const showTouch = isTouchUi && !hideHotbar && !invOpen;
  elTouchControls.classList.toggle('hidden', !showTouch);
  if (!showTouch) resetTouchControls();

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

  const storyObj = getStoryObjective(storyStage, { tvOn, houseLights });
  if (storyObj) {
    elTaskPanel.classList.remove('hidden');
    elTaskProgress.textContent = storyObj.progress;
    elActiveTaskLabel.textContent = storyObj.label;
    if (storyObj.meta) {
      elActiveTaskMeta.textContent = storyObj.meta;
      elActiveTaskMeta.classList.remove('hidden');
    } else {
      elActiveTaskMeta.textContent = '';
      elActiveTaskMeta.classList.add('hidden');
    }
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
    storyStage === 'ending' ||
    storyStage === 'ch2_title' ||
    storyStage === 'ch2_wake_lines' ||
    storyStage === 'ch2_basement_lines' ||
    storyStage === 'ch2_blackout'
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
    saveCheckpoint('door');
    triggerParentsToFrontDoor();
  } else {
    if (id === 'rooms') saveCheckpoint('task_microwave');
    else if (id === 'microwave') saveCheckpoint('task_generator');
    else if (id === 'generator') saveCheckpoint('task_ac');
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
  if (id === BASEMENT.doorId) {
    world.setBasementLightOn(open);
  }
  sound.playDoor(open);
}

function getActiveDialogueList() {
  if (parentsState === 'talking') return PARENT_DIALOGUE;
  if (glitchPhase === 'monologue') return POST_GLITCH_DIALOGUE;
  if (storyStage === 'knock_wake') return KNOCK_WAKE_DIALOGUE;
  if (storyStage === 'door_lines') return DOOR_CHECK_DIALOGUE;
  if (storyStage === 'hotel') return HOTEL_DIALOGUE;
  if (storyStage === 'ch2_wake_lines') return CH2_KNOCK_DIALOGUE;
  if (storyStage === 'ch2_basement_lines') return BASEMENT_OPEN_DIALOGUE;
  return null;
}

function getSavedCheckpointId() {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.checkpointId === 'string') {
      if (CHECKPOINTS.some((cp) => cp.id === parsed.checkpointId)) {
        return parsed.checkpointId;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function saveCheckpoint(checkpointId) {
  lastSavedCheckpoint = checkpointId;
  try {
    window.localStorage.setItem(
      SAVE_KEY,
      JSON.stringify({ checkpointId, savedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota/privacy failures
  }
  refreshMenuSaveUi();
}

function clearSavedCheckpoint() {
  lastSavedCheckpoint = 'start';
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch {
    // Ignore storage failures
  }
  refreshMenuSaveUi();
}

function refreshMenuSaveUi() {
  const saved = getSavedCheckpointId();
  if (btnContinue) btnContinue.disabled = !saved;
  if (elMenuSaveNote) {
    if (!saved) {
      elMenuSaveNote.textContent = '';
    } else {
      const cp = CHECKPOINTS.find((c) => c.id === saved);
      elMenuSaveNote.textContent = cp ? `Saved · ${cp.chapter} — ${cp.label}` : '';
    }
  }
}

function renderChaptersModal() {
  if (!elChapterList || !elCheckpointList) return;
  const saved = getSavedCheckpointId() || lastSavedCheckpoint;
  elChapterList.innerHTML = '';
  for (const ch of CHAPTERS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chapter-row';
    const top = document.createElement('div');
    top.className = 'chapter-row-top';
    const num = document.createElement('span');
    num.className = 'chapter-num';
    num.textContent = ch.num;
    const title = document.createElement('span');
    title.className = 'chapter-title-text';
    title.textContent = ch.title;
    top.appendChild(num);
    top.appendChild(title);
    const desc = document.createElement('div');
    desc.className = 'chapter-desc';
    desc.textContent = ch.desc;
    btn.appendChild(top);
    btn.appendChild(desc);
    btn.addEventListener('click', () => {
      sound.unlock();
      toggleChaptersModal(false);
      loadCheckpoint(ch.checkpointId);
    });
    elChapterList.appendChild(btn);
  }

  elCheckpointList.innerHTML = '';
  for (const cp of CHECKPOINTS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cp-btn${saved === cp.id ? ' active' : ''}`;
    btn.dataset.checkpoint = cp.id;
    const tag = document.createElement('span');
    tag.className = 'cp-ch';
    tag.textContent = cp.chapter;
    const lbl = document.createElement('span');
    lbl.className = 'cp-label';
    lbl.textContent = cp.label;
    btn.appendChild(tag);
    btn.appendChild(lbl);
    btn.addEventListener('click', () => {
      sound.unlock();
      toggleChaptersModal(false);
      loadCheckpoint(cp.id);
    });
    elCheckpointList.appendChild(btn);
  }
}

function toggleChaptersModal(forceOpen) {
  const next = typeof forceOpen === 'boolean' ? forceOpen : !chaptersModalOpen;
  chaptersModalOpen = next;
  elChaptersModal.classList.toggle('hidden', !chaptersModalOpen);
  if (chaptersModalOpen) {
    keysHeld.clear();
    resetTouchControls();
    if (document.pointerLockElement === renderer.domElement) {
      document.exitPointerLock?.();
    }
    renderChaptersModal();
  }
}

function stopTypewriter() {
  clearTimeout(typewriterTimer);
  typewriterTimer = 0;
  typewriterDone = true;
  if (elDialogueCursor) elDialogueCursor.classList.add('idle');
}

function finishTypewriterNow() {
  clearTimeout(typewriterTimer);
  typewriterTimer = 0;
  typewriterIndex = typewriterFullText.length;
  typewriterDone = true;
  elDialogueText.textContent = typewriterFullText;
  if (elDialogueCursor) elDialogueCursor.classList.add('idle');
  if (elDialogueNextHint) elDialogueNextHint.classList.remove('hidden');
}

function startTypewriter(text) {
  stopTypewriter();
  typewriterFullText = text || '';
  typewriterIndex = 0;
  typewriterDone = false;
  elDialogueText.textContent = '';
  if (elDialogueCursor) elDialogueCursor.classList.remove('idle');
  if (elDialogueNextHint) elDialogueNextHint.classList.add('hidden');

  const step = () => {
    if (typewriterDone) return;
    if (typewriterIndex >= typewriterFullText.length) {
      finishTypewriterNow();
      return;
    }
    const ch = typewriterFullText[typewriterIndex++];
    elDialogueText.textContent = typewriterFullText.slice(0, typewriterIndex);
    let delay = 24;
    if (ch === '.' || ch === '?' || ch === '!') delay = 165;
    else if (ch === ',' || ch === '—') delay = 90;
    typewriterTimer = window.setTimeout(step, delay);
  };
  typewriterTimer = window.setTimeout(step, 35);
}

function updateDialogueUi() {
  const list = getActiveDialogueList();
  if (!list) {
    stopTypewriter();
    elDialogue.classList.add('hidden');
    return;
  }
  const line = list[dialogueIndex];
  elDialogueSpeaker.textContent = `${line.speaker}:`;
  elDialogueSpeaker.dataset.role = line.role;
  elDialogue.classList.remove('hidden');
  startTypewriter(line.text);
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
  if (!typewriterDone) {
    finishTypewriterNow();
    return;
  }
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
      saveCheckpoint('glitch');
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
      saveCheckpoint('hotbar');
      updateDialogueUi();
      updateTaskUi();
      showToast('Take out food from the oven');
    }
    return;
  }
  if (storyStage === 'knock_wake') {
    if (dialogueIndex + 1 < KNOCK_WAKE_DIALOGUE.length) {
      dialogueIndex += 1;
      updateDialogueUi();
    } else {
      storyStage = 'check_door';
      saveCheckpoint('evening');
      updateDialogueUi();
      updateTaskUi();
      showToast('Check who is at the front door');
    }
    return;
  }
  if (storyStage === 'door_lines') {
    if (dialogueIndex + 1 < DOOR_CHECK_DIALOGUE.length) {
      dialogueIndex += 1;
      updateDialogueUi();
    } else {
      storyStage = 'cut_to_hotel';
      stageTimer = 0;
      saveCheckpoint('hotel');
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
      saveCheckpoint('midnight');
      updateDialogueUi();
      updateTaskUi();
      setSleepOverlay(true);
    }
    return;
  }
  if (storyStage === 'ch2_wake_lines') {
    if (dialogueIndex + 1 < CH2_KNOCK_DIALOGUE.length) {
      dialogueIndex += 1;
      updateDialogueUi();
    } else {
      storyStage = 'ch2_lights';
      saveCheckpoint('ch2_lights');
      updateDialogueUi();
      updateTaskUi();
      showToast('Turn on house lights & check the hallway');
    }
    return;
  }
  if (storyStage === 'ch2_basement_lines') {
    if (dialogueIndex + 1 < BASEMENT_OPEN_DIALOGUE.length) {
      dialogueIndex += 1;
      updateDialogueUi();
    } else {
      storyStage = 'enter_basement';
      saveCheckpoint('basement_open');
      updateDialogueUi();
      updateTaskUi();
      showToast('Enter the basement');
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
  setChapterTitle('');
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
  stageTimer = 0;
  world.setHotelActive(false);
  applyLightingPreset('evening');
  tvOn = true;
  world.setTvOn(true);
  world.setSofaBowlVisible(true);
  setDoorOpen('front', false);
  setSleepOverlay(false);
  setChapterTitle('');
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

function enterMidnightSleep() {
  storyStage = 'midnight_sleep';
  stageTimer = 0;
  world.setHotelActive(false);
  tvOn = false;
  world.setTvOn(false);
  world.setSofaBowlVisible(false);
  applyLightingPreset('midnight');
  setAllRoomLights(true);
  world.setBasementLightOn(false);
  world.setDoorImmediate(BASEMENT.doorId, false);
  openDoorIds.delete(BASEMENT.doorId);
  setDoorOpen('front', false);
  setSleepOverlay(false);
  setChapterTitle('');
  mountEl.classList.remove('sleep-blur');
  mountEl.style.removeProperty('--sleep-blur');
  mountEl.style.removeProperty('--sleep-bright');
  player.x = -2.75;
  player.z = 3.15;
  player.y = HOUSE.floorY + EYE_HEIGHT;
  player.yaw = -0.62;
  player.pitch = -0.02;
  camera.position.set(player.x, player.y, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
  camera.updateMatrixWorld(true);
  lastZone = getZoneName(player.x, player.z, player.y - EYE_HEIGHT);
  elZone.textContent = lastZone;
  updateTaskUi();
  showToast('Midnight — turn off all lights & go to sleep');
}

function enterChapter2BasementDiscovery() {
  world.setHotelActive(false);
  tvOn = false;
  world.setTvOn(false);
  world.setSofaBowlVisible(false);
  applyLightingPreset('midnight');
  setAllRoomLights(true);
  world.setDoorImmediate(BASEMENT.doorId, true);
  openDoorIds.add(BASEMENT.doorId);
  world.setBasementLightOn(true);
  setSleepOverlay(false);
  setChapterTitle('');
  player.x = -0.8;
  player.z = -0.75;
  player.y = HOUSE.floorY + EYE_HEIGHT;
  player.yaw = -Math.PI / 2;
  player.pitch = -0.22;
  camera.position.set(player.x, player.y, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
  camera.updateMatrixWorld(true);
  startDialogueStage('ch2_basement_lines');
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
  applyLightingPreset(lightingMode === 'midnight' ? 'midnight' : isEvening ? 'evening' : 'day');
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
  lightingMode = 'day';
  setSleepOverlay(false);
  setChapterTitle('');
  mountEl.classList.remove('sleep-blur');
  mountEl.style.removeProperty('--sleep-blur');
  mountEl.style.removeProperty('--sleep-bright');
  clearGlitchVisuals();
  world.setHotelActive(false);
  world.setEvening(false);
  world.setBasementLightOn(false);
  setAllRoomLights(true);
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
    // Avoid showing "Close Basement door" or adjacent "Open Bathroom door" while walking into the open stairwell
    if (storyStage === 'enter_basement' && (d.id === BASEMENT.doorId || d.id === 'bathroom') && player.z > -1.65 && player.z < 0.05) {
      continue;
    }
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

  for (const sw of LIGHT_SWITCHES) {
    const swDist = Math.hypot(player.x - sw.x, player.z - sw.z);
    if (swDist < 2.1 && isFacing(sw.x, sw.z, 0.25) && swDist < bestDist) {
      bestDist = swDist;
      best = { kind: 'switch', meta: { id: sw.id, label: sw.label } };
    }
  }

  const bedDist = Math.hypot(player.x - INTERACT_TARGETS.bed.x, player.z - INTERACT_TARGETS.bed.z);
  if (bedDist < INTERACT_TARGETS.bed.interactRange && isFacing(INTERACT_TARGETS.bed.x, INTERACT_TARGETS.bed.z, 0.22) && bedDist < bestDist) {
    bestDist = bedDist;
    best = { kind: 'bed', meta: { label: INTERACT_TARGETS.bed.label } };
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
    chaptersModalOpen ||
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
    storyStage === 'ending' ||
    storyStage === 'ch2_title' ||
    storyStage === 'ch2_wake_lines' ||
    storyStage === 'ch2_basement_lines' ||
    storyStage === 'ch2_blackout';
  if (lockedUi) return '';
  if (target.kind === 'parents') {
    return parentsState === 'sitting' ? '[E] Mom & Dad (talking)' : '[E] Talk to Mom & Dad';
  }
  if (target.kind === 'door') {
    return `[E] ${target.door.open ? 'Close' : 'Open'} ${target.door.label}`;
  }
  if (target.kind === 'switch') {
    const isOn = Boolean(houseLights[target.meta.id]);
    return `[E] ${isOn ? 'Turn off' : 'Turn on'} ${target.meta.label}`;
  }
  if (target.kind === 'bed') {
    if (storyStage === 'midnight_sleep') {
      return areAllHouseLightsOff(houseLights) ? '[E] Go to sleep' : 'Turn off all house lights first';
    }
    return '[E] Bed';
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
    storyStage === 'hotel' ||
    storyStage === 'ch2_wake_lines' ||
    storyStage === 'ch2_basement_lines'
  );
}

function isCutsceneLocked() {
  return (
    glitchPhase === 'glitching' ||
    storyStage === 'watching_tv' ||
    storyStage === 'sleep_black' ||
    storyStage === 'cut_to_hotel' ||
    storyStage === 'cut_to_ending' ||
    storyStage === 'ending' ||
    storyStage === 'ch2_title' ||
    storyStage === 'ch2_blackout'
  );
}

function triggerInteract() {
  if (isDialogueLocked()) {
    advanceActiveDialogue();
    return;
  }
  if (isCutsceneLocked() || invOpen || chaptersModalOpen || interactCooldown > 0) return;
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

  if (target.kind === 'switch') {
    const swId = target.meta.id;
    const next = !houseLights[swId];
    setRoomLightState(swId, next);
    sound.playLightSwitch(next);
    interactCooldown = 0.22;
    updateTaskUi();
    if (storyStage === 'midnight_sleep') {
      if (areAllHouseLightsOff(houseLights)) {
        showToast('All lights off — go to the bedroom to sleep');
      } else {
        showToast(`${target.meta.label} ${next ? 'on' : 'off'}`);
      }
    } else if (storyStage === 'ch2_lights' && hasEnoughCh2LightsOn(houseLights)) {
      showToast('Check the hallway');
    } else {
      showToast(`${target.meta.label} ${next ? 'on' : 'off'}`);
    }
    return;
  }

  if (target.kind === 'bed') {
    interactCooldown = 0.3;
    if (storyStage === 'midnight_sleep') {
      if (!areAllHouseLightsOff(houseLights)) {
        showToast('Turn off all the house lights first');
        return;
      }
      storyStage = 'ch2_title';
      stageTimer = 0;
      keysHeld.clear();
      elPrompt.textContent = '';
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
      setSleepOverlay(true);
      setChapterTitle(CHAPTER_2_TITLE);
      // Silently open the basement door while the player sleeps
      world.setDoorImmediate(BASEMENT.doorId, true);
      openDoorIds.add(BASEMENT.doorId);
      world.setBasementLightOn(true);
      player.x = -3.85;
      player.z = -2.4;
      player.y = HOUSE.floorY + EYE_HEIGHT;
      player.yaw = -Math.PI / 2;
      player.pitch = -0.02;
      updateTaskUi();
      return;
    }
    showToast('You are not ready to sleep yet');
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
  flashlight.intensity = player.flash ? 24 : 0;
  sound.playFlashlight(player.flash);
  showToast(player.flash ? 'Lantern on' : 'Lantern off');
}

function updateMuteUi() {
  elMuteWaves.classList.toggle('hidden', sound.muted);
  elMuteSlash.classList.toggle('hidden', !sound.muted);
}

// Button handlers
document.querySelector('#start').addEventListener('click', () => {
  sound.unlock();
  startGame({ fresh: true });
});
btnContinue?.addEventListener('click', () => {
  sound.unlock();
  const saved = getSavedCheckpointId();
  if (saved) loadCheckpoint(saved);
  else startGame({ fresh: true });
});
btnChapters?.addEventListener('click', () => {
  sound.unlock();
  toggleChaptersModal(true);
});
btnMenuRestart?.addEventListener('click', () => {
  sound.unlock();
  clearSavedCheckpoint();
  startGame({ fresh: true });
});
btnChaptersClose?.addEventListener('click', () => toggleChaptersModal(false));
btnPauseChapters?.addEventListener('click', () => {
  sound.unlock();
  toggleChaptersModal(true);
});
btnDevCp?.addEventListener('click', (e) => {
  e.currentTarget.blur();
  sound.unlock();
  toggleChaptersModal(true);
});

document.querySelector('#resume').addEventListener('click', () => resumeGame());
document.querySelector('#pause-restart').addEventListener('click', () => {
  clearSavedCheckpoint();
  startGame({ fresh: true });
});
document.querySelector('#pause-title-btn').addEventListener('click', () => {
  resetRun();
  setBodyState('title');
});
btnEndChapters?.addEventListener('click', () => {
  sound.unlock();
  toggleChaptersModal(true);
});
btnEndMenu?.addEventListener('click', () => {
  sound.unlock();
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
elDialogue.addEventListener('click', () => {
  sound.unlock();
  if (isDialogueLocked()) advanceActiveDialogue();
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
elPrompt.addEventListener('click', (e) => {
  e.currentTarget.blur();
  sound.unlock();
  triggerInteract();
});
btnTouchUse.addEventListener('click', (e) => {
  e.currentTarget.blur();
  sound.unlock();
  triggerInteract();
});

// Prevent pinch zoom & Safari gesture zoom while playing
window.addEventListener(
  'gesturestart',
  (e) => {
    if (gameState === 'playing') e.preventDefault();
  },
  { passive: false }
);

// Virtual analog thumbstick (multi-touch pointer tracking)
function updateMoveKnobFromClient(clientX, clientY) {
  const dx = clientX - touchMove.originX;
  const dy = clientY - touchMove.originY;
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(dist, touchMove.maxR);
  const nx = dist > 0.001 ? dx / dist : 0;
  const ny = dist > 0.001 ? dy / dist : 0;
  const ox = nx * clamped;
  const oy = ny * clamped;
  elTouchMoveKnob.style.transform = `translate3d(${ox.toFixed(1)}px, ${oy.toFixed(1)}px, 0px)`;
  const norm = clamped / touchMove.maxR;
  if (norm < 0.14) {
    touchMove.x = 0;
    touchMove.y = 0;
  } else {
    const scaled = (norm - 0.14) / 0.86;
    touchMove.x = nx * scaled;
    touchMove.y = ny * scaled;
  }
}

elTouchMovePad.addEventListener('pointerdown', (e) => {
  if (gameState !== 'playing' || touchMove.pointerId !== null) return;
  e.preventDefault();
  e.stopPropagation();
  sound.unlock();
  touchMove.pointerId = e.pointerId;
  const rect = elTouchMovePad.getBoundingClientRect();
  touchMove.originX = rect.left + rect.width * 0.5;
  touchMove.originY = rect.top + rect.height * 0.5;
  touchMove.maxR = Math.max(28, rect.width * 0.36);
  elTouchMovePad.classList.add('active');
  elTouchMovePad.setPointerCapture?.(e.pointerId);
  updateMoveKnobFromClient(e.clientX, e.clientY);
});

elTouchMovePad.addEventListener('pointermove', (e) => {
  if (e.pointerId !== touchMove.pointerId) return;
  e.preventDefault();
  updateMoveKnobFromClient(e.clientX, e.clientY);
});

const releaseMoveStick = (e) => {
  if (e.pointerId !== touchMove.pointerId) return;
  resetMoveStick();
};
elTouchMovePad.addEventListener('pointerup', releaseMoveStick);
elTouchMovePad.addEventListener('pointercancel', releaseMoveStick);
elTouchMovePad.addEventListener('lostpointercapture', releaseMoveStick);

// Multi-touch camera look on canvas (independent from joystick pointer)
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch' || gameState !== 'playing') return;
  if (touchLook.pointerId !== null) return;
  e.preventDefault();
  sound.unlock();
  touchLook.pointerId = e.pointerId;
  touchLook.lastX = e.clientX;
  touchLook.lastY = e.clientY;
  renderer.domElement.setPointerCapture?.(e.pointerId);
});

renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.pointerId !== touchLook.pointerId || gameState !== 'playing') return;
  e.preventDefault();
  const dx = e.clientX - touchLook.lastX;
  const dy = e.clientY - touchLook.lastY;
  touchLook.lastX = e.clientX;
  touchLook.lastY = e.clientY;
  player.yaw -= dx * 0.0056;
  player.pitch = THREE.MathUtils.clamp(player.pitch - dy * 0.0046, -1.25, 1.25);
});

const releaseTouchLook = (e) => {
  if (e.pointerId !== touchLook.pointerId) return;
  touchLook.pointerId = null;
};
renderer.domElement.addEventListener('pointerup', releaseTouchLook);
renderer.domElement.addEventListener('pointercancel', releaseTouchLook);
renderer.domElement.addEventListener('lostpointercapture', releaseTouchLook);

// PointerLock OR smooth drag look on the canvas (desktop mouse)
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
    if (chaptersModalOpen) {
      toggleChaptersModal(false);
      return;
    }
    if (invOpen) {
      toggleInventory(false);
      return;
    }
    if (gameState === 'playing') pauseGame();
    else if (gameState === 'paused') resumeGame();
    return;
  }

  if (gameState !== 'playing' || chaptersModalOpen) return;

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
  resetTouchControls();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    keysHeld.clear();
    draggingLook = false;
    resetTouchControls();
  }
});

renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
});
renderer.domElement.addEventListener('webglcontextrestored', () => {
  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }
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
      const lightDip = 0.55 + (1 - gs.tickPulse) * 1.35;
      for (const sw of LIGHT_SWITCHES) {
        if (houseLights[sw.id]) {
          roomLights[sw.id].intensity = lightDip * (sw.id === 'living' ? 1.0 : 0.86);
        }
      }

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
    stageTimer += dt;
    if (stageTimer >= 2.8) {
      enterMidnightSleep();
      return;
    }
    const swayYaw = Math.sin(elapsed * 0.28) * 0.03;
    const swayPitch = -0.06 + Math.sin(elapsed * 0.22) * 0.015;
    camera.position.set(player.x, player.y, player.z);
    camera.rotation.set(swayPitch, swayYaw, 0, 'YXZ');
    camera.updateMatrixWorld(true);
    return;
  } else if (storyStage === 'ch2_title') {
    stageTimer += dt;
    if (stageTimer >= 3.0) {
      setChapterTitle('');
      setSleepOverlay(false);
      sound.playHeavyBasementKnock();
      knockShakeTimer = 0.85;
      startDialogueStage('ch2_wake_lines');
    }
    camera.position.set(player.x, player.y, player.z);
    camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
    camera.updateMatrixWorld(true);
    return;
  } else if (storyStage === 'ch2_blackout') {
    camera.position.set(player.x, player.y, player.z);
    camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
    camera.updateMatrixWorld(true);
    return;
  }

  // Small door-knock wake shake
  if (knockShakeTimer > 0) {
    knockShakeTimer = Math.max(0, knockShakeTimer - dt);
    const amp = Math.min(1, knockShakeTimer / 0.58);
    shakeX += Math.sin(elapsed * 42) * 0.08 * amp;
    shakeY += Math.cos(elapsed * 37) * 0.055 * amp;
    shakeRoll += Math.sin(elapsed * 29) * 0.018 * amp;
  }

  const movementLocked = invOpen || chaptersModalOpen || isDialogueLocked() || isCutsceneLocked();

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
    if (touchMove.x !== 0 || touchMove.y !== 0) {
      _move.addScaledVector(_right, touchMove.x);
      _move.addScaledVector(_forward, -touchMove.y);
    }
  }

  let movedDist = 0;
  if (_move.lengthSq() > 0) {
    const moveScale = Math.min(1, _move.length());
    _move.normalize().multiplyScalar(player.speed * moveScale * dt);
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

  const currentFeetY = player.y - EYE_HEIGHT;
  const targetY =
    storyStage === 'watching_tv'
      ? HOUSE.floorY + 1.34
      : walkableFloorY(player.x, player.z, currentFeetY) + EYE_HEIGHT;
  player.y = THREE.MathUtils.damp(player.y, targetY, 12, dt);

  const bob = movedDist > 0.001 ? Math.sin(player.bobDist * 3.1) * 0.04 : 0;
  camera.position.set(player.x + shakeX, player.y + bob + shakeY, player.z);
  camera.rotation.set(player.pitch, player.yaw, shakeRoll, 'YXZ');
  camera.updateMatrixWorld(true);

  // Chapter 2: Spotting the opened basement door in the hallway once lights are back ON
  if (storyStage === 'ch2_lights' && hasEnoughCh2LightsOn(houseLights)) {
    const inHall = player.x > -1.45 && player.x < 1.45 && player.z > -4.6 && player.z < 4.5;
    if (inHall) {
      const dx = BASEMENT.doorX - player.x;
      const dz = -0.8 - player.z;
      const dist = Math.hypot(dx, dz);
      const fx = -Math.sin(player.yaw);
      const fz = -Math.cos(player.yaw);
      const dot = dist > 0.001 ? (dx * fx + dz * fz) / dist : 1;
      if (dist < 2.9 || (dist < 5.6 && dot >= 0.35)) {
        startDialogueStage('ch2_basement_lines');
      }
    }
  }

  // Chapter 2: Taking a step down into the opened basement blacks out the screen
  if (storyStage === 'enter_basement' && openDoorIds.has(BASEMENT.doorId) && isSteppedIntoBasement(player.x, player.z)) {
    storyStage = 'ch2_blackout';
    stageTimer = 0;
    keysHeld.clear();
    elPrompt.textContent = '';
    sound.playBlackoutSting();
    setSleepOverlay(true);
    setChapterTitle('');
    elCh2EndCard?.classList.add('hidden');
    clearTimeout(ch2EndTimer);
    ch2EndTimer = window.setTimeout(() => {
      if (storyStage === 'ch2_blackout') {
        elCh2EndCard?.classList.remove('hidden');
        if (document.pointerLockElement === renderer.domElement) {
          document.exitPointerLock?.();
        }
      }
    }, 1400);
    updateTaskUi();
    return;
  }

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

  // Update contextual interaction prompt & mobile Use button state
  const nearTarget = getNearbyInteractable();
  const rawPrompt = getPromptText(nearTarget);
  elPrompt.textContent = isTouchUi ? rawPrompt.replace(/^\[E\]\s*/i, '') : rawPrompt;
  const canUse = Boolean(rawPrompt) && !movementLocked;
  btnTouchUse.classList.toggle('ready', canUse);
  if (elTouchUseLabel) {
    if (!canUse) elTouchUseLabel.textContent = 'Use';
    else if (nearTarget?.kind === 'door') elTouchUseLabel.textContent = nearTarget.door.open ? 'Close' : 'Open';
    else elTouchUseLabel.textContent = 'Use';
  }

  // Throttled HUD text updates
  const clockStr = formatClock(runSeconds);
  if (clockStr !== lastHudClock) {
    lastHudClock = clockStr;
    elClock.textContent = clockStr;
  }
  const zone = getZoneName(player.x, player.z, player.y - EYE_HEIGHT);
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
  const pauseMs = isSoftwareGl ? 35 : 80;
  if (!gl || !gl.fenceSync) {
    frameId = window.setTimeout(cb, pauseMs);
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
      frameId = window.setTimeout(cb, pauseMs);
    }
  };
  frameId = window.setTimeout(poll, 5);
}

function tick(now = performance.now()) {
  const rawDt = (now - lastTime) / 1000;
  lastTime = now;
  const dt = Math.min(Math.max(rawDt, 0.001), isSoftwareGl ? 0.14 : 0.05);
  elapsed += dt;

  world.updateAnimations(dt, elapsed);

  if (gameState === 'title') {
    updateTitleFlyover(elapsed);
  } else if (gameState === 'playing') {
    updatePlaying(dt);
  }
  document.body.dataset.stage = storyStage;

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
  camera.fov = getCameraFov(window.innerWidth, window.innerHeight);
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
});

function loadCheckpoint(id) {
  startGame({ fresh: true, silent: true });
  saveCheckpoint(id);
  const doneAllParentsGone = () => {
    for (const t of TASK_LIST) completedTasks.add(t.id);
    for (const r of HOUSE_ROOMS) seenRooms.add(r);
    parentsState = 'gone';
    world.setParentsPose({ motherX: 0, fatherX: 0, z: 22, yaw: 0, mode: 'idle', visible: false, showBags: false });
    glitchPhase = 'done';
  };

  if (id === 'start') {
    updateTaskUi();
    return;
  }
  if (id === 'task_microwave' || id === 'cp_microwave') {
    for (const r of HOUSE_ROOMS) seenRooms.add(r);
    completedTasks.add('rooms');
    player.x = 2.65;
    player.z = 2.6;
    player.yaw = -0.35;
    updateTaskUi();
    showToast('Checkpoint · Make food (Microwave)');
    return;
  }
  if (id === 'task_generator' || id === 'cp_generator') {
    for (const r of HOUSE_ROOMS) seenRooms.add(r);
    completedTasks.add('rooms');
    completedTasks.add('microwave');
    microwaveState = 'done';
    world.setMicrowaveState('done');
    player.x = 0.0;
    player.z = 3.85;
    player.yaw = Math.PI;
    updateTaskUi();
    showToast('Checkpoint · Check outside generator');
    return;
  }
  if (id === 'task_ac' || id === 'cp_ac') {
    for (const r of HOUSE_ROOMS) seenRooms.add(r);
    completedTasks.add('rooms');
    completedTasks.add('microwave');
    completedTasks.add('generator');
    microwaveState = 'done';
    generatorChecked = true;
    world.setMicrowaveState('done');
    world.setGeneratorChecked(true);
    player.x = -3.4;
    player.z = 2.6;
    player.yaw = 0.36;
    updateTaskUi();
    showToast('Checkpoint · Turn on AC');
    return;
  }
  if (id === 'sofa') {
    player.x = -2.15;
    player.z = 1.95;
    player.yaw = 2.38;
    player.pitch = -0.14;
    return;
  }
  if (id === 'door') {
    for (const t of TASK_LIST) completedTasks.add(t.id);
    for (const r of HOUSE_ROOMS) seenRooms.add(r);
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
    showToast('Checkpoint · Parents at front door');
    return;
  }
  if (id === 'glitch') {
    doneAllParentsGone();
    afterLeaveElapsed = GLITCH_DELAY_SEC + 0.85;
    glitchPhase = 'waiting';
    player.x = 0.0;
    player.z = 2.65;
    player.yaw = 0.58;
    player.pitch = -0.03;
    updateTaskUi();
    return;
  }
  if (id === 'monologue') {
    doneAllParentsGone();
    afterLeaveElapsed = GLITCH_DELAY_SEC + GLITCH_DURATION_SEC + 0.1;
    startPostGlitchMonologue();
    return;
  }
  if (id === 'hotbar') {
    doneAllParentsGone();
    storyStage = 'take_food';
    player.x = 2.65;
    player.z = 2.6;
    player.yaw = -0.35;
    player.pitch = -0.04;
    updateTaskUi();
    showToast('Checkpoint · Take food from oven');
    return;
  }
  if (id === 'tv_sit') {
    doneAllParentsGone();
    hasFood = true;
    selectedSlot = 1;
    world.setMicrowaveFoodVisible(false);
    storyStage = 'tv_sit';
    player.x = -3.15;
    player.z = 2.85;
    player.yaw = 0.52;
    player.pitch = -0.04;
    updateTaskUi();
    showToast('Checkpoint · Turn on TV & sit with food');
    return;
  }
  if (id === 'evening') {
    doneAllParentsGone();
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
    showToast('Checkpoint · Check front door');
    return;
  }
  if (id === 'hotel') {
    doneAllParentsGone();
    enterHotelScene(0);
    return;
  }
  if (id === 'hotel_twitch') {
    doneAllParentsGone();
    enterHotelScene(4);
    return;
  }
  if (id === 'ending') {
    doneAllParentsGone();
    hasFood = true;
    selectedSlot = 1;
    enterEndingTvDinner();
    return;
  }
  if (id === 'midnight') {
    doneAllParentsGone();
    enterMidnightSleep();
    return;
  }
  if (id === 'chapter2') {
    doneAllParentsGone();
    applyLightingPreset('midnight');
    setAllRoomLights(false);
    world.setDoorImmediate(BASEMENT.doorId, true);
    openDoorIds.add(BASEMENT.doorId);
    world.setBasementLightOn(true);
    storyStage = 'ch2_title';
    stageTimer = 0;
    setSleepOverlay(true);
    setChapterTitle(CHAPTER_2_TITLE);
    player.x = -3.85;
    player.z = -2.4;
    player.y = HOUSE.floorY + EYE_HEIGHT;
    player.yaw = -Math.PI / 2;
    player.pitch = -0.02;
    updateTaskUi();
    return;
  }
  if (id === 'ch2_lights') {
    doneAllParentsGone();
    applyLightingPreset('midnight');
    setAllRoomLights(false);
    world.setDoorImmediate(BASEMENT.doorId, true);
    openDoorIds.add(BASEMENT.doorId);
    world.setBasementLightOn(true);
    storyStage = 'ch2_lights';
    player.x = -3.2;
    player.z = -2.4;
    player.y = HOUSE.floorY + EYE_HEIGHT;
    player.yaw = -Math.PI / 2;
    player.pitch = -0.02;
    updateTaskUi();
    showToast('Checkpoint · Turn on house lights');
    return;
  }
  if (id === 'basement_open') {
    doneAllParentsGone();
    enterChapter2BasementDiscovery();
  }
}

const params = new URLSearchParams(window.location.search);
const autostart = params.get('autostart') === '1';
const stageParam = params.get('stage');
resetRun();
refreshMenuSaveUi();
if (autostart || stageParam) {
  loadCheckpoint(stageParam || 'start');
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
