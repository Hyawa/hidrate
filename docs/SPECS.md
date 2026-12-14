# Hidrate — Especificações técnicas (SPECS)

Este documento registra **todas as decisões técnicas do projeto e suas justificativas**. Ele é a fonte de verdade para a implementação; o `PLAN.md` descreve o "o quê" e as fases, este descreve o "como" e o "porquê".

- **Raiz do projeto:** `C:\Meus_Projetos\Hidrate`
- **Data das decisões:** 2026-12-11
- **Status:** definido na fase de planejamento, sujeito a ajustes durante a implementação (toda mudança deve ser registrada aqui).

---

## 1. Ambiente de desenvolvimento (verificado)

| Item | Valor observado |
|---|---|
| Sistema | Windows (win32) |
| Node.js | v26.14.0 |
| npm | 11.21.3 |
| pnpm | 12.26.0 |
| Git | 2.56.1.windows.2 |
| JDK no PATH | OpenJDK 17.0.21.1 (Temurin) |
| JDK adicional | `C:\Android\jdk21` |
| Android SDK | `C:\Android` (`ANDROID_HOME`), plataformas `android-36` e `android-37.0`, `build-tools`, `platform-tools` |
| `adb` | Disponível em `C:\Android\platform-tools\adb.exe` |
| Bun | **Não está no PATH** (existe pasta `.bun` em `C:\Users\lucas`, mas não utilizável) |

**Consequência:** usar Node + pnpm. Para builds Android, apontar `JAVA_HOME` para `C:\Android\jdk21`, pois o Capacitor 9 provavelmente exige JDK 21 (o JDK 17 do PATH pode ser insuficiente).

---

## 2. Versões de referência

Levantadas via `npm view` em 2026-12-11:

| Pacote | Versão |
|---|---|
| `electron` | 45.7.0 |
| `electron-builder` | 26.18.0 |
| `vite` | 8.4.2 |
| `react` | 19.3.1 |
| `typescript` | 7.0.2 |
| `sql.js` | 1.17.0 |
| `recharts` | 3.11.3 |
| `@capacitor/core` / `@capacitor/cli` | 9.2.0 |
| `@capacitor/local-notifications` | 9.0.0 |
| `@capacitor-community/sqlite` | 8.1.1 (avaliado e **rejeitado**, ver §5) |
| `date-fns` | 4.4.0 |

As versões serão fixadas no `package.json` com intervalos compatíveis (`^`), e o `pnpm-lock.yaml` garantirá reprodutibilidade. Tailwind CSS v4, `lucide-react` e `vitest` terão suas versões exatas definidas no momento da instalação.

---

## 3. Decisões gerais

### 3.1 Runtime e gerenciador de pacotes
**Decisão:** Node.js 26 + **pnpm 12**.
**Justificativa:** pnpm está instalado, é determinístico (lockfile), mais rápido que npm e lida bem com o ecossistema Electron desde que não haja módulos nativos — o que é justamente o caso graças ao `sql.js` (WASM). Bun foi descartado por não estar no PATH e por adicionar risco de compatibilidade com `electron-builder`.

### 3.2 Framework e ferramenta de build
**Decisão:** **React 19 + TypeScript 7 + Vite 8**.
**Justificativa:** precisamos de **uma única codebase** que gere um bundle web estático (`dist/`) consumido tanto pelo Electron quanto pelo Capacitor (`webDir: dist`). Vite entrega HMR rápido, build estático simples e suporte nativo a assets `.wasm` via `?url`. React 19 é maduro e tem ecossistema amplo para os componentes de dashboard/gráfico. TypeScript 7 traz tipagem para a camada de domínio; se algum plugin não for compatível, fazer fallback para TypeScript 5.9 e registrar aqui.

