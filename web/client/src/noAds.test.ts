import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Penjaga: Freease tanpa iklan. Player YouTube resmi bisa menayangkan iklan, jadi hanya boleh ada di OFFICIAL dan
// hanya jalan sesudah pengguna setuju; skrip jaringan iklan tidak boleh sama sekali. Iframe hanya untuk pemutar cadangan dan wajib memakai sandbox SANDBOX.
const OFFICIAL = 'src/player/resmi.ts';
const FORBIDDEN = [
  /youtube(-nocookie)?\.com\/(embed|iframe_api|player_api)/i,
  // Iframe cuma boleh ber-sandbox yang mengunci pop-up, pengalihan halaman, unduhan, formulir & dialog.
  /<iframe(?![^\n]*sandbox=\{SANDBOX\})/i,
  /SANDBOX = ['"][^'"]*allow-(popups|top-navigation|downloads|forms|modals|pointer-lock|storage-access)/i,
  /sandbox=["']/i,
  /createElement\(\s*['"]iframe['"]/i,
  /doubleclick\.net|googlesyndication|adsbygoogle|googleadservices|googletagservices|google_ad|adservice\.google/i,
  /\bima3\.js\b|imasdk|\bvast\b.*\bxml\b/i,
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (f === 'node_modules' || f === 'dist') return [];
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|jsx?|mjs|css|html)$/.test(f) && !/\.test\.[tj]s$/.test(f) ? [p] : [];
  });
}

describe('100% tanpa iklan', () => {
  it('player YouTube resmi hanya dipakai kalau pengguna memilihnya', () => {
    expect(readFileSync('src/lib/settings.ts', 'utf8')).toMatch(/ytPlayer: 'ask',/);
    const p = readFileSync('src/player/player.ts', 'utf8');
    expect(p).toMatch(/const own = ytPlayer === 'on' &&/);
    const calls = p.split('\n').filter((l) => /startOfficial\(/.test(l) && !/^function/.test(l));
    expect(calls).toHaveLength(2);
    expect(calls.every((l) => /\bown\)/.test(l))).toBe(true);
  });

  it('tidak ada iframe lain atau skrip iklan', () => {
    const bad: string[] = [];
    for (const f of [...files('src'), 'index.html', 'vite.config.ts', ...files('../server/src')]) {
      readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        for (const re of FORBIDDEN) if (re.test(line) && !(f === OFFICIAL && re === FORBIDDEN[0])) bad.push(`${f}:${i + 1} ${line.trim().slice(0, 100)}`);
      });
    }
    expect(bad).toEqual([]);
  });

  it('sandbox iframe benar-benar dipakai & tidak melonggarkan pop-up/unduhan', () => {
    const w = readFileSync('src/stream/Player.tsx', 'utf8');
    const v = w.match(/const SANDBOX = '([^']*)'/)?.[1] ?? '';
    expect(v.split(/\s+/).sort()).toEqual(['allow-presentation', 'allow-same-origin', 'allow-scripts']);
    expect((w.match(/<iframe/g) ?? []).length).toBe(1);
    expect((w.match(/<iframe[^>]*sandbox=\{SANDBOX\}/g) ?? []).length).toBe(1);
    // Iframe lain di halaman Stream mana pun harus lewat pemutar itu.
    for (const f of readdirSync('src/stream', { recursive: true }) as string[]) if (/\.tsx$/.test(f) && f !== 'Player.tsx') expect(readFileSync(`src/stream/${f}`, 'utf8')).not.toMatch(/<iframe/);
  });
});
