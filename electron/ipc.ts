import { app, ipcMain, Notification, powerMonitor } from 'electron';
import type { BrowserWindow } from 'electron';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Tamanho máximo aceito para o arquivo SQLite (100 MB). */
const MAX_DB_BYTES = 100 * 1024 * 1024;
/** Limite de itens aceitos por `notify:schedule`. */
const MAX_SCHEDULE_ITEMS = 64;
/** Maior delay suportado por `setTimeout` sem overflow (2^31 - 1 ms). */
const MAX_TIMEOUT_MS = 2_147_483_647;

interface ValidatedScheduleItem {
  id: number;
  slotId: string;
  title: string;
  body: string;
  at: string;
  targetMs: number;
}

export interface RegisterIpcHandlersOptions {
  getWindow: () => BrowserWindow | null;
  showWindow: () => void;
}

export interface RegisterIpcHandlersResult {
  /** Cancela todos os timers de notificação pendentes. */
  clearNotificationTimers: () => void;
}

/** Timers ativos, chaveados por `${id}:${slotId}`. */
const timers = new Map<string, NodeJS.Timeout>();

let registered = false;

function timerKey(item: ValidatedScheduleItem): string {
  return `${item.id}:${item.slotId}`;
}

export function clearNotificationTimers(): void {
  for (const timeout of timers.values()) {
    clearTimeout(timeout);
  }
  timers.clear();
}

function sendToRenderer(
  getWindow: () => BrowserWindow | null,
  channel: string,
  payload?: unknown,
): void {
  const win = getWindow();
  if (!win || win.isDestroyed()) return;
  const { webContents } = win;
  if (webContents.isDestroyed()) return;
  if (payload === undefined) {
    webContents.send(channel);
  } else {
    webContents.send(channel, payload);
  }
}

function dbFilePath(): string {
  return join(app.getPath('userData'), 'water.sqlite');
}

function toUint8Array(value: unknown, channel: string): Uint8Array {
  if (value instanceof Uint8Array) {
    // Cobre também Buffer (subclasse de Uint8Array no main).
    return value;
  }
  if (value instanceof ArrayBuffer) {
    return new Uint8Array(value);
  }
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  throw new TypeError(`${channel}: payload deve ser Uint8Array/Buffer`);
}

function validateScheduleItems(payload: unknown): ValidatedScheduleItem[] {
  if (!Array.isArray(payload)) {
    throw new TypeError('notify:schedule: items deve ser um array');
  }
  if (payload.length > MAX_SCHEDULE_ITEMS) {
    throw new RangeError(
      `notify:schedule: máximo de ${MAX_SCHEDULE_ITEMS} itens por agendamento`,
    );
  }

  return payload.map((raw, index) => {
    if (raw === null || typeof raw !== 'object') {
      throw new TypeError(`notify:schedule: item[${index}] inválido`);
    }
    const item = raw as Record<string, unknown>;

    const id = item.id;
    if (typeof id !== 'number' || !Number.isFinite(id)) {
      throw new TypeError(`notify:schedule: item[${index}].id deve ser número finito`);
    }

    const slotId = item.slotId;
    if (typeof slotId !== 'string' || slotId.trim().length === 0 || slotId.length > 128) {
      throw new TypeError(`notify:schedule: item[${index}].slotId inválido`);
    }

    const title = item.title;
    if (typeof title !== 'string' || title.length === 0 || title.length > 256) {
      throw new TypeError(`notify:schedule: item[${index}].title inválido`);
    }

    const body = item.body;
    if (typeof body !== 'string' || body.length > 512) {
      throw new TypeError(`notify:schedule: item[${index}].body inválido`);
    }

    const at = item.at;
    if (typeof at !== 'string' || at.length === 0) {
      throw new TypeError(`notify:schedule: item[${index}].at deve ser string ISO 8601`);
    }
    const targetMs = Date.parse(at);
    if (!Number.isFinite(targetMs)) {
      throw new TypeError(`notify:schedule: item[${index}].at não é uma data válida`);
    }

    return {
      id: Math.trunc(id),
      slotId,
      title,
      body,
      at,
      targetMs,
    };
  });
}

