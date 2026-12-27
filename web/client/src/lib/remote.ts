// Navigasi remote TV: tombol arah memindah sorotan ke tombol/kartu terdekat di arah itu (seperti layar
// beranda TV), OK memilih, Kembali menutup layar/lembar yang terbuka. Mode kursor tetap jalan seperti biasa.
import { useSettings } from './settings';

const TV_UA = /smart-?tv|smarttv|google ?tv|android ?tv|bravia|tizen|web0s|webos|netcast|hbbtv|vidaa|crkey|\baft[a-z]{1,4}\b|mitv|tv bro|; tv\b/i;
/**
 * TV dikenali dari namanya di user agent, atau (banyak browser TV menyamar jadi "Android" biasa/desktop) dari
 * cirinya: Android tanpa layar sentuh, atau layar lebar tanpa sentuh dan tanpa mouse sungguhan.
 */
export function looksLikeTv(): boolean {
  const ua = navigator.userAgent;
  if (TV_UA.test(ua)) return true;
  const touch = navigator.maxTouchPoints > 0 || matchMedia('(any-pointer: coarse)').matches;
  if (/android/i.test(ua) && !touch) return true;
  return !touch && !matchMedia('(any-pointer: fine)').matches && screen.width >= 960;
}

/** Mode tombol arah aktif? Otomatis = nyala di TV, mati di HP/laptop (di sana panah = maju-mundur & volume). */
export function dpadOn(): boolean {
  const m = useSettings.getState().navMode;
  return m === 'dpad' || (m === 'auto' && looksLikeTv());
}

const FOCUSABLE = [
  'a[href]', 'button:not([disabled])', 'input:not([type=hidden]):not([disabled])', 'select:not([disabled])', 'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])', '[role=button]', '[role=slider]', '[role=switch]', '[role=tab]',
].join(',');

export type Dir = 'left' | 'right' | 'up' | 'down';
const DIRS: Record<string, Dir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
const BACK_CODES = new Set([461, 10009, 166]);

const placed = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width >= 2 && r.height >= 2 && getComputedStyle(el).visibility !== 'hidden';
};
const visible = (el: Element) => {
  if (!placed(el)) return false;
  const st = getComputedStyle(el);
  return st.pointerEvents !== 'none' && Number(st.opacity) > 0.05;
};

/** Pemutar video yang kontrolnya tersembunyi memakai tombol remote sendiri dulu (true = sudah dipakai). */
export const videoKeys: { on: ((k: Dir | 'ok') => boolean) | null } = { on: null };

/**
 * Lapisan paling atas yang terbuka (lembar, layar pemutar, asisten); kalau tidak ada, seluruh halaman. Yang masih
 * memudar masuk sudah dihitung: di TV yang lambat, menunggunya tampak membuat sorotan tertinggal di belakangnya.
 */
function layer(): Element {
  const open = [...document.querySelectorAll('[role=dialog], .assistant')].filter(placed);
  return open[open.length - 1] ?? document.fullscreenElement ?? document.body;
}

function candidates(root: Element): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.closest('[aria-hidden="true"], [inert]') && visible(el));
}

/** Calon terbaik di arah `dir`: jarak di arah itu + 3× geseran menyamping; yang sejajar didahulukan. */
function best(from: DOMRect, list: HTMLElement[], dir: Dir): HTMLElement | null {
  let pick: HTMLElement | null = null;
  let score = Infinity;
  const cx = from.left + from.width / 2, cy = from.top + from.height / 2;
  for (const el of list) {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    let gap: number, side: number, overlap: boolean;
    if (dir === 'right' || dir === 'left') {
      // Yang membentang melewati titik asal (penggeser posisi di atas deretan tombol) bukan tetangga samping.
      if (dir === 'right' ? r.left <= cx || r.right <= from.right - 1 : r.right >= cx || r.left >= from.left + 1) continue;
      gap = Math.max(0, dir === 'right' ? r.left - from.right : from.left - r.right);
      overlap = r.bottom > from.top + 2 && r.top < from.bottom - 2;
      side = overlap ? 0 : Math.min(Math.abs(r.top - from.bottom), Math.abs(from.top - r.bottom), Math.abs(y - cy));
    } else {
      if (dir === 'down' ? y <= cy + 1 || r.bottom <= from.bottom - 1 : y >= cy - 1 || r.top >= from.top + 1) continue;
      gap = Math.max(0, dir === 'down' ? r.top - from.bottom : from.top - r.bottom);
      overlap = r.right > from.left + 2 && r.left < from.right - 2;
      side = overlap ? Math.abs(r.left - from.left) * 0.05 : Math.min(Math.abs(r.left - from.right), Math.abs(from.left - r.right), Math.abs(x - cx));
    }
    const s = gap + side * 3 + (overlap ? 0 : 40);
    if (s < score) { score = s; pick = el; }
  }
  return pick;
}

