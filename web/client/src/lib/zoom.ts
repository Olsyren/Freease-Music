/** Perbesaran halaman di layar sangat lebar (styles.css). Ukuran dari getBoundingClientRect sudah termasuk
 *  perbesaran ini, sedangkan `left`/`width` di style belum — bagi dulu sebelum dipasang. */
export const pageZoom = () => (document.documentElement as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || 1;
