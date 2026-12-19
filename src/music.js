// Background music: nine CC0 tracks (assets/music, sources in assets/music/README.md) in a shuffled playlist.
// Each track fades into the next (crossfade) and the whole thing ducks while Coach Erez speaks.
// HTMLAudio on purpose: the files stream, so the first start does not wait for 11 MB to decode.
const BASE = './assets/music/';
const COUNT = 9, XFADE = 3.0, MAX_GAIN = 0.7, DUCK_TO = 0.3;

export function createMusic() {
  let vol = 0.5, started = false, duckT = 0, duck = 1;
  let order = [], pos = -1, last = -1;
  const live = [];                                   // { a: Audio, fade: 0..1, dir: +1 fading in | -1 fading out }
  const shuffle = () => {
    order = [...Array(COUNT).keys()].sort(() => Math.random() - 0.5);
    if (order[0] === last) order.push(order.shift());   // never the same track twice in a row across two rounds
    pos = -1;
  };
  function playNext() {
    if (pos + 1 >= order.length) shuffle();
    const k = order[++pos]; last = k;
    const a = new Audio(BASE + `track-${k + 1}.ogg`); a.preload = 'auto'; a.volume = 0;
    const t = { a, fade: 0, dir: 1, k };
    live.push(t);
    a.play().catch(() => { /* blocked until a gesture: start() is called again by the next click */ started = false; live.splice(live.indexOf(t), 1); });
    return t;
  }
  const level = t => vol * MAX_GAIN * duck * t.fade * t.fade * (3 - 2 * t.fade);    // smoothstep: no click at either end of a fade
  return {
    live, get started() { return started; },
    set volume(v) { vol = Math.max(0, Math.min(1, v)); }, get volume() { return vol; },
    // call from a user gesture (the click that starts the game)
    start() { if (started) return; started = true; shuffle(); playNext(); },
    // coach (or anything else) speaks: the music sinks for `seconds`
    duck(seconds = 3) { duckT = Math.max(duckT, seconds); },
    update(dt) {
      if (!started) return;
      duckT = Math.max(0, duckT - dt);
      duck += ((duckT > 0 ? DUCK_TO : 1) - duck) * (1 - Math.exp(-(duckT > 0 ? 8 : 2.5) * dt));
      for (let i = live.length - 1; i >= 0; i--) {
        const t = live[i], a = t.a;
        t.fade = Math.max(0, Math.min(1, t.fade + t.dir * dt / XFADE));
        if (t.dir < 0 && t.fade === 0) { a.pause(); a.src = ''; live.splice(i, 1); continue; }
        a.volume = Math.max(0, Math.min(1, level(t)));
        // the playing track is about to end: start the next one and let this one fade out
        if (t.dir > 0 && a.duration && a.duration - a.currentTime < XFADE + 0.2) { t.dir = -1; playNext(); }
        if (t.dir > 0 && a.ended) { t.dir = -1; playNext(); }
      }
      if (!live.length && started) playNext();       // everything ended or failed: keep going
      // silent music costs nothing: pause while the slider is at 0
      for (const t of live) { if (vol <= 0.001) { if (!t.a.paused) t.a.pause(); } else if (t.a.paused && !t.a.ended) t.a.play().catch(() => {}); }
    },
  };
}
export const music = createMusic();
