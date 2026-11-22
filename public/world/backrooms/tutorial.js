// BlockRooms — Standalone "New Hire Orientation (Day 0)" Tutorial Level-Pack.
// Keeps the main roguelite Floor 1–4 seed loop 100% instant-start for veterans & speedrunners,
// while giving first-time players a tight, linear ~3-minute playable introduction:
//   Step 1 (Room 0): Late-night workstation, supplies & leaning through a marked wall seam (`lean`)
//   Step 2 (Rooms 1–2): Gaze-freezing the Mascot through glass (`sight`), shutting doors & furniture barricading (`doors`)
//   Step 3 (Rooms 3–4): Flashlight (`F`), pockets (`Tab`), and crouching silently past ceiling Waste Toner (`hush`)
//   Step 4 (Room 5): Carbon Camera V1 — copy either a Prop onto the counterweight plate OR the Ceiling Door onto carpet!
//   Step 5 (Rooms 6 & 8): Fire Exit stairwell & leaning through the taped daylight wall (`leaving.js`)
import * as THREE from 'three';
import { Batch, lin, WHITE } from './kit.js';
import { T, WALL_H, DOOR_H, TILE, EXIT_DEPTH, hsl, makeRng, toLocal, toWorld, wallFrame, wallPoint } from './gen.js';
import { THIN_W, LEAN, lean, pressing, answer } from './marks.js';
import { tapeMark } from './traces.js';
import { buildItemProp } from './hand.js';
import { woodDoorVox, WOODDOOR } from './wooddoor.model.js';
import { whole, CABINETS } from './cabinets.model.js';
import { CLOTH_TINT } from './carbon-copy.js';

export const ORIENTATION_KEY = 'blockrooms:orientation';
export const ORIENTATION_SESSION_KEY = 'blockrooms:tutorial';
export const ORIENTATION_SEED = 'ORIENT-98';

export function isOrientationDone(storage = globalThis.localStorage) {
  try { return storage?.getItem(ORIENTATION_KEY) === 'done'; } catch { return false; }
}

export function markOrientationDone(storage = globalThis.localStorage) {
  try { storage?.setItem(ORIENTATION_KEY, 'done'); return true; } catch { return false; }
}

function makeLook(wallHSL, carpetHSL, trimHSL, tube = '#fff6dc', pattern = 'dots', family = 'yellow') {
  const [wh, ws, wl] = wallHSL, [ch, cs, cl] = carpetHSL, [th, ts, tl] = trimHSL;
  return {
    family, pattern, floor: 'carpet',
    wall: hsl(wh, ws, wl),
    ink: hsl(wh - 4, ws + 0.08, wl - 0.12),
    pale: hsl(wh, Math.max(0, ws - 0.05), wl + 0.07),
    carpet: hsl(ch, cs, cl),
    trim: hsl(th, ts, tl),
    ceil: hsl(wh, 0.14, 0.80),
    tube,
  };
}

function layGridPanels(W, D, mode = 'normal') {
  const panels = [];
  const snapX = (v) => (Math.round(v / TILE - 0.5) + 0.5) * TILE;
  const snapZ = (v) => Math.round(v / TILE) * TILE;
  const stepX = 2.4, stepZ = 2.4;
  const nx = Math.max(1, Math.round(W / stepX)), nz = Math.max(1, Math.round(D / stepZ));
  const seen = new Set();
  for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) {
    let x = snapX(-W / 2 + ((ix + 0.5) * W) / nx);
    let z = snapZ(-D / 2 + ((iz + 0.5) * D) / nz);
    while (Math.abs(x) + TILE / 2 > W / 2 - 0.05 && Math.abs(x) > 0.2) x -= Math.sign(x) * TILE;
    while (Math.abs(z) + TILE > D / 2 - 0.05 && Math.abs(z) > 0.2) z -= Math.sign(z) * TILE;
    const key = `${x.toFixed(2)},${z.toFixed(2)}`;
    if (seen.has(key) || Math.abs(x) + TILE / 2 > W / 2 || Math.abs(z) + TILE > D / 2) continue;
    seen.add(key);
    let state = 'on';
    if (mode === 'dim' && (ix + iz) % 2 === 1) state = 'dead';
    if (mode === 'plenum') state = iz === 0 || iz === nz - 1 ? 'flicker' : 'dead';
    panels.push({ x, z, state });
  }
  if (!panels.some((p) => p.state !== 'dead') && panels.length) panels[0].state = 'on';
  return panels;
}

/**
 * Build the deterministic 1-floor Tutorial Level & Visit Plan.
 * Linear main chain along -z:
 *   0 (start cubicle) -> 1 (sight window) -> 2 (doors & barricade) -> 3 (dim torch alcove)
 *   -> 4 (dark plenum w/ ceiling Toner, depth=4) -> 5 (Reprographics & Carbon Camera V1)
 *   -> 6 (Exit lobby) -> 8 (Fire Exit stairwell w/ yielding taped daylight wall)
 *   Plus Room 7 (sealed Mascot gallery beside Rooms 1 & 2: observation window to 1, fire door to 2).
 */
