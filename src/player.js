// Ido in the game world: the rigged GLB at child size, his muscles, locomotion on the Rapier
// capsule, and a hook for exercises to take over the skeleton.
//
// Scale: the GLB is 1.90 m tall; an outer group scales it to 1.35 m (a 9-year-old). Never bake
// the scale into the GLB - muscles.js radii and the exercise clips' hips heights are in model units.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildMuscles as buildMusclesNew } from './muscles.js';
import { buildMuscles as buildMusclesOld } from './muscles-old.js';
// ?musc=old = the muscle shapes before 21 Dec (before/after boards)
const buildMuscles = new URLSearchParams(location.search).get('musc') === 'old' ? buildMusclesOld : buildMusclesNew;
import { setupOutfit } from './outfit.js';
import { solveTwoBone, rotateWorld } from './cardio.js';
import { applyGrip } from './exercise.js';
import { createBodyLife } from './bodylife.js';

export const IDO_HEIGHT = 1.35;
const GLB_HEIGHT = 1.902;
export const IDO_SCALE = IDO_HEIGHT / GLB_HEIGHT;

// Gaits measured at child scale with tools/loco-probe.html (planted-foot speed, m/s at timeScale 1).
// Walk is a slow stroll natively, so it plays faster; the jog/sprint clips are long-stride runs.
const GAITS = [
  { clip: 'Walk', native: 0.56, min: 0.0, speed: 0.95, tsMin: 1.2, tsMax: 2.0 },
  // calm: share of weight given to a still upright pose. The source jog/sprint take huge bounding
  // strides; mixing in the upright pose shortens the stride, and a faster time scale keeps the speed,
  // which gives a kid's quicker, shorter steps.
  // run + sprint = the same real CMU stride (2.65 m/s at child size), the sprint just faster
  { clip: 'Run_09_01', native: 2.65, min: 1.4, speed: 2.9, tsMin: 0.7, tsMax: 1.3 },
  { clip: 'Run_sprint', native: 2.65, min: 3.6, speed: 4.5, tsMin: 1.0, tsMax: 1.75 },
];
export const SPEED = { walk: 0.95, run: 2.9, sprint: 4.5 };
const RUN_CLIPS = (new URLSearchParams(location.search).get('runclip') || 'Run_09_01').split(',');
const ACCEL = 9, DECEL = 12;            // m/s^2
const TURN_RATE = 9;                    // rad/s towards the move direction
const JUMP_V = 3.1;                     // ~0.5 m jump
const GRAVITY = 9.81;

