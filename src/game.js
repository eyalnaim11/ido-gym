// Gameplay glue: stations at the house slots, "press E" to train, the exercise flow, saving.
import * as THREE from 'three';
import { createStation, startExercise, EXERCISES, STAGE1, loadExerciseClip } from './exercise.js';
import { createCardio, createPullup, createJacks, createBike, createDips, createTrack } from './cardio.js';
import { createHud, ICON } from './hud.js';
import { createCoach } from './coach.js';
import { loadSave, writeSave, addRep, exportCode, importCode, HOUSE_STAGES, LEVEL_PRICE, levelOf, FOODS } from './progress.js';
import { OUTFIT_COLORS, OUTFIT_PRICE } from './outfit.js';
import { hangPhotos } from './photos.js';
import { createPenalty, createCones } from './football.js';
import { checkTrophies, trophyList, placeTrophies, TIERS } from './trophies.js';
import { sfx, setupSounds, repSound, putDownSound } from './sfx.js';
import { music } from './music.js';
import { createSwimRace } from './swimrace.js';
import { withLiftContest, idoStrength } from './liftcontest.js';
import { createGuide } from './guide.js';
import { createTutorial } from './tutorial.js';
import { setManualQuality } from './quality.js';
import { createMoments } from './moments.js';
import { MOON_DIR } from './environment.js';
import { createJuice } from './juice.js';
import { createWheel, MOVES, ownsMove } from './emotes.js';

const USE_RADIUS = 1.0;

