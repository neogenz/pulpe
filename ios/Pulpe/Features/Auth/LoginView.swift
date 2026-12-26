import Accessibility
import SwiftUI

struct LoginView: View {
    @Environment(AppState.self) private var appState
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @State private var viewModel = LoginViewModel()
    @State private var isAppeared = false
    @State private var forgotPasswordPresentation: ForgotPasswordPresentation?
    @FocusState private var focusedField: Field?
    @State private var submitSuccessTrigger = false
    @State private var cardHeight: CGFloat = 0
    @State private var fieldsHeight: CGFloat = 0

    var isPresented: Binding<Bool>?
    /// Email carried over from another screen; wins over the last used one.
    var initialEmail: String?

    private enum Field: Hashable {
        case email, password
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: DesignTokens.Spacing.none) {
                zone
                    .environment(\.colorScheme, .dark)
                    // After the forced dark mode, which is for the inks only: the forest follows the phone's.
                    .background { EntryZoneBackground() }

                ScrollViewReader { scrollProxy in
                    ScrollView {
                        VStack(spacing: DesignTokens.Spacing.xl) {
                            formSection
                            // Under the keyboard anyway; they would show cut above the pinned button.
                            if !pinsLoginButton {
                                createAccountSection
                                termsFooter
                            }
                        }
                        .padding(.horizontal, DesignTokens.Spacing.xl)
                        .padding(.vertical, DesignTokens.Spacing.xl)
                    }
                    .keepsFocusedFieldVisible($focusedField)
                    .scrollBounceBehavior(.basedOnSize)
                    .scrollDismissesKeyboard(.interactively)
                    .pulpeStickyBottomCTA { if pinsLoginButton { loginButton } }
                    .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { cardHeight = $0 }
                    // The card's fill runs under the home indicator and the side insets (the open
                    // iPhone Duo's status column); a clip on the view would stop it at the safe area
                    // and leave a forest strip with the zone's hard bottom edge showing.
                    .background {
                        UnevenRoundedRectangle(
                            topLeadingRadius: DesignTokens.Entry.cardRadius,
                            topTrailingRadius: DesignTokens.Entry.cardRadius
                        )
                        .fill(Color.appBackground)
                        .ignoresSafeArea(edges: [.bottom, .horizontal])
                    }
                    .padding(.top, -DesignTokens.Entry.cardRadius)
                    .onChange(of: viewModel.errorMessage) { _, newValue in
                        guard newValue != nil else { return }
                        withAnimation {
                            scrollProxy.scrollTo("loginError", anchor: .center)
                        }
                    }
                }
            }
            .background(Color.heroSurface.ignoresSafeArea())
            .toolbar(.hidden, for: .navigationBar)
            .trackScreen("Login")
            .sensoryFeedback(.success, trigger: submitSuccessTrigger)
            .dismissKeyboardOnTap()
            .sheet(item: $forgotPasswordPresentation) { _ in
                ForgotPasswordSheet(initialEmail: viewModel.email) {
                    forgotPasswordPresentation = nil
                }
            }
            .task {
                await viewModel.loadLastUsedEmail()
                if let initialEmail, !initialEmail.isEmpty { viewModel.email = initialEmail }
                if !reduceMotion {
                    try? await Task.sleep(for: .milliseconds(100))
                }
                withAnimation(DesignTokens.Animation.entranceSpring) {
                    isAppeared = true
                }
            }
        }
    }
}

// MARK: - Computed Properties

