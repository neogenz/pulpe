import Foundation
@testable import Pulpe
import Testing

/// « Modifier » of an account that holds separated money (PUL-388).
struct AssetFormDraftHolderTests {
    private static let pro = TestDataFactory.makeAsset(id: "pro", name: "Compte pro", latestValue: 6000)
    private static let chantier = TestDataFactory.makeAsset(
        id: "chantier", name: "Chantier Dupont", latestValue: 20000, separatedFromBudget: true,
        holdingAccountId: "pro"
    )

    @Test("setting a holder aside puts its own value back while the prefill is untouched, and on again the bank figure")
    func holder_toggleSwapsTheUntouchedPrefill() {
        var draft = AssetFormDraft(asset: Self.pro, assets: [Self.pro, Self.chantier])
        #expect(draft.amount == 26000)
        draft.countsInBudget = false
        #expect(draft.amount == 6000)
        draft.countsInBudget = true
        #expect(draft.amount == 26000)

        draft.countsInBudget = false
        var separate = AssetUpdate()
        separate.separatedFromBudget = true
        #expect(draft.submission(original: Self.pro) == .edit(AssetEdit(updates: separate)))
        draft.countsInBudget = true
        #expect(draft.submission(original: Self.pro) == .close)

        draft.amount = 27000
        draft.countsInBudget = false
        #expect(draft.amount == 27000)
    }
}
