// Real light from the lamps outside after dark. The lamps in the models only glow by themselves; two warm point lights stand in for the two
// lamps nearest to Ido (a fixed number of lights, so no shader has to be rebuilt when they move) and cross-fade when he walks on.
// They fade out while he is indoors: a point light has no shadow and would shine through the wall.
import * as THREE from 'three';

export function createLamps({ scene, house, player, camera }) {
  const lights = [0, 1].map(() => { const l = new THREE.PointLight(0xffb870, 0, 9, 1.7); l.userData.at = null; l.userData.k = 0; scene.add(l); return l; });
  let t = 0, want = [];
  return {
    lights,
    update(dt, night, inside) {
      if ((t -= dt) <= 0) {
        t = 0.3; const p = player.root.position, c = camera.position;
        want = (house.lamps || []).map(a => [Math.min(a.distanceToSquared(p), a.distanceToSquared(c) + 4), a]).sort((x, y) => x[0] - y[0]).slice(0, 2).filter(x => x[0] < 20 * 20).map(x => x[1]);
      }
      const on = inside ? 0 : THREE.MathUtils.smoothstep(night, 0.15, 0.6), f = dt > 0 ? 1 - Math.exp(-dt * 5) : 1;
      for (const l of lights) {
        const u = l.userData, keep = u.at && want.includes(u.at);
        if (!keep && (u.k < 0.02 || !u.at)) { u.at = want.find(a => !lights.some(o => o.userData.at === a)) || null; if (u.at) l.position.copy(u.at); }
        u.k += ((u.at && want.includes(u.at) ? on : 0) - u.k) * f; l.intensity = 15 * u.k;
      }
    },
  };
}
