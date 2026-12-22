// Exercises: the mouse drives one rep of a real (mocap) movement.
// Progress p in [0,1]: 0 = start position, 1 = the turn point. Moving the mouse moves p; p picks
// a time inside the clip, so the body follows the mouse 1:1 and the props follow the hands.
// Only the "out" half of the real rep is used, played forwards and backwards, so a change of direction
// can never pop.
import * as THREE from 'three';
import { createMachine } from './machines.js';
import { solveTwoBone, rotateWorld } from './cardio.js';

const MODEL_TO_GAME = 1.35 / 1.902;

export const EXERCISES = {
  bench: {
    clip: 'Bench_Press', machine: 'bench', name: 'לחיצת חזה', gains: { chest: 1, arms: 0.35, shoulders: 0.25 },
    signal: P => -(P.hl.y + P.hr.y),            // p: bar at the top (0) -> on the chest (1)
    mouse: +1, effortTo: 0, grip: 2, reps: 8, path: 'bench',
    hint: { out: 'הורידו את המוט', back: 'דחפו למעלה!' },
    shot: { pos: [1.05, 1.05, 0.55], look: [0, 0.42, -0.2] },
  },
  squat: {
    clip: 'Squat', machine: 'squat', name: 'סקוואט', gains: { legs: 1, abs: 0.3, back: 0.15 },
    signal: P => -P.hips.y,                     // standing (0) -> bottom (1)
    mouse: +1, effortTo: 0, grip: 1, reps: 8, path: 'squat',
    hint: { out: 'רדו למטה', back: 'קומו למעלה!' },
    shot: { pos: [1.35, 1.0, 1.45], look: [0, 0.6, 0] },
  },
  pecdeck: {
    clip: 'Pec_Deck', machine: 'pecdeck', name: 'פרפר לחזה', gains: { chest: 0.8, shoulders: 0.6 },
    signal: P => -P.handDist,                   // arms open (0) -> hands together (1)
    mouse: -1, effortTo: 1, grip: 0.8, reps: 8, path: 'pecdeck',
    hint: { out: 'קרבו את הידיים!', back: 'פתחו לאט' },
    shot: { pos: [0.9, 1.25, 1.75], look: [0, 0.75, 0.05] },
  },
  // ---- stage 2 stations (real mocap from the Rohr pack) ----
  row: {
    clip: 'Seated_Row', machine: 'row', name: 'חתירה בכבל', gains: { back: 1, arms: 0.4 },
    signal: P => -(P.hl.z + P.hr.z),            // arms reaching forward (0) -> handle at the belly (1)
    mouse: +1, effortTo: 1, grip: 1.6, reps: 8,
    hint: { out: 'משכו אליכם!', back: 'שחררו לאט' },
    shot: { pos: [1.5, 1.05, 0.5], look: [0, 0.55, 0.25] },
  },
  curl: {
    clip: 'Barbell_Curl', machine: 'barbellStand', name: 'כפיפת מרפקים', gains: { arms: 1 },
    signal: P => P.hl.y + P.hr.y,               // bar at the thighs (0) -> at the chest (1)
    mouse: -1, effortTo: 1, grip: 1.7, reps: 8,
    hint: { out: 'הרימו את המוט!', back: 'הורידו לאט' },
    shot: { pos: [1.2, 1.05, 1.6], look: [0, 0.7, 0] },
  },
  upright: {
    clip: 'Upright_Row', machine: 'barbellStand', name: 'חתירה אנכית', gains: { shoulders: 1, back: 0.4, arms: 0.2 },
    top: 0.86,                                  // the last bit of the real rep puts the bar inside the upper arms
    signal: P => P.hl.y + P.hr.y,
    mouse: -1, effortTo: 1, grip: 1.7, reps: 8,
    hint: { out: 'משכו עד הסנטר!', back: 'הורידו לאט' },
    shot: { pos: [1.2, 1.1, 1.6], look: [0, 0.75, 0] },
  },
  lateral: {
    clip: 'Lateral_Raise', machine: 'squat', name: 'הרחקה לצדדים', gains: { shoulders: 1 },
    signal: P => P.handDist,                    // hands at the thighs (0) -> arms out to the sides (1)
    mouse: -1, effortTo: 1, grip: 1, reps: 8,
    hint: { out: 'הרימו לצדדים!', back: 'הורידו לאט' },
    shot: { pos: [0.4, 1.1, 2.1], look: [0, 0.75, 0] },
  },
  lunge: {
    clip: 'Lunge', machine: 'squat', name: 'מכרעים', gains: { legs: 1, abs: 0.2 },
    signal: P => -P.hips.y,
    mouse: +1, effortTo: 0, grip: 1, reps: 8,
    hint: { out: 'צעד קדימה ורדו', back: 'דחפו חזרה!' },
    shot: { pos: [1.7, 1.0, 1.0], look: [0, 0.55, 0.1] },
  },
  calf: {
    clip: 'Calf_Raise', machine: 'calf', name: 'הרמת עקבים', gains: { legs: 0.7 },
    signal: P => P.hips.y,                      // heels down (0) -> up on the toes (1)
    mouse: -1, effortTo: 1, grip: 0.8, reps: 10,
    hint: { out: 'עלו על הבהונות!', back: 'רדו לאט' },
    shot: { pos: [1.3, 1.3, 1.3], look: [0, 0.8, 0] },
  },
  step: {
    clip: 'Box_Step', machine: 'box', name: 'עלייה על קופסה', gains: { legs: 0.8, abs: 0.25 },
    signal: P => P.hips.y,                      // on the floor (0) -> standing on the box (1)
    mouse: -1, effortTo: 1, grip: 0, reps: 8,
    hint: { out: 'עלו על הקופסה!', back: 'רדו בזהירות' },
    shot: { pos: [1.6, 1.2, 1.3], look: [0, 0.6, -0.1] },
  },
};
export const STAGE1 = ['bench', 'squat', 'pecdeck'];

