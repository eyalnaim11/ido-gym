// Third-person camera behind Ido. Mouse orbits (yaw/pitch), wheel zooms, a sphere sweep keeps
// it out of walls and ceilings. Exercises switch it to a fixed framing (setShot) and back.
import * as THREE from 'three';

const PIVOT_H = 1.12;          // look-at height above the feet (Ido is 1.35 m)
const SENS = 0.0024;

export function createCameraRig({ camera, phys, player }) {
  let yaw = player.yaw + Math.PI, pitch = -0.18, dist = 2.6, curDist = 2.6;
  let shot = null, shotBlend = 0;           // fixed framing for exercises
  let sh = 0, nx = 0, nv = 0, into = null, still = 0;      // shake, the little push, the way into an exercise shot, seconds since he moved the mouse
  let back = null;                          // the way home after a filmed moment close to him: around him, not through him
  let turnV = 0;
  let cine = null, cineT = 0, t = 0;        // a short filmed moment: fn(t) -> { pos, look } while it lasts, null = over
  const FOV = camera.fov, arm = new THREE.Vector3(), drift = { pos: new THREE.Vector3(), look: new THREE.Vector3() }, UP = new THREE.Vector3(0, 1, 0);
  const pivot = new THREE.Vector3(), desired = new THREE.Vector3(), dir = new THREE.Vector3();
  const freePos = new THREE.Vector3(), freeLook = new THREE.Vector3();
  const smPivot = new THREE.Vector3().copy(player.root.position).add(new THREE.Vector3(0, PIVOT_H, 0));

  return {
    get yaw() { return yaw; },
    // camYaw for the player: the direction the camera looks along (-Z rotated by yaw)
    get moveYaw() { return yaw; },
    get pitch() { return pitch; },
    assist: false,
    freeFov: true,                            // false while a station runs (football sets its own lens)
    // a hard contact: the picture trembles for a third of a second and dies out. a = 0.2 (a step) .. 1 (a fall)
    shakeOn: true, shake(a) { if (this.shakeOn) sh = Math.min(1, Math.max(sh, a)); },
    nudge(a) { if (this.shakeOn) nv += a * 14; },      // a tiny push towards what he looks at, springs back (the end of a rep)
    setYaw(v) { yaw = v; },
    cut() { shotBlend = 0; this._lastShot = null; back = null; curDist = 9; },      // the next picture is a new shot: nothing glides across
    playCine(fn) { cine = fn; cineT = 0; }, get cine() { return !!cine; },
    stopCine() { cine = null; },
    setShot(s, intro = null) { shot = s; into = s && intro ? { t: 0, ...intro } : null; if (into) shotBlend = 1; },                 // { pos: Vector3, look: Vector3 } in world space, or null
    snapBehind() { yaw = player.yaw + Math.PI; },
    update(dt, inp) {
      this.place(dt, inp);
      if (sh > 0.004) {
        const k = sh * sh; sh *= Math.exp(-7.5 * dt); if (sh < 0.004) sh = 0;
        camera.rotateX((Math.sin(t * 71) + Math.sin(t * 113 + 1)) * 0.0085 * k); camera.rotateY((Math.sin(t * 83 + 2) + Math.sin(t * 59)) * 0.006 * k); camera.rotateZ(Math.sin(t * 67 + 4) * 0.006 * k);
      }
      if (nx || nv) { nv += (-260 * nx - 26 * nv) * Math.min(dt, 0.03); nx += nv * Math.min(dt, 0.03); if (Math.abs(nx) + Math.abs(nv) < 1e-4) nx = nv = 0; camera.translateZ(-nx); }
    },
    place(dt, inp) {
      t += dt;
      if (cine) {
        const c = cine(cineT); cineT += dt;
        if (c) { camera.position.copy(c.pos); camera.lookAt(c.look); this._lastShot = { pos: c.pos.clone(), look: c.look.clone() }; shotBlend = 1; return; }
        cine = null;
        const L = this._lastShot; if (L) { arm.copy(L.pos).sub(smPivot); const r = Math.hypot(arm.x, arm.z); if (r < 4) { back = { t: 0, a: Math.atan2(arm.x, arm.z), r, y: arm.y, look: L.look.clone() }; shotBlend = 0; } }
      }
      if (!shot) {
        yaw -= inp.dx * SENS;
        pitch = THREE.MathUtils.clamp(pitch - inp.dy * SENS, -1.2, 0.55);
        // he walks sideways and leaves the mouse alone: the camera drifts round behind him; and it slides off a wall before the wall comes
        // between them. The mouse always wins: nothing of this for 1.2 s after he moved it.
        still = Math.abs(inp.dx) + Math.abs(inp.dy) > 0.5 ? 0 : still + dt;
        if (this.assist && still > 1.2 && player.st.mode === 'free' && player.st.speed > 0.8) {
          let d = player.yaw + Math.PI - yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
          let v = Math.abs(d) < 2.4 ? Math.sin(d) * 0.75 : 0;
          const free = s => { dir.set(Math.sin(yaw + s) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw + s) * Math.cos(pitch)).normalize(); return phys.castSphere(smPivot, dir, dist, 0.16, player.ch.collider) ?? dist; };
          const a = free(0.5), b = free(-0.5); if (Math.abs(a - b) > 0.25) v += THREE.MathUtils.clamp((a - b) / dist, -1, 1) * 0.9;
          turnV += (v - turnV) * (1 - Math.exp(-4 * dt)); yaw += turnV * THREE.MathUtils.smoothstep(still, 1.2, 2) * dt;
        } else turnV = 0;
      }
      if (inp.wheel) dist = THREE.MathUtils.clamp(dist + inp.wheel * 0.35, 1.3, 5);

      // pivot follows the player with a little smoothing (stairs and landing don't jolt the view)
      pivot.copy(player.root.position); pivot.y += PIVOT_H;
      // swimming: the body lies at the surface, so look from over the water (treading water at the wall put the pivot at the coping and
      // the camera pulled in behind his head)
      if (player.st.swimming && player.st.waterY != null) pivot.y = Math.max(pivot.y, player.st.waterY + 0.6);
      smPivot.x = pivot.x; smPivot.z = pivot.z;
      smPivot.y += (pivot.y - smPivot.y) * (1 - Math.exp(-12 * dt));

      // camera sits at yaw/pitch around the pivot; yaw = 0 means the camera is on +Z looking -Z
      dir.set(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).normalize();
      const hit = phys.castSphere(smPivot, dir, dist, 0.16, player.ch.collider);
      const allowed = hit === null ? dist : Math.max(0.35, hit - 0.05);
      // pull in instantly, ease back out
      curDist = allowed < curDist ? allowed : curDist + (allowed - curDist) * (1 - Math.exp(-4 * dt));
      freePos.copy(smPivot).addScaledVector(dir, curDist);
      freeLook.copy(smPivot);

      if (shot) back = null;
      if (back && (back.t += dt) < 1.1) {
        const k0 = back.t / 1.1, k = k0 * k0 * (3 - 2 * k0); arm.copy(freePos).sub(smPivot);
        let da = Math.atan2(arm.x, arm.z) - back.a; da = Math.atan2(Math.sin(da), Math.cos(da));
        const a = back.a + da * k, rr = THREE.MathUtils.lerp(back.r, Math.hypot(arm.x, arm.z), k), y = THREE.MathUtils.lerp(back.y, arm.y, k);
        dir.set(Math.sin(a) * rr, y, Math.cos(a) * rr); const len = dir.length(); dir.normalize();
        const h = phys.castSphere(smPivot, dir, len, 0.16, player.ch.collider), room = h === null ? len : Math.max(0.35, h - 0.05);
        back.len = back.len === undefined || room < back.len ? room : back.len + (room - back.len) * (1 - Math.exp(-6 * dt));
        camera.position.copy(smPivot).addScaledVector(dir, Math.min(len, back.len)); desired.lerpVectors(back.look, freeLook, k); camera.lookAt(desired);
        player.life && (player.life.lookPitch = pitch + 0.18); return;
      }
      back = null;
      const target = shot ? 1 : 0;
      shotBlend += (target - shotBlend) * (1 - Math.exp(-5 * dt));
      if (shot) {
        // a hand-held feel: the exercise camera breathes a few centimetres around its place instead of standing dead still
        arm.copy(shot.pos).sub(shot.look).applyAxisAngle(UP, Math.sin(t * 0.33) * 0.045).multiplyScalar(1 + Math.sin(t * 0.21) * 0.018);
        // the first second: the camera comes round and closer into its place
        if (into && (into.t += dt) < into.len) { const k = 1 - into.t / into.len, e = k * k * k; arm.applyAxisAngle(UP, into.a * e).multiplyScalar(1 + into.k * e); }
        drift.pos.copy(shot.look).add(arm); drift.pos.y += Math.sin(t * 0.47) * 0.012; drift.look.copy(shot.look);
        camera.position.lerpVectors(freePos, drift.pos, shotBlend);
        desired.lerpVectors(freeLook, shot.look, shotBlend);
      } else {
        if (shotBlend > 0.01 && this._lastShot) {
          camera.position.lerpVectors(freePos, this._lastShot.pos, shotBlend);
          desired.lerpVectors(freeLook, this._lastShot.look, shotBlend);
        } else { camera.position.copy(freePos); desired.copy(freeLook); }
      }
      if (shot) this._lastShot = shot;
      camera.lookAt(desired);
      player.life && (player.life.lookPitch = pitch + 0.18);
      // sprinting opens the lens a little = speed
      if (this.freeFov) {
        const want = FOV + 7 * THREE.MathUtils.smoothstep(player.st.mode === 'free' && !player.st.swimming ? player.st.speed : 0, 3.1, 4.4), d = (want - camera.fov) * (1 - Math.exp(-4 * dt));
        if (Math.abs(want - camera.fov) > 0.01) { camera.fov += d; camera.updateProjectionMatrix(); }
      }
    },
  };
}
