// Bench press contest against a rival kid ("who lifts more"), on the normal bench station: R while on the bench.
// Rounds like a real lifting meet: the bar gets 5 kg heavier every round, the kid lifts first, then Ido.
// The first one to miss a weight the other one made loses; both miss the same weight = a tie.
// The kid's best (K) grows with Ido's wins; the rounds are K-10, K-5, K, K+5, so the kid always misses K+5 and
// Ido wins by pressing it. Ido's strength (S, kg) comes from his muscles: above S the bar stalls half way up, so a
// stronger kid means going back to training. Up to S it is a fight: the bar sinks back if he stops pushing.
// One bench, so they take turns like real kids: the one waiting stands beside the bench (phys.isFree).
import * as THREE from 'three';
import { lookup, applyGrip, benchPath } from './exercise.js';
import { createPoseKid, preloadKids } from './rival.js';
import { platesFor, setBarPlates } from './machines.js';

const BAR_KG = 10;              // a light technique bar (kids)
const IDO_TIME = 12;            // seconds for his attempt
const ltr = s => '⁦' + s + '⁩';
export const kidBest = wins => Math.min(75, 20 + 5 * wins);
// his strength from the muscles he built (chest first, then arms and shoulders): 30 kg at the start, 85 kg fully grown
export const idoStrength = m => 30 + 55 * (0.65 * (m.chest || 0) + 0.2 * (m.arms || 0) + 0.15 * (m.shoulders || 0));