function showNotification(
  options: RegisterIpcHandlersOptions,
  title: string,
  body: string,
): Notification | null {
  try {
    const notification = new Notification({ title, body, silent: true });
    notification.on('click', () => {
      options.showWindow();
      sendToRenderer(options.getWindow, 'notify:clicked');
    });
    notification.show();
    return notification;
  } catch {
    return null;
  }
}

function fireReminder(
  options: RegisterIpcHandlersOptions,
  item: ValidatedScheduleItem,
): void {
  showNotification(options, item.title, item.body);
  sendToRenderer(options.getWindow, 'reminder:fired', {
    id: item.id,
    slotId: item.slotId,
  });
}

function armTimer(options: RegisterIpcHandlersOptions, item: ValidatedScheduleItem): void {
  const key = timerKey(item);
  const existing = timers.get(key);
  if (existing) {
    clearTimeout(existing);
    timers.delete(key);
  }

  const remaining = item.targetMs - Date.now();
  if (remaining <= 0) {
    return;
  }

  const delay = Math.min(remaining, MAX_TIMEOUT_MS);
  const timeout = setTimeout(() => {
    timers.delete(key);
    if (Date.now() < item.targetMs) {
      // Chunk de 2^31-1 ms esgotado (ou disparo antecipado): rearma.
      armTimer(options, item);
      return;
    }
    fireReminder(options, item);
  }, delay);
  timers.set(key, timeout);
}

export function registerIpcHandlers(
  options: RegisterIpcHandlersOptions,
): RegisterIpcHandlersResult {
  if (registered) {
    return { clearNotificationTimers };
  }
  registered = true;

  ipcMain.handle('db:load', async (): Promise<Uint8Array | null> => {
    const filePath = dbFilePath();
    let info;
    try {
      info = await stat(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw error;
    }
    if (info.size > MAX_DB_BYTES) {
      throw new RangeError('db:load: arquivo excede o tamanho máximo de 100 MB');
    }
    const data = await readFile(filePath);
    return new Uint8Array(data);
  });

  ipcMain.handle('db:save', async (_event, payload: unknown): Promise<true> => {
    const bytes = toUint8Array(payload, 'db:save');
    if (bytes.byteLength > MAX_DB_BYTES) {
      throw new RangeError('db:save: payload excede o tamanho máximo de 100 MB');
    }
    const userData = app.getPath('userData');
    await mkdir(userData, { recursive: true });
    const targetPath = dbFilePath();
    const tmpPath = join(userData, 'water.sqlite.tmp');
    await writeFile(tmpPath, bytes);
    await rename(tmpPath, targetPath);
    return true;
  });

  ipcMain.handle('notify:schedule', async (_event, payload: unknown): Promise<void> => {
    const items = validateScheduleItems(payload);
    clearNotificationTimers();
    for (const item of items) {
      armTimer(options, item);
    }
  });

  ipcMain.handle('notify:cancel-all', async (): Promise<void> => {
    clearNotificationTimers();
  });

  ipcMain.handle('notify:test', async (): Promise<void> => {
    showNotification(
      options,
      'Hidrate',
      'Notificação de teste — os lembretes estão funcionando.',
    );
  });

  ipcMain.handle('autostart:set', async (_event, payload: unknown): Promise<boolean> => {
    if (typeof payload !== 'boolean') {
      throw new TypeError('autostart:set: payload deve ser boolean');
    }
    app.setLoginItemSettings({ openAtLogin: payload });
    // Return operation success, not the requested setting value. `false` is
    // a valid request to disable autostart and must not block other settings.
    return true;
  });

  ipcMain.handle('autostart:get', async (): Promise<boolean> => {
    return app.getLoginItemSettings().openAtLogin;
  });

  powerMonitor.on('resume', () => {
    sendToRenderer(options.getWindow, 'power:resume');
  });

  return { clearNotificationTimers };
}
