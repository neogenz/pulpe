import Foundation

/// What the transfer sheet holds (PUL-393): a new transfer, one being edited or removed, or a
/// « Création de … » line whose accounts and date cannot change. Lists, hints and effects come from
/// the shared twins; nothing is filtered or computed here.
struct TransferFormDraft: Equatable {
    var amount: Decimal?
    /// The chosen day; any time of it.
    var day: Date
    private(set) var fromId: String?
    private(set) var toId: String?
    let stored: AssetTransfer?
    /// Nature chosen for `Budget → Séparé` (« Épargne » by default, switchable to « Dépense »).
    var crossSideKind: TransactionKind = .saving
    /// Custom description typed by the user; `nil` follows the prefilled account label.
    var customDescription: String?

    /// A new transfer out of `fromId`, « Vers » prefilled when only one account is possible.
    init(from fromId: String, accounts: [Asset], now: Date) {
        day = now
        self.fromId = fromId
        stored = nil
        toId = AccountSides.keptTransferTo(
            accounts, fromId: fromId, toId: nil, previousFromId: nil, storedFromId: nil, storedToId: nil,
            allowCrossSide: true
        )
    }

    init(editing transfer: AssetTransfer) {
        amount = transfer.amount
        day = transfer.transferredAt
        fromId = transfer.fromAssetId
        toId = transfer.toAssetId
        stored = transfer
    }

    var isEditing: Bool { stored != nil }
    var isCreationLine: Bool { stored?.isCreation == true }

    var hasDeletedAccount: Bool {
        stored.map { $0.fromAssetId == nil || $0.toAssetId == nil } ?? false
    }

    /// A creation line keeps its accounts, and so does a transfer whose other account is gone.
    var locksAccounts: Bool { isCreationLine || hasDeletedAccount }

    // MARK: - Choices

    mutating func selectFrom(_ id: String?, accounts: [Asset]) {
        guard !locksAccounts else { return }
        let previous = fromId
        fromId = id
        toId = AccountSides.keptTransferTo(
            accounts, fromId: id, toId: toId, previousFromId: previous,
            storedFromId: stored?.fromAssetId, storedToId: stored?.toAssetId,
            allowCrossSide: !isEditing
        )
        keepTypedDescription()
    }

    mutating func selectTo(_ id: String?) {
        guard !locksAccounts else { return }
        toId = id
        keepTypedDescription()
    }

    /// Both sides are filled and free to change, and « De » offers the current « Vers »:
    /// an archived « Vers » stays listed as the stored choice, but « De » never offers it.
    func canSwap(accounts: [Asset]) -> Bool {
        guard !locksAccounts, fromId != nil, let toId else { return false }
        return AccountSides.isAccountOffered(accounts, request: fromRequest, accountId: toId)
    }

    /// « De » takes the current « Vers »; `keptTransferTo` then moves the old « De » into « Vers ».
    mutating func swapAccounts(accounts: [Asset]) {
        guard canSwap(accounts: accounts) else { return }
        selectFrom(toId, accounts: accounts)
    }

    /// A typed description stays across account changes; an emptied one gives the prefilled text back.
    private mutating func keepTypedDescription() {
        if customDescription?.trimmingCharacters(in: .whitespaces).isEmpty == true { customDescription = nil }
    }

    /// « De » keeps the stored account in its list even once archived.
    var fromRequest: AccountListRequest {
        .transferFrom(selectedId: fromId == stored?.fromAssetId ? fromId : nil)
    }

    /// The stored « Vers » is a stored choice only while « De » is still the stored « De ».
    var toRequest: AccountListRequest {
        .transferTo(
            fromId: fromId,
            selectedId: fromId == stored?.fromAssetId ? stored?.toAssetId : nil,
            allowCrossSide: !isEditing
        )
    }

