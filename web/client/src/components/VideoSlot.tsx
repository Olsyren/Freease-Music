import { useLayoutEffect, useRef } from 'react';
import { pageZoom } from '../lib/zoom';

/**
 * Elemen video (audio/video lokal atau player YouTube) tidak dipindah-pindah di DOM — iframe akan
 * dimuat ulang kalau dipindah. Komponen ini hanya menjadi "tempat": host video ditempatkan tepat di atasnya.
 */
export function VideoSlot({ host, className, style }: { host: HTMLElement; className?: string; style?: React.CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    let raf = 0;
    const place = () => {
      const r = el.getBoundingClientRect(), z = pageZoom();
      // Di dalam layar yang bisa digulir: yang keluar dari jendelanya dipotong, tidak menimpa bilah di atasnya.
      const box = el.closest('.np-scroll')?.getBoundingClientRect();
      const over = box ? [Math.max(0, box.top - r.top), Math.max(0, r.bottom - box.bottom)].map((v) => v / z) : [0, 0];
      host.style.clipPath = over[0] || over[1] ? `inset(${over[0]}px 0 ${over[1]}px 0)` : '';
      host.style.visibility = box && (r.bottom <= box.top || r.top >= box.bottom) ? 'hidden' : '';
      Object.assign(host.style, { left: `${r.left / z}px`, top: `${r.top / z}px`, width: `${r.width / z}px`, height: `${r.height / z}px` });
    };
    host.classList.add('placed');
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    const loop = () => { place(); raf = requestAnimationFrame(loop); };
    // Ikuti animasi/scroll sebentar setelah muncul.
    raf = requestAnimationFrame(loop);
    const stop = setTimeout(() => cancelAnimationFrame(raf), 600);
    // Sesudah itu tata letak masih bisa bergeser tanpa kabar apa pun (font baru termuat, judul jadi dua baris).
    const slow = setInterval(place, 250);
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
      clearTimeout(stop);
      clearInterval(slow);
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
      host.classList.remove('placed');
      host.removeAttribute('style');
    };
  }, [host]);
  return <div ref={ref} className={className} style={{ background: '#000', ...style }} />;
}
