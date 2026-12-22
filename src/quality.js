// Graphics presets. Ido's PC: RTX 3050 8GB, 1080p 100Hz -> 'high' by default.
// ?q=low|medium|high overrides; the game can also drop a level if the frame rate stays low.
const PRESETS = {
  low:    { level: 'low',    pixelRatio: 0.85, shadows: true,  shadowMapSize: 1024, shadowRadius: 2, anisotropy: 2,  maxLights: 2 },
  medium: { level: 'medium', pixelRatio: 1,    shadows: true,  shadowMapSize: 2048, shadowRadius: 3, anisotropy: 4,  maxLights: 4 },
  high:   { level: 'high',   pixelRatio: 1.25, shadows: true,  shadowMapSize: 4096, shadowRadius: 4, anisotropy: 8,  maxLights: 6 },
};

const read = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };      // private mode
const write = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } };

export function pickQuality() {
  const q = new URLSearchParams(location.search).get('q');
  if (q && PRESETS[q]) return { ...PRESETS[q] };
  // only a level he picked himself counts. The old key 'ido-gym-quality' was also written by the game after one freeze, so it is not
  // read any more: everyone who was lowered by mistake is back on high.
  let manual = read('ido-gym-quality-manual');
  if (!manual) try { manual = JSON.parse(read('ido-gym-save') || '{}').settings?.quality; } catch (e) { /* broken save */ }
  if (manual && PRESETS[manual]) return { ...PRESETS[manual], manual: true };
  return { ...PRESETS.high };
}
export const setManualQuality = level => write('ido-gym-quality-manual', level);

// what the game had to switch off by itself (one bit per step, main.js). Forgotten after 3 days, so a slow evening is not for ever.
const DAY = 86400000;
export function savedStep() { try { const s = JSON.parse(read('ido-gym-auto-3') || 'null'); return s && Date.now() - s.t < 3 * DAY ? s.step : 0; } catch (e) { return 0; } }
export const saveStep = step => write('ido-gym-auto-3', JSON.stringify({ step, t: Date.now() }));