    func toHint(accounts: [Asset], language: SupportedLocale = AppLocale.current) -> String? {
        guard !locksAccounts,
              let hint = AccountSides.transferToHint(accounts, fromId: fromId, allowCrossSide: !isEditing)
        else { return nil }
        let locale = AppLocale.uiLocale(for: language)
        switch hint {
        case .noOtherInCurrency(let currency):
            return AppLocale.string("Aucun autre compte en \(currency.rawValue).", locale: locale)
        case .separatedNotOffered:
            return AppLocale.string("""
                Les comptes séparés du budget ne sont pas proposés. Pour mettre de l'argent sur l'un d'eux, \
                ajoute dans ton budget une dépense ou une épargne versée sur ce compte.
                """, locale: locale)
        case .budgetNotOffered:
            let name = accounts.first { $0.id == fromId }?.name ?? ""
            return AccountSides.nameStartsWithVowel(name)
                ? AppLocale.string("""
                Les comptes de ton budget ne sont pas proposés. Pour ramener cet argent dans ton budget, \
                ajoute un revenu tiré d'\(name).
                """, locale: locale)
                : AppLocale.string("""
                Les comptes de ton budget ne sont pas proposés. Pour ramener cet argent dans ton budget, \
                ajoute un revenu tiré de \(name).
                """, locale: locale)
        }
    }

    // MARK: - Day

    /// The date picker stops at today.
    static func dayRange(now: Date) -> ClosedRange<Date> { Date.distantPast...now }

    private func isToday(now: Date, calendar: Calendar) -> Bool { calendar.isDate(day, inSameDayAs: now) }

    private func dayChanged(calendar: Calendar) -> Bool {
        stored.map { !calendar.isDate(day, inSameDayAs: $0.transferredAt) } ?? false
    }

    /// Today leaves the instant to the server; a past day is the start of that day on this device.
    private func requestedInstant(now: Date, calendar: Calendar) -> Date? {
        isToday(now: now, calendar: calendar) ? nil : calendar.startOfDay(for: day)
    }

    // MARK: - Cross-side (`Budget ↔ Séparé`, PUL-396)

    func isCrossSide(accounts: [Asset]) -> Bool {
        !isEditing && AccountSides.isCrossSideTransfer(accounts, fromId: fromId, toId: toId)
    }

    func isBudgetToSeparated(accounts: [Asset]) -> Bool {
        guard isCrossSide(accounts: accounts),
              let from = accounts.first(where: { $0.id == fromId })
        else { return false }
        return !from.separatedFromBudget
    }

    func effectiveCrossSideKind(accounts: [Asset]) -> TransactionKind {
        guard isBudgetToSeparated(accounts: accounts) else { return .income }
        return crossSideKind == .expense ? .expense : .saving
    }

    /// Where a `Budget → Séparé` transfer counts in the budget; `nil` when the Épargne/Dépense choice is not offered.
    func countedAsNote(accounts: [Asset], language: SupportedLocale = AppLocale.current) -> String? {
        guard isBudgetToSeparated(accounts: accounts) else { return nil }
        let locale = AppLocale.uiLocale(for: language)
        return effectiveCrossSideKind(accounts: accounts) == .expense
            ? AppLocale.string("Compté dans tes dépenses du mois", locale: locale)
            : AppLocale.string("Compté dans ce que tu mets de côté", locale: locale)
    }

    /// The server's limit on a movement name (`transactionCreateSchema.name`), in UTF-16 units like zod.
    static let descriptionMaxLength = 100

    /// `text` cut to `descriptionMaxLength`, never inside a character.
    static func cappedDescription(_ text: String) -> String {
        var length = 0
        return String(text.prefix { character in
            length += character.utf16.count
            return length <= descriptionMaxLength
        })
    }

    /// An account name can be as long as the limit itself, so the prefill is cut to it.
    func defaultDescription(accounts: [Asset], language: SupportedLocale = AppLocale.current) -> String {
        let locale = AppLocale.uiLocale(for: language)
        let label: String
        if isBudgetToSeparated(accounts: accounts) {
            guard let name = accounts.first(where: { $0.id == toId })?.name, !name.isEmpty else { return "" }
            label = AppLocale.string("Virement vers \(name)", locale: locale)
        } else {
            guard let name = accounts.first(where: { $0.id == fromId })?.name, !name.isEmpty else { return "" }
            label = AccountSides.nameStartsWithVowel(name)
                ? AppLocale.string("Virement d'\(name)", locale: locale)
                : AppLocale.string("Virement de \(name)", locale: locale)
        }
        return Self.cappedDescription(label)
    }

