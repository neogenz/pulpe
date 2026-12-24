import { NestFactory } from '@nestjs/core';
import {
  RequestMethod,
  VersioningType,
  type INestApplication,
} from '@nestjs/common';
import {
  DocumentBuilder,
  SwaggerModule,
  type OpenAPIObject,
} from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { Logger } from 'nestjs-pino';
import helmet from 'helmet';
import compression from 'compression';
import { AppModule } from './app.module';
import { ObserveInstrument } from './observe';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import {
  isProductionLike,
  resolveHttpLoggingDecision,
} from '@config/environment';
import { REQUEST_ID_HEADER } from 'pulpe-shared';
import type { NextFunction, Request, Response } from 'express';
import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { mcpAuthRouter } from '@modelcontextprotocol/sdk/server/auth/router.js';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { McpOAuthProvider } from '@modules/mcp/infrastructure/oauth/mcp-oauth.provider';
import {
  isRailwayProxyTrusted,
  proxyClientIp,
} from '@common/utils/proxy-client-ip';
import { protectedResourceMetadataUrl } from '@modules/mcp/infrastructure/auth/mcp-token.guard';
import { createRequestIdGenerator } from '@common/utils/request-id';

// ValidationPipe removed - using ZodValidationPipe from app.module.ts instead

const MCP_CORS_OPTIONS: CorsOptions = {
  origin: '*',
  methods: ['GET', 'POST', 'DELETE'],
  credentials: false,
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'mcp-protocol-version',
    'mcp-session-id',
    'Last-Event-ID',
    REQUEST_ID_HEADER,
  ],
  exposedHeaders: ['WWW-Authenticate', 'mcp-session-id', REQUEST_ID_HEADER],
  preflightContinue: true,
};

const isMcpPath = (path: string): boolean => /^\/mcp\/?$/i.test(path);

const isProductionLikeConfig = (configService: ConfigService): boolean =>
  isProductionLike(
    configService.get<string>('NODE_ENV', 'development'),
    configService.get<string>('RAILWAY_ENVIRONMENT_NAME'),
  );

function setupCors(app: INestApplication): void {
  const configService = app.get(ConfigService);
  const productionLike = isProductionLikeConfig(configService);

  const restCors = {
    origin: createOriginValidator(configService, productionLike),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'ngrok-skip-browser-warning',
      'X-Client-Key',
      REQUEST_ID_HEADER,
    ],
    exposedHeaders: [REQUEST_ID_HEADER],
    credentials: true,
    preflightContinue: true,
  };
  app.enableCors(
    (
      req: Request,
      callback: (error: Error | null, options: CorsOptions) => void,
    ) => callback(null, isMcpPath(req.path) ? MCP_CORS_OPTIONS : restCors),
  );
}

function setupEarlyRequestId(app: INestApplication): void {
  const generateRequestId = createRequestIdGenerator();
  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestWithId = req as Request & { id?: string | number };
    requestWithId.id = generateRequestId(requestWithId, res);
    next();
  });
}

function setupCorsOriginGuard(app: INestApplication): void {
  const configService = app.get(ConfigService);
  const productionLike = isProductionLikeConfig(configService);
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (
      !isMcpPath(req.path) &&
      origin &&
      !isRestOriginAllowed(origin, configService, productionLike)
    ) {
      return res.status(403).json({
        statusCode: 403,
        code: 'CORS_ORIGIN_DENIED',
        message: 'Origin is not allowed.',
      });
    }
    return next();
  });
  app.use((req: Request, res: Response, next: NextFunction) =>
    req.method === 'OPTIONS' ? res.sendStatus(204) : next(),
  );
}

const trustsRailwayProxy = (configService: ConfigService): boolean =>
  isRailwayProxyTrusted(configService.get<string>('RAILWAY_ENVIRONMENT_NAME'));

const createRateLimitIpKey =
  (trustProxy: boolean) =>
  (req: Request): string =>
    ipKeyGenerator(
      (trustProxy ? proxyClientIp(req) : undefined) ?? req.ip ?? 'unknown',
    );

