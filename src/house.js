// Ido's house, yard and lot as stage modules (Three.js r169 + Rapier via ./physics.js).
//   const house = await createHouse({ scene, phys, renderer, quality });
//   await house.setStage(1);  house.slots / spawn / navPoints / rooms / update(dt,t) / dispose()
// Units: metres, +Y up, the house front faces +Z. Static geometry is merged per material inside each
// module. Visible stairs have no colliders: each flight gets one invisible phys.addRamp().
import * as THREE from 'three';
import { castLite } from './shadowlite.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { addWind, matte, windUniforms } from './wind.js';
import { createLawn } from './grass.js';

// ------------------------------------------------------------------ layout constants
const FL = 0.45, CEIL = 3.15, WTOP = 3.7, EAVE = 3.5, DOORH = 2.1;
const IX0 = -7.2, IX1 = 7.2, IZ0 = -6.0, IZ1 = 4.0;      // interior box
const EX0 = -7.4, EX1 = 7.4, EZ0 = -6.2, EZ1 = 4.2;      // outer box
const HZ = -2.06, VX = 2.4;                               // partition centre lines (front band / back band, kitchen | bedroom)
const DX = 5.4;                                           // front door / path / porch centre x
const FRONT_DOOR = [4.9, 5.9], O_KITCHEN = [-0.8, 1.4], D_BED = [3.7, 4.7];
const WIN_Y0 = FL + 0.9, WIN_Y1 = FL + DOORH;
const LOT = 19.7;
const INT_ENV = 0.3;                                      // sky environment light reaching interior surfaces (no occlusion in IBL, so keep it low; outdoors stay at 1.0)
const GYM_DOOR = [0.2, 1.8], BACK_DOOR = [0.9, 1.9], BDX = 1.4;                      // stage 2: west doorway to the gym wing, kitchen back door
const POOL = { x0: 11.8, x1: 17.8, z0: -2.3, z1: 1.2, top: 0.10, surf: 0.05, shallow: -0.65, deep: -1.35, sl0: 14.3, sl1: 15.8 };          // stage 3 pool basin (inside the walls)
const POOL_HOLE = { x0: 11.5, x1: 18.5, z0: -3.0, z1: 1.5 };                           // ground cut out under the pool (outer walls 0.3 thick)
const POOL_DECK = { x0: 10.3, x1: 19.2, z0: -4.6, z1: 2.7 };                           // tiled deck round the pool
const POOL6 = { x0: 11.4, x1: 17.4, z0: -5.0, z1: 7.0, top: 0.10, surf: 0.05, shallow: -0.65, deep: -1.55, sl0: -1.4, sl1: 1.4 };          // stage 6 pool basin 12 x 6 m (long axis along z, shallow end north)
const POOL6_HOLE = { x0: 11.0, x1: 18.0, z0: -5.5, z1: 7.5 };                          // ground cut out under it (on the 0.5 m grid of the lawn mesh)
const POOL6_DECK = { x0: 9.6, x1: 18.95, z0: -8.0, z1: 10.0 };                         // wide stone deck round it
const GX0 = -17.6, GZ0 = -8.0, GZ1 = 5.0;                                          // stage 2 gym wing interior (x from GX0 to EX0, z from GZ0 to GZ1)                                         // fence line
const LOT_X0 = -42;                                        // stage 4: the west fence moves out to here (football pitch annex)
const PITCH4 = { x0: -37, x1: -23, z0: -8, z1: 16, cx: -30, cz: 4 };      // stage 4 pitch playing area (14 x 24 m, long side along z)
const TEXTURES = ['dirt_floor', 'leafy_grass', 'bark_brown_02', 'brown_planks_03', 'concrete_pavers_02', 'brushed_concrete_03', 'clay_roof_tiles_02',
  'painted_plaster_wall', 'laminate_floor_02', 'herringbone_parquet', 'rubber_tiles', 'marble_01', 'oak_veneer_01', 'fabric_leather_01',
  'fabric_pattern_07', 'white_plaster_02', 'rubberized_track'];

// real scanned CC0 models (Poly Haven, 1k textures) in assets/models/<id>/model.gltf; indoor = lit with the low interior environment
const MODELS = {
  tree_olive_a: { indoor: false, file: 'model.glb', keepXZ: true }, tree_olive_far: { indoor: false, file: 'model.glb', keepXZ: true }, tree_olive_a_near: { indoor: false, file: 'model.glb', keepXZ: true }, lantern_head: { indoor: false, file: 'model.glb' },
  shrub_02: { indoor: false }, shrub_03: { indoor: false }, shrub_04: { indoor: false }, fern_02: { indoor: false },
  Ottoman_01: { indoor: true }, throw_pillows_01: { indoor: true }, lantern_chandelier_01: { indoor: true },
  sofa_02: { indoor: true }, sofa_03: { indoor: true }, mid_century_lounge_chair: { indoor: true }, painted_wooden_sofa: { indoor: true }, Sofa_01: { indoor: true }, ArmChair_01: { indoor: true }, modern_arm_chair_01: { indoor: true }, coffee_table_round_01: { indoor: true }, modern_coffee_table_01: { indoor: true },
  side_table_01: { indoor: true }, pachira_aquatica_01: { indoor: true }, calathea_orbifolia_01: { indoor: true }, potted_plant_04: { indoor: true }, anthurium_botany_01: { indoor: true },
  painted_wooden_chair_01: { indoor: true }, WoodenTable_02: { indoor: true }, dining_table: { indoor: true }, SchoolDesk_01: { indoor: true }, SchoolChair_01: { indoor: true },
  wooden_bookshelf_worn: { indoor: true }, painted_wooden_nightstand: { indoor: true }, Shelf_01: { indoor: true }, ceramic_vase_01: { indoor: true }, ceramic_vase_02: { indoor: true }, desk_lamp_arm_01: { indoor: true },
};
const rng32 = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hash3 = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
// a bare stretch of wall where the game may hang a framed photo: pos = frame centre ON the wall, normal points into the room
const PS = (x, z, nx, nz, roomId, maxW, maxH, y = FL + 1.5) => ({ pos: new THREE.Vector3(x, y, z), normal: new THREE.Vector3(nx, 0, nz), roomId, maxW, maxH });
const order = (o, x, y, z) => { const v = new THREE.Vector3(x, y, z); v.order = o; return v; };

// ------------------------------------------------------------------ shared resources (textures, canvases)
async function makeShared({ scene, phys, renderer, quality }) {
  const loader = new THREE.TextureLoader();
  const base = new URL('../assets/textures/', import.meta.url).href;
  const anis = Math.min(quality?.anisotropy || 4, renderer?.capabilities?.getMaxAnisotropy?.() || 8);
  const cache = new Map();
  const load = async (path, srgb) => {
    const t = await loader.loadAsync(base + path);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anis;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  await Promise.all(TEXTURES.map(async (n) => {
    const [map, nor, rough] = await Promise.all([load(`${n}/diff.jpg`, true), load(`${n}/nor.jpg`, false), load(`${n}/rough.jpg`, false)]);
    cache.set(n, { map, nor, rough });
  }));
  // models: loaded once, normalised (feet on y=0, centred on x/z), cloned per placement (geometry + materials are shared and never disposed per module)
  const modelBase = new URL('../assets/models/', import.meta.url).href, gl = new GLTFLoader(), models = new Map();
  await Promise.all(Object.entries(MODELS).map(async ([id, o]) => {
    try {
      const g = await gl.loadAsync(modelBase + id + '/' + (o.file || 'model.gltf')), root = g.scene; root.updateMatrixWorld(true);
      // plants come as several variants side by side (..._a, _b, ...): split them into separate normalised objects (feet on y=0, centred)
      const groups = new Map();
      for (const ch of [...root.children]) { const k = (/_([a-f])$/.exec(ch.name) || [])[1] || '*'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(ch); }
      const variants = [], mats = new Set();
      for (const list of groups.values()) {
        const vg = new THREE.Group(); list.forEach((c) => vg.add(c)); vg.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(vg, true), c = box.getCenter(new THREE.Vector3());
        vg.position.set(o.keepXZ ? 0 : -c.x, -box.min.y, o.keepXZ ? 0 : -c.z); const pivot = new THREE.Group(); pivot.add(vg); pivot.updateMatrixWorld(true);
        const parts = [];
        vg.traverse((m) => { if (m.isMesh) { m.userData.shared = true; mats.add(m.material); parts.push({ geo: m.geometry, mat: m.material, m: m.matrixWorld.clone() }); } });
        variants.push({ pivot, size: box.getSize(new THREE.Vector3()), parts });
      }
      for (const m of mats) {
        if (m.transmission > 0) { m.transmission = 0; m.transmissionMap = null; m.transparent = true; m.opacity = 0.4; m.depthWrite = false; }      // a transmissive material makes three.js render the whole scene a second time into a transmission buffer
        for (const k of ['map', 'normalMap', 'metalnessMap', 'roughnessMap']) if (m[k]) m[k].anisotropy = anis;
        if (m.metalnessMap && !m.aoMap) { m.aoMap = m.metalnessMap; m.aoMapIntensity = 1; }      // the packed ARM texture carries baked ambient occlusion in R
        m.roughness = Math.max(m.roughness, 0.5); m.metalness = Math.min(m.metalness, 0.25);
        if (m.alphaTest > 0 || m.userData.gltfExtensions === undefined && m.transparent === false && /shrub|fern|calathea|anthurium|pachira|potted/.test(id)) { m.alphaTest = Math.max(m.alphaTest, 0.5); m.transparent = false; m.depthWrite = true; }
        m.side = THREE.DoubleSide;
        if (!o.indoor && /tree|shrub|fern/.test(id)) addWind(m, /tree/.test(id) ? 'tree' : 'bush');
      }
      models.set(id, { variants, pivot: variants[0].pivot, size: variants[0].size, mats: [...mats], indoor: o.indoor });
    } catch (e) { console.warn('model failed', id, e.message); }
  }));
  const S = {
    scene, phys, renderer, quality, anis, models, interior: [], budget: { left: Math.max(0, (quality?.maxLights ?? 4) - 1) },
    tex: (n) => { const t = cache.get(n); if (!t) throw new Error('texture not loaded: ' + n); return t; },
    canvasTex(w, h, draw, srgb = true) {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c); t.anisotropy = anis; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    },
    envTex: () => scene.environment,
    interiorEnv(m, k = 0.3) { m.envMap = scene.environment; m.envMapIntensity = k; S.interior.push(m); },
    owned: [],
    takeLight() { if (S.budget.left > 0) { S.budget.left--; return true; } return false; },
  };
  for (const m of models.values()) if (m.indoor) for (const mat of m.mats) S.interiorEnv(mat, INT_ENV);
  // leaf texture (transparent card pattern for foliage)
  S.leafTex = S.canvasTex(512, 512, (g, w, h) => {
    const r = rng32(7);
    g.clearRect(0, 0, w, h);
    const greens = ['#2f5a1c', '#3d6d22', '#4b7d29', '#5a8a30', '#6a9a38', '#7aa843', '#3a6420'];
    for (let i = 0; i < 1500; i++) {
      const x = r() * w, y = r() * h, a = r() * Math.PI * 2, len = 16 + r() * 22, wd = 7 + r() * 8;
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
        if (x + ox < -40 || x + ox > w + 40 || y + oy < -40 || y + oy > h + 40) continue;
        g.save(); g.translate(x + ox, y + oy); g.rotate(a);
        g.fillStyle = greens[Math.floor(r() * greens.length)];
        g.beginPath(); g.moveTo(-len / 2, 0); g.quadraticCurveTo(0, -wd, len / 2, 0); g.quadraticCurveTo(0, wd, -len / 2, 0); g.fill();
        g.strokeStyle = 'rgba(190,220,120,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-len / 2, 0); g.lineTo(len / 2, 0); g.stroke();
        g.restore();
      }
    }
  });
  S.leafTex.wrapS = S.leafTex.wrapT = THREE.RepeatWrapping;
  // poster / picture atlas: 3 x 2 slots of 340 x 500 px (football posters = ball, goal, word; no clubs or players)
  S.posterTex = S.canvasTex(1024, 1024, (g) => {
    const slot = (i) => [(i % 3) * 340, Math.floor(i / 3) * 500];
    const ball = (cx, cy, r) => {
      g.fillStyle = '#f4f4f0'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
      g.fillStyle = '#1c1c1c'; g.beginPath(); for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + k * Math.PI * 0.4; g[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r * 0.36, cy + Math.sin(a) * r * 0.36); } g.fill();
      for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + k * Math.PI * 0.4 + Math.PI / 5; g.beginPath(); g.arc(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92, r * 0.2, 0, 7); g.fill(); }
      g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
    };
    const rtl = (txt, x, y, px, col, shadow = true) => { g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold ${px}px "Arial Hebrew", Arial, sans-serif`; if (shadow) { g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillText(txt, x + 3, y + 4); } g.fillStyle = col; g.fillText(txt, x, y); };
    let [x0, y0] = slot(0);   // 0: ball on a pitch
    let gr = g.createLinearGradient(0, y0, 0, y0 + 500); gr.addColorStop(0, '#1d6b34'); gr.addColorStop(1, '#0f4a22'); g.fillStyle = gr; g.fillRect(x0, y0, 340, 500);
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 4; g.strokeRect(x0 + 20, y0 + 20, 300, 460); g.beginPath(); g.moveTo(x0 + 20, y0 + 250); g.lineTo(x0 + 320, y0 + 250); g.stroke(); g.beginPath(); g.arc(x0 + 170, y0 + 250, 55, 0, 7); g.stroke();
    ball(x0 + 170, y0 + 250, 62); rtl('כדורגל', x0 + 170, y0 + 85, 78, '#ffffff'); rtl('כל יום', x0 + 170, y0 + 430, 44, '#ffe27a');
    [x0, y0] = slot(1);       // 1: goal with a ball
    gr = g.createLinearGradient(0, y0, 0, y0 + 500); gr.addColorStop(0, '#8fc7ef'); gr.addColorStop(0.62, '#cfe8f7'); gr.addColorStop(0.62, '#2c7a3b'); gr.addColorStop(1, '#1d5a2b'); g.fillStyle = gr; g.fillRect(x0, y0, 340, 500);
    g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(x0 + 40, y0 + 150, 260, 150);
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,255,255,0.65)'; for (let i = 0; i <= 13; i++) { g.beginPath(); g.moveTo(x0 + 40 + i * 20, y0 + 150); g.lineTo(x0 + 40 + i * 20, y0 + 300); g.stroke(); } for (let i = 0; i <= 7; i++) { g.beginPath(); g.moveTo(x0 + 40, y0 + 150 + i * 21.4); g.lineTo(x0 + 300, y0 + 150 + i * 21.4); g.stroke(); }
    ball(x0 + 215, y0 + 395, 38); rtl('גול!', x0 + 170, y0 + 85, 92, '#ffffff');
    [x0, y0] = slot(2);       // 2: motivation
    gr = g.createLinearGradient(0, y0, 0, y0 + 500); gr.addColorStop(0, '#16284f'); gr.addColorStop(1, '#0a1226'); g.fillStyle = gr; g.fillRect(x0, y0, 340, 500);
    rtl('אני', x0 + 170, y0 + 130, 110, '#ffd54a'); rtl('יכול!', x0 + 170, y0 + 250, 110, '#ffffff');
    g.fillStyle = '#ffd54a'; g.beginPath(); g.moveTo(x0 + 120, y0 + 340); g.lineTo(x0 + 220, y0 + 340); g.lineTo(x0 + 200, y0 + 410); g.lineTo(x0 + 140, y0 + 410); g.fill(); g.fillRect(x0 + 160, y0 + 410, 20, 30); g.fillRect(x0 + 135, y0 + 440, 70, 14);
    [x0, y0] = slot(3);       // 3: mountains
    gr = g.createLinearGradient(0, y0, 0, y0 + 500); gr.addColorStop(0, '#f5c784'); gr.addColorStop(0.5, '#f2e2c4'); gr.addColorStop(1, '#d9e6ea'); g.fillStyle = gr; g.fillRect(x0, y0, 340, 500);
    g.fillStyle = '#f7ead0'; g.beginPath(); g.arc(x0 + 230, y0 + 170, 48, 0, 7); g.fill();
    for (const [c, yb, h] of [['#8aa0b4', 330, 150], ['#5f7d92', 380, 130], ['#37566b', 440, 110]]) { g.fillStyle = c; g.beginPath(); g.moveTo(x0, y0 + yb + 40); for (let k = 0; k <= 8; k++) g.lineTo(x0 + k * 42.5, y0 + yb - (k % 2 ? h : h * 0.45) * (0.7 + 0.3 * Math.sin(k * 2.1))); g.lineTo(x0 + 340, y0 + 500); g.lineTo(x0, y0 + 500); g.fill(); }
    [x0, y0] = slot(4);       // 4: sunset sea
    gr = g.createLinearGradient(0, y0, 0, y0 + 500); gr.addColorStop(0, '#3b3f7a'); gr.addColorStop(0.45, '#e98a5b'); gr.addColorStop(0.5, '#f8c77a'); gr.addColorStop(0.5, '#2a5d82'); gr.addColorStop(1, '#10304a'); g.fillStyle = gr; g.fillRect(x0, y0, 340, 500);
    g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(x0 + 170, y0 + 225, 46, Math.PI, 0); g.fill();
    for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(255,220,150,${0.5 - k * 0.03})`; g.fillRect(x0 + 170 - 40 + k * 2, y0 + 255 + k * 17, 80 - k * 4, 4); }
    [x0, y0] = slot(5);       // 5: gym
    g.fillStyle = '#111317'; g.fillRect(x0, y0, 340, 500); g.fillStyle = '#e8402a'; g.fillRect(x0, y0, 340, 14); g.fillRect(x0, y0 + 486, 340, 14);
    rtl('אין קיצורי', x0 + 170, y0 + 120, 62, '#ffffff'); rtl('דרך', x0 + 170, y0 + 195, 62, '#ffffff');
    g.fillStyle = '#c7ccd1'; g.fillRect(x0 + 100, y0 + 300, 140, 10); g.fillStyle = '#e8402a'; g.fillRect(x0 + 80, y0 + 270, 22, 70); g.fillRect(x0 + 238, y0 + 270, 22, 70); g.fillStyle = '#9aa0a6'; g.fillRect(x0 + 62, y0 + 282, 18, 46); g.fillRect(x0 + 260, y0 + 282, 18, 46);
    rtl('כל יום קצת יותר חזק', x0 + 170, y0 + 410, 32, '#ffd54a', false);
  });
  S.posterRect = (i) => { const c = i % 3, r = Math.floor(i / 3); return [c * 340 / 1024, 1 - (r * 500 + 500) / 1024, (c * 340 + 340) / 1024, 1 - r * 500 / 1024]; };
  // stage 2 gym banners (3 stacked 1024 x 340 strips): Hebrew motivation, no brands
  S.gymPosterTex = S.canvasTex(1024, 1024, (g) => {
    const txt = (t, x, y, px, col, sh = true) => { g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold ${px}px "Arial Hebrew", Arial, "Apple Color Emoji", sans-serif`; if (sh) { g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillText(t, x + 4, y + 5); } g.fillStyle = col; g.fillText(t, x, y); };
    let gr = g.createLinearGradient(0, 0, 1024, 0); gr.addColorStop(0, '#141922'); gr.addColorStop(1, '#2c1a14'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 340);
    g.fillStyle = '#ff7a1a'; g.fillRect(0, 0, 1024, 16); g.fillRect(0, 324, 1024, 16); txt('עוד חזרה אחת!', 512, 170, 150, '#ffffff');
    gr = g.createLinearGradient(0, 340, 1024, 680); gr.addColorStop(0, '#0f2a4a'); gr.addColorStop(1, '#12335e'); g.fillStyle = gr; g.fillRect(0, 340, 1024, 340);
    g.fillStyle = '#ffd54a'; g.fillRect(0, 340, 1024, 14); g.fillRect(0, 666, 1024, 14); txt('חזק יותר כל יום', 512, 510, 140, '#ffffff');
    g.fillStyle = '#f2c230'; g.fillRect(0, 680, 1024, 340); txt('עידו 💪', 512, 850, 170, '#1a1a1a', false);
  });
  S.gymPosterRect = (i) => [0, 1 - (i + 1) * 340 / 1024, 1, 1 - i * 340 / 1024];
  // football texture (plain white / black patches, no logos)
  S.ballTex = S.canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, w, h);
    const r = rng32(3);
    g.fillStyle = '#1b1b1b';
    const pent = (cx, cy, rad) => { g.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 5; g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); } g.closePath(); g.fill(); };
    for (const [cx, cy] of [[64, 60], [192, 60], [320, 60], [448, 60], [128, 128], [256, 128], [384, 128], [0, 128], [512, 128], [64, 196], [192, 196], [320, 196], [448, 196]]) pent(cx, cy, 24);
    g.strokeStyle = 'rgba(60,60,60,0.55)'; g.lineWidth = 2;
    for (let i = 0; i < 40; i++) { g.beginPath(); g.moveTo(r() * w, r() * h); g.lineTo(r() * w, r() * h); g.globalAlpha = 0.07; g.stroke(); g.globalAlpha = 1; }
  });
  return S;
}

// ------------------------------------------------------------------ geometry builder (merges per material)
function boxUV(g, tile, rot) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  const tu = tile[0], tv = tile[1];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = x; v = z; } else if (ax >= az) { u = z; v = y; } else { u = x; v = y; }
    uv.setXY(i, (rot ? v : u) / tu, (rot ? u : v) / tv);
  }
  uv.needsUpdate = true;
}

const AO_TAGS = new Set(['sofa', 'tvcab', 'coffee', 'armchair', 'shelf', 'sideboard', 'counter', 'fridge', 'table', 'chair', 'bed', 'wardrobe', 'desk', 'nightstand', 'rack', 'towelstation', 'cooler', 'plant', 'lamp', 'sidetable', 'bin', 'plates', 'ball', 'bench', 'machine']);
class Builder {
  constructor(S, name) {
    this.S = S; this.name = name;
    this.group = new THREE.Group(); this.group.name = name;
    this.mats = {}; this.buckets = {}; this.owned = []; this.ownTex = [];
    this.colliders = []; this.obstacles = []; this.walls = []; this.steps = [];
    this.cur = new THREE.Matrix4(); this.rot = 0; this.stack = [];
    this._t = new THREE.Matrix4(); this._r = new THREE.Matrix4(); this._v = new THREE.Vector3();
  }
  mat(key, s = {}) {
    if (s.basic) {          // flat translucent dark decals (fake contact shadows): vertex alpha, double sided, no depth write
      const mb = new THREE.MeshBasicMaterial({ color: 0x000000, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      mb.userData.tile = [1, 1]; mb.userData.cast = false; mb.userData.receive = false; this.mats[key] = mb; this.owned.push(mb); return mb;
    }
    const m = new THREE.MeshStandardMaterial({ color: s.color ?? 0xffffff, roughness: s.rough ?? (s.tex ? 1 : 0.8), metalness: s.metal ?? 0 });
    if (s.tex) {
      const t = this.S.tex(s.tex);
      m.map = t.map; m.normalMap = t.nor; if (!s.noRough) m.roughnessMap = t.rough;
      m.normalScale.set(s.normal ?? 1, s.normal ?? 1);
      if (s.noMap) m.map = null;
    }
    if (s.map) m.map = s.map;
    if (s.vcol) m.vertexColors = true;
    if (s.emissive !== undefined) { m.emissive.set(s.emissive); m.emissiveIntensity = s.ei ?? 1; }
    if (s.transparent) { m.transparent = true; m.opacity = s.opacity ?? 0.5; m.depthWrite = false; }
    if (s.alphaTest) m.alphaTest = s.alphaTest;
    if (s.side) m.side = s.side;
    if (s.envMap) { m.envMap = s.envMap; m.envMapIntensity = s.envK ?? 1; }
    m.userData.tile = Array.isArray(s.tile) ? s.tile : [s.tile ?? 1, s.tile ?? 1];
    m.userData.cast = s.cast !== false; m.userData.receive = s.receive !== false;
    if (s.env === 'int') this.S.interiorEnv(m, (s.metal ?? 0) > 0.5 ? Math.min(s.envK ?? 0.45, 0.45) : Math.min(s.envK ?? INT_ENV, INT_ENV));
    this.mats[key] = m; this.owned.push(m);
    return m;
  }
  trackTex(t) { this.ownTex.push(t); return t; }
  // the visible top of a stair tread (world x/z footprint + top height). Stairs have no colliders (one invisible ramp per flight),
  // so the player's feet are put on these treads by foot IK (player.js) instead of floating on the ramp.
  step(x0, x1, z0, z1, top, thick = 9) { this.steps.push([Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1), top, thick]); }       // thick = how far down the tread is solid (an open oak tread is a 5 cm plank, free air below)
  push(x, y, z, ry = 0) {
    this.stack.push({ m: this.cur.clone(), rot: this.rot });
    this._t.makeTranslation(x, y, z); this._r.makeRotationY(ry);
    this.cur.multiply(this._t).multiply(this._r); this.rot += ry;
  }
  pop() { const s = this.stack.pop(); this.cur.copy(s.m); this.rot = s.rot; }
  add(key, geo, o = {}) {
    const m = this.mats[key]; if (!m) throw new Error('builder ' + this.name + ': no material ' + key);
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    const mat4 = new THREE.Matrix4().copy(this.cur); if (o.m) mat4.multiply(o.m);
    g.applyMatrix4(mat4);
    for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv' && !(n === 'color' && m.vertexColors)) g.deleteAttribute(n);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (o.uv === 'keep') {
      if (o.uvScale) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * o.uvScale[0], uv.getY(i) * o.uvScale[1]); }
    } else boxUV(g, m.userData.tile, o.rot);
    if (m.vertexColors && !g.attributes.color) {
      const c = o.color ? new THREE.Color(o.color) : new THREE.Color(1, 1, 1), a = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < g.attributes.position.count; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    }
    if (o.crown) {      // tree crown: normals and brightness follow the whole crown, not each little clump (reads as one big lit volume)
      const c = o.crown, p = g.attributes.position, n = g.attributes.normal, col = g.attributes.color;
      for (let i = 0; i < p.count; i++) {
        const dx = p.getX(i) - c.x, dy = p.getY(i) - c.y, dz = p.getZ(i) - c.z, len = Math.hypot(dx, dy, dz) || 1;
        const nx = n.getX(i) * 0.3 + dx / len * 0.7, ny = n.getY(i) * 0.3 + dy / len * 0.7 + 0.12, nz = n.getZ(i) * 0.3 + dz / len * 0.7, nl = Math.hypot(nx, ny, nz) || 1;
        n.setXYZ(i, nx / nl, ny / nl, nz / nl);
        if (col) { const h = Math.max(-1, Math.min(1, dy / c.R)), d = Math.min(1.25, len / c.R), k = 0.26 + 0.5 * (h * 0.5 + 0.5) + 0.42 * d * d, hue = c.hue ?? 1; col.setXYZ(i, Math.min(1.3, k * hue * 0.97), Math.min(1.3, k), Math.min(1.3, k * 0.8 / hue)); }
      }
    }
    (this.buckets[key] ||= []).push(g);
    return g;
  }
  // box with its bottom-centre at (cx, y0, cz); o.ry yaw, o.r corner radius
  box(key, cx, y0, cz, w, h, d, o = {}) {
    const geo = o.r ? new RoundedBoxGeometry(w, h, d, 2, Math.min(o.r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)) : new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Matrix4().makeTranslation(cx, y0 + h / 2, cz);
    if (o.ry) m.multiply(new THREE.Matrix4().makeRotationY(o.ry));
    if (o.rx) m.multiply(new THREE.Matrix4().makeRotationX(o.rx));
    if (o.rz) m.multiply(new THREE.Matrix4().makeRotationZ(o.rz));
    return this.add(key, geo, { ...o, m });
  }
  cyl(key, cx, y0, cz, rTop, rBot, h, seg = 16, o = {}) {
    const m = new THREE.Matrix4().makeTranslation(cx, y0 + h / 2, cz);
    if (o.rx) m.multiply(new THREE.Matrix4().makeRotationX(o.rx));
    if (o.rz) m.multiply(new THREE.Matrix4().makeRotationZ(o.rz));
    return this.add(key, new THREE.CylinderGeometry(rTop, rBot, h, seg), { ...o, m });
  }
  sph(key, cx, cy, cz, r, o = {}) {
    const m = new THREE.Matrix4().makeTranslation(cx, cy, cz);
    if (o.sx || o.sy || o.sz) m.multiply(new THREE.Matrix4().makeScale(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1));
    return this.add(key, new THREE.SphereGeometry(r, o.ws ?? 16, o.hs ?? 12), { ...o, m });
  }
  // flat quad on a wall/surface; uvRect = [u0,v0,u1,v1]; faces +Z in local space, rotated by ry/rx
  quad(key, cx, cy, cz, w, h, o = {}) {
    const g = new THREE.PlaneGeometry(w, h);
    if (o.uvRect) { const [u0, v0, u1, v1] = o.uvRect, uv = g.attributes.uv; uv.setXY(0, u0, v1); uv.setXY(1, u1, v1); uv.setXY(2, u0, v0); uv.setXY(3, u1, v0); }
    const m = new THREE.Matrix4().makeTranslation(cx, cy, cz);
    if (o.ry) m.multiply(new THREE.Matrix4().makeRotationY(o.ry));
    if (o.rx) m.multiply(new THREE.Matrix4().makeRotationX(o.rx));
    return this.add(key, g, { ...o, m, uv: 'keep' });
  }
  world(x, y, z) { return this._v.set(x, y, z).applyMatrix4(this.cur).clone(); }
  // static collider: bottom-centre local coords, full sizes
  col(cx, y0, cz, w, h, d, tag = 'static') {
    const p = this.world(cx, y0 + h / 2, cz);
    const c = this.S.phys.addBox([p.x, p.y, p.z], [w / 2, h / 2, d / 2], this.rot, tag);
    this.colliders.push(c);
    this.obstacles.push({ x: p.x, z: p.z, hx: w / 2, hz: d / 2, ry: this.rot, y0: p.y - h / 2, y1: p.y + h / 2, tag });
    if (AO_TAGS.has(tag)) this.aoRect(cx, y0 + 0.005, cz, w + 0.02, d + 0.02, 0, Math.min(0.3, 0.1 + Math.min(w, d) * 0.2), 0.5);
    return c;
  }
  colCyl(cx, y0, cz, r, h, tag = 'static') {
    const p = this.world(cx, y0 + h / 2, cz);
    const c = this.S.phys.addCylinder([p.x, p.y, p.z], h / 2, r, tag);
    this.colliders.push(c);
    this.obstacles.push({ x: p.x, z: p.z, hx: r, hz: r, ry: 0, y0: p.y - h / 2, y1: p.y + h / 2, tag, round: true });
    if (AO_TAGS.has(tag)) this.aoRect(cx, y0 + 0.005, cz, r * 2, r * 2, 0, 0.14, 0.45);
    return c;
  }
  // soft dark ring around a footprint on the floor (contact shadow) and soft strips along wall bases / ceiling edges
  aoRect(cx, y, cz, w, d, ry, m = 0.28, a = 0.42) {
    if (!this.mats.ao) return;
    const hw = w / 2, hd = d / 2, pos = [], col = [], idx = [];
    for (const [x, z] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) { pos.push(x, 0, z); col.push(0, 0, 0, a); }
    for (const [x, z] of [[-hw - m, -hd - m], [hw + m, -hd - m], [hw + m, hd + m], [-hw - m, hd + m]]) { pos.push(x, 0, z); col.push(0, 0, 0, 0); }
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; idx.push(i, j, 4 + j, i, 4 + j, 4 + i); }
    idx.push(0, 1, 2, 0, 2, 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx);
    this.add('ao', g, { m: new THREE.Matrix4().makeTranslation(cx, y, cz).multiply(new THREE.Matrix4().makeRotationY(ry)), uv: 'keep' });
  }
  aoStrip(x0, z0, x1, z1, nx, nz, depth, y, a) {
    if (!this.mats.ao) return;
    const pos = [x0, y, z0, x1, y, z1, x1 + nx * depth, y, z1 + nz * depth, x0 + nx * depth, y, z0 + nz * depth], col = [0, 0, 0, a, 0, 0, 0, a, 0, 0, 0, 0, 0, 0, 0, 0];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.add('ao', g, { uv: 'keep' });
  }
  // a scanned model, local coordinates (bottom centre): o.variant, o.scale (number or [x,y,z]), o.fit = [w, d] target footprint, o.tag = add a box collider
  model(id, x, y, z, ry = 0, o = {}) {
    const mo = this.S.models.get(id); if (!mo) return null;
    const v = mo.variants[(o.variant ?? 0) % mo.variants.length];
    let sc = o.scale ?? 1; if (o.fit) sc = Math.min(o.fit[0] / v.size.x, o.fit[1] / v.size.z);
    const sv = Array.isArray(sc) ? sc : [sc, sc, sc];
    const c = v.pivot.clone(true), p = this.world(x, y, z);
    c.scale.set(...sv); c.position.copy(p); c.rotation.y = this.rot + ry;
    c.traverse((m) => { if (m.isMesh) { m.castShadow = o.cast !== false; m.receiveShadow = true; } });
    this.group.add(c);
    const w = v.size.x * sv[0], h = v.size.y * sv[1], d = v.size.z * sv[2];
    if (o.tag) { const q = Math.abs(Math.sin(ry)) > 0.7; this.col(x, y, z, q ? d : w, o.colH ?? h, q ? w : d, o.tag); }
    return { w, h, d };
  }
  // many copies of one model variant as InstancedMesh (outdoor planting): list = [{ x, y?, z, ry?, s? }] in world coordinates
  instances(id, variant, list, o = {}) {
    const mo = this.S.models.get(id); if (!mo || !list.length) return;
    const v = mo.variants[variant % mo.variants.length], q = new THREE.Matrix4(), t = new THREE.Matrix4(), col = new THREE.Color();
    for (const part of v.parts) {
      const im = new THREE.InstancedMesh(part.geo, part.mat, list.length);
      list.forEach((it, i) => {
        const sy = (it.s ?? 1) * (it.sy ?? 1); if (it.q) q.makeRotationFromQuaternion(it.q).scale(new THREE.Vector3(it.s ?? 1, sy, it.s ?? 1)); else q.makeRotationY(it.ry ?? 0).scale(new THREE.Vector3(it.s ?? 1, sy, it.s ?? 1)); t.makeTranslation(it.x, it.y ?? 0, it.z);
        im.setMatrixAt(i, t.multiply(q).multiply(part.m));
        if (!o.noTint) { const k = 0.8 + (hash3(it.x * 3.1, it.z * 1.7, 5) * 0.35); col.setRGB(k, k, k); im.setColorAt(i, col); }
      });
      im.castShadow = o.cast !== false; im.receiveShadow = true; im.frustumCulled = false; im.userData.shared = true; im.name = this.name + ':inst:' + id;
      this.group.add(im); if (im.castShadow && part.geo.index?.count > 90000) castLite(im);
    }
  }
  light(l) { this.group.add(l); this.lights = this.lights || []; this.lights.push(l); return l; }
  finish() {
    for (const [key, list] of Object.entries(this.buckets)) {
      const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (!merged) throw new Error('merge failed for ' + this.name + '/' + key);
      if (list.length > 1) list.forEach((g) => g.dispose());
      const m = this.mats[key];
      const mesh = new THREE.Mesh(merged, m);
      mesh.name = this.name + ':' + key;
      mesh.castShadow = m.userData.cast; mesh.receiveShadow = m.userData.receive;
      this.group.add(mesh);
    }
    this.buckets = {};
    return this.group;
  }
  dispose() {
    this.group.traverse((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
    this.owned.forEach((m) => { const i = this.S.interior.indexOf(m); if (i >= 0) this.S.interior.splice(i, 1); m.dispose(); });
    this.ownTex.forEach((t) => t.dispose());
  }
}

// wall run with openings. axis 'x': runs along x at z=c; 'z': runs along z at x=c.
// skins: [{ off, th, mat, s0?, s1?, y0?, skirt? }]  openings: [{ a, b, y0, y1, kind: 'door'|'open'|'window' }]
function wallRun(b, o) {
  const { axis, c, s0, s1, y0, y1, t } = o, SB = o.base ?? FL, STOP = o.top ?? CEIL;
  const ops = (o.openings || []).slice().sort((p, q) => p.a - q.a);
  const mk = (sa, sb, ya, yb, off, th, key) => {
    if (sb - sa < 1e-4 || yb - ya < 1e-4) return;
    const sm = (sa + sb) / 2, len = sb - sa, h = yb - ya;
    if (axis === 'x') b.box(key, sm, ya, c + off, len, h, th); else b.box(key, c + off, ya, sm, th, h, len);
  };
  for (const sk of o.skins) {
    const a0 = Math.max(s0, sk.s0 ?? s0), a1 = Math.min(s1, sk.s1 ?? s1), ys = sk.y0 ?? y0;
    let cur = a0;
    for (const op of ops) {
      const oa = Math.max(op.a, a0), ob = Math.min(op.b, a1);
      if (ob <= oa) continue;
      mk(cur, oa, ys, y1, sk.off, sk.th, sk.mat);
      mk(oa, ob, ys, op.y0, sk.off, sk.th, sk.mat);
      mk(oa, ob, op.y1, y1, sk.off, sk.th, sk.mat);
      cur = ob;
    }
    mk(cur, a1, ys, y1, sk.off, sk.th, sk.mat);
    if (sk.skirt) {   // skirting board on the room-side face, skipped across doorways
      const face = sk.off + Math.sign(sk.off) * (sk.th / 2 + 0.01);
      let sc = a0;
      const nrm = Math.sign(sk.off), fc = c + sk.off + nrm * sk.th / 2;      // room-facing wall surface (perpendicular coordinate)
      const strip = (sa, sb, depth, y, al) => { if (sb - sa > 0.02) { if (axis === 'x') b.aoStrip(sa, fc, sb, fc, 0, nrm, depth, y, al); else b.aoStrip(fc, sa, fc, sb, nrm, 0, depth, y, al); } };
      for (const op of ops.filter((p) => p.kind !== 'window')) {
        const oa = Math.max(op.a, a0), ob = Math.min(op.b, a1);
        if (ob <= oa) continue;
        mk(sc, oa, SB, SB + 0.11, face, 0.02, 'trim'); strip(sc, oa, 0.55, SB + 0.004, 0.4); sc = ob;
      }
      mk(sc, a1, SB, SB + 0.11, face, 0.02, 'trim'); strip(sc, a1, 0.55, SB + 0.004, 0.4);
      strip(a0, a1, 0.45, STOP - 0.004, 0.3);
    }
  }
  // colliders: solid across windows, cut at doorways, lintel above them
  const cut = ops.filter((p) => p.kind !== 'window');
  const cy0 = o.collY0 ?? y0, mc = (sa, sb, ya, yb) => {
    if (sb - sa < 0.02 || yb - ya < 0.02) return;
    const sm = (sa + sb) / 2, len = sb - sa;
    if (axis === 'x') b.col(sm, ya, c, len, yb - ya, t, 'wall'); else b.col(c, ya, sm, t, yb - ya, len, 'wall');
  };
  let cur = s0;
  const seg = (sa, sb) => { if (sb - sa > 0.02) b.walls.push(axis === 'x' ? { ax: sa, az: c, bx: sb, bz: c, y0: cy0, y1 } : { ax: c, az: sa, bx: c, bz: sb, y0: cy0, y1 }); };
  for (const op of cut) { mc(cur, op.a, cy0, y1); seg(cur, op.a); mc(op.a, op.b, op.y1, y1); cur = op.b; }
  mc(cur, s1, cy0, y1); seg(cur, s1);
}

// trim around a doorway / opening (liners + architraves) and window frames with glass
function openingTrim(b, o, op) {
  const { axis, c, t } = o, a = op.a, bb = op.b, y0 = op.y0, y1 = op.y1, w = bb - a;
  const P = (s, y, p, ws, h, dp) => { if (axis === 'x') b.box('trim', s, y, c + p, ws, h, dp); else b.box('trim', c + p, y, s, dp, h, ws); };
  if (op.kind !== 'window') {
    const jw = 0.07;
    P(a + 0.01, y0, 0, 0.02, y1 - y0, t); P(bb - 0.01, y0, 0, 0.02, y1 - y0, t); P((a + bb) / 2, y1 - 0.02, 0, w, 0.02, t);
    for (const side of [-1, 1]) {
      const p = side * (t / 2 + 0.01);
      P(a - jw / 2, y0, p, jw, y1 - y0 + 0.07, 0.02); P(bb + jw / 2, y0, p, jw, y1 - y0 + 0.07, 0.02); P((a + bb) / 2, y1, p, w + jw * 2, 0.07, 0.02);
    }
    return;
  }
  const fw = 0.06, dpt = 0.1;
  P(a + fw / 2, y0, 0, fw, y1 - y0, dpt); P(bb - fw / 2, y0, 0, fw, y1 - y0, dpt);
  P((a + bb) / 2, y0, 0, w, fw, dpt); P((a + bb) / 2, y1 - fw, 0, w, fw, dpt);
  P((a + bb) / 2, y0, 0, 0.04, y1 - y0, dpt - 0.02);                       // mullion
  P((a + bb) / 2, y0 + (y1 - y0) * 0.62, 0, w, 0.04, dpt - 0.02);          // transom
  // glass
  if (axis === 'x') b.box('glass', (a + bb) / 2, y0 + fw, c, w - fw * 2, y1 - y0 - fw * 2, 0.012); else b.box('glass', c, y0 + fw, (a + bb) / 2, 0.012, y1 - y0 - fw * 2, w - fw * 2);
  // sills: outside (stone) and inside (board)
  const ex = o.ext;
  const sillOut = ex * (t / 2 + 0.04), sillIn = -ex * (t / 2 + 0.03);
  if (axis === 'x') { b.box('plinth', (a + bb) / 2, y0 - 0.04, c + sillOut, w + 0.16, 0.05, 0.1, { r: 0.01 }); b.box('trim', (a + bb) / 2, y0 - 0.025, c + sillIn, w + 0.1, 0.035, 0.1, { r: 0.008 }); }
  else { b.box('plinth', c + sillOut, y0 - 0.04, (a + bb) / 2, 0.1, 0.05, w + 0.16, { r: 0.01 }); b.box('trim', c + sillIn, y0 - 0.025, (a + bb) / 2, 0.1, 0.035, w + 0.1, { r: 0.008 }); }
}

// @@MODULES-START

// ================================================================== MODULE: lot (ground, fence, gate, path, trees)
function leafClump(b, cx, cy, cz, r, seed, sy = 0.85, crown = null) {
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (hash3(x * 3 + seed, y * 3, z * 3) - 0.5) * 0.4;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  const m = new THREE.Matrix4().makeTranslation(cx, cy, cz).multiply(new THREE.Matrix4().makeScale(r * 1.1, r * sy, r * 1.1));
  const cc = new Float32Array(p.count * 3), hue = 0.85 + hash3(seed, 1, 2) * 0.3;
  for (let i = 0; i < p.count; i++) { const l = Math.hypot(p.getX(i), p.getY(i), p.getZ(i)) || 1, t = p.getY(i) / l * 0.5 + 0.5, k = 0.38 + 0.8 * t * t; cc[i * 3] = k * hue * 0.98; cc[i * 3 + 1] = k; cc[i * 3 + 2] = k * 0.82 / hue; }
  g.setAttribute('color', new THREE.BufferAttribute(cc, 3));
  b.add('leaves', g, { m, uv: 'keep', uvScale: [5, 3], crown });
  b.sph('leafcore', cx, cy, cz, r * 0.78, { sy: sy, ws: 10, hs: 8 });
}

// scanned CC0 trees (Poly Haven island_tree_01 / _02 = olive-like, othonna = cypress-like), instanced: placements are collected in T and drawn by plantTrees()
function addTree(b, T, x, z, s, seed, solid = true) {          // garden trees (solid = the player can get close): the less simplified "near" scans
  const rnd = rng32(seed);
  if (!solid) { T.far.push({ x, y: -0.03, z, ry: rnd() * 6.283, s: s * 0.62 }); return; }
  T.na.push({ x, y: -0.03, z, ry: rnd() * 6.283, s: s * (seed % 2 ? 0.95 : 0.85) });
  b.colCyl(x, 0, z, 0.26 * s, 2.0, 'tree');
}
function plantTrees(b, T) {
  b.instances('tree_olive_a_near', 0, T.na);
  b.instances('tree_olive_a', 0, T.a);
  b.instances('tree_olive_far', 0, T.far, { cast: false });
  b.instances('lantern_head', 0, T.lan, { cast: false, noTint: true });
}

function addBush(b, x, z, s, seed) {
  const rnd = rng32(seed);
  for (let i = 0; i < 3; i++) leafClump(b, x + (rnd() - 0.5) * 0.7 * s, 0.38 * s + i * 0.04, z + (rnd() - 0.5) * 0.5 * s, 0.5 * s * (0.8 + rnd() * 0.4), seed + i * 7, 0.8);
  b.colCyl(x, 0, z, 0.5 * s, 0.9, 'bush');
}


// ---- ground cover: 3D grass tufts (instanced blades) and a few meadow flowers
function tuftGeometry() {
  const rnd = rng32(9), pos = [], nor = [], col = [], idx = [];
  for (let k = 0; k < 15; k++) {
    const a = rnd() * 6.283, r = rnd() * 0.05, h = 0.07 + rnd() * 0.15, w = 0.007 + rnd() * 0.007, lean = 0.02 + rnd() * 0.07;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r, tx = Math.cos(a + 1.5708), tz = Math.sin(a + 1.5708), lx = Math.cos(a) * lean, lz = Math.sin(a) * lean, v0 = pos.length / 3;
    for (const sg of [-1, 1]) { pos.push(cx + tx * w * sg, 0, cz + tz * w * sg); col.push(0.045, 0.085, 0.02); }
    for (const sg of [-1, 1]) { pos.push(cx + tx * w * 0.8 * sg + lx * 0.4, h * 0.5, cz + tz * w * 0.8 * sg + lz * 0.4); col.push(0.12, 0.2, 0.045); }
    pos.push(cx + lx, h, cz + lz); col.push(0.25, 0.33, 0.09);
    for (let i = 0; i < 5; i++) nor.push(0, 1, 0);
    idx.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2, v0 + 2, v0 + 3, v0 + 4);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}
function addGroundCover(b, G, trees, rnd, skip = null, A = false, trk5 = false, mown = null) {
  const TX = trk5 ? TRK5.X : TRK_X, TZ0 = trk5 ? TRK5.Z0 : TRK_Z0, TZ1 = trk5 ? TRK5.Z1 : TRK_Z1, R = (TZ0 - TZ1) / 2, zm = (TZ0 + TZ1) / 2;
  const trackD = (x, z) => (Math.abs(x) <= TX ? Math.min(Math.abs(z - TZ0), Math.abs(z - TZ1)) : Math.abs(Math.hypot(Math.abs(x) - TX, z - zm) - R));
  const clear = (x, z) => {
    if (x < (A ? LOT_X0 : -LOT) + 0.15 || x > LOT - 0.15 || Math.abs(z) > LOT - 0.15) return false;
    if (x > -7.9 && x < 7.9 && z > -6.9 && z < 4.9) return false;                       // house
    if (G && x > -18.5 && x < -7.0 && z > -8.9 && z < 5.9) return false;                // gym wing
    if (A && x > -21.4 && x < -8.9 && z > 5.0 && z < 12.6) return false;                // aerobic wing + its terrace
    if (A && x > -24.5 && x < -17.0 && z > 8.2 && z < 12.0) return false;                // terrace steps + the path to the pitch
    if (x > 3.7 && x < 7.1 && z > 4.2 && z < 7.9) return false;                         // porch + steps
    if (x > 4.5 && x < 6.3 && z > 7.0 && z < 19.9) return false;                        // path
    if (G && x > 0.1 && x < 2.7 && z < -6.0 && z > -8.8) return false;                  // back steps
    if (Math.hypot(x + 4, z + 13.5) < 2.4 || Math.hypot(x - 5, z + 13.5) < 2.4) return false;        // pull-up / bars spots stay bare
    if (G && trackD(x, z) < (trk5 ? 2.5 : 1.0)) return false;
    if (Math.abs(x - 9.5) < 0.7 && z < 8 && z > -10) return false;                      // the nav route round the house
    if (Math.abs(x + 4) < 2.1 && Math.abs(z + 7.2) < 0.9) return false; if (Math.abs(x - 4.9) < 2.0 && Math.abs(z + 7.2) < 0.9) return false;   // flower beds
    if (Math.abs(x + 9.5) < 1.2 && (Math.abs(z + 8.6) < 0.8 || Math.abs(z + 13) < 0.8)) return false;                                    // garden bench
    if (skip && skip(x, z)) return false;                                              // pitch lawn / pool area
    return true;
  };
  // the living lawn: full height on the grass, short where the football pitch is mown
  const full = skip; const grows = (x, z) => { if (mown?.(x, z)) { skip = (a, c) => full(a, c) && !mown(a, c); const ok = clear(x, z); skip = full; return ok ? 0.4 : 0; } return clear(x, z) ? 1 : 0; };
  const lawn = createLawn({ x0: A ? LOT_X0 : -LOT, x1: LOT, z0: -LOT, z1: LOT, grows, name: b.name }); b.group.add(lawn.mesh); b.owned.push(lawn);
  const tuft = [], flo = [], ferns = [], shrubs3 = [], shrubs4 = [], shrubs2 = [];
  const T = (x, z, s = 1) => { if (clear(x, z) && tuft.length < 5200) tuft.push({ x, z, ry: rnd() * 6.283, s: s * (0.38 + rnd() * 0.42) }); };
  for (let t = -19.3; t <= 19.3; t += 0.3) for (const [ax, az, nx, nz] of [[t, -LOT, 0, 1], [t, LOT, 0, -1], [A ? LOT_X0 : -LOT, t, 1, 0], [LOT, t, -1, 0]]) {
    const u = 0.1 + rnd() * 0.75; T(ax + nx * u, az + nz * u, 1.1); if (rnd() < 0.6) T(ax + nx * (u + 0.3) + (nz ? 0.2 : 0), az + nz * (u + 0.3) + (nx ? 0.2 : 0), 1.0);
  }
  for (let t = -7.8; t <= 7.8; t += 0.4) for (const [ax, az, nx, nz] of [[t, 4.2, 0, 1], [t, -6.2, 0, -1]]) { const u = 0.1 + rnd() * 0.7; T(ax, az + nz * u, 0.9); }
  for (let t = -6.2; t <= 4.2; t += 0.4) for (const sx of [-1, 1]) T(sx * (7.4 + 0.1 + rnd() * 0.7), t, 0.9);
  for (let z = 7.4; z < 19.6; z += 0.38) { T(4.3 - 0.05 - rnd() * 0.4, z, 0.9); T(6.5 + 0.05 + rnd() * 0.4, z, 0.9); }
  for (const [tx, tz] of trees) for (let i = 0; i < 16; i++) { const a = rnd() * 6.283, r = 0.5 + rnd() * 1.1; T(tx + Math.cos(a) * r, tz + Math.sin(a) * r, 1.0); }
  for (let i = 0; i < 260; i++) T((rnd() * 2 - 1) * 19, (rnd() * 2 - 1) * 19, 0.9);
  if (A) { for (let i = 0; i < 700; i++) T(LOT_X0 + rnd() * (LOT_X0 * -1 - LOT - 0.4) + 0.2, (rnd() * 2 - 1) * 19, 0.9); for (let t = LOT_X0; t < -LOT; t += 0.3) for (const az of [-LOT, LOT]) T(t + rnd() * 0.3, az + (az < 0 ? 1 : -1) * (0.1 + rnd() * 0.75), 1.1); }
  // ferns and low scanned shrubs along fences, house walls, porch and tree roots
  const P = (list, x, z, v) => { if (clear(x, z)) list.push({ x, z, ry: rnd() * 6.283, s: v, v: Math.floor(rnd() * 4) % 2 }); };      // two variants per plant type (draw calls)
  for (let t = -18.5; t <= 18.5; t += 1.35) for (const [ax, az, nx, nz] of [[t, -LOT, 0, 1], [t, LOT, 0, -1], [A ? LOT_X0 : -LOT, t, 1, 0], [LOT, t, -1, 0]]) {
    const r = rnd(), u = 0.45 + rnd() * 0.8, x = ax + nx * u, z = az + nz * u;
    if (r < 0.45) P(ferns, x, z, 0.7 + rnd() * 0.5); else if (r < 0.75) P(shrubs3, x, z, 1.0 + rnd() * 0.8); else if (r < 0.9) P(shrubs4, x, z, 1.0 + rnd() * 0.8); else P(shrubs2, x, z, 0.8 + rnd() * 0.5);
  }
  for (let t = -7.4; t <= 7.4; t += 1.1) { const u = 0.55 + rnd() * 0.35; P(rnd() < 0.5 ? ferns : shrubs3, t, 4.2 + u + 0.8, 0.7 + rnd() * 0.5); P(rnd() < 0.5 ? ferns : shrubs4, t, -6.2 - u - 1.0, 0.7 + rnd() * 0.5); }
  for (let t = -5.8; t <= 3.8; t += 1.3) for (const sx of [-1, 1]) P(rnd() < 0.6 ? ferns : shrubs3, sx * (7.4 + 0.6 + rnd() * 0.5), t, 0.7 + rnd() * 0.5);
  for (const [x, z] of [[3.4, 5.4], [7.4, 5.5], [3.2, 6.6], [7.6, 6.6]]) P(ferns, x, z, 0.9 + rnd() * 0.3);
  for (const [tx, tz] of trees) for (let i = 0; i < 4; i++) { const a = i * 1.57 + rnd(), r = 1.1 + rnd() * 0.6; P(i % 2 ? ferns : shrubs3, tx + Math.cos(a) * r, tz + Math.sin(a) * r, 0.8 + rnd() * 0.6); }
  b.instances('fern_02', 0, ferns, { cast: false });
  shrubs2.length = Math.min(shrubs2.length, 6);
  b.instances('shrub_03', 0, shrubs3, { cast: false }); b.instances('shrub_02', 0, shrubs2, { cast: false });
  b.instances('shrub_04', 0, shrubs4.slice(0, 5), { cast: false });
  for (const q of shrubs2) b.colCyl(q.x, 0, q.z, 0.3, 1.0, 'bush');
  // blades
  const tg = tuftGeometry(), tm = addWind(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }), 'grass'), im = new THREE.InstancedMesh(tg, tm, tuft.length), mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
  tuft.forEach((it, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), it.ry); mtx.compose(new THREE.Vector3(it.x, 0, it.z), q, new THREE.Vector3(it.s, it.s * (0.8 + rnd() * 0.6), it.s)); im.setMatrixAt(i, mtx); const k = 0.75 + rnd() * 0.4; c.setRGB(k * (0.95 + rnd() * 0.1), k, k * (0.85 + rnd() * 0.2)); im.setColorAt(i, c); });
  im.castShadow = false; im.receiveShadow = true; im.frustumCulled = false; im.name = b.name + ':tufts'; b.owned.push(tm); b.group.add(im);
  // meadow flowers: stems + heads (white / yellow / pink / lilac) in small clusters
  const spots = []; for (let i = 0; i < 16; i++) { const t = (rnd() * 2 - 1) * 18, side = Math.floor(rnd() * 4), u = 0.5 + rnd() * 1.0; spots.push(side === 0 ? [t, -LOT + u] : side === 1 ? [t, LOT - u] : side === 2 ? [-LOT + u, t] : [LOT - u, t]); }
  for (let i = 0; i < 6; i++) spots.push([-3 + rnd() * 6, 5.7 + rnd() * 0.6], [8.5 + rnd() * 1.5, 5.8 + rnd() * 1.0]);
  const fl = []; for (const [cx, cz] of spots) for (let k = 0; k < 9; k++) { const x = cx + (rnd() - 0.5) * 1.2, z = cz + (rnd() - 0.5) * 1.2; if (clear(x, z)) fl.push({ x, z, h: 0.28 + rnd() * 0.22, c: [0xffffff, 0xf6d84a, 0xf08ab0, 0xb9a0e8, 0xffffff][Math.floor(rnd() * 5)] }); }
  const sg = new THREE.CylinderGeometry(0.004, 0.005, 1, 4); sg.translate(0, 0.5, 0); const hg = new THREE.SphereGeometry(0.032, 7, 5); hg.scale(1, 0.55, 1);
  const sm = new THREE.MeshStandardMaterial({ color: 0x3f7a2c, roughness: 0.9 }), hm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
  addWind(sm, 'grass'); addWind(hm, 'grass');
  const stems = new THREE.InstancedMesh(sg, sm, fl.length), heads = new THREE.InstancedMesh(hg, hm, fl.length);
  fl.forEach((it, i) => { mtx.compose(new THREE.Vector3(it.x, 0, it.z), new THREE.Quaternion(), new THREE.Vector3(1, it.h, 1)); stems.setMatrixAt(i, mtx); mtx.compose(new THREE.Vector3(it.x, it.h, it.z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)); heads.setMatrixAt(i, mtx); heads.setColorAt(i, c.set(it.c)); });
  for (const m of [stems, heads]) { m.castShadow = false; m.receiveShadow = true; m.frustumCulled = false; b.group.add(m); }
  b.owned.push(sm, hm); stems.name = heads.name = b.name + ':flowers';
}


// football goal in its own frame (mouth faces +z after the rotation): round tubes r 0.05, crossbar, a net that slopes from the crossbar down to the ground
// `depth` behind (the same prism the game's ball physics uses). No colliders: the game's ball must be able to reach the net and the posts itself.
function netTri(b, key, a, c, d, e, cell = 0.12) {         // quad (or triangle when e is null) with the net texture, uv in metres / cell
  const pts = e ? [a, c, d, a, d, e] : [a, c, d], pos = [], uv = [];
  const ax = new THREE.Vector3().subVectors(c, a).normalize(), nrm = new THREE.Vector3().crossVectors(ax, new THREE.Vector3().subVectors(d, a)).normalize(), ay = new THREE.Vector3().crossVectors(nrm, ax);
  for (const p of pts) { pos.push(p.x, p.y, p.z); uv.push(p.clone().sub(a).dot(ax) / cell, p.clone().sub(a).dot(ay) / cell); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); b.add(key, g, { uv: 'keep' });
}
function drawGoal(b, g) {
  b.push(g.pos.x, g.pos.y, g.pos.z, g.rotY);
  const { w, h, depth: d } = g, hw = w / 2, P = (x, y, z) => new THREE.Vector3(x, y, z);
  for (const sx of [-1, 1]) { rod(b, 'white', sx * hw, 0, 0, sx * hw, h, 0, 0.05); rod(b, 'white', sx * hw, h, 0, sx * hw, 0.03, -d, 0.03); rod(b, 'white', sx * hw, 0.03, 0, sx * hw, 0.03, -d, 0.03); }
  rod(b, 'white', -hw - 0.05, h, 0, hw + 0.05, h, 0, 0.05); rod(b, 'white', -hw, 0.03, -d, hw, 0.03, -d, 0.03);
  netTri(b, 'net', P(-hw, h, 0), P(hw, h, 0), P(hw, 0.03, -d), P(-hw, 0.03, -d));
  for (const sx of [-1, 1]) netTri(b, 'net', P(sx * hw, h, 0), P(sx * hw, 0.03, 0), P(sx * hw, 0.03, -d), null);
  b.pop();
}


// ---- the neighbourhood beyond the fence: houses with clay roofs and plaster walls, garden walls and hedges, a street, the scanned tree line and distant hills.
// Everything here is far away and fogged: one draw call each for plaster, roof tiles and a vertex-coloured "misc" mesh; no shadow casting or receiving.
function nbHouse(b, rnd, cx, cz, ry, w, d, floors) {
  const WALLS = [0xf3eee3, 0xe9dcc0, 0xdccba6, 0xf0dcc6, 0xe6e0d0, 0xd8cdb6, 0xf6f1e8, 0xe4d3b4, 0xcfd6cc], ROOFS = [0xd9bba6, 0xcaa790, 0xe0c3ae, 0xc09b86, 0xd2b09a];
  const wall = WALLS[Math.floor(rnd() * WALLS.length)], roof = ROOFS[Math.floor(rnd() * ROOFS.length)], h = floors * 3.0 + 0.3, flat = rnd() < 0.4;
  const shutC = [0xe9e4d6, 0xc8c2b2, 0x8f9a8a, 0xb5a58a, 0x7d8fa0, 0xf2eee4][Math.floor(rnd() * 6)];
  b.push(cx, 0, cz, ry);
  b.box('nbWall', 0, -0.1, 0, w, h + 0.1, d, { color: wall });
  // window: white frame, dark glass, a stone sill that sticks out
  const win = (x, y, z, rr, ww, hh) => {
    const c = Math.cos(rr), sn = Math.sin(rr), at = (u, o) => [x + u * c + o * sn, z - u * sn + o * c];
    const [fx, fz] = at(0, 0.015), [gx, gz] = at(0, 0.03), [sx, sz] = at(0, 0.09);
    b.quad('nbMisc', fx, y, fz, ww + 0.2, hh + 0.2, { ry: rr, color: 0xeeebe3 }); b.quad('nbMisc', gx, y, gz, ww, hh, { ry: rr, color: 0x2e3a47 });
    b.box('nbWall', sx, y - hh / 2 - 0.16, sz, Math.abs(c) > 0.5 ? ww + 0.4 : 0.22, 0.07, Math.abs(c) > 0.5 ? 0.22 : ww + 0.4, { color: 0xd8d2c4 });
    // roller-shutter housing (trisim) over the window and, on some windows, the shutter pulled part-way down
    const [tx, tz] = at(0, 0.1), dd = Math.abs(c) > 0.5, hc = shutC;
    b.box('nbWall', tx, y + hh / 2 + 0.12, tz, dd ? ww + 0.28 : 0.22, 0.26, dd ? 0.22 : ww + 0.28, { color: hc });
    if (rnd() < 0.42) {
      const fh = hh * (0.35 + rnd() * 0.65), [px, pz] = at(0, 0.075);
      b.box('nbMisc', px, y + hh / 2 - fh + 0.12, pz, dd ? ww + 0.1 : 0.05, fh, dd ? 0.05 : ww + 0.1, { color: hc });
      for (let k = 1; k < 5; k++) b.box('nbMisc', px, y + hh / 2 + 0.12 - fh * k / 5, pz, dd ? ww + 0.11 : 0.056, 0.012, dd ? 0.056 : ww + 0.11, { color: 0x6d6a62 });
    }
  };
  if (flat) {            // flat roof with a parapet, a water tank and a solar heater (very common here)
    b.box('nbWall', 0, h, 0, w + 0.2, 0.18, d + 0.2, { color: 0xcfc8bb });
    for (const [bx, bz, bw, bd] of [[0, d / 2 + 0.05, w + 0.2, 0.14], [0, -d / 2 - 0.05, w + 0.2, 0.14], [w / 2 + 0.05, 0, 0.14, d], [-w / 2 - 0.05, 0, 0.14, d]]) b.box('nbWall', bx, h + 0.18, bz, bw, 0.4, bd, { color: wall });
    if (rnd() < 0.8) { const sx = (rnd() - 0.5) * w * 0.5; b.cyl('nbMisc', sx, h + 0.55, 0.3, 0.3, 0.3, 1.5, 12, { rz: Math.PI / 2, color: 0xf0f0ec }); b.box('nbMisc', sx, h + 0.2, -0.7, 1.3, 0.08, 1.9, { rx: 0.5, color: 0x23303f }); }
  } else {               // gable roof, ridge along x
    const th = 24 * Math.PI / 180, half = d / 2 + 0.5, rise = (d / 2) * Math.tan(th), slope = half / Math.cos(th);
    for (const sg of [1, -1]) {
      const nz = Math.sin(th) * sg, ny = Math.cos(th), mx = 0, my = h + rise * 0.5 + 0.1, mz = sg * half * 0.5;
      b.box('nbRoof', mx, my - ny * 0.07 - 0.07, mz - nz * 0.07, w + 0.8, 0.14, slope + 0.1, { rx: sg * th, color: roof });
    }
    for (const sg of [1, -1]) {      // gable ends
      const g = new THREE.BufferGeometry(), x = sg * w / 2;
      g.setAttribute('position', new THREE.Float32BufferAttribute([x, h, -d / 2, x, h, d / 2, x, h + rise, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([sg, 0, 0, sg, 0, 0, sg, 0, 0], 3));
      if (sg < 0) g.setIndex([0, 2, 1]); else g.setIndex([0, 1, 2]);
      b.add('nbWall', g, { color: wall });
    }
  }
  // windows + a door on both long faces, a few on the short faces
  for (const sg of [1, -1]) {
    const n = Math.max(2, Math.round(w / 3.2));
    for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) {
      const x = -w / 2 + (i + 0.5) * w / n;
      if (f === 0 && sg === 1 && i === Math.floor(n / 2)) { b.quad('nbMisc', x, 1.1, d / 2 + 0.02, 1.2, 2.3, { color: 0xe9e4d8 }); b.quad('nbMisc', x, 1.05, d / 2 + 0.03, 1.0, 2.1, { color: 0x5a4636 }); b.box('nbWall', x, 0, d / 2 + 0.25, 1.9, 0.12, 0.9, { color: 0xcfc8bb }); }
      else win(x, f * 3.0 + 1.75, sg * (d / 2), sg === 1 ? 0 : Math.PI, 1.2, 1.35);
    }
    for (let f = 0; f < floors; f++) win(sg * (w / 2), f * 3.0 + 1.75, 0, sg * Math.PI / 2, 1.2, 1.35);
  }
  if (floors > 1 && rnd() < 0.6) {          // a small balcony with an iron railing over the front door side
    const bx = (rnd() - 0.5) * (w - 4), bz = d / 2 + 0.6;
    b.box('nbWall', bx, 2.9, bz, 2.7, 0.16, 1.2, { color: 0xd8d2c3 });
    b.box('nbMisc', bx, 3.06, bz + 0.55, 2.7, 0.05, 0.05, { color: 0x24282b }); b.box('nbMisc', bx, 3.06 + 1.0, bz + 0.55, 2.7, 0.05, 0.06, { color: 0x24282b });
    for (let k = 0; k <= 14; k++) b.box('nbMisc', bx - 1.3 + k * 2.6 / 14, 3.06, bz + 0.55, 0.025, 1.0, 0.025, { color: 0x24282b });
    for (const sx of [-1.33, 1.33]) { b.box('nbMisc', bx + sx, 3.06, bz, 0.05, 1.05, 1.15, { color: 0x24282b, r: 0 }); }
  }
  for (let k = 0, n = Math.floor(rnd() * 3); k < n; k++) {          // split air-conditioner units on the rear / side walls
    const f = Math.floor(rnd() * floors), x = (rnd() - 0.5) * (w - 2);
    b.box('nbMisc', x, f * 3.0 + 2.0, -d / 2 - 0.16, 0.86, 0.52, 0.3, { color: 0xe6e4de }); b.box('nbMisc', x, f * 3.0 + 2.1, -d / 2 - 0.32, 0.5, 0.32, 0.03, { color: 0x3a3d40 });
  }
  if (!flat && rnd() < 0.5) {              // dud shemesh on the tiles: a dark panel and a white tank on a frame
    const th = 24 * Math.PI / 180, rise = (d / 2) * Math.tan(th), sx = (rnd() - 0.5) * w * 0.4, yy = h + rise * 0.5 + 0.2;
    b.box('nbMisc', sx, yy, d / 4, 1.3, 0.07, 1.9, { color: 0x1d2a3a, rx: th }); b.cyl('nbMisc', sx, yy + 0.55, d / 4 - 0.55, 0.28, 0.28, 1.5, 14, { rz: Math.PI / 2, color: 0xf0efe9 });
  }
  b.pop();
}
function addHorizon(b, T, B, rnd) {
  const inLot = (x, z, m) => x > B.x0 - m && x < B.x1 + m && z > B.z0 - m && z < B.z1 + m;
  const streetZ = B.z1 + 8;                                          // street centre line (south of the gate)
  const houses = [];
  for (let gi = -6; gi <= 6; gi++) for (let gj = -6; gj <= 6; gj++) {
    const cx = (B.x0 + B.x1) / 2 + gi * 23 + (rnd() - 0.5) * 7, cz = (B.z0 + B.z1) / 2 + gj * 22 + (rnd() - 0.5) * 6, rot = rnd() < 0.5 ? 0 : Math.PI / 2;
    const w = 9 + rnd() * 5, d = 8 + rnd() * 3.5, floors = rnd() < 0.45 ? 2 : 1, r = Math.max(w, d) * 0.5 + 5;
    if (inLot(cx, cz, 11 + r) || (cz - r < B.z1 + 17 && cz + r > B.z1 - 2)) continue;       // keep the fence margin, the street and its verge free
    if (rnd() < 0.12) continue;                                      // an empty plot now and then
    houses.push({ cx, cz, rot, w, d, floors, r });
  }
  for (const hs of houses) {
    nbHouse(b, rnd, hs.cx, hs.cz, hs.rot, hs.w, hs.d, hs.floors);
    // garden: a wall (or a hedge) round the plot with one gap, a couple of trees inside
    const m = 4.2, hw = hs.rot ? hs.d / 2 + m : hs.w / 2 + m, hd = hs.rot ? hs.w / 2 + m : hs.d / 2 + m, gap = Math.floor(rnd() * 4), kind = rnd() < 0.35 ? 'hedge' : 'wall';
    const seg = (x0, z0, x1, z1, i) => {
      const len = Math.hypot(x1 - x0, z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, ax = Math.abs(z1 - z0) < 1e-6;
      const parts = i === gap ? [[0, len * 0.3], [len * 0.7, len]] : [[0, len]];
      for (const [a, c] of parts) {
        const t = (a + c) / 2 / len, px = x0 + (x1 - x0) * t, pz = z0 + (z1 - z0) * t, l = c - a;
        if (kind === 'hedge') b.box('nbGreen', px, 0, pz, ax ? l : 0.9, 1.6 + rnd() * 0.4, ax ? 0.9 : l);
        else { b.box('nbWall', px, 0, pz, ax ? l : 0.22, 1.7, ax ? 0.22 : l, { color: 0xe8e0d0 }); b.box('nbWall', px, 1.7, pz, ax ? l : 0.3, 0.07, ax ? 0.3 : l, { color: 0xc9c2b4 }); }
      }
    };
    const x0 = hs.cx - hw, x1 = hs.cx + hw, z0 = hs.cz - hd, z1 = hs.cz + hd;
    seg(x0, z0, x1, z0, 0); seg(x1, z0, x1, z1, 1); seg(x1, z1, x0, z1, 2); seg(x0, z1, x0, z0, 3);
    // the plot's ground: paving, dry lawn or gravel, so the field beyond the fence is not one flat green
    const gc = [0xb9b2a2, 0x7a8c46, 0xa39a82, 0x8a9a52, 0xc4bca8][Math.floor(rnd() * 5)];
    b.box('nbMisc', hs.cx, -0.025, hs.cz, hw * 2 - 0.2, 0.02, hd * 2 - 0.2, { color: gc });
    const dist = Math.hypot(hs.cx - (B.x0 + B.x1) / 2, hs.cz - (B.z0 + B.z1) / 2), nTrees = dist < 60 ? 2 + Math.floor(rnd() * 2) : dist < 95 ? 1 : 0;
    for (let k = 0; k < nTrees; k++) {
      const ang = rnd() * 6.283, rr = Math.max(hw, hd) * (0.55 + rnd() * 0.4);
      T.far.push({ x: hs.cx + Math.cos(ang) * Math.min(rr, hw - 0.8), y: -0.03, z: hs.cz + Math.sin(ang) * Math.min(rr, hd - 0.8), ry: rnd() * 6.283, s: 1.3 + rnd() * 0.9 });
    }
  }
  // the boundary strip right behind our fence: neighbours' garden walls, hedges and trees along every side
  const lenX = B.x1 - B.x0, lenZ = B.z1 - B.z0;
  for (const [side, len, cx0, cz0, nx, nz] of [[0, lenX, B.x0, B.z0, 0, -1], [1, lenZ, B.x0, B.z0, -1, 0], [2, lenZ, B.x1, B.z0, 1, 0]]) {
    for (let t = -4; t < len + 4;) {
      const sl = 5 + rnd() * 6, off = 3.1 + rnd() * 0.6, tx = t + sl / 2, ax = side === 0;
      const px = ax ? cx0 + tx : cx0 + nx * off, pz = ax ? cz0 + nz * off : cz0 + tx;
      if (rnd() < 0.75 && !(side === 1 && false)) {
        if (rnd() < 0.55) { b.box('nbWall', px, 0, pz, ax ? sl * 0.92 : 0.22, 1.8, ax ? 0.22 : sl * 0.92, { color: 0xe8e0d0 }); b.box('nbWall', px, 1.8, pz, ax ? sl * 0.92 : 0.32, 0.07, ax ? 0.32 : sl * 0.92, { color: 0xc9c2b4 }); }
        else b.box('nbGreen', px, 0, pz, ax ? sl * 0.95 : 1.0, 1.9, ax ? 1.0 : sl * 0.95);
      }
      if (rnd() < 0.27) { const q = { x: px + (ax ? (rnd() - 0.5) * sl : nx * (2.2 + rnd() * 3)), y: -0.03, z: pz + (ax ? nz * (2.2 + rnd() * 3) : (rnd() - 0.5) * sl), ry: rnd() * 6.283, s: 1.0 + rnd() * 0.5 }; T.a.push(q); }
      else if (rnd() < 0.5) T.far.push({ x: px + (ax ? (rnd() - 0.5) * sl : nx * (2 + rnd() * 5)), y: -0.03, z: pz + (ax ? nz * (2 + rnd() * 5) : (rnd() - 0.5) * sl), ry: rnd() * 6.283, s: 1.6 + rnd() * 0.8 });
      t += sl;
    }
  }
  // the street: asphalt, pavements, a dashed centre line, lamp posts, a row of street trees
  const sx0 = B.x0 - 120, sx1 = B.x1 + 120;
  b.box('nbWall', (sx0 + sx1) / 2, -0.035, streetZ, sx1 - sx0, 0.03, 6.4, { color: 0x5a5b5e });
  for (const sg of [-1, 1]) b.box('nbWall', (sx0 + sx1) / 2, -0.035, streetZ + sg * 4.2, sx1 - sx0, 0.07, 2.0, { color: 0xc4c0b6 });
  for (let x = sx0; x < sx1; x += 5) b.box('nbMisc', x, -0.005, streetZ, 2.2, 0.01, 0.14, { color: 0xd9d6cc });
  for (let x = sx0 + 6; x < sx1; x += 28) {
    const sg = Math.floor(x / 28) % 2 ? 1 : -1;
    b.cyl('nbMisc', x, 0, streetZ + sg * 4.6, 0.06, 0.08, 6.0, 8, { color: 0x2a2c2e }); b.box('nbMisc', x, 5.95, streetZ + sg * 4.1, 0.08, 0.08, 1.0, { color: 0x2a2c2e }); T.lan.push({ x, y: 5.97, z: streetZ + sg * 3.6, s: 1.0 });
  }
  for (let x = sx0 + 10; x < sx1; x += 17) if (Math.abs(x - 5.4) > 5) (Math.abs(x - 5.4) < 40 ? T.a : T.far).push({ x, y: -0.03, z: streetZ + (rnd() < 0.5 ? 5.6 : -5.6), ry: rnd() * 6.283, s: 0.75 + rnd() * 0.2 });
  // distant hills: a coarse height field ring (vertex colours, hazed by the fog)
  const N = 150, hg = new THREE.PlaneGeometry(820, 820, N, N); hg.rotateX(-Math.PI / 2);
  const hp = hg.attributes.position, hc = new Float32Array(hp.count * 3), cxm = (B.x0 + B.x1) / 2, czm = (B.z0 + B.z1) / 2;
  const vn = (x, z, sc) => { const gx = x / sc, gz = z / sc, ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz, hh = (a, c) => hash3(a * 1.7, 9.1, c * 2.1), sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    return (hh(ix, iz) * (1 - sx) + hh(ix + 1, iz) * sx) * (1 - sz) + (hh(ix, iz + 1) * (1 - sx) + hh(ix + 1, iz + 1) * sx) * sz; };
  for (let i = 0; i < hp.count; i++) {
    const x = hp.getX(i) + cxm, z = hp.getZ(i) + czm, r = Math.max(Math.abs(x - cxm), Math.abs(z - czm)), ang = Math.atan2(z - czm, x - cxm);
    const k = Math.max(0, Math.min(1, (r - 135) / 255)), amp = 46 + 20 * Math.sin(ang * 2 + 1.0) + 14 * Math.sin(ang * 5 + 2.3) + 8 * Math.sin(ang * 11 + 0.4);
    const hh = k * (amp * (0.45 + 0.55 * vn(x, z, 150)) * (0.7 + 0.3 * vn(x + 40, z, 55))) + 2.5 * k * vn(x, z, 14);
    hp.setXYZ(i, x, r < 100 ? -0.12 : hh - 0.1, z);
    const n = vn(x, z, 41) * 0.6 + vn(x, z, 9) * 0.4, dry = Math.min(1, 0.2 + n * 0.9 + k * 0.35);
    hc[i * 3] = 0.15 + 0.17 * dry; hc[i * 3 + 1] = 0.23 + 0.07 * dry; hc[i * 3 + 2] = 0.09 + 0.05 * dry;
  }
  hg.setAttribute('color', new THREE.BufferAttribute(hc, 3));
  const idx = hg.index.array, keep = [];       // drop cells under the grass plane
  for (let i = 0; i < idx.length; i += 3) if (Math.max(hp.getY(idx[i]), hp.getY(idx[i + 1]), hp.getY(idx[i + 2])) > -0.05 || Math.hypot(hp.getX(idx[i]) - cxm, hp.getZ(idx[i]) - czm) > 118) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  hg.setIndex(keep); hg.computeVertexNormals();
  b.add('nbMisc', hg, { uv: 'keep' });
}


// ---- stage 4: football pitch (stripes, lines, two youth goals with sagging nets, ball-stop nets, bench, balls, cone bag)
function netSheet(b, key, P0, P1, P2, P3, cell, sag, nu = 16, nv = 8) {          // a net as a grid between 4 corners, bulging outwards by `sag` in the middle
  const pos = [], uv = [], idx = [], lu = P0.distanceTo(P1), lv = P0.distanceTo(P3);
  const nrm = new THREE.Vector3().crossVectors(P1.clone().sub(P0), P3.clone().sub(P0)).normalize();
  const centre = P0.clone().add(P1).add(P2).add(P3).multiplyScalar(0.25);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, a = P0.clone().lerp(P1, u), c = P3.clone().lerp(P2, u), p = a.lerp(c, v);
    p.addScaledVector(nrm, sag * Math.sin(Math.PI * u) * Math.sin(Math.PI * v)); pos.push(p.x, p.y, p.z); uv.push(u * lu / cell, v * lv / cell);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; idx.push(k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  b.add(key, g, { uv: 'keep' });
}
// youth goal 5 x 2 m: round white posts and bar, nets that sag a little, thin colliders on posts / bar / sides / back (the mouth stays open; the game's ball handles the net itself)
function drawGoal4(b, g) {
  b.push(g.pos.x, g.pos.y, g.pos.z, g.rotY);
  const { w, h, depth: d } = g, hw = w / 2, P = (x, y, z) => new THREE.Vector3(x, y, z);
  for (const sx of [-1, 1]) { rod(b, 'white', sx * hw, 0, 0, sx * hw, h, 0, 0.06); rod(b, 'white', sx * hw, h, 0, sx * hw, 0.03, -d, 0.03); rod(b, 'white', sx * hw, 0.03, 0, sx * hw, 0.03, -d, 0.03); }
  rod(b, 'white', -hw - 0.06, h, 0, hw + 0.06, h, 0, 0.06); rod(b, 'white', -hw, 0.03, -d, hw, 0.03, -d, 0.03);
  netSheet(b, 'net', P(-hw, h, 0), P(hw, h, 0), P(hw, 0.03, -d), P(-hw, 0.03, -d), 0.2, 0.1, 24, 8);
  for (const sx of [-1, 1]) netTri(b, 'net', P(sx * hw, h, 0), P(sx * hw, 0.03, 0), P(sx * hw, 0.03, -d), null, 0.2);
  for (const sx of [-1, 1]) b.col(sx * hw, 0, 0, 0.07, h, 0.07, 'goal');
  b.col(0, h - 0.035, 0, w + 0.12, 0.07, 0.07, 'goal');
  for (const sx of [-1, 1]) b.col(sx * (hw + 0.1), 0, -d / 2, 0.05, h, d, 'goalnet');
  b.col(0, 0, -d - 0.1, w + 0.3, h, 0.05, 'goalnet');
  b.pop();
}
function ballStopNet(b, cx, z) {          // 10 x 4 m net on posts behind a goal; solid for the ball (and for Ido)
  const w = 10, h = 4.0, P = (x, y, zz) => new THREE.Vector3(x, y, zz);
  for (let i = 0; i <= 4; i++) { const x = cx - w / 2 + i * w / 4; rod(b, 'white', x, 0, z, x, h + 0.12, z, 0.05); }
  rod(b, 'white', cx - w / 2, h + 0.08, z, cx + w / 2, h + 0.08, z, 0.022); rod(b, 'white', cx - w / 2, 0.15, z, cx + w / 2, 0.15, z, 0.022);
  netSheet(b, 'net', P(cx - w / 2, 0.15, z), P(cx + w / 2, 0.15, z), P(cx + w / 2, h + 0.08, z), P(cx - w / 2, h + 0.08, z), 0.3, 0.06, 20, 8);
  b.col(cx, 0, z, w, h, 0.1, 'ballnet');
}
function addPitch(b) {
  const Q = PITCH4, cx = Q.cx, LW = 0.1, y0 = 0.006, P = (x, y, z) => new THREE.Vector3(x, y, z);
  // mown turf: stripes across the pitch, two shades
  const tx0 = Q.x0 - 1.4, tx1 = Q.x1 + 1.4, tz0 = Q.z0 - 1.6, nS = 10, sw = (Q.z1 + 1.6 - tz0) / nS;
  for (let i = 0; i < nS; i++) b.box('turf', (tx0 + tx1) / 2, 0.002, tz0 + (i + 0.5) * sw, tx1 - tx0, 0.004, sw, { color: i % 2 ? 0xb9dd90 : 0x9cc474 });
  const ln = (x0, z0, x1, z1) => b.box('pitchLine', (x0 + x1) / 2, y0, (z0 + z1) / 2, Math.abs(x1 - x0) + LW, 0.004, Math.abs(z1 - z0) + LW);
  ln(Q.x0, Q.z0, Q.x0, Q.z1); ln(Q.x1, Q.z0, Q.x1, Q.z1); ln(Q.x0, Q.z0, Q.x1, Q.z0); ln(Q.x0, Q.z1, Q.x1, Q.z1); ln(Q.x0, Q.cz, Q.x1, Q.cz);
  const ring = (r, a0, a1, x, z) => b.add('pitchLine', new THREE.RingGeometry(r - LW / 2, r + LW / 2, 72, 1, a0, a1), { m: new THREE.Matrix4().makeTranslation(x, y0 + 0.004, z).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)) });
  ring(3.0, 0, Math.PI * 2, cx, Q.cz); ring(0.14, 0, Math.PI * 2, cx, Q.cz); b.add('pitchLine', new THREE.CircleGeometry(0.14, 20), { m: new THREE.Matrix4().makeTranslation(cx, y0 + 0.004, Q.cz).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)) });
  for (const [gz, dir] of [[Q.z1, -1], [Q.z0, 1]]) {            // dir = the way into the pitch from this goal line
    const bz = gz + dir * 8, az = gz + dir * 2.5, spot = gz + dir * 7;
    ln(cx - 5.5, gz, cx - 5.5, bz); ln(cx + 5.5, gz, cx + 5.5, bz); ln(cx - 5.5, bz, cx + 5.5, bz);              // penalty area 11 x 8
    ln(cx - 3.5, gz, cx - 3.5, az); ln(cx + 3.5, gz, cx + 3.5, az); ln(cx - 3.5, az, cx + 3.5, az);              // goal area 7 x 2.5
    b.add('pitchLine', new THREE.CircleGeometry(0.12, 20), { m: new THREE.Matrix4().makeTranslation(cx, y0 + 0.004, spot).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)) });
    const phi = Math.acos(1 / 3); ring(3.0, dir < 0 ? Math.PI / 2 - phi : -Math.PI / 2 - phi, 2 * phi, cx, spot);   // the D
  }
  // goals + ball-stop nets
  const GS = { pos: V3(cx, 0, Q.z1), rotY: Math.PI, w: 5.0, h: 2.0, depth: 1.5 }, GN = { pos: V3(cx, 0, Q.z0), rotY: 0, w: 5.0, h: 2.0, depth: 1.5 };
  drawGoal4(b, GS); drawGoal4(b, GN); ballStopNet(b, cx, Q.z1 + 2.5); ballStopNet(b, cx, Q.z0 - 2.5);
  // substitutes' bench on the east touchline, a few loose balls, a bag of cones
  b.push(Q.x1 + 1.7, 0, 3.0, 0);
  for (const dx of [-0.12, 0.0, 0.12]) b.box('fence', dx, 0.45, 0, 0.1, 0.04, 2.6, { color: 0xb59a78 });
  for (const dy of [0.7, 0.85]) b.box('fence', 0.22, dy, 0, 0.03, 0.1, 2.6, { color: 0xb59a78 });
  for (const dz of [-1.15, 0, 1.15]) { b.box('white', 0.2, 0, dz, 0.03, 0.9, 0.05); b.box('white', -0.1, 0, dz, 0.03, 0.45, 0.05); b.box('white', 0.05, 0.4, dz, 0.4, 0.03, 0.05); }
  b.col(0.05, 0, 0, 0.55, 0.95, 2.7, 'bench');
  b.pop();
  for (const [x, z, ry] of [[cx - 1.6, Q.cz + 2.5, 0.3], [cx + 3.3, Q.cz + 7.8, 1.2], [cx - 4.4, Q.cz - 5.1, 2.2]]) b.sph('ballM', x, 0.115, z, 0.11, { ws: 22, hs: 14, uv: 'keep', m: new THREE.Matrix4().makeRotationY(ry) });
  b.push(Q.x1 + 1.5, 0, -2.0, 0.4);
  b.cyl('sportsCol', 0, 0, 0, 0.17, 0.17, 0.5, 14, { color: 0x28313c });                                      // the bag
  for (const [dx, dz, hh] of [[-0.05, 0.02, 0.62], [0.06, -0.04, 0.58], [0.0, 0.07, 0.66]]) b.cyl('sportsCol', dx, 0.46, dz, 0.012, 0.075, hh * 0.5, 12, { color: 0xf0731a });
  for (const [dx, dz] of [[0.42, 0.0], [0.55, 0.3], [0.75, 0.05]]) b.cyl('sportsCol', dx, 0, dz, 0.014, 0.1, 0.3, 14, { color: 0xf0731a });
  b.pop();
  return { goals: [GS, GN] };
}

function modLot(S, o2 = {}) {
  const G = !!o2.gym, PL = !!o2.pool, A = !!o2.annex, EST = !!o2.est;     // stage 2: no trees where the gym wing / running track go; stage 3 (pool): ground cut out for the pool + clipped hedge along the fence; stage 4 (annex): the lot grows west to x = -42 for the football pitch
  const X0 = A ? LOT_X0 : -LOT;                            // west fence line
  const T = { a: [], b: [], na: [], far: [], lan: [] };
  const b = new Builder(S, EST ? 'lot6' : o2.trk5 ? 'lot5' : A ? 'lot4' : PL ? 'lot3' : G ? 'lot2' : 'lot');
  b.mat('grass', { tex: 'leafy_grass', tile: 3.2, color: 0x7fa85a, vcol: true, cast: false, normal: 1.2, env: 'ext' });
  matte(b.mats.grass);
  b.mat('grassFar', { tex: 'leafy_grass', tile: 7, color: 0x9aa868, cast: false, normal: 0.6 });
  b.mat('bark', { tex: 'bark_brown_02', tile: [1.1, 1.1], color: 0xd8cbb6, env: 'ext' });
  matte(b.mats.grassFar);
  b.mat('leaves', { map: S.leafTex, color: 0xe0f2b0, alphaTest: 0.45, side: THREE.DoubleSide, rough: 0.9, vcol: true, cast: false });
  b.mat('leafcore', { color: 0x1d3414, rough: 1, cast: false });
  b.mat('fence', { tex: 'brown_planks_03', tile: [1.1, 1.1], color: 0xffffff, vcol: true });      // fence boards + posts + gate in one draw call (vertex colours)
  b.mat('pavers', { tex: 'concrete_pavers_02', tile: [1.5, 1.5], color: 0xd6cfc4, cast: false });
  b.mat('metal', { color: 0x777a7c, metal: 0.85, rough: 0.4 });
  if (A) {
    let ashlar = null;
    if (EST) {          // stage 6: dressed limestone blocks (canvas, 4 courses of 25 cm per 1 m tile) instead of the brown pavers
      ashlar = b.trackTex(S.canvasTex(256, 256, (g, w, h) => {
        const r = rng32(3);
        for (let row = 0; row < 4; row++) { let x = -((row * 53) % 90); while (x < w) { const bw = 70 + Math.floor(r() * 60), k = 0.93 + r() * 0.12; g.fillStyle = `rgb(${Math.round(226 * k)},${Math.round(212 * k)},${Math.round(184 * k)})`; g.fillRect(x, row * 64, bw, 64); g.strokeStyle = 'rgba(118,104,84,0.95)'; g.lineWidth = 3; g.strokeRect(x + 1.5, row * 64 + 1.5, bw - 3, 61); x += bw; } }
        for (let i = 0; i < 900; i++) { g.fillStyle = r() < 0.5 ? 'rgba(90,76,58,0.10)' : 'rgba(255,250,235,0.10)'; g.fillRect(r() * w, r() * h, 2 + r() * 3, 2 + r() * 3); }
      }));
      ashlar.wrapS = ashlar.wrapT = THREE.RepeatWrapping; ashlar.anisotropy = 8;
    }
    b.mat('stoneP', EST ? { map: ashlar, tile: [1.0, 1.0], color: 0xffffff, rough: 0.9 } : { tex: 'concrete_pavers_02', tile: [1.0, 1.0], color: 0xd9d2c4 });
    b.mat('turf', { tex: 'leafy_grass', tile: [2.6, 2.6], color: 0xffffff, vcol: true, cast: false, normal: 1.0, rough: 0.95 });
    matte(b.mats.turf);
    b.mat('pitchLine', { color: 0xf1f1ea, rough: 0.9, cast: false });
    b.mat('ballM', { map: S.ballTex, rough: 0.55, cast: false });
    b.mat('sportsCol', { color: 0xffffff, vcol: true, rough: 0.7, cast: false });
  }
  b.mat('nbWall', { tex: 'painted_plaster_wall', tile: 2.6, color: 0xffffff, vcol: true, cast: false, receive: false, normal: 0.7 });
  b.mat('nbRoof', { tex: 'clay_roof_tiles_02', tile: [1.8, 1.8], color: 0xffffff, vcol: true, cast: false, receive: false, normal: 1.0 });
  b.mat('nbMisc', { color: 0xffffff, vcol: true, rough: 0.92, cast: false, receive: false });
  b.mat('nbGreen', { tex: 'leafy_grass', tile: 1.2, color: 0x4e7a34, cast: false, receive: false, normal: 1.0 });
  if (G) {
    b.mat('white', { color: 0xf2f2ee, rough: 0.45, metal: 0.2 });
    const netTex = b.trackTex(A ? S.canvasTex(128, 128, (g, w, h) => {        // knotted diamond twine (stage 4 nets)
      g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(240,240,234,1)'; g.lineWidth = 4.5; g.lineCap = 'round';
      for (const [x0, y0, x1, y1] of [[0, 0, w, h], [w, 0, 0, h], [-w / 2, h / 2, w / 2, h * 1.5], [w / 2, -h / 2, w * 1.5, h / 2], [w / 2, h * 1.5, w * 1.5, h / 2], [-w / 2, h / 2, w / 2, -h / 2]]) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
      g.fillStyle = 'rgba(250,250,245,1)'; for (const [x, y] of [[w / 2, h / 2], [0, 0], [w, 0], [0, h], [w, h]]) { g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fill(); }
    }) : S.canvasTex(128, 128, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(245,245,240,1)'; g.lineWidth = 7; g.strokeRect(0, 0, w, h); }));
    netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping; netTex.anisotropy = 8;
    b.mat('net', { map: netTex, alphaTest: 0.3, side: THREE.DoubleSide, cast: false, rough: 1 });
  }

  // ground (vertex-colour noise hides the texture repeat)
  const N = 80, gg = A ? new THREE.PlaneGeometry(62, 40, 124, N) : new THREE.PlaneGeometry(40, 40, N, N); gg.rotateX(-Math.PI / 2); if (A) gg.translate(-11, 0, 0);
  const vn = (x, z, sc) => { const gx = x / sc, gz = z / sc, ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz;
    const h = (a, c) => hash3(a * 1.7, 3.3, c * 2.1), sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    return (h(ix, iz) * (1 - sx) + h(ix + 1, iz) * sx) * (1 - sz) + (h(ix, iz + 1) * (1 - sx) + h(ix + 1, iz + 1) * sx) * sz; };
  const gp = gg.attributes.position, col = new Float32Array(gp.count * 3);
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i), n = vn(x, z, 7) * 0.55 + vn(x, z, 2.2) * 0.3 + vn(x, z, 0.7) * 0.15;
    col[i * 3] = 0.7 + n * 0.35; col[i * 3 + 1] = 0.82 + n * 0.18; col[i * 3 + 2] = 0.55 + n * 0.25;
  }
  gg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const H = EST ? POOL6_HOLE : POOL_HOLE, PD = EST ? POOL6_DECK : POOL_DECK;
  if (PL) {          // drop the triangles that lie in the pool hole (cells are 0.5 m and the hole is on that grid)
    const ix = gg.index.array, kept = [], pa = gg.attributes.position;
    for (let i = 0; i < ix.length; i += 3) {
      const cx = (pa.getX(ix[i]) + pa.getX(ix[i + 1]) + pa.getX(ix[i + 2])) / 3, cz = (pa.getZ(ix[i]) + pa.getZ(ix[i + 1]) + pa.getZ(ix[i + 2])) / 3;
      if (!(cx > H.x0 && cx < H.x1 && cz > H.z0 && cz < H.z1)) kept.push(ix[i], ix[i + 1], ix[i + 2]);
    }
    gg.setIndex(kept);
  }
  b.add('grass', gg);
  if (PL) {          // far grass plane with the same hole (shape y = -world z after the rotation)
    const sh = new THREE.Shape([new THREE.Vector2(-450, -450), new THREE.Vector2(450, -450), new THREE.Vector2(450, 450), new THREE.Vector2(-450, 450)]);
    sh.holes.push(new THREE.Path([new THREE.Vector2(H.x0, -H.z0), new THREE.Vector2(H.x0, -H.z1), new THREE.Vector2(H.x1, -H.z1), new THREE.Vector2(H.x1, -H.z0)]));
    b.add('grassFar', new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), { m: new THREE.Matrix4().makeTranslation(0, -0.04, 0) });
  } else b.add('grassFar', new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), { m: new THREE.Matrix4().makeTranslation(0, -0.04, 0) });
  if (S.phys) {
    if (!PL) b.colliders.push(S.phys.addBox([0, -0.5, 0], [70, 0.5, 70], 0, 'ground'));
    else for (const [x0, x1, z0, z1] of [[-70, H.x0, -70, 70], [H.x1, 70, -70, 70], [H.x0, H.x1, -70, H.z0], [H.x0, H.x1, H.z1, 70]]) b.colliders.push(S.phys.addBox([(x0 + x1) / 2, -0.5, (z0 + z1) / 2], [(x1 - x0) / 2, 0.5, (z1 - z0) / 2], 0, 'ground'));
  }

  // fence + gate
  const Fh = 1.1, gateA = 4.6, gateB = 6.2, rnd = rng32(11);
  const run = (x0, z0, x1, z1) => {
    const alongX = Math.abs(z1 - z0) < 1e-6, len = Math.hypot(x1 - x0, z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    if (alongX) { b.box('fence', mx, 0.1, mz, len, Fh, 0.05, { color: 0xc9b9a2 }); b.box('fence', mx, Fh + 0.1, mz, len, 0.04, 0.1, {color: 0xa8957e}); } else { b.box('fence', mx, 0.1, mz, 0.05, Fh, len, { color: 0xc9b9a2 }); b.box('fence', mx, Fh + 0.1, mz, 0.1, 0.04, len, {color: 0xa8957e}); }
    const n = Math.max(1, Math.round(len / 2.4));
    for (let i = 0; i <= n; i++) { const t = i / n, px = x0 + (x1 - x0) * t, pz = z0 + (z1 - z0) * t; b.box('fence', px, 0, pz, 0.13, 1.35, 0.13, {color: 0xa8957e}); b.box('fence', px, 1.35, pz, 0.17, 0.04, 0.17, {color: 0xa8957e}); }
  };
  run(X0, -LOT, LOT, -LOT); run(X0, -LOT, X0, LOT); run(LOT, -LOT, LOT, LOT);
  run(X0, LOT, gateA - 0.08, LOT); run(gateB + 0.08, LOT, LOT, LOT);
  if (!A) for (const gx of [gateA - 0.05, gateB + 0.05]) { b.box('fence', gx, 0, LOT, 0.2, 1.6, 0.2, { r: 0.01, color: 0xa8957e }); b.box('fence', gx, 1.6, LOT, 0.26, 0.05, 0.26, {color: 0xa8957e}); }
  if (A) {           // stage 4: lit stone pillars at the gate and along the street side of the fence (lantern on top)
    const pillar = (x, z, w, h) => { b.box('stoneP', x, 0, z, w, h, w, { r: 0.01 }); b.box('stoneP', x, h, z, w + 0.12, 0.09, w + 0.12); T.lan.push({ x, y: h + 0.09, z, s: w * 1.25 }); b.col(x, 0, z, w, h, w, 'post'); };      // a scanned black street lantern (Poly Haven street_lamp_01 head) with a lit bulb on top
    if (EST) for (const gx of [gateA - 0.35, gateB + 0.35]) pillar(gx, LOT, 0.7, 2.5); else for (const gx of [gateA - 0.05, gateB + 0.05]) pillar(gx, LOT, 0.5, 2.0);
    for (let x = X0 + 4; x < LOT - 2; x += 7) if (Math.abs(x - 5.4) > 4) pillar(x, LOT, 0.4, 1.7);
  }
  b.box('fence', gateA - 0.07, 0.2, LOT - 0.8, 0.045, 0.95, 1.5, { color: 0xc9b9a2 });                      // open gate leaf, swung inward
  b.box('fence', gateA - 0.07, 0.35, LOT - 0.8, 0.07, 0.07, 1.5, {color: 0xa8957e}); b.box('fence', gateA - 0.07, 0.95, LOT - 0.8, 0.07, 0.07, 1.5, {color: 0xa8957e});
  b.col((X0 + LOT) / 2, 0, -LOT, LOT - X0, 1.2, 0.2, 'fence'); b.col(X0, 0, 0, 0.2, 1.2, 40, 'fence'); b.col(LOT, 0, 0, 0.2, 1.2, 40, 'fence');
  b.col((X0 + gateA) / 2, 0, LOT, gateA - X0, 1.2, 0.2, 'fence'); b.col((LOT + gateB) / 2, 0, LOT, LOT - gateB, 1.2, 0.2, 'fence');
  b.col(gateA - 0.07, 0, LOT - 0.8, 0.07, 1.1, 1.5, 'gate');
  for (const s of [[X0, -LOT, LOT, -LOT], [X0, LOT, gateA, LOT], [gateB, LOT, LOT, LOT]]) b.walls.push({ ax: s[0], az: s[1], bx: s[2], bz: s[3] });
  b.walls.push({ ax: X0, az: -LOT, bx: X0, bz: LOT }, { ax: LOT, az: -LOT, bx: LOT, bz: LOT });

  // stone path + paved apron at the steps
  b.box('pavers', DX, 0, 13.5, 1.6, 0.03, 12.5);
  b.box('pavers', DX, 0, 7.55, 2.2, 0.03, 0.8);
  b.mat('iron', { color: 0x1b1c1e, metal: 0.2, rough: 0.55 });
  // black garden lanterns on slim posts along the path (stage 6 has its own bollards)
  if (!EST) for (const [x, z] of [[4.05, 9.4], [6.75, 12.6], [4.05, 15.8]]) { b.box('iron', x, 0, z, 0.2, 0.05, 0.2, { r: 0.01 }); b.cyl('iron', x, 0.05, z, 0.028, 0.036, 1.3, 12); T.lan.push({ x, y: 1.35, z, s: 0.5 }); b.col(x, 0, z, 0.16, 1.6, 0.16, 'post'); }

  // trees and bushes
  if (!A) addTree(b, T, -12.5, 11, 1.1, 21); addTree(b, T, 13.8, 13.5, 1.25, 22);
  if (!G) { addTree(b, T, -13.8, -11, 1.2, 23); addTree(b, T, 12.8, -12.5, 1.15, 24); addTree(b, T, -14.5, 1.5, 1.0, 25); }
  if (!PL) addTree(b, T, 14.2, -2.5, 1.05, 26);
  if (G) { addTree(b, T, EST ? 17.6 : 17.0, EST ? 13.2 : 10.0, 1.1, 27); if (!A) addTree(b, T, PL ? -16.9 : -18.2, 12.5, 1.0, 28); }
  if (A) { addTree(b, T, -13.5, 16.8, 1.0, 28); addTree(b, T, -40.0, -16.2, 1.15, 29); addTree(b, T, -40.2, 16.5, 1.1, 30); addTree(b, T, -21.5, -16.0, 1.0, 31); for (const z of [-11, 3, 13]) T.a.push({ x: X0 + 1.5, y: -0.03, z, ry: z, s: 0.8 }); addTree(b, T, -18.0, -17.0, 0.8, 46); }
  for (const [x, z, sc, sd] of [...(EST ? [] : [[1.6, 17.0, 0.8, 41]]), [9.2, 17.0, 0.7, 42], [18.0, 16.8, 0.8, 43], [18.0, -17.0, 0.8, 44], ...(A ? [] : [[-18.0, 16.8, 0.8, 45], [-18.0, -17.0, 0.8, 46]])]) addTree(b, T, x, z, sc, sd);
  if (EST) for (const [x, z, sc, sd] of [[-6.5, 14.2, 1.1, 47], [-2.8, 16.8, 1.0, 48], [-17.0, 15.2, 1.0, 49], [11.6, 17.4, 0.9, 50]]) addTree(b, T, x, z, sc, sd);
  addHorizon(b, T, { x0: X0, x1: LOT, z0: -LOT, z1: LOT }, rng32(5));
  plantTrees(b, T);
  for (const [x, z, s] of [[-6.6, 5.6, 1.0], [-3.1, 5.6, 1.1], [0.2, 5.65, 1.0], [2.4, 5.6, 0.9], [8.6, 5.7, 1.0], [-17.5, 12, 1.2], [17.5, -8, 1.2], [-17.8, -15, 1.1], [16.8, 16.5, 1.1]].filter((q) => !G || (q[0] > -6.7 && q[0] < -6.5 ? false : q[1] > -14 || q[0] > 0))) addBush(b, x, z, s, Math.floor(x * 7 + z * 3 + 50));

  if (PL) {          // clipped hedge along the whole fence (gate gap left open): flattened leaf clumps over a dark core, one collider per side
    const hedge = (x0, z0, x1, z1, seed) => {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(len / 0.55)), ax = Math.abs(z1 - z0) < 1e-6;
      const HH = A ? 1.0 : 0;       // stage 4: a taller hedge that stands above the fence boards
      for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, h = 0.5 + HH * 0.55 + hash3(x, z, seed) * 0.12; leafClump(b, x, h, z, A ? 0.6 : 0.46, seed + i, 1.0); if (A) leafClump(b, x + (ax ? 0.2 : 0), h + 0.45, z + (ax ? 0 : 0.2), 0.55, seed + i + 90, 1.0); }
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, ch = A ? 1.55 : 1.0;
      if (ax) { b.box('leafcore', mx, 0, mz, len + 0.4, ch, 0.56, { r: 0.12 }); b.col(mx, 0, mz, len + 0.4, 1.2, 0.7, 'hedge'); } else { b.box('leafcore', mx, 0, mz, 0.56, ch, len + 0.4, { r: 0.12 }); b.col(mx, 0, mz, 0.7, 1.2, len + 0.4, 'hedge'); }
    };
    const E = LOT - 0.45, XW = X0 + 0.45;
    hedge(XW + 0.2, -E, E - 0.2, -E, 201); hedge(XW, -E + 0.2, XW, E - 0.2, 202); hedge(E, -E + 0.2, E, E - 0.2, 203); hedge(XW + 0.2, E, gateA - 0.4, E, 204); hedge(gateB + 0.4, E, E - 0.2, E, 205);
  }
  // stage 2-3: a small football pitch on the front-west lawn (goal drawn here; the game brings its own ball and cones). Stage 4: the real pitch in the annex.
  const PITCH = G && !A ? { x0: -10.5, x1: 2.6, z0: 7.6, z1: 19.5 } : null;
  const GOAL = { pos: V3(-3.5, 0, 17.9), rotY: Math.PI, w: 3.0, h: 1.8, depth: 1.0 };
  let pit4 = null;
  if (G && !A) drawGoal(b, GOAL);
  if (A) pit4 = addPitch(b);
  const skipFns = [];
  if (PITCH) skipFns.push((x, z) => x > PITCH.x0 && x < PITCH.x1 && z > PITCH.z0 && z < PITCH.z1);
  if (A) skipFns.push((x, z) => x > -40.2 && x < -20.2 && z > -11.8 && z < 19.2);
  if (PL) skipFns.push((x, z) => x > PD.x0 - 0.2 && x < PD.x1 + 0.2 && z > PD.z0 - 0.2 && z < PD.z1 + 0.2);
  if (PL) skipFns.push((x, z) => x > LOT - 0.95 || x < X0 + 0.95 || Math.abs(z) > LOT - 0.95);          // the hedge band
  if (EST) skipFns.push((x, z) => x > 2.9 && x < 7.9 && z > 12.5);                                         // the driveway
  addGroundCover(b, G, A ? [[13.8, 13.5], EST ? [17.6, 13.2] : [17.0, 10.0], [-13.5, 16.8], ...(EST ? [[-6.5, 14.2], [-2.8, 16.8], [-17.0, 15.2], [11.6, 17.4]] : [])] : G ? [[-12.5, 11], [13.8, 13.5], ...(PL ? [] : [[14.2, -2.5]]), [17.0, 10.0], [PL ? -16.9 : -18.2, 12.5]] : [[-12.5, 11], [13.8, 13.5], [-13.8, -11], [12.8, -12.5], [-14.5, 1.5], [14.2, -2.5]], rnd, (x, z) => skipFns.some((f) => f(x, z)), A, !!o2.trk5, PITCH ? skipFns[0] : null);
  // ---- stage 6 estate: gate with stone wings + name plates, driveway, garden bollards, stone facade base, 4 pitch floodlights, a small stand
  let setNightFn = null;
  if (EST) {
    b.mat('lampHead', { color: 0xdad8cf, emissive: 0xfff0d0, ei: 0, rough: 0.35, cast: false });
    const lampMat = b.mats.lampHead;
    b.mat('stoneWall', { map: b.mats.stoneP.map, tile: [1.2, 1.2], color: 0xe6d8bd, rough: 0.9 });
    const signTex = b.trackTex(S.canvasTex(512, 176, (g, w, h) => {
      g.fillStyle = '#5b3d27'; g.fillRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(1, 'rgba(0,0,0,0.18)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#d9b98a'; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20);
      g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = 'bold 118px "Arial Hebrew", Arial, sans-serif';
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillText('עידו', w / 2 + 3, h / 2 + 7);
      g.fillStyle = '#f3e3c0'; g.fillText('עידו', w / 2, h / 2 + 4);
    }));
    b.mat('sign', { map: signTex, rough: 0.65 });
    // stone wings either side of the gate (they hide the fence boards) with a name plate on the street face and one on the garden face
    for (const cx of [2.4, 8.4]) { b.box('stoneWall', cx, 0, LOT, 3.0, 1.45, 0.5, { r: 0.01 }); b.box('stoneP', cx, 1.45, LOT, 3.1, 0.08, 0.6); }
    b.quad('sign', 2.4, 0.9, LOT + 0.255, 1.7, 0.59); b.quad('sign', 8.4, 0.9, LOT - 0.255, 1.7, 0.59, { ry: Math.PI });
    // driveway: a wide stone apron from the gate (the 1.6 m paver path to the porch lies on top of it)
    b.box('stoneP', DX, 0, 16.2, 4.4, 0.025, 7.0);
    for (const x of [DX - 2.25, DX + 2.25]) b.box('stoneWall', x, 0, 16.2, 0.14, 0.05, 7.0);
    // garden bollards along the driveway and the path (emissive heads, no real lights)
    const glowTex = b.trackTex(S.canvasTex(128, 128, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,214,150,0.85)'); gr.addColorStop(0.45, 'rgba(255,190,110,0.28)'); gr.addColorStop(1, 'rgba(255,170,90,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }));
    const glowMat = new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    glowMat.userData.tile = [1, 1]; glowMat.userData.cast = false; glowMat.userData.receive = false; b.mats.glowPool = glowMat; b.owned.push(glowMat);
    const bol = (x, z) => { b.quad('glowPool', x, 0.035, z, 2.6, 2.6, { rx: -Math.PI / 2 }); b.box('metal', x, 0, z, 0.1, 0.5, 0.1); b.box('lampHead', x, 0.5, z, 0.17, 0.12, 0.17, { r: 0.02 }); b.box('metal', x, 0.62, z, 0.21, 0.025, 0.21); b.col(x, 0, z, 0.18, 0.65, 0.18, 'post'); };
    for (const z of [18.6, 15.4, 12.9]) { bol(3.0, z); bol(7.8, z); }
    for (const z of [10.6, 8.6]) { bol(4.3, z); bol(6.5, z); }
    // stone facade base: the ground-floor front wall left of the porch and the whole east wall (toward the pool) get a dressed stone band 1.05 m high
    b.box('stoneWall', -1.6, 0, 4.23, 11.6, 1.05, 0.06); b.box('stoneP', -1.6, 1.05, 4.235, 11.7, 0.05, 0.1);
    b.box('stoneWall', 7.43, 0, -1.0, 0.06, 1.05, 10.4); b.box('stoneP', 7.435, 1.05, -1.0, 0.1, 0.05, 10.5);
    // pitch floodlights: 4 masts of 10 m at the corners, a lamp array of 10 lenses each, one spot light per mast (no shadows)
    const FM = [[-38.9, -8.8], [-38.9, 16.8], [-21.9, -8.8], [-21.9, 16.8]], PC = [PITCH4.cx, PITCH4.cz], TILT = 0.25, floods = [];
    for (const [mx, mz] of FM) {
      b.cyl('metal', mx, 0, mz, 0.07, 0.15, 10.2, 12); b.box('stoneP', mx, 0, mz, 0.6, 0.45, 0.6); b.colCyl(mx, 0, mz, 0.3, 10, 'post');
      b.push(mx, 10.2, mz, Math.atan2(PC[0] - mx, PC[1] - mz));
      b.box('metal', 0, -0.9, 0, 0.12, 0.9, 0.12); b.box('metal', 0, -0.05, 0.1, 2.5, 1.2, 0.12, { rx: TILT });
      for (let i = 0; i < 5; i++) for (const ly of [0.3, -0.3]) { const lx = -1.0 + i * 0.5, lz = 0.085; b.cyl('lampHead', lx, 0.55 + ly * Math.cos(TILT) - lz * Math.sin(TILT) - 0.025, 0.1 + ly * Math.sin(TILT) + lz * Math.cos(TILT), 0.2, 0.2, 0.05, 14, { rx: Math.PI / 2 + TILT }); }
      b.pop();
      const l = new THREE.SpotLight(0xfff0d8, 0, 60, 0.95, 0.7, 2); l.position.set(mx, 10.0, mz); l.target.position.set(PC[0], 0, PC[1]); l.visible = false; l.castShadow = false;
      l.userData.mast = true; b.group.add(l); b.group.add(l.target); floods.push(l);
    }
    // a small covered stand on the east touchline: 3 tiers of blue seats, steel posts, a thin white roof
    const SX = -20.4, SZ0 = 0.0, SZ1 = 8.4, TD = 0.62, SC = (SZ0 + SZ1) / 2;
    for (let i = 0; i < 3; i++) {
      const h = 0.42 * (i + 1), x = SX + TD / 2 + i * TD, col = [0x2a5fa8, 0x1f4f94, 0x2a5fa8][i];
      b.box('stoneP', x, 0, SC, TD, h, SZ1 - SZ0); b.col(x, 0, SC, TD, h, SZ1 - SZ0, 'stand');
      for (let z = SZ0 + 0.35; z < SZ1 - 0.2; z += 0.56) { b.box('sportsCol', x - 0.04, h, z, 0.4, 0.05, 0.42, { r: 0.012, color: col }); b.box('sportsCol', x + 0.2, h + 0.05, z, 0.04, 0.3, 0.42, { r: 0.01, color: col }); }
    }
    for (const z of [SZ0 + 0.1, SC - 1.4, SC + 1.4, SZ1 - 0.1]) { b.cyl('metal', SX + 3 * TD + 0.15, 0, z, 0.04, 0.04, 3.3, 8); b.colCyl(SX + 3 * TD + 0.15, 0, z, 0.06, 3.3, 'post'); }
    b.box('sportsCol', SX + 1.45, 3.25, SC, 3.3, 0.08, SZ1 - SZ0 + 0.3, { color: 0xf2f2ee, rz: -0.05 });
    setNightFn = (on) => { glowMat.opacity = on ? 0.55 : 0; lampMat.emissiveIntensity = on ? 3.5 : 0; for (const l of floods) { l.visible = on; l.intensity = on ? 2600 : 0; } };
  }
  b.finish();

  // football on the grass (no logos); from stage 2 the game brings its own ball to the pitch
  if (!G) {
    const bm = new THREE.MeshStandardMaterial({ map: S.ballTex, roughness: 0.55 });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 16), bm);
    ball.position.set(2.4, 0.11, 9.6); ball.rotation.set(0.4, 1.0, 0.2); ball.castShadow = true; ball.receiveShadow = true;
    b.group.add(ball); b.owned.push(bm);
  }
  // football stations (game-owned ball + cones): a penalty spot 6 m in front of the goal and a 12 m dribble run with 6 zig-zag cones
  const cSlot = A ? { pos: V3(PITCH4.cx - 3.5, 0, -6.0), rotY: 0, size: [1, 1] } : { pos: V3(-9.3, 0, 9.3), rotY: Math.PI / 2, size: [1, 1] };
  const cFwd = V3(Math.sin(cSlot.rotY), 0, Math.cos(cSlot.rotY)), cSide = V3(0, 1, 0).cross(cFwd);
  const cones = G ? [0, 1, 2, 3, 4, 5].map((i) => cSlot.pos.clone().addScaledVector(cFwd, 1.5 + 1.6 * i).addScaledVector(cSide, i % 2 ? -0.9 : 0.9)) : null;
  const pitch = A ? { box: new THREE.Box3(V3(PITCH4.x0, -0.1, PITCH4.z0), V3(PITCH4.x1, 3, PITCH4.z1)), goals: pit4.goals.map((g) => ({ ...g, pos: g.pos.clone() })) }
    : G ? { box: new THREE.Box3(V3(PITCH.x0, -0.1, PITCH.z0), V3(PITCH.x1, 3, PITCH.z1)), goals: [{ ...GOAL, pos: GOAL.pos.clone() }] } : null;
  const nav = [order(10, DX, 0, 12.0), order(11, DX, 0, 8.4)];
  if (A) {          // the pitch tour: round the east side of the house to the front lawn, west past the aerobic wing, then the pitch, both goal mouths, the cone run and back
    let q = 79; const C = PITCH4.cx;
    for (const [x, z] of [[9.5, 6.0], [9.5, 10.5], [3.0, 13.5], [-8.0, 13.8], [-19.5, 13.8], [-22.0, 12.0], [-25.0, 9.5], [C, 10.3], [C, 12.0], [C, 14.3], [C, 15.7], [C, 17.0], [C, 15.2], [-35.0, 12.5], [-35.5, 4.0], [-35.2, -4.5], [PITCH4.cx - 3.5, -6.6], [C, -6.0], [C, -7.6], [C, -9.0], [C, -6.2], [-24.5, -6.5],
      [-24.5, 4.0], [-24.5, 12.5], [-22.0, 12.0], [-8.0, 13.8], [3.0, 13.5], [9.5, 10.5], [9.5, 0.0]]) nav.push(order(q += 0.01, x, 0, z));
  }

  return {
    group: b.group, colliders: b.colliders, obstacles: b.obstacles, walls: b.walls, pitch, cones,
    slots: A ? { penalty: { pos: V3(PITCH4.cx, 0, PITCH4.z1 - 7), rotY: 0, size: [1.2, 1.2] }, cones: cSlot } : G ? { penalty: { pos: V3(-3.5, 0, 11.9), rotY: 0, size: [1.2, 1.2] }, cones: cSlot } : {},
    navPoints: nav, setNight: setNightFn || undefined,
    lamps: T.lan.filter((l) => Math.abs(l.z) <= LOT + 0.5 && l.y < 4).map((l) => V3(l.x, l.y + 0.3 * l.s + 0.12, l.z)),
    rooms: [{ id: 'lot1', name: 'החצר הקדמית', box: new THREE.Box3(V3(-LOT, 0, EZ1), V3(LOT, 4, LOT)) }, ...(A ? [{ id: 'pitch4', name: 'מגרש הכדורגל', box: new THREE.Box3(V3(X0, -1, -LOT), V3(-LOT, 8, LOT)) }] : [])],
    dispose() { b.dispose(); },
  };
}

// ================================================================== MODULE: house1_shell (slab, walls, doors, windows, porch, ceiling, roof)
function modShell(S, o2 = {}) {
  const T = !!o2.tall, G = !!o2.gym || T;                  // stage 2: gym doorway in the west wall, back door, all-wood living floor; stage 3 (tall): the east part gets a second floor, so only a lower roof is built here
  const b = new Builder(S, T ? 'house3_shell' : G ? 'house2_shell' : 'house1_shell'), r = new Builder(S, 'roof');
  b.mat('plasterExt', { tex: 'painted_plaster_wall', tile: 2.4, color: 0xf0e2c6 });
  b.mat('plinth', { tex: 'brushed_concrete_03', tile: 1.6, color: 0xc7c0b5 });
  b.mat('deck', { tex: 'brushed_concrete_03', tile: 1.4, color: 0xd8d1c6 });
  b.mat('wallLiving', { tex: 'painted_plaster_wall', noMap: true, tile: 2.4, color: 0xe6d9c0, env: 'int', normal: 0.6, noRough: true, rough: 0.93 });
  b.mat('wallKitchen', { tex: 'painted_plaster_wall', noMap: true, tile: 2.4, color: 0xcfdcc0, env: 'int', normal: 0.6, noRough: true, rough: 0.93 });
  b.mat('wallGym', { tex: 'painted_plaster_wall', noMap: true, tile: 2.4, color: 0xe1e5e9, env: 'int', normal: 0.6, noRough: true, rough: 0.93 });
  b.mat('ao', { basic: true });
  b.mat('wallBedroom', { tex: 'painted_plaster_wall', noMap: true, tile: 2.4, color: 0xc4d3e6, env: 'int', normal: 0.6, noRough: true, rough: 0.93 });
  b.mat('trim', { color: 0xf3f0e8, rough: 0.72, env: 'int' });
  b.mat('glass', { color: 0xcfe2ee, rough: 0.05, transparent: true, opacity: 0.16, cast: false });
  b.mat('fRubber', { tex: 'rubber_tiles', noMap: true, tile: [1.6, 1.6], color: 0x3b3c3f, env: 'int', normal: 1.0, noRough: true, rough: 0.82 });
  b.mat('fWood', { tex: 'herringbone_parquet', tile: [1.8, 1.8], color: 0xffffff, env: 'int', cast: false, noRough: true, rough: 0.62 });
  b.mat('fTile', { tex: 'marble_01', tile: [1.8, 1.8], color: 0xfff6e6, env: 'int', cast: false, noRough: true, rough: 0.5 });
  b.mat('fBed', { tex: 'laminate_floor_02', tile: [1.8, 1.8], color: 0xffffff, env: 'int', cast: false, noRough: true, rough: 0.64 });
  b.mat('door', { tex: 'oak_veneer_01', tile: [1.6, 1.6], color: 0x4d6e5b, rough: 0.7, env: 'int' });
  b.mat('metal', { color: 0x8a8c8e, metal: 0.9, rough: 0.35 });
  b.mat('lampGlow', { color: 0xfff2d0, emissive: 0xffd9a0, ei: 2.4, cast: false });
  const signTex = b.trackTex(S.canvasTex(512, 176, (g, w, h) => {
    g.fillStyle = '#5b3d27'; g.fillRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(1, 'rgba(0,0,0,0.18)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d9b98a'; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20);
    g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 118px "Arial Hebrew", Arial, sans-serif';
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillText('עידו', w / 2 + 3, h / 2 + 7);
    g.fillStyle = '#f3e3c0'; g.fillText('עידו', w / 2, h / 2 + 4);
  }));
  b.mat('sign', { map: signTex, rough: 0.65, env: 'ext' });
  r.mats.plasterExt = b.mats.plasterExt;
  r.mat('roofTile', { tex: 'clay_roof_tiles_02', tile: [1.8, 1.8], color: 0xcdb09e, normal: 1.3 });
  r.mat('roofRidge', { tex: 'clay_roof_tiles_02', tile: [0.9, 0.9], color: 0xb89a88 });
  r.mat('trim', { color: 0xf3f0e8, rough: 0.5 });
  r.mat('metal', { color: 0x8a8c8e, metal: 0.9, rough: 0.35 });
  r.mat('ceiling', { tex: 'white_plaster_02', noMap: true, tile: [3, 3], color: 0xf4f1ea, env: 'int', normal: 0.4, noRough: true, rough: 0.95 });
  r.mat('chimney', { tex: 'painted_plaster_wall', tile: 1.4, color: 0xd9cdb6 });
  r.mat('plinth', { tex: 'brushed_concrete_03', tile: 1.6, color: 0xc7c0b5 });

  const DB = T ? [3.1, 4.1] : D_BED;                                         // doorway to the bedroom / storage room
  const WIN = (a, bb, y0 = WIN_Y0) => ({ a, b: bb, y0, y1: WIN_Y1, kind: 'window' });
  const DOOR = (ab) => ({ a: ab[0], b: ab[1], y0: FL, y1: FL + DOORH, kind: 'door' });
  const OPEN = (ab) => ({ a: ab[0], b: ab[1], y0: FL, y1: FL + DOORH, kind: 'open' });
  const runs = [
    { axis: 'x', c: EZ1 - 0.1, s0: -7.3, s1: 7.3, y0: 0, y1: WTOP, t: 0.2, ext: 1,
      openings: [WIN(-6.4, -4.4), WIN(-3.6, -1.6), WIN(-0.8, 1.2), WIN(2.0, 3.6), DOOR(FRONT_DOOR)],
      skins: [{ off: 0.05, th: 0.1, mat: 'plasterExt', y0: 0 }, { off: -0.05, th: 0.1, mat: 'wallLiving', y0: FL, skirt: true }] },
    { axis: 'x', c: EZ0 + 0.1, s0: -7.3, s1: 7.3, y0: 0, y1: WTOP, t: 0.2, ext: -1,
      openings: [WIN(-6.2, -4.6, FL + 1.1), WIN(-1.6, -0.2, FL + 1.1), WIN(3.8, 5.2), ...(G ? [DOOR(BACK_DOOR)] : [])],
      skins: [{ off: -0.05, th: 0.1, mat: 'plasterExt', y0: 0 }, { off: 0.05, th: 0.1, mat: 'wallKitchen', y0: FL, s1: VX, skirt: true }, { off: 0.05, th: 0.1, mat: 'wallBedroom', y0: FL, s0: VX, skirt: true }] },
    { axis: 'z', c: EX0 + 0.1, s0: EZ0, s1: EZ1, y0: 0, y1: WTOP, t: 0.2, ext: -1,
      openings: G ? [OPEN(GYM_DOOR)] : [WIN(-5.0, -3.4)],
      skins: [{ off: -0.05, th: 0.1, mat: G ? 'wallGym' : 'plasterExt', y0: 0 }, { off: 0.05, th: 0.1, mat: 'wallKitchen', y0: FL, s0: IZ0, s1: HZ, skirt: true }, { off: 0.05, th: 0.1, mat: 'wallLiving', y0: FL, s0: HZ, s1: IZ1, skirt: true }] },
    { axis: 'z', c: EX1 - 0.1, s0: EZ0, s1: EZ1, y0: 0, y1: WTOP, t: 0.2, ext: 1,
      openings: [WIN(-5.2, -3.6)],
      skins: [{ off: 0.05, th: 0.1, mat: 'plasterExt', y0: 0 }, { off: -0.05, th: 0.1, mat: 'wallBedroom', y0: FL, s0: IZ0, s1: HZ, skirt: true }, { off: -0.05, th: 0.1, mat: 'wallLiving', y0: FL, s0: HZ, s1: IZ1, skirt: true }] },
    { axis: 'x', c: HZ, s0: IX0, s1: IX1, y0: FL, y1: CEIL, t: 0.12, ext: 0, collY0: FL,
      openings: [OPEN(O_KITCHEN), DOOR(DB)],
      skins: [{ off: 0.03, th: 0.06, mat: 'wallLiving', y0: FL, skirt: true }, { off: -0.03, th: 0.06, mat: 'wallKitchen', y0: FL, s1: VX, skirt: true }, { off: -0.03, th: 0.06, mat: 'wallBedroom', y0: FL, s0: VX, skirt: true }] },
    { axis: 'z', c: VX, s0: IZ0, s1: HZ - 0.06, y0: FL, y1: CEIL, t: 0.12, ext: 0, collY0: FL, openings: [],
      skins: [{ off: -0.03, th: 0.06, mat: 'wallKitchen', y0: FL, skirt: true }, { off: 0.03, th: 0.06, mat: 'wallBedroom', y0: FL, skirt: true }] },
  ];
  for (const run of runs) {
    wallRun(b, run);
    for (const op of run.openings) {
      openingTrim(b, run, op);
      if (op.kind !== 'window') {            // threshold strip
        const w = op.b - op.a, inOff = run.ext ? -run.ext * 0.05 : 0, th = run.ext ? 0.1 : run.t;      // outer walls: inner half only (the outer half already has the plaster sill)
        if (run.axis === 'x') b.box('plinth', (op.a + op.b) / 2, FL - 0.02, run.c + inOff, w, 0.02, th);
        else b.box('plinth', run.c + inOff, FL - 0.02, (op.a + op.b) / 2, th, 0.02, w);
      }
    }
  }
  // plinth band around the base (skipped in front of the porch)
  const PB = 0.04, PH = 0.5;
  b.box('plinth', (EX0 + 4.0) / 2, 0, EZ1 + PB / 2, 4.0 - EX0, PH, PB); b.box('plinth', (6.8 + EX1) / 2, 0, EZ1 + PB / 2, EX1 - 6.8, PH, PB);
  if (G) { b.box('plinth', (EX0 + 0.4) / 2, 0, EZ0 - PB / 2, 0.4 - EX0, PH, PB); b.box('plinth', (2.4 + EX1) / 2, 0, EZ0 - PB / 2, EX1 - 2.4, PH, PB); }
  else { b.box('plinth', 0, 0, EZ0 - PB / 2, 14.8, PH, PB); b.box('plinth', EX0 - PB / 2, 0, -1, PB, PH, 10.4); }
  b.box('plinth', EX1 + PB / 2, 0, -1, PB, PH, 10.4);

  // slab, floors (finish top at exactly FL), collider
  b.box('plinth', 0, 0, -1.0, 14.8, FL - 0.02, 10.4);
  const fb = (key, x0, x1, z0, z1) => b.box(key, (x0 + x1) / 2, FL - 0.02, (z0 + z1) / 2, x1 - x0, 0.02, z1 - z0);
  if (G) fb('fWood', IX0, IX1, HZ + 0.06, IZ1); else { fb('fRubber', IX0, 3.0, HZ + 0.06, IZ1); fb('fWood', 3.0, IX1, HZ + 0.06, IZ1); }
  fb('fTile', IX0, VX - 0.06, IZ0, HZ - 0.06); fb('fBed', VX + 0.06, IX1, IZ0, HZ - 0.06);
  b.colliders.push(S.phys.addBox([0, FL / 2, -1.0], [7.4, FL / 2, 5.2], 0, 'floor'));

  // porch + 3 visible steps (no colliders) + one ramp
  b.box('deck', DX, 0, 5.1, 2.8, FL, 1.8, { r: 0.012 });
  b.colliders.push(S.phys.addBox([DX, FL / 2, 5.1], [1.4, FL / 2, 0.9], 0, 'porch'));
  for (const [z, h] of [[6.875, 0.15], [6.525, 0.30], [6.175, 0.45]]) { b.box('deck', DX, 0, z, 1.6, h, 0.35, { r: 0.012 }); b.step(DX - 0.8, DX + 0.8, z - 0.175, z + 0.175, h); }
  b.colliders.push(S.phys.addRamp([DX, 0, 7.25], [DX, FL, 6.12], 1.6, 'porch-steps'));
  // porch railings (visible balusters + thin colliders)
  const rail = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0), ax = Math.abs(z1 - z0) < 1e-6, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    if (ax) { b.box('trim', mx, FL + 0.9, mz, len, 0.05, 0.08, { r: 0.01 }); b.box('trim', mx, FL + 0.08, mz, len, 0.05, 0.06); } else { b.box('trim', mx, FL + 0.9, mz, 0.08, 0.05, len, { r: 0.01 }); b.box('trim', mx, FL + 0.08, mz, 0.06, 0.05, len); }
    const n = Math.floor(len / 0.13);
    for (let i = 1; i < n; i++) { const t = i / n; b.box('trim', x0 + (x1 - x0) * t, FL + 0.1, z0 + (z1 - z0) * t, 0.03, 0.8, 0.03); }
    if (ax) b.col(mx, FL, mz, len, 0.95, 0.08, 'rail'); else b.col(mx, FL, mz, 0.08, 0.95, len, 'rail');
  };
  rail(4.05, 5.95, 4.6, 5.95); rail(6.2, 5.95, 6.75, 5.95); rail(4.05, 4.2, 4.05, 5.95); rail(6.75, 4.2, 6.75, 5.95);
  for (const [x, z] of [[4.05, 5.95], [6.75, 5.95], [4.6, 5.95], [6.2, 5.95]]) b.box('trim', x, FL, z, 0.1, 1.0, 0.1, { r: 0.012 });

  // doors (open leaves lying against the wall) and the name sign
  b.box('door', 6.4, FL, 3.93, 0.95, DOORH - 0.03, 0.045, { r: 0.004 });
  b.box('door', 6.4, FL + 0.25, 3.903, 0.7, 0.75, 0.012); b.box('door', 6.4, FL + 1.15, 3.903, 0.7, 0.8, 0.012);
  b.col(6.4, FL, 3.93, 0.95, DOORH - 0.03, 0.045, 'door');
  b.box('metal', 6.75, 1.4, 3.9, 0.12, 0.025, 0.03); for (const hy of [0.25, 1.0, 1.8]) b.cyl('metal', 5.93, FL + hy, 3.93, 0.014, 0.014, 0.1, 8);
  { const lx = T ? 4.63 : 3.2; b.box('door', lx, FL, -2.185, 0.95, DOORH - 0.03, 0.045, { r: 0.004 }); b.col(lx, FL, -2.185, 0.95, DOORH - 0.03, 0.045, 'door'); b.box('metal', lx + (T ? 0.35 : -0.35), 1.4, -2.21, 0.12, 0.025, 0.03); }
  b.box('door', DX, 2.66, EZ1, 1.5, 0.5, 0.05, { r: 0.01 });
  b.quad('sign', DX, 2.91, EZ1 + 0.0505, 1.4, 0.4, { uvRect: [0, 0, 1, 1] });
  b.box('metal', 6.75, 1.9, EZ1, 0.1, 0.16, 0.06, { r: 0.01 }); b.sph('lampGlow', 6.75, 1.88, EZ1 + 0.07, 0.07);

  if (G) {          // kitchen back door: small deck, 3 visible steps (no colliders) + one ramp, open leaf lying against the wall
    b.box('deck', BDX, 0, -6.6, 1.6, FL, 0.8, { r: 0.012 });
    b.colliders.push(S.phys.addBox([BDX, FL / 2, -6.6], [0.8, FL / 2, 0.4], 0, 'porch'));
    for (const [z, h] of [[-7.175, 0.45], [-7.525, 0.30], [-7.875, 0.15]]) { b.box('deck', BDX, 0, z, 1.2, h, 0.35, { r: 0.012 }); b.step(BDX - 0.6, BDX + 0.6, z - 0.175, z + 0.175, h); }
    b.colliders.push(S.phys.addRamp([BDX, 0, -8.25], [BDX, FL, -7.12], 1.2, 'back-steps'));
    rail(BDX - 0.8, -6.2, BDX - 0.8, -7.0); rail(BDX + 0.8, -6.2, BDX + 0.8, -7.0);
    for (const [x, z] of [[BDX - 0.8, -7.0], [BDX + 0.8, -7.0]]) b.box('trim', x, FL, z, 0.1, 1.0, 0.1, { r: 0.012 });
    b.box('door', 0.425, FL, -5.9775, 0.95, DOORH - 0.03, 0.045, { r: 0.004 }); b.col(0.425, FL, -5.9775, 0.95, DOORH - 0.03, 0.045, 'door');
    b.box('door', 0.425, FL + 0.25, -5.951, 0.7, 0.75, 0.012); b.box('door', 0.425, FL + 1.15, -5.951, 0.7, 0.8, 0.012);
    b.box('metal', 0.05, 1.4, -5.95, 0.12, 0.025, 0.03); b.box('metal', 1.9, 1.9, EZ0, 0.1, 0.16, 0.06, { r: 0.01 }); b.sph('lampGlow', 1.9, 1.88, EZ0 - 0.07, 0.07);
  }

  // ---- roof group (hidden in plan views)
  const thD = 24 * Math.PI / 180, half = 5.9, rise = half * Math.tan(thD), ridgeY = EAVE + rise, slope = half / Math.cos(thD);
  const RZ = (EZ0 + EZ1) / 2;                                               // ridge z = -1.0
  if (T) {
    const XA = -7.9, XB = -0.5, len = XB - XA, xc = (XA + XB) / 2, tn = Math.tan(thD), zEb = RZ - half, zN = -3.93;
    r.box('ceiling', (IX0 - 0.5) / 2, CEIL, -1.0, -0.5 - IX0, 0.1, 10.0);
    for (const sgn of [1, -1]) {
      const zE = RZ + sgn * half, zm = (zE + RZ) / 2, ym = (EAVE + ridgeY) / 2, n = [0, Math.cos(thD), sgn * Math.sin(thD)];
      r.box('roofTile', xc, ym - n[1] * 0.06 - 0.06, zm - n[2] * 0.06, len, 0.12, slope + 0.12, { rx: sgn * thD });
      r.box('trim', xc, EAVE - 0.17, zE + sgn * 0.04, len, 0.22, 0.04);
      r.cyl('metal', xc, EAVE - 0.07 - len / 2, zE + sgn * 0.07, 0.05, 0.05, len - 0.2, 10, { rz: Math.PI / 2 });
      r.cyl('metal', -7.05, 0, zE - sgn * 0.7 + sgn * 0.13, 0.04, 0.04, EAVE - 0.1, 8);
      S.phys && b.colliders.push(S.phys.addRamp([xc, EAVE, zE], [xc, ridgeY, RZ], len, 'roof'));
    }
    r.cyl('roofRidge', xc, ridgeY - len / 2, RZ, 0.19, 0.19, len + 0.1, 8, { rz: Math.PI / 2 });
    const sh = new THREE.Shape(); sh.moveTo(-4.2, WTOP - 0.05); sh.lineTo(6.2, WTOP - 0.05); sh.lineTo(-RZ, ridgeY - 0.14); sh.closePath();
    r.add('plasterExt', new THREE.ExtrudeGeometry(sh, { depth: 0.2, bevelEnabled: false }), { m: new THREE.Matrix4().makeTranslation(EX0, 0, 0).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)) });
    // the back slope carries on east of the upper block's west wall until it meets the upper north wall (a lean-to over the ground-floor north rooms)
    const lenS = (zN - zEb) / Math.cos(thD), yN = EAVE + (zN - zEb) * tn, xl = (XB + 7.9) / 2, wl = 7.9 - XB, zm2 = (zEb + zN) / 2, ym2 = (EAVE + yN) / 2, n2 = [0, Math.cos(thD), -Math.sin(thD)];
    r.box('roofTile', xl, ym2 - n2[1] * 0.06 - 0.06, zm2 - n2[2] * 0.06, wl, 0.12, lenS + 0.12, { rx: -thD });
    r.box('trim', xl, EAVE - 0.17, zEb - 0.04, wl, 0.22, 0.04); r.cyl('metal', xl, EAVE - 0.07 - wl / 2, zEb - 0.07, 0.05, 0.05, wl - 0.2, 10, { rz: Math.PI / 2 }); r.cyl('metal', 7.05, 0, zEb - 0.57, 0.04, 0.04, EAVE - 0.1, 8);
    S.phys && b.colliders.push(S.phys.addRamp([xl, EAVE, zEb], [xl, yN, zN], wl, 'roof'));
    const sh2 = new THREE.Shape(); sh2.moveTo(-zN, WTOP - 0.05); sh2.lineTo(-EZ0, WTOP - 0.05); sh2.lineTo(-zN, yN - 0.14); sh2.closePath();
    r.add('plasterExt', new THREE.ExtrudeGeometry(sh2, { depth: 0.2, bevelEnabled: false }), { m: new THREE.Matrix4().makeTranslation(EX1 - 0.2, 0, 0).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)) });
    r.box('chimney', -3.4, ridgeY - 0.9, RZ, 0.8, 2.3, 0.8); r.box('plinth', -3.4, ridgeY + 1.4, RZ, 1.0, 0.1, 1.0); r.cyl('plinth', -3.4, ridgeY + 1.5, RZ, 0.17, 0.2, 0.3, 10);
    S.phys && b.colliders.push(S.phys.addBox([(IX0 - 0.5) / 2, CEIL + 0.05, -1.0], [(-0.5 - IX0) / 2, 0.05, 5.0], 0, 'ceiling'));
  } else {
  r.box('ceiling', 0, CEIL, -1.0, 14.4, 0.1, 10.0);
  for (const sgn of [1, -1]) {
    const zE = RZ + sgn * half, zm = (zE + RZ) / 2, ym = (EAVE + ridgeY) / 2, n = [0, Math.cos(thD), sgn * Math.sin(thD)];
    r.box('roofTile', 0, ym - n[1] * 0.06 - 0.06, zm - n[2] * 0.06, 15.8, 0.12, slope + 0.12, { rx: sgn * thD });
    r.box('trim', 0, EAVE - 0.17, zE + sgn * 0.04, 15.8, 0.22, 0.04);
    r.cyl('metal', 0, EAVE - 0.07 - 7.8, zE + sgn * 0.07, 0.05, 0.05, 15.6, 10, { rz: Math.PI / 2 });
    for (const x of [-7.05, 7.05]) r.cyl('metal', x, 0, zE - sgn * 0.7 + sgn * 0.13, 0.04, 0.04, EAVE - 0.1, 8);
    S.phys && b.colliders.push(S.phys.addRamp([0, EAVE, zE], [0, ridgeY, RZ], 15.8, 'roof'));
  }
  r.cyl('roofRidge', 0, ridgeY + 0.0 - 7.95, RZ, 0.19, 0.19, 15.9, 8, { rz: Math.PI / 2 });
  for (const sx of [1, -1]) {
    const sh = new THREE.Shape(); sh.moveTo(-4.2, WTOP - 0.05); sh.lineTo(6.2, WTOP - 0.05); sh.lineTo(-RZ, ridgeY - 0.14); sh.closePath();
    const eg = new THREE.ExtrudeGeometry(sh, { depth: 0.2, bevelEnabled: false });
    r.add('plasterExt', eg, { m: new THREE.Matrix4().makeTranslation(sx > 0 ? EX1 - 0.2 : EX0, 0, 0).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)) });
  }
  r.box('chimney', -3.4, ridgeY - 0.9, RZ, 0.8, 2.3, 0.8); r.box('plinth', -3.4, ridgeY + 1.4, RZ, 1.0, 0.1, 1.0); r.cyl('plinth', -3.4, ridgeY + 1.5, RZ, 0.17, 0.2, 0.3, 10);
  S.phys && b.colliders.push(S.phys.addBox([0, CEIL + 0.05, -1.0], [7.2, 0.05, 5.0], 0, 'ceiling'));
  }
  r.finish(); r.group.name = 'roof'; b.finish(); b.group.add(r.group);

  const rooms = [];
  return {
    group: b.group, colliders: b.colliders, obstacles: b.obstacles, walls: b.walls, steps: b.steps, slots: {}, rooms,
    lamps: [V3(6.75, 1.95, EZ1 + 0.4), ...(G ? [V3(1.9, 1.95, EZ0 - 0.4)] : [])],
    navPoints: G ? [order(20, DX, FL, 5.6), order(21, DX, FL, 3.3), order(76.1, BDX, FL, -4.6), order(76.2, BDX, FL, -6.7), order(76.3, BDX, 0, -8.7)]
      : [order(20, DX, FL, 5.6), order(21, DX, FL, 3.3), order(78, DX, FL, 5.6), order(79, DX, 0, 8.4)],
    dispose() { b.dispose(); r.dispose(); },
  };
}


// ================================================================== shared furniture helpers
function stdMats(b) {
  b.mat('ao', { basic: true });
  b.mat('trim', { color: 0xf3f0e8, rough: 0.72, env: 'int' });
  b.mat('lampGlow', { color: 0xfff2d0, emissive: 0xffd9a0, ei: 2.4, cast: false });
  b.mat('metal', { color: 0x8a8c8e, metal: 0.9, rough: 0.35, env: 'int' });
  b.mat('oak', { tex: 'oak_veneer_01', tile: [1.2, 1.2], color: 0xe6c79a, env: 'int' });
  b.mat('oakDark', { tex: 'oak_veneer_01', tile: [1.2, 1.2], color: 0x8a5e3e, env: 'int' });
  b.mat('frame', { color: 0x2a221d, rough: 0.5, env: 'int' });
  b.mat('frameBlack', { color: 0x15161a, rough: 0.4, metal: 0.6, env: 'int' });
  b.mat('leather', { tex: 'fabric_leather_01', tile: [1.1, 1.1], color: 0xe9c9a8, rough: 0.9, env: 'int' });
  b.mat('pot', { color: 0xb5683f, rough: 0.85, env: 'int' });
  b.mat('soil', { color: 0x3a2a1f, rough: 1, env: 'int' });
  b.mat('leaves', { map: b.S.leafTex, color: 0xd0e8a0, alphaTest: 0.45, side: THREE.DoubleSide, rough: 0.9, env: 'int', envK: 0.5 });
  b.mat('leafcore', { color: 0x244018, rough: 1, env: 'int' });
  b.mat('posters', { map: b.S.posterTex, rough: 0.55, env: 'int', cast: false });
}
function pendant(b, x, z, drop = 0.9, r = 0.2, yc = CEIL) {          // visual pendant lamp: cord, cap, warm cone shade (needs the 'lampShade' material)
  b.cyl('metal', x, yc - drop, z, 0.005, 0.005, drop, 6); b.cyl('metal', x, yc - 0.03, z, 0.05, 0.05, 0.03, 12);
  b.cyl('lampShade', x, yc - drop - 0.2, z, 0.05, r, 0.22, 20);
}
function ceilingLight(b, x, z, I = 16, dist = 14, color = 0xffe2b8, real = true, yc = CEIL) {
  b.cyl('lampGlow', x, yc - 0.045, z, 0.26, 0.26, 0.045, 20);
  if (real) { const l = new THREE.PointLight(color, I * 2.0, dist, 2); l.position.set(x, yc - 0.4, z); b.light(l); }
}
// poster / picture on a wall: (x,z) on the wall surface, normal angle ry (faces (sin ry, cos ry)), centre height cy
function poster(b, slot, x, cy, z, ry, w = 0.68, h = 1.0) {
  const nx = Math.sin(ry), nz = Math.cos(ry);
  b.box('frame', x + nx * 0.016, cy - h / 2 - 0.03, z + nz * 0.016, ry % Math.PI ? 0.034 : w + 0.06, h + 0.06, ry % Math.PI ? w + 0.06 : 0.034, {});
  b.quad('posters', x + nx * 0.0345, cy, z + nz * 0.0345, w, h, { ry, uvRect: b.S.posterRect(slot) });
}
function plant(b, x, y, z, s = 1) {
  b.cyl('pot', x, y, z, 0.2 * s, 0.14 * s, 0.34 * s, 16); b.cyl('soil', x, y + 0.32 * s, z, 0.18 * s, 0.18 * s, 0.03, 16);
  for (const [dx, dy, dz, r] of [[0, 0.78, 0, 0.3], [0.14, 0.6, 0.1, 0.22], [-0.14, 0.95, -0.06, 0.2], [0.04, 1.08, 0.08, 0.17]]) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    b.add('leaves', g, { m: new THREE.Matrix4().makeTranslation(x + dx * s, y + dy * s, z + dz * s).multiply(new THREE.Matrix4().makeScale(r * s * 1.1, r * s * 1.2, r * s * 1.1)), uv: 'keep', uvScale: [3, 2] });
  }
  b.cyl('leafcore', x, y + 0.34 * s, z, 0.03, 0.04, 0.6 * s, 6); b.sph('leafcore', x, y + 0.75 * s, z, 0.2 * s, { ws: 8, hs: 6 });
}
// potted floor plant: terracotta pot + soil (procedural) with a scanned Pachira plant on top
function plantModel(b, x, y, z, s = 1, variant = 0, ry = 0) {
  b.cyl('pot', x, y, z, 0.2 * s, 0.14 * s, 0.34 * s, 18); b.cyl('soil', x, y + 0.32 * s, z, 0.18 * s, 0.18 * s, 0.03, 16);
  b.model('pachira_aquatica_01', x, y + 0.33 * s, z, ry, { scale: 0.95 * s, variant, cast: true });
  b.colCyl(x, y, z, 0.26 * s, 1.5, 'plant');
}
function sofa(b, x, y, z, ry, len = 2.3) {
  const d = 0.95, iw = len - 0.44;
  b.push(x, y, z, ry);
  b.box('leather', 0, 0.1, 0, len - 0.04, 0.2, d - 0.04, { r: 0.03 });
  b.box('leather', 0, 0.28, -d / 2 + 0.11, iw, 0.5, 0.22, { r: 0.07 });
  for (let i = 0; i < 3; i++) {
    const cx = -iw / 2 + iw / 6 + i * iw / 3;
    b.box('leather', cx, 0.26, 0.06, iw / 3 - 0.012, 0.17, d - 0.26, { r: 0.065 });
    b.box('leather', cx, 0.4, -0.17, iw / 3 - 0.03, 0.46, 0.2, { r: 0.07, rx: -0.2 });
  }
  for (const sx of [-1, 1]) b.box('leather', sx * (len / 2 - 0.11), 0.1, 0, 0.22, 0.6, d, { r: 0.075 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl('oakDark', sx * (len / 2 - 0.12), 0, sz * (d / 2 - 0.12), 0.03, 0.025, 0.1, 8);
  b.col(0, 0, 0, len, 0.8, d, 'sofa');
  b.pop();
}
function shelfUnit(b, x, y, z, ry, w, h, d, rows, rnd) {   // bookshelf with books; front faces local +z
  b.push(x, y, z, ry);
  b.box('oakDark', -w / 2 + 0.015, 0, 0, 0.03, h, d); b.box('oakDark', w / 2 - 0.015, 0, 0, 0.03, h, d); b.box('oakDark', 0, 0, -d / 2 + 0.01, w, h, 0.02);
  const step = h / rows;
  for (let i = 0; i <= rows; i++) b.box('oakDark', 0, i * step - (i === rows ? 0.03 : 0), 0, w, 0.03, d);
  const cols = [0xb23a3a, 0x2d5f8a, 0x3d7a4a, 0xd0a23a, 0x6a4a8a, 0xc9c1b0, 0x8a5a3a, 0x2a2f38];
  for (let i = 0; i < rows; i++) {
    let px = -w / 2 + 0.06;
    while (px < w / 2 - 0.12) {
      if (rnd() < 0.12) { px += 0.18 + rnd() * 0.2; continue; }
      const bw = 0.025 + rnd() * 0.03, bh = step * (0.6 + rnd() * 0.3) - 0.04;
      b.box('books', px + bw / 2, i * step + 0.03, 0.0, bw, bh, d * 0.7, { color: cols[Math.floor(rnd() * cols.length)] });
      px += bw + 0.004;
    }
  }
  b.col(0, 0, 0, w, h, d, 'shelf');
  b.pop();
}
function makeBall(S, own, x, y, z, r = 0.11) {
  const m = new THREE.MeshStandardMaterial({ map: S.ballTex, roughness: 0.55 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), m);
  ball.position.set(x, y, z); ball.castShadow = true; ball.receiveShadow = true; own.owned.push(m); return ball;
}
// mirror: flat reflective panel whose cube map is captured once from just in front of it
function addMirror(b, cx, cy, cz, w, h, ry) {
  if (globalThis.__NOMIRROR) return { mesh: { visible: true }, rt: null, pos: new THREE.Vector3(), dispose() {} };
  const nx = Math.sin(ry), nz = Math.cos(ry);
  const fr = 0.04;
  for (const [ox, oy, ww, hh] of [[0, h / 2 + fr / 2, w + fr * 2, fr], [0, -h / 2 - fr / 2, w + fr * 2, fr], [-w / 2 - fr / 2, 0, fr, h], [w / 2 + fr / 2, 0, fr, h]]) {
    const px = cx + Math.cos(ry) * ox, pz = cz - Math.sin(ry) * ox;
    b.box('frameBlack', px + nx * 0.012, cy + oy - hh / 2, pz + nz * 0.012, Math.abs(Math.cos(ry)) > 0.5 ? ww : 0.03, hh, Math.abs(Math.cos(ry)) > 0.5 ? 0.03 : ww);
  }
  const S = b.S, rt = S.renderer ? new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter }) : null;
  // MeshBasicMaterial + cube map: the render-target cube is sampled directly (a standard material would make a PMREM copy that leaks on dispose)
  const m = rt ? new THREE.MeshBasicMaterial({ color: 0xe8eef4, envMap: rt.texture, reflectivity: 1 }) : new THREE.MeshBasicMaterial({ color: 0x9fb0c0 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  mesh.position.set(cx + nx * 0.004, cy, cz + nz * 0.004); mesh.rotation.y = ry; mesh.name = 'mirror';
  b.group.add(mesh); b.owned.push(m);
  return { mesh, rt, pos: new THREE.Vector3(cx + nx * 0.25, 1.5, cz + nz * 0.25), dispose() { if (rt) { rt.dispose(); rt.texture.dispose(); } } };
}
function makeCapture(S, mirrors) {
  return (renderer, scene) => {
    const cam = new THREE.CubeCamera(0.05, 60, null);
    for (const mr of mirrors) {
      if (!mr.rt) continue;
      const cc = new THREE.CubeCamera(0.05, 60, mr.rt); cc.position.copy(mr.pos);
      mr.mesh.visible = false; cc.update(renderer, scene); mr.mesh.visible = true;
    }
  };
}

function trophy(b, x, y, z, s = 1) {
  b.cyl('gold', x, y, z, 0.05 * s, 0.06 * s, 0.025 * s, 14); b.cyl('gold', x, y + 0.025 * s, z, 0.012 * s, 0.012 * s, 0.07 * s, 8);
  b.cyl('gold', x, y + 0.095 * s, z, 0.055 * s, 0.025 * s, 0.1 * s, 16);
  for (const sx of [-1, 1]) b.cyl('gold', x + sx * 0.06 * s, y + 0.15 * s, z, 0.008 * s, 0.008 * s, 0.06 * s, 6, { rz: sx * 0.5 });
}
function armchair(b, x, y, z, ry) {
  b.push(x, y, z, ry);
  b.box('leather', 0, 0.1, 0, 0.9, 0.2, 0.9, { r: 0.03 }); b.box('leather', 0, 0.28, -0.33, 0.7, 0.55, 0.22, { r: 0.07, rx: -0.12 });
  b.box('leather', 0, 0.26, 0.04, 0.62, 0.16, 0.7, { r: 0.065 });
  for (const sx of [-1, 1]) b.box('leather', sx * 0.38, 0.1, 0, 0.18, 0.6, 0.9, { r: 0.07 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl('oakDark', sx * 0.36, 0, sz * 0.36, 0.03, 0.025, 0.1, 8);
  b.col(0, 0, 0, 0.92, 0.8, 0.92, 'armchair');
  b.pop();
}
// stage 2: the old training corner becomes a normal living area (reading corner, trophy sideboard, plant)
function westLiving(b, S, rnd, H3 = false, L4 = false) {
  b.mat('gold', { color: 0xd6b13a, metal: 1, rough: 0.3, env: 'int', envK: 0.8 });
  b.mat('rugRound', { tex: 'fabric_pattern_07', noMap: true, tile: [0.5, 0.5], color: 0x7d9a8c, rough: 1, env: 'int', normal: 2, cast: false });
  b.mat('signWood', { color: 0x5b3d27, rough: 0.6, env: 'int' });
  const signTex = b.trackTex(S.canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = '#17202b'; g.fillRect(0, 0, w, h); g.strokeStyle = '#ff7a1a'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
    g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let px = 66; do { g.font = `bold ${px}px "Arial Hebrew", Arial, sans-serif`; px -= 2; } while (g.measureText('חדר הכושר של עידו').width > w - 70 && px > 20);
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillText('חדר הכושר של עידו', w / 2 + 3, h / 2 + 5); g.fillStyle = '#ffffff'; g.fillText('חדר הכושר של עידו', w / 2, h / 2 + 2);
  }));
  b.mat('gymSign', { map: signTex, rough: 0.6, env: 'int', cast: false });
  // sign above the doorway (living room side of the west wall)
  b.box('signWood', IX0 + 0.02, FL + 2.17, (GYM_DOOR[0] + GYM_DOOR[1]) / 2, 0.04, 0.5, 1.8, { r: 0.008 });
  b.quad('gymSign', IX0 + 0.042, FL + 2.42, (GYM_DOOR[0] + GYM_DOOR[1]) / 2, 1.7, 0.42, { ry: Math.PI / 2, uvRect: [0, 0, 1, 1] });
  // trophy sideboard + framed picture
  b.box('oak', -3.5, FL + 0.1, -1.775, 1.8, 0.75, 0.45, { r: 0.012 }); b.box('oakDark', -3.5, FL, -1.775, 1.7, 0.1, 0.4);
  for (const dx of [-0.45, 0.45]) b.box('oakDark', -3.5 + dx, FL + 0.14, -1.545, 0.8, 0.62, 0.012, { r: 0.004 });
  for (const dx of [-0.05, 0.05]) b.box('metal', -3.5 + dx, FL + 0.55, -1.535, 0.012, 0.1, 0.012);
  b.col(-3.5, FL, -1.775, 1.8, 0.85, 0.45, 'sideboard');
  trophy(b, -4.05, FL + 0.85, -1.78, 1.5); trophy(b, -3.5, FL + 0.85, -1.78, 1.1); trophy(b, -3.0, FL + 0.85, -1.78, 1.3);
  poster(b, 3, -3.5, FL + 1.65, -2.0, 0, 0.68, 1.0);
  // bookshelf with cups on top
  if (L4) { shelfUnit(b, -6.1, FL, -1.825, 0, 1.6, 2.55, 0.35, 7, rnd); b.box('lampGlow', -6.1, FL + 2.55, -1.84, 1.5, 0.03, 0.05); }
  else { shelfUnit(b, -6.1, FL, -1.825, 0, 1.6, 2.0, 0.35, 5, rnd);
  trophy(b, -6.6, FL + 2.0, -1.83, 1.3); trophy(b, -6.1, FL + 2.0, -1.83, 1.0); trophy(b, -5.6, FL + 2.0, -1.83, 1.2); }
  // reading corner by the south windows: two armchairs, a small round table, rug, plant
  b.cyl('rugRound', -4.8, FL, 2.95, 1.6, 1.6, 0.014, 40);
  if (S.models.has('modern_arm_chair_01')) { b.model('modern_arm_chair_01', -6.45, FL, 2.95, Math.PI / 2, { tag: 'armchair' }); b.model('modern_arm_chair_01', -3.45, FL, 2.95, -Math.PI / 2, { tag: 'armchair' }); } else { armchair(b, -6.45, FL, 2.95, Math.PI / 2); armchair(b, -3.45, FL, 2.95, -Math.PI / 2); }
  b.cyl('oak', -4.95, FL + 0.4, 2.95, 0.3, 0.3, 0.035, 20); b.cyl('oakDark', -4.95, FL, 2.95, 0.035, 0.035, 0.4, 8); b.cyl('oakDark', -4.95, FL, 2.95, 0.2, 0.2, 0.02, 14);
  b.colCyl(-4.95, FL, 2.95, 0.3, 0.44, 'sidetable');
  b.cyl('trim', -4.9, FL + 0.435, 3.0, 0.045, 0.04, 0.1, 12); b.box('books', -5.05, FL + 0.435, 2.85, 0.2, 0.03, 0.26, { color: 0x3d7a4a, ry: 0.4 });
  b.cyl('oak', -2.2, FL + 0.5, 2.15, 0.22, 0.22, 0.03, 16); b.cyl('oakDark', -2.2, FL, 2.15, 0.03, 0.03, 0.5, 8); b.colCyl(-2.2, FL, 2.15, 0.22, 0.52, 'sidetable');
  b.cyl('metal', -2.2, FL + 0.53, 2.15, 0.07, 0.07, 0.015, 12); b.cyl('metal', -2.2, FL + 0.53, 2.15, 0.01, 0.01, 0.2, 8); b.cyl('lampShade', -2.2, FL + 0.7, 2.15, 0.07, 0.11, 0.14, 14);
  if (S.models.has('pachira_aquatica_01')) plantModel(b, -1.5, FL, 3.55, 1.0, 2, 1.2); else { b.colCyl(-1.5, FL, 3.55, 0.28, 1.5, 'plant'); plant(b, -1.5, FL, 3.55, 1.2); }
  b.model('ceramic_vase_02', -2.75, FL + 0.85, -1.78, 0, { scale: 1.0 }); if (!L4) b.model('ceramic_vase_01', -5.4, FL + 2.0, -1.83, 0, { scale: 0.7 });
  poster(b, 4, IX0, FL + 1.6, 3.2, Math.PI / 2, 0.68, 1.0);
  if (!H3) ceilingLight(b, 5.0, 1.0, 16, 13);
  ceilingLight(b, -3.5, 1.0, 20, 15); ceilingLight(b, -5.0, 3.0, 12, 10, 0xffe2b8, false);
  if (H3) pendant(b, -4.95, 2.95, 0.8, 0.22);          // pendant over the reading corner
}

// ================================================================== MODULE: living1 (lounge + training corner)
function modLiving(S, o2 = {}) {
  const EST = !!o2.est, L4 = !!o2.lux4;                    // stage 6 (est): marble floor overlay + a chandelier; stage 4: big cognac leather sofa, floor-to-ceiling built-in shelves, cove lighting strips
  const G = !!o2.gym, H3 = !!o2.lux;                       // stage 2: the training corner is gone, a normal living area instead; stage 3 (lux): stairs on the east wall, new lounge layout, pendants
  const b = new Builder(S, EST ? 'living6' : L4 ? 'living4' : H3 ? 'living3' : G ? 'living2' : 'living1'), rnd = rng32(41);
  stdMats(b);
  if (L4) b.mats.leather.color.setHex(0x9a6a46);
  b.mat('books', { color: 0xffffff, vcol: true, rough: 0.7, env: 'int' });
  if (H3) b.mat('rug', { tex: 'fabric_pattern_07', noMap: true, tile: [1.3, 1.3], color: 0x7d93a8, rough: 1, env: 'int', cast: false, normal: 2 });
  else b.mat('rug', { tex: 'fabric_pattern_07', tile: [1.3, 1.3], color: 0x6f86a0, rough: 1, env: 'int', cast: false, normal: 1.5 });
  b.mat('curtain', { tex: 'fabric_pattern_07', noMap: true, tile: [0.6, 0.6], color: 0xdcd0b8, rough: 1, env: 'int', normal: 1.8 });
  b.mat('tvBlack', { color: 0x0b0c0e, rough: 0.5, metal: 0.2, env: 'int', envK: 0.15 });
  const tvTex = b.trackTex(S.canvasTex(256, 144, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#12161d'); gr.addColorStop(0.5, '#0a0c10'); gr.addColorStop(1, '#161b24'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.07)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(w * 0.55, 0); g.lineTo(w * 0.15, h); g.lineTo(0, h); g.fill();
  }));
  b.mat('tvScreen', { map: tvTex, rough: 0.2, metal: 0.0, env: 'int', envK: 0.12 });
  b.mat('lampShade', { color: 0xf1e2c4, emissive: 0xffd49a, ei: 1.1, rough: 0.9, side: THREE.DoubleSide });
  b.mat('bag', { color: 0x1d3a6b, rough: 0.8, env: 'int' });
  b.mat('mat', { color: 0x3a8a6a, rough: 0.7, env: 'int' });
  b.mat('towel', { tex: 'fabric_pattern_07', noMap: true, tile: [0.5, 0.5], color: 0xe9e4d8, env: 'int' });

  if (H3) {
    // --- stage 3 lounge: TV unit on the north wall between the kitchen arch and the storage door, big sofa facing it, rug, pendants (the east wall is the staircase now)
    const TXc = 2.25;
    b.box('oakDark', TXc, FL, -1.77, 1.4, 0.5, 0.46, { r: 0.015 }); b.col(TXc, FL, -1.77, 1.4, 0.5, 0.46, 'tvcab');
    for (const dx of [-0.35, 0.35]) b.box('oak', TXc + dx, FL + 0.05, -1.535, 0.64, 0.38, 0.012, { r: 0.004 });
    for (const dx of [-0.05, 0.05]) b.box('metal', TXc + dx, FL + 0.3, -1.527, 0.012, 0.12, 0.012);
    b.box('tvBlack', TXc, FL + 0.5, -1.85, 0.5, 0.025, 0.2, { r: 0.006 });                                   // tv foot
    b.box('tvBlack', TXc, FL + 0.56, -1.88, 1.25, 0.72, 0.04, { r: 0.012 });                                 // tv body (screen faces +z)
    b.quad('tvScreen', TXc, FL + 0.92, -1.858, 1.2, 0.68, { uvRect: [0, 0, 1, 1] });
    if (L4) sofa(b, TXc, FL, 1.6, Math.PI, 3.0);
    else if (S.models.has('sofa_03')) { b.model('sofa_03', TXc, FL, 1.6, Math.PI, { fit: [2.3, 0.95] }); b.col(TXc, FL, 1.6, 2.3, 0.85, 0.95, 'sofa'); } else sofa(b, TXc, FL, 1.6, Math.PI, 2.3);
    if (S.models.has('modern_coffee_table_01')) b.model('modern_coffee_table_01', TXc, FL, -0.1, Math.PI / 2, { fit: [0.62, 1.2], tag: 'coffee' });
    else { b.box('oak', TXc, FL + 0.37, -0.1, 1.1, 0.04, 0.58, { r: 0.012 }); b.col(TXc, FL, -0.1, 1.1, 0.41, 0.58, 'coffee'); }
    b.box('rug', TXc, FL, 0.5, 3.4, 0.014, 3.0, { r: 0.004 });
    b.box('books', 2.0, FL + 0.41, -0.1, 0.28, 0.025, 0.2, { color: 0x2d5f8a, ry: 0.2 }); b.box('books', 2.0, FL + 0.435, -0.1, 0.25, 0.02, 0.18, { color: 0xb23a3a, ry: -0.1 }); b.cyl('trim', 2.7, FL + 0.41, 0.0, 0.04, 0.035, 0.09, 12);
    b.cyl('metal', 4.0, FL, 1.2, 0.16, 0.16, 0.025, 16); b.cyl('metal', 4.0, FL, 1.2, 0.012, 0.012, 1.55, 8); b.cyl('lampShade', 4.0, FL + 1.35, 1.2, 0.17, 0.24, 0.3, 20); b.colCyl(4.0, FL, 1.2, 0.17, 1.6, 'lamp');
    if (!EST) { pendant(b, 1.65, -0.1, 0.95, 0.2); pendant(b, 2.85, -0.1, 0.95, 0.2); }
    if (S.models.has('pachira_aquatica_01')) plantModel(b, 6.85, FL, 3.65, 1.0, 1, 0.5); else { b.colCyl(6.85, FL, 3.65, 0.28, 1.5, 'plant'); plant(b, 6.85, FL, 3.65, 1.25); }
    b.model('ceramic_vase_01', 1.63, FL + 0.5, -1.77, 0, { scale: 0.7 }); b.model('ceramic_vase_02', 2.88, FL + 0.5, -1.77, 0, { scale: 0.8 });
    ceilingLight(b, 3.2, 0.9, 18, 14);
  } else {
  // --- lounge (east of x = 3.0)
  b.col(6.97, FL, 0.9, 0.46, 0.52, 1.8, 'tvcab');
  b.box('oak', 6.97, FL + 0.06, 0.9, 0.46, 0.46, 1.8, { r: 0.015 });
  for (const dz of [-0.45, 0.45]) b.box('oakDark', 6.74, FL + 0.11, 0.9 + dz, 0.012, 0.34, 0.8, { r: 0.004 });
  for (const sz of [-1, 1]) b.box('metal', 6.735, FL + 0.28, 0.9 + sz * 0.05, 0.015, 0.1, 0.012);
  for (const [lx, lz] of [[6.8, 0.1], [6.8, 1.7], [7.14, 0.1], [7.14, 1.7]]) b.cyl('oakDark', lx, FL, lz, 0.03, 0.025, 0.06, 8);
  b.box('tvBlack', 7.03, FL + 0.52, 0.9, 0.2, 0.025, 0.5, { r: 0.008 });                       // tv foot
  b.box('tvBlack', 7.08, FL + 0.54, 0.9, 0.04, 0.72, 1.25, { r: 0.012 });                      // tv body (front at x=7.04... faces -x)
  b.quad('tvScreen', 7.056 - 0.0, FL + 0.9, 0.9, 1.2, 0.68, { ry: -Math.PI / 2, uvRect: [0, 0, 1, 1] });
  if (S.models.has('sofa_03')) { b.model('sofa_03', 4.2, FL, 0.9, Math.PI / 2, { fit: [2.3, 0.95] }); b.col(4.2, FL, 0.9, 0.95, 0.85, 2.3, 'sofa'); } else sofa(b, 4.2, FL, 0.9, Math.PI / 2, 2.3);
  if (S.models.has('modern_coffee_table_01')) b.model('modern_coffee_table_01', 5.6, FL, 0.9, 0, { fit: [0.62, 1.2], tag: 'coffee' });
  else { b.box('oak', 5.6, FL + 0.37, 0.9, 0.58, 0.04, 1.1, { r: 0.012 }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('oakDark', 5.6 + sx * 0.24, FL, 0.9 + sz * 0.5, 0.04, 0.37, 0.04); b.col(5.6, FL, 0.9, 0.58, 0.41, 1.1, 'coffee'); }
  b.box('rug', 5.2, FL, 0.9, 2.1, 0.014, 2.8, { r: 0.004 });
  // mug + books on the coffee table
  b.box('books', 5.55, FL + 0.41, 0.6, 0.2, 0.025, 0.28, { color: 0x2d5f8a }); b.box('books', 5.55, FL + 0.435, 0.6, 0.18, 0.02, 0.25, { color: 0xb23a3a }); b.cyl('trim', 5.7, FL + 0.41, 1.15, 0.04, 0.035, 0.09, 12);
  // floor lamp
  b.cyl('metal', 3.45, FL, 1.0, 0.16, 0.16, 0.025, 16); b.cyl('metal', 3.45, FL, 1.0, 0.012, 0.012, 1.55, 8); b.cyl('lampShade', 3.45, FL + 1.35, 1.0, 0.17, 0.24, 0.3, 20);
  b.colCyl(3.45, FL, 1.0, 0.17, 1.6, 'lamp');
  shelfUnit(b, 6.4, FL, -1.825, 0, 1.6, 2.0, 0.35, 5, rnd);
  if (S.models.has('pachira_aquatica_01')) plantModel(b, 6.85, FL, 2.12, 1.0, 1, 0.5); else { b.colCyl(6.85, FL, 2.12, 0.28, 1.5, 'plant'); plant(b, 6.85, FL, 2.12, 1.25); }
  b.model('ceramic_vase_01', 6.97, FL + 0.52, 0.2, 0, { scale: 0.8 }); b.model('ceramic_vase_02', 6.97, FL + 0.52, 1.65, 0, { scale: 0.9 });
  poster(b, 3, IX1, FL + 1.55, -0.55, -Math.PI / 2, 0.68, 1.0); poster(b, 4, IX1, FL + 1.55, 2.3, -Math.PI / 2, 0.68, 1.0);
  }
  if (L4) {          // cove lighting: warm light lines along the ceiling edge on three walls (emissive only, no real lights)
    b.box('lampGlow', -0.5, CEIL - 0.07, HZ + 0.06 + 0.07, 12.2, 0.035, 0.07); b.box('lampGlow', IX0 + 0.07, CEIL - 0.07, 0.95, 0.07, 0.035, 5.7); b.box('lampGlow', -0.5, CEIL - 0.07, IZ1 - 0.07, 12.2, 0.035, 0.07);
    b.box('trim', -0.5, CEIL - 0.1, HZ + 0.06 + 0.13, 12.2, 0.03, 0.12); b.box('trim', IX0 + 0.13, CEIL - 0.1, 0.95, 0.12, 0.03, 5.7); b.box('trim', -0.5, CEIL - 0.1, IZ1 - 0.13, 12.2, 0.03, 0.12);
  }
  if (EST) {          // stage 6: polished marble over the parquet and a lantern chandelier over the seating group
    b.mat('marbleFloor', { tex: 'marble_01', tile: [1.8, 1.8], color: 0xfff6e6, env: 'int', cast: false, noRough: true, rough: 0.32 });
    b.box('marbleFloor', (IX0 + IX1) / 2, FL, (HZ + 0.06 + IZ1) / 2, IX1 - IX0, 0.006, IZ1 - HZ - 0.06);
    if (S.models.has('lantern_chandelier_01')) { const ch = b.model('lantern_chandelier_01', 2.25, CEIL - 1.0, 0.5, 0.3, { scale: 1.15, cast: false }); b.sph('lampGlow', 2.25, CEIL - 1.0 + 0.34, 0.5, 0.1, { ws: 12, hs: 8 }); }
  }
  // curtains on the front windows
  for (const [a, c] of [[-6.4, -4.4], [-3.6, -1.6], [-0.8, 1.2], [2.0, 3.6]]) {
    b.box('metal', (a + c) / 2, FL + 2.3, IZ1 - 0.1, c - a + 0.9, 0.025, 0.025);
    for (const side of [-1, 1]) { const base = side < 0 ? a - 0.45 : c - 0.1; for (let k = 0; k < 3; k++) b.box('curtain', base + 0.09 + k * 0.185, FL + 0.12, IZ1 - 0.1 - 0.03 * (k % 2), 0.18, 2.15, 0.05, { r: 0.015 }); }
  }
  // --- gym corner (west of x = 3.0)
  const mirrors = [];
  if (!G) {
  mirrors.push(addMirror(b, IX0 + 0.012, FL + 1.65, 0.9, 3.8, 1.5, Math.PI / 2));
  mirrors.push(addMirror(b, -4.5, FL + 1.65, -2.0 + 0.012, 3.6, 1.5, 0));
  poster(b, 5, -7.2 + 0.0, FL + 1.55, 3.45, Math.PI / 2, 0.68, 1.0);
  poster(b, 2, -1.6, FL + 1.55, -2.0 + 0.0, 0, 0.68, 1.0);
  // tidy gym extras (small, no colliders)
  b.box('bag', -6.75, FL, 3.45, 0.62, 0.3, 0.3, { r: 0.1, ry: 0.4 }); b.box('metal', -6.75, FL + 0.3, 3.45, 0.3, 0.02, 0.03, { ry: 0.4 });
  b.cyl('mat', -6.95, FL, 3.1, 0.09, 0.09, 0.6, 14, { rz: Math.PI / 2 }); b.cyl('trim', -6.6, FL, 2.7, 0.035, 0.03, 0.2, 10);
  b.box('towel', -6.9, FL + 1.1, -1.97, 0.4, 0.5, 0.02);
  ceilingLight(b, -2.5, 1.0, 24, 18); ceilingLight(b, 5.0, 1.0, 16, 13); ceilingLight(b, -5.2, 2.2, 14, 12, 0xffe2b8, false);
  } else westLiving(b, S, rnd, H3, L4);

  b.finish();
  const mirrorCap = makeCapture(S, mirrors);
  const slotY = FL;
  // size = [w across, d along the facing direction], centred on pos; covers the real machine footprints measured in the game
  const slots = G ? {} : {
    bench: { pos: V3(1.35, slotY, 0.85), rotY: -Math.PI / 2, size: [2.2, 1.8] },
    squat: { pos: V3(-1.8, slotY, -0.15), rotY: -Math.PI / 2, size: [1.4, 2.2] },
    pecdeck: { pos: V3(-5.4, slotY, -0.3), rotY: 0, size: [1.3, 1.7] },
    treadmill: { pos: V3(-3.8, slotY, 2.2), rotY: Math.PI, size: [0.9, 2.0] },
  };
  return {
    group: b.group, colliders: b.colliders, obstacles: b.obstacles, walls: b.walls, slots,
    rooms: [{ id: 'living1', name: 'סלון', box: new THREE.Box3(V3(IX0, FL - 0.1, HZ + 0.06), V3(IX1, CEIL, IZ1)) }],
    navPoints: H3 ? [order(30, 5.0, FL, 2.9), order(31, 0.8, FL, 2.9), order(32, -0.3, FL, 1.0), order(33, -6.0, FL, 1.0), order(34, -7.3, FL, 1.0),
      order(44, -7.3, FL, 1.0), order(45, -6.0, FL, 1.0), order(46, -0.8, FL, 1.0), order(47, 0.3, FL, -1.0),
      order(65, 0.3, FL, -1.0), order(66, 3.6, FL, -1.07), order(73, 3.6, FL, -1.07), order(74, 0.3, FL, -1.0), order(75, 0.3, FL, -2.6)] : G ? [order(30, 5.0, FL, 2.9), order(31, 2.6, FL, 2.9), order(32, 1.5, FL, 1.0), order(33, -6.0, FL, 1.0), order(34, -7.3, FL, 1.0),
      order(44, -7.3, FL, 1.0), order(45, -6.0, FL, 1.0), order(46, -0.8, FL, 1.0), order(47, 0.3, FL, -1.0),
      order(65, 0.3, FL, -1.0), order(66, 4.2, FL, -1.0), order(73, 4.2, FL, -1.0), order(74, 0.3, FL, -1.0), order(75, 0.3, FL, -2.6)] : [order(30, 5.0, FL, 2.9), order(31, 1.0, FL, 2.9), order(32, -0.2, FL, 2.9), order(33, -0.55, FL, 0.85), order(35, -3.7, FL, 0.9),
      order(36, -3.9, FL, -0.15), order(37, -3.8, FL, 0.2), order(38, -5.4, FL, 1.5), order(39, -5.0, FL, 0.95), order(40, -3.7, FL, 0.9), order(41, -0.2, FL, 0.9), order(42, 0.3, FL, -1.0),
      order(65, 0.3, FL, -1.0), order(66, 4.2, FL, -1.0), order(75, 5.0, FL, -1.0), order(76, 5.0, FL, 2.9), order(77, 5.4, FL, 3.3)],
    capture: mirrorCap, lights: b.lights || [],
    photoSpots: H3 ? [PS(IX1, 2.65, -1, 0, 'living1', 1.0, 1.1), PS(IX0, -0.85, 1, 0, 'living1', 1.3, 1.1), PS(-1.75, HZ + 0.06, 0, 1, 'living1', 1.2, 1.1)]
      : [PS(2.5, HZ + 0.06, 0, 1, 'living1', 1.9, 1.2), PS(IX1, 3.3, -1, 0, 'living1', 0.8, 1.1), PS(5.2, HZ + 0.06, 0, 1, 'living1', 0.6, 1.0),
      G ? PS(IX0, -0.85, 1, 0, 'living1', 1.3, 1.1) : PS(IX0, -1.5, 1, 0, 'living1', 0.6, 1.0)],
    dispose() { b.dispose(); mirrors.forEach((m) => m.dispose()); },
  };
}


function chair(b, x, y, z, ry, seatKey = 'seat') {
  b.push(x, y, z, ry);
  b.box('oakDark', 0, 0.42, 0, 0.44, 0.035, 0.44, { r: 0.012 }); b.box(seatKey, 0, 0.455, 0.01, 0.4, 0.04, 0.4, { r: 0.016 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('oakDark', sx * 0.19, 0, sz * 0.19, 0.035, 0.42, 0.035);
  for (const sx of [-1, 1]) b.box('oakDark', sx * 0.19, 0.455, -0.19, 0.035, 0.45, 0.035);
  for (const k of [0, 1, 2]) b.box('oakDark', 0, 0.62 + k * 0.1, -0.19, 0.36, 0.06, 0.02, { r: 0.006 });
  b.col(0, 0, 0, 0.44, 0.9, 0.44, 'chair');
  b.pop();
}

// cabinet run along a wall. axis 'x': wall = z of wall face, dir = +1/-1 (direction the front faces)
function cabRun(b, axis, s0, s1, wall, dir, depth, widths, o = {}) {
  const P = (key, s, y0, off, ws, h, dp, opt) => axis === 'x' ? b.box(key, s, y0, wall + dir * off, ws, h, dp, opt) : b.box(key, wall + dir * off, y0, s, dp, h, ws, opt);
  const len = s1 - s0, mid = (s0 + s1) / 2;
  P('cab', mid, FL + 0.1, depth / 2, len, 0.76, depth);
  P('gap', mid, FL, depth / 2 - 0.03, len - 0.02, 0.1, depth - 0.06);
  P('counter', mid, FL + 0.86, (depth + 0.03) / 2, len, 0.04, depth + 0.03, { r: 0.008 });
  let s = s0;
  for (const w of widths) {
    const sc = s + w / 2;
    P('cabDoor', sc, FL + 0.14, depth + 0.008, w - 0.012, 0.68, 0.02, { r: 0.006 });
    if (!o.skipHandles?.includes(sc)) P('metal', sc, FL + 0.72, depth + 0.03, 0.12, 0.012, 0.014);
    s += w;
  }
  if (axis === 'x') b.col(mid, FL, wall + dir * depth / 2, len, 0.9, depth, 'counter'); else b.col(wall + dir * depth / 2, FL, mid, depth, 0.9, len, 'counter');
}

// ================================================================== MODULE: kitchen1
function modKitchen(S, o2 = {}) {
  const L = !!o2.lux, L4 = !!o2.lux4;                       // stage 3+: marble counters, two-tone cabinets, pendant lamps; stage 4: marble backsplash, charcoal cabinets, LED strips under the wall units
  const b = new Builder(S, L4 ? 'kitchen4' : L ? 'kitchen3' : 'kitchen1'), rnd = rng32(61);
  stdMats(b);
  b.mat('cab', { color: L4 ? 0x2b3640 : L ? 0x46606a : 0xe9e3d3, rough: 0.75, env: 'int' });
  b.mat('cabDoor', { color: L4 ? 0x384753 : L ? 0x55727d : 0xf5f0e4, rough: L4 ? 0.4 : 0.6, env: 'int' });
  b.mat('lampShade', { color: 0xf1e2c4, emissive: 0xffd49a, ei: 1.1, rough: 0.9, side: THREE.DoubleSide });
  b.mat('gold', { color: 0xd6b13a, metal: 1, rough: 0.3, env: 'int', envK: 0.8 });
  b.mat('gap', { color: 0x262626, rough: 0.9, env: 'int' });
  if (L) b.mat('counter', { tex: 'marble_01', tile: [1.4, 1.4], color: 0xf6f0e6, env: 'int', noRough: true, rough: 0.32 });
  else b.mat('counter', { tex: 'oak_veneer_01', tile: [1.2, 1.2], color: 0xe3c493, env: 'int' });
  b.mat('steel', { color: 0xcfd3d6, metal: 0.95, rough: 0.3, env: 'int', envK: 0.6 });
  b.mat('sinkDark', { color: 0x3b3f43, metal: 0.9, rough: 0.4, env: 'int' });
  b.mat('hob', { color: 0x101113, rough: 0.22, metal: 0.3, env: 'int' });
  b.mat('tile', { color: 0xf3f1ea, rough: 0.15, env: 'int' });
  b.mat('seat', { tex: 'fabric_pattern_07', tile: [0.45, 0.45], color: 0xffffff, rough: 1, env: 'int' });
  b.mat('fruit', { color: 0xffffff, vcol: true, rough: 0.4, env: 'int' });
  b.mat('bowl', { color: 0xf2efe8, rough: 0.25, env: 'int' });
  const clockTex = b.trackTex(S.canvasTex(128, 128, (g) => {
    g.fillStyle = '#f6f2e8'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill(); g.strokeStyle = '#2a2a2a'; g.lineWidth = 6; g.stroke();
    g.fillStyle = '#222'; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.fillRect(64 + Math.cos(a) * 48 - 2, 64 + Math.sin(a) * 48 - 2, 4, 4); }
    g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(-0.9) * 30, 64 + Math.sin(-0.9) * 30); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(0.9) * 42, 64 + Math.sin(0.9) * 42); g.stroke();
  }));
  b.mat('clock', { map: clockTex, alphaTest: 0.5, rough: 0.5, env: 'int', cast: false });

  const BZ = IZ0;                                              // back wall face
  cabRun(b, 'x', IX0, -3.6, BZ, 1, 0.62, [0.6, 0.6, 1.2, 0.6, 0.6], { skipHandles: [] });
  cabRun(b, 'z', -5.38, -3.2, IX0, 1, 0.62, [0.6, 0.6, 0.58]);
  // backsplash tiles
  b.box(L4 ? 'counter' : 'tile', (IX0 + -3.6) / 2, FL + 0.9, BZ + 0.006, -3.6 - IX0, 0.62, 0.012); b.box(L4 ? 'counter' : 'tile', IX0 + 0.006, FL + 0.9, -4.29, 0.012, 0.45, 2.18);
  if (L4) { b.box('lampGlow', -6.8, FL + 1.545, BZ + 0.2, 0.7, 0.012, 0.22); b.box('lampGlow', -3.225, FL + 1.945, BZ + 0.2, 0.68, 0.012, 0.22); }
  // sink + tap
  b.box('steel', -5.4, FL + 0.9, BZ + 0.31, 0.76, 0.012, 0.48, { r: 0.006 }); b.box('sinkDark', -5.4, FL + 0.9, BZ + 0.31, 0.64, 0.016, 0.38, { r: 0.006 });
  b.cyl('steel', -5.4, FL + 0.9, BZ + 0.06, 0.013, 0.013, 0.3, 8); b.cyl('steel', -5.4, FL + 1.17, BZ + 0.15, 0.011, 0.011, 0.2, 8, { rx: Math.PI / 2 });
  // stove + hood
  b.box('hob', -3.9, FL + 0.9, BZ + 0.31, 0.58, 0.012, 0.5, { r: 0.004 });
  for (const [dx, dz] of [[-0.14, -0.12], [0.14, -0.12], [-0.14, 0.12], [0.14, 0.12]]) b.cyl('metal', -3.9 + dx, FL + 0.912, BZ + 0.31 + dz, 0.065, 0.065, 0.01, 18);
  b.box('steel', -3.9, FL + 0.15, BZ + 0.633, 0.58, 0.6, 0.02, { r: 0.006 }); b.box('hob', -3.9, FL + 0.28, BZ + 0.645, 0.4, 0.3, 0.01); b.cyl('steel', -3.9, FL + 0.7, BZ + 0.66, 0.012, 0.012, 0.5, 8, { rz: Math.PI / 2 });
  b.box('steel', -3.9, FL + 1.75, BZ + 0.28, 0.8, 0.14, 0.55, { r: 0.012 }); b.box('steel', -3.9, FL + 1.89, BZ + 0.12, 0.28, CEIL - FL - 1.89, 0.22);
  // wall cabinets
  b.box('cab', -6.8, FL + 1.55, BZ + 0.18, 0.8, 0.75, 0.36, { r: 0.008 }); b.box('cabDoor', -6.8, FL + 1.57, BZ + 0.372, 0.76, 0.71, 0.02, { r: 0.006 });
  b.box('cab', -3.225, FL + 1.95, BZ + 0.18, 0.75, 0.55, 0.36, { r: 0.008 }); b.box('cabDoor', -3.225, FL + 1.97, BZ + 0.372, 0.71, 0.51, 0.02, { r: 0.006 });
  b.box('metal', -6.8, FL + 1.58, BZ + 0.39, 0.012, 0.12, 0.014); b.box('metal', -3.225, FL + 1.98, BZ + 0.39, 0.012, 0.12, 0.014);
  // fridge
  b.box('steel', -3.225, FL, BZ + 0.34, 0.75, 1.85, 0.68, { r: 0.03 }); b.box('gap', -3.225, FL + 1.18, BZ + 0.684, 0.7, 0.012, 0.01);
  b.box('metal', -3.52, FL + 1.28, BZ + 0.7, 0.025, 0.4, 0.03); b.box('metal', -3.52, FL + 0.72, BZ + 0.7, 0.025, 0.55, 0.03);
  b.col(-3.225, FL, BZ + 0.34, 0.75, 1.85, 0.68, 'fridge');
  // a few things on the counters
  b.cyl('bowl', -6.85, FL + 0.9, BZ + 0.2, 0.06, 0.05, 0.14, 12); b.box('metal', -6.2, FL + 0.9, BZ + 0.16, 0.2, 0.26, 0.14, { r: 0.02 }); b.cyl('steel', -4.6, FL + 0.9, BZ + 0.2, 0.09, 0.09, 0.14, 14);
  b.cyl('steel', IX0 + 0.3, FL + 0.9, -3.5, 0.09, 0.09, 0.16, 14); b.box('cabDoor', IX0 + 0.28, FL + 0.9, -4.5, 0.14, 0.2, 0.22, { r: 0.01 });
  // table, chairs, runner, fruit bowl
  const TX = -1.0, TZ = -4.0;
  if (S.models.has('dining_table') && S.models.has('painted_wooden_chair_01')) {
    b.model('dining_table', TX, FL, TZ, 0, { scale: [0.56, 0.85, 0.56], tag: 'table', colH: 0.76 });
    b.model('painted_wooden_chair_01', TX, FL, TZ - 0.78, 0, { tag: 'chair' }); b.model('painted_wooden_chair_01', TX, FL, TZ + 0.78, Math.PI, { tag: 'chair' });
  } else {
    b.box('oak', TX, FL + 0.72, TZ, 1.2, 0.04, 0.8, { r: 0.012 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('oakDark', TX + sx * 0.54, FL, TZ + sz * 0.34, 0.06, 0.72, 0.06);
    b.col(TX, FL, TZ, 1.2, 0.76, 0.8, 'table'); b.box('seat', TX + 0.1, FL + 0.762, TZ, 0.9, 0.006, 0.28);
    chair(b, TX, FL, TZ - 0.85, 0); chair(b, TX, FL, TZ + 0.85, Math.PI);
  }
  b.cyl('bowl', TX - 0.3, FL + 0.77, TZ + 0.12, 0.07, 0.15, 0.08, 20);
  const fc = [0xc62828, 0xe8731a, 0xd9402b, 0xf0b400, 0xe8731a, 0x9ccc3c];
  for (let i = 0; i < 6; i++) { const a = i * 1.1; b.sph('fruit', TX - 0.3 + Math.cos(a) * 0.06 * (i > 3 ? 0.3 : 1), FL + 0.84 + (i > 3 ? 0.05 : 0), TZ + 0.12 + Math.sin(a) * 0.06 * (i > 3 ? 0.3 : 1), 0.042, { color: fc[i], ws: 10, hs: 8 }); }
  b.box('fruit', TX - 0.2, FL + 0.766, TZ - 0.15, 0.2, 0.04, 0.05, { color: 0xf2c200, ry: 0.5, r: 0.018 });
  b.box('seat', -5.0, FL, -4.7, 1.5, 0.014, 0.6);
  // bin + clock
  b.cyl('steel', IX0 + 0.35, FL, -3.02, 0.17, 0.15, 0.6, 16); b.colCyl(IX0 + 0.35, FL, -3.02, 0.18, 0.6, 'bin');
  b.quad('clock', VX - 0.07, FL + 1.85, -4.0, 0.36, 0.36, { ry: -Math.PI / 2, uvRect: [0, 0, 1, 1] });
  ceilingLight(b, -3.2, -4.1, 16, 11); ceilingLight(b, 0.6, -4.1, 14, 10);
  if (L) { pendant(b, TX - 0.35, TZ, 0.95, 0.17); pendant(b, TX + 0.35, TZ, 0.95, 0.17); }
  b.finish();
  return {
    group: b.group, colliders: b.colliders, obstacles: b.obstacles, walls: b.walls,
    slots: { fridge: { pos: V3(-3.225, FL, -4.62), rotY: Math.PI, size: [0.8, 0.8] } },       // faces the fridge door (z = -4.62 is 0.7 m in front of it)
    lights: b.lights || [],
    photoSpots: [PS(VX - 0.06, -5.1, -1, 0, 'kitchen1', 1.2, 1.1), PS(-3.7, HZ - 0.06, 0, -1, 'kitchen1', 3.0, 1.1)],
    rooms: [{ id: 'kitchen1', name: 'מטבח', box: new THREE.Box3(V3(IX0, FL - 0.1, IZ0), V3(VX - 0.06, CEIL, HZ - 0.06)) }],
    navPoints: [order(60, 0.3, FL, -2.6), order(61, -2.5, FL, -2.6), order(62, -4.5, FL, -3.4), order(63, -2.5, FL, -2.6), order(64, 0.3, FL, -2.6)],
    dispose() { b.dispose(); },
  };
}

// ================================================================== MODULE: bedroom1
function modBedroom(S) {
  const b = new Builder(S, 'bedroom1'), rnd = rng32(71);
  stdMats(b);
  b.mat('books', { color: 0xffffff, vcol: true, rough: 0.7, env: 'int' });
  b.mat('bedding', { tex: 'fabric_pattern_07', noMap: true, tile: [0.5, 0.5], color: 0x9db8d8, rough: 1, env: 'int', normal: 1.5 });
  b.mat('blanket', { tex: 'fabric_pattern_07', noMap: true, tile: [0.4, 0.4], color: 0x3f6ea6, rough: 1, env: 'int', normal: 1.5 });
  b.mat('pillow', { tex: 'fabric_pattern_07', noMap: true, tile: [0.4, 0.4], color: 0xf1efe9, rough: 1, env: 'int', normal: 1.0 });
  b.mat('rugRound', { tex: 'fabric_pattern_07', noMap: true, tile: [0.5, 0.5], color: 0x5f9a7a, rough: 1, env: 'int', normal: 2, cast: false });
  b.mat('seat', { tex: 'fabric_pattern_07', noMap: true, tile: [0.5, 0.5], color: 0x3f6ea6, rough: 1, env: 'int' });
  b.mat('gold', { color: 0xd6b13a, metal: 1, rough: 0.3, env: 'int', envK: 0.8 });
  b.mat('shade', { color: 0xf1e2c4, emissive: 0xffd49a, ei: 1.0, rough: 0.9, side: THREE.DoubleSide });
  b.mat('wardrobe', { tex: 'oak_veneer_01', tile: [1.2, 1.2], color: 0xf0e4d2, env: 'int' });
  b.mat('gap', { color: 0x262626, rough: 0.9, env: 'int' });

  // bed (head against the east wall, side against the back wall)
  b.push(6.2, FL, -5.5, 0);
  b.box('oak', 0, 0.0, 0, 2.0, 0.36, 1.0, { r: 0.02 }); b.box('oakDark', 1.01, 0.0, 0, 0.06, 0.95, 1.04, { r: 0.015 }); b.box('oakDark', -1.005, 0.0, 0, 0.05, 0.55, 1.04, { r: 0.015 });
  b.box('bedding', 0.0, 0.34, 0, 1.88, 0.2, 0.92, { r: 0.07 });
  b.box('pillow', 0.7, 0.54, 0.0, 0.42, 0.13, 0.62, { r: 0.06, rz: 0.05 });
  b.box('blanket', -0.2, 0.5, 0, 1.25, 0.075, 0.96, { r: 0.035 }); b.box('blanket', -0.82, 0.38, 0, 0.1, 0.19, 0.96, { r: 0.04 });
  b.col(0, 0, 0, 2.0, 0.62, 1.0, 'bed');
  b.pop();
  // bedside table + lamp
  const nsH = S.models.has('painted_wooden_nightstand') ? 0.56 : 0.5;
  if (S.models.has('painted_wooden_nightstand')) b.model('painted_wooden_nightstand', 6.95, FL, -4.62, -Math.PI / 2, { scale: 0.9, tag: 'nightstand' });
  else { b.box('oak', 6.95, FL, -4.62, 0.5, 0.5, 0.46, { r: 0.012 }); b.box('oakDark', 6.7, FL + 0.28, -4.62, 0.012, 0.16, 0.38); b.col(6.95, FL, -4.62, 0.5, 0.5, 0.46, 'nightstand'); }
  b.cyl('metal', 6.95, FL + nsH, -4.62, 0.07, 0.07, 0.02, 12); b.cyl('metal', 6.95, FL + nsH, -4.62, 0.012, 0.012, 0.22, 8); b.cyl('shade', 6.95, FL + nsH + 0.2, -4.62, 0.09, 0.13, 0.16, 16);
  // wardrobe
  b.box('wardrobe', 3.06, FL, -5.7, 1.2, 2.15, 0.6, { r: 0.012 });
  for (const dx of [-0.3, 0.3]) b.box('oakDark', 3.06 + dx, FL + 0.1, -5.396, 0.57, 1.95, 0.014, { r: 0.006 });
  b.box('gap', 3.06, FL + 0.1, -5.399, 0.012, 1.95, 0.012); for (const dx of [-0.05, 0.05]) b.box('metal', 3.06 + dx, FL + 1.0, -5.388, 0.014, 0.18, 0.016);
  b.col(3.06, FL, -5.7, 1.2, 2.15, 0.6, 'wardrobe');
  // desk + chair
  if (S.models.has('SchoolDesk_01') && S.models.has('SchoolChair_01')) {
    b.model('SchoolDesk_01', 2.72, FL, -3.9, Math.PI / 2, { scale: 0.86, tag: 'desk' }); b.model('SchoolChair_01', 3.45, FL, -3.9, -Math.PI / 2, { tag: 'chair' });
    b.model('desk_lamp_arm_01', 2.6, FL + 0.757, -3.72, 0.4, { scale: 0.42 });
    b.box('books', 2.7, FL + 0.757, -4.03, 0.2, 0.04, 0.28, { color: 0x2d5f8a, ry: 0.15 }); b.box('books', 2.7, FL + 0.797, -4.03, 0.18, 0.03, 0.25, { color: 0xb23a3a, ry: -0.1 });
    b.cyl('gold', 2.86, FL + 0.757, -3.82, 0.035, 0.045, 0.018, 12); b.cyl('gold', 2.86, FL + 0.775, -3.82, 0.009, 0.009, 0.06, 8); b.cyl('gold', 2.86, FL + 0.835, -3.82, 0.036, 0.011, 0.06, 12);
  } else {
    b.box('oak', 2.76, FL + 0.72, -3.9, 0.6, 0.04, 1.2, { r: 0.01 });
    for (const sz of [-1, 1]) b.box('oak', 2.76, FL, -3.9 + sz * 0.57, 0.56, 0.72, 0.04); b.box('oak', 2.5, FL + 0.2, -3.9, 0.03, 0.5, 1.1);
    b.col(2.76, FL, -3.9, 0.6, 0.76, 1.2, 'desk'); chair(b, 3.5, FL, -3.95, -Math.PI / 2, 'seat');
    b.box('books', 2.7, FL + 0.76, -4.3, 0.2, 0.04, 0.28, { color: 0x2d5f8a, ry: 0.15 }); b.box('books', 2.7, FL + 0.8, -4.3, 0.18, 0.03, 0.25, { color: 0xb23a3a, ry: -0.1 });
    b.cyl('gold', 2.9, FL + 0.76, -4.55, 0.04, 0.05, 0.02, 12); b.cyl('gold', 2.9, FL + 0.78, -4.55, 0.01, 0.01, 0.07, 8); b.cyl('gold', 2.9, FL + 0.85, -4.55, 0.04, 0.012, 0.07, 12);
  }
  // posters, rug, ball
  poster(b, 0, VX + 0.06, FL + 1.65, -3.9, Math.PI / 2, 0.68, 1.0); poster(b, 1, IX1, FL + 1.5, -5.6, -Math.PI / 2, 0.68, 1.0); poster(b, 2, 5.9, FL + 1.55, HZ - 0.06, Math.PI, 0.68, 1.0);
  b.cyl('rugRound', 4.7, FL, -3.9, 1.0, 1.0, 0.014, 40);
  const ball = makeBall(S, b, 5.5, FL + 0.11, -4.4); b.group.add(ball);
  ceilingLight(b, 4.8, -4.0, 14, 10);
  b.finish();
  return {
    group: b.group, colliders: b.colliders, obstacles: b.obstacles, walls: b.walls, slots: {},
    lights: b.lights || [],
    photoSpots: [PS(6.1, IZ0, 0, 1, 'bedroom1', 1.4, 0.9), PS(IX1, -2.85, -1, 0, 'bedroom1', 1.0, 1.1)],
    rooms: [{ id: 'bedroom1', name: 'החדר של עידו', box: new THREE.Box3(V3(VX + 0.06, FL - 0.1, IZ0), V3(IX1, CEIL, HZ - 0.06)) }],
    navPoints: [order(70, 4.2, FL, -2.6), order(71, 4.7, FL, -3.7), order(72, 4.2, FL, -2.6)],
    dispose() { b.dispose(); },
  };
}


// ================================================================== MODULE: storage1 (stage 3: the old bedroom becomes a storage / guest room)
function modStorage(S) {
  const b = new Builder(S, 'storage1'), rnd = rng32(91);
  stdMats(b);
  b.mat('cardboard', { color: 0xb88f5a, rough: 0.9, env: 'int' });
  b.mat('tape', { color: 0xe6d6ac, rough: 0.6, env: 'int' });
  b.mat('rugS', { tex: 'fabric_pattern_07', noMap: true, tile: [0.5, 0.5], color: 0x7d8a99, rough: 1, env: 'int', normal: 2, cast: false });
  b.mat('lampShade', { color: 0xf1e2c4, emissive: 0xffd49a, ei: 1.1, rough: 0.9, side: THREE.DoubleSide });
  b.mat('books', { color: 0xffffff, vcol: true, rough: 0.7, env: 'int' });
  noCast(b, 'cardboard', 'tape', 'rugS', 'lampShade', 'books', 'oak', 'oakDark', 'frame', 'pot', 'soil', 'leaves', 'leafcore', 'posters', 'metal', 'lampGlow');
  // sofa bed along the back wall, rug in front of it, a bookshelf on the west wall
  b.box('rugS', 4.0, FL, -4.55, 2.6, 0.014, 1.9, { r: 0.004 });
  if (S.models.has('sofa_02')) { b.model('sofa_02', 4.0, FL, -5.4, 0, { fit: [2.0, 0.95], cast: false }); b.col(4.0, FL, -5.4, 2.0, 0.85, 0.95, 'sofa'); } else sofa(b, 4.0, FL, -5.4, 0, 2.0);
  if (S.models.has('wooden_bookshelf_worn')) b.model('wooden_bookshelf_worn', 2.72, FL, -4.2, Math.PI / 2, { fit: [1.0, 0.4], tag: 'shelf', cast: false });
  else shelfUnit(b, 2.7, FL, -4.2, Math.PI / 2, 1.0, 1.8, 0.35, 4, rnd);
  // cardboard boxes (low: they must stay under the photo area and the window sill)
  const box = (x, z, w, h, d, ry, y0 = FL) => { b.box('cardboard', x, y0, z, w, h, d, { ry, r: 0.01 }); b.box('tape', x, y0 + h - 0.006, z, 0.06, 0.008, d * 0.98, { ry }); };
  box(6.7, -5.5, 0.7, 0.45, 0.5, 0.1); box(6.68, -5.5, 0.55, 0.38, 0.42, -0.15, FL + 0.45); b.col(6.7, FL, -5.5, 0.72, 0.83, 0.55, 'box');
  box(5.95, -5.65, 0.5, 0.4, 0.4, 0.2); b.col(5.95, FL, -5.65, 0.52, 0.4, 0.42, 'box');
  box(6.8, -3.6, 0.55, 0.42, 0.45, -0.1); b.col(6.8, FL, -3.6, 0.57, 0.42, 0.47, 'box');
  box(6.4, -4.5, 0.45, 0.3, 0.35, 0.5); b.col(6.4, FL, -4.5, 0.47, 0.3, 0.37, 'box');
  // a small side lamp on a stool next to the sofa
  if (S.models.has('WoodenTable_02')) b.model('WoodenTable_02', 5.35, FL, -5.55, 0.4, { scale: 0.9, tag: 'sidetable', cast: false });
  b.cyl('metal', 5.35, FL + 0.5, -5.55, 0.07, 0.07, 0.02, 12); b.cyl('metal', 5.35, FL + 0.5, -5.55, 0.012, 0.012, 0.22, 8); b.cyl('lampShade', 5.35, FL + 0.7, -5.55, 0.09, 0.13, 0.16, 16);
  ceilingLight(b, 4.8, -4.0, 14, 10);
  b.finish();
  return {
    group: b.group, colliders: b.colliders, obstacles: b.obstacles, walls: b.walls, slots: {},
    lights: b.lights || [],
    photoSpots: [PS(6.1, IZ0, 0, 1, 'storage1', 1.4, 0.9), PS(IX1, -2.85, -1, 0, 'storage1', 1.0, 1.1)],
    rooms: [{ id: 'storage1', name: 'חדר אחסון', box: new THREE.Box3(V3(VX + 0.06, FL - 0.1, IZ0), V3(IX1, CEIL, HZ - 0.06)) }],
    navPoints: [order(70, 3.6, FL, -2.6), order(71, 4.5, FL, -3.9), order(72, 3.6, FL, -2.6)],
    dispose() { b.dispose(); },
  };
}

// ================================================================== MODULE: yard1 (back yard: pull-up slot, bench, flower beds, small goal)
function modYard(S) {
  const b = new Builder(S, 'yard1'), rnd = rng32(81);
  b.mat('wood', { tex: 'brown_planks_03', tile: [1.0, 1.0], color: 0xbfae98, env: 'ext' });
  b.mat('soil', { color: 0x3a2a1f, rough: 1 });
  b.mat('stem', { color: 0x3f7a2c, rough: 0.8 });
  b.mat('flower', { color: 0xffffff, vcol: true, rough: 0.6 });
  b.mat('leaves', { map: S.leafTex, color: 0xd0e8a0, alphaTest: 0.45, side: THREE.DoubleSide, rough: 0.9 });
  b.mat('leafcore', { color: 0x244018, rough: 1 });
  b.mat('white', { color: 0xf2f2ee, rough: 0.45, metal: 0.2 });
  b.mat('net', { color: 0xffffff, transparent: true, opacity: 0.5, rough: 1, side: THREE.DoubleSide, cast: false });
  b.mat('stone', { tex: 'concrete_pavers_02', tile: [1.5, 1.5], color: 0xd6cfc4, cast: false });
  const bed = (cx, cz, w, d, cols) => {
    b.box('wood', cx, 0, cz - d / 2 + 0.03, w, 0.38, 0.06); b.box('wood', cx, 0, cz + d / 2 - 0.03, w, 0.38, 0.06); b.box('wood', cx - w / 2 + 0.03, 0, cz, 0.06, 0.38, d); b.box('wood', cx + w / 2 - 0.03, 0, cz, 0.06, 0.38, d);
    b.box('soil', cx, 0.05, cz, w - 0.1, 0.3, d - 0.1);
    for (let i = 0; i < Math.floor(w * d * 14); i++) {
      const fx = cx + (rnd() - 0.5) * (w - 0.3), fz = cz + (rnd() - 0.5) * (d - 0.25), h = 0.25 + rnd() * 0.3;
      b.cyl('stem', fx, 0.36, fz, 0.006, 0.008, h, 5);
      b.sph('flower', fx, 0.36 + h, fz, 0.035 + rnd() * 0.02, { color: cols[Math.floor(rnd() * cols.length)], ws: 8, hs: 6 });
    }
    for (let i = 0; i < 5; i++) b.add('leaves', new THREE.IcosahedronGeometry(1, 1), { m: new THREE.Matrix4().makeTranslation(cx + (rnd() - 0.5) * (w - 0.4), 0.5, cz + (rnd() - 0.5) * (d - 0.3)).multiply(new THREE.Matrix4().makeScale(0.18, 0.12, 0.18)), uv: 'keep', uvScale: [2, 2] });
    b.col(cx, 0, cz, w, 0.38, d, 'flowerbed');
  };
  bed(-4.0, -7.2, 3.6, 0.8, [0xe83a5f, 0xf6c445, 0xffffff, 0xb06be8, 0xf08a3a]);
  bed(4.6, -7.2, 3.0, 0.8, [0xf6c445, 0xe83a5f, 0x6ba6f0, 0xffffff]);
  bed(-17.8, -3.0, 0.8, 3.6, [0xf08a3a, 0xf6c445, 0xe83a5f]);
  // garden bench
  b.push(-9.5, 0, -8.6, 0);
  for (const sz of [-0.15, 0, 0.15]) b.box('wood', 0, 0.45, sz, 1.6, 0.035, 0.12, { r: 0.006 });
  for (const sy of [0.65, 0.78]) b.box('wood', 0, sy, -0.2, 1.6, 0.1, 0.03, { r: 0.006 });
  for (const sx of [-0.7, 0.7]) { b.box('wood', sx, 0, -0.15, 0.07, 0.9, 0.06); b.box('wood', sx, 0, 0.15, 0.07, 0.45, 0.06); b.box('wood', sx, 0.3, 0, 0.07, 0.04, 0.4); }
  b.col(0, 0, 0, 1.7, 0.9, 0.55, 'bench');
  b.pop();
  // stepping stones towards the pull-up spot
  for (let i = 0; i < 6; i++) b.box('stone', -1.0 - i * 0.55, 0, -9.2 - i * 0.6, 0.45, 0.025, 0.4, { ry: 0.3 * i, r: 0.01 });
  // small football goal (white frame + net) in the back-right corner
  b.push(10.5, 0, -15.5, 0.3);
  for (const sx of [-1.5, 1.5]) { b.cyl('white', sx, 0, 0, 0.05, 0.05, 1.8, 10); b.cyl('white', sx, 0, -1.0, 0.04, 0.04, 1.2, 8); }
  b.cyl('white', 0, 1.8 - 1.5, 0, 0.05, 0.05, 3.0, 10, { rz: Math.PI / 2 }); b.cyl('white', 0, 1.2 - 1.5 + 0.3, -1.0, 0.04, 0.04, 3.0, 8, { rz: Math.PI / 2 });
  b.box('net', 0, 0, -1.0, 3.0, 1.25, 0.01); b.box('net', -1.5, 0, -0.5, 0.01, 1.5, 1.0); b.box('net', 1.5, 0, -0.5, 0.01, 1.5, 1.0); b.box('net', 0, 1.2, -0.5, 3.0, 0.01, 1.0);
  b.col(-1.5, 0, 0, 0.1, 1.8, 0.1, 'goal'); b.col(1.5, 0, 0, 0.1, 1.8, 0.1, 'goal'); b.col(0, 0, -1.0, 3.0, 1.2, 0.08, 'goal');
  b.pop();
  b.finish();
  const slots = { pullup: { pos: V3(-4.0, 0, -13.5), rotY: 0, size: [2.0, 2.0] } };
  return {
    group: b.group, colliders: b.colliders, obstacles: b.obstacles, walls: b.walls, slots,
    rooms: [
      { id: 'yard1', name: 'החצר האחורית', box: new THREE.Box3(V3(-LOT, -1, -LOT), V3(LOT, 8, EZ0)) },
      { id: 'yardE', name: 'החצר', box: new THREE.Box3(V3(EX1, -1, EZ0), V3(LOT, 8, EZ1)) },
      { id: 'yardW', name: 'החצר', box: new THREE.Box3(V3(-LOT, -1, EZ0), V3(EX0, 8, EZ1)) },
    ],
    navPoints: [order(80, 9.5, 0, 6.5), order(81, 9.5, 0, -1.5), order(82, 9.5, 0, -9.0), order(83, -4.0, 0, -11.5), order(84, -4.0, 0, -12.5)],
    dispose() { b.dispose(); },
  };
}


// ================================================================== stage 2: gym wing
// machine footprints in the slot frame [x0, x1, z0, z1] (+z = the way the user faces): the larger of the spec size and the real machines
const GYM_RECT = {
  bench: [-1.1, 1.1, -0.9, 0.8], squat: [-0.7, 0.7, -1.15, 0.8], pecdeck: [-0.75, 0.75, -0.95, 0.8], row: [-0.45, 0.45, -1.15, 1.15],
  curl: [-0.7, 0.7, -1.03, 0.7], upright: [-0.7, 0.7, -1.03, 0.7], lateral: [-0.7, 0.7, -1.15, 0.8], lunge: [-0.7, 0.7, -1.15, 0.9],
  calf: [-0.5, 0.5, -0.5, 0.5], step: [-0.6, 0.6, -0.7, 0.8], treadmill: [-0.4, 0.4, -0.95, 0.97], bike: [-0.45, 0.45, -0.8, 0.8], jacks: [-0.8, 0.8, -0.8, 0.8],
};
const GYM_SIZE = { bench: [2.2, 1.6], squat: [1.4, 1.6], pecdeck: [1.5, 1.6], row: [0.9, 2.3], curl: [1.4, 1.4], upright: [1.4, 1.4], lateral: [1.4, 1.6], lunge: [1.4, 1.8], calf: [1.0, 1.0], step: [1.2, 1.4], treadmill: [0.8, 1.9], bike: [0.7, 1.4], jacks: [1.6, 1.6] };
// [x, z, facing dir 0:+z 1:+x 2:-z 3:-x]  (found with an annealer: footprints >= 0.86 m from walls and each other, 1.5 m clear in front)
const GYM_POS = {
  bench: [-15.30, -5.99, 3], squat: [-13.50, -0.84, 3], pecdeck: [-12.55, -6.04, 1], row: [-13.09, 3.64, 1], curl: [-15.15, -3.25, 3], upright: [-13.73, 1.47, 3],
  lateral: [-9.52, -5.59, 2], lunge: [-16.00, 2.99, 2], calf: [-10.84, -0.58, 2], step: [-9.43, -2.85, 0], treadmill: [-10.45, 2.11, 0], bike: [-16.28, -0.23, 0], jacks: [-12.40, -3.35, 1],
};
const DIR_ROT = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

// small grid router (A* + string pulling) so the nav chain walks around the machines' footprints
function planRoute(blocked, bounds, a, c, step = 0.25) {
  const nx = Math.ceil((bounds.x1 - bounds.x0) / step), nz = Math.ceil((bounds.z1 - bounds.z0) / step);
  const cell = (x, z) => [Math.max(0, Math.min(nx - 1, Math.round((x - bounds.x0) / step))), Math.max(0, Math.min(nz - 1, Math.round((z - bounds.z0) / step)))];
  const pos = (i, j) => [bounds.x0 + i * step, bounds.z0 + j * step];
  const free = new Uint8Array(nx * nz); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const [x, z] = pos(i, j); free[i * nz + j] = blocked(x, z) ? 0 : 1; }
  const [si, sj] = cell(a[0], a[1]), [gi, gj] = cell(c[0], c[1]);
  const g = new Float32Array(nx * nz).fill(1e9), from = new Int32Array(nx * nz).fill(-1), open = [[0, si * nz + sj]]; g[si * nz + sj] = 0;
  const h = (i, j) => Math.hypot(i - gi, j - gj);
  let found = false;
  while (open.length) {
    open.sort((p, q) => q[0] - p[0]); const [, cur] = open.pop(); const ci = Math.floor(cur / nz), cj = cur % nz;
    if (ci === gi && cj === gj) { found = true; break; }
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue; const ni = ci + di, nj = cj + dj; if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
      const k = ni * nz + nj; if (!free[k] && !(ni === gi && nj === gj) && !(ni === si && nj === sj)) continue;
      const ng = g[cur] + Math.hypot(di, dj); if (ng < g[k]) { g[k] = ng; from[k] = cur; open.push([ng + h(ni, nj), k]); }
    }
  }
  if (!found) return null;
  const path = []; for (let k = gi * nz + gj; k >= 0; k = from[k]) { const [x, z] = pos(Math.floor(k / nz), k % nz); path.unshift([x, z]); }
  path[0] = a; path[path.length - 1] = c;
  const clear = (p, q) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(d / 0.1)); for (let t = 0; t <= n; t++) if (blocked(p[0] + (q[0] - p[0]) * t / n, p[1] + (q[1] - p[1]) * t / n)) return false; return true; };
  const out = [path[0]]; let i = 0;
  while (i < path.length - 1) { let j = path.length - 1; while (j > i + 1 && !clear(path[i], path[j])) j--; out.push(path[j]); i = j; }
  return out;
}

// ================================================================== MODULE: gym2 (the gym wing west of the living room)
function modGym(S, o2 = {}) {
  const PRO = !!o2.pro;                                     // stage 6: the professional gym (skylights, full-height mirror wall, 2 dumbbell racks, turf strip + sled, speakers)
  const AE = !!o2.aero;                                     // stage 4: the aerobic room (sports wing) is built onto the south side; cardio machines move into it
  const AX0 = -17.6, AX1 = -9.6, AZ0 = GZ1 + 0.2, AZ1 = GZ1 + 6.2, DOOR_N = [-11.2, -10.0], DOOR_W = [AZ1 - 1.8, AZ1 - 0.6];
  const b = new Builder(S, PRO ? 'gym6' : AE ? 'gym4' : 'gym2'), r = new Builder(S, 'roof');
  stdMats(b);
  if (AE) { b.mat('aeroCol', { color: 0xffffff, vcol: true, rough: 0.7, cast: false, env: 'int' }); b.mat('fAero', { tex: 'rubberized_track', noMap: true, tile: [2.2, 2.2], color: 0x2c2d31, env: 'int', cast: false, normal: 1.8, rough: 0.78 }); }
  b.mat('plasterExt', { tex: 'painted_plaster_wall', tile: 2.4, color: 0xf0e2c6 });
  b.mat('plinth', { tex: 'brushed_concrete_03', tile: 1.6, color: 0xc7c0b5 });
  b.mat('wallGym', { tex: 'painted_plaster_wall', noMap: true, tile: 2.4, color: 0xe1e5e9, env: 'int', normal: 0.6, noRough: true, rough: 0.93 });
  b.mat('glass', { color: 0xcfe2ee, rough: 0.05, transparent: true, opacity: 0.16, cast: false });
  b.mat('fRubber', { tex: 'rubber_tiles', noMap: true, tile: [1.6, 1.6], color: 0x3b3c3f, env: 'int', normal: 1.0, noRough: true, rough: 0.82 });
  b.mat('gymPanel', { tex: 'rubber_tiles', noMap: true, tile: [0.8, 0.8], color: 0x2a2d33, env: 'int', normal: 0.6 });
  b.mat('gymStripe', { color: 0xff7a1a, rough: 0.6, env: 'int' });
  b.mat('gymPosters', { map: S.gymPosterTex, rough: 0.5, env: 'int', cast: false });
  b.mat('towel', { tex: 'fabric_pattern_07', noMap: true, tile: [0.5, 0.5], color: 0xeceae2, env: 'int' });
  b.mat('white', { color: 0xf2f2ee, rough: 0.45, env: 'int' });
  b.mat('waterBlue', { color: 0x7ec4f0, transparent: true, opacity: 0.55, rough: 0.1, cast: false, env: 'int' });
  b.mat('plate', { color: 0x1c1d20, metal: 0.4, rough: 0.55, env: 'int' });
  b.mat('ballTeal', { color: 0x1fa3a0, rough: 0.5, env: 'int' });
  b.mat('ballOrange', { color: 0xe8731a, rough: 0.5, env: 'int' });
  b.mat('fanBlade', { color: 0x2d3036, metal: 0.5, rough: 0.5, env: 'int' });
  r.mats.plasterExt = b.mats.plasterExt;
  r.mat('ceiling', { tex: 'white_plaster_02', noMap: true, tile: [3, 3], color: 0x6b6a68, env: 'int', normal: 0.4, noRough: true, rough: 0.95 });
  r.mat('roofFlat', { tex: 'brushed_concrete_03', tile: 2.2, color: 0x6b6a68 });
  r.mat('plinth', { tex: 'brushed_concrete_03', tile: 1.6, color: 0xc7c0b5 });
  let skyMat = null;
  if (PRO) { skyMat = r.mat('skyGlow', { color: 0xcfe3ff, emissive: 0xcfe3ff, ei: 1.6, cast: false }); b.mat('turfIn', { tex: 'leafy_grass', tile: [1.2, 1.2], color: 0x5aa844, rough: 1, env: 'int', cast: false, normal: 0.8 }); }

  const GW = (a, c) => ({ a, b: c, y0: FL + 0.8, y1: FL + 2.35, kind: 'window' });
  const wins = [GW(-16.6, -14.2), GW(-13.4, -11.0), GW(-10.2, -8.2)];
  const runs = [
    { axis: 'x', c: GZ0 - 0.1, s0: GX0 - 0.1, s1: EX0 + 0.1, y0: 0, y1: WTOP, t: 0.2, ext: -1, openings: wins,
      skins: [{ off: -0.05, th: 0.1, mat: 'plasterExt', y0: 0 }, { off: 0.05, th: 0.1, mat: 'wallGym', y0: FL, skirt: true }] },
    AE ? { axis: 'x', c: GZ1 + 0.1, s0: GX0 - 0.1, s1: EX0 + 0.1, y0: 0, y1: WTOP, t: 0.2, ext: 1, openings: [{ a: DOOR_N[0], b: DOOR_N[1], y0: FL, y1: FL + DOORH, kind: 'door' }],
      skins: [{ off: 0.05, th: 0.1, mat: 'plasterExt', y0: 0, s0: AX1 }, { off: 0.05, th: 0.1, mat: 'wallGym', y0: FL, s1: AX1, skirt: true }, { off: -0.05, th: 0.1, mat: 'wallGym', y0: FL, skirt: true }] }
    : { axis: 'x', c: GZ1 + 0.1, s0: GX0 - 0.1, s1: EX0 + 0.1, y0: 0, y1: WTOP, t: 0.2, ext: 1, openings: wins,
      skins: [{ off: 0.05, th: 0.1, mat: 'plasterExt', y0: 0 }, { off: -0.05, th: 0.1, mat: 'wallGym', y0: FL, skirt: true }] },
    { axis: 'z', c: GX0 - 0.1, s0: GZ0 - 0.2, s1: GZ1 + 0.2, y0: 0, y1: WTOP, t: 0.2, ext: -1, openings: [],
      skins: [{ off: -0.05, th: 0.1, mat: 'plasterExt', y0: 0 }, { off: 0.05, th: 0.1, mat: 'wallGym', y0: FL, s0: GZ0, s1: GZ1, skirt: true }] },
    { axis: 'z', c: EX0 + 0.1, s0: GZ0 - 0.2, s1: EZ0, y0: 0, y1: WTOP, t: 0.2, ext: 1, openings: [],
      skins: [{ off: 0.05, th: 0.1, mat: 'plasterExt', y0: 0 }, { off: -0.05, th: 0.1, mat: 'wallGym', y0: FL, s0: GZ0, s1: EZ0, skirt: true }] },
    { axis: 'z', c: EX0 + 0.1, s0: EZ1, s1: GZ1 + 0.2, y0: 0, y1: WTOP, t: 0.2, ext: 1, openings: [],
      skins: [{ off: 0.05, th: 0.1, mat: 'plasterExt', y0: 0 }, { off: -0.05, th: 0.1, mat: 'wallGym', y0: FL, s0: EZ1, s1: GZ1, skirt: true }] },
  ];
  for (const run of runs) { wallRun(b, run); for (const op of run.openings) openingTrim(b, run, op); }
  // exterior plinth band + downpipes
  const PB = 0.04, PH = 0.5, WX = (GX0 + EX0) / 2;
  b.box('plinth', WX - 0.1, 0, GZ0 - 0.2 - PB / 2, EX0 - GX0 + 0.3, PH, PB);
  if (!AE) b.box('plinth', WX - 0.1, 0, GZ1 + 0.2 + PB / 2, EX0 - GX0 + 0.3, PH, PB); else b.box('plinth', (AX1 + 0.2 + EX0 + 0.1) / 2, 0, GZ1 + 0.2 + PB / 2, EX0 - AX1 - 0.1, PH, PB);
  b.box('plinth', GX0 - 0.2 - PB / 2, 0, -1.5, PB, PH, 13.4);
  for (const [x, z] of [[GX0 - 0.15, GZ0 - 0.25], [GX0 - 0.15, AE ? AZ1 + 0.25 : GZ1 + 0.25]]) b.cyl('metal', x, 0, z, 0.04, 0.04, WTOP + 0.1, 8);
  const mirrors = [];
  if (AE) {
    // ---- sports wing (aerobic room): the west wall is a floor-to-ceiling window wall with a glass door, the others are plain walls
    const WZ0 = GZ1 + 0.2, WZ1 = AZ1 + 0.2, wc = (WZ0 + WZ1) / 2;
    wallRun(b, { axis: 'z', c: GX0 - 0.1, s0: WZ0, s1: WZ1, y0: 0, y1: WTOP, t: 0.2, ext: -1, openings: [{ a: DOOR_W[0], b: DOOR_W[1], y0: FL, y1: FL + DOORH, kind: 'door' }], skins: [] });
    const swin = { a: -12.4, b: -10.4, y0: FL + 0.95, y1: FL + 2.35, kind: 'window' };
    const srun = { axis: 'x', c: AZ1 + 0.1, s0: GX0 - 0.1, s1: AX1 + 0.2, y0: 0, y1: WTOP, t: 0.2, ext: 1, openings: [swin],
      skins: [{ off: 0.05, th: 0.1, mat: 'plasterExt', y0: 0 }, { off: -0.05, th: 0.1, mat: 'wallGym', y0: FL, skirt: true }] };
    wallRun(b, srun); openingTrim(b, srun, swin);
    wallRun(b, { axis: 'z', c: AX1 + 0.1, s0: WZ0, s1: WZ1, y0: 0, y1: WTOP, t: 0.2, ext: 1, openings: [],
      skins: [{ off: 0.05, th: 0.1, mat: 'plasterExt', y0: 0 }, { off: -0.05, th: 0.1, mat: 'wallGym', y0: FL, skirt: true }] });
    // window wall: header band, kick plate, mullions every 1 m, a transom, big glass panes (the door gap stays open)
    const GXc = GX0 - 0.1, GH = CEIL - 0.1;
    b.box('plasterExt', GXc, CEIL - 0.1, wc, 0.2, WTOP - CEIL + 0.1, WZ1 - WZ0);
    const segs = [[WZ0, DOOR_W[0]], [DOOR_W[1], WZ1]];
    for (const [za, zb] of segs) {
      b.box('frameBlack', GXc, FL, (za + zb) / 2, 0.1, 0.16, zb - za); b.box('frameBlack', GXc, FL + 2.0, (za + zb) / 2, 0.08, 0.05, zb - za); b.box('frameBlack', GXc, GH - 0.05, (za + zb) / 2, 0.1, 0.05, zb - za);
      b.box('glass', GXc, FL + 0.16, (za + zb) / 2, 0.012, GH - FL - 0.21, zb - za);
      const n = Math.max(1, Math.round((zb - za) / 1.0));
      for (let i = 0; i <= n; i++) b.box('frameBlack', GXc, FL, za + (zb - za) * i / n, 0.1, GH - FL, 0.06);
    }
    b.box('frameBlack', GXc, FL + DOORH, (DOOR_W[0] + DOOR_W[1]) / 2, 0.1, GH - FL - DOORH, DOOR_W[1] - DOOR_W[0]);        // head over the glass door
    b.box('glass', GXc, FL + DOORH + 0.04, (DOOR_W[0] + DOOR_W[1]) / 2, 0.012, GH - FL - DOORH - 0.1, DOOR_W[1] - DOOR_W[0]);
    // floor, ceiling, roof, parapet
    b.box('plinth', (GX0 - 0.2 + AX1 + 0.2) / 2, 0, wc, AX1 - GX0 + 0.4, FL - 0.02, WZ1 - WZ0);
    b.box('fAero', (AX0 + AX1) / 2, FL - 0.02, (AZ0 + AZ1) / 2, AX1 - AX0, 0.02, AZ1 - AZ0);
    for (let k = 1; k < 8; k++) b.box('frameBlack', AX0 + k, FL, (AZ0 + AZ1) / 2, 0.012, 0.003, AZ1 - AZ0);          // seams between the 1 m rubber tiles
    for (let k = 1; k < 6; k++) b.box('frameBlack', (AX0 + AX1) / 2, FL, AZ0 + k, AX1 - AX0, 0.003, 0.012);
    b.colliders.push(S.phys.addBox([(GX0 - 0.2 + AX1 + 0.2) / 2, FL / 2, wc], [(AX1 - GX0 + 0.4) / 2, FL / 2, (WZ1 - WZ0) / 2], 0, 'floor'));
    b.colliders.push(S.phys.addBox([(AX0 + AX1) / 2, CEIL + 0.05, (AZ0 + AZ1) / 2], [(AX1 - AX0) / 2, 0.05, (AZ1 - AZ0) / 2], 0, 'ceiling'));
    b.colliders.push(S.phys.addBox([(GX0 - 0.3 + AX1 + 0.3) / 2, WTOP + 0.07, wc], [(AX1 - GX0 + 0.6) / 2, 0.07, (WZ1 - WZ0 + 0.2) / 2], 0, 'roof'));
    r.box('ceiling', (AX0 + AX1) / 2, CEIL, (AZ0 + AZ1) / 2, AX1 - AX0, 0.1, AZ1 - AZ0);
    r.box('roofFlat', (GX0 - 0.3 + AX1 + 0.3) / 2, WTOP, wc, AX1 - GX0 + 0.6, 0.14, WZ1 - WZ0 + 0.2);
    for (const [cx, cz, w, d] of [[(GX0 - 0.3 + AX1 + 0.3) / 2, WZ1 + 0.1, AX1 - GX0 + 0.6, 0.14], [GX0 - 0.3, wc, 0.14, WZ1 - WZ0 + 0.2], [AX1 + 0.3, wc, 0.14, WZ1 - WZ0 + 0.2]]) r.box('plinth', cx, WTOP + 0.14, cz, w, 0.22, d);
    b.box('plinth', GX0 - 0.2 - PB / 2, 0, wc, PB, PH, WZ1 - WZ0); b.box('plinth', (GX0 + AX1) / 2, 0, WZ1 + PB / 2, AX1 - GX0 + 0.2, PH, PB); b.box('plinth', AX1 + 0.2 + PB / 2, 0, wc, PB, PH, WZ1 - WZ0);
    // outside the glass door: a landing, two treads down (one ramp), a paved path to the pitch
    const dz = (DOOR_W[0] + DOOR_W[1]) / 2;
    b.box('plinth', -18.3, 0, dz, 1.0, FL, 2.4); b.box('plinth', -18.95, 0, dz, 0.3, 0.30, 2.4); b.box('plinth', -19.25, 0, dz, 0.3, 0.15, 2.4); b.step(-19.1, -18.8, dz - 1.2, dz + 1.2, 0.30); b.step(-19.4, -19.1, dz - 1.2, dz + 1.2, 0.15);
    b.colliders.push(S.phys.addBox([-18.3, FL / 2, dz], [0.5, FL / 2, 1.2], 0, 'floor'));
    b.colliders.push(S.phys.addRamp([-19.7, 0, dz], [-18.8, FL, dz], 2.0, 'stairs-aero'));
    for (let i = 0; i < 4; i++) b.box('plinth', -19.95 - i * 0.62, 0, dz + (i % 2 ? 0.15 : -0.1), 0.52, 0.025, 0.7, { ry: 0.12 * i });
  }

  // floor slab + rubber tile finish + collider, ceiling, flat roof with a parapet
  b.box('plinth', WX, 0, -1.5, EX0 - GX0 + 0.4, FL - 0.02, 13.4);
  b.box('fRubber', (GX0 + EX0) / 2, FL - 0.02, (GZ0 + GZ1) / 2, EX0 - GX0, 0.02, GZ1 - GZ0);
  b.colliders.push(S.phys.addBox([WX, FL / 2, -1.5], [(EX0 - GX0 + 0.4) / 2, FL / 2, 6.7], 0, 'floor'));
  const SKX = PRO ? [[-14.9, -13.3], [-11.9, -10.3]] : [], SKZ0 = -7.0, SKZ1 = 4.0;      // stage 6: two skylights, 1.6 x 11 m, in the gaps between the LED panel columns
  const slabs = (key, xa, xb, za, zb, y, h) => {         // a slab with the skylight holes cut out
    let x = xa; for (const [h0, h1] of SKX) { r.box(key, (x + h0) / 2, y, (za + zb) / 2, h0 - x, h, zb - za); r.box(key, (h0 + h1) / 2, y, (za + SKZ0) / 2, h1 - h0, h, SKZ0 - za); r.box(key, (h0 + h1) / 2, y, (SKZ1 + zb) / 2, h1 - h0, h, zb - SKZ1); x = h1; }
    r.box(key, (x + xb) / 2, y, (za + zb) / 2, xb - x, h, zb - za);
  };
  slabs('ceiling', GX0, EX0, GZ0, GZ1, CEIL, 0.1);
  slabs('roofFlat', GX0 - 0.3, EX0 + 0.2, -8.4, 5.4, WTOP, 0.14);
  for (const [h0, h1] of SKX) {          // shaft walls, a kerb above the roof, a bright sky panel under a glass lid with glazing bars
    const cx = (h0 + h1) / 2, cz = (SKZ0 + SKZ1) / 2, w = h1 - h0, d = SKZ1 - SKZ0;
    for (const [sx, sz, ww, dd] of [[cx, SKZ0 + 0.05, w, 0.1], [cx, SKZ1 - 0.05, w, 0.1], [h0 + 0.05, cz, 0.1, d - 0.2], [h1 - 0.05, cz, 0.1, d - 0.2]]) { r.box('ceiling', sx, CEIL + 0.1, sz, ww, WTOP - CEIL - 0.1, dd); r.box('plinth', sx, WTOP + 0.14, sz, ww, 0.26, dd); }
    r.box('skyGlow', cx, WTOP + 0.3, cz, w - 0.2, 0.012, d - 0.2);
    b.box('glass', cx, WTOP + 0.4, cz, w + 0.1, 0.02, d + 0.1);
    for (let z = SKZ0; z <= SKZ1 + 0.01; z += (SKZ1 - SKZ0) / 6) b.box('frameBlack', cx, WTOP + 0.4, z, w + 0.1, 0.03, 0.05);
  }
  for (const [cx, cz, w, d] of [[WX - 0.05, GZ0 - 0.3, EX0 - GX0 + 0.5, 0.14], ...(AE ? [[(AX1 + 0.3 + EX0 + 0.2) / 2, GZ1 + 0.3, EX0 - AX1 + 0.1, 0.14]] : [[WX - 0.05, GZ1 + 0.3, EX0 - GX0 + 0.5, 0.14]]), [GX0 - 0.3, -1.5, 0.14, 13.8]]) r.box('plinth', cx, WTOP + 0.14, cz, w, 0.22, d);
  b.colliders.push(S.phys.addBox([(GX0 + EX0) / 2, CEIL + 0.05, (GZ0 + GZ1) / 2], [(EX0 - GX0) / 2, 0.05, (GZ1 - GZ0) / 2], 0, 'ceiling'));
  b.colliders.push(S.phys.addBox([WX - 0.05, WTOP + 0.07, -1.5], [(EX0 - GX0 + 0.5) / 2, 0.07, 6.9], 0, 'roof'));

  // dark rubber wainscot with an accent stripe, mirror wall (4 panels), banners
  const wp = (x0, x1, z0, z1) => { const w = x1 - x0, d = z1 - z0; b.box('gymPanel', (x0 + x1) / 2, FL, (z0 + z1) / 2, w, 0.75, d); b.box('gymStripe', (x0 + x1) / 2, FL + 0.75, (z0 + z1) / 2, w + (w < d ? 0.01 : 0), 0.035, d + (d < w ? 0.01 : 0)); };
  wp(GX0, EX0 - 0.0, GZ0, GZ0 + 0.03); wp(GX0, EX0, GZ1 - 0.03, GZ1); if (!PRO) wp(GX0, GX0 + 0.03, GZ0, GZ1);
  wp(EX0 - 0.03, EX0, GZ0, GYM_DOOR[0]); wp(EX0 - 0.03, EX0, GYM_DOOR[1], GZ1);
  if (PRO) for (const cz of [-6.3, -3.1, 0.1, 3.3]) mirrors.push(addMirror(b, GX0 + 0.012, FL + 1.3, cz, 3.1, 2.45, Math.PI / 2));          // stage 6: floor-to-ceiling mirror wall
  else for (const cz of [-6.45, -3.35, -0.25, 2.85]) mirrors.push(addMirror(b, GX0 + 0.012, FL + 1.65, cz, 2.9, 1.7, Math.PI / 2));
  const banner = (i, z, y, w = 1.8, h = 0.6) => {
    b.box('frame', EX0 - 0.016, y - h / 2 - 0.03, z, 0.034, h + 0.06, w + 0.06);
    b.quad('gymPosters', EX0 - 0.0345, y, z, w, h, { ry: -Math.PI / 2, uvRect: S.gymPosterRect(i) });
  };
  banner(0, -1.7, FL + 2.1); banner(1, -4.4, FL + 2.1); banner(2, -7.0, FL + 2.1, 1.4, 0.466);
  if (AE) {
    // aerobic room dressing: rubber wainscot, mirror strip, speakers, a rack with skipping ropes / foam rollers / yoga mats
    wp(AX0, AX1, AZ1 - 0.03, AZ1); wp(AX1 - 0.03, AX1, AZ0, AZ1); wp(AX0, DOOR_N[0], AZ0, AZ0 + 0.03); wp(DOOR_N[1], AX1, AZ0, AZ0 + 0.03);
    // east wall: vertical oak slats on black acoustic felt, the mirror strip set in front of them, two speakers
    b.box('frameBlack', AX1 - 0.012, FL, (AZ0 + AZ1) / 2, 0.024, CEIL - FL - 0.08, AZ1 - AZ0);
    for (let z = AZ0 + 0.06; z < AZ1 - 0.05; z += 0.07) b.box('oak', AX1 - 0.04, FL, z, 0.032, CEIL - FL - 0.1, 0.046);
    mirrors.push(addMirror(b, AX1 - 0.062, FL + 1.55, 8.3, 4.6, 1.15, -Math.PI / 2));
    for (const z of [5.9, 10.5]) {
      b.box('frameBlack', AX1 - 0.21, FL + 2.15, z, 0.3, 0.46, 0.28, { r: 0.02 }); b.cyl('metal', AX1 - 0.37, FL + 2.3, z, 0.1, 0.1, 0.016, 22, { rz: Math.PI / 2 }); b.cyl('metal', AX1 - 0.37, FL + 2.45, z, 0.03, 0.03, 0.016, 12, { rz: Math.PI / 2 }); b.cyl('metal', AX1 - 0.37, FL + 2.3, z, 0.03, 0.03, 0.02, 12, { rz: Math.PI / 2 });
    }
    // indirect LED light along the ceiling edge on the three solid walls
    b.box('lampGlow', (AX0 + AX1) / 2, CEIL - 0.07, AZ0 + 0.07, AX1 - AX0 - 0.1, 0.035, 0.07); b.box('lampGlow', (AX0 + AX1) / 2, CEIL - 0.07, AZ1 - 0.07, AX1 - AX0 - 0.1, 0.035, 0.07); b.box('lampGlow', AX1 - 0.12, CEIL - 0.07, (AZ0 + AZ1) / 2, 0.07, 0.035, AZ1 - AZ0 - 0.1);
    const RZ = AZ1 - 0.34, RX0 = -16.7, RX1 = -12.9, LOWY = FL + 0.52, HIY = FL + 1.05;
    b.box('frameBlack', (RX0 + RX1) / 2, FL, AZ1 - 0.04, RX1 - RX0, 2.1, 0.04);
    for (const x of [RX0, RX1]) b.box('oak', x, FL, RZ + 0.02, 0.06, 2.1, 0.5);
    for (const hy of [0.52, 1.05]) b.box('oak', (RX0 + RX1) / 2, FL + hy, RZ + 0.02, RX1 - RX0, 0.04, 0.5);
    b.box('oak', (RX0 + RX1) / 2, FL + 2.1, RZ + 0.02, RX1 - RX0 + 0.06, 0.04, 0.5);
    for (let i = 0; i < 9; i++) {            // skipping ropes: wooden handles and a black cord, hung on pegs
      const x = RX0 + 0.25 + i * 0.4;
      b.cyl('metal', x, FL + 1.85, AZ1 - 0.08, 0.012, 0.012, 0.08, 8, { rx: Math.PI / 2 });
      for (const dx of [-0.05, 0.05]) { b.cyl('oak', x + dx, FL + 1.58, AZ1 - 0.1, 0.017, 0.015, 0.17, 10); b.cyl('frameBlack', x + dx * 0.4, FL + 1.14, AZ1 - 0.1, 0.004, 0.004, 0.46, 5); }
    }
    const roller = (x, y, z, col) => {     // foam roller: ridged along its length
      const prof = []; for (let k = 0; k <= 46; k++) { const t = k / 46, yy = -0.23 + 0.46 * t, ridge = 0.005 * Math.cos(yy / 0.046 * Math.PI * 2); prof.push(new THREE.Vector2(0.073 + ridge - (Math.abs(yy) > 0.215 ? (Math.abs(yy) - 0.215) * 3 : 0), yy)); }
      b.add('aeroCol', new THREE.LatheGeometry(prof, 24), { color: col, m: new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)) });
    };
    [0x2c2e31, 0x4a5560, 0x6b7a66, 0x9b8f7a].forEach((c, i) => roller(RX0 + 0.45 + i * 0.52, HIY + 0.08, RZ + 0.02, c));
    [0x3e5164, 0x3f5a48, 0x2f3236, 0x8a6a58, 0x6e6a60, 0x41485a].forEach((c, i) => {      // rolled yoga mats: a body and a visible spiral on both ends
      const x = RX0 + 0.62 + i * 0.58, y = LOWY + 0.04 + 0.07, z = RZ + 0.02, L = 0.56, dark = new THREE.Color(c).multiplyScalar(0.62).getHex();
      b.cyl('aeroCol', x, y - 0.07, z, 0.07, 0.07, L, 18, { rz: Math.PI / 2, color: c });
      for (const sg of [-1, 1]) for (let k = 0; k < 7; k++) b.add('aeroCol', new THREE.RingGeometry(0.008 + k * 0.0087, 0.008 + (k + 1) * 0.0087 - 0.0012, 26), { color: k % 2 ? dark : c, m: new THREE.Matrix4().makeTranslation(x + sg * (L / 2 + 0.0008 + k * 0.0002), y, z).multiply(new THREE.Matrix4().makeRotationY(sg * Math.PI / 2)) });
    });
    [0x1b1c1e, 0x26272a, 0x303236, 0x1b1c1e, 0x26272a].forEach((c, i) => {      // kettlebells on the floor of the rack
      const x = RX0 + 0.3 + i * 0.36, z = RZ + 0.02;
      b.sph('aeroCol', x, FL + 0.1, z, 0.1, { color: c, ws: 18, hs: 12 }); b.add('aeroCol', new THREE.TorusGeometry(0.052, 0.013, 8, 18), { color: c, m: new THREE.Matrix4().makeTranslation(x, FL + 0.215, z) });
    });
    [0x4a4a4d, 0x5a3e30, 0x4a4a4d].forEach((c, i) => b.sph('aeroCol', -14.85 + i * 0.33, FL + 0.12, RZ + 0.02, 0.12, { color: c, ws: 18, hs: 12 }));       // medicine balls
    b.col((RX0 + RX1) / 2, FL, AZ1 - 0.3, RX1 - RX0, 2.1, 0.55, 'rack');
    b.box('aeroCol', -11.0, FL, AZ1 - 0.6, 0.9, 0.012, 1.4, { color: 0x3a6ea5, ry: 0.1 });                  // a stretching mat on the floor
    b.box('trim', AX1 - 0.23, FL, 6.9, 0.32, 0.95, 0.32, { r: 0.03 }); b.cyl('waterBlue', AX1 - 0.23, FL + 0.95, 6.9, 0.14, 0.14, 0.42, 16); b.box('metal', AX1 - 0.05, FL + 0.8, 6.9, 0.04, 0.05, 0.1); b.col(AX1 - 0.23, FL, 6.9, 0.32, 1.37, 0.32, 'cooler');
    b.cyl('pot', -17.05, FL, 5.95, 0.22, 0.16, 0.38, 18); b.cyl('soil', -17.05, FL + 0.36, 5.95, 0.2, 0.2, 0.03, 16);
    b.model('pachira_aquatica_01', -17.05, FL + 0.37, 5.95, 0.6, { scale: 1.05, variant: 3, cast: false }); b.colCyl(-17.05, FL, 5.95, 0.26, 1.7, 'plant');
  }
  if (AE && !PRO) {      // where the cardio machines stood: free floor with stretching mats
    b.box('aeroCol', -10.3, FL, 2.6, 0.75, 0.012, 1.7, { color: 0x4a8a6a, ry: 0.06 }); b.box('aeroCol', -9.4, FL, 2.4, 0.75, 0.012, 1.7, { color: 0x6a4a9a, ry: -0.05 });
    b.cyl('aeroCol', -12.3, FL, -3.35, 0.06, 0.06, 0.62, 14, { rz: Math.PI / 2, color: 0xe8731a });
  }
  if (PRO) {
    // turf strip (visual only, walkable) with a push sled, a plate stack and cones: where the cardio machines stood
    b.box('turfIn', -12.0, FL, -2.95, 1.6, 0.014, 3.3);
    for (const z of [-4.5, -3.4, -2.3, -1.4]) b.box('white', -12.0, FL + 0.014, z, 1.6, 0.003, 0.05);
    b.push(-12.0, FL + 0.014, -1.9, 0);
    for (const sx of [-0.3, 0.3]) b.box('metal', sx, 0, -0.05, 0.05, 0.05, 1.15);
    for (const sx of [-0.3, 0.3]) for (const sz of [-0.3, 0.3]) b.box('metal', sx, 0.05, sz, 0.04, 0.78, 0.04);
    for (const sz of [-0.3, 0.3]) b.box('metal', 0, 0.8, sz, 0.64, 0.04, 0.04);
    b.cyl('metal', 0, 0.1, 0, 0.025, 0.025, 0.46, 10); for (let k = 0; k < 4; k++) b.cyl('plate', 0, 0.1 + k * 0.065, 0, 0.21, 0.21, 0.055, 20);
    b.col(0, 0, 0, 0.8, 0.9, 1.2, 'sled');
    b.pop();
    for (const [x, z] of [[-12.7, -4.5], [-11.3, -4.5], [-12.7, -1.3], [-11.3, -1.3]]) b.cyl('gymStripe', x, FL + 0.014, z, 0.012, 0.075, 0.26, 12);
    // sound system: two wall-hung speakers high on the north wall, four ceiling speakers
    for (const x of [-15.6, -9.2]) { b.box('frameBlack', x, FL + 2.0, GZ0 + 0.17, 0.42, 0.66, 0.32, { r: 0.02 }); b.cyl('metal', x, FL + 2.18, GZ0 + 0.335, 0.12, 0.12, 0.012, 22, { rx: Math.PI / 2 }); b.cyl('metal', x, FL + 2.42, GZ0 + 0.335, 0.035, 0.035, 0.012, 12, { rx: Math.PI / 2 }); }
    for (const [x, z] of [[-15.0, -4.8], [-15.0, 2.2], [-9.6, -4.8], [-9.6, 2.2]]) b.cyl('metal', x, CEIL - 0.03, z, 0.13, 0.13, 0.03, 22);
  }

  // fixtures along the east (service) wall: dumbbell rack, towel + chalk station, water cooler, plates, balls, fan
  const SX = EX0 - 0.3;          // x centre of 0.55-deep furniture against the east wall
  for (const rz of PRO ? [-6.4, -1.45] : [-6.4]) {
  b.push(SX - 0.0, FL, rz, 0);
  for (const sz of [-0.88, 0.88]) for (const sx of [-0.24, 0.24]) b.box('frameBlack', sx, 0, sz, 0.05, 1.15, 0.05);
  for (const hy of [0.45, 0.85]) { b.box('frameBlack', 0, hy, 0, 0.55, 0.04, 1.8); b.box('gymStripe', 0.275, hy + 0.0, 0, 0.012, 0.04, 1.8); }
  b.box('frameBlack', 0, 1.12, 0, 0.55, 0.04, 1.8);
  for (let k = 0; k < 6; k++) for (const hy of [0.45, 0.85]) {
    const z = -0.7 + k * 0.28, hw = 0.5 + (k % 3) * 0.1;
    b.cyl('metal', 0, hy + 0.04 + 0.05, z, 0.014, 0.014, 0.16, 8, { rz: Math.PI / 2 });
    for (const sx of [-0.095, 0.095]) b.cyl('plate', sx, hy + 0.04 + 0.05, z, 0.045 * hw * 1.4 + 0.02, 0.045 * hw * 1.4 + 0.02, 0.05, 6, { rz: Math.PI / 2 });
  }
  b.col(0, 0, 0, 0.55, 1.16, 1.84, 'rack');
  b.pop();
  }
  b.box('oak', SX, FL + 0.06, -3.7, 0.5, 0.84, 1.4, { r: 0.015 }); b.box('oakDark', SX, FL, -3.7, 0.46, 0.06, 1.34);
  b.col(SX, FL, -3.7, 0.5, 0.9, 1.4, 'towelstation');
  for (const dz of [-0.45, 0.0]) for (let k = 0; k < 4; k++) b.box('towel', SX, FL + 0.9 + k * 0.045, -3.7 + dz, 0.34, 0.04, 0.3, { r: 0.012, ry: k * 0.05 });
  b.sph('white', SX - 0.02, FL + 0.9, -3.7 + 0.45, 0.12, { sy: 0.55, ws: 14, hs: 8 }); b.box('white', SX + 0.1, FL + 0.9, -3.7 + 0.25, 0.07, 0.05, 0.05, { r: 0.01, ry: 0.4 });
  b.box('trim', EX0 - 0.19, FL, 3.5, 0.32, 0.95, 0.32, { r: 0.03 }); b.cyl('waterBlue', EX0 - 0.19, FL + 0.95, 3.5, 0.14, 0.14, 0.42, 16); b.box('metal', EX0 - 0.03, FL + 0.8, 3.5, 0.04, 0.05, 0.1);
  b.col(EX0 - 0.19, FL, 3.5, 0.32, 1.37, 0.32, 'cooler');
  b.cyl('plate', EX0 - 0.45, FL, -7.52, 0.04, 0.04, 1.0, 8); for (let k = 0; k < 4; k++) { b.cyl('plate', EX0 - 0.45 + (k % 2 ? 0.12 : -0.12), FL + 0.15 + k * 0.14, -7.52, 0.22, 0.22, 0.04, 14, { rz: Math.PI / 2 }); }
  b.colCyl(EX0 - 0.45, FL, -7.52, 0.3, 1.0, 'plates');
  for (const [x, z, k] of [[-7.74, 4.66, 'ballTeal'], [-8.42, 4.66, 'ballOrange']]) { b.sph(k, x, FL + 0.33, z, 0.33, { ws: 18, hs: 12 }); b.colCyl(x, FL, z, 0.33, 0.66, 'ball'); }
  // wall fan (blades are a separate mesh that turns)
  b.cyl('metal', EX0 - 0.1, FL + 2.15, 3.5, 0.3, 0.3, 0.2, 18, { rz: Math.PI / 2 });
  b.cyl('metal', EX0 - 0.22, FL + 2.15, 3.5, 0.05, 0.05, 0.12, 10, { rz: Math.PI / 2 });
  // lights: LED panels in a grid (emissive) + two or three real point lights
  for (const x of [-15.6, -12.6, -9.6]) for (const z of [-6.6, -3.4, -0.2, 3.0]) b.box('lampGlow', x, CEIL - 0.04, z, 1.3, 0.04, 0.3);
  const gymLights = [[-14.2, -2.2, 40], [-10.6, 0.8, 40], [-13.0, 3.2, 30]];
  if (AE) {      // aerobic room: two rows of LED panels and two point lights (listed right after the first gym light so the light budget keeps them)
    for (const x of [-16.0, -13.6, -11.2]) for (const z of [6.4, 9.6]) b.cyl('lampGlow', x, CEIL - 0.03, z, 0.1, 0.1, 0.03, 16);
    gymLights.splice(1, 0, [-14.6, 7.4, 36], [-11.4, 9.4, 30]);
  }
  for (const [x, z, I] of gymLights) { const l = new THREE.PointLight(0xffe8cc, I * 1.5, 22, 1.8); l.position.set(x, CEIL - 1.05, z); b.light(l); }

  b.finish(); r.finish(); r.group.name = 'roof'; b.group.add(r.group);
  // fan blades (added after finish so they stay a separate mesh)
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x2d3036, metalness: 0.5, roughness: 0.5 }); b.owned.push(bladeMat);
  const blades = new THREE.Group(); blades.position.set(EX0 - 0.26, FL + 2.15, 3.5);
  for (let k = 0; k < 3; k++) { const bl = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.5, 0.11), bladeMat); bl.position.y = 0; bl.rotation.x = k * Math.PI * 2 / 3; const arm = new THREE.Group(); arm.rotation.x = k * Math.PI * 2 / 3; bl.rotation.x = 0; bl.position.y = 0.2; arm.add(bl); blades.add(arm); }
  b.group.add(blades);
  const cage = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.012, 6, 28), b.mats.metal); cage.rotation.y = Math.PI / 2; cage.position.set(EX0 - 0.3, FL + 2.15, 3.5); b.group.add(cage);

  // slots + a nav chain around the machines
  const slots = {}, rects = [];
  const AERO_POS = { treadmill: [-14.0, 6.5, 3], bike: [-14.0, 8.3, 3], jacks: [-11.3, 8.5, 0] };         // stage 4: the cardio slots live in the aerobic room (same names and sizes), the machines face the window wall
  const gymPos = AE ? { ...Object.fromEntries(Object.entries(GYM_POS).filter(([n]) => !AERO_POS[n])), ...AERO_POS } : GYM_POS;
  for (const [n, [x, z, d]] of Object.entries(gymPos)) {
    slots[n] = { pos: V3(x, FL, z), rotY: DIR_ROT[d], size: GYM_SIZE[n] };
    const [x0, x1, z0, z1] = GYM_RECT[n], rot = DIR_ROT[d], cs = Math.cos(rot), sn = Math.sin(rot);
    rects.push({ n, x, z, rot, x0, x1, z0, z1, cs, sn });
  }
  const inRect = (q, px, pz, m) => { const dx = px - q.x, dz = pz - q.z, u = dx * q.cs - dz * q.sn, v = dx * q.sn + dz * q.cs; return u > q.x0 - m && u < q.x1 + m && v > q.z0 - m && v < q.z1 + m; };
  const inObs = (px, pz, o, m) => { const c = Math.cos(-o.ry), s2 = Math.sin(-o.ry), dx = px - o.x, dz = pz - o.z, lx = dx * c - dz * s2, lz = dx * s2 + dz * c; return Math.abs(lx) < o.hx + m && Math.abs(lz) < o.hz + m; };
  const inDoor = (px, pz) => AE && pz > GZ1 - 0.45 && pz < GZ1 + 0.55 && px > DOOR_N[0] + 0.22 && px < DOOR_N[1] - 0.22;
  const inWing = (px, pz) => AE && pz >= GZ1 + 0.55;
  const blocked = (px, pz) => (inWing(px, pz) ? (px < AX0 + 0.35 || px > AX1 - 0.35 || pz > AZ1 - 0.35) : (px < GX0 + 0.35 || px > EX0 - 0.0 || pz < GZ0 + 0.35 || (pz > GZ1 - 0.35 && !inDoor(px, pz)))) || rects.some((q) => inRect(q, px, pz, 0.32)) || b.obstacles.some((o) => o.y1 > FL + 0.2 && o.y0 < FL + 1.3 && o.tag !== 'ceiling' && o.tag !== 'floor' && inObs(px, pz, o, 0.3));
  const front = (n) => { const q = rects.find((e) => e.n === n), d = GYM_SIZE[n][1]; return [q.x + Math.sin(q.rot) * (d / 2 + 1.0), q.z + Math.cos(q.rot) * (d / 2 + 1.0)]; };
  const nav = []; let ord = 36.0, here = [-9.0, 1.0];
  nav.push(order(ord += 0.001, here[0], FL, here[1]));
  const goto = (to) => {
    const path = planRoute(blocked, { x0: GX0, x1: EX0, z0: GZ0, z1: AE ? AZ1 : GZ1 }, here, to) || [here, to];
    for (let i = 1; i < path.length; i++) {
      const p = path[i - 1], q = path[i], d = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(d / 6));
      for (let t = 1; t <= n; t++) nav.push(order(ord += 0.001, p[0] + (q[0] - p[0]) * t / n, FL, p[1] + (q[1] - p[1]) * t / n));
    }
    here = to;
  };
  for (const n of ['row', 'calf', 'step', 'pecdeck', 'bench', 'curl', 'squat', 'upright', 'lunge', 'lateral', ...(AE ? [] : ['treadmill', 'bike', 'jacks'])]) goto(front(n));
  if (AE) { goto([(DOOR_N[0] + DOOR_N[1]) / 2, GZ1 - 0.9]); goto([(DOOR_N[0] + DOOR_N[1]) / 2, GZ1 + 1.2]); for (const n of ['jacks', 'bike', 'treadmill']) goto(front(n)); goto([(DOOR_N[0] + DOOR_N[1]) / 2, GZ1 + 1.2]); goto([(DOOR_N[0] + DOOR_N[1]) / 2, GZ1 - 0.9]); }
  goto([-9.0, 1.0]);

  const upd = (dt) => { blades.rotation.x += dt * 14; };
  const setNight = PRO ? (on) => { skyMat.emissiveIntensity = on ? 0.12 : 1.6; skyMat.emissive.setHex(on ? 0x2a3f66 : 0xcfe3ff); } : undefined;
  return {
    group: b.group, colliders: b.colliders, obstacles: b.obstacles, walls: b.walls, steps: b.steps, slots, update: upd, setNight, capture: makeCapture(S, mirrors), lights: b.lights || [],
    photoSpots: [PS(EX0, 2.55, -1, 0, 'gym2', 1.1, 1.1), ...(AE ? [PS(-14.6, AZ0, 0, 1, 'aero4', 1.8, 1.1), PS(-11.2, AZ1, 0, -1, 'aero4', 1.4, 1.1)] : [])],
    rooms: [{ id: 'gym2', name: 'חדר הכושר', box: new THREE.Box3(V3(GX0, FL - 0.1, GZ0), V3(EX0, CEIL, GZ1)) }, ...(AE ? [{ id: 'aero4', name: 'חדר אירובי', box: new THREE.Box3(V3(AX0, FL - 0.1, AZ0), V3(AX1, CEIL, AZ1)) }] : [])],
    navPoints: nav,
    dispose() { b.dispose(); r.dispose(); mirrors.forEach((m) => m.dispose()); },
  };
}


// ================================================================== MODULE: yard2 (back yard: dirt running track, pull-up + parallel-bars slots)
// stadium-shaped loop: straights at z = TRK_Z0 / TRK_Z1 between x = -TRK_X and +TRK_X, half circles at both ends
const TRK_X = 13, TRK_Z0 = -10.0, TRK_Z1 = -17.5, TRK_W = 1.2;
const TRK5 = { X: 13.5, Z0: -10.8, Z1: -16.8 };      // stage 5 running track: 2 lanes of 1.2 m, lane 1 = this centre line
function trackCentre(t, P = { X: TRK_X, Z0: TRK_Z0, Z1: TRK_Z1 }) {            // t in [0,1) -> [x, z] on the centre line; t = 0 is the start line (0, Z0) running +x
  const X = P.X, Z0 = P.Z0, Z1 = P.Z1, R = (Z0 - Z1) / 2, A = Math.PI * R, zm = (Z0 + Z1) / 2, total = 4 * X + 2 * A;
  let d = (((t % 1) + 1) % 1) * total;
  if (d < X) return [d, Z0];
  d -= X; if (d < A) { const ph = d / R; return [X + Math.sin(ph) * R, zm + Math.cos(ph) * R]; }
  d -= A; if (d < 2 * X) return [X - d, Z1];
  d -= 2 * X; if (d < A) { const ph = d / R; return [-X - Math.sin(ph) * R, zm - Math.cos(ph) * R]; }
  d -= A; return [-X + d, Z0];
}

// ================================================================== stage 3: swimming pool (basin, deck, steps, ladder, loungers, parasol, animated water)
function addPool(b, S) {
  const Q = POOL, zc = (Q.z0 + Q.z1) / 2, W = 0.3, T = Q.top;
  b.mat('poolIn', { tex: 'brushed_concrete_03', tile: 1.2, color: 0x8fd6e6, rough: 0.55, env: 'ext' });
  b.mat('poolShallow', { tex: 'brushed_concrete_03', tile: 1.2, color: 0xa8e2ee, rough: 0.55, env: 'ext' });
  b.mat('deckTile', { tex: 'marble_01', tile: [2.2, 2.2], color: 0xf3eee2, rough: 0.7, noRough: true, cast: false });
  b.mat('coping', { tex: 'marble_01', tile: [1.5, 1.5], color: 0xfffaf0, rough: 0.6, noRough: true });
  b.mat('steel', { color: 0xd4d8db, metal: 0.95, rough: 0.28, env: 'ext' });
  b.mat('woodDeck', { tex: 'brown_planks_03', tile: [0.9, 0.9], color: 0xd9c4a2 });
  b.mat('cushion', { tex: 'fabric_pattern_07', noMap: true, tile: [0.5, 0.5], color: 0x2f7fa8, rough: 1, normal: 1.5 });
  const stripe = b.trackTex(S.canvasTex(256, 64, (g, w, h) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#f4efe2' : '#d9573a'; g.fillRect(i * w / 16, 0, w / 16 + 1, h); } }));
  b.mat('parasolCloth', { map: stripe, rough: 0.9, side: THREE.DoubleSide });
  // water: transparent surface with a tiling wave normal map that scrolls (sum of integer-frequency sines so it tiles)
  const waveNor = b.trackTex(S.canvasTex(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h), waves = [[1, 0, 0.9, 0.3], [0, 2, 0.8, 1.7], [2, 1, 0.5, 4.1], [3, -2, 0.35, 2.3], [-4, 3, 0.25, 5.0], [5, 5, 0.18, 0.9]];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let dx = 0, dy = 0; for (const [kx, ky, a, ph] of waves) { const arg = (x / w * kx + y / h * ky) * 6.2832 + ph, c = Math.cos(arg) * a * 6.2832; dx += c * kx; dy += c * ky; }
      const nx = -dx * 0.012, ny = -dy * 0.012, nl = Math.hypot(nx, ny, 1), k = (y * w + x) * 4;
      img.data[k] = (nx / nl * 0.5 + 0.5) * 255; img.data[k + 1] = (ny / nl * 0.5 + 0.5) * 255; img.data[k + 2] = (1 / nl * 0.5 + 0.5) * 255; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, false));
  waveNor.wrapS = waveNor.wrapT = THREE.RepeatWrapping; waveNor.repeat.set(3, 1.75);
  const wm = b.mat('water', { color: 0x47c0d6, rough: 0.06, metal: 0.0, transparent: true, opacity: 0.62, cast: false });
  wm.normalMap = waveNor; wm.normalScale.set(0.55, 0.55); wm.envMapIntensity = 1.0;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(Q.x1 - Q.x0, Q.z1 - Q.z0).rotateX(-Math.PI / 2), wm);
  water.position.set((Q.x0 + Q.x1) / 2, Q.surf, zc); water.name = 'yard3:water'; water.receiveShadow = true; b.group.add(water);
  const ph = S.phys, col = (cx, cy, cz, hx, hy, hz, tag) => { if (ph) b.colliders.push(ph.addBox([cx, cy, cz], [hx, hy, hz], 0, tag)); };
  // floors: shallow end, slope, deep end (visible slabs + colliders; the slope is one ramp)
  const fl = (key, x0, x1, top) => { b.box(key, (x0 + x1) / 2, top - 0.1, zc, x1 - x0, 0.1, Q.z1 - Q.z0); col((x0 + x1) / 2, top - 0.1, zc, (x1 - x0) / 2, 0.1, (Q.z1 - Q.z0) / 2, 'pool'); };
  fl('poolShallow', Q.x0, Q.sl0, Q.shallow); fl('poolIn', Q.sl1, Q.x1, Q.deep);
  const ang = Math.atan2(Q.shallow - Q.deep, Q.sl1 - Q.sl0), L = Math.hypot(Q.sl1 - Q.sl0, Q.shallow - Q.deep), mx = (Q.sl0 + Q.sl1) / 2, my = (Q.shallow + Q.deep) / 2;
  b.box('poolIn', mx + Math.sin(ang) * -0.05, my - Math.cos(ang) * 0.05 - 0.05, zc, L, 0.1, Q.z1 - Q.z0, { rz: -ang });
  if (ph) b.colliders.push(ph.addRamp([Q.sl0, Q.shallow, zc], [Q.sl1, Q.deep, zc], Q.z1 - Q.z0, 'pool-slope'));
  // walls (top = deck level); the west wall has the stair opening z -1.4 .. -0.1
  const wall = (x0, x1, z0, z1) => { b.box('poolIn', (x0 + x1) / 2, Q.deep - 0.1, (z0 + z1) / 2, x1 - x0, T - Q.deep + 0.1, z1 - z0); col((x0 + x1) / 2, (T + Q.deep - 0.1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (T - Q.deep + 0.1) / 2, (z1 - z0) / 2, 'pool'); };
  const OZ0 = -1.4, OZ1 = -0.1;
  wall(Q.x0 - W, Q.x1 + W, Q.z0 - W, Q.z0); wall(Q.x0 - W, Q.x1 + W, Q.z1, Q.z1 + W); wall(Q.x1, Q.x1 + W, Q.z0, Q.z1);
  wall(Q.x0 - W, Q.x0, Q.z0, OZ0); wall(Q.x0 - W, Q.x0, OZ1, Q.z1);
  // coping on the wall tops (3 cm proud of the deck), broken at the stairs
  const cp = (x0, x1, z0, z1) => b.box('coping', (x0 + x1) / 2, T, (z0 + z1) / 2, x1 - x0, 0.03, z1 - z0, { r: 0.008 });
  cp(Q.x0 - W, Q.x1 + W, Q.z0 - W, Q.z0); cp(Q.x0 - W, Q.x1 + W, Q.z1, Q.z1 + W); cp(Q.x1, Q.x1 + W, Q.z0, Q.z1); cp(Q.x0 - W, Q.x0, Q.z0, OZ0); cp(Q.x0 - W, Q.x0, OZ1, Q.z1);
  // deck ring (top at 0.10) with colliders
  const D = POOL_DECK, dk = (x0, x1, z0, z1) => { b.box('deckTile', (x0 + x1) / 2, -0.05, (z0 + z1) / 2, x1 - x0, T + 0.05, z1 - z0, { r: 0.006 }); col((x0 + x1) / 2, (T - 0.6) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (T + 0.6) / 2, (z1 - z0) / 2, 'deck'); };
  dk(D.x0, D.x1, D.z0, Q.z0 - W); dk(D.x0, D.x1, Q.z1 + W, D.z1); dk(D.x0, Q.x0 - W, Q.z0 - W, Q.z1 + W); dk(Q.x1 + W, D.x1, Q.z0 - W, Q.z1 + W);
  // steps into the shallow end: 3 solid treads under one ramp (no colliders on the treads), thin side guards keep the player on the ramp
  const rise = (T - Q.shallow) / 4, tops = [T - rise, T - 2 * rise, T - 3 * rise];
  tops.forEach((y, i) => { const x0 = Q.x0 - W + i * 0.4; b.box('poolShallow', x0 + 0.2, Q.shallow, (OZ0 + OZ1) / 2, 0.4, y - Q.shallow, OZ1 - OZ0); b.step(x0, x0 + 0.4, OZ0, OZ1, y); });
  if (ph) b.colliders.push(ph.addRamp([Q.x0 - W, T, (OZ0 + OZ1) / 2], [Q.x0 - W + 1.6, Q.shallow, (OZ0 + OZ1) / 2], OZ1 - OZ0 - 0.1, 'pool-steps'));   // on the nosing line from the deck edge to the floor (it lay half a riser low: a 9 cm lip at the deck held him ~1 s walking out)
  for (const zz of [OZ0 - 0.02, OZ1 + 0.02]) col(Q.x0 - W + 0.6, (T + Q.shallow) / 2, zz, 0.6, (T - Q.shallow) / 2, 0.02, 'pool');   // invisible: no further than the treads (swimmers hit it)
  for (const zz of [OZ0 - 0.05, OZ1 + 0.05]) { rod(b, 'steel', Q.x0 - W + 0.05, T, zz, Q.x0 - W + 0.05, T + 0.9, zz, 0.025); rod(b, 'steel', Q.x0 - W + 0.05, T + 0.9, zz, Q.x0 + 0.9, tops[2] + 0.9, zz, 0.025); rod(b, 'steel', Q.x0 + 0.9, tops[2] + 0.9, zz, Q.x0 + 0.9, Q.shallow, zz, 0.025); }
  // ladder on the east wall of the deep end (steel rails over the coping, rungs inside)
  for (const zz of [-0.15, 0.35]) { rod(b, 'steel', Q.x1 - 0.1, Q.deep + 0.5, zz, Q.x1 - 0.1, T + 0.45, zz, 0.025); rod(b, 'steel', Q.x1 - 0.1, T + 0.45, zz, Q.x1 + W + 0.1, T + 0.45, zz, 0.025); rod(b, 'steel', Q.x1 + W + 0.1, T + 0.45, zz, Q.x1 + W + 0.1, T, zz, 0.025); }
  for (let k = 0; k < 5; k++) rod(b, 'steel', Q.x1 - 0.1, Q.deep + 0.8 + k * 0.4, -0.15, Q.x1 - 0.1, Q.deep + 0.8 + k * 0.4, 0.35, 0.02);
  col(Q.x1 - 0.1, (Q.deep + 0.5 + T) / 2, 0.1, 0.03, (T - Q.deep - 0.5) / 2, 0.28, 'pool');   // the ladder in the water is solid (swimmers went through it)
  // two sun loungers (north deck) + a parasol
  const lounger = (cx, cz) => {
    b.push(cx, T, cz, 0);
    b.box('woodDeck', 0, 0.12, 0, 1.9, 0.05, 0.62, { r: 0.01 }); for (const sx of [-0.85, 0.85]) for (const sz of [-0.26, 0.26]) b.box('woodDeck', sx, 0, sz, 0.05, 0.12, 0.05);
    b.box('cushion', 0.2, 0.17, 0, 1.3, 0.09, 0.56, { r: 0.04 }); b.box('cushion', -0.77, 0.2, 0, 0.55, 0.09, 0.56, { r: 0.04, rz: -0.9 }); b.box('woodDeck', -0.96, 0.17, 0, 0.04, 0.4, 0.6, { rz: -0.9 });
    b.col(0, 0, 0, 1.9, 0.5, 0.65, 'bench'); b.pop();
  };
  lounger(12.6, -3.55); lounger(15.3, -3.55);
  b.cyl('steel', 17.2, T, -3.6, 0.03, 0.03, 2.3, 8); b.cyl('steel', 17.2, T, -3.6, 0.28, 0.3, 0.05, 16); b.colCyl(17.2, T, -3.6, 0.07, 2.3, 'post');
  b.cyl('parasolCloth', 17.2, T + 2.1, -3.6, 0.03, 1.5, 0.45, 16, { uv: 'keep' }); b.sph('steel', 17.2, T + 2.58, -3.6, 0.04, { ws: 6, hs: 4 });
  b.box('woodDeck', 16.2, T, -3.6, 0.5, 0.45, 0.5, { r: 0.02 }); b.col(16.2, T, -3.6, 0.5, 0.45, 0.5, 'sidetable');
  const t = { x: 0, y: 0 };
  return {
    water: [{ box: new THREE.Box3(V3(Q.x0, Q.shallow, Q.z0), V3(Q.sl0 + 0.3, Q.surf, Q.z1)), surface: Q.surf, floor: Q.shallow },
            { box: new THREE.Box3(V3(Q.sl0 + 0.3, Q.deep, Q.z0), V3(Q.x1, Q.surf, Q.z1)), surface: Q.surf, floor: Q.deep }],
    update(dt) { t.x += dt * 0.011; t.y += dt * 0.017; waveNor.offset.set(t.x, t.y); },
  };
}

// ---- stage 6: the big pool (12 x 6 m, 3 lanes of 2 m, long axis along z, shallow end north with a walk-in stair through the west wall, deep end 1.6 m)
function addPool6(b, S) {
  const Q = POOL6, D = POOL6_DECK, W = 0.3, T = Q.top, xc = (Q.x0 + Q.x1) / 2, zc = (Q.z0 + Q.z1) / 2, PW = Q.x1 - Q.x0, PL = Q.z1 - Q.z0;
  const tileTex = b.trackTex(S.canvasTex(128, 128, (g, w, h) => {          // 25 cm glazed tiles, 4 x 4 per texture repeat (1 m)
    const r = rng32(7);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const k = 0.92 + r() * 0.14; g.fillStyle = `rgb(${Math.round(150 * k)},${Math.round(212 * k)},${Math.round(226 * k)})`; g.fillRect(i * 32, j * 32, 32, 32); }
    g.strokeStyle = 'rgba(236,248,250,0.95)'; g.lineWidth = 2; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 32); g.lineTo(w, i * 32); g.stroke(); }
  }));
  tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping; tileTex.anisotropy = 8;
  b.mat('poolTile', { map: tileTex, tile: 1.0, color: 0xffffff, rough: 0.35 });
  b.mat('deckTile', { tex: 'marble_01', tile: [2.2, 2.2], color: 0xf3eee2, rough: 0.7, noRough: true, cast: false });
  b.mat('coping', { tex: 'marble_01', tile: [1.5, 1.5], color: 0xfffaf0, rough: 0.6, noRough: true });
  b.mat('steel', { color: 0xd4d8db, metal: 0.95, rough: 0.28 });
  b.mat('woodDeck', { tex: 'brown_planks_03', tile: [0.9, 0.9], color: 0xd9c4a2 });
  b.mat('cushion', { tex: 'fabric_pattern_07', noMap: true, tile: [0.5, 0.5], color: 0x2f7fa8, rough: 1, normal: 1.5 });
  b.mat('laneRope', { color: 0xffffff, vcol: true, rough: 0.5, cast: false });
  b.mat('laneLine', { color: 0x1d3a5a, rough: 0.6, cast: false });
  const lampMat = b.mat('poolLamp', { color: 0xdff7ff, emissive: 0x9fe8ff, ei: 1.3, rough: 0.3, cast: false });
  const stripe = b.trackTex(S.canvasTex(256, 64, (g, w, h) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#f4efe2' : '#d9573a'; g.fillRect(i * w / 16, 0, w / 16 + 1, h); } }));
  b.mat('parasolCloth', { map: stripe, rough: 0.9, side: THREE.DoubleSide });
  const waveNor = b.trackTex(S.canvasTex(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h), waves = [[1, 0, 0.9, 0.3], [0, 2, 0.8, 1.7], [2, 1, 0.5, 4.1], [3, -2, 0.35, 2.3], [-4, 3, 0.25, 5.0], [5, 5, 0.18, 0.9]];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let dx = 0, dy = 0; for (const [kx, ky, a, ph] of waves) { const arg = (x / w * kx + y / h * ky) * 6.2832 + ph, c = Math.cos(arg) * a * 6.2832; dx += c * kx; dy += c * ky; }
      const nx = -dx * 0.012, ny = -dy * 0.012, nl = Math.hypot(nx, ny, 1), k = (y * w + x) * 4;
      img.data[k] = (nx / nl * 0.5 + 0.5) * 255; img.data[k + 1] = (ny / nl * 0.5 + 0.5) * 255; img.data[k + 2] = (1 / nl * 0.5 + 0.5) * 255; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, false));
  waveNor.wrapS = waveNor.wrapT = THREE.RepeatWrapping; waveNor.repeat.set(3, 6);
  const wm = b.mat('water', { color: 0x47c0d6, rough: 0.06, metal: 0.0, transparent: true, opacity: 0.62, cast: false });
  wm.normalMap = waveNor; wm.normalScale.set(0.55, 0.55); wm.envMapIntensity = 1.0;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(PW, PL).rotateX(-Math.PI / 2), wm);
  water.position.set(xc, Q.surf, zc); water.name = 'yard6:water'; water.receiveShadow = true; b.group.add(water);
  const ph = S.phys, col = (cx, cy, cz, hx, hy, hz, tag) => { if (ph) b.colliders.push(ph.addBox([cx, cy, cz], [hx, hy, hz], 0, tag)); };
  // floors: shallow end, slope (one ramp), deep end
  const fl = (z0, z1, top) => { b.box('poolTile', xc, top - 0.1, (z0 + z1) / 2, PW, 0.1, z1 - z0); col(xc, top - 0.1, (z0 + z1) / 2, PW / 2, 0.1, (z1 - z0) / 2, 'pool'); };
  fl(Q.z0, Q.sl0, Q.shallow); fl(Q.sl1, Q.z1, Q.deep);
  const ang = Math.atan2(Q.shallow - Q.deep, Q.sl1 - Q.sl0), L = Math.hypot(Q.sl1 - Q.sl0, Q.shallow - Q.deep), mz = (Q.sl0 + Q.sl1) / 2, my = (Q.shallow + Q.deep) / 2;
  b.box('poolTile', xc, my - Math.cos(ang) * 0.05 - 0.05, mz - Math.sin(ang) * 0.05, PW, 0.1, L, { rx: ang });
  if (ph) b.colliders.push(ph.addRamp([xc, Q.shallow, Q.sl0], [xc, Q.deep, Q.sl1], PW, 'pool-slope'));
  // walls (top = deck level); the west wall has the stair opening
  const OZ0 = -3.9, OZ1 = -2.7, OZC = (OZ0 + OZ1) / 2;
  const wall = (x0, x1, z0, z1) => { b.box('poolTile', (x0 + x1) / 2, Q.deep - 0.1, (z0 + z1) / 2, x1 - x0, T - Q.deep + 0.1, z1 - z0); col((x0 + x1) / 2, (T + Q.deep - 0.1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (T - Q.deep + 0.1) / 2, (z1 - z0) / 2, 'pool'); };
  wall(Q.x0 - W, Q.x1 + W, Q.z0 - W, Q.z0); wall(Q.x0 - W, Q.x1 + W, Q.z1, Q.z1 + W); wall(Q.x1, Q.x1 + W, Q.z0, Q.z1);
  wall(Q.x0 - W, Q.x0, Q.z0, OZ0); wall(Q.x0 - W, Q.x0, OZ1, Q.z1);
  const cp = (x0, x1, z0, z1) => b.box('coping', (x0 + x1) / 2, T, (z0 + z1) / 2, x1 - x0, 0.03, z1 - z0, { r: 0.008 });
  cp(Q.x0 - W, Q.x1 + W, Q.z0 - W, Q.z0); cp(Q.x0 - W, Q.x1 + W, Q.z1, Q.z1 + W); cp(Q.x1, Q.x1 + W, Q.z0, Q.z1); cp(Q.x0 - W, Q.x0, Q.z0, OZ0); cp(Q.x0 - W, Q.x0, OZ1, Q.z1);
  // the wide stone deck (top at 0.10) with colliders
  const dk = (x0, x1, z0, z1) => { b.box('deckTile', (x0 + x1) / 2, -0.05, (z0 + z1) / 2, x1 - x0, T + 0.05, z1 - z0, { r: 0.006 }); col((x0 + x1) / 2, (T - 0.6) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (T + 0.6) / 2, (z1 - z0) / 2, 'deck'); };
  dk(D.x0, D.x1, D.z0, Q.z0 - W); dk(D.x0, D.x1, Q.z1 + W, D.z1); dk(D.x0, Q.x0 - W, Q.z0 - W, Q.z1 + W); dk(Q.x1 + W, D.x1, Q.z0 - W, Q.z1 + W);
  // walk-in steps: 3 solid treads under one ramp, thin side guards, steel handrails
  const rise = (T - Q.shallow) / 4, tops = [T - rise, T - 2 * rise, T - 3 * rise];
  tops.forEach((y, i) => { const x0 = Q.x0 - W + i * 0.4; b.box('poolTile', x0 + 0.2, Q.shallow, OZC, 0.4, y - Q.shallow, OZ1 - OZ0); b.step(x0, x0 + 0.4, OZC - (OZ1 - OZ0) / 2, OZC + (OZ1 - OZ0) / 2, y); });
  if (ph) b.colliders.push(ph.addRamp([Q.x0 - W, T, OZC], [Q.x0 - W + 1.6, Q.shallow, OZC], OZ1 - OZ0 - 0.1, 'pool-steps'));   // on the nosing line from the deck edge to the floor (it lay half a riser low: a 9 cm lip at the deck held him ~1 s walking out)
  for (const zz of [OZ0 - 0.02, OZ1 + 0.02]) col(Q.x0 - W + 0.6, (T + Q.shallow) / 2, zz, 0.6, (T - Q.shallow) / 2, 0.02, 'pool');   // invisible: no further than the treads (swimmers hit it)
  for (const zz of [OZ0 - 0.05, OZ1 + 0.05]) { rod(b, 'steel', Q.x0 - W + 0.05, T, zz, Q.x0 - W + 0.05, T + 0.9, zz, 0.025); rod(b, 'steel', Q.x0 - W + 0.05, T + 0.9, zz, Q.x0 + 0.9, tops[2] + 0.9, zz, 0.025); rod(b, 'steel', Q.x0 + 0.9, tops[2] + 0.9, zz, Q.x0 + 0.9, Q.shallow, zz, 0.025); }
  // ladder on the east wall of the deep end
  for (const zz of [5.3, 5.9]) { rod(b, 'steel', Q.x1 - 0.1, Q.deep + 0.5, zz, Q.x1 - 0.1, T + 0.45, zz, 0.025); rod(b, 'steel', Q.x1 - 0.1, T + 0.45, zz, Q.x1 + W + 0.1, T + 0.45, zz, 0.025); rod(b, 'steel', Q.x1 + W + 0.1, T + 0.45, zz, Q.x1 + W + 0.1, T, zz, 0.025); }
  for (let k = 0; k < 5; k++) rod(b, 'steel', Q.x1 - 0.1, Q.deep + 0.8 + k * 0.4, 5.3, Q.x1 - 0.1, Q.deep + 0.8 + k * 0.4, 5.9, 0.02);
  col(Q.x1 - 0.1, (Q.deep + 0.5 + T) / 2, 5.6, 0.03, (T - Q.deep - 0.5) / 2, 0.33, 'pool');   // the ladder in the water is solid (swimmers went through it)
  // lane lines on the floor (dark blue, centre of each lane) with a T at both ends
  const lanes = [Q.x0 + 1.0, Q.x0 + 3.0, Q.x0 + 5.0];
  for (const x of lanes) {
    b.box('laneLine', x, Q.shallow + 0.002, (Q.z0 + 0.4 + Q.sl0) / 2, 0.24, 0.006, Q.sl0 - Q.z0 - 0.4);
    b.box('laneLine', x, Q.deep + 0.002, (Q.sl1 + Q.z1 - 0.4) / 2, 0.24, 0.006, Q.z1 - 0.4 - Q.sl1);
    b.box('laneLine', x, my + 0.004 * Math.cos(ang) - 0.003, mz + 0.004 * Math.sin(ang), 0.24, 0.006, L, { rx: ang });
    b.box('laneLine', x, Q.shallow + 0.002, Q.z0 + 0.4, 1.0, 0.006, 0.24); b.box('laneLine', x, Q.deep + 0.002, Q.z1 - 0.4, 1.0, 0.006, 0.24);
  }
  // lane ropes: a thin cord with floats (red at both ends, white in the middle), anchored in the walls
  const ropes = { axis: 'z', at: [Q.x0 + 2.0, Q.x0 + 4.0], lanes };
  for (const x of ropes.at) {
    b.cyl('laneRope', x, Q.surf + 0.045 - (PL - 0.1) / 2, zc, 0.007, 0.007, PL - 0.1, 5, { rx: Math.PI / 2, color: 0xe9e9e9 });   // cyl() lifts by h/2: the cord's centre = the floats' centre (surf + 0.045)
    for (let z = Q.z0 + 0.15; z < Q.z1 - 0.1; z += 0.2) { const end = z < Q.z0 + 3 || z > Q.z1 - 3; b.cyl('laneRope', x, Q.surf - 0.04, z, 0.055, 0.055, 0.17, 8, { rx: Math.PI / 2, color: end ? 0xd9322a : (Math.floor((z - Q.z0) / 0.2) % 2 ? 0xf2f2f2 : 0x2a62c8) }); }
  }
  // underwater lamps: emissive discs on the east / west / south walls (no real lights)
  for (const z of [-1.0, 2.0, 5.0]) { b.cyl('poolLamp', Q.x1 - 0.015, -0.6, z, 0.11, 0.11, 0.03, 18, { rz: Math.PI / 2 }); b.cyl('poolLamp', Q.x0 + 0.015, -0.6, z + 1.0, 0.11, 0.11, 0.03, 18, { rz: Math.PI / 2 }); }
  for (const x of [xc - 1.5, xc + 1.5]) b.cyl('poolLamp', x, -0.6, Q.z1 - 0.015, 0.11, 0.11, 0.03, 18, { rx: Math.PI / 2 });
  // loungers on the north deck, two on the south deck, side tables
  const lounger = (cx, cz, ry = 0) => {
    b.push(cx, T, cz, ry);
    b.box('woodDeck', 0, 0.12, 0, 1.9, 0.05, 0.62, { r: 0.01 }); for (const sx of [-0.85, 0.85]) for (const sz of [-0.26, 0.26]) b.box('woodDeck', sx, 0, sz, 0.05, 0.12, 0.05);
    b.box('cushion', 0.2, 0.17, 0, 1.3, 0.09, 0.56, { r: 0.04 }); b.box('cushion', -0.77, 0.2, 0, 0.55, 0.09, 0.56, { r: 0.04, rz: -0.9 }); b.box('woodDeck', -0.96, 0.17, 0, 0.04, 0.4, 0.6, { rz: -0.9 });
    b.col(0, 0, 0, 1.9, 0.5, 0.65, 'bench'); b.pop();
  };
  for (const x of [11.5, 13.9, 16.3]) lounger(x, -6.5, 0);
  b.box('woodDeck', 12.7, T, -6.5, 0.5, 0.45, 0.5, { r: 0.02 }); b.col(12.7, T, -6.5, 0.5, 0.45, 0.5, 'sidetable');
  b.box('woodDeck', 15.1, T, -6.5, 0.5, 0.45, 0.5, { r: 0.02 }); b.col(15.1, T, -6.5, 0.5, 0.45, 0.5, 'sidetable');
  b.cyl('steel', 18.0, T, -6.5, 0.03, 0.03, 2.3, 8); b.cyl('steel', 18.0, T, -6.5, 0.28, 0.3, 0.05, 16); b.colCyl(18.0, T, -6.5, 0.07, 2.3, 'post');
  b.cyl('parasolCloth', 18.0, T + 2.1, -6.5, 0.03, 1.5, 0.45, 16, { uv: 'keep' }); b.sph('steel', 18.0, T + 2.58, -6.5, 0.04, { ws: 6, hs: 4 });
  // outdoor shower on the east deck: a steel column with a rain head, a tap and a slatted foot grid
  b.box('woodDeck', 18.4, T, 3.0, 0.9, 0.03, 0.9); b.cyl('steel', 18.75, T, 3.35, 0.025, 0.025, 2.3, 10); b.cyl('steel', 18.62, T + 2.3, 3.35, 0.02, 0.02, 0.28, 8, { rz: Math.PI / 2 }); b.cyl('steel', 18.5, T + 2.3, 3.35, 0.15, 0.15, 0.025, 20);
  b.cyl('steel', 18.72, T + 1.05, 3.35, 0.012, 0.012, 0.12, 8, { rz: Math.PI / 2 }); b.colCyl(18.75, T, 3.35, 0.06, 2.3, 'post');
  // pergola over a seating group on the south deck
  const PG = { x0: 10.3, x1: 18.5, z0: 7.95, z1: 9.85, h: 2.6 };
  for (const x of [PG.x0, (PG.x0 + PG.x1) / 2, PG.x1]) for (const z of [PG.z0, PG.z1]) { b.box('woodDeck', x, T, z, 0.14, PG.h, 0.14); b.col(x, T, z, 0.14, PG.h, 0.14, 'post'); }
  for (const z of [PG.z0, PG.z1]) b.box('woodDeck', (PG.x0 + PG.x1) / 2, T + PG.h, z, PG.x1 - PG.x0 + 0.5, 0.2, 0.12);
  for (let x = PG.x0 - 0.2; x <= PG.x1 + 0.25; x += 0.42) b.box('woodDeck', x, T + PG.h + 0.2, (PG.z0 + PG.z1) / 2, 0.07, 0.1, PG.z1 - PG.z0 + 0.5);
  for (const x of [12.6, 16.2]) { b.box('woodDeck', x, T, 9.45, 1.7, 0.4, 0.7, { r: 0.02 }); b.box('cushion', x, T + 0.4, 9.45, 1.6, 0.1, 0.62, { r: 0.04 }); b.col(x, T, 9.45, 1.7, 0.5, 0.7, 'bench'); }
  b.box('woodDeck', 14.4, T, 9.45, 0.9, 0.38, 0.7, { r: 0.03 }); b.col(14.4, T, 9.45, 0.9, 0.38, 0.7, 'sidetable');
  const t = { x: 0, y: 0 };
  return {
    // ropes: the lane ropes along z (player.js keeps a swimmer off them, swimrace.js puts the rival in the middle of a lane)
    water: [{ box: new THREE.Box3(V3(Q.x0, Q.shallow, Q.z0), V3(Q.x1, Q.surf, Q.sl0 + 0.3)), surface: Q.surf, floor: Q.shallow, ropes },
            { box: new THREE.Box3(V3(Q.x0, Q.deep, Q.sl0 + 0.3), V3(Q.x1, Q.surf, Q.z1)), surface: Q.surf, floor: Q.deep, ropes }],
    update(dt) { t.x += dt * 0.011; t.y += dt * 0.017; waveNor.offset.set(t.x, t.y); },
    setNight(on) { lampMat.emissiveIntensity = on ? 3.2 : 1.3; },
  };
}

function modYard2(S, o2 = {}) {
  const P3 = !!o2.pool, PRO = !!o2.pro, BIG = !!o2.big;                     // stage 5 (pro): a real 2-lane rubber running track, the pull-up moved to the roof terrace
  const TP = PRO ? TRK5 : { X: TRK_X, Z0: TRK_Z0, Z1: TRK_Z1 }, tc = (t) => trackCentre(t, TP);
  const b = new Builder(S, BIG ? 'yard6' : PRO ? 'yard5' : P3 ? 'yard3' : 'yard2'), rnd = rng32(81), PD = BIG ? POOL6_DECK : POOL_DECK;
  b.mat('wood', { tex: 'brown_planks_03', tile: [1.0, 1.0], color: 0xbfae98, env: 'ext' });
  b.mat('soil', { color: 0x3a2a1f, rough: 1 });
  b.mat('stem', { color: 0x3f7a2c, rough: 0.8 });
  b.mat('flower', { color: 0xffffff, vcol: true, rough: 0.6 });
  b.mat('leaves', { map: S.leafTex, color: 0xd0e8a0, alphaTest: 0.45, side: THREE.DoubleSide, rough: 0.9 });
  b.mat('leafcore', { color: 0x244018, rough: 1 });
  b.mat('white', { color: 0xf2f2ee, rough: 0.45, metal: 0.2 });
  b.mat('net', { color: 0xffffff, transparent: true, opacity: 0.5, rough: 1, side: THREE.DoubleSide, cast: false });
  b.mat('stone', { tex: 'concrete_pavers_02', tile: [1.5, 1.5], color: 0xd6cfc4, cast: false });
  if (PRO) b.mat('trackRed', { tex: 'rubberized_track', tile: [2.0, 2.0], color: 0xffffff, normal: 1.3, cast: false, rough: 0.85 }); else b.mat('track', { tex: 'dirt_floor', tile: [1.6, 1.6], color: 0xd6aa84, rough: 1, normal: 1.4, cast: false });
  b.mat('lineWhite', { color: 0xf4f4f0, rough: 0.8, cast: false });
  if (PRO) b.mat('boardDark', { color: 0x14171b, rough: 0.5, metal: 0.2 });
  const startTex = b.trackTex(S.canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = '#e8402a'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10);
    g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 76px "Arial Hebrew", Arial, sans-serif'; g.fillStyle = '#fff'; g.fillText('קו זינוק', w / 2, h / 2 + 4);
  }));
  b.mat('startBanner', { map: startTex, rough: 0.7, cast: false });

  if (PRO) {
    // professional track: two 1.2 m lanes of red speckled rubber (Poly Haven rubberized_track), white lane lines, a start/finish line, a blank timing board. Flat, no colliders on the surface.
    const sweep = (key, o0, o1, y, uvk = 2.0) => {
      const N = 320, pos = [], uvs = [], idx = [], total = 4 * TP.X + 2 * Math.PI * ((TP.Z0 - TP.Z1) / 2);
      for (let i = 0; i <= N; i++) {
        const [x, z] = tc(i / N), [x2, z2] = tc((i + 0.01) / N), [x1, z1] = tc((i - 0.01) / N), tx = x2 - x1, tz = z2 - z1, tl = Math.hypot(tx, tz) || 1, nx = -tz / tl, nz = tx / tl;
        for (const o of [o0, o1]) { pos.push(x + nx * o, y, z + nz * o); uvs.push(i / N * total / uvk, o / uvk); }
        if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals();
      if (g.attributes.normal.getY(0) < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
      b.add(key, g, { uv: 'keep' });
    };
    sweep('trackRed', -0.6, 1.8, 0.014);
    for (const o of [-0.6, 0.6, 1.8]) sweep('lineWhite', o - 0.03, o + 0.03, 0.0165);
    b.box('lineWhite', 0, 0.0165, TP.Z0 + 0.6, 0.12, 0.004, 2.4);                                                        // start / finish line
    const zb = TP.Z0 + 2.35;
    for (const x of [0.1, 1.9]) { b.cyl('white', x, 0, zb, 0.04, 0.04, 1.55, 8); b.colCyl(x, 0, zb, 0.06, 1.55, 'post'); }
    b.box('boardDark', 1.0, 1.0, zb, 2.1, 0.62, 0.06, { r: 0.012 });                                                    // timing board (blank)
    for (const [dx, dy, w, h] of [[0, 0.32, 2.16, 0.03], [0, -0.32, 2.16, 0.03], [-1.08, 0, 0.03, 0.66], [1.08, 0, 0.03, 0.66]]) b.box('white', 1.0 + dx, 1.3 + dy, zb - 0.032, w, h, 0.012);
  } else {
  // the dirt track: a flat ribbon 1.2 m wide (visual only, no collider)
  const N = 240, pos = [], uvs = [], idx = [], total = 4 * TRK_X + 2 * Math.PI * ((TRK_Z0 - TRK_Z1) / 2);
  for (let i = 0; i <= N; i++) {
    const [x, z] = trackCentre(i / N), [x2, z2] = trackCentre((i + 0.01) / N), [x1, z1] = trackCentre((i - 0.01) / N);
    const tx = x2 - x1, tz = z2 - z1, tl = Math.hypot(tx, tz) || 1, nx = -tz / tl, nz = tx / tl;
    for (const side of [-1, 1]) { pos.push(x + nx * side * TRK_W / 2, 0.014, z + nz * side * TRK_W / 2); uvs.push(i / N * total / 1.6, (side + 1) * TRK_W / 2 / 1.6); }
    if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); tg.setIndex(idx); tg.computeVertexNormals();
  const nrm = tg.attributes.normal; if (nrm.getY(0) < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } tg.setIndex(idx); tg.computeVertexNormals(); }
  b.add('track', tg, { uv: 'keep' });
  // start line + a small gate with a banner (thin posts only)
  b.box('lineWhite', 0, 0.014, TRK_Z0, 0.14, 0.01, TRK_W);
  for (const dz of [-0.9, 0.9]) { b.cyl('white', 0, 0, TRK_Z0 + dz, 0.04, 0.04, 2.1, 8); b.colCyl(0, 0, TRK_Z0 + dz, 0.05, 2.1, 'post'); }
  b.box('white', 0, 2.05, TRK_Z0, 0.06, 0.06, 1.9);
  b.quad('startBanner', 0.035, 1.78, TRK_Z0, 1.6, 0.4, { ry: Math.PI / 2, uvRect: [0, 0, 1, 1] }); b.quad('startBanner', -0.035, 1.78, TRK_Z0, 1.6, 0.4, { ry: -Math.PI / 2, uvRect: [0, 0, 1, 1] });
  // path from the back steps to the start line
  for (let i = 0; i < 4; i++) b.box('stone', 1.2 - i * 0.4, 0, -8.9 - i * 0.35, 0.5, 0.025, 0.4, { ry: 0.3 * i + 0.2, r: 0.01 });
  }
  // flower beds along the back wall, garden bench inside the loop (the goal now stands on the front-lawn pitch, see lot2)
  const bed = (cx, cz, w, d, cols) => {
    b.box('wood', cx, 0, cz - d / 2 + 0.03, w, 0.38, 0.06); b.box('wood', cx, 0, cz + d / 2 - 0.03, w, 0.38, 0.06); b.box('wood', cx - w / 2 + 0.03, 0, cz, 0.06, 0.38, d); b.box('wood', cx + w / 2 - 0.03, 0, cz, 0.06, 0.38, d);
    b.box('soil', cx, 0.05, cz, w - 0.1, 0.3, d - 0.1);
    for (let i = 0; i < Math.floor(w * d * 14); i++) {
      const fx = cx + (rnd() - 0.5) * (w - 0.3), fz = cz + (rnd() - 0.5) * (d - 0.25), h = 0.25 + rnd() * 0.3;
      b.cyl('stem', fx, 0.36, fz, 0.006, 0.008, h, 5); b.sph('flower', fx, 0.36 + h, fz, 0.035 + rnd() * 0.02, { color: cols[Math.floor(rnd() * cols.length)], ws: 8, hs: 6 });
    }
    for (let i = 0; i < 5; i++) b.add('leaves', new THREE.IcosahedronGeometry(1, 1), { m: new THREE.Matrix4().makeTranslation(cx + (rnd() - 0.5) * (w - 0.4), 0.5, cz + (rnd() - 0.5) * (d - 0.3)).multiply(new THREE.Matrix4().makeScale(0.18, 0.12, 0.18)), uv: 'keep', uvScale: [2, 2] });
    b.col(cx, 0, cz, w, 0.38, d, 'flowerbed');
  };
  bed(-4.0, -7.2, 3.6, 0.8, [0xe83a5f, 0xf6c445, 0xffffff, 0xb06be8, 0xf08a3a]); bed(5.2, -7.2, 3.0, 0.8, [0xf6c445, 0xe83a5f, 0x6ba6f0, 0xffffff]);
  b.push(-9.5, 0, -13.0, 0);
  for (const sz of [-0.15, 0, 0.15]) b.box('wood', 0, 0.45, sz, 1.6, 0.035, 0.12, { r: 0.006 });
  for (const sy of [0.65, 0.78]) b.box('wood', 0, sy, -0.2, 1.6, 0.1, 0.03, { r: 0.006 });
  for (const sx of [-0.7, 0.7]) { b.box('wood', sx, 0, -0.15, 0.07, 0.9, 0.06); b.box('wood', sx, 0, 0.15, 0.07, 0.45, 0.06); b.box('wood', sx, 0.3, 0, 0.07, 0.04, 0.4); }
  b.col(0, 0, 0, 1.7, 0.9, 0.55, 'bench');
  b.pop();
  const pool = P3 ? (BIG ? addPool6(b, S) : addPool(b, S)) : null;
  b.finish();

  const track = []; const NT = PRO ? 12 : 8; for (let i = 0; i < NT; i++) { const [x, z] = tc(i / NT); track.push(V3(x, 0, z)); }
  // checkpoints evenly spaced along the loop, the first one is the start line
  const slots = { ...(PRO ? {} : { pullup: { pos: V3(-4.0, 0, -13.5), rotY: 0, size: [2.0, 2.0] } }), dips: { pos: V3(5.0, 0, -13.5), rotY: 0, size: [1.2, 1.0] }, trackStart: { pos: V3(0, 0, TP.Z0), rotY: Math.PI / 2, size: [1.2, 1.2] } };
  const nav = [order(77.01, 0.4, 0, -9.4)]; let o = 77.01;
  for (let i = 1; i <= 8; i++) { const [x, z] = tc(i * 0.125); nav.push(order(o += 0.01, x, 0, z)); }
  if (!PRO) nav.push(order(o += 0.01, -4.0, 0, -11.5), order(o += 0.01, -4.0, 0, -12.5));
  nav.push(order(o += 0.01, 5.0, 0, -12.0), order(o += 0.01, 5.0, 0, -12.5));
  if (BIG) {          // stage 6 pool trip: onto the deck, down the walk-in steps into the shallow end, back out, then once round the whole deck
    const T0 = POOL6.top, SH = POOL6.shallow, zs = -3.3; let q = 78;
    for (const [x, y, z] of [[9.0, 0, -9.0], [9.0, 0, zs], [10.6, T0, zs], [11.5, T0 - 0.1, zs], [12.4, -0.35, zs], [13.6, SH, zs], [13.6, SH, -2.0], [13.6, SH, zs], [12.4, -0.35, zs], [11.5, T0 - 0.1, zs], [10.6, T0, zs],
      [10.4, T0, 0.0], [10.4, T0, 6.0], [10.4, T0, 8.5], [14.4, T0, 8.5], [18.4, T0, 8.5], [18.4, T0, 4.0], [18.4, T0, -2.0], [18.4, T0, -7.5], [14.4, T0, -7.5], [10.4, T0, -7.5], [10.4, T0, zs], [9.0, 0, zs], [9.0, 0, -1.0]]) nav.push(order(q += 0.01, x, y, z));
  } else if (P3) {          // pool trip: down the steps into the shallow end, back out, then round the deck
    const T0 = POOL.top, SH = POOL.shallow; let q = 78;
    for (const [x, y, z] of [[9.5, 0, -9.0], [9.5, 0, -0.75], [11.0, T0, -0.75], [12.3, -0.4, -0.75], [14.0, SH, -0.75], [14.0, SH, 0.6], [13.0, SH, 0.6], [13.0, SH, -0.75], [12.3, -0.4, -0.75], [11.0, T0, -0.75],
      [10.9, T0, 2.1], [14.5, T0, 2.1], [18.7, T0, 2.1], [18.7, T0, -1.0], [18.7, T0, -4.2], [14.0, T0, -4.2], [11.0, T0, -4.2], [10.9, T0, -1.0], [9.5, 0, -1.0]]) nav.push(order(q += 0.01, x, y, z));
  }
  return {
    group: b.group, colliders: b.colliders, obstacles: b.obstacles, walls: b.walls, steps: b.steps, slots, track, water: pool?.water, update: pool?.update,
    rooms: [...(P3 ? [{ id: 'pool', name: 'הבריכה', floorY: 0.1, box: new THREE.Box3(V3(PD.x0, -1.6, PD.z0), V3(PD.x1, 8, PD.z1)) }] : []),
      { id: 'yard1', name: 'החצר האחורית', box: new THREE.Box3(V3(-LOT, -1, -LOT), V3(LOT, 8, EZ0)) },
      { id: 'yardE', name: 'החצר', box: new THREE.Box3(V3(EX1, -1, EZ0), V3(LOT, 8, EZ1)) },
    ],
    navPoints: nav,
    dispose() { b.dispose(); },
  };
}


// ================================================================== stage 3: second floor, stairs, balcony
const FU = 3.45, CU = 6.05, WTOP_U = 6.25, EAVE_U = 6.05;
const F3 = CU + 0.15, C3 = F3 + 2.75, W3 = C3 + 0.25, ZS3 = -0.5;       // stage 5: third floor (game room + trophy room) and the roof terrace; ZS3 = south wall of the two rooms
const ST3_BIAS = 0.035;
const ST3_T = 0.30, ST3_R = (F3 - FU) / 16, ST3_Z0 = 4.0, ST3_Z1 = ST3_Z0 - 16 * ST3_T;      // stairs second -> third floor: 16 risers of 17.2 cm, treads 30 cm = slope 29.8 degrees, from the front wall (z 4.0) to the trophy-room floor (z -0.8); the ramp runs on the nosing line

// a generic football poster: a floodlit stadium at night, an empty pitch and a ball in the grass (no crest, logo, team or player)
function stadiumPosterTex(S) {
  return S.canvasTex(600, 880, (g, w, h) => {
    const r = rng32(41), hz = h * 0.5;
    let gr = g.createLinearGradient(0, 0, 0, hz); gr.addColorStop(0, '#040914'); gr.addColorStop(0.6, '#10224a'); gr.addColorStop(1, '#27437a'); g.fillStyle = gr; g.fillRect(0, 0, w, hz + 2);
    g.fillStyle = 'rgba(255,255,255,0.8)'; for (let i = 0; i < 90; i++) { const x = r() * w, y = r() * hz * 0.55, s = r() * 1.6 + 0.4; g.globalAlpha = 0.25 + r() * 0.6; g.fillRect(x, y, s, s); } g.globalAlpha = 1;
    // stands: a dark bowl with lit seat rows
    g.fillStyle = '#0a1222'; g.beginPath(); g.moveTo(0, hz); g.lineTo(0, hz * 0.62); g.quadraticCurveTo(w * 0.5, hz * 0.5, w, hz * 0.62); g.lineTo(w, hz); g.fill();
    for (let row = 0; row < 7; row++) { const y = hz * 0.66 + row * hz * 0.045; g.fillStyle = row % 2 ? '#14213a' : '#1b2c4d'; g.fillRect(0, y, w, hz * 0.04); }
    for (let i = 0; i < 900; i++) { const x = r() * w, y = hz * 0.64 + r() * hz * 0.33; g.fillStyle = ['rgba(255,214,150,0.55)', 'rgba(150,190,255,0.5)', 'rgba(255,255,255,0.5)', 'rgba(220,70,70,0.4)'][Math.floor(r() * 4)]; g.fillRect(x, y, 2 + r() * 2, 2); }
    // floodlight masts + glare
    for (const fx of [0.1, 0.9, 0.3, 0.7]) {
      const x = w * fx, y = hz * (fx < 0.2 || fx > 0.8 ? 0.38 : 0.5);
      g.fillStyle = '#0a1222'; g.fillRect(x - 3, y, 6, hz - y);
      const rg = g.createRadialGradient(x, y, 2, x, y, 120); rg.addColorStop(0, 'rgba(255,252,235,1)'); rg.addColorStop(0.12, 'rgba(255,240,200,0.8)'); rg.addColorStop(0.5, 'rgba(180,200,255,0.18)'); rg.addColorStop(1, 'rgba(120,150,255,0)'); g.fillStyle = rg; g.fillRect(x - 130, y - 130, 260, 260);
      g.fillStyle = '#f5f2e6'; for (let a = 0; a < 3; a++) for (let b2 = 0; b2 < 3; b2++) g.fillRect(x - 12 + a * 9, y - 10 + b2 * 7, 6, 4);
    }
    // pitch: perspective stripes
    for (let i = 0; i < 12; i++) {
      const y0 = hz + (h - hz) * Math.pow(i / 12, 1.7), y1 = hz + (h - hz) * Math.pow((i + 1) / 12, 1.7), dark = 0.5 + 0.5 * i / 12;
      g.fillStyle = i % 2 ? `rgb(${Math.round(24 * dark + 6)},${Math.round(98 * dark + 14)},${Math.round(40 * dark + 8)})` : `rgb(${Math.round(30 * dark + 6)},${Math.round(116 * dark + 14)},${Math.round(48 * dark + 8)})`; g.fillRect(0, y0, w, y1 - y0 + 1);
    }
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, hz + (h - hz) * 0.12); g.lineTo(w, hz + (h - hz) * 0.12); g.stroke();          // far line
    g.beginPath(); g.ellipse(w * 0.5, hz + (h - hz) * 0.36, w * 0.34, (h - hz) * 0.1, 0, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(w * 0.1, hz + (h - hz) * 0.62); g.lineTo(w * 0.9, hz + (h - hz) * 0.62); g.stroke();
    const hg = g.createLinearGradient(0, hz - 4, 0, hz + 40); hg.addColorStop(0, 'rgba(180,210,255,0.35)'); hg.addColorStop(1, 'rgba(180,210,255,0)'); g.fillStyle = hg; g.fillRect(0, hz - 4, w, 44);
    // the ball, sitting in the grass
    const bx = w * 0.5, by = h * 0.8, br = 78;
    let sg = g.createRadialGradient(bx + 10, by + br * 0.95, 4, bx + 10, by + br * 0.95, br * 1.5); sg.addColorStop(0, 'rgba(0,0,0,0.6)'); sg.addColorStop(1, 'rgba(0,0,0,0)'); g.save(); g.translate(0, 0); g.scale(1, 0.32); g.fillStyle = sg; g.beginPath(); g.arc(bx + 10, (by + br * 0.95) / 0.32, br * 1.5, 0, 7); g.fill(); g.restore();
    const bg = g.createRadialGradient(bx - br * 0.35, by - br * 0.4, br * 0.1, bx, by, br); bg.addColorStop(0, '#ffffff'); bg.addColorStop(0.7, '#e6e6e0'); bg.addColorStop(1, '#8c8c88'); g.fillStyle = bg; g.beginPath(); g.arc(bx, by, br, 0, 7); g.fill();
    g.fillStyle = '#1b1b1d'; const pent = (cx, cy, rad, rot) => { g.beginPath(); for (let k = 0; k < 5; k++) { const a = rot + k * Math.PI * 2 / 5; g[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); } g.closePath(); g.fill(); };
    pent(bx - 6, by - 4, 24, -1.57); for (let k = 0; k < 5; k++) { const a = -1.57 + k * 1.2566 + 0.63; pent(bx - 6 + Math.cos(a) * 62, by - 4 + Math.sin(a) * 62, 13, a + 1.57); }
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2; g.beginPath(); g.arc(bx, by, br, 0, 7); g.stroke();
    const vg = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.5)'); g.fillStyle = vg; g.fillRect(0, 0, w, h);
  });
}
// folded drape: a plane with sine pleats (real folds), hanging from a rod; axis x, panel from xa to xb at depth z, top y1 down to y0
function drape(b, key, xa, xb, y0, y1, z, seed, side = 1) {
  const w = xb - xa, h = y1 - y0, nx = Math.max(10, Math.round(w / 0.025)), ny = 8, g = new THREE.PlaneGeometry(w, h, nx, ny), p = g.attributes.position, uv = g.attributes.uv, rnd = rng32(seed);
  const ph = rnd() * 6.28, per = 0.15 + rnd() * 0.03;
  for (let i = 0; i < p.count; i++) {
    const u = (p.getX(i) + w / 2) / w, v = (p.getY(i) + h / 2) / h, gather = 0.75 + 0.25 * v;        // pleats are deeper at the bottom
    p.setZ(i, side * (0.045 * gather * Math.sin(u * w / per * Math.PI * 2 + ph) + 0.012 * Math.sin(v * 5 + u * 9 + ph)));
    uv.setXY(i, u * w / 0.5, v * h / 0.5);
  }
  g.computeVertexNormals();
  b.add(key, g, { m: new THREE.Matrix4().makeTranslation((xa + xb) / 2, (y0 + y1) / 2, z), uv: 'keep' });
}

const ST_R = 3.0 / 17, ST_T = 0.30;                                      // 17 risers of 17.6 cm, 30 cm treads (slope 30.5 degrees)
const W1X = 3.45;                                                        // upstairs partition between Ido's room and the hall
const noCast = (b, ...keys) => keys.forEach((k) => { if (b.mats[k]) b.mats[k].userData.cast = false; });          // interior-only materials: no sun shadow (saves draw calls in the shadow pass)
function rod(b, key, x0, y0, z0, x1, y1, z1, r) {
  const d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  b.add(key, new THREE.CylinderGeometry(r, r, len, 8), { m: new THREE.Matrix4().compose(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), q, new THREE.Vector3(1, 1, 1)) });
}
function modUpstairs(S, o2 = {}) {
  const T3 = !!o2.third;
  const b = new Builder(S, T3 ? 'upstairs5' : 'upstairs3'), r = new Builder(S, 'roof'), rnd = rng32(131);
  stdMats(b);
  if (T3) {
    b.mat('deckWood', { tex: 'brown_planks_03', tile: [1.1, 1.1], color: 0xd2b894, rough: 0.8 });
    // clear display glass: almost no opacity head-on, strong env-map reflection at grazing angles (alpha grows with the Fresnel term), black body so nothing milky is added
    const gc = b.mat('glassCab', { color: 0x000000, rough: 0.0, transparent: true, opacity: 0.04, cast: false });
    gc.depthWrite = false; gc.envMap = S.scene.environment; gc.envMapIntensity = 1.8; S.interior.push(gc);
    gc.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'float frG = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 3.0);\n gl_FragColor = vec4(outgoingLight, clamp(diffuseColor.a + frG * 0.6, 0.0, 1.0));'); };
    r.mat('roofFlat', { tex: 'brushed_concrete_03', tile: 2.2, color: 0x6b6a68 }); r.mat('plinth', { tex: 'brushed_concrete_03', tile: 1.6, color: 0xc7c0b5 });
  }
  b.mat('books', { color: 0xffffff, vcol: true, rough: 0.7, env: 'int' });
  b.mat('plasterExt', { tex: 'painted_plaster_wall', tile: 2.4, color: 0xf0e2c6 });
  b.mat('ceiling', { tex: 'white_plaster_02', noMap: true, tile: [3, 3], color: 0xf4f1ea, env: 'int', normal: 0.4, noRough: true, rough: 0.95 });
  b.mat('lampShade', { color: 0xf1e2c4, emissive: 0xffd49a, ei: 1.1, rough: 0.9, side: THREE.DoubleSide });
  b.mat('plinth', { tex: 'brushed_concrete_03', tile: 1.6, color: 0xc7c0b5 });
  b.mat('glass', { color: 0xcfe2ee, rough: 0.05, transparent: true, opacity: 0.16, cast: false });
  b.mat('wallU1', { tex: 'painted_plaster_wall', noMap: true, tile: 2.4, color: 0xb9cde6, env: 'int', normal: 0.6, noRough: true, rough: 0.93 });
  b.mat('wallU2', { tex: 'painted_plaster_wall', noMap: true, tile: 2.4, color: 0xe6dcc6, env: 'int', normal: 0.6, noRough: true, rough: 0.93 });
  b.mat('fUpWood', { tex: 'herringbone_parquet', tile: [1.8, 1.8], color: 0xd8c4a8, env: 'int', cast: false, noRough: true, rough: 0.6 });
  b.mat('fUpTile', { tex: 'marble_01', tile: [1.8, 1.8], color: 0xfff6e6, env: 'int', cast: false, noRough: true, rough: 0.5 });
  b.mat('door', { tex: 'oak_veneer_01', tile: [1.6, 1.6], color: 0x4d6e5b, rough: 0.7, env: 'int' });
  b.mat('deck', { tex: 'brushed_concrete_03', tile: 1.4, color: 0xd8d1c6 });
  b.mat('bedding', { tex: 'fabric_pattern_07', noMap: true, tile: [0.5, 0.5], color: 0xe8e4da, rough: 1, env: 'int', normal: 1.5 });
  b.mat('blanket', { tex: 'fabric_pattern_07', noMap: true, tile: [0.4, 0.4], color: 0x2f5d8f, rough: 1, env: 'int', normal: 1.5 });
  b.mat('curtain', { tex: 'fabric_pattern_07', noMap: true, tile: [0.6, 0.6], color: 0x6b7f9a, rough: 1, env: 'int', normal: 1.8, side: THREE.DoubleSide });
  b.mat('gold', { color: 0xd6b13a, metal: 1, rough: 0.3, env: 'int', envK: 0.8 });
  b.mat('bagLeather', { tex: 'fabric_leather_01', tile: [0.45, 0.45], color: 0xa23a2c, rough: 0.5, env: 'int', normal: 1.3 });
  b.mat('ballM', { map: S.ballTex, rough: 0.55, env: 'int' });
  b.mat('posterNight', { map: b.trackTex(stadiumPosterTex(S)), rough: 0.6, env: 'int', cast: false });
  const scrTex = b.trackTex(S.canvasTex(256, 144, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#1b3a6b'); gr.addColorStop(1, '#0d1f3a'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(14, 14, 90, 8); g.fillStyle = 'rgba(255,255,255,0.35)'; for (let i = 0; i < 6; i++) g.fillRect(14, 34 + i * 16, 60 + (i * 37) % 120, 6); g.fillStyle = '#ff7a1a'; g.fillRect(w - 60, h - 26, 40, 14); }));
  b.mat('screenOn', { map: scrTex, emissive: 0xffffff, ei: 0.8, rough: 0.3, cast: false }); b.mats.screenOn.emissiveMap = scrTex;
  const netTex = b.trackTex(S.canvasTex(128, 128, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(235,235,225,0.95)'; g.lineWidth = 3; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 16, 0); g.lineTo(i * 16, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 16); g.lineTo(w, i * 16); g.stroke(); } })); netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping;
  b.mat('netBag', { map: netTex, alphaTest: 0.3, side: THREE.DoubleSide, rough: 1, cast: false, env: 'int' });
  r.mats.plasterExt = b.mats.plasterExt;
  r.mat('roofTile', { tex: 'clay_roof_tiles_02', tile: [1.8, 1.8], color: 0xcdb09e, normal: 1.3 });
  r.mat('roofRidge', { tex: 'clay_roof_tiles_02', tile: [0.9, 0.9], color: 0xb89a88 });
  r.mat('trim', { color: 0xf3f0e8, rough: 0.5 }); r.mat('metal', { color: 0x8a8c8e, metal: 0.9, rough: 0.35 });

  noCast(b, 'ceiling', 'wallU1', 'wallU2', 'trim', 'oak', 'bedding', 'blanket', 'bedding', 'blanket', 'curtain', 'gold', 'bagLeather', 'ballM', 'posterNight', 'frame', 'books', 'lampShade', 'oak', 'oakDark', 'frame', 'pot', 'soil', 'leaves', 'leafcore', 'posters', 'metal', 'lampGlow', 'door');
  const WU = (a, c, y0 = FU + 0.9) => ({ a, b: c, y0, y1: FU + 2.1, kind: 'window' }), DU = (a, c) => ({ a, b: c, y0: FU, y1: FU + DOORH, kind: 'door' });
  const runs = [
    { axis: 'x', c: 4.1, s0: -0.5, s1: 7.3, y0: 3.7, y1: WTOP_U, t: 0.2, ext: 1, base: FU, top: CU, collY0: FU, openings: [WU(0.0, 1.4), WU(1.8, 3.2), DU(4.9, 5.9)],
      skins: [{ off: 0.05, th: 0.1, mat: 'plasterExt', y0: 3.7 }, { off: -0.052, th: 0.104, mat: 'wallU1', y0: FU, s1: W1X, skirt: true }, { off: -0.052, th: 0.104, mat: 'wallU2', y0: FU, s0: W1X, skirt: true }] },
    { axis: 'x', c: -3.9, s0: -0.5, s1: 7.3, y0: 3.7, y1: WTOP_U, t: 0.2, ext: -1, base: FU, top: CU, collY0: FU, openings: [],
      skins: [{ off: -0.05, th: 0.1, mat: 'plasterExt', y0: 3.7 }, { off: 0.05, th: 0.1, mat: 'wallU1', y0: FU, s1: W1X, skirt: true }, { off: 0.05, th: 0.1, mat: 'wallU2', y0: FU, s0: W1X, skirt: true }] },
    { axis: 'z', c: 7.3, s0: -4.0, s1: 4.2, y0: 3.7, y1: WTOP_U, t: 0.2, ext: 1, base: FU, top: CU, collY0: FU, openings: [WU(2.2, 3.5), WU(-3.4, -2.4)],
      skins: [{ off: 0.05, th: 0.1, mat: 'plasterExt', y0: 3.7 }, { off: -0.052, th: 0.104, mat: 'wallU2', y0: FU, skirt: true }] },
    { axis: 'z', c: -0.5, s0: -4.0, s1: 4.2, y0: 3.7, y1: WTOP_U, t: 0.2, ext: -1, base: FU, top: CU, collY0: FU, openings: [],
      skins: [{ off: -0.05, th: 0.1, mat: 'plasterExt', y0: 3.7 }, { off: 0.05, th: 0.1, mat: 'wallU1', y0: FU, skirt: true }] },
    { axis: 'z', c: W1X, s0: -3.8, s1: 4.0, y0: FU, y1: CU, t: 0.12, ext: 0, base: FU, top: CU, collY0: FU, openings: [DU(-1.95, -1.1)],
      skins: [{ off: -0.03, th: 0.06, mat: 'wallU1', y0: FU, skirt: true }, { off: 0.03, th: 0.06, mat: 'wallU2', y0: FU, skirt: true }] },
  ];
  for (const run of runs) { wallRun(b, run); for (const op of run.openings) openingTrim(b, run, op); }

  // floor slab (core + finish) with the stairwell holes; ceiling over the ground-floor north strip
  const slab = (x0, x1, z0, z1, key) => { const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; b.box('ceiling', cx, CEIL, cz, w, FU - 0.02 - CEIL, d); b.box(key, cx, FU - 0.02, cz, w, 0.02, d); b.colliders.push(S.phys.addBox([cx, (CEIL + FU) / 2, cz], [w / 2, (FU - CEIL) / 2, d / 2], 0, 'floor')); };
  slab(-0.5, W1X, -3.9, 4.2, 'fUpWood'); slab(W1X, 6.25, -3.9, -2.0, 'fUpTile'); slab(W1X, 4.15, -2.0, -1.05, 'fUpTile'); slab(W1X, 6.25, -1.05, 4.2, 'fUpTile'); slab(6.25, 7.4, -3.9, -2.0, 'fUpTile'); slab(6.25, 7.4, 1.45, 4.2, 'fUpTile');
  b.box('ceiling', 3.35, CEIL, -4.95, 7.7, 0.1, 2.2); b.colliders.push(S.phys.addBox([3.35, CEIL + 0.05, -4.95], [3.85, 0.05, 1.1], 0, 'ceiling'));
  const ceilSlab = (x0, x1, z0, z1) => { const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; b.box('ceiling', cx, CU, cz, w, 0.1, d); b.colliders.push(S.phys.addBox([cx, CU + 0.05, cz], [w / 2, 0.05, d / 2], 0, 'ceiling')); };
  if (T3) { ceilSlab(-0.45, 3.5, -3.8, 4.0); ceilSlab(4.6, 7.15, -3.8, 4.0); ceilSlab(3.5, 4.6, -3.8, ST3_Z1 - 0.1); ceilSlab(3.5, 4.6, 3.3, 4.0); }       // a 1.1 x 4.2 m hole over the new stairs (x 3.5-4.6, z -0.9 to 3.3)
  else ceilSlab(-0.45, 7.15, -3.8, 4.0);
  b.box('plinth', 3.4, 3.15, 4.3, 7.8, 0.3, 0.3);                  // slab edge above the front wall

  // ---- stairs: flight A north along the east wall, landing in the NE corner, flight B west along the north wall
  const xA = 6.725, zB = -1.525, yk = (k) => FL + k * ST_R, yL = yk(9), z0 = 1.45;
  for (let k = 1; k <= 8; k++) {
    const zc = z0 - (k - 0.5) * ST_T, y = yk(k);
    b.box('wallU2', xA, FL, zc, 0.95, y - 0.04 - FL, ST_T); b.box('oak', xA, y - 0.04, zc + 0.015, 0.95, 0.04, ST_T + 0.03, { r: 0.006 });
    b.col(xA, FL, zc, 0.95, y - 0.12 - FL, ST_T, 'stairs'); b.step(xA - 0.475, xA + 0.475, zc - ST_T / 2, zc + ST_T / 2, y);
    if (k >= 2) b.col(6.235, y, zc, 0.04, 1.0, ST_T, 'stairrail');
  }
  b.box('wallU2', xA, FL, -1.475, 0.95, yL - 0.04 - FL, 1.05); b.box('oak', xA, yL - 0.04, -1.475, 0.95, 0.04, 1.05, { r: 0.006 }); b.step(xA - 0.475, xA + 0.475, -2.0, -0.95, yL);
  b.colliders.push(S.phys.addBox([xA, (FL + yL) / 2, -1.475], [0.475, (yL - FL) / 2, 0.525], 0, 'stairs'));
  for (let k = 10; k <= 16; k++) {
    const xc = 6.25 - (k - 9.5) * ST_T, y = yk(k);
    b.box('wallU2', xc, FL, zB, ST_T, y - 0.04 - FL, 0.95); b.box('oak', xc - 0.015, y - 0.04, zB, ST_T + 0.03, 0.04, 0.95, { r: 0.006 });
    b.col(xc, FL, zB, ST_T, y - 0.12 - FL, 0.95, 'stairs'); b.col(xc, y, -1.03, ST_T, 1.0, 0.04, 'stairrail'); b.step(xc - ST_T / 2, xc + ST_T / 2, zB - 0.475, zB + 0.475, y);
  }
  b.colliders.push(S.phys.addRamp([xA, FL, z0 + 0.15], [xA, yL, z0 + 0.15 - 9 * ST_T], 0.95, 'stairs-a'));
  b.colliders.push(S.phys.addRamp([6.25 + ST_T / 2, yL, zB], [6.25 - 7.5 * ST_T, FU, zB], 0.95, 'stairs-b'));
  // handrails (a wooden rail on posts along the open sides) + upstairs guard rails round the stairwell
  rod(b, 'oakDark', 6.22, FL + 0.95 + 0.05, z0 + 0.1, 6.22, yL + 0.95, z0 + 0.15 - 9 * ST_T, 0.028);
  for (let k = 1; k <= 9; k += 2) { const y = k <= 8 ? yk(k) : yL, z = k <= 8 ? z0 - (k - 0.5) * ST_T : -1.0; rod(b, 'oakDark', 6.22, y, z, 6.22, y + 0.9 + 0.05 * (k === 9 ? 0 : 1), z, 0.016); }
  rod(b, 'oakDark', 6.25, yL + 0.95, -1.02, 3.85, FU + 0.95, -1.02, 0.028);
  for (let k = 10; k <= 16; k += 2) { const xc = 6.25 - (k - 9.5) * ST_T; rod(b, 'oakDark', xc, yk(k), -1.02, xc, yk(k) + 0.93, -1.02, 0.016); }
  const guard = (x0, z0_, x1, z1_) => {
    const len = Math.hypot(x1 - x0, z1_ - z0_), alongX = Math.abs(z1_ - z0_) < 1e-6, mx = (x0 + x1) / 2, mz = (z0_ + z1_) / 2;
    if (alongX) { b.box('oakDark', mx, FU + 0.96, mz, len, 0.05, 0.07, { r: 0.012 }); b.box('oakDark', mx, FU + 0.06, mz, len, 0.04, 0.05); } else { b.box('oakDark', mx, FU + 0.96, mz, 0.07, 0.05, len, { r: 0.012 }); b.box('oakDark', mx, FU + 0.06, mz, 0.05, 0.04, len); }
    const n = Math.floor(len / 0.11); for (let i = 1; i < n; i++) { const t = i / n; b.box('metal', x0 + (x1 - x0) * t, FU + 0.08, z0_ + (z1_ - z0_) * t, 0.018, 0.9, 0.018); }
    if (alongX) b.col(mx, FU, mz, len, 1.0, 0.07, 'rail'); else b.col(mx, FU, mz, 0.07, 1.0, len, 'rail');
  };
  guard(6.25, -1.05, 6.25, 1.45); guard(6.25, 1.45, 7.2, 1.45); guard(4.45, -1.05, 6.25, -1.05); guard(4.15, -2.02, 7.2, -2.02);
  for (const [x, z] of [[6.25, -1.05], [6.25, 1.45], [4.45, -1.05], [4.15, -2.02], [7.2, 1.45]]) b.box('oakDark', x, FU, z, 0.09, 1.0, 0.09, { r: 0.01 });

  // ---- balcony over the porch (floor, columns, railing with colliders, door)
  b.box('ceiling', 5.4, CEIL, 5.05, 3.0, FU - 0.03 - CEIL, 1.7, { r: 0.01 }); b.box('plinth', 5.4, FU - 0.03, 5.05, 3.0, 0.03, 1.7);
  b.colliders.push(S.phys.addBox([5.4, (CEIL + FU) / 2, 5.05], [1.5, (FU - CEIL) / 2, 0.85], 0, 'balcony'));
  for (const x of [4.05, 6.75]) { b.box('trim', x, FL, 5.95, 0.12, FU - FL, 0.12, { r: 0.01 }); b.colCyl(x, FL, 5.95, 0.08, FU - FL, 'post'); }
  const bal = (x0, z0_, x1, z1_) => {
    const len = Math.hypot(x1 - x0, z1_ - z0_), alongX = Math.abs(z1_ - z0_) < 1e-6, mx = (x0 + x1) / 2, mz = (z0_ + z1_) / 2;
    if (alongX) { b.box('trim', mx, FU + 0.96, mz, len, 0.05, 0.08, { r: 0.01 }); b.box('trim', mx, FU + 0.06, mz, len, 0.04, 0.06); } else { b.box('trim', mx, FU + 0.96, mz, 0.08, 0.05, len, { r: 0.01 }); b.box('trim', mx, FU + 0.06, mz, 0.06, 0.04, len); }
    const n = Math.floor(len / 0.12); for (let i = 1; i < n; i++) { const t = i / n; b.box('trim', x0 + (x1 - x0) * t, FU + 0.08, z0_ + (z1_ - z0_) * t, 0.03, 0.9, 0.03); }
    if (alongX) b.col(mx, FU, mz, len, 1.0, 0.08, 'rail'); else b.col(mx, FU, mz, 0.08, 1.0, len, 'rail');
  };
  bal(3.9, 5.88, 6.9, 5.88); bal(3.92, 4.2, 3.92, 5.88); bal(6.88, 4.2, 6.88, 5.88);
  for (const [x, z] of [[3.92, 5.88], [6.88, 5.88], [3.92, 4.2], [6.88, 4.2]]) b.box('trim', x, FU, z, 0.1, 1.04, 0.1, { r: 0.012 });
  b.box('door', 6.4, FU, 3.93, 0.95, DOORH - 0.03, 0.045, { r: 0.004 }); b.col(6.4, FU, 3.93, 0.95, DOORH - 0.03, 0.045, 'door'); b.box('metal', 6.75, FU + 0.95, 3.9, 0.12, 0.025, 0.03);
  b.box('door', W1X + 0.1, FU, -2.4, 0.045, DOORH - 0.03, 0.9, { r: 0.004 }); b.col(W1X + 0.1, FU, -2.4, 0.045, DOORH - 0.03, 0.9, 'door');
  if (S.models.has('painted_wooden_chair_01')) {
    const cs = S.models.get('painted_wooden_chair_01').size;
    b.instances('painted_wooden_chair_01', 0, [{ x: 4.45, y: FU, z: 5.15, ry: Math.PI + 0.4 }, { x: 6.35, y: FU, z: 5.15, ry: Math.PI - 0.4 }], { cast: false, noTint: true });
    for (const [x, ry] of [[4.45, Math.PI + 0.4], [6.35, Math.PI - 0.4]]) { const q = Math.abs(Math.sin(ry)) > 0.7; b.col(x, FU, 5.15, q ? cs.z : cs.x, cs.y, q ? cs.x : cs.z, 'chair'); }
  }
  b.cyl('oak', 5.4, FU + 0.5, 5.45, 0.32, 0.32, 0.035, 20); b.cyl('oakDark', 5.4, FU, 5.45, 0.04, 0.04, 0.5, 8); b.colCyl(5.4, FU, 5.45, 0.32, 0.55, 'table');
  b.cyl('pot', 4.2, FU, 4.45, 0.18, 0.13, 0.32, 14); b.cyl('leafcore', 4.2, FU + 0.3, 4.45, 0.22, 0.04, 0.32, 8); b.colCyl(4.2, FU, 4.45, 0.2, 0.7, 'plant');

  // ---- Ido's new room (west of the partition)
  b.box('oak', 1.2, FU, -2.8, 1.5, 0.36, 2.0, { r: 0.02 }); b.box('oakDark', 1.2, FU, -3.77, 1.6, 1.0, 0.06, { r: 0.015 }); b.box('oakDark', 1.2, FU, -1.8, 1.55, 0.5, 0.05, { r: 0.015 });
  b.box('bedding', 1.2, FU + 0.34, -2.8, 1.44, 0.2, 1.92, { r: 0.07 });
  for (const dx of [-0.35, 0.35]) b.box('bedding', 1.2 + dx, FU + 0.54, -3.5, 0.55, 0.13, 0.38, { r: 0.06 });
  b.box('blanket', 1.2, FU + 0.5, -2.45, 1.46, 0.075, 1.0, { r: 0.035 });
  b.col(1.2, FU, -2.8, 1.5, 0.6, 2.0, 'bed');
  if (S.models.has('painted_wooden_nightstand')) {         // two of the same scanned nightstand: one instanced mesh per part (fewer draw calls)
    const ns = S.models.get('painted_wooden_nightstand').size;
    b.instances('painted_wooden_nightstand', 0, [{ x: 0.2, y: FU, z: -3.5, s: 0.9 }, { x: 2.2, y: FU, z: -3.5, s: 0.9 }], { cast: false, noTint: true });
    for (const x of [0.2, 2.2]) b.col(x, FU, -3.5, ns.x * 0.9, ns.y * 0.9, ns.z * 0.9, 'nightstand');
  }
  for (const x of [0.2, 2.2]) { b.cyl('metal', x, FU + 0.56, -3.5, 0.07, 0.07, 0.02, 12); b.cyl('metal', x, FU + 0.56, -3.5, 0.012, 0.012, 0.22, 8); b.cyl('lampShade', x, FU + 0.76, -3.5, 0.09, 0.13, 0.16, 16); }
  // desk with a computer (west wall) + chair
  b.box('oak', -0.05, FU + 0.72, 0.95, 0.7, 0.04, 1.5, { r: 0.012 });
  for (const sz of [-1, 1]) b.box('oak', -0.05, FU, 0.95 + sz * 0.7, 0.62, 0.72, 0.04); b.box('oak', -0.33, FU + 0.2, 0.95, 0.03, 0.5, 1.4);
  b.col(-0.05, FU, 0.95, 0.7, 0.76, 1.5, 'desk');
  b.box('frame', -0.05, FU + 0.76, 0.95, 0.2, 0.012, 0.3, { r: 0.004 }); b.box('frame', -0.2, FU + 0.77, 0.95, 0.04, 0.12, 0.04); b.box('frame', -0.2, FU + 0.89, 0.95, 0.03, 0.4, 0.68, { r: 0.008 });
  b.quad('screenOn', -0.182, FU + 1.09, 0.95, 0.64, 0.36, { ry: Math.PI / 2, uvRect: [0, 0, 1, 1] });
  b.box('frame', 0.12, FU + 0.76, 0.95, 0.16, 0.015, 0.42, { r: 0.004 }); b.box('frame', 0.2, FU + 0.76, 1.3, 0.05, 0.02, 0.08, { r: 0.008 });
  b.box('frame', -0.12, FU + 0.0, 0.55, 0.22, 0.45, 0.45, { r: 0.01 }); b.box('lampGlow', -0.012, FU + 0.38, 0.55, 0.01, 0.03, 0.2);
  if (S.models.has('mid_century_lounge_chair')) b.model('mid_century_lounge_chair', 0.78, FU, 0.95, -Math.PI / 2 + 0.3, { scale: 0.62, tag: 'chair', cast: false });
  // shelf with small trophies, net bag with a football, punching bag, rug
  if (S.models.has('wooden_bookshelf_worn')) b.model('wooden_bookshelf_worn', 2.9, FU, -3.52, 0, { fit: [0.9, 0.42], tag: 'shelf', cast: false });
  for (const [x, sc] of [[2.6, 1.3], [2.9, 1.0], [3.2, 1.2]]) { b.cyl('gold', x, FU + 1.38, -3.55, 0.05 * sc, 0.06 * sc, 0.025 * sc, 14); b.cyl('gold', x, FU + 1.405, -3.55, 0.012 * sc, 0.012 * sc, 0.07 * sc, 8); b.cyl('gold', x, FU + 1.475, -3.55, 0.055 * sc, 0.025 * sc, 0.1 * sc, 16); }
  b.sph('metal', -0.37, FU + 1.75, -1.2, 0.014, { ws: 6, hs: 4 }); rod(b, 'metal', -0.37, FU + 1.75, -1.2, -0.2, FU + 1.43, -1.2, 0.006);
  const bag = new THREE.Group(); bag.position.set(-0.2, FU + 1.28, -1.2);
  const ball = makeBall(S, b, 0, 0, 0, 0.12); const netM = b.mats.netBag; const net = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 9), netM); net.scale.set(1, 1.08, 1); net.position.y = 0.0; bag.add(ball); bag.add(net); b.group.add(bag);
  net.userData.shared = false;
  b.cyl('blanket', 1.7, FU, 0.0, 1.6, 1.6, 0.014, 40);
  // hanging punching bag in the south-east corner (leather, stitched bands, chain from a ceiling plate)
  const BX = 2.92, BZ = 3.42, BY = FU + 0.72;
  b.cyl('metal', BX, CU - 0.03, BZ, 0.1, 0.1, 0.03, 12);
  for (const [dx, dz] of [[0.07, 0], [-0.07, 0], [0, 0.07], [0, -0.07]]) rod(b, 'metal', BX + dx * 0.3, CU - 0.03, BZ + dz * 0.3, BX + dx * 0.1, FU + 1.72, BZ + dz * 0.1, 0.005);
  b.cyl('metal', BX, FU + 1.66, BZ, 0.06, 0.06, 0.06, 10);
  b.cyl('bagLeather', BX, BY, BZ, 0.17, 0.17, 0.95, 20); b.sph('bagLeather', BX, FU + 1.67, BZ, 0.17, { sy: 0.3, ws: 18, hs: 6 }); b.sph('bagLeather', BX, BY, BZ, 0.17, { sy: 0.3, ws: 18, hs: 6 });
  for (const hy of [0.12, 0.47, 0.82]) b.cyl('frame', BX, BY + hy, BZ, 0.174, 0.174, 0.018, 20);
  b.colCyl(BX, FU + 0.45, BZ, 0.24, 1.3, 'bag');
  for (const [a, c] of [[0.0, 1.4], [1.8, 3.2]]) {      // curtains on the front windows: a rod, rings and two pleated drapes each
    b.box('metal', (a + c) / 2, FU + 2.3, 3.9, c - a + 0.95, 0.025, 0.025);
    for (const sx of [a - 0.47, c + 0.47]) b.sph('metal', sx, FU + 2.3, 3.9, 0.025, { ws: 8, hs: 6 });
    drape(b, 'curtain', a - 0.45, a + 0.28, FU + 0.08, FU + 2.27, 3.9, Math.floor(a * 10 + 7));
    drape(b, 'curtain', c - 0.28, c + 0.45, FU + 0.08, FU + 2.27, 3.9, Math.floor(c * 10 + 3));
    for (let k = 0; k < 9; k++) for (const sx of [a - 0.45 + 0.09 * k, c - 0.28 + 0.09 * k]) b.cyl('metal', sx, FU + 2.27, 3.9, 0.016, 0.016, 0.014, 8, { rx: Math.PI / 2 });
  }
  // west wall: the football poster over the desk, a wall shelf (books, a ball, a small cup) further along, the desk lamp
  b.box('frame', -0.4 + 0.016, FU + 1.25, 0.95, 0.034, 1.06, 0.74, {});
  b.quad('posterNight', -0.4 + 0.0345, FU + 1.78, 0.95, 0.68, 1.0, { ry: Math.PI / 2, uvRect: [0, 0, 1, 1] });
  const SHX = -0.4 + 0.12;
  b.box('oak', SHX, FU + 1.45, 2.8, 0.24, 0.035, 1.5, { r: 0.01 });
  for (const sz of [2.15, 3.45]) b.box('metal', SHX - 0.09, FU + 1.34, sz, 0.015, 0.11, 0.18); for (const sz of [2.15, 3.45]) b.box('metal', SHX, FU + 1.415, sz, 0.2, 0.015, 0.03);
  { const cols = [0x2d5f8a, 0xb23a3a, 0xd0a23a, 0x3d7a4a, 0x6a4a8a, 0xc9c1b0, 0x8a5a3a]; let z = 2.1;
    for (let k = 0; k < 7; k++) { const bw = 0.028 + rnd() * 0.025, bh = 0.2 + rnd() * 0.07; b.box('books', SHX, FU + 1.4675, z + bw / 2, 0.17, bh, bw, { color: cols[k % cols.length] }); z += bw + 0.003; }
    b.box('books', SHX, FU + 1.4675, z + 0.1, 0.17, 0.035, 0.2, { color: 0x3a3f4a, ry: 0.05 }); b.box('books', SHX, FU + 1.5025, z + 0.1, 0.15, 0.03, 0.19, { color: 0xd0a23a, ry: -0.08 }); }
  b.sph('ballM', SHX, FU + 1.4675 + 0.11, 3.0, 0.11, { ws: 20, hs: 14, uv: 'keep' });
  trophy(b, SHX, FU + 1.4675, 3.3, 1.1);
  if (S.models.has('desk_lamp_arm_01')) b.model('desk_lamp_arm_01', -0.14, FU + 0.76, 1.58, -Math.PI / 2, { scale: 0.62, cast: false });

  const trophySpots = [];
  if (T3) {
    // ================= stage 5: third floor (game room + trophy room), roof terrace, the stairs up to them
    const win3 = (a, c, y0 = F3 + 0.9) => ({ a, b: c, y0, y1: F3 + 2.1, kind: 'window' }), door3 = (a, c, kind = 'door') => ({ a, b: c, y0: F3, y1: F3 + DOORH, kind });
    const runs3 = [
      { axis: 'x', c: -3.9, s0: -0.5, s1: 7.3, y0: WTOP_U, y1: W3, t: 0.2, ext: -1, base: F3, top: C3, collY0: F3, openings: [],
        skins: [{ off: -0.05, th: 0.1, mat: 'plasterExt', y0: WTOP_U }, { off: 0.05, th: 0.1, mat: 'wallU1', y0: F3, s1: W1X, skirt: true }, { off: 0.05, th: 0.1, mat: 'wallU2', y0: F3, s0: W1X, skirt: true }] },
      { axis: 'x', c: ZS3, s0: -0.5, s1: 7.3, y0: F3, y1: W3, t: 0.12, ext: 1, base: F3, top: C3, collY0: F3, openings: [door3(2.15, 3.25), door3(3.55, 4.55, 'open'), door3(5.6, 6.6)],
        skins: [{ off: 0.03, th: 0.06, mat: 'plasterExt', y0: F3 }, { off: -0.03, th: 0.06, mat: 'wallU1', y0: F3, s1: W1X, skirt: true }, { off: -0.03, th: 0.06, mat: 'wallU2', y0: F3, s0: W1X, skirt: true }] },
      { axis: 'z', c: 7.3, s0: -3.9, s1: ZS3 + 0.06, y0: WTOP_U, y1: W3, t: 0.2, ext: 1, base: F3, top: C3, collY0: F3, openings: [],
        skins: [{ off: 0.05, th: 0.1, mat: 'plasterExt', y0: WTOP_U }, { off: -0.05, th: 0.1, mat: 'wallU2', y0: F3, skirt: true }] },
      { axis: 'z', c: -0.5, s0: -3.9, s1: ZS3 + 0.06, y0: WTOP_U, y1: W3, t: 0.2, ext: -1, base: F3, top: C3, collY0: F3, openings: [win3(-3.1, -1.7)],
        skins: [{ off: -0.05, th: 0.1, mat: 'plasterExt', y0: WTOP_U }, { off: 0.05, th: 0.1, mat: 'wallU1', y0: F3, skirt: true }] },
      { axis: 'z', c: W1X, s0: -3.8, s1: ZS3, y0: F3, y1: C3, t: 0.12, ext: 0, base: F3, top: C3, collY0: F3, openings: [door3(-2.7, -1.8)],
        skins: [{ off: -0.03, th: 0.06, mat: 'wallU1', y0: F3, skirt: true }, { off: 0.03, th: 0.06, mat: 'wallU2', y0: F3, skirt: true }] },
    ];
    for (const run of runs3) { wallRun(b, run); for (const op of run.openings) openingTrim(b, run, op); }
    const zR = -3.8, zS = ZS3 - 0.06, zc3 = (zR + zS) / 2, dz3 = zS - zR;
    b.box('ceiling', 3.4, C3, zc3, 7.6, 0.1, dz3); b.colliders.push(S.phys.addBox([3.4, C3 + 0.05, zc3], [3.8, 0.05, dz3 / 2], 0, 'ceiling'));
    r.box('roofFlat', 3.4, W3 - 0.08, (-4.0 + ZS3) / 2, 8.1, 0.14, ZS3 + 4.0 + 0.1); b.colliders.push(S.phys.addBox([3.4, W3 - 0.01, (-4.0 + ZS3) / 2], [4.05, 0.07, (ZS3 + 4.0 + 0.1) / 2], 0, 'roof'));
    for (const [cx, cz, w, d] of [[3.4, -4.0, 8.1, 0.14], [-0.6, (-4.0 + ZS3) / 2, 0.14, ZS3 + 4.0 + 0.1], [7.4, (-4.0 + ZS3) / 2, 0.14, ZS3 + 4.0 + 0.1], [3.4, ZS3 + 0.05, 8.1, 0.14]]) r.box('plinth', cx, W3 + 0.06, cz, w, 0.22, d);
    // floors: warm wood in the game room, marble in the trophy room; the terrace decks (planks) sit on the second-floor ceiling slab
    const floor3 = (x0, x1, z0, z1, key) => { const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; b.box(key, cx, CU + 0.1, cz, w, F3 - CU - 0.1, d); b.colliders.push(S.phys.addBox([cx, (CU + 0.1 + F3) / 2, cz], [w / 2, (F3 - CU - 0.1) / 2, d / 2], 0, 'floor')); };
    const zW = ZS3 + 0.06;
    floor3(-0.4, 3.45, zR, zW, 'fUpWood'); floor3(3.45, 3.55, zR, zW, 'fUpTile'); floor3(4.55, 7.2, zR, zW, 'fUpTile'); floor3(3.55, 4.55, zR, ST3_Z1, 'fUpTile');
    floor3(-0.4, 3.45, zW, 4.0, 'deckWood'); floor3(4.6, 7.2, zW, 4.0, 'deckWood'); floor3(3.45, 4.6, 3.3, 4.0, 'deckWood');
    // railings 1.1 m (colliders all along the open edges and round the stairwell): oak top rail, steel balusters
    const rail3 = (x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0), ax = Math.abs(z1 - z0) < 1e-6, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, H = 1.1;
      if (ax) { b.box('oakDark', mx, F3 + H - 0.04, mz, len, 0.05, 0.07, { r: 0.01 }); b.box('metal', mx, F3 + 0.08, mz, len, 0.03, 0.04); b.col(mx, F3, mz, len, H, 0.07, 'rail'); }
      else { b.box('oakDark', mx, F3 + H - 0.04, mz, 0.07, 0.05, len, { r: 0.01 }); b.box('metal', mx, F3 + 0.08, mz, 0.04, 0.03, len); b.col(mx, F3, mz, 0.07, H, len, 'rail'); }
      const n = Math.max(2, Math.floor(len / 0.11)); for (let i = 0; i <= n; i++) { const t = i / n; b.box('metal', x0 + (x1 - x0) * t, F3 + 0.08, z0 + (z1 - z0) * t, 0.018, H - 0.12, 0.018); }
      for (let i = 0; i <= Math.ceil(len / 1.6); i++) { const t = Math.min(1, i * 1.6 / len); b.box('metal', x0 + (x1 - x0) * t, F3, z0 + (z1 - z0) * t, 0.05, H, 0.05); }
    };
    rail3(-0.34, ZS3 + 0.1, -0.34, 3.94); rail3(-0.34, 3.94, 7.14, 3.94); rail3(7.14, 3.94, 7.14, ZS3 + 0.1);                      // west, south, east edges
    rail3(3.45, ZS3 + 0.1, 3.45, 3.3); rail3(4.6, ZS3 + 0.1, 4.6, 3.3); rail3(3.45, 3.3, 4.6, 3.3);                                // round the stairwell
    // stairs: treads 2-16 (tread 1 is the hall floor, tread 17 the trophy-room floor), 1.0 m wide at x 3.55-4.55, from the front wall up to the trophy room (slope 29.8 deg).
    // The lower part is a closed (solid) stair, the upper part an open oak stair on two stringers so the hall corridor passes underneath. ONE ramp on the nosing line.
    const slopeA = Math.atan2(ST3_R, ST3_T);
    for (let k = 2; k <= 16; k++) {
      const zs = ST3_Z0 - (k - 1) * ST3_T, zc = zs - ST3_T / 2, y = FU + (k - 1) * ST3_R;
      b.box('oak', 4.05, y - 0.05, zc + 0.012, 1.0, 0.05, ST3_T + 0.04, { r: 0.006 }); b.box('wallU2', 4.05, y - ST3_R, zs - 0.01, 1.0, ST3_R, 0.02); b.step(3.55, 4.55, zc - ST3_T / 2, zc + ST3_T / 2, y, zc > 0.45 ? 9 : 0.06);
      if (zc > 0.45) { b.box('wallU2', 4.05, FU, zc, 1.0, y - 0.05 - FU, ST3_T - 0.02); if (y - 0.12 > FU + 0.02) b.colliders.push(S.phys.addBox([4.05, (FU + y - 0.12) / 2, zc], [0.5, (y - 0.12 - FU) / 2, ST3_T / 2 - 0.01], 0, 'stairs-c')); }
    }
    for (const x of [3.575, 4.525]) { const zm = (0.45 + ST3_Z1) / 2, lenS = (0.45 - ST3_Z1) / Math.cos(slopeA) + 0.1; b.box('oakDark', x, FU + (ST3_Z0 - zm) * ST3_R / ST3_T - 0.2, zm, 0.05, 0.3, lenS, { rx: slopeA }); }
    b.colliders.push(S.phys.addRamp([4.05, FU - ST3_BIAS, ST3_Z0], [4.05, F3 - ST3_BIAS, ST3_Z1], 1.0, 'stairs-c'));      // the capsule rides ~3.5 cm above a 30-degree slab (round bottom + skin) so the slab sits that much lower: the feet then follow the nosing line
    const Ly = (z) => FU + (ST3_Z0 - z) * ST3_R / ST3_T;
    rod(b, 'oakDark', 4.6, Ly(3.7) + 0.92, 3.7, 4.6, Ly(ST3_Z1) + 0.92, ST3_Z1, 0.028);
    for (let k = 3; k <= 16; k += 2) { const z = ST3_Z0 - (k - 0.5) * ST3_T; rod(b, 'oakDark', 4.6, Ly(z) - 0.02, z, 4.6, Ly(z) + 0.92, z, 0.016); }
    rod(b, 'oakDark', 3.5, Ly(3.7) + 0.9, 3.7, 3.5, Ly(ST3_Z1) + 0.9, ST3_Z1, 0.025);                      // wall handrail

    // ---- game room (west): sofa facing the TV wall, two scanned leather ottomans, throw pillows, rug, plants
    const xs = [0.7, 2.3];
    b.box('oakDark', 1.5, F3, -3.74, 2.5, 2.3, 0.07); for (let x = 0.3; x < 2.75; x += 0.1) b.box('oak', x, F3 + 0.05, -3.69, 0.05, 2.2, 0.03);             // slatted TV wall
    b.box('frameBlack', 1.5, F3 + 0.95, -3.66, 1.75, 1.0, 0.05, { r: 0.012 }); b.quad('screenOn', 1.5, F3 + 1.45, -3.633, 1.66, 0.93, { uvRect: [0, 0, 1, 1] });
    b.box('oakDark', 1.5, F3, -3.55, 2.2, 0.42, 0.42, { r: 0.015 }); b.col(1.5, F3, -3.55, 2.2, 0.42, 0.42, 'tvcab'); b.box('frameBlack', 0.9, F3 + 0.42, -3.55, 0.35, 0.06, 0.25); b.box('frameBlack', 1.45, F3 + 0.42, -3.55, 0.12, 0.04, 0.25);
    b.cyl('blanket', 1.3, F3, -2.4, 1.3, 1.3, 0.014, 40);
    if (S.models.has('sofa_03')) { b.model('sofa_03', 1.2, F3, -1.4, Math.PI, { fit: [1.9, 0.95], cast: false }); b.col(1.2, F3, -1.4, 1.9, 0.85, 0.95, 'sofa'); }
    if (S.models.has('Ottoman_01')) { b.instances('Ottoman_01', 0, [{ x: 0.7, y: F3, z: -2.5, ry: 0.3, s: 0.8 }, { x: 1.8, y: F3, z: -2.6, ry: -0.2, s: 0.8 }], { cast: false, noTint: true }); for (const [x, z] of [[0.7, -2.5], [1.8, -2.6]]) b.colCyl(x, F3, z, 0.34, 0.5, 'pouf'); }
    if (S.models.has('throw_pillows_01')) { b.model('throw_pillows_01', 0.62, F3 + 0.42, -1.5, 0.4, { scale: 0.75, cast: false }); }
    shelfUnit(b, -0.07, F3, -3.64, 0, 0.62, 1.6, 0.3, 5, rnd);
    plant(b, 3.05, F3, -0.55, 1.0); b.colCyl(3.05, F3, -0.55, 0.26, 1.2, 'plant');
    pendant(b, 1.5, -2.1, 0.7, 0.2, C3); ceilingLight(b, 1.5, -2.1, 12, 9, 0xffe2b8, true, C3);

    // ---- trophy room (east): a glass-front display cabinet on the north wall with five lit shelves, floating shelves on the east wall, a bench, framed (blank) certificates
    const CX0 = 3.7, CX1 = 7.1, CZ = -3.8, CD = 0.42, spots = trophySpots, shelfY = [0.08, 0.55, 1.02, 1.49, 1.96];
    b.box('frame', (CX0 + CX1) / 2, F3, CZ + 0.02, CX1 - CX0, 2.55, 0.04);
    for (const x of [CX0 - 0.02, CX1 + 0.02]) b.box('frame', x, F3, CZ + CD / 2, 0.04, 2.55, CD);
    b.box('oakDark', (CX0 + CX1) / 2, F3 + 2.55, CZ + CD / 2, CX1 - CX0 + 0.1, 0.05, CD + 0.04);
    for (const sy of shelfY) { b.box('oak', (CX0 + CX1) / 2, F3 + sy - 0.035, CZ + CD / 2, CX1 - CX0, 0.035, CD - 0.02); if (sy > 0.1) b.box('lampGlow', (CX0 + CX1) / 2, F3 + sy - 0.05, CZ + CD - 0.07, CX1 - CX0 - 0.1, 0.012, 0.025); }
    b.box('glassCab', (CX0 + CX1) / 2, F3 + 0.1, CZ + CD + 0.01, CX1 - CX0, 2.4, 0.01); for (const x of [CX0, 4.55, 5.4, 6.25, CX1]) b.box('metal', x, F3 + 0.08, CZ + CD + 0.015, 0.02, 2.44, 0.025);
    for (const x of [5.0, 5.85]) b.box('metal', x, F3 + 1.0, CZ + CD + 0.03, 0.012, 0.22, 0.014);
    b.col((CX0 + CX1) / 2, F3, CZ + CD / 2, CX1 - CX0 + 0.1, 2.55, CD + 0.04, 'shelf');
    const order5 = [3, 2, 4, 1, 0];          // eye-level shelves first: the game fills the first eight spots
    for (const si of order5) for (let i = 0; i < 6; i++) spots.push({ pos: V3(4.0 + i * 0.55 + (si % 2 ? 0.0 : 0.05), F3 + shelfY[si], CZ + CD / 2 + 0.01), rotY: 0 });
    for (const y of [1.05, 1.75]) { b.box('oak', 7.06, F3 + y - 0.035, -2.9, 0.26, 0.035, 1.3, { r: 0.008 }); b.box('lampGlow', 7.17, F3 + y - 0.05, -2.9, 0.02, 0.012, 1.2); for (const z of [-3.4, -2.4]) b.box('metal', 7.14, F3 + y - 0.12, z, 0.14, 0.015, 0.03); for (const z of [-3.3, -2.9, -2.5]) spots.push({ pos: V3(7.04, F3 + y, z), rotY: -Math.PI / 2 }); }
    b.col(7.06, F3 + 0.95, -2.9, 0.28, 0.9, 1.3, 'shelf');
    for (const x of [4.2, 5.0, 5.8, 6.6]) { b.cyl('lampGlow', x, C3 - 0.03, -3.15, 0.055, 0.055, 0.03, 12); }
    b.box('oakDark', 5.4, F3, -2.0, 1.9, 0.44, 0.46, { r: 0.02 }); b.box('leather', 5.4, F3 + 0.44, -2.0, 1.8, 0.07, 0.42, { r: 0.03 }); b.col(5.4, F3, -2.0, 1.9, 0.52, 0.46, 'bench');
    for (const [x, z, ry] of [[5.1, ZS3 - 0.1, Math.PI], [5.5, ZS3 - 0.1, Math.PI]]) { b.box('frame', x, F3 + 1.35, z, 0.34, 0.45, 0.03, { r: 0.004 }); b.quad('trim', x, F3 + 1.575, z - 0.016, 0.26, 0.37, { ry }); }
    pendant(b, 5.4, -2.0, 0.8, 0.2, C3); ceilingLight(b, 5.4, -2.0, 14, 10, 0xffeacc, true, C3);

    // ---- roof terrace: planters along the south rail, a steel-framed lounge corner on the east deck
    for (const x of [4.95, 5.9, 6.5]) { b.box('oakDark', x, F3, 3.72, 0.9, 0.42, 0.36, { r: 0.02 }); b.box('soil', x, F3 + 0.4, 3.72, 0.8, 0.04, 0.28); plant(b, x, F3 + 0.4, 3.72, 0.7); b.col(x, F3, 3.72, 0.9, 0.5, 0.36, 'planter'); }
    b.box('oak', 6.8, F3 + 0.42, 1.8, 0.6, 0.05, 1.3, { r: 0.01 }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('metal', 6.8 + sx * 0.24, F3, 1.8 + sz * 0.55, 0.04, 0.42, 0.04); b.col(6.8, F3, 1.8, 0.6, 0.47, 1.3, 'table');
  }

  // ---- hall: bench, plants, framed art slot
  if (T3) b.box('blanket', 5.5, FU, 1.5, 1.2, 0.014, 4.0, { r: 0.004 }); else b.box('blanket', 5.0, FU, 1.4, 1.4, 0.014, 4.2, { r: 0.004 });
  pendant(b, 5.0, 1.0, 0.8, 0.2, CU); pendant(b, 5.0, -3.0, 0.8, 0.2, CU);
  ceilingLight(b, 1.6, 0.4, 20, 15, 0xffe2b8, true, CU); ceilingLight(b, 5.4, 1.9, 16, 12, 0xffe2b8, true, CU); ceilingLight(b, 5.2, -3.0, 10, 8, 0xffe2b8, false, CU);

  // ---- upper roof (gable along x) over the second floor (stage 5 has the third floor + terrace instead)
  if (!T3) {
  const thD = 24 * Math.PI / 180, halfU = 4.8, riseU = halfU * Math.tan(thD), ridgeU = EAVE_U + riseU, slopeU = halfU / Math.cos(thD), RZU = 0.1, xcU = 3.45, lenU = 8.9;
  for (const sgn of [1, -1]) {
    const zE = RZU + sgn * halfU, zm = (zE + RZU) / 2, ym = (EAVE_U + ridgeU) / 2, n = [0, Math.cos(thD), sgn * Math.sin(thD)];
    r.box('roofTile', xcU, ym - n[1] * 0.06 - 0.06, zm - n[2] * 0.06, lenU, 0.12, slopeU + 0.12, { rx: sgn * thD });
    r.box('trim', xcU, EAVE_U - 0.17, zE + sgn * 0.04, lenU, 0.22, 0.04); r.cyl('metal', xcU, EAVE_U - 0.07 - lenU / 2, zE + sgn * 0.07, 0.05, 0.05, lenU - 0.2, 10, { rz: Math.PI / 2 });
    S.phys && b.colliders.push(S.phys.addRamp([xcU, EAVE_U, zE], [xcU, ridgeU, RZU], lenU, 'roof'));
  }
  r.cyl('roofRidge', xcU, ridgeU - lenU / 2, RZU, 0.19, 0.19, lenU + 0.1, 8, { rz: Math.PI / 2 });
  for (const x0 of [-0.6, 7.2]) {
    const sh = new THREE.Shape(); sh.moveTo(-4.2, WTOP_U - 0.05); sh.lineTo(4.0, WTOP_U - 0.05); sh.lineTo(-RZU, ridgeU - 0.14); sh.closePath();
    r.add('plasterExt', new THREE.ExtrudeGeometry(sh, { depth: 0.2, bevelEnabled: false }), { m: new THREE.Matrix4().makeTranslation(x0, 0, 0).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)) });
  }
  }
  b.finish(); r.finish(); r.group.name = 'roof'; b.group.add(r.group);

  const spot = (x, z, nx, nz, id, w, h) => PS(x, z, nx, nz, id, w, h, FU + 1.5), spot3 = (x, z, nx, nz, id, w, h) => PS(x, z, nx, nz, id, w, h, F3 + 1.5);
  let nav = [
    order(22.01, 6.72, FL, 2.6), order(22.02, 6.72, FL, 1.7), order(22.03, 6.72, yL, -1.4), order(22.04, 6.0, yL, -1.5), order(22.05, 3.95, FU, -1.5), order(22.06, 2.8, FU, -1.5), order(22.07, 1.9, FU, -1.1), order(22.08, 1.9, FU, 2.0),
    order(22.09, 2.8, FU, -1.5), order(22.1, 3.95, FU, -1.5), order(22.11, 4.0, FU, -0.4), order(22.12, 5.0, FU, 2.4), order(22.13, 5.4, FU, 3.8), order(22.14, 5.4, FU, 4.9), order(22.15, 5.4, FU, 3.5), order(22.16, 4.0, FU, -0.4),
    order(22.17, 3.95, FU, -1.5), order(22.18, 6.0, yL, -1.5), order(22.19, 6.72, yL, -1.4), order(22.2, 6.72, FL, 1.7), order(22.21, 6.72, FL, 2.6)];
  if (T3) {          // the hall route avoids the new stairs (x 3.55-4.55, z -0.2 .. 3.95); then up to the third floor: trophy room, terrace east, game room, terrace west (pull-up), and back down
    const yS = (z) => FU + Math.min(F3 - FU, Math.max(0, (ST3_Z0 - z) / (16 * ST3_T) * (F3 - FU)));
    let q = 22.1; const P = (x, y, z) => nav.push(order(q += 0.0004, x, y, z));
    nav = nav.filter((n) => n.order < 22.105 || n.order > 22.165);
    P(4.1, FU, -0.75); P(5.2, FU, -0.75); P(5.2, FU, 1.0); P(5.3, FU, 3.0); P(5.4, FU, 3.8); P(5.4, FU, 4.9); P(5.4, FU, 3.75); P(4.9, FU, 3.75); P(4.05, FU, 3.7);
    P(4.05, yS(1.5), 1.5); P(4.05, yS(0.0), 0.0); P(4.05, F3, -1.2); P(5.0, F3, -1.4); P(6.1, F3, -1.4); P(6.1, F3, -0.7); P(6.1, F3, 0.8); P(6.1, F3, 2.8); P(5.2, F3, 2.8); P(5.2, F3, 1.0); P(6.1, F3, 0.5); P(6.1, F3, -0.7); P(5.0, F3, -1.4);
    P(4.1, F3, -2.1); P(3.0, F3, -2.1); P(2.8, F3, -1.2); P(2.7, F3, -0.7); P(2.7, F3, 0.2); P(1.5, F3, 0.4); P(1.5, F3, 0.9); P(0.4, F3, 1.0); P(0.4, F3, 3.3); P(2.9, F3, 3.3); P(2.9, F3, 1.0); P(2.7, F3, 0.2); P(2.7, F3, -0.7); P(2.8, F3, -1.2); P(3.0, F3, -2.1); P(4.1, F3, -1.8); P(4.05, F3, -1.2);
    P(4.05, yS(0.0), 0.0); P(4.05, yS(1.5), 1.5); P(4.05, FU, 3.7); P(4.9, FU, 3.75); P(5.2, FU, 1.0); P(5.0, FU, -0.75); P(4.1, FU, -0.75);
  }
  return {
    group: b.group, colliders: b.colliders, obstacles: b.obstacles, walls: b.walls, steps: b.steps, lights: b.lights || [], navPoints: nav,
    slots: T3 ? { pullup: { pos: V3(1.5, F3, 2.1), rotY: Math.PI, size: [2.0, 2.0] } } : {},
    trophySpots: T3 ? trophySpots : undefined,
    photoSpots: [spot(W1X - 0.06, 0.8, -1, 0, 'bedroom3', 1.4, 1.1), spot(-0.4, -2.4, 1, 0, 'bedroom3', 1.3, 1.1), spot(5.2, -3.8, 0, 1, 'hall3', 1.6, 1.1),
      ...(T3 ? [PS(7.2, 0.4, -1, 0, 'hall3', 1.2, 0.8, FU + 1.5), spot3(-0.4, -1.7, 1, 0, 'lounge5', 0.9, 0.9), spot3(W1X - 0.06, -3.25, -1, 0, 'lounge5', 0.7, 0.8), spot3(7.2, -1.2, -1, 0, 'trophy5', 1.2, 0.8)] : [spot(W1X + 0.06, 2.0, 1, 0, 'hall3', 1.6, 1.1)])],
    rooms: [{ id: 'bedroom3', name: 'החדר של עידו', box: new THREE.Box3(V3(-0.4, FU - 0.1, -3.8), V3(W1X - 0.06, CU, 4.0)) }, { id: 'hall3', name: 'מסדרון', box: new THREE.Box3(V3(W1X + 0.06, FU - 0.4, -3.8), V3(7.2, CU, 4.0)) },
      { id: 'balcony3', name: 'מרפסת', box: new THREE.Box3(V3(3.9, FU - 0.1, 4.2), V3(6.9, CU, 5.9)) },
      ...(T3 ? [{ id: 'lounge5', name: 'חדר משחקים', box: new THREE.Box3(V3(-0.4, F3 - 0.1, -3.8), V3(W1X - 0.06, C3, ZS3 - 0.06)) }, { id: 'trophy5', name: 'חדר גביעים', box: new THREE.Box3(V3(W1X + 0.06, F3 - 0.1, -3.8), V3(7.2, C3, ZS3 - 0.06)) },
        { id: 'terrace5', name: 'מרפסת הגג', floorY: F3, box: new THREE.Box3(V3(-0.4, F3 - 0.1, ZS3 + 0.06), V3(7.2, F3 + 4, 4.0)) }] : [])],
    dispose() { b.dispose(); r.dispose(); },
  };
}

// @@MODULES-END

// ================================================================== API
const STAGES = { 1: ['lot', 'house1_shell', 'living1', 'bedroom1', 'kitchen1', 'yard1'], 2: ['lot2', 'house2_shell', 'living2', 'gym2', 'bedroom1', 'kitchen1', 'yard2'],
  3: ['lot3', 'house3_shell', 'living3', 'gym2', 'storage1', 'kitchen3', 'upstairs3', 'yard3'],
  4: ['lot4', 'house3_shell', 'living4', 'gym4', 'storage1', 'kitchen4', 'upstairs3', 'yard3'],
  5: ['lot5', 'house3_shell', 'living4', 'gym4', 'storage1', 'kitchen4', 'upstairs5', 'yard5'],
  6: ['lot6', 'house3_shell', 'living6', 'gym6', 'storage1', 'kitchen4', 'upstairs5', 'yard6'] };
const MODULES = { lot: modLot, house1_shell: modShell, living1: modLiving, kitchen1: modKitchen, bedroom1: modBedroom, yard1: modYard,
  lot2: (S) => modLot(S, { gym: true }), house2_shell: (S) => modShell(S, { gym: true }), living2: (S) => modLiving(S, { gym: true }), gym2: modGym, yard2: modYard2,
  lot3: (S) => modLot(S, { gym: true, pool: true }), lot4: (S) => modLot(S, { gym: true, pool: true, annex: true }), lot5: (S) => modLot(S, { gym: true, pool: true, annex: true, trk5: true }), yard5: (S) => modYard2(S, { pool: true, pro: true }), lot6: (S) => modLot(S, { gym: true, pool: true, annex: true, trk5: true, est: true }), yard6: (S) => modYard2(S, { pool: true, pro: true, big: true }), gym6: (S) => modGym(S, { aero: true, pro: true }), living6: (S) => modLiving(S, { gym: true, lux: true, lux4: true, est: true }), gym4: (S) => modGym(S, { aero: true }), living4: (S) => modLiving(S, { gym: true, lux: true, lux4: true }), kitchen4: (S) => modKitchen(S, { lux: true, lux4: true }), house3_shell: (S) => modShell(S, { tall: true }), living3: (S) => modLiving(S, { gym: true, lux: true }), kitchen3: (S) => modKitchen(S, { lux: true }),
  storage1: modStorage, upstairs3: modUpstairs, upstairs5: (S) => modUpstairs(S, { third: true }), yard3: (S) => modYard2(S, { pool: true }) };

export async function createHouse({ scene, phys, renderer, quality, contactShadows }) {
  const S = await makeShared({ scene, phys, renderer, quality });
  const root = new THREE.Group(); root.name = 'house'; scene.add(root);
  const built = new Map();
  const house = {
    group: root, slots: {}, navPoints: [], rooms: [], obstacles: [], walls: [], stage: 0, S, STAGES, MODULES,
    spawn: { pos: V3(DX, 0, 12.0), rotY: Math.PI },
  };
  const agg = () => {
    house.slots = {}; house.rooms = []; house.obstacles = []; house.walls = []; house.track = []; house.photoSpots = []; house.trophySpots = []; house.pitch = null; house.cones = null; house.water = []; house.steps = []; house.lamps = []; const nav = [];
    for (const m of built.values()) {
      Object.assign(house.slots, m.slots); house.rooms.push(...(m.rooms || [])); house.obstacles.push(...(m.obstacles || [])); house.walls.push(...(m.walls || []));
      nav.push(...(m.navPoints || [])); if (m.track) house.track = m.track; if (m.photoSpots) house.photoSpots.push(...m.photoSpots); if (m.trophySpots) house.trophySpots.push(...m.trophySpots); if (m.pitch) house.pitch = m.pitch; if (m.cones) house.cones = m.cones; if (m.water) house.water.push(...m.water); if (m.steps) house.steps.push(...m.steps); if (m.lamps) house.lamps.push(...m.lamps);
    }
    house.navPoints = nav.sort((a, c) => a.order - c.order);
  };
  // every module makes all its lights; only as many as quality allows stay visible, picked by a per-stage priority list
  // (the same lights whether the stage was reached directly or from an earlier stage)
  const LIGHT_PRIO = { 1: ['living1', 'living1', 'bedroom1', 'kitchen1', 'kitchen1'], 2: ['gym2', 'living2', 'gym2', 'gym2', 'kitchen1', 'bedroom1', 'living2', 'kitchen1'],
    3: ['gym2', 'living3', 'upstairs3', 'gym2', 'upstairs3', 'kitchen3', 'storage1', 'gym2', 'living3', 'kitchen3'],
    4: ['gym4', 'gym4', 'living4', 'upstairs3', 'gym4', 'upstairs3', 'kitchen4', 'gym4', 'storage1', 'living4', 'kitchen4', 'gym4'],
    5: ['gym4', 'upstairs5', 'upstairs5', 'living4', 'upstairs5', 'gym4', 'kitchen4', 'gym4', 'upstairs5', 'storage1', 'living4', 'kitchen4'],
    6: ['gym6', 'upstairs5', 'upstairs5', 'living6', 'upstairs5', 'gym6', 'kitchen4', 'gym6', 'upstairs5', 'storage1', 'living6', 'kitchen4'] };
  const applyLights = (n) => {
    const pool = {}; for (const [id, m] of built) { pool[id] = (m.lights || []).slice(); for (const l of pool[id]) l.visible = false; }
    let left = Math.max(0, (quality?.maxLights ?? 4) - 1);
    for (const id of LIGHT_PRIO[n] || [...built.keys()]) { if (left <= 0) break; const l = pool[id]?.shift(); if (l) { l.visible = true; left--; } }
  };
  // visible tread under (x, z) for a point whose invisible ramp is at yRamp (the porch ramp runs up to ~9 cm under the treads, the others 0..one riser over them); null = no stair there
  house.moduleGroup = (id) => built.get(id)?.group;
  house.stepAt = (x, z, yRamp) => {
    for (const s of house.steps) if (x >= s[0] && x <= s[1] && z >= s[2] && z <= s[3] && s[4] <= yRamp + 0.15 && s[4] >= yRamp - 0.3) return s;
    return null;
  };
  house.stepTop = (x, z, yRamp) => house.stepAt(x, z, yRamp)?.[4] ?? null;
  house.interiorMaterial = (m, k = INT_ENV) => { S.interiorEnv(m, k); return m; };      // low sky-environment light for materials the game adds inside the house (photo frames etc.)
  house.lightOwners = () => { const o = {}; for (const [id, m] of built) o[id] = (m.lights || []).filter((l) => l.visible).length; return o; };
  let night = false;
  house.night = false;
  house.setNight = (on) => { night = !!on; house.night = night; for (const m of built.values()) m.setNight?.(night); };      // stage 6: floodlights, bollards, underwater lamps and skylights follow the game's day/night
  // switching the 4 mast lights on changes the light count, which makes three.js build a second set of shader programs (seconds of stall on the first night frame).
  // Start building them in the background right after the upgrade (parallel shader compile, no frame stall): the lights are on only for the synchronous part of the call.
  const warmNight = () => {
    if (!renderer?.compileAsync) return Promise.resolve();
    const ls = []; root.traverse((o) => { if (o.isSpotLight && o.userData.mast) ls.push([o, o.visible, o.intensity]); });
    if (!ls.length) return Promise.resolve();
    for (const [l] of ls) { l.visible = true; l.intensity = 1; }
    // three's compileAsync polls program.isReady() on every compiled material and threw (uncaught) when one had no program yet
    // ("Cannot read properties of undefined (reading 'isReady')", stage 6 bot, 19 Dec): the same parallel compile, polled safely here
    let p;
    try {
      const mats = renderer.compile(scene, new THREE.PerspectiveCamera());
      p = new Promise((resolve) => {
        const check = () => {
          for (const m of mats) { const prog = renderer.properties.get(m)?.currentProgram; if (!prog || !prog.isReady || prog.isReady()) mats.delete(m); }
          if (!mats.size) resolve(); else setTimeout(check, 50);
        };
        setTimeout(check, 10);
      });
    } catch (e) { p = Promise.resolve(); }
    for (const [l, v, i] of ls) { l.visible = v; l.intensity = i; }
    return p.catch(() => {});
  };
  house.nightWarm = null;
  let needCapture = false;      // mirrors are captured on the next update: by then the game has put its machines in the gym
  house.setStage = async (n) => {
    const want = STAGES[n]; if (!want) throw new Error('unknown stage ' + n);
    for (const [id, m] of [...built]) if (!want.includes(id)) {
      root.remove(m.group); m.colliders.forEach((c) => phys.remove(c)); m.dispose(); built.delete(id);
    }
    for (const id of want) if (!built.has(id) && MODULES[id]) {
      const m = MODULES[id](S);
      root.add(m.group); built.set(id, m); if (night) m.setNight?.(true);
    }
    agg(); house.stage = n; applyLights(n); needCapture = true; house.setContactShadows(house.contactShadows);
    house.nightWarm = n >= 6 ? warmNight() : null;
    return house;
  };
  // fake contact shadows (soft dark decals under furniture and along wall bases): on when no GTAO pass exists (?post=0, low quality, the lab); the game's GTAO pass already darkens corners
  const gtao = quality?.level !== 'low' && new URLSearchParams(location.search).get('post') !== '0';
  house.contactShadows = contactShadows ?? !gtao;
  house.setContactShadows = (on) => { house.contactShadows = on; root.traverse((o) => { if (o.name && o.name.endsWith(':ao')) o.visible = on; }); };
  const INDOOR = ['living1', 'kitchen1', 'bedroom1', 'gym2', 'aero4', 'storage1', 'bedroom3', 'hall3', 'lounge5', 'trophy5'];
  house.roomAt = (p) => {
    for (const r of house.rooms) if (INDOOR.includes(r.id) && r.box.containsPoint(p)) return r.name;
    if (p.x > EX0 && p.x < EX1 && p.z > EZ0 && p.z < EZ1 && p.y > FL - 0.6 && p.y < CEIL + 0.3) {      // doorways / thresholds: nearest indoor room
      let best = null, bd = 1e9;
      for (const r of house.rooms) if (INDOOR.includes(r.id)) { const q = r.box, dx = Math.max(q.min.x - p.x, 0, p.x - q.max.x), dz = Math.max(q.min.z - p.z, 0, p.z - q.max.z), d = dx * dx + dz * dz; if (d < bd) { bd = d; best = r; } }
      if (best) return best.name;
    }
    for (const r of house.rooms) if (r.box.containsPoint(p)) return r.name;
    return Math.abs(p.x) < LOT && Math.abs(p.z) < LOT ? 'החצר' : '';
  };
  house.update = (dt, t) => {
    if (needCapture && renderer) { needCapture = false; for (const m of built.values()) m.capture?.(renderer, scene); }
    if (S.interior.length && S.interior[0].envMap !== scene.environment) for (const m of S.interior) m.envMap = scene.environment;
    windUniforms.windT.value = t;
    for (const m of built.values()) m.update?.(dt, t);
  };
  house.dispose = () => {
    for (const [id, m] of built) { root.remove(m.group); m.colliders.forEach((c) => phys.remove(c)); m.dispose(); }
    built.clear(); scene.remove(root); S.leafTex.dispose(); S.ballTex.dispose(); S.posterTex.dispose(); S.gymPosterTex.dispose();
  };
  return house;
}
