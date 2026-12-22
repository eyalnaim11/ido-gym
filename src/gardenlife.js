// Small life outside so the garden never stands still: a few white butterflies over the lawn near him and a loose flock of birds far up in
// the sky. By day only. Two draw calls; the wings beat in the vertex shader.
import * as THREE from 'three';

const NB = 6, NF = 11, WING = `
attribute vec3 wing; attribute float ph; uniform float t; varying vec2 vW; varying float vL;
void main(){
  float beat = wing.z > 0.5 ? BEAT2 : BEAT1; float a = beat;            // wing.x = side (-1, 1), wing.y = 0 at the body .. 1 at the tip
  vec3 p = position; float r = abs(p.x); p.x = sign(p.x) * r * cos(a); p.y += r * sin(a);
  vW = position.xz; vL = 0.72 + 0.28 * cos(a);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
}`;

function wings(pts, uv) {          // one side as a fan, mirrored
  const pos = [], wing = [], ix = [];
  for (const s of [-1, 1]) { const o = pos.length / 3; pts.forEach(([x, z]) => { pos.push(x * s, 0, z); wing.push(s, x, uv); }); for (let i = 1; i < pts.length - 1; i++) ix.push(o, o + i, o + i + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('wing', new THREE.Float32BufferAttribute(wing, 3)); g.setIndex(ix); return g;
}

export function createGardenLife({ scene, phys, player }) {
  const time = { value: 0 }, light = { value: 1 }, sky = { value: new THREE.Color(0.5, 0.6, 0.72) };
  const mk = (geo, n, beat1, beat2, fs) => {
    const ph = new Float32Array(n); for (let i = 0; i < n; i++) ph[i] = Math.random() * 50; geo.setAttribute('ph', new THREE.InstancedBufferAttribute(ph, 1));
    const m = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { t: time, light, sky }, vertexShader: WING.replace('BEAT1', beat1).replace('BEAT2', beat2), fragmentShader: fs }), n);
    m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.visible = false; scene.add(m); return m;
  };
  // forewing + hindwing of a small white, 2.4 cm a side; grey tips and one spot
  const fly = mk(wings([[0.001, 0], [0.006, 0.013], [0.021, 0.019], [0.024, 0.012], [0.017, 0.001], [0.018, -0.008], [0.010, -0.015], [0.002, -0.010]], 0), NB, '0.35 + 0.95 * sin(t * 46.0 + ph) * (0.45 + 0.55 * step(-0.35, sin(t * 2.1 + ph)))', '0.0',
    'varying vec2 vW; varying float vL; uniform float light; void main(){ vec2 q = abs(vW); float tip = smoothstep(0.0195, 0.023, q.x + max(vW.y, 0.0) * 0.12), spot = smoothstep(0.0022, 0.0014, distance(vec2(q.x, vW.y), vec2(0.0145, 0.009))), body = smoothstep(0.0022, 0.001, q.x); vec3 c = mix(vec3(0.93, 0.92, 0.84), vec3(0.16, 0.15, 0.14), max(max(tip * 0.8, spot * 0.7), body)); gl_FragColor = vec4(c * vL * light, 1.0); }');
  const birds = mk(wings([[0.02, 0.06], [0.22, 0.10], [0.42, 0.02], [0.24, -0.02], [0.05, -0.05], [0.0, -0.22]], 1), NF, '0.0', '0.12 + 0.5 * sin(t * 9.0 + ph) * smoothstep(-0.2, 0.5, sin(t * 0.55 + ph))',
    'uniform vec3 sky; uniform float light; varying float vL; varying vec2 vW; void main(){ gl_FragColor = vec4(mix(vec3(0.05, 0.055, 0.07), sky, 0.35) * light, 1.0); }');
  const DOWN = new THREE.Vector3(0, -1, 0), o = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), big = new THREE.Vector3(1.45, 1.45, 1.45), R = Math.random;
  const B = Array.from({ length: NB }, () => ({ p: new THREE.Vector3(0, -50, 0), v: new THREE.Vector3(), to: null, w: 0, yaw: 0 }));
  // a point over open grass near him (the first thing under the sky there is the ground)
  function meadow(near, r) {
    for (let i = 0; i < 6; i++) { const a = R() * 6.283, d = 1.5 + R() * r; o.set(near.x + Math.cos(a) * d, 14, near.z + Math.sin(a) * d); if (o.z < 16.5 && phys.rayTag?.(o, DOWN, 20, player.ch.collider) === 'ground') return new THREE.Vector3(o.x, 0.35 + R() * 0.95, o.z); }
    return null;
  }
  return {
    fly, birds,
    update(dt, night, inside) {
      time.value += dt; const day = 1 - THREE.MathUtils.smoothstep(night, 0.1, 0.45); light.value = 0.25 + 0.75 * day;
      fly.visible = birds.visible = day > 0.02 && !inside; if (!fly.visible) return;
      const me = player.root.position;
      B.forEach((b, i) => {
        if (b.p.y < -10 || b.p.distanceToSquared(me) > 16 * 16) { const m = R() < dt * 3 ? meadow(me, 9) : null; if (m) { b.p.copy(m); b.to = null; } else b.p.y = -50; }
        if (b.p.y > -10) {
          if (!b.to || (b.w -= dt) < 0) { b.to = meadow(b.p, 4) || b.to || b.p.clone(); b.w = 1.2 + R() * 2.2; }
          o.copy(b.to).sub(b.p); const L = o.length() || 1; o.multiplyScalar(Math.min(1, L) * 1.1 / L); if (b.p.distanceToSquared(me) < 0.6) { o.set(b.p.x - me.x, 0.6, b.p.z - me.z).normalize().multiplyScalar(1.6); }
          b.v.lerp(o, 1 - Math.exp(-2.4 * dt)); b.p.addScaledVector(b.v, dt); b.p.y += Math.sin(time.value * 7 + i * 2) * 0.32 * dt; b.p.x += Math.sin(time.value * 3.1 + i) * 0.25 * dt;
          b.p.y = Math.max(0.2, b.p.y); if (b.v.lengthSq() > 0.01) b.yaw = Math.atan2(b.v.x, b.v.z);
        }
        fly.setMatrixAt(i, M.compose(b.p, Q.setFromEuler(E.set(-0.45, b.yaw, 0, 'YXZ')), big));
      });
      for (let i = 0; i < NF; i++) {
        const k = time.value * 0.045 + i * 0.035 + Math.sin(i * 7.3) * 0.02, r = 62 + Math.sin(i * 3.7) * 7 + Math.sin(time.value * 0.11 + i) * 3; o.set(Math.cos(k) * r, 27 + Math.sin(i * 2.1) * 3.5 + Math.sin(time.value * 0.3 + i) * 0.8, Math.sin(k) * r - 10);
        birds.setMatrixAt(i, M.compose(o, Q.setFromEuler(E.set(0, Math.atan2(-Math.sin(k), Math.cos(k)), -0.18, 'YXZ')), one));
      }
      fly.instanceMatrix.needsUpdate = birds.instanceMatrix.needsUpdate = true;
    },
  };
}
