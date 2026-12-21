import SwiftUI

/// Reusable segmented picker for CaseIterable enums — the app's single 1-of-N control
/// (V2 `seg`): a `sunk` capsule track with 3pt padding, 36pt segments, the selected one a
/// `segmentThumb` capsule (white with a small shadow by day, `line2` by night) and `ink` text, the others `ink2`.
/// `itemLabel` returns a plain `Text` (emoji allowed). Values that are not an enum (years)
/// pass their `options`. The segments stack, one per line, at accessibility text sizes and as soon
/// as one label would not fit its share of the width at full size, so a label is read whole
/// instead of being shrunk or cut.
struct SegmentedPicker<T: Hashable>: View {
    @Binding var selection: T
    let title: String?
    /// The segments shown, in order. All cases unless a rule hides some (an income cannot be spread).
    var options: [T]
    /// Segments shown but not selectable (an every-month prévision on a closed month).
    var disabledOptions: Set<T> = []
    let itemLabel: (T) -> Text

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Namespace private var thumb

    /// A capsule on one line; stacked, its ends would be half-circles as tall as the track.
    private func trackShape(isStacked: Bool) -> AnyShape {
        isStacked ? AnyShape(.rect(cornerRadius: DesignTokens.CornerRadius.card)) : AnyShape(.capsule)
    }

    private func thumbShape(isStacked: Bool) -> AnyShape {
        isStacked
            ? AnyShape(.rect(cornerRadius: DesignTokens.CornerRadius.card - DesignTokens.Control.segmentedPadding))
            : AnyShape(.capsule)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            if let title {
                Text(title)
                    .font(PulpeTypography.metricLabel)
                    .foregroundStyle(Color.onSurfaceVariant)
                    .padding(.leading, DesignTokens.Spacing.xs)
                    // The group below carries the same title as its own accessibility
                    // label; without this, VoiceOver announces it twice.
                    .accessibilityHidden(true)
            }

            Group {
                if dynamicTypeSize.isAccessibilitySize {
                    track(isStacked: true)
                } else {
                    // « Zurückzulegen » outgrows a third of a card at the default size, while
                    // « 2026 » fits a third of a phone even at xxxLarge: the room decides, not the size.
                    ViewThatFits(in: .horizontal) {
                        track(isStacked: false)
                        track(isStacked: true)
                    }
                }
            }
            .sensoryFeedback(.selection, trigger: selection)
            .accessibilityElement(children: .contain)
            .accessibilityLabel(title ?? "")
        }
    }

    private func track(isStacked: Bool) -> some View {
        let layout = isStacked
            ? AnyLayout(VStackLayout(spacing: DesignTokens.Spacing.none))
            : AnyLayout(EqualSegmentsLayout())
        return layout {
            ForEach(options, id: \.self) { item in
                segment(item, isStacked: isStacked)
            }
        }
        .padding(DesignTokens.Control.segmentedPadding)
        .background(Color.sunk, in: trackShape(isStacked: isStacked))
    }

    private func segment(_ item: T, isStacked: Bool) -> some View {
        let isSelected = item == selection
        return Button {
            withAnimation(reduceMotion ? nil : DesignTokens.Animation.selectionSpring) {
                selection = item
            }
        } label: {
            SegmentedPickerLabel(label: itemLabel(item), isSelected: isSelected)
                .font(PulpeTypography.chipLabel)
                .foregroundStyle(isSelected ? Color.textPrimary : Color.textSecondary)
                .lineLimit(isStacked ? nil : 1)
                .minimumScaleFactor(DesignTokens.TextScale.compact)
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
                .frame(minHeight: DesignTokens.FrameHeight.chip)
                .padding(.horizontal, isStacked ? DesignTokens.Spacing.md : DesignTokens.Spacing.none)
                .accessibilityShowsLargeContentViewer()
                .background {
                    if isSelected {
                        Color.segmentThumb
                            .clipShape(thumbShape(isStacked: isStacked))
                            .shadow(DesignTokens.Shadow.segmentThumb)
                            .matchedGeometryEffect(id: isStacked ? "stackedThumb" : "thumb", in: thumb)
                    }
                }
                // 36pt visual, 44pt hit area, layout unchanged.
                .padding(.vertical, (DesignTokens.TapTarget.minimum - DesignTokens.FrameHeight.chip) / 2)
                .contentShape(Rectangle())
                .padding(.vertical, -(DesignTokens.TapTarget.minimum - DesignTokens.FrameHeight.chip) / 2)
        }
        .buttonStyle(.plain)
        .disabled(disabledOptions.contains(item))
        .opacity(disabledOptions.contains(item) ? DesignTokens.Opacity.disabled : 1)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}

/// Segments side by side in equal shares. Its ideal width is the widest segment times their
/// number, so `ViewThatFits` only keeps the row while every label fits its share at full size.
private struct EqualSegmentsLayout: Layout {
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let count = CGFloat(max(subviews.count, 1))
        let widest = subviews.map { $0.sizeThatFits(.unspecified).width }.max() ?? 0
        let width = proposal.width ?? widest * count
        let share = ProposedViewSize(width: width / count, height: proposal.height)
        let height = subviews.map { $0.sizeThatFits(share).height }.max() ?? 0
        return CGSize(width: width, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let share = bounds.width / CGFloat(max(subviews.count, 1))
        for (index, subview) in subviews.enumerated() {
            subview.place(
                at: CGPoint(x: bounds.minX + share * CGFloat(index), y: bounds.minY),
                proposal: ProposedViewSize(width: share, height: bounds.height)
            )
        }
    }
}

/// A check marks the chosen option without relying on colour, as on the web's toggles. Its place
/// is kept on every segment, so a label neither moves nor shrinks when the choice changes.
struct SegmentedPickerLabel: View {
    let label: Text
    let isSelected: Bool

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: DesignTokens.Spacing.xs) {
            Image(systemName: "checkmark")
                .imageScale(.small)
                .opacity(isSelected ? 1 : 0)
                // VoiceOver already reads the segment as selected.
                .accessibilityHidden(true)
            label
        }
    }
}

extension SegmentedPicker where T: CaseIterable, T.AllCases: RandomAccessCollection {
    init(
        selection: Binding<T>,
        title: String?,
        disabledOptions: Set<T> = [],
        itemLabel: @escaping (T) -> Text
    ) {
        self.init(
            selection: selection,
            title: title,
            options: Array(T.allCases),
            disabledOptions: disabledOptions,
            itemLabel: itemLabel
        )
    }
}

#Preview {
    @Previewable @State var kind: TransactionKind = .expense
    SegmentedPicker(selection: $kind, title: "Nature") { Text($0.label) }
        .padding()
        .background(Color.appBackground)
}
