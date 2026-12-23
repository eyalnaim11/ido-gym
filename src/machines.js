// Gym machines: static frame + moving parts that FOLLOW Ido's hands every frame.
// Each machine is built in its own local frame = the player's frame during the exercise
// (origin on the floor under the hips, +Z = the way he faces in the clip). The frames are sized
// from the clip's contact points (bench under the hips, handles where the hands are), so the
// body and the machine always meet.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const texLoader = new THREE.TextureLoader();
const texCache = new Map();
function tex(name, kind, repeat = 1, srgb = false) {
  const key = `${name}/${kind}/${repeat}`;
  if (texCache.has(key)) return texCache.get(key);
  const t = texLoader.load(`./assets/textures/${name}/${kind}.webp`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  texCache.set(key, t);
  return t;
}

// shared materials (never disposed per machine)
let M = null;
function mats() {
  if (M) return M;
  M = {
    frame: new THREE.MeshStandardMaterial({ color: 0x1f2124, metalness: 0.55, roughness: 0.42 }),      // powder-coated steel
    frameRed: new THREE.MeshStandardMaterial({ color: 0x8e1d1d, metalness: 0.45, roughness: 0.4 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xd9dcdf, metalness: 1, roughness: 0.18 }),
    knurl: new THREE.MeshStandardMaterial({ color: 0xaeb2b6, metalness: 1, roughness: 0.5 }),
    plate: new THREE.MeshStandardMaterial({ color: 0x151617, metalness: 0.1, roughness: 0.75 }),
    plateRim: new THREE.MeshStandardMaterial({ color: 0x2a2b2d, metalness: 0.2, roughness: 0.6 }),
    pad: new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.62, metalness: 0,
      normalMap: tex('fabric_leather_01', 'nor', 2), roughnessMap: tex('fabric_leather_01', 'rough', 2) }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x232426, roughness: 0.95 }),
    stack: new THREE.MeshStandardMaterial({ color: 0x3a3c40, metalness: 0.7, roughness: 0.35 }),
    cable: new THREE.MeshStandardMaterial({ color: 0x0d0d0d, roughness: 0.5 }),
    belt: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.5, metalness: 0.1 }),
    screen: new THREE.MeshStandardMaterial({ color: 0x0b1a24, emissive: 0x1f6f9a, emissiveIntensity: 0.6, roughness: 0.3 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.6 }),
  };
  Object.assign(M, cardioMats());          // treadmill + bike only (coat / shell / brushed / matte)
  return M;
}

const box = (w, h, d, mat, r = 0.012) => {
  const m = new THREE.Mesh(r > 0 ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d), mat);
  m.castShadow = m.receiveShadow = true; return m;
};
const cyl = (r, h, mat, seg = 24) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
  m.castShadow = m.receiveShadow = true; return m;
};
// a tube between two points
function tube(a, b, r, mat) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const m = cyl(r, len, mat, 16);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}
// square steel tube between two points (gym frames)
function beam(a, b, s, mat) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const m = box(s, len, s, mat, 0.006);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// weight plate (axis along X)
function plate(radius, thick) {
  const g = new THREE.Group();
  const p = cyl(radius, thick, mats().plate, 40); p.rotation.z = Math.PI / 2; g.add(p);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.004, 0.006, 8, 40), mats().plateRim);
  rim.rotation.y = Math.PI / 2; rim.castShadow = true; g.add(rim);
  const hub = cyl(0.03, thick + 0.004, mats().chrome, 20); hub.rotation.z = Math.PI / 2; g.add(hub);
  return g;
}
// barbell along X, centred
function barbell(len = 1.5, plates = [[0.17, 0.035], [0.13, 0.03]]) {
  const g = new THREE.Group();
  const bar = cyl(0.0125, len, mats().knurl, 16); bar.rotation.z = Math.PI / 2; g.add(bar);
  for (const s of [-1, 1]) {
    const sleeve = cyl(0.024, 0.28, mats().chrome, 20); sleeve.rotation.z = Math.PI / 2;
    sleeve.position.x = s * (len / 2 - 0.14); g.add(sleeve);
    const collar = cyl(0.032, 0.025, mats().chrome, 20); collar.rotation.z = Math.PI / 2;
    collar.position.x = s * (len / 2 - 0.29); g.add(collar);
    // plates go OUTWARD from the collar, like a real bar (they were stacked inward, into the rack posts)
    let x = len / 2 - 0.275;
    for (const [r, t] of plates) { const p = plate(r, t); p.userData.plate = true; p.position.x = s * (x + t / 2); g.add(p); x += t + 0.004; }
  }
  g.userData.len = len;
  return g;
}
// real plate sizes for a load (kg on each side): 20 / 10 / 5 / 2.5 / 1.25, biggest first, like in a gym
const PLATE_KG = [[20, 0.225, 0.045], [10, 0.17, 0.035], [5, 0.13, 0.03], [2.5, 0.1, 0.022], [1.25, 0.08, 0.016]];
export function platesFor(kgSide) {
  const out = []; let left = kgSide;
  for (const [kg, r, t] of PLATE_KG) while (left >= kg - 1e-6) { out.push([r, t]); left -= kg; }
  return out;
}
// swaps the plates on a barbell made by barbell() (the lifting contest loads the bar for every round)
export function setBarPlates(bar, plates) {
  for (const c of bar.children.filter(c => c.userData.plate)) { bar.remove(c); c.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); }
  const len = bar.userData.len || 1.5;
  for (const s of [-1, 1]) {
    let x = len / 2 - 0.275;
    for (const [r, t] of plates) { const p = plate(r, t); p.userData.plate = true; p.position.x = s * (x + t / 2); bar.add(p); x += t + 0.004; }
  }
}
// hex dumbbell along X, centred on the handle
function dumbbell(len = 0.3, r = 0.055) {
  const g = new THREE.Group();
  const h = cyl(0.014, len - 0.03, mats().knurl, 14); h.rotation.z = Math.PI / 2; g.add(h);
  for (const s of [-1, 1]) {
    const head = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.07, 6), mats().plate);
    head.castShadow = true; head.rotation.z = Math.PI / 2; head.position.x = s * (len / 2 - 0.035); g.add(head);
  }
  return g;
}

// ---------- shared helpers for moving parts ----------
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _q = new THREE.Quaternion(), _x = new THREE.Vector3(1, 0, 0);

// where a hand holds a bar: inside the palm, between the wrist and the knuckles, pushed a little
// towards the palm side (the side the curled fingers bend to). Machine-local coordinates.
const _e = new THREE.Vector3(), _f = new THREE.Vector3();
export function gripPoint(player, side, group, out = new THREE.Vector3(), palm = 0.02) {
  player.bones[side + 'Hand'].getWorldPosition(_a);
  player.bones[side + 'HandMiddle1'].getWorldPosition(_b);
  player.bones[side + 'HandMiddle2'].getWorldPosition(_e);
  _c.subVectors(_b, _a).normalize();                       // finger direction
  _f.subVectors(_e, _b); _f.addScaledVector(_c, -_f.dot(_c));
  if (_f.lengthSq() > 1e-8) _f.normalize();                // palm side
  out.lerpVectors(_a, _b, 0.62).addScaledVector(_f, palm);
  return group.worldToLocal(out);
}
// direction along the knuckle line (a dumbbell handle lies this way in the hand), machine-local
function palmAcross(player, side, group, out) {
  player.bones[side + 'Hand'].getWorldPosition(_a);
  player.bones[side + 'HandMiddle1'].getWorldPosition(_b);
  player.bones[side + 'HandMiddle2'].getWorldPosition(_e);
  _c.subVectors(_b, _a).normalize();
  _f.subVectors(_e, _b); _f.addScaledVector(_c, -_f.dot(_c)).normalize();
  out.crossVectors(_c, _f).normalize();
  group.getWorldQuaternion(_q).invert();
  return out.applyQuaternion(_q);
}

// A barbell stays centred on the machine (x = 0): if one hand drifts sideways the hand slides on the
// bar, like in real life, instead of the whole bar shifting its plates into the rack posts (QA, 6 Dec).
// Height, depth and tilt come from the two hands.
function placeBarCentred(player, g, bar) {
  const l = gripPoint(player, 'Left', g, new THREE.Vector3()), r = gripPoint(player, 'Right', g, new THREE.Vector3());
  bar.position.set(0, (l.y + r.y) / 2, (l.z + r.z) / 2);
  const d = r.sub(l); d.x = -Math.abs(d.x) || -1; d.z = 0;  // along X, tilted only by the height difference (no swing towards the posts)
  bar.quaternion.setFromUnitVectors(_x, d.normalize().negate());
}

// ====================================================================================================
// Cardio machines (treadmill + upright bike): realistic parts. Everything in this block is used only by
// bike(L) and treadmill(L). Static geometry goes through collector(): transforms are baked in, the UV comes
// from the world size of each triangle (so every texture keeps the same density on every part) and the
// result is ONE merged mesh per material. Materials are cardio-only (coat / shell / brushed / matte) so
// the other machines look exactly as before; all of them get a per-level look in cardioLevels().
// ====================================================================================================
function seededRng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
// tileable value noise: a cx x cy lattice of random values, smooth interpolation, wraps at the edges
function noiseField(w, h, cx, cy, rnd) {
  const lat = new Float32Array(cx * cy); for (let i = 0; i < lat.length; i++) lat[i] = rnd();
  const f = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = y / h * cy, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < w; x++) {
      const fx = x / w * cx, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
      const a = lat[(y0 % cy) * cx + (x0 % cx)], b = lat[(y0 % cy) * cx + ((x0 + 1) % cx)];
      const c = lat[((y0 + 1) % cy) * cx + (x0 % cx)], d = lat[((y0 + 1) % cy) * cx + ((x0 + 1) % cx)];
      const top = a + (b - a) * sx, bot = c + (d - c) * sx;
      f[y * w + x] = top + (bot - top) * sy;
    }
  }
  return f;
}
// height field -> tangent-space normal map canvas texture (wraps, so it tiles)
function normalTexture(h, w, hh, strength) {
  const c = document.createElement('canvas'); c.width = w; c.height = hh;
  const cx = c.getContext('2d'), im = cx.createImageData(w, hh), d = im.data;
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const dx = h[y * w + (x + 1) % w] - h[y * w + (x - 1 + w) % w], dy = h[((y + 1) % hh) * w + x] - h[((y - 1 + hh) % hh) * w + x];
    let nx = -dx * strength, ny = dy * strength, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * w + x) * 4; d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  cx.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