extension LoginView {
    /// Forest zone: back disc when presented over the welcome, the leaf, the title and what the screen is for.
    private var zone: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
            if let isPresented {
                Button {
                    isPresented.wrappedValue = false
                } label: {
                    Image(systemName: "chevron.left")
                        .font(PulpeTypography.labelLarge)
                        .foregroundStyle(Color.heroInk)
                        .frame(width: DesignTokens.TapTarget.minimum, height: DesignTokens.TapTarget.minimum)
                        .background(Color.heroTile, in: Circle())
                }
                .plainPressedButtonStyle()
                .accessibilityLabel("Retour")
            }
            // The keyboard takes half the screen: the leaf and the subtitle leave « Se connecter » the room.
            if focusedField == nil {
                PulpeIcon(size: DesignTokens.IconSize.heroBadge)
                    .accessibilityHidden(true)
                    .transition(.opacity)
            }
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                Text("Content de te revoir")
                    .font(PulpeTypography.authTitle)
                    // Past this size the German « wiederzusehen » is wider than the screen and breaks mid-word.
                    .dynamicTypeSize(...DynamicTypeSize.accessibility3)
                    .tracking(DesignTokens.Tracking.statusPage)
                    .foregroundStyle(Color.heroInk)
                    .accessibilityAddTraits(.isHeader)
                if focusedField == nil {
                    Text("Connecte-toi pour retrouver ton budget.")
                        .font(PulpeTypography.callout)
                        .foregroundStyle(Color.heroInkSecondary)
                        .transition(.opacity)
                }
            }
            // At accessibility sizes the zone ran short and cut the title to « Content de t… ».
            .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, DesignTokens.Spacing.xl)
        // Over the welcome it is a sheet: no status bar above, the back disc would touch its rounded top.
        .padding(.top, isPresented == nil ? DesignTokens.Spacing.none : DesignTokens.Spacing.lg)
        .padding(.bottom, DesignTokens.Entry.cardRadius + DesignTokens.Spacing.lg)
        .animation(reduceMotion ? nil : DesignTokens.Animation.smoothEaseInOut, value: focusedField == nil)
        .opacity(isAppeared ? 1 : 0)
        .animation(reduceMotion ? nil : DesignTokens.Animation.entranceSpring, value: isAppeared)
    }

    private var formSection: some View {
        VStack(spacing: DesignTokens.Spacing.xl) {
            VStack(spacing: DesignTokens.Spacing.xl) {
                emailField.id(Field.email)
                passwordField.id(Field.password)
                forgotPasswordButton
            }
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { fieldsHeight = $0 }
            if !pinsLoginButton {
                loginButton.padding(.top, DesignTokens.Spacing.sm)
                SocialLoginDivider()
                SocialLoginSection {
                    appState.biometricError = nil
                    isPresented?.wrappedValue = false
                }
            }
        }
        .opacity(isAppeared ? 1 : 0)
        .offset(y: isAppeared ? 0 : 20)
        .animation(reduceMotion ? nil : DesignTokens.Animation.entranceSpring.delay(0.2), value: isAppeared)
    }

    private var pinsLoginButton: Bool {
        focusedField != nil && Self.pinsButton(cardHeight: cardHeight, fieldsHeight: fieldsHeight)
    }

    /// Whether the button leaves the form for the top of the keyboard: on a short screen (an iPhone
    /// Duo, a 667pt iPhone) the keyboard would cover it. Not when it would leave no room for the
    /// field being typed into, at the largest text sizes.
    static func pinsButton(cardHeight: CGFloat, fieldsHeight: CGFloat) -> Bool {
        let button = DesignTokens.FrameHeight.button
        let inForm = DesignTokens.Spacing.xl * 2 + fieldsHeight + DesignTokens.Spacing.sm * 2 + button
        let leftForFields = cardHeight - button - DesignTokens.Spacing.md * 2
        return inForm > cardHeight && leftForFields > fieldsHeight / 3
    }

    private var loginError: String? { viewModel.errorMessage ?? appState.biometricError }

    private var emailField: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            Text("E-mail")
                .font(PulpeTypography.inputLabel)
                .foregroundStyle(Color.textSecondary)

            AuthTextField(
                prompt: AppLocale.string("Adresse e-mail"),
                text: $viewModel.email,
                focusBinding: $focusedField,
                focusField: .email
            )
            .textContentType(.emailAddress)
            .keyboardType(.emailAddress)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .accessibilityIdentifier("email")
            .accessibilityLabel("Adresse e-mail")
            .accessibilityHint("Saisis ton adresse e-mail")
            .submitLabel(.next)
            .onSubmit { focusedField = .password }
        }
    }

    private var passwordField: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            Text("Mot de passe")
                .font(PulpeTypography.inputLabel)
                .foregroundStyle(Color.textSecondary)

            AuthSecureField(
                prompt: AppLocale.string("Ton mot de passe"),
                text: $viewModel.password,
                isVisible: $viewModel.showPassword,
                hasError: loginError != nil,
                fieldAccessibilityIdentifier: "password",
                focusBinding: $focusedField,
                focusField: .password
            )
            .textContentType(.password)
            .accessibilityLabel("Mot de passe")
            .accessibilityHint(!viewModel.password.isEmpty && !viewModel.isPasswordValid
                ? "8 caractères minimum"
                : "Saisis ton mot de passe")
            .submitLabel(.go)
            .onSubmit {
                guard viewModel.canSubmit else { return }
                Task { await login() }
            }

            if let loginError {
                Label(loginError, systemImage: "exclamationmark.circle")
                    .font(PulpeTypography.footnote)
                    .foregroundStyle(Color.errorPrimary)
                    .fixedSize(horizontal: false, vertical: true)
                    .id("loginError")
            } else if !viewModel.password.isEmpty && !viewModel.isPasswordValid {
                Text("8 caractères minimum")
                    .font(PulpeTypography.inputHelper)
                    .foregroundStyle(Color.textTertiary)
                    .padding(.leading, DesignTokens.Spacing.lg)
                    .accessibilityHidden(true)
            }
        }
    }

    private var forgotPasswordButton: some View {
        HStack {
            Spacer()
            Button("Mot de passe oublié ?") {
                forgotPasswordPresentation = ForgotPasswordPresentation()
            }
            .font(PulpeTypography.labelLarge)
            .foregroundStyle(Color.pulpePrimary)
            .textLinkButtonStyle()
            .accessibilityIdentifier("forgotPasswordButton")
        }
    }

    private var loginButton: some View {
        Button {
            Task { await login() }
        } label: {
            if viewModel.isLoading {
                ProgressView()
                    .accessibilityLabel("Connexion en cours")
            } else {
                Text("Se connecter")
            }
        }
        .primaryButtonStyle(isEnabled: viewModel.canSubmit)
        .disabled(!viewModel.canSubmit)
        .animation(.easeInOut(duration: DesignTokens.Animation.fast), value: viewModel.canSubmit)
        .accessibilityIdentifier("loginButton")
    }

    /// One centred line, stacked at accessibility sizes where it would break its words.
    private var footerLayout: AnyLayout {
        dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(spacing: DesignTokens.Spacing.xs))
            : AnyLayout(HStackLayout(spacing: DesignTokens.Spacing.xs))
    }

    private var termsFooter: some View {
        footerLayout {
            Link("CGU", destination: AppURLs.terms)
                .underline()
            Text("et")
            Link("Politique de confidentialité", destination: AppURLs.privacy)
                .underline()
        }
        .font(PulpeTypography.labelMedium)
        .foregroundStyle(Color.textSecondary)
        .frame(minHeight: DesignTokens.TapTarget.minimum)
    }

    private var createAccountSection: some View {
        footerLayout {
            Text("Nouveau sur Pulpe ?")
                .font(PulpeTypography.subheadline)
                .foregroundStyle(Color.textSecondary)

            Button {
                if let isPresented {
                    isPresented.wrappedValue = false
                } else {
                    appState.enterSignupFlow()
                }
            } label: {
                Text("Créer un compte")
                    .font(PulpeTypography.subheadline.weight(.semibold))
                    .foregroundStyle(Color.pulpePrimary)
            }
            .textLinkButtonStyle()
        }
        .padding(.top, DesignTokens.Spacing.md)
        .opacity(isAppeared ? 1 : 0)
        .animation(reduceMotion ? nil : .easeOut(duration: 0.4).delay(0.35), value: isAppeared)
    }

    private func login() async {
        focusedField = nil
        viewModel.isLoading = true
        viewModel.errorMessage = nil

        do {
            try await appState.login(email: viewModel.email, password: viewModel.password)
            AnalyticsService.shared.capture(.loginCompleted, properties: ["method": "email"])
            appState.biometricError = nil
            submitSuccessTrigger.toggle()
            isPresented?.wrappedValue = false
        } catch {
            AnalyticsService.shared.captureAuthError(.loginFailed, error: error, method: "email")
            let message = AuthErrorLocalizer.localize(error)
            viewModel.errorMessage = message
            viewModel.isLoading = false
            AccessibilityNotification.Announcement(message).post()
        }
    }
}

struct ForgotPasswordPresentation: Identifiable {
    let id = UUID()
}

// MARK: - ViewModel

@Observable @MainActor
final class LoginViewModel {
    var email = ""
    var password = ""
    var showPassword = false
    var isLoading = false
    var errorMessage: String?

    private let keychainManager: KeychainManager

    init(keychainManager: KeychainManager = .shared) {
        self.keychainManager = keychainManager
    }

    func loadLastUsedEmail() async {
        email = await keychainManager.getLastUsedEmail() ?? ""
    }

    var isEmailValid: Bool {
        email.isValidEmail
    }

    var isPasswordValid: Bool {
        password.count >= 8
    }

    var canSubmit: Bool {
        isEmailValid && isPasswordValid && !isLoading
    }
}

#Preview {
    LoginView()
        .environment(AppState())
}
