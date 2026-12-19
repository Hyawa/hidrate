import { describe, expect, it } from 'vitest';
import { firstIntakeAt } from './intakes';
import { nextReminder, planDay } from './scheduler';
import { DEFAULT_SETTINGS } from './types';

describe('firstIntakeAt', () => {
  it('uses the first recorded drink after midnight as the daily anchor', () => {
    const anchor = firstIntakeAt([
      { consumedAt: '2026-12-12T02:30:00-03:00' },
      { consumedAt: '2026-12-12T08:00:00-03:00' },
    ]);
    expect(anchor).not.toBeNull();

    const plan = planDay(DEFAULT_SETTINGS, new Date('2026-12-12T02:30:00'), 200, {
      actual: anchor,
      predictedMinutes: 10 * 60,
    });
    expect(nextReminder(plan.reminders, new Date('2026-12-12T02:30:00'))?.at).toEqual(
      new Date('2026-12-12T03:30:00'),
    );
  });
});
