// Pure spatial map data, collision math, zone lookup, and collectible rules.
// Zero DOM or Three.js dependencies so everything runs directly under node:test.

export const WORLD_BOUNDS = {
  minX: -23.0,
  maxX: 23.0,
  minZ: -23.0,
  maxZ: 23.0,
};

export const HOUSE = {
  minX: -7,
  maxX: 7,
  minZ: -5,
  maxZ: 5,
  floorY: 0.22,
  wallHeight: 3.3,
  wallThick: 0.3,
  roofPeakY: 6.1,
};

export const SPAWN = {
  x: 0,
  z: 2.65,
  yaw: 0,
  pitch: 0.03,
};

export const EYE_HEIGHT = 1.62;
export const PLAYER_RADIUS = 0.42;

export const HOUSE_ROOMS = ['Living Room', 'Kitchen', 'Bedroom', 'Bathroom'];

export const TASK_LIST = [
  { id: 'rooms', label: 'Look inside all rooms' },
  { id: 'microwave', label: 'Make food (microwave)' },
  { id: 'generator', label: 'Check outside generator' },
  { id: 'ac', label: 'Turn on AC' },
];

/** Returns the first incomplete task (with 1-based step index), or null when all are done. */
export function getActiveTask(completedTasks) {
  for (let i = 0; i < TASK_LIST.length; i++) {
    if (!completedTasks.has(TASK_LIST[i].id)) {
      return { ...TASK_LIST[i], step: i + 1, total: TASK_LIST.length };
    }
  }
  return null;
}

/** True when (x, z) lies strictly inside the cottage walls. */
export function isInsideHouse(x, z) {
  return x > HOUSE.minX && x < HOUSE.maxX && z > HOUSE.minZ && z < HOUSE.maxZ;
}

/** Pure sphere-distance camera culling check (returns true when object is safely beyond view range). */
export function shouldCullByDistance(camX, camZ, objX, objZ, objRadius, maxDist) {
  const dx = objX - camX;
  const dz = objZ - camZ;
  const limit = maxDist + objRadius;
  return dx * dx + dz * dz > limit * limit;
}

export const INTERACT_TARGETS = {
  microwave: { x: 3.15, z: 0.62, interactRange: 2.85, label: 'Microwave' },
  generator: { x: 8.9, z: 2.2, checkRange: 3.25, label: 'Generator' },
  ac: { x: -4.2, z: 0.28, interactRange: 3.4, label: 'AC unit' },
  tv: { x: -4.2, z: 0.65, interactRange: 3.2, label: 'TV' },
  sofa: { x: -4.2, z: 4.15, interactRange: 3.0, label: 'Sofa' },
  bed: { x: -5.45, z: -2.5, interactRange: 2.9, label: 'Bed' },
};

export const BASEMENT = {
  doorId: 'basement',
  doorX: 1.5,
  doorZMin: -1.5,
  doorZMax: -0.1,
  stairStartX: 1.55,
  stairEndX: 4.35,
  floorY: -2.55,
  triggerStepX: 1.8,
  minX: 1.55,
  maxX: 6.85,
  minZ: -4.8,
  maxZ: 4.8,
};

export const LIGHT_SWITCHES = [
  { id: 'hallway', label: 'Hallway light', x: 1.34, y: HOUSE.floorY + 1.32, z: 4.15, dir: -1 },
  { id: 'living', label: 'Living Room light', x: -1.66, y: HOUSE.floorY + 1.32, z: 1.15, dir: -1 },
  { id: 'kitchen', label: 'Kitchen light', x: 1.66, y: HOUSE.floorY + 1.32, z: 1.15, dir: 1 },
  { id: 'bedroom', label: 'Bedroom light', x: -1.66, y: HOUSE.floorY + 1.32, z: -1.42, dir: -1 },
  { id: 'bathroom', label: 'Bathroom light', x: 1.66, y: HOUSE.floorY + 1.32, z: -3.38, dir: 1 },
];

export const HOTEL_ORIGIN = { x: 0, y: 0, z: -85 };

export const HOTBAR_ITEMS = {
  food: { id: 'food', name: 'Heated Food', desc: 'Warm bowl taken from the kitchen oven.' },
  flashlight: { id: 'flashlight', name: 'Flashlight', desc: 'Portable lantern. Press F or 2 to toggle.' },
  key: { id: 'key', name: 'House Key', desc: 'Brass key to the front door of the cottage.' },
};

export const POND = {
  cx: -13.8,
  cz: 3.2,
  rx: 4.3,
  rz: 5.1,
  bridgeZ: 3.2,
  bridgeHalfWidth: 1.05,
};

