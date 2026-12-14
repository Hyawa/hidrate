#!/usr/bin/env node
// Gera os WAVs usados como som das notificações no Android.
// - alarm.wav: PCM 16-bit mono 44100 Hz, 3 beeps de ~180 ms em 880 Hz.
// - silent.wav: silêncio, para o canal "sem som" (o Android não permite
//   remover o som de um canal de notificação depois de criado).
//
// Uso: node scripts/generate-alarm-wav.mjs [caminho-de-saida]
// Padrão: android/app/src/main/res/raw/alarm.wav (+ silent.wav ao lado)
// Ver docs/SPECS.md §7.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const SAMPLE_RATE = 44100;
const CHANNELS = 1;
const BITS_PER_SAMPLE = 16;
const FREQUENCY_HZ = 880;
const BEEP_DURATION_S = 0.18;
const BEEP_STARTS_S = [0.08, 0.48, 0.88];
const TOTAL_DURATION_S = 1.2;
const FADE_S = 0.025;
const PEAK_AMPLITUDE = 0.7;

const outputPath = resolve(
  process.argv[2] ?? 'android/app/src/main/res/raw/alarm.wav',
);

/** Envelope com fade-in/out suave (smoothstep) para evitar cliques no início/fim do beep. */
function envelope(localTimeS) {
  if (localTimeS < 0 || localTimeS > BEEP_DURATION_S) return 0;
  const progress = Math.min(localTimeS / FADE_S, (BEEP_DURATION_S - localTimeS) / FADE_S, 1);
  return progress * progress * (3 - 2 * progress);
}

function sampleAt(timeS) {
  let value = 0;
  for (const start of BEEP_STARTS_S) {
    const env = envelope(timeS - start);
    if (env > 0) {
      value += Math.sin(2 * Math.PI * FREQUENCY_HZ * timeS) * env;
    }
  }
  return Math.max(-1, Math.min(1, value)) * PEAK_AMPLITUDE;
}

function buildWav(durationS, sampler) {
  const numSamples = Math.round(durationS * SAMPLE_RATE);
  const dataSize = numSamples * CHANNELS * (BITS_PER_SAMPLE / 8);
  const buffer = Buffer.alloc(44 + dataSize);

  // Header RIFF/WAVE (44 bytes)
  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16); // tamanho do subchunk fmt
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(CHANNELS, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * CHANNELS * (BITS_PER_SAMPLE / 8), 28); // byte rate
  buffer.writeUInt16LE(CHANNELS * (BITS_PER_SAMPLE / 8), 32); // block align
  buffer.writeUInt16LE(BITS_PER_SAMPLE, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i += 1) {
    const value = sampler(i / SAMPLE_RATE);
    const int16 = Math.round(value * 32767);
    buffer.writeInt16LE(int16, 44 + i * 2);
  }

  return buffer;
}

mkdirSync(dirname(outputPath), { recursive: true });
const wav = buildWav(TOTAL_DURATION_S, sampleAt);
writeFileSync(outputPath, wav);

// 100 ms de silêncio absoluto: canal de notificação sem som no Android.
const silentPath = join(dirname(outputPath), 'silent.wav');
const silentWav = buildWav(0.1, () => 0);
writeFileSync(silentPath, silentWav);

console.log(outputPath);
console.log(`${wav.length} bytes`);
console.log(silentPath);
console.log(`${silentWav.length} bytes`);
