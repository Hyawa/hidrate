import type {
  NotificationPort,
  NotificationScheduleItem,
  PermissionState,
  ScheduleOptions,
} from '@/lib/notifications/port';

/**
 * Adapter de desenvolvimento para o navegador: API Web de Notificações + timers.
 * Não garante entrega em background — em produção usam-se Electron/Capacitor.
 * Ver docs/SPECS.md §6.
 */
export class WebNotifications implements NotificationPort {
  readonly kind = 'web' as const;

  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();

  private get supported(): boolean {
    return typeof window !== 'undefined' && 'Notification' in window;
  }

  async ensurePermissions(): Promise<PermissionState> {
    if (!this.supported) return 'unsupported';
    switch (Notification.permission) {
      case 'granted':
        return 'granted';
      case 'denied':
        return 'denied';
      case 'default':
        // Não pedimos permissão aqui: o hook chama `ensurePermissions` na
        // montagem, sem gesto do usuário, e o navegador pode bloquear/silenciar.
        return 'prompt';
      default:
        return 'prompt';
    }
  }

  private clearTimers(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }

  async cancelAll(): Promise<void> {
    this.clearTimers();
  }

  async schedule(
    items: NotificationScheduleItem[],
    _options: ScheduleOptions,
  ): Promise<void> {
    this.clearTimers();
    if (!this.supported) return;

    const now = Date.now();
    for (const item of items) {
      const at = new Date(item.at).getTime();
      if (!Number.isFinite(at) || at <= now) continue;

      const previous = this.timers.get(item.id);
      if (previous !== undefined) clearTimeout(previous);

      const timer = setTimeout(() => {
        this.timers.delete(item.id);
        if (!this.supported || Notification.permission !== 'granted') return;
        try {
          new Notification(item.title, { body: item.body, tag: item.slotId });
        } catch {
          // Contexto inseguro ou navegador instável: silencioso em dev.
        }
      }, at - now);

      this.timers.set(item.id, timer);
    }
  }

  async notifyNow(
    title: string,
    body: string,
    options?: ScheduleOptions,
  ): Promise<void> {
    if (!this.supported) return;

    // `notifyNow` vem do gesto do usuário ("Testar notificação"): aqui sim
    // podemos pedir a permissão se ela ainda está em 'default'.
    if (Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        return;
      }
    }

    if (Notification.permission !== 'granted') return;
    try {
      new Notification(title, { body, silent: options?.soundEnabled === false });
    } catch {
      // Contexto inseguro ou navegador instável: silencioso em dev.
    }
  }
}