export function withLiftContest(ex, station, { player, scene, phys, hud, coach, race, fade, camera, strength, onRep, level = 1, shot }) {
  const { machine, meas, clip, def } = station;
  const bar = machine.props.bar;
  player.clips.Bench_Press ||= clip;                    // the kid's mixer reads player.clips (rival.js act)
  preloadKids?.();
  const local = (x, y, z) => machine.group.localToWorld(new THREE.Vector3(x, y, z));
  const facing = pos => { const c = local(0, 0, (machine.centre?.z || 0)); return Math.atan2(c.x - pos.x, c.z - pos.z); };
  // waiting his turn: beside the bench on the side away from the camera, facing it
  function standSpot(avoid) {
    const cx = camera ? machine.group.worldToLocal(camera.position.clone()).x : 1;
    const side = cx > 0 ? -1 : 1, z = machine.centre?.z || 0, hz = meas.L.hips.z;
    for (const [x, zz] of [[0.95 * side, hz], [0.95 * side, z], [-0.95 * side, hz], [-0.95 * side, z], [0.8 * side, hz + 0.9], [0, (machine.footprint?.[1] || 2) / 2 + z + 0.6]]) {
      const pos = local(x, 0, zz); pos.y = player.root.position.y;
      if (avoid && pos.distanceTo(avoid) < 0.5) continue;
      if (phys.isFree(pos, 0.2, 0.45, player.ch.collider)) return pos;
    }
    return local(0.95 * side, 0, hz);
  }
  // during the contest a wider, higher shot: the bench shot is close and cut the head off whoever stands beside it
  const wide = () => ({ pos: local(1.35, 1.3, 0.95), look: local(-0.15, 0.68, (meas.L.hips.z + meas.L.head.z) / 2) });
  const loadBar = kg => { setBarPlates(bar, platesFor(Math.max(0, (kg - BAR_KG) / 2))); machine.setLevel?.(level); };

  // ---- the kid on the bench: Bench_Press on his own mixer, the bar on the centre of his closed hands
  const kq = new THREE.Vector3(), kw = new THREE.Vector3(), kl = new THREE.Vector3(), kr = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);
  function kidBench(k, p) {
    const a = k.only('Bench_Press'); a.paused = true; a.time = lookup(meas.fwd, p);
    k.pose(0);
    k.root.position.copy(machine.group.position).add(k.off); k.root.rotation.set(0, machine.group.rotation.y, 0);
    k.root.updateMatrixWorld(true);
    benchPath(k, machine.group, p, (side, out) => k.hold ? out.copy(k.hold[side].C).applyMatrix4(k.bones[side + 'Hand'].matrixWorld) : k.bones[side + 'HandMiddle1'].getWorldPosition(out));
    if (k.hold) {
      k.hands('hold');
      kl.copy(k.hold.Left.C).applyMatrix4(k.bones.LeftHand.matrixWorld); kr.copy(k.hold.Right.C).applyMatrix4(k.bones.RightHand.matrixWorld);
    } else {
      applyGrip(k, 1);
      k.bones.LeftHandMiddle1.getWorldPosition(kl); k.bones.RightHandMiddle1.getWorldPosition(kr);
    }
    machine.group.worldToLocal(kl); machine.group.worldToLocal(kr);
    bar.position.set(0, (kl.y + kr.y) / 2, (kl.z + kr.z) / 2);
    const d = kr.clone().sub(kl); d.x = -Math.abs(d.x) || -1; d.z = 0;
    bar.quaternion.setFromUnitVectors(X, d.normalize().negate());
  }
  function kidStand(k, dt) {
    const ia = k.only('Idle_A'); ia.paused = false; k.pose(dt);
    k.root.position.copy(k.standAt); k.root.rotation.set(0, facing(k.standAt), 0); k.root.updateMatrixWorld(true);
    if (k.hold) k.hands('relax'); else applyGrip(k, 0.35);
  }
  // where his hips go so they sit where Ido's do on this bench (his body is a little different)
  function fitKid(k) {
    const a = k.only('Bench_Press'); a.paused = true; a.time = lookup(meas.fwd, 0);
    k.root.position.set(0, 0, 0); k.root.rotation.set(0, 0, 0); k.pose(0); k.root.updateMatrixWorld(true);
    const h = k.root.worldToLocal(k.bones.Hips.getWorldPosition(kw));
    const o = meas.L.hips.clone().sub(h); o.x = 0;
    return o.applyAxisAngle(new THREE.Vector3(0, 1, 0), machine.group.rotation.y);
  }

  // ---- Ido standing aside ----
  let idoStand = null;
  const idle = () => player.mixer.clipAction(player.clips.Idle_A);
  function standIdo(at) {
    idoStand = at;
    player.lock(dt => {
      for (const a of player.mixer._actions) if (a.getClip() !== player.clips.Idle_A) a.setEffectiveWeight(0);
      const ia = idle(); ia.enabled = true; ia.paused = false; ia.setEffectiveWeight(1); if (!ia.isRunning()) ia.play();
      player.mixerPose(dt);
      player.root.position.copy(idoStand); player.root.updateMatrixWorld(true);
      player.muscles.spreadArms(1); applyGrip(player, 0.35);
    });
    player.yaw = facing(at);
    machine.reset?.();
  }
  function benchIdo() { idoStand = null; idle().setEffectiveWeight(0); ex.setP(0); ex.relock(); }

  // ---- the contest ----
  let cs = null, rKey = false, busyFade = false;
  const swap = fn => { busyFade = true; const r = fade ? fade(fn) : (fn(), null); Promise.resolve(r).then(() => { busyFade = false; }); };
  const panel = (help, prog = 0) => hud.cardio(true, { kmh: cs.W, unit: 'ק"ג', title: `לחיצת חזה נגד ${cs.kid.name} · סיבוב ${ltr(cs.round + 1 + '/' + cs.weights.length)}`, lo: 0, hi: 0, cur: prog, prog, inZone: true, help });
  // the kid's attempt: p over time. Made = down, a short pause on the chest, up (slower when heavy). Missed = down, up to half way, it shakes, back down.
  function kidPlan(W, K) {
    const r = W / K, down = 1.1, pause = 0.35;
    if (W <= K) { const up = 0.7 + 1.5 * r * r; return { made: true, end: down + pause + up + 0.6, p: t => t < down ? THREE.MathUtils.smoothstep(t, 0, down) : t < down + pause ? 1 : 1 - THREE.MathUtils.smoothstep(t, down + pause, down + pause + up) }; }
    const up = 1.6, hold = 1.6, sink = 1.0, t1 = down + pause, t2 = t1 + up, t3 = t2 + hold;
    return { made: false, end: t3 + sink + 0.8, p: t => t < down ? THREE.MathUtils.smoothstep(t, 0, down) : t < t1 ? 1
      : t < t2 ? 1 - 0.5 * THREE.MathUtils.smoothstep(t, t1, t2) : t < t3 ? 0.5 + 0.03 * Math.sin(t * 38) + 0.12 * THREE.MathUtils.smoothstep(t, t2, t3)
      : 0.62 + 0.38 * THREE.MathUtils.smoothstep(t, t3, t3 + sink) };
  }
  function start() {
    cs?.kid?.hide();
    const w = race?.wins?.() || 0, K = kidBest(w);
    const kid = createPoseKid({ player, scene, index: w + 1 });
    kid.root.visible = false;
    kid.off = fitKid(kid);
    const first = Math.max(BAR_KG, K - 10);
    const weights = []; for (let x = first; x <= K + 5; x += 5) weights.push(x);
    cs = { kid, K, S: strength(), weights, round: 0, W: weights[0], phase: 'kid', t: -0.8, plan: kidPlan(weights[0], K), kidMade: null, ido: null };
    swap(() => {
      loadBar(cs.W);
      standIdo(standSpot());
      kid.mode = 'bench'; kidBench(kid, 0); kid.root.visible = true;
      hud.exercise(false); shot?.(wide());
    });
    hud.toast(`תחרות לחיצת חזה נגד ${kid.name}!`, 'big'); coach?.say('start_lift');
    setTimeout(() => cs && hud.toast(`${kid.name} מתחיל · ${ltr(cs.W)} ק"ג`, 'good'), 900);
  }
  function end(result) {
    cs.phase = 'done';
    race?.finish?.(result, cs.kid.name);
    const msg = result === 'win' ? `ניצחת את ${cs.kid.name}! הרמת ${ltr(cs.W)} ק"ג`
      : result === 'tie' ? `תיקו! שניכם לא הרמתם ${ltr(cs.W)} ק"ג`
      : cs.ido?.stalled ? `${ltr(cs.W)} ק"ג כבד מדי בשבילך עכשיו · תתאמנו על החזה ותחזרו` : `${cs.kid.name} ניצח · עוד פעם?`;
    hud.toast(msg, result === 'win' ? 'big' : 'good');
    coach?.say(result === 'win' ? 'win' : result === 'tie' ? 'tie' : 'lose');
    hud.cardio(false);
    // Ido always lifts last, so he is already on the bench and the kid beside it: after a short look, back to training
    setTimeout(() => { if (cs?.phase === 'done') { resetBar(); hud.exercise(true, def); shot?.(null); } }, 1800);
  }
  function cancel(msg) {
    if (!cs) return;
    const k = cs.kid; cs = null;
    swap(() => { k.hide(); resetBar(); benchIdo(); hud.cardio(false); hud.exercise(true, def); shot?.(null); });
    if (msg) hud.toast(msg, 'good');
  }
  function resetBar() { setBarPlates(bar, [[0.17, 0.035], [0.13, 0.03]]); machine.setLevel?.(level); }   // barbell()'s default load
  function nextRound() {
    cs.round++; cs.W = cs.weights[cs.round]; cs.plan = kidPlan(cs.W, cs.K); cs.t = -0.6; cs.phase = 'kid'; cs.kidMade = null; cs.ido = null;
    swap(() => {
      loadBar(cs.W);
      standIdo(standSpot());
      cs.kid.mode = 'bench'; kidBench(cs.kid, 0);
    });
    hud.toast(`${ltr(cs.W)} ק"ג · ${cs.kid.name} מרים`, 'big');
  }
  function toIdo() {
    cs.phase = 'count'; cs.left = 3.2;
    swap(() => { cs.kid.mode = 'stand'; cs.kid.standAt = standSpot(); benchIdo(); });
    hud.toast(cs.kidMade ? `${cs.kid.name} הרים ${ltr(cs.W)} ק"ג · תורך!` : `${cs.kid.name} לא הצליח! תרים ${ltr(cs.W)} ק"ג ותנצח`, 'big');
  }

  return {
    station, st: ex.st,
    get contest() { return cs; },
    get nextWay() { return ex.nextWay; },
    update(dt, dy, keys, exx = {}) {
      const rDown = !!exx.keys?.has('KeyR');
      if (rDown && !rKey && !busyFade) { if (cs && cs.phase !== 'done') cancel('התחרות בוטלה'); else start(); }
      rKey = rDown;
      if (cs?.kid.mode) { if (cs.kid.mode === 'bench') kidBench(cs.kid, cs.kidP || 0); else kidStand(cs.kid, dt); }
      if (busyFade) return;
      if (!cs || cs.phase === 'done') return ex.update(dt, dy, keys);
      if (cs.phase === 'kid') {
        cs.t += dt; const t = Math.max(0, cs.t);
        cs.kidP = cs.t < 0 ? 0 : cs.plan.p(Math.min(t, cs.plan.end));
        panel(`${cs.kid.name} מרים · אחר כך תורך`, Math.min(1, t / cs.plan.end));
        if (t >= cs.plan.end) {
          cs.kidMade = cs.plan.made; cs.kidP = cs.plan.made ? 0 : 1;
          if (!cs.kidMade) hud.toast(`${cs.kid.name} לא הצליח ${ltr(cs.W)} ק"ג!`, 'big');
          toIdo();
        }
        return;
      }
      if (cs.phase === 'count') {
        const before = Math.ceil(cs.left); cs.left -= dt; const now = Math.ceil(cs.left);
        if (now !== before && now > 0) hud.toast(String(now), 'big');
        panel(cs.kidMade ? `צריך להרים ${ltr(cs.W)} ק"ג · מורידים עד החזה ודוחפים למעלה` : `תרים ${ltr(cs.W)} ק"ג ותנצח!`);
        if (cs.left <= 0) { cs.phase = 'ido'; cs.ido = { t: 0, p: 0, down: false, stalled: false }; hud.toast('הורידו עד החזה!', 'big'); }
        return;
      }
      // ---- his attempt: p 0 = arms straight, 1 = bar on the chest. Lower it, then press it back up against its weight.
      const I = cs.ido, r = cs.W / cs.S;
      I.t += dt;
      const range = 320 * (0.75 + 0.85 * Math.min(r, 1.2));
      let dp = dy * def.mouse / range + ((keys.back ? 1 : 0) - (keys.fwd ? 1 : 0)) * def.mouse * 0.9 * dt;
      if (I.down) dp += (0.06 + 0.42 * r * r) * dt;              // the weight pushes it back down while he presses
      I.p = THREE.MathUtils.clamp(I.p + dp, 0, 1);
      if (!I.down && I.p >= 0.9) { I.down = true; hud.toast('דחפו למעלה!', 'big'); }
      if (I.down && r > 1) {                                         // too heavy for him now: it stops half way and shakes
        if (I.p < 0.55) { I.p = 0.55; I.stalled = true; }          // ~half way up and no further
      }
      const shake = I.down && I.p > 0.12 ? (0.004 + 0.012 * Math.min(1, r)) * Math.sin(I.t * 41) : 0;
      ex.setP(I.p + shake);
      if (I.down && I.t > 4 && !I.nagged) { coach?.say('dont_give_up'); I.nagged = true; }
      panel(I.down ? 'דחפו למעלה! (עכבר למעלה או W)' : 'הורידו עד החזה (עכבר למטה או S)', Math.min(1, I.t / IDO_TIME));
      const made = I.down && I.p <= 0.1, missed = I.t >= IDO_TIME && !made;
      if (made || missed) {
        if (made) { onRep?.('good'); hud.toast(`הרמת ${ltr(cs.W)} ק"ג!`, 'perfect'); }
        else { ex.setP(1); hud.toast(I.stalled ? 'כבד מדי…' : 'נגמר הזמן', 'fast'); }
        if (!cs.kidMade) return end(made ? 'win' : 'tie');
        if (!made) return end('lose');
        if (cs.round + 1 >= cs.weights.length) return end('win');
        nextRound();
      }
    },
    stop() { cs?.kid?.hide(); cs = null; resetBar(); hud.cardio(false); ex.stop(); },
  };
}
