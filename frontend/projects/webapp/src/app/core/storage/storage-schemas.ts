import * as z from 'zod';
import {
  onboardingTransactionSchema,
  PAY_DAY_MAX,
  supportedCurrencySchema,
  supportedLocaleSchema,
} from 'pulpe-shared';
import { isValidClientKeyHex } from '../encryption/crypto.utils';
import { STORAGE_KEYS, type StorageKey } from './storage-keys';

export const completeProfileDraftSchema = z.object({
  version: z.literal(1),
  currentStep: z.union([z.literal(1), z.literal(2)]),
  currency: supportedCurrencySchema,
  firstName: z.string().max(50).catch(''),
  monthlyIncome: z.number().finite().nonnegative().nullable().catch(null),
  housingCosts: z.number().finite().nonnegative().nullable().catch(null),
  healthInsurance: z.number().finite().nonnegative().nullable().catch(null),
  phonePlan: z.number().finite().nonnegative().nullable().catch(null),
  internetPlan: z.number().finite().nonnegative().nullable().catch(null),
  transportCosts: z.number().finite().nonnegative().nullable().catch(null),
  leasingCredit: z.number().finite().nonnegative().nullable().catch(null),
  payDayOfMonth: z
    .number()
    .int()
    .min(1)
    .max(PAY_DAY_MAX)
    .nullable()
    .catch(null),
  customTransactions: z
    .array(
      onboardingTransactionSchema.extend({
        __suggestionId: z.string().min(1).optional(),
        id: z.string().min(1).optional(),
      }),
    )
    .max(50)
    .catch([]),
});

export type CompleteProfileDraft = z.infer<typeof completeProfileDraftSchema>;

export const freeAccountsSchema = z.array(
  z.object({ name: z.string().min(1).max(60), side: z.enum(['own', 'owe']) }),
);
export type FreeAccount = z.infer<typeof freeAccountsSchema>[number];

const feedbackPromptStateSchema = z.object({
  activeDayCount: z.number().int().nonnegative(),
  lastActiveDay: z.string().nullable(),
  lastPromptedAtActiveDayCount: z.number().int().nonnegative().nullable(),
  promptCount: z.number().int().nonnegative(),
  hasSubmitted: z.boolean(),
});
export type FeedbackPromptState = z.infer<typeof feedbackPromptStateSchema>;

interface StorageEntryConfig {
  schema: z.ZodType;
  /** 'user' is cleared at sign-out, 'app' stays on the device. */
  scope: 'user' | 'app';
  /** 'session' is gone when the tab closes. */
  storage: 'local' | 'session';
}

