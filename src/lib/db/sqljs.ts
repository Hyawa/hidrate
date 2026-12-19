import { addDays, parseISO, startOfDay } from 'date-fns';
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

import type { IntakePatch, PersistenceAdapter, WaterRepository } from '@/lib/db/contract';
import { DEFAULT_SETTINGS } from '@/lib/types';
import type { Intake, ReminderRecord, ReminderStatus, Settings } from '@/lib/types';

type SqlValue = number | string | Uint8Array | null;
type SqlJsModule = Awaited<ReturnType<typeof initSqlJs>>;
type SqlDatabase = InstanceType<SqlJsModule['Database']>;

export interface OpenWaterDatabaseOptions {
  /** Override do carregamento do WASM (ex.: caminho absoluto resolvido no Node p/ testes). */
  locateFile?: (file: string) => string;
}

let sqlJsPromise: Promise<SqlJsModule> | null = null;

function loadSqlJs(locateFile?: (file: string) => string): Promise<SqlJsModule> {
  sqlJsPromise ??= initSqlJs({
    locateFile: locateFile ?? (() => wasmUrl),
  });
  return sqlJsPromise;
}

/** Schema exato de docs/PLAN.md §4. Idempotente (IF NOT EXISTS). */
const MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  daily_goal_ml INTEGER NOT NULL DEFAULT 2000,
  glass_size_ml INTEGER NOT NULL DEFAULT 200,
  interval_minutes INTEGER NOT NULL DEFAULT 60,
  window_start TEXT NOT NULL DEFAULT '10:00',
  window_end TEXT NOT NULL DEFAULT '22:00',
  sound_enabled INTEGER NOT NULL DEFAULT 1,
  skip_when_goal_met INTEGER NOT NULL DEFAULT 1,
  autostart INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS intakes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  consumed_at TEXT NOT NULL,
  amount_ml INTEGER NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reminders (
  id TEXT PRIMARY KEY,
  scheduled_at TEXT NOT NULL,
  status TEXT NOT NULL,
  fired_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_intakes_consumed_at ON intakes(consumed_at);
CREATE INDEX IF NOT EXISTS idx_reminders_scheduled_at ON reminders(scheduled_at);
`;

const SETTINGS_COLUMNS =
  'id, daily_goal_ml, glass_size_ml, interval_minutes, window_start, window_end, ' +
  'sound_enabled, skip_when_goal_met, autostart, updated_at';
const INTAKE_COLUMNS = 'id, consumed_at, amount_ml, note, created_at';
const REMINDER_COLUMNS = 'id, scheduled_at, status, fired_at';

/** Sempre grava ISO 8601 UTC (`toISOString`) para comparação lexicográfica consistente no SQL. */
function toIso(value: Date | string): string {
  return new Date(value).toISOString();
}

function dayInterval(dateKey: string): { startIso: string; endIso: string } {
  const start = startOfDay(parseISO(`${dateKey}T00:00:00`));
  return { startIso: start.toISOString(), endIso: addDays(start, 1).toISOString() };
}

function betweenInterval(
  startDateKey: string,
  endDateKey: string,
): { startIso: string; endIso: string } {
  const start = startOfDay(parseISO(`${startDateKey}T00:00:00`));
  const end = addDays(startOfDay(parseISO(`${endDateKey}T00:00:00`)), 1);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

function toNumber(value: SqlValue | undefined): number {
  return typeof value === 'number' ? value : Number(value ?? 0);
}

function toText(value: SqlValue | undefined): string {
  return value == null ? '' : String(value);
}

function rowToSettings(row: SqlValue[]): Settings {
  return {
    dailyGoalMl: toNumber(row[1]),
    glassSizeMl: toNumber(row[2]),
    intervalMinutes: toNumber(row[3]),
    // Colunas legadas: `window_start` guarda o 1º copo previsto e
    // `window_end` é um campo legado; os avisos agora terminam à meia-noite.
    firstGlassTime: toText(row[4]),
    lastReminderTime: toText(row[5]),
    soundEnabled: toNumber(row[6]) !== 0,
    skipWhenGoalMet: toNumber(row[7]) !== 0,
    autostart: toNumber(row[8]) !== 0,
    updatedAt: toText(row[9]),
  };
}

function rowToIntake(row: SqlValue[]): Intake {
  return {
    id: toNumber(row[0]),
    consumedAt: toText(row[1]),
    amountMl: toNumber(row[2]),
    note: row[3] == null ? null : String(row[3]),
    createdAt: toText(row[4]),
  };
}

function rowToReminder(row: SqlValue[]): ReminderRecord {
  return {
    id: toText(row[0]),
    scheduledAt: toText(row[1]),
    status: toText(row[2]) as ReminderStatus,
    firedAt: row[3] == null ? null : String(row[3]),
  };
}

function normalizeAmount(amountMl: number): number {
  return Math.max(1, Math.round(amountMl));
}

class SqlJsWaterRepository implements WaterRepository {
  private persistQueue: Promise<void> = Promise.resolve();
  private closed = false;

  constructor(
    private readonly db: SqlDatabase,
    private readonly persistence: PersistenceAdapter,
  ) {}

  private assertOpen(): void {
    if (this.closed) throw new Error('WaterRepository: banco já fechado (close()).');
  }

  /** Serializa os saves: cada escrita aguarda a anterior terminar antes de exportar/gravar. */
  private enqueuePersist(): Promise<void> {
    this.assertOpen();
    const task = this.persistQueue.then(async () => {
      await this.persistence.save(this.db.export());
    });
    // A fila em si nunca rejeita, para um save falho não travar os próximos.
    this.persistQueue = task.catch(() => undefined);
    return task;
  }

  /** Gravação imediata (uso interno na abertura, quando o schema acabou de ser criado). */
  async flush(): Promise<void> {
    await this.enqueuePersist();
  }

  private query(sql: string, params: SqlValue[] = []): SqlValue[][] {
    const results = this.db.exec(sql, params);
    return results[0]?.values ?? [];
  }

  getSettings(): Settings {
    this.assertOpen();
    const rows = this.query(`SELECT ${SETTINGS_COLUMNS} FROM settings WHERE id = 1`);
    const row = rows[0];
    if (!row) throw new Error('WaterRepository: settings (id = 1) não encontrado.');
    return rowToSettings(row);
  }

  async updateSettings(patch: Partial<Omit<Settings, 'updatedAt'>>): Promise<Settings> {
    this.assertOpen();
    const assignments: string[] = [];
    const params: SqlValue[] = [];

    if (patch.dailyGoalMl !== undefined) {
      assignments.push('daily_goal_ml = ?');
      params.push(Math.round(patch.dailyGoalMl));
    }
    if (patch.glassSizeMl !== undefined) {
      assignments.push('glass_size_ml = ?');
      params.push(Math.round(patch.glassSizeMl));
    }
    if (patch.intervalMinutes !== undefined) {
      assignments.push('interval_minutes = ?');
      params.push(Math.round(patch.intervalMinutes));
    }
    if (patch.firstGlassTime !== undefined) {
      assignments.push('window_start = ?');
      params.push(patch.firstGlassTime);
    }
    if (patch.lastReminderTime !== undefined) {
      assignments.push('window_end = ?');
      params.push(patch.lastReminderTime);
    }
    if (patch.soundEnabled !== undefined) {
      assignments.push('sound_enabled = ?');
      params.push(patch.soundEnabled ? 1 : 0);
    }
    if (patch.skipWhenGoalMet !== undefined) {
      assignments.push('skip_when_goal_met = ?');
      params.push(patch.skipWhenGoalMet ? 1 : 0);
    }
    if (patch.autostart !== undefined) {
      assignments.push('autostart = ?');
      params.push(patch.autostart ? 1 : 0);
    }

    assignments.push('updated_at = ?');
    params.push(new Date().toISOString());
    params.push(1);

    this.db.run(`UPDATE settings SET ${assignments.join(', ')} WHERE id = ?`, params);
    await this.enqueuePersist();
    return this.getSettings();
  }

  async addIntake(amountMl: number, consumedAt?: Date, note?: string | null): Promise<Intake> {
    this.assertOpen();
    this.db.run('INSERT INTO intakes (consumed_at, amount_ml, note, created_at) VALUES (?, ?, ?, ?)', [
      toIso(consumedAt ?? new Date()),
      normalizeAmount(amountMl),
      note ?? null,
      new Date().toISOString(),
    ]);
    const idRows = this.query('SELECT last_insert_rowid()');
    const id = toNumber(idRows[0]?.[0]);
    await this.enqueuePersist();
    const intake = this.getIntake(id);
    if (!intake) throw new Error(`WaterRepository: intake ${id} não encontrado após inserção.`);
    return intake;
  }

  async updateIntake(id: number, patch: IntakePatch): Promise<Intake | null> {
    this.assertOpen();
    if (!this.getIntake(id)) return null;

    const assignments: string[] = [];
    const params: SqlValue[] = [];

    if (patch.amountMl !== undefined) {
      assignments.push('amount_ml = ?');
      params.push(normalizeAmount(patch.amountMl));
    }
    if (patch.consumedAt !== undefined) {
      assignments.push('consumed_at = ?');
      params.push(toIso(patch.consumedAt));
    }
    if (patch.note !== undefined) {
      assignments.push('note = ?');
      params.push(patch.note ?? null);
    }
    if (assignments.length === 0) return this.getIntake(id);

    params.push(id);
    this.db.run(`UPDATE intakes SET ${assignments.join(', ')} WHERE id = ?`, params);
    await this.enqueuePersist();
    return this.getIntake(id);
  }

  async deleteIntake(id: number): Promise<boolean> {
    this.assertOpen();
    this.db.run('DELETE FROM intakes WHERE id = ?', [id]);
    const deleted = this.db.getRowsModified() > 0;
    if (deleted) await this.enqueuePersist();
    return deleted;
  }

  getIntake(id: number): Intake | null {
    this.assertOpen();
    const rows = this.query(`SELECT ${INTAKE_COLUMNS} FROM intakes WHERE id = ?`, [id]);
    const row = rows[0];
    return row ? rowToIntake(row) : null;
  }

  listIntakesForDay(dateKey: string): Intake[] {
    this.assertOpen();
    const { startIso, endIso } = dayInterval(dateKey);
    const rows = this.query(
      `SELECT ${INTAKE_COLUMNS} FROM intakes
       WHERE consumed_at >= ? AND consumed_at < ?
       ORDER BY consumed_at DESC, id DESC`,
      [startIso, endIso],
    );
    return rows.map(rowToIntake);
  }

  listIntakesBetween(startDateKey: string, endDateKey: string): Intake[] {
    this.assertOpen();
    const { startIso, endIso } = betweenInterval(startDateKey, endDateKey);
    const rows = this.query(
      `SELECT ${INTAKE_COLUMNS} FROM intakes
       WHERE consumed_at >= ? AND consumed_at < ?
       ORDER BY consumed_at DESC, id DESC`,
      [startIso, endIso],
    );
    return rows.map(rowToIntake);
  }

  listRecentIntakes(limit: number): Intake[] {
    this.assertOpen();
    const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0;
    const rows = this.query(
      `SELECT ${INTAKE_COLUMNS} FROM intakes ORDER BY consumed_at DESC, id DESC LIMIT ?`,
      [safeLimit],
    );
    return rows.map(rowToIntake);
  }

  totalForDay(dateKey: string): number {
    this.assertOpen();
    const { startIso, endIso } = dayInterval(dateKey);
    const rows = this.query(
      `SELECT COALESCE(SUM(amount_ml), 0) FROM intakes
       WHERE consumed_at >= ? AND consumed_at < ?`,
      [startIso, endIso],
    );
    return toNumber(rows[0]?.[0]);
  }

  async replaceReminders(reminders: ReminderRecord[]): Promise<void> {
    this.assertOpen();
    const statement = this.db.prepare(
      'INSERT OR REPLACE INTO reminders (id, scheduled_at, status, fired_at) VALUES (?, ?, ?, ?)',
    );
    try {
      this.db.run('BEGIN');
      this.db.run('DELETE FROM reminders');
      for (const reminder of reminders) {
        statement.run([
          reminder.id,
          toIso(reminder.scheduledAt),
          reminder.status,
          reminder.firedAt ? toIso(reminder.firedAt) : null,
        ]);
      }
      this.db.run('COMMIT');
    } catch (error) {
      try {
        this.db.run('ROLLBACK');
      } catch {
        // Transação já encerrada; preserva o erro original abaixo.
      }
      throw error;
    } finally {
      statement.free();
    }
    await this.enqueuePersist();
  }

  listRemindersForDay(dateKey: string): ReminderRecord[] {
    this.assertOpen();
    const { startIso, endIso } = dayInterval(dateKey);
    const rows = this.query(
      `SELECT ${REMINDER_COLUMNS} FROM reminders
       WHERE scheduled_at >= ? AND scheduled_at < ?
       ORDER BY scheduled_at ASC, id ASC`,
      [startIso, endIso],
    );
    return rows.map(rowToReminder);
  }

  async markReminder(id: string, status: ReminderStatus, firedAt?: Date): Promise<void> {
    this.assertOpen();
    const firedIso = firedAt
      ? toIso(firedAt)
      : status === 'fired'
        ? new Date().toISOString()
        : null;
    this.db.run('UPDATE reminders SET status = ?, fired_at = ? WHERE id = ?', [
      status,
      firedIso,
      id,
    ]);
    if (this.db.getRowsModified() > 0) await this.enqueuePersist();
  }

  async clearRemindersBefore(dateKey: string): Promise<void> {
    this.assertOpen();
    const { startIso } = dayInterval(dateKey);
    this.db.run('DELETE FROM reminders WHERE scheduled_at < ?', [startIso]);
    if (this.db.getRowsModified() > 0) await this.enqueuePersist();
  }

  export(): Uint8Array {
    this.assertOpen();
    return this.db.export();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.db.close();
  }
}

/** Garante a linha única de settings; retorna true quando ela foi criada agora. */
function ensureSettingsRow(
  db: SqlDatabase,
  defaults: Omit<Settings, 'updatedAt'>,
): boolean {
  const existing = db.exec('SELECT id FROM settings WHERE id = 1');
  if ((existing[0]?.values.length ?? 0) > 0) return false;

  db.run(
    'INSERT INTO settings (id, daily_goal_ml, glass_size_ml, interval_minutes, window_start, ' +
      'window_end, sound_enabled, skip_when_goal_met, autostart, updated_at) ' +
      'VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      defaults.dailyGoalMl,
      defaults.glassSizeMl,
      defaults.intervalMinutes,
      defaults.firstGlassTime,
      defaults.lastReminderTime,
      defaults.soundEnabled ? 1 : 0,
      defaults.skipWhenGoalMet ? 1 : 0,
      defaults.autostart ? 1 : 0,
      new Date().toISOString(),
    ],
  );
  return true;
}

/**
 * Abre (ou cria) o banco SQLite via sql.js usando o adapter de persistência
 * da plataforma. Roda a migração idempotente e garante os settings padrão.
 */
export async function openWaterDatabase(
  persistence: PersistenceAdapter,
  options?: OpenWaterDatabaseOptions,
): Promise<WaterRepository> {
  const SQL = await loadSqlJs(options?.locateFile);
  const bytes = await persistence.load();
  const db = new SQL.Database(bytes && bytes.length > 0 ? bytes : undefined);

  let createdSettings = false;
  try {
    db.exec(MIGRATION_SQL);
    // No celular o padrão é silêncio + vibração (nada de som de alarme);
    // no desktop o som ajuda quando o usuário está de fones ouvindo música.
    const defaults: Omit<Settings, 'updatedAt'> =
      persistence.kind === 'capacitor'
        ? { ...DEFAULT_SETTINGS, soundEnabled: false }
        : DEFAULT_SETTINGS;
    createdSettings = ensureSettingsRow(db, defaults);
  } catch (error) {
    db.close();
    throw error;
  }

  const repository = new SqlJsWaterRepository(db, persistence);
  if (createdSettings) {
    // Banco novo: persiste já o schema + defaults para sobreviver ao 1º fechamento.
    await repository.flush();
  }
  return repository;
}
