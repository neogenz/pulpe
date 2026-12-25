import SwiftUI

/// How much room a PIN screen gives its keys and gaps.
enum PinDensity {
    case regular
    /// The iPhone Duo, open or folded, and the shortest iPhones.
    case snug

    init(height: CGFloat, regularHeight: CGFloat) {
        self = height < regularHeight ? .snug : .regular
    }

    var keySize: CGFloat {
        switch self {
        case .regular: DesignTokens.Numpad.buttonSize
        case .snug: DesignTokens.Numpad.snugButtonSize
        }
    }

    func gap(_ regular: CGFloat) -> CGFloat {
        switch self {
        case .regular: regular
        case .snug: regular / 2
        }
    }
}

extension EnvironmentValues {
    @Entry var pinDensity = PinDensity.regular
}

/// Draws a PIN screen with the density its height allows; it scrolls when the text is too large.
/// The height alone decides, never the content: an error wrapping to two lines or the shorter
/// « Confirme » step would otherwise resize the keys under the thumb.
struct PinFittingLayout<Content: View>: View {
    /// The height from which this screen's regular keys and gaps fit.
    var regularHeight = DesignTokens.Numpad.regularHeight
    @ViewBuilder let content: (PinDensity) -> Content

    var body: some View {
        GeometryReader { proxy in
            let density = PinDensity(height: proxy.size.height, regularHeight: regularHeight)
            ScrollView {
                content(density)
                    .environment(\.pinDensity, density)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity, minHeight: proxy.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
    }
}
