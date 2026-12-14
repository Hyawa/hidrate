import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

import type { PersistenceAdapter } from '@/lib/db/contract';
import { openWaterDatabase } from '@/lib/db/sqljs';
import { dayKey } from '@/lib/time';
import { DEFAULT_SETTINGS } from '@/lib/types';

/** Adapter em memória: guarda os bytes exportados para reabrir o banco depois. */
class MemoryPersistence implements PersistenceAdapter {
  private data: Uint8Array | null = null;
  saveCount = 0;

  constructor(readonly kind: PersistenceAdapter['kind'] = 'web') {}

  async load(): Promise<Uint8Array | null> {
    return this.data ? new Uint8Array(this.data) : null;
  }

  async save(data: Uint8Array): Promise<void> {
    this.data = new Uint8Array(data);
    this.saveCount += 1;
  }
}

function wasmPath(): string {
  return createRequire(import.meta.url).resolve('sql.js/dist/sql-wasm.wasm');
}

async function openRepo(persistence: PersistenceAdapter) {
  return openWaterDatabase(persistence, { locateFile: () => wasmPath() });
}

describe('openWaterDatabase (sql.js)', () => {
  it('cria settings com os defaults na primeira abertura', async () => {
    const persistence = new MemoryPersistence();
    const repo = await openRepo(persistence);
    try {
      const settings = repo.getSettings();
      expect(settings.dailyGoalMl).toBe(DEFAULT_SETTINGS.dailyGoalMl);
      expect(settings.glassSizeMl).toBe(DEFAULT_SETTINGS.glassSizeMl);
      expect(settings.intervalMinutes).toBe(DEFAULT_SETTINGS.intervalMinutes);
      expect(settings.firstGlassTime).toBe(DEFAULT_SETTINGS.firstGlassTime);
      expect(settings.lastReminderTime).toBe(DEFAULT_SETTINGS.lastReminderTime);
      expect(settings.soundEnabled).toBe(DEFAULT_SETTINGS.soundEnabled);
      expect(settings.skipWhenGoalMet).toBe(DEFAULT_SETTINGS.skipWhenGoalMet);
      expect(settings.autostart).toBe(DEFAULT_SETTINGS.autostart);
      expect(Number.isNaN(Date.parse(settings.updatedAt))).toBe(false);
      // Banco novo é persistido na abertura (schema + defaults).
      expect(persistence.saveCount).toBeGreaterThan(0);
    } finally {
      repo.close();
    }
  });

  it('no celular o padrão é sem som (só vibração); no desktop, com som', async () => {
    const mobile = await openRepo(new MemoryPersistence('capacitor'));
    const desktop = await openRepo(new MemoryPersistence('electron'));
    try {
      expect(mobile.getSettings().soundEnabled).toBe(false);
      expect(desktop.getSettings().soundEnabled).toBe(true);
    } finally {
      mobile.close();
      desktop.close();
    }
  });

  it('addIntake/list/update/delete/totalForDay funcionam e persistem ao reabrir', async () => {
    const persistence = new MemoryPersistence();
    const repo = await openRepo(persistence);
    const today = new Date();
    const key = dayKey(today);

    const first = await repo.addIntake(200, new Date());
    const second = await repo.addIntake(250, new Date(), 'copo grande');
    expect(first.id).toBeGreaterThan(0);
    expect(second.note).toBe('copo grande');

    expect(repo.totalForDay(key)).toBe(450);
    expect(repo.listIntakesForDay(key)).toHaveLength(2);
    expect(repo.listRecentIntakes(1)[0]?.id).toBe(second.id);

    const updated = await repo.updateIntake(first.id, { amountMl: 300, note: null });
    expect(updated?.amountMl).toBe(300);
    expect(updated?.note).toBeNull();
    expect(repo.getIntake(first.id)?.amountMl).toBe(300);
    expect(repo.totalForDay(key)).toBe(550);

    expect(await repo.updateIntake(999_999, { amountMl: 100 })).toBeNull();

    expect(await repo.deleteIntake(first.id)).toBe(true);
    expect(await repo.deleteIntake(first.id)).toBe(false);
    expect(repo.getIntake(first.id)).toBeNull();
    expect(repo.totalForDay(key)).toBe(250);
    repo.close();

    // Reabre a partir dos bytes salvos e confere que as mutações duraram.
    const repo2 = await openRepo(persistence);
    try {
      expect(repo2.totalForDay(key)).toBe(250);
      expect(repo2.listIntakesBetween(key, key)).toHaveLength(1);
    } finally {
      repo2.close();
    }
  });

  it('updateSettings aplica apenas o patch e atualiza updatedAt', async () => {
    const persistence = new MemoryPersistence();
    const repo = await openRepo(persistence);
    try {
      const before = repo.getSettings();
      const after = await repo.updateSettings({
        dailyGoalMl: 2500,
        soundEnabled: false,
        firstGlassTime: '07:30',
      });
      expect(after.dailyGoalMl).toBe(2500);
      expect(after.soundEnabled).toBe(false);
      expect(after.firstGlassTime).toBe('07:30');
      expect(after.glassSizeMl).toBe(before.glassSizeMl);
      expect(Date.parse(after.updatedAt)).toBeGreaterThanOrEqual(Date.parse(before.updatedAt));
    } finally {
      repo.close();
    }
  });

  it('replaceReminders/markReminder/listRemindersForDay/clearRemindersBefore', async () => {
    const persistence = new MemoryPersistence();
    const repo = await openRepo(persistence);
    try {
      const today = new Date();
      const key = dayKey(today);
      const at = (hour: number, minute = 0) =>
        new Date(today.getFullYear(), today.getMonth(), today.getDate(), hour, minute, 0);

      await repo.replaceReminders([
        { id: 'r1', scheduledAt: at(8).toISOString(), status: 'pending', firedAt: null },
        { id: 'r2', scheduledAt: at(9).toISOString(), status: 'pending', firedAt: null },
      ]);
      expect(repo.listRemindersForDay(key).map((r) => r.id)).toEqual(['r1', 'r2']);

      await repo.markReminder('r1', 'fired', at(8, 5));
      const [r1] = repo.listRemindersForDay(key);
      expect(r1?.status).toBe('fired');
      expect(r1?.firedAt).toBe(at(8, 5).toISOString());

      // replaceReminders limpa os registros anteriores antes de inserir os novos.
      await repo.replaceReminders([
        { id: 'r3', scheduledAt: at(10).toISOString(), status: 'pending', firedAt: null },
      ]);
      expect(repo.listRemindersForDay(key).map((r) => r.id)).toEqual(['r3']);

      await repo.clearRemindersBefore(key);
      expect(repo.listRemindersForDay(key)).toContainEqual(
        expect.objectContaining({ id: 'r3' }),
      );

      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      await repo.clearRemindersBefore(dayKey(tomorrow));
      expect(repo.listRemindersForDay(key)).toHaveLength(0);
    } finally {
      repo.close();
    }
  });
});
