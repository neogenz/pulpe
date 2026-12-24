import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  setSystemTime,
} from 'bun:test';
import { doubleOf } from '@/test/test-mocks';
import { Buffer } from 'node:buffer';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { SupabaseAssetRepository } from '../infrastructure/persistence/supabase-asset.repository';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import type { Asset, MovementBudget } from '../domain/asset.entity';
import { GetAssetBudgetImpactUseCase } from './get-asset-budget-impact.use-case';

const user: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('client-key'),
};

const COURANT = 'courant';
const CHANTIER = 'chantier';

const asset = (id: string, overrides: Partial<Asset> = {}): Asset => ({
  id,
  categoryId: 'cat',
  name: id,
  currency: 'CHF',
  direction: 'own',
  inPulpe: true,
  archivedAt: null,
  separatedFromBudget: false,
  ...overrides,
});

const budgetOf = (month: number, year: number): MovementBudget => ({
  budgetId: `b-${year}-${month}`,
  month,
  year,
});

// Acompte Dupont and Bois in October, Carreleur in November.
const TICKET_MOVEMENTS = [
  budgetOf(10, 2026),
  budgetOf(10, 2026),
  budgetOf(11, 2026),
];

describe('GetAssetBudgetImpactUseCase', () => {
  let assets: Asset[];
  let movements: MovementBudget[];
  let repo: {
    findAll: ReturnType<typeof mock>;
    findMovementBudgets: ReturnType<typeof mock>;
  };
  let preview: { previewAvailable: ReturnType<typeof mock> };
  let useCase: GetAssetBudgetImpactUseCase;

  beforeEach(() => {
    // The 12 November 2026: the current budget is November.
    setSystemTime(new Date('2026-11-12T10:00:00+01:00'));
    assets = [asset(COURANT), asset(CHANTIER)];
    movements = TICKET_MOVEMENTS;
    repo = {
      findAll: mock(() => Promise.resolve(assets)),
      findMovementBudgets: mock(() => Promise.resolve(movements)),
    };
    preview = {
      previewAvailable: mock(() =>
        Promise.resolve({ before: 11000, after: 6000 }),
      ),
    };
    useCase = new GetAssetBudgetImpactUseCase(
      repo as unknown as SupabaseAssetRepository,
      doubleOf<RecalculateBudgetBalancesUseCase>(preview),
      { info: mock(() => {}) } as never,
    );
  });

  afterEach(() => setSystemTime());

  it('should announce 3 movements from October to November and 11 000 to 6 000 (CA1)', async () => {
    const result = await useCase.execute(CHANTIER, true, user);

    expect(result).toEqual({
      movementCount: 3,
      firstMonth: { month: 10, year: 2026 },
      lastMonth: { month: 11, year: 2026 },
      currentMonth: { month: 11, year: 2026 },
      available: { before: 11000, after: 6000 },
    });
  });

  it('should ask the preview for the current month, the touched budgets and the flipped side', async () => {
    await useCase.execute(CHANTIER, true, user);

    const input = preview.previewAvailable.mock.calls[0][0];
    expect(input).toMatchObject({
      userId: 'user-1',
      month: 11,
      year: 2026,
      budgetIds: ['b-2026-10', 'b-2026-11'],
    });
    expect(
      input.sideAccounts.map((a: Asset) => [a.id, a.separatedFromBudget]),
    ).toEqual([
      [COURANT, false],
      [CHANTIER, true],
    ]);
  });

  it('should announce the return of a separated account the same way (CA4, CA10)', async () => {
    assets = [asset(COURANT), asset(CHANTIER, { separatedFromBudget: true })];
    preview.previewAvailable = mock(() =>
      Promise.resolve({ before: 6000, after: 11000 }),
    );

    const result = await useCase.execute(CHANTIER, false, user);

    expect(result.available).toEqual({ before: 6000, after: 11000 });
    expect(
      preview.previewAvailable.mock.calls[0][0].sideAccounts[1]
        .separatedFromBudget,
    ).toBe(false);
  });

  it('should count nothing and ask no preview for an account without movement (CA8)', async () => {
    movements = [];

    const result = await useCase.execute(CHANTIER, true, user);

    expect(result).toEqual({
      movementCount: 0,
      firstMonth: null,
      lastMonth: null,
      currentMonth: { month: 11, year: 2026 },
      available: null,
    });
    expect(preview.previewAvailable).not.toHaveBeenCalled();
  });

  it('should count nothing when the requested setting is the stored one', async () => {
    const result = await useCase.execute(CHANTIER, false, user);

    expect(result.movementCount).toBe(0);
    expect(repo.findMovementBudgets).not.toHaveBeenCalled();
    expect(preview.previewAvailable).not.toHaveBeenCalled();
  });

  it('should name the earliest and the latest month whatever the read order', async () => {
    movements = [
      budgetOf(11, 2026),
      budgetOf(9, 2025),
      budgetOf(1, 2026),
      budgetOf(9, 2025),
    ];

    const result = await useCase.execute(CHANTIER, true, user);

    expect(result.movementCount).toBe(4);
    expect(result.firstMonth).toEqual({ month: 9, year: 2025 });
    expect(result.lastMonth).toEqual({ month: 11, year: 2026 });
  });

  it('should keep the counts when the current month has no budget', async () => {
    preview.previewAvailable = mock(() => Promise.resolve(null));

    const result = await useCase.execute(CHANTIER, true, user);

    expect(result.movementCount).toBe(3);
    expect(result.available).toBeNull();
  });

  it('should answer for an archived account', async () => {
    assets = [asset(CHANTIER, { archivedAt: '2026-11-01T00:00:00Z' })];

    const result = await useCase.execute(CHANTIER, true, user);

    expect(result.movementCount).toBe(3);
  });

  it('should fail with ASSET_NOT_FOUND for an unknown account', async () => {
    await expect(useCase.execute('other', true, user)).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.ASSET_NOT_FOUND.code,
    });
  });
});