const RANGE_PX = 320;          // mouse travel for a full half-rep (pointer-lock pixels)
const KEY_SPEED = 0.9;         // p per second with W/S or arrows (trackpad / keyboard players)

// ---------- clip measurement (once per exercise) ----------
const _v = new THREE.Vector3();
function sampleBody(player, out = {}) {
  const loc = n => player.root.worldToLocal(player.bones[n].getWorldPosition(new THREE.Vector3()));
  out.hips = loc('Hips'); out.head = loc('Head'); out.sp2 = loc('Spine2');
  out.hl = loc('LeftHand'); out.hr = loc('RightHand');
  out.kl = loc('LeftHandMiddle1'); out.kr = loc('RightHandMiddle1');
  out.sl = loc('LeftArm'); out.sr = loc('RightArm');
  out.lt = loc('LeftToeBase'); out.rt = loc('RightToeBase');
  // the same grip point the machines use (inside the palm), so the rack can be placed around it
  for (const [k, side] of [['gl', 'Left'], ['gr', 'Right']]) {
    const w = loc(side + 'Hand'), k1 = loc(side + 'HandMiddle1'), k2 = loc(side + 'HandMiddle2');
    const f = k1.clone().sub(w).normalize(), n = k2.clone().sub(k1); n.addScaledVector(f, -n.dot(f)).normalize();
    out[k] = w.clone().lerp(k1, 0.62).addScaledVector(n, 0.02);
  }
  out.handDist = out.hl.distanceTo(out.hr);
  out.ul = loc('LeftUpLeg'); out.kn = loc('LeftLeg'); out.ft = loc('LeftFoot'); out.te = loc('LeftToe_End');
  return out;
}

export async function loadExerciseClip(name) {
  const json = await (await fetch(`./assets/anim/${name}.json`)).json();
  return THREE.AnimationClip.parse(json);
}

