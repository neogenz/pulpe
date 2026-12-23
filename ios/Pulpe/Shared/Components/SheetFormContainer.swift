import SwiftUI

/// Shared focus state for the standard amount + description form layout.
/// Most add/edit sheets reuse this instead of declaring a private enum per file.
enum AmountDescriptionField: Hashable {
    case amount
    case description
}

/// Reusable container that wraps sheet form content with the standard
/// NavigationStack + ScrollView boilerplate shared across all form sheets.
///
/// Provides: surface background, inline title, close button, loading overlay,
/// keyboard dismiss, optional auto-focus, and keyboard toolbar with field navigation.
struct SheetFormContainer<Field: Hashable, Content: View>: View {
    let title: String
    let isLoading: Bool
    var focus: FocusState<Field?>.Binding
    var focusOrder: [Field]
    /// Drops the keyboard toolbar, under which iOS can lay the button: scrolling closes the keyboard.
    var hasPinnedButton = false
    var detents: Set<PresentationDetent> = [.large]
    @ViewBuilder let content: Content

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: DesignTokens.SheetForm.blockSpacing) {
                    content
                }
                .padding(.horizontal, DesignTokens.Spacing.xl)
                .padding(.top, DesignTokens.SheetForm.topInset)
                .padding(.bottom, DesignTokens.Spacing.xl)
            }
            .keepsFocusedFieldVisible(focus)
            .contentMargins(.bottom, DesignTokens.Spacing.xxl, for: .scrollContent)
            .scrollBounceBehavior(.basedOnSize)
            .scrollDismissesKeyboard(hasPinnedButton ? .immediately : .interactively)
            .background(Color.sheetBackground)
            .barTitle(verbatim: title)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    SheetCloseButton()
                }
            }
            .loadingOverlay(isLoading)
            .dismissKeyboardOnTap()
            .keyboardFieldNavigation(focus: focus, order: hasPinnedButton ? [] : focusOrder)
            // Focused as the sheet appears, so the keyboard rises with it in one movement. A
            // delayed focus raised it mid-slide and swept the bottom button across the form.
            .onAppear {
                if let first = focusOrder.first { focus.wrappedValue = first }
            }
        }
        .standardSheetPresentation(detents: detents)
    }
}
