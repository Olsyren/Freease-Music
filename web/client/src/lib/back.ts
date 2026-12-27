// Tombol kembali HP menutup lembar atau layar teratas dulu, baru berpindah halaman. Tiap lapisan yang terbuka menitipkan
// satu entri riwayat di alamat yang sama; `state.lapis` = lapisan keberapa.
import { useEffect, useRef } from 'react';

interface Layer { close: () => void }
const layers: Layer[] = [];
const depth = () => Number(history.state?.lapis) || 0;
const page = () => Number(history.state?.idx) || 0;
let going = 0; // perpindahan yang diminta dari sini dan belum tiba
let timer = 0;
let at = [0, 0];

function go(n: number) {
  clearTimeout(going);
  // Tidak ada entri di arah itu: entri ini dijadikan halaman biasa saja.
  going = window.setTimeout(() => { going = 0; history.replaceState({ ...history.state, lapis: undefined }, ''); sync(); }, 500);
  history.go(n);
}
/** Menyamakan jumlah entri titipan dengan lapisan yang terbuka. */
function sync() {
  if (going) return;
  const have = depth(), want = layers.length;
  for (let k = have + 1; k <= want; k++) history.pushState({ ...history.state, lapis: k }, '');
  at = [page(), depth()];
  if (have > want) go(want - have);
}
// Ditunda sesaat: satu lembar yang langsung diganti lembar lain cukup memakai entri yang sama.
const plan = () => { clearTimeout(timer); timer = window.setTimeout(sync, 0); };

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    const have = depth(), forward = page() > at[0] || (page() === at[0] && have > at[1]);
    at = [page(), have];
    if (going) { clearTimeout(going); going = 0; sync(); return; }
    if (have < layers.length) layers.splice(have).reverse().forEach((l) => l.close());
    // Titipan dari lapisan yang sudah ditutup (misalnya pindah halaman dari dalam lembar): dilewati.
    else if (have > layers.length) go(forward ? 1 : layers.length - have);
  });
  if (depth()) go(-depth()); // halaman dimuat ulang selagi ada lapisan terbuka
}

/** Selama `open`, tombol kembali memanggil `close` dan halamannya tetap. */
export function useBack(open: boolean, close: () => void) {
  const now = useRef(close);
  now.current = close;
  useEffect(() => {
    if (!open) return;
    const l: Layer = { close: () => now.current() };
    layers.push(l);
    plan();
    return () => { const i = layers.indexOf(l); if (i >= 0) { layers.splice(i, 1); plan(); } };
  }, [open]);
}
/** Mengganti alamat (`replace`) sesudah lapisan yang baru ditutup selesai mengembalikan entrinya. */
export function leave(then: () => void) {
  const end = Date.now() + 800;
  const f = () => { if ((depth() || going) && Date.now() < end) setTimeout(f, 20); else then(); };
  f();
}
