import { type ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { afterEach, describe, expect, it } from 'bun:test';
import { ZodValidationException } from 'nestjs-zod';
import { ZodError } from 'zod';
import { errorResponseSchema } from 'pulpe-shared';
import type { PinoLogger } from 'nestjs-pino';
import { GlobalExceptionFilter } from './global-exception.filter';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';

interface LogLine {
  level: 'error' | 'warn' | 'info';
  message: string;
  context: Record<string, any>;
}

const REQUEST = {
  headers: {
    'x-request-id': 'req-123',
    'user-agent': 'Test Browser',
    authorization: 'Bearer test-token',
  },
  method: 'POST',
  url: '/api/v1/budgets',
  body: { name: 'Test User' },
  ip: '192.168.1.100',
  connection: { remoteAddress: '198.51.100.1' },
  user: { id: 'request-user' },
};

/** What the client receives and what the logger writes for one exception. */
function handle(exception: unknown, request: Record<string, unknown> = {}) {
  const logs: LogLine[] = [];
  const log = (level: LogLine['level']) => (context: object, message: string) =>
    logs.push({ level, message, context });
  const logger = {
    error: log('error'),
    warn: log('warn'),
    info: log('info'),
  } as unknown as PinoLogger;

  const answer: { status?: number; body: Record<string, any> } = { body: {} };
  const response = {
    status: (status: number) => {
      answer.status = status;
      return response;
    },
    json: (body: Record<string, unknown>) => {
      answer.body = body;
    },
  };
  new GlobalExceptionFilter(logger).catch(exception, {
    switchToHttp: () => ({
      getRequest: () => ({ ...REQUEST, ...request }),
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost);

  expect(logs).toHaveLength(1);
  return { ...answer, log: logs[0] };
}

const withStack = <E extends Error>(error: E, frame: string): E => {
  error.stack = `${error.name}: ${error.message}\n    at ${frame}`;
  return error;
};

const failedQuery = (cause: unknown) =>
  new BusinessException(
    ERROR_DEFINITIONS.BUDGET_FETCH_FAILED,
    undefined,
    { operation: 'listBudgets' },
    { cause },
  );

const zodException = () =>
  new ZodValidationException(
    new ZodError([
      { code: 'custom', path: ['amount'], message: 'Must be positive' },
    ]),
  );

describe('GlobalExceptionFilter', () => {
  afterEach(() => {
    // Restore the value set by src/test/setup.ts: NODE_ENV has no boot default,
    // so leaving it unset breaks any app bootstrapped by later specs.
    process.env.NODE_ENV = 'test';
    delete process.env.DEBUG_HTTP_FULL;
    delete process.env.RAILWAY_ENVIRONMENT_NAME;
  });

  describe('Answer', () => {
    it('gives every error the same body, with the query string left out', () => {
      const { status, body } = handle(
        new BusinessException(
          ERROR_DEFINITIONS.BUDGET_NOT_FOUND,
          { id: 'budget-1' },
          { operation: 'findOne' },
        ),
        { method: 'GET', url: '/api/v1/budgets/budget-1?token=SECRET' },
      );

      expect(status).toBe(HttpStatus.NOT_FOUND);
      expect(body).toEqual({
        success: false,
        statusCode: 404,
        timestamp: expect.stringMatching(
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
        ),
        path: '/api/v1/budgets/budget-1',
        method: 'GET',
        message: "Budget with ID 'budget-1' not found",
        error: 'BusinessException',
        code: 'ERR_BUDGET_NOT_FOUND',
        context: { requestId: 'req-123', userId: 'request-user' },
        details: { id: 'budget-1' },
      });
      // The clients parse this shared contract; a non-string message makes
      // them drop the code.
      expect(errorResponseSchema.safeParse(body).success).toBe(true);
    });

    it('returns the issues of a refused request body', () => {
      const { status, body, log } = handle(zodException());

      expect(status).toBe(400);
      expect(body).toMatchObject({
        message: 'Request validation failed',
        error: 'ZodValidationException',
        code: 'ERR_ZOD_VALIDATION_FAILED',
        details: { issues: [{ message: 'Must be positive' }] },
      });
      expect(errorResponseSchema.safeParse(body).success).toBe(true);
      expect(JSON.stringify(log)).not.toContain('Must be positive');
    });

    it.each([
      ['a text', 'Not found', 'Not found', 'HttpException'],
      ['an object', { message: 'Refused' }, 'Refused', 'HttpException'],
      [
        'an object naming its error',
        { message: 'Refused', error: 'Bad Request' },
        'Refused',
        'Bad Request',
      ],
    ])('keeps the status of a Nest exception holding %s', (...row) => {
      const [, response, message, error] = row;
      const { status, body } = handle(new HttpException(response, 418));

      expect(status).toBe(418);
      expect(body).toMatchObject({ message, error, code: 'HTTP_418' });
    });

    it.each(['production', 'development'])(
      'never shows nor logs the message of an unexpected error in %s',
      (environment) => {
        process.env.NODE_ENV = environment;
        const secret = 'ENCRYPTION_MASTER_KEY must be 32 bytes';
        const { status, body, log } = handle(
          withStack(new Error(secret), 'boot (/srv/main.ts:1:2)'),
        );

        expect(status).toBe(500);
        expect(body).toMatchObject({
          message: 'Internal server error',
          error: 'Error',
          code: 'ERR_INTERNAL_SERVER',
        });
        expect(log.context.stackFrames).toEqual(['at boot (/srv/main.ts:1:2)']);
        expect(JSON.stringify({ ...body, stack: '', log })).not.toContain(
          secret,
        );
      },
    );

    it('names an error that lost its own name', () => {
      const error = new Error('Test error');
      Object.defineProperty(error, 'name', { value: undefined });

      expect(handle(error).body.error).toBe('InternalServerErrorException');
    });

    it.each(['a thrown text', null])('answers 500 to %p', (thrown) => {
      const { status, body } = handle(thrown);

      expect(status).toBe(500);
      expect(body).toMatchObject({
        message: 'An unknown error occurred',
        error: 'UnknownException',
        code: 'ERR_UNKNOWN',
      });
    });
  });

  describe('Request context', () => {
    it.each(['production', undefined])(
      'keeps the browser, the address and the stack out when NODE_ENV is %p',
      (environment) => {
        if (environment) process.env.NODE_ENV = environment;
        else delete process.env.NODE_ENV;
        const { body, log } = handle(new Error('Test error'));

        expect(body.context).toEqual({
          requestId: 'req-123',
          userId: 'request-user',
        });
        expect(body).not.toHaveProperty('stack');
        expect(log.context.userAgent).toBeUndefined();
        expect(log.context.ip).toBeUndefined();
      },
    );

    it('shows them in development', () => {
      process.env.NODE_ENV = 'development';
      const error = withStack(new Error('Test error'), 'f (/srv/a.ts:1:2)');
      const { body, log } = handle(error);

      expect(body.context).toEqual({
        requestId: 'req-123',
        userId: 'request-user',
        userAgent: 'Test Browser',
        ip: '192.168.1.100',
      });
      expect(body.stack).toBe(error.stack);
      expect(log.context).toMatchObject({
        userAgent: 'Test Browser',
        ip: '192.168.1.100',
      });
    });

    it.each([
      ['no header', { headers: {} }, { requestId: undefined }],
      ['no signed-in user', { user: undefined }, { userId: undefined }],
      ['only the socket address', { ip: undefined }, { ip: '198.51.100.1' }],
      [
        'repeated headers',
        { headers: { 'x-request-id': ['a', 'b'], 'user-agent': ['c', 'd'] } },
        { requestId: 'a', userAgent: 'c' },
      ],
      [
        'empty repeated headers',
        { headers: { 'x-request-id': [], 'user-agent': [] } },
        { requestId: undefined, userAgent: undefined },
      ],
    ])('reads a request with %s', (_, request, expected) => {
      process.env.NODE_ENV = 'development';
      const { context } = handle(new Error('Test error'), request).body;

      for (const [key, value] of Object.entries(expected)) {
        expect(context[key]).toBe(value);
      }
    });
  });

  describe('Log line', () => {
    it('logs a 404 at info, without frames nor causes', () => {
      const cause = withStack(
        new Error('Repository lookup failed'),
        'find (/srv/repo.ts:10:2)',
      );
      const { log } = handle(
        new BusinessException(
          ERROR_DEFINITIONS.BUDGET_NOT_FOUND,
          { id: 'budget-1' },
          { operation: 'findBudget' },
          { cause },
        ),
      );

      expect(log).toMatchObject({ level: 'info', message: 'CLIENT ERROR' });
      expect(log.context.operation).toBe('findBudget');
      expect(log.context.causeChain).toBeUndefined();
      expect(JSON.stringify(log)).not.toContain('stackFrames');
    });

    it('logs any other refusal at warn, with its frames', () => {
      const { log } = handle(
        withStack(
          new HttpException('Authentication failed', HttpStatus.UNAUTHORIZED),
          'authorize (/srv/auth.ts:10:2)',
        ),
      );

      expect(log).toMatchObject({ level: 'warn', message: 'CLIENT ERROR' });
      expect(log.context.stackFrames).toEqual([
        'at authorize (/srv/auth.ts:10:2)',
      ]);
    });

    it.each([
      ['/api/v1', true],
      ['/api/v1/budgets?month=3', true],
      ['/API/v1/budgets', true],
      ['/api/v10/budgets', false],
      ['/mcp', false],
      ['/', false],
    ])('marks a server error on %s as alert eligible: %p', (url, expected) => {
      const { log } = handle(new Error('Database unavailable'), { url });

      expect(log).toMatchObject({ level: 'error', message: 'SERVER ERROR' });
      expect(log.context.alertEligible).toBe(expected);
    });

    it('never raises an alert for a refusal', () => {
      expect(handle(zodException()).log.context.alertEligible).toBe(false);
    });

    it('does not let the context of the exception replace the request fields', () => {
      const forged = {
        requestId: 'forged',
        method: 'forged',
        url: '/forged',
        statusCode: 200,
        errorCode: 'FORGED',
        errorType: 'ForgedError',
        userAgent: 'forged',
        ip: 'forged',
        requestBody: 'forged',
        requestQuery: 'forged',
        stackFrames: ['forged'],
        causeChain: ['forged'],
        alertEligible: true,
        budgetId: 'budget-1',
      };
      const { log } = handle(
        new BusinessException(
          ERROR_DEFINITIONS.BUDGET_NOT_FOUND,
          undefined,
          forged,
        ),
      );

      expect(log.context).toEqual({
        budgetId: 'budget-1',
        requestId: 'req-123',
        userId: 'request-user',
        method: 'POST',
        url: '/api/v1/budgets',
        statusCode: 404,
        errorCode: 'ERR_BUDGET_NOT_FOUND',
        errorType: 'BusinessException',
        alertEligible: false,
      });
    });

    it('keeps the user of the context when no request carries one', () => {
      const { log } = handle(
        new BusinessException(
          ERROR_DEFINITIONS.ENCRYPTION_REPOSITORY_FAILURE,
          undefined,
          { userId: 'guard-user' },
        ),
        { user: undefined },
      );

      expect(log.context.userId).toBe('guard-user');
    });

    it('does not log the request body outside development', () => {
      // A wrong-PIN /encryption/validate-key call carries vault key material.
      process.env.NODE_ENV = 'production';
      const clientKey = 'ab'.repeat(32);
      const { log } = handle(
        new BusinessException(ERROR_DEFINITIONS.ENCRYPTION_KEY_CHECK_FAILED),
        { url: '/api/v1/encryption/validate-key', body: { clientKey } },
      );

      expect(log.context.requestBody).toBeUndefined();
      expect(JSON.stringify(log)).not.toContain(clientKey);
    });

    it('logs the masked body and query in detailed development mode', () => {
      process.env.NODE_ENV = 'development';
      process.env.DEBUG_HTTP_FULL = 'true';
      const { log } = handle(new HttpException('Bad request', 400), {
        body: { name: 'Test User', password: 'hunter2', count: 2 },
        query: { email: 'a@example.com', page: 1 },
      });

      expect(log.context).toMatchObject({
        requestBody: { name: '[REDACTED]', password: '[REDACTED]', count: 2 },
        requestQuery: { email: '[REDACTED]', page: 1 },
      });
    });
  });

  describe('Causes of a business error', () => {
    it('logs the database error code of a failed query, never its text', () => {
      const { log } = handle(
        failedQuery({
          code: '42501',
          message: 'permission denied for table monthly_budget',
          details: 'Failing row contains (Loyer, 1200)',
          hint: 'grant select',
        }),
      );

      expect(log.context).toMatchObject({
        operation: 'listBudgets',
        causeChain: [{ errorType: 'UnknownError', causeCode: '42501' }],
      });
      expect(JSON.stringify(log)).not.toMatch(/permission|Loyer|grant/);
    });

    it('logs the type, code and frames of each cause, never their messages', () => {
      const socket = withStack(
        Object.assign(new Error('refused 127.0.0.1'), {
          name: 'SocketError',
          code: 'ECONNREFUSED',
        }),
        'connect (/srv/net.ts:3:2)',
      );
      const service = withStack(
        new TypeError('refused by the database', { cause: socket }),
        'query (/srv/db.ts:1:2)',
      );
      const { log } = handle(failedQuery(service));

      expect(log.context.causeChain).toEqual([
        { errorType: 'TypeError', stackFrames: ['at query (/srv/db.ts:1:2)'] },
        {
          errorType: 'SocketError',
          causeCode: 'ECONNREFUSED',
          stackFrames: ['at connect (/srv/net.ts:3:2)'],
        },
      ]);
      expect(JSON.stringify(log)).not.toContain('refused');
    });

    it('follows the original error that auth-js keeps apart', () => {
      const original = Object.assign(new Error('x'), { name: 'FetchError' });
      const { log } = handle(
        failedQuery(
          Object.assign(new Error('y'), {
            name: 'AuthUnknownError',
            originalError: original,
          }),
        ),
      );

      expect(
        log.context.causeChain.map((c: { errorType: string }) => c.errorType),
      ).toEqual(['AuthUnknownError', 'FetchError']);
    });

    it('stops on causes that point at each other', () => {
      const first = new Error('first');
      first.cause = new Error('second', { cause: first });

      expect(handle(failedQuery(first)).log.context.causeChain).toHaveLength(5);
    });

    it.each([
      ['no cause', undefined, []],
      ['a text', 'leaked text', [{ errorType: 'UnknownError' }]],
    ])('accepts %s', (_, cause, expected) => {
      const { log } = handle(failedQuery(cause));

      expect(log.context.causeChain).toEqual(expected);
      expect(JSON.stringify(log)).not.toContain('leaked text');
    });
  });

  it('never puts the logging context nor the cause in the answer', () => {
    const { body } = handle(
      new BusinessException(
        ERROR_DEFINITIONS.ENCRYPTION_REPOSITORY_FAILURE,
        undefined,
        { userId: 'leaky-uuid', operation: 'findSaltByUserId' },
        { cause: { code: '42P01', message: 'sensitive-column-name' } },
      ),
    );

    expect(body).toEqual({
      success: false,
      statusCode: 500,
      timestamp: expect.any(String),
      path: '/api/v1/budgets',
      method: 'POST',
      message: 'Encryption key store unavailable',
      error: 'BusinessException',
      code: 'ERR_ENCRYPTION_REPOSITORY_FAILURE',
      context: { requestId: 'req-123', userId: 'request-user' },
    });
  });
});
