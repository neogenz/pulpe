import type {
  Asset,
  AssetHistory,
  AssetHistoryEntry,
  AssetHistoryTransfer,
  NetWorth,
} from 'pulpe-shared';

/** PUL-378 jeu d'essai: ids shared by the account-field specs. */
export const SAVINGS_CATEGORY_ID = '00000000-0000-4000-8000-0000000000c1';
export const DEBTS_CATEGORY_ID = '00000000-0000-4000-8000-0000000000c2';

export const buildAsset = (overrides: Partial<Asset>): Asset => ({
  id: '00000000-0000-4000-8000-000000000a01',
  categoryId: SAVINGS_CATEGORY_ID,
  name: 'Livret',
  currency: 'CHF',
  direction: 'own',
  inPulpe: false,
  separatedFromBudget: false,
  archivedAt: null,
  recordedValue: 10_000,
  latestValue: 10_000,
  latestRecordedAt: '2026-11-01T08:00:00.000Z',
  convertedValue: 10_000,
  suggestion: null,
  ...overrides,
});

export const COMPTE_COURANT = buildAsset({
  id: '00000000-0000-4000-8000-000000000b01',
  name: 'Compte courant',
  recordedValue: 5_000,
  latestValue: 5_000,
  convertedValue: 5_000,
});
export const REVOLUT = buildAsset({
  id: '00000000-0000-4000-8000-000000000b02',
  name: 'Revolut',
  recordedValue: 400,
  latestValue: 400,
  convertedValue: 400,
});
export const LIVRET = buildAsset({
  id: '00000000-0000-4000-8000-000000000b03',
});
export const LEASING = buildAsset({
  id: '00000000-0000-4000-8000-000000000b04',
  categoryId: DEBTS_CATEGORY_ID,
  name: 'Leasing',
  direction: 'owe',
  recordedValue: 8_000,
  latestValue: 8_000,
  convertedValue: 8_000,
});
export const OLD_ACCOUNT = buildAsset({
  id: '00000000-0000-4000-8000-000000000b05',
  name: 'Ancien compte',
  archivedAt: '2026-10-01T08:00:00.000Z',
});

/** PUL-389 jeu d'essai: accounts set apart from the budget. */
export const CHANTIER_DUPONT = buildAsset({
  id: '00000000-0000-4000-8000-000000000d01',
  name: 'Chantier Dupont',
  separatedFromBudget: true,
  recordedValue: 20_000,
  latestValue: 20_000,
  convertedValue: 20_000,
});
export const CARTE_PRO = buildAsset({
  id: '00000000-0000-4000-8000-000000000d02',
  categoryId: DEBTS_CATEGORY_ID,
  name: 'Carte pro',
  direction: 'owe',
  separatedFromBudget: true,
  recordedValue: 0,
  latestValue: 0,
  convertedValue: 0,
});
export const CHANTIER_LYON = buildAsset({
  id: '00000000-0000-4000-8000-000000000d03',
  name: 'Chantier Lyon',
  currency: 'EUR',
  separatedFromBudget: true,
  recordedValue: 1_000,
  latestValue: 1_000,
  convertedValue: 952.38,
});

/** PUL-388 jeu d'essai: Compte pro (5 000) carries Chantier Dupont (20 000) at the bank. */
export const COMPTE_PRO = buildAsset({
  id: '00000000-0000-4000-8000-000000000b06',
  name: 'Compte pro',
  recordedValue: 5_000,
  latestValue: 5_000,
  convertedValue: 5_000,
});
export const CHANTIER_PORTE = buildAsset({
  ...CHANTIER_DUPONT,
  holdingAccountId: COMPTE_PRO.id,
});

/** PUL-392 jeu d'essai: the accounts a Dépense can be paid into. */
export const CREDIT_AUTO = buildAsset({
  id: '00000000-0000-4000-8000-000000000e01',
  categoryId: DEBTS_CATEGORY_ID,
  name: 'Crédit auto',
  direction: 'owe',
  recordedValue: 12_000,
  latestValue: 12_000,
  convertedValue: 12_000,
});
export const COMPTE_COMMUN = buildAsset({
  id: '00000000-0000-4000-8000-000000000e02',
  name: 'Compte commun',
  separatedFromBudget: true,
  recordedValue: 4_000,
  latestValue: 4_000,
  convertedValue: 4_000,
});