export function buildTutorialLevel(opt = {}) {
  const yellowLook = makeLook([53, 0.50, 0.69], [50, 0.17, 0.43], [31, 0.42, 0.29], '#fff6dc', 'dots', 'yellow');
  const cubicleLook = makeLook([38, 0.26, 0.76], [216, 0.16, 0.36], [216, 0.16, 0.24], '#eef6ff', 'stripes', 'beige');
  const reproLook = makeLook([96, 0.22, 0.67], [84, 0.14, 0.40], [30, 0.30, 0.27], '#f3ffe6', 'diamonds', 'sage');

  const specs = [
    // 0: Upstairs 11:58 PM Cubicle (start)
    { id: 0, kind: 'start', arch: null, x: -3, z: 0, w: 6, d: 6, rot: 0, H: WALL_H, look: cubicleLook, panelMode: 'normal', power: 1.0, depth: 0, toExit: 7 },
    // 1: Observation Gallery (window on east wall x=3 into Room 7)
    { id: 1, kind: 'plain', arch: null, x: -3, z: -7, w: 6, d: 7, rot: 0, H: 2.8, look: yellowLook, panelMode: 'normal', power: 0.95, depth: 1, toExit: 6 },
    // 2: Fire-Door & Barricade Vestibule (east fire-door to Room 7, north fire-door to Room 3)
    { id: 2, kind: 'plain', arch: null, x: -3, z: -14, w: 6, d: 7, rot: 0, H: 2.7, look: yellowLook, panelMode: 'normal', power: 0.92, depth: 2, toExit: 5 },
    // 3: Dim Supply & Flashlight Alcove
    { id: 3, kind: 'plain', arch: null, x: -3, z: -20, w: 6, d: 6, rot: 0, H: WALL_H, look: yellowLook, panelMode: 'dim', power: 0.55, depth: 3, toExit: 4 },
    // 4: Dripping Plenum Hall (depth=4 & kind='plain' -> sole eligible tonerHomes() room!)
    { id: 4, kind: 'plain', arch: null, x: -3, z: -30, w: 6, d: 10, rot: 0, H: 3.0, look: yellowLook, panelMode: 'plenum', power: 0.36, depth: 4, toExit: 3 },
    // 5: Reprographics & Carbon Camera V1 Bay (kind='special' so tonerHomes skips it!)
    { id: 5, kind: 'special', arch: 'tut-repro', x: -4, z: -39, w: 8, d: 9, rot: 0, H: 3.6, look: reproLook, panelMode: 'normal', power: 1.05, depth: 5, toExit: 2 },
    // 6: Exit Lobby (kind='special' so tonerHomes skips it!)
    { id: 6, kind: 'special', arch: 'tut-lobby', x: -3, z: -45, w: 6, d: 6, rot: 0, H: WALL_H, look: yellowLook, panelMode: 'normal', power: 0.95, depth: 6, toExit: 1 },
    // 7: Mascot Observation Gallery (shares x=3 wall with Rooms 1 & 2; depth=3 < 4 so tonerHomes skips it!)
    { id: 7, kind: 'plain', arch: null, x: 3, z: -13, w: 5, d: 12, rot: 0, H: 2.8, look: yellowLook, panelMode: 'dim', power: 0.72, depth: 3, toExit: 6 },
    // 8: Fire Exit Stairwell with Taped Yielding Daylight Wall (`way: 'wall'`)
    { id: 8, kind: 'exit', arch: null, x: -1.5, z: -45 - EXIT_DEPTH, w: 3, d: EXIT_DEPTH, rot: 0, H: WALL_H, look: yellowLook, panelMode: 'normal', power: 0.9, depth: 7, toExit: 0, way: 'wall', name: 'Fire exit' },
  ];

  const rooms = specs.map((s) => {
    const W = (s.rot % 2 ? s.d : s.w) - T, D = (s.rot % 2 ? s.w : s.d) - T;
    return {
      id: s.id, kind: s.kind, arch: s.arch, name: s.name || null, way: s.way || undefined,
      x: s.x, z: s.z, w: s.w, d: s.d, rot: s.rot, y: 0, H: s.H, crawl: false,
      cx: s.x + s.w / 2, cz: s.z + s.d / 2, W, D,
      depth: s.depth, toExit: s.toExit,
      look: s.look,
      light: { mode: s.panelMode === 'dim' || s.panelMode === 'plenum' ? 'dim' : 'normal', power: s.power, dead: 0, flicker: s.panelMode === 'plenum' ? 2 : 0 },
      panels: layGridPanels(W, D, s.panelMode),
      doors: [], links: [], pts: [], stairs: [], pillars: [], dress: [], wins: [],
    };
  });

  const links = [];
  const connect = (aId, bId, axis, at, from, to, extra = {}) => {
    const a = rooms[aId], b = rooms[bId];
    const link = { id: links.length, a: aId, b: bId, axis, at, from, to, y: 0, h: DOOR_H, door: false, kind: 'door', ...extra };
    links.push(link);
    for (const r of [a, b]) {
      r.links.push(link.id);
      const mid = (from + to) / 2;
      const ix = axis === 'x' ? at + (r.x === at ? 0.7 : -0.7) : mid;
      const iz = axis === 'x' ? mid : at + (r.z === at ? 0.7 : -0.7);
      r.pts.push({ link: link.id, x: ix, z: iz });
      const wx = axis === 'x' ? at : mid, wz = axis === 'x' ? mid : at;
      const p = toLocal(r, wx, wz);
      const side = Math.abs(Math.abs(p.z) - (r.D + T) / 2) < 1e-6 && Math.abs(p.x) <= r.W / 2
        ? (p.z > 0 ? 'front' : 'back') : (p.x > 0 ? 'right' : 'left');
      r.doors.push({
        side,
        c: side === 'front' || side === 'back' ? p.x : p.z,
        w: Math.round((to - from) * 100) / 100,
        link: link.id,
        to: aId === r.id ? bId : aId,
        kind: link.kind,
        door: link.door,
        sill: 0,
        h: link.h,
      });
    }
    return link;
  };

  connect(0, 1, 'z', 0, -0.7, 0.7);                        // 0 -> 1 (behind yielding taped drywall seam!)
  connect(1, 2, 'z', -7, -0.9, 0.9);                       // 1 -> 2 (double fire doors)
  connect(2, 3, 'z', -14, -0.9, 0.9);                      // 2 -> 3 (double fire doors)
  connect(3, 4, 'z', -20, -0.9, 0.9);                      // 3 -> 4 (double fire doors)
  connect(4, 5, 'z', -30, -0.9, 0.9);                      // 4 -> 5 (double fire doors)
  connect(5, 6, 'z', -39, -0.9, 0.9);                      // 5 -> 6 (gated by Counterweight Fire Shutter!)
  connect(6, 8, 'z', -45, -0.6, 0.6, { door: true });      // 6 -> 8 (Fire Exit push-bar steel door)
  connect(2, 7, 'x', 3, -11.4, -9.6);                      // 2 <-> 7 (side fire doors to Mascot Gallery)

  // Chest-height observation window between Room 1 (x: -3..3, z: -7..0) and Room 7 (x: 3..8, z: -13..-1)
  const win = { id: 0, a: 1, b: 7, axis: 'x', at: 3, from: -5.8, to: -1.8, y0: 0.9, y1: 2.0 };
  const windows = [win];
  for (const r of [rooms[1], rooms[7]]) {
    const mid = (win.from + win.to) / 2, p = toLocal(r, win.at, mid);
    const side = p.x > 0 ? 'right' : 'left';
    r.wins.push({ side, c: p.z, w: win.to - win.from, y0: win.y0, y1: win.y1, to: r.id === 1 ? 7 : 1, win: 0 });
  }

  // Lit EXIT sign over Room 6's north door into the Fire Exit
  const exitDoorIdx = rooms[6].doors.findIndex((d) => d.to === 8);
  if (exitDoorIdx >= 0) rooms[6].sign = { door: exitDoorIdx, text: 'EXIT' };

  const names = Array.isArray(opt.agents) && opt.agents.length ? opt.agents.slice(0, 6) : ['Amber Vireo', 'Ivory Marten', 'Ember Numbat'];

  return {
    seed: ORIENTATION_SEED,
    tutorial: true,
    theme: 'yellow',
    depth: 0,
    depths: 1,
    difficulty: 'easy', // lets toner.js place exactly 1 territorial Toner in Room 4 via tonerHomes()
    rooms,
    links,
    windows,
    specials: [rooms[5], rooms[6]],
    picked: [],
    cast: names,
    projects: opt.projects || ['Orientation'],
    tasks: opt.tasks || ['Complete New Hire Orientation'],
    name: opt.name || 'New Hire',
    pursuer: { room: 7, corner: 2, face: 2 }, // Mascot stands in Room 7 right across the observation window!
    start: { room: 0, x: 0, z: 4.4, yaw: 0 },
    exit: { room: 8, way: 'wall' },
    thin: { room: 6, side: 'left', at: 0, print: false },
    shaft: null,
    hint: 'the reprographics bay',
    stamp: { year: 1998, month: 'NOV', day: 14, hour: 23, minute: 58 },
    hum: 60,
  };
}

