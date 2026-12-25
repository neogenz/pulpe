import {
  type ExecutionContext,
  type INestApplication,
  type ModuleMetadata,
  type Provider,
  type Type,
  VersioningType,
} from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ClsService } from 'nestjs-cls';
import { getLoggerToken, PinoLogger } from 'nestjs-pino';
import { ZodValidationPipe } from 'nestjs-zod';
import { GlobalExceptionFilter } from '@common/filters/global-exception.filter';
import { AuthGuard } from '@common/guards/auth.guard';
import { ENCRYPTION_PORT } from '@modules/encryption/domain/ports/encryption.port';
import { SupabaseService } from '@modules/supabase/supabase.service';
import {
  createMockAuthenticatedUser,
  createMockPinoLogger,
} from './test-mocks';

export const HTTP_USER_ID = 'user-http-test';

/** What the real AuthGuard needs to sign in the bearer tokens of this list. */
const signIn = (emailByToken: Record<string, string>): Provider[] => [
  AuthGuard,
  {
    provide: SupabaseService,
    useValue: {
      createAuthenticatedClient: (token: string) => ({
        auth: {
          getUser: async () =>
            token in emailByToken
              ? {
                  data: {
                    user: { id: HTTP_USER_ID, email: emailByToken[token] },
                  },
                  error: null,
                }
              : { data: { user: null }, error: { message: 'unknown token' } },
        },
      }),
    },
  },
  { provide: getLoggerToken(AuthGuard.name), useValue: createMockPinoLogger() },
  { provide: ClsService, useValue: { set: () => {} } },
  { provide: ENCRYPTION_PORT, useValue: { ensureUserDEK: () => {} } },
];

interface HttpAppOptions {
  /** Runs the real AuthGuard, which signs in these bearer tokens only. */
  emailByToken?: Record<string, string>;
  /** The request-scoped client of the fake guard. */
  supabase?: unknown;
  errorFilter?: boolean;
  imports?: ModuleMetadata['imports'];
}

/**
 * Starts one controller behind the validation pipe and the error filter of the
 * app. Unless `emailByToken` is given, every request is signed in as `HTTP_USER_ID`.
 */
export async function httpApp(
  controller: Type,
  providers: Provider[],
  {
    emailByToken,
    supabase = {},
    errorFilter = true,
    imports = [],
  }: HttpAppOptions = {},
): Promise<INestApplication> {
  const logger = createMockPinoLogger() as unknown as PinoLogger;
  const builder = Test.createTestingModule({
    imports,
    controllers: [controller],
    providers: [
      ...providers,
      ...(emailByToken ? signIn(emailByToken) : []),
      { provide: PinoLogger, useValue: logger },
      { provide: APP_PIPE, useClass: ZodValidationPipe },
      ...(errorFilter
        ? [
            {
              provide: APP_FILTER,
              useFactory: () => new GlobalExceptionFilter(logger),
            },
          ]
        : []),
    ],
  });
  if (!emailByToken) {
    builder.overrideGuard(AuthGuard).useValue({
      canActivate: (context: ExecutionContext) => {
        const user = createMockAuthenticatedUser({ id: HTTP_USER_ID });
        Object.assign(context.switchToHttp().getRequest(), { user, supabase });
        return true;
      },
    });
  }
  const app = (await builder.compile()).createNestApplication();
  app.enableVersioning({ type: VersioningType.URI });
  app.setGlobalPrefix('api');
  await app.init();
  return app;
}
