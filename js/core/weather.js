// Five atmospheric states and a smooth blend between them. Colours are sRGB
// hex here; the shader modules convert them to linear once per frame.

export const WEATHER = [
  {
    id: 'noon', name: 'Sun-bleached Caribbean noon',
    atmos: 0.85, turbidity: 5, rayleigh: 1.4,
    sunElev: 62, sunAz: 35, sunColor: '#fff2d8', sunPower: 3.2,
    zenith: '#1f63ad', horizon: '#b7dcec', fog: '#b4d4e2', fogDensity: 0.0007,
    cloud: 0.22, waveAmp: 0.62, choppy: 0.25, windSpeed: 7.5, rain: 0, lightning: 0,
    curse: 0, night: 0, bio: 0, stars: 0,
    deep: '#001e36', shallow: '#2fc6bf', exposure: 0.74, ambient: 1.0,
  },
  {
    id: 'sunset', name: 'Crimson sunset squall',
    atmos: 0.7, turbidity: 9, rayleigh: 2.6,
    sunElev: 4, sunAz: 250, sunColor: '#ff8738', sunPower: 2.4,
    zenith: '#272b52', horizon: '#ff8a4c', fog: '#b86f55', fogDensity: 0.0012,
    cloud: 0.55, waveAmp: 1.15, choppy: 0.6, windSpeed: 12, rain: 0.12, lightning: 0.05,
    curse: 0, night: 0.15, bio: 0.1, stars: 0.1,
    deep: '#001e36', shallow: '#2a8c86', exposure: 0.8, ambient: 0.7,
  },
  {
    id: 'midnight', name: 'Midnight starlight & bioluminescence',
    atmos: 0, turbidity: 2, rayleigh: 1,
    sunElev: 34, sunAz: 140, sunColor: '#a9c0ff', sunPower: 0.55,
    zenith: '#02050d', horizon: '#0d1a2e', fog: '#0c1626', fogDensity: 0.0011,
    cloud: 0.14, waveAmp: 0.72, choppy: 0.32, windSpeed: 6.5, rain: 0, lightning: 0,
    curse: 0, night: 1, bio: 1, stars: 1,
    deep: '#020a14', shallow: '#0b3644', exposure: 1.15, ambient: 0.35,
  },
  {
    id: 'hurricane', name: 'Hurricane tempest',
    atmos: 0.05, turbidity: 18, rayleigh: 0.6,
    sunElev: 22, sunAz: 200, sunColor: '#9aa7b0', sunPower: 0.9,
    zenith: '#171e24', horizon: '#4a5862', fog: '#36414a', fogDensity: 0.0032,
    cloud: 1, waveAmp: 2.05, choppy: 1, windSpeed: 21, rain: 1, lightning: 1,
    curse: 0, night: 0.45, bio: 0.1, stars: 0,
    deep: '#08181e', shallow: '#1c4848', exposure: 0.95, ambient: 0.55,
  },
  {
    id: 'cursed', name: 'Cursed emerald maelstrom',
    atmos: 0, turbidity: 10, rayleigh: 1,
    sunElev: 10, sunAz: 300, sunColor: '#7dffb6', sunPower: 0.8,
    zenith: '#03120d', horizon: '#1d6a4a', fog: '#1a4c39', fogDensity: 0.0026,
    cloud: 0.72, waveAmp: 1.35, choppy: 0.72, windSpeed: 11, rain: 0.25, lightning: 0.4,
    curse: 1, night: 0.65, bio: 0.6, stars: 0.2,
    deep: '#02150f', shallow: '#0f5a44', exposure: 1.0, ambient: 0.45,
  },
];

export const WEATHER_IDS = WEATHER.map((w) => w.id);
export const byId = (id) => WEATHER.find((w) => w.id === id) || WEATHER[0];

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const COLOR_KEYS = ['sunColor', 'zenith', 'horizon', 'fog', 'deep', 'shallow'];
const NUM_KEYS = ['atmos', 'turbidity', 'rayleigh', 'sunElev', 'sunPower', 'fogDensity', 'cloud', 'waveAmp', 'choppy', 'windSpeed', 'rain', 'lightning', 'curse', 'night', 'bio', 'stars', 'exposure', 'ambient'];

/** Blend two states (u = 0 → a, 1 → b). Colours come out as [r, g, b] in 0..1 sRGB. */
export function blendWeather(a, b, u, out = {}) {
  const s = Math.max(0, Math.min(1, u));
  const e = s * s * (3 - 2 * s);
  for (const k of NUM_KEYS) out[k] = a[k] + (b[k] - a[k]) * e;
  // Sun azimuth takes the short way round.
  let d = ((b.sunAz - a.sunAz + 540) % 360) - 180;
  out.sunAz = (a.sunAz + d * e + 360) % 360;
  for (const k of COLOR_KEYS) {
    const ca = hexToRgb(a[k]), cb = hexToRgb(b[k]);
    const o = out[k] || (out[k] = [0, 0, 0]);
    for (let c = 0; c < 3; c++) o[c] = ca[c] + (cb[c] - ca[c]) * e;
  }
  out.from = a.id; out.to = b.id; out.u = e;
  return out;
}

/** Sun (or moon) direction vector from elevation/azimuth degrees. */
export function sunVector(elevDeg, azDeg, out = { x: 0, y: 1, z: 0 }) {
  const el = (elevDeg * Math.PI) / 180, az = (azDeg * Math.PI) / 180;
  out.x = Math.cos(el) * Math.sin(az);
  out.y = Math.sin(el);
  out.z = Math.cos(el) * Math.cos(az);
  return out;
}

/** The sandbox day: which two states are blending at time t (s). */
export const CYCLE = ['noon', 'sunset', 'midnight', 'hurricane'];
export function cycleAt(t, hold = 140, fade = 22) {
  const span = hold + fade;
  const total = span * CYCLE.length;
  const tt = ((t % total) + total) % total;
  const i = Math.floor(tt / span);
  const local = tt - i * span;
  const u = local < hold ? 0 : (local - hold) / fade;
  return { a: CYCLE[i], b: CYCLE[(i + 1) % CYCLE.length], u };
}
