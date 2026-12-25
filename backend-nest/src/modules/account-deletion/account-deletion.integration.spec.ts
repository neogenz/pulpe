import { beforeAll, expect, it } from 'bun:test';
import { doubleOf } from '@/test/test-mocks';
import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { SupabaseModule } from '@modules/supabase/supabase.module';
import { AccountDeletionModule } from './account-deletion.module';
import { CleanupExpiredDeletionsUseCase } from './application/cleanup-expired-deletions.use-case';
import { HttpPostHogPersonDeletionAdapter } from './infrastructure/posthog/http-posthog-person-deletion.adapter';
import { HttpLinearIssueDeletionAdapter } from './infrastructure/linear/http-linear-issue-deletion.adapter';
import type { LinearIssueReference } from './domain/account-deletion.entity';
import { describeWithDatabase, ok } from '@/test/integration-harness';

const stubPostHogAdapter = doubleOf<HttpPostHogPersonDeletionAdapter>({
  deletePerson: async () => ({ ok: true, statusCode: 202 }),
});

const deletedLinearIssues: LinearIssueReference[] = [];
const stubLinearAdapter = doubleOf<HttpLinearIssueDeletionAdapter>({
  deleteIssues: async (issues) => {
    deletedLinearIssues.push(...issues);
    return { ok: true };
  },
});

const FOUR_DAYS_MS = 4 * 24 * 60 * 60 * 1000;

describeWithDatabase('AccountDeletionService Integration', (db) => {
  let useCase: CleanupExpiredDeletionsUseCase;
  let testUserId: string;
  let testTemplateId: string;
  let testBudgetId: string;
  let testTransactionId: string;
  let unconfirmedSuggestionId: string;

  beforeAll(async () => {
    process.env.SUPABASE_URL = db.env.apiUrl;
    process.env.SUPABASE_ANON_KEY = db.env.anonKey;
    process.env.SUPABASE_SERVICE_ROLE_KEY = db.env.serviceRoleKey;

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          envFilePath: '.env.local',
        }),
        LoggerModule.forRoot({
          pinoHttp: { level: 'silent' },
        }),
        SupabaseModule,
        AccountDeletionModule,
      ],
    })
      .overrideProvider(HttpPostHogPersonDeletionAdapter)
      .useValue(stubPostHogAdapter)
      .overrideProvider(HttpLinearIssueDeletionAdapter)
      .useValue(stubLinearAdapter)
      .compile();

    useCase = moduleRef.get<CleanupExpiredDeletionsUseCase>(
      CleanupExpiredDeletionsUseCase,
    );

    testTemplateId = crypto.randomUUID();
    testBudgetId = crypto.randomUUID();
    testTransactionId = crypto.randomUUID();
    unconfirmedSuggestionId = crypto.randomUUID();

    const scheduledDeletionAt = new Date(
      Date.now() - FOUR_DAYS_MS,
    ).toISOString();

    ({ id: testUserId } = await db.user({ scheduledDeletionAt }));

    await ok(
      db.admin.from('template').insert({
        id: testTemplateId,
        user_id: testUserId,
        name: 'Integration Test Template',
        is_default: false,
      }),
    );

    await ok(
      db.admin.from('monthly_budget').insert({
        id: testBudgetId,
        user_id: testUserId,
        template_id: testTemplateId,
        month: 1,
        year: 2026,
        description: 'Integration Test Budget',
      }),
    );

    await ok(
      db.admin.from('transaction').insert({
        id: testTransactionId,
        budget_id: testBudgetId,
        name: 'Integration Test Transaction',
        amount: null,
        kind: 'expense',
        transaction_date: '2026-01-15',
      }),
    );

    const suggestion = {
      user_id: testUserId,
      message: 'Integration test suggestion',
      platform: 'web',
      app_version: '1.0.0',
      screen: '/dashboard',
    };
    await ok(
      db.admin.from('user_suggestion').insert([
        {
          ...suggestion,
          id: crypto.randomUUID(),
          linear_issue_id: 'PUL-9999',
        },
        { ...suggestion, id: unconfirmedSuggestionId, linear_issue_id: null },
      ]),
    );
  });

  it('should delete user with expired grace period and cascade related data', async () => {
    const { data: userBefore } =
      await db.admin.auth.admin.getUserById(testUserId);
    expect(userBefore.user).not.toBeNull();

    const { data: templateBefore } = await db.admin
      .from('template')
      .select('id')
      .eq('id', testTemplateId)
      .single();
    expect(templateBefore).not.toBeNull();

    const { data: budgetBefore } = await db.admin
      .from('monthly_budget')
      .select('id')
      .eq('id', testBudgetId)
      .single();
    expect(budgetBefore).not.toBeNull();

    const { data: transactionBefore } = await db.admin
      .from('transaction')
      .select('id')
      .eq('id', testTransactionId)
      .single();
    expect(transactionBefore).not.toBeNull();

    await useCase.execute();

    // The local database is shared: other expired users may be deleted too.
    expect(deletedLinearIssues).toContainEqual({
      id: 'PUL-9999',
      isConfirmed: true,
    });
    expect(deletedLinearIssues).toContainEqual({
      id: unconfirmedSuggestionId,
      isConfirmed: false,
    });
    const { data: suggestionsAfter } = await db.admin
      .from('user_suggestion')
      .select('id')
      .eq('user_id', testUserId);
    expect(suggestionsAfter).toEqual([]);

    const { data: userAfter } =
      await db.admin.auth.admin.getUserById(testUserId);
    expect(userAfter.user).toBeNull();

    const { data: templateAfter } = await db.admin
      .from('template')
      .select('id')
      .eq('id', testTemplateId)
      .maybeSingle();
    expect(templateAfter).toBeNull();

    const { data: budgetAfter } = await db.admin
      .from('monthly_budget')
      .select('id')
      .eq('id', testBudgetId)
      .maybeSingle();
    expect(budgetAfter).toBeNull();

    const { data: transactionAfter } = await db.admin
      .from('transaction')
      .select('id')
      .eq('id', testTransactionId)
      .maybeSingle();
    expect(transactionAfter).toBeNull();
  });
});
