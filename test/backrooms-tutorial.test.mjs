import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

const rootHref = new URL('../', import.meta.url).href;
const threeHref = new URL('../public/vendor/three.module.min.js', import.meta.url).href;
register(`data:text/javascript,${encodeURIComponent(`
  export function resolve(spec, ctx, next) {
    if (spec === 'three') return next(${JSON.stringify(threeHref)}, ctx);
    if (spec.startsWith('/core/')) return next(${JSON.stringify(rootHref)} + spec.slice(1), ctx);
    return next(spec, ctx);
  }
`)}`);

const canvas2d = () => ({
  fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1, font: '12px sans-serif',
  fillRect() {}, clearRect() {}, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
  arc() {}, ellipse() {}, closePath() {}, fill() {}, stroke() {}, save() {}, restore() {},
  translate() {}, rotate() {}, scale() {}, fillText() {}, drawImage() {},
  measureText: (s) => ({ width: String(s).length * 7 }),
  createLinearGradient: () => ({ addColorStop() {} }),
  createRadialGradient: () => ({ addColorStop() {} }),
  createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
  putImageData() {},
  getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
});
const prevDoc = globalThis.document;
globalThis.document = {
  createElement: () => ({ width: 64, height: 64, style: {}, setAttribute() {}, getContext: canvas2d }),
  createElementNS: () => ({ setAttribute() {}, append() {}, style: {} }),
};
test.after(() => {
  if (prevDoc === undefined) delete globalThis.document;
  else globalThis.document = prevDoc;
});

const { createDifficultyRun, scoreEligible } = await import('../core/difficulty.mjs');
const { roomPath, roomDistances, toLocal } = await import('../public/world/backrooms/gen.js');
const { castFor, tonerHomes } = await import('../public/world/backrooms/cast.js');
const { doorPlan } = await import('../public/world/backrooms/doors.js');
const { planSupplies, plentyOfPaper } = await import('../public/world/backrooms/supplies.js');
const { readStock, drawPositive } = await import('../public/world/backrooms/carbon-copy.js');
const {
  ORIENTATION_SEED, isOrientationDone, markOrientationDone,
  planTutorialVisit, prepareTutorial,
} = await import('../public/world/backrooms/tutorial.js');
const { createKit } = await import('../public/world/backrooms/kit.js');
const { BUILDERS } = await import('../public/world/backrooms/rooms.js');
const { buildWorld, loadCatalogue } = await import('../public/world/backrooms/world.js');

test('tutorial plan: linear path, zero overlapping rooms, locked Toner in Room 4, unranked scoring, and no random supply clutter', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
  assert.equal(isOrientationDone(storage), false);
  markOrientationDone(storage);
  assert.equal(isOrientationDone(storage), true);

  const runDiff = createDifficultyRun('training-wheels', { ranked: false });
  assert.equal(scoreEligible(runDiff.report()), false, 'tutorial visits are never score-eligible');

  const visit = planTutorialVisit({ name: 'Tester' });
  const level = visit.level;
  assert.equal(visit.seed, ORIENTATION_SEED);
  assert.equal(visit.depths, 1);
  assert.equal(level.tutorial, true);

  // Every room footprint is disjoint on the integer floorplan grid
  const cells = new Map();
  for (const r of level.rooms) {
    for (let x = Math.floor(r.x); x < Math.ceil(r.x + r.w); x++) {
      for (let z = Math.floor(r.z); z < Math.ceil(r.z + r.d); z++) {
        const key = `${x},${z}`;
        assert.equal(cells.has(key), false, `cell ${key} claimed by both room ${cells.get(key)} and ${r.id}`);
        cells.set(key, r.id);
      }
    }
  }

  // Unbroken main path from Room 0 (Cubicle) to Room 8 (Fire Exit)
  const path = roomPath(level, level.start.room, level.exit.room);
  assert.deepEqual(path, [0, 1, 2, 3, 4, 5, 6, 8]);
  assert.ok(roomDistances(level, 0).get(7) >= 2, 'Mascot gallery is safely >= 2 steps from start');

  // Cast & doors: Mascot + Toner on Floor 0, Toner strictly locked to Room 4 (Dripping Plenum)
  assert.deepEqual(castFor(visit, 0).map((c) => c.id), ['pirate', 'toner']);
  assert.deepEqual(tonerHomes(level, 1), [4]);
  const doors = doorPlan(level);
  assert.ok(doors.length >= 4, 'fire doors hang along the tutorial corridor');

  // Procedural random loot stays out of the authored tutorial rooms
  assert.deepEqual(planSupplies(level, ['battery', 'paper', 'lighter']), []);
  assert.deepEqual(plentyOfPaper(level), []);
});

