/**
 * Los 12 temas (Notificaciones!B7 = 1..12). El id es el que envía la API (no cambiar el orden ni los ids);
 * cada tema tiene identidad propia: paleta, tipografía, efectos de la página (themes.css) y talón de la imagen.
 *
 *    1 neon       → NEÓN 2099          cyberpunk: rejilla synthwave, tubos de neón, lluvia digital
 *    2 royal      → IMPERIO DORADO     art déco: oro en hoja, terciopelo negro, rayos solares
 *    3 candy      → CARNAVAL POP       cómic: fondo claro, trazo negro, sombras duras, confeti
 *    4 aurora     → AURORA BOREAL      cielo polar: cristal esmerilado, auroras y estrellas
 *    5 tropical   → FUEGO VOLCÁNICO    lava: brasas que suben, número fundido
 *    6 chrome     → TITANIO CROMADO    metal líquido: acero cepillado, holograma, destellos
 *    7 emerald    → ESMERALDA MÍSTICA  verde: gema en talla esmeralda, selva nocturna, luciérnagas
 *    8 atlantis   → ATLÁNTIDA          azul: ciudad sumergida, tridente, luz cáustica, burbujas
 *    9 arabia     → MIL Y UNA NOCHES   naranja: atardecer en el desierto, arco, celosía, lámpara mágica
 *   10 granpremio → GRAN PREMIO        amarillo: superdeportivo, fibra de carbono, bandera a cuadros
 *   11 samurai    → SAMURÁI CARMESÍ    rojo: laca, ensō, olas seigaiha, pétalos de sakura, sello hanko
 *   12 olympus    → OLIMPO             dorado: mármol blanco, laurel de oro, greca griega
 *
 * `pal` lo usan las variables CSS y la boleta dibujada de respaldo; `stub` el talón sobre el afiche.
 */
