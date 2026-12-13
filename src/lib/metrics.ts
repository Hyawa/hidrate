import { format, subDays } from 'date-fns';
import type { DayBucket, Intake } from './types';
import { dayKey } from './time';

export interface IntakeLike {
  consumedAt: string;
  amountMl: number;
}

export function totalMl(intakes: IntakeLike[]): number {
  return intakes.reduce((sum, intake) => sum + Math.max(0, Math.round(intake.amountMl)), 0);
}

export function percentage(total: number, goal: number): number {
  if (!Number.isFinite(total) || !Number.isFinite(goal) || goal <= 0) return 0;
  return (total / goal) * 100;
}

export function groupByDay(intakes: IntakeLike[]): Map<string, IntakeLike[]> {
  const map = new Map<string, IntakeLike[]>();
  for (const intake of intakes) {
    const key = dayKey(new Date(intake.consumedAt));
    const bucket = map.get(key);
    if (bucket) bucket.push(intake);
    else map.set(key, [intake]);
  }
  return map;
}

/**
 * Série diária contínua terminando em `endDate`, incluindo dias sem ingestão.
 * A ordem é cronológica (mais antigo primeiro), ideal para gráficos.
 */
export function dailySeries(
  intakes: IntakeLike[],
  endDate: Date,
  days: number,
  goalMl: number,
): DayBucket[] {
  const grouped = groupByDay(intakes);
  const safeDays = Math.max(1, Math.floor(days));
  const series: DayBucket[] = [];

  for (let offset = safeDays - 1; offset >= 0; offset -= 1) {
    const date = subDays(endDate, offset);
    const key = dayKey(date);
    const dayIntakes = grouped.get(key) ?? [];
    const total = totalMl(dayIntakes);
    series.push({
      date: key,
      totalMl: total,
      goalMl,
      intakeCount: dayIntakes.length,
      percentage: percentage(total, goalMl),
    });
  }

  return series;
}

/**
 * Sequência de dias consecutivos com meta atingida.
 * Se hoje ainda não bateu a meta, a sequência é contada a partir de ontem,
 * para não "zerar" o streak durante o dia.
 */
export function currentStreak(
  series: DayBucket[],
  goalMl: number,
  today: Date,
): number {
  const byDate = new Map(series.map((day) => [day.date, day]));
  let cursor = today;
  const todayBucket = byDate.get(dayKey(today));

  if (!todayBucket || todayBucket.totalMl < goalMl) {
    cursor = subDays(today, 1);
  }

  let streak = 0;
  // Limite defensivo contra séries gigantes.
  for (let i = 0; i < 3660; i += 1) {
    const bucket = byDate.get(dayKey(cursor));
    if (!bucket || bucket.totalMl < goalMl) break;
    streak += 1;
    cursor = subDays(cursor, 1);
  }
  return streak;
}

export function averageMl(series: DayBucket[]): number {
  if (series.length === 0) return 0;
  return series.reduce((sum, day) => sum + day.totalMl, 0) / series.length;
}

export function bestDay(series: DayBucket[]): DayBucket | null {
  if (series.length === 0) return null;
  return series.reduce((best, day) => (day.totalMl > best.totalMl ? day : best), series[0]);
}

/** Agrupa ingestões por dia e devolve totais em ordem decrescente (mais novo primeiro). */
export function totalsByDayDesc(intakes: IntakeLike[], goalMl: number): DayBucket[] {
  const grouped = groupByDay(intakes);
  return [...grouped.entries()]
    .map(([date, dayIntakes]) => {
      const total = totalMl(dayIntakes);
      return {
        date,
        totalMl: total,
        goalMl,
        intakeCount: dayIntakes.length,
        percentage: percentage(total, goalMl),
      };
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function formatDayLabel(date: string): string {
  return format(new Date(`${date}T12:00:00`), 'dd/MM');
}

export function sortIntakesDesc(intakes: Intake[]): Intake[] {
  return [...intakes].sort(
    (a, b) => new Date(b.consumedAt).getTime() - new Date(a.consumedAt).getTime(),
  );
}
