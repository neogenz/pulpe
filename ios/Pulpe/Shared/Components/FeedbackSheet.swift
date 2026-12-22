import SwiftUI
import UIKit

/// Where the form was opened from, for analytics.
enum FeedbackSource: Equatable {
    case automatic(promptNumber: Int)
    case settings

    var analyticsProperties: [String: Any] {
        switch self {
        case .automatic(let promptNumber): ["source": "automatic", "prompt_number": promptNumber]
        case .settings: ["source": "settings"]
        }
    }
}

struct FeedbackSheet: View {
    private enum Field: Hashable {
        case comment
    }

    @Environment(\.dismiss) private var dismiss
    @FocusState private var focusedField: Field?
    @State private var viewModel: FeedbackViewModel
    @State private var showsDetails = false

    private let source: FeedbackSource
    private let onSubmitted: () -> Void

    init(
        source: FeedbackSource,
        dependencies: FeedbackDependencies? = nil,
        onSubmitted: @escaping () -> Void = {}
    ) {
        _viewModel = State(initialValue: FeedbackViewModel(dependencies: dependencies))
        self.source = source
        self.onSubmitted = onSubmitted
    }

    var body: some View {
        VStack(spacing: DesignTokens.Spacing.none) {
            ScrollView {
                VStack(spacing: DesignTokens.Spacing.xxxl) {
                    if viewModel.isSubmitted {
                        successContent
                    } else {
                        header
                        formContent
                    }
                }
                .padding(.horizontal, DesignTokens.Spacing.xl)
                .padding(.top, DesignTokens.Spacing.xxxl)
                .padding(.bottom, DesignTokens.Spacing.xxl)
            }
            .keepsFocusedFieldVisible($focusedField)
            .scrollBounceBehavior(.basedOnSize)
            .scrollDismissesKeyboard(.interactively)

            footer
                .padding(.horizontal, DesignTokens.Spacing.xl)
                .padding(.vertical, DesignTokens.Spacing.lg)
                .background(Color.sheetBackground)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.sheetBackground)
        .loadingOverlay(viewModel.isSubmitting)
        // A swipe mid-send would log a cancellation before the send succeeds.
        .interactiveDismissDisabled(viewModel.isSubmitting)
        .dismissKeyboardOnTap()
        .keyboardFieldNavigation(focus: $focusedField, order: [.comment])
        .sensoryFeedback(.success, trigger: viewModel.isSubmitted)
        .suppressesTips()
        .standardSheetPresentation()
        .onAppear {
            AnalyticsService.shared.capture(.feedbackViewed, properties: source.analyticsProperties)
        }
        .onDisappear {
            guard !viewModel.isSubmitted else { return }
            AnalyticsService.shared.capture(.feedbackCancelled, properties: source.analyticsProperties)
        }
    }

    private var header: some View {
        VStack(spacing: DesignTokens.Spacing.lg) {
            Image(systemName: "bubble.left")
                .font(.system(
                    size: DesignTokens.Control.statusDiscCompact * DesignTokens.Control.statusGlyphRatio,
                    weight: .regular
                ))
                .foregroundStyle(Color.accentInk)
                .frame(width: DesignTokens.Control.statusDiscCompact, height: DesignTokens.Control.statusDiscCompact)
                .background(Color.accentWash, in: Circle())
                .accessibilityHidden(true)

            Text("Ton avis sur Pulpe")
                .font(PulpeTypography.statusSheetTitle)
                .tracking(DesignTokens.Tracking.statusSheet)
                .foregroundStyle(Color.textPrimary)
                .multilineTextAlignment(.center)

            Label {
                Text("Privé, jamais publié sur l'App Store.")
                    .font(PulpeTypography.bannerText)
                    .foregroundStyle(Color.onSurfaceVariant)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            } icon: {
                Image(systemName: "lock")
                    .foregroundStyle(Color.textSecondary)
                    .accessibilityHidden(true)
            }
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }

    private var formContent: some View {
        VStack(spacing: DesignTokens.Spacing.xxl) {
            VStack(spacing: DesignTokens.Spacing.md) {
                Text("Comment ça se passe avec Pulpe ?")
                    .font(PulpeTypography.headline)
                    .foregroundStyle(Color.textPrimary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)

                FeedbackRatingControl(
                    selection: $viewModel.overallRating,
                    accessibilityContext: nil
                )
                    .accessibilityIdentifier("feedbackOverallRating")

                if let overallRating = viewModel.overallRating {
                    Text(overallRating.accessibilityLabel)
                        .font(PulpeTypography.labelLarge)
                        .foregroundStyle(Color.pulpePrimary)
                }
            }
            .padding(.vertical, DesignTokens.Spacing.xl)
            .padding(.horizontal, DesignTokens.Spacing.lg)
            .frame(maxWidth: .infinity)
            .pulpeSurfaceCard()

            Button {
                withAnimation(DesignTokens.Animation.smoothEaseInOut) {
                    showsDetails.toggle()
                }
            } label: {
                HStack(spacing: DesignTokens.Spacing.md) {
                    Image(systemName: showsDetails ? "minus.circle" : "plus.circle")
                        .font(PulpeTypography.title2)
                        .foregroundStyle(Color.pulpePrimary)
                        .contentTransition(.symbolEffect(.replace))

                    VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                        Text("Préciser mon avis")
                            .font(PulpeTypography.rowTitle)
                            .foregroundStyle(Color.textPrimary)
                        Text("\(FeedbackArea.allCases.count) questions rapides et un commentaire, si tu veux")
                            .font(PulpeTypography.footnote)
                            .foregroundStyle(Color.textSecondary)
                            .multilineTextAlignment(.leading)
                    }

                    Spacer(minLength: DesignTokens.Spacing.sm)
                }
            }
            .plainPressedButtonStyle()
            .frame(minHeight: DesignTokens.TapTarget.minimum)
            .contentShape(Rectangle())
            .accessibilityHint(showsDetails ? Text("Appuie pour réduire") : Text("Appuie pour développer"))
            .accessibilityIdentifier("feedbackDetailsToggle")
            .sensoryFeedback(.selection, trigger: showsDetails)

            if showsDetails {
                FormCard {
                    detailsContent
                }
                .transition(.opacity.combined(with: .move(edge: .top)))
            }

            if let errorMessage = viewModel.errorMessage {
                ErrorBanner(message: errorMessage) {
                    viewModel.errorMessage = nil
                }
                .accessibilityIdentifier("feedbackError")
            }
        }
    }

