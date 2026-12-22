import Foundation
@testable import Pulpe
import Testing

@MainActor
struct TemplateIncomeOriginAnnouncementTests {
    @Test("the impact announced for a template Revenu keeps the origin account the save keeps")
    func announcement_keepsIncomeOrigin() async throws {
        let service = MockAssetService()
        service.stubbedNetWorth = TestDataFactory.makeNetWorth(assets: [
            TestDataFactory.makeAsset(id: "courant", name: "Compte courant", latestValue: 5000),
            TestDataFactory.makeAsset(id: "livret", name: "Livret", latestValue: 10000)
        ])
        let store = AssetStore(service: service)
        await store.forceRefresh()

        var monthLine = TestDataFactory.createBudgetLine(
            id: "remb", name: "Remboursement", amount: 1000, kind: .income, isChecked: true, accountId: "courant"
        )
        monthLine.assetId = "livret"
        let templateLine = TemplateLine(
            id: "t1", templateId: "template-1", name: "Remboursement", amount: 1000, kind: .income,
            recurrence: .fixed, description: "", createdAt: TestDataFactory.fixedDate,
            updatedAt: TestDataFactory.fixedDate, assetId: "livret", accountId: "courant"
        )

        let kept = EditTemplateLineSheet.savedAssetId(line: templateLine, kind: .income, assetId: "livret")
        #expect(kept == "livret")

        let ledger = store.informing(MonthLedger(lines: [monthLine], transactions: [], rollover: 0), flagEnabled: true)
        let propagation = TemplateLinePropagation.make(
            monthLine: monthLine, monthName: "novembre", ledger: ledger, budgetCount: 1,
            edit: .init(name: "Remboursement", amount: 1100, kind: .income, accountId: "courant", assetId: kept)
        )
        let impact = try #require(propagation.accountImpact)
        #expect(impact.accounts.contains { $0.accountId == "livret" && $0.after < $0.before })
    }
}
