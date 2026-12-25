import SwiftUI

/// Height variants of the capsule buttons (V2: 52pt regular, 40pt small).
enum PulpeButtonSize {
    case regular
    case small
    /// Regular height and font, as wide as its label (V2 `.btn.auto`): the action of `EmptyStateCard`.
    case fitted

    fileprivate var height: CGFloat {
        switch self {
        case .regular, .fitted: DesignTokens.FrameHeight.button
        case .small: DesignTokens.FrameHeight.buttonSmall
        }
    }

    fileprivate var font: Font {
        switch self {
        case .regular, .fitted: PulpeTypography.buttonPrimary
        case .small: PulpeTypography.chipLabel
        }
    }

    fileprivate var horizontalPadding: CGFloat {
        switch self {
        case .regular: DesignTokens.Spacing.none
        case .small: DesignTokens.Spacing.lg
        case .fitted: DesignTokens.Spacing.xl
        }
    }
}

/// Press feedback shared by the V2 buttons: a 0.96 scale, none under Reduce Motion.
private struct PulpePressFeedback: ViewModifier {
    let isPressed: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .scaleEffect(isPressed && !reduceMotion ? DesignTokens.Animation.pressedButtonScale : 1)
            .animation(reduceMotion ? nil : .easeOut(duration: DesignTokens.Animation.fast), value: isPressed)
    }
}

/// Shared capsule recipe of the V2 buttons: a label centred in a filled capsule. Never black.
struct CapsuleButtonBody: View {
    let configuration: ButtonStyleConfiguration
    let size: PulpeButtonSize
    let fill: Color
    let foreground: Color

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        // Accessibility sizes: the label wraps and the button grows with it instead of cutting it
        // off; a capsule that tall would eat the corners of the text, so it rounds like a card.
        let grows = dynamicTypeSize.isAccessibilitySize
        let shape = grows
            ? AnyShape(RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.card))
            : AnyShape(Capsule())
        configuration.label
            .font(size.font)
            .multilineTextAlignment(.center)
            // The height is fixed below accessibility sizes: a label too long for it shrinks, never « 12'34… ».
            .minimumScaleFactor(grows ? 1 : DesignTokens.TextScale.floor)
            .padding(.horizontal, grows ? DesignTokens.Spacing.lg : size.horizontalPadding)
            .padding(.vertical, grows ? DesignTokens.Spacing.sm : DesignTokens.Spacing.none)
            .frame(maxWidth: size == .regular ? .infinity : nil)
            .frame(minHeight: grows ? size.height : nil)
            .frame(height: grows ? nil : size.height)
            .foregroundStyle(foreground)
            // A spinner standing in for the label ignores the foreground style and reads the tint.
            .tint(foreground)
            .background(fill, in: shape)
            // The visual stays 40pt for the small variant; the hit area never drops below 44. The regular one
            // keeps its own height: in a sheet measuring itself, a 44pt floor let two buttons touch.
            .frame(minHeight: max(DesignTokens.TapTarget.minimum, size.height))
            .contentShape(shape)
            .modifier(PulpePressFeedback(isPressed: configuration.isPressed))
    }
}

/// Primary button: `pulpePrimary` fill, white label. The one filled action of a screen.
struct PrimaryButtonStyle: ButtonStyle {
    let isEnabled: Bool
    var size: PulpeButtonSize = .regular

    init(isEnabled: Bool = true, size: PulpeButtonSize = .regular) {
        self.isEnabled = isEnabled
        self.size = size
    }

    func makeBody(configuration: Configuration) -> some View {
        CapsuleButtonBody(
            configuration: configuration,
            size: size,
            fill: isEnabled ? Color.pulpePrimary : Color.primaryContainerDisabled,
            foreground: isEnabled ? Color.textOnPrimary : Color.onSurfaceVariant
        )
    }
}

/// Secondary button: pale green fill, deep green label, no outline.
struct SecondaryButtonStyle: ButtonStyle {
    var size: PulpeButtonSize = .regular

    func makeBody(configuration: Configuration) -> some View {
        CapsuleButtonBody(
            configuration: configuration,
            size: size,
            fill: Color.accentWash,
            foreground: Color.accentInk
        )
    }
}

/// Tertiary button: green text on nothing, 44pt tall.
struct TertiaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(PulpeTypography.buttonPrimary)
            .foregroundStyle(Color.pulpePrimary)
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .frame(minHeight: DesignTokens.TapTarget.minimum)
            .contentShape(Rectangle())
            .modifier(PulpePressFeedback(isPressed: configuration.isPressed))
    }
}

