import { Directory, Filesystem } from '@capacitor/filesystem';

import type { PersistenceAdapter } from '@/lib/db/contract';
import { decodeBase64, encodeBase64 } from '@/lib/platform/base64';

const DB_PATH = 'water.sqlite';

/** Mensagens/códigos típicos de "arquivo não existe" nas plataformas do Capacitor. */
const NOT_FOUND_PATTERNS = [
  'not found',
  'does not exist',
  "doesn't exist",
  'no such file',
  'unable to find',
  'file_not_found',
  'not_found',
  'filenotfound',
  'enoent',
];

function isNotFoundError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: unknown }).code;
  const haystack = `${typeof code === 'string' ? code : ''} ${error.message}`.toLowerCase();
  return NOT_FOUND_PATTERNS.some((pattern) => haystack.includes(pattern));
}

/**
 * Persistência no mobile (Capacitor): `water.sqlite` em `Directory.Data`
 * via @capacitor/filesystem, com bytes codificados em base64 puro
 * (sem prefixo data URL e sem `encoding`, para gravar binário).
 */
export class CapacitorPersistence implements PersistenceAdapter {
  readonly kind = 'capacitor' as const;

  async load(): Promise<Uint8Array | null> {
    try {
      const result = await Filesystem.readFile({
        path: DB_PATH,
        directory: Directory.Data,
      });
      if (result.data instanceof Blob) {
        return new Uint8Array(await result.data.arrayBuffer());
      }
      const base64 = result.data.trim();
      if (!base64) return null;
      return decodeBase64(base64);
    } catch (error) {
      if (isNotFoundError(error)) return null;
      throw error;
    }
  }

  async save(data: Uint8Array): Promise<void> {
    await Filesystem.writeFile({
      path: DB_PATH,
      directory: Directory.Data,
      data: encodeBase64(data),
      recursive: true,
    });
  }
}
