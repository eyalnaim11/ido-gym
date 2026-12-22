// The lawn round the player: real standing blades instead of a flat picture. One square of small clumps travels with the camera (each clump
// jumps to the other side when it falls behind), a painted map of the garden says where grass may grow, the blades shrink to nothing at the
// rim of the square, sway in the same wind as the trees and bend away from Ido's feet. All of it in the vertex shader: one draw call.
import * as THREE from 'three';
import { windUniforms, matte } from './wind.js';

const R = 10, STEP = 0.112;
export const lawnUniforms = { gMid: { value: new THREE.Vector2() }, gFeet: { value: new THREE.Vector3(0, -9, 0) } };

function clump(blades, rnd) {
  const pos = [], tip = [], idx = [];
  for (let k = 0; k < blades; k++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 0.085, h = 0.55 + rnd() * 0.45, w = 0.0030 + rnd() * 0.0022, lean = 0.01 + rnd() * 0.04, b = rnd() * 6.283;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r, tx = Math.cos(b + 1.5708) * w, tz = Math.sin(b + 1.5708) * w, lx = Math.cos(b) * lean, lz = Math.sin(b) * lean, v = pos.length / 3;
    pos.push(cx - tx, 0, cz - tz, cx + tx, 0, cz + tz, cx + lx, h, cz + lz);
    for (const t of [0, 0, 1]) tip.push(t * (0.85 + (k % 3) * 0.075));
    idx.push(v, v + 1, v + 2);                       // one slim triangle per blade: at 6 cm nobody sees a bend, and there can be three times as many
  }
  return { pos, tip, idx };
}

// grows(x, z) -> 0 no grass .. 1 full height
export function createLawn({ x0, x1, z0, z1, grows, name }) {
  const s = 0.1, W = Math.round((x1 - x0) / s), H = Math.round((z1 - z0) / s), data = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) data[j * W + i] = 255 * grows(x0 + (i + 0.5) * s, z0 + (j + 0.5) * s);
  const mask = new THREE.DataTexture(data, W, H, THREE.RedFormat); mask.minFilter = mask.magFilter = THREE.LinearFilter; mask.unpackAlignment = 1; mask.needsUpdate = true;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const c = clump(13, rnd), g = new THREE.InstancedBufferGeometry(); g.setIndex(c.idx);
  g.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3)); g.setAttribute('gTip', new THREE.Float32BufferAttribute(c.tip, 1));
  const N = Math.floor(2 * R / STEP), at = new Float32Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { at[i * 4] = ((i % N) + rnd()) * STEP; at[i * 4 + 1] = (Math.floor(i / N) + rnd()) * STEP; at[i * 4 + 2] = rnd() * 6.283; at[i * 4 + 3] = rnd(); }
  g.setAttribute('gAt', new THREE.InstancedBufferAttribute(at, 4)); g.instanceCount = N * N;
  const mat = matte(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide }), 0.2), own = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    own(sh, r);
    Object.assign(sh.uniforms, lawnUniforms, windUniforms, { gMask: { value: mask }, gBox: { value: new THREE.Vector4(x0, z0, x1 - x0, z1 - z0) }, gSpan: { value: N * STEP } });
    sh.vertexShader = `attribute float gTip; attribute vec4 gAt; uniform sampler2D gMask; uniform vec4 gBox; uniform float gSpan, windT; uniform vec2 gMid; uniform vec3 gFeet; varying vec3 vBlade;\n` + sh.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `
  vec2 gw = gAt.xy + gSpan * floor((gMid - gAt.xy) / gSpan + 0.5);
  float grow = texture2D(gMask, (gw - gBox.xy) / gBox.zw).r * step(0.0, min(min(gw.x - gBox.x, gw.y - gBox.y), min(gBox.x + gBox.z - gw.x, gBox.y + gBox.w - gw.y)));
  grow = grow < 0.2 ? 0.0 : grow;
  float gd = length(gw - gMid) / (gSpan * 0.5), big = 0.5 + 0.5 * sin(gw.x * 0.9 + 1.7 * sin(gw.y * 0.6)) * sin(gw.y * 1.1);
  float tall = (0.045 + 0.05 * gAt.w * gAt.w + 0.022 * big) * grow * (1.0 - smoothstep(0.62, 0.98, gd));
  float ca = cos(gAt.z), sa = sin(gAt.z);
  vec3 transformed = vec3(position.x * ca - position.z * sa, position.y * tall, position.x * sa + position.z * ca);
  transformed.xz *= tall > 0.001 ? 1.0 : 0.0;
  transformed.xz += gw;
  float bend = gTip * gTip;
  float gust = 0.55 + 0.45 * sin(windT * 0.45 - dot(gw, vec2(0.11, 0.07)));
  transformed.xz += vec2(0.86, 0.5) * (sin(windT * 1.6 + dot(gw, vec2(0.6, 0.4))) * 0.7 + 0.4 + 0.5 * sin(windT * 4.7 + gAt.z)) * gust * 0.013 * bend * tall * 14.0;
  vec2 fd = gw - gFeet.xz; float fl = length(fd), push = (1.0 - smoothstep(0.05, 0.34, fl)) * step(abs(gFeet.y), 0.2);
  transformed.xz += fd / max(fl, 0.02) * push * 0.09 * bend; transformed.y *= 1.0 - 0.6 * push;
  float dry = 0.5 + 0.5 * sin(gw.x * 0.37 + 2.0 * sin(gw.y * 0.23));
  vBlade = mix(vec3(0.040, 0.078, 0.014), mix(vec3(0.135, 0.240, 0.036), vec3(0.215, 0.270, 0.060), dry * 0.6 + 0.25 * gAt.w), gTip) * (0.8 + 0.4 * fract(gAt.w * 7.3));`);
    sh.fragmentShader = 'varying vec3 vBlade;\n' + sh.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb = vBlade;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');      // lit from above on both sides
  };
  mat.customProgramCacheKey = () => 'lawn2';
  const m = new THREE.Mesh(g, mat); m.name = name + ':blades'; m.frustumCulled = false; m.receiveShadow = true; m.castShadow = false;
  return { mesh: m, dispose() { g.dispose(); mat.dispose(); mask.dispose(); } };
}
export function moveLawn(camera, feet) {
  const e = camera.matrixWorld.elements, L = Math.hypot(e[8], e[10]) || 1;      // the square lies mostly in front of the camera
  lawnUniforms.gMid.value.set(e[12] - e[8] / L * R * 0.6, e[14] - e[10] / L * R * 0.6); lawnUniforms.gFeet.value.copy(feet);
}
