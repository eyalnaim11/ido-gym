// A racing rival: another kid who runs the house's track loop (house.track) at a set speed.
// The three kids are invented 9-year-olds (character/rivals/: GPT Image base photo -> 4 camera angles -> Tripo H3.1 3D -> tools/rival-build.py
// puts them on Ido's skeleton, so Ido's own clips run on them). Until a kid's GLB has loaded (about a second the first time) a copy of
// Ido's rig in other clothes stands in, so the race never waits.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { setupOutfit, cleanSeams } from './outfit.js';
import { IDO_SCALE } from './player.js';

export const RIVALS = [
  { name: 'איתי', file: 'rival-a.glb', outfit: { shirt: '#c7302b', shorts: '#222428', shoes: '#f2f2f2' }, scale: 1.0 },
  { name: 'נועם', file: 'rival-b.glb', outfit: { shirt: '#1f5fbf', shorts: '#f2f2f2', shoes: '#1a1a1a' }, scale: 1.02 },
  { name: 'יובל', file: 'rival-c.glb', outfit: { shirt: '#2e8b57', shorts: '#1b2235', shoes: '#f0b429' }, scale: 0.98 },
];
const loaded = {};                                  // file -> THREE.Group once loaded (shared by every race)
let loading = null;
function loadKids() {
  return loading ||= Promise.all(RIVALS.map(async r => {
    try {
      const g = await new GLTFLoader().loadAsync(`./assets/rivals/${r.file}`);
      g.scene.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; cleanSeams(o.material); } });
      g.scene.position.y = g.scene.userData.lift || 0;   // his legs were straightened from a wide T-pose stance: soles back on the floor (rival-build.py)
      loaded[r.file] = g.scene;
    } catch (e) { console.warn('rival model missing', r.file); }
  }));
}
const SWIM_NATIVE = 1.3;                         // m/s of the Swim_Fwd clip (player.js swimF.timeScale = speed / 1.3)
const RUN_NATIVE = 2.65;                         // m/s of the Run_09_01 clip at child size (player.js)

function makeModel(player, def) {
  let model;
  if (loaded[def.file]) model = cloneSkinned(loaded[def.file]);
  else {                                            // stand-in until the kid's model has loaded
    model = cloneSkinned(player.model);
    model.traverse(o => {
      if (!o.isMesh) return;
      o.material = o.material.clone();             // own materials: the outfit shader and its colours must not touch Ido's
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      if (o.morphTargetInfluences) o.morphTargetInfluences.fill(0);   // no muscles
    });
    setupOutfit(model).set(def.outfit);
  }
  return model;
}
export const preloadKids = loadKids;

