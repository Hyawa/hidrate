import { useEffect, useMemo, useState } from 'react';
import { subDays } from 'date-fns';
import {
  BarChart3,
  ChevronDown,
  Droplet,
  Droplets,
  Flame,
  RefreshCw,
  Save,
  Trash2,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react';
import { DailyChart } from '@/components/DailyChart';
import { EmptyState } from '@/components/EmptyState';
import { StatCard } from '@/components/StatCard';
import { Toast } from '@/components/Toast';
import { useWaterStore } from '@/hooks/useWaterStore';
import { cn } from '@/lib/cn';
import {
  averageMl,
  bestDay,
  currentStreak,
  dailySeries,
  sortIntakesDesc,
  totalsByDayDesc,
} from '@/lib/metrics';
import { dayKey, formatLongDate, formatMl, formatShortDate, formatTime, formatWeekday } from '@/lib/time';
import type { DayBucket, Intake } from '@/lib/types';

type Range = 7 | 30;
type ToastTone = 'success' | 'error';

interface ToastState {
  message: string;
  tone: ToastTone;
}

function friendlyDay(dateKeyValue: string): string {
  const date = new Date(`${dateKeyValue}T12:00:00`);
  const weekday = formatWeekday(date);
  const capitalized = weekday.length > 0 ? weekday.charAt(0).toUpperCase() + weekday.slice(1) : weekday;
  return `${capitalized} • ${formatShortDate(date)}`;
}

function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error ? cause.message : fallback;
}

