// Everything that makes Ido look alive on top of the mocap clips while he walks around (never during an exercise):
//   breathing (deeper after a run) · the head follows where the player looks · the body leans into turns and into speeding up / braking ·
//   the knees take the landing after a jump · small one-off moves while he waits, and celebrations (emotes).
// All of it is added to the bones AFTER player.mixerPose(), which puts the clip's own pose back every frame, so nothing piles up.
import * as THREE from 'three';
import { rotateWorld } from './cardio.js';

const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;
const UP = new THREE.Vector3(0, 1, 0);
const EMOTES = {
  shake: { clip: 'Idle_ShakeOff', fade: 0.45 },
  arms: { clip: 'Idle_FoldArms', fade: 0.5 },
  pump: { clip: 'Victory_Fist_Pump', fade: 0.25, fist: 1 },
  jump: { clip: 'Victory', fade: 0.2, fist: 0.45 },
  cheer: { clip: 'Cheering_Two_Hands', fade: 0.25, fist: 0.4, loops: 2 },
  flex: { clip: 'Biceps_Pose', fade: 0.35, fist: 1 },
  wave: { clip: 'Greeting', fade: 0.35 }, clap: { clip: 'Clapping', fade: 0.25, loops: 2 }, dance: { clip: 'Dance_Simple', fade: 0.25, loops: 4 }, dab: { clip: 'Dab', fade: 0.2 },
  pumpdance: { clip: 'Dance_Arm_Pump', fade: 0.25, fist: 0.6, loops: 3 }, kick: { clip: 'Kick_Side', fade: 0.18, fist: 0.8 }, flip: { clip: 'Backflip', fade: 0.12, fist: 0.5 },
};

