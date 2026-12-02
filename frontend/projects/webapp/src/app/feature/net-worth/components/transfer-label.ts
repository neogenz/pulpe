import type { AssetHistoryTransfer } from 'pulpe-shared';

/**
 * The catalog key naming a transfer line, from the label the server sends:
 * « Virement vers Revolut », « Virement d'Épargne », « Création de … ». The
 * server owns who is named and the French elision; the app only maps the kind.
 */
export function transferLabelKey({
  kind,
  name,
  nameStartsWithVowel,
}: AssetHistoryTransfer['label']): string {
  if (name === null) return `netWorth.transfer.label.${kind}Deleted`;
  const elided = nameStartsWithVowel && kind !== 'to' ? 'Elided' : '';
  return `netWorth.transfer.label.${kind}${elided}`;
}