// Samples the clip on Ido's real skeleton: progress lookup tables + landmarks for the machine.
export function measureClip(player, clip, def) {
  const mixer = player.mixer;
  const a = mixer.clipAction(clip);
  const saved = player.root.matrixWorld.clone();
  a.reset().play(); a.setEffectiveWeight(1); a.paused = true;
  const prevW = mixer._actions.filter(x => x !== a).map(x => [x, x.getEffectiveWeight()]);
  prevW.forEach(([x]) => x.setEffectiveWeight(0));
  const dt = 1 / 60, N = Math.floor(clip.duration / dt);
  const ts = [], sig = [], body = [];
  for (let i = 0; i <= N; i++) {
    a.time = i * dt; mixer.update(0); player.root.updateMatrixWorld(true);
    const P = sampleBody(player);
    ts.push(i * dt); sig.push(def.signal(P)); body.push(P);
  }
  prevW.forEach(([x, w]) => x.setEffectiveWeight(w));
  a.stop(); mixer.uncacheAction(clip);
  const lo = Math.min(...sig), hi = Math.max(...sig);
  const s01 = sig.map(s => (s - lo) / (hi - lo));
  // first rep: A (near 0) -> B (near 1) -> C (near 0)
  let iA = s01.findIndex(s => s < 0.06); if (iA < 0) iA = 0;
  let iB = s01.findIndex((s, i) => i > iA && s > 0.94); if (iB < 0) iB = s01.indexOf(1);
  // refine to the true extremes inside the rep
  for (let i = iB; i < s01.length && s01[i] >= s01[iB]; i++) iB = i;
  // end of THIS rep's return: the lowest point after the turn, before it rises into the next rep
  // (a fixed threshold picked a later rep in the lunge clip, and the halves didn't meet)
  let iC = iB;
  for (let j = iB; j < s01.length; j++) {
    if (s01[j] < s01[iC]) iC = j;
    if (s01[j] < 0.02 || s01[j] > s01[iC] + 0.3) break;
  }
  for (let i = iA; i >= 0 && s01[i] <= s01[iA]; i--) iA = i;
  // p -> time by the distance the hands (and hips) have travelled, not by the signal: the signal can
  // stand still while the hands still move, and then a tiny mouse move skipped a whole stretch of motion
  // (QA: 6-14 cm jumps). Path length is continuous by construction.
  const STEPS = 100;
  const travel = [0];
  for (let i = iA + 1; i <= iB; i++) {
    const a = body[i - 1], b = body[i];
    travel.push(travel.at(-1) + a.kl.distanceTo(b.kl) + a.kr.distanceTo(b.kr) + 0.5 * a.hips.distanceTo(b.hips));
  }
  const total = travel.at(-1) || 1;
  const fwd = new Float32Array(STEPS + 1), back = new Float32Array(STEPS + 1);
  for (let k = 0, i = 0; k <= STEPS; k++) {
    const want = total * k / STEPS;
    while (i < travel.length - 2 && travel[i + 1] < want) i++;
    const seg = travel[i + 1] - travel[i], f = seg > 1e-9 ? THREE.MathUtils.clamp((want - travel[i]) / seg, 0, 1) : 0;
    fwd[k] = ts[iA + i] + f * (ts[iA + i + 1] - ts[iA + i]);
    back[k] = fwd[k];
  }
  // landmarks for the machine frame
  const A = body[iA], Bp = body[iB];
  const minHipsY = Math.min(...body.slice(iA, iC + 1).map(b => b.hips.y));
  const L = {
    hips: A.hips.clone(), head: A.head.clone(),
    seatTop: minHipsY - 0.11 * MODEL_TO_GAME,
    barTopY: Math.max(...body.slice(iA, iC + 1).map(b => (b.kl.y + b.kr.y) / 2)) + 0.01,
    barRestZ: (A.kl.z + A.kr.z) / 2,
    barMinZ: Math.min(...body.slice(iA, iB + 1).map(b => (b.gl.z + b.gr.z) / 2)),   // furthest the bar travels towards the head
    barMaxY: Math.max(...body.slice(iA, iB + 1).map(b => (b.gl.y + b.gr.y) / 2)),
    backZ: Math.min(...body.slice(iA, iC + 1).map(b => b.sp2.z)) - 0.13,
    pivotX: Math.abs(A.sl.x - A.sr.x) / 2 + 0.02,
    pivotY: (A.kl.y + A.kr.y) / 2 + 0.06,
    pivotZ: (A.sl.z + A.sr.z) / 2 - 0.08,
    handY: (A.kl.y + A.kr.y) / 2,
    footZ: Math.max(A.lt.z, A.rt.z),
    toeZ: (A.lt.z + A.rt.z) / 2,
    stepTop: Math.min(...body.slice(iA, iC + 1).map(b => Math.min(b.lt.y, b.rt.y))) - 0.02,
    leftHand: A.kl.clone(),
    topToeY: Math.min(Bp.lt.y, Bp.rt.y), topToeZ: (Bp.lt.z + Bp.rt.z) / 2, topHipsX: Bp.hips.x,
    hipJoint: A.ul.clone(), legLen: A.ul.distanceTo(A.kn) + A.kn.distanceTo(A.ft), ankleH: A.ft.y - Math.min(A.te.y, A.lt.y) + 0.012,
    footLen: A.ft.distanceTo(A.te),
  };
  return { fwd, back, tA: ts[iA], tB: ts[iB], tC: ts[iC], L, s01, ts };
}

export const lookup = (tab, p) => {
  const x = THREE.MathUtils.clamp(p, 0, 1) * (tab.length - 1), i = Math.floor(x), f = x - i;
  return i >= tab.length - 1 ? tab[tab.length - 1] : tab[i] * (1 - f) + tab[i + 1] * f;
};

// ---------- finger grip ----------
// Curl axis = local +X (what the source clips use for the last finger joint). The rig has one
// chain for all four fingers, so the curl stays moderate - a full fist reads as a hook.
const GRIP = [['HandMiddle1', 0.75], ['HandMiddle2', 0.85], ['HandMiddle3', 0.55]];
const _gq = new THREE.Quaternion(), _X = new THREE.Vector3(1, 0, 0);
const THUMB_AXIS = { Left: new THREE.Vector3(-0.83, 0.14, 0.54).normalize(), Right: new THREE.Vector3(-0.83, -0.14, -0.54).normalize() };
export function applyGrip(player, amount) {
  if (amount <= 0) return;
  for (const side of ['Left', 'Right']) {
    for (const [b, ang] of GRIP) player.bones[side + b].quaternion.multiply(_gq.setFromAxisAngle(_X, ang * amount));
    player.bones[side + 'HandThumb1'].quaternion.multiply(_gq.setFromAxisAngle(THUMB_AXIS[side], 0.35 * Math.min(1, amount)));
    player.bones[side + 'HandThumb2'].quaternion.multiply(_gq.setFromAxisAngle(_X, 0.35 * Math.min(1, amount)));
  }
}