/** Smooth low-poly terrain height. Flat inside the playable yard & house footprint. */
export function groundHeightAt(x, z) {
  // Keep cottage + main garden flat for crisp grounding and comfortable walking
  const dx = Math.max(0, Math.abs(x) - 18.5);
  const dz = Math.max(0, Math.abs(z) - 18.5);
  const outsideDist = Math.hypot(dx, dz);

  // Subtle mound under the north-east windmill landmark
  const windDist = Math.hypot(x - 11.5, z - -14.5);
  const windmillHill = Math.max(0, 1 - windDist / 6.5);
  const mound = windmillHill * windmillHill * 0.45;

  if (outsideDist <= 0.001) return mound;

  const ridge = Math.min(outsideDist, 32);
  const wave =
    Math.sin(x * 0.09 + 0.4) * Math.cos(z * 0.08 - 0.3) * 1.6 +
    Math.sin((x + z) * 0.055) * 1.1;
  return mound + Math.pow(ridge * 0.14, 1.45) * 1.65 + Math.max(-0.4, wave) * Math.min(1, outsideDist / 10);
}

/** True when (x, z) sits inside the enclosed basement stairwell opening. */
export function isInBasementStairwell(x, z) {
  return (
    x >= BASEMENT.stairStartX - 0.05 &&
    x <= BASEMENT.stairEndX &&
    z >= BASEMENT.doorZMin - 0.04 &&
    z <= BASEMENT.doorZMax + 0.04
  );
}

/** True when the player has stepped down onto the basement stairs past the doorway threshold. */
export function isSteppedIntoBasement(x, z) {
  return (
    x >= BASEMENT.triggerStepX &&
    x <= BASEMENT.maxX &&
    z >= BASEMENT.doorZMin - 0.15 &&
    z <= BASEMENT.doorZMax + 0.15
  );
}

/** Floor elevation for the player feet (lawn, porch, house interior, basement stairwell, bridge, windmill mound). */
export function walkableFloorY(x, z, currentFeetY = HOUSE.floorY) {
  if (isInBasementStairwell(x, z)) {
    const t = Math.max(0, Math.min(1, (x - BASEMENT.stairStartX) / (BASEMENT.stairEndX - BASEMENT.stairStartX)));
    return HOUSE.floorY + (BASEMENT.floorY - HOUSE.floorY) * t;
  }
  if (currentFeetY < -0.55 && x >= BASEMENT.minX && x <= BASEMENT.maxX && z >= BASEMENT.minZ && z <= BASEMENT.maxZ) {
    return BASEMENT.floorY;
  }
  const onPorch = x >= -3.1 && x <= 3.1 && z >= 5.0 && z <= 7.4;
  const onBackDeck = x >= -3.1 && x <= 3.1 && z >= -7.4 && z <= -5.0;
  const inHouse = x >= HOUSE.minX && x <= HOUSE.maxX && z >= HOUSE.minZ && z <= HOUSE.maxZ;
  if (inHouse || onPorch || onBackDeck) return HOUSE.floorY;

  // Front porch steps ramp (z: 7.4 -> 8.5)
  if (x >= -2.1 && x <= 2.1 && z > 7.4 && z <= 8.5) {
    return HOUSE.floorY * (1 - (z - 7.4) / 1.1);
  }
  // Back deck steps ramp (z: -7.4 -> -8.5)
  if (x >= -2.1 && x <= 2.1 && z < -7.4 && z >= -8.5) {
    return HOUSE.floorY * (1 - (-7.4 - z) / 1.1);
  }
  // Wooden footbridge over the pond
  if (
    Math.abs(z - POND.bridgeZ) <= POND.bridgeHalfWidth &&
    x >= POND.cx - POND.rx - 0.8 &&
    x <= POND.cx + POND.rx + 0.8
  ) {
    const t = Math.abs(x - POND.cx) / (POND.rx + 0.8);
    return 0.08 + (1 - t * t) * 0.28;
  }
  return Math.max(0, groundHeightAt(x, z));
}

/** Axis-aligned solid box helper { minX, maxX, minZ, maxZ, tag? }. */
function rect(cx, cz, w, d, tag = 'solid') {
  return {
    minX: cx - w / 2,
    maxX: cx + w / 2,
    minZ: cz - d / 2,
    maxZ: cz + d / 2,
    tag,
  };
}

