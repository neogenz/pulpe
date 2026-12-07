import Foundation

/// What the element sheet holds, with its validation and its payloads, away from the view.
struct AssetFormDraft: Equatable {
    var name = ""
    var direction: AssetDirection = .own
    var currency: SupportedCurrency = .chf
    /// `nil` until a Type is picked or typed.
    var category: AssetCategoryChoice?
    /// Always a magnitude; `isOverdraft` carries the sign of an account.
    var amount: Decimal?
    var isOverdraft = false
    /// « Compter dans mon budget du mois »: on for a new element (CA1).
    var countsInBudget = true {
        didSet { swapUntouchedBankPrefill(from: oldValue) }
    }
    /// « Cet argent est sur un de tes comptes ? » (PUL-393): the account that funds a new separated one.
    var fundedFromAssetId: String? {
        didSet {
            guard fundedFromAssetId != oldValue else { return }
            fundedFromBudget = nil
            if let fundedFromAssetId { holdingAccountId = fundedFromAssetId }
        }
    }
    /// « Cet argent compte-t-il déjà dans ton budget ? » (PUL-393): `nil` until the user answers.
    var fundedFromBudget: Bool?
    /// « Son argent est sur » (PUL-388): the budget account where a separated account's money sits at the bank.
    var holdingAccountId: String?
    /// The account being edited; `nil` on a creation.
    private(set) var accountId: String?
    /// The separated accounts this budget account holds (PUL-388): its bank balance includes their money.
    private(set) var held: [Asset] = []
    /// What the bank shows at opening, the prefill of the value (PUL-388).
    private var prefilledBank: Decimal?
    /// The account's own last value, what the field shows instead of the bank figure once the account is set aside.
    private var ownValue: Decimal?

    init(currency: SupportedCurrency = .chf) {
        self.currency = currency
    }

    /// `assets` are the accounts of « Mon patrimoine »: an account that holds separated money opens on the
    /// balance its bank shows (PUL-388), and `submission` saves what is left for the budget.
    init(asset: Asset, assets: [Asset] = []) {
        accountId = asset.id
        holdingAccountId = asset.holdingAccountId
        name = asset.name
        direction = asset.direction
        currency = asset.currency
        category = .existing(id: asset.categoryId)
        amount = asset.latestValue.magnitude
        isOverdraft = asset.direction == .own && asset.latestValue < 0
        countsInBudget = !asset.separatedFromBudget
        if asset.direction == .own, !asset.separatedFromBudget {
            held = AccountSides.accountsHeldOn(assets, holdingIds: [asset.id])
        }
        if !held.isEmpty {
            let bank = AccountReconciliation.bankBalance(of: asset, held: held)
            amount = bank.magnitude
            isOverdraft = bank < 0
            prefilledBank = bank
            ownValue = asset.latestValue
        }
    }

    /// Shown under the setting once it is off (CA1).
    static let separatedHint = AppLocale.string("""
        Les mouvements de ce compte restent visibles dans ton budget, mais ne changent ni Disponible à dépenser \
        ni ce qui passe au mois suivant. Seule la valeur de ce compte bouge.
        """)

    /// Separating the default account takes it off the setting (CA6): said before saving.
    func defaultAccountWarning(original: Asset?, defaultId: String?) -> String? {
        guard let original, original.id == defaultId, !original.separatedFromBudget, !countsInBudget else { return nil }
        return AppLocale.string("\(original.name) ne sera plus ton compte par défaut")
    }

    // MARK: - Types

    struct TypeOptions: Equatable {
        /// Types an element of this direction already uses, most used first.
        let used: [AssetCategory]
        /// Suggested names for this direction that no listed Type carries.
        let suggestions: [String]

        /// The most used Type of the direction, or its first suggestion.
        var defaultChoice: AssetCategoryChoice? {
            if let first = used.first { return .existing(id: first.id) }
            return suggestions.first.map { .starter(name: $0) }
        }
    }

    /// Localized, so a Type created from a suggestion reads in the user's language.
    static func starterNames(for direction: AssetDirection) -> [String] {
        switch direction {
        case .own:
            [
                AppLocale.string("Comptes"), AppLocale.string("Épargne"), AppLocale.string("Placements"),
                AppLocale.string("Cash"), AppLocale.string("Objets de valeur"), AppLocale.string("Biens")
            ]
        case .owe:
            [
                AppLocale.string("Crédit"), AppLocale.string("Hypothèque"),
                AppLocale.string("Leasing"), AppLocale.string("Carte de crédit")
            ]
        }
    }

