import { expect, it } from 'bun:test';
import {
  describeWithDatabase,
  type DatabaseUser,
} from '@/test/integration-harness';
import { createMockPinoLogger } from '@/test/test-mocks';
import { fakeEncryption } from '@/test/fake-encryption';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type { CurrencyService } from '@modules/currency/currency.service';
import type { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import { CreateTemplateUseCase } from './application/create-template.use-case';
import { DuplicateTemplateUseCase } from './application/duplicate-template.use-case';
import { SupabaseBudgetTemplateRepository } from './infrastructure/persistence/supabase-budget-template.repository';

const repositoryOf = (userId: string, client: DatabaseUser['client']) =>
  new SupabaseBudgetTemplateRepository(
    { client, user: { id: userId } } as AuthenticatedSupabaseProvider,
    fakeEncryption(),
  );

describeWithDatabase('a template and its lines belong to one user', (db) => {
  it('answers "not found" to anyone else', async () => {
    const [owner, other] = [await db.user(), await db.user()];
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
    for (const client of [other.client, db.admin]) {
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

describeWithDatabase('a user keeps at most five templates', (db) => {
  it('refuses the sixth, created or copied, and keeps the current default', async () => {
    const { id, client, authUser: user } = await db.user();
    const repo = repositoryOf(id, client);
    const logger = createMockPinoLogger();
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