export async function setupGame(game) {
  const { player, rig, input, phys, scene, house } = game;
  const hud = createHud();
  const coach = await createCoach();
  coach.onSay((key, text) => { hud.subtitle('המאמן: ' + text); music.duck(3); });
  const save = loadSave();
  player.muscles.set(save.muscles);
  save.outfit = save.outfit || {}; save.owned = save.owned || [];
  player.outfit.set(save.outfit);
  hud.muscles(save.muscles); hud.coins(save.coins); hud.energy(save.energy, save.boost);

  const fallbackSlots = {
    bench: { pos: new THREE.Vector3(-4.5, 0, -4), rotY: 0 },
    squat: { pos: new THREE.Vector3(-1.5, 0, -4), rotY: 0 },
    pecdeck: { pos: new THREE.Vector3(1.5, 0, -4), rotY: 0 },
    treadmill: { pos: new THREE.Vector3(4.5, 0, -4), rotY: 0 },
    pullup: { pos: new THREE.Vector3(0, 0, -9), rotY: 0 },
  };
  const stations = [];
  // (Re)build a station on every slot of the current house stage. ?all=1 lays out every exercise for tests.
  async function buildStations() {
    for (const s of stations.splice(0)) s.machine.dispose(scene, phys);
    const slots = house?.slots || fallbackSlots;
    const types = new URLSearchParams(location.search).has('all') ? Object.keys(EXERCISES) : Object.keys(EXERCISES).filter(t => slots[t]);
    let extra = 0;
    for (const type of types) {
      const slot = slots[type] || { pos: new THREE.Vector3(-6 + 3 * (extra++), 0, 4), rotY: Math.PI };
      stations.push(await createStation(type, { player, phys, scene, slot }));
    }
    if (slots.treadmill) stations.push(createCardio({ player, phys, scene, slot: slots.treadmill }));
    if (slots.pullup) stations.push(await createPullup({ player, phys, scene, slot: slots.pullup }));
    const allMode = new URLSearchParams(location.search).has('all');
    if (slots.dips || allMode) stations.push(createDips({ player, phys, scene, slot: slots.dips || { pos: new THREE.Vector3(12, 0, -3), rotY: Math.PI } }));
    const fridgeSlot = slots.fridge || (!house ? { pos: new THREE.Vector3(-8, 0, 2), rotY: 0 } : null);
    if (fridgeSlot) stations.push(createFridge(fridgeSlot));
    if (slots.trackStart && house?.track?.length > 2) stations.push(createTrack({ player, scene, slot: slots.trackStart, points: house.track }));
    if (slots.bike || allMode) stations.push(createBike({ player, phys, scene, slot: slots.bike || { pos: new THREE.Vector3(10, 0, -3), rotY: Math.PI } }));
    // football: the penalty spot faces the pitch's first goal; without a pitch (tests) the station brings its own goal
    if (slots.penalty || allMode) stations.push(await createPenalty({ player, scene, phys, slot: slots.penalty || { pos: new THREE.Vector3(10, 0, 16), rotY: Math.PI }, goal: house?.pitch?.goals?.[0], drawGoal: !house?.pitch?.goals?.length }));
    if (slots.cones || allMode) stations.push(createCones({ player, scene, phys, slot: slots.cones || { pos: new THREE.Vector3(-6, 0, 8), rotY: Math.PI / 2 }, cones: house?.cones, area: house?.pitch?.box }));
    if (slots.jacks || allMode) stations.push(await createJacks({ player, phys, scene, slot: slots.jacks || { pos: new THREE.Vector3(8, 0, -3), rotY: Math.PI }, loadClip: loadExerciseClip }));
    player.unlock(player.ch.feet.clone());   // measuring clips posed the skeleton; back to idle
    // every station needs a free spot to start from: try in front, then the sides, then behind
    phys.step(1 / 60);
    for (const s of stations) {
      const g = s.machine.group, c = s.machine.centre, [w, d] = s.machine.footprint;
      const cands = [s.usePoint.clone(),
        g.localToWorld(new THREE.Vector3(c.x + w / 2 + 0.5, 0, c.z)), g.localToWorld(new THREE.Vector3(c.x - w / 2 - 0.5, 0, c.z)),
        g.localToWorld(new THREE.Vector3(c.x, 0, c.z - d / 2 - 0.55))];
      const ok = cands.find(p => { p.y = s.usePoint.y; return phys.isFree(p, 0.2, 0.47, player.ch.collider); });
      if (ok) s.usePoint.copy(ok); else console.warn('no free spot next to', s.type);
      s.machine.setLevel(levelOf(save, s.type));
    }
  }
  // the fridge: a spot, not a machine. E opens the food menu; eating plays the Consume clip.
  function createFridge(slot) {
    const group = new THREE.Group(); group.position.copy(slot.pos); group.rotation.y = slot.rotY;
    return { kind: 'food', type: 'fridge', name: 'מקרר · לאכול', slot, def: null, usePoint: slot.pos.clone(), shot: null,
      machine: { group, centre: new THREE.Vector3(), footprint: [0, 0], physColliders: [], setLevel() {}, dispose() {} } };
  }
  if (house && save.houseStage > 1 && house.STAGES?.[save.houseStage] && house.stage !== save.houseStage) {
    await house.setStage(save.houseStage);
    player.unlock(house.spawn.pos.clone(), house.spawn.rotY);
  }
  await buildStations();
  const photos = await hangPhotos({ scene, house, renderer: game.renderer });
  game.photos = photos;
  const trophies = placeTrophies({ scene, house, save });
  game.trophies = trophies;
  // trophies: checked after every rep and set; the track's bars depend on its length
  const trophyCtx = () => { const t = house?.track || []; let L = 0; for (let i = 0; i < t.length; i++) L += t[i].distanceTo(t[(i + 1) % t.length]); return { trackLength: L }; };
  game.trophyCtx = trophyCtx;
  function trophyCheck() {
    const got = checkTrophies(save, trophyCtx());
    got.forEach(({ c, k }, i) => setTimeout(() => { hud.toast(`גביע ${TIERS[k].he}! ${c.he}`, 'big'); hud.coins(save.coins); coach.say('trophy_' + k); }, 1500 + i * 2300));
    if (got.length) { trophies.rebuild(); persist(); }
  }
  game.trophyCheck = trophyCheck;
  // the floor path (guide.js) and the first-minutes tutorial (tutorial.js); a save that has already trained skips the tutorial
  const guide = createGuide({ scene, phys, player, house });
  if (save.tutorialDone === undefined && save.totalReps > 0) save.tutorialDone = true;
  save.said = save.said || {};                       // one-time coach lines already said (half way, first swim, contest invites)
  const tut = createTutorial({ hud, coach, save, persist, stations: () => stations });
  game.guide = guide; game.tutorial = tut;
  game.stations = stations; game.hud = hud; game.coach = coach; game.save = save;
  // swim race against a rival kid, wall to wall (R while swimming at the deep end wall; swimrace.js)
  const swimRace = createSwimRace({ player, scene, house, hud, coach, camera: game.camera, phys, rig, race: {
    wins: () => save.races.swimWins || 0,
    finish(won) {
      save.races.swimPlayed = (save.races.swimPlayed || 0) + 1;
      if (won) { save.races.swimWins = (save.races.swimWins || 0) + 1; save.coins += 40; sfx.play('reward', { vol: 0.6 }); } else save.coins += 5;
      hud.coins(save.coins); trophyCheck(); persist();
    },
  } });
  game.swimRace = swimRace;

  let active = null, busy = false, saveT = 0, setsHere = 0;
  const moments = createMoments({ game, player, rig, hud, save });
  game.moments = moments;
  const juice = createJuice({ scene, player, rig, renderer: game.renderer, camera: game.camera }), wheel = createWheel(game, { save, film: n => moments.move(n) });
  game.juice = juice; game.wheel = wheel; rig.assist = !game.test || new URLSearchParams(location.search).has('assist');
  let setQ = [], setCoins = 0;                       // the reps of the set he is doing now, for its grade
  const near = () => {
    let best = null, bd = USE_RADIUS;
    for (const s of stations) {
      const d = Math.hypot(s.usePoint.x - player.root.position.x, s.usePoint.z - player.root.position.z);
      if (d < bd && Math.abs(s.usePoint.y - player.root.position.y) < 0.6) { bd = d; best = s; }
    }
    return best;
  };

  function persist() { save.playSeconds = Math.round(save.playSeconds); writeSave(save); }

  function onRep(station, quality) {
    let gains = station.def?.gains || station.gains || station.rhythm?.gains;   // cardio stations keep gains on the station
    if (save.boost > 0) { save.boost--; gains = Object.fromEntries(Object.entries(gains).map(([k, v]) => [k, v * 1.5])); }
    const wasTired = save.energy < 15;
    const grew = addRep(save, station.type, gains, quality);
    hud.energy(save.energy, save.boost);
    if (!wasTired && save.energy < 15) { if (!coach.say('tired')) hud.subtitle('אין כוח… כדאי לאכול משהו במטבח (מקרר)'); }
    const avg = Object.values(save.muscles).reduce((a, b) => a + b, 0) / 6;
    player.muscles.set(save.muscles);
    hud.muscles(save.muscles, gains);
    hud.coins(save.coins);
    if (station.type !== 'swim') { setQ.push(quality); hud.rep(quality, station.def ? setQ.length - 1 : null); juice.rep(quality, station.def && setQ.length >= station.def.reps - 1); }
    else if (!swimRace.active) hud.word('שחייה!');   // in a race the race talks
    repSound(station.type);
    if (avg >= 0.999 && !save.said.max) { save.said.max = true; coach.say('max_muscles'); hud.toast('השרירים הכי גדולים שיש!', 'big'); }
    else if (avg >= 0.5 && !save.said.half) { save.said.half = true; coach.say('half_way'); hud.toast('חצי דרך לשרירים ענקיים!', 'big'); }
    else if (grew.length) { coach.say('muscles_grew'); hud.toast('השרירים גדלו!', 'big'); }
    trophyCheck();
  }

  // today's workout: one set on every station -> coach says "workout done" + bonus coins
  const today = new Date().toLocaleDateString('en-CA');   // local YYYY-MM-DD (UTC would flip at 2-3 am in Israel)
  if (!save.today || save.today.date !== today) save.today = { date: today, done: {} };
  // 5 stations a day, picked by the date (same list all day, a different mix tomorrow), at least one cardio
  let plan = [];
  const makePlan = () => {
    const all = stations.filter(s => s.kind !== 'food').map(s => ({ id: s.type, name: s.def?.name || s.name, cardio: !!(s.kind && s.kind !== 'pullup') }));
    if (all.length <= 5) { plan = all; return; }
    let seed = [...today].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    const shuffled = all.map(x => [rnd(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    const cardio = shuffled.find(x => x.cardio);
    plan = [cardio, ...shuffled.filter(x => x !== cardio && !x.cardio)].filter(Boolean).slice(0, 5);
    const at = id => stations.find(s => s.type === id)?.usePoint;
    let here = house?.spawn?.pos || player.root.position; const left = [...plan]; plan = [];
    while (left.length) { left.sort((a, b) => (at(a.id)?.distanceTo(here) ?? 99) - (at(b.id)?.distanceTo(here) ?? 99)); const x = left.shift(); plan.push(x); here = at(x.id) || here; }
  };
  makePlan();
  const nextPlan = () => plan.find(x => !save.today.done[x.id]);
  const showPlan = () => { const nx = nextPlan(); hud.plan(plan.map(x => ({ ...x, done: !!save.today.done[x.id], next: x === nx, stars: save.stars[x.id] || 0 }))); };
  showPlan();
  // 1-3 stars for a set: how many of its reps were perfect (a good one counts a little more than half, a rushed one almost nothing)
  function grade(station) {
    const n = setQ.length; if (!n) return;
    const score = setQ.reduce((a, q) => a + (q === 'perfect' ? 1 : q === 'good' ? 0.6 : 0.15), 0) / n, k = score >= 0.86 ? 3 : score >= 0.55 ? 2 : 1, was = save.stars[station.type] || 0;
    save.stars[station.type] = Math.max(was, k);
    hud.setCard({ name: station.def?.name || station.name, n: k, coins: save.coins - setCoins, perfect: setQ.filter(q => q === 'perfect').length, reps: n, best: was > 0 && k > was });
    juice.setEnd(k); hud.clearPips(); setQ = []; setCoins = save.coins;
  }
  function setDone(station) {
    setsHere++; grade(station);
    save.sets[station.type] = (save.sets[station.type] || 0) + 1;
    tut.on('set', station);
    if (!save.today.done[station.type]) {
      save.today.done[station.type] = true;
      if (plan.every(x => save.today.done[x.id])) {
        save.coins += 50; save.workouts = (save.workouts || 0) + 1; hud.coins(save.coins);
        setTimeout(() => { coach.say('workout_done'); hud.toast('סיימת את האימון של היום!', 'big'); }, 2500);
      }
      showPlan();
    }
    trophyCheck();
    persist();
  }

  // into and out of an exercise: a film cut on the key press, no black screen
  async function cutDo(fn) { busy = true; hud.fade(false); await null; fn(); busy = false; }
  async function fadeDo(fn) {
    busy = true; hud.fade(true);
    await new Promise(r => setTimeout(r, game.test ? 0 : 260));
    fn();
    await new Promise(r => setTimeout(r, game.test ? 0 : 60));
    hud.fade(false); busy = false;
  }

  // the exercise camera must see him: if a wall or a neighbouring machine is between the camera and him (the treadmill's
  // shot sat inside the bike in the aerobic room), try the other side of the machine, then closer
  const shotRay = new THREE.Raycaster();
  const lensBlocked = (pos, look, station) => clearShot({ ...station, shot: { pos, look } }, pos);
  function clearShot(station, only = null) {
    const s = station.shot; if (!s) return null;
    const g = station.machine?.group, skip = o => { for (let p = o; p; p = p.parent) if (p === player.root || p === g) return true; return false; };
    const solid = h => h.object.visible && !skip(h.object);
    const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(a => new THREE.Vector3(...a));
    // blocked = something between the camera and him, or something big right next to the lens (a tube filling the corner of the screen)
    const blocked = pos => { const d = pos.clone().sub(s.look), len = d.length(); if (len < 0.01) return false; shotRay.set(s.look, d.normalize()); shotRay.far = len + 0.25;
      if (shotRay.intersectObjects(scene.children, true).some(solid)) return true;
      for (const a of AXES) { shotRay.set(pos, a); shotRay.far = 0.6; if (shotRay.intersectObjects(scene.children, true).some(solid)) return true; }
      return false; };
    if (only) return blocked(only);
    const cands = [s.pos];
    if (g) { const lp = g.worldToLocal(s.pos.clone()), ll = g.worldToLocal(s.look.clone());
      for (const [mx, k] of [[-1, 1], [1, 0.8], [-1, 0.8], [1, 0.6], [-1, 0.6]]) { const o = lp.clone().sub(ll); o.x *= mx; o.x *= k; o.z *= k; cands.push(g.localToWorld(ll.clone().add(o))); } }
    const pos = cands.find(p => !blocked(p));
    return pos ? { pos, look: s.look } : s;
  }
  function enter(station) {
    return cutDo(() => {
      hud.prompt(null); hud.newScene(); setsHere = 0; setQ = []; setCoins = save.coins; rig.freeFov = false; rig.stopCine(); moments.stopPump();
      if (station.kind === 'cardio' || station.kind === 'pullup' || station.kind === 'track' || station.kind === 'football') {
        active = station.start({ coach, hud, onRep: q => onRep(station, q), onSet: () => setDone(station), best: save.best,
          fade: fadeDo, camera: game.camera, shot: s => rig.setShot(s || clearShot(station)),
          race: station.type === 'penalty' ? {                     // the penalty duel against a rival kid (football.js): 'win' | 'lose'
            wins: () => save.races.penWins || 0,
            finish(result) {
              save.races.penPlayed = (save.races.penPlayed || 0) + 1;
              if (result === 'win') { save.races.penWins = (save.races.penWins || 0) + 1; save.coins += 40; sfx.play('reward', { vol: 0.6 }); }
              else save.coins += 5;
              hud.coins(save.coins); trophyCheck(); persist();
            },
          } : station.type === 'pullup' ? {                      // the pull-up contest against a rival kid (cardio.js): 'win' | 'tie' | 'lose'
            wins: () => save.races.pullWins || 0,
            finish(result) {
              save.races.pullPlayed = (save.races.pullPlayed || 0) + 1;
              if (result === 'win') { save.races.pullWins = (save.races.pullWins || 0) + 1; save.coins += 40; sfx.play('reward', { vol: 0.6 }); }
              else save.coins += result === 'tie' ? 10 : 5;
              hud.coins(save.coins); trophyCheck(); persist();
            },
          } : {                                                    // the track's race against a rival kid
            wins: () => save.races.wins,
            finish(won) {
              save.races.played++;
              if (won) { save.races.wins++; save.coins += 40; sfx.play('reward', { vol: 0.6 }); } else save.coins += 5;
              hud.coins(save.coins); trophyCheck(); persist();
            },
          } });
      } else {
        active = startExercise(station, { player, coach, onRep: q => onRep(station, q), onSet: () => setDone(station), level: levelOf(save, station.type) });
        hud.exercise(true, station.def);
        if (station.type === 'bench') {                          // the bench press contest against a rival kid (liftcontest.js): 'win' | 'tie' | 'lose'
          active = withLiftContest(active, station, { player, scene, phys, hud, coach, fade: fadeDo, camera: game.camera, level: levelOf(save, station.type),
            strength: () => idoStrength(save.muscles), onRep: q => onRep(station, q), shot: s => rig.setShot(clearShot(s ? { ...station, shot: s } : station)),
            race: {
              wins: () => save.races.liftWins || 0,
              finish(result) {
                save.races.liftPlayed = (save.races.liftPlayed || 0) + 1;
                if (result === 'win') { save.races.liftWins = (save.races.liftWins || 0) + 1; save.coins += 40; sfx.play('reward', { vol: 0.6 }); }
                else save.coins += result === 'tie' ? 10 : 5;
                hud.coins(save.coins); trophyCheck(); persist();
              },
            } });
          hud.toast('R = תחרות לחיצת חזה נגד ילד', 'good');
        }
      }
      active.station = station;
      const framed = clearShot(station);
      // the camera comes in from the side with more room; no way in = it simply starts in its place
      const way = framed && !game.test ? [[0.5, 0.35], [-0.5, 0.35], [0.28, 0.2], [-0.28, 0.2], [0, 0.25]].find(([a, k]) => { const p = framed.pos.clone().sub(framed.look).applyAxisAngle(new THREE.Vector3(0, 1, 0), a).multiplyScalar(1 + k).add(framed.look); return !lensBlocked(p, framed.look, station); }) : null;
      rig.setShot(framed, way ? { a: way[0], k: way[1], len: 1.3 } : framed && !game.test ? { a: 0, k: 0, len: 0.1 } : null);
      sfx.play('step_hard', { vol: 0.35 });
      tut.on('enter', station);
      // the first time at a station with a contest, the coach tells him about it
      const contest = { bench: 1, pullup: 1, track: 1, penalty: 1 }[station.type];
      if (contest && !save.said['invite_' + station.type] && !tut.active) { save.said['invite_' + station.type] = true; setTimeout(() => { if (active?.station === station) coach.say('invite'); }, 2600); }
    });
  }
  function leave() {
    const station = active.station, won = setsHere > 0;
    return cutDo(() => {
      active.stop(); active = null; juice.putDown(); hud.newScene(); tut.on('leave', station);
      putDownSound(station.type);
      hud.exercise(false); hud.cardio(false);
      rig.setShot(null);
      if (station.kind !== 'track') {          // the track never locks him: he stays where he is
        const away = Math.atan2(station.usePoint.x - station.machine.group.position.x, station.usePoint.z - station.machine.group.position.z);
        player.unlock(station.usePoint.clone().setY(station.usePoint.y + 0.02), away);
        rig.snapBehind(); rig.cut();
      }
      rig.freeFov = true;
      if (won) { moments.pump(station.def?.gains || station.gains || station.rhythm?.gains); if (station.kind !== 'track') moments.celebrate(station); }
      persist();
    });
  }
  game.enter = enter; game.leave = leave;

  // ---- food menu ----
  const foodEl = document.getElementById('food');
  function openFood(s) {
    if (!foodEl) return;
    game.paused = 'food'; input.exitLock(); sfx.play('fridge_open', { vol: 0.5 });
    foodEl.querySelector('.food-energy').innerHTML = `אנרגיה: <b>${'\u2066' + Math.round(save.energy) + '\u2069'}</b>/100`;
    foodEl.querySelector('.shop-list').innerHTML = FOODS.map(f => `<div class="shop-item"><div><b>${f.name}</b><span>+${'\u2066' + f.energy + '\u2069'} אנרגיה<i class="sep"></i>${f.desc}</span></div>` +
      `<button data-food="${f.id}" ${save.coins < f.price ? 'disabled' : ''}>${f.price ? '\u2066' + f.price + '\u2069' + ICON.coin : 'לאכול'}</button></div>`).join('');
    foodEl.style.display = 'flex';
    foodEl.onclick = e => {
      const b = e.target.closest('button[data-food]'); if (b) eat(s, FOODS.find(f => f.id === b.dataset.food));
      if (e.target.closest('.shop-close')) closeFood();
    };
  }
  function closeFood() { foodEl.style.display = 'none'; game.paused = false; input.requestLock(); sfx.play('fridge_close', { vol: 0.45 }); }
  function eat(s, f) {
    if (!f || save.coins < f.price) return;
    save.coins -= f.price; save.energy = Math.min(100, save.energy + f.energy);
    if (f.boost) save.boost = (save.boost || 0) + f.boost;
    hud.coins(save.coins); hud.energy(save.energy, save.boost);
    closeFood(); persist(); tut.on('eat');
    // a short eating animation in front of the fridge
    const clip = player.clips.Consume_Item || player.clips.Consume;
    if (clip) {
      const a = player.mixer.clipAction(clip); a.reset().setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.play();
      player.lock(dt => { a.setEffectiveWeight(1); player.mixerPose(dt); });
      busy = true;
      setTimeout(() => { a.stop(); player.unlock(player.ch.feet.clone()); busy = false; hud.toast(`${f.name}! +${'\u2066' + f.energy + '\u2069'} אנרגיה`, 'big'); if (!tut.active) coach.say('ate'); }, game.test ? 0 : 2200);
    }
  }
  game.openFood = openFood; game.eat = eat;
  game.activeExercise = () => active;

  // the floor path: to the tutorial's spot, else to the next open item of today's workout
  let lastNear = null;
  function guideStep(dt) {
    const nx = nextPlan(), st = nx && stations.find(x => x.type === nx.id);
    guide.setTarget(tut.active ? tut.target() : st?.usePoint || null);
    guide.update(dt, !!game.revealing || !!active || game.titleOn || game.photo || save.settings.path === false || busy || swimRace.active);
  }
  game.onStep = (dt, inp) => {
    if (game.paused) return;
    guideStep(dt);
    if (!game.titleOn) save.playSeconds += dt;
    hud.update(dt);
    if (save.energy < 100 && !active) { save.energy = Math.min(100, save.energy + dt / 30); if (Math.random() < dt) hud.energy(save.energy, save.boost); }
    if ((saveT += dt) > 30) { saveT = 0; persist(); }
    moments.update(dt); juice.update(dt, active);
    if (busy || game.revealing || game.titleOn) return;
    swimRace.update(dt, input.keys, !!active);
    if (active) {
      if (active.free) {                         // running the track: normal movement, E to stop
        active.update(dt, inp.dy, input.st, { inp, keys: input.keys });
        if (inp.use) leave();
        return;
      }
      active.update(dt, inp.dy, input.st, { inp, keys: input.keys });
      if (active.station.def) hud.exState(active.st, active.station.def, active.nextWay);
      if (inp.use || inp.esc) leave();
      return;
    }
    if (player.st.swimming && !save.said.swim) { save.said.swim = true; coach.say('first_swim'); }
    // swimming counts as training: every 8 m swum = one "rep" for back/shoulders/arms
    if (player.st.swimming && player.st.swum >= 8) {
      player.st.swum -= 8;
      onRep({ type: 'swim', gains: { back: 0.7, shoulders: 0.6, arms: 0.4, legs: 0.2 } }, 'good');
    }
    const s = rig.cine ? null : near();
    hud.prompt(s ? (s.def?.name || s.name) : null, !s || s.kind === 'food' ? null : save.stars[s.type] || 0);
    if (s !== lastNear) { lastNear = s; if (s) tut.on('near', s); }
    tut.update(dt, s?.type || null);
    if (s && inp.use && !wheel.on) { if (s.kind === 'food') openFood(s); else enter(s); }
    if (house?.roomAt) hud.room(house.roomAt(player.root.position));
  };
  addEventListener('beforeunload', persist);
  setupPause(game, save, coach, persist);
  setupPhoto(game);
  setupClock(game, hud);
  setupSounds(game);
  if (!game.test) for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => music.start(), { passive: true });   // music needs a gesture too; start() does nothing once it runs
  setupShop(game, { save, hud, coach, persist, stations, fadeDo, buildStations, rebuildPlan: () => { makePlan(); showPlan(); } });
}

// ---- shop (key B): the next house stage + machine levels ----
function setupShop(game, { save, hud, coach, persist, stations, fadeDo, buildStations, rebuildPlan }) {
  const el = document.getElementById('shop'); if (!el) return;
  const list = el.querySelector('.shop-list'), coinsEl = el.querySelector('.shop-coins');
  const { house, player, rig, input } = game;
  const ltr = s => '\u2066' + s + '\u2069';
  function render() {
    coinsEl.textContent = ltr(String(save.coins)) + ' מטבעות';
    const next = save.houseStage + 1, hs = HOUSE_STAGES[next];
    const ready = !!house?.STAGES?.[next];
    let html = '';
    if (hs) {
      html += `<div class="shop-item big"><div><b>שדרוג הבית: ${hs.name}</b><span>${hs.desc.replaceAll(' · ', '<br>')}</span></div>` +
        (ready ? `<button data-buy="house" ${save.coins < hs.price ? 'disabled' : ''}>${ltr(String(hs.price))}${ICON.coin}</button>` : `<button disabled>בקרוב</button>`) + '</div>';
    }
    for (const s of stations) {
      if (s.kind === 'track' || s.kind === 'food' || s.kind === 'football') continue;   // nothing to upgrade there
      const lv = levelOf(save, s.type), name = s.def?.name || s.name;
      const price = LEVEL_PRICE[lv + 1];
      html += `<div class="shop-item"><div><b>${name}</b><span>רמה ${ltr(lv + '/3')}${lv > 1 ? '<i class="sep"></i>' : ''}${lv === 2 ? ' כבדה יותר ונראית חדשה' : lv === 3 ? ' הכי כבדה עם זהב ועור' : ''}</span></div>` +
        (price ? `<button data-buy="${s.type}" ${save.coins < price ? 'disabled' : ''}>לרמה ${ltr(String(lv + 1))}<i class="sep"></i>${ltr(String(price))}${ICON.coin}</button>` : '<button disabled>מקסימום</button>') + '</div>';
    }
    // clothes: the first colour of each garment is free (what he wears now); others are bought once
    const PART_HE = { shirt: 'חולצה', shorts: 'מכנסיים', shoes: 'נעליים' };
    html += '<div class="shop-sub">בגדים</div>';
    for (const [part, colors] of Object.entries(OUTFIT_COLORS)) {
      const wearing = (save.outfit[part] || colors[0][0]).toLowerCase();
      html += `<div class="shop-item wear"><div><b>${PART_HE[part]}</b></div><div class="swatches">` + colors.map(([hex, name], i) => {
        const id = part + hex, owned = i === 0 || save.owned.includes(id), on = wearing === hex.toLowerCase();
        return `<button class="sw${on ? ' on' : ''}${owned ? '' : ' lock'}" data-wear="${part}|${hex}" title="${name}" style="--c:${hex}" ${!owned && save.coins < OUTFIT_PRICE ? 'disabled' : ''}>${owned ? '' : ltr(String(OUTFIT_PRICE))}</button>`;
      }).join('') + '</div></div>';
    }
    html += '<div class="shop-sub">תנועות וריקודים (מחזיקים G)</div>';
    for (const m of MOVES) if (m.price) html += `<div class="shop-item"><div><b>${m.name}</b></div>${ownsMove(save, m) ? '<button disabled>שלך</button>' : `<button data-move="${m.id}" ${save.coins < m.price ? 'disabled' : ''}>${ltr(String(m.price))}${ICON.coin}</button>`}</div>`;
    // trophies: what he has and what the next one needs
    html += '<div class="shop-sub">גביעים</div>';
    for (const t of trophyList(save, game.trophyCtx?.())) {
      const have = t.tier ? `גביע ${TIERS[t.tier].he}` : 'עוד אין גביע';
      const nxt = t.next != null ? `<i class="sep"></i>הבא: ${ltr(String(t.next))} ${t.unit}${t.lower ? ' או פחות' : ''}` : '';
      html += `<div class="shop-item"><div><b><i class="cup t${t.tier}"></i>${t.he}</b><span>${have}${nxt}</span></div></div>`;
    }
    list.innerHTML = html;
  }
  function wear(part, hex) {
    const id = part + hex, i = OUTFIT_COLORS[part].findIndex(c => c[0] === hex);
    const owned = i === 0 || save.owned.includes(id);
    if (!owned) { if (save.coins < OUTFIT_PRICE) return; save.coins -= OUTFIT_PRICE; save.owned.push(id); coach.say('new_clothes'); }
    save.outfit[part] = hex; player.outfit.set({ [part]: hex }); persist(); render();
  }
  async function buy(what) {
    if (what === 'house') {
      if (busyUpgrade || game.revealing) return;
      const next = save.houseStage + 1, hs = HOUSE_STAGES[next];
      if (!hs || save.coins < hs.price || !house?.STAGES?.[next]) return;
      save.coins -= hs.price; save.houseStage = next; persist();
      close();
      busyUpgrade = true; const before = house.STAGES[next - 1] || [];
      game.fpsReset?.();
      await fadeDo(() => {});
      hud.fade(true);
      const oldParts = game.moments.willFilm() ? [] : null; await house.setStage(next, oldParts);
      await buildStations();
      game.photos?.rebuild(); game.trophies?.rebuild();
      player.unlock(house.spawn.pos.clone(), house.spawn.rotY); rig.snapBehind();
      rebuildPlan(); game.guide?.reset();
      if (oldParts && game.clock && (game.clock.tod < 0.3 || game.clock.tod > 0.64)) game.clock.set(0.36);      // building took days: he gets the new house in the morning, and the film is never dark
      house.update(0, game.time);                                  // the still mirrors take their picture before anything moves
      game.fpsReset?.(8); const finished = () => { hud.toast('הבית גדל!', 'big'); if (!coach.say('house_' + next)) coach.say('muscles_grew'); };
      const filmed = game.moments.reveal(house.STAGES[next].filter(id => !before.includes(id)), next, oldParts || [], finished);
      hud.fade(false); busyUpgrade = false; if (!filmed) finished();
      persist();
      return;
    }
    const s = stations.find(x => x.type === what); if (!s) return;
    const lv = levelOf(save, what), price = LEVEL_PRICE[lv + 1];
    if (!price || save.coins < price) return;
    save.coins -= price; save.levels[what] = lv + 1; persist();
    s.machine.setLevel(lv + 1);
    hud.coins(save.coins); hud.toast(`${s.def?.name || s.name} · רמה ${ltr(String(lv + 1))}`, 'big'); coach.say('machine_level');
    render();
  }
  let busyUpgrade = false;
  const open = () => {
    if (game.paused || game.activeExercise() || busyUpgrade || game.revealing || game.titleOn) return;
    game.paused = 'shop'; render(); el.style.display = 'flex'; input.exitLock(); game.tutorial?.on('shop-open');
  };
  const close = () => { el.style.display = 'none'; game.paused = false; hud.coins(save.coins); input.requestLock(); game.tutorial?.on('shop-close'); };
  game.openShop = open; game.buy = buy; game.closeShop = close;
  list.addEventListener('click', e => {
    const b = e.target.closest('button[data-buy]'); if (b) buy(b.dataset.buy);
    const mv = e.target.closest('button[data-move]'); if (mv) { const m = MOVES.find(x => x.id === mv.dataset.move); if (m && !ownsMove(save, m) && save.coins >= m.price) { save.coins -= m.price; save.owned.push('move:' + m.id); hud.coins(save.coins); persist(); render(); } }
    const w = e.target.closest('button[data-wear]'); if (w) { const [part, hex] = w.dataset.wear.split('|'); wear(part, hex); }
  });
  el.querySelector('.shop-close').onclick = close;
  addEventListener('keydown', e => {
    if (e.code !== 'KeyB') return;
    if (el.style.display === 'flex') close(); else open();
  });
}

// Esc (pointer lock lost) opens the pause card: resume, coach volume, graphics, save code.
function setupPause(game, save, coach, persist) {
  const el = document.getElementById('pause'); if (!el) return;
  const $ = id => document.getElementById(id);
  coach.volume = save.settings.volume;
  $('p-vol').value = save.settings.volume;
  $('p-sfx').value = save.settings.sfx;
  $('p-music').value = save.settings.music;
  music.volume = save.settings.music;
  $('p-q').value = game.quality.level;
  $('p-path').value = save.settings.path === false ? 'off' : 'on';
  $('p-path').onchange = e => { save.settings.path = e.target.value === 'on'; persist(); };
  $('p-shake').value = save.settings.shake === false ? 'off' : 'on'; game.rig.shakeOn = save.settings.shake !== false;
  $('p-shake').onchange = e => { save.settings.shake = game.rig.shakeOn = e.target.value === 'on'; persist(); };
  const open = () => { if (game.test || game.paused) return; game.paused = true; el.querySelector('.title').textContent = game.titleOn ? 'הגדרות' : 'הפסקה'; $('p-resume').textContent = game.titleOn ? 'חזרה' : 'להמשיך לשחק'; persist(); $('p-code').value = exportCode(save); $('p-msg').textContent = ''; el.style.display = 'flex'; };
  const close = () => { el.style.display = 'none'; game.paused = false; if (!game.titleOn) game.input.requestLock(); };
  game.openPause = open;
  let started = false;
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement) { started = true; return; }
    if (started && !game.paused) open();
  });
  $('p-resume').onclick = close;
  $('p-vol').oninput = e => { save.settings.volume = +e.target.value; coach.volume = save.settings.volume; };
  $('p-sfx').oninput = e => { save.settings.sfx = +e.target.value; sfx.volume = save.settings.sfx; };
  $('p-music').oninput = e => { save.settings.music = +e.target.value; music.volume = save.settings.music; };
  $('p-q').onchange = e => {
    setManualQuality(e.target.value);
    save.settings.quality = e.target.value; persist(); location.reload();
  };
  $('p-copy').onclick = async () => {
    const code = exportCode(save); $('p-code').value = code;
    try { await navigator.clipboard.writeText(code); $('p-msg').textContent = 'הקוד הועתק. כדאי לשמור אותו בפתק.'; }
    catch (e) { $('p-code').select(); $('p-msg').textContent = 'סמנו את הקוד והעתיקו אותו.'; }
  };
  $('p-load').onclick = () => {
    const s = importCode($('p-code').value);
    if (!s) { $('p-msg').textContent = 'הקוד לא תקין'; $('p-msg').style.color = 'var(--bad)'; return; }
    writeSave(s); location.reload();
  };
}

