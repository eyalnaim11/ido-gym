// The muscle shapes until 21 Dec 2026 (?musc=old in tests: before/after boards). The game still takes the CHEST from
// here (he chose the new muscles with the old chest, 21 Dec): muscles.js calls buildMuscles(model, { only: ['chest'] }).
// Muscle growth for Ido: six morph targets (one per machine region) built at load time
// from the bind-pose mesh. Each muscle is a shaped bulge: strongest in the middle of the
// muscle, fading toward the joints, facing the side of the limb where that muscle sits.
// Plain inflation along the normals reads as a fat kid, so nothing here inflates uniformly.
//
// Usage:
//   const muscles = buildMuscles(model);              // once, after the GLB loads
//   muscles.set({ chest: 0.5, arms: 1, ... });        // 0 = the kid as he is, 1 = full size
//   // every frame, after mixer.update():
//   muscles.spreadArms(isExercise ? 0.3 : 1);       // keeps bigger arms out of the torso
import * as THREE from 'three';

export const MUSCLE_GROUPS = ['chest', 'back', 'shoulders', 'arms', 'legs', 'abs'];

// Bones whose vertices never move (face, hands, shoes).
const KEEP = ['Head', 'HeadTop_End', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot',
  'LeftToeBase', 'RightToeBase', 'LeftToe_End', 'RightToe_End',
  'LeftHandMiddle1', 'LeftHandMiddle2', 'LeftHandMiddle3', 'LeftHandThumb1', 'LeftHandThumb2', 'LeftHandThumb3',
  'RightHandMiddle1', 'RightHandMiddle2', 'RightHandMiddle3', 'RightHandThumb1', 'RightHandThumb2', 'RightHandThumb3'];

