import { addMinutes, startOfDay } from 'date-fns';
import type { Settings } from './types';
import { atClock, dayKey, formatClock, parseClock } from './time';

export interface SchedulerSettings {
  dailyGoalMl: number;
  glassSizeMl: number;
  intervalMinutes: number;
  windowStart: string;
  windowEnd: string;
  skipWhenGoalMet: boolean;
}

export interface PlannedReminder {
  /** Identificador estável do slot, ex.: reminder-2026-12-12-0 */
  id: string;
  /** id numérico estável para APIs nativas (Android/iOS) */
  notificationId: number;
  at: Date;
  index: number;
}

export interface SchedulePlan {
  reminders: PlannedReminder[];
  effectiveIntervalMinutes: number;
  reminderCount: number;
  windowMinutes: number;
  complete: boolean;
}

/** Limite prático para não estourar limites de notificações do iOS/Android. */
export const MAX_REMINDERS = 64;

/**
 * Calcula os horários do dia conforme docs/SPECS.md §8.
 *
 * N = ceil(meta / copo)
 * intervalo efetivo = min(intervalo configurado, floor(janela / N))
 * horários = início + i * intervalo efetivo, i = 0..N-1
 */
export function planDay(
  settings: SchedulerSettings,
  date: Date,
  consumedMl = 0,
): SchedulePlan {
  const windowStart = parseClock(settings.windowStart);
  const windowEnd = parseClock(settings.windowEnd);
  const window = windowStart != null && windowEnd != null ? Math.max(0, windowEnd - windowStart) : 0;

  const goal = Math.max(0, Math.floor(settings.dailyGoalMl));
  const glass = Math.max(1, Math.floor(settings.glassSizeMl));
  const rawCount = goal > 0 ? Math.ceil(goal / glass) : 0;
  const reminderCount = Math.min(MAX_REMINDERS, rawCount);
  const complete =
    settings.skipWhenGoalMet && goal > 0 && consumedMl >= goal;

  if (window <= 0 || reminderCount === 0) {
    return {
      reminders: [],
      effectiveIntervalMinutes: 0,
      reminderCount,
      windowMinutes: window,
      complete,
    };
  }

  const configuredInterval = Math.max(1, Math.floor(settings.intervalMinutes) || 60);
  const fitInterval = Math.floor(window / reminderCount);
  const effectiveIntervalMinutes = Math.max(1, Math.min(configuredInterval, fitInterval || 1));
  const start = atClock(date, settings.windowStart);

  const reminders: PlannedReminder[] = complete
    ? []
    : Array.from({ length: reminderCount }, (_, index) => {
        const at = addMinutes(start, index * effectiveIntervalMinutes);
        const id = `reminder-${dayKey(date)}-${index}`;
        return { id, notificationId: notificationIdFor(id), at, index };
      });

  return {
    reminders,
    effectiveIntervalMinutes,
    reminderCount,
    windowMinutes: window,
    complete,
  };
}

export function planFromSettings(settings: Settings, date: Date, consumedMl = 0): SchedulePlan {
  return planDay(settings, date, consumedMl);
}

/** Primeiro lembrete estritamente após `now`. */
export function nextReminder(
  reminders: PlannedReminder[],
  now: Date,
): PlannedReminder | null {
  return reminders.find((reminder) => reminder.at.getTime() > now.getTime()) ?? null;
}

export function upcomingReminders(
  reminders: PlannedReminder[],
  now: Date,
): PlannedReminder[] {
  return reminders.filter((reminder) => reminder.at.getTime() > now.getTime());
}

export function msUntilNext(reminders: PlannedReminder[], now: Date): number | null {
  const next = nextReminder(reminders, now);
  return next ? next.at.getTime() - now.getTime() : null;
}

/** Resume o cronograma em texto curto para a tela de configurações. */
export function summarizeSchedule(plan: SchedulePlan): string {
  if (plan.complete) return 'Meta de hoje atingida — lembretes pausados.';
  if (plan.reminders.length === 0) return 'Sem lembretes programados para hoje.';
  const first = plan.reminders[0].at;
  const last = plan.reminders[plan.reminders.length - 1].at;
  return `${plan.reminders.length} lembretes, das ${formatClock(
    first.getHours() * 60 + first.getMinutes(),
  )} às ${formatClock(last.getHours() * 60 + last.getMinutes())}, a cada ${plan.effectiveIntervalMinutes} min.`;
}

export function scheduleFingerprint(settings: SchedulerSettings, date: Date, consumedMl: number): string {
  return [
    dayKey(date),
    settings.dailyGoalMl,
    settings.glassSizeMl,
    settings.intervalMinutes,
    settings.windowStart,
    settings.windowEnd,
    settings.skipWhenGoalMet ? 1 : 0,
    consumedMl >= settings.dailyGoalMl ? 1 : 0,
  ].join('|');
}

/**
 * Hash FNV-1a positivo de 31 bits. Necessário porque Android/iOS usam ids
 * numéricos inteiros nas notificações locais.
 */
export function notificationIdFor(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % 0x7fffffff;
}

/** Início do dia local, usado para agrupar ingestões. */
export function dayStart(date: Date): Date {
  return startOfDay(date);
}