export const THEMES = {
  neon: {
    name: 'Neón 2099',
    font: { family: 'Orbitron', css: 'Orbitron:wght@500;700;900', num: 900, title: 800 },
    bg: ['#05010f', '#12002b'], card: '#0a0320', a1: '#00f0ff', a2: '#ff2bd6', a3: '#f9f871',
    ink: '#f4f0ff', muted: '#9d8fd0', line: 'rgba(0,240,255,.24)',
    fx: { n: 18, colors: ['#00f0ff', '#ff2bd6', '#00f0ff'] },
    stub: {
      paper: ['#0d0424', '#05010f'], panel: 'rgba(0,240,255,.05)', ink: '#f4f0ff', text: '#ddd6f7', label: '#a596db',
      muted: '#8278b0', rule: 'rgba(0,240,255,.30)', dash: '#00f0ff', accent: '#ff2bd6', accent2: '#00f0ff',
      ok: '#3dff9e', due: '#ff4f8b', stamp: '#3dff9e', micro: 'rgba(165,150,219,.42)',
      box: 'rgba(255,255,255,.04)', boxLine: 'rgba(255,43,214,.55)', pillBg: 'rgba(255,43,214,.18)', pill: '#ff7be3',
      num: ['#ffffff', '#c6fcff', '#00f0ff'], glow: ['#00f0ff', '#ff2bd6'], dark: true, deco: 'neon'
    }
  },
  royal: {
    name: 'Imperio Dorado',
    font: { family: 'Cinzel', css: 'Cinzel:wght@500;700;900', num: 900, title: 700 },
    bg: ['#0b0705', '#1a0d12'], card: '#140c07', a1: '#f7d774', a2: '#d4a437', a3: '#fff3c4',
    ink: '#fff6e2', muted: '#c4ac80', line: 'rgba(212,164,55,.30)',
    fx: { n: 26, colors: ['#f7d774', '#fff3c4', '#d4a437'] },
    stub: {
      paper: ['#1a110a', '#0c0805'], panel: 'rgba(247,215,116,.05)', ink: '#fff3d6', text: '#ecdcb8', label: '#cfab5c',
      muted: '#a08d69', rule: 'rgba(212,164,55,.40)', dash: '#b8902f', accent: '#e6bf5a', accent2: '#fff3c4',
      ok: '#8fe3a4', due: '#ff9a85', stamp: '#f2c14e', micro: 'rgba(207,171,92,.38)',
      box: 'rgba(247,215,116,.05)', boxLine: 'rgba(212,164,55,.50)', pillBg: 'rgba(247,215,116,.16)', pill: '#f7d774',
      num: ['#fff6d0', '#f7d774', '#c99a2e', '#8a6420', '#e9c766', '#fff3c4'], glow: ['rgba(247,215,116,.45)'], dark: true, deco: 'royal'
    }
  },
  candy: {
    name: 'Carnaval Pop',
    font: { family: 'Bungee', css: 'Bungee', num: 400, title: 400 },
    bg: ['#ffe14d', '#ffd000'], card: '#ffffff', a1: '#ff2e88', a2: '#00c2ff', a3: '#7c4dff',
    ink: '#141414', muted: '#4b4b4b', line: '#141414',
    fx: { n: 32, colors: ['#ff2e88', '#00c2ff', '#ffffff', '#00e676', '#7c4dff', '#ff7a00'] },
    stub: {
      paper: ['#ffffff', '#fff7df'], panel: 'rgba(255,225,77,.38)', ink: '#141414', text: '#222222', label: '#d1105f',
      muted: '#5a5a5a', rule: '#141414', dash: '#141414', accent: '#ff2e88', accent2: '#00c2ff',
      ok: '#078a46', due: '#d63a00', stamp: '#e0176f', micro: 'rgba(20,20,20,.26)',
      box: '#ffffff', boxLine: '#141414', pillBg: '#ffe14d', pill: '#141414', hard: true,
      num: ['#ff2e88'], digits: ['#ff2e88', '#00c2ff', '#ffd000', '#00d26a', '#7c4dff', '#ff7a00'],
      stroke: '#141414', shadow: '#141414', dark: false, deco: 'candy'
    }
  },
  aurora: {
    name: 'Aurora Boreal',
    font: { family: 'Outfit', css: 'Outfit:wght@200;300;400;600', num: 200, title: 300, canvasNum: 400 },
    bg: ['#01040d', '#06203a'], card: '#071528', a1: '#5effc4', a2: '#7aa8ff', a3: '#c18bff',
    ink: '#effbff', muted: '#93b6c8', line: 'rgba(255,255,255,.14)',
    fx: { n: 48, colors: ['#ffffff', '#cfe9ff', '#b9fff0'] },
    stub: {
      paper: ['#071a33', '#030a18'], panel: 'rgba(94,255,196,.05)', ink: '#effbff', text: '#cfe6f0', label: '#86d3c8',
      muted: '#7f9db2', rule: 'rgba(125,200,255,.26)', dash: 'rgba(94,255,196,.75)', accent: '#5effc4', accent2: '#c18bff',
      ok: '#5effc4', due: '#ff94b6', stamp: '#5effc4', micro: 'rgba(134,211,200,.34)',
      box: 'rgba(255,255,255,.05)', boxLine: 'rgba(255,255,255,.18)', pillBg: 'rgba(94,255,196,.14)', pill: '#5effc4',
      num: ['#f2fffc', '#5effc4', '#7aa8ff', '#c18bff'], glow: ['rgba(94,255,196,.6)'], dark: true, deco: 'aurora'
    }
  },
  tropical: {
    name: 'Fuego Volcánico',
    font: { family: 'Anton', css: 'Anton', num: 400, title: 400 },
    bg: ['#070101', '#2a0600'], card: '#160604', a1: '#ff6a00', a2: '#ffc400', a3: '#ff1e00',
    ink: '#fff3e6', muted: '#c79b80', line: 'rgba(255,106,0,.28)',
    fx: { n: 30, colors: ['#ffd27a', '#ff8a00', '#ff4d00', '#ffe9a8'] },
    stub: {
      paper: ['#1c0805', '#0b0302'], panel: 'rgba(255,106,0,.06)', ink: '#fff3e6', text: '#f2d9c5', label: '#ff9147',
      muted: '#aa846d', rule: 'rgba(255,106,0,.36)', dash: '#ff6a00', accent: '#ff6a00', accent2: '#ffc400',
      ok: '#6dff9c', due: '#ff5a3c', stamp: '#ffb800', micro: 'rgba(255,145,71,.34)',
      box: 'rgba(255,90,0,.06)', boxLine: 'rgba(255,106,0,.50)', pillBg: 'rgba(255,184,0,.16)', pill: '#ffc400',
      num: ['#fff8d6', '#ffc400', '#ff6a00', '#ff1e00'], glow: ['rgba(255,90,0,.9)', 'rgba(255,30,0,.6)'], dark: true, deco: 'fire'
    }
  },
  chrome: {
    name: 'Titanio Cromado',
    font: { family: 'Michroma', css: 'Michroma', num: 400, title: 400 },
    bg: ['#0b0d10', '#1b1f25'], card: '#111418', a1: '#e8edf5', a2: '#9be7ff', a3: '#c7a6ff',
    ink: '#f3f6fb', muted: '#9aa4b2', line: 'rgba(232,237,245,.16)',
    fx: { n: 12, colors: ['#ffffff', '#9be7ff', '#e3d4ff'] },
    stub: {
      paper: ['#f1f3f7', '#c8cdd5'], panel: 'rgba(255,255,255,.38)', ink: '#0f1216', text: '#262b33', label: '#566170',
      muted: '#68717d', rule: 'rgba(40,48,58,.24)', dash: '#7d8794', accent: '#2b7fae', accent2: '#8a5cd6',
      ok: '#0f7a46', due: '#b3261e', stamp: '#1f5f9e', micro: 'rgba(40,48,58,.30)',
      box: 'rgba(255,255,255,.6)', boxLine: 'rgba(40,48,58,.24)', pillBg: 'rgba(43,127,174,.14)', pill: '#1f6a94',
      num: ['#68717d', '#2a3038', '#0d1014', '#8a95a2', '#3a424c'], stroke: '#20252c', emboss: true, dark: false, deco: 'chrome'
    }
  },
  emerald: {
    name: 'Esmeralda Mística',
    font: { family: 'Bodoni Moda', css: 'Bodoni Moda:wght@500;600;800;900', num: 900, title: 800 },
    bg: ['#010d08', '#03231a'], card: '#04170f', a1: '#7ce9bf', a2: '#16b981', a3: '#d9ff7a',
    ink: '#f1fff8', muted: '#8dbfa9', line: 'rgba(124,233,191,.22)',
    fx: { n: 26, colors: ['#d9ff7a', '#b4ff9f', '#f4ffc2'] },
    stub: {
      paper: ['#06291c', '#02110a'], panel: 'rgba(124,233,191,.06)', ink: '#f1fff8', text: '#cdeee0', label: '#7fdcb5',
      muted: '#80a898', rule: 'rgba(124,233,191,.34)', dash: '#3fd79b', accent: '#5fe3ad', accent2: '#d9ff7a',
      ok: '#8dffc4', due: '#ffab94', stamp: '#9dffcf', micro: 'rgba(127,220,181,.36)',
      box: 'rgba(22,185,129,.07)', boxLine: 'rgba(63,215,155,.48)', pillBg: 'rgba(63,215,155,.16)', pill: '#7ce9bf',
      num: ['#f3fff9', '#b5f5d6', '#3fd79b', '#0a8f62', '#7ce9bf'], glow: ['rgba(22,185,129,.6)'], dark: true, deco: 'emerald'
    }
  },
  atlantis: {
    name: 'Atlántida',
    font: { family: 'Philosopher', css: 'Philosopher:wght@400;700', num: 700, title: 700 },
    bg: ['#020c26', '#0840a0'], card: '#062a6e', a1: '#6fd6ff', a2: '#2f8cff', a3: '#c9f1ff',
    ink: '#f2faff', muted: '#93b6db', line: 'rgba(111,214,255,.22)',
    fx: { n: 24, colors: ['#ffffff', '#c9f1ff', '#9fe6ff'] },
    stub: {
      paper: ['#0b3a8a', '#041a47'], panel: 'rgba(111,214,255,.07)', ink: '#f2faff', text: '#d2e8ff', label: '#86d6ff',
      muted: '#8aa9d2', rule: 'rgba(111,214,255,.36)', dash: '#6fd6ff', accent: '#6fd6ff', accent2: '#c9f1ff',
      ok: '#6dffc8', due: '#ffa8bc', stamp: '#a8ecff', micro: 'rgba(134,214,255,.38)',
      box: 'rgba(111,214,255,.07)', boxLine: 'rgba(111,214,255,.48)', pillBg: 'rgba(111,214,255,.17)', pill: '#a8ecff',
      num: ['#ffffff', '#c9f1ff', '#6fd6ff', '#2f8cff'], glow: ['rgba(111,214,255,.65)'], dark: true, deco: 'atlantis'
    }
  },
  arabia: {
    name: 'Mil y Una Noches',
    font: { family: 'Rakkas', css: 'Rakkas', num: 400, title: 400 },
    bg: ['#1b0c1e', '#8a300c'], card: '#2a0f05', a1: '#ffc46b', a2: '#ff7a1a', a3: '#ffe6b8',
    ink: '#fff4e6', muted: '#d9a77e', line: 'rgba(255,179,71,.25)',
    fx: { n: 40, colors: ['#ffd8a8', '#ffb347', '#ffe9c7', '#f5a35a'] },
    stub: {
      paper: ['#4a1b07', '#1f0a03'], panel: 'rgba(255,179,71,.07)', ink: '#fff4e6', text: '#f6dcc0', label: '#ffb05a',
      muted: '#b98d6d', rule: 'rgba(255,179,71,.38)', dash: '#ff9a2e', accent: '#ffb347', accent2: '#ffe6b8',
      ok: '#8dffb0', due: '#ff9d7a', stamp: '#ffc46b', micro: 'rgba(255,176,90,.36)',
      box: 'rgba(255,140,26,.08)', boxLine: 'rgba(255,179,71,.5)', pillBg: 'rgba(255,179,71,.17)', pill: '#ffc46b',
      num: ['#fffaf0', '#ffe6b8', '#ffc46b', '#ff9a2e', '#ff7a1a'], glow: ['rgba(255,150,40,.6)'], dark: true, deco: 'arabia'
    }
  },
  granpremio: {
    name: 'Gran Premio',
    font: { family: 'Archivo', css: 'Archivo:ital,wdth,wght@1,125,800;1,125,900', num: 'italic 900', title: 'italic 900' },
    bg: ['#0b0b0d', '#1c1c20'], card: '#141416', a1: '#ffd60a', a2: '#ffc800', a3: '#fff3b0',
    ink: '#ffffff', muted: '#a7a9ae', line: 'rgba(255,214,10,.22)',
    fx: { n: 16, colors: ['#ffd60a', '#ffffff', '#ffe36e'] },
    stub: {
      paper: ['#ffe347', '#ffc800'], panel: 'rgba(0,0,0,.06)', ink: '#0b0b0b', text: '#1d1a0c', label: '#4a3b00',
      muted: '#5c5130', rule: 'rgba(0,0,0,.4)', dash: '#111111', accent: '#111111', accent2: '#ffffff',
      ok: '#0b7a3b', due: '#c4141a', stamp: '#111111', micro: 'rgba(0,0,0,.3)',
      box: 'rgba(255,255,255,.38)', boxLine: 'rgba(0,0,0,.6)', pillBg: '#111111', pill: '#ffd60a',
      num: ['#3a3a3a', '#000000', '#1a1a1a'], stroke: '#ffffff', shadow: '#9a7200', numFit: 0.86, dark: false, deco: 'granpremio'
    }
  },
  samurai: {
    name: 'Samurái Carmesí',
    font: { family: 'Shippori Mincho B1', css: 'Shippori Mincho B1:wght@500;800', num: 800, title: 800 },
    bg: ['#0e0306', '#2a0509'], card: '#120305', a1: '#ff4d5a', a2: '#e3262f', a3: '#fbf3ea',
    ink: '#fbf3ea', muted: '#c9a39b', line: 'rgba(227,38,47,.25)',
    fx: { n: 22, colors: ['#ffc2d1', '#ffb3c6', '#ff8fab', '#ffe5ec'] },
    stub: {
      paper: ['#fcf6ee', '#efe2cf'], panel: 'rgba(193,18,31,.05)', ink: '#1a0d0a', text: '#2e1c17', label: '#b0121d',
      muted: '#6e5a52', rule: 'rgba(176,18,29,.38)', dash: '#b0121d', accent: '#c1121f', accent2: '#1a0d0a',
      ok: '#1f7a4a', due: '#c1121f', stamp: '#c1121f', micro: 'rgba(26,13,10,.3)',
      box: 'rgba(255,255,255,.55)', boxLine: 'rgba(26,13,10,.3)', pillBg: 'rgba(193,18,31,.12)', pill: '#9b0d18',
      num: ['#f0424b', '#c1121f', '#8a0a14'], dark: false, deco: 'samurai'
    }
  },
  olympus: {
    name: 'Olimpo',
    font: { family: 'Marcellus', css: 'Marcellus', num: 400, title: 400 },
    bg: ['#f2eadc', '#e8dac2'], card: '#fffdf8', a1: '#c9a23f', a2: '#b8862b', a3: '#8c6a1c',
    ink: '#2b2214', muted: '#7d6b4f', line: 'rgba(201,162,63,.4)',
    fx: { n: 22, colors: ['#e8c766', '#fff2c2', '#c9a23f'] },
    stub: {
      paper: ['#fefcf8', '#f0e8da'], panel: 'rgba(201,162,63,.07)', ink: '#2b2214', text: '#3d3220', label: '#9a7a2e',
      muted: '#7d6b4f', rule: 'rgba(154,122,46,.45)', dash: '#b8902f', accent: '#a8842c', accent2: '#2b2214',
      ok: '#2f7a3e', due: '#a4471f', stamp: '#9a7424', micro: 'rgba(154,122,46,.42)',
      box: 'rgba(255,255,255,.72)', boxLine: 'rgba(154,122,46,.5)', pillBg: 'rgba(201,162,63,.17)', pill: '#8c6a1c',
      num: ['#7a5a14', '#c9a23f', '#f7e3a1', '#d4a437', '#8c6a1c'], glow: ['rgba(110,81,18,.32)'], emboss: true, dark: false, deco: 'olympus'
    }
  }
};

