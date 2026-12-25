import { afterAll, beforeAll, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  describeWithDatabase,
  type DatabaseUser,
  ok,
} from '@/test/integration-harness';
import { startLocalApp } from '@/test/local-app';

const CLIENT_KEY_HEX = 'aa'.repeat(32);

describeWithDatabase('Reconciliation E2E (local Supabase)', (db) => {
  let user: DatabaseUser;
  let app: INestApplication;

  const put = (body: unknown) =>
    request(app.getHttpServer())
      .put('/api/v1/reconciliation/state')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .set('X-Client-Key', CLIENT_KEY_HEX)
      .send(body as object);

  beforeAll(async () => {
    user = await db.user();
    app = await startLocalApp(db.env);

    // Initialise the vault (salt first) so the guard accepts the client key.
    await request(app.getHttpServer())
      .get('/api/v1/encryption/salt')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/encryption/setup-recovery')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .set('X-Client-Key', CLIENT_KEY_HEX)
      .expect(201);
  });

  afterAll(() => app?.close());

  it.each([
    ['empty body', {}],
    ['unknown key', { x: 1 }],
    ['text amount', { startingAmount: 'abc' }],
    ['out of range amount', { startingAmount: 1e308 }],
  ])('PUT answers 400 for %s', async (_name, body) => {
    await put(body).expect(400);
  });

  it('PUT answers 403 without X-Client-Key', async () => {
    const res = await request(app.getHttpServer())
      .put('/api/v1/reconciliation/state')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .send({ completed: true })
      .expect(403);

    expect(res.body.code).toBe('ERR_AUTH_CLIENT_KEY_MISSING');
  });

  it('GET answers 404 for a budget the user does not own', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/reconciliation/${randomUUID()}`)
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .set('X-Client-Key', CLIENT_KEY_HEX)
      .expect(404);

    expect(res.body.code).toBe('ERR_RECONCILIATION_BUDGET_NOT_FOUND');
  });

  it('answers completed to an old client and saves nothing', async () => {
    const budgetId = randomUUID();
    const templateId = randomUUID();
    await ok(
      db.admin.from('template').insert({
        id: templateId,
        user_id: user.id,
        name: 'reconciliation e2e',
      }),
    );
    await ok(
      db.admin.from('monthly_budget').insert({
        id: budgetId,
        user_id: user.id,
        month: 1,
        year: 2030,
        description: 'reconciliation e2e',
        template_id: templateId,
      }),
    );

    const ignored = await put({ startingAmount: 3100.126 }).expect(200);
    // Completed already: iOS 1.14.2 asks nothing more about before Pulpe.
    expect(ignored.body.data).toEqual({
      startingAmount: 0,
      hasCompletedComparison: true,
    });

    const completed = await put({ completed: true }).expect(200);
    expect(completed.body.data).toEqual({
      startingAmount: 0,
      hasCompletedComparison: true,
    });

    const { data: rows, error: readError } = await db.admin
      .from('user_reconciliation')
      .select('user_id')
      .eq('user_id', user.id);
    expect(readError).toBeNull();
    expect(rows).toEqual([]);

    const res = await request(app.getHttpServer())
      .get(`/api/v1/reconciliation/${budgetId}`)
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .set('X-Client-Key', CLIENT_KEY_HEX)
      .expect(200);
    // iOS 1.14.2 requires every key.
    expect(res.body.data).toEqual({
      startingAmount: 0,
      hasCompletedComparison: true,
      priorCorrection: 0,
      priorItems: [],
    });
  }, 30_000);

  it('GET answers 404 for a real budget of another user', async () => {
    const { id: otherId } = await db.user();
    const templateId = randomUUID();
    const budgetId = randomUUID();
    await ok(
      db.admin
        .from('template')
        .insert({ id: templateId, user_id: otherId, name: 'other e2e' }),
    );
    await ok(
      db.admin.from('monthly_budget').insert({
        id: budgetId,
        user_id: otherId,
        month: 1,
        year: 2031,
        description: 'other e2e',
        template_id: templateId,
      }),
    );

    const res = await request(app.getHttpServer())
      .get(`/api/v1/reconciliation/${budgetId}`)
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .set('X-Client-Key', CLIENT_KEY_HEX)
      .expect(404);

    expect(res.body.code).toBe('ERR_RECONCILIATION_BUDGET_NOT_FOUND');
  }, 30_000);
});