### 3.3 Interface e estilo
**Decisão:** **Tailwind CSS v4 + componentes próprios no estilo shadcn/ui, sem Radix**, mais `lucide-react` para ícones.
**Justificativa:** o usuário delegou a escolha de bibliotecas UI. Componentes próprios com tokens Tailwind dão consistência visual e evitam o peso de primitivas (Radix), mantendo compatibilidade com a WebView do Android/iOS. Adotamos o padrão visual shadcn (tokens de cor, raio de borda, espaçamento) sem dependências adicionais. Tema claro por padrão, com tokens preparados para tema escuro futuro. Sem biblioteca de componentes pesada (ex.: MUI), para manter o bundle leve no celular.

### 3.4 Gráficos e manipulação de datas
**Decisão:** **Recharts 3** para gráficos e **date-fns 4** para datas.
**Justificativa:** Recharts renderiza SVG e funciona tanto no Chromium do Electron quanto na WebView mobile; oferece gráfico de barras com linha de referência da meta. `date-fns` é modular (tree-shaking), imutável e cobre agrupamento por dia e cálculo de streaks sem o peso do Moment.

### 3.5 Idioma e identidade
**Decisão:** interface **pt-BR**; nome "**Hidrate**"; `appId` provisório `com.hidrate.app`.
**Justificativa:** o usuário escreve em português. O `appId` precisa ser definido antes de `cap add android`/`ios` porque trocá-lo depois exige recriar os projetos nativos.

---

## 4. Empacotamento

### 4.1 Desktop
**Decisão:** **Electron 45 + electron-builder 26**, alvos Windows **NSIS** (instalador) e **portable**.
**Justificativa:** preferência explícita do usuário. `electron-builder` lida com ícones, assinatura e atualizações futuras; configurar apenas Windows por enquanto (macOS/Linux podem ser adicionados depois). O bundle do Vite entra em `dist/` e o código do Electron principal é compilado para `dist-electron/`.

### 4.2 Mobile
**Decisão:** **Capacitor 9** com `@capacitor/local-notifications` 9 e `@capacitor/filesystem`.
**Justificativa:** preferência explícita por Capacitor.js. O plugin de notificações locais agenda notificações no **sistema operacional**, disparando mesmo com o app em background ou fechado — algo que a API Web de Notificações **não garante** na WebView. O plugin de filesystem persiste o arquivo SQLite no sandbox do app.

### 4.3 iOS
**Decisão:** gerar o projeto iOS com `cap add ios`, mas **não compilar/assinar neste ambiente Windows**.
**Justificativa:** builds iOS exigem macOS + Xcode. O projetoará gerado e documentado; o build fica para um Mac ou CI com macOS.

---

## 5. Banco de dados e persistência

### 5.1 Engine
**Decisão:** **SQLite via `sql.js` 1.17 (build WASM)**, com uma única camada de repositório compartilhada.
**Justificativa:** é SQLite real (mesma sintaxe SQL), roda no renderer do Electron e na WebView do Capacitor com **o mesmo código**, e **não exige rebuild nativo** — evitando o principal problema de `better-sqlite3` com `electron-builder` (native module + ABI do Electron). O app é de uso pessoal e monousuário, então carregar o DB em memória e persistir após cada escrita é aceitável. Escrita atômica (arquivo temporário + rename) evita corromper o banco se o app for fechado no meio de um save.

### 5.2 Alternativas avaliadas e rejeitadas
- **`@capacitor-community/sqlite` 8.1.1:** mais "nativo" no mobile, mas exigiria um adapter separado e código duplicado por plataforma; ganho não justifica a complexidade para o escopo atual.
- **`better-sqlite3` no Electron:** exige `electron-rebuild` e compatibilidade de ABI; risco desnecessário.
- **localStorage:** descartado pelo próprio usuário, que pediu SQLite.
- **Backend/nuvem:** descartado; não há necessidade de sincronização entre dispositivos nesta versão.

### 5.3 Persistência por plataforma
| Plataforma | Local | Mecanismo |
|---|---|---|
| Electron | `app.getPath('userData')/water.sqlite` | IPC seguro via `preload.ts` (`db:load` / `db:save`) |
| Capacitor | `Directory.Data/water.sqlite` | `@capacitor/filesystem` (base64 ↔ Uint8Array) |

O `sql.js` é inicializado com `locateFile` apontando para o asset `sql-wasm.wasm?url` do Vite.

