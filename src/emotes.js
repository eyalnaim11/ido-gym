// The moves wheel: hold G, point with the mouse, let go. He does the move in front of the camera. The first moves are free, the big ones
// are bought in the shop.
export const MOVES = [
  { id: 'wave', name: 'שלום' }, { id: 'clap', name: 'מחיאות כפיים' }, { id: 'dance', name: 'ריקוד' }, { id: 'flex', name: 'שרירים' },
  { id: 'dab', name: 'דאב', price: 60 }, { id: 'pumpdance', name: 'ריקוד ניצחון', price: 120 }, { id: 'kick', name: 'בעיטת קראטה', price: 160 }, { id: 'flip', name: 'סלטה אחורה', price: 300 },
];
export const ownsMove = (save, m) => !m.price || (save.owned || []).includes('move:' + m.id);

export function createWheel(game, { save, film }) {
  const el = document.createElement('div'); el.className = 'wheel'; document.body.appendChild(el);
  let on = false, x = 0, y = 0, sel = -1;
  const item = i => { const a = i / MOVES.length * Math.PI * 2 - Math.PI / 2; return [Math.cos(a), Math.sin(a)]; };
  const can = () => !game.paused && !game.titleOn && !game.revealing && !game.photo && !game.activeExercise() && !game.rig.cine && game.player.st.mode === 'free' && game.player.st.grounded && !game.player.st.swimming && !game.swimRace?.active;
  function open() {
    if (on || !can()) return; on = true; x = y = 0; sel = -1;
    el.innerHTML = `<div><p>${'מכוונים עם העכבר<br>ועוזבים את G'}</p>${MOVES.map((m, i) => { const [cx, cy] = item(i), ok = ownsMove(save, m); return `<button class="${ok ? '' : 'lock'}" style="transform:translate(-50%,-50%) translate(${cx * 8.6}em,${cy * 8.4}em)">${m.name}${ok ? '' : '<small>בחנות</small>'}</button>`; }).join('')}</div>`;
    el.classList.add('on');
  }
  function close(play) {
    if (!on) return; on = false; el.classList.remove('on');
    const m = MOVES[sel]; if (!play || !m) return;
    if (!ownsMove(save, m)) { game.hud.toast('פותחים את התנועה הזו בחנות · B', 'good'); return; }
    if (can() && game.player.st.speed < 0.6) film(m.id);
  }
  addEventListener('keydown', e => { if (e.code === 'KeyG' && !e.repeat) open(); else if (on && e.code === 'Escape') close(false); });
  addEventListener('keyup', e => { if (e.code === 'KeyG') close(true); });
  addEventListener('blur', () => close(false));
  return {
    get on() { return on; }, open, close,
    // the mouse points at a move while the wheel is up (the camera stands still)
    take(inp) {
      if (!on) return; x += inp.dx; y += inp.dy; inp.dx = inp.dy = 0; const L = Math.hypot(x, y); if (L > 90) { x *= 90 / L; y *= 90 / L; }
      let best = -1, bd = 0.5; if (L > 28) MOVES.forEach((_, i) => { const [cx, cy] = item(i), d = (cx * x + cy * y) / L; if (d > bd) { bd = d; best = i; } });
      if (best !== sel) { sel = best; [...el.querySelectorAll('button')].forEach((b, i) => b.classList.toggle('sel', i === sel)); }
    },
  };
}
