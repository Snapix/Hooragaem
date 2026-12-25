import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPAWN,
  HOUSE,
  HOUSE_ROOMS,
  INITIAL_DOORS,
  INTERACT_TARGETS,
  resolvePlayerMove,
  walkableFloorY,
  groundHeightAt,
  isInPondWater,
  isNearGenerator,
  updateSeenRooms,
  PARENT_DIALOGUE,
  PARENTS_START,
  PARENTS_SOFA,
  POST_GLITCH_DIALOGUE,
  KNOCK_WAKE_DIALOGUE,
  DOOR_CHECK_DIALOGUE,
  HOTEL_DIALOGUE,
  getStoryObjective,
  GLITCH_DELAY_SEC,
  GLITCH_DURATION_SEC,
  stepParentsToDoor,
  stepParentsWalk,
  getGlitchState,
  getActiveTask,
  isInsideHouse,
  shouldCullByDistance,
  getZoneName,
  formatClock,
  BASEMENT,
  LIGHT_SWITCHES,
  STATIC_COLLIDERS,
  CHAPTER_2_TITLE,
  CH2_KNOCK_DIALOGUE,
  BASEMENT_OPEN_DIALOGUE,
  CHAPTERS,
  CHECKPOINTS,
  areAllHouseLightsOff,
  countHouseLightsOff,
  hasEnoughCh2LightsOn,
  isInBasementStairwell,
  isSteppedIntoBasement,
} from './worldLogic';

const approx = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `expected ${a} ≈ ${b}`);

test('spawn sits inside the hallway on flat house floor with open path north', () => {
  assert.equal(getZoneName(SPAWN.x, SPAWN.z), 'Hallway');
  approx(walkableFloorY(SPAWN.x, SPAWN.z), HOUSE.floorY);
  const moved = resolvePlayerMove(SPAWN.x, SPAWN.z, SPAWN.x, SPAWN.z - 2, new Set());
  approx(moved.z, SPAWN.z - 2);
});

test('exterior walls block walking through, closed front door blocks, open front door allows entry', () => {
  const closed = new Set();
  const openFront = new Set(['front']);

  const wallHit = resolvePlayerMove(-3.5, 5.6, -3.5, 4.4, openFront);
  assert.ok(wallHit.z > 5.15, `expected wall block at z>5.15, got ${wallHit.z}`);

  const doorHit = resolvePlayerMove(0, 5.65, 0, 4.3, closed);
  assert.ok(doorHit.z > 5.2, `expected closed door block, got ${doorHit.z}`);

  const passThrough = resolvePlayerMove(0, 5.65, 0, 4.3, openFront);
  approx(passThrough.z, 4.3);
  assert.equal(getZoneName(passThrough.x, passThrough.z), 'Hallway');
  assert.equal(walkableFloorY(passThrough.x, passThrough.z), HOUSE.floorY);
});

test('all 4 doors have exact hinge orientation covering their doorway collider when closed', () => {
  for (const d of INITIAL_DOORS) {
    // End of closed leaf at local (+width, 0) rotated around Y by baseAngle
    const endX = d.hingeX + Math.cos(d.baseAngle) * d.width;
    const endZ = d.hingeZ - Math.sin(d.baseAngle) * d.width;
    const midX = (d.hingeX + endX) * 0.5;
    const midZ = (d.hingeZ + endZ) * 0.5;
    const cMidX = (d.collider.minX + d.collider.maxX) * 0.5;
    const cMidZ = (d.collider.minZ + d.collider.maxZ) * 0.5;
    approx(midX, cMidX);
    approx(midZ, cMidZ);
  }
});

test('bedroom and bathroom doors block when closed and allow entry when open', () => {
  const closed = new Set();
  const bedHit = resolvePlayerMove(-0.6, -2.4, -2.4, -2.4, closed);
  assert.ok(bedHit.x > -1.35, `expected closed bedroom door block, got ${bedHit.x}`);
  const bedOpen = resolvePlayerMove(-0.6, -2.4, -2.4, -2.4, new Set(['bedroom']));
  approx(bedOpen.x, -2.4);
  assert.equal(getZoneName(bedOpen.x, bedOpen.z), 'Bedroom');

  const bathHit = resolvePlayerMove(0.6, -2.4, 2.4, -2.4, closed);
  assert.ok(bathHit.x < 1.35, `expected closed bathroom door block, got ${bathHit.x}`);
  const bathOpen = resolvePlayerMove(0.6, -2.4, 2.4, -2.4, new Set(['bathroom']));
  approx(bathOpen.x, 2.4);
  assert.equal(getZoneName(bathOpen.x, bathOpen.z), 'Bathroom');
});

