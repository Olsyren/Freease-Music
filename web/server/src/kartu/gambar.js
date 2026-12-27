// Kartu lagu untuk pratinjau link (WhatsApp, Telegram, dll.): layar pemutar versi mendatar, digambar sebagai SVG
// menurut tema pengirimnya. Warnanya sama dengan client/src/styles/themes.css (dijaga test/kartu.test.js).
import { own } from './huruf.js';
import { SCENES } from './latar.js';

export const W = 1200, H = 630;

const T = (font, bg, text, muted, fill, a, on, more = {}) => ({ font, bg, text, muted, fill, a, on, scale: 1, track: 0, light: false, bar: 7, round: 34, bigPlay: true, ...more });
const sky = (bg, text, muted, fill, a, on, more) => T('Langit', bg, text, muted, fill, a, on, { scale: 1.06, track: -0.03, round: 44, ...more });
/** Kunci = tema, atau tema-suasana untuk Langit. `fill` = [warna, kepekatan]. */
export const THEMES = {
  kaca: T('Kaca', '#07131f', '#f2f9fe', '#a8c0d3', ['#c8e6ff', 0.2], '#9bd8ff', '#04253b', { track: -0.022, bigPlay: false }),
  'langit-pagi': sky('#fbe6d6', '#3a2220', '#75544b', ['#623018', 0.18], '#b0451c', '#ffffff', { light: true }),
  'langit-siang': sky('#cfe8fb', '#0e2a44', '#3e5d79', ['#103c68', 0.2], '#0a63b8', '#ffffff', { light: true }),
  'langit-sore': sky('#1d2340', '#fff6ee', '#dcc6c4', ['#ffe2c8', 0.24], '#ffc27a', '#40200a'),
  'langit-malam': sky('#071026', '#f1f5ff', '#abb9d8', ['#b4ccff', 0.22], '#ffdc8f', '#35260a'),
  galaksi: T('Galaksi', '#04060d', '#eef3fc', '#a2b1cd', ['#96baee', 0.22], '#ffb974', '#351a04', { scale: 0.84, track: -0.035 }),
  nusantara: T('Nusantara', '#180e08', '#f8ecd6', '#cfb592', ['#f3d6a0', 0.22], '#e6b655', '#2a1704', { scale: 1.08, bar: 5, round: 6 }),
  piringan: T('Piringan', '#f0e5cf', '#2c1d14', '#6a5241', ['#3a2416', 0.18], '#b43b16', '#fff6e6', { scale: 1.02, track: -0.01, light: true, bigPlay: false }),
  samudra: T('Samudra', '#03171e', '#ecfbf9', '#a6cccb', ['#a0ece4', 0.22], '#ff9d85', '#3a0f06', { scale: 1.12, track: -0.012, round: 60 }),
  kota: T('Kota', '#0b0818', '#f7f1ff', '#bfb2dc', ['#c8aaff', 0.23], '#ff74b6', '#3a0520', { scale: 1.08, round: 14 }),
  sakura: T('Sakura', '#fbeaec', '#3f1f2c', '#75495a', ['#702840', 0.18], '#b32a5c', '#ffffff', { scale: 0.98, track: -0.02, light: true, round: 34 }),
  rimba: T('Rimba', '#0a1711', '#f1f7ea', '#b6cab3', ['#d2ecc8', 0.22], '#cbe36f', '#1d2a05', { track: -0.012, round: 10 }),
  piksel: T('Piksel', '#12172f', '#fff6ea', '#b9c1ea', ['#8c9ae8', 0.36], '#ffd23f', '#2b1d00', { scale: 1.12, bar: 12, round: 0 }),
  komik: T('Komik', '#ffe885', '#141414', '#4a4230', ['#141414', 0.22], '#c4121c', '#ffffff', { track: -0.02, light: true, bar: 12, round: 6 }),
  hening: T('Hening', '#000000', '#ffffff', '#a9a9a9', ['#ffffff', 0.2], '#ffffff', '#000000', { scale: 1.1, track: -0.028, bar: 3, round: 4, bigPlay: false }),
};

