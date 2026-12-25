import SwiftUI

/// Multi-segment bar on a solid capsule track. By default each segment is a capsule of its own
/// (budget list); `.flush` joins them straight, with a paper gap between the filled part and the
/// rest of the track (month and model gauge).
struct SegmentedBar: View {
    struct Segment: Equatable {
        let fraction: Double
        let color: Color
    }

    enum Style: Equatable {
        case rounded
        case flush(gap: Color)
    }

    let segments: [Segment]
    let trackColor: Color
    let height: CGFloat
    let style: Style
    /// Hairline marking the bar's full extent, for tracks that don't clear 3:1 on their own.
    var borderColor: Color?

    init(
        segments: [Segment],
        trackColor: Color,
        height: CGFloat,
        borderColor: Color? = nil,
        style: Style = .rounded
    ) {
        self.segments = segments
        self.trackColor = trackColor
        self.height = height
        self.borderColor = borderColor
        self.style = style
    }

    var body: some View {
        GeometryReader { geo in
            HStack(spacing: spacing) {
                // Widths are allotted in order and clamped to what's left, so rounding
                // drift or an over-100% total can never push a segment off the capsule.
                let widths = allottedWidths(total: geo.size.width)
                ForEach(Array(widths.enumerated()), id: \.offset) { index, width in
                    // `.rounded`: each segment is rounded on its own, set off by a sliver of track:
                    // butt-joined blocks under a single clip made the boundary between
                    // two meanings a hard edge, which is what read as cheap.
                    segments[index].color
                        .frame(width: width)
                        .clipShape(segmentShape)
                }
                if case let .flush(gap) = style, !segments.isEmpty {
                    gap.frame(width: DesignTokens.Spacing.xxs)
                }
                Spacer(minLength: DesignTokens.Spacing.none)
            }
        }
        .background(trackColor)
        .clipShape(Capsule())
        .overlay {
            if let borderColor {
                Capsule().strokeBorder(borderColor, lineWidth: DesignTokens.BorderWidth.thin)
            }
        }
        .frame(height: height)
        .accessibilityHidden(true)
    }

    private var spacing: CGFloat {
        style == .rounded ? DesignTokens.Spacing.xxs : DesignTokens.Spacing.none
    }

    private var segmentShape: AnyShape {
        style == .rounded ? AnyShape(.capsule) : AnyShape(.rect)
    }

    /// The last points of a bar whose rest matters stay visible: at 101 % the ochre end was thinner
    /// than its gap.
    static func flushWidths(fractions: [Double], total: CGFloat) -> [CGFloat] {
        let tip = DesignTokens.ProgressBar.minVisibleTip
        // Shares are rounded one by one: a full month can add up to 0.9999999999999997.
        let hasRest = fractions.reduce(0, +) < 1 - 1e-9
        var remaining = max(total - (hasRest ? DesignTokens.Spacing.xxs + tip : 0), 0)
        return fractions.enumerated().map { index, fraction in
            let positive = max(CGFloat(fraction), 0) * total
            let reserved = CGFloat(fractions[(index + 1)...].filter { $0 > 0 }.count) * tip
            let width = min(positive > 0 ? max(positive, tip) : 0, max(remaining - reserved, 0))
            remaining -= width
            return width
        }
    }

    private func allottedWidths(total: CGFloat) -> [CGFloat] {
        if style != .rounded { return Self.flushWidths(fractions: segments.map(\.fraction), total: total) }
        // The gaps are spent before the segments are, so a full bar still ends where
        // the track ends instead of pushing its last segment past the capsule.
        let gaps = CGFloat(max(segments.count - 1, 0)) * spacing
        let usable = max(total - gaps, 0)
        var remaining = usable
        return segments.map { segment in
            let width = min(max(CGFloat(segment.fraction), 0) * usable, max(remaining, 0))
            remaining -= width
            return width
        }
    }
}
