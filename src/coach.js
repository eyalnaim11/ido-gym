// Coach Erez's voice lines (ElevenLabs, checked by ear tools). One line at a time, with a cooldown
// so he doesn't talk over himself; a few lines (set done, muscles grew) always get through.
const PRIORITY = { welcome: 3, muscles_grew: 3, workout_done: 3, set_done: 2, one_more_rep: 1, perfect_rep: 0, slower: 0, dont_give_up: 0 };
const COOLDOWN = 3.5;

export async function createCoach(base = './assets/voice/coach-lines/') {
  let lines = {};
  try { lines = (await (await fetch(base + 'lines.json')).json()).lines; } catch (e) { console.warn('coach lines missing'); }
  const audio = {};
  let current = null, currentPri = -1, lastEnd = -99, volume = 0.9, muted = false;
  const now = () => performance.now() / 1000;
  const listeners = [];
  return {
    lines,
    set volume(v) { volume = v; }, get volume() { return volume; },
    set muted(m) { muted = m; if (m && current) current.pause(); },
    onSay(fn) { listeners.push(fn); },
    say(key) {
      const L = lines[key]; if (!L) return false;
      const pri = PRIORITY[key] ?? 0;
      const playing = current && !current.paused && !current.ended;
      if (playing && pri <= currentPri) return false;
      if (!playing && pri < 2 && now() - lastEnd < COOLDOWN) return false;
      if (playing) current.pause();
      const a = audio[key] || (audio[key] = new Audio(base + L.file));
      a.currentTime = 0; a.volume = volume;
      current = a; currentPri = pri;
      a.onended = () => { lastEnd = now(); currentPri = -1; };
      listeners.forEach(fn => fn(key, L.text));
      if (!muted) a.play().catch(() => {});
      return true;
    },
  };
}
