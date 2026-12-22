// The reward moments: a short celebration in front of the camera after a finished set, F = show the muscles, the fresh "pump" in the
// muscles he just trained, and the film of the house growing after an upgrade. Any movement key (or E / Space for the film) ends them.
import * as THREE from 'three';
import { sfx } from './sfx.js';

const ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
const outBack = t => { if (t <= 0) return 0; if (t >= 1) return 1; const u = t - 1; return 1 + 1.9 * u * u * u + 0.9 * u * u; };      // a tiny overshoot = weight

export function createMoments({ game, player, rig, hud, save }) {
  const { phys, input } = game, head = new THREE.Vector3(), dir = new THREE.Vector3();
  let pumpK = 0, pumpG = null, pumpN = 0, fWas = false, last = '', film = null;
  const moving = () => { const s = input.st; return s.fwd || s.back || s.left || s.right || s.jump; };

  // a free place for the camera in front of him: the straight front first, then more to the side
  function frontCam(want = 2.05) {
    head.copy(player.root.position); head.y += 0.95;
    let best = null;
    for (const a of [0.35, -0.35, 0.8, -0.8, 1.25, -1.25]) {
      let room = want;
      for (const s of [-0.14, 0, 0.14]) { dir.set(Math.sin(player.yaw + a + s), 0.06, Math.cos(player.yaw + a + s)).normalize(); const h = phys.castSphere(head, dir, want, 0.18, player.ch.collider); if (h !== null) room = Math.min(room, h - 0.05); }
      if (!best || room > best.room + 0.25) best = { a, room };
      if (room >= want) break;
    }
    return best.room > 1.15 ? best : null;
  }
  function filmHim(name) {
    const len = player.life.play(name); if (!len) return false;
    const c = frontCam(); if (!c) return true;                       // no room for the camera: he still does it, seen from behind
    const feet = player.root.position.clone(), yaw = player.yaw, sg = Math.sign(c.a), pos = new THREE.Vector3(), look = new THREE.Vector3();
    rig.playCine(t => {
      if (t > len - 0.15 || (t > 0.25 && moving()) || player.st.mode !== 'free') return null;
      const k = t / len, a = yaw + c.a - sg * 0.12 + sg * 0.24 * k, r = c.room * (1 - 0.1 * ease(k));
      pos.set(feet.x + Math.sin(a) * r, feet.y + 1.0, feet.z + Math.cos(a) * r); look.set(feet.x, feet.y + 0.82, feet.z);
      return { pos, look };
    });
    return true;
  }

  const api = {
    celebrate(station) {
      const strong = /bench|curl|pecdeck|lateral|upright|row|pullup|dips/.test(station?.type || '');
      const list = (strong ? ['flex', 'pump', 'cheer'] : ['jump', 'cheer', 'pump']).filter(n => n !== last);
      last = list[Math.floor(Math.random() * list.length)];
      if (!filmHim(last)) filmHim('pump');
    },
    move(name) { return filmHim(name); },
    flex() { if (!player.life.emote || player.life.emote !== 'flex') filmHim('flex'); },
    // right after a set the trained muscles are a little fuller; it fades in 20 s (never over the maximum)
    pump(gains) { if (gains) { pumpG = gains; pumpK = 1; } },
    stopPump() { if (pumpK > 0) { pumpK = 0; player.muscles.set(save.muscles); } },
    // the film of the new house: the new parts come up out of the ground while the camera circles, then it flies back behind Ido
    reveal(ids, stage) {
      const params = new URLSearchParams(location.search);
      if (game.test && !params.has('film')) return;
      const house = game.house, groups = ids.filter(id => !/^lot/.test(id)).map(id => [id, house.moduleGroup(id)]).filter(x => x[1]);
      const FOCUS = { 2: /gym/, 3: /upstairs/, 4: /gym/, 5: /upstairs/, 6: /yard/ }[stage] || /./;
      const box = new THREE.Box3(); for (const [id, g] of groups) if (FOCUS.test(id)) box.expandByObject(g);
      if (box.isEmpty()) return;
      const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()), up = groups.filter(([id]) => FOCUS.test(id));
      const R = Math.min(30, 8 + Math.max(size.x, size.z) * 0.62), H = Math.min(17, 5.5 + R * 0.38), rise = Math.min(9, size.y + 0.6), LEN = 6.2;
      const [a0, sweep] = { 2: [-0.75, 0.95], 3: [1.05, -0.8], 4: [-0.9, 0.95], 5: [1.05, -0.8], 6: [0.25, 0.95] }[stage] ?? [0.4, 0.8];
      const pos = new THREE.Vector3(), look = new THREE.Vector3();
      const setY = t => up.forEach(([, g], i) => { g.position.y = -rise * (1 - outBack((t - 0.5 - i * 0.25) / 1.9)); });
      const end = () => { setY(99); game.revealing = false; hud.film(false); film = null; };
      film = { end }; game.revealing = true; hud.film(true); setY(0);
      input.st.use = input.st.jump = false;
      let thud = false;
      rig.playCine(t => {
        if (t >= LEN || (t > 0.6 && (input.st.jump || game.skipFilm))) { game.skipFilm = false; input.st.jump = false; end(); return null; }
        setY(t);
        if (!thud && t > 2.3) { thud = true; sfx.play('drop', { vol: 0.7, rate: 0.6 }); sfx.play('reward', { vol: 0.6, delay: 0.15 }); }
        const k = ease(t / LEN), a = a0 + sweep * k, r = R * (1.12 - 0.2 * k);
        pos.set(c.x + Math.sin(a) * r, Math.max(2.5, c.y - size.y / 2 + H * (1 - 0.25 * k)), c.z + Math.cos(a) * r);
        look.set(c.x, c.y - size.y * 0.1, c.z);
        return { pos, look };
      });
    },
    get filming() { return !!film; },
    update(dt) {
      if (film && input.keys.has('KeyE')) game.skipFilm = true;
      const f = input.keys.has('KeyF');
      if (f && !fWas && !game.revealing && !game.titleOn && player.st.mode === 'free' && player.st.grounded && player.st.speed < 0.3 && !game.swimRace?.active) api.flex();
      fWas = f;
      if (pumpK > 0 && ++pumpN % 4 === 0) {
        pumpK = Math.max(0, pumpK - dt * 4 / 20);
        const m = { ...save.muscles }; for (const g in pumpG) if (g in m) m[g] = Math.min(1, m[g] + 0.05 * pumpK * Math.min(1, pumpG[g]));
        player.muscles.set(m);
      }
    },
  };
  return api;
}
