import SwiftUI

/// The tick of a pointed row: one stroke drawn by hand, from the validated path in a 24-unit box,
/// scaled to the rectangle it is given. A fixed path rather than a wobble filter, so Android
/// redraws exactly the same line.
struct HandTick: Shape {
    func path(in rect: CGRect) -> Path {
        let unit = CGAffineTransform(translationX: rect.minX, y: rect.minY)
            .scaledBy(x: rect.width / Self.box, y: rect.height / Self.box)
        var path = Path()
        path.move(to: CGPoint(x: 5.6, y: 12.7))
        path.addCurve(to: CGPoint(x: 9.9, y: 18.4), control1: CGPoint(x: 7, y: 14), control2: CGPoint(x: 8.6, y: 16))
        path.addCurve(
            to: CGPoint(x: 19.4, y: 5.6),
            control1: CGPoint(x: 12.2, y: 13.4),
            control2: CGPoint(x: 15.3, y: 9.2)
        )
        return path.applying(unit)
    }

    private static let box: CGFloat = 24
}

extension Shape {
    /// The pen of the hand marks: round-capped line in `handMark`.
    func handMarkStroke() -> some View {
        stroke(
            Color.handMark,
            style: StrokeStyle(lineWidth: DesignTokens.HandMarks.lineWidth, lineCap: .round, lineJoin: .round)
        )
    }
}

#Preview {
    HandTick()
        .handMarkStroke()
        .frame(width: DesignTokens.HandMarks.tickSize, height: DesignTokens.HandMarks.tickSize)
        .padding()
        .background(Color.appBackground)
}