### 5.4 Schema
Ver `PLAN.md` §4. Tabelas: `settings` (linha única `id = 1`), `intakes` (registro de cada copo) e `reminders` (agendamentos e status). Índices em `consumed_at` e `scheduled_at`. Datas em ISO 8601; agregações diárias por `substr(consumed_at, 1, 10)`.

**Colunas legadas reaproveitadas (2026-12-14):** `window_start` e `window_end` são mantidas no banco para evitar migração, mas passaram a significar **horário previsto do primeiro copo** e **limite de silêncio**. O adapter `sql.js` mapeia essas colunas para `firstGlassTime`/`lastReminderTime` em `Settings`; nenhuma migração de dados é necessária. O default de `sound_enabled` é aplicado por plataforma (`ensureSettingsRow`): `1` no desktop/Web e `0` no Capacitor.

---

## 6. Notificações

### 6.1 Arquitetura
**Decisão:** interface `NotificationPort` + três adapters:
- `ElectronNotifications`: cria `Notification` no **processo principal** e agenda com `setTimeout`; reavalia agendamento no evento `powerMonitor 'resume'` (sleep/hibernação).
- `CapacitorNotifications`: `@capacitor/local-notifications`, usando `schedule()` com `at: Date`, `id` estável e canais Android próprios (com/sem som).
- `WebNotifications`: `Notification` API + timers, apenas para desenvolvimento no navegador.

**Âncora no primeiro copo (2026-12-14):** cada dia tem uma âncora — o primeiro `consumed_at` registrado naquele dia. Sem copo registrado, a âncora é a **mediana dos primeiros copos dos últimos 7 dias** (fallback: `first_glass_time`). O slot 0 é o primeiro copo em si; por isso uma âncora real gera `N - 1` avisos a partir de `âncora + intervalo`. Antes do primeiro copo, o slot 0 vira o aviso **"bora começar?"** no horário previsto, seguido dos demais intervalos: garante cobertura dos dias futuros mesmo sem abrir o app.

**Janela de agendamento (2026-12-13):** `planPending()` gera hoje + os próximos dias, limitado a **60 notificações pendentes** (margem sob o limite de 64 do iOS). Com a configuração padrão isso cobre ~6 dias, então os lembretes continuam chegando mesmo se o app não for aberto. O hook `useReminders` só agenda slots futuros; ao bater a meta, apenas os slots de hoje são suprimidos. Os dias futuros usam a previsão e são corrigidos quando o primeiro copo do dia é registrado.

**Alarme exato (Android):** o adapter consulta `checkExactNotificationSetting()` e envia `isExactNotification` conforme a autorização. O manifesto declara `USE_EXACT_ALARM` (recurso de app de lembretes de horário), o que dispensa o fluxo interativo de `SCHEDULE_EXACT_ALARM`; quando o sistema ainda assim negar, a tela de Ajustes oferece “Permitir horários exatos” via `changeExactNotificationSetting()`.

**Justificativa:** a regra de negócio (quando lembrar) fica isolada da plataforma. Isso permite testar o scheduler sem Electron/Capacitor e trocar um adapter sem mexer no domínio. O agendamento multi-dia resolve o caso real de o usuário não abrir o app por alguns dias; o limite de 60 equilibra cobertura e o teto do iOS.

### 6.2 Permissões
- **Android 13+:** solicitar `POST_NOTIFICATIONS` em runtime na primeira abertura, com explicação amigável.
- **Android 12+:** verificar autorização de alarmes exatos; declarar `USE_EXACT_ALARM` e oferecer atalho para “Alarmes e lembretes” quando negada.
- **iOS:** pedir permissão via `LocalNotifications.requestPermissions()`.
- **Electron:** notificações do sistema não exigem permissão explícita, mas o app deve estar com `app.setLoginItemSettings` ativo para sobreviver a reinícios.