// grey canvas texture from a 0..1 field (used as a roughness map: the green channel counts)
function greyTexture(f, w, hh, lo, hi) {
  const c = document.createElement('canvas'); c.width = w; c.height = hh;
  const cx = c.getContext('2d'), im = cx.createImageData(w, hh), d = im.data;
  for (let i = 0; i < w * hh; i++) { const v = (lo + (hi - lo) * f[i]) * 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  cx.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
const mixField = (a, b, k) => { const o = new Float32Array(a.length); for (let i = 0; i < o.length; i++) o[i] = a[i] * (1 - k) + b[i] * k; return o; };

function cardioMats() {
  const rnd = seededRng(7), N = 256;
  // powder coat: orange-peel (fine bumps, two scales)
  const peelH = mixField(noiseField(N, N, 64, 64, rnd), noiseField(N, N, 24, 24, rnd), 0.35);
  // satin plastic: very fine moulded grain
  const grainH = mixField(noiseField(N, N, 128, 128, rnd), noiseField(N, N, 48, 48, rnd), 0.3);
  // brushed aluminium: long thin streaks along u (few cells along x, many across y)
  const brushH = mixField(noiseField(N, N, 3, 160, rnd), noiseField(N, N, 8, 236, rnd), 0.45);
  const rough = (f, lo, hi) => greyTexture(f, N, N, lo, hi);
  const sc = (v) => new THREE.Vector2(v, v);
  return {
    coat: new THREE.MeshStandardMaterial({ color: 0x1f2124, metalness: 0.55, roughness: 1, normalMap: normalTexture(peelH, N, N, 3), normalScale: sc(0.07), roughnessMap: rough(peelH, 0.36, 0.5) }),
    shell: new THREE.MeshStandardMaterial({ color: 0x2c2f33, metalness: 0.1, roughness: 1, normalMap: normalTexture(grainH, N, N, 3), normalScale: sc(0.14), roughnessMap: rough(grainH, 0.42, 0.58) }),
    brushed: new THREE.MeshStandardMaterial({ color: 0xc4c7cb, metalness: 1, roughness: 1, normalMap: normalTexture(brushH, N, N, 4), normalScale: sc(0.3), roughnessMap: rough(brushH, 0.26, 0.5) }),
    matte: new THREE.MeshStandardMaterial({ color: 0x232426, roughness: 0.96, metalness: 0, normalMap: tex('rubberized_track', 'nor', 1), normalScale: sc(0.9), roughnessMap: tex('rubberized_track', 'rough', 1) }),
  };
}
// per-level looks of the cardio materials (same idea as levelMats: 2 = blue + gloss black, 3 = gold + brushed + leather colours)
function cardioLevels(M) {
  const v = (base, o) => { const m = base.clone(); m.setValues(o); return m; };
  return {
    2: { coat: v(M.coat, { color: 0x1c3f73, metalness: 0.6 }), shell: v(M.shell, { color: 0x111214, metalness: 0.2 }) },
    3: { coat: v(M.coat, { color: 0xc8902a, metalness: 1 }), shell: v(M.shell, { color: 0x9a9ea4, metalness: 0.9 }), matte: v(M.matte, { color: 0x3a2516 }) },
  };
}

// ---- lit console screen (a canvas, redrawn a few times a second; own material, never in mats()) ----
function lcdScreen(draw, w = 512, h = 256) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  const tex2 = new THREE.CanvasTexture(c); tex2.colorSpace = THREE.SRGBColorSpace; tex2.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ color: 0x040506, emissive: 0xffffff, emissiveMap: tex2, emissiveIntensity: 0.95, roughness: 0.16, metalness: 0 });
  const paint = (vals) => { draw(x, w, h, vals); tex2.needsUpdate = true; };
  return { mat, paint };
}
const LCDS = {};                       // one screen per machine type (shared texture, never rebuilt)
function lcdKit(kind) { return LCDS[kind] ||= lcdScreen(kind === 'bike' ? drawBikeLcd : drawTreadmillLcd); }
const _pad2 = (n) => String(Math.floor(n)).padStart(2, '0');
const clockText = (s) => `${_pad2(s / 60)}:${_pad2(s % 60)}`;
function lcdBase(x, w, h) {
  x.fillStyle = '#000'; x.fillRect(0, 0, w, h);                       // black bezel
  const g = x.createLinearGradient(0, 18, 0, h - 18); g.addColorStop(0, '#0a3446'); g.addColorStop(1, '#05202b');
  x.fillStyle = g; x.beginPath(); if (x.roundRect) x.roundRect(18, 18, w - 36, h - 36, 14); else x.rect(18, 18, w - 36, h - 36); x.fill();
}
function drawTreadmillLcd(x, w, h, v) {
  lcdBase(x, w, h);
  x.textBaseline = 'alphabetic';
  x.fillStyle = '#3aa9c4'; x.font = 'bold 26px monospace'; x.fillText('SPEED', 42, 62); x.fillText('TIME', 300, 62);
  x.fillStyle = '#7df0ff'; x.font = 'bold 92px monospace'; x.fillText((v.speed * 3.6).toFixed(1), 38, 160);
  x.font = 'bold 58px monospace'; x.fillText(clockText(v.secs), 300, 134);
  x.fillStyle = '#3aa9c4'; x.font = 'bold 24px monospace'; x.fillText('KM/H', 44, 196); x.fillText('DIST ' + (v.dist / 1000).toFixed(2) + ' KM', 296, 196);
  x.fillText('INCL 0.0%', 44, 226); x.fillText('PULSE ---', 296, 226);
}
function drawBikeLcd(x, w, h, v) {
  lcdBase(x, w, h);
  x.textBaseline = 'alphabetic';
  x.fillStyle = '#3aa9c4'; x.font = 'bold 26px monospace'; x.fillText('RPM', 42, 62); x.fillText('TIME', 300, 62);
  x.fillStyle = '#7df0ff'; x.font = 'bold 100px monospace'; x.fillText(String(Math.round(v.rpm)).padStart(2, '0'), 38, 160);
  x.font = 'bold 58px monospace'; x.fillText(clockText(v.secs), 300, 134);
  x.fillStyle = '#3aa9c4'; x.font = 'bold 24px monospace'; x.fillText('WATT ' + Math.round(v.rpm * 1.4), 44, 200); x.fillText('LEVEL 5', 296, 196);
  x.fillText('PULSE ---', 44, 228); x.fillText('DIST ' + (v.dist / 1000).toFixed(2) + ' KM', 296, 226);
}

