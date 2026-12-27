import SwiftUI

/// The digits typed on the numpad when a PIN is chosen, changed or recovered. The last digit
/// submits by itself, the numpad stays locked until the submission ends, and an error clears
/// after 3 seconds. `PinEntryViewModel` keeps its own rules: no settle beat, and an error that
/// stays until the next digit.
@Observable @MainActor
final class PinDigitEntry {
    private(set) var digits: [Int] = []
    private(set) var isSubmitting = false
    private(set) var isError = false
    /// Settable alone: the recovery key field shows a message without the error state.
    var errorMessage: String?
    private(set) var hapticError = false

    private var errorResetTask: Task<Void, Never>?

    var pin: String { digits.map(String.init).joined() }

    /// `submit` keeps the view model that passed it alive until it returns: it stores the new key.
    func append(_ digit: Int, submit: @escaping @MainActor () async -> Void) {
        guard digits.count < PinConstants.length, !isSubmitting, !isError else { return }
        digits.append(digit)

        guard digits.count == PinConstants.length else { return }
        // Locks the numpad for the whole auto-submission, settle beat included.
        isSubmitting = true
        Task {
            defer { isSubmitting = false }
            // Lets the last dot land on screen before the step swaps or the error
            // fires — the beat the validate button used to provide.
            try? await Task.sleep(for: DesignTokens.Animation.pinAutoSubmitSettle)
            await submit()
        }
    }

    func deleteLast() {
        guard !digits.isEmpty, !isSubmitting else { return }
        digits.removeLast()
        clearError()
    }

    func clear() {
        digits = []
    }

    func showError(_ message: String) {
        errorMessage = message
        isError = true
        digits = []
        hapticError.toggle()

        errorResetTask?.cancel()
        errorResetTask = Task {
            try? await Task.sleep(for: .seconds(3))
            guard !Task.isCancelled else { return }
            clearError()
        }
    }

    func clearError() {
        isError = false
        errorMessage = nil
    }
}
