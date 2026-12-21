// Muscle growth for Ido: six morph targets (one per machine region) built at load time from the bind-pose mesh.
//
// 21 Dec 2026 rebuild ("make the muscles look as real as possible"). What was wrong before (src/muscles-old.js):
//  - the joints came from the skeleton's inverse bind matrices, which sit ~1.4x off this mesh (the elbow "was" 38 cm
//    above the real elbow), so every bulge landed on the tail of its curve: lumps in odd places, Popeye forearms;
//  - bulges were added up, so two neighbours made a hollow between them (biceps / triceps) or a pile where they met;
//  - they pushed along the surface normals, which follow every shirt wrinkle;
//  - the thighs pushed the loose shorts out like a balloon.
// Now: the joints are where the mesh really bends (the centre of the vertices shared by two bones); every muscle is a
// spindle (thin at the tendons, full in the belly) placed on a limb by angle round the bone, or on the torso by
// region; muscles of a group join smoothly (a soft maximum, no hollows, no piles) on top of a little overall
// thickening of the limb; they push straight out from the bone (limbs) or along the torso's own direction;
// cloth is smoother than skin and loose shorts only fill out a little.
//
// Usage:
//   const muscles = buildMuscles(model);              // once, after the GLB loads
//   muscles.set({ chest: 0.5, arms: 1, ... });        // 0 = the kid as he is, 1 = full size
//   muscles.spreadArms(isExercise ? 0.3 : 1);         // every frame after the animation: bigger arms clear the torso
import * as THREE from 'three';
import { buildMuscles as buildOldMuscles } from './muscles-old.js';

export const MUSCLE_GROUPS = ['chest', 'back', 'shoulders', 'arms', 'legs', 'abs'];

// Bones whose vertices never move (face, hands, shoes).
const KEEP = ['Head', 'HeadTop_End', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot',
  'LeftToeBase', 'RightToeBase', 'LeftToe_End', 'RightToe_End',
  'LeftHandMiddle1', 'LeftHandMiddle2', 'LeftHandMiddle3', 'LeftHandThumb1', 'LeftHandThumb2', 'LeftHandThumb3',
  'RightHandMiddle1', 'RightHandMiddle2', 'RightHandMiddle3', 'RightHandThumb1', 'RightHandThumb2', 'RightHandThumb3'];

