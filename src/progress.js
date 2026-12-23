// Game progress + saving. Versioned from day one so later stages can migrate old saves.
// localStorage + a copyable "save code" (so a cleared browser doesn't lose ten hours of play).
import { MUSCLE_GROUPS } from './muscles.js';

const KEY = 'ido-gym-save';
export const SAVE_VERSION = 1;
// muscle level per rep. Balance 10.12 (tools/balance-sim.py): the stage-1 numbers (0.0022 / 0.0016 / 0.0006) maxed the whole body in ~2 hours of
// reps; x0.25 gives ~6.5 hours of pure rep time for all six groups (about 10 hours with walking, swimming, football and the shop), the last house
// stage comes at the same time, and coins stay as they were (everything costs ~15,000 = ~7 hours of income).
const PER_REP = { perfect: 0.00055, good: 0.0004, fast: 0.00015 };

export function newSave() {
  return {
    v: SAVE_VERSION,
    created: Date.now(),
    houseStage: 1,
    muscles: Object.fromEntries(MUSCLE_GROUPS.map(g => [g, 0])),
    reps: {}, sets: {}, stars: {}, totalReps: 0, perfectReps: 0, races: { played: 0, wins: 0, swimPlayed: 0, swimWins: 0, pullPlayed: 0, pullWins: 0, penPlayed: 0, penWins: 0, liftPlayed: 0, liftWins: 0 },
    coins: 0, playSeconds: 0, today: null, levels: {}, best: {}, energy: 100, trophies: {}, workouts: 0,
    settings: { volume: 0.9, sfx: 0.8, music: 0.5, quality: null },
  };
}

function migrate(s) {
  if (!s || typeof s !== 'object') return newSave();
  const base = newSave();
  const out = { ...base, ...s, muscles: { ...base.muscles, ...(s.muscles || {}) }, settings: { ...base.settings, ...(s.settings || {}) },
    levels: { ...(s.levels || {}) }, best: { ...(s.best || {}) }, stars: { ...(s.stars || {}) }, trophies: { ...(s.trophies || {}) }, races: { ...base.races, ...(s.races || {}) } };
  out.v = SAVE_VERSION;
  return out;
}

export function loadSave() {
  try { const raw = localStorage.getItem(KEY); if (raw) return migrate(JSON.parse(raw)); } catch (e) { /* blocked storage */ }
  return newSave();
}
export function writeSave(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { return false; }
}
export function exportCode(s) {
  const json = JSON.stringify(s);
  return 'IDO1-' + btoa(unescape(encodeURIComponent(json)));
}
export function importCode(code) {
  const m = String(code).trim().match(/^IDO1-([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  try { return migrate(JSON.parse(decodeURIComponent(escape(atob(m[1]))))); } catch (e) { return null; }
}

// ---- shop ----
// House stages: what the next one adds (shown in the shop) and its price.
export const HOUSE_STAGES = {
  2: { price: 300, name: 'חדר כושר אמיתי', desc: 'אגף חדש עם 13 עמדות · מקבילים ומסלול ריצה · הבית מתחדש' },
  3: { price: 900, name: 'קומה שנייה ובריכה', desc: 'חדר שינה חדש · מרפסת · בריכה · ריהוט יפה יותר' },
  4: { price: 1800, name: 'וילה מודרנית', desc: 'הבית נבנה מחדש · חדר אירובי עם חלון ענק · מגרש כדורגל' },
  5: { price: 3200, name: 'קומה שלישית וגג', desc: 'מתח על הגג · חדר משחקים וגביעים · מסלול ריצה מקצועי' },
  6: { price: 5000, name: 'האחוזה', desc: 'סלון בגובה שתי קומות · בריכה גדולה עם מפל · מגרש מואר' },
};
// machine levels: heavier weight = more muscle per rep (and it looks different)
export const LEVEL_PRICE = { 2: 60, 3: 180 };
export const LEVEL_GAIN = { 1: 1, 2: 1.6, 3: 2.4 };
export const levelOf = (save, type) => save.levels[type] || 1;

// a finished rep: returns the groups that crossed a 10% step (for "your muscles grew!")
export function addRep(save, exId, gains, quality) {
  // tired = half the gain (go eat something)
  const mult = LEVEL_GAIN[levelOf(save, exId)] * (save.energy < 15 ? 0.5 : 1);
  save.energy = Math.max(0, save.energy - (exId === 'swim' ? 1.5 : 1));
  save.reps[exId] = (save.reps[exId] || 0) + 1;
  save.totalReps++;
  if (quality === 'perfect') save.perfectReps++;
  save.coins += quality === 'perfect' ? 3 : quality === 'good' ? 2 : 1;
  const grew = [];
  for (const [g, w] of Object.entries(gains)) {
    const before = save.muscles[g];
    save.muscles[g] = Math.min(1, before + PER_REP[quality] * w * mult);
    if (Math.floor(save.muscles[g] * 10) > Math.floor(before * 10)) grew.push(g);
  }
  return grew;
}

// ---- food (the fridge spot) ----
export const FOODS = [
  { id: 'apple', name: 'תפוח', price: 0, energy: 20, desc: 'חינם' },
  { id: 'sandwich', name: 'כריך', price: 8, energy: 45, desc: 'אנרגיה לאימון ארוך' },
  { id: 'shake', name: 'שייק חלבון', price: 20, energy: 70, boost: 25, desc: 'הרבה אנרגיה + בונוס שרירים ל-25 חזרות' },
];