// ---------- bench press: the bar comes down to the chest ----------
// The mocap rep stops with the bar 15-18 cm over his face (a real press touches the lower chest, the meet rules even fail a rep that
// does not). The arms are moved by IK so the bar centre goes from the clip's own top (p = 0, over the shoulders) to the nipple line
// (p = 1): about a quarter of the way from Spine2 to Spine1, on the shirt (measured on his mesh: 0.41 m over the bench there, Spine2 +0.11).
// The hands keep the clip's turn; the elbows go down and out like a real press. grip(side, out) = the world point the bar sits in.
const _bp = { c: new THREE.Vector3(), d: new THREE.Vector3(), b: new THREE.Vector3(), w: new THREE.Vector3(), e: new THREE.Vector3(), pole: new THREE.Vector3(),
  s1: new THREE.Vector3(), s2: new THREE.Vector3(), gl: new THREE.Vector3(), gr: new THREE.Vector3(), q: new THREE.Quaternion(), q2: new THREE.Quaternion() };
export function benchPath(body, group, p, grip, chest = 0) {
  if (p <= 0) return;
  const B = body.bones, V = _bp;
  body.root.updateMatrixWorld(true);
  grip('Left', V.gl); grip('Right', V.gr); V.c.copy(V.gl).add(V.gr).multiplyScalar(0.5);
  group.worldToLocal(B.Spine1.getWorldPosition(V.s1)); group.worldToLocal(B.Spine2.getWorldPosition(V.s2));
  V.b.copy(V.s2).lerp(V.s1, 0.27); V.b.x = 0; V.b.y = V.s2.y + 0.125 + 0.025 * chest;   // bar centre on the chest (bar radius + shirt)
  group.localToWorld(V.b);
  const w = THREE.MathUtils.smoothstep(p, 0, 1);
  V.d.copy(V.b).sub(V.c).multiplyScalar(w);              // how far both hands move
  for (const side of ['Left', 'Right']) {
    const up = B[side + 'Arm'], lo = B[side + 'ForeArm'], hand = B[side + 'Hand'];
    hand.getWorldQuaternion(V.q);
    hand.getWorldPosition(V.w).add(V.d);
    lo.getWorldPosition(V.e); group.worldToLocal(V.e);
    const sx = Math.sign(V.e.x) || (side === 'Left' ? 1 : -1);
    V.pole.set(V.e.x + 0.3 * sx, V.e.y - 0.45, V.e.z + 0.12); group.localToWorld(V.pole);
    for (let i = 0; i < 2; i++) solveTwoBone(up, lo, hand, V.w, V.pole);
    hand.parent.getWorldQuaternion(V.q2).invert(); hand.quaternion.copy(V.q2.multiply(V.q));
    body.root.updateMatrixWorld(true);
  }
}

