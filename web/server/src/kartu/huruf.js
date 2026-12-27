// Huruf kartu: berkas tema (huruf/*.ttf) dan, untuk aksara lain (Jepang, Korea, Arab, …), potongan Noto Sans yang
// diambil sekali per judul lalu disimpan. Lebar teks dihitung dari tabel hurufnya sendiri.
import crypto from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'huruf');

/** { family, units, map: kode → nomor glyph, wide(glyph) → lebar } dari sebuah TTF. */
export function readFont(file) {
  const b = readFileSync(file), at = {};
  for (let i = 0, n = b.readUInt16BE(4); i < n; i++) at[b.toString('latin1', 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
  const units = b.readUInt16BE(at.head + 18), many = b.readUInt16BE(at.hhea + 34), map = new Map();
  for (let i = 0, n = b.readUInt16BE(at.cmap + 2); i < n; i++) {
    const t = at.cmap + b.readUInt32BE(at.cmap + 8 + i * 8), kind = b.readUInt16BE(t);
    if (kind === 12) {
      for (let k = 0, m = b.readUInt32BE(t + 12); k < m; k++) {
        const g = t + 16 + k * 12, from = b.readUInt32BE(g), to = b.readUInt32BE(g + 4), id = b.readUInt32BE(g + 8);
        for (let c = from; c <= to; c++) map.set(c, id + c - from);
      }
    } else if (kind === 4) {
      const seg = b.readUInt16BE(t + 6) / 2;
      for (let k = 0; k < seg; k++) {
        const to = b.readUInt16BE(t + 14 + k * 2), from = b.readUInt16BE(t + 16 + (seg + k) * 2), delta = b.readUInt16BE(t + 16 + (2 * seg + k) * 2), where = t + 16 + (3 * seg + k) * 2, off = b.readUInt16BE(where);
        for (let c = from; c <= to && c < 0xffff; c++) {
          const id = off ? b.readUInt16BE(where + off + (c - from) * 2) : c;
          if (id || !off) map.set(c, (id + delta) & 0xffff);
        }
      }
    }
  }
  let family = '';
  for (let i = 0, n = b.readUInt16BE(at.name + 2), heap = at.name + b.readUInt16BE(at.name + 4); i < n; i++) {
    const r = at.name + 6 + i * 12, id = b.readUInt16BE(r + 6);
    if (b.readUInt16BE(r) === 3 && (id === 16 || (id === 1 && !family))) family = Buffer.from(b.subarray(heap + b.readUInt16BE(r + 10), heap + b.readUInt16BE(r + 10) + b.readUInt16BE(r + 8))).swap16().toString('utf16le');
  }
  return { family, units, map, wide: (g) => b.readUInt16BE(at.hmtx + Math.min(g, many - 1) * 4) };
}

export const FILES = readdirSync(HERE).filter((f) => f.endsWith('.ttf')).map((f) => path.join(HERE, f));
const fonts = new Map(FILES.map((f) => { const n = path.basename(f, '.ttf'); return [`Kartu ${n[0].toUpperCase()}${n.slice(1).replace('-ext', ' Ext')}`, readFont(f)]; }));

/** Rapat-renggang huruf cuma untuk huruf tema; aksara bersambung (Arab, Dewanagari) rusak olehnya. */
export const own = (family) => !!family?.startsWith('Kartu');

/**
 * Penata huruf: `width` = lebar teks dalam piksel, `runs` = potongan [keluarga huruf, teks]. Potongannya ditentukan di
 * sini, dan tiap potongan digambar sebagai teks sendiri, karena resvg menghilangkan baris campuran yang punya ligatur ("ffi").
 */
export function typeset(more = []) {
  const all = new Map([...fonts, ...more.map((f) => [f.family, f])]);
  const pick = (family) => { const o = [...new Set([family, `${family} Ext`, 'Kartu Teks', 'Kartu Teks Ext', ...more.map((f) => f.family)])].map((n) => [n, all.get(n)]); return (c) => o.find(([, f]) => f?.map.has(c)); };
  return {
    width: (text, family, size, track) => { const at = pick(family); let w = 0; for (const ch of text) { const c = ch.codePointAt(0), [name, f] = at(c) || []; w += (f ? f.wide(f.map.get(c)) / f.units : 1) * size + (own(name) ? track : 0); } return w; },
    runs: (text, family) => {
      const at = pick(family), out = [];
      for (const ch of text) {
        const c = ch.codePointAt(0), last = out[out.length - 1], keep = last && !ch.trim() && all.get(last[0])?.map.has(c);
        const name = keep ? last[0] : at(c)?.[0] || family;
        if (last?.[0] === name) last[1] += ch; else out.push([name, ch]);
      }
      return out;
    },
  };
}

const shelf = (family) => [...new Set([family, `${family} Ext`, 'Kartu Teks', 'Kartu Teks Ext'])].map((n) => fonts.get(n)).filter(Boolean);
/** Huruf yang tidak ada di huruf isi, jadi harus dipinjam. Huruf judul tema lain tidak dihitung: kartunya tidak memakainya. */
export const missing = (text) => [...new Set(text)].filter((ch) => ch.trim() && !/[\p{Extended_Pictographic}\ufe0f\u200d]/u.test(ch) && !shelf().some((f) => f.map.has(ch.codePointAt(0)))).sort().join('');

const SCRIPTS = [
  ['Noto Sans Arabic', /\p{Script=Arabic}/u], ['Noto Sans Hebrew', /\p{Script=Hebrew}/u], ['Noto Sans Thai', /\p{Script=Thai}/u],
  ['Noto Sans Devanagari', /\p{Script=Devanagari}/u], ['Noto Sans Tamil', /\p{Script=Tamil}/u], ['Noto Sans Bengali', /\p{Script=Bengali}/u],
  ['Noto Sans Javanese', /\p{Script=Javanese}/u], ['Noto Sans KR', /\p{Script=Hangul}/u], ['Noto Sans JP', /[\p{Script=Hiragana}\p{Script=Katakana}]/u],
  ['Noto Sans SC', /\p{Script=Han}/u], ['Noto Sans', /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Latin}]/u],
];
/** Pasangan [keluarga Noto, karakternya]. Aksara Han ikut Jepang/Korea kalau judulnya memang berbahasa itu. */
export function scriptsOf(text, chars = missing(text)) {
  const kin = ['Noto Sans JP', 'Noto Sans KR'].find((f) => SCRIPTS.find(([n]) => n === f)[1].test(text)), out = new Map();
  for (const ch of chars) {
    let f = SCRIPTS.find(([, re]) => re.test(ch))?.[0] || 'Noto Sans JP'; // tanda baca Asia Timur ada di sana
    if (f === 'Noto Sans SC' && kin) f = kin;
    out.set(f, (out.get(f) || '') + ch);
  }
  return [...out];
}