export const THEME_IDS = Object.keys(THEMES);
const DEFAULT = 'neon';

export function palette(id) { return THEMES[id] || THEMES[DEFAULT]; }
export const themeId = (id) => (THEMES[id] ? id : DEFAULT);

/* ---------- tipografía del tema (Google Fonts, solo la del tema activo) ---------- */

const fontJobs = {};
function loadThemeFont(id) {
  const f = palette(id).font;
  if (fontJobs[f.family]) return fontJobs[f.family];
  fontJobs[f.family] = new Promise((resolve) => {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = `https://fonts.googleapis.com/css2?family=${f.css.replace(/ /g, '+')}&display=swap`;
    l.onload = () => resolve(true);
    l.onerror = () => resolve(false);
    document.head.appendChild(l);
  });
  return fontJobs[f.family];
}

/** Espera la tipografía del tema (para el canvas). Nunca falla: tras `timeout` se dibuja con Inter. */
export function themeFontReady(id, timeout = 3500) {
  const f = palette(id).font;
  const job = loadThemeFont(id).then((ok) => {
    if (!ok || !document.fonts || !document.fonts.load) return;
    return Promise.all([f.canvasNum || f.num, f.title].map((w) => document.fonts.load(`${w} 80px "${f.family}"`, '0123456789ABCÑ')));
  });
  return Promise.race([job, new Promise((r) => setTimeout(r, timeout))]).catch(() => {});
}

