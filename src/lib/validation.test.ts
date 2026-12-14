import { describe, expect, it } from 'vitest';
import { validateSettings } from './validation';

const valid = {
  dailyGoalMl: 2000,
  glassSizeMl: 200,
  intervalMinutes: 60,
  firstGlassTime: '10:00',
  lastReminderTime: '22:00',
};

describe('validateSettings', () => {
  it('aceita a configuração padrão', () => {
    expect(validateSettings(valid)).toEqual({ ok: true, errors: {} });
  });

  it('rejeita meta fora dos limites', () => {
    expect(validateSettings({ ...valid, dailyGoalMl: 100 }).ok).toBe(false);
    expect(validateSettings({ ...valid, dailyGoalMl: 20000 }).ok).toBe(false);
  });

  it('rejeita copo fora dos limites', () => {
    expect(validateSettings({ ...valid, glassSizeMl: 10 }).ok).toBe(false);
    expect(validateSettings({ ...valid, glassSizeMl: 5000 }).ok).toBe(false);
  });

  it('rejeita intervalo fora dos limites', () => {
    expect(validateSettings({ ...valid, intervalMinutes: 1 }).ok).toBe(false);
    expect(validateSettings({ ...valid, intervalMinutes: 1000 }).ok).toBe(false);
  });

  it('rejeita limite antes do primeiro copo ou curto demais', () => {
    expect(
      validateSettings({ ...valid, firstGlassTime: '22:00', lastReminderTime: '10:00' }).ok,
    ).toBe(false);
    expect(
      validateSettings({ ...valid, firstGlassTime: '21:50', lastReminderTime: '22:00' }).ok,
    ).toBe(false);
  });

  it('rejeita horário inválido', () => {
    const result = validateSettings({ ...valid, firstGlassTime: '25:99' });
    expect(result.ok).toBe(false);
    expect(result.errors.firstGlassTime).toBeTruthy();
  });
});