export async function createPlayer({ scene, phys, url = new URLSearchParams(location.search).get('char') ? './character/3d/ido-rigged-' + new URLSearchParams(location.search).get('char') + '.glb' : './character/3d/ido-rigged-v8.glb', spawn }) {
  const gltf = await new GLTFLoader().loadAsync(url);
  // real running (CMU mocap, retargeted with tools/retarget-cmu.html) replaces the generated jog
  for (const name of RUN_CLIPS) {
    try { gltf.animations.push(THREE.AnimationClip.parse(await (await fetch(`./assets/anim/${name}.json`)).json())); }
    catch (e) { console.warn('missing', name); }
  }
  const model = gltf.scene;
  const root = new THREE.Group();          // world position + yaw; feet at y = 0
  const scaler = new THREE.Group();        // child size
  scaler.scale.setScalar(IDO_SCALE);
  scaler.add(model); root.add(scaler); scene.add(root);
  model.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true;
      o.frustumCulled = false;             // skinned bounds don't follow the animation
      if (o.material) o.material.envMapIntensity = 1;
    }
  });

  rigidHead(model);                        // before the muscles: they read the skin weights
  const mq = new URLSearchParams(location.search);       // tests: ?mscale=2.5&mspread=14 (look development), ?chest=new (the rebuilt chest)
  const muscles = buildMuscles(model, { ...(mq.get('mscale') ? { scale: +mq.get('mscale') } : {}), ...(mq.get('mspread') ? { spreadDeg: +mq.get('mspread') } : {}), ...(mq.get('chest') ? { chest: mq.get('chest') } : {}) });
  const outfit = setupOutfit(model);
  const bones = {};
  model.traverse(o => { if (o.isBone) bones[o.name.replace('mixamorig', '')] = o; });

  // locomotion clips: keep hips height, drop any horizontal root motion
  const clips = Object.fromEntries(gltf.animations.map(c => [c.name, c]));
  if (clips.Run_09_01) { clips.Run_sprint = clips.Run_09_01.clone(); clips.Run_sprint.name = 'Run_sprint'; }
  else { clips.Run_09_01 = clips.Jog; clips.Run_sprint = clips.Sprint; }
  for (const name of ['Idle_ShakeOff', 'Idle_FoldArms', 'Victory', 'Victory_Fist_Pump', 'Cheering_Two_Hands', 'Idle_A', 'Idle_Subtle', 'Run_Jump', 'Greeting', 'Clapping', 'Dance_Simple', 'Dance_Arm_Pump', 'Dab', 'Kick_Side', 'Backflip', 'Walk', 'Jog', 'Sprint', 'Jump_Start', 'Jump_air', 'Jump_Land', 'Swim_Fwd', 'Swim_Idle', 'Consume', 'Consume_Item']) {
    const c = clips[name]; if (!c) continue;
    for (const t of c.tracks) if (t.name.endsWith('Hips.position')) {
      const v = t.values, x0 = v[0], z0 = v[2];
      for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; }
    }
  }
  const mixer = new THREE.AnimationMixer(model);
  // three's mixer only writes a bone when its animated value CHANGED since the last write. Anything we
  // add on top (spread arms, grip, IK) would pile up frame after frame while a clip is paused. So every
  // frame: put back what the mixer last wrote, let it update, remember the result, then add our layers.
  const boneList = []; model.traverse(o => { if (o.isBone) boneList.push(o); });
  const cacheQ = boneList.map(b => b.quaternion.clone()), cacheP = boneList.map(b => b.position.clone());
  function mixerPose(dt) {
    for (let i = 0; i < boneList.length; i++) { boneList[i].quaternion.copy(cacheQ[i]); boneList[i].position.copy(cacheP[i]); }
    mixer.update(dt);
    for (let i = 0; i < boneList.length; i++) { cacheQ[i].copy(boneList[i].quaternion); cacheP[i].copy(boneList[i].position); }
  }
  // the double-biceps pose (F) is real mocap from the exercise pack; loaded after the start, nothing waits for it
  fetch('./assets/anim/Biceps_Pose.json').then(r => r.json()).then(j => { clips.Biceps_Pose = THREE.AnimationClip.parse(j); }).catch(() => {});
  const act = name => {
    const a = mixer.clipAction(clips[name]);
    a.enabled = true; a.setEffectiveWeight(0); a.play();
    return a;
  };
  // standing: the quieter, narrower stance (Idle_A stays loaded with weight 0: the treadmill and the contests drive it themselves)
  const idleA = act('Idle_A'), idle = act('Idle_Subtle');
  const gaits = GAITS.map(g => ({ ...g, action: act(g.clip) }));
  // the jump is four poses the flight itself moves through (see airPoses): push-off, tuck or a running leap, legs reaching for the ground
  const air = act('Jump_air'), rise = act('Jump_Start'), leap = act('Run_Jump'), reach = act('Jump_Land');
  rise.time = 0.13; leap.time = 0.45; reach.time = 0; for (const a of [rise, leap, reach]) a.paused = true;
  const swimF = act('Swim_Fwd'), swimI = act('Swim_Idle');
  // float heights: how far below the water surface the root sits so the body is at the surface
  const floatH = {};
  for (const [k, a] of [['fwd', swimF], ['idle', swimI]]) {
    for (const x of mixer._actions) x.setEffectiveWeight(x === a ? 1 : 0);
    a.time = 0.3; mixer.update(0); root.updateMatrixWorld(true);
    const y = (k === 'fwd' ? bones.Spine1 : bones.Neck).getWorldPosition(new THREE.Vector3()).y - root.position.y;
    // swimming: the spine 2 cm under the water so only the back and the back of the head show (it was 12 cm OVER it: the whole body lay
    // on top of the water like on a lilo - compared with real swimmers 19 Dec) · treading water: chin out of the water
    floatH[k] = y - (k === 'fwd' ? -0.02 : 0.02);
  }
  for (const x of mixer._actions) x.setEffectiveWeight(0);
  idle.setEffectiveWeight(1);
  // a still, upright pose (first frame of the idle) used to calm the running stride
  const calmClip = THREE.AnimationUtils.subclip(clips.Idle_A, 'Calm', 0, 1, 30);
  const calm = mixer.clipAction(calmClip); calm.play(); calm.paused = true; calm.setEffectiveWeight(0);

  // spawn 5 cm up: a capsule that starts touching the floor counts as penetrating and gets stuck
  const sp = spawn ? spawn.pos.clone() : new THREE.Vector3();
  const ch = phys.createCharacter({ radius: 0.17, halfHeight: 0.47, pos: [sp.x, sp.y + 0.05, sp.z] });
  phys.step(1 / 60);                     // broad phase must know the static world before the first move
  root.position.copy(ch.feet);
  let yaw = spawn?.rotY ?? 0;
  root.rotation.set(0, yaw, 0);

  const st = {
    vel: new THREE.Vector3(), vy: 0, grounded: true, speed: 0,
    weights: { idle: 1, air: 0, g: gaits.map(() => 0), sf: 0, si: 0 },
    swimming: false, swum: 0,
    mode: 'free',                          // 'free' = walking around, 'locked' = an exercise drives the body
    lockedUpdate: null,
  };
  const wish = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  let relax = 0.35;

  // ---- feet on the real stair treads ----
  // Stairs have no colliders: each flight is ONE invisible ramp on the nosing line, so the capsule (and the feet drawn from it) float
  // 0..one riser (up to 17.5 cm) away from the visible treads (the shoes sank into them or hovered). Every frame, after the clip: each foot looks
  // up the tread under heel / ankle / ball / tip (ray -> ramp tag -> player.stepTop from the house), the whole body moves to the height of the
  // foot that stands (scaler y: the root and the physics are untouched) and each leg is bent/stretched by the remaining difference
  // (two-bone IK, foot kept level). A swinging foot looks 10 cm of speed ahead so it clears the next riser. Flat floor: nothing changes.
  const STAIR = /^(stairs|porch-steps|back-steps|pool-steps)/, FLAT = /^(floor|porch|deck)$/;
  const legs = ['Left', 'Right'].map(s => ({ up: bones[s + 'UpLeg'], knee: bones[s + 'Leg'], foot: bones[s + 'Foot'], toe: bones[s + 'ToeBase'], pos: new THREE.Vector3(), off: 0, dx: 0, dz: 0, px: 0, pz: 0, has: false, plant: 1 }));
  const fx = { shift: 0, on: true, g: [0, 0], legs };
  const DOWN = new THREE.Vector3(0, -1, 0), pa = new THREE.Vector3(), pa2 = new THREE.Vector3(), pt = new THREE.Vector3(), pole = new THREE.Vector3(), fq = new THREE.Quaternion(), fq2 = new THREE.Quaternion();
  function groundAt(p, base) {
    const o = pa.set(p.x, base + 0.45, p.z), hit = phys.rayHit(o, DOWN, 1.2, ch.collider);
    if (!hit) return base;
    const y = o.y - hit.t;
    if (STAIR.test(hit.tag)) return player.stepTop?.(p.x, p.z, y) ?? y;
    return FLAT.test(hit.tag) ? y : base;
  }
  // sink = how far the pelvis drops with the feet kept where they are (landing after a jump: the knees take it)
  function footToGround(dt, active, sink = 0) {
    const base = ch.feet.y;
    let target = 0;
    if (active && fx.on) {
      root.updateMatrixWorld(true);
      for (let i = 0; i < 2; i++) {
        const L = legs[i];
        L.foot.getWorldPosition(pt);
        const vx = L.has && dt > 0 ? (pt.x - L.px) / dt : 0, vz = L.has && dt > 0 ? (pt.z - L.pz) / dt : 0, sp = Math.hypot(vx, vz);   // a planted foot stands still in the world, a swinging one moves
        L.px = pt.x; L.pz = pt.z; L.has = true;
        L.plant = 1 - THREE.MathUtils.smoothstep(sp, 0.25, 0.7);
        // ground under heel / ankle / ball / tip of the shoe (shoe: heel 6 cm behind the ankle, tip 5 cm past the toe joint)
        const A = L.pos.copy(pt); L.toe.getWorldPosition(pt);
        L.dx = pt.x - A.x; L.dz = pt.z - A.z; const dl = Math.hypot(L.dx, L.dz) || 1; L.dx /= dl; L.dz /= dl;
        const at = (p, t) => { pa2.set(p.x + L.dx * t, 0, p.z + L.dz * t); return groundAt(pa2, base); };
        const gH = at(A, -0.06), gA = at(A, 0), gB = at(pt, 0), gT = at(pt, 0.055);
        const gBack = Math.max(gH, gA), gFront = Math.max(gB, gT);
        let g = Math.max(gBack, gFront);                                                            // the shoe rests on the highest tread under heel, ankle, ball or tip
        const look = Math.min(0.2, sp * 0.1);
        if (look > 0.02) { pa2.set(pt.x + vx / sp * look, 0, pt.z + vz / sp * look); g = Math.max(g, groundAt(pa2, base)); }   // a swinging foot clears the next riser before it gets there
        fx.g[i] = Math.abs(g - base) < 0.02 ? base : g;                                                             // flat floor: leave the pose exactly as it was
      }
      // the pelvis follows the foot that stands (a straight stance leg cannot stretch to a tread lower than the clip's floor); with both feet down
      // it sits at the lower one + 3 cm and the upper leg bends. A swinging foot never pulls the pelvis.
      const [w0, w1] = [legs[0].plant, legs[1].plant], [g0, g1] = fx.g, lo = Math.min(g0, g1), hi = Math.max(g0, g1);
      const tg = w0 + w1 < 0.05 ? (g0 + g1) / 2 : (() => { const both = Math.min(w0, w1), one = (w0 * g0 + w1 * g1) / (w0 + w1); return one * (1 - both) + (lo + Math.min(0.03, (hi - lo) / 2)) * both; })();
      target = THREE.MathUtils.clamp(tg - base, -0.22, 0.08);
    }
    fx.shift += (target - fx.shift) * (1 - Math.exp(-18 * dt));
    if (Math.abs(fx.shift) < 1e-4 && target === 0) fx.shift = 0;
    scaler.position.y = fx.shift - sink;
    root.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      const L = legs[i];
      const want = active && fx.on ? THREE.MathUtils.clamp(fx.g[i] - (base + fx.shift), -0.2, 0.2) : 0;
      L.off += (want - L.off) * (1 - Math.exp(-(want > L.off ? 60 : 40) * dt));      // up fast (never into a tread), down a bit softer
      if (Math.abs(L.off) < 5e-4 && want === 0) L.off = 0;
      if (L.off === 0 && sink === 0) continue;
      L.foot.getWorldQuaternion(fq);                                  // the foot keeps its orientation (level on the tread)
      L.foot.getWorldPosition(pt); pt.y += L.off + sink;
      L.knee.getWorldPosition(pole);
      if (sink > 0) { pole.x += Math.sin(yaw) * 0.25; pole.z += Math.cos(yaw) * 0.25; }     // knees forward, not sideways
      solveTwoBone(L.up, L.knee, L.foot, pt, pole);
      rotateWorld(L.foot, fq2.copy(fq).multiply(L.foot.getWorldQuaternion(new THREE.Quaternion()).invert()));
    }
    root.updateMatrixWorld(true);
  }
  function footReset() { plant.on = 0; plant.feet.forEach(f => { f.set = false; f.t = -1; }); fx.shift = 0; legs.forEach(l => { l.off = 0; }); scaler.position.y = 0; scaler.rotation.set(0, 0, 0); life.reset(); }

  const life = createBodyLife({ root, scaler, bones, clips, mixer });

  function blendTo(target, dt, rate = 8) {
    const k = 1 - Math.exp(-rate * dt);
    st.weights.idle += (target.idle - st.weights.idle) * k;
    st.weights.air += (target.air - st.weights.air) * k;
    gaits.forEach((g, i) => { st.weights.g[i] += (target.g[i] - st.weights.g[i]) * k; });
    st.weights.sf += ((target.sf || 0) - st.weights.sf) * k;
    st.weights.si += ((target.si || 0) - st.weights.si) * k;
    swimF.setEffectiveWeight(st.weights.sf); swimI.setEffectiveWeight(st.weights.si);
    const em = life.emoteWeight;                    // a one-off move (shaking off the arms, a fist pump) takes over the idle's share
    idle.setEffectiveWeight(st.weights.idle * (1 - em)); life.weigh(st.weights.idle * em);
    airPoses(dt);
    let cw = 0;
    gaits.forEach((g, i) => { const c = g.calm || 0; g.action.setEffectiveWeight(st.weights.g[i] * (1 - c)); cw += st.weights.g[i] * c; });
    calm.setEffectiveWeight(cw);
  }

  // The feet of two gaits must agree while one fades into the other, or the legs cross and slide for a moment. Where a foot lands in each
  // clip (same table as sfx.js): walk 0.26 / 0.8, run 0.1 / 0.565; the sprint is the same clip as the run, so it takes over its exact phase.
  const LAND = [[0.26, 0.8], [0.1, 0.565], [0.1, 0.565]];
  let lastG = -1, LAND_FOOT = [0.1, 0.565];
  function syncGait(gi) {
    if (gi === lastG) { if (gi && st.weights.g[3 - gi] > 0.01) gaits[3 - gi].action.time = gaits[gi].action.time; return; }
    const from = lastG; lastG = gi;
    // from standing: the first step starts with the feet together and one foot just lifting (the cycle used to start anywhere: a leg kicked out behind)
    if (from < 0) { if (st.weights.idle > 0.6) { gaits[0].action.time = 0.27 * gaits[0].action.getClip().duration; for (const g of gaits.slice(1)) g.action.time = 0.12 * g.action.getClip().duration; } return; }
    if ( st.weights.g[from] < 0.15 || st.weights.g[gi] > 0.3) return;
    const A = gaits[from].action, B = gaits[gi].action, [a0, a1] = LAND[from], [b0, b1] = LAND[gi];
    const ph = A.time / A.getClip().duration, u = ph >= a0 && ph < a1 ? (ph - a0) / (a1 - a0) : 1 + ((ph - a1 + 1) % 1) / (1 - a1 + a0);     // 0..1 left step, 1..2 right step
    const q = u < 1 ? b0 + u * (b1 - b0) : (b1 + (u - 1) * (1 - b1 + b0)) % 1;
    B.time = q * B.getClip().duration;
  }

  // where in the flight he is comes from the vertical speed: 0 = just left the ground, 0.5 = the top, 1 = as fast down as he went up
  const airK = { rise: 0, tuck: 1, leap: 0, reach: 0 };
  function airPoses(dt) {
    const S = THREE.MathUtils.smoothstep, p = (JUMP_V - st.vy) / (2 * JUMP_V), run = S(st.speed, 1.3, 2.4);
    const up = st.jumped ? 1 - S(p, 0.05, 0.38) : 0, down = S(p, 0.6, 0.95), mid = Math.max(0, 1 - up - down), k = 1 - Math.exp(-22 * dt);
    for (const [n, v] of [['rise', up * (1 - 0.45 * run)], ['tuck', mid * (1 - 0.62 * run)], ['leap', (mid * 0.62 + up * 0.45) * run], ['reach', down]]) airK[n] += (v - airK[n]) * k;
    const sum = airK.rise + airK.tuck + airK.leap + airK.reach || 1;
    const w = st.weights.air / sum;
    rise.setEffectiveWeight(w * airK.rise); air.setEffectiveWeight(w * airK.tuck); leap.setEffectiveWeight(w * airK.leap); reach.setEffectiveWeight(w * airK.reach);
  }

  // Standing arms hang by his side: the clips hold them out like a toy figure. Rotates the upper arms in (bigger arms less) and bends the
  // elbows a touch. w = share of standing / slow walking; running keeps its own arms exactly.
  const qa = new THREE.Quaternion(), axF = new THREE.Vector3(), axS = new THREE.Vector3();
  function hangArms(w) {
    if (w < 0.01) return;
    const L = muscles.level || {}, bulk = Math.max(L.shoulders || 0, L.back || 0, L.arms || 0);
    axF.set(Math.sin(yaw), 0, Math.cos(yaw)); axS.set(Math.cos(yaw), 0, -Math.sin(yaw));
    for (const [n, sg] of [['Left', 1], ['Right', -1]]) {
      rotateWorld(bones[n + 'Arm'], qa.setFromAxisAngle(axF, -sg * w * 0.16 * (1 - 0.75 * bulk)));
      rotateWorld(bones[n + 'ForeArm'], qa.setFromAxisAngle(axS, -w * 0.2));
      rotateWorld(bones[n + 'ForeArm'], qa.setFromAxisAngle(axF, -sg * w * 0.08));
    }
  }

  // Standing feet stay where they are. When he stops, each foot is still where the last stride put it; it then takes a small real step to the
  // standing pose, one foot at a time (before: both feet slid there). The same lock lets the hips sway over still feet.
  const plant = { on: 0, feet: legs.map(() => ({ x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0, t: -1, set: false })), last: legs.map(() => new THREE.Vector3()), sway: 0 };
  function plantFeet(dt, want) {
    plant.on = THREE.MathUtils.clamp(plant.on + (want ? dt / 0.05 : -dt / 0.12), 0, 1);
    const k = plant.on;
    if (k > 0) {
      const S = THREE.MathUtils.smoothstep, stepping = plant.feet.some(f => f.t >= 0);
      let busy = stepping;
      // weight shifting slowly from one leg to the other
      plant.sway += dt;
      const sw = (Math.sin(plant.sway * 0.62) + 0.35 * Math.sin(plant.sway * 1.43)) * 0.013 * k;
      const lift = plant.feet.reduce((a, f) => Math.max(a, f.t >= 0 ? Math.sin(Math.PI * f.t) : 0), 0);
      const hip = bones.Hips, p0 = hip.getWorldPosition(new THREE.Vector3());
      const feet = legs.map((L, i) => ({ p: L.foot.getWorldPosition(new THREE.Vector3()), q: L.foot.getWorldQuaternion(new THREE.Quaternion()), k: L.knee.getWorldPosition(new THREE.Vector3()) }));
      p0.x += Math.cos(yaw) * sw; p0.z -= Math.sin(yaw) * sw; p0.y -= Math.abs(sw) * 0.25 + 0.008 * k + 0.012 * lift;
      hip.position.copy(hip.parent.worldToLocal(p0));
      rotateWorld(bones.Spine, qa.setFromAxisAngle(axF.set(Math.sin(yaw), 0, Math.cos(yaw)), sw * 1.6));
      root.updateMatrixWorld(true);
      legs.forEach((L, i) => {
        const f = plant.feet[i], c = feet[i].p, gy = c.y;
        if (!f.set) { const l = plant.last[i]; f.set = true; f.x = l.x; f.y = Math.max(0, l.y - gy); f.z = l.z; f.t = -1; if (Math.hypot(f.x - c.x, f.z - c.z) > 0.6) { f.x = c.x; f.z = c.z; f.y = 0; } }
        let far = Math.hypot(f.x - c.x, f.z - c.z);
        if (far > 0.6) { f.x = c.x; f.z = c.z; f.y = 0; f.t = -1; far = 0; }      // he was moved (a station, a new house)
        if (f.t < 0 && ((f.y > 0.015) || (!busy && far > 0.035))) { f.fx = f.x; f.fy = f.y; f.fz = f.z; f.t = 0; busy = true; f.far = far; }
        if (f.t >= 0) {
          f.t += dt / (0.2 + 0.25 * Math.min(0.4, f.far));
          const u = S(Math.min(1, f.t), 0, 1);
          f.x = f.fx + (c.x - f.fx) * u; f.z = f.fz + (c.z - f.fz) * u; f.y = f.fy * (1 - u) + Math.sin(Math.PI * Math.min(1, f.t)) * (0.02 + 0.12 * Math.min(0.35, f.far));
          if (f.t >= 1) { f.t = -1; f.y = 0; }
        }
        pt.set(c.x + (f.x - c.x) * k, gy + f.y * k, c.z + (f.z - c.z) * k);
        pole.copy(feet[i].k); pole.x += Math.sin(yaw) * 0.15; pole.z += Math.cos(yaw) * 0.15;
        solveTwoBone(L.up, L.knee, L.foot, pt, pole);
        rotateWorld(L.foot, fq2.copy(feet[i].q).multiply(L.foot.getWorldQuaternion(new THREE.Quaternion()).invert()));
      });
      root.updateMatrixWorld(true);
    } else plant.feet.forEach(f => { f.set = false; f.t = -1; });
    legs.forEach((L, i) => L.foot.getWorldPosition(plant.last[i]));
  }

  // the foot that is in front when he lands running is the one the stride goes on from
  function touchDown() {
    if (st.speed < 1.2) return;
    const fwd = i => { legs[i].foot.getWorldPosition(pt); return (pt.x - root.position.x) * Math.sin(yaw) + (pt.z - root.position.z) * Math.cos(yaw); };
    const i = fwd(0) > fwd(1) ? 0 : 1, gi = st.speed >= gaits[2].min ? 2 : 1, a = gaits[gi].action;
    a.time = LAND_FOOT[i] * a.getClip().duration; gaits[3 - gi].action.time = a.time; lastG = gi;
  }

  function updateFree(dt, input, camYaw) {
    // camera-relative wish direction
    const f = (input.fwd ? 1 : 0) - (input.back ? 1 : 0);
    const r = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    wish.set(0, 0, 0);
    if (f || r) {
      const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
      // camera looks along -Z rotated by camYaw; forward on the ground = (-sin, 0, -cos)
      wish.set(-sin * f + cos * r, 0, -cos * f - sin * r).normalize();
    }
    // ---- water: deep enough = swim (no gravity, float at the surface, swim clips) ----
    // The depth is the real floor under him (the pool's slope and steps), not the water box's nominal floor. He swims where he cannot
    // stand (water above his shoulders) or when he pushes off in chest-deep water; he keeps swimming as long as he strokes and there is
    // room for the stroke; he stands up when he stops (no keys) where his feet reach the floor. Treading water over the slope put his
    // legs into the tiles.
    const wat = player.water?.(ch.feet);
    let swimNow = false;
    if (wat) {
      const depth = wat.surface - floorUnder(wat);
      const moving = wish.lengthSq() > 0;
      if (st.swimming) {
        stillT = moving ? 0 : stillT + dt;
        swimNow = depth > floatH.fwd + 0.1 && !(depth < standDepth && stillT > 0.6);
      } else swimNow = ch.feet.y < wat.surface - 0.5 && (depth > standDepth || (moving && (depth > 0.85 || (input.sprint && depth > floatH.fwd + 0.1))));   // Shift in waist-deep water = push off and swim
    }
    if (swimNow) { updateSwim(dt, wat, input); return; }
    if (st.swimming) { st.swimming = false; st.vy = 0; ch.setSnap(true); }
    let top = !wish.lengthSq() ? 0 : input.walk ? SPEED.walk : input.sprint ? SPEED.sprint : SPEED.run;
    if (wat && ch.feet.y < wat.surface) {             // wading: the water holds the legs back (waist deep: a fast walk at most)
      const k = THREE.MathUtils.smoothstep(wat.surface - ch.feet.y, 0.15, 0.7);
      top = top * (1 - k) + Math.min(top, 1.2) * k;
    }
    // accelerate towards wish * top
    tmp.copy(wish).multiplyScalar(top);
    const dv = tmp.sub(st.vel);
    // he pushes off in the direction he faces: with the back to the new direction he turns first and speeds up as he comes round
    const face = wish.lengthSq() ? wish.x * Math.sin(yaw) + wish.z * Math.cos(yaw) : 1, v0 = Math.hypot(st.vel.x, st.vel.z);
    const braking = v0 > 0.4 && wish.lengthSq() > 0 && st.vel.x * wish.x + st.vel.z * wish.z < -0.2 * v0;
    const turnFirst = st.grounded && !braking && v0 < 1.2 ? 0.45 + 0.55 * THREE.MathUtils.smoothstep(face, -0.6, 0.5) : 1;
    const maxDv = (braking ? 15 : tmp.lengthSq() > st.vel.lengthSq() ? ACCEL * turnFirst : DECEL) * dt;
    if (dv.length() > maxDv) dv.setLength(maxDv);
    st.vel.add(dv);
    if (!st.grounded) st.vel.multiplyScalar(1 - 0.5 * dt);   // a little air drag, still steerable

    // turn towards the movement (or keep facing)
    // while he brakes for a turn back he already swings round towards where he is going; the turn itself starts and ends softly
    if (st.vel.lengthSq() > 0.04 || wish.lengthSq()) {
      const toWish = wish.lengthSq() && (st.speed < 1.2 || braking);
      const want = toWish ? Math.atan2(wish.x, wish.z) : Math.atan2(st.vel.x, st.vel.z);
      let d = want - yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) > 2.9 && Math.abs(st.omega || 0) > 1) d = Math.sign(st.omega) * Math.abs(d);     // half way round: keep turning the same way
      const wantW = THREE.MathUtils.clamp(d * 14, -TURN_RATE * 1.15, TURN_RATE * 1.15), dW = 95 * dt;
      st.omega = (st.omega || 0) + THREE.MathUtils.clamp(wantW - (st.omega || 0), -dW, dW);
      const s1 = st.omega * dt; yaw += Math.sign(d) === Math.sign(s1) && Math.abs(s1) > Math.abs(d) ? d : s1;
    } else st.omega = 0;
    if (braking && v0 > 1.6 && st.grounded) life.brake(dt);

    // gravity + jump
    if (st.grounded) {
      st.vy = 0;                          // snap-to-ground keeps him down (a constant push made Rapier drop whole frames)
      if (input.jump) { input.jump = false; if (!st.wind) { st.wind = st.speed > 1.2 ? 0.035 : 0.1; life.crouch(st.speed > 1.2 ? 0.35 : 1); } }
      if (st.wind) { st.wind -= dt; if (st.wind <= 0) { st.wind = 0; st.vy = JUMP_V; st.grounded = false; st.jumped = true; life.pushOff(); } }     // the knees bend first
    } else { st.vy -= GRAVITY * dt; st.wind = 0; }

    const fall = st.vy, yaw0 = st.yaw0 ?? yaw; st.yaw0 = yaw;
    const res = ch.move(st.vel.x * dt, st.vy * dt, st.vel.z * dt);
    // blocked by a wall: drop the blocked part of the velocity (no running in place into it)
    let wallHit = false;
    for (let i = 0; i < ch.controller.numComputedCollisions(); i++) {
      const c = ch.controller.computedCollision(i);
      if (c && Math.abs(c.normal1.y) < 0.7) wallHit = true;
    }
    if (dt > 0 && wallHit) {
      const want = Math.hypot(st.vel.x, st.vel.z) * dt, got = Math.hypot(res.moved.x, res.moved.z);
      if (want > 1e-4 && got < want * 0.5) {
        const k = Math.max(got / want, 0.3);
        st.vel.x = res.moved.x / dt * 0.5 + st.vel.x * 0.5 * k; st.vel.z = res.moved.z / dt * 0.5 + st.vel.z * 0.5 * k;
      }
    }
    // Rapier's snap-to-ground sometimes pulls the capsule THROUGH the floor by up to one step height (22 Dec: sprinting on flat ground, he
    // sank to his knees for a second). The feet are never below the surface under their middle: put him back on it.
    if (res.grounded && st.vy <= 0) {
      const t = phys.castRay(pa.set(ch.feet.x, ch.feet.y + 0.6, ch.feet.z), DOWN, 0.57, ch.collider);
      if (t != null && t > 0.2) ch.teleport(ch.feet.x, ch.feet.y + 0.6 - t + 0.012, ch.feet.z);
    }
    const wasGrounded = st.grounded;
    st.grounded = res.grounded && st.vy <= 0;
    if (!st.grounded && wasGrounded && st.vy < 0) st.vy = 0;     // walked off an edge: start falling from 0
    if (st.vy > 0 && res.moved.y < st.vy * dt * 0.5) st.vy = 0;   // head bump
    st.airT = st.grounded ? 0 : (st.airT || 0) + dt;
    if (st.grounded) { if (!wasGrounded && fall < -1.2) { life.land(-fall, st.speed); touchDown(); } st.jumped = false; }

    root.position.copy(ch.feet);
    root.rotation.set(0, yaw, 0);
    st.speed = Math.hypot(st.vel.x, st.vel.z);

    // gait weights + time scale so the feet match the ground speed
    const w = { idle: 0, air: 0, g: gaits.map(() => 0) };
    if (!st.grounded && (st.jumped || st.airT > 0.12)) w.air = 1;        // the whole flight (airPoses picks the pose)
    else if (st.speed < 0.15) { w.idle = 1; lastG = -1; }
    else {
      let gi = 0;
      for (let i = 0; i < gaits.length; i++) if (st.speed >= gaits[i].min) gi = i;
      w.g[gi] = 1;
      const g = gaits[gi];
      g.action.timeScale = THREE.MathUtils.clamp(st.speed / g.native, g.tsMin, g.tsMax);
      syncGait(gi);
      if (st.speed < 0.5) { w.g[gi] = st.speed / 0.5; w.idle = 1 - w.g[gi]; }
    }
    const acc = dt > 0 ? (st.speed - (st.speed0 ?? st.speed)) / dt : 0; st.speed0 = st.speed;
    life.update(dt, { speed: st.speed, acc, turn: dt > 0 ? Math.atan2(Math.sin(yaw - yaw0), Math.cos(yaw - yaw0)) / dt : 0, still: w.idle === 1 && !wish.lengthSq(), grounded: st.grounded, top: SPEED.sprint });
    blendTo(w, dt, w.air ? 14 : st.weights.air > 0.3 ? 12 : 8);
    mixerPose(dt);
    const stand = st.weights.idle + 0.55 * st.weights.g[0], hang = stand * (1 - life.emoteWeight);
    muscles.spreadArms(1 - 0.55 * hang);
    hangArms(hang);
    // relaxed hands: the clips leave the hand flat with the fingers spread like a fork; a kid walking or running holds them half
    // closed (more closed the faster he runs). Same finger curl as holding a bar, just weaker.
    relax += (THREE.MathUtils.lerp(0.35, 0.75, THREE.MathUtils.smoothstep(st.speed, 0.5, 2.6)) - relax) * (1 - Math.exp(-6 * dt));
    applyGrip(player, Math.max(relax, life.fist));
    life.pose(dt, yaw, camYaw);
    footToGround(dt, st.grounded, life.sink);
    const flat = fx.g[0] === ch.feet.y && fx.g[1] === ch.feet.y && Math.abs(fx.shift) < 0.004;
    plantFeet(dt, life.on && st.grounded && flat && !wat && st.speed < 0.3 && !wish.lengthSq() && life.emoteWeight === 0 && life.sink < 0.03);
  }

  const ROPE_CLEAR = 0.5;                  // a swimmer's middle stays this far from a lane rope (arms reach out in the stroke)
  // the real floor under him: a ray down from the surface (slopes and steps), never above the water box's own floor
  const floorUnder = (w) => {
    const t = phys.castRay({ x: ch.feet.x, y: w.surface - 0.01, z: ch.feet.z }, DOWN, 3, ch.collider);
    return t == null ? w.floor : Math.max(w.floor, w.surface - 0.01 - t);
  };
  // standing with the water just under his shoulders (the neck height of the treading pose, less a hand)
  const standDepth = floatH.idle - 0.1;
  let stillT = 0;
  // The capsule keeps only his middle off a wall, but the swimming body is long: head and hands reach 0.8 m ahead, the legs as far
  // behind, the arms half a metre to the side (measured on the clips). Rays just under the surface push him back so the whole body
  // stays in the water (swimming into a wall put his chest on the deck).
  const wallRays = [[0, 1, 0.32, 0.5], [0, -1, 0.12, 0.7], [1, 0, 0.6, 0], [-1, 0, 0.6, 0], [0.71, 0.71, 0.5, 0.2], [-0.71, 0.71, 0.5, 0.2]];   // [side, fwd, reach still, + reach stroking]
  const RAY = new THREE.Vector3();
  function keepInWater(w, m, dt) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    let px = 0, pz = 0;
    for (const [s, f, r0, r1] of wallRays) {
      const dx = f * fx + s * fz, dz = f * fz - s * fx, r = r0 + r1 * m;
      const t = phys.castRay({ x: ch.feet.x, y: w.surface - 0.08, z: ch.feet.z }, RAY.set(dx, 0, dz), r, ch.collider);
      if (t != null) { px -= dx * (r - t); pz -= dz * (r - t); }
    }
    const L = Math.hypot(px, pz);
    if (L < 1e-4) return false;
    const k = Math.min(1, 10 * dt);
    ch.move(px * k, 0, pz * k);
    const nx = px / L, nz = pz / L, into = st.vel.x * nx + st.vel.z * nz;
    if (into < 0) { st.vel.x -= into * nx; st.vel.z -= into * nz; }   // no swimming on into the wall
    return true;
  }
  function updateSwim(dt, w, input) {
    if (!st.swimming) ch.setSnap(false);
    st.swimming = true;
    const top = !wish.lengthSq() ? 0 : input.sprint ? 1.9 : 1.3;
    tmp.copy(wish).multiplyScalar(top);
    st.vel.lerp(tmp, 1 - Math.exp(-2.5 * dt));               // water: slow to speed up and to stop
    if (st.vel.lengthSq() > 0.02) {
      const want = Math.atan2(st.vel.x, st.vel.z);
      let d = want - yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      yaw += Math.sign(d) * Math.min(Math.abs(d), 4 * dt);
    }
    const speed = Math.hypot(st.vel.x, st.vel.z);
    const m = THREE.MathUtils.smoothstep(speed, 0.15, 0.6);
    // float at the surface, but never lower than the floor allows (treading water dangles the toes 4 cm below the middle)
    const targetY = Math.max(w.surface - (floatH.fwd * m + floatH.idle * (1 - m)), floorUnder(w) + 0.03 + 0.06 * (1 - m));
    const dy = (targetY - ch.feet.y) * Math.min(1, (targetY > ch.feet.y ? 8 : 4) * dt);     // up quickly off the floor, down gently
    st.swimTarget = targetY; st.floatH = floatH; st.waterY = w.surface;
    const before = ch.feet.clone();
    ch.move(st.vel.x * dt, dy, st.vel.z * dt);
    st.swum += Math.hypot(ch.feet.x - before.x, ch.feet.z - before.z);
    // lane ropes (big pool): nobody swims along inside a rope - he drifts off it to his own side. Swimming ACROSS a rope (to change
    // lanes) still works, like ducking under it.
    const R = w.ropes;
    if (R) {
      const az = R.axis === 'z', lat = az ? ch.feet.x : ch.feet.z;
      const vAlong = Math.abs(az ? st.vel.z : st.vel.x), vAcross = Math.abs(az ? st.vel.x : st.vel.z);
      const crossing = speed > 0.2 && vAcross > 0.7 * vAlong;
      for (const r of R.at) {
        const d = lat - r;
        if (crossing || Math.abs(d) >= ROPE_CLEAR) continue;
        const push = ((d === 0 ? 1 : Math.sign(d)) * ROPE_CLEAR - d) * Math.min(1, 6 * dt);
        ch.move(az ? push : 0, 0, az ? 0 : push);
        if (az) st.vel.x *= 0.5; else st.vel.z *= 0.5;
      }
    }
    st.atWall = keepInWater(w, m, dt);
    st.vy = 0; st.grounded = false; st.speed = speed;
    footReset();
    root.position.copy(ch.feet); root.rotation.set(0, yaw, 0);
    swimF.timeScale = THREE.MathUtils.clamp(speed / 1.3, 0.5, 1.4);
    blendTo({ idle: 0, air: 0, g: gaits.map(() => 0), sf: m, si: 1 - m }, dt, 5);
    mixerPose(dt);
  }

  const player = {
    life, root, model, scaler, bones, mixer, clips, muscles, outfit, ch, st, gaits, mixerPose, floatH,
    get yaw() { return yaw; },
    set yaw(v) { yaw = v; root.rotation.set(0, v, 0); },   // set all three: a quaternion copy can leave x/z at ±π (= facing flipped)
    // exercises: take the body over. fn(dt) poses the skeleton itself (mixer stays paused).
    lock(fn) {
      st.mode = 'locked'; st.lockedUpdate = fn; st.vel.set(0, 0, 0); footReset();
      for (const a of [idle, idleA, air, rise, leap, reach, calm, swimF, swimI, ...gaits.map(g => g.action)]) a.setEffectiveWeight(0);
      st.weights = { idle: 0, air: 0, g: gaits.map(() => 0), sf: 0, si: 0 };
    },
    stepTop: null,                        // fn(x, z, yRamp) -> visible tread top | null  (set by the game from the house)
    stairFeet: fx,                        // { on } switch + the last ground heights, for tests
    water: null,                          // fn(feetPos) -> { surface, floor } | null  (set by the game from the house)
    unlock(feetPos, newYaw) {
      st.mode = 'free'; st.lockedUpdate = null; st.swimming = false; st.vy = 0; ch.setSnap(true); footReset();
      if (feetPos) ch.teleport(feetPos.x, feetPos.y, feetPos.z);
      if (newYaw !== undefined) player.yaw = newYaw;
      root.position.copy(ch.feet);
      model.position.set(0, 0, 0); model.quaternion.identity();
      idleA.setEffectiveWeight(0); idleA.paused = false; idle.setEffectiveWeight(1); st.weights.idle = 1; st.omega = 0; st.wind = 0;
    },
    update(dt, input, camYaw) {
      if (st.mode === 'locked') { st.lockedUpdate?.(dt); return; }
      updateFree(dt, input, camYaw);
    },
    // world position of a bone (for props, camera targets)
    bonePos(name, out = new THREE.Vector3()) { return bones[name].getWorldPosition(out); },
  };
  return player;
}

