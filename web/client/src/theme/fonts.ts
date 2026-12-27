// Huruf dari server sendiri (tidak ada permintaan ke Google Fonts). Berkas huruf judul baru diunduh saat temanya dipakai.
import type { OwnFont } from '../lib/settings';
import '@fontsource-variable/plus-jakarta-sans/index.css';
import '@fontsource-variable/mona-sans/wdth.css';
import '@fontsource-variable/red-hat-display/index.css';
import '@fontsource-variable/unbounded/index.css';
import '@fontsource/marcellus/index.css';
import '@fontsource/caprasimo/index.css';
import '@fontsource-variable/josefin-sans/wght.css';
import '@fontsource/tilt-neon/index.css';
import '@fontsource/kiwi-maru/latin-500.css';
import '@fontsource/kiwi-maru/latin-ext-500.css';
import '@fontsource/young-serif/index.css';
import '@fontsource-variable/pixelify-sans/wght.css';
import '@fontsource-variable/shantell-sans/wght.css';

/** Huruf judul untuk tema buatan sendiri: [nama di layar, keluarga huruf, tebal, lebar, rapat, ukuran]. */
export const OWN_FONTS: Record<OwnFont, [string, string, number, string, string, number]> = {
  mona: ['Mona', "'Mona Sans Variable'", 700, '112%', '-.022em', 1],
  redhat: ['Red Hat', "'Red Hat Display Variable'", 800, '100%', '-.03em', 1.04],
  unbounded: ['Unbounded', "'Unbounded Variable'", 560, '100%', '-.035em', 0.84],
  josefin: ['Josefin', "'Josefin Sans Variable'", 600, '100%', '-.012em', 1.12],
  tilt: ['Neon', "'Tilt Neon'", 400, '100%', '0em', 1.08],
  marcellus: ['Marcellus', "'Marcellus'", 400, '100%', '.002em', 1.08],
  young: ['Young Serif', "'Young Serif'", 400, '100%', '-.012em', 1],
  caprasimo: ['Caprasimo', "'Caprasimo'", 400, '100%', '-.01em', 1.02],
  kiwi: ['Kiwi Maru', "'Kiwi Maru'", 500, '100%', '-.02em', 0.98],
  shantell: ['Shantell', "'Shantell Sans Variable'", 800, '100%', '-.02em', 1],
  pixel: ['Piksel', "'Pixelify Sans Variable'", 600, '100%', '0em', 1.12],
};
