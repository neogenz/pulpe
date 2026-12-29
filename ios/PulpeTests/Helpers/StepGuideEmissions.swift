@testable import Pulpe

/// Runs one opening of a guide, ending with `outcomes` in order (the last ones model the view's
/// disappearance reporting after a button), and returns what was emitted and which outcomes counted.
@MainActor
func stepGuideEmissions<Outcome: StepGuideOutcome>(
    source: StepGuideSource,
    outcomes: [Outcome]
) -> (sent: [(event: AnalyticsEvent, properties: [String: Any])], counted: [Bool]) {
    var sent: [(event: AnalyticsEvent, properties: [String: Any])] = []
    var session = StepGuideSession<Outcome>(source: source, send: { sent.append(($0, $1)) })
    session.open()
    let counted = outcomes.map { session.finish($0) }
    return (sent, counted)
}
