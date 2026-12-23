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
  stepParentsWalk,
  getZoneName,
  formatClock,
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

test('parents dialogue matches exact 7-line sequence and walk path exits front door', () => {
  assert.equal(PARENT_DIALOGUE.length, 7);
  assert.equal(PARENT_DIALOGUE[0].speaker, 'Mother');
  assert.equal(PARENT_DIALOGUE[5].speaker, 'Mother & Father');
  assert.equal(PARENT_DIALOGUE[5].text, 'sureeeee');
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
