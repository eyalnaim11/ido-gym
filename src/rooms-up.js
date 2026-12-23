// Furniture of the villa's second floor (Ido's room, hall, balcony) and of the ground-floor guest room (stage 6: home cinema).
// Everything on a wall is built in a local frame (b.push): +z = out of the wall into the room, x = along the wall.
import { THREE, Builder, addMirror, makeCapture, rod, villaMats, FL, CEIL, FU, CU, W1X, IX1, IZ0, HZ, VX, V3, PS, order, rng32 } from './housekit.js';

const W = Math.PI / 2, E = -Math.PI / 2;                                  // wall frames: west wall looks east (ry = W), east wall looks west (ry = E)
const G = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const WARM = G(0xffd2a0, 1.5), COOL = G(0xa9d4ff, 1.6), WHITE = G(0xfff3e2, 1.7), BLUE = G(0x2f7dff, 1.9), AMBER = G(0xff9a3c, 1.6), CYAN = G(0x2fd6ff, 1.5);
const T4 = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

// ------------------------------------------------------------------ materials: one vertex-coloured material per kind of surface keeps the draw calls low
function roomMats(b, S, lvl) {
  b.mat('ao', { basic: true });
  b.mat('walnut', { tex: 'natural_walnut_veneer', tile: [1.3, 1.3], color: lvl >= 6 ? [0.62, 0.45, 0.34] : lvl >= 5 ? [0.8, 0.58, 0.43] : [1.05, 0.78, 0.58], rough: 0.55, noRough: true, env: 'int', normal: 0.5 });
  b.mat('vc', { vcol: true, rough: 0.62, env: 'int' });
  b.mat('fab', { tex: 'fabric_pattern_07', noMap: true, noRough: true, tile: [0.45, 0.45], vcol: true, rough: 0.98, env: 'int', normal: 1.1, side: THREE.DoubleSide });
  b.mat('alu', { color: 0x17181b, metal: 0.55, rough: 0.42, env: 'int', cast: false });
  const basic = (key, o) => { const m = new THREE.MeshBasicMaterial(o); m.userData = { tile: [1, 1], cast: false, receive: false }; b.mats[key] = m; b.owned.push(m); return m; };
  basic('glow', { vertexColors: true });
  basic('halo', { vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  b.basic = basic;
}
const nightOf = (b) => (on) => { b.mats.glow.color.setScalar(on ? 1.15 : 1); b.mats.halo.color.setScalar(on ? 1 : 0.55); if (b.mats.scr) b.mats.scr.color.setScalar(on ? 0.8 : 1.15); if (b.mats.shade) b.mats.shade.emissiveIntensity = on ? 1.5 : 0.75; };

// steady fill light for a dark room that gets no real lamp (the game lights only the most important rooms): surfaces give back a bit of their own colour
function selfLit(m, k) { m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * ' + k.toFixed(3) + ';'); }; m.customProgramCacheKey = () => 'selfLit' + k; }
// light spilling from a line p0-p1 over a surface, along unit direction d for `depth` metres (additive, soft ends)
function halo(b, p0, p1, d, depth, col, k = 0.35, ends = 0.12) {
  const a = V3(...p0), c = V3(...p1), t = c.clone().sub(a).normalize(), D = V3(...d), pos = [], co = [], idx = [];
  const S = [[a.clone().addScaledVector(t, -ends), 0], [a, 1], [c, 1], [c.clone().addScaledVector(t, ends), 0]], F = [[0, 1], [0.12, 0.62], [0.35, 0.27], [0.65, 0.08], [1, 0]];
  for (const [p, i] of S) for (const [f, j] of F) { const q = p.clone().addScaledVector(D, f * depth), v = i * j * k; pos.push(q.x, q.y, q.z); co.push(col.r * v, col.g * v, col.b * v); }
  const n = F.length; for (let i = 0; i < 3; i++) for (let j = 0; j < n - 1; j++) { const o = i * n + j; idx.push(o, o + 1, o + n, o + 1, o + n + 1, o + n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(co, 3)); g.setIndex(idx); g.computeVertexNormals();
  b.add('halo', g, { uv: 'keep' });
}
// round pool of light
function pool(b, x, y, z, r, col, k = 0.3, rx = -Math.PI / 2, sy = 1) {
  const g = new THREE.CircleGeometry(1, 28, 0), pos = g.attributes.position, seg = [0, 0.3, 0.6, 1], P = [], C = [], I = []; void pos;
  const f = [1, 0.5, 0.15, 0]; for (let j = 0; j < 4; j++) for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI * 2; P.push(Math.cos(a) * seg[j] * r, Math.sin(a) * seg[j] * r * sy, 0); C.push(col.r * f[j] * k, col.g * f[j] * k, col.b * f[j] * k); if (j < 3 && i < 24) { const o = j * 25 + i; I.push(o, o + 25, o + 1, o + 1, o + 25, o + 26); } }
  g.dispose(); const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); q.setIndex(I); q.computeVertexNormals();
  b.add('halo', q, { m: T4(x, y, z).multiply(new THREE.Matrix4().makeRotationX(rx)), uv: 'keep' });
}

// ------------------------------------------------------------------ soft things
// stuffed cushion, stands on its lower edge at (x, y0, z), leans back by rx
function pillow(b, x, y0, z, w, h, t, color, o = {}) {
  const m = T4(x, y0 + h / 2 * Math.cos(o.rx || 0), z).multiply(new THREE.Matrix4().makeRotationY(o.ry || 0)).multiply(new THREE.Matrix4().makeRotationX(o.rx || 0)).multiply(new THREE.Matrix4().makeRotationZ(o.rz || 0));
  for (const s of [1, -1]) {
    const g = new THREE.PlaneGeometry(w, h, 14, 14), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / w * 2, v = p.getY(i) / h * 2, e = Math.pow(Math.max(0, (1 - u * u) * (1 - v * v)), 0.42), cr = 0.006 * Math.sin(u * 5 + v * 3 + x * 7) * e;
      p.setXYZ(i, p.getX(i) * (1 - 0.07 * (1 - v * v) * Math.abs(u) ** 3), p.getY(i) * (1 - 0.07 * (1 - u * u) * Math.abs(v) ** 3), s * (t / 2 * e + 0.004 + cr));
    }
    g.computeVertexNormals(); if (s < 0) { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); const ix = g.index; for (let i = 0; i < ix.count; i += 3) { const q = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, q); } }
    b.add(o.key || 'fab', g, { m, color });
  }
}
// cloth lying over a box of half width hw between z0 and z1 (top at y): falls over both sides (and the foot when foot > 0), small wrinkles
function cloth(b, hw, z0, z1, y, drop, foot, color) {
  const r = 0.05, a1 = hw - r + r * Math.PI / 2 + drop, nx = 44, L = z1 - z0 + (foot ? foot + r * 0.57 : 0), nz = Math.max(4, Math.round(L / 0.07)), amp = 0.012;
  const edge = (t, h) => { const e = Math.abs(t) - (h - r), s = Math.sign(t); if (e <= 0) return [t, 0]; if (e < r * Math.PI / 2) { const a = e / r; return [s * (h - r + r * Math.sin(a)), -r * (1 - Math.cos(a))]; } return [s * h, -r - (e - r * Math.PI / 2)]; };
  const g = new THREE.PlaneGeometry(1, 1, nx, nz), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i) * 2 * a1, c = (0.5 - p.getY(i)) * L; let [x, dy] = edge(a, hw), z = z0 + c, dz = 0;
    if (foot) { const q = edge(z - (z0 + z1) / 2, (z1 - z0) / 2); if (z > (z0 + z1) / 2) { z = (z0 + z1) / 2 + q[0]; dz = q[1]; } }
    const C = z0 + c, wr = 0.012 * (Math.sin(a * 6 + C * 3.1) * Math.sin(C * 5.3 - a * 2.2 + 1) + 0.5 * Math.sin(a * 13 - C * 9)), sx = Math.min(1, -dy / 0.15), sz = Math.min(1, -dz / 0.15);
    x += Math.sign(x) * sx * (0.012 + 0.012 * Math.sin(C * 19)); z += sz * (0.012 + 0.012 * Math.sin(a * 17));
    p.setXYZ(i, x, y + Math.min(dy, dz) + (1 - Math.max(sx, sz)) * wr + amp, z);
  }
  g.computeVertexNormals(); b.add('fab', g, { color });
}
// pleated curtain in the local x/y plane
function pleats(b, xa, xb, y0, y1, z, seed, color, key = 'fab') {
  const w = xb - xa, h = y1 - y0, nx = Math.max(16, Math.round(w / 0.014)), ny = 6, g = new THREE.PlaneGeometry(w, h, nx, ny), p = g.attributes.position, per = 0.105, n = Math.max(2, Math.round(w / per));
  for (let i = 0; i < p.count; i++) { const u = p.getX(i) / w + 0.5, v = p.getY(i) / h + 0.5, s = Math.sin(u * n * Math.PI * 2 + seed); p.setZ(i, (0.034 + 0.012 * (1 - v)) * Math.sign(s) * Math.pow(Math.abs(s), 0.8) + 0.006 * Math.sin(v * 5 + u * 9 + seed)); }
  g.computeVertexNormals(); b.add(key, g, { m: T4((xa + xb) / 2, (y0 + y1) / 2, z), color });
}
// flat rug: printed top on a thin dark-edged mat; uv from an atlas
function rug(b, x, y, z, w, d, uv, edge = 0x3b3f47) { b.box('vc', x, y, z, w, 0.012, d, { color: edge, r: 0.005 }); b.quad('art', x, y + 0.0165, z, w - 0.03, d - 0.03, { rx: -Math.PI / 2, uvRect: uv }); }
function books(b, x0, x1, y, z, rnd, d = 0.17, hmax = 0.26) {               // a row of books, some leaning, a flat pile at the end
  const cols = [0x26415f, 0xa8432f, 0xc9a24a, 0x35604c, 0xd9d2c4, 0x5b3d63, 0x2a2d33, 0xe9e4da, 0x7c4a30]; let x = x0;
  while (x < x1 - 0.05) { const w = 0.022 + rnd() * 0.026, h = hmax * (0.68 + rnd() * 0.32); b.box('vc', x + w / 2, y, z, w, h, d * (0.85 + rnd() * 0.15), { color: cols[Math.floor(rnd() * cols.length)] }); x += w + 0.002; if (rnd() < 0.06) x += 0.05; }
}
function bookPile(b, x, y, z, n, rnd, w = 0.24) { const cols = [0xe9e4da, 0x2a2d33, 0xa8432f, 0x26415f, 0xc9a24a]; for (let i = 0; i < n; i++) { const h = 0.022 + rnd() * 0.018; b.box('vc', x, y, z, w - i * 0.018, h, 0.17 - i * 0.008, { color: cols[(i + Math.floor(rnd() * 5)) % 5], ry: (rnd() - 0.5) * 0.3 }); y += h + 0.001; } return y; }

