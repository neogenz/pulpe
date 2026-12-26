import SwiftUI

extension SavingsGoalStatus {
    /// En cours, then En pause, then Atteints.
    static let listOrder: [SavingsGoalStatus] = [.active, .paused, .completed]

    var sectionTitle: String {
        switch self {
        case .active: AppLocale.string("En cours")
        case .paused: AppLocale.string("En pause")
        case .completed: AppLocale.string("Atteints")
        }
    }
}

/// One fact under a goal's name: a grey chip with its context, or a plain line.
struct SavingsGoalRowFact: Equatable {
    let chip: String?
    let text: String?
    /// « Juin 2027 », for a goal in progress with a deadline.
    private(set) var deadline: String?
    /// « 2 mois à planifier », when months still ahead have no prévision.
    private(set) var toPlan: String?

    init(goal: SavingsGoal, progress: SavingsGoalProgress?) {
        let deadline = goal.targetDateValue.map {
            Calendar.current.dateComponents([.month, .year], from: $0)
        }
        if goal.status == .paused {
            (chip, text) = (AppLocale.string("En pause"), nil)
        } else if goal.status == .completed {
            (chip, text) = (AppLocale.string("Atteint"), nil)
        } else if progress?.suggestCompletion == true {
            (chip, text) = (AppLocale.string("Cible atteinte"), AppLocale.string("à confirmer"))
        } else if progress?.isOverdue == true {
            let month = deadline.map { Formatters.monthNameInText(for: $0.month ?? 1) }
            (chip, text) = (AppLocale.string("Échéance passée"), month)
        } else {
            let date = deadline.map {
                GoalHeroPresentation.monthYear(month: $0.month ?? 1, year: $0.year ?? 0, capitalized: true)
            }
            let open = progress?.months.count(where: \.isLeftToPlan) ?? 0
            let toPlan = open > 0 ? AppLocale.string("\(open) mois à planifier") : nil
            (chip, text) = (nil, nil)
            self.deadline = date
            self.toPlan = toPlan
        }
    }
}

/// A goal in progress (V2 `.pot`): name, its deadline or what is left to plan, then the amount
/// saved over its target, on a wash that rises to how far the goal has come.
struct SavingsGoalTile: View {
    let goal: SavingsGoal
    let progress: SavingsGoalProgress?
    let currency: SupportedCurrency
    /// Beside the projection, the goal shown is outlined.
    var isSelected = false

    private typealias Tokens = DesignTokens.GoalTile

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.surface, style: .continuous)
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.dividerGap) {
            Text(goal.name)
                .font(PulpeTypography.rowTitle)
                .foregroundStyle(Color.textPrimary)
                .lineLimit(2)
            factLine
            Spacer(minLength: DesignTokens.Spacing.sm)
            if let progress {
                Text(verbatim: progress.confirmed.asAmount(for: currency))
                    .font(PulpeTypography.tileAmount)
                    .tracking(Tokens.amountTracking)
                    .foregroundStyle(Color.textPrimary)
                    .lineLimit(1)
                    .minimumScaleFactor(DesignTokens.TextScale.floor)
                    .sensitiveAmount()
            }
            if let target = goal.targetAmount {
                Text("sur \(target.asAmount(for: currency))")
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .lineLimit(1)
                    .minimumScaleFactor(DesignTokens.TextScale.floor)
                    .sensitiveAmount()
            }
        }
        .monospacedDigit()
        .padding(Tokens.padding)
        .frame(maxWidth: .infinity, minHeight: Tokens.minHeight, alignment: .topLeading)
        .background {
            ZStack {
                Color.surface
                GoalTileFill(fraction: progress?.confirmedFraction ?? 0)
                    .fill(Color.accentWash)
            }
            .clipShape(shape)
            .pulpeCardBorder(cornerRadius: DesignTokens.CornerRadius.surface)
            .pulpeSurfaceShadow()
        }
        .overlay {
            if isSelected {
                shape.strokeBorder(Color.accentInk, lineWidth: DesignTokens.HandMarks.lineWidth)
            }
        }
        .contentShape(shape)
    }

    @ViewBuilder
    private var factLine: some View {
        let fact = SavingsGoalRowFact(goal: goal, progress: progress)
        Group {
            if let chip = fact.chip {
                // Stacked: a half-width tile cuts « Échéance passée » when the month sits beside it.
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                    FactChip(label: chip)
                    // « à confirmer », or the month a late goal was due.
                    if let text = fact.text {
                        Text(text)
                            .font(PulpeTypography.captionRegular)
                            .foregroundStyle(Color.textSecondary)
                            .lineLimit(1)
                    }
                }
            } else if let toPlan = fact.toPlan {
                GoalToPlanLine(text: toPlan)
            } else if let deadline = fact.deadline {
                Text(deadline)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
                    .lineLimit(1)
            }
        }
    }
}