const WORDPRESS_PROBE_PATH =
  /(?:^|\/)(?:wp-admin|wp-content|wp-includes|wp-json)(?:\/|$)|(?:^|\/)(?:wp-login\.php|wp-config\.php|xmlrpc\.php)(?:\/|$)/i;

function isWordPressProbe(req: Request): boolean {
  let path = req.path;
  try {
    path = decodeURIComponent(path);
  } catch {
    // Keep the raw path; malformed escapes cannot match an application route.
  }
  if (WORDPRESS_PROBE_PATH.test(path)) return true;

  let query: URLSearchParams;
  try {
    query = new URL(req.originalUrl, 'http://localhost').searchParams;
  } catch {
    return false;
  }
  return [...query.entries()].some(
    ([key, value]) =>
      key.toLowerCase() === 'rest_route' && /(?:^|\/)wp(?:\/|$)/i.test(value),
  );
}

function isPerimeterExemptPath(path: string): boolean {
  return /^\/mcp(?:\/|$)/i.test(path);
}

function setupRequestProtection(app: INestApplication, limit = 300): void {
  const configService = app.get(ConfigService);
  const keyGenerator = createRateLimitIpKey(trustsRailwayProxy(configService));
  const handler = (_req: Request, res: Response) =>
    res.status(429).json({
      statusCode: 429,
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests.',
    });

  // CORS preflights return 204, but still need their own perimeter bucket.
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit,
      keyGenerator,
      skip: (req) =>
        isPerimeterExemptPath(req.path) || req.method !== 'OPTIONS',
      standardHeaders: true,
      legacyHeaders: false,
      handler,
    }),
  );
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit,
      keyGenerator,
      skip: (req) =>
        isPerimeterExemptPath(req.path) || req.method === 'OPTIONS',
      skipSuccessfulRequests: true,
      standardHeaders: true,
      legacyHeaders: false,
      handler,
    }),
  );

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (isWordPressProbe(req)) {
      return res.status(404).json({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Not found.',
      });
    }
    return next();
  });
}

function setupMcpOAuth(app: INestApplication): void {
  const provider = app.get(McpOAuthProvider);
  if (!provider.enabled) return;
  const limit = {
    keyGenerator: createRateLimitIpKey(
      trustsRailwayProxy(app.get(ConfigService)),
    ),
  };
  app.use(
    mcpAuthRouter({
      provider,
      issuerUrl: new URL(provider.resource.origin),
      resourceServerUrl: provider.resource,
      resourceName: 'Pulpe',
      scopesSupported: ['mcp'],
      authorizationOptions: { rateLimit: limit },
      tokenOptions: { rateLimit: limit },
      revocationOptions: { rateLimit: limit },
      clientRegistrationOptions: {
        rateLimit: limit,
        clientSecretExpirySeconds: 0,
      },
    }),
  );
}

function setupMcpBearer(app: INestApplication): void {
  const provider = app.get(McpOAuthProvider);
  const keyGenerator = createRateLimitIpKey(
    trustsRailwayProxy(app.get(ConfigService)),
  );
  app.use(
    '/mcp',
    rateLimit({
      windowMs: 60_000,
      limit: 1000,
      keyGenerator,
      standardHeaders: true,
      legacyHeaders: false,
    }),
    requireBearerAuth({
      verifier: provider,
      resourceMetadataUrl: protectedResourceMetadataUrl(provider.resource.href),
    }),
  );
}

function createOriginValidator(
  configService: ConfigService,
  productionLike: boolean,
): (
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void,
) => void {
  return (origin, callback) => {
    // Pas d'origin (mobile apps, server-to-server)
    if (!origin) {
      return callback(null, true);
    }

    return callback(
      null,
      isRestOriginAllowed(origin, configService, productionLike),
    );
  };
}

function isRestOriginAllowed(
  origin: string,
  configService: ConfigService,
  productionLike: boolean,
): boolean {
  return productionLike
    ? isAllowedOriginProduction(origin, configService)
    : isAllowedOriginDevelopment(origin);
}

