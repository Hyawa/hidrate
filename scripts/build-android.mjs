// Build Android debug via Gradle, com JAVA_HOME/ANDROID_HOME corretos.
// Uso: node scripts/build-android.mjs
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const androidDir = join(projectRoot, 'android');

function firstExisting(candidates) {
  return candidates.find((candidate) => candidate && existsSync(candidate)) ?? null;
}

function findJdk() {
  return firstExisting([
    process.env.JAVA_HOME,
    'C:\\Android\\jdk21',
    'C:\\Program Files\\Android\\Android Studio\\jbr',
    'C:\\Program Files\\Eclipse Adoptium\\jdk-21.0.13.9-hotspot',
  ]);
}

function findAndroidSdk() {
  return firstExisting([
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    'C:\\Android',
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : null,
  ]);
}

const JAVA_HOME = findJdk();
const ANDROID_HOME = findAndroidSdk();
const ANDROID_SDK_ROOT = ANDROID_HOME;

if (!JAVA_HOME) {
  console.error(
    'JDK 21 não encontrado. Defina JAVA_HOME (ex.: C:\\Android\\jdk21) antes do build.',
  );
  process.exit(1);
}
if (!ANDROID_HOME) {
  console.error(
    'Android SDK não encontrado. Defina ANDROID_HOME (ex.: %LOCALAPPDATA%\\Android\\Sdk).',
  );
  process.exit(1);
}

const env = {
  ...process.env,
  JAVA_HOME,
  ANDROID_HOME,
  ANDROID_SDK_ROOT,
};

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!existsSync(androidDir)) {
  fail(
    [
      'Pasta "android/" não encontrada.',
      'Gere o projeto Android antes de compilar:',
      '  pnpm mobile:add:android',
    ].join('\n'),
  );
}

// Gera o WAV do alarme, se o script existir (outro worker o cria).
const wavScript = join(projectRoot, 'scripts', 'generate-alarm-wav.mjs');
if (existsSync(wavScript)) {
  const wavResult = spawnSync(process.execPath, [wavScript], {
    cwd: projectRoot,
    stdio: 'inherit',
    env,
  });
  if (wavResult.error) {
    fail(`Falha ao executar scripts/generate-alarm-wav.mjs: ${wavResult.error.message}`);
  }
  if (wavResult.status !== 0) {
    fail(
      `scripts/generate-alarm-wav.mjs saiu com código ${wavResult.status ?? 1}`,
    );
  }
}

const isWindows = process.platform === 'win32';
const gradleCommand = isWindows ? 'gradlew.bat' : './gradlew';
const gradlePath = isWindows
  ? join(androidDir, gradleCommand)
  : join(androidDir, 'gradlew');

if (!existsSync(gradlePath)) {
  fail(
    [
      `Gradle wrapper não encontrado em "${gradlePath}".`,
      'Confira se o projeto Android foi gerado com `pnpm mobile:add:android`.',
    ].join('\n'),
  );
}

const result = spawnSync(gradleCommand, ['assembleDebug'], {
  cwd: androidDir,
  stdio: 'inherit',
  env,
  // No Windows, .bat exige shell para spawn direto (Node >= 20).
  shell: isWindows,
});

if (result.error) {
  fail(`Falha ao executar Gradle: ${result.error.message}`);
}
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}
