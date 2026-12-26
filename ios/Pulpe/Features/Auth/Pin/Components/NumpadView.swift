import LocalAuthentication
import SwiftUI

struct NumpadView: View {
    let onDigit: (Int) -> Void
    let onDelete: () -> Void
    var onBiometric: (() -> Void)?
    var isDisabled: Bool = false

    @Environment(\.pinDensity) private var density

    var body: some View {
        VStack(spacing: density.gap(DesignTokens.Spacing.lg)) {
            ForEach(rows, id: \.self) { row in
                HStack(spacing: DesignTokens.Numpad.columnGap) {
                    ForEach(row) { item in
                        numpadItem(item)
                    }
                }
            }
        }
        .opacity(isDisabled ? DesignTokens.Opacity.strong : 1.0)
        .animation(.easeInOut(duration: DesignTokens.Animation.fast), value: isDisabled)
    }

    // MARK: - Grid Data

    private var rows: [[NumpadItem]] {
        [
            [.digit(1), .digit(2), .digit(3)],
            [.digit(4), .digit(5), .digit(6)],
            [.digit(7), .digit(8), .digit(9)],
            [bottomLeftItem, .digit(0), .delete],
        ]
    }

    // No confirm key: every PIN screen submits on its own once the last digit
    // lands, so this slot only ever carries biometrics or nothing.
    private var bottomLeftItem: NumpadItem {
        onBiometric != nil ? .biometric : .empty
    }

    // MARK: - Button Rendering

    @ViewBuilder
    private func numpadItem(_ item: NumpadItem) -> some View {
        switch item {
        case .digit(let number):
            NumpadButton(isDisabled: isDisabled) {
                onDigit(number)
            } label: {
                Text("\(number)")
                    .font(PulpeTypography.numpadKey)
                    .foregroundStyle(Color.pinText)
            }
            .accessibilityLabel("\(number)")

        case .biometric:
            NumpadButton(isDisabled: isDisabled, hasDisc: false) {
                onBiometric?()
            } label: {
                Image(systemName: biometricIconName)
                    .font(PulpeTypography.title2)
                    .foregroundStyle(Color.pulpePrimary)
            }
            .accessibilityLabel(BiometricService.shared.biometryDisplayName)

        case .delete:
            NumpadButton(isDisabled: isDisabled, hasDisc: false) {
                onDelete()
            } label: {
                Image(systemName: "delete.backward")
                    .font(PulpeTypography.stepTitle)
                    .foregroundStyle(Color.pinText)
            }
            .accessibilityLabel("Supprimer")

        case .empty:
            Color.clear
                .frame(width: density.keySize, height: density.keySize)
        }
    }

    private var biometricIconName: String {
        switch BiometricService.shared.biometryType {
        case .faceID: "faceid"
        case .touchID: "touchid"
        case .opticID: "opticid"
        default: "lock.fill"
        }
    }
}

// MARK: - Numpad Item

private enum NumpadItem: Hashable, Identifiable {
    case digit(Int)
    case biometric
    case delete
    case empty

    var id: String {
        switch self {
        case .digit(let number): "digit-\(number)"
        case .biometric: "biometric"
        case .delete: "delete"
        case .empty: "empty"
        }
    }
}

// MARK: - Numpad Button

private struct NumpadButton<Label: View>: View {
    let isDisabled: Bool
    /// Digits sit on a white disc with a soft shadow; Face ID and delete float bare (V2).
    var hasDisc = true
    let action: () -> Void
    @ViewBuilder let label: () -> Label

    @Environment(\.pinDensity) private var density
    @State private var feedbackTrigger = false

    var body: some View {
        Button {
            feedbackTrigger.toggle()
            action()
        } label: {
            label()
                .frame(width: density.keySize, height: density.keySize)
                .background {
                    if hasDisc {
                        Circle().fill(Color.surface)
                            .pulpeSurfaceShadow()
                            .overlay {
                                Circle().strokeBorder(
                                    Color.rowCardBorder, lineWidth: DesignTokens.BorderWidth.hairline
                                )
                            }
                    }
                }
        }
        .buttonStyle(NumpadButtonStyle())
        .sensoryFeedback(.impact(flexibility: .soft), trigger: feedbackTrigger)
        .disabled(isDisabled)
    }
}

// MARK: - Button Style

private struct NumpadButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.95 : 1.0)
            .opacity(configuration.isPressed ? 0.7 : 1.0)
            .animation(.easeOut(duration: DesignTokens.Animation.fast), value: configuration.isPressed)
    }
}

#Preview {
    ZStack {
        Color.appBackground
        NumpadView(
            onDigit: { _ in },
            onDelete: {},
            onBiometric: {}
        )
    }
}
