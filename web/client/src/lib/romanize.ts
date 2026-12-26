// Cara baca latin untuk lirik Korea (Revised Romanization dengan sambung bunyi dasar) dan Jepang (romaji untuk
// kana), sama dengan aplikasi Android. Tanpa internet. Baris berkanji dilewati: butuh kamus besar, dan lebih baik
// tidak ditampilkan daripada salah baca.
const INITIAL = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const VOWEL = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
const FINAL = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'p', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];
/** Konsonan akhir sebelum suku berawalan ㅇ: [sisa di suku ini, bunyi yang pindah ke suku berikut]. */
const LIAISON = ['|', '|g', '|kk', 'k|s', '|n', 'n|j', 'n|', '|d', '|r', 'l|g', 'l|m', 'l|b', 'l|s', 'l|t', 'l|p', 'l|', '|m', '|b', 'p|s', '|s', '|ss', 'ng|', '|j', '|ch', '|k', '|t', '|p', '|'].map((x) => x.split('|'));
const SILENT = 11, RIEUL = 5, FINAL_RIEUL = 8, FINAL_NG = 21;

function hangul(word: string): string {
  const syl = [...word].map((c) => { const i = c.charCodeAt(0) - 0xac00; return [Math.floor(i / 588), Math.floor((i % 588) / 28), i % 28]; });
  let out = '';
  let carried: string | null = null;
  syl.forEach(([l, v, t], k) => {
    out += carried ?? (l === RIEUL && k > 0 && syl[k - 1][2] === FINAL_RIEUL ? 'l' : INITIAL[l]);
    carried = null;
    out += VOWEL[v];
    if (!t) return;
    if (syl[k + 1]?.[0] === SILENT && t !== FINAL_NG) {
      out += LIAISON[t][0];
      carried = LIAISON[t][1];
    } else out += FINAL[t];
  });
  return out;
}

const KANA = new Map<string, string>();
for (const r of ('あa いi うu えe おo かka きki くku けke こko さsa しshi すsu せse そso たta ちchi つtsu てte とto なna にni ぬnu ねne のno はha ひhi ふfu へhe ほho '
  + 'まma みmi むmu めme もmo やya ゆyu よyo らra りri るru れre ろro わwa ゐi ゑe をo んn がga ぎgi ぐgu げge ごgo ざza じji ずzu ぜze ぞzo だda ぢji づzu でde どdo '
  + 'ばba びbi ぶbu べbe ぼbo ぱpa ぴpi ぷpu ぺpe ぽpo ゔvu ぁa ぃi ぅu ぇe ぉo ゃya ゅyu ょyo ゎwa').split(' ')) {
  KANA.set(r[0], r.slice(1));
  KANA.set(String.fromCharCode(r.charCodeAt(0) + 0x60), r.slice(1)); // padanan katakana
}

function kana(text: string): string {
  let out = '';
  let double = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === 'っ' || c === 'ッ') { double = true; continue; }
    if (c === 'ー') { out += /[aiueo](?=[^aiueo]*$)/.exec(out)?.[0] ?? ''; continue; }
    let r = KANA.get(c);
    if (r === undefined) { double = false; out += c; continue; }
    const n = text[i + 1] ?? '';
    if (/[ゃゅょャュョ]/.test(n) && r.endsWith('i') && r.length > 1) {
      const y = KANA.get(n)!;
      r = r.slice(0, -1) + (/^(shi|chi|ji)$/.test(r) ? y.slice(1) : y);
      i++;
    } else if (/[ぁぃぅぇぉァィゥェォ]/.test(n) && (r.length > 1 || r === 'u')) {
      r = (r === 'u' ? 'w' : r.slice(0, -1)) + KANA.get(n)!;
      i++;
    }
    if (r === 'n' && /^[aiueoy]/.test(KANA.get(text[i + 1] ?? '') ?? '')) r = "n'";
    if (double && !/^[aiueon]/.test(r)) out += r.startsWith('ch') ? 't' : r[0];
    double = false;
    out += r;
  }
  return out;
}

/** Cara baca latin [line], atau null kalau tidak ada yang perlu/bisa dibaca latin. */
export function romanize(line: string): string | null {
  const hasKana = /[ぁ-ゖァ-ヺー]/.test(line);
  if (!hasKana && !/[가-힣]/.test(line)) return null;
  if (hasKana && /[一-鿿㐀-䶿]/.test(line)) return null;
  const s = kana(line.replace(/[가-힣]+/g, hangul)).replace(/\s+/g, ' ').trim();
  return s && s !== line.trim() ? s : null;
}