const get = async (url, again = true) => {
  const r = await fetch(url, { headers: { 'user-agent': 'node' }, signal: AbortSignal.timeout(2500) }).catch((e) => { if (again) return null; throw e; });
  if (!r) return get(url, false);
  if (!r.ok) throw new Error(`huruf HTTP ${r.status}`);
  return r;
};
/** Berkas huruf untuk karakter yang belum ada, disimpan di `dir`. Yang gagal diambil dilewati. */
export async function borrow(text, dir) {
  const need = scriptsOf(text);
  if (!need.length) return [];
  mkdirSync(dir, { recursive: true });
  const got = await Promise.allSettled(need.map(async ([family, chars]) => {
    const file = path.join(dir, `${crypto.createHash('sha1').update(family + chars).digest('hex').slice(0, 20)}.ttf`);
    try { if (statSync(file).size) return file; } catch { /* belum ada */ }
    const css = await (await get(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@700&text=${encodeURIComponent(`${chars} `)}`)).text();
    const url = css.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\) format\('truetype'\)/)?.[1];
    if (!url) throw new Error('huruf tidak tersedia');
    writeFileSync(`${file}.baru`, Buffer.from(await (await get(url)).arrayBuffer()));
    renameSync(`${file}.baru`, file);
    return file;
  }));
  return got.filter((g) => g.status === 'fulfilled').map((g) => g.value);
}
/** Teks tanpa karakter yang tidak punya huruf (daripada tampil sebagai kotak kosong). */
export const drawable = (text, more = [], family) => { const has = [...shelf(family), ...more]; return [...String(text || '')].filter((ch) => !ch.trim() || has.some((f) => f.map.has(ch.codePointAt(0)))).join(''); };

/** Menyisakan `max` berkas terbaru di sebuah folder. */
export function prune(dir, max) {
  const all = readdirSync(dir).map((f) => path.join(dir, f));
  if (all.length <= max) return;
  const age = (f) => { try { return statSync(f).mtimeMs; } catch { return 0; } };
  for (const [f] of all.map((f) => [f, age(f)]).sort((a, b) => b[1] - a[1]).slice(max)) try { unlinkSync(f); } catch { /* sudah hilang */ }
}