export const INITIAL_DOORS = [
  {
    id: 'front',
    label: 'Front door',
    hingeX: -0.85,
    hingeZ: 5.0,
    width: 1.7,
    orientation: 'x', // lies along +X when closed
    baseAngle: 0,
    openAngle: Math.PI * 0.54, // swings inward into hallway (-Z)
    collider: { minX: -0.85, maxX: 0.85, minZ: 4.85, maxZ: 5.15 },
    color: 0x3b729c,
  },
  {
    id: 'back',
    label: 'Garden door',
    hingeX: -0.85,
    hingeZ: -5.0,
    width: 1.7,
    orientation: 'x', // lies along +X when closed
    baseAngle: 0,
    openAngle: -Math.PI * 0.54, // swings inward into hallway (+Z)
    collider: { minX: -0.85, maxX: 0.85, minZ: -5.15, maxZ: -4.85 },
    color: 0x3b729c,
  },
  {
    id: 'bedroom',
    label: 'Bedroom door',
    hingeX: -1.5,
    hingeZ: -3.1,
    width: 1.4,
    orientation: 'z', // rotation.y = -PI/2 maps local +X -> world +Z (spans -3.1 .. -1.7)
    baseAngle: -Math.PI / 2,
    openAngle: -Math.PI * 0.54, // swings inward into bedroom (-X)
    collider: { minX: -1.65, maxX: -1.35, minZ: -3.1, maxZ: -1.7 },
    color: 0xc28a58,
  },
  {
    id: 'bathroom',
    label: 'Bathroom door',
    hingeX: 1.5,
    hingeZ: -3.1,
    width: 1.4,
    orientation: 'z', // rotation.y = -PI/2 maps local +X -> world +Z (spans -3.1 .. -1.7)
    baseAngle: -Math.PI / 2,
    openAngle: Math.PI * 0.54, // swings inward into bathroom (+X)
    collider: { minX: 1.35, maxX: 1.65, minZ: -3.1, maxZ: -1.7 },
    color: 0xc28a58,
  },
  {
    id: 'basement',
    label: 'Basement door',
    hingeX: 1.5,
    hingeZ: -1.5,
    width: 1.4,
    orientation: 'z', // rotation.y = -PI/2 maps local +X -> world +Z (spans -1.5 .. -0.1)
    baseAngle: -Math.PI / 2,
    openAngle: Math.PI * 0.47, // swings inward onto basement stairs (+X) clear of north wall
    collider: { minX: 1.35, maxX: 1.65, minZ: -1.5, maxZ: -0.1 },
    color: 0x523c29,
  },
];

// All static solid wall & major furniture colliders matching the 3D builder exactly.
export const STATIC_COLLIDERS = [
  // Exterior South wall (z = 5), leaving door opening [-0.85, 0.85]
  { minX: -7.15, maxX: -0.85, minZ: 4.82, maxZ: 5.18, tag: 'wall' },
  { minX: 0.85, maxX: 7.15, minZ: 4.82, maxZ: 5.18, tag: 'wall' },
  // Exterior North wall (z = -5), leaving door opening [-0.85, 0.85]
  { minX: -7.15, maxX: -0.85, minZ: -5.18, maxZ: -4.82, tag: 'wall' },
  { minX: 0.85, maxX: 7.15, minZ: -5.18, maxZ: -4.82, tag: 'wall' },
  // Exterior West wall (x = -7)
  { minX: -7.18, maxX: -6.82, minZ: -5.15, maxZ: 5.15, tag: 'wall' },
  // Exterior East wall (x = 7)
  { minX: 6.82, maxX: 7.18, minZ: -5.15, maxZ: 5.15, tag: 'wall' },

  // Interior room dividers
  // West hallway wall (x = -1.5): solid [-5..-3.1], door [-3.1..-1.7], solid [-1.7..1.4], open arch [1.4..3.6], solid [3.6..5]
  { minX: -1.64, maxX: -1.36, minZ: -4.95, maxZ: -3.1, tag: 'wall' },
  { minX: -1.64, maxX: -1.36, minZ: -1.7, maxZ: 1.4, tag: 'wall' },
  { minX: -1.64, maxX: -1.36, minZ: 3.6, maxZ: 4.95, tag: 'wall' },

  // East hallway wall (x = 1.5): solid [-5..-3.1], bathroom door [-3.1..-1.7], solid [-1.7..-1.5], basement door [-1.5..-0.1], solid [-0.1..1.4], open arch [1.4..3.6], solid [3.6..5]
  { minX: 1.36, maxX: 1.64, minZ: -4.95, maxZ: -3.1, tag: 'wall' },
  { minX: 1.36, maxX: 1.64, minZ: -1.7, maxZ: -1.5, tag: 'wall' },
  { minX: 1.36, maxX: 1.64, minZ: -0.1, maxZ: 1.4, tag: 'wall' },
  { minX: 1.36, maxX: 1.64, minZ: 3.6, maxZ: 4.95, tag: 'wall' },

  // Enclosed basement stairwell walls in SW Bathroom corner (keep Bathroom solid & stairs walled)
  { minX: 1.5, maxX: 4.42, minZ: -1.66, maxZ: -1.52, tag: 'wall' },
  { minX: 4.28, maxX: 4.48, minZ: -1.62, maxZ: 0.05, tag: 'wall' },

  // Cross walls dividing front/back rooms (z = 0)
  { minX: -6.95, maxX: -1.5, minZ: -0.14, maxZ: 0.14, tag: 'wall' },
  { minX: 1.5, maxX: 6.95, minZ: -0.14, maxZ: 0.14, tag: 'wall' },

  // Porch pillars (kept crisp and walkable between)
  rect(-2.9, 7.15, 0.34, 0.34, 'pillar'),
  rect(2.9, 7.15, 0.34, 0.34, 'pillar'),

  // Interior furniture colliders
  // Living room
  rect(-4.2, 4.15, 2.5, 0.95, 'sofa'),
  rect(-4.2, 2.5, 1.5, 0.85, 'coffee_table'),
  rect(-4.2, 0.65, 2.1, 0.55, 'tv_stand'),
  rect(-6.5, 0.95, 0.6, 1.15, 'bookshelf'),
  // Kitchen & dining
  rect(6.35, 2.45, 0.85, 3.8, 'counter'),
  rect(4.2, 0.62, 3.1, 0.82, 'counter'),
  rect(6.3, 0.65, 0.9, 0.9, 'fridge'),
  rect(3.9, 2.95, 1.55, 1.05, 'dining_table'),
  // Bedroom
  rect(-5.45, -2.5, 2.35, 1.9, 'bed'),
  rect(-6.3, -4.35, 0.75, 0.75, 'nightstand'),
  rect(-6.15, -0.82, 0.92, 0.92, 'armchair'),
  rect(-2.35, -4.45, 1.45, 0.7, 'wardrobe'),
  // Bathroom
  rect(5.75, -4.15, 1.95, 1.05, 'tub'),
  rect(5.9, -1.0, 0.9, 0.75, 'toilet'),
  rect(2.5, -4.4, 1.25, 0.65, 'vanity'),

  // Outdoor props
  rect(8.9, 2.2, 1.3, 1.7, 'generator'),
  rect(13.5, 1.8, 2.4, 1.2, 'veggie_bed'),
  rect(13.5, -0.4, 2.4, 1.2, 'veggie_bed'),
  rect(12.2, -7.2, 1.8, 1.8, 'patio_table'),
  rect(-7.5, -13.5, 1.5, 1.5, 'campfire'),
  rect(11.5, -14.5, 2.6, 2.6, 'windmill'),
];

