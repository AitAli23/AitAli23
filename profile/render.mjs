// Draws every profile card twice (light + dark) into profile/cards/ and writes README.md.
// Everything is squares, like the GitHub contribution graph. Cards animate with CSS keyframes only.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as icons from 'simple-icons';
import subsetFont from 'subset-font';
import { buildAvatar as codexAvatar } from './avatar.mjs';
import { buildAvatar as claudeAvatar } from './avatar-claude.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const cardsDir = join(here, 'cards');
const config = JSON.parse(await readFile(join(here, 'config.json'), 'utf8'));

// ---------------------------------------------------------------- data

const dataPath = join(here, 'data', 'github.json');
const real = existsSync(dataPath) ? JSON.parse(await readFile(dataPath, 'utf8')) : null;
const sample = !real;
const data = real ?? sampleData();

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function sampleData() {
  const rand = rng(42);
  const days = [];
  const end = new Date();
  for (let i = 364; i >= 0; i--) {
    const d = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate() - i));
    const r = rand();
    days.push({ date: d.toISOString().slice(0, 10), count: r < 0.45 ? 0 : Math.floor(r * r * 14) });
  }
  return {
    stats: { commits: 412, pullRequests: 23, issues: 9, stars: 14, repos: 8, followers: 6 },
    languages: {
      TypeScript: { size: 420000 }, 'C#': { size: 260000 }, Python: { size: 210000 },
      JavaScript: { size: 60000 }, CSS: { size: 40000 }, HTML: { size: 20000 },
    },
    calendar: { total: days.reduce((n, d) => n + d.count, 0), days },
  };
}

// ---------------------------------------------------------------- themes

const THEMES = {
  light: {
    bg: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', muted: '#7A5E5A',
    sq: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'],
    // 7 avatar shades from empty to full (darkest features = strongest red).
    face: ['#F1E2DD', '#F7C6BF', '#F3A79E', '#F08A80', '#E1141A', '#B80F14', '#9A0B10'],
    glow: '#FFFFFF',
  },
  dark: {
    bg: '#140A0B', border: '#2E1A1C', text: '#FBF3EC', muted: '#A98F8B',
    sq: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'],
    face: ['#24100F', '#3A0E10', '#5A0D12', '#9A1218', '#C7151B', '#E1141A', '#FF5A5E'],
    glow: '#FFD9D6',
  },
};
const accent = (t) => t.sq[3];

// ---------------------------------------------------------------- svg helpers

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r2 = (n) => Math.round(n * 100) / 100;
const delay = (s) => `animation-delay:${r2(s)}s`;
const CHAR_W = 0.6; // JetBrains Mono advance width per font-size unit

function text(x, y, str, { size = 16, fill, weight = 400, anchor = 'start', cls = '', style = '', opacity } = {}) {
  return `<text x="${r2(x)}" y="${r2(y)}" font-size="${size}"${weight !== 400 ? ` font-weight="${weight}"` : ''}${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''} fill="${fill}"${cls ? ` class="${cls}"` : ''}${style ? ` style="${style}"` : ''}${opacity != null ? ` opacity="${opacity}"` : ''}>${esc(str)}</text>`;
}

function sq(x, y, s, fill, { rx = Math.max(1.5, s * 0.2), cls = '', style = '' } = {}) {
  return `<rect x="${r2(x)}" y="${r2(y)}" width="${r2(s)}" height="${r2(s)}" rx="${r2(rx)}" fill="${fill}"${cls ? ` class="${cls}"` : ''}${style ? ` style="${style}"` : ''}/>`;
}

function wrap(str, max) {
  const lines = [];
  let line = '';
  for (const word of str.split(/\s+/)) {
    if ((line + ' ' + word).trim().length > max) { lines.push(line); line = word; } else line = (line + ' ' + word).trim();
  }
  if (line) lines.push(line);
  return lines;
}

// Line icons for tools simple-icons doesn't have (24x24, stroked).
const LINE_ICONS = {
  'C#': 'M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5z M13.2 9.4a3.3 3.3 0 1 0 0 5.2 M15.5 10.2h4 M15.5 13.8h4 M16.6 9v6 M18.4 9v6',
  'SQL Server': 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6 M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  LinkedIn: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M8 10.5V17 M8 7v.5 M12 17v-6.5 M12 13.2a2.6 2.6 0 0 1 5.2 0V17',
  default: 'M5 5h14v14H5z',
};
const REPO_ICON = 'M4 4.5A2.5 2.5 0 0 1 6.5 2H20v16H6.5A2.5 2.5 0 0 0 4 20.5z M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5 M8 6h8';

