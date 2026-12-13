import { CalendarDays } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '@/components/EmptyState';
import { formatDayLabel } from '@/lib/metrics';
import type { DayBucket } from '@/lib/types';

interface DailyChartProps {
  data: DayBucket[];
  height?: number;
}

interface ChartTooltipEntry {
  payload: DayBucket;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: ChartTooltipEntry[];
  label?: string;
}

function ChartTooltip({ active, payload, label }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const day = payload[0].payload;
  const dateLabel = label ? formatDayLabel(label) : '';
  const pct = Math.round(day.percentage);

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-soft">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{dateLabel}</p>
      <p className="tabular mt-1 text-sm font-bold text-slate-900">{day.totalMl} ml</p>
      <p className="tabular text-xs text-slate-500">
        {pct}% da meta · {day.intakeCount} {day.intakeCount === 1 ? 'copo' : 'copos'}
      </p>
    </div>
  );
}

function barColor(day: DayBucket): string {
  if (day.percentage >= 100) return '#10b981';
  if (day.percentage >= 50) return '#0ea5e9';
  return '#93d8ff';
}

function formatYAxis(value: number): string {
  if (value >= 1000) {
    const liters = value / 1000;
    const formatted = Number.isInteger(liters)
      ? String(liters)
      : liters.toFixed(1).replace('.', ',');
    return `${formatted}L`;
  }
  return String(value);
}

export function DailyChart({ data, height = 240 }: DailyChartProps) {
  if (data.length === 0) {
    return (
      <EmptyState
        icon={CalendarDays}
        title="Sem dados ainda"
        description="Registre sua primeira ingestão para ver o gráfico de consumo aqui."
      />
    );
  }

  const goalMl = data[0]?.goalMl ?? 0;
  const maxTotal = data.reduce((max, day) => Math.max(max, day.totalMl), 0);
  const yMax = Math.max(maxTotal, goalMl, 1);

  return (
    <div
      className="w-full"
      style={{ height }}
      role="img"
      aria-label={`Gráfico de barras do consumo diário em mililitros dos últimos ${data.length} dias, com linha de referência da meta de ${goalMl} ml`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 12, right: 8, bottom: 0, left: 0 }} barCategoryGap="30%">
          <CartesianGrid vertical={false} stroke="#e2e8f0" strokeDasharray="3 3" />
          <XAxis
            dataKey="date"
            tickFormatter={(value: string) => formatDayLabel(value)}
            tick={{ fontSize: 11, fill: '#94a3b8' }}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
            minTickGap={24}
          />
          <YAxis
            width={40}
            domain={[0, yMax]}
            tickFormatter={formatYAxis}
            tick={{ fontSize: 11, fill: '#94a3b8' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f1f5f9' }} />
          <ReferenceLine
            y={goalMl}
            stroke="#fb7185"
            strokeDasharray="4 4"
            label={{ value: 'meta', position: 'insideTopLeft', fill: '#fb7185', fontSize: 11 }}
          />
          <Bar dataKey="totalMl" name="Consumo" barSize={22} radius={[6, 6, 0, 0]}>
            {data.map((day) => (
              <Cell key={day.date} fill={barColor(day)} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