// ---------- the collarbone follows the arm ----------
// The rig turns only the upper arm, so an arm out to the side (lateral raise, pec deck, curl elbows, dips) folds the shirt and skin
// at the shoulder into points. In a real body the collarbone lifts with the arm: past 35 degrees from the side of the body the
// Shoulder bone takes a third of the extra lift (at most 22 degrees) and the upper arm keeps its own direction in the world.
const _sa = { a: new THREE.Vector3(), b: new THREE.Vector3(), d: new THREE.Vector3(), down: new THREE.Vector3(), ax: new THREE.Vector3(), q: new THREE.Quaternion(), q2: new THREE.Quaternion(), qa: new THREE.Quaternion() };
const NO_ASSIST = typeof location !== 'undefined' && new URLSearchParams(location.search).has('noassist');
// The exercise clips hold the collarbones 30-54 degrees from the bind pose (standing: 9-14): the shoulders are pulled forward and
// up and the shirt folds into points at the shoulders and armpits (he: "the body gets really weird" on squat, pec deck, curl, dips,
// lateral raise). The collarbones go most of the way to the jog clip's (15 degrees, tools/run-shoulders.py) and the upper arm is
// counter-turned so the arm keeps its direction; then they lift with the arm as below.
const CALM = { Left: new THREE.Quaternion(-0.5349, -0.2752, -0.3021, 0.7395).normalize(), Right: new THREE.Quaternion(-0.5355, 0.2735, 0.3004, 0.7405).normalize() };
export function shoulderAssist(body, k = 0.33, calm = 0.85) {
  if (NO_ASSIST) return;
  const B = body.bones, V = _sa;
  body.root.updateMatrixWorld(true);
  for (const side of ['Left', 'Right']) {
    const sh = B[side + 'Shoulder'], arm = B[side + 'Arm'];
    if (!sh || calm <= 0) continue;
    arm.getWorldQuaternion(V.qa);
    sh.quaternion.slerp(CALM[side], calm);
    sh.updateMatrixWorld(true);
    arm.parent.getWorldQuaternion(V.q2).invert(); arm.quaternion.copy(V.q2.multiply(V.qa));
  }
  body.root.updateMatrixWorld(true);
  B.Hips.getWorldPosition(V.a); B.Neck.getWorldPosition(V.b); V.down.copy(V.a).sub(V.b).normalize();
  for (const side of ['Left', 'Right']) {
    const sh = B[side + 'Shoulder'], arm = B[side + 'Arm'], fo = B[side + 'ForeArm'];
    if (!sh) continue;
    arm.getWorldPosition(V.a); fo.getWorldPosition(V.b); V.d.copy(V.b).sub(V.a).normalize();
    const abd = V.d.angleTo(V.down), lift = Math.min(THREE.MathUtils.degToRad(22), k * Math.max(0, abd - THREE.MathUtils.degToRad(35)));
    if (lift <= 1e-3) continue;
    V.ax.crossVectors(V.down, V.d); if (V.ax.lengthSq() < 1e-8) continue; V.ax.normalize();
    arm.getWorldQuaternion(V.qa);
    rotateWorld(sh, V.q.setFromAxisAngle(V.ax, lift));
    arm.parent.updateMatrixWorld(true);
    arm.parent.getWorldQuaternion(V.q2).invert(); arm.quaternion.copy(V.q2.multiply(V.qa));
    body.root.updateMatrixWorld(true);
  }
}

// ---------- dumbbell squat: arms hang, head looks ahead ----------
// At the bottom of the mocap squat the head is thrown back to the ceiling and the arms reach forward with the dumbbells near the
// floor. In a real dumbbell squat (real videos) the arms hang straight down from the shoulders by the legs and the head stays in line,
// looking ahead. The head's up goes half way between the world up and the trunk's up (Neck 40 % / Head 60 %).
const _sq = { a: new THREE.Vector3(), b: new THREE.Vector3(), t: new THREE.Vector3(), p: new THREE.Vector3(), u: new THREE.Vector3(), w: new THREE.Vector3(), q: new THREE.Quaternion(), q2: new THREE.Quaternion() };
export function squatForm(body) {
  const B = body.bones, V = _sq, R = body.root;
  R.updateMatrixWorld(true);
  for (const [side, sx] of [['Left', 1], ['Right', -1]]) {
    const up = B[side + 'Arm'], lo = B[side + 'ForeArm'], hand = B[side + 'Hand'];
    up.getWorldPosition(V.a); lo.getWorldPosition(V.b); const len = V.a.distanceTo(V.b) + V.b.distanceTo(hand.getWorldPosition(V.w));
    R.worldToLocal(V.t.copy(V.a)); V.t.x += sx * 0.085; V.t.y -= 0.95 * len; V.t.z += 0.02; R.localToWorld(V.t);
    R.worldToLocal(V.p.copy(V.b)); V.p.z -= 0.3; V.p.x += sx * 0.05; R.localToWorld(V.p);
    hand.getWorldQuaternion(V.q);
    for (let i = 0; i < 2; i++) solveTwoBone(up, lo, hand, V.t, V.p);
    hand.parent.getWorldQuaternion(V.q2).invert(); hand.quaternion.copy(V.q2.multiply(V.q));
    R.updateMatrixWorld(true);
  }
  // head in line: up = half way between the world up and the trunk's (Hips -> Neck)
  B.Hips.getWorldPosition(V.a); B.Neck.getWorldPosition(V.b); V.u.copy(V.b).sub(V.a).normalize().add(new THREE.Vector3(0, 1, 0)).normalize();
  for (const [bone, share] of [[B.Neck, 0.4], [B.Head, 1]]) {
    B.Head.getWorldPosition(V.a); (B.HeadTop_End || B.Head).getWorldPosition(V.b);
    if (!B.HeadTop_End) break;
    const cur = V.b.sub(V.a).normalize();
    V.q.setFromUnitVectors(cur, V.u); V.q2.identity().slerp(V.q, share);
    rotateWorld(bone, V.q2); R.updateMatrixWorld(true);
  }
}

