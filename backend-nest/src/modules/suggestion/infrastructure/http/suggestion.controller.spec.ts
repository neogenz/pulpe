import { getLoggerToken } from 'nestjs-pino';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'bun:test';
import { type INestApplication, VersioningType } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ClsService } from 'nestjs-cls';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { AuthGuard } from '@common/guards/auth.guard';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { ENCRYPTION_PORT } from '@modules/encryption/domain/ports/encryption.port';
import { createMockPinoLogger } from '@/test/test-mocks';
import { SubmitSuggestionUseCase } from '../../application/submit-suggestion.use-case';
import {
  FakeErrorReporter,
  FakeLinearIssue,
  InMemorySuggestionRepository,
} from '../../application/suggestion-test-fakes';
import { CLOCK } from '../../domain/ports/clock.port';
import { SupabaseSuggestionRepository } from '../persistence/supabase-suggestion.repository';
import { HttpLinearIssueAdapter } from '../linear/http-linear-issue.adapter';
import { HttpPostHogErrorReporterAdapter } from '../error-reporting/http-posthog-error-reporter.adapter';
import { SuggestionController } from './suggestion.controller';

const emailsByToken: Record<string, string> = {
  'user-token': 'lea@example.com',
  'demo-token': 'demo-3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c@pulpe.app',
};

const supabaseServiceStub = {
  createAuthenticatedClient: (accessToken: string) => ({
    auth: {
      getUser: async () => ({
        data: { user: { id: 'user-1', email: emailsByToken[accessToken] } },
        error: null,
      }),
    },
  }),
};

const now = () => new Date('2026-12-12T09:00:00Z');
let repository: InMemorySuggestionRepository;
let app: INestApplication;

const validBody = {
  category: 'question',
  message: '  Comment ça marche ?  ',
  platform: 'android',
  appVersion: '0.44.0',
  screen: 'settings',
};

const post = (body: unknown, token = 'user-token') =>
  request(app.getHttpServer())
    .post('/api/v1/suggestions')
    .set('Authorization', `Bearer ${token}`)
    .send(body as object);

async function createApp(
  suggestions: InMemorySuggestionRepository,
  withThrottler = false,
): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: withThrottler
      ? [ThrottlerModule.forRoot([{ name: 'default', ttl: 60000, limit: 200 }])]
      : [],
    controllers: [SuggestionController],
    providers: [
      ...(withThrottler
        ? [{ provide: APP_GUARD, useClass: ThrottlerGuard }]
        : []),
      SubmitSuggestionUseCase,
      AuthGuard,
      { provide: SupabaseSuggestionRepository, useValue: suggestions },
      {
        provide: HttpLinearIssueAdapter,
        useValue: new FakeLinearIssue(async () => null),
      },
      {
        provide: HttpPostHogErrorReporterAdapter,
        useValue: new FakeErrorReporter(),
      },
      { provide: CLOCK, useValue: now },
      {
        provide: getLoggerToken(SubmitSuggestionUseCase.name),
        useValue: createMockPinoLogger(),
      },
      { provide: SupabaseService, useValue: supabaseServiceStub },
      {
        provide: getLoggerToken(AuthGuard.name),
        useValue: createMockPinoLogger(),
      },
      { provide: ClsService, useValue: { set: () => {} } },
      { provide: ENCRYPTION_PORT, useValue: { ensureUserDEK: () => {} } },
    ],
  }).compile();

  const nestApp = moduleRef.createNestApplication();
  nestApp.enableVersioning({ type: VersioningType.URI });
  nestApp.setGlobalPrefix('api');
  nestApp.useGlobalPipes(new ZodValidationPipe());
  await nestApp.init();
  return nestApp;
}

beforeAll(async () => {
  repository = new InMemorySuggestionRepository(now);
  app = await createApp(repository);
});

beforeEach(() => {
  repository.rows.length = 0;
});

afterAll(async () => {
  await app?.close();
});

describe('POST /api/v1/suggestions', () => {
  it('responds 201 and stores the trimmed message without a client key', async () => {
    const response = await post(validBody);

    expect(response.status).toBe(201);
    expect(repository.rows).toEqual([
      {
        id: expect.any(String),
        userId: 'user-1',
        category: 'question',
        message: 'Comment ça marche ?',
        platform: 'android',
        appVersion: '0.44.0',
        screen: 'settings',
        createdAt: now(),
        linearIssueId: null,
      },
    ]);
  });

  it('accepts 2000 code points of emoji', async () => {
    const response = await post({ ...validBody, message: '😀'.repeat(2000) });

    expect(response.status).toBe(201);
  });

  it('responds 401 without a bearer token and stores nothing', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/suggestions')
      .send(validBody);

    expect(response.status).toBe(401);
    expect(repository.rows).toEqual([]);
  });

  it('responds 403 to a demo account and stores nothing', async () => {
    const response = await post(validBody, 'demo-token');

    expect(response.status).toBe(403);
    expect(repository.rows).toEqual([]);
  });

  it.each([
    ['a blank message', { message: '   ' }],
    ['2001 code points', { message: '😀'.repeat(2001) }],
    ['an unknown category', { category: 'bug' }],
    ['an unknown field', { email: 'lea@example.com' }],
  ])('responds 400 to %s', async (_, patch) => {
    const response = await post({ ...validBody, ...patch });

    expect(response.status).toBe(400);
    expect(repository.rows).toEqual([]);
  });
});

describe('POST /api/v1/suggestions in a burst', () => {
  it('caps a burst of parallel requests at ten per hour', async () => {
    const suggestions = new InMemorySuggestionRepository(now);
    // A slow count lets every request read "0 sent today" before any row
    // lands, which is what a real burst does to the daily limit.
    const countSince = suggestions.countSince.bind(suggestions);
    suggestions.countSince = async (userId, since) => {
      const sent = await countSince(userId, since);
      await new Promise((resolve) => setTimeout(resolve, 100));
      return sent;
    };
    const throttledApp = await createApp(suggestions, true);
    try {
      const statuses = await Promise.all(
        Array.from({ length: 11 }, () =>
          request(throttledApp.getHttpServer())
            .post('/api/v1/suggestions')
            .set('Authorization', 'Bearer user-token')
            .send(validBody)
            .then((response) => response.status),
        ),
      );

      expect(statuses.filter((status) => status === 201)).toHaveLength(10);
      expect(statuses.filter((status) => status === 429)).toHaveLength(1);
      expect(suggestions.rows).toHaveLength(10);
    } finally {
      await throttledApp.close();
    }
  });
});
