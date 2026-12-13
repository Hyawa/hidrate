import type { PersistenceAdapter } from '@/lib/db/contract';
import type { ElectronAPI } from '@/lib/platform/electron-api';

/**
 * Persistência no desktop (Electron): bytes trocados via IPC
 * (`window.electronAPI.db.load/save`), onde o processo principal grava
 * `water.sqlite` em `app.getPath('userData')` de forma atômica.
 */
export class ElectronPersistence implements PersistenceAdapter {
  readonly kind = 'electron' as const;

  constructor(private readonly apiOverride?: ElectronAPI) {}

  private getApi(): ElectronAPI {
    const api = this.apiOverride ?? globalThis.window?.electronAPI;
    if (!api?.db) {
      throw new Error(
        'ElectronPersistence: window.electronAPI indisponível. ' +
          'Este adapter só pode ser usado dentro do Electron (preload com contextBridge).',
      );
    }
    return api;
  }

  async load(): Promise<Uint8Array | null> {
    const result: unknown = await this.getApi().db.load();
    if (result == null) return null;
    if (result instanceof Uint8Array) return result;
    if (result instanceof ArrayBuffer) return new Uint8Array(result);
    if (Array.isArray(result)) return Uint8Array.from(result as number[]);
    throw new Error('ElectronPersistence: resposta inesperada de db:load (esperado Uint8Array).');
  }

  async save(data: Uint8Array): Promise<void> {
    const ok = await this.getApi().db.save(data);
    if (ok === false) {
      throw new Error('ElectronPersistence: db:save retornou false (falha ao gravar o banco).');
    }
  }
}
