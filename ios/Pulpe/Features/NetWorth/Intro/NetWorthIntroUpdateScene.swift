import SwiftUI

/// Last page: the savings line of the budget is pointed, a line runs from it to the two accounts of
/// « Mon patrimoine », and their balances change together with what each loses or gains under it.
/// Its end state (pointed, balances after, −1'000 and +1'000) is also the Reduce Motion state.
struct UpdateScene: View {
    let currency: SupportedCurrency

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var isPlaying = false

    private typealias Sample = NetWorthIntroSample

    /// Beats of `IntroTimeline`, one step at a time: the line is pointed, the stem then the fork light up,
    /// the signs then the tags appear, and the balances change together.
    enum Beat {
        static let check = 4.0
        static let stem = 5.0
        static let fork = 6.0
        static let signs = 8.0
        static let tags = 9.0
        static let balances = 11.0
    }

    private var timeline: IntroTimeline { IntroTimeline(isPlaying: isPlaying, reduceMotion: reduceMotion) }

    var body: some View {
        VStack(spacing: 0) {
            ExampleHeader(title: AppLocale.string("Mon budget · décembre"))
                .padding(.bottom, DesignTokens.Spacing.sm)
            savingsLine
                .rise(timeline, beat: 0.4, isPlaying: isPlaying)
            hub
                .rise(timeline, beat: 0.8, isPlaying: isPlaying)
            HStack(alignment: .top, spacing: Layout.cardGap) {
                AccountCard(account: .checking, currency: currency, timeline: timeline, isPlaying: isPlaying)
                AccountCard(account: .savings, currency: currency, timeline: timeline, isPlaying: isPlaying)
            }
            .padding(.top, DesignTokens.Spacing.md)
            .rise(timeline, beat: 1.2, isPlaying: isPlaying)
        }
        .onAppear { isPlaying = true }
    }

    // MARK: Budget line

    private var savingsLine: some View {
        let status: LocalizedStringKey = timeline.isSettled ? "Pointé" : "À pointer"
        let shape = RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.input)
        return HStack(spacing: DesignTokens.Spacing.md) {
            checkbox
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                Text("Épargne")
                    .font(PulpeTypography.bodyLarge)
                    .foregroundStyle(Color.textPrimary)
                Text(status)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(timeline.isSettled ? Color.accentInk : Color.textSecondary)
                    .contentTransition(.opacity)
            }
            Spacer(minLength: DesignTokens.Spacing.sm)
            Text(verbatim: Sample.savingsLine.asAmount(for: currency))
                .font(PulpeTypography.rowAmount)
                .foregroundStyle(Color.textPrimary)
        }
        .padding(DesignTokens.Spacing.md)
        .background(Color.sunk, in: shape)
        .overlay {
            shape.strokeBorder(
                timeline.isSettled ? Color.pulpePrimary : Color.outlineVariant,
                lineWidth: DesignTokens.BorderWidth.medium
            )
        }
        .animation(timeline.animation(at: Beat.check), value: isPlaying)
    }

    private var checkbox: some View {
        let shape = RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.sm)
        return shape
            .strokeBorder(Color.textSecondary, lineWidth: DesignTokens.BorderWidth.medium)
            .frame(width: Layout.checkbox, height: Layout.checkbox)
            .overlay {
                shape.fill(Color.pulpePrimary)
                    .overlay {
                        Image(systemName: "checkmark")
                            .font(PulpeTypography.labelLarge)
                            .foregroundStyle(Color.textOnPrimary)
                    }
                    .opacity(timeline.isSettled ? 1 : 0)
                    .scaleEffect(timeline.isSettled ? 1 : DesignTokens.Animation.settleScale)
            }
    }

    // MARK: Wire between the line and the accounts

    private var hub: some View {
        let subtitle: LocalizedStringKey = timeline.isSettled ? "Soldes après pointage" : "Soldes avant pointage"
        return VStack(spacing: 0) {
            Wire(shape: Stem(), isLit: timeline.isSettled, animation: timeline.animation(at: Beat.stem))
                .frame(width: Layout.wire, height: DesignTokens.Spacing.lg)
            // The label sits between the stem and the fork, never on them, so a long caption hides no line.
            VStack(spacing: DesignTokens.Spacing.xxs) {
                Text("Mon patrimoine")
                    .font(PulpeTypography.labelLargeBold)
                    .foregroundStyle(timeline.isSettled ? Color.accentInk : Color.textSecondary)
                    .animation(timeline.animation(at: Beat.stem), value: isPlaying)
                Text(subtitle)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .contentTransition(.opacity)
                    .animation(timeline.animation(at: Beat.balances), value: isPlaying)
            }
            .multilineTextAlignment(.center)
            .padding(.vertical, DesignTokens.Spacing.xs)
            Wire(
                shape: Fork(gap: Layout.cardGap),
                isLit: timeline.isSettled,
                animation: timeline.animation(at: Beat.fork)
            )
                .frame(height: DesignTokens.Spacing.xl)
        }
    }

    fileprivate enum Layout {
        static let checkbox: CGFloat = 24
        static let wire: CGFloat = 2
        static let sign: CGFloat = 22
        static let cardGap = DesignTokens.Spacing.md
    }
}

// MARK: - Account card

private struct AccountCard: View {
    enum Account { case checking, savings }

    let account: Account
    let currency: SupportedCurrency
    let timeline: IntroTimeline
    let isPlaying: Bool

    private typealias Sample = NetWorthIntroSample
    private typealias Beat = UpdateScene.Beat

    private var isGain: Bool { account == .savings }
    private var line: NetWorthIntroSample.Line { Sample.assets[isGain ? 1 : 0] }
    private var role: LocalizedStringKey { isGain ? "Versée sur" : "Pris sur" }
    private var sign: String { isGain ? "+" : "−" }
    private var before: Decimal { isGain ? Sample.savings : Sample.checking }
    private var after: Decimal { isGain ? Sample.savingsAfter : Sample.checkingAfter }

