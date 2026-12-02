import type { AssetHistoryTransfer } from "pulpe-shared";

type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * « Virement vers Revolut », « Création d'Épargne »: the server names the
 * account and says if its name starts with a vowel; the elision itself is the
 * catalog's (`…Elided` reads the same as its plain key outside French).
 */
export function transferLabelText(
  t: Translate,
  { kind, name, nameStartsWithVowel }: AssetHistoryTransfer["label"],
): string {
  if (name === null) return t(`netWorth.transfer.label.${kind}Deleted`);
  const elides = nameStartsWithVowel && kind !== "to";
  return t(`netWorth.transfer.label.${elides ? `${kind}Elided` : kind}`, {
    name,
  });
}