    /// A Type has no direction of its own: it is offered where its elements are.
    static func typeOptions(
        direction: AssetDirection,
        categories: [AssetCategory],
        assets: [Asset],
        starters: [String]? = nil
    ) -> TypeOptions {
        var uses: [String: Int] = [:]
        for asset in assets where asset.direction == direction {
            uses[asset.categoryId, default: 0] += 1
        }
        let used = categories
            .enumerated()
            .filter { uses[$0.element.id] != nil }
            .sorted { lhs, rhs in
                let (left, right) = (uses[lhs.element.id] ?? 0, uses[rhs.element.id] ?? 0)
                return left == right ? lhs.offset < rhs.offset : left > right
            }
            .map(\.element)
        let taken = Set(used.map { $0.name.lowercased() })
        return TypeOptions(
            used: used,
            suggestions: (starters ?? starterNames(for: direction)).filter { !taken.contains($0.lowercased()) }
        )
    }

    /// A typed name resolves to the matching Type when there is one, hidden ones included, so
    /// the server never sees a duplicate; a blank name is no choice.
    static func choice(forName name: String, existing: [AssetCategory]) -> AssetCategoryChoice? {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        if let match = existing.first(where: { $0.name.lowercased() == trimmed.lowercased() }) {
            return .existing(id: match.id)
        }
        return .starter(name: trimmed)
    }

    // MARK: - Validation

    private var trimmedName: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }

    var isValid: Bool { !trimmedName.isEmpty && category != nil && amount != nil }

    /// Shown once the user has typed then cleared the name, never on a pristine form.
    var nameError: String? {
        trimmedName.isEmpty && !name.isEmpty ? AppLocale.string("Donne-lui un nom") : nil
    }

    // MARK: - Payloads

    /// A debt is what remains due, never negative; an account goes negative as an overdraft.
    var signedValue: Decimal? {
        amount.map { direction == .own && isOverdraft ? -$0 : $0 }
    }

    /// `categoryId` is overwritten by `AssetStore.create` from the Type choice. The funding account
    /// is sent only while the list still offers it: a stale choice never meets the server's refusal.
    func createPayload(
        categoryId: String, accounts: [Asset] = [], baseCurrency: SupportedCurrency = .chf
    ) -> AssetCreate {
        AssetCreate(
            name: trimmedName, categoryId: categoryId, currency: currency, direction: direction,
            inPulpe: false, value: signedValue ?? 0, separatedFromBudget: !countsInBudget,
            fundedFromAssetId: offeredFundedFromAssetId(accounts: accounts),
            holdingAccountId: offeredHoldingAccountId(accounts: accounts),
            fundedFromBudget: showsBudgetFunding(accounts: accounts, baseCurrency: baseCurrency)
                ? fundedFromBudget : nil
        )
    }

    enum Submission: Equatable {
        case create
        case edit(AssetEdit)
        case close
    }

    /// What saving does. An untouched edit just closes: the backend rejects an empty `PATCH`,
    /// and a value left as it was is not a new snapshot.
    func submission(original: Asset?) -> Submission {
        guard let original else { return .create }
        var edit = AssetEdit()
        if trimmedName != original.name { edit.updates = AssetUpdate(name: trimmedName) }
        if countsInBudget == original.separatedFromBudget {
            var updates = edit.updates ?? AssetUpdate()
            updates.separatedFromBudget = !countsInBudget
            edit.updates = updates
        }
        if category != .existing(id: original.categoryId) { edit.category = category }
        if !countsInBudget, holdingAccountId != original.holdingAccountId {
            var updates = edit.updates ?? AssetUpdate()
            updates.holdingAccountId = .some(holdingAccountId)
            edit.updates = updates
        }
        if let value = valueToSave, value != original.latestValue { edit.value = value }
        return edit == AssetEdit() ? .close : .edit(edit)
    }
}

// MARK: - Funded creation (PUL-393)

extension AssetFormDraft {
    var creationSourceRequest: AccountListRequest {
        .creationSource(currency: currency, direction: direction, separated: !countsInBudget, value: signedValue ?? 0)
    }

    func creationSourceChoices(accounts: [Asset]) -> AccountChoices {
        AccountSides.accountChoices(accounts, request: creationSourceRequest)
    }

    func offersCreationSource(accounts: [Asset]) -> Bool {
        !creationSourceChoices(accounts: accounts).isEmpty
    }

    /// Asked on a new account only, and only while there is an account to propose.
    func showsCreationSource(isEditing: Bool, accounts: [Asset]) -> Bool {
        !isEditing && offersCreationSource(accounts: accounts)
    }

    func offeredFundedFromAssetId(accounts: [Asset]) -> String? {
        let offered = creationSourceChoices(accounts: accounts).own
        guard let fundedFromAssetId, offered.contains(where: { $0.id == fundedFromAssetId }) else { return nil }
        return fundedFromAssetId
    }

    func showsBudgetFunding(accounts: [Asset], baseCurrency: SupportedCurrency) -> Bool {
        AccountSides.offersBudgetFunding(
            fundedFromAssetId: offeredFundedFromAssetId(accounts: accounts), currency: currency,
            baseCurrency: baseCurrency
        )
    }

