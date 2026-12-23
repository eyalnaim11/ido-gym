// Shared kit of the house builders: layout constants, textures + scanned models, the Builder (merges static geometry per material), walls, openings, basic furniture.
// Used by house.js (stages 1-3, lot, yards, gym) and the villa modules (villa.js, rooms-*.js).
// module. Visible stairs have no colliders: each flight gets one invisible phys.addRamp().
import * as THREE from 'three';
import { castLite } from './shadowlite.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { addWind, matte, windUniforms } from './wind.js';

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
// villa pack: loaded only when a stage from 4 up is built (preloaded in the background at stage 3)
const VILLA_TEXTURES = ['stone_tile_wall', 'japanese_cedar_planks', 'granite_tile', 'natural_walnut_veneer', 'white_oak_veneer', 'slab_tiles', 'oak_wood_planks', 'large_floor_tiles_02'];
const VILLA_MODELS = {
  modern_wooden_cabinet: { indoor: true }, modern_ceiling_lamp_01: { indoor: true }, steel_frame_shelves_03: { indoor: true }, ceramic_vase_03: { indoor: true }, ceramic_vase_04: { indoor: true }, potted_plant_02: { indoor: true },
  horse_statue_01: { indoor: true }, marble_bust_01: { indoor: true }, dartboard: { indoor: true }, metal_stool_01: { indoor: true }, dining_chair_02: { indoor: true }, standing_picture_frame_01: { indoor: true }, wooden_display_shelves_01: { indoor: true }, modern_coffee_table_02: { indoor: true },
  stone_fire_pit: { indoor: false }, outdoor_table_chair_set_01: { indoor: false }, covered_car: { indoor: false },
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
  const loadTex = (list) => Promise.all(list.map(async (n) => {
    if (cache.has(n)) return;
    const [map, nor, rough] = await Promise.all([load(`${n}/diff.jpg`, true), load(`${n}/nor.jpg`, false), load(`${n}/rough.jpg`, false)]);
    cache.set(n, { map, nor, rough });
  }));
  await loadTex(TEXTURES);
  // models: loaded once, normalised (feet on y=0, centred on x/z), cloned per placement (geometry + materials are shared and never disposed per module)
  const modelBase = new URL('../assets/models/', import.meta.url).href, gl = new GLTFLoader(), models = new Map();
  const loadModels = (list) => Promise.all(Object.entries(list).map(async ([id, o]) => {
    if (models.has(id)) return;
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
  await loadModels(MODELS);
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
  let villa = null;
  S.loadVilla = () => villa ||= Promise.all([loadTex(VILLA_TEXTURES), loadModels(VILLA_MODELS)]).then(() => { for (const id of Object.keys(VILLA_MODELS)) { const m = models.get(id); if (m?.indoor) for (const mat of m.mats) S.interiorEnv(mat, INT_ENV); } }).catch((e) => { villa = null; throw e; });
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
    const m = new THREE.MeshStandardMaterial({ color: Array.isArray(s.color) ? 0xffffff : s.color ?? 0xffffff, roughness: s.rough ?? (s.tex ? 1 : 0.8), metalness: s.metal ?? 0 });
    if (Array.isArray(s.color)) m.color.setRGB(...s.color);          // linear factors, may be > 1 to lighten a dark scan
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
      const parts = list.map((g) => g.attributes.position.count);          // vertex count of every added piece: the building film puts them up one by one
      const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (!merged) throw new Error('merge failed for ' + this.name + '/' + key);
      if (list.length > 1) list.forEach((g) => g.dispose());
      const m = this.mats[key];
      const mesh = new THREE.Mesh(merged, m);
      mesh.userData.parts = parts;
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
  if (op.raw) return;                                        // the module draws this opening itself
  if (b.villa && (op.kind === 'window' || o.ext)) return villaOpening(b, o, op);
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


const FU = 3.45, CU = 6.05, WTOP_U = 6.25, EAVE_U = 6.05;
const F3 = CU + 0.15, C3 = F3 + 2.75, W3 = C3 + 0.25, ZS3 = -0.5;       // stage 5: third floor (game room + trophy room) and the roof terrace; ZS3 = south wall of the two rooms
const ST3_BIAS = 0.035;
const ST3_T = 0.30, ST3_R = (F3 - FU) / 16, ST3_Z0 = 4.0, ST3_Z1 = ST3_Z0 - 16 * ST3_T;      // stairs second -> third floor: 16 risers of 17.2 cm, treads 30 cm = slope 29.8 degrees, from the front wall (z 4.0) to the trophy-room floor (z -0.8); the ramp runs on the nosing line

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

// ================================================================== villa style (stages 4-6): materials, dark aluminium glazing, glass railings, light lines
// clear glass that mirrors the sky at grazing angles only (outside faces); interior faces use plain 'glass'
function skyGlass(b, key, k = 1, base = 0.12, grow = 0.75) {
  const m = b.mat(key, { color: 0x0c1418, rough: 0.02, transparent: true, opacity: base, cast: false });
  m.envMapIntensity = k;
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'float frG = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 2.2);\n gl_FragColor = vec4(outgoingLight * (1.0 + 1.5 * frG), clamp(diffuseColor.a + frG * ' + grow.toFixed(2) + ', 0.0, 0.92));'); };
  return m;
}
function villaMats(b, r = null) {
  b.villa = true; if (r) r.villa = true;
  b.mat('plasterExt', { tex: 'painted_plaster_wall', noMap: true, tile: 3.0, color: 0xf3f1ec, normal: 0.35, noRough: true, rough: 0.88 });
  b.mat('stone', { tex: 'stone_tile_wall', tile: [2.2, 2.2], color: 0xfff0cf, normal: 1.1 });
  b.mat('cedar', { tex: 'japanese_cedar_planks', tile: [1.5, 1.5], color: [0.62, 0.78, 0.98], normal: 0.9 });
  b.mat('pave', { tex: 'stone_tile_wall', tile: [3.4, 3.4], color: 0xfff4e4, cast: false, normal: 0.7 });
  b.mat('alu', { color: 0x1d1f22, metal: 0.55, rough: 0.42 });
  b.mat('plinth', { tex: 'brushed_concrete_03', tile: 1.6, color: 0x8d8c8a });
  b.mat('led', { color: 0xfff1da, emissive: 0xffd7a0, ei: 0.7, cast: false });
  b.mat('glass', { color: 0xcfe2ee, rough: 0.05, transparent: true, opacity: 0.07, cast: false });
  skyGlass(b, 'glassOut', 1.0, 0.14);
  if (r) { r.mats.plasterExt = b.mats.plasterExt; r.mats.alu = b.mats.alu; r.mats.cedar = b.mats.cedar; r.mats.led = b.mats.led; r.mats.stone = b.mats.stone; r.mat('roofFlat', { tex: 'brushed_concrete_03', tile: 2.2, color: 0x77767a }); }
}
const villaNight = (b) => (on) => { b.mats.led.emissiveIntensity = on ? 3.4 : 0.7; };
// one glazed panel in the plane of a wall: slim dark frame, n panes, optional transom heights; ext = +1 / -1 = which way the outside is
function glazing(b, axis, c, a, bb, y0, y1, ext, n = 0, transoms = []) {
  const w = bb - a, fw = 0.05, dp = 0.09, N = n || Math.max(1, Math.round(w / 1.35)), m = (a + bb) / 2;
  const P = (s, y, ws, h, d = dp) => { if (axis === 'x') b.box('alu', s, y, c, ws, h, d); else b.box('alu', c, y, s, d, h, ws); };
  P(a + fw / 2, y0, fw, y1 - y0); P(bb - fw / 2, y0, fw, y1 - y0); P(m, y0, w, fw); P(m, y1 - fw, w, fw);
  for (let i = 1; i < N; i++) P(a + w * i / N, y0, 0.045, y1 - y0, dp - 0.02);
  for (const t of transoms) P(m, t - 0.03, w, 0.06, dp - 0.01);
  const ryO = axis === 'x' ? (ext > 0 ? 0 : Math.PI) : ext * Math.PI / 2, ryI = ryO + Math.PI, h = y1 - y0 - fw * 2, cy = (y0 + y1) / 2, e = ext * 0.006;
  if (axis === 'x') { b.quad('glassOut', m, cy, c + e, w - fw * 2, h, { ry: ryO }); b.quad('glass', m, cy, c - e, w - fw * 2, h, { ry: ryI }); }
  else { b.quad('glassOut', c + e, cy, m, w - fw * 2, h, { ry: ryO }); b.quad('glass', c - e, cy, m, w - fw * 2, h, { ry: ryI }); }
}
function villaOpening(b, o, op) {
  const { axis, c, t } = o, a = op.a, bb = op.b, y0 = op.y0, y1 = op.y1, w = bb - a, m = (a + bb) / 2, ex = o.ext || 1;
  if (op.kind === 'window') {
    glazing(b, axis, c - ex * 0.03, a, bb, y0, y1, ex, op.n, op.transoms);
    if (y0 > (o.base ?? FL) + 0.3) { const s = ex * (t / 2 + 0.03); if (axis === 'x') b.box('alu', m, y0 - 0.02, c + s - ex * 0.05, w, 0.025, 0.16); else b.box('alu', c + s - ex * 0.05, y0 - 0.02, m, 0.16, 0.025, w); }
    return;
  }
  const P = (s, y, ws, h) => { if (axis === 'x') b.box('alu', s, y, c, ws, h, t + 0.03); else b.box('alu', c, y, s, t + 0.03, h, ws); };
  P(a + 0.02, y0, 0.05, y1 - y0); P(bb - 0.02, y0, 0.05, y1 - y0); P(m, y1 - 0.04, w, 0.06);
}
// frameless glass balustrade: base channel, glass, slim top rail, a collider; key = glass material
function glassRail(b, x0, z0, x1, z1, y, h = 1.02, key = 'glassOut', metal = 'alu') {
  const len = Math.hypot(x1 - x0, z1 - z0), ax = Math.abs(z1 - z0) < 1e-6, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  const B = (k, yy, hh, d) => { if (ax) b.box(k, mx, yy, mz, len, hh, d); else b.box(k, mx, yy, mz, d, hh, len); };
  B(metal, y, 0.07, 0.05); B(key, y + 0.07, h - 0.1, 0.014); B(metal, y + h - 0.035, 0.035, 0.045);
  const n = Math.max(1, Math.round(len / 1.4)); for (let i = 1; i < n; i++) { const t = i / n; b.box(metal, x0 + (x1 - x0) * t, y + 0.07, z0 + (z1 - z0) * t, ax ? 0.012 : 0.02, h - 0.1, ax ? 0.02 : 0.012); }
  if (ax) b.col(mx, y, mz, len, h, 0.07, 'rail'); else b.col(mx, y, mz, 0.07, h, len, 'rail');
}
// sloped glass panel + handrail along a stair (points on the nosing line)
function stairGlass(b, x0, y0, z0, x1, y1, z1, h = 0.95, key = 'glassIn', metal = 'alu') {
  const g = new THREE.BufferGeometry(), B = 0.06, T = h - 0.04;
  const p = [x0, y0 + B, z0, x1, y1 + B, z1, x1, y1 + T, z1, x0, y0 + T, z0], nx = z0 - z1, nz = x1 - x0, l = Math.hypot(nx, nz) || 1, n = [nx / l, 0, nz / l];
  g.setAttribute('position', new THREE.Float32BufferAttribute([...p, ...p], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([...n, ...n, ...n, ...n, ...[0, 1, 2, 3].flatMap(() => n.map((v) => -v))], 3));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]); b.add(key, g);
  rod(b, metal, x0, y0 + h, z0, x1, y1 + h, z1, 0.022); rod(b, metal, x0, y0 + 0.05, z0, x1, y1 + 0.05, z1, 0.016);
}

export { VILLA_TEXTURES, VILLA_MODELS, skyGlass, villaMats, villaNight, glazing, villaOpening, glassRail, stairGlass, THREE, makeShared, boxUV, Builder, wallRun, openingTrim, stdMats, pendant, ceilingLight, poster, plant, plantModel, sofa, shelfUnit, makeBall, addMirror, makeCapture, trophy, armchair, chair, cabRun, drape, rod, FL, CEIL, WTOP, EAVE, DOORH, IX0, IX1, IZ0, IZ1, EX0, EX1, EZ0, EZ1, HZ, VX, DX, FRONT_DOOR, O_KITCHEN, D_BED, WIN_Y0, WIN_Y1, LOT, INT_ENV, GYM_DOOR, BACK_DOOR, BDX, POOL, POOL_HOLE, POOL_DECK, POOL6, POOL6_HOLE, POOL6_DECK, GX0, GZ0, GZ1, LOT_X0, PITCH4, TEXTURES, MODELS, rng32, hash3, V3, PS, order, AO_TAGS, FU, CU, WTOP_U, EAVE_U, F3, C3, W3, ZS3, ST3_BIAS, ST3_T, ST3_R, ST3_Z0, ST3_Z1, ST_R, ST_T, W1X, noCast };