### 6.3 Robustez
- Sempre `cancel()` os agendamentos antigos antes de aplicar os novos (evita duplicidade ao trocar configurações ou reiniciar). O hook serializa as operações para que um efeito antigo não cancele a programação nova.
- Reagenda ao abrir/voltar ao app (`visibilitychange`/`focus`), ao salvar configurações, **ao registrar cada copo** (a âncora real muda o plano), ao bater a meta e na virada do dia. No Electron também reage a `powerMonitor 'resume'` e ao tray.
- O `scheduleFingerprint` inclui a âncora real e o horário previsto, então registrar o primeiro copo cancela o `nudge` e remarca os slots seguintes sem depender de reload.
- Clique na notificação: abre o app/dashboard e destaca o botão de registrar copo (listener de `localNotificationActionPerformed` no Capacitor, inclusive em cold start; `Notification.on('click')` no Electron via IPC).
- Status dos lembretes registrado em `reminders` para auditoria e para marcar os perdidos (a tabela está pronta; o preenchimento pode evoluir junto de relatórios).

---

## 7. Alarme sonoro

**Decisão (2026-12-14): no celular, silêncio absoluto por padrão.**
- **Desktop/in-app:** beep gerado pela **Web Audio API** (`OscillatorNode`, 3 pulsos curtos em ~880 Hz com envelope de gain). Nenhum arquivo de áudio no bundle. `sound_enabled` nasce **ligado**.
- **Mobile:** `sound_enabled` nasce **desligado** — só notificação e vibração. Web Audio **não toca com o app em background**; um **WAV gerado por script** (`scripts/generate-alarm-wav.mjs`) é copiado para `android/app/src/main/res/raw/alarm.wav` e usado como `sound: 'alarm.wav'` **apenas se** o usuário ligar o som. No iOS, se o som customizado não estiver disponível, usa-se o som padrão do sistema.
- **Nunca é despertador:** o som é uma notificação comum, de ~1,2 s (os 3 bipes), no volume de notificação do aparelho. Sem loop, sem `AudioAttributes` de alarme e sem bypass de Não Perturbe.
- **Canais Android com/sem som:** no Android 8+ o som é imutável por canal de notificação. O script também gera `silent.wav`; o adapter cria `hidrate-sound` ou `hidrate-silent` conforme `sound_enabled`, pois não é possível remover o som de um canal já criado.
- Flag do usuário `sound_enabled` controla o comportamento nos dois alvos.
- No Electron, usar `--autoplay-policy=no-user-gesture-required` e/ou destravar o `AudioContext` no primeiro gesto do usuário, para garantir som mesmo com a janela minimizada.

**Justificativa:** o usuário quer lembretes discretos no celular (pode estar dormindo ou em reunião) e nunca um alarme de despertador. O desktop pode ter som porque o contexto é outro. A limitação real das WebViews em background justifica o WAV nativo.

---

## 8. Agendamento e domínio

**Decisão (2026-12-14): a rotina do usuário define os horários, não uma janela fixa.**

Regras do módulo puro `scheduler.ts` (sem dependência de plataforma):

1. `N = ceil(meta_diaria_ml / tamanho_copo_ml)` (teto de `MAX_REMINDERS = 64`).
2. **Âncora do dia** = primeiro `consumed_at` do dia **a partir das 05:00** (ou do primeiro copo previsto, se configurado mais cedo). Copos de madrugada contam no total, mas não ancoram — senão um copo às 01:30 deixaria o dia inteiro sem avisos. Sem âncora, usa-se a **mediana dos primeiros copos elegíveis dos últimos 7 dias** (fallback: `first_glass_time`).
3. Com âncora real, o copo ocupa o slot 0 e os avisos são `âncora + i * intervalo`, `i = 1..N-1` — **intervalos fixos**, não reiniciam a cada copo.
4. Sem âncora real, o slot 0 é um `nudge` ("bora começar?") no horário previsto e os demais seguem `i = 1..N-1`.
5. Nada é agendado depois de `last_reminder_time` (limite de silêncio); os slots excedentes somam em `skippedByLimit`.
6. Nenhum aviso é gerado se `total_ingestido_hoje >= meta_diaria` (`skip_when_goal_met`).
7. `planPending()` agenda hoje + até 7 dias (máx. 60 pendentes). Hoje usa a âncora real; os próximos dias usam a previsão (o primeiro copo de hoje, quando existir, vira a previsão) e são corrigidos quando o primeiro copo de cada dia é registrado.
8. Recalcular ao registrar um copo, trocar configurações, bater a meta, virar o dia (meia-noite) e ao voltar ao app.

