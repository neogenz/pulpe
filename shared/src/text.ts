/**
 * Case- and accent-insensitive: « epicerie » finds « Épicerie », « strasse »
 * « Straße ». Only the Latin combining accents go, so « ^ », a Devanagari
 * vowel sign or a Japanese voicing mark still has to be in the name.
 */
export function foldForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/ß/g, 'ss');
}
