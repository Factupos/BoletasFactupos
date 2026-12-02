/**
 * Paletas de los 6 temas (Notificaciones!B7 = 1..6, mismo orden que el sistema actual).
 * Fuente única de verdad: se aplican como variables CSS y las usa el canvas de la imagen.
 * (Base funcional: los valores visuales se pulirán en la fase de diseño.)
 */
export const THEMES = {
  neon:     { name: 'Hyper Neon', bg: ['#070a16', '#0d1030'], card: '#0f1430', a1: '#39ff14', a2: '#00e5ff', a3: '#ff4ecd', ink: '#f5f7ff', muted: '#9aa3c7', line: 'rgba(148,163,184,.22)' },
  royal:    { name: 'Royal Gold', bg: ['#0c0814', '#1b1028'], card: '#170f22', a1: '#f7d774', a2: '#d4a437', a3: '#fff3c4', ink: '#fff8e7', muted: '#c9b99a', line: 'rgba(247,215,116,.22)' },
  candy:    { name: 'Candy Pop',  bg: ['#1a0a24', '#2a0f3a'], card: '#26103a', a1: '#ff7ac8', a2: '#7af0ff', a3: '#ffe66d', ink: '#fff5fb', muted: '#d8b4d8', line: 'rgba(255,122,200,.25)' },
  aurora:   { name: 'Aurora',     bg: ['#04121c', '#0b2233'], card: '#0a1d2c', a1: '#5effc4', a2: '#7aa8ff', a3: '#c18bff', ink: '#effbff', muted: '#9cc2cf', line: 'rgba(94,255,196,.2)' },
  tropical: { name: 'Tropical',   bg: ['#0b1a10', '#173020'], card: '#13281b', a1: '#ffd23f', a2: '#ff6b35', a3: '#3ee07f', ink: '#fffbea', muted: '#c5d4a8', line: 'rgba(255,210,63,.22)' },
  chrome:   { name: 'Chrome X',   bg: ['#0a0b0e', '#1a1d24'], card: '#16181e', a1: '#e8edf5', a2: '#8fa3bf', a3: '#5ad1ff', ink: '#f3f6fb', muted: '#9aa4b2', line: 'rgba(232,237,245,.18)' }
};

export const THEME_IDS = Object.keys(THEMES);

export function palette(id) { return THEMES[id] || THEMES.neon; }

export function applyTheme(id) {
  const t = palette(id), r = document.documentElement, s = r.style;
  r.setAttribute('data-theme', THEMES[id] ? id : 'neon');
  s.setProperty('--bg1', t.bg[0]); s.setProperty('--bg2', t.bg[1]);
  s.setProperty('--card', t.card); s.setProperty('--a1', t.a1); s.setProperty('--a2', t.a2); s.setProperty('--a3', t.a3);
  s.setProperty('--ink', t.ink); s.setProperty('--muted', t.muted); s.setProperty('--line', t.line);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = t.bg[0];
  try { localStorage.setItem('bdg.theme', id); } catch { /* sin almacenamiento */ }
}
