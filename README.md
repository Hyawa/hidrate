# Hidrate 💧

Aplicativo de lembrete de ingestão de água com **uma única codebase** para desktop
(Electron) e celular (Capacitor + Android/iOS).

- **Stack:** React 19, TypeScript 7, Vite 8, Tailwind CSS v4, SQLite via `sql.js` (WASM).
- **Desktop:** Electron 45, tray, notificação nativa, iniciar com o Windows.
- **Mobile:** Capacitor 9, notificações locais agendadas no sistema operacional.
- **Interface:** pt-BR, tema claro, dashboard com anel de progresso, histórico de 7/30 dias
  e configurações com prévia do agendamento.

> Planejamento e decisões completas: [`docs/PLAN.md`](docs/PLAN.md) e
> [`docs/SPECS.md`](docs/SPECS.md).

## Status

- ✅ `pnpm test`: **44 testes** passando (scheduler, métricas, validação e banco sql.js).
- ✅ `pnpm typecheck` e `pnpm build` limpos (renderer + processo principal do Electron).
- ✅ Desktop empacotado com electron-builder (instalador NSIS + portable).
- ✅ Android: APK debug gerado e instalado em Galaxy M23 (Android 14); validados
  notificação de teste, disparo em segundo plano, disparo com o processo encerrado,
  toque na notificação e 60 alarmes agendados cobrindo 6 dias.
- ✅ Agendamento ancorado no primeiro copo do dia, com aviso "bora começar?" antes dele.
- ⏳ iOS: projeto pode ser gerado, mas o build exige macOS + Xcode.

## Como funciona o agendamento

Os horários não vêm de uma janela fixa: eles seguem a **sua rotina**.

1. O **primeiro copo que você registra no dia** é o horário zero. Os lembretes
   seguem a cada intervalo configurado (padrão: 60 min), até a meia-noite.
   No dia seguinte, a contagem aguarda o primeiro copo registrado ou o horário
   previsto para começar. Ingestões depois da meia-noite pertencem ao novo dia.
2. Antes do primeiro copo, o app usa a **mediana dos primeiros copos dos últimos
   7 dias** (fallback: o horário previsto, padrão 10:00) e envia **um único aviso
   "bora começar?"**. Assim os dias futuros seguem cobertos mesmo sem abrir o app.
3. O intervalo determina os horários disponíveis até a meia-noite. O primeiro
   copo ocupa o horário zero; os avisos seguintes mantêm o intervalo escolhido.
4. Tudo é recalculado ao registrar um copo, salvar configurações, bater a meta,
   virar o dia e ao voltar ao app.
5. O app agenda **hoje + os próximos dias** (até 60 notificações pendentes,
   ~6 dias com os padrões), então os lembretes continuam chegando mesmo que o app
   fique fechado por vários dias.

### Padrões

| Ajuste | Padrão |
|---|---|
| Meta diária | 2000 ml |
| Tamanho do copo | 200 ml |
| Intervalo | 60 min |
| Primeiro copo previsto | 10:00 |
| Não perturbar após | 22:00 |
| Som | ligado no desktop, **desligado no celular** (só notificação + vibração) |

## Requisitos

- Node.js 26+
- pnpm 12+
- Para Android: JDK 21 e Android SDK. O script de build procura em `JAVA_HOME`,
  Android Studio (`...\Android Studio\jbr`) e `%LOCALAPPDATA%\Android\Sdk`; também
  aceita `C:\Android\jdk21` e `ANDROID_HOME`/`ANDROID_SDK_ROOT`.

## Instalação

```powershell
pnpm install
pnpm generate:assets   # ícone do app (PNG/ICO) — opcional, já versionado
```

## Desenvolvimento

```powershell
# Navegador (fallback de notificações via Web API)
pnpm dev

# Desktop com Electron + HMR
pnpm desktop:dev
```

## Testes e verificação

```powershell
pnpm test        # Vitest: scheduler, métricas, validação, banco
pnpm typecheck   # TypeScript strict
pnpm build       # renderer + processo principal do Electron
```

## Desktop (Windows)

```powershell
pnpm desktop:build   # instalador NSIS + portable em release/
pnpm desktop:pack    # apenas pasta unpacked (debug)
```

O app fecha para a bandeja (tray) em vez de encerrar. Use **Sair** no menu do tray para
finalizar de verdade. Em Ajustes há a opção **Iniciar com o sistema**.

## Android

```powershell
pnpm mobile:add:android     # uma vez: cria android/ e gera WAV + ícones
pnpm alarm:wav              # regera alarm.wav e silent.wav em android/app/src/main/res/raw/
pnpm android:assets         # regera ícones/splash do Android
pnpm mobile:build:android   # build + cap sync + APK debug
```

O APK é gerado em `android/app/build/outputs/apk/debug/app-debug.apk`.
No Android 13+, conceda a permissão de notificações na primeira abertura.
No Android 14+, o app declara `USE_EXACT_ALARM`; se o sistema negar alarmes exatos,
use **Ajustes → Permitir horários exatos**.

No celular o padrão é **silêncio absoluto**: notificação + vibração, sem som. Se você
ligar o som, ele é um bipe curto de notificação (canal `hidrate-sound`, `alarm.wav`),
nunca um despertador — sem loop e sem furar o Não Perturbe. Desligado, usa o canal
`hidrate-silent` (`silent.wav`).

O agendamento cobre **hoje + os próximos dias** (até 60 notificações pendentes,
~6 dias com a configuração padrão). Os lembretes continuam chegando mesmo que o
app não seja aberto por vários dias, e o toque na notificação abre o dashboard.
Quando você registra o primeiro copo, o app cancela o "bora começar?" e reagenda
os avisos a partir do horário real.

Se o Gradle falhar com `CorruptedCacheException` ou `Unexpected lock protocol in lock file`
(comum após desligamento abrupto), limpe as caches regeneráveis e tente de novo:

```powershell
android\gradlew.bat --stop
Remove-Item -Recurse -Force "$env:USERPROFILE\.gradle\caches\9.8.2"
Remove-Item -Recurse -Force .\android\.gradle
pnpm mobile:build:android
```

## iOS

O projeto iOS pode ser gerado com `pnpm mobile:add:ios`, mas **o build exige macOS + Xcode**.
No iOS usamos o som padrão do sistema quando o som customizado não estiver disponível.

## Estrutura

```
electron/          main, preload, tray, IPC
src/
  components/      Nav, ProgressRing, GlassButton, DailyChart, ...
  pages/           Dashboard, Historico, Configuracoes
  hooks/           useWaterStore, useReminders
  lib/
    db/            contrato + adapters sql.js + persistência
    notifications/ porta + adapters Electron/Capacitor/Web
    scheduler.ts   regras de agendamento
    metrics.ts     totais, streak, médias
scripts/           geração de WAV, ícone e build Android
docs/              PLAN.md, SPECS.md
```

## Dados

O banco `water.sqlite` fica em `userData` no Electron e em `Directory.Data` no celular.
As escritas usam arquivo temporário + rename para evitar corrupção. Nenhum dado sai do
dispositivo.