// ---- photo mode (P): hide the HUD, pose the camera, Enter saves a picture ----
function setupPhoto(game) {
  const hudEl = document.getElementById('hud');
  const bar = document.createElement('div');
  bar.className = 'photo-bar';
  bar.innerHTML = '<b>מצב צילום</b><i class="sep"></i>עכבר לסובב<i class="sep"></i>גלגלת לזום<i class="sep"></i><b>Enter</b> לצלם<i class="sep"></i><b>P</b> לצאת';
  bar.style.display = 'none'; document.body.appendChild(bar);
  let on = false;
  const toggle = () => {
    if (game.revealing) return;
    if (game.activeExercise() || game.paused || game.titleOn) return;
    on = !on; game.photo = on;
    hudEl.style.visibility = on ? 'hidden' : 'visible';
    bar.style.display = on ? 'block' : 'none';
  };
  function shoot() {
    bar.style.display = 'none';
    game.render();
    game.renderer.domElement.toBlob(b => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = `עידו-${new Date().toLocaleDateString('en-CA')}-${Date.now() % 100000}.png`;
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      bar.style.display = 'block';
      const flash = document.createElement('div'); flash.className = 'photo-flash'; document.body.appendChild(flash);
      setTimeout(() => flash.remove(), 400);
    }, 'image/png');
  }
  addEventListener('keydown', e => {
    if (e.code === 'KeyP') toggle();
    else if (on && e.code === 'Enter') { e.stopPropagation(); shoot(); }
  }, true);
  game.togglePhoto = toggle; game.shootPhoto = shoot;
}

