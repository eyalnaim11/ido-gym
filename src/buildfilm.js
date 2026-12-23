// The building film: after a house is bought the old one is taken apart and the new one goes up piece by piece: foundations, grey block walls,
// roof, plaster and windows, furniture, garden, with a tower crane, scaffolding, dust and the sun racing over the site.
// How: every builder mesh knows its pieces (housekit finish(): userData.parts). While the film runs each mesh gets an index sorted by the moment a
// piece is finished, so drawRange = "what stands already"; the few pieces that are moving right now are small extra meshes over the same buffers.
// Nothing of the house is changed: end() puts the original geometry back.
import * as THREE from 'three';
import { sfx } from './sfx.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z), cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k;
const ease = (t) => { t = cl(t); return t * t * (3 - 2 * t); }, out3 = (t) => 1 - (1 - cl(t)) ** 3, back = (t) => { t = cl(t) - 1; return 1 + 1.9 * t * t * t + 0.9 * t * t; };
const rng = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

const STRUCT = /_shell$|_up$|^gym|^upstairs/, GARDEN = /^(yard|patio)/;
const WALL = /^(plasterExt|wall\w+|stone|chimney)$/, FOUND = /^(plinth|fTile|fLiving|fBed|fWood|fRubber|fAero|pave|deck)$/, SLAB = /^(fUpWood|fUpTile|oakStep)$/, ROOF = /^(ceiling|roofFlat|roofTile|roofRidge|skyGlow)$/;
const FLOOR = /^f(Tile|Living|Bed|Wood|Rubber|Aero|UpWood|UpTile)$/;
const NAMES = { demo: 'מפרקים את הבית הישן', found: 'יסודות', walls: 'קירות', roof: 'גג', finish: 'טיח וחלונות', inside: 'רהיטים', garden: 'גינה' };

// per stage: which modules are really built (the rest simply stands), the phases [name, seconds] and the inside shots [module, seconds, camA, tgtA, camB, tgtB]
const ALL = /^(?!lot)/;
const PLAN = {
  2: { build: /^(gym|yard)/, ph: [['found', 2.2], ['walls', 3.4], ['roof', 1.7], ['finish', 2.4], ['inside', 3.2], ['garden', 2.2]],
    rooms: [[/^gym/, 3.2, [-8.2, 2.3, 4.2], [-15, 0.9, -4], [-9.4, 2.2, 3.4], [-15.5, 0.9, -4.5]]], a: [-0.55, 0.1], gym: true },
  3: { build: /^(upstairs|yard)/, ph: [['walls', 4.2], ['roof', 1.8], ['finish', 2.6], ['inside', 3.0], ['garden', 2.4]],
    rooms: [[/^upstairs/, 3.0, [2.9, 5.1, 3.3], [0.4, 4.2, -3], [2.7, 5.05, 1.6], [0.2, 4.3, -3.2]]], a: [0.95, 0.2] },
  4: { demo: true, build: ALL, ph: [['demo', 3.2], ['found', 2.2], ['walls', 4.6], ['roof', 1.8], ['finish', 3.0], ['inside', 5.2], ['garden', 2.4]],
    rooms: [[/^(living|kitchen)/, 2.8, [-6.6, 2.15, 3.0], [1, 1.1, -0.6], [-5.4, 2.1, 3.1], [1.4, 1.1, -0.8]], [/^up/, 2.4, [2.9, 5.15, 2.6], [0.4, 4.2, -3], [2.7, 5.1, 0.9], [0.2, 4.3, -3.2]]], a: [0.95, -0.15] },
  5: { build: /^(villa5_up|up5|top5|yard5)/, yMin: 5.9, ph: [['walls', 4.2], ['roof', 1.8], ['finish', 2.4], ['inside', 4.8], ['garden', 2.0]],
    rooms: [[/^top/, 2.4, [0.1, 7.95, -0.9], [2.6, 7.0, -3.4], [0.5, 7.9, -0.8], [2.9, 7.0, -3.3], 'x<3.4'], [/^top/, 2.4, [6.7, 7.95, -0.9], [3.8, 7.1, -3.4], [6.2, 7.9, -0.8], [3.7, 7.1, -3.5], 'x>3.4']], a: [0.95, 0.1] },
  6: { demo: true, build: ALL, ph: [['demo', 3.2], ['found', 2.2], ['walls', 5.0], ['roof', 1.8], ['finish', 3.0], ['inside', 5.6], ['garden', 2.8]],
    rooms: [[/^(living|kitchen)/, 3.2, [-6.6, 2.2, 3.0], [1, 1.5, -0.6], [-5.3, 2.2, 3.1], [1.4, 1.7, -0.8]], [/^up/, 2.4, [2.9, 5.15, 2.6], [0.4, 4.2, -3], [2.7, 5.1, 0.9], [0.2, 4.3, -3.2]]], a: [0.95, -0.15] },
};

