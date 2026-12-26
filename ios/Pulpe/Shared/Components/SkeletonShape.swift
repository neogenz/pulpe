import SwiftUI

// MARK: - Skeleton Building Blocks

/// Configurable rounded rectangle placeholder for skeleton loading states. `width` is the most it
/// takes: a bar that insisted on it pushed the whole page past the edge of a narrow pane.
struct SkeletonShape: View {
    var width: CGFloat?
    var height: CGFloat = 16
    var cornerRadius: CGFloat = DesignTokens.CornerRadius.sm

    var body: some View {
        RoundedRectangle(cornerRadius: cornerRadius)
            .fill(Color.skeletonPlaceholder)
            .frame(idealWidth: width, maxWidth: width)
            .frame(height: height)
            .accessibilityHidden(true)
    }
}

/// A line of text on its way, in the text's own font: the row keeps its height when the words land.
struct SkeletonLine: View {
    let font: Font
    var width: CGFloat?

    var body: some View {
        Text(verbatim: " ")
            .font(font)
            .frame(idealWidth: width, maxWidth: width ?? .infinity)
            .overlay {
                RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.sm)
                    .fill(Color.skeletonPlaceholder)
                    .padding(.vertical, DesignTokens.Spacing.xxs)
            }
            .accessibilityHidden(true)
    }
}

/// A falling line for a curve on its way: a filled block would weigh more than the curve does.
struct SkeletonCurve: View {
    var body: some View {
        CurveShape()
            .stroke(
                Color.skeletonPlaceholder,
                style: StrokeStyle(lineWidth: DesignTokens.Skeleton.curveWidth, lineCap: .round, lineJoin: .round)
            )
            // The round caps stay inside the width given.
            .padding(.horizontal, DesignTokens.Skeleton.curveWidth / 2)
            .accessibilityHidden(true)
    }

    private struct CurveShape: Shape {
        func path(in rect: CGRect) -> Path {
            Path { path in
                path.move(to: CGPoint(x: rect.minX, y: rect.minY + rect.height * 0.2))
                path.addCurve(
                    to: CGPoint(x: rect.maxX, y: rect.minY + rect.height * 0.75),
                    control1: CGPoint(x: rect.midX, y: rect.minY + rect.height * 0.2),
                    control2: CGPoint(x: rect.midX, y: rect.minY + rect.height * 0.75)
                )
            }
        }
    }
}

/// Circle placeholder for avatar/icon skeletons
struct SkeletonCircle: View {
    var size: CGFloat = 40

    var body: some View {
        Circle()
            .fill(Color.skeletonPlaceholder)
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

/// Common list row skeleton: circle + two text lines
struct SkeletonRow: View {
    var body: some View {
        HStack(spacing: DesignTokens.Spacing.md) {
            SkeletonCircle(size: DesignTokens.IconSize.listRow)

            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
                SkeletonShape(width: 120, height: 14)
                SkeletonShape(width: 80, height: 11)
            }

            Spacer()

            SkeletonShape(width: 70, height: 14)
        }
    }
}
