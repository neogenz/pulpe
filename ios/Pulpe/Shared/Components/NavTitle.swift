import SwiftUI

/// A screen's title in the brand face with a caption under it, for the middle of the navigation
/// bar (`ToolbarItem(placement: .principal)`): the system title carries no caption.
struct NavTitle: View {
    let title: String
    var caption: String?

    var body: some View {
        VStack(spacing: DesignTokens.Spacing.none) {
            Text(title)
                .font(PulpeTypography.navTitle)
                .foregroundStyle(Color.textPrimary)
            if let caption {
                Text(caption)
                    .font(PulpeTypography.captionRegular)
                    .foregroundStyle(Color.textSecondary)
            }
        }
        .lineLimit(1)
        .minimumScaleFactor(DesignTokens.TextScale.compact)
        // The bar can offer less height than the two lines need (seen on a month opened before its
        // data was loaded), and the scale factor then shrank the title to 80 %. Only width may.
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

#Preview {
    NavTitle(title: "Novembre", caption: "25 oct. au 24 nov.")
        .padding()
        .background(Color.appBackground)
}
