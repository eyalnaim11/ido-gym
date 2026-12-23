// Boot + main loop. Stage 1: the house, Ido walking/running, the camera, machines, save.
import * as THREE from 'three';
import { initPhysics } from './physics.js';
import { pickQuality, savedStep, saveStep } from './quality.js';
import { createMirrors } from './mirror.js';
import { createInput } from './input.js';
import { createPlayer } from './player.js';
import { createCameraRig } from './camera.js';
import { setupGame } from './game.js';
import { music } from './music.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { FilmPass, createEye } from './post.js';
import { createLamps } from './lamps.js';
import { moveLawn } from './grass.js';
import { useLiteShadows } from './shadowlite.js';
import { createGardenLife } from './gardenlife.js';
import { createTitle, loadingTips } from './title.js';

const params = new URLSearchParams(location.search);
const T0 = performance.now();
const quality = pickQuality();
// the loading card: what is being built + a percentage that only goes up. Each step owns a slice of the bar; inside it,
// the share of the files asked for since the step began (three's loading manager counts all loads, in waves).
const PHASES = { 'טוען פיזיקה…': [0, 6], 'בונה את הבית…': [6, 72], 'טוען את עידו…': [72, 86], 'מכין את המכונות…': [86, 99] };
let loadMsg = 'טוען…', loadPct = 0, phase = [0, 6], base = 0, lastDone = 0, lastTotal = 0;
const showLoad = () => {
  const el = document.getElementById('loading-msg'); if (el) el.textContent = loadMsg + '  ' + '\u2066' + loadPct + '%\u2069';
  const bar = document.querySelector('#loading .bar'); if (bar) { bar.querySelector('i').style.width = loadPct + '%'; }
};
const setPct = p => { p = Math.round(p); if (p > loadPct) { loadPct = Math.min(99, p); showLoad(); } };
const status = msg => { loadMsg = msg; phase = PHASES[msg] || phase; base = lastDone; setPct(phase[0]); showLoad(); };
THREE.DefaultLoadingManager.onProgress = (url, done, total) => {
  lastDone = done; lastTotal = total;
  const f = total > base ? (done - base) / (total - base) : 1;
  setPct(phase[0] + (phase[1] - phase[0]) * Math.min(0.95, f));
};

loadingTips();
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('test') });
renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = quality.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
if (params.get('lite') !== '0') useLiteShadows(renderer);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 400);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const game0 = {};
status('טוען פיזיקה…');
const phys = await initPhysics();

