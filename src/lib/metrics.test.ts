import { describe, expect, it } from 'vitest';
import {
  averageMl,
  bestDay,
  currentStreak,
  dailySeries,
  percentage,
  totalMl,
  totalsByDayDesc,
} from './metrics';

const intake = (consumedAt: string, amountMl = 200) => ({ consumedAt, amountMl });

describe('totalMl e percentage', () => {
  it('soma valores e ignora negativos', () => {
    expect(totalMl([intake('2026-12-12T08:00:00', 200), intake('2026-12-12T09:00:00', -50)])).toBe(200);
  });

  it('calcula percentual e protege meta zero', () => {
    expect(percentage(1000, 2000)).toBe(50);
    expect(percentage(1000, 0)).toBe(0);
  });
});

describe('dailySeries', () => {
  it('preenche dias sem ingestão e ordena cronologicamente', () => {
    const series = dailySeries(
      [
        intake('2026-12-12T08:00:00', 500),
        intake('2026-12-10T08:00:00', 2000),
      ],
      new Date('2026-12-12T12:00:00'),
      3,
      2000,
    );
    expect(series.map((day) => day.date)).toEqual(['2026-12-10', '2026-12-11', '2026-12-12']);
    expect(series.map((day) => day.totalMl)).toEqual([2000, 0, 500]);
    expect(series[0].percentage).toBe(100);
  });
});

describe('currentStreak', () => {
  const today = new Date('2026-12-12T12:00:00');
  const days = dailySeries(
    [
      intake('2026-12-12T08:00:00', 2000),
      intake('2026-12-11T08:00:00', 2000),
      intake('2026-12-10T08:00:00', 2000),
      intake('2026-12-09T08:00:00', 1000),
      intake('2026-12-08T08:00:00', 2000),
    ],
    today,
    6,
    2000,
  );

  it('conta dias consecutivos incluindo hoje', () => {
    expect(currentStreak(days, 2000, today)).toBe(3);
  });

  it('conta a partir de ontem quando hoje ainda não bateu a meta', () => {
    const partial = dailySeries(
      [
        intake('2026-12-12T08:00:00', 500),
        intake('2026-12-11T08:00:00', 2000),
        intake('2026-12-10T08:00:00', 2000),
      ],
      today,
      4,
      2000,
    );
    expect(currentStreak(partial, 2000, today)).toBe(2);
  });

  it('zera quando ontem e hoje estão abaixo da meta', () => {
    const partial = dailySeries([intake('2026-12-12T08:00:00', 500)], today, 3, 2000);
    expect(currentStreak(partial, 2000, today)).toBe(0);
  });
});

describe('averageMl e bestDay', () => {
  const series = dailySeries(
    [
      intake('2026-12-12T08:00:00', 1000),
      intake('2026-12-11T08:00:00', 2000),
      intake('2026-12-10T08:00:00', 500),
    ],
    new Date('2026-12-12T12:00:00'),
    3,
    2000,
  );

  it('calcula média incluindo dias zerados', () => {
    expect(averageMl(series)).toBe(1166.6666666666667);
  });

  it('encontra o melhor dia', () => {
    expect(bestDay(series)?.date).toBe('2026-12-11');
  });
});

describe('totalsByDayDesc', () => {
  it('ordena do mais recente para o mais antigo', () => {
    const totals = totalsByDayDesc(
      [intake('2026-12-10T08:00:00', 200), intake('2026-12-12T08:00:00', 300)],
      2000,
    );
    expect(totals.map((day) => day.date)).toEqual(['2026-12-12', '2026-12-10']);
    expect(totals[0].intakeCount).toBe(1);
  });
});
