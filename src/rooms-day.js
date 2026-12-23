// Day rooms of the villa (stages 4-6): living(S, lvl) = TV lounge + conversation corner + entrance, kitchen(S, lvl) = designer kitchen + dining.
// Everything soft is one vertex-coloured fabric material, everything small one vertex-coloured paint material (one draw call each). Stone, art, rugs and signs are drawn on canvases.
import { THREE, Builder, addMirror, makeCapture, drape, rod, noCast, rng32, V3, PS, order, FL, CEIL, IX0, IX1, IZ0, IZ1, HZ, VX, GYM_DOOR } from './housekit.js';
import { LX1, LCEIL } from './villa.js';

const ZN = HZ + 0.06, ZK = HZ - 0.06;                      // living-room face and kitchen face of the wall between them
const PI = Math.PI;
const Mx = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1));

// ------------------------------------------------------------------ canvases (made once, kept on S)
function cached(S, k, make) { const c = S.dayTex ||= {}; return c[k] ||= make(); }
// polished marble with long branching veins; kinds: calacatta (white, grey + gold), nero (black, white + gold), travertine-like warm grey
function marble(S, kind) {
  return cached(S, 'marble_' + kind, () => {
    const K = { calacatta: { bg: '#f1eee8', cl: ['214,209,200', '250,248,244'], v: [['120,116,112', 0.5], ['176,140,84', 0.42]], n: 9, seed: 11 }, statuario: { bg: '#dcd7ce', cl: ['172,168,162', '238,234,226'], v: [['84,82,82', 0.75], ['168,122,58', 0.75]], n: 11, seed: 41, w: 2.1 }, nero: { bg: '#0f1012', cl: ['30,31,34', '6,6,8'], v: [['206,196,180', 0.5], ['196,150,82', 0.62]], n: 10, seed: 5 }, sand: { bg: '#8d8478', cl: ['112,103,92', '160,151,138'], v: [['222,214,200', 0.5], ['72,64,56', 0.45]], n: 12, seed: 23 } }[kind];
    const t = S.canvasTex(1024, 1024, (g, w, h) => {
      const r = rng32(K.seed); g.fillStyle = K.bg; g.fillRect(0, 0, w, h);
      const wrap = (f) => { for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { g.save(); g.translate(ox, oy); f(); g.restore(); } };
      for (let i = 0; i < 70; i++) { const x = r() * w, y = r() * h, R = 60 + r() * 190, c = K.cl[i % 2], a = 0.1 + r() * 0.16; wrap(() => { const gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, `rgba(${c},${a})`); gr.addColorStop(1, `rgba(${c},0)`); g.fillStyle = gr; g.fillRect(x - R, y - R, R * 2, R * 2); }); }
      const vein = (x, y, a, len, wd, col, al, depth) => {
        const p = [[x, y]]; let dir = a; for (let k = 0; k < len; k++) { dir += (r() - 0.5) * 0.62; dir += (a - dir) * 0.16; x += Math.cos(dir) * 17; y += Math.sin(dir) * 17; p.push([x, y]); if (depth < 2 && r() < 0.07) vein(x, y, a + (r() < 0.5 ? -1 : 1) * (0.4 + r() * 0.5), len * (0.25 + r() * 0.3) | 0, wd * 0.5, col, al * 0.75, depth + 1); }
        wrap(() => { g.lineCap = g.lineJoin = 'round'; for (const [kw, ka] of [[9, 0.06], [4.2, 0.13], [1.7, 0.4], [0.7, 0.9]]) { g.strokeStyle = `rgba(${col},${al * ka})`; for (let k = 1; k < p.length; k++) { g.lineWidth = Math.max(0.6, wd * kw * (0.55 + 0.6 * Math.sin(k * 0.37 + wd) ** 2)); g.beginPath(); g.moveTo(...p[k - 1]); g.lineTo(...p[k]); g.stroke(); } } });
      };
      for (let i = 0; i < K.n; i++) { const [c, al] = K.v[i % 3 === 2 ? 1 : 0]; vein(r() * w, r() * h, 0.95 + (r() - 0.5) * 0.5, 34 + r() * 40, (1.1 + r() * 2.4) * (K.w || 1), c, al, 0); }
      for (let i = 0; i < 18; i++) vein(r() * w, r() * h, 0.95 + (r() - 0.5) * 1.6, 12 + r() * 16, 0.5, K.v[0][0], K.v[0][1] * 0.5, 1);
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  });
}
// art atlas: 0 = wide abstract (top half), 1 arcs, 2 framed shirt of Ido, 3 ink landscape (three portrait slots below)
const ART = [[0, 0.5, 1, 1], [0, 0, 1 / 3, 0.5], [1 / 3, 0, 2 / 3, 0.5], [2 / 3, 0, 1, 0.5]];
function artTex(S) {
  return cached(S, 'art', () => S.canvasTex(1536, 1536, (g) => {
    const r = rng32(77), W = 1536, H = 768, T = 512;
    const grain = (x, y, w, h, n = 5200) => { for (let i = 0; i < n; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(40,25,10,0.05)'; g.fillRect(x + r() * w, y + r() * h, 1 + r() * 5, 1 + r() * 2); } };
    const clip = (x, y, w, h, f) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); f(); g.restore(); grain(x, y, w, h); };
    const blob = (c, pts) => { g.fillStyle = c; g.beginPath(); const n = pts.length; g.moveTo((pts[0][0] + pts[n - 1][0]) / 2, (pts[0][1] + pts[n - 1][1]) / 2); pts.forEach((p, i) => { const q = pts[(i + 1) % n]; g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }); g.fill(); };
    clip(0, 0, W, H, () => {
      g.fillStyle = '#e9e1d3'; g.fillRect(0, 0, W, H);
      blob('#c98f55', [[180, 120], [520, 40], [700, 260], [520, 520], [200, 470], [90, 300]]); blob('#23323a', [[620, 330], [900, 180], [1160, 330], [1130, 640], [820, 720], [600, 560]]);
      blob('#dcd0bb', [[430, 300], [720, 250], [880, 430], [700, 600], [450, 540]]); blob('#a8502f', [[1130, 90], [1340, 60], [1440, 220], [1330, 380], [1150, 300]]); blob('#8b9684', [[1000, 520], [1250, 430], [1460, 560], [1380, 740], [1060, 740]]);
      g.strokeStyle = '#1c1a18'; g.lineWidth = 7; g.lineCap = 'round'; for (const p of [[[120, 640], [420, 380], [760, 700], [1040, 380]], [[1040, 380], [1180, 220], [1320, 560], [1470, 330]]]) { g.beginPath(); g.moveTo(...p[0]); g.bezierCurveTo(...p[1], ...p[2], ...p[3]); g.stroke(); }
      g.fillStyle = '#c9a24b'; g.beginPath(); g.arc(1010, 200, 62, 0, 7); g.fill();
      for (let i = 0; i < 420; i++) { g.strokeStyle = `rgba(255,250,240,${0.03 + r() * 0.05})`; g.lineWidth = 1 + r() * 3; const x = r() * W, y = r() * H, a = r() * 0.5 - 0.25, l = 60 + r() * 160; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    });
    clip(0, H, T, H, () => { g.fillStyle = '#ece4d6'; g.fillRect(0, 0, T, H); for (const [R, c] of [[235, '#b9643c'], [180, '#e3c9a3'], [128, '#33474c'], [74, '#ece4d6']]) { g.fillStyle = c; g.beginPath(); g.arc(256, 520, R, PI, 0); g.fill(); g.fillRect(256 - R, 519, R * 2, 130); } g.fillStyle = '#c99c4c'; g.beginPath(); g.arc(330, 160, 58, 0, 7); g.fill(); g.fillStyle = '#ece4d6'; g.fillRect(0, 648, T, 130); });
    clip(T, H, T, H, () => {        // a football shirt behind glass
      g.fillStyle = '#efebe3'; g.fillRect(0, 0, T, H); g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(40, 40, T - 80, H - 80); g.fillStyle = '#e4ddcf'; g.fillRect(48, 48, T - 96, H - 96);
      g.save(); g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 18; g.shadowOffsetY = 8; g.fillStyle = '#17366e'; g.beginPath(); g.moveTo(190, 150); g.quadraticCurveTo(256, 196, 322, 150); g.lineTo(392, 184); g.lineTo(450, 318); g.lineTo(386, 350); g.lineTo(372, 316); g.lineTo(378, 640); g.quadraticCurveTo(256, 662, 134, 640); g.lineTo(140, 316); g.lineTo(126, 350); g.lineTo(62, 318); g.lineTo(120, 184); g.closePath(); g.fill(); g.restore();
      g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 3; for (const x of [170, 214, 300, 346]) { g.beginPath(); g.moveTo(x, 330); g.quadraticCurveTo(x + 10, 480, x - 4, 640); g.stroke(); } g.strokeStyle = '#f0c24a'; g.lineWidth = 9; g.beginPath(); g.moveTo(190, 152); g.quadraticCurveTo(256, 200, 322, 152); g.stroke(); g.beginPath(); g.moveTo(72, 308); g.lineTo(130, 338); g.moveTo(440, 308); g.lineTo(382, 338); g.stroke();
      g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff'; g.font = 'bold 62px "Arial Hebrew", Arial, sans-serif'; g.fillText('עידו', 256, 268); g.font = 'bold 230px Arial, sans-serif'; g.fillText('10', 256, 436);
    });
    clip(T * 2, H, T, H, () => {
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#efe7da'); gr.addColorStop(1, '#d9cdb9'); g.fillStyle = gr; g.fillRect(0, 0, T, H); g.fillStyle = '#c4683a'; g.beginPath(); g.arc(350, 190, 62, 0, 7); g.fill();
      [['rgba(90,110,116,0.35)', 380, 120], ['rgba(62,84,92,0.55)', 470, 110], ['rgba(34,50,57,0.85)', 580, 90]].forEach(([c, y, a], k) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= T; x += 8) g.lineTo(x, y - a * (0.5 + 0.5 * Math.sin(x * 0.012 + k * 2)) - 14 * Math.sin(x * 0.05 + k) - r() * 5); g.lineTo(T, H); g.fill(); });
    });
  }));
}
// woven rugs: 0 soft lines, 1 arcs + border, 2 persian-modern faded medallion
function rugTex(S, kind) {
  return cached(S, 'rug' + kind, () => S.canvasTex(1024, 768, (g, w, h) => {
    const r = rng32(31 + kind), P = [['#cfc6b7', '#b5aa99', '#e2dacd', '#8f8778'], ['#e6ddcd', '#b8754e', '#4a5a5c', '#c9b28d'], ['#e8dfcf', '#a98d62', '#31474a', '#cbb893']][kind];
    g.fillStyle = P[0]; g.fillRect(0, 0, w, h);
    if (kind === 0) for (let i = 0; i < 26; i++) { g.strokeStyle = P[1 + i % 2]; g.globalAlpha = 0.6; g.lineWidth = 3 + r() * 4; g.beginPath(); for (let x = 0; x <= w; x += 16) g.lineTo(x, 20 + i * 29 + Math.sin(x * 0.011 + i * 0.55) * 13); g.stroke(); }
    if (kind === 1) { for (const [x, y, R, c] of [[180, 768, 420, 1], [180, 768, 330, 0], [180, 768, 250, 3], [860, 0, 380, 2], [860, 0, 290, 0], [860, 0, 210, 3]]) { g.fillStyle = P[c]; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); } g.strokeStyle = P[2]; g.lineWidth = 5; g.beginPath(); g.moveTo(0, 250); g.bezierCurveTo(350, 80, 600, 640, 1024, 480); g.stroke(); }
    if (kind === 2) { g.strokeStyle = P[1]; for (const [m, lw] of [[26, 10], [46, 3], [92, 5]]) { g.lineWidth = lw; g.strokeRect(m, m, w - 2 * m, h - 2 * m); } for (let i = 0; i < 40; i++) { const t = i / 40, x = 70 + t * (w - 140); for (const y of [69, h - 69]) { g.fillStyle = P[i % 2 ? 2 : 1]; g.save(); g.translate(x, y); g.rotate(PI / 4); g.fillRect(-8, -8, 16, 16); g.restore(); } } g.save(); g.translate(w / 2, h / 2); for (const [R, c, n] of [[270, 3, 16], [225, 0, 16], [190, 1, 12], [150, 0, 12], [116, 2, 8], [66, 3, 8], [30, 0, 8]]) { g.fillStyle = P[c]; g.beginPath(); for (let k = 0; k <= 180; k++) { const a = k / 180 * PI * 2, q = R * (1 + 0.028 * Math.cos(a * n)); g.lineTo(Math.cos(a) * q * 1.35, Math.sin(a) * q); } g.fill(); } g.restore(); }
    g.globalAlpha = 1; for (let i = 0; i < 26000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(60,45,30,0.08)'; g.fillRect(r() * w, r() * h, 2 + r() * 5, 1.5); }
    if (kind) for (let i = 0; i < 60; i++) { const x = r() * w, y = r() * h, R = 30 + r() * 90, q = g.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, 'rgba(236,228,212,0.20)'); q.addColorStop(1, 'rgba(236,228,212,0)'); g.fillStyle = q; g.fillRect(x - R, y - R, 2 * R, 2 * R); }
  }));
}
function fireTex(S) {
  return cached(S, 'fire', () => S.canvasTex(1024, 160, (g, w, h) => {
    const r = rng32(9); g.fillStyle = '#050302'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'lighter';
    const gl = g.createLinearGradient(0, h, 0, 0); gl.addColorStop(0, 'rgba(255,110,20,0.55)'); gl.addColorStop(0.45, 'rgba(120,34,4,0.25)'); gl.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gl; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 120; i++) { const x = r() * w, fh = h * (0.35 + r() * 0.6), fw = 10 + r() * 26, s = (r() - 0.5) * 30, q = g.createLinearGradient(0, h, 0, h - fh); q.addColorStop(0, 'rgba(255,170,60,0.34)'); q.addColorStop(0.35, 'rgba(255,96,14,0.26)'); q.addColorStop(1, 'rgba(160,30,0,0)'); g.fillStyle = q; for (const o of [-w, 0, w]) { g.beginPath(); g.moveTo(x + o - fw / 2, h); g.quadraticCurveTo(x + o - fw * 0.55, h - fh * 0.5, x + o + s, h - fh); g.quadraticCurveTo(x + o + fw * 0.7, h - fh * 0.45, x + o + fw / 2, h); g.fill(); } }
  }));
}