// eslint-disable-next-line no-control-regex
const clean = (s) => String(s || '').replace(/[\u0000-\u001f\u007f\ufffe\uffff]/g, ' ').replace(/[\p{Extended_Pictographic}\ufe0f\u200d]/gu, '').replace(/\s+/g, ' ').trim();
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/** Teks dipecah jadi paling banyak `max` baris selebar `room`; `cut` = ada kata yang terbelah atau sisa yang dipotong. */
export function wrapText(text, room, max, width) {
  const cjk = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/, lines = [''], whole = text.split(' ');
  const words = whole.flatMap((w) => (width(w) <= room ? [w] : [...w].reduce((o, c) => { if (o.length && width(o[o.length - 1] + c) <= room) o[o.length - 1] += c; else o.push(c); return o; }, [])));
  let cut = false;
  for (const w of words) {
    const now = lines[lines.length - 1], next = now + (now && !(cjk.test(now.slice(-1)) && cjk.test(w[0])) ? ' ' : '') + w;
    if (width(next) <= room) lines[lines.length - 1] = next;
    else if (lines.length < max) lines.push(w);
    else { cut = true; break; }
  }
  if (cut) {
    let last = [...lines[max - 1]];
    while (last.length && width(`${last.join('').trimEnd()}…`) > room) last.pop();
    const word = last.join('').trimEnd(), space = word.lastIndexOf(' '); // berhenti di akhir kata bila tidak terlalu pendek
    lines[max - 1] = `${space > word.length * 0.6 ? word.slice(0, space) : word}…`;
  }
  return { lines, cut: cut || whole.some((w) => width(w) > room && !cjk.test(w)) };
}

/** Kurva bagian yang paling sering diputar ulang, 0..100 × 0..1 (sama dengan heatPath di client/src/components/Moment.tsx). */
export function heatLine(heat) {
  const n = heat?.length || 0;
  if (n < 20) return null;
  const skip = Math.ceil(n * 0.04), body = heat.slice(skip), mid = (body.length - 1) / 2, mean = body.reduce((a, b) => a + b, 0) / body.length;
  const slope = body.reduce((a, v, i) => a + (i - mid) * (v - mean), 0) / body.reduce((a, _, i) => a + (i - mid) ** 2, 0);
  const rest = heat.map((v, i) => v - mean - slope * (i - skip - mid)).fill(0, 0, skip);
  rest.fill(rest[skip], 0, skip);
  const lo = Math.min(...rest), span = Math.max(1e-6, Math.max(...rest) - lo);
  const pts = rest.map((v, i) => [(i / (n - 1)) * 100, 1 - ((v - lo) / span) * 0.92]);
  return `M0 1L0 ${pts[0][1].toFixed(3)}${pts.slice(1).map(([x, y], i) => `Q${pts[i][0].toFixed(2)} ${pts[i][1].toFixed(3)} ${((pts[i][0] + x) / 2).toFixed(2)} ${((pts[i][1] + y) / 2).toFixed(3)}`).join('')}L100 ${pts[n - 1][1].toFixed(3)}L100 1Z`;
}

