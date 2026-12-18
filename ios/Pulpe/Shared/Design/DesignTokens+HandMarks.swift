import SwiftUI

// Split out of `DesignTokens.swift` to keep that file under the 500-line lint ceiling.
extension DesignTokens {
    /// The hand-drawn tick of a pointed row.
    enum HandMarks {
        /// Pen width of the tick.
        static let lineWidth: CGFloat = 2
        /// The tick is drawn a little smaller than the 28pt pointing circle it replaces.
        static let tickSize: CGFloat = 26
    }
}
