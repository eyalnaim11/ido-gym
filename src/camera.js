// Third-person camera behind Ido. Mouse orbits (yaw/pitch), wheel zooms, a sphere sweep keeps
// it out of walls and ceilings. Exercises switch it to a fixed framing (setShot) and back.
import * as THREE from 'three';

const PIVOT_H = 1.12;          // look-at height above the feet (Ido is 1.35 m)
const SENS = 0.0024;

export function createCameraRig({ camera, phys, player }) {
  let yaw = player.yaw + Math.PI, pitch = -0.18, dist = 2.6, curDist = 2.6;
  let shot = null, shotBlend = 0;           // fixed framing for exercises
  const pivot = new THREE.Vector3(), desired = new THREE.Vector3(), dir = new THREE.Vector3();
  const freePos = new THREE.Vector3(), freeLook = new THREE.Vector3();
  const smPivot = new THREE.Vector3().copy(player.root.position).add(new THREE.Vector3(0, PIVOT_H, 0));

  return {
    get yaw() { return yaw; },
    // camYaw for the player: the direction the camera looks along (-Z rotated by yaw)
    get moveYaw() { return yaw; },
    setShot(s) { shot = s; },                 // { pos: Vector3, look: Vector3 } in world space, or null
    snapBehind() { yaw = player.yaw + Math.PI; },
    update(dt, inp) {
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

      const target = shot ? 1 : 0;
      shotBlend += (target - shotBlend) * (1 - Math.exp(-5 * dt));
      if (shot) {
        camera.position.lerpVectors(freePos, shot.pos, shotBlend);
        desired.lerpVectors(freeLook, shot.look, shotBlend);
      } else {
        if (shotBlend > 0.01 && this._lastShot) {
          camera.position.lerpVectors(freePos, this._lastShot.pos, shotBlend);
          desired.lerpVectors(freeLook, this._lastShot.look, shotBlend);
        } else { camera.position.copy(freePos); desired.copy(freeLook); }
      }
      if (shot) this._lastShot = shot;
      camera.lookAt(desired);
    },
  };
}
