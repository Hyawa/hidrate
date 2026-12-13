import { Droplets, Loader2 } from 'lucide-react';

interface GlassButtonProps {
  amountMl: number;
  onAdd: () => void | Promise<void>;
  disabled?: boolean;
  loading?: boolean;
}

export function GlassButton({ amountMl, onAdd, disabled, loading }: GlassButtonProps) {
  const isDisabled = Boolean(disabled || loading);

  return (
    <button
      type="button"
      disabled={isDisabled}
      aria-busy={loading ? true : undefined}
      onClick={() => {
        if (isDisabled) return;
        void onAdd();
      }}
      className="flex h-16 w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-brand-600 to-cyan-500 text-base font-bold text-white shadow-ring transition hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none"
    >
      {loading ? (
        <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
      ) : (
        <Droplets className="h-6 w-6" aria-hidden="true" />
      )}
      {loading ? 'Registrando…' : `Bebi ${amountMl} ml`}
    </button>
  );
}
