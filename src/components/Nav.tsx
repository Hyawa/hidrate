import { Droplets, History, House, Settings, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { NAV_ITEMS, type TabKey } from '@/lib/navigation';

const TAB_ICONS: Record<TabKey, LucideIcon> = {
  dashboard: House,
  historico: History,
  configuracoes: Settings,
};

export function Nav({ active, onChange }: { active: TabKey; onChange: (tab: TabKey) => void }) {
  return (
    <>
      {/* Sidebar fixa no desktop */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-slate-200 bg-white/80 backdrop-blur lg:flex">
        <div className="flex items-center gap-3 px-6 pb-8 pt-7">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-brand-500 text-white shadow-md shadow-brand-500/30">
            <Droplets className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-lg font-extrabold leading-none text-slate-900">Hidrate</p>
            <p className="mt-1 text-[11px] font-medium text-slate-400">hidratação diária</p>
          </div>
        </div>

        <nav aria-label="Navegação principal" className="flex flex-col gap-1.5 px-3">
          {NAV_ITEMS.map((item) => {
            const Icon = TAB_ICONS[item.key];
            const isActive = active === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onChange(item.key)}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition',
                  isActive
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                )}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-full bg-brand-500"
                  />
                )}
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <p className="mt-auto px-6 pb-6 text-xs leading-relaxed text-slate-400">
          Lembretes de hidratação ao longo do seu dia.
        </p>
      </aside>

      {/* Barra inferior no mobile */}
      <nav
        aria-label="Navegação principal"
        className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/90 backdrop-blur lg:hidden"
      >
        <div className="grid grid-cols-3">
          {NAV_ITEMS.map((item) => {
            const Icon = TAB_ICONS[item.key];
            const isActive = active === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onChange(item.key)}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'relative flex flex-col items-center gap-1 px-2 pb-1.5 pt-2.5 text-[11px] font-semibold transition',
                  isActive ? 'text-brand-700' : 'text-slate-500 hover:text-slate-800',
                )}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-0.5 w-8 rounded-full bg-brand-500"
                  />
                )}
                <Icon className="h-5 w-5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
