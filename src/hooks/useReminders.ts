import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getNotificationPort } from '@/lib/notifications';
import type { PermissionState } from '@/lib/notifications/port';
import { dayKey, formatClock } from '@/lib/time';
import {
  nextReminder,
  planDay,
  scheduleFingerprint,
  type PlannedReminder,
  type SchedulePlan,
} from '@/lib/scheduler';
import type { Settings } from '@/lib/types';
import { playAlarm } from '@/lib/sound';

export interface UseRemindersResult {
  permission: PermissionState;
  plan: SchedulePlan;
  nextAt: Date | null;
  now: Date;
  remainingMs: number | null;
  reschedule: () => void;
  requestPermission: () => Promise<PermissionState>;
  testNotification: () => Promise<void>;
}

/**
 * Mantém o agendamento do dia sincronizado com as configurações e o consumo.
 * Sempre cancela antes de reagendar — ver docs/SPECS.md §6.3.
 */
export function useReminders(
  settings: Settings,
  todayTotal: number,
  ready: boolean,
  refresh: () => Promise<void>,
): UseRemindersResult {
  const port = useMemo(() => getNotificationPort(), []);
  const [permission, setPermission] = useState<PermissionState>('prompt');
  const [plan, setPlan] = useState<SchedulePlan>(() =>
    planDay(settings, new Date(), todayTotal),
  );
  const [tick, setTick] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  const reschedule = useCallback(() => setTick((value) => value + 1), []);

  const fingerprint = scheduleFingerprint(settings, now, todayTotal);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;

    const run = async () => {
      if (cancelled) return;
      const current = await port.ensurePermissions();
      if (cancelled) return;
      setPermission(current);

      const currentPlan = planDay(settings, new Date(), todayTotal);
      setPlan(currentPlan);

      await port.cancelAll();
      if (cancelled) return;

      if (current === 'granted') {
        const upcoming = currentPlan.reminders.filter(
          (reminder) => reminder.at.getTime() > Date.now(),
        );
        if (upcoming.length > 0) {
          await port.schedule(
            upcoming.map((reminder) => ({
              id: reminder.notificationId,
              slotId: reminder.id,
              title: 'Hora de beber água 💧',
              body:
                todayTotal >= settings.dailyGoalMl
                  ? 'Meta atingida! Continue se hidratando.'
                  : `Você já bebeu ${todayTotal} ml de ${settings.dailyGoalMl} ml hoje.`,
              at: reminder.at.toISOString(),
            })),
            { soundEnabled: settings.soundEnabled },
          );
        }
      }
    };

    // Serializa cancelamento/agendamento: evita que um efeito antigo cancele
    // a programação nova ao trocar configurações rapidamente.
    queueRef.current = queueRef.current.then(run).catch((error: unknown) => {
      console.error('Falha ao atualizar notificações:', error);
    });

    return () => {
      cancelled = true;
    };
    // fingerprint resume todas as entradas relevantes do agendamento.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, port, fingerprint, tick, settings.dailyGoalMl, settings.soundEnabled, todayTotal]);

  // Reagenda quando o dia vira.
  useEffect(() => {
    if (!ready) return;
    let lastKey = dayKey(new Date());
    const timer = window.setInterval(() => {
      const current = dayKey(new Date());
      if (current !== lastKey) {
        lastKey = current;
        reschedule();
        void refresh();
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [ready, reschedule, refresh]);

  // Relógio da contagem regressiva.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  // Eventos do Electron: retomada do sono, clique na notificação e tray.
  useEffect(() => {
    const api = window.electronAPI;
    if (!api) return;
    const offResume = api.onResume(() => {
      reschedule();
      void refresh();
    });
    const offFired = api.onReminderFired(() => {
      if (settings.soundEnabled) void playAlarm();
    });
    return () => {
      offResume();
      offFired();
    };
  }, [reschedule, refresh, settings.soundEnabled]);

  const next: PlannedReminder | null = nextReminder(plan.reminders, now);
  const remainingMs = next ? next.at.getTime() - now.getTime() : null;

  const requestPermission = useCallback(async () => {
    const state = await port.ensurePermissions();
    setPermission(state);
    return state;
  }, [port]);

  const testNotification = useCallback(async () => {
    await port.notifyNow(
      'Hidrate — teste',
      `Notificações funcionando. Próximo lembrete às ${
        next ? formatClock(next.at.getHours() * 60 + next.at.getMinutes()) : '--:--'
      }.`,
    );
    if (settings.soundEnabled) await playAlarm();
  }, [port, next, settings.soundEnabled]);

  return {
    permission,
    plan,
    nextAt: next?.at ?? null,
    now,
    remainingMs,
    reschedule,
    requestPermission,
    testNotification,
  };
}
