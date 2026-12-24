import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { of, throwError } from 'rxjs';
import {
  CompleteProfileStore,
  MAX_CUSTOM_TRANSACTIONS,
  getOnboardingSuggestions,
} from './complete-profile-store';

// Les noms des chips sont écrits en base, donc traduits. Ici la clé suffit :
// la phrase française est gardée par le contrôle de parité des catalogues.
const echoKey = (key: string) => key;
import {
  ProfileSetupError,
  ProfileSetupService,
} from './profile-setup.service';
import { BudgetApi } from '@core/budget';
import { Logger } from '@core/logging/logger';
import { PostHogService } from '@core/analytics/posthog';
import { UserSettingsStore } from '@core/user-settings';
import { AuthOAuthService } from '@core/auth';
import { provideTranslocoForTest } from '../../testing/transloco-testing';

describe('CompleteProfileStore', () => {
  let store: CompleteProfileStore;
  let mockProfileSetupService: {
    createInitialBudget: ReturnType<typeof vi.fn>;
  };
  let mockBudgetApi: {
    checkBudgetExists$: ReturnType<typeof vi.fn>;
  };
  let mockUserSettingsStore: {
    updateSettings: ReturnType<typeof vi.fn>;
    currency: ReturnType<typeof vi.fn>;
  };
  let mockAuthOAuth: {
    getOAuthUserMetadata: ReturnType<typeof vi.fn>;
  };
  let mockLogger: {
    info: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
  };
  let mockPostHogService: {
    captureException: ReturnType<typeof vi.fn>;
    captureEvent: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();

    mockProfileSetupService = {
      createInitialBudget: vi.fn().mockResolvedValue(undefined),
    };

    mockBudgetApi = {
      checkBudgetExists$: vi.fn().mockReturnValue(of(false)),
    };

    mockUserSettingsStore = {
      updateSettings: vi.fn().mockResolvedValue({ payDayOfMonth: null }),
      currency: vi.fn().mockReturnValue('CHF'),
    };

    mockAuthOAuth = {
      getOAuthUserMetadata: vi.fn().mockReturnValue(null),
    };

    mockLogger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };

    mockPostHogService = {
      captureException: vi.fn(),
      captureEvent: vi.fn(),
    };

    store = configureStore();
  });

  function configureStore(): CompleteProfileStore {
    TestBed.configureTestingModule({
      providers: [
        CompleteProfileStore,
        { provide: ProfileSetupService, useValue: mockProfileSetupService },
        { provide: BudgetApi, useValue: mockBudgetApi },
        { provide: UserSettingsStore, useValue: mockUserSettingsStore },
        { provide: AuthOAuthService, useValue: mockAuthOAuth },
        { provide: Logger, useValue: mockLogger },
        { provide: PostHogService, useValue: mockPostHogService },
        ...provideTranslocoForTest(),
      ],
    });

    return TestBed.inject(CompleteProfileStore);
  }

  describe('initial state', () => {
    it('should have empty firstName', () => {
      expect(store.firstName()).toBe('');
    });

    it('should have null monthlyIncome', () => {
      expect(store.monthlyIncome()).toBeNull();
    });

    it('should not be loading', () => {
      expect(store.isLoading()).toBe(false);
    });

    it('should not be checking existing budget initially', () => {
      expect(store.isCheckingExistingBudget()).toBe(false);
    });

    it('should have no error', () => {
      expect(store.error()).toBeNull();
    });

    it('should have null internetPlan', () => {
      expect(store.charges().internetPlan).toBeNull();
    });

    it('should have null payDayOfMonth', () => {
      expect(store.payDayOfMonth()).toBeNull();
    });

    it('should have empty customTransactions', () => {
      expect(store.customTransactions()).toEqual([]);
    });

    it('should be invalid for step 1', () => {
      expect(store.isStep1Valid()).toBe(false);
    });
  });

  describe('draft recovery', () => {
    const draftKey = 'pulpe-complete-profile-draft';

    it('should restore a valid versioned draft', () => {
      store.updateCurrentStep(2);
      store.updateCurrency('EUR');
      store.updateFirstName('Jeanne');
      store.updateMonthlyIncome(4200);
      store.updateCharge('housingCosts', 1200);
      store.updatePayDayOfMonth(25);
      store.addCustomTransaction({
        name: 'Mutuelle',
        amount: 80,
        type: 'expense',
        expenseType: 'fixed',
        isRecurring: true,
      });

      TestBed.resetTestingModule();
      store = configureStore();

      expect(store.currentStep()).toBe(2);
      expect(store.currency()).toBe('EUR');
      expect(store.firstName()).toBe('Jeanne');
      expect(store.monthlyIncome()).toBe(4200);
      expect(store.charges().housingCosts).toBe(1200);
      expect(store.payDayOfMonth()).toBe(25);
      expect(store.customTransactions()).toEqual([
        {
          name: 'Mutuelle',
          amount: 80,
          type: 'expense',
          expenseType: 'fixed',
          isRecurring: true,
        },
      ]);
    });

    it('should ignore and clear corrupted JSON', () => {
      TestBed.resetTestingModule();
      sessionStorage.setItem(draftKey, '{not-json');

      store = configureStore();

      expect(store.currentStep()).toBe(1);
      expect(store.currency()).toBe('CHF');
      expect(store.firstName()).toBe('');
      expect(sessionStorage.getItem(draftKey)).toBeNull();
    });

    it('should clear the draft after successful profile creation', async () => {
      store.updateFirstName('Jeanne');
      store.updateMonthlyIncome(4200);
      expect(sessionStorage.getItem(draftKey)).not.toBeNull();

      await store.submitProfile();

      expect(sessionStorage.getItem(draftKey)).toBeNull();
    });

    it('does not persist transient request state', async () => {
      const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');

      await store.checkExistingBudgets();

      expect(setItemSpy).not.toHaveBeenCalled();
      setItemSpy.mockRestore();
    });

    it('keeps the valid draft fields when one stored field is invalid', () => {
      sessionStorage.setItem(
        draftKey,
        JSON.stringify({
          version: 1,
          updatedAt: new Date().toISOString(),
          data: {
            version: 1,
            currentStep: 2,
            currency: 'EUR',
            firstName: 'Jeanne',
            monthlyIncome: 4200,
            housingCosts: -1,
            healthInsurance: null,
            phonePlan: null,
            internetPlan: null,
            transportCosts: null,
            leasingCredit: null,
            payDayOfMonth: null,
            customTransactions: [],
          },
        }),
      );

      TestBed.resetTestingModule();
      store = configureStore();

      expect(store.currentStep()).toBe(2);
      expect(store.firstName()).toBe('Jeanne');
      expect(store.monthlyIncome()).toBe(4200);
      expect(store.charges().housingCosts).toBeNull();
    });
  });

  describe('checkExistingBudgets', () => {
    it('should return false when no budgets exist', async () => {
      mockBudgetApi.checkBudgetExists$.mockReturnValue(of(false));

      const result = await store.checkExistingBudgets();

      expect(result).toBe(false);
      expect(store.isCheckingExistingBudget()).toBe(false);
    });

    it('should return true when budgets exist', async () => {
      mockBudgetApi.checkBudgetExists$.mockReturnValue(of(true));

      const result = await store.checkExistingBudgets();

      expect(result).toBe(true);
      expect(store.isCheckingExistingBudget()).toBe(false);
      expect(mockLogger.info).toHaveBeenCalledWith(
        'User already has budgets, should redirect to dashboard',
      );
    });

    it('should return false and track error on API failure', async () => {
      const apiError = new Error('API Error');
      mockBudgetApi.checkBudgetExists$.mockReturnValue(
        throwError(() => apiError),
      );

      const result = await store.checkExistingBudgets();

      expect(result).toBe(false);
      expect(store.isCheckingExistingBudget()).toBe(false);
      expect(mockLogger.error).toHaveBeenCalledWith(
        'Error checking existing budgets:',
        apiError,
      );
      expect(mockPostHogService.captureException).toHaveBeenCalledWith(
        apiError,
        {
          context: 'complete-profile',
          action: 'checkExistingBudgets',
        },
      );
    });
  });

  describe('prefillFromOAuthMetadata', () => {
    it('should not change firstName when no OAuth metadata', () => {
      mockAuthOAuth.getOAuthUserMetadata.mockReturnValue(null);

      store.prefillFromOAuthMetadata();

      expect(store.firstName()).toBe('');
    });

    it('should prefill firstName from givenName', () => {
      mockAuthOAuth.getOAuthUserMetadata.mockReturnValue({
        givenName: 'John',
        fullName: 'John Doe',
      });

      store.prefillFromOAuthMetadata();

      expect(store.firstName()).toBe('John');
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Prefilled firstName from OAuth metadata',
        { source: 'givenName' },
      );
    });

    it('should prefill firstName from fullName first word when givenName missing', () => {
      mockAuthOAuth.getOAuthUserMetadata.mockReturnValue({
        fullName: 'Jane Smith',
      });

      store.prefillFromOAuthMetadata();

      expect(store.firstName()).toBe('Jane');
      expect(mockLogger.info).toHaveBeenCalledWith(
        'Prefilled firstName from OAuth metadata',
        { source: 'fullName' },
      );
    });

    it('should not change firstName when metadata has no name fields', () => {
      mockAuthOAuth.getOAuthUserMetadata.mockReturnValue({});

      store.prefillFromOAuthMetadata();

      expect(store.firstName()).toBe('');
      expect(mockLogger.info).not.toHaveBeenCalled();
    });

    it('should prefer givenName over fullName', () => {
      mockAuthOAuth.getOAuthUserMetadata.mockReturnValue({
        givenName: 'Johnny',
        fullName: 'John Doe',
      });

      store.prefillFromOAuthMetadata();

      expect(store.firstName()).toBe('Johnny');
    });
  });

  describe('updateFirstName', () => {
    it('should update firstName', () => {
      store.updateFirstName('John');

      expect(store.firstName()).toBe('John');
    });
  });

  describe('updateMonthlyIncome', () => {
    it('should update monthlyIncome', () => {
      store.updateMonthlyIncome(5000);

      expect(store.monthlyIncome()).toBe(5000);
    });
  });

  describe('updateInternetPlan', () => {
    it('should update internetPlan', () => {
      store.updateCharge('internetPlan', 60);

      expect(store.charges().internetPlan).toBe(60);
    });

    it('should allow setting to null', () => {
      store.updateCharge('internetPlan', 60);
      store.updateCharge('internetPlan', null);

      expect(store.charges().internetPlan).toBeNull();
    });
  });

  describe('updatePayDayOfMonth', () => {
    it('should update payDayOfMonth', () => {
      store.updatePayDayOfMonth(27);

      expect(store.payDayOfMonth()).toBe(27);
    });

    it('should allow setting to null', () => {
      store.updatePayDayOfMonth(15);
      store.updatePayDayOfMonth(null);

      expect(store.payDayOfMonth()).toBeNull();
    });
  });

  describe('isStep1Valid', () => {
    it('should be false when firstName is empty', () => {
      store.updateMonthlyIncome(5000);

      expect(store.isStep1Valid()).toBe(false);
    });

    it('should be false when monthlyIncome is null', () => {
      store.updateFirstName('John');

      expect(store.isStep1Valid()).toBe(false);
    });

    it('should be false when monthlyIncome is zero', () => {
      store.updateFirstName('John');
      store.updateMonthlyIncome(0);

      expect(store.isStep1Valid()).toBe(false);
    });

    it('should be true when both firstName and monthlyIncome are valid', () => {
      store.updateFirstName('John');
      store.updateMonthlyIncome(5000);

      expect(store.isStep1Valid()).toBe(true);
    });
  });

  describe('submitProfile', () => {
    it('should return false and set error when step 1 is invalid', async () => {
      const result = await store.submitProfile();

      expect(result).toBe(false);
      expect(store.error()).toContain('prénom');
    });

    it('should set isLoading during submission', async () => {
      let resolvePromise: () => void;
      mockProfileSetupService.createInitialBudget.mockReturnValue(
        new Promise<void>((resolve) => {
          resolvePromise = resolve;
        }),
      );

      store.updateFirstName('John');
      store.updateMonthlyIncome(5000);

      const submitPromise = store.submitProfile();

      expect(store.isLoading()).toBe(true);

      resolvePromise!();
      await submitPromise;

      expect(store.isLoading()).toBe(false);
    });

    it('should call profileSetupService when valid', async () => {
      store.updateFirstName('John');
      store.updateMonthlyIncome(5000);

      const result = await store.submitProfile();

      expect(result).toBe(true);
      expect(mockUserSettingsStore.updateSettings).toHaveBeenCalledWith({
        currency: 'CHF',
      });
      expect(mockProfileSetupService.createInitialBudget).toHaveBeenCalledWith(
        {
          name: 'Mois Standard',
          description: 'Template personnel de John',
          isDefault: true,
          monthlyIncome: 5000,
          housingCosts: 0,
          healthInsurance: 0,
          phonePlan: 0,
          internetPlan: 0,
          transportCosts: 0,
          leasingCredit: 0,
          customTransactions: [],
        },
        null,
      );
    });

    it('should pass payDayOfMonth to createInitialBudget when set', async () => {
      store.updateFirstName('John');
      store.updateMonthlyIncome(5000);
      store.updatePayDayOfMonth(4);

      await store.submitProfile();

      expect(mockProfileSetupService.createInitialBudget).toHaveBeenCalledWith(
        expect.anything(),
        4,
      );
    });

    it.each([
      [
        'the template',
        new ProfileSetupError('completeProfile.templateCreateError'),
        'Erreur lors de la création de ton modèle de budget.',
      ],
      [
        'the budgets',
        new ProfileSetupError('completeProfile.budgetGenerateError'),
        'La génération de tes budgets a échoué — réessaie',
      ],
      [
        'something unexpected',
        new Error('Network failure'),
        "Quelque chose n'a pas fonctionné — réessaie",
      ],
    ])('should say what failed: %s', async (_, error, message) => {
      mockProfileSetupService.createInitialBudget.mockRejectedValue(error);
      store.updateFirstName('John');
      store.updateMonthlyIncome(5000);

      const result = await store.submitProfile();

      expect(result).toBe(false);
      expect(store.error()).toBe(message);
      expect(store.isLoading()).toBe(false);
    });

    it('should save payDayOfMonth when set', async () => {
      store.updateFirstName('John');
      store.updateMonthlyIncome(5000);
      store.updatePayDayOfMonth(27);

      const result = await store.submitProfile();

      expect(result).toBe(true);
      expect(mockUserSettingsStore.updateSettings).toHaveBeenNthCalledWith(1, {
        currency: 'CHF',
      });
      expect(mockUserSettingsStore.updateSettings).toHaveBeenNthCalledWith(2, {
        payDayOfMonth: 27,
      });
    });

    it('should finish onboarding when saving payDayOfMonth fails after budget creation', async () => {
      mockUserSettingsStore.updateSettings
        .mockResolvedValueOnce({ payDayOfMonth: null })
        .mockRejectedValueOnce(new Error('Pay day API Error'));
      store.updateFirstName('John');
      store.updateMonthlyIncome(5000);
      store.updatePayDayOfMonth(27);

      const result = await store.submitProfile();

      expect(result).toBe(true);
      expect(
        mockProfileSetupService.createInitialBudget,
      ).toHaveBeenCalledOnce();
      expect(mockLogger.warn).toHaveBeenCalledWith(
        'Budget created, but saving the pay day failed:',
        expect.any(Error),
      );
      expect(mockPostHogService.captureException).toHaveBeenCalledWith(
        expect.any(Error),
        { context: 'complete-profile', action: 'savePayDay' },
      );
    });

    it('should only save currency when payDayOfMonth is null', async () => {
      store.updateFirstName('John');
      store.updateMonthlyIncome(5000);
      // payDayOfMonth is null by default

      const result = await store.submitProfile();

      expect(result).toBe(true);
      expect(mockUserSettingsStore.updateSettings).toHaveBeenCalledTimes(1);
      expect(mockUserSettingsStore.updateSettings).toHaveBeenCalledWith({
        currency: 'CHF',
      });
    });

    it('should not create a budget or clear the draft when saving currency fails', async () => {
      mockUserSettingsStore.updateSettings.mockRejectedValue(
        new Error('Settings API Error'),
      );
      store.updateCurrency('EUR');
      store.updateFirstName('Jeanne');
      store.updateMonthlyIncome(4200);

      const result = await store.submitProfile();

      expect(result).toBe(false);
      expect(
        mockProfileSetupService.createInitialBudget,
      ).not.toHaveBeenCalled();
      expect(
        sessionStorage.getItem('pulpe-complete-profile-draft'),
      ).not.toBeNull();
      expect(store.error()).toBe("Quelque chose n'a pas fonctionné — réessaie");
    });

    it('should track first_budget_created event on success', async () => {
      store.updateFirstName('John');
      store.updateMonthlyIncome(5000);

      await store.submitProfile();

      expect(mockPostHogService.captureEvent).toHaveBeenCalledWith(
        'first_budget_created',
        {
          signup_method: 'email',
          has_pay_day: false,
          charges_count: 0,
          custom_transactions_count: 0,
        },
      );
    });

    it('should track first_budget_created with oauth method when OAuth metadata exists', async () => {
      mockAuthOAuth.getOAuthUserMetadata.mockReturnValue({
        givenName: 'John',
      });

      store.updateFirstName('John');
      store.updateMonthlyIncome(5000);

      await store.submitProfile();

      expect(mockPostHogService.captureEvent).toHaveBeenCalledWith(
        'first_budget_created',
        expect.objectContaining({
          signup_method: 'oauth',
        }),
      );
    });

    it('should count optional charges correctly', async () => {
      store.updateFirstName('John');
      store.updateMonthlyIncome(5000);
      store.updateCharge('housingCosts', 1000);
      store.updateCharge('phonePlan', 50);
      store.updateCharge('internetPlan', 45);
      store.updatePayDayOfMonth(27);

      await store.submitProfile();

      expect(mockPostHogService.captureEvent).toHaveBeenCalledWith(
        'first_budget_created',
        {
          signup_method: 'email',
          has_pay_day: true,
          charges_count: 3,
          custom_transactions_count: 0,
        },
      );
    });
  });

  describe('customTransactions', () => {
    const mockTransaction = {
      name: 'Salle de sport',
      amount: 50,
      type: 'expense' as const,
      expenseType: 'fixed' as const,
      isRecurring: true,
    };

    describe('addCustomTransaction', () => {
      it('should add a transaction to the list', () => {
        store.addCustomTransaction(mockTransaction);

        expect(store.customTransactions()).toEqual([mockTransaction]);
      });

      it('should append to existing transactions', () => {
        const secondTransaction = {
          ...mockTransaction,
          name: 'Streaming',
          amount: 15,
        };

        store.addCustomTransaction(mockTransaction);
        store.addCustomTransaction(secondTransaction);

        expect(store.customTransactions()).toHaveLength(2);
        expect(store.customTransactions()[0].name).toBe('Salle de sport');
        expect(store.customTransactions()[1].name).toBe('Streaming');
      });
    });

    describe('customTransactionsLimitReached', () => {
      it('should return false when below the limit', () => {
        for (let i = 0; i < MAX_CUSTOM_TRANSACTIONS - 1; i++) {
          store.addCustomTransaction({ ...mockTransaction, name: `tx-${i}` });
        }

        expect(store.customTransactionsLimitReached()).toBe(false);
      });

      it('should return true at exactly MAX_CUSTOM_TRANSACTIONS', () => {
        for (let i = 0; i < MAX_CUSTOM_TRANSACTIONS; i++) {
          store.addCustomTransaction({ ...mockTransaction, name: `tx-${i}` });
        }

        expect(store.customTransactionsLimitReached()).toBe(true);
      });

      it('should not allow exceeding the limit via addCustomTransaction', () => {
        for (let i = 0; i < MAX_CUSTOM_TRANSACTIONS + 5; i++) {
          store.addCustomTransaction({ ...mockTransaction, name: `tx-${i}` });
        }

        expect(store.customTransactions()).toHaveLength(
          MAX_CUSTOM_TRANSACTIONS,
        );
        expect(store.customTransactionsLimitReached()).toBe(true);
      });
    });

    describe('removeCustomTransaction', () => {
      it('should remove a transaction by index', () => {
        store.addCustomTransaction(mockTransaction);
        store.addCustomTransaction({
          ...mockTransaction,
          name: 'Streaming',
        });

        store.removeCustomTransaction(0);

        expect(store.customTransactions()).toHaveLength(1);
        expect(store.customTransactions()[0].name).toBe('Streaming');
      });

      it('should handle removing the last transaction', () => {
        store.addCustomTransaction(mockTransaction);

        store.removeCustomTransaction(0);

        expect(store.customTransactions()).toEqual([]);
      });
    });

    it('should include customTransactions in submitProfile', async () => {
      store.updateFirstName('John');
      store.updateMonthlyIncome(5000);
      store.addCustomTransaction(mockTransaction);

      await store.submitProfile();

      expect(mockProfileSetupService.createInitialBudget).toHaveBeenCalledWith(
        expect.objectContaining({
          customTransactions: [mockTransaction],
        }),
        null,
      );
    });

    it('should track custom_transactions_count in PostHog event', async () => {
      store.updateFirstName('John');
      store.updateMonthlyIncome(5000);
      store.addCustomTransaction(mockTransaction);

      await store.submitProfile();

      expect(mockPostHogService.captureEvent).toHaveBeenCalledWith(
        'first_budget_created',
        expect.objectContaining({
          custom_transactions_count: 1,
        }),
      );
    });
  });

  describe('suggestions', () => {
    const suggestion = getOnboardingSuggestions('EUR', echoKey)[0];

    describe('getOnboardingSuggestions', () => {
      it('should name the retirement-savings chip after the Swiss third pillar for CHF users', () => {
        const retirementChip = getOnboardingSuggestions('CHF', echoKey)[4];

        expect(retirementChip.name).toBe(
          'completeProfile.suggestions.retirementSwiss',
        );
      });

      it('should name the retirement-savings chip generically for EUR users', () => {
        const retirementChip = getOnboardingSuggestions('EUR', echoKey)[4];

        expect(retirementChip.name).toBe(
          'completeProfile.suggestions.retirement',
        );
      });

      it('should give the retirement chip a currency-invariant id across CHF and EUR', () => {
        const chfRetirement = getOnboardingSuggestions('CHF', echoKey)[4];
        const eurRetirement = getOnboardingSuggestions('EUR', echoKey)[4];

        expect(chfRetirement.__suggestionId).toBe(eurRetirement.__suggestionId);
      });
    });

    describe('toggleSuggestion', () => {
      it('should add a suggestion when not present', () => {
        store.toggleSuggestion(suggestion);

        expect(store.customTransactions()).toHaveLength(1);
        expect(store.customTransactions()[0]).toEqual(
          expect.objectContaining(suggestion),
        );
      });

      it('should remove a suggestion when already present', () => {
        store.toggleSuggestion(suggestion);
        store.toggleSuggestion(suggestion);

        expect(store.customTransactions()).toEqual([]);
      });

      it('should not affect other transactions when toggling off', () => {
        const manualTx = {
          name: 'Salle de sport',
          amount: 50,
          type: 'expense' as const,
          expenseType: 'fixed' as const,
          isRecurring: true,
        };

        store.addCustomTransaction(manualTx);
        store.toggleSuggestion(suggestion);
        store.toggleSuggestion(suggestion);

        expect(store.customTransactions()).toEqual([manualTx]);
      });

      it('should not clobber a manual transaction with the same name+type as a suggestion', () => {
        // M1 regression: if a user types a custom row literally named
        // "Courses / alimentation" (amount 800) and THEN taps the Courses chip,
        // the old code matched the row as suggestion-selected and erased it
        // on the next chip tap. With the __suggestionId tag, manual rows are
        // untouched no matter how many times the chip is toggled.
        const manualCollision = {
          name: 'Courses / alimentation',
          amount: 800,
          type: 'expense' as const,
          expenseType: 'fixed' as const,
          isRecurring: true,
        };

        store.addCustomTransaction(manualCollision);
        // The chip must NOT register as selected just because a manual row
        // happens to share the same name + type.
        expect(store.selectedSuggestionIds().has('groceries')).toBe(false);

        // Toggling the chip adds a second entry (the suggestion), leaving the
        // manual row alone — both coexist.
        store.toggleSuggestion(suggestion);
        expect(store.customTransactions()).toHaveLength(2);
        expect(store.customTransactions()[0]).toEqual(manualCollision);

        // Toggling off removes only the suggestion entry, never the manual row.
        store.toggleSuggestion(suggestion);
        expect(store.customTransactions()).toEqual([manualCollision]);
      });

      it('should remove (not duplicate) the entry when the same chip is toggled across a currency relabel', () => {
        // Reproduction of the currency-switch desync bug:
        //   1. EUR user toggles the retirement chip ("Épargne retraite") ON.
        //   2. User switches currency to CHF → chip relabels to "3ème pilier".
        //   3. User taps the (now CHF-labelled) retirement chip.
        // With a name-based id, step 3 saw a mismatched key, rendered the chip
        // deselected, and APPENDED a duplicate row. With the stable `id`, both
        // currency variants share id 'retirement', so step 3 removes the entry.
        const eurRetirement = getOnboardingSuggestions('EUR', echoKey)[4];
        const chfRetirement = getOnboardingSuggestions('CHF', echoKey)[4];
        expect(eurRetirement.__suggestionId).toBe(chfRetirement.__suggestionId);

        store.toggleSuggestion(eurRetirement);
        expect(store.customTransactions()).toHaveLength(1);

        store.toggleSuggestion(chfRetirement);
        expect(store.customTransactions()).toHaveLength(0);
      });

      it('should submit a chip restored from an older draft without its id nor __suggestionId', async () => {
        store.updateFirstName('John');
        store.updateMonthlyIncome(5000);
        store.toggleSuggestion(suggestion);
        const draftKey = 'pulpe-complete-profile-draft';
        const entry = JSON.parse(sessionStorage.getItem(draftKey) as string);
        entry.data.customTransactions[0].id = suggestion.__suggestionId;
        sessionStorage.setItem(draftKey, JSON.stringify(entry));
        TestBed.resetTestingModule();
        store = configureStore();

        expect(store.selectedSuggestionIds()).toEqual(
          new Set([suggestion.__suggestionId]),
        );
        await store.submitProfile();

        const [{ customTransactions }] =
          mockProfileSetupService.createInitialBudget.mock.calls[0];
        expect(Object.keys(customTransactions[0]).sort()).toEqual([
          'amount',
          'expenseType',
          'isRecurring',
          'name',
          'type',
        ]);
      });

      it('should strip the client-only id and __suggestionId from the submitted payload', async () => {
        store.updateFirstName('John');
        store.updateMonthlyIncome(5000);
        store.toggleSuggestion(suggestion);

        await store.submitProfile();

        const payload =
          mockProfileSetupService.createInitialBudget.mock.calls[0][0];
        expect(payload.customTransactions).toHaveLength(1);
        expect(payload.customTransactions[0]).not.toHaveProperty('id');
        expect(payload.customTransactions[0]).not.toHaveProperty(
          '__suggestionId',
        );
        expect(payload.customTransactions[0]).toEqual({
          name: suggestion.name,
          amount: suggestion.amount,
          type: suggestion.type,
          expenseType: suggestion.expenseType,
          isRecurring: suggestion.isRecurring,
        });
      });
    });

    describe('selectedSuggestionIds', () => {
      it('should return empty set initially', () => {
        expect(store.selectedSuggestionIds().size).toBe(0);
      });

      it('should contain id after toggling on', () => {
        store.toggleSuggestion(suggestion);

        expect(
          store.selectedSuggestionIds().has(suggestion.__suggestionId),
        ).toBe(true);
      });

      it('should not contain id after toggling off', () => {
        store.toggleSuggestion(suggestion);
        store.toggleSuggestion(suggestion);

        expect(
          store.selectedSuggestionIds().has(suggestion.__suggestionId),
        ).toBe(false);
      });

      it('should NOT include manually added transactions even when the name matches a suggestion', () => {
        // Post-M1 contract: chip selection is tracked by the __suggestionId
        // tag, not by name+type. A manually typed "Courses / alimentation"
        // must never flip the chip into the selected state.
        store.addCustomTransaction({
          name: 'Courses / alimentation',
          amount: 600,
          type: 'expense',
          expenseType: 'fixed',
          isRecurring: true,
        });

        expect(store.selectedSuggestionIds().has('groceries')).toBe(false);
      });
    });

    describe('toggle → edit amount → re-toggle (T1.1 regression)', () => {
      it('should not duplicate the suggestion when amount is edited then re-toggled', () => {
        // Reproduction sequence for the original bug:
        //   1. Toggle chip ON (suggestion appended at its static amount)
        //   2. User inline-edits the amount (mutates the stored entry)
        //   3. Identity USED to be (name, type, amount) → edit broke it → chip rendered as unselected
        //   4. Re-tap appended a duplicate → "Disponible à dépenser" inflated
        // After the M1 fix, identity is carried by the __suggestionId tag,
        // which survives amount edits. Chip stays selected after edit and
        // re-tap removes (not duplicates) the entry.
        const suggestion = getOnboardingSuggestions('EUR', echoKey)[0]; // Courses / alimentation, 600

        store.toggleSuggestion(suggestion);
        expect(store.customTransactions()).toHaveLength(1);

        store.updateCustomTransactionAmount(0, 800);
        expect(store.customTransactions()[0].amount).toBe(800);

        // Chip stays selected after the edit (__suggestionId survived the spread).
        expect(
          store.selectedSuggestionIds().has(suggestion.__suggestionId),
        ).toBe(true);

        // Re-toggle removes the entry — does NOT append a duplicate.
        store.toggleSuggestion(suggestion);
        expect(store.customTransactions()).toHaveLength(0);
      });

      it('should remove the edited entry on re-toggle, regardless of amount drift', () => {
        const suggestion = getOnboardingSuggestions('EUR', echoKey)[3]; // Épargne, 500
        store.toggleSuggestion(suggestion);
        store.updateCustomTransactionAmount(0, 1234);

        store.toggleSuggestion(suggestion);

        expect(store.customTransactions()).toEqual([]);
      });
    });
  });
});
