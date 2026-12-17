import SwiftUI

/// The bank and Pulpe side by side with a sign between them, then « Pareil des deux côtés ». Every scene
/// shares this layout; what differs is the rows, the figures and the beat each element enters on.
struct ReconcileGuideExample: View {
    let step: ReconcileGuideStep
    let currency: SupportedCurrency

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @State private var isPlaying = false

    private typealias Sample = ReconcileGuideSample

    private var timeline: ReconcileGuideTimeline { .init(isPlaying: isPlaying, reduceMotion: reduceMotion) }
    private var figures: ReconcileGuideFigures { .init(step: step, isSettled: timeline.isSettled) }

    /// The beat each element enters on, from the web's validated scenes.
    private var beats: Beats {
        switch step {
        case .same: Beats(equal: 2, row: 0, tick: 0, swap: 0, matched: 3)
        case .gap: Beats(equal: 8, row: 3, tick: 6, swap: 7, matched: 9)
        case .card: Beats(equal: 7, row: 2, tick: 0, swap: 6, matched: 8)
        }
    }

    private struct Beats {
        let equal: Double, row: Double, tick: Double, swap: Double, matched: Double
    }

    var body: some View {
        VStack(spacing: DesignTokens.Spacing.xl) {
            // Side by side would truncate the amounts at accessibility sizes.
            let layout = dynamicTypeSize.isAccessibilitySize
                ? AnyLayout(VStackLayout(spacing: DesignTokens.Spacing.compactGap))
                : AnyLayout(HStackLayout(spacing: DesignTokens.Spacing.sm))
            layout {
                bankCard.rise(timeline, at: 0)
                sign
                pulpeCard.rise(timeline, at: 1)
            }
            matched.rise(timeline, at: beats.matched)
        }
        .onAppear { isPlaying = true }
    }

    // MARK: Cards

    private var bankCard: some View {
        SampleScreen(isBank: true) {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                Text("Sur tes comptes").font(PulpeTypography.captionRegular).foregroundStyle(Color.textSecondary)
                figure(figures.bank, swapBeat: step == .card ? beats.swap : 0)
                if step == .card { cardLine }
            }
        }
    }

    private var pulpeCard: some View {
        SampleScreen(isBank: false) {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                Text("Déjà pointé").font(PulpeTypography.captionRegular).foregroundStyle(Color.textSecondary)
                figure(figures.pulpe, swapBeat: step == .gap ? beats.swap : 0)
                switch step {
                case .same: EmptyView()
                case .gap:
                    row("Essence", amount: Sample.essence, isChecked: timeline.isSettled, isCard: false)
                        .rise(timeline, at: beats.row)
                case .card:
                    row("Restaurant", amount: Sample.restaurant, isChecked: true, isCard: true)
                        .rise(timeline, at: beats.row)
                }
            }
        }
    }

    private func figure(_ value: Decimal, swapBeat: Double) -> some View {
        amountText(value, currency: currency)
            .foregroundStyle(Color.textPrimary)
            .lineLimit(1)
            .minimumScaleFactor(DesignTokens.TextScale.floor)
            .contentTransition(.numericText(countsDown: true))
            .animation(timeline.animation(at: swapBeat), value: isPlaying)
    }

    // MARK: Rows

    /// A line of the Pulpe card: its checkbox and name, the amount under it.
    private func row(_ name: LocalizedStringKey, amount: Decimal, isChecked: Bool, isCard: Bool) -> some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            Divider().overlay(Color.outlineVariant)
            HStack(spacing: DesignTokens.Spacing.sm) {
                checkbox(isChecked: isChecked)
                Text(name).font(PulpeTypography.captionRegular).foregroundStyle(Color.textPrimary)
            }
            chip(amount.asAmount(for: currency), icon: isCard ? "creditcard" : nil, tint: Color.outlineVariant)
        }
    }

    /// The card's debt in the bank card, tied to the restaurant pointed on the Pulpe side.
    private var cardLine: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            Divider().overlay(Color.outlineVariant)
            Label("Carte de crédit", systemImage: "creditcard")
                .font(PulpeTypography.captionRegular)
                .foregroundStyle(Color.textPrimary)
            chip(AppLocale.string("Je dois \(Sample.restaurant.asAmount(for: currency))"), icon: nil,
                 tint: Color.warningPrimary)
                .rise(timeline, at: 5)
            Text("Restaurant, pas encore sorti du compte")
                .font(PulpeTypography.captionRegular)
                .foregroundStyle(Color.textSecondary)
                .rise(timeline, at: 5)
        }
        .rise(timeline, at: 4)
    }

    private func chip(_ text: String, icon: String?, tint: Color) -> some View {
        HStack(spacing: DesignTokens.Spacing.xs) {
            if let icon { Image(systemName: icon) }
            Text(verbatim: text).monospacedDigit()
        }
        .font(PulpeTypography.labelMedium)
        .foregroundStyle(Color.textPrimary)
        .padding(.horizontal, DesignTokens.Spacing.sm)
        .padding(.vertical, DesignTokens.Spacing.xs)
        .background(tint.opacity(DesignTokens.Opacity.accent), in: Capsule())
    }

    /// Same circle as the real row's pointing control; the tick pops in once pointed.
    private func checkbox(isChecked: Bool) -> some View {
        ZStack {
            Circle().strokeBorder(Color.pointRing, lineWidth: DesignTokens.Checkbox.ringWidth)
            Circle().fill(Color.pulpePrimary).scaleEffect(isChecked ? 1 : 0)
            Image(systemName: "checkmark")
                .font(.system(size: DesignTokens.Checkbox.glyphSize, weight: .heavy))
                .foregroundStyle(Color.textOnPrimary)
                .scaleEffect(isChecked ? 1 : 0)
        }
        .frame(width: DesignTokens.Checkbox.size, height: DesignTokens.Checkbox.size)
        .animation(timeline.animation(at: beats.tick), value: isPlaying)
    }

    // MARK: Sign and banner

    private var sign: some View {
        ZStack {
            signMark("≠", ink: Color.warningPrimary, wash: Color.warningPrimary.opacity(DesignTokens.Opacity.accent))
                .opacity(figures.isEqual ? 0 : 1)
            signMark("=", ink: Color.accentInk, wash: Color.accentWash)
                .opacity(figures.isEqual ? 1 : 0)
        }
        .animation(timeline.animation(at: beats.equal), value: isPlaying)
        .scaleEffect(timeline.isSettled ? 1 : 0)
        .animation(timeline.animation(at: 2), value: isPlaying)
    }

    private func signMark(_ symbol: String, ink: Color, wash: Color) -> some View {
        Text(verbatim: symbol)
            .font(PulpeTypography.rowAmount)
            .foregroundStyle(ink)
            .frame(width: DesignTokens.IconSize.compact, height: DesignTokens.IconSize.compact)
            .background(wash, in: Circle())
    }

    private var matched: some View {
        HStack(spacing: DesignTokens.Spacing.compactGap) {
            Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.pulpePrimary)
            Text("Pareil des deux côtés")
                .font(PulpeTypography.labelLarge)
                .foregroundStyle(Color.accentInk)
        }
        .padding(.horizontal, DesignTokens.Spacing.lg)
        .padding(.vertical, DesignTokens.Spacing.compactGap)
        .background(Color.accentWash, in: Capsule())
    }
}

