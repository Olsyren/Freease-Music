// Latar momen: klip resmi yang benar, bagian yang benar, dan gambar diam dikenali.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bestMoment, clipScore, isStill } from '../src/moment.js';
import { mapMusicItem, mapVideo, parseDuration } from '../src/youtube.js';

const lagu = { id: 'a', title: 'Hati-Hati di Jalan', artist: 'Tulus', duration: 242 };
const v = (title, artist, duration = 262) => ({ title, artist, duration });

test('klip resmi menang; lirik, cover, dan video lain ditolak', () => {
  const resmi = clipScore(lagu, v('TULUS - Hati-Hati di Jalan (Official Music Video)', 'Tulus'));
  assert.ok(resmi >= 5);
  assert.ok(resmi > clipScore(lagu, v('TULUS - Hati-Hati di Jalan (Official Music Video)', 'Kanal Lain')));
  for (const t of ['TULUS - HATI HATI DI JALAN ( UNOFFICIAL VIDEO LIRYCS )', 'Tulus - Hati-Hati di Jalan (Cover by A)', 'Tulus - Hati-Hati di Jalan karaoke', 'Tulus - Monokrom (Official Music Video)', '1 jam Tulus Hati-Hati di Jalan']) assert.equal(clipScore(lagu, v(t, 'X')), -1, t);
  assert.equal(clipScore(lagu, v('TULUS - Hati-Hati di Jalan (Official Music Video)', 'Tulus', 5000)), -1, 'kompilasi panjang');
});

test('lagu yang judulnya memang "Live" tetap bisa dicarikan', () => {
  assert.ok(clipScore({ title: 'Live Forever', artist: 'Oasis', duration: 270 }, v('Oasis - Live Forever (Official Video)', 'Oasis', 276)) > 3);
});

test('momen: yang menonjol dari sekitarnya, bukan awal lagu yang selalu tertinggi', () => {
  const turun = Array.from({ length: 100 }, (_, i) => (i ? 70 - i * 0.6 : 100));
  const reff = turun.map((x, i) => (Math.abs(i - 40) < 3 ? x + 25 : x));
  const at = bestMoment(reff, 200);
  assert.ok(at >= 72 && at <= 82, String(at));
  assert.equal(bestMoment(turun, 200), 68, 'peta datar: sepertiga lagu');
  assert.equal(bestMoment([], 300), 102);
  assert.equal(bestMoment(reff, 0), 0);
});

test('gambar diam dikenali dari laju datanya', () => {
  const f = (height, tbr, width = Math.round(height * 16 / 9)) => ({ width, height, tbr });
  assert.equal(isStill({ video: [f(480, 82), f(480, 46), f(360, 29)] }), true, 'laju kecil');
  assert.equal(isStill({ video: [f(480, 91, 480), f(360, 53, 360)] }), true, 'persegi');
  assert.equal(isStill({ video: [f(480, 900)], meta: { description: 'Provided to YouTube by X' } }), true);
  assert.equal(isStill({ video: [f(480, 81), f(360, 49.8), f(1080, 2400)] }), false);
  assert.equal(isStill({ video: [] }), false);
});

test('durasi bertitik (tulisan Indonesia) terbaca benar', () => {
  assert.equal(parseDuration('4.30'), 270);
  assert.equal(parseDuration('1.02.03'), 3723);
  assert.equal(parseDuration('3:45'), 225);
  assert.equal(parseDuration('1.234 x ditonton'), 0);
  assert.equal(mapVideo({ id: 'a', title: 'x', duration: { text: '4.30', seconds: 430 } }).duration, 270);
  assert.equal(mapVideo({ id: 'a', title: 'x', duration: { text: '', seconds: 61 } }).duration, 61);
  const kolom = (t) => ({ title: { toString: () => t, runs: [] } });
  assert.equal(mapMusicItem({ id: 'a', flex_columns: [kolom('Roar'), kolom('Katy Perry • PRISM (Deluxe) • 3.44')] }).duration, 224);
});
