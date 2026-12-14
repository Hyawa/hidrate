import type {
  NotificationPort,
  NotificationScheduleItem,
  PermissionState,
  ScheduleOptions,
} from '@/lib/notifications/port';
import type { ElectronAPI } from '@/lib/platform/electron-api';

/**
 * Adapter desktop: exibe notificações no processo principal via IPC.
 * O som do alarme é responsabilidade do renderer (Web Audio, `sound.ts`),
 * por isso `soundEnabled` é ignorado aqui — ver docs/SPECS.md §6 e §7.
 */
export class ElectronNotifications implements NotificationPort {
  readonly kind = 'electron' as const;

  private get api(): ElectronAPI | undefined {
    return typeof window !== 'undefined' ? window.electronAPI : undefined;
  }

  async ensurePermissions(): Promise<PermissionState> {
    return this.api?.notify ? 'granted' : 'unsupported';
  }

  async cancelAll(): Promise<void> {
    await this.api?.notify.cancelAll();
  }

  async schedule(
    items: NotificationScheduleItem[],
    _options: ScheduleOptions,
  ): Promise<void> {
    if (!this.api?.notify) return;
    await this.api.notify.schedule(items);
  }

  async notifyNow(
    _title: string,
    _body: string,
    _options?: ScheduleOptions,
  ): Promise<void> {
    if (!this.api?.notify) return;
    await this.api.notify.test();
  }
}