test('Carbon Camera V1 stock: supports both world props, pocket items, and 4-panel wooden doorways', () => {
  for (const id of ['chair', 'desk', 'file-four', 'torch', 'wooddoor']) {
    const stock = readStock(id);
    assert.equal(stock.bounds.y0, 0, `${id} stock rests flush at y0 = 0`);
    assert.ok(stock.vox.map.size > 50, `${id} stock has substantial voxel geometry`);
    let drew = false;
    const ctx = {
      ...canvas2d(),
      putImageData(img) { drew = img.data.some((v) => v > 0); },
    };
    drawPositive(ctx, stock);
    assert.equal(drew, true, `${id} renders a Polaroid contact positive`);
  }
});

test('tutorial 3D world: builds all 9 rooms cleanly and drives wall-lean seam + counterweight fire shutter + ceiling door source', async (t) => {
  const visit = planTutorialVisit({ name: 'Tester' });
  const level = visit.level;
  const kit = createKit();
  const builders = { ...BUILDERS };
  prepareTutorial(level, builders);

  const leftItems = [];
  let seamBroken = false;
  let shutterSolved = false;
  const env = {
    level,
    cast: [],
    kit,
    builders,
    catalogue: await loadCatalogue(kit),
    barricadesEnabled: true,
    lighting: false,
    officePolish: true,
    ready: [],
    play() {},
    interfere() {},
    sound: { play() {}, air() {} },
    hud: { glitch() {} },
    inventory: {
      physical: {
        placeAuthorItem(_rt, type, x, z, opt) { leftItems.push({ type, x, z, opt }); },
      },
    },
    tutorialState: {
      onSeamBroken() { seamBroken = true; },
      onShutterSolved() { shutterSolved = true; },
    },
  };

  const world = await buildWorld(kit, level, env);
  env.world = world;
  for (const fn of env.ready) fn();
  t.after(() => { world.dispose(); kit.dispose(); });

  assert.equal(world.rooms.length, 9);
  for (const r of world.rooms) assert.notEqual(r.flat, true, `room #${r.id} passed no-trap reachability without flattening`);

  // Carbon Camera V1 sources include both the 4-drawer cabinet AND the overhead Ceiling Door leading into Room 6!
  assert.ok(Array.isArray(env.carbonSources) && env.carbonSources.length >= 2);
  const ceilDoorSrc = env.carbonSources.find((s) => s.stockId === 'wooddoor');
  assert.ok(ceilDoorSrc && ceilDoorSrc.doorTarget, 'overhead ceiling door has destination into Exit Lobby');
  assert.equal(world.roomAt(ceilDoorSrc.doorTarget.x, ceilDoorSrc.doorTarget.z)?.id, 6);

  // Room 0: Yielding taped drywall seam starts solid, and breaks open after leaning north into it
  const r0 = world.rooms[0];
  world.enter(r0);
  const seamCol = r0.colliders[r0.colliders.length - 1];
  assert.equal(seamCol.on, true);
  for (let step = 0; step < 30; step++) {
    world.update(0.1, step * 0.1, { x: 0, z: 0.34, yaw: 0, moving: true, speed: 0.02, wishX: 0, wishZ: -1, frozen: false });
  }
  assert.equal(seamBroken, true, 'leaning north into the taped wall breaks the cubicle seam');
  assert.equal(seamCol.on, false, 'seam collider disables so player walks into Room 1');

  // Room 5: Counterweight Fire Shutter opens while standing on brass plate, closes off plate, and stays open once a prop rests on plate
  const r5 = world.rooms[5];
  world.enter(r5);
  const shutterCol = r5.colliders[r5.colliders.length - 1];
  assert.equal(shutterCol.on, true, 'fire shutter starts closed');

  const plateWorldX = r5.def.cx + 1.85, plateWorldZ = r5.def.cz - 1.6;
  for (let step = 0; step < 25; step++) {
    world.update(0.1, 3 + step * 0.1, { x: plateWorldX, z: plateWorldZ, yaw: 0, moving: false, speed: 0, wishX: 0, wishZ: 0, frozen: false });
  }
  assert.equal(shutterCol.on, false, 'standing on counterweight plate raises fire shutter');

  for (let step = 0; step < 25; step++) {
    world.update(0.1, 6 + step * 0.1, { x: r5.def.cx, z: r5.def.cz, yaw: 0, moving: false, speed: 0, wishX: 0, wishZ: 0, frozen: false });
  }
  assert.equal(shutterCol.on, true, 'stepping off empty counterweight plate drops fire shutter again');

  // Simulate printing a twin prop onto the counterweight plate
  world.furniture.push({ x: plateWorldX, y: 0, z: plateWorldZ, away: null, group: { visible: true } });
  for (let step = 0; step < 25; step++) {
    world.update(0.1, 9 + step * 0.1, { x: r5.def.cx, z: r5.def.cz, yaw: 0, moving: false, speed: 0, wishX: 0, wishZ: 0, frozen: false });
  }
  assert.equal(shutterSolved, true, 'prop on counterweight plate triggers solved callback');
  assert.equal(shutterCol.on, false, 'printed prop permanently holds fire shutter open while player walks to exit');
});
