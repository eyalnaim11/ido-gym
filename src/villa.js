// The modern villa of stages 4-6 (white render, stone, cedar, floor-to-ceiling glass, flat roofs, light lines).
//   villaShell(S, lvl)  ground floor: walls, glazing, floors, porch, back door, low roof          -> replaces house1..3_shell
//   villaUp(S, lvl)     second floor shell, stairs, balcony frame; from lvl 5 the third floor + roof terrace (no furniture: rooms-up.js)
//   villaPatio(S, lvl)  the garden terrace in front of the living room: paving, lounge, fire pit, pergola, reflecting pool, planting
// The plan, stair ramps, doorways and training slots are the same as in stage 3, so navigation and saves keep working.
import { THREE, Builder, wallRun, openingTrim, stdMats, rod, noCast, villaMats, villaNight, glazing, glassRail, stairGlass, skyGlass,
  FL, CEIL, WTOP, DOORH, IX0, IX1, IZ0, IZ1, EX0, EX1, EZ0, EZ1, HZ, VX, DX, FRONT_DOOR, O_KITCHEN, GYM_DOOR, BACK_DOOR, BDX,
  FU, CU, WTOP_U, F3, C3, W3, ZS3, ST3_BIAS, ST3_T, ST3_R, ST3_Z0, ST3_Z1, ST_R, ST_T, W1X, V3, PS, order, hash3 } from './housekit.js';

const DBS = [3.1, 4.1];                                    // doorway to the guest room (the old storage room)
export const FX0 = -0.7, FX1 = 7.6, FZ = 5.95;             // the white frame round the upper front (outer x, front edge z)
export const LX1 = -0.6, LCEIL = 6.0;                      // stage 6: the double-height living room runs from IX0 to LX1, ceiling at LCEIL
const STW = [-1.75, 0.95], STY = [2.35, FU + 2.4];         // tall stair window in the east wall (z range, y range)

const win = (a, b, y0, y1, o = {}) => ({ a, b, y0, y1, kind: 'window', ...o });
const door = (ab, y = FL) => ({ a: ab[0], b: ab[1], y0: y, y1: y + DOORH, kind: 'door' });
const open = (ab, y = FL) => ({ a: ab[0], b: ab[1], y0: y, y1: y + DOORH, kind: 'open' });

function innerMats(b, lvl) {
  const wall = (k, c) => b.mat(k, { tex: 'painted_plaster_wall', noMap: true, tile: 3.0, color: c, env: 'int', normal: 0.3, noRough: true, rough: 0.93 });
  wall('wallLiving', lvl >= 5 ? 0xece7dd : 0xeae3d6); wall('wallKitchen', 0xe6e2d8); wall('wallGym', 0xe1e5e9); wall('wallBedroom', 0xd9d6cc); wall('wallU1', lvl >= 5 ? 0xd3dbe2 : 0xc8d6e4); wall('wallU2', 0xece6da);
  b.mat('ao', { basic: true });
  b.mat('trim', { color: 0xf6f4ee, rough: 0.6, env: 'int' });
  b.mat('door', { tex: 'natural_walnut_veneer', tile: [1.4, 1.4], rot: true, color: 0xb08a6a, rough: 0.6, env: 'int' });
  b.mat('ceiling', { tex: 'white_plaster_02', noMap: true, tile: [3, 3], color: 0xf7f5f0, env: 'int', normal: 0.2, noRough: true, rough: 0.95 });
  b.mat('oakStep', { tex: 'oak_wood_planks', tile: [1.6, 1.6], color: [1.75, 2.15, 2.6], env: 'int', noRough: true, rough: 0.55 });
  skyGlass(b, 'glassIn', 0.35, 0.09, 0.16); b.S.interiorEnv(b.mats.glassIn, 0.35);
}
// a flat roof: dark membrane, white parapet, dark coping. sides = which edges get a parapet
function flatRoof(b, r, x0, x1, z0, z1, y, sides = 'nsew', h = 0.34) {
  const xc = (x0 + x1) / 2, zc = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
  r.box('roofFlat', xc, y - 0.14, zc, w - 0.16, 0.14, d - 0.16); b.colliders.push(b.S.phys.addBox([xc, y - 0.07, zc], [w / 2, 0.07, d / 2], 0, 'roof'));
  const P = (cx, cz, ww, dd) => { r.box('plasterExt', cx, y - 0.16, cz, ww + 0.03, h + 0.14, dd + 0.03); r.box('alu', cx, y + h - 0.02, cz, ww + 0.08, 0.045, dd + 0.08); };
  if (sides.includes('n')) P(xc, z0 + 0.1, w, 0.2); if (sides.includes('s')) P(xc, z1 - 0.1, w, 0.2);
  if (sides.includes('w')) P(x0 + 0.1, zc, 0.2, d); if (sides.includes('e')) P(x1 - 0.1, zc, 0.2, d);
}
// recessed downlight in a soffit
const spot = (b, x, y, z, r = 0.05) => { b.cyl('alu', x, y - 0.012, z, r + 0.018, r + 0.018, 0.014, 18); b.cyl('led', x, y - 0.018, z, r, r, 0.008, 16); };

function signMat(b, S) {
  const t = b.trackTex(S.canvasTex(512, 176, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 128px "Arial Hebrew", Arial, sans-serif'; g.shadowColor = 'rgba(255,210,150,0.9)'; g.shadowBlur = 14; g.fillStyle = '#fff3df'; g.fillText('עידו', w / 2, h / 2 + 4);
  }));
  const m = b.mat('sign', { color: 0x1b1d20, rough: 0.5, emissive: 0xffffff, ei: 0.95, cast: false }); m.emissiveMap = t; return m;
}

