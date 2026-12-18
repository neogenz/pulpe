import Foundation
@testable import Pulpe
import Testing

@Suite("TemplatePresentation", .serialized)
@MainActor
struct TemplatePresentationTests {
    private static func line(
        _ id: String, _ kind: TransactionKind, _ amount: Decimal, recurrence: TransactionRecurrence = .fixed
    ) -> TemplateLine {
        TemplateLine(
            id: id, templateId: "tpl-1", name: id, amount: amount, kind: kind, recurrence: recurrence,
            description: "", createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate
        )
    }

    private static let lines = [
        line("salary", .income, 6200),
        line("rent", .expense, 1850),
        line("food", .expense, 600),
        line("japan", .saving, 500),
    ]

    @Test func splitSeparatesSavingsFromExpensesAndLeavesTheRestAvailable() {
        let split = TemplatePresentation.Split(lines: Self.lines)

        #expect(split.income == 6200)
        #expect(split.expenses == 2450)
        #expect(split.savings == 500)
        #expect(split.available == 3250)
    }

    @Test func detailSubtitleSaysHowOftenTheTemplateWasUsed() {
        let standard = BudgetTemplate(
            id: "t", name: "Standard", description: nil, userId: nil, isDefault: true,
            createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate
        )
        let festive = BudgetTemplate(
            id: "t2", name: "Fêtes", description: "Cadeaux et repas", userId: nil, isDefault: false,
            createdAt: TestDataFactory.fixedDate, updatedAt: TestDataFactory.fixedDate
        )

        #expect(TemplatePresentation.detailSubtitle(template: standard, usedBudgetCount: 9)?.contains("9") == true)
        let used = TemplatePresentation.detailSubtitle(template: festive, usedBudgetCount: 0)
        #expect(used?.hasPrefix("Cadeaux et repas") == true)
        #expect(TemplatePresentation.detailSubtitle(template: festive, usedBudgetCount: nil) == "Cadeaux et repas")
    }

    @Test func deleteIsExplainedByTheCountOfBudgetsUsingTheTemplate() {
        #expect(TemplatePresentation.deleteSubtitle(usedBudgetCount: 0).contains("Aucun budget"))
        #expect(TemplatePresentation.deleteSubtitle(usedBudgetCount: 9).contains("9"))
        #expect(TemplatePresentation.deleteMessage(lineCount: 13).contains("13"))
    }

    @Test func lineSubtitleAddsTheGoalOnlyWhenLinked() {
        typealias Presentation = TemplatePresentation
        #expect(Presentation.lineSubtitle(recurrence: .fixed, isLinkedToGoal: false) == "Chaque mois")
        #expect(Presentation.lineSubtitle(recurrence: .oneOff, isLinkedToGoal: false) == "Une fois")
        let linked = Presentation.lineSubtitle(recurrence: .fixed, isLinkedToGoal: true)
        #expect(linked.hasPrefix("Chaque mois · "))
    }

    private func item(
        _ amount: Decimal, _ kind: TransactionKind, account: String? = nil
    ) -> MovementEffect.TemplateItem {
        MovementEffect.TemplateItem(id: "food", kind: kind, amount: amount, accountId: account)
    }

    @Test func availableImpactMovesOnlyWhenTheLineChanges() throws {
        func impact(_ after: MovementEffect.TemplateItem) -> MovementEffect.Available? {
            MovementEffect.templateLine(
                lines: Self.lines, separatedIds: [], before: item(600, .expense), after: after
            )
        }
        #expect(impact(item(600, .expense)) == nil)

        let raised = try #require(impact(item(700, .expense)))
        #expect(raised.before == 3250)
        #expect(raised.after == 3150)

        let reclassified = try #require(impact(item(600, .income)))
        #expect(reclassified.after == 4450)
    }

    @Test func movingALineToASeparatedAccountReleasesItsAmount() throws {
        let moved = try #require(MovementEffect.templateLine(
            lines: Self.lines, separatedIds: ["savings"], before: item(600, .expense),
            after: item(600, .expense, account: "savings")
        ))
        #expect(moved.delta == 600)
        #expect(
            TemplatePresentation.impactTitle(moved, currency: .chf)
                .hasPrefix("Le disponible de départ du modèle monte de")
        )
    }

    @Test func propagationNamesTheFollowingMonthsOnlyWhenSeveralBudgetsAreReached() {
        #expect(TemplatePresentation.propagationScope(monthName: "novembre", budgetCount: 1) == "novembre")
        #expect(TemplatePresentation.propagationScope(monthName: "novembre", budgetCount: 3).contains("mois suivants"))
        #expect(TemplatePresentation.propagationTitle(monthName: nil).contains("mois déjà créés"))
    }

    @Test func propagationOffersTheMonthImpactWhenTheMonthFollowsTheLine() throws {
        let monthLine = TestDataFactory.createBudgetLine(id: "bl-food", name: "food", amount: 600)
        let income = TestDataFactory.createBudgetLine(id: "bl-salary", name: "salary", amount: 6200, kind: .income)
        let ledger = MonthLedger(lines: [income, monthLine], transactions: [], rollover: 0)

        let propagation = TemplateLinePropagation.make(
            monthLine: monthLine, monthName: "novembre", ledger: ledger,
            budgetCount: 3, edit: .init(name: "food", amount: 700, kind: .expense, accountId: nil, assetId: nil)
        )

        let available = try #require(propagation.available)
        #expect(available.before == 5600)
        #expect(available.after == 5500)
        #expect(propagation.monthAmount == 600)
        #expect(propagation.bothDetail(currency: .chf).contains("mois suivants"))

        let hidden = propagation.bothDetail(currency: .chf, hidesAmounts: true)
        #expect(hidden.hasPrefix("food passe à Montant masqué dans"))
        #expect(hidden.hasSuffix("Ton disponible baisse de Montant masqué"))
        #expect(!hidden.contains("700") && !hidden.contains("5500") && !hidden.contains("5'500"))
        #expect(!propagation.templateOnlyDetail(currency: .chf, hidesAmounts: true).contains("600"))

        let detached = TemplateLinePropagation.make(
            monthLine: nil, monthName: "novembre", ledger: ledger,
            budgetCount: 3, edit: .init(name: "food", amount: 700, kind: .expense, accountId: nil, assetId: nil)
        )
        #expect(detached.available == nil)
        #expect(detached.monthName == nil)
    }
}