// ---- hands that hold the bar (pull-up contest) ----
// The kids' GLBs carry the whole hand on the Hand bone (rival-build.py: Ido's single finger chain splayed their five fingers), nearly
// flat, so on the bar their open hands only touched it from below. Two morph targets on the contest kid's own copy of the geometry bend
// the four fingers round a circle towards the palm, in the Hand bone's frame: 0 = 'hold' (round the bar: cardio.js puts the circle's
// centre on the bar axis), 1 = 'relax' (half closed, standing beside the bar). Found from the mesh, per kid and hand: the long axis
// (wrist -> the farthest points), the flat plane (the wider cross axis), the webs (the first slices along the hand that cut 3+ separate
// fingers), the fingers (the biggest connected piece past the knuckle line; the thumb is a separate piece and stays as it is) and the
// palm side (a left hand's palm = long axis x thumb side, mirrored for the right). Each finger slice's own light bend is taken out first.
const holdCache = new Map(), holdGeo = new WeakMap();
function holdMorphs(mesh, file, scaleW, barR) {
  const key = `${file}:${scaleW.toFixed(5)}:${barR}`;
  if (holdCache.has(key)) return holdCache.get(key);
  const geo = mesh.geometry, sk = mesh.skeleton, names = sk.bones.map(b => b.name.replace('mixamorig', ''));
  const pos = geo.attributes.position, nor = geo.attributes.normal, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  const n = pos.count, dP = [new Float32Array(n * 3), new Float32Array(n * 3)], dN = [new Float32Array(n * 3), new Float32Array(n * 3)];
  const info = {}, p = new THREE.Vector3(), d3 = new THREE.Vector3(), nn = new THREE.Vector3();
  const pct = (arr, f) => { const a = Float64Array.from(arr).sort(); return a[Math.min(a.length - 1, Math.max(0, Math.floor(a.length * f)))]; };
  for (const side of ['Left', 'Right']) {
    const hb = names.indexOf(side + 'Hand');
    if (hb < 0) return null;
    const toH = new THREE.Matrix4().multiplyMatrices(sk.boneInverses[hb], mesh.bindMatrix), toB = toH.clone().invert();
    const linH = new THREE.Matrix3().setFromMatrix4(toH), linB = new THREE.Matrix3().setFromMatrix4(toB);
    const ids = [], X = [];
    for (let i = 0; i < n; i++) {
      let w = 0; for (let j = 0; j < 4; j++) if (si.getComponent(i, j) === hb) w += sw.getComponent(i, j);
      if (w >= 0.98) { ids.push(i); X.push(p.fromBufferAttribute(pos, i).applyMatrix4(toH).clone()); }
    }
    if (ids.length < 300) return null;
    // long axis: towards the farthest 3% from the wrist
    const R0 = X.map(x => x.length()), r97 = pct(R0, 0.97), a0 = new THREE.Vector3();
    X.forEach((x, k) => { if (R0[k] >= r97) a0.add(x); }); a0.normalize();
    // the flat plane: the wider of the two cross axes
    const e1 = Math.abs(a0.x) > 0.8 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    e1.addScaledVector(a0, -e1.dot(a0)).normalize(); const e2 = new THREE.Vector3().crossVectors(a0, e1);
    let m1 = 0, m2 = 0; X.forEach(x => { m1 += x.dot(e1); m2 += x.dot(e2); }); m1 /= X.length; m2 /= X.length;
    let sxx = 0, syy = 0, sxy = 0; X.forEach(x => { const a = x.dot(e1) - m1, b = x.dot(e2) - m2; sxx += a * a; syy += b * b; sxy += a * b; });
    const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    const a1 = e1.clone().multiplyScalar(Math.cos(th)).addScaledVector(e2, Math.sin(th)).normalize();
    const a2 = new THREE.Vector3().crossVectors(a0, a1);
    const U = X.map(x => x.dot(a0)), V = X.map(x => x.dot(a1)), W = X.map(x => x.dot(a2));
    let umax = -1e9, vmin = 1e9, vmax = -1e9; U.forEach(u => { umax = Math.max(umax, u); }); V.forEach(v => { vmin = Math.min(vmin, v); vmax = Math.max(vmax, v); });
    const BIN = 0.003, runsAt = s => {
      const bins = new Uint8Array(Math.ceil((vmax - vmin) / BIN) + 2);
      U.forEach((u, k) => { if (Math.abs(u - s) < 0.002) bins[Math.floor((V[k] - vmin) / BIN)] = 1; });
      let r = 0; for (let b = 0; b < bins.length; b++) if (bins[b] && !(b > 0 && bins[b - 1])) r++;
      return r;
    };
    let web = 0.6 * umax;
    for (let s = 0.35 * umax; s < 0.95 * umax; s += 0.002) if (runsAt(s) >= 3 && runsAt(s + 0.002) >= 3 && runsAt(s + 0.004) >= 3) { web = s; break; }
    const hinge = web - 0.3 * (umax - web);
    // the fingers: the biggest connected piece past the hinge (vertices merged by position: UV seams split the mesh)
    const local = new Int32Array(n).fill(-1); ids.forEach((i, k) => { local[i] = k; });
    const keyOf = k => `${Math.round(X[k].x * 2000)},${Math.round(X[k].y * 2000)},${Math.round(X[k].z * 2000)}`;
    const rep = new Map(), par = new Int32Array(ids.length).map((_, k) => k);
    const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    const join = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
    ids.forEach((i, k) => { if (U[k] <= hinge) return; const kk = keyOf(k); if (rep.has(kk)) join(k, rep.get(kk)); else rep.set(kk, k); });
    const idx = geo.index.array;
    for (let f = 0; f < idx.length; f += 3) {
      const a = local[idx[f]], b = local[idx[f + 1]], c = local[idx[f + 2]];
      if (a < 0 || b < 0 || c < 0 || U[a] <= hinge || U[b] <= hinge || U[c] <= hinge) continue;
      join(a, b); join(b, c);
    }
    const size = new Map(); ids.forEach((_, k) => { if (U[k] > hinge) { const r = find(k); size.set(r, (size.get(r) || 0) + 1); } });
    let big = -1, bigN = 0; size.forEach((c, r) => { if (c > bigN) { bigN = c; big = r; } });
    const F = []; ids.forEach((_, k) => { if (U[k] > hinge && find(k) === big) F.push(k); });
    // the thumb's side: past the fingers' band, between the middle of the palm and the knuckles
    const fv = F.map(k => V[k]), fvmin = pct(fv, 0.02), fvmax = pct(fv, 0.98);
    let hi = 0, lo = 0; ids.forEach((_, k) => { if (U[k] > 0.4 * hinge && U[k] < hinge) { if (V[k] > fvmax + 0.004) hi++; else if (V[k] < fvmin - 0.004) lo++; } });
    const thumb = a1.clone().multiplyScalar(hi >= lo ? 1 : -1);
    const palm = new THREE.Vector3().crossVectors(a0, thumb).multiplyScalar(side === 'Left' ? 1 : -1);
    const ps = Math.sign(palm.dot(a2)) || 1, wv = a2.clone().multiplyScalar(ps);
    // each slice's middle (the fingers' own bend), the fingers' half thickness and length
    const SL = 0.004, L = Math.max(...F.map(k => U[k] - hinge)), nS = Math.ceil(L / SL) + 1;
    const mid = new Float64Array(nS), cnt = new Int32Array(nS), ht = [];
    { const buckets = Array.from({ length: nS }, () => []);
      F.forEach(k => buckets[Math.min(nS - 1, Math.floor((U[k] - hinge) / SL))].push(W[k] * ps));
      buckets.forEach((b, j) => { if (b.length) { const lo2 = pct(b, 0.05), hi2 = pct(b, 0.95); mid[j] = (lo2 + hi2) / 2; cnt[j] = b.length; if (j < nS * 0.7) ht.push((hi2 - lo2) / 2); } });
      for (let j = 0; j < nS; j++) if (!cnt[j]) mid[j] = j ? mid[j - 1] : 0; }
    const midAt = t => { const x = Math.max(0, t / SL - 0.5), j = Math.min(nS - 2, Math.floor(x)), f = Math.min(1, x - j); return mid[j] * (1 - f) + mid[j + 1] * f; };
    // a finger's half thickness: the slices also hold the fingers' spread through the hand (they are not in one plane), so keep it to a child's 5-8 mm
    const half = THREE.MathUtils.clamp(pct(ht, 0.5) * scaleW, 0.005, 0.008) / scaleW, d0 = mid[0];
    const vc = (fvmin + fvmax) / 2;
    const Rs = [Math.max(barR / scaleW + half, L / 2.9), L / 1.25];
    for (let m = 0; m < 2; m++) {
      const R = Rs[m], squeeze = m === 0 ? 0.15 : 0.08;
      for (const k of F) {
        const i = ids[k], t = U[k] - hinge, dd = W[k] * ps - midAt(t), phi = t / R, rho = R - dd;
        const tt = rho * Math.sin(phi), dn = R - rho * Math.cos(phi), s3 = THREE.MathUtils.smoothstep(t, 0, L);
        const vNew = vc + (V[k] - vc) * (1 - squeeze * s3);
        d3.copy(a0).multiplyScalar(tt - t).addScaledVector(a1, vNew - V[k]).addScaledVector(wv, d0 + dn - W[k] * ps).applyMatrix3(linB);
        dP[m][i * 3] = d3.x; dP[m][i * 3 + 1] = d3.y; dP[m][i * 3 + 2] = d3.z;
        nn.fromBufferAttribute(nor, i).applyMatrix3(linH).normalize();
        const nt = nn.dot(a0), nd = nn.dot(wv), nv = nn.dot(a1), c = Math.cos(phi), s = Math.sin(phi);
        d3.copy(a0).multiplyScalar(nt * c - nd * s).addScaledVector(a1, nv).addScaledVector(wv, nt * s + nd * c).applyMatrix3(linB).normalize();
        nn.fromBufferAttribute(nor, i);
        dN[m][i * 3] = d3.x - nn.x; dN[m][i * 3 + 1] = d3.y - nn.y; dN[m][i * 3 + 2] = d3.z - nn.z;
      }
    }
    const C = a0.clone().multiplyScalar(hinge).addScaledVector(a1, vc).addScaledVector(wv, d0 + Rs[0]);
    info[side] = { C, n: wv.clone(), reach: C.length() * scaleW, fingers: F.length, thumbVerts: Math.max(hi, lo), web, hinge, umax, R: Rs[0], L };
  }
  const out = { pos: dP.map(a => new THREE.BufferAttribute(a, 3)), nor: dN.map(a => new THREE.BufferAttribute(a, 3)), info };
  holdCache.set(key, out);
  return out;
}