// ---- the muscles (left side; the right side is mirrored). Model units: Ido is 1.9 tall here (x0.71 in the game).
// Limb muscle: on the segment a->b between two joints. s0..s1 = where along it the belly lies (0 = a, 1 = b),
//   peak = where in that span it is fullest, k = how pointed the spindle is, face = which side of the limb it sits on
//   (model space; omitted = all the way round), p = how narrow round the limb, amp = growth at full size.
// Torso muscle: y0 / y1 its height span (yp = fullest, edge = a sharp lower edge), xc / sx across (per side),
//   face = which way that part of the torso faces, dir = which way it grows.
// neg: true = a taper (subtracted after the muscles join).
const MUSCLES = [
  // ---------------- arms: one continuous spindle; the biceps rides high in front, the triceps fills the back,
  // the forearm is thick just below the elbow and thin at the wrist
  { g: 'arms', limb: ['shoulder', 'elbow'], s0: 0.05, s1: 1.0, peak: 0.5, k: 0.8, amp: 0.022, bones: ['LArm'] },
  { g: 'arms', limb: ['shoulder', 'elbow'], s0: 0.22, s1: 0.96, peak: 0.6, k: 1.2, face: [0, 0, 1], p: 1.6, amp: 0.03, bones: ['LArm'] },
  { g: 'arms', limb: ['shoulder', 'elbow'], s0: 0.1, s1: 0.86, peak: 0.42, k: 1.1, face: [0.25, 0, -1], p: 1.4, amp: 0.026, bones: ['LArm'] },
  { g: 'arms', limb: ['elbow', 'wrist'], s0: -0.08, s1: 0.95, peak: 0.25, k: 1, amp: 0.014, bones: ['LForeArm', 'LArm'] },
  { g: 'arms', limb: ['elbow', 'wrist'], s0: -0.05, s1: 0.75, peak: 0.25, k: 1.2, face: [0.7, 0, 0.7], p: 1.5, amp: 0.01, bones: ['LForeArm', 'LArm'] },
  // ---------------- shoulders: a round cap over the joint that widens the frame (front, side and rear heads in one)
  // the deltoid is a cap: it grows out from a point just below the joint (up over the top, out at the side), not sideways only
  // (it ends at the sleeve's hem: past it the shirt stood off the arm like a shoulder pad)
  { g: 'shoulders', limb: ['shoulder', 'elbow'], s0: -0.25, s1: 0.32, peak: 0.5, k: 1, face: [1, 0.35, 0], p: 1, sphere: 0.06, amp: 0.03, bones: ['LArm', 'LShoulder'] },
  { g: 'shoulders', limb: ['shoulder', 'elbow'], s0: -0.15, s1: 0.32, peak: 0.5, k: 1.2, face: [0.35, 0, 1], p: 1.8, sphere: 0.06, amp: 0.012, bones: ['LArm', 'LShoulder'] },
  { g: 'shoulders', limb: ['shoulder', 'elbow'], s0: -0.15, s1: 0.32, peak: 0.5, k: 1.2, face: [0.35, 0, -1], p: 1.8, sphere: 0.06, amp: 0.012, bones: ['LArm', 'LShoulder'] },
  // ---------------- chest: NOT USED by default. He chose the new muscles with the OLD chest (21 Dec: "the new one, only the
// chest like the old"), so the chest morph is taken as is from muscles-old.js (?chest=new = this plate, for comparisons).
// One plate per side with a firm lower edge, meeting in a shallow line at the breastbone.
  { g: 'chest', torso: true, y0: 1.18, yp: 1.235, y1: 1.44, edge: 0.025, xc: 0.08, sx: 0.075, flat: 4, face: [0, 0, 1], p: 0.8, dir: [0.1, -0.05, 1], amp: 0.026, bones: ['Spine1', 'Spine2', 'LShoulder', 'Spine'] },
  // ---------------- back: lats flare under the armpit (the V), traps slope from the neck to the shoulder, thickness along the spine
  { g: 'back', torso: true, y0: 1.02, yp: 1.27, y1: 1.37, xc: 0.165, sx: 0.05, face: [1, 0, -0.35], p: 1.2, dir: [1, 0, -0.12], amp: 0.034, bones: ['Spine', 'Spine1', 'Spine2', 'LShoulder'] },
  { g: 'back', torso: true, y0: 1.32, yp: 1.44, y1: 1.53, xc: 0.075, sx: 0.06, face: [0.1, 1, -0.4], p: 0.7, dir: [0.2, 1, -0.3], amp: 0.03, bones: ['Spine2', 'LShoulder', 'Neck'] },
  { g: 'back', torso: true, y0: 1.15, yp: 1.32, y1: 1.42, xc: 0.075, sx: 0.04, face: [0, 0, -1], p: 1.5, dir: [0, 0, -1], amp: 0.007, bones: ['Spine1', 'Spine2'] },
  // ---------------- abs: under a T-shirt they show as a flatter belly and a narrower waist (no blocks through the cloth)
  { g: 'abs', torso: true, y0: 0.95, yp: 1.06, y1: 1.18, xc: 0.15, sx: 0.05, face: [1, 0, 0], p: 1, dir: [1, 0, 0], amp: 0.012, neg: true, bones: ['Hips', 'Spine', 'Spine1'] },
  { g: 'abs', torso: true, y0: 0.95, yp: 1.08, y1: 1.2, xc: 0.0, sx: 0.09, mid: true, face: [0, 0, 1], p: 1.5, dir: [0, 0, 1], amp: 0.008, neg: true, bones: ['Hips', 'Spine', 'Spine1'] },
  { g: 'abs', torso: true, y0: 1.0, yp: 1.12, y1: 1.2, xc: 0.11, sx: 0.035, face: [0.5, 0, 1], p: 1.5, dir: [0.4, 0, 1], amp: 0.008, bones: ['Spine', 'Spine1'] },
  // ---------------- legs: the quads fill the thigh and show as the teardrop above the knee (below the shorts),
  // hamstrings behind; the calf is high, two heads (the inner one lower), tapering to a thin ankle
  { g: 'legs', limb: ['hip', 'knee'], s0: 0.12, s1: 1.04, peak: 0.6, k: 0.9, face: [0.3, 0, 1], p: 0.8, amp: 0.026, bones: ['LUpLeg'] },
  { g: 'legs', limb: ['hip', 'knee'], s0: 0.55, s1: 1.04, peak: 0.78, k: 1.3, face: [-0.6, 0, 0.8], p: 1.6, amp: 0.018, bones: ['LUpLeg', 'LLeg'] },
  { g: 'legs', limb: ['hip', 'knee'], s0: 0.15, s1: 0.95, peak: 0.5, k: 1, face: [0.2, 0, -1], p: 1.4, amp: 0.016, bones: ['LUpLeg'] },
  { g: 'legs', limb: ['knee', 'ankle'], s0: 0.05, s1: 0.68, peak: 0.36, k: 1.2, face: [-0.55, 0, -0.85], p: 1.5, amp: 0.03, bones: ['LLeg', 'LUpLeg'] },
  { g: 'legs', limb: ['knee', 'ankle'], s0: 0.04, s1: 0.6, peak: 0.3, k: 1.2, face: [0.55, 0, -0.85], p: 1.6, amp: 0.022, bones: ['LLeg', 'LUpLeg'] },
  { g: 'legs', limb: ['knee', 'ankle'], s0: 0.08, s1: 0.75, peak: 0.3, k: 1, face: [0.5, 0, 0.85], p: 2.2, amp: 0.006, bones: ['LLeg'] },
];