// ------------------------------------------------------------------ joinery
// vertical slats on dark felt. local wall frame
function slats(b, x0, x1, y0, y1, key = 'walnut', felt = 0x191b1f, pitch = 0.078) {
  b.box('fab', (x0 + x1) / 2, y0, 0.011, x1 - x0, y1 - y0, 0.016, { color: felt });
  const n = Math.round((x1 - x0) / pitch), p = (x1 - x0) / n; for (let i = 0; i < n; i++) b.box(key, x0 + (i + 0.5) * p, y0, 0.032, p * 0.6, y1 - y0, 0.026, { rot: true });
}
// lowered plaster frame with a light line inside; sides from 'nsew'
function cove(b, x0, x1, z0, z1, yc, w, col, sides = 'nwe', k = 0.42) {
  const h = 0.1, y = yc - h, c = 0xf4f2ec, zs = sides.includes('s') ? z1 - w : z1, zn = sides.includes('n') ? z0 + w : z0, xc = (x0 + x1) / 2, zc = (zn + zs) / 2;
  const Y = yc - 0.004, yl = yc - 0.035;
  if (sides.includes('n')) { b.box('vc', xc, y, z0 + w / 2, x1 - x0, h - 0.002, w, { color: c }); b.box('glow', xc, yl, z0 + w + 0.006, x1 - x0 - 2 * w, 0.016, 0.01, { color: col }); halo(b, [x0 + w, Y, z0 + w], [x1 - w, Y, z0 + w], [0, 0, 1], 0.75, col, k, 0); }
  if (sides.includes('s')) { b.box('vc', xc, y, z1 - w / 2, x1 - x0, h - 0.002, w, { color: c }); b.box('glow', xc, yl, z1 - w - 0.006, x1 - x0 - 2 * w, 0.016, 0.01, { color: col }); halo(b, [x0 + w, Y, z1 - w], [x1 - w, Y, z1 - w], [0, 0, -1], 0.75, col, k, 0); }
  for (const [s, x, d] of [['w', x0, 1], ['e', x1, -1]]) if (sides.includes(s)) { b.box('vc', x + d * w / 2, y, zc, w, h - 0.002, zs - zn, { color: c }); b.box('glow', x + d * (w + 0.006), yl, zc, 0.01, 0.016, zs - zn, { color: col }); halo(b, [x + d * w, Y, zn], [x + d * w, Y, zs], [d, 0, 0], 0.75, col, k, 0); }
}
const down = (b, x, y, z, col = WHITE) => { b.cyl('alu', x, y - 0.01, z, 0.055, 0.055, 0.012, 18); b.cyl('glow', x, y - 0.013, z, 0.038, 0.038, 0.005, 14, { color: col }); };
function point(b, x, y, z, I, dist, color = 0xffe0b8) { const l = new THREE.PointLight(color, I, dist, 2); l.position.set(x, y, z); b.light(l); }
// framed print on a wall frame: slim black frame, optional paper mat, picture from an atlas
function framed(b, x, cy, w, h, uv, o = {}) {
  const z = o.z ?? 0, m = o.mat ?? 0, f = 0.022, d = o.d ?? 0.03, W2 = w + 2 * m + 2 * f, H2 = h + 2 * m + 2 * f;
  b.box('vc', x, cy - H2 / 2, z + d * 0.35 + 0.002, W2 - 0.01, H2 - 0.01, d * 0.7, { color: o.paper ?? 0xf1eee6 });
  for (const s of [-1, 1]) { b.box(o.frame || 'alu', x + s * (W2 - f) / 2, cy - H2 / 2, z + d / 2 + 0.002, f, H2, d); b.box(o.frame || 'alu', x, cy + s * (H2 - f) / 2 - f / 2, z + d / 2 + 0.002, W2 - 2 * f, f, d); }
  b.quad(o.key || 'art', x, cy, z + d * 0.7 + 0.006, w, h, { uvRect: uv });
}
// bed in a wall frame: head at z = 0, foot at z = len; o: w, len, base, sheet, duvet, throw, cushions [colours], head = { w, h, n, col, key }
function bed(b, y, o) {
  const w = o.w, L = o.len, hw = w / 2, h = o.head, hz = 0.05;
  if (h) {                                                          // channel-tufted headboard
    const n = h.n, p = h.w / n; b.box(h.key || 'fab', 0, y + 0.1, hz + 0.02, h.w, h.h - 0.12, 0.05, { color: h.col });
    for (let i = 0; i < n; i++) b.box(h.key || 'fab', -h.w / 2 + p * (i + 0.5), y + 0.1, hz + 0.075, p - 0.004, h.h - 0.1, 0.1, { color: h.col, r: 0.045 });
  }
  const z0 = hz + 0.12, z1 = z0 + L, zc = (z0 + z1) / 2;
  b.box('vc', 0, y, zc, w - 0.35, 0.11, L - 0.35, { color: 0x15161a }); b.box('fab', 0, y + 0.1, zc, w + 0.08, 0.24, L + 0.06, { color: o.base, r: 0.035 });
  if (o.under) { b.box('glow', 0, y + 0.085, zc, w - 0.3, 0.012, L - 0.3, { color: o.under }); halo(b, [-hw + 0.1, y + 0.02, z1 - 0.12], [hw - 0.1, y + 0.02, z1 - 0.12], [0, 0, 1], 0.7, o.under, 0.3); for (const s of [-1, 1]) halo(b, [s * (hw - 0.12), y + 0.02, z0 + 0.1], [s * (hw - 0.12), y + 0.02, z1 - 0.1], [s, 0, 0], 0.65, o.under, 0.3); }
  b.box('fab', 0, y + 0.32, zc, w, 0.24, L - 0.02, { color: o.sheet, r: 0.06 });
  const top = y + 0.56;
  cloth(b, hw + 0.03, z0 + 0.62, z1 + 0.02, top + 0.02, 0.2, 0.2, o.duvet);
  b.box('fab', 0, top + 0.012, z0 + 0.7, w + 0.05, 0.05, 0.3, { color: o.sheet, r: 0.024 });                               // folded-back edge
  if (o.throw) { cloth(b, hw + 0.045, z1 - 0.72, z1 - 0.2, top + 0.034, 0.26, 0, o.throw); }
  const pw = Math.min(0.72, w / 2 - 0.04), ps = w / 4 + 0.005;
  for (const s of [-1, 1]) { pillow(b, s * ps, top - 0.015, z0 + 0.15, pw, 0.46, 0.17, o.sheet, { rx: -0.3 }); pillow(b, s * ps * 0.98, top - 0.015, z0 + 0.32, pw * 0.94, 0.42, 0.16, o.pillow ?? o.duvet, { rx: -0.42, ry: s * 0.05 }); }
  const c = o.cushions || []; if (c[0]) for (const s of [-1, 1]) pillow(b, s * w * 0.2, top - 0.01, z0 + 0.49, 0.42, 0.4, 0.15, c[0], { rx: -0.5, ry: -s * 0.12 }); if (c[1]) pillow(b, 0.03, top - 0.005, z0 + 0.62, 0.52, 0.27, 0.13, c[1], { rx: -0.6 });
  b.col(0, y, zc, w + 0.08, 0.62, L + 0.06, 'bed'); if (h) b.col(0, y, 0.07, h.w, h.h, 0.14, 'headboard');
  return { top, z0, z1 };
}
// floating bedside drawer with a small still life
function nightstand(b, x, y, w = 0.5, brass = false) {
  b.box('walnut', x, y + 0.3, 0.2, w, 0.2, 0.38, { r: 0.008 }); b.box('vc', x, y + 0.325, 0.392, w - 0.04, 0.15, 0.008, { color: 0x23252a }); b.box(brass ? 'gold' : 'alu', x, y + 0.462, 0.4, w * 0.4, 0.01, 0.02);
  halo(b, [x - w / 2 + 0.05, y + 0.29, 0.048], [x + w / 2 - 0.05, y + 0.29, 0.048], [0, -1, 0], 0.28, WARM, 0.25, 0.04); b.col(x, y + 0.25, 0.2, w, 0.27, 0.38, 'shelf'); return y + 0.5;
}
function globe(b, x, y, z, yc, col = WARM) { rod(b, 'alu', x, y + 0.09, z, x, yc, z, 0.004); b.cyl('alu', x, y + 0.055, z, 0.028, 0.04, 0.05, 14); b.cyl('alu', x, yc - 0.02, z, 0.05, 0.05, 0.02, 14); b.sph('glow', x, y, z, 0.075, { color: col.clone().multiplyScalar(1.5), ws: 18, hs: 12 }); }
// curved screen: arc of radius R, picture on the inside, thin black shell
function curved(b, x, y, z, w, h, R, uv) {
  const g = new THREE.PlaneGeometry(w, h, 24, 1), p = g.attributes.position, u = g.attributes.uv, sag = (X) => R - Math.sqrt(R * R - X * X);
  for (let i = 0; i < p.count; i++) { p.setZ(i, sag(p.getX(i))); u.setXY(i, uv[0] + u.getX(i) * (uv[2] - uv[0]), uv[1] + u.getY(i) * (uv[3] - uv[1])); }
  b.add('scr', g, { m: T4(x, y + h / 2, z + 0.004), uv: 'keep' });
  for (let i = 0; i < 12; i++) { const X = (i + 0.5) / 12 * w - w / 2, a = Math.asin(X / R); b.box('vc', x + X, y - 0.012, z + sag(X) - 0.018, w / 12 / Math.cos(a) + 0.004, h + 0.022, 0.032, { ry: -a, color: 0x101114 }); }
}
function gamingChair(b, x, y, z, ry, c1 = 0x16181d, c2 = 0x2a66c8) {
  b.push(x, y, z, ry); const L = (X, Y, Z, w, h, d, c, o = {}) => b.box('lea', X, Y, Z, w, h, d, { color: c, r: 0.04, ...o });
  for (let i = 0; i < 5; i++) { const a = i * 1.2566 + 0.3, X = Math.sin(a) * 0.3, Z = Math.cos(a) * 0.3; rod(b, 'alu', 0, 0.12, 0, X, 0.075, Z, 0.022); b.cyl('vc', X, 0, Z, 0.03, 0.03, 0.05, 10, { color: 0x101114, rz: Math.PI / 2 }); }
  b.cyl('alu', 0, 0.1, 0, 0.028, 0.034, 0.3, 14); b.box('alu', 0, 0.38, 0, 0.3, 0.03, 0.3);
  L(0, 0.41, 0.02, 0.4, 0.11, 0.5, c1); for (const s of [-1, 1]) { L(s * 0.225, 0.42, 0.02, 0.09, 0.14, 0.5, c2, { rz: s * -0.12 }); b.box('alu', s * 0.31, 0.44, -0.02, 0.03, 0.22, 0.05); L(s * 0.31, 0.655, 0.03, 0.085, 0.035, 0.28, 0x101114, { r: 0.015 }); }
  const B = (X, Y, w, h, d, c, dz = 0) => { const t = 0.17, Z = -0.22 - (Y + h / 2) * Math.sin(t) + dz; L(X, 0.5 + Y, Z, w, h, d, c, { rx: -t }); };
  B(0, 0.0, 0.32, 0.74, 0.1, c1); for (const s of [-1, 1]) { B(s * 0.2, 0.02, 0.1, 0.5, 0.13, c2, 0.02); B(s * 0.175, 0.5, 0.09, 0.26, 0.12, c2, 0.015); }
  B(0, 0.1, 0.26, 0.16, 0.07, c2, 0.075); B(0, 0.56, 0.24, 0.13, 0.08, c2, 0.075); B(0, 0.72, 0.36, 0.05, 0.09, c1);
  b.pop(); b.colCyl(x, y, z, 0.33, 1.25, 'chair');
}
function beanBag(b, x, y, z, s, color) {
  const g = new THREE.SphereGeometry(0.46 * s, 28, 20), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { let X = p.getX(i) / s, Y = p.getY(i) / s, Z = p.getZ(i) / s; const r = Math.hypot(X, Z), a = Math.atan2(X, Z); Y = Y < -0.2 ? -0.2 - (Y + 0.2) * 0.1 : Y; const back = Math.max(0, -Z / 0.46); Y = Y > 0 ? Y * (0.45 + 0.95 * back) - 0.02 * (1 - back) : Y; const w = 1 + 0.02 * Math.sin(a * 9) * Math.min(1, r / 0.3); p.setXYZ(i, X * w * 1.05 * s, (Y + 0.22) * s, Z * w * s); }
  g.computeVertexNormals(); b.add('fab', g, { m: T4(x, y, z), color }); b.colCyl(x, y, z, 0.42 * s, 0.6, 'pouf');
}
function wardrobe(b, x0, x1, y, h, d, n, lvl) {                                 // sliding doors with full-height pulls, in a wall frame
  const w = x1 - x0, xc = (x0 + x1) / 2, p = w / n; b.box('vc', xc, y, d / 2 - 0.03, w - 0.05, h, d - 0.06, { color: 0x24262b }); for (const s of [-1, 1]) b.box('walnut', xc + s * (w / 2 - 0.012), y, d / 2 - 0.02, 0.024, h, d - 0.04, { rot: true }); b.box('alu', xc, y + h - 0.03, d - 0.02, w, 0.03, 0.05); b.box('alu', xc, y + 0.0, d - 0.02, w, 0.04, 0.05);
  for (let i = 0; i < n; i++) { const z = d - 0.045 + (i % 2) * 0.024, X = x0 + p * (i + 0.5), glass = lvl >= 5 && i % 2;
    b.box(glass ? 'gloss' : 'walnut', X, y + 0.045, z, p + 0.02, h - 0.08, 0.022, { rot: true }); b.box('alu', X + (i === n - 1 ? 1 : -1) * (p / 2 - 0.05), y + 0.5, z + 0.016, 0.018, 1.3, 0.014); }
  b.box('glow', xc, y + h - 0.045, d + 0.012, w - 0.06, 0.008, 0.008, { color: WARM }); halo(b, [x0 + 0.05, y + h - 0.05, d + 0.006], [x1 - 0.05, y + h - 0.05, d + 0.006], [0, -1, 0], 0.7, WARM, 0.16, 0.02);
  b.col(xc, y, d / 2, w, h, d, 'wardrobe');
}
const ball = (b, x, y, z, r = 0.11, rx = 0.4) => { const g = new THREE.SphereGeometry(r, 22, 16); b.add('ball', g, { m: T4(x, y + r, z).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, x * 9, 0.3))), uv: 'keep' }); };
function pot(b, x, y, z, r, h, c) { b.cyl('vc', x, y, z, r, r * 0.8, h, 26, { color: c }); b.cyl('vc', x, y + h - 0.03, z, r * 0.93, r * 0.93, 0.034, 20, { color: 0x33261c }); }
function bigPlant(b, x, y, z, s, ry = 0, c = 0xdedad2) { pot(b, x, y, z, 0.2 * s, 0.36 * s, c); (b.pachira ||= []).push({ x, y: y + 0.34 * s, z, ry, s }); b.colCyl(x, y, z, 0.24 * s, 1.4, 'plant'); }
function trophy(b, x, y, z, s = 1) {                                           // turned metal cup with two handles on a dark base
  b.box('vc', x, y, z, 0.085 * s, 0.035 * s, 0.085 * s, { color: 0x1a1613, r: 0.004 }); const Y = y + 0.035 * s, P = [[0.034, 0], [0.034, 0.006], [0.012, 0.014], [0.008, 0.035], [0.013, 0.045], [0.008, 0.055], [0.02, 0.066], [0.04, 0.085], [0.05, 0.115], [0.052, 0.145], [0.056, 0.15], [0.05, 0.15], [0.044, 0.11], [0.001, 0.08]];
  b.add('gold', new THREE.LatheGeometry(P.map(([a, c]) => new THREE.Vector2(a * s, c * s)), 22), { m: T4(x, Y, z) });
  for (const q of [-1, 1]) b.add('gold', new THREE.TorusGeometry(0.026 * s, 0.0042 * s, 7, 14, Math.PI * 1.1), { m: T4(x + q * 0.048 * s, Y + 0.115 * s, z).multiply(new THREE.Matrix4().makeRotationZ(q > 0 ? -W * 1.05 : W * 0.95)) });
}
function medal(b, x, y, z, c = 0x2a66c8) { for (const s of [-1, 1]) rod(b, 'vc', x + s * 0.022, y, z, x, y - 0.26, z + 0.004, 0.006); b.cyl('gold', x, y - 0.31, z + 0.004, 0.034, 0.034, 0.008, 20, { rx: Math.PI / 2 }); void c; }