// ---------- pec deck: the hands sweep at shoulder height ----------
// The mocap is the elbow-pad version with the forearms upright and the hands meeting in front of the face. A real handle pec deck
// (real videos, 19 Dec): hands about level with the shoulders, arms out to the sides with a soft bend, a little in front of the body
// (never behind it), and they meet in front of the chest. The grip goes round the machine's pivot (that is how its arm turns), from
// 75 degrees out to where the hands are 9 cm apart; the elbows bend a little and point back and out.
const _pd = { g: new THREE.Vector3(), t: new THREE.Vector3(), sh: new THREE.Vector3(), e: new THREE.Vector3(), pole: new THREE.Vector3(), w: new THREE.Vector3(), q: new THREE.Quaternion(), q2: new THREE.Quaternion() };
export function pecPath(body, group, p, L, grip) {
  const B = body.bones, V = _pd;
  body.root.updateMatrixWorld(true);
  const r = 0.4, a0 = THREE.MathUtils.degToRad(75), a1 = -Math.asin(THREE.MathUtils.clamp((L.pivotX - 0.045) / r, 0, 0.9));
  const a = a0 + (a1 - a0) * THREE.MathUtils.smoothstep(p, 0, 1);
  for (const [side, sx] of [['Left', 1], ['Right', -1]]) {
    const up = B[side + 'Arm'], lo = B[side + 'ForeArm'], hand = B[side + 'Hand'];
    group.worldToLocal(up.getWorldPosition(V.sh));
    V.t.set(sx * (L.pivotX + r * Math.sin(a)), V.sh.y - 0.03, L.pivotZ + r * Math.cos(a)); group.localToWorld(V.t);
    for (let i = 0; i < 2; i++) {
      hand.getWorldQuaternion(V.q);
      grip(side, V.g); hand.getWorldPosition(V.w).add(V.t).sub(V.g);
      group.worldToLocal(lo.getWorldPosition(V.e));
      V.pole.set(V.e.x + sx * 0.25, V.e.y - 0.08, V.e.z - 0.35); group.localToWorld(V.pole);
      solveTwoBone(up, lo, hand, V.w, V.pole);
      hand.parent.getWorldQuaternion(V.q2).invert(); hand.quaternion.copy(V.q2.multiply(V.q));
      body.root.updateMatrixWorld(true);
    }
    // a straight wrist round an upright handle: the hand goes on along the forearm, thumb up
    lo.getWorldPosition(V.e); hand.getWorldPosition(V.w); const dir = V.w.clone().sub(V.e).normalize();
    B[side + 'HandMiddle1'].getWorldPosition(V.g);
    rotateWorld(hand, V.q.setFromUnitVectors(V.g.sub(V.w).normalize(), dir));
    body.root.updateMatrixWorld(true);
    B[side + 'HandThumb1'].getWorldPosition(V.g); hand.getWorldPosition(V.w);
    const th = V.g.sub(V.w); th.addScaledVector(dir, -th.dot(dir));
    const upw = new THREE.Vector3(0, 1, 0); upw.addScaledVector(dir, -upw.dot(dir));
    if (th.lengthSq() > 1e-8 && upw.lengthSq() > 1e-8) {
      th.normalize(); upw.normalize();
      let ang = Math.acos(THREE.MathUtils.clamp(th.dot(upw), -1, 1));
      if (new THREE.Vector3().crossVectors(th, upw).dot(dir) < 0) ang = -ang;
      rotateWorld(hand, V.q.setFromAxisAngle(dir, ang));
    }
    body.root.updateMatrixWorld(true);
  }
}

// ---------- seated row: the soles press on the foot plate ----------
// The mocap sits on a low stool, knees at 90 degrees and feet flat on the floor in front of the plate. On a real cable row the legs are
// almost straight and the soles push on the plate. feet = { Left/Right: ankle (machine local), toe: toes' direction, push: the leg's
// direction into the plate } from the row builder. The foot keeps the clip's turn relative to a flat foot: its forward goes to 'toe' and
// its top to -push (sole on the plate).
const _fp = { a: new THREE.Vector3(), k: new THREE.Vector3(), p: new THREE.Vector3(), f: new THREE.Vector3(), t: new THREE.Vector3(), q: new THREE.Quaternion(),
  m0: new THREE.Matrix4(), m1: new THREE.Matrix4(), x0: new THREE.Vector3(), y0: new THREE.Vector3(), z0: new THREE.Vector3(), qb: new THREE.Quaternion(), qp: new THREE.Quaternion() };
