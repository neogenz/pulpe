import { Injectable } from '@nestjs/common';
import { type InfoLogger, InjectInfoLogger } from '@common/logger';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { SupabaseService } from '@modules/supabase/supabase.service';
import {
  fetchSideAccounts,
  type NamedSideAccount,
} from '@common/utils/side-accounts';
import {
  type SupportedCurrency,
  isAccountOffered,
  payDayOfMonthSchema,
  supportedCurrencySchema,
  supportedLocaleSchema,
} from 'pulpe-shared';
import type {
  UpdateUserProfileInput,
  UpdateUserSettingsInput,
  UserProfile,
  UserSettings,
} from '../../domain/user.entity';
import type { UserRepositoryPort } from '../../domain/ports/user-repository.port';

const DEFAULT_CURRENCY: SupportedCurrency = 'CHF';

interface SupabaseUserMetadata {
  firstName?: string;
  lastName?: string;
  payDayOfMonth?: number | null;
  currency?: string;
  showCurrencySelector?: boolean;
  /** Read-only rollout fallback; new locale writes use user_locale_preference. */
  locale?: string;
}

interface SupabaseUserShape {
  id: string;
  email?: string;
  app_metadata?: unknown;
  user_metadata?: SupabaseUserMetadata;
}

@Injectable()
export class SupabaseUserRepository implements UserRepositoryPort {
  constructor(
    private readonly authenticatedProvider: AuthenticatedSupabaseProvider,
    private readonly supabaseService: SupabaseService,
    @InjectInfoLogger(SupabaseUserRepository.name)
    private readonly logger: InfoLogger,
  ) {}

  /**
   * Service-role admin write: the JWT-scoped client carries the token only as a
   * header, with no SDK session, so `auth.updateUser()` fails before any
   * request. GoTrue merges `user_metadata` keys, so other keys are preserved.
   */
  async updateProfile(
    userId: string,
    input: UpdateUserProfileInput,
  ): Promise<UserProfile> {
    const serviceClient = this.supabaseService.getServiceRoleClient();
    const { data, error } = await serviceClient.auth.admin.updateUserById(
      userId,
      {
        user_metadata: {
          firstName: input.firstName,
          lastName: input.lastName,
        },
      },
    );

    if (error || !data.user) {
      throw new BusinessException(
        ERROR_DEFINITIONS.USER_PROFILE_UPDATE_FAILED,
        undefined,
        { operation: 'user.updateProfile', userId },
        { cause: error },
      );
    }

    return this.#toUserProfile(data.user as SupabaseUserShape);
  }

  /** Settings reads use only the current user's JWT-scoped client. */
  async findSettings(): Promise<UserSettings> {
    const user = await this.#fetchCurrentUser();
    const [locale, defaultAccountId] = await Promise.all([
      this.#findLocale(user),
      this.findDefaultAccountId(),
    ]);
    return this.#toUserSettings(user.user_metadata, locale, defaultAccountId);
  }

