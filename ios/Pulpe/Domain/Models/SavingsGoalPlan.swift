import Foundation

/// Temporal/structural state of one plan month (PUL-12+, `docs/SAVINGS.md`
/// §10.2). `gap` = no linked line that month (budget not generated / line
/// not tagged) — the row still exists so the cumulative stays continuous.
enum SavingsPlanMonthState: String, Decodable, Sendable, Equatable {
    case past
    case current
    case future
    case gap
}

/// One linked Épargne prévision inside a plan month.
///
/// `checkedAt` stays a `String` for the same reason `SavingsGoal.targetDate` /
/// `SavingsGoalProgress.targetDate` do: the simulator only needs to know whether
/// the line is pointé (`checkedAt != nil`), and decoding a datetime here would
/// drag the ISO8601 decoder into the widget-globbed `Domain/Models`.
struct SavingsGoalPlanLine: Decodable, Sendable, Equatable, Identifiable {
    let budgetLineId: String
    let amount: Decimal
    let checkedAt: String?
    let isManuallyAdjusted: Bool

    var id: String { budgetLineId }
    var isChecked: Bool { checkedAt != nil }
}

/// One month of a savings-goal plan timeline, server-computed and sent on
/// `GET /savings-goals/:id/progress` (`docs/SAVINGS.md` §10.2).
///
/// The Swift mirror of `SavingsPlanTimelineMonth` from
/// `shared/src/calculators/savings-goal-plan.ts` — same shape, so
/// `SavingsPlanCalculator` reads it directly (the client never rebuilds the
/// timeline; the server is authoritative). Kept Foundation-only because
/// `Domain/Models` is globbed into `PulpeWidget`.
struct SavingsGoalPlanMonth: Decodable, Sendable, Equatable, Identifiable {
    let month: Int
    let year: Int
    let state: SavingsPlanMonthState
    /// Non-editable: strictly-past cycle OR every linked line pointé.
    let isLocked: Bool
    /// False for rows retained before the effective contribution start.
    let isContributionEligible: Bool
    /// Whether the server found a materialized budget for this period.
    let hasBudget: Bool
    /// Missing linked forecast that the apply endpoint can create.
    let isProvisionable: Bool
    /// Σ `line.amount` of the linked Épargne prévisions this month.
    let plannedAmount: Decimal
    /// Checked-only realised envelope for this month.
    let confirmedAmount: Decimal
    /// Σ of this month's retraits (§11), always positive. A stock withdrawal:
    /// it digs into the cumulatives, never into `confirmedAmount`.
    ///
    /// On the FIRST month the server also folds in the retraits that fell
    /// before the plan window, which a max-horizon target can push out. The
    /// opening month therefore totals what has left the stock up to it — label
    /// it "retiré jusqu'ici", never "retiré ce mois-ci", if a view ever shows
    /// it row by row.
    let withdrawnAmount: Decimal
    /// Σ BRUTE des retraits ANNONCÉS de ce mois — ce que la prévision affiche,
    /// réalisée ou non. Pour l'écrire dans un calendrier ; jamais pour les cumuls,
    /// qui doubleraient la part déjà sortie.
    let plannedWithdrawalAmount: Decimal
    /// Part de ces mêmes prévisions qui reste à sortir. Zéro sur un mois passé et
    /// hors de la fenêtre de contribution. C'est CE montant que les cumuls
    /// retranchent, en plus des retraits réels.
    let remainingPlannedWithdrawalAmount: Decimal
    /// Sous-ensemble direct du reliquat, saisi dans le plan sans budget.
    let planOnlyWithdrawalAmount: Decimal
    /// Sous-ensemble lié au budget, mais piloté depuis le plan.
    let planLinkedWithdrawalAmount: Decimal
    /// Destination du retrait piloté par le plan, conservée lors d'une édition.
    let planWithdrawalDestination: SavingsGoalPlanApply.PlanWithdrawalAdjustment.Destination?
    /// Part de la Prévision Revenu liée déjà réalisée.
    let planWithdrawalConsumedAmount: Decimal
    let plannedCumulative: Decimal
    let confirmedCumulative: Decimal
    /// Solde attendu à la fin de ce mois si le plan se déroule tel quel : confirmé
    /// acquis, reliquat prévu ajouté, sorties réelles et annoncées retranchées.
    /// C'est ce que lit un aperçu « combien restera-t-il en mars ? » —
    /// `confirmedCumulative` ne connaît que le passé pointé. `nil` sur un payload
    /// servi avant que le serveur ne l'expose.
    let projectedCumulative: Decimal?
    let lines: [SavingsGoalPlanLine]

