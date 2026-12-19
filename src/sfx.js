// Sound effects and outdoor ambience (Web Audio). Every file in assets/sfx is a real recording under CC0
// (sources in assets/sfx/README.md). `sfx` is one shared instance, so any module can import it and play a sound.
import * as THREE from 'three';

const BASE = './assets/sfx/';
const SETS = { step_grass: 6, step_hard: 6, clank: 2, kick: 2, splash: 2 };          // numbered variants: step-grass-1.ogg ...
const SINGLE = ['drop', 'post', 'splash_big', 'reward', 'click', 'fridge_open', 'fridge_close', 'amb_birds', 'amb_crickets'];
const fileOf = n => n.replace(/_/g, '-');

function createSfx() {
  let ctx = null, master = null, volume = 0.8, loading = null;
  const buf = {}, lastPick = {}, stats = {};
  const ensure = () => {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = volume; master.connect(ctx.destination);
    return ctx;
  };
  async function load() {
    if (!ensure()) return;
    const get = async (name, url) => {
      try { const r = await fetch(BASE + url); (buf[name] ||= []).push(await ctx.decodeAudioData(await r.arrayBuffer())); }
      catch (e) { console.warn('sfx missing', url); }
    };
    const jobs = [];
    for (const [n, k] of Object.entries(SETS)) for (let i = 1; i <= k; i++) jobs.push(get(n, `${fileOf(n)}-${i}.ogg`));
    for (const n of SINGLE) jobs.push(get(n, `${fileOf(n)}.ogg`));
    await Promise.all(jobs);
  }
  return {
    stats,                                                     // plays per sound (for the headless checks)
    load() { return loading ||= load(); },
    resume() { if (ensure() && ctx.state !== 'running') ctx.resume().catch(() => {}); },
    set volume(v) { volume = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05); },
    get volume() { return volume; },
    // one shot; vary = random pitch +- so repeats never sound identical; never the same variant twice in a row
    play(name, { vol = 1, rate = 1, vary = 0.06, delay = 0 } = {}) {
      stats[name] = (stats[name] || 0) + 1;
      const list = buf[name]; if (!list?.length || !ctx || ctx.state !== 'running') return;
      let i = Math.floor(Math.random() * list.length);
      if (list.length > 1 && i === lastPick[name]) i = (i + 1) % list.length;
      lastPick[name] = i;
      const s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = list[i]; s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary);
      g.gain.value = vol; s.connect(g).connect(master); s.start(ctx.currentTime + delay);
    },
    // a looping bed (birds, crickets): set(v) glides the level, so day turning into night crossfades
    loop(name) {
      let g = null, last = -1;
      return {
        set(v, tau = 1.2) {
          if (!g && ctx && buf[name]) {
            g = ctx.createGain(); g.gain.value = 0;
            const s = ctx.createBufferSource(); s.buffer = buf[name][0]; s.loop = true; s.connect(g).connect(master); s.start();
          }
          if (g && Math.abs(v - last) > 0.005) { last = v; g.gain.setTargetAtTime(v, ctx.currentTime, tau); }
        },
      };
    },
  };
}
export const sfx = createSfx();

// station types by what makes the noise when a rep ends / when he lets go
const PLATES = new Set(['bench', 'curl', 'upright']), STACK = new Set(['pecdeck', 'row', 'calf']), BELLS = new Set(['squat', 'lateral', 'lunge']);
export function repSound(type) {
  if (STACK.has(type)) sfx.play('clank', { vol: 0.3, rate: 0.78 });          // the weight stack settling: lower and duller
  else if (PLATES.has(type)) sfx.play('clank', { vol: 0.18, rate: 1.05 });   // plates rattling on the bar at the turn
  else if (BELLS.has(type)) sfx.play('clank', { vol: 0.12, rate: 1.2 });     // two dumbbells barely touching
}
export function putDownSound(type) {
  if (PLATES.has(type)) sfx.play('clank', { vol: 0.5, rate: 0.95 });         // bar back in the hooks
  else if (BELLS.has(type)) sfx.play('drop', { vol: 0.45 });                  // dumbbells on the rubber floor
  else if (STACK.has(type)) sfx.play('clank', { vol: 0.4, rate: 0.75 });
}

