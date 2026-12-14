import { addDays, addMinutes, startOfDay } from 'date-fns';
import { atClock, dayKey, formatClock, parseClock } from './time';

export interface SchedulerSettings {
  dailyGoalMl: number;
  glassSizeMl: number;
  intervalMinutes: number;
  /** HH:mm previsto para o primeiro copo do dia. */
  firstGlassTime: string;
  /** HH:mm a partir do qual nenhum lembrete deve tocar. */
  lastReminderTime: string;
  skipWhenGoalMet: boolean;
}

/**
 * `nudge` é o convite para registrar o primeiro copo do dia; `reminder` é um
 * lembrete normal ancorado no primeiro copo já registrado.
 */
export type ReminderKind = 'nudge' | 'reminder';

export interface PlannedReminder {
  /** Identificador estável do slot, ex.: reminder-2026-12-12-0 */
  id: string;
  /** id numérico estável para APIs nativas (Android/iOS) */
  notificationId: number;
  at: Date;
  index: number;
  kind: ReminderKind;
}

/**
 * Origem da âncora do dia: o primeiro copo registrado (`actual`) ou o horário
 * previsto (`predictedMinutes`, mediana do histórico com fallback na config).
 */
export interface DayAnchor {
  actual: Date | null;
  predictedMinutes: number;
}

export interface SchedulePlan {
  reminders: PlannedReminder[];
  /** Início da contagem: primeiro copo real ou horário previsto. */
  anchorAt: Date;
  /** true enquanto a âncora ainda é uma estimativa (sem copo registrado). */
  anchorEstimated: boolean;
  /** Quantidade de avisos gerados (já respeitando o limite de silêncio). */
  reminderCount: number;
  effectiveIntervalMinutes: number;
  /** Slots que ficaram depois de `lastReminderTime` e foram descartados. */
  skippedByLimit: number;
  complete: boolean;
}

/** Limite prático para não estourar limites de notificações do iOS/Android. */
export const MAX_REMINDERS = 64;

/**
 * Quantos dias à frente são agendados no sistema operacional. Isso mantém os
 * lembretes funcionando mesmo se o app não for aberto por alguns dias.
 */
export const SCHEDULE_HORIZON_DAYS = 7;

/**
 * O iOS mantém no máximo 64 notificações locais pendentes por app. Deixamos
 * uma margem para a notificação de teste e para não competir com o limite.
 */
export const MAX_PENDING_REMINDERS = 60;

/** Minutos desde a meia-noite no fuso local. */
export function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

/**
 * Copos antes deste horário (05:00 por padrão) não ancoram a rotina: são a
 * madrugada anterior. Eles continuam contando no total do dia, mas o horário
 * zero dos avisos é o primeiro copo **depois** dessa marca. Se a pessoa
 * configurar um primeiro copo mais cedo, o piso acompanha a configuração.
 */
export const DEFAULT_EARLIEST_ANCHOR_MINUTES = 5 * 60;

/** Piso de horário para um copo virar âncora do dia. */
export function earliestAnchorMinutes(fallbackClock: string): number {
  const configured = parseClock(fallbackClock);
  return configured == null
    ? DEFAULT_EARLIEST_ANCHOR_MINUTES
    : Math.min(DEFAULT_EARLIEST_ANCHOR_MINUTES, configured);
}

/**
 * Horário previsto do primeiro copo: mediana dos primeiros copos recentes.
 * A mediana evita que um dia atípico (acordou cedo/tarde) arraste a previsão.
 * `latestMinutes` descarta horários que deixariam o dia sem nenhum aviso
 * (ex.: um copo isolado às 23:30). Sem histórico, usa o horário configurado.
 */
export function predictedAnchorMinutes(
  history: number[],
  fallbackClock: string,
  latestMinutes?: number,
): number {
  const ceiling =
    typeof latestMinutes === 'number' && Number.isFinite(latestMinutes)
      ? Math.min(24 * 60 - 1, Math.max(0, latestMinutes))
      : 24 * 60 - 1;
  const floor = earliestAnchorMinutes(fallbackClock);

  const valid = history
    .filter((minutes) => Number.isFinite(minutes) && minutes >= floor && minutes <= ceiling)
    .sort((a, b) => a - b);

  if (valid.length === 0) {
    return Math.min(Math.max(parseClock(fallbackClock) ?? 8 * 60, floor), ceiling);
  }

  const middle = Math.floor(valid.length / 2);
  return valid.length % 2 === 0
    ? Math.round((valid[middle - 1] + valid[middle]) / 2)
    : valid[middle];
}

/**
 * Calcula os avisos do dia ancorados no primeiro copo — ver docs/SPECS.md §8.
 *
 * - Sem copo registrado: o slot 0 é o aviso "bora começar?" no horário previsto
 *   e os demais seguem o intervalo normal (mantém cobertura sem abrir o app).
 * - Com copo registrado: ele ocupa o slot 0, então restam `N - 1` avisos, a
 *   partir de `primeiro_copo + intervalo`.
 * - Nada é agendado depois de `lastReminderTime`.
 */
