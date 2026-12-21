// Coach Erez's voice lines (ElevenLabs, checked by ear tools). One line at a time, with a cooldown
// so he doesn't talk over himself; a few lines (set done, muscles grew) always get through.
// A key with variants (win -> win_1, win_2, win_3) picks one, never the same one twice in a row. A line without a sound file
// yet (written, not voiced) still shows its subtitle.
const PRIORITY = { welcome: 3, welcome_back: 3, muscles_grew: 3, workout_done: 3, house: 3, trophy: 3, win: 3, lose: 3, tie: 3, max_muscles: 3, tut: 4,
  start: 2, set_done: 2, record: 2, half_way: 2, tired: 2, invite: 2, machine_level: 2, new_clothes: 2, ate: 2, first_swim: 1,
  one_more_rep: 1, perfect_rep: 0, slower: 0, dont_give_up: 0 };
const COOLDOWN = 3.5;
const priOf = key => PRIORITY[key] ?? PRIORITY[key.split('_')[0]] ?? 0;

export async function createCoach(base = './assets/voice/coach-lines/') {
  let lines = {};
  try { lines = (await (await fetch(base + 'lines.json')).json()).lines; } catch (e) { console.warn('coach lines missing'); }
  const audio = {}, lastPick = {};
  let current = null, currentPri = -1, lastEnd = -99, volume = 0.9, muted = false, textUntil = 0;
  const now = () => performance.now() / 1000;
  const listeners = [];
  const variants = key => [...(lines[key] ? [key] : []), ...Object.keys(lines).filter(k => k.startsWith(key + '_') && /^\d+$/.test(k.slice(key.length + 1)))];
  return {
    lines,
    set volume(v) { volume = v; }, get volume() { return volume; },
    set muted(m) { muted = m; if (m && current) current.pause(); },
    onSay(fn) { listeners.push(fn); },
    has(key) { return variants(key).length > 0; },
    say(key) {
      const vs = variants(key); if (!vs.length) return false;
      const pick = vs.length === 1 ? vs[0] : (() => { const c = vs.filter(k => k !== lastPick[key]); return c[Math.floor(Math.random() * c.length)]; })();
      lastPick[key] = pick;
      const L = lines[pick];
      const pri = priOf(key);
      const playing = (current && !current.paused && !current.ended) || now() < textUntil;
      if (playing && (pri < currentPri || (pri === currentPri && pri < 4))) return false;   // a newer tutorial line replaces the one playing
      if (!playing && pri < 2 && now() - lastEnd < COOLDOWN) return false;
      if (current && !current.paused) current.pause();
      listeners.forEach(fn => fn(pick, L.text));
      currentPri = pri;
      if (!L.file) { current = null; textUntil = now() + 3; lastEnd = textUntil; setTimeout(() => { if (now() >= textUntil) currentPri = -1; }, 3100); return true; }
      textUntil = 0;
      const a = audio[pick] || (audio[pick] = new Audio(base + L.file));
      a.currentTime = 0; a.volume = volume;
      current = a;
      a.onended = () => { lastEnd = now(); currentPri = -1; };
      if (!muted) a.play().catch(() => {});
      return true;
    },
  };
}