test('pond water blocks walking off-bridge while wooden footbridge is walkable', () => {
  assert.equal(isInPondWater(-13.8, 0.5), true);
  assert.equal(isInPondWater(-13.8, 3.2), false);
  const bridgeY = walkableFloorY(-13.8, 3.2);
  assert.ok(bridgeY > 0.25, `expected raised bridge height, got ${bridgeY}`);

  const walkBridge = resolvePlayerMove(-13.8, 3.2, -13.0, 3.2, new Set());
  approx(walkBridge.x, -13.0);
});

test('world bounds clamp player inside garden perimeter', () => {
  const clamped = resolvePlayerMove(22.0, 0, 28.0, 0, new Set());
  assert.ok(clamped.x <= 23.0);
  assert.ok(groundHeightAt(35, 35) > 0.5, 'outer hills should rise around the garden');
});

test('formatClock renders MM:SS tabular timestamps', () => {
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(65.9), '01:05');
  assert.equal(formatClock(-4), '00:00');
});

test('room inspection detects open arch peeks, ignores closed doors, and marks all 4 rooms', () => {
  const seen = new Set<string>();
  // Facing north from spawn sees none yet
  assert.deepEqual(updateSeenRooms(seen, SPAWN.x, SPAWN.z, 0, new Set()), []);
  // Turn left toward living room arch (+PI/2 faces -X)
  assert.deepEqual(updateSeenRooms(seen, 0, 2.6, Math.PI / 2, new Set()), ['Living Room']);
  // Turn right toward kitchen arch (-PI/2 faces +X)
  assert.deepEqual(updateSeenRooms(seen, 0, 2.6, -Math.PI / 2, new Set()), ['Kitchen']);
  // Closed bedroom door blocks peeking
  assert.deepEqual(updateSeenRooms(seen, 0, -2.4, Math.PI / 2, new Set()), []);
  // Open bedroom & bathroom doors allow peeking
  assert.deepEqual(updateSeenRooms(seen, 0, -2.4, Math.PI / 2, new Set(['bedroom'])), ['Bedroom']);
  assert.deepEqual(updateSeenRooms(seen, 0, -2.4, -Math.PI / 2, new Set(['bathroom'])), ['Bathroom']);
  assert.equal(seen.size, HOUSE_ROOMS.length);
});

test('outdoor generator detects nearby player and blocks walking through its body', () => {
  const g = INTERACT_TARGETS.generator;
  assert.equal(isNearGenerator(0, 0), false);
  assert.equal(isNearGenerator(g.x + 2.1, g.z), true);
  assert.equal(getZoneName(g.x + 2.1, g.z), 'Generator');
  const blocked = resolvePlayerMove(g.x + 2.0, g.z, g.x, g.z, new Set());
  assert.ok(blocked.x > g.x + 0.65, `expected generator collision block, got ${blocked.x}`);
});

test('parents dialogue matches polished 7-line sequence and walk path exits front door', () => {
  assert.equal(PARENT_DIALOGUE.length, 7);
  assert.equal(PARENT_DIALOGUE[0].speaker, 'Mom');
  assert.equal(PARENT_DIALOGUE[1].speaker, 'Dad');
  assert.equal(PARENT_DIALOGUE[5].speaker, 'Mom & Dad');
  assert.equal(PARENT_DIALOGUE[5].text, 'Sure...');
  assert.equal(PARENT_DIALOGUE[6].speaker, 'You');

  const start = stepParentsWalk(0, 0);
  approx(start.z, PARENTS_START.z);
  approx(start.yaw, Math.PI);
  assert.equal(start.done, false);

  const midDoor = stepParentsWalk(0.15, 0);
  assert.equal(midDoor.shouldOpenDoor, true);
  assert.ok(midDoor.z > 5.0 && midDoor.z < 6.0, `expected clearing doorway, got ${midDoor.z}`);
  assert.ok(Math.abs(midDoor.motherX) < 0.85 && Math.abs(midDoor.fatherX) < 0.85);

  const end = stepParentsWalk(0.95, 1.0);
  assert.equal(end.done, true);
  assert.ok(end.z > 21.5, `expected past front gate, got ${end.z}`);
});

