import SwiftUI

/// Deterministic root for `LoginFlowTests`: renders the returning-user login screen
/// directly. The real startup routes through keychain and session state, so on the
/// shared test simulator these smoke tests inherited whatever a previous run left
/// behind — a stored session lands on session validation, a virgin install on the
/// onboarding welcome, and `LoginView` on neither.
///
/// For `SignupPinUITests`, a sign-up stopped on its PIN page: the real one needs a server.
struct LoginFlowUITestHarness: View {
    let scenario: UITestLaunchScenario
    @State private var appState = AppState()
    @State private var hasSignupDraft = false

    var body: some View {
        Group {
            if scenario == .loginScreen {
                LoginView()
            } else if hasSignupDraft {
                OnboardingFlow(pendingUser: appState.pendingOnboardingUser)
                    .id(appState.onboardingSessionID)
            } else {
                Color.clear.onAppear(perform: saveSignupDraft)
            }
        }
        .environment(appState)
    }

    private func saveSignupDraft() {
        // `OnboardingState()` reads the draft an earlier run left on the simulator.
        OnboardingState.clearPersistedData()
        let draft = OnboardingState()
        draft.monthlyIncome = 5_000
        draft.currentStep = .budgetPreview
        draft.saveToStorage()
        appState.pendingOnboardingUser = .email(
            UserInfo(id: "signup-pin-ui-test", email: "camille@local.test", firstName: "Camille")
        )
        hasSignupDraft = true
    }
}
