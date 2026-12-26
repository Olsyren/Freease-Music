import { create } from 'zustand';

interface ToastAction { label: string; run: () => void }
interface ToastState {
  message: string | null;
  action: ToastAction | null;
  key: number;
  show: (m: string, action?: ToastAction | null) => void;
}

export const useToast = create<ToastState>((set) => ({
  message: null,
  action: null,
  key: 0,
  show: (m, action = null) => set((s) => ({ message: m, action, key: s.key + 1 })),
}));

/** Pesan singkat; `action` menambah satu tombol (mis. "Batalkan"). */
export const toast = (m: string, action?: ToastAction) => useToast.getState().show(m, action);
