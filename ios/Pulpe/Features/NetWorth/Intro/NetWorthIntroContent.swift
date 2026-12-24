import Foundation

/// The three pages of the explainer, in order.
enum NetWorthIntroStep: Int, CaseIterable {
    case overview, netWorth, update

    var next: NetWorthIntroStep? { Self(rawValue: rawValue + 1) }
}

/// Alias for the views the iOS redesign branch owns; to inline once it has merged.
typealias NetWorthIntroSource = StepGuideSource

/// What the primary button does.
enum NetWorthIntroAction: Equatable {
    case next, done, add

    /// « Suivant » until the last page; there, an empty net worth gets « Ajouter mon premier compte ».
    static func primaryAction(step: NetWorthIntroStep, isEmpty: Bool) -> NetWorthIntroAction {
        guard step.next == nil else { return .next }
        return isEmpty ? .add : .done
    }
}

/// How one opening of the explainer ended.
enum NetWorthIntroOutcome: StepGuideOutcome, Equatable {
    case completed(NetWorthIntroAction)
    case skipped(NetWorthIntroStep)

    static let viewedEvent = AnalyticsEvent.netWorthIntroViewed

    var event: AnalyticsEvent {
        switch self {
        case .completed: .netWorthIntroCompleted
        case .skipped: .netWorthIntroSkipped
        }
    }

    var details: [String: Any] {
        switch self {
        case .completed(let action): ["action": action == .add ? "add_asset" : "close"]
        case .skipped(let step): ["step": step.rawValue]
        }
    }
}

/// The example figures every platform tells the same story with. Totals are computed from the
/// lines, so the scene can never show numbers that contradict each other.
enum NetWorthIntroSample {
    struct Line: Identifiable {
        let name: String
        let systemImage: String
        let value: Decimal

        var id: String { systemImage }
    }

    static var assets: [Line] {
        [
            Line(name: AppLocale.string("Compte courant"), systemImage: "building.columns", value: 4000),
            Line(name: AppLocale.string("Compte épargne"), systemImage: "cylinder.split.1x2", value: 1000),
            Line(name: AppLocale.string("Voiture"), systemImage: "car", value: 5000)
        ]
    }

    static let debt: Decimal = 3000
    /// The budget line checked on the last page: the money leaves the checking account for the savings account.
    static let savingsLine: Decimal = 1000

    static var checking: Decimal { assets[0].value }
    static var savings: Decimal { assets[1].value }
    static var checkingAfter: Decimal { checking - savingsLine }
    static var savingsAfter: Decimal { savings + savingsLine }
    static var gross: Decimal { assets.reduce(0) { $0 + $1.value } }
    static var net: Decimal { gross - debt }
}