test('parents start seated in living room and walk cleanly through archway to front door', () => {
  assert.equal(getZoneName(PARENTS_SOFA.motherX, PARENTS_SOFA.z), 'Living Room');
  assert.equal(getZoneName(PARENTS_SOFA.fatherX, PARENTS_SOFA.z), 'Living Room');

  const s0 = stepParentsToDoor(0, 0);
  approx(s0.z, PARENTS_SOFA.z);
  const archCross = stepParentsToDoor(0.5, 0);
  assert.ok(archCross.z > 2.95 && archCross.z < 3.6, `expected clear arch lane, got ${archCross.z}`);
  const end = stepParentsToDoor(0.98, 1.0);
  assert.equal(end.done, true);
  approx(end.motherX, PARENTS_START.motherX);
  approx(end.fatherX, PARENTS_START.fatherX);
  approx(end.z, PARENTS_START.z);
  approx(end.yaw, Math.PI);
});

test('post-leave glitch waits 5s, holds colliding state for 10s with 1Hz ticks, then finishes with verbatim monologue', () => {
  assert.equal(GLITCH_DELAY_SEC, 5.0);
  assert.equal(GLITCH_DURATION_SEC, 10.0);

  const waiting = getGlitchState(4.9);
  assert.equal(waiting.phase, 'waiting');
  assert.equal(waiting.collideIntensity, 0);

  const hit = getGlitchState(5.05);
  assert.equal(hit.phase, 'glitching');
  assert.equal(hit.tickIndex, 0);
  assert.ok(hit.shakeStrength > 0.85, 'expected strong initial world shake');
  assert.ok(hit.tickPulse > 0.5, 'expected frame glitch pulse on second 1');

  const mid = getGlitchState(10.5);
  assert.equal(mid.phase, 'glitching');
  assert.equal(mid.tickIndex, 5);
  assert.equal(mid.collideIntensity, 1.0);
  assert.equal(mid.tickPulse, 0, 'pulse rests between integer seconds');

  const tick8 = getGlitchState(12.05);
  assert.equal(tick8.tickIndex, 7);
  assert.ok(tick8.tickPulse > 0.5, 'expected pulse on each passing second');

  const done = getGlitchState(15.05);
  assert.equal(done.phase, 'done');
  assert.equal(done.collideIntensity, 0);
  assert.equal(done.shakeStrength, 0);

  assert.equal(POST_GLITCH_DIALOGUE.length, 6);
  assert.equal(POST_GLITCH_DIALOGUE[0].speaker, 'You');
  assert.ok(POST_GLITCH_DIALOGUE[0].text.includes('What the hell'));
  assert.ok(POST_GLITCH_DIALOGUE[1].text.includes('entire house'));
  assert.ok(POST_GLITCH_DIALOGUE[4].text.includes('trapped inside a game'));
  assert.ok(POST_GLITCH_DIALOGUE[5].text.includes('overthinking'));
});

test('getActiveTask hides finished tasks and reveals the next one until all are complete', () => {
  const done = new Set<string>();
  assert.equal(getActiveTask(done)?.id, 'rooms');
  done.add('rooms');
  assert.equal(getActiveTask(done)?.id, 'microwave');
  done.add('microwave');
  assert.equal(getActiveTask(done)?.id, 'generator');
  done.add('generator');
  assert.equal(getActiveTask(done)?.id, 'ac');
  done.add('ac');
  assert.equal(getActiveTask(done), null);
});

test('camera culling helpers detect house interior bounds and sphere-distance cutoff', () => {
  assert.equal(isInsideHouse(0, 2.5), true);
  assert.equal(isInsideHouse(9.0, 2.2), false);
  assert.equal(shouldCullByDistance(0, 0, 20, 0, 2, 30), false);
  assert.equal(shouldCullByDistance(0, 0, 45, 0, 2, 30), true);
});

test('post-glitch story objectives and hotel cutscene lines match polished script', () => {
  assert.equal(getStoryObjective('take_food')?.label, 'Take out food from oven');
  assert.equal(getStoryObjective('tv_sit', { tvOn: false })?.label, 'Turn on TV & sit with food');
  assert.equal(getStoryObjective('tv_sit', { tvOn: true })?.label, 'Sit on sofa with food');
  assert.equal(getStoryObjective('check_door')?.label, 'Check front door');
  assert.equal(getStoryObjective('ending'), null);

  assert.equal(KNOCK_WAKE_DIALOGUE[0].speaker, '???');
  assert.equal(KNOCK_WAKE_DIALOGUE[1].speaker, 'You');
  assert.ok(DOOR_CHECK_DIALOGUE[0].text.includes("who's out there"));
  assert.ok(DOOR_CHECK_DIALOGUE[1].text.includes('eat dinner'));

  assert.equal(HOTEL_DIALOGUE.length, 9);
  assert.equal(HOTEL_DIALOGUE[0].speaker, 'Mom');
  assert.equal(HOTEL_DIALOGUE[4].twitch, true);
  assert.ok(HOTEL_DIALOGUE[4].text.includes("Don't say that word"));
  assert.ok(HOTEL_DIALOGUE[6].text.includes('abandoned him'));
  assert.ok(HOTEL_DIALOGUE[7].text.includes('sacrifice'));
  assert.ok(HOTEL_DIALOGUE[8].text.includes('daughter in the UK'));
});

