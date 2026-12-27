import {
  accountChoices,
  isAccountOffered,
  type AccountListRequest,
  type AssetDirection,
  type SideAccount,
  type SupportedCurrency,
  type TransactionKind,
} from 'pulpe-shared';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import { accountIdForCreate } from './asset-link';

/** A side account with the name its section is titled with. */
export type NamedSideAccount = SideAccount & { name: string };

/**
 * Every account of the caller, archived ones included: a separated
 * account keeps its movements apart after it is archived. One query tells a
 * read which movements are on the budget side.
 */
export async function fetchSideAccounts(
  client: AuthenticatedSupabaseClient,
  userId: string,
): Promise<NamedSideAccount[]> {
  const { data, error } = await client
    .from('asset')
    .select('id, name, direction, archived_at, separated_from_budget, currency')
    .eq('user_id', userId);
  if (error) throw error;
  return data.map((row) => ({
    id: row.id,
    name: row.name,
    // The CHECK constraints on the table guarantee both values.
    direction: row.direction as AssetDirection,
    archivedAt: row.archived_at,
    separatedFromBudget: row.separated_from_budget,
    currency: row.currency as SupportedCurrency,
  }));
}

const refusal = (rule: string, context: Record<string, unknown>) =>
  new BusinessException(
    ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION,
    { rule },
    context,
  );

/** One read shared by the checks of a request, made only when one needs it. */
export function readOnce<T>(read: () => Promise<T>): () => Promise<T> {
  let result: Promise<T> | undefined;
  return () => (result ??= read());
}

/**
 * A « Compte » choice is checked only when it is set or changed: `undefined`,
 * `null` and the stored value pass without reading any account. The accounts
 * are read lazily for that reason.
 */
export async function assertAccountChoice(
  loadAccounts: () => Promise<readonly SideAccount[]>,
  requested: string | null | undefined,
  stored: string | null,
  context: Record<string, unknown>,
): Promise<void> {
  if (requested == null || requested === stored) return;
  const accounts = await loadAccounts();
  const offered = isAccountOffered(
    accounts,
    { list: 'account', selectedId: stored },
    requested,
  );
  if (!offered) {
    throw refusal('this account cannot be chosen', {
      ...context,
      accountId: requested,
    });
  }
}

/** A movement's nature, « Compte » and counterpart, as written or stored. */
export interface CounterpartChoice {
  kind: TransactionKind;
  accountId: string | null;
  assetId: string | null;
}

/**
 * The counterpart is checked only when the written triple (nature, « Compte »,
 * counterpart) differs from the stored one: an update rewrites `asset_id` on
 * every edit, and a choice the list no longer offers stays valid once stored.
 * A Revenu's origin is frozen once saved: when it is kept, its archive state is
 * ignored, but the « Compte » must still fit it.
 */
export async function assertCounterpartChoice(
  loadAccounts: () => Promise<readonly SideAccount[]>,
  after: CounterpartChoice,
  stored: CounterpartChoice | null,
  context: Record<string, unknown>,
): Promise<void> {
  if (
    after.assetId === null ||
    (stored !== null &&
      after.kind === stored.kind &&
      after.accountId === stored.accountId &&
      after.assetId === stored.assetId)
  ) {
    return;
  }
  const loaded = await loadAccounts();
  const originKept =
    stored?.kind === 'income' &&
    after.kind === 'income' &&
    after.assetId === stored.assetId;
  const accounts = originKept
    ? loaded.map((a) =>
        a.id === after.assetId ? { ...a, archivedAt: null } : a,
      )
    : loaded;
  const offered = isAccountOffered(
    accounts,
    { list: 'counterpart', kind: after.kind, accountId: after.accountId },
    after.assetId,
  );
  if (!offered) {
    throw refusal('this counterpart cannot be chosen', {
      ...context,
      assetId: after.assetId,
    });
  }
}

/**
 * Create path: checks the « Compte » that was sent, fills an absent one with the
 * default account, checks the counterpart against it, then returns the account
 * to write.
 */
export async function resolveAccountForCreate(
  loadAccounts: () => Promise<readonly SideAccount[]>,
  line: {
    kind: TransactionKind;
    accountId?: string | null;
    assetId?: string | null;
  },
  context: Record<string, unknown>,
  readDefault: () => Promise<string | null>,
): Promise<string | null> {
  await assertAccountChoice(loadAccounts, line.accountId, null, context);
  const accountId = await accountIdForCreate(
    line.accountId,
    line.assetId,
    readDefault,
  );
  await assertCounterpartChoice(
    loadAccounts,
    { kind: line.kind, accountId, assetId: line.assetId ?? null },
    null,
    context,
  );
  return accountId;
}

/** Create path of a template line, where an absent « Compte » stays absent. */
export async function assertAccountsForCreate(
  loadAccounts: () => Promise<readonly SideAccount[]>,
  line: Parameters<typeof resolveAccountForCreate>[1],
  context: Record<string, unknown>,
): Promise<void> {
  await resolveAccountForCreate(loadAccounts, line, context, async () => null);
}

/**
 * Update path: checks the « Compte » the patch sets, then the counterpart of the
 * line once patched.
 */
