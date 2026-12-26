import SwiftUI

/// A loop drawn by hand around something to point at it, from the validated path in a 100 by 70
/// box stretched to the rectangle it is given. The pen starts top left and overshoots its start,
/// as a quick circling does; a fixed path so Android redraws exactly the same loop.
struct HandRing: Shape {
    func path(in rect: CGRect) -> Path {
        let unit = CGAffineTransform(translationX: rect.minX, y: rect.minY)
            .scaledBy(x: rect.width / Self.box.width, y: rect.height / Self.box.height)
        var path = Path()
        path.move(to: CGPoint(x: 14, y: 12))
        path.addCurve(to: CGPoint(x: 91, y: 13), control1: CGPoint(x: 32, y: 1), control2: CGPoint(x: 76, y: 0))
        path.addCurve(to: CGPoint(x: 78, y: 63), control1: CGPoint(x: 103, y: 26), control2: CGPoint(x: 99, y: 55))
        path.addCurve(to: CGPoint(x: 4, y: 47), control1: CGPoint(x: 52, y: 72), control2: CGPoint(x: 12, y: 68))
        path.addCurve(to: CGPoint(x: 38, y: 5), control1: CGPoint(x: -2, y: 28), control2: CGPoint(x: 12, y: 9))
        return path.applying(unit)
    }

    private static let box = CGSize(width: 100, height: 70)
}

#Preview {
    HandRing()
        .stroke(Color.handMark, style: StrokeStyle(lineWidth: DesignTokens.YearGrid.ringLineWidth, lineCap: .round))
        .frame(width: 100, height: 80)
        .padding()
        .background(Color.appBackground)
}
