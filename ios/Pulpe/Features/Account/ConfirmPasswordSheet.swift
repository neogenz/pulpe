import SwiftUI

struct ConfirmPasswordSheet: View {
    private enum FormField: Hashable {
        case password
    }

    @Environment(\.dismiss) private var dismiss

    @State private var password = ""
    @State private var showPassword = false
    @State private var isVerifying = false
    @State private var errorMessage: String?
    @State private var verifyTask: Task<Void, Never>?
    @State private var submitSuccessTrigger = false
    @FocusState private var focusedField: FormField?

    var onVerify: (String) async -> String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: DesignTokens.Spacing.lg) {
                    Text("Pour ta sécurité, confirme ton mot de passe pour continuer.")
                        .font(PulpeTypography.subheadline)
                        .foregroundStyle(Color.textSecondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.bottom, DesignTokens.Spacing.sm)

                    passwordField

                    if let errorMessage {
                        ErrorBanner(message: errorMessage)
                    }
                }
                .padding(DesignTokens.Spacing.xl)
            }
            .scrollDismissesKeyboard(.interactively)
            .safeAreaInset(edge: .bottom) {
                submitButton
                    .padding(.horizontal, DesignTokens.Spacing.xl)
                    .padding(.vertical, DesignTokens.Spacing.md)
                    .background(Color.sheetBackground)
            }
            .localizedNavigationTitle("Vérification")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    NavTitle(title: AppLocale.string("Vérification"))
                }
                ToolbarItem(placement: .cancellationAction) {
                    SheetCloseButton()
                }
            }
            .background(Color.sheetBackground)
            .keyboardFieldNavigation(focus: $focusedField, order: [.password])
            .dismissKeyboardOnTap()
            .interactiveDismissDisabled(isVerifying)
            .onDisappear { verifyTask?.cancel() }
        }
        .standardSheetPresentation()
        .sensoryFeedback(.success, trigger: submitSuccessTrigger)
    }

    private var submitButton: some View {
        Button {
            verifyTask = Task { await verifyPassword() }
        } label: {
            if isVerifying {
                ProgressView()
                    .accessibilityLabel("Vérification en cours")
            } else {
                Text("Confirmer")
            }
        }
        .primaryButtonStyle(isEnabled: !password.isEmpty && !isVerifying)
        .disabled(password.isEmpty || isVerifying)
    }

    private var passwordField: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            Text("Mot de passe")
                .font(PulpeTypography.inputLabel)
                .foregroundStyle(Color.textSecondary)

            AuthSecureField(
                prompt: AppLocale.string("Ton mot de passe actuel"),
                text: $password,
                isVisible: $showPassword,
                hasError: errorMessage != nil,
                focusBinding: $focusedField,
                focusField: .password
            )
            .textContentType(.password)
            .accessibilityIdentifier("confirmPasswordInput")
            .accessibilityLabel("Mot de passe")
            .accessibilityHint("Saisis ton mot de passe pour confirmer")
        }
    }

    private func verifyPassword() async {
        isVerifying = true
        errorMessage = nil

        let error = await onVerify(password)
        guard !Task.isCancelled else { return }

        if let error {
            isVerifying = false
            errorMessage = error
            return
        }

        isVerifying = false
        submitSuccessTrigger.toggle()
        dismiss()
    }
}

#Preview {
    ConfirmPasswordSheet(onVerify: { _ in nil })
}
