import Foundation
import Testing

@testable import Pulpe

/// The default account as « Mon patrimoine » and the preferences show it (PUL-378, phase 8).
/// Amounts follow the contract's jeu d'essai.
@Suite("Default account in Mon patrimoine")
@MainActor
struct NetWorthDefaultAccountTests {
    private static let checking = TestDataFactory.makeAsset(
        id: "checking", name: "Compte courant", latestValue: 5000
    )
    private static let revolut = TestDataFactory.makeAsset(id: "revolut", name: "Revolut", latestValue: 400)
    private static let leasing = TestDataFactory.makeAsset(
        id: "leasing", name: "Leasing", direction: .owe, latestValue: 8000
    )

    private static func store(
        service: MockUserSettingsService = MockUserSettingsService()
    ) -> UserSettingsStore {
        UserSettingsStore(service: service)
    }

    // MARK: - CA47: the badge and the menu

    @Test("a separated account never carries the default badge")
    func separatedAccount_noBadge() {
        let separated = TestDataFactory.makeAsset(id: "chantier", separatedFromBudget: true)
        #expect(!NetWorthDefaultAccount.isDefault(separated, defaultId: "chantier"))
    }

    @Test("CA47: only the default element carries the badge")
    func ca47_badge() {
        #expect(NetWorthDefaultAccount.isDefault(Self.checking, defaultId: "checking"))
        #expect(!NetWorthDefaultAccount.isDefault(Self.revolut, defaultId: "checking"))
        #expect(!NetWorthDefaultAccount.isDefault(Self.revolut, defaultId: nil))
    }

    @Test("CA28: the menu offers « Utiliser par défaut… »")
    func ca28_menuTitle() {
        #expect(NetWorthDefaultAccount.menuTitle == "Utiliser par défaut…")
    }

    @Test("CA28: the menu offers « Utiliser par défaut… » to an account that is not the default, never « Ne plus… »")
    func ca28_menuEntryFollowsTheRole() {
        #expect(NetWorthDefaultAccount.menuOffersDefault(hasAction: true, isDefault: false))
        #expect(!NetWorthDefaultAccount.menuOffersDefault(hasAction: true, isDefault: true))
        #expect(!NetWorthDefaultAccount.menuOffersDefault(hasAction: false, isDefault: false))
        #expect(Self.revolut.rowMenuEntries(offersDefault: true).contains(.toggleDefault))
    }

    @Test("CA32: archiving remembers the role only for the default account")
    func ca32_wasDefaultCapture() {
        #expect(NetWorthDefaultAccount.wasDefault(Self.checking, defaultId: "checking"))
        #expect(!NetWorthDefaultAccount.wasDefault(Self.revolut, defaultId: "checking"))
        #expect(!NetWorthDefaultAccount.wasDefault(Self.revolut, defaultId: nil))
    }

    @Test("CA29, CA30: the sheet takes the account for « set » and clears it for « unset »")
    func ca29_toggle() {
        #expect(DefaultAccountMode.set.setting(for: Self.revolut) == "revolut")
        #expect(DefaultAccountMode.unset.setting(for: Self.checking) == nil)
        #expect(DefaultAccountMode(isDefault: false) == .set)
        #expect(DefaultAccountMode(isDefault: true) == .unset)
    }

    @Test("CA32: « Annuler » unarchives the default account and gives it the role back")
    func ca32_undoArchiveRestoresDefault() async throws {
        let assetService = MockAssetService()
        let settingsService = MockUserSettingsService()
        await settingsService.setStubbedUpdateSettings(UserSettings(
            payDayOfMonth: nil, currency: .chf, showCurrencySelector: false, locale: nil,
            defaultAccountId: "checking"
        ))
        let settings = Self.store(service: settingsService)
        try await NetWorthDefaultAccount.restoreArchived(
            Self.checking, wasDefault: true, store: AssetStore(service: assetService), settings: settings
        )
        #expect(assetService.updates["checking"]?.archived == false)
        #expect(settings.defaultAccountId == "checking")
    }

