import SwiftUI

struct SuggestionSheet: View {
    private enum Field: Hashable {
        case message
    }

    @Environment(\.dismiss) private var dismiss
    @Environment(AppState.self) private var appState
    @Environment(\.suggestionDependencies) private var dependencies
    @FocusState private var focusedField: Field?
    @State private var viewModel = SuggestionViewModel()
    @State private var submitSuccessTrigger = false

    var body: some View {
        SheetFormContainer(
            title: AppLocale.string("Une idée ? Un souci ?"),
            isLoading: viewModel.isSending,
            focus: $focusedField,
            focusOrder: [Field.message]
        ) {
            Text("Maxime, créateur de Pulpe. Je lis chaque message et je te réponds par e-mail.")
                .font(PulpeTypography.body)
                .foregroundStyle(Color.onSurfaceVariant)
                .frame(maxWidth: .infinity, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)

            SuggestionCategoryChips(selection: viewModel.category) { viewModel.toggle($0) }
            messageField

            if let error = viewModel.errorMessage {
                ErrorBanner(message: error) { viewModel.errorMessage = nil }
                    .accessibilityIdentifier("suggestionError")
            }

            Button {
                Task { await send() }
            } label: {
                Text("Envoyer")
            }
            .primaryButtonStyle(isEnabled: viewModel.canSend)
            .disabled(!viewModel.canSend)
            .accessibilityIdentifier("suggestionSend")
        }
        .sensoryFeedback(.success, trigger: submitSuccessTrigger)
        .interactiveDismissDisabled(viewModel.isSending)
        .onAppear { viewModel.dependencies = dependencies }
    }

    private var messageField: some View {
        let hint = AppLocale.string("Écris-moi, je lis tout")
        let isFocused = focusedField == .message
        return TextField(
            hint,
            text: Binding(
                get: { viewModel.message },
                set: { viewModel.updateMessage($0) }
            ),
            prompt: Text(hint).foregroundStyle(Color.textTertiary),
            axis: .vertical
        )
        .lineLimit(5...10)
        .font(PulpeTypography.bodyLarge)
        .textFieldStyle(.plain)
        .padding(DesignTokens.Spacing.lg)
        .background(Color.surface, in: .rect(cornerRadius: DesignTokens.CornerRadius.input))
        .contentShape(.interaction, Rectangle())
        .onTapGesture { focusedField = .message }
        .overlay {
            RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.input)
                .strokeBorder(
                    isFocused ? Color.pulpePrimary : Color.outline,
                    lineWidth: isFocused ? DesignTokens.Control.inputFocusBorder : DesignTokens.BorderWidth.thin
                )
        }
        .focused($focusedField, equals: .message)
        .accessibilityLabel(AppLocale.string("Ton message"))
        .accessibilityIdentifier("suggestionMessage")
        .id(Field.message)
    }

    private func send() async {
        // The keyboard covers the error banner at the larger text sizes.
        focusedField = nil
        guard await viewModel.send() else { return }
        submitSuccessTrigger.toggle()
        appState.toastManager.show(AppLocale.string("Merci ! Ton message est bien arrivé. Je te réponds par e-mail."))
        dismiss()
    }
}

struct SuggestionCategoryChips: View {
    let selection: SuggestionCategory?
    let onToggle: (SuggestionCategory) -> Void

    var body: some View {
        ChipFlowLayout {
            ForEach(SuggestionCategory.allCases) { category in
                let isSelected = selection == category
                Button { onToggle(category) } label: { chip(for: category, isSelected: isSelected) }
                    .plainPressedButtonStyle()
                    .accessibilityAddTraits(isSelected ? [.isButton, .isSelected] : .isButton)
                    .accessibilityIdentifier("suggestionCategory.\(category.rawValue)")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .sensoryFeedback(.selection, trigger: selection)
    }

    private func chip(for category: SuggestionCategory, isSelected: Bool) -> some View {
        var chip = PulpeChip(label: category.title, style: isSelected ? .selected : .outlined)
        // The check would widen the chip: the last one went to the next line, and the field moved down.
        chip.marksSelection = false
        return chip
    }
}

struct SuggestionDependencies: Sendable {
    var submit: @Sendable (SuggestionSubmission) async throws -> Void
    var track: @MainActor @Sendable (AnalyticsEvent, [String: String]) -> Void

    static let live = SuggestionDependencies(
        submit: { try await SuggestionService.shared.submit($0) },
        track: { AnalyticsService.shared.capture($0, properties: $1) }
    )
}

extension EnvironmentValues {
    @Entry var suggestionDependencies = SuggestionDependencies.live
}

@Observable @MainActor
final class SuggestionViewModel {
    /// Unicode code points, like the backend: a UTF-16 count would cut an emoji in two.
    static let maximumMessageCodePointCount = 2_000

    private(set) var category: SuggestionCategory?
    private(set) var message = ""
    private(set) var isSending = false
    var errorMessage: String?
    /// Set by the sheet from the environment, so a UI test can swap the sending.
    var dependencies: SuggestionDependencies

    private let appVersion: String

    init(
        dependencies: SuggestionDependencies = .live,
        appVersion: String = AppConfiguration.appVersion
    ) {
        self.dependencies = dependencies
        self.appVersion = appVersion
    }

    var canSend: Bool {
        !trimmedMessage.isEmpty && !isSending
    }

    private var trimmedMessage: String {
        message.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    func toggle(_ selected: SuggestionCategory) {
        category = category == selected ? nil : selected
    }

    func updateMessage(_ value: String) {
        message = String(value.unicodeScalars.prefix(Self.maximumMessageCodePointCount))
    }

    func send() async -> Bool {
        guard canSend else { return false }

        isSending = true
        errorMessage = nil
        defer { isSending = false }

        let submission = SuggestionSubmission(
            category: category,
            message: trimmedMessage,
            platform: "ios",
            appVersion: appVersion,
            screen: "account"
        )

        do {
            try await dependencies.submit(submission)
            dependencies.track(.suggestionSent, category.map { ["category": $0.rawValue] } ?? [:])
            return true
        } catch {
            errorMessage = switch error {
            case APIError.suggestionDailyLimit: error.localizedDescription
            // The hourly throttle can block for an hour: no « quelques minutes » here.
            case APIError.rateLimited: AppLocale.string("Trop de tentatives — patiente un moment")
            default: AppLocale.string("Ton message n'est pas parti. Réessaie.")
            }
            return false
        }
    }
}

#Preview {
    SuggestionSheet()
        .environment(AppState())
}
