// The picture after the 3D scene is drawn, all in ONE last pass: glow round bright things (lamps, sun on water, the sky at the window),
// eye exposure (inside a room / outside / night), film tone curve, colour grade, a little sharpening, vignette and grain.
// The glow is made from small copies of the picture (1/4 .. 1/64 of the size), so it costs well under a millisecond.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const quad = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false });

const BRIGHT = `
varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float exposure, knee;
vec3 tap(vec2 o){ return min(texture2D(t, vUv + o * px).rgb, vec3(24.0)); }
void main(){
  vec3 s = vec3(0.0); float w = 0.0;
  for (int i = 0; i < 4; i++) { vec2 o = vec2(i == 0 || i == 2 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0); vec3 c = tap(o) * exposure;
    float l = max(c.r, max(c.g, c.b)), k = 1.0 / (1.0 + l); c *= smoothstep(knee, knee * 2.2, l); s += c * k; w += k; }      // one tiny very bright dot must not flicker
  gl_FragColor = vec4(s / w, 1.0);
}`;
const DOWN = `
varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
void main(){ vec3 c = texture2D(t, vUv).rgb * 4.0;
  c += texture2D(t, vUv + px * vec2(-1.0, -1.0)).rgb + texture2D(t, vUv + px * vec2(1.0, -1.0)).rgb + texture2D(t, vUv + px * vec2(-1.0, 1.0)).rgb + texture2D(t, vUv + px).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0); }`;
const UP = `
varying vec2 vUv; uniform sampler2D t, big; uniform vec2 px; uniform float mixK;
void main(){ vec3 c = vec3(0.0);
  c += texture2D(t, vUv + px * vec2(-2.0, 0.0)).rgb + texture2D(t, vUv + px * vec2(2.0, 0.0)).rgb + texture2D(t, vUv + px * vec2(0.0, -2.0)).rgb + texture2D(t, vUv + px * vec2(0.0, 2.0)).rgb;
  c += 2.0 * (texture2D(t, vUv + px * vec2(-1.0, 1.0)).rgb + texture2D(t, vUv + px * vec2(1.0, 1.0)).rgb + texture2D(t, vUv + px * vec2(-1.0, -1.0)).rgb + texture2D(t, vUv + px * vec2(1.0, -1.0)).rgb);
  gl_FragColor = vec4(texture2D(big, vUv).rgb + c / 12.0 * mixK, 1.0); }`;
const FINAL = `
varying vec2 vUv; uniform sampler2D t, tGlow; uniform vec2 px; uniform float glow, seed, sharp, vig, sat, aspect, nightK, warm;
#include <tonemapping_pars_fragment>
void main(){
  vec3 c = texture2D(t, vUv).rgb;
  // a touch of sharpening, held inside the range of the neighbours (no bright outlines)
  vec3 a = texture2D(t, vUv + vec2(px.x, 0.0)).rgb, b = texture2D(t, vUv - vec2(px.x, 0.0)).rgb, d = texture2D(t, vUv + vec2(0.0, px.y)).rgb, e = texture2D(t, vUv - vec2(0.0, px.y)).rgb;
  vec3 lo = min(c, min(min(a, b), min(d, e))), hi = max(c, max(max(a, b), max(d, e)));
  c = clamp(c + (4.0 * c - a - b - d - e) * sharp, lo, hi);
  c += texture2D(tGlow, vUv).rgb * glow / max(toneMappingExposure, 0.01);
  // very bright areas (a white shirt in the sun) keep their folds: the top of the range is rolled off before the film curve
  float m = max(c.r, max(c.g, c.b)) * toneMappingExposure; const float S0 = 0.75; const float S1 = 3.2;
  if (m > S0) c *= (S0 + (S1 - S0) * (1.0 - exp(-(m - S0) / (S1 - S0) * 0.62))) / m;
  c = ACESFilmicToneMapping(c);
  // grade: shadows slightly blue, lights slightly warm, richer colours
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, sat);
  c *= mix(vec3(0.965, 0.99, 1.05), vec3(1.0), smoothstep(0.0, 0.35, l));
  c *= mix(vec3(1.0), vec3(1.025, 1.004, 0.965), smoothstep(0.25, 0.9, l) * warm);
  vec2 q = (vUv - 0.5) * vec2(mix(1.0, aspect, 0.35), 1.0);
  c *= 1.0 - vig * smoothstep(0.22, 0.95, dot(q, q) * 2.2);
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(0.41666)) - 0.055, step(0.0031308, c));
  float n = fract(sin(dot(gl_FragCoord.xy + seed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  c += n * (0.010 + 0.010 * nightK) * (1.0 - 0.6 * l);                                    // fine grain, also hides colour steps in the night sky
  gl_FragColor = vec4(c, 1.0);
}`;