// ================================================================== ground floor
export function villaShell(S, lvl) {
  const E = lvl >= 6, b = new Builder(S, 'villa' + lvl + '_shell'), r = new Builder(S, 'roof');
  villaMats(b, r); innerMats(b, lvl); signMat(b, S);
  r.mats.ceiling = b.mats.ceiling;
  b.mat('metal', { color: 0x9a9c9e, metal: 0.9, rough: 0.3 });
  if (lvl === 4) b.mat('fLiving', { tex: 'oak_wood_planks', tile: [2.4, 2.4], color: [1.75, 2.15, 2.6], env: 'int', cast: false, noRough: true, rough: 0.5, normal: 0.6 });
  else b.mat('fLiving', { tex: 'marble_01', tile: [2.6, 2.6], color: E ? 0xfffaf0 : 0xf4ece0, env: 'int', envK: 0.3, cast: false, noRough: true, rough: E ? 0.22 : 0.36, normal: 0.4 });
  b.mat('fTile', { tex: 'marble_01', tile: [2.6, 2.6], color: 0xf6efe4, env: 'int', cast: false, noRough: true, rough: 0.34, normal: 0.4 });
  b.mat('fBed', { tex: 'oak_wood_planks', tile: [2.4, 2.4], color: [1.75, 2.15, 2.6], env: 'int', cast: false, noRough: true, rough: 0.55, normal: 0.6 });
  if (E) b.mat('slate', { tex: 'granite_tile', tile: [2.4, 2.4], color: 0xb9babd, normal: 0.8 });
  const side = lvl >= 5 ? 'stone' : 'plasterExt';

  const WY = FL + 0.12, WH = FL + 2.58;
  const runs = [
    // front: glass living room | pier | glass lounge | stone entrance wall
    ...(E ? [{ axis: 'x', c: EZ1 - 0.1, s0: -7.3, s1: LX1 + 0.1, y0: 0, y1: WTOP_U, t: 0.2, ext: 1, top: LCEIL, openings: [win(-6.8, -1.05, WY, 5.72, { n: 4, transoms: [3.05] })],
      skins: [{ off: 0.05, th: 0.1, mat: 'plasterExt', y0: 0 }, { off: -0.05, th: 0.1, mat: 'wallLiving', y0: FL, skirt: true }] }] : []),
    { axis: 'x', c: EZ1 - 0.1, s0: E ? LX1 + 0.1 : -7.3, s1: 7.3, y0: 0, y1: WTOP, t: 0.2, ext: 1, openings: [...(E ? [] : [win(-6.8, -1.05, WY, WH, { n: 4 })]), win(-0.15, 3.55, WY, WH, { n: 3 }), door(FRONT_DOOR)],
      skins: [{ off: 0.05, th: 0.1, mat: 'plasterExt', y0: 0, s1: 3.75 }, { off: 0.07, th: 0.14, mat: 'stone', y0: 0, s0: 3.75 }, { off: -0.05, th: 0.1, mat: 'wallLiving', y0: FL, skirt: true }] },
    { axis: 'x', c: EZ0 + 0.1, s0: -7.3, s1: 7.3, y0: 0, y1: WTOP, t: 0.2, ext: -1, openings: [win(-6.3, -4.45, FL + 1.1, FL + 2.2, { n: 2 }), win(-2.6, 0.55, FL + 0.12, WH, { n: 3 }), win(3.4, 5.2, FL + 1.0, WH, { n: 2 }), door(BACK_DOOR)],
      skins: [{ off: -0.05, th: 0.1, mat: 'plasterExt', y0: 0 }, { off: 0.05, th: 0.1, mat: 'wallKitchen', y0: FL, s1: VX, skirt: true }, { off: 0.05, th: 0.1, mat: 'wallBedroom', y0: FL, s0: VX, skirt: true }] },
    { axis: 'z', c: EX0 + 0.1, s0: EZ0, s1: EZ1, y0: 0, y1: WTOP, t: 0.2, ext: -1, openings: [open(GYM_DOOR)],
      skins: [{ off: -0.05, th: 0.1, mat: 'wallGym', y0: 0 }, { off: 0.05, th: 0.1, mat: 'wallKitchen', y0: FL, s0: IZ0, s1: HZ, skirt: true }, { off: 0.05, th: 0.1, mat: 'wallLiving', y0: FL, s0: HZ, s1: IZ1, skirt: true }] },
    { axis: 'z', c: EX1 - 0.1, s0: EZ0, s1: EZ1, y0: 0, y1: WTOP, t: 0.2, ext: 1, openings: [win(-5.2, -3.6, FL + 0.12, WH, { n: 2 }), win(STW[0], STW[1], STY[0], WTOP, { raw: true })],
      skins: [{ off: 0.05, th: 0.1, mat: side, y0: 0 }, { off: -0.05, th: 0.1, mat: 'wallBedroom', y0: FL, s0: IZ0, s1: HZ, skirt: true }, { off: -0.05, th: 0.1, mat: 'wallLiving', y0: FL, s0: HZ, s1: IZ1, skirt: true }] },
    { axis: 'x', c: HZ, s0: IX0, s1: IX1, y0: FL, y1: CEIL, t: 0.12, ext: 0, collY0: FL, openings: [open(O_KITCHEN), door(DBS)],
      skins: [{ off: 0.03, th: 0.06, mat: 'wallLiving', y0: FL, skirt: true }, { off: -0.03, th: 0.06, mat: 'wallKitchen', y0: FL, s1: VX, skirt: true }, { off: -0.03, th: 0.06, mat: 'wallBedroom', y0: FL, s0: VX, skirt: true }] },
    { axis: 'z', c: VX, s0: IZ0, s1: HZ - 0.06, y0: FL, y1: CEIL, t: 0.12, ext: 0, collY0: FL, openings: [],
      skins: [{ off: -0.03, th: 0.06, mat: 'wallKitchen', y0: FL, skirt: true }, { off: 0.03, th: 0.06, mat: 'wallBedroom', y0: FL, skirt: true }] },
    // stage 6: the raised part of the living room (west clerestory over the gym roof, wall over the kitchen)
    ...(E ? [{ axis: 'z', c: EX0 + 0.1, s0: -2.2, s1: EZ1, y0: WTOP, y1: WTOP_U, t: 0.2, ext: -1, openings: [win(-1.3, 3.2, 4.35, 5.72, { n: 4 })], skins: [{ off: -0.05, th: 0.1, mat: 'plasterExt', y0: WTOP }, { off: 0.05, th: 0.1, mat: 'wallLiving', y0: WTOP }] },
      { axis: 'x', c: -2.1, s0: EX0, s1: LX1 + 0.1, y0: CEIL, y1: WTOP_U, t: 0.2, ext: -1, openings: [], skins: [{ off: -0.05, th: 0.1, mat: 'plasterExt', y0: CEIL }, { off: 0.05, th: 0.1, mat: 'wallLiving', y0: CEIL }] }] : []),
  ];
  for (const run of runs) {
    wallRun(b, run);
    for (const op of run.openings) {
      openingTrim(b, run, op);
      if (op.kind !== 'window') {
        const w = op.b - op.a, inOff = run.ext ? -run.ext * 0.05 : 0, th = run.ext ? 0.1 : run.t;
        if (run.axis === 'x') b.box('fTile', (op.a + op.b) / 2, FL - 0.02, run.c + inOff, w, 0.02, th); else b.box('fTile', run.c + inOff, FL - 0.02, (op.a + op.b) / 2, th, 0.02, w);
        if (run.ext) { if (run.axis === 'x') b.box('pave', (op.a + op.b) / 2, FL - 0.02, run.c - inOff, w, 0.02, th); }
      }
    }
  }
  // dark recessed base line instead of a plinth band
  const PB = 0.02, PH = 0.16;
  b.box('alu', (EX0 + 4.0) / 2, 0, EZ1 + PB / 2, 4.0 - EX0, PH, PB); b.box('alu', (EX0 + 0.4) / 2, 0, EZ0 - PB / 2, 0.4 - EX0, PH, PB); b.box('alu', (2.4 + EX1) / 2, 0, EZ0 - PB / 2, EX1 - 2.4, PH, PB); b.box('alu', EX1 + PB / 2, 0, -1, PB, PH, 10.4);

  // slab, floors, colliders
  b.box('plinth', 0, 0, -1.0, 14.76, FL - 0.02, 10.36);
  const fb = (key, x0, x1, z0, z1) => b.box(key, (x0 + x1) / 2, FL - 0.02, (z0 + z1) / 2, x1 - x0, 0.02, z1 - z0);
  fb('fLiving', IX0, IX1, HZ + 0.06, IZ1); fb('fTile', IX0, VX - 0.06, IZ0, HZ - 0.06); fb('fBed', VX + 0.06, IX1, IZ0, HZ - 0.06);
  b.colliders.push(S.phys.addBox([0, FL / 2, -1.0], [7.4, FL / 2, 5.2], 0, 'floor'));

  // porch: floating stone steps with a light line under every tread (same ramp as before), glass sides
  b.box('pave', DX, 0.05, 5.1, 2.8, FL - 0.05, 1.8, { r: 0.008 }); b.box('alu', DX, 0, 5.1, 2.7, 0.05, 1.7);
  b.colliders.push(S.phys.addBox([DX, FL / 2, 5.1], [1.4, FL / 2, 0.9], 0, 'porch'));
  for (const [z, h] of [[6.875, 0.15], [6.525, 0.30], [6.175, 0.45]]) {
    b.box('pave', DX, h - 0.07, z, 2.2, 0.07, 0.37, { r: 0.008 }); b.box('plinth', DX, 0, z - 0.03, 2.0, h - 0.07, 0.29); b.box('led', DX, h - 0.085, z + 0.15, 1.96, 0.014, 0.014);
    b.step(DX - 1.1, DX + 1.1, z - 0.175, z + 0.175, h);
  }
  b.colliders.push(S.phys.addRamp([DX, 0, 7.25], [DX, FL, 6.12], 2.2, 'porch-steps'));
  glassRail(b, 4.03, 4.22, 4.03, 5.95, FL, 0.95); glassRail(b, 6.77, 4.22, 6.77, 5.95, FL, 0.95);

  // front door: a wide walnut leaf standing open against the inner wall, long steel pull; sign and wall lights on the stone
  b.box('door', 6.4, FL, 3.93, 0.98, DOORH - 0.03, 0.055, { r: 0.004, rot: true }); b.col(6.4, FL, 3.93, 0.98, DOORH - 0.03, 0.055, 'door');
  b.cyl('alu', 6.78, FL + 0.45, 3.865, 0.014, 0.014, 1.2, 10); for (const y of [0.6, 1.5]) b.cyl('alu', 6.78, FL + y, 3.885, 0.008, 0.008, 0.05, 6, { rx: Math.PI / 2 });
  { const lx = 4.63; b.box('door', lx, FL, -2.185, 0.98, DOORH - 0.03, 0.045, { r: 0.004, rot: true }); b.col(lx, FL, -2.185, 0.95, DOORH - 0.03, 0.045, 'door'); b.box('alu', lx + 0.36, 1.45, -2.215, 0.14, 0.018, 0.03); }
  b.box('alu', DX, FL + DOORH + 0.08, EZ1 + 0.045, 1.5, 0.46, 0.05); b.quad('sign', DX, FL + DOORH + 0.31, EZ1 + 0.0715, 1.46, 0.42, { uvRect: [0, 0, 1, 1] });
  for (const x of [4.4, 6.68]) { b.box('alu', x, 1.72, EZ1 + 0.09, 0.09, 0.3, 0.1, { r: 0.006 }); b.box('led', x, 2.018, EZ1 + 0.09, 0.07, 0.008, 0.08); b.box('led', x, 1.714, EZ1 + 0.09, 0.07, 0.008, 0.08); }
  // canopy over the living-room glass (stages 4-5): the balcony slab line carried on to the west, cedar underneath
  if (!E) {
    b.box('plasterExt', (EX0 + FX0) / 2 - 0.05, CEIL + 0.06, 4.9, FX0 - EX0 + 0.1, 0.24, 1.4); b.box('cedar', (EX0 + FX0) / 2 - 0.05, CEIL + 0.03, 4.88, FX0 - EX0, 0.03, 1.32, { rot: true });
    b.box('alu', (EX0 + FX0) / 2 - 0.05, CEIL + 0.3, 4.9, FX0 - EX0 + 0.12, 0.03, 1.42);
    b.colliders.push(S.phys.addBox([(EX0 + FX0) / 2, CEIL + 0.18, 4.9], [(FX0 - EX0) / 2, 0.15, 0.7], 0, 'roof'));
    for (let i = 0; i < 5; i++) spot(b, -6.6 + i * 1.35, CEIL + 0.03, 5.0);
  }

  // kitchen back door: stone deck + steps, glass sides, walnut leaf
  b.box('pave', BDX, 0, -6.6, 1.6, FL, 0.8, { r: 0.008 }); b.colliders.push(S.phys.addBox([BDX, FL / 2, -6.6], [0.8, FL / 2, 0.4], 0, 'porch'));
  for (const [z, h] of [[-7.175, 0.45], [-7.525, 0.30], [-7.875, 0.15]]) { b.box('pave', BDX, 0, z, 1.2, h, 0.35, { r: 0.008 }); b.step(BDX - 0.6, BDX + 0.6, z - 0.175, z + 0.175, h); }
  b.colliders.push(S.phys.addRamp([BDX, 0, -8.25], [BDX, FL, -7.12], 1.2, 'back-steps'));
  glassRail(b, BDX - 0.78, -7.0, BDX - 0.78, -6.22, FL, 0.95); glassRail(b, BDX + 0.78, -7.0, BDX + 0.78, -6.22, FL, 0.95);
  // the back-door leaf stands open outside, flat against the wall (the kitchen window is where it used to rest)
  b.box('door', 2.45, FL, EZ0 - 0.05, 0.95, DOORH - 0.03, 0.05, { r: 0.004, rot: true }); b.col(2.45, FL, EZ0 - 0.05, 0.95, DOORH - 0.03, 0.05, 'door'); b.box('alu', 2.82, 1.45, EZ0 - 0.09, 0.12, 0.018, 0.03);
  b.box('alu', 0.72, 1.9, EZ0 - 0.05, 0.09, 0.26, 0.09); b.box('led', 0.72, 1.894, EZ0 - 0.05, 0.07, 0.008, 0.07);

  // back wall: a cedar panel between the kitchen windows, the stone of the side wrapping the corner, a light line under both
  b.box('cedar', -3.52, 0.16, EZ0 - 0.02, 1.5, WTOP - 0.36, 0.04); b.box('led', -3.52, 0.13, EZ0 - 0.03, 1.4, 0.012, 0.02);
  if (lvl >= 5) { b.box('stone', 6.42, 0.16, EZ0 - 0.02, 2.0, WTOP - 0.36, 0.04); b.box('led', 6.42, 0.13, EZ0 - 0.03, 1.8, 0.012, 0.02); }
  // roofs (hidden in plan views)
  if (E) {
    r.box('ceiling', (IX0 + LX1) / 2, LCEIL, (HZ + 0.06 + IZ1) / 2, LX1 - IX0, 0.1, IZ1 - HZ - 0.06); b.colliders.push(S.phys.addBox([(IX0 + LX1) / 2, LCEIL + 0.05, 1.0], [(LX1 - IX0) / 2, 0.05, 3.0], 0, 'ceiling'));
    r.box('ceiling', (IX0 + LX1) / 2, CEIL, (IZ0 + HZ) / 2, LX1 - IX0, 0.1, HZ - IZ0); b.colliders.push(S.phys.addBox([(IX0 + LX1) / 2, CEIL + 0.05, (IZ0 + HZ) / 2], [(LX1 - IX0) / 2, 0.05, (HZ - IZ0) / 2], 0, 'ceiling'));
    flatRoof(b, r, EX0 - 0.05, LX1 + 0.1, -2.25, EZ1 + 0.05, WTOP_U + 0.1, 'nw');
    flatRoof(b, r, EX0, LX1 + 0.1, EZ0, -2.2, WTOP, 'nw');
    // the frame round the tall glass: roof slab + west fin reaching out over the terrace
    r.box('plasterExt', (EX0 + FX0) / 2 - 0.05, WTOP_U - 0.12, 4.95, FX0 - EX0 + 0.3, 0.46, 1.5); r.box('alu', (EX0 + FX0) / 2 - 0.05, WTOP_U + 0.34, 4.95, FX0 - EX0 + 0.34, 0.045, 1.54); r.box('cedar', (EX0 + FX0) / 2, WTOP_U - 0.15, 4.93, FX0 - EX0 - 0.1, 0.03, 1.4, { rot: true });
    b.box('stone', EX0 - 0.1, WTOP + 0.1, 4.92, 0.3, WTOP_U - 0.22 - WTOP, 1.45); b.box('stone', EX0 - 0.1, 0, 5.43, 0.3, WTOP + 0.1, 0.43);          // below the gym roof only the part outside the gym b.col(EX0 - 0.1, 0, 4.92, 0.3, 6, 1.45, 'wall');
    for (let i = 0; i < 5; i++) spot(b, -6.5 + i * 1.3, WTOP_U - 0.15, 5.0, 0.06);
    b.box('led', (EX0 + FX0) / 2, WTOP_U - 0.16, 5.6, FX0 - EX0 - 0.5, 0.012, 0.03);
  } else {
    r.box('ceiling', (IX0 - 0.5) / 2, CEIL, -1.0, -0.5 - IX0, 0.1, 10.0); b.colliders.push(S.phys.addBox([(IX0 - 0.5) / 2, CEIL + 0.05, -1.0], [(-0.5 - IX0) / 2, 0.05, 5.0], 0, 'ceiling'));
    flatRoof(b, r, EX0, -0.55, EZ0, EZ1, WTOP, 'nsw');
  }
  flatRoof(b, r, -0.6, EX1, EZ0, -3.95, WTOP, 'ne');
  r.finish(); r.group.name = 'roof'; b.finish(); b.group.add(r.group);
  return {
    group: b.group, colliders: b.colliders, obstacles: b.obstacles, walls: b.walls, steps: b.steps, slots: {}, rooms: [], setNight: villaNight(b),
    lamps: [V3(6.68, 1.95, EZ1 + 0.45), V3(1.9, 1.95, EZ0 - 0.4)],
    navPoints: [order(20, DX, FL, 5.6), order(21, DX, FL, 3.3), order(76.1, BDX, FL, -4.6), order(76.2, BDX, FL, -6.7), order(76.3, BDX, 0, -8.7)],
    dispose() { b.dispose(); r.dispose(); },
  };
}

