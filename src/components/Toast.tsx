import { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, X, type LucideIcon } from 'lucide-react';

type ToastTone = 'success' | 'error' | 'info';

const TONE_ICONS: Record<ToastTone, LucideIcon> = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
};

const TONE_CLASSES: Record<ToastTone, string> = {
  success: 'bg-emerald-50 text-emerald-600',
  error: 'bg-rose-50 text-rose-600',
  info: 'bg-brand-50 text-brand-600',
};

interface ToastProps {
  message: string | null;
  tone?: ToastTone;
  onClose?: () => void;
}

export function Toast({ message, tone = 'success', onClose }: ToastProps) {
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => {
      onClose?.();
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [message, onClose]);

  if (!message) return null;

  const Icon = TONE_ICONS[tone];

  return (
    <div
      role="status"
      aria-live="polite"
      className="card-tight fixed bottom-20 right-4 z-50 flex max-w-[calc(100vw-2rem)] items-center gap-3 p-3.5 pr-2 shadow-soft lg:bottom-6"
    >
      <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${TONE_CLASSES[tone]}`}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <p className="text-sm font-medium text-slate-800">{message}</p>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar aviso"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
