// BlockRooms — Carbon Camera V1 (Props & Doors).
// Pure Three.js + InstancedMesh / MeshBasicMaterial so it runs identically on WebGPURenderer and WebGLRenderer.
import * as THREE from 'three';
import { Vox, VOXEL, M, C, mix, texOf } from '../vox/vox.js';
const rgb = (n) => [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
import { PROPS } from '../props/index.js';
import { toLocal, toWorld } from './frame.js';
import { boxHits, worldFootprint } from './furniture-policy.js';
import { registerMovable } from './movable-props.js';
import { Batch } from './kit.js';
import { ICON_MODELS } from './inventory-items.js';
import { ITEM_DEFS } from './inventory-state.js';
import { chairVox, crtVox, keyboardVox, keyboardKeysVox, WORKSTATION } from './workstation.model.js';
import { deskVox, LEVEL_DESK } from './desk.model.js';
import { cabinetVox, boxesVox, STORAGE } from './storage.model.js';
import { binVox, trolleyVox, coolerVox, SMALLS } from './smalls.model.js';
import { whole, CABINETS } from './cabinets.model.js';
import { woodDoorVox, WOODDOOR } from './wooddoor.model.js';

export const COPY_REACH = 5.4;
export const TRANSFER_SECONDS = 0.88;
export const CLOTH_TINT = '#527e80';
const SAMPLES = 1024;

function doorStockVox() {
  // 4-panel wooden door in a freestanding timber architrave frame (2.5 cm voxels for fast room baking)
  const fine = woodDoorVox({ w: 0.90, h: 1.95, colour: '#78563c' });
  const v = new Vox();
  fine.each((x, y, z, col) => {
    v.set(Math.floor(x / 2), Math.floor(y / 2), Math.floor(z / 2), col);
  });
  const frame = M('#543a26', 2), brass = M('#c2a559', 0);
  const b = v.bounds();
  // Upright jamb posts + head lintel + threshold sill so a printed doorway stands solidly on carpet
  v.box(b.x0 - 2, 0, b.z0 - 1, b.x0, b.y1 + 2, b.z1 + 2, frame);
  v.box(b.x1, 0, b.z0 - 1, b.x1 + 2, b.y1 + 2, b.z1 + 2, frame);
  v.box(b.x0 - 2, b.y1, b.z0 - 1, b.x1 + 2, b.y1 + 2, b.z1 + 2, frame);
  v.box(b.x0 - 2, 0, b.z0 - 1, b.x1 + 2, 1, b.z1 + 2, brass);
  return v;
}

const FLOOR_MODELS = {
  chair: [() => chairVox({ colour: CLOTH_TINT }), WORKSTATION.scale],
  desk: [deskVox, LEVEL_DESK.scale],
  crt: [crtVox, WORKSTATION.scale],
  keyboard: [() => keyboardVox().stamp(keyboardKeysVox()), WORKSTATION.scale],
  cabinet: [cabinetVox, STORAGE.scale],
  boxes: [() => boxesVox(0), STORAGE.scale],
  bin: [binVox, SMALLS.scale],
  trolley: [trolleyVox, SMALLS.scale],
  cooler: [coolerVox, SMALLS.scale],
  wooddoor: [doorStockVox, WOODDOOR.voxel * 2],
};
for (const kind of CABINETS.kinds) FLOOR_MODELS['file-' + kind] = [() => whole(kind), CABINETS.scale];

const LABELS = {
  cabinet: 'Filing cabinet', crt: 'CRT monitor', desklamp: 'Desk lamp', camera: 'Camcorder',
  'torch-prepared': 'Taped flashlight', coffeemachine: 'Coffee machine', boxes: 'Carton stack',
  wooddoor: 'Maintenance door', 'file-two': 'Two-drawer file', 'file-three': 'Three-drawer file',
  'file-four': 'Four-drawer file', 'file-tall': 'Five-drawer file', 'file-lateral': 'Lateral file',
};

export const stockLabel = (id) => LABELS[id] || ITEM_DEFS[id]?.name || id[0].toUpperCase() + id.slice(1);
export const stockIds = [...new Set([...Object.keys(PROPS), ...Object.keys(ICON_MODELS), ...Object.keys(FLOOR_MODELS)])];

function pocketStock(id) {
  const b = { pos: [], nor: [], uv: [], alb: [], ao: [], idx: [] };
  ICON_MODELS[id](b, 1, { grounded: true });
  const vox = new Vox(), sub = 3;
  const byte = (l) => Math.round(255 * Math.min(1, l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055));
  for (let i = 0; i < b.idx.length; i += 3) {
    const a = b.idx[i] * 3, c = b.idx[i + 1] * 3, d = b.idx[i + 2] * 3;
    const u = [0, 1, 2].map((k) => b.pos[c + k] - b.pos[a + k]);
    const v = [0, 1, 2].map((k) => b.pos[d + k] - b.pos[a + k]);
    const n = Math.max(1, Math.ceil(sub * Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2])) * 1.45));
    const ink = M((byte(b.alb[a]) << 16) | (byte(b.alb[a + 1]) << 8) | byte(b.alb[a + 2]), 0);
    for (let j = 0; j <= n; j++) for (let k = 0; k <= n - j; k++) {
      const t = j / n, s = k / n;
      vox.set(Math.floor((b.pos[a] + u[0] * t + v[0] * s) * sub), Math.floor((b.pos[a + 1] + u[1] * t + v[1] * s) * sub), Math.floor((b.pos[a + 2] + u[2] * t + v[2] * s) * sub), ink);
    }
  }
  return { vox, cell: VOXEL / sub };
}

