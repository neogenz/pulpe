import SwiftUI

enum GoalPlanMonthAvailability: Equatable {
    case linkedForecast
    case repairableForecast
    case noLinkedForecast
    case missingBudget

    /// `canRepair` carries the half a month cannot know: repair is a
    /// plan-level offer, gated on an ACTIVE goal with a required amount above
    /// zero (`SavingsGoalDetailViewModel.canRepairPlan`). A goal whose initial
    /// amount already covers its target floors `required` at 0 while its empty
    /// future months stay provisionable — without this term the row would
    /// promise « Épargne à ajouter » with no recap to act on. Surfaces that do
    /// not offer the repair (intro, simulator) keep the default and fall back
    /// to the honest « Aucune épargne prévue ».
    init(month: SavingsGoalPlanMonth, canRepair: Bool = false) {
        if !month.lines.isEmpty {
            self = .linkedForecast
        } else if canRepair, month.isRepairable {
            self = .repairableForecast
        } else if month.hasBudget {
            self = .noLinkedForecast
        } else {
            self = .missingBudget
        }
    }

    var label: String {
        switch self {
        case .linkedForecast:
            ""
        case .repairableForecast:
            AppLocale.string("Épargne à ajouter")
        case .noLinkedForecast:
            AppLocale.string("Aucune épargne prévue")
        case .missingBudget:
            AppLocale.string("Pas de budget")
        }
    }

    var icon: String? {
        switch self {
        case .linkedForecast:
            nil
        case .repairableForecast:
            "link"
        case .noLinkedForecast:
            "minus.circle"
        case .missingBudget:
            "calendar.badge.exclamationmark"
        }
    }
}

/// One month row of « Ton plan » (PUL-12+, pilier B). Cloned from
/// `SpreadOccurrenceRow`: same grammar as the lissage timeline so there is zero new
/// language to learn (`docs/SAVINGS.md` §10.1).
///
/// `amount` / `cumulative` are injected so the same row serves read mode
/// (`plannedAmount` / `plannedCumulative`) and the simulator (`simulatedAmount` /
/// `simulatedCumulative`). Locked rows are dimmed + non-interactive; the current
/// period accents its title (savings green) — a chip would read as a
/// button on a passive marker; a month without a linked forecast states why. The
/// cumulative (`→` prefix) shows in the simulator only (`showsCumulative`): while
/// adjusting, the running total is the feedback; in read mode it already lives in
/// the hero (« Déjà prévu »), a per-row echo is triple-encoding. The cumulative
/// rides the metadata line rather than a second right-hand column, so a locked
/// month and an editable one keep the same shape in the simulator's single card.
/// Savings green + neutrals only (RG-002).
struct GoalPlanMonthRow: View {
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    let month: SavingsGoalPlanMonth
    let amount: Decimal
    let cumulative: Decimal
    let currency: SupportedCurrency
    var isAdjusted: Bool = false
    var showsCumulative: Bool = false
    /// Le simulateur est un éditeur : le montant y est l'objet de l'écran et
    /// porte l'`amountCard`. En lecture la rangée n'est qu'une ligne de ledger
    /// parmi trois cartes voisines — le même poids qu'elles, sinon le chiffre le
    /// plus répétitif de l'écran en devient le plus gros.
    var emphasizesAmount: Bool = false
    var canRepair: Bool = false
    var onOpenBudget: (() -> Void)?

    private var isCurrentPeriod: Bool { month.state == .current }
    private var availability: GoalPlanMonthAvailability {
        GoalPlanMonthAvailability(month: month, canRepair: canRepair)
    }
    private var hasLinkedForecast: Bool { availability == .linkedForecast }
    private var isBlockedByRealization: Bool {
        month.planWithdrawalConsumedAmount.rounded(2) > 0
    }
    private var isEffectivelyLocked: Bool { month.isLocked || isBlockedByRealization }

    /// Computed, not stored: a `static let` resolves once per process and would
    /// keep serving the language the app was launched in.
    nonisolated static var realizedWithdrawalLockReason: String {
        AppLocale.string("Ce retrait est déjà réalisé en partie ou en totalité. Modifie-le depuis le budget.")
    }

    private var allChecked: Bool {
        !month.lines.isEmpty && month.lines.allSatisfy(\.isChecked)
    }

    /// Pointing/lock status in the metadata line. A reserved icon slot left a ghost
    /// column across the whole plan when no month carried a check or a lock (the
    /// common case for a goal that just started).
    private var stateText: (label: String, color: Color)? {
        if allChecked { return (AppLocale.string("Pointé"), .financialSavings) }
        if isEffectivelyLocked { return (AppLocale.string("Verrouillé"), .textTertiary) }
        return nil
    }