    func resolvedDescription(accounts: [Asset], language: SupportedLocale = AppLocale.current) -> String {
        customDescription ?? defaultDescription(accounts: accounts, language: language)
    }

    func targetPeriod(payDayOfMonth: Int?) -> BudgetPeriod {
        BudgetPeriodCalculator.periodForDate(day, payDayOfMonth: payDayOfMonth)
    }

    func targetBudgetId(in budgets: [BudgetSparse], payDayOfMonth: Int?) -> String? {
        let period = targetPeriod(payDayOfMonth: payDayOfMonth)
        return budgets.first { $0.month == period.month && $0.year == period.year }?.id
    }

    func targetMonthLabel(payDayOfMonth: Int?, language: SupportedLocale = AppLocale.current) -> String {
        let period = targetPeriod(payDayOfMonth: payDayOfMonth)
        let monthName = Formatters.monthNameInText(for: period.month, in: language)
        return "\(monthName) \(period.year)"
    }

    // MARK: - Submission

    func canSubmit(
        accounts: [Asset],
        now: Date,
        calendar: Calendar = .current,
        targetBudgetId: String? = nil,
        needsFx: Bool = false,
        convertedAmount: Decimal? = nil,
        hasFxError: Bool = false,
        language: SupportedLocale = AppLocale.current
    ) -> Bool {
        guard (amount ?? 0) > 0, calendar.startOfDay(for: day) <= now else { return false }
        if locksAccounts { return true }
        guard let fromId, let toId else { return false }
        guard AccountSides.isAccountOffered(accounts, request: fromRequest, accountId: fromId),
              AccountSides.isAccountOffered(accounts, request: toRequest, accountId: toId)
        else { return false }
        if isCrossSide(accounts: accounts) {
            guard targetBudgetId != nil else { return false }
            let description = resolvedDescription(accounts: accounts, language: language)
                .trimmingCharacters(in: .whitespaces)
            guard !description.isEmpty, description.utf16.count <= Self.descriptionMaxLength else { return false }
            if hasFxError { return false }
            if needsFx, convertedAmount == nil { return false }
        }
        return true
    }

    func createBody(now: Date, calendar: Calendar = .current) -> AssetTransferCreate? {
        guard !isEditing, let amount, amount > 0, let fromId, let toId else { return nil }
        return AssetTransferCreate(
            fromAssetId: fromId, toAssetId: toId, amount: amount,
            transferredAt: requestedInstant(now: now, calendar: calendar)
        )
    }

    /// Checked free movement that records a `Budget ↔ Séparé` transfer (PUL-396).
    func crossSideTransactionCreate(
        accounts: [Asset],
        budgetId: String,
        now: Date,
        calendar: Calendar = .current,
        conversion: CurrencyConversion? = nil,
        language: SupportedLocale = AppLocale.current
    ) -> TransactionCreate? {
        guard isCrossSide(accounts: accounts), let amount, amount > 0, let fromId, let toId else { return nil }
        let trimmed = resolvedDescription(accounts: accounts, language: language)
            .trimmingCharacters(in: .whitespaces)
        guard !trimmed.isEmpty else { return nil }
        let instant = requestedInstant(now: now, calendar: calendar) ?? now
        let isOutflow = isBudgetToSeparated(accounts: accounts)
        let budgetAccountId = isOutflow ? fromId : toId
        let separatedAccountId = isOutflow ? toId : fromId
        return TransactionCreate(
            budgetId: budgetId,
            name: trimmed,
            amount: conversion?.convertedAmount ?? amount,
            kind: effectiveCrossSideKind(accounts: accounts),
            budgetLineId: nil,
            transactionDate: instant,
            checkedAt: instant,
            originalAmount: conversion?.originalAmount,
            originalCurrency: conversion?.originalCurrency,
            targetCurrency: conversion?.targetCurrency,
            exchangeRate: conversion?.exchangeRate,
            accountId: .some(budgetAccountId),
            assetId: separatedAccountId
        )
    }

