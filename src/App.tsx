import { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Droplets, RefreshCw, TriangleAlert } from 'lucide-react';
import { Nav } from '@/components/Nav';
import { useReminders } from '@/hooks/useReminders';
import { WaterProvider, useWaterStore } from '@/hooks/useWaterStore';
import type { TabKey } from '@/lib/navigation';
import { unlockAudio } from '@/lib/sound';
import Dashboard from '@/pages/Dashboard';
import Historico from '@/pages/Historico';
import Configuracoes from '@/pages/Configuracoes';

const TAB_STORAGE_KEY = 'hidrate:tab';

function readInitialTab(): TabKey {
  try {
    const saved = window.localStorage.getItem(TAB_STORAGE_KEY);
    if (saved === 'dashboard' || saved === 'historico' || saved === 'configuracoes') {
      return saved;
    }
  } catch {
    // localStorage indisponível: usa o padrão.
  }
  return 'dashboard';
}

function LoadingScreen() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-slate-50 text-slate-500">
      <div className="grid h-14 w-14 animate-pulse place-items-center rounded-2xl bg-brand-500 text-white shadow-lg shadow-brand-500/30">
        <Droplets className="h-7 w-7" />
      </div>
      <p className="text-sm font-medium">Preparando seu Hidrate…</p>
    </div>
  );
}

function ErrorScreen({ message }: { message: string }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-50 p-6">
      <div className="card w-full max-w-md text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-rose-100 text-rose-600">
          <TriangleAlert className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-lg font-semibold text-slate-900">Não foi possível abrir o banco</h1>
        <p className="mt-2 text-sm text-slate-500">{message}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="btn btn-primary mt-6 w-full"
        >
          <RefreshCw className="h-4 w-4" />
          Tentar novamente
        </button>
      </div>
    </div>
  );
}

function AppContent() {
  const {
    ready,
    error,
    settings,
    todayTotal,
    todayFirstIntakeAt,
    recentFirstIntakeMinutes,
    refresh,
    addGlass,
  } = useWaterStore();
  const reminders = useReminders(
    settings,
    todayTotal,
    todayFirstIntakeAt,
    recentFirstIntakeMinutes,
    ready,
    refresh,
  );
  const [tab, setTab] = useState<TabKey>(readInitialTab);

  const changeTab = useCallback((next: TabKey) => {
    setTab(next);
    try {
      window.localStorage.setItem(TAB_STORAGE_KEY, next);
    } catch {
      // Ignora falha de persistência da aba.
    }
  }, []);

  useEffect(() => {
    const onFirstGesture = () => {
      void unlockAudio();
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true });
    window.addEventListener('keydown', onFirstGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let disposed = false;
    let removeListener: (() => Promise<void>) | null = null;

    void (async () => {
      try {
        const handle = await LocalNotifications.addListener(
          'localNotificationActionPerformed',
          () => changeTab('dashboard'),
        );
        if (disposed) {
          await handle.remove();
          return;
        }
        removeListener = () => handle.remove();
      } catch {
        // Plugin indisponível (ex.: web): o app continua normalmente.
      }
    })();

    return () => {
      disposed = true;
      void removeListener?.();
    };
  }, [changeTab]);

  useEffect(() => {
    const api = window.electronAPI;
    if (!api) return;
    const offClick = api.onNotificationClick(() => changeTab('dashboard'));
    const offGlass = api.onTrayAddGlass(() => {
      void addGlass();
      changeTab('dashboard');
    });
    return () => {
      offClick();
      offGlass();
    };
  }, [addGlass, changeTab]);

  if (!ready) return <LoadingScreen />;
  if (error) return <ErrorScreen message={error} />;

  return (
    <div className="min-h-dvh bg-slate-100/70">
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-brand-200/40 blur-3xl" />
        <div className="absolute -bottom-32 -right-20 h-80 w-80 rounded-full bg-cyan-200/40 blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-dvh w-full max-w-7xl">
        <Nav active={tab} onChange={changeTab} />

        <main className="flex min-w-0 flex-1 flex-col pb-24 lg:pb-10">
          <header className="flex items-center justify-between px-5 pb-2 pt-5 lg:hidden">
            <div className="flex items-center gap-2.5">
              <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500 text-white shadow-md shadow-brand-500/30">
                <Droplets className="h-5 w-5" />
              </div>
              <div>
                <p className="text-base font-bold leading-none text-slate-900">Hidrate</p>
                <p className="mt-1 text-[11px] font-medium text-slate-400">hidratação diária</p>
              </div>
            </div>
          </header>

          <div className="w-full flex-1 px-5 py-4 lg:px-10 lg:py-8" key={tab}>
            {tab === 'dashboard' && <Dashboard reminders={reminders} />}
            {tab === 'historico' && <Historico />}
            {tab === 'configuracoes' && <Configuracoes reminders={reminders} />}
          </div>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <WaterProvider>
      <AppContent />
    </WaterProvider>
  );
}