/** Garis angin khas Freease (sama dengan client/src/theme/wind.ts). */
function wind(lines, amp, waves, seed, spread) {
  const a = seed * 40;
  return Array.from({ length: lines }, (_, i) => {
    const t = i / (lines - 1), pts = Array.from({ length: 27 }, (_, k) => {
      const x = k / 26, open = 0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, x * 0.9 + 0.12 + seed * 0.2));
      return [x * W, H * (0.5 + (t - 0.5) * spread) + amp * open * (Math.sin(x * waves * 6.283 + a + t * 1.6) + 0.42 * Math.sin(x * waves * 11.3 + a * 1.7 - t * 2.4))];
    });
    const mid = pts.slice(1, -1).map(([x, y], k) => `Q${x.toFixed(0)} ${y.toFixed(1)} ${((x + pts[k + 2][0]) / 2).toFixed(0)} ${((y + pts[k + 2][1]) / 2).toFixed(1)}`).join('');
    return `<path d="M0 ${pts[0][1].toFixed(1)}${mid}" opacity="${(0.12 + 0.4 * Math.sin((i / lines) * Math.PI)).toFixed(2)}"/>`;
  }).join('');
}
function stars(count, seed, fade) {
  let s = seed, out = '';
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < count; i++) {
    const x = rnd() * W, y = rnd() * H * (fade ? 0.75 : 1), m = rnd() ** 5, r = 0.7 + m * 2.2, warm = rnd(), o = (0.25 + rnd() * 0.6) * (fade ? 1 - y / (H * 0.8) : 1);
    out += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r.toFixed(1)}" fill="${warm > 0.82 ? '#ffd9ae' : warm < 0.2 ? '#a9d4ff' : '#fff'}" opacity="${o.toFixed(2)}"/>`;
    if (m > 0.55) out += `<path d="M${(x - r * 5).toFixed(0)} ${y.toFixed(0)}h${(r * 10).toFixed(0)}M${x.toFixed(0)} ${(y - r * 5).toFixed(0)}v${(r * 10).toFixed(0)}" stroke="#fff" stroke-width=".9" opacity="${(o * 0.5).toFixed(2)}"/>`;
  }
  return out;
}
const linear = (id, stops) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([at, c, o = 1]) => `<stop offset="${at}" stop-color="${c}" stop-opacity="${o}"/>`).join('')}</linearGradient>`;
const radial = (id, c, stops, where = '') => `<radialGradient id="${id}" ${where}>${stops.map(([at, o, k = c]) => `<stop offset="${at}" stop-color="${k}" stop-opacity="${o}"/>`).join('')}</radialGradient>`;

const SKY = {
  pagi: { g: [[0, '#a9cbe6'], [0.32, '#dfd4d6'], [0.62, '#f9d3b8'], [1, '#fdeadb']], orb: [1010, 338, 86, '#fff3df', '#ffe7c4'], cloud: ['#ffffff', 0.85] },
  siang: { g: [[0, '#6fb4ec'], [0.38, '#a5d2f5'], [0.74, '#d8edfc'], [1, '#f1f9ff']], orb: [596, 4, 78, '#fffbe9', '#fffade'], cloud: ['#ffffff', 0.8] },
  sore: { g: [[0, '#16203f'], [0.36, '#35345c'], [0.66, '#7d4b5e'], [0.86, '#cf7350'], [1, '#f0aa66']], orb: [930, 575, 90, '#ffd9a0', '#ffb66e'], cloud: ['#dd8a72', 0.34], stars: 0.35 },
  malam: { g: [[0, '#040a1b'], [0.52, '#0a1836'], [1, '#17305a']], cloud: ['#44619a', 0.26], stars: 1 },
};
const CLOUD = 'M92 176c-46 0-80-22-80-52s30-50 68-50c8-38 46-62 92-58C206-8 268-4 296 30c34-18 84-10 104 22 46-12 96 8 104 44 50-2 104 14 104 42 0 26-40 38-92 38Z';
const KAWUNG = `<path d="M48 48C30 42 18 30 12 12c18 6 30 18 36 36Zm0 0c18-6 30-18 36-36-18 6-30 18-36 36Zm0 0c-18 6-30 18-36 36 18-6 30-18 36-36Zm0 0c18 6 30 18 36 36-18-6-30-18-36-36Z"/><path d="M42 42 24 24M54 42 72 24M42 54 24 72M54 54 72 72" stroke-width=".7"/><circle cx="48" cy="48" r="2.4" fill="#e6b655" stroke="none"/><path d="M0-5 5 0 0 5-5 0ZM96-5l5 5-5 5-5-5ZM0 91l5 5-5 5-5-5ZM96 91l5 5-5 5-5-5ZM48-4l4 4-4 4-4-4ZM48 92l4 4-4 4-4-4ZM0 44l4 4-4 4-4-4ZM96 44l4 4-4 4-4-4Z" stroke-width=".8"/>`;

/** Latar tema: { defs, art }. `glow(kepekatan, warna)` = cahaya sampul yang diwarnai tema, supaya tulisan terbaca di sampul apa pun. */
function backdrop(key, t, glow) {
  if (key === 'kaca') return { defs: linear('es', [[0, '#07131f', 0.3], [0.5, '#07131f', 0.52], [1, '#07131f', 0.88]]), art: `${glow(0.85, '#5f9ac6')}<rect width="${W}" height="${H}" fill="url(#es)"/><g fill="none" stroke="#bfe6ff" stroke-width="1.6" opacity=".55">${wind(12, 62, 0.8, 0.37, 0.7)}</g>` };
  if (key.startsWith('langit')) {
    const s = SKY[key.slice(7)], [cc, co] = s.cloud, cloud = (x, y, k) => `<path transform="translate(${x} ${y}) scale(${k})" fill="url(#awan)" d="${CLOUD}"/>`;
    const orb = s.orb ? `<circle cx="${s.orb[0]}" cy="${s.orb[1]}" r="${s.orb[2] * 3}" fill="url(#cahaya)"/><circle cx="${s.orb[0]}" cy="${s.orb[1]}" r="${s.orb[2]}" fill="${s.orb[3]}"/>` : '<path transform="rotate(-14 592 52)" d="M592 18a34 34 0 1 0 31 47a27.500 27.500 0 0 1-31-47Z" fill="#fdf0cd"/>';
    return {
      defs: linear('langit', s.g) + linear('awan', [[0.2, cc, co], [1, cc, 0]]) + (s.orb ? radial('cahaya', s.orb[4], [[0.3, 0.75], [1, 0]]) : ''),
      art: `<rect width="${W}" height="${H}" fill="url(#langit)"/>${s.stars ? `<g opacity="${s.stars}">${stars(210, 91, true)}</g>` : ''}${t.light ? glow(0.24, s.g[1][1]) : glow(0.36, s.g[1][1] === '#35345c' ? '#7a6d9c' : '#5570a8')}${orb}${cloud(-150, 40, 1.15)}${cloud(650, 330, 1.25)}${cloud(120, 470, 1.4)}`,
    };
  }
  if (key === 'galaksi') return {
    defs: radial('n1', '#ee9248', [[0, 0.5], [0.46, 0.26, '#b04e2c'], [1, 0, '#b04e2c']]) + radial('n2', '#348e9e', [[0, 0.5], [0.5, 0.3, '#18466a'], [1, 0, '#18466a']]),
    art: `${glow(0.3, '#6d86ad')}<ellipse cx="1080" cy="60" rx="620" ry="400" fill="url(#n1)"/><ellipse cx="120" cy="600" rx="680" ry="420" fill="url(#n2)"/>${stars(330, 7, false)}`,
  };
  if (key === 'nusantara') return {
    defs: `<pattern id="batik" width="96" height="96" patternUnits="userSpaceOnUse" x="12" y="3"><g fill="none" stroke="#e6b655" stroke-width="1.1">${KAWUNG}</g></pattern><linearGradient id="pudar" x1="1" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".95" stop-color="#fff" stop-opacity=".12"/></linearGradient><mask id="tipis"><rect width="${W}" height="${H}" fill="url(#pudar)"/></mask>${radial('soga', '#965422', [[0, 0.55], [1, 0]])}`,
    art: `${glow(0.3, '#a87438')}<ellipse cx="960" cy="0" rx="900" ry="460" fill="url(#soga)"/><rect width="${W}" height="${H}" fill="url(#batik)" opacity=".3" mask="url(#tipis)"/><rect x="18" y="18" width="${W - 36}" height="${H - 36}" fill="none" stroke="#e6b655" stroke-opacity=".5" stroke-width="1.5"/><rect x="26" y="26" width="${W - 52}" height="${H - 52}" fill="none" stroke="#e6b655" stroke-opacity=".22"/>`,
  };
  if (key === 'piringan') return { defs: '', art: `<g fill="none" stroke-width="17">${[['#b93d17', 52], ['#e08a2a', 73], ['#edbd57', 94], ['#2f7a74', 115]].map(([c, r]) => `<circle cx="1200" cy="0" r="${r}" stroke="${c}"/>`).join('')}</g>` };
  if (SCENES[key]) return SCENES[key]({ W, H, glow, linear, radial });
  return { defs: '', art: '' };
}

/** Sampul khas tema di kotak (x, y, s): { defs, art }. */
function coverArt(key, t, img, x, y, s, at) {
  const cx = x + s / 2, cy = y + s / 2, disc = (r) => `<clipPath id="potong"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>`;
  const shade = (dy, o, shape) => `<g filter="url(#bayang)" opacity="${o}" transform="translate(0 ${dy})">${shape}</g>`;
  if (key === 'galaksi') {
    const r = s * 0.42, ring = s * 0.49, turn = at * 2 * Math.PI - Math.PI / 2, L = 2 * Math.PI * ring;
    return { defs: disc(r) + radial('terang', '#ffffff', [[0, 0.24], [1, 0]], 'cx=".32" cy=".28" r=".4"') + radial('gelap', '#02040a', [[0.42, 0], [1, 0.74]], 'cx=".36" cy=".32" r=".78"') + radial('pijar', t.a, [[0.6, 0.42], [1, 0]]),
      art: `<circle cx="${cx}" cy="${cy}" r="${r * 1.36}" fill="url(#pijar)"/>${img(cx - r, cy - r, r * 2, 'potong')}<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#gelap)"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#terang)"/>
