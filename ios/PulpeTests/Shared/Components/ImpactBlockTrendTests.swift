import Foundation
@testable import Pulpe
import SwiftUI
import Testing

/// PUL-409: the trend icon before the verdict, as on the web's `movement-effect-block`.
@MainActor
struct ImpactBlockTrendTests {
    private func block(before: Decimal?, after: Decimal, tone: ImpactBlock.Tone = .neutral) -> ImpactBlock {
        ImpactBlock(title: "Ton disponible", before: before, after: after, currency: .chf, tone: tone)
    }

    @Test("PUL-409: a figure that goes down, up or stays reads down, up or flat")
    func trend_figureMoves_followsItsDirection() {
        #expect(block(before: 4000, after: 3400).trendSymbol == ImpactBlock.trendDown)
        #expect(block(before: 4000, after: 4600).trendSymbol == ImpactBlock.trendUp)
        #expect(block(before: 4000, after: 4000).trendSymbol == ImpactBlock.trendFlat)
    }

    @Test("PUL-409: the figure decides over a pinned mood, like a goal saving that reads neutral")
    func trend_pinnedTone_figureWins() {
        #expect(block(before: 4000, after: 3800, tone: .neutral).trendSymbol == ImpactBlock.trendDown)
    }

    @Test("PUL-409: without a before figure the mood decides, and a plain figure gets no icon")
    func trend_noBeforeFigure_moodDecides() {
        #expect(block(before: nil, after: 3400, tone: .over).trendSymbol == ImpactBlock.trendDown)
        #expect(block(before: nil, after: 4600, tone: .ok).trendSymbol == ImpactBlock.trendUp)
        #expect(block(before: nil, after: 4000).trendSymbol == nil)
    }

    @Test("PUL-409: a title that states the move keeps the figures small, like the web")
    func figures_sentenceTitle_staySmall() {
        let sentence = ImpactBlock(
            title: "Ton disponible baisse de 600", before: 4000, after: 3400, currency: .chf, titleFigure: "600"
        )

        #expect(sentence.beforeFont == PulpeTypography.captionRegular)
        #expect(sentence.afterFont == PulpeTypography.metricLabelBold)
    }

    @Test("PUL-409: a title that only names the figure keeps the figure as the largest text")
    func figures_labelTitle_stayLargest() {
        let label = ImpactBlock(title: "Disponible de départ", before: nil, after: 4110, currency: .chf)
        let figureElsewhere = ImpactBlock(
            title: "Épargne mensuelle", before: 300, after: 450, currency: .chf, titleFigure: "150"
        )

        #expect(label.afterFont == PulpeTypography.impactAmount)
        #expect(figureElsewhere.beforeFont == PulpeTypography.impactAmountRegular)
        #expect(figureElsewhere.afterFont == PulpeTypography.impactAmount)
    }

    @Test("PUL-409: the announcement still says « avant » then « après »")
    func announcement_anyTitle_saysBeforeThenAfter() {
        let reading = block(before: 4000, after: 3400, tone: .over).accessibilitySummary(amountsHidden: false)

        #expect(reading.contains("avant 4"))
        #expect(reading.contains("après 3"))
        let beforeFirst = reading.range(of: "avant").map { start in
            reading.range(of: "après").map { start.lowerBound < $0.lowerBound } ?? false
        } ?? false
        #expect(beforeFirst)
    }
}
