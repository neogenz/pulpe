import { Inject, Injectable } from '@nestjs/common';
import type { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import {
  fetchSideAccounts,
  type NamedSideAccount,
} from '@common/utils/side-accounts';
import { BusinessException } from '@common/exceptions/business.exception';
import { parseRpcPayload } from '@common/utils/rpc-payload';
import { queryFailed } from '@common/exceptions/query-failed';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import {
  ENCRYPTION_PORT,
  type EncryptionPort,
} from '@modules/encryption/domain/ports/encryption.port';
import { definedOnly, encryptMoneyColumns } from '@common/utils/row-encoders';
import { toTemplateLine } from '@common/utils/row-decoders';
import { throwIfLineLinkRefused } from '@common/utils/line-link';
import { updateTaggedEntity } from '@common/utils/tag-links.util';
import type { BudgetTemplateUpdate } from 'pulpe-shared';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type {
  BudgetTemplate,
  BulkTemplateLineOperationsInput,
  CreateTemplateWithLinesInput,
  MonthlyBudgetRow,
  TemplateLine,
  TemplateLineCreateInput,
  TemplateLineRow,
  TemplateLineRpcUpdate,
  TemplateLineUpdatePatch,
  TemplateRow,
  TemplateUsageBudget,
  TemplateWithLines,
  BulkTemplateLineOperationsRepoResult,
} from '../../domain/budget-template.entity';
import {
  applyTemplateLineOperationsListSchema,
  bulkReplaceTemplateLineTagsListSchema,
  createTemplateLinesRpcPayloadSchema,
} from './schemas/rpc-payload.schemas';

/** Template line row with its embedded tag junction (PUL-18). */
type TemplateLineRowWithTags = TemplateLineRow & {
  template_line_tag?: { tag_id: string }[];
};

/** What `create_template_with_lines` answers. */
type CreatedTemplateRow = TemplateRow & {
  template_lines: (TemplateLineRow & { tag_ids: string[] })[];
};

/** Select list embedding the tag junction so every read maps to tagIds. */
const TEMPLATE_LINE_WITH_TAGS_SELECT = '*, template_line_tag(tag_id)';

const INVALID_RPC_PAYLOAD = { reason: 'Invalid RPC payload structure' };

@Injectable()
export class SupabaseBudgetTemplateRepository {
  constructor(
    private readonly supabaseProvider: AuthenticatedSupabaseProvider,
    @Inject(ENCRYPTION_PORT) private readonly encryption: EncryptionPort,
    @InjectPinoLogger(SupabaseBudgetTemplateRepository.name)
    private readonly logger: InfoLogger,
  ) {}

  async findAllForUser(userId: string): Promise<BudgetTemplate[]> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('template')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.TEMPLATE_FETCH_FAILED, error, {
        operation: 'findAllForUser',
      });
    }

    return (data ?? []).map((row) => this.toTemplateEntity(row));
  }

  /** Someone else's template is not found, like a missing one. */
  async validateAccess(id: string, userId: string): Promise<BudgetTemplate> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('template')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .single();

    if (error || !data) {
      throw queryFailed(
        ERROR_DEFINITIONS.TEMPLATE_NOT_FOUND,
        error,
        { operation: 'validateAccess', entityId: id },
        { id },
      );
    }

    return this.toTemplateEntity(data);
  }

  async countForUser(userId: string): Promise<number> {
    const supabase = this.supabaseProvider.client;
    const { count, error } = await supabase
      .from('template')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId);

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.TEMPLATE_FETCH_FAILED, error, {
        operation: 'countForUser',
      });
    }

    return count ?? 0;
  }

  /** PUL-17: id of the template flagged `is_default`, or null if the user has none. */
  async findDefaultTemplateId(userId: string): Promise<string | null> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('template')
      .select('id')
      .eq('user_id', userId)
      .eq('is_default', true)
      .maybeSingle();

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.TEMPLATE_FETCH_FAILED, error, {
        operation: 'findDefaultTemplateId',
      });
    }

    return data?.id ?? null;
  }

  async resetDefaultTemplates(
    userId: string,
    exceptId: string | null,
  ): Promise<void> {
    const supabase = this.supabaseProvider.client;
    let query = supabase
      .from('template')
      .update({ is_default: false })
      .eq('user_id', userId)
      .eq('is_default', true);

    if (exceptId) {
      query = query.neq('id', exceptId);
    }

    const { error } = await query;

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.TEMPLATE_UPDATE_FAILED, error, {
        operation: 'resetDefaultTemplates',
      });
    }
  }

  async update(
    id: string,
    patch: BudgetTemplateUpdate,
  ): Promise<BudgetTemplate> {
    const supabase = this.supabaseProvider.client;
    const { data: result, error } = await supabase
      .from('template')
      .update(
        definedOnly({
          name: patch.name,
          description: patch.description,
          is_default: patch.isDefault,
        }),
      )
      .eq('id', id)
      .select()
      .single();

    if (error || !result) {
      throw queryFailed(
        ERROR_DEFINITIONS.TEMPLATE_NOT_FOUND,
        error,
        { operation: 'update', entityId: id },
        { id },
      );
    }

    return this.toTemplateEntity(result);
  }

  async delete(id: string): Promise<void> {
    const supabase = this.supabaseProvider.client;
    const { error } = await supabase.from('template').delete().eq('id', id);

    if (error) {
      throw queryFailed(
        ERROR_DEFINITIONS.TEMPLATE_NOT_FOUND,
        error,
        { operation: 'delete', entityId: id },
        { id },
      );
    }
  }

  /** Every account of the caller, archived ones included, with its side. */
  async findSideAccounts(): Promise<NamedSideAccount[]> {
    try {
      return await fetchSideAccounts(
        this.supabaseProvider.client,
        this.supabaseProvider.user.id,
      );
    } catch (cause) {
      throw queryFailed(ERROR_DEFINITIONS.TEMPLATE_FETCH_FAILED, cause, {
        operation: 'findSideAccounts',
      });
    }
  }

  async findLinesByTemplateId(templateId: string): Promise<TemplateLine[]> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('template_line')
      .select(TEMPLATE_LINE_WITH_TAGS_SELECT)
      .eq('template_id', templateId)
      .order('name', { ascending: true });

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.TEMPLATE_FETCH_FAILED, error, {
        operation: 'findLinesByTemplateId',
        entityId: templateId,
      });
    }

    if (!data?.length) return [];
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return data.map((row) => this.toEntity(row, dek));
  }

  async insertLine({
    templateId,
    ...input
  }: TemplateLineCreateInput & {
    templateId: string;
  }): Promise<TemplateLine> {
    const lineId = randomUUID();
    const { createdLines } = await this.bulkApplyTemplateLineOperations(
      {
        templateId,
        budgetIds: [],
        deleteIds: [],
        updatedLines: [],
        createdLines: [{ ...input, id: lineId }],
      },
      'insertLine',
    );
    const line = createdLines[0];
    if (line) return line;

    this.logger.warn(
      { operation: 'insertLine.refetch', entityId: lineId },
      'Atomic template line insert returned no row',
    );
    throw new BusinessException(
      ERROR_DEFINITIONS.TEMPLATE_LINE_FETCH_FAILED,
      undefined,
      { operation: 'insertLine.refetch', entityId: lineId },
    );
  }

  /** Someone else's line is not found, like a missing one. */
  async findLineById(lineId: string): Promise<TemplateLine> {
    const { client, user } = this.supabaseProvider;
    const { data, error } = await client
      .from('template_line')
      .select('*, template!inner(user_id), template_line_tag(tag_id)')
      .eq('id', lineId)
      .eq('template.user_id', user.id)
      .single();

    if (error || !data) {
      throw queryFailed(
        ERROR_DEFINITIONS.TEMPLATE_LINE_NOT_FOUND,
        error,
        { operation: 'findLineById', entityId: lineId },
        { id: lineId },
      );
    }

    return this.toEntity(data, await this.encryption.getDekFor(user));
  }

  async updateLine(
    lineId: string,
    patch: TemplateLineUpdatePatch,
  ): Promise<TemplateLine> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;
    const encryptionKey = await this.encryption.ensureUserDEK(
      user.id,
      user.clientKey,
    );
    const updateRow = this.toLineColumns(patch, encryptionKey);

    if (patch.tagIds !== undefined) {
      const row = await updateTaggedEntity(
        supabase.rpc('update_template_line_with_tags', {
          p_template_line_id: lineId,
          p_patch: updateRow,
          p_tag_ids: patch.tagIds,
        }),
        {
          entityId: lineId,
          operation: 'updateLine',
          resource: 'template_line',
          parentNotFoundMessage: 'Template line not found',
          notFoundErrorDef: ERROR_DEFINITIONS.TEMPLATE_LINE_NOT_FOUND,
          fallbackErrorDef: ERROR_DEFINITIONS.TEMPLATE_LINE_UPDATE_FAILED,
        },
      );
      const dek = await this.encryption.getDekFor(user);
      return { ...this.toEntity(row, dek), tagIds: patch.tagIds };
    }

    const query = Object.keys(updateRow).length
      ? supabase
          .from('template_line')
          .update(updateRow)
          .eq('id', lineId)
          .select(TEMPLATE_LINE_WITH_TAGS_SELECT)
          .single()
      : supabase
          .from('template_line')
          .select(TEMPLATE_LINE_WITH_TAGS_SELECT)
          .eq('id', lineId)
          .single();

    const { data, error } = await query;

    if (error || !data) {
      throwIfLineLinkRefused(error, {
        operation: 'updateLine',
        entityId: lineId,
      });
      throw queryFailed(
        ERROR_DEFINITIONS.TEMPLATE_LINE_NOT_FOUND,
        error,
        { operation: 'updateLine', entityId: lineId },
        { id: lineId },
      );
    }

    const dek = await this.encryption.getDekFor(user);
    return this.toEntity(data, dek);
  }

  async deleteLine(lineId: string): Promise<void> {
    const supabase = this.supabaseProvider.client;
    const { error } = await supabase
      .from('template_line')
      .delete()
      .eq('id', lineId);

    if (error) {
      throw queryFailed(
        ERROR_DEFINITIONS.TEMPLATE_LINE_NOT_FOUND,
        error,
        { operation: 'deleteLine', entityId: lineId },
        { id: lineId },
      );
    }
  }

  async fetchTemplateBudgets(
    templateId: string,
  ): Promise<TemplateUsageBudget[]> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('monthly_budget')
      .select('id, month, year, description')
      .eq('template_id', templateId)
      .order('year', { ascending: false })
      .order('month', { ascending: false });

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.BUDGET_FETCH_FAILED, error, {
        operation: 'fetchTemplateBudgets',
        entityId: templateId,
      });
    }

    return (data ?? []) as TemplateUsageBudget[];
  }

  async fetchFutureBudgets(
    templateId: string,
    userId: string,
    currentPeriod: { year: number; month: number },
  ): Promise<Pick<MonthlyBudgetRow, 'id' | 'month' | 'year'>[]> {
    const supabase = this.supabaseProvider.client;
    const { year, month } = currentPeriod;
    const futureFilter = `year.gt.${year},and(year.eq.${year},month.gte.${month})`;

    const { data, error } = await supabase
      .from('monthly_budget')
      .select('id, month, year')
      .eq('template_id', templateId)
      .eq('user_id', userId)
      .or(futureFilter);

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.BUDGET_FETCH_FAILED, error, {
        operation: 'fetchFutureBudgets',
        entityId: templateId,
      });
    }

    return (data ?? []) as Pick<MonthlyBudgetRow, 'id' | 'month' | 'year'>[];
  }

  async createTemplateWithLines(
    input: CreateTemplateWithLinesInput,
  ): Promise<TemplateWithLines> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;

    const encryptionKey = await this.encryption.ensureUserDEK(
      user.id,
      user.clientKey,
    );
    const validated = parseRpcPayload(
      createTemplateLinesRpcPayloadSchema,
      input.lines.map((line) => ({
        ...this.toLineColumns(line, encryptionKey),
        tag_ids: line.tagIds ?? [],
      })),
      ERROR_DEFINITIONS.TEMPLATE_CREATE_FAILED,
      { operation: 'createTemplateWithLines' },
      INVALID_RPC_PAYLOAD,
    );

    const { data, error } = await supabase.rpc('create_template_with_lines', {
      p_user_id: input.userId,
      p_name: input.name,
      p_description: input.description,
      p_is_default: input.isDefault,
      p_lines: validated as never,
    });

    if (error) {
      this.throwIfTemplateLimitExceeded(error);
      throwIfLineLinkRefused(error, { operation: 'createTemplateWithLines' });
      this.throwIfTagLinkDenied(error, 'createTemplateWithLines');
      if (error.code === '23503' || error.code === '42501') {
        throw queryFailed(ERROR_DEFINITIONS.TAG_NOT_FOUND, error, {
          operation: 'createTemplateWithLines',
        });
      }
      throw error;
    }

    if (!data) {
      throw new BusinessException(ERROR_DEFINITIONS.TEMPLATE_CREATE_FAILED);
    }

    const created = data as unknown as CreatedTemplateRow;
    return {
      template: this.toTemplateEntity(created),
      lines: created.template_lines
        .map((row) => ({
          ...this.toEntity(row, encryptionKey),
          tagIds: row.tag_ids,
        }))
        // The order `findLinesByTemplateId` gives the same lines.
        .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    };
  }

  private throwIfTemplateLimitExceeded(error: unknown): void {
    const message = (error as { message?: string })?.message ?? '';
    if (message.includes('TEMPLATE_LIMIT_EXCEEDED')) {
      throw queryFailed(
        ERROR_DEFINITIONS.TEMPLATE_LIMIT_EXCEEDED,
        error,
        { operation: 'createTemplateWithLines' },
        { limit: 5 },
      );
    }
  }

  private throwIfTagLinkDenied(error: unknown, operation: string): void {
    const { code, message } = (error ?? {}) as {
      code?: string;
      message?: string;
    };
    if (code === 'P0001' && message?.includes('Tag access denied')) {
      throw queryFailed(ERROR_DEFINITIONS.TAG_NOT_FOUND, error, { operation });
    }
  }

  private throwBulkOperationError(
    error: { code?: string },
    taggedLineIds: string[],
    operation = 'bulkApplyTemplateLineOperations',
  ): never {
    throwIfLineLinkRefused(error, { operation });
    this.throwIfTagLinkDenied(error, operation);

    const loggingContext = { operation, entityIds: taggedLineIds };
    if (error.code === '23503' || error.code === '42501') {
      throw queryFailed(ERROR_DEFINITIONS.TAG_NOT_FOUND, error, loggingContext);
    }
    throw queryFailed(
      operation === 'insertLine'
        ? ERROR_DEFINITIONS.TEMPLATE_CREATE_FAILED
        : ERROR_DEFINITIONS.TEMPLATE_UPDATE_FAILED,
      error,
      loggingContext,
    );
  }

  async bulkApplyTemplateLineOperations(
    input: BulkTemplateLineOperationsInput,
    operation = 'bulkApplyTemplateLineOperations',
  ): Promise<BulkTemplateLineOperationsRepoResult> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;

    const payloadErrorDefinition =
      operation === 'insertLine'
        ? ERROR_DEFINITIONS.TEMPLATE_CREATE_FAILED
        : ERROR_DEFINITIONS.TEMPLATE_UPDATE_FAILED;

    const encryptionKey = await this.encryption.ensureUserDEK(
      user.id,
      user.clientKey,
    );
    const updatedLinesPayload = parseRpcPayload(
      applyTemplateLineOperationsListSchema,
      this.toApplyRpcLines(input.updatedLines, encryptionKey),
      payloadErrorDefinition,
      { operation: `${operation}.updated` },
      INVALID_RPC_PAYLOAD,
    );
    const createdLinesPayload = parseRpcPayload(
      applyTemplateLineOperationsListSchema,
      this.toApplyRpcLines(input.createdLines, encryptionKey),
      payloadErrorDefinition,
      { operation: `${operation}.created` },
      INVALID_RPC_PAYLOAD,
    );

    const taggedLines = [...input.updatedLines, ...input.createdLines].filter(
      (line) => line.tagIds !== undefined,
    );
    const tagPairs = parseRpcPayload(
      bulkReplaceTemplateLineTagsListSchema,
      taggedLines.map((line) => ({
        template_line_id: line.id,
        tag_ids: line.tagIds ?? [],
      })),
      payloadErrorDefinition,
      { operation: `${operation}.tags` },
      INVALID_RPC_PAYLOAD,
    );

    const { data, error } = await supabase.rpc(
      'apply_template_line_operations_with_tags',
      {
        p_template_id: input.templateId,
        p_budget_ids: input.budgetIds,
        p_delete_ids: input.deleteIds,
        p_updated_lines: updatedLinesPayload,
        p_created_lines: createdLinesPayload,
        p_line_tag_pairs: tagPairs,
      },
    );

    if (error) {
      this.throwBulkOperationError(
        error,
        taggedLines.map((line) => line.id),
        operation,
      );
    }

    const affectedBudgetIds = Array.isArray(data)
      ? (data.filter((id): id is string => Boolean(id)) as string[])
      : [];

    const writtenIds = [
      ...input.updatedLines.map((line) => line.id),
      ...input.createdLines.map((line) => line.id),
    ];

    if (writtenIds.length === 0) {
      return { affectedBudgetIds, updatedLines: [], createdLines: [] };
    }

    const { data: rows, error: fetchError } = await supabase
      .from('template_line')
      .select(TEMPLATE_LINE_WITH_TAGS_SELECT)
      .in('id', writtenIds);

    if (fetchError || !rows) {
      throw queryFailed(
        ERROR_DEFINITIONS.TEMPLATE_LINE_FETCH_FAILED,
        fetchError,
        { operation: `${operation}.refetch` },
      );
    }

    const dek = await this.encryption.getDekFor(user);
    const byId = new Map<string, TemplateLine>(
      rows.map((row) => [row.id, this.toEntity(row, dek)]),
    );

    const updatedLines = input.updatedLines
      .map((line) => byId.get(line.id))
      .filter((line): line is TemplateLine => Boolean(line));
    const createdLines = input.createdLines
      .map((line) => byId.get(line.id))
      .filter((line): line is TemplateLine => Boolean(line));

    return { affectedBudgetIds, updatedLines, createdLines };
  }

  private toTemplateEntity(row: TemplateRow): BudgetTemplate {
    return {
      id: row.id,
      userId: row.user_id ?? undefined,
      name: row.name,
      description: row.description ?? undefined,
      isDefault: row.is_default,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private toEntity(row: TemplateLineRowWithTags, dek: Buffer): TemplateLine {
    return toTemplateLine(this.encryption.decryptRowAmountFields(row, dek));
  }

  private toApplyRpcLines(lines: TemplateLineRpcUpdate[], dek: Buffer) {
    return lines.map((line) => ({
      id: line.id,
      ...definedOnly({ excluded_budget_ids: line.excludedBudgetIds }),
      ...this.toLineColumns(line, dek),
    }));
  }

  /** Only the columns the line names: an absent one is left as it is by an update. */
  private toLineColumns(line: TemplateLineUpdatePatch, dek: Buffer) {
    return {
      ...definedOnly({
        name: line.name,
        kind: line.kind,
        recurrence: line.recurrence,
        description: line.description,
        savings_goal_id: line.savingsGoalId,
        asset_id: line.assetId,
        account_id: line.accountId,
      }),
      ...encryptMoneyColumns(this.encryption, line, dek),
    };
  }
}