// One bulge per entry, written for the left side ('L' = Left/Right); mirrored automatically
// unless mid: true.
//   seg   joints the muscle runs along      t, s  centre and width along it (0..1)
//   x, sx lateral centre and width (torso)  face, p  which way the surface must face, sharpness
//   amp   metres at full size (negative = tighten)   push  sideways/upward mix into the normal
//   bones skin-weight gate (only vertices bound to these bones move)
const BUMPS = [
  // chest: one broad plate across the upper front (two round lobes read wrong on a kid)
  { g: 'chest', seg: ['Spine1', 'Neck'], t: 0.68, s: 0.2, mid: true, x: 0, sx: 0.14, face: [0, 0.2, 1], p: 1, amp: 0.022, push: [0, 0.15, 0], bones: ['Spine1', 'Spine2', 'LeftShoulder', 'RightShoulder'] },
  // back: lats flare the sides outward (V shape), small upper-back thickness, traps slope up to the neck
  { g: 'back', seg: ['Spine', 'Neck'], t: 0.55, s: 0.24, x: 0.14, sx: 0.06, face: [0.85, 0, -0.5], p: 1.5, amp: 0.03, push: [1.1, 0, 0], bones: ['Spine', 'Spine1', 'Spine2'] },
  { g: 'back', seg: ['Spine1', 'Neck'], t: 0.6, s: 0.2, x: 0.07, sx: 0.05, face: [0, 0, -1], p: 2, amp: 0.008, bones: ['Spine1', 'Spine2', 'LShoulder'] },
  { g: 'back', seg: ['Spine2', 'Head'], t: 0.5, s: 0.14, x: 0.085, sx: 0.045, face: [0.2, 1, -0.3], p: 1, amp: 0.026, push: [0.2, 0.7, 0], bones: ['Spine2', 'Neck', 'LShoulder'] },
  { g: 'back', seg: ['Neck', 'Head'], t: 0.3, s: 0.3, mid: true, amp: 0.012, bones: ['Neck'] },
  // shoulders: a round cap over the joint that also pushes a little outward (wider frame).
  // Kept to the shoulder by x: the clavicle weights reach the chest and grew two pointed bumps there.
  { g: 'shoulders', seg: ['LArm', 'LForeArm'], t: 0.1, s: 0.2, x: 0.21, sx: 0.055, face: [1, 0.2, 0], p: 1, amp: 0.026, push: [0.35, 0.05, 0], bones: ['LArm', 'LShoulder'] },
  { g: 'shoulders', seg: ['LArm', 'LForeArm'], t: 0.12, s: 0.15, x: 0.21, sx: 0.05, face: [0.3, 0, 1], p: 1.5, amp: 0.012, bones: ['LArm', 'LShoulder'] },
  // arms: biceps peak in front, triceps behind, forearm on the outer side (bare skin = shows most)
  { g: 'arms', seg: ['LArm', 'LForeArm'], t: 0.58, s: 0.19, face: [0, 0, 1], p: 1.5, amp: 0.03, bones: ['LArm'] },
  { g: 'arms', seg: ['LArm', 'LForeArm'], t: 0.42, s: 0.22, face: [0.35, 0, -1], p: 1.5, amp: 0.026, bones: ['LArm'] },
  { g: 'arms', seg: ['LForeArm', 'LHand'], t: 0.28, s: 0.22, face: [0.6, 0, 0.6], p: 0.8, amp: 0.02, bones: ['LForeArm'] },
  { g: 'arms', seg: ['LForeArm', 'LHand'], t: 0.12, s: 0.12, face: [0.5, 0, 0.85], p: 1.2, amp: 0.012, bones: ['LForeArm'] },
  // legs: the shorts hide the thighs, so they fill out only a little; calves carry the look
  { g: 'legs', seg: ['LUpLeg', 'LLeg'], t: 0.6, s: 0.22, face: [0.3, 0, 1], p: 1, amp: 0.024, bones: ['LUpLeg'] },
  { g: 'legs', seg: ['LUpLeg', 'LLeg'], t: 0.85, s: 0.08, face: [-0.6, 0, 0.8], p: 1.5, amp: 0.012, bones: ['LUpLeg', 'LLeg'] },
  { g: 'legs', seg: ['LUpLeg', 'LLeg'], t: 0.45, s: 0.22, face: [1, 0, 0.2], p: 1.2, amp: 0.01, bones: ['LUpLeg'] },
  { g: 'legs', seg: ['LUpLeg', 'LLeg'], t: 0.5, s: 0.24, face: [0, 0, -1], p: 1.5, amp: 0.014, bones: ['LUpLeg'] },
  { g: 'legs', seg: ['LUpLeg', 'LLeg'], t: 0.0, s: 0.16, x: 0.09, sx: 0.06, face: [0.2, 0, -1], p: 1.5, amp: 0.016, bones: ['Hips', 'LUpLeg'] },
  { g: 'legs', seg: ['LLeg', 'LFoot'], t: 0.32, s: 0.15, face: [-0.6, 0, -0.8], p: 1.3, amp: 0.026, bones: ['LLeg'] },
  { g: 'legs', seg: ['LLeg', 'LFoot'], t: 0.27, s: 0.14, face: [0.6, 0, -0.8], p: 1.3, amp: 0.02, bones: ['LLeg'] },
  { g: 'legs', seg: ['LLeg', 'LFoot'], t: 0.3, s: 0.2, face: [0.4, 0, 1], p: 2, amp: 0.006, bones: ['LLeg'] },
  // abs: six small blocks on the front, waist a touch tighter at the sides
  ...[0.18, 0.32, 0.46].map(t => ({ g: 'abs', seg: ['Hips', 'Spine2'], t, s: 0.05, x: 0.034, sx: 0.02, face: [0, 0, 1], p: 3, amp: 0.006, bones: ['Hips', 'Spine', 'Spine1'] })),
  { g: 'abs', seg: ['Hips', 'Spine2'], t: 0.35, s: 0.2, x: 0.13, sx: 0.04, face: [1, 0, 0], p: 1.5, amp: -0.008, bones: ['Hips', 'Spine', 'Spine1'] },
];

const SIDES = [['Left', 1], ['Right', -1]];
const sideName = (n, side) => n.replace(/^L(?=[A-Z])/, side);

function expandBumps() {
  const out = [];
  for (const b of BUMPS) {
    for (const [side, sx] of (b.mid ? [['Left', 1]] : SIDES)) {
      out.push({
        ...b,
        seg: b.seg.map(n => sideName(n, side)),
        bones: b.bones.map(n => sideName(n, side)),
        x: b.x === undefined ? undefined : b.x * sx,
        face: b.face && new THREE.Vector3(b.face[0] * sx, b.face[1], b.face[2]).normalize(),
        push: b.push && new THREE.Vector3(b.push[0] * sx, b.push[1], b.push[2]),
      });
    }
  }
  return out;
}

