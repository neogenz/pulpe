import SwiftUI
import VariableBlur

/// Progressive blur over the top edge of scrolling content.
/// Uses VariableBlurView (same private API Apple uses in Music/Photos)
/// for real gaussian blur that fades from max to zero — works on any background.
struct ProgressiveBlurEdge: View {
    let height: CGFloat

    var body: some View {
        VariableBlurView(maxBlurRadius: 8, direction: .blurredTopClearBottom)
            .frame(height: height)
            .allowsHitTesting(false)
    }
}

#Preview {
    ScrollView {
        VStack(spacing: 0) {
            ForEach(0..<20, id: \.self) { i in
                Text("Row \(i)")
                    .frame(maxWidth: .infinity)
                    .padding()
                    .background(Color(hue: Double(i) / 20, saturation: 0.3, brightness: 0.9))
            }
        }
    }
    .overlay(alignment: .top) { ProgressiveBlurEdge(height: 60) }
}
