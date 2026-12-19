// Rapier wrapper shared by the game and the test pages.
// Static world = parentless colliders (boxes, cylinders). The player = a kinematic capsule
// moved by Rapier's KinematicCharacterController (slides on walls, climbs steps, snaps down).
//
//   const phys = await initPhysics();
//   const c = phys.addBox([x, y, z], [hx, hy, hz], rotY, 'wall');   // centre + half sizes
//   const ch = phys.createCharacter({ radius, halfHeight, pos: [x, y, z] });
//   ch.move(dx, dy, dz) -> { grounded }   // every frame, before phys.step()
//   phys.step(dt);
// Gravity is the caller's job: vy = grounded ? -0.5 : vy - 9.81*dt; dy = vy*dt.
// (A big constant dy like -0.05/frame sinks the capsule 4 cm into the floor - measured.)
import RAPIER from 'rapier';
import * as THREE from 'three';

export async function initPhysics() {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const tags = new Map();         // collider handle -> tag string
  const _q = new THREE.Quaternion();
  const _up = new THREE.Vector3(0, 1, 0);

  function place(desc, pos, rotY, tag) {
    desc.setTranslation(pos[0], pos[1], pos[2]);
    if (rotY) { _q.setFromAxisAngle(_up, rotY); desc.setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }); }
    const c = world.createCollider(desc);
    tags.set(c.handle, tag || 'static');
    return c;
  }

  const api = {
    RAPIER, world,
    addBox: (pos, half, rotY = 0, tag) => place(RAPIER.ColliderDesc.cuboid(half[0], half[1], half[2]), pos, rotY, tag),
    // upright cylinder (posts, poles, round tables)
    addCylinder: (pos, halfHeight, radius, tag) => place(RAPIER.ColliderDesc.cylinder(halfHeight, radius), pos, 0, tag),
    // a box given as a THREE.Mesh with a BoxGeometry (uses the mesh's world transform, yaw only)
    addBoxFromMesh(mesh, tag, pad = 0) {
      mesh.updateWorldMatrix(true, false);
      const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      mesh.matrixWorld.decompose(p, q, s);
      const g = mesh.geometry.parameters;
      const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
      return api.addBox([p.x, p.y, p.z], [g.width * s.x / 2 + pad, g.height * s.y / 2 + pad, g.depth * s.z / 2 + pad], e.y, tag);
    },
    // Stairs: one invisible sloped slab per flight (Rapier's autostep is unreliable on real
    // steps - tested: it stopped at the second step). from/to = [x, y, z] of the bottom and top
    // edge centres of the walking surface; width across. Keep slope under 35 deg.
    addRamp(from, to, width, tag = 'stairs') {
      const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
      const d = b.clone().sub(a), len = d.length();
      const yaw = Math.atan2(d.x, d.z), pitch = Math.asin(d.y / len), th = 0.1;
      _q.setFromEuler(new THREE.Euler(-pitch, yaw, 0, 'YXZ'));
      const n = new THREE.Vector3(0, 1, 0).applyQuaternion(_q);     // slab's top-surface normal
      const c = a.clone().add(b).multiplyScalar(0.5).addScaledVector(n, -th / 2);
      const desc = RAPIER.ColliderDesc.cuboid(width / 2, th / 2, len / 2)
        .setTranslation(c.x, c.y, c.z).setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });
      const col = world.createCollider(desc);
      tags.set(col.handle, tag);
      return col;
    },
    remove(c) { if (!c) return; tags.delete(c.handle); world.removeCollider(c, false); },
    tagOf: (c) => tags.get(c.handle),
    // returns distance to the first hit or null. exclude = a collider to ignore (the player)
    castRay(origin, dir, maxDist, exclude) {
      const ray = new RAPIER.Ray({ x: origin.x, y: origin.y, z: origin.z }, { x: dir.x, y: dir.y, z: dir.z });
      const hit = world.castRay(ray, maxDist, true, undefined, undefined, exclude);
      return hit ? hit.timeOfImpact : null;
    },
    // the tag of the first thing a ray hits ('' when untagged, null when nothing) - e.g. what is under his feet
    rayTag(origin, dir, maxDist, exclude) {
      const ray = new RAPIER.Ray({ x: origin.x, y: origin.y, z: origin.z }, { x: dir.x, y: dir.y, z: dir.z });
      const hit = world.castRay(ray, maxDist, true, undefined, undefined, exclude);
      return hit ? (tags.get(hit.collider.handle) ?? '') : null;
    },
    // distance + tag of the first thing a ray hits (null when nothing): foot-to-ground checks need both
    rayHit(origin, dir, maxDist, exclude) {
      const ray = new RAPIER.Ray({ x: origin.x, y: origin.y, z: origin.z }, { x: dir.x, y: dir.y, z: dir.z });
      const hit = world.castRay(ray, maxDist, true, undefined, undefined, exclude);
      return hit ? { t: hit.timeOfImpact, tag: tags.get(hit.collider.handle) ?? '' } : null;
    },
    // sphere sweep (camera collision): distance the sphere can travel before touching something
    castSphere(origin, dir, maxDist, radius, exclude) {
      const shape = new RAPIER.Ball(radius);
      const hit = world.castShape({ x: origin.x, y: origin.y, z: origin.z }, { x: 0, y: 0, z: 0, w: 1 },
        { x: dir.x, y: dir.y, z: dir.z }, shape, 0, maxDist, true, undefined, undefined, exclude);
      return hit ? hit.time_of_impact : null;
    },
    // is there room for a standing capsule (feet at pos)? ignores the player's own collider
    isFree(pos, radius = 0.2, halfHeight = 0.45, exclude) {
      const shape = new RAPIER.Capsule(halfHeight, radius);
      const hit = world.intersectionWithShape({ x: pos.x, y: pos.y + halfHeight + radius + 0.03, z: pos.z }, { x: 0, y: 0, z: 0, w: 1 },
        shape, undefined, undefined, exclude);
      return !hit;
    },
    step(dt) { world.timestep = Math.min(dt, 1 / 30); world.step(); },

    // radius/halfHeight in metres; pos = the capsule's FEET position
    createCharacter({ radius = 0.2, halfHeight = 0.45, pos = [0, 0, 0], stepHeight = 0.22, maxSlopeDeg = 40 } = {}) {
      // A parentless collider moved directly (Rapier's KCC supports it). Its position changes
      // immediately, so the next query in the same frame already sees it - no body/step lag.
      const centreY = halfHeight + radius;
      const collider = world.createCollider(RAPIER.ColliderDesc.capsule(halfHeight, radius)
        .setTranslation(pos[0], pos[1] + centreY, pos[2]));
      tags.set(collider.handle, 'player');
      const ctl = world.createCharacterController(0.01);
      ctl.setUp({ x: 0, y: 1, z: 0 });
      ctl.enableAutostep(stepHeight, radius * 0.5, false);
      ctl.enableSnapToGround(stepHeight + 0.05);
      ctl.setMaxSlopeClimbAngle(maxSlopeDeg * Math.PI / 180);
      ctl.setMinSlopeSlideAngle((maxSlopeDeg + 5) * Math.PI / 180);
      ctl.setSlideEnabled(true);
      const feet = new THREE.Vector3(pos[0], pos[1], pos[2]);
      return {
        collider, controller: ctl, radius, halfHeight,
        feet,                                   // updated after every move (THREE.Vector3)
        move(dx, dy, dz) {
          ctl.computeColliderMovement(collider, { x: dx, y: dy, z: dz });
          const m = ctl.computedMovement();
          const t = collider.translation();
          const n = { x: t.x + m.x, y: t.y + m.y, z: t.z + m.z };
          collider.setTranslation(n);
          feet.set(n.x, n.y - centreY, n.z);
          return { grounded: ctl.computedGrounded(), moved: m };
        },
        // swimming: no snapping down to the pool floor
        setSnap(on) { if (on) ctl.enableSnapToGround(stepHeight + 0.05); else ctl.disableSnapToGround(); },
        teleport(x, y, z) { collider.setTranslation({ x, y: y + centreY, z }); feet.set(x, y, z); },
        dispose() { world.removeCharacterController(ctl); api.remove(collider); },
      };
    },
  };
  return api;
}
