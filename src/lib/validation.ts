import { parseClock, windowMinutes } from './time';

export interface SettingsDraft {
  dailyGoalMl: number;
  glassSizeMl: number;
  intervalMinutes: number;
  windowStart: string;
  windowEnd: string;
}

export type SettingsErrors = Partial<Record<keyof SettingsDraft, string>>;

export interface ValidationResult {
  ok: boolean;
  errors: SettingsErrors;
}

export const SETTINGS_LIMITS = {
  goalMin: 500,
  goalMax: 10_000,
  glassMin: 50,
  glassMax: 2_000,
  intervalMin: 5,
  intervalMax: 720,
  windowMinMinutes: 30,
} as const;

/** Validação pura usada pela tela de configurações e pelos testes. */
export function validateSettings(draft: SettingsDraft): ValidationResult {
  const errors: SettingsErrors = {};

  if (!Number.isFinite(draft.dailyGoalMl) || draft.dailyGoalMl < SETTINGS_LIMITS.goalMin || draft.dailyGoalMl > SETTINGS_LIMITS.goalMax) {
    errors.dailyGoalMl = `A meta deve ficar entre ${SETTINGS_LIMITS.goalMin} e ${SETTINGS_LIMITS.goalMax} ml.`;
  }

  if (!Number.isFinite(draft.glassSizeMl) || draft.glassSizeMl < SETTINGS_LIMITS.glassMin || draft.glassSizeMl > SETTINGS_LIMITS.glassMax) {
    errors.glassSizeMl = `O copo deve ficar entre ${SETTINGS_LIMITS.glassMin} e ${SETTINGS_LIMITS.glassMax} ml.`;
  }

  if (!Number.isFinite(draft.intervalMinutes) || draft.intervalMinutes < SETTINGS_LIMITS.intervalMin || draft.intervalMinutes > SETTINGS_LIMITS.intervalMax) {
    errors.intervalMinutes = `O intervalo deve ficar entre ${SETTINGS_LIMITS.intervalMin} e ${SETTINGS_LIMITS.intervalMax} minutos.`;
  }

  if (parseClock(draft.windowStart) == null) {
    errors.windowStart = 'Informe um horário válido (HH:mm).';
  }
  if (parseClock(draft.windowEnd) == null) {
    errors.windowEnd = 'Informe um horário válido (HH:mm).';
  }

  if (!errors.windowStart && !errors.windowEnd) {
    const minutes = windowMinutes(draft.windowStart, draft.windowEnd);
    if (minutes < SETTINGS_LIMITS.windowMinMinutes) {
      errors.windowEnd = `A janela ativa precisa ter pelo menos ${SETTINGS_LIMITS.windowMinMinutes} minutos (fim depois do início).`;
    }
  }

  return { ok: Object.keys(errors).length === 0, errors };
}
