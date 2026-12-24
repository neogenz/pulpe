import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { doubleOf } from '@/test/test-mocks';
import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { LoggerModule } from 'nestjs-pino';
import { SupabaseModule } from '@modules/supabase/supabase.module';
import { AccountDeletionModule } from './account-deletion.module';
import { CleanupExpiredDeletionsUseCase } from './application/cleanup-expired-deletions.use-case';
import { HttpPostHogPersonDeletionAdapter } from './infrastructure/posthog/http-posthog-person-deletion.adapter';
import { HttpLinearIssueDeletionAdapter } from './infrastructure/linear/http-linear-issue-deletion.adapter';
import type { LinearIssueReference } from './domain/account-deletion.entity';
import type { Database } from '../../types/database.types';
import {
  ensureSupabaseAvailable,
  IS_DEDICATED_INTEGRATION_RUN,
} from '@/test/local-supabase';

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

describe('AccountDeletionService Integration', () => {
  let hasSupabase = false;
  let useCase: CleanupExpiredDeletionsUseCase;
  let adminClient: SupabaseClient<Database>;
  let testUserId: string;
  let testTemplateId: string;
  let testBudgetId: string;
  let testTransactionId: string;
  let unconfirmedSuggestionId: string;

  beforeAll(async () => {
    const env = await ensureSupabaseAvailable().catch((error) => {
      if (IS_DEDICATED_INTEGRATION_RUN) throw error;
      return null;
    });
    if (!env) return;

    process.env.SUPABASE_URL = env.apiUrl;
    process.env.SUPABASE_ANON_KEY = env.anonKey;
    process.env.SUPABASE_SERVICE_ROLE_KEY = env.serviceRoleKey;
    adminClient = createClient<Database>(env.apiUrl, env.serviceRoleKey);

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

    testUserId = `test-${crypto.randomUUID()}`;
    testTemplateId = crypto.randomUUID();
    testBudgetId = crypto.randomUUID();
    testTransactionId = crypto.randomUUID();
    unconfirmedSuggestionId = crypto.randomUUID();

    const scheduledDeletionAt = new Date(
      Date.now() - FOUR_DAYS_MS,
    ).toISOString();

    const { error: createUserError } = await adminClient.auth.admin.createUser({
      email: `integration-test-${testUserId}@test.local`,
      password: 'test-password-123',
      email_confirm: true,
      app_metadata: {
        scheduledDeletionAt,
      },
    });

    if (createUserError) {
      throw new Error(`Failed to create test user: ${createUserError.message}`);
    }

    const { data: userData } = await adminClient.auth.admin.listUsers();
    const createdUser = userData.users.find(
      (u) => u.email === `integration-test-${testUserId}@test.local`,
    );

    if (!createdUser) {
      throw new Error('Could not find created test user');
    }

    testUserId = createdUser.id;

    const { error: templateError } = await adminClient.from('template').insert({
      id: testTemplateId,
      user_id: testUserId,
      name: 'Integration Test Template',
      is_default: false,
    });

    if (templateError) {
      throw new Error(
        `Failed to create test template: ${templateError.message}`,
      );
    }

    const { error: budgetError } = await adminClient
      .from('monthly_budget')
      .insert({
        id: testBudgetId,
        user_id: testUserId,
        template_id: testTemplateId,
        month: 1,
        year: 2026,
        description: 'Integration Test Budget',
      });

    if (budgetError) {
      throw new Error(`Failed to create test budget: ${budgetError.message}`);
    }

    const { error: transactionError } = await adminClient
      .from('transaction')
      .insert({
        id: testTransactionId,
        budget_id: testBudgetId,
        name: 'Integration Test Transaction',
        amount: null,
        kind: 'expense',
        transaction_date: '2026-01-15',
      });

    if (transactionError) {
      throw new Error(
        `Failed to create test transaction: ${transactionError.message}`,
      );
    }

    const suggestion = {
      user_id: testUserId,
      message: 'Integration test suggestion',
      platform: 'web',
      app_version: '1.0.0',
      screen: '/dashboard',
    };
    const { error: suggestionError } = await adminClient
      .from('user_suggestion')
      .insert([
        {
          ...suggestion,
          id: crypto.randomUUID(),
          linear_issue_id: 'PUL-9999',
        },
        { ...suggestion, id: unconfirmedSuggestionId, linear_issue_id: null },
      ]);

    if (suggestionError) {
      throw new Error(
        `Failed to create test suggestion: ${suggestionError.message}`,
      );
    }

    hasSupabase = true;
  });

  afterAll(async () => {
    if (!hasSupabase) return;
    try {
      await adminClient.auth.admin.deleteUser(testUserId);
    } catch {
      // User might already be deleted by the test
    }
  });

  it('should delete user with expired grace period and cascade related data', async () => {
    if (!hasSupabase) return;
    const { data: userBefore } =
      await adminClient.auth.admin.getUserById(testUserId);
    expect(userBefore.user).not.toBeNull();

    const { data: templateBefore } = await adminClient
      .from('template')
      .select('id')
      .eq('id', testTemplateId)
      .single();
    expect(templateBefore).not.toBeNull();

    const { data: budgetBefore } = await adminClient
      .from('monthly_budget')
      .select('id')
      .eq('id', testBudgetId)
      .single();
    expect(budgetBefore).not.toBeNull();

    const { data: transactionBefore } = await adminClient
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
    const { data: suggestionsAfter } = await adminClient
      .from('user_suggestion')
      .select('id')
      .eq('user_id', testUserId);
    expect(suggestionsAfter).toEqual([]);

    const { data: userAfter } =
      await adminClient.auth.admin.getUserById(testUserId);
    expect(userAfter.user).toBeNull();

    const { data: templateAfter } = await adminClient
      .from('template')
      .select('id')
      .eq('id', testTemplateId)
      .maybeSingle();
    expect(templateAfter).toBeNull();

    const { data: budgetAfter } = await adminClient
      .from('monthly_budget')
      .select('id')
      .eq('id', testBudgetId)
      .maybeSingle();
    expect(budgetAfter).toBeNull();

    const { data: transactionAfter } = await adminClient
      .from('transaction')
      .select('id')
      .eq('id', testTransactionId)
      .maybeSingle();
    expect(transactionAfter).toBeNull();
  });
});
