@testable import Pulpe
import Testing

/// CA9: the buttons under the rows of the comparison.
struct ReconcileSuggestionsActionsTests {
    typealias Actions = ReconcileCompareStepView.SuggestionsActions

    @Test("before any check the dismiss button stands alone, at any gap")
    func beforeAnyCheck() {
        #expect(Actions.of(hasTouched: false, gap: -60) == .dismissOnly)
        #expect(Actions.of(hasTouched: false, gap: 0) == .dismissOnly)
    }

    @Test("once a row was checked and a gap remains, « Continuer » leads and the dismiss stays as a text button")
    func checkedWithGap() {
        #expect(Actions.of(hasTouched: true, gap: -60) == .continueAndDismiss)
        #expect(Actions.of(hasTouched: true, gap: 25) == .continueAndDismiss)
    }

    @Test("once a row was checked and the gap is zero, only « C'est bon, pareil des deux côtés » is left")
    func checkedAtZeroGap() {
        #expect(Actions.of(hasTouched: true, gap: 0) == .sameBothSides)
    }
}