/** Returns the human-readable zone name for the HUD badge. */
export function getZoneName(x, z, feetY = HOUSE.floorY) {
  if (feetY < -0.55 || isInBasementStairwell(x, z)) return 'Basement';
  if (x >= -6.9 && x <= -1.5 && z >= 0 && z <= 4.9) return 'Living Room';
  if (x >= 1.5 && x <= 6.9 && z >= 0 && z <= 4.9) return 'Kitchen';
  if (x >= -6.9 && x <= -1.5 && z >= -4.9 && z < 0) return 'Bedroom';
  if (x >= 1.5 && x <= 6.9 && z >= -4.9 && z < 0) return 'Bathroom';
  if (x > -1.5 && x < 1.5 && z >= -5 && z <= 5) return 'Hallway';
  if (x >= -3.1 && x <= 3.1 && z > 5 && z <= 7.5) return 'Front Porch';
  if (x >= -3.1 && x <= 3.1 && z < -5 && z >= -7.5) return 'Back Deck';
  const pd = Math.hypot((x - POND.cx) / (POND.rx + 1.8), (z - POND.cz) / (POND.rz + 1.8));
  if (pd <= 1.0) return 'Lily Pond';
  if (Math.hypot(x - 11.5, z - -14.5) <= 6.2) return 'Windmill Hill';
  if (Math.hypot(x - -7.5, z - -13.5) <= 5.5) return 'Campfire Glade';
  if (Math.hypot(x - INTERACT_TARGETS.generator.x, z - INTERACT_TARGETS.generator.z) <= 3.35) {
    return 'Generator';
  }
  if (x >= 9.5 && z >= -2.5 && z <= 4.0) return 'Veggie Garden';
  if (x >= 9.0 && z < -4.0 && z >= -10.0) return 'Patio';
  return 'Sunny Garden';
}

/** True when player is close enough to verify the outdoor generator is working. */
export function isNearGenerator(x, z) {
  return (
    Math.hypot(x - INTERACT_TARGETS.generator.x, z - INTERACT_TARGETS.generator.z) <=
    INTERACT_TARGETS.generator.checkRange
  );
}

/**
 * Updates seenRooms with any house room the player has entered or looked cleanly into
 * through an open archway or open interior door. Returns array of newly discovered rooms.
 */
