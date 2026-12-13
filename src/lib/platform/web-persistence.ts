import type { PersistenceAdapter } from '@/lib/db/contract';
import { decodeBase64, encodeBase64 } from '@/lib/platform/base64';

const STORAGE_KEY = 'hidrate:db';

/**
 * Persistência apenas para desenvolvimento no navegador:
 * bytes do SQLite em base64 dentro de `localStorage`.
 * Não garante lembretes em background — em produção use Electron/Capacitor.
 */
export class WebPersistence implements PersistenceAdapter {
  readonly kind = 'web' as const;

  constructor(private readonly storageOverride?: Storage) {}

  private getStorage(): Storage {
    return this.storageOverride ?? globalThis.localStorage;
  }

  async load(): Promise<Uint8Array | null> {
    try {
      const stored = this.getStorage().getItem(STORAGE_KEY);
      if (!stored) return null;
      const bytes = decodeBase64(stored);
      return bytes.length > 0 ? bytes : null;
    } catch {
      return null;
    }
  }

  async save(data: Uint8Array): Promise<void> {
    this.getStorage().setItem(STORAGE_KEY, encodeBase64(data));
  }
}