**Justificativa:** o usuário acorda ~10:00 e dorme ~02:30; uma janela fixa 08:00–20:00 produzia lembretes na hora errada. Ancorar no primeiro copo faz o app seguir a rotina real de cada dia, inclusive fins de semana, sem exigir configuração. A mediana dos últimos 7 dias evita que um dia atípico desloque a previsão. O aviso único "bora começar?" resolve o começo do dia sem encher o usuário de notificações. A lógica pura é testável com Vitest (24 testes só de scheduler).

---

## 9. Segurança e IPC

**Decisão:** `contextBridge.exposeInMainWorld('electronAPI', {...})` com uma API **mínima e explícita** (`db:load`, `db:save`, `notify:schedule`, `notify:cancel`, `notify:test`, `autostart:set`, `app:onNotificationClick`). `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`.

**Justificativa:** evita expor Node ao renderer e mantém a superfície de ataque pequena; padrão recomendado pelo próprio Electron.

---

## 10. Confiabilidade do desktop

**Decisão:** system tray com menu (Abrir, "Bebi X ml", Sair), fechar a janela **minimiza para o tray** em vez de encerrar, e `app.setLoginItemSettings({ openAtLogin })` ligado/desligado em Configurações.

**Justificativa:** um lembrete que morre quando o usuário fecha a janela não cumpre sua função. O tray mantém o processo vivo e o auto-start garante o lembrete após reiniciar o PC (pedido explícito do usuário).

---

## 11. Testes

**Decisão:** **Vitest** apenas para lógica pura (`scheduler`, `metrics`, validação de config). Testes de UI e E2E ficam para uma fase futura, se necessário.

**Justificativa:** as regras de cálculo de horários e totais são onde erros silenciosos causam recalling errado; cobri-las com testes baratos dá mais retorno do que testar JSX neste momento.

---

## 12. Estrutura de pastas

Ver `PLAN.md` §3. Resumo: `src/` (UI + domínio + adapters), `electron/` (main/preload/tray/ipc), `capacitor.config.ts`, `scripts/` (geração do WAV e helpers de build), `android/` e `ios/` gerados, `docs/` (este arquivo e o plano).

---

## 13. Riscos conhecidos

| Risco | Mitigação |
|---|---|
| WASM do `sql.js` dentro do ASAR do Electron | `asarUnpack: ["dist/assets/*.wasm"]` |
| CSP da WebView bloqueando WASM | ajustar CSP para permitir `wasm-unsafe-eval` no `capacitor.config.ts`/index.html |
| `AudioContext` suspenso | flag `--autoplay-policy=no-user-gesture-required` + unlock no primeiro clique |
| Permissão de notificação negada no Android 13+ | tela de explicação e link para configurações do sistema |
| Alarmes exatos negados no Android 14+ | `USE_EXACT_ALARM` no manifesto + atalho “Permitir horários exatos” |
| Build iOS impossível no Windows | gerar projeto e documentar; build em macOS/CI |
| JDK/SDK fora do PATH | `scripts/build-android.mjs` detecta `JAVA_HOME`, Android Studio `jbr` e `%LOCALAPPDATA%\Android\Sdk` |
| Agendamentos duplicados | cancelar tudo antes de reagendar; ids estáveis; fila serializada no hook |
| App sem abrir por vários dias | agendar até 60 notificações cobrindo ~6 dias; reagendar ao abrir/voltar |

---

## 14. Histórico de decisões

