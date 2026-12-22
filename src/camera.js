// Third-person camera behind Ido. Mouse orbits (yaw/pitch), wheel zooms, a sphere sweep keeps
// it out of walls and ceilings. Exercises switch it to a fixed framing (setShot) and back.
import * as THREE from 'three';

const PIVOT_H = 1.12;          // look-at height above the feet (Ido is 1.35 m)
const SENS = 0.0024;

export function createCameraRig({ camera, phys, player }) {
  let yaw = player.yaw + Math.PI, pitch = -0.18, dist = 2.6, curDist = 2.6;
  let shot = null, shotBlend = 0;           // fixed framing for exercises
  let back = null;                          // the way home after a filmed moment close to him: around him, not through him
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
    freeFov: true,                            // false while a station runs (football sets its own lens)
    playCine(fn) { cine = fn; cineT = 0; }, get cine() { return !!cine; },
    stopCine() { cine = null; },
    setShot(s) { shot = s; },                 // { pos: Vector3, look: Vector3 } in world space, or null
    snapBehind() { yaw = player.yaw + Math.PI; },
    update(dt, inp) {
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
