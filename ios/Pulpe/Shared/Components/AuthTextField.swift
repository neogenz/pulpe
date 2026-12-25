import SwiftUI

/// Shared chrome for auth input fields (V2 input): white 14pt-radius field, 1pt border, 2pt accent border when focused.
private struct AuthFieldContainer<Content: View>: View {
    var systemImage: String?
    var isFocused: Bool
    var hasError: Bool
    var isFilled: Bool = false
    var requestFocus: (() -> Void)?
    @ViewBuilder let content: () -> Content

    private var borderColor: Color {
        if hasError { return Color.errorPrimary }
        if isFocused { return Color.pulpePrimary }
        return Color.outline
    }

    private var strokeWidth: CGFloat {
        (isFocused || hasError) ? DesignTokens.Control.inputFocusBorder : DesignTokens.BorderWidth.thin
    }

    private var showCheckmark: Bool {
        isFilled && !isFocused && !hasError
    }

    var body: some View {
        HStack(spacing: DesignTokens.Spacing.sm) {
            if let systemImage {
                Image(systemName: systemImage)
                    .font(.callout)
                    .foregroundStyle(Color.textTertiary)
                    // A minimum, not a width: the glyph grows with the text and spilled over the prompt.
                    .frame(minWidth: 24)
                    .accessibilityHidden(true)
            }

            content()

            if showCheckmark {
                Image(systemName: "checkmark")
                    .font(PulpeTypography.labelLarge)
                    .foregroundStyle(Color.pulpePrimary)
                    .transition(.scale.combined(with: .opacity))
                    .accessibilityHidden(true)
            }
        }
        .padding(.horizontal, DesignTokens.CornerRadius.input)
        .frame(minHeight: DesignTokens.FrameHeight.input)
        .background {
            RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.input, style: .continuous)
                .fill(Color.surface)
                .overlay {
                    RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.input, style: .continuous)
                        .strokeBorder(borderColor, lineWidth: strokeWidth)
                }
        }
        .contentShape(.interaction, Rectangle())
        // Expands tap target to the padded capsule; focus is managed by parent `FocusState`, not a `Button` action.
        .onTapGesture { requestFocus?() }
        .animation(.spring(response: 0.3, dampingFraction: 0.7), value: isFocused)
        .animation(.spring(response: 0.3, dampingFraction: 0.7), value: showCheckmark)
    }
}

/// Styled text field for auth screens (login, registration).
///
/// Provides the standard auth input appearance: white rounded field, focus-reactive
/// border. Supports a "filled" state with trailing checkmark.
struct AuthTextField<Field: Hashable>: View {
    let prompt: String
    @Binding var text: String
    var systemImage: String?
    var hasError: Bool = false
    var isFilled: Bool = false
    var focusBinding: FocusState<Field?>.Binding
    var focusField: Field

    var body: some View {
        AuthFieldContainer(
            systemImage: systemImage,
            isFocused: focusBinding.wrappedValue == focusField,
            hasError: hasError,
            isFilled: isFilled,
            requestFocus: { focusBinding.wrappedValue = focusField },
            content: {
                TextField(prompt, text: $text, prompt: Text(prompt).foregroundStyle(Color.textTertiary))
                    .font(PulpeTypography.body)
                    .foregroundStyle(Color.textPrimary)
                    .focused(focusBinding, equals: focusField)
            }
        )
    }
}

/// Password variant with show/hide toggle.
///
/// Does not display a trailing checkmark — validation feedback is provided
/// by `PasswordCriteriaRow` / `PasswordMatchRow` below the field.
struct AuthSecureField<Field: Hashable>: View {
    let prompt: String
    @Binding var text: String
    @Binding var isVisible: Bool
    var systemImage: String?
    var hasError: Bool = false
    var fieldAccessibilityIdentifier: String?
    var focusBinding: FocusState<Field?>.Binding
    var focusField: Field

    private var readablePrompt: Text { Text(prompt).foregroundStyle(Color.textTertiary) }

    var body: some View {
        AuthFieldContainer(
            systemImage: systemImage,
            isFocused: focusBinding.wrappedValue == focusField,
            hasError: hasError,
            isFilled: false,
            requestFocus: { focusBinding.wrappedValue = focusField },
            content: {
                Group {
                    if isVisible {
                        TextField(prompt, text: $text, prompt: readablePrompt)
                    } else {
                        SecureField(prompt, text: $text, prompt: readablePrompt)
                    }
                }
                .font(PulpeTypography.body)
                .foregroundStyle(Color.textPrimary)
                .focused(focusBinding, equals: focusField)
                .ifLet(fieldAccessibilityIdentifier) { view, identifier in
                    view.accessibilityIdentifier(identifier)
                }

                Button {
                    withAnimation(.spring(response: 0.2, dampingFraction: 0.6)) {
                        isVisible.toggle()
                    }
                } label: {
                    Image(systemName: isVisible ? "eye.slash" : "eye")
                        .font(PulpeTypography.body)
                        .foregroundStyle(Color.textSecondary)
                        .contentTransition(.symbolEffect(.replace))
                }
                .iconButtonStyle()
                .accessibilityLabel(isVisible ? "Masquer le mot de passe" : "Afficher le mot de passe")
            }
        )
    }
}