export function planTutorialVisit(opt = {}) {
  const level = buildTutorialLevel(opt);
  return {
    seed: ORIENTATION_SEED,
    tutorial: true,
    depths: 1,
    mascot: 0,
    card: false,
    headline: null,
    hand: [],
    company: [
      { id: 'pirate', floor: 0 },
      { id: 'toner', floor: 0 },
    ],
    floors: [{
      depth: 0, seed: ORIENTATION_SEED, theme: 'yellow', prev: null, next: null,
      way: 'wall', hand: [], rooms: level.rooms.length, baseRooms: level.rooms.length,
      must: [], mascot: true, coins: [], difficulty: 'easy',
    }],
    level,
  };
}

/**
 * Author the custom geometry, props, yielding drywall seam, counterweight shutter, and Carbon Camera V1 station.
 */
export function prepareTutorial(level, builders) {
  const basePlain = builders.plain;

  // Room 0: 11:58 PM Upstairs Cubicle + Yielding Painter's-Tape Wall Seam across the north archway
  builders.start = (c) => {
    c.shell();
    const desk = c.prop('desk', -1.05, 1.85, { rot: 0 });
    c.prop('crt', -1.05, 1.70, { y: desk.top, solid: false });
    c.prop('keyboard', -1.05, 2.05, { y: desk.top, solid: false });
    c.prop('chair', -1.05, 2.68, { o: { color: '#3f7f9a' } });
    c.prop('plant', 2.05, 2.1);
    c.prop('cooler', 2.05, -1.6, { rot: -Math.PI / 2 });
    // Starter supplies framed clearly on the desk in front of the player
    c.leave('torch', -0.48, 1.98, { y: desk.top });
    c.leave('battery', -1.52, 1.98, { y: desk.top });

    // False drywall partition covering the north doorway (x = -0.85..0.85, z = -c.D/2 = -2.9) with painter's tape on its front face!
    const zWall = -c.D / 2 + 0.025;
    const partBatch = new Batch();
    const wallRgb = lin(c.look.wall), trimRgb = lin(c.look.trim), tapeRgb = lin('#4e79b8');
    partBatch.box(-0.85, 0, zWall - 0.04, 0.85, 2.22, zWall + 0.02, wallRgb);
    partBatch.box(-0.85, 0, zWall + 0.02, 0.85, 0.11, zWall + 0.042, trimRgb);
    // Crisp blue painter's-tape doorway outline adhered directly onto the partition face so it bows & breaks with the wall
    partBatch.box(-0.49, 0.11, zWall + 0.021, -0.44, 1.98, zWall + 0.026, tapeRgb);
    partBatch.box(-0.49, 1.93, zWall + 0.021, 0.49, 1.98, zWall + 0.026, tapeRgb);
    partBatch.box(0.44, 0.11, zWall + 0.021, 0.49, 1.52, zWall + 0.026, tapeRgb);
    const partition = c.dynamic(partBatch, { pivot: [0, 0, zWall] });

    // Fluttering painter's-tape loose ends + floor roll mounted proud of zWall + 0.024
    const seamSurface = {
      y: 0,
      at: (u, off = 0) => ({ x: u, z: zWall + 0.024 + off, n: [0, 0, 1], U: [1, 0, 0] }),
    };
    const mark = tapeMark(c, seamSurface, 0, makeRng('tut:seam'), { stir: true });
    const leak = [1.0, 0.94, 0.68], glow = c.shining('tut-seam-glow', c.kit.tex.white(), 1.3, leak);
    glow.quad([-0.44, 0.002, zWall + 0.045], [0.44, 0.002, zWall + 0.045], [0.44, 0.014, zWall + 0.045], [-0.44, 0.014, zWall + 0.045]);

    const worldSeam = c.toWorld(0, zWall);
    const seamCol = {
      x0: worldSeam.x - 0.85, x1: worldSeam.x + 0.85,
      z0: worldSeam.z - 0.14, z1: worldSeam.z + 0.14,
      on: true, keep: true, tall: true, top: 2.2,
    };
    (c.env.ready || (c.env.ready = [])).push(() => { c.rt.colliders.push(seamCol); });

    let held = 0, broken = false;
    c.tick((dt, t, me) => {
      if (broken) return;
      for (const k of mark.loose) {
        k.node.rotation[k.axis] = Math.sin(t * (2.6 + k.len) + k.phase) * (0.06 + held * 0.25);
      }
      if (!me.inside) { held = 0; return; }
      const f = wallFrame(c.room, 'back', me.x, me.z);
      const pushInto = -me.world.wishZ; // north is -z
      const isPressing = pressing(f.d - 0.08, f.c, THIN_W + 0.35, pushInto, me.speed);
      const was = held;
      held = lean(held, dt, isPressing);
      const ans = answer(true, held);
      partition.position.z = zWall - ans.open * 0.06;
      if (held > 0 && was === 0) { c.env.play('creak', worldSeam.x, worldSeam.z, 5); c.env.play('rustle', worldSeam.x, worldSeam.z, 4); }
      if (held > 0.05) { c.env.interfere(0.35 + 0.55 * Math.min(1, held / LEAN)); c.env.hud.glitch(0.2); }
      if (ans.through) {
        broken = true;
        seamCol.on = false;
        partition.visible = false;
        for (const k of mark.loose) k.node.visible = false;
        c.env.sound.play('thunk');
        c.env.sound.play('static', { dur: 0.75, vol: 0.7 });
        c.env.interfere(0.95);
        c.env.hud.glitch(0.65);
        c.env.tutorialState?.onSeamBroken?.();
      }
    });
  };

  // Rooms 1, 2, 3, 4, 7: customized plain rooms
  builders.plain = (c) => {
    const id = c.room.id;
    if (id === 1) {
      // Room 1: Observation Gallery (window on right wall looking at Mascot in Room 7)
      c.shell();
      c.prop('wetsign', -1.6, 1.2, { rot: 0.3 });
      c.prop('plant', -2.1, -2.4);
      return;
    }
    if (id === 2) {
      // Room 2: Fire-Door & Barricade Vestibule (movable desk & chairs right beside the Mascot's side door!)
      c.shell();
      c.prop('desk', 0.9, 0.9, { rot: Math.PI / 2 });
      c.prop('chair', -1.2, 0.6, { o: { color: '#6f8a4a' } });
      c.prop('trolley', -1.7, -1.4);
      return;
    }
    if (id === 3) {
      // Room 3: Dim Flashlight & Supply Alcove
      c.shell();
      const desk = c.prop('desk', -1.5, 0.2, { rot: Math.PI / 2 });
      c.leave('battery', -1.45, -0.1, { y: desk.top });
      c.leave('snack', -1.45, 0.45, { y: desk.top });
      return;
    }
    if (id === 4) {
      // Room 4: Dripping Plenum Hall (Waste Toner overhead!)
      c.shell();
      // Dark toner ink stain on the carpet along the center of the hall to telegraph what hangs above
      const stain = new Batch();
      stain.box(-0.65, 0.002, -0.65, 0.65, 0.008, 0.65, [0.05, 0.06, 0.09]);
      stain.box(-0.38, 0.003, -0.95, 0.48, 0.009, 0.88, [0.08, 0.09, 0.13]);
      c.add(new THREE.Mesh(c.kit.plain(stain), c.kit.surface()));
      c.prop('boxes', -2.1, 2.8);
      c.prop('boxes', 2.1, -2.6);
      return;
    }
    if (id === 7) {
      // Room 7: Mascot's side gallery
      c.shell();
      c.prop('cabinet', 1.4, 3.8, { rot: -Math.PI / 2 });
      return;
    }
    basePlain(c);
  };

  // Room 5: Reprographics & Carbon Camera V1 Bay (Props + Ceiling Doorway!)
  builders['tut-repro'] = (c) => {
    c.shell();
    // Central Reprographics Desk holding the Carbon Camera V1 + spare battery
    const tableX = -1.6, tableZ = 1.6, desktop = 0.65;
    const deskCol = c.solid(tableX - 0.85, tableZ - 0.45, tableX + 0.85, tableZ + 0.45, { top: desktop, keep: true });
    const counterBatch = new Batch();
    counterBatch.box(tableX - 0.82, 0, tableZ - 0.42, tableX + 0.82, desktop, tableZ + 0.42, [0.58, 0.54, 0.46]);
    counterBatch.box(tableX - 0.86, desktop - 0.05, tableZ - 0.46, tableX + 0.86, desktop, tableZ + 0.46, [0.76, 0.73, 0.64]);
    c.add(new THREE.Mesh(c.kit.geometry(counterBatch, c.rt.lights, c.rt.amb, c.rt.lighting), c.kit.surface()));

    const camProp = buildItemProp(c.kit, 'carbon-camera');
    const px = tableX + 0.35, pz = tableZ + 0.08;
    camProp.name = 'tutorial-carbon-camera';
    camProp.position.set(px, desktop + 0.004, pz);
    camProp.rotation.y = 2.65;
    c.add(camProp);
    c.after.push(() => camProp.userData.light?.(c.sample(px, desktop + 0.12, pz)));
    c.leave('battery', tableX - 0.42, tableZ + 0.08, { y: desktop });

    c.use({
      x: px, z: pz, r: 1.45, inventoryItem: true, label: 'Carbon Camera V1',
      when: () => camProp.visible,
      use: () => c.env.tutorialState?.takeCamera?.(camProp),
    });

    // Source props behind low bollard posts (so they can't simply be dragged onto the plate — copy them instead!)
    c.prop('chair', -2.5, -0.6, { o: { color: CLOTH_TINT } });
    const fixedCabinetModel = c.kit.model('tut:source-cabinet', () => whole('four'), { ao: false });
    const cabBatch = new Batch(true);
    cabBatch.addVox(fixedCabinetModel.solid, new THREE.Matrix4().makeScale(CABINETS.scale, CABINETS.scale, CABINETS.scale));
    const cabGeo = c.kit.geometry(cabBatch, c.rt.lights, c.rt.amb, c.rt.lighting);
    cabGeo.computeBoundingBox();
    const cabMesh = new THREE.Mesh(cabGeo, c.kit.surface({ vox: true }));
    cabMesh.position.set(-2.95, 0, -2.2);
    c.add(cabMesh);
    const cabCol = c.solid(-3.35, -2.6, -2.55, -1.8, { top: 1.35, keep: true });
    // Low yellow steel bollards framing the copy alcove so original chair stays on the west side
    const bollard = new Batch();
    for (const bz of [-3.1, -1.6, -0.1, 1.3]) bollard.box(-1.55, 0, bz - 0.06, -1.43, 0.85, bz + 0.06, [0.78, 0.62, 0.18]);
    c.add(new THREE.Mesh(c.kit.geometry(bollard, c.rt.lights, c.rt.amb, c.rt.lighting), c.kit.surface()));
    c.solid(-1.56, -3.2, -1.42, 1.38, { top: 0.85, keep: true });

    // Overhead Unreachable Ceiling Door (Solution B: scan the ceiling door & print an upright doorway onto carpet!)
    const ceilDoorFine = woodDoorVox({ w: 0.90, h: 1.95, colour: '#78563c' });
    const ceilModel = c.kit.model('tut:ceil-door', () => ceilDoorFine, { ao: false });
    const ceilBatch = new Batch(true);
    ceilBatch.addVox(ceilModel.solid, new THREE.Matrix4().makeScale(WOODDOOR.voxel, WOODDOOR.voxel, WOODDOOR.voxel));
    const ceilGeo = c.kit.geometry(ceilBatch, c.rt.lights, c.rt.amb, c.rt.lighting);
    ceilGeo.computeBoundingBox();
    const ceilMesh = new THREE.Mesh(ceilGeo, c.kit.surface({ vox: true }));
    const cdX = 0.2, cdZ = -0.9, cdY = c.H - 0.02;
    ceilMesh.position.set(cdX, cdY, cdZ - 0.95);
    ceilMesh.rotation.x = Math.PI / 2; // flat against the ceiling looking down!
    c.add(ceilMesh);
    // Cream ceiling architrave trim around the overhead door
    const trimBatch = new Batch();
    trimBatch.box(cdX - 0.54, cdY - 0.04, cdZ - 1.04, cdX + 0.54, cdY, cdZ - 0.95, [0.86, 0.82, 0.72]);
    trimBatch.box(cdX - 0.54, cdY - 0.04, cdZ + 0.95, cdX + 0.54, cdY, cdZ + 1.04, [0.86, 0.82, 0.72]);
    trimBatch.box(cdX - 0.54, cdY - 0.04, cdZ - 0.95, cdX - 0.45, cdY, cdZ + 0.95, [0.86, 0.82, 0.72]);
    trimBatch.box(cdX + 0.45, cdY - 0.04, cdZ - 0.95, cdX + 0.54, cdY, cdZ + 0.95, [0.86, 0.82, 0.72]);
    c.add(new THREE.Mesh(c.kit.plain(trimBatch), c.kit.surface()));

    const cabWorld = c.toWorld(-2.95, -2.2);
    const ceilWorld = c.toWorld(cdX, cdZ);
    const lobbyDest = toWorld(level.rooms[6], 0, 1.8);
    (c.env.carbonSources || (c.env.carbonSources = [])).push(
      {
        stockId: 'file-four', body: cabMesh, collider: cabCol, room: c.room.id,
        x: cabWorld.x, y: 0, z: cabWorld.z, turn: 0,
      },
      {
        stockId: 'wooddoor', label: 'Ceiling door', body: ceilMesh, collider: null, room: c.room.id,
        x: ceilWorld.x, y: cdY - 0.2, z: ceilWorld.z, turn: 0,
        doorTarget: { x: lobbyDest.x, z: lobbyDest.z, yaw: 0 },
      },
    );

    // Brass Counterweight Floor Plate (Solution A: print ANY prop onto the plate to hold open the north Fire Shutter!)
    const plateX = 1.85, plateZ = -1.6;
    const plateBase = new Batch();
    plateBase.box(plateX - 0.72, 0.002, plateZ - 0.72, plateX + 0.72, 0.022, plateZ + 0.72, [0.28, 0.27, 0.24]);
    // Yellow cable conduit along carpet from plate to north Fire Shutter
    plateBase.box(0.85, 0.002, -c.D / 2 + 0.1, plateX, 0.015, -c.D / 2 + 0.22, [0.82, 0.66, 0.16]);
    plateBase.box(plateX - 0.06, 0.002, -c.D / 2 + 0.22, plateX + 0.06, 0.015, plateZ - 0.72, [0.82, 0.66, 0.16]);
    c.add(new THREE.Mesh(c.kit.plain(plateBase), c.kit.surface()));

    const padBatch = new Batch();
    padBatch.box(-0.62, 0, -0.62, 0.62, 0.04, 0.62, [0.76, 0.62, 0.28]);
    const padMesh = c.dynamic(padBatch, { pivot: [0, 0, 0] });
    padMesh.position.set(plateX, 0.018, plateZ);

    const lampMat = new THREE.MeshBasicMaterial({ color: 0xff9e3d });
    const lampMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.08), lampMat);
    lampMesh.position.set(1.12, 1.55, -c.D / 2 + 0.06);
    c.add(lampMesh);

    // Heavy Steel Fire Shutter across north doorway (x = -0.95..0.95, z = -c.D/2)
    const shutZ = -c.D / 2 + 0.04;
    const shutBatch = new Batch();
    for (let s = 0; s < 9; s++) {
      const sy0 = s * 0.24, sy1 = sy0 + 0.225;
      shutBatch.box(-0.96, sy0, -0.035, 0.96, sy1, 0.035, s % 2 ? [0.42, 0.45, 0.48] : [0.50, 0.53, 0.56]);
    }
    shutBatch.box(-0.96, 0, -0.04, 0.96, 0.12, 0.04, [0.78, 0.58, 0.16]);
    const shutter = c.dynamic(shutBatch, { pivot: [0, 0, 0] });
    shutter.position.set(0, 0, shutZ);

    const shutWorld = c.toWorld(0, shutZ);
    const plateWorld = c.toWorld(plateX, plateZ);
    const shutterCol = {
      x0: shutWorld.x - 0.96, x1: shutWorld.x + 0.96,
      z0: shutWorld.z - 0.14, z1: shutWorld.z + 0.14,
      on: true, keep: true, tall: true, top: 2.15,
    };
    (c.env.ready || (c.env.ready = [])).push(() => { c.rt.colliders.push(shutterCol); });

    let openAmt = 0, wasWeighted = false;
    c.tick((dt, _t, me) => {
      const playerOn = me.inside && Math.abs(me.x - plateX) < 0.72 && Math.abs(me.z - plateZ) < 0.72;
      let propOn = false;
      for (const f of c.world.furniture) {
        if (f.away) continue;
        if (Math.abs(f.x - plateWorld.x) < 0.82 && Math.abs(f.z - plateWorld.z) < 0.82) { propOn = true; break; }
      }
      const weighted = playerOn || propOn;
      if (weighted !== wasWeighted) {
        wasWeighted = weighted;
        c.env.play('thunk', plateWorld.x, plateWorld.z, 6);
        if (propOn) c.env.tutorialState?.onShutterSolved?.();
      }
      lampMat.color.setHex(weighted ? 0x5ff29b : 0xff9e3d);
      padMesh.position.y = weighted ? 0.004 : 0.022;
      const goal = weighted ? 1 : 0;
      openAmt += (goal - openAmt) * (1 - Math.exp(-7 * dt));
      shutter.position.y = openAmt * 2.02;
      shutterCol.on = openAmt < 0.72;
    });
  };

  // Room 6: Exit Lobby leading to the green Fire Exit door
  builders['tut-lobby'] = (c) => {
    c.shell();
    c.prop('plant', -2.1, 1.8);
    c.prop('plant', 2.1, 1.8);
  };
}