    @Test("CA32: « Annuler » leaves the default alone when the account was not the default")
    func ca32_undoArchiveOtherAccount() async throws {
        let assetService = MockAssetService()
        let settingsService = MockUserSettingsService()
        let settings = Self.store(service: settingsService)
        try await NetWorthDefaultAccount.restoreArchived(
            Self.revolut, wasDefault: false, store: AssetStore(service: assetService), settings: settings
        )
        #expect(assetService.updates["revolut"]?.archived == false)
        #expect(await settingsService.lastUpdatePayload == nil)
    }

    @Test("CA47: the badge follows the setting, and the preferences read the same element")
    func ca47_followsSetting() async {
        let service = MockUserSettingsService()
        await service.setStubbedUpdateSettings(UserSettings(
            payDayOfMonth: nil, currency: .chf, showCurrencySelector: false, locale: nil,
            defaultAccountId: "revolut"
        ))
        let settings = Self.store(service: service)
        await settings.setDefaultAccount("revolut")
        #expect(NetWorthDefaultAccount.isDefault(Self.revolut, defaultId: settings.defaultAccountId))
        #expect(!NetWorthDefaultAccount.isDefault(Self.checking, defaultId: settings.defaultAccountId))
    }

    @Test("The menu entry is offered on an active element only, and only with the flag on")
    func menuEntry_activeOnly() {
        let archived = TestDataFactory.makeAsset(id: "old", archivedAt: TestDataFactory.fixedDate)
        let assets = [Self.checking, Self.leasing, archived]
        #expect(NetWorthDefaultAccount.offersMenuEntry(for: Self.checking, in: assets, flagEnabled: true))
        #expect(NetWorthDefaultAccount.offersMenuEntry(for: Self.leasing, in: assets, flagEnabled: true))
        #expect(!NetWorthDefaultAccount.offersMenuEntry(for: archived, in: assets, flagEnabled: true))
        #expect(!NetWorthDefaultAccount.offersMenuEntry(for: Self.checking, in: assets, flagEnabled: false))
        #expect(!NetWorthDefaultAccount.isDefault(archived, defaultId: "old"))
    }

    @Test("CA5: Chantier Dupont is offered neither by the menu nor by the preference list")
    func ca5_separatedAccountIsNeverTheDefault() {
        let chantier = TestDataFactory.makeAsset(
            id: "chantier", name: "Chantier Dupont", latestValue: 20000, separatedFromBudget: true
        )
        let assets = [Self.checking, chantier]

        #expect(!NetWorthDefaultAccount.offersMenuEntry(for: chantier, in: assets, flagEnabled: true))
        #expect(NetWorthDefaultAccount.offersMenuEntry(for: Self.checking, in: assets, flagEnabled: true))
        #expect(AccountSides.accountChoices(assets, request: .defaultAccount).own.map(\.id) == ["checking"])
    }

    // MARK: - CA28: absent without the flag or an active element

    @Test("CA28: the preference row is absent with the flag off or no active element")
    func ca28_absent() async {
        let empty = AssetStore(service: MockAssetService())
        #expect(!AccountPickerField.isShown(flagEnabled: true, store: empty))

        let service = MockAssetService()
        service.stubbedNetWorth = TestDataFactory.makeNetWorth(assets: [Self.checking])
        let loaded = AssetStore(service: service)
        await loaded.forceRefresh()
        #expect(AccountPickerField.isShown(flagEnabled: true, store: loaded))
        #expect(!AccountPickerField.isShown(flagEnabled: false, store: loaded))
    }

    // MARK: - CA28, CA34: the setting

    @Test("CA28: the setting is written, then read back, as the server holds it")
    func setting_writeThenRead() async {
        let service = MockUserSettingsService(stubbedGetSettings: UserSettings(
            payDayOfMonth: nil, currency: .chf, showCurrencySelector: false, locale: nil,
            defaultAccountId: "savings"
        ))
        let settings = Self.store(service: service)
        #expect(settings.defaultAccountId == nil)
        await settings.forceRefresh()
        #expect(settings.defaultAccountId == "savings")
    }

