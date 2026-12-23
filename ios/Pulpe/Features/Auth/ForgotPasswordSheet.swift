import SwiftUI

struct ForgotPasswordSheet: View {
    private enum FormField: Hashable {
        case email
    }

    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @State private var viewModel = ForgotPasswordViewModel()
    @FocusState private var focusedField: FormField?
    @ScaledMetric private var formHeight = DesignTokens.SheetForm.forgotPasswordHeight
    @ScaledMetric private var messageHeight = DesignTokens.SheetForm.resetLinkSentHeight

    /// Email already typed on the login, so the user does not retype it.
    var initialEmail = ""
    let onClose: () -> Void

    var body: some View {
        NavigationStack {
            Group {
                if viewModel.isSuccess {
                    successState
                } else {
                    formState
                }
            }
            .padding(.horizontal, DesignTokens.Spacing.xl)
            .padding(.top, DesignTokens.Spacing.md)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .background(Color.sheetBackground)
            .dismissKeyboardOnTap()
            .barTitle("Mot de passe oublié")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    SheetCloseButton {
                        dismiss()
                        onClose()
                    }
                }
            }
        }
        .standardSheetPresentation(detents: detents)
        // iOS animates the sheet to another selection, where a change of `detents` makes it jump.
        .presentationDetents(detents, selection: .constant(viewModel.isSuccess ? messageDetent : formDetent))
        .task {
            if viewModel.email.isEmpty { viewModel.email = initialEmail }
            // A prefilled e-mail leaves the keyboard closed so it does not cover the button.
            if viewModel.email.isEmpty { focusedField = .email }
        }
        .accessibilityIdentifier("forgotPasswordPage")
    }

    private var detents: Set<PresentationDetent> { [formDetent, messageDetent] }
    private var formDetent: PresentationDetent {
        detent(DesignTokens.SheetForm.forgotPasswordHeight, scaled: formHeight)
    }
    private var messageDetent: PresentationDetent {
        detent(DesignTokens.SheetForm.resetLinkSentHeight, scaled: messageHeight)
    }

    /// Larger text makes the board's height grow, until the largest sizes take the whole page.
    private func detent(_ height: CGFloat, scaled: CGFloat) -> PresentationDetent {
        dynamicTypeSize.isAccessibilitySize ? .large : .height(max(height, scaled))
    }

    private var formState: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.lg) {
            ScrollView {
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.lg) {
                    Text("Entre ton e-mail. Je t'envoie un lien pour choisir un nouveau mot de passe.")
                        .font(PulpeTypography.callout)
                        .foregroundStyle(Color.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)

                    VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                        Text("Adresse e-mail")
                            .font(PulpeTypography.inputLabel)
                            .foregroundStyle(Color.textSecondary)

                        AuthTextField(
                            prompt: AppLocale.string("ton@email.com"),
                            text: $viewModel.email,
                            hasError: viewModel.errorMessage != nil,
                            focusBinding: $focusedField,
                            focusField: .email
                        )
                        .textContentType(.emailAddress)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .submitLabel(.send)
                        .onSubmit {
                            guard viewModel.canSubmit else { return }
                            Task { await viewModel.submit() }
                        }
                        .accessibilityIdentifier("forgotPasswordEmail")
                        .accessibilityLabel("Adresse e-mail")
                        .accessibilityHint("Saisis ton adresse e-mail")

                        if let error = viewModel.errorMessage {
                            Text(error)
                                .font(PulpeTypography.labelMedium)
                                .foregroundStyle(Color.errorPrimary)
                                .padding(.leading, DesignTokens.Spacing.xs)
                        }
                    }

                    Text("Ton code PIN et tes montants ne changent pas.")
                        .font(PulpeTypography.footnote)
                        .foregroundStyle(Color.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .scrollBounceBehavior(.basedOnSize)

            Button {
                Task { await viewModel.submit() }
            } label: {
                if viewModel.isSubmitting {
                    ProgressView()
                        .accessibilityLabel("Envoi en cours")
                } else {
                    Text("Envoyer le lien")
                }
            }
            .primaryButtonStyle(isEnabled: viewModel.canSubmit)
            .disabled(!viewModel.canSubmit)
            .accessibilityIdentifier("forgotPasswordSubmit")
            .padding(.bottom, DesignTokens.Spacing.lg)
        }
    }

    private var successState: some View {
        VStack(spacing: DesignTokens.Spacing.lg) {
            ScrollView {
                VStack(spacing: DesignTokens.Spacing.lg) {
                    Image(systemName: "envelope")
                        .font(.system(
                            size: DesignTokens.Control.sheetStatusDisc * DesignTokens.Control.statusGlyphRatio,
                            weight: .regular
                        ))
                        .foregroundStyle(Color.accentInk)
                        .frame(
                            width: DesignTokens.Control.sheetStatusDisc,
                            height: DesignTokens.Control.sheetStatusDisc
                        )
                        .background(Color.accentWash, in: Circle())
                        .accessibilityHidden(true)

                    VStack(spacing: DesignTokens.Spacing.sm) {
                        Text("E-mail envoyé")
                            .font(PulpeTypography.sheetHeadline)
                            .tracking(DesignTokens.Tracking.statusSheet)
                            .foregroundStyle(Color.textPrimary)
                        Text("""
                            Si un compte existe avec **\(viewModel.email)**, tu vas recevoir un \
                            lien pour choisir un nouveau mot de passe.
                            """)
                            .font(PulpeTypography.bannerText)
                            .foregroundStyle(Color.textSecondary)
                        Text("Rien reçu ? Regarde dans tes spams.")
                            .font(PulpeTypography.footnote)
                            .foregroundStyle(Color.textSecondary)
                    }
                    .multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity)
            }
            .scrollBounceBehavior(.basedOnSize)

            Button("Retour à la connexion") {
                dismiss()
                onClose()
            }
            .secondaryButtonStyle()
            .padding(.bottom, DesignTokens.Spacing.lg)
        }
        .accessibilityIdentifier("forgotPasswordSuccess")
    }
}

@Observable @MainActor
final class ForgotPasswordViewModel {
    var email = ""
    var isSubmitting = false
    var isSuccess = false
    var errorMessage: String?

    private let dependencies: ForgotPasswordDependencies

    init(dependencies: ForgotPasswordDependencies = .live) {
        self.dependencies = dependencies
    }

    var isEmailValid: Bool {
        email.isValidEmail
    }

    var canSubmit: Bool {
        isEmailValid && !isSubmitting
    }

    func submit() async {
        guard isEmailValid else {
            errorMessage = AppLocale.string("Cette adresse email ne semble pas valide")
            return
        }

        isSubmitting = true
        errorMessage = nil

        defer { isSubmitting = false }

        do {
            try await dependencies.requestPasswordReset(email)
            isSuccess = true
        } catch {
            errorMessage = AuthErrorLocalizer.localize(error)
        }
    }
}

struct ForgotPasswordDependencies: Sendable {
    var requestPasswordReset: @Sendable (String) async throws -> Void

    static let live = ForgotPasswordDependencies(
        requestPasswordReset: { email in
            try await AuthService.shared.requestPasswordReset(email: email)
        }
    )
}

#Preview {
    ForgotPasswordSheet(onClose: {})
}
