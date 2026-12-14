import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { subDays } from 'date-fns';
import { DEFAULT_SETTINGS, type Intake, type Settings } from '@/lib/types';
import type { IntakePatch, WaterRepository } from '@/lib/db/contract';
import { openWaterDatabase } from '@/lib/db';
import { createPersistence } from '@/lib/platform/persistence';
import { totalMl } from '@/lib/metrics';
import { earliestAnchorMinutes } from '@/lib/scheduler';
import { dayKey } from '@/lib/time';

interface WaterStoreValue {
  ready: boolean;
  error: string | null;
  repository: WaterRepository | null;
  settings: Settings;
  todayIntakes: Intake[];
  todayTotal: number;
  /** Primeiro copo registrado hoje: âncora dos lembretes. */
  todayFirstIntakeAt: Date | null;
  /** Minutos-do-dia dos primeiros copos dos últimos 7 dias (previsão). */
  recentFirstIntakeMinutes: number[];
  revision: number;
  addIntake(amountMl: number, consumedAt?: Date): Promise<void>;
  addGlass(): Promise<void>;
  undoLast(): Promise<void>;
  updateIntake(id: number, patch: IntakePatch): Promise<void>;
  deleteIntake(id: number): Promise<void>;
  saveSettings(patch: Partial<Omit<Settings, 'updatedAt'>>): Promise<Settings>;
  refresh(): Promise<void>;
}

const WaterContext = createContext<WaterStoreValue | null>(null);

/**
 * Repositório compartilhado durante a vida do app. Evita dupla abertura no
 * StrictMode (dev) e corridas de persistência que fechariam o banco.
 */
let repositoryPromise: Promise<WaterRepository> | null = null;

/** Primeiro copo elegível a âncora de uma lista, ou null quando não houve nenhum. */
function firstIntakeAt(intakes: Intake[], floorMinutes: number): Date | null {
  return intakes.reduce<Date | null>((earliest, intake) => {
    const at = new Date(intake.consumedAt);
    if (at.getHours() * 60 + at.getMinutes() < floorMinutes) return earliest;
    return !earliest || at < earliest ? at : earliest;
  }, null);
}

/**
 * Primeiro copo elegível de cada dia nos últimos dias, como minutos desde a
 * meia-noite. Alimenta a previsão do horário do primeiro copo dos próximos
 * dias. Copos de madrugada (antes do piso) ficam de fora para não deslocar a
 * rotina — ver docs/SPECS.md §8.
 */
function firstIntakeMinutes(
  repo: WaterRepository,
  now: Date,
  floorMinutes: number,
): number[] {
  const days = 7;
  const from = dayKey(subDays(now, days - 1));
  const perDay = new Map<string, Date>();

  for (const intake of repo.listIntakesBetween(from, dayKey(now))) {
    const at = new Date(intake.consumedAt);
    const minutes = at.getHours() * 60 + at.getMinutes();
    if (minutes < floorMinutes) continue;
    const key = dayKey(at);
    const current = perDay.get(key);
    if (!current || at < current) perDay.set(key, at);
  }

  return [...perDay.values()].map((at) => at.getHours() * 60 + at.getMinutes());
}

function getSharedRepository(): Promise<WaterRepository> {
  if (!repositoryPromise) {
    repositoryPromise = openWaterDatabase(createPersistence()).catch((error) => {
      repositoryPromise = null;
      throw error;
    });
  }
  return repositoryPromise;
}