export function updateSeenRooms(seenRooms, x, z, yaw, openDoorIds) {
  const newlySeen = [];
  const mark = (room) => {
    if (!seenRooms.has(room)) {
      seenRooms.add(room);
      newlySeen.push(room);
    }
  };

  // Direct entry inside any of the 4 rooms
  const zone = getZoneName(x, z);
  if (HOUSE_ROOMS.includes(zone)) {
    mark(zone);
  }

  // Forward horizontal look vector matching Three.js camera yaw (-sin, -cos)
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const inHall = x > -1.5 && x < 1.5 && z >= -4.9 && z <= 4.9;

  if (inHall) {
    // Open archways into Living Room (-X) and Kitchen (+X) span z = [1.4 .. 3.6]
    if (z >= 0.4 && z <= 4.3 && Math.abs(fz) < 0.88) {
      if (fx < -0.45) mark('Living Room');
      if (fx > 0.45) mark('Kitchen');
    }
    // Interior bedroom / bathroom doors span z = [-3.1 .. -1.7]
    if (z >= -4.2 && z <= -0.6 && Math.abs(fz) < 0.88) {
      if (fx < -0.45 && openDoorIds.has('bedroom')) mark('Bedroom');
      if (fx > 0.45 && openDoorIds.has('bathroom')) mark('Bathroom');
    }
  }

  return newlySeen;
}

/** True when (x, z) is inside deep pond water and NOT on the footbridge. */
export function isInPondWater(x, z, radius = PLAYER_RADIUS) {
  if (Math.abs(z - POND.bridgeZ) <= POND.bridgeHalfWidth - 0.1) return false;
  const nx = (x - POND.cx) / Math.max(0.5, POND.rx - radius * 0.2);
  const nz = (z - POND.cz) / Math.max(0.5, POND.rz - radius * 0.2);
  return nx * nx + nz * nz < 1;
}

/** Checks if a circle (x, z, radius) overlaps an axis-aligned box. */
export function circleHitsRect(x, z, radius, r) {
  const closestX = Math.max(r.minX, Math.min(x, r.maxX));
  const closestZ = Math.max(r.minZ, Math.min(z, r.maxZ));
  const dx = x - closestX;
  const dz = z - closestZ;
  return dx * dx + dz * dz < radius * radius;
}

/**
 * Resolves circle movement from (x, z) to (targetX, targetZ) with smooth wall sliding
 * against world bounds, static colliders, closed doors, and the pond water.
 */
export function resolvePlayerMove(x, z, targetX, targetZ, openDoorIds, radius = PLAYER_RADIUS) {
  const isBlocked = (px, pz) => {
    if (
      px < WORLD_BOUNDS.minX + radius ||
      px > WORLD_BOUNDS.maxX - radius ||
      pz < WORLD_BOUNDS.minZ + radius ||
      pz > WORLD_BOUNDS.maxZ - radius
    ) {
      return true;
    }
    if (isInPondWater(px, pz, radius)) return true;
    for (let i = 0; i < STATIC_COLLIDERS.length; i++) {
      if (circleHitsRect(px, pz, radius, STATIC_COLLIDERS[i])) return true;
    }
    for (let i = 0; i < INITIAL_DOORS.length; i++) {
      const door = INITIAL_DOORS[i];
      if (!openDoorIds.has(door.id) && circleHitsRect(px, pz, radius, door.collider)) {
        return true;
      }
    }
    return false;
  };

  let outX = x;
  let outZ = z;
  const dist = Math.hypot(targetX - x, targetZ - z);
  const steps = Math.max(1, Math.ceil(dist / 0.14));
  const stepX = (targetX - x) / steps;
  const stepZ = (targetZ - z) / steps;
  for (let s = 0; s < steps; s++) {
    const nx = outX + stepX;
    if (!isBlocked(nx, outZ)) outX = nx;
    const nz = outZ + stepZ;
    if (!isBlocked(outX, nz)) outZ = nz;
  }
  return { x: outX, z: outZ };
}

/** Formats elapsed seconds as MM:SS. */
export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const PARENTS_START = {
  x: 0.08,
  z: 4.05,
  motherX: -0.34,
  fatherX: 0.48,
  interactRange: 2.85,
  label: 'Mom & Dad',
};

// Living room sofa at (-4.2, 4.15) facing north (-Z); Mother & Father sit discussing until tasks finish.
export const PARENTS_SOFA = {
  motherX: -4.74,
  fatherX: -3.66,
  z: 4.06,
  seatY: HOUSE.floorY + 0.57, // cushion top height (~0.79)
  interactRange: 3.2,
  motherYaw: Math.PI - 0.34, // turned slightly inward toward Father
  fatherYaw: Math.PI + 0.34, // turned slightly inward toward Mother
};

