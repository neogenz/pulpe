import SwiftUI

struct TagsSettingsView: View {
    @State private var viewModel: TagsSettingsViewModel

    init(service: any TagServicing = TagService.shared) {
        _viewModel = State(initialValue: TagsSettingsViewModel(service: service))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
            if viewModel.isLoading {
                header
                LoadingView(message: AppLocale.string("Chargement de tes tags..."))
            } else if let error = viewModel.error {
                header
                ErrorView(error: error) {
                    await viewModel.load()
                }
            } else {
                tagsPage
            }
        }
        .background { Color.appBackground.ignoresSafeArea() }
        .pageTitleInHeader("Mes tags")
        .task {
            await viewModel.load()
        }
    }

    private var header: some View {
        PageHeader(title: AppLocale.string("Mes tags"))
            .padding(.top, DesignTokens.Spacing.sm)
    }

    private var tagsPage: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxl) {
                header
                if viewModel.tags.isEmpty {
                    PulpeEmptyState(
                        systemImage: "tag",
                        title: AppLocale.string("Aucun tag personnel"),
                        message: AppLocale.string("Les tags créés sur le web apparaîtront ici.")
                    )
                } else {
                    tagsGroup
                        .padding(.horizontal, DesignTokens.Spacing.lg)
                }
            }
            .padding(.bottom, DesignTokens.Spacing.xxl)
        }
    }

    private var tagsGroup: some View {
        SettingsGroup(
            header: viewModel.countLabel,
            footer: AppLocale.string("""
                Tu crées et renommes tes tags sur le web. Sur l'iPhone, tu les choisis \
                quand tu ajoutes une dépense ou modifies une prévision.
                """)
        ) {
            ForEach(viewModel.sortedTags) { tag in
                if tag.id != viewModel.sortedTags.first?.id {
                    FormRowDivider()
                }
                Text(tag.name)
                    .font(PulpeTypography.tagRowName)
                    .foregroundStyle(Color.textPrimary)
                    .frame(maxWidth: .infinity, minHeight: DesignTokens.ListRow.formRowHeight, alignment: .leading)
                    .accessibilityLabel("Tag \(tag.name)")
            }
        }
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
