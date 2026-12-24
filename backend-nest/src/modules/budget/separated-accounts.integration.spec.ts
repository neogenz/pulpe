/**
 * PUL-389 (epic PUL-388) server reads and writes against local Supabase, on
 * the ticket's data set: « Compte courant » (default), « Chantier Dupont »
 * separated, a November and an October budget. Amounts stay opaque (`enc:N`).
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import type { FindAllTagsUseCase } from '@modules/tag/application/find-all-tags.use-case';
import { POSTGREST_PAGE_SIZE } from '@common/utils/postgrest-pagination';
import { doubleOf } from '@/test/test-mocks';
import { Buffer } from 'node:buffer';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { BudgetFormulas } from 'pulpe-shared';
import {
  ensureSupabaseAvailable,
  IS_DEDICATED_INTEGRATION_RUN,
  type SupabaseEnv,
} from '@/test/local-supabase';
import type { Database } from '@/types/database.types';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { InfoLogger } from '@common/logger';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type {
  AuthenticatedSupabaseClient,
  SupabaseService,
} from '@modules/supabase/supabase.service';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import { SupabaseAssetRepository } from '@modules/asset/infrastructure/persistence/supabase-asset.repository';
import { SupabaseTagRepository } from '@modules/tag/infrastructure/persistence/supabase-tag.repository';
import { UpdateUserSettingsUseCase } from '@modules/user/application/update-user-settings.use-case';
import { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import { SupabaseTransactionImportRepository } from '@modules/transaction-import/infrastructure/persistence/supabase-transaction-import.repository';
import { SupabaseBudgetTemplateRepository } from '@modules/budget-template/infrastructure/persistence/supabase-budget-template.repository';
import { FindTemplateLinesUseCase } from '@modules/budget-template/application/find-template-lines.use-case';
import { SupabaseBudgetRepository } from './infrastructure/persistence/supabase-budget.repository';
import { ExportAllBudgetsUseCase } from './application/export-all-budgets.use-case';
import { RecalculateBudgetBalancesUseCase } from './application/recalculate-budget-balances.use-case';
import { SupabaseBudgetLineRepository } from '@modules/budget-line/infrastructure/persistence/supabase-budget-line.repository';
import { SupabaseBudgetLineSpreadReader } from '@modules/budget-line/infrastructure/persistence/supabase-budget-line-spread.reader';
import { SupabaseTransactionRepository } from '@modules/transaction/infrastructure/persistence/supabase-transaction.repository';
import { SearchTransactionsUseCase } from '@modules/transaction/application/search-transactions.use-case';
import { SearchMovementsTool } from '@modules/mcp/infrastructure/tools/read/search-movements.tool';
import { separatedSections } from './domain/separated-sections';
import { isClosedMonth } from './domain/drift-history';

const PASSWORD = 'test-password-123';
const encryption = {
  getDekFor: async () => Buffer.alloc(32),
  ensureUserDEK: async () => Buffer.alloc(32),
  encryptAmount: (amount: number) => `enc:${amount}`,
  decryptAmount: (ciphertext: string) => Number(ciphertext.slice(4)),
  tryDecryptAmount: (ciphertext: string | null) =>
    ciphertext ? Number(ciphertext.slice(4)) : 0,
  decryptRowAmountFields: <T extends Record<string, unknown>>(row: T) => ({
    ...row,
    amount: Number(String(row.amount).slice(4)),
    original_amount: null,
  }),
} as unknown as EncryptionPort;
const logger = {
  info: () => {},
  debug: () => {},
  warn: () => {},
  trace: () => {},
} as unknown as InfoLogger;

let env: SupabaseEnv | null = null;
let admin: SupabaseClient<Database>;
let client: SupabaseClient<Database>;
let userId: string;
const ids = {
  category: crypto.randomUUID(),
  template: crypto.randomUUID(),
  courant: crypto.randomUUID(),
  chantier: crypto.randomUUID(),
  ancien: crypto.randomUUID(),
  october: crypto.randomUUID(),
  november: crypto.randomUUID(),
  salaire: crypto.randomUUID(),
  carreleur: crypto.randomUUID(),
  bois: crypto.randomUUID(),
  salaireOctober: crypto.randomUUID(),
  menuisier: crypto.randomUUID(),
  acompte: crypto.randomUUID(),
  reelCarreleur: crypto.randomUUID(),
  tag: crypto.randomUUID(),
};

function authUser(): AuthenticatedUser {
  return {
    id: userId,
    email: 'separated@test.local',
    accessToken: 'token',
    clientKey: Buffer.alloc(32),
  } as AuthenticatedUser;
}

function provider(): AuthenticatedSupabaseProvider {
  return {
    get client() {
      return client as unknown as AuthenticatedSupabaseClient;
    },
    get user() {
      return authUser();
    },
  } as AuthenticatedSupabaseProvider;
}

async function ok(result: PromiseLike<{ error: unknown }>): Promise<void> {
  const { error } = await result;
  if (error) throw error;
}

async function seed(): Promise<void> {
  const base = {
    user_id: userId,
    category_id: ids.category,
    currency: 'CHF',
    in_pulpe: false,
  };
  await ok(
    admin
      .from('asset_category')
      .insert({ id: ids.category, user_id: userId, name: 'Comptes' }),
  );
  await ok(
    admin.from('asset').insert([
      {
        ...base,
        id: ids.courant,
        name: 'Compte courant',
        direction: 'own',
        separated_from_budget: false,
        archived_at: null,
      },
      {
        ...base,
        id: ids.chantier,
        name: 'Chantier Dupont',
        direction: 'own',
        separated_from_budget: true,
        archived_at: null,
      },
      {
        ...base,
        id: ids.ancien,
        name: 'Ancien chantier',
        direction: 'own',
        separated_from_budget: true,
        archived_at: '2026-09-01T00:00:00Z',
      },
    ]),
  );
  await ok(
    admin.from('template').insert({
      id: ids.template,
      user_id: userId,
      name: 'Mois',
      is_default: false,
    }),
  );
  await ok(
    admin.from('template_line').insert([
      {
        template_id: ids.template,
        name: 'Loyer',
        amount: 'enc:1500',
        kind: 'expense',
        recurrence: 'fixed',
        account_id: ids.courant,
      },
      {
        template_id: ids.template,
        name: 'Assurance chantier',
        amount: 'enc:200',
        kind: 'expense',
        recurrence: 'fixed',
        account_id: ids.chantier,
      },
    ]),
  );
  await ok(
    admin.from('monthly_budget').insert([
      {
        id: ids.october,
        user_id: userId,
        template_id: ids.template,
        month: 10,
        year: 2026,
        description: '',
      },
      {
        id: ids.november,
        user_id: userId,
        template_id: ids.template,
        month: 11,
        year: 2026,
        description: '',
      },
    ]),
  );
  const line = { recurrence: 'one_off' as const, is_manually_adjusted: false };
  await ok(
    admin.from('budget_line').insert([
      {
        ...line,
        id: ids.salaire,
        budget_id: ids.november,
        name: 'Salaire',
        amount: 'enc:6000',
        kind: 'income',
        account_id: ids.courant,
      },
      {
        ...line,
        id: ids.carreleur,
        budget_id: ids.november,
        name: 'Carreleur',
        amount: 'enc:3000',
        kind: 'expense',
        account_id: ids.chantier,
      },
      {
        ...line,
        id: ids.salaireOctober,
        budget_id: ids.october,
        name: 'Salaire',
        amount: 'enc:6000',
        kind: 'income',
        account_id: ids.courant,
        checked_at: '2026-10-28T10:00:00Z',
      },
      {
        ...line,
        id: ids.bois,
        budget_id: ids.october,
        name: 'Bois',
        amount: 'enc:4000',
        kind: 'expense',
        account_id: ids.chantier,
      },
    ]),
  );
  await ok(
    admin.from('transaction').insert([
      {
        id: ids.menuisier,
        budget_id: ids.november,
        name: 'Menuisier',
        amount: 'enc:5000',
        kind: 'expense',
        transaction_date: '2026-11-10',
        account_id: ids.chantier,
        checked_at: '2026-11-10T10:00:00Z',
      },
      {
        id: ids.acompte,
        budget_id: ids.november,
        name: 'Acompte Dupont',
        amount: 'enc:10000',
        kind: 'income',
        transaction_date: '2026-11-10',
        account_id: ids.chantier,
        checked_at: '2026-11-10T10:00:00Z',
      },
      {
        id: ids.reelCarreleur,
        budget_id: ids.november,
        budget_line_id: ids.carreleur,
        name: 'Acompte carreleur',
        amount: 'enc:1000',
        kind: 'expense',
        transaction_date: '2026-11-11',
        checked_at: '2026-11-11T10:00:00Z',
      },
    ]),
  );
  await ok(
    admin
      .from('tag')
      .insert({ id: ids.tag, user_id: userId, name: 'Chantier' }),
  );
  await ok(
    admin
      .from('budget_line_tag')
      .insert({ budget_line_id: ids.bois, tag_id: ids.tag }),
  );
  await ok(
    admin
      .from('user_default_account')
      .insert({ user_id: userId, asset_id: ids.courant }),
  );
}

beforeAll(async () => {
  const resolved = await ensureSupabaseAvailable().catch((error) => {
    if (IS_DEDICATED_INTEGRATION_RUN) throw error;
    return null;
  });
  if (!resolved) return;
  env = resolved;
  admin = createClient<Database>(env.apiUrl, env.serviceRoleKey);
  const email = `separated-${crypto.randomUUID()}@test.local`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
  userId = data.user.id;
  client = createClient<Database>(env.apiUrl, env.anonKey);
  const { error: signInError } = await client.auth.signInWithPassword({
    email,
    password: PASSWORD,
  });
  if (signInError) throw new Error(`signIn: ${signInError.message}`);
  await seed();
});

afterAll(async () => {
  if (env) await admin.auth.admin.deleteUser(userId);
});

describe('separated accounts, server side (PUL-389)', () => {
  it('splits the details by side (CA11, CA12, CA14, CA32)', async () => {
    if (!env) return;
    const repo = new SupabaseBudgetRepository(provider(), encryption);

    const data = await repo.fetchBudgetData(ids.november);
    const { budgetLines, transactions, separatedAccounts } = separatedSections(
      data.budgetLines,
      data.transactions,
      data.accounts,
    );

    expect(budgetLines.map((l) => l.name)).toEqual(['Salaire']);
    expect(transactions).toEqual([]);
    expect(separatedAccounts.map((s) => s.accountName)).toEqual([
      'Chantier Dupont',
    ]);
    expect(separatedAccounts[0].budgetLines.map((l) => l.name)).toEqual([
      'Carreleur',
    ]);
    expect(separatedAccounts[0].transactions.map((t) => t.name).sort()).toEqual(
      ['Acompte Dupont', 'Acompte carreleur', 'Menuisier'],
    );
  });

  it('marks a free and an allocated separated movement in the assistant search and keeps them out of its count (CA20)', async () => {
    if (!env) return;
    const tool = new SearchMovementsTool(
      new SearchTransactionsUseCase(
        new SupabaseTransactionRepository(provider(), encryption, logger),
        logger,
      ),
      doubleOf<FindAllTagsUseCase>({ execute: async () => [] }),
      new SupabaseUserRepository(provider(), {} as SupabaseService, logger),
    );
    const textOf = async (query: string) =>
      (await tool.execute({ query }, authUser())).text;
    const accountOf = async (query: string) =>
      Object.fromEntries(
        (await textOf(query))
          .split('\n')
          .filter((row) => row.startsWith('- ['))
          .map((row) => [
            row.split(' · ')[2],
            row.split('Compte séparé : ')[1] ?? null,
          ]),
      );

    expect(await accountOf('Menuisier')).toEqual({
      Menuisier: 'Chantier Dupont',
    });
    expect(await accountOf('carreleur')).toEqual({
      'Acompte carreleur': 'Chantier Dupont',
      Carreleur: 'Chantier Dupont',
    });
    expect((await accountOf('Salaire')).Salaire).toBeNull();

    const text = await textOf('carreleur');
    expect(text.split('\n')[0]).toBe('Résultats pour « carreleur » (0)');
    expect(text).toContain('Compte séparé : Chantier Dupont');
  });

  it('ends the month on 6 000 whatever moved on the separated account (CA19)', async () => {
    if (!env) return;
    const repo = new SupabaseBudgetRepository(provider(), encryption);

    const movements = await repo.fetchMonthMovements({
      ids: [ids.october, ids.november],
    });

    expect([...movements.keys()].sort()).toEqual(
      [ids.october, ids.november].sort(),
    );
    const november = movements.get(ids.november);
    expect(november?.budgetLines).toMatchObject([
      { id: ids.salaire, kind: 'income', amount: 6000 },
    ]);
    expect(november?.transactions).toEqual([]);
  });

  it('counts every movement of a month past the row cap of an embedded table', async () => {
    if (!env) return;
    const april = crypto.randomUUID();
    await ok(
      admin.from('monthly_budget').insert({
        id: april,
        user_id: userId,
        template_id: ids.template,
        month: 4,
        year: 2027,
        description: '',
      }),
    );
    await ok(
      admin.from('transaction').insert(
        Array.from({ length: POSTGREST_PAGE_SIZE + 1 }, (_, i) => ({
          budget_id: april,
          name: `Café ${i}`,
          amount: 'enc:1',
          kind: 'expense' as const,
          transaction_date: '2027-04-10',
        })),
      ),
    );
    const repo = new SupabaseBudgetRepository(provider(), encryption);

    const movements = await repo.fetchMonthMovements({
      year: 2027,
      limit: 1,
      offset: 0,
    });

    expect([...movements.keys()]).toEqual([april]);
    expect(movements.get(april)?.transactions).toHaveLength(
      POSTGREST_PAGE_SIZE + 1,
    );
  });

  it('persists 6 000 as the November ending balance and hands it to December as rollover (CA19)', async () => {
    if (!env) return;
    const december = crypto.randomUUID();
    await ok(
      admin.from('monthly_budget').insert({
        id: december,
        user_id: userId,
        template_id: ids.template,
        month: 12,
        year: 2026,
        description: '',
      }),
    );
    const repo = new SupabaseBudgetRepository(provider(), encryption);
    const recalculation = new RecalculateBudgetBalancesUseCase(repo, logger);

    await recalculation.recalculate([ids.november]);
    const { data } = await admin
      .from('monthly_budget')
      .select('ending_balance')
      .eq('id', ids.november)
      .single();
    const { rollover, previousBudgetId } = BudgetFormulas.calculateRollover(
      await repo.fetchBudgets(),
      december,
    );

    expect(data?.ending_balance).toBe('enc:6000');
    expect(rollover).toBe(6000);
    expect(previousBudgetId).toBe(ids.november);
  });

  it('keeps every occurrence of a smoothed separated Expense on its side (CA22)', async () => {
    if (!env) return;
    const [january, february] = [crypto.randomUUID(), crypto.randomUUID()];
    await ok(
      admin.from('monthly_budget').insert(
        [january, february].map((id, index) => ({
          id,
          user_id: userId,
          template_id: ids.template,
          month: index + 1,
          year: 2027,
          description: '',
        })),
      ),
    );
    const providerStub = provider();
    const lines = new SupabaseBudgetLineRepository(
      providerStub,
      encryption,
      logger,
      new SupabaseBudgetLineSpreadReader(providerStub, encryption),
    );

    await lines.createSpread(
      crypto.randomUUID(),
      [january, february].map((budgetId) => ({
        budgetId,
        name: 'Menuisier lissé',
        amount: 2500,
        kind: 'expense' as const,
        recurrence: 'one_off' as const,
        accountId: ids.chantier,
        savingsGoalId: null,
        originalAmount: null,
        originalCurrency: null,
        targetCurrency: null,
        exchangeRate: null,
      })),
    );

    const budgets = new SupabaseBudgetRepository(provider(), encryption);
    for (const budgetId of [january, february]) {
      const data = await budgets.fetchBudgetData(budgetId);
      const split = separatedSections(
        data.budgetLines,
        data.transactions,
        data.accounts,
      );
      expect(split.budgetLines).toEqual([]);
      expect(split.separatedAccounts.map((s) => s.accountName)).toEqual([
        'Chantier Dupont',
      ]);
      expect(split.separatedAccounts[0].budgetLines.map((l) => l.name)).toEqual(
        ['Menuisier lissé'],
      );
    }
  });

  it('closes October although its separated prévision is unchecked, and drops it from the tag history (CA20)', async () => {
    if (!env) return;
    const repo = new SupabaseBudgetRepository(provider(), encryption);

    const movements = await repo.fetchMonthMovements({ ids: [ids.october] });
    const october = movements.get(ids.october);
    const tags = new SupabaseTagRepository(provider(), encryption);
    const contributions = await tags.findHistoryContributions(
      ids.tag,
      { month: 10, year: 2026 },
      { month: 10, year: 2026 },
    );

    expect(
      isClosedMonth(
        { month: 10, year: 2026, ...october! },
        1,
        new Date('2026-11-12T00:00:00Z'),
      ),
    ).toBe(true);
    expect(contributions).toEqual({ planned: [], actual: [] });
  });

  it('exports the separated movements apart, out of remaining (CA20, CA32)', async () => {
    if (!env) return;
    const useCase = new ExportAllBudgetsUseCase(
      new SupabaseBudgetRepository(provider(), encryption),
      logger,
    );

    const exported = await useCase.execute(authUser());

    const november = exported.find((b) => b.budget.id === ids.november)!;
    expect(november.remaining).toBe(6000 + november.rollover);
    expect(november.budgetLines.map((l) => l.name)).toEqual(['Salaire']);
    expect(november.separatedAccounts.map((s) => s.accountName)).toEqual([
      'Chantier Dupont',
    ]);
  });

  it('moves the template line of a separated account to its own section (CA21, CA32)', async () => {
    if (!env) return;
    const useCase = new FindTemplateLinesUseCase(
      new SupabaseBudgetTemplateRepository(
        provider(),
        encryption,
        logger as never,
      ),
      logger,
    );

    const result = await useCase.execute(ids.template, authUser());

    expect(result.lines.map((l) => l.name)).toEqual(['Loyer']);
    expect(
      result.separatedAccounts.map((s) => [
        s.accountName,
        s.lines.map((l) => l.name),
      ]),
    ).toEqual([['Chantier Dupont', ['Assurance chantier']]]);
  });

  it('proposes the separated prévision under its account in the import preview (CA12, CA23)', async () => {
    if (!env) return;
    const repo = new SupabaseTransactionImportRepository(
      provider(),
      encryption,
    );

    const lines = await repo.findAttachableLines(ids.november);

    expect(lines.map((l) => [l.name, l.separatedAccountName]).sort()).toEqual([
      ['Carreleur', 'Chantier Dupont'],
      ['Salaire', null],
    ]);
  });

  it('refuses a separated default account with 400 and keeps the setting (CA5)', async () => {
    if (!env) return;
    const users = new SupabaseUserRepository(
      provider(),
      {} as SupabaseService,
      logger,
    );

    const update = new UpdateUserSettingsUseCase(users, logger);

    await expect(
      update.execute({ defaultAccountId: ids.chantier }, authUser()),
    ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
    expect(await users.findDefaultAccountId()).toBe(ids.courant);
  });

  it('creates a separated account, then clears the default when the default is separated (CA3, CA6)', async () => {
    if (!env) return;
    const assets = new SupabaseAssetRepository(provider(), encryption, logger);

    const created = await assets.insertAsset({
      name: 'Revolut',
      categoryId: ids.category,
      currency: 'CHF',
      direction: 'own',
      inPulpe: false,
      separatedFromBudget: true,
      value: 1000,
    });
    const updated = await assets.update(ids.courant, {
      separatedFromBudget: true,
    });
    const users = new SupabaseUserRepository(
      provider(),
      {} as SupabaseService,
      logger,
    );

    expect(created.separatedFromBudget).toBe(true);
    expect(updated.separatedFromBudget).toBe(true);
    expect(await users.findDefaultAccountId()).toBeNull();
    const listed = await assets.findAll();
    expect(listed.find((a) => a.id === ids.chantier)?.separatedFromBudget).toBe(
      true,
    );
  });
});
