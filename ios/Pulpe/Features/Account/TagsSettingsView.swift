import SwiftUI

struct TagsSettingsView: View {
    @State private var viewModel: TagsSettingsViewModel

    init(service: any TagServicing = TagService.shared) {
        _viewModel = State(initialValue: TagsSettingsViewModel(service: service))
    }

    var body: some View {
        Group {
            if viewModel.isLoading {
                LoadingView(message: AppLocale.string("Chargement de tes tags..."))
            } else if let error = viewModel.error {
                ErrorView(error: error) {
                    await viewModel.load()
                }
            } else if viewModel.tags.isEmpty {
                PulpeEmptyState(
                    systemImage: "tag",
                    title: AppLocale.string("Aucun tag personnel"),
                    message: AppLocale.string("Les tags créés sur le web apparaîtront ici.")
                )
            } else {
                tagsList
            }
        }
        // Only the list draws its own large title; loading, error and empty keep the bar's.
        .barTitle(
            verbatim: viewModel.tags.isEmpty ? AppLocale.string("Mes tags") : "",
            backTitle: AppLocale.string("Mes tags")
        )
        .task {
            await viewModel.load()
        }
    }

    private var tagsList: some View {
        List {
            PageHeader(title: AppLocale.string("Mes tags")).listRow()

            Section {
                ForEach(viewModel.sortedTags) { tag in
                    Text(tag.name)
                        .font(PulpeTypography.tagRowName)
                        .accessibilityLabel("Tag \(tag.name)")
                }
            } header: {
                SettingsSectionHeader(text: viewModel.countLabel)
            } footer: {
                Text("""
                    Tu crées et renommes tes tags sur le web. Sur l'iPhone, tu les choisis \
                    quand tu ajoutes une dépense ou modifies une prévision.
                    """)
                    .font(PulpeTypography.footnote)
                    .foregroundStyle(Color.textSecondary)
            }
            .listRowSettingsBackground()
        }
        .scrollContentBackground(.hidden)
        .pulpeBackground()
        .listStyle(.insetGrouped)
        .toolbar(removing: .title)
    }
}

// MARK: - ViewModel

@Observable @MainActor
final class TagsSettingsViewModel {
    private(set) var tags: [Tag] = []
    private(set) var isLoading = true
    private(set) var error: Error?

    private let service: any TagServicing

    init(service: any TagServicing = TagService.shared) {
        self.service = service
    }

    var countLabel: String {
        tags.count == 1
            ? AppLocale.string("1 tag personnel")
            : AppLocale.string("\(tags.count) tags personnels")
    }

    var sortedTags: [Tag] {
        tags.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    func load() async {
        isLoading = true
        error = nil
        defer { isLoading = false }

        do {
            tags = try await service.getAll()
        } catch is CancellationError {
            return
        } catch {
            tags = []
            self.error = error
        }
    }
}