// world: the house module system if it is there, else a plain test floor
status('בונה את הבית…');
let house = null, env = null;
const noHouse = params.has('nohouse');
if (!noHouse) try {
  const { createEnvironment } = await import('./environment.js');
  env = createEnvironment({ scene, renderer, quality });
} catch (e) { console.warn('environment.js not ready', e.message); }
if (!noHouse) try {
  const { createHouse } = await import('./house.js');
  house = await createHouse({ scene, phys, renderer, quality });
  await house.setStage(+(params.get('stage') || 0) || 1);   // the save's stage is applied in setupGame
} catch (e) { console.warn('house.js not ready', e.message); house = null; }
if (!env) {
  scene.background = new THREE.Color(0x9fc3e6);
  scene.add(new THREE.HemisphereLight(0xdfeeff, 0x6b5a45, 1.2));
  const sun = new THREE.DirectionalLight(0xffeedd, 2.6); sun.position.set(8, 14, 6); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 });
  scene.add(sun);
}
if (!house) {
  const g = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x7d8f69, roughness: 1 }));
  g.rotation.x = -Math.PI / 2; g.receiveShadow = true; scene.add(g);
  phys.addBox([0, -0.5, 0], [30, 0.5, 30], 0, 'ground');
  const grid = new THREE.GridHelper(60, 60, 0x445533, 0x556644); grid.position.y = 0.002; scene.add(grid);
  // a porch + ramp to test stairs, and a wall
  const porch = new THREE.Mesh(new THREE.BoxGeometry(3, 0.45, 2), new THREE.MeshStandardMaterial({ color: 0xb9a58b }));
  porch.position.set(4, 0.225, 4); porch.castShadow = porch.receiveShadow = true; scene.add(porch);
  phys.addBox([4, 0.225, 4], [1.5, 0.225, 1]);
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.15 * (i + 1), 0.3), porch.material);
    s.position.set(4, 0.075 * (i + 1), 2.85 - (2 - i) * 0.3); s.castShadow = s.receiveShadow = true; scene.add(s);
  }
  phys.addRamp([4, 0, 2.1], [4, 0.45, 3.0], 1.4);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(6, 2.7, 0.2), new THREE.MeshStandardMaterial({ color: 0xe8e2d6 }));
  wall.position.set(-3, 1.35, 5); wall.castShadow = wall.receiveShadow = true; scene.add(wall);
  phys.addBoxFromMesh(wall, 'wall');
  // test pool (?pool=1): a raised tank on the ground, walls 1.5 m, water at 1.4
  if (params.has('pool')) {
    const W = 6, D = 4, H = 1.5, cx = 8, cz = -8;
    for (const [x, z, hx, hz] of [[cx, cz - D / 2 - 0.1, W / 2 + 0.2, 0.1], [cx, cz + D / 2 + 0.1, W / 2 + 0.2, 0.1], [cx - W / 2 - 0.1, cz, 0.1, D / 2], [cx + W / 2 + 0.1, cz, 0.1, D / 2]]) {
      phys.addBox([x, H / 2, z], [hx, H / 2, hz], 0, 'pool');
      const m = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, H, hz * 2), new THREE.MeshStandardMaterial({ color: 0xdfe8ec }));
      m.position.set(x, H / 2, z); scene.add(m);
    }
    const water = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: 0x2a8fbf, transparent: true, opacity: 0.55, roughness: 0.1 }));
    water.rotation.x = -Math.PI / 2; water.position.set(cx, 1.4, cz); scene.add(water);
    game0.pool = { cx, cz, W, D, surface: 1.4, floor: 0 };
  }
}

status('טוען את עידו…');
const spawn = house?.spawn || { pos: new THREE.Vector3(0, 0, 0), rotY: 0 };
const player = await createPlayer({ scene, phys, spawn });
const rig = createCameraRig({ camera, phys, player });
// water volumes: the house lists its pools (house.water = [{ box: THREE.Box3, surface, floor }]); test pool in ?pool=1
player.stepTop = (x, z, y) => house?.stepTop?.(x, z, y) ?? null;
player.water = (p) => {
  for (const w of house?.water || []) if (p.x > w.box.min.x && p.x < w.box.max.x && p.z > w.box.min.z && p.z < w.box.max.z) return w;
  const t = game0.pool;
  if (t && Math.abs(p.x - t.cx) < t.W / 2 && Math.abs(p.z - t.cz) < t.D / 2) return t;
  return null;
};
rig.snapBehind();
const input = createInput(canvas);

// ---- test hooks (headless checks drive the game through these) ----
const game = { THREE, scene, camera, renderer, phys, player, rig, input, house, env, quality, time: 0, frames: 0, test: params.has('test') };
window.__game = game;
status('מכין את המכונות…');
await setupGame(game);

// the title screen (title.js); its "start" click = pointer lock + audio allowed
const title = createTitle(game, { onStart() {
  input.requestLock(); if (game.welcomed) return; game.welcomed = true;
  const back = (game.save?.playSeconds || 0) > 60;
  setTimeout(() => game.coach?.say(back ? 'welcome_back' : 'welcome'), 600);
  if (!game.save?.tutorialDone) setTimeout(() => game.tutorial?.start(), 5200);   // after "welcome to your gym"
} });
game.title = title;
const loadingEl = document.getElementById('loading');
if (params.has('test')) loadingEl.style.display = 'none'; else { loadingEl.classList.add('out'); setTimeout(() => { loadingEl.style.display = 'none'; }, 950); }
if (!params.has('test') || params.has('title')) title.open();
canvas.addEventListener('click', () => { if (!game.exercise && !game.titleOn) input.requestLock(); });