function icon(slug, label, x, y, size, color) {
  const si = slug && icons[`si${slug[0].toUpperCase()}${slug.slice(1)}`];
  const s = size / 24;
  if (si) return `<path transform="translate(${r2(x)} ${r2(y)}) scale(${r2(s)})" fill="${color}" d="${si.path}"/>`;
  const d = LINE_ICONS[label] ?? LINE_ICONS.default;
  return `<path transform="translate(${r2(x)} ${r2(y)}) scale(${r2(s)})" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;
}

// ---------------------------------------------------------------- fonts

const FONTS = {
  400: await readFile(join(here, 'fonts', 'JetBrainsMono-Regular.ttf')),
  700: await readFile(join(here, 'fonts', 'JetBrainsMono-Bold.ttf')),
};

function decode(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}

async function fontFaces(body) {
  const chars = { 400: new Set(), 700: new Set() };
  for (const m of body.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)) {
    const w = /font-weight="700"/.test(m[1]) ? 700 : 400;
    for (const c of decode(m[2])) chars[w].add(c);
  }
  let css = '';
  for (const w of [400, 700]) {
    if (!chars[w].size) continue;
    const sub = await subsetFont(FONTS[w], [...chars[w]].join(''), { targetFormat: 'woff2' });
    css += `@font-face{font-family:'JBM';font-weight:${w};src:url(data:font/woff2;base64,${sub.toString('base64')}) format('woff2');}`;
  }
  return css;
}

// ---------------------------------------------------------------- card shell

// One set of keyframes for every card. Percentages are of the card's loop.
// Resting (non-animated) state is always the finished card.
const KEYFRAMES = `
@keyframes pop{0%{opacity:0;transform:scale(.2)}4%{opacity:1;transform:scale(1.15)}6%{transform:scale(1)}86%{opacity:1;transform:scale(1)}92%,100%{opacity:0;transform:scale(.2)}}
@keyframes fade{0%{opacity:0}5%{opacity:1}86%{opacity:1}92%,100%{opacity:0}}
@keyframes rise{0%{opacity:0;transform:translateY(8px)}5%{opacity:1;transform:translateY(0)}86%{opacity:1;transform:translateY(0)}92%,100%{opacity:0;transform:translateY(0)}}
@keyframes drop{0%{opacity:0;transform:translateY(-46px)}5%{opacity:1;transform:translateY(2px)}6.5%{transform:translateY(0)}86%{opacity:1;transform:translateY(0)}92%,100%{opacity:0;transform:translateY(0)}}
@keyframes flip{0%{opacity:0;transform:scaleX(0)}5%{opacity:1;transform:scaleX(1)}86%{opacity:1;transform:scaleX(1)}92%,100%{opacity:0;transform:scaleX(0)}}
@keyframes noise{0%{opacity:1}4%,86%{opacity:0}92%,100%{opacity:1}}
@keyframes draw{0%{stroke-dashoffset:1}10%,86%{stroke-dashoffset:0}92%,100%{stroke-dashoffset:1}}
@keyframes sweep{0%{transform:translateX(-260px);opacity:0}2%{opacity:.9}14%{transform:translateX(900px);opacity:.9}15%,100%{transform:translateX(900px);opacity:0}}
@keyframes blink{0%,49%{opacity:1}50%,100%{opacity:0}}
@keyframes pulse{0%,100%{opacity:0}50%{opacity:.9}}
@keyframes wave{0%,100%{opacity:0}50%{opacity:.8}}
@keyframes scan{0%{transform:translateY(-70px);opacity:0}3%{opacity:.55}22%{transform:translateY(380px);opacity:.55}23%,100%{transform:translateY(380px);opacity:0}}
@keyframes lit{0%{opacity:0}2%{opacity:1}86%{opacity:1}92%,100%{opacity:0}}`;

async function card({ w, h, theme, body, loop = 12, label, title, usesSample = false }) {
  const t = THEMES[theme];
  const sampleTag = usesSample && sample
    ? `<g>${sq(w - 128, 18, 9, accent(t), { rx: 2 })}${text(w - 114, 26.5, 'Sample data', { size: 11, fill: t.muted })}</g>`
    : '';
  const inner = `${body}${sampleTag}`;
  const css = `${await fontFaces(inner)}
svg{font-family:'JBM',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.a{animation-duration:${loop}s;animation-iteration-count:infinite;animation-fill-mode:both;animation-timing-function:cubic-bezier(.2,.7,.3,1);transform-box:fill-box;transform-origin:center}
.pop{animation-name:pop}.fade{animation-name:fade}.rise{animation-name:rise}.drop{animation-name:drop;transform-origin:bottom}.flip{animation-name:flip}
.noise{opacity:0;animation-name:noise;animation-timing-function:linear}.draw{animation-name:draw;stroke-dasharray:1;animation-timing-function:ease-in-out}
.blink{animation:blink 1.1s steps(1) infinite}.pulse{opacity:0;animation:pulse 1.8s ease-in-out infinite}.wave{opacity:0;animation:wave 2.6s ease-in-out infinite}
.scan{opacity:0;animation-name:scan;animation-timing-function:ease-in-out}
.sweep{opacity:0;animation-name:sweep;animation-timing-function:ease-in-out}.lit{animation-name:lit;animation-timing-function:linear}
${KEYFRAMES}
@media (prefers-reduced-motion:reduce){.a,.blink,.pulse,.wave{animation:none!important}}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">
<title>${esc(title ?? label)}</title>
<style>${css}</style>
<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="12" fill="${t.bg}" stroke="${t.border}"/>
${inner}
</svg>
`;
}

// Decorative loops on top of the build animation (hidden when motion is reduced).
const cursor = (x, y, h, fill) => `<rect x="${r2(x)}" y="${r2(y)}" width="${r2(h * 0.55)}" height="${r2(h)}" rx="1" fill="${fill}" class="blink"/>`;
const glow = (x, y, s, fill, d, cls = 'wave', rx = 2) => `<rect x="${r2(x)}" y="${r2(y)}" width="${r2(s)}" height="${r2(s)}" rx="${rx}" fill="${fill}" class="${cls}" style="${delay(d)}"/>`;
function cardTitle(t, x, y, str, d = 0) {
  return `${sq(x, y - 11, 12, accent(t), { rx: 2.5, cls: 'a pop', style: delay(d) })}${text(x + 22, y, str, { size: 15, weight: 700, fill: t.text, cls: 'a fade', style: delay(d + 0.1) })}`;
}

// ---------------------------------------------------------------- 5x7 pixel font

const GLYPHS = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
};

// ---------------------------------------------------------------- avatar

// The photo never leaves this computer: when it is present we redraw the grid and save it to
// avatar-grid.json (just numbers 0-6). GitHub Actions, which has no photo, reads that file.
const gridPath = join(here, 'avatar-grid.json');
async function avatarLevels() {
  const photo = join(here, config.photo ?? 'avatar.jpg');
  if (!existsSync(photo)) {
    if (!existsSync(gridPath)) throw new Error('No photo and no profile/avatar-grid.json: add your photo locally and run render once.');
    return JSON.parse(await readFile(gridPath, 'utf8')).levels;
  }
  const levels = await levelsFromPhoto(photo);
  await writeFile(gridPath, `{"size":${levels.length},"levels":[\n${levels.map((r) => `  [${r.join(',')}]`).join(',\n')}\n]}\n`);
  return levels;
}
async function levelsFromPhoto(photo) {
  const engine = config.avatarEngine ?? 'blend';
  const crop = config.avatarCrop ?? { left: 950, top: 763, width: 1560, height: 1560 };
  if (engine === 'claude') return (await claudeAvatar(photo, { crop })).levels;
  const codex = (await codexAvatar(photo, { crop })).levels;
  if (engine === 'codex') return codex;
  // blend: Codex keeps the features crisp, Claude adds shading. Weighted 2:1.
  const claude = (await claudeAvatar(photo, { crop })).levels;
  return codex.map((row, y) => row.map((a, x) => {
    const b = claude[y][x];
    if (!a) return 0;
    return Math.max(1, Math.min(6, Math.round((2 * a + (b || a)) / 3)));
  }));
}
const AVATAR = await avatarLevels();

// ---------------------------------------------------------------- cards

async function header(theme) {
  const t = THEMES[theme];
  const W = 1280, H = 420;
  let body = '';

  // Face: 40x40 squares. Dark mode flips the shades so the face still reads as a face.
  const n = AVATAR.length, pitch = 9, cell = 7.4, ox = 40, oy = (H - n * pitch) / 2;
  const rand = rng(7);
  const cx = n / 2, cy = n / 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const lvl = AVATAR[y][x];
      const shade = lvl === 0 ? 0 : theme === 'light' ? lvl : 7 - lvl;
      const d = 0.15 + Math.hypot(x - cx, y - cy) * 0.055 + rand() * 0.25;
      body += sq(ox + x * pitch, oy + y * pitch, cell, t.face[shade], { rx: 1.6, cls: lvl ? 'a pop' : '', style: lvl ? delay(d) : '' });
    }
  }

  // A soft scan line passes over the face after it has built.
  body += `<defs><clipPath id="face"><rect x="${ox}" y="${oy}" width="${n * pitch}" height="${n * pitch}"/></clipPath><linearGradient id="sc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.glow}" stop-opacity="0"/><stop offset=".5" stop-color="${t.glow}" stop-opacity=".6"/><stop offset="1" stop-color="${t.glow}" stop-opacity="0"/></linearGradient></defs>`;
  body += `<g clip-path="url(#face)"><rect x="${ox}" y="${oy}" width="${n * pitch}" height="60" fill="url(#sc)" class="a scan" style="${delay(4.2)};transform-box:view-box;transform-origin:0 0"/></g>`;

  // Name: 5x7 letters on a grid that starts as a random contribution graph.
  const name = config.headerName.toUpperCase().slice(0, 8);
  const cols = Math.max(53, name.length * 6 + 5), rows = 11;
  const gp = 14.4, gc = 11.6, gx = 456 + (790 - cols * gp) / 2, gy = 46;
  const startCol = Math.floor((cols - (name.length * 6 - 1)) / 2);
  const on = new Set();
  [...name].forEach((ch, i) => (GLYPHS[ch] ?? GLYPHS[' ']).forEach((row, ry) => [...row].forEach((c, rx) => {
    if (c === '#') on.add(`${startCol + i * 6 + rx},${2 + ry}`);
  })));
  const nameRects = [];
  for (let x = 0; x < cols; x++) {
    const colTime = 1.2 + (x / cols) * 1.8;
    for (let y = 0; y < rows; y++) {
      const px = gx + x * gp, py = gy + y * gp;
      body += sq(px, py, gc, t.sq[0], { rx: 2 });
      const r = rand();
      if (r > 0.42 && !on.has(`${x},${y}`)) {
        body += sq(px, py, gc, t.sq[1 + Math.floor(rand() * 3)], { rx: 2, cls: 'a noise', style: delay(colTime + rand() * 0.15) });
      }
      if (on.has(`${x},${y}`)) {
        // Name squares first show as random noise, then light up in the accent.
        body += sq(px, py, gc, t.sq[1 + Math.floor(rand() * 2)], { rx: 2, cls: 'a noise', style: delay(colTime) });
        const fill = theme === 'light' ? t.sq[3] : t.sq[4];
        body += sq(px, py, gc, fill, { rx: 2, cls: 'a pop', style: delay(colTime + 0.05 + rand() * 0.08) });
        nameRects.push(`<rect x="${r2(px)}" y="${r2(py)}" width="${gc}" height="${gc}" rx="2"/>`);
      }
    }
  }
  // Soft light sweeping across the lit squares.
  body += `<defs><clipPath id="nm">${nameRects.join('')}</clipPath><linearGradient id="sw" x1="0" x2="1"><stop offset="0" stop-color="${t.glow}" stop-opacity="0"/><stop offset=".5" stop-color="${t.glow}" stop-opacity=".75"/><stop offset="1" stop-color="${t.glow}" stop-opacity="0"/></linearGradient></defs>`;
  body += `<g clip-path="url(#nm)"><rect x="${r2(gx - 60)}" y="${gy}" width="200" height="${rows * gp}" fill="url(#sw)" class="a sweep" style="${delay(3.3)};transform-box:view-box;transform-origin:0 0"/></g>`;

  const tx = gx;
  body += `<g class="a rise" style="${delay(2.9)}">${text(tx, 262, `> ${config.fullName}`, { size: 17, fill: t.muted })}${cursor(tx + (config.fullName.length + 2) * 17 * CHAR_W + 4, 248, 17, accent(t))}</g>`;
  body += text(tx, 300, config.role, { size: 21, weight: 700, fill: t.text, cls: 'a rise', style: delay(3.1) });
  body += `<g class="a rise" style="${delay(3.3)}">${icon(null, 'pin', tx, 322, 18, accent(t)).replace(LINE_ICONS.default, 'M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z')}${text(tx + 26, 337, config.location, { size: 17, fill: t.muted })}</g>`;
  body += `<g class="a rise" style="${delay(3.5)}">${icon('github', 'GitHub', tx, 354, 17, t.muted)}${text(tx + 26, 368, `@${config.username}`, { size: 16, fill: t.muted })}</g>`;
  return card({ w: W, h: H, theme, body, loop: 13, label: `${config.fullName}: ${config.role}, ${config.location}. Pixel portrait made of contribution squares.` });
}

async function about(theme) {
  const t = THEMES[theme];
  const W = 1280, rowH = 50, top = 92, items = config.about;
  const H = top + items.length * rowH + 20;
  let body = '';
  // Window bar
  [t.sq[4], t.sq[3], t.sq[2]].forEach((c, i) => { body += sq(28 + i * 20, 22, 11, c, { rx: 2.5 }); });
  const prompt = `~/${config.username} $ git log --graph --oneline`;
  body += text(100, 32, prompt, { size: 14, fill: t.muted, cls: 'a fade', style: delay(0.1) });
  body += cursor(100 + prompt.length * 14 * CHAR_W + 6, 21, 14, accent(t));
  body += `<line x1="0" y1="52" x2="${W}" y2="52" stroke="${t.border}"/>`;
  const gx = 52;
  const y0 = top, y1 = top + (items.length - 1) * rowH;
  body += `<line x1="${gx}" y1="${y0}" x2="${gx}" y2="${y1 + 28}" stroke="${accent(t)}" stroke-width="3" stroke-linecap="round" pathLength="1" class="a draw" style="${delay(0.4)};animation-duration:13s"/>`;
  items.forEach((item, i) => {
    const y = top + i * rowH, d = 0.5 + i * 0.45;
    const hash = createHash('sha1').update(item.message).digest('hex').slice(0, 7);
    body += sq(gx - 8, y - 8, 16, i === 0 ? accent(t) : t.sq[2], { rx: 3, cls: 'a pop', style: delay(d) });
    if (i === 0) body += `<rect x="${gx - 12}" y="${y - 12}" width="24" height="24" rx="5" fill="none" stroke="${accent(t)}" stroke-width="2" class="pulse"/>`;
    let x = 84;
    const g = [];
    g.push(text(x, y + 5.5, hash, { size: 17, fill: t.sq[theme === 'light' ? 4 : 4], weight: 700 }));
    x += 8 * 17 * CHAR_W + 10;
    if (i === 0) {
      g.push(text(x, y + 5.5, '(HEAD -> main)', { size: 17, fill: accent(t), weight: 700 }));
      x += 15 * 17 * CHAR_W + 10;
    }
    g.push(text(x, y + 5.5, item.message, { size: 17, fill: t.text }));
    g.push(text(W - 40, y + 5.5, item.date, { size: 15, fill: t.muted, anchor: 'end' }));
    body += `<g class="a rise" style="${delay(d + 0.1)}">${g.join('')}</g>`;
  });
  return card({ w: W, h: H, theme, body, loop: 13, label: `About: ${items.map((i) => `${i.message} (${i.date})`).join('; ')}` });
}

async function stack(theme) {
  const t = THEMES[theme];
  const W = 1280, per = 8, gap = 16, pad = 40;
  const tw = (W - pad * 2 - gap * (per - 1)) / per, th = 112;
  const rows = Math.ceil(config.stack.length / per);
  const H = 70 + rows * th + (rows - 1) * gap + 34;
  let body = cardTitle(t, pad, 44, 'stack');
  config.stack.forEach((tool, i) => {
    const x = pad + (i % per) * (tw + gap), y = 70 + Math.floor(i / per) * (th + gap);
    const d = 0.3 + i * 0.12;
    body += `<g class="a flip" style="${delay(d)}">`;
    body += `<rect x="${r2(x)}" y="${y}" width="${r2(tw)}" height="${th}" rx="8" fill="${t.sq[0]}" stroke="${t.border}"/>`;
    body += icon(tool.icon, tool.name, x + tw / 2 - 18, y + 20, 36, theme === 'light' ? t.text : t.text);
    body += text(x + tw / 2, y + 88, tool.name, { size: 14, fill: t.muted, anchor: 'middle' });
    // corner square, like a lit contribution cell
    body += sq(x + tw - 18, y + 8, 9, accent(t), { rx: 2 });
    body += glow(x + tw - 18, y + 8, 9, t.glow, (i * 0.37) % 2.6);
    body += '</g>';
  });
  return card({ w: W, h: H, theme, body, loop: 12, label: `Stack: ${config.stack.map((s) => s.name).join(', ')}` });
}

async function stats(theme) {
  const t = THEMES[theme];
  const W = 630, H = 380;
  const items = [
    ['commits', data.stats.commits], ['PRs', data.stats.pullRequests], ['issues', data.stats.issues],
    ['stars', data.stats.stars], ['repos', data.stats.repos],
  ];
  const max = Math.max(9, ...items.map((i) => i[1]));
  const levels = 10, colW = 84, gap = 24, x0 = (W - (items.length * colW + (items.length - 1) * gap)) / 2;
  const base = 322, bh = 14, bp = 18;
  let body = cardTitle(t, 32, 44, 'stats');
  items.forEach(([label, v], i) => {
    const x = x0 + i * (colW + gap);
    const blocks = v > 0 ? Math.max(1, Math.round((levels * Math.log(v + 1)) / Math.log(max + 1))) : 0;
    for (let b = 0; b < Math.max(blocks, 1); b++) {
      const y = base - (b + 1) * bp;
      const fill = blocks === 0 ? t.sq[0] : t.sq[Math.min(4, 1 + Math.floor((b / levels) * 4))];
      const d = 0.3 + i * 0.25 + b * 0.09;
      for (let k = 0; k < 4; k++) body += sq(x + k * 21.5, y, 19, fill, { rx: 3, cls: blocks ? 'a drop' : '', style: blocks ? delay(d + k * 0.02) : '' });
    }
    const top = base - Math.max(blocks, 1) * bp - 14;
    body += text(x + colW / 2 - 1, top, v.toLocaleString('en-US'), { size: 20, weight: 700, fill: t.text, anchor: 'middle', cls: 'a rise', style: delay(0.5 + i * 0.25 + blocks * 0.09) });
    body += text(x + colW / 2 - 1, base + 26, label, { size: 14, fill: t.muted, anchor: 'middle' });
  });
  body += `<line x1="28" y1="${base + 4}" x2="${W - 28}" y2="${base + 4}" stroke="${t.border}"/>`;
  return card({ w: W, h: H, theme, body, loop: 12, usesSample: true, label: `GitHub stats: ${items.map(([l, v]) => `${v} ${l}`).join(', ')}` });
}

function languageShares() {
  const ignore = new Set((config.ignoreLanguages ?? ['Dockerfile', 'Shell', 'PowerShell', 'Batchfile', 'Makefile']).map((l) => l.toLowerCase()));
  const entries = Object.entries(data.languages).filter(([name]) => !ignore.has(name.toLowerCase())).map(([name, v]) => [name, v.size]).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((n, e) => n + e[1], 0) || 1;
  const top = entries.slice(0, 5);
  const rest = entries.slice(5).reduce((n, e) => n + e[1], 0);
  if (rest > 0) top.push(['Other', rest]);
  // Largest remainder so the squares add up to exactly 100.
  const raw = top.map(([n, s]) => [n, (s / total) * 100]);
  const out = raw.map(([n, p]) => [n, Math.floor(p), p - Math.floor(p)]);
  let left = 100 - out.reduce((n, e) => n + e[1], 0);
  [...out].sort((a, b) => b[2] - a[2]).forEach((e) => { if (left > 0) { e[1]++; left--; } });
  return out.filter((e) => e[1] > 0).map(([n, p]) => ({ name: n, pct: p }));
}

async function languages(theme) {
  const t = THEMES[theme];
  const W = 630, H = 380;
  const shades = theme === 'light'
    ? ['#9A0B10', '#E1141A', '#F08A80', '#F7C6BF', '#7A5E5A', '#D9BFB8']
    : ['#FF5A5E', '#E1141A', '#9A1218', '#5A0D12', '#A98F8B', '#4A3133'];
  const langs = languageShares();
  let body = cardTitle(t, 32, 44, 'languages');
  const p = 25, s = 21, gx = 36, gy = 78;
  let idx = 0;
  const cells = [];
  langs.forEach((l, li) => { for (let k = 0; k < l.pct; k++) cells.push(li); });
  for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) {
    const li = cells[idx];
    body += sq(gx + x * p, gy + y * p, s, t.sq[0], { rx: 3.5 });
    if (li != null) body += sq(gx + x * p, gy + y * p, s, shades[li], { rx: 3.5, cls: 'a pop', style: delay(0.3 + idx * 0.028) });
    idx++;
  }
  langs.forEach((l, i) => {
    const y = 96 + i * 42, x = 330;
    body += `<g class="a rise" style="${delay(0.5 + i * 0.3)}">${sq(x, y - 13, 16, shades[i], { rx: 3 })}${text(x + 28, y, l.name, { size: 16, fill: t.text })}${text(W - 36, y, `${l.pct}%`, { size: 16, weight: 700, fill: t.text, anchor: 'end' })}</g>`;
  });
  return card({ w: W, h: H, theme, body, loop: 12, usesSample: true, label: `Languages: ${langs.map((l) => `${l.name} ${l.pct}%`).join(', ')}` });
}

function streaks(days) {
  let longest = { len: 0, start: null, end: null }, run = { len: 0, start: null };
  days.forEach((d, i) => {
    if (d.count > 0) {
      if (!run.len) run.start = i;
      run.len++;
      if (run.len > longest.len) longest = { len: run.len, start: run.start, end: i };
    } else run = { len: 0, start: null };
  });
  let end = days.length - 1;
  if (days[end]?.count === 0) end--; // today not counted yet
  let start = end;
  while (start >= 0 && days[start].count > 0) start--;
  const current = { len: end - start, start: start + 1, end };
  return { longest, current };
}

const fmt = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

async function streak(theme) {
  const t = THEMES[theme];
  const W = 1280, H = 272;
  // Exactly 53 week columns, ending with the current (partial) week, like GitHub's graph.
  const all = data.calendar.days;
  const lastDow = new Date(`${all.at(-1).date}T00:00:00Z`).getUTCDay();
  const days = all.slice(-(52 * 7 + lastDow + 1));
  const { longest, current } = streaks(days);
  let body = cardTitle(t, 32, 44, 'contributions');
  const p = 15, s = 12, gx = 40, gy = 104;
  const firstDow = new Date(`${days[0].date}T00:00:00Z`).getUTCDay();
  const maxC = Math.max(1, ...days.map((d) => d.count));
  const level = (c) => (c === 0 ? 0 : Math.min(4, 1 + Math.floor((c / maxC) * 3.999)));
  let lastMonth = -1;
  days.forEach((d, i) => {
    const pos = i + firstDow, wk = Math.floor(pos / 7), dow = pos % 7;
    const x = gx + wk * p, y = gy + dow * p;
    const month = new Date(`${d.date}T00:00:00Z`).getUTCMonth();
    // Month label on the first full week of each month, skipping a partial first month.
    if (dow === 0 && month !== lastMonth) {
      if (wk > 0 && wk < 52) body += text(x, gy - 12, new Date(`${d.date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }), { size: 12, fill: t.muted });
      lastMonth = month;
    }
    const lv = level(d.count);
    body += sq(x, y, s, t.sq[0], { rx: 2.5 });
    if (lv) body += sq(x, y, s, t.sq[lv], { rx: 2.5, cls: 'a pop', style: delay(0.2 + wk * 0.03 + dow * 0.01) });
  });
  // Longest streak lights up one day at a time.
  if (longest.len) {
    const step = Math.min(0.12, 3.2 / longest.len);
    for (let i = longest.start; i <= longest.end; i++) {
      const pos = i + firstDow, x = gx + Math.floor(pos / 7) * p, y = gy + (pos % 7) * p;
      body += `<rect x="${x - 1.5}" y="${y - 1.5}" width="${s + 3}" height="${s + 3}" rx="3.5" fill="none" stroke="${theme === 'light' ? t.text : t.glow}" stroke-width="1.6" class="a lit" style="${delay(2.2 + (i - longest.start) * step)}"/>`;
    }
  }
  // Today's square keeps breathing.
  {
    const pos = days.length - 1 + firstDow, x = gx + Math.floor(pos / 7) * p, y = gy + (pos % 7) * p;
    body += `<rect x="${x - 2.5}" y="${y - 2.5}" width="${s + 5}" height="${s + 5}" rx="4" fill="none" stroke="${accent(t)}" stroke-width="1.8" class="pulse"/>`;
  }
  const px = 905;
  const lastActive = [...days].reverse().find((d) => d.count > 0);
  const range = (st) => (st.len ? `${fmt(days[st.start].date)} - ${fmt(days[st.end].date)}` : lastActive ? `last active ${fmt(lastActive.date)}` : 'no contributions yet');
  const blocks = [
    [data.calendar.total.toLocaleString('en-US'), 'contributions in the last year', `${fmt(days[0].date)} - ${fmt(days.at(-1).date)}`],
    [`${current.len} ${current.len === 1 ? 'day' : 'days'}`, 'current streak', range(current)],
    [`${longest.len} ${longest.len === 1 ? 'day' : 'days'}`, 'longest streak', range(longest)],
  ];
  blocks.forEach(([big, label, sub], i) => {
    const y = 88 + i * 64;
    body += `<g class="a rise" style="${delay(1 + i * 0.35)}">${sq(px - 22, y - 16, 10, i === 2 ? accent(t) : t.sq[2], { rx: 2 })}${text(px, y - 4, big, { size: 24, weight: 700, fill: t.text })}${text(px, y + 17, label, { size: 13, fill: t.muted })}${text(px, y + 34, sub, { size: 11, fill: t.muted })}</g>`;
  });
  body += `<line x1="${px - 44}" y1="70" x2="${px - 44}" y2="${H - 30}" stroke="${t.border}"/>`;
  return card({ w: W, h: H, theme, body, loop: 14, usesSample: true, label: `${data.calendar.total} contributions in the last year. Current streak ${current.len} days, longest streak ${longest.len} days.` });
}

