// On-screen layer (Hebrew, right-to-left). Numbers inside Hebrew text are wrapped with ltr()
// so "3/8" never flips.
export const ltr = s => '⁦' + s + '⁩';

// help lines are "a · b · c": a line may only break between the parts ("E" was left alone at the end of a line, "לצאת" on the next)
const nobreak = html => html.split(' · ').map(t => `<span class="nb">${t}</span>`).join('<i class="sep"></i>');

const GROUP_HE = { chest: 'חזה', back: 'גב', shoulders: 'כתפיים', arms: 'ידיים', legs: 'רגליים', abs: 'בטן' };

// drawn icons (no emoji: every system draws those differently)
export const ICON = {
  coin: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#ffb52e"/><circle cx="12" cy="12" r="7.2" fill="none" stroke="#a86a08" stroke-width="1.5"/><path d="M8.2 10v4M10 8.8v6.4M14 8.8v6.4M15.8 10v4M10 12h4" stroke="#7d4d04" stroke-width="1.7" stroke-linecap="round" fill="none"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.6" fill="#ffd36b"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" stroke="#ffd36b" stroke-width="2" stroke-linecap="round"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" fill="#c9d6ff"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M13.500 2 5 13.500h5.500L9.500 22 19 10h-6z" fill="currentColor"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="m12 2 3 6.600 7.200.8-5.400 4.800 1.500 7.100L12 17.700l-6.300 3.600 1.500-7.100L1.800 9.400 9 8.600z"/></svg>',
};
export const stars = (n, of = 3) => `<span class="stars">${Array.from({ length: of }, (_, i) => `<i class="${i < n ? 'on' : ''}">${ICON.star}</i>`).join('')}</span>`;