// ---------------------------------------------------------------- penangkap tombol
// Browser TV mengubah tombol arah remote jadi kursor mouse, kecuali saat ada kotak ketik yang aktif. Jadi di mode
// Remote TV sebuah kotak ketik tak terlihat dibiarkan aktif: tombol arah sampai ke halaman, sorotan dipindah
// sendiri (kelas tv-focus), dan fokus asli tetap di kotak itu. Mengetik sungguhan (kolom cari) melepasnya sebentar.
let trap: HTMLInputElement | null = null;
let vcur: HTMLElement | null = null;
let armed = false;
const trapOn = () => !!trap && document.activeElement === trap;

function current(): HTMLElement | null {
  if (trapOn()) return vcur && vcur.isConnected ? vcur : null;
  const a = document.activeElement as HTMLElement | null;
  return a && a !== document.body ? a : null;
}

function focusEl(el: HTMLElement) {
  if (trapOn() || (armed && !isText(el))) {
    vcur?.classList.remove('tv-focus');
    vcur = el;
    el.classList.add('tv-focus');
    if (!trapOn()) holdTrap();
  } else {
    el.focus({ preventScroll: true });
  }
  el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}

/** Sorot [el] dari luar modul ini; tetap berlaku walau elemennya baru saja ditampilkan. */
export function point(el: HTMLElement | null | undefined) { if (el && dpadOn()) focusEl(el); }

function holdTrap() {
  if (!trap || !armed || !dpadOn()) return;
  trap.focus({ preventScroll: true });
  syncBanner();
}

