// Football: penalties (mouse aims, hold Space or the mouse button for power, let go to kick) and a zig-zag cone
// dribble against the clock. The kick is real mocap (CMU 10_02 "soccer - kick ball", assets/anim/Kick_Ball.json).
// Generic ball and cones only: no clubs, crests, real players or kits.
import * as THREE from 'three';
import { loadExerciseClip, applyGrip } from './exercise.js';
import { sfx } from './sfx.js';
import { createPoseKid, preloadKids } from './rival.js';
import { solveTwoBone, rotateWorld } from './cardio.js';

const R = 0.105, G = 9.81, UP = new THREE.Vector3(0, 1, 0);
const KICKS_PER_SET = 5;

// ---------------------------------------------------------------- the ball
// 12 black pentagons + grey hex seams of a truncated icosahedron, drawn into an equirect map for SphereGeometry
let ballMat = null;
function ballMaterial() {
  if (ballMat) return ballMat;
  const W = 1024, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), img = g.createImageData(W, H), px = img.data;
  const ph = (1 + Math.sqrt(5)) / 2;
  const V = [[-1, ph, 0], [1, ph, 0], [-1, -ph, 0], [1, -ph, 0], [0, -1, ph], [0, 1, ph], [0, -1, -ph], [0, 1, -ph], [ph, 0, -1], [ph, 0, 1], [-ph, 0, -1], [-ph, 0, 1]]
    .map(v => new THREE.Vector3(...v).normalize());
  const edgeDot = Math.max(...V.slice(1).map(v => v.dot(V[0])));
  // pentagon i: corner 0 points at its first neighbour; corners sit 1/3 along each icosahedron edge
  const pents = V.map(v => {
    const nb = V.find(u => u !== v && Math.abs(u.dot(v) - edgeDot) < 1e-6);
    const x = nb.clone().addScaledVector(v, -nb.dot(v)).normalize(), y = new THREE.Vector3().crossVectors(v, x);
    const corner = v.clone().multiplyScalar(2 / 3).addScaledVector(nb, 1 / 3).normalize();
    return { v, x, y, rc: Math.tan(Math.acos(corner.dot(v))) };
  });
  // hex-hex seams = the middle third of every icosahedron edge
  const seams = [];
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) if (Math.abs(V[i].dot(V[j]) - edgeDot) < 1e-6) {
    const a = V[i].clone().multiplyScalar(2 / 3).addScaledVector(V[j], 1 / 3).normalize();
    const b = V[i].clone().multiplyScalar(1 / 3).addScaledVector(V[j], 2 / 3).normalize();
    seams.push({ a, b, n: new THREE.Vector3().crossVectors(a, b).normalize(), ab: a.dot(b) });
  }
  const q = new THREE.Vector3();
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const phi = (i + 0.5) / W * Math.PI * 2, th = (j + 0.5) / H * Math.PI;
    q.set(-Math.cos(phi) * Math.sin(th), Math.cos(th), Math.sin(phi) * Math.sin(th));
    let best = pents[0], bd = -2;
    for (const p of pents) { const d = q.dot(p.v); if (d > bd) { bd = d; best = p; } }
    const gx = q.dot(best.x) / bd, gy = q.dot(best.y) / bd, r = Math.hypot(gx, gy);
    const a = Math.atan2(gy, gx), sec = ((a % (Math.PI * 2 / 5)) + Math.PI * 2 / 5) % (Math.PI * 2 / 5) - Math.PI / 5;
    const apo = best.rc * Math.cos(Math.PI / 5), inset = r * Math.cos(sec) - apo;     // < 0 inside the pentagon
    let c = 236;
    if (inset < 0) c = 24;
    if (Math.abs(inset) < 0.012) c = Math.min(c, 120);                                  // stitched pentagon edge
    for (const s of seams) {
      if (q.dot(s.a) < s.ab - 0.02 || q.dot(s.b) < s.ab - 0.02) continue;              // outside the arc
      if (Math.abs(q.dot(s.n)) < 0.009) { c = Math.min(c, 150); break; }
    }
    const k = (j * W + i) * 4; px[k] = c; px[k + 1] = c; px[k + 2] = c - (c > 200 ? 4 : 0); px[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  ballMat = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  return ballMat;
}
const ballGeo = new THREE.SphereGeometry(R, 48, 32);
function makeBall(scene, pos) {
  const mesh = new THREE.Mesh(ballGeo, ballMaterial()); mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.position.copy(pos); scene.add(mesh);
  return { mesh, pos: mesh.position, vel: new THREE.Vector3(), floor: pos.y - R, inGoal: false, resting: true };
}

// goal frame in its own coordinates: s = in front of the line (+) / inside the goal (-), x = across, y = up
function goalFrame(goal) {
  const f = new THREE.Vector3(Math.sin(goal.rotY), 0, Math.cos(goal.rotY)), l = new THREE.Vector3().crossVectors(UP, f);
  return { ...goal, f, l, depth: goal.depth ?? 1.2, pr: 0.05 };
}
const toGoal = (gf, p) => { const d = p.clone().sub(gf.pos); return { s: d.dot(gf.f), x: d.dot(gf.l), y: d.y }; };