let blockTex = null;
function blocks() {          // grey building blocks in running bond, 40 x 20 cm, with mortar; one tile = 1.6 x 0.8 m
  if (blockTex) return blockTex;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'), r = rng(9); g.fillStyle = '#8b8882'; g.fillRect(0, 0, 1024, 512);
  for (let y = 0; y < 4; y++) for (let x = -1; x < 5; x++) { const X = x * 256 + (y % 2 ? 128 : 0), k = 150 + ((((x + 5 - (x === 4 ? 4 : 0)) * 7 + y * 13) % 9) - 4) * 4; g.fillStyle = `rgb(${k},${k - 3},${k - 9})`; g.fillRect(X + 5, y * 128 + 5, 246, 118); g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(X + 5, y * 128 + 5, 246, 5); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(X + 5, y * 128 + 117, 246, 6); }
  for (let i = 0; i < 26000; i++) { const v = r() < 0.55 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${0.03 + r() * 0.07})`; g.fillRect(r() * 1024, r() * 512, 1 + r() * 3, 1 + r() * 3); }
  blockTex = new THREE.CanvasTexture(c); blockTex.colorSpace = THREE.SRGBColorSpace; blockTex.wrapS = blockTex.wrapT = THREE.RepeatWrapping; blockTex.anisotropy = 8; return blockTex;
}
let concTex = null;
function concrete() {          // poured floor slab: cloudy grey with fine grain; one tile = 4 x 4 m
  if (concTex) return concTex;
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), r = rng(21); g.fillStyle = '#a7a39b'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i++) { const x = r() * 512, y = r() * 512, R = 40 + r() * 110, v = r() < 0.5 ? 70 : 215; for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) { const q = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, R); q.addColorStop(0, `rgba(${v},${v},${v - 6},.10)`); q.addColorStop(1, `rgba(${v},${v},${v - 6},0)`); g.fillStyle = q; g.fillRect(x + dx - R, y + dy - R, 2 * R, 2 * R); } }
  for (let i = 0; i < 9000; i++) { const v = r() < 0.5 ? 20 : 250; g.fillStyle = `rgba(${v},${v},${v},${0.03 + r() * 0.06})`; g.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1 + r() * 2); }
  concTex = new THREE.CanvasTexture(c); concTex.colorSpace = THREE.SRGBColorSpace; concTex.wrapS = concTex.wrapT = THREE.RepeatWrapping; concTex.anisotropy = 8; return concTex;
}
function share(geo, index) {          // a second geometry over the same vertex buffers
  const g = new THREE.BufferGeometry(); for (const n in geo.attributes) g.setAttribute(n, geo.attributes[n]);
  g.setIndex(index); if (!geo.boundingSphere) geo.computeBoundingSphere(); g.boundingSphere = geo.boundingSphere.clone(); return g;
}
function unshare(g) { for (const n of Object.keys(g.attributes)) g.deleteAttribute(n); g.dispose(); }          // free only what is ours: the vertex buffers belong to the house

const partsOf = new WeakMap();
function pieces(mesh) {
  const geo = mesh.geometry; if (partsOf.has(geo)) return partsOf.get(geo);
  const p = geo.attributes.position, out = []; let at = 0;
  for (const n of mesh.userData.parts) {
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; const st = n > 3000 ? 7 : 1;
    for (let i = at; i < at + n; i += st) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    out.push({ s: at, n, x: (x0 + x1) / 2, y: y0, z: (z0 + z1) / 2, w: x1 - x0, h: y1 - y0, d: z1 - z0 }); at += n;
  }
  partsOf.set(geo, out); return out;
}

// One mesh of the film. t(piece) = when it starts; dur = how long it moves; kind = how it moves. until(piece) = when the piece is replaced (grey block -> plaster), same order as t.
class Track {
  constructor(mesh, list, { dur = 0.45, kind = 'drop', gone = false, mat = null, big = 0.5 }) {
    this.src = mesh; this.dur = dur; this.kind = kind; this.gone = gone; this.big = big; this.list = list.sort((a, b) => gone ? b.t - a.t : a.t - b.t);
    const idx = new Uint32Array(list.reduce((s, p) => s + p.n, 0)); let k = 0; for (const p of this.list) { p.o = k; for (let i = 0; i < p.n; i++) idx[k++] = p.s + i; }
    this.total = k; this.index = new THREE.BufferAttribute(idx, 1); this.orig = mesh.geometry; this.geo = share(this.orig, this.index);
    if (mat) { this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.castShadow = mesh.castShadow; this.mesh.receiveShadow = true; mesh.parent.add(this.mesh); this.own = true; }
    else { this.mesh = mesh; mesh.geometry = this.geo; this.vis = mesh.visible; }
    this.fly = new Map(); this.free = [];
  }
  set(now) {
    const L = this.list; let hi = 0, lo = 0;
    if (this.gone) { while (hi < L.length && L[hi].t > now) hi++; } else { while (hi < L.length && L[hi].t + this.dur <= now) hi++; if (this.own) while (lo < hi && L[lo].u <= now) lo++; }
    const a = lo < L.length ? L[lo].o : this.total, b = hi < L.length ? L[hi].o : this.total;
    this.geo.setDrawRange(a, Math.max(0, b - a)); this.mesh.visible = b > a && (this.own || this.vis);
    if (!(this.own || this.vis)) return;
    for (const [p, m] of this.fly) if (now < p.t || now >= p.t + this.dur) { m.visible = false; this.fly.delete(p); this.free.push(m); }
    for (let i = hi; i < L.length && this.fly.size < 26; i++) {
      const p = L[i]; if (this.gone ? p.t + this.dur <= now : p.t > now) break;
      if (Math.max(p.w, p.h, p.d) < this.big) continue;
      let m = this.fly.get(p);
      if (!m) { m = this.free.pop(); if (!m) { m = new THREE.Mesh(share(this.orig, this.index), this.mesh.material); m.castShadow = this.mesh.castShadow; m.receiveShadow = true; m.frustumCulled = false; this.src.parent.add(m); (this.all ||= []).push(m); } m.geometry.setDrawRange(p.o, p.n); m.visible = true; this.fly.set(p, m); }
      const u = cl((now - p.t) / this.dur); m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1); m.position.set(0, 0, 0);
      if (this.kind === 'grow') { const s = Math.max(0.01, out3(u)); m.scale.y = s; m.position.y = p.y * (1 - s); }
      else if (this.kind === 'drop') m.position.y = (1 - out3(u)) * 2.4;
      else if (this.kind === 'pop') { const s = Math.max(0.02, back(u)); m.scale.setScalar(s); m.position.set(p.x * (1 - s), p.y * (1 - s), p.z * (1 - s)); }
      else if (this.kind === 'lift') { m.position.y = 5 * u * u; const s = Math.max(0.02, 1 - u ** 4); m.scale.setScalar(s); m.position.x = p.x * (1 - s); m.position.y += p.y * (1 - s); m.position.z = p.z * (1 - s); }
      else if (this.kind === 'fall') { const s = Math.max(0.01, 1 - u * u); m.scale.y = s; m.position.y = p.y * (1 - s) - p.y * u * u * 0.9; }
    }
  }
  end() {
    for (const m of this.all || []) { m.removeFromParent(); unshare(m.geometry); }
    if (this.own) this.mesh.removeFromParent(); else { this.mesh.geometry = this.orig; this.mesh.visible = this.vis; }
    unshare(this.geo);
  }
}
// scanned models and planting: one object (or a growing number of copies)
class Pop {
  constructor(o, t, gone = false, span = 0.8) { this.o = o; this.t = t; this.gone = gone; this.span = span; this.vis = o.visible; this.s = o.scale.clone(); this.n = o.isInstancedMesh ? o.count : 0; this.whole = !this.n && !(o.isGroup || o.position.lengthSq() > 0.01); }
  set(now) {
    const u = this.gone ? 1 - cl((now - this.t) / 0.4) : (now - this.t) / (this.n ? this.span : 0.45);
    this.o.visible = this.vis && u > 0; if (u <= 0) return;
    if (this.n) this.o.count = Math.max(1, Math.round(this.n * cl(u))); else if (!this.whole) this.o.scale.copy(this.s).multiplyScalar(Math.max(0.02, this.gone ? u : back(u)));
  }
  end() { this.o.visible = this.vis; this.o.scale.copy(this.s); if (this.n) this.o.count = this.n; }
}

// ------------------------------------------------------------------ the site: crane, scaffold, pallets, mixer, dust
function tube(list, a, b, r, seg = 6) { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); list.push(g); }
function lattice(list, a, b, w, bay) {          // a square truss from a to b
  const d = b.clone().sub(a), L = d.length(), n = Math.max(1, Math.round(L / bay)); d.normalize(); const u = Math.abs(d.y) > 0.9 ? V3(1, 0, 0) : V3(0, 1, 0), v = d.clone().cross(u).normalize(), P = (i, k) => a.clone().addScaledVector(d, L * i / n).addScaledVector(u, (k === 0 || k === 3 ? -1 : 1) * w / 2).addScaledVector(v, (k < 2 ? -1 : 1) * w / 2);
  for (let k = 0; k < 4; k++) tube(list, P(0, k), P(n, k), 0.05);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { tube(list, P(i, (k + i) % 4), P(i + 1, (k + i + 1) % 4), 0.024, 4); tube(list, P(i, k), P(i, (k + 1) % 4), 0.024, 4); }
}
function merge(list) {
  let n = 0; list = list.map((g) => g.index ? g.toNonIndexed() : g); for (const g of list) n += g.attributes.position.count;
  const out = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['normal', 3], ['uv', 2]]) { const a = new Float32Array(n * s); let o = 0; for (const g of list) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(a, s)); }
  list.forEach((g) => g.dispose()); return out;
}
const boxG = (x, y, z, w, h, d, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y + h / 2, z); return g; };

function makeSite(scene, box, pal, walls) {
  const root = new THREE.Group(), own = []; root.name = 'site'; scene.add(root);
  const M = (o) => { const m = new THREE.MeshStandardMaterial(o); own.push(m); return m; }, add = (list, mat, cast = true, parent = root) => { const g = merge(list), m = new THREE.Mesh(g, mat); own.push(g); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
  const yellow = M({ color: 0xe9a814, roughness: 0.45, metalness: 0.25 }), dark = M({ color: 0x24272b, roughness: 0.6, metalness: 0.4 }), steel = M({ color: 0x9aa0a6, roughness: 0.38, metalness: 0.85 }), wood = M({ color: 0xb98a52, roughness: 0.85 }), conc = M({ color: 0xa9a59d, roughness: 0.95 }), sand = M({ color: 0xc9a66b, roughness: 1 }), red = M({ color: 0xc43a22, roughness: 0.6 });
  // tower crane behind the house
  const H = box.max.y + 7.5, cx = (box.min.x + box.max.x) / 2 + 1.5, cz = box.min.z - 3.4, J = Math.max(15, box.max.z - cz + 6), crane = new THREE.Group(), top = new THREE.Group(); root.add(crane); crane.position.set(cx, 0, cz); top.position.y = H; crane.add(top);
  { const l = []; lattice(l, V3(0, 0.5, 0), V3(0, H, 0), 1.0, 1.15); add(l, yellow, true, crane); add([boxG(0, 0, 0, 3, 0.55, 3)], conc, true, crane); }
  { const l = []; lattice(l, V3(0, 0.45, 0.6), V3(0, 0.45, J), 0.72, 1.0); lattice(l, V3(0, 0.45, -0.6), V3(0, 0.45, -5.6), 0.72, 1.0); lattice(l, V3(0, 0.4, 0), V3(0, 3.4, 0), 0.6, 0.8); tube(l, V3(0, 3.4, 0), V3(0, 0.8, J * 0.72), 0.03); tube(l, V3(0, 3.4, 0), V3(0, 0.8, -5.2), 0.03); add(l, yellow, true, top);
    add([boxG(0, -0.9, -5.0, 1.0, 1.5, 1.1)], conc, true, top); add([boxG(0.95, -0.35, 0.5, 0.9, 1.45, 1.15), boxG(0, -0.25, 0, 1.25, 0.3, 1.25)], dark, true, top); }
  const trolley = new THREE.Group(); top.add(trolley); add([boxG(0, 0, 0, 0.8, 0.14, 0.9)], dark, true, trolley);
  const cable = add([boxG(-0.12, -1, 0, 0.025, 1, 0.025), boxG(0.12, -1, 0, 0.025, 1, 0.025)], dark, false, trolley), hook = new THREE.Group(); trolley.add(hook); add([boxG(0, 0, 0, 0.34, 0.34, 0.24)], yellow, true, hook);
  const slings = []; for (const x of [-1.1, 1.1]) tube(slings, V3(0, 0, 0), V3(x, -0.95, 0), 0.014, 4); add(slings, dark, false, hook);
  const loads = [add([0, 1, 2, 3].map((i) => boxG(-0.33 + i * 0.22, -1.2, 0, 0.16, 0.24, 3)).concat([boxG(0, -1.0, 0, 2.4, 0.05, 0.12)]), steel, true, hook), add([boxG(0, -1.95, 0, 2.6, 0.95, 0.24)], pal, true, hook), add([boxG(0, -1.2, 0, 3.2, 0.2, 1.8)], conc, true, hook)];
  // scaffold round the part that is built: posts, rails and planks as instances, going up level by level
  const sc = [], pl = []; { const base = box.min.y > 5 ? 6.2 : 0; if (base) { walls = walls.filter((w) => w[3] > box.max.y - 1.7); const m = (k, f) => walls.reduce((v, w) => f(v, w[k]), f === Math.max ? -1e9 : 1e9); box = new THREE.Box3(V3(m(0, Math.min), box.min.y, m(4, Math.min)), V3(m(1, Math.max), box.max.y, m(2, Math.max))); }
    const run = (ax, a, b, c, o, Hs) => { const n = Math.max(1, Math.round((b - a) / 2.1)), P = (i, off, y) => ax === 'x' ? V3(lerp(a, b, i / n), y, c + off) : V3(c + off, y, lerp(a, b, i / n)), lv = Math.max(1, Math.round((Hs - base - 0.4) / 2));
      for (let l = 0; l < lv; l++) { const y0 = base + l * 2, y1 = y0 + 2; for (let i = 0; i <= n; i++) { for (const off of [0, o]) sc.push([P(i, off, y0), P(i, off, y1), l]); sc.push([P(i, 0, y1), P(i, o, y1), l]); if (i < n) { sc.push([P(i, o, y1), P(i + 1, o, y1), l]); if (l) sc.push([P(i, o, y0 + 1), P(i + 1, o, y0 + 1), l]); if ((i + l) % 3 === 0) sc.push([P(i, o, y0), P(i + 1, o, y1), l]); pl.push([P(i, o / 2, y1), ax === 'x' ? [(b - a) / n - 0.03, 0.05, Math.abs(o) - 0.12] : [Math.abs(o) - 0.12, 0.05, (b - a) / n - 0.03], l]); } } } };
    // the front line and the height of the walls, metre by metre; neighbours that are the same become one run
    const X0 = Math.floor(box.min.x), n = Math.ceil(box.max.x) - X0, F = Array.from({ length: n }, () => [-1e9, 0]); for (const w of walls) for (let i = Math.max(0, Math.floor(w[0] - X0 + 0.3)); i < Math.min(n, w[1] - X0 - 0.3); i++) { F[i][0] = Math.max(F[i][0], w[2]); F[i][1] = Math.max(F[i][1], w[3]); }
    for (let i = 0; i < n;) { let k = i + 1; while (k < n && Math.abs(F[k][0] - F[i][0]) < 0.8 && Math.abs(F[k][1] - F[i][1]) < 1) k++; if (k - i >= 2 && F[i][0] > -100) run('x', X0 + i, X0 + k, F[i][0] + 0.45, 0.85, F[i][1]); i = k; }
    const er = walls.filter((w) => w[1] > box.max.x - 0.8), el = walls.filter((w) => w[0] < box.min.x + 0.8), mm = (l, k, f) => l.reduce((v, w) => f(v, w[k]), f === Math.max ? -1e9 : 1e9); for (const [l, x, o] of [[er, box.max.x + 0.45, 0.85], [el, box.min.x - 0.45, -0.85]]) if (l.length) run('z', mm(l, 4, Math.min) + 0.2, mm(l, 2, Math.max), x, o, mm(l, 3, Math.max)); }
  sc.sort((p, q) => p[2] - q[2]); pl.sort((p, q) => p[2] - q[2]);
  const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); own.push(geo, m); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; root.add(m); return m; }, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = V3(0, 1, 0);
  const pipes = inst(new THREE.CylinderGeometry(0.03, 0.03, 1, 6), steel, sc.length), planks = inst(new THREE.BoxGeometry(1, 1, 1), wood, pl.length);
  sc.forEach(([a, b], i) => { const d = b.clone().sub(a), L = d.length(); pipes.setMatrixAt(i, m4.compose(a.clone().add(b).multiplyScalar(0.5), q.setFromUnitVectors(up, d.normalize()), V3(1, L, 1))); });
  pl.forEach(([p, s], i) => planks.setMatrixAt(i, m4.compose(p, q.identity(), V3(...s))));
  // materials on the lawn in front
  const ground = new THREE.Group(); root.add(ground); const gx = cl((box.min.x + box.max.x) / 2 - 1.5, -12, -3.5), gz = 9.6;
  { const bl = [], wd = []; for (const [x, z, ry] of [[gx, gz, 0.1], [gx + 1.7, gz + 0.5, -0.12]]) { for (const k of [-0.4, 0, 0.4]) wd.push(boxG(x + k, 0, z, 0.1, 0.12, 0.95, ry)); wd.push(boxG(x, 0.12, z, 1.1, 0.03, 0.95, ry)); bl.push(boxG(x, 0.15, z, 1.0, 0.8, 0.85, ry)); }
    for (let i = 0; i < 7; i++) wd.push(boxG(gx - 2.4, 0.05 + Math.floor(i / 4) * 0.07, gz + 0.1 + (i % 4) * 0.24, 3.2, 0.06, 0.2, 0.05)); add(bl, pal, true, ground); add(wd, wood, true, ground);
    const s = new THREE.SphereGeometry(1.35, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2), p = s.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z) / 1.35, a = Math.atan2(z, x), k = 1 + 0.07 * Math.sin(a * 3 + 1) + 0.04 * Math.sin(a * 7); p.setXYZ(i, x * k, 0.92 * Math.max(0, 1 - d) ** 0.85 * (1 + 0.05 * Math.sin(a * 5)), z * k); } s.computeVertexNormals(); s.translate(gx + 4.0, 0, gz + 0.5); add([s], sand, true, ground);
    const legs = []; for (const x of [-0.42, 0.42]) { tube(legs, V3(x, 0, -0.35), V3(x, 0.8, 0), 0.03); tube(legs, V3(x, 0, 0.4), V3(x, 0.8, 0), 0.03); } const mx = new THREE.Group(); mx.position.set(gx + 5.9, 0, gz + 0.1); ground.add(mx); add(legs, dark, true, mx); add([boxG(0.62, 0.45, 0, 0.3, 0.42, 0.45)], yellow, true, mx);
    var drum = new THREE.Group(); drum.position.y = 0.92; drum.rotation.x = 0.55; mx.add(drum); { const a = new THREE.CylinderGeometry(0.24, 0.42, 0.42, 20, 1, true); a.translate(0, 0.36, 0); const c = new THREE.CylinderGeometry(0.42, 0.3, 0.42, 20); c.translate(0, -0.05, 0); const m = add([a, c, boxG(0.42, 0, 0, 0.05, 0.3, 0.05), boxG(-0.42, 0, 0, 0.05, 0.3, 0.05)], yellow, true, drum); m.material = m.material.clone(); m.material.side = THREE.DoubleSide; own.push(m.material); }
    const bars = [], wh = []; for (let i = 0; i < 5; i++) { const x = gx - 3.4 + i * 2.5; for (const k of [-0.75, 0.75]) wh.push(boxG(x + k, 0, gz + 2.6, 0.07, 0.95, 0.35)); for (let j = 0; j < 8; j++) (j % 2 ? wh : bars).push(boxG(x - 0.875 + j * 0.25, 0.66, gz + 2.6, 0.25, 0.22, 0.04)); } add(bars, red, true, ground); add(wh, M({ color: 0xe8e6e0, roughness: 0.7 }), true, ground); }
  // dust
  const N = 260, pos = new Float32Array(N * 3), al = new Float32Array(N), sz = new Float32Array(N), P = Array.from({ length: N }, () => ({ a: 9 })), pg = new THREE.PlaneGeometry(1, 1); own.push(pg);
  const IA = (n, a, k) => { const at = new THREE.InstancedBufferAttribute(a, k); at.setUsage(THREE.DynamicDrawUsage); pg.setAttribute(n, at); }; IA('ip', pos, 3); IA('al', al, 1); IA('sz', sz, 1);
  const pm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { col: { value: new THREE.Color(0.70, 0.62, 0.52) } }, vertexShader: 'attribute vec3 ip; attribute float al; attribute float sz; varying float vA; varying float vR; varying vec2 vP; varying float vY; void main(){ vA = al; vP = uv; vR = fract(float(gl_InstanceID) * .618) * 40.; vec4 p = viewMatrix * vec4(ip, 1.0); float a = vR; p.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * sz * (al > .001 ? 1. : 0.); vY = ip.y + dot(vec3(viewMatrix[1]), p.xyz - (viewMatrix * vec4(ip, 1.)).xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying float vY; varying float vA; varying float vR; varying vec2 vP; uniform vec3 col; float h(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 43.7); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); } void main(){ vec2 c = vP - .5; float r = length(c) * 2.; if (r > 1.) discard; vec2 s = vP + floor(vR); float q = n(s * 3.) * .55 + n(s * 7.) * .3 + n(s * 15.) * .15; float a = vA * smoothstep(1., .1, r) * smoothstep(.05, .8, q + .35 * (1. - r)) * smoothstep(.05, 1.1, vY); gl_FragColor = vec4(col * (.82 + .3 * q), a); }' }); own.push(pm);
  // the instance matrices stay zero: passes that replace the material (depth, normals) draw nothing
  const pts = new THREE.InstancedMesh(pg, pm, N); pts.instanceMatrix.array.fill(0); own.push(pts); pts.frustumCulled = false; pts.renderOrder = 5; root.add(pts); let pi = 0; const R = rng(77);
  return {
    root, ground, drum, crane,
    puff(x, y, z, n = 1, s = 1, spread = 0.6) { for (let i = 0; i < n; i++) { const p = P[pi = (pi + 1) % N]; p.a = 0; p.life = 1.1 + R() * 1.3; p.s = s * (0.9 + R() * 0.9); p.x = x + (R() - 0.5) * spread; p.y = y + R() * 0.3 + p.s * 0.35; p.z = z + (R() - 0.5) * spread; p.vx = (R() - 0.5) * 1.5; p.vy = 0.25 + R() * 0.8; p.vz = (R() - 0.5) * 1.5; } },
    update(dt, t, s) {          // s = { crane 0..1 up, scaf 0..1, ground 0..1, load }
      P.forEach((p, i) => { if (p.a < p.life) { p.a += dt; const u = p.a / p.life, f = Math.exp(-dt * 1.4); p.vx *= f; p.vz *= f; p.vy *= f; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; al[i] = 0.5 * Math.min(1, u * 7) * (1 - u) ** 1.3; sz[i] = p.s * (0.8 + 1.9 * Math.sqrt(u)); pos.set([p.x, p.y, p.z], i * 3); } else al[i] = 0; });
      pg.attributes.ip.needsUpdate = pg.attributes.al.needsUpdate = pg.attributes.sz.needsUpdate = true;
      crane.visible = s.crane > 0; top.rotation.y = Math.sin(t * 0.62) * 0.85 + Math.sin(t * 0.23) * 0.2; trolley.position.z = J * (0.55 + 0.27 * Math.sin(t * 0.9 + 1)); trolley.position.y = 0.0;
      const len = 3.2 + 2.6 * (0.5 + 0.5 * Math.sin(t * 1.25)); cable.scale.y = len; cable.position.y = 0; hook.position.y = -len - 0.3; hook.rotation.y = t * 0.35; loads.forEach((l, i) => { l.visible = i === s.load; });
      pipes.count = Math.round(sc.length * cl(s.scaf)); planks.count = Math.round(pl.length * cl(s.scaf * 1.08 - 0.08)); pipes.visible = pipes.count > 0; planks.visible = planks.count > 0;
      ground.visible = s.ground > 0; ground.scale.setScalar(1); ground.position.y = -1.4 * (1 - out3(s.ground)); drum.children[0].rotation.y = t * 3;
    },
    dispose() { root.removeFromParent(); own.forEach((o) => o.dispose()); },
  };
}

function makeLabel(names) {
  const el = document.createElement('div'); el.className = 'buildfilm'; el.dir = 'rtl';
  el.innerHTML = `<style>.buildfilm{position:fixed;inset:auto 0 5.2vh 0;z-index:30;display:flex;flex-direction:column;align-items:center;gap:1.3vh;color:#fff;font:inherit;font-family:Rubik,Heebo,"Arial Hebrew",Arial,sans-serif;pointer-events:none;text-shadow:0 2px 14px #000a}.buildfilm b{font-size:clamp(30px,5.6vh,64px);font-weight:800;line-height:1}.buildfilm ol{list-style:none;display:flex;gap:.7vh;margin:0;padding:0}.buildfilm li{width:7.4vh;height:.75vh;border-radius:9px;background:#fff5;overflow:hidden}.buildfilm li i{display:block;height:100%;width:0;background:#ffb020;border-radius:9px}.buildfilm small{font-size:clamp(14px,1.9vh,20px);opacity:.86}</style><b></b><ol>${names.map(() => '<li><i></i></li>').join('')}</ol><small>רווח = דילוג</small>`;
  document.body.appendChild(el); const b = el.querySelector('b'), li = [...el.querySelectorAll('li i')]; let last = -1;
  return { set(i, k) { if (i !== last) { last = i; b.textContent = names[i] || ''; b.animate?.([{ opacity: 0, transform: 'translateY(14px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' }); } li.forEach((e, j) => { e.style.width = (j < i ? 100 : j === i ? k * 100 : 0) + '%'; }); }, off() { el.remove(); } };
}

// old = [[id, group]] of the modules that were taken out of the house (their data is still in memory); they are borrowed for the first seconds.
export function createBuildFilm({ game, stage, ids, old = [], onEnd }) {
  const { house, scene } = game, plan = PLAN[stage]; if (!plan) return null;
  const T = {}; let at = 0; for (const [n, s] of plan.ph) { T[n] = [at, at + s]; at += s; } const BUILT = at, LEN = at + 2.6;
  const tracks = [], pops = [], later = [], extra = [], rnd = rng(31), win = (n, k) => T[n] ? lerp(T[n][0], T[n][1], cl(k)) : 0;
  const mods = ids.filter((id) => plan.build.test(id)).map((id) => [id, house.moduleGroup(id)]).filter((x) => x[1]), yMin = plan.yMin ?? -9;
  // the box of what is really built
  const box = new THREE.Box3(), walls = []; for (const [id, g] of mods) if (STRUCT.test(id)) g.traverse((o) => { if (o.userData.parts && WALL.test(o.name.split(':').pop())) for (const p of pieces(o)) if (p.y >= yMin) { walls.push([p.x - p.w / 2, p.x + p.w / 2, p.z + p.d / 2, p.y + p.h, p.z - p.d / 2]); box.expandByPoint(V3(p.x - p.w / 2, p.y, p.z - p.d / 2)); box.expandByPoint(V3(p.x + p.w / 2, p.y + p.h, p.z + p.d / 2)); } });
  if (box.isEmpty()) return null; const c = box.getCenter(V3(0, 0, 0)), size = box.getSize(V3(0, 0, 0));
  const lev = (y) => y > 5.9 ? 2 : y > 3.0 ? 1 : 0, L0 = lev(box.min.y + 0.3), nL = lev(box.max.y - 1.2) - L0 + 1, ang = (p) => (Math.atan2(p.z - c.z, p.x - c.x) + Math.PI) / (2 * Math.PI);
  const raws = new Map(), rawOf = (m, slab) => { const tl = m.material.userData.tile || [1, 1], k = tl.join() + !!slab; if (!raws.has(k)) { const t = (slab ? concrete() : blocks()).clone(); if (slab) t.repeat.set(tl[0] / 4, tl[1] / 4); else t.repeat.set(tl[0] / 1.6, tl[1] / 0.8); t.needsUpdate = true; raws.set(k, new THREE.MeshStandardMaterial({ map: t, color: 0xb9b4ab, roughness: 0.96 })); } return raws.get(k); };
  const inShot = (id, p) => { let a = T.inside ? T.inside[0] : 0; for (const r of plan.rooms) { const half = r[6]; if (r[0].test(id) && (!half || (half[1] === '<' ? p.x < +half.slice(2) : p.x > +half.slice(2)))) return [a, a + r[1]]; a += r[1]; } return T.inside || T.garden; };
  const furn = (id, p) => { const [a, b] = inShot(id, p), far = cl((Math.hypot(p.x - c.x, p.z - c.z)) / 12); return lerp(a + 0.12, b - 1.0, cl(0.72 * cl((p.y % 3) / 2.4) * 0.6 + 0.5 * hash(p.x, p.z) + 0.1 * far)); };
  const hash = (x, z) => { const s = Math.sin(Math.round(x * 0.9) * 12.9 + Math.round(z * 0.9) * 78.2) * 43758.5; return s - Math.floor(s); };          // neighbours come together: a whole table, not loose legs

  for (const [id, g] of mods) {
    const st = STRUCT.test(id), gd = GARDEN.test(id);
    g.traverse((o) => { if (o.isLight) extra.push([o, o.visible]); });
    const objs = []; const walk = (o) => { for (const k of [...o.children]) { if (k.isLight || k.isLightTarget) continue; if (k.userData.parts || k.isInstancedMesh) objs.push(k); else if (k.name === 'roof' || (k.children.length && k.children.some((q) => q.userData.parts))) walk(k); else objs.push(k); } }; walk(g);
    for (const o of objs) {
      if (!o.userData.parts || o.name.endsWith(':ao')) {
        const p = o.isInstancedMesh ? null : new THREE.Box3().setFromObject(o).getCenter(V3(0, 0, 0)); if (p && p.y < yMin) continue;
        const q = p || { x: 0, y: 1, z: 0 }, t = gd ? win('garden', 0.1 + rnd() * 0.6) : st && !/^gym|^upstairs/.test(id) ? win('finish', 0.75) : furn(id, q); pops.push(new Pop(o, t)); continue;
      }
      const key = o.name.split(':').pop(), roof = o.parent.name === 'roof', all = pieces(o).map((p) => ({ ...p })), now = all.filter((p) => p.y < yMin), li = all.filter((p) => p.y >= yMin); now.forEach((p) => { p.t = -9; });
      const T_ = (list, f, opt) => { for (const p of list) p.t = f(p); if (list.length) tracks.push(new Track(o, now.concat(list), opt)); };
      if (gd) { T_(li, (p) => win('garden', 0.05 + 0.6 * cl((p.x + 20) / 42) + 0.1 * rnd()), { kind: 'pop', dur: 0.4 }); continue; }
      if (!st) { T_(li, (p) => furn(id, p), { kind: 'pop', dur: 0.38, big: 0.3 }); continue; }
      const level = (p) => lev(p.y + 0.35) - L0, inLev = (p) => (level(p) + 0.8 * (0.72 * ang(p) + 0.28 * cl((p.y - (level(p) + L0) * 3) / 3))) / nL;
      if (!roof && WALL.test(key)) {
        for (const p of li) { p.t = win('walls', inLev(p)); p.u = win('finish', 0.02 + 0.6 * inLev(p)); }
        const ord = li.sort((p, q) => p.t - q.t); let u = 0; for (const p of ord) { u = Math.max(u, p.u); p.u = u; }          // the plaster follows the order of the blocks
        const raw = ord.map((p) => ({ ...p })); if (raw.length) tracks.push(new Track(o, raw, { kind: 'grow', dur: 0.55, mat: rawOf(o), big: 0.25 }));
        const fin = ord.map((p) => ({ ...p, t: p.u })); if (fin.length || now.length) tracks.push(new Track(o, now.concat(fin), { kind: 'none', dur: 0, big: 99 }));
      } else if (!roof && FLOOR.test(key) && (T.found || key.startsWith('fUp'))) {          // poured concrete first, the wood / tiles / rubber come with the finishing
        const up = key.startsWith('fUp'); for (const p of li) { p.t = up ? win('walls', cl((Math.max(0, lev(p.y + 0.6) - L0) - 0.12) / nL) + 0.03 * rnd()) : win('found', 0.12 + 0.6 * ang(p)); p.u = win('finish', 0.35 + 0.5 * ang(p)); }
        li.sort((p, q) => p.t - q.t); let u = 0; for (const p of li) { u = Math.max(u, p.u); p.u = u; }
        const raw = li.map((p) => ({ ...p })), fin = li.map((p) => ({ ...p, t: p.u })); if (raw.length) tracks.push(new Track(o, raw, { kind: up ? 'drop' : 'grow', dur: 0.5, mat: rawOf(o, true) })); if (fin.length || now.length) tracks.push(new Track(o, now.concat(fin), { kind: 'none', dur: 0, big: 99 }));
      } else if (!roof && FOUND.test(key) && T.found) T_(li, (p) => p.y > 1 ? win('walls', cl((Math.max(1, lev(p.y + 0.6) - L0) - 0.1) / nL)) : win('found', 0.12 + 0.72 * (0.5 * ang(p) + 0.5 * cl(p.y / 0.5))), { kind: 'grow', dur: 0.5 });          // (terraces upstairs come with the walls below them)
      else if (SLAB.test(key)) T_(li, (p) => win('walls', (Math.max(0, lev(p.y + 0.6) - L0) + (key === 'oakStep' ? 0.5 : -0.12)) / nL + 0.03 * rnd()), { kind: 'drop', dur: 0.5 });
      else if (roof || ROOF.test(key)) T_(li, (p) => p.y < box.max.y - 2.2 && nL > 1 && p.w * p.d < 90 && !roof ? win('walls', (level(p) + 0.9) / nL) : win('roof', 0.05 + 0.5 * cl((p.y - box.min.y) / (size.y + 1)) + 0.2 * ang(p)), { kind: 'drop', dur: 0.6, big: 0.4 });
      else if (/^gym|^upstairs/.test(id) && !/^(trim|glass\w*|alu|door|cedar|metal|shutter|frameBlack|led|beam)$/.test(key)) T_(li, (p) => furn(id, p), { kind: 'pop', dur: 0.38, big: 0.3 });
      else T_(li, (p) => win('finish', 0.25 + 0.62 * inLev(p)), { kind: 'pop', dur: 0.4 });
    }
  }
  // the old house, borrowed: furniture goes first, then roof to foundations
  const ghosts = [];
  if (plan.demo && T.demo) for (const [id, g] of old) {
    if (/^lot/.test(id)) continue; g.traverse((o) => { if (o.isLight) o.visible = false; }); scene.add(g); ghosts.push(g); const gd = GARDEN.test(id), st = STRUCT.test(id);
    const objs = []; g.traverse((o) => { if (o.userData.parts || o.isInstancedMesh) objs.push(o); }); for (const k of g.children) if (!k.isLight && !k.userData.parts && !k.isInstancedMesh && k.name !== 'roof') { let has = false; k.traverse((q) => { if (q.userData.parts) has = true; }); if (!has) objs.push(k); }
    for (const o of objs) { if (o.name.endsWith(':ao')) { o.visible = false; continue; }
      if (!o.userData.parts) { pops.push(new Pop(o, win('demo', 0.12 + 0.4 * rnd()), true)); continue; }
      const li = pieces(o).map((p) => ({ ...p })); for (const p of li) p.t = gd ? win('demo', 0.1 + 0.6 * rnd()) : st ? win('demo', 0.12 + 0.72 * (1 - cl((p.y + p.h * 0.5) / 7.2)) + 0.06 * rnd()) : win('demo', 0.1 + 0.55 * (1 - cl(p.y / 6)) + 0.08 * rnd());
      tracks.push(new Track(o, li, { kind: 'fall', dur: 0.42, gone: true, big: 0.6 })); }
  }
  // second floor on an existing house: first the old roof comes off
  if (stage === 3) for (const [id, g] of old) if (/_shell$/.test(id)) {
    const keep = []; g.traverse((o) => { if (o.isLight) o.visible = false; if (o.userData.parts) { const li = /^roof|ceiling/.test(o.name.split(':').pop()) || o.parent.name === 'roof' ? pieces(o).filter((p) => p.y > 2.6 && p.x + p.w / 2 > box.min.x) : []; if (li.length) keep.push([o, li]); else o.visible = false; } else if (o.isMesh) o.visible = false; });
    if (keep.length) { scene.add(g); ghosts.push(g); for (const [o, li] of keep) tracks.push(new Track(o, li.map((p) => ({ ...p, t: 0.15 + 0.7 * rnd() })), { kind: 'lift', dur: 0.7, gone: true, big: 0.4 })); }
  }
  // machines, family photos and cups wait for the furniture
  const hide = []; const wait = (o, t) => { if (o) hide.push([o, o.visible, t]); }; const gymBuilt = mods.some(([id]) => /^gym/.test(id)), tIn = T.inside[0] + 0.5;
  for (const s of game.stations || []) { const g = s.machine?.group; if (!g) continue; const p = new THREE.Box3().setFromObject(g).getCenter(V3(0, 0, 0)); if (p.y > yMin && (plan.demo || (gymBuilt && p.x < -7 && p.x > -18) || (yMin > 0 && p.y > yMin))) pops.push(new Pop(g, stage === 2 ? T.inside[0] + 0.3 + rnd() * 1.6 : tIn)); }
  wait(game.photos?.group, T.inside[0] + (stage === 2 ? 1.6 : 1.7)); wait(game.trophies?.group, T.inside[0] + 1.7);
  // no contact light / real lamps change while filming (a changed light count would rebuild every shader)
  const pal = new THREE.MeshStandardMaterial({ map: blocks(), color: 0xb9b4ab, roughness: 0.96 }), site = makeSite(scene, box, pal, walls), label = makeLabel(plan.ph.map(([n]) => n === 'inside' && plan.gym ? 'מכשירי כושר' : NAMES[n]));
  const sun = game.env?.sun, sun0 = sun?.position.clone(), R = Math.min(31, 10 + Math.max(size.x, size.z) * 0.72), pos = V3(0, 0, 0), look = V3(0, 0, 0), va = V3(0, 0, 0), vb = V3(0, 0, 0), Y = V3(0, 1, 0);
  const roomAt = []; { let a = T.inside[0]; for (const r of plan.rooms) { roomAt.push([a, a + r[1], r]); a += r[1]; } roomAt.at(-1)[1] = T.inside[1]; }
  let t = -1, prevIn = null, nextHit = 0, done = false, doneT = false; const hits = [];
  for (const k of tracks) if (!k.gone && k.kind !== 'none') for (const p of k.list) if (p.t > 0 && Math.max(p.w, p.h, p.d) > 1.6) hits.push([p.t + k.dur, p, k.kind]); else if (0) hits.push(0); for (const k of tracks) if (k.gone) for (const p of k.list) if (Math.max(p.w, p.h, p.d) > 1.6) hits.push([p.t + 0.2, p, 'fall']); hits.sort((a, b) => a[0] - b[0]); let hi = 0;
  function set(now) { for (const k of tracks) k.set(now); for (const p of pops) p.set(now); for (const [o, v, at] of hide) o.visible = v && now >= at; }
  const film = {
    LEN,
    frame(now, dt) {          // returns the camera, or null when the film is over
      if (now >= LEN) return null; t = now; set(now);
      let i = plan.ph.findIndex(([n]) => now < T[n][1]); if (i < 0) i = plan.ph.length - 1; const nm = plan.ph[i][0], k = cl((now - T[nm][0]) / (T[nm][1] - T[nm][0])); if (now < BUILT) label.set(i, k); else if (!doneT) { doneT = true; label.off(); onEnd?.('built'); }
      const inRoom = roomAt.find(([a, b]) => now >= a && now < b);
      // dust and sound of the pieces that just landed
      let n = 0; while (hi < hits.length && hits[hi][0] <= now) { const [, p, kind] = hits[hi++]; if (!inRoom && n++ < 5) site.puff(p.x + (rnd() - 0.5) * p.w, kind === 'fall' ? p.y * 0.4 : p.y, p.z + (rnd() - 0.5) * p.d, kind === 'fall' ? 3 : 1, kind === 'fall' ? 2.4 : 1.1, kind === 'fall' ? 2 : 0.8); }
      if (nm === 'demo') for (let j = 0; j < 2; j++) site.puff(lerp(box.min.x, box.max.x, rnd()), 0.2, lerp(box.min.z, box.max.z + 1, rnd()), 1, 3.2, 1);
      if (now > nextHit && now < BUILT - 0.4) { const d = nm === 'demo'; sfx.play(d ? 'drop' : rnd() < 0.6 ? 'clank' : 'drop', { vol: d ? 0.4 : 0.16 + rnd() * 0.12, rate: d ? 0.45 + rnd() * 0.3 : 0.9 + rnd() * 0.7 }); nextHit = now + (d ? 0.22 : nm === 'garden' ? 0.4 : 0.16 + rnd() * 0.16); }
      const open = T.finish ? T.finish : T.inside, W = T.walls;
      const outside = now < T.inside[0] ? 1 : 0, rise = T.demo ? cl((now - T.demo[1] + 1.4) / 0.5) : 1;
      site.update(dt, now, { crane: outside, scaf: cl((now - W[0] - 0.2) / (W[1] - W[0]) * 1.1) * (1 - cl((now - open[0] - 1.0) / (open[1] - open[0] - 1.4))), ground: outside * rise, load: now < W[0] ? 2 : now < T.roof[0] ? 1 : now < T.finish[0] ? 0 : 1 });
      site.root.visible = !inRoom;
      if (sun) { const run = now < T.inside[0] ? now * 0.34 : 0, s = ((run + 1.0) % 2.0) - 1.0; sun.position.copy(sun0).applyAxisAngle(Y, now < T.inside[0] ? s * 0.95 : 0); }          // the days fly by: the shadows sweep over the site
      if (inRoom) { const [a, b, r] = inRoom, u = (now - a) / (b - a); pos.copy(va.set(...r[2])).lerp(vb.set(...r[4]), ease(u)); look.copy(va.set(...r[3])).lerp(vb.set(...r[5]), ease(u)); return { pos, look, cut: prevIn !== inRoom && (prevIn = inRoom, true) }; }
      const cut = prevIn && prevIn !== 'x' ? (prevIn = 'x', true) : false, late = now >= T.garden[0], u = late ? cl((now - T.garden[0]) / (LEN - T.garden[0])) : cl(now / T.inside[0]);
      if (late) { const a = lerp(0.62, 0.16, ease(u)), r = lerp(27, 19, ease(u)); pos.set(1.0 + Math.sin(a) * r, lerp(11, 4.4, ease(u)), Math.cos(a) * r); look.set(-0.8, lerp(1.6, 3.0, u), 0); }
      else { const a = lerp(plan.a[0], plan.a[1], ease(u)), r = R * lerp(1.08, 0.86, ease(u)); pos.set(c.x + Math.sin(a) * r, Math.max(5.5, lerp(R * 0.5, R * 0.36, u) + box.min.y * 0.35), c.z + Math.cos(a) * r); look.set(c.x, lerp(box.min.y + 0.6, c.y, ease(u * 1.4)), c.z); }
      return { pos, look, cut };
    },
    end() {
      if (done) return; done = true; for (const k of tracks) k.end(); for (const p of pops) p.end(); for (const [o, v] of hide) o.visible = v; if (sun) sun.position.copy(sun0);
      label.off(); site.dispose(); pal.dispose(); for (const m of raws.values()) { m.map.dispose(); m.dispose(); }
      for (const g of ghosts) g.removeFromParent();          // moments.js frees the old modules
      if (!doneT) { doneT = true; onEnd?.('built'); } onEnd?.('end');
    },
  };
  set(0); return film;
}