/// Destructive button: pale red fill, red label. Red is reserved for deleting.
struct DestructiveButtonStyle: ButtonStyle {
    var size: PulpeButtonSize = .regular

    func makeBody(configuration: Configuration) -> some View {
        CapsuleButtonBody(
            configuration: configuration,
            size: size,
            fill: Color.destructiveBackground,
            foreground: Color.destructivePrimary
        )
    }
}

/// Icon-only button style (eye toggle, dismiss X, delete, chart)
/// Guarantees 44×44pt minimum tap target with transparent background.
struct IconButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .frame(minWidth: DesignTokens.TapTarget.minimum, minHeight: DesignTokens.TapTarget.minimum)
            .contentShape(Rectangle())
            .opacity(configuration.isPressed ? DesignTokens.Opacity.pressed : 1.0)
            .animation(.easeInOut(duration: DesignTokens.Animation.fast), value: configuration.isPressed)
    }
}

/// Text-link button style (forgot password, create account, see-all links)
/// Provides pressed feedback and extends hit area to full frame.
/// Callers are responsible for sizing (padding, frame) — the style does not enforce 44pt.
struct TextLinkButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .contentShape(Rectangle())
            .opacity(configuration.isPressed ? DesignTokens.Opacity.pressed : 1.0)
            .animation(.easeInOut(duration: DesignTokens.Animation.fast), value: configuration.isPressed)
    }
}

/// Plain button style with pressed-state opacity feedback.
/// Provides a rectangular content shape so the whole label frame — including
/// `Spacer` gaps between a title and a trailing chevron — stays tappable
/// (iOS 26 no longer extends the label hit region from a `.contentShape` set on
/// the button itself). Callers add an explicit `.contentShape(...)` only when a
/// non-rectangular hit area (e.g. a capsule) is required.
struct PlainPressedButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .contentShape(Rectangle())
            .opacity(configuration.isPressed ? DesignTokens.Opacity.pressed : 1.0)
            .animation(.easeInOut(duration: DesignTokens.Animation.fast), value: configuration.isPressed)
    }
}

/// Circle icon button style (chart button on hero card, circular toggles)
/// Guarantees 44×44pt minimum tap target with circular hit area.
struct CircleIconButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .frame(minWidth: DesignTokens.TapTarget.minimum, minHeight: DesignTokens.TapTarget.minimum)
            .contentShape(Circle())
            .opacity(configuration.isPressed ? DesignTokens.Opacity.pressed : 1.0)
            .animation(.easeInOut(duration: DesignTokens.Animation.fast), value: configuration.isPressed)
    }
}

// MARK: - View Extension

extension View {
    /// Applies primary button styling (green fill, 52pt; `.small` is 40pt)
    func primaryButtonStyle(isEnabled: Bool = true, size: PulpeButtonSize = .regular) -> some View {
        self.buttonStyle(PrimaryButtonStyle(isEnabled: isEnabled, size: size))
    }

    /// Applies secondary button styling (pale green fill, no outline)
    func secondaryButtonStyle(size: PulpeButtonSize = .regular) -> some View {
        self.buttonStyle(SecondaryButtonStyle(size: size))
    }

    /// Applies tertiary button styling (green text, 44pt)
    func tertiaryButtonStyle() -> some View {
        self.buttonStyle(TertiaryButtonStyle())
    }

    /// Applies destructive button styling (pale red fill, red label)
    func destructiveButtonStyle(size: PulpeButtonSize = .regular) -> some View {
        self.buttonStyle(DestructiveButtonStyle(size: size))
    }

    /// Applies icon-only button styling (44×44pt minimum tap target)
    func iconButtonStyle() -> some View {
        self.buttonStyle(IconButtonStyle())
    }

    /// Applies text-link button styling (44pt minimum tap height)
    func textLinkButtonStyle() -> some View {
        self.buttonStyle(TextLinkButtonStyle())
    }

    /// The accent text link under a sheet's CTA (« Annuler », « Ne rien changer »).
    func sheetDismissLinkStyle() -> some View {
        self.buttonStyle(TextLinkButtonStyle())
            .font(PulpeTypography.buttonPrimary)
            .foregroundStyle(Color.pulpePrimary)
            .frame(minHeight: DesignTokens.TapTarget.minimum)
    }

    /// Applies plain button styling with pressed feedback only (no layout/shape constraints)
    func plainPressedButtonStyle() -> some View {
        self.buttonStyle(PlainPressedButtonStyle())
    }

    /// Applies circle icon button styling (44×44pt minimum tap target, circular hit area)
    func circleIconButtonStyle() -> some View {
        self.buttonStyle(CircleIconButtonStyle())
    }
}