export function planDay(
  settings: SchedulerSettings,
  date: Date,
  consumedMl = 0,
  anchor?: DayAnchor,
): SchedulePlan {
  const predictedMinutes =
    anchor?.predictedMinutes ?? parseClock(settings.firstGlassTime) ?? 8 * 60;
  const actual = anchor?.actual ?? null;

  const goal = Math.max(0, Math.floor(settings.dailyGoalMl));
  const glass = Math.max(1, Math.floor(settings.glassSizeMl));
  const rawCount = goal > 0 ? Math.ceil(goal / glass) : 0;
  const glasses = Math.min(MAX_REMINDERS, rawCount);
  const intervalMinutes = Math.max(1, Math.floor(settings.intervalMinutes) || 60);
  const complete = settings.skipWhenGoalMet && goal > 0 && consumedMl >= goal;

  const anchorAt =
    actual ?? new Date(startOfDay(date).getTime() + predictedMinutes * 60_000);
  const limitAt = atClock(date, settings.lastReminderTime);

  if (complete || glasses === 0) {
    return {
      reminders: [],
      anchorAt,
      anchorEstimated: actual == null,
      reminderCount: 0,
      effectiveIntervalMinutes: intervalMinutes,
      skippedByLimit: 0,
      complete,
    };
  }

  // O primeiro copo já registrado consome o slot 0.
  const startIndex = actual ? 1 : 0;
  const reminders: PlannedReminder[] = [];
  let skippedByLimit = 0;

  for (let index = startIndex; index < glasses; index += 1) {
    const at = addMinutes(anchorAt, index * intervalMinutes);
    if (at.getTime() > limitAt.getTime()) {
      skippedByLimit += 1;
      continue;
    }
    const id = `reminder-${dayKey(date)}-${index}`;
    reminders.push({
      id,
      notificationId: notificationIdFor(id),
      at,
      index,
      kind: actual == null && index === 0 ? 'nudge' : 'reminder',
    });
  }

  return {
    reminders,
    anchorAt,
    anchorEstimated: actual == null,
    reminderCount: reminders.length,
    effectiveIntervalMinutes: intervalMinutes,
    skippedByLimit,
    complete,
  };
}

export interface PendingPlanOptions {
  /** Primeiro copo já registrado hoje (âncora real). */
  actualAnchorAt?: Date | null;
  /** Minutos do primeiro copo previsto (histórico). */
  predictedMinutes?: number;
  horizonDays?: number;
  maxPending?: number;
}

/**
 * Slots de hoje e dos próximos dias que ainda estão no futuro, prontos para
 * serem entregues à API nativa. Hoje usa o primeiro copo real quando existe;
 * os dias seguintes usam o horário previsto e são corrigidos quando o primeiro
 * copo do dia for registrado.
 */
export function planPending(
  settings: SchedulerSettings,
  now: Date,
  consumedMl = 0,
  options: PendingPlanOptions = {},
): PlannedReminder[] {
  const safeHorizon = Math.max(1, Math.floor(options.horizonDays ?? SCHEDULE_HORIZON_DAYS));
  const safeLimit = Math.max(0, Math.floor(options.maxPending ?? MAX_PENDING_REMINDERS));
  const actualAnchorAt = options.actualAnchorAt ?? null;
  const predictedToday =
    options.predictedMinutes ?? parseClock(settings.firstGlassTime) ?? 8 * 60;
  // O primeiro copo de hoje é a melhor previsão para os próximos dias.
  const predictedNext = actualAnchorAt ? minutesOfDay(actualAnchorAt) : predictedToday;

  const pending: PlannedReminder[] = [];

  for (let offset = 0; offset < safeHorizon && pending.length < safeLimit; offset += 1) {
    const date = addDays(now, offset);
    const anchor: DayAnchor =
      offset === 0
        ? { actual: actualAnchorAt, predictedMinutes: predictedToday }
        : { actual: null, predictedMinutes: predictedNext };
    const plan = planDay(settings, date, offset === 0 ? consumedMl : 0, anchor);
    for (const reminder of plan.reminders) {
      if (reminder.at.getTime() <= now.getTime()) continue;
      pending.push(reminder);
      if (pending.length >= safeLimit) break;
    }
  }

  return pending;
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
  if (plan.reminders.length === 0) {
    return plan.skippedByLimit > 0
      ? 'Os horários caem depois do limite de silêncio — aumente o limite ou reduza o intervalo.'
      : 'Sem lembretes programados para hoje.';
  }

  const last = plan.reminders[plan.reminders.length - 1].at;
  const origin = plan.anchorEstimated ? 'a partir do 1º copo previsto' : 'a partir do seu 1º copo';
  return `${plan.reminders.length} ${
    plan.reminders.length === 1 ? 'aviso' : 'avisos'
  } ${origin} às ${formatClock(minutesOfDay(plan.anchorAt))}, a cada ${
    plan.effectiveIntervalMinutes
  } min, até ${formatClock(minutesOfDay(last))}.`;
}

export function scheduleFingerprint(
  settings: SchedulerSettings,
  date: Date,
  consumedMl: number,
  anchor?: DayAnchor,
): string {
  return [
    dayKey(date),
    settings.dailyGoalMl,
    settings.glassSizeMl,
    settings.intervalMinutes,
    settings.firstGlassTime,
    settings.lastReminderTime,
    settings.skipWhenGoalMet ? 1 : 0,
    anchor?.actual ? anchor.actual.toISOString() : `p${anchor?.predictedMinutes ?? ''}`,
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
