import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './types';
import {
  notificationIdFor,
  planDay,
  summarizeSchedule,
  upcomingReminders,
} from './scheduler';
import { formatClock } from './time';

const base = { ...DEFAULT_SETTINGS };

describe('planDay', () => {
  it('gera 10 lembretes das 08:00 às 17:00 com a configuração padrão', () => {
    const plan = planDay(base, new Date('2026-12-12T06:00:00'));
    expect(plan.reminderCount).toBe(10);
    expect(plan.effectiveIntervalMinutes).toBe(60);
    expect(plan.reminders).toHaveLength(10);
    expect(formatClock(plan.reminders[0].at.getHours() * 60 + plan.reminders[0].at.getMinutes())).toBe('08:00');
    expect(formatClock(plan.reminders[9].at.getHours() * 60 + plan.reminders[9].at.getMinutes())).toBe('17:00');
  });

  it('reduz o intervalo para caber na janela quando a meta é maior', () => {
    const plan = planDay(
      { ...base, dailyGoalMl: 4000, glassSizeMl: 200, intervalMinutes: 60 },
      new Date('2026-12-12T06:00:00'),
    );
    expect(plan.reminderCount).toBe(20);
    expect(plan.effectiveIntervalMinutes).toBe(36);
    expect(plan.reminders[19].at.getHours()).toBe(19);
    expect(plan.reminders[19].at.getMinutes()).toBe(24);
  });

  it('não gera lembretes quando a meta já foi atingida', () => {
    const plan = planDay(base, new Date('2026-12-12T06:00:00'), 2000);
    expect(plan.complete).toBe(true);
    expect(plan.reminders).toHaveLength(0);
  });

  it('gera lembretes quando skipWhenGoalMet está desligado', () => {
    const plan = planDay(
      { ...base, skipWhenGoalMet: false },
      new Date('2026-12-12T06:00:00'),
      2500,
    );
    expect(plan.complete).toBe(false);
    expect(plan.reminders).toHaveLength(10);
  });

  it('retorna vazio para janela inválida', () => {
    const plan = planDay({ ...base, windowStart: '20:00', windowEnd: '08:00' }, new Date());
    expect(plan.reminders).toHaveLength(0);
    expect(plan.windowMinutes).toBe(0);
  });

  it('limita a quantidade de lembretes', () => {
    const plan = planDay(
      { ...base, dailyGoalMl: 200000, glassSizeMl: 50, intervalMinutes: 1 },
      new Date('2026-12-12T06:00:00'),
    );
    expect(plan.reminderCount).toBe(64);
    expect(plan.reminders).toHaveLength(64);
  });
});

describe('upcomingReminders', () => {
  it('filtra apenas horários futuros', () => {
    const plan = planDay(base, new Date('2026-12-12T06:00:00'));
    const remaining = upcomingReminders(plan.reminders, new Date('2026-12-12T10:30:00'));
    expect(remaining).toHaveLength(7);
    expect(formatClock(remaining[0].at.getHours() * 60 + remaining[0].at.getMinutes())).toBe('11:00');
  });
});

describe('notificationIdFor', () => {
  it('é estável e positivo', () => {
    const first = notificationIdFor('reminder-2026-12-12-3');
    expect(first).toBe(notificationIdFor('reminder-2026-12-12-3'));
    expect(first).toBeGreaterThan(0);
    expect(Number.isInteger(first)).toBe(true);
  });

  it('é diferente para slots diferentes', () => {
    expect(notificationIdFor('reminder-2026-12-12-3')).not.toBe(
      notificationIdFor('reminder-2026-12-12-4'),
    );
  });
});

describe('summarizeSchedule', () => {
  it('descreve a configuração padrão', () => {
    const plan = planDay(base, new Date('2026-12-12T06:00:00'));
    expect(summarizeSchedule(plan)).toBe('10 lembretes, das 08:00 às 17:00, a cada 60 min.');
  });
});