<circle cx="${cx}" cy="${cy}" r="${ring}" fill="none" stroke="${t.fill[0]}" stroke-opacity=".28" stroke-width="2.5"/><circle cx="${cx}" cy="${cy}" r="${ring}" fill="none" stroke="${t.a}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${at * L} ${L}" transform="rotate(-90 ${cx} ${cy})"/><circle cx="${cx + ring * Math.cos(turn)}" cy="${cy + ring * Math.sin(turn)}" r="10" fill="${t.a}"/>` };
  }
  if (key === 'piringan') {
    const r = s / 2, lab = s * 0.23, shine = (a, o) => `<path d="M${cx} ${cy}L${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}A${r} ${r} 0 0 1 ${cx + r * Math.cos(a + 0.42)} ${cy + r * Math.sin(a + 0.42)}Z" fill="#fff" opacity="${o}"/>`;
    return { defs: disc(lab),
      art: `${shade(20, 0.45, `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#4a2c14"/>`)}<circle cx="${cx}" cy="${cy}" r="${r}" fill="#1b1512"/><g fill="none" stroke="#332a23" stroke-width="1.6">${Array.from({ length: 24 }, (_, i) => `<circle cx="${cx}" cy="${cy}" r="${(lab + 12 + i * ((r - lab - 18) / 24)).toFixed(1)}"/>`).join('')}</g>${shine(-2.2, 0.1)}${shine(-2.12, 0.07)}${shine(0.95, 0.09)}${shine(1.03, 0.06)}