function isAllowedOriginProduction(
  origin: string,
  configService: ConfigService,
): boolean {
  const productionOrigins = getProductionOrigins(configService);

  // Vérifier les URLs fixes de production
  if (productionOrigins.includes(origin)) {
    return true;
  }

  return isPulpeVercelPreviewOrigin(origin);
}

function isDnsLabelPart(value: string): boolean {
  return (
    value.length > 0 &&
    value[0] !== '-' &&
    value.at(-1) !== '-' &&
    [...value].every(
      (character) =>
        (character >= 'a' && character <= 'z') ||
        (character >= '0' && character <= '9') ||
        character === '-',
    )
  );
}

function isPulpeVercelPreviewOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) {
      return false;
    }

    const projectPrefix = 'pulpe-frontend-';
    const pulpeScopeSuffix = '-maximes-projects-56d66b35.vercel.app';
    if (
      !url.hostname.startsWith(projectPrefix) ||
      !url.hostname.endsWith(pulpeScopeSuffix)
    ) {
      return false;
    }

    const previewName = url.hostname.slice(
      projectPrefix.length,
      -pulpeScopeSuffix.length,
    );
    return isDnsLabelPart(previewName);
  } catch {
    return false;
  }
}

function isAllowedOriginDevelopment(origin: string): boolean {
  // En développement : loopback, LAN IPs, ngrok tunnels, Vercel previews
  return (
    /^http:\/\/localhost:\d+$/.test(origin) ||
    /^http:\/\/127\.0\.0\.1:\d+$/.test(origin) ||
    /^http:\/\/192\.168\.\d{1,3}\.\d{1,3}:\d+$/.test(origin) ||
    /^https?:\/\/[\w-]+\.ngrok(-free)?\.(app|io)$/.test(origin) ||
    origin.includes('.vercel.app')
  );
}

function getProductionOrigins(configService: ConfigService): string[] {
  return configService
    .get<string>('CORS_ORIGIN', '')
    .split(',')
    .map((url) => url.trim())
    .filter((url) => url);
}

function setupSecurity(app: INestApplication, productionLike: boolean): void {
  const scriptSrc = productionLike ? ["'self'"] : ["'self'", "'unsafe-inline'"];
  const styleSrc = productionLike ? ["'self'"] : ["'self'", "'unsafe-inline'"];

  // Helmet for security headers
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          objectSrc: ["'none'"],
          scriptSrc,
          styleSrc,
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          upgradeInsecureRequests: null,
        },
      },
      crossOriginEmbedderPolicy: false, // Allow embedding
    }),
  );

  // Response compression
  app.use(compression());
}

function setupSwagger(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Pulpe Budget API v1')
    .setDescription(
      'API pour la gestion des budgets personnels Pulpe - Version 1',
    )
    .setVersion('1.0.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'JWT authentication token',
      },
      'bearer',
    )
    .addServer('http://localhost:3000', 'Serveur de développement')
    .addTag('Auth', 'Authentification et validation des tokens')
    .addTag('User', 'Gestion des profils utilisateurs')
    .addTag('Budgets', 'Gestion des budgets')
    .addTag('Budget Templates', 'Gestion des modèles de budget')
    .addTag('Budget Lines', 'Gestion des lignes de budget')
    .addTag('Transactions', 'Gestion des transactions')
    .addTag('Debug', 'Outils de développement et débogage')
    .build();

  const rawDocument = SwaggerModule.createDocument(app, config);
  const document = cleanupOpenApiDoc(rawDocument);
  SwaggerModule.setup('docs', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
    },
  });

  return document;
}

function setupHealthEndpoints(
  app: INestApplication,
  document?: OpenAPIObject,
): void {
  const configService = app.get(ConfigService);

  app.getHttpAdapter().get('/', (req, res) => {
    res.json({
      message: 'Pulpe Budget API',
      status: 'running',
    });
  });

  app.getHttpAdapter().get('/health', (req, res) => {
    res.json({ status: 'healthy' });
  });

  app.getHttpAdapter().get('/api/v1/maintenance/status', (req, res) => {
    const maintenanceMode = configService.get('MAINTENANCE_MODE') === 'true';
    res.json({
      maintenanceMode,
      message: maintenanceMode
        ? 'Application en maintenance — réessaie plus tard'
        : null,
    });
  });

  // Only expose OpenAPI JSON in non-production environments
  if (document) {
    app.getHttpAdapter().get('/api/openapi', (req, res) => {
      res.json(document);
    });
  }
}

