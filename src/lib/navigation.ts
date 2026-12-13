export type TabKey = 'dashboard' | 'historico' | 'configuracoes';

export const NAV_ITEMS: ReadonlyArray<{ key: TabKey; label: string }> = [
  { key: 'dashboard', label: 'Hoje' },
  { key: 'historico', label: 'Histórico' },
  { key: 'configuracoes', label: 'Ajustes' },
];
