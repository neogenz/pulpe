import SwiftUI

/// The animated example above each page of the guide. It only shows `SeparatedGuideSample`: a figure that
/// moves reads « before → after ». The drawing is one VoiceOver element reading the page's example sentence.
struct SeparatedGuideScene: View {
    let step: SeparatedGuideStep
    let currency: SupportedCurrency

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var isPlaying = false

    private typealias Sample = SeparatedGuideSample

    private var timeline: SeparatedGuideTimeline { .init(isPlaying: isPlaying, reduceMotion: reduceMotion) }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.lg) {
            switch step {
            case .separate:
                figure("Disponible à dépenser", from: Sample.available, to: Sample.available, beat: 0)
                figure("Compte commun", from: Sample.account, to: Sample.account, beat: 1, isSeparated: true)
            case .spend:
                line("Loyer", Sample.rent)
                figure("Compte commun", from: Sample.account, to: Sample.accountAfterRent, beat: 1, isSeparated: true)
                figure("Disponible à dépenser", from: Sample.available, to: Sample.available, beat: 0)
                Text("Ton disponible ne bouge pas")
                    .font(PulpeTypography.labelLarge)
                    .foregroundStyle(Color.accentInk)
                    .opacity(timeline.isSettled ? 1 : 0)
                    .animation(timeline.animation(at: 3), value: isPlaying)
            case .share:
                line("Ta part", Sample.share)
                figure("Disponible à dépenser", from: Sample.available, to: Sample.availableAfterShare, beat: 1)
                figure(
                    "Compte commun", from: Sample.accountAfterRent, to: Sample.accountAfterShare,
                    beat: 2, isSeparated: true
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

    private func amount(_ value: Decimal) -> String { value.asCompactAmount(for: currency) }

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

    private func line(_ label: LocalizedStringKey, _ value: Decimal) -> some View {
        HStack {
            Text(label)
            Spacer(minLength: DesignTokens.Spacing.sm)
            Text(verbatim: amount(value)).monospacedDigit()
        }
        .font(PulpeTypography.bodyLarge)
        .foregroundStyle(Color.textPrimary)
    }

    /// A labelled figure; once settled it shows `to`, and « from → to » under it when it moved.
    private func figure(
        _ label: LocalizedStringKey, from: Decimal, to: Decimal, beat: Double, isSeparated: Bool = false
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
            if from != to {
                Text(verbatim: "\(amount(from)) → \(amount(to))")
                    .font(PulpeTypography.captionRegular)
                    .monospacedDigit()
                    .foregroundStyle(Color.textSecondary)
                    .opacity(timeline.isSettled ? 1 : 0)
                    .animation(timeline.animation(at: beat), value: isPlaying)
            }
        }
    }

    private enum Layout {
        static let minHeight: CGFloat = 260
    }
}