function basis(fwd, up, out) {
  const V = _fp; V.y0.copy(up).normalize(); V.z0.copy(fwd).addScaledVector(V.y0, -fwd.dot(V.y0)).normalize(); V.x0.crossVectors(V.y0, V.z0);
  return out.setFromRotationMatrix(V.m0.makeBasis(V.x0, V.y0, V.z0));
}
export function feetOnPlate(body, group, feet) {
  const B = body.bones, V = _fp, gq = group.getWorldQuaternion(new THREE.Quaternion());
  body.root.updateMatrixWorld(true);
  for (const side of ['Left', 'Right']) {
    const foot = B[side + 'Foot'], toe = B[side + 'ToeBase'];
    // the foot's world turn and forward as the clip has it (flat on the floor)
    foot.getWorldQuaternion(V.q); foot.getWorldPosition(V.a); toe.getWorldPosition(V.f); V.f.sub(V.a); V.f.y = 0;
    const from = basis(V.f, new THREE.Vector3(0, 1, 0), new THREE.Quaternion());
    const tW = feet.toe.clone().applyQuaternion(gq), pW = feet.push.clone().applyQuaternion(gq).negate();
    const to = basis(tW, pW, new THREE.Quaternion());
    const want = to.multiply(from.invert()).multiply(V.q);      // the same delta applied to the clip's foot
    group.localToWorld(V.t.copy(feet[side]));
    B[side + 'Leg'].getWorldPosition(V.k); group.worldToLocal(V.k);
    V.p.set(V.k.x + 0.12 * Math.sign(V.k.x || (side === 'Left' ? 1 : -1)), V.k.y + 0.45, V.k.z); group.localToWorld(V.p);
    for (let i = 0; i < 2; i++) solveTwoBone(B[side + 'UpLeg'], B[side + 'Leg'], foot, V.t, V.p);
    foot.parent.getWorldQuaternion(V.qp).invert(); foot.quaternion.copy(V.qp.multiply(want));
    body.root.updateMatrixWorld(true);
  }
}

// ---------- a machine station: machine + clip + measurements ----------
const clipCache = new Map();          // type -> { clip, meas } (measuring poses the skeleton: do it once)
export async function createStation(type, { player, phys, scene, slot }) {
  const def = EXERCISES[type];
  if (!clipCache.has(type)) {
    const clip = await loadExerciseClip(def.clip);
    clipCache.set(type, { clip, meas: measureClip(player, clip, def) });
  }
  const { clip, meas } = clipCache.get(type);
  const machine = createMachine(def.machine, meas.L, slot, phys);
  scene.add(machine.group);
  const local = (x, y, z) => machine.group.localToWorld(new THREE.Vector3(x, y, z));
  return {
    type, def, clip, meas, machine, slot,
    // where you stand to start / where you are put back
    usePoint: local(0, 0, machine.centre.z + machine.footprint[1] / 2 + 0.55),
    shot: { pos: local(...def.shot.pos), look: local(...def.shot.look) },
  };
}

// ---------- rep counting (shared with the pull-up) ----------
// A rep = 0 -> 1 -> 0. effortTo = the end the lifting half moves towards (0 = bench/squat push back up).
export function countReps(st, p, def, say, onRep, onSet) {
  if (st.phase === 'out' && p >= 0.9) {
    st.outDur = st.time - st.phaseStart; st.phase = 'back'; st.phaseStart = st.time;
  } else if (st.phase === 'back' && p <= 0.1) {
    st.backDur = st.time - st.phaseStart; st.phase = 'out'; st.phaseStart = st.time;
    const effort = def.effortTo === 0 ? st.backDur : st.outDur;
    const lower = def.effortTo === 0 ? st.outDur : st.backDur;
    st.reps++;
    let q = 'good';
    if (effort < 0.35 || lower < 0.35) q = 'fast';
    else if (effort >= 0.5 && effort <= 3.5 && lower >= 0.5) q = 'perfect';
    st.lastQuality = q; st.repStart = st.time;
    onRep?.(q, st);
    if (st.reps >= def.reps) {
      say('set_done'); onSet?.(st);
      st.reps = 0; st.set++;
    } else if (st.reps === def.reps - 1) say('one_more_rep');
    else if (q === 'fast') say('slower');
    else if (q === 'perfect' && st.reps % 3 === 0) say('perfect_rep');
  }
  if (st.phase === 'back' && st.time - st.lastMove > 4 && !st.nagged) { say('dont_give_up'); st.nagged = true; }
  if (st.time - st.lastMove < 0.1) st.nagged = false;
}

