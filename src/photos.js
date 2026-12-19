// Family photos on the house walls, as big as each wall really allows. Spots come from the house
// (house.photoSpots: a point on a bare wall + its normal); photos from assets/family/ (local files only -
// never uploaded anywhere). The free wall around each spot is measured from the scene itself (two depth
// renders looking straight at the wall), so a photo never covers a door, window, mirror, shelf or machine,
// whatever the house looks like at this stage.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const PHOTOS = ['photo-04.jpg', 'photo-01.jpg', 'photo-05.jpg', 'photo-02.jpg', 'photo-06.jpg', 'photo-03.jpg'];
const MAX_LONG = 1.8;              // print long side (m): he asked three times for bigger photos
const CANVAS_FROM = 1.1;           // prints this big are gallery canvases (no frame); smaller ones get a wooden frame + mat
const FRAME_B = 0.1;               // frame border each side: mat 0.06 + moulding 0.04
const PER_ROOM = 2;
const PX = 0.02, CS = 0.04;        // depth render 2 cm per pixel; free-space cells 4 cm (2 x 2 pixels)
const SPAN = 4.4;                  // width of wall measured around each spot
const D = 0.6;                     // depth camera distance in front of the wall
const EDGE = 0.08;                 // clearance to anything: door frames, windows, furniture, corners
const V_BOT = 0.6, LOW = 0.75, TOP_GAP = 0.22;   // scan from 0.6 m; frame bottom >= 0.75 m above the floor, top >= 0.22 m below the ceiling
const GAP = 0.35;                  // between two photos on the same wall
const loader = new THREE.TextureLoader();

// three frame styles, like a real family wall (dark wood, light oak, black)
const FRAME_MATS = [
  new THREE.MeshStandardMaterial({ color: 0x4a3222, roughness: 0.55 }),
  new THREE.MeshStandardMaterial({ color: 0xc9a77c, roughness: 0.6 }),
  new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.4, metalness: 0.1 }),
];
const MAT_PAPER = new THREE.MeshStandardMaterial({ color: 0xf3f0ea, roughness: 0.95 });
const CANVAS_EDGE = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.9 });

async function loadTex(name, renderer) {
  return new Promise(res => loader.load(`./assets/family/${name}`, t => {
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    res(t);
  }, undefined, () => res(null)));
}

// a matte print. Measured: any shine reflected the bright sky light as a grey veil (blacks at 100
// instead of 47 = the "fog" he saw), so no specular at all and only a little sky fill.
const printMat = (tex) => new THREE.MeshPhysicalMaterial({ map: tex, color: 0xd6d6d6, roughness: 1, specularIntensity: 0, envMapIntensity: 0.35 });

// print size for a print height h: canvases have no border, framed prints have mat + moulding
function dims(aspect, h) {
  const pw = aspect * h, canvas = Math.max(pw, h) >= CANVAS_FROM, b = canvas ? 0 : FRAME_B;
  return { pw, ph: h, W: pw + 2 * b, H: h + 2 * b, canvas };
}

function buildPrint(front, aspect, h, style) {
  const { pw, ph, W, H, canvas } = dims(aspect, h);
  const g = new THREE.Group();
  if (canvas) {
    // gallery canvas: the print stretched over a 4 cm deep stretcher with black wrapped sides
    const depth = 0.04;
    const box = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, depth), [CANVAS_EDGE, CANVAS_EDGE, CANVAS_EDGE, CANVAS_EDGE, front, CANVAS_EDGE]);
    box.position.z = depth / 2; box.castShadow = true; g.add(box);
  } else {
    const M = 0.04, depth = 0.03, fm = FRAME_MATS[style % FRAME_MATS.length];
    // moulding: four bevelled sticks
    for (const [w, hh, x, y] of [[W, M, 0, (H - M) / 2], [W, M, 0, -(H - M) / 2], [M, H - 2 * M, (W - M) / 2, 0], [M, H - 2 * M, -(W - M) / 2, 0]]) {
      const b = new THREE.Mesh(new RoundedBoxGeometry(w, hh, depth, 2, Math.min(0.006, M / 3)), fm);
      b.position.set(x, y, depth / 2); b.castShadow = true; g.add(b);
    }
    const back = new THREE.Mesh(new THREE.PlaneGeometry(W - 2 * M, H - 2 * M), MAT_PAPER);
    back.position.z = depth * 0.45; g.add(back);
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), front);
    photo.position.z = depth * 0.46; g.add(photo);
  }
  g.userData.size = [W, H];
  return g;
}

