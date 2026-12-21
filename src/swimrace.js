// Swim race against a rival kid: float at the DEEP end wall, press R. Three-two-one, then swim wall to wall along the whole pool
// (through the shallow part too) and back: 2 lengths of the big stage-6 pool (about 21 m), 4 of the small early pool.
// A rival kid swims the same lengths in his own lane. First one to touch the start wall again wins.
// The rival is created by rival.js in swim mode; the game wires the money / counter / trophy through the `race` hooks (game.js).
// Distances from the wall are the swimming body's reach (player.js keepInWater): the head and hands touch the wall when the middle of
// the body is 0.8 m from it.
import * as THREE from 'three';
import { createRival } from './rival.js';

const COURSE = 18;                // metres of swimming in a race (at least)
const REACH = 0.8;                // middle of the body -> wall when the hands touch it (stroking)
const TOUCH = REACH + 0.25;       // Ido counts as touching the wall this close (his middle stays at REACH)
const TURN_IN = 0.9, TURN_R = 0.3; // the rival's U-turn: starts this far from the wall and bulges TURN_R towards it (his side arm touches)
const START_ZONE = 2.6;           // R works this close to the deep end wall
const DOWN = new THREE.Vector3(0, -1, 0);

export function createSwimRace({ player, scene, house, hud, coach, race, camera, phys, rig }) {
  let rival = null, rc = null, after = null;          // after = the rival once the race is over: he finishes his swim and rests at the wall
  let hinted = false, rKey = false, outT = 0;
  const deepBox = () => {
    let best = null, area = 0;
    for (const w of house?.water || []) {
      if (w.surface - w.floor <= 0.85) continue;                      // too shallow to swim: he walks there
      const a = (w.box.max.x - w.box.min.x) * (w.box.max.z - w.box.min.z);
      if (a > area) { area = a; best = w; }
    }
    return best;
  };
  // the whole pool = the deep box joined with the water boxes that touch it at the same surface (the shallow end)
  const poolBox = (d) => {
    const B = d.box.clone();
    for (const w of house.water) {
      if (w === d || Math.abs(w.surface - d.surface) > 0.01) continue;
      const b = w.box;
      if (b.min.x <= B.max.x + 0.05 && b.max.x >= B.min.x - 0.05 && b.min.z <= B.max.z + 0.05 && b.max.z >= B.min.z - 0.05) B.union(b);
    }
    return B;
  };
  const floorAt = (x, z, surface) => {
    const t = phys?.castRay({ x, y: surface - 0.01, z }, DOWN, 3, player.ch.collider);
    return t == null ? -Infinity : surface - 0.01 - t;
  };
  const dropAfter = () => { after?.hide(); after = null; };
  function cancel(msg) {
    if (!rc) return;
    if (rc.phase === 'count') rig?.setShot(null);
    rival?.hide(); rival = null; rc = null; hud.cardio(false);
    if (msg) hud.toast(msg, 'good');
  }
  function start() {
    const w = deepBox(); if (!w) return;
    const B = poolBox(w), D = w.box, f = player.ch.feet;
    const alongZ = (B.max.z - B.min.z) >= (B.max.x - B.min.x);
    const ax = alongZ ? 'z' : 'x', lat = alongZ ? 'x' : 'z';
    const u = f[ax], v = f[lat];
    const w0 = B.min[ax], w1 = B.max[ax];                            // the two end walls
    const deepAt0 = Math.abs(D.min[ax] - w0) < 0.05, deepAt1 = Math.abs(D.max[ax] - w1) < 0.05;
    const wallHere = deepAt0 && deepAt1 ? (Math.abs(u - w0) < Math.abs(u - w1) ? w0 : w1) : deepAt1 ? w1 : w0;
    const wallThere = wallHere === w0 ? w1 : w0, inw = Math.sign(wallThere - wallHere);   // inw: from the start wall into the pool
    if (!player.st.swimming || Math.abs(u - wallHere) > START_ZONE) {
      hud.toast('המרוץ מתחיל בקצה העמוק · שחו לקיר שם ולחצו R', 'good'); return;
    }
    const here = wallHere + inw * REACH, finishU = here;
    const L = Math.abs(wallThere - wallHere) - 2 * REACH;
    if (L < 1.6) return;
    const lengths = Math.max(2, 2 * Math.round(COURSE / L / 2));    // even: the race ends back at the deep end (big pool 2, small pool 4)
    const v0 = B.min[lat], v1 = B.max[lat], vc = (v0 + v1) / 2;
    const P = (uu, vv) => alongZ ? new THREE.Vector3(vv, w.surface, uu) : new THREE.Vector3(uu, w.surface, vv);
    // how blocked a line is: samples with too little water under the body (the walk-in steps stick into the shallow end, the ladder)
    const blocked = (vv) => {
      let n = 0;
      for (let uu = Math.min(w0, w1) + 0.3; uu < Math.max(w0, w1) - 0.3; uu += 0.25) for (const o of [-0.55, 0, 0.55]) {
        const p = P(uu, vv + o);
        if (w.surface - floorAt(p.x, p.z, w.surface) < player.floatH.fwd + 0.08) n++;
      }
      return n;
    };
    // his line(s): out on one line and back on another 0.6 m over, both clear, as far from you as possible; where the pool is too narrow
    // for that (the small pool beside its steps), out and back on one line with a spin turn at the wall
    let lines = [];
    if (w.ropes?.lanes) {                                             // the big pool: the middle of a lane (never on a rope)
      const lanes = w.ropes.lanes, mine = lanes.reduce((a, x) => Math.abs(x - v) < Math.abs(a - v) ? x : a, lanes[0]);
      lines = lanes.filter(x => x !== mine).map(x => [x - 0.3, x + 0.3]);
    } else {
      const ok = []; for (let vv = v0 + 0.05; vv < v1 - 0.05; vv += 0.05) if (!blocked(vv)) ok.push(vv);
      for (const a of ok) { const b = ok.find(x => Math.abs(x - a - 0.6) < 0.03); if (b) lines.push([a, b]); }
      if (!lines.length) lines = ok.map(a => [a, a]);
      if (!lines.length) lines = [[vc, vc]];
    }
    const far = ([a, b]) => Math.min(Math.abs(a - v), Math.abs(b - v));
    const score = lines.map(l => ({ l, n: blocked(l[0]) + blocked(l[1]), d: far(l) }));
    score.sort((p, q) => p.n - q.n || q.d - p.d);                     // clear first, then the furthest from you
    const [vA, vB] = score[0].l;
    const pts = [P(here, vA)];
    for (let i = 0; i < lengths; i++) {
      const toFar = i % 2 === 0, lane = toFar ? vA : vB, back = toFar ? vB : vA;
      const last = i === lengths - 1;
      const spin = Math.abs(back - lane) < 0.05;      // one line: he touches the wall and spins round (no room for a U-turn)
      const turnIn = spin ? REACH : TURN_IN;
      const end = last ? finishU : toFar ? wallThere - inw * turnIn : wallHere + inw * turnIn;
      pts.push(P(end, lane));
      if (!last && !spin) {                           // the U-turn at the wall: a half circle towards the wall and over to the other side
        const out = toFar ? inw : -inw, mid = (lane + back) / 2;
        for (let k = 1; k < 12; k++) { const a = Math.PI * k / 12; pts.push(P(end + out * TURN_R * Math.sin(a), mid - (mid - lane) * Math.cos(a))); }
        pts.push(P(end, back));
      }
    }
    dropAfter();
    rival = createRival({ player, scene, points: dedupe(pts),
      swim: { surface: w.surface, floatIdle: player.floatH.idle, floatFwd: player.floatH.fwd, floorAt: (x, z) => floorAt(x, z, w.surface) } });
    const wins = race?.wins?.() || 0;
    const speed = Math.min(1.7, 0.95 + 0.1 * wins);                    // m/s average: slow first, close to a full sprint (1.9) by the 8th win
    rival.prepare(wins + 1, 0);
    rc = { phase: 'count', left: 3.2, speed, ax, wallHere, wallThere, lengths, next: 0, t: 0 };
    // the start on TV: from over the water in front of both kids at the wall (behind Ido the camera stood on the deck between the posts)
    const mid = player.ch.feet.clone().add(rival.root.position).multiplyScalar(0.5); mid.y = w.surface;
    const fwd = alongZ ? new THREE.Vector3(0, 0, inw) : new THREE.Vector3(inw, 0, 0);
    rig?.setShot({ pos: mid.clone().addScaledVector(fwd, 3.4).setY(w.surface + 1.7), look: mid.clone().setY(w.surface + 0.2) });
    hud.toast(`מרוץ שחייה נגד ${rival.name}!`, 'big'); coach?.say('start_swim');
  }
  function dedupe(pts) {
    const out = [];
    for (const p of pts) if (!out.length || out[out.length - 1].distanceTo(p) > 0.05) out.push(p);
    return out;
  }
  const proj = () => player.ch.feet[rc.ax];
  const targetWall = () => (rc.next % 2 === 0 ? rc.wallThere : rc.wallHere);
  function finish(won) {
    race?.finish?.(won, rival.name);
    hud.toast(won ? `ניצחת את ${rival.name} בשחייה!` : `${rival.name} ניצח · עוד פעם?`, won ? 'big' : 'good');
    coach?.say(won ? 'win' : 'lose');
    hud.cardio(false);
    after = rival; after.doneT = 0; rival = null; rc = null;          // he swims on to the wall if he is behind, then rests there
  }
  // the rival is not a ghost: Ido's middle keeps 0.8 m from his
  function keepApart(r) {
    const root = r?.root; if (!root || !player.st.swimming) return;
    const f = player.ch.feet, dx = f.x - root.position.x, dz = f.z - root.position.z, d = Math.hypot(dx, dz);
    if (d > 0.8 || d < 1e-4) return;
    const k = (0.8 - d) * 0.25;
    player.ch.move(dx / d * k, 0, dz / d * k);
  }
  const offScreen = (r) => {
    if (!camera || !r?.root) return true;
    const p = r.root.position.clone(); p.y += 0.3; p.project(camera);
    return p.z > 1 || Math.abs(p.x) > 1.15 || Math.abs(p.y) > 1.15;
  };
  return {
    get active() { return !!rc; },
    cancel,
    update(dt, keys, inStation) {
      if (inStation) { cancel(); dropAfter(); return; }
      const rDown = !!keys?.has('KeyR');
      if (rDown && !rKey) { if (rc) cancel('המרוץ בוטל'); else start(); }
      rKey = rDown;
      if (!hinted && player.st.swimming && !rc) { hinted = true; hud.toast('R בקצה העמוק = מרוץ שחייה נגד ילד', 'good'); }
      if (after) {                                    // after the race: he leaves when nobody looks (never vanishes in front of you)
        after.update(dt); keepApart(after); after.doneT += dt;
        const far = after.root ? after.root.position.distanceTo(player.ch.feet) > 25 : true;
        if (after.doneT > 3 && !after.running && (offScreen(after) || far)) dropAfter();
      }
      if (!rc) return;
      rival.update(dt); keepApart(rival);
      if (rc.phase === 'count') {
        const before = Math.ceil(rc.left); rc.left -= dt; const now = Math.ceil(rc.left);
        if (now !== before && now > 0) hud.toast(String(now), 'big');
        if (rc.left <= 0) {
          if (Math.abs(proj() - rc.wallHere) > START_ZONE + 0.4) { cancel('התחלה שגויה · חזרו לקיר'); return; }
          rc.phase = 'run'; rival.go(rc.speed); rc.t = 0; hud.toast('שחו!', 'big'); rig?.setShot(null);
        }
        hud.cardio(true, { kmh: 0, unit: 'שניות', title: `מרוץ שחייה נגד ${rival.name}`, lo: 0, hi: 0, cur: 0, prog: 0, inZone: true, help: `${rival.name} מחכה ליד הקיר · מוכנים…` });
        return;
      }
      rc.t += dt;
      // out of the water for a few seconds = the race is off (standing up in the shallow end is fine: he is still in the water)
      if (!player.water?.(player.ch.feet)) { if ((outT += dt) > 4) { cancel('יצאתם מהמים · המרוץ בוטל'); return; } } else outT = 0;
      if (Math.abs(proj() - targetWall()) < TOUCH) {
        rc.next++;
        if (rc.next >= rc.lengths) { finish(!rival.finished); return; }
        hud.toast(rc.next % 2 === 1 ? 'נגעת בקיר! חזרה' : 'עוד אורך!', 'good');
      }
      if (rival.finished) { finish(false); return; }
      const total = Math.abs(rc.wallThere - rc.wallHere) - REACH - TOUCH;
      const from = rc.next % 2 === 0 ? rc.wallHere : rc.wallThere;
      const mineM = rc.next * total + THREE.MathUtils.clamp(Math.abs(proj() - from) - REACH, 0, total);     // metres swum
      const rivalM = rival.dist / rival.length * rc.lengths * total;
      const mine = mineM / (rc.lengths * total), gap = Math.round(mineM - rivalM);
      hud.cardio(true, { kmh: Math.floor(rc.t), unit: 'שניות', title: `מרוץ שחייה נגד ${rival.name}`, lo: 0, hi: 0, cur: mine, prog: mine, inZone: true,
        help: `${gap >= 0 ? 'אתה מוביל' : rival.name + ' מוביל'} ב-${'⁦' + Math.abs(gap) + '⁩'} מטר · אורך ${'⁦' + Math.min(rc.next + 1, rc.lengths) + '/' + rc.lengths + '⁩'} · <b>Shift</b> מהר · <b>R</b> לבטל` });
    },
  };
}