export const PARENT_DIALOGUE = [
  { speaker: 'Mom', role: 'mother', text: "Alright, we're leaving for a real business trip this time." },
  { speaker: 'Dad', role: 'father', text: 'There are snacks and food in the fridge. Keep the house tidy...' },
  { speaker: 'Dad', role: 'father', text: '...or else I swear I will lose it.' },
  { speaker: 'Mom', role: 'mother', text: 'Ah, ah — stop it. Just make sure you stay safe, okay?' },
  { speaker: 'You', role: 'you', text: "Yeah, sure, whatever. Bye! Don't rush back." },
  { speaker: 'Mom & Dad', role: 'both', text: 'Sure...' },
  {
    speaker: 'You',
    role: 'you',
    text: "That's weird. All they ever do is sit inside working on apps, and now a sudden business trip? Something feels off... whatever, I don't care.",
  },
];

export const GLITCH_DELAY_SEC = 5.0;
export const GLITCH_DURATION_SEC = 10.0;

export const POST_GLITCH_DIALOGUE = [
  { speaker: 'You', role: 'you', text: 'What the hell was that?!' },
  { speaker: 'You', role: 'you', text: 'I just saw my entire house collapse into itself.' },
  { speaker: 'You', role: 'you', text: 'Was that a seizure? A dream?' },
  { speaker: 'You', role: 'you', text: 'I do get seizures sometimes... maybe it was just in my head.' },
  {
    speaker: 'You',
    role: 'you',
    text: 'Or am I trapped inside a game, with someone watching me walk into all of this?',
  },
  { speaker: 'You', role: 'you', text: "No. I'm overthinking it. I'll just go eat my food." },
];

export const KNOCK_WAKE_DIALOGUE = [
  { speaker: '???', role: 'unknown', text: '*Knock... knock.*' },
  { speaker: 'You', role: 'you', text: 'Who would be at the door? I live inside a hill crater...' },
];

export const DOOR_CHECK_DIALOGUE = [
  { speaker: 'You', role: 'you', text: "Hey — who's out there? Stop messing with me..." },
  { speaker: 'You', role: 'you', text: "Okay. That's it. Time to eat dinner and go to sleep." },
];

export const HOTEL_DIALOGUE = [
  { speaker: 'Mom', role: 'mother', shot: 'wide', text: 'We finally left that place, huh?' },
  { speaker: 'Dad', role: 'father', shot: 'father_walk', text: 'Yeah. We did.' },
  { speaker: 'Dad', role: 'father', shot: 'father_closeup', text: 'We finally got out of there.' },
  { speaker: 'Mom', role: 'mother', shot: 'mother_angle', text: 'The man said that house is owned by an entity.' },
  { speaker: 'Dad', role: 'father', shot: 'father_twitch', twitch: true, text: "Don't say that word! ...But yes." },
  { speaker: 'Mom', role: 'mother', shot: 'mother_two', text: 'We left our son in there. Be honest with yourself...' },
  { speaker: 'Mom', role: 'mother', shot: 'mother_tight', text: 'We abandoned him.' },
  {
    speaker: 'Dad',
    role: 'father',
    shot: 'father_closeup_dark',
    text: 'He told us the entity needs a sacrifice — something to satisfy it.',
  },
  {
    speaker: 'Mom',
    role: 'mother',
    shot: 'two_shot_pull',
    text: 'We still have our daughter in the UK. We can still have a happy family.',
  },
];

export const CHAPTER_2_TITLE = 'Chapter 2 : The Basement';

export const CH2_KNOCK_DIALOGUE = [
  { speaker: '???', role: 'unknown', text: '*THUD. THUD.*' },
  { speaker: 'You', role: 'you', text: 'Those two knocks were heavy... and they did NOT come from the front door.' },
];

export const BASEMENT_OPEN_DIALOGUE = [
  { speaker: 'You', role: 'you', text: 'What? I thought I closed it...' },
  {
    speaker: 'You',
    role: 'you',
    text: 'In movies and games, the basement is always where the worst things happen...',
  },
  { speaker: 'You', role: 'you', text: "But this is real life. Horror like that isn't real." },
];

export const CHAPTERS = [
  {
    id: 'ch1',
    num: 'Chapter 1',
    title: 'The Quiet Cottage',
    checkpointId: 'start',
    desc: 'Your parents leave on a sudden trip, and the house stops behaving normally.',
  },
  {
    id: 'ch2',
    num: 'Chapter 2',
    title: 'The Basement',
    checkpointId: 'chapter2',
    desc: 'Two heavy knocks echo from beneath the floorboards after midnight.',
  },
];

