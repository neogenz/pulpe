import SwiftUI

// Split out of `DesignTokens.swift` to keep that file under the 500-line lint ceiling.
extension DesignTokens {
    /// The twelve months of the Budgets tab (V2 `.p-year`).
    enum YearGrid {
        static let columns = 4
        /// At the accessibility text sizes four cells cut the month's name to « ja… ».
        static let accessibilityColumns = 2
        static let gap: CGFloat = 8
        static let cellMinHeight: CGFloat = 60
        static let cellPadding = EdgeInsets(top: 10, leading: 10, bottom: 9, trailing: 10)
        static let missingLineWidth: CGFloat = 1.5
        static let missingDash: [CGFloat] = [4, 3]
        /// The ring around the month in progress reaches this far past its cell on each side.
        static let ringOverhang: CGFloat = 9
        static let ringLineWidth: CGFloat = 2.2
        /// The caption sits closer to the grid than the page's gap between blocks.
        static let captionGap: CGFloat = 14
    }

    /// The goals in progress, two per row, filling from the bottom (V2 `.p-pots`).
    enum GoalTile {
        static let gap: CGFloat = 12
        static let minHeight: CGFloat = 168
        static let amountTracking: CGFloat = -1.4
        static let padding = EdgeInsets(top: 14, leading: 14, bottom: 13, trailing: 14)
        /// Height of the wave drawn along the top of the fill.
        static let waveHeight: CGFloat = 7
        static let newGoalDisc: CGFloat = 40
        static let newGoalLineWidth: CGFloat = 1.5
    }
}

extension DesignTokens {
    /// The top of a goal's page (V2 `Objectif`, `.m-meter.d-sav`).
    enum GoalHero {
        static let barHeight: CGFloat = 10
    }
}
