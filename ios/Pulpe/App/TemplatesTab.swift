import SwiftUI

struct TemplatesTab: View {
    @Environment(AppState.self) private var appState
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @State private var selectedTemplateId: String?
    @State private var list: TemplateListViewModel

    init(templateService: any TemplateServicing = TemplateService.shared) {
        _list = State(initialValue: TemplateListViewModel(templateService: templateService))
    }

    var body: some View {
        @Bindable var state = appState

        Group {
            // The open iPhone Duo keeps the models beside the lines of the one opened.
            if horizontalSizeClass == .regular {
                ListBesideDetail(path: $state.templatePath) {
                    TemplateListView(selectedTemplateId: $selectedTemplateId, viewModel: list)
                        .ignoresForeignKeyboardInset()
                } detail: {
                    Group {
                        if let selectedTemplateId {
                            TemplateDetailsView(
                                templateId: selectedTemplateId, listedName: listedName(of: selectedTemplateId)
                            )
                                .id(selectedTemplateId)
                                .accessibilityIdentifier("templateDetailsRoot")
                                .ignoresForeignKeyboardInset()
                        } else {
                            DetailPlaceholder(isLoading: list.isAwaitingFirstLoad) { TemplateDetailsSkeletonView() }
                                .ignoresForeignKeyboardInset()
                        }
                    }
                    .tabAccountItems(
                        isShown: selectedTemplateId != nil || list.isAwaitingFirstLoad,
                        showsAmountsToggle: selectedTemplateId != nil
                    )
                    .accountDestination()
                }
            } else {
                NavigationStack(path: $state.templatePath) {
                    TemplateListView(viewModel: list)
                        .pulpeRootBottomInset()
                        .pulpeStatusBarBlur()
                        .ignoresForeignKeyboardInset()
                        .navigationDestination(for: TemplateDestination.self) { destination in
                            switch destination {
                            case .details(let templateId):
                                TemplateDetailsView(templateId: templateId, listedName: listedName(of: templateId))
                                    .accessibilityIdentifier("templateDetailsRoot")
                                    .ignoresForeignKeyboardInset()
                                    // Unfolding the Duo keeps this model beside the list.
                                    .onAppear { selectedTemplateId = templateId }
                            }
                        }
                        .accountDestination()
                }
            }
        }
        // A model pushed on the list would stack a copy on the one shown beside it; folding
        // keeps the model that was open beside the list, now pushed on it.
        .onChange(of: horizontalSizeClass) { oldClass, newClass in
            appState.templatePath = NavigationPath()
            if oldClass == .regular, newClass == .compact, let selectedTemplateId {
                appState.templatePath.append(TemplateDestination.details(templateId: selectedTemplateId))
            }
        }
    }

    private func listedName(of templateId: String) -> String? {
        list.templates.first { $0.id == templateId }?.name
    }
}
