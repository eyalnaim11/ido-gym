// Live mirrors: the gym's mirrors show the real room and Ido himself (planar reflection, like three's Reflector).
// The two nearest mirror walls in view are live, but only ONE reflection is drawn per frame (they take turns). All other
// mirrors, and slower computers, keep the still picture that house.js captured into a cube map.
import * as THREE from 'three';

const RANGE = 13;           // metres from the camera
const VS = `
uniform mat4 textureMatrix; varying vec4 vUv4; varying vec2 vUv;
void main(){ vUv = uv; vUv4 = textureMatrix * modelMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FS = `
uniform sampler2D tDiffuse; uniform vec3 tint; varying vec4 vUv4; varying vec2 vUv;
void main(){
  vec3 c = texture2DProj(tDiffuse, vUv4).rgb * tint;
  vec2 e = min(vUv, 1.0 - vUv); c *= 0.9 + 0.1 * smoothstep(0.0, 0.012, min(e.x, e.y));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createMirrors({ scene, camera, renderer, house, phys, player }) {
  const slots = [0, 1].map(() => {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS,
      uniforms: { tDiffuse: { value: rt.texture }, textureMatrix: { value: new THREE.Matrix4() }, tint: { value: new THREE.Color(0.93, 0.96, 0.95) } } });
    return { rt, mat, wall: null, fresh: false };
  });
  const vcam = new THREE.PerspectiveCamera();
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), size = new THREE.Vector2();
  const n = new THREE.Vector3(), p0 = new THREE.Vector3(), eye = new THREE.Vector3(), v = new THREE.Vector3(), t = new THREE.Vector3(), rot = new THREE.Matrix4();
  const clip = new THREE.Vector4(), q = new THREE.Vector4(), plane = new THREE.Plane();
  let walls = [], stage = -1, frame = 0, turn = 0;
  const api = { on: true, get live() { return slots.map(s => s.wall).filter(Boolean); }, get walls() { return walls; }, renders: 0 };

  // mirrors hanging on the same wall share one reflection
  function collect() {
    slots.forEach(release); walls = []; stage = house?.stage ?? 0;
    scene.traverse(o => {
      if (o.name !== 'mirror' || !o.isMesh) return;
      o.updateWorldMatrix(true, false);
      const nn = new THREE.Vector3(0, 0, 1).transformDirection(o.matrixWorld), c = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), d = c.dot(nn);
      let w = walls.find(x => x.n.dot(nn) > 0.999 && Math.abs(x.d - d) < 0.02);
      if (!w) walls.push(w = { n: nn, d, meshes: [], still: [], box: new THREE.Box3(), pts: [] });
      const { width: W, height: H } = o.geometry.parameters;
      w.meshes.push(o); w.still.push(o.material); w.box.union(new THREE.Box3().setFromObject(o).expandByScalar(0.01));
      for (const k of [-0.42, 0, 0.42]) for (const h of [-0.35, 0.35]) w.pts.push(new THREE.Vector3(W * k, H * h, 0.12).applyMatrix4(o.matrixWorld));
    });
  }
  function release(s) { if (s.wall) s.wall.meshes.forEach((m, i) => { m.material = s.wall.still[i]; }); s.wall = null; s.fresh = false; }
  function open(w) {        // is any point of the glass really visible (not behind a wall)? gym machines are open frames: the ray goes on through them
    return w.pts.some(p => {
      v.copy(p).sub(eye); const L = v.length() - 0.02; v.normalize(); t.copy(eye);
      for (let gone = 0, k = 0; k < 8; k++) {
        const h = phys.rayHit(t, v, L - gone, player.ch.collider);
        if (!h) return true;
        if (h.tag !== 'machine') return false;
        gone += h.t + 0.35; if (gone >= L) return true;
        t.copy(eye).addScaledVector(v, gone);
      }
      return false;
    });
  }
  function pick() {
    pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pv);
    const near = [];
    for (const w of walls) {
      if (eye.dot(w.n) - w.d < 0.05 || !frustum.intersectsBox(w.box)) continue;
      const d = w.box.distanceToPoint(eye);
      if (d < RANGE) near.push([d, w]);
    }
    return near.sort((a, b) => a[0] - b[0]).map(x => x[1]).filter(open).slice(0, 2);
  }
  api.render = () => {
    if (!api.on) { slots.forEach(release); return; }
    if ((house?.stage ?? 0) !== stage) collect();
    if (!walls.length) return;
    camera.updateMatrixWorld(); eye.setFromMatrixPosition(camera.matrixWorld);
    if (frame++ % 6 === 0 || slots.some(s => s.wall && eye.dot(s.wall.n) - s.wall.d < 0.05)) {
      const want = pick();
      for (const s of slots) if (s.wall && !want.includes(s.wall)) release(s);
      for (const w of want) if (!slots.some(s => s.wall === w)) slots.find(s => !s.wall).wall = w;       // it goes live once its first picture is drawn
    }
    const used = slots.filter(s => s.wall); if (!used.length) return;
    const news = used.filter(s => !s.fresh);
    for (const s of news.length ? news : [used[turn++ % used.length]]) draw(s);
  };
  function draw(slot) {
    const live = slot.wall, { rt, mat } = slot;
    renderer.getDrawingBufferSize(size);
    const W = Math.round(size.x * 0.8), H = Math.round(size.y * 0.8);
    if (rt.width !== W || rt.height !== H) rt.setSize(W, H);
    // the camera mirrored in the wall
    n.copy(live.n); p0.copy(n).multiplyScalar(live.d);
    rot.extractRotation(camera.matrixWorld);
    v.copy(p0).sub(eye).reflect(n).negate().add(p0); vcam.position.copy(v);
    t.set(0, 0, -1).applyMatrix4(rot).add(eye); t.copy(p0.clone().sub(t)).reflect(n).negate().add(p0);
    vcam.up.set(0, 1, 0).applyMatrix4(rot).reflect(n); vcam.lookAt(t);
    vcam.near = camera.near; vcam.far = camera.far; vcam.updateMatrixWorld(); vcam.projectionMatrix.copy(camera.projectionMatrix);
    const tm = mat.uniforms.textureMatrix.value;
    tm.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);
    // cut away everything behind the glass (oblique near plane)
    plane.setFromNormalAndCoplanarPoint(n, p0).applyMatrix4(vcam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = vcam.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1 - 0.003; e[14] = clip.w;
    const was = renderer.getRenderTarget(), sh = renderer.shadowMap.autoUpdate;
    live.meshes.forEach(m => { m.visible = false; });
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, vcam); renderer.setRenderTarget(was);
    renderer.shadowMap.autoUpdate = sh;
    live.meshes.forEach(m => { m.visible = true; });
    if (!slot.fresh) { slot.fresh = true; live.meshes.forEach(m => { m.material = mat; }); }
    api.renders++;
  }
  return api;
}
