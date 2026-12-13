import { differenceInMinutes, format, isSameDay, startOfDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';

/** Chave local de um dia no formato YYYY-MM-DD. */
export function dayKey(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

/** Converte "HH:mm" em minutos desde a meia-noite. Retorna null se inválido. */
export function parseClock(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** Formata minutos desde a meia-noite como HH:mm. */
export function formatClock(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/** Aplica HH:mm a um dia, retornando a data local correspondente. */
export function atClock(date: Date, clock: string): Date {
  const minutes = parseClock(clock);
  const base = startOfDay(date);
  if (minutes == null) return base;
  return new Date(base.getTime() + minutes * 60_000);
}

export function formatTime(date: Date | string): string {
  return format(new Date(date), 'HH:mm');
}

export function formatLongDate(date: Date | string): string {
  return format(new Date(date), "EEEE, d 'de' MMMM", { locale: ptBR });
}

export function formatShortDate(date: Date | string): string {
  return format(new Date(date), 'dd/MM');
}

export function formatWeekday(date: Date | string): string {
  return format(new Date(date), 'EEE', { locale: ptBR }).replace('.', '');
}

export function formatMl(value: number): string {
  return `${Math.round(value).toLocaleString('pt-BR')} ml`;
}

export function formatLiters(value: number): string {
  return `${(value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} L`;
}

export function clampPercentage(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

/** Minutos entre dois horários HH:mm; retorna 0 quando a janela é inválida. */
export function windowMinutes(start: string, end: string): number {
  const startMinutes = parseClock(start);
  const endMinutes = parseClock(end);
  if (startMinutes == null || endMinutes == null) return 0;
  return Math.max(0, endMinutes - startMinutes);
}

export function minutesBetween(a: Date, b: Date): number {
  return differenceInMinutes(b, a);
}

export function isSameLocalDay(a: Date, b: Date): boolean {
  return isSameDay(a, b);
}
