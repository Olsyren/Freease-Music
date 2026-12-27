// Garis angin: ciri khas Freease (huruf F di logonya adalah tiupan angin). Bentuknya dihitung dari angka benih,
// jadi tiap suasana punya gambar sendiri yang selalu sama, tanpa berkas gambar.
export function seedOf(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return (h >>> 0) / 4294967296;
}

export interface Wind { lines: number; amp: number; waves: number; w?: number; h?: number; seed: number; spread?: number }

/** `lines` garis halus dari kiri ke kanan; `amp` tinggi gelombang, `waves` jumlah gelombang sepanjang lebar. */
export function windPaths({ lines, amp, waves, w = 200, h = 120, seed, spread = 0.72 }: Wind): string[] {
  const out: string[] = [];
  const a = seed * 40, steps = 26;
  for (let i = 0; i < lines; i++) {
    const t = lines > 1 ? i / (lines - 1) : 0.5;
    const base = h * (0.5 + (t - 0.5) * spread);
    const pts: [number, number][] = [];
    for (let k = 0; k <= steps; k++) {
      const x = k / steps;
      // Garis merapat di satu sisi dan mengembang di sisi lain, seperti aliran udara melewati sesuatu.
      const open = 0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, x * 0.9 + 0.12 + seed * 0.2));
      const y = base + amp * open * (Math.sin(x * waves * 6.283 + a + t * 1.6) + 0.42 * Math.sin(x * waves * 11.3 + a * 1.7 - t * 2.4));
      pts.push([x * w, y]);
    }
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let k = 1; k < pts.length - 1; k++) {
      const [x, y] = pts[k], [nx, ny] = pts[k + 1];
      d += `Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + nx) / 2).toFixed(1)} ${((y + ny) / 2).toFixed(1)}`;
    }
    out.push(d + `L${w} ${pts[pts.length - 1][1].toFixed(1)}`);
  }
  return out;
}