const SIDES = [['Left', 1], ['Right', -1]];
const sideName = (n, side) => n.replace(/^L(?=[A-Z])/, side);
const UNION_P = 3;                     // the soft maximum that joins the muscles of a group

function expandMuscles() {
  const out = [];
  for (const m of MUSCLES) for (const [side, sx] of (m.mid ? [['Left', 1]] : SIDES)) {
    const v = a => a && new THREE.Vector3(a[0] * sx, a[1], a[2]);
    out.push({ ...m, side, sx, bones: m.bones.map(n => sideName(n, side)),
      face: m.face && v(m.face).normalize(), push: v(m.push), dir: m.dir && v(m.dir).normalize() });
  }
  return out;
}

// Ido's mesh and skin weights are not perfectly mirrored, so the same bulge grows a little differently on each side.
// Average every vertex with its mirror twin (x flipped).
function mirrorMap(base, U, r = 0.01, maxD = 0.015) {
  const cell = new Map(), k = (x, y, z) => `${x},${y},${z}`;
  for (let u = 0; u < U; u++) {
    const key = k(Math.floor(base[u * 3] / r), Math.floor(base[u * 3 + 1] / r), Math.floor(base[u * 3 + 2] / r));
    (cell.get(key) || cell.set(key, []).get(key)).push(u);
  }
  const twin = new Int32Array(U).fill(-1);
  for (let u = 0; u < U; u++) {
    const x = -base[u * 3], y = base[u * 3 + 1], z = base[u * 3 + 2];
    const cx = Math.floor(x / r), cy = Math.floor(y / r), cz = Math.floor(z / r);
    let best = -1, bd = maxD;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let l = -1; l <= 1; l++) {
      for (const v of cell.get(k(cx + i, cy + j, cz + l)) || []) {
        const d = Math.hypot(base[v * 3] - x, base[v * 3 + 1] - y, base[v * 3 + 2] - z);
        if (d < bd) { bd = d; best = v; }
      }
    }
    twin[u] = best;
  }
  return twin;
}

