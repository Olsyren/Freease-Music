import { expect, it } from 'vitest';
import { romanize } from './romanize';

// Kasus yang sama dengan RomanizerTest.kt di aplikasi Android.
it('cara baca latin: Korea, Jepang, dan yang sengaja dilewati', () => {
  for (const [a, b] of [
    ['사랑해', 'saranghae'], ['안녕하세요', 'annyeonghaseyo'], ['먹어', 'meogeo'], ['좋아', 'joa'], ['읽어', 'ilgeo'], ['있어', 'isseo'], ['할래', 'hallae'],
    ['Baby 너를 사랑해', 'Baby neoreul saranghae'], ['채영이가 좋아하는 랜덤게임', 'chaeyeongiga joahaneun raendeomgeim'],
    ['ありがとう', 'arigatou'], ['ちょっと', 'chotto'], ['きゃりーぱみゅぱみゅ', 'kyariipamyupamyu'], ['ファン', 'fan'], ['パーティー', 'paatii'], ['まっちゃ', 'matcha'], ['こんや', "kon'ya"],
    ['東京の空', null], ['Look at the stars', null], ['Perjalanan membawamu', null],
  ] as const) expect(romanize(a), a).toBe(b);
});
