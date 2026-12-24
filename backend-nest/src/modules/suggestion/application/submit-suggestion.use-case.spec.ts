import { describe, expect, it, mock } from 'bun:test';
import type { InfoLogger } from '@common/logger';
import type { SuggestionCreate } from 'pulpe-shared';
import { BusinessException } from '@common/exceptions/business.exception';
import { createMockPinoLogger, doubleOf } from '@/test/test-mocks';
import type { HttpLinearIssueAdapter } from '../infrastructure/linear/http-linear-issue.adapter';
import type { SupabaseSuggestionRepository } from '../infrastructure/persistence/supabase-suggestion.repository';
import type { HttpPostHogErrorReporterAdapter } from '../infrastructure/error-reporting/http-posthog-error-reporter.adapter';
import { SubmitSuggestionUseCase } from './submit-suggestion.use-case';
import {
  FakeErrorReporter,
  FakeLinearIssue,
  InMemorySuggestionRepository,
  testUser,
} from './suggestion-test-fakes';

const suggestion: SuggestionCreate = {
  category: 'idea',
  message: 'Un export CSV',
  platform: 'web',
  appVersion: '1.15.0',
  screen: '/budget/2026-12',
};

function setup(linear = new FakeLinearIssue()) {
  let now = new Date('2026-12-12T09:00:00Z');
  const repository = new InMemorySuggestionRepository(() => now);
  const logger = { ...createMockPinoLogger(), warn: mock(() => {}) };
  const errorReporter = new FakeErrorReporter();
  const useCase = new SubmitSuggestionUseCase(
    doubleOf<SupabaseSuggestionRepository>(repository),
    doubleOf<HttpLinearIssueAdapter>(linear),
    doubleOf<HttpPostHogErrorReporterAdapter>(errorReporter),
    () => now,
    logger as unknown as InfoLogger,
  );
  const setNow = (iso: string) => {
    now = new Date(iso);
  };
  return { useCase, repository, logger, errorReporter, setNow };
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof BusinessException) return error.getStatus();
    throw error;
  }
  throw new Error('expected a BusinessException');
}