function symmetrize(disp, twin, U) {
  const out = new Float32Array(disp);
  for (let u = 0; u < U; u++) {
    const t = twin[u];
    if (t < 0) continue;
    out[u * 3] = 0.5 * (disp[u * 3] - disp[t * 3]);
    out[u * 3 + 1] = 0.5 * (disp[u * 3 + 1] + disp[t * 3 + 1]);
    out[u * 3 + 2] = 0.5 * (disp[u * 3 + 2] + disp[t * 3 + 2]);
  }
  disp.set(out);
}

// average a per-vertex field (stride 1 or 3) over everything within r (surfaces that touch without sharing vertices)
function spatialBlend(disp, base, keep, U, r, stride = 3) {
  const cell = new Map();
  const k = (x, y, z) => `${x},${y},${z}`;
  for (let u = 0; u < U; u++) {
    const key = k(Math.floor(base[u * 3] / r), Math.floor(base[u * 3 + 1] / r), Math.floor(base[u * 3 + 2] / r));
    (cell.get(key) || cell.set(key, []).get(key)).push(u);
  }
  const out = new Float32Array(disp);
  const acc = new Float64Array(stride);
  for (let u = 0; u < U; u++) {
    if (keep[u] <= 0) continue;
    const bx = base[u * 3], by = base[u * 3 + 1], bz = base[u * 3 + 2];
    const cx = Math.floor(bx / r), cy = Math.floor(by / r), cz = Math.floor(bz / r);
    acc.fill(0); let wsum = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let l = -1; l <= 1; l++) {
      const list = cell.get(k(cx + i, cy + j, cz + l));
      if (!list) continue;
      for (const v of list) {
        const d = Math.hypot(base[v * 3] - bx, base[v * 3 + 1] - by, base[v * 3 + 2] - bz);
        if (d >= r) continue;
        const w = (1 - d / r) ** 2;
        for (let c = 0; c < stride; c++) acc[c] += disp[v * stride + c] * w;
        wsum += w;
      }
    }
    for (let c = 0; c < stride; c++) out[u * stride + c] = acc[c] / wsum;
  }
  disp.set(out);
}

