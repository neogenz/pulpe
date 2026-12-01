import Foundation

/// The page's sections, a projection of the API response: grouping, ordering, and the total
/// of a debt Type, summed from the converted values the server sends. No conversion here.
struct NetWorthSections: Equatable {
    /// One card of the page: a Type and its elements, or the overdrawn accounts.
    struct Group: Identifiable, Equatable {
        let id: String
        let name: String
        let total: Decimal
        let assets: [Asset]
        /// False for « Découverts », which gathers accounts of several Types.
        var isType = true
    }

    static let overdraftsId = "overdrafts"

    /// The cards folded on this device, by `Group.id`, comma-joined for `@AppStorage`.
    static let collapsedStorageKey = "netWorthCollapsedGroupIds"

    static func isCollapsed(_ id: String, in raw: String) -> Bool {
        raw.split(separator: ",").contains(Substring(id))
    }

    static func toggled(_ id: String, in raw: String) -> String {
        var ids = raw.split(separator: ",").map(String.init)
        if let index = ids.firstIndex(of: id) { ids.remove(at: index) } else { ids.append(id) }
        return ids.joined(separator: ",")
    }

    let baseCurrency: SupportedCurrency
    let net: Decimal
    let gross: Decimal
    let debtsTotal: Decimal
    let incomplete: Bool
    /// What I have, by Type, with `category.total` as the API returns it.
    let categories: [Group]
    /// What I owe, by Type, then the overdrawn accounts.
    let debtGroups: [Group]
    /// Active `owe` assets and active `own` assets below zero, API order.
    let debts: [Asset]
    let archived: [Asset]
    private let categoryNames: [String: String]

    init(_ netWorth: NetWorth) {
        let active = netWorth.assets.filter { $0.archivedAt == nil }
        baseCurrency = netWorth.totals.baseCurrency
        net = netWorth.totals.net
        gross = netWorth.totals.gross
        debtsTotal = netWorth.totals.debts
        incomplete = netWorth.totals.incomplete
        categories = netWorth.categories.compactMap { category in
            let assets = active.filter {
                $0.categoryId == category.id && $0.direction == .own && $0.latestValue >= 0
            }
            return assets.isEmpty ? nil : Group(
                id: category.id, name: category.name, total: category.total, assets: assets
            )
        }
        debts = active.filter { $0.direction == .owe || $0.latestValue < 0 }
        // The API gives no subtotal per debt Type: the page adds the converted values the API
        // already rounded, and their sum is its debts total.
        let owed = netWorth.categories.compactMap { category -> Group? in
            let assets = active.filter { $0.categoryId == category.id && $0.direction == .owe }
            return assets.isEmpty ? nil : Group(
                id: category.id, name: category.name, total: Self.converted(assets), assets: assets
            )
        }
        let overdrawn = active.filter { $0.direction == .own && $0.latestValue < 0 }
        debtGroups = owed + (overdrawn.isEmpty ? [] : [Group(
            id: Self.overdraftsId, name: AppLocale.string("Découverts"),
            total: Self.converted(overdrawn), assets: overdrawn, isType: false
        )])
        archived = netWorth.assets.filter { $0.archivedAt != nil }
        categoryNames = Dictionary(netWorth.categories.map { ($0.id, $0.name) }) { first, _ in first }
    }

    private static func converted(_ assets: [Asset]) -> Decimal {
        assets.reduce(0) { $0 + ($1.convertedValue ?? 0).magnitude }
    }

    var isEmpty: Bool { categories.isEmpty && debts.isEmpty && archived.isEmpty }

    /// Some active asset is valued in another currency, so its conversion uses today's rate.
    var hasForeignValues: Bool {
        (categories.flatMap(\.assets) + debts).contains { $0.currency != baseCurrency }
    }

    func categoryName(of asset: Asset) -> String? { categoryNames[asset.categoryId] }

    /// Active assets the API could not convert: the totals leave them out.
    var unconverted: [Asset] {
        (categories.flatMap(\.assets) + debts).filter { $0.convertedValue == nil }
    }
}

// MARK: - Row presentation

/// What a row warns about. A followed account is not one: its caption says it.
enum NetWorthBadge: Equatable {
    case overdraft
    case excluded
    /// Its movements stay out of « Disponible à dépenser » (PUL-389).
    case separated
}

