import SwiftUI

/// Month-end estimate hero, flat on the paper (V2 `Main`): the figure centred, when it lasts
/// until, the state sentence with its one highlighted run, « Le calcul », then the month's curve
/// from one edge of the screen to the other. On the open iPhone Duo it fills the left pane, title
/// included. Formulas stay in `BudgetFormulas`.
/// The curve and its spoken description live in `HomeHeroCard+Chart.swift`.
struct HomeHeroCard: View {
    let metrics: BudgetFormulas.Metrics
    /// Used only when there is no trajectory to read the plan's own origin from — a period
    /// the plot cannot draw because today falls outside it. Named for that precedence, so a
    /// caller can see at the call site that this value does not always reach the screen.
    let fallbackPlannedBalance: Decimal
    let trajectory: BudgetFormulas.BalanceTrajectory?
    /// A home entry is still on its way to the server: the projection is drawn from an
    /// optimistic store and says so by shimmering until the response lands.
    var isSettling = false
    /// Prévisions already beyond their plan: « À faire » says so on its first row, so the
    /// sentence steps aside rather than say the month is fine.
    var hasOverrunForecasts = false
    /// Offers to cover a short month from savings; nil hides the button.
    var onCover: (() -> Void)?
    var onTapCalculation: () -> Void
    /// The open Duo's left pane and the title it carries; nil on a page that scrolls.
    var pane: (frame: HomeHeroPane, title: NavTitle)?

    @Environment(UserSettingsStore.self) private var userSettingsStore
    @Environment(\.amountsHidden) var amountsHidden
    @Environment(\.accessibilityReduceMotion) var reduceMotion
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @AppStorage(HomeHeroFollowUp.storageKey) private var lastFollowUp = HomeHeroFollowUp.sentence
    @State private var tapTrigger = false
    @State var settlePulse = false
    /// The day under the finger while the plot is being scrubbed, `nil` at rest.
    @State var scrubDay: Int?
    /// The plot and its two dates as drawn: « aujourd'hui » keeps clear of the dates.
    @State var chartWidth: CGFloat = 0
    @State var startDateSize = CGSize.zero
    @State var endDateSize = CGSize.zero

    var currency: SupportedCurrency { userSettingsStore.currency }
    private var scrubReading: ScrubReading? {
        guard let scrubDay, let trajectory else { return nil }
        return Self.scrubReading(at: scrubDay, in: trajectory)
    }
    var presentation: HeroVerdictPresentation {
        HeroVerdictPresentation(
            // The plot's own origin whenever there is a plot, so the sentence and the line it
            // describes quote one number rather than two calculations of it.
            plannedBalance: trajectory?.plannedBalance ?? fallbackPlannedBalance,
            estimatedBalance: metrics.remaining,
            // The plot's own drift date, so the sentence dates the same departure the line
            // draws. No plot, no date — and the sentence drops to its undated form.
            driftDate: trajectory?.driftDate
        )
    }

    /// The whole month is short: the figure turns ochre and the curve's area grey.
    var isShort: Bool { metrics.remaining.isNegativeAtCent }

    private var followUp: HomeHeroFollowUp {
        if isShort { return onCover == nil ? .nothing : .cover }
        return hasOverrunForecasts ? .nothing : .sentence
    }

    // MARK: - Body

    var body: some View {
        Group {
            if let pane {
                HomeHeroPaneColumn(pane: pane.frame) {
                    pane.title
                } figures: {
                    figures
                } chart: { height in
                    balanceChart(height: height, dateBottomInset: pane.frame.dateBottomInset)
                        // The curve starts at the screen's edge, under a sideways notch too.
                        .padding(.leading, -pane.frame.insets.leading)
                }
            } else {
                VStack(spacing: DesignTokens.Spacing.none) {
                    figures
                    balanceChart()
                }
                .padding(.top, DesignTokens.HomeHero.topInset)
                .frame(maxWidth: .infinity)
            }
        }
        // Drives the digit morph of the figure: `contentTransition` is inert unless the value
        // change happens inside an animation, so the two ship together or neither works.
        .animation(DesignTokens.Animation.smoothEaseInOut, value: metrics)
        .animation(reduceMotion ? nil : DesignTokens.Animation.quickEaseInOut, value: scrubDay)
        .onChange(of: followUp, initial: true) { lastFollowUp = followUp }
    }

    /// The figure and what is said of it, « Le calcul » included.
    private var figures: some View {
        VStack(spacing: DesignTokens.Spacing.none) {
            inRestingRoom { reading in
                HeroAmount(
                    amount: reading.map(Self.scrubFigure) ?? metrics.remaining,
                    currency: currency,
                    alignment: .center,
                    size: .home,
                    accessibilityIdentifier: "homeProjectedBalanceAmount"
                )
            }
            inRestingRoom(caption)
                .padding(.top, DesignTokens.HomeHero.noteGap)
            if followUp == .sentence {
                verdictSentence
                    .padding(.top, pane == nil ? DesignTokens.HomeHero.sentenceGap : DesignTokens.HomePane.sentenceGap)
            }
            if let onCover, followUp == .cover {
                Button(AppLocale.string("Couvrir avec mon épargne"), action: onCover)
                    .secondaryButtonStyle(size: .small)
                    // On one line, unless the text is too large for it: it would leave the screen.
                    .fixedSize(horizontal: !dynamicTypeSize.isAccessibilitySize, vertical: true)
                    .padding(.top, pane == nil ? DesignTokens.HomeHero.coverGap : DesignTokens.HomePane.sentenceGap)
                    .accessibilityIdentifier("homeCoverWithSavingsButton")
            }
            calculationLink
                .padding(.top, pane == nil ? DesignTokens.Spacing.none : DesignTokens.HomePane.linkGap)
        }
        .padding(.horizontal, DesignTokens.Spacing.xl)
    }

