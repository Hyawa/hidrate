import { LocalNotifications } from '@capacitor/local-notifications';
import type {
  NotificationPort,
  NotificationScheduleItem,
  PermissionState,
  ScheduleOptions,
} from '@/lib/notifications/port';

const CHANNEL_ID = 'hidrate';
const CHANNEL_NAME = 'Lembretes de hidratação';
const ALARM_SOUND = 'alarm.wav';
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
  private async ensureChannel(): Promise<void> {
    try {
      await LocalNotifications.createChannel({
        id: CHANNEL_ID,
        name: CHANNEL_NAME,
        importance: 5,
        sound: ALARM_SOUND,
        vibration: true,
      });
    } catch {
      // Canal já existente, ou plataforma sem suporte a canais (iOS/web).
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
    await this.ensureChannel();
    if (items.length === 0) return;

    await LocalNotifications.schedule({
      notifications: items.map((item) => ({
        id: item.id,
        title: item.title,
        body: item.body,
        schedule: {
          at: new Date(item.at),
          allowWhileIdle: true,
        },
        channelId: CHANNEL_ID,
        sound: options.soundEnabled ? ALARM_SOUND : undefined,
        smallIcon: SMALL_ICON,
        iconColor: ICON_COLOR,
        extra: { slotId: item.slotId },
      })),
    });
  }

  async notifyNow(title: string, body: string): Promise<void> {
    await this.ensureChannel();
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
          channelId: CHANNEL_ID,
          // O port não recebe `soundEnabled` em `notifyNow`; o teste sempre toca o alarme.
          sound: ALARM_SOUND,
          smallIcon: SMALL_ICON,
          iconColor: ICON_COLOR,
          extra: { slotId: 'test' },
        },
      ],
    });
  }
}