  async findDefaultAccountId(): Promise<string | null> {
    const { data, error } = await this.authenticatedProvider.client
      .from('user_default_account')
      .select('asset_id')
      .eq('user_id', this.authenticatedProvider.user.id)
      .maybeSingle();

    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.USER_FETCH_FAILED,
        undefined,
        { operation: 'user.findDefaultAccount' },
        { cause: error },
      );
    }
    return data?.asset_id ?? null;
  }

  async findSideAccounts(): Promise<NamedSideAccount[]> {
    try {
      return await fetchSideAccounts(this.authenticatedProvider.client);
    } catch (cause) {
      throw new BusinessException(
        ERROR_DEFINITIONS.USER_FETCH_FAILED,
        undefined,
        { operation: 'user.findSideAccounts' },
        { cause },
      );
    }
  }

  /**
   * Legacy budget settings still use user_metadata. Locale is application
   * data and is upserted through the JWT-scoped client with owner-only RLS.
   */
  async updateSettings(
    userId: string,
    patch: UpdateUserSettingsInput,
  ): Promise<UserSettings> {
    const currentUser = await this.#fetchCurrentUser();
    if (currentUser.id !== userId) {
      throw new BusinessException(
        ERROR_DEFINITIONS.USER_SETTINGS_UPDATE_FAILED,
        undefined,
        { operation: 'user.updateSettings', userId },
      );
    }

    const currentMetadata = currentUser.user_metadata ?? {};
    let locale = await this.#findLocale(currentUser);
    let updatedMetadata = currentMetadata;
    if (
      patch.payDayOfMonth !== undefined ||
      patch.currency !== undefined ||
      patch.showCurrencySelector !== undefined
    ) {
      updatedMetadata = await this.#updateLegacySettings(
        userId,
        currentMetadata,
        patch,
      );
    }

    if (patch.locale !== undefined) {
      locale = await this.#upsertLocale(userId, patch.locale);
    }

    // Absent = the stored default stays (installed apps never send it).
    const defaultAccountId =
      patch.defaultAccountId === undefined
        ? await this.findDefaultAccountId()
        : await this.#writeDefaultAccount(userId, patch.defaultAccountId);

    return this.#toUserSettings(updatedMetadata, locale, defaultAccountId);
  }

  /**
   * `null` deletes the row. An id must be an active asset of the caller (RLS
   * hides the others): archived or foreign is a 404, like the asset routes.
   * A separated account is refused with a 400: the default account is the
   * budget's.
   */
  async #writeDefaultAccount(
    userId: string,
    assetId: string | null,
  ): Promise<string | null> {
    const client = this.authenticatedProvider.client;
    const context = { operation: 'user.updateDefaultAccount', userId };

    if (assetId === null) {
      const { error } = await client
        .from('user_default_account')
        .delete()
        .eq('user_id', userId);
      if (error) {
        throw new BusinessException(
          ERROR_DEFINITIONS.USER_SETTINGS_UPDATE_FAILED,
          undefined,
          context,
          { cause: error },
        );
      }
      return null;
    }

    const { data: asset, error: assetError } = await client
      .from('asset')
      .select('id, direction, archived_at, separated_from_budget, currency')
      .eq('id', assetId)
      .eq('user_id', userId)
      .is('archived_at', null)
      .maybeSingle();
    if (assetError) {
      throw new BusinessException(
        ERROR_DEFINITIONS.USER_SETTINGS_UPDATE_FAILED,
        undefined,
        context,
        { cause: assetError },
      );
    }
    if (!asset) {
      throw new BusinessException(
        ERROR_DEFINITIONS.ASSET_NOT_FOUND,
        { id: assetId },
        context,
      );
    }

    const offered = isAccountOffered(
      [
        {
          id: asset.id,
          // The CHECK constraint on the table guarantees both values.
          direction: asset.direction as 'own' | 'owe',
          archivedAt: asset.archived_at,
          separatedFromBudget: asset.separated_from_budget,
          currency: asset.currency as SupportedCurrency,
        },
      ],
      { list: 'defaultAccount' },
      assetId,
    );
    if (!offered) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION,
        { rule: 'a separated account cannot be the default account' },
        context,
      );
    }

    const { error } = await client
      .from('user_default_account')
      .upsert(
        { user_id: userId, asset_id: assetId },
        { onConflict: 'user_id' },
      );
    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.USER_SETTINGS_UPDATE_FAILED,
        undefined,
        context,
        { cause: error },
      );
    }
    return assetId;
  }

  async #updateLegacySettings(
    userId: string,
    current: SupabaseUserMetadata,
    patch: UpdateUserSettingsInput,
  ): Promise<SupabaseUserMetadata> {
    const merged: SupabaseUserMetadata = {
      ...current,
      ...(patch.payDayOfMonth !== undefined && {
        payDayOfMonth: patch.payDayOfMonth,
      }),
      ...(patch.currency !== undefined && { currency: patch.currency }),
      ...(patch.showCurrencySelector !== undefined && {
        showCurrencySelector: patch.showCurrencySelector,
      }),
    };
    const serviceClient = this.supabaseService.getServiceRoleClient();
    const { data, error } = await serviceClient.auth.admin.updateUserById(
      userId,
      { user_metadata: merged },
    );
    if (error || !data.user) {
      throw new BusinessException(
        ERROR_DEFINITIONS.USER_SETTINGS_UPDATE_FAILED,
        undefined,
        { operation: 'user.updateSettings', userId },
        { cause: error },
      );
    }
    return (data.user as SupabaseUserShape).user_metadata ?? current;
  }

  /**
   * Schedule deletion via the service-role admin API. Idempotent: if the user
   * already has `scheduledDeletionAt`, returns it without writing.
   */
  async scheduleDeletion(
    userId: string,
  ): Promise<{ scheduledDeletionAt: string; alreadyScheduled: boolean }> {
    const currentMetadata = this.#normalizeAppMetadata(
      (await this.#fetchCurrentUser()).app_metadata,
    );
    const existing = currentMetadata.scheduledDeletionAt;
    if (typeof existing === 'string' && existing.length > 0) {
      return { scheduledDeletionAt: existing, alreadyScheduled: true };
    }

    const serviceClient = this.supabaseService.getServiceRoleClient();
    const scheduledDeletionAt = new Date().toISOString();
    const { error } = await serviceClient.auth.admin.updateUserById(userId, {
      app_metadata: { ...currentMetadata, scheduledDeletionAt },
    });

    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.USER_ACCOUNT_DELETION_FAILED,
        undefined,
        { operation: 'user.scheduleDeletion', userId },
        { cause: error },
      );
    }

    return { scheduledDeletionAt, alreadyScheduled: false };
  }

  /**
   * Service-role admin call to invalidate every active session bound to the
   * provided access token (`'global'` scope).
   */
  async signOutGlobally(accessToken: string): Promise<void> {
    const serviceClient = this.supabaseService.getServiceRoleClient();
    const { error } = await serviceClient.auth.admin.signOut(
      accessToken,
      'global',
    );

    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.USER_ACCOUNT_DELETION_FAILED,
        undefined,
        { operation: 'user.signOutGlobally' },
        { cause: error },
      );
    }
  }

  async #fetchCurrentUser(): Promise<SupabaseUserShape> {
    const supabase = this.authenticatedProvider.client;
    const { data, error } = await supabase.auth.getUser();

    if (error || !data.user) {
      throw new BusinessException(
        ERROR_DEFINITIONS.USER_FETCH_FAILED,
        undefined,
        { operation: 'user.fetchCurrentMetadata' },
        { cause: error },
      );
    }

    return data.user as SupabaseUserShape;
  }

  async #findLocale(user: SupabaseUserShape) {
    const { data, error } = await this.authenticatedProvider.client
      .from('user_locale_preference')
      .select('locale')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.USER_FETCH_FAILED,
        undefined,
        { operation: 'user.findLocale' },
        { cause: error },
      );
    }

    return this.#parseLocale(data?.locale ?? user.user_metadata?.locale);
  }

  async #upsertLocale(
    userId: string,
    locale: NonNullable<UserSettings['locale']>,
  ) {
    const { data, error } = await this.authenticatedProvider.client
      .from('user_locale_preference')
      .upsert({ user_id: userId, locale }, { onConflict: 'user_id' })
      .select('locale')
      .single();

    if (error || !data) {
      throw new BusinessException(
        ERROR_DEFINITIONS.USER_SETTINGS_UPDATE_FAILED,
        undefined,
        { operation: 'user.updateLocale', userId },
        { cause: error },
      );
    }

    return this.#parseLocale(data.locale);
  }

  #normalizeAppMetadata(value: unknown): Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  }

  #toUserProfile(user: SupabaseUserShape): UserProfile {
    return {
      id: user.id,
      email: user.email ?? '',
      ...(user.user_metadata?.firstName && {
        firstName: user.user_metadata.firstName,
      }),
      ...(user.user_metadata?.lastName && {
        lastName: user.user_metadata.lastName,
      }),
    };
  }

  #toUserSettings(
    metadata: SupabaseUserMetadata | undefined,
    locale: UserSettings['locale'],
    defaultAccountId: string | null,
  ): UserSettings {
    const rawPayDay = metadata?.payDayOfMonth;
    const parsedPayDay = payDayOfMonthSchema.safeParse(rawPayDay);
    const payDayOfMonth = parsedPayDay.success
      ? (parsedPayDay.data ?? null)
      : null;

    const rawCurrency = metadata?.currency;
    const parsedCurrency = supportedCurrencySchema.safeParse(rawCurrency);
    const currency = parsedCurrency.success
      ? parsedCurrency.data
      : DEFAULT_CURRENCY;

    if (!parsedCurrency.success && rawCurrency !== undefined) {
      this.logger.warn(
        { rawCurrency },
        'Invalid currency in user_metadata, falling back to default',
      );
    }

    return {
      payDayOfMonth,
      currency,
      showCurrencySelector: metadata?.showCurrencySelector === true,
      ...(locale !== undefined && { locale }),
      defaultAccountId,
    };
  }

  #parseLocale(rawLocale: unknown): UserSettings['locale'] {
    if (rawLocale === undefined) return undefined;

    const parsedLocale = supportedLocaleSchema.safeParse(rawLocale);
    if (!parsedLocale.success) {
      this.logger.warn(
        { rawLocale },
        'Invalid persisted locale, ignoring server preference',
      );
      return undefined;
    }
    return parsedLocale.data;
  }
}
