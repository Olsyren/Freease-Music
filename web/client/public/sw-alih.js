// Peralihan dari versi ≤ 1.8.2: aplikasi lama tidak bisa menyuruh versi baru aktif, jadi pekerja ini aktif sendiri.
// Sesudah tandanya ada, pembaruan berikutnya menunggu perintah dari main.tsx (tidak memutus lagu).
const TANDA = 'freease-pembaruan-menunggu';
self.addEventListener('install', (e) => {
  if (self.registration.active) e.waitUntil(caches.has(TANDA).then((ada) => { if (!ada) return self.skipWaiting(); }));
});
self.addEventListener('activate', (e) => e.waitUntil(caches.open(TANDA)));