// ================================================================== second floor (+ third floor and roof terrace from stage 5): shell, stairs, balcony
export function villaUp(S, lvl) {
  const T3 = lvl >= 5, E = lvl >= 6, b = new Builder(S, 'villa' + lvl + '_up'), r = new Builder(S, 'roof');
  villaMats(b, r); innerMats(b, lvl); r.mats.ceiling = b.mats.ceiling;
  b.mat('fUpWood', { tex: 'oak_wood_planks', tile: [2.4, 2.4], color: [1.75, 2.15, 2.6], env: 'int', cast: false, noRough: true, rough: 0.52, normal: 0.6 });
  b.mat('fUpTile', E ? { tex: 'marble_01', tile: [2.6, 2.6], color: 0xfffaf0, env: 'int', cast: false, noRough: true, rough: 0.24, normal: 0.4 } : { tex: 'oak_wood_planks', tile: [2.4, 2.4], color: [1.75, 2.15, 2.6], env: 'int', cast: false, noRough: true, rough: 0.52, normal: 0.6 });
  noCast(b, 'ceiling', 'wallU1', 'wallU2', 'trim', 'door'); b.mats.pave.userData.cast = true;          // the terrace floor is the roof of the rooms below
  const westIn = E ? 'wallLiving' : 'plasterExt';          // in stage 6 the lower west wall is seen from inside the tall living room
  const WU = [FU + 0.12, FU + 2.42];
  const runs = [
    { axis: 'x', c: 4.1, s0: -0.5, s1: 7.3, y0: 3.7, y1: WTOP_U, t: 0.2, ext: 1, base: FU, top: CU, collY0: FU, openings: [win(0.05, 3.15, ...WU, { n: 3 }), door([4.9, 5.9], FU), win(6.02, 7.05, ...WU, { n: 1 })],
      skins: [{ off: 0.05, th: 0.1, mat: 'cedar', y0: 3.3 }, { off: -0.052, th: 0.104, mat: 'wallU1', y0: FU, s1: W1X, skirt: true }, { off: -0.052, th: 0.104, mat: 'wallU2', y0: FU, s0: W1X, skirt: true }] },
    { axis: 'x', c: -3.9, s0: -0.5, s1: 7.3, y0: 3.7, y1: WTOP_U, t: 0.2, ext: -1, base: FU, top: CU, collY0: FU, openings: [win(0.2, 2.2, FU + 1.72, FU + 2.42, { n: 2 }), win(6.2, 7.0, FU + 0.9, FU + 2.42, { n: 1 })],
      skins: [{ off: -0.05, th: 0.1, mat: 'plasterExt', y0: 3.7 }, { off: 0.05, th: 0.1, mat: 'wallU1', y0: FU, s1: W1X, skirt: true }, { off: 0.05, th: 0.1, mat: 'wallU2', y0: FU, s0: W1X, skirt: true }] },
    { axis: 'z', c: 7.3, s0: -4.0, s1: 4.2, y0: 3.7, y1: WTOP_U, t: 0.2, ext: 1, base: FU, top: CU, collY0: FU, openings: [win(2.0, 3.6, ...WU, { n: 1 }), win(-3.5, -2.3, ...WU, { n: 1 }), win(STW[0], STW[1], 3.4, STY[1], { raw: true })],
      skins: [{ off: 0.05, th: 0.1, mat: T3 ? 'stone' : 'plasterExt', y0: 3.7 }, { off: -0.052, th: 0.104, mat: 'wallU2', y0: FU, s1: STW[0], skirt: true }, { off: -0.052, th: 0.104, mat: 'wallU2', y0: FU, s0: STW[0], s1: 1.45 }, { off: -0.052, th: 0.104, mat: 'wallU2', y0: FU, s0: 1.45, skirt: true }] },
    { axis: 'z', c: -0.5, s0: -4.0, s1: 4.2, y0: 3.7, y1: WTOP_U, t: 0.2, ext: -1, base: FU, top: CU, collY0: FU, openings: [],
      skins: [...(E ? [{ off: -0.05, th: 0.1, mat: 'plasterExt', y0: 3.7, s1: -2.1 }, { off: -0.05, th: 0.1, mat: westIn, y0: CEIL, s0: -2.1 }] : [{ off: -0.05, th: 0.1, mat: 'cedar', y0: 3.7 }]), { off: 0.05, th: 0.1, mat: 'wallU1', y0: FU, skirt: true }] },
    { axis: 'z', c: W1X, s0: -3.8, s1: 4.0, y0: FU, y1: CU, t: 0.12, ext: 0, base: FU, top: CU, collY0: FU, openings: [door([-1.95, -1.1], FU)],
      skins: [{ off: -0.03, th: 0.06, mat: 'wallU1', y0: FU, skirt: true }, { off: 0.03, th: 0.06, mat: 'wallU2', y0: FU, skirt: true }] },
  ];
  for (const run of runs) { wallRun(b, run); for (const op of run.openings) openingTrim(b, run, op); }
  glazing(b, 'z', 7.33, STW[0], STW[1], STY[0], STY[1], 1, 2, [3.55]);          // the tall stair window

  // floor slabs with the stairwell holes, ceilings
  const slab = (x0, x1, z0, z1, key) => { const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; b.box('ceiling', cx, CEIL, cz, w, FU - 0.02 - CEIL, d); b.box(key, cx, FU - 0.02, cz, w, 0.02, d); b.colliders.push(S.phys.addBox([cx, (CEIL + FU) / 2, cz], [w / 2, (FU - CEIL) / 2, d / 2], 0, 'floor')); };
  slab(-0.5, W1X, -3.9, 4.2, 'fUpWood'); slab(W1X, 6.25, -3.9, -2.0, 'fUpTile'); slab(W1X, 4.15, -2.0, -1.05, 'fUpTile'); slab(W1X, 6.25, -1.05, 4.2, 'fUpTile'); slab(6.25, 7.32, -3.9, -2.0, 'fUpTile'); slab(6.25, 7.32, 1.45, 4.2, 'fUpTile');
  b.box('ceiling', 3.35, CEIL, -4.95, 7.7, 0.1, 2.2); b.colliders.push(S.phys.addBox([3.35, CEIL + 0.05, -4.95], [3.85, 0.05, 1.1], 0, 'ceiling'));
  const ceilSlab = (x0, x1, z0, z1) => { const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; b.box('ceiling', cx, CU, cz, w, 0.1, d); b.colliders.push(S.phys.addBox([cx, CU + 0.05, cz], [w / 2, 0.05, d / 2], 0, 'ceiling')); };
  if (T3) { ceilSlab(-0.45, 3.5, -3.8, 4.0); ceilSlab(4.6, 7.15, -3.8, 4.0); ceilSlab(3.5, 4.6, -3.8, ST3_Z1 - 0.1); ceilSlab(3.5, 4.6, 3.3, 4.0); } else ceilSlab(-0.45, 7.15, -3.8, 4.0);

  // stairs: same flights and ramps as stage 3; closed white risers, oak treads with a light line, glass balustrade
  const xA = 6.725, zB = -1.525, yk = (k) => FL + k * ST_R, yL = yk(9), z0 = 1.45;
  for (let k = 1; k <= 8; k++) {
    const zc = z0 - (k - 0.5) * ST_T, y = yk(k);
    b.box('wallU2', xA, FL, zc, 0.95, y - 0.05 - FL, ST_T); b.box('oakStep', xA, y - 0.05, zc + 0.015, 0.97, 0.05, ST_T + 0.03, { r: 0.006 }); b.box('led', xA, y - 0.062, zc + ST_T / 2 + 0.012, 0.8, 0.01, 0.012);
    b.col(xA, FL, zc, 0.95, y - 0.12 - FL, ST_T, 'stairs'); b.step(xA - 0.475, xA + 0.475, zc - ST_T / 2, zc + ST_T / 2, y);
    if (k >= 2) b.col(6.235, y, zc, 0.04, 1.0, ST_T, 'stairrail');
  }
  b.box('wallU2', xA, FL, -1.475, 0.95, yL - 0.05 - FL, 1.05); b.box('oakStep', xA, yL - 0.05, -1.475, 0.97, 0.05, 1.05, { r: 0.006 }); b.step(xA - 0.475, xA + 0.475, -2.0, -0.95, yL);
  b.colliders.push(S.phys.addBox([xA, (FL + yL) / 2, -1.475], [0.475, (yL - FL) / 2, 0.525], 0, 'stairs'));
  for (let k = 10; k <= 16; k++) {
    const xc = 6.25 - (k - 9.5) * ST_T, y = yk(k);
    b.box('wallU2', xc, FL, zB, ST_T, y - 0.05 - FL, 0.95); b.box('oakStep', xc + 0.015, y - 0.05, zB, ST_T + 0.03, 0.05, 0.97, { r: 0.006 }); b.box('led', xc + ST_T / 2 + 0.012, y - 0.062, zB, 0.012, 0.01, 0.8);
    b.col(xc, FL, zB, ST_T, y - 0.12 - FL, 0.95, 'stairs'); b.col(xc, y, -1.03, ST_T, 1.0, 0.04, 'stairrail'); b.step(xc - ST_T / 2, xc + ST_T / 2, zB - 0.475, zB + 0.475, y);
  }
  b.colliders.push(S.phys.addRamp([xA, FL, z0 + 0.15], [xA, yL, z0 + 0.15 - 9 * ST_T], 0.95, 'stairs-a'));
  b.colliders.push(S.phys.addRamp([6.25 + ST_T / 2, yL, zB], [6.25 - 7.5 * ST_T, FU, zB], 0.95, 'stairs-b'));
  stairGlass(b, 6.235, yk(1), z0 + 0.0, 6.235, yL, z0 - 8 * ST_T); stairGlass(b, 6.235, yL, -1.02, 4.0, FU, -1.02);
  const guard = (x0, z0_, x1, z1_) => glassRail(b, x0, z0_, x1, z1_, FU, 1.0, 'glassIn');
  guard(6.25, -1.05, 6.25, 1.45); guard(6.25, 1.45, 7.2, 1.45); guard(4.45, -1.05, 6.25, -1.05); guard(4.15, -2.02, 7.2, -2.02);

  // the white frame: balcony slab along the whole front, side fins, roof slab; cedar inside, glass rail
  const FC = (FX0 + FX1) / 2, FW = FX1 - FX0, zF = (4.2 + FZ) / 2, dF = FZ - 4.2, topY = T3 ? F3 - 0.2 : CU;
  b.box('plasterExt', FC, CEIL, zF, FW, FU - 0.03 - CEIL, dF); b.box('cedar', FC, FU - 0.03, zF - 0.02, FW - 0.5, 0.03, dF - 0.04, { rot: true });
  b.colliders.push(S.phys.addBox([FC, (CEIL + FU) / 2, zF], [FW / 2, (FU - CEIL) / 2, dF / 2], 0, 'balcony'));
  for (const [x, y0] of [[FX0 + 0.13, CEIL], [FX1 - 0.13, 0]]) { b.box(y0 ? 'plasterExt' : 'stone', x, y0, zF, 0.26, topY - y0, dF - 0.004); b.col(x, y0, zF, 0.26, topY - y0, dF, 'wall'); }
  b.box('plasterExt', FC, topY, zF, FW, 0.42, dF); b.box('alu', FC, topY + 0.42, zF, FW + 0.04, 0.04, dF + 0.04); b.box('cedar', FC, topY - 0.025, zF - 0.03, FW - 0.52, 0.025, dF - 0.1, { rot: true });
  b.colliders.push(S.phys.addBox([FC, topY + 0.21, zF], [FW / 2, 0.21, dF / 2], 0, 'roof'));
  b.box('led', FC, topY - 0.034, 4.26, FW - 0.6, 0.012, 0.03); for (let i = 0; i < 6; i++) { spot(b, 0.1 + i * 1.35, topY - 0.025, 5.2); spot(b, 0.1 + i * 1.35, CEIL, 5.2); }
  glassRail(b, FX0 + 0.26, FZ - 0.07, FX1 - 0.26, FZ - 0.07, FU, 1.02);
  // balcony door leaf (glass, against the inner wall) and the door of Ido's room
  glazing(b, 'x', 3.93, 6.02, 6.98, FU, FU + DOORH - 0.03, 1, 1); b.col(6.5, FU, 3.93, 0.96, DOORH - 0.03, 0.045, 'door');
  b.box('door', W1X + 0.1, FU, -2.4, 0.045, DOORH - 0.03, 0.9, { r: 0.004, rot: true }); b.col(W1X + 0.1, FU, -2.4, 0.045, DOORH - 0.03, 0.9, 'door'); b.box('alu', W1X + 0.135, FU + 1.0, -2.06, 0.03, 0.018, 0.13);
  // light fins on the blank west face and the back so no side is a bare box
  if (!T3) flatRoof(b, r, -0.6, EX1, -4.0, EZ1, WTOP_U + 0.1, 'nsew', 0.3);

  if (T3) {
    const WF = [F3 + 0.12, F3 + 2.5], d3 = (a, c, kind = 'door') => ({ a, b: c, y0: F3, y1: F3 + DOORH, kind });
    const runs3 = [
      { axis: 'x', c: -3.9, s0: -0.5, s1: 7.3, y0: WTOP_U, y1: W3, t: 0.2, ext: -1, base: F3, top: C3, collY0: F3, openings: [],
        skins: [{ off: -0.05, th: 0.1, mat: 'cedar', y0: WTOP_U }, { off: 0.05, th: 0.1, mat: 'wallU1', y0: F3, s1: W1X, skirt: true }, { off: 0.05, th: 0.1, mat: 'wallU2', y0: F3, s0: W1X, skirt: true }] },
      { axis: 'x', c: ZS3, s0: -0.5, s1: 7.3, y0: F3, y1: W3, t: 0.12, ext: 1, base: F3, top: C3, collY0: F3, openings: [win(-0.25, 2.1, ...WF, { n: 2 }), d3(2.15, 3.25), d3(3.55, 4.55, 'open'), win(4.65, 5.55, ...WF, { n: 1 }), d3(5.6, 6.6), win(6.65, 7.1, ...WF, { n: 1 })],
        skins: [{ off: 0.03, th: 0.06, mat: 'plasterExt', y0: F3 }, { off: -0.03, th: 0.06, mat: 'wallU1', y0: F3, s1: W1X, skirt: true }, { off: -0.03, th: 0.06, mat: 'wallU2', y0: F3, s0: W1X, skirt: true }] },
      { axis: 'z', c: 7.3, s0: -4.0, s1: ZS3 + 0.06, y0: WTOP_U, y1: W3, t: 0.2, ext: 1, base: F3, top: C3, collY0: F3, openings: [],
        skins: [{ off: 0.05, th: 0.1, mat: 'stone', y0: WTOP_U }, { off: -0.05, th: 0.1, mat: 'wallU2', y0: F3, skirt: true }] },
      { axis: 'z', c: -0.5, s0: -4.0, s1: ZS3 + 0.06, y0: WTOP_U, y1: W3, t: 0.2, ext: -1, base: F3, top: C3, collY0: F3, openings: [win(-3.1, -1.7, F3 + 0.9, F3 + 2.5, { n: 1 })],
        skins: [{ off: -0.05, th: 0.1, mat: 'cedar', y0: WTOP_U }, { off: 0.05, th: 0.1, mat: 'wallU1', y0: F3, skirt: true }] },
      { axis: 'z', c: W1X, s0: -3.8, s1: ZS3, y0: F3, y1: C3, t: 0.12, ext: 0, base: F3, top: C3, collY0: F3, openings: [d3(-2.7, -1.8)],
        skins: [{ off: -0.03, th: 0.06, mat: 'wallU1', y0: F3, skirt: true }, { off: 0.03, th: 0.06, mat: 'wallU2', y0: F3, skirt: true }] },
    ];
    for (const run of runs3) { wallRun(b, run); for (const op of run.openings) openingTrim(b, run, op); }
    const zR = -3.8, zS = ZS3 - 0.06, zc3 = (zR + zS) / 2, dz3 = zS - zR;
    b.box('ceiling', 3.4, C3, zc3, 7.6, 0.1, dz3); b.colliders.push(S.phys.addBox([3.4, C3 + 0.05, zc3], [3.8, 0.05, dz3 / 2], 0, 'ceiling'));
    // a thin roof plate that floats 1.3 m out over the terrace: cedar underneath, a light line and downlights
    const RZ0 = -4.15, RZ1 = 0.85, rz = (RZ0 + RZ1) / 2, rd = RZ1 - RZ0;
    r.box('plasterExt', 3.4, W3 - 0.06, rz, 8.5, 0.3, rd); r.box('alu', 3.4, W3 + 0.24, rz, 8.56, 0.05, rd + 0.06); r.box('roofFlat', 3.4, W3 + 0.29, rz, 8.1, 0.01, rd - 0.4);
    r.box('cedar', 3.4, W3 - 0.09, (ZS3 + 0.06 + RZ1) / 2, 8.3, 0.03, RZ1 - ZS3 - 0.16, { rot: true }); r.box('led', 3.4, W3 - 0.1, RZ1 - 0.2, 7.9, 0.012, 0.03);
    for (const x of [0.4, 1.9, 4.9, 6.3]) spot(b, x, W3 - 0.09, 0.2);
    b.colliders.push(S.phys.addBox([3.4, W3 + 0.09, rz], [4.25, 0.15, rd / 2], 0, 'roof'));
    b.box('plasterExt', 3.4, C3 + 0.1, ZS3, 7.8, W3 - C3 - 0.16, 0.12);
    const floor3 = (x0, x1, z0, z1, key) => { const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; b.box(key, cx, CU + 0.1, cz, w, F3 - CU - 0.1, d, { rot: key === 'cedar' }); b.colliders.push(S.phys.addBox([cx, (CU + 0.1 + F3) / 2, cz], [w / 2, (F3 - CU - 0.1) / 2, d / 2], 0, 'floor')); };
    const zW = ZS3 + 0.06;
    floor3(-0.4, 3.45, zR, zW, 'fUpWood'); floor3(3.45, 3.55, zR, zW, 'fUpTile'); floor3(4.55, 7.2, zR, zW, 'fUpTile'); floor3(3.55, 4.55, zR, ST3_Z1, 'fUpTile');
    floor3(-0.4, 3.45, zW, 4.0, 'pave'); floor3(4.6, 7.2, zW, 4.0, 'pave'); floor3(3.45, 4.6, 3.3, 4.0, 'pave');
    // white upstand + glass round the terrace, glass round the stairwell
    for (const [cx, cz, w, d] of [[-0.5, 1.88, 0.2, 4.64], [7.3, 1.88, 0.2, 4.64], [3.4, 4.1, 8.0, 0.2]]) { b.box('plasterExt', cx, WTOP_U - 0.1, cz, w + 0.03, 0.3, d + 0.03); b.box('alu', cx, WTOP_U + 0.2, cz, w + 0.07, 0.03, d + 0.07); }
    const rail3 = (x0, z0_, x1, z1_, k = 'glassOut') => glassRail(b, x0, z0_, x1, z1_, F3, 1.1, k);
    rail3(-0.34, ZS3 + 0.1, -0.34, 3.94); rail3(-0.34, 3.94, 7.14, 3.94); rail3(7.14, ZS3 + 0.1, 7.14, 3.94); rail3(3.45, ZS3 + 0.1, 3.45, 3.3); rail3(4.6, ZS3 + 0.1, 4.6, 3.3); rail3(3.45, 3.3, 4.6, 3.3);
    // stairs second -> third floor (one ramp on the nosing line, see stage 5 notes in housekit constants)
    const slopeA = Math.atan2(ST3_R, ST3_T);
    for (let k = 2; k <= 16; k++) {
      const zs = ST3_Z0 - (k - 1) * ST3_T, zc = zs - ST3_T / 2, y = FU + (k - 1) * ST3_R;
      b.box('oakStep', 4.05, y - 0.05, zc + 0.012, 1.0, 0.05, ST3_T + 0.04, { r: 0.006 }); b.box('wallU2', 4.05, y - ST3_R, zs - 0.01, 1.0, ST3_R - 0.05, 0.02); b.box('led', 4.05, y - 0.062, zs + 0.012, 0.84, 0.01, 0.012); b.step(3.55, 4.55, zc - ST3_T / 2, zc + ST3_T / 2, y, zc > 0.45 ? 9 : 0.06);
      if (zc > 0.45) { b.box('wallU2', 4.05, FU, zc, 1.0, y - 0.05 - FU, ST3_T - 0.02); if (y - 0.12 > FU + 0.02) b.colliders.push(S.phys.addBox([4.05, (FU + y - 0.12) / 2, zc], [0.5, (y - 0.12 - FU) / 2, ST3_T / 2 - 0.01], 0, 'stairs-c')); }
    }
    for (const x of [3.575, 4.525]) { const zm = (0.45 + ST3_Z1) / 2, lenS = (0.45 - ST3_Z1) / Math.cos(slopeA) + 0.1; b.box('trim', x, FU + (ST3_Z0 - zm) * ST3_R / ST3_T - 0.2, zm, 0.05, 0.3, lenS, { rx: slopeA }); }
    b.colliders.push(S.phys.addRamp([4.05, FU - ST3_BIAS, ST3_Z0], [4.05, F3 - ST3_BIAS, ST3_Z1], 1.0, 'stairs-c'));
    const Ly = (z) => FU + (ST3_Z0 - z) * ST3_R / ST3_T;
    stairGlass(b, 4.6, Ly(3.7), 3.7, 4.6, Ly(ST3_Z1), ST3_Z1, 0.92); rod(b, 'alu', 3.5, Ly(3.7) + 0.9, 3.7, 3.5, Ly(ST3_Z1) + 0.9, ST3_Z1, 0.02);
  }
  b.finish(); r.finish(); r.group.name = 'roof'; b.group.add(r.group);

  let nav = [
    order(22.01, 6.72, FL, 2.6), order(22.02, 6.72, FL, 1.7), order(22.03, 6.72, yL, -1.4), order(22.04, 6.0, yL, -1.5), order(22.05, 3.95, FU, -1.5), order(22.06, 2.8, FU, -1.5), order(22.07, 1.9, FU, -1.1), order(22.08, 1.9, FU, 2.0),
    order(22.09, 2.8, FU, -1.5), order(22.1, 3.95, FU, -1.5), order(22.11, 4.0, FU, -0.4), order(22.12, 5.0, FU, 2.4), order(22.13, 5.4, FU, 3.8), order(22.14, 5.4, FU, 4.9), order(22.15, 5.4, FU, 3.5), order(22.16, 4.0, FU, -0.4),
    order(22.17, 3.95, FU, -1.5), order(22.18, 6.0, yL, -1.5), order(22.19, 6.72, yL, -1.4), order(22.2, 6.72, FL, 1.7), order(22.21, 6.72, FL, 2.6)];
  if (T3) {
    const yS = (z) => FU + Math.min(F3 - FU, Math.max(0, (ST3_Z0 - z) / (16 * ST3_T) * (F3 - FU)));
    let q = 22.1; const P = (x, y, z) => nav.push(order(q += 0.0004, x, y, z));
    nav = nav.filter((n) => n.order < 22.105 || n.order > 22.165);
    P(4.1, FU, -0.75); P(5.2, FU, -0.75); P(5.2, FU, 1.0); P(5.3, FU, 3.0); P(5.4, FU, 3.8); P(5.4, FU, 4.9); P(5.4, FU, 3.75); P(4.9, FU, 3.75); P(4.05, FU, 3.7);
    P(4.05, yS(1.5), 1.5); P(4.05, yS(0.0), 0.0); P(4.05, F3, -1.2); P(5.0, F3, -1.4); P(6.1, F3, -1.4); P(6.1, F3, -0.7); P(6.1, F3, 0.8); P(6.1, F3, 2.8); P(5.2, F3, 2.8); P(5.2, F3, 1.0); P(6.1, F3, 0.5); P(6.1, F3, -0.7); P(5.0, F3, -1.4);
    P(4.1, F3, -2.1); P(3.0, F3, -2.1); P(2.8, F3, -1.2); P(2.7, F3, -0.7); P(2.7, F3, 0.2); P(1.5, F3, 0.4); P(1.5, F3, 0.9); P(0.4, F3, 1.0); P(0.4, F3, 3.3); P(2.9, F3, 3.3); P(2.9, F3, 1.0); P(2.7, F3, 0.2); P(2.7, F3, -0.7); P(2.8, F3, -1.2); P(3.0, F3, -2.1); P(4.1, F3, -1.8); P(4.05, F3, -1.2);
    P(4.05, yS(0.0), 0.0); P(4.05, yS(1.5), 1.5); P(4.05, FU, 3.7); P(4.9, FU, 3.75); P(5.2, FU, 1.0); P(5.0, FU, -0.75); P(4.1, FU, -0.75);
  }
  return {
    group: b.group, colliders: b.colliders, obstacles: b.obstacles, walls: b.walls, steps: b.steps, navPoints: nav, setNight: villaNight(b),
    slots: T3 ? { pullup: { pos: V3(1.5, F3, 2.1), rotY: Math.PI, size: [2.0, 2.0] } } : {},
    rooms: [{ id: 'bedroom3', name: 'החדר של עידו', box: new THREE.Box3(V3(-0.4, FU - 0.1, -3.8), V3(W1X - 0.06, CU, 4.0)) }, { id: 'hall3', name: 'מסדרון', box: new THREE.Box3(V3(W1X + 0.06, FU - 0.4, -3.8), V3(7.2, CU, 4.0)) },
      { id: 'balcony3', name: 'מרפסת', box: new THREE.Box3(V3(FX0 + 0.26, FU - 0.1, 4.2), V3(FX1 - 0.26, CU, 5.9)) },
      ...(T3 ? [{ id: 'lounge5', name: 'חדר משחקים', box: new THREE.Box3(V3(-0.4, F3 - 0.1, -3.8), V3(W1X - 0.06, C3, ZS3 - 0.06)) }, { id: 'trophy5', name: 'חדר גביעים', box: new THREE.Box3(V3(W1X + 0.06, F3 - 0.1, -3.8), V3(7.2, C3, ZS3 - 0.06)) },
        { id: 'terrace5', name: 'מרפסת הגג', floorY: F3, box: new THREE.Box3(V3(-0.4, F3 - 0.1, ZS3 + 0.06), V3(7.2, F3 + 4, 4.0)) }] : [])],
    dispose() { b.dispose(); r.dispose(); },
  };
}

