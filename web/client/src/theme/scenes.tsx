// Gambar latar enam tema: Samudra, Kota Malam, Sakura, Rimba, Piksel, Komik. Digambar sebagai vektor; yang bergerak
// cuma transform/opacity (lihat Scene.tsx).
import type { CSSProperties } from 'react';

/** Deret acak yang selalu sama untuk benih yang sama. */
function rolls(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}
const make = <T,>(n: number, seed: number, f: (r: () => number, i: number) => T): T[] => { const r = rolls(seed); return Array.from({ length: n }, (_, i) => f(r, i)); };
const v = (o: Record<string, string | number>) => o as CSSProperties;

// ---------------------------------------------------------------- Samudra
const BUBBLES = make(16, 41, (r) => ({ left: `${(r() * 100).toFixed(1)}%`, '--s': `${(6 + r() ** 3 * 26).toFixed(0)}px`, '--d': `${(16 + r() * 18).toFixed(1)}s`, '--w': `${(-r() * 34).toFixed(1)}s`, '--g': `${(r() * 60 - 30).toFixed(0)}px` }));
const Jelly = ({ style }: { style: CSSProperties }) => (
  <svg className="sc-jelly" viewBox="0 0 120 210" style={style}>
    <path d="M8 62C8 26 32 6 60 6s52 20 52 56c0 9-9 12-17 7-7-5-13-5-18 0s-12 5-17 0-12-5-17 0-12 5-18 0C17 74 8 71 8 62Z" fill="currentColor" opacity=".34" />
    <path d="M24 56c2-22 16-36 36-36s34 14 36 36" fill="none" stroke="currentColor" strokeWidth="2.4" opacity=".5" strokeLinecap="round" />
    <g fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" opacity=".42"><path d="M28 78c-9 26 9 36-1 62s4 34-4 52M46 76c-6 30 8 44 0 72s4 32 0 48M74 76c6 30-8 44 0 72s-4 32 0 48M92 78c9 26-9 36 1 62s-4 34 4 52" /></g>
  </svg>
);
export function Samudra() {
  return (
    <>
      <div className="sc-sea" />
      <div className="sc-rays"><i /><i /><i /><i /></div>
      <Jelly style={{ right: '7%', top: '17%' }} />
      <Jelly style={{ left: '4%', top: '60%', scale: '.6' }} />
      <div className="sc-bubbles">{BUBBLES.map((b, i) => <i key={i} style={v(b)} />)}</div>
    </>
  );
}

// ---------------------------------------------------------------- Kota Malam
const block = (x: number, w: number, h: number) => `M${x} 400V${400 - h}h${w}V400Z`;
const FAR = make(27, 13, (r, i) => block(i * 60 - 10 - r() * 10, 44 + r() * 26, 70 + r() * 130)).join('');
const NEAR = make(16, 29, (r, i) => ({ x: i * 104 - 14 + r() * 14, w: 66 + r() * 30, h: 46 + r() * 118 })).filter((b) => b.x + b.w < 700 || b.x > 860);
const WINDOWS = make(230, 77, (r) => { const b = NEAR[Math.floor(r() * NEAR.length)], cols = Math.floor((b.w - 12) / 11), rows = Math.floor((b.h - 16) / 14); return { x: b.x + 8 + Math.floor(r() * cols) * 11, y: 400 - b.h + 10 + Math.floor(r() * rows) * 14, c: r() }; });
/** Cakrawala kota: Monas di tengah, jalur layang di depannya. */
export const Skyline = () => (
  <svg className="sc-skyline" viewBox="0 0 1600 400" preserveAspectRatio="xMidYMax slice">
    <path d={FAR} fill="#1c1538" />
    <g fill="#2a1f52"><path d="M772 400v-22l14-12h28l14 12v22ZM792 366l5-196h6l5 196ZM785 170h30l-6-11h-18Z" /></g>
    <path d="M800 126c8 11 12 18 9 26-2 6-16 6-18 0-3-8 1-15 9-26Z" fill="#d98436" opacity=".6" />
    <path d={NEAR.map((b) => block(b.x, b.w, b.h)).join('')} fill="#0f0b22" />
    {WINDOWS.map((w, i) => <rect key={i} x={w.x} y={w.y} width="5" height="7" fill={w.c > 0.86 ? '#ff6fb0' : w.c > 0.72 ? '#74e4ff' : '#ffd38a'} opacity={0.3 + w.c * 0.55} />)}
    <path d="M0 388h1600v12H0ZM60 388v12M0 380h1600" stroke="#3a2c68" strokeWidth="2.5" fill="#0a0718" />
  </svg>
);
export function Kota() {
  return (
    <>
      <div className="sc-dusk" />
      <Skyline />
      <div className="sc-rain" /><div className="sc-rain two" />
    </>
  );
}

