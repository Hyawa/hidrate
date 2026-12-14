import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BellRing,
  CalendarClock,
  CircleCheck,
  Clock,
  GlassWater,
  Monitor,
  RefreshCw,
  Save,
  TriangleAlert,
} from 'lucide-react';
import { SettingsField } from '@/components/SettingsField';
import { Toast } from '@/components/Toast';
import { Toggle } from '@/components/Toggle';
import { useWaterStore } from '@/hooks/useWaterStore';
import type { UseRemindersResult } from '@/hooks/useReminders';
import { cn } from '@/lib/cn';
import type { PermissionState } from '@/lib/notifications/port';
import { planDay, summarizeSchedule } from '@/lib/scheduler';
import { formatMl, formatTime, windowMinutes } from '@/lib/time';
import { GLASS_PRESETS } from '@/lib/types';
import {
  validateSettings,
  type SettingsDraft,
  type SettingsErrors,
} from '@/lib/validation';

interface ToastState {
  message: string;
  tone: 'success' | 'error';
}

const PERMISSION_LABEL: Record<PermissionState, string> = {
  granted: 'Permissão concedida',
  denied: 'Permissão negada',
  prompt: 'Permissão pendente',
  unsupported: 'Não suportado aqui',
};

function parseNumber(value: string): number {
  return Number(value.trim().replace(/\s/g, '').replace(',', '.'));
}

function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error ? cause.message : fallback;
}

