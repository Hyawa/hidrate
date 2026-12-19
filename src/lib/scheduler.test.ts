import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './types';
import {
  MAX_PENDING_REMINDERS,
  notificationIdFor,
  nextReminder,
  planDay,
  planPending,
  predictedAnchorMinutes,
  summarizeSchedule,
  upcomingReminders,
} from './scheduler';
import { formatClock } from './time';

const base = { ...DEFAULT_SETTINGS };
const clock = (date: Date): string => formatClock(date.getHours() * 60 + date.getMinutes());

describe('planDay (ancorado no primeiro copo)', () => {
  it('sem copo registrado, começa com o aviso "bora começar" no horário previsto', () => {
    const plan = planDay(base, new Date('2026-12-12T06:00:00'));

    expect(plan.anchorEstimated).toBe(true);
    expect(clock(plan.anchorAt)).toBe('10:00');
    expect(plan.reminders).toHaveLength(14);
    expect(plan.reminders[0].kind).toBe('nudge');
    expect(clock(plan.reminders[0].at)).toBe('10:00');
    expect(clock(plan.reminders[13].at)).toBe('23:00');
    expect(plan.skippedByLimit).toBe(0);
  });

  it('com o primeiro copo às 10:00, mantém o intervalo até 23:00', () => {
    const plan = planDay(base, new Date('2026-12-12T06:00:00'), 200, {
      actual: new Date('2026-12-12T10:00:00'),
      predictedMinutes: 10 * 60,
    });

    expect(plan.anchorEstimated).toBe(false);
    expect(plan.reminders).toHaveLength(13);
    expect(plan.reminders.every((slot) => slot.kind === 'reminder')).toBe(true);
    expect(clock(plan.reminders[0].at)).toBe('11:00');
    expect(clock(plan.reminders[12].at)).toBe('23:00');
  });

  it('usa o horário real do primeiro copo, não o previsto', () => {
    const plan = planDay(base, new Date('2026-12-12T06:00:00'), 200, {
      actual: new Date('2026-12-12T09:35:00'),
      predictedMinutes: 10 * 60,
    });

    expect(clock(plan.reminders[0].at)).toBe('10:35');
    expect(clock(plan.reminders[8].at)).toBe('18:35');
  });

  it('reancora o próximo aviso no primeiro copo registrado, não mantém o cronômetro previsto', () => {
    const date = new Date('2026-12-12T14:00:00');
    const settings = { ...base, firstGlassTime: '20:00' };
    const predictedPlan = planDay(settings, date);
    const anchoredPlan = planDay(settings, date, 200, {
      actual: new Date('2026-12-12T14:00:00'),
      predictedMinutes: 10 * 60,
    });

    expect(nextReminder(predictedPlan.reminders, date)?.at).toEqual(
      new Date('2026-12-12T20:00:00'),
    );
    expect(nextReminder(anchoredPlan.reminders, date)?.at).toEqual(
      new Date('2026-12-12T15:00:00'),
    );
    expect(nextReminder(anchoredPlan.reminders, date)?.index).toBe(1);
  });

  it('continua avisando até meia-noite, independentemente do antigo limite de silêncio', () => {
    const plan = planDay(base, new Date('2026-12-12T06:00:00'), 200, {
      actual: new Date('2026-12-12T21:00:00'),
      predictedMinutes: 10 * 60,
    });

    // Os avisos das 22:00 e 23:00 cabem; os seguintes caem no novo dia.
    expect(plan.reminders).toHaveLength(2);
    expect(clock(plan.reminders[0].at)).toBe('22:00');
    expect(clock(plan.reminders[1].at)).toBe('23:00');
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
    expect(plan.reminders).toHaveLength(14);
  });

  it('mantém horários disponíveis até meia-noite mesmo quando o limite legado é anterior', () => {
    const plan = planDay(
      { ...base, firstGlassTime: '20:00' },
      new Date('2026-12-12T06:00:00'),
    );
    expect(plan.reminders).toHaveLength(4);
    expect(plan.skippedByLimit).toBe(0);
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

describe('predictedAnchorMinutes', () => {
  it('usa o horário configurado quando não há histórico', () => {
    expect(predictedAnchorMinutes([], '10:15')).toBe(615);
  });

  it('usa a mediana dos primeiros copos recentes', () => {
    expect(predictedAnchorMinutes([600, 720, 660], '10:00')).toBe(660);
    expect(predictedAnchorMinutes([600, 620, 700, 900], '10:00')).toBe(660);
  });

  it('ignora valores inválidos', () => {
    expect(predictedAnchorMinutes([Number.NaN, -5, 2000, 600], '10:00')).toBe(600);
  });

  it('descarta horários tarde demais para sobrar algum aviso', () => {
    // Um copo isolado às 23:30 não pode zerar os avisos do dia seguinte.
    expect(predictedAnchorMinutes([1410], '10:00', 21 * 60 + 30)).toBe(600);
    expect(predictedAnchorMinutes([600, 1410], '10:00', 21 * 60 + 30)).toBe(600);
  });

  it('inclui os primeiros copos registrados depois da meia-noite', () => {
    expect(predictedAnchorMinutes([90, 600], '10:00')).toBe(345);
    expect(predictedAnchorMinutes([90, 120], '10:00')).toBe(105);
    expect(predictedAnchorMinutes([280], '04:30')).toBe(280);
  });
});

describe('planPending', () => {
  it('agenda hoje e os dias seguintes, respeitando o limite de pendentes', () => {
    const now = new Date('2026-12-12T06:00:00');
    const pending = planPending(base, now);

    expect(pending).toHaveLength(MAX_PENDING_REMINDERS);
    expect(pending[0].id).toBe('reminder-2026-12-12-0');
    expect(pending[0].kind).toBe('nudge');
    expect(pending.every((slot) => slot.at.getTime() > now.getTime())).toBe(true);
    expect(new Set(pending.map((slot) => slot.id)).size).toBe(pending.length);
    expect(new Set(pending.map((slot) => slot.at.toDateString())).size).toBeGreaterThan(1);
  });

  it('ancora o resto de hoje no primeiro copo e prevê os próximos dias', () => {
    const now = new Date('2026-12-12T15:30:00');
    const pending = planPending(base, now, 200, {
      actualAnchorAt: new Date('2026-12-12T10:00:00'),
      horizonDays: 2,
    });

    expect(pending[0].id).toBe('reminder-2026-12-12-6');
    expect(clock(pending[0].at)).toBe('16:00');
    // Amanhã usa 10:00 (horário do primeiro copo de hoje) como previsão.
    const tomorrowFirst = pending.find((slot) => slot.id === 'reminder-2026-12-13-0');
    expect(tomorrowFirst?.kind).toBe('nudge');
    expect(tomorrowFirst ? clock(tomorrowFirst.at) : null).toBe('10:00');
  });

  it('pausa só o dia de hoje quando a meta já foi atingida', () => {
    const now = new Date('2026-12-12T12:00:00');
    const pending = planPending(base, now, 2000);
    expect(pending[0].id).toBe('reminder-2026-12-13-0');
    expect(pending.every((slot) => slot.at.getDate() >= 13)).toBe(true);
  });

  it('descarta horários que já passaram e respeita um horizonte curto', () => {
    const now = new Date('2026-12-12T15:30:00');
    const pending = planPending(base, now, 0, { horizonDays: 1 });

    expect(pending).toHaveLength(8);
    expect(clock(pending[0].at)).toBe('16:00');
    expect(clock(pending[7].at)).toBe('23:00');
  });

  it('respeita o teto de pendentes', () => {
    const pending = planPending(base, new Date('2026-12-12T06:00:00'), 0, { maxPending: 3 });
    expect(pending.map((slot) => slot.id)).toEqual([
      'reminder-2026-12-12-0',
      'reminder-2026-12-12-1',
      'reminder-2026-12-12-2',
    ]);
  });
});

describe('upcomingReminders', () => {
  it('filtra apenas horários futuros', () => {
    const plan = planDay(base, new Date('2026-12-12T06:00:00'));
    const remaining = upcomingReminders(plan.reminders, new Date('2026-12-12T10:30:00'));
    expect(remaining).toHaveLength(13);
    expect(clock(remaining[0].at)).toBe('11:00');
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
  it('descreve a previsão antes do primeiro copo', () => {
    const plan = planDay(base, new Date('2026-12-12T06:00:00'));
    expect(summarizeSchedule(plan)).toBe(
      '14 avisos a partir do 1º copo previsto às 10:00, a cada 60 min, até 23:00.',
    );
  });

  it('descreve a agenda ancorada no primeiro copo', () => {
    const plan = planDay(base, new Date('2026-12-12T06:00:00'), 200, {
      actual: new Date('2026-12-12T10:00:00'),
      predictedMinutes: 10 * 60,
    });
    expect(summarizeSchedule(plan)).toBe(
      '13 avisos a partir do seu 1º copo às 10:00, a cada 60 min, até 23:00.',
    );
  });
});