export function readStock(id) {
  if (!stockIds.includes(id)) throw new Error('Unknown copy stock ' + id);
  let vox, cell = VOXEL;
  if (FLOOR_MODELS[id]) { const [make, scale] = FLOOR_MODELS[id]; vox = make(); cell *= scale; }
  else if (ICON_MODELS[id]) ({ vox, cell } = pocketStock(id));
  else vox = PROPS[id].make({ id: id + ':backrooms', type: id });
  let bounds = vox.bounds();
  if (bounds.y0 !== 0) { vox = new Vox().stamp(vox, 0, -bounds.y0, 0); bounds = vox.bounds(); }
  return { id, vox, cell, bounds };
}

function developEdition(stock, edition = 0) {
  const b = stock.bounds, h = Math.max(1, b.y1 - b.y0), out = new Vox();
  const band0 = b.y0 + Math.floor(h * 0.52), band1 = b.y0 + Math.floor(h * 0.68);
  const shift = edition % 2 === 0 ? 2 : -2;
  stock.vox.each((x, y, z, col) => {
    const dx = y >= band0 && y < band1 ? shift : 0;
    let next = col;
    if (y === band0) next = mix(col, '#c47d92', 0.78);
    else if (y === band1) next = mix(col, '#a7c7b7', 0.82);
    else if (texOf(col) === 3) next = mix(col, '#96868e', 0.45);
    out.set(x + dx, y, z, next);
  });
  return { ...stock, vox: out, bounds: out.bounds() };
}

export function drawPositive(g, stock) {
  const W = 128, H = 128, { vox, bounds: b } = stock;
  const data = g.createImageData(W, H), px = data.data, depth = new Float32Array(W * H).fill(-1e9);
  for (let i = 0; i < W * H; i++) {
    const x = i % W, y = (i / W) | 0;
    const margin = x < 9 || x >= W - 9 || y < 8 || y >= H - 22;
    const tone = margin ? 241 : 38 + (((x * 13 + y * 7) & 7) - 3);
    px[i * 4] = tone; px[i * 4 + 1] = tone - (margin ? 5 : 2); px[i * 4 + 2] = tone - (margin ? 14 : 6); px[i * 4 + 3] = 255;
  }
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, cz = (b.z0 + b.z1) / 2;
  const span = Math.max(1, b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0);
  const scale = 78 / span, cosY = 0.84, sinY = -0.54, cosX = 0.94, sinX = 0.34;
  vox.each((vx, vy, vz, col) => {
    if (vox.has(vx + 1, vy, vz) && vox.has(vx - 1, vy, vz) && vox.has(vx, vy + 1, vz)
      && vox.has(vx, vy - 1, vz) && vox.has(vx, vy, vz + 1) && vox.has(vx, vy, vz - 1)) return;
    const dx = vx - cx, dy = vy - cy, dz = vz - cz;
    const rx = dx * cosY + dz * sinY, rz = -dx * sinY + dz * cosY;
    const ry = dy * cosX - rz * sinX, depthZ = dy * sinX + rz * cosX;
    const sx = Math.round(W / 2 + rx * scale), sy = Math.round((H - 14) / 2 - ry * scale);
    const r = Math.max(1, Math.ceil(scale * 0.62));
    const c = C(col), cr = Math.min(255, ((c >> 16) & 255) * 1.06 + 8), cg = Math.min(255, ((c >> 8) & 255) * 1.04 + 6), cb = Math.min(255, (c & 255) * 0.96 + 4);
    for (let oy = -r; oy <= r; oy++) for (let ox = -r; ox <= r; ox++) {
      const ix = sx + ox, iy = sy + oy;
      if (ix < 10 || ix >= W - 10 || iy < 9 || iy >= H - 23) continue;
      const idx = iy * W + ix;
      if (depthZ >= depth[idx]) {
        depth[idx] = depthZ;
        px[idx * 4] = cr; px[idx * 4 + 1] = cg; px[idx * 4 + 2] = cb; px[idx * 4 + 3] = 255;
      }
    }
  });
  g.putImageData(data, 0, 0);
}

