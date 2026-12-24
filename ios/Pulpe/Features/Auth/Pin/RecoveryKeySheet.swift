import SwiftUI

struct RecoveryKeySheet: View {
    let recoveryKey: String
    let onAcknowledge: () -> Void

    /// Clipboard auto-expires after 2 minutes for security
    private static let clipboardExpirationSeconds: TimeInterval = 120

    @State private var copied = false
    @State private var copyResetTask: Task<Void, Never>?

    // Staggered entrance states
    @State private var showHeader = false
    @State private var showKey = false
    @State private var showWarning = false
    @State private var showButton = false

    var body: some View {
        ScrollView {
            VStack(spacing: DesignTokens.Spacing.xxxl) {
                headerSection
                keyCard
                warningText
            }
            .padding(.horizontal, DesignTokens.Spacing.xxl)
            .padding(.top, DesignTokens.Spacing.xxxl)
            .padding(.bottom, DesignTokens.Spacing.xxl)
        }
        .scrollBounceBehavior(.basedOnSize)
        // On a short screen (the open iPhone Duo) the warning runs under the button: it fades out
        // there instead of being sliced flat by the scroll view's edge.
        .safeAreaInset(edge: .bottom, spacing: DesignTokens.Spacing.none) {
            acknowledgeButton
                .blurSlide(showButton)
                .padding(.horizontal, DesignTokens.Spacing.xxl)
                .padding(.top, DesignTokens.Spacing.md)
                .padding(.bottom, DesignTokens.Spacing.lg)
                .background(Color.appBackground)
                .overlay(alignment: .top) {
                    LinearGradient(
                        colors: [Color.appBackground.opacity(0), Color.appBackground],
                        startPoint: .top,
                        endPoint: .bottom
                    )
                    .frame(height: DesignTokens.Spacing.lg)
                    .offset(y: -DesignTokens.Spacing.lg)
                    .allowsHitTesting(false)
                }
        }
        .interactiveDismissDisabled()
        .presentationDragIndicator(.hidden)
        .presentationBackground(Color.appBackground)
        .allowsHitTesting(showButton)
        .task {
            guard !showHeader else { return }
            await delayedAnimation(0.3, animation: DesignTokens.Animation.entranceSpring) {
                showHeader = true
            }
            await delayedAnimation(0.2, animation: DesignTokens.Animation.defaultSpring) {
                showKey = true
            }
            await delayedAnimation(0.2) { showWarning = true }
            await delayedAnimation(0.15) { showButton = true }
        }
    }

    /// Four groups a line, as on the board: the key reads in fixed blocks you can tick off
    /// while copying it, instead of wrapping wherever the width ends.
    static func displayLines(of key: String) -> String {
        let groups = RecoveryKeyFormatter.format(key).split(separator: "-")
        return stride(from: 0, to: groups.count, by: groupsPerLine)
            .map { groups[$0..<min($0 + groupsPerLine, groups.count)].joined(separator: " ") }
            .joined(separator: "\n")
    }

    private static let groupsPerLine = 4

    // MARK: - Header

    private var headerSection: some View {
        VStack(spacing: DesignTokens.Spacing.lg) {
            ZStack {
                Circle()
                    .fill(Color.pulpePrimary.opacity(DesignTokens.Opacity.badgeBackground))
                    .frame(width: DesignTokens.IconSize.heroBadge, height: DesignTokens.IconSize.heroBadge)

                Image(systemName: "key.horizontal")
                    .font(PulpeTypography.title2)
                    .foregroundStyle(Color.pulpePrimary)
            }

            VStack(spacing: DesignTokens.Spacing.sm) {
                Text("Ta clé de récupération")
                    .font(PulpeTypography.recoveryKeyTitle)
                    .tracking(DesignTokens.Tracking.pinTitle)
                    .keepsWordsWhole(in: AppLocale.string("Ta clé de récupération"))
                    .foregroundStyle(Color.textPrimary)
                    .multilineTextAlignment(.center)

                Text(AppLocale.string("""
                Si tu oublies ton code, cette clé est le seul moyen de retrouver tes montants. \
                Note-la sur papier ou dans ton gestionnaire de mots de passe.
                """))
                    .font(PulpeTypography.subheadline)
                    .foregroundStyle(Color.textSecondary)
                    .multilineTextAlignment(.center)
            }
        }
        .blurSlide(showHeader)
    }

