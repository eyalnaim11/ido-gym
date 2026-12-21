// Treadmill (cardio) and the yard pull-up bar.
// Treadmill: W/S (or the mouse) set the belt speed; Ido runs in place with the walk/jog clips timed
// to the belt. Pull-up: no mocap exists, so the body comes from the Ledge_Hang clip, the hands are
// locked to the bar with two-bone IK, and the mouse lifts the body.
import * as THREE from 'three';
import { createMachine } from './machines.js';
import { applyGrip, countReps } from './exercise.js';
import { createRival, createPoseKid, preloadKids } from './rival.js';
import { shoulderAssist } from './exercise.js';

// ================= treadmill =================
const ZONE = [2.2, 3.4];         // m/s: the "jog" band the kid aims for
const SET_SECONDS = 25;           // time in the zone for one cardio set
const MAX_SPEED = 4.2;

// Lowest point of both shoes in world space: every foot skin vertex in the lowest 6 cm (bind pose), skinned on the CPU.
function soleProbe(player) {
  let sm = null; player.model.traverse(o => { if (o.isSkinnedMesh && (!sm || o.geometry.attributes.position.count > sm.geometry.attributes.position.count)) sm = o; });
  if (!sm) return () => player.root.position.y;
  const names = sm.skeleton.bones.map(b => b.name), pos = sm.geometry.attributes.position, si = sm.geometry.attributes.skinIndex, sw = sm.geometry.attributes.skinWeight;
  const v = new THREE.Vector3(), cand = { L: [], R: [] };
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(sm.bindMatrix); if (v.y > 0.06) continue;
    let b = '', bw = 0; for (let j = 0; j < 4; j++) { const w = sw.getComponent(i, j); if (w > bw) { bw = w; b = names[si.getComponent(i, j)]; } }
    const side = /Left(Foot|Toe)/.test(b) ? 'L' : /Right(Foot|Toe)/.test(b) ? 'R' : null; if (side) cand[side].push([v.y, i]);
  }
  const idx = [...cand.L, ...cand.R].map(c => c[1]);      // the whole lower shoe (a pointed toe at push-off is lower than the flat sole)
  const a = new THREE.Vector3();
  return () => { let m = Infinity; for (const i of idx) { sm.getVertexPosition(i, a); sm.localToWorld(a); if (a.y < m) m = a.y; } return m; };
}

export function createCardio({ player, phys, scene, slot }) {
  const machine = createMachine('treadmill', {}, slot, phys);
  scene.add(machine.group);
  const local = (x, y, z) => machine.group.localToWorld(new THREE.Vector3(x, y, z));
  const station = {
    kind: 'cardio', type: 'treadmill', name: 'הליכון', machine, slot,
    def: null,
    gains: { legs: 0.7, abs: 0.5 },
    usePoint: local(0, 0, machine.centre.z - machine.footprint[1] / 2 - 0.55),
    shot: { pos: local(1.7, 1.3, 0.2), look: local(0, 0.9, 0.05) },
    start({ coach, hud, onRep, onSet }) {
      const gaits = player.gaits;
      let speed = 0, inZone = 0, chunk = 0;
      const st = { time: 0, speed: 0 };
      const deckTop = local(0, machine.deckY, 0).y, sole = soleProbe(player);
      let lift = 0;
      player.lock(dt => {
        // Walk below 1.6 m/s, Jog above; weights + time scale so the feet match the belt
        const jog = THREE.MathUtils.smoothstep(speed, 1.3, 1.9);
        const moving = THREE.MathUtils.smoothstep(speed, 0.05, 0.4);
        gaits[0].action.setEffectiveWeight(moving * (1 - jog));
        gaits[1].action.setEffectiveWeight(moving * jog);
        gaits[2].action.setEffectiveWeight(0);
        gaits[0].action.timeScale = THREE.MathUtils.clamp(speed / gaits[0].native, 0.5, 2.4);
        gaits[1].action.timeScale = THREE.MathUtils.clamp(speed / gaits[1].native, 0.6, 1.3);
        player.clips.Idle_A && player.mixer.existingAction(player.clips.Idle_A)?.setEffectiveWeight(1 - moving);
        player.mixerPose(dt);
        player.muscles.spreadArms(1);
        machine.scroll(speed, dt);
        // the walk clip's hips do not bob with the steps (the sole went 2.6 cm into the belt): while walking the lower
        // sole is put on the belt every frame; jogging has flight phases, so there it is only kept from sinking
        player.root.position.y = deckTop + 0.005; player.root.updateMatrixWorld(true);
        const gap = sole() - deckTop, walkW = moving * (1 - jog);
        const want = walkW * -gap + (1 - walkW) * Math.max(0, -gap);
        lift = want > lift ? want : lift + (want - lift) * Math.min(1, dt * 30);   // up at once (never into the belt), down smoothly
        player.root.position.y = deckTop + 0.005 + lift; player.root.updateMatrixWorld(true);
      });
      player.root.position.copy(local(0, machine.deckY + 0.005, machine.centre.z - 0.2));
      player.yaw = machine.group.rotation.y;
      hud.cardio(true, { kmh: 0, lo: ZONE[0] / MAX_SPEED, hi: ZONE[1] / MAX_SPEED, cur: 0, prog: 0, inZone: false });
      return {
        st,
        update(dt, dy, keys) {
          st.time += dt;
          const acc = ((keys.fwd ? 1 : 0) - (keys.back ? 1 : 0)) * 1.4 - dy * 0.02;
          speed = THREE.MathUtils.clamp(speed + acc * dt, 0, MAX_SPEED);
          st.speed = speed;
          const ok = speed >= ZONE[0] && speed <= ZONE[1];
          if (ok) { inZone += dt; chunk += dt; }
          if (chunk >= 5) { chunk -= 5; onRep?.('perfect'); }
          if (inZone >= SET_SECONDS) { inZone = 0; coach?.say('set_done'); onSet?.(st); }
          hud.cardio(true, { kmh: speed * 3.6, lo: ZONE[0] / MAX_SPEED, hi: ZONE[1] / MAX_SPEED, cur: speed / MAX_SPEED, prog: inZone / SET_SECONDS, inZone: ok });
        },
        stop() { machine.scroll(0, 0); hud.cardio(false); },
      };
    },
  };
  return station;
}

// ================= pull-up =================
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _wq = new THREE.Quaternion();

