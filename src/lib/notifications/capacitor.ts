import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type {
  ExactAlarmState,
  NotificationPort,
  NotificationScheduleItem,
  PermissionState,
  ScheduleOptions,
} from '@/lib/notifications/port';

const SOUND_CHANNEL_ID = 'hidrate-sound';
const SILENT_CHANNEL_ID = 'hidrate-silent';
const CHANNEL_NAME = 'Lembretes de hidratação';
const ALARM_SOUND = 'alarm.wav';
/**
 * WAV de silêncio. No Android 8+ o som é imutável por canal, então alternar
 * "som do alarme" exige canais distintos (e não dá para remover o som do
 * canal depois de criado).
 */
const SILENT_SOUND = 'silent.wav';
const SMALL_ICON = 'ic_stat_hidrate';
const ICON_COLOR = '#0ea5e9';
const TEST_NOTIFICATION_ID = 999999;

/** Mapeia o `PermissionState` do Capacitor para o do port (ex.: 'prompt-with-rationale' -> 'prompt'). */
function mapPermission(display: string): PermissionState {
  switch (display) {
    case 'granted':
      return 'granted';
    case 'denied':
      return 'denied';
    case 'prompt':
    case 'prompt-with-rationale':
      return 'prompt';
    default:
      return 'prompt';
  }
}

/**
 * Adapter mobile (Android/iOS): delega ao sistema operacional via
 * `@capacitor/local-notifications`, disparando mesmo em background.
 * Ver docs/SPECS.md §6 e §7.
 */
export class CapacitorNotifications implements NotificationPort {
  readonly kind = 'capacitor' as const;

  async ensurePermissions(): Promise<PermissionState> {
    const status = await LocalNotifications.checkPermissions();
    let display = status.display;

    // O Capacitor 9 não expõe `canRequest` no tipo; lemos defensivamente e,
    // na ausência do campo, derivamos do estado (denied = não requisitável).
    const canRequestFlag = (status as { canRequest?: unknown }).canRequest;
    const canRequest =
      typeof canRequestFlag === 'boolean'
        ? canRequestFlag
        : display === 'prompt' || display === 'prompt-with-rationale';

    if (display !== 'granted' && canRequest) {
      display = (await LocalNotifications.requestPermissions()).display;
    }

    return mapPermission(display);
  }

  /** Cria/garante o canal Android do Hidrate. Idempotente: ignora erro de canal já existente. */
  private async ensureChannel(soundEnabled: boolean): Promise<void> {
    try {
      await LocalNotifications.createChannel({
        id: soundEnabled ? SOUND_CHANNEL_ID : SILENT_CHANNEL_ID,
        name: CHANNEL_NAME,
        importance: 5,
        sound: soundEnabled ? ALARM_SOUND : SILENT_SOUND,
        vibration: true,
      });
    } catch {
      // Canal já existente, ou plataforma sem suporte a canais (iOS/web).
    }
  }

  private isAndroid(): boolean {
    try {
      return Capacitor.getPlatform() === 'android';
    } catch {
      return false;
    }
  }

  /** O agendamento exato precisa de autorização própria no Android 12+. */
  private async exactAlarmGranted(): Promise<boolean> {
    if (!this.isAndroid()) return false;
    try {
      const status = await LocalNotifications.checkExactNotificationSetting();
      return status.exact_alarm === 'granted';
    } catch {
      return false;
    }
  }

  async getExactAlarmState(): Promise<ExactAlarmState> {
    if (!this.isAndroid()) return 'unsupported';
    return (await this.exactAlarmGranted()) ? 'granted' : 'denied';
  }

  async requestExactAlarm(): Promise<void> {
    if (!this.isAndroid()) return;
    try {
      await LocalNotifications.changeExactNotificationSetting();
    } catch {
      // Sem suporte/atividade disponível: o usuário pode ajustar manualmente.
    }
  }

  async cancelAll(): Promise<void> {
    const { notifications: pending } = await LocalNotifications.getPending();
    if (pending.length === 0) return;
    await LocalNotifications.cancel({
      notifications: pending.map(({ id }) => ({ id })),
    });
  }

  async schedule(
    items: NotificationScheduleItem[],
    options: ScheduleOptions,
  ): Promise<void> {
    await this.ensureChannel(options.soundEnabled);
    if (items.length === 0) return;

    const exact = await this.exactAlarmGranted();
    const androidOptions = this.isAndroid() ? { isExactNotification: exact } : {};

    await LocalNotifications.schedule({
      notifications: items.map((item) => ({
        id: item.id,
        title: item.title,
        body: item.body,
        schedule: {
          at: new Date(item.at),
          allowWhileIdle: true,
        },
        channelId: options.soundEnabled ? SOUND_CHANNEL_ID : SILENT_CHANNEL_ID,
        sound: options.soundEnabled ? ALARM_SOUND : SILENT_SOUND,
        smallIcon: SMALL_ICON,
        iconColor: ICON_COLOR,
        extra: { slotId: item.slotId },
        ...androidOptions,
      })),
    });
  }

  async notifyNow(
    title: string,
    body: string,
    options?: ScheduleOptions,
  ): Promise<void> {
    const soundEnabled = options?.soundEnabled ?? true;
    await this.ensureChannel(soundEnabled);
    const exact = await this.exactAlarmGranted();
    await LocalNotifications.schedule({
      notifications: [
        {
          id: TEST_NOTIFICATION_ID,
          title,
          body,
          schedule: {
            at: new Date(Date.now() + 1000),
            allowWhileIdle: true,
          },
          channelId: soundEnabled ? SOUND_CHANNEL_ID : SILENT_CHANNEL_ID,
          sound: soundEnabled ? ALARM_SOUND : SILENT_SOUND,
          smallIcon: SMALL_ICON,
          iconColor: ICON_COLOR,
          extra: { slotId: 'test' },
          ...(this.isAndroid() ? { isExactNotification: exact } : {}),
        },
      ],
    });
  }
}
