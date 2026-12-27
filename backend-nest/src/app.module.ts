import {
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import type { IncomingMessage, ServerResponse } from 'http';
import type { SerializedRequest, SerializedResponse } from 'pino';
import { ClsModule } from 'nestjs-cls';
import { LoggerModule } from 'nestjs-pino';
import { ZodValidationPipe } from 'nestjs-zod';
import {
  DEMO_UNVERIFIED_HOURLY_LIMIT,
  isDemoPath,
  isUnverifiedDemoSessionRequest,
  PUBLIC_THROTTLER_NAME,
} from '@config/throttler.config';

// Modules
import { BudgetLineModule } from '@modules/budget-line/budget-line.module';
import { BudgetTemplateModule } from '@modules/budget-template/budget-template.module';
import { BudgetModule } from '@modules/budget/budget.module';
import { SavingsGoalModule } from '@modules/savings-goal/savings-goal.module';
import { DemoModule } from '@modules/demo/demo.module';
import { EncryptionModule } from '@modules/encryption/encryption.module';
import { SupabaseModule } from '@modules/supabase/supabase.module';
import { TagModule } from '@modules/tag/tag.module';
import { AssetModule } from '@modules/asset/asset.module';
import { ReconciliationModule } from '@modules/reconciliation/reconciliation.module';
import { TransactionModule } from '@modules/transaction/transaction.module';
import { TransactionImportModule } from '@modules/transaction-import/transaction-import.module';
import { CurrencyModule } from '@modules/currency/currency.module';
import { UserModule } from '@modules/user/user.module';
import { AccountDeletionModule } from '@modules/account-deletion/account-deletion.module';
import { AppVersionModule } from '@modules/app-version/app-version.module';
import { WhatsNewModule } from '@modules/whats-new/whats-new.module';
import { FeedbackModule } from '@modules/feedback/feedback.module';
import { SuggestionModule } from '@modules/suggestion/suggestion.module';
import { McpModule } from '@modules/mcp/mcp.module';

// Filters
import { GlobalExceptionFilter } from '@common/filters/global-exception.filter';

// Guards
import { UserThrottlerGuard } from '@common/guards/user-throttler.guard';

// Interceptors
import { ClientKeyCleanupInterceptor } from '@common/interceptors/client-key-cleanup.interceptor';

// Middleware
import { IpBlacklistMiddleware } from '@common/middleware/ip-blacklist.middleware';
import { MaintenanceMiddleware } from '@common/middleware/maintenance.middleware';
import { ResponseLoggerMiddleware } from '@common/middleware/response-logger.middleware';

// Configuration
import {
  httpLoggingDecisionOf,
  isProductionLikeConfig,
  validateConfig,
} from '@config/environment';
import { ScheduleModule } from '@nestjs/schedule';
import { ObserveModule, observePrivacyOptions } from './observe';

// Utils
import {
  anonymizeIp,
  parseDeviceType,
  sanitizeLogTechnicalValue,
  sanitizeLogValue,
  sanitizeStackFrames,
  toLogPath,
} from '@common/utils/log-anonymization';
import { generateRequestId } from '@common/utils/request-id';
import {
  isRailwayProxyTrusted,
  proxyClientIp,
} from '@common/utils/proxy-client-ip';

function createLoggerTransport(isProdLike: boolean) {
  if (!isProdLike) {
    return {
      target: 'pino-pretty',
      options: {
        colorize: true,
        singleLine: true,
        translateTime: 'HH:MM:ss',
        ignore: 'pid,hostname',
        messageFormat: '{msg}',
      },
    };
  }

  // En production-like : logs JSON sur stdout pour collecte par l'infrastructure
  return undefined;
}

function createDebugSerializers() {
  return {
    req: (req: SerializedRequest) => ({
      id: req.id,
      method: req.method,
      url: toLogPath(req.url),
      headers: sanitizeLogValue(req.headers),
      query: sanitizeLogValue(req.query),
      params: sanitizeLogValue(req.params),
    }),
    res: (res: SerializedResponse) => ({
      statusCode: res.statusCode,
      headers: sanitizeLogValue(res.headers),
    }),
    err: serializeError,
  };
}

function createProductionSerializers(trustRailwayProxy: boolean) {
  return {
    req: (req: SerializedRequest) => ({
      id: req.id,
      method: req.method,
      url: toLogPath(req.url),
      deviceType: parseDeviceType(req.headers['user-agent']),
      ip: anonymizeIp(
        trustRailwayProxy ? proxyClientIp(req) : req.remoteAddress,
      ),
    }),
    res: (res: SerializedResponse) => ({ statusCode: res.statusCode }),
    err: serializeError,
  };
}

function serializeError(
  error: Error & { code?: unknown; status?: unknown; statusCode?: unknown },
) {
  return {
    type: sanitizeLogTechnicalValue(error.name) ?? 'Error',
    code: sanitizeLogTechnicalValue(error.code),
    statusCode:
      typeof error.statusCode === 'number'
        ? error.statusCode
        : typeof error.status === 'number'
          ? error.status
          : undefined,
    stackFrames: sanitizeStackFrames(error.stack),
  };
}

export function createPinoLoggerConfig(configService: ConfigService) {
  const productionLike = isProductionLikeConfig(configService);
  const loggingDecision = httpLoggingDecisionOf(configService);

  return {
    pinoHttp: {
      level:
        loggingDecision.mode === 'detailed'
          ? 'debug'
          : productionLike
            ? 'info'
            : 'debug',
      genReqId: generateRequestId,
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'req.headers["x-client-key"]',
          'res.headers["set-cookie"]',
        ],
        censor: '[REDACTED]',
      },
      transport: createLoggerTransport(productionLike),
      autoLogging: true,
      customSuccessMessage: (
        req: IncomingMessage,
        res: ServerResponse,
        responseTime: number,
      ) => {
        return `${req.method} ${toLogPath(req.url)} ${res.statusCode} - ${Math.round(responseTime)}ms`;
      },
      customErrorMessage: (req: IncomingMessage, res: ServerResponse) => {
        return `${req.method} ${toLogPath(req.url)} ${res.statusCode} - request failed`;
      },
      serializers:
        loggingDecision.mode === 'detailed'
          ? createDebugSerializers()
          : createProductionSerializers(
              isRailwayProxyTrusted(
                configService.get<string>('RAILWAY_ENVIRONMENT_NAME'),
              ),
            ),
    },
    renameContext: 'module',
  };
}

