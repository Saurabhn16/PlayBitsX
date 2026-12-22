import { create } from 'zustand';
import { cn } from '../utilities/format';

type Tone = 'info' | 'success' | 'error';

interface Toast {
  id: number;
  message: string;
  tone: Tone;
}

interface ToastState {
  toasts: Toast[];
  push(message: string, tone?: Tone): void;
  dismiss(id: number): void;
}

let nextId = 1;

export const useToasts = create<ToastState>((set, get) => ({
  toasts: [],
  push(message, tone = 'info') {
    const id = nextId++;
    set({ toasts: [...get().toasts.slice(-3), { id, message, tone }] });
    setTimeout(() => get().dismiss(id), 4000);
  },
  dismiss(id) {
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
}));

export const toast = {
  info: (m: string) => useToasts.getState().push(m, 'info'),
  success: (m: string) => useToasts.getState().push(m, 'success'),
  error: (m: string) => useToasts.getState().push(m, 'error'),
};

export function Toaster() {
  const { toasts, dismiss } = useToasts();
  return (
    <div
      className={cn(
        'pointer-events-none fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 flex flex-col gap-2 sm:inset-x-auto sm:right-4 sm:w-80 md:bottom-4',
        // Phones: stay clear of a page's own controls above the tab bar.
        'max-md:[body:has([data-bottom-controls])_&]:bottom-[calc(10rem+env(safe-area-inset-bottom))]',
      )}
    >
      {toasts.map((t) => (
        <button
          key={t.id}
          onClick={() => dismiss(t.id)}
          className={cn(
            'pointer-events-auto rounded-xl border px-4 py-3 text-left text-sm shadow-xl backdrop-blur animate-pop',
            t.tone === 'error' && 'border-rose-500/40 bg-rose-950/90 text-rose-100',
            t.tone === 'success' && 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100',
            t.tone === 'info' && 'border-line bg-surface-2/95 text-ink',
          )}
        >
          {t.message}
        </button>
      ))}
    </div>
  );
}