// ------------------------------------------------------------------ materials of both rooms
const PAL = {
  4: { sofa: 0xb9b1a4, soft2: 0x8f9a94, acc: [0x8c6756, 0xe6ddcc, 0x5f7d84, 0xc2a176], throw: 0x84604f, drape: 0xe4dccd, chair: 0xa8a297, seat: 0x7d8682, front: 0xf2efe8, tall: 'oak', slab: 'sand', isl: 'calacatta' },
  5: { sofa: 0xe2d8c8, soft2: 0xa5836a, acc: [0x7f5443, 0xb09a7a, 0x3d5358, 0xf1eadf], throw: 0x6e4b3f, drape: 0xddd3c2, chair: 0x8f6750, seat: 0xcbbfac, front: 0x59625c, tall: 'wood', slab: 'nero', isl: 'calacatta' },
  6: { sofa: 0xefe7d9, soft2: 0x2f5a4f, acc: [0x2f5a4f, 0x9c8864, 0xd2c1a6, 0x5f4336], throw: 0x94805c, drape: 0xe9e0cf, chair: 0x2f5a4f, seat: 0xe5dccb, front: 0x24262a, tall: 'wood', slab: 'statuario', isl: 'nero' },
};
function dayMats(b, lvl) {
  const S = b.S;
  b.mat('ao', { basic: true });
  b.mat('paint', { color: 0xffffff, vcol: true, rough: 0.5, env: 'int' });
  b.mat('cloth', { tex: 'fabric_pattern_07', noMap: true, tile: [0.34, 0.34], vcol: true, rough: 1, noRough: true, env: 'int', normal: 0.9, side: THREE.DoubleSide });
  b.mat('frameBlack', { color: 0x17181b, metal: 0.55, rough: 0.42, env: 'int' });
  b.mat('gloss', { color: 0x08090b, rough: 0.12, metal: 0.1, env: 'int', envK: 0.3 });
  b.mat('wood', { tex: 'natural_walnut_veneer', tile: [1.3, 1.3], color: [0.52, 0.34, 0.22], env: 'int', noRough: true, rough: 0.5, normal: 0.5 });
  b.mat('brass', { color: lvl === 4 ? 0x9b9d9f : 0xb68d55, metal: 0.62, rough: 0.34, env: 'int', envK: 0.45 }).envMapIntensity = 0.6;
  b.mat('led', { color: 0xfff1da, emissive: 0xffd7a0, ei: 1.1, cast: false, receive: false });
  b.mat('glow', { color: 0xf6e7cb, emissive: 0xffcf94, ei: 0.75, rough: 0.8, cast: false, side: THREE.DoubleSide });
  b.mat('art', { map: artTex(S), rough: 0.7, env: 'int', cast: false });
}
const dayNight = (b, extra) => (on) => { b.mats.led.emissiveIntensity = on ? 2.6 : 1.1; b.mats.glow.emissiveIntensity = on ? 1.7 : 0.75; extra?.(on); };
const lamp = (b, x, y, z, I, dist, c = 0xffdcae) => { const l = new THREE.PointLight(c, I, dist, 2); l.position.set(x, y, z); b.light(l); };

// ------------------------------------------------------------------ soft shapes
// upholstery cushion: rounded edges and a crowned top; bottom centre at (x, y0, z)
function cushion(b, x, y0, z, w, h, d, o = {}) {
  const N = 10, g = new THREE.BoxGeometry(2, 2, 2, N, 4, N), p = g.attributes.position, n = g.attributes.normal, r = Math.min(o.r ?? 0.055, h / 2 - 1e-3), bl = o.bulge ?? 0.02;
  const q = (t) => Math.sign(t) * (1 - (1 - Math.abs(t)) ** 2), H = [w / 2, h / 2, d / 2], v = new THREE.Vector3(), e = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const u = q(p.getX(i)), t = p.getY(i), s = q(p.getZ(i)); v.set(u * H[0], t * H[1], s * H[2]); e.set(...[0, 1, 2].map((k) => Math.max(-(H[k] - r), Math.min(H[k] - r, v.getComponent(k)))));
    const dir = v.clone().sub(e); if (dir.lengthSq() < 1e-12) dir.set(n.getX(i), n.getY(i), n.getZ(i)); dir.normalize(); v.copy(e).addScaledVector(dir, r);
    if (t > 0) { v.y += bl * t * (1 - u * u) * (1 - s * s); dir.x += 2 * bl * u * (1 - s * s) / H[0] * Math.max(0, dir.y); dir.z += 2 * bl * s * (1 - u * u) / H[2] * Math.max(0, dir.y); dir.normalize(); }
    p.setXYZ(i, v.x, v.y, v.z); n.setXYZ(i, dir.x, dir.y, dir.z);
  }
  b.add(o.key || 'cloth', g, { color: o.color, m: Mx(x, y0 + h / 2, z, o.ry, o.rx, o.rz) });
}
// scatter pillow with pinched corners; centre at (x, y, z), standing in the xy plane before rotation
function pillow(b, x, y, z, w, h, t, color, ry = 0, rx = 0, rz = 0) {
  for (const s of [1, -1]) {
    const g = new THREE.PlaneGeometry(w, h, 10, 10), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) / w * 2, v = p.getY(i) / h * 2, k = Math.max(0, (1 - u ** 4) * (1 - v ** 4)); p.setXYZ(i, p.getX(i) * (1 - 0.07 * (1 - v * v)), p.getY(i) * (1 - 0.07 * (1 - u * u)), t / 2 * Math.sqrt(k)); }
    if (s < 0) g.rotateY(PI); g.computeVertexNormals(); b.add('cloth', g, { color, m: Mx(x, y, z, ry, rx, rz) });
  }
}
// curved upholstered shell (tub-chair / dining-chair / stool back): radius r, thickness t, open towards +z
function shell(b, x, y0, z, r, t, h, arc, ry, color, lean = 0, key = 'cloth') {
  const pts = [], n = 6, k = t / 2; for (let i = 0; i <= n; i++) { const a = i / n * PI; pts.push([Math.cos(a) * k, h - k + Math.sin(a) * k]); } for (let i = 0; i <= n; i++) { const a = PI + i / n * PI; pts.push([Math.cos(a) * k, k + Math.sin(a) * k]); } pts.push(pts[0]);
  const prof = pts.map(([px, py]) => new THREE.Vector2(r + px + lean * py, py)), g = new THREE.LatheGeometry(prof.slice().reverse(), 24, PI - arc / 2, arc); b.add(key, g, { color, m: Mx(x, y0, z, ry) });
  for (const s of [-1, 1]) { const sh = new THREE.Shape(prof), c = new THREE.ShapeGeometry(sh), a = PI + s * arc / 2; b.add(key, c, { color, m: Mx(x, y0, z, ry + a - PI / 2) }); }      // end caps
}
const disc = (b, key, x, y, z, r, h, o = {}) => b.cyl(key, x, y, z, r, r, h, o.seg ?? 36, o);
const tube = (b, key, pts, r, seg = 24, o = {}) => b.add(key, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, 8), o);
// round seat cushion with a piped edge
function puck(b, x, y, z, r, h, color) { const k = h * 0.45; b.add('cloth', new THREE.LatheGeometry([[0, 0], [r - k, 0], [r - k * 0.3, k * 0.3], [r, k], [r, h - k], [r - k * 0.3, h - k * 0.3], [r - k, h], [r * 0.5, h + 0.02], [0, h + 0.026]].map((p) => new THREE.Vector2(...p)), 40), { color, m: Mx(x, y, z) }); }
function tubChair(b, x, z, ry, color, s = 1) {
  b.push(x, FL, z, ry); disc(b, 'brass', 0, 0, 0, 0.25, 0.018); b.cyl('brass', 0, 0.018, 0, 0.035, 0.035, 0.12, 12);
  b.cyl('cloth', 0, 0.13, 0, 0.39 * s, 0.35 * s, 0.17, 32, { color }); shell(b, 0, 0.13, 0, 0.37 * s, 0.13, 0.56, 4.1, 0, color, 0.05); puck(b, 0, 0.29, 0.03, 0.345 * s, 0.15, color); b.pop();
  b.push(x, FL, z, ry); b.colCyl(0, 0, 0, 0.43 * s, 0.7, 'armchair'); b.pop();
}
// round knitted pouf: fat lathe body with ribs and a button
function pouf(b, x, z, r, color) { const g = new THREE.LatheGeometry([[0, 0], [0.72, 0], [0.9, 0.05], [1, 0.16], [1.02, 0.22], [0.97, 0.31], [0.84, 0.375], [0.6, 0.405], [0.3, 0.4], [0, 0.385]].map(([a, h]) => new THREE.Vector2(a * r, h)), 72), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 - 0.028 * Math.abs(Math.sin(a * 9)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals(); b.add('cloth', g, { color, m: Mx(x, FL + 0.004, z) }); b.cyl('cloth', x, FL + 0.38, z, 0.03, 0.035, 0.014, 14, { color }); }
function diningChair(b, x, z, ry, color, leg = 'frameBlack') {
  b.push(x, FL, z, ry); cushion(b, 0, 0.4, 0.01, 0.46, 0.085, 0.46, { r: 0.04, bulge: 0.015, color }); shell(b, 0, 0.44, 0, 0.225, 0.045, 0.39, 2.75, 0, color, 0.12);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) rod(b, leg, sx * 0.17, 0.41, sz * 0.16, sx * 0.215, 0, sz * 0.21, 0.012); b.box(leg, 0, 0.385, 0, 0.36, 0.02, 0.34); b.col(0, 0, 0, 0.46, 0.85, 0.48, 'chair'); b.pop();
}
function barStool(b, x, z, color, leg = 'frameBlack') {          // faces north (the island)
  b.push(x, FL, z, PI); b.cyl('cloth', 0, 0.62, 0, 0.195, 0.185, 0.07, 28, { color }); shell(b, 0, 0.66, 0, 0.185, 0.04, 0.24, 2.7, 0, color, 0.1);
  for (let k = 0; k < 4; k++) { const a = PI / 4 + k * PI / 2; rod(b, leg, Math.cos(a) * 0.12, 0.62, Math.sin(a) * 0.12, Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2, 0.011); } b.add(leg, new THREE.TorusGeometry(0.168, 0.009, 6, 28), { m: Mx(0, 0.24, 0, 0, PI / 2) }); b.colCyl(0, 0, 0, 0.19, 0.9, 'chair'); b.pop();
}
// framed picture; (x, z) = point on the wall face, ry = facing direction
function art(b, slot, x, cy, z, ry, w, h, frame = 'frameBlack', dp = 0.035) {
  b.push(x, cy, z, ry); const f = 0.022; b.box(frame, 0, -h / 2 - f, dp / 2 + 0.002, w + f * 2, h + f * 2, dp); b.quad('art', 0, 0, dp + 0.006, w, h, { uvRect: ART[slot] }); b.pop();
}
// vertical slats on a dark board; faces local +z at (x0..x1), wall face z
function slats(b, key, x0, x1, y0, y1, z, step = 0.052, sw = 0.032) {
  b.box('frameBlack', (x0 + x1) / 2, y0, z + 0.016, x1 - x0, y1 - y0, 0.03); const n = Math.floor((x1 - x0) / step), m = (x1 - x0 - (n - 1) * step) / 2; for (let i = 0; i < n; i++) b.box(key, x0 + m + i * step, y0, z + 0.046, sw, y1 - y0, 0.032, { rot: true });
}
// row of books, spine towards +z (local); returns the end x
const BOOKC = [0x8d3b2c, 0x2e4a54, 0xc9a05a, 0xe8e0d0, 0x3e5a48, 0x1f2328, 0xb9a88c, 0x6b4a3a];
function books(b, x, y, z, n, rnd, hmax = 0.26, d = 0.17) { for (let i = 0; i < n; i++) { const w = 0.02 + rnd() * 0.022, h = hmax * (0.72 + rnd() * 0.28); b.box('paint', x + w / 2, y, z, w, h, d * (0.85 + rnd() * 0.15), { color: BOOKC[(rnd() * 8) | 0], r: 0.003, rz: i === n - 1 && n > 4 ? 0.12 : 0 }); x += w + 0.002; } return x; }
function bookStack(b, x, y, z, n, rnd, ry = 0) { for (let i = 0; i < n; i++) { const h = 0.022 + rnd() * 0.014, w = 0.3 - i * 0.02; b.box('paint', x, y, z, w, h, w * 0.72, { color: BOOKC[(rnd() * 8) | 0], ry: ry + (rnd() - 0.5) * 0.35 }); b.box('paint', x, y + 0.004, z, w - 0.008, h - 0.008, w * 0.72 + 0.003, { color: 0xf1ebdf, ry: ry }); y += h + 0.001; } return y; }
const LATHE = { vase: [[0, 0], [0.06, 0], [0.105, 0.06], [0.12, 0.14], [0.1, 0.23], [0.05, 0.3], [0.038, 0.35], [0.05, 0.38], [0.042, 0.38], [0.03, 0.35]], bowl: [[0, 0], [0.06, 0], [0.07, 0.012], [0.13, 0.05], [0.165, 0.1], [0.158, 0.1], [0.12, 0.056], [0, 0.024]], jar: [[0, 0], [0.055, 0], [0.06, 0.01], [0.06, 0.13], [0.052, 0.14], [0.052, 0.15], [0.03, 0.16], [0, 0.165]], cup: [[0, 0], [0.03, 0], [0.038, 0.01], [0.042, 0.08], [0.037, 0.08], [0.033, 0.014], [0, 0.012]], pot: [[0, 0], [0.15, 0], [0.19, 0.06], [0.2, 0.36], [0.18, 0.36], [0.18, 0.33], [0, 0.33]], cone: [[0, 0], [0.045, 0], [0.09, 0.09], [0.1, 0.24], [0.092, 0.24], [0.08, 0.1], [0, 0.03]] };
const turned = (b, kind, x, y, z, s, color, key = 'paint', sy = 1) => b.add(key, new THREE.LatheGeometry(LATHE[kind].map(([r, h]) => new THREE.Vector2(r * s, h * s * sy)), 28), { color, m: Mx(x, y, z) });
function cup(b, x, y, z) { b.push(x, y, z); disc(b, 'brass', 0, 0, 0, 0.055, 0.02, { seg: 20 }); b.cyl('brass', 0, 0.02, 0, 0.012, 0.02, 0.1, 10); turned(b, 'cone', 0, 0.1, 0, 0.75, 0, 'brass'); for (const s of [-1, 1]) b.add('brass', new THREE.TorusGeometry(0.035, 0.006, 6, 16), { m: Mx(s * 0.075, 0.22, 0) }); b.pop(); }
// potted floor plants (same scan for all of them = one instanced draw per part)
function pots(b, list, variant) { b.instances('pachira_aquatica_01', variant, list.map(([x, z, s, ry]) => ({ x, y: FL + 0.33 * s * 1.15, z, ry, s })), { noTint: true }); for (const [x, z, s, , c] of list) { turned(b, 'pot', x, FL, z, s * 1.05, c); disc(b, 'paint', x, FL + 0.35 * s, z, 0.18 * s, 0.01, { color: 0x3a2c20, seg: 20 }); b.colCyl(x, FL, z, 0.23 * s, 1.5, 'plant'); } }
function curtains(b, list, y1, z, color, seed = 3) { list.forEach(([a, c], i) => drapeC(b, a, c, FL + 0.015, y1, z, seed + i, color)); }
function drapeC(b, a, c, y0, y1, z, seed, color) { const add = b.add; b.add = function (k, g, o) { return add.call(this, k, g, { ...o, color }); }; try { drape(b, 'cloth', a, c, y0, y1, z, seed); } finally { b.add = add; } }
function downlights(b, list, y) { for (const [x, z] of list) { disc(b, 'frameBlack', x, y - 0.008, z, 0.062, 0.01, { seg: 18 }); disc(b, 'led', x, y - 0.012, z, 0.042, 0.006, { seg: 16 }); } }
// dropped ceiling border with a light line on its inner edge
function cove(b, x0, x1, z0, z1, y, w = 0.42, dr = 0.1) {
  const c = 0xf7f5f0, F = (xa, xb, za, zb) => b.box('paint', (xa + xb) / 2, y - dr, (za + zb) / 2, xb - xa, dr - 0.002, zb - za, { color: c });
  F(x0, x1, z0, z0 + w); F(x0, x1, z1 - w, z1); F(x0, x0 + w, z0 + w, z1 - w); F(x1 - w, x1, z0 + w, z1 - w);
  const L = (xa, xb, za, zb) => b.box('led', (xa + xb) / 2, y - dr + 0.03, (za + zb) / 2, xb - xa, 0.022, zb - za), a = x0 + w, e = x1 - w, f = z0 + w, g = z1 - w;
  L(a, e, f, f + 0.012); L(a, e, g - 0.012, g); L(a, a + 0.012, f + 0.012, g - 0.012); L(e - 0.012, e, f + 0.012, g - 0.012);
}

