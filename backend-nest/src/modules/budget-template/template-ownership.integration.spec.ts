import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { Buffer } from 'node:buffer';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  ensureSupabaseAvailable,
  type SupabaseEnv,
} from '@/test/local-supabase';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type { Database } from '@/types/database.types';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { InfoLogger } from '@common/logger';
import type { CurrencyService } from '@modules/currency/currency.service';
import type { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import { CreateTemplateUseCase } from './application/create-template.use-case';
import { DuplicateTemplateUseCase } from './application/duplicate-template.use-case';
import { SupabaseBudgetTemplateRepository } from './infrastructure/persistence/supabase-budget-template.repository';

let env: SupabaseEnv | null = null;
let admin: SupabaseClient<Database>;
const userIds: string[] = [];

async function makeUser() {
  const credentials = {
    email: `tpl-owner-${crypto.randomUUID()}@test.local`,
    password: 'test-password-123',
  };
  const { data, error } = await admin.auth.admin.createUser({
    ...credentials,
    email_confirm: true,
  });
  if (error) throw error;
  userIds.push(data.user.id);
  const client = createClient<Database>(env!.apiUrl, env!.anonKey);
  const signIn = await client.auth.signInWithPassword(credentials);
  if (signIn.error) throw signIn.error;
  return { id: data.user.id, client };
}

const repositoryOf = (userId: string, client: SupabaseClient<Database>) =>
  new SupabaseBudgetTemplateRepository(
    {
      client,
      user: { id: userId },
    } as unknown as AuthenticatedSupabaseProvider,
    {
      getDekFor: async () => Buffer.alloc(32),
      ensureUserDEK: async () => Buffer.alloc(32),
      decryptRowAmountFields: (row: object) => ({
        ...row,
        amount: 10,
        original_amount: null,
      }),
    } as unknown as EncryptionPort,
  );

beforeAll(async () => {
  env = await ensureSupabaseAvailable().catch(() => null);
  if (env) admin = createClient<Database>(env.apiUrl, env.serviceRoleKey);
});

afterAll(async () => {
  for (const id of userIds) await admin.auth.admin.deleteUser(id);
});

describe('a template and its lines belong to one user', () => {
  it('answers "not found" to anyone else', async () => {
    if (!env) return;
    const [owner, other] = [await makeUser(), await makeUser()];
    const template = await owner.client
      .from('template')
      .insert({ user_id: owner.id, name: 'Mois', description: '' })
      .select('id')
      .single();
    const templateId = template.data!.id;
    const line = await owner.client
      .from('template_line')
      .insert({
        template_id: templateId,
        name: 'Loyer',
        amount: 'enc',
        kind: 'expense',
        recurrence: 'fixed',
        description: '',
      })
      .select('id')
      .single();
    const lineId = line.data!.id;

    const own = repositoryOf(owner.id, owner.client);
    expect((await own.validateAccess(templateId, owner.id)).id).toBe(
      templateId,
    );
    expect((await own.findLineById(lineId)).id).toBe(lineId);

    // The service role skips row level security: only the owner filter of the
    // query is left to refuse.
    for (const client of [other.client, admin]) {
      const foreign = repositoryOf(other.id, client);
      await expect(
        foreign.validateAccess(templateId, other.id),
      ).rejects.toMatchObject({ code: 'ERR_TEMPLATE_NOT_FOUND', status: 404 });
      await expect(foreign.findLineById(lineId)).rejects.toMatchObject({
        code: 'ERR_TEMPLATE_LINE_NOT_FOUND',
        status: 404,
      });
    }
  });
});

describe('a user keeps at most five templates', () => {
  it('refuses the sixth, created or copied, and keeps the current default', async () => {
    if (!env) return;
    const { id, client } = await makeUser();
    const repo = repositoryOf(id, client);
    const user = { id } as AuthenticatedUser;
    const logger = { info: () => undefined } as unknown as InfoLogger;
    const create = new CreateTemplateUseCase(
      repo,
      {} as SupabaseUserRepository,
      {} as CurrencyService,
      logger,
    );
    const dto = { name: 'Mois', description: '', isDefault: true, lines: [] };
    const current = await create.execute(dto, user);
    for (let i = 0; i < 4; i++) {
      await create.execute({ ...dto, isDefault: false }, user);
    }

    const refusal = {
      code: 'ERR_TEMPLATE_LIMIT_EXCEEDED',
      details: { limit: 5 },
    };
    await expect(
      create.execute({ ...dto, isDefault: false }, user),
    ).rejects.toMatchObject(refusal);
    await expect(
      new DuplicateTemplateUseCase(repo, logger).execute(
        current.template.id,
        'Copie',
        user,
      ),
    ).rejects.toMatchObject(refusal);
    await expect(create.execute(dto, user)).rejects.toMatchObject(refusal);
    expect(await repo.findDefaultTemplateId(id)).toBe(current.template.id);
    expect(await repo.findAllForUser(id)).toHaveLength(5);
  });
});