// ------------------------------------------------------------------ pictures (canvas, no brands, Hebrew only)
const he = (g, t, x, y, px, col, o = {}) => { g.save(); g.direction = 'rtl'; g.textAlign = o.align || 'center'; g.textBaseline = 'middle'; g.font = `${o.w || 'bold'} ${px}px "Arial Hebrew", Arial, sans-serif`; g.fillStyle = col; if (o.blur) { g.shadowColor = o.glow; g.shadowBlur = o.blur; } g.fillText(t, x, y); g.restore(); };
function clip(g, x, y, w, h, f) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); f(w, h); g.restore(); }
function drawBall(g, cx, cy, r) {
  g.save(); let s = g.createRadialGradient(cx, cy + r * 1.02, r * 0.1, cx, cy + r * 1.02, r * 1.5); s.addColorStop(0, 'rgba(0,0,0,.55)'); s.addColorStop(1, 'rgba(0,0,0,0)'); g.save(); g.translate(0, (cy + r) * 0.78); g.scale(1, 0.22); g.translate(0, 0); g.fillStyle = s; g.beginPath(); g.arc(cx, cy + r, r * 1.5, 0, 7); g.fill(); g.restore();
  g.beginPath(); g.arc(cx, cy, r, 0, 7); g.clip(); g.fillStyle = '#f0f0ec'; g.fillRect(cx - r, cy - r, r * 2, r * 2); g.fillStyle = '#17181b'; g.strokeStyle = 'rgba(40,42,48,.55)'; g.lineWidth = Math.max(1, r * 0.022);
  const pent = (x, y, q, a0, sq = 1, rot = 0) => { g.save(); g.translate(x, y); g.rotate(rot); g.scale(sq, 1); g.beginPath(); for (let k = 0; k < 5; k++) { const a = a0 + k * 1.2566; g[k ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.fill(); g.restore(); };
  const ox = cx - r * 0.12, oy = cy - r * 0.1; pent(ox, oy, r * 0.32, -1.57);
  for (let k = 0; k < 5; k++) { const a = -1.57 + k * 1.2566, X = ox + Math.cos(a) * r * 0.32, Y = oy + Math.sin(a) * r * 0.32, X2 = ox + Math.cos(a) * r * 0.62, Y2 = oy + Math.sin(a) * r * 0.62; g.beginPath(); g.moveTo(X, Y); g.lineTo(X2, Y2); for (const q of [-0.45, 0.45]) { g.moveTo(X2, Y2); g.lineTo(ox + Math.cos(a + q) * r * 0.86, oy + Math.sin(a + q) * r * 0.86); } g.stroke(); const m = a + 0.6283; pent(cx + Math.cos(m) * r * 0.93, cy + Math.sin(m) * r * 0.93, r * 0.27, 0, 0.55, m); }
  s = g.createRadialGradient(cx - r * 0.4, cy - r * 0.45, r * 0.1, cx, cy, r * 1.02); s.addColorStop(0, 'rgba(255,255,255,.35)'); s.addColorStop(0.55, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(6,10,20,.62)'); g.fillStyle = s; g.fillRect(cx - r, cy - r, r * 2, r * 2); g.restore();
}
// night stadium seen from the pitch: sky, bowl with crowd, floodlights, grass in perspective, a goal and a ball
function drawStadium(g, w, h, o = {}) {
  const r = rng32(o.seed ?? 11), hz = h * (o.hz ?? 0.5), cx = w * (o.cx ?? 0.5);
  let s = g.createLinearGradient(0, 0, 0, hz); s.addColorStop(0, '#050a1c'); s.addColorStop(0.55, '#15285c'); s.addColorStop(1, '#4c6cb0'); g.fillStyle = s; g.fillRect(0, 0, w, hz + 2);
  const top = (x) => hz * (0.36 + 0.2 * (1 - ((x - cx) / (w * 0.62)) ** 2)), N = Math.round(w / 3);          // rim of the bowl (dips in the middle = far side)
  g.fillStyle = '#0b1226'; g.beginPath(); g.moveTo(0, hz); for (let x = 0; x <= w; x += 8) g.lineTo(x, top(x) - h * 0.035); g.lineTo(w, hz); g.fill();
  g.strokeStyle = '#8fb4ff'; g.lineWidth = Math.max(1.5, h * 0.005); g.beginPath(); for (let x = 0; x <= w; x += 8) g[x ? 'lineTo' : 'moveTo'](x, top(x) - h * 0.03); g.stroke();
  for (let i = 0; i < N * 22; i++) { const x = r() * w, t = r(), y0 = top(x), y = y0 + (hz * 0.965 - y0) * t; if (Math.abs(t - 0.45) < 0.035) continue; const l = 0.35 + 0.65 * r(); g.fillStyle = r() < 0.55 ? `rgba(${60 * l + 30},${90 * l + 35},${190 * l + 40},.85)` : r() < 0.6 ? `rgba(${230 * l},${225 * l},${215 * l},.8)` : `rgba(${210 * l},${130 * l},${60 * l},.75)`; const q = Math.max(1.2, h * 0.0052) * (0.7 + t * 0.6); g.fillRect(x, y, q, q * 1.2); }
  s = g.createLinearGradient(0, hz * 0.4, 0, hz); s.addColorStop(0, 'rgba(6,10,26,.6)'); s.addColorStop(1, 'rgba(6,10,26,0)'); g.fillStyle = s; g.fillRect(0, hz * 0.3, w, hz * 0.7);
  for (let i = 0; i < 26; i++) { const x = r() * w, y0 = top(x), y = y0 + (hz - y0) * r() * 0.9, q = h * 0.012; s = g.createRadialGradient(x, y, 0, x, y, q); s.addColorStop(0, 'rgba(255,255,255,.95)'); s.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(x - q, y - q, q * 2, q * 2); }        // camera flashes
  g.fillStyle = '#101a38'; g.fillRect(0, hz * 0.955, w, hz * 0.05); for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? '#2757c4' : '#e9eefc'; g.fillRect(i * w / 14 + 2, hz * 0.962, w / 14 - 4, hz * 0.036); }        // plain boards
  // grass
  const ph = h - hz; for (let i = 0; i < 14; i++) { const a = hz + ph * Math.pow(i / 14, 1.9), c = hz + ph * Math.pow((i + 1) / 14, 1.9), k = 0.62 + 0.5 * i / 14; g.fillStyle = i % 2 ? `rgb(${34 * k},${128 * k},${50 * k})` : `rgb(${44 * k},${150 * k},${60 * k})`; g.fillRect(0, a, w, c - a + 1); }
  for (let i = 0; i < w * 3; i++) { const t = r(), y = hz + ph * t * t ** 0.3, q = 0.6 + 3 * (y - hz) / ph; g.fillStyle = r() < 0.5 ? 'rgba(150,220,110,.16)' : 'rgba(0,40,8,.2)'; g.fillRect(r() * w, y, q * 0.6, q * 2.2); }
  g.strokeStyle = 'rgba(245,250,255,.85)'; const line = (pts, lw) => { g.lineWidth = lw; g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.stroke(); }, Y = (t) => hz + ph * t;
  line([[0, Y(0.07)], [w, Y(0.07)]], h * 0.005); line([[cx - w * 0.33, Y(0.07)], [cx - w * 0.44, Y(0.36)], [cx + w * 0.44, Y(0.36)], [cx + w * 0.33, Y(0.07)]], h * 0.006); line([[cx - w * 0.16, Y(0.07)], [cx - w * 0.2, Y(0.17)], [cx + w * 0.2, Y(0.17)], [cx + w * 0.16, Y(0.07)]], h * 0.005);
  g.lineWidth = h * 0.007; g.beginPath(); g.ellipse(cx, Y(0.36), w * 0.13, ph * 0.1, 0, 0, Math.PI); g.stroke();
  // goal with net
  const gw = w * 0.115, gt = Y(0.07) - h * 0.115, gb = Y(0.07); g.lineWidth = 1; g.strokeStyle = 'rgba(235,242,255,.5)'; for (let i = 0; i <= 18; i++) { const x = cx - gw + gw * 2 * i / 18; g.beginPath(); g.moveTo(x, gt); g.lineTo(cx + (x - cx) * 0.9, gb - h * 0.012); g.stroke(); } for (let i = 0; i <= 8; i++) { const y = gt + (gb - gt - h * 0.012) * i / 8; g.beginPath(); g.moveTo(cx - gw * (1 - 0.1 * i / 8), y); g.lineTo(cx + gw * (1 - 0.1 * i / 8), y); g.stroke(); }
  g.strokeStyle = '#fff'; line([[cx - gw, gb], [cx - gw, gt], [cx + gw, gt], [cx + gw, gb]], Math.max(2, h * 0.008));
  // floodlights
  for (const fx of o.lights || [0.07, 0.24, 0.76, 0.93]) { const x = w * fx, y = top(x) - h * (fx < 0.15 || fx > 0.85 ? 0.12 : 0.09); g.fillStyle = '#0a1022'; g.fillRect(x - h * 0.004, y, h * 0.008, h * 0.12); s = g.createRadialGradient(x, y, 1, x, y, h * 0.34); s.addColorStop(0, 'rgba(255,255,250,1)'); s.addColorStop(0.07, 'rgba(235,242,255,.85)'); s.addColorStop(0.3, 'rgba(150,185,255,.22)'); s.addColorStop(1, 'rgba(110,150,255,0)'); g.fillStyle = s; g.fillRect(x - h * 0.34, y - h * 0.34, h * 0.68, h * 0.68); g.fillStyle = '#fffef4'; for (let a = 0; a < 4; a++) for (let c = 0; c < 3; c++) g.fillRect(x + (a - 2) * h * 0.012, y + (c - 1.5) * h * 0.011, h * 0.008, h * 0.007); }
  s = g.createLinearGradient(0, hz - h * 0.05, 0, hz + h * 0.12); s.addColorStop(0, 'rgba(190,210,255,0)'); s.addColorStop(0.4, 'rgba(190,210,255,.28)'); s.addColorStop(1, 'rgba(190,210,255,0)'); g.fillStyle = s; g.fillRect(0, hz - h * 0.05, w, h * 0.17);
  if (o.players) for (const [px, t, c] of [[0.3, 0.3, '#2757c4'], [0.42, 0.22, '#f2f2f2'], [0.6, 0.42, '#2757c4'], [0.72, 0.2, '#f2f2f2'], [0.55, 0.16, '#f2f2f2'], [0.2, 0.5, '#2757c4']]) { const y = Y(t), k = h * (0.05 + 0.09 * t), x = w * px, l = r() * 0.2; g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(x + k * 0.2, y, k * 0.45, k * 0.09, 0, 0, 7); g.fill(); g.lineCap = 'round'; g.lineWidth = k * 0.17; g.strokeStyle = '#caa07c'; line([[x, y - k * 0.75], [x - k * (0.2 + l), y]], k * 0.15); line([[x, y - k * 0.75], [x + k * (0.25 + l), y - k * 0.12]], k * 0.15); g.strokeStyle = c; line([[x, y - k * 1.35], [x, y - k * 0.8]], k * 0.42); g.strokeStyle = '#caa07c'; line([[x - k * 0.18, y - k * 1.3], [x - k * 0.45, y - k * 0.95]], k * 0.11); line([[x + k * 0.18, y - k * 1.3], [x + k * 0.42, y - k * 1.02]], k * 0.11); g.fillStyle = '#3a2618'; g.beginPath(); g.arc(x, y - k * 1.72, k * 0.17, 0, 7); g.fill(); }
  if (o.ball) drawBall(g, w * o.ball[0], h * o.ball[1], h * o.ball[2]);
  s = g.createRadialGradient(w / 2, h / 2, h * 0.45, w / 2, h / 2, w * 0.62); s.addColorStop(0, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,4,14,.55)'); g.fillStyle = s; g.fillRect(0, 0, w, h);
}
function drawShirt(g, w, h, bg, c1, c2, ink) {                                  // football shirt on a mount board: name and number on the back
  g.fillStyle = bg; g.fillRect(0, 0, w, h); const cx = w / 2, u = w / 100, P = [[-17, 16], [-30, 21], [-45, 47], [-31, 55], [-25, 46], [-26, 112], [26, 112], [25, 46], [31, 55], [45, 47], [30, 21], [17, 16]];
  const path = () => { g.beginPath(); P.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](cx + x * u, y * u)); g.quadraticCurveTo(cx, 25 * u, cx - 17 * u, 16 * u); g.closePath(); };
  g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 5 * u; g.shadowOffsetY = 2 * u; g.fillStyle = c1; path(); g.fill(); g.restore();
  g.save(); path(); g.clip(); for (const s of [-1, 1]) { g.fillStyle = c2; g.save(); g.translate(cx + s * 38 * u, 51 * u); g.rotate(s * -0.52); g.fillRect(-9 * u, -2.2 * u, 18 * u, 2.6 * u); g.restore(); g.fillRect(cx + s * 25.4 * u - 1.2 * u, 50 * u, 2.4 * u, 70 * u); } g.fillStyle = c2; g.fillRect(0, 109.4 * u, w, 3 * u);
  for (const [x, y, x2, y2, d, k] of [[-20, 40, -8, 112, 5, 0.16], [-6, 60, -14, 112, 4, 0.12], [22, 36, 10, 108, 6, 0.17], [4, 86, 9, 112, 4, 0.12], [-33, 26, -36, 50, 4, 0.15], [33, 26, 37, 50, 4, 0.15], [0, 20, -3, 50, 7, 0.08]]) for (const [o, cc] of [[0, `rgba(0,0,0,${k})`], [d * 0.8, `rgba(255,255,255,${k * 0.6})`]]) { g.strokeStyle = cc; g.lineWidth = d * u; g.filter = `blur(${2.2 * u}px)`; g.beginPath(); g.moveTo(cx + (x + o) * u, y * u); g.quadraticCurveTo(cx + ((x + x2) / 2 + 3 + o) * u, (y + y2) / 2 * u, cx + (x2 + o) * u, y2 * u); g.stroke(); } g.filter = 'none';
  g.restore(); g.strokeStyle = c2; g.lineWidth = 2.2 * u; g.beginPath(); g.moveTo(cx - 17 * u, 16.4 * u); g.quadraticCurveTo(cx, 25.4 * u, cx + 17 * u, 16.4 * u); g.stroke();
  he(g, 'עידו', cx, 39 * u, 13 * u, ink); he(g, '10', cx, 71 * u, 46 * u, ink);
}
function drawTactics(g, w, h, bg, ln, ac) {                                     // line drawing of a pitch with a running move
  g.fillStyle = bg; g.fillRect(0, 0, w, h); const m = w * 0.13, L = (f, lw = w * 0.008, c = ln) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); f(); g.stroke(); };
  L(() => g.rect(m, m, w - 2 * m, h - 2 * m)); L(() => { g.moveTo(m, h / 2); g.lineTo(w - m, h / 2); }); L(() => g.arc(w / 2, h / 2, w * 0.15, 0, 7)); for (const s of [0, 1]) { const y = s ? h - m : m, d = s ? -1 : 1; L(() => g.rect(w * 0.27, y, w * 0.46, d * h * 0.13)); L(() => g.rect(w * 0.38, y, w * 0.24, d * h * 0.05)); L(() => g.arc(w / 2, y + d * h * 0.13, w * 0.09, s ? Math.PI : 0, s ? Math.PI * 2 : Math.PI)); }
  g.setLineDash([w * 0.03, w * 0.022]); L(() => { g.moveTo(w * 0.28, h * 0.8); g.quadraticCurveTo(w * 0.2, h * 0.52, w * 0.52, h * 0.47); g.quadraticCurveTo(w * 0.82, h * 0.42, w * 0.6, h * 0.17); }, w * 0.013, ac); g.setLineDash([]); g.fillStyle = ac; g.beginPath(); g.moveTo(w * 0.55, h * 0.1); g.lineTo(w * 0.565, h * 0.175); g.lineTo(w * 0.645, h * 0.15); g.fill(); for (const [x, y] of [[0.28, 0.8], [0.52, 0.47]]) { g.beginPath(); g.arc(w * x, h * y, w * 0.028, 0, 7); g.fill(); }
}
function drawSplash(g, w, h) {                                                   // a ball breaking out of brush strokes
  g.fillStyle = '#e9e5dc'; g.fillRect(0, 0, w, h); const r = rng32(77); g.lineCap = 'round'; const cx = w * 0.56, cy = h * 0.4;
  for (let i = 0; i < 260; i++) { const t = r(), a = 2.25 + (r() - 0.5) * 0.9, d = w * (0.1 + t * 0.95), c = ['#10233f', '#1f4fa8', '#2f7dff', '#0f1115', '#e08a2e'][Math.floor(r() * 4.4)]; g.strokeStyle = c; g.globalAlpha = 0.12 + 0.5 * (1 - t); g.lineWidth = w * (0.004 + r() * 0.03 * (1 - t)); g.beginPath(); const x = cx + Math.cos(a) * d * 0.2, y = cy + Math.sin(a) * d * 0.2; g.moveTo(x, y); g.quadraticCurveTo(cx + Math.cos(a + 0.2) * d * 0.6, cy + Math.sin(a + 0.2) * d * 0.6, cx + Math.cos(a) * d, cy + Math.sin(a) * d); g.stroke(); }
  for (let i = 0; i < 90; i++) { const a = r() * 7, d = w * (0.25 + r() * 0.35); g.globalAlpha = 0.6; g.fillStyle = r() < 0.7 ? '#10233f' : '#e08a2e'; g.beginPath(); g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, w * r() ** 3 * 0.016 + 1, 0, 7); g.fill(); } g.globalAlpha = 1; drawBall(g, cx, cy, w * 0.23);
}
function drawAbstract(g, w, h, seed, pal) {                                      // calm layered shapes for the hall and the guest room
  const r = rng32(seed); g.fillStyle = pal[0]; g.fillRect(0, 0, w, h); for (let i = 0; i < 5; i++) { g.fillStyle = pal[1 + i % (pal.length - 1)]; g.globalAlpha = 0.88; const y = h * (0.42 + i * 0.12); g.beginPath(); g.moveTo(0, h); g.lineTo(0, y + (r() - 0.5) * h * 0.16); g.bezierCurveTo(w * 0.3, y - h * (0.05 + r() * 0.14), w * 0.62, y + h * (r() * 0.2), w, y - h * 0.1 * r()); g.lineTo(w, h); g.fill(); }
  g.globalAlpha = 1; g.fillStyle = pal[pal.length - 1]; g.beginPath(); g.arc(w * 0.66, h * 0.25, w * 0.13, 0, 7); g.fill(); for (let i = 0; i < w * h / 40; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.05)'; g.fillRect(r() * w, r() * h, 2, 2); }
}
function drawRug(g, w, h, lvl) {
  const [bg, ln, ac] = lvl >= 6 ? ['#23262d', '#a98f63', '#343944'] : lvl >= 5 ? ['#3a4149', '#cfd3d4', '#4a535d'] : ['#c9c8c4', '#6d7c8c', '#b7b9b9'], r = rng32(5); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9; i++) if (i % 2) { g.fillStyle = ac; g.fillRect(0, h * i / 9, w, h / 9); } g.strokeStyle = ln; g.lineWidth = w * 0.012; g.strokeRect(w * 0.07, w * 0.07, w * 0.86, h - w * 0.14); g.beginPath(); g.moveTo(w * 0.07, h / 2); g.lineTo(w * 0.93, h / 2); g.stroke(); g.beginPath(); g.arc(w / 2, h / 2, w * 0.2, 0, 7); g.stroke(); for (const s of [0, 1]) { const y = s ? h - w * 0.07 : w * 0.07, d = s ? -1 : 1; g.strokeRect(w * 0.24, y, w * 0.52, d * h * 0.14); g.strokeRect(w * 0.37, y, w * 0.26, d * h * 0.055); }
  for (let i = 0; i < w * h / 7; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.055)' : 'rgba(0,0,0,.075)'; g.fillRect(r() * w, r() * h, 1.6, 3.2); }
}
const uvOf = (S2, x, y, w, h) => [x / S2, 1 - (y + h) / S2, (x + w) / S2, 1 - y / S2];