extension Asset {
    var isActive: Bool { archivedAt == nil }

    var badges: [NetWorthBadge] {
        var badges: [NetWorthBadge] = []
        if direction == .own, latestValue < 0 { badges.append(.overdraft) }
        if isActive, convertedValue == nil { badges.append(.excluded) }
        if separatedFromBudget { badges.append(.separated) }
        return badges
    }

    /// Foreign values show their base-currency counterpart; with no rate there is none.
    func showsConversion(in baseCurrency: SupportedCurrency) -> Bool {
        currency != baseCurrency && convertedValue != nil
    }

    /// « aujourd'hui », else a relative phrase (« il y a 3 jours ») in the app language.
    func ageLabel(
        now: Date = Date(),
        calendar: Calendar = .current,
        locale: Locale = AppLocale.currentUILocale
    ) -> String {
        if calendar.isDate(latestRecordedAt, inSameDayAs: now) {
            return AppLocale.string("aujourd'hui", locale: locale)
        }
        let formatter = RelativeDateTimeFormatter()
        formatter.locale = locale
        formatter.unitsStyle = .full
        return formatter.localizedString(for: latestRecordedAt, relativeTo: now)
    }
}

// MARK: - Since the last entry

extension Asset {
    /// What the checked prévisions moved since the last entry, `nil` when nothing did.
    var movedSinceEntry: Decimal? {
        latestValue == recordedValue ? nil : latestValue - recordedValue
    }

    /// The line under a row: what moved since the last entry and its date, else the entry's age.
    func metaLine(
        categoryName: String?,
        now: Date = Date(),
        calendar: Calendar = .current,
        language: SupportedLocale = AppLocale.current
    ) -> String {
        let locale = AppLocale.uiLocale(for: language)
        let line: String
        if let moved = movedSinceEntry {
            let amount = signed(moved, showsPlus: true)
            let date = entryDate(now: now, calendar: calendar, language: language)
            line = categoryName.map {
                AppLocale.string("\($0) · \(amount) depuis ta saisie du \(date)", locale: locale)
            } ?? AppLocale.string("\(amount) depuis ta saisie du \(date)", locale: locale)
        } else {
            let when = ageLabel(now: now, calendar: calendar, locale: locale)
            line = categoryName.map { AppLocale.string("\($0) · mis à jour \(when)", locale: locale) }
                ?? AppLocale.string("Mis à jour \(when)", locale: locale)
        }
        // A followed account says where its balance comes from, in the same breath.
        return inPulpe ? AppLocale.string("\(line) · à la comparaison", locale: locale) : line
    }

    /// The edit sheet's reminder of the last entry, under a field prefilled with `latestValue`.
    /// Signed: the « Découvert » box follows the up-to-date value, not this entry.
    func lastEntryCaption(
        now: Date = Date(),
        calendar: Calendar = .current,
        language: SupportedLocale = AppLocale.current
    ) -> String {
        let amount = signed(recordedValue, showsPlus: false)
        let date = entryDate(now: now, calendar: calendar, language: language)
        return AppLocale.string(
            "Ta dernière saisie : \(amount), le \(date)",
            locale: AppLocale.uiLocale(for: language)
        )
    }

    /// « 3 novembre » this year, « 3 novembre 2025 » before, as on the web.
    private func entryDate(now: Date, calendar: Calendar, language: SupportedLocale) -> String {
        Formatters.dayMonthLabel(
            for: latestRecordedAt,
            in: language,
            withYear: !calendar.isDate(latestRecordedAt, equalTo: now, toGranularity: .year)
        )
    }

    private func signed(_ value: Decimal, showsPlus: Bool) -> String {
        value.netWorthSigned(currency, showsPlus: showsPlus)
    }
}

extension Decimal {
    /// Signed as on the web: U+2212 « − » for a negative amount, « + » for a positive one on demand.
    func netWorthSigned(_ currency: SupportedCurrency, showsPlus: Bool) -> String {
        let amount = magnitude.asCurrency(currency)
        if self < 0 { return "\u{2212}\(amount)" }
        return showsPlus && self > 0 ? "+\(amount)" : amount
    }
}
