const DIACRITICS_RE = /[\u0300-\u036f]/g;

export function normalizeText(text: string): string {
  return text.normalize('NFD').replace(DIACRITICS_RE, '').toLowerCase();
}
