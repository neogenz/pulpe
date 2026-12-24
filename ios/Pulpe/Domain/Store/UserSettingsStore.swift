import Foundation

@Observable @MainActor
final class UserSettingsStore: StoreProtocol {
    // MARK: - State

    private(set) var payDayOfMonth: Int?
    private(set) var currency: SupportedCurrency = .chf
    private(set) var showCurrencySelector = false
    /// Net-worth element new movements start on (PUL-378), as the server holds it. It may name
    /// an element since archived or separated: read it through `AssetStore.offeredDefaultAccountId(_:)`.
    private(set) var defaultAccountId: String?

    /// Seeded from the persisted snapshot so the first frame paints in the user's language,
    /// before the settings request answers.
    private(set) var locale: SupportedLocale = AppLocale.current
    private(set) var isLoading = false
    private(set) var error: APIError?

    var hasError: Bool {
        error != nil
    }

    // MARK: - Cache Metadata

    private var lastLoadTime: Date?

    /// Coalescing task to prevent concurrent API loads
    private var loadTask: Task<Void, Never>?
    /// Generation counter to safely nil loadTask after completion
    private var loadGeneration = 0
    /// Only the latest optimistic locale mutation may publish its completion.
    private var localeUpdateGeneration = 0
    /// Serializes locale writes so the latest choice is also the last PUT sent.
    private var localeUpdateTask: Task<SupportedLocale, Never>?

    // MARK: - Services

    private let service: any UserSettingsServicing

    // MARK: - Initialization

    init(service: any UserSettingsServicing = UserSettingsService.shared) {
        self.service = service
    }

    // MARK: - Smart Loading (StoreProtocol)

    func loadIfNeeded() async {
        if let lastLoad = lastLoadTime,
           Date().timeIntervalSince(lastLoad) < AppConfiguration.shortCacheValidity {
            return
        }
        await forceRefresh()
    }

    func forceRefresh() async {
        loadTask?.cancel()

        loadGeneration += 1
        let currentGeneration = loadGeneration

        let task = Task(name: "UserSettings.load") {
            do {
                while let pendingLocaleUpdate = localeUpdateTask {
                    let pendingGeneration = localeUpdateGeneration
                    _ = await pendingLocaleUpdate.value
                    try Task.checkCancellation()
                    if localeUpdateGeneration == pendingGeneration { break }
                }

                try Task.checkCancellation()
                isLoading = true
                error = nil
                defer { isLoading = false }

                let settings = try await service.getSettings()

                try Task.checkCancellation()

                payDayOfMonth = settings.payDayOfMonth
                currency = settings.currency ?? .chf
                showCurrencySelector = settings.showCurrencySelector ?? false
                defaultAccountId = settings.defaultAccountId
                if let serverLocale = settings.locale {
                    applyLocale(serverLocale)
                } else {
                    // No server preference yet: keep the boot resolution (snapshot or
                    // device detection) published, but don't persist it — a detection
                    // frozen into the snapshot would outlive a later device-language
                    // change. Mirrors the webapp's `?? fallbackLocale` computed.
                    locale = AppLocale.current
                }
                lastLoadTime = Date()
            } catch where error.isCancellationOrURLCancellation {
                // A superseded URLSession request surfaces as APIError.networkError(-999).
            } catch let apiError as APIError {
                if loadGeneration == currentGeneration { self.error = apiError }
            } catch {
                if loadGeneration == currentGeneration { self.error = .networkError(error) }
            }
        }

        loadTask = task
        await task.value
        if loadGeneration == currentGeneration { loadTask = nil }
    }

    /// Invalidates the cache so the next `loadIfNeeded()` will re-fetch.
    func invalidateCache() {
        lastLoadTime = nil
    }