    /// « Ajouter » waits for the answer: no default, the user reads what each one does.
    func needsBudgetFundingAnswer(accounts: [Asset], baseCurrency: SupportedCurrency) -> Bool {
        fundedFromBudget == nil && showsBudgetFunding(accounts: accounts, baseCurrency: baseCurrency)
    }

    /// What « Oui » does: « Je le note en Dépense ce mois-ci : ton disponible baisse de 3 000. » The
    /// answer is required, so a hidden amount keeps the sentence and hides only the figure.
    func budgetFundingEffect(
        accounts: [Asset], baseCurrency: SupportedCurrency, amountsHidden: Bool = false
    ) -> String? {
        guard showsBudgetFunding(accounts: accounts, baseCurrency: baseCurrency), let value = signedValue else {
            return nil
        }
        let amount = amountsHidden ? AppLocale.string("Montant masqué") : value.asAmount(for: currency)
        return AppLocale.string("Je le note en Dépense ce mois-ci : ton disponible baisse de \(amount).")
    }

    /// « Compte courant passera de 5 000 à 2 000 », `nil` without a choice the list still offers.
    func creationSourceSentence(
        accounts: [Asset],
        rates: [SupportedCurrency: Decimal],
        baseCurrency: SupportedCurrency,
        now: Date,
        language: SupportedLocale = AppLocale.current
    ) -> String? {
        guard let funded = offeredFundedFromAssetId(accounts: accounts), let value = signedValue else { return nil }
        let item = MovementEffect.TransferItem(
            amount: value, fromAssetId: funded, toAssetId: nil, transferredAt: now, isCreation: true
        )
        guard let account = MovementEffect.transfer(
            accounts: accounts, rates: rates, baseCurrency: baseCurrency, before: nil, after: item
        )?.accounts.first else { return nil }
        // The effect block's format: no code for the base currency, the code for a foreign one.
        let line = ImpactBlock.AccountLine(account)
        let before = line.text(account.before, blockCurrency: baseCurrency)
        let after = line.text(account.after, blockCurrency: baseCurrency)
        return AppLocale.string(
            "\(account.name) passera de \(before) à \(after)", locale: AppLocale.uiLocale(for: language)
        )
    }
}

// MARK: - Holding account (PUL-388)

extension AssetFormDraft {
    var holdingAccountRequest: AccountListRequest {
        .holdingAccount(accountId: accountId, currency: currency, selectedId: holdingAccountId)
    }

    /// What the field shows and sends: the account picked, only while the list offers it. The pick itself stays, so
    /// a currency switched away and back finds it again, as on the web and Android.
    func offeredHoldingAccountId(accounts: [Asset]) -> String? {
        guard direction == .own, !countsInBudget, let holdingAccountId,
              AccountSides.accountChoices(accounts, request: holdingAccountRequest).own
                  .contains(where: { $0.id == holdingAccountId })
        else { return nil }
        return holdingAccountId
    }

    /// « Son argent est sur »: on a separated account of mine, while the list has an account to offer.
    func showsHoldingAccount(flagEnabled: Bool, accounts: [Asset]) -> Bool {
        flagEnabled && direction == .own && !countsInBudget
            && !AccountSides.accountChoices(accounts, request: holdingAccountRequest).isEmpty
    }

    /// The value is the bank's figure, not the account's own: set aside in the same edit, it holds nothing any more.
    var holdsSeparatedMoney: Bool { countsInBudget && !held.isEmpty }

    /// Turning the setting off puts back the account's own value, and on the bank figure, as long as the field
    /// still holds the other one: a value typed by the user stays.
    private mutating func swapUntouchedBankPrefill(from wasCounted: Bool) {
        guard let prefilledBank, let ownValue, wasCounted != countsInBudget else { return }
        let (untouched, replacement) = countsInBudget ? (ownValue, prefilledBank) : (prefilledBank, ownValue)
        guard signedValue == untouched else { return }
        amount = replacement.magnitude
        isOverdraft = replacement < 0
    }

    /// The typed bank balance split into what the held accounts take and what is left for the budget.
    var bankBreakdown: AccountReconciliation.BankBreakdown? {
        guard holdsSeparatedMoney, let signedValue else { return nil }
        return AccountReconciliation.bankBreakdown(
            totalCents: NSDecimalNumber(decimal: signedValue.rounded(2) * 100).intValue,
            realizedBalance: 0, chosen: held
        )
    }

    /// What saving records as the value: « Pour ton budget » for an account that holds, else what was typed.
    /// Set aside in the same edit, the bank figure typed back would count the held accounts twice, and the account's
    /// own value changes nothing: no value.
    fileprivate var valueToSave: Decimal? {
        if let bankBreakdown { return bankBreakdown.forBudget }
        return signedValue == prefilledBank || signedValue == ownValue ? nil : signedValue
    }
}
