// The floor path: glowing arrows on the floor from Ido to the next station (the tutorial's target, else the next item of today's
// workout) and a pulsing ring on the spot. The route is found on the physics world itself: a 0.35 m grid, ground under every
// cell by a ray down (any floor, stairs ramps included), room for his capsule, a clear line between neighbours, no water.
// The search is lazy and spread over frames (a time budget per frame), so a long route never stalls the game.
import * as THREE from 'three';

const H = 0.35;                 // grid step
const R = 0.17, HH = 0.47;      // his capsule (player.js)
const STEP_UP = 0.42, STEP_DOWN = 0.6;
const MAX_NODES = +(new URLSearchParams(location.search).get("navmax") || 14000);
const BUDGET_MS = 3;
const NEAR = 1.3;               // closer than this to the target = no arrows (the E prompt is showing)
const GAP = 0.75;               // arrow spacing along the route
const MAXN = 160;

export function createGuide({ scene, phys, player, house }) {
  const exclude = player.ch.collider;
  const down = { x: 0, y: -1, z: 0 };
  let cache = new Map();        // 'ix,iz,yb' -> node | null
  const key = (ix, iz, y) => ix + ',' + iz + ',' + Math.round(y * 4);
  // the ground at cell (ix, iz) near height y: a ray from STEP_UP above down to STEP_DOWN below
  function node(ix, iz, y) {
    const x = ix * H, z = iz * H, top = y + STEP_UP + 0.05;
    const t = phys.castRay({ x, y: top, z }, down, STEP_UP + STEP_DOWN + 0.05, exclude);
    if (t === null || t < 0.02) return null;                     // nothing under it, or the ray started inside something (a table)
    const gy = top - t, k = key(ix, iz, gy);
    if (cache.has(k)) return cache.get(k);
    let n = null;
    const p = new THREE.Vector3(x, gy, z);
    // room for him; a lip of a few cm (the top end of a stairs ramp) is stepped over like his controller does
    if (!player.water?.(p) && (phys.isFree(p, R, HH, exclude) || phys.isFree(p.setY(gy + 0.1), R, HH, exclude))) n = { ix, iz, x, y: gy, z, k };
    cache.set(k, n);
    return n;
  }
  const _o = new THREE.Vector3(), _d = new THREE.Vector3();
  function clear(a, b) {         // knee and chest rays between two cells
    _d.set(b.x - a.x, 0, b.z - a.z); const len = _d.length(); _d.divideScalar(len);
    for (const h of [0.3, 0.95]) {
      _o.set(a.x, Math.max(a.y, b.y) + h, a.z);
      if (phys.castRay(_o, _d, len, exclude) !== null) return false;
    }
    return true;
  }
  const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

  // ---- the incremental A* ----
  let search = null, route = null;
  function startSearch(from, to) {
    const sx = Math.round(from.x / H), sz = Math.round(from.z / H);
    let start = null;
    for (let r = 0; r <= 2 && !start; r++) for (let dx = -r; dx <= r && !start; dx++) for (let dz = -r; dz <= r && !start; dz++) start = node(sx + dx, sz + dz, from.y);
    if (!start) { search = null; return; }
    const h = n => Math.hypot(n.x - to.x, n.z - to.z) + Math.abs(n.y - to.y) * 2;
    const open = heap(); open.push(start, h(start));
    search = { to: to.clone(), open, g: new Map([[start.k, 0]]), parent: new Map(), closed: new Set(), n: 0, h };
  }
  function stepSearch() {
    const s = search; if (!s) return;
    const t0 = performance.now();
    while (s.open.size && performance.now() - t0 < BUDGET_MS) {
      const cur = s.open.pop();
      if (s.closed.has(cur.k)) continue;
      s.closed.add(cur.k);
      if (Math.hypot(cur.x - s.to.x, cur.z - s.to.z) < 0.45 && Math.abs(cur.y - s.to.y) < 0.6) { finish(cur); return; }
      if (++s.n > MAX_NODES) { search = null; route = null; return; }
      for (const [dx, dz] of NB) {
        const nb = node(cur.ix + dx, cur.iz + dz, cur.y);
        if (!nb || s.closed.has(nb.k)) continue;
        if (dx && dz && (!node(cur.ix + dx, cur.iz, cur.y) || !node(cur.ix, cur.iz + dz, cur.y))) continue;   // no corner cutting
        if (!clear(cur, nb)) continue;
        const ng = s.g.get(cur.k) + Math.hypot(dx, dz) * H + Math.abs(nb.y - cur.y);
        if (ng < (s.g.get(nb.k) ?? Infinity)) { s.g.set(nb.k, ng); s.parent.set(nb.k, cur); s.open.push(nb, ng + s.h(nb)); }
      }
    }
    if (!s.open.size) { search = null; route = null; }
  }
  // the path through the cells, then string-pulled: skip ahead while the straight walk between two points stays on open floor
  function walkable(a, b) {
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / (H * 0.7));
    let y = a.y;
    for (let i = 1; i <= n; i++) {
      const t = i / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      const top = y + STEP_UP + 0.05, hit = phys.castRay({ x, y: top, z }, down, STEP_UP + STEP_DOWN + 0.05, exclude);
      if (hit === null || hit < 0.02) return false;
      const gy = top - hit; if (Math.abs(gy - y) > 0.3) return false;
      const p = new THREE.Vector3(x, gy, z);
      if (player.water?.(p) || !phys.isFree(p, R + 0.03, HH, exclude)) return false;
      y = gy;
    }
    return Math.abs(y - b.y) < 0.3;
  }
  function finish(end) {
    const s = search, pts = [];
    for (let n = end; n; n = s.parent.get(n.k)) pts.push(n);
    pts.reverse();
    const out = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = Math.min(pts.length - 1, i + 24);
      while (j > i + 1 && !walkable(pts[i], pts[j])) j--;
      out.push(pts[j]); i = j;
    }
    out.push({ x: s.to.x, y: s.to.y, z: s.to.z });
    const way = out.map(p => new THREE.Vector3(p.x, p.y, p.z));
    route = { pts: way, dense: densify(way), to: s.to.clone(), made: performance.now() };
    search = null;
  }
  // a sample every 0.15 m along the route: position on the visible floor (a ray down; stairs = the step tops) + distance along
  function densify(P) {
    const D = []; let along = 0;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / 0.15));
      for (let k = i ? 1 : 0; k <= n; k++) {
        const t = k / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, yi = a.y + (b.y - a.y) * t;
        const top = Math.max(a.y, b.y) + 0.5, hit = phys.castRay({ x, y: top, z }, down, top - Math.min(a.y, b.y) + 0.6, exclude);
        let y = hit === null ? yi : top - hit;
        y = player.stepTop?.(x, z, y) ?? y;
        D.push({ x, y, z, along: along + L * t, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)) });
      }
      along += L;
    }
    return D;
  }

  // ---- drawing: instanced chevrons + a ring on the target ----
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.17); shape.lineTo(0.17, -0.02); shape.lineTo(0.11, -0.08); shape.lineTo(0, 0.04); shape.lineTo(-0.11, -0.08); shape.lineTo(-0.17, -0.02); shape.closePath();
  const geo = new THREE.ShapeGeometry(shape); geo.rotateX(-Math.PI / 2); geo.scale(1.7, 1, 2.5);   // pointing along -z, flat on the floor; 0.58 m wide and long along the way (seen from behind him at a low angle)
  const mat = new THREE.MeshBasicMaterial({ color: 0xffc04a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const arrows = new THREE.InstancedMesh(geo, mat, MAXN);
  arrows.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXN * 3), 3);
  arrows.frustumCulled = false; arrows.renderOrder = 5; arrows.count = 0;
  const ringGeo = new THREE.RingGeometry(0.4, 0.55, 48); ringGeo.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffc04a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  ring.renderOrder = 5; ring.visible = false;
  // a soft column of light standing on the spot: seen from far, through a door or a window
  const beamTex = (() => { const c = document.createElement('canvas'); c.width = 4; c.height = 128; const x = c.getContext('2d');
    const gr = x.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,1)');
    x.fillStyle = gr; x.fillRect(0, 0, 4, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const beamGeo = new THREE.CylinderGeometry(0.34, 0.42, 2.4, 32, 1, true); beamGeo.translate(0, 1.2, 0);
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffb52e, map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
  beam.renderOrder = 5; ring.add(beam);
  scene.add(arrows, ring);

  let target = null, visible = true, t = 0, redo = 0;
  const lastFrom = new THREE.Vector3();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3(), col = new THREE.Color();
  const floorAt = (x, z, y) => player.stepTop?.(x, z, y) ?? y;            // visible step tops on stairs (the physics there is a ramp)

  function draw() {
    arrows.count = 0; ring.visible = false;
    if (!route || !target || !visible) return;
    const feet = player.ch.feet;
    if (Math.hypot(feet.x - target.x, feet.z - target.z) < NEAR && Math.abs(feet.y - target.y) < 1) return;
    const D = route.dense, total = D[D.length - 1].along;
    let bi = 0, bd = Infinity;                     // the sample nearest to him (height counts: the floor above or below)
    for (let i = 0; i < D.length; i++) { const d = Math.hypot(D[i].x - feet.x, D[i].z - feet.z) + Math.abs(D[i].y - feet.y) * 2; if (d < bd) { bd = d; bi = i; } }
    let n = 0, next = D[bi].along + 0.7, j = bi;
    while (n < MAXN && next < total - 0.9) {
      while (j < D.length - 1 && D[j + 1].along < next) j++;
      const a = D[j], b = D[Math.min(D.length - 1, j + 1)], k = b.along > a.along ? (next - a.along) / (b.along - a.along) : 0;
      pos.set(a.x + (b.x - a.x) * k, Math.max(a.y, b.y) + 0.035, a.z + (b.z - a.z) * k);
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, b.yaw);
      const along = next - D[bi].along, left = total - next;
      const pulse = 0.5 + 0.5 * Math.sin((next - t * 3.2) * 1.6);       // a wave running towards the target
      const fade = Math.min(1, (along - 0.4) / 1.2) * Math.min(1, (left - 0.9) / 1.0);
      m4.compose(pos, q, sc); arrows.setMatrixAt(n, m4);
      col.setRGB(1, 0.7, 0.2).multiplyScalar(Math.max(0, fade) * (0.9 + 0.7 * pulse));
      arrows.setColorAt(n, col); n++;
      next += GAP;
    }
    arrows.count = n; arrows.instanceMatrix.needsUpdate = true; arrows.instanceColor.needsUpdate = true;
    ring.visible = true; ring.position.set(target.x, floorAt(target.x, target.z, target.y) + 0.03, target.z);
    const p = 0.5 + 0.5 * Math.sin(t * 4); ring.scale.set(0.9 + 0.25 * p, 1, 0.9 + 0.25 * p); ring.material.color.setRGB(1, 0.75, 0.29).multiplyScalar(0.6 + 0.5 * p);
    beam.material.opacity = 0.55 + 0.25 * p;
  }

  return {
    get target() { return target; },
    get route() { return route; },
    set visible(v) { visible = v; if (!v) { arrows.count = 0; ring.visible = false; } },
    get visible() { return visible; },
    setTarget(p) {
      if (!p) { target = null; route = null; search = null; arrows.count = 0; ring.visible = false; return; }
      if (target && target.distanceTo(p) < 0.05) return;
      target = p.clone(); route = null; startSearch(player.ch.feet, target); lastFrom.copy(player.ch.feet);
    },
    reset() { cache = new Map(); route = null; search = null; if (target) { startSearch(player.ch.feet, target); lastFrom.copy(player.ch.feet); } },   // after a house upgrade
    _node: (ix, iz, y) => node(ix, iz, y), _clear: (a, b) => clear(a, b), H,
    // in tests: finish the search now
    solve() { let k = 0; while (search && k++ < 5000) stepSearch(); return route; },
    update(dt, hide) {
      t += dt;
      if (!target || hide) { arrows.count = 0; ring.visible = false; return; }
      if (search) stepSearch();
      else if (route || (redo += dt) > 2) {
        // re-route when he strays from it (or every few seconds while there is none)
        const feet = player.ch.feet;
        const off = route ? minDist(feet, route.pts) : Infinity;
        if ((off > 2.2 || Math.abs(feet.y - lastFrom.y) > 1.5 && off > 1) && feet.distanceTo(lastFrom) > 1) { redo = 0; startSearch(feet, target); lastFrom.copy(feet); }
        else if (!route && redo > 2) { redo = 0; startSearch(feet, target); lastFrom.copy(feet); }
      }
      draw();
    },
    dispose() { scene.remove(arrows, ring); geo.dispose(); mat.dispose(); ringGeo.dispose(); ring.material.dispose(); beamGeo.dispose(); beam.material.dispose(); beamTex.dispose(); },
  };
}