// ---- geometry collector (static parts) ----
const _cm = new THREE.Matrix4(), _ce = new THREE.Euler(), _cq = new THREE.Quaternion(), _cp = new THREE.Vector3(), _cs = new THREE.Vector3();
const TILE = { coat: 0.1, shell: 0.12, brushed: 0.2, matte: 0.35, pad: 0.4 };
// UV from world size: each triangle is projected along its dominant normal axis. along = 0|1|2 lays u along that axis (brushing)
function uvProject(g, tile, along) {
  const pos = g.attributes.position, uv = g.attributes.uv, k = 1 / tile, n = pos.count;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
  const co = [0, 0, 0];
  for (let i = 0; i + 2 < n; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    ab.subVectors(b, a); ac.subVectors(c, a); ab.cross(ac);
    const nx = Math.abs(ab.x), ny = Math.abs(ab.y), nz = Math.abs(ab.z);
    const dom = nx >= ny && nx >= nz ? 0 : (ny >= nz ? 1 : 2);
    for (let j = 0; j < 3; j++) {
      const p = j === 0 ? a : (j === 1 ? b : c);
      co[0] = p.x; co[1] = p.y; co[2] = p.z;
      let u, v;
      if (along == null) { if (dom === 0) { u = co[2]; v = co[1]; } else if (dom === 1) { u = co[0]; v = co[2]; } else { u = co[0]; v = co[1]; } }
      else {
        const o0 = along === 0 ? 1 : 0, o1 = along === 2 ? 1 : 2;
        u = co[along]; v = dom === o0 ? co[o1] : co[o0];
      }
      uv.setXY(i + j, u * k, v * k);
    }
  }
  uv.needsUpdate = true;
}
function collector() {
  const lists = {};
  const put = (geo, key, o = {}) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const p = o.p || [0, 0, 0]; _cp.set(p[0], p[1], p[2]);
    if (o.q) _cq.copy(o.q); else { const r = o.r || [0, 0, 0]; _cq.setFromEuler(_ce.set(r[0], r[1], r[2])); }
    const s = o.s == null ? 1 : o.s; if (Array.isArray(s)) _cs.set(s[0], s[1], s[2]); else _cs.set(s, s, s);
    _cm.compose(_cp, _cq, _cs);
    if (o.m) _cm.premultiply(o.m);
    g.applyMatrix4(_cm);
    uvProject(g, o.tile || TILE[key] || 0.3, o.along);
    (lists[key] ||= []).push(g);
  };
  // a cylinder from a to b
  const pipe = (key, a, b, r, seg = 14, o = {}) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = new THREE.Vector3().subVectors(B, A), len = d.length();
    put(new THREE.CylinderGeometry(r, r, len, seg, 1, !!o.open), key, { ...o, p: A.clone().addScaledVector(d, 0.5).toArray(), q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()) });
  };
  const mesh = (key) => {
    const merged = mergeGeometries(lists[key], false); lists[key].forEach(x => x.dispose());
    const mm = new THREE.Mesh(merged, mats()[key]); mm.name = key; mm.castShadow = mm.receiveShadow = true; return mm;
  };
  return { put, pipe, mesh, keys: () => Object.keys(lists) };
}
// ---- shape helpers ----
const rbox = (w, h, d, r = 0.01, seg = 3) => (r > 0 ? new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4)) : new THREE.BoxGeometry(w, h, d));
function rrShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}
// a smooth closed outline through control points (side profiles of hoods and covers)
function splineShape(pts, n = 72) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], 0)), true, 'centripetal');
  return new THREE.Shape(c.getPoints(n).map(p => new THREE.Vector2(p.x, p.y)));
}
// outline extruded to `depth` (centred on z = 0) with rounded edges; holes = array of point lists
function extrudeOutline(shape, depth, bevel, holes = []) {
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))));
  const d0 = Math.max(0.001, depth - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(shape, { depth: d0, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 10 });
  g.translate(0, 0, -d0 / 2); return g;
}
// convex hull outline of a few circles ([cx, cy, r])
function hullShape(circles, n = 40) {
  const pts = [];
  for (const [cx, cy, r] of circles) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  const hull = lo.slice(0, -1).concat(up.slice(0, -1));
  return new THREE.Shape(hull.map(p => new THREE.Vector2(p[0], p[1])));
}
// a rounded slot as a point list: from (cx,cy) along angle `ang`, length len, half width hw
function slotPoly(cx, cy, ang, len, hw) {
  const pts = [], ca = Math.cos(ang), sa = Math.sin(ang);
  const P = (u, v) => [cx + u * ca - v * sa, cy + u * sa + v * ca];
  for (let i = 0; i <= 6; i++) { const t = -Math.PI / 2 + Math.PI * i / 6; pts.push(P(len / 2 + Math.cos(t) * hw, Math.sin(t) * hw)); }
  for (let i = 0; i <= 6; i++) { const t = Math.PI / 2 + Math.PI * i / 6; pts.push(P(-len / 2 + Math.cos(t) * hw, Math.sin(t) * hw)); }
  return pts;
}
// tube along a smooth curve; k(t) scales the radius along it (taper); sphere caps close the ends
function tubeGeo(pts, r, o = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
  const segs = o.segs || Math.max(16, pts.length * 10), radial = o.radial || 12, k = o.k || (() => 1);
  const g = new THREE.TubeGeometry(curve, segs, r, radial, false);
  const pos = g.attributes.position, per = radial + 1, P = new THREE.Vector3(), Q = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    curve.getPointAt(i / segs, P); const kk = k(i / segs);
    for (let j = 0; j < per; j++) { const idx = i * per + j; Q.fromBufferAttribute(pos, idx).sub(P).multiplyScalar(kk).add(P); pos.setXYZ(idx, Q.x, Q.y, Q.z); }
  }
  const parts = [g];
  if (o.caps !== false) for (const [t, p] of [[0, pts[0]], [1, pts[pts.length - 1]]]) {
    const s = new THREE.SphereGeometry(r * k(t), radial, 8); s.translate(p[0], p[1], p[2]); parts.push(s);
  }
  return mergeGeometries(parts, false);
}
// lathe about Y from [radius, y] pairs
const latheG = (prof, seg = 28) => new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0], p[1])), seg);

// sculpted saddle: a loft of rounded sections (wide + cambered at the back, narrow + slightly raised nose).
// local frame: z = 0 at the back, z = len at the nose; x across; the top at the middle of the section y = 0 (before lift)
function saddleGeo(len, wBack, wNose, thick, camber, nodes = 22, around = 22) {
  const sm = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  const half = (t) => wBack + (wNose - wBack) * sm(0.28, 1.0, t) * (0.6 + 0.4 * sm(0.28, 1.0, t)) - 0.006 * Math.sin(Math.PI * Math.min(1, t * 1.2));
  const lift = (t) => 0.011 * (1 - sm(0, 0.14, t)) + 0.013 * sm(0.78, 1.0, t) - 0.004 * Math.sin(Math.PI * Math.min(1, t / 0.6)) - 0.02 * Math.exp(-(((t - 0.45) / 0.15) ** 2));   // + a shallow dish where the sit bones go (the buttocks hang ~3 cm below seatTop on the clip)
  const th = (t) => thick * (1 - 0.34 * sm(0.3, 1, t));
  const verts = [], idx = [];
  for (let i = 0; i <= nodes; i++) {
    const t = i / nodes, w = Math.max(0.004, half(t)), h = th(t), z = t * len;
    const ends = i === 0 || i === nodes, sh = ends ? 0.55 : 1;       // the very ends are closed by small rounded rims
    for (let j = 0; j < around; j++) {
      const a = j / around * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const ex = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / 3.2), ey = Math.sign(sa) * Math.pow(Math.abs(sa), 2 / 3.2);
      const top = ey > 0;
      let y = top ? ey * h * 0.55 : ey * h * 0.45;
      if (top) y -= camber * ex * ex * (0.4 + 0.6 * (1 - sm(0.5, 1, t)));
      verts.push(ex * w * sh, y * (ends ? 0.7 : 1) + lift(t), z);
    }
  }
  for (let i = 0; i < nodes; i++) for (let j = 0; j < around; j++) {
    const a = i * around + j, b = i * around + (j + 1) % around, c = (i + 1) * around + j, d = (i + 1) * around + (j + 1) % around;
    idx.push(a, b, c, b, d, c);
  }
  for (const [ring, flip] of [[0, true], [nodes, false]]) {       // caps: centre vertex + fan
    const ci = verts.length / 3; let cy = 0; for (let j = 0; j < around; j++) cy += verts[(ring * around + j) * 3 + 1]; verts.push(0, cy / around, ring === 0 ? 0 : len);
    for (let j = 0; j < around; j++) { const a = ring * around + j, b = ring * around + (j + 1) % around; if (flip) idx.push(ci, b, a); else idx.push(ci, a, b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3)); g.setIndex(idx); g.computeVertexNormals();
  const topAt = (t) => th(t) * 0.55 + lift(t);        // top height at the middle of the section
  return { geo: g, topAt };
}