// A kid for contests that pose him themselves (the pull-up bar): his model, bones, a mixer for any of Ido's clips and pose(dt),
// which first puts back what the mixer last wrote (the same trick as player.mixerPose: IK and grip added on top of a paused clip
// would otherwise pile up frame after frame).
export function createPoseKid({ player, scene, index = 0 }) {
  loadKids();
  const def = RIVALS[index % RIVALS.length];
  const model = makeModel(player, def);
  const scaler = new THREE.Group(); scaler.scale.setScalar(IDO_SCALE * def.scale); scaler.add(model);
  const root = new THREE.Group(); root.add(scaler); scene.add(root);
  const mixer = new THREE.AnimationMixer(model), bones = {}, list = [];
  model.traverse(o => { if (o.isBone) { bones[o.name.replace('mixamorig', '')] = o; list.push(o); } });
  const cq = list.map(b => b.quaternion.clone()), cp = list.map(b => b.position.clone());
  // hands that close round the bar: his own copy of the geometry (the race kids share it) with the two finger morphs
  let hold = null, skinned = null;
  model.traverse(o => { if (o.isSkinnedMesh) skinned = skinned ? 'many' : o; });
  if (loaded[def.file] && skinned && skinned !== 'many' && !skinned.geometry.morphAttributes.position) {
    root.updateMatrixWorld(true);
    const M = holdMorphs(skinned, def.file, bones.LeftHand.getWorldScale(new THREE.Vector3()).x, 0.016);
    if (M) {
      // one geometry per kid, reused by every contest (each new one got its own ~7 MB morph texture on the GPU). Never dispose it:
      // its position/normal/index buffers are the race kids' too
      let g1 = holdGeo.get(M);
      if (!g1) {
        const g0 = skinned.geometry; g1 = new THREE.BufferGeometry();
        g1.setIndex(g0.index); for (const k in g0.attributes) g1.setAttribute(k, g0.attributes[k]);
        for (const gr of g0.groups) g1.addGroup(gr.start, gr.count, gr.materialIndex);
        g1.boundingBox = g0.boundingBox; g1.boundingSphere = g0.boundingSphere;
        g1.morphAttributes.position = M.pos; g1.morphAttributes.normal = M.nor; g1.morphTargetsRelative = true;
        holdGeo.set(M, g1);
      }
      skinned.geometry = g1; skinned.updateMorphTargets(); skinned.morphTargetInfluences.fill(0);
      hold = M.info;
    }
  }
  const acts = {};
  const act = n => acts[n] ||= (() => { const a = mixer.clipAction(player.clips[n]); a.enabled = true; a.setEffectiveWeight(0); a.play(); return a; })();
  return {
    name: def.name, def, root, model, bones, mixer, act, hold,
    // 'hold' = fingers round the bar · 'relax' = half closed · anything else = as modelled
    hands(mode) { if (hold) { const f = skinned.morphTargetInfluences; f[0] = mode === 'hold' ? 1 : 0; f[1] = mode === 'relax' ? 1 : 0; } },
    only(n) { const a = act(n); for (const k in acts) acts[k].setEffectiveWeight(acts[k] === a ? 1 : 0); return a; },
    pose(dt) {
      for (let i = 0; i < list.length; i++) { list[i].quaternion.copy(cq[i]); list[i].position.copy(cp[i]); }
      mixer.update(dt);
      for (let i = 0; i < list.length; i++) { cq[i].copy(list[i].quaternion); cp[i].copy(list[i].position); }
    },
    hide() { scene.remove(root); model.traverse(o => { if (o.isSkinnedMesh) o.skeleton.dispose(); }); },   // his own bone texture (the clone's skeleton)
  };
}

