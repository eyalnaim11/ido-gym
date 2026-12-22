// Sky, sun, image-based lighting, fog and shadow setup.
//   const env = createEnvironment({ scene, renderer, quality });   // env.sun, env.update(dt), env.setTimeOfDay(0..1)
// The Sky shader is rendered into a cube map (own scene) which becomes scene.background and, through
// PMREM, scene.environment. It is re-generated only when the time of day changes.
// Interior materials can read env.envTexture() with their own envMapIntensity (scene.environmentIntensity
// only applies to materials without an envMap of their own).
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

// A real daylight sky: Poly Haven "Kloofendal 48d Partly Cloudy (Pure Sky)" (CC0, 2K) blended over the procedural Sky by the sun's height,
// so sunrise / sunset / night stay procedural. The HDRI is turned so its brightest cloud sits under the real sun's azimuth, its sun glare is
// compressed (a soft disc is drawn at the true sun position instead) and its lower half is replaced by a ground colour.
const LIGHT_GAIN = 2.8;
const HDRI_URL = new URL('../assets/hdri/kloofendal_48d_partly_cloudy_puresky_2k.hdr', import.meta.url).href;
const DOME_VS = 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
// the night sky (only when the sun is down): deep blue, lighter towards the horizon, stars and a moon with a soft halo
const NIGHT_FS = `
varying vec3 vDir; uniform float amount; uniform vec3 moonDir;
float h31(vec3 p){ p = fract(p * vec3(443.897, 441.423, 437.195)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main(){
  vec3 d = normalize(vDir); float up = max(d.y, 0.0);
  vec3 c = mix(vec3(0.050, 0.078, 0.150), vec3(0.008, 0.016, 0.052), pow(up, 0.55));
  float milky = pow(max(0.0, 1.0 - abs(dot(d, normalize(vec3(0.55, 0.35, -0.75)))) * 2.6), 2.0) * (0.35 + 0.65 * n3(d * 9.0)) ;
  c += vec3(0.030, 0.034, 0.055) * milky;
  for (int k = 0; k < 2; k++) {                                  // two star layers: a few big, many small
    float s = k == 0 ? 60.0 : 130.0; vec3 g = d * s, id = floor(g); float r = h31(id + float(k) * 17.0);
    vec3 ctr = id + 0.3 + 0.4 * vec3(h31(id + 3.1), h31(id + 7.7), h31(id + 11.3));
    float a = smoothstep(k == 0 ? 0.13 : 0.20, 0.0, length(g - ctr)) * step(k == 0 ? 0.972 : 0.955, r);
    c += a * mix(vec3(1.0, 0.85, 0.7), vec3(0.75, 0.86, 1.0), h31(id + 5.0)) * (k == 0 ? 1.6 : 0.55) * smoothstep(0.02, 0.22, d.y);
  }
  float cm = dot(d, moonDir), disc = smoothstep(0.99925, 0.99940, cm);
  vec3 md = (d - moonDir * cm) * 26.0; float sea = 0.72 + 0.28 * smoothstep(0.35, 0.62, n3(md * 2.1 + 4.0));
  c = mix(c, vec3(1.25, 1.22, 1.12) * sea, disc);
  c += vec3(0.45, 0.55, 0.85) * (pow(max(cm, 0.0), 700.0) * 0.35 + pow(max(cm, 0.0), 40.0) * 0.045) * (1.0 - disc);
  c = mix(c, vec3(0.020, 0.028, 0.030), smoothstep(0.0, -0.08, d.y));
  gl_FragColor = vec4(c, amount);
}`;
export const MOON_DIR = new THREE.Vector3(-0.52, 0.5, -0.69).normalize();
const DOME_FS = `
varying vec3 vDir; uniform sampler2D map; uniform float rotU, amount, exposure, sunK; uniform vec3 sunDir, sunCol, ground, haze;
void main(){
  vec3 d = normalize(vDir);
  vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5 - rotU, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
  vec3 c = texture2D(map, uv).rgb * exposure;
  float below = smoothstep(0.0, -0.10, d.y);
  c = mix(c, haze, smoothstep(0.02, -0.02, d.y) * 0.6);
  c = mix(c, ground, below);
  float cs = dot(d, sunDir);
  c += sunCol * (smoothstep(0.99995, 0.99999, cs) * 60.0 + pow(max(cs, 0.0), 900.0) * 6.0 + pow(max(cs, 0.0), 40.0) * 0.35) * sunK;
  gl_FragColor = vec4(c, amount);
}`;