const smooth01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function buildMuscles(model, opts = {}) {
  const smoothPasses = opts.smooth ?? 4;
  const spreadDeg = opts.spreadDeg ?? 16;   // muscular people hang their arms ~10-15 deg out; 24 read as a mannequin
  const scale = opts.scale ?? 2.7;          // full size: as big as before the rebuild (he asked twice for a bigger change at every stage)
  const groupScale = { chest: 1, back: 1, shoulders: 1, arms: 1, legs: 1, abs: 1, ...(opts.groupScale || {}) };
  const meshes = [];
  let armBones = null;
  const info = {};
  // the old chest: built by the old code on the same geometry (same vertices, same group order), kept per mesh
  const oldChest = new Map();
  if (opts.chest !== 'new') {
    buildOldMuscles(model, { only: ['chest'], scale: 4 * scale / 2.7 });
    model.traverse(m => { if (m.isSkinnedMesh) oldChest.set(m, { p: m.geometry.morphAttributes.position[0], n: m.geometry.morphAttributes.normal[0] }); });
  }

  model.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const geo = mesh.geometry;
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
    const n = pos.count;
    const bones = mesh.skeleton.bones;
    const idx = new Map(bones.map((b, i) => [b.name.replace('mixamorig', ''), i]));
    if (!armBones) armBones = { L: bones[idx.get('LeftArm')], R: bones[idx.get('RightArm')] };
    const wTo = (v, b) => { let w = 0; for (let k = 0; k < 4; k++) if (si.getComponent(v, k) === b) w += sw.getComponent(v, k); return w; };
    const weightTo = (v, set) => {
      let w = 0;
      for (let k = 0; k < 4; k++) if (set.has(si.getComponent(v, k))) w += sw.getComponent(v, k);
      return w;
    };

    // ---- joints where the mesh really bends: the centre of the vertices shared by the two bones
    const blend = (a, b) => {
      const A = idx.get(a), B = idx.get(b); if (A === undefined || B === undefined) return null;
      const c = new THREE.Vector3(); let s = 0;
      for (let v = 0; v < n; v++) { const wa = wTo(v, A), wb = wTo(v, B); if (wa > 0.2 && wb > 0.2) { const k = Math.min(wa, wb); c.x += pos.getX(v) * k; c.y += pos.getY(v) * k; c.z += pos.getZ(v) * k; s += k; } }
      return s ? c.divideScalar(s) : null;
    };
    const J = {};
    for (const [side] of SIDES) {
      J[side] = {
        shoulder: blend(side + 'Shoulder', side + 'Arm'), elbow: blend(side + 'Arm', side + 'ForeArm'), wrist: blend(side + 'ForeArm', side + 'Hand'),
        hip: blend('Hips', side + 'UpLeg'), knee: blend(side + 'UpLeg', side + 'Leg'), ankle: blend(side + 'Leg', side + 'Foot'),
      };
      // the hip blend sits on the inner thigh; the joint is further out (the ball of the femur under the thigh's top centre)
      if (J[side].hip && J[side].knee) J[side].hip.x = J[side].knee.x * 0.9 + J[side].hip.x * 0.1;
    }
    info.joints = J;

    // Weld seam duplicates so every copy of a position moves the same way (no tears).
    const key = v => `${Math.round(pos.getX(v) * 1e5)},${Math.round(pos.getY(v) * 1e5)},${Math.round(pos.getZ(v) * 1e5)}`;
    const ids = new Int32Array(n), first = [], seen = new Map();
    for (let v = 0; v < n; v++) {
      const k = key(v);
      let id = seen.get(k);
      if (id === undefined) { id = first.length; seen.set(k, id); first.push(v); }
      ids[v] = id;
    }
    const U = first.length;
    const index = geo.index.array;

    const base = new Float32Array(U * 3);
    first.forEach((v, u) => { base[u * 3] = pos.getX(v); base[u * 3 + 1] = pos.getY(v); base[u * 3 + 2] = pos.getZ(v); });
    const weldedNormals = P => {
      const out = new Float32Array(U * 3);
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), f = new THREE.Vector3();
      for (let i = 0; i < index.length; i += 3) {
        const A = ids[index[i]], B = ids[index[i + 1]], C = ids[index[i + 2]];
        a.fromArray(P, A * 3); b.fromArray(P, B * 3); c.fromArray(P, C * 3);
        f.subVectors(c, b).cross(a.clone().sub(b)); // area-weighted face normal
        for (const u of [A, B, C]) { out[u * 3] += f.x; out[u * 3 + 1] += f.y; out[u * 3 + 2] += f.z; }
      }
      for (let u = 0; u < U; u++) {
        const l = Math.hypot(out[u * 3], out[u * 3 + 1], out[u * 3 + 2]) || 1;
        out[u * 3] /= l; out[u * 3 + 1] /= l; out[u * 3 + 2] /= l;
      }
      return out;
    };
    const baseN = weldedNormals(base);
    let agree = 0;
    first.forEach((v, u) => { agree += nor.getX(v) * baseN[u * 3] + nor.getY(v) * baseN[u * 3 + 1] + nor.getZ(v) * baseN[u * 3 + 2]; });
    const flip = agree < 0 ? -1 : 1;
    for (let i = 0; i < baseN.length; i++) baseN[i] *= flip;
    // the torso's own facing: normals blurred over 6 cm (the shirt's wrinkles do not decide where a muscle faces)
    const faceN = new Float32Array(baseN);
    spatialBlend(faceN, base, new Float32Array(U).fill(1), U, opts.normalBlur ?? 0.06);
    for (let u = 0; u < U; u++) {
      const l = Math.hypot(faceN[u * 3], faceN[u * 3 + 1], faceN[u * 3 + 2]) || 1;
      faceN[u * 3] /= l; faceN[u * 3 + 1] /= l; faceN[u * 3 + 2] /= l;
    }

    const neighbours = Array.from({ length: U }, () => new Set());
    for (let i = 0; i < index.length; i += 3) {
      const t = [ids[index[i]], ids[index[i + 1]], ids[index[i + 2]]];
      for (const x of t) for (const y of t) if (x !== y) neighbours[x].add(y);
    }

    const keepSet = new Set(KEEP.map(k => idx.get(k)).filter(i => i !== undefined));
    const keep = new Float32Array(U);
    first.forEach((v, u) => { keep[u] = 1 - Math.min(1, weightTo(v, keepSet)); });

    // ---- cloth from the texture: the shirt (white) and the shorts (dark, on the hips and thighs)
    const cloth = new Float32Array(U), shorts = new Float32Array(U);
    try {
      const img = mesh.material?.map?.image, uv = geo.attributes.uv;
      if (img && uv) {
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
        const cx = c.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
        const D = cx.getImageData(0, 0, c.width, c.height).data, fy = mesh.material.map.flipY;
        first.forEach((v, u) => {
          const px = Math.min(c.width - 1, Math.max(0, Math.floor(uv.getX(v) * c.width)));
          const py = Math.min(c.height - 1, Math.max(0, Math.floor((fy ? 1 - uv.getY(v) : uv.getY(v)) * c.height)));
          const i = (py * c.width + px) * 4, r = D[i] / 255, gg = D[i + 1] / 255, b = D[i + 2] / 255, L = (r + gg + b) / 3;
          const y = base[u * 3 + 1];
          const isShirt = L > 0.62 && Math.max(r, gg, b) - Math.min(r, gg, b) < 0.14 && y > 0.95 && y < 1.5;
          const isShorts = L < 0.25 && b >= r && y > 0.5 && y < 1.08;
          cloth[u] = isShirt || isShorts ? 1 : 0; shorts[u] = isShorts ? 1 : 0;
        });
        spatialBlend(shorts, base, new Float32Array(U).fill(1), U, 0.035, 1);   // a soft hem, not a step
        spatialBlend(cloth, base, new Float32Array(U).fill(1), U, 0.03, 1);
      }
    } catch (e) { console.warn('muscles: no cloth map', e.message); }

    const twin = mirrorMap(base, U);
    const muscles = expandMuscles();
    const P = new THREE.Vector3(), N = new THREE.Vector3(), R = new THREE.Vector3(), F = new THREE.Vector3(), Dv = new THREE.Vector3();

    delete geo.morphAttributes.position;
    delete geo.morphAttributes.normal;
    delete geo.morphAttributes.color;
    geo.morphAttributes.position = [];
    geo.morphAttributes.normal = [];
    geo.morphTargetsRelative = true;

    for (const group of MUSCLE_GROUPS) {
      if (group === 'chest' && oldChest.has(mesh)) {
        geo.morphAttributes.position.push(oldChest.get(mesh).p);
        geo.morphAttributes.normal.push(oldChest.get(mesh).n);
        continue;
      }
      const sumP = new Float32Array(U), dir = new Float32Array(U * 3), neg = new Float32Array(U * 3);
      for (const m of muscles.filter(x => x.g === group)) {
        const gate = new Set(m.bones.map(b => idx.get(b)).filter(i => i !== undefined));
        const amp = m.amp * scale * groupScale[group];
        let A, B, axis, len, fPerp;
        if (m.limb) {
          A = J[m.side][m.limb[0]]; B = J[m.side][m.limb[1]];
          if (!A || !B) continue;
          axis = B.clone().sub(A); len = axis.length(); axis.divideScalar(len);
          if (m.face) { fPerp = m.face.clone().addScaledVector(axis, -m.face.dot(axis)).normalize(); }
        }
        const gamma = m.peak ? Math.log(0.5) / Math.log(m.peak) : 1;
        for (let u = 0; u < U; u++) {
          if (keep[u] <= 0) continue;
          const g = weightTo(first[u], gate); if (g <= 0) continue;
          P.fromArray(base, u * 3);
          let w = g * keep[u], dx, dy, dz;
          if (m.limb) {
            const s = P.clone().sub(A).dot(axis) / len;
            const t = (s - m.s0) / (m.s1 - m.s0); if (t <= 0 || t >= 1) continue;
            w *= Math.sin(Math.PI * t ** gamma) ** (m.k ?? 1);              // the spindle: thin at the tendons, full in the belly
            R.copy(P).sub(A).addScaledVector(axis, -s * len); const rl = R.length(); if (rl < 1e-5) continue; R.divideScalar(rl);
            if (fPerp) w *= ((R.dot(fPerp) + 1) / 2) ** (2 * (m.p ?? 1));   // which side of the limb
            if (m.sphere !== undefined) { Dv.copy(P).sub(A).addScaledVector(axis, -m.sphere * len).normalize(); w *= Math.max(0, Dv.dot(m.face)) ** 0.5; }   // a cap round a point
            else Dv.copy(R);
            if (m.push) Dv.add(m.push).normalize();
          } else {
            const x = P.x * m.sx, y = P.y;                                    // x measured on this side
            if (y <= m.y0 || y >= m.y1) continue;
            // below the fullest line: a soft rise, or with edge a firm lower edge (the pec's line) then nearly full
            let wy = y >= m.yp ? 1 - smooth01(m.yp, m.y1, y)
              : m.edge ? smooth01(m.y0, m.y0 + m.edge, y) * (0.8 + 0.2 * smooth01(m.y0 + m.edge, m.yp, y)) : smooth01(m.y0, m.yp, y);
            w *= wy * Math.exp(-0.5 * Math.abs((x - m.xc) / m.sx) ** (m.flat || 2));   // flat: a flat-topped plate
            if (m.mid) w = g * keep[u] * wy * Math.exp(-0.5 * (P.x / m.sx) ** 2);
            N.fromArray(faceN, u * 3);
            if (m.face) w *= Math.max(0, N.dot(m.face)) ** (m.p ?? 1);
            Dv.copy(m.dir || N);
          }
          if (w < 1e-4) continue;
          if (group === 'legs') w *= 1 - 0.6 * shorts[u];                     // loose shorts only fill out a little
          const a = amp * w;
          if (m.neg) { neg[u * 3] -= Dv.x * a; neg[u * 3 + 1] -= Dv.y * a; neg[u * 3 + 2] -= Dv.z * a; continue; }
          sumP[u] += a ** UNION_P;
          dir[u * 3] += Dv.x * a; dir[u * 3 + 1] += Dv.y * a; dir[u * 3 + 2] += Dv.z * a;
        }
      }
      // join: a soft maximum of the muscles' heights, along their averaged direction, then the tapers
      const disp = new Float32Array(U * 3);
      for (let u = 0; u < U; u++) {
        if (sumP[u] > 0) {
          const h = sumP[u] ** (1 / UNION_P);
          const l = Math.hypot(dir[u * 3], dir[u * 3 + 1], dir[u * 3 + 2]) || 1;
          disp[u * 3] = dir[u * 3] / l * h; disp[u * 3 + 1] = dir[u * 3 + 1] / l * h; disp[u * 3 + 2] = dir[u * 3 + 2] / l * h;
        }
        disp[u * 3] += neg[u * 3]; disp[u * 3 + 1] += neg[u * 3 + 1]; disp[u * 3 + 2] += neg[u * 3 + 2];
      }
      // relax the field so no muscle has an edge; cloth gets extra passes (it drapes over the shape)
      const extra = 3;
      for (let pass = 0; pass < smoothPasses + extra; pass++) {
        const next = new Float32Array(disp);
        for (let u = 0; u < U; u++) {
          if (keep[u] <= 0) continue;
          if (pass >= smoothPasses && cloth[u] < 0.3) continue;
          let x = 0, y = 0, z = 0, c = 0;
          for (const nb of neighbours[u]) { x += disp[nb * 3]; y += disp[nb * 3 + 1]; z += disp[nb * 3 + 2]; c++; }
          if (!c) continue;
          next[u * 3] = 0.5 * disp[u * 3] + 0.5 * x / c;
          next[u * 3 + 1] = 0.5 * disp[u * 3 + 1] + 0.5 * y / c;
          next[u * 3 + 2] = 0.5 * disp[u * 3 + 2] + 0.5 * z / c;
        }
        disp.set(next);
      }
      // Surfaces that touch without sharing vertices (arm against the side of the shirt) must move together.
      spatialBlend(disp, base, keep, U, opts.touch ?? 0.03);
      symmetrize(disp, twin, U);
      // normals of the grown shape, stored as the change from the base normals
      const grown = new Float32Array(base);
      for (let i = 0; i < grown.length; i++) grown[i] += disp[i];
      const grownN = weldedNormals(grown);
      const dPos = new Float32Array(n * 3), dNor = new Float32Array(n * 3);
      for (let v = 0; v < n; v++) {
        const u = ids[v];
        for (let k = 0; k < 3; k++) {
          dPos[v * 3 + k] = disp[u * 3 + k];
          dNor[v * 3 + k] = flip * grownN[u * 3 + k] - baseN[u * 3 + k];
        }
      }
      geo.morphAttributes.position.push(new THREE.BufferAttribute(dPos, 3));
      geo.morphAttributes.normal.push(new THREE.BufferAttribute(dNor, 3));
    }
    mesh.updateMorphTargets();
    mesh.morphTargetDictionary = Object.fromEntries(MUSCLE_GROUPS.map((g, i) => [g, i]));
    mesh.morphTargetInfluences = MUSCLE_GROUPS.map(() => 0);
    meshes.push(mesh);
  });

  const level = Object.fromEntries(MUSCLE_GROUPS.map(g => [g, 0]));
  const qWorld = new THREE.Quaternion(), qParent = new THREE.Quaternion(), qModel = new THREE.Quaternion();
  const fwd = new THREE.Vector3();

  return {
    level, info,
    set(values) {
      Object.assign(level, values);
      for (const m of meshes) MUSCLE_GROUPS.forEach((g, i) => { m.morphTargetInfluences[i] = level[g]; });
    },
    // Opens the arms a few degrees as the shoulders, lats and arms grow. Call after the animation has posed the
    // skeleton for this frame. factor 1 for standing/walking/running; about 0.3 during exercises (hands on the bar).
    spreadArms(factor = 1) {
      if (!armBones?.L) return;
      const bulk = Math.max(level.shoulders, level.back, level.arms);
      if (bulk <= 0) return;
      const ang = THREE.MathUtils.degToRad(spreadDeg * bulk * factor);
      model.updateMatrixWorld(true);
      model.getWorldQuaternion(qModel);
      fwd.set(0, 0, 1).applyQuaternion(qModel);
      for (const [b, sgn] of [[armBones.L, 1], [armBones.R, -1]]) {
        qWorld.setFromAxisAngle(fwd, ang * sgn);
        b.parent.getWorldQuaternion(qParent);
        b.quaternion.premultiply(qParent.clone().invert().multiply(qWorld).multiply(qParent));
      }
      model.updateMatrixWorld(true);
    },
  };
}