export default function Configuracoes({ reminders }: { reminders: UseRemindersResult }) {
  const { settings, saveSettings } = useWaterStore();

  const isElectron = typeof window !== 'undefined' && Boolean(window.electronAPI);

  // Formulário local, inicializado a partir das configurações salvas.
  const [goalInput, setGoalInput] = useState<string>(String(settings.dailyGoalMl));
  const [glassInput, setGlassInput] = useState<string>(String(settings.glassSizeMl));
  const [intervalInput, setIntervalInput] = useState<string>(String(settings.intervalMinutes));
  const [firstGlassTime, setFirstGlassTime] = useState<string>(settings.firstGlassTime);
  const [lastReminderTime, setLastReminderTime] = useState<string>(settings.lastReminderTime);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(settings.soundEnabled);
  const [skipWhenGoalMet, setSkipWhenGoalMet] = useState<boolean>(settings.skipWhenGoalMet);
  const [autostart, setAutostart] = useState<boolean>(settings.autostart);

  const [fieldErrors, setFieldErrors] = useState<SettingsErrors>({});
  const [saving, setSaving] = useState<boolean>(false);
  const [requestingPermission, setRequestingPermission] = useState<boolean>(false);
  const [requestingExactAlarm, setRequestingExactAlarm] = useState<boolean>(false);
  const [testingNotification, setTestingNotification] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const draft = useMemo<SettingsDraft>(
    () => ({
      dailyGoalMl: parseNumber(goalInput),
      glassSizeMl: parseNumber(glassInput),
      intervalMinutes: parseNumber(intervalInput),
      firstGlassTime,
      lastReminderTime,
    }),
    [goalInput, glassInput, intervalInput, firstGlassTime, lastReminderTime],
  );

  // Valores seguros para a prévia do agendamento (a validação de verdade
  // acontece em validateSettings, no momento de salvar).
  const previewGoal = Number.isFinite(draft.dailyGoalMl) ? Math.round(draft.dailyGoalMl) : 0;
  const previewGlass = Number.isFinite(draft.glassSizeMl) ? Math.round(draft.glassSizeMl) : 200;
  const previewInterval = Number.isFinite(draft.intervalMinutes)
    ? Math.round(draft.intervalMinutes)
    : 60;

  const previewPlan = useMemo(
    () =>
      planDay(
        {
          dailyGoalMl: previewGoal,
          glassSizeMl: previewGlass,
          intervalMinutes: previewInterval,
          firstGlassTime: draft.firstGlassTime,
          lastReminderTime: draft.lastReminderTime,
          skipWhenGoalMet,
        },
        new Date(),
        0,
      ),
    [
      previewGoal,
      previewGlass,
      previewInterval,
      draft.firstGlassTime,
      draft.lastReminderTime,
      skipWhenGoalMet,
    ],
  );

  const gapMins = windowMinutes(draft.firstGlassTime, draft.lastReminderTime);
  const gapInvalid = gapMins < 30;
  const shownReminders = previewPlan.reminders.slice(0, 12);
  const extraReminders = previewPlan.reminders.length - shownReminders.length;

  function clearFieldError(key: keyof SettingsDraft): void {
    setFieldErrors((current) =>
      current[key] ? { ...current, [key]: undefined } : current,
    );
  }

  async function handleSave(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (saving) return;

    const normalized: SettingsDraft = {
      dailyGoalMl: Math.round(draft.dailyGoalMl),
      glassSizeMl: Math.round(draft.glassSizeMl),
      intervalMinutes: Math.round(draft.intervalMinutes),
      firstGlassTime: draft.firstGlassTime,
      lastReminderTime: draft.lastReminderTime,
    };

    const validation = validateSettings(normalized);
    setFieldErrors(validation.errors);
    if (!validation.ok) {
      setToast({ message: 'Confira os campos destacados e tente salvar de novo.', tone: 'error' });
      return;
    }

    setSaving(true);
    setToast(null);
    try {
      if (isElectron) {
        const autostartResult = await window.electronAPI?.autostart.set(autostart);
        if (autostartResult === false) {
          throw new Error('Não foi possível atualizar o início automático com o sistema.');
        }
      }
      const saved = await saveSettings({
        dailyGoalMl: normalized.dailyGoalMl,
        glassSizeMl: normalized.glassSizeMl,
        intervalMinutes: normalized.intervalMinutes,
        firstGlassTime: normalized.firstGlassTime,
        lastReminderTime: normalized.lastReminderTime,
        soundEnabled,
        skipWhenGoalMet,
        autostart: isElectron ? autostart : settings.autostart,
      });
      // Normaliza os campos com os valores efetivamente salvos.
      setGoalInput(String(saved.dailyGoalMl));
      setGlassInput(String(saved.glassSizeMl));
      setIntervalInput(String(saved.intervalMinutes));
      setFirstGlassTime(saved.firstGlassTime);
      setLastReminderTime(saved.lastReminderTime);
      setToast({
        message: 'Configurações salvas. O agendamento foi atualizado.',
        tone: 'success',
      });
    } catch (cause) {
      setToast({
        message: errorMessage(cause, 'Não foi possível salvar as configurações.'),
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleRequestPermission(): Promise<void> {
    if (requestingPermission) return;
    setRequestingPermission(true);
    setToast(null);
    try {
      const state = await reminders.requestPermission();
      if (state === 'granted') {
        setToast({ message: 'Notificações ativadas neste aparelho.', tone: 'success' });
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
        setToast({ message: 'Permissão ainda pendente. Toque em permitir e confirme.', tone: 'error' });
      }
    } catch (cause) {
      setToast({
        message: errorMessage(cause, 'Não foi possível solicitar a permissão de notificações.'),
        tone: 'error',
      });
    } finally {
      setRequestingPermission(false);
    }
  }

  async function handleExactAlarm(): Promise<void> {
    if (requestingExactAlarm) return;
    setRequestingExactAlarm(true);
    setToast(null);
    try {
      const state = await reminders.requestExactAlarm();
      if (state === 'granted') {
        setToast({ message: 'Alarmes exatos ativados. Os lembretes vão chegar no horário.', tone: 'success' });
      } else if (state === 'denied') {
        setToast({
          message: 'Permissão de alarmes exatos ainda negada. Os lembretes podem atrasar alguns minutos.',
          tone: 'error',
        });
      } else {
        setToast({ message: 'Este aparelho não exige autorização de alarmes exatos.', tone: 'success' });
      }
    } catch (cause) {
      setToast({
        message: errorMessage(cause, 'Não foi possível abrir as configurações de alarmes exatos.'),
        tone: 'error',
      });
    } finally {
      setRequestingExactAlarm(false);
    }
  }

  async function handleTestNotification(): Promise<void> {
    if (testingNotification) return;
    setTestingNotification(true);
    setToast(null);
    try {
      await reminders.testNotification();
      setToast({
        message: 'Notificação de teste enviada. Se não apareceu, confira a permissão acima.',
        tone: 'success',
      });
    } catch (cause) {
      setToast({
        message: errorMessage(cause, 'Não foi possível enviar a notificação de teste.'),
        tone: 'error',
      });
    } finally {
      setTestingNotification(false);
    }
  }

  const permission = reminders.permission;
  const permissionChipClass =
    permission === 'granted'
      ? 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200'
      : permission === 'denied'
        ? 'bg-rose-100 text-rose-700 ring-1 ring-rose-200'
        : permission === 'prompt'
          ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-200'
          : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200';

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Configurações</h1>
        <p className="mt-1 text-sm text-slate-500">
          Ajuste sua meta, o tamanho do copo e quando os lembretes devem aparecer.
        </p>
      </header>

      <form onSubmit={handleSave} noValidate>
        <div className="grid items-start gap-5 lg:grid-cols-2">
          {/* Coluna esquerda: formulário */}
          <div className="space-y-5">
            <section className="card space-y-5" aria-label="Metas e horários">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <GlassWater className="h-4 w-4 text-brand-500" aria-hidden="true" />
                Metas e horários
              </h2>

              <SettingsField
                label="Meta diária"
                htmlFor="cfg-goal"
                hint="Quanto você quer beber por dia, no total."
                error={fieldErrors.dailyGoalMl}
              >
                <div className="relative">
                  <input
                    id="cfg-goal"
                    className="input pr-12"
                    type="number"
                    inputMode="numeric"
                    min={500}
                    max={10000}
                    step={100}
                    value={goalInput}
                    disabled={saving}
                    aria-invalid={Boolean(fieldErrors.dailyGoalMl)}
                    onChange={(event) => {
                      setGoalInput(event.target.value);
                      clearFieldError('dailyGoalMl');
                    }}
                  />
                  <span
                    className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400"
                    aria-hidden="true"
                  >
                    ml
                  </span>
                </div>
              </SettingsField>

              <SettingsField
                label="Tamanho do copo"
                htmlFor="cfg-glass"
                hint="O botão “Bebi” registra este valor"
                error={fieldErrors.glassSizeMl}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Tamanhos de copo rápidos">
                    {GLASS_PRESETS.map((preset) => {
                      const selected = parseNumber(glassInput) === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          aria-pressed={selected}
                          disabled={saving}
                          onClick={() => {
                            setGlassInput(String(preset));
                            clearFieldError('glassSizeMl');
                          }}
                          className={cn(
                            'tabular h-10 rounded-full px-4 text-sm font-semibold transition',
                            selected
                              ? 'bg-brand-600 text-white shadow-md shadow-brand-600/25'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                          )}
                        >
                          {preset} ml
                        </button>
                      );
                    })}
                  </div>
                  <div className="relative">
                    <input
                      id="cfg-glass"
                      className="input pr-12"
                      type="number"
                      inputMode="numeric"
                      min={50}
                      max={2000}
                      step={10}
                      value={glassInput}
                      disabled={saving}
                      aria-invalid={Boolean(fieldErrors.glassSizeMl)}
                      aria-label="Tamanho do copo personalizado, em mililitros"
                      onChange={(event) => {
                        setGlassInput(event.target.value);
                        clearFieldError('glassSizeMl');
                      }}
                    />
                    <span
                      className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400"
                      aria-hidden="true"
                    >
                      ml
                    </span>
                  </div>
                </div>
              </SettingsField>

              <SettingsField
                label="Intervalo entre lembretes"
                htmlFor="cfg-interval"
                hint="Tempo entre os avisos, contado a partir do seu primeiro copo do dia até o limite de silêncio."
                error={fieldErrors.intervalMinutes}
              >
                <div className="relative">
                  <input
                    id="cfg-interval"
                    className="input pr-16"
                    type="number"
                    inputMode="numeric"
                    min={5}
                    max={720}
                    step={5}
                    value={intervalInput}
                    disabled={saving}
                    aria-invalid={Boolean(fieldErrors.intervalMinutes)}
                    onChange={(event) => {
                      setIntervalInput(event.target.value);
                      clearFieldError('intervalMinutes');
                    }}
                  />
                  <span
                    className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400"
                    aria-hidden="true"
                  >
                    min
                  </span>
                </div>
              </SettingsField>

              <SettingsField
                label="Rotina do dia"
                htmlFor="cfg-first-glass"
                hint="Os lembretes contam a partir do primeiro copo que você registrar. Antes disso, o horário previsto é a referência."
                error={fieldErrors.firstGlassTime ?? fieldErrors.lastReminderTime}
              >
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="cfg-first-glass" className="label">
                      1º copo previsto
                    </label>
                    <input
                      id="cfg-first-glass"
                      className="input tabular"
                      type="time"
                      value={firstGlassTime}
                      disabled={saving}
                      aria-invalid={Boolean(fieldErrors.firstGlassTime)}
                      onChange={(event) => {
                        setFirstGlassTime(event.target.value);
                        clearFieldError('firstGlassTime');
                        clearFieldError('lastReminderTime');
                      }}
                    />
                  </div>
                  <div>
                    <label htmlFor="cfg-last-reminder" className="label">
                      Não perturbar após
                    </label>
                    <input
                      id="cfg-last-reminder"
                      className="input tabular"
                      type="time"
                      value={lastReminderTime}
                      disabled={saving}
                      aria-invalid={Boolean(fieldErrors.lastReminderTime)}
                      onChange={(event) => {
                        setLastReminderTime(event.target.value);
                        clearFieldError('lastReminderTime');
                      }}
                    />
                  </div>
                </div>
              </SettingsField>
            </section>

            <section className="card space-y-4" aria-label="Comportamento dos lembretes">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <BellRing className="h-4 w-4 text-brand-500" aria-hidden="true" />
                Comportamento
              </h2>
              <Toggle
                checked={soundEnabled}
                onChange={setSoundEnabled}
                label="Som na notificação"
                description={
                  isElectron
                    ? 'Três bipes curtos no horário do lembrete. Desligado, só aparece a notificação do sistema.'
                    : 'Desligado (padrão no celular): só notificação e vibração. Ligado toca um bipe curto no volume de notificação — nunca um despertador.'
                }
                disabled={saving}
              />
              <Toggle
                checked={skipWhenGoalMet}
                onChange={setSkipWhenGoalMet}
                label="Pular lembretes quando a meta for atingida"
                description="Depois de bater a meta do dia, os lembretes restantes são cancelados."
                disabled={saving}
              />
              {isElectron && (
                <Toggle
                  checked={autostart}
                  onChange={setAutostart}
                  label="Iniciar com o sistema"
                  description="Abre o Hidrate ao ligar o computador, minimizado na bandeja."
                  disabled={saving}
                />
              )}
            </section>
          </div>

          {/* Coluna direita: prévia e notificações */}
          <div className="space-y-5">
            <section className="card" aria-label="Agendamento de hoje">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <CalendarClock className="h-4 w-4 text-brand-500" aria-hidden="true" />
                Agendamento de hoje
              </h2>
              <p className="tabular mt-1.5 text-sm font-medium text-brand-700">
                {summarizeSchedule(previewPlan)}
              </p>

              {gapInvalid ? (
                <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm leading-relaxed text-amber-800 ring-1 ring-amber-200/70">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Horários inválidos: o limite de silêncio precisa ficar pelo menos 30 minutos
                    depois do primeiro copo previsto.
                  </span>
                </p>
              ) : shownReminders.length > 0 ? (
                <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Horários dos lembretes de hoje">
                  {shownReminders.map((reminder) => (
                    <li
                      key={reminder.id}
                      className="tabular chip bg-brand-50 text-brand-700 ring-1 ring-brand-100"
                    >
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {formatTime(reminder.at)}
                    </li>
                  ))}
                  {extraReminders > 0 && (
                    <li className="tabular chip bg-slate-100 text-slate-600 ring-1 ring-slate-200">
                      +{extraReminders}
                    </li>
                  )}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-slate-400">
                  Sem horários para mostrar com estes valores — confira a meta, o copo e os horários.
                </p>
              )}

              <div className="mt-4 rounded-xl bg-brand-50/70 p-3.5 text-xs leading-relaxed text-brand-900 ring-1 ring-brand-100">
                <p>
                  <strong className="font-semibold">Como calculamos:</strong> com{' '}
                  <span className="tabular">
                    N = ceil({formatMl(previewGoal)} ÷ {formatMl(previewGlass)}) ={' '}
                    {previewGlass > 0 ? Math.ceil(previewGoal / previewGlass) : 0} copos
                  </span>{' '}
                  no dia, o primeiro copo que você registrar vira o horário zero. Os avisos seguem a
                  cada <span className="tabular">{previewInterval} min</span> e nada toca depois de{' '}
                  <span className="tabular">{draft.lastReminderTime || '—'}</span>, para não
                  perturbar.
                </p>
                <p className="mt-2">
                  A prévia usa o horário previsto de{' '}
                  <span className="tabular">{draft.firstGlassTime || '—'}</span>: o primeiro aviso é
                  o convite para começar. Assim que você registra o primeiro copo, os horários são
                  recalculados a partir dele.
                </p>
              </div>
            </section>

            <section className="card" aria-label="Notificações">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <BellRing className="h-4 w-4 text-brand-500" aria-hidden="true" />
                  Notificações
                </h2>
                <span className={cn('chip', permissionChipClass)}>
                  {permission === 'granted' && <CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                  {PERMISSION_LABEL[permission]}
                </span>
              </div>

              <p className="mt-3 text-sm leading-relaxed text-slate-500">
                {permission === 'granted'
                  ? 'Tudo certo: os lembretes chegam como notificações do sistema, mesmo com o app fechado.'
                  : permission === 'denied'
                    ? 'A permissão foi negada. Os lembretes não vão aparecer até você liberar as notificações nas configurações do aparelho.'
                    : permission === 'unsupported'
                      ? 'Este ambiente não oferece notificações do sistema; os lembretes só aparecem dentro do app.'
                      : 'Sem a sua permissão, o Hidrate não consegue te lembrar de beber água com o app fechado.'}
              </p>

              {reminders.exactAlarm === 'denied' && (
                <div className="mt-3 flex flex-col gap-2.5 rounded-xl bg-amber-50 p-3.5 ring-1 ring-amber-200/70">
                  <p className="flex items-start gap-2 text-sm leading-relaxed text-amber-800">
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      O Android também precisa liberar <strong className="font-semibold">alarmes e
                      lembretes exatos</strong> para o aviso tocar no minuto certo.
                    </span>
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary w-full sm:w-auto"
                    onClick={() => void handleExactAlarm()}
                    disabled={requestingExactAlarm}
                  >
                    {requestingExactAlarm ? (
                      <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Clock className="h-4 w-4" aria-hidden="true" />
                    )}
                    Permitir horários exatos
                  </button>
                </div>
              )}

              <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  className="btn btn-primary flex-1"
                  onClick={() => void handleRequestPermission()}
                  disabled={requestingPermission || permission === 'granted'}
                >
                  {requestingPermission ? (
                    <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <BellRing className="h-4 w-4" aria-hidden="true" />
                  )}
                  Permitir notificações
                </button>
                <button
                  type="button"
                  className="btn btn-secondary flex-1"
                  onClick={() => void handleTestNotification()}
                  disabled={testingNotification}
                >
                  {testingNotification ? (
                    <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <BellRing className="h-4 w-4" aria-hidden="true" />
                  )}
                  Testar notificação
                </button>
              </div>

              <ul className="mt-4 space-y-1.5 text-xs leading-relaxed text-slate-400">
                <li>
                  <strong className="font-semibold text-slate-500">Android 13 ou superior:</strong> o
                  sistema pede a permissão na primeira abertura. Se você recusar, libere depois em
                  Ajustes do app → Notificações.
                </li>
                <li>
                  <strong className="font-semibold text-slate-500">No celular:</strong> o padrão é
                  notificação + vibração, sem som. Nada de alarme de despertador, mesmo de madrugada.
                </li>
                <li className="flex gap-1.5">
                  <Monitor className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    No computador, feche a janela para a bandeja (ícone perto do relógio): os
                    lembretes continuam chegando.
                  </span>
                </li>
              </ul>
            </section>
          </div>
        </div>

        {/* Barra de salvar fixa no rodapé do formulário */}
        <div className="sticky bottom-24 z-20 mt-5 lg:bottom-6">
          <div className="card flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <p className="hidden items-center gap-2 text-sm text-slate-500 sm:flex">
              <CalendarClock className="h-4 w-4 text-brand-500" aria-hidden="true" />
              Salvar recalcula os lembretes de hoje na hora.
            </p>
            <button
              type="submit"
              className="btn btn-primary w-full sm:w-auto sm:min-w-52"
              disabled={saving}
              aria-busy={saving}
            >
              {saving ? (
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              {saving ? 'Salvando…' : 'Salvar alterações'}
            </button>
          </div>
        </div>
      </form>

      {toast && (
        <Toast message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />
      )}
    </div>
  );
}
