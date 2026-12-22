// Trophies: bronze / silver / gold for records and milestones. Earned ones stand on the house's trophy shelves
// (house.trophySpots, from stage 5) as real metal cups on stone bases; before that they live in the shop list.
import * as THREE from 'three';

export const TIERS = [null, { he: 'ארד', coins: 20, color: 0xb0703a }, { he: 'כסף', coins: 50, color: 0xd6d8dc }, { he: 'זהב', coins: 100, color: 0xd9a63e }];

// each: value(save, ctx) -> number, tiers [bronze, silver, gold], lower = better for times
export const CHALLENGES = [
  { id: 'penalty', he: 'פנדלים', unit: 'גולים מתוך 5', tiers: [3, 4, 5], value: s => s.best.penalty || 0 },
  { id: 'cones', he: 'כדרור בין קונוסים', unit: 'שניות', tiers: [15, 12, 9.5], lower: true, value: s => s.best.cones || 0 },
  { id: 'track', he: 'מסלול ריצה', unit: 'שניות', lower: true, tiers: null, value: s => s.best.track || 0 },   // tiers from the track length
  { id: 'pullup', he: 'מתח', unit: 'חזרות', tiers: [20, 100, 300], value: s => s.reps.pullup || 0 },
  { id: 'swim', he: 'שחייה', unit: 'מטר', tiers: [50, 200, 600], value: s => (s.reps.swim || 0) * 8 },
  { id: 'wins', he: 'ניצחונות במרוץ', unit: 'ניצחונות', tiers: [1, 5, 15], value: s => s.races?.wins || 0 },
  { id: 'swimwins', he: 'ניצחונות בשחייה', unit: 'ניצחונות', tiers: [1, 5, 15], value: s => s.races?.swimWins || 0 },
  { id: 'pullwins', he: 'ניצחונות במתח', unit: 'ניצחונות', tiers: [1, 5, 15], value: s => s.races?.pullWins || 0 },
  { id: 'liftwins', he: 'ניצחונות בלחיצת חזה', unit: 'ניצחונות', tiers: [1, 5, 15], value: s => s.races?.liftWins || 0 },
  { id: 'penwins', he: 'ניצחונות בפנדלים', unit: 'ניצחונות', tiers: [1, 5, 15], value: s => s.races?.penWins || 0 },
  { id: 'reps', he: 'חזרות בכל המכונות', unit: 'חזרות', tiers: [100, 600, 2500], value: s => s.totalReps || 0 },
  { id: 'muscles', he: 'שרירים', unit: '%', tiers: [33, 66, 100], value: s => { const v = Object.values(s.muscles); return Math.round(100 * v.reduce((a, b) => a + b, 0) / v.length); } },
  { id: 'stars', he: 'תרגילים ב-3 כוכבים', unit: 'תרגילים', tiers: [4, 9, 14], value: s => Object.values(s.stars || {}).filter(x => x >= 3).length },
  { id: 'workouts', he: 'ימי אימון מלאים', unit: 'ימים', tiers: [3, 10, 30], value: s => s.workouts || 0 },
];

function tiersOf(c, ctx) {
  if (c.id !== 'track') return c.tiers;
  const L = ctx?.trackLength || 0;
  return L ? [L / 2.3, L / 2.9, L / 3.5].map(x => Math.round(x)) : null;   // average speed 2.3 / 2.9 / 3.5 m/s
}
// the best tier this value reaches (0 = none)
function tierFor(c, v, ctx) {
  const t = tiersOf(c, ctx); if (!t || !v) return 0;
  let k = 0; for (let i = 0; i < 3; i++) if (c.lower ? v <= t[i] : v >= t[i]) k = i + 1;
  return k;
}

// newly earned trophies since last check (and stores them in save.trophies)
export function checkTrophies(save, ctx) {
  save.trophies ||= {};
  const got = [];
  for (const c of CHALLENGES) {
    const k = tierFor(c, c.value(save), ctx);
    if (k > (save.trophies[c.id] || 0)) { save.trophies[c.id] = k; got.push({ c, k }); save.coins += TIERS[k].coins; }
  }
  return got;
}
export function trophyList(save, ctx) {
  return CHALLENGES.map(c => ({ id: c.id, he: c.he, unit: c.unit, tier: save.trophies?.[c.id] || 0, value: c.value(save), next: tiersOf(c, ctx)?.[save.trophies?.[c.id] || 0] ?? null, lower: !!c.lower }));
}

// ---- the 3D cups ----
const metal = {}, base = new THREE.MeshPhysicalMaterial({ color: 0x0e0e10, roughness: 0.3, clearcoat: 0.5 });
let lit = null;      // house.interiorMaterial: indoor sky light like the rest of the house
const plateMat = new THREE.MeshStandardMaterial({ color: 0xc9b07a, metalness: 1, roughness: 0.3 });
const metalOf = k => metal[k] ||= (lit ? lit(new THREE.MeshStandardMaterial({ color: TIERS[k].color, metalness: 1, roughness: 0.18 }), 0.45) : new THREE.MeshStandardMaterial({ color: TIERS[k].color, metalness: 1, roughness: 0.18 }));
const cupGeo = new THREE.LatheGeometry([[0, 0], [0.035, 0], [0.035, 0.012], [0.012, 0.03], [0.01, 0.09], [0.03, 0.105], [0.065, 0.14], [0.08, 0.2], [0.085, 0.26], [0.078, 0.26], [0.072, 0.2]]
  .map(([x, y]) => new THREE.Vector2(x, y)), 40);
const handleGeo = new THREE.TorusGeometry(0.035, 0.006, 8, 20, Math.PI);
const b1Geo = new THREE.BoxGeometry(0.11, 0.05, 0.11), b2Geo = new THREE.BoxGeometry(0.085, 0.035, 0.085), plGeo = new THREE.BoxGeometry(0.05, 0.016, 0.002);
function makeCup(k) {
  const g = new THREE.Group(), s = 0.8 + 0.2 * k;                // gold is the biggest
  const b1 = new THREE.Mesh(b1Geo, base); b1.position.y = 0.025; g.add(b1);
  const b2 = new THREE.Mesh(b2Geo, base); b2.position.y = 0.0675; g.add(b2);
  const pl = new THREE.Mesh(plGeo, plateMat); pl.position.set(0, 0.025, 0.0555); g.add(pl);
  const cup = new THREE.Group(); cup.position.y = 0.085; cup.scale.setScalar(s); g.add(cup);
  cup.add(new THREE.Mesh(cupGeo, metalOf(k)));
  for (const sx of [-1, 1]) { const h = new THREE.Mesh(handleGeo, metalOf(k)); h.position.set(sx * 0.076, 0.2, 0); h.rotation.z = sx > 0 ? -Math.PI / 2 : Math.PI / 2; cup.add(h); }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

export function placeTrophies({ scene, house, save }) {
  const group = new THREE.Group(); group.name = 'trophies'; scene.add(group);
  if (house?.interiorMaterial && !lit) { lit = house.interiorMaterial; lit(base); lit(plateMat, 0.45); }
  function rebuild() {
    for (const c of [...group.children]) group.remove(c);
    const spots = house?.trophySpots || [];
    let i = 0;
    for (const c of CHALLENGES) {
      const k = save.trophies?.[c.id] || 0;
      if (!k || i >= spots.length) continue;
      const sp = spots[i++], cup = makeCup(k);
      cup.position.copy(sp.pos); cup.rotation.y = sp.rotY || 0; group.add(cup);
    }
  }
  rebuild();
  return { group, rebuild };
}