// belt: fine rubber diamond knurl, light guide lines along both edges, one faint seam; ONE tile covers the whole belt
function makeBeltTextures() {
  const W = 256, H = 1024, rnd = seededRng(11);
  const hf = new Float32Array(W * H), col = document.createElement('canvas'); col.width = W; col.height = H;
  const x = col.getContext('2d'), im = x.createImageData(W, H), d = im.data;
  const p = 6;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const a = Math.cos(2 * Math.PI * (i + j) / p), b = Math.cos(2 * Math.PI * (i - j) / p);
    hf[j * W + i] = 0.5 + 0.25 * a * b + (rnd() - 0.5) * 0.18;
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const hv = hf[j * W + i], k = j * W + i;
    let v = 21 + hv * 19;
    if ((i > 9 && i < 15) || (i > W - 16 && i < W - 10)) v = 92 + hv * 18;                  // edge guide lines
    if (j > H - 7) v *= 0.62;                                                                // the seam
    d[k * 4] = v; d[k * 4 + 1] = v; d[k * 4 + 2] = v * 1.02; d[k * 4 + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const map = new THREE.CanvasTexture(col); map.colorSpace = THREE.SRGBColorSpace;
  const nor = normalTexture(hf, W, H, 3.2);
  for (const t of [map, nor]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  return { map, nor };
}
let BELT_TEX = null;                    // one set of belt textures for every treadmill the game ever builds (stations are rebuilt on upgrades)
const beltTextures = () => (BELT_TEX ||= makeBeltTextures());
// ====================================================================================================

// ---------- machine builders ----------
// L = landmarks measured from the clip at load (see exercise.js measureClip)
const BUILDERS = {
  // Flat bench press with a rack. Lies along -Z (head towards -Z).
  bench(L) {
    const m = mats(), g = new THREE.Group();
    const top = L.seatTop, z0 = L.hips.z + 0.32, z1 = L.head.z - 0.42, len = z0 - z1, zc = (z0 + z1) / 2;
    const pad = box(0.3, 0.07, len, m.pad, 0.03); pad.position.set(0, top - 0.035, zc); g.add(pad);
    const rail = box(0.08, 0.05, len - 0.1, m.frame, 0.005); rail.position.set(0, top - 0.095, zc); g.add(rail);
    for (const z of [z0 - 0.12, z1 + 0.12]) {
      g.add(beam(V(0, 0.04, z), V(0, top - 0.12, z), 0.06, m.frame));
      const foot = box(0.42, 0.04, 0.07, m.frame, 0.008); foot.position.set(0, 0.02, z); g.add(foot);
      for (const s of [-1, 1]) { const c = box(0.06, 0.025, 0.07, m.rubber, 0.006); c.position.set(s * 0.19, 0.012, z); g.add(c); }
    }
    // rack: uprights between the hands and the plates, a little behind the bar path (towards the head),
    // J-hooks sticking forward to hold the bar a little above its highest point
    // posts behind the furthest point the bar reaches during the rep (the press arcs towards the face)
    const zr = L.barMinZ - 0.11, hookY = Math.max(L.barTopY, L.barMaxY) + 0.05, ux = 0.41;
    for (const s of [-1, 1]) {
      const x = s * ux;
      g.add(beam(V(x, 0, zr), V(x, hookY + 0.32, zr), 0.055, m.frame));
      g.add(beam(V(x, 0.03, zr - 0.3), V(x, 0.03, zr + 0.22), 0.06, m.frame));
      const hook = box(0.05, 0.05, 0.16, m.frameRed, 0.008); hook.position.set(x, hookY - 0.035, zr + 0.095); g.add(hook);
      const lip = box(0.05, 0.05, 0.02, m.frameRed, 0.006); lip.position.set(x, hookY - 0.005, zr + 0.17); g.add(lip);
      // plate storage peg with a spare plate, out at the side
      const peg = cyl(0.022, 0.2, m.chrome); peg.rotation.z = Math.PI / 2; peg.position.set(x + s * 0.12, 0.3, zr - 0.22); g.add(peg);
      const sp = plate(0.17, 0.035); sp.position.set(x + s * 0.2, 0.3, zr - 0.22); g.add(sp);
    }
    g.add(beam(V(-ux, hookY + 0.32, zr), V(ux, hookY + 0.32, zr), 0.05, m.frame));
    const bar = barbell(1.5); g.add(bar);
    const rest = V(0, hookY - 0.01 + 0.0125, zr + 0.13);
    bar.position.copy(rest);
    return {
      group: g, props: { bar },
      footprint: [1.5, len + 0.2], centre: V(0, 0, (zr + z0) / 2),
      colliders: [{ c: V(0, top / 2, zc), h: V(0.21, top / 2, len / 2) }, { c: V(0, 0.6, zr), h: V(0.47, 0.6, 0.15) }],
      update(player) { placeBarCentred(player, g, bar); },
      reset() { bar.position.copy(rest); bar.quaternion.identity(); },
    };
  },

  // Dumbbell squat station: rubber platform + a dumbbell rack behind. Two dumbbells follow the hands.
  squat(L) {
    const m = mats(), g = new THREE.Group();
    const plat = box(1.3, 0.025, 1.3, m.rubber, 0.006); plat.position.set(0, 0.0125, 0.05); g.add(plat);
    const inlay = box(0.7, 0.026, 1.28, mats().wood, 0.004); inlay.position.set(0, 0.0135, 0.05); g.add(inlay);
    // two-tier dumbbell rack behind
    const zr = -0.95;
    for (const s of [-1, 1]) {
      g.add(beam(V(s * 0.6, 0, zr - 0.12), V(s * 0.6, 0.72, zr + 0.02), 0.05, m.frame));
      g.add(beam(V(s * 0.6, 0, zr + 0.18), V(s * 0.6, 0.45, zr + 0.18), 0.05, m.frame));
    }
    for (const [y, z] of [[0.45, zr + 0.12], [0.72, zr - 0.04]]) {
      const shelf = box(1.3, 0.03, 0.16, m.frame, 0.006); shelf.position.set(0, y, z); shelf.rotation.x = 0.25; g.add(shelf);
      for (let i = 0; i < 4; i++) {
        const d = dumbbell(0.28, 0.045 + i * 0.006); d.position.set(-0.45 + i * 0.3, y + 0.06, z); g.add(d);
      }
    }
    const dl = dumbbell(0.19, 0.038), dr = dumbbell(0.19, 0.038);
    g.add(dl); g.add(dr);
    const restL = V(-0.15, 0.51, zr + 0.12), restR = V(0.15, 0.51, zr + 0.12);
    const reset = () => { dl.position.copy(restL); dr.position.copy(restR); dl.quaternion.identity(); dr.quaternion.identity(); };
    reset();
    return {
      group: g, props: { dl, dr }, footprint: [1.4, 1.6], centre: V(0, 0, -0.3),
      colliders: [{ c: V(0, 0.4, zr), h: V(0.66, 0.4, 0.2) }],
      update(player) {
        for (const [side, d] of [['Left', dl], ['Right', dr]]) {
          gripPoint(player, side, g, d.position, -0.006);
          palmAcross(player, side, g, _a);
          d.quaternion.setFromUnitVectors(_x, _a);
        }
      },
      reset,
    };
  },

  // Standing barbell station (curls, upright rows): rubber platform + a vertical bar stand behind.
  barbellStand(L) {
    const m = mats(), g = new THREE.Group();
    const plat = box(1.3, 0.025, 1.2, m.rubber, 0.006); plat.position.set(0, 0.0125, 0.05); g.add(plat);
    const zr = -0.75;
    for (const s of [-1, 1]) {
      g.add(beam(V(s * 0.45, 0, zr), V(s * 0.45, 1.0, zr), 0.055, m.frame));
      g.add(beam(V(s * 0.45, 0.03, zr - 0.28), V(s * 0.45, 0.03, zr + 0.28), 0.06, m.frame));
      const hook = box(0.05, 0.05, 0.12, m.frameRed, 0.008); hook.position.set(s * 0.45, 0.78, zr + 0.075); g.add(hook);
    }
    const bar = barbell(1.5, [[0.11, 0.03], [0.09, 0.025]]); g.add(bar);
    const rest = V(0, 0.83, zr + 0.09);
    const reset = () => { bar.position.copy(rest); bar.quaternion.identity(); };
    reset();
    return {
      group: g, props: { bar }, footprint: [1.3, 1.4], centre: V(0, 0, -0.3),
      colliders: [{ c: V(0, 0.5, zr), h: V(0.5, 0.5, 0.15) }],
      update(player) { placeBarCentred(player, g, bar); },
      reset,
    };
  },

  // Low cable row: seat, foot plate in front, a pulley low at the front, cable to a V-handle at the hands.
  row(L) {
    const m = mats(), g = new THREE.Group();
    const seatY = L.seatTop, len = 1.6;
    // foot plate where his legs reach almost straight (knees ~20 degrees bent), the soles pressing on it (exercise.js feetOnPlate)
    const hj = L.hipJoint, reach = 0.93 * L.legLen, drop = 0.19;
    const push = V(0, -drop, Math.sqrt(reach * reach - drop * drop)).normalize();          // hip -> ankle
    const toe = V(0, Math.abs(push.z), Math.abs(push.y)).normalize().lerp(V(0, 0, 1), 0.15).normalize();   // toes up, a little forward
    const ankleC = V(0, hj.y, hj.z).addScaledVector(push, reach);
    const feet = { toe, push, Left: V(Math.abs(hj.x) * 1.4, ankleC.y, ankleC.z), Right: V(-Math.abs(hj.x) * 1.4, ankleC.y, ankleC.z) };
    const plateC = ankleC.clone().addScaledVector(push, L.ankleH + 0.015).addScaledVector(toe, 0.35 * L.footLen);
    const fz = plateC.z;
    const rail = box(0.12, 0.08, len, m.frame, 0.008); rail.position.set(0, 0.06, 0.25 + (fz - 0.4) * 0.5); g.add(rail);
    const seat = box(0.34, 0.07, 0.36, m.pad, 0.03); seat.position.set(0, seatY - 0.035, -0.02); g.add(seat);
    g.add(beam(V(0, 0.08, -0.02), V(0, seatY - 0.07, -0.02), 0.06, m.frame));
    const plateM = box(0.42, 0.26, 0.03, m.frameRed, 0.01); plateM.position.copy(plateC);
    plateM.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(1, 0, 0), toe, toe.clone().cross(V(1, 0, 0)).negate())); g.add(plateM);
    const lowEdge = plateC.clone().addScaledVector(toe, -0.12).addScaledVector(push, 0.03);
    g.add(beam(V(0, 0.08, lowEdge.z + 0.03), lowEdge, 0.05, m.frame));
    // tower with pulley + weight stack at the front
    const zt = fz + 0.42, py = L.handY - 0.02;
    for (const s of [-1, 1]) g.add(beam(V(s * 0.24, 0, zt + 0.12), V(s * 0.24, 1.9, zt + 0.12), 0.07, m.frame));
    g.add(beam(V(-0.24, 1.9, zt + 0.12), V(0.24, 1.9, zt + 0.12), 0.07, m.frame));
    for (let i = 0; i < 12; i++) { const st = box(0.3, 0.045, 0.14, m.stack, 0.004); st.position.set(0, 0.12 + i * 0.05, zt + 0.12); g.add(st); }
    const pulley = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.015, 8, 20), m.chrome); pulley.position.set(0, py, zt - 0.08); pulley.rotation.y = Math.PI / 2; g.add(pulley);
    g.add(beam(V(0, py - 0.05, zt - 0.08), V(0, py - 0.05, zt + 0.1), 0.04, m.frame));
    const handle = new THREE.Group();
    const hb = cyl(0.014, 0.16, m.knurl, 12); hb.rotation.z = Math.PI / 2; handle.add(hb);
    for (const s of [-1, 1]) { const arm = beam(V(s * 0.08, 0, 0), V(0, 0, 0.09), 0.018, m.chrome); handle.add(arm); }
    g.add(handle);
    const cable = cyl(0.004, 1, m.cable, 6); g.add(cable);
    const from = V(0, py, zt - 0.08);
    const place = (hp) => {
      handle.position.copy(hp);
      const to = hp.clone().add(V(0, 0, 0.09));
      const d = from.clone().sub(to); const l = d.length();
      cable.position.copy(to).addScaledVector(d, 0.5); cable.scale.set(1, l, 1);
      cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    };
    const reset = () => place(V(0, py - 0.02, zt - 0.2));
    reset();
    return {
      group: g, props: { handle }, footprint: [0.8, 2.2], centre: V(0, 0, 0.45), feet,
      colliders: [{ c: V(0, seatY / 2, -0.02), h: V(0.18, seatY / 2, 0.2) }, { c: V(0, 0.95, zt + 0.12), h: V(0.3, 0.95, 0.12) }, { c: V(0, plateC.y, fz), h: V(0.22, 0.16, 0.08) }],
      update(player) {
        const l = gripPoint(player, 'Left', g, new THREE.Vector3()), r = gripPoint(player, 'Right', g, new THREE.Vector3());
        place(l.add(r).multiplyScalar(0.5));
      },
      reset,
    };
  },

  // Plyo box for step-ups: wooden box under the feet at the top of the step.
  box(L) {
    const m = mats(), g = new THREE.Group();
    const top = Math.max(0.15, L.topToeY - 0.03);
    const b = box(0.6, top, 0.5, m.wood, 0.02); b.position.set(L.topHipsX, top / 2, L.topToeZ - 0.12); g.add(b);
    const pad = box(0.58, 0.012, 0.48, m.rubber, 0.004); pad.position.set(L.topHipsX, top + 0.006, L.topToeZ - 0.12); g.add(pad);
    const plat = box(1.2, 0.02, 1.4, m.rubber, 0.005); plat.position.set(0, 0.01, 0.1); g.add(plat);
    return {
      group: g, props: {}, footprint: [1.2, 1.4], centre: V(0, 0, 0),
      // no collider on the box: he stands on it only inside the exercise
      colliders: [],
      update() {}, reset() {},
    };
  },

  // Exercise mat (jumping jacks): a rubber mat with two foot marks.
  mat(L) {
    const m = mats(), g = new THREE.Group();
    const mat = box(1.2, 0.012, 1.4, new THREE.MeshStandardMaterial({ color: 0x2f6f5e, roughness: 0.9 }), 0.004); mat.position.set(0, 0.006, 0.05); g.add(mat);
    for (const s of [-1, 1]) { const f = box(0.12, 0.002, 0.24, new THREE.MeshStandardMaterial({ color: 0xd8e6df, roughness: 0.8 }), 0); f.position.set(s * 0.12, 0.013, 0.08); g.add(f); }
    return { group: g, props: {}, footprint: [1.2, 1.4], centre: V(0, 0, 0), colliders: [], update() {}, reset() {} };
  },

  // Upright exercise bike, sized from the seated pose: seat under the hips, crank in front-below,
  // handlebars ahead of the shoulders. Pedals/crank turn with bike.setCrank(angle).
  // Looks: curved main frame (a curved front mast + a curved seat tube on a ground spine), sculpted saddle on a
  // seat post with an adjustment knob, chrome flywheel in a vented fairing, pedals with straps, curved handlebar
  // with foam grips, a console with a lit screen, stabilisers with end caps and transport wheels.
  // Contact points are untouched: seat top = L.seatTop under L.hips, crank centre (0, L.crankY, L.crankZ),
  // pedal centres at x = +-0.11 on the crank, grips centred at (+-0.2, L.barY, L.barZ).
  // Draw calls: coat + shell + pad + chrome (static) + crank + 2 pedals + screen = 8.
  bike(L) {
    const g = new THREE.Group(), A = collector();
    const hz = L.hips.z, st = L.seatTop, cz = L.crankZ, cy = L.crankY, r = L.crankR, by = L.barY, bz = L.barZ;
    const zf = cz + 0.235, zr = hz - 0.265, fz = cz + 0.135, fy = cy - 0.015;       // stabiliser z's and the flywheel centre
    const taper = (a, b) => (t) => a + (b - a) * t;
    const PI = Math.PI;
    // ---- frame: ground spine + two stabilisers, curved front mast, curved seat tube
    A.pipe('coat', [0, 0.05, zr], [0, 0.05, zf], 0.026, 16);
    for (const [z, wd] of [[zr, 0.54], [zf, 0.62]]) {
      A.put(rbox(wd, 0.05, 0.07, 0.022), 'coat', { p: [0, 0.03, z] });
      for (const s of [-1, 1]) A.put(rbox(0.036, 0.056, 0.082, 0.016), 'shell', { p: [s * (wd / 2 + 0.01), 0.032, z] });          // rubber-look end caps
    }
    for (const s of [-1, 1]) {                                                                                                  // transport wheels
      A.put(new THREE.CylinderGeometry(0.034, 0.034, 0.02, 22), 'shell', { p: [s * 0.255, 0.034, zf + 0.05], r: [0, 0, PI / 2] });
      A.put(new THREE.CylinderGeometry(0.014, 0.014, 0.026, 14), 'chrome', { p: [s * 0.255, 0.034, zf + 0.05], r: [0, 0, PI / 2] });
    }
    A.put(tubeGeo([[0, 0.07, zf], [0, 0.30, zf + 0.035], [0, 0.62, zf + 0.045], [0, 0.92, bz + 0.06], [0, by - 0.035, bz + 0.035]], 0.03, { k: taper(1, 0.78), segs: 64 }), 'coat');
    A.put(tubeGeo([[0, 0.07, cz + 0.055], [0, 0.2, cz - 0.065], [0, 0.38, cz - 0.185], [0, 0.56, cz - 0.285], [0, 0.64, hz - 0.03]], 0.028, { k: taper(1, 0.9), segs: 56 }), 'coat');
    // ---- vented fairing round the flywheel and the crank, chrome flywheel inside
    const vents = [];
    for (let i = 0; i < 6; i++) { const a = (18 + i * 22) * PI / 180; vents.push(slotPoly(fz + Math.cos(a) * 0.113, fy + Math.sin(a) * 0.113, a, 0.058, 0.0075)); }
    A.put(extrudeOutline(hullShape([[fz, fy, 0.175], [cz, cy, 0.085]]), 0.09, 0.016, vents), 'shell', { r: [0, -PI / 2, 0] });
    A.pipe('coat', [0, 0.05, fz], [0, 0.15, fz], 0.022, 14);
    A.put(latheG([[0, -0.016], [0.118, -0.016], [0.134, -0.022], [0.15, -0.022], [0.153, -0.018], [0.153, 0.018], [0.15, 0.022], [0.134, 0.022], [0.118, 0.016], [0, 0.016]], 40), 'chrome', { p: [0, fy, fz], r: [0, 0, PI / 2] });
    for (const s of [-1, 1]) {
      A.put(new THREE.CylinderGeometry(0.05, 0.05, 0.008, 28), 'shell', { p: [s * 0.049, cy, cz], r: [0, 0, PI / 2] });      // axle covers
      A.put(new THREE.TorusGeometry(0.058, 0.0033, 8, 48), 'chrome', { p: [s * 0.0452, cy, cz], r: [0, PI / 2, 0] });            // chrome pin-stripes
      A.put(new THREE.TorusGeometry(0.152, 0.0033, 8, 72), 'chrome', { p: [s * 0.0452, fy, fz], r: [0, PI / 2, 0] });
    }
    // ---- sculpted saddle (leather / vinyl) on rails, clamp and seat post with an adjustment knob
    const SL = 0.275, sad = saddleGeo(SL, 0.1, 0.024, 0.052, 0.014, 22, 24), zBack = hz - 0.165;
    const y0 = st - sad.topAt((hz - zBack) / SL);                    // lifts the saddle so its top at the hips is exactly seatTop
    A.put(sad.geo, 'pad', { p: [0, y0, zBack] });
    A.put(saddleGeo(SL - 0.02, 0.086, 0.02, 0.036, 0, 14, 20).geo, 'shell', { p: [0, y0 - 0.014, zBack + 0.012] });          // plastic base under the cover
    for (const s of [-1, 1]) A.pipe('chrome', [s * 0.03, y0 - 0.037, zBack + 0.05], [s * 0.011, y0 - 0.037, zBack + 0.235], 0.0045, 8);
    const postY = y0 - 0.04, postTop = [0, postY, -0.243 - (postY - 0.6) * 0.5625];
    A.pipe('chrome', [0, 0.58, -0.2325], postTop, 0.0155, 14);
    A.put(rbox(0.05, 0.026, 0.07, 0.01), 'shell', { p: [0, postY - 0.004, postTop[2]] });
    A.pipe('shell', [0, 0.612, -0.2475], [0, 0.631, -0.2585], 0.035, 20);
    A.pipe('chrome', [0.025, 0.585, -0.234], [0.07, 0.585, -0.234], 0.008, 10);
    A.pipe('shell', [0.07, 0.585, -0.234], [0.093, 0.585, -0.234], 0.019, 18);
    // ---- curved handlebar: chrome bar swept back at the ends, foam grips centred at (+-0.2, barY, barZ)
    const barPts = [[-0.272, by, bz - 0.012], [-0.2, by, bz], [-0.14, by, bz + 0.006], [-0.07, by, bz + 0.015], [0, by, bz + 0.022], [0.07, by, bz + 0.015], [0.14, by, bz + 0.006], [0.2, by, bz], [0.272, by, bz - 0.012]];
    A.put(tubeGeo(barPts, 0.0115, { segs: 80, radial: 10 }), 'chrome');
    for (const s of [-1, 1]) A.put(tubeGeo([[s * 0.13, by, bz + 0.0065], [s * 0.2, by, bz], [s * 0.275, by, bz - 0.013]], 0.0195, { segs: 24, radial: 14 }), 'pad');
    A.pipe('coat', [0, by - 0.035, bz + 0.035], [0, by, bz + 0.022], 0.026, 14);
    A.put(rbox(0.07, 0.04, 0.05, 0.012), 'shell', { p: [0, by - 0.002, bz + 0.032] });
    // ---- console on the mast: tilted towards the rider's eyes, lit screen, three keys
    const con = new THREE.Matrix4().compose(new THREE.Vector3(0, by + 0.12, bz + 0.08), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.42, 0, 0)), new THREE.Vector3(1, 1, 1));
    A.put(extrudeOutline(rrShape(0.27, 0.15, 0.034), 0.05, 0.014), 'shell', { m: con });
    A.put(extrudeOutline(rrShape(0.2, 0.105, 0.03), 0.05, 0.014), 'shell', { m: con, p: [0, 0.004, 0.04] });                          // moulded back of the console
    A.put(rbox(0.075, 0.075, 0.06, 0.014), 'shell', { p: [0, by + 0.04, bz + 0.055] });
    for (const x of [-0.05, 0, 0.05]) A.put(new THREE.CylinderGeometry(0.011, 0.011, 0.006, 16), 'chrome', { m: con, p: [x, -0.058, -0.0265], r: [PI / 2, 0, 0] });
    for (const s of [-1, 1]) A.put(rbox(0.026, 0.018, 0.008, 0.004), 'chrome', { m: con, p: [s * 0.108, 0.012, -0.027] });         // side keys
    for (const k of A.keys()) g.add(A.mesh(k));
    const lcd = lcdKit('bike');
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.095), lcd.mat); scr.castShadow = false;
    scr.applyMatrix4(con.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, 0.014, -0.0263), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, PI, 0)), new THREE.Vector3(1, 1, 1)))); g.add(scr);
    // ---- crank (brushed arms + hub) and two pedals that stay level (counter-rotate in setCrank)
    const crank = new THREE.Group(); crank.position.set(0, cy, cz); g.add(crank);
    const C = collector();
    C.put(new THREE.CylinderGeometry(0.03, 0.03, 0.134, 26), 'brushed', { r: [0, 0, PI / 2] });
    for (const s of [-1, 1]) {
      C.put(extrudeOutline(hullShape([[0, 0, 0.02], [0, r, 0.0125]], 24), 0.014, 0.003), 'brushed', { p: [s * 0.06, 0, 0], r: [s > 0 ? 0 : PI, PI / 2, 0] });
      C.put(new THREE.CylinderGeometry(0.013, 0.013, 0.008, 18), 'brushed', { p: [s * 0.071, 0, 0], r: [0, 0, PI / 2] });
    }
    crank.add(C.mesh('brushed'));
    const pedals = [];
    for (const s of [1, -1]) {
      const P = collector();
      // where the sole really is (10.12, measured over the crank turn once cardio.js keeps the foot level): sole -0.8..+0.4 cm
      // from the spindle height, 2-4.5 cm outboard, its centre 1-5 cm behind the spindle
      const cx = s * 0.032, top = -0.008, zc = -0.03;
      P.put(rbox(0.11, 0.022, 0.17, 0.007), 'matte', { p: [cx, top - 0.011, zc] });
      for (const z of [-0.06, -0.03, 0, 0.03, 0.06]) P.put(rbox(0.098, 0.004, 0.007, 0), 'matte', { p: [cx, top + 0.0005, zc + z] });
      for (const x of [-1, 1]) P.put(rbox(0.007, 0.012, 0.16, 0.003, 2), 'matte', { p: [cx + x * 0.0515, top - 0.001, zc] });
      P.pipe('matte', [-s * 0.056, 0, 0], [-s * 0.034, 0, 0], 0.009, 12);                                                           // spindle stub out of the crank arm
      P.pipe('matte', [-s * 0.04, 0, 0], [cx - s * 0.03, top - 0.012, 0], 0.0085, 12);                                            // strut to the platform
      const arch = []; for (let i = 0; i <= 10; i++) { const a = PI * i / 10; arch.push([cx - Math.cos(a) * 0.05, top + 0.004 + Math.sin(a) * 0.05, 0]); }
      P.put(tubeGeo(arch, 0.0028, { segs: 20, radial: 6, caps: false }), 'matte', { p: [0, 0, zc + 0.05], s: [1, 1, 4.5] });       // toe strap
      const ped = new THREE.Group(); ped.add(P.mesh('matte')); ped.position.set(s * 0.11, s * r, 0); crank.add(ped); pedals.push(ped);
    }
    let lastA = null, winT = 0, winA = 0, rpm = 0, secs = 0, dist = 0;
    const paint = () => lcd.paint({ rpm, secs, dist });
    paint();
    return {
      group: g, props: { crank }, footprint: [0.7, 1.4], centre: V(0, 0, (L.hips.z + cz) / 2),
      colliders: [{ c: V(0, 0.5, (L.hips.z + cz) / 2), h: V(0.2, 0.5, 0.45) }],
      setCrank(a) {
        crank.rotation.x = a; for (const p of pedals) p.rotation.x = -a;
        const now = performance.now();                                    // screen numbers: turning speed over ~0.25 s windows of real time (cosmetic only)
        if (lastA === null) { lastA = a; winT = now; winA = 0; return; }
        winA += Math.abs(a - lastA); lastA = a;
        if (now - winT >= 250) {
          const dt = (now - winT) / 1000; rpm = Math.min(140, winA / (PI * 2) * 60 / dt);
          if (rpm > 2) { secs += dt; dist += rpm / 60 * dt * 3.2; }
          winT = now; winA = 0; paint();
        }
      },
      screen: scr, landmarks: L, update() {}, reset() { rpm = secs = dist = 0; lastA = null; paint(); },
    };
  },

  // Parallel bars (dips): two bars at the kid's hip height, either side of him, running along Z.
  dips(L) {
    const m = mats(), g = new THREE.Group();
    const H = L.barY, x = L.barX, len = 1.3;
    for (const s of [-1, 1]) {
      const bar = cyl(0.02, len, m.knurl, 14); bar.rotation.x = Math.PI / 2; bar.position.set(s * x, H, 0); g.add(bar);
      for (const z of [-len / 2 + 0.08, len / 2 - 0.08]) {
        g.add(beam(V(s * x, 0, z), V(s * x, H - 0.02, z), 0.06, m.frame));
        const foot = box(0.12, 0.05, 0.25, m.plastic, 0.01); foot.position.set(s * x, 0.025, z); g.add(foot);
      }
    }
    return {
      group: g, props: {}, footprint: [x * 2 + 0.3, len], centre: V(0, 0, 0),
      colliders: [-1, 1].map(s => ({ c: V(s * x, H / 2, 0), h: V(0.04, H / 2, len / 2) })),
      update() {}, reset() {},
    };
  },

  // Calf raise: a sturdy step to stand on, a wall bar at the left hand, a dumbbell in the right hand.
  calf(L) {
    const m = mats(), g = new THREE.Group();
    const top = L.stepTop;
    const step = box(0.6, top, 0.34, m.rubber, 0.02); step.position.set(0, top / 2, L.toeZ - 0.06); g.add(step);
    const hx = L.leftHand.x, hy = L.leftHand.y, hz = L.leftHand.z;
    g.add(beam(V(hx + 0.12, 0, hz - 0.05), V(hx + 0.12, hy + 0.25, hz - 0.05), 0.05, m.frame));
    g.add(tube(V(hx + 0.12, hy - 0.02, hz - 0.05), V(hx - 0.02, hy - 0.02, hz - 0.05), 0.016, m.chrome));
    const d = dumbbell(0.21, 0.042); g.add(d);
    const rest = V(0.35, 0.05, L.toeZ - 0.06);
    const reset = () => { d.position.copy(rest); d.quaternion.identity(); };
    reset();
    return {
      group: g, props: { d }, footprint: [1.0, 1.0], centre: V(0, 0, 0),
      colliders: [{ c: V(0, top / 2, L.toeZ - 0.06), h: V(0.3, top / 2, 0.17) }, { c: V(hx + 0.12, 0.7, hz - 0.05), h: V(0.04, 0.7, 0.04) }],
      update(player) {
        gripPoint(player, 'Right', g, d.position, -0.006);
        palmAcross(player, 'Right', g, _a); d.quaternion.setFromUnitVectors(_x, _a);
      },
      reset,
    };
  },

  // Pec deck: seat + backrest, two arms that swing around vertical pivots behind the shoulders.
  pecdeck(L) {
    const m = mats(), g = new THREE.Group();
    const seatY = L.seatTop;
    const seat = box(0.36, 0.08, 0.36, m.pad, 0.035); seat.position.set(0, seatY - 0.04, 0.02); g.add(seat);
    const back = box(0.34, 0.62, 0.08, m.pad, 0.035); back.position.set(0, seatY + 0.36, L.backZ - 0.04); g.add(back);
    g.add(beam(V(0, 0, 0.02), V(0, seatY - 0.08, 0.02), 0.07, m.frame));
    g.add(beam(V(0, 0.03, -0.35), V(0, 0.03, 0.35), 0.07, m.frame));
    g.add(beam(V(0, seatY - 0.06, L.backZ - 0.1), V(0, seatY + 0.66, L.backZ - 0.1), 0.06, m.frame));
    // main tower behind with the weight stack
    const zt = L.backZ - 0.42, H = L.pivotY + 0.25;
    for (const s of [-1, 1]) g.add(beam(V(s * 0.24, 0, zt), V(s * 0.24, H, zt), 0.07, m.frame));
    g.add(beam(V(-0.24, H, zt), V(0.24, H, zt), 0.07, m.frame));
    g.add(beam(V(0, H, zt), V(0, H, L.backZ - 0.08), 0.07, m.frame));
    g.add(beam(V(0, 0.03, zt - 0.25), V(0, 0.03, 0.35), 0.07, m.frame));
    for (let i = 0; i < 12; i++) { const s = box(0.3, 0.045, 0.14, m.stack, 0.004); s.position.set(0, 0.12 + i * 0.05, zt); g.add(s); }
    for (const s of [-1, 1]) { const rod = cyl(0.009, 0.75, m.chrome); rod.position.set(s * 0.1, 0.45, zt); g.add(rod); }
    // pivots + arms
    const arms = {};
    for (const [side, s] of [['Left', 1], ['Right', -1]]) {
      const pv = V(s * L.pivotX, L.pivotY, L.pivotZ);
      const hub = cyl(0.035, 0.08, m.chrome); hub.position.copy(pv); hub.userData.joint = true; g.add(hub);
      g.add(beam(V(s * L.pivotX, H, L.pivotZ), V(s * L.pivotX, L.pivotY + 0.04, L.pivotZ), 0.05, m.frame));
      const arm = new THREE.Group(); g.add(arm);
      arms[side] = { arm, pv };
    }
    g.add(beam(V(-L.pivotX, H, L.pivotZ), V(L.pivotX, H, L.pivotZ), 0.05, m.frame));
    const armMeshes = {};
    for (const side of ['Left', 'Right']) {
      const a = arms[side];
      // arm geometry is rebuilt as transforms each frame: horizontal beam + vertical handle
      const b = box(0.045, 0.045, 1, m.frame, 0.006); a.arm.add(b);
      const h = cyl(0.016, 0.2, m.rubber, 14); a.arm.add(h);
      const down = box(0.04, 1, 0.04, m.frame, 0.006); a.arm.add(down);
      armMeshes[side] = { b, h, down };
    }
    const restAngle = { Left: 0.95, Right: -0.95 };
    function place(side, hp) {
      const { pv } = arms[side], { b, h, down } = armMeshes[side];
      // handle (vertical) at the grip; beam from the pivot level out to above the handle
      const top = V(hp.x, pv.y, hp.z);
      const len = top.distanceTo(pv);
      b.position.copy(pv).add(top).multiplyScalar(0.5);
      b.scale.set(1, 1, Math.max(0.05, len));
      b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _a.subVectors(top, pv).normalize());
      const hy0 = hp.y - 0.11, hy1 = pv.y;
      down.position.set(top.x, (hy0 + 0.2 + hy1) / 2, top.z); down.scale.set(1, Math.max(0.02, hy1 - hy0 - 0.2), 1);
      h.position.copy(hp); h.position.y = hp.y;
    }
    const restPos = side => {
      const { pv } = arms[side]; const a = restAngle[side], r = 0.5;
      return V(pv.x + Math.sin(a) * r, L.handY, pv.z + Math.cos(a) * r);
    };
    const reset = () => { place('Left', restPos('Left')); place('Right', restPos('Right')); };
    reset();
    return {
      group: g, props: arms, footprint: [1.4, 1.5], centre: V(0, 0, -0.2),
      colliders: [{ c: V(0, seatY / 2, 0.02), h: V(0.2, seatY / 2, 0.2) }, { c: V(0, 0.8, zt), h: V(0.3, 0.8, 0.12) }, { c: V(0, 0.6, L.backZ - 0.06), h: V(0.18, 0.6, 0.08) }],
      update(player) {
        for (const side of ['Left', 'Right']) place(side, gripPoint(player, side, g, new THREE.Vector3()));
      },
      reset,
    };
  },

  // Treadmill: the belt scrolls at the running speed; Ido runs in place on it.
  // Looks: sculpted motor hood with vent slots, aluminium side rails with a dark ribbed step strip, a belt with a fine
  // rubber knurl and visible rear roller, curved uprights and handrails, a tilted console with a lit screen (speed / time
  // digits, no brand), heart-rate grip plates, safety-key slot with the red key, cup holder, rubber feet, transport wheels.
  // Contact points are untouched: deck top deckY = 0.16, the belt plane, handrails at y 0.82 x = +-(w/2 - 0.02).
  // Draw calls: shell + brushed + coat + matte + frameRed (static) + belt + screen = 7.
  treadmill(L) {
    const g = new THREE.Group(), A = collector();
    const deckY = 0.16, len = 1.75, w = 0.62, zc = 0.05, PI = Math.PI;
    const rx = w / 2 - 0.02;                                                       // handrail x = 0.29
    // ---- body: plastic skirt, deck plate, aluminium side rails + dark ribbed step strips, rear roller, feet
    A.put(rbox(0.72, 0.085, 1.70, 0.025), 'shell', { p: [0, 0.0575, zc - 0.01] });
    A.put(rbox(0.57, 0.06, 1.66, 0.01), 'shell', { p: [0, 0.13, zc] });
    for (const s of [-1, 1]) {
      A.put(rbox(0.085, 0.075, 1.66, 0.02), 'brushed', { p: [s * 0.3255, 0.1375, zc - 0.02], along: 2 });
      A.put(rbox(0.058, 0.004, 1.5, 0), 'matte', { p: [s * 0.325, 0.1765, zc - 0.02] });
      for (let z = -0.7; z <= 0.7001; z += 0.034) A.put(rbox(0.054, 0.004, 0.012, 0), 'matte', { p: [s * 0.325, 0.1805, z + zc - 0.02] });
      A.put(new THREE.CylinderGeometry(0.026, 0.026, 0.03, 16), 'matte', { p: [s * 0.30, 0.012, zc - 0.77] });                 // rear feet
      A.put(new THREE.CylinderGeometry(0.026, 0.026, 0.03, 16), 'matte', { p: [s * 0.30, 0.012, zc + 0.72] });                 // front feet
      // transport wheels: tyre + hub on the outside of the skirt, just in front of the hood
      A.put(new THREE.CylinderGeometry(0.045, 0.045, 0.024, 24), 'matte', { p: [s * 0.372, 0.045, 0.76], r: [0, 0, PI / 2] });
      A.put(new THREE.CylinderGeometry(0.024, 0.024, 0.028, 16), 'brushed', { p: [s * 0.372, 0.045, 0.76], r: [0, 0, PI / 2] });
    }
    A.put(new THREE.CylinderGeometry(0.032, 0.032, 0.56, 24), 'matte', { p: [0, 0.13, zc - 0.815], r: [0, 0, PI / 2] });            // rear roller (the belt wraps round it)
    // ---- motor hood (smooth side profile extruded across, rounded edges) + vent slots + blank logo plate
    const hood = splineShape([[0.805, 0.03], [0.805, 0.17], [0.83, 0.27], [0.885, 0.335], [0.945, 0.35], [0.985, 0.30], [0.99, 0.15], [0.99, 0.03]], 80);
    A.put(extrudeOutline(hood, 0.72, 0.03), 'shell', { r: [0, -PI / 2, 0] });
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) A.put(rbox(0.006, 0.085, 0.012, 0), 'matte', { p: [s * 0.3607, 0.15, 0.845 + i * 0.022] });
    for (let i = 0; i < 6; i++) A.put(rbox(0.3, 0.008, 0.006, 0), 'matte', { p: [0, 0.07 + i * 0.026, 0.9915] });
    A.put(rbox(0.15, 0.04, 0.005, 0.002), 'brushed', { p: [0, 0.285, 0.9905] });
    // ---- curved uprights + handrails (handrail straight part at y 0.82, z 0.30 .. 0.655) + rubber grips + pulse plates
    for (const s of [-1, 1]) {
      const up = [[0.30, 0.30, 0.845], [0.297, 0.50, 0.805], [0.292, 0.70, 0.735], [rx, 0.82, 0.655], [rx, 0.93, 0.612], [rx, 1.02, 0.60]].map(p => [s * p[0], p[1], p[2]]);
      A.put(tubeGeo(up, 0.024, { k: t => 1 - 0.1 * t, segs: 60 }), 'coat');
      const rail = [[rx, 0.82, 0.655], [rx, 0.82, 0.56], [rx, 0.82, 0.42], [rx, 0.82, 0.30], [rx, 0.806, 0.255], [rx, 0.778, 0.23]].map(p => [s * p[0], p[1], p[2]]);
      A.put(tubeGeo(rail, 0.018, { segs: 40 }), 'coat');
      A.pipe('matte', [s * rx, 0.82, 0.335], [s * rx, 0.82, 0.575], 0.0255, 18);                                                   // rubber grip
      A.pipe('brushed', [s * rx, 0.82, 0.597], [s * rx, 0.82, 0.646], 0.0205, 16);                                                  // heart-rate plate
    }
    // ---- console: tilted towards the runner, lit screen, buttons, safety-key slot + red key, cup holder
    const con = new THREE.Matrix4().compose(new THREE.Vector3(0, 1.03, 0.60), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.45, 0, 0)), new THREE.Vector3(1, 1, 1));
    A.put(extrudeOutline(rrShape(0.70, 0.19, 0.05), 0.07, 0.016), 'shell', { m: con });
    A.put(rbox(0.5, 0.012, 0.075, 0.005), 'brushed', { m: con, p: [0, 0.098, -0.004] });                                              // trim strip on the top edge
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      A.put(new THREE.CylinderGeometry(0.0125, 0.0125, 0.007, 16), 'matte', { m: con, p: [s * (0.215 + i * 0.043), 0.028 - j * 0.045, -0.0385], r: [PI / 2, 0, 0] });
    }
    A.put(rbox(0.058, 0.014, 0.01, 0.004), 'matte', { m: con, p: [0, -0.07, -0.0385] });                                                // key slot
    A.put(rbox(0.04, 0.026, 0.008, 0.004), 'frameRed', { m: con, p: [0, -0.067, -0.045] });                                             // safety key
    A.put(rbox(0.1, 0.012, 0.11, 0.005), 'shell', { m: con, p: [0.275, 0.08, -0.088] });                                                // cup holder tray
    A.put(new THREE.TorusGeometry(0.033, 0.004, 8, 28), 'brushed', { m: con, p: [0.275, 0.088, -0.088], r: [PI / 2, 0, 0] });
    A.put(new THREE.CylinderGeometry(0.03, 0.03, 0.003, 24), 'matte', { m: con, p: [0.275, 0.0875, -0.088] });
    for (const k of A.keys()) g.add(A.mesh(k));
    const lcd = lcdKit('treadmill');
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.18), lcd.mat); scr.castShadow = false;
    scr.applyMatrix4(con.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, 0.0, -0.0362), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, PI, 0)), new THREE.Vector3(1, 1, 1)))); g.add(scr);
    // ---- the belt: scrolls by moving the textures
    const bt = beltTextures();
    const beltMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, map: bt.map, normalMap: bt.nor, normalScale: new THREE.Vector2(0.8, 0.8) });
    const belt = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.06, len - 0.12), beltMat);
    belt.rotation.x = -PI / 2; belt.position.set(0, deckY + 0.002, zc); belt.receiveShadow = true; g.add(belt);
    let off = 0, secs = 0, dist = 0, shown = -9, spd = 0;
    const paint = () => lcd.paint({ speed: spd, secs, dist });
    paint();
    return {
      group: g, props: { belt }, footprint: [0.8, 1.9], centre: V(0, 0, zc), deckY,
      colliders: [{ c: V(0, deckY / 2, zc), h: V(w / 2 + 0.07, deckY / 2, len / 2) }, { c: V(0, 0.9, zc + len / 2 - 0.3), h: V(w / 2 + 0.05, 0.12, 0.12) }],
      scroll(speed, dt) {
        off = (off - speed * dt / (len - 0.12)) % 1; bt.map.offset.y = off; bt.nor.offset.y = off;          // the belt surface runs backwards (towards -z) under the runner's feet
        spd = speed; if (speed > 0.05) { secs += dt; dist += speed * dt; }
        if (Math.abs(secs - shown) > 0.2 || (speed === 0 && shown !== secs)) { shown = secs; paint(); }
      },
      update() {}, reset() { secs = dist = spd = 0; shown = -9; paint(); },
      screen: scr,
    };
  },

  // Pull-up bar in the yard: two posts and a bar. The kid stands under it; the bar is above reach.
  pullup(L) {
    const m = mats(), g = new THREE.Group();
    const H = L.barY, half = 0.62;
    for (const s of [-1, 1]) {
      g.add(beam(V(s * half, 0, 0), V(s * half, H + 0.12, 0), 0.08, m.frame));
      const foot = box(0.2, 0.06, 0.2, m.plastic, 0.01); foot.position.set(s * half, 0.03, 0); g.add(foot);
      g.add(beam(V(s * half, 0.02, -0.45), V(s * half, H * 0.55, 0), 0.05, m.frame));
      g.add(beam(V(s * half, 0.02, 0.45), V(s * half, H * 0.55, 0), 0.05, m.frame));
    }
    const bar = cyl(0.016, half * 2 + 0.1, m.knurl, 18); bar.rotation.z = Math.PI / 2; bar.position.set(0, H, 0); g.add(bar);
    return {
      group: g, props: { bar }, footprint: [1.5, 1.2], centre: V(0, 0, 0),
      colliders: [{ c: V(half, H / 2, 0), h: V(0.06, H / 2, 0.06) }, { c: V(-half, H / 2, 0), h: V(0.06, H / 2, 0.06) }],
      update() {}, reset() {},
    };
  },
};

