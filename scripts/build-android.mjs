// Build Android debug via Gradle, com JAVA_HOME/ANDROID_HOME corretos.
// Uso: node scripts/build-android.mjs
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const androidDir = join(projectRoot, 'android');

const JAVA_HOME = process.env.JAVA_HOME || 'C:\\Android\\jdk21';
const ANDROID_HOME = process.env.ANDROID_HOME || 'C:\\Android';
const ANDROID_SDK_ROOT = process.env.ANDROID_SDK_ROOT || ANDROID_HOME;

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