const _c = new THREE.Vector3();
function closestOn(p, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz;
  const k = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / L2)) : 0;
  return _c.set(a.x + dx * k, a.y + (b.y - a.y) * k, a.z + dz * k).clone();
}
function distSeg(p, a, b) { const c = closestOn(p, a, b); return Math.hypot(p.x - c.x, p.z - c.z) + Math.abs(p.y - c.y); }
function minDist(p, P) { let d = Infinity; for (let i = 0; i < P.length - 1; i++) d = Math.min(d, distSeg(p, P[i], P[i + 1])); return d; }

// a binary min-heap of [item, priority]
function heap() {
  const a = [], p = [];
  const up = i => { while (i > 0) { const j = (i - 1) >> 1; if (p[j] <= p[i]) break; [a[i], a[j]] = [a[j], a[i]]; [p[i], p[j]] = [p[j], p[i]]; i = j; } };
  const dn = i => { for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && p[l] < p[m]) m = l; if (r < a.length && p[r] < p[m]) m = r; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; [p[i], p[m]] = [p[m], p[i]]; i = m; } };
  return {
    get size() { return a.length; },
    push(x, pr) { a.push(x); p.push(pr); up(a.length - 1); },
    pop() { const top = a[0], lx = a.pop(), lp = p.pop(); if (a.length) { a[0] = lx; p[0] = lp; dn(0); } return top; },
  };
}
