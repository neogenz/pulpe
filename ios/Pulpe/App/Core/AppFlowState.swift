enum AppFlowState {
    /// Why the PIN screen is asked for.
    enum LockReason: Equatable, Sendable {
        case coldStart
        case backgroundTimeout
    }
}
