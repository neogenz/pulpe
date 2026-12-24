import Foundation

/// The three scenes of the « Comparer avec mes comptes » guide, in order: totals that agree, a gap
/// closed by pointing an expense, a card purchase added under « Je dois ».
enum ReconcileGuideStep: Int, CaseIterable {
    case same, gap, card

    var next: ReconcileGuideStep? { Self(rawValue: rawValue + 1) }
}

/// Alias for the views the iOS redesign branch owns; to inline once it has merged.
typealias ReconcileGuideSource = StepGuideSource

/// How one opening of the guide ended.
enum ReconcileGuideOutcome: StepGuideOutcome {
    /// « Comparer maintenant », the last scene's button.
    case completed
    /// Any other exit: « Passer », a swipe down, the sheet going away.
    case skipped

    static let viewedEvent = AnalyticsEvent.accountReconciliationGuideViewed

    var event: AnalyticsEvent {
        switch self {
        case .completed: .accountReconciliationGuideCompleted
        case .skipped: .accountReconciliationGuideSkipped
        }
    }
}

/// The example every platform tells the same story with: the total goes 1'000, then 900, then 800.
/// The figures after each step are computed, so the scenes can never show numbers that contradict each other.
enum ReconcileGuideSample {
    static let start: Decimal = 1000
    static let essence: Decimal = 100
    static let restaurant: Decimal = 100

    static var afterEssence: Decimal { start - essence }
    static var afterRestaurant: Decimal { afterEssence - restaurant }
}

/// The two totals a scene draws, from whether its animation has reached its end. Reduce Motion is always at the end.
struct ReconcileGuideFigures: Equatable {
    let bank: Decimal
    let pulpe: Decimal

    var isEqual: Bool { bank == pulpe }

    init(step: ReconcileGuideStep, isSettled: Bool) {
        typealias Sample = ReconcileGuideSample
        switch step {
        case .same:
            (bank, pulpe) = (Sample.start, Sample.start)
        case .gap:
            (bank, pulpe) = (Sample.afterEssence, isSettled ? Sample.afterEssence : Sample.start)
        case .card:
            (bank, pulpe) = (isSettled ? Sample.afterRestaurant : Sample.afterEssence, Sample.afterRestaurant)
        }
    }
}

/// Texts of the guide, as catalog keys. Pointing is the budget's word: never « cocher ».
enum ReconcileGuideCopy {
    static func title(_ step: ReconcileGuideStep) -> String {
        switch step {
        case .same: "Pulpe et ta banque doivent dire pareil"
        case .gap: "Un écart ? Pulpe te montre d'où il vient"
        case .card: "Carte de crédit : le débit arrive plus tard"
        }
    }

    static func message(_ step: ReconcileGuideStep) -> String {
        switch step {
        case .same:
            "Tout ce que tu pointes dans Pulpe est déjà passé sur ton compte. Les deux totaux sont donc égaux."
        case .gap:
            "Souvent, c'est une dépense pas encore pointée. Tu la pointes ici, c'est réglé."
        case .card:
            """
            Tu as pointé un achat payé par carte, mais il n'est pas encore sorti de ton compte en banque. \
            Ajoute ta carte en Je dois avec ce montant.
            """
        }
    }

    /// What VoiceOver reads for the drawing, which is hidden otherwise.
    static func caption(_ step: ReconcileGuideStep, currency: SupportedCurrency) -> String {
        typealias Sample = ReconcileGuideSample
        func amount(_ value: Decimal) -> String { value.asAmount(for: currency) }
        return switch step {
        case .same:
            AppLocale.string("""
                Exemple : ta banque affiche \(amount(Sample.start)), Pulpe a \(amount(Sample.start)) de pointé. \
                Pareil des deux côtés.
                """)
        case .gap:
            AppLocale.string("""
                Exemple : ta banque affiche \(amount(Sample.afterEssence)), Pulpe \(amount(Sample.start)). \
                Tu pointes l'essence de \(amount(Sample.essence)) : \(amount(Sample.afterEssence)) des deux côtés.
                """)
        case .card:
            AppLocale.string("""
                Exemple : tu as pointé le restaurant de \(amount(Sample.restaurant)) payé par carte. Côté banque, \
                il n'est pas encore sorti du compte : Pulpe affiche \(amount(Sample.afterRestaurant)), \
                ta banque \(amount(Sample.afterEssence)). Tu ajoutes ta carte de crédit en Je dois, \
                \(amount(Sample.restaurant)) : \(amount(Sample.afterRestaurant)) des deux côtés.
                """)
        }
    }
}