    private var detailsContent: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
            ForEach(Array(FeedbackArea.allCases.enumerated()), id: \.element) { index, area in
                if index > 0 {
                    FormRowDivider()
                }
                areaRatingRow(area)
            }

            FormRowDivider()

            VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                Text("Commentaire facultatif")
                    .font(PulpeTypography.labelMedium)
                    .foregroundStyle(Color.onSurfaceVariant)

                TextField(
                    "Un commentaire à ajouter ?",
                    text: Binding(
                        get: { viewModel.comment },
                        set: { viewModel.updateComment($0) }
                    ),
                    prompt: Text("Un commentaire à ajouter ?").foregroundStyle(Color.textTertiary),
                    axis: .vertical
                )
                .lineLimit(3...6)
                .font(PulpeTypography.bodyLarge)
                .textFieldStyle(.plain)
                .padding(DesignTokens.Spacing.lg)
                .background(Color.surface, in: .rect(cornerRadius: DesignTokens.CornerRadius.input))
                .contentShape(.interaction, Rectangle())
                .onTapGesture { focusedField = .comment }
                .overlay {
                    RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.input)
                        .strokeBorder(
                            focusedField == .comment ? Color.pulpePrimary : Color.outline,
                            lineWidth: focusedField == .comment
                                ? DesignTokens.Control.inputFocusBorder
                                : DesignTokens.BorderWidth.thin
                        )
                }
                .focused($focusedField, equals: .comment)
                .accessibilityLabel("Commentaire facultatif")
                .accessibilityIdentifier("feedbackComment")
            }
            .id(Field.comment)
            .padding(.vertical, DesignTokens.Spacing.lg)
        }
    }

    private func areaRatingRow(_ area: FeedbackArea) -> some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            Text(area.title)
                .font(PulpeTypography.bodyLarge)
                .foregroundStyle(Color.textPrimary)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("feedbackArea.\(area.rawValue)")

            FeedbackRatingControl(
                selection: viewModel.ratingBinding(for: area),
                accessibilityContext: area.title
            )
        }
        .padding(.vertical, DesignTokens.Spacing.lg)
        .accessibilityIdentifier("feedbackAreaRating.\(area.rawValue)")
    }

    private var footer: some View {
        VStack(spacing: DesignTokens.Spacing.md) {
            if viewModel.isSubmitted {
                Button("Fermer") { dismiss() }
                    .primaryButtonStyle()
                    .accessibilityIdentifier("feedbackSuccessClose")
            } else {
                Button("Envoyer", action: submit)
                    .disabled(!viewModel.canSubmit)
                    .primaryButtonStyle(isEnabled: viewModel.canSubmit)
                    .accessibilityIdentifier("feedbackSubmit")

                Button("Plus tard") { dismiss() }
                    .tertiaryButtonStyle()
            }
        }
    }

    private func submit() {
        Task {
            guard await viewModel.submit() else { return }
            trackSubmission()
            onSubmitted()
        }
    }

    private func trackSubmission() {
        var properties = source.analyticsProperties
        properties["rating"] = viewModel.overallRating?.rawValue
        properties["has_comment"] = !viewModel.comment.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        properties["has_details"] = !viewModel.ratings.isEmpty
        AnalyticsService.shared.capture(.feedbackSubmitted, properties: properties)
    }

    private var successContent: some View {
        VStack(spacing: DesignTokens.Spacing.xl) {
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: DesignTokens.IconSize.heroBadge))
                .foregroundStyle(Color.pulpePrimary)
                .accessibilityHidden(true)

            Text("Merci. Ton avis fait progresser Pulpe.")
                .font(PulpeTypography.title3)
                .foregroundStyle(Color.textPrimary)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("feedbackSuccessMessage")
        }
        .frame(maxWidth: .infinity)
        .padding(.top, DesignTokens.Spacing.xxl)
    }
}

