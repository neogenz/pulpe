import SwiftUI

/// A screen's title in the brand face with a caption under it, for the middle of the navigation
/// bar: the system title carries no caption. Screens set it through `barTitle`.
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

extension View {
    /// Names a screen in the middle of its bar, in the brand face, with an optional caption under it.
    /// The one way to title a sheet or a pushed page: SwiftLint refuses `.navigationTitle`, which
    /// writes in the system face.
    func barTitle(_ key: String.LocalizationValue) -> some View {
        modifier(BarTitle(title: { AppLocale.string(key, locale: $0) }))
    }

    /// An empty title shows nothing and keeps its line. `backTitle` is what the next page's back button
    /// reads when the bar writes something shorter (« Décembre » for « Décembre 2026 »).
    func barTitle(
        verbatim title: String,
        caption: String? = nil,
        backTitle: String? = nil,
        identifier: String? = nil
    ) -> some View {
        modifier(BarTitle(title: { _ in title }, caption: caption, backTitle: backTitle, identifier: identifier))
    }

    /// Names a page whose own `PageHeader` already writes the title: the bar keeps the name for
    /// the next page's back button only.
    func pageTitleInHeader(_ key: String.LocalizationValue) -> some View {
        modifier(PageTitleInHeader { AppLocale.string(key, locale: $0) })
    }

    func pageTitleInHeader(verbatim title: String) -> some View {
        modifier(PageTitleInHeader { _ in title })
    }
}

// `.navigationTitle` is the one SwiftUI surface that ignores `\.locale` (measured on iOS 26.5,
// FB16124687): both modifiers below resolve their key against the environment themselves.
private struct BarTitle: ViewModifier {
    @Environment(\.locale) private var locale
    let title: (Locale) -> String
    var caption: String?
    var backTitle: String?
    var identifier: String?

    func body(content: Content) -> some View {
        let title = title(locale)
        content
            .navigationTitle(Text(verbatim: backTitle ?? title))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                // Even without a title: the bar would draw `backTitle` in the system font, and on the
                // folded iPhone Duo, whose buttons sit beside it, it has no height until one comes.
                ToolbarItem(placement: .principal) {
                    NavTitle(title: title.isEmpty ? " " : title, caption: title.isEmpty ? nil : caption)
                        .ifLet(identifier) { view, id in view.accessibilityIdentifier(id) }
                        .accessibilityHidden(title.isEmpty)
                }
            }
    }
}

private struct PageTitleInHeader: ViewModifier {
    @Environment(\.locale) private var locale
    let title: (Locale) -> String

    func body(content: Content) -> some View {
        content
            .navigationTitle(Text(verbatim: title(locale)))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar(removing: .title)
    }
}

#Preview {
    NavTitle(title: "Novembre", caption: "25 oct. au 24 nov.")
        .padding()
        .background(Color.appBackground)
}
