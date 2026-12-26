import Foundation
@testable import Pulpe
import Testing

@Suite("HomeTodoPresentation")
struct HomeTodoPresentationTests {
    @Test(arguments: [
        ([], ""),
        (["Salaire"], "Salaire"),
        (["Salaire", "Loyer"], "Salaire et Loyer"),
        (["Salaire", "Loyer", "Courses", "Sorties"], "Salaire, Loyer et 2 autres prévisions"),
    ])
    func startNamesTwoForecastsThenCountsTheRest(names: [String], expected: String) {
        #expect(HomeTodoPresentation.startSubtitle(names: names) == expected)
    }

    @Test func driftCountsThenNamesTheForecasts() {
        #expect(HomeTodoPresentation.driftTitle(count: 2) == "2 prévisions dépassées")
        #expect(HomeTodoPresentation.driftNames(["Courses", "Sorties"]) == "Courses, Sorties")
    }

    private func recap(ending: Decimal, carriedOver: Decimal = 0) -> MonthRecap {
        MonthRecap(
            budgetId: "b1", month: 10, year: 2026, openedMonth: 11, income: 6000, expenses: 6000 - ending,
            savings: 0, previousRollover: 0, endingBalance: ending, carriedOver: carriedOver, startingAvailable: 0
        )
    }

    @Test func recapSaysTheCarryOverBeforeTheVerdict() {
        let subtitle = HomeTodoPresentation.recapSubtitle(recap(ending: 250, carriedOver: 250), currency: .chf)
        #expect(subtitle == "\(Decimal(250).asAmount(for: .chf)) reportés sur novembre")
    }

    @Test func recapWithoutCarryOverSaysTheVerdict() {
        let saved = HomeTodoPresentation.recapSubtitle(recap(ending: 250), currency: .chf)
        #expect(saved == "Bien joué, tu as mis \(Decimal(250).asCurrency(.chf)) de côté.")
        // The overspent amount reads without its minus sign.
        let overspent = HomeTodoPresentation.recapSubtitle(recap(ending: -80), currency: .chf)
        #expect(overspent == "Ça arrive : \(Decimal(80).asCurrency(.chf)) de plus que prévu.")
        #expect(HomeTodoPresentation.recapSubtitle(recap(ending: 0), currency: .chf) == "Budget respecté.")
    }
}
