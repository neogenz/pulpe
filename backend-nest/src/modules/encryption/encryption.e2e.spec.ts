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

const OLD_CLIENT_KEY_HEX = 'aa'.repeat(32);
const NEW_CLIENT_KEY_HEX = 'bb'.repeat(32);

describeWithDatabase('Encryption E2E (local Supabase)', (db) => {
  let user: DatabaseUser;
  let app: INestApplication;

  beforeAll(async () => {
    user = await db.user();
    app = await startLocalApp(db.env);
  });

  afterAll(() => app?.close());

  it('full change-pin flow: salt → validate-key → change-pin → validate-key with new key', async () => {
    // 1. Get salt
    const saltRes = await request(app.getHttpServer())
      .get('/api/v1/encryption/salt')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .expect(200);

    expect(saltRes.body.salt).toBeTruthy();
    expect(saltRes.body.kdfIterations).toBe(600000);

    // 2. Initialize the empty vault atomically (key_check + recovery wrapper)
    await request(app.getHttpServer())
      .post('/api/v1/encryption/setup-recovery')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .set('X-Client-Key', OLD_CLIENT_KEY_HEX)
      .expect(201);

    // 3. Validate old key against the initialized key_check
    await request(app.getHttpServer())
      .post('/api/v1/encryption/validate-key')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .send({ clientKey: OLD_CLIENT_KEY_HEX })
      .expect(204);

    // 4. Change PIN
    const changePinRes = await request(app.getHttpServer())
      .post('/api/v1/encryption/change-pin')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .send({
        oldClientKey: OLD_CLIENT_KEY_HEX,
        newClientKey: NEW_CLIENT_KEY_HEX,
      })
      .expect(200);

    expect(changePinRes.body.keyCheck).toBeTruthy();
    expect(changePinRes.body.recoveryKey).toBeTruthy();
    expect(changePinRes.body.recoveryKey).toMatch(
      /^[A-Z2-7]{4}(-[A-Z2-7]{4})+$/,
    );

    // 5. Validate new key succeeds
    await request(app.getHttpServer())
      .post('/api/v1/encryption/validate-key')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .send({ clientKey: NEW_CLIENT_KEY_HEX })
      .expect(204);

    // 6. Verify old key now fails
    const oldKeyRes = await request(app.getHttpServer())
      .post('/api/v1/encryption/validate-key')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .send({ clientKey: OLD_CLIENT_KEY_HEX })
      .expect(400);

    expect(oldKeyRes.body.code).toBe('ERR_ENCRYPTION_KEY_CHECK_FAILED');

    // 7. A read with the old key is refused instead of answering zeros. It needs
    // a budget: an empty list is returned before any key is derived.
    const budgetId = randomUUID();
    const templateId = randomUUID();
    await ok(
      db.admin
        .from('template')
        .insert({ id: templateId, user_id: user.id, name: 'encryption e2e' }),
    );
    await ok(
      db.admin.from('monthly_budget').insert({
        id: budgetId,
        user_id: user.id,
        month: 1,
        year: 2030,
        description: 'encryption e2e',
        template_id: templateId,
      }),
    );

    const staleRead = await request(app.getHttpServer())
      .get('/api/v1/budgets')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .set('X-Client-Key', OLD_CLIENT_KEY_HEX)
      .expect(400);
    expect(staleRead.body.code).toBe('ERR_ENCRYPTION_KEY_CHECK_FAILED');

    await request(app.getHttpServer())
      .get('/api/v1/budgets')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .set('X-Client-Key', NEW_CLIENT_KEY_HEX)
      .expect(200);
  }, 30_000);

  it('returns 400 when change-pin with wrong old key', async () => {
    // The previous test left the user with NEW_CLIENT_KEY_HEX as the active key
    const wrongOldKey = 'ee'.repeat(32);

    const res = await request(app.getHttpServer())
      .post('/api/v1/encryption/change-pin')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .send({
        oldClientKey: wrongOldKey,
        newClientKey: 'ff'.repeat(32),
      })
      .expect(400);

    expect(res.body.code).toBe('ERR_ENCRYPTION_KEY_CHECK_FAILED');
  });

  it('vault-status reflects configured state', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/encryption/vault-status')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .expect(200);

    expect(typeof res.body.pinCodeConfigured).toBe('boolean');
    expect(typeof res.body.recoveryKeyConfigured).toBe('boolean');
    expect(typeof res.body.vaultCodeConfigured).toBe('boolean');
    // After previous tests, pin should be configured
    expect(res.body.pinCodeConfigured).toBe(true);
  });

  it('change-pin always generates recovery key and re-wraps on subsequent changes', async () => {
    // Current active key is NEW_CLIENT_KEY_HEX from earlier tests
    // Previous test already created a recovery key via PIN change

    // 1. Change PIN again — should always return a new recovery key
    const THIRD_CLIENT_KEY_HEX = 'dd'.repeat(32);
    const changePinRes = await request(app.getHttpServer())
      .post('/api/v1/encryption/change-pin')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .send({
        oldClientKey: NEW_CLIENT_KEY_HEX,
        newClientKey: THIRD_CLIENT_KEY_HEX,
      })
      .expect(200);

    expect(changePinRes.body.keyCheck).toBeTruthy();
    expect(changePinRes.body.recoveryKey).toBeTruthy();
    expect(changePinRes.body.recoveryKey).toMatch(
      /^[A-Z2-7]{4}(-[A-Z2-7]{4})+$/,
    );

    // 2. New key works
    await request(app.getHttpServer())
      .post('/api/v1/encryption/validate-key')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .send({ clientKey: THIRD_CLIENT_KEY_HEX })
      .expect(204);

    // 3. Old key fails
    const oldKeyRes = await request(app.getHttpServer())
      .post('/api/v1/encryption/validate-key')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .send({ clientKey: NEW_CLIENT_KEY_HEX })
      .expect(400);

    expect(oldKeyRes.body.code).toBe('ERR_ENCRYPTION_KEY_CHECK_FAILED');
  }, 30_000);

  it('Zod validation rejects malformed body in real app', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/encryption/change-pin')
      .set('Authorization', `Bearer ${user.authUser.accessToken}`)
      .send({ wrongField: 'value' })
      .expect(400);

    expect(res.body.code).toBe('ERR_ZOD_VALIDATION_FAILED');
  });

  it('denies a user JWT any direct write to its own key_check', async () => {
    const { error } = await user.client
      .from('user_encryption_key')
      .update({ key_check: 'bricked-by-attacker' })
      .eq('user_id', user.id);

    expect(error?.code).toBe('42501');

    const { data } = await db.admin
      .from('user_encryption_key')
      .select('key_check')
      .eq('user_id', user.id)
      .single();

    expect(data?.key_check).not.toBe('bricked-by-attacker');
  });

  it('denies a user JWT execution of the rekey RPC', async () => {
    const { error } = await user.client.rpc('rekey_user_encrypted_data', {
      p_user_id: user.id,
      p_payload: {},
      p_key_check: 'bricked-by-attacker',
    });

    expect(error?.code).toBe('42501');
  });

  it('schedules an account deletion only with the right key, and keeps the sign-in providers', async () => {
    const deleteAccount = (clientKey: string) =>
      request(app.getHttpServer())
        .delete('/api/v1/users/account')
        .set('Authorization', `Bearer ${user.authUser.accessToken}`)
        .set('X-Client-Key', clientKey);
    const appMetadata = async () =>
      (await db.admin.auth.admin.getUserById(user.id)).data.user!.app_metadata;
    const before = await appMetadata();
    expect(before).toMatchObject({ provider: 'email', providers: ['email'] });

    const refused = await deleteAccount(OLD_CLIENT_KEY_HEX).expect(400);

    expect(refused.body.code).toBe('ERR_ENCRYPTION_KEY_CHECK_FAILED');
    expect(await appMetadata()).toEqual(before);

    // The key left by the last change-pin above.
    const { body } = await deleteAccount('dd'.repeat(32)).expect(200);

    expect(await appMetadata()).toEqual({
      ...before,
      scheduledDeletionAt: body.scheduledDeletionAt,
    });
  });
});
