import SwiftUI

/// Full-screen centred status (maintenance, error, update): a tinted disc, a title, one
/// sentence, one primary action and an optional secondary one.
struct StatusScreen: View {
    enum Tone {
        case neutral
        case accent
        case over

        fileprivate var disc: Color {
            switch self {
            case .neutral: .sunk
            case .accent: .accentWash
            case .over: .overWash
            }
        }

        fileprivate var glyph: Color {
            switch self {
            case .neutral: .textSecondary
            case .accent: .accentInk
            case .over: .financialOverBudget
            }
        }
    }

    /// Full screen, inside a sheet, or inside a flow that keeps its bar.
    enum Scale {
        case page
        case sheet
        case flow

        fileprivate var titleFont: Font {
            self == .page ? PulpeTypography.statusPageTitle : PulpeTypography.statusSheetTitle
        }

        fileprivate var titleTracking: CGFloat {
            self == .page ? DesignTokens.Tracking.statusPage : DesignTokens.Tracking.statusSheet
        }

        /// A full page sets its text narrower and airier than a sheet (V2 `.cpt-sys`: 32pt sides,
        /// 14pt under the title, 1.45 line height), rounded to the spacing scale.
        var textInset: CGFloat { self == .page ? DesignTokens.Spacing.md : DesignTokens.Spacing.none }
        var textGap: CGFloat { self == .page ? DesignTokens.Spacing.md : DesignTokens.Spacing.sm }
        var messageLineSpacing: CGFloat { self == .page ? DesignTokens.Spacing.xs : DesignTokens.Spacing.none }

        fileprivate var messageFont: Font {
            switch self {
            case .page: PulpeTypography.body
            case .sheet: PulpeTypography.bannerText
            case .flow: PulpeTypography.callout
            }
        }
    }

    struct Action {
        let title: String
        var systemImage: String?
        var isBusy = false
        let perform: () -> Void
    }

    let systemImage: String
    var tone: Tone = .accent
    var scale: Scale = .page
    var discSize: CGFloat = DesignTokens.Control.statusDisc
    /// Identifier of the title + message element, for UI tests.
    var textIdentifier: String?
    let title: String
    /// Short line between the title and the message, such as a version number.
    var caption: String?
    let message: String
    var primary: Action?
    var secondary: Action?

    var body: some View {
        VStack(spacing: DesignTokens.Spacing.lg) {
            // A half-height sheet or a large text size can leave less room than the message
            // needs: it scrolls over the pinned actions instead of being cut.
            ViewThatFits(in: .vertical) {
                VStack(spacing: DesignTokens.Spacing.lg) {
                    Spacer(minLength: DesignTokens.Spacing.none)
                    status
                    // Two spacers below one above: the boards sit the message in the upper third.
                    Spacer(minLength: DesignTokens.Spacing.none)
                    Spacer(minLength: DesignTokens.Spacing.none)
                }
                ScrollView {
                    status.frame(maxWidth: .infinity)
                }
                .scrollBounceBehavior(.basedOnSize)
            }

            VStack(spacing: DesignTokens.Spacing.sm) {
                if let primary {
                    Button(action: primary.perform) {
                        if primary.isBusy {
                            ProgressView()
                        } else if let systemImage = primary.systemImage {
                            Label(primary.title, systemImage: systemImage)
                        } else {
                            Text(primary.title)
                        }
                    }
                    .disabled(primary.isBusy)
                    .primaryButtonStyle(isEnabled: !primary.isBusy)
                }
                if let secondary {
                    Button(secondary.title, action: secondary.perform)
                        .tertiaryButtonStyle()
                }
            }
            // The labels whole first: the message scrolls in what is left.
            .layoutPriority(1)
        }
        .padding(.horizontal, DesignTokens.Spacing.xl)
        .padding(.bottom, DesignTokens.Spacing.lg)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .pulpeBackground()
    }

    private var status: some View {
        VStack(spacing: DesignTokens.Spacing.lg) {
            Image(systemName: systemImage)
                .font(.system(size: discSize * DesignTokens.Control.statusGlyphRatio, weight: .regular))
                .foregroundStyle(tone.glyph)
                .frame(width: discSize, height: discSize)
                .background(tone.disc, in: Circle())
                .accessibilityHidden(true)

            VStack(spacing: scale.textGap) {
                Text(title)
                    .font(scale.titleFont)
                    .tracking(scale.titleTracking)
                    .keepsWordsWhole(in: title)
                    .foregroundStyle(Color.textPrimary)
                    .multilineTextAlignment(.center)
                if let caption {
                    Text(caption)
                        .font(PulpeTypography.captionSemibold)
                        .foregroundStyle(Color.textSecondary)
                }
                Text(message)
                    .font(scale.messageFont)
                    .lineSpacing(scale.messageLineSpacing)
                    .foregroundStyle(Color.textSecondary)
                    .multilineTextAlignment(.center)
            }
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, scale.textInset)
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier(textIdentifier ?? "")
        }
    }
}

#Preview {
    StatusScreen(
        systemImage: "wrench.and.screwdriver",
        tone: .neutral,
        title: "Je fais une pause d'entretien",
        message: "Je reviens dans quelques minutes.",
        primary: .init(title: "Réessayer") {},
        secondary: .init(title: "Fermer") {}
    )
}
