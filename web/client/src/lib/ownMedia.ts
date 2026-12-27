// Foto & video tema buatan sendiri: disimpan di IndexedDB browser ini saja, tidak pernah dikirim ke server. Basis datanya
// terpisah dari koleksi supaya tab lama yang masih terbuka tidak menahan pembukaan koleksinya.
import { openDB } from 'idb';
import { useEffect, useState } from 'react';
import { sampleOf } from '../theme/own';
import type { OwnTheme } from './settings';

const NAME = 'freease-tema';
interface Media { id: string; blob: Blob; poster: Blob }
let dbp: ReturnType<typeof open> | null = null;
const open = () => openDB(NAME, 1, { upgrade: (d) => { d.createObjectStore('media', { keyPath: 'id' }); } });
const store = () => (dbp ??= open());

export interface Shown { url: string; poster: string }
const shown = new Map<string, Promise<Shown | null>>();
const viewers = new Set<() => void>();
const refresh = () => viewers.forEach((f) => f());
/** Gambar pilihan baru dipakai pratinjaunya dulu, sebelum disimpan. */
export function showMedia(id: string, m: Shown) { shown.set(id, Promise.resolve(m)); refresh(); }
/** Batal: kembali ke yang tersimpan. */
export function forgetMedia(id: string) { shown.delete(id); refresh(); }
const toUrls = (m: Pick<Media, 'blob' | 'poster'>): Shown => { const poster = URL.createObjectURL(m.poster); return { url: m.blob === m.poster ? poster : URL.createObjectURL(m.blob), poster }; };

export async function saveMedia(id: string, m: Prepared) {
  await (await store()).put('media', { id, blob: m.blob, poster: m.poster } satisfies Media);
  showMedia(id, m.shown);
  void navigator.storage?.persist?.().catch(() => {});
}
export async function dropMedia(id: string) {
  shown.delete(id);
  await (await store()).delete('media', id);
}
export function mediaOf(id: string): Promise<Shown | null> {
  let p = shown.get(id);
  if (!p) {
    p = store().then((d) => d.get('media', id) as Promise<Media | undefined>).then((m) => (m ? toUrls(m) : null)).catch(() => null);
    shown.set(id, p);
  }
  return p;
}
export function useOwnMedia(id: string | undefined): Shown | null {
  const [got, setGot] = useState<{ id?: string; m: Shown | null }>({ m: null });
  useEffect(() => {
    let live = true;
    const load = () => { if (id) void mediaOf(id).then((m) => live && setGot({ id, m })); };
    load();
    viewers.add(load);
    return () => { live = false; viewers.delete(load); };
  }, [id]);
  return got.id === id ? got.m : null;
}
export async function wipeMedia() {
  if (dbp) (await dbp).close();
  dbp = null;
  shown.clear();
  await new Promise<void>((done) => { const r = indexedDB.deleteDatabase(NAME); r.onsuccess = r.onerror = r.onblocked = () => done(); });
}

export type Prepared = { kind: OwnTheme['kind']; blob: Blob; poster: Blob; shown: Shown } & Pick<OwnTheme, 'tint' | 'hi' | 'lo' | 'light'>;
const MAX_VIDEO = 80e6, MAX_PHOTO = 40e6;
const mb = (n: number) => `${Math.round(n / 1e6)} MB`;

type Source = CanvasImageSource;
function draw(src: Source, w: number, h: number, most: number): HTMLCanvasElement {
  const k = Math.min(1, most / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
const toBlob = (c: HTMLCanvasElement, q: number) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Gambarnya gagal disimpan'))), 'image/jpeg', q));
const colors = (src: Source, w: number, h: number) => { const c = draw(src, w, h, 64); return sampleOf(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data); };

/** Menyiapkan berkas pilihan pengguna: foto dikecilkan, video dicek bisa diputar, warnanya diambil. */
export async function prepare(file: File): Promise<Prepared> {
  if (file.type.startsWith('video/')) {
    if (file.size > MAX_VIDEO) throw new Error(`Videonya ${mb(file.size)}, paling besar ${mb(MAX_VIDEO)}. Potong jadi cuplikan pendek dulu ya`);
    const url = URL.createObjectURL(file), v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    try {
      await new Promise<void>((ok, no) => {
        const t = setTimeout(() => no(new Error('Videonya tidak bisa dibuka browser ini. Coba format MP4')), 15_000);
        v.onerror = () => { clearTimeout(t); no(new Error('Videonya tidak bisa dibuka browser ini. Coba format MP4')); };
        v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 0) / 4); };
        v.onseeked = () => { clearTimeout(t); ok(); };
        v.src = url;
      });
      if (!v.videoWidth) throw new Error('Berkas ini tidak punya gambar');
      const poster = await toBlob(draw(v, v.videoWidth, v.videoHeight, 1280), 0.8);
      return { kind: 'video', blob: file, poster, shown: { url, poster: URL.createObjectURL(poster) }, ...colors(v, v.videoWidth, v.videoHeight) };
    } catch (e) { URL.revokeObjectURL(url); throw e; } finally { v.onseeked = v.onerror = null; v.removeAttribute('src'); v.load(); }
  }
  if (file.size > MAX_PHOTO) throw new Error(`Fotonya ${mb(file.size)}, paling besar ${mb(MAX_PHOTO)}`);
  const img = await createImageBitmap(file).catch(() => { throw new Error('Foto ini tidak bisa dibuka browser. Coba JPG, PNG, atau WebP'); });
  const poster = await toBlob(draw(img, img.width, img.height, 2400), 0.86), color = colors(img, img.width, img.height);
  img.close();
  // GIF bergerak dipakai apa adanya; foto lain cukup versi yang sudah dikecilkan.
  const blob = file.type === 'image/gif' ? file : poster, s = toUrls({ blob, poster });
  return { kind: 'foto', blob, poster, shown: s, ...color };
}
