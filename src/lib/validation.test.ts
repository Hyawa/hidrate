import { describe, expect, it } from 'vitest';
import { validateSettings } from './validation';

const valid = {
  dailyGoalMl: 2000,
  glassSizeMl: 200,
  intervalMinutes: 60,
  windowStart: '08:00',
  windowEnd: '20:00',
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

  it('rejeita janela invertida ou curta demais', () => {
    expect(validateSettings({ ...valid, windowStart: '20:00', windowEnd: '08:00' }).ok).toBe(false);
    expect(validateSettings({ ...valid, windowStart: '19:50', windowEnd: '20:00' }).ok).toBe(false);
  });

  it('rejeita horário inválido', () => {
    const result = validateSettings({ ...valid, windowStart: '25:99' });
    expect(result.ok).toBe(false);
    expect(result.errors.windowStart).toBeTruthy();
  });
});