@Module({
  imports: [
    ClsModule.forRoot({
      global: true,
      middleware: { mount: true },
    }),
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        `.env.${process.env.NODE_ENV || 'development'}`,
        '.env.local',
        '.env',
      ],
      cache: true,
      validate: validateConfig,
    }),
    ObserveModule.forRoot({
      ...observePrivacyOptions,
      appKey: process.env.OBSERVE_APP_KEY,
      appSecret: process.env.OBSERVE_APP_SECRET,
      serviceId: 'pulpe',
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: createPinoLoggerConfig,
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const isDev = !isProductionLikeConfig(config);

        return {
          throttlers: [
            {
              name: 'default',
              ttl: config.get<number>('THROTTLE_TTL', 60000),
              limit: config.get<number>('THROTTLE_LIMIT', 200), // 200 req/min for authenticated users
            },
            {
              // Unauthenticated traffic only. UserThrottlerGuard skips this
              // bucket once the request's token resolves to a real user — a
              // forged `Bearer` header must NOT be enough to leave it.
              name: PUBLIC_THROTTLER_NAME,
              ttl: 60000,
              limit: isDev ? 1000 : 20, // 20 req/min for unauthenticated requests in prod
            },
            {
              name: 'demo',
              ttl: 3600000,
              limit: isDev ? 1000 : 30,
              skipIf: (context: ExecutionContext) =>
                !isDemoPath(
                  context.switchToHttp().getRequest<{ url?: string }>().url,
                ),
            },
            {
              // Tighter per-IP cap for unverified (empty-token) demo creation.
              // See throttler.config.ts for why empty tokens are accepted.
              name: 'demoUnverified',
              ttl: 3600000,
              limit: isDev ? 1000 : DEMO_UNVERIFIED_HOURLY_LIMIT,
              skipIf: (context: ExecutionContext) =>
                !isUnverifiedDemoSessionRequest(context),
            },
          ],
        };
      },
    }),
    ScheduleModule.forRoot(),
    SupabaseModule,
    EncryptionModule,
    DemoModule,
    BudgetModule,
    BudgetLineModule,
    BudgetTemplateModule,
    SavingsGoalModule,
    TagModule,
    AssetModule,
    ReconciliationModule,
    TransactionModule,
    TransactionImportModule,
    CurrencyModule,
    UserModule,
    AccountDeletionModule,
    AppVersionModule,
    WhatsNewModule,
    FeedbackModule,
    SuggestionModule,
    McpModule,
  ],
  providers: [
    {
      provide: APP_PIPE,
      useClass: ZodValidationPipe,
    },
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
    {
      provide: APP_GUARD,
      useClass: UserThrottlerGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ClientKeyCleanupInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(IpBlacklistMiddleware).forRoutes('*');
    consumer
      .apply(MaintenanceMiddleware)
      .exclude(
        { path: 'health', method: RequestMethod.GET },
        { path: '/', method: RequestMethod.GET },
        { path: 'api/v1/maintenance/status', method: RequestMethod.GET },
        { path: 'api/v1/app/version', method: RequestMethod.GET },
      )
      .forRoutes('*');
    consumer.apply(ResponseLoggerMiddleware).forRoutes('*');
  }
}
