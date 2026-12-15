import SwiftUI
import WidgetKit

struct YearOverviewWidget: Widget {
    let kind = "YearOverviewWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: YearOverviewProvider()) { entry in
            YearOverviewWidgetView(entry: entry)
                .environment(\.locale, AppLocale.currentUILocale)
        }
        .configurationDisplayName("12 prochains mois")
        .description("Le disponible du mois en cours et des 11 suivants")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

#Preview("Small", as: .systemSmall) {
    YearOverviewWidget()
} timeline: {
    YearOverviewEntry.preview
}

#Preview("Medium", as: .systemMedium) {
    YearOverviewWidget()
} timeline: {
    YearOverviewEntry.preview
}

#Preview("Large", as: .systemLarge) {
    YearOverviewWidget()
} timeline: {
    YearOverviewEntry.preview
}
