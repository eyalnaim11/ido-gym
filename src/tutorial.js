// The first minutes of a new game: coach Erez walks him through one set on the bench, the fridge and the shop, with the floor
// path showing the way. A card at the top says the step in words; X skips it all. Runs once (save.tutorialDone).
// game.js reports what happens: tut.on('near' | 'enter' | 'set' | 'leave' | 'eat' | 'shop-open' | 'shop-close', station?)
const STEPS = [
  { id: 'walk',  say: 'tut_walk',    text: 'הולכים לפי השביל על הרצפה אל הספסל', keys: '<b>W A S D</b> הליכה · <b>עכבר</b> להסתכל', target: 'bench' },
  { id: 'press', say: 'tut_press_e', text: 'לוחצים <b>E</b> כדי להתחיל', target: 'bench' },
  { id: 'reps',  say: 'tut_mouse',   text: 'מזיזים את העכבר למעלה ולמטה · עושים 8 חזרות' },
  { id: 'leave', say: 'tut_leave',   text: 'לוחצים <b>E</b> כדי לקום' },
  { id: 'fridge', say: 'tut_fridge', text: 'הולכים לפי השביל אל המקרר', target: 'fridge' },
  { id: 'eat',   say: 'tut_eat',     text: 'לוחצים <b>E</b> ובוחרים משהו לאכול', target: 'fridge' },
  { id: 'shop',  say: 'tut_shop',    text: 'לוחצים <b>B</b> כדי לפתוח את החנות' },
];

export function createTutorial({ hud, coach, save, persist, stations }) {
  let i = -1, t = 0, repeated = false, awayT = 0, shopSeen = false, doneT = 0;
  const station = type => stations().find(s => s.type === type);
  const step = () => STEPS[i];
  function go(k) {
    i = k; t = 0; repeated = false; awayT = 0;
    const s = STEPS[k];
    hud.tutorial({ n: k + 1, of: STEPS.length, text: s.text, keys: s.keys });
    coach.say(s.say);
  }
  function end(skipped) {
    i = -1; save.tutorialDone = true; persist();
    if (skipped) { hud.tutorial(null); return; }
    coach.say('tut_done');
    hud.tutorial({ n: STEPS.length, of: STEPS.length, text: 'האימון של היום מחכה בצד ימין למעלה · השביל מוביל לתרגיל הבא', done: true });
    doneT = 7;
  }
  addEventListener('keydown', e => { if (e.code === 'KeyX' && i >= 0) { coach.say('tut_skip'); end(true); } });
  return {
    get active() { return i >= 0; },
    // the floor path's target while the tutorial runs
    target() { const s = step(); return s?.target ? station(s.target)?.usePoint || null : null; },
    start() { if (save.tutorialDone || i >= 0) return; shopSeen = false; go(0); },
    skip() { if (i >= 0) end(true); },
    on(ev, st) {
      const s = step(); if (!s) return;
      if (s.id === 'walk' && ev === 'near' && st?.type === 'bench') go(1);
      else if ((s.id === 'press' || s.id === 'walk') && ev === 'enter' && st?.type === 'bench') go(2);   // found it himself: on to the reps
      else if (s.id === 'reps' && ev === 'set' && st?.type === 'bench') go(3);
      else if (s.id === 'reps' && ev === 'leave') go(0);                       // got up before the set was done: back to the bench
      else if (s.id === 'leave' && ev === 'leave') go(4);
      else if (s.id === 'fridge' && ev === 'near' && st?.type === 'fridge') go(5);
      else if ((s.id === 'eat' || s.id === 'fridge') && ev === 'eat') go(6);
      else if (s.id === 'shop' && ev === 'shop-open') shopSeen = true;
      else if (s.id === 'shop' && ev === 'shop-close' && shopSeen) end(false);
      else if ((s.id === 'press' || s.id === 'eat') && ev === 'enter' && st?.type !== (s.id === 'press' ? 'bench' : 'fridge')) go(s.id === 'press' ? 0 : 4);
    },
    // nearType: the station whose E prompt shows now (or null)
    update(dt, nearType) {
      if (doneT > 0 && (doneT -= dt) <= 0) hud.tutorial(null);
      const s = step(); if (!s) return;
      t += dt;
      if (t > 25 && !repeated) { repeated = true; coach.say(s.say); }
      // walked away from the bench / fridge before pressing E: back to the walking step
      if (s.id === 'press' || s.id === 'eat') {
        awayT = nearType === s.target ? 0 : awayT + dt;
        if (awayT > 2.5) go(s.id === 'press' ? 0 : 4);
      }
    },
  };
}