// ================================================================== LIVING ROOM
const FXL = -7.18, FXR = -2.55, FC = -4.865;               // the TV wall (x range, centre); bare plaster to the east of it (family photo)
function tvWall(b, S, lvl, rnd) {
  const E = lvl >= 6, L5 = lvl >= 5, Y1 = E ? LCEIL - 0.15 : L5 ? CEIL - 0.102 : CEIL - 0.002, SW = E ? 1.5 : 1.38, D = L5 ? 0.3 : 0.06, zf = ZN + D, xl = FC - SW, xr = FC + SW;
  slats(b, 'wood', FXL, xl - 0.035, FL, Y1, ZN); slats(b, 'wood', xr + 0.035, FXR, FL, Y1, ZN);
  for (const x of [xl - 0.018, xr + 0.018]) { b.box('frameBlack', x, FL, ZN + 0.02, 0.034, Y1 - FL, 0.036); b.box('led', x, FL + 0.05, ZN + 0.04, 0.014, Y1 - FL - 0.08, 0.01); }
  b.box('frameBlack', FXR + 0.012, FL, ZN + 0.032, 0.02, Y1 - FL, 0.064);
  const ty = L5 ? FL + 1.67 : FL + 1.42, tw = E ? 2.1 : L5 ? 1.9 : 1.66, th = tw * 0.5625;
  if (L5) {          // chimney breast in stone with a long linear fire
    const fw = E ? 2.1 : 1.8, f0 = FL + 0.52, f1 = FL + 0.86, G = (x0, x1, y0, y1) => b.box('slab', (x0 + x1) / 2, y0, ZN + D / 2, x1 - x0, y1 - y0, D);
    G(xl, xr, FL, f0); G(xl, FC - fw / 2, f0, f1); G(FC + fw / 2, xr, f0, f1); G(xl, xr, f1, Y1);
    b.box('frameBlack', FC, f0, ZN + 0.012, fw, f1 - f0, 0.02); b.quad('fire', FC, f0 + 0.16, ZN + 0.04, fw - 0.02, 0.3, { uvRect: [0, 0, 1, 1] }); b.box('frameBlack', FC, f0 + 0.001, zf - 0.13, fw, 0.02, 0.24);
    for (let i = 0; i < 26; i++) { const x = FC - fw / 2 + 0.08 + i * (fw - 0.16) / 25; b.box(i % 3 ? 'paint' : 'ember', x, f0 + 0.02, zf - 0.16 + rnd() * 0.08, 0.045 + rnd() * 0.05, 0.03 + rnd() * 0.02, 0.04, { ry: rnd() * 3, r: 0.012, color: 0x2a211c }); }
    for (const [x, y, w, h] of [[FC, f0 - 0.012, fw + 0.024, 0.012], [FC, f1, fw + 0.024, 0.012], [FC - fw / 2 - 0.006, f0, 0.012, f1 - f0], [FC + fw / 2 + 0.006, f0, 0.012, f1 - f0]]) b.box('brass', x, y, zf + 0.002, w, h, 0.012);
    if (E) for (const y of [CEIL - 0.0, 4.55]) b.box('brass', FC, y, zf + 0.001, SW * 2, 0.008, 0.006);          // joints between the big slabs
    b.col(FC, FL, ZN + D / 2, SW * 2, 2.6, D, 'wall');
  } else { b.box('slab', FC, FL, ZN + D / 2, SW * 2, Y1 - FL, D); b.box('frameBlack', FC, FL + 1.95, zf + 0.001, SW * 2, 0.004, 0.003); }
  b.box('led', FC, ty - th / 2 - 0.012, zf + 0.012, tw + 0.024, th + 0.024, 0.008); b.box('gloss', FC, ty - th / 2, zf + 0.03, tw, th, 0.045, { r: 0.008 }); b.box('frameBlack', FC, ty - th / 2 + 0.1, zf + 0.006, tw * 0.6, th - 0.2, 0.012);
  // floating cabinet / stone hearth with a light line under it
  const cy = FL + 0.2, ch = L5 ? 0.16 : 0.3, cd = L5 ? 0.5 : 0.42, cw = FXR - FXL - 0.2;
  if (L5) { b.box('slab', FC, cy, ZN + 0.02 + cd / 2, cw, ch, cd, { r: 0.006 }); } else {
    b.box('frameBlack', FC, cy, ZN + 0.06 + (cd - 0.08) / 2, cw, ch, cd - 0.08); for (let i = 0; i < 5; i++) b.box('wood', FC - cw / 2 + cw / 5 * (i + 0.5), cy + 0.004, ZN + cd - 0.01, cw / 5 - 0.006, ch - 0.034, 0.02); b.box('slab', FC, cy + ch, ZN + 0.07 + (cd - 0.06) / 2, cw + 0.02, 0.022, cd - 0.05, { r: 0.004 });
  }
  b.box('led', FC, cy - 0.012, ZN + 0.16, cw - 0.2, 0.012, 0.02); b.col(FC, FL, ZN + 0.02 + cd / 2, cw, 0.52, cd, 'tvcab');
  const top = cy + ch + (L5 ? 0 : 0.022), zc = ZN + (L5 ? 0.3 : 0.26);
  if (!L5) { b.box('gloss', FC, top, zc + 0.02, 0.95, 0.06, 0.09, { r: 0.02 }); }
  turned(b, 'vase', FXL + 0.42, top, zc, 1.25, 0xe9e2d6); turned(b, 'vase', FXL + 0.72, top, zc + 0.05, 0.8, 0x33373a); bookStack(b, FXR - 0.85, top, zc, 3, rnd, 0.1);
  for (let k = 0; k < 7; k++) { const a = k * 0.9; tube(b, 'paint', [[FXL + 0.42, top + 0.45, zc], [FXL + 0.42 + Math.cos(a) * 0.05, top + 0.7, zc + Math.sin(a) * 0.04], [FXL + 0.42 + Math.cos(a) * 0.17, top + 0.95 + (k % 3) * 0.09, zc + 0.03 + Math.sin(a) * 0.08]], 0.004, 8, { color: 0x8a6f4d }); for (let j = 0; j < 5; j++) b.sph('paint', FXL + 0.42 + Math.cos(a) * (0.06 + j * 0.025), top + 0.72 + j * (0.055 + (k % 3) * 0.018), zc + 0.03 + Math.sin(a) * (0.05 + j * 0.008), 0.014, { ws: 6, hs: 5, color: 0xefe6d4, sy: 1.5 }); }
  if (E) b.model('marble_bust_01', FXR - 0.4, top, zc, 0.25, { scale: 1.05, cast: false }); else cup(b, FXR - 0.42, top, zc); if (L5 && !E) { cup(b, FXR - 0.62, top, zc + 0.08); }
  // console and controller for the games evenings
  if (!L5) b.box('paint', FC + 1.1, top, zc, 0.3, 0.05, 0.22, { r: 0.012, color: 0xeeeeee });
}
function lSofa(b, P, x0, x1, zb, zf, zch) {          // L sofa: back towards the garden glass (zb), chaise on the west side reaching north to zch
  const c = P.sofa, len = x1 - x0, cx = (x0 + x1) / 2, d = zb - zf, A = 0.2, CW = 1.02, y = FL;
  b.box('frameBlack', cx, y, (zb + zf) / 2 + 0.03, len - 0.14, 0.07, d - 0.16); b.box('frameBlack', x0 + CW / 2, y, (zf + zch) / 2, CW - 0.14, 0.07, zf - zch);
  cushion(b, cx, y + 0.07, (zb + zf) / 2, len, 0.2, d, { r: 0.04, bulge: 0, color: c }); cushion(b, x0 + CW / 2, y + 0.07, (zf + zch) / 2 + 0.1, CW, 0.2, zf - zch + 0.2, { r: 0.04, bulge: 0, color: c });
  cushion(b, cx, y + 0.24, zb - 0.1, len, 0.44, 0.2, { r: 0.07, bulge: 0, color: c }); cushion(b, x1 - A / 2, y + 0.24, (zb + zf) / 2, A, 0.32, d, { r: 0.07, bulge: 0, color: c }); cushion(b, x0 + A / 2, y + 0.24, (zb + zf) / 2 + 0.06, A, 0.32, d - 0.12, { r: 0.07, bulge: 0, color: c });
  const sx0 = x0 + CW, w = (x1 - A - sx0) / 2; for (let i = 0; i < 2; i++) { cushion(b, sx0 + w * (i + 0.5), y + 0.26, (zb - 0.2 + zf) / 2 - 0.01, w - 0.012, 0.18, d - 0.2 + 0.03, { r: 0.06, bulge: 0.025, color: c }); cushion(b, sx0 + w * (i + 0.5), y + 0.42, zb - 0.29, w - 0.03, 0.4, 0.2, { r: 0.09, bulge: 0, color: c, rx: 0.16 }); }
  cushion(b, x0 + (CW + A) / 2, y + 0.26, (zb - 0.2 + zch) / 2, CW - A - 0.012, 0.18, zb - 0.2 - zch + 0.02, { r: 0.06, bulge: 0.025, color: c }); cushion(b, x0 + (CW + A) / 2, y + 0.42, zb - 0.29, CW - A - 0.03, 0.4, 0.2, { r: 0.09, bulge: 0, color: c, rx: 0.16 });
  b.col(cx, y, (zb + zf) / 2, len, 0.68, d, 'sofa'); b.col(x0 + CW / 2, y, (zf + zch) / 2, CW, 0.46, zf - zch, 'sofa');
  const K = P.acc, pz = zb - 0.46; [[x0 + 0.42, 0.54, K[0], 0.35], [x0 + 0.78, 0.44, K[1], -0.1], [sx0 + 0.34, 0.5, K[2], 0.18], [sx0 + w + 0.1, 0.44, K[3], -0.12], [x1 - 0.72, 0.54, K[1], 0.05], [x1 - 0.42, 0.46, K[0], -0.5]].forEach(([px, s, col, r], i) => pillow(b, px, y + 0.44 + s / 2 - 0.02, pz - (i % 2) * 0.09, s, s, 0.2, col, PI + r, -0.24, i % 2 ? 0.08 : -0.04));
  // throw over the end of the chaise
  const tz = zch + 0.34, tc = P.throw, tw = 0.52; b.box('cloth', x0 + CW / 2 + 0.06, y + 0.452, tz, CW - 0.02, 0.016, tw, { color: tc, r: 0.007 }); b.box('cloth', x0 + CW + 0.006, y + 0.17, tz, 0.014, 0.29, tw, { color: tc, r: 0.006 }); for (let i = 0; i < 17; i++) b.box('cloth', x0 + CW + 0.006, y + 0.115, tz - tw / 2 + 0.02 + i * (tw - 0.04) / 16, 0.007, 0.056, 0.007, { color: tc });
}
function drumTable(b, x, z, r, h, base) { b.push(x, FL, z); disc(b, base, 0, 0.012, 0, r * 0.82, h - 0.045, { seg: 36 }); const n = Math.round(r * 60); for (let i = 0; i < n; i++) { const a = i / n * PI * 2; b.cyl(base, Math.cos(a) * r * 0.82, 0.012, Math.sin(a) * r * 0.82, 0.02 * r / 0.4, 0.02 * r / 0.4, h - 0.045, 6); } disc(b, 'frameBlack', 0, 0, 0, r * 0.76, 0.02); disc(b, 'slab', 0, h - 0.034, 0, r, 0.034, { seg: 48 }); b.colCyl(0, 0, 0, r, h, 'coffee'); b.pop(); }
function piano(b, xk, zc) {          // grand piano, keyboard towards west, lid hinged on the north side and open to the room
  b.push(xk, FL, zc); const W = 0.72, L = 1.62, Y = 0.66, sh = (g) => { g.moveTo(0.3, -W); g.lineTo(L * 0.86, -W); g.bezierCurveTo(L * 1.02, -W, L * 1.03, -0.12, L * 0.84, -0.06); g.bezierCurveTo(L * 0.66, 0.0, L * 0.62, 0.3, L * 0.55, 0.48); g.bezierCurveTo(L * 0.5, 0.66, L * 0.44, W, L * 0.36, W); g.lineTo(0.3, W); g.closePath(); return g; };
  const ext = (key, s, y, h, k = 1) => { const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 14 }); g.rotateX(PI / 2); g.translate(0, h, 0); b.add(key, g, { m: Mx(0, y, 0) }); };          // shape (x, z) -> horizontal plate
  const inner = new THREE.Path(); sh(new THREE.Shape()).getPoints(14).forEach((p, i) => { const q = [0.3 + (p.x - 0.3 - 0.0) * 0.94 + 0.03, p.y * 0.93]; i ? inner.lineTo(...q) : inner.moveTo(...q); });
  const rim = sh(new THREE.Shape()); ext('gloss', sh(new THREE.Shape()), Y, 0.12); rim.holes.push(inner); ext('gloss', rim, Y + 0.12, 0.2); const pl = new THREE.Shape(inner.getPoints()); ext('brass', pl, Y + 0.121, 0.05);
  for (let i = 0; i < 22; i++) { const z = -W + 0.09 + i * 0.055, x1 = z < -0.08 ? L * 0.84 : L * (0.62 - (z + 0.08) * 0.34); rod(b, 'frameBlack', 0.42, Y + 0.2, z, x1, Y + 0.2, z - 0.03, 0.0022); }
  // lid: same outline turned up round the north edge, with its prop
  { const g = new THREE.ExtrudeGeometry(sh(new THREE.Shape()), { depth: 0.018, bevelEnabled: false, curveSegments: 14 }); g.rotateX(PI / 2); g.translate(0, 0.018, W); b.add('gloss', g, { m: new THREE.Matrix4().makeTranslation(0, Y + 0.322, -W).multiply(new THREE.Matrix4().makeRotationX(-0.62)) }); rod(b, 'brass', 0.95, Y + 0.3, 0.12, 0.98, Y + 0.32 + Math.sin(0.62) * 0.98, -W + Math.cos(0.62) * 0.98, 0.009); }
  b.box('gloss', 0.15, Y, 0, 0.3, 0.07, W * 2); for (const s of [-1, 1]) b.box('gloss', 0.15, Y + 0.07, s * (W - 0.04), 0.3, 0.17, 0.08, { r: 0.012 }); b.box('gloss', 0.285, Y + 0.07, 0, 0.03, 0.24, W * 2 - 0.16);
  b.box('paint', 0.115, Y + 0.07, 0, 0.17, 0.024, 1.24, { color: 0xf8f5ec }); const wk = 1.24 / 52; for (let i = 1; i < 52; i++) b.box('frameBlack', 0.115, Y + 0.0935, -0.62 + i * wk, 0.168, 0.0014, 0.0016); for (let i = 0; i < 51; i++) if (![1, 4].includes(i % 7)) b.box('gloss', 0.15, Y + 0.094, -0.62 + (i + 1) * wk, 0.1, 0.013, 0.0125);
  b.box('gloss', 0.4, Y + 0.33, 0, 0.018, 0.24, 0.66, { rz: -0.22 }); for (const [z, r] of [[-0.12, 0.03], [0.12, -0.02]]) b.box('paint', 0.378, Y + 0.345, z, 0.004, 0.22, 0.2, { rz: -0.22, color: 0xf6f1e4 });
  for (const [x, z] of [[0.2, -0.58], [0.2, 0.58], [L * 0.84, -0.42]]) { b.cyl('gloss', x, 0.05, z, 0.055, 0.036, Y - 0.05, 14); b.cyl('brass', x, 0, z, 0.026, 0.026, 0.052, 12, { rx: PI / 2 }); }
  b.box('gloss', 0.34, 0.14, 0, 0.03, Y - 0.14, 0.05); b.box('gloss', 0.34, 0.1, 0, 0.09, 0.05, 0.24, { r: 0.01 }); for (const z of [-0.07, 0, 0.07]) b.box('brass', 0.26, 0.105, z, 0.1, 0.012, 0.024, { r: 0.005 });
  b.col(0.15, 0, 0, 0.3, 1.0, W * 2, 'table'); b.col(L * 0.42, 0, 0, L * 0.5, 1.0, W * 2, 'table'); b.col(L * 0.8, 0, -W / 2, L * 0.34, 1.0, W * 0.98, 'table');
  // bench
  cushion(b, -0.34, 0.44, 0, 0.36, 0.08, 0.78, { r: 0.03, bulge: 0.012, color: 0x1c1d20 }); b.box('gloss', -0.34, 0.38, 0, 0.34, 0.06, 0.76); for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('gloss', -0.34 + sx * 0.14, 0, sz * 0.34, 0.036, 0.38, 0.036); b.col(-0.34, 0, 0, 0.36, 0.52, 0.78, 'bench'); b.pop();
}
function chandelier(b, x, z, y1) {          // stage 6: opal globes on thin brass stems, spiralling down through the double height
  disc(b, 'brass', x, y1 - 0.04, z, 0.52, 0.04, { seg: 48 }); const n = 17; for (let i = 0; i < n; i++) { const a = i * 2.4, r = 0.1 + 0.38 * Math.sqrt(i / n), y = y1 - 0.55 - ((i * 7) % n) / n * 1.75, R = 0.075 + ((i * 5) % 7) / 7 * 0.06, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; b.cyl('brass', px, y + R, pz, 0.004, 0.004, y1 - 0.04 - y - R, 6); b.cyl('brass', px, y + R - 0.012, pz, 0.022, 0.03, 0.05, 12); b.sph('glow', px, y, pz, R, { ws: 20, hs: 14 }); }
}
function arcLamp(b, x, z, tx, tz, h) { disc(b, 'slab', x, FL, z, 0.17, 0.06); const P = [[x, FL + 0.06, z], [x + 0.05, FL + h * 0.55, z + 0.02], [x + (tx - x) * 0.25, FL + h * 0.95, z + (tz - z) * 0.25], [x + (tx - x) * 0.7, FL + h, z + (tz - z) * 0.7], [tx, FL + h - 0.22, tz]]; tube(b, 'brass', P, 0.012, 40); b.add('frameBlack', new THREE.SphereGeometry(0.2, 28, 12, 0, PI * 2, 0, PI / 2), { m: Mx(tx, FL + h - 0.42, tz) }); b.add('glow', new THREE.SphereGeometry(0.19, 28, 12, 0, PI * 2, 0, PI / 2), { m: Mx(tx, FL + h - 0.425, tz) }); b.sph('led', tx, FL + h - 0.36, tz, 0.055, { ws: 12, hs: 8 }); b.colCyl(x, FL, z, 0.17, 1.6, 'lamp'); }
function tableLamp(b, x, y, z, s = 1, c = 0xe9e2d6) { turned(b, 'vase', x, y, z, 0.7 * s, c); b.cyl('brass', x, y + 0.26 * s, z, 0.006, 0.006, 0.1 * s, 8); b.add('glow', new THREE.CylinderGeometry(0.1 * s, 0.15 * s, 0.2 * s, 28, 1, true), { m: Mx(x, y + 0.44 * s, z) }); }

