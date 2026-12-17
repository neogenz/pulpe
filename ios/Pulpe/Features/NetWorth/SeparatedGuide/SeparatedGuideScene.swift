import SwiftUI

/// The animated example above each page of the guide. It only shows `SeparatedGuideSample`: a figure that
/// moves is replaced in place. The drawing is one VoiceOver element reading the page's example sentence.
struct SeparatedGuideScene: View {
    let step: SeparatedGuideStep
    let currency: SupportedCurrency

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var isPlaying = false

    private typealias Sample = SeparatedGuideSample

    private var timeline: SeparatedGuideTimeline { .init(isPlaying: isPlaying, reduceMotion: reduceMotion) }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            switch step {
            case .separate:
                figureCard("Disponible à dépenser", from: Sample.available, to: Sample.available, beat: 0)
                figureCard("Compte commun", from: Sample.account, to: Sample.account, beat: 1, isSeparated: true)
                    .rise(timeline, beat: 1, isPlaying: isPlaying)
            case .spend:
                figureCard("Disponible à dépenser", from: Sample.available, to: Sample.available, beat: 0) {
                    Text("Ton disponible ne bouge pas")
                        .font(PulpeTypography.bodyLarge)
                        .foregroundStyle(Color.accentInk)
                        .rise(timeline, beat: 6, isPlaying: isPlaying)
                }
                figureCard(
                    "Compte commun", from: Sample.account, to: Sample.accountAfterRent, beat: 4, isSeparated: true
                ) {
                    rentLine.rise(timeline, beat: 2, isPlaying: isPlaying)
                }
            case .share:
                figureCard("Disponible à dépenser", from: Sample.available, to: Sample.availableAfterShare, beat: 3)
                sharePill.rise(timeline, beat: 1, isPlaying: isPlaying)
                figureCard(
                    "Compte commun", from: Sample.accountAfterRent, to: Sample.accountAfterShare,
                    beat: 5, isSeparated: true
                )
            }
        }
        .padding(DesignTokens.Spacing.xl)
        .frame(maxWidth: .infinity, minHeight: Layout.minHeight, alignment: .center)
        .background(Color.sunk, in: RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.surface))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(sentence)
        .onAppear { isPlaying = true }
    }

    private func amount(_ value: Decimal) -> String { value.asAmount(for: currency) }

    private var sentence: String {
        switch step {
        case .separate:
            AppLocale.string("""
                Exemple : disponible à dépenser \(amount(Sample.available)), compte commun \(amount(Sample.account)), \
                séparé du budget.
                """)
        case .spend:
            AppLocale.string("""
                Exemple : le loyer de \(amount(Sample.rent)) fait passer le compte commun de \
                \(amount(Sample.account)) à \(amount(Sample.accountAfterRent)), ton disponible ne bouge pas.
                """)
        case .share:
            AppLocale.string("""
                Exemple : ta part de \(amount(Sample.share)) fait passer ton disponible de \
                \(amount(Sample.available)) à \(amount(Sample.availableAfterShare)) et le compte commun de \
                \(amount(Sample.accountAfterRent)) à \(amount(Sample.accountAfterShare)).
                """)
        }
    }

    /// The rent is a line inside the common account's card, under its balance.
    private var rentLine: some View {
        HStack(spacing: DesignTokens.Spacing.sm) {
            Image(systemName: "house")
                .foregroundStyle(Color.textSecondary)
            Text("Loyer")
            Spacer(minLength: DesignTokens.Spacing.sm)
            Text(verbatim: "−" + amount(Sample.rent)).monospacedDigit()
        }
        .font(PulpeTypography.bodyLarge)
        .foregroundStyle(Color.textPrimary)
        .padding(.top, DesignTokens.Spacing.sm)
        .overlay(alignment: .top) {
            Rectangle().fill(Color.outlineVariant).frame(height: DesignTokens.BorderWidth.thin)
        }
    }

    private var sharePill: some View {
        HStack(spacing: DesignTokens.Spacing.xs) {
            Text("Ta part")
            Text(verbatim: amount(Sample.share)).monospacedDigit()
            Image(systemName: "arrow.down")
        }
        .font(PulpeTypography.labelLarge)
        .foregroundStyle(Color.accentInk)
        .padding(.horizontal, DesignTokens.Spacing.md)
        .padding(.vertical, DesignTokens.Spacing.sm)
        .background(Color.accentWash, in: Capsule())
        .frame(maxWidth: .infinity)
    }

    /// A labelled figure card; once settled it shows `to`, replacing `from` in place on `beat`.
    private func figureCard(
        _ label: LocalizedStringKey, from: Decimal, to: Decimal, beat: Double, isSeparated: Bool = false
    ) -> some View {
        figureCard(label, from: from, to: to, beat: beat, isSeparated: isSeparated) { EmptyView() }
    }

    private func figureCard<Extra: View>(
        _ label: LocalizedStringKey, from: Decimal, to: Decimal, beat: Double, isSeparated: Bool = false,
        @ViewBuilder extra: () -> Extra
    ) -> some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            HStack(spacing: DesignTokens.Spacing.sm) {
                Text(label)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                if isSeparated { SeparatedBadge() }
            }
            Text(verbatim: amount(timeline.isSettled ? to : from))
                .font(PulpeTypography.rowAmount)
                .monospacedDigit()
                .foregroundStyle(Color.textPrimary)
                .contentTransition(.numericText(countsDown: to < from))
                .animation(timeline.animation(at: beat), value: isPlaying)
            extra()
        }
        .padding(DesignTokens.Spacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.surface, in: RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.card))
    }

    private enum Layout {
        static let minHeight: CGFloat = 260
    }
}

private extension View {
    /// Fades and lifts in on its beat; under Reduce Motion it only fades.
    func rise(_ timeline: SeparatedGuideTimeline, beat: Double, isPlaying: Bool) -> some View {
        opacity(isPlaying ? 1 : 0)
            .offset(y: timeline.isSettled ? 0 : DesignTokens.Spacing.sm)
            .animation(timeline.animation(at: beat), value: isPlaying)
    }
}