function createViewfinder(scene) {
  const glaze = new THREE.MeshBasicMaterial({
    color: 0x9affdb, transparent: true, opacity: 0.28, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const light = new THREE.MeshBasicMaterial({
    color: 0x9affdb, transparent: true, opacity: 0.34, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const corners = new THREE.BufferGeometry(), points = [];
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const strip = (x0, z0, x1, z1) => {
      for (const [u, v] of [[x0, z0], [x1, z0], [x1, z1], [x0, z0], [x1, z1], [x0, z1]]) points.push(x * u, 0.016, z * v);
    };
    strip(0.54, 0.958, 1, 1); strip(0.958, 0.54, 1, 0.958);
  }
  corners.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const ink = new THREE.MeshBasicMaterial({ color: 0x9affdb, transparent: true, opacity: 0.94, depthWrite: false, side: THREE.DoubleSide });
  const guides = new THREE.Mesh(corners, ink); guides.renderOrder = 6;
  const target = new THREE.Mesh(corners, glaze), ghost = new THREE.Mesh(corners, light);
  target.name = 'carbon-scan-highlight'; ghost.name = 'carbon-placement-hologram';
  target.renderOrder = ghost.renderOrder = 5;
  scene.add(target, ghost); ghost.add(guides); target.visible = ghost.visible = false;

  return {
    show(source, plate, landing, time, lock = -1, exposure = 0) {
      target.visible = !!source;
      ghost.visible = !!(landing && plate);
      const pulse = 0.5 + 0.5 * Math.sin(time * 7.5);
      if (source) {
        target.geometry = source.body.geometry;
        target.matrixAutoUpdate = false;
        target.matrix.copy(scene.matrixWorld).invert().multiply(source.body.matrixWorld);
        target.matrixWorldNeedsUpdate = true;
        glaze.color.setHex(exposure > 0.05 ? 0xfff8dc : 0x9affdb);
        glaze.opacity = Math.min(0.86, 0.22 + 0.14 * pulse + exposure * 0.55);
      }
      if (ghost.visible) {
        ghost.geometry = plate.geo;
        ghost.rotation.y = plate.turn;
        ghost.position.set(landing.x, landing.y, landing.z);
        const b = plate.box, snap = lock < 0 ? 1 : 1 + 0.22 * Math.max(0, 1 - lock * 8) ** 2;
        guides.scale.set(snap * Math.max(0.15, (b.max.x - b.min.x) / 2), 1, snap * Math.max(0.15, (b.max.z - b.min.z) / 2));
        guides.position.set((b.max.x + b.min.x) / 2, 0, (b.max.z + b.min.z) / 2);
        const hex = lock >= 0 ? 0xffb74d : landing.valid ? 0x9affdb : 0xff7961;
        light.color.setHex(hex);
        ink.color.setHex(hex);
        light.opacity = lock >= 0 ? Math.max(0.08, 0.44 * (1 - lock)) : (landing.valid ? 0.28 + 0.12 * pulse : 0.22);
      }
    },
    dispose() {
      target.removeFromParent(); ghost.removeFromParent();
      glaze.dispose(); light.dispose(); corners.dispose(); ink.dispose();
    },
  };
}

function surfaceCells(stock) {
  const { vox, cell } = stock, cells = [];
  vox.each((x, y, z, col) => {
    if (!vox.has(x + 1, y, z) || !vox.has(x - 1, y, z) || !vox.has(x, y + 1, z)
      || !vox.has(x, y - 1, z) || !vox.has(x, y, z + 1) || !vox.has(x, y, z - 1)) {
      cells.push([(x + 0.5) * cell, (y + 0.5) * cell, (z + 0.5) * cell, ...rgb(C(col))]);
    }
  });
  cells.sort((a, b) => a[1] - b[1] || a[0] - b[0] || a[2] - b[2]);
  return cells;
}

function bands(geometry, reverse = false) {
  const mesh = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const pos = mesh.getAttribute('position'), faces = (pos.count / 3) | 0;
  const order = Array.from({ length: faces }, (_, i) => i).sort((a, b) => {
    const ay = pos.getY(a * 3) + pos.getY(a * 3 + 1) + pos.getY(a * 3 + 2);
    const by = pos.getY(b * 3) + pos.getY(b * 3 + 1) + pos.getY(b * 3 + 2);
    return reverse ? by - ay : ay - by;
  });
  for (const key of Object.keys(mesh.attributes)) {
    const src = mesh.getAttribute(key), w = src.itemSize, copy = new src.array.constructor(src.array.length);
    for (let f = 0; f < faces; f++) {
      const from = order[f] * 3 * w, to = f * 3 * w;
      for (let i = 0; i < 3 * w; i++) copy[to + i] = src.array[from + i];
    }
    mesh.setAttribute(key, new THREE.BufferAttribute(copy, w));
  }
  return {
    mesh,
    draw(f) { mesh.setDrawRange(0, 3 * Math.round(faces * Math.min(1, Math.max(0, f)))); },
  };
}

const hash01 = (n) => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

function createTransfer(scene, template, rot, printGeometry, stock, twin, arrivalMaterial) {
  const srcCells = surfaceCells(stock), dstCells = surfaceCells(twin);
  const count = Math.min(SAMPLES, Math.max(1, srcCells.length, dstCells.length));
  const box = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const swarm = new THREE.InstancedMesh(box, mat, count);
  swarm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  swarm.frustumCulled = false;
  swarm.visible = false;

  const b = stock.bounds, span = stock.cell * Math.max(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0);
  const height = Math.max(0.08, (b.y1 - b.y0) * stock.cell);
  const grain = stock.cell * 1.45, radius = THREE.MathUtils.clamp(span * 0.30, 0.14, 0.49);

  const grains = Array.from({ length: count }, (_, i) => {
    const s = srcCells[Math.floor((i * srcCells.length) / count)] || [0, 0, 0, 0.8, 0.8, 0.75];
    const d = dstCells[Math.floor((i * dstCells.length) / count)] || s;
    return {
      sx: s[0], sy: s[1], sz: s[2], sr: s[3], sg: s[4], sb: s[5],
      dx: d[0], dy: d[1], dz: d[2], dr: d[3], dg: d[4], db: d[5],
      k0: hash01(i * 4 + 1), k1: hash01(i * 4 + 2), k2: hash01(i * 4 + 3), k3: hash01(i * 4 + 4),
    };
  });

  const landing = bands(printGeometry, true);
  const arriving = new THREE.Mesh(landing.mesh, arrivalMaterial || template.material);
  let departure = null;
  const departing = new THREE.Mesh(template.geometry, template.material);
  departing.matrixAutoUpdate = false;
  scene.add(arriving, departing, swarm);

  const from = new THREE.Vector3(), to = new THREE.Vector3();
  let sCos = 1, sSin = 0, eCos = 1, eSin = 0, motion = 1;
  const dummy = new THREE.Object3D(), col = new THREE.Color();

  function stop() { arriving.visible = departing.visible = swarm.visible = false; }
  stop();

  return {
    start(source, target, endTurn = rot, consume = false, reducedMotion = false) {
      stop();
      if (consume) {
        departure ??= bands(template.geometry);
        departing.geometry = departure.mesh;
        template.updateWorldMatrix(true, false);
        scene.updateWorldMatrix(true, false);
        departing.matrix.copy(scene.matrixWorld).invert().multiply(template.matrixWorld);
        departing.matrixWorldNeedsUpdate = true;
        departing.visible = true;
      }
      motion = reducedMotion ? 0 : 1;
      sCos = Math.cos(source.turn || 0); sSin = Math.sin(source.turn || 0);
      eCos = Math.cos(endTurn); eSin = Math.sin(endTurn);
      arriving.position.set(target.x, target.y, target.z);
      arriving.rotation.y = endTurn;
      arriving.visible = true;
      swarm.visible = true;
      from.set(source.x, source.y, source.z);
      to.copy(arriving.position);
      this.at(0);
    },
    at(clock) {
      if (departing.visible) departure.draw(1 - clock / 0.40);
      landing.draw(1 - (clock - 0.56) / 0.40);
      const ddx = to.x - from.x, ddz = to.z - from.z, dlen = Math.hypot(ddx, ddz);
      const sideX = dlen > 0.001 ? -ddz / dlen : 1, sideZ = dlen > 0.001 ? ddx / dlen : 0;

      for (let i = 0; i < count; i++) {
        const g = grains[i];
        const h = Math.min(1, Math.max(0, g.sy / height));
        const feed = (1 - h) * 0.68 + g.k2 * 0.32;
        const u = Math.min(1, Math.max(0, (clock - feed * 0.40) / 0.56));
        const travel = u * u * (3 - 2 * u), arch = Math.sin(Math.PI * u);
        const ex = g.sx * sCos + g.sz * sSin, ez = g.sz * sCos - g.sx * sSin;
        const ox = g.dx * eCos + g.dz * eSin, oz = g.dz * eCos - g.dx * eSin;
        const gather = arch * motion;
        let secX = (ex + (ox - ex) * travel) * (1 - 0.73 * gather);
        let secZ = (ez + (oz - ez) * travel) * (1 - 0.73 * gather);
        let secY = g.sy + (g.dy - g.sy) * travel;
        secY = secY + (height * 0.46 - secY) * (0.62 * gather);

        const strand = Math.floor(g.k0 * 3);
        const angle = strand * 2.0944 + (g.k1 - 0.5) * 1.18 + u * 7.3;
        const spread = arch * radius * (0.26 + 0.74 * motion) * (0.56 + 0.75 * g.k3);
        const px = from.x + (to.x - from.x) * travel + secX + sideX * Math.cos(angle) * spread;
        const pz = from.z + (to.z - from.z) * travel + secZ + sideZ * Math.cos(angle) * spread;
        const py = from.y + (to.y - from.y) * travel + secY + arch * radius * (0.36 + 1.12 * motion) + Math.sin(angle) * spread;

        const fade = Math.min(1, u / 0.065) * Math.min(1, (1 - u) / 0.06);
        const size = Math.max(0.0001, grain * (0.45 + 1.45 * g.k3 * g.k3) * fade);
        dummy.position.set(px, py, pz);
        dummy.rotation.set(motion * arch * (g.k0 - 0.5) * 2.4, motion * arch * (1.4 + 3.1 * g.k1), 0);
        dummy.scale.setScalar(size);
        dummy.updateMatrix();
        swarm.setMatrixAt(i, dummy.matrix);

        let cr = g.sr + (g.dr - g.sr) * travel;
        let cg = g.sg + (g.dg - g.sg) * travel;
        let cb = g.sb + (g.db - g.sb) * travel;
        if (g.k2 > 0.87) {
          const tr = g.k3 > 0.55 ? 0.82 : 0.14, tg = g.k3 > 0.55 ? 0.42 : 0.68, tb = g.k3 > 0.55 ? 0.12 : 0.58;
          const k = 0.6 * arch;
          cr += (tr - cr) * k; cg += (tg - cg) * k; cb += (tb - cb) * k;
        }
        col.setRGB(Math.min(1, cr * 1.05 + 0.04 * arch), Math.min(1, cg * 1.05 + 0.035 * arch), Math.min(1, cb * 1.05 + 0.025 * arch));
        swarm.setColorAt(i, col);
      }
      swarm.instanceMatrix.needsUpdate = true;
      if (swarm.instanceColor) swarm.instanceColor.needsUpdate = true;
    },
    stop,
    dispose() {
      stop();
      for (const m of [swarm, arriving, departing]) m.removeFromParent();
      box.dispose(); mat.dispose(); departure?.mesh.dispose(); landing.mesh.dispose();
    },
  };
}

/**
 * Attach Carbon Camera V1 (Props + Doors) runtime to `env` for a floor.
 * @param {object} env
 * @param {THREE.Camera} eye
 * @param {object} stage
 * @param {{inventory:object, canAct:()=>boolean, onNotice?:(msg:string)=>void, onPrint?:(twin:object, source:object)=>void}} hooks
 */
export function attachCarbonCamera(env, eye, stage, hooks) {
  const { world, kit } = env;
  const inventory = hooks.inventory;
  const canAct = hooks.canAct;
  const sources = [], livePickups = new WeakMap(), copies = new Set(), editions = new Map(), stocks = new Map();
  const find = createViewfinder(world.scene);
  const photo = kit.tex.custom('carbon-camera:film', 128, 128, (g) => {
    g.fillStyle = '#efe8d8'; g.fillRect(0, 0, 128, 128);
  }, { clamp: true });
  const ray = new THREE.Raycaster(), centre = new THREE.Vector2(), hits = [];
  ray.far = COPY_REACH;
  const material = kit.surface({ vox: true });
  const quiet = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  const flash = document.createElement('div');
  flash.setAttribute('aria-hidden', 'true');
  flash.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,#fff8dc 0%,#fff2d2 40%,#cfc9aa 100%)';
  env.hud?.el?.querySelector('.br-frame')?.prepend(flash);

  let scanned = null, flight = null, transfer = null, rigPlate = null, owner = null, lift = 0, shot = 0, elapsed = 0, dead = false;
  let selected = null, landing = null, plate = null, aligned = false, reviewUntil = 0, doneUntil = 0, errUntil = 0;

  const heldCamera = () => {
    const h = inventory?.held?.();
    return h?.type === 'carbon-camera' ? h : null;
  };
  const inHand = () => !!heldCamera();
  const notify = (msg) => hooks.onNotice?.(msg);

  function stockOf(id) {
    if (!stocks.has(id)) stocks.set(id, readStock(id));
    return stocks.get(id);
  }

  function bake(stock, key, room) {
    const rt = room || world.rooms[0];
    const model = kit.model('carbon-v1:' + key, () => stock.vox, { ao: false });
    const matrix = new THREE.Matrix4().makeScale(stock.cell, stock.cell, stock.cell), b = new Batch(true);
    b.addVox(model.solid, matrix); b.addVox(model.glass, matrix);
    const geo = kit.geometry(b, rt.lights, rt.amb, rt.lighting);
    geo.computeBoundingBox();
    return geo;
  }

  function registerSource(spec) {
    const stock = stockOf(spec.stockId);
    sources.push({
      ...spec,
      stock,
      label: spec.label || stockLabel(spec.stockId),
      prints: 0,
      editionIndex: 0,
    });
    return sources[sources.length - 1];
  }

  // Automatically index movable world furniture whose type matches known stock
  for (const f of world.furniture) {
    const stockId = stockIds.includes(f.type) ? f.type : null;
    const body = stockId ? f.group?.children?.find((m) => m.isMesh && !m.material?.transparent) : null;
    if (stockId && body) {
      registerSource({
        stockId, body, group: f.group, collider: f.collider, room: f.room,
        get x() { return f.x; }, get y() { return f.y; }, get z() { return f.z; },
        get turn() { return f.group.rotation.y + (f.group.parent?.rotation?.y || 0); },
        get away() { return f.away; },
      });
    }
  }
  for (const extra of env.carbonSources || []) registerSource(extra);

  function variant(source) {
    const n = (source.editionIndex || 0) % 4;
    const key = `${source.stock.id}:e${n}:r${source.room ?? 0}`;
    if (!editions.has(key)) {
      const stock = source.stock.id === 'wooddoor' ? source.stock : developEdition(source.stock, n);
      const geo = bake(stock, key, world.rooms[source.room ?? 0]);
      editions.set(key, { stock, geo, box: geo.boundingBox, turn: source.turn || 0 });
    }
    return editions.get(key);
  }

  function clearLine(p, ignore) {
    const from = ray.ray.origin, n = Math.max(1, Math.ceil(from.distanceTo(p) / 0.1));
    for (let i = 1; i < n; i++) {
      const k = i / n, x = from.x + (p.x - from.x) * k, z = from.z + (p.z - from.z) * k, y = from.y + (p.y - from.y) * k;
      if (!world.roomAt(x, z) || !world.free(x, z, 0.012, { ghost: true, ignoreCollider: ignore, furnitureY: y, tall: true })) return false;
    }
    return true;
  }

  function entityInSight() {
    const targets = [...(env.pursuer?.shoveTargets?.() || []), ...(env.pursuer?.snipTargets?.() || []), ...(env.denizens?.snipTargets?.() || [])];
    const orig = ray.ray.origin, dir = ray.ray.direction;
    for (const c of targets) {
      if (!Number.isFinite(c.x) || !Number.isFinite(c.z)) continue;
      const dx = c.x - orig.x, dy = (c.y ?? orig.y) - orig.y, dz = c.z - orig.z;
      const proj = dx * dir.x + dy * dir.y + dz * dir.z;
      if (proj < 0.3 || proj > COPY_REACH) continue;
      const perp2 = dx * dx + dy * dy + dz * dz - proj * proj;
      if (perp2 < 0.55 * 0.55 && world.los(orig.x, orig.z, c.x, c.z)) return true;
    }
    return false;
  }

  function acquire() {
    let nearest = null, distance = COPY_REACH;
    const consider = (s) => {
      if (s.away || s.prints >= 2 || !s.body?.visible) return;
      s.body.updateWorldMatrix(true, false);
      hits.length = 0;
      ray.intersectObject(s.body, true, hits);
      if (hits.length && hits[0].distance < distance && clearLine(hits[0].point, s.collider)) {
        nearest = s; distance = hits[0].distance;
      }
    };
    for (const s of sources) consider(s);
    inventory?.physical?.forEachNearbyPickup?.(ray.ray.origin.x, ray.ray.origin.z, COPY_REACH, (item, body) => {
      if (!stockIds.includes(item.type)) return;
      let s = livePickups.get(body);
      if (!s) {
        s = {
          body, pickupId: item.id, stockId: item.type, label: stockLabel(item.type), prints: 0, editionIndex: 0,
          get stock() { return stockOf(item.type); },
          get away() { return !body.visible; },
          get x() { return body.matrixWorld.elements[12]; },
          get y() { return body.matrixWorld.elements[13]; },
          get z() { return body.matrixWorld.elements[14]; },
          get turn() { return body.rotation.y + (body.parent?.rotation?.y || 0); },
        };
        livePickups.set(body, s);
      }
      consider(s);
    });
    return nearest;
  }

  function footprint(p, b, room, angle) {
    const local = toLocal(room.def, p.x, p.z), xs = [], zs = [];
    for (const x of [b.min.x, b.max.x]) for (const z of [b.min.z, b.max.z]) {
      const c = Math.cos(angle), s = Math.sin(angle), corner = toLocal(room.def, p.x + x * c + z * s, p.z - x * s + z * c);
      xs.push(corner.x); zs.push(corner.z);
    }
    const bottom = p.y - (room.def.y || 0);
    return { x: local.x, z: local.z, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), bottom, top: bottom + b.max.y };
  }

  function fits(p, v) {
    const room = world.roomAt(p.x, p.z);
    if (!room || room.fold || room.def.kind === 'exit' || !Number.isFinite(p.y)) return false;
    const box = worldFootprint(footprint(p, v.box, room, v.turn), room.def, toWorld);
    if (box.x1 - box.x0 > 4 || box.z1 - box.z0 > 4 || boxHits(box, { ...env.player.me, r: 0.24 })) return false;
    for (const x of [box.x0, p.x, box.x1]) for (const z of [box.z0, p.z, box.z1]) {
      if (!world.roomAt(x, z) || Math.abs(world.floorY(x, z) - p.y) > 0.05 || world.headroom(x, z) < box.top - p.y + 0.01) return false;
    }
    return world.free(p.x, p.z, 0, { bounds: box, bottom: p.y, top: box.top });
  }

  const aimPoint = new THREE.Vector3();
  function floorTarget(v) {
    if (ray.ray.direction.y >= -0.04) return null;
    for (let t = 0.10; t <= COPY_REACH; t += 0.07) {
      ray.ray.at(t, aimPoint);
      if (!world.roomAt(aimPoint.x, aimPoint.z)) return null;
      const y = world.floorY(aimPoint.x, aimPoint.z);
      if (aimPoint.y > y) continue;
      const dist = (y - ray.ray.origin.y) / ray.ray.direction.y;
      ray.ray.at(dist, aimPoint);
      const p = { x: aimPoint.x, y, z: aimPoint.z };
      aimPoint.y += 0.03;
      if (!clearLine(aimPoint)) return null;
      return { ...p, valid: fits(p, v) };
    }
    return null;
  }

  function updateTargets() {
    eye.updateWorldMatrix(true, false);
    ray.setFromCamera(centre, eye);
    selected = scanned ? null : acquire();
    landing = scanned ? floorTarget(plate) : null;
  }

  function makeCopy(p, source, v) {
    if (!fits(p, v)) return null;
    const room = world.roomAt(p.x, p.z), l = toLocal(room.def, p.x, p.z), group = new THREE.Group();
    group.position.set(l.x, p.y - (room.def.y || 0), l.z);
    group.rotation.y = v.turn - (room.def.rot * Math.PI) / 2;
    const mesh = new THREE.Mesh(v.geo, material);
    group.add(mesh);
    room.group.add(group);

    // Printed doorway retains its original destination so the player can walk/open straight through!
    if (source.doorTarget) {
      const box = worldFootprint(footprint(p, v.box, room, v.turn), room.def, toWorld);
      const col = { x0: box.x0, x1: box.x1, z0: box.z0, z1: box.z1, on: true, keep: true, tall: true, top: box.top };
      room.colliders.push(col);
      const dest = source.doorTarget;
      const stepThrough = () => {
        env.sound?.play('door');
        env.interfere?.(0.35);
        env.player.warp(dest.x, dest.z, dest.yaw ?? env.player.me.yaw);
        const destRoom = world.roomAt(dest.x, dest.z);
        if (destRoom) world.enter(destRoom);
      };
      room.uses.push({ x: l.x, z: l.z, r: 1.55, label: 'Open printed doorway', use: stepThrough });
      const twin = { x: p.x, y: p.y, z: p.z, group, collider: col, isDoor: true, source, remove() { col.on = false; group.removeFromParent(); } };
      copies.add(twin);
      return twin;
    }

    const type = source.stock.id === 'desk' || source.stock.id.startsWith('file-') || source.stock.id === 'cabinet'
      ? 'desk' : source.stock.id === 'chair' ? 'chair' : 'prop';
    const f = registerMovable(world, room, group, { foot: footprint(p, v.box, room, v.turn), type, label: 'Copied ' + source.label });
    world.scene.attach(group);
    world.touchFurniture(f);
    world.refreshFurniture();
    f.source = source;
    copies.add(f);
    return f;
  }

  function setConsumed(source, consumed) {
    if (source.pickupId) {
      if (consumed) inventory?.physical?.takePickupAway?.(source.pickupId, 'carbon-spent');
      return;
    }
    if (source.body) source.body.visible = !consumed;
    if (source.group) source.away = consumed ? 'carbon-spent' : null;
    if (source.collider) source.collider.on = !consumed;
  }

  function paidCopy(source, p, v) {
    const cam = heldCamera();
    if (!cam) return null;
    const twin = makeCopy(p, source, v);
    if (!twin) return null;
    if (!inventory.model.spendPrint(cam.id)) { twin.remove?.(); copies.delete(twin); return null; }
    source.prints = (source.prints || 0) + 1;
    source.editionIndex = (source.editionIndex || 0) + 1;
    return twin;
  }

  function stopFlight() {
    transfer?.stop();
    if (flight?.committedTwin) {
      flight.committedTwin.away = null;
      if (flight.committedTwin.group) flight.committedTwin.group.visible = true;
      world.refreshFurniture?.();
    }
    flight = null;
  }

  function startPrint(source, p, v) {
    if (flight || !fits(p, v) || source.away || source.prints >= 2) return false;
    if (rigPlate !== v || transfer?.source !== source) {
      transfer?.dispose();
      transfer = createTransfer(world.scene, source.body, source.turn || 0, v.geo, source.stock, v.stock, material);
      transfer.source = source; rigPlate = v;
    }
    let committedTwin = null;
    if (source.prints === 1) {
      committedTwin = paidCopy(source, p, v);
      if (!committedTwin) return false;
      committedTwin.away = 'carbon-printing';
      if (committedTwin.group) committedTwin.group.visible = false;
    }
    transfer.start(source, p, v.turn, !!committedTwin, quiet.matches);
    if (committedTwin) setConsumed(source, true);
    flight = { source, p, v, committedTwin, t: 0, x: source.x, z: source.z };
    return true;
  }

  function expose() {
    if (!quiet.matches && flash.animate) {
      flash.animate([{ opacity: 0.52 }, { opacity: 0.12, offset: 0.36 }, { opacity: 0 }], { duration: 175, easing: 'ease-out' });
    }
    reviewUntil = elapsed + 0.38;
  }

  function clearView() {
    if (owner !== null) env.hud?.el?.classList.remove('carbon-finder');
    owner = null; aligned = false; selected = landing = null;
  }

  function raise(who) {
    if (!canAct() || !inHand() || flight || env.grip?.held || owner !== null) return false;
    if (!heldCamera().charge) { notify('Carbon Camera out of charges — combine with a battery [Tab]'); return false; }
    owner = who; aligned = false;
    env.hud?.el?.classList.add('carbon-finder');
    return true;
  }

  function lower(who) {
    if (owner === who) clearView();
  }

  function shutter() {
    if (!owner || !aligned || !canAct() || !inHand() || env.grip?.held || flight || elapsed < reviewUntil) return;
    if (!heldCamera()?.charge) { notify('Carbon Camera out of charges — combine with a battery [Tab]'); return; }
    updateTargets();
    if (!scanned && selected) {
      const src = selected;
      plate = { ...variant(src), turn: src.turn || 0 };
      scanned = src; shot++;
      drawPositive(photo.image.getContext('2d'), src.stock);
      photo.needsUpdate = true;
      doneUntil = 0; expose();
      env.sound?.carbonCamera?.('scan');
      notify(`${src.label} captured on film — aim at clear floor · [R] rotate · [E] print`);
    } else if (!scanned && entityInSight()) {
      errUntil = elapsed + 1.4;
      env.sound?.play?.('tick', { vol: 0.8 });
      notify('ERR: MOVING SUBJECT — V1 stock copies props & doors only');
    } else if (scanned && landing?.valid && startPrint(scanned, landing, plate)) {
      env.sound?.carbonCamera?.('print');
    } else {
      notify(scanned ? 'Find clear floor space for the whole print' : 'Center a prop or door in the wire sight, then press [E]');
    }
  }

  function rotate() {
    if (owner && scanned && plate && !flight) {
      plate.turn = (plate.turn || 0) + Math.PI / 2;
      updateTargets();
      env.sound?.play?.('tick', { vol: 0.5 });
      return true;
    }
    return false;
  }

  const onKeyDown = (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '')) return;
    if (e.code === 'KeyX') raise('key');
    else if (e.code === 'KeyR' && rotate()) e.preventDefault();
  };
  const onKeyUp = (e) => { if (e.code === 'KeyX') lower('key'); };
  const onBlur = () => { clearView(); lift = 0; reviewUntil = 0; find.show(null, null, null, 0); };
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', onBlur);

  const off = stage.onFrame((dt) => {
    if (dead) return;
    if (!canAct()) { onBlur(); return; }
    elapsed += dt;
    if (flight) {
      flight.t += dt;
      transfer.at(Math.min(1, flight.t / TRANSFER_SECONDS));
      if (flight.t >= TRANSFER_SECONDS) {
        const { source, p, v, committedTwin } = flight;
        const twin = committedTwin || paidCopy(source, p, v);
        stopFlight();
        if (twin) {
          scanned = plate = null;
          doneUntil = elapsed + 0.55;
          env.sound?.carbonCamera?.('land');
          hooks.onPrint?.(twin, source);
          notify(twin.isDoor ? 'Doorway printed — press [E] on the doorway to step through!' : `Printed ${source.label}!`);
        }
      }
    }
    if (!flight && scanned?.away) { scanned = plate = null; }
    if (!inHand() || env.grip?.held) { clearView(); lift = 0; }
    const active = owner !== null;
    lift = Math.min(1, Math.max(0, lift + (active ? 1 : -1) * dt / 0.20));
    if (flight) {
      find.show(null, flight.v, flight.p, elapsed, Math.min(1, flight.t / TRANSFER_SECONDS));
    } else if (active && aligned && scanned && elapsed < reviewUntil) {
      selected = landing = null;
      find.show(scanned, null, null, elapsed, -1, Math.max(0, (reviewUntil - elapsed) / 0.38) * (quiet.matches ? 0.24 : 1));
    } else if (active && aligned && heldCamera()?.charge) {
      updateTargets();
      find.show(selected, plate, landing, elapsed);
    } else {
      find.show(null, null, null, 0);
    }
  });

  env.carbonCopy = {
    raise, lower, shutter, rotate, photo, registerSource,
    get copies() { return copies; },
    exposure: (id) => (heldCamera()?.id === id && scanned ? shot : 0),
    get aiming() { return owner !== null; },
    get printProgress() { return flight ? Math.min(1, flight.t / TRANSFER_SECONDS) : 0; },
    get status() {
      if (elapsed < errUntil) return 'NOPE';
      if (flight) return 'LOCK';
      if (elapsed < doneUntil) return 'DONE';
      if (!heldCamera()?.charge) return 'BATT';
      return scanned ? 'PASTE' : 'COPY';
    },
    get lift() { return lift * lift * (3 - 2 * lift); },
    sighted() { aligned = owner !== null && lift === 1; },
    dispose() {
      dead = true; clearView(); off(); stopFlight(); transfer?.dispose(); find.dispose();
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
      flash.remove();
      delete env.carbonCopy;
    },
  };
  return env.carbonCopy;
}