    init(
        month: Int,
        year: Int,
        state: SavingsPlanMonthState,
        isLocked: Bool,
        isContributionEligible: Bool = true,
        hasBudget: Bool = false,
        isProvisionable: Bool = false,
        plannedAmount: Decimal,
        confirmedAmount: Decimal,
        withdrawnAmount: Decimal = 0,
        plannedWithdrawalAmount: Decimal = 0,
        remainingPlannedWithdrawalAmount: Decimal = 0,
        planOnlyWithdrawalAmount: Decimal = 0,
        planLinkedWithdrawalAmount: Decimal = 0,
        planWithdrawalDestination: SavingsGoalPlanApply.PlanWithdrawalAdjustment.Destination? = nil,
        planWithdrawalConsumedAmount: Decimal = 0,
        plannedCumulative: Decimal,
        confirmedCumulative: Decimal,
        projectedCumulative: Decimal? = nil,
        lines: [SavingsGoalPlanLine]
    ) {
        self.month = month
        self.year = year
        self.state = state
        self.isLocked = isLocked
        self.isContributionEligible = isContributionEligible
        self.hasBudget = hasBudget
        self.isProvisionable = isProvisionable
        self.plannedAmount = plannedAmount
        self.confirmedAmount = confirmedAmount
        self.withdrawnAmount = withdrawnAmount
        self.plannedWithdrawalAmount = plannedWithdrawalAmount
        self.remainingPlannedWithdrawalAmount = remainingPlannedWithdrawalAmount
        self.planOnlyWithdrawalAmount = planOnlyWithdrawalAmount
        self.planLinkedWithdrawalAmount = planLinkedWithdrawalAmount
        self.planWithdrawalDestination = planWithdrawalDestination
        self.planWithdrawalConsumedAmount = planWithdrawalConsumedAmount
        self.plannedCumulative = plannedCumulative
        self.confirmedCumulative = confirmedCumulative
        self.projectedCumulative = projectedCumulative
        self.lines = lines
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        month = try container.decode(Int.self, forKey: .month)
        year = try container.decode(Int.self, forKey: .year)
        state = try container.decode(SavingsPlanMonthState.self, forKey: .state)
        isLocked = try container.decode(Bool.self, forKey: .isLocked)
        isContributionEligible = try container.decodeIfPresent(
            Bool.self,
            forKey: .isContributionEligible
        ) ?? true
        hasBudget = try container.decodeIfPresent(Bool.self, forKey: .hasBudget) ?? false
        isProvisionable = try container.decodeIfPresent(Bool.self, forKey: .isProvisionable) ?? false
        plannedAmount = try container.decode(Decimal.self, forKey: .plannedAmount)
        confirmedAmount = try container.decode(Decimal.self, forKey: .confirmedAmount)
        withdrawnAmount = try container.decodeIfPresent(
            Decimal.self,
            forKey: .withdrawnAmount
        ) ?? 0
        plannedWithdrawalAmount = try container.decodeIfPresent(
            Decimal.self,
            forKey: .plannedWithdrawalAmount
        ) ?? 0
        remainingPlannedWithdrawalAmount = try container.decodeIfPresent(
            Decimal.self,
            forKey: .remainingPlannedWithdrawalAmount
        ) ?? 0
        planOnlyWithdrawalAmount = try container.decodeIfPresent(
            Decimal.self,
            forKey: .planOnlyWithdrawalAmount
        ) ?? 0
        planLinkedWithdrawalAmount = try container.decodeIfPresent(
            Decimal.self,
            forKey: .planLinkedWithdrawalAmount
        ) ?? 0
        planWithdrawalDestination = try container.decodeIfPresent(
            SavingsGoalPlanApply.PlanWithdrawalAdjustment.Destination.self,
            forKey: .planWithdrawalDestination
        )
        planWithdrawalConsumedAmount = try container.decodeIfPresent(
            Decimal.self,
            forKey: .planWithdrawalConsumedAmount
        ) ?? 0
        plannedCumulative = try container.decode(Decimal.self, forKey: .plannedCumulative)
        confirmedCumulative = try container.decode(Decimal.self, forKey: .confirmedCumulative)
        projectedCumulative = try container.decodeIfPresent(
            Decimal.self,
            forKey: .projectedCumulative
        )
        lines = try container.decode([SavingsGoalPlanLine].self, forKey: .lines)
    }