export class FilmPass extends Pass {
  constructor() {
    super();
    const T = () => ({ value: null }), V = () => ({ value: new THREE.Vector2() });
    this.bright = quad(BRIGHT, { t: T(), px: V(), exposure: { value: 1 }, knee: { value: 1.5 } });
    this.down = quad(DOWN, { t: T(), px: V() });
    this.up = quad(UP, { t: T(), big: T(), px: V(), mixK: { value: 0.9 } });
    this.film = quad(FINAL, { t: T(), tGlow: T(), px: V(), glow: { value: 0.16 }, seed: { value: 0 }, sharp: { value: 0.10 }, vig: { value: 0.3 }, sat: { value: 1.1 }, aspect: { value: 1.78 }, nightK: { value: 0 }, warm: { value: 1 }, toneMappingExposure: { value: 1 } });
    this.q = new FullScreenQuad(this.film);
    const rt = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.lev = [0, 1, 2, 3, 4].map(rt); this.sum = [0, 1, 2, 3].map(rt);
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    this.glowOn = true;
  }
  setSize(w, h) {
    this.w = w; this.h = h;
    this.lev.forEach((r, i) => r.setSize(Math.max(2, w >> (i + 2)), Math.max(2, h >> (i + 2)))); this.sum.forEach((r, i) => r.setSize(Math.max(2, w >> (i + 2)), Math.max(2, h >> (i + 2))));
  }
  draw(r, mat, target) { this.q.material = mat; r.setRenderTarget(target); this.q.render(r); }
  render(r, writeBuffer, readBuffer) {
    const auto = r.autoClear; r.autoClear = false;
    const { bright, down, up, film, lev, sum } = this, ex = r.toneMappingExposure;
    if (this.glowOn) {
      bright.uniforms.t.value = readBuffer.texture; bright.uniforms.px.value.set(1 / this.w, 1 / this.h); bright.uniforms.exposure.value = ex; this.draw(r, bright, lev[0]);
      for (let i = 1; i < lev.length; i++) { down.uniforms.t.value = lev[i - 1].texture; down.uniforms.px.value.set(1 / lev[i - 1].width, 1 / lev[i - 1].height); this.draw(r, down, lev[i]); }
      let from = lev[lev.length - 1];
      for (let i = sum.length - 1; i >= 0; i--) { up.uniforms.t.value = from.texture; up.uniforms.big.value = lev[i].texture; up.uniforms.px.value.set(0.5 / from.width, 0.5 / from.height); this.draw(r, up, sum[i]); from = sum[i]; }
      film.uniforms.tGlow.value = from.texture;
    } else film.uniforms.tGlow.value = this.black;
    const u = film.uniforms; u.t.value = readBuffer.texture; u.px.value.set(1 / this.w, 1 / this.h); u.aspect.value = this.w / this.h; u.seed.value = (u.seed.value + 7.13) % 97;
    u.toneMappingExposure.value = ex;
    this.draw(r, film, this.renderToScreen ? null : writeBuffer);
    r.autoClear = auto;
  }
}

// How bright the eye sees: rooms are darker than the garden, so inside the picture opens up and outside it closes, over about a second.
export function createEye({ renderer, camera, house, film }) {
  let ex = null;
  const api = { inside: 0, value: 0.8,
    update(dt, night) {
      const room = house?.roomAt?.(camera.position) ?? '', inside = room && room !== 'החצר' && !/חצר|מגרש|בריכה|מסלול|מרפסת/.test(room) ? 1 : 0;
      api.inside = inside;
      const want = inside ? THREE.MathUtils.lerp(0.86, 0.82, night) : THREE.MathUtils.lerp(0.74, 1.12, night);
      ex = ex == null || dt <= 0 ? want : ex + (want - ex) * (1 - Math.exp(-dt * 2.2));
      renderer.toneMappingExposure = api.value = ex;
      if (film) { film.film.uniforms.nightK.value = night; film.film.uniforms.glow.value = THREE.MathUtils.lerp(inside ? 0.022 : 0.04, inside ? 0.09 : 0.17, night); film.bright.uniforms.knee.value = THREE.MathUtils.lerp(1.5, 0.8, night); }
    } };
  return api;
}