// Post: ambient occlusion (contact shadows in corners, under furniture, between arm and body).
// Off on 'low' or with ?post=0.
let composer = null, aoPass = null, film = null;
if (quality.level !== 'low' && params.get('post') !== '0') {
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
  ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1, scale: 1, samples: quality.level === 'high' ? 16 : 8 });
  ao.blendIntensity = 0.85;
  // Ido's own body gets only a little of the AO: on a skinned body in a tight crease (the armpit on a lateral raise / pec deck) it came
  // out as grey grain on the white shirt whatever the denoise (19 Dec: ?post=0 was clean; wider denoise / smaller radius did not help;
  // hiding him from the AO painted the shelf behind onto his shirt). Right after the AO's own depth pass, his meshes are drawn white
  // into a mask that shares that depth (equal test = only where he is in front), and the blend uses 25 % of the AO there.
  // Cost: one extra draw of his meshes, no extra scene pass. ?aobody=1 = full AO on him again.
  if (params.get('aobody') !== '1') {
    const maskRT = new THREE.WebGLRenderTarget(1, 1, { depthTexture: ao.depthTexture, depthBuffer: true });
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, depthWrite: false, depthFunc: THREE.LessEqualDepth });
    const meshes = []; player.root.traverse(o => { if (o.isMesh) meshes.push(o); });
    const origOverride = ao.renderOverride.bind(ao);
    ao.renderOverride = (renderer, mat, rt, cc, ca) => {
      origOverride(renderer, mat, rt, cc, ca);
      if (rt !== ao.normalRenderTarget) return;
      if (maskRT.width !== rt.width || maskRT.height !== rt.height) maskRT.setSize(rt.width, rt.height);
      const keepClear = renderer.getClearColor(new THREE.Color()), keepA = renderer.getClearAlpha(), keepAuto = renderer.autoClear;
      renderer.setRenderTarget(maskRT); renderer.autoClear = false;
      renderer.setClearColor(0x000000, 1); renderer.clear(true, false, false);
      const mats = meshes.map(m => m.material); meshes.forEach(m => { m.material = white; });
      renderer.render(player.root, camera);
      meshes.forEach((m, i) => { m.material = mats[i]; });
      renderer.setClearColor(keepClear, keepA); renderer.autoClear = keepAuto;
    };
    ao.blendMaterial.uniforms.tMask = { value: maskRT.texture };
    ao.blendMaterial.fragmentShader = ao.blendMaterial.fragmentShader
      .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse;\n\t\tuniform sampler2D tMask;')
      .replace('mix(vec3(1.), texel.rgb, intensity)', 'mix(vec3(1.), texel.rgb, intensity * (1.0 - 0.75 * texture2D(tMask, vUv).r))');
    ao.blendMaterial.needsUpdate = true;
    game.aoMask = maskRT;
  }
  // leaves, grass blades and flowers are left out of the AO's own depth pass: thousands of tiny cards gave it only noise and cost it a second
  // drawing of a million triangles
  const LEAFY = /tufts|leaves|flower|fern|shrub|tree_olive_far|:blades/, seeAll = ao.overrideVisibility.bind(ao);
  ao.overrideVisibility = () => { seeAll(); scene.traverse(o => { if (o.isMesh && (o.userData.leafy ??= LEAFY.test(o.name) || LEAFY.test(o.material?.name || ''))) o.visible = false; }); };
  aoPass = ao;
  composer.addPass(ao);
  composer.addPass(film = new FilmPass());
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(innerWidth, innerHeight);
  addEventListener('resize', () => composer.setSize(innerWidth, innerHeight));
}
// live mirrors (high only): ?mirror=0 = the old still ones
const mirrors = quality.level === 'high' && house && params.get('mirror') !== '0' ? createMirrors({ scene, camera, renderer, house, phys, player }) : null;
game.mirrors = mirrors;
const eye = house ? createEye({ renderer, camera, house, film }) : null;
game.lamps = null; game.film = film; game.eye = eye; game.ao = aoPass;
const lamps = game.lamps = house ? createLamps({ scene, house, player, camera }) : null;
const garden = game.garden = house ? createGardenLife({ scene, phys, player }) : null;
const render = () => { camera.updateMatrixWorld(); moveLawn(camera, player.root.position); mirrors?.render(); if (composer) composer.render(); else renderer.render(scene, camera); };
game.render = render;

