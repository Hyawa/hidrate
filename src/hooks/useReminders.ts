import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getNotificationPort } from '@/lib/notifications';
import type { ExactAlarmState, PermissionState } from '@/lib/notifications/port';
import { dayKey, formatClock, parseClock } from '@/lib/time';
import {
  nextReminder,
  planDay,
  planPending,
  predictedAnchorMinutes,
  scheduleFingerprint,
  type DayAnchor,
  type PlannedReminder,
  type SchedulePlan,
} from '@/lib/scheduler';
import type { Settings } from '@/lib/types';
import { playAlarm } from '@/lib/sound';

export interface UseRemindersResult {
  permission: PermissionState;
  /** Android 14+: autorização para alarmes exatos. */
  exactAlarm: ExactAlarmState;
  plan: SchedulePlan;
  nextAt: Date | null;
  now: Date;
  remainingMs: number | null;
  reschedule: () => void;
  requestPermission: () => Promise<PermissionState>;
  requestExactAlarm: () => Promise<ExactAlarmState>;
  testNotification: () => Promise<void>;
}

/**
 * Mantém o agendamento (hoje + próximos dias) sincronizado com as
 * configurações e o consumo. Os horários são ancorados no primeiro copo do
 * dia; antes disso vale o horário previsto. Sempre cancela antes de reagendar
 * — ver docs/SPECS.md §6.3 e §8.
 */
export function useReminders(
  settings: Settings,
  todayTotal: number,
  todayFirstIntakeAt: Date | null,
  recentFirstIntakeMinutes: number[],
  ready: boolean,
  refresh: () => Promise<void>,
): UseRemindersResult {
  const port = useMemo(() => getNotificationPort(), []);
  const [permission, setPermission] = useState<PermissionState>('prompt');
  const [exactAlarm, setExactAlarm] = useState<ExactAlarmState>('unsupported');

  const predictedMinutes = useMemo(() => {
    const limit = parseClock(settings.lastReminderTime);
    // 30 min de folga para o aviso "bora começar" caber antes do silêncio.
    const latest = limit == null ? undefined : Math.max(0, limit - 30);
    return predictedAnchorMinutes(recentFirstIntakeMinutes, settings.firstGlassTime, latest);
  }, [recentFirstIntakeMinutes, settings.firstGlassTime, settings.lastReminderTime]);

  const anchor = useMemo<DayAnchor>(
    () => ({ actual: todayFirstIntakeAt, predictedMinutes }),
    [todayFirstIntakeAt, predictedMinutes],
  );

  const [plan, setPlan] = useState<SchedulePlan>(() =>
    planDay(settings, new Date(), todayTotal, {
      actual: todayFirstIntakeAt,
      predictedMinutes,
    }),
  );
  const [tick, setTick] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  const reschedule = useCallback(() => setTick((value) => value + 1), []);

  const fingerprint = scheduleFingerprint(settings, now, todayTotal, anchor);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;

    const run = async () => {
      if (cancelled) return;
      const current = await port.ensurePermissions();
      if (cancelled) return;
      setPermission(current);

      try {
        const exact = await port.getExactAlarmState?.();
        if (!cancelled && exact) setExactAlarm(exact);
      } catch {
        // Sem suporte ao conceito de alarme exato.
      }

      const momento = new Date();
      const currentPlan = planDay(settings, momento, todayTotal, {
        actual: todayFirstIntakeAt,
        predictedMinutes,
      });
      setPlan(currentPlan);

      await port.cancelAll();
      if (cancelled) return;

      if (current === 'granted') {
        // Agenda hoje e os próximos dias: os lembretes continuam chegando
        // mesmo se o app ficar fechado por vários dias. Hoje usa a âncora
        // real; os dias seguintes usam o horário previsto.
        const pending = planPending(settings, momento, todayTotal, {
          actualAnchorAt: todayFirstIntakeAt,
          predictedMinutes,
        });
        if (pending.length > 0) {
          const today = dayKey(momento);
          const goalMet = todayTotal >= settings.dailyGoalMl;
          await port.schedule(
            pending.map((reminder) => {
              const isToday = dayKey(reminder.at) === today;
              const isNudge = reminder.kind === 'nudge';
              return {
                id: reminder.notificationId,
                slotId: reminder.id,
                title: isNudge ? 'Bora começar? 💧' : 'Hora de beber água 💧',
                body: isNudge
                  ? 'Registre seu primeiro copo para eu ajustar os lembretes à sua rotina.'
                  : isToday
                    ? goalMet
                      ? 'Meta atingida! Continue se hidratando.'
                      : `Você já bebeu ${todayTotal} ml de ${settings.dailyGoalMl} ml hoje.`
                    : `Meta de ${settings.dailyGoalMl} ml hoje. Que tal um copo de água?`,
                at: reminder.at.toISOString(),
              };
            }),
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
  }, [
    ready,
    port,
    fingerprint,
    tick,
    settings.dailyGoalMl,
    settings.soundEnabled,
    settings.firstGlassTime,
    settings.lastReminderTime,
    todayTotal,
    todayFirstIntakeAt,
    predictedMinutes,
  ]);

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

  // Ao voltar para o app (inclusive das configurações do Android), revalida
  // permissões e reagenda. Cobre também o retorno à janela no desktop.
  useEffect(() => {
    if (!ready) return;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      reschedule();
      void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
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

  const requestExactAlarm = useCallback(async () => {
    await port.requestExactAlarm?.();
    let state: ExactAlarmState = exactAlarm;
    try {
      state = (await port.getExactAlarmState?.()) ?? exactAlarm;
    } catch {
      // Mantém o estado anterior quando a consulta não é suportada.
    }
    setExactAlarm(state);
    reschedule();
    return state;
  }, [port, exactAlarm, reschedule]);

  const testNotification = useCallback(async () => {
    await port.notifyNow(
      'Hidrate — teste',
      `Notificações funcionando. Próximo lembrete às ${
        next ? formatClock(next.at.getHours() * 60 + next.at.getMinutes()) : '--:--'
      }.`,
      { soundEnabled: settings.soundEnabled },
    );
    // No Android/iOS o som já vem da notificação nativa; tocar o Web Audio
    // aqui produziria dois alarmes sobrepostos.
    if (settings.soundEnabled && port.kind !== 'capacitor') await playAlarm();
  }, [port, next, settings.soundEnabled]);

  return {
    permission,
    exactAlarm,
    plan,
    nextAt: next?.at ?? null,
    now,
    remainingMs,
    reschedule,
    requestPermission,
    requestExactAlarm,
    testNotification,
  };
}
