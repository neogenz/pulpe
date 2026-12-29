import Foundation
@testable import Pulpe
import SwiftUI
import Testing

@Suite("PulpeChip")
@MainActor
struct PulpeChipTests {
    // MARK: - Init smoke tests

    @Test func defaultInit_buildsWithoutCrash() {
        _ = PulpeChip(label: "Tout")
    }

    @Test func init_withAllOptionalsProvided_compilesAndStoresValues() {
        let chip = PulpeChip(
            label: "Pointé",
            count: 3,
            style: .outlined,
            trailing: { Image(systemName: "chevron.down") }
        )

        #expect(chip.label == "Pointé")
        #expect(chip.count == 3)
        #expect(chip.style == .outlined)
    }

    @Test func init_emptyTrailing_defaultsToEmptyView() {
        // Default trailing closure produces EmptyView — exercising the default arg.
        let chip = PulpeChip(label: "Revenus", count: 4)

        #expect(chip.label == "Revenus")
        #expect(chip.count == 4)
    }

    // MARK: - Body construction

    @Test func body_constructsForEveryStyle() {
        let styles: [PulpeChip<EmptyView>.Style] = [
            .selected, .outlined, .tinted(surface: .accentWash, foreground: .accentInk)
        ]
        for style in styles {
            // Body access type-checks → the SwiftUI graph compiles for every variant.
            _ = PulpeChip(label: "Test", style: style).body
        }
    }

    @Test func body_withTrailingContent_compiles() {
        let chip = PulpeChip(
            label: "Tout voir",
            count: 12,
            style: .outlined,
            trailing: {
                Image(systemName: "chevron.down")
                    .font(PulpeTypography.metricMini)
            }
        )

        _ = chip.body
    }

    /// The two-column tiles of a Duo held upright leave less than « Échéance passée » asks for.
    @Test func factChip_wrapsInANarrowTile_ratherThanLosingAWord() {
        let host = UIHostingController(rootView: FactChip(label: "Échéance passée"))
        let whole = host.sizeThatFits(in: CGSize(width: 300, height: 300))
        let narrow = host.sizeThatFits(in: CGSize(width: whole.width - 20, height: 300))
        #expect(narrow.height > whole.height)
    }
}