// Level look (he asked: "every upgrade must look more luxurious"). Every shared material can be swapped per level:
// 1 = basic home gym (black powder coat, cast-iron plates, black vinyl), 2 = commercial gym (gloss blue steel, rubber
// bumper plates with red rims, new vinyl, gloss covers), 3 = luxury (champagne-gold steel, polished chrome plates,
// cognac leather, brushed aluminium covers, walnut).
let LEVEL_MATS = null;
function levelMats() {
  if (LEVEL_MATS) return LEVEL_MATS;
  const M = mats(), S = (o) => new THREE.MeshStandardMaterial(o);
  const padAs = (color, rough) => { const m = M.pad.clone(); m.color.set(color); m.roughness = rough; return m; };
  LEVEL_MATS = {
    1: {},
    2: {
      frame: S({ color: 0x1c3f73, metalness: 0.6, roughness: 0.3 }), frameRed: S({ color: 0xa01c1c, metalness: 0.5, roughness: 0.3 }),
      plate: S({ color: 0x17181a, roughness: 0.92 }), plateRim: S({ color: 0xb3261e, roughness: 0.55 }),
      pad: padAs(0x121316, 0.5), plastic: S({ color: 0x111214, roughness: 0.22, metalness: 0.2 }),
      stack: S({ color: 0x5a5d63, metalness: 0.9, roughness: 0.22 }),
    },
    3: {
      frame: S({ color: 0xc8902a, metalness: 1, roughness: 0.2 }), frameRed: S({ color: 0xd9dcdf, metalness: 1, roughness: 0.12 }),
      plate: S({ color: 0xd4d7da, metalness: 1, roughness: 0.13 }), plateRim: S({ color: 0xb8892b, metalness: 1, roughness: 0.22 }),
      pad: padAs(0x7a4524, 0.6), plastic: S({ color: 0xb8bcc2, metalness: 0.9, roughness: 0.32 }),
      stack: S({ color: 0xe0e3e6, metalness: 1, roughness: 0.1 }), rubber: S({ color: 0x3a2516, roughness: 0.7 }),
      wood: S({ color: 0x5a3a22, roughness: 0.35 }), cable: S({ color: 0x2a2014, roughness: 0.45, metalness: 0.3 }),
    },
  };
  const cl = cardioLevels(M); Object.assign(LEVEL_MATS[2], cl[2]); Object.assign(LEVEL_MATS[3], cl[3]);
  return LEVEL_MATS;
}
let MAT_KEY = null;
const matKey = (m) => (MAT_KEY ||= new Map(Object.entries(mats()).map(([k, v]) => [v, k]))).get(m);

