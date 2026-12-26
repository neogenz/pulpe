import Foundation
import Testing

/// Source rules of the `Features/Budgets/BudgetDetails` feature that SwiftLint cannot state.
/// The others are custom rules in `ios/.swiftlint.yml`.
@Suite("BudgetDetails architecture invariants")
struct BudgetDetailsArchitectureTests {
    private static let feature = "Pulpe/Features/Budgets/BudgetDetails"

    @Test("All BudgetDetails files are ≤350 LOC")
    func noFileExceedsLineLimit() throws {
        let limit = 350
        let files = SourceFile.swiftFiles(under: Self.feature)
        #expect(!files.isEmpty)
        for url in files {
            let lines = try String(contentsOf: url, encoding: .utf8)
                .split(separator: "\n", omittingEmptySubsequences: false).count
            #expect(lines <= limit, "\(url.lastPathComponent)")
        }
    }

    @Test("BudgetDetails reloads tag names when referenced ids change")
    func budgetDetailsReloadsTagsForReferencedIds() throws {
        let source = try SourceFile.read("\(Self.feature)/BudgetDetailsView.swift")

        #expect(source.contains(".task(id: screenState.referencedTagIds)"))
        #expect(source.contains("await tagStore.loadIfNeeded(for: screenState.referencedTagIds)"))
    }

    /// Each action has exactly one home (V2 `Budget-mois`): adding a prévision is the foot of
    /// its section, comparing the accounts, switching month and deleting it are the "…" menu.
    @Test("Budget detail gives each of its actions one home")
    func budgetActionsEachHaveOneHome() throws {
        let source = try SourceFile.read("\(Self.feature)/BudgetDetailsView.swift")
        let section = try SourceFile.read("\(Self.feature)/BudgetMixedSection.swift")
        let menu = try SourceFile.read("\(Self.feature)/DeleteMonthMenu.swift")

        // Adding a prévision: the foot of its section, the section's kind preselected.
        // Every month keeps its footers: the floating « + » is hidden on a pushed month, so a
        // month that has not started would otherwise have no way to add (board 5's « + »).
        #expect(source.contains("onAdd: { router.present(.addBudgetLine(section.kind)) }"))
        #expect(section.contains(#"SectionAddRow(title: AppLocale.string("Ajouter"), action: onAdd)"#))
        #expect(section.contains(#".accessibilityLabel(AppLocale.string("Ajouter une prévision à \(headerTitle)"))"#))
        // Comparing the accounts, switching month and deleting it: the "…" menu.
        #expect(menu.contains("router.present(.realizedBalance)"))
        #expect(menu.contains(#".accessibilityIdentifier("budgetTrackingButton")"#))
        #expect(menu.contains("selection: monthSelection"))
        #expect(menu.contains("DeleteMenuButton("))
        #expect(!source.contains(#".accessibilityIdentifier("budgetTrackingButton")"#))
        #expect(!source.contains(".toolbarTitleMenu"))
        // No add button of its own above the list, no search bar: not on the board.
        #expect(!source.contains("Image(systemName: \"plus\")"))
        #expect(!source.contains(".searchable("))
        for file in ["BudgetDetailsAddLineButton", "BudgetDetailsAddFAB", "BudgetDetailsActionCards"] {
            #expect(throws: (any Error).self) { try SourceFile.read("\(Self.feature)/\(file).swift") }
        }
    }
}
