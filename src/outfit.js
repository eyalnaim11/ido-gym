// Clothes colours: the shirt, shorts and shoes of Ido's single scanned texture are recoloured in the
// shader. A height band per vertex (bind pose) says where each garment can be; a colour test per
// texel says what is cloth (white shirt / dark blue shorts / dark shoes) and not skin or hair.
// The texel's brightness is kept, so folds and shading stay.
import * as THREE from 'three';

export const OUTFIT_COLORS = {
  shirt: [['#f2f2f2', 'לבנה'], ['#c7302b', 'אדומה'], ['#1f5fbf', 'כחולה'], ['#2e8b57', 'ירוקה'], ['#f0b429', 'צהובה'], ['#222428', 'שחורה'], ['#ff7a1a', 'כתומה'], ['#7b4fd6', 'סגולה']],
  shorts: [['#1b2235', 'כחול כהה'], ['#222428', 'שחור'], ['#6b6f76', 'אפור'], ['#c7302b', 'אדום'], ['#f2f2f2', 'לבן'], ['#2e8b57', 'ירוק']],
  shoes: [['#1a1a1a', 'שחורות'], ['#f2f2f2', 'לבנות'], ['#c7302b', 'אדומות'], ['#1f5fbf', 'כחולות'], ['#f0b429', 'צהובות']],
};
export const OUTFIT_PRICE = 15;
const DEFAULTS = { shirt: '#f2f2f2', shorts: '#1b2235', shoes: '#1a1a1a' };

// White dots on dark cloth and hair: the scanned texture is hundreds of small islands packed side by side, so the shrunken copies of the
// picture (mipmaps) and the samples just outside a triangle's edge picked up the neighbour island. No mipmaps + centroid sampling = clean.
export function cleanSeams(mat) {
  const map = mat.map; if (!map) return;
  if (map.generateMipmaps) { map.generateMipmaps = false; map.minFilter = THREE.LinearFilter; map.needsUpdate = true; }
  const own = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    own.call(mat, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\ncentroid out vec2 cUv;').replace('#include <uv_vertex>', '#include <uv_vertex>\ncUv = vMapUv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <uv_pars_fragment>', '#include <uv_pars_fragment>\ncentroid in vec2 cUv;')
      .replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment.replace('vMapUv )', 'cUv )'));
  };
  mat.customProgramCacheKey = () => key + '+seams'; mat.needsUpdate = true;
}

export function setupOutfit(model) {
  const uniforms = {
    uShirt: { value: new THREE.Color(DEFAULTS.shirt) }, uShorts: { value: new THREE.Color(DEFAULTS.shorts) }, uShoes: { value: new THREE.Color(DEFAULTS.shoes) },
    uOn: { value: new THREE.Vector3(0, 0, 0) },   // which garments differ from the original (skip the work otherwise)
  };
  model.traverse(o => {
    if (!o.isSkinnedMesh) return;
    const pos = o.geometry.attributes.position, n = pos.count;
    const zone = new Float32Array(n * 3);
    const band = (y, a, b, s) => THREE.MathUtils.smoothstep(y, a - s, a + s) * (1 - THREE.MathUtils.smoothstep(y, b - s, b + s));
    for (let i = 0; i < n; i++) {
      const y = pos.getY(i);                         // bind pose, model units (feet 0 .. head 1.90)
      zone[i * 3] = band(y, 0.86, 1.62, 0.03);       // shirt: hem (over the shorts' waistband) to neck
      zone[i * 3 + 1] = band(y, 0.5, 1.06, 0.04);    // shorts: above the knee to the waist
      zone[i * 3 + 2] = band(y, -1, 0.115, 0.02);    // shoes
    }
    o.geometry.setAttribute('aZone', new THREE.BufferAttribute(zone, 3));
    const mat = o.material;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aZone;\nvarying vec3 vZone;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvZone = aZone;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vZone;\nuniform vec3 uShirt, uShorts, uShoes, uOn;')
        .replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec3 c = diffuseColor.rgb;
          float l = dot(c, vec3(0.299, 0.587, 0.114));
          float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
          float sat = (mx - mn) / max(mx, 1e-3);
          float shirt = uOn.x * vZone.x * smoothstep(0.28, 0.4, l) * (1.0 - smoothstep(0.14, 0.24, sat));
          float shorts = uOn.y * vZone.y * (1.0 - smoothstep(0.07, 0.12, l));
          float shoes = uOn.z * vZone.z * (1.0 - smoothstep(0.12, 0.25, l));
          // keep the cloth's light and shadow: white cloth ~0.55 linear, dark cloth ~0.03
          vec3 tShirt = uShirt * clamp(l / 0.55, 0.0, 1.35);
          vec3 tShorts = uShorts * clamp(l / 0.008, 0.45, 1.6);
          vec3 tShoes = uShoes * clamp(l / 0.01, 0.45, 1.6);
          diffuseColor.rgb = mix(diffuseColor.rgb, tShirt, shirt);
          diffuseColor.rgb = mix(diffuseColor.rgb, tShorts, shorts);
          diffuseColor.rgb = mix(diffuseColor.rgb, tShoes, shoes);
        }`);
    };
    mat.customProgramCacheKey = () => 'ido-outfit';
    cleanSeams(mat);
  });
  return {
    set({ shirt, shorts, shoes } = {}) {
      const on = uniforms.uOn.value;
      if (shirt) { uniforms.uShirt.value.set(shirt); on.x = shirt.toLowerCase() === DEFAULTS.shirt ? 0 : 1; }
      if (shorts) { uniforms.uShorts.value.set(shorts); on.y = shorts.toLowerCase() === DEFAULTS.shorts ? 0 : 1; }
      if (shoes) { uniforms.uShoes.value.set(shoes); on.z = shoes.toLowerCase() === DEFAULTS.shoes ? 0 : 1; }
    },
  };
}
