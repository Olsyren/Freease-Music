// Sumber kedua: versi Audius yang benar-benar lagu yang sama, dipakai saat YouTube menolak, dan YouTube tidak dihujani.
import test from 'node:test';
import assert from 'node:assert/strict';
import { _setAudiusForTest, isAudius, match, sameSong, toSong } from '../src/audius.js';
import { _setEnginesForTest, expiryOf, resolve, streamStatus, underBudget } from '../src/stream.js';

const lagu = { title: 'Hati-Hati di Jalan', artist: 'Tulus', duration: 242 };
const t = (title, name, duration = 242, more = {}) => ({ id: 'Ab3xY', title, duration, play_count: 5, is_streamable: true, user: { name }, artwork: { '480x480': 'https://x/a.jpg' }, ...more });
const BOT = 'Sign in to confirm you’re not a bot';

test('versi yang diterima hanya lagu yang sama', () => {
  for (const x of [t('Hati-Hati di Jalan', 'TULUS'), t('Tulus - Hati Hati Di Jalan', 'siapa saja', 243), t('TULUS - Hati-Hati di Jalan (Official Lyric Video)', 'unggahan')]) assert.ok(sameSong(lagu, x), x.title);
  for (const x of [
    t('Hati-Hati di Jalan', 'Penyanyi Lain'), t('Tulus - Hati-Hati di Jalan (Cover by Rina)', 'rina'), t('Tulus - Hati-Hati di Jalan (Remix)', 'dj'), t('Tulus - Hati-Hati di Jalan sped up', 'x'),
    t('Tulus - Hati-Hati di Jalan', 'x', 200), t('Tulus - Monokrom', 'x'), t('Tulus - Hati-Hati di Jalan', 'x', 242, { is_stream_gated: true }), t('Tulus - Hati-Hati di Jalan', 'x', 242, { is_streamable: false }),
  ]) assert.ok(!sameSong(lagu, x), x.title);
  assert.ok(!sameSong({ ...lagu, duration: 0 }, t('Tulus - Hati-Hati di Jalan', 'x')), 'tanpa durasi tidak bisa dipastikan');
  assert.ok(sameSong({ title: 'Perfect (Remix)', artist: 'Ed', duration: 200 }, t('Ed - Perfect (Remix)', 'x', 200)), 'yang dicari memang remix');
});

test('lagu Audius berbentuk sama dengan lagu lain dan tidak tertukar dengan id YouTube', () => {
  const s = toSong(t('Lagu', 'Artis', 100));
  assert.deepEqual([s.id, s.title, s.artist, s.duration, s.thumbnail], ['audius-Ab3xY', 'Lagu', 'Artis', 100, 'https://x/a.jpg']);
  assert.ok(isAudius(s.id) && !isAudius('dQw4w9WgXcQ') && !isAudius('audius-../x'));
});

test('YouTube menolak: satu lagu paling banyak dua permintaan, lalu versi Audius dipakai dan dipertahankan', async () => {
  const asked = [];
  let mode = 'tolak', cari = 0;
  const eng = (name) => [name, async (id) => { asked.push(`${name}:${id}`); if (mode === 'tolak') throw new Error(BOT); return { url: 'http://yt/', mime: 'audio/webm', headers: {} }; }];
  _setEnginesForTest([eng('yt-dlp'), eng('yt-dlp'), eng('youtubei')]);
  _setAudiusForTest(async () => { cari++; return [t('Tulus - Hati-Hati di Jalan', 'x')]; });

  const a = await resolve('AUDIUSUJI01', false, null, lagu);
  assert.equal(a.via, 'audius');
  assert.match(a.audio[0].url, /audius.*Ab3xY\/stream/);
  assert.equal(asked.length, 2, `diminta ${asked}`);
  await assert.rejects(resolve('AUDIUSUJI02', false, null, { title: 'Lagu Lain', artist: 'X', duration: 100 }), (e) => e.blocked);
  assert.ok(streamStatus().blockedForSec > 0);

  const n = asked.length;
  assert.equal((await resolve('AUDIUSUJI03', false, null, lagu)).via, 'audius', 'selama ditahan pun tetap ada lagunya');
  assert.equal(asked.length, n, 'YouTube tidak diminta selama ditahan');
  await assert.rejects(resolve('AUDIUSUJI04'), (e) => e.blocked, 'tanpa keterangan lagu tidak menebak');

  mode = 'boleh';
  await resolve('AUDIUSUJI05', true);
  assert.equal(streamStatus().blockedForSec, 0);
  assert.equal((await resolve('AUDIUSUJI01', false, null, lagu)).via, 'audius', 'lagu yang sedang didengar tidak berganti berkas di tengah jalan');
  // `true`: tanpa menunggu 15 detik ingatan kegagalannya habis.
  assert.equal((await resolve('AUDIUSUJI01', true)).via, undefined, 'videonya langsung dari YouTube lagi');
  assert.equal((await resolve('AUDIUSUJI06', false, null, lagu)).via, undefined, 'YouTube pulih: kembali ke YouTube');
  assert.ok(cari >= 1);
});

