import { Service, inject, signal, computed } from '@angular/core';
import { BudgetApi } from '@core/budget';
import { Logger } from '@core/logging/logger';
import { PostHogService } from '@core/analytics/posthog';
import { UserSettingsStore } from '@core/user-settings';
import { AuthOAuthService } from '@core/auth/auth-oauth.service';
import {
  STORAGE_KEYS,
  StorageService,
  type CompleteProfileDraft,
} from '@core/storage';
import { firstValueFrom } from 'rxjs';
import { TranslocoService } from '@jsverse/transloco';
import {
  ANALYTICS_EVENTS,
  type BudgetTemplateCreateFromOnboarding,
  type SupportedCurrency,
} from 'pulpe-shared';
import {
  ProfileSetupError,
  ProfileSetupService,
} from './profile-setup.service';

export type OnboardingTransaction =
  BudgetTemplateCreateFromOnboarding['customTransactions'][number];

/**
 * An onboarding suggestion chip. `__suggestionId` does not depend on the
 * (currency-localized) display `name`, so a chip stays correctly matched even
 * when its label changes after a currency switch. The row it adds to the draft
 * keeps it, and it is stripped before submit.
 */
export interface OnboardingSuggestion extends OnboardingTransaction {
  readonly __suggestionId: string;
}

/**
 * Onboarding suggestion chips. All amounts/types/order are identical regardless
 * of currency — only the retirement-savings label is localized per market: CHF
 * users (Swiss) see the third-pillar wording, EUR users the generic one. The
 * id is currency-invariant (notably identical across CHF/EUR for the
 * retirement chip) so chip selection survives a currency relabel.
 *
 * These names are **written to the database** as budget-line names, not merely
 * displayed: a German-speaking new account must get German ones. `translate` is
 * passed in rather than injected so the function stays pure and testable.
 */
export function getOnboardingSuggestions(
  currency: SupportedCurrency,
  translate: (key: string) => string,
): readonly OnboardingSuggestion[] {
  const t = (key: string) => translate(`completeProfile.suggestions.${key}`);
  return [
    {
      __suggestionId: 'groceries',
      name: t('groceries'),
      amount: 600,
      type: 'expense',
      expenseType: 'fixed',
      isRecurring: true,
    },
    {
      __suggestionId: 'dining-out',
      name: t('diningOut'),
      amount: 150,
      type: 'expense',
      expenseType: 'fixed',
      isRecurring: true,
    },
    {
      __suggestionId: 'leisure-sport',
      name: t('leisureSport'),
      amount: 100,
      type: 'expense',
      expenseType: 'fixed',
      isRecurring: true,
    },
    {
      __suggestionId: 'saving',
      name: t('saving'),
      amount: 500,
      type: 'saving',
      expenseType: 'fixed',
      isRecurring: true,
    },
    {
      __suggestionId: 'retirement',
      name: t(currency === 'CHF' ? 'retirementSwiss' : 'retirement'),
      amount: 587,
      type: 'saving',
      expenseType: 'fixed',
      isRecurring: true,
    },
  ];
}

export const MAX_CUSTOM_TRANSACTIONS = 50;

/**
 * Keeping a single list + provenance tag (rather than two parallel states)
 * means "which chip is selected" and "which custom rows exist" can never
 * drift out of sync, which is what caused the original name-collision bug.
 */
type DraftTransaction = CompleteProfileDraft['customTransactions'][number];

function withoutSuggestionTag(tx: DraftTransaction): OnboardingTransaction {
  const clean = { ...tx };
  delete clean.__suggestionId;
  return clean;
}

/** The fixed charges asked one by one; the draft keeps each under its own key. */
export const CHARGE_KEYS = [
  'housingCosts',
  'healthInsurance',
  'phonePlan',
  'internetPlan',
  'transportCosts',
  'leasingCredit',
] as const;
export type ChargeKey = (typeof CHARGE_KEYS)[number];

