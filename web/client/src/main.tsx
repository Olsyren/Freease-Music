import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { usePlayer } from './player/player';
import './theme/fonts';
import './styles.css';
import './stream/stream.css';

// Versi baru dicek saat aplikasi dibuka lagi dan tiap 30 menit, lalu dipasang (muat ulang) hanya saat baru
// dibuka atau tab tidak terlihat, dan tidak ada audio/video yang sedang diputar. Yang baru saja dijeda (mis.
// ada telepon masuk) dibiarkan 10 menit dulu, supaya musiknya masih bisa dilanjutkan dari notifikasi.
const opened = Date.now();
let ready = false;
let played = 0;
usePlayer.subscribe((s, p) => { if (s.playing || p.playing) played = Date.now(); });
const install = () => {
  const busy = [...document.querySelectorAll<HTMLMediaElement>('video, audio')].some((m) => !m.paused && !m.closest('[aria-hidden]')) || usePlayer.getState().playing
    || /^\/stream\/(watch|read)\//.test(location.pathname);
  if (ready && !busy && Date.now() - played > 600_000 && (document.hidden || Date.now() - opened < 10_000)) void update(true);
};
const update = registerSW({
  immediate: true,
  onNeedRefresh() { ready = true; install(); },
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    setInterval(() => { void reg.update(); install(); }, 30 * 60_000);
    document.addEventListener('visibilitychange', () => { if (document.hidden) install(); else void reg.update(); });
  },
});

// Layar sangat lebar (TV, monitor 4K) diperbesar lewat CSS zoom, hanya di browser yang koordinatnya konsisten.
document.documentElement.classList.toggle('zoomable', 'currentCSSZoom' in Element.prototype);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
