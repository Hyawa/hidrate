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

---

## 6. Notificações

### 6.1 Arquitetura
**Decisão:** interface `NotificationPort` + três adapters:
- `ElectronNotifications`: cria `Notification` no **processo principal** e agenda com `setTimeout`; reavalia agendamento no evento `powerMonitor 'resume'` (sleep/hibernação).
- `CapacitorNotifications`: `@capacitor/local-notifications`, usando `schedule()` com `at: Date`, `id` estável e canal Android próprio.
- `WebNotifications`: `Notification` API + timers, apenas para desenvolvimento no navegador.

**Justificativa:** a regra de negócio (quando lembrar) fica isolada da plataforma. Isso permite testar o scheduler sem Electron/Capacitor e trocar um adapter sem mexer no domínio.

### 6.2 Permissões
- **Android 13+:** solicitar `POST_NOTIFICATIONS` em runtime na primeira abertura, com explicação amigável.
- **iOS:** pedir permissão via `LocalNotifications.requestPermissions()`.
- **Electron:** notificações do sistema não exigem permissão explícita, mas o app deve estar com `app.setLoginItemSettings` ativo para sobreviver a reinícios.

### 6.3 Robustez
- Sempre `cancel()` os agendamentos antigos antes de aplicar os novos (evita duplicidade ao trocar configurações ou reiniciar).
- Clique na notificação: abre o app/dashboard e destaca o botão de registrar copo (listener de `localNotificationActionPerformed` no Capacitor; `Notification.on('click')` no Electron via IPC).
- Status dos lembretes registrado em `reminders` para auditoria e para marcar os perdidos.

---

## 7. Alarme sonoro

**Decisão:**
- **Desktop/in-app:** beep gerado pela **Web Audio API** (`OscillatorNode`, 3 pulsos curtos em ~880 Hz com envelope de gain). Nenhum arquivo de áudio no bundle.
- **Mobile:** Web Audio **não toca com o app em background**. Por isso, um **arquivo WAV gerado por script** (`scripts/generate-alarm-wav.mjs`) é copiado para `android/app/src/main/res/raw/alarm.wav` e usado como `sound: 'alarm'` na notificação local. No iOS, se o som customizado não estiver disponível, usa-se o som padrão do sistema.
- Flag do usuário `sound_enabled` controla o comportamento nos dois alvos.
- No Electron, usar `--autoplay-policy=no-user-gesture-required` e/ou destravar o `AudioContext` no primeiro gesto do usuário, para garantir som mesmo com a janela minimizada.

**Justificativa:** atende à escolha do usuário por "som gerado no código" no desktop, sem esconder a limitação real das WebViews em background.

---

## 8. Agendamento e domínio

**Decisão:** módulo puro `scheduler.ts`, sem dependência de plataforma:
1. `N = ceil(meta_diaria_ml / tamanho_copo_ml)`
2. `intervalo_efetivo = min(intervalo_configurado, floor(minutos_da_janela / N))`
3. Horários = `inicio_janela + i * intervalo_efetivo`, `i ∈ [0, N-1]`
4. Lembrete é ignorado se `total_ingestido_hoje >= meta_diaria` (configurável via `skip_when_goal_met`)
5. Recalcular ao trocar configurações e ao virar o dia.

**Justificativa:** com meta 2000 ml, copo 200 ml e 60 min, geramos exatamente 10 lembretes (08:00–17:00), não 14 nem 8. O intervalo efetivo impede estouro da janela quando o usuário aumenta a meta. A lógica pura é facilmente testável com Vitest.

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
| Build iOS impossível no Windows | gerar projeto e documentar; build em macOS/CI |
| JDK do PATH é 17, Capacitor 9 pode exigir 21 | `JAVA_HOME=C:\Android\jdk21` nos scripts de build |
| Agendamentos duplicados | cancelar tudo antes de reagendar; ids estáveis |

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