function emptyDraft(currency: SupportedCurrency): CompleteProfileDraft {
  return {
    version: 1,
    currentStep: 1,
    currency,
    firstName: '',
    monthlyIncome: null,
    housingCosts: null,
    healthInsurance: null,
    phonePlan: null,
    internetPlan: null,
    transportCosts: null,
    leasingCredit: null,
    payDayOfMonth: null,
    customTransactions: [],
  };
}

@Service({ autoProvided: false })
export class CompleteProfileStore {
  readonly #profileSetupService = inject(ProfileSetupService);
  readonly #budgetApi = inject(BudgetApi);
  readonly #userSettingsStore = inject(UserSettingsStore);
  readonly #authOAuth = inject(AuthOAuthService);
  readonly #storage = inject(StorageService);
  readonly #logger = inject(Logger);
  readonly #postHogService = inject(PostHogService);
  readonly #transloco = inject(TranslocoService);

  readonly #draft = signal<CompleteProfileDraft>(this.#restoreDraft());
  readonly #isLoading = signal(false);
  readonly #isCheckingExistingBudget = signal(false);
  readonly #error = signal<string | null>(null);

  readonly currentStep = computed(() => this.#draft().currentStep);
  readonly currency = computed(() => this.#draft().currency);
  readonly firstName = computed(() => this.#draft().firstName);
  readonly monthlyIncome = computed(() => this.#draft().monthlyIncome);
  readonly charges = computed<Readonly<Record<ChargeKey, number | null>>>(() =>
    this.#draft(),
  );
  readonly payDayOfMonth = computed(() => this.#draft().payDayOfMonth);
  readonly customTransactions = computed<readonly OnboardingTransaction[]>(
    () => this.#draft().customTransactions,
  );
  readonly selectedSuggestionIds = computed(() => {
    // Only entries tagged with `__suggestionId` count as "chip selected".
    // A manually-added row with the same `name + type` as a suggestion is
    // intentionally NOT matched here — that's the whole point of the tag.
    return new Set(
      this.#draft()
        .customTransactions.map((t) => t.__suggestionId)
        .filter((id): id is string => id !== undefined),
    );
  });
  readonly customTransactionsLimitReached = computed(
    () => this.#draft().customTransactions.length >= MAX_CUSTOM_TRANSACTIONS,
  );
  readonly isLoading = this.#isLoading.asReadonly();
  readonly isCheckingExistingBudget =
    this.#isCheckingExistingBudget.asReadonly();
  readonly error = this.#error.asReadonly();

  readonly totalFixedCharges = computed(() =>
    CHARGE_KEYS.reduce((sum, key) => sum + (this.charges()[key] ?? 0), 0),
  );

  readonly budgetSummary = computed(() => {
    const txs = this.customTransactions();
    const expenseTotal = txs
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.amount, 0);
    const savingTotal = txs
      .filter((t) => t.type === 'saving')
      .reduce((s, t) => s + t.amount, 0);
    const incomeTotal = txs
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + t.amount, 0);

    const income = (this.monthlyIncome() ?? 0) + incomeTotal;
    const committed = this.totalFixedCharges() + expenseTotal + savingTotal;
    const available = income - committed;
    return { income, committed, available };
  });

  readonly isStep1Valid = computed(() => {
    const { firstName, monthlyIncome } = this.#draft();
    return (
      firstName.trim().length > 0 && monthlyIncome !== null && monthlyIncome > 0
    );
  });

  updateCurrentStep(value: 1 | 2): void {
    this.#patchDraft({ currentStep: value });
  }

  updateCurrency(value: SupportedCurrency): void {
    this.#patchDraft({ currency: value });
  }

  updateFirstName(value: string): void {
    this.#patchDraft({ firstName: value.slice(0, 50) });
  }

  updateMonthlyIncome(value: number | null): void {
    this.#patchDraft({ monthlyIncome: this.#validAmount(value) });
  }

  updateCharge(key: ChargeKey, value: number | null): void {
    this.#setDraft({ ...this.#draft(), [key]: this.#validAmount(value) });
  }

  updatePayDayOfMonth(value: number | null): void {
    this.#patchDraft({ payDayOfMonth: value });
  }

  addCustomTransaction(tx: OnboardingTransaction): void {
    if (this.#draft().customTransactions.length >= MAX_CUSTOM_TRANSACTIONS)
      return;
    this.#patchDraft({
      customTransactions: [...this.#draft().customTransactions, { ...tx }],
    });
    this.#trackCustomTransactionEvent(
      ANALYTICS_EVENTS.CUSTOM_TRANSACTION_ADDED,
      tx,
      'manual',
    );
  }

  removeCustomTransaction(index: number): void {
    const current = this.#draft().customTransactions;
    const removed = current[index];
    if (!removed) return;
    this.#patchDraft({
      customTransactions: current.filter((_, i) => i !== index),
    });
    this.#trackCustomTransactionEvent(
      ANALYTICS_EVENTS.CUSTOM_TRANSACTION_REMOVED,
      removed,
      removed.__suggestionId ? 'suggestion' : 'manual',
    );
  }

  updateCustomTransactionAmount(index: number, amount: number): void {
    this.#patchDraft({
      customTransactions: this.#draft().customTransactions.map((tx, i) =>
        i === index ? { ...tx, amount } : tx,
      ),
    });
  }

  toggleSuggestion(suggestion: OnboardingSuggestion): void {
    // Keyed by the currency-invariant id, not the localized `name`. A currency
    // switch relabels the chip but keeps the id, so the entry stays matched and
    // re-tapping removes it instead of appending a duplicate.
    const current = this.#draft().customTransactions;
    const matchIndex = current.findIndex(
      (t) => t.__suggestionId === suggestion.__suggestionId,
    );

    if (matchIndex === -1) {
      if (current.length >= MAX_CUSTOM_TRANSACTIONS) return;
      this.#patchDraft({ customTransactions: [...current, suggestion] });
      this.#trackSuggestionToggled(suggestion, true);
      return;
    }

    // Only remove the suggestion-tagged entry — manually-added rows sharing
    // the same name+type are left alone. Fixes the data-loss edge case where
    // tapping a chip previously deleted a colliding user-typed row.
    const next = current.slice();
    next.splice(matchIndex, 1);
    this.#patchDraft({ customTransactions: next });
    this.#trackSuggestionToggled(suggestion, false);
  }

  #trackSuggestionToggled(
    suggestion: OnboardingTransaction,
    selected: boolean,
  ): void {
    this.#postHogService.captureEvent(
      ANALYTICS_EVENTS.ONBOARDING_SUGGESTION_TOGGLED,
      {
        step: this.#analyticsStepFor(suggestion.type),
        suggestion_name: suggestion.name,
        selected,
      },
    );
  }

  #trackCustomTransactionEvent(
    event:
      | typeof ANALYTICS_EVENTS.CUSTOM_TRANSACTION_ADDED
      | typeof ANALYTICS_EVENTS.CUSTOM_TRANSACTION_REMOVED,
    tx: OnboardingTransaction,
    source: 'manual' | 'suggestion',
  ): void {
    this.#postHogService.captureEvent(event, {
      step: this.#analyticsStepFor(tx.type),
      kind: tx.type,
      source,
    });
  }

  #analyticsStepFor(kind: 'income' | 'expense' | 'saving'): string {
    if (kind === 'expense') return 'charges';
    if (kind === 'saving') return 'savings';
    return 'income';
  }

  prefillFromOAuthMetadata(): void {
    // A resumed draft belongs to the user and must win over provider metadata.
    if (this.#draft().firstName.trim()) {
      return;
    }

    const metadata = this.#authOAuth.getOAuthUserMetadata();
    if (!metadata) {
      return;
    }

    const firstName = metadata.givenName ?? metadata.fullName?.split(' ')[0];
    if (firstName) {
      this.updateFirstName(firstName);
      this.#logger.info('Prefilled firstName from OAuth metadata', {
        source: metadata.givenName ? 'givenName' : 'fullName',
      });
    }
  }

  async checkExistingBudgets(): Promise<boolean> {
    this.#isCheckingExistingBudget.set(true);

    try {
      const hasExisting = await firstValueFrom(
        this.#budgetApi.checkBudgetExists$(),
      );

      this.#isCheckingExistingBudget.set(false);

      if (hasExisting) {
        this.#clearDraft();
        this.#logger.info(
          'User already has budgets, should redirect to dashboard',
        );
      }

      return hasExisting;
    } catch (error) {
      this.#logger.error('Error checking existing budgets:', error);
      this.#postHogService.captureException(error, {
        context: 'complete-profile',
        action: 'checkExistingBudgets',
      });
      this.#isCheckingExistingBudget.set(false);
      return false;
    }
  }

  async submitProfile(): Promise<boolean> {
    if (this.isLoading()) {
      return false;
    }

    if (!this.isStep1Valid()) {
      this.#error.set(
        this.#transloco.translate('completeProfile.validationError'),
      );
      return false;
    }

    const draft = this.#draft();
    this.#isLoading.set(true);
    this.#error.set(null);

    const template: BudgetTemplateCreateFromOnboarding = {
      name: 'Mois Standard',
      description: `Template personnel de ${draft.firstName.trim()}`,
      isDefault: true,
      monthlyIncome: draft.monthlyIncome ?? 0,
      housingCosts: draft.housingCosts ?? 0,
      healthInsurance: draft.healthInsurance ?? 0,
      leasingCredit: draft.leasingCredit ?? 0,
      phonePlan: draft.phonePlan ?? 0,
      internetPlan: draft.internetPlan ?? 0,
      transportCosts: draft.transportCosts ?? 0,
      customTransactions: draft.customTransactions.map(withoutSuggestionTag),
    };

    try {
      await this.#userSettingsStore.updateSettings({
        currency: draft.currency,
      });
      await this.#profileSetupService.createInitialBudget(
        template,
        draft.payDayOfMonth,
      );

      if (draft.payDayOfMonth !== null) {
        try {
          await this.#userSettingsStore.updateSettings({
            payDayOfMonth: draft.payDayOfMonth,
          });
        } catch (error) {
          this.#logger.warn(
            'Budget created, but saving the pay day failed:',
            error,
          );
          this.#postHogService.captureException(error, {
            context: 'complete-profile',
            action: 'savePayDay',
          });
        }
      }

      this.#postHogService.captureEvent(ANALYTICS_EVENTS.FIRST_BUDGET_CREATED, {
        signup_method: this.#determineSignupMethod(),
        has_pay_day: draft.payDayOfMonth !== null,
        charges_count: CHARGE_KEYS.filter((key) => (draft[key] ?? 0) > 0)
          .length,
        custom_transactions_count: draft.customTransactions.length,
      });

      this.#logger.info('Profile setup completed successfully');
      this.#isLoading.set(false);
      this.#clearDraft();
      return true;
    } catch (error) {
      this.#logger.error('Error submitting profile:', error);
      this.#isLoading.set(false);
      this.#error.set(
        this.#transloco.translate(
          error instanceof ProfileSetupError
            ? error.messageKey
            : 'completeProfile.unexpectedError',
        ),
      );
      return false;
    }
  }

  #validAmount(value: number | null): number | null {
    return value !== null && Number.isFinite(value) && value >= 0
      ? value
      : null;
  }

  #patchDraft(partial: Partial<CompleteProfileDraft>): void {
    this.#setDraft({ ...this.#draft(), ...partial });
  }

  #setDraft(draft: CompleteProfileDraft): void {
    this.#draft.set(draft);
    this.#storage.set(STORAGE_KEYS.COMPLETE_PROFILE_DRAFT, draft);
  }

  #restoreDraft(): CompleteProfileDraft {
    const stored = this.#storage.get(STORAGE_KEYS.COMPLETE_PROFILE_DRAFT);
    if (stored) return stored;

    // Also clears malformed JSON: StorageService returns null for it.
    this.#clearDraft();
    return emptyDraft(this.#userSettingsStore.currency());
  }

  #clearDraft(): void {
    this.#storage.remove(STORAGE_KEYS.COMPLETE_PROFILE_DRAFT);
  }

  #determineSignupMethod(): 'oauth' | 'email' {
    const metadata = this.#authOAuth.getOAuthUserMetadata();
    return metadata ? 'oauth' : 'email';
  }
}