    /// PUL-329 v2 — ce que le mois ANNONCE sortir. Somme brute, affichage seul :
    /// la part déjà réalisée vit dans le stock confirmé et le reliquat est ce que
    /// la projection retranche — la sous-ligne, elle, dit seulement « ce mois
    /// prévoit de sortir 500 ». Rien à éditer : le simulateur n'ajuste que les
    /// contributions, un montant négatif n'a jamais à être saisi.
    ///
    /// `nonisolated` : pure sur deux valeurs, sans quoi elle hériterait du
    /// `@MainActor` de `View` et piégerait tout appelant hors du main thread.
    nonisolated static func plannedWithdrawalText(
        for month: SavingsGoalPlanMonth,
        currency: SupportedCurrency
    ) -> String? {
        guard month.plannedWithdrawalAmount > 0 else { return nil }
        return AppLocale.string(
            "Retrait prévu · \((-month.plannedWithdrawalAmount).asCurrency(currency))"
        )
    }

    private var announcedWithdrawal: String? {
        Self.plannedWithdrawalText(for: month, currency: currency)
    }

    var body: some View {
        let layout = dynamicTypeSize.rowLayout()
        let details = dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: DesignTokens.Spacing.xxs))
            : AnyLayout(HStackLayout(spacing: DesignTokens.Spacing.sm))
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            layout {
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                    // `labelLarge` est déjà semibold : le mois courant se marque
                    // à la couleur, pas à une graisse qui n'aurait rien à ajouter.
                    Text(monthLabel)
                        .font(PulpeTypography.labelLarge)
                        .foregroundStyle(isCurrentPeriod ? Color.financialSavings : Color.textPrimary)

                    details {
                        if let availabilityIcon = availability.icon {
                            Label(availability.label, systemImage: availabilityIcon)
                                .font(PulpeTypography.labelMedium)
                                .foregroundStyle(Color.textSecondary)
                        }

                        if let state = stateText {
                            Text(state.label)
                                .font(PulpeTypography.labelMedium)
                                .foregroundStyle(state.color)
                        }

                        if showsCumulative {
                            Text("→ \(cumulative.asCurrency(currency))")
                                .font(PulpeTypography.labelMedium)
                                .monospacedDigit()
                                .foregroundStyle(Color.textTertiary)
                                .sensitiveAmount()
                        }
                    }

                    if let announcedWithdrawal {
                        Text(announcedWithdrawal)
                            .font(PulpeTypography.labelMedium)
                            .foregroundStyle(Color.textSecondary)
                            .sensitiveAmount()
                    }

                    if isBlockedByRealization {
                        Text(Self.realizedWithdrawalLockReason)
                            .font(PulpeTypography.labelMedium)
                            .foregroundStyle(Color.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)

                amountView
            }
            .opacity(isEffectivelyLocked ? DesignTokens.Opacity.lockedDim : 1)
            .accessibilityElement(children: .combine)
            .accessibilityLabel(accessibilityLabel)
            .accessibilityIdentifier("savingsGoalPlanMonthRow-\(month.year)-\(month.month)")

            if isBlockedByRealization, let onOpenBudget {
                Button("Ouvrir le budget", action: onOpenBudget)
                    .frame(
                        maxWidth: .infinity,
                        minHeight: DesignTokens.TapTarget.minimum,
                        alignment: .trailing
                    )
                    .textLinkButtonStyle()
                    .accessibilityHint("Ouvre le budget de ce retrait")
            }
        }
        // Rythme sémantique des rangées de liste — sans le minHeight de
        // `ListRow` : il dérive des rangées à icône 40pt et centrerait ces
        // rangées texte-seul dans une bande trop haute.
        .padding(.vertical, DesignTokens.ListRow.verticalPadding)
    }

    @ViewBuilder
    private var amountView: some View {
        if hasLinkedForecast {
            Text(amount.asCurrency(currency))
                .font(emphasizesAmount ? PulpeTypography.amountCard : PulpeTypography.amountMedium)
                .monospacedDigit()
                .foregroundStyle(isAdjusted ? Color.pulpePrimary : Color.textPrimary)
                .lineLimit(1)
                .minimumScaleFactor(DesignTokens.TextScale.floor)
                .layoutPriority(1)
                .sensitiveAmount()
        }
    }

    private var monthLabel: String {
        "\(Formatters.monthName(for: month.month)) \(month.year)"
    }

    private var accessibilityLabel: String {
        var parts = [monthLabel]
        if hasLinkedForecast {
            parts.append(amount.asCurrency(currency))
        } else {
            parts.append(availability.label)
        }
        if let announcedWithdrawal {
            parts.append(announcedWithdrawal)
        }
        if showsCumulative {
            parts.append(AppLocale.string("cumulé \(cumulative.asCurrency(currency))"))
        }
        if isCurrentPeriod { parts.append(AppLocale.string("ce mois")) }
        if allChecked { parts.append(AppLocale.string("pointé")) }
        if isBlockedByRealization { parts.append(Self.realizedWithdrawalLockReason) }
        if isEffectivelyLocked { parts.append(AppLocale.string("verrouillé")) }
        return parts.joined(separator: ", ")
    }
}