export const CHECKPOINTS = [
  { id: 'start', chapter: 'Ch.1', label: 'Intro & Tasks', stageParam: 'start' },
  { id: 'task_microwave', chapter: 'Ch.1', label: 'After Rooms → Microwave', stageParam: 'cp_microwave' },
  { id: 'task_generator', chapter: 'Ch.1', label: 'After Food → Generator', stageParam: 'cp_generator' },
  { id: 'task_ac', chapter: 'Ch.1', label: 'After Generator → AC', stageParam: 'cp_ac' },
  { id: 'door', chapter: 'Ch.1', label: 'Parents at Front Door', stageParam: 'door' },
  { id: 'glitch', chapter: 'Ch.1', label: 'House Glitch Event', stageParam: 'glitch' },
  { id: 'monologue', chapter: 'Ch.1', label: 'Post-Glitch Monologue', stageParam: 'monologue' },
  { id: 'hotbar', chapter: 'Ch.1', label: 'Take Food from Oven', stageParam: 'hotbar' },
  { id: 'tv_sit', chapter: 'Ch.1', label: 'Turn On TV & Sit', stageParam: 'tv_sit' },
  { id: 'evening', chapter: 'Ch.1', label: 'Evening Knock / Front Door', stageParam: 'evening' },
  { id: 'hotel', chapter: 'Ch.1', label: 'Hotel Cutscene', stageParam: 'hotel' },
  { id: 'midnight', chapter: 'Ch.1', label: 'Midnight Lights & Sleep', stageParam: 'midnight' },
  { id: 'chapter2', chapter: 'Ch.2', label: 'Chapter 2 Title & Knocks', stageParam: 'chapter2' },
  { id: 'ch2_lights', chapter: 'Ch.2', label: 'Turn On House Lights', stageParam: 'ch2_lights' },
  { id: 'basement_open', chapter: 'Ch.2', label: 'Basement Door Open', stageParam: 'basement_open' },
];

/** Returns how many house lights are currently turned OFF. */
export function countHouseLightsOff(houseLights) {
  let off = 0;
  for (const sw of LIGHT_SWITCHES) {
    if (!houseLights[sw.id]) off++;
  }
  return off;
}

/** True when all house light switches are switched OFF. */
export function areAllHouseLightsOff(houseLights) {
  return countHouseLightsOff(houseLights) === LIGHT_SWITCHES.length;
}

/** True when enough house lights are turned ON during Chapter 2 (hallway light or at least 2 room lights). */
export function hasEnoughCh2LightsOn(houseLights) {
  if (houseLights.hallway) return true;
  let on = 0;
  for (const sw of LIGHT_SWITCHES) {
    if (houseLights[sw.id]) on++;
  }
  return on >= 2;
}

/** Returns the current post-glitch story objective label (or null when inactive/finished). */
export function getStoryObjective(storyStage, { tvOn = false, houseLights = {} } = {}) {
  if (storyStage === 'take_food') return { progress: '1/3', label: 'Take out food from oven' };
  if (storyStage === 'tv_sit') {
    return {
      progress: '2/3',
      label: tvOn ? 'Sit on sofa with food' : 'Turn on TV & sit with food',
    };
  }
  if (storyStage === 'check_door') return { progress: '3/3', label: 'Check front door' };
  if (storyStage === 'midnight_sleep') {
    const offCount = countHouseLightsOff(houseLights);
    const total = LIGHT_SWITCHES.length;
    return {
      progress: offCount === total ? 'Bed' : `${offCount}/${total}`,
      label: 'Go to sleep',
      meta: offCount === total ? 'Bedroom bed' : `Lights off ${offCount}/${total}`,
    };
  }
  if (storyStage === 'ch2_lights') {
    const ready = hasEnoughCh2LightsOn(houseLights);
    return {
      progress: ready ? 'Look' : 'Lights',
      label: ready ? 'Look around hallway' : 'Turn on house lights',
    };
  }
  if (storyStage === 'enter_basement') {
    return { progress: 'Ch.2', label: 'Enter the basement' };
  }
  return null;
}

/**
 * Pure walk path from the living room sofa to the front door once beginner tasks are done.
 * Glides cleanly through the lane between sofa (z>=3.68) and coffee table (z<=2.92) at z=3.26,
 * then exits straight through the open living-room archway [z: 1.4..3.6] into the hallway.
 */