describe('SubmitSuggestionUseCase', () => {
  it('stores one row then opens the Linear issue and records its identifier', async () => {
    const linear = new FakeLinearIssue();
    const { useCase, repository, logger, errorReporter } = setup(linear);

    await useCase.execute(suggestion, testUser());

    expect(repository.rows).toHaveLength(1);
    const [row] = repository.rows;
    expect(row).toEqual({
      id: expect.any(String),
      userId: '7c0e5a52-1b7d-4d0b-9a55-5a2d0d6f9c01',
      category: 'idea',
      message: 'Un export CSV',
      platform: 'web',
      appVersion: '1.15.0',
      screen: '/budget/2026-12',
      createdAt: new Date('2026-12-12T09:00:00Z'),
      linearIssueId: 'PUL-500',
    });
    expect(linear.inputs).toEqual([
      {
        id: row.id,
        teamId: '0555f61b-9e68-4d5b-bc75-11b5b8a7c3d0',
        stateId: 'b13e9a95-abec-421d-967d-30bb5d7bc04b',
        labelIds: ['b34fc073-37c2-4602-b2f3-671816831b60'],
        title: 'Un export CSV',
        description: [
          'Un export CSV',
          '',
          '---',
          'Catégorie : Une idée',
          'E-mail : lea@example.com',
          'Plateforme : web',
          'Version : 1.15.0',
          'Écran : /budget/2026-12',
          `Message : ${row.id}`,
        ].join('\n'),
      },
    ]);
    expect(logger.warn).not.toHaveBeenCalled();
    expect(errorReporter.captured).toEqual([]);
  });

  it('labels a message without category « Non classé »', async () => {
    const linear = new FakeLinearIssue();
    const { useCase } = setup(linear);
    const { category: _category, ...uncategorized } = suggestion;

    await useCase.execute(uncategorized, testUser());

    expect(linear.inputs[0].labelIds).toEqual([
      'd3e1ca84-a992-424a-a51b-7ce4a19d5444',
    ]);
  });

  it('refuses a demo account with 403 before writing or calling Linear', async () => {
    const linear = new FakeLinearIssue();
    const { useCase, repository } = setup(linear);

    expect(
      await statusOf(
        useCase.execute(
          suggestion,
          testUser('demo-3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c@pulpe.app'),
        ),
      ),
    ).toBe(403);
    expect(repository.rows).toEqual([]);
    expect(linear.inputs).toEqual([]);
  });

  it('accepts five messages per Zurich day and refuses the sixth with 429', async () => {
    const linear = new FakeLinearIssue();
    const { useCase, repository, setNow } = setup(linear);

    for (let index = 0; index < 5; index++) {
      await useCase.execute(suggestion, testUser());
    }
    expect(await statusOf(useCase.execute(suggestion, testUser()))).toBe(429);
    expect(repository.rows).toHaveLength(5);
    expect(linear.inputs).toHaveLength(5);

    // 23:59 then 00:01 Zurich time (UTC+1 in December).
    setNow('2026-12-12T22:59:00Z');
    expect(await statusOf(useCase.execute(suggestion, testUser()))).toBe(429);
    setNow('2026-12-12T23:01:00Z');
    await useCase.execute(suggestion, testUser());
    expect(repository.rows).toHaveLength(6);
  });

  it('counts only the sender rows', async () => {
    const { useCase, repository } = setup();
    for (let index = 0; index < 5; index++) {
      await useCase.execute(suggestion, testUser());
    }

    await useCase.execute(suggestion, {
      ...testUser('other@example.com'),
      id: 'another-user',
    });

    expect(repository.rows).toHaveLength(6);
  });

  it.each([
    [
      'an error',
      () => Promise.reject(new Error('Linear issueCreate responded 500')),
    ],
    [
      'a timeout',
      () =>
        Promise.reject(
          new DOMException('The operation timed out.', 'TimeoutError'),
        ),
    ],
  ])(
    'keeps the row, logs and reports once when Linear answers %s',
    async (_, answer) => {
      const { useCase, repository, logger, errorReporter } = setup(
        new FakeLinearIssue(answer),
      );

      await useCase.execute(suggestion, testUser());

      expect(repository.rows).toHaveLength(1);
      const { id } = repository.rows[0];
      expect(repository.rows[0].linearIssueId).toBeNull();
      // Exact fields: never the message text nor the email.
      expect(logger.warn).toHaveBeenCalledTimes(1);
      expect(logger.warn).toHaveBeenCalledWith(
        {
          err: expect.any(Error),
          operation: 'suggestion.linear_issue',
          suggestionId: id,
        },
        'Linear issue not created for suggestion',
      );
      expect(errorReporter.captured).toEqual([
        {
          error: expect.any(Error),
          context: { operation: 'suggestion.linear_issue', suggestionId: id },
        },
      ]);
    },
  );

  it('stores the row without ticket, error nor report when Linear is not configured', async () => {
    const { useCase, repository, logger, errorReporter } = setup(
      new FakeLinearIssue(async () => null),
    );

    await useCase.execute(suggestion, testUser());

    expect(repository.rows).toHaveLength(1);
    expect(repository.rows[0].linearIssueId).toBeNull();
    expect(logger.warn).not.toHaveBeenCalled();
    expect(errorReporter.captured).toEqual([]);
  });

  it('logs the ticket number when it cannot be saved on the row', async () => {
    const { useCase, repository, logger, errorReporter } = setup();
    repository.setLinearIssueId = () =>
      Promise.reject(new Error('update failed'));

    await useCase.execute(suggestion, testUser());

    const { id } = repository.rows[0];
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      {
        err: expect.any(Error),
        operation: 'suggestion.linear_issue_id',
        suggestionId: id,
        linearIssueId: 'PUL-500',
      },
      'Linear issue number not saved on suggestion',
    );
    expect(errorReporter.captured).toEqual([
      {
        error: expect.any(Error),
        context: { operation: 'suggestion.linear_issue_id', suggestionId: id },
      },
    ]);
  });

  it('answers without waiting for the error report', async () => {
    const { useCase, repository, errorReporter } = setup(
      new FakeLinearIssue(() => Promise.reject(new Error('Linear down'))),
    );
    errorReporter.captureException = () => new Promise<void>(() => {});

    await useCase.execute(suggestion, testUser());

    expect(repository.rows).toHaveLength(1);
  });
});