export function rotateWorld(bone, qDelta) {
  bone.getWorldQuaternion(_wq);
  bone.parent.getWorldQuaternion(_q2);
  bone.quaternion.copy(_q2.invert().multiply(qDelta.clone().multiply(_wq)));
  bone.updateMatrixWorld(true);
}
// Two-bone IK: upper (shoulder joint) -> lower (elbow) -> end (wrist) reaches target, elbow towards pole.
export function solveTwoBone(upper, lower, end, target, pole) {
  upper.getWorldPosition(_a); lower.getWorldPosition(_b); end.getWorldPosition(_c);
  const l1 = _a.distanceTo(_b), l2 = _b.distanceTo(_c);
  const d = THREE.MathUtils.clamp(_t.copy(target).sub(_a).length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  // 1) elbow angle
  const cur = _b.clone().sub(_a).angleTo(_c.clone().sub(_b));               // 0 = straight
  const want = Math.PI - Math.acos(THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
  let axis = new THREE.Vector3().crossVectors(_b.clone().sub(_a), _c.clone().sub(_b));
  if (axis.lengthSq() < 1e-8) axis.crossVectors(_b.clone().sub(_a), pole.clone().sub(_a));
  axis.normalize();
  rotateWorld(lower, _q.setFromAxisAngle(axis, want - cur));
  // 2) aim the chain at the target
  end.getWorldPosition(_c);
  rotateWorld(upper, _q.setFromUnitVectors(_c.clone().sub(_a).normalize(), _t.copy(target).sub(_a).normalize()));
  // 3) swing the elbow towards the pole around the shoulder->target line
  lower.getWorldPosition(_b);
  const n = _t.copy(target).sub(_a).normalize();
  const pb = _b.clone().sub(_a); pb.addScaledVector(n, -pb.dot(n));
  const pp = pole.clone().sub(_a); pp.addScaledVector(n, -pp.dot(n));
  if (pb.lengthSq() > 1e-8 && pp.lengthSq() > 1e-8) {
    let ang = pb.angleTo(pp);
    if (new THREE.Vector3().crossVectors(pb, pp).dot(n) < 0) ang = -ang;
    rotateWorld(upper, _q.setFromAxisAngle(n, ang));
  }
}

// The hang pose measured once per body: hands and lowest foot relative to the root (Ido at creation, a rival kid when he steps up)
function measureHang(root, bones, setPose) {
  setPose(); root.updateMatrixWorld(true);
  const loc = n => root.worldToLocal(bones[n].getWorldPosition(new THREE.Vector3()));
  const hl = loc('LeftHandMiddle1'), hr = loc('RightHandMiddle1');
  // the IK moves the wrist; the knuckles sit this far from it (so the fingers end up over the bar)
  const wristOff = { Left: loc('LeftHand').sub(hl), Right: loc('RightHand').sub(hr) };
  // the toe tips hang lowest (feet point down when hanging): without them the bar left the toes 3 cm over the grass = looked like standing
  const tips = ['LeftToe_End', 'RightToe_End'].filter(n => bones[n]).map(n => loc(n).y);
  const footMin = Math.min(loc('LeftToeBase').y, loc('RightToeBase').y, loc('LeftFoot').y - 0.05, loc('RightFoot').y - 0.05, ...tips);
  return { wristOff, footMin, handY: (hl.y + hr.y) / 2, handZ: (hl.z + hr.z) / 2, gripX: Math.max(0.2, (Math.abs(hl.x) + Math.abs(hr.x)) / 2) };
}

// Pull-up contest against a rival kid (R on the bar). There is one bar, so they take turns like real kids: he goes first and does as
// many full pull-ups as he can in 20 seconds (more with every contest you win, slower as he tires, then a last one that fails), and you
// get 20 seconds to beat him. Only full, controlled reps count (too fast = swinging, does not count).
const TURN = 20;
function kidSchedule(N) {
  const g = 0.06, b = THREE.MathUtils.clamp((TURN - 2) / (N + g * N * (N - 1) / 2), 1.0, 2.0);
  const keys = [[0, 0]]; let t = 0.4;
  for (let k = 0; k < N; k++) {
    const d = b * (1 + g * k);
    keys.push([t, 0], [t + 0.42 * d, 1], [t + 0.52 * d, 1], [t + 0.9 * d, 0]); t += d;
    if (t > TURN - 0.3) break;
  }
  let end = t;
  if (t + 3.5 < TURN) {                                // one more that he cannot finish: half way, shaking, then down and off
    keys.push([t + 0.2, 0], [t + 1.6, 0.55], [t + 2.3, 0.5], [t + 3.5, 0]); end = t + 4.0;
  } else end = Math.min(TURN, t + 0.4);
  return { keys, end };
}
function scheduleP(sch, t) {
  const k = sch.keys;
  for (let i = 1; i < k.length; i++) if (t < k[i][0]) {
    const [t0, p0] = k[i - 1], [t1, p1] = k[i], u = THREE.MathUtils.smoothstep(t, t0, t1);
    const shake = p1 === 0.5 && p0 === 0.55 ? 0.02 * Math.sin(t * 40) : 0;
    return p0 + (p1 - p0) * u + shake;
  }
  return 0;
}

export async function createPullup({ player, phys, scene, slot }) {
  const def = { name: 'מתח', reps: 5, mouse: -1, effortTo: 1, gains: { back: 1, arms: 0.6, shoulders: 0.3 },
    hint: { out: 'משכו למעלה!', back: 'רדו לאט' } };
  const clip = player.clips.Ledge_Hang;
  const mixer = player.mixer, a = mixer.clipAction(clip);
  const others = mixer._actions.filter(x => x !== a).map(x => [x, x.getEffectiveWeight()]);
  others.forEach(([x]) => x.setEffectiveWeight(0));
  a.reset().play(); a.paused = true;
  // through mixerPose (not mixer.update): the mixer only writes a bone when its value changed, so a pose written behind the
  // player's pose cache is lost on the next frame and the IK starts from a stale pose (shoulders down = hands 9-14 cm under the bar)
  const meas = measureHang(player.root, player.bones, () => { a.time = clip.duration * 0.3; a.setEffectiveWeight(1); player.mixerPose(0); });
  others.forEach(([x, w]) => x.setEffectiveWeight(w)); a.stop();
  const barY = meas.handY - meas.footMin + 0.1;              // feet 10 cm off the grass when hanging
  const machine = createMachine('pullup', { barY }, slot, phys);
  scene.add(machine.group);
  const local = (x, y, z) => machine.group.localToWorld(new THREE.Vector3(x, y, z));
  const PULL_H = 0.43, LEAN_BACK = 0.12;          // 0.36 left the bar across his mouth: a full rep ends with the chin over it
  const tl = new THREE.Vector3(), tr = new THREE.Vector3(), pl = new THREE.Vector3(), pr = new THREE.Vector3();
  const kl = new THREE.Vector3(), kr = new THREE.Vector3(), hw = new THREE.Vector3(), hm = new THREE.Vector3(), hq = new THREE.Quaternion();
  const aimHand = (hand, mid, target) => {
    hand.getWorldPosition(hw); mid.getWorldPosition(hm);
    rotateWorld(hand, hq.setFromUnitVectors(hm.sub(hw).normalize(), target.sub(hw).normalize()));
  };
  // a rival kid's hand is one rigid piece with fingers that bend round a circle (rival.js 'hold'): turn it so the circle's centre sits on
  // the bar axis and the palm faces the front (overhand: the fingers come over the top of the bar towards the front, like Ido's).
  // A big roll is shared with the forearm (it turns about its own line), so the wrist skin does not twist like a sweet wrapper.
  const ax = new THREE.Vector3(), hn = new THREE.Vector3(), hf = new THREE.Vector3(), hc = new THREE.Vector3(), he = new THREE.Vector3();
  const fwdW = local(0, 0, 1).sub(local(0, 0, 0)), underW = local(0, -1, -0.3).sub(local(0, 0, 0)).normalize();
  function holdBar(k, side, bar) {
    const hand = k.bones[side + 'Hand'], fore = k.bones[side + 'ForeArm'], H = k.hold[side];
    const roll = () => {
      hand.updateMatrixWorld(true); hand.getWorldPosition(hw);
      hm.copy(H.C).applyMatrix4(hand.matrixWorld); ax.copy(bar).sub(hw).normalize();
      rotateWorld(hand, hq.setFromUnitVectors(hm.sub(hw).normalize(), ax));
      hn.copy(H.n).transformDirection(hand.matrixWorld); hn.addScaledVector(ax, -hn.dot(ax));
      hf.copy(fwdW).addScaledVector(ax, -fwdW.dot(ax));
      if (hn.lengthSq() < 1e-8 || hf.lengthSq() < 1e-8) return 0;
      hn.normalize(); hf.normalize();
      const ang = Math.acos(THREE.MathUtils.clamp(hn.dot(hf), -1, 1));
      return hc.crossVectors(hn, hf).dot(ax) < 0 ? -ang : ang;
    };
    const ang = roll();
    if (Math.abs(ang) > 0.3) { fore.getWorldPosition(he); hand.getWorldPosition(hw); rotateWorld(fore, hq.setFromAxisAngle(hc.copy(hw).sub(he).normalize(), 0.6 * ang)); }
    const rest = roll();
    rotateWorld(hand, hq.setFromAxisAngle(ax, rest));
    return ang;
  }
  // body k = { root, bones } hanging from the bar, lifted by p (0 = arms straight, 1 = chin over the bar)
  function hangPose(k, m, p) {
    const e = THREE.MathUtils.smoothstep(p, 0, 1);
    k.root.position.copy(local(0, barY - m.handY - 0.01 + e * PULL_H, -m.handZ - e * LEAN_BACK));
    k.root.rotation.set(0, machine.group.rotation.y, 0);
    k.root.updateMatrixWorld(true);
    // knees come up a little as he pulls (real kids do)
    for (const s of ['Left', 'Right']) k.bones[s + 'UpLeg'].rotateX(-0.25 * e);
    k.root.updateMatrixWorld(true);
    if (m.reach) {                                         // a rival kid: his wrist under the bar by the reach to his curled fingers
      tl.copy(local(m.gripX, barY, 0)).addScaledVector(underW, m.reach);
      tr.copy(local(-m.gripX, barY, 0)).addScaledVector(underW, m.reach);
    } else {
      tl.copy(local(m.gripX + m.wristOff.Left.x, barY - 0.012 + m.wristOff.Left.y, m.wristOff.Left.z * 0.5));
      tr.copy(local(-m.gripX + m.wristOff.Right.x, barY - 0.012 + m.wristOff.Right.y, m.wristOff.Right.z * 0.5));
    }
    // elbows point down/out/forward
    k.bones.LeftArm.getWorldPosition(pl); pl.add(local(0.5, -0.5, 0.25).sub(machine.group.position));
    k.bones.RightArm.getWorldPosition(pr); pr.add(local(-0.5, -0.5, 0.25).sub(machine.group.position));
    for (let i = 0; i < 2; i++) {
      solveTwoBone(k.bones.LeftArm, k.bones.LeftForeArm, k.bones.LeftHand, tl, pl);
      solveTwoBone(k.bones.RightArm, k.bones.RightForeArm, k.bones.RightHand, tr, pr);
    }
    // the hand turns with the forearm, so at the top of a rep the knuckles swung off the bar (a rival kid's long hand ended
    // 9 cm under it, floating at his chest): bend the wrist so the knuckles go back onto the bar
    if (m.reach) {
      k.rolls = [holdBar(k, 'Left', kl.copy(local(m.gripX, barY, 0))), holdBar(k, 'Right', kr.copy(local(-m.gripX, barY, 0)))];
      k.hands('hold');
    } else {
      aimHand(k.bones.LeftHand, k.bones.LeftHandMiddle1, kl.copy(local(m.gripX, barY - 0.012, 0)));
      aimHand(k.bones.RightHand, k.bones.RightHandMiddle1, kr.copy(local(-m.gripX, barY - 0.012, 0)));
      applyGrip(k, 1);
    }
    k.root.updateMatrixWorld(true);
  }
  // waiting his turn: standing beside the bar on the side away from the camera, facing the bar
  function standSpot(camera) {
    const cx = camera ? machine.group.worldToLocal(camera.position.clone()).x : 1;
    const side = cx > 0 ? -1 : 1;
    for (const [x, z] of [[0.95 * side, 0.85], [0.6 * side, 1.35], [-0.95 * side, 0.85], [0, 1.6]]) {
      const pos = local(x, 0, z);
      if (phys.isFree(pos, 0.2, 0.45, player.ch.collider)) return pos;
    }
    return local(0, 0, 1.6);
  }
  const facing = (pos) => { const c = local(0, 0, 0.2); return Math.atan2(c.x - pos.x, c.z - pos.z); };

  return {
    kind: 'pullup', type: 'pullup', name: 'מתח', machine, slot, def,
    usePoint: local(0, 0, 0.75),
    shot: { pos: local(1.4, barY - 0.35, 1.6), look: local(0, barY - 0.45, 0) },
    start({ coach, hud, onRep, onSet, race, fade, camera }) {
      preloadKids();                                   // the contest kid is ready when R is pressed
      let p = 0;
      const st = { p: 0, phase: 'out', reps: 0, set: 1, phaseStart: 0, lastMove: 0, time: 0 };
      const act = mixer.clipAction(clip), idleA = mixer.clipAction(player.clips.Idle_A);
      act.reset().play(); act.paused = true; act.time = clip.duration * 0.3;
      let idoMode = 'hang', standAt = null;
      player.lock(dt => {
        if (idoMode === 'stand') {                       // waiting his turn beside the bar
          act.setEffectiveWeight(0); idleA.setEffectiveWeight(1); idleA.paused = false;
          player.mixerPose(dt);
          player.root.position.copy(standAt); player.root.updateMatrixWorld(true);
          player.muscles.spreadArms(1); applyGrip(player, 0.35);
          return;
        }
        idleA.setEffectiveWeight(0); act.setEffectiveWeight(1); player.mixerPose(0);
        hangPose(player, meas, p);
      });
      player.yaw = machine.group.rotation.y;
      hud.exercise(true, def);
      hud.toast('R = תחרות מתח נגד ילד', 'good');
      const quiet = () => cs && cs.phase !== 'done';
      const say = k => { if (!quiet()) coach?.say(k); };

      // ---- the contest ----
      let cs = null, rKey = false, busyFade = false;
      const swap = (fn) => { busyFade = true; const r = fade ? fade(fn) : (fn(), null); Promise.resolve(r).then(() => { busyFade = false; }); };
      const dropKid = () => { cs?.kid?.hide(); };
      function startContest() {
        dropKid();
        const w = race?.wins?.() || 0;
        const N = Math.min(14, 4 + w);
        const kid = createPoseKid({ player, scene, index: w + 1 });
        kid.root.visible = false;                        // shown behind the fade (not on the bar next to Ido for a moment)
        const ka = kid.act('Ledge_Hang'); ka.paused = true;
        const km = measureHang(kid.root, kid.bones, () => { kid.only('Ledge_Hang'); ka.time = clip.duration * 0.3; kid.pose(0); });   // pose(): keeps his cache in step (see measureHang above)
        if (kid.hold) {                                  // his hand holds round its fingers' circle: the arm reaches the wrist, not a knuckle
          km.reach = (kid.hold.Left.reach + kid.hold.Right.reach) / 2;
          km.handY = km.handY + (km.wristOff.Left.y + km.wristOff.Right.y) / 2 + 0.92 * km.reach;
        }
        kid.mode = 'hang'; kid.p = 0; kid.meas = km;
        cs = { phase: 'kid', t: -1.5, N, kid, sch: kidSchedule(N), kidCount: 0, kidUp: false, idoCount: 0, left: 0 };
        swap(() => {
          standAt = standSpot(camera); idoMode = 'stand'; player.yaw = facing(standAt); p = 0; st.p = 0; st.phase = 'out';
          hangPose(kid, km, 0); kid.root.visible = true;
          hud.exercise(false);
        });
        hud.toast(`תחרות מתח נגד ${kid.name}!`, 'big'); coach?.say('start_pull');
        setTimeout(() => hud.toast(`תור של ${kid.name} · ${'⁦' + TURN + '⁩'} שניות`, 'good'), 900);
      }
      function endContest(result) {
        cs.phase = 'done';
        race?.finish?.(result, cs.kid.name);
        hud.toast(result === 'win' ? `ניצחת את ${cs.kid.name} במתח!` : result === 'tie' ? 'תיקו!' : `${cs.kid.name} ניצח · עוד פעם?`, result === 'win' ? 'big' : 'good');
        coach?.say(result === 'win' ? 'win' : result === 'tie' ? 'tie' : 'lose');
        hud.cardio(false); hud.exercise(true, def);
      }
      function cancelContest(msg) {
        if (!cs) return;
        const back = idoMode === 'stand';
        dropKid(); cs = null; hud.cardio(false);
        if (back) swap(() => { idoMode = 'hang'; player.yaw = machine.group.rotation.y; p = 0; hud.exercise(true, def); });
        else hud.exercise(true, def);
        if (msg) hud.toast(msg, 'good');
      }
      function kidUpdate(dt) {
        const k = cs.kid;
        if (k.mode === 'hang') { k.only('Ledge_Hang').paused = true; k.pose(0); hangPose(k, k.meas, k.p); }
        else { const ia = k.only('Idle_A'); ia.paused = false; k.pose(dt); k.root.position.copy(k.standAt); k.root.rotation.set(0, facing(k.standAt), 0);
          k.root.updateMatrixWorld(true); if (k.hold) k.hands('relax'); else applyGrip(k, 0.35); }
      }
      const panel = (title, left, prog, help) => hud.cardio(true, { kmh: Math.max(0, Math.ceil(left)), unit: 'שניות', title, lo: 0, hi: 0, cur: prog, prog, inZone: true, help });

      return {
        st, get nextWay() { return st.phase === 'out' ? 'out' : 'back'; },
        get contest() { return cs; },
        update(dt, dy, keys, ex = {}) {
          st.time += dt;
          const rDown = !!ex.keys?.has('KeyR');
          if (rDown && !rKey && !busyFade) { if (cs && cs.phase !== 'done') cancelContest('התחרות בוטלה'); else startContest(); }
          rKey = rDown;
          if (cs) kidUpdate(dt);
          if (busyFade) return;
          if (cs?.phase === 'kid') {                          // his turn: Ido waits beside the bar
            cs.t += dt;
            const k = cs.kid, tt = Math.max(0, cs.t);
            k.p = cs.t < 0 ? 0 : scheduleP(cs.sch, tt);
            if (!cs.kidUp && k.p >= 0.9) cs.kidUp = true;
            else if (cs.kidUp && k.p <= 0.1) { cs.kidUp = false; cs.kidCount++; hud.toast(String(cs.kidCount), 'good'); }
            panel(`תחרות מתח נגד ${k.name}`, TURN - tt, tt / TURN, `${k.name}: <b>${'⁦' + cs.kidCount + '⁩'}</b> מתחים · אחר כך תורך`);
            if (tt >= cs.sch.end) {
              cs.N = cs.kidCount; cs.phase = 'count'; cs.left = 3.2;
              swap(() => {
                k.mode = 'stand'; k.standAt = standAt.clone();
                idoMode = 'hang'; player.yaw = machine.group.rotation.y; p = 0; st.p = 0; st.phase = 'out';
              });
              hud.toast(`${k.name} עשה ${'⁦' + cs.N + '⁩'} · תורך!`, 'big');
            }
            return;
          }
          if (cs?.phase === 'count') {                        // 3-2-1 on the bar
            const before = Math.ceil(cs.left); cs.left -= dt; const now = Math.ceil(cs.left);
            if (now !== before && now > 0) hud.toast(String(now), 'big');
            panel(`תחרות מתח נגד ${cs.kid.name}`, TURN, 0, `צריך יותר מ-${'⁦' + cs.N + '⁩'} · מוכנים…`);
            if (cs.left <= 0) { cs.phase = 'ido'; cs.t = 0; st.phase = 'out'; hud.toast('משכו!', 'big'); }
            return;
          }
          let dp = dy * def.mouse / 320 + ((keys.back ? 1 : 0) - (keys.fwd ? 1 : 0)) * def.mouse * 0.9 * dt;
          if (Math.abs(dp) > 1e-5) st.lastMove = st.time;
          // a little gravity: let go of the mouse and he sinks back down slowly
          if (Math.abs(dp) < 1e-5) dp = -0.12 * dt;
          p = THREE.MathUtils.clamp(p + dp, 0, 1); st.p = p;
          const contestRep = (q, s2) => {
            if (cs?.phase !== 'ido') return;
            if (q === 'fast') { hud.toast('מהר מדי · לא נחשב', 'fast'); return; }
            cs.idoCount++;
            if (cs.idoCount > cs.N) endContest('win');
          };
          countReps(st, p, def, say, (q, s2) => { onRep?.(q, s2); contestRep(q, s2); }, onSet);
          if (cs?.phase === 'ido') {
            cs.t += dt;
            panel(`תחרות מתח נגד ${cs.kid.name}`, TURN - cs.t, cs.t / TURN, `${cs.kid.name}: ${'⁦' + cs.N + '⁩'} · אתה: <b>${'⁦' + cs.idoCount + '⁩'}</b> · רק מתח מלא ולאט נחשב`);
            if (cs.t >= TURN && cs.phase === 'ido') endContest(cs.idoCount > cs.N ? 'win' : cs.idoCount === cs.N ? 'tie' : 'lose');
          } else hud.exState(st, def, st.phase === 'out' ? 'out' : 'back');
        },
        stop() { act.stop(); idleA.setEffectiveWeight(0); dropKid(); cs = null; hud.exercise(false); hud.cardio(false); },
      };
    },
  };
}

// ================= jumping jacks (rhythm) =================
// The real clip plays at its own pace; the kid presses Space (or clicks) when the arms reach the top.
// On the beat = a counted jack. Stop pressing and he stops after one more jump.
export async function createJacks({ player, phys, scene, slot, loadClip }) {
  const clip = await loadClip('Jumping_Jacks');
  const machine = createMachine('mat', {}, slot, phys);
  scene.add(machine.group);
  const local = (x, y, z) => machine.group.localToWorld(new THREE.Vector3(x, y, z));
  // the top of the arms in the clip: find the times where the hands are highest (one per jack)
  const mixer = player.mixer, a0 = mixer.clipAction(clip);
  const others = mixer._actions.filter(x => x !== a0).map(x => [x, x.getEffectiveWeight()]);
  others.forEach(([x]) => x.setEffectiveWeight(0));
  a0.reset().play(); a0.paused = true; a0.setEffectiveWeight(1);
  const hy = [];
  for (let t = 0; t < clip.duration; t += 1 / 60) {
    a0.time = t; mixer.update(0); player.root.updateMatrixWorld(true);
    hy.push([t, player.bones.LeftHand.getWorldPosition(new THREE.Vector3()).y - player.root.position.y]);
  }
  others.forEach(([x, w]) => x.setEffectiveWeight(w)); a0.stop();
  const lo = Math.min(...hy.map(h => h[1])), hi = Math.max(...hy.map(h => h[1]));
  const peaks = hy.filter((h, i) => i > 3 && i < hy.length - 4 && h[1] > lo + 0.85 * (hi - lo) && hy.slice(i - 4, i + 5).every(o => o[1] <= h[1])).map(h => h[0]);
  const def = { name: 'קפיצות פיסוק', reps: 20, gains: { legs: 0.6, shoulders: 0.3, abs: 0.3 } };
  return {
    kind: 'cardio', type: 'jacks', name: def.name, machine, slot, def: null, rhythm: def,
    usePoint: local(0, 0, 1.2),
    shot: { pos: local(0.9, 1.1, 2.2), look: local(0, 0.7, 0) },
    start({ coach, hud, onRep, onSet }) {
      const act = mixer.clipAction(clip); act.reset().play(); act.setEffectiveWeight(1);
      let t = 0, going = -1, count = 0, streak = 0;
      const st = { time: 0 };
      player.lock(dt => {
        going -= dt;
        if (going > 0) t = (t + dt) % clip.duration;
        else {   // settle into the standing frame (t=0) instead of freezing mid-air
          const dist = t > clip.duration / 2 ? clip.duration - t : -t;
          t = (t + Math.sign(dist) * Math.min(Math.abs(dist), dt) + clip.duration) % clip.duration;
        }
        act.time = t; act.paused = true;
        player.mixerPose(0); player.muscles.spreadArms(0.5);
        armsOverhead();
      });
      player.root.position.copy(local(0, 0, 0)); player.yaw = machine.group.rotation.y;
      // the mocap's arms only reach head height with the elbows bent (a half jack): on a real jack they go straight up over the
      // head and the hands nearly meet. The higher the clip's hands, the more they are moved there (IK, elbows out to the sides).
      const R = player.root, B = player.bones, sh = new THREE.Vector3(), hd = new THREE.Vector3(), el = new THREE.Vector3(), tg = new THREE.Vector3(), pole = new THREE.Vector3(), hq = new THREE.Quaternion(), pq = new THREE.Quaternion();
      function armsOverhead() {
        R.updateMatrixWorld(true);
        const u = (B.LeftHand.getWorldPosition(hd).y - R.position.y - lo) / (hi - lo), w = THREE.MathUtils.smoothstep(u, 0.25, 0.95);
        if (w <= 0) return;
        for (const side of ['Left', 'Right']) {
          const up = B[side + 'Arm'], fo = B[side + 'ForeArm'], hand = B[side + 'Hand'];
          R.worldToLocal(up.getWorldPosition(sh)); R.worldToLocal(hand.getWorldPosition(hd)); R.worldToLocal(fo.getWorldPosition(el));
          const len = up.getWorldPosition(new THREE.Vector3()).distanceTo(fo.getWorldPosition(new THREE.Vector3())) + fo.getWorldPosition(new THREE.Vector3()).distanceTo(hand.getWorldPosition(new THREE.Vector3()));
          tg.set(sh.x * 0.3, sh.y + 0.95 * len, sh.z + 0.03).lerp(hd, 1 - w);
          pole.set(el.x * 2.2, el.y, el.z - 0.05);
          hand.getWorldQuaternion(hq);
          R.localToWorld(tg); R.localToWorld(pole);
          for (let i = 0; i < 2; i++) solveTwoBone(up, fo, hand, tg, pole);
          hand.parent.getWorldQuaternion(pq).invert(); hand.quaternion.copy(pq.multiply(hq));
          R.updateMatrixWorld(true);
        }
      }
      // distance (s) from t to the nearest arms-up moment
      const beatDist = () => Math.min(...peaks.map(p => { const d = Math.abs(t - p); return Math.min(d, clip.duration - d); }));
      hud.cardio(true, { kmh: 0, lo: 0, hi: 0, cur: 0, prog: 0, inZone: false, label: 'רווח כשהידיים למעלה' });
      let lastPress = -9;
      return {
        st, peaks, get t() { return t; }, get going() { return going; }, beatDist,
        update(dt, dy, keys) {
          st.time += dt;
          const press = keys.jump || (Math.abs(dy) > 25);
          keys.jump = false;
          if (press && st.time - lastPress > 0.25) {
            lastPress = st.time;
            const moving = going > -0.4;                             // still jumping (or just stopped)
            const d = beatDist();
            going = 1.7;                                             // a bit longer than one jack
            if (moving && d < 0.22) { count++; streak++; onRep?.(streak >= 5 ? 'perfect' : 'good'); }
            else if (moving) { streak = 0; hud.toast('בקצב!', 'fast'); }
            if (count > 0 && count % def.reps === 0 && moving && d < 0.22) { coach?.say('set_done'); onSet?.(st); }
          }
          const near = going > 0 ? Math.max(0, 1 - beatDist() / 0.35) : 0;
          hud.cardio(true, { kmh: count, unit: 'קפיצות', lo: 0.45, hi: 0.55, cur: 0.5, prog: (count % def.reps) / def.reps, inZone: near > 0.37, beat: near });
        },
        stop() { act.stop(); hud.cardio(false); },
      };
    },
  };
}

// ================= exercise bike =================
// Body = Sitting_Idle leaned forward; feet locked to the turning pedals and hands to the bars with IK.
export function createBike({ player, phys, scene, slot }) {
  const clip = player.clips.Sitting_Idle;
  const mixer = player.mixer, a0 = mixer.clipAction(clip);
  const others = mixer._actions.filter(x => x !== a0).map(x => [x, x.getEffectiveWeight()]);
  others.forEach(([x]) => x.setEffectiveWeight(0));
  a0.reset().play(); a0.paused = true; a0.time = 0.5; a0.setEffectiveWeight(1); mixer.update(0);
  player.root.updateMatrixWorld(true);
  const loc = n => player.root.worldToLocal(player.bones[n].getWorldPosition(new THREE.Vector3()));
  const hips = loc('Hips'), thigh = loc('LeftUpLeg'), ankle = loc('LeftFoot'), sh = loc('LeftArm');
  a0.stop();
  // the foot standing flat (Idle_A) relative to the body: on the bike the sole stays level, like the pedal under it
  const idleA = mixer.clipAction(player.clips.Idle_A); const idleW = idleA.getEffectiveWeight();
  idleA.play(); idleA.time = 0; idleA.setEffectiveWeight(1); mixer.update(0); player.root.updateMatrixWorld(true);
  const rootQ = player.root.getWorldQuaternion(new THREE.Quaternion()).invert();
  const footFlat = { Left: rootQ.clone().multiply(player.bones.LeftFoot.getWorldQuaternion(new THREE.Quaternion())),
    Right: rootQ.clone().multiply(player.bones.RightFoot.getWorldQuaternion(new THREE.Quaternion())) };
  idleA.setEffectiveWeight(idleW);
  others.forEach(([x, w]) => x.setEffectiveWeight(w));
  const legLen = thigh.distanceTo(loc('LeftLeg')) + loc('LeftLeg').distanceTo(ankle);
  const crankR = 0.1, crankY = 0.3;
  // the chair in Sitting_Idle is low; a bike seat is high: lift the whole body so the legs reach
  // the pedals with a slightly bent knee at the bottom
  const lift = crankY + legLen * 0.86 - hips.y;
  const H = hips.clone(); H.y += lift;
  const L = {
    hips: H, seatTop: H.y - 0.095,          // -0.07 put the lowest buttock 2.4-3 cm into the saddle
    crankZ: H.z + 0.3, crankY,
    crankR,
    barY: sh.y + lift - 0.1, barZ: H.z + 0.46,     // 0.5 with v6 arms; v7 arms are 8% shorter: the right hand fell 3.3 cm short of the grip
  };
  const machine = createMachine('bike', L, slot, phys);
  scene.add(machine.group);
  const local = (x, y, z) => machine.group.localToWorld(new THREE.Vector3(x, y, z));
  const RPM_ZONE = [60, 90], MAX_RPM = 120, SET_SECONDS = 25;
  return {
    kind: 'cardio', type: 'bike', name: 'אופני כושר', machine, slot, def: null,
    gains: { legs: 0.8, abs: 0.3 },
    usePoint: local(0.8, 0, L.hips.z + 0.1),
    shot: { pos: local(1.5, 1.05, 0.9), look: local(0, 0.6, L.hips.z + 0.15) },
    start({ coach, hud, onRep, onSet }) {
      const act = mixer.clipAction(clip); act.reset().play(); act.paused = true; act.time = 0.5;
      let rpm = 0, ang = 0, inZone = 0, chunk = 0;
      const st = { time: 0, speed: 0 };
      const tgt = new THREE.Vector3(), pole = new THREE.Vector3(), V3 = () => new THREE.Vector3(), fq = new THREE.Quaternion(), fq2 = new THREE.Quaternion();
      player.lock(dt => {
        ang += rpm / 60 * Math.PI * 2 * dt;
        machine.setCrank(ang);
        act.setEffectiveWeight(1); player.mixerPose(0);
        // lean forward towards the bars
        player.bones.Spine.rotateX(0.12); player.bones.Spine1.rotateX(0.1);
        player.root.updateMatrixWorld(true);
        for (const [side, sgn, ph] of [['Left', 1, 0], ['Right', -1, Math.PI]]) {
          const a = ang + ph;
          tgt.copy(local(sgn * 0.11, L.crankY + Math.cos(a) * crankR + 0.07, L.crankZ + Math.sin(a) * crankR - 0.02));
          pole.copy(local(sgn * 0.12, L.hips.y + 0.3, L.crankZ + 0.8));
          solveTwoBone(player.bones[side + 'UpLeg'], player.bones[side + 'Leg'], player.bones[side + 'Foot'], tgt, pole);
          const foot = player.bones[side + 'Foot'];       // sole level on the level pedal (it swung -15..+30 deg = up to 4.6 cm off the pedal)
          rotateWorld(foot, player.root.getWorldQuaternion(fq).multiply(footFlat[side]).multiply(foot.getWorldQuaternion(fq2).invert()));
          tgt.copy(local(sgn * 0.2, L.barY + 0.01, L.barZ - 0.03));
          pole.copy(local(sgn * 0.5, L.barY - 0.5, L.barZ - 0.3));
          solveTwoBone(player.bones[side + 'Arm'], player.bones[side + 'ForeArm'], player.bones[side + 'Hand'], tgt, pole);
        }
        applyGrip(player, 0.9);
        player.root.updateMatrixWorld(true);
      });
      player.root.position.copy(local(0, lift, 0)); player.yaw = machine.group.rotation.y;
      return {
        st,
        update(dt, dy, keys) {
          st.time += dt;
          const acc = ((keys.fwd ? 1 : 0) - (keys.back ? 1 : 0)) * 45 - dy * 0.6;
          rpm = THREE.MathUtils.clamp(rpm + acc * dt, 0, MAX_RPM);
          st.speed = rpm;
          const ok = rpm >= RPM_ZONE[0] && rpm <= RPM_ZONE[1];
          if (ok) { inZone += dt; chunk += dt; }
          if (chunk >= 5) { chunk -= 5; onRep?.('perfect'); }
          if (inZone >= SET_SECONDS) { inZone = 0; coach?.say('set_done'); onSet?.(st); }
          hud.cardio(true, { kmh: Math.round(rpm), unit: 'סיבובים בדקה', title: 'אופני כושר', lo: RPM_ZONE[0] / MAX_RPM, hi: RPM_ZONE[1] / MAX_RPM, cur: rpm / MAX_RPM, prog: inZone / SET_SECONDS, inZone: ok, help: '<b>W</b> מהר יותר · <b>S</b> לאט יותר · <b>E</b> לרדת' });
        },
        stop() { act.stop(); hud.cardio(false); },
      };
    },
  };
}

// ================= dips on the parallel bars =================
// Body = the standing idle pose with the knees bent behind; hands locked on the bars with IK;
// the mouse lowers and raises the body (arms straight at the top, elbows bent at the bottom).
export function createDips({ player, phys, scene, slot }) {
  const clip = player.clips.Idle_A;
  const mixer = player.mixer, a0 = mixer.clipAction(clip);
  const others = mixer._actions.filter(x => x !== a0).map(x => [x, x.getEffectiveWeight()]);
  others.forEach(([x]) => x.setEffectiveWeight(0));
  a0.reset().play(); a0.paused = true; a0.time = 0; a0.setEffectiveWeight(1); mixer.update(0);
  player.root.updateMatrixWorld(true);
  const loc = n => player.root.worldToLocal(player.bones[n].getWorldPosition(new THREE.Vector3()));
  const sh = loc('LeftArm'), el = loc('LeftForeArm'), wr = loc('LeftHand'), toe = loc('LeftToeBase');
  others.forEach(([x, w]) => x.setEffectiveWeight(w)); a0.stop();
  const armLen = sh.distanceTo(el) + el.distanceTo(wr);
  const barX = Math.abs(sh.x) + 0.04;
  // top: arms straight under the shoulders; bars low enough that the bent-knee feet stay off the grass
  const barY = 0.95;
  const topLift = barY + armLen * 0.97 - sh.y;              // root height at the top of the dip
  const DIP = armLen * 0.45;                                 // how far the body goes down
  const machine = createMachine('dips', { barY, barX }, slot, phys);
  scene.add(machine.group);
  const local = (x, y, z) => machine.group.localToWorld(new THREE.Vector3(x, y, z));
  const def = { name: 'מקבילים', reps: 6, mouse: +1, effortTo: 0, gains: { chest: 0.5, arms: 0.8, shoulders: 0.5 },
    hint: { out: 'רדו לאט', back: 'דחפו למעלה!' } };
  return {
    kind: 'pullup', type: 'dips', name: def.name, machine, slot, def,
    usePoint: local(0, 0, 0.95),
    shot: { pos: local(1.6, 1.4, 1.5), look: local(0, 0.9, 0) },
    start({ coach, hud, onRep, onSet }) {
      let p = 0;
      const st = { p: 0, phase: 'out', reps: 0, set: 1, phaseStart: 0, lastMove: 0, time: 0 };
      const act = mixer.clipAction(clip); act.reset().play(); act.paused = true; act.time = 0;
      const tl = new THREE.Vector3(), tr = new THREE.Vector3(), pl = new THREE.Vector3(), pr = new THREE.Vector3();
      player.lock(() => {
        act.setEffectiveWeight(1); player.mixerPose(0); shoulderAssist(player);
        const e = THREE.MathUtils.smoothstep(p, 0, 1);
        player.root.position.copy(local(0, topLift - e * DIP, -0.03 - e * 0.06));
        // knees bent and crossed behind, a little forward lean as he goes down
        for (const s of ['Left', 'Right']) { player.bones[s + 'Leg'].rotateX(1.25); player.bones[s + 'UpLeg'].rotateX(-0.2); }
        player.bones.Spine.rotateX(0.12 + 0.22 * e);
        player.root.updateMatrixWorld(true);
        tl.copy(local(barX, barY + 0.03, 0.02)); tr.copy(local(-barX, barY + 0.03, 0.02));
        player.bones.LeftArm.getWorldPosition(pl); pl.add(local(0.1, 0, -0.6).sub(machine.group.position));
        player.bones.RightArm.getWorldPosition(pr); pr.add(local(-0.1, 0, -0.6).sub(machine.group.position));
        for (let k = 0; k < 2; k++) {
          solveTwoBone(player.bones.LeftArm, player.bones.LeftForeArm, player.bones.LeftHand, tl, pl);
          solveTwoBone(player.bones.RightArm, player.bones.RightForeArm, player.bones.RightHand, tr, pr);
        }
        applyGrip(player, 1);
        player.root.updateMatrixWorld(true);
      });
      player.yaw = machine.group.rotation.y;
      hud.exercise(true, def);
      const say = k => coach?.say(k);
      return {
        st, get nextWay() { return st.phase === 'out' ? 'out' : 'back'; },
        update(dt, dy, keys) {
          st.time += dt;
          const dp = dy * def.mouse / 320 + ((keys.back ? 1 : 0) - (keys.fwd ? 1 : 0)) * def.mouse * 0.9 * dt;
          if (Math.abs(dp) > 1e-5) st.lastMove = st.time;
          p = THREE.MathUtils.clamp(p + dp, 0, 1); st.p = p;
          countReps(st, p, def, say, onRep, onSet);
          hud.exState(st, def, st.phase === 'out' ? 'out' : 'back');
        },
        stop() { act.stop(); hud.exercise(false); },
      };
    },
  };
}

// ================= running track (free running through glowing gates) =================
// The house gives the loop (house.track). Start at the line, run through every gate, finish a lap.
export function createTrack({ player, scene, slot, points }) {
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffb52e, transparent: true, opacity: 0.85, depthWrite: false });
  const doneMat = new THREE.MeshBasicMaterial({ color: 0x5fd47a, transparent: true, opacity: 0.35, depthWrite: false });
  const geo = new THREE.TorusGeometry(0.75, 0.05, 10, 40);
  const gates = points.map((p, i) => {
    const n = points[(i + 1) % points.length];
    const m = new THREE.Mesh(geo, ringMat);
    m.position.copy(p); m.position.y += 0.85;
    m.rotation.y = Math.atan2(n.x - p.x, n.z - p.z);
    m.visible = false; scene.add(m);
    return m;
  });
  const startLine = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  startLine.rotation.x = -Math.PI / 2; startLine.rotation.z = -slot.rotY; startLine.position.copy(slot.pos); startLine.position.y += 0.01;
  scene.add(startLine);
  const machine = { group: new THREE.Group(), centre: new THREE.Vector3(), footprint: [0, 0], physColliders: [],
    setLevel() {}, dispose(sc) { gates.forEach(g => sc.remove(g)); sc.remove(startLine); geo.dispose(); } };
  machine.group.position.copy(slot.pos);
  return {
    kind: 'track', type: 'track', name: 'מסלול ריצה', machine, slot, def: null,
    gains: { legs: 1, abs: 0.3 },
    usePoint: slot.pos.clone(),
    shot: null,
    start({ coach, hud, onRep, onSet, best, race }) {
      let next = 0, t = 0;
      gates.forEach(g => { g.visible = true; g.material = ringMat; });
      const st = { time: 0 };
      // ---- race against a rival kid (R at the start line): 3 s countdown, then both run the loop once ----
      const rival = createRival({ player, scene, points });
      const lap = points.reduce((a, p, i) => a + p.distanceTo(points[(i + 1) % points.length]), 0);   // the loop the player runs through the gates
      let rc = null;                                        // { phase: 'count' | 'run' | 'done', left, speed, i }
      let rKey = false, doneT = 0;
      const startRace = () => {
        if (rc) return;
        if (Math.hypot(player.root.position.x - slot.pos.x, player.root.position.z - slot.pos.z) > 4) { hud.toast('המרוץ מתחיל בקו הזינוק', 'good'); return; }
        const w = race?.wins?.() || 0;
        const speed = Math.min(4.0, 2.4 + 0.2 * w);            // average m/s over the lap: slow first, close to a full sprint by the 8th win
        rc = { phase: 'count', left: 3.2, speed, i: w };
        next = 0; t = 0; gates.forEach(x => { x.material = ringMat; });
        rival.prepare(w, 0);
        hud.toast(`מרוץ נגד ${rival.name}!`, 'big'); coach?.say('start_race');
      };
      const endRace = (won) => {
        rc.phase = 'done'; doneT = 4;
        race?.finish?.(won, rival.name);
        hud.toast(won ? `ניצחת את ${rival.name}!` : `${rival.name} ניצח · עוד פעם?`, won ? 'big' : 'good');
        coach?.say(won ? 'win' : 'lose');
      };
      hud.toast('רוצו דרך הטבעות! · R = מרוץ נגד ילד', 'big');
      return {
        st, free: true,
        update(dt, _dy, _st, ex = {}) {
          st.time += dt;
          const rDown = !!ex.keys?.has('KeyR'); if (rDown && !rKey) startRace(); rKey = rDown;
          if (rc) {
            rival.update(dt);
            if (rc.phase === 'count') {
              const before = Math.ceil(rc.left); rc.left -= dt; const after = Math.ceil(rc.left);
              if (after !== before && after > 0) hud.toast(String(after), 'big');
              if (rc.left <= 0) { rc.phase = 'run'; rival.go(rc.speed); t = 0; next = 0; gates.forEach(x => { x.material = ringMat; }); hud.toast('צאו!', 'big'); }
            } else if (rc.phase === 'run') {
              if (rival.finished) endRace(false);
            } else if (rc.phase === 'done' && (doneT -= dt) <= 0) { rival.hide(); rc = null; }
          }
          if (rc?.phase !== 'count') t += dt;
          const g = gates[next];
          g.rotation.z += dt * 1.5;
          const d = Math.hypot(player.root.position.x - g.position.x, player.root.position.z - g.position.z);
          if (d < 1.0 && rc?.phase !== 'count') {
            g.material = doneMat; next++;
            if (next % 2 === 0) onRep?.('good');
            if (next >= gates.length) {
              const sec = Math.round(t * 10) / 10;
              if (rc?.phase === 'run') endRace(true);
              const isBest = !best.track || sec < best.track;
              if (isBest) best.track = sec;
              hud.toast(isBest ? `שיא חדש! ${'\u2066' + sec + '\u2069'} שניות` : `הקפה: ${'\u2066' + sec + '\u2069'} שניות`, 'big');
              onRep?.('perfect'); onRep?.('perfect');
              coach?.say(isBest ? 'record' : 'set_done'); onSet?.(st);
              next = 0; t = 0; gates.forEach(x => { x.material = ringMat; });
            }
          }
          let help = `טבעת ${'\u2066' + (next + 1) + '/' + gates.length + '\u2069'} · <b>Shift</b> ספרינט · <b>R</b> מרוץ · <b>E</b> לסיים`;
          if (rc?.phase === 'run') {
            const g2 = gates[next], g1 = gates[(next + gates.length - 1) % gates.length];
            const seg = g1.position.distanceTo(g2.position) || 1, frac = THREE.MathUtils.clamp(1 - Math.hypot(player.root.position.x - g2.position.x, player.root.position.z - g2.position.z) / seg, 0, 1);
            const mine = (next + frac) / gates.length * lap, gap = Math.round(mine - rival.dist);
            help = `${gap >= 0 ? 'אתה מוביל' : rival.name + ' מוביל'} ב-${'\u2066' + Math.abs(gap) + '\u2069'} מטר · <b>Shift</b> ספרינט`;
          } else if (rc?.phase === 'count') help = `${rival.name} מחכה בקו · מוכנים…`;
          hud.cardio(true, { kmh: Math.floor(t), unit: 'שניות', title: rc ? `מרוץ נגד ${rival.name}` : 'מסלול ריצה', lo: 0, hi: 0, cur: next / gates.length, prog: next / gates.length, inZone: true, help });
        },
        stop() { gates.forEach(g => { g.visible = false; }); hud.cardio(false); rival.hide(); },
      };
    },
  };
}