// ------------------------------------------------------------------ measuring the free wall
const UP = new THREE.Vector3(0, 1, 0);
const depthMat = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });   // BasicDepthPacking: r = 1 - depth01

function makeMeasurer(renderer, scene, hide) {
  const cols = Math.round(SPAN / PX), cam = new THREE.OrthographicCamera(-SPAN / 2, SPAN / 2, 1, 0, 0.02, 1);
  const ray = new THREE.Raycaster(); ray.camera = cam;
  let rt = null, buf = null;
  const render = (near, far, rows) => {
    if (!rt || rt.height !== rows) { rt?.dispose(); rt = new THREE.WebGLRenderTarget(cols, rows); buf = new Uint8Array(cols * rows * 4); }
    cam.near = near; cam.far = far; cam.updateProjectionMatrix();
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, cols, rows, buf);
    const d = new Float32Array(cols * rows);       // -1 = nothing within near..far (a hole: door, window, open side)
    for (let i = 0; i < d.length; i++) { const r = buf[i * 4]; d[i] = r === 0 ? -1 : near + (1 - r / 255) * (far - near); }
    return d;
  };
  const mode = (d, lo, hi, bin) => {
    const n = Math.ceil((hi - lo) / bin), h = new Uint32Array(n);
    let tot = 0;
    for (const x of d) if (x >= lo && x < hi) { h[Math.floor((x - lo) / bin)]++; tot++; }
    let best = 0; for (let i = 1; i < n; i++) if (h[i] > h[best]) best = i;
    return { v: lo + (best + 0.5) * bin, share: h[best] / d.length, tot };
  };

  function measure(spot, objects) {
    const n = spot.normal.clone().setY(0).normalize(), t = new THREE.Vector3().crossVectors(UP, n);
    const floorY = spot.floor ?? spot.pos.y - 1.5;
    // ceiling straight above the spot
    ray.set(spot.pos.clone().addScaledVector(n, 0.3), UP); ray.near = 0.05; ray.far = 4;
    const hit = ray.intersectObjects(objects, true).find(h => h.object.visible);
    const ceilV = hit ? hit.point.y - floorY : 2.7;
    const vTop = Math.min(ceilV, 3.0);
    const rows = Math.round((vTop - V_BOT) / PX);
    if (rows < 20) return null;
    cam.position.set(spot.pos.x + n.x * D, floorY, spot.pos.z + n.z * D);
    cam.up.copy(UP); cam.lookAt(cam.position.clone().sub(n));
    cam.left = -SPAN / 2; cam.right = SPAN / 2; cam.top = vTop; cam.bottom = V_BOT;
    // coarse: anything standing within D of the wall; fine: exactly what lies on the wall plane (mirrors, posters, holes)
    const coarse = render(0.02, D + 0.15, rows);
    const w0 = mode(coarse, D - 0.15, D + 0.15, 0.003);
    if (w0.share < 0.12) return null;
    const fine = render(w0.v - 0.03, w0.v + 0.03, rows);
    const wall = mode(fine, w0.v - 0.03, w0.v + 0.03, 0.0005).v;
    const cc = cols / 2, cr = Math.floor(rows / 2), blocked = new Uint8Array(cc * cr);
    for (let r = 0; r < cr; r++) for (let c = 0; c < cc; c++) {
      let bad = 0;
      for (let dy = 0; dy < 2 && !bad; dy++) for (let dx = 0; dx < 2; dx++) {
        const i = (r * 2 + dy) * cols + c * 2 + dx;
        if (fine[i] < 0 || Math.abs(fine[i] - wall) > 0.002 || (coarse[i] >= 0 && coarse[i] < wall - 0.02)) { bad = 1; break; }
      }
      blocked[r * cc + c] = bad;
    }
    const origin = cam.position.clone().addScaledVector(n, -wall);     // wall plane, at the spot's x/z and floor height
    const m = { spot, roomId: spot.roomId, n, t, origin, floorY, ceilV, cols: cc, rows: cr, blocked, sum: null };
    integrate(m);
    return m;
  }
  function begin() {
    const st = {
      target: renderer.getRenderTarget(), clear: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(),
      bg: scene.background, fog: scene.fog, over: scene.overrideMaterial,
      au: renderer.shadowMap.autoUpdate, nu: renderer.shadowMap.needsUpdate, hidden: [],
    };
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
    renderer.setClearColor(0x000000, 1); scene.background = null; scene.fog = null; scene.overrideMaterial = depthMat;
    scene.traverse(o => { if (o.visible && (o.isSkinnedMesh || o === hide)) { o.visible = false; st.hidden.push(o); } });
    return st;
  }
  function end(st) {
    renderer.setRenderTarget(st.target); renderer.setClearColor(st.clear, st.alpha);
    scene.background = st.bg; scene.fog = st.fog; scene.overrideMaterial = st.over;
    renderer.shadowMap.autoUpdate = st.au; renderer.shadowMap.needsUpdate = st.nu;
    for (const o of st.hidden) o.visible = true;
  }
  return { measure, begin, end, dispose: () => rt?.dispose() };
}

