import { Capacitor } from '@capacitor/core';
import { CapacitorNotifications } from '@/lib/notifications/capacitor';
import { ElectronNotifications } from '@/lib/notifications/electron';
import type { NotificationPort } from '@/lib/notifications/port';
import { WebNotifications } from '@/lib/notifications/web';

export { CapacitorNotifications } from '@/lib/notifications/capacitor';
export { ElectronNotifications } from '@/lib/notifications/electron';
export { WebNotifications } from '@/lib/notifications/web';
export type {
  ExactAlarmState,
  NotificationPort,
  NotificationScheduleItem,
  PermissionState,
  ScheduleOptions,
} from '@/lib/notifications/port';

let instance: NotificationPort | null = null;

function isNativeCapacitor(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/**
 * Retorna o adapter de notificações da plataforma atual (singleton):
 * Electron se `window.electronAPI` existe; Capacitor se estiver nativo;
 * senão, o fallback Web. Seguro no navegador: o plugin nativo é apenas
 * instanciado quando `isNativePlatform()` é verdadeiro.
 */
export function getNotificationPort(): NotificationPort {
  if (instance) return instance;

  if (typeof window !== 'undefined' && window.electronAPI) {
    instance = new ElectronNotifications();
  } else if (isNativeCapacitor()) {
    instance = new CapacitorNotifications();
  } else {
    instance = new WebNotifications();
  }

  return instance;
}
