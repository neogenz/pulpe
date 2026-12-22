import SwiftUI

/// How much room a PIN screen gives its keys and gaps.
enum PinDensity {
    case regular
    /// The iPhone Duo, open or folded, and the shortest iPhones.
    case snug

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

/// Draws a PIN screen at the roomiest density that fits its height. It scrolls only when none
/// does, at the largest text sizes.
struct PinFittingLayout<Content: View>: View {
    @ViewBuilder let content: (PinDensity) -> Content

    var body: some View {
        GeometryReader { proxy in
            ViewThatFits(in: .vertical) {
                fitted(.regular)
                fitted(.snug)
                ScrollView { fitted(.regular).frame(minHeight: proxy.size.height) }
                    .scrollBounceBehavior(.basedOnSize)
            }
            .frame(width: proxy.size.width, height: proxy.size.height)
        }
    }

    private func fitted(_ density: PinDensity) -> some View {
        content(density).environment(\.pinDensity, density)
    }
}
