import { contextBridge, ipcRenderer } from 'electron';

/**
 * Espelho estrutural de `src/lib/platform/electron-api.ts` (ElectronAPI).
 * Não importamos o tipo da pasta `src/` porque o `electron/tsconfig.json`
 * tem `rootDir: "."` — importar de fora quebraria a compilação (TS6059).
 */
interface ElectronNotificationItem {
  id: number;
  slotId: string;
  title: string;
  body: string;
  at: string;
}

interface ReminderFiredPayload {
  id: number;
  slotId: string;
}

interface ElectronAPI {
  platform: 'electron';
  db: {
    load(): Promise<Uint8Array | null>;
    save(data: Uint8Array): Promise<boolean>;
  };
  notify: {
    schedule(items: ElectronNotificationItem[]): Promise<void>;
    cancelAll(): Promise<void>;
    test(): Promise<void>;
  };
  autostart: {
    set(enabled: boolean): Promise<boolean>;
    get(): Promise<boolean>;
  };
  onNotificationClick(callback: () => void): () => void;
  onReminderFired(callback: (payload: ReminderFiredPayload) => void): () => void;
  onTrayAddGlass(callback: () => void): () => void;
  onResume(callback: () => void): () => void;
}

const MAX_SCHEDULE_ITEMS = 64;
const MAX_SLOT_ID_LENGTH = 128;
const MAX_TITLE_LENGTH = 256;
const MAX_BODY_LENGTH = 512;

function toUint8Array(value: unknown): Uint8Array | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    const view = value as ArrayBufferView;
    return new Uint8Array(
      view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength),
    );
  }
  if (Array.isArray(value)) {
    const numbers: number[] = [];
    for (const entry of value) {
      if (typeof entry !== 'number') return null;
      numbers.push(entry);
    }
    return Uint8Array.from(numbers);
  }
  return null;
}

function sanitizeScheduleItems(
  items: ElectronNotificationItem[],
): ElectronNotificationItem[] {
  if (!Array.isArray(items)) {
    throw new TypeError('notify.schedule: items deve ser um array');
  }
  if (items.length > MAX_SCHEDULE_ITEMS) {
    throw new RangeError(
      `notify.schedule: máximo de ${MAX_SCHEDULE_ITEMS} itens por agendamento`,
    );
  }
  return items.map((item, index) => {
    if (item === null || typeof item !== 'object') {
      throw new TypeError(`notify.schedule: item[${index}] inválido`);
    }
    const { id, slotId, title, body, at } = item;
    if (typeof id !== 'number' || !Number.isFinite(id)) {
      throw new TypeError(`notify.schedule: item[${index}].id inválido`);
    }
    if (typeof slotId !== 'string' || slotId.length === 0) {
      throw new TypeError(`notify.schedule: item[${index}].slotId inválido`);
    }
    if (typeof title !== 'string' || title.length === 0) {
      throw new TypeError(`notify.schedule: item[${index}].title inválido`);
    }
    if (typeof body !== 'string') {
      throw new TypeError(`notify.schedule: item[${index}].body inválido`);
    }
    if (typeof at !== 'string' || at.length === 0 || !Number.isFinite(Date.parse(at))) {
      throw new TypeError(`notify.schedule: item[${index}].at inválido`);
    }
    return {
      id: Math.trunc(id),
      slotId: slotId.slice(0, MAX_SLOT_ID_LENGTH),
      title: title.slice(0, MAX_TITLE_LENGTH),
      body: body.slice(0, MAX_BODY_LENGTH),
      at,
    };
  });
}

function subscribe(
  channel: string,
  handler: (payload: unknown) => void,
): () => void {
  const listener = (_event: unknown, payload?: unknown): void => {
    handler(payload);
  };
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const api: ElectronAPI = {
  platform: 'electron',

  db: {
    async load(): Promise<Uint8Array | null> {
      const result: unknown = await ipcRenderer.invoke('db:load');
      if (result === null || result === undefined) return null;
      const bytes = toUint8Array(result);
      if (bytes === null) {
        throw new TypeError('db.load: resposta inesperada do processo principal');
      }
      return bytes;
    },
    async save(data: Uint8Array): Promise<boolean> {
      if (!(data instanceof Uint8Array)) {
        throw new TypeError('db.save: data deve ser Uint8Array');
      }
      const result: unknown = await ipcRenderer.invoke('db:save', data);
      return result === true;
    },
  },

  notify: {
    async schedule(items: ElectronNotificationItem[]): Promise<void> {
      const sanitized = sanitizeScheduleItems(items);
      await ipcRenderer.invoke('notify:schedule', sanitized);
    },
    async cancelAll(): Promise<void> {
      await ipcRenderer.invoke('notify:cancel-all');
    },
    async test(): Promise<void> {
      await ipcRenderer.invoke('notify:test');
    },
  },

  autostart: {
    async set(enabled: boolean): Promise<boolean> {
      if (typeof enabled !== 'boolean') {
        throw new TypeError('autostart.set: enabled deve ser boolean');
      }
      const result: unknown = await ipcRenderer.invoke('autostart:set', enabled);
      return result === true;
    },
    async get(): Promise<boolean> {
      const result: unknown = await ipcRenderer.invoke('autostart:get');
      return result === true;
    },
  },

  onNotificationClick(callback: () => void): () => void {
    return subscribe('notify:clicked', () => {
      callback();
    });
  },

  onReminderFired(callback: (payload: ReminderFiredPayload) => void): () => void {
    return subscribe('reminder:fired', (payload) => {
      if (payload === null || typeof payload !== 'object') return;
      const raw = payload as Record<string, unknown>;
      const id = raw.id;
      const slotId = raw.slotId;
      if (typeof id !== 'number' || !Number.isFinite(id)) return;
      if (typeof slotId !== 'string') return;
      callback({ id, slotId });
    });
  },

  onTrayAddGlass(callback: () => void): () => void {
    return subscribe('tray:add-glass', () => {
      callback();
    });
  },

  onResume(callback: () => void): () => void {
    return subscribe('power:resume', () => {
      callback();
    });
  },
};

contextBridge.exposeInMainWorld('electronAPI', api);
