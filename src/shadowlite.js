// Light stand-ins for the shadow pass: a garden tree has 90,000 leaf triangles, and the sun's shadow map drew every one of them again.
// For the shadow only, a quarter of the leaves is drawn, each one bigger: the same soft leafy shade for a quarter of the work.
import * as THREE from 'three';

const lite = new WeakMap(), swaps = new Set();

function liteGeometry(geo) {
  if (lite.has(geo)) return lite.get(geo);
  const p = geo.attributes.position, ix = geo.index, n = (ix ? ix.count : p.count) / 3, KEEP = 4, GROW = 1.95;
  const out = new Float32Array(Math.floor(n / KEEP) * 9), v = [0, 1, 2].map(() => new THREE.Vector3()), c = new THREE.Vector3();
  let o = 0;
  for (let t = 0; t + KEEP <= n; t += KEEP) {
    for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(p, ix ? ix.getX(t * 3 + k) : t * 3 + k);
    c.copy(v[0]).add(v[1]).add(v[2]).divideScalar(3);
    for (const a of v) { a.sub(c).multiplyScalar(GROW).add(c); out[o++] = a.x; out[o++] = a.y; out[o++] = a.z; }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(out, 3));
  lite.set(geo, g); return g;
}

// this mesh casts its shadow from the light copy
export function castLite(mesh) { mesh.userData.castGeo = liteGeometry(mesh.geometry); swaps.add(mesh); }

export function useLiteShadows(renderer) {
  const sm = renderer.shadowMap, draw = sm.render;
  sm.render = function (...a) {
    const back = [];
    for (const m of swaps) { if (!m.parent) { swaps.delete(m); continue; } back.push([m, m.geometry]); m.geometry = m.userData.castGeo; }
    try { return draw.apply(sm, a); } finally { for (const [m, g] of back) m.geometry = g; }
  };
}