export function createBodyLife({ root, scaler, bones, clips, mixer }) {
  const q = new THREE.Quaternion(), ax = new THREE.Vector3(), side = new THREE.Vector3(), rnd = Math.random;
  let breath = 0, tired = 0, leanR = 0, leanP = 0, headY = 0, headP = 0, dip = 0, dipV = 0, stillT = 0, nextIdle = 7 + rnd() * 4, lastIdle = 'arms';
  let em = null;                 // { a, def, w, t, out, auto }
  let brakeT = 0, glanceT = 0, glance = 0;
  const api = {
    on: !new URLSearchParams(location.search).has('nolife'),
    lookPitch: 0,                // the camera rig writes how far up / down the player looks
    get sink() { return clamp(dip, 0, 0.17); },
    get emoteWeight() { return em ? em.w : 0; },
    get emote() { return em && !em.out ? em.name : null; },
    get fist() { return em ? (em.def.fist || 0) * em.w : 0; },
    weigh(w) { em?.a.setEffectiveWeight(w); },
    reset() { dip = dipV = brakeT = leanR = leanP = headY = headP = 0; stop(true); },
    crouch(k) { dipV = Math.max(dipV, 1.9 * k); },          // bending the knees for a jump
    pushOff() { dip = Math.min(dip, 0.03); dipV = Math.min(dipV, 0); },
    brake(dt) { brakeT = Math.min(1, brakeT + dt * 9); },      // digging the heels in before turning back
    land(v, speed) { dipV = Math.max(dipV, clamp(v, 0, 7) * (speed > 1 ? 0.62 : 0.95)); },
    // play a one-off move; it ends by itself, or as soon as he starts to walk. Returns its length in seconds (0 = no such clip)
    play(name, auto = false) {
      const def = EMOTES[name], clip = clips[def?.clip]; if (!clip || !api.on) return 0;
      stop(true);
      const a = mixer.clipAction(clip); a.reset(); a.setLoop(def.loops ? THREE.LoopRepeat : THREE.LoopOnce, def.loops || 1); a.clampWhenFinished = true; a.setEffectiveWeight(0); a.play();
      em = { a, def, name, w: 0, t: 0, out: false, auto, len: clip.duration * (def.loops || 1) };
      return em.len;
    },
    stop: () => stop(),
    update(dt, s) {
      if (!api.on) return;
      // one-off moves
      if (em) {
        em.t += dt;
        if (!s.still || em.t > em.len - em.def.fade) em.out = true;
        em.w = clamp(em.w + (em.out ? -dt / (s.still ? em.def.fade : 0.15) : dt / em.def.fade), 0, 1);
        if (em.out && em.w <= 0) stop(true);
      }
      stillT = s.still && !em ? stillT + dt : 0;
      if (stillT > nextIdle) { lastIdle = lastIdle === 'arms' ? 'shake' : 'arms'; api.play(lastIdle, true); nextIdle = 9 + rnd() * 6; }
      // out of breath: fills up in ~8 s of sprinting, gone ~12 s later
      tired = clamp(tired + (s.speed > 3.6 ? dt / 8 : s.speed > 2 ? dt / 40 : -dt / 12), 0, 1);
      breath += dt * (1.5 + 3.6 * tired);
      // lean: into the turn, forward when speeding up, back when braking
      const run = smooth(s.speed, 0.8, 3) * (s.grounded ? 1 : 0.4);
      const k = 1 - Math.exp(-7 * dt);
      leanR += (clamp(-s.turn * s.speed * 0.016, -0.17, 0.17) * run - leanR) * k;
      leanP += (clamp(s.acc * 0.011, -0.1, 0.1) + 0.05 * smooth(s.speed, 3, s.top) - 0.13 * brakeT - leanP) * k;
      brakeT = Math.max(0, brakeT - dt * 4);
      // the landing: a damped spring in the knees
      const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
      for (let i = 0; i < n; i++) { dipV += (-170 * dip - 21 * dipV) * h; dip += dipV * h; }
      if (Math.abs(dip) < 2e-4 && Math.abs(dipV) < 2e-3) dip = dipV = 0;
      // now and then a small glance to the side while he waits
      if ((glanceT -= dt) < 0) { glanceT = 2 + rnd() * 3.5; glance = s.still && rnd() < 0.6 ? (rnd() - 0.5) * 0.7 : 0; }
      api.speed = s.speed;
    },
    pose(dt, yaw, camYaw) {
      if (!api.on) return;
      scaler.rotation.set(leanP * 0.6, 0, leanR * 0.7);
      root.updateMatrixWorld(true);
      side.set(Math.cos(yaw), 0, -Math.sin(yaw));
      const turnBone = (b, axis, ang) => { if (b && Math.abs(ang) > 1e-4) rotateWorld(b, q.setFromAxisAngle(axis, ang)); };
      // breathing + the back rounds a little on landing (about his own left-right axis; + = forward)
      const inh = Math.sin(breath), amp = 0.011 + 0.03 * tired;
      turnBone(bones.Spine, side, leanP * 0.4 + clamp(dip, 0, 0.17) * 1.6 + 0.10 * tired * (1 - smooth(api.speed, 0.3, 1.5)));
      turnBone(bones.Spine1, side, -inh * amp);
      for (const [n, sg] of [['LeftShoulder', 1], ['RightShoulder', -1]]) turnBone(bones[n], ax.set(Math.sin(yaw), 0, Math.cos(yaw)), sg * (inh * 0.5 + 0.5) * (0.018 + 0.04 * tired));
      // the head: towards where the player looks. With the camera in front of him he looks back at it (a kid looks at who films him)
      let want = 0, wp = 0;
      {
        let d = camYaw + Math.PI - yaw; d = Math.atan2(Math.sin(d), Math.cos(d));      // 0 = the camera is right behind him
        const max = THREE.MathUtils.lerp(0.95, 0.5, smooth(api.speed || 0, 0.5, 2.5));
        if (Math.abs(d) < 1.9) { want = clamp(d, -max, max); wp = clamp(-api.lookPitch * 0.45, -0.3, 0.3); }
        else { const f = d > 0 ? d - Math.PI : d + Math.PI; want = clamp(f, -max, max); wp = -0.08; }
        want += glance * (1 - smooth(Math.abs(want), 0.1, 0.5));
      }
      const kh = 1 - Math.exp(-5 * dt); headY += (want - headY) * kh; headP += (wp - headP) * kh;
      const comp = -(leanP + clamp(dip, 0, 0.17) * 1.1);                              // eyes stay on the horizon when the body leans
      for (const [n, a, b] of [['Spine2', 0.14, 0], ['Neck', 0.32, 0.4], ['Head', 0.54, 0.6]]) {
        turnBone(bones[n], UP, headY * a);
        if (b) turnBone(bones[n], ax.set(Math.cos(yaw + headY), 0, -Math.sin(yaw + headY)), (headP + comp) * b);
      }
      root.updateMatrixWorld(true);
    },
  };
  function stop(now) {
    if (!em) return;
    if (!now) { em.out = true; return; }
    em.a.setEffectiveWeight(0); em.a.stop(); em = null;
  }
  return api;
}
