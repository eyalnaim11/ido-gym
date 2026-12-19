// On-screen layer (Hebrew, right-to-left). Numbers inside Hebrew text are wrapped with ltr()
// so "3/8" never flips.
export const ltr = s => '⁦' + s + '⁩';

const GROUP_HE = { chest: 'חזה', back: 'גב', shoulders: 'כתפיים', arms: 'ידיים', legs: 'רגליים', abs: 'בטן' };

export function createHud(root = document.getElementById('hud')) {
  root.innerHTML = `
    <div class="hud-top">
      <div class="chip" id="h-room" style="display:none"></div>
      <div class="chip clock" id="h-clock"></div>
      <div class="chip coins" id="h-coins"></div>
    </div>
    <div class="prompt" id="h-prompt"><b>E</b><span></span></div>
    <div class="ex" id="h-ex">
      <div class="ex-name"></div>
      <div class="ex-reps"></div>
      <div class="ex-hint"></div>
      <div class="gauge"><div class="zone z0"></div><div class="zone z1"></div><div class="knob"></div><div class="arrow"></div></div>
      <div class="ex-help">מזיזים את העכבר למעלה ולמטה · <b>E</b> לצאת</div>
    </div>
    <div class="cardio" id="h-cardio"><div class="ex-name">הליכון</div><div class="speed"></div>
      <div class="sbar"><div class="target"></div><div class="cur"></div></div><div class="cprog"><i></i></div>
      <div class="ex-help"><b>W</b> מהר יותר · <b>S</b> לאט יותר · <b>E</b> לרדת</div></div>
    <div class="muscles" id="h-muscles"></div>
    <div class="energy" id="h-energy"><span>אנרגיה</span><div class="ebar"><i></i></div><em></em></div>
    <div class="plan" id="h-plan"></div>
    <div class="subtitle" id="h-sub"></div>
    <div class="toast" id="h-toast"></div>
    <div class="fade" id="h-fade"></div>`;
  const $ = id => root.querySelector(id);
  const prompt = $('#h-prompt'), ex = $('#h-ex'), toast = $('#h-toast'), sub = $('#h-sub'), fade = $('#h-fade');
  const knob = ex.querySelector('.knob'), arrow = ex.querySelector('.arrow');
  let toastT = 0, subT = 0;

  const muscleBars = $('#h-muscles');
  muscleBars.innerHTML = Object.entries(GROUP_HE).map(([g, n]) =>
    `<div class="mrow" data-g="${g}"><span>${n}</span><div class="mbar"><i></i></div></div>`).join('');

  return {
    prompt(text) {
      if (!text) { prompt.classList.remove('on'); return; }
      prompt.querySelector('span').textContent = text; prompt.classList.add('on');
    },
    plan(items) {
      const done = items.filter(i => i.done).length;
      $('#h-plan').innerHTML = `<div class="ptitle">האימון של היום <span>${ltr(done + '/' + items.length)}</span></div>` +
        items.map(i => `<div class="pitem${i.done ? ' done' : ''}"><i></i>${i.name}</div>`).join('');
    },
    energy(e, boost) {
      const el = $('#h-energy'); el.querySelector('i').style.width = Math.round(e) + '%';
      el.classList.toggle('low', e < 15);
      el.querySelector('em').textContent = boost > 0 ? `שייק ${ltr(String(boost))}` : '';
    },
    clock(text, night) { const c = $('#h-clock'); c.textContent = (night ? '🌙 ' : '☀️ ') + text; },
    room(name) { $('#h-room').textContent = name || ''; $('#h-room').style.display = name ? '' : 'none'; },
    coins(n) { $('#h-coins').innerHTML = ltr(String(n)) + ' מטבעות <small>· B חנות</small>'; },
    muscles(m, highlight) {
      for (const row of muscleBars.children) {
        const g = row.dataset.g; row.querySelector('i').style.width = Math.round(m[g] * 100) + '%';
        row.classList.toggle('hi', !!highlight && !!highlight[g]);
      }
    },
    exercise(on, def) {
      ex.classList.toggle('on', on);
      if (on) { ex.querySelector('.ex-name').textContent = def.name; }
    },
    exState(st, def, way) {
      ex.querySelector('.ex-reps').textContent = `חזרה ${ltr(st.reps + '/' + def.reps)} · סט ${ltr(String(st.set))}`;
      // gauge: p=0 at the bottom of the track for "mouse down = p up" exercises, so the knob moves with the mouse
      const y = def.mouse > 0 ? st.p : 1 - st.p;
      knob.style.top = (y * 100) + '%';
      const goingTo = way === 'out' ? 1 : 0;
      const ty = def.mouse > 0 ? goingTo : 1 - goingTo;
      arrow.className = 'arrow ' + (ty > y ? 'down' : 'up');
      arrow.style.top = (ty * 100) + '%';
      ex.querySelector('.ex-hint').textContent = way === 'out' ? def.hint.out : def.hint.back;
    },
    cardio(on, s) {
      const c = $('#h-cardio'); c.classList.toggle('on', on); if (!on || !s) return;
      c.querySelector('.speed').textContent = s.unit ? `${ltr(String(s.kmh))} ${s.unit}` : `${ltr(s.kmh.toFixed(1))} קמ"ש`;
      c.querySelector('.ex-name').textContent = s.title || (s.unit ? 'קפיצות פיסוק' : 'הליכון');
      c.querySelector('.ex-help').innerHTML = s.help || (s.unit ? 'לוחצים <b>רווח</b> כשהידיים למעלה · <b>E</b> לצאת' : '<b>W</b> מהר יותר · <b>S</b> לאט יותר · <b>E</b> לרדת');
      c.querySelector('.sbar').style.opacity = s.beat !== undefined ? (0.35 + 0.65 * s.beat) : 1;
      c.querySelector('.target').style.cssText = `left:${s.lo * 100}%;width:${(s.hi - s.lo) * 100}%`;
      c.querySelector('.cur').style.left = (s.cur * 100) + '%';
      c.querySelector('.cprog i').style.width = (s.prog * 100) + '%';
      c.querySelector('.target').classList.toggle('in', s.inZone);
    },
    toast(text, kind = '') {
      toast.textContent = text; toast.className = 'toast on ' + kind; toastT = 2.2;
    },
    subtitle(text) { sub.textContent = text; sub.classList.add('on'); subT = 3.2; },
    fade(on) { fade.classList.toggle('on', on); },
    update(dt) {
      if (toastT > 0 && (toastT -= dt) <= 0) toast.classList.remove('on');
      if (subT > 0 && (subT -= dt) <= 0) sub.classList.remove('on');
    },
  };
}