test('basement door blocks when closed, opens into stairwell descending below house floor, and triggers step-in', () => {
  const closed = new Set<string>();
  const hitClosed = resolvePlayerMove(0.8, -0.8, 2.4, -0.8, closed);
  assert.ok(hitClosed.x < 1.35, `expected closed basement door block, got ${hitClosed.x}`);

  const openBasement = new Set<string>(['basement']);
  const walkedIn = resolvePlayerMove(0.8, -0.8, 2.4, -0.8, openBasement);
  approx(walkedIn.x, 2.4);
  assert.equal(isInBasementStairwell(walkedIn.x, walkedIn.z), true);
  assert.equal(isSteppedIntoBasement(walkedIn.x, walkedIn.z), true);
  assert.equal(getZoneName(walkedIn.x, walkedIn.z), 'Basement');
  const stepY = walkableFloorY(walkedIn.x, walkedIn.z);
  assert.ok(stepY < HOUSE.floorY - 0.5 && stepY > BASEMENT.floorY, `expected mid-stair Y, got ${stepY}`);
});

test('light switches track midnight lights-off sleep gate and Chapter 2 wake-up lights & dialogue', () => {
  const lights: Record<string, boolean> = {};
  for (const sw of LIGHT_SWITCHES) lights[sw.id] = true;
  assert.equal(countHouseLightsOff(lights), 0);
  assert.equal(areAllHouseLightsOff(lights), false);
  assert.equal(getStoryObjective('midnight_sleep', { houseLights: lights })?.label, 'Go to sleep');

  for (const sw of LIGHT_SWITCHES) lights[sw.id] = false;
  assert.equal(countHouseLightsOff(lights), LIGHT_SWITCHES.length);
  assert.equal(areAllHouseLightsOff(lights), true);
  assert.equal(hasEnoughCh2LightsOn(lights), false);

  lights.hallway = true;
  assert.equal(hasEnoughCh2LightsOn(lights), true);
  assert.equal(getStoryObjective('enter_basement')?.label, 'Enter the basement');

  assert.equal(CHAPTER_2_TITLE, 'Chapter 2 : The Basement');
  assert.equal(CH2_KNOCK_DIALOGUE[0].speaker, '???');
  assert.equal(BASEMENT_OPEN_DIALOGUE.length, 3);
  assert.ok(BASEMENT_OPEN_DIALOGUE[0].text.includes('closed it'));
  assert.ok(BASEMENT_OPEN_DIALOGUE[1].text.includes('basement'));
  assert.ok(BASEMENT_OPEN_DIALOGUE[2].text.includes("isn't real"));

  // Every light switch (including bathroom) must sit outside solid interior wall colliders
  for (const sw of LIGHT_SWITCHES) {
    const buried = STATIC_COLLIDERS.some(
      (r) => sw.x > r.minX && sw.x < r.maxX && sw.z > r.minZ && sw.z < r.maxZ
    );
    assert.equal(buried, false, `light switch ${sw.id} is buried inside a wall at (${sw.x}, ${sw.z})`);
  }
  const bathSwitch = LIGHT_SWITCHES.find((s) => s.id === 'bathroom');
  assert.ok(bathSwitch, 'bathroom light switch must exist');
  assert.equal(getZoneName(bathSwitch.x, bathSwitch.z), 'Bathroom');

  // Chapters & dev checkpoints exist and link properly
  assert.equal(CHAPTERS.length, 2);
  assert.ok(CHECKPOINTS.length >= 12);
  for (const ch of CHAPTERS) {
    assert.ok(CHECKPOINTS.some((cp) => cp.id === ch.checkpointId));
  }

  const walkToLivingSwitch = resolvePlayerMove(-2.75, 3.15, -2.05, 1.65, new Set());
  approx(walkToLivingSwitch.x, -2.05);
  approx(walkToLivingSwitch.z, 1.65);
});

