// The title screen is the game itself: Ido stands in front of his own house (as big as he has built it so far) and the camera moves slowly
// round him, now and then over the house. "Start" brings the camera behind him in one move and the game is on.
import * as THREE from 'three';
import { trophyList } from './trophies.js';

const TIPS = ['לאט ויציב מביא 3 כוכבים בסט', 'השביל על הרצפה מוביל ליעד הבא', 'אין כוח? המקרר במטבח מחכה', 'שדרוג הבית בחנות מוסיף מכונות חדשות', 'לוחצים G ובוחרים ריקוד', 'לוחצים R ליד הספסל ומתחרים נגד ילד', 'מכונה ברמה גבוהה מגדלת שרירים מהר יותר'];
export function loadingTips() {
  const el = document.getElementById('loading-tip'); if (!el) return;
  let i = Math.floor(Math.random() * TIPS.length); el.textContent = TIPS[i];
  const id = setInterval(() => { if (!el.isConnected || document.getElementById('loading').style.display === 'none') return clearInterval(id); el.textContent = TIPS[i = (i + 1) % TIPS.length]; }, 4200);
}

export function createTitle(game, { onStart }) {
  const el = document.getElementById('start'), { player, rig, house, hud, save, input, phys } = game;
  const ltr = s => '\u2066' + s + '\u2069';
  let t = 0, waveT = 2.2, on = false, dip = false;
  const HERO = 15, AIR = 9, pos = new THREE.Vector3(), look = new THREE.Vector3(), right = new THREE.Vector3(), ray = new THREE.Vector3();
  // the first free side in front of him with room for the camera
  const feet = player.root.position.clone(), front = player.yaw + Math.PI;
  const box = new THREE.Box3(); for (const id of house?.STAGES?.[house.stage] || []) if (!/^lot|yard|patio/.test(id)) { const g = house.moduleGroup(id); if (g) box.expandByObject(g); }
  const c = box.isEmpty() ? new THREE.Vector3(0, 1.5, 0) : box.getCenter(new THREE.Vector3()), size = box.isEmpty() ? new THREE.Vector3(14, 4, 10) : box.getSize(new THREE.Vector3());
  function shot() {
    const T = t % (HERO + AIR);
    if (T < HERO) {
      const k = T / HERO, a = player.yaw - 0.5 + 0.34 * k, r = 2.35 - 0.3 * k;
      pos.set(feet.x + Math.sin(a) * r, feet.y + 0.78 + 0.16 * k, feet.z + Math.cos(a) * r);
      const w = THREE.MathUtils.clamp(innerWidth / innerHeight / 1.78, 0.5, 1.2); right.set(Math.cos(a), 0, -Math.sin(a));
      look.set(feet.x, feet.y + 0.92, feet.z).addScaledVector(right, 0.72 * w);
    } else {
      const k = (T - HERO) / AIR, a = 0.62 - 0.34 * k, R = 7 + Math.max(size.x, size.z) * 0.62;
      pos.set(c.x + Math.sin(a) * R, 3.4 + size.y * 0.35 - 0.7 * k, c.z + Math.cos(a) * R); right.set(Math.cos(a), 0, -Math.sin(a));
      look.set(c.x, c.y + 0.6, c.z).addScaledVector(right, R * 0.22);
    }
    return { pos, look };
  }
  const api = {
    get on() { return on; },
    open() {
      on = true; t = 0; game.titleOn = true; hud.title(true); player.yaw = front;
      const seasoned = (save.playSeconds || 0) > 60, b = el.querySelector('[data-m=play]'); b.textContent = seasoned ? 'להמשיך לשחק' : 'להתחיל';
      const cups = trophyList(save, game.trophyCtx?.()).filter(x => x.tier).length, st = Object.values(save.stars || {}).reduce((a, x) => a + x, 0);
      el.querySelector('.tstats').innerHTML = seasoned ? [['בית', ltr(save.houseStage + '/6')], ['מטבעות', ltr(save.coins.toLocaleString('en-US'))], ['כוכבים', ltr(String(st))], ['גביעים', ltr(String(cups))]].map(([n, v]) => `<span><b>${v}</b>${n}</span>`).join('') : '';
      el.classList.remove('out', 'howto'); el.style.display = 'block';
      rig.setYaw(front + 0.12); rig.playCine(() => on ? shot() : null);
      if (!game.test) player.life.play('wave');
    },
    start() {
      if (!on) return; on = false; game.titleOn = false; hud.title(false); hud.fade(false);
      if (t % (HERO + AIR) >= HERO) { t = 0; rig.stopCine(); rig._lastShot = null; }
      el.classList.add('out'); setTimeout(() => { el.style.display = 'none'; }, 500);
      hud.peek(7); onStart();
    },
    update(dt) {
      if (!on) return; t += dt;
      const T = t % (HERO + AIR), near = Math.min(Math.abs(T - HERO), T, HERO + AIR - T) < 0.32 && t > 1; if (near !== dip) { dip = near; hud.fade(near); }
      if ((waveT -= dt) <= 0 && T < HERO - 5 && !player.life.emote) { waveT = 9; player.life.play(Math.random() < 0.6 ? 'wave' : 'clap'); }
    },
  };
  el.addEventListener('click', e => {
    const m = e.target.closest('[data-m]')?.dataset.m;
    if (m === 'play') api.start(); else if (m === 'settings') game.openPause?.('title'); else if (m === 'how') el.classList.add('howto'); else if (m === 'back') el.classList.remove('howto');
  });
  // keyboard: arrows + Enter
  const items = [...el.querySelectorAll('.menu button')]; let sel = 0; items[0].classList.add('sel');
  const pick = i => { sel = (i + items.length) % items.length; items.forEach((x, k) => x.classList.toggle('sel', k === sel)); };
  items.forEach((x, k) => x.addEventListener('mouseenter', () => pick(k)));
  addEventListener('keydown', e => {
    if (!on || game.paused) return;
    if (e.code === 'ArrowDown') pick(sel + 1); else if (e.code === 'ArrowUp') pick(sel - 1);
    else if (e.code === 'Escape') el.classList.remove('howto');
    else if (e.code === 'Enter' || e.code === 'Space') { if (el.classList.contains('howto')) el.classList.remove('howto'); else items[sel].click(); }
  });
  return api;
}
