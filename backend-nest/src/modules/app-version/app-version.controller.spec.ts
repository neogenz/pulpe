import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { appVersionResponseSchema } from 'pulpe-shared';
import request from 'supertest';
import { httpApp } from '@/test/http-app';
import { createMockConfigService } from '@/test/test-mocks';
import { AppVersionController } from './app-version.controller';
import { IosVersionGateService } from './ios-version-gate.service';

let app: INestApplication;

beforeAll(async () => {
  app = await httpApp(
    AppVersionController,
    [
      {
        provide: ConfigService,
        useValue: createMockConfigService({
          IOS_STORE_URL: 'https://apps.apple.com/app/pulpe',
          MIN_WEB_VERSION: '0.0.1',
          MIN_ANDROID_VERSION: '0.42.0',
          LATEST_ANDROID_VERSION: '0.43.0',
          ANDROID_STORE_URL:
            'https://play.google.com/store/apps/details?id=app.pulpe.android',
        }),
      },
      {
        provide: IosVersionGateService,
        useValue: {
          resolve: () => ({ minVersion: '1.0.0', latestVersion: '1.0.2' }),
        },
      },
    ],
    // No token is accepted: a guard on this route would answer 401.
    { emailByToken: {} },
  );
});

afterAll(async () => {
  await app?.close();
});

describe('GET /api/v1/app/version', () => {
  it('answers without a sign-in, cacheable for five minutes', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/app/version')
      .expect(200);

    expect(response.headers['cache-control']).toBe('public, max-age=300');
    expect(appVersionResponseSchema.parse(response.body).data).toMatchObject({
      ios: { minVersion: '1.0.0', latestVersion: '1.0.2' },
      android: { minVersion: '0.42.0', latestVersion: '0.43.0' },
      web: { minVersion: '0.0.1' },
    });
  });
});