// ---------------------------------------------------------------- Sakura
const PETAL = 'M0-7C3.600-6.500 6-3 5.200.8 4.600 4 2.300 6.400 0 8c-2.300-1.600-4.600-4-5.200-7.200C-6-3-3.600-6.500-1-5.600L0-4.400Z';
const Flower = ({ x, y, k, a }: { x: number; y: number; k: number; a: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${a}) scale(${k})`}>
    {[0, 72, 144, 216, 288].map((d) => <path key={d} d={PETAL} transform={`rotate(${d}) translate(0 -9)`} fill={d % 144 ? '#ffd7e2' : '#fbbcd0'} />)}
    <circle r="3" fill="#d64a7c" /><g stroke="#d64a7c" strokeWidth=".7">{[20, 90, 160, 235, 310].map((d) => <path key={d} d="M0 0V-7" transform={`rotate(${d})`} />)}</g>
  </g>
);
const BLOOMS: [number, number, number, number][] = [[96, 96, 1.7, 10], [140, 118, 1.25, 50], [172, 78, 1.5, -20], [214, 132, 1.9, 30], [262, 104, 1.3, 0], [246, 164, 1.45, 64], [300, 178, 1.8, -12], [338, 146, 1.2, 40], [366, 216, 1.6, 18], [402, 262, 1.3, -30], [128, 58, 1.1, 25], [330, 214, 1.05, 70], [58, 70, 1.2, -8], [284, 70, 1, 15]];
const PETALS = make(14, 53, (r) => ({ left: `${(r() * 108 - 4).toFixed(1)}%`, '--s': `${(0.7 + r() * 0.75).toFixed(2)}`, '--d': `${(15 + r() * 14).toFixed(1)}s`, '--w': `${(-r() * 30).toFixed(1)}s`, '--g': `${(60 + r() * 150).toFixed(0)}px`, '--t': `${(220 + r() * 420).toFixed(0)}deg` }));
export const Branch = () => (
  <svg className="sc-branch" viewBox="0 0 440 320">
    <g fill="none" stroke="#6e4a4a" strokeLinecap="round"><path d="M-10 18C60 60 130 70 206 116s112 70 196 150" strokeWidth="8" /><path d="M96 66c30-20 62-14 86 8M206 116c22-10 40-10 60-6M262 150c4 14-4 22-12 22M310 186c20-14 26-28 28-38" strokeWidth="4" /></g>
    {BLOOMS.map(([x, y, k, a], i) => <Flower key={i} x={x} y={y} k={k} a={a} />)}
    <g fill="#f08cb0">{[[180, 62], [274, 96], [340, 132], [386, 240], [68, 44]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="5.500" />)}</g>
  </svg>
);
export function Sakura() {
  return (
    <>
      <div className="sc-dawn" />
      <Branch />
      <div className="sc-petals">{PETALS.map((p, i) => <i key={i} style={v(p)}><svg viewBox="-8 -9 16 18"><path d={PETAL} fill={i % 3 ? '#f9b4ca' : '#f28fb1'} /></svg></i>)}</div>
    </>
  );
}

// ---------------------------------------------------------------- Rimba
/** Pohon cemara tiga tingkat, kakinya di (x, y). */
const pine = (x: number, y: number, h: number) => {
  const half: [number, number][] = [[0.18, 0], [0.075, 0.34], [0.135, 0.34], [0.05, 0.64], [0.095, 0.64], [0, 1]];
  const at = ([w, up]: [number, number], side: number) => `${(x + side * w * h).toFixed(0)} ${(y - up * h).toFixed(0)}`;
  return `M${[...half.map((p) => at(p, -1)), ...half.slice(0, -1).reverse().map((p) => at(p, 1))].join('L')}Z`;
};
const row = (n: number, seed: number, base: number, lo: number, hi: number) => make(n, seed, (r, i) => { const x = (i + 0.2 + r() * 0.6) * (1600 / n), h = lo + r() * (hi - lo); return pine(Number(x.toFixed(0)), base + Math.round(Math.sin(x / 190) * 14), Math.round(h)); }).join('');
export const TREES = [row(34, 11, 300, 90, 170), row(26, 23, 330, 130, 230), row(17, 31, 372, 190, 310)];
const FLIES = make(16, 87, (r) => ({ left: `${(r() * 100).toFixed(1)}%`, top: `${(34 + r() * 60).toFixed(1)}%`, '--d': `${(3.4 + r() * 4).toFixed(1)}s`, '--w': `${(-r() * 7).toFixed(1)}s`, '--g': `${(r() * 80 - 40).toFixed(0)}px`, '--u': `${(-10 - r() * 50).toFixed(0)}px` }));
export function Rimba() {
  return (
    <>
      <div className="sc-mist" />
      {TREES.map((d, i) => <svg key={i} className={`sc-trees t${i}`} viewBox="0 0 1600 400" preserveAspectRatio="xMidYMax slice"><path d={`${d}M0 ${296 + i * 32}h1600V400H0Z`} fill="currentColor" /></svg>)}
      <div className="sc-fog" /><div className="sc-fog two" />
      <div className="sc-flies">{FLIES.map((f, i) => <i key={i} style={v(f)} />)}</div>
    </>
  );
}

// ---------------------------------------------------------------- Piksel
const cells = (list: [number, number, number, number?][]) => list.map(([x, y, w, h = 1]) => `M${x} ${y}h${w}v${h}h${-w}Z`).join('');
const PX_CLOUD = cells([[4, 0, 6], [2, 1, 11], [1, 2, 16], [0, 3, 18], [0, 4, 19]]);
const PX_STARS = cells(make(46, 19, (r) => [Math.floor(r() * 160), Math.floor(r() * 62), 0.5, 0.5] as [number, number, number, number]));
const PX_HILL = (seed: number, base: number, swing: number) => { const r = rolls(seed); let y = base; return cells(Array.from({ length: 40 }, (_, i) => { y = Math.max(base - swing, Math.min(base + swing, y + Math.round((r() - 0.5) * 5))); return [i * 4, y, 4, 100 - y] as [number, number, number, number]; })); };
export const PX_HILLS = [PX_HILL(5, 70, 9), PX_HILL(17, 82, 5)];
export function Piksel() {
  return (
    <>
      <div className="sc-bands" />
      <svg className="sc-px" viewBox="0 0 160 100" preserveAspectRatio="xMidYMax slice" shapeRendering="crispEdges">
        <path d={PX_STARS} fill="#fff1e8" opacity=".75" />
        <path d={PX_HILLS[0]} fill="#28406e" /><path d={PX_HILLS[1]} fill="#1f5a52" />
      </svg>
      <svg className="sc-pxmoon" viewBox="0 0 12 10" shapeRendering="crispEdges"><path d={cells([[3, 0, 6], [1, 1, 10], [0, 2, 12, 6], [1, 8, 10], [3, 9, 6]])} fill="#ffec7a" /></svg>
      {[['8%', '20%', '0s'], ['62%', '34%', '-22s'], ['34%', '58%', '-40s']].map(([left, top, w]) => <svg key={left} className="sc-pxcloud" viewBox="0 0 19 5" shapeRendering="crispEdges" style={v({ left, top, '--w': w })}><path d={PX_CLOUD} fill="#7f8fd0" /></svg>)}
    </>
  );
}

// ---------------------------------------------------------------- Komik
export const BURST = Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * Math.PI * 2, r = i % 2 ? 66 : 98 - ((i * 7) % 5) * 4; return `${(100 + r * Math.cos(a)).toFixed(1)} ${(100 + r * Math.sin(a)).toFixed(1)}`; }).join('L');
export function Komik() {
  return (
    <>
      <div className="sc-ray" />
      <div className="sc-dots" /><div className="sc-dots two" />
      <svg className="sc-burst" viewBox="0 0 200 200"><path d={`M${BURST}Z`} fill="#fff" stroke="#141414" strokeWidth="4" strokeLinejoin="round" /></svg>
    </>
  );
}