/**
 * Attach the diegetic camcorder OSD training banner & Carbon Camera V1 pickup handler.
 */
export function attachTutorial(env, stage, camera, hooks) {
  const { world, hud } = env;
  const inventory = hooks.inventory;
  const banner = document.createElement('div');
  banner.className = 'br-tut-osd';
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');
  banner.style.cssText = [
    'position:absolute', 'left:50%', 'bottom:clamp(84px,14.5vmin,112px)', 'transform:translateX(-50%)',
    'max-width:min(620px,calc(100% - 28px))', 'padding:7px 13px',
    'background:rgba(10,12,10,0.82)', 'border:1px solid rgba(244,241,230,0.55)',
    'color:#f4f1e6', 'font:700 clamp(11px,1.7vmin,14px)/1.35 "Courier New",ui-monospace,monospace',
    'letter-spacing:.06em', 'text-align:center', 'pointer-events:none', 'z-index:12',
    'text-shadow:.05em 0 rgba(255,60,40,.4),-.05em 0 rgba(60,220,255,.38),0 1px 2px #000',
  ].join(';');
  hud.el.querySelector('.br-frame')?.append(banner);

  let seamBroken = false, shutterSolved = false, customNotice = '', noticeUntil = 0;

  const setNotice = (msg, ms = 3200) => {
    customNotice = msg;
    noticeUntil = performance.now() + ms;
  };

  // Pre-shut the Mascot gallery's door into Room 2 so the player gets a clean window observation first,
  // and wake the Mascot as soon as the player enters Room 1!
  let mascotPrimed = false;

  env.tutorialState = {
    onSeamBroken() { seamBroken = true; setNotice('WALL SEAM BREACHED — STEP THROUGH INTO CORRIDOR', 2600); },
    onShutterSolved() { shutterSolved = true; setNotice('COUNTERWEIGHT LOCKED — FIRE SHUTTER OPEN!', 3000); },
    takeCamera(camProp) {
      if (!hooks.canAct() || !camProp.visible || env.grip?.held) return;
      const res = inventory?.give?.({ id: 'tut:carbon-camera', type: 'carbon-camera' });
      if (!res?.ok) { setNotice('POCKETS FULL — PRESS [TAB] OR [Q] TO MAKE SPACE'); return; }
      inventory.select(res.index);
      camProp.visible = false;
      env.sound?.play?.('pickup');
      setNotice('CARBON CAMERA V1 — HOLD [RIGHT-CLICK / X] TO AIM · [E] COPY PROP OR CEILING DOOR', 4500);
    },
    setNotice,
  };

  const ROOM_STEPS = {
    0: () => (seamBroken
      ? 'STEP 1/5 — WALK NORTH INTO THE YELLOW CORRIDOR'
      : 'STEP 1/5 — PICK UP FLASHLIGHT & BATTERY [E] · WALK INTO & HOLD [W] AGAINST THE TAPED NORTH WALL TO LEAN THROUGH'),
    1: () => 'STEP 2/5 — WATCH THE FIGURE THROUGH THE EAST WINDOW: IT FREEZES WHILE YOU LOOK AT IT, AND MOVES WHEN YOU TURN AWAY',
    2: () => 'STEP 2/5 — SHUT FIRE DOORS [E] · GRAB THE DESK OR CHAIR [E] AND SLIDE IT AGAINST THE SIDE DOOR TO BARRICADE',
    3: () => 'STEP 3/5 — PRESS [F] TO TOGGLE FLASHLIGHT · PRESS [TAB] TO INSPECT POCKETS & RECHARGE CAMCORDER',
    4: () => 'STEP 3/5 — CEILING WASTE TONER HUNTS BY SOUND! HOLD [C] TO CROUCH SILENTLY PAST IT, THEN SHUT THE FAR DOORS',
    5: () => {
      const held = inventory?.held?.();
      if (shutterSolved) return 'STEP 4/5 — SHUTTER OPEN! PROCEED NORTH TO THE FIRE EXIT';
      if (held?.type === 'carbon-camera') {
        if (env.carbonCopy?.aiming) {
          return env.carbonCopy.status === 'PASTE'
            ? 'CARBON CAMERA V1 — AIM AT BRASS FLOOR PLATE (OR CLEAR CARPET FOR DOOR) · [R] ROTATE · [E] PRINT'
            : 'CARBON CAMERA V1 — CENTER A PROP OR THE OVERHEAD CEILING DOOR IN SIGHT · PRESS [E] TO COPY';
        }
        return 'STEP 4/5 — HOLD [RIGHT-CLICK] OR [X] TO AIM CARBON CAMERA · COPY A PROP ONTO THE FLOOR PLATE, OR COPY THE CEILING DOOR!';
      }
      return 'STEP 4/5 — PICK UP THE CARBON CAMERA V1 [E] FROM THE REPROGRAPHICS COUNTER';
    },
    6: () => 'STEP 5/5 — PUSH THROUGH THE GREEN FIRE EXIT DOOR AHEAD',
    8: () => 'STEP 5/5 — WALK DOWN THE STAIRS & HOLD [W] AGAINST THE TAPED DAYLIGHT WALL UNTIL IT GIVES WAY',
  };

  const off = stage.onFrame(() => {
    const cur = world.current();
    const id = cur?.id ?? 0;
    if (id >= 1 && !mascotPrimed) {
      mascotPrimed = true;
    }
    const text = performance.now() < noticeUntil && customNotice
      ? customNotice
      : (ROOM_STEPS[id]?.() || 'FOLLOW THE CORRIDOR TO THE FIRE EXIT');
    if (banner.textContent !== text) banner.textContent = text;
  });

  return {
    dispose() {
      off();
      banner.remove();
      delete env.tutorialState;
    },
  };
}
