// Latar kartu untuk tema Samudra, Kota Malam, Sakura, Rimba, Piksel, dan Komik. Gambarnya senada dengan
// client/src/theme/scenes.tsx, ditata ulang untuk kartu mendatar: sampul di kiri, tulisan di kanan.
const rolls = (seed) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
const make = (n, seed, f) => { const r = rolls(seed); return Array.from({ length: n }, (_, i) => f(r, i)); };
/** Hiasan kecil di luar tempat tulisan dan tombol. */
const outside = (x, y) => x < 610 || x > 1150 || y < 96 || y > 540;

const JELLY = (c) => `<path d="M8 62C8 26 32 6 60 6s52 20 52 56c0 9-9 12-17 7-7-5-13-5-18 0s-12 5-17 0-12-5-17 0-12 5-18 0C17 74 8 71 8 62Z" fill="${c}" opacity=".34"/><path d="M24 56c2-22 16-36 36-36s34 14 36 36" fill="none" stroke="${c}" stroke-width="2.4" opacity=".5" stroke-linecap="round"/><g fill="none" stroke="${c}" stroke-width="2.6" stroke-linecap="round" opacity=".42"><path d="M28 78c-9 26 9 36-1 62s4 34-4 52M46 76c-6 30 8 44 0 72s4 32 0 48M74 76c6 30-8 44 0 72s-4 32 0 48M92 78c9 26-9 36 1 62s-4 34 4 52"/></g>`;
const block = (x, w, h, floor) => `M${x.toFixed(0)} ${floor}V${(floor - h).toFixed(0)}h${w.toFixed(0)}V${floor}Z`;
const PETAL = 'M0-7C3.6-6.5 6-3 5.2.8 4.6 4 2.3 6.4 0 8c-2.3-1.6-4.6-4-5.200-7.200C-6-3-3.600-6.500-1-5.600L0-4.400Z';
const flower = (x, y, k, a) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${k})">${[0, 72, 144, 216, 288].map((d) => `<path d="${PETAL}" transform="rotate(${d}) translate(0 -9)" fill="${d % 144 ? '#ffd7e2' : '#fbbcd0'}"/>`).join('')}<circle r="3" fill="#d64a7c"/></g>`;
const pine = (x, y, h) => {
  const half = [[0.18, 0], [0.075, 0.34], [0.135, 0.34], [0.05, 0.64], [0.095, 0.64], [0, 1]], at = ([w, up], side) => `${(x + side * w * h).toFixed(0)} ${(y - up * h).toFixed(0)}`;
  return `M${[...half.map((p) => at(p, -1)), ...half.slice(0, -1).reverse().map((p) => at(p, 1))].join('L')}Z`;
};
const row = (n, seed, base, lo, hi) => make(n, seed, (r, i) => pine((i + 0.2 + r() * 0.6) * (1200 / n), base, lo + r() * (hi - lo))).join('');
const cells = (list, u) => list.map(([x, y, w, h = 1]) => `M${x * u} ${y * u}h${w * u}v${h * u}h${-w * u}Z`).join('');
const hill = (seed, base, swing) => { const r = rolls(seed); let y = base; return Array.from({ length: 30 }, (_, i) => { y = Math.max(base - swing, Math.min(base + swing, y + Math.round((r() - 0.5) * 4))); return [i * 4, y, 4, 64 - y]; }); };