export function WaterProvider({ children }: { children: ReactNode }) {
  const [repository, setRepository] = useState<WaterRepository | null>(null);
  const [settings, setSettings] = useState<Settings>(() => ({
    ...DEFAULT_SETTINGS,
    updatedAt: new Date().toISOString(),
  }));
  const [todayIntakes, setTodayIntakes] = useState<Intake[]>([]);
  const [todayFirstIntakeAt, setTodayFirstIntakeAt] = useState<Date | null>(null);
  const [recentFirstIntakeMinutes, setRecentFirstIntakeMinutes] = useState<number[]>([]);
  const [revision, setRevision] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadToday = useCallback((repo: WaterRepository) => {
    const now = new Date();
    const nextSettings = repo.getSettings();
    const floor = earliestAnchorMinutes(nextSettings.firstGlassTime);
    const intakes = repo.listIntakesForDay(dayKey(now));
    setSettings(nextSettings);
    setTodayIntakes(intakes);
    setTodayFirstIntakeAt(firstIntakeAt(intakes, floor));
    setRecentFirstIntakeMinutes(firstIntakeMinutes(repo, now, floor));
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const repo = await getSharedRepository();
        if (cancelled) return;
        setRepository(repo);
        loadToday(repo);
        setReady(true);
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : 'Falha ao abrir o banco de dados.');
          setReady(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadToday]);

  const refresh = useCallback(async () => {
    if (!repository) return;
    loadToday(repository);
    setRevision((value) => value + 1);
  }, [repository, loadToday]);

  // Detecta a virada do dia e mantém o dashboard correto.
  useEffect(() => {
    if (!ready || !repository) return;
    let lastKey = dayKey(new Date());
    const timer = window.setInterval(() => {
      const current = dayKey(new Date());
      if (current !== lastKey) {
        lastKey = current;
        loadToday(repository);
        setRevision((value) => value + 1);
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [ready, repository, loadToday]);

  const addIntake = useCallback(
    async (amountMl: number, consumedAt = new Date()) => {
      if (!repository) throw new Error('Banco de dados ainda não está pronto.');
      await repository.addIntake(amountMl, consumedAt);
      await refresh();
    },
    [repository, refresh],
  );

  const addGlass = useCallback(async () => {
    await addIntake(settings.glassSizeMl);
  }, [addIntake, settings.glassSizeMl]);

  const undoLast = useCallback(async () => {
    if (!repository) return;
    const latest = repository.listIntakesForDay(dayKey(new Date()))[0];
    if (!latest) return;
    await repository.deleteIntake(latest.id);
    await refresh();
  }, [repository, refresh]);

  const updateIntake = useCallback(
    async (id: number, patch: IntakePatch) => {
      if (!repository) return;
      await repository.updateIntake(id, patch);
      await refresh();
    },
    [repository, refresh],
  );

  const deleteIntake = useCallback(
    async (id: number) => {
      if (!repository) return;
      await repository.deleteIntake(id);
      await refresh();
    },
    [repository, refresh],
  );

  const saveSettings = useCallback(
    async (patch: Partial<Omit<Settings, 'updatedAt'>>) => {
      if (!repository) throw new Error('Banco de dados ainda não está pronto.');
      const next = await repository.updateSettings(patch);
      setSettings(next);
      // O piso de âncora pode mudar junto com o horário previsto do 1º copo.
      loadToday(repository);
      setRevision((value) => value + 1);
      return next;
    },
    [repository, loadToday],
  );

  const value = useMemo<WaterStoreValue>(
    () => ({
      ready,
      error,
      repository,
      settings,
      todayIntakes,
      todayTotal: totalMl(todayIntakes),
      todayFirstIntakeAt,
      recentFirstIntakeMinutes,
      revision,
      addIntake,
      addGlass,
      undoLast,
      updateIntake,
      deleteIntake,
      saveSettings,
      refresh,
    }),
    [
      ready,
      error,
      repository,
      settings,
      todayIntakes,
      todayFirstIntakeAt,
      recentFirstIntakeMinutes,
      revision,
      addIntake,
      addGlass,
      undoLast,
      updateIntake,
      deleteIntake,
      saveSettings,
      refresh,
    ],
  );

  return <WaterContext.Provider value={value}>{children}</WaterContext.Provider>;
}

export function useWaterStore(): WaterStoreValue {
  const value = useContext(WaterContext);
  if (!value) throw new Error('useWaterStore deve ser usado dentro de WaterProvider.');
  return value;
}
