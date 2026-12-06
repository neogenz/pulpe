import Foundation
@testable import Pulpe
import Testing

/// PUL-390: the announcement, with the eight cases the three apps share.
@MainActor
struct AssetBudgetImpactWordingTests {
    private func impact(
        count: Int, from: (Int, Int)? = (10, 2026), to: (Int, Int)? = (11, 2026),
        current: (Int, Int) = (11, 2026), available: (Decimal, Decimal)? = (11000, 6000)
    ) -> AssetBudgetImpact {
        AssetBudgetImpact(
            movementCount: count,
            firstMonth: from.map { BudgetPeriod(month: $0.0, year: $0.1) },
            lastMonth: to.map { BudgetPeriod(month: $0.0, year: $0.1) },
            currentMonth: BudgetPeriod(month: current.0, year: current.1),
            available: available.map { .init(before: $0.0, after: $0.1) }
        )
    }

    private func leaving(_ impact: AssetBudgetImpact, defaultAccountName: String? = nil) -> String {
        AssetBudgetImpactWording.message(
            impact, leaving: true, currency: .chf, defaultAccountName: defaultAccountName
        )
    }

    @Test func case1_leaving() {
        #expect(leaving(impact(count: 3)) == """
        3 mouvements d'octobre à novembre quittent ton budget.
        Ton disponible de novembre passe de 11’000 à 6’000.
        """)
    }

    @Test func case2_returning_andTheDeletionAddsTheHistory() {
        let back = impact(count: 3, available: (6000, 11000))
        let returning = AssetBudgetImpactWording.message(back, leaving: false, currency: .chf)

        #expect(returning == """
        3 mouvements d'octobre à novembre reviennent dans ton budget.
        Ton disponible de novembre passe de 6’000 à 11’000.
        """)
        #expect(AssetBudgetImpactWording.deletionMessage(back, currency: .chf)
            == returning + "\nTout son historique de valeurs est supprimé aussi.")
    }

    @Test func case3_oneMonth_singular() {
        let one = impact(count: 1, from: (11, 2026), available: (11000, 12000))

        #expect(leaving(one) == """
        1 mouvement de novembre quitte ton budget.
        Ton disponible de novembre passe de 11’000 à 12’000.
        """)
        #expect(AssetBudgetImpactWording.message(one, leaving: false, currency: .chf)
            .hasPrefix("1 mouvement de novembre revient dans ton budget."))
    }

    @Test func case4_yearShownWhenNotTheCurrentOne() {
        #expect(leaving(impact(count: 14, from: (9, 2025))).hasPrefix(
            "14 mouvements de septembre 2025 à novembre quittent ton budget."
        ))
    }

    @Test func case5_unchanged() {
        #expect(leaving(impact(count: 3, available: (11000, 11000))).hasSuffix(
            "Ton disponible de novembre ne change pas."
        ))
    }

    @Test func case6_noCurrentBudget_countOnly() {
        #expect(leaving(impact(count: 3, available: nil)) == "3 mouvements quittent ton budget.")
        #expect(AssetBudgetImpactWording.message(impact(count: 3, available: nil), leaving: false, currency: .chf)
            == "3 mouvements reviennent dans ton budget.")
    }

    @Test func case7_defaultAccountLineComesLast() {
        #expect(leaving(impact(count: 3), defaultAccountName: "Compte courant") == """
        3 mouvements d'octobre à novembre quittent ton budget.
        Ton disponible de novembre passe de 11’000 à 6’000.
        Compte courant ne sera plus ton compte par défaut.
        """)
    }

    @Test func case8_elidesTheCurrentMonth() {
        #expect(leaving(impact(count: 3, from: (3, 2026), to: (4, 2026), current: (4, 2026))) == """
        3 mouvements de mars à avril quittent ton budget.
        Ton disponible d'avril passe de 11’000 à 6’000.
        """)
    }

    @Test func archivingIsOfferedOnlyForAnActiveAccount() {
        #expect(AssetBudgetImpactWording.offersArchiving(TestDataFactory.makeAsset()))
        #expect(!AssetBudgetImpactWording.offersArchiving(TestDataFactory.makeAsset(archivedAt: Date())))
    }
}