// Ido's mesh and skin weights are not perfectly mirrored, so the same bulge grows a little
// differently on each side. Average every vertex with its mirror twin (x flipped).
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

function spatialBlend(disp, base, keep, U, r) {
  const cell = new Map();
  const k = (x, y, z) => `${x},${y},${z}`;
  for (let u = 0; u < U; u++) {
    const key = k(Math.floor(base[u * 3] / r), Math.floor(base[u * 3 + 1] / r), Math.floor(base[u * 3 + 2] / r));
    (cell.get(key) || cell.set(key, []).get(key)).push(u);
  }
  const out = new Float32Array(disp);
  for (let u = 0; u < U; u++) {
    if (keep[u] <= 0) continue;
    const bx = base[u * 3], by = base[u * 3 + 1], bz = base[u * 3 + 2];
    const cx = Math.floor(bx / r), cy = Math.floor(by / r), cz = Math.floor(bz / r);
    let x = 0, y = 0, z = 0, wsum = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let l = -1; l <= 1; l++) {
      const list = cell.get(k(cx + i, cy + j, cz + l));
      if (!list) continue;
      for (const v of list) {
        const d = Math.hypot(base[v * 3] - bx, base[v * 3 + 1] - by, base[v * 3 + 2] - bz);
        if (d >= r) continue;
        const w = (1 - d / r) ** 2;
        x += disp[v * 3] * w; y += disp[v * 3 + 1] * w; z += disp[v * 3 + 2] * w; wsum += w;
      }
    }
    out[u * 3] = x / wsum; out[u * 3 + 1] = y / wsum; out[u * 3 + 2] = z / wsum;
  }
  disp.set(out);
}

