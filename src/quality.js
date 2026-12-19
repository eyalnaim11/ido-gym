// Graphics presets. Ido's PC: RTX 3050 8GB, 1080p 100Hz -> 'high' by default.
// ?q=low|medium|high overrides; the game can also drop a level if the frame rate stays low.
const PRESETS = {
  low:    { level: 'low',    pixelRatio: 0.85, shadows: true,  shadowMapSize: 1024, shadowRadius: 2, anisotropy: 2,  maxLights: 2 },
  medium: { level: 'medium', pixelRatio: 1,    shadows: true,  shadowMapSize: 2048, shadowRadius: 3, anisotropy: 4,  maxLights: 4 },
  high:   { level: 'high',   pixelRatio: 1.25, shadows: true,  shadowMapSize: 4096, shadowRadius: 4, anisotropy: 8,  maxLights: 6 },
};

export function pickQuality() {
  const q = new URLSearchParams(location.search).get('q');
  if (q && PRESETS[q]) return { ...PRESETS[q] };
  let saved = null;
  try { saved = localStorage.getItem('ido-gym-quality'); } catch (e) { /* private mode */ }
  if (saved && PRESETS[saved]) return { ...PRESETS[saved] };
  return { ...PRESETS.high };
}

export function lowerQuality(cur) {
  const order = ['high', 'medium', 'low'];
  const i = order.indexOf(cur.level);
  if (i < 0 || i === order.length - 1) return null;
  const next = order[i + 1];
  try { localStorage.setItem('ido-gym-quality', next); } catch (e) { /* ignore */ }
  return { ...PRESETS[next] };
}