/* ---------- partículas del fondo (confeti, brasas, estrellas…): solo CSS animado ---------- */

function decorate(id) {
  const box = document.getElementById('fx');
  if (!box || box.dataset.theme === id) return;
  box.dataset.theme = id;
  box.textContent = '';
  // sin partículas con movimiento reducido ni con varias boletas (?b=: página sin animaciones continuas)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.mode === 'multi') return;
  const { n, colors } = palette(id).fx;
  const frag = document.createDocumentFragment();
  const r = Math.random;
  for (let i = 0; i < n; i++) {
    const el = document.createElement('i'), st = el.style;
    const d = 5 + r() * 9;
    st.setProperty('--x', (r() * 100).toFixed(2) + '%');
    st.setProperty('--y', (r() * 100).toFixed(2) + '%');
    st.setProperty('--s', r().toFixed(3));
    st.setProperty('--d', d.toFixed(2) + 's');
    st.setProperty('--dl', (-r() * d).toFixed(2) + 's');
    st.setProperty('--dx', ((r() - 0.5) * 30).toFixed(1) + 'vw');
    st.setProperty('--rot', Math.round(r() * 360) + 'deg');
    st.setProperty('--c', colors[i % colors.length]);
    frag.appendChild(el);
  }
  box.appendChild(frag);
}

export function applyTheme(raw) {
  const id = themeId(raw), t = palette(id), r = document.documentElement, s = r.style;
  r.setAttribute('data-theme', id);
  s.setProperty('--bg1', t.bg[0]); s.setProperty('--bg2', t.bg[1]);
  s.setProperty('--card', t.card); s.setProperty('--a1', t.a1); s.setProperty('--a2', t.a2); s.setProperty('--a3', t.a3);
  s.setProperty('--ink', t.ink); s.setProperty('--muted', t.muted); s.setProperty('--line', t.line);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = t.bg[0];
  loadThemeFont(id);
  decorate(id);
  const client = (window.__bdg && window.__bdg.client) || '';
  try { localStorage.setItem('bdg.theme' + (client ? '.' + client : ''), id); } catch { /* sin almacenamiento */ }
}