// summed table of blocked cells: any rectangle is tested in O(1)
function integrate(m) {
  const { cols, rows, blocked } = m, s = new Int32Array((cols + 1) * (rows + 1));
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++)
    s[(r + 1) * (cols + 1) + c + 1] = blocked[r * cols + c] + s[r * (cols + 1) + c + 1] + s[(r + 1) * (cols + 1) + c] - s[r * (cols + 1) + c];
  m.sum = s;
}
const busy = (m, c0, r0, w, h) => { const W = m.cols + 1, s = m.sum; return s[(r0 + h) * W + c0 + w] - s[r0 * W + c0 + w] - s[(r0 + h) * W + c0] + s[r0 * W + c0]; };
const uOf = (m, c) => -SPAN / 2 + c * CS, vOf = (m, r) => V_BOT + r * CS;

// best place for a frame W x H on this wall: free cells incl. EDGE clearance, inside the height limits, near the spot and eye level
function place(m, W, H) {
  const wc = Math.ceil((W + 2 * EDGE) / CS), hc = Math.ceil((H + 2 * EDGE) / CS);
  const r0min = Math.max(0, Math.ceil((LOW - EDGE - V_BOT) / CS)), r0max = Math.min(m.rows, Math.floor((m.ceilV - TOP_GAP + EDGE - V_BOT) / CS)) - hc;
  let best = null;
  for (let r = r0min; r <= r0max; r++) for (let c = 0; c + wc <= m.cols; c++) {
    if (busy(m, c, r, wc, hc)) continue;
    const u = uOf(m, c) + wc * CS / 2, v = vOf(m, r) + hc * CS / 2;
    const score = Math.abs(u) + 0.6 * Math.abs(v - 1.6);
    if (!best || score < best.score) best = { u, v, score };
  }
  return best;
}