    private enum CodingKeys: String, CodingKey {
        case month, year, state, isLocked, isContributionEligible, hasBudget, isProvisionable
        case plannedAmount, confirmedAmount, withdrawnAmount
        case plannedWithdrawalAmount, remainingPlannedWithdrawalAmount, planOnlyWithdrawalAmount
        case planLinkedWithdrawalAmount
        case planWithdrawalDestination, planWithdrawalConsumedAmount
        case plannedCumulative, confirmedCumulative, projectedCumulative, lines
    }

    /// Stable period key (`year * 12 + month`) — also the `ForEach` identity.
    var id: Int { year * 12 + month }

    var period: BudgetPeriod { BudgetPeriod(month: month, year: year) }

    /// Whether the MONTH itself can take a recovered forecast — mirrors the
    /// month-level half of the web timeline's row predicate (2 terms, not 5).
    /// The producer (`buildSavingsGoalTimeline`, in the shared calculators,
    /// mirrored here) sets `isProvisionable` only when lines are empty, the
    /// month isn't locked, AND it's contribution-eligible — re-testing those
    /// here would duplicate a guarantee the server already gives every client.
    /// `hasBudget` is NOT implied (`isProvisionable`'s `||` lets
    /// `canProvisionMissingPeriods` substitute for it), so it stays explicit. Neither is a
    /// withdrawal already taken that month: the simulation refuses to change it, for the whole plan.
    /// Nor one still planned: the simulation replaces it with the amount created, which the repair does not write.
    ///
    /// Whether the PLAN offers the repair at all is a separate question this
    /// month cannot answer (`SavingsGoalDetailViewModel.canRepairPlan`), so any
    /// surface that shows the user an actionable repair must test both.
    var isRepairable: Bool {
        hasBudget && isProvisionable && !SavingsPlanCalculator.isPlanWithdrawalFrozenMonth(self)
            && SavingsPlanCalculator.managedPlanWithdrawalAmount(self) == 0
    }

    /// The server calls `gap` any month without a prévision but the current one, even past or outside the plan.
    var isLeftToPlan: Bool {
        lines.isEmpty && !isLocked && isContributionEligible
    }
}

// MARK: - Apply DTO (write path — POST /savings-goals/:id/plan)

/// Line-scoped plan apply payload (`docs/SAVINGS.md` §10.4). 1:1 the strict
/// Zod `savingsGoalPlanApplySchema`; Swift's synthesised `Encodable` omits nil so
/// nothing extra leaks. `monthAdjustments` patch materialised `budget_line`s;
/// `missingMonthAdjustments` create a linked forecast in an absent or materialised
/// budget period.
struct SavingsGoalPlanApply: Encodable, Sendable {
    let monthAdjustments: [MonthAdjustment]
    let missingMonthAdjustments: [MissingMonthAdjustment]
    let planWithdrawalAdjustments: [PlanWithdrawalAdjustment]

    init(
        monthAdjustments: [MonthAdjustment],
        missingMonthAdjustments: [MissingMonthAdjustment],
        planWithdrawalAdjustments: [PlanWithdrawalAdjustment] = []
    ) {
        self.monthAdjustments = monthAdjustments
        self.missingMonthAdjustments = missingMonthAdjustments
        self.planWithdrawalAdjustments = planWithdrawalAdjustments
    }

    struct MonthAdjustment: Encodable, Sendable {
        let budgetLineId: String
        let amount: Decimal
    }

    struct MissingMonthAdjustment: Encodable, Sendable {
        let month: Int
        let year: Int
        let amount: Decimal
    }

    struct PlanWithdrawalAdjustment: Encodable, Sendable {
        enum Destination: String, Codable, Sendable, Equatable, Hashable {
            case goalOnly = "goal_only"
            case linkedIncome = "linked_income"
        }

        let month: Int
        let year: Int
        let amount: Decimal
        let destination: Destination
    }
}

/// Response of the apply endpoint — the decrypted lines the server rewrote.
struct SavingsGoalPlanApplyResult: Decodable, Sendable {
    let updatedLines: [BudgetLine]
}