${img(cx - lab, cy - lab, lab * 2, 'potong')}<circle cx="${cx}" cy="${cy}" r="8" fill="${t.bg}"/>
<g transform="translate(${x + s - 128} ${y - 22}) rotate(7 131 35) scale(1.6)"><circle cx="82" cy="22" r="17" fill="#d9c8a8"/><circle cx="82" cy="22" r="8" fill="#8b7657"/><path d="M82 22 66 112 34 150" fill="none" stroke="#c7b48f" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="m38 142-15 17 9 9 14-19z" fill="#2c1d14"/></g>` };
  }
  const box = (g, more) => `<rect x="${x - g}" y="${y - g}" width="${s + 2 * g}" height="${s + 2 * g}" ${more}/>`;
  if (key === 'komik') return { defs: `<clipPath id="potong">${box(0, 'rx="6"')}</clipPath>`, art: `<g transform="rotate(-1.6 ${cx} ${cy})">${`<rect x="${x + 10}" y="${y + 10}" width="${s + 8}" height="${s + 8}" rx="8" fill="#141414"/>`}${img(x, y, s, 'potong')}${box(0, 'rx="6" fill="none" stroke="#141414" stroke-width="8"')}</g>` };
  if (key === 'piksel') {
    const u = 14, step = `M${x} ${y + u}h${u}v${-u}h${s - 2 * u}v${u}h${u}V${y + s - u}h${-u}v${u}H${x + u}v${-u}h${-u}Z`;
    return { defs: `<clipPath id="potong"><path d="${step}"/></clipPath>`, art: `<path d="${step}" transform="translate(14 14)" fill="#000" opacity=".42"/>${img(x, y, s, 'potong')}` };
  }
  if (key === 'sakura') {
    const a = 92, b = 20, petal = `M${x + a} ${y}H${x + s - b}Q${x + s} ${y} ${x + s} ${y + b}V${y + s - a}Q${x + s} ${y + s} ${x + s - a} ${y + s}H${x + b}Q${x} ${y + s} ${x} ${y + s - b}V${y + a}Q${x} ${y} ${x + a} ${y}Z`;
    return { defs: `<clipPath id="potong"><path d="${petal}"/></clipPath>`, art: `${shade(24, 0.4, `<path d="${petal}" fill="#963c5c"/>`)}${img(x, y, s, 'potong')}` };
  }
  const rings = { kota: [[8, 5, 'bg'], [11, 5, t.a], [18, 5, 'bg'], [22, 3, '#6fe3ff']], rimba: [[5, 11, '#4d3826'], [11, 2, '#7b5d3e'], [15, 6, '#33241a'], [19, 2, '#7b5d3e']] }[key];
  if (rings) return { defs: `<clipPath id="potong">${box(0, `rx="${t.round}"`)}</clipPath>`, art: `${key === 'kota' ? `<g filter="url(#bayang)" opacity=".62">${box(14, `rx="30" fill="${t.a}"`)}</g>` : shade(24, 0.6, box(8, 'rx="14" fill="#000"'))}${box(4, `rx="${t.round + 4}" fill="${t.bg}"`)}${rings.map(([g, w, c]) => box(g, `rx="${t.round + g}" fill="none" stroke="${c === 'bg' ? t.bg : c}" stroke-width="${w}"`)).join('')}${img(x, y, s, 'potong')}` };
  const frame = key === 'nusantara' ? `${box(16, `fill="${t.bg}"`)}${box(8, `fill="none" stroke="${t.a}" stroke-width="2"`)}${box(15, `fill="none" stroke="${t.a}" stroke-opacity=".5" stroke-width="1.5"`)}` : '';
  return { defs: `<clipPath id="potong">${box(0, `rx="${t.round}"`)}</clipPath>`, art: `${key === 'hening' ? '' : shade(24, t.light ? 0.38 : 0.6, box(-6, `rx="${t.round}" fill="${t.light ? '#1e5082' : '#000'}"`))}${frame}${img(x, y, s, 'potong')}` };
}

const LOGO = '<path d="M5.4 62C3.4 28 20 4 41 3.5L92 2.6C99.2 2.400 99 7.500 96.600 13.500C94.400 19.500 92 31 83.600 33.900L37 36.400C20.500 37.600 9.400 46.500 5.400 62Z"/><path d="M5.600 81C6 59 18 46 34.500 45L62.500 43.600C68.600 43.300 68.400 48 66.600 52.200C64.800 56.600 62.800 62.400 56.600 62.900L50.500 63.400C42.600 64 38.600 68.600 38.200 76.500C37.800 89 34 99.500 26.500 103.400Q25 104.200 22.500 104.400L9.800 105.800Q5.400 106.300 5.400 102Z"/>';
const ICON = {
  shuffle: '<path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22M18 2l4 4-4 4M2 6h1.900c1.500 0 2.900.9 3.600 2.200M22 18h-5.900c-1.300 0-2.600-.7-3.300-1.800l-.5-.8M18 14l4 4-4 4"/>',
  back: '<path d="M19 20 9 12l10-8zM5 19V5" fill="currentColor"/>', forward: '<path d="m5 4 10 8-10 8zM19 5v14" fill="currentColor"/>',
  repeat: '<path d="m17 2 4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3"/>',
};

/** Cahaya sampul di latar, diburamkan di ukuran sepersepuluh supaya cepat. */
export const softSvg = (cover) => `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="63"><defs><filter id="b" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="8"/><feColorMatrix type="saturate" values="1.500"/></filter></defs><image href="${cover}" x="-20" y="-48" width="160" height="160" preserveAspectRatio="xMidYMid slice" filter="url(#b)"/></svg>`;

/**
 * SVG kartunya. `song` = { title, artist, duration }, `cover` = data URI (atau null), `soft` = sampul yang
 * sudah diburamkan (SOFT), `heat` = jalur gambar 0..100 × 0..1
 * (atau null), `at` = 0..1 posisi lagu, `type` = penata huruf dari huruf.js.
 */
export function cardSvg({ theme, accent, song, cover, coverRatio = 1, soft, heat, at = 0.234 }, type) {
  const key = THEMES[theme] ? theme : 'kaca', t = { ...THEMES[key], ...accent };
  const x = 640, room = W - x - 72, s = 454, cx = 78, cy = (H - s) / 2;
  // Sampul video 16:9 dipotong tengahnya jadi persegi, seperti di aplikasinya.
  const img = (ix, iy, size, clip) => (cover ? `<g clip-path="url(#${clip})"><image href="${cover}" x="${ix - (size * coverRatio - size) / 2}" y="${iy}" width="${size * coverRatio}" height="${size}" preserveAspectRatio="xMidYMid slice"/></g>`
    : `<g clip-path="url(#${clip})"><rect x="${ix}" y="${iy}" width="${size}" height="${size}" fill="${t.a}"/><g transform="translate(${ix + size * 0.31} ${iy + size * 0.27}) scale(${size * 0.0042})" fill="${t.on}">${LOGO}</g></g>`);
  const glow = (o, tint) => (soft ? `<g opacity="${o}" style="isolation:isolate"><image href="${soft}" width="${W}" height="${H}" preserveAspectRatio="none"/><rect width="${W}" height="${H}" fill="${tint}" style="mix-blend-mode:${t.light ? 'screen' : 'multiply'}"/></g>` : '');
  const back = backdrop(key, t, glow), art = coverArt(key, t, img, cx, cy, s, at);

  const title = clean(song.title) || 'Freease', artist = clean(song.artist), font = `Kartu ${t.font}`;
  let size, lines;
  for (const px of [74, 66, 59, 52]) {
    size = Math.round(px * t.scale);
    const r = wrapText(title, room, 2, (v) => type.width(v, font, size, t.track * size));
    lines = r.lines;
    if (!r.cut) break;
  }
  const by = wrapText(artist, room, 1, (v) => type.width(v, 'Kartu Teks', 34, 0)).lines[0];
  const lead = size * 1.12, block = lines.length * lead + (by ? 60 : 8) + 96 + 128, top = (H - block) / 2 + 18;
  const text = (v, tx, ty, px, fam, color, { track = 0, end = false } = {}) => {
    let at = end ? tx - type.width(v, fam, px, track) : tx;
    return type.runs(v, fam).map(([f, part]) => { const x0 = at; at += type.width(part, f, px, track); return `<text x="${x0.toFixed(1)}" y="${ty.toFixed(1)}" font-size="${px}" font-family="${f}" fill="${color}"${track && own(f) ? ` letter-spacing="${track.toFixed(2)}"` : ''}>${esc(part)}</text>`; }).join('');
  };
  let y = top + size * 0.8, body = '';
  for (const l of lines) { body += text(l, x, y, size, font, t.text, { track: t.track * size }); y += lead; }
  y += -lead + 54;
  if (by) body += text(by, x, y, 34, 'Kartu Teks', t.muted);
  y += by ? 82 : 40;

  const known = song.duration > 0, bx = known ? x + 88 : x, bw = known ? room - 176 : room, px = bx + bw * at;
  if (heat) body += `<g transform="translate(${bx} ${y - 40}) scale(${bw / 100} 40)" fill="${t.text}" opacity=".2"><path d="${heat}"/></g>`;
  body += `<rect x="${bx}" y="${y - t.bar / 2}" width="${bw}" height="${t.bar}" rx="${t.bar / 2}" fill="${t.fill[0]}" fill-opacity="${t.fill[1] + 0.06}"/><rect x="${bx}" y="${y - t.bar / 2}" width="${bw * at}" height="${t.bar}" rx="${t.bar / 2}" fill="${t.text}"/>`;
  body += key === 'piksel' ? `<rect x="${px - 9}" y="${y - 16}" width="18" height="32" fill="${t.text}"/>` : key === 'samudra' ? `<circle cx="${px}" cy="${y}" r="13" fill="${t.bg}" stroke="${t.text}" stroke-width="5"/>` : key === 'nusantara' ? `<rect x="${px - 10}" y="${y - 10}" width="20" height="20" fill="${t.a}" transform="rotate(45 ${px} ${y})"/>` : `<circle cx="${px}" cy="${y}" r="13" fill="${t.text}"/>`;
  if (known) body += text(clock(song.duration * at), x, y + 9, 26, 'Kartu Teks', t.muted) + text(clock(song.duration), x + room, y + 9, 26, 'Kartu Teks', t.muted, { end: true });
  y += 100;
  const mid = x + room / 2, icon = (n, ix, k, color, w = 2) => `<g transform="translate(${ix - 12 * k} ${y - 12 * k}) scale(${k})" fill="none" stroke="${color}" color="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${ICON[n].replace('currentColor', color)}</g>`;
  const [pb, pf] = t.bigPlay || accent ? [t.a, t.on] : [t.text, t.bg];
  body += icon('shuffle', x + 22, 1.7, t.muted) + icon('back', mid - 122, 2.3, t.text) + icon('forward', mid + 122, 2.3, t.text) + icon('repeat', x + room - 22, 1.7, t.muted);
  const disc = key === 'piksel' ? `<path transform="translate(${mid - 55} ${y - 55}) scale(1.1)" d="M30 0H70V8H84V16H92V30H100V70H92V84H84V92H70V100H30V92H16V84H8V70H0V30H8V16H16V8H30Z" fill="${pb}"/>`
    : key === 'kota' ? `<circle cx="${mid}" cy="${y}" r="58" fill="${pb}" opacity=".5" filter="url(#bayang)"/><circle cx="${mid}" cy="${y}" r="53" fill="${t.bg}" stroke="${pb}" stroke-width="5"/>`
      : key === 'komik' ? `<circle cx="${mid + 7}" cy="${y + 7}" r="55" fill="#141414"/><circle cx="${mid}" cy="${y}" r="53" fill="${pb}" stroke="#141414" stroke-width="5"/>` : `<circle cx="${mid}" cy="${y}" r="55" fill="${pb}"/>`;
  body += `${key === 'nusantara' ? `<circle cx="${mid}" cy="${y}" r="63" fill="none" stroke="${t.a}" stroke-width="2"/>` : ''}${disc}<g fill="${key === 'kota' ? pb : pf}"><rect x="${mid - 17}" y="${y - 19}" width="12" height="38" rx="3.5"/><rect x="${mid + 5}" y="${y - 19}" width="12" height="38" rx="3.5"/></g>`;

  const brand = type.width('Freease', 'Kartu Teks', 25, 0);
  const mark = ['piringan', 'sakura', 'komik'].includes(key) ? x : W - 72 - brand - 34;
  const head = `<g transform="translate(${mark} 40) scale(.235)" fill="${t.text}">${LOGO}</g>${text('Freease', mark + 34, 61, 25, 'Kartu Teks', t.text)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${back.defs}${art.defs}<filter id="bayang" x="-.3" y="-.3" width="1.6" height="1.6"><feGaussianBlur stdDeviation="26"/></filter></defs><rect width="${W}" height="${H}" fill="${t.bg}"/>${back.art}${art.art}${body}${head}</svg>`;
}