// biggest print that fits: canvases first (no border, so they get more photo out of the wall), then framed ones
function fit(m, aspect) {
  const k = Math.max(aspect, 1);
  const at = (L) => { const d = dims(aspect, L / k), p = place(m, d.W, d.H); return p && { h: L / k, ...p, W: d.W, H: d.H }; };
  const search = (L0, L1) => {
    const top = at(L1); if (top) return top;
    let got = at(L0); if (!got) return null;
    let lo = L0, hi = L1;
    for (let i = 0; i < 12; i++) { const L = (lo + hi) / 2, r = at(L); if (r) { lo = L; got = r; } else hi = L; }
    return got;
  };
  return search(CANVAS_FROM, MAX_LONG) || search(0.25, CANVAS_FROM - 0.001);
}

// a placed photo blocks its area (plus GAP) on every measured wall in the same plane
function claim(all, centre, n, W, H) {
  for (const m of all) {
    if (m.n.dot(n) < 0.99 || Math.abs(centre.clone().sub(m.origin).dot(m.n)) > 0.05) continue;
    const u = centre.clone().sub(m.origin).dot(m.t), v = centre.y - m.floorY;
    const c0 = Math.max(0, Math.floor((u - W / 2 - GAP + SPAN / 2) / CS)), c1 = Math.min(m.cols, Math.ceil((u + W / 2 + GAP + SPAN / 2) / CS));
    const r0 = Math.max(0, Math.floor((v - H / 2 - GAP - V_BOT) / CS)), r1 = Math.min(m.rows, Math.ceil((v + H / 2 + GAP - V_BOT) / CS));
    if (c0 >= c1 || r0 >= r1) continue;
    for (let r = r0; r < r1; r++) m.blocked.fill(1, r * m.cols + c0, r * m.cols + c1);
    integrate(m);
  }
}

export async function hangPhotos({ scene, house, renderer }) {
  const group = new THREE.Group(); group.name = 'family-photos'; scene.add(group);
  const texes = (await Promise.all(PHOTOS.map(n => loadTex(n, renderer)))).filter(Boolean);
  const measurer = makeMeasurer(renderer, scene, group);
  // one print material per photo for the whole game; all of them get the house's low interior sky light
  const prints = texes.map(printMat);
  for (const m of [...prints, ...FRAME_MATS, MAT_PAPER, CANVAS_EDGE]) house?.interiorMaterial?.(m);
  let info = [];
  function rebuild() {
    for (const c of [...group.children]) { group.remove(c); c.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); }
    info = [];
    const spots = house?.photoSpots || [];
    if (!spots.length || !texes.length) return;
    const objects = scene.children.filter(o => o !== group);
    const st = measurer.begin();
    let walls;
    try { walls = spots.map(s => measurer.measure(s, objects)).filter(Boolean); } finally { measurer.end(st); }
    const perRoom = new Map();
    // each photo in turn takes the wall where it can be biggest
    texes.forEach((tex, i) => {
      const aspect = tex.image.width / tex.image.height;
      let best = null;
      for (const m of walls) {
        if ((perRoom.get(m.roomId) || 0) >= PER_ROOM) continue;
        const f = fit(m, aspect);
        if (f && (!best || f.W * f.H > best.f.W * best.f.H)) best = { m, f };
      }
      if (!best) return;
      const { m, f } = best;
      const centre = m.origin.clone().addScaledVector(m.t, f.u).addScaledVector(UP, f.v);
      const g = buildPrint(prints[i], aspect, f.h, i);
      g.position.copy(centre).addScaledVector(m.n, 0.004);
      g.lookAt(g.position.clone().add(m.n));
      // a real photo is never hung perfectly straight
      g.rotateZ((Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.008);
      group.add(g);
      claim(walls, centre, m.n, f.W, f.H);
      perRoom.set(m.roomId, (perRoom.get(m.roomId) || 0) + 1);
      info.push({ photo: PHOTOS[i], room: m.roomId, w: +f.W.toFixed(2), h: +f.H.toFixed(2), canvas: dims(aspect, f.h).canvas, pos: centre.toArray().map(x => +x.toFixed(2)), n: m.n.toArray() });
    });
  }
  rebuild();
  return { group, rebuild, count: () => group.children.length, info: () => info };
}