// one physics step of the ball: gravity, ground bounce + roll, goal posts/bar/net, anything solid (stops it)
function stepBall(b, dt, goals, phys, exclude = null) {
  const n = Math.max(1, Math.ceil(b.vel.length() * dt / 0.04)), h = dt / n;
  const prev = new THREE.Vector3();
  let event = null;
  for (let k = 0; k < n; k++) {
    prev.copy(b.pos);
    b.vel.y -= G * h;
    b.vel.multiplyScalar(1 - 0.08 * h);
    b.pos.addScaledVector(b.vel, h);
    if (b.pos.y < b.floor + R) {
      b.pos.y = b.floor + R;
      if (b.vel.y < -0.8) { b.vel.y = -b.vel.y * 0.55; b.vel.x *= 0.85; b.vel.z *= 0.85; }
      else {
        b.vel.y = 0;
        const sp = Math.hypot(b.vel.x, b.vel.z), dec = Math.min(sp, 1.1 * h);
        if (sp > 0) { b.vel.x *= (sp - dec) / sp; b.vel.z *= (sp - dec) / sp; }
      }
    }
    for (const gf of goals) {
      const c = toGoal(gf, b.pos), c0 = toGoal(gf, prev);
      const posts = [[gf.w / 2], [-gf.w / 2]];
      // posts (vertical) and crossbar (along x): reflect off the round tube
      for (const [px] of posts) if (c.y < gf.h + gf.pr) {
        const dx = c.x - px, ds = c.s, d = Math.hypot(dx, ds);
        if (d < R + gf.pr && d > 1e-6) {
          const nrm = gf.l.clone().multiplyScalar(dx / d).addScaledVector(gf.f, ds / d);
          b.pos.addScaledVector(nrm, R + gf.pr - d);
          const vn = b.vel.dot(nrm); if (vn < 0) b.vel.addScaledVector(nrm, -1.6 * vn);
          event = event || 'post';
        }
      }
      if (Math.abs(c.x) < gf.w / 2) {
        const dy = c.y - gf.h, ds = c.s, d = Math.hypot(dy, ds);
        if (d < R + gf.pr && d > 1e-6) {
          const nrm = UP.clone().multiplyScalar(dy / d).addScaledVector(gf.f, ds / d);
          b.pos.addScaledVector(nrm, R + gf.pr - d);
          const vn = b.vel.dot(nrm); if (vn < 0) b.vel.addScaledVector(nrm, -1.6 * vn);
          event = event || 'bar';
        }
      }
      const c2 = toGoal(gf, b.pos);
      // over the line between the posts and under the bar = goal
      const gl0 = Math.hypot(1 / gf.depth, 1 / gf.h);
      const inBox = (c) => c.s < 0 && c.s > -gf.depth - R && Math.abs(c.x) < gf.w / 2 + R && c.y < gf.h + R && -c.s / gf.depth + c.y / gf.h < 1 + R * gl0;
      if (!b.inGoal && c0.s >= 0 && c2.s < 0 && Math.abs(c2.x) < gf.w / 2 && c2.y < gf.h) { b.inGoal = gf; event = 'goal'; }
      else if (!b.inGoal && inBox(c2) && !inBox(c0)) { b.vel.multiplyScalar(-0.2); b.pos.copy(prev); continue; }   // side or roof netting from outside
      if (b.inGoal === gf) {
        // the net catches it: the back net slopes from the crossbar down to the ground at the back; sides hold it in
        let hit = false;
        const k = -c2.s / gf.depth + c2.y / gf.h, gl = Math.hypot(1 / gf.depth, 1 / gf.h);
        if (k > 1 - R * gl) {
          const out = gf.f.clone().multiplyScalar(-1 / gf.depth).addScaledVector(UP, 1 / gf.h).divideScalar(gl);
          b.pos.addScaledVector(out, -((k - 1) / gl + R));
          const vn = b.vel.dot(out); if (vn > 0) b.vel.addScaledVector(out, -vn);
          hit = true;
        }
        if (Math.abs(c2.x) > gf.w / 2 - R) { b.pos.addScaledVector(gf.l, Math.sign(c2.x) * (gf.w / 2 - R) - c2.x); b.vel.addScaledVector(gf.l, -b.vel.dot(gf.l)); hit = true; }
        if (hit) b.vel.multiplyScalar(0.3);
      }
    }
    // fences, walls, nets of the house: stop dead (castSphere gives no normal)
    if (phys && b.vel.lengthSq() > 0.01) {
      const mv = b.pos.clone().sub(prev), len = mv.length();
      if (len > 1e-5) {
        const hit = phys.castSphere(prev, mv.divideScalar(len), len, R * 0.9, exclude);
        if (hit !== null) { b.pos.copy(prev).addScaledVector(mv, Math.max(0, hit - 0.01)); b.vel.multiplyScalar(-0.15); event = event || 'wall'; }
      }
    }
  }
  // roll / spin the mesh
  const hv = new THREE.Vector3(b.vel.x, 0, b.vel.z), sp = hv.length();
  if (sp > 1e-3) b.mesh.rotateOnWorldAxis(new THREE.Vector3().crossVectors(UP, hv).normalize(), sp * dt / R);
  b.resting = b.vel.lengthSq() < 0.0025 && b.pos.y < b.floor + R + 0.002;
  return event;
}

// a youth goal (5 x 2 m) for when the house has no pitch yet: white tube frame + net
function buildGoal(goal) {
  const gr = new THREE.Group(), white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.35, metalness: 0.2 });
  const net = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
  const tube = (a, b) => { const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, d.length(), 14), white); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(UP, d.normalize()); m.castShadow = true; gr.add(m); };
  const { w, h } = goal, dpt = goal.depth ?? 1.2, V = (x, y, z) => new THREE.Vector3(x, y, z);
  tube(V(-w / 2, 0, 0), V(-w / 2, h, 0)); tube(V(w / 2, 0, 0), V(w / 2, h, 0)); tube(V(-w / 2, h, 0), V(w / 2, h, 0));
  tube(V(-w / 2, 0, -dpt), V(w / 2, 0, -dpt)); tube(V(-w / 2, 0, -dpt), V(-w / 2, 0, 0)); tube(V(w / 2, 0, -dpt), V(w / 2, 0, 0));
  tube(V(-w / 2, h, 0), V(-w / 2, 0, -dpt)); tube(V(w / 2, h, 0), V(w / 2, 0, -dpt));
  const back = new THREE.Mesh(new THREE.PlaneGeometry(w, Math.hypot(h, dpt)), net);
  back.position.set(0, h / 2, -dpt / 2); back.rotation.x = Math.atan2(dpt, h); gr.add(back);
  for (const sx of [-1, 1]) {
    const sh = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0, h), new THREE.Vector2(dpt, 0)]);
    const side = new THREE.Mesh(new THREE.ShapeGeometry(sh), net); side.rotation.y = Math.PI / 2; side.position.set(sx * w / 2, 0, 0); gr.add(side);
  }
  gr.position.copy(goal.pos); gr.rotation.y = goal.rotY;
  return gr;
}