export const SCENES = {
  samudra: ({ W, H, glow, linear, radial }) => ({
    defs: linear('laut', [[0, '#0b5a66'], [0.3, '#073c48'], [0.66, '#042029'], [1, '#020e13']]) + linear('sinar', [[0, '#b0fff0', 0.22], [0.9, '#b0fff0', 0]]) + radial('atas', '#8cf0e2', [[0, 0.3], [1, 0]]),
    art: `<rect width="${W}" height="${H}" fill="url(#laut)"/>${glow(0.16, '#4f98a0')}<ellipse cx="700" cy="-20" rx="760" ry="300" fill="url(#atas)"/><g fill="url(#sinar)">${[[60, 14], [330, 6], [640, -4], [920, -13]].map(([x, a]) => `<path transform="rotate(${a} ${x + 90} 0)" d="M${x + 60} -30h70l120 600h-310Z"/>`).join('')}</g>
<g transform="translate(546 452) scale(.68)">${JELLY('#ffb39f')}</g><g fill="none" stroke="#cefff8" stroke-opacity=".5" stroke-width="1.6">${make(44, 41, (r) => [r() * W, r() * H, 3 + r() ** 3 * 15]).filter(([x, y]) => outside(x, y)).map(([x, y, k]) => `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${k.toFixed(1)}"/>`).join('')}</g>`,
  }),
  kota: ({ W, H, glow, linear }) => {
    const far = make(20, 13, (r, i) => block(i * 62 - 10, 44 + r() * 26, 60 + r() * 120, H)).join(''), near = make(12, 29, (r, i) => ({ x: i * 104 - 14 + r() * 14, w: 66 + r() * 30, h: 34 + r() * 78 }));
    const lamps = make(120, 77, (r) => { const b = near[Math.floor(r() * near.length)], c = r(); return `<rect x="${(b.x + 8 + Math.floor(r() * Math.floor((b.w - 12) / 11)) * 11).toFixed(0)}" y="${(H - b.h + 9 + Math.floor(r() * Math.max(1, Math.floor((b.h - 14) / 14))) * 14).toFixed(0)}" width="5" height="7" fill="${c > 0.86 ? '#ff6fb0' : c > 0.72 ? '#74e4ff' : '#ffd38a'}" opacity="${(0.3 + c * 0.55).toFixed(2)}"/>`; }).join('');
    return {
      defs: linear('senja', [[0, '#090616'], [0.38, '#150d2e'], [0.7, '#34154a'], [0.92, '#6b2752'], [1, '#93395a']]),
      art: `<rect width="${W}" height="${H}" fill="url(#senja)"/>${glow(0.3, '#8a6fb8')}<path d="${far}" fill="#1c1538"/><path d="${near.map((b) => block(b.x, b.w, b.h, H)).join('')}" fill="#0f0b22"/>${lamps}<g stroke="#cfd8ff" stroke-width="1.6" stroke-linecap="round" opacity=".26">${make(90, 5, (r) => { const x = r() * (W + 60), y = r() * H, l = 18 + r() * 26; return `<path d="M${x.toFixed(0)} ${y.toFixed(0)}l${(-l * 0.15).toFixed(1)} ${l.toFixed(0)}"/>`; }).join('')}</g>`,
    };
  },
  sakura: ({ W, H, glow, linear }) => ({
    defs: linear('fajar', [[0, '#d3e4f3'], [0.34, '#efdfe8'], [0.68, '#fbe3e7'], [1, '#fdf1ee']]),
    art: `<rect width="${W}" height="${H}" fill="url(#fajar)"/>${glow(0.2, '#efdfe8')}<g transform="translate(1212 -26) scale(-.62 .62)"><g fill="none" stroke="#6e4a4a" stroke-linecap="round"><path d="M-10 18C60 60 130 70 206 116s112 70 196 150" stroke-width="8"/><path d="M96 66c30-20 62-14 86 8M206 116c22-10 40-10 60-6M262 150c4 14-4 22-12 22M310 186c20-14 26-28 28-38" stroke-width="4"/></g>${[[96, 96, 1.7, 10], [140, 118, 1.25, 50], [172, 78, 1.5, -20], [214, 132, 1.9, 30], [262, 104, 1.3, 0], [246, 164, 1.45, 64], [300, 178, 1.8, -12], [338, 146, 1.2, 40], [366, 216, 1.6, 18], [402, 262, 1.3, -30], [58, 70, 1.2, -8]].map((f) => flower(...f)).join('')}</g>
${make(46, 53, (r) => [r() * W, r() * H, r() * 360, 0.9 + r() * 0.9, r()]).filter(([x, y]) => outside(x, y)).map(([x, y, a, k, c]) => `<path d="${PETAL}" transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) rotate(${a.toFixed(0)}) scale(${k.toFixed(2)})" fill="${c > 0.35 ? '#f9b4ca' : '#f28fb1'}" opacity=".85"/>`).join('')}`,
  }),
  rimba: ({ W, H, glow, linear, radial }) => ({
    defs: linear('kabut', [[0, '#132b25'], [0.28, '#1d3f35'], [0.48, '#29503f'], [0.8, '#14291f'], [1, '#0a1711']]) + radial('bulan', '#eef6d0', [[0, 0.36], [1, 0]]) + radial('asap', '#d6ead8', [[0, 0.2], [1, 0]]) + radial('kunang', '#e2ff78', [[0, 1, '#f6ffae'], [0.18, 0.9, '#f6ffae'], [0.3, 0.45], [1, 0]]),
    art: `<rect width="${W}" height="${H}" fill="url(#kabut)"/>${glow(0.24, '#5f7d62')}<ellipse cx="930" cy="70" rx="420" ry="170" fill="url(#bulan)"/><path d="${row(27, 11, 520, 110, 210)}M0 512h${W}v118H0Z" fill="#1d4034"/><ellipse cx="500" cy="420" rx="760" ry="100" fill="url(#asap)"/><path d="${row(20, 23, 580, 120, 230)}M0 570h${W}v60H0Z" fill="#122b21"/><path d="${row(13, 31, 640, 90, 190)}" fill="#0a1a12"/>
${make(18, 87, (r) => `<circle cx="${(r() * W).toFixed(0)}" cy="${(180 + r() * 430).toFixed(0)}" r="${(8 + r() * 9).toFixed(0)}" fill="url(#kunang)" opacity="${(0.5 + r() * 0.5).toFixed(2)}"/>`).join('')}`,
  }),
  piksel: ({ W, H, glow }) => {
    const u = 10, bands = [['#12172f', 0], ['#161c3b', 15], ['#1c234c', 27], ['#272a5e', 37], ['#3a3372', 45], ['#553d80', 52]], cloud = [[4, 0, 6], [2, 1, 11], [1, 2, 16], [0, 3, 18], [0, 4, 19]];
    return { defs: '', art: `<g shape-rendering="crispEdges">${bands.map(([c, y]) => `<rect y="${y * u}" width="${W}" height="${H - y * u}" fill="${c}"/>`).join('')}</g>${glow(0.22, '#6a78c4')}<g shape-rendering="crispEdges"><path d="${cells(make(90, 19, (r) => [Math.floor(r() * 120), Math.floor(r() * 40), 0.6, 0.6]).filter(([x, y]) => outside(x * u, y * u)), u)}" fill="#fff1e8" opacity=".75"/><path transform="translate(1010 92) scale(.62)" d="${cells(cloud, u)}" fill="#7f8fd0" opacity=".42"/><path transform="translate(-60 30) scale(.8)" d="${cells(cloud, u)}" fill="#7f8fd0" opacity=".42"/><path d="${cells(hill(5, 54, 3), u)}" fill="#28406e"/><path d="${cells(hill(17, 59, 2), u)}" fill="#1f5a52"/></g>` };
  },
  komik: ({ W, H, glow }) => {
    const rays = Array.from({ length: 23 }, (_, i) => { const a = (i * 16 * Math.PI) / 180, b = a + (8 * Math.PI) / 180; return `M1070 40L${(1070 + 1800 * Math.cos(a)).toFixed(0)} ${(40 + 1800 * Math.sin(a)).toFixed(0)}L${(1070 + 1800 * Math.cos(b)).toFixed(0)} ${(40 + 1800 * Math.sin(b)).toFixed(0)}Z`; }).join('');
    const dots = (x0, y0, c, reach) => { let o = ''; for (let j = 0; j < 26; j++) for (let i = 0; i < 34; i++) { const x = i * 19 + (j % 2) * 9.5, y = j * 19, r = 7.4 * (1 - Math.hypot(x, y) / reach); if (r > 0.8) o += `<circle cx="${(x0 < 1 ? x : W - x).toFixed(0)}" cy="${(y0 < 1 ? y : H - y).toFixed(0)}" r="${r.toFixed(1)}"/>`; } return `<g fill="${c}">${o}</g>`; };
    return { defs: '', art: `<path d="${rays}" fill="#ffdd55"/>${glow(0.12, '#ffe885')}${dots(0, 1, '#f0594c', 470)}${dots(1, 1, '#19a3c4', 210)}<rect x="9" y="9" width="${W - 18}" height="${H - 18}" fill="none" stroke="#141414" stroke-width="8"/>` };
  },
};