async function projectsHeading(theme) {
  const t = THEMES[theme];
  const W = 1280, H = 96;
  let body = cardTitle(t, 32, 44, 'projects');
  body += text(32, 74, `$ ls ~/${config.username.toLowerCase()}/projects`, { size: 14, fill: t.muted, cls: 'a fade', style: delay(0.3) });
  for (let i = 0; i < 40; i++) {
    body += sq(W - 40 - (40 - i) * 15, 40, 11, t.sq[1 + ((i * 7) % 4)], { rx: 2, cls: 'a pop', style: delay(0.2 + i * 0.04) });
    body += glow(W - 40 - (40 - i) * 15, 40, 11, t.glow, i * 0.065);
  }
  return card({ w: W, h: H, theme, body, loop: 12, label: 'Projects' });
}

async function project(theme, p, i) {
  const t = THEMES[theme];
  const W = 630, H = 210;
  let body = '';
  body += `<g class="a fade" style="${delay(0.2)}">${icon(null, 'repo', 30, 28, 20, accent(t)).replace(LINE_ICONS.default, REPO_ICON)}</g>`;
  const name = p.name.length > 30 ? `${p.name.slice(0, 29)}…` : p.name;
  body += text(62, 44, name, { size: 19, weight: 700, fill: t.text, cls: 'a rise', style: delay(0.3) });
  // Real numbers from the fetched data, only for public repos we actually found.
  const repoKey = p.url.match(/github\.com\/[^/]+\/([^/?#]+)/)?.[1]?.toLowerCase();
  const info = repoKey && data.repos?.[repoKey];
  const meta = info ? `★ ${info.stars}  ·  updated ${new Date(info.pushedAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })}` : '';
  body += text(W - 30, 44, meta ? `${meta}  ↗` : '↗', { size: 13, fill: t.muted, anchor: 'end' });
  wrap(p.description, 58).slice(0, 2).forEach((line, k) => {
    body += text(32, 84 + k * 24, line, { size: 15, fill: t.muted, cls: 'a rise', style: delay(0.5 + k * 0.12) });
  });
  // language + tags
  let x = 32;
  const y = 168;
  body += `<g class="a rise" style="${delay(0.9)}"><circle cx="${x + 6}" cy="${y - 5}" r="6" fill="${accent(t)}"/>${text(x + 18, y, p.language, { size: 14, fill: t.text })}</g>`;
  x += 18 + p.language.length * 14 * CHAR_W + 22;
  (p.tags ?? []).forEach((tag, k) => {
    const w = tag.length * 13 * CHAR_W + 18;
    body += `<g class="a pop" style="${delay(1 + k * 0.15)}"><rect x="${r2(x)}" y="${y - 17}" width="${r2(w)}" height="24" rx="5" fill="${t.sq[0]}" stroke="${t.border}"/>${text(x + 9, y, tag, { size: 13, fill: t.muted })}</g>`;
    x += w + 8;
  });
  // squares strip along the bottom edge
  for (let k = 0; k < 20; k++) {
    body += sq(W - 32 - (20 - k) * 12, H - 22, 8, t.sq[1 + ((k + i) % 4)], { rx: 1.6, cls: 'a pop', style: delay(0.2 + k * 0.05) });
    body += glow(W - 32 - (20 - k) * 12, H - 22, 8, t.glow, k * 0.13 + i * 0.4, 'wave', 1.6);
  }
  return card({ w: W, h: H, theme, body, loop: 12, label: `${p.name}: ${p.description} (${p.language})` });
}

async function linkButton(theme, l) {
  const t = THEMES[theme];
  const W = 300, H = 84;
  let body = '';
  const custom = { LinkedIn: LINE_ICONS.LinkedIn };
  body += `<g class="a pop" style="${delay(0.2)}">${custom[l.label] ? icon(null, l.label, 28, 30, 26, t.text) : icon(l.icon, l.label, 28, 30, 26, t.text)}</g>`;
  body += text(72, 50, l.label, { size: 18, weight: 700, fill: t.text, cls: 'a rise', style: delay(0.4) });
  for (let k = 0; k < 6; k++) {
    body += sq(196 + k * 13, 37, 9, t.sq[1 + Math.min(3, k % 4)], { rx: 2, cls: 'a pop', style: delay(0.5 + k * 0.08) });
    body += glow(196 + k * 13, 37, 9, t.glow, k * 0.18);
  }
  return card({ w: W, h: H, theme, body, loop: 10, label: `${l.label}: ${l.url.replace('mailto:', '')}` });
}

async function footer(theme) {
  const t = THEMES[theme];
  const W = 1280, H = 170;
  let body = '';
  const cmd = '$ git push origin main';
  const fs = 18, cw = fs * CHAR_W;
  [...cmd].forEach((c, i) => {
    if (c !== ' ') body += text(40 + i * cw, 52, c, { size: fs, weight: i < 1 ? 700 : 400, fill: i < 1 ? accent(t) : t.text, cls: 'a fade', style: delay(0.2 + i * 0.06) });
  });
  const n = 60, p = 19.5;
  for (let k = 0; k < n; k++) {
    body += sq(40 + k * p, 76, 15, t.sq[0], { rx: 3 });
    body += sq(40 + k * p, 76, 15, t.sq[Math.min(4, 1 + Math.floor((k / n) * 4))], { rx: 3, cls: 'a pop', style: delay(1.8 + k * 0.035) });
  }
  body += `<g class="a rise" style="${delay(4.1)}">${text(40, 134, 'Everything up-to-date', { size: fs, weight: 700, fill: accent(t) })}${cursor(40 + 22 * cw + 6, 119, fs, accent(t))}</g>`;
  body += text(W - 40, 134, `${config.username} · ${new Date().getUTCFullYear()}`, { size: 14, fill: t.muted, anchor: 'end', cls: 'a fade', style: delay(4.3) });
  return card({ w: W, h: H, theme, body, loop: 12, label: 'git push origin main. Everything up-to-date.' });
}

// ---------------------------------------------------------------- write

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const jobs = [
  ['header', header], ['about', about], ['stack', stack], ['stats', stats], ['languages', languages],
  ['streak', streak], ['projects', projectsHeading],
  ...config.projects.map((p, i) => [`project-${slug(p.name)}`, (th) => project(th, p, i)]),
  ...config.links.map((l) => [`link-${slug(l.label)}`, (th) => linkButton(th, l)]),
  ['footer', footer],
];

await rm(cardsDir, { recursive: true, force: true });
await mkdir(cardsDir, { recursive: true });
for (const [name, fn] of jobs) {
  for (const theme of ['light', 'dark']) await writeFile(join(cardsDir, `${name}-${theme}.svg`), await fn(theme));
}

// ---------------------------------------------------------------- README

const pic = (name, alt, width) => `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img src="profile/cards/${name}-light.svg" width="${width}" alt="${esc(alt)}"></picture>`;
const link = (url, inner) => `<a href="${esc(url)}">${inner}</a>`;
const readme = `<!-- Generated by profile/render.mjs. Edit profile/config.json, not this file. -->
<div align="center">

${pic('header', `${config.fullName}, ${config.role}, ${config.location}`, '100%')}

${pic('about', `About ${config.fullName}`, '100%')}

${pic('stack', `Stack: ${config.stack.map((s) => s.name).join(', ')}`, '100%')}

${pic('stats', 'GitHub stats', '49%')} ${pic('languages', 'Most used languages', '49%')}

${pic('streak', 'Contribution graph and streaks', '100%')}

${pic('projects', 'Projects', '100%')}

${config.projects.map((p) => link(p.url, pic(`project-${slug(p.name)}`, `${p.name}: ${p.description}`, '49%'))).join(' ')}

${config.links.map((l) => link(l.url, pic(`link-${slug(l.label)}`, l.label, '23%'))).join(' ')}

${pic('footer', 'git push origin main: Everything up-to-date', '100%')}

</div>
`;
await writeFile(join(root, 'README.md'), readme);
console.log(`render: ${jobs.length * 2} cards written${sample ? ' (sample data)' : ''}.`);