// ---------------------------------------------------------------- goalkeepers (the duel)
// Both arms reach for the ball while the keeper is in the air (two-bone IK blended over the real arm swing by wgt): a free real
// goalkeeper dive does not exist, so the jump is real mocap and only the arms are computed.
const _sh = new THREE.Vector3(), _tg = new THREE.Vector3(), _po = new THREE.Vector3(), _tb = new THREE.Vector3(), _hp = new THREE.Vector3();
const DOWN6 = new THREE.Vector3(0, -0.6, 0);
function reachArms(bones, root, ballPos, wgt, fwd) {
  if (wgt <= 0.001) return;
  for (const s of ['Left', 'Right']) {
    const arm = bones[s + 'Arm'], fore = bones[s + 'ForeArm'], hand = bones[s + 'Hand'];
    const q0 = arm.quaternion.clone(), q1 = fore.quaternion.clone();
    arm.getWorldPosition(_sh); _tb.copy(ballPos).sub(_sh); const len = _tb.length();
    _tg.copy(_sh).addScaledVector(_tb.normalize(), Math.min(len, 0.5));
    _po.copy(_sh).add(DOWN6).addScaledVector(fwd, -0.3);
    for (let i = 0; i < 2; i++) solveTwoBone(arm, fore, hand, _tg, _po);
    arm.quaternion.copy(q0.slerp(arm.quaternion, wgt)); fore.quaternion.copy(q1.slerp(fore.quaternion, wgt));
    root.updateMatrixWorld(true);
  }
}
// a keeper never takes his eyes off the ball: the jump clip starts with the head turned to the side (a sideways-jump drill), so neck
// (40%) and head turn towards the ball, at most 75 degrees. The face's direction in the head's own frame comes from the bind pose
// (the model faces +Z there), once per body.
const faceCache = new WeakMap(), _hq = new THREE.Quaternion(), _hf = new THREE.Vector3(), _hd = new THREE.Vector3(), _hpos = new THREE.Vector3();
function faceOf(root, head) {
  if (faceCache.has(head)) return faceCache.get(head);
  let f = null;
  root.traverse(o => { if (!f && o.isSkinnedMesh) { const i = o.skeleton.bones.indexOf(head); if (i >= 0) {
    const bind = new THREE.Matrix4().copy(o.skeleton.boneInverses[i]).invert(), q = new THREE.Quaternion().setFromRotationMatrix(bind);
    f = new THREE.Vector3(0, 0, 1).applyQuaternion(q.invert()).normalize(); } } });
  faceCache.set(head, f); return f;
}
const _rf = new THREE.Vector3();
function lookAtBall(bones, root, target) {
  const lf = faceOf(root, bones.Head); if (!lf) return;
  // only while the ball is in front of him: once it is past him (in the net) he must not twist his head round backwards
  bones.Head.getWorldPosition(_hpos); _rf.set(0, 0, 1).applyQuaternion(root.quaternion);
  const ahead = THREE.MathUtils.smoothstep(_hd.copy(target).sub(_hpos).setY(0).normalize().dot(_rf), 0.15, 0.6);
  if (ahead <= 0) return;
  for (const [b, share] of [[bones.Neck, 0.4], [bones.Head, 1]]) {
    bones.Head.getWorldQuaternion(_hq); _hf.copy(lf).applyQuaternion(_hq);
    bones.Head.getWorldPosition(_hpos); _hd.copy(target).sub(_hpos).normalize();
    const ang = Math.min(_hf.angleTo(_hd), 1.05) * ahead;
    if (ang < 0.02) continue;
    const axis = new THREE.Vector3().crossVectors(_hf, _hd).normalize();
    rotateWorld(b, _hq.setFromAxisAngle(axis, ang * share));
  }
  root.updateMatrixWorld(true);
}
// how much the arms reach: during a jump while he is off the ground; standing in the middle, as the ball comes close
function keeperReach(k, ballPos, bones) {
  if (k.side && k.t != null) return 0.85 * THREE.MathUtils.smoothstep(k.t, 0.16, 0.32) * (1 - THREE.MathUtils.smoothstep(k.t, 0.58, 0.72));
  return 0.85 * (1 - THREE.MathUtils.smoothstep(ballPos.distanceTo(bones.Hips.getWorldPosition(_hp)), 1.0, 3.0));
}
// the ball against the keeper's body and limbs (capsules round the bones): bounce it away. true when it touched him
const KEEPER_SEGS = [['Hips', 'Spine', 0.14], ['Spine', 'Neck', 0.13], ['Head', 'HeadTop_End', 0.1]];
for (const s of ['Left', 'Right']) KEEPER_SEGS.push([s + 'Arm', s + 'ForeArm', 0.055], [s + 'ForeArm', s + 'Hand', 0.045], [s + 'Hand', s + 'HandMiddle1', 0.05],
  [s + 'UpLeg', s + 'Leg', 0.075], [s + 'Leg', s + 'Foot', 0.055]);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3();
function blockBall(b, bones) {
  for (const [na, nb, r] of KEEPER_SEGS) {
    bones[na].getWorldPosition(_a); bones[nb].getWorldPosition(_b);
    _b.sub(_a); const t = THREE.MathUtils.clamp(_c.copy(b.pos).sub(_a).dot(_b) / _b.lengthSq(), 0, 1);
    _c.copy(_a).addScaledVector(_b, t);
    const d = b.pos.distanceTo(_c);
    if (d < r + R) {
      _n.copy(b.pos).sub(_c).normalize(); const vn = b.vel.dot(_n);
      if (vn < 0) { b.vel.addScaledVector(_n, -1.5 * vn).multiplyScalar(0.55); b.pos.copy(_c).addScaledVector(_n, r + R + 0.001); return na; }
    }
  }
  return null;
}

