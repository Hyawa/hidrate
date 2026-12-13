import { Capacitor } from '@capacitor/core';

import type { PersistenceAdapter } from '@/lib/db/contract';
import { CapacitorPersistence } from '@/lib/platform/capacitor-persistence';
import { ElectronPersistence } from '@/lib/platform/electron-persistence';
import { WebPersistence } from '@/lib/platform/web-persistence';

/**
 * Escolhe o adapter de persistência conforme a plataforma em execução:
 * Electron (preload expôs `window.electronAPI`) → Capacitor nativo → Web.
 */
export function createPersistence(): PersistenceAdapter {
  if (typeof window !== 'undefined' && window.electronAPI) {
    return new ElectronPersistence(window.electronAPI);
  }
  if (Capacitor.isNativePlatform()) {
    return new CapacitorPersistence();
  }
  return new WebPersistence();
}
