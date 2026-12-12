import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'bun:test';
import { type INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ClsService } from 'nestjs-cls';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { AuthGuard } from '@common/guards/auth.guard';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { ENCRYPTION_PORT } from '@modules/encryption/encryption.tokens';
import { createMockPinoLogger } from '@/test/test-mocks';
import { SubmitSuggestionUseCase } from '../../application/submit-suggestion.use-case';
import {
  FakeErrorReporter,
  FakeLinearIssue,
  InMemorySuggestionRepository,
} from '../../application/suggestion-test-fakes';
import { CLOCK } from '../../domain/ports/clock.port';
import { ERROR_REPORTER } from '../../domain/ports/error-reporter.port';
import { LINEAR_ISSUE_PORT } from '../../domain/ports/linear-issue.port';
import { SUGGESTION_REPOSITORY } from '../../domain/ports/suggestion-repository.port';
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

beforeAll(async () => {
  repository = new InMemorySuggestionRepository(now);
  const moduleRef = await Test.createTestingModule({
    controllers: [SuggestionController],
    providers: [
      SubmitSuggestionUseCase,
      AuthGuard,
      { provide: SUGGESTION_REPOSITORY, useValue: repository },
      {
        provide: LINEAR_ISSUE_PORT,
        useValue: new FakeLinearIssue(async () => null),
      },
      { provide: ERROR_REPORTER, useValue: new FakeErrorReporter() },
      { provide: CLOCK, useValue: now },
      {
        provide: `INFO_LOGGER:${SubmitSuggestionUseCase.name}`,
        useValue: createMockPinoLogger(),
      },
      { provide: SupabaseService, useValue: supabaseServiceStub },
      {
        provide: `INFO_LOGGER:${AuthGuard.name}`,
        useValue: createMockPinoLogger(),
      },
      { provide: ClsService, useValue: { set: () => {} } },
      { provide: ENCRYPTION_PORT, useValue: { ensureUserDEK: () => {} } },
    ],
  }).compile();

  app = moduleRef.createNestApplication();
  app.enableVersioning({ type: VersioningType.URI });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ZodValidationPipe());
  await app.init();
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