export function living(S, lvl) {
  const E = lvl >= 6, L5 = lvl >= 5, P = PAL[lvl], b = new Builder(S, 'living' + lvl), rnd = rng32(400 + lvl);
  dayMats(b, lvl);
  b.mat('slab', { map: marble(S, P.slab), tile: E ? [3.4, 3.4] : [2.6, 2.6], rough: 0.24, env: 'int', envK: 0.3 });
  b.mat('rug', { map: rugTex(S, lvl - 4), rough: 1, env: 'int', cast: false });
  b.mat('ball', { map: S.ballTex, rough: 0.5, env: 'int' });
  if (L5) { const t = fireTex(S); b.mat('fire', { color: 0x000000, emissive: 0xffffff, ei: 1.5, cast: false }).emissiveMap = t; b.mat('ember', { color: 0x401404, emissive: 0xff5a14, ei: 1.6, cast: false }); }
  const sg = b.trackTex(S.canvasTex(1024, 160, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 92px "Arial Hebrew", Arial, sans-serif'; g.shadowColor = 'rgba(255,196,120,0.9)'; g.shadowBlur = 16; g.fillStyle = '#fff2dc'; g.fillText('חדר הכושר של עידו', w / 2, h / 2 + 4); }));
  b.mat('gymSign', { color: 0x141517, rough: 0.5, emissive: 0xffffff, ei: 0.9, cast: false }).emissiveMap = sg;

  tvWall(b, S, lvl, rnd);
  // --- main lounge, south of the walking line: L sofa, nested tables, rug, one lounge chair
  const SX0 = -6.1, SX1 = -2.6; lSofa(b, P, SX0, SX1, 3.58, 2.58, 1.52);
  b.box('rug', -4.1, FL, 2.2, 4.3, 0.012, 2.3, { r: 0.003 }); b.quad('rug', -4.1, FL + 0.0145, 2.2, 4.28, 2.28, { rx: -PI / 2, uvRect: [0, 0, 1, 1] });
  drumTable(b, -4.0, 2.03, 0.42, 0.33, 'wood'); drumTable(b, -3.32, 1.83, 0.26, 0.42, 'frameBlack');
  { const y = FL + 0.33, y2 = bookStack(b, -4.14, y, 2.1, 3, rnd, 0.3); b.box('frameBlack', -4.12, y2, 2.08, 0.15, 0.018, 0.045, { ry: 0.5, r: 0.006 }); turned(b, 'bowl', -3.8, y, 1.88, 0.75, 0x3a3d3f); turned(b, 'cup', -3.3, FL + 0.42, 1.8, 1, 0xf0eadf); b.instances('calathea_orbifolia_01', 1, [{ x: -3.82, y: y + 0.06, z: 2.24, ry: 1, s: 0.8 }], { noTint: true, cast: false }); turned(b, 'cone', -3.82, y, 2.24, 0.62, 0xe6dfd2); }
  tubChair(b, -1.9, 2.2, -PI / 2 - 0.35, P.chair);
  // side table by the sofa + lamp
  { const x = -2.28, z = 3.2; disc(b, 'brass', x, FL, z, 0.13, 0.014); b.cyl('brass', x, FL, z, 0.012, 0.012, 0.5, 10); disc(b, 'slab', x, FL + 0.5, z, 0.2, 0.022); b.colCyl(x, FL, z, 0.2, 0.52, 'sidetable'); if (E) tableLamp(b, x, FL + 0.522, z, 1.15, 0x2f5a4f); else { turned(b, 'cup', x + 0.07, FL + 0.522, z, 1, 0xefe9dd); b.box('paint', x - 0.05, FL + 0.522, z, 0.13, 0.02, 0.19, { color: 0x2e4a54, ry: 0.4 }); } }
  if (!E) arcLamp(b, -2.28, 3.62, -3.75, 2.35, 2.15);
  // poufs by the fire side, off the walking line
  for (const [x, z, r, c] of L5 ? [[-5.35, -0.42, 0.3, P.soft2], [-4.55, -0.5, 0.25, P.acc[1]]] : [[-5.5, -0.42, 0.31, P.soft2], [-4.72, -0.5, 0.25, P.acc[0]]]) { pouf(b, x, z, r, c); b.colCyl(x, FL, z, r, 0.38, 'sidetable'); }

  // --- conversation corner in front of the second glass: two chairs, round table, round rug; from stage 5 a stone centre table with flowers
  const CX = 2.35, CZ = 1.95; b.cyl('cloth', CX, FL, CZ - 0.05, 1.42, 1.42, 0.014, 56, { color: L5 ? 0xd8ccb8 : 0x9aa39c }); b.add('cloth', new THREE.RingGeometry(1.26, 1.33, 64), { color: L5 ? P.acc[0] : 0xe4dccd, m: Mx(CX, FL + 0.018, CZ - 0.05, 0, -PI / 2) });
  if (lvl === 4) { b.instances('mid_century_lounge_chair', 0, [{ x: CX - 0.98, y: FL + 0.014, z: CZ, ry: PI / 2 - 0.15 }, { x: CX + 0.98, y: FL + 0.014, z: CZ, ry: -PI / 2 + 0.15 }], { noTint: true }); for (const s of [-1, 1]) b.colCyl(CX + s * 0.98, FL, CZ, 0.46, 1.0, 'armchair'); }
  else { tubChair(b, CX - 0.95, CZ, PI / 2 - 0.1, E ? P.sofa : 0x4c5c5e); tubChair(b, CX + 0.95, CZ, -PI / 2 + 0.1, E ? P.sofa : 0x4c5c5e); for (const s of [-1, 1]) pillow(b, CX + s * 1.08, FL + 0.58, CZ, 0.38, 0.3, 0.14, P.acc[s > 0 ? 0 : 1], -s * PI / 2, -0.2); }
  drumTable(b, CX, CZ + 0.02, 0.27, 0.46, L5 ? 'wood' : 'frameBlack'); turned(b, 'cup', CX - 0.1, FL + 0.46, CZ + 0.08, 1, 0xf0eadf); turned(b, 'cup', CX + 0.12, FL + 0.46, CZ - 0.05, 1, 0xf0eadf); b.box('paint', CX + 0.03, FL + 0.46, CZ + 0.15, 0.2, 0.012, 0.14, { color: 0xb5694a, ry: 0.5 });
  if (L5) { const tx = 2.3, tz = -0.03, r = 0.48; b.cyl('slab', tx, FL, tz, 0.2, 0.3, 0.7, 40); disc(b, 'brass', tx, FL + 0.7, tz, 0.24, 0.012); disc(b, 'slab', tx, FL + 0.712, tz, r, 0.035, { seg: 56 }); b.colCyl(tx, FL, tz, r, 0.75, 'table'); const y = FL + 0.747; turned(b, 'vase', tx, y, tz, 1.15, E ? 0x1d1f22 : 0xe6dfd2); bouquet(b, tx, y + 0.42, tz, E ? 1.15 : 0.95, rnd, E); bookStack(b, tx + 0.28, y, tz + 0.1, 2, rnd, 0.6); }
  // pendants over the corner
  for (const [dx, dz, dr, r] of L5 ? [[-0.24, 0, 0.78, 0.13], [0.2, 0.16, 0.98, 0.1], [0.1, -0.2, 0.62, 0.085]] : [[0, 0, 0.8, 0.2]]) { const y = CEIL - dr, x = CX + dx, z = CZ + dz; b.cyl('brass', x, y + r, z, 0.004, 0.004, dr - r - 0.02, 6); if (L5) { b.sph('glow', x, y, z, r, { ws: 24, hs: 16 }); b.cyl('brass', x, y + r - 0.01, z, 0.02, 0.03, 0.045, 12); } else b.sph('glow', x, y, z, r, { ws: 28, hs: 18, sy: 0.72 }); } disc(b, L5 ? 'brass' : 'frameBlack', CX, CEIL - 0.022, CZ, L5 ? 0.3 : 0.08, 0.02);

  shelfWall(b, S, lvl, rnd);
  const mirror = entrance(b, S, lvl, rnd);

  // --- sign over the gym doorway
  { const z = (GYM_DOOR[0] + GYM_DOOR[1]) / 2; b.box(L5 ? 'wood' : 'frameBlack', IX0 + 0.02, FL + 2.2, z, 0.036, 0.4, 2.0, { r: 0.004 }); b.box('frameBlack', IX0 + 0.046, FL + 2.255, z, 0.02, 0.29, 1.86); b.quad('gymSign', IX0 + 0.0605, FL + 2.4, z, 1.82, 0.26, { ry: PI / 2, uvRect: [0, 0, 1, 1] }); b.box('led', IX0 + 0.03, FL + 2.19, z, 0.012, 0.01, 1.8); }
  art(b, L5 ? 1 : 3, IX0, FL + 1.55, 2.62, PI / 2, 0.8, 1.2, L5 ? 'brass' : 'frameBlack');
  if (E) { art(b, 0, LX1, 4.65, 1.0, -PI / 2, 3.2, 1.6, 'brass', 0.05); b.box('led', LX1 - 0.1, 5.56, 1.0, 0.03, 0.02, 1.4); b.box('brass', LX1 - 0.05, 5.58, 1.0, 0.1, 0.016, 0.05); b.box('wood', IX0 + 0.022, 3.56, 1.03, 0.04, 0.32, 5.92, { r: 0.004 }); b.box('led', IX0 + 0.03, 3.884, 1.03, 0.012, 0.008, 5.7); piano(b, -2.78, -0.58); chandelier(b, -3.95, 1.15, LCEIL); }

  // --- curtains, plants, ceiling
  const yW = E ? LCEIL - 0.17 : L5 ? CEIL - 0.115 : CEIL - 0.03, yL = L5 ? CEIL - 0.115 : CEIL - 0.03; curtains(b, [[-7.12, -6.42], [-1.44, -0.72]], yW, 3.87, P.drape); curtains(b, [[-0.52, 0.12], [3.26, 3.84]], yL, 3.87, P.drape, 13);
  b.box('frameBlack', -3.9, yW, 3.87, 6.5, 0.025, 0.03); b.box('frameBlack', 1.66, yL, 3.87, 4.4, 0.025, 0.03);
  pots(b, [[-0.62, 3.42, E ? 1.15 : 1, 0.4, 0xe6dfd2], [6.86, 3.55, 0.8, 1.9, 0x3a3d3f], ...(L5 ? [[4.0, 0.1, 0.72, 2.6, 0xe6dfd2]] : [])], 3);
  if (L5) { cove(b, E ? LX1 : IX0 + 0.001, 3.92, ZN + 0.001, IZ1 - 0.001, CEIL); if (E) cove(b, IX0 + 0.001, LX1 - 0.001, ZN + 0.001, IZ1 - 0.001, LCEIL, 0.5, 0.15); }
  downlights(b, [...(E ? [] : [[-6.2, -1.2], [-4.86, -1.2], [-3.5, -1.2], [-6.2, 1.0], [-1.6, 1.0], [-1.75, -1.2]]), [0.3, 0.6], [0.3, 2.6], [2.25, -1.3], [3.4, 0.2], [5.2, 2.6], [5.2, 0.4], [6.7, 2.6]], CEIL);
  if (E) downlights(b, [[-6.3, -1.75], [-4.87, -1.55], [-3.4, -1.75], [-1.75, -1.75]], LCEIL - 0.15);
  lamp(b, -4.0, E ? 4.2 : 2.65, 0.9, E ? 46 : 25, E ? 18 : 14); lamp(b, 2.6, 2.6, 1.3, 25, 13); lamp(b, 5.3, 2.7, 2.4, 14, 9);
  noCast(b, 'paint', 'brass', 'art'); b.finish();
  const cap = makeCapture(S, [mirror]), W = (z0, z1, x0, x1, y1) => ({ id: 'living1', name: 'סלון', box: new THREE.Box3(V3(x0, FL - 0.1, z0), V3(x1, y1, z1)) });
  let ft = 0;
  return {
    group: b.group, colliders: b.colliders, obstacles: b.obstacles, walls: b.walls, slots: {},
    rooms: [W(ZN, IZ1, IX0, IX1, CEIL), ...(E ? [W(ZN, IZ1, IX0, LX1, LCEIL)] : [])],          // the tall part is a second box: the rooms upstairs share its height
    navPoints: [order(30, 5.0, FL, 2.9), order(31, 0.8, FL, 2.9), order(32, -0.3, FL, 1.0), order(33, -6.0, FL, 1.0), order(34, -7.3, FL, 1.0),
      order(44, -7.3, FL, 1.0), order(45, -6.0, FL, 1.0), order(46, -0.8, FL, 1.0), order(47, 0.3, FL, -1.0),
      order(65, 0.3, FL, -1.0), order(66, 3.6, FL, -1.07), order(73, 3.6, FL, -1.07), order(74, 0.3, FL, -1.0), order(75, 0.3, FL, -2.6)],
    photoSpots: [PS(IX1, 2.65, -1, 0, 'living1', 1.0, 1.1), PS(IX0, -0.85, 1, 0, 'living1', 1.3, 1.1), ...(lvl >= 6 ? [] : [PS(-1.75, ZN, 0, 1, 'living1', 1.2, 1.1)])],       // stage 6: the grand piano stands there
    capture: cap, lights: b.lights || [], setNight: dayNight(b),
    update: L5 ? (dt) => { ft += dt; b.mats.fire.emissiveIntensity = 1.5 + 0.22 * Math.sin(ft * 9.1) + 0.16 * Math.sin(ft * 14.7 + 1); b.mats.ember.emissiveIntensity = 1.5 + 0.35 * Math.sin(ft * 2.3); } : undefined,
    dispose() { b.dispose(); mirror.dispose(); },
  };
}
function bouquet(b, x, y, z, s, rnd, E) {          // branches with leaves and blossoms
  const C = E ? [0xf6efe2, 0xe9cfae, 0xffffff] : [0xe7b59a, 0xf4ece0, 0xc9714f];
  for (let k = 0; k < 13; k++) { const a = k * 2.4, l = (0.3 + rnd() * 0.32) * s, r = (0.12 + rnd() * 0.24) * s, e = [x + Math.cos(a) * r, y + l, z + Math.sin(a) * r], m = [x + Math.cos(a) * r * 0.35, y + l * 0.55, z + Math.sin(a) * r * 0.35]; tube(b, 'paint', [[x, y - 0.06, z], m, e], 0.0045, 7, { color: 0x5b4a33 });
    if (k % 3) for (let j = 0; j < 6; j++) { const t = 0.45 + j * 0.11, q = [m[0] + (e[0] - m[0]) * (t * 1.6 - 0.6), m[1] + (e[1] - m[1]) * (t * 1.6 - 0.6), m[2] + (e[2] - m[2]) * (t * 1.6 - 0.6)], g = new THREE.SphereGeometry(0.045 * s, 7, 5); g.scale(1, 0.12, 0.42); g.translate(0.04 * s, 0, 0); b.add('paint', g, { color: j % 2 ? 0x55713f : 0x6b8850, m: Mx(...q, a + j * 2.3, 0, 0.5) }); }
    else for (let j = 0; j < 6; j++) { const g = new THREE.SphereGeometry(0.04 * s, 7, 5); g.scale(1, 0.3, 0.62); g.translate(0.034 * s, 0, 0); b.add('paint', g, { color: C[k % 3 === 0 ? (k / 3 | 0) % 3 : 0], m: Mx(...e, j * PI / 3, 0, 0.45) }); } }
}
// built-in display wall between the kitchen opening and the guest-room door: books, trophies, a signed ball
function shelfWall(b, S, lvl, rnd) {
  const L5 = lvl >= 5, x0 = 1.52, x1 = 2.98, d = 0.34, z = ZN, w = x1 - x0, xc = (x0 + x1) / 2, H = (L5 ? CEIL - 0.105 : CEIL - 0.004) - FL, zc = z + d / 2, K = 'wood';
  b.box('frameBlack', xc, FL, zc, w - 0.04, 0.07, d - 0.06); b.box(L5 ? 'slab' : K, xc, FL + 0.07, z + 0.012, w - 0.02, H - 0.07, 0.02, L5 ? {} : { rot: true });
  for (const x of [x0 + 0.014, x1 - 0.014]) b.box(K, x, FL + 0.0, zc, 0.028, H, d, { rot: true }); b.box(K, xc, FL + H - 0.028, zc, w - 0.056, 0.028, d);
  for (let i = 0; i < 2; i++) b.box(L5 ? 'wood' : 'paint', xc + (i - 0.5) * (w - 0.056) / 2, FL + 0.075, z + d - 0.01, (w - 0.056) / 2 - 0.004, 0.56, 0.02, { color: 0xf1eee7, rot: true }); b.box('frameBlack', xc, FL + 0.07, zc - 0.02, w - 0.06, 0.58, d - 0.07);
  const ys = [0.66, 1.06, 1.46, 1.86, 2.26].map((y) => y + FL); ys.forEach((y, i) => { b.box(K, xc, y, zc, w - 0.056, 0.028, d - 0.01); if (i) b.box('led', xc, y - 0.008, z + 0.05, w - 0.12, 0.008, 0.012); }); b.box('led', xc, FL + H - 0.037, z + 0.05, w - 0.12, 0.008, 0.012);
  const T = (i) => ys[i] + 0.028, zz = z + 0.17; books(b, x0 + 0.06, T(0), zz, 15, rnd); turned(b, 'vase', x1 - 0.3, T(0), zz, 0.85, 0xe6dfd2);
  cup(b, x0 + 0.2, T(1), zz); cup(b, x0 + 0.44, T(1), zz); art(b, 2, xc + 0.12, T(1) + 0.17, zz - 0.06, 0, 0.2, 0.28); books(b, x1 - 0.42, T(1), zz, 11, rnd);
  b.sph('ball', x0 + 0.24, T(2) + 0.13, zz, 0.11, { ws: 22, hs: 16, uv: 'keep' }); b.add('brass', new THREE.TorusGeometry(0.06, 0.008, 6, 20), { m: Mx(x0 + 0.24, T(2) + 0.02, zz, 0, PI / 2) }); books(b, x0 + 0.52, T(2), zz, 9, rnd); turned(b, 'jar', x1 - 0.24, T(2), zz, 1.2, 0x33373a); turned(b, 'jar', x1 - 0.42, T(2), zz, 0.85, 0xc9a05a);
  bookStack(b, x0 + 0.28, T(3), zz, 3, rnd); cup(b, xc, T(3), zz); turned(b, 'bowl', x1 - 0.3, T(3), zz, 0.9, 0xb5694a); turned(b, 'vase', x0 + 0.22, T(4), zz, 0.72, 0x33373a); books(b, x0 + 0.5, T(4), zz, 13, rnd, 0.22); cup(b, x1 - 0.2, T(4), zz);
  b.col(xc, FL, zc, w, H, d, 'shelf');
}
function entrance(b, S, lvl, rnd) {
  const L5 = lvl >= 5, E = lvl >= 6;
  // console + round mirror on the pier beside the front door
  const x = 4.35, zf = IZ1, w = 0.86; b.box(E ? 'slab' : 'wood', x, FL + 0.78, zf - 0.17, w, 0.045, 0.3, { r: 0.006 }); if (!L5) for (const s of [-1, 1]) b.add('frameBlack', new THREE.TorusGeometry(0.001, 0.001, 3, 3), { m: Mx(x + s, FL + 1, zf) });
  b.box('wood', x, FL + 0.6, zf - 0.165, w - 0.04, 0.175, 0.27); b.box('frameBlack', x, FL + 0.683, zf - 0.302, w - 0.06, 0.006, 0.006); for (const s of [-1, 1]) { b.box(L5 ? 'brass' : 'frameBlack', x + s * (w / 2 - 0.035), FL, zf - 0.29, 0.018, 0.6, 0.018); b.box(L5 ? 'brass' : 'frameBlack', x + s * (w / 2 - 0.035), FL, zf - 0.045, 0.018, 0.6, 0.018); } b.box(L5 ? 'brass' : 'frameBlack', x, FL + 0.1, zf - 0.165, w - 0.07, 0.014, 0.24);
  b.col(x, FL, zf - 0.165, w, 0.85, 0.3, 'sidetable'); bookStack(b, x + 0.12, FL + 0.114, zf - 0.165, 4, rnd, 0.05); tableLamp(b, x - 0.27, FL + 0.825, zf - 0.17, 0.95, L5 ? 0x33373a : 0xe6dfd2); turned(b, 'bowl', x + 0.22, FL + 0.825, zf - 0.17, 0.6, 0xc9a05a); tube(b, 'brass', [[x + 0.2, FL + 0.87, zf - 0.17], [x + 0.23, FL + 0.88, zf - 0.19], [x + 0.26, FL + 0.87, zf - 0.17]], 0.004, 8);
  if (E) b.model('horse_statue_01', x + 0.02, FL + 0.825, zf - 0.17, PI - 0.4, { scale: 1.1, cast: false });
  const R = 0.36, cy = FL + 1.62, mr = roundMirror(b, x + 0.02, cy, zf, R, L5 ? 'brass' : 'frameBlack');
  // bench with cushion, shoes, hooks and the training things against the closed side of the stairs
  const bx = 5.22, bz = -0.82, bw = 1.5, wz = -1.045; b.box('wood', bx, FL + 0.4, bz, bw, 0.045, 0.38, { r: 0.006 }); for (const s of [-1, 1]) b.box('frameBlack', bx + s * (bw / 2 - 0.05), FL, bz, 0.03, 0.4, 0.34); b.box('frameBlack', bx, FL + 0.13, bz, bw - 0.13, 0.014, 0.3); cushion(b, bx, FL + 0.445, bz, bw - 0.06, 0.06, 0.36, { r: 0.025, bulge: 0.006, color: PAL[lvl].seat }); pillow(b, bx - 0.52, FL + 0.7, bz - 0.07, 0.4, 0.4, 0.15, PAL[lvl].acc[0], 0.1, -0.2); b.col(bx, FL, bz, bw, 0.5, 0.4, 'bench');
  const shoe = (px, py, pz, ry, c, sole = 0xf4f2ec) => { b.push(px, py, pz, ry); b.box('paint', 0, 0, 0, 0.095, 0.022, 0.27, { r: 0.01, color: sole }); b.box('paint', 0, 0.02, 0.03, 0.086, 0.045, 0.2, { r: 0.021, color: c }); b.box('paint', 0, 0.02, -0.075, 0.082, 0.085, 0.11, { r: 0.028, color: c }); for (const k of [0, 1, 2]) b.box('paint', 0, 0.064 - k * 0.004, 0.0 + k * 0.03, 0.05, 0.005, 0.009, { color: 0xffffff }); b.pop(); };
  for (const [i, c] of [0x1f2a44, 0xd6532e, 0xe9e6df].entries()) for (const s of [-1, 1]) shoe(bx - 0.45 + i * 0.42 + s * 0.055, FL + 0.144, bz + 0.0, s * 0.05, c); shoe(bx - 0.62, FL, bz + 0.38, 0.5, 0x3b7dd8); shoe(bx - 0.47, FL, bz + 0.42, 0.15, 0x3b7dd8);
  b.box('wood', bx - 0.38, FL + 1.3, wz + 0.014, 0.72, 0.1, 0.022, { r: 0.004 }); for (let i = 0; i < 4; i++) { const hx = bx - 0.65 + i * 0.18; b.cyl('brass', hx, FL + 1.34, wz + 0.05, 0.009, 0.009, 0.06, 8, { rx: PI / 2 }); b.sph('brass', hx, FL + 1.355, wz + 0.085, 0.016, { ws: 10, hs: 8 }); }
  cushion(b, bx - 0.65, FL + 0.76, wz + 0.09, 0.32, 0.58, 0.1, { r: 0.045, bulge: 0, color: 0x23457d }); for (const s of [-1, 1]) cushion(b, bx - 0.65 + s * 0.17, FL + 0.78, wz + 0.09, 0.09, 0.5, 0.085, { r: 0.04, bulge: 0, color: 0x1c3866, rz: s * 0.07 }); b.box('paint', bx - 0.65, FL + 0.78, wz + 0.1415, 0.008, 0.52, 0.002, { color: 0xe9e6df });
  cushion(b, bx - 0.28, FL + 0.84, wz + 0.1, 0.27, 0.4, 0.15, { r: 0.06, bulge: 0, color: 0x2b2e33 }); cushion(b, bx - 0.28, FL + 0.87, wz + 0.19, 0.21, 0.2, 0.06, { r: 0.025, bulge: 0, color: 0xd6532e }); b.add('cloth', new THREE.TorusGeometry(0.035, 0.008, 6, 14), { color: 0x2b2e33, m: Mx(bx - 0.28, FL + 1.27, wz + 0.09) });
  art(b, 2, bx + 0.32, FL + 1.42, wz, 0, 0.56, 0.84, L5 ? 'brass' : 'frameBlack'); b.sph('ball', bx + 0.98, FL + 0.11, bz + 0.1, 0.11, { ws: 24, hs: 16, uv: 'keep' });
  b.box('cloth', 5.4, FL, 3.3, 1.15, 0.014, 0.72, { r: 0.004, color: 0x55524c });          // door mat
  return mr;
}
function roundMirror(b, cx, cy, zw, R, frame) {          // on the south wall, faces north
  b.add(frame, new THREE.TorusGeometry(R, 0.014, 10, 64), { m: Mx(cx, cy, zw - 0.014) }); b.box('led', cx, cy - 0.001, zw - 0.003, 0.002, 0.002, 0.002);
  const add = b.box; b.box = () => {}; const m = addMirror(b, cx, cy, zw - 0.012, R * 2, R * 2, PI); b.box = add; if (m.mesh.geometry) { m.mesh.geometry.dispose(); m.mesh.geometry = new THREE.CircleGeometry(R, 64); } else b.add('gloss', new THREE.CircleGeometry(R, 64), { m: Mx(cx, cy, zw - 0.016, PI) });
  m.pos?.set(cx, cy, zw - 0.3); return m;
}

// ================================================================== KITCHEN
export function kitchen(S, lvl) {
  const E = lvl >= 6, L5 = lvl >= 5, P = PAL[lvl], b = new Builder(S, 'kitchen' + lvl), rnd = rng32(600 + lvl);
  dayMats(b, lvl);
  b.mat('stone', { map: marble(S, P.isl === 'calacatta' || E ? 'calacatta' : 'sand'), tile: [2.2, 2.2], rough: 0.2, env: 'int' });
  if (E) b.mat('stone2', { map: marble(S, 'nero'), tile: [2.0, 2.0], rough: 0.16, env: 'int' }); else b.mats.stone2 = b.mats.stone;
  if (lvl === 4) b.mat('oak', { tex: 'oak_veneer_01', tile: [1.3, 1.3], color: [1.35, 1.32, 1.3], env: 'int', noRough: true, rough: 0.55 }); else b.mats.oak = b.mats.wood;
  b.mat('steel', { color: L5 ? 0x56585c : 0xc9cdd0, metal: 0.7, rough: 0.34, env: 'int', envK: 0.45 });
  b.mat('glass', { color: 0xdfeaf0, rough: 0.05, transparent: true, opacity: 0.12, cast: false, env: 'int' });
  const F = P.front, TK = lvl === 4 ? 'oak' : 'wood', IT = E ? 'stone2' : 'stone', M = L5 ? 'brass' : 'frameBlack', CT = FL + 0.9, YT = L5 ? CEIL - 0.105 : CEIL - 0.004;
  // fronts of a run: dark carcass, flat handleless doors with 3 mm joints, dark grip channel under the counter
  const Pp = (axis, wall, dir) => (key, s, y, off, ws, h, dp, o) => axis === 'x' ? b.box(key, s, y, wall + dir * off, ws, h, dp, o) : b.box(key, wall + dir * off, y, s, dp, h, ws, o);
  const fronts = (axis, s0, s1, wall, dir, depth, n, rows, key, o = {}) => { const Q = Pp(axis, wall, dir), w = (s1 - s0) / n; for (let i = 0; i < n; i++) for (const [y0, y1] of rows) Q(key, s0 + w * (i + 0.5), y0 + 0.0015, depth - 0.009, w - 0.003, y1 - y0 - 0.003, 0.018, { color: F, rot: true, ...o }); };
  const base = (axis, s0, s1, wall, dir, depth, n, rows, key = 'paint') => { const Q = Pp(axis, wall, dir), m = (s0 + s1) / 2, l = s1 - s0; Q('frameBlack', m, FL, (depth - 0.07) / 2, l, 0.09, depth - 0.07); Q('frameBlack', m, FL + 0.09, (depth - 0.03) / 2, l, 0.58, depth - 0.03); Q('frameBlack', m, FL + 0.8, depth - 0.045, l, 0.06, 0.02); fronts(axis, s0, s1, wall, dir, depth, n, rows, key); Q('led', m, FL + 0.082, depth - 0.076, l - 0.1, 0.008, 0.008); };
  const D3 = [[FL + 0.1, FL + 0.36], [FL + 0.36, FL + 0.6], [FL + 0.6, FL + 0.83]], D2 = [[FL + 0.1, FL + 0.46], [FL + 0.46, FL + 0.83]], D1 = [[FL + 0.1, FL + 0.83]];

  // --- north run under the window + west run with the hob
  const XT = -4.28, ZW = -3.05, WD = 0.62;
  base('x', IX0 + WD, -5.75, IZ0, 1, WD, 1, D2); base('x', -5.75, -4.95, IZ0, 1, WD, 2, D1); base('x', -4.95, XT, IZ0, 1, WD, 1, D3); base('z', IZ0 + WD, -4.6, IX0, 1, WD, 1, D1); base('z', -4.6, -3.6, IX0, 1, WD, 1, D3); base('z', -3.6, ZW, IX0, 1, WD, 1, D2); b.box('paint', IX0 + WD / 2, FL, ZW + 0.009, WD, 0.86, 0.018, { color: F });
  b.col((IX0 + XT) / 2, FL, IZ0 + WD / 2, XT - IX0, 0.9, WD, 'counter'); b.col(IX0 + WD / 2, FL, (IZ0 + WD + ZW) / 2, WD, 0.9, ZW - IZ0 - WD, 'counter');
  const top = (x0, x1, z0, z1) => b.box('stone', (x0 + x1) / 2, FL + 0.86, (z0 + z1) / 2, x1 - x0, 0.04, z1 - z0), zf = IZ0 + WD + 0.02, sx0 = -5.72, sx1 = -5.02, sz0 = -5.86, sz1 = -5.47;
  top(IX0, sx0, IZ0, zf); top(sx1, XT, IZ0, zf); top(sx0, sx1, IZ0, sz0); top(sx0, sx1, sz1, zf); top(IX0, IX0 + WD + 0.02, zf, ZW + 0.03);
  { const cx = (sx0 + sx1) / 2, cz = (sz0 + sz1) / 2, w = sx1 - sx0, d = sz1 - sz0, y = FL + 0.67; b.box('steel', cx, y, cz, w + 0.02, 0.012, d + 0.02); for (const s of [-1, 1]) { b.box('steel', cx + s * (w / 2 + 0.004), y, cz, 0.012, 0.195, d + 0.02); b.box('steel', cx, y, cz + s * (d / 2 + 0.004), w + 0.02, 0.195, 0.012); } disc(b, 'frameBlack', cx, y + 0.012, cz, 0.035, 0.003, { seg: 16 });
    b.cyl(M, cx, CT, IZ0 + 0.075, 0.022, 0.026, 0.03, 16); tube(b, M, [[cx, CT, IZ0 + 0.075], [cx, CT + 0.26, IZ0 + 0.075], [cx, CT + 0.37, IZ0 + 0.13], [cx, CT + 0.36, IZ0 + 0.22], [cx, CT + 0.27, IZ0 + 0.245]], 0.012, 30); b.box(M, cx + 0.045, CT + 0.06, IZ0 + 0.075, 0.06, 0.012, 0.012); b.cyl('paint', cx + 0.42, CT, IZ0 + 0.09, 0.03, 0.03, 0.15, 14, { color: 0x5a4636 }); b.cyl(M, cx + 0.42, CT + 0.15, IZ0 + 0.09, 0.008, 0.008, 0.05, 8); }
  // stone splashback round the window and up the hob wall
  const wx0 = -6.3, wx1 = -4.45, bs = 0.014, SB = (x0, x1, y0, y1) => b.box('stone', (x0 + x1) / 2, y0, IZ0 + bs / 2, x1 - x0, y1 - y0, bs); SB(IX0, wx0, CT, YT); SB(wx1, XT, CT, YT); SB(wx0, wx1, CT, FL + 1.1); SB(wx0, wx1, FL + 2.2, YT); b.box('stone', IX0 + bs / 2, CT, (IZ0 + bs + ZW) / 2, bs, YT - CT, ZW - IZ0 - bs);
  // hob, pan, hood
  const hz = -4.1, hx = IX0 + 0.32; b.box('gloss', hx, CT, hz, 0.5, 0.008, 0.8, { r: 0.003 }); for (const [dx, dz, r] of [[-0.11, -0.24, 0.09], [0.11, -0.24, 0.07], [0, 0.02, 0.11], [-0.11, 0.27, 0.07], [0.11, 0.27, 0.09]]) b.add('steel', new THREE.RingGeometry(r - 0.004, r, 32), { m: Mx(hx + dx, CT + 0.0095, hz + dz, 0, -PI / 2) });
  { const px = hx - 0.09, pz = hz - 0.22, y = CT + 0.009; b.cyl('steel', px, y, pz, 0.105, 0.1, 0.12, 28); b.cyl('steel', px, y + 0.12, pz, 0.108, 0.108, 0.01, 28); b.sph(M, px, y + 0.145, pz, 0.016, { ws: 10, hs: 8 }); for (const s of [-1, 1]) b.box('steel', px, y + 0.085, pz + s * 0.12, 0.05, 0.012, 0.03, { r: 0.004 }); b.cyl('frameBlack', hx + 0.08, y, hz + 0.25, 0.12, 0.095, 0.045, 28); b.cyl('frameBlack', hx + 0.24, y + 0.035, hz + 0.34, 0.01, 0.012, 0.18, 8, { rz: PI / 2 }); }
  const hy = FL + 1.68, hd = 0.44; if (lvl === 4) { b.box('steel', IX0 + bs + 0.24, hy, hz, 0.48, 0.05, 0.9, { r: 0.006 }); b.box('steel', IX0 + bs + 0.13, hy + 0.05, hz, 0.24, YT - hy - 0.05, 0.3); } else { b.box('paint', IX0 + bs + hd / 2, hy, hz, hd, YT - hy, 1.14, { color: E ? 0x24262a : 0xece7dc }); b.box(M, IX0 + bs + hd / 2 + 0.004, hy, hz, hd + 0.008, 0.05, 1.156); if (E) b.box(M, IX0 + bs + hd / 2 + 0.003, YT - 0.1, hz, hd + 0.006, 0.012, 1.152); }
  b.box('led', IX0 + bs + 0.24, hy - 0.006, hz, 0.05, 0.007, 0.7);
  // floating shelves with a light line, ceramics and spices
  for (const [z0, z1] of [[-5.55, -4.72], [-3.48, ZW - 0.01]]) for (const [k, y] of [FL + 1.5, FL + 1.9].entries()) { b.box(TK, IX0 + bs + 0.12, y, (z0 + z1) / 2, 0.24, 0.032, z1 - z0); b.box('led', IX0 + bs + 0.05, y - 0.007, (z0 + z1) / 2, 0.012, 0.008, z1 - z0 - 0.06); const n = Math.floor((z1 - z0) / 0.17); for (let i = 0; i < n; i++) { const z = z0 + 0.1 + i * 0.165, x = IX0 + bs + 0.12, y2 = y + 0.032; if ((i + k) % 3 === 0) for (let j = 0; j < 5; j++) disc(b, 'paint', x, y2 + j * 0.013, z, 0.075, 0.009, { color: 0xf1ece2, seg: 24 }); else if ((i + k) % 3 === 1) turned(b, 'jar', x, y2, z, 0.9, [0xb5694a, 0xe6dfd2, 0x55605a][i % 3]); else { turned(b, 'cup', x, y2, z, 1, 0xefe9dd); turned(b, 'cup', x, y2 + 0.07, z, 1, 0xefe9dd); } } }

  // --- tall block: oven column | fridge | side panel, cupboards up to the ceiling
  const TD = 0.66, FX = -3.225; const tz = IZ0 + TD; b.box(TK, XT + 0.01, FL, IZ0 + TD / 2, 0.02, YT - FL, TD, { rot: true }); b.box(TK, -2.8, FL, IZ0 + TD / 2, 0.06, YT - FL, TD, { rot: true }); b.box('frameBlack', (XT - 2.8) / 2, FL, IZ0 + 0.3, -2.83 - XT - 0.02, YT - FL, 0.55);
  fronts('x', XT + 0.02, -3.64, IZ0, 1, TD, 1, [[FL + 0.1, FL + 0.62], [FL + 1.86, YT]], TK === 'oak' ? 'oak' : TK, { color: undefined }); fronts('x', -3.64, -2.83, IZ0, 1, TD, 2, [[FL + 1.9, YT]], TK, { color: undefined });
  const ox = (XT + 0.02 - 3.64) / 2, ow = -3.64 - XT - 0.026; const oven = (y, h, big) => { b.box('gloss', ox, y, tz - 0.01, ow, h, 0.022, { r: 0.004 }); b.box('steel', ox, y + h - 0.085, tz + 0.0025, ow - 0.004, 0.08, 0.004); b.box('gloss', ox, y + h - 0.065, tz + 0.006, 0.17, 0.04, 0.004); b.box('led', ox, y + h - 0.052, tz + 0.0085, 0.07, 0.014, 0.002); b.cyl('steel', ox, y + h - 0.125 - (ow - 0.1) / 2, tz + 0.045, 0.009, 0.009, ow - 0.1, 10, { rz: PI / 2 }); for (const s of [-1, 1]) b.box('steel', ox + s * (ow / 2 - 0.08), y + h - 0.13, tz + 0.02, 0.012, 0.012, 0.05); if (big) b.box('ember', ox, y + 0.1, tz + 0.0015, ow - 0.16, 0.012, 0.001); };
  b.mat('ember', { color: 0x301808, emissive: 0xff9a40, ei: 0.5, cast: false }); oven(FL + 0.63, 0.6, true); oven(FL + 1.25, 0.6, false);
  { const zf2 = IZ0 + 0.68; b.box('steel', FX, FL + 0.03, IZ0 + 0.32, 0.77, 1.85, 0.62); for (const s of [-1, 1]) { b.box('steel', FX + s * 0.193, FL + 0.72, zf2 - 0.025, 0.38, 1.15, 0.05, { r: 0.008 }); b.cyl(L5 ? 'brass' : 'steel', FX + s * 0.035, FL + 0.95, zf2 + 0.03, 0.009, 0.009, 0.7, 10); for (const y of [1.0, 1.6]) b.box('steel', FX + s * 0.035, FL + y, zf2 + 0.012, 0.01, 0.01, 0.04); } b.box('steel', FX, FL + 0.05, zf2 - 0.025, 0.766, 0.66, 0.05, { r: 0.008 }); b.cyl(L5 ? 'brass' : 'steel', FX, FL + 0.64 - 0.3, zf2 + 0.03, 0.009, 0.009, 0.6, 10, { rz: PI / 2 }); for (const s of [-1, 1]) b.box('steel', FX + s * 0.27, FL + 0.635, zf2 + 0.012, 0.01, 0.01, 0.04);
    b.box('gloss', FX - 0.2, FL + 1.3, zf2 + 0.001, 0.13, 0.2, 0.004); b.box('led', FX - 0.2, FL + 1.44, zf2 + 0.0035, 0.05, 0.012, 0.002);
    for (const [dx, y, w, h, c] of [[0.17, 1.36, 0.13, 0.17, 0xf7f3e8], [0.27, 1.56, 0.08, 0.08, 0xffd54a], [0.13, 1.6, 0.06, 0.06, 0x7ec8a0]]) { b.box('paint', FX + dx, FL + y, zf2 + 0.0015, w, h, 0.003, { color: c }); b.sph('paint', FX + dx, FL + y + h - 0.012, zf2 + 0.006, 0.009, { ws: 8, hs: 6, color: 0xc0392b }); } for (let i = 0; i < 5; i++) b.box('paint', FX + 0.17, FL + 1.385 + i * 0.024, zf2 + 0.0035, 0.09 - (i % 2) * 0.02, 0.004, 0.001, { color: 0x36506b }); }
  b.col(FX, FL, IZ0 + 0.34, 0.8, 1.9, 0.68, 'fridge'); b.col(ox - 0.01, FL, IZ0 + TD / 2, 0.66, 2.6, TD, 'counter');

  // --- island: thick stone top with waterfall sides, drawers on the cooking side, fluted wood on the stool side
  const X0 = -5.58, X1 = -3.3, Z0 = -4.18, Z1 = -3.28, T = E ? 0.06 : 0.05, zi = -3.6, IY = FL + 0.92; b.box(IT, (X0 + X1) / 2, IY - T, (Z0 + Z1) / 2, X1 - X0, T, Z1 - Z0); for (const x of [X0 + T / 2, X1 - T / 2]) b.box(IT, x, FL, (Z0 + Z1) / 2, T, IY - T - FL, Z1 - Z0);
  { const a = X0 + T, c = X1 - T, m = (a + c) / 2, l = c - a; b.box('frameBlack', m, FL, (Z0 + zi) / 2, l, 0.09, zi - Z0 - 0.12); b.box('frameBlack', m, FL + 0.09, (Z0 + zi) / 2, l, IY - T - FL - 0.095, zi - Z0 - 0.06); const n = 4, w = l / n; for (let i = 0; i < n; i++) for (const [y0, y1] of [[0.1, 0.36], [0.36, 0.6], [0.6, 0.82]]) b.box('paint', a + w * (i + 0.5), FL + y0 + 0.0015, Z0 + 0.02, w - 0.003, y1 - y0 - 0.003, 0.018, { color: F });
    if (L5) { const k = Math.floor(l / 0.05); for (let i = 0; i < k; i++) b.cyl('wood', a + (i + 0.5) * l / k, FL + 0.09, zi - 0.03, 0.021, 0.021, IY - T - FL - 0.095, 8, { rot: true }); } else b.box(TK, m, FL + 0.09, zi - 0.02, l, IY - T - FL - 0.095, 0.02, { rot: true });
    b.box('led', m, IY - T - 0.012, zi + 0.03, l - 0.06, 0.01, 0.014); b.box('led', m, FL + 0.082, zi - 0.075, l - 0.1, 0.008, 0.008); b.col((X0 + X1) / 2, FL, (Z0 + Z1) / 2, X1 - X0, 0.92, Z1 - Z0, 'counter'); }
  for (const x of [-5.1, -4.44, -3.78]) barStool(b, x, -3.24, P.seat, L5 ? 'brass' : 'frameBlack');
  // island pendants
  for (const x of [-5.1, -4.44, -3.78]) { const z = -3.72, y = CEIL - 1.02; b.cyl(M, x, y + 0.2, z, 0.004, 0.004, 0.82, 6); disc(b, M, x, CEIL - 0.022, z, 0.05, 0.02, { seg: 20 }); if (lvl === 4) { b.add('frameBlack', new THREE.SphereGeometry(0.15, 28, 12, 0, PI * 2, 0, PI / 2), { m: Mx(x, y + 0.05, z) }); b.add('glow', new THREE.SphereGeometry(0.143, 28, 12, 0, PI * 2, 0, PI / 2), { m: Mx(x, y + 0.046, z) }); b.sph('led', x, y + 0.08, z, 0.04, { ws: 12, hs: 8 }); } else if (!E) { b.cyl('brass', x, y + 0.1, z, 0.03, 0.05, 0.1, 20); b.cyl('glow', x, y - 0.1, z, 0.05, 0.05, 0.2, 24); } else { b.sph('glow', x, y + 0.06, z, 0.115, { ws: 28, hs: 18 }); b.add('brass', new THREE.TorusGeometry(0.15, 0.008, 8, 48), { m: Mx(x, y + 0.06, z, 0.4, 0.3) }); b.cyl('brass', x, y + 0.165, z, 0.02, 0.035, 0.05, 14); } }

  // --- things on the counters
  const fruit = (x, y, z, s = 1) => { turned(b, 'bowl', x, y, z, s, L5 ? 0x33373a : 0xefe9dd); const fc = [0xc62828, 0xe8731a, 0x9ccc3c, 0xe8731a, 0xd9402b, 0xf0b400, 0xb02a2a]; for (let i = 0; i < 7; i++) { const a = i * 1.05, r = i > 5 ? 0 : 0.075 * s; b.sph('paint', x + Math.cos(a) * r, y + (i > 5 ? 0.125 : 0.075) * s, z + Math.sin(a) * r, 0.04 * s, { color: fc[i], ws: 14, hs: 10 }); } for (let k = 0; k < 3; k++) tube(b, 'paint', [[-0.09, 0.12, 0.05 - k * 0.03], [0, 0.165, 0.06 - k * 0.03], [0.09, 0.13, 0.05 - k * 0.03]].map(([p, q, r]) => [x + p * s, y + q * s, z + r * s]), 0.016 * s, 10, { color: 0xf2cb2e }); };
  fruit(-4.0, IY, -3.9, 1); b.box(L5 ? 'wood' : 'oak', -5.05, IY, -3.88, 0.44, 0.025, 0.28, { r: 0.008, ry: 0.12 }); b.cyl('paint', -5.12, IY + 0.025, -3.88, 0.035, 0.035, 0.2, 14, { rz: PI / 2 - 0.0, color: 0xc98d4f }); b.box('steel', -4.98, IY + 0.026, -3.79, 0.2, 0.002, 0.03, { ry: 0.2 }); b.box('frameBlack', -4.84, IY + 0.026, -3.755, 0.1, 0.014, 0.02, { ry: 0.2, r: 0.005 }); for (let i = 0; i < 3; i++) b.sph('paint', -4.95 + i * 0.05, IY + 0.05, -3.93 + (i % 2) * 0.03, 0.025, { color: 0xd23c2a, ws: 12, hs: 8 });
  { const y2 = bookStack(b, -4.52, IY, -3.96, 2, rnd, 0.2); void y2; for (const [x, z] of [[-5.0, -3.42], [-4.44, -3.42]]) { disc(b, 'cloth', x, IY + 0.001, z, 0.15, 0.004, { color: L5 ? 0xb9a88c : 0x8f9a94 }); disc(b, 'paint', x, IY + 0.005, z, 0.1, 0.008, { color: 0xf4efe5 }); } turned(b, 'cup', -4.98, IY + 0.013, -3.42, 1, 0xf4efe5); b.cyl('glass', -3.78, IY, -3.44, 0.032, 0.028, 0.13, 16); b.cyl('paint', -3.6, IY, -3.52, 0.036, 0.036, 0.2, 16, { color: 0x2f6fd0 }); b.cyl('frameBlack', -3.6, IY + 0.2, -3.52, 0.03, 0.034, 0.04, 16); }
  { const z = IZ0 + 0.24; b.box('steel', -6.72, CT, z, 0.26, 0.34, 0.34, { r: 0.02 }); b.box('gloss', -6.72, CT + 0.2, z + 0.171, 0.22, 0.11, 0.006); b.box('frameBlack', -6.72, CT + 0.01, z + 0.2, 0.2, 0.03, 0.1, { r: 0.004 }); turned(b, 'cup', -6.72, CT + 0.04, z + 0.2, 0.9, 0xf4efe5); b.box('led', -6.66, CT + 0.24, z + 0.1745, 0.03, 0.03, 0.001);
    b.cyl('steel', -4.62, CT, z - 0.02, 0.08, 0.095, 0.17, 24); b.sph('steel', -4.62, CT + 0.17, z - 0.02, 0.08, { sy: 0.35 }); b.sph('frameBlack', -4.62, CT + 0.205, z - 0.02, 0.014, { ws: 8, hs: 6 }); tube(b, 'frameBlack', [[-4.7, CT + 0.16, z - 0.02], [-4.76, CT + 0.25, z - 0.02], [-4.62, CT + 0.29, z - 0.02], [-4.54, CT + 0.18, z - 0.02]], 0.009, 16);
    turned(b, 'jar', -6.42, CT, z - 0.05, 1.3, 0xe6dfd2); turned(b, 'jar', -6.24, CT, z - 0.08, 1, 0xb5694a); }
  { const x = IX0 + 0.14, z = -3.3; turned(b, 'jar', x + 0.04, CT, z, 1.25, 0x33373a); for (let k = 0; k < 6; k++) { const a = k * 1.1; rod(b, k % 2 ? 'paint' : M, x + 0.04 + Math.cos(a) * 0.02, CT + 0.05, z + Math.sin(a) * 0.02, x + 0.04 + Math.cos(a) * 0.06, CT + 0.36 + (k % 3) * 0.02, z + Math.sin(a) * 0.06, 0.006); } b.box(TK, IX0 + bs + 0.05, CT, -4.78, 0.02, 0.42, 0.28, { r: 0.008, rz: -0.12, rot: true }); b.box(TK, IX0 + bs + 0.09, CT, -4.9, 0.02, 0.32, 0.22, { r: 0.008, rz: -0.14 }); b.box('frameBlack', IX0 + 0.2, CT, -5.2, 0.14, 0.2, 0.1, { r: 0.01, rz: 0.12 }); for (let k = 0; k < 4; k++) b.box('steel', IX0 + 0.155 + k * 0.026, CT + 0.2, -5.2, 0.01, 0.07, 0.022, { rz: 0.12 }); }
  { const L = [[-5.98, IZ0 + 0.1, 0.55, 2], [-4.88, IZ0 + 0.1, 0.5, 4]].map(([x, z, s, ry]) => { turned(b, 'cone', x, CT, z, 0.5, 0xd8cdbb); return { x, y: CT + 0.075, z, ry, s }; }); L.push({ x: 2.14, y: CT + 0.075, z: -2.75, ry: 1, s: L5 ? 0.0001 : 0.8 }); b.instances('calathea_orbifolia_01', 1, L, { noTint: true, cast: false }); }
  b.box('cloth', ox + 0.12, FL + 0.8, tz + 0.052, 0.2, 0.36, 0.012, { r: 0.005, color: P.acc[0] }); b.box('cloth', -5.05, FL, -4.78, 2.0, 0.012, 0.62, { r: 0.004, color: L5 ? 0xb9ab95 : 0x9aa39c }); for (const s of [-1, 1]) b.box('cloth', -5.05 + s * 0.88, FL + 0.002, -4.78, 0.05, 0.013, 0.62, { color: 0xf0e9dc });

  // --- dining by the tall window
  const TX = -1.06, TZ = -4.42, tl = L5 ? 2.0 : 1.55, td = L5 ? 0.95 : 0.88, ty = FL + 0.74; if (E) { b.box('stone', TX, ty - 0.03, TZ, tl, 0.03, td, { r: 0.012 }); for (const s of [-1, 1]) { b.push(TX + s * 0.55, FL, TZ); b.cyl('brass', 0, 0.02, 0, 0.2, 0.2, 0.67, 36); for (let i = 0; i < 26; i++) { const a = i / 26 * PI * 2; b.cyl('brass', Math.cos(a) * 0.2, 0.02, Math.sin(a) * 0.2, 0.021, 0.021, 0.67, 6); } disc(b, 'frameBlack', 0, 0, 0, 0.22, 0.02); disc(b, 'frameBlack', 0, 0.69, 0, 0.24, 0.02); b.pop(); } }
  else { b.box(L5 ? 'wood' : 'oak', TX, ty - 0.036, TZ, tl, 0.036, td, { r: 0.012 }); if (L5) { for (const s of [-1, 1]) { rod(b, 'frameBlack', TX + s * 0.78, ty - 0.04, TZ - 0.34, TX + s * 0.62, FL + 0.01, TZ + 0.34, 0.022); rod(b, 'frameBlack', TX + s * 0.78, ty - 0.04, TZ + 0.34, TX + s * 0.62, FL + 0.01, TZ - 0.34, 0.022); } b.box('frameBlack', TX, ty - 0.06, TZ, 1.5, 0.022, 0.06); } else for (const sx of [-1, 1]) for (const sz of [-1, 1]) rod(b, 'frameBlack', TX + sx * (tl / 2 - 0.16), ty - 0.03, TZ + sz * (td / 2 - 0.14), TX + sx * (tl / 2 - 0.09), FL, TZ + sz * (td / 2 - 0.09), 0.018); }
  b.col(TX, FL, TZ, tl, 0.75, td, 'table'); const xs = L5 ? [-0.64, 0, 0.64] : [-0.37, 0.37]; for (const dx of xs) { diningChair(b, TX + dx, TZ - td / 2 - 0.2, 0, P.seat, M); diningChair(b, TX + dx, TZ + td / 2 + 0.2, PI, P.seat, M); }
  b.box('cloth', TX, ty + 0.001, TZ, tl * 0.92, 0.004, 0.3, { color: L5 ? 0xd9cdb8 : 0x8f9a94 }); turned(b, 'vase', TX, ty + 0.005, TZ, 0.72, L5 ? 0x33373a : 0xe6dfd2); bouquet(b, TX, ty + 0.26, TZ, 0.66, rnd, E); for (const dx of xs) for (const s of [-1, 1]) { const z = TZ + s * (td / 2 - 0.16); disc(b, 'paint', TX + dx, ty + 0.002, z, 0.125, 0.01, { color: 0xf4efe5, seg: 32 }); disc(b, 'paint', TX + dx, ty + 0.012, z, 0.09, 0.008, { color: L5 ? 0x6d7a70 : 0xe3ddd0, seg: 28 }); for (const [k, o] of [[-1, 0.155], [1, 0.155]]) b.box(M, TX + dx + k * o, ty + 0.002, z, 0.012, 0.004, 0.18, { r: 0.0015 }); b.cyl('glass', TX + dx + 0.13, ty + 0.002, z - s * 0.15, 0.03, 0.026, 0.11, 14); }
  { const y = FL + 1.72; if (lvl === 4) { b.cyl('frameBlack', TX, y + 0.24, TZ, 0.004, 0.004, CEIL - y - 0.24, 6); b.cyl('frameBlack', TX, y + 0.2, TZ, 0.05, 0.06, 0.05, 20); b.add('glow', new THREE.CylinderGeometry(0.1, 0.34, 0.24, 40, 1, true), { m: Mx(TX, y + 0.1, TZ) }); b.sph('led', TX, y + 0.08, TZ, 0.06, { ws: 14, hs: 10 }); } else { for (const s of [-1, 1]) b.cyl(M, TX + s * 0.55, y + 0.1, TZ, 0.004, 0.004, CEIL - y - 0.1, 6); b.box(M, TX, y + 0.09, TZ, 1.5, 0.025, 0.03); if (E) for (let i = 0; i < 6; i++) { const x = TX - 0.65 + i * 0.26, h = i % 2 ? 0.09 : 0.02; b.cyl(M, x, y + 0.09 - h, TZ, 0.008, 0.008, h + 0.002, 8); b.sph('glow', x, y - 0.0 - h, TZ, 0.085, { ws: 22, hs: 14 }); } else b.box('led', TX, y + 0.08, TZ, 1.46, 0.012, 0.022); } }
  curtains(b, [[-2.74, -2.3], [0.36, 0.78]], L5 ? CEIL - 0.115 : CEIL - 0.03, IZ0 + 0.13, P.drape, 21); b.box('frameBlack', -0.98, L5 ? CEIL - 0.115 : CEIL - 0.03, IZ0 + 0.13, 3.56, 0.025, 0.03);

  // --- east wall: sideboard with picture (4) or a lit glass display cabinet (5, 6)
  const ex = VX - 0.06, ez0 = -4.2, ez1 = -2.56, em = (ez0 + ez1) / 2, ew = ez1 - ez0, ed = 0.36; const Qe = Pp('z', ex, -1);
  Qe('frameBlack', em, FL, 0.16, ew - 0.04, 0.09, 0.3); Qe('frameBlack', em, FL + 0.09, 0.165, ew, 0.77, 0.32); fronts('z', ez0, ez1, ex, -1, ed, 3, L5 ? D2 : D1, TK, { color: undefined }); Qe('stone', em, FL + 0.86, ed / 2, ew + 0.01, 0.04, ed + 0.015); b.col(ex - ed / 2, FL, em, ed, L5 ? 2.6 : 0.9, ew, 'sideboard');
  if (!L5) { art(b, 1, ex, FL + 1.62, em, -PI / 2, 0.6, 0.9); turned(b, 'cone', 2.14, CT, -2.75, 0.62, 0xe6dfd2); turned(b, 'vase', 2.12, CT, -3.92, 0.8, 0x55605a); bookStack(b, 2.12, CT, -3.45, 3, rnd, PI / 2); }
  else {
    const y0 = CT, y1 = YT, h = y1 - y0, dd = 0.3; Qe('stone', em, y0, 0.008, ew, h, 0.012); for (const z of [ez0 + 0.012, em - ew / 6, em + ew / 6, ez1 - 0.012]) Qe(M, z, y0, dd / 2, 0.02, h, dd); Qe(M, em, y1 - 0.02, dd / 2, ew, 0.02, dd); for (const k of [0, 1, 2]) b.quad('glass', ex - dd + 0.004, (y0 + y1) / 2, ez0 + ew / 3 * (k + 0.5), ew / 3 - 0.02, h - 0.03, { ry: -PI / 2 });
    [0.5, 0.96, 1.42].forEach((dy, r) => { const y = y0 + dy; Qe(TK, em, y, dd / 2, ew - 0.03, 0.02, dd - 0.04); }); [0, 0.5, 0.96, 1.42].forEach((dy, r) => { const y = y0 + dy + (r ? 0.02 : 0); Qe('led', em, r === 3 ? y1 - 0.03 : y0 + [0.5, 0.96, 1.42][r] - 0.008, 0.03, ew - 0.08, 0.008, 0.012); for (let c = 0; c < 3; c++) for (let i = 0; i < 3; i++) { const z = ez0 + ew / 3 * (c + 0.5) + (i - 1) * 0.15, x = ex - 0.15, q = (r + c) % 4; if (q === 0) { if (i !== 1) turned(b, 'cone', x, y, z, 0.55, 0xf1ece2); else turned(b, 'cone', x, y, z, 0.8, 0xc9a05a); } else if (q === 1) { b.cyl('glass', x, y + 0.075, z, 0.036, 0.026, 0.09, 16); b.cyl('glass', x, y, z, 0.004, 0.028, 0.075, 12); } else if (q === 2) { for (let j = 0; j < 4 + i; j++) disc(b, 'paint', x, y + j * 0.012, z, 0.07, 0.009, { color: i === 1 ? 0x6d7a70 : 0xf1ece2, seg: 22 }); } else turned(b, i === 1 ? 'vase' : 'jar', x, y, z, i === 1 ? 0.7 : 0.95, [0xb5694a, 0xe6dfd2, 0x33373a][i]); } });
  }
  art(b, 3, -1.55, FL + 1.55, ZK, PI, 0.6, 0.9, M);
  // ceiling
  if (L5) cove(b, IX0 + 0.001, VX - 0.061, IZ0 + 0.001, ZK - 0.001, CEIL, 0.36); if (E) { b.box('wood', -4.44, CEIL - 0.06, -3.72, 2.5, 0.05, 0.8); b.box('led', -4.44, CEIL - 0.066, -3.72, 2.36, 0.007, 0.012); }
  downlights(b, [[-6.2, -4.9], [-4.9, -4.9], [-3.4, -4.75], [-5.6, -2.7], [-3.4, -2.75], [0.9, -3.2], [0.9, -4.9]], CEIL);
  lamp(b, -4.6, 2.75, -4.0, 30, 11); lamp(b, 0.0, 2.7, -4.1, 24, 10);
  noCast(b, 'paint', 'brass', 'art', 'steel'); b.finish();
  return {
    group: b.group, colliders: b.colliders, obstacles: b.obstacles, walls: b.walls,
    slots: { fridge: { pos: V3(-3.225, FL, -4.62), rotY: PI, size: [0.8, 0.8] } },
    lights: b.lights || [], setNight: dayNight(b),
    photoSpots: [PS(VX - 0.06, -5.1, -1, 0, 'kitchen1', 1.2, 1.1), PS(-3.7, ZK, 0, -1, 'kitchen1', 3.0, 1.1)],
    rooms: [{ id: 'kitchen1', name: 'מטבח', box: new THREE.Box3(V3(IX0, FL - 0.1, IZ0), V3(VX - 0.06, CEIL, ZK)) }],
    navPoints: [order(60, 0.3, FL, -2.6), order(61, -2.5, FL, -2.6), order(61.5, -2.68, FL, -3.5), order(61.7, -2.7, FL, -4.7), order(62, -4.5, FL, -4.78), order(62.2, -2.7, FL, -4.7), order(62.4, -2.68, FL, -3.5), order(62.6, -2.5, FL, -2.6), order(62.8, -5.9, FL, -2.58), order(63, -2.5, FL, -2.6), order(64, 0.3, FL, -2.6)],
    dispose() { b.dispose(); },
  };
}
