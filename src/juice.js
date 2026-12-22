// Feedback you feel more than see: a small camera shake with every hard contact, dust under his feet when he lands or digs his heels in,
// drops of sweat when the last reps get hard. Everything happens on the same frame as the sound, and quiet moments stay quiet.
import * as THREE from 'three';
import { sfx } from './sfx.js';

const N = 90, KIND = { dust: 0, sweat: 1 };
const VS = `attribute vec4 a; varying float vA; varying float vK; uniform float h;
void main(){ vec4 m = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * m; vA = a.y; vK = a.z; gl_PointSize = a.x * h * projectionMatrix[1][1] / max(-m.z, 0.1); }`;
const FS = `varying float vA; varying float vK; uniform vec3 dust, wet;
void main(){ vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; if (r > 1.0 || vA < 0.004) discard;
  if (vK < 0.5) { float s = 1.0 - r; gl_FragColor = vec4(dust, vA * s * s * (3.0 - 2.0 * s)); }
  else { float edge = smoothstep(1.0, 0.6, r), glint = smoothstep(0.35, 0.0, length(q - vec2(-0.14, -0.16)) * 2.0); gl_FragColor = vec4(wet * (0.55 + 1.6 * glint), vA * edge * (0.45 + 0.55 * glint)); } }`;

export function createJuice({ scene, player, rig, renderer, camera }) {
  const pos = new Float32Array(N * 3), att = new Float32Array(N * 4), P = Array.from({ length: N }, () => ({ t: 1, len: 0, v: new THREE.Vector3(), p: new THREE.Vector3(), k: 0, s0: 0, s1: 0, al: 0 }));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('a', new THREE.BufferAttribute(att, 4));
  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, toneMapped: false, uniforms: { h: { value: 540 }, dust: { value: new THREE.Color(0.5, 0.45, 0.36) }, wet: { value: new THREE.Color(0.75, 0.85, 0.95) } } });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.visible = false; pts.name = 'juice'; scene.add(pts);
  let next = 0, air = 0, vyMin = 0, live = 0, sweatT = 0, stepT = 0;
  const R = Math.random, tmp = new THREE.Vector3();
  function emit(k, p, v, len, s0, s1, al) { const o = P[next = (next + 1) % N]; o.k = k; o.p.copy(p); o.v.copy(v); o.t = 0; o.len = len; o.s0 = s0; o.s1 = s1; o.al = al; live = Math.max(live, len); }
  const api = {
    on: true,
    puff(at, n = 10, power = 1) {
      for (let i = 0; i < n; i++) { const a = R() * 6.283, r = 0.5 + R() * 0.9;
        emit(KIND.dust, tmp.set(at.x + Math.cos(a) * 0.09, at.y + 0.03, at.z + Math.sin(a) * 0.09), new THREE.Vector3(Math.cos(a) * r * power, 0.12 + R() * 0.3 * power, Math.sin(a) * r * power), 0.45 + R() * 0.4, 0.07, 0.24 + 0.16 * power, 0.17 + 0.07 * power); }
    },
    sweat(n = 3) {
      player.bonePos('Head', tmp); const y = player.yaw;
      for (let i = 0; i < n; i++) { const a = y + (R() - 0.5) * 2.4;
        emit(KIND.sweat, new THREE.Vector3(tmp.x + Math.sin(a) * 0.085, tmp.y + 0.05 + R() * 0.05, tmp.z + Math.cos(a) * 0.085), new THREE.Vector3(Math.sin(a) * (0.2 + R() * 0.4), 0.2 + R() * 0.5, Math.cos(a) * (0.2 + R() * 0.4)), 0.55, 0.011, 0.008, 0.9); }
    },
    // the moment a rep ends / a set ends / the weight goes down
    rep(q, hard) { if (!api.on) return; if (q !== 'fast') rig.nudge(0.018); if (hard) { rig.shake(0.35); api.sweat(4); } },
    setEnd(n) { if (!api.on) return; rig.shake(0.5); for (let i = 0; i < n; i++) sfx.play('clank', { vol: 0.16, rate: 1.7 + i * 0.3, vary: 0, delay: 0.3 + i * 0.3 }); },
    putDown() { if (api.on) rig.shake(0.55); },
    update(dt, ex) {
      mat.uniforms.h.value = renderer.domElement.height / 2;
      const st = player.st, free = st.mode === 'free' && !st.swimming;
      if (api.on && free) {
        if (!st.grounded) { air += dt; vyMin = Math.min(vyMin, st.vy || 0); }
        else { if (air > 0.22) { const k = THREE.MathUtils.clamp(-vyMin / 6, 0.2, 1); api.puff(player.root.position, 6 + Math.round(10 * k), k); rig.shake(0.25 + 0.5 * k); } air = 0; vyMin = 0; }
        if (st.grounded && st.braking && (stepT -= dt) <= 0) { stepT = 0.07; api.puff(player.root.position, 2, 0.55); }
      } else air = vyMin = 0;
      // the last two reps of a set: sweat now and then
      if (api.on && ex?.st && ex.station?.def && ex.st.reps >= ex.station.def.reps - 2 && (sweatT -= dt) <= 0) { sweatT = 0.5 + R() * 0.7; api.sweat(1 + (R() < 0.4 ? 1 : 0)); }
      pts.visible = live > 0; if (live <= 0) return; live -= dt;
      for (let i = 0; i < N; i++) {
        const o = P[i]; let al = 0, s = 0;
        if (o.t < o.len) {
          o.t += dt; const k = Math.min(1, o.t / o.len);
          if (o.k === KIND.dust) { o.v.multiplyScalar(Math.exp(-4.5 * dt)); s = o.s0 + (o.s1 - o.s0) * (1 - (1 - k) * (1 - k)); al = o.al * (1 - k) * Math.min(1, k * 8); }
          else { o.v.y -= 9.8 * dt; s = o.s0; al = o.al * (k > 0.8 ? (1 - k) * 5 : 1); }
          o.p.addScaledVector(o.v, dt);
        }
        pos[i * 3] = o.p.x; pos[i * 3 + 1] = o.p.y; pos[i * 3 + 2] = o.p.z; att[i * 4] = s; att[i * 4 + 1] = al; att[i * 4 + 2] = o.k;
      }
      g.attributes.position.needsUpdate = g.attributes.a.needsUpdate = true;
    },
  };
  return api;
}