// footsteps from the real foot contacts, landings, swimming, UI clicks, rewards and the day/night ambience
export function setupSounds(game) {
  const { player, phys, save } = game;
  sfx.volume = save.settings.sfx ?? 0.8;
  sfx.load();
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => sfx.resume(), { passive: true });   // audio needs a gesture
  document.addEventListener('click', e => { if (e.target.closest?.('button, .go, .sw')) sfx.play('click', { vol: 0.35, vary: 0.03 }); }, true);

  // where in each gait clip a foot lands (fraction of the clip), measured in the game: the lowest point of the foot/toe
  // (walk a touch earlier = the heel strike). The run's swing foot brushes low at 0.76 - not a step, so a fixed table.
  const CONTACTS = { Walk: [0.26, 0.8], Run_09_01: [0.1, 0.565], Run_sprint: [0.1, 0.565] };
  const lastPh = new Map();
  const JACK_LANDS = [0.55, 1.15, 1.93, 2.53];
  let lastJ = null;
  const amb = { birds: sfx.loop('amb_birds'), crickets: sfx.loop('amb_crickets') };
  let air = 0, wasSwim = false, strokeT = 0, ambT = 9, lastCoins = save.coins;
  // inside = there is a ceiling (or roof) above his head: muffled birds (checked 4x a second). The step sound follows
  // what is under his feet: the lawn / dirt track collider is 'ground', everything else (floor, porch, deck, stairs) is hard.
  const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0), o = new THREE.Vector3();
  let inside = false;
  const surface = () => {
    const tag = phys.rayTag?.(o.copy(player.root.position).setY(player.root.position.y + 0.3), DOWN, 1, player.ch.collider);
    return tag == null || tag === 'ground' ? 'step_grass' : 'step_hard';
  };

  const tick = game.onStep;
  game.onStep = (dt, inp) => {
    tick(dt, inp);
    // ambience: birds by day, crickets at night, quieter inside the house and in the menus (4x a second)
    if ((ambT += dt) > 0.25) {
      ambT = 0;
      inside = phys.castRay(o.copy(player.root.position).setY(player.root.position.y + 1.2), UP, 8, player.ch.collider) != null;
      const n = game.night ?? 0, k = (game.paused ? 0.35 : 1) * (inside ? 0.3 : 1);
      amb.birds.set(0.6 * (1 - n) * k); amb.crickets.set(0.55 * n * k);
    }
    if (game.paused) return;
    if (save.coins >= lastCoins + 10) sfx.play('reward', { vol: 0.5, vary: 0 });   // bonuses and trophies, not every rep
    lastCoins = save.coins;

    const st = player.st, ex = game.activeExercise?.();
    const free = st.mode !== 'locked';
    const onFeet = st.grounded && !st.swimming;
    // footsteps: the gait that is playing most crosses one of its contact points
    let gi = -1, gw = 0.4;
    st.weights?.g?.forEach((w, i) => { if (w > gw) { gw = w; gi = i; } });
    for (const g of player.gaits) {
      const A = g.action, ph = A.time / A.getClip().duration, was = lastPh.get(A) ?? ph; lastPh.set(A, ph);
      if (g !== player.gaits[gi] || !free || !onFeet || st.speed < 0.2) continue;
      for (const c of CONTACTS[g.clip] || []) {
        if (was <= ph ? (was < c && c <= ph) : (c > was || c <= ph)) sfx.play(surface(), { vol: Math.min(0.62, 0.16 + 0.1 * st.speed), vary: 0.08 });
      }
    }
    // jumping jacks: both feet land together at fixed times of the clip (measured: the 4 hops of its 2 jacks)
    if (ex?.station?.type === 'jacks') {
      const t = ex.t, was = lastJ ?? t; lastJ = t;
      for (const c of JACK_LANDS) if (was <= t ? (was < c && c <= t) : (c > was || c <= t)) { sfx.play(surface(), { vol: 0.42 }); sfx.play(surface(), { vol: 0.32, delay: 0.025 }); }
    } else lastJ = null;
    // landing after a jump or a drop: both feet, a little harder
    if (free && !st.swimming) {
      if (!st.grounded) air += dt;
      else {
        if (air > 0.3) { sfx.play(surface(), { vol: 0.6 }); sfx.play(surface(), { vol: 0.45, delay: 0.05 }); }
        air = 0;
      }
    }
    // water: a big splash going in, a stroke splash while he swims
    if (st.swimming && !wasSwim) sfx.play('splash_big', { vol: 0.7 });
    if (st.swimming && st.speed > 0.3 && (strokeT += dt) > 0.85) { strokeT = 0; sfx.play('splash', { vol: 0.32 }); }
    wasSwim = st.swimming;
  };
}