/** Mulai menangkap tombol remote (dari tombol "Kunci kursor", atau otomatis saat halaman dibuka di mode TV). */
function arm(withLock: boolean) {
  armed = true;
  holdTrap();
  if (withLock) {
    try { void (document.documentElement.requestPointerLock?.() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* tidak didukung */ }
  }
  if (!vcur || !vcur.isConnected) { const f = firstIn(layer()); if (f) focusEl(f); }
  syncBanner();
}

let banner: HTMLButtonElement | null = null;
function syncBanner() {
  if (!banner) return;
  const typing = isText(document.activeElement) && document.activeElement !== trap;
  banner.hidden = !dpadOn() || trapOn() || typing;
  document.documentElement.classList.toggle('tv-locked', dpadOn() && (trapOn() || !!document.pointerLockElement));
}

// Kursor yang dikunci (Pointer Lock): gerakan remote yang tetap jadi gerakan mouse diubah jadi pindah sorotan.
let accX = 0, accY = 0;
function onLockedMove(e: MouseEvent) {
  if (!document.pointerLockElement || !dpadOn()) return;
  accX += e.movementX; accY += e.movementY;
  const step = 70;
  if (Math.abs(accX) >= step || Math.abs(accY) >= step) {
    const dir: Dir = Math.abs(accX) > Math.abs(accY) ? (accX > 0 ? 'right' : 'left') : (accY > 0 ? 'down' : 'up');
    accX = accY = 0;
    move(dir);
  }
}

/** Sorotan pertama di lapisan: yang ditandai data-tv-first, lalu isi halaman (bukan menu samping) yang terlihat. */
function firstIn(root: Element): HTMLElement | null {
  const all = candidates(root), kept = all.filter((el) => !el.closest('[data-tv-last]'));
  const list = kept.length ? kept : all;
  const marked = list.find((el) => el.matches('[data-tv-first]'));
  if (marked) return marked;
  const main = root === document.body ? list.filter((el) => el.closest('.main, .stream-main, main')) : list;
  const inView = (main.length ? main : list).filter((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
  return inView[0] ?? main[0] ?? list[0] ?? null;
}

function isText(el: Element | null) {
  return !!el && (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'button', 'submit'].includes(el.type)));
}

function back(): boolean {
  if (layer() !== document.body || document.fullscreenElement) {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    return true;
  }
  if (history.length > 1 && location.pathname !== '/music' && location.pathname !== '/stream') { history.back(); return true; }
  return false;
}

/** Pindah sorotan satu langkah ke arah `dir` di lapisan teratas. */
function move(dir: Dir) {
  const root = layer();
  const active = current();
  const inRoot = active && root.contains(active) && visible(active);
  if (!inRoot) { const f = firstIn(root); if (f) focusEl(f); return; }
  const next = best(active.getBoundingClientRect(), candidates(root).filter((x) => x !== active && x !== trap && !x.contains(active) && !active.contains(x)), dir);
  if (next) { focusEl(next); return; }
  // Tidak ada tujuan: gulir bagian yang bisa digulir supaya isi berikutnya termuat (mis. daftar tak berujung).
  const scroller = active.closest('.main, .np-side, .watch-next, .lyrics, .sheet') ?? document.querySelector('.main');
  if (scroller && (dir === 'down' || dir === 'up')) scroller.scrollBy({ top: dir === 'down' ? 300 : -300, behavior: 'smooth' });
}

let later: ReturnType<typeof setTimeout> | undefined;
/** Sorotan harus selalu ada di lapisan teratas; diperiksa sekali lagi sesudah animasi bukanya selesai. */
function recheck() {
  const fix = () => {
    if (!armed || !trapOn()) return;
    const root = layer();
    if (!vcur || !vcur.isConnected || !root.contains(vcur) || !visible(vcur)) { const f = firstIn(root); if (f) focusEl(f); }
    // React menulis ulang class sebuah tombol saat keadaannya berubah: tandanya dipasang lagi.
    else if (!vcur.classList.contains('tv-focus')) vcur.classList.add('tv-focus');
  };
  fix();
  clearTimeout(later);
  later = setTimeout(fix, 220);
}

/** OK: kolom ketik dibuka untuk mengetik, selain itu diklik. */
function activate(el: HTMLElement) {
  if (isText(el)) {
    el.classList.remove('tv-focus');
    el.focus();
    return;
  }
  el.click();
  setTimeout(recheck, 0);
}

/** Tombol yang sedang diteruskan ke penggeser: jangan ditangkap lagi di sini. */
let relay = false;
function onKey(e: KeyboardEvent) {
  if (relay || !dpadOn() || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
  const trapped = trapOn();
  const active = current();
  if (e.key === 'GoBack' || e.key === 'BrowserBack' || BACK_CODES.has(e.keyCode) || (e.key === 'Backspace' && (trapped || !isText(active)))) {
    if (back()) { e.preventDefault(); e.stopPropagation(); }
    return;
  }
  // Selesai mengetik: Enter (dikirim dulu ke kolomnya, mis. mencari), Esc, atau panah atas-bawah kembali ke
  // sorotan remote, mulai dari kolom itu.
  if (armed && !trapped && isText(active) && ['Escape', 'ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) {
    const field = active!;
    const backToRemote = () => {
      vcur?.classList.remove('tv-focus');
      vcur = field;
      field.classList.add('tv-focus');
      holdTrap();
    };
    if (e.key === 'Enter') { setTimeout(backToRemote, 60); return; }
    e.preventDefault(); e.stopPropagation();
    backToRemote();
    if (e.key !== 'Escape') move(e.key === 'ArrowUp' ? 'up' : 'down');
    return;
  }
  // OK/Enter: diklik sendiri, karena sebagian browser TV tidak mengaktifkan tombol lewat Enter, dan remote
  // Android mengirim "Select"/DPAD_CENTER (kode 23).
  const ok = e.key === 'Enter' || e.key === 'Select' || e.keyCode === 23;
  if ((ok || DIRS[e.key]) && !(isText(active) && !trapped) && videoKeys.on?.(ok ? 'ok' : DIRS[e.key])) { e.preventDefault(); e.stopPropagation(); return; }
  if (ok && active && (trapped || (!isText(active) && !(active instanceof HTMLSelectElement)))) {
    e.preventDefault(); e.stopPropagation();
    activate(active);
    return;
  }
  const dir = DIRS[e.key];
  if (!dir) return;
  const slider = active?.getAttribute('role') === 'slider' || (active as HTMLInputElement)?.type === 'range';
  if (dir === 'left' || dir === 'right') {
    if (!trapped && isText(active)) return;
    // Penggeser (posisi lagu, volume) memakai kiri/kanan sendiri.
    if (slider) {
      if (trapped) { e.preventDefault(); e.stopPropagation(); relay = true; try { active!.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, bubbles: true, cancelable: true })); } finally { relay = false; } }
      return;
    }
  }
  // Halaman yang memakai panah sendiri (pembaca komik: ganti halaman) dibiarkan, kecuali ada lembar terbuka.
  if (layer() === document.body && document.querySelector('[data-own-arrows]')) return;
  e.preventDefault(); e.stopPropagation();
  move(dir);
}

