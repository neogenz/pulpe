import SwiftUI

/// Atomic chip used everywhere a pill / filter / status badge is needed: a capsule on one line of text, a
/// rounded card once its label wraps.
///
/// One source of truth for chip rendering — replaces the ad-hoc
/// `HStack { ... }.padding(...).background(Capsule().fill(...))` recipe scattered across
/// the app. Composes a label, an optional count and a trailing slot (chevron, etc.) on one
/// background, with metrics pulled from `DesignTokens.ChipMetrics`.
///
/// ## Variants
/// - `Style`: `.selected` (V2 on: pale green, 1.5pt green ring, deep-green ink, leading check) ·
///   `.outlined` (V2 off, default: white, 1pt line inset, ink) · `.tinted` (states a fact).
///   Never solid black.
///
/// ## Tap area
/// The visual is 36pt; the hit area is padded out to 44pt and back in so a wrapping
/// `Button { ... } label: { PulpeChip(...) }` honours Apple HIG without growing the layout
/// — see `swiftui-hit-areas.md`.
struct PulpeChip<Trailing: View>: View {
    // MARK: - Style

    enum Style: Equatable {
        /// V2 on: `accentWash` fill, 1.5pt `pulpePrimary` ring, `accentInk` label, leading check.
        case selected
        /// V2 off, the default chip: `surface` fill + 1pt `outline` (line2) inset border.
        case outlined
        /// Explicit fill + foreground pair, no border: a chip that states a fact, not a choice.
        case tinted(surface: Color, foreground: Color)
    }

    // MARK: - Stored Properties

    let label: String
    let count: Int?
    let style: Style
    /// Ink of the count, when it says more than a number (the ochre of « Dépassées 2 »).
    var countColor: Color?
    /// The leading check of `.selected`; a filter rail whose ring already says it drops it.
    var marksSelection = true
    let trailing: Trailing

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    // MARK: - Init

    init(
        label: String,
        count: Int? = nil,
        style: Style = .outlined,
        @ViewBuilder trailing: () -> Trailing
    ) {
        self.label = label
        self.count = count
        self.style = style
        self.trailing = trailing()
    }

    // MARK: - Body

    var body: some View {
        content
            .padding(.horizontal, DesignTokens.ChipMetrics.horizontalPadding)
            // Keeps a label of two lines off the ring; on one line, the floor below decides.
            .padding(.vertical, DesignTokens.Spacing.xs)
            // A floor, not a fixed height: at accessibility sizes the label outgrows 36pt.
            .frame(minHeight: DesignTokens.FrameHeight.chip)
            .background(shape.fill(backgroundFill))
            .overlay { borderOverlay }
            .foregroundStyle(foregroundColor)
            // Hit area: out to 44pt and back in, so the layout stays 36pt.
            .padding(.vertical, hitAreaOutset)
            .contentShape(Rectangle())
            .padding(.vertical, -hitAreaOutset)
    }

    /// A capsule on one line; on several, a true capsule's round ends would cut into the words.
    private var shape: RoundedRectangle {
        RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.surface, style: .continuous)
    }

    private var hitAreaOutset: CGFloat {
        (DesignTokens.TapTarget.minimum - DesignTokens.FrameHeight.chip) / 2
    }

    // MARK: - Content

    @ViewBuilder
    private var content: some View {
        HStack(spacing: DesignTokens.ChipMetrics.interElementGap) {
            if style == .selected, marksSelection {
                Image(systemName: "checkmark")
                    .font(PulpeTypography.metricMini)
                    .accessibilityHidden(true)
            }
            if dynamicTypeSize.isAccessibilitySize {
                // Beside a label of several lines, « reste 0 » broke letter by letter: it goes under.
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: DesignTokens.ChipMetrics.interElementGap) { labelAndCount; trailing }
                    VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) { labelAndCount; trailing }
                }
            } else {
                labelAndCount
                // The label wraps, never « reste 0 ».
                trailing.fixedSize()
            }
        }
    }

    @ViewBuilder
    private var labelAndCount: some View {
        Text(label)
            .font(PulpeTypography.chipLabel)
            // A label that changes mid-animation cross-fades instead of snapping.
            .contentTransition(.opacity)
        if let count {
            countBadge(count)
        }
    }

    /// V2 `.chip .n`: a plain bold count beside the label, no pill; semibold in its ochre.
    private func countBadge(_ value: Int) -> some View {
        Text("\(value)")
            .font(countColor == nil ? PulpeTypography.metricLabelBold : PulpeTypography.metricLabel)
            .monospacedDigit()
            .foregroundStyle(countBadgeForeground)
    }

    // MARK: - Style Resolution

    private var backgroundFill: Color {
        switch style {
        case .selected: Color.accentWash
        case .outlined: Color.surface
        case .tinted(let surface, _): surface
        }
    }

    @ViewBuilder
    private var borderOverlay: some View {
        switch style {
        case .outlined:
            shape.strokeBorder(Color.outline, lineWidth: DesignTokens.BorderWidth.thin)
        case .selected:
            shape.strokeBorder(Color.pulpePrimary, lineWidth: DesignTokens.Control.chipSelectedRing)
        case .tinted:
            EmptyView()
        }
    }

    private var foregroundColor: Color {
        switch style {
        case .selected: Color.accentInk
        case .outlined: Color.textPrimary
        case .tinted(_, let foreground): foreground
        }
    }

    private var countBadgeForeground: Color {
        if let countColor { return countColor }
        return switch style {
        case .selected: Color.accentInk
        case .outlined, .tinted: Color.textSecondary
        }
    }
}

// MARK: - Preview

#Preview {
    VStack(alignment: .leading, spacing: DesignTokens.Spacing.lg) {
        HStack(spacing: DesignTokens.ChipMetrics.interChipGap) {
            PulpeChip(label: "Tout", count: 12, style: .selected)
            PulpeChip(label: "Revenus", count: 3, style: .outlined)
        }

        PulpeChip(
            label: "Pointé",
            count: 4,
            style: .outlined,
            trailing: {
                Image(systemName: "chevron.down")
                    .font(PulpeTypography.metricMini)
                    .foregroundStyle(Color.textTertiary)
            }
        )

        PulpeChip(label: "Info", style: .tinted(surface: .accentWash, foreground: .accentInk))
    }
    .padding()
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(Color.appBackground)
}

// MARK: - No trailing view

extension PulpeChip where Trailing == EmptyView {
    /// A defaulted `@ViewBuilder` closure would make the compiler infer `Trailing`
    /// from the default; Swift warns on it today and rejects it in a future mode.
    init(
        label: String,
        count: Int? = nil,
        style: Style = .outlined
    ) {
        self.init(label: label, count: count, style: style) { EmptyView() }
    }
}