/// « 18 mois à planifier ». Two lines when needed: the narrow column beside a goal (the open
/// iPhone Duo) cut it to « 18 mois à pla… ».
struct GoalToPlanLine: View {
    let text: String

    var body: some View {
        HStack(spacing: DesignTokens.Spacing.xxs) {
            Text(text)
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
            Image(systemName: "chevron.right")
                .font(PulpeTypography.metricMini)
                .accessibilityHidden(true)
        }
        .font(PulpeTypography.captionSemibold)
        .foregroundStyle(Color.pulpePrimary)
    }
}

/// The wash of a goal tile: from the bottom up to `fraction` of the height, its top edge a soft
/// wave, as water settling in a jar.
struct GoalTileFill: Shape {
    let fraction: Double

    func path(in rect: CGRect) -> Path {
        let level = min(max(fraction, 0), 1)
        guard level > 0 else { return Path() }
        let top = rect.maxY - rect.height * level
        let wave = DesignTokens.GoalTile.waveHeight
        let unit = CGAffineTransform(translationX: rect.minX, y: top - wave)
            .scaledBy(x: rect.width / Self.waveWidth, y: wave / Self.waveBox)
        var crest = Path()
        crest.move(to: CGPoint(x: 0, y: 7))
        crest.addLine(to: CGPoint(x: 0, y: 3.5))
        crest.addCurve(to: CGPoint(x: 86, y: 3.5), control1: CGPoint(x: 29, y: 0), control2: CGPoint(x: 57, y: 0))
        crest.addCurve(to: CGPoint(x: 172, y: 3.5), control1: CGPoint(x: 115, y: 7), control2: CGPoint(x: 143, y: 7))
        crest.addLine(to: CGPoint(x: 172, y: 7))
        crest.closeSubpath()
        var path = crest.applying(unit)
        path.addRect(CGRect(x: rect.minX, y: top, width: rect.width, height: rect.maxY - top))
        return path
    }

    /// The validated wave is drawn in a 172 by 7 box.
    private static let waveWidth: CGFloat = 172
    private static let waveBox: CGFloat = 7
}

/// The tile that creates a goal, closing the grid of goals in progress (V2 `.p-new`).
struct NewGoalTile: View {
    let action: () -> Void

    private typealias Tokens = DesignTokens.GoalTile

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.surface, style: .continuous)
        Button(action: action) {
            VStack(spacing: DesignTokens.Spacing.md) {
                Image(systemName: "plus")
                    .font(PulpeTypography.actionIcon)
                    .foregroundStyle(Color.accentInk)
                    .frame(width: Tokens.newGoalDisc, height: Tokens.newGoalDisc)
                    .background(Color.accentWash, in: Circle())
                    .accessibilityHidden(true)
                Text("Nouvel objectif")
                    .font(PulpeTypography.rowTitle)
                    .foregroundStyle(Color.pulpePrimary)
                    .multilineTextAlignment(.center)
            }
            .padding(Tokens.padding)
            .frame(maxWidth: .infinity, minHeight: Tokens.minHeight)
            .overlay { shape.strokeBorder(Color.outline, lineWidth: Tokens.newGoalLineWidth) }
            .contentShape(shape)
        }
        .plainPressedButtonStyle()
        .contentShape(shape)
    }
}

/// A paused or reached goal (V2 `Objectifs`, « Atteints »): name over its state, then the amount.
struct SavingsGoalRow: View {
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    let goal: SavingsGoal
    let progress: SavingsGoalProgress?
    let currency: SupportedCurrency
    /// Beside the projection the row only picks the goal: no chevron promising a push.
    var isBesideDetail = false

    var body: some View {
        let fact = SavingsGoalRowFact(goal: goal, progress: progress)
        let layout = dynamicTypeSize.rowLayout()
        HStack(spacing: DesignTokens.Spacing.md) {
            layout {
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                    Text(goal.name)
                        .font(PulpeTypography.rowTitle)
                        .foregroundStyle(Color.textPrimary)
                    if let chip = fact.chip { FactChip(label: chip) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if let progress {
                    Text(progress.confirmed.asAmount(for: currency))
                        .font(PulpeTypography.rowAmount)
                        .foregroundStyle(Color.textPrimary)
                        .monospacedDigit()
                        .lineLimit(1)
                        .minimumScaleFactor(DesignTokens.TextScale.floor)
                        .layoutPriority(1)
                        .sensitiveAmount()
                }
            }
            if !isBesideDetail {
                RowChevron()
            }
        }
        .padding(.vertical, DesignTokens.Spacing.md)
        .frame(maxWidth: .infinity, minHeight: DesignTokens.ListRow.minHeight, alignment: .leading)
        .contentShape(Rectangle())
    }
}