// ================================================================== garden terrace in front of the living room
export const PATIO = { x0: -7.3, x1: 3.75, z0: 4.2, z1: 8.7 };
function cushionSofa(b, x, y, z, ry, len, d = 0.9) {        // low outdoor sofa: cedar base, thick cushions
  b.push(x, y, z, ry);
  b.box('cedar', 0, 0.06, 0, len, 0.2, d, { rot: true }); b.box('alu', 0, 0, 0, len - 0.2, 0.06, d - 0.2);
  const n = Math.max(1, Math.round(len / 0.8));
  for (let i = 0; i < n; i++) { const w = len / n, cx = -len / 2 + w * (i + 0.5); b.box('cushion', cx, 0.26, 0.06, w - 0.02, 0.17, d - 0.14, { r: 0.05 }); b.box('cushion', cx, 0.4, -d / 2 + 0.16, w - 0.03, 0.4, 0.18, { r: 0.07, rx: -0.16 }); }
  b.col(0, 0, 0, len, 0.75, d, 'sofa'); b.pop();
}
export function villaPatio(S, lvl) {
  const E = lvl >= 6, b = new Builder(S, 'patio' + lvl), T = PATIO, w = T.x1 - T.x0, d = T.z1 - T.z0, xc = (T.x0 + T.x1) / 2, zc = (T.z0 + T.z1) / 2;
  villaMats(b);
  b.mat('cushion', { tex: 'fabric_pattern_07', noMap: true, tile: [0.6, 0.6], color: 0xe9e4d9, rough: 1, normal: 1.2 });
  b.mat('accent', { tex: 'fabric_pattern_07', noMap: true, tile: [0.4, 0.4], color: 0x4f6b78, rough: 1, normal: 1.2, cast: false });
  b.mat('planter', { tex: 'brushed_concrete_03', tile: 1.4, color: 0x5a5c5f });
  b.mat('soil', { color: 0x3a2a1f, rough: 1, cast: false });
  b.box('pave', xc, 0, zc, w, 0.035, d); b.box('alu', xc, 0, T.z1 + 0.015, w, 0.045, 0.03);
  const Y = 0.035;
  // long planters: along the west wall of the terrace and in front of the pier between the two glass fronts
  const plants = { shrub_03: [], fern_02: [], shrub_02: [] };
  const planter = (x, z, pw, pd, h = 0.45) => { b.box('planter', x, 0, z, pw, h, pd, { r: 0.012 }); b.box('soil', x, h - 0.02, z, pw - 0.08, 0.03, pd - 0.08); b.box('led', x, 0.02, z + pd / 2 + 0.004, pw - 0.1, 0.012, 0.008); b.col(x, 0, z, pw, h + 0.4, pd, 'planter');
    const n = Math.max(1, Math.round(Math.max(pw, pd) / 0.42)), ax = pw > pd; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n - 0.5; const id = i % 2 ? 'fern_02' : 'shrub_03'; plants[id].push({ x: x + (ax ? t * pw : 0), y: h - 0.02, z: z + (ax ? 0 : t * pd), ry: hash3(x + i, z, 3) * 6.28, s: 0.5 + hash3(i, x, z) * 0.18 }); } };
  planter(-0.6, 4.55, 0.75, 0.6); planter(T.x0 + 0.3, 7.4, 0.5, 2.4); planter(3.35, 6.9, 0.6, 3.2);
  for (const [id, list] of Object.entries(plants)) b.instances(id, 0, list, { cast: true });
  // lounge
  const LX = -4.0, LZ = 6.9;
  cushionSofa(b, LX, Y, LZ + 1.2, Math.PI, 2.6); cushionSofa(b, LX - 1.95, Y, LZ, Math.PI / 2, 1.7); if (lvl >= 5) cushionSofa(b, LX + 1.95, Y, LZ, -Math.PI / 2, 1.7);
  for (const [x, z, ry] of [[LX - 0.9, LZ + 1.12, 0.3], [LX + 1.0, LZ + 1.12, -0.25], [LX - 1.88, LZ - 0.5, 1.4]]) b.box('accent', x, Y + 0.44, z, 0.42, 0.36, 0.13, { r: 0.06, ry, rx: 0.2 });
  if (lvl >= 5 && S.models.has('stone_fire_pit')) {
    b.model('stone_fire_pit', LX, Y, LZ - 0.1, 0.4, { fit: [1.05, 1.05] }); b.colCyl(LX, Y, LZ - 0.1, 0.5, 0.4, 'table');
    for (let i = 0; i < 9; i++) { const a = i * 0.7, rr = 0.05 + (i % 3) * 0.07; b.box('led', LX + Math.cos(a) * rr, Y + 0.12, LZ - 0.1 + Math.sin(a) * rr, 0.05, 0.05, 0.05, { ry: a }); }
  } else { b.box('cedar', LX, Y + 0.24, LZ - 0.1, 1.0, 0.05, 0.6, { r: 0.01, rot: true }); b.box('alu', LX, Y, LZ - 0.1, 0.8, 0.24, 0.42); b.col(LX, Y, LZ - 0.1, 1.0, 0.3, 0.6, 'table'); }
  // dining set by the second glass front
  if (S.models.has('outdoor_table_chair_set_01')) { b.model('outdoor_table_chair_set_01', 1.3, Y, 6.7, 0.5, { scale: 1.0 }); b.col(1.3, Y, 6.7, 0.9, 0.75, 0.9, 'table'); }
  if (lvl >= 5) {          // cedar + dark steel pergola over the lounge
    const px0 = -6.6, px1 = -1.4, pz0 = 6.0, pz1 = 8.5, ph = 2.75;
    for (const x of [px0, px1]) for (const z of [pz1]) { b.box('alu', x, 0, z, 0.12, ph, 0.12); b.col(x, 0, z, 0.14, ph, 0.14, 'post'); }
    for (const x of [px0, px1]) { b.box('alu', x, ph, (4.2 + pz1) / 2, 0.12, 0.18, pz1 - 4.2 + 0.12); } b.box('alu', (px0 + px1) / 2, ph, pz1, px1 - px0 + 0.12, 0.18, 0.12);
    for (let z = E ? 6.1 : pz0 - 0.2; z < pz1 - 0.1; z += 0.24) b.box('cedar', (px0 + px1) / 2, ph + 0.03, z, px1 - px0 - 0.1, 0.12, 0.05, { rot: true });
    b.box('led', (px0 + px1) / 2, ph - 0.012, pz1, px1 - px0 - 0.2, 0.012, 0.03);
  }
  b.finish();
  return { group: b.group, colliders: b.colliders, obstacles: b.obstacles, walls: b.walls, slots: {}, rooms: [], navPoints: [], setNight: villaNight(b), dispose() { b.dispose(); } };
}