export async function assertAccountsForUpdate(
  loadAccounts: () => Promise<readonly SideAccount[]>,
  patch: Partial<CounterpartChoice>,
  stored: CounterpartChoice,
  context: Record<string, unknown>,
): Promise<void> {
  await assertAccountChoice(
    loadAccounts,
    patch.accountId,
    stored.accountId,
    context,
  );
  await assertCounterpartChoice(
    loadAccounts,
    {
      kind: patch.kind ?? stored.kind,
      accountId:
        patch.accountId === undefined ? stored.accountId : patch.accountId,
      assetId: patch.assetId === undefined ? stored.assetId : patch.assetId,
    },
    stored,
    context,
  );
}

/** The part of a stored or new account the comparison's balance lines read. */
export type FollowableAccount = Omit<SideAccount, 'id'> & {
  currency: SupportedCurrency;
  inPulpe: boolean;
};

/**
 * The comparison never follows an account its balance lines do not offer: a
 * separated or archived one (PUL-391 CA1). Checked only when the request
 * follows an account that was not followed, or moves it in the same patch;
 * any other request passes, as `assertAccountChoice` lets the stored value
 * pass. Its own currency is asked: the rule is about the side and the archive.
 */
export function assertFollowable(
  stored: FollowableAccount,
  patch: {
    inPulpe?: boolean;
    separatedFromBudget?: boolean;
    archived?: boolean;
  },
  context: Record<string, unknown>,
): void {
  if (patch.inPulpe !== true) return;
  if (
    stored.inPulpe &&
    patch.separatedFromBudget === undefined &&
    patch.archived === undefined
  ) {
    return;
  }
  const after = {
    id: '',
    ...stored,
    separatedFromBudget:
      patch.separatedFromBudget ?? stored.separatedFromBudget,
    archivedAt:
      patch.archived === undefined
        ? stored.archivedAt
        : patch.archived
          ? new Date().toISOString()
          : null,
  };
  const { own, owe } = accountChoices([after], {
    list: 'reconcile',
    currency: after.currency,
  });
  if (own.length + owe.length === 0) {
    throw refusal('a separated account cannot be followed', context);
  }
}

/** A transfer's « De » and « Vers », `null` for an account deleted since. */
export interface TransferAccounts {
  from: string | null;
  to: string | null;
}

/**
 * A transfer pairs two accounts the lists « De » and « Vers » offer (CA4 to
 * CA7). For a stored transfer only a changed account is checked: an unchanged
 * « De » passes as the stored choice even archived or re-sided, while a changed
 * « De » re-checks the whole pair, so no edit crosses the sides.
 */
export async function assertTransferAccounts(
  loadAccounts: () => Promise<readonly SideAccount[]>,
  { from, to, stored }: TransferAccounts & { stored: TransferAccounts | null },
  context: Record<string, unknown>,
): Promise<void> {
  const fromChanged = from !== stored?.from;
  if (!fromChanged && to === stored?.to) return;
  const accounts = await loadAccounts();
  const offered =
    from !== null &&
    to !== null &&
    isAccountOffered(
      accounts,
      { list: 'transferFrom', selectedId: fromChanged ? undefined : from },
      from,
    ) &&
    isAccountOffered(accounts, { list: 'transferTo', fromId: from }, to);
  if (!offered) {
    throw refusal('this transfer account cannot be chosen', {
      ...context,
      fromAssetId: from,
      toAssetId: to,
    });
  }
}

/** « Cet argent est sur un de tes comptes ? » on a new account (CA11, CA13). */
export async function assertFundingAccount(
  loadAccounts: () => Promise<readonly SideAccount[]>,
  request: Omit<
    Extract<AccountListRequest, { list: 'creationSource' }>,
    'list'
  > & { fundedFromAssetId?: string },
  context: Record<string, unknown>,
): Promise<void> {
  const { fundedFromAssetId, currency, direction, separatedFromBudget, value } =
    request;
  if (fundedFromAssetId === undefined) return;
  const offered = isAccountOffered(
    await loadAccounts(),
    { list: 'creationSource', currency, direction, separatedFromBudget, value },
    fundedFromAssetId,
  );
  if (!offered) {
    throw refusal('this funding account cannot be chosen', {
      ...context,
      fundedFromAssetId,
    });
  }
}

/**
 * « Son argent est sur » (PUL-391): a separated own account names a budget
 * account its list offers. Checked only when set or changed: `null`,
 * `undefined` and the stored value pass without reading any account. Shared by
 * the update and the creation (no `accountId` nor stored value there).
 */
export async function assertHoldingAccount(
  loadAccounts: () => Promise<readonly SideAccount[]>,
  request: Omit<
    Extract<AccountListRequest, { list: 'holdingAccount' }>,
    'list'
  > & {
    holdingAccountId: string | null | undefined;
    direction: AssetDirection;
    separatedFromBudget: boolean;
  },
  context: Record<string, unknown>,
): Promise<void> {
  const { holdingAccountId, direction, separatedFromBudget, ...list } = request;
  if (holdingAccountId == null || holdingAccountId === list.selectedId) return;
  const offered =
    direction === 'own' &&
    separatedFromBudget &&
    isAccountOffered(
      await loadAccounts(),
      { list: 'holdingAccount', ...list },
      holdingAccountId,
    );
  if (!offered) {
    throw refusal('this holding account cannot be chosen', {
      ...context,
      holdingAccountId,
    });
  }
}
