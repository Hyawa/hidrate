import { useId } from 'react';

interface ProgressRingProps {
  totalMl: number;
  goalMl: number;
  glassSizeMl?: number;
  size?: number;
}

export function ProgressRing({ totalMl, goalMl, glassSizeMl, size = 200 }: ProgressRingProps) {
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const stroke = 12;
  const center = size / 2;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  const safeTotal = Math.max(0, Math.round(totalMl));
  const safeGoal = Math.max(0, Math.round(goalMl));
  const rawPercentage = safeGoal > 0 ? (safeTotal / safeGoal) * 100 : 0;
  const percentage = Math.round(rawPercentage);
  const fraction = Math.min(1, Math.max(0, safeGoal > 0 ? safeTotal / safeGoal : 0));
  const reached = safeGoal > 0 && safeTotal >= safeGoal;

  const glasses = glassSizeMl && glassSizeMl > 0 ? Math.floor(safeTotal / glassSizeMl) : null;
  const remaining = Math.max(0, safeGoal - safeTotal);

  const ariaLabel = reached
    ? `Meta atingida: ${safeTotal} de ${safeGoal} ml (${percentage}%)`
    : `${percentage}% da meta diária: ${safeTotal} de ${safeGoal} ml`;

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      className="relative mx-auto shrink-0"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        style={{ transform: 'rotate(-90deg)' }}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0ea5e9" />
            <stop offset="100%" stopColor="#22d3ee" />
          </linearGradient>
        </defs>
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth={stroke}
        />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - fraction)}
          className="transition-[stroke-dashoffset] duration-700 ease-out"
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
        <p className="tabular text-4xl font-extrabold leading-none text-slate-900 sm:text-5xl">
          {percentage}%
        </p>
        <p className="tabular mt-2 text-sm font-medium text-slate-500">de {safeGoal} ml</p>
        {reached ? (
          <p className="mt-1.5 text-sm font-bold text-emerald-600">Meta atingida 🎉</p>
        ) : glasses !== null ? (
          <p className="tabular mt-1.5 text-xs font-medium text-slate-400">
            {glasses} {glasses === 1 ? 'copo' : 'copos'} · faltam {remaining} ml
          </p>
        ) : (
          <p className="tabular mt-1.5 text-xs font-medium text-slate-400">
            faltam {remaining} ml
          </p>
        )}
      </div>
    </div>
  );
}
