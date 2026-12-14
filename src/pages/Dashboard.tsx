import { useEffect, useState } from 'react';
import {
  AlarmClock,
  BellRing,
  CircleCheck,
  Droplet,
  Droplets,
  GlassWater,
  Timer,
  TriangleAlert,
  Undo2,
} from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { GlassButton } from '@/components/GlassButton';
import { ProgressRing } from '@/components/ProgressRing';
import { Toast } from '@/components/Toast';
import { useWaterStore } from '@/hooks/useWaterStore';
import type { UseRemindersResult } from '@/hooks/useReminders';
import { percentage, sortIntakesDesc } from '@/lib/metrics';
import { formatLongDate, formatMl, formatTime } from '@/lib/time';
import { cn } from '@/lib/cn';

interface ToastState {
  message: string;
  tone: 'success' | 'error';
}

function greetingFor(hour: number): string {
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

function capitalize(text: string): string {
  return text.length > 0 ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/** Formata milissegundos restantes como hh:mm:ss (tabular via classe .tabular). */
function formatCountdown(remainingMs: number | null): string {
  if (remainingMs == null || !Number.isFinite(remainingMs)) return '--:--:--';
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export default function Dashboard({ reminders }: { reminders: UseRemindersResult }) {
  const { settings, todayIntakes, todayTotal, addGlass, undoLast } = useWaterStore();

  const [toast, setToast] = useState<ToastState | null>(null);
  const [adding, setAdding] = useState<boolean>(false);
  const [undoing, setUndoing] = useState<boolean>(false);
  const [requestingPermission, setRequestingPermission] = useState<boolean>(false);

  // O Toast fecha sozinho depois de alguns segundos (e também pelo botão de fechar).
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const goalMl = settings.dailyGoalMl;
  const glassSizeMl = settings.glassSizeMl;
  const percent = Math.round(percentage(todayTotal, goalMl));
  const remainingMl = Math.max(0, goalMl - todayTotal);
  const remainingGlasses = Math.max(1, Math.ceil(remainingMl / Math.max(1, glassSizeMl)));
  const goalMet = goalMl > 0 && todayTotal >= goalMl;

  const now = reminders.now;
  const greeting = greetingFor(now.getHours());
  const todayLabel = capitalize(formatLongDate(now));

  const lastReminder =
    reminders.plan.reminders[reminders.plan.reminders.length - 1] ?? null;
  const planSummary =
    lastReminder && reminders.plan.reminderCount > 0
      ? `${reminders.plan.reminderCount} ${
          reminders.plan.reminderCount === 1 ? 'aviso' : 'avisos'
        } até ${formatTime(lastReminder.at)}`
      : null;
  const nextSlot =
    reminders.plan.reminders.find((slot) => slot.at.getTime() > now.getTime()) ?? null;
  const nextIsNudge = nextSlot?.kind === 'nudge';

  const recentIntakes = sortIntakesDesc(todayIntakes).slice(0, 8);
  const glassCount = todayIntakes.length;

  async function handleAddGlass(): Promise<void> {
    if (adding) return;
    setAdding(true);
    setToast(null);
    try {
      await addGlass();
      setToast({ message: `Registrado: ${formatMl(glassSizeMl)}`, tone: 'success' });
    } catch (cause) {
      setToast({
        message:
          cause instanceof Error
            ? cause.message
            : 'Não foi possível registrar o copo. Tente novamente.',
        tone: 'error',
      });
    } finally {
      setAdding(false);
    }
  }

  async function handleUndo(): Promise<void> {
    if (undoing || todayIntakes.length === 0) return;
    setUndoing(true);
    setToast(null);
    try {
      await undoLast();
      setToast({ message: 'Último registro desfeito.', tone: 'success' });
    } catch (cause) {
      setToast({
        message:
          cause instanceof Error
            ? cause.message
            : 'Não foi possível desfazer o último registro.',
        tone: 'error',
      });
    } finally {
      setUndoing(false);
    }
  }

  async function handleRequestPermission(): Promise<void> {
    if (requestingPermission) return;
    setRequestingPermission(true);
    setToast(null);
    try {
      const state = await reminders.requestPermission();
      if (state === 'granted') {
        setToast({ message: 'Notificações ativadas. Você será lembrado no horário certo.', tone: 'success' });
      } else if (state === 'denied') {
        setToast({
          message: 'Permissão negada. Libere as notificações nas configurações do aparelho.',
          tone: 'error',
        });
      } else if (state === 'unsupported') {
        setToast({
          message: 'As notificações não são suportadas neste dispositivo.',
          tone: 'error',
        });
      } else {
        setToast({ message: 'Ainda falta ativar as notificações para receber os lembretes.', tone: 'error' });
      }
    } catch (cause) {
      setToast({
        message:
          cause instanceof Error ? cause.message : 'Não foi possível solicitar a permissão de notificações.',
        tone: 'error',
      });
    } finally {
      setRequestingPermission(false);
    }
  }

  const permissionDenied = reminders.permission === 'denied';

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">{todayLabel}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {greeting}!
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {goalMet
              ? 'Você atingiu a meta de hoje. Continue se hidratando no seu ritmo.'
              : 'Um copo de cada vez e você chega lá.'}
          </p>
        </div>
        <span
          className={cn(
            'chip shrink-0',
            goalMet
              ? 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200'
              : 'bg-brand-50 text-brand-700 ring-1 ring-brand-200',
          )}
          aria-label={goalMet ? 'Meta atingida' : `Restam ${formatMl(remainingMl)} para a meta`}
        >
          {goalMet ? (
            <>
              <CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Meta atingida
            </>
          ) : (
            <>
              <Droplets className="h-3.5 w-3.5" aria-hidden="true" />
              Restam {formatMl(remainingMl)}
            </>
          )}
        </span>
      </header>

      {/* Grade principal */}
      <div className="grid items-start gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        {/* Card principal: progresso do dia */}
        <section className="card relative overflow-hidden" aria-label="Progresso de hidratação de hoje">
          <div
            className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-brand-100/70 blur-3xl"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-20 -left-10 h-40 w-40 rounded-full bg-cyan-100/60 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative flex flex-col items-center gap-6 sm:flex-row sm:items-center">
            <ProgressRing totalMl={todayTotal} goalMl={goalMl} glassSizeMl={glassSizeMl} />
            <div className="min-w-0 flex-1 text-center sm:text-left">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Você já bebeu hoje
              </p>
              <p className="tabular mt-1 text-3xl font-extrabold tracking-tight text-slate-900">
                {formatMl(todayTotal)}
                <span className="ml-1.5 text-base font-semibold text-slate-400">
                  de {formatMl(goalMl)}
                </span>
              </p>
              <p className="tabular mt-1 text-sm font-semibold text-brand-700">
                {percent}% da meta diária
              </p>
              <p className="mt-3 inline-flex items-start justify-center gap-1.5 text-sm leading-relaxed text-slate-500 sm:justify-start">
                {goalMet ? (
                  <>
                    <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                    <span>Meta atingida! Os lembretes de hoje foram pausados.</span>
                  </>
                ) : (
                  <>
                    <Droplet className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" aria-hidden="true" />
                    <span>
                      Faltam <strong className="font-semibold text-slate-700">{formatMl(remainingMl)}</strong>{' '}
                      para atingir a meta — cerca de{' '}
                      <strong className="font-semibold text-slate-700">
                        {remainingGlasses} {remainingGlasses === 1 ? 'copo' : 'copos'}
                      </strong>
                      .
                    </span>
                  </>
                )}
              </p>
              <dl className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
                <div className="chip bg-slate-100 text-slate-600">
                  <GlassWater className="h-3.5 w-3.5 text-brand-500" aria-hidden="true" />
                  {glassCount} {glassCount === 1 ? 'copo hoje' : 'copos hoje'}
                </div>
                <div className="chip bg-slate-100 text-slate-600">
                  <span className="tabular">{formatMl(glassSizeMl)} por copo</span>
                </div>
              </dl>
            </div>
          </div>

          <div className="relative mt-6 flex flex-col gap-3 sm:flex-row">
            <div className="flex-1 [&>button]:w-full">
              <GlassButton
                amountMl={glassSizeMl}
                onAdd={handleAddGlass}
                disabled={adding}
                loading={adding}
              />
            </div>
            <button
              type="button"
              className="btn btn-secondary sm:min-w-44"
              onClick={() => void handleUndo()}
              disabled={todayIntakes.length === 0 || undoing}
              aria-disabled={todayIntakes.length === 0 || undoing}
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
              Desfazer último
            </button>
          </div>
          <p className="hint relative">
            O botão registra um copo de {formatMl(glassSizeMl)} (tamanho configurado). Você pode
            ajustar em Configurações.
          </p>
        </section>

        {/* Card: próximo lembrete */}
        <section className="card" aria-label="Próximo lembrete">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
              <Timer className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">Próximo lembrete</h2>
              <p className="text-xs text-slate-400">
                {reminders.plan.anchorEstimated
                  ? `1º copo previsto: ${formatTime(reminders.plan.anchorAt)}`
                  : `Contando do seu 1º copo: ${formatTime(reminders.plan.anchorAt)}`}
                {' · '}sem avisos após {settings.lastReminderTime}
              </p>
            </div>
          </div>

          {reminders.permission !== 'granted' && !reminders.plan.complete && (
            <div className="mt-4 flex flex-col gap-3 rounded-xl bg-amber-50 p-3.5 ring-1 ring-amber-200/70">
              <p className="flex items-start gap-2 text-sm leading-relaxed text-amber-800">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {permissionDenied
                    ? 'As notificações estão desativadas. Sem a permissão, os lembretes não vão aparecer no horário.'
                    : 'Ative as notificações para receber os lembretes mesmo com o app fechado.'}
                </span>
              </p>
              <button
                type="button"
                className="btn btn-primary w-full sm:w-auto"
                onClick={() => void handleRequestPermission()}
                disabled={requestingPermission}
              >
                <BellRing className="h-4 w-4" aria-hidden="true" />
                {requestingPermission ? 'Aguardando… ' : 'Ativar notificações'}
              </button>
            </div>
          )}

          {reminders.plan.complete ? (
            <div className="mt-6 flex flex-col items-center gap-2 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-500 ring-1 ring-emerald-100">
                <CircleCheck className="h-7 w-7" aria-hidden="true" />
              </span>
              <p className="font-semibold text-slate-800">Lembretes pausados: meta atingida</p>
              <p className="max-w-xs text-sm leading-relaxed text-slate-500">
                Você já bateu os {formatMl(goalMl)} de hoje, então não vamos incomodar. Amanhã os
                lembretes voltam automaticamente.
              </p>
            </div>
          ) : reminders.nextAt ? (
            <div className="mt-6 text-center sm:text-left">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Próximo lembrete às{' '}
                <span className="tabular text-brand-700">{formatTime(reminders.nextAt)}</span>
              </p>
              <p
                className="tabular mt-2 text-5xl font-extrabold tracking-tight text-brand-700"
                aria-label={`Faltam ${formatCountdown(reminders.remainingMs)} para o próximo lembrete`}
              >
                {formatCountdown(reminders.remainingMs)}
              </p>
              <p className="mt-2 text-sm text-slate-500">
                {reminders.remainingMs != null
                  ? `em cerca de ${Math.max(1, Math.round(reminders.remainingMs / 60_000))} min`
                  : ''}
                {planSummary ? <span> · {planSummary}</span> : null}
              </p>
              <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-slate-400 sm:justify-start">
                <BellRing className="h-3.5 w-3.5 text-brand-500" aria-hidden="true" />
                {settings.soundEnabled
                  ? 'Você receberá uma notificação com som.'
                  : 'Você receberá uma notificação, sem som.'}
              </p>
              {nextIsNudge && (
                <p className="mt-2 rounded-xl bg-brand-50 px-3 py-2 text-xs leading-relaxed text-brand-800 ring-1 ring-brand-100">
                  Esse é o convite para começar: ao registrar o primeiro copo, os próximos
                  horários passam a contar dele.
                </p>
              )}
            </div>
          ) : (
            <div className="mt-6 flex flex-col items-center gap-2 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-slate-100 text-slate-400">
                <AlarmClock className="h-7 w-7" aria-hidden="true" />
              </span>
              <p className="font-semibold text-slate-800">Nenhum lembrete restante hoje</p>
              <p className="max-w-xs text-sm leading-relaxed text-slate-500">
                {reminders.plan.skippedByLimit > 0
                  ? `Os horários restantes caem depois do limite de ${settings.lastReminderTime}. Ajuste em Configurações se quiser avisos mais tarde.`
                  : reminders.plan.anchorEstimated
                    ? `Sem avisos até ${settings.lastReminderTime} hoje. Amanhã voltamos a partir do primeiro copo previsto às ${settings.firstGlassTime}.`
                    : `Os avisos de hoje vão até ${settings.lastReminderTime}. Amanhã recomeçamos a partir do seu primeiro copo.`}
              </p>
              {planSummary && <p className="text-xs text-slate-400">{planSummary}</p>}
            </div>
          )}

          {reminders.permission === 'granted' && !reminders.plan.complete && (
            <p className="mt-4 flex items-center gap-1.5 border-t border-slate-100 pt-3 text-xs text-emerald-600">
              <CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Notificações ativas neste aparelho.
            </p>
          )}
        </section>
      </div>

      {/* Seção: hoje */}
      <section className="card" aria-label="Registros de hoje">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">Hoje</h2>
          <p className="tabular text-sm text-slate-500">
            {glassCount} {glassCount === 1 ? 'copo registrado' : 'copos registrados'} ·{' '}
            <strong className="font-semibold text-brand-700">{formatMl(todayTotal)}</strong>
          </p>
        </div>

        {recentIntakes.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={Droplets}
              title="Nenhum copo registrado hoje"
              description={`Toque em “Bebi ${formatMl(glassSizeMl)}” acima para registrar seu primeiro copo do dia.`}
            />
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {recentIntakes.map((intake) => (
              <li key={intake.id} className="flex items-center gap-3 py-2.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-500 ring-1 ring-brand-100">
                  <Droplet className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="tabular text-sm font-medium text-slate-600">
                  {formatTime(intake.consumedAt)}
                </span>
                <span className="tabular ml-auto text-sm font-bold text-slate-900">
                  {formatMl(intake.amountMl)}
                </span>
                {intake.note && (
                  <span className="max-w-32 truncate text-xs text-slate-400" title={intake.note}>
                    {intake.note}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}

        {recentIntakes.length > 0 && todayIntakes.length > recentIntakes.length && (
          <p className="hint">
            Mostrando os {recentIntakes.length} registros mais recentes de {todayIntakes.length} hoje.
          </p>
        )}
      </section>

      {toast && (
        <Toast message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />
      )}
    </div>
  );
}
