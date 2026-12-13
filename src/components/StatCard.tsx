import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

type StatTone = 'brand' | 'emerald' | 'amber' | 'slate';

const TONE_CLASSES: Record<StatTone, string> = {
  brand: 'bg-brand-50 text-brand-600',
  emerald: 'bg-emerald-50 text-emerald-600',
  amber: 'bg-amber-50 text-amber-600',
  slate: 'bg-slate-100 text-slate-600',
};

interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  icon?: LucideIcon;
  tone?: StatTone;
}

export function StatCard({ label, value, hint, icon: Icon, tone = 'brand' }: StatCardProps) {
  return (
    <div className="card-tight flex items-center gap-3.5 p-4">
      {Icon && (
        <div
          className={cn(
            'grid h-11 w-11 shrink-0 place-items-center rounded-xl',
            TONE_CLASSES[tone],
          )}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
      )}
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        <p className="tabular mt-0.5 truncate text-xl font-extrabold leading-tight text-slate-900">
          {value}
        </p>
        {hint && <p className="mt-0.5 truncate text-xs text-slate-400">{hint}</p>}
      </div>
    </div>
  );
}
