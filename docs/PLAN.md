# Hidrate — Plano do projeto

Aplicativo de lembrete de ingestão de água com uma única codebase para **desktop (Electron)** e **celular (Capacitor)**.

- **Objetivo:** lembrar o usuário de beber água em intervalos regulares, com notificação + alarme sonoro, registrando o consumo em SQLite e exibindo dashboard, histórico e configurações.
- **Pasta raiz do projeto:** `C:\Meus_Projetos\Hidrate`
- **Idioma da interface:** pt-BR
- **Identidade provisória:** app "Hidrate", id `com.hidrate.app` (ajustar em `capacitor.config.ts` antes de `cap add`, se desejar outro)

---

## 1. Requisitos funcionais

### Dashboard
- Anel de progresso: `ingestido hoje / meta diária`, com ml e porcentagem.
- Próximo lembrete com contagem regressiva.
- Botão rápido "Bebi 200 ml" (usa o tamanho de copo configurado) e "Desfazer último".
- Estado do dia: meta atingida / restante.

### Histórico
- Gráfico de consumo dos últimos 7 e 30 dias com linha de referência da meta.
- Sequência atual (streak), média diária e melhor dia.
- Lista de dias com total, % da meta e quantidade de copos.
- Detalhe do dia: ingestões registradas, com editar/excluir.

### Configurações
- Meta diária em ml (padrão: 2000 ml).
- Tamanho do copo em ml (presets 200/250/300/500 + valor customizado).
- Intervalo entre lembretes em minutos (padrão: 60).
- Horário previsto do primeiro copo (padrão: 10:00) — âncora de reserva e
  horário do aviso "bora começar?".
- Limite "não perturbar após" (padrão: 22:00): nenhum aviso depois disso.
- Ligar/desligar som da notificação (padrão: ligado no desktop, **desligado no
  celular** — só notificação + vibração).
- Iniciar com o sistema (somente desktop).
- Permissão de notificações e botão "Testar notificação".
- Resumo do agendamento efetivo (quantos avisos e a que horas).

### Regras de agendamento
- Número de copos do dia: `N = ceil(meta_diaria / tamanho_copo)` (teto de 64).
- **Âncora no primeiro copo:** o primeiro copo registrado no dia vira o horário
  zero. Os avisos seguem a cada `intervalo_configurado`, fixos:
  `primeiro_copo + i * intervalo`, `i = 1..N-1` (o primeiro copo já ocupa o slot 0).
  Copos de madrugada (antes de 05:00, ou do primeiro copo previsto se for mais
  cedo) continuam contando no total do dia, mas **não** ancoram os avisos: são a
  rotina da noite anterior.
- **Antes do primeiro copo:** o app usa a mediana dos primeiros copos dos últimos
  7 dias (fallback: horário previsto) e envia um único aviso "bora começar?"
  nesse horário, seguido dos demais intervalos — assim os dias futuros continuam
  cobertos mesmo se o app ficar fechado.
- **Limite de silêncio:** nada é agendado depois de `não perturbar após`.
- Se a meta do dia já foi atingida, nenhum aviso é gerado (evita incomodar).
- O agendamento é recalculado ao registrar um copo (âncora real), ao trocar
  configurações, ao bater a meta e na virada do dia (meia-noite).
- **Vários dias de uma vez:** o app agenda hoje + os próximos dias (até 60
  notificações pendentes, ~6 dias com a configuração padrão), para os lembretes
  continuarem chegando mesmo se o aparelho ficar sem abrir o app.
- **Alarme exato:** no Android 14+ o app declara `USE_EXACT_ALARM` (lembretes de
  horário) e, se necessário, oferece o atalho “Permitir horários exatos”.
- **Toque na notificação:** abre o app direto no dashboard, inclusive quando o
  processo estava encerrado.

---

## 2. Decisões técnicas