private extension View {
    /// Fades and lifts in on its beat; settled at once under Reduce Motion.
    func rise(_ timeline: ReconcileGuideTimeline, at beat: Double) -> some View {
        opacity(timeline.isSettled ? 1 : 0)
            .offset(y: timeline.isSettled ? 0 : DesignTokens.Spacing.sm)
            .animation(timeline.animation(at: beat), value: timeline.isPlaying)
    }
}

// MARK: - Building blocks

/// A mini app screen: a header naming whose screen it is, then its content.
private struct SampleScreen<Content: View>: View {
    let isBank: Bool
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
            HStack(spacing: DesignTokens.Spacing.sm) {
                if isBank {
                    Image(systemName: "building.columns").foregroundStyle(Color.textSecondary)
                } else {
                    RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.xs)
                        .fill(Color.pulpePrimary)
                        .frame(width: DesignTokens.Spacing.lg, height: DesignTokens.Spacing.lg)
                }
                Group {
                    if isBank { Text("Ma banque") } else { Text(verbatim: "Pulpe") }
                }
                .foregroundStyle(isBank ? Color.textPrimary : Color.pulpePrimary)
                // One line on a narrow iPhone, so both screens keep the same height.
                .lineLimit(1)
                .minimumScaleFactor(DesignTokens.TextScale.compact)
            }
            .font(PulpeTypography.labelLarge)
            .padding(.horizontal, DesignTokens.Spacing.md)
            .padding(.vertical, DesignTokens.Spacing.compactGap)
            .frame(maxWidth: .infinity, alignment: .leading)
            Divider().overlay(Color.outlineVariant)
            content.padding(DesignTokens.Spacing.md)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .clipShape(RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.card))
        .pulpeSurfaceCard()
    }
}

private func amountText(_ value: Decimal, currency: SupportedCurrency) -> Text {
    Text(verbatim: value.asAmount(for: currency)).font(PulpeTypography.rowAmount).monospacedDigit()
}