function makeBody(player, def, clipNames = ['Idle_A', 'Run_09_01']) {
  const model = makeModel(player, def);
  const scaler = new THREE.Group(); scaler.scale.setScalar(IDO_SCALE * def.scale); scaler.add(model);
  const root = new THREE.Group(); root.add(scaler);
  const mixer = new THREE.AnimationMixer(model);
  const act = n => { const a = mixer.clipAction(player.clips[n]); a.enabled = true; a.setEffectiveWeight(0); a.play(); return a; };
  return { root, mixer, idle: act(clipNames[0]), run: act(clipNames[1]), model };
}

// swim (optional): the rival swims an open path of points at the water surface: { surface, floatIdle, floatFwd, floorAt(x, z) } (see player.floatH)
export function createRival({ player, scene, points, swim = null }) {
  loadKids();
  let curve;
  if (swim) {                                         // straight lines through the given points (a spline overshot the U-turns onto the ropes)
    curve = new THREE.CurvePath();
    for (let i = 0; i + 1 < points.length; i++) curve.add(new THREE.LineCurve3(points[i].clone(), points[i + 1].clone()));
  } else curve = new THREE.CatmullRomCurve3(points.map(p => p.clone()), true, 'centripetal');
  const length = curve.getLength();
  // swim: where the path doubles back (a spin turn at the wall in a narrow pool) he slows down, turns round tucked up, and pushes off
  const stops = [];
  if (swim) {
    let acc = 0;
    for (let i = 1; i + 1 < points.length; i++) {
      acc += points[i].distanceTo(points[i - 1]);
      const a = points[i].clone().sub(points[i - 1]).normalize(), b = points[i + 1].clone().sub(points[i]).normalize();
      if (a.dot(b) < -0.85) stops.push(acc);
    }
  }
  let body = null, def = RIVALS[0], dist = 0, running = false, speed = 0, t = 0, lane = 0.8, curSpeed = 0, yawCur = null, lastDt = 0;
  const tan = new THREE.Vector3(), pos = new THREE.Vector3(), _fv = new THREE.Vector3();
  const place = () => {
    const u = ((dist % length) + length) % length / length;
    curve.getPointAt(u, pos); curve.getTangentAt(u, tan);
    if (swim) {                                       // on the water: the path already holds the lane; the body floats like Ido's
      const m = THREE.MathUtils.smoothstep(curSpeed, 0.15, 0.6);
      let y = swim.surface - (swim.floatFwd * m + swim.floatIdle * (1 - m));
      if (swim.floorAt) y = Math.max(y, swim.floorAt(pos.x, pos.z) + 0.02 + 0.05 * (1 - m));   // never into the floor (the shallow end)
      body.root.position.set(pos.x, y, pos.z);
      // the legs trail behind and lower than the hips: over the shallow end's slope the toes went 24 cm into the floor (after the body
      // went into the water, 19 Dec). Lift the whole body by what the lowest toe or heel is under the floor right below it.
      if (swim.floorAt) {
        body.feet ||= ['LeftToe_End', 'RightToe_End', 'LeftFoot', 'RightFoot', 'LeftLeg', 'RightLeg'].map(n => body.model.getObjectByName('mixamorig' + n)).filter(Boolean);
        body.root.updateMatrixWorld(true);
        let lift = 0;
        for (const b of body.feet) { b.getWorldPosition(_fv); lift = Math.max(lift, swim.floorAt(_fv.x, _fv.z) + 0.03 - _fv.y); }
        if (lift > 0) body.root.position.y += lift;
      }
      const want = Math.atan2(tan.x, tan.z);          // the turn's corners are smoothed by turning towards the path, not snapping to it
      if (yawCur === null) yawCur = want;
      let d = want - yawCur; d = Math.atan2(Math.sin(d), Math.cos(d));
      yawCur += d * Math.min(1, 8 * (lastDt || 0));
      body.root.rotation.set(0, yawCur, 0);
      return;
    }
    body.root.position.set(pos.x - tan.z * lane, pos.y, pos.z + tan.x * lane);       // lane = a step to the right of the line
    body.root.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
  };
  return {
    length, get name() { return def.name; }, get dist() { return dist; }, get running() { return running; },
    get finished() { return dist >= length; },
    // ready at the start line: idle, waiting for go()
    prepare(i = 0, startDist = 0) {
      def = RIVALS[i % RIVALS.length];
      if (body) scene.remove(body.root);
      body = makeBody(player, def, swim ? ['Swim_Idle', 'Swim_Fwd'] : undefined); scene.add(body.root);
      dist = startDist; running = false; t = 0; speed = 0; curSpeed = 0; yawCur = null; lastDt = 0;
      body.idle.setEffectiveWeight(1); body.run.setEffectiveWeight(0);
      place(); body.mixer.update(0);
    },
    // average speed in m/s over the lap; breathes a little (+-6%) so he does not look like a rail cart
    go(avgSpeed) { speed = avgSpeed; running = true; body.idle.setEffectiveWeight(0); body.run.setEffectiveWeight(1); },
    update(dt) {
      if (!body) return;
      lastDt = dt;
      if (running) {
        t += dt;
        let v = speed * (1 + 0.06 * Math.sin(t * 1.7));
        if (swim) {                                   // water: slow to get going (like Ido), strokes follow the speed
          const ahead = stops.find(d => d > dist - 0.02);
          if (ahead !== undefined) v *= THREE.MathUtils.clamp((ahead - dist) / 1.0, 0.08, 1);
          curSpeed += (v - curSpeed) * (1 - Math.exp(-(v < curSpeed ? 4 : 2.5) * dt)); v = curSpeed;
          const m = THREE.MathUtils.smoothstep(curSpeed, 0.15, 0.6);     // slow = the treading pose (tucked up, short), fast = the stroke
          body.idle.setEffectiveWeight(1 - m); body.run.setEffectiveWeight(m);
          dist = Math.min(length, dist + v * dt);
          body.run.timeScale = THREE.MathUtils.clamp(v / SWIM_NATIVE, 0.5, 1.4);
        } else {
          dist = Math.min(length, dist + v * dt);
          body.run.timeScale = THREE.MathUtils.clamp(v / RUN_NATIVE, 0.7, 1.6);
        }
        if (dist >= length) { running = false; curSpeed = 0; body.run.setEffectiveWeight(0); body.idle.setEffectiveWeight(1); }
        place();
      }
      body.mixer.update(dt);
    },
    hide() { if (body) { scene.remove(body.root); body = null; } running = false; },
    get root() { return body?.root; },
  };
}