| Item | Decisão | Justificativa |
|---|---|---|
| Runtime / package manager | Node 26.14 + **pnpm 12.26** | pnpm disponível, determinístico e rápido; Bun não está no PATH |
| Framework | **React 19 + TypeScript 7 + Vite 8** | Uma codebase gera `dist/`, usado por Electron e Capacitor (`webDir: dist`) |
| UI | **Tailwind CSS v4 + componentes próprios** (estilo shadcn, sem Radix) + `lucide-react` | Consistência visual sem peso de primitivas; compatível com WebView |
| Gráficos / datas | **Recharts 3** + **date-fns 4** | Gráfico de consumo, streaks e agrupamento por dia |
| Desktop | **Electron 45 + electron-builder 26** (NSIS + portable) | Preferência do usuário |
| Mobile | **Capacitor 9 + `@capacitor/local-notifications` 9 + `@capacitor/filesystem`** | Notificação local real em background; API Web não garante isso |
| Banco de dados | **SQLite via `sql.js` 1.17 (WASM)** | SQLite real, mesma camada de queries nos dois alvos, sem rebuild nativo no Electron |
| Persistência | `water.sqlite` em `app.getPath('userData')` (desktop) e `Directory.Data` (mobile), escrita atômica (temp → rename) | Simples, robusto e sem servidor |
| Notificações | **Port + 3 adapters**: Electron (main), Capacitor (local-notifications), Web (fallback de dev) | Isola plataforma da regra de negócio |
| Alarme sonoro | **Web Audio API** (3 beeps gerados em código) no desktop; **WAV gerado por script** como som customizado no Android; som do sistema no iOS | Web Audio não toca com app em background |
| Confiabilidade desktop | **System tray**, fechar minimiza para tray e `setLoginItemSettings` (iniciar com Windows) | Sem isso, fechar a janela encerraria os lembretes |
| Testes | **Vitest** para lógica pura (scheduler, totais, streak) | Custo baixo, protege regras frágeis |
| Build mobile | Android SDK em `C:\Android` (plataformas 36/37), `JAVA_HOME` → `C:\Android\jdk21` | Capacitor 9 deve exigir JDK 21 |

### Configuração inicial padrão
- Meta: **2000 ml/dia**
- Copo: **200 ml**
- Intervalo: **60 min**
- 1º copo previsto: **10:00**
- Não perturbar após: **22:00**
- Resultado: **10 avisos** (nudge + 9), de 10:00 a 19:00

---

## 3. Estrutura planejada

```
docs/
  PLAN.md              ← este arquivo
  SPECS.md             ← a criar na implementação (decisões + justificativas detalhadas)
src/
  main.tsx
  App.tsx
  pages/               Dashboard.tsx | Historico.tsx | Configuracoes.tsx
  components/          ProgressRing, GlassButton, DailyChart, SettingsField, Nav...
  hooks/               useWaterStore, useReminders, useSettings
  lib/
    db/                contrato + adapter sql.js + persistência (IPC / Filesystem)
    notifications/     port + adapters electron | capacitor | web
    scheduler.ts       sound.ts       metrics.ts
  styles/              tokens Tailwind, tema claro
electron/
  main.ts | preload.ts | tray.ts | ipc.ts
capacitor.config.ts
scripts/
  generate-alarm-wav.mjs | build-helpers
index.html | vite.config.ts | tsconfig*.json | package.json | pnpm-lock.yaml
android/ ios/          ← gerados pelo Capacitor
```

---

## 4. Modelo de dados (SQLite)

```sql
settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  daily_goal_ml INTEGER NOT NULL DEFAULT 2000,
  glass_size_ml INTEGER NOT NULL DEFAULT 200,
  interval_minutes INTEGER NOT NULL DEFAULT 60,
  window_start TEXT NOT NULL DEFAULT '10:00',  -- 1º copo previsto
  window_end TEXT NOT NULL DEFAULT '22:00',    -- não perturbar após
  sound_enabled INTEGER NOT NULL DEFAULT 1,    -- Capacitor nasce 0 (só vibração)
  skip_when_goal_met INTEGER NOT NULL DEFAULT 1,
  autostart INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

intakes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  consumed_at TEXT NOT NULL,
  amount_ml INTEGER NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL
);

reminders (
  id TEXT PRIMARY KEY,
  scheduled_at TEXT NOT NULL,
  status TEXT NOT NULL,          -- pending | fired | skipped
  fired_at TEXT
);

CREATE INDEX idx_intakes_consumed_at ON intakes(consumed_at);
CREATE INDEX idx_reminders_scheduled_at ON reminders(scheduled_at);
```

Datas armazenadas em ISO 8601 com timezone (ou normalizadas para localtime documentada). Agregações por dia feitas com `substr(consumed_at, 1, 10)`.

---

## 5. Fases de implementação