// ---------------------------------------------------------------- penalties
// slot = the penalty spot (rotY faces the goal). goal = { pos (goal-line centre, floor), rotY (mouth faces the pitch), w, h }
export async function createPenalty({ player, scene, phys, slot, goal, drawGoal }) {
  const clip = await loadExerciseClip('Kick_Ball');
  // the duel against a rival kid: his kick and both keepers' jumps are Ido's clips (rival.js createPoseKid reads player.clips).
  // Keeper_JumpA/B = CMU 141_05 "jump sideways" both ways (tools/retarget-cmu.html &face=1&airX=3: a longer leap only while airborne)
  const [jumpA, jumpB] = await Promise.all(['Keeper_JumpA', 'Keeper_JumpB'].map(loadExerciseClip));
  Object.assign(player.clips, { Kick_Ball: clip, Keeper_JumpA: jumpA, Keeper_JumpB: jumpB });
  const fwd = new THREE.Vector3(Math.sin(slot.rotY), 0, Math.cos(slot.rotY));
  goal = goal || { pos: slot.pos.clone().addScaledVector(fwd, 8), rotY: slot.rotY + Math.PI, w: 5.0, h: 2.0 };
  const gf = goalFrame(goal);
  const group = new THREE.Group();
  const goalMesh = drawGoal ? buildGoal(goal) : null; if (goalMesh) scene.add(goalMesh);
  // the kick, measured once: the right toe at its fastest = contact. Where it is (root space) and where it moves.
  const mixer = player.mixer, a = mixer.clipAction(clip);
  const others = mixer._actions.filter(x => x !== a).map(x => [x, x.getEffectiveWeight()]);
  others.forEach(([x]) => x.setEffectiveWeight(0));
  a.reset().play(); a.paused = true; a.setEffectiveWeight(1);
  const saved = player.root.position.clone(), savedQ = player.root.quaternion.clone();
  player.root.position.set(0, 0, 0); player.root.quaternion.identity();
  const toe = t => { a.time = t; mixer.update(0); player.root.updateMatrixWorld(true); return player.bones.RightToeBase.getWorldPosition(new THREE.Vector3()); };
  let tc = 0, best = 0, prevT = toe(0);
  for (let t = 1 / 60; t < clip.duration; t += 1 / 60) { const p = toe(t), v = p.distanceTo(prevT) * 60; if (v > best && p.y < 0.2) { best = v; tc = t; } prevT = p; }
  const contact = toe(tc), swing = toe(tc + 1 / 60).sub(toe(tc - 1 / 60)).setY(0).normalize();
  const swingYaw = Math.atan2(swing.x, swing.z);
  others.forEach(([x, w]) => x.setEffectiveWeight(w)); a.stop();
  player.root.position.copy(saved); player.root.quaternion.copy(savedQ); player.root.rotation.set(0, player.yaw, 0);

  const spot = slot.pos.clone().setY(slot.pos.y + R);
  const ball = makeBall(scene, spot);
  // aim marker on the goal mouth + a training target (hit it = perfect)
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false });
  const aimRing = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.2, 40), ringMat); aimRing.visible = false; scene.add(aimRing);
  const tgtMat = new THREE.MeshBasicMaterial({ color: 0xffb52e, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  const target = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 48), tgtMat); target.visible = false; scene.add(target);
  const onGoal = (x, y, out = new THREE.Vector3()) => out.copy(gf.pos).addScaledVector(gf.l, x).addScaledVector(UP, y).addScaledVector(gf.f, 0.02);
  for (const m of [aimRing, target]) m.lookAt(m.position.clone().add(gf.f));
  const toGoalDir = gf.pos.clone().sub(spot).setY(0).normalize();
  const goalYaw = Math.atan2(toGoalDir.x, toGoalDir.z);
  // stand so that the foot swings towards the goal and meets the ball at contact
  const kickYaw = goalYaw - swingYaw;
  const rootAt = () => { const off = contact.clone().setY(0).applyAxisAngle(UP, kickYaw); return spot.clone().setY(slot.pos.y).sub(off).addScaledVector(toGoalDir, -R * 0.6); };
  const machine = { group, centre: new THREE.Vector3(), footprint: [1.2, 1.2], physColliders: [], solids: [],
    setLevel() {},
    dispose(sc) { sc.remove(ball.mesh); sc.remove(aimRing); sc.remove(target); if (goalMesh) sc.remove(goalMesh); } };
  group.position.copy(slot.pos); group.rotation.y = slot.rotY;
  // camera behind his back on the run-up line (the CMU kicker comes in at an angle), goal in view
  const facing = new THREE.Vector3(Math.sin(kickYaw), 0, Math.cos(kickYaw));
  const camPos = rootAt().addScaledVector(facing, -2.4).addScaledVector(toGoalDir, -0.8).add(new THREE.Vector3(0, 1.55, 0));
  const camLook = gf.pos.clone().add(new THREE.Vector3(0, 0.7, 0)).lerp(spot, 0.3);

  return {
    kind: 'football', type: 'penalty', name: 'פנדלים', machine, slot, def: null,
    gains: { legs: 1, abs: 0.3 },
    usePoint: spot.clone().setY(slot.pos.y).addScaledVector(toGoalDir, -1.6),
    shot: { pos: camPos, look: camLook },
    ball, goalFrame: gf, kickTime: tc,
    start({ coach, hud, onRep, onSet, best, race, fade, camera, shot: setShot }) {
      preloadKids();                                   // the duel kid is ready when R is pressed
      const st = { kicks: 0, goals: 0, perfect: 0, phase: 'aim', power: 0, powerT: 0, t: 0, ax: 0, ay: 0.9, tx: 0, ty: 0, result: null };
      const newTarget = () => {
        const sx = Math.random() < 0.5 ? -1 : 1, hi = Math.random() < 0.5;
        st.tx = sx * (gf.w / 2 - 0.65); st.ty = hi ? gf.h - 0.55 : 0.55;
        onGoal(st.tx, st.ty, target.position); target.visible = true;
      };
      const resetBall = () => { ball.pos.copy(spot); ball.vel.set(0, 0, 0); ball.inGoal = false; ball.mesh.rotation.set(0, 0, 0); };
      resetBall(); newTarget();
      const idle = player.clips.Idle_A, ia = mixer.clipAction(idle);
      const kick = mixer.clipAction(clip); kick.setLoop(THREE.LoopOnce, 1); kick.clampWhenFinished = true;
      // Ido in goal (the duel): the real side jumps; paused at 0 = ready on the line
      const keepActs = { 1: mixer.clipAction(jumpA), [-1]: mixer.clipAction(jumpB) };
      for (const a of Object.values(keepActs)) { a.reset().play(); a.paused = true; a.setEffectiveWeight(0); }
      let kw = 0, keep = null;                         // keep = { side: -1 | 0 | 1, t: null | seconds into his jump }
      ia.reset().play(); kick.stop();
      const hipsOff = new THREE.Vector3();
      player.lock(dt => {
        if (keep) {
          ia.setEffectiveWeight(0); kick.setEffectiveWeight(0);
          const a = keepActs[keep.side] || keepActs[1];
          for (const x of Object.values(keepActs)) x.setEffectiveWeight(x === a ? 1 : 0);
          a.time = Math.max(0, keep.t ?? 0);
          player.mixerPose(0); player.root.updateMatrixWorld(true);
          reachArms(player.bones, player.root, ball.pos, keeperReach(keep, ball.pos, player.bones), gf.f);
          lookAtBall(player.bones, player.root, ball.pos);
          applyGrip(player, 0.35);
          return;
        }
        for (const x of Object.values(keepActs)) x.setEffectiveWeight(0);
        // the real follow-through leans far back (reads as sitting down from behind): 0.3 s after contact freeze it and
        // blend back to standing while the root slides under the hips, so the body stays where the kick left it
        if (st.phase === 'flight' && !st.recover && kick.time >= tc + 0.3) {
          player.bones.Hips.getWorldPosition(hipsOff).sub(player.root.position).setY(0);
          st.recover = { R0: player.root.position.clone(), O: hipsOff.clone() }; kick.paused = true;
        }
        if (st.recover) { kw = Math.max(0, kw - dt / 0.45); player.root.position.copy(st.recover.R0).addScaledVector(st.recover.O, 1 - kw); }
        else if (st.phase === 'kick' || st.phase === 'flight') kw = Math.min(1, kw + dt / 0.12); else kw = Math.max(0, kw - dt / 0.3);
        ia.setEffectiveWeight(1 - kw); kick.setEffectiveWeight(kw);
        player.mixerPose(dt);
      });
      const place = () => { player.root.position.copy(rootAt()); player.yaw = kickYaw; player.ch.teleport(player.root.position.x, player.root.position.y, player.root.position.z); };
      place();
      aimRing.visible = true;
      hud.toast('בעטו לשער!', 'big');
      hud.later('R = פנדלים נגד ילד', 'good', 1400);
      const help = '<b>עכבר</b> לכוון · להחזיק <b>רווח</b> או <b>לחצן</b> = כוח · לשחרר = בעיטה · <b>R</b> פנדלים נגד ילד · <b>E</b> לסיים';
      let held = false;
      // aiming and the power bar; true the moment he lets go (the run-up starts)
      function aimStep(dt, dx, dy, down) {
        st.ax = THREE.MathUtils.clamp(st.ax + dx * 0.004, -gf.w / 2 - 0.6, gf.w / 2 + 0.6);
        st.ay = THREE.MathUtils.clamp(st.ay - dy * 0.004, 0.1, gf.h + 0.6);
        if (down) { held = true; st.powerT += dt; st.power = 0.5 - 0.5 * Math.cos(st.powerT * Math.PI / 0.8); return false; }
        if (!held) return false;
        held = false; st.phase = 'kick'; st.t = 0;
        kick.reset().play(); kick.time = Math.max(0, tc - 1.05);   // from the start of the run-up
        return true;
      }
      // the ball leaves the spot for (tx, ty) on the goal mouth at power pw (0..1)
      function launch(tx, ty, pw) {
        const aim = onGoal(tx, ty), dist = Math.hypot(aim.x - ball.pos.x, aim.z - ball.pos.z);
        const v = 9 + 13 * pw, T = dist / v;
        ball.vel.set((aim.x - ball.pos.x) / T, (aim.y - ball.pos.y + 0.5 * G * T * T) / T, (aim.z - ball.pos.z) / T);
        sfx.play('kick', { vol: 0.4 + 0.45 * pw });
      }
      // his foot meets the ball: launch it towards the aim (too much power = over the bar, a bit of spread). true at that moment
      function idoContact() {
        if (st.phase !== 'kick' || kick.time < tc) return false;
        st.phase = 'flight'; st.t = 0;
        const pw = st.power, spread = 0.12 + 0.5 * Math.max(0, pw - 0.85);
        const tx = st.ax + (Math.random() - 0.5) * spread * 2, ty = st.ay + (Math.random() - 0.5) * spread + Math.max(0, pw - 0.88) * 9;
        launch(tx, ty, pw);
        st.result = null; st.hitTarget = Math.hypot(tx - st.tx, ty - st.ty) < 0.45;
        return true;
      }

      // ---- the duel: a shoot-out against a rival kid (R). 5 kicks each, taking turns (Ido first), then sudden death. When Ido
      // shoots the kid keeps goal (he guesses a side, better with every duel you win); when the kid shoots Ido keeps goal
      // (A / left or D / right before the kick, nothing = stays in the middle). Both keepers = the real side jump + arms reaching.
      let cs = null, rKey = false, busyFade = false, toastT = null;
      const later = (msg, kind, ms) => { clearTimeout(toastT); toastT = setTimeout(() => hud.toast(msg, kind), ms); };   // one pending toast: a new message cancels it
      const fov0 = camera?.fov;
      // 'shoot' = zoomed on the goal · 'keep' = wide (he jumps 0.8 m sideways right in front of the camera) · else the normal view
      const zoom = m => { if (camera && fov0) { camera.fov = m === 'shoot' ? 30 : m === 'keep' ? 74 : fov0; camera.updateProjectionMatrix(); } };
      const swap = fn => { busyFade = true; const r = fade ? fade(fn) : (fn(), null); Promise.resolve(r).then(() => { busyFade = false; }); };
      // the keeper stands a little off the line (like kids in a yard), so the camera inside the goal mouth sees him from behind
      const keepAt = gf.pos.clone().addScaledVector(gf.f, 0.65).setY(slot.pos.y), keepYaw = Math.atan2(gf.f.x, gf.f.z);
      // Ido in goal: from the goal mouth just under the bar (the net slopes down right behind it), over his head, towards the kid
      const keeperShot = { pos: gf.pos.clone().addScaledVector(gf.f, -0.05).addScaledVector(gf.l, 0.25).add(new THREE.Vector3(0, 1.62, 0)),
        look: spot.clone().add(new THREE.Vector3(0, 0.25, 0)) };
      // Ido shoots: from behind the ball, high, so he is at the bottom of the picture and the goal and the keeper are big (zoomed)
      const shooterShot = { pos: spot.clone().addScaledVector(toGoalDir, -4.6).addScaledVector(gf.l, 0.35).add(new THREE.Vector3(0, 1.85, 0)),
        look: gf.pos.clone().add(new THREE.Vector3(0, 0.75, 0)) };
      const LRI = s => '⁦' + s + '⁩';
      const score = () => `עידו ${LRI(cs.score.ido)} · ${cs.kid.name} ${LRI(cs.score.kid)}`;
      const kidHip = new THREE.Vector3();
      function kidKick(kid) {                          // where he stands and which way he faces so his foot meets the ball (like Ido)
        const a = kid.only('Kick_Ball'); a.paused = true;
        kid.root.position.set(0, 0, 0); kid.root.rotation.set(0, 0, 0);
        const toe = t => { a.time = t; kid.pose(0); kid.root.updateMatrixWorld(true); return kid.bones.RightToeBase.getWorldPosition(new THREE.Vector3()); };
        const c = toe(tc), sw = toe(tc + 1 / 60).sub(toe(tc - 1 / 60)).setY(0).normalize();
        const yaw = goalYaw - Math.atan2(sw.x, sw.z);
        return { yaw, at: spot.clone().setY(slot.pos.y).sub(c.setY(0).applyAxisAngle(UP, yaw)).addScaledVector(toGoalDir, -R * 0.6) };
      }
      function posKid(dt) {
        const kid = cs.kid;
        if (kid.mode === 'keep') {
          const a = kid.only(cs.guess === -1 ? 'Keeper_JumpB' : 'Keeper_JumpA'); a.paused = true; a.time = Math.max(0, cs.keepT ?? 0);
          kid.pose(0); kid.root.updateMatrixWorld(true);
          reachArms(kid.bones, kid.root, ball.pos, keeperReach({ side: cs.guess, t: cs.keepT }, ball.pos, kid.bones), gf.f);
          lookAtBall(kid.bones, kid.root, ball.pos);
        } else {                                       // his kick from the start of the run-up; after the follow-through he settles
          const a = kid.act('Kick_Ball'), i = kid.act('Idle_A');
          kid.act('Keeper_JumpA').setEffectiveWeight(0); kid.act('Keeper_JumpB').setEffectiveWeight(0);
          if (!cs.recover && cs.kt >= tc + 0.3) {
            a.time = tc + 0.3; a.setEffectiveWeight(1); i.setEffectiveWeight(0); kid.pose(0); kid.root.updateMatrixWorld(true);
            kid.bones.Hips.getWorldPosition(kidHip).sub(kid.root.position).setY(0);
            cs.recover = { R0: kid.root.position.clone(), O: kidHip.clone(), w: 1 };
          }
          let wk = 1;
          if (cs.recover) { cs.recover.w = Math.max(0, cs.recover.w - dt / 0.45); wk = cs.recover.w; kid.root.position.copy(cs.recover.R0).addScaledVector(cs.recover.O, 1 - wk); }
          a.paused = true; a.time = Math.min(cs.recover ? tc + 0.3 : cs.kt, clip.duration);
          a.setEffectiveWeight(wk); i.setEffectiveWeight(1 - wk); i.paused = false;
          kid.pose(dt); kid.root.updateMatrixWorld(true);
        }
        kid.hands?.('relax');
      }
      function setTurn(turn) {
        cs.turn = turn; cs.phase = turn === 'ido' ? 'idoAim' : 'kidWait';
        swap(() => {
          if (!cs) return;
          const kid = cs.kid;
          resetBall(); cs.touched = false; cs.wood = false; cs.t = 0; cs.keepT = null; cs.guess = 0; cs.recover = null;
          kick.stop(); kick.paused = false; kw = 0; st.recover = null; st.power = 0; st.powerT = 0; held = false;
          if (turn === 'ido') {
            keep = null; st.phase = 'aim'; place();
            kid.root.position.copy(keepAt); kid.root.rotation.set(0, keepYaw, 0); kid.mode = 'keep';
            setShot?.(shooterShot); zoom('shoot'); aimRing.visible = true;
          } else {
            keep = { side: 0, t: null }; st.phase = 'keep';
            player.root.position.copy(keepAt); player.yaw = keepYaw; player.ch.teleport(keepAt.x, keepAt.y, keepAt.z);
            kid.root.position.copy(cs.kk.at); kid.root.rotation.set(0, cs.kk.yaw, 0); kid.mode = 'kick'; cs.kt = tc - 1.05;
            setShot?.(keeperShot); zoom('keep'); aimRing.visible = false;
          }
          posKid(0); kid.root.visible = true;
        });
      }
      function startDuel() {
        const w = race?.wins?.() || 0;
        const kid = createPoseKid({ player, scene, index: w + 1 });
        kid.root.visible = false;                      // shown behind the fade
        cs = { kid, kk: kidKick(kid), n: { ido: 0, kid: 0 }, score: { ido: 0, kid: 0 }, turn: 'ido', phase: 'idoAim', t: 0,
          skill: Math.min(0.7, 0.34 + 0.06 * w), guess: 0, keepT: null, touched: false, wood: false, kt: 0, recover: null };
        target.visible = false;
        hud.toast(`פנדלים נגד ${kid.name}!`, 'big'); coach?.say('start_pen');
        later(`${LRI(5)} בעיטות לכל אחד · אתה ראשון`, 'good', 900);
        setTurn('ido');
      }
      function backToTraining(msg) {
        const kid = cs?.kid; cs = null; hud.cardio(false); clearTimeout(toastT);
        swap(() => {
          kid?.hide(); keep = null; kick.stop(); kick.paused = false; kw = 0; st.recover = null; held = false;
          st.phase = 'aim'; st.power = 0; st.powerT = 0; st.t = 0;
          resetBall(); newTarget(); place(); setShot?.(null); zoom(false); aimRing.visible = true;
        });
        if (msg) hud.toast(msg, 'good');
      }
      // who has won already (also before the 5th kick, when the other cannot catch up any more); null = go on
      function decided() {
        const a = cs.score.ido, b = cs.score.kid, na = cs.n.ido, nb = cs.n.kid;
        if (na <= 5 && nb <= 5) {
          if (a + (5 - na) < b) return 'kid';
          if (b + (5 - nb) < a) return 'ido';
          if (na < 5 || nb < 5) return null;
        }
        return na === nb && a !== b ? (a > b ? 'ido' : 'kid') : null;   // sudden death: after each pair of kicks
      }
      function endDuel(w) {
        cs.phase = 'done'; cs.t = 0; clearTimeout(toastT);
        const name = cs.kid.name, sc = score();
        race?.finish?.(w === 'ido' ? 'win' : 'lose', name);
        hud.toast(w === 'ido' ? `ניצחת את ${name} בפנדלים! ${sc}` : `${name} ניצח בפנדלים · ${sc} · עוד פעם?`, w === 'ido' ? 'big' : 'good');
        coach?.say(w === 'ido' ? 'win' : 'lose');
      }
      function shotDone(shooter, goal) {
        cs.n[shooter]++; if (goal) cs.score[shooter]++; clearTimeout(toastT);
        const kidName = cs.kid.name;
        if (goal) hud.toast(shooter === 'ido' ? 'גול!' : `${kidName} הבקיע`, shooter === 'ido' ? 'big' : '');
        else if (cs.touched) hud.toast(shooter === 'ido' ? `${kidName} עצר!` : 'עצרת!', shooter === 'kid' ? 'big' : '');
        else hud.toast(cs.wood ? 'בקורה!' : 'החטאה', '');
        if (shooter === 'ido') onRep?.(goal ? 'good' : 'fast');
        else if (!goal && cs.touched) sfx.play('reward', { vol: 0.35 });
        const w = decided();
        if (w) { endDuel(w); return; }
        later(score(), 'good', 900);
        setTurn(cs.n.ido > cs.n.kid ? 'kid' : 'ido');
      }
      function kidShoot() {                            // he picks a spot (now and then he misses: wide or over)
        const side = Math.random() < 0.5 ? -1 : 1;
        let tx = side * (0.3 + Math.random() * (gf.w / 2 - 0.55)), ty = 0.2 + Math.random() * (gf.h - 0.65);
        if (Math.random() < 0.12) { if (Math.random() < 0.5) tx = side * (gf.w / 2 + 0.3 + Math.random() * 0.5); else ty = gf.h + 0.3 + Math.random() * 0.4; }
        launch(tx, ty, 0.45 + Math.random() * 0.35);
      }
      function fly(dt, keeperBones, shooter) {
        const ev = stepBall(ball, dt, [gf], phys, player.ch.collider);
        if (ev === 'post' || ev === 'bar') { sfx.play('post', { vol: 0.55 }); cs.wood = true; }
        if (!cs.touched && !ball.inGoal && blockBall(ball, keeperBones)) { cs.touched = true; sfx.play('kick', { vol: 0.3, rate: 0.8 }); }
        if (cs.t > 2.2 && (ball.resting || cs.t > 3.4)) shotDone(shooter, !!ball.inGoal);
      }
      function panel() {
        const ido = cs.turn === 'ido', round = ido ? cs.n.ido + 1 : cs.n.kid + 1;
        const rt = round <= 5 ? `בעיטה ${LRI(round + '/5')}` : 'מוות פתאומי';
        const help = ido ? `${score()} · ${rt} · <b>עכבר</b> לכוון · להחזיק <b>רווח</b> = כוח · <b>R</b> לבטל`
          : `${score()} · ${rt} · אתה בשער: <b>A</b> או <b>←</b> קפיצה שמאלה · <b>D</b> או <b>→</b> ימינה · כלום = נשאר באמצע`;
        hud.cardio(true, { kmh: cs.score.ido, unit: 'גולים', title: `פנדלים נגד ${cs.kid.name}`, lo: ido ? 0.55 : 0, hi: ido ? 0.85 : 0,
          cur: ido ? st.power : 0, prog: Math.min(1, (cs.n.ido + cs.n.kid) / 10), inZone: ido ? st.power > 0.55 && st.power < 0.85 : true, help });
      }
      function duel(dt, dy, keys, ext) {
        if (busyFade) return;
        cs.t += dt;
        if (cs.phase === 'done') { posKid(dt); if (cs.t > 2.8) backToTraining(); return; }
        if (cs.turn === 'ido') {
          const dx = ext?.inp?.dx || 0, down = !!(ext?.keys?.has('Space') || keys.dragging);
          if (st.phase === 'aim' && aimStep(dt, dx, dy, down)) {
            // he guesses the moment you run up: right more often the more duels you have won
            const side = Math.abs(st.ax) < 0.45 ? 0 : Math.sign(st.ax), others = [-1, 0, 1].filter(x => x !== side);
            cs.guess = Math.random() < cs.skill ? side : others[Math.floor(Math.random() * 2)];
          }
          onGoal(st.ax, st.ay, aimRing.position);
          if (st.phase === 'kick' && cs.guess && cs.keepT === null && kick.time >= tc - 0.2) cs.keepT = 0;
          if (idoContact()) { cs.phase = 'idoFly'; cs.t = 0; aimRing.visible = false; if (cs.guess && cs.keepT === null) cs.keepT = 0; }
          if (cs.keepT !== null) cs.keepT += dt;
          posKid(dt);
          if (cs.phase === 'idoFly') fly(dt, cs.kid.bones, 'ido');
        } else {
          // Ido picks a side before the kick (his left = the screen's left, the camera is behind him)
          const k = ext?.keys, pick = k?.has('KeyA') || k?.has('ArrowLeft') ? 1 : k?.has('KeyD') || k?.has('ArrowRight') ? -1 : 0;
          if (pick && !keep.side && keep.t === null) keep.side = pick;
          if (cs.phase === 'kidWait' && cs.t > 1.3) cs.phase = 'kidRun';
          if (cs.phase !== 'kidWait') cs.kt += dt;
          if (keep.side && keep.t === null && (cs.kt >= tc - 0.2 || cs.phase === 'kidFly')) keep.t = 0;
          if (keep.t !== null) keep.t += dt;
          if (cs.phase === 'kidRun' && cs.kt >= tc) { kidShoot(); cs.phase = 'kidFly'; cs.t = 0; }
          posKid(dt);
          if (cs.phase === 'kidFly') fly(dt, player.bones, 'kid');
        }
        if (cs?.phase !== 'done' && cs) panel();
      }

      return {
        st,
        get duel() { return cs; },
        update(dt, dy, keys, ext) {
          st.t += dt;
          keys.jump = false;                                   // Space is the power here, never a jump after leaving
          const rDown = !!ext?.keys?.has('KeyR');
          if (rDown && !rKey && !busyFade) { if (cs && cs.phase !== 'done') backToTraining('הפנדלים בוטלו'); else if (!cs) startDuel(); }
          rKey = rDown;
          if (cs) { duel(dt, dy, keys, ext); return; }
          if (busyFade) return;
          const dx = ext?.inp?.dx || 0;
          const down = !!(ext?.keys?.has('Space') || keys.dragging);
          if (st.phase === 'aim') aimStep(dt, dx, dy, down);
          onGoal(st.ax, st.ay, aimRing.position);
          idoContact();
          if (st.phase === 'flight') {
            const ev = stepBall(ball, dt, [gf], phys, player.ch.collider);
            if (ev === 'goal' && !st.result) st.result = st.hitTarget ? 'perfect' : 'goal';
            if (ev === 'post' || ev === 'bar') sfx.play('post', { vol: 0.55 });
            if ((ev === 'post' || ev === 'bar') && !st.result) { st.hitWood = true; }
            if (st.t > 2.4 && (ball.resting || st.t > 4)) {
              st.kicks++;
              if (st.result) {
                st.goals++;
                if (st.result === 'perfect') { st.perfect++; onRep?.('perfect'); onRep?.('perfect'); hud.toast('גול בול למטרה!', 'big'); coach?.say('perfect_rep'); }
                else { onRep?.('good'); hud.toast('גול!', 'big'); }
              } else hud.toast(st.hitWood ? 'בקורה!' : 'החטאה · עוד אחד', '');
              st.hitWood = false;
              if (st.kicks % KICKS_PER_SET === 0) {
                const g = st.goals;
                if (!best.penalty || g > best.penalty) { best.penalty = g; setTimeout(() => hud.toast(`שיא חדש! ${'⁦' + g + '/' + KICKS_PER_SET + '⁩'} גולים`, 'big'), 1200); }
                onSet?.(st); coach?.say('set_done'); st.goals = 0;
              }
              st.phase = 'reset'; st.t = 0; hud.fade(true);            // next kick from the start, under a short fade
            }
          } else if (st.phase === 'kick') stepBall(ball, 0, [gf], null);
          if (st.phase === 'reset' && st.t > 0.3) {
            st.phase = 'aim'; st.power = 0; st.powerT = 0;
            resetBall(); newTarget(); kick.stop(); kick.paused = false; kw = 0; st.recover = null; place();
            hud.fade(false);
          }
          hud.cardio(true, { kmh: st.goals, unit: 'גולים', title: 'פנדלים', lo: 0.55, hi: 0.85, cur: st.power, prog: (st.kicks % KICKS_PER_SET) / KICKS_PER_SET,
            inZone: st.power > 0.55 && st.power < 0.85, help });
        },
        stop() {
          if (cs) { cs.kid.hide(); cs = null; }
          keep = null; zoom(false); for (const x of Object.values(keepActs)) { x.setEffectiveWeight(0); x.stop(); }
          aimRing.visible = false; target.visible = false; kick.stop(); kick.paused = false; ia.setEffectiveWeight(0); resetBall(); hud.cardio(false); if (st.phase === 'reset') hud.fade(false);
        },
      };
    },
  };
}