    /// Impact preview on the target budget for a `Budget ↔ Séparé` transfer.
    func crossSideEffect(
        accounts: [Asset],
        ledger: MonthLedger,
        baseAmount: Decimal,
        now: Date,
        calendar: Calendar = .current
    ) -> MovementImpact? {
        guard isCrossSide(accounts: accounts), baseAmount > 0, let fromId, let toId else { return nil }
        let instant = requestedInstant(now: now, calendar: calendar) ?? now
        let isOutflow = isBudgetToSeparated(accounts: accounts)
        let budgetAccountId = isOutflow ? fromId : toId
        let separatedAccountId = isOutflow ? toId : fromId
        let item = MovementEffect.Item(
            type: .transaction, id: nil, kind: effectiveCrossSideKind(accounts: accounts),
            amount: baseAmount, accountId: budgetAccountId, assetId: separatedAccountId,
            budgetLineId: nil, checkedAt: instant
        )
        return MovementImpact(effect: ledger.effect(before: nil, after: item, now: instant), kind: item.kind)
    }

    /// Only what changed; `nil` when nothing did. A creation line only moves its amount.
    func updateBody(now: Date, calendar: Calendar = .current) -> AssetTransferUpdate? {
        guard let stored else { return nil }
        var update = AssetTransferUpdate()
        if !locksAccounts {
            if fromId != stored.fromAssetId { update.fromAssetId = fromId }
            if toId != stored.toAssetId { update.toAssetId = toId }
        }
        if let amount, amount != stored.amount { update.amount = amount }
        if !isCreationLine, dayChanged(calendar: calendar) {
            update.transferredAt = .some(requestedInstant(now: now, calendar: calendar))
        }
        return update.isEmpty ? nil : update
    }

    // MARK: - Effect

    /// The transfer as it stands in the form; `nil` while an account is still missing.
    func item(now: Date, calendar: Calendar = .current) -> MovementEffect.TransferItem? {
        guard locksAccounts || (fromId != nil && toId != nil) else { return nil }
        var instant = requestedInstant(now: now, calendar: calendar) ?? now
        if let stored, isCreationLine || !dayChanged(calendar: calendar) { instant = stored.transferredAt }
        return MovementEffect.TransferItem(
            id: stored?.id, amount: amount ?? 0, fromAssetId: fromId, toAssetId: toId,
            transferredAt: instant, isCreation: isCreationLine
        )
    }

    /// The stored transfer, to announce an edit or a removal.
    var storedItem: MovementEffect.TransferItem? {
        stored.map {
            MovementEffect.TransferItem(
                id: $0.id, amount: $0.amount, fromAssetId: $0.fromAssetId, toAssetId: $0.toAssetId,
                transferredAt: $0.transferredAt, isCreation: $0.isCreation
            )
        }
    }

    // MARK: - Texts

    func title(language: SupportedLocale = AppLocale.current) -> String {
        let locale = AppLocale.uiLocale(for: language)
        if isCreationLine, let label = stored?.label { return label.text(language: language) }
        return isEditing
            ? AppLocale.string("Modifier le virement", locale: locale)
            : AppLocale.string("Noter un virement", locale: locale)
    }

    func submitTitle(language: SupportedLocale = AppLocale.current) -> String {
        let locale = AppLocale.uiLocale(for: language)
        return isEditing
            ? AppLocale.string("Enregistrer", locale: locale)
            : AppLocale.string("Noter le virement", locale: locale)
    }

    func deleteTitle(language: SupportedLocale = AppLocale.current) -> String {
        let locale = AppLocale.uiLocale(for: language)
        return isCreationLine
            ? AppLocale.string("Supprimer la ligne", locale: locale)
            : AppLocale.string("Supprimer le virement", locale: locale)
    }

    func deleteQuestion(language: SupportedLocale = AppLocale.current) -> String {
        let locale = AppLocale.uiLocale(for: language)
        return isCreationLine
            ? AppLocale.string("Supprimer cette ligne ?", locale: locale)
            : AppLocale.string("Supprimer ce virement ?", locale: locale)
    }
}