let last = performance.now();
let errShown = 0;
// Auto quality: if frames STAY slow, drop the expensive parts one at a time, live: the live mirror, then ambient occlusion, then
// resolution. A single freeze (loading a new house, a shader being built, the tab in the background) never counts: frames over a
// quarter of a second are ignored, every pause / upgrade starts the clock again, and two slow stretches in a row are needed.
// (Before 22 Dec one freeze lowered the picture for good.) A level he picked himself in the Esc menu is never touched.
const STEPS = [
  () => { if (!mirrors) return false; mirrors.on = false; return 'live mirrors off'; },
  () => { if (!aoPass?.enabled) return false; aoPass.enabled = false; house?.setContactShadows?.(true); return 'AO off'; },
  () => { renderer.setPixelRatio(Math.max(0.75, renderer.getPixelRatio() * 0.8)); renderer.setSize(innerWidth, innerHeight); return 'lower resolution'; },
];
// off = bit per step. The mirrors only go when they were really being drawn while it was slow (outside they cost nothing).
const aq = { off: 0, acc: 0, n: 0, slow: 0, seen: 0, warm: 5, auto: !params.has('q') && !quality.manual };
game.autoQuality = aq;
const ALL = (1 << STEPS.length) - 1;
game.fpsReset = (warm = 4) => { aq.acc = aq.n = aq.slow = 0; aq.warm = Math.max(aq.warm, warm); };
document.addEventListener('visibilitychange', () => game.fpsReset(2));
if (aq.auto && !params.has('test')) { const was = savedStep(); STEPS.forEach((f, k) => { if (was >> k & 1) { f(); aq.off |= 1 << k; } }); }
function autoQuality(dt) {
  if (!aq.auto || aq.off === ALL) return;
  if (game.paused || document.hidden) { game.fpsReset(1); return; }
  if (game.revealing) { game.fpsReset(4); return; }          // the building film is heavy and short: it says nothing about the game
  if (dt > 0.25) return;
  if (aq.warm > 0) { aq.warm -= dt; return; }
  if (!aq.n && !aq.slow) aq.seen = 0;
  aq.acc += dt; aq.n++; if (mirrors?.on && mirrors.live.length) aq.seen += dt;
  if (aq.acc < 5) return;
  const fps = aq.n / aq.acc; aq.acc = aq.n = 0;
  if (fps >= 45) { aq.slow = 0; return; }
  if (++aq.slow < 2) return;
  let what = false;
  for (let k = 0; k < STEPS.length && !what; k++) {
    if (aq.off >> k & 1 || (k === 0 && mirrors && aq.seen < 4)) continue;      // of the ten slow seconds
    aq.off |= 1 << k; what = STEPS[k]();
  }
  if (!what) { game.fpsReset(2); return; }
  console.info('auto quality:', what, 'at', fps.toFixed(0), 'fps'); saveStep(aq.off); game.fpsReset(2);
}
function frame(now) {
  requestAnimationFrame(frame);           // first, so one bad frame can never freeze the game
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  autoQuality((now - (frame.prev || now)) / 1000); frame.prev = now;
  try { step(dt); } catch (e) { if (errShown++ < 5) console.error(e); }
  music.update(dt);                       // also while a menu is open
  render();
}
const NO_KEYS = {};                       // while the new house is shown he stands still
function step(dt) {
  game.time += dt; game.frames++;
  const inp = input.take(); game.wheel?.take(inp);
  if (game.paused) return;
  title.update(dt);
  player.update(dt, (rig.cine && game.revealing) || game.titleOn ? NO_KEYS : input.st, rig.moveYaw);
  phys.step(dt);
  rig.update(dt, inp);
  house?.update?.(dt, game.time);
  env?.update?.(dt); eye?.update(dt, game.night || 0); game.indoorLight?.(dt, eye?.inside); lamps?.update(dt, game.night || 0, eye?.inside); garden?.update(dt, game.night || 0, eye?.inside);
  game.onStep?.(dt, inp);
}
game.step = step;
game.buildMs = Math.round(performance.now() - T0);
if (params.has('test')) { if (params.has('tut')) game.tutorial?.start(); render(); window.__ready = true; }
else { requestAnimationFrame(frame); window.__ready = true; }
