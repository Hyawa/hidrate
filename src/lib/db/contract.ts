import type { Intake, ReminderRecord, ReminderStatus, Settings } from '../types';

export interface PersistenceAdapter {
  readonly kind: 'electron' | 'capacitor' | 'web';
  /** Retorna os bytes do banco ou null quando ainda não existe. */
  load(): Promise<Uint8Array | null>;
  /** Grava os bytes de forma atômica (temp + rename quando possível). */
  save(data: Uint8Array): Promise<void>;
}

export interface IntakePatch {
  amountMl?: number;
  consumedAt?: Date;
  note?: string | null;
}

/**
 * Repositório único compartilhado entre Electron e Capacitor.
 * Leituras são síncronas (sql.js em memória); mutações persistem em disco.
 */
export interface WaterRepository {
  getSettings(): Settings;
  updateSettings(patch: Partial<Omit<Settings, 'updatedAt'>>): Promise<Settings>;

  addIntake(amountMl: number, consumedAt?: Date, note?: string | null): Promise<Intake>;
  updateIntake(id: number, patch: IntakePatch): Promise<Intake | null>;
  deleteIntake(id: number): Promise<boolean>;
  getIntake(id: number): Intake | null;
  listIntakesForDay(dateKey: string): Intake[];
  listIntakesBetween(startDateKey: string, endDateKey: string): Intake[];
  listRecentIntakes(limit: number): Intake[];
  totalForDay(dateKey: string): number;

  replaceReminders(reminders: ReminderRecord[]): Promise<void>;
  listRemindersForDay(dateKey: string): ReminderRecord[];
  markReminder(id: string, status: ReminderStatus, firedAt?: Date): Promise<void>;
  clearRemindersBefore(dateKey: string): Promise<void>;

  /** Bytes atuais do banco (para persistência manual/testes). */
  export(): Uint8Array;
  close(): void;
}