export function stepParentsToDoor(progress, dt, duration = 5.2) {
  const next = Math.min(1, Math.max(0, progress + dt / duration));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);

  // Segments: [0..0.14] step forward clear of sofa, [0.14..0.76] walk east through arch, [0.76..0.92] move to door spot, [0.92..1] turn to face player
  let motherX = PARENTS_SOFA.motherX;
  let fatherX = PARENTS_SOFA.fatherX;
  let z = PARENTS_SOFA.z;
  let yaw = Math.PI;
  let walking = false;

  if (next < 0.14) {
    const t = smooth(next / 0.14);
    z = lerp(PARENTS_SOFA.z, 3.26, t);
    motherX = lerp(PARENTS_SOFA.motherX, -4.55, t);
    fatherX = lerp(PARENTS_SOFA.fatherX, -3.85, t);
    yaw = Math.PI;
    walking = true;
  } else if (next < 0.76) {
    const t = smooth((next - 0.14) / 0.62);
    // Father leads slightly on east side so they never overlap walking sideways
    fatherX = lerp(-3.85, PARENTS_START.fatherX, t);
    motherX = lerp(-4.55, PARENTS_START.motherX, t);
    z = 3.26;
    yaw = Math.PI / 2; // facing +X east through archway
    walking = true;
  } else if (next < 0.92) {
    const t = smooth((next - 0.76) / 0.16);
    motherX = PARENTS_START.motherX;
    fatherX = PARENTS_START.fatherX;
    z = lerp(3.26, PARENTS_START.z, t);
    yaw = lerp(Math.PI / 2, 0, t); // turning south toward front door
    walking = true;
  } else {
    const t = smooth((next - 0.92) / 0.08);
    motherX = PARENTS_START.motherX;
    fatherX = PARENTS_START.fatherX;
    z = PARENTS_START.z;
    yaw = lerp(0, Math.PI, t); // face north toward player
    walking = false;
  }

  return {
    progress: next,
    motherX,
    fatherX,
    z,
    yaw,
    walking,
    done: next >= 1,
  };
}

/**
 * Pure timeline helper for the post-leave house collision glitch event.
 * Waits 5s after parents disappear, holds liminal house glitch + player lock for 10s,
 * emits a single safe 1 Hz frame glitch pulse per elapsed second, then completes.
 */
export function getGlitchState(afterLeaveElapsed) {
  const t = Math.max(0, afterLeaveElapsed);
  if (t < GLITCH_DELAY_SEC) {
    return {
      phase: 'waiting',
      glitchElapsed: 0,
      tickIndex: -1,
      tickPulse: 0,
      shakeStrength: 0,
      collideIntensity: 0,
    };
  }
  const g = t - GLITCH_DELAY_SEC;
  if (g >= GLITCH_DURATION_SEC) {
    return {
      phase: 'done',
      glitchElapsed: GLITCH_DURATION_SEC,
      tickIndex: GLITCH_DURATION_SEC - 1,
      tickPulse: 0,
      shakeStrength: 0,
      collideIntensity: 0,
    };
  }
  const tickIndex = Math.floor(g);
  const frac = g - tickIndex;
  // Safe 1 Hz pulse fading smoothly over ~0.34s at the start of each second
  const tickPulse = frac < 0.34 ? Math.pow(1 - frac / 0.34, 1.5) : 0;
  // Strong initial world shake right when it hits, tapering with subtle bumps on each second
  const initialShake = g < 1.8 ? Math.pow(1 - g / 1.8, 1.4) : 0;
  const shakeStrength = Math.min(1, Math.max(initialShake, tickPulse * 0.36));
  // Rapid inward collision ramp, held liminal overlapping state across the full 10s
  const collideIntensity = g < 0.65 ? g / 0.65 : 1.0;

  return {
    phase: 'glitching',
    glitchElapsed: g,
    tickIndex,
    tickPulse,
    shakeStrength,
    collideIntensity,
  };
}

/**
 * Pure walk-out path for Mother & Father leaving through the front door.
 * progress goes from 0 (inside hallway facing north) to 1 (outside front gate).
 */
export function stepParentsWalk(progress, dt, duration = 8.5) {
  const next = Math.min(1, Math.max(0, progress + dt / duration));
  const turnEnd = 0.09;

  // Turn smoothly from facing player (PI, -Z) to facing front door (0, +Z)
  const turnT = Math.min(1, next / turnEnd);
  const yaw = Math.PI * (1 - turnT);

  // Move straight out the front door and down the garden path
  const walkT = next <= turnEnd ? 0 : (next - turnEnd) / (1 - turnEnd);
  const z = PARENTS_START.z + walkT * 18.4; // 4.05 -> 22.45 (past gate at 21.5)

  // Narrow slightly inside doorframe [-0.85, 0.85], widen slightly on garden lawn
  const squeeze = z < 6.4 ? 0.3 : 0.44;
  const sideLerp = Math.min(1, Math.max(0, (z - 5.6) / 1.8));
  const halfGap = 0.3 + (squeeze - 0.3) * sideLerp;

  return {
    progress: next,
    z,
    yaw,
    motherX: -halfGap,
    fatherX: halfGap,
    walking: next > turnEnd && next < 1,
    shouldOpenDoor: next >= 0.01 && next < 0.28,
    shouldCloseDoor: next >= 0.28 && next < 0.33,
    done: next >= 1,
  };
}