// ================================================================== second floor
export function upperRooms(S, lvl) {
  const L5 = lvl >= 5, L6 = lvl >= 6, b = new Builder(S, 'upperRooms' + lvl), rnd = rng32(131), mirrors = [];
  roomMats(b, S, lvl);
  b.mat('lea', { tex: 'fabric_leather_01', noMap: true, noRough: true, tile: [0.5, 0.5], vcol: true, rough: 0.5, env: 'int', normal: 0.9, cast: false });
  b.mat('gold', { color: 0xd9ac45, metal: 0.82, rough: 0.3, emissive: 0x6b4708, ei: 0.22, env: 'int', envK: 0.8, cast: false });
  b.mat('ball', { map: S.ballTex, rough: 0.5, env: 'int', cast: false });
  const A = 2048, R = { pano: [0, 0, 1280, 520], shirtA: [1280, 0, 384, 480], shirtB: [1664, 0, 384, 480], tac: [0, 520, 480, 720], splash: [480, 520, 480, 720], pitch: [960, 520, 480, 720], abs1: [1440, 520, 608, 720], rug: [0, 1240, 540, 808], runner: [540, 1240, 420, 808], abs2: [960, 1240, 500, 500] }, U = (k) => uvOf(A, ...R[k].map((v, i) => i < 2 ? v + 1 : v - 2));
  const art = b.trackTex(S.canvasTex(A, A, (g) => {
    g.fillStyle = '#ddd'; g.fillRect(0, 0, A, A); const D = (k, f) => clip(g, ...R[k], f);
    D('pano', (w, h) => { drawStadium(g, w, h, { ball: [0.72, 0.8, 0.13], hz: 0.52, cx: 0.4 }); g.globalCompositeOperation = 'color'; g.globalAlpha = 0.86; g.fillStyle = '#3f5f96'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; }); D('shirtA', (w, h) => drawShirt(g, w, h, '#e8e4da', '#17305f', '#e9edf5', '#ffffff')); D('shirtB', (w, h) => drawShirt(g, w, h, '#20242c', '#f1f1ee', '#2a66c8', '#17305f'));
    D('tac', (w, h) => drawTactics(g, w, h, '#14263f', 'rgba(233,237,245,.85)', '#ffb347')); D('splash', (w, h) => drawSplash(g, w, h)); D('pitch', (w, h) => drawStadium(g, w, h, { hz: 0.4, seed: 21, ball: [0.5, 0.78, 0.1], lights: [0.12, 0.88] }));
    D('abs1', (w, h) => drawAbstract(g, w, h, 4, ['#efe8db', '#c9b59a', '#8a9a94', '#3d5560', '#22323c', '#c77b45'])); D('abs2', (w, h) => drawAbstract(g, w, h, 9, ['#e8e4dc', '#b9c4c6', '#6d8790', '#2f4a57', '#d39a5c']));
    D('rug', (w, h) => drawRug(g, w, h, lvl)); D('runner', (w, h) => { const r = rng32(8); g.fillStyle = L6 ? '#b9ac97' : '#b4b0a6'; g.fillRect(0, 0, w, h); g.strokeStyle = L6 ? '#7d6a4b' : '#77828a'; g.lineWidth = 7; g.strokeRect(26, 26, w - 52, h - 52); g.lineWidth = 2.5; g.strokeRect(40, 40, w - 80, h - 80); g.globalAlpha = 0.35; for (let i = -4; i < 14; i++) { g.beginPath(); g.moveTo(44, i * 80 + 40); g.lineTo(w / 2, i * 80 + 120); g.lineTo(w - 44, i * 80 + 40); g.stroke(); } g.globalAlpha = 1; for (let i = 0; i < w * h / 7; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.07)'; g.fillRect(r() * w, r() * h, 1.6, 3); } });
  }));
  b.mat('art', { map: art, rough: 0.85, env: 'int', cast: false });
  const SA = 1024, Q = { game: [0, 0, 1024, 400], side: [0, 400, 300, 520], name: [300, 400, 520, 230], tv: [300, 630, 700, 394] }, UQ = (k) => uvOf(SA, ...Q[k].map((v, i) => i < 2 ? v + 1 : v - 2));
  const scr = b.trackTex(S.canvasTex(SA, SA, (g) => {
    g.clearRect(0, 0, SA, SA); const D = (k, f) => clip(g, ...Q[k], f);
    D('game', (w, h) => { drawStadium(g, w, h, { hz: 0.34, players: true, seed: 5, ball: [0.505, 0.62, 0.022] }); g.fillStyle = 'rgba(8,14,30,.78)'; g.fillRect(24, 18, 250, 40); g.fillStyle = '#2757c4'; g.fillRect(24, 18, 8, 40); g.fillStyle = '#f2f2f2'; g.fillRect(266, 18, 8, 40); he(g, 'עידו', 222, 39, 24, '#fff'); he(g, '2 : 1', 146, 39, 26, '#ffd36b'); he(g, 'אורחים', 74, 39, 20, '#fff'); g.fillStyle = 'rgba(8,14,30,.6)'; g.beginPath(); g.arc(w - 74, h - 62, 44, 0, 7); g.fill(); g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 2; g.beginPath(); g.arc(w - 74, h - 62, 44, 0, 7); g.stroke(); for (let i = 0; i < 7; i++) { g.fillStyle = i % 2 ? '#5b95ff' : '#fff'; g.fillRect(w - 104 + i * 9, h - 84 + (i * 23) % 44, 5, 5); } });
    D('side', (w, h) => { let s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#132447'); s.addColorStop(1, '#0a0f1e'); g.fillStyle = s; g.fillRect(0, 0, w, h); he(g, 'אימון היום', w / 2, 38, 30, '#fff'); for (let i = 0; i < 5; i++) { const y = 78 + i * 62; g.fillStyle = 'rgba(255,255,255,.09)'; g.fillRect(18, y, w - 36, 50); g.fillStyle = i < 3 ? '#38d27a' : '#4c5a78'; g.beginPath(); g.arc(w - 44, y + 25, 11, 0, 7); g.fill(); he(g, ['חימום', 'שכיבות סמיכה', 'סקוואט', 'בעיטות', 'מתיחות'][i], w - 70, y + 26, 21, '#e9eefc', { align: 'right', w: 'normal' }); } g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(24, h - 78, w - 48, 14); g.fillStyle = '#2f7dff'; g.fillRect(24 + (w - 48) * 0.4, h - 78, (w - 48) * 0.6, 14); he(g, 'כל הכבוד', w / 2, h - 34, 24, '#ffd36b'); });
    D('name', (w, h) => { for (const [bl, c] of [[46, '#2f8dff'], [18, '#7fc4ff']]) he(g, 'עידו', w / 2, h / 2 + 6, 150, c, { blur: bl, glow: '#2f8dff' }); g.save(); g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 150px "Arial Hebrew", Arial, sans-serif'; g.lineWidth = 3; g.strokeStyle = '#d8efff'; g.fillStyle = '#eaf6ff'; g.fillText('עידו', w / 2, h / 2 + 6); g.strokeText('עידו', w / 2, h / 2 + 6); g.restore(); });
    D('tv', (w, h) => drawStadium(g, w, h, { hz: 0.5, seed: 31, cx: 0.42, ball: [0.74, 0.74, 0.15] }));
  }));
  b.basic('scr', { map: scr, transparent: true, alphaTest: 0.02 });
  if (L5) { const gl = b.mat('gloss', { color: 0x0b0d11, rough: 0.12, env: 'int', envK: 0.3, cast: false }); gl.envMapIntensity = 0.55; }
  if (L6) b.mat('stone', { tex: 'granite_tile', tile: [2.5, 2.5], color: 0xb4b6ba, rough: 0.42, noRough: true, env: 'int', normal: 0.3, cast: false });
  const X0 = -0.4, X1 = W1X - 0.06, Z0 = -3.8, Z1 = 4.0, YC = CU - 0.1;

  // ---------------- Ido's room
  cove(b, X0, X1, Z0, 3.74, CU, 0.3, COOL, 'nwe'); b.box('vc', (X0 + X1) / 2, CU - 0.13, 3.74, X1 - X0, 0.128, 0.03, { color: 0xf4f2ec });        // + pelmet that hides the curtain rail
  for (const z of [-2.7, -0.6, 1.5, 3.1]) for (const x of [0.65, 2.3]) down(b, x, CU, z);
  // west wall: slatted hero wall with the bed
  const wallH = 2.5; b.push(X0, 0, 0, W);                       // local x = -world z
  const hx0 = 0.9, hx1 = 3.78, bx = 2.33, bw = 1.6, navy = 0x22375a, HH = 1.12;
  if (L6) {                                                     // leather panels with brass lines, slats on both sides
    slats(b, hx0, 1.24, FU, FU + wallH); slats(b, 3.42, hx1, FU, FU + wallH); b.box('vc', bx, FU, 0.012, 2.18, wallH, 0.02, { color: 0x15161a });
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) b.box('lea', 1.24 + 0.545 * (i + 0.5), FU + 0.02 + j * 0.62, 0.035, 0.535, 0.61, 0.045, { color: 0x4a3527, r: 0.02 });
    for (let i = 0; i <= 4; i++) b.box('gold', 1.24 + 0.545 * i, FU, 0.03, 0.007, wallH, 0.05);
  } else slats(b, hx0, hx1, FU, FU + wallH);
  b.box('vc', (hx0 + hx1) / 2, FU, 0.025, hx1 - hx0, 0.12, 0.05, { color: 0x191b1f });          // dark base in front of the white skirting
  b.box('walnut', hx0 - 0.012, FU, 0.026, 0.024, wallH, 0.05); b.box('glow', hx0 - 0.03, FU + 0.02, 0.02, 0.01, wallH - 0.04, 0.012, { color: COOL }); halo(b, [hx0 - 0.03, FU + 0.03, 0.006], [hx0 - 0.03, FU + wallH - 0.03, 0.006], [-1, 0, 0], 0.45, COOL, 0.4, 0);
  const hdW = 2.2; b.box('glow', bx, FU + HH + 0.005, 0.07, hdW - 0.06, 0.012, 0.014, { color: WARM }); halo(b, [bx - hdW / 2 + 0.05, FU + HH + 0.01, 0.0605], [bx + hdW / 2 - 0.05, FU + HH + 0.01, 0.0605], [0, 1, 0], 0.75, WARM, 0.42);
  b.push(bx, 0, 0.045, 0); bed(b, FU, { w: bw, len: 2.02, base: L6 ? 0x3a3d44 : 0x5b616b, sheet: 0xf0eee8, duvet: L6 ? 0x2a2e36 : L5 ? 0x3d4653 : 0xc3c9cf, pillow: L6 ? 0x2a2e36 : 0x98a5b3, throw: L6 ? 0xa57842 : navy, cushions: L6 ? [0x7a5735, 0xd8d2c4] : [navy, 0xc9803a], under: COOL, head: { w: hdW, h: HH, n: 9, col: L6 ? 0x2f3238 : 0x6a717c } }); b.pop();
  for (const [s, x] of [[-1, 1.0], [1, 3.6]]) {                 // floating bedside drawers, pendants
    b.push(0, 0, 0.045, 0); const y = nightstand(b, x + (s < 0 ? 0.1 : -0.02), FU, s < 0 ? 0.42 : 0.3, L6), nx = x + (s < 0 ? 0.1 : 0); if (s < 0) { bookPile(b, nx + 0.06, y, 0.17, 3, rnd, 0.22); b.cyl('vc', nx - 0.13, y, 0.22, 0.032, 0.03, 0.085, 16, { color: 0x2f5d8f }); } else { b.box('vc', nx, y, 0.2, 0.17, 0.012, 0.09, { color: 0x101114, r: 0.004 }); b.box('glow', nx, y + 0.0125, 0.2, 0.15, 0.002, 0.075, { color: G(0x8fc4ff, 0.7) }); }
    b.pop(); globe(b, nx, FU + 1.35, 0.24, YC);
  }
  if (!L5) [['tac', -0.62], ['splash', 0], ['pitch', 0.62]].forEach(([k, dx]) => framed(b, bx + dx, FU + 1.78, 0.46, 0.69, U(k), { z: 0.046, mat: 0.03 }));
  else if (!L6) { framed(b, bx - 0.78, FU + 1.8, 0.46, 0.69, U('tac'), { z: 0.046, mat: 0.03 }); framed(b, bx + 0.78, FU + 1.8, 0.46, 0.69, U('splash'), { z: 0.046, mat: 0.03 }); b.quad('scr', bx, FU + 1.82, 0.085, 0.98, 0.43, { uvRect: UQ('name') }); pool(b, bx, FU + 1.82, 0.05, 0.62, BLUE, 0.28, 0, 0.75); }
  else { for (const [k, s] of [['shirtA', -1], ['shirtB', 1]]) { framed(b, bx + s * 0.75, FU + 1.8, 0.6, 0.75, U(k), { z: 0.06, d: 0.06, frame: 'gold' }); } b.quad('scr', bx, FU + 1.82, 0.095, 0.86, 0.38, { uvRect: UQ('name') }); pool(b, bx, FU + 1.82, 0.064, 0.5, BLUE, 0.22, 0, 0.75); }

  // gaming station (west wall, z -0.3 .. 1.9)
  const dx = -0.8, dw = L6 ? 2.4 : 2.1, dd = 0.76, dy = FU + 0.74, mw = L6 ? 1.3 : L5 ? 1.16 : 1.0, mh = mw * 0.39, mx = dx + (L6 ? 0 : -0.12);
  if (L6) { b.box('stone', dx, FU + 0.0, 0.03, 2.75, wallH, 0.05); for (const s of [-1, 1]) { b.box('glow', dx + s * 1.39, FU + 0.02, 0.02, 0.012, wallH - 0.04, 0.012, { color: COOL }); if (s < 0) halo(b, [dx - 1.395, FU + 0.03, 0.006], [dx - 1.395, FU + wallH - 0.03, 0.006], [-1, 0, 0], 0.4, COOL, 0.4, 0); }
    b.box('vc', dx, FU + 1.47, 0.085, 1.6, 0.92, 0.05, { color: 0x0d0e10, r: 0.008 }); b.quad('scr', dx, FU + 1.93, 0.1125, 1.57, 0.885, { uvRect: UQ('tv') }); halo(b, [dx - 0.75, FU + 1.47, 0.0595], [dx + 0.75, FU + 1.47, 0.0595], [0, -1, 0], 0.4, BLUE, 0.3); for (const s of [-1, 1]) halo(b, [dx + s * 0.8, FU + 1.5, 0.0595], [dx + s * 0.8, FU + 2.36, 0.0595], [s, 0, 0], 0.4, BLUE, 0.3); }
  else { framed(b, dx, FU + 1.9, 1.6, 0.65, U('pano'), { d: 0.04 }); if (L5) halo(b, [dx - 0.8, FU + 1.54, 0.006], [dx + 0.8, FU + 1.54, 0.006], [0, -1, 0], 0.35, BLUE, 0.35); }
  const wz = L6 ? 0.058 : 0.002;
  halo(b, [mx - mw / 2, dy + 0.3, wz + 0.004], [mx + mw / 2, dy + 0.3, wz + 0.004], [0, 1, 0], 0.42, BLUE, 0.5); halo(b, [mx - mw / 2, dy + 0.3, wz + 0.004], [mx + mw / 2, dy + 0.3, wz + 0.004], [0, -1, 0], 0.28, BLUE, 0.5);          // screen glow on the wall
  b.box('walnut', dx, dy - 0.04, wz + dd / 2, dw, 0.04, dd, { r: 0.012 }); b.box('glow', dx, dy - 0.032, wz + dd + 0.004, dw - 0.1, 0.008, 0.006, { color: BLUE }); halo(b, [dx - dw / 2 + 0.1, FU + 0.02, wz + dd - 0.25], [dx + dw / 2 - 0.1, FU + 0.02, wz + dd - 0.25], [0, 0, 1], 0.7, BLUE, 0.14);
  for (const s of [-1, 1]) { const X = dx + s * (dw / 2 - 0.09); if (s > 0) { b.box('vc', X - 0.12, FU + 0.05, wz + 0.36, 0.38, 0.64, 0.6, { color: 0x24262b, r: 0.008 }); for (let i = 0; i < 3; i++) { b.box('vc', X - 0.12, FU + 0.065 + i * 0.21, wz + 0.664, 0.365, 0.2, 0.012, { color: 0x2d3036, r: 0.004 }); b.box('alu', X - 0.12, FU + 0.235 + i * 0.21, wz + 0.675, 0.12, 0.01, 0.012); } b.box('alu', X - 0.12, FU, wz + 0.36, 0.34, 0.05, 0.5); } else { for (const z of [0.1, 0.66]) b.box('alu', X, FU, wz + z, 0.05, 0.7, 0.05); b.box('alu', X, FU, wz + 0.38, 0.05, 0.03, 0.56); b.box('alu', X, FU + 0.67, wz + 0.38, 0.05, 0.03, 0.56); } }
  b.col(dx, FU, wz + dd / 2, dw, 0.76, dd, 'desk');
  curved(b, mx, dy + 0.14, wz + 0.2, mw, mh, 1.5, UQ('game')); b.box('alu', mx, dy, wz + 0.2, 0.05, 0.3, 0.05); b.box('alu', mx, dy, wz + 0.25, 0.3, 0.012, 0.2, { r: 0.005 });
  { const sx = mx + mw / 2 + 0.24; b.push(sx, dy, wz + 0.3, -0.42); b.box('vc', 0, 0.09, -0.012, 0.315, 0.54, 0.022, { color: 0x101114, r: 0.006 }); b.quad('scr', 0, 0.36, 0.0015, 0.3, 0.52, { uvRect: UQ('side') }); b.box('alu', 0, 0, -0.04, 0.04, 0.3, 0.03); b.box('alu', 0, 0, -0.02, 0.2, 0.01, 0.17); b.pop(); }
  // PC: black case, glass side, three fans
  { const px = dx - dw / 2 + 0.2, pz = wz + 0.38; b.box('vc', px, dy, pz, 0.22, 0.46, 0.46, { color: 0x111216, r: 0.01 }); b.box('alu', px, dy + 0.46, pz, 0.2, 0.008, 0.42);
    for (let i = 0; i < 3; i++) { const cy = dy + 0.09 + i * 0.14; for (const [r0, c, k] of [[0.058, i % 2 ? CYAN : BLUE, 'glow'], [0.02, G(0xffffff, 0.8), 'glow']]) b.add(k, new THREE.TorusGeometry(r0, 0.005, 8, 26), { m: T4(px, cy, pz + 0.234), color: c }); for (let q = 0; q < 6; q++) b.box('alu', px, cy - 0.003, pz + 0.231, 0.09, 0.005, 0.002, { rz: q * 0.523 }); }
    b.box('glow', px + 0.112, dy + 0.05, pz + 0.19, 0.004, 0.36, 0.01, { color: CYAN }); b.box('glow', px + 0.112, dy + 0.05, pz - 0.02, 0.004, 0.012, 0.4, { color: CYAN }); }
  b.box('fab', mx, dy, wz + 0.54, 0.86, 0.004, 0.32, { color: 0x15171b, r: 0.0015 }); b.box('vc', mx - 0.08, dy + 0.004, wz + 0.54, 0.4, 0.018, 0.14, { color: 0x1c1e23, r: 0.006 });
  for (let i = 0; i < 4; i++) for (let j = 0; j < 13; j++) b.box('vc', mx - 0.08 - 0.18 + j * 0.03, dy + 0.02, wz + 0.495 + i * 0.03, 0.025, 0.009, 0.025, { color: (i * 7 + j * 3) % 11 === 0 ? 0x4a90ff : 0x3a3e47 });
  b.box('vc', mx + 0.27, dy + 0.004, wz + 0.54, 0.062, 0.03, 0.105, { color: 0x1c1e23, r: 0.014 }); b.box('glow', mx + 0.27, dy + 0.034, wz + 0.51, 0.006, 0.003, 0.03, { color: BLUE });
  for (const s of [-1, 1]) { b.box('vc', mx + s * (mw / 2 - 0.05), dy, wz + 0.33, 0.09, 0.15, 0.1, { color: 0x17181c, r: 0.01 }); b.cyl('alu', mx + s * (mw / 2 - 0.05), dy + 0.07, wz + 0.378, 0.032, 0.032, 0.006, 16, { rx: Math.PI / 2 }); }
  { const X = dx + dw / 2 - 0.16, Z = wz + 0.52; b.cyl('alu', X, dy, Z, 0.055, 0.06, 0.012, 18); b.cyl('alu', X, dy, Z, 0.007, 0.007, 0.26, 8); b.add('vc', new THREE.TorusGeometry(0.075, 0.011, 8, 20, Math.PI), { m: T4(X, dy + 0.2, Z), color: 0x1c1e23 }); for (const s of [-1, 1]) { b.cyl('fab', X + s * 0.066, dy + 0.155, Z, 0.036, 0.036, 0.034, 16, { rz: Math.PI / 2, color: 0x24262c }); b.add('glow', new THREE.TorusGeometry(0.024, 0.003, 6, 18), { m: T4(X + s * 0.088, dy + 0.172, Z).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)), color: BLUE }); } }        // headset on a stand
  b.push(dx - dw / 2 + 0.5, dy, wz + 0.6, 0.5); b.box('vc', 0, 0.006, 0, 0.12, 0.03, 0.055, { color: 0xdfe1e4, r: 0.014 }); for (const s of [-1, 1]) { b.box('vc', s * 0.055, 0.001, 0.028, 0.036, 0.032, 0.08, { color: 0xdfe1e4, r: 0.015, ry: s * 0.35 }); b.cyl('alu', s * 0.022, 0.034, 0.012, 0.009, 0.007, 0.012, 12); } b.pop();        // game controller
  b.pop();
  gamingChair(b, 0.86, FU, 0.98, -W + 0.35, 0x15171c, L6 ? 0x7a5a30 : 0x173a78);

  // east wall: wardrobe, photo wall, trophies
  b.push(X1, 0, 0, E);                                          // local x = world z
  wardrobe(b, -3.78, -2.12, FU, 2.38, 0.6, 2, lvl);
  const sx0 = 1.42, sx1 = 2.86, sm = (sx0 + sx1) / 2, sw = sx1 - sx0, sd = 0.32, ys = [0.36, 0.86, 1.3, 1.74, 2.14];
  b.box('walnut', sm, FU, 0.012, sw, 2.2, 0.02, { rot: true }); for (const x of [sx0, sm, sx1]) b.box(L6 ? 'gold' : 'alu', x, FU, sd - 0.02, 0.022, 2.2, 0.022); for (const x of [sx0, sx1]) b.box('alu', x, FU, 0.035, 0.022, 2.2, 0.022);
  b.box('walnut', sm, FU + 0.06, sd / 2, sw, 0.3, sd - 0.02, { r: 0.006 }); for (const s of [-1, 1]) b.box('alu', sm + s * 0.05, FU + 0.16, sd - 0.005, 0.012, 0.1, 0.012); b.box('alu', sm, FU, sd / 2, sw - 0.1, 0.06, sd - 0.1);
  for (const y of ys.slice(1)) { b.box('walnut', sm, FU + y - 0.028, sd / 2, sw, 0.028, sd - 0.03); b.box('glow', sm, FU + y - 0.036, 0.034, sw - 0.06, 0.008, 0.01, { color: WARM }); halo(b, [sx0 + 0.03, FU + y - 0.04, 0.0245], [sx1 - 0.03, FU + y - 0.04, 0.0245], [0, -1, 0], 0.36, WARM, 0.4, 0); }
  b.col(sm, FU, sd / 2, sw, 2.2, sd, 'shelf');
  { const Y = (i) => FU + ys[i], z = sd / 2;
    ball(b, sx0 + 0.2, Y(0), z, 0.11); ball(b, sx0 + 0.46, Y(0), z + 0.02, 0.11, 1.3); books(b, sm + 0.08, sx1 - 0.2, Y(0), z, rnd, 0.18, 0.27);
    trophy(b, sx0 + 0.18, Y(1), z, 1.7); trophy(b, sx0 + 0.48, Y(1), z, 1.3); b.box('vc', sm + 0.2, Y(1), z, 0.2, 0.05, 0.12, { color: 0x1c1e23, r: 0.004 }); ball(b, sm + 0.2, Y(1) + 0.045, z, 0.1, 2); trophy(b, sm + 0.52, Y(1), z, 1.5);
    books(b, sx0 + 0.06, sx0 + 0.44, Y(2), z, rnd, 0.17, 0.25); trophy(b, sx0 + 0.58, Y(2), z, 1.15); trophy(b, sm + 0.22, Y(2), z, 1.9); for (let i = 0; i < 3; i++) medal(b, sm + 0.45 + i * 0.09, Y(3) - 0.045, 0.06);
    if (S.models.has('horse_statue_01') && L6) b.model('horse_statue_01', sx0 + 0.3, Y(3), z, 0.5, { cast: false }); else { b.cyl('vc', sx0 + 0.3, Y(3), z, 0.05, 0.075, 0.2, 18, { color: 0xd6d1c6 }); b.cyl('vc', sx0 + 0.3, Y(3) + 0.2, z, 0.035, 0.05, 0.05, 18, { color: 0xd6d1c6 }); }
    bookPile(b, sx0 + 0.55, Y(3), z, 3, rnd, 0.2); trophy(b, sm + 0.2, Y(3), z, 1.3); ball(b, sm + 0.5, Y(3), z, 0.095, 0.9);
    books(b, sm + 0.05, sm + 0.42, Y(4), z, rnd, 0.16, 0.2); }
  if (L5) {
    b.mat('clear', { color: 0x0a0c10, rough: 0.03, transparent: true, opacity: 0.1, cast: false, env: 'int' }); b.mats.clear.envMapIntensity = 0.8;          // glass doors in front of the trophies
    for (const s of [-1, 1]) { b.box('clear', sm + s * sw / 4, FU + 0.4, sd + 0.002, sw / 2 - 0.03, 1.78, 0.008); b.box('alu', sm + s * 0.04, FU + 1.1, sd + 0.012, 0.01, 0.3, 0.012); }
    if (S.models.has('dartboard')) { const y = FU + 1.62; b.cyl('vc', -0.6, y - 0.012, 0.014, 0.34, 0.34, 0.024, 36, { rx: W, color: 0x17181b }); b.add('glow', new THREE.TorusGeometry(0.335, 0.006, 8, 48), { m: T4(-0.6, y, 0.03), color: WHITE }); b.model('dartboard', -0.6, y - 0.225, 0.052, 0, { cast: false }); for (const [x, yy, r] of [[-0.57, 0.03, 0.1], [-0.65, -0.05, -0.15]]) { rod(b, 'alu', x, y + yy, 0.075, x + r * 0.1, y + yy + 0.01, 0.15, 0.004); b.box('vc', x + r * 0.13, y + yy - 0.008, 0.17, 0.03, 0.03, 0.045, { color: 0x2a66c8 }); } }
    { const x = -1.53, y = FU + 2.19; b.box('vc', x, y, 0.028, 0.46, 0.3, 0.018, { color: 0xf2f2f0, r: 0.006 }); for (const [ex, ey, w, h] of [[0, 0.06, 0.2, 0.01], [0, 0.18, 0.2, 0.01], [-0.095, 0.06, 0.01, 0.13], [0.095, 0.06, 0.01, 0.13]]) b.box('vc', x + ex, y + ey, 0.039, w, h, 0.003, { color: 0xd8662a }); b.add('vc', new THREE.TorusGeometry(0.115, 0.007, 8, 28), { m: T4(x, y + 0.05, 0.165).multiply(new THREE.Matrix4().makeRotationX(W)), color: 0xe0601e });
      for (let i = 0; i < 12; i++) for (const s of [0.5, -0.5]) { const a = i * Math.PI / 6, c = a + s, d = a + 2 * s; rod(b, 'vc', x + Math.cos(a) * 0.113, y + 0.048, 0.165 + Math.sin(a) * 0.113, x + Math.cos(c) * 0.09, y - 0.03, 0.165 + Math.sin(c) * 0.09, 0.002); rod(b, 'vc', x + Math.cos(c) * 0.09, y - 0.03, 0.165 + Math.sin(c) * 0.09, x + Math.cos(d) * 0.07, y - 0.12, 0.165 + Math.sin(d) * 0.07, 0.002); } }        // mini hoop over the door
  }
  b.pop();

  rug(b, 1.62, FU, 0.75, 1.95, 2.9, U('rug'), lvl === 4 ? 0x8d9296 : 0x24272d);
  // punching bag: ceiling plate, four chains, stitched leather
  { const x = 2.84, z = 3.3, y = FU + 0.72; b.cyl('alu', x, CU - 0.03, z, 0.1, 0.1, 0.03, 16); for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) rod(b, 'alu', x + a * 0.02, CU - 0.03, z + c * 0.02, x + a * 0.13, FU + 1.7, z + c * 0.13, 0.005);
    const c1 = L6 ? 0x1b1c20 : 0x7a1f18; b.cyl('lea', x, y, z, 0.17, 0.17, 0.95, 26, { color: c1 }); b.sph('lea', x, FU + 1.67, z, 0.17, { sy: 0.25, ws: 22, hs: 8, color: c1 }); b.sph('lea', x, y, z, 0.17, { sy: 0.3, ws: 22, hs: 8, color: c1 }); for (const h of [0.1, 0.8]) b.cyl('lea', x, y + h, z, 0.1735, 0.1735, 0.055, 26, { color: L6 ? 0xa57842 : 0x1b1c20 }); b.colCyl(x, FU + 0.45, z, 0.24, 1.3, 'bag'); }
  // curtains at the sides of the glass
  const cur = L6 ? 0x5a5650 : L5 ? 0x737a84 : 0xaab2ba; b.box('alu', (X0 + X1) / 2, CU - 0.03, 3.87, X1 - X0 - 0.04, 0.02, 0.03); pleats(b, X0 + 0.02, 0.32, FU + 0.012, CU - 0.03, 3.87, 1, cur); pleats(b, 2.82, X1 - 0.02, FU + 0.012, CU - 0.03, 3.87, 2, cur);
  // south-west corner: ball rack + plant (4) / lounge corner (5, 6)
  if (!L5) { const x = -0.18, z = 2.62; for (const s of [-1, 1]) for (const q of [-1, 1]) b.box('alu', x + s * 0.12, FU, z + q * 0.36, 0.018, 0.86, 0.018); for (const y of [0.16, 0.5, 0.82]) { for (const s of [-1, 1]) b.box('alu', x + s * 0.085, FU + y, z, 0.014, 0.014, 0.72); if (y < 0.8) for (let i = 0; i < 3; i++) if (y < 0.3 || i < 2) ball(b, x, FU + y - 0.02, z - 0.23 + i * 0.23, 0.11, i + y * 3); } b.box('walnut', x, FU + 0.835, z, 0.28, 0.02, 0.76); b.col(x, FU, z, 0.28, 0.86, 0.76, 'rack'); b.box('vc', x, FU + 0.855, z - 0.18, 0.2, 0.1, 0.28, { color: 0xf0eee8, r: 0.03 }); b.box('vc', x + 0.01, FU + 0.86, z + 0.18, 0.11, 0.09, 0.27, { color: 0x2458b0, r: 0.035 }); bigPlant(b, 0.02, FU, 3.38, 0.95, 0.4); }
  else {
    beanBag(b, 0.2, FU, 2.62, 1.0, L6 ? 0x3a3d44 : 0x2d4c7c); if (S.models.has('Ottoman_01') && !L6) { b.model('Ottoman_01', 0.95, FU, 3.25, 0.9, { scale: 0.62, cast: false }); b.colCyl(0.95, FU, 3.25, 0.26, 0.4, 'pouf'); }
    b.cyl('alu', -0.2, FU, 3.32, 0.13, 0.14, 0.02, 24); b.cyl('alu', -0.2, FU, 3.32, 0.01, 0.01, 1.5, 8); rod(b, 'alu', -0.2, FU + 1.5, 3.32, 0.06, FU + 1.66, 3.08, 0.009); b.sph('glow', 0.06, FU + 1.55, 3.08, 0.1, { color: WARM, ws: 20, hs: 14 }); b.cyl('alu', 0.06, FU + 1.62, 3.08, 0.03, 0.05, 0.05, 14); b.colCyl(-0.2, FU, 3.32, 0.14, 1.5, 'lamp');
    if (L6) { b.push(0.98, FU, 3.2, 0); b.cyl('stone', 0, 0.36, 0, 0.24, 0.24, 0.03, 30); b.cyl('gold', 0, 0.02, 0, 0.018, 0.018, 0.34, 12); b.cyl('gold', 0, 0, 0, 0.15, 0.16, 0.02, 26); bookPile(b, -0.05, 0.39, 0.02, 2, rnd, 0.2); b.pop(); b.colCyl(0.98, FU, 3.2, 0.25, 0.4, 'table'); }
  }

  // ---------------- hall
  const HX = W1X + 0.06, white = 0xf4f2ec;
  if (!L5) cove(b, HX, 7.2, -3.8, 4.0, CU, 0.22, WARM, 'n', 0.34);
  for (const [x, z] of L5 ? [[5.3, -2.9], [5.4, 0.2], [5.9, 2.0], [5.4, 3.5]] : [[4.6, -2.9], [6.2, -2.9], [4.1, 0.2], [4.1, 2.0], [5.4, 3.5]]) down(b, x, CU, z, WARM);
  const stone = L6;
  // console + round-edged mirror: on the partition (4) or the north wall (5, 6: the stairs take the partition)
  const console_ = (cx, w) => {
    const y = FU + 0.78; b.box(stone ? 'stone' : 'walnut', cx, y, 0.17, w, 0.04, 0.32, { r: 0.008 }); b.box('walnut', cx, y - 0.13, 0.17, w - 0.06, 0.125, 0.28); b.box(L6 ? 'gold' : 'alu', cx, y - 0.07, 0.313, 0.16, 0.01, 0.012);
    for (const s of [-1, 1]) { b.box(L6 ? 'gold' : 'alu', cx + s * (w / 2 - 0.05), FU, 0.29, 0.022, 0.66, 0.022); b.box(L6 ? 'gold' : 'alu', cx + s * (w / 2 - 0.05), FU, 0.05, 0.022, 0.66, 0.022); b.box(L6 ? 'gold' : 'alu', cx + s * (w / 2 - 0.05), FU, 0.17, 0.02, 0.02, 0.22); } b.col(cx, FU, 0.17, w, 0.82, 0.33, 'sideboard');
    const T = y + 0.04; b.cyl('alu', cx - w / 2 + 0.2, T, 0.17, 0.06, 0.07, 0.02, 20); b.cyl(L6 ? 'gold' : 'alu', cx - w / 2 + 0.2, T, 0.17, 0.011, 0.011, 0.26, 10); b.cyl('shade', cx - w / 2 + 0.2, T + 0.23, 0.17, 0.08, 0.13, 0.2, 26); pool(b, cx - w / 2 + 0.2, T + 0.34, 0.006, 0.42, WARM, 0.3, 0, 1.1); pool(b, cx - w / 2 + 0.2, T + 0.003, 0.17, 0.2, WARM, 0.3, -W, 0.7);
    if (S.models.has('ceramic_vase_04')) b.model('ceramic_vase_04', cx + w / 2 - 0.22, T, 0.16, 0.5, { cast: false, scale: 0.9 }); for (let i = 0; i < 9; i++) { const a = i * 0.7 + 0.3, q = 0.06 + (i % 3) * 0.05, X = cx + w / 2 - 0.22 + Math.cos(a) * q, Z = 0.16 + Math.sin(a) * q * 0.7, Y = T + 0.52 + (i % 4) * 0.06; rod(b, 'vc', cx + w / 2 - 0.22, T + 0.27, 0.16, X, Y, Z, 0.0025); b.sph('vc', X, Y, Z, 0.017, { sy: 2.6, ws: 7, hs: 6, color: 0xd9c7a2 }); }
    bookPile(b, cx + 0.04, T, 0.17, 2, rnd, 0.25);
    return y;
  };
  b.mat('shade', { color: 0xf4e6cc, emissive: 0xffcf93, ei: 0.75, rough: 0.9, env: 'int', side: THREE.DoubleSide, cast: false });
  b.mats.frameBlack = b.mats.alu;
  const mirror = (x, y, z, w, h, ry) => { const m = addMirror(b, x, y, z, w, h, ry); m.pos.y = y; mirrors.push(m); if (b.buckets.frameBlack) { b.buckets.alu.push(...b.buckets.frameBlack); delete b.buckets.frameBlack; } };
  if (!L5) { b.push(HX, 0, 0.7, W); console_(0, 1.4); b.pop(); mirror(HX + 0.004, FU + 1.62, 0.7, 0.62, 1.1, W); bigPlant(b, 3.86, FU, 3.6, 1.0, 1.1, 0x3a3c40); }
  else { b.push(5.28, 0, Z0, 0); console_(0, 1.3); b.pop(); mirror(5.28, FU + 1.64, Z0 + 0.004, 0.62, 1.1, 0); }
  // low bench under the photo wall
  { const x = L5 ? 4.05 : 4.75, w = L5 ? 0.9 : 1.7; b.box('walnut', x, FU + 0.34, -3.6, w, 0.05, 0.36, { r: 0.01 }); for (const s of [-1, 1]) { for (const q of [-0.13, 0.13]) b.box('alu', x + s * (w / 2 - 0.08), FU, -3.6 + q, 0.024, 0.34, 0.024); b.box('alu', x + s * (w / 2 - 0.08), FU + 0.03, -3.6, 0.02, 0.02, 0.26); } b.box('fab', x - (L5 ? 0 : 0.35), FU + 0.39, -3.6, L5 ? 0.86 : 0.95, 0.06, 0.34, { color: 0x8c8577, r: 0.025 }); if (!L5) { bookPile(b, x + 0.5, FU + 0.39, -3.6, 3, rnd, 0.26); } b.col(x, FU, -3.6, w, 0.45, 0.36, 'bench'); }
  // reading corner by the north-east windows
  if (S.models.has('modern_arm_chair_01')) { b.model('modern_arm_chair_01', 6.62, FU, -3.12, -0.72, { scale: 0.88, cast: false }); b.col(6.62, FU, -3.12, 0.78, 0.8, 0.78, 'armchair'); pillow(b, 6.68, FU + 0.4, -3.2, 0.4, 0.34, 0.13, L6 ? 0xa57842 : 0x9a5a34, { rx: -0.35, ry: -0.72 }); }
  // window bench (east): walnut box, thick cushion, pillows, a throw
  { const z0 = 1.98, z1 = 3.62, zc = (z0 + z1) / 2, x = 6.94; b.box('walnut', x, FU + 0.05, zc, 0.48, 0.32, z1 - z0, { r: 0.008 }); b.box('alu', x, FU, zc, 0.4, 0.05, z1 - z0 - 0.1); for (const s of [-1, 1]) b.box('vc', x - 0.243, FU + 0.09, zc + s * 0.4, 0.006, 0.24, 0.78, { color: 0x3a2b20 }); b.box('fab', x, FU + 0.37, zc, 0.48, 0.1, z1 - z0 - 0.01, { color: 0xcfc7b8, r: 0.035 });
    b.push(x, 0, zc, E); pillow(b, -0.62, FU + 0.465, -0.1, 0.42, 0.4, 0.14, L6 ? 0x3f4a4f : navy, { rx: -0.25, ry: 0.5 }); pillow(b, 0.62, FU + 0.465, -0.1, 0.42, 0.4, 0.14, 0xc08a52, { rx: -0.25, ry: -0.5 }); pillow(b, 0.44, FU + 0.465, 0.02, 0.36, 0.3, 0.12, 0xece6da, { rx: -0.4, ry: -0.35 }); b.pop(); b.box('vc', x - 0.02, FU + 0.47, zc - 0.1, 0.18, 0.022, 0.25, { color: 0x26415f, ry: 0.3 }); b.col(x, FU, zc, 0.48, 0.47, z1 - z0, 'bench'); }
  if (L5) rug(b, 5.42, FU, 1.45, 1.15, 3.9, U('runner'), 0x5d574c); else rug(b, 5.1, FU, 1.55, 1.3, 3.8, U('runner'), 0x5d6468);
  // pendants: a cascade over the stairwell (+ one in the hall)
  const pend = L6 ? [[6.62, 0.95, 0.75], [6.86, 0.35, 1.25], [6.6, -0.2, 0.55], [6.84, -0.75, 1.0]] : L5 ? [[6.62, 0.7, 0.8], [6.84, 0.1, 1.25], [6.62, -0.55, 0.6]] : [[6.62, 0.55, 0.7], [6.84, -0.25, 1.1]], ph = 0.62;
  if (S.models.has('modern_ceiling_lamp_01')) { const sz = S.models.get('modern_ceiling_lamp_01').size.y * ph; b.instances('modern_ceiling_lamp_01', 0, pend.map(([x, z, d]) => ({ x, y: CU - d - sz, z, s: ph })), { cast: false, noTint: true }); for (const [x, z, d] of pend) { b.cyl('alu', x, CU - d - 0.02, z, 0.006, 0.006, d + 0.02, 6); b.cyl('alu', x, CU - 0.025, z, 0.06, 0.06, 0.025, 16); b.sph('glow', x, CU - d - sz + 0.035, z, 0.062, { color: G(0xffd2a0, 2.6), ws: 14, hs: 10 }); } }

  // ---------------- balcony
  { const lounge = (x, z, ry) => { b.push(x, FU, z, ry); for (const s of [-1, 1]) { b.box('alu', s * 0.36, 0, 0.3, 0.035, 0.56, 0.035); b.box('alu', s * 0.36, 0, -0.34, 0.035, 0.56, 0.035); b.box('alu', s * 0.36, 0.03, -0.02, 0.03, 0.03, 0.62); b.box('walnut', s * 0.36, 0.56, -0.02, 0.07, 0.025, 0.74, { r: 0.008 }); } b.box('alu', 0, 0.24, 0, 0.7, 0.035, 0.68); b.box('fab', 0, 0.275, 0.02, 0.66, 0.14, 0.68, { color: 0xe2dccf, r: 0.05 }); b.box('fab', 0, 0.38, -0.29, 0.66, 0.46, 0.15, { color: 0xe2dccf, r: 0.055, rx: -0.2 }); pillow(b, 0, 0.41, -0.16, 0.44, 0.3, 0.12, L6 ? 0xa57842 : 0x4f6b78, { rx: -0.35 }); b.col(0, 0, 0, 0.8, 0.8, 0.78, 'armchair'); b.pop(); };
    lounge(1.0, 4.82, 0.18); lounge(2.65, 4.82, -0.18); b.cyl('walnut', 1.83, FU + 0.4, 4.95, 0.27, 0.27, 0.03, 30); b.cyl('alu', 1.83, FU, 4.95, 0.02, 0.02, 0.4, 10); b.cyl('alu', 1.83, FU, 4.95, 0.16, 0.17, 0.015, 24); b.colCyl(1.83, FU, 4.95, 0.27, 0.45, 'table');
    b.cyl('vc', 1.75, FU + 0.43, 4.9, 0.035, 0.03, 0.09, 14, { color: 0xe9e4da }); b.cyl('vc', 1.93, FU + 0.43, 5.0, 0.035, 0.03, 0.09, 14, { color: 0x4f6b78 });
    const lantern = (x, z, h) => { const w = h * 0.5; b.box('alu', x, FU, z, w, 0.02, w); b.box('alu', x, FU + h - 0.03, z, w, 0.03, w); for (const s of [-1, 1]) for (const q of [-1, 1]) b.box('alu', x + s * (w / 2 - 0.008), FU, z + q * (w / 2 - 0.008), 0.014, h, 0.014); b.cyl('vc', x, FU + 0.02, z, w * 0.2, w * 0.2, h * 0.4, 14, { color: 0xf1e8d4 }); b.sph('glow', x, FU + 0.02 + h * 0.46, z, 0.014, { sy: 2, color: AMBER, ws: 8, hs: 8 }); b.add('alu', new THREE.TorusGeometry(w * 0.28, 0.006, 6, 18, Math.PI), { m: T4(x, FU + h, z) }); pool(b, x, FU + 0.006, z, 0.45, AMBER, 0.35); }; lantern(3.45, 4.55, 0.42); lantern(3.72, 4.75, 0.28); if (L5) lantern(0.12, 5.3, 0.34);
    const pl = (x, z, w, d, h = 0.42) => { b.box('vc', x, FU, z, w, h, d, { color: L6 ? 0x3a3c3f : 0x55585c, r: 0.012 }); b.box('vc', x, FU + h - 0.012, z, w - 0.05, 0.014, d - 0.05, { color: 0x33261c }); b.col(x, FU, z, w, h + 0.4, d, 'planter'); return FU + h; }, ls = [], ys2 = pl(-0.16, 4.75, 0.42, 0.95); for (let i = 0; i < 4; i++) ls.push({ x: -0.16 + (i % 2 ? 0.05 : -0.05), y: ys2, z: 4.42 + i * 0.22, ry: i * 1.7, s: 1.35 + (i % 2) * 0.25 }); const y2 = pl(7.05, 4.75, 0.42, 0.95); for (let i = 0; i < 4; i++) ls.push({ x: 7.05 + (i % 2 ? 0.05 : -0.05), y: y2, z: 4.42 + i * 0.22, ry: i * 2.3, s: 1.3 + (i % 2) * 0.3 }); if (L5) { const y3 = pl(4.3, 4.42, 0.8, 0.34, 0.38); for (let i = 0; i < 4; i++) ls.push({ x: 4.02 + i * 0.19, y: y3, z: 4.42, ry: i * 1.1, s: 1.15 + (i % 2) * 0.25 }); }
    b.instances('shrub_03', 0, ls, { cast: true }); }

  point(b, 1.55, FU + 2.15, 0.3, 15, 13, 0xffe6cb); point(b, 5.3, FU + 2.1, 0.6, 20, 12, 0xffdfb4);
  b.finish();
  if (b.pachira) b.instances('pachira_aquatica_01', 0, b.pachira, { cast: false, noTint: true });
  const spot = (x, z, nx, nz, id, w, h, y = 1.5) => PS(x, z, nx, nz, id, w, h, FU + y);
  const cap = makeCapture(S, mirrors);
  return { group: b.group, colliders: b.colliders, obstacles: b.obstacles, walls: b.walls, slots: {}, navPoints: [], rooms: [], lights: b.lights || [], setNight: nightOf(b), capture: cap,
    photoSpots: [spot(X1, L5 ? 0.55 : 0.2, -1, 0, 'bedroom3', L5 ? 1.5 : 2.0, 1.2), spot(1.35, Z0, 0, 1, 'bedroom3', 1.8, 0.9), ...(L5 ? [spot(4.17, Z0, 0, 1, 'hall3', 0.86, 1.1), spot(4.2, Z1, 0, -1, 'hall3', 1.1, 1.1)] : [spot(4.75, Z0, 0, 1, 'hall3', 2.0, 1.1), spot(HX, 2.4, 1, 0, 'hall3', 1.8, 1.1)])],
    dispose() { mirrors.forEach((m) => m.dispose()); b.dispose(); } };
}

// ================================================================== ground floor: guest room (4, 5) / home cinema (6)
function recliner(b, x, y, z, ry, w, c, open = true) {                     // plush cinema seat: local +z = towards the screen (arms are shared, see row)
  b.push(x, y, z, ry); const F = (X, Y, Z, ww, h, d, o = {}) => b.box('fab', X, Y, Z, ww, h, d, { color: c, r: 0.05, ...o }), iw = w - 0.24;
  b.box('vc', 0, 0, 0, w - 0.08, 0.08, 0.62, { color: 0x0f1013 }); b.box('glow', 0, 0.03, 0.318, w - 0.14, 0.012, 0.008, { color: BLUE }); halo(b, [-w / 2 + 0.08, 0.014, 0.33], [w / 2 - 0.08, 0.014, 0.33], [0, 0, 1], 0.28, BLUE, 0.35, 0.03);
  F(0, 0.08, 0.0, iw + 0.04, 0.24, 0.7); F(0, 0.29, 0.05, iw, 0.17, 0.66, { r: 0.07 }); if (open) { F(0, 0.27, 0.5, iw - 0.02, 0.11, 0.32, { rx: 0.12 }); }
  for (const [Y, h, d] of [[0.42, 0.24, 0.2], [0.63, 0.24, 0.19], [0.84, 0.23, 0.2]]) F(0, Y, -0.27 - (Y - 0.42) * 0.22, iw, h, d, { rx: -0.2, r: 0.07 });
  F(0, 0.1, -0.42, w - 0.06, 0.88, 0.1, { rx: -0.13, r: 0.03 });
  b.pop();
}
export function guestRoom(S, lvl) {
  const L5 = lvl === 5, L6 = lvl >= 6, b = new Builder(S, 'guestRoom' + lvl), rnd = rng32(91);
  roomMats(b, S, lvl); b.mat('shade', { color: 0xf4e6cc, emissive: 0xffcf93, ei: 0.75, rough: 0.9, env: 'int', side: THREE.DoubleSide, cast: false });
  const X0 = VX + 0.06, X1 = IX1, Z0 = IZ0, Z1 = HZ - 0.06, xc = (X0 + X1) / 2, zc = (Z0 + Z1) / 2;
  const AW = 1536, AH = 1024;
  const tex = b.trackTex(S.canvasTex(AW, AH, (g) => {
    if (L6) { clip(g, 0, 0, 1536, 800, (w, h) => drawStadium(g, w, h, { hz: 0.52, seed: 17, ball: [0.33, 0.8, 0.1] })); clip(g, 0, 800, 1536, 224, (w, h) => { g.fillStyle = '#c9c0ae'; g.fillRect(0, 0, w, h); }); return; }
    clip(g, 0, 0, 512, 700, (w, h) => drawAbstract(g, w, h, 14, ['#f0e9dc', '#d3bfa2', '#a9a48f', '#6d7f78', '#38484a', '#c47a4a'])); clip(g, 512, 0, 512, 700, (w, h) => drawAbstract(g, w, h, 23, ['#efe7da', '#bfc7c2', '#8fa09d', '#51676b', '#2c3d44', '#d6a25f']));
    clip(g, 1024, 0, 512, 700, (w, h) => { const r = rng32(3); g.fillStyle = L5 ? '#cfc6b6' : '#d5cfc3'; g.fillRect(0, 0, w, h); g.strokeStyle = L5 ? '#a08f74' : '#a9a294'; g.lineWidth = 5; for (let i = -9; i < 16; i++) { g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64 + 420); g.moveTo(0, i * 64 + 420); g.lineTo(w, i * 64); g.globalAlpha = 0.5; g.stroke(); } g.globalAlpha = 1; for (let i = 0; i < 60000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.06)'; g.fillRect(r() * w, r() * h, 1.6, 3); } });
    clip(g, 0, 700, 576, 324, (w, h) => drawAbstract(g, w, h, 41, ['#8ec1e6', '#7fa6b8', '#5b8a86', '#2f6a55', '#1d4a3c', '#fff1cf']));
  }));
  const uv = (x, y, w, h) => [(x + 1) / AW, 1 - (y + h - 1) / AH, (x + w - 1) / AW, 1 - (y + 1) / AH];
  const blind = (z, x0, x1, y0, y1, c) => { for (let i = 0; i < 4; i++) b.box('fab', (x0 + x1) / 2, y0 + i * 0.05, z + 0.012 * (i % 2), x1 - x0, 0.09, 0.022, { color: c, r: 0.01 }); b.box('fab', (x0 + x1) / 2, y0 + 0.2, z, x1 - x0, y1 - y0 - 0.2, 0.012, { color: c }); };

  if (!L6) {
    if (L5) b.mat('gold', { color: 0xc9a25a, metal: 0.8, rough: 0.32, emissive: 0x5d4312, ei: 0.2, env: 'int', cast: false });
    b.mat('art', { map: tex, rough: 0.85, env: 'int', cast: false });
    cove(b, X0, X1, Z0, Z1, CEIL, 0.24, WARM, 'nswe', 0.36); for (const [x, z] of [[3.6, -3.0], [3.6, -5.0], [5.9, -3.0]]) down(b, x, CEIL, z, WARM);
    // bed: head on the north wall under the photo, upholstered wall panels behind it
    const bx = 5.92, head = L5 ? 0x7d6a55 : 0x8f9a92; b.push(bx, 0, Z0, 0);
    for (let i = 0; i < 4; i++) b.box(L5 ? 'walnut' : 'fab', 4.72 + 0.61 * (i + 0.5) - bx, FL + 0.115, 0.022, 0.602, 0.86, 0.034, { color: 0xb9b2a3, rot: true, r: L5 ? 0 : 0.012 });
    b.box(L5 ? 'gold' : 'walnut', 5.94 - bx, FL + 0.978, 0.026, 2.44, 0.018, 0.05); if (L5) halo(b, [4.8 - bx, FL + 0.972, 0.044], [7.1 - bx, FL + 0.972, 0.044], [0, -1, 0], 0.4, WARM, 0.3, 0.05);
    b.push(0, 0, 0.042, 0); bed(b, FL, { w: 1.5, len: 1.95, base: L5 ? 0x5c5148 : 0x7f8a83, sheet: 0xf2efe8, duvet: L5 ? 0xd9d0c0 : 0xe4ded2, pillow: L5 ? 0xb9a88f : 0xb7bfb6, throw: L5 ? 0x7a4e30 : 0x6f8078, cushions: L5 ? [0x8a5c38, 0x3c3530] : [0x6f8078, 0xc08a5a], under: L5 ? WARM : null, head: { w: 1.6, h: 1.06, n: 7, col: head } });
    for (const [x, w] of [[4.88 - bx, 0.4], [6.95 - bx, 0.36]]) { const y = nightstand(b, x, FL, w, L5); b.cyl('vc', x, y, 0.17, 0.05, 0.06, 0.14, 22, { color: L5 ? 0x2c2a28 : 0xd8d2c5 }); b.cyl('alu', x, y + 0.14, 0.17, 0.007, 0.007, 0.05, 8); b.cyl('shade', x, y + 0.17, 0.17, 0.075, 0.1, 0.15, 26); pool(b, x, y + 0.003, 0.17, 0.18, WARM, 0.35, -W, 0.8); b.box('vc', x + (x < 0 ? 0.13 : -0.12), y, 0.28, 0.1, 0.018, 0.14, { color: 0xa8432f }); }
    b.pop(); b.pop();
    rug(b, 5.75, FL, -4.25, 2.8, 2.0, uv(1024, 0, 512, 700), L5 ? 0x8a7a60 : 0x9a958a);
    // east window: pleated curtains on a slim rail; north window: linen blind pulled up
    const cu = L5 ? 0x9c8f7e : 0xcfcabd; b.push(X1, 0, 0, E); b.box('alu', -4.52, CEIL - 0.135, 0.075, 2.5, 0.016, 0.022); pleats(b, -5.74, -5.2, FL + 0.012, CEIL - 0.13, 0.075, 1, cu); pleats(b, -3.68, -3.36, FL + 0.012, CEIL - 0.13, 0.075, 2, cu); b.pop(); blind(Z0 + 0.035, 3.36, 5.24, FL + 2.2, CEIL - 0.11, cu);
    b.push(X0, 0, 0, W);                                        // west wall, local x = -z
    if (!L5) { if (S.models.has('modern_wooden_cabinet')) b.model('modern_wooden_cabinet', 4.2, FL, 0.28, 0, { cast: false, tag: 'sideboard' }); framed(b, 3.88, FL + 1.55, 0.5, 0.684, uv(0, 0, 512, 700), { mat: 0.05 }); framed(b, 4.56, FL + 1.55, 0.5, 0.684, uv(512, 0, 512, 700), { mat: 0.05 }); if (S.models.has('ceramic_vase_04')) b.model('ceramic_vase_04', 3.3, FL + 0.68, 0.26, 0.4, { cast: false }); bookPile(b, 4.95, FL + 0.68, 0.27, 3, rnd, 0.26); }
    else {
      slats(b, 3.0, 5.8, FL + 0.115, CEIL - 0.105); for (const x of [2.985, 5.815]) { b.box('glow', x, FL + 0.13, 0.02, 0.01, 2.44, 0.012, { color: WARM }); } halo(b, [2.98, FL + 0.14, 0.006], [2.98, CEIL - 0.12, 0.006], [-1, 0, 0], 0.4, WARM, 0.35, 0);
      b.box('walnut', 4.4, FL + 0.3, 0.27, 2.3, 0.26, 0.4, { r: 0.006 }); for (let i = 0; i < 3; i++) b.box('vc', 3.64 + i * 0.76, FL + 0.32, 0.4725, 0.745, 0.22, 0.012, { color: 0x3a312a, r: 0.003 }); b.box('gold', 4.4, FL + 0.556, 0.27, 2.3, 0.008, 0.41); halo(b, [3.35, FL + 0.29, 0.05], [5.45, FL + 0.29, 0.05], [0, -1, 0], 0.26, WARM, 0.4); b.col(4.4, FL + 0.2, 0.26, 2.3, 0.36, 0.44, 'tvcab');
      b.box('vc', 4.4, FL + 0.95, 0.075, 1.3, 0.75, 0.045, { color: 0x0d0e10, r: 0.006 }); b.basic('scr', { map: tex }); b.quad('scr', 4.4, FL + 1.325, 0.0985, 1.27, 0.715, { uvRect: uv(0, 700, 576, 324) }); if (S.models.has('ceramic_vase_03')) b.model('ceramic_vase_03', 3.42, FL + 0.564, 0.27, 0, { cast: false }); bookPile(b, 5.3, FL + 0.564, 0.28, 2, rnd, 0.24);
    }
    b.pop();
    if (!L5) {                                                   // reading chair, floor lamp, little table by the north window
      if (S.models.has('modern_arm_chair_01')) { b.model('modern_arm_chair_01', 3.75, FL, -5.4, 0.35, { scale: 0.88, cast: false }); b.col(3.75, FL, -5.4, 0.78, 0.8, 0.78, 'armchair'); pillow(b, 3.72, FL + 0.4, -5.48, 0.4, 0.34, 0.13, 0xc08a5a, { rx: -0.35, ry: 0.35 }); }
      b.cyl('alu', 3.05, FL, -5.72, 0.13, 0.14, 0.02, 24); b.cyl('alu', 3.05, FL, -5.72, 0.01, 0.01, 1.4, 8); b.cyl('shade', 3.05, FL + 1.36, -5.72, 0.12, 0.17, 0.24, 28); b.colCyl(3.05, FL, -5.72, 0.14, 1.6, 'lamp');
    } else {                                                     // work desk under the window
      b.box('walnut', 3.72, FL + 0.71, -5.69, 1.6, 0.045, 0.58, { r: 0.01 }); for (const x of [3.0, 4.44]) { b.box('gold', x, FL, -5.45, 0.022, 0.71, 0.022); b.box('gold', x, FL, -5.93, 0.022, 0.71, 0.022); b.box('gold', x, FL, -5.69, 0.02, 0.02, 0.48); } b.box('walnut', 4.1, FL + 0.6, -5.69, 0.6, 0.11, 0.5); b.box('gold', 4.1, FL + 0.655, -5.435, 0.14, 0.008, 0.01); b.col(3.72, FL, -5.69, 1.6, 0.76, 0.58, 'desk');
      const T = FL + 0.755; b.box('vc', 3.72, T, -5.62, 0.34, 0.014, 0.23, { color: 0xb9bcc0, r: 0.005 }); b.box('vc', 3.72, T + 0.014, -5.63, 0.29, 0.002, 0.11, { color: 0x24262b }); b.box('vc', 3.72, T + 0.012, -5.775, 0.34, 0.225, 0.01, { color: 0x1a1b1e, rx: -0.25 }); b.push(3.72, T + 0.127, -5.7685, 0); b.quad('scr', 0, 0, 0, 0.315, 0.195, { rx: -0.25, uvRect: uv(0, 700, 576, 324) }); b.pop();
      if (S.models.has('desk_lamp_arm_01')) b.model('desk_lamp_arm_01', 3.12, T, -5.74, W, { scale: 0.6, cast: false }); bookPile(b, 4.3, T, -5.72, 3, rnd, 0.22); b.cyl('vc', 4.02, T, -5.58, 0.034, 0.03, 0.085, 16, { color: 0xe9e4da });
      if (S.models.has('dining_chair_02')) { b.model('dining_chair_02', 3.7, FL, -5.2, Math.PI + 0.25, { cast: false }); b.col(3.7, FL, -5.2, 0.46, 0.9, 0.56, 'chair'); }
    }
    // south wall: bench with a folded blanket under a wide picture
    b.push(6.15, 0, Z1, Math.PI); b.box('walnut', 0, FL + 0.36, 0.22, 1.35, 0.05, 0.38, { r: 0.01 }); for (const s of [-1, 1]) { for (const q of [0.07, 0.37]) b.box(L5 ? 'gold' : 'alu', s * 0.58, FL, q, 0.024, 0.36, 0.024); b.box(L5 ? 'gold' : 'alu', s * 0.58, FL + 0.03, 0.22, 0.02, 0.02, 0.29); } b.box('fab', 0, FL + 0.41, 0.22, 1.32, 0.075, 0.37, { color: L5 ? 0x6d5b48 : 0xa9aea2, r: 0.03 }); for (let i = 0; i < 3; i++) b.box('fab', -0.36, FL + 0.485 + i * 0.055, 0.22, 0.4 - i * 0.015, 0.055, 0.3, { color: [0xf2efe8, 0xd9d0c0, 0xf2efe8][i], r: 0.024 }); b.col(0, FL, 0.22, 1.35, 0.5, 0.38, 'bench'); framed(b, 0, FL + 1.5, 1.1, 0.619, uv(0, 700, 576, 324), { mat: 0.06 }); b.pop();
    if (S.models.has('potted_plant_02')) { b.model('potted_plant_02', 2.8, FL + 0.0, -2.5, 0.6, { scale: 0.82, cast: false }); b.colCyl(2.8, FL, -2.5, 0.22, 0.7, 'plant'); }
    point(b, 4.7, FL + 2.0, -3.9, 17, 10, 0xffe2ba);
  } else {
    // ---------------- home cinema
    const dk = 0x20242e, pn = 0x2b3240, seat = 0x4a2327, H = CEIL - FL; b.mat('gold', { color: 0xc9a25a, metal: 0.8, rough: 0.32, emissive: 0x5d4312, ei: 0.2, env: 'int', cast: false });
    b.box('fab', xc, FL + 0.001, zc, X1 - X0, 0.009, Z1 - Z0, { color: 0x1a1d28 });
    const paint = (wall, s0, s1, y0, y1, c = dk, t = 0.006, r = 0, key = 'vc') => { const s = (s0 + s1) / 2, w = s1 - s0, h = y1 - y0; if (wall === 'n') b.box(key, s, y0, Z0 + t / 2, w, h, t, { color: c, r }); if (wall === 's') b.box(key, s, y0, Z1 - t / 2, w, h, t, { color: c, r }); if (wall === 'w') b.box(key, X0 + t / 2, y0, s, t, h, w, { color: c, r }); if (wall === 'e') b.box(key, X1 - t / 2, y0, s, t, h, w, { color: c, r }); };
    paint('n', X0, 3.4, FL, CEIL); paint('n', 5.2, X1, FL, CEIL); paint('n', 3.4, 5.2, FL, FL + 1.0); paint('n', 3.4, 5.2, FL + 2.58, CEIL); paint('w', Z0, Z1, FL, CEIL, 0x14161b); paint('e', Z0, -5.2, FL, CEIL); paint('e', -3.6, Z1, FL, CEIL); paint('e', -5.2, -3.6, FL + 2.58, CEIL); paint('s', X0, 3.02, FL, CEIL); paint('s', 4.18, X1, FL, CEIL); paint('s', 3.02, 4.18, FL + 2.18, CEIL);
    paint('n', X0, X1, FL, FL + 0.125, 0x101216, 0.027); paint('e', Z0, Z1, FL, FL + 0.125, 0x101216, 0.027); paint('s', 4.18, X1, FL, FL + 0.125, 0x101216, 0.027); paint('s', X0, 3.02, FL, FL + 0.125, 0x101216, 0.027); paint('w', Z0, Z1, FL, FL + 0.125, 0x101216, 0.027);
    // ceiling: dark, with a floating star panel and a blue light line round it
    b.box('vc', xc, CEIL - 0.012, zc, X1 - X0, 0.012, Z1 - Z0, { color: 0x15171d }); const sw = X1 - X0 - 0.9, sd = Z1 - Z0 - 0.9, sy = CEIL - 0.085; b.box('vc', xc, sy, zc, sw, 0.05, sd, { color: 0x0b1020, r: 0.006 });
    for (const [x, z, w, d, nx, nz] of [[xc, zc - sd / 2, sw, 0, 0, -1], [xc, zc + sd / 2, sw, 0, 0, 1], [xc - sw / 2, zc, 0, sd, -1, 0], [xc + sw / 2, zc, 0, sd, 1, 0]]) { b.box('glow', x - nx * 0.02, sy + 0.053, z - nz * 0.02, w || 0.012, 0.012, d || 0.012, { color: BLUE }); halo(b, [x - w / 2, CEIL - 0.016, z - d / 2], [x + w / 2, CEIL - 0.016, z + d / 2], [nx, 0, nz], 0.42, BLUE, 0.26, 0.34); }
    for (let i = 0; i < 230; i++) { const x = xc + (rnd() - 0.5) * (sw - 0.1), z = zc + (rnd() - 0.5) * (sd - 0.1), q = 0.0035 + rnd() ** 4 * 0.007, g = new THREE.CircleGeometry(q, 6); b.add('glow', g, { m: T4(x, sy - 0.002, z).multiply(new THREE.Matrix4().makeRotationX(W)), color: G(rnd() < 0.3 ? 0xa9c8ff : 0xffffff, 0.7 + rnd() * 1.8) }); }
    // screen wall
    b.basic('scr', { map: tex }); b.push(X0, 0, 0, W); const sz = 4.1, W2 = 3.1, H2 = W2 / 1.92, cy = FL + 1.5;
    b.box('fab', sz, FL + 0.13, 0.018, 3.68, 2.46, 0.024, { color: 0x15171c }); b.box('vc', sz, cy - H2 / 2 - 0.03, 0.06, W2 + 0.06, H2 + 0.06, 0.05, { color: 0x08090b }); b.quad('scr', sz, cy, 0.0875, W2, H2, { uvRect: uv(0, 0, 1536, 800) });
    for (const s of [-1, 1]) { halo(b, [sz + s * (W2 / 2 + 0.02), cy - H2 / 2, 0.034], [sz + s * (W2 / 2 + 0.02), cy + H2 / 2, 0.034], [s, 0, 0], 0.28, BLUE, 0.55); halo(b, [sz - W2 / 2, cy + s * (H2 / 2 + 0.02), 0.034], [sz + W2 / 2, cy + s * (H2 / 2 + 0.02), 0.034], [0, s, 0], 0.26, BLUE, 0.55); }
    halo(b, [sz - 1.4, FL + 0.014, 0.35], [sz + 1.4, FL + 0.014, 0.35], [0, 0, 1], 1.5, G(0x5f9bff, 1.2), 0.16, 0.3);                    // light of the picture on the carpet
    b.box('walnut', sz, FL + 0.05, 0.21, 2.5, 0.36, 0.34, { r: 0.008 }); b.box('alu', sz, FL, 0.2, 2.3, 0.05, 0.26); b.box('gold', sz, FL + 0.41, 0.21, 2.5, 0.006, 0.345); for (let i = 0; i < 4; i++) b.box('fab', sz - 0.93 + i * 0.62, FL + 0.08, 0.383, 0.6, 0.3, 0.01, { color: 0x111216 }); b.box('vc', sz, FL + 0.416, 0.24, 1.05, 0.065, 0.09, { color: 0x101114, r: 0.012 }); b.box('vc', sz + 0.85, FL + 0.416, 0.21, 0.3, 0.055, 0.22, { color: 0x101114, r: 0.006 }); b.box('glow', sz + 0.78, FL + 0.44, 0.3215, 0.02, 0.004, 0.003, { color: BLUE }); b.col(sz, FL, 0.21, 2.5, 0.48, 0.36, 'tvcab');
    b.pop();
    // side walls: padded panels with light lines (north right of the window stays flat for the photo)
    const pads = (wall, s0, s1, n, y0, y1) => { const p = (s1 - s0) / n; for (let i = 0; i < n; i++) paint(wall, s0 + p * i + 0.03, s0 + p * (i + 1) - 0.03, y0, y1, i % 2 ? pn : 0x343c4c, 0.045, 0.018, 'fab'); };
    pads('s', 5.2, 7.18, 4, FL + 0.16, CEIL - 0.04); for (let i = 1; i < 4; i++) { const x = 5.2 + 0.495 * i; b.box('glow', x, FL + 0.16, Z1 - 0.012, 0.012, 2.5, 0.008, { color: AMBER }); }
    pads('n', 2.52, 3.36, 2, FL + 0.16, CEIL - 0.04); b.box('glow', 2.94, FL + 0.16, Z0 + 0.012, 0.012, 2.5, 0.008, { color: AMBER }); pads('n', 3.4, 5.2, 3, FL + 0.16, FL + 0.94);
    // blackout curtains and a half-lowered blind
    const cu = 0x3c2023; b.push(X1, 0, 0, E); b.box('alu', -4.5, CEIL - 0.1, 0.085, 2.6, 0.016, 0.022); pleats(b, -5.78, -4.95, FL + 0.012, CEIL - 0.095, 0.08, 1, cu); pleats(b, -3.86, -3.24, FL + 0.012, CEIL - 0.095, 0.08, 2, cu); b.pop(); blind(Z0 + 0.03, 3.36, 5.24, FL + 1.72, CEIL - 0.09, 0x232733);
    // two rows of three seats, shared wide arms with cup holders
    const row = (x, footrest) => { const p = 0.78, z0 = -4.36; for (let i = -1; i <= 1; i++) recliner(b, x, FL + 0.01, z0 + i * p, E, p, seat, footrest && i === 0);
      for (let i = 0; i < 4; i++) { const z = z0 + (i - 1.5) * p; b.box('fab', x + 0.02, FL + 0.05, z, 0.86, 0.5, 0.2, { color: seat, r: 0.04 }); b.box('walnut', x - 0.06, FL + 0.55, z, 0.6, 0.022, 0.17, { r: 0.008 }); b.cyl('gold', x - 0.26, FL + 0.572, z, 0.046, 0.046, 0.006, 24); b.cyl('vc', x - 0.26, FL + 0.5725, z, 0.038, 0.038, 0.008, 24, { color: 0x08090b }); }
      b.col(x + 0.05, FL, z0, 0.95, 0.95, 3 * p + 0.2, 'sofa'); };
    row(5.5, false); row(6.7, false);
    pillow(b, 5.6, FL + 0.44, -5.12, 0.36, 0.3, 0.12, 0xb98a4a, { rx: -0.35, ry: E }); b.box('fab', 5.36, FL + 0.46, -3.58, 0.34, 0.05, 0.42, { color: 0xc8bba4, r: 0.022 });
    // popcorn table
    { const x = 4.35, z = -5.38; b.cyl('walnut', x, FL + 0.44, z, 0.27, 0.27, 0.03, 32); b.cyl('gold', x, FL + 0.02, z, 0.018, 0.018, 0.42, 12); b.cyl('gold', x, FL + 0.01, z, 0.16, 0.17, 0.016, 28); b.colCyl(x, FL, z, 0.27, 0.6, 'table'); const T = FL + 0.47;
      const g = new THREE.CylinderGeometry(0.1, 0.075, 0.2, 20, 1, true), n = g.toNonIndexed(), c = new Float32Array(n.attributes.position.count * 3); for (let i = 0; i < n.attributes.position.count; i++) { const k = Math.floor(i / 6) % 2; c.set(k ? [0.55, 0.03, 0.03] : [0.85, 0.82, 0.76], i * 3); } n.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.dispose(); b.add('vc', n, { m: T4(x - 0.06, T + 0.1, z) });
      for (let i = 0; i < 46; i++) { const a = rnd() * 6.28, q = Math.sqrt(rnd()) * 0.085; b.sph('vc', x - 0.06 + Math.cos(a) * q, T + 0.19 + (0.085 - q) * 0.5 + rnd() * 0.012, z + Math.sin(a) * q, 0.014 + rnd() * 0.006, { ws: 6, hs: 5, color: rnd() < 0.3 ? 0xe9b94f : 0xf6e7bd }); }
      for (const [dx, dz, c2] of [[0.13, 0.1, 0xd8d8d6], [0.15, -0.08, 0x2a66c8]]) { b.cyl('vc', x + dx, T, z + dz, 0.036, 0.028, 0.12, 18, { color: c2 }); b.cyl('vc', x + dx, T + 0.12, z + dz, 0.038, 0.038, 0.006, 18, { color: 0xf0f0ee }); rod(b, 'vc', x + dx, T + 0.12, z + dz, x + dx + 0.012, T + 0.19, z + dz, 0.003); } }
    for (const x of [5.4475, 6.9325]) { b.box('gold', x, FL + 1.55, Z1 - 0.075, 0.07, 0.24, 0.06, { r: 0.006 }); for (const s of [1, -1]) { b.box('glow', x, FL + 1.67 + s * 0.121 - 0.002, Z1 - 0.075, 0.05, 0.004, 0.04, { color: WARM }); halo(b, [x - 0.04, FL + 1.67 + s * 0.125, Z1 - 0.05], [x + 0.04, FL + 1.67 + s * 0.125, Z1 - 0.05], [0, s, 0], 0.7, AMBER, 0.55, 0.14); } }
    point(b, 5.2, FL + 2.1, -3.2, 11, 8, 0xffc890); point(b, 3.7, FL + 1.5, -4.2, 5, 6, 0x9fc0ff);
  }
  b.finish();
  if (L6) for (const k of ['vc', 'fab', 'walnut']) selfLit(b.mats[k], 0.2);
  const nm = L6 ? 'חדר קולנוע' : 'חדר אורחים';
  return { group: b.group, colliders: b.colliders, obstacles: b.obstacles, walls: b.walls, slots: {}, lights: b.lights || [], setNight: nightOf(b),
    navPoints: [order(70, 3.6, FL, -2.6), order(71, 4.5, FL, -3.9), order(72, 3.6, FL, -2.6)], photoSpots: [PS(6.1, Z0, 0, 1, 'storage1', 1.6, L6 ? 1.0 : 0.76, FL + (L6 ? 1.5 : 1.58)), PS(X1, -2.72, -1, 0, 'storage1', 1.0, L6 ? 0.96 : 1.1)], rooms: [{ id: 'storage1', name: nm, box: new THREE.Box3(V3(X0, FL - 0.1, Z0), V3(X1, CEIL, Z1)) }],
    dispose() { b.dispose(); } };
}