    func reset() {
        loadTask?.cancel()
        loadTask = nil
        loadGeneration = 0
        localeUpdateGeneration += 1
        localeUpdateTask?.cancel()
        localeUpdateTask = nil
        payDayOfMonth = nil
        currency = .chf
        showCurrencySelector = false
        defaultAccountId = nil
        // Clear rather than default: the next account must not inherit this one's language
        // for the seconds between launch and the first settings response. With the
        // snapshot gone, `current` resolves from device detection, like a fresh install.
        AppLocale.clearPersisted()
        locale = AppLocale.current
        lastLoadTime = nil
        error = nil
    }

    // MARK: - Mutations

    /// Shows `newValue` at once, then what the server confirmed, or the previous value on failure.
    private func save<Value>(
        _ field: ReferenceWritableKeyPath<UserSettingsStore, Value>,
        _ newValue: Value,
        _ update: UpdateUserSettings,
        confirmed: (UserSettings) -> Value
    ) async {
        let previousValue = self[keyPath: field]
        error = nil
        self[keyPath: field] = newValue

        do {
            self[keyPath: field] = confirmed(try await service.updateSettings(update))
            lastLoadTime = Date()
        } catch {
            self[keyPath: field] = previousValue
            self.error = (error as? APIError) ?? .networkError(error)
        }
    }

    // The server may answer without the saved field: keep the value just persisted instead of
    // snapping the interface back to a default.

    func updateCurrency(_ newValue: SupportedCurrency) async {
        await save(\.currency, newValue, UpdateUserSettings(currency: newValue)) { $0.currency ?? newValue }
    }

    func updateShowCurrencySelector(_ newValue: Bool) async {
        await save(\.showCurrencySelector, newValue, UpdateUserSettings(showCurrencySelector: newValue)) {
            $0.showCurrencySelector ?? newValue
        }
    }

    /// `nil` is « Aucun ».
    func setDefaultAccount(_ id: String?) async {
        await save(\.defaultAccountId, id, UpdateUserSettings(defaultAccountId: .some(id))) {
            $0.defaultAccountId ?? id
        }
    }

    /// `nil` is a real answer here: no pay day, months follow the calendar.
    func updatePayDay(_ day: Int?) async {
        if let day, !(1...31).contains(day) { return }
        await save(\.payDayOfMonth, day, UpdateUserSettings(payDayOfMonth: day), confirmed: \.payDayOfMonth)
    }

    func updateLocale(_ newLocale: SupportedLocale) async {
        loadTask?.cancel()
        loadTask = nil
        loadGeneration += 1

        localeUpdateGeneration += 1
        let currentGeneration = localeUpdateGeneration
        let previousValue = locale
        error = nil

        // Optimistic update — the interface switches on this line, not on the response.
        applyLocale(newLocale)

        let previousTask = localeUpdateTask
        let task = Task(name: "UserSettings.updateLocale") {
            let confirmedLocale = await previousTask?.value ?? previousValue
            guard !Task.isCancelled else { return confirmedLocale }

            do {
                let updated = try await service.updateSettings(UpdateUserSettings(locale: newLocale))
                let persistedLocale = updated.locale ?? newLocale
                guard localeUpdateGeneration == currentGeneration else { return persistedLocale }
                // Backend may return a partial settings payload without `locale`; keep the value we
                // just persisted instead of falling back to French and snapping the UI back.
                applyLocale(persistedLocale)
                lastLoadTime = nil
                return persistedLocale
            } catch let apiError as APIError {
                guard localeUpdateGeneration == currentGeneration else { return confirmedLocale }
                applyLocale(confirmedLocale)
                self.error = apiError
                return confirmedLocale
            } catch {
                guard localeUpdateGeneration == currentGeneration else { return confirmedLocale }
                applyLocale(confirmedLocale)
                self.error = .networkError(error)
                return confirmedLocale
            }
        }

        localeUpdateTask = task
        _ = await task.value
        if localeUpdateGeneration == currentGeneration { localeUpdateTask = nil }
    }

    /// Publishing and persisting are one act: `AppLocale.current` backs every formatter and
    /// every out-of-tree lookup, so a published value it has not caught up with renders half
    /// the screen in the old language.
    private func applyLocale(_ newLocale: SupportedLocale) {
        locale = newLocale
        AppLocale.persist(newLocale)
    }
}
