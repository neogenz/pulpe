// swiftlint:disable file_length type_body_length
import Foundation
@testable import Pulpe
import Testing

@Suite(.serialized)
@MainActor
struct OnboardingStateTests {
    /// Creates a clean OnboardingState for testing.
    /// Clears persisted data to ensure test isolation, then sets initial step to .welcome.
    private func makeSUT() -> OnboardingState {
        OnboardingState.clearPersistedData()
        let state = OnboardingState()
        state.currentStep = .welcome
        return state
    }

    /// Combined charge + saving suggestions for tests that exercise toggle/identity
    /// behaviour independent of currency. Uses `.chf` as the canonical reference —
    /// saving labels differ by currency (PUL-119) but UUID + amount (the only things
    /// these tests assert on) are identical across variants.
    private static let allSuggestions: [OnboardingTransaction] =
        OnboardingState.chargeSuggestions + OnboardingState.savingSuggestions(for: .chf)

    @Test func backgroundPause_keepsOnboardingActiveAcrossResumes() throws {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.currentStep = .income
        state.monthlyIncome = 3000
        var sent: [(event: AnalyticsEvent, properties: [String: Any])] = []
        let record = { (event: AnalyticsEvent, properties: [String: Any]) in sent.append((event, properties)) }

        state.capturePaused(send: record)
        state.capturePaused(send: record)

        // One pause per background, and a background never counts as an abandon.
        let events = sent.map(\.event)
        #expect(events == [.onboardingPaused, .onboardingPaused])
        let properties = try #require(sent.first?.properties)
        #expect(properties["last_step"] as? String == "income")
        #expect(properties["pause_method"] as? String == "background")
        #expect(properties["was_authenticated"] as? Bool == false)
        #expect(properties["auth_method"] as? String == "email")
        #expect(!state.hasAbandoned)
        #expect(!state.hasCompleted)
        #expect(state.currentStep == .income)
        state.nextStep()
        #expect(state.currentStep == .charges)
    }

    @Test func foregroundReturn_resumesOnlyAfterAPause() throws {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.currentStep = .charges
        var sent: [(event: AnalyticsEvent, properties: [String: Any])] = []
        let record = { (event: AnalyticsEvent, properties: [String: Any]) in sent.append((event, properties)) }

        // A launch or an inactive blip without a background has no pause to resume.
        state.captureResumedFromBackground(send: record)
        state.capturePaused(send: record)
        state.captureResumedFromBackground(send: record)
        state.captureResumedFromBackground(send: record)

        #expect(sent.map(\.event) == [.onboardingPaused, .onboardingResumed])
        let properties = try #require(sent.last?.properties)
        #expect(properties["source"] as? String == "foreground")
        #expect(properties["method"] as? String == "email")
        #expect(properties["resumed_at_step"] as? String == "charges")
    }

    // MARK: - canProceed: Required Steps