    // MARK: - Key Card

    private var keyCard: some View {
        VStack(spacing: DesignTokens.Spacing.lg) {
            Text(Self.displayLines(of: recoveryKey))
                .font(PulpeTypography.recoveryKeyGroups)
                .kerning(DesignTokens.Tracking.recoveryKey)
                .lineSpacing(DesignTokens.Spacing.sm)
                .foregroundStyle(Color.textPrimary)
                .multilineTextAlignment(.center)
                .privacySensitive()

            Button {
                UIPasteboard.general.setItems(
                    [[UIPasteboard.typeAutomatic: recoveryKey]],
                    options: [
                        .expirationDate: Date().addingTimeInterval(Self.clipboardExpirationSeconds),
                        .localOnly: true
                    ]
                )
                withAnimation(DesignTokens.Animation.smoothEaseInOut) {
                    copied = true
                }
                copyResetTask?.cancel()
                copyResetTask = Task {
                    try? await Task.sleep(for: .seconds(2))
                    guard !Task.isCancelled else { return }
                    withAnimation(DesignTokens.Animation.smoothEaseInOut) {
                        copied = false
                    }
                }
            } label: {
                HStack(spacing: DesignTokens.Spacing.sm) {
                    Image(systemName: copied ? "checkmark.circle.fill" : "square.on.square")
                        .contentTransition(.symbolEffect(.replace))
                    Text(copied ? "Copié !" : "Copier la clé")
                }
                .font(PulpeTypography.labelLarge)
                .foregroundStyle(Color.accentInk)
                .padding(.horizontal, DesignTokens.Spacing.xl)
                .padding(.vertical, DesignTokens.Spacing.md)
                .background(Color.accentWash, in: .capsule)
            }
            .plainPressedButtonStyle()
            .contentShape(.capsule)
            .sensoryFeedback(.success, trigger: copied)
            .accessibilityLabel(
                copied ? "Clé copiée" : "Copier la clé de récupération"
            )

            Text("La copie s'efface après 2 minutes.")
                .font(PulpeTypography.footnote)
                .foregroundStyle(Color.textSecondary)
        }
        .padding(DesignTokens.Spacing.xxl)
        .frame(maxWidth: .infinity)
        // V2 draws this card flat with a hairline, not lifted like the cards of a page.
        .pulpeCardBackground(cornerRadius: DesignTokens.CornerRadius.surface)
        .overlay {
            RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.surface)
                .strokeBorder(Color.outlineVariant, lineWidth: DesignTokens.BorderWidth.hairline)
        }
        .scaleEffect(showKey ? 1 : 0.95)
        .opacity(showKey ? 1 : 0)
    }

    // MARK: - Warning Text

    private var warningText: some View {
        HStack(alignment: .top, spacing: DesignTokens.Spacing.md) {
            Image(systemName: "exclamationmark.circle")
                .font(PulpeTypography.subheadline)
                .foregroundStyle(Color.financialOverBudget)
            Text(AppLocale.string("""
            Sans cette clé et sans ton code, tes montants restent illisibles pour de bon. \
            Je ne peux pas les retrouver pour toi.
            """))
                .font(PulpeTypography.bannerText)
                .foregroundStyle(Color.textPrimary)
        }
        .padding(DesignTokens.Spacing.lg)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            Color.overWash,
            in: .rect(cornerRadius: DesignTokens.CornerRadius.md)
        )
        .blurSlide(showWarning)
    }

    // MARK: - Acknowledge Button

    private var acknowledgeButton: some View {
        Button {
            onAcknowledge()
        } label: {
            Text("J'ai noté ma clé")
        }
        .primaryButtonStyle()
    }
}

#Preview {
    RecoveryKeySheet(
        recoveryKey: "ABCD-EFGH-IJKL-MNOP-QRST",
        onAcknowledge: {}
    )
}