    @Test("CA28, CA34: choosing Livret then « Aucun » sends the id, then an explicit null")
    func ca34_removeSendsNull() async throws {
        let service = MockUserSettingsService()
        let settings = Self.store(service: service)

        await service.setStubbedUpdateSettings(UserSettings(
            payDayOfMonth: nil, currency: .chf, showCurrencySelector: false, locale: nil,
            defaultAccountId: "savings"
        ))
        await settings.setDefaultAccount("savings")
        #expect(settings.defaultAccountId == "savings")
        let first = try #require(await service.lastUpdatePayload)
        #expect(first.defaultAccountId == .some("savings"))

        await service.setStubbedUpdateSettings(UserSettings(
            payDayOfMonth: nil, currency: .chf, showCurrencySelector: false, locale: nil
        ))
        await settings.setDefaultAccount(nil)
        #expect(settings.defaultAccountId == nil)
        let second = try #require(await service.lastUpdatePayload)
        #expect(second.defaultAccountId == .some(nil))
        let body = try JSONSerialization.jsonObject(with: JSONEncoder().encode(second)) as? [String: Any]
        #expect(body?["defaultAccountId"] is NSNull)
        #expect(body?["currency"] == nil)
    }

    @Test("Another preference never touches the default account")
    func otherUpdatesOmitIt() async throws {
        let payload = UpdateUserSettings(currency: .eur)
        let body = try JSONSerialization.jsonObject(with: JSONEncoder().encode(payload)) as? [String: Any]
        #expect(body?["defaultAccountId"] == nil)
    }

    @Test("A refused write puts the previous default account back")
    func refusedWriteRollsBack() async {
        let service = MockUserSettingsService(stubbedGetSettings: UserSettings(
            payDayOfMonth: nil, currency: .chf, showCurrencySelector: false, locale: nil,
            defaultAccountId: "checking"
        ))
        let settings = Self.store(service: service)
        await settings.forceRefresh()
        await service.setUpdateError(APIError.serverError(message: "boom"))
        await settings.setDefaultAccount("revolut")
        #expect(settings.defaultAccountId == "checking")
        #expect(settings.error != nil)
    }

    // MARK: - CA35: the default element archived or deleted

    @Test("CA35: archiving the default element reads as « Aucun » once settings are reloaded")
    func ca35_archivedDefault() async {
        let service = MockUserSettingsService(stubbedGetSettings: UserSettings(
            payDayOfMonth: nil, currency: .chf, showCurrencySelector: false, locale: nil,
            defaultAccountId: "checking"
        ))
        let settings = Self.store(service: service)
        await settings.forceRefresh()
        #expect(settings.defaultAccountId == "checking")

        // The server cleared the setting when the element was archived.
        await service.setStubbedGetSettings(UserSettings(
            payDayOfMonth: nil, currency: .chf, showCurrencySelector: false, locale: nil
        ))
        await settings.forceRefresh()
        #expect(settings.defaultAccountId == nil)
    }

    @Test("CA35: until then, an archived or deleted default is never offered")
    func ca35_staleDefaultIsInactive() async {
        let service = MockAssetService()
        service.stubbedNetWorth = TestDataFactory.makeNetWorth(assets: [
            TestDataFactory.makeAsset(id: "checking", archivedAt: TestDataFactory.fixedDate),
            Self.revolut
        ])
        let store = AssetStore(service: service)
        await store.forceRefresh()
        #expect(store.offeredDefaultAccountId("checking") == nil)
        #expect(store.offeredDefaultAccountId("gone") == nil)
        #expect(store.offeredDefaultAccountId("revolut") == "revolut")
        #expect(store.offeredDefaultAccountId(nil) == nil)
    }

    @Test("Signing out forgets the default account")
    func resetForgetsIt() async {
        let service = MockUserSettingsService(stubbedGetSettings: UserSettings(
            payDayOfMonth: nil, currency: .chf, showCurrencySelector: false, locale: nil,
            defaultAccountId: "checking"
        ))
        let settings = Self.store(service: service)
        await settings.forceRefresh()
        settings.reset()
        #expect(settings.defaultAccountId == nil)
    }

    @Test("A settings payload decodes with and without defaultAccountId")
    func decoding() throws {
        let with = try JSONDecoder().decode(UserSettings.self, from: Data(#"{"defaultAccountId":"checking"}"#.utf8))
        #expect(with.defaultAccountId == "checking")
        let nulled = try JSONDecoder().decode(UserSettings.self, from: Data(#"{"defaultAccountId":null}"#.utf8))
        #expect(nulled.defaultAccountId == nil)
        let without = try JSONDecoder().decode(UserSettings.self, from: Data(#"{"currency":"CHF"}"#.utf8))
        #expect(without.defaultAccountId == nil)
    }
}
