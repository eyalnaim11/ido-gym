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
    sun.intensity = 3.4 * k;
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
    // regenerate the cube + environment
    sky.visible = true;
    cubeCam.update(renderer, skyScene);
    if (envRT) envRT.dispose();
    envRT = pmrem.fromCubemap(cubeRT.texture);
    scene.background = cubeRT.texture;
    scene.environment = envRT.texture;
    scene.environmentIntensity = THREE.MathUtils.lerp(0.12, 1.0, k);
    const fogC = new THREE.Color().setRGB(0.72, 0.8, 0.88).multiplyScalar(THREE.MathUtils.lerp(0.06, 1, k));
    if (dayK > 0) fogC.lerp(horizon.clone().multiplyScalar(0.85), dayK);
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