    /// Draws the finger's reading in the room the resting text takes: the plot is right below, and
    /// one more line, or a longer figure drawn smaller, would move it under the finger.
    private func inRestingRoom<Content: View>(_ content: (ScrubReading?) -> Content) -> some View {
        content(nil)
            .frame(maxWidth: .infinity)
            .hidden()
            .overlay { content(scrubReading) }
    }

    // MARK: - Caption

    /// Until when the figure lasts; while the plot is scrubbed, the day and the plan's reading.
    private func caption(_ reading: ScrubReading?) -> some View {
        Text(reading.map { Self.scrubEyebrow($0, currency: currency, amountsHidden: amountsHidden) }
            ?? Self.lastingCaption(isShort: isShort, periodEnd: trajectory?.periodEnd))
            .font(PulpeTypography.callout)
            .foregroundStyle(Color.textSecondary)
            .multilineTextAlignment(.center)
            .lineLimit(2)
            .minimumScaleFactor(DesignTokens.TextScale.floor)
    }

    /// « à dépenser d'ici le 24 novembre », or « à combler … » once the month is short.
    static func lastingCaption(isShort: Bool, periodEnd: Date?) -> String {
        guard let periodEnd else {
            return isShort ? AppLocale.string("À combler") : AppLocale.string("Disponible à dépenser")
        }
        let day = Formatters.dayMonthLabel(for: periodEnd)
        return isShort ? AppLocale.string("à combler d’ici le \(day)") : AppLocale.string("à dépenser d’ici le \(day)")
    }

    private var calculationLink: some View {
        Button {
            tapTrigger.toggle()
            onTapCalculation()
        } label: {
            HStack(spacing: DesignTokens.Spacing.xxs) {
                Text("Le calcul")
                Image(systemName: "chevron.right").font(PulpeTypography.metricLabel)
            }
            .font(PulpeTypography.labelLarge)
            .foregroundStyle(Color.pulpePrimary)
        }
        // The board's link is a 44pt row of its own: the frame sets both the hit area and the gap.
        .frame(minHeight: DesignTokens.TapTarget.minimum)
        .contentShape(Rectangle())
        .textLinkButtonStyle()
        .sensoryFeedback(.impact(flexibility: .soft), trigger: tapTrigger)
        .accessibilityHint("Ouvrir le détail du calcul")
        .accessibilityIdentifier("homeHeroMetrics")
    }

    // MARK: - Verdict

    /// The one sentence the hero spends on the month. On plan, its run is highlighted; off plan,
    /// where the month lands if it keeps its pace follows, quieter. Figures drop out under the
    /// privacy mode. The open Duo's pane leaves the pace to « Le calcul ».
    private var verdictSentence: some View {
        let rhythm = pane == nil ? trajectory.flatMap {
            Self.rhythmSentence(for: $0, currency: currency, amountsHidden: amountsHidden)
        } : nil
        return VStack(spacing: DesignTokens.Spacing.xs) {
            if pane == nil { verdict } else { BalancedLines { verdict } }
            if let rhythm {
                Text(rhythm)
                    .font(PulpeTypography.callout)
                    .foregroundStyle(Color.textSecondary)
                    .accessibilityIdentifier("homeHeroRhythm")
            }
        }
        .multilineTextAlignment(.center)
        .fixedSize(horizontal: false, vertical: true)
    }

    private var verdict: some View {
        Text(highlighting: presentation.verdictSentence)
            .font(PulpeTypography.verdictSentence)
            .foregroundStyle(Color.textPrimary)
            .textRenderer(TextHighlightRenderer(fontName: "Poppins-SemiBold"))
            // Past this size the Italian « perfettamente » is wider than the screen and breaks mid-word.
            .dynamicTypeSize(...DynamicTypeSize.accessibility3)
            .accessibilityIdentifier("homeHeroVerdict")
    }
}

#Preview("Estimated balance hero") {
    let gainTrajectory = BudgetFormulas.BalanceTrajectory(
        landing: [
            .init(day: 0, balance: 632),
            .init(day: 3, balance: 632),
            .init(day: 8, balance: 1_020),
            .init(day: 12, balance: 1_020),
            .init(day: 17, balance: 1_260),
        ],
        plannedAvailable: 8_032,
        real: [
            .init(day: 0, balance: 8_032),
            .init(day: 3, balance: 6_900),
            .init(day: 8, balance: 6_100),
            .init(day: 12, balance: 5_400),
            .init(day: 17, balance: 4_800),
        ],
        driftDate: Calendar.current.date(from: DateComponents(year: 2026, month: 7, day: 8)),
        plannedOutflows: 6_772,
        today: 17,
        totalDays: 31
    )
    ScrollView {
        HomeHeroCard(
            metrics: .init(
                totalIncome: 8032,
                totalExpenses: 6772,
                totalSavings: 0,
                available: 8032,
                endingBalance: 1260,
                remaining: 1260,
                rollover: 0
            ),
            fallbackPlannedBalance: 632,
            trajectory: gainTrajectory,
            onTapCalculation: {}
        )
        .padding(DesignTokens.Spacing.lg)
    }
    .background(Color.appBackground)
    .environment(UserSettingsStore())
}