/** What each key holds, where, and whether it outlives the account. */
export const STORAGE_SCHEMAS = {
  [STORAGE_KEYS.BUDGET_DESKTOP_VIEW]: {
    schema: z.string(),
    scope: 'user',
    storage: 'local',
  },

  [STORAGE_KEYS.BUDGET_SHOW_ONLY_UNCHECKED]: {
    schema: z.boolean(),
    scope: 'user',
    storage: 'local',
  },

  [STORAGE_KEYS.DASHBOARD_OUTLOOK_EXPANDED]: {
    schema: z.boolean(),
    scope: 'user',
    storage: 'local',
  },

  [STORAGE_KEYS.NET_WORTH_COLLAPSED_TYPES]: {
    schema: z.array(z.string()),
    scope: 'user',
    storage: 'local',
  },
  // Scope 'app': like iOS and Android, the explainer opens by itself once per
  // device, so a sign-out must not bring it back.
  [STORAGE_KEYS.NET_WORTH_INTRO_SEEN]: {
    schema: z.boolean(),
    scope: 'app',
    storage: 'local',
  },
  // Same reasoning as the « Mon patrimoine » explainer: once per device.
  [STORAGE_KEYS.RECONCILE_GUIDE_SEEN]: {
    schema: z.boolean(),
    scope: 'app',
    storage: 'local',
  },
  [STORAGE_KEYS.SEPARATED_GUIDE_SEEN]: {
    schema: z.boolean(),
    scope: 'app',
    storage: 'local',
  },

  // Scope 'user': account names belong to the person, a sign-out clears them.
  [STORAGE_KEYS.RECONCILE_FREE_ACCOUNTS]: {
    schema: freeAccountsSchema,
    scope: 'user',
    storage: 'local',
  },

  [STORAGE_KEYS.DASHBOARD_POINTING_LEARNED]: {
    schema: z.boolean(),
    scope: 'user',
    storage: 'local',
  },

  [STORAGE_KEYS.FIRST_TRANSACTION_RECORDED]: {
    schema: z.boolean(),
    scope: 'user',
    storage: 'local',
  },

  [STORAGE_KEYS.DASHBOARD_MONTH_RECAP_SEEN]: {
    schema: z.string().regex(/^\d{4}-\d{2}$/),
    scope: 'user',
    storage: 'local',
  },

  // Scope 'app': an invitation hidden on this phone stays hidden after a
  // sign-out, it is about the device, not the account.
  [STORAGE_KEYS.ANDROID_BETA_INVITE_DISMISSED]: {
    schema: z.boolean(),
    scope: 'app',
    storage: 'local',
  },

  // Currency snapshot for bootstrap locale selection (device-level, preserved across sessions)
  [STORAGE_KEYS.SETTINGS_CURRENCY]: {
    schema: supportedCurrencySchema,
    scope: 'app',
    storage: 'local',
  },

  // Language snapshot. Scope 'app' is load-bearing: under 'user' the key would
  // be purged on logout and the sign-in screen would fall back to French right
  // after someone chose another language.
  [STORAGE_KEYS.SETTINGS_LANGUAGE]: {
    schema: supportedLocaleSchema,
    scope: 'app',
    storage: 'local',
  },

  // Short-lived onboarding recovery. Financial drafts must never persist
  // beyond the current browser session.
  [STORAGE_KEYS.COMPLETE_PROFILE_DRAFT]: {
    schema: completeProfileDraftSchema,
    scope: 'user',
    storage: 'session',
  },

  // Vault client keys - hex string representing the AES-256 key
  // Session storage is cleared when tab closes, local persists with "remember device"
  [STORAGE_KEYS.VAULT_CLIENT_KEY_SESSION]: {
    schema: z.string().refine(isValidClientKeyHex, {
      message: 'Invalid client key hex format',
    }),
    scope: 'user',
    storage: 'session',
  },
  [STORAGE_KEYS.VAULT_CLIENT_KEY_LOCAL]: {
    schema: z.string().refine(isValidClientKeyHex, {
      message: 'Invalid client key hex format',
    }),
    scope: 'app',
    storage: 'local',
  },

  // Vault key validation cache — timestamp of last server validation (session-scoped)
  [STORAGE_KEYS.VAULT_KEY_VALIDATED_AT]: {
    schema: z.number().int().positive(),
    scope: 'user',
    storage: 'session',
  },

  // Written before the OAuth redirect, read back on the return.
  [STORAGE_KEYS.PENDING_SIGNUP_METHOD]: {
    schema: z.string(),
    scope: 'user',
    storage: 'session',
  },

  [STORAGE_KEYS.PAGE_RELOAD_COOLDOWN]: {
    schema: z.string(),
    scope: 'user',
    storage: 'session',
  },
  [STORAGE_KEYS.CHUNK_RELOAD_GUARD]: {
    schema: z.string(),
    scope: 'user',
    storage: 'session',
  },

  [STORAGE_KEYS.TOUR_INTRO]: {
    schema: z.string(),
    scope: 'app',
    storage: 'local',
  },

  // What's New - tracks last dismissed version (device-level, preserved across sessions)
  [STORAGE_KEYS.WHATS_NEW_DISMISSED]: {
    schema: z.string(),
    scope: 'app',
    storage: 'local',
  },

  // What's New - version whose toast was first shown, so only that load holds
  // back the feedback invitation (device-level, preserved across sessions)
  [STORAGE_KEYS.WHATS_NEW_SHOWN]: {
    schema: z.string(),
    scope: 'app',
    storage: 'local',
  },

  // Keyed by user id. Scope 'app' so logging out does not reset the count of
  // active days; it holds no financial data.
  [STORAGE_KEYS.FEEDBACK_PROMPT]: {
    schema: z.record(z.string(), feedbackPromptStateSchema),
    scope: 'app',
    storage: 'local',
  },

  // Dev-only manual feature-flag override map (device-level, dev environments only)
  [STORAGE_KEYS.DEV_FEATURE_FLAGS]: {
    schema: z.record(z.string(), z.boolean()),
    scope: 'app',
    storage: 'local',
  },
} as const satisfies Record<StorageKey, StorageEntryConfig>;

export type StoredValue<K extends StorageKey> = z.infer<
  (typeof STORAGE_SCHEMAS)[K]['schema']
>;
