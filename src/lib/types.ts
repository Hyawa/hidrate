export type ReminderStatus = 'pending' | 'fired' | 'skipped';

export interface Settings {
  dailyGoalMl: number;
  glassSizeMl: number;
  intervalMinutes: number;
  /**
   * HH:mm no fuso local. Horário **previsto** do primeiro copo: usado para o
   * lembrete "bora começar?" e como âncora de reserva enquanto o primeiro copo
   * do dia ainda não foi registrado.
   */
  firstGlassTime: string;
  /**
   * HH:mm no fuso local. Último horário em que um lembrete pode tocar
   * ("não perturbar após"). Precisa ser pelo menos 30 min depois do primeiro.
   */
  lastReminderTime: string;
  soundEnabled: boolean;
  skipWhenGoalMet: boolean;
  autostart: boolean;
  updatedAt: string;
}

export interface Intake {
  id: number;
  /** ISO 8601 com timezone */
  consumedAt: string;
  amountMl: number;
  note: string | null;
  createdAt: string;
}

export interface ReminderRecord {
  id: string;
  scheduledAt: string;
  status: ReminderStatus;
  firedAt: string | null;
}

export interface DayBucket {
  /** YYYY-MM-DD no fuso local */
  date: string;
  totalMl: number;
  goalMl: number;
  intakeCount: number;
  percentage: number;
}

export const DEFAULT_SETTINGS: Omit<Settings, 'updatedAt'> = {
  dailyGoalMl: 2000,
  glassSizeMl: 200,
  intervalMinutes: 60,
  firstGlassTime: '10:00',
  lastReminderTime: '22:00',
  soundEnabled: true,
  skipWhenGoalMet: true,
  autostart: false,
};

export const GLASS_PRESETS = [200, 250, 300, 500] as const;