/** PUL-393 jeu d'essai: the accounts of the transfer ticket (« maintenant » is 12 November 2026). */
export const REVOLUT_TRANSFER = buildAsset({
  ...REVOLUT,
  recordedValue: 200,
  latestValue: 200,
  convertedValue: 200,
  latestRecordedAt: '2026-11-11T08:00:00.000Z',
});
export const CHANTIER_MARTIN = buildAsset({
  id: '00000000-0000-4000-8000-000000000f01',
  name: 'Chantier Martin',
  separatedFromBudget: true,
  recordedValue: 3_000,
  latestValue: 3_000,
  convertedValue: 3_000,
  latestRecordedAt: '2026-11-12T08:30:00.000Z',
});
export const CHANTIER_LYON_TRANSFER = {
  ...CHANTIER_LYON,
  latestRecordedAt: '2026-11-05T08:00:00.000Z',
};
export const TRANSFER_ASSETS: Asset[] = [
  COMPTE_COURANT,
  REVOLUT_TRANSFER,
  CHANTIER_DUPONT,
  CHANTIER_MARTIN,
  CHANTIER_LYON_TRANSFER,
  CREDIT_AUTO,
  OLD_ACCOUNT,
];

/** The ticket's net worth: gross 15 400, debts 8 000, net 7 400. */
export const TICKET_ASSETS: Asset[] = [
  COMPTE_COURANT,
  REVOLUT,
  LIVRET,
  LEASING,
];

export const buildNetWorth = (
  assets: Asset[],
  totals: Partial<NetWorth['totals']> = {},
  categories: NetWorth['categories'] = [],
): NetWorth => ({
  totals: {
    baseCurrency: 'CHF',
    gross: 0,
    debts: 0,
    net: 0,
    incomplete: false,
    ...totals,
  },
  categories,
  assets,
  rates: {},
});

export const netWorthResponse = (
  assets: Asset[],
): { data: NetWorth; success: true } => ({
  success: true,
  data: buildNetWorth(assets, { gross: 15_400, debts: 8_000, net: 7_400 }, [
    { id: SAVINGS_CATEGORY_ID, name: 'Épargne', total: 15_400 },
    { id: DEBTS_CATEGORY_ID, name: 'Dettes', total: 8_000 },
  ]),
});

/** PUL-379 jeu d'essai: the Compte courant is worth 9 420 since its entry of 5 000 on 1 November. */
export const HISTORY_ACCOUNT = buildAsset({
  id: '00000000-0000-4000-8000-000000000c01',
  name: 'Compte courant',
  recordedValue: 5_000,
  latestValue: 9_420,
  convertedValue: 9_420,
  latestRecordedAt: '2026-11-01T09:00:00.000Z',
});

const historyId = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const snapshotEntry = (
  n: number,
  at: string,
  value: number,
): AssetHistoryEntry => ({ type: 'snapshot', id: historyId(n), at, value });

export const movementEntry = (
  n: number,
  at: string,
  name: string,
  effect: number | null,
  supersededAt: string | null = null,
): AssetHistoryEntry => ({
  type: 'movement',
  id: historyId(n),
  at,
  name,
  effect,
  supersededAt,
});

/** Newest first, as the server sends it. */
export const HISTORY_ENTRIES: AssetHistoryEntry[] = [
  movementEntry(6, '2026-11-10T09:00:00.000Z', 'Salaire', 6_000),
  movementEntry(5, '2026-11-05T09:00:00.000Z', 'Restaurant', -80),
  movementEntry(4, '2026-11-03T09:00:00.000Z', 'Loyer', -1_500),
  snapshotEntry(3, '2026-11-01T09:00:00.000Z', 5_000),
  movementEntry(
    2,
    '2026-10-28T09:00:00.000Z',
    'Assurance',
    -300,
    '2026-11-01T09:00:00.000Z',
  ),
  snapshotEntry(1, '2026-10-01T09:00:00.000Z', 4_800),
];

export const historyResponse = (
  history: Partial<AssetHistory> = {},
): { success: true; data: AssetHistory } => ({
  success: true,
  data: {
    asset: HISTORY_ACCOUNT,
    entries: HISTORY_ENTRIES,
    nextCursor: null,
    ...history,
  },
});

/** A history line of a transfer, as the server names it for the account whose history it is. */
export const transferEntry = (
  n: number,
  at: string,
  transfer: Pick<AssetHistoryTransfer, 'fromAssetId' | 'toAssetId'> &
    Partial<Pick<AssetHistoryTransfer, 'amount' | 'isCreation' | 'label'>>,
  effect: number | null = -600,
  supersededAt: string | null = null,
): AssetHistoryEntry => ({
  type: 'movement',
  id: historyId(n),
  at,
  name: 'Virement',
  effect,
  supersededAt,
  transfer: {
    id: historyId(n),
    amount: 600,
    transferredAt: at,
    isCreation: false,
    label: { kind: 'to', name: 'Revolut', nameStartsWithVowel: false },
    ...transfer,
  },
});