private struct FeedbackRatingControl: View {
    @Binding var selection: FeedbackRating?
    var accessibilityContext: String?
    @ScaledMetric(relativeTo: .title2) private var starSize = DesignTokens.Control.ratingStar

    var body: some View {
        HStack(spacing: DesignTokens.Spacing.xxs) {
            ForEach(FeedbackRating.allCases) { rating in
                Button {
                    selection = rating
                } label: {
                    Image(systemName: isFilled(rating) ? "star.fill" : "star")
                        .font(.system(size: starSize))
                        .foregroundStyle(isFilled(rating) ? Color.pulpePrimary : Color.textTertiary)
                        .contentTransition(.symbolEffect(.replace))
                }
                .buttonStyle(.plain)
                .frame(minWidth: DesignTokens.TapTarget.minimum, minHeight: DesignTokens.TapTarget.minimum)
                .contentShape(Rectangle())
                .accessibilityLabel(accessibilityLabel(for: rating))
                .accessibilityValue(selection == rating ? Text("Sélectionné") : Text(""))
                .accessibilityAddTraits(selection == rating ? .isSelected : [])
            }
        }
        .sensoryFeedback(.selection, trigger: selection)
    }

    private func isFilled(_ rating: FeedbackRating) -> Bool {
        rating.rawValue <= (selection?.rawValue ?? 0)
    }

    private func accessibilityLabel(for rating: FeedbackRating) -> String {
        [accessibilityContext, rating.accessibilityLabel]
            .compactMap { $0 }
            .joined(separator: ", ")
    }
}

struct FeedbackDependencies: Sendable {
    var submit: @Sendable (FeedbackSubmission) async throws -> Void

    static let live = FeedbackDependencies { feedback in
        try await FeedbackService.shared.submit(feedback)
    }
}

@Observable @MainActor
final class FeedbackViewModel {
    /// Shared contract unit: Unicode code points, matching JavaScript iteration
    /// and PostgreSQL `char_length` rather than UTF-16 units or grapheme clusters.
    static let maximumCommentCodePointCount = 1_000

    var overallRating: FeedbackRating?
    var ratings: [FeedbackArea: FeedbackRating] = [:]
    var comment = ""
    var isSubmitting = false
    var errorMessage: String?
    var isSubmitted = false

    private let dependencies: FeedbackDependencies
    private let appVersion: String
    private let iosVersion: String

    init(
        dependencies: FeedbackDependencies? = nil,
        appVersion: String = AppConfiguration.appVersion,
        iosVersion: String = UIDevice.current.systemVersion
    ) {
        self.dependencies = dependencies ?? .live
        self.appVersion = appVersion
        self.iosVersion = iosVersion
    }

    var canSubmit: Bool {
        overallRating != nil && !isSubmitting && !isSubmitted
    }

    func ratingBinding(for area: FeedbackArea) -> Binding<FeedbackRating?> {
        Binding(
            get: { self.ratings[area] },
            set: { self.ratings[area] = $0 }
        )
    }

    func updateComment(_ value: String) {
        comment = String(value.unicodeScalars.prefix(Self.maximumCommentCodePointCount))
    }

    @discardableResult
    func submit() async -> Bool {
        guard canSubmit, let overallRating else { return false }

        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }

        let trimmedComment = comment.trimmingCharacters(in: .whitespacesAndNewlines)
        let submission = FeedbackSubmission(
            overallRating: overallRating,
            ratings: ratings,
            comment: trimmedComment.isEmpty ? nil : trimmedComment,
            appVersion: appVersion,
            iosVersion: iosVersion
        )

        do {
            try await dependencies.submit(submission)
            isSubmitted = true
            return true
        } catch {
            errorMessage = AppLocale.string("Ton avis n'est pas parti. Réessaie.")
            return false
        }
    }
}

#Preview {
    FeedbackSheet(source: .settings)
}