// ---------------------------------------------------------------- cones: zig-zag dribble against the clock
const coneGeo = new THREE.LatheGeometry([[0.001, 0.23], [0.025, 0.23], [0.075, 0.03], [0.13, 0.025], [0.13, 0], [0.001, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 32).translate(0, 0.012, 0);
const coneMat = new THREE.MeshPhysicalMaterial({ color: 0xff6a13, roughness: 0.45, clearcoat: 0.3 });

export function createCones({ player, scene, phys, slot, cones, area }) {
  const fwd = new THREE.Vector3(Math.sin(slot.rotY), 0, Math.cos(slot.rotY)), side = new THREE.Vector3().crossVectors(UP, fwd);
  cones = cones?.length ? cones : [0, 1, 2, 3, 4, 5].map(i => slot.pos.clone().addScaledVector(fwd, 1.5 + 1.6 * i).addScaledVector(side, i % 2 ? -0.9 : 0.9));
  const meshes = cones.map(p => { const m = new THREE.Mesh(coneGeo, coneMat); m.position.copy(p); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; });
  const along = p => p.clone().sub(slot.pos).dot(fwd), across = p => p.clone().sub(slot.pos).dot(side);
  const coneS = cones.map(along), coneX = cones.map(across), finishS = Math.max(...coneS) + 1.6;
  const startLine = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.1), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  startLine.rotation.x = -Math.PI / 2; startLine.rotation.z = -slot.rotY; startLine.position.copy(slot.pos); startLine.position.y += 0.01; scene.add(startLine);
  const finishLine = startLine.clone(); finishLine.position.copy(slot.pos).addScaledVector(fwd, finishS); finishLine.position.y += 0.01; scene.add(finishLine);
  const ball = makeBall(scene, slot.pos.clone().addScaledVector(fwd, 0.5).setY(slot.pos.y + R));
  const machine = { group: new THREE.Group(), centre: new THREE.Vector3(), footprint: [0, 0], physColliders: [], solids: [],
    setLevel() {},
    dispose(sc) { meshes.forEach(m => sc.remove(m)); sc.remove(startLine); sc.remove(finishLine); sc.remove(ball.mesh); } };
  machine.group.position.copy(slot.pos);
  return {
    kind: 'track', type: 'cones', name: 'כדרור בין קונוסים', machine, slot, def: null,
    gains: { legs: 0.8, abs: 0.4 },
    usePoint: slot.pos.clone().addScaledVector(fwd, -0.6),
    shot: null, ball, cones,
    start({ coach, hud, onRep, onSet, best }) {
      const st = { running: false, t: 0, next: 0, penalty: 0, knocked: new Set() };
      const reset = () => {
        st.running = false; st.t = 0; st.next = 0; st.penalty = 0; st.knocked.clear();
        meshes.forEach((m, i) => { m.position.copy(cones[i]); m.rotation.set(0, 0, 0); });
        ball.pos.copy(slot.pos).addScaledVector(fwd, -0.2).setY(slot.pos.y + R); ball.vel.set(0, 0, 0);
      };
      reset();
      hud.toast('כדררו בין הקונוסים · מבחוץ לכל קונוס!', 'big');
      const lastP = player.root.position.clone(), pv = new THREE.Vector3();
      return {
        st, free: true,
        update(dt) {
          // player velocity (for the touches)
          pv.copy(player.root.position).sub(lastP).divideScalar(Math.max(dt, 1e-4)).setY(0); lastP.copy(player.root.position);
          // dribbling (close control, like a real football game): while he runs with the ball near his feet it stays
          // just ahead of them, with a small surge on every touch; stop running and it rolls on a little and stops
          const toBall = ball.pos.clone().sub(player.root.position).setY(0), d = toBall.length(), sp = pv.length();
          st.touch = (st.touch || 0) + dt * Math.max(1.6, sp * 0.9);
          if (d < 1.2 && sp > 0.3) {
            const head = pv.clone().normalize(), surge = 0.1 * Math.max(0, Math.sin(st.touch * Math.PI * 2));
            const ph = Math.floor(st.touch); if (ph !== st.touchN) { st.touchN = ph; sfx.play('kick', { vol: 0.12 + 0.04 * sp, rate: 1.15 }); }   // a light touch on every surge
            const target = player.root.position.clone().addScaledVector(head, 0.42 + surge).setY(ball.pos.y);
            const want = head.multiplyScalar(sp).addScaledVector(target.sub(ball.pos).setY(0), 5);
            const k = 1 - Math.exp(-9 * dt);
            ball.vel.x += (want.x - ball.vel.x) * k; ball.vel.z += (want.z - ball.vel.z) * k;
          }
          stepBall(ball, dt, [], phys, player.ch.collider);
          if (area) { const c = ball.pos.clone().clamp(area.min, area.max); if (c.x !== ball.pos.x || c.z !== ball.pos.z) { ball.pos.x = c.x; ball.pos.z = c.z; ball.vel.set(0, 0, 0); } }
          // cones: knocked by ball or feet = +1 s
          meshes.forEach((m, i) => {
            if (st.knocked.has(i)) return;
            const hitBall = Math.hypot(ball.pos.x - m.position.x, ball.pos.z - m.position.z) < R + 0.11;
            const hitFoot = Math.hypot(player.root.position.x - m.position.x, player.root.position.z - m.position.z) < 0.2;
            if (hitBall || hitFoot) {
              st.knocked.add(i); const away = (hitBall ? ball.pos : player.root.position).clone().sub(m.position).setY(0).normalize();
              m.rotateOnWorldAxis(new THREE.Vector3().crossVectors(UP, away).normalize(), -1.3); m.position.addScaledVector(away, -0.12);
              if (st.running) { st.penalty += 1; hud.toast('נגעת בקונוס +1', ''); }
            }
          });
          const s = along(ball.pos);
          if (!st.running && st.next === 0 && s > 0.05 && along(player.root.position) > -0.2) { st.running = true; st.t = 0; }
          if (st.running) {
            st.t += dt;
            // the ball has to go round each cone on its outer side
            if (st.next < cones.length && s > coneS[st.next]) {
              const ok = Math.sign(across(ball.pos) - coneX[st.next]) === Math.sign(coneX[st.next]);
              if (ok) onRep?.('good'); else { st.penalty += 2; hud.toast('מהצד השני של הקונוס! +2', ''); }
              st.next++;
            }
            if (s > finishS) {
              const sec = Math.round((st.t + st.penalty) * 10) / 10, isBest = !best.cones || sec < best.cones;
              if (isBest) best.cones = sec;
              hud.toast(isBest ? `שיא חדש! ${'⁦' + sec + '⁩'} שניות` : `${'⁦' + sec + '⁩'} שניות`, 'big');
              onRep?.('perfect'); coach?.say(isBest ? 'record' : 'set_done'); onSet?.(st);
              setTimeout(reset, 1800); st.running = false; st.next = cones.length + 1;
            }
          }
          if (!st.running && along(player.root.position) < -0.4 && st.next > cones.length) reset();
          hud.cardio(true, { kmh: Math.floor(st.t + st.penalty), unit: 'שניות', title: 'כדרור בין קונוסים', lo: 0, hi: 0,
            cur: Math.min(1, st.next / cones.length), prog: Math.min(1, st.next / cones.length), inZone: true,
            help: `קונוס ${'⁦' + Math.min(cones.length, st.next + 1) + '/' + cones.length + '⁩'} · דוחפים את הכדור בריצה · <b>E</b> לסיים` });
        },
        stop() { hud.cardio(false); reset(); },
      };
    },
  };
}