// ---- day and night: a full day is about 20 minutes; the night part goes by fast ----
function setupClock(game, hud) {
  const env = game.env; if (!env?.setTimeOfDay) return;
  let tod = 0.35, acc = 0;                                  // 08:24 in the morning when the game starts
  const ltr = s => '\u2066' + s + '\u2069';
  // moonlight + a soft fill so he can still play at night (kept in the game, the sky module stays as it is)
  const moon = new THREE.DirectionalLight(0x9db7ff, 0); moon.position.copy(MOON_DIR).multiplyScalar(60);        // the light comes from the moon that hangs in the sky
  const fill = new THREE.HemisphereLight(0x5b6c9a, 0x1b1d24, 0);
  game.scene.add(moon, fill);
  const night = t => { const d = Math.min(Math.abs(t - 0.5), 0.5); return THREE.MathUtils.smoothstep(d, 0.2, 0.3); };   // 0 day .. 1 night
  // these two lights have no shadows, so they also came through the roof: in the big gym (the light budget keeps only one lamp near the squat
  // racks) he turned blue and nearly black at night. Inside a room the moon goes away and the fill becomes lamp light bounced off the walls.
  const OUT_SKY = fill.color.clone(), OUT_GROUND = fill.groundColor.clone(), IN_SKY = new THREE.Color(0xb59f86), IN_GROUND = new THREE.Color(0x5e5044);
  let indoor = 0;
  const nightFill = () => {
    const n = game.night || 0; moon.intensity = 2.0 * n * (1 - 0.9 * indoor); fill.intensity = 2.3 * n * (1 + 0.55 * indoor);
    fill.color.lerpColors(OUT_SKY, IN_SKY, indoor); fill.groundColor.lerpColors(OUT_GROUND, IN_GROUND, indoor);
  };
  game.indoorLight = (dt, inside) => { const to = inside ? 1 : 0; if (indoor === to) return; indoor += (to - indoor) * Math.min(1, dt * 4); if (Math.abs(to - indoor) < 0.01) indoor = to; nightFill(); };
  const applySky = t => { env.setTimeOfDay(t); const n = night(t); game.night = n; nightFill();
    const h = game.house; if (h?.setNight && (n > 0.5) !== h.night) h.setNight(n > 0.5); };   // stage 6: floodlights, bollards, pool lamps
  game.clock = { get tod() { return tod; }, set(t) { tod = t; applySky(t); } };
  applySky(tod);
  const tick = game.onStep;
  game.onStep = (dt, inp) => {
    tick(dt, inp);
    if (game.paused || game.revealing) return;                      // the building film moves the sun itself
    const day = tod > 0.24 && tod < 0.78;
    tod = (tod + dt / (day ? 1020 : 180) * (day ? 0.54 : 0.46)) % 1;   // day ~17 min, night ~3 min
    if ((acc += dt) > 2) { acc = 0; applySky(tod); }                   // the sky/env update is costly: every 2 s
    const m = Math.floor(tod * 24 * 60), hh = String(Math.floor(m / 60)).padStart(2, '0'), mm = String(m % 60).padStart(2, '0');
    if (game.frames % 30 === 0) hud.clock?.(ltr(hh + ':' + mm), !day);
  };
}
