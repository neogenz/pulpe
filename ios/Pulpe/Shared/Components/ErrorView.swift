import SwiftUI

/// A page whose load failed, with a way to try again.
struct ErrorView: View {
    let error: Error
    let retryAction: (() async -> Void)?
    @State private var isRetrying = false

    init(error: Error, retryAction: (() async -> Void)? = nil) {
        self.error = error
        self.retryAction = retryAction
    }

    var body: some View {
        StatusScreen(
            systemImage: "exclamationmark.triangle",
            tone: .neutral,
            scale: .flow,
            discSize: DesignTokens.Control.statusDiscCompact,
            title: AppLocale.string("Oups"),
            message: DomainErrorLocalizer.localize(error),
            primary: retryAction.map { retry in
                .init(title: AppLocale.string("Réessayer"), systemImage: "arrow.clockwise", isBusy: isRetrying) {
                    Task {
                        isRetrying = true
                        defer { isRetrying = false }
                        await retry()
                    }
                }
            }
        )
    }
}

/// Inline error banner — white card with left accent stripe
struct ErrorBanner: View {
    let message: String
    let dismissAction: (() -> Void)?

    private let cornerRadius: CGFloat = 12

    init(message: String, dismissAction: (() -> Void)? = nil) {
        self.message = message
        self.dismissAction = dismissAction
    }

    var body: some View {
        HStack(spacing: DesignTokens.Spacing.md) {
            Image(systemName: "exclamationmark.circle.fill")
                .font(.system(.title3))
                .foregroundStyle(Color.errorPrimary)

            Text(message)
                .font(PulpeTypography.subheadline)
                .foregroundStyle(.primary)
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)

            Spacer(minLength: 0)

            if let dismissAction {
                Button(action: dismissAction) {
                    Image(systemName: "xmark")
                        .font(.system(.caption, weight: .bold))
                        .foregroundStyle(Color.textTertiary)
                }
                .iconButtonStyle()
                .accessibilityLabel("Fermer l'erreur")
            }
        }
        .padding(DesignTokens.Spacing.lg)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.surfaceContainerLowest, in: .rect(cornerRadius: cornerRadius))
        .overlay(alignment: .leading) {
            UnevenRoundedRectangle(cornerRadii: .init(topLeading: cornerRadius, bottomLeading: cornerRadius))
                .fill(Color.errorPrimary)
                .frame(width: 4)
        }
        .shadow(color: .black.opacity(0.04), radius: 4, y: 1)
        .transition(.move(edge: .top).combined(with: .opacity))
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Erreur: \(message)")
    }
}

/// What failed, in place of what it would have shown, over « Réessayer ».
struct RetryableErrorBanner: View {
    let error: Error
    let retry: () async -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xl) {
            ErrorBanner(message: DomainErrorLocalizer.localize(error))
            Button("Réessayer") { Task { await retry() } }
                .secondaryButtonStyle(size: .small)
        }
    }
}

/// A form's pinned save button. A failed save says so beside it: at the end of a long form, the
/// message would be out of sight.
struct SaveFooter<SaveButton: View>: View {
    @Binding var error: Error?
    var focus: FocusState<AmountDescriptionField?>.Binding
    @ViewBuilder let button: SaveButton

    private var message: String? { error.map { DomainErrorLocalizer.localize($0) } }

    var body: some View {
        VStack(spacing: DesignTokens.Spacing.md) {
            if let message {
                ErrorBanner(message: message) { error = nil }
            }
            button
        }
        // At the largest text sizes, the message over an open keyboard hides the field being typed into.
        .onChange(of: message) { _, message in
            guard let message else { return }
            focus.wrappedValue = nil
            AccessibilityNotification.Announcement(message).post()
        }
        .onChange(of: focus.wrappedValue) { _, field in if field != nil { error = nil } }
    }
}

#Preview("Error View") {
    ErrorView(error: APIError.networkError(URLError(.notConnectedToInternet))) {
        print("Retry tapped")
    }
}

#Preview("Error Banner") {
    ErrorBanner(message: "Quelque chose n'a pas fonctionné") {
        print("Dismissed")
    }
    .padding()
}