function setupApiVersioning(app: INestApplication): void {
  // Enable URI versioning
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  app.setGlobalPrefix('api', {
    exclude: [
      { path: 'health', method: RequestMethod.GET },
      // MCP agent connector lives at the origin root (RFC 9728 discovery).
      { path: 'mcp', method: RequestMethod.ALL },
      {
        path: '.well-known/oauth-protected-resource{/*rest}',
        method: RequestMethod.GET,
      },
    ],
  });
}

function logApplicationInfo(
  logger: Logger,
  configService: ConfigService,
  swaggerEnabled: boolean,
): void {
  const port = configService.get<number>('PORT')!;
  logger.log(`🚀 Application is running on: http://localhost:${port}`);
  logger.log(`🔗 API v1 endpoints: http://localhost:${port}/api/v1`);

  if (swaggerEnabled) {
    logger.log(`📚 Swagger documentation: http://localhost:${port}/docs`);
    logger.log(`📋 OpenAPI JSON: http://localhost:${port}/api/openapi`);
  } else {
    logger.log(
      '🔒 Swagger documentation is disabled in production-like environments',
    );
  }

  logger.log('🔍 HTTP request/response logging is active');

  const nodeEnv = configService.get<string>('NODE_ENV');
  const loggingDecision = resolveHttpLoggingDecision({
    NODE_ENV: nodeEnv,
    DEBUG_HTTP_FULL: configService.get<string>('DEBUG_HTTP_FULL'),
    RAILWAY_ENVIRONMENT_NAME: configService.get<string>(
      'RAILWAY_ENVIRONMENT_NAME',
    ),
  });
  if (loggingDecision.productionLocked) {
    logger.warn(
      'DEBUG_HTTP_FULL was ignored because production logging is locked to standard mode',
    );
  } else if (loggingDecision.mode === 'detailed') {
    logger.warn('Detailed sanitized HTTP logging is enabled');
  } else {
    logger.log('Security: standard sanitized HTTP logging is enabled');
  }

  logger.log(`⚡ Environment: ${nodeEnv}`);
  logger.log(`🔗 Supabase URL: ${configService.get('SUPABASE_URL')}`);
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
    bufferLogs: true,
  });

  const configService = app.get(ConfigService);
  app.useLogger(app.get(Logger));
  const productionLike = isProductionLikeConfig(configService);

  // Setup security middleware
  setupSecurity(app, productionLike);

  // Correlate every response, including OAuth routes that terminate early.
  setupEarlyRequestId(app);

  // OAuth endpoints own their SDK CORS policy; do not send them through REST CORS.
  setupMcpOAuth(app);

  // Keep CORS semantics on REST rate-limit and probe responses.
  setupCors(app);

  // Protect REST requests before Nest routing so unknown-route probes are covered.
  setupRequestProtection(app);
  setupCorsOriginGuard(app);
  setupMcpBearer(app);

  // Setup API versioning
  setupApiVersioning(app);

  // Only setup Swagger in non-production-like environments
  let document: OpenAPIObject | undefined;

  if (!productionLike) {
    document = setupSwagger(app);
  }

  setupHealthEndpoints(app, document);

  const logger = app.get(Logger);

  await app.listen(configService.get<number>('PORT')!, '0.0.0.0');

  logApplicationInfo(logger, configService, !productionLike);
}

// Integration tests exercise the production middleware without starting a second server.
export {
  createRateLimitIpKey,
  setupCors,
  setupEarlyRequestId,
  setupCorsOriginGuard,
  setupRequestProtection,
  setupMcpOAuth,
  setupMcpBearer,
  setupApiVersioning,
};
if (require.main === module) void bootstrap();
