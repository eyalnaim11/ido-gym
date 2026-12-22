// A light breeze for everything that grows outside: grass blades, flowers, bushes and trees sway together in slow gusts that travel over
// the garden. Done in the vertex shader (no cost on the CPU); the amount grows with the height over the ground, so roots never move.
// matte() = grass without the plastic shine: seen flat against the light the lawn turned almost white.
import * as THREE from 'three';

export const windUniforms = { windT: { value: 0 } };
const KIND = { grass: { amp: 0.055, h0: 0.0, h1: 0.45, flutter: 0.35 }, bush: { amp: 0.035, h0: 0.05, h1: 1.2, flutter: 0.5 }, tree: { amp: 0.11, h0: 0.6, h1: 5.0, flutter: 0.3 } };

export function addWind(mat, kind) {
  if (!mat || mat.userData.wind || new URLSearchParams(location.search).get('wind') === '0') return mat;
  const K = KIND[kind]; mat.userData.wind = kind;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.windT = windUniforms.windT; sh.uniforms.windK = { value: new THREE.Vector4(K.amp, K.h0, K.h1, K.flutter) };
    sh.vertexShader = 'uniform float windT; uniform vec4 windK;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  {
    vec4 wq = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      wq = instanceMatrix * wq;
    #endif
    wq = modelMatrix * wq;
    float wh = smoothstep(windK.y, windK.z, wq.y); wh *= wh;
    float gust = 0.55 + 0.45 * sin(windT * 0.45 - dot(wq.xz, vec2(0.11, 0.07)));
    float sw = sin(windT * 1.35 + dot(wq.xz, vec2(0.35, 0.22))) * 0.7 + 0.35;
    float fl = sin(windT * 5.1 + dot(wq.xyz, vec3(3.1, 4.3, 2.7))) * windK.w;
    vec3 wo = vec3(0.86, 0.0, 0.5) * (sw * gust + fl * 0.35 * gust) * windK.x * wh + vec3(-0.5, 0.25, 0.86) * fl * windK.x * 0.3 * wh;
    mvPosition.xyz += (viewMatrix * vec4(wo, 0.0)).xyz; gl_Position = projectionMatrix * mvPosition;
  }`);
  };
  mat.needsUpdate = true;
  return mat;
}
export function matte(mat, k = 0.25) {
  if (!mat || mat.userData.matte) return mat;
  mat.userData.matte = true;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.matteK = { value: k };
    sh.fragmentShader = 'uniform float matteK;\n' + sh.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n  material.specularColor *= matteK; material.specularF90 *= matteK;');
  };
  return mat;
}
