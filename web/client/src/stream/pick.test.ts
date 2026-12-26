import { describe, expect, it } from 'vitest';
import type { VideoSource } from './api';
import { autoTarget, lowerSource, qualitiesOf, rankSources, serverGroups, tier } from './pick';

const s = (label: string, quality: string, x: Partial<VideoSource> = {}): VideoSource => ({ label, quality, type: 'mp4', url: `/${x.from ?? ''}${label}/${quality}`, ok: true, ...x });
const names = (l: VideoSource[]) => l.map((x) => `${x.from ?? ''}${x.label} ${x.quality}`);

describe('memilih server video', () => {
  const list = [s('A', '1080p'), s('A', '720p'), s('A', '480p'), s('B', '360p'), s('X', 'Auto', { type: 'embed', ok: undefined }), s('C', '720p', { from: 'Lain' })];
  it('otomatis mulai dari kualitas yang cocok dengan sinyal, bukan selalu tertinggi', () => {
    expect(names(rankSources(list, 0, 720))).toEqual(['A 720p', 'A 480p', 'B 360p', 'A 1080p', 'LainC 720p', 'X Auto']);
    expect(names(rankSources(list, 0, 480))[0]).toBe('A 480p');
  });
  it('pilihan pemakai menang, yang terbukti jalan sebelum yang belum pasti', () => {
    expect(names(rankSources(list, 1080, 480))[0]).toBe('A 1080p');
    expect(names(rankSources([s('A', '720p', { ok: undefined }), s('B', '480p')], 0, 720))[0]).toBe('B 480p');
  });
  it('daftar putar yang menyesuaikan sendiri didahulukan di mode otomatis', () => {
    const h = s('H', '1080p', { type: 'hls', heights: [1080, 720, 480] });
    expect(names(rankSources([...list, h], 0, 720))[0]).toBe('H 1080p');
    expect(names(rankSources([...list, h], 480, 720))[0]).toBe('A 480p');
  });
  it('turun satu tingkat di server yang sama dulu', () => {
    expect(names([lowerSource(list, list[0])!])).toEqual(['A 720p']);
    expect(names([lowerSource(list, list[2])!])).toEqual(['B 360p']);
    expect(lowerSource(list, list[3])).toBeUndefined();
  });
  it('kualitas awal menurut sinyal dan layar', () => {
    expect(autoTarget({ screen: 1080 })).toBe(720);
    expect(autoTarget({ screen: 1080, downlink: 10 })).toBe(1080);
    expect(autoTarget({ screen: 800, downlink: 10 })).toBe(720);
    expect(autoTarget({ screen: 1080, downlink: 1.5, effectiveType: '4g' })).toBe(480);
    expect(autoTarget({ screen: 1080, downlink: 10, saveData: true })).toBe(480);
    expect(autoTarget({ screen: 1080, downlink: 10, cap: 360 })).toBe(360);
  });
  it('menu dikelompokkan per server', () => {
    expect(serverGroups(list).map((g) => [g.name, g.heights])).toEqual([['A', [1080, 720, 480]], ['B', [360]], ['Lain · C', [720]]]);
    expect(qualitiesOf(list, [240])).toEqual([1080, 720, 480, 360, 240]);
    expect([tier(1920, 804), tier(640, 360), tier(0, 480)]).toEqual([1080, 360, 480]);
  });
});
