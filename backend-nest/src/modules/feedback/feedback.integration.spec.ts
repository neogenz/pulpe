import { afterAll, beforeAll, expect, it } from 'bun:test';
import type { INestApplication } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { createPinoLoggerConfig } from '@/app.module';
import {
  describeWithDatabase,
  type DatabaseUser,
  ok,
} from '@/test/integration-harness';
import { startLocalApp } from '@/test/local-app';

describeWithDatabase('POST /api/v1/feedback (local Supabase)', (db) => {
  let app: INestApplication;
  let user: DatabaseUser;

  beforeAll(async () => {
    user = await db.user();
    app = await startLocalApp(db.env);
  });

  afterAll(() => app?.close());

  async function rowCount(): Promise<number> {
    const { count, error } = await db.admin
      .from('user_feedback')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id);
    if (error) throw error;
    return count ?? 0;
  }

  it('reports the status and stores web feedback without an iOS version', async () => {
    const status = () =>
      request(app.getHttpServer())
        .get('/api/v1/feedback/status')
        .set('Authorization', `Bearer ${user.authUser.accessToken}`)
        .expect(200);

    expect((await status()).body).toEqual({ hasSubmitted: false });

    await request(app.getHttpServer())
      .post('/api/v1/feedback')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .send({ overallRating: 3, appVersion: '0.52.0', platform: 'web' })
      .expect(204);

    expect((await status()).body).toEqual({ hasSubmitted: true });
    const data = await ok(
      db.admin
        .from('user_feedback')
        .select('platform, ios_version')
        .eq('user_id', user.id),
    );
    expect(data).toEqual([{ platform: 'web', ios_version: null }]);
  });

  it('stores Android feedback under its own platform', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/feedback')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .send({ overallRating: 5, appVersion: '0.60.0', platform: 'android' })
      .expect(204);

    const data = await ok(
      db.admin
        .from('user_feedback')
        .select('platform, ios_version')
        .eq('user_id', user.id)
        .eq('platform', 'android'),
    );
    expect(data).toEqual([{ platform: 'android', ios_version: null }]);
  });

  it('never lets the client read feedback content back', async () => {
    const { error } = await user.client.from('user_feedback').select('comment');
    expect(error?.code).toBe('42501');
  });

  it('never lets the client see that another account answered', async () => {
    const other = await db.user();
    await ok(
      db.admin.from('user_feedback').insert({
        user_id: other.id,
        overall_rating: 4,
        app_version: '0.52.0',
        platform: 'web',
      }),
    );

    // Unfiltered on purpose: only the policy may hide the other account.
    const rows = await ok(user.client.from('user_feedback').select('user_id'));
    expect(new Set(rows.map((row) => row.user_id))).toEqual(new Set([user.id]));
  });

  it('stores minimal and complete feedback for the token owner', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/feedback')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .send({ overallRating: 4, appVersion: '1.4.0', iosVersion: '19.0' })
      .expect(204);

    await request(app.getHttpServer())
      .post('/api/v1/feedback')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .send({
        overallRating: 5,
        onboarding: 4,
        budgetClarity: 3,
        currentMonth: 5,
        futurePlanning: 2,
        homeClarity: 4,
        comment: 'Clair et rapide',
        appVersion: '1.4.0',
        iosVersion: '19.0',
      })
      .expect(204);

    const data = await ok(
      db.admin
        .from('user_feedback')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at'),
    );
    const iosRows = data.filter((row) => row.platform === 'ios');
    expect(iosRows).toHaveLength(2);
    expect(iosRows?.[0]).toMatchObject({
      user_id: user.id,
      overall_rating: 4,
      comment: null,
    });
    expect(iosRows?.[1]).toMatchObject({
      user_id: user.id,
      overall_rating: 5,
      onboarding: 4,
      current_month: 5,
      comment: 'Clair et rapide',
    });
  });

  it('rejects invalid, oversized and unknown input without writing', async () => {
    const before = await rowCount();
    const invalidPayloads = [
      { overallRating: 0, appVersion: '1.4.0', iosVersion: '19.0' },
      {
        overallRating: 4,
        comment: 'a'.repeat(1_001),
        appVersion: '1.4.0',
        iosVersion: '19.0',
      },
      {
        overallRating: 4,
        appVersion: '1.4.0',
        iosVersion: '19.0',
        userId: crypto.randomUUID(),
      },
    ];

    for (const payload of invalidPayloads) {
      await request(app.getHttpServer())
        .post('/api/v1/feedback')
        .set('Authorization', `Bearer ${user.authUser.accessToken}`)
        .send(payload)
        .expect(400);
    }
    expect(await rowCount()).toBe(before);
  });

  it('rejects a request without a session without writing', async () => {
    const before = await rowCount();
    await request(app.getHttpServer())
      .post('/api/v1/feedback')
      .send({ overallRating: 4, appVersion: '1.4.0', iosVersion: '19.0' })
      .expect(401);
    expect(await rowCount()).toBe(before);
  });
});

it('redacts every feedback value from detailed HTTP logs', () => {
  const paths = createPinoLoggerConfig({
    get: (key: string) => (key === 'DEBUG_HTTP_FULL' ? 'true' : 'development'),
  } as ConfigService).pinoHttp.redact.paths;

  for (const field of [
    'overallRating',
    'onboarding',
    'budgetClarity',
    'currentMonth',
    'futurePlanning',
    'homeClarity',
    'comment',
  ]) {
    expect(paths).toContain(`req.body.${field}`);
  }
});
