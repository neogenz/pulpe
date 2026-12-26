@testable import Pulpe
import SwiftUI
import Testing

struct GoalTileFillTests {
    private let tile = CGRect(x: 0, y: 0, width: 100, height: 200)

    @Test func aGoalAt42PercentFills42PercentOfTheTile() {
        let path = GoalTileFill(fraction: 0.42).path(in: tile)
        let level = tile.height * (1 - 0.42)

        #expect(path.contains(CGPoint(x: 50, y: level + 1)))
        #expect(path.contains(CGPoint(x: 50, y: tile.maxY - 1)))
        // Above the level only the wave's crest shows, never more than its own height.
        #expect(!path.contains(CGPoint(x: 50, y: level - DesignTokens.GoalTile.waveHeight - 1)))
    }

    @Test func nothingSavedLeavesTheTileEmptyAndMoreThanTheTargetStopsAtTheTop() {
        #expect(GoalTileFill(fraction: 0).path(in: tile).isEmpty)
        #expect(GoalTileFill(fraction: 1.6).path(in: tile).boundingRect.minY >= -DesignTokens.GoalTile.waveHeight)
    }
}
