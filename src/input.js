// Keyboard + mouse. Mouse works with pointer lock (movementX/Y) and with plain drag
// (a trackpad or a kid who doesn't click into the game) - both feed the same deltas.
export function createInput(canvas) {
  const keys = new Set();
  const st = {
    fwd: false, back: false, left: false, right: false, sprint: false, walk: false,
    jump: false, use: false, esc: false,
    dx: 0, dy: 0, wheel: 0, dragging: false, locked: false,
  };
  const map = {
    KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back',
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
    ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyC: 'walk', ControlLeft: 'walk',
  };
  // Hebrew keyboard layout sends the same e.code, so WASD works in both layouts.
  function onKey(e, down) {
    if (e.repeat && down) return;
    const k = map[e.code];
    if (k) { st[k] = down; e.preventDefault(); }
    if (down && e.code === 'Space') { st.jump = true; e.preventDefault(); }
    if (down && (e.code === 'KeyE' || (e.code === 'Enter' && !window.__game?.photo))) st.use = true;
    if (down && e.code === 'Escape') st.esc = true;
    if (down) keys.add(e.code); else keys.delete(e.code);
  }
  addEventListener('keydown', e => onKey(e, true));
  addEventListener('keyup', e => onKey(e, false));
  const clearKeys = () => {
    for (const k of Object.values(map)) st[k] = false;
    st.jump = st.use = false; st.dragging = false; keys.clear();
  };
  addEventListener('blur', clearKeys);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearKeys(); });

  canvas.addEventListener('mousedown', e => { if (e.button === 0) st.dragging = true; });
  addEventListener('mouseup', e => { if (e.button === 0) st.dragging = false; });
  addEventListener('mousemove', e => {
    if (st.locked || st.dragging) { st.dx += e.movementX || 0; st.dy += e.movementY || 0; }
  });
  canvas.addEventListener('wheel', e => { st.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
  document.addEventListener('pointerlockchange', () => { st.locked = document.pointerLockElement === canvas; });

  return {
    st, keys, clearKeys,
    requestLock() { if (!st.locked) canvas.requestPointerLock?.()?.catch?.(() => {}); },
    exitLock() { if (document.pointerLockElement) document.exitPointerLock(); },
    // read and reset the per-frame accumulators
    take() {
      const r = { dx: st.dx, dy: st.dy, wheel: st.wheel, use: st.use, esc: st.esc };
      st.dx = st.dy = st.wheel = 0; st.use = st.esc = false;
      return r;
    },
  };
}