let installed = false;
/** Pasang sekali; menandai <html class="dpad"> supaya sorotan tampil besar dan jelas di TV. */
export function installRemote() {
  if (installed) return;
  installed = true;
  window.addEventListener('keydown', onKey, true);

  trap = document.createElement('input');
  trap.className = 'remote-trap';
  trap.setAttribute('data-remote-trap', '');
  trap.setAttribute('inputmode', 'none');
  trap.setAttribute('autocomplete', 'off');
  trap.setAttribute('aria-hidden', 'true');
  trap.tabIndex = -1;
  trap.addEventListener('input', () => { trap!.value = ''; });
  document.body.appendChild(trap);

  banner = document.createElement('button');
  banner.className = 'tv-lock-banner';
  banner.hidden = true;
  banner.innerHTML = '<b>Mode Remote TV</b><span>Klik di sini sekali supaya tombol arah remote memindah sorotan, bukan kursor</span>';
  banner.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); arm(true); });
  document.body.appendChild(banner);

  // Fokus asli yang pindah ke tombol (diklik, autoFocus lembar) diambil jadi sorotan; kotak penangkap tetap aktif.
  document.addEventListener('focusin', (e) => {
    const t = e.target as HTMLElement;
    if (!armed || !dpadOn() || t === trap || t === banner || isText(t)) { syncBanner(); return; }
    if (t !== document.body && t.matches?.(FOCUSABLE)) { vcur?.classList.remove('tv-focus'); vcur = t; t.classList.add('tv-focus'); }
    queueMicrotask(holdTrap);
  });
  document.addEventListener('focusout', () => setTimeout(() => {
    if (armed && dpadOn() && (document.activeElement === document.body || !document.activeElement)) holdTrap();
    syncBanner();
  }, 0));
  // Di layar penuh, browser membekukan semua yang di luar elemennya: kotak penangkap ikut masuk ke sana.
  document.addEventListener('fullscreenchange', () => {
    const f = document.fullscreenElement;
    const home = f && !/^(VIDEO|IFRAME)$/.test(f.tagName) ? f : document.body;
    if (trap!.parentElement !== home) home.appendChild(trap!);
    holdTrap();
  });
  document.addEventListener('mousemove', onLockedMove);
  document.addEventListener('mousedown', (e) => {
    if (!document.pointerLockElement || !dpadOn() || e.button !== 0) return;
    e.preventDefault();
    const a = current();
    if (a) activate(a);
  }, true);
  document.addEventListener('pointerlockchange', syncBanner);
  // Lapisan berganti (lembar dibuka/ditutup): sorotan yang tertinggal di bawahnya dipindah ke lapisan baru.
  new MutationObserver(recheck).observe(document.body, { childList: true, subtree: true });

  const sync = () => {
    const on = dpadOn();
    document.documentElement.classList.toggle('dpad', on);
    if (on && !armed) arm(false);
    if (!on && armed) { armed = false; vcur?.classList.remove('tv-focus'); vcur = null; trap?.blur(); if (document.pointerLockElement) document.exitPointerLock(); }
    syncBanner();
  };
  setTimeout(sync, 300);
  useSettings.subscribe(sync);
}
