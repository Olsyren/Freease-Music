import { once } from 'node:events';

/** Tunggu penerima siap menerima lagi, atau tutup. Penyimaknya selalu dilepas: satu film bisa ribuan kali ke sini. */
export async function drained(res) {
  if (res.destroyed || !res.writableNeedDrain) return;
  const ac = new AbortController();
  try { await Promise.race([once(res, 'drain', { signal: ac.signal }), once(res, 'close', { signal: ac.signal })]); } catch { /* sambungan rusak: pemanggil melihatnya dari 'close' */ } finally { ac.abort(); }
}
