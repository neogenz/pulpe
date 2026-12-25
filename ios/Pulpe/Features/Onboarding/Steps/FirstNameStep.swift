import SwiftUI

struct FirstNameStep: View {
    private enum FormField: Hashable {
        case firstName
    }

    @Bindable var state: OnboardingState
    @FocusState private var focusedField: FormField?
    @State private var nameWidth: CGFloat = 0
    @State private var noteWidth: CGFloat = 0
    @State private var rowWidth: CGFloat = 0

    /// « enchanté » answers a typed name, beside it; a name too long to leave it room keeps the row.
    private var showsNote: Bool {
        state.isFirstNameValid && nameWidth + DesignTokens.HandMarks.noteLeadingGap + noteWidth <= rowWidth
    }

    var body: some View {
        OnboardingStepView(
            step: .firstName,
            state: state,
            canProceed: state.isFirstNameValid,
            subtitle: AppLocale.string("Je l'utilise pour te saluer, rien d'autre."),
            onNext: { Task { await persistIfAuthenticatedThenAdvance() } },
            content: {
                nameField
                    .task {
                        focusedField = .firstName
                    }
            }
        )
        .trackScreen("Onboarding_FirstName")
    }

    /// The name is written large, without a frame (V2 « Onboarding · Prénom »): the green caret
    /// says where to type, the note answers once a name is there.
    private var nameField: some View {
        TextField(
            "",
            text: $state.firstName,
            prompt: Text("Ton prénom").foregroundStyle(Color.textTertiary)
        )
        .font(PulpeTypography.monthHeroUnits)
        .tracking(DesignTokens.HeroAmount.unitsTracking)
        .minimumScaleFactor(DesignTokens.TextScale.floor)
        .foregroundStyle(Color.textPrimary)
        .tint(Color.pulpePrimary)
        .textContentType(.givenName)
        .textInputAutocapitalization(.words)
        .autocorrectionDisabled()
        .focused($focusedField, equals: .firstName)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { rowWidth = $0 }
        .background(alignment: .topLeading) {
            Text(verbatim: state.firstName)
                .font(PulpeTypography.monthHeroUnits)
                .tracking(DesignTokens.HeroAmount.unitsTracking)
                .lineLimit(1)
                .fixedSize()
                .hidden()
                .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { nameWidth = $0 }
                .overlay(alignment: .topTrailing) {
                    HandNote(text: AppLocale.string("enchanté"), showsArrow: true, arrowLeads: true)
                        .fixedSize()
                        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { noteWidth = $0 }
                        .alignmentGuide(.trailing) { $0[.leading] - DesignTokens.HandMarks.noteLeadingGap }
                        .alignmentGuide(.top) { $0[.top] + DesignTokens.Spacing.sm }
                        .opacity(showsNote ? 1 : 0)
                        .animation(DesignTokens.Animation.smoothEaseInOut, value: showsNote)
                        .accessibilityHidden(true)
                }
        }
        .accessibilityLabel("Prénom, requis")
        .accessibilityHint("Saisis ton prénom")
    }

    private func persistIfAuthenticatedThenAdvance() async {
        guard state.isAuthenticated else {
            state.nextStep()
            return
        }

        state.isLoading = true
        state.error = nil
        defer {
            state.isLoading = false
            state.nextStep()
        }
        do {
            try await state.persistFirstName { name in
                try await AuthService.shared.updateUserFirstName(name)
            }
        } catch {
            state.error = APIError.serverError(message: AuthErrorLocalizer.localize(error))
        }
    }
}

#Preview {
    FirstNameStep(state: OnboardingState())
}