    var body: some View {
        VStack(spacing: DesignTokens.Spacing.xxs) {
            icon
                .padding(.bottom, DesignTokens.Spacing.xxs)
            Text(role)
                .font(PulpeTypography.captionRegular)
                .foregroundStyle(Color.textSecondary)
            Text(verbatim: line.name)
                .font(PulpeTypography.labelLarge)
                .foregroundStyle(Color.textPrimary)
                .multilineTextAlignment(.center)
            Text(verbatim: (timeline.isSettled ? after : before).asAmount(for: currency))
                .font(PulpeTypography.rowAmount)
                .foregroundStyle(Color.textPrimary)
                .contentTransition(.numericText(countsDown: !isGain))
                .animation(timeline.animation(at: Beat.balances), value: isPlaying)
            tag
        }
        .padding(.horizontal, DesignTokens.Spacing.xs)
        .padding(.vertical, DesignTokens.Spacing.md)
        .frame(maxWidth: .infinity)
        .background(Color.sunk, in: RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.card))
    }

    private var icon: some View {
        Image(systemName: line.systemImage)
            .font(PulpeTypography.labelLarge)
            .foregroundStyle(timeline.isSettled ? Color.accentInk : Color.textSecondary)
            .frame(width: DesignTokens.IconSize.badge, height: DesignTokens.IconSize.badge)
            .background(
                timeline.isSettled ? Color.accentWash : Color.surfaceContainerHighest,
                in: RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.sm)
            )
            .overlay(alignment: .bottomTrailing) {
                Text(verbatim: sign)
                    .font(PulpeTypography.labelLargeBold)
                    .foregroundStyle(isGain ? Color.textOnPrimary : Color.sunk)
                    .frame(width: UpdateScene.Layout.sign, height: UpdateScene.Layout.sign)
                    .background(isGain ? Color.pulpePrimary : Color.textSecondary, in: Circle())
                    .overlay { Circle().strokeBorder(Color.sunk, lineWidth: DesignTokens.BorderWidth.medium) }
                    .offset(x: DesignTokens.Spacing.sm, y: DesignTokens.Spacing.xs)
                    .opacity(timeline.isSettled ? 1 : 0)
                    .scaleEffect(timeline.isSettled ? 1 : DesignTokens.Animation.settleScale)
                    .animation(timeline.animation(at: Beat.signs), value: isPlaying)
            }
            .animation(timeline.animation(at: Beat.signs), value: isPlaying)
    }

    /// No currency: the balance just above shows it. The loss is outlined rather than filled grey, which
    /// would vanish on the dark card.
    private var tag: some View {
        Text(verbatim: sign + Sample.savingsLine.asAmount(for: currency))
            .font(PulpeTypography.labelLarge)
            .foregroundStyle(isGain ? Color.accentInk : Color.textPrimary)
            .lineLimit(1)
            .padding(.horizontal, DesignTokens.Spacing.sm)
            .padding(.vertical, DesignTokens.Spacing.xxs)
            .background(isGain ? Color.accentWash : Color.clear, in: Capsule())
            .overlay {
                if !isGain {
                    Capsule().strokeBorder(Color.textSecondary, lineWidth: DesignTokens.BorderWidth.thin)
                }
            }
            .opacity(timeline.isSettled ? 1 : 0)
            .scaleEffect(timeline.isSettled ? 1 : DesignTokens.Animation.settleScale)
            .animation(timeline.animation(at: Beat.tags), value: isPlaying)
    }
}

// MARK: - Wires

/// A grey wire with a green copy drawn over it once lit.
private struct Wire<S: Shape>: View {
    let shape: S
    let isLit: Bool
    let animation: SwiftUI.Animation

    var body: some View {
        ZStack {
            shape.stroke(Color.outlineVariant, lineWidth: UpdateScene.Layout.wire)
            shape.trim(from: 0, to: isLit ? 1 : 0).stroke(Color.pulpePrimary, lineWidth: UpdateScene.Layout.wire)
        }
        .animation(animation, value: isLit)
    }
}

private struct Stem: Shape {
    func path(in rect: CGRect) -> Path {
        Path { path in
            path.move(to: CGPoint(x: rect.midX, y: rect.minY))
            path.addLine(to: CGPoint(x: rect.midX, y: rect.maxY))
        }
    }
}

/// Splits toward the centres of two cards of equal width separated by `gap`.
private struct Fork: Shape {
    let gap: CGFloat

    func path(in rect: CGRect) -> Path {
        let left = (rect.width - gap) / 4
        let right = rect.width - left
        let radius = rect.height / 2
        return Path { path in
            path.move(to: CGPoint(x: left, y: rect.maxY))
            path.addLine(to: CGPoint(x: left, y: radius))
            path.addQuadCurve(to: CGPoint(x: left + radius, y: 0), control: CGPoint(x: left, y: 0))
            path.addLine(to: CGPoint(x: right - radius, y: 0))
            path.addQuadCurve(to: CGPoint(x: right, y: radius), control: CGPoint(x: right, y: 0))
            path.addLine(to: CGPoint(x: right, y: rect.maxY))
        }
    }
}

private extension View {
    /// Fades and lifts in on its beat; under Reduce Motion it only fades.
    func rise(_ timeline: IntroTimeline, beat: Double, isPlaying: Bool) -> some View {
        opacity(isPlaying ? 1 : 0)
            .offset(y: timeline.isSettled ? 0 : DesignTokens.Spacing.sm)
            .animation(timeline.animation(at: beat), value: isPlaying)
    }
}