export function buildMuscles(model, opts = {}) {
  const smoothPasses = opts.smooth ?? 3;
  const spreadDeg = opts.spreadDeg ?? 24;
  const scale = opts.scale ?? 4;          // overall size at full level (he asked twice for a bigger change at every stage)
  // Shoulder caps turn boxy and calves balloon first when everything grows by the same amount.
  const groupScale = { chest: 1, back: 1, shoulders: 0.75, arms: 1, legs: 0.8, abs: 1, ...(opts.groupScale || {}) };
  const meshes = [];
  let armBones = null;

  model.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const geo = mesh.geometry;
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
    const n = pos.count;
    const bones = mesh.skeleton.bones;
    const idx = new Map(bones.map((b, i) => [b.name.replace('mixamorig', ''), i]));
    if (!armBones) armBones = { L: bones[idx.get('LeftArm')], R: bones[idx.get('RightArm')] };

    // joint positions in the mesh's bind space
    const jp = name => {
      const m = mesh.skeleton.boneInverses[idx.get(name)].clone().invert();
      return new THREE.Vector3().setFromMatrixPosition(m).applyMatrix4(mesh.bindMatrixInverse);
    };
    const weightTo = (v, set) => {
      let w = 0;
      for (let k = 0; k < 4; k++) if (set.has(si.getComponent(v, k))) w += sw.getComponent(v, k);
      return w;
    };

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
    // keep the original normals' orientation (some exporters wind faces the other way)
    let agree = 0;
    first.forEach((v, u) => { agree += nor.getX(v) * baseN[u * 3] + nor.getY(v) * baseN[u * 3 + 1] + nor.getZ(v) * baseN[u * 3 + 2]; });
    const flip = agree < 0 ? -1 : 1;
    for (let i = 0; i < baseN.length; i++) baseN[i] *= flip;
    // Bulges push along a blurred normal: raw normals follow every wrinkle of the shirt, so
    // pushing along them deepened the folds into sharp creases (worst on the chest).
    const pushN = new Float32Array(baseN);
    spatialBlend(pushN, base, new Float32Array(U).fill(1), U, opts.normalBlur ?? 0.045);
    for (let u = 0; u < U; u++) {
      const l = Math.hypot(pushN[u * 3], pushN[u * 3 + 1], pushN[u * 3 + 2]) || 1;
      pushN[u * 3] /= l; pushN[u * 3 + 1] /= l; pushN[u * 3 + 2] /= l;
    }

    const neighbours = Array.from({ length: U }, () => new Set());
    for (let i = 0; i < index.length; i += 3) {
      const t = [ids[index[i]], ids[index[i + 1]], ids[index[i + 2]]];
      for (const x of t) for (const y of t) if (x !== y) neighbours[x].add(y);
    }

    const keepSet = new Set(KEEP.map(k => idx.get(k)).filter(i => i !== undefined));
    const keep = new Float32Array(U);
    first.forEach((v, u) => { keep[u] = 1 - Math.min(1, weightTo(v, keepSet)); });

    const twin = mirrorMap(base, U);
    const bumps = expandBumps();
    const P = new THREE.Vector3(), N = new THREE.Vector3(), D = new THREE.Vector3();

    delete geo.morphAttributes.position;
    delete geo.morphAttributes.normal;
    delete geo.morphAttributes.color;
    geo.morphAttributes.position = [];
    geo.morphAttributes.normal = [];
    geo.morphTargetsRelative = true;

    for (const group of MUSCLE_GROUPS) {
      // opts.only: build just these groups (muscles.js takes the old chest from here); the rest stay empty
      if (opts.only && !opts.only.includes(group)) {
        geo.morphAttributes.position.push(new THREE.BufferAttribute(new Float32Array(n * 3), 3));
        geo.morphAttributes.normal.push(new THREE.BufferAttribute(new Float32Array(n * 3), 3));
        continue;
      }
      const disp = new Float32Array(U * 3);
      for (const b of bumps.filter(x => x.g === group)) {
        const A = jp(b.seg[0]), B = jp(b.seg[1]);
        const axis = B.clone().sub(A); const len = axis.length(); axis.divideScalar(len);
        const gate = new Set(b.bones.map(n => idx.get(n)).filter(i => i !== undefined));
        for (let u = 0; u < U; u++) {
          const v = first[u];
          const g = weightTo(v, gate);
          if (g <= 0 || keep[u] <= 0) continue;
          P.fromArray(base, u * 3); N.fromArray(pushN, u * 3);
          const s = P.clone().sub(A).dot(axis) / len;
          let w = g * keep[u] * Math.exp(-0.5 * ((s - b.t) / b.s) ** 2);
          if (b.x !== undefined) w *= Math.exp(-0.5 * ((P.x - b.x) / b.sx) ** 2);
          if (b.face) w *= Math.max(0, N.dot(b.face)) ** b.p;
          if (w < 1e-4) continue;
          D.copy(N);
          if (b.push) D.add(b.push).normalize();
          const a = b.amp * scale * groupScale[group];
          disp[u * 3] += D.x * w * a; disp[u * 3 + 1] += D.y * w * a; disp[u * 3 + 2] += D.z * w * a;
        }
      }
      // relax the field so no bulge has an edge
      for (let pass = 0; pass < smoothPasses; pass++) {
        const next = new Float32Array(disp);
        for (let u = 0; u < U; u++) {
          if (keep[u] <= 0) continue;
          let x = 0, y = 0, z = 0, c = 0;
          for (const nb of neighbours[u]) { x += disp[nb * 3]; y += disp[nb * 3 + 1]; z += disp[nb * 3 + 2]; c++; }
          if (!c) continue;
          next[u * 3] = 0.5 * disp[u * 3] + 0.5 * x / c;
          next[u * 3 + 1] = 0.5 * disp[u * 3 + 1] + 0.5 * y / c;
          next[u * 3 + 2] = 0.5 * disp[u * 3 + 2] + 0.5 * z / c;
        }
        disp.set(next);
      }
      // Surfaces that touch without sharing vertices (arm against the side of the shirt)
      // must move together, or one pushes through the other. Average by distance too.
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
    level,
    set(values) {
      Object.assign(level, values);
      for (const m of meshes) MUSCLE_GROUPS.forEach((g, i) => { m.morphTargetInfluences[i] = level[g]; });
    },
    // Opens the arms a few degrees as the shoulders, lats and arms grow. Call after the
    // animation has posed the skeleton for this frame. factor 1 for standing/walking/running;
    // about 0.3 during exercises, where the hands must stay on the handle or bar.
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
        // bone.q = parent^-1 * qWorld * parent * bone.q
        b.quaternion.premultiply(qParent.clone().invert().multiply(qWorld).multiply(qParent));
      }
      model.updateMatrixWorld(true);
    },
  };
}