export function createEnvironment({ scene, renderer, quality }) {
  const q = quality || { shadowMapSize: 2048, shadows: true, shadowRadius: 3 };
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.85;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = q.shadows !== false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (q.pixelRatio) renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));

  // --- sky -> cube -> PMREM
  const skyScene = new THREE.Scene();
  const sky = new Sky();
  sky.scale.setScalar(10000);
  skyScene.add(sky);
  const su = sky.material.uniforms;
  su.turbidity.value = 3.2;
  su.rayleigh.value = 1.6;
  su.mieCoefficient.value = 0.004;
  su.mieDirectionalG.value = 0.82;
  // HDRI dome: drawn over the procedural sky inside the cube pass, alpha = how much daylight sky there is
  const domeMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, rotU: { value: 0 }, amount: { value: 0 }, exposure: { value: 0.85 }, sunK: { value: 1 }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(1, 0.9, 0.7) },
      ground: { value: new THREE.Color(0.1, 0.13, 0.07) }, haze: { value: new THREE.Color(0.7, 0.8, 0.9) } },
    vertexShader: DOME_VS, fragmentShader: DOME_FS, side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 24), domeMat); dome.renderOrder = 5; dome.visible = false; skyScene.add(dome);
  const nightMat = new THREE.ShaderMaterial({ uniforms: { amount: { value: 0 }, moonDir: { value: MOON_DIR } }, vertexShader: DOME_VS, fragmentShader: NIGHT_FS, side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
  const nightDome = new THREE.Mesh(dome.geometry, nightMat); nightDome.renderOrder = 6; nightDome.visible = false; skyScene.add(nightDome);
  let sunAz0 = 0, horizon = new THREE.Color(0.72, 0.8, 0.88);
  const cubeRT = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter });
  const cubeCam = new THREE.CubeCamera(0.1, 20000, cubeRT);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;

  // --- sun
  const sun = new THREE.DirectionalLight(0xfff0dc, 3.2);
  sun.castShadow = q.shadows !== false;
  sun.shadow.mapSize.set(q.shadowMapSize || 2048, q.shadowMapSize || 2048);
  const sc = sun.shadow.camera;
  sc.left = -27; sc.right = 27; sc.top = 27; sc.bottom = -27; sc.near = 5; sc.far = 160;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = q.shadowRadius || 3;
  sun.target.position.set(0, 0, 0);
  scene.add(sun, sun.target);

  scene.fog = new THREE.Fog(0xbfd0de, 55, 420);
  scene.environmentIntensity = 1.0;

  let tod = -1;
  const sunDir = new THREE.Vector3();

  // 0 = midnight, 0.25 = sunrise, 0.5 = noon, 0.75 = sunset. Sun swings east(+x) -> south(+z) -> west(-x).
  function sunVector(t) {
    const elev = Math.asin(Math.max(-1, Math.min(1, Math.sin((t - 0.25) * Math.PI * 2) * 0.9)));
    const th = Math.PI * ((t - 0.25) / 0.5);
    const h = Math.cos(elev);
    return sunDir.set(Math.cos(th) * h, Math.sin(elev), Math.sin(th) * h).clone();
  }

  // load + prepare the HDRI (async: the procedural sky is used until it arrives, then the cube is regenerated)
  const ready = new RGBELoader().setDataType(THREE.FloatType).loadAsync(HDRI_URL).then((tex) => {
    const { data, width: w, height: h } = tex.image, half = new Uint16Array(data.length), DU = THREE.DataUtils;
    let best = 0, bx = 0, hr = 0, hg = 0, hb = 0, hn = 0;
    for (let y = 0; y < h; y++) {
      const elev = Math.PI / 2 - (y + 0.5) / h * Math.PI;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4; let r = data[i], g = data[i + 1], b = data[i + 2];
        const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (L > best && elev > 0.2) { best = L; bx = x; }
        if (L > 2) { const k = (2 + Math.min(L - 2, 40) * 0.05) / L; r *= k; g *= k; b *= k; }
        if (Math.abs(elev) < 0.07) { hr += r; hg += g; hb += b; hn++; }
        half[i] = DU.toHalfFloat(r); half[i + 1] = DU.toHalfFloat(g); half[i + 2] = DU.toHalfFloat(b); half[i + 3] = DU.toHalfFloat(1);
      }
    }
    sunAz0 = ((bx + 0.5) / w - 0.5) * Math.PI * 2;
    horizon.setRGB(hr / hn, hg / hn, hb / hn);
    const t2 = new THREE.DataTexture(half, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    t2.minFilter = t2.magFilter = THREE.LinearFilter; t2.wrapS = THREE.RepeatWrapping; t2.wrapT = THREE.ClampToEdgeWrapping; t2.flipY = true; t2.generateMipmaps = false; t2.needsUpdate = true;
    tex.dispose();
    domeMat.uniforms.map.value = t2; dome.visible = true; hdri = t2;
    tod = -1; setTimeOfDay(todReq);
    return api;
  }).catch((e) => { console.warn('sky HDRI not loaded', e.message); return api; });
  let hdri = null, todReq = 0.655;

  function setTimeOfDay(t) {
    t = ((t % 1) + 1) % 1;
    if (Math.abs(t - tod) < 1e-4) return;
    tod = todReq = t;
    const d = sunVector(t);
    su.sunPosition.value.copy(d);
    const elev = Math.asin(d.y);
    // warm and weaker near the horizon, off at night
    const k = THREE.MathUtils.smoothstep(elev, -0.02, 0.22);
    sun.intensity = 4.1 * k;
    sun.color.setRGB(1.0, THREE.MathUtils.lerp(0.62, 0.95, Math.min(1, elev / 0.7)), THREE.MathUtils.lerp(0.4, 0.86, Math.min(1, elev / 0.8)));
    sun.position.copy(d).multiplyScalar(90);
    sun.visible = k > 0.001;
    // daylight HDRI over the procedural sky while the sun is well above the horizon
    const dayK = hdri ? THREE.MathUtils.smoothstep(elev, 0.1, 0.34) : 0;
    const du = domeMat.uniforms; du.amount.value = dayK; du.rotU.value = (Math.atan2(d.z, d.x) - sunAz0) / (Math.PI * 2);
    du.sunDir.value.copy(d); du.sunCol.value.setRGB(1, THREE.MathUtils.lerp(0.62, 0.94, Math.min(1, elev / 0.7)), THREE.MathUtils.lerp(0.4, 0.86, Math.min(1, elev / 0.8))); du.sunK.value = k;
    // the HDRI sky is much darker than the procedural one (zenith ~0.2 vs 1.2): the cube carries it x LIGHT_GAIN so the ambient light matches the old look,
    // the background is scaled back down so the visible sky keeps the photo's own brightness
    du.exposure.value = 0.85 * LIGHT_GAIN; du.haze.value.copy(horizon).multiplyScalar(du.exposure.value);
    scene.backgroundIntensity = 1 / THREE.MathUtils.lerp(1, LIGHT_GAIN, dayK);
    du.ground.value.copy(horizon).multiply(new THREE.Color(1.0, 0.93, 0.74)).multiplyScalar(0.85 * 5 * (0.18 + 0.32 * k) * 1.3);      // sunlit grass bounce: kept as bright as the old sky's lower half
    const nightK = 1 - THREE.MathUtils.smoothstep(elev, -0.22, -0.02); nightMat.uniforms.amount.value = nightK; nightDome.visible = nightK > 0.001;
    // regenerate the cube + environment
    sky.visible = true;
    cubeCam.update(renderer, skyScene);
    if (envRT) envRT.dispose();
    envRT = pmrem.fromCubemap(cubeRT.texture);
    scene.background = cubeRT.texture;
    scene.environment = envRT.texture;
    scene.environmentIntensity = THREE.MathUtils.lerp(THREE.MathUtils.lerp(1.6, 1.0, nightK), 0.74, k);      // dusk: the sky is still bright and lights the ground (it was 0.12: a black garden under a glowing sky)
    const fogC = new THREE.Color().setRGB(0.72, 0.8, 0.88).multiplyScalar(THREE.MathUtils.lerp(0.22, 1, k));
    if (dayK > 0) fogC.lerp(horizon.clone().multiplyScalar(0.85), dayK);
    if (nightK > 0) fogC.lerp(new THREE.Color(0.040, 0.062, 0.115), nightK);
    scene.fog.color.copy(fogC);
  }

  setTimeOfDay(0.655);   // sunny late afternoon

  const api = {
    sun, sky, ready, dome, cube: () => cubeRT, get timeOfDay() { return tod; },
    envTexture: () => scene.environment,
    update(dt) { /* sun/sky are static until setTimeOfDay is called */ },
    setTimeOfDay,
    dispose() { cubeRT.dispose(); if (envRT) envRT.dispose(); if (hdri) hdri.dispose(); domeMat.dispose(); pmrem.dispose(); scene.remove(sun, sun.target); },
  };
  return api;
}