export function createHud(root = document.getElementById('hud')) {
  root.innerHTML = `
    <div class="vign"></div>
    <div class="goal" id="h-plan"></div>
    <div class="corner">
      <div class="coins" id="h-coins">${ICON.coin}<b></b><span class="gain"></span></div>
      <div class="clock" id="h-clock"><i></i><span></span></div>
    </div>
    <div class="place" id="h-room"><span></span></div>
    <div class="prompt" id="h-prompt"><b>E</b><span></span><em></em></div>
    <div class="ex" id="h-ex">
      <div class="ex-name"></div>
      <div class="ex-count"><b></b><span></span></div>
      <div class="pips"></div>
      <div class="gauge"><div class="zone z0"></div><div class="zone z1"></div><div class="knob"></div><div class="arrow"></div></div>
      <div class="ex-hint"></div>
      <div class="ex-help"><span class="nb">מזיזים את העכבר למעלה ולמטה</span><i class="sep"></i><span class="nb"><b>E</b> לצאת</span></div>
    </div>
    <div class="cardio" id="h-cardio"><div class="ex-name">הליכון</div><div class="speed"></div>
      <div class="sbar"><div class="target"></div><div class="cur"></div></div><div class="cprog"><i></i></div>
      <div class="ex-help"></div></div>
    <div class="state">
      <div class="muscles" id="h-muscles"></div>
      <div class="energy" id="h-energy">${ICON.bolt}<div class="ebar"><i></i></div><em></em></div>
    </div>
    <div class="setcard" id="h-set"></div>
    <div class="tut" id="h-tut"><div class="tut-n"></div><div class="tut-text"></div><div class="tut-keys"></div><div class="tut-skip"><b>X</b> לדלג על ההדרכה</div></div>
    <div class="subtitle" id="h-sub"></div>
    <div class="rep" id="h-rep"></div>
    <div class="toast" id="h-toast"></div>
    <div class="fade" id="h-fade"></div>`;
  const $ = id => root.querySelector(id);
  const prompt = $('#h-prompt'), ex = $('#h-ex'), toast = $('#h-toast'), sub = $('#h-sub'), fade = $('#h-fade'), rep = $('#h-rep'), card = $('#h-set');
  const knob = ex.querySelector('.knob'), arrow = ex.querySelector('.arrow'), pips = ex.querySelector('.pips');
  const plan = $('#h-plan'), mus = $('#h-muscles'), en = $('#h-energy'), place = $('#h-room'), coins = $('#h-coins');
  let toastT = 0, subT = 0, scene = 0, repT = 0, setT = 0, placeT = 0, placeName = null, combo = 0;
  // The screen stays clear: the muscles, the energy and the whole workout list come up when they change, when they matter
  // (energy low, during an exercise) or while Tab is held.
  const show = { plan: 9, mus: 0, en: 6 };
  let tab = false, training = false, lowE = false, coinN = null, gainN = 0, gainT = 0;
  addEventListener('keydown', e => { if (e.code === 'Tab') { e.preventDefault(); tab = true; } });
  addEventListener('keyup', e => { if (e.code === 'Tab') tab = false; });
  addEventListener('blur', () => { tab = false; });
  const again = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };       // restart a CSS animation

  mus.innerHTML = Object.entries(GROUP_HE).map(([g, n]) =>
    `<div class="mrow" data-g="${g}"><span>${n}</span><div class="mbar"><i></i></div></div>`).join('');

  return {
    // text + best grade so far (0..3, null = this spot has no grade)
    prompt(text, grade = null) {
      if (!text) { prompt.classList.remove('on'); return; }
      const key = text + grade; if (prompt.dataset.k !== key) { prompt.dataset.k = key; prompt.querySelector('span').textContent = text; prompt.querySelector('em').innerHTML = grade == null ? '' : stars(grade); }
      prompt.classList.add('on');
    },
    plan(items) {
      const done = items.filter(i => i.done).length, nx = items.find(i => i.next);
      plan.innerHTML = `<div class="gl">${nx ? 'היעד הבא' : 'האימון של היום'}</div><div class="gn">${nx ? nx.name : 'הושלם!'}</div>
        <div class="gp">${items.map(i => `<i class="${i.done ? 'on' : i.next ? 'nx' : ''}"></i>`).join('')}<span>${ltr(done + '/' + items.length)}</span></div>
        <div class="glist">${items.map(i => `<div class="${i.done ? 'done' : i.next ? 'next' : ''}"><i></i><span>${i.name}</span>${i.stars ? stars(i.stars) : ''}</div>`).join('')}</div>`;
      show.plan = Math.max(show.plan, 6);
    },
    // the tutorial card at the top: { n, of, text, keys, done } or null
    tutorial(s) {
      const el = $('#h-tut'); el.classList.toggle('on', !!s); if (!s) return;
      el.classList.toggle('done', !!s.done);
      el.querySelector('.tut-n').textContent = s.done ? 'סיימת את ההדרכה!' : `הדרכה ${ltr(s.n + '/' + s.of)}`;
      el.querySelector('.tut-text').innerHTML = nobreak(s.text);
      el.querySelector('.tut-keys').innerHTML = s.keys ? nobreak(s.keys) : '';
    },
    energy(e, boost) {
      en.querySelector('i').style.width = Math.round(e) + '%';
      lowE = e < 35; en.classList.toggle('low', e < 15);
      en.querySelector('em').textContent = boost > 0 ? `שייק ${ltr(String(boost))}` : '';
    },
    showEnergy(t = 4) { show.en = Math.max(show.en, t); },
    clock(text, night) { const c = $('#h-clock'), k = night ? 'moon' : 'sun'; if (c.dataset.k !== k) { c.dataset.k = k; c.querySelector('i').innerHTML = ICON[k]; } c.querySelector('span').textContent = text; },
    // the name of the place comes up big for a moment when he walks into it
    room(name) {
      if (name === placeName) return;
      const first = placeName === null; placeName = name; if (!name || first) return;
      place.querySelector('span').textContent = name; again(place, 'on'); placeT = 2.6;
    },
    coins(n) {
      coins.querySelector('b').textContent = ltr(n.toLocaleString('en-US'));
      if (coinN != null && n > coinN) { gainN = gainT > 0 ? gainN + n - coinN : n - coinN; gainT = 1.6; const g = coins.querySelector('.gain'); g.textContent = ltr('+' + gainN); again(g, 'on'); again(coins, 'bump'); }
      coinN = n;
    },
    muscles(m, highlight) {
      for (const row of mus.children) {
        const g = row.dataset.g; row.querySelector('i').style.width = Math.max(2, Math.round(m[g] * 100)) + '%';
        row.classList.toggle('hi', !!highlight && !!highlight[g]);
      }
      if (highlight) show.mus = Math.max(show.mus, 5);
    },
    exercise(on, def) {
      ex.classList.toggle('on', on); training = on; combo = 0;
      if (on) { ex.querySelector('.ex-name').textContent = def.name; pips.innerHTML = Array.from({ length: def.reps }, () => '<i></i>').join(''); }
    },
    // a finished rep: its mark in the row of the set, a short word, and how many perfect ones came in a row
    rep(quality, i) {
      combo = quality === 'perfect' ? combo + 1 : 0;
      if (i != null && ex.classList.contains('on')) { const p = pips.children[i]; if (p) p.className = quality; again(ex.querySelector('.ex-count b'), 'bump'); }
      rep.innerHTML = `<b>${{ perfect: 'מושלם', good: 'יפה', fast: 'לאט יותר' }[quality] || quality}</b>${combo > 1 ? `<span>${ltr('x' + combo)}</span>` : ''}`;
      rep.className = 'rep ' + quality; again(rep, 'on'); repT = 1.1;
    },
    word(text, kind = 'perfect') { rep.innerHTML = `<b>${text}</b>`; rep.className = 'rep ' + kind; again(rep, 'on'); repT = 1.1; },
    clearPips() { for (const p of pips.children) p.className = ''; },
    exState(st, def, way) {
      const c = ex.querySelector('.ex-count'), t = `${st.reps}/${def.reps}/${st.set}`;
      if (c.dataset.k !== t) { c.dataset.k = t; c.querySelector('b').textContent = ltr(String(st.reps)); c.querySelector('span').innerHTML = `מתוך ${ltr(String(def.reps))}<br>סט ${ltr(String(st.set))}`; }
      // gauge: p=0 at the bottom of the track for "mouse down = p up" exercises, so the knob moves with the mouse
      const y = def.mouse > 0 ? st.p : 1 - st.p;
      knob.style.top = (y * 100) + '%';
      const goingTo = way === 'out' ? 1 : 0;
      const ty = def.mouse > 0 ? goingTo : 1 - goingTo;
      arrow.className = 'arrow ' + (ty > y ? 'down' : 'up');
      arrow.style.top = (y * 100) + '%';
      ex.querySelector('.ex-hint').textContent = way === 'out' ? def.hint.out : def.hint.back;
    },
    // the end of a set: 1-3 stars one after the other, what he earned
    setCard({ name, n, coins: c, perfect, reps, best }) {
      card.innerHTML = `<div class="sc-t">${name}</div>${stars(n)}<div class="sc-r"><span><b>${ltr(perfect + '/' + reps)}</b> מושלמות</span><span>${ICON.coin}<b>${ltr('+' + c)}</b></span></div>${best ? '<div class="sc-b">שיא חדש!</div>' : n < 3 ? '<div class="sc-n">לאט ויציב מביא 3 כוכבים</div>' : ''}`;
      again(card, 'on'); setT = 4.2; repT = 0; rep.classList.remove('on');
    },
    cardio(on, s) {
      const c = $('#h-cardio'); c.classList.toggle('on', on); if (!on || !s) return;
      c.querySelector('.speed').innerHTML = s.unit ? `<b>${ltr(String(s.kmh))}</b> ${s.unit}` : `<b>${ltr(s.kmh.toFixed(1))}</b> קמ"ש`;
      c.querySelector('.ex-name').textContent = s.title || (s.unit ? 'קפיצות פיסוק' : 'הליכון');
      const help = nobreak(s.help || (s.unit ? 'לוחצים <b>רווח</b> כשהידיים למעלה · <b>E</b> לצאת' : '<b>W</b> מהר יותר · <b>S</b> לאט יותר · <b>E</b> לרדת')), h = c.querySelector('.ex-help');
      if (c.dataset.h !== help) { c.dataset.h = help; h.innerHTML = help; }
      c.querySelector('.sbar').style.opacity = s.beat !== undefined ? (0.35 + 0.65 * s.beat) : 1;
      c.querySelector('.target').style.cssText = `left:${s.lo * 100}%;width:${(s.hi - s.lo) * 100}%`;
      c.querySelector('.cur').style.left = (s.cur * 100) + '%';
      c.querySelector('.cprog i').style.width = (s.prog * 100) + '%';
      c.querySelector('.target').classList.toggle('in', s.inZone);
    },
    toast(text, kind = '') {
      const [main, ...more] = String(text).split(' · ');                        // "won · once more?" = a headline and a small line under it
      toast.innerHTML = `<b></b>${more.length ? '<span></span>' : ''}`; toast.firstChild.textContent = main; if (more.length) toast.lastChild.textContent = more.join(' ');
      toast.className = 'toast on ' + kind; toastT = 2.2; if (kind === 'big') { repT = 0; rep.classList.remove('on'); }
    },
    // a toast a little later, dropped if he has left (or entered) a station by then (the penalty hint showed up on the cones)
    later(text, kind, ms) { const e = scene; setTimeout(() => { if (e === scene) this.toast(text, kind); }, ms); },
    newScene() { scene++; toastT = 0; toast.classList.remove('on'); repT = 0; rep.classList.remove('on'); placeT = 0; place.classList.remove('on'); },       // a message of the last place does not follow him to the next
    film(on) { root.classList.toggle('film', on); },      // a filmed moment: only the big words stay on the screen
    title(on) { root.classList.toggle('title-on', on); },   // the title screen: nothing of this layer
    peek(t = 6) { show.plan = Math.max(show.plan, t); show.en = Math.max(show.en, t); show.mus = Math.max(show.mus, t); },
    subtitle(text) { sub.textContent = text; sub.classList.add('on'); subT = 3.2; },
    fade(on) { fade.classList.toggle('on', on); },
    update(dt) {
      if (toastT > 0 && (toastT -= dt) <= 0) toast.classList.remove('on');
      if (subT > 0 && (subT -= dt) <= 0) sub.classList.remove('on');
      if (repT > 0 && (repT -= dt) <= 0) rep.classList.remove('on');
      if (setT > 0 && (setT -= dt) <= 0) card.classList.remove('on');
      if (placeT > 0 && (placeT -= dt) <= 0) place.classList.remove('on');
      if (gainT > 0) gainT -= dt;
      for (const k in show) if (show[k] > 0) show[k] -= dt;
      plan.classList.toggle('open', tab || (show.plan > 0 && !training));
      mus.classList.toggle('on', tab || training || show.mus > 0);
      en.classList.toggle('on', tab || lowE || show.en > 0);
    },
  };
}