test('keterangan palsu dari satu orang tidak mengganti lagu orang lain', async () => {
  _setEnginesForTest([['yt-dlp', async () => { throw new Error(BOT); }]]);
  _setAudiusForTest(async (p) => (/Monokrom/.test(p) ? [{ ...t('Tulus - Monokrom', 'x', 215), id: 'Palsu1' }] : [t('Tulus - Hati-Hati di Jalan', 'x')]));
  assert.match((await resolve('AUDIUSUJI07', false, null, { title: 'Monokrom', artist: 'Tulus', duration: 215 })).audio[0].url, /Palsu1/);
  assert.match((await resolve('AUDIUSUJI07', false, null, lagu)).audio[0].url, /Ab3xY/);
});

test('sesudah pernah ditolak, percobaan berikutnya cuma satu permintaan', async () => {
  let n = 0;
  const no = async () => { n++; throw new Error(BOT); };
  _setEnginesForTest([['yt-dlp', no], ['yt-dlp', no], ['youtubei', no]]);
  _setAudiusForTest(async () => []);
  await assert.rejects(resolve('SEKALISAJA1'));
  await assert.rejects(resolve('SEKALISAJA2'));
  n = 0;
  await assert.rejects(resolve('SEKALISAJA3', true));
  assert.equal(n, 1);
});

test('jatah permintaan ke YouTube per jam; hiasan (momen klip) habis lebih dulu', () => {
  const now = Date.now(), pakai = (k) => Array.from({ length: k }, (_, i) => now - i * 1000);
  assert.ok(underBudget('lagu', pakai(30), now) && underBudget('hiasan', pakai(30), now));
  assert.ok(underBudget('lagu', pakai(100), now) && !underBudget('hiasan', pakai(100), now));
  assert.ok(!underBudget('lagu', pakai(200), now));
  assert.ok(underBudget('lagu', pakai(200).map((x) => x - 3600_000), now), 'yang lewat sejam tidak dihitung');
});

test('mencari versi Audius: gangguan jaringan bukan galat, hasilnya diingat', async () => {
  let n = 0;
  _setAudiusForTest(async () => { n++; throw new Error('putus'); });
  assert.equal(await match({ ...lagu, title: 'Belum Pernah Dicari' }), null);
  _setAudiusForTest(async () => { n++; return [t('Tulus - Hati-Hati di Jalan', 'x')]; });
  const a = await match(lagu), k = n;
  assert.equal(a.id, 'audius-Ab3xY');
  await match(lagu);
  assert.equal(n, k);
});

test('alamat lagu dipakai selama masih berlaku, bukan diminta ulang tiap 4 jam', () => {
  const now = 1_800_000_000_000, e = (sec) => ({ audio: [{ url: `https://x/videoplayback?a=1&expire=${now / 1000 + sec}&b=2` }], video: [] });
  assert.equal(expiryOf(e(6 * 3600), now), now + (6 * 3600 - 1200) * 1000);
  assert.equal(expiryOf(e(60), now), now + 600_000, 'hampir habis: tetap ada jeda supaya tidak diminta terus');
  assert.equal(expiryOf({ audio: [{ url: 'https://x/a' }], video: [] }, now), now + 4 * 3600_000);
});