// The face must move with the head only. The auto-rig left about 20% neck/shoulder weight on the face, so the cheeks
// and mouth stretched up to 3 cm whenever the head turned against the neck (walking, pull-up) = a crooked face.
// From the jaw up: 100% Head. The neck in between blends Neck -> Head by height. Shoulder tops (wider than the neck) stay.
function rigidHead(model) {
  model.traverse(o => {
    if (!o.isSkinnedMesh) return;
    const sk = o.skeleton, names = sk.bones.map(b => b.name);
    const hi = names.indexOf('mixamorigHead'), ni = names.indexOf('mixamorigNeck');
    if (hi < 0 || ni < 0) return;
    const joint = k => new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[k].clone().invert());
    const H = joint(hi), N = joint(ni);
    // measured on v6: shoulder-weighted skin reaches y 1.52 at 15-25 cm from the neck; the head (big, a kid's) is wider than 13 cm
    const y0 = N.y + 0.3 * (H.y - N.y), y1 = H.y - 0.06;
    const pos = o.geometry.attributes.position, si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.bindMatrix);
      if (v.y < y0 || (v.y < y1 && Math.hypot(v.x - H.x, v.z - H.z) > 0.15)) continue;
      const t = THREE.MathUtils.smoothstep(v.y, y0, y1);
      si.setXYZW(i, hi, ni, 0, 0); sw.setXYZW(i, t, 1 - t, 0, 0);
    }
    si.needsUpdate = sw.needsUpdate = true;
  });
}
