/**
 * Helpers base64 seguros para bytes grandes (ex.: arquivo SQLite exportado).
 * O encode processa em chunks de 0x8000 bytes para não estourar a pilha de
 * chamadas com `String.fromCharCode(...bytes)` em arrays grandes.
 */
const CHUNK_SIZE = 0x8000;

export function encodeBase64(data: Uint8Array): string {
  let binary = '';
  for (let offset = 0; offset < data.length; offset += CHUNK_SIZE) {
    const chunk = data.subarray(offset, offset + CHUNK_SIZE);
    binary += String.fromCharCode.apply(null, Array.from(chunk));
  }
  return btoa(binary);
}

export function decodeBase64(base64: string): Uint8Array {
  // Tolera whitespace acidental e prefixo de data URL ("data:...;base64,").
  const commaIndex = base64.indexOf(',');
  const normalized = (commaIndex >= 0 ? base64.slice(commaIndex + 1) : base64).replace(
    /\s+/g,
    '',
  );
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
