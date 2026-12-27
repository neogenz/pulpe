import Foundation
@testable import Pulpe
import SwiftUI
import Testing
import UIKit

/// The reading under the finger on the home burn-down. The gesture is plumbing; the
/// values it shows, and the room it takes, are what is asserted here.
struct HomeHeroCardScrubTests {
    // Day 10 of 31, opened on 11 500, plan lands on 2 500, real at 10 800, trend below.
    private let trajectory = BudgetFormulas.BalanceTrajectory(
        landing: (0 ... 10).map { .init(day: $0, balance: $0 < 10 ? 2_500 : 1_800) },
        plannedAvailable: 11_500,
        real: (0 ... 10).map { .init(day: $0, balance: $0 < 10 ? 11_500 : 10_800) },
        driftDate: nil,
        plannedOutflows: 9_000,
        today: 10,
        totalDays: 31,
        periodStart: Calendar.current.date(from: DateComponents(year: 2026, month: 8, day: 1))
    )

    @MainActor
    @Test func reading_beforeToday_hasTheRealAndThePlanButNoEstimate() {
        let reading = HomeHeroCard.scrubReading(at: 5, in: trajectory)
        #expect(reading.real == 11_500)
        #expect(reading.estimate == nil)
        // Plan: 11 500 → 2 500 over 31 days, 5/31 of the way down.
        #expect(reading.plan == (Decimal(11_500) - Decimal(9_000) * 5 / 31).rounded(2))
        #expect(reading.date == Calendar.current.date(from: DateComponents(year: 2026, month: 8, day: 5)))
    }

    @MainActor
    @Test func reading_today_hasTheRealAndNoEstimate() {
        let reading = HomeHeroCard.scrubReading(at: 10, in: trajectory)
        #expect(reading.real == 10_800)
        #expect(reading.estimate == nil)
    }

    @MainActor
    @Test func reading_afterToday_interpolatesTheEstimateAndHasNoReal() {
        let reading = HomeHeroCard.scrubReading(at: 31, in: trajectory)
        #expect(reading.real == nil)
        #expect(reading.estimate == HomeHeroCard.trend(for: trajectory))
        #expect(reading.plan == 2_500)
        let midway = HomeHeroCard.scrubReading(at: 20, in: trajectory)
        let end = HomeHeroCard.trend(for: trajectory)
        #expect(midway.estimate == (Decimal(10_800) + (end - 10_800) * 10 / 21).rounded(2))
    }

    @MainActor
    @Test func reading_clampsTheDayIntoThePeriod() {
        #expect(HomeHeroCard.scrubReading(at: -4, in: trajectory).day == 0)
        #expect(HomeHeroCard.scrubReading(at: 99, in: trajectory).day == 31)
    }

    @MainActor
    @Test func eyebrow_namesTheDayAndThePlan_andTheFigureIsTheReading() {
        let past = HomeHeroCard.scrubReading(at: 5, in: trajectory)
        #expect(HomeHeroCard.scrubEyebrow(past, currency: .chf).hasPrefix("Réel le 5 août · Prévu "))
        #expect(HomeHeroCard.scrubFigure(past) == 11_500)

        let future = HomeHeroCard.scrubReading(at: 20, in: trajectory)
        let eyebrow = HomeHeroCard.scrubEyebrow(future, currency: .chf)
        #expect(eyebrow.hasPrefix("Estimé le 20 août · Prévu "))
        #expect(eyebrow.hasSuffix("CHF"))
        #expect(HomeHeroCard.scrubFigure(future) == future.estimate)
    }

    // MARK: - The hero under the finger

    /// The plot sits under the figure and its caption: taller or shorter under the finger, they would
    /// move the page, and the plot with it.
    @MainActor
    @Test(arguments: [DynamicTypeSize.large, .xxxLarge, .accessibility1, .accessibility5])
    func reading_neverChangesTheHeightOfTheHero(text: DynamicTypeSize) {
        func height(reading day: Int?) -> CGFloat {
            UIHostingController(rootView: Self.hero(reading: day, text: text))
                .sizeThatFits(in: CGSize(width: 375, height: CGFloat.infinity)).height
        }
        let resting = height(reading: nil)
        for day in [0, 1, 2, 3, 4, 20, 31] {
            #expect(height(reading: day) == resting, "day \(day)")
        }
    }

    /// As narrow as an iPhone SE zoomed in, or the open Duo's left pane held upright.
    @MainActor
    @Test(arguments: [DynamicTypeSize.large, .xxxLarge, .accessibility1, .accessibility5], [nil, 5])
    func hero_neverCutsItsText(text: DynamicTypeSize, day: Int?) throws {
        nonisolated(unsafe) var isCut: [Bool] = []
        let screen = try HostedScreen(
            showing: Self.hero(reading: day, text: text)
                .onPreferenceChange(Text.LayoutKey.self) { isCut = $0.map(\.layout.isTruncated) },
            size: CGSize(width: 320, height: 1_600), insets: .zero
        )
        defer { screen.close() }
        RunLoop.main.run(until: Date().addingTimeInterval(0.1))
        #expect(!isCut.isEmpty)
        #expect(!isCut.contains(true), "\(isCut)")
    }

    /// A month going from five digits and cents to nothing, then below zero.
    @MainActor
    private static func hero(reading day: Int?, text: DynamicTypeSize) -> some View {
        let real: [Decimal] = [12_345.65, 4_032.26, 950, 0, -1_234.50]
        return HomeHeroCard(
            metrics: .init(
                totalIncome: 12_345.65, totalExpenses: 9_845.65, totalSavings: 0, available: 12_345.65,
                endingBalance: 2_500, remaining: 2_500, rollover: 0
            ),
            fallbackPlannedBalance: 2_500,
            trajectory: .init(
                landing: real.indices.map { .init(day: $0, balance: 2_500) },
                plannedAvailable: 12_345.65,
                real: real.enumerated().map { .init(day: $0.offset, balance: $0.element) },
                driftDate: nil,
                plannedOutflows: 9_845.65,
                today: 4,
                totalDays: 31,
                periodStart: Calendar.current.date(from: DateComponents(year: 2026, month: 12, day: 1))
            ),
            onTapCalculation: {},
            scrubDay: day
        )
        .environment(UserSettingsStore())
        .dynamicTypeSize(text)
    }
}