/** Linha editável de uma ingestão no detalhe do dia, com exclusão em dois cliques. */
function IntakeEditRow({
  intake,
  onNotify,
}: {
  intake: Intake;
  onNotify: (message: string, tone: ToastTone) => void;
}) {
  const { updateIntake, deleteIntake } = useWaterStore();
  const [amount, setAmount] = useState<string>(String(intake.amountMl));
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [confirmingDelete, setConfirmingDelete] = useState<boolean>(false);

  const inputId = `intake-amount-${intake.id}`;
  const busy = saving || deleting;

  async function handleSave(): Promise<void> {
    if (busy) return;
    const value = Number(amount.trim().replace(/\s/g, '').replace(',', '.'));
    if (!Number.isFinite(value) || value < 50 || value > 2000) {
      setFieldError('A quantidade deve ficar entre 50 e 2000 ml.');
      onNotify('Confira a quantidade: use um valor entre 50 e 2000 ml.', 'error');
      return;
    }
    setFieldError(null);
    setSaving(true);
    try {
      await updateIntake(intake.id, { amountMl: Math.round(value) });
      onNotify(`Registro atualizado: ${formatMl(Math.round(value))}.`, 'success');
    } catch (cause) {
      onNotify(errorMessage(cause, 'Não foi possível salvar a alteração.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(): Promise<void> {
    if (busy) return;
    setDeleting(true);
    try {
      await deleteIntake(intake.id);
      onNotify('Registro excluído.', 'success');
    } catch (cause) {
      setConfirmingDelete(false);
      onNotify(errorMessage(cause, 'Não foi possível excluir o registro.'), 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <li className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-100">
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-500 ring-1 ring-brand-100">
          <Droplet className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="tabular text-sm font-semibold text-slate-700">
          {formatTime(intake.consumedAt)}
        </span>
        <span className="tabular text-sm text-slate-400">· {formatMl(intake.amountMl)}</span>
        {intake.note && <span className="truncate text-xs text-slate-400">{intake.note}</span>}
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="min-w-32 flex-1 sm:max-w-44">
          <label htmlFor={inputId} className="label">
            Quantidade (ml)
          </label>
          <input
            id={inputId}
            className="input h-10"
            type="number"
            inputMode="numeric"
            min={50}
            max={2000}
            step={10}
            value={amount}
            disabled={busy}
            aria-invalid={fieldError != null}
            aria-describedby={fieldError ? `${inputId}-error` : undefined}
            onChange={(event) => {
              setAmount(event.target.value);
              if (fieldError) setFieldError(null);
            }}
          />
        </div>
        <button
          type="button"
          className="btn btn-primary h-10 px-3.5"
          onClick={() => void handleSave()}
          disabled={busy || amount.trim() === String(intake.amountMl)}
          aria-label={`Salvar ${formatMl(intake.amountMl)} às ${formatTime(intake.consumedAt)}`}
        >
          {saving ? (
            <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" aria-hidden="true" />
          )}
          Salvar
        </button>

        {confirmingDelete ? (
          <>
            <button
              type="button"
              className="btn h-10 bg-rose-600 px-3.5 text-white shadow-md shadow-rose-600/25 hover:bg-rose-700"
              onClick={() => void handleDelete()}
              disabled={busy}
            >
              {deleting ? (
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              )}
              Confirmar exclusão?
            </button>
            <button
              type="button"
              className="btn btn-ghost h-10 px-3"
              onClick={() => setConfirmingDelete(false)}
              disabled={busy}
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Cancelar
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn btn-danger h-10 px-3.5"
            onClick={() => setConfirmingDelete(true)}
            disabled={busy}
            aria-label={`Excluir registro das ${formatTime(intake.consumedAt)}`}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Excluir
          </button>
        )}
      </div>

      {fieldError && (
        <p id={`${inputId}-error`} className="mt-2 text-xs font-medium text-rose-600" role="alert">
          {fieldError}
        </p>
      )}
    </li>
  );
}

export default function Historico() {
  const { repository, settings, revision } = useWaterStore();

  const [range, setRange] = useState<Range>(7);
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const data = useMemo(() => {
    const now = new Date();
    const goal = settings.dailyGoalMl;

    if (!repository) {
      return {
        now,
        intakes: [] as Intake[],
        series: [] as DayBucket[],
        streakSeries: [] as DayBucket[],
        days: [] as DayBucket[],
      };
    }

    const startKey = dayKey(subDays(now, range - 1));
    const endKey = dayKey(now);
    const intakes = repository.listIntakesBetween(startKey, endKey);
    const series = dailySeries(intakes, now, range, goal);

    // A sequência usa sempre os últimos 30 dias, independente do período exibido.
    const streak =
      range === 30
        ? series
        : dailySeries(repository.listIntakesBetween(dayKey(subDays(now, 29)), endKey), now, 30, goal);

    return {
      now,
      intakes,
      series,
      streakSeries: streak,
      days: totalsByDayDesc(intakes, goal),
    };
  }, [repository, revision, range, settings.dailyGoalMl]);

  const detailIntakes = useMemo<Intake[]>(() => {
    if (!expandedDate || !repository) return [];
    return sortIntakesDesc(repository.listIntakesForDay(expandedDate));
  }, [expandedDate, repository, revision]);

  const goal = settings.dailyGoalMl;
  const streak = currentStreak(data.streakSeries, goal, data.now);
  const average = averageMl(data.series);
  const best = bestDay(data.series);
  const hasData = data.intakes.length > 0;
  const notify = (message: string, tone: ToastTone): void => setToast({ message, tone });

  if (!repository) {
    return (
      <div className="card text-center">
        <p className="text-sm font-medium text-slate-500">Carregando seu histórico…</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho + alternância de período */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Histórico</h1>
          <p className="mt-1 text-sm text-slate-500">
            Seu consumo dos últimos {range} dias, comparado à meta de {formatMl(goal)}.
          </p>
        </div>
        <div
          className="inline-flex rounded-full bg-slate-200/70 p-1"
          role="group"
          aria-label="Período do histórico"
        >
          {([7, 30] as const).map((days) => (
            <button
              key={days}
              type="button"
              aria-pressed={range === days}
              onClick={() => setRange(days)}
              className={cn(
                'h-9 rounded-full px-4 text-sm font-semibold transition',
                range === days
                  ? 'bg-brand-600 text-white shadow-md shadow-brand-600/25'
                  : 'text-slate-600 hover:text-slate-900',
              )}
            >
              {days} dias
            </button>
          ))}
        </div>
      </header>

      {/* Estatísticas */}
      <section className="grid gap-3 sm:grid-cols-3" aria-label="Resumo do período">
        <StatCard
          label="Sequência atual"
          value={`${streak} ${streak === 1 ? 'dia' : 'dias'}`}
          hint="dias seguidos atingindo a meta"
          icon={Flame}
          tone="amber"
        />
        <StatCard
          label="Média diária"
          value={formatMl(Math.round(average))}
          hint={`nos últimos ${range} dias`}
          icon={TrendingUp}
          tone="brand"
        />
        <StatCard
          label="Melhor dia"
          value={best && best.totalMl > 0 ? formatMl(best.totalMl) : '—'}
          hint={best && best.totalMl > 0 ? friendlyDay(best.date) : 'Nenhum registro no período'}
          icon={Trophy}
          tone="emerald"
        />
      </section>

      {!hasData ? (
        <EmptyState
          icon={Droplets}
          title="Nenhum registro neste período"
          description={
            range === 7
              ? 'Você ainda não registrou copos nos últimos 7 dias. Experimente ver os últimos 30 dias ou registre um copo agora.'
              : 'Você ainda não registrou copos nos últimos 30 dias. Toque em “Bebi” no início para começar.'
          }
        />
      ) : (
        <>
          {/* Gráfico */}
          <section className="card" aria-label={`Gráfico de consumo dos últimos ${range} dias`}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <BarChart3 className="h-4 w-4 text-brand-500" aria-hidden="true" />
                  Consumo diário
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Linha tracejada = sua meta de {formatMl(goal)} por dia
                </p>
              </div>
              <span className="chip bg-brand-50 text-brand-700 ring-1 ring-brand-100">
                Últimos {range} dias
              </span>
            </div>
            <DailyChart data={data.series} />
          </section>

          {/* Lista de dias */}
          <section className="card" aria-label="Consumo por dia">
            <h2 className="text-base font-bold text-slate-900">Dia a dia</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Toque em um dia para ver, editar ou excluir os registros.
            </p>

            <ul className="mt-4 space-y-2.5">
              {data.days.map((day) => {
                const expanded = expandedDate === day.date;
                const percent = Math.round(day.percentage);
                const barPercent = Math.max(0, Math.min(100, day.percentage));
                return (
                  <li
                    key={day.date}
                    className={cn(
                      'rounded-2xl border transition',
                      expanded
                        ? 'border-brand-200 bg-brand-50/40'
                        : 'border-slate-200/80 bg-white hover:border-slate-300',
                    )}
                  >
                    <button
                      type="button"
                      className="flex w-full items-center gap-3 px-4 py-3 text-left"
                      aria-expanded={expanded}
                      aria-controls={`day-detail-${day.date}`}
                      onClick={() =>
                        setExpandedDate((current) => (current === day.date ? null : day.date))
                      }
                    >
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                        <Droplet className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-baseline gap-x-2">
                          <span className="text-sm font-bold text-slate-900">
                            {friendlyDay(day.date)}
                          </span>
                          <span className="tabular text-sm font-semibold text-slate-700">
                            {formatMl(day.totalMl)}
                          </span>
                          <span className="tabular text-xs font-medium text-slate-400">
                            {day.intakeCount === 1
                              ? '1 copo'
                              : `${day.intakeCount} copos`}
                          </span>
                        </span>
                        <span
                          className="mt-2 block h-2 overflow-hidden rounded-full bg-slate-100"
                          role="progressbar"
                          aria-valuenow={Math.round(barPercent)}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${percent}% da meta em ${friendlyDay(day.date)}`}
                        >
                          <span
                            className={cn(
                              'block h-full rounded-full transition-[width]',
                              day.totalMl >= goal ? 'bg-emerald-500' : 'bg-brand-500',
                            )}
                            style={{ width: `${barPercent}%` }}
                          />
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <span
                          className={cn(
                            'tabular text-sm font-bold',
                            day.totalMl >= goal ? 'text-emerald-600' : 'text-brand-700',
                          )}
                        >
                          {percent}%
                        </span>
                        <ChevronDown
                          className={cn(
                            'h-4 w-4 text-slate-400 transition-transform',
                            expanded && 'rotate-180',
                          )}
                          aria-hidden="true"
                        />
                      </span>
                    </button>

                    {expanded && (
                      <div
                        id={`day-detail-${day.date}`}
                        className="border-t border-slate-100 px-4 py-3"
                      >
                        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
                          {formatLongDate(new Date(`${day.date}T12:00:00`))} · {day.intakeCount}{' '}
                          {day.intakeCount === 1 ? 'registro' : 'registros'}
                        </p>
                        {detailIntakes.length === 0 ? (
                          <p className="text-sm text-slate-500">
                            Nenhum registro neste dia (talvez você já tenha excluído todos).
                          </p>
                        ) : (
                          <ul className="space-y-2.5">
                            {detailIntakes.map((intake) => (
                              <IntakeEditRow key={intake.id} intake={intake} onNotify={notify} />
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}

      {toast && (
        <Toast message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />
      )}
    </div>
  );
}
