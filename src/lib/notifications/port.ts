export type PermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

/**
 * Android 14+ exige uma autorização própria para alarmes exatos
 * ("Alarmes e lembretes"). Sem ela, as notificações podem atrasar.
 */
export type ExactAlarmState = 'granted' | 'denied' | 'unsupported';

export interface NotificationScheduleItem {
  /** id numérico estável (Android/iOS) */
  id: number;
  /** identificador textual do slot, ex.: reminder-2026-12-12-0 */
  slotId: string;
  title: string;
  body: string;
  /** ISO 8601 */
  at: string;
}

export interface ScheduleOptions {
  soundEnabled: boolean;
}

/**
 * Porta de notificações: isola o domínio das APIs de cada plataforma.
 * Ver docs/SPECS.md §6.
 */
export interface NotificationPort {
  readonly kind: 'electron' | 'capacitor' | 'web';
  ensurePermissions(): Promise<PermissionState>;
  cancelAll(): Promise<void>;
  schedule(items: NotificationScheduleItem[], options: ScheduleOptions): Promise<void>;
  /** Notificação imediata para o botão "Testar notificação". */
  notifyNow(title: string, body: string, options?: ScheduleOptions): Promise<void>;

  /** Disponível apenas no Android; demais plataformas retornam 'unsupported'. */
  getExactAlarmState?(): Promise<ExactAlarmState>;
  /** Abre a tela do sistema para permitir alarmes exatos (Android 14+). */
  requestExactAlarm?(): Promise<void>;
}