| Data | Decisão | Motivo |
|---|---|---|
| 2026-12-11 | Stack React + Vite + TS escolhida pelo agente, com Electron + electron-builder e Capacitor mantidos por exigência do usuário | Usuário delegou Runtime/framework/UI, mas reservou empacotadores |
| 2026-12-11 | SQLite via `sql.js` em vez de `better-sqlite3`/plugin nativo | Usuário pediu SQLite; WASM evita rebuild nativo e duplicação de adapters |
| 2026-12-11 | Beep Web Audio + WAV gerado para notificação mobile | Usuário escolheu som gerado em código; Web Audio não funciona em background |
| 2026-12-11 | Tray + auto-start incluídos | Necessários para o lembrete sobreviver ao fechamento/reinício |
| 2026-12-11 | Snooze **não incluído** nesta versão | Usuário não selecionou o recurso |
| 2026-12-12 | TypeScript 7: removido `baseUrl` do `tsconfig.app.json`; `paths` resolvido relativo ao tsconfig; Electron usa `module`/`moduleResolution: Node16` | Opções removidas no TS 7; saída CommonJS preservada |
| 2026-12-12 | `sql.js` mantido no pré-bundle do Vite (sem `optimizeDeps.exclude`) | O build browser CJS não expõe `default` quando fica fora do pré-bundle |
| 2026-12-12 | Assets Android (ícone, foreground adaptativo, splash, `ic_stat_hidrate`) gerados por `scripts/generate-android-assets.mjs` sem dependências | Identidade visual própria e ícone válido para a notificação local |
| 2026-12-12 | Android gerado com `cap add android` e build via JDK 21 de `C:\Android\jdk21` | Validado o fluxo completo de APK debug |
| 2026-12-13 | Agendamento multi-dia (`planPending`, limite de 60 pendentes) + reagendamento ao voltar ao app | Lembretes continuam com o app fechado por dias; antes só o dia atual era agendado |
| 2026-12-13 | Canais Android separados para som/silêncio + `silent.wav` gerado por script | Android não permite remover som de um canal depois de criado |
| 2026-12-13 | `USE_EXACT_ALARM` + consulta/atalho de alarmes exatos no Android 14+ | Garantir disparo no minuto certo sem depender de permissão interativa |
| 2026-12-13 | Listener `localNotificationActionPerformed` abre o dashboard (inclusive cold start) | Toque na notificação leva direto à ação de registrar copo |
| 2026-12-13 | `build-android.mjs` detecta JDK/SDK por env e caminhos do Android Studio | Ambiente atual usa `%LOCALAPPDATA%\Android\Sdk` e `jbr` (JDK 21) |
| 2026-12-13 | Validado em Galaxy M23 (Android 14): teste, background, processo encerrado, toque e 60 alarmes agendados | Confirmação em aparelho real; banco restaurado após reinstalação |
| 2026-12-13 | Teste com som desligado entrega no canal `hidrate-silent` (`sound=null`); teste com som ligado usa `alarm.wav` | Confirma que a troca de canal funciona sem recriar notificações já agendadas |
| 2026-12-13 | `notifyNow` passou a receber `soundEnabled` no `ScheduleOptions` | O botão “Testar notificação” respeita a preferência de som como os lembretes |
| 2026-12-14 | **Regra central mudou:** lembretes ancorados no primeiro copo do dia; `nudge` "bora começar?" antes dele; limite "não perturbar após" | Janela fixa 08:00–20:00 não batia com a rotina real (acorda ~10:00, dorme ~02:30) |
| 2026-12-14 | Previsão do 1º copo = mediana dos últimos 7 dias; dias futuros pré-agendados com a previsão e corrigidos ao registrar o copo | Mantém cobertura de ~6 dias com o app fechado e ainda segue a rotina |
| 2026-12-14 | `Settings` renomeado para `firstGlassTime`/`lastReminderTime`; colunas `window_start`/`window_end` reaproveitadas | Evita migração de banco e mantém compatibilidade com instalações existentes |
| 2026-12-14 | `soundEnabled` nasce desligado no Capacitor e ligado no desktop; nunca é despertador | Pedido explícito de silêncio/vibração no celular |
| 2026-12-14 | Copos antes de 05:00 (ou do 1º copo previsto, se mais cedo) contam no total, mas não ancoram a rotina | Um copo às 01:30 deixaria o dia inteiro sem avisos; escolha do usuário |