// ---------- the running exercise ----------
export function startExercise(station, { player, coach, onRep, onSet, level = 1 }) {
  const range = RANGE_PX * (1 + 0.15 * (level - 1));   // heavier machine = a longer mouse pull
  const { def, clip, meas, machine } = station;
  const mixer = player.mixer;
  const clipB = clip.clone(); clipB.name = clip.name + '_back';
  const aF = mixer.clipAction(clip), aB = mixer.clipAction(clipB);
  for (const a of [aF, aB]) { a.reset().play(); a.paused = true; }
  let wF = 1, p = 0;
  // vp = the progress the BODY shows. The mouse gives p in jerks (a few pixels a frame, dead stops); a real weight cannot start or stop at
  // once, so the body follows p like something heavy: a critically damped follow, a little slower on a heavier level. The path of the
  // movement is untouched, reps are still counted on p.
  let vp = 0, vv = 0, tremT = 0;
  const lag = 0.07 + 0.02 * (level - 1);
  function follow(dt) {
    if (dt <= 0) return;
    const w = 2 / lag, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), d = vp - p, t = (vv + w * d) * dt;
    vv = (vv - w * t) * e; vp = THREE.MathUtils.clamp(p + (d + t) * e, 0, 1);
    if (Math.abs(vp - p) < 1e-4 && Math.abs(vv) < 1e-3) { vp = p; vv = 0; }
  }
  // the last two reps of a set are hard: the weight shakes a little while he pushes it (only while it moves, in the pushing half)
  function shake(dt) {
    if (st.reps < def.reps - 2 || vp < 0.08 || vp > 0.92) return 0;
    const pushing = def.effortTo ? vv > 0.15 : vv < -0.15; if (!pushing) return 0;
    tremT += dt; return (Math.sin(tremT * 61) + Math.sin(tremT * 83 + 1)) * 0.0028;
  }
  const st = { p: 0, phase: 'out', reps: 0, set: 1, repStart: 0, phaseStart: 0, lastMove: 0, time: 0,
    lastQuality: null, msg: null };

  // the bar sits where the machines put it: inside the palm (same point as sampleBody's gl / gr)
  const _k1 = new THREE.Vector3(), _k2 = new THREE.Vector3(), _f = new THREE.Vector3(), _n = new THREE.Vector3();
  function gripWorld(side, out) {
    const b = player.bones; b[side + 'Hand'].getWorldPosition(out); b[side + 'HandMiddle1'].getWorldPosition(_k1); b[side + 'HandMiddle2'].getWorldPosition(_k2);
    _f.copy(_k1).sub(out).normalize(); _n.copy(_k2).sub(_k1); _n.addScaledVector(_f, -_n.dot(_f)).normalize();
    return out.lerp(_k1, 0.62).addScaledVector(_n, 0.02);
  }
  player.lock(dt => pose(dt));
  // place the body in the machine's frame
  player.root.position.copy(machine.group.position);
  player.yaw = machine.group.rotation.y;
  if (machine.deckY) player.root.position.y += machine.deckY;

  function pose(dt) {
    // half-blend follows the direction of travel
    // one half only, played forwards and backwards: the mocap "return" half never matches the "out"
    // half exactly, and every switch between them made the weights jump (props QA, 6 Dec)
    wF = 1;
    follow(dt);
    const pp = THREE.MathUtils.clamp(vp + shake(dt), 0, 1) * (def.top || 1);
    aF.time = lookup(meas.fwd, pp); aB.time = lookup(meas.back, pp);
    aF.setEffectiveWeight(wF); aB.setEffectiveWeight(1 - wF);
    player.mixerPose(0);
    player.muscles.spreadArms(0.3);
    shoulderAssist(player);
    if (def.path === 'bench') benchPath(player, machine.group, pp, gripWorld, player.muscles.level?.chest || 0);
    if (def.path === 'squat') squatForm(player);
    if (def.path === 'pecdeck') pecPath(player, machine.group, pp, meas.L, gripWorld);
    if (machine.feet) feetOnPlate(player, machine.group, machine.feet);
    applyGrip(player, def.grip);
    player.root.updateMatrixWorld(true);
    machine.update(player);
  }

  function say(key) { coach?.say(key); }

  return {
    station, st,
    get p() { return p; }, get shown() { return vp; },
    // dy = mouse pixels this frame (down = positive); keys = input state
    update(dt, dy, keys) {
      st.time += dt;
      let dp = dy * def.mouse / range;
      const kd = ((keys.back ? 1 : 0) - (keys.fwd ? 1 : 0)) * def.mouse;
      dp += kd * KEY_SPEED * dt;
      if (Math.abs(dp) > 1e-5) st.lastMove = st.time;
      p = THREE.MathUtils.clamp(p + dp, 0, 1);
      st.p = p;

      countReps(st, p, def, say, onRep, onSet);
    },
    // which way to move next, for the HUD arrow
    get nextWay() { return st.phase === 'out' ? 'out' : 'back'; },
    // the lifting contest (liftcontest.js) drives the bar itself and puts him back on the bench after standing aside
    setP(v) { p = vp = THREE.MathUtils.clamp(v, 0, 1); vv = 0; st.p = p; },
    relock() {
      player.lock(dt => pose(dt));
      player.root.position.copy(machine.group.position); player.yaw = machine.group.rotation.y;
      if (machine.deckY) player.root.position.y += machine.deckY;
    },
    stop() {
      aF.stop(); aB.stop();
      mixer.uncacheAction(clip); mixer.uncacheAction(clipB); mixer.uncacheClip(clipB);
      machine.reset();
    },
  };
}
