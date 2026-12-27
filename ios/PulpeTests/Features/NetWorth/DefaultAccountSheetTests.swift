import Foundation
@testable import Pulpe
import Testing

@Suite("DefaultAccountSheet content and mode")
@MainActor
struct DefaultAccountSheetTests {
    private static let revolut = TestDataFactory.makeAsset(id: "revolut", name: "Revolut")

    @Test("CA29: the badge opens the removal mode, the menu entry the choice mode")
    func mode_followsDefault() {
        let request = DefaultAccountRequest(asset: Self.revolut, mode: DefaultAccountMode(isDefault: true))
        #expect(request.mode == .unset)
        #expect(request.id == "revolut")
        #expect(DefaultAccountMode(isDefault: false) == .set)
    }

    @Test("CA29: confirming writes the account, or none, by mode")
    func setting_byMode() {
        #expect(DefaultAccountMode.set.setting(for: Self.revolut) == "revolut")
        #expect(DefaultAccountMode.unset.setting(for: Self.revolut) == nil)
    }

    @Test("CA29, CA30: the confirm button is named after the mode")
    func confirmTitle_byMode() {
        #expect(DefaultAccountMode.set.confirmTitle == "Utiliser par défaut")
        #expect(DefaultAccountMode.unset.confirmTitle == "Ne plus utiliser par défaut")
        #expect(DefaultAccountMode.explanation.hasPrefix("Pulpe choisira toujours ce compte par défaut"))
    }
}
