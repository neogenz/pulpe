import Foundation

extension Array where Element: Equatable {
    /// A failed write puts back only its own row, and only while the row still holds what that
    /// write left: a snapshot of the whole list would also undo a tap that succeeded meanwhile.
    func undoing(_ flip: (original: Element, written: Element)?) -> [Element] {
        guard let flip else { return self }
        return map { $0 == flip.written ? flip.original : $0 }
    }
}
