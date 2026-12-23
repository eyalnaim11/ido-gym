// The modern garden of the villa stages (4-6): rendered boundary wall with dark slats, lit gate, slab path, bollards, tree uplights, planted bed; stage 6 adds a car gate, a carport and a covered car.
import { THREE, villaMats, rod, LOT, DX, EX1, V3, hash3 } from './housekit.js';

export function villaGarden(b, S, T, { lvl, X0, gateA, gateB, trees }) {
  const E = lvl >= 6, P5 = lvl >= 5, lamps = [];
  villaMats(b);
  b.mat('gravel', { tex: 'brushed_concrete_03', tile: 0.8, color: 0x4b4a48, cast: false });
  // ---- boundary: a low white wall with six dark horizontal slats above it, posts every 2.5 m
  const CAR = [7.75, 11.55];                                   // stage 6: the car gate (closed)
  const slats = (ax, m, c, len, y0, y1, n, t = 0.03) => { const h = (y1 - y0) / n; for (let i = 0; i < n; i++) if (ax) b.box('alu', m, y0 + i * h, c, len, h - 0.028, t); else b.box('alu', c, y0 + i * h, m, t, h - 0.028, len); };
  const run = (x0, z0, x1, z1) => {
    const ax = Math.abs(z1 - z0) < 1e-6, len = ax ? x1 - x0 : z1 - z0, m = ax ? (x0 + x1) / 2 : (z0 + z1) / 2, c = ax ? z0 : x0;
    if (ax) b.box('plasterExt', m, 0, c, len, 0.5, 0.18); else b.box('plasterExt', c, 0, m, 0.18, 0.5, len);
    slats(ax, m, c, len, 0.54, 1.5, 6);
    const n = Math.max(1, Math.round(len / 2.5)); for (let i = 0; i <= n; i++) { const q = -len / 2 + len * i / n + m; b.box('alu', ax ? q : c, 0.5, ax ? c : q, 0.06, 1.02, 0.06); }
  };
  run(X0, -LOT, LOT, -LOT); run(X0, -LOT, X0, LOT); run(LOT, -LOT, LOT, LOT);
  const wing = P5 ? 1.6 : 0.55, wh = P5 ? 2.2 : 1.9;
  run(X0, LOT, gateA - wing, LOT); if (E) run(CAR[1] + 0.3, LOT, LOT, LOT); else run(gateB + wing, LOT, LOT, LOT);
  // ---- gate: two white (stage 6: stone) wings with a light line, the open slatted leaf, the name on a dark plate; from stage 5 a dark portal beam
  for (const [x0, x1] of [[gateA - wing, gateA], [gateB, gateB + wing]]) {
    const xc = (x0 + x1) / 2, w = x1 - x0; b.box(E ? 'stone' : 'plasterExt', xc, 0, LOT, w, wh, 0.42); b.box('alu', xc, wh, LOT, w + 0.05, 0.045, 0.47);
    for (const s of [-1, 1]) b.box('led', xc, wh - 0.05, LOT + s * 0.216, w - 0.12, 0.016, 0.012);
    b.col(xc, 0, LOT, w, wh, 0.42, 'post'); lamps.push(V3(xc, wh + 0.35, LOT - 0.5));
  }
  if (P5) { b.box('alu', (gateA + gateB) / 2, wh + 0.32, LOT, gateB - gateA + 1.5, 0.16, 0.5); for (const x of [gateA - 0.62, gateB + 0.62]) b.box('alu', x, wh + 0.04, LOT, 0.12, 0.29, 0.12); b.box('led', (gateA + gateB) / 2, wh + 0.312, LOT, gateB - gateA + 1.1, 0.01, 0.05); }
  const gz = LOT - 0.8; for (const y of [0.12, 1.55]) b.box('alu', gateA - 0.07, y, gz, 0.05, 0.05, 1.5); for (const z of [gz - 0.73, gz + 0.73]) b.box('alu', gateA - 0.07, 0.1, z, 0.05, 1.5, 0.05); slats(false, gz, gateA - 0.07, 1.42, 0.2, 1.52, 8, 0.025);
  const sign = b.trackTex(S.canvasTex(512, 176, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 120px "Arial Hebrew", Arial, sans-serif'; g.shadowColor = 'rgba(255,210,150,0.9)'; g.shadowBlur = 14; g.fillStyle = '#fff3df'; g.fillText('עידו', w / 2, h / 2 + 4); }));
  const sm = b.mat('gateSign', { color: 0x1b1d20, rough: 0.5, emissive: 0xffffff, ei: 0.95, cast: false }); sm.emissiveMap = sign;
  if (P5) for (const [x, s] of [[gateA - 0.8, 1], [gateB + 0.8, -1]]) { b.box('alu', x, 1.18, LOT + s * 0.222, 1.26, 0.46, 0.03); b.quad('gateSign', x, 1.41, LOT + s * 0.239, 1.2, 0.41, { ry: s > 0 ? 0 : Math.PI, uvRect: [0, 0, 1, 1] }); }
  // ---- path: big stone slabs with grass joints
  for (let z = 19.35; z > 8.2; z -= 1.17) b.box('pave', DX, 0, z, 1.7, 0.035, 1.0, { r: 0.006 });
  b.box('pave', DX, 0, 7.72, 2.4, 0.035, 0.9, { r: 0.006 });
  // ---- night glow on the ground (additive discs, no real lights)
  const glowTex = b.trackTex(S.canvasTex(128, 128, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,214,150,0.85)'); gr.addColorStop(0.45, 'rgba(255,190,110,0.28)'); gr.addColorStop(1, 'rgba(255,170,90,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }));
  const glow = new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  glow.userData.tile = [1, 1]; glow.userData.cast = false; glow.userData.receive = false; b.mats.glowPool = glow; b.owned.push(glow);
  // light climbing a wall from a lamp in the soil: strongest at the foot, fading out softly to the top and the sides
  const washTex = b.trackTex(S.canvasTex(128, 256, (g, w, h) => { const d = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = 1 - y / h, half = 0.16 + 0.8 * Math.sqrt(v), u = Math.abs(x / (w - 1) * 2 - 1) / half; const side = Math.exp(-3.2 * u * u) * Math.min(1, (1 - Math.abs(x / (w - 1) * 2 - 1)) * 6), up = Math.pow(1 - v, 1.7), k = (y * w + x) * 4; d.data[k] = 255; d.data[k + 1] = 200; d.data[k + 2] = 130; d.data[k + 3] = 235 * side * up; } g.putImageData(d, 0, 0); }));
  const wash = new THREE.MeshBasicMaterial({ map: washTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  wash.userData.tile = [1, 1]; wash.userData.cast = false; wash.userData.receive = false; b.mats.wallWash = wash; b.owned.push(wash);
  // slim bollards with a light slot on the path side
  const bol = (x, z) => { const s = x < DX ? 1 : -1; b.quad('glowPool', x + s * 0.5, 0.045, z, 2.4, 2.4, { rx: -Math.PI / 2 }); b.box('alu', x, 0, z, 0.09, 0.72, 0.13, { r: 0.004 }); b.box('led', x + s * 0.046, 0.56, z, 0.008, 0.09, 0.1); b.col(x, 0, z, 0.16, 0.75, 0.16, 'post'); lamps.push(V3(x + s * 0.35, 0.75, z)); };
  for (const [x, z] of [[4.2, 9.4], [6.6, 11.7], [4.2, 14.0], [6.6, 16.3]]) bol(x, z);
  if (E) for (const [x, z] of [[6.6, 9.4], [4.2, 11.7], [4.2, 16.3]]) bol(x, z);
  // ground spots under the trees
  for (const [x, z] of trees) { b.quad('glowPool', x, 0.05, z, 4.2, 4.2, { rx: -Math.PI / 2 }); for (const a of [0.6, 2.7]) { const px = x + Math.cos(a) * 0.9, pz = z + Math.sin(a) * 0.9; b.cyl('alu', px, 0, pz, 0.06, 0.07, 0.12, 12); b.cyl('led', px, 0.12, pz, 0.045, 0.045, 0.006, 12); } }
  // ---- planted bed along the stone side of the house, wall-washers behind the plants
  const bx0 = EX1 + 0.04, bx1 = EX1 + 0.95, bz0 = -3.4, bz1 = 3.6, plants = { shrub_03: [], fern_02: [] };
  b.box('gravel', (bx0 + bx1) / 2, 0, (bz0 + bz1) / 2, bx1 - bx0, 0.05, bz1 - bz0); b.box('alu', bx1, 0, (bz0 + bz1) / 2, 0.02, 0.09, bz1 - bz0 + 0.02); for (const z of [bz0, bz1]) b.box('alu', (bx0 + bx1) / 2, 0, z, bx1 - bx0, 0.09, 0.02);
  for (let i = 0; i < 11; i++) { const z = bz0 + 0.35 + i * 0.63; plants[i % 3 ? 'shrub_03' : 'fern_02'].push({ x: bx0 + 0.42 + hash3(i, 1, 2) * 0.16, y: 0.02, z, ry: i * 1.9, s: 0.6 + hash3(i, 4, 1) * 0.25 }); }
  for (const z of [-2.6, 0, 2.6]) { b.box('alu', bx0 + 0.12, 0.05, z, 0.12, 0.07, 0.2); b.box('led', bx0 + 0.12, 0.12, z, 0.09, 0.006, 0.17); }
  for (const z of [-2.6, 0, 2.6]) b.quad('wallWash', EX1 + 0.022, 1.75, z, 2.5, 3.4, { ry: Math.PI / 2 });          // light washing up the wall
  for (const x of [-3.52, ...(P5 ? [6.42] : [])]) b.quad('wallWash', x, 1.7, -6.262, 1.9, 3.2, { ry: Math.PI });
  b.col((bx0 + bx1) / 2, 0, (bz0 + bz1) / 2, bx1 - bx0, 0.7, bz1 - bz0, 'planter');
  for (const [id, list] of Object.entries(plants)) b.instances(id, 0, list, { cast: true });
  // ---- stage 6: car gate, paved bay, black carport with cedar slats, a covered car
  if (E) {
    const gc = (CAR[0] + CAR[1]) / 2 + 0.0, gw = CAR[1] - CAR[0], cx = 9.75, z0 = 12.3, z1 = 19.4;
    for (const y of [0.1, 1.78]) b.box('alu', gc, y, LOT, gw, 0.06, 0.06); slats(true, gc, LOT, gw, 0.2, 1.76, 9, 0.03); for (const x of [CAR[0] + 0.05, gc, CAR[1] - 0.05]) b.box('alu', x, 0.05, LOT, 0.07, 1.78, 0.07);
    b.box('stone', CAR[1] + 0.15, 0, LOT, 0.4, wh, 0.42); b.box('alu', CAR[1] + 0.15, wh, LOT, 0.45, 0.045, 0.47);
    for (let i = 0; i < 3; i++) for (let k = 0; k < 6; k++) b.box('pave', cx - 1.24 + i * 1.24, 0, z0 + 0.6 + k * 1.19, 1.16, 0.03, 1.11, { r: 0.006 });
    if (S.models.has('covered_car')) { b.model('covered_car', cx, 0.03, 15.7, Math.PI, { scale: 1.0 }); b.col(cx, 0, 15.7, 1.85, 1.45, 4.5, 'car'); }
    const PX = 11.62, H = 2.62; for (const z of [13.0, 18.3]) { b.box('alu', PX, 0, z, 0.16, H, 0.16); b.col(PX, 0, z, 0.18, H, 0.18, 'post'); b.box('alu', cx + 0.0, H, z, 4.0, 0.2, 0.14); }
    for (const x of [cx - 2.0, cx + 1.95]) b.box('alu', x, H, 15.65, 0.08, 0.2, 5.6); for (let z = 12.95; z < 18.4; z += 0.2) b.box('cedar', cx, H + 0.06, z, 3.86, 0.11, 0.05, { rot: true });
    b.box('led', cx, H - 0.008, 13.0, 3.4, 0.01, 0.04); b.box('led', cx, H - 0.008, 18.3, 3.4, 0.01, 0.04); b.quad('glowPool', cx, 0.045, 15.6, 6.4, 7.0, { rx: -Math.PI / 2 }); lamps.push(V3(cx - 1.6, 2.3, 15.6));
  }
  return { lamps, setNight(on) { glow.opacity = on ? 0.55 : 0; wash.opacity = on ? 0.6 : 0; b.mats.led.emissiveIntensity = on ? 3.4 : 0.7; } };
}