### Fase 0 — Fundação
- Criar `docs/SPECS.md` com decisões técnicas e justificativas.
- `package.json` com scripts: `dev`, `desktop:dev`, `desktop:build`, `mobile:sync`, `mobile:build:android`, `test`.
- Configurar Vite, TypeScript, Tailwind, Electron, Capacitor, `.gitignore`.
- Instalar dependências com pnpm.

### Fase 1 — Domínio e dados
- Adapter `sql.js` + persistência atômica (IPC no Electron, Filesystem no Capacitor).
- Repositório: settings, intakes, reminders.
- `metrics.ts`: total do dia, %, streak, média, agrupamento por dia.
- Testes Vitest das funções puras.

### Fase 2 — Notificações e agendamento
- Port `NotificationPort` + adapters Electron / Capacitor / Web.
- `scheduler.ts`: cálculo de horários, virada de dia, recálculo ao alterar config, skip quando meta batida.
- `sound.ts`: beep via Web Audio + script que gera WAV do alarme.
- Permissão de notificações (Android 13+) e canal do Android.
- Botão "Testar notificação".

### Fase 3 — Interface
- Dashboard: anel de progresso, próximo lembrete, "Bebi X ml", desfazer.
- Histórico: gráfico 7/30 dias, streak, média, lista e edição/exclusão.
- Configurações: todos os campos + resumo do agendamento + teste.
- Navegação responsiva (topo no desktop, inferior no mobile).

### Fase 4 — Electron
- `main.ts`, `preload.ts` com `contextBridge`, tray, auto-start, IPCs.
- `asarUnpack` do arquivo `.wasm` do sql.js.
- Build com electron-builder (NSIS + portable).

### Fase 5 — Capacitor
- `cap sync`, ajustes de `capacitor.config.ts`.
- build Android debug (APK) usando o SDK em `C:\Android`.
- Projeto iOS gerado; build/assinatura exigem macOS (documentar).

### Fase 6 — Validação
- `pnpm test`, `pnpm build`, abrir app desktop, disparar notificação de teste.
- Gerar APK e instalar/testar no celular.
- Checklist manual: notificação com app fechado/em background, som, meta atingida, troca de config, persistência após reiniciar.

---

## 6. Riscos e pontos de atenção

- `sql.js` WASM: `asarUnpack` no Electron e CSP com `wasm-unsafe-eval` no Capacitor.
- Android 13+: permissão `POST_NOTIFICATIONS` em runtime na primeira abertura.
- iOS: build apenas em macOS ou CI com macOS.
- Web Audio pode precisar de "unlock" por gesto do usuário; no Electron, flag `--autoplay-policy=no-user-gesture-required`.
- Fechar a janela não pode encerrar os lembretes → tray obrigatório.
- Agendamento duplicado ao trocar config ou reiniciar → sempre cancelar antes de reagendar.

---

## 7. Estado atual

- [x] Pasta do projeto e `docs/PLAN.md`/`docs/SPECS.md` criados
- [x] Fases 0–5 implementadas (domínio/SQLite, notificações, UI, Electron, Capacitor)
- [x] `pnpm test`: **44 testes** passando (scheduler, métricas, validação, sql.js)
- [x] `pnpm typecheck` e `pnpm build` limpos
- [x] Agendamento ancorado no primeiro copo do dia (aviso "bora começar?" + limite de silêncio)
- [x] Copos de madrugada (antes de 05:00) contam no total, mas não ancoram a rotina
- [x] APK debug compilado e instalado em aparelho real (Galaxy M23, Android 14)
- [x] Validação em dispositivo:
  - [x] notificação de teste com ícone e som do app
  - [x] notificação de teste no canal silencioso quando o som está desligado
  - [x] lembrete disparado com o app em segundo plano
  - [x] lembrete disparado com o processo encerrado (`am kill`)
  - [x] toque na notificação abre o dashboard, inclusive em cold start
  - [x] 60 notificações nativas agendadas cobrindo 6 dias
  - [x] dados preservados após reinstalação (banco restaurado)
- [ ] Validar em dispositivo a nova regra ancorada (registrar 1º copo e conferir o reagendamento)
- [ ] iOS: projeto gerável, mas build/assinatura exigem macOS + Xcode
- [x] Empacotamento desktop (NSIS/portable) gerado em `release/`
- [ ] Validação final do instalador desktop (instalar, tray, auto-start)