// One mesh per material for everything that never moves (props and anything parented under them
// stay separate). A machine goes from ~40 draw calls to ~6.
function mergeStatic(mc) {
  const moving = new Set();
  for (const p of Object.values(mc.props || {})) {
    const objs = p && p.isObject3D ? [p] : Object.values(p || {}).flatMap(v => (v && v.isObject3D ? [v] : Object.values(v || {}).filter(x => x && x.isObject3D)));
    for (const o of objs) o.traverse(x => moving.add(x));
  }
  if (mc.screen) mc.screen.traverse(x => moving.add(x));
  const g = mc.group; g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
  const byMat = new Map(), victims = [];
  g.traverse(o => {
    if (!o.isMesh || moving.has(o) || Array.isArray(o.material) || o.geometry.morphAttributes?.position) return;
    // skip anything whose parent chain hits a moving object
    for (let p = o.parent; p && p !== g; p = p.parent) if (moving.has(p)) return;
    let carries = false; o.traverse(c => { if (c !== o && (moving.has(c) || c.isMesh)) carries = true; });
    if (carries) return;                                    // e.g. the treadmill console holds the screen
    const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    if (!geo.attributes.uv) return;
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    (byMat.get(o.material) || byMat.set(o.material, []).get(o.material)).push(geo);
    victims.push(o);
  });
  // keep every static part's box (machine-local) for the prop collision check (tools/props-qa.js)
  mc.solids = victims.filter(o => !o.userData.joint).map(o => {
    o.geometry.computeBoundingBox();
    const toLocal = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    return { inv: toLocal.clone().invert(), box: o.geometry.boundingBox.clone() };
  });
  for (const o of victims) { o.parent.remove(o); o.geometry.dispose(); }
  for (const [mat, geos] of byMat) {
    const merged = mergeGeometries(geos, false);
    geos.forEach(x => x.dispose());
    if (!merged) continue;
    const m = new THREE.Mesh(merged, mat); m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
}

// Build a machine at a slot. landmarks from exercise.measureClip(). Adds static colliders.
export function createMachine(type, landmarks, slot, phys) {
  const mc = BUILDERS[type](landmarks);
  mc.type = type;
  mergeStatic(mc);
  mc.setLevel = (n) => {
    const L = levelMats()[n] || {};
    mc.group.traverse(o => {
      if (!o.isMesh || Array.isArray(o.material)) return;
      const base = o.userData.baseMat || (o.userData.baseMat = o.material), k = matKey(base);
      o.material = (k && L[k]) || base;
    });
  };
  mc.dispose = (scene, phys2) => {
    scene.remove(mc.group);
    for (const c of mc.physColliders) phys2.remove(c);
    mc.group.traverse(o => { if (o.isMesh) o.geometry.dispose(); });   // materials are shared: never disposed here
  };
  mc.group.position.copy(slot.pos);
  mc.group.rotation.y = slot.rotY;
  mc.group.updateMatrixWorld(true);
  mc.physColliders = [];
  if (phys) for (const c of mc.colliders) {
    const wc = c.c.clone().applyMatrix4(mc.group.matrixWorld);
    mc.physColliders.push(phys.addBox([wc.x, wc.y, wc.z], [c.h.x, c.h.y, c.h.z], slot.rotY, 'machine'));
  }
  mc.group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return mc;
}