    @Test
    func canProceed_welcomeStep_alwaysTrue() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        #expect(state.canProceed(from: .welcome))
    }

    @Test
    func canProceed_firstName_falseWhenEmpty() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.firstName = ""
        #expect(!state.canProceed(from: .firstName))
    }

    @Test
    func canProceed_firstName_falseWhenWhitespaceOnly() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.firstName = "   "
        #expect(!state.canProceed(from: .firstName))
    }

    @Test
    func canProceed_firstName_trueWhenValid() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.firstName = "Max"
        #expect(state.canProceed(from: .firstName))
    }

    @Test
    func canProceed_income_falseWhenNil() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.monthlyIncome = nil
        #expect(!state.canProceed(from: .income))
    }

    @Test
    func canProceed_income_falseWhenZero() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.monthlyIncome = 0
        #expect(!state.canProceed(from: .income))
    }

    @Test
    func canProceed_income_trueWhenPositive() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.monthlyIncome = 3000
        #expect(state.canProceed(from: .income))
    }

    // MARK: - canProceed: Optional Steps

    @Test
    func canProceed_charges_alwaysTrue() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        #expect(state.canProceed(from: .charges))
    }

    @Test
    func canProceed_savings_alwaysTrue() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        #expect(state.canProceed(from: .savings))
    }

    // MARK: - Navigation: Forward Blocked When Invalid

    @Test
    func nextStep_advancesFromWelcomeToFirstName() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.currentStep = .welcome
        state.nextStep()
        #expect(state.currentStep == .firstName)
    }

    @Test
    func previousStep_goesBackFromFirstNameToWelcome() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.currentStep = .firstName
        state.previousStep()
        #expect(state.currentStep == .welcome)
    }

    @Test
    func previousStep_emitsStepBackOnlyWhenReported() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        var sent: [AnalyticsEvent] = []
        let record = { (event: AnalyticsEvent, _: [String: Any]) in sent.append(event) }

        state.currentStep = .firstName
        state.previousStep(reportsStepBack: false, send: record)
        #expect(sent.isEmpty)

        state.currentStep = .firstName
        state.previousStep(send: record)
        #expect(sent == [.onboardingStepBack])
    }

    @Test
    func previousStep_doesNothingAtWelcome() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.currentStep = .welcome
        state.previousStep()
        #expect(state.currentStep == .welcome)
    }

    @Test
    func nextStep_setsReadyToCompleteAtBudgetPreview() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.configureEmailUser(UserInfo(id: "1", email: "t@t.com"))
        state.currentStep = .budgetPreview
        state.nextStep()
        #expect(state.readyToComplete)
        #expect(state.currentStep == .budgetPreview)
    }

    @Test
    func needsPinBeforePreview_onlyForAuthenticatedUserWithoutPin() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        #expect(!state.needsPinBeforePreview)

        state.configureEmailUser(UserInfo(id: "1", email: "t@t.com"))
        #expect(state.needsPinBeforePreview)

        state.hasCompletedPinSetup = true
        #expect(!state.needsPinBeforePreview)
    }

    @Test
    func nextStep_fromSavingsWithPinPending_landsOnBudgetPreview() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.configureEmailUser(UserInfo(id: "1", email: "t@t.com"))
        state.currentStep = .savings
        state.nextStep()
        #expect(state.currentStep == .budgetPreview)
    }

    @Test
    func nextStep_authenticatedUser_skipsRegistrationForward() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.configureEmailUser(UserInfo(id: "1", email: "t@t.com"))
        state.currentStep = .firstName
        state.nextStep()
        #expect(state.currentStep == .income)
    }

    @Test
    func previousStep_authenticatedUser_skipsRegistrationBack() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.configureEmailUser(UserInfo(id: "1", email: "t@t.com"))
        state.currentStep = .income
        state.previousStep()
        #expect(state.currentStep == .firstName)
    }

    // MARK: - Email Validation

    @Test(arguments: ["user@example.com", "test.user@domain.org", "a@b.co", "user+tag@gmail.com"])
    func isEmailValid_validEmails(email: String) {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.email = email
        #expect(state.isEmailValid)
    }

    @Test(arguments: ["", "not-an-email", "@domain.com", "user@", "user@domain", "user @example.com"])
    func isEmailValid_invalidEmails(email: String) {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.email = email
        #expect(!state.isEmailValid)
    }

    // MARK: - canSubmitRegistration

    @Test
    func canSubmitRegistration_validEmail_returnsTrue() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.email = "max@example.com"
        #expect(state.canSubmitRegistration)
    }

    @Test
    func canSubmitRegistration_invalidEmail_returnsFalse() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.email = "not-valid"
        #expect(!state.canSubmitRegistration)
    }

    @Test
    func canSubmitRegistration_isLoading_returnsFalse() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.email = "max@example.com"
        state.isLoading = true
        #expect(!state.canSubmitRegistration)
    }

    // MARK: - Expenses Calculations

    @Test
    func totalExpenses_allNil_returnsZero() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        #expect(state.totalExpenses == 0)
    }

    @Test
    func totalExpenses_mixedValues_returnsSumOfNonNil() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.housingCosts = 1500
        state.healthInsurance = 400
        state.transportCosts = 100
        #expect(state.totalExpenses == 2000)
    }

    @Test
    func availableToSpend_incomeMinusExpenses() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.monthlyIncome = 5000
        state.housingCosts = 1500
        state.healthInsurance = 400
        #expect(state.availableToSpend == 3100)
    }

    @Test
    func availableToSpend_noIncome_returnsNegativeExpenses() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.housingCosts = 1500
        #expect(state.availableToSpend == -1500)
    }

    // MARK: - Progress

    @Test
    func progressPercentage_welcomeIsZero() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.currentStep = .welcome
        #expect(state.progressPercentage == 0)
    }

    @Test
    func progressPercentage_budgetPreviewIs100() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.currentStep = .budgetPreview
        #expect(state.progressPercentage == 100)
    }

    @Test
    func progressPercentage_increasesMonotonically() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        var previousPercentage: Double = -1
        for step in OnboardingStep.allCases {
            state.currentStep = step
            #expect(state.progressPercentage >= previousPercentage)
            previousPercentage = state.progressPercentage
        }
    }

    // MARK: - Persistence

    @Test
    func saveAndLoad_roundTrips() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.firstName = "Marie"
        state.currentStep = .charges
        state.saveToStorage()

        let restored = OnboardingState()
        #expect(restored.firstName == "Marie")
        #expect(restored.currentStep == .charges)
    }

    @Test
    func saveAndLoad_persistsDecimalFields() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.firstName = "Marie"
        state.currentStep = .savings
        state.monthlyIncome = 5000
        state.housingCosts = 1500
        state.healthInsurance = 400
        state.phonePlan = 50
        state.transportCosts = 100
        state.leasingCredit = 300
        state.saveToStorage()

        let restored = OnboardingState()
        #expect(restored.monthlyIncome == 5000)
        #expect(restored.housingCosts == 1500)
        #expect(restored.healthInsurance == 400)
        #expect(restored.phonePlan == 50)
        #expect(restored.transportCosts == 100)
        #expect(restored.leasingCredit == 300)
    }

    @Test
    func saveAndLoad_nilDecimalFieldsRemainNil() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.firstName = "Marie"
        state.currentStep = .income
        state.monthlyIncome = 5000
        state.saveToStorage()

        let restored = OnboardingState()
        #expect(restored.monthlyIncome == 5000)
        #expect(restored.housingCosts == nil)
        #expect(restored.healthInsurance == nil)
        #expect(restored.phonePlan == nil)
        #expect(restored.transportCosts == nil)
        #expect(restored.leasingCredit == nil)
    }

    @Test
    func saveAndLoad_persistsMidFlowPinCompletion() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.firstName = "Marie"
        state.currentStep = .budgetPreview
        state.hasCompletedPinSetup = true
        state.saveToStorage()

        let restored = OnboardingState()
        #expect(restored.hasCompletedPinSetup == true)
        #expect(restored.currentStep == .budgetPreview)
    }

    @Test
    func saveAndLoad_legacyDraftWithoutPinFlag_defaultsToFalse() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.firstName = "Marie"
        state.currentStep = .savings
        state.saveToStorage()

        let restored = OnboardingState()
        #expect(restored.hasCompletedPinSetup == false)
    }

    // MARK: - Edit Round-Trip

    @Test
    func jumpToStepForEdit_setsReturnStepAndNavigates() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.currentStep = .budgetPreview
        state.jumpToStepForEdit(.income)

        #expect(state.currentStep == .income)
        #expect(state.editReturnStep == .budgetPreview)
    }

    @Test
    func nextStep_withEditReturn_returnsToPreview() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.currentStep = .income
        state.editReturnStep = .budgetPreview
        state.monthlyIncome = 5000

        state.nextStep()

        #expect(state.currentStep == .budgetPreview)
        #expect(state.editReturnStep == nil)
    }

    @Test
    func previousStep_withEditReturn_returnsToPreview() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.currentStep = .charges
        state.editReturnStep = .budgetPreview

        state.previousStep()

        #expect(state.currentStep == .budgetPreview)
        #expect(state.editReturnStep == nil)
    }

    @Test
    func clearStorage_removesPersistedData() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.firstName = "Marie"
        state.currentStep = .charges
        state.saveToStorage()
        state.clearStorage()

        let restored = OnboardingState()
        #expect(restored.firstName.isEmpty)
        #expect(restored.currentStep == .welcome)
    }

    // MARK: - Template Creation

    @Test
    func createTemplateData_mapsFieldsCorrectly() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.monthlyIncome = 5000
        state.housingCosts = 1500
        state.healthInsurance = 400
        state.phonePlan = 50
        state.transportCosts = 100
        state.leasingCredit = 300

        let template = state.createTemplateData()
        // Compared through `AppLocale` rather than against the French literals: the
        // template name and description are user copy now, so a suite that switched
        // the app language before this one would otherwise fail it.
        #expect(template.name == AppLocale.string("Mois Standard"))
        #expect(template.description == AppLocale.string("Créé pendant l'inscription"))
        #expect(template.isDefault == true)
        #expect(template.monthlyIncome == 5000)
        #expect(template.housingCosts == 1500)
        #expect(template.healthInsurance == 400)
        #expect(template.phonePlan == 50)
        #expect(template.transportCosts == 100)
        #expect(template.leasingCredit == 300)
    }

    @Test
    func createTemplateData_nilExpensesRemainNil() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.monthlyIncome = 5000

        let template = state.createTemplateData()
        #expect(template.monthlyIncome == 5000)
        #expect(template.housingCosts == nil)
        #expect(template.healthInsurance == nil)
        #expect(template.phonePlan == nil)
        #expect(template.transportCosts == nil)
        #expect(template.leasingCredit == nil)
    }

    // MARK: - Custom Transactions

    @Test
    func addCustomTransaction_appendsToArray() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        let tx = OnboardingTransaction(
            amount: 50, type: .expense, name: "Spotify",
            description: nil
        )
        state.addCustomTransaction(tx)

        #expect(state.customTransactions.count == 1)
        #expect(state.customTransactions[0].name == "Spotify")
        #expect(state.customTransactions[0].amount == 50)
    }

    @Test
    func removeCustomTransaction_removesAtIndex() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        let tx1 = OnboardingTransaction(
            amount: 50, type: .expense, name: "Spotify",
            description: nil
        )
        let tx2 = OnboardingTransaction(
            amount: 30, type: .expense, name: "Netflix",
            description: nil
        )
        state.addCustomTransaction(tx1)
        state.addCustomTransaction(tx2)
        state.removeCustomTransaction(at: 0)

        #expect(state.customTransactions.count == 1)
        #expect(state.customTransactions[0].name == "Netflix")
    }

    @Test
    func totalExpenses_includesCustomTransactions() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.housingCosts = 1500
        let tx = OnboardingTransaction(
            amount: 50, type: .expense, name: "Spotify",
            description: nil
        )
        state.addCustomTransaction(tx)

        #expect(state.totalExpenses == 1550)
    }

    @Test
    func createTemplateData_mapsCustomTransactions() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        let tx = OnboardingTransaction(
            amount: 50, type: .expense, name: "Spotify",
            description: nil
        )
        state.addCustomTransaction(tx)

        let template = state.createTemplateData()
        #expect(template.customTransactions.count == 1)
        #expect(template.customTransactions[0].name == "Spotify")
        #expect(template.customTransactions[0].amount == 50)
        #expect(template.customTransactions[0].type == .expense)
        #expect(template.customTransactions[0].expenseType == .fixed)
    }

    @Test
    func updateCustomTransactionAmount_updatesCorrectIndex() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        let tx1 = OnboardingTransaction(
            amount: 50, type: .expense, name: "Spotify",
            description: nil
        )
        let tx2 = OnboardingTransaction(
            amount: 30, type: .saving, name: "Épargne",
            description: nil
        )
        state.addCustomTransaction(tx1)
        state.addCustomTransaction(tx2)
        state.updateCustomTransactionAmount(at: 1, amount: 100)

        #expect(state.customTransactions[0].amount == 50)
        #expect(state.customTransactions[1].amount == 100)
        #expect(state.customTransactions[1].name == "Épargne")
        #expect(state.customTransactions[1].type == .saving)
    }

    @Test
    func updateCustomTransactionAmount_outOfBounds_doesNothing() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        let tx = OnboardingTransaction(
            amount: 50, type: .expense, name: "Spotify",
            description: nil
        )
        state.addCustomTransaction(tx)
        state.updateCustomTransactionAmount(at: 5, amount: 100)

        #expect(state.customTransactions.count == 1)
        #expect(state.customTransactions[0].amount == 50)
    }

    // MARK: - Suggestion Toggle

    @Test
    func toggleSuggestion_addsWhenNotSelected() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        let suggestion = Self.allSuggestions[0]
        state.toggleSuggestion(suggestion)

        #expect(state.customTransactions.count == 1)
        #expect(state.customTransactions[0].name == suggestion.name)
        #expect(state.customTransactions[0].amount == suggestion.amount)
    }

    @Test
    func toggleSuggestion_removesWhenAlreadySelected() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        let suggestion = Self.allSuggestions[0]
        state.toggleSuggestion(suggestion)
        #expect(state.customTransactions.count == 1)

        state.toggleSuggestion(suggestion)
        #expect(state.customTransactions.isEmpty)
    }

    @Test
    func isSuggestionSelected_returnsTrueWhenPresent() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        let suggestion = Self.allSuggestions[0]
        #expect(!state.isSuggestionSelected(suggestion))

        state.toggleSuggestion(suggestion)
        #expect(state.isSuggestionSelected(suggestion))
    }

    @Test
    func toggleSuggestion_doesNotAffectOtherSuggestions() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        let first = Self.allSuggestions[0]
        let second = Self.allSuggestions[1]
        state.toggleSuggestion(first)
        state.toggleSuggestion(second)

        #expect(state.customTransactions.count == 2)

        state.toggleSuggestion(first)
        #expect(state.customTransactions.count == 1)
        #expect(state.customTransactions[0].name == second.name)
    }

    @Test
    func totalExpenses_includesSuggestions() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.housingCosts = 1500
        let suggestion = Self.allSuggestions[0] // 600
        state.toggleSuggestion(suggestion)

        #expect(state.totalExpenses == 2100)
    }

    @Test
    func suggestions_hasExpectedCount() {
        #expect(OnboardingState.chargeSuggestions.count == 3)
        #expect(OnboardingState.savingSuggestions(for: .chf).count == 2)
        #expect(OnboardingState.savingSuggestions(for: .eur).count == 2)
    }

    /// The validated boards write « Courses » and « 3e pilier »; the other languages keep their words.
    @Test(arguments: [
        (SupportedLocale.fr, "Courses", "3e pilier"),
        (SupportedLocale.de, "Einkauf / Essen", "Säule 3a"),
        (SupportedLocale.en, "Groceries / food", "Third pillar"),
        (SupportedLocale.it, "Spesa / alimentari", "Terzo pilastro")
    ])
    func suggestions_followTheBoardNames(language: SupportedLocale, groceries: String, pillar: String) {
        let locale = AppLocale.uiLocale(for: language)

        #expect(AppLocale.string("onboarding.suggestion.groceries", locale: locale) == groceries)
        #expect(AppLocale.string("3e pilier", locale: locale) == pillar)
        #expect(OnboardingState.chargeSuggestions[0].name == AppLocale.string("onboarding.suggestion.groceries"))
    }

    @Test(arguments: [
        ("Courses", "Courses / alimentation"),
        ("3e pilier", "3ème pilier"),
        ("Restaurants & sorties", "Restaurants & sorties"),
        ("Säule 3a", "Säule 3a")
    ])
    func suggestionToggled_sendsTheNameDashboardsAlreadyCount(shown: String, sent: String) {
        let suggestion = OnboardingTransaction(amount: 600, type: .expense, name: shown)

        let properties = OnboardingState.suggestionToggledProperties(suggestion, selected: true)

        #expect(properties["suggestion_name"] as? String == sent)
    }

    /// PUL-119: the retirement-pillar saving suggestion is labelled per currency —
    /// Swiss users see "3e pilier", others "Épargne retraite". UUID + amount are
    /// identical so chip identity stays currency-agnostic (see `isKnownSuggestion`).
    @Test
    func savingSuggestions_retirementPillarLabel_variesByCurrency() {
        let chfPillar = OnboardingState.savingSuggestions(for: .chf)[1]
        let eurPillar = OnboardingState.savingSuggestions(for: .eur)[1]

        #expect(chfPillar.name == AppLocale.string("3e pilier"))
        #expect(eurPillar.name == AppLocale.string("Épargne retraite"))
        // The point of the test is that the two labels differ, whatever the language.
        #expect(chfPillar.name != eurPillar.name)
        // UUID + amount stay identical across both variants → identity unaffected.
        #expect(chfPillar.id == eurPillar.id)
        #expect(chfPillar.amount == 587)
        #expect(eurPillar.amount == 587)
        #expect(OnboardingState.isKnownSuggestion(chfPillar))
        #expect(OnboardingState.isKnownSuggestion(eurPillar))
    }

    /// Locks the `?? UUID()` fallback in `makeStaticSuggestion` as unreachable.
    /// If someone fat-fingers a hardcoded literal the suggestions would silently
    /// get random UUIDs — chip selection would still work within a session but
    /// cold-start identity would break. This test catches the typo at CI time.
    @Test
    func suggestions_haveStableUniqueUUIDs() {
        let ids = Self.allSuggestions.map(\.id)
        #expect(Set(ids).count == ids.count, "Suggestion UUIDs must be unique")
        // All expected UUIDs have the "F1A1E501-C0A5-4000-A000" prefix. If the
        // `?? UUID()` fallback triggered we'd see a random UUID here.
        for id in ids {
            #expect(
                id.uuidString.hasPrefix("F1A1E501-C0A5-4000-A000-"),
                "Suggestion UUID fell back to random — a literal failed to parse"
            )
        }
    }

    // MARK: - T1.1 Regression: toggle → edit amount → re-toggle does not duplicate

    /// Reproduction sequence for the original duplicate-entry bug:
    ///   1. Toggle chip ON (suggestion appended at its static amount)
    ///   2. User opens the edit sheet on the row, mutates the amount via `replaceCustomTransaction`
    ///   3. Triple-match identity USED to fail because the amount changed → chip rendered as unselected
    ///   4. Re-tap appended a duplicate → `availableToSpend` inflated
    /// After the fix, identity is `name + type` only, so the chip stays selected after edit
    /// and re-tap removes (not duplicates) the entry. Iterates over every suggestion to
    /// guarantee both expense and saving paths are covered.
    @Test
    func toggleSuggestion_afterAmountEdit_doesNotDuplicate_allSuggestions() {
        for suggestion in Self.allSuggestions {
            let state = makeSUT()
            defer { OnboardingState.clearPersistedData() }

            state.toggleSuggestion(suggestion)
            #expect(state.customTransactions.count == 1)

            // Simulate the edit sheet flow: replace by id with a new amount.
            let original = state.customTransactions[0]
            let edited = OnboardingTransaction(
                id: original.id,
                amount: original.amount + 200,
                type: original.type,
                name: original.name,
                description: original.description,
                expenseType: original.expenseType,
                isRecurring: original.isRecurring
            )
            state.replaceCustomTransaction(id: original.id, with: edited)

            #expect(state.customTransactions.count == 1)
            #expect(state.customTransactions[0].amount == original.amount + 200)

            // Chip stays selected — identity is (name, type) only.
            #expect(state.isSuggestionSelected(suggestion))

            // Re-toggle removes the entry — does NOT append a duplicate.
            state.toggleSuggestion(suggestion)
            #expect(state.customTransactions.isEmpty)
        }
    }

    @Test
    func toggleSuggestion_afterAmountEdit_neverInflatesAvailableToSpend() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.monthlyIncome = 5000

        let suggestion = Self.allSuggestions[0] // Courses, 600 expense
        state.toggleSuggestion(suggestion)

        let original = state.customTransactions[0]
        let edited = OnboardingTransaction(
            id: original.id,
            amount: 800,
            type: original.type,
            name: original.name
        )
        state.replaceCustomTransaction(id: original.id, with: edited)

        // Re-toggle removes the entry rather than adding a duplicate at 600.
        state.toggleSuggestion(suggestion)

        #expect(state.customTransactions.isEmpty)
        #expect(state.availableToSpend == 5000)
    }

    // MARK: - M1 Regression: suggestion chip must not clobber manual rows

    /// Reproduction sequence for the M1 name-collision bug:
    ///   1. User manually adds a row named exactly "Courses" (800 CHF)
    ///   2. Under the old `name + type` identity, the Courses chip silently
    ///      flipped to "selected" on the next render.
    ///   3. Tapping the chip called `toggleSuggestion` which matched by
    ///      `name + type` and removed the user's 800 CHF row.
    /// After the M1 fix, identity is the stable suggestion UUID. Manual rows
    /// use a fresh `UUID()` and are immune to the chip's toggle.
    @Test
    func toggleSuggestion_doesNotClobberManualRowWithSameName() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        // 1) User adds a manual charge that happens to share the chip's label.
        //    Read from the chip so the collision holds in every language.
        let manualCollision = OnboardingTransaction(
            amount: 800,
            type: .expense,
            name: OnboardingState.chargeSuggestions[0].name
        )
        state.addCustomTransaction(manualCollision)

        // 2) The chip must NOT register as selected — identity is by id, not name.
        let coursesSuggestion = OnboardingState.chargeSuggestions[0]
        #expect(!state.isSuggestionSelected(coursesSuggestion))

        // 3) Toggling the chip adds the suggestion row alongside the manual one.
        state.toggleSuggestion(coursesSuggestion)
        #expect(state.customTransactions.count == 2)
        #expect(state.isSuggestionSelected(coursesSuggestion))

        // 4) Toggling the chip off only removes the suggestion row.
        state.toggleSuggestion(coursesSuggestion)
        #expect(state.customTransactions.count == 1)
        #expect(state.customTransactions.first?.id == manualCollision.id)
        #expect(state.customTransactions.first?.amount == 800)
    }

    // MARK: - H2 Regression: budget_preview completion is idempotent

    @Test
    func nextStep_budgetPreview_analyticsGuardIsIdempotent_completionReArms() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.configureEmailUser(UserInfo(id: "1", email: "t@t.com"))
        state.currentStep = .budgetPreview

        state.nextStep()
        #expect(state.readyToComplete)
        #expect(state.hasEmittedBudgetPreviewCompleted)

        // Simulate the error-retry path: `OnboardingFlow.finishOnboarding` flips
        // `readyToComplete` back to false on backend failure, then the user taps
        // Continuer again.
        state.readyToComplete = false
        state.nextStep()

        // The funnel event stays fired exactly once (idempotency flag sticks)…
        #expect(state.hasEmittedBudgetPreviewCompleted)
        // …but the completion trigger re-arms so the retry actually proceeds.
        #expect(state.readyToComplete)
    }

    // MARK: - H3 Regression: custom-tx UUIDs survive cold-start

    @Test
    func saveAndLoad_preservesCustomTransactionIds() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        let tx1 = OnboardingTransaction(amount: 50, type: .expense, name: "Spotify")
        let tx2 = OnboardingTransaction(amount: 30, type: .saving, name: "Vacances")
        state.addCustomTransaction(tx1)
        state.addCustomTransaction(tx2)
        state.saveToStorage()

        let restored = OnboardingState()
        #expect(restored.customTransactions.count == 2)
        #expect(restored.customTransactions[0].id == tx1.id)
        #expect(restored.customTransactions[1].id == tx2.id)
    }

    @Test
    func saveAndLoad_preservesSuggestionIdentityAcrossColdStart() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        let suggestion = OnboardingState.chargeSuggestions[0]
        state.toggleSuggestion(suggestion)
        state.saveToStorage()

        let restored = OnboardingState()
        // The chip must still render as selected after cold-start — the stable
        // suggestion UUID is what makes `isSuggestionSelected` find the row.
        #expect(restored.isSuggestionSelected(suggestion))
    }

    // MARK: - Running Totals

    @Test
    func totalCharges_includesHardcodedAndCustomExpenses() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.housingCosts = 1500
        state.healthInsurance = 400
        let tx = OnboardingTransaction(
            amount: 50, type: .expense, name: "Spotify",
            description: nil
        )
        state.addCustomTransaction(tx)

        #expect(state.totalCharges == 1950)
    }

    @Test
    func totalCharges_excludesSavings() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.housingCosts = 1500
        let saving = OnboardingTransaction(
            amount: 500, type: .saving, name: "Épargne",
            description: nil
        )
        state.addCustomTransaction(saving)

        #expect(state.totalCharges == 1500)
    }

    @Test
    func totalSavings_onlyIncludesSavingType() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        let saving = OnboardingTransaction(
            amount: 500, type: .saving, name: "Épargne",
            description: nil
        )
        let expense = OnboardingTransaction(
            amount: 100, type: .expense, name: "Spotify",
            description: nil
        )
        state.addCustomTransaction(saving)
        state.addCustomTransaction(expense)

        #expect(state.totalSavings == 500)
    }

    @Test
    func totalIncome_includesMainAndCustomIncomes() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.monthlyIncome = 5000
        let extraIncome = OnboardingTransaction(
            amount: 500, type: .income, name: "Freelance",
            description: nil
        )
        state.addCustomTransaction(extraIncome)

        #expect(state.totalIncome == 5500)
    }

    // MARK: - Multi-Currency E2E (EUR path)

    @Test
    func currency_defaultsToCHF() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        #expect(state.currency == .chf)
    }

    @Test
    func currency_canSwitchToEUR() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.currency = .eur
        #expect(state.currency == .eur)
    }

    /// PUL-100 parity with the webapp `onCurrencyChange`: health insurance is a
    /// CHF-only onboarding line. Switching to EUR must drop any entered amount so
    /// a value typed in CHF can't silently leak into a French budget where the
    /// field is hidden.
    @Test
    func selectCurrency_switchingToEUR_dropsHealthInsurance() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.healthInsurance = 400

        state.selectCurrency(.eur)

        #expect(state.currency == .eur)
        #expect(state.healthInsurance == nil)
    }

    @Test
    func selectCurrency_stayingInCHF_keepsHealthInsurance() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.healthInsurance = 400

        state.selectCurrency(.chf)

        #expect(state.currency == .chf)
        #expect(state.healthInsurance == 400)
    }

    @Test
    func selectCurrency_switchingToEUR_excludesHealthInsuranceFromTemplateAndCharges() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }
        state.housingCosts = 1200
        state.healthInsurance = 400

        state.selectCurrency(.eur)

        let template = state.createTemplateData()
        #expect(template.healthInsurance == nil)
        #expect(!state.fixedChargeLines.contains { $0.label == AppLocale.string("Assurance maladie") })
        // Housing is a currency-agnostic charge — it must survive the switch.
        #expect(template.housingCosts == 1200)
    }

    @Test
    func saveAndLoad_persistsEURCurrency() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.firstName = "Claude"
        state.currency = .eur
        state.monthlyIncome = 4200
        state.housingCosts = 1200
        state.healthInsurance = 350
        state.currentStep = .budgetPreview
        state.saveToStorage()

        let restored = OnboardingState()

        #expect(restored.currency == .eur)
        #expect(restored.firstName == "Claude")
        #expect(restored.monthlyIncome == 4200)
        #expect(restored.housingCosts == 1200)
        #expect(restored.healthInsurance == 350)
        #expect(restored.currentStep == .budgetPreview)
    }

    @Test
    func saveAndLoad_legacyDraftWithoutCurrency_fallsBackToCHF() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.firstName = "Legacy"
        state.monthlyIncome = 3000
        state.saveToStorage()

        let restored = OnboardingState()

        // Default is CHF — the persistence layer should handle legacy drafts
        // where the currency field didn't exist or decoded to nil.
        #expect(restored.currency == .chf)
        #expect(restored.firstName == "Legacy")
    }

    @Test
    func availableToSpend_computedCorrectlyInEURContext() {
        let state = makeSUT()
        defer { OnboardingState.clearPersistedData() }

        state.currency = .eur
        state.monthlyIncome = 4000
        state.housingCosts = 1200
        state.healthInsurance = 300
        let savingTx = OnboardingTransaction(
            amount: 500, type: .saving, name: "Épargne",
            description: nil
        )
        state.addCustomTransaction(savingTx)

        // Totals are currency-agnostic — the same arithmetic works for EUR
        #expect(state.totalIncome == 4000)
        #expect(state.totalCharges == 1500)
        #expect(state.totalSavings == 500)
        #expect(state.availableToSpend == 2000)
    }

    @Test
    func decimalFormatting_asCurrencyEUR_producesEuroSignSuffix() {
        let amount: Decimal = 1234.56

        let formatted = amount.asCurrency(.eur)

        #expect(formatted.hasSuffix("€"))
        #expect(!formatted.contains("EUR"))
        #expect(formatted.contains("1"))
        #expect(formatted.contains("234"))
    }

    @Test
    func decimalFormatting_asCurrencyCHF_keepsCodeSuffix() {
        let amount: Decimal = 1234.56

        let formatted = amount.asCurrency(.chf)

        #expect(formatted.hasSuffix("CHF"))
    }

    @Test
    func decimalFormatting_asCurrencyEUR_keepsCentsAndUsesEuroSign() {
        let amount: Decimal = 1234.56

        let formatted = amount.asCurrency(.eur)

        #expect(formatted.hasSuffix("234,56 €"))
        #expect(!formatted.contains("EUR"))
    }

    @Test("asCurrency uses the currency's display symbol as suffix", arguments: [
        (SupportedCurrency.chf, "CHF"),
        (SupportedCurrency.eur, "€"),
    ])
    func decimalFormatting_asCurrency_suffixMatchesCurrencySymbol(
        currency: SupportedCurrency,
        expectedSuffix: String
    ) {
        let formatted = Decimal(1234.56).asCurrency(currency)
        #expect(formatted.hasSuffix(expectedSuffix),
                "Expected suffix \(expectedSuffix) for \(currency), got: \(formatted)")
    }

    // MARK: - Emotion State

    @Test
    func emotionState_withLargeMarginBelow80Percent_isComfortable() {
        let state = OnboardingState()
        state.monthlyIncome = 5000
        state.housingCosts = 1000 // 20% ratio

        #expect(state.emotionState == .comfortable)
    }

    @Test
    func emotionState_atOrAbove80PercentRatio_isTight() {
        let state = OnboardingState()
        state.monthlyIncome = 1000
        state.housingCosts = 800 // 80% ratio exactly

        #expect(state.emotionState == .tight)
    }

    @Test
    func emotionState_withRatioBetween80And100_isTight() {
        let state = OnboardingState()
        state.monthlyIncome = 2000
        state.housingCosts = 1800 // 90% ratio

        #expect(state.emotionState == .tight)
    }

    @Test
    func emotionState_whenExpensesExceedIncome_isDeficit() {
        let state = OnboardingState()
        state.monthlyIncome = 2000
        state.housingCosts = 2500 // 125% ratio, available = -500

        #expect(state.emotionState == .deficit)
    }

    @Test
    func emotionState_usesCentPrecision() {
        let state = OnboardingState()
        state.monthlyIncome = 58.50
        state.housingCosts = 58.504
        #expect(state.emotionState == .tight)

        state.housingCosts = 58.51
        #expect(state.emotionState == .deficit)
    }

    @Test
    func emotionState_withoutExpenses_isComfortable() {
        let state = OnboardingState()
        state.monthlyIncome = 3000

        #expect(state.emotionState == .comfortable)
    }

    // MARK: - Skipped optional steps

    @Test func isStepSkipped_optionalStepWithoutAmountsIsSkipped() {
        let state = OnboardingState()
        #expect(state.isStepSkipped(.charges))
        #expect(state.isStepSkipped(.savings))
    }

    @Test func isStepSkipped_chargesWithAnAmountIsAnswered() {
        let state = OnboardingState()
        state.housingCosts = 1_200
        #expect(!state.isStepSkipped(.charges))
    }

    @Test func isStepSkipped_requiredStepsNeverReportSkipped() {
        let state = OnboardingState()
        #expect(!state.isStepSkipped(.income))
        #expect(!state.isStepSkipped(.firstName))
    }
}
