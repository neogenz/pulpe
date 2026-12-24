import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

struct CurrencySettingView: View {
    enum ConverterField: Hashable {
        case input
    }

    fileprivate struct ConverterValueRowModel {
        var title: String
        var caption: String?
        var currency: SupportedCurrency
        var isOutput: Bool
        var inputAccessibilityLabel: String?
    }

    var converterFocus: FocusState<ConverterField?>.Binding

    @Environment(AppState.self) private var appState
    @Environment(UserSettingsStore.self) private var userSettingsStore
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var viewModel = CurrencySettingViewModel()
    @State private var submitSuccessTrigger = false
    @State private var isConverterExpanded = false
    @State private var pendingCurrency: SupportedCurrency?
    @State private var saveCurrencyTask: Task<Void, Never>?
    @State private var saveSelectorToggleTask: Task<Void, Never>?

    var body: some View {
        SettingsGroup(
            header: AppLocale.string("Devise"),
            footer: AppLocale.string("""
                Activé, un choix de devise apparaît à côté du montant quand tu ajoutes une dépense \
                ou un revenu. Pulpe convertit au cours du jour.
                """)
        ) {
            currencyPicker
            FormRowDivider()
            currencySelectorToggle
            FormRowDivider()
            converterDisclosure
        }
        .sensoryFeedback(.success, trigger: submitSuccessTrigger)
        // PUL-205: alert (not action sheet) confirming the flip before it
        // persists — the copy makes explicit that amounts are not converted.
        .alert(
            "Afficher tes montants en \(pendingCurrency?.rawValue ?? "") ?",
            isPresented: isCurrencyConfirmationPresented,
            presenting: pendingCurrency
        ) { currency in
            Button("Garder \(userSettingsStore.currency.rawValue)", role: .cancel) {}
            Button("Afficher en \(currency.rawValue)") { applyCurrencyChange(to: currency) }
        } message: { currency in
            Text("""
                Rien n'est converti : 100 reste 100, affiché en \(currency.symbol). \
                Seul le symbole change.
                """)
        }
        .onChange(of: userSettingsStore.currency) { _, newValue in
            viewModel.syncCurrency(newValue)
            if isConverterExpanded {
                viewModel.reloadRate()
            }
        }
        .onChange(of: isConverterExpanded) { _, expanded in
            if expanded {
                viewModel.reloadRate()
            } else {
                converterFocus.wrappedValue = nil
            }
        }
        .task {
            viewModel.syncCurrency(userSettingsStore.currency)
        }
    }

    // MARK: - Currency Picker

    private var currencyPicker: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            SegmentedPicker(
                selection: Binding(
                    get: { viewModel.selectedCurrency },
                    set: { newValue in
                        guard newValue != viewModel.selectedCurrency else { return }
                        // Stage the flip behind the PUL-205 confirmation alert.
                        // Cancelling leaves the picker on the current currency
                        // since this binding's `get` was never changed.
                        pendingCurrency = newValue
                    }
                ),
                title: nil
            ) { currency in
                Text(verbatim: "\(currency.rawValue) · \(currency.nativeName)")
            }

            Text("Tous tes montants s'affichent dans cette devise.")
                .font(PulpeTypography.caption)
                .foregroundStyle(Color.onSurfaceVariant)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, DesignTokens.Spacing.md)
    }

    // MARK: - Currency Selector Toggle

    private var currencySelectorToggle: some View {
        Toggle(isOn: Binding(
            get: { userSettingsStore.showCurrencySelector },
            set: { newValue in
                saveSelectorToggleTask?.cancel()
                saveSelectorToggleTask = Task(name: "CurrencySetting.saveSelectorToggle") {
                    await persistSelectorToggle(newValue)
                }
            }
        )) {
            Text("Saisir dans une autre devise")
                .font(PulpeTypography.rowTitle)
        }
        .tint(Color.pulpePrimary)
        .frame(minHeight: DesignTokens.ListRow.formRowHeight)
        .accessibilityLabel("Saisir dans une autre devise")
        .accessibilityHint(
            "Active pour pouvoir entrer une dépense en EUR ou CHF, peu importe ta devise principale."
        )
    }

    // MARK: - Currency Change Confirmation (PUL-205)

    /// Bridges the `SupportedCurrency?` pending state to the `Bool` binding the
    /// alert needs: present while a value is staged, clear it on dismissal.
    private var isCurrencyConfirmationPresented: Binding<Bool> {
        Binding(
            get: { pendingCurrency != nil },
            set: { if !$0 { pendingCurrency = nil } }
        )
    }

    private func applyCurrencyChange(to newValue: SupportedCurrency) {
        let previousCurrency = viewModel.selectedCurrency
        withAnimation(.snappy(duration: DesignTokens.Animation.fast)) {
            viewModel.selectedCurrency = newValue
        }
        viewModel.applyConverterBase(newValue)
        if isConverterExpanded {
            viewModel.reloadRate()
        }
        saveCurrencyTask?.cancel()
        saveCurrencyTask = Task(name: "CurrencySetting.saveCurrency") {
            await persistCurrencyChange(from: previousCurrency, to: newValue)
        }
    }

    // MARK: - Persistence

    private func persistCurrencyChange(from: SupportedCurrency, to: SupportedCurrency) async {
        await viewModel.save(using: userSettingsStore)
        guard !Task.isCancelled else { return }
        if userSettingsStore.error == nil {
            // Action event only — the person property `$set` is handled by
            // `CurrencyAnalyticsSyncModifier` observing the store directly.
            AnalyticsService.shared.capture(.currencyChanged, properties: [
                "from": from.rawValue,
                "to": to.rawValue
            ])
            submitSuccessTrigger.toggle()
            let successMessage = AppLocale.string(
                "Affichage en \(to.symbol). Tes montants gardent leur valeur."
            )
            appState.toastManager.show(successMessage, type: .success)
            announceForVoiceOver(successMessage)
            // Reload widget timelines so they stop rendering the previous currency.
            await WidgetDataSyncService.shared.syncAll(
                payDayOfMonth: userSettingsStore.payDayOfMonth,
                currency: userSettingsStore.currency
            )
        } else {
            let errorMessage = AppLocale.string("Erreur lors de la sauvegarde")
            appState.toastManager.show(errorMessage, type: .error)
            announceForVoiceOver(errorMessage)
        }
    }

    private func persistSelectorToggle(_ newValue: Bool) async {
        await userSettingsStore.updateShowCurrencySelector(newValue)
        guard !Task.isCancelled else { return }
        if userSettingsStore.error == nil {
            // See `persistCurrencyChange`: person property sync lives in
            // `CurrencyAnalyticsSyncModifier`, this only fires the action event.
            AnalyticsService.shared.capture(.currencySelectorToggled, properties: [
                "enabled": newValue
            ])
            submitSuccessTrigger.toggle()
            let successMessage = AppLocale.string("Préférence enregistrée")
            appState.toastManager.show(successMessage, type: .success)
            announceForVoiceOver(successMessage)
        } else {
            let errorMessage = AppLocale.string("Erreur lors de la sauvegarde")
            appState.toastManager.show(errorMessage, type: .error)
            announceForVoiceOver(errorMessage)
        }
    }

    private func announceForVoiceOver(_ message: String) {
        #if canImport(UIKit)
        UIAccessibility.post(notification: .announcement, argument: message)
        #endif
    }
}

// MARK: - Converter

extension CurrencySettingView {
    var converterDisclosure: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.none) {
            converterHeader
            if isConverterExpanded { converterContent }
        }
    }

    private var converterHeader: some View {
        Button {
            withAnimation(reduceMotion ? nil : DesignTokens.Animation.smoothEaseInOut) { isConverterExpanded.toggle() }
        } label: {
            HStack(spacing: DesignTokens.Spacing.sm) {
                Image(systemName: "arrow.left.arrow.right.circle")
                    .foregroundStyle(Color.onSurfaceVariant)
                    .symbolEffect(.pulse, options: .repeating.speed(0.35), isActive: viewModel.isLoadingRate)
                    .accessibilityHidden(true)
                Text("Convertisseur")
                    .font(PulpeTypography.rowTitle)
                    .keepsWordsWhole(in: AppLocale.string("Convertisseur"))
                    .foregroundStyle(Color.textPrimary)
                Spacer()
                RowChevron()
                    .rotationEffect(.degrees(isConverterExpanded ? 90 : 0))
            }
            .frame(minHeight: DesignTokens.ListRow.formRowHeight)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityValue(isConverterExpanded ? AppLocale.string("ouvert") : AppLocale.string("fermé"))
        .accessibilityHint(
            isConverterExpanded
                ? AppLocale.string("Appuie pour réduire") : AppLocale.string("Appuie pour développer")
        )
    }

    private var converterContent: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
            Text(
                "« Depuis » reprend la devise du compte ; « Vers » affiche l’équivalent calculé."
            )
            .font(PulpeTypography.caption2)
            .foregroundStyle(Color.textTertiary)
            .fixedSize(horizontal: false, vertical: true)

            converterInputRow
                .animation(
                    reduceMotion ? nil : DesignTokens.Animation.gentleSpring,
                    value: viewModel.sourceCurrency
                )

            converterOutputRow
                .animation(
                    reduceMotion ? nil : DesignTokens.Animation.gentleSpring,
                    value: viewModel.targetCurrency
                )

            rateFooter
        }
        .padding(.top, DesignTokens.Spacing.xs)
        .padding(.bottom, DesignTokens.Spacing.md)
    }

    fileprivate var converterInputRow: some View {
        converterValueRow(
            ConverterValueRowModel(
                title: AppLocale.string("Depuis"),
                caption: nil,
                currency: viewModel.sourceCurrency,
                isOutput: false,
                inputAccessibilityLabel: AppLocale.string("Depuis \(viewModel.sourceCurrency.nativeName)")
            )
        ) {
            TextField(
                "0",
                text: $viewModel.converterInput,
                prompt: Text(verbatim: "0").foregroundStyle(Color.textTertiary)
            )
                .keyboardType(.decimalPad)
                .focused(converterFocus, equals: .input)
                .font(PulpeTypography.title3.weight(.semibold))
                .monospacedDigit()
                .minimumScaleFactor(DesignTokens.TextScale.floor)
                .multilineTextAlignment(.trailing)
                .tint(Color.pulpePrimary)
        }
    }

    fileprivate var converterOutputRow: some View {
        converterValueRow(
            ConverterValueRowModel(
                title: AppLocale.string("Vers"),
                caption: AppLocale.string("Calcul automatique"),
                currency: viewModel.targetCurrency,
                isOutput: true,
                inputAccessibilityLabel: nil
            )
        ) {
            Text(viewModel.convertedAmount)
                .font(PulpeTypography.title3.weight(.semibold))
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(DesignTokens.TextScale.floor)
                .foregroundStyle(Color.textPrimary)
                .contentTransition(.numericText())
                .frame(maxWidth: .infinity, alignment: .trailing)
        }
    }

    @ViewBuilder
    fileprivate func converterValueRow<Content: View>(
        _ model: ConverterValueRowModel,
        @ViewBuilder valueContent: () -> Content
    ) -> some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.xxs) {
                Text(model.title)
                    .font(PulpeTypography.caption)
                    .foregroundStyle(Color.onSurfaceVariant)
                if let caption = model.caption {
                    Text(caption)
                        .font(PulpeTypography.caption2)
                        .foregroundStyle(Color.textTertiary)
                }
            }

            HStack(spacing: DesignTokens.Spacing.md) {
                valueContent()
                Text(model.currency.compactLabel)
                    .font(PulpeTypography.labelMedium)
                    .foregroundStyle(Color.onSurfaceVariant)
            }
            .padding(DesignTokens.Spacing.md)
            .background(Color.surfaceContainerLow, in: RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.sm))
            .overlay {
                RoundedRectangle(cornerRadius: DesignTokens.CornerRadius.sm)
                    .strokeBorder(Color.onSurfaceVariant.opacity(0.22), lineWidth: DesignTokens.BorderWidth.thin)
            }
        }
        .modifier(
            ConverterRowAccessibilityModifier(
                isOutput: model.isOutput,
                inputCombinedLabel: model.inputAccessibilityLabel,
                outputCurrencyName: model.currency.nativeName,
                amountDescription: model.isOutput ? viewModel.convertedAmount : nil
            )
        )
    }

    @ViewBuilder
    fileprivate var rateFooter: some View {
        if viewModel.isLoadingRate {
            HStack(alignment: .center, spacing: DesignTokens.Spacing.sm) {
                ProgressView()
                Text("Récupération du cours du jour…")
                    .font(PulpeTypography.caption)
                    .foregroundStyle(Color.onSurfaceVariant)
            }
            .accessibilityLabel("Récupération du cours de change en cours")
        } else if viewModel.rateFetchFailed {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                HStack(alignment: .top, spacing: DesignTokens.Spacing.sm) {
                    Image(systemName: "chart.line.downtrend.xyaxis")
                        .font(PulpeTypography.listRowTitle)
                        .foregroundStyle(Color.textTertiary)
                    Text("""
                        Impossible de récupérer le cours du jour. \
                        Tes montants déjà enregistrés restent intacts.
                        """)
                        .font(PulpeTypography.caption)
                        .foregroundStyle(Color.onSurfaceVariant)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Button {
                    viewModel.reloadRate()
                } label: {
                    Text("Réessayer")
                        .font(PulpeTypography.labelMedium)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .foregroundStyle(Color.pulpePrimary)
                .textLinkButtonStyle()
            }
        } else if let rateInfo = viewModel.rateInfo {
            Text(rateInfo)
                .font(PulpeTypography.caption)
                .foregroundStyle(Color.onSurfaceVariant)
        }
    }
}

// MARK: - Accessibility

private struct ConverterRowAccessibilityModifier: ViewModifier {
    let isOutput: Bool
    let inputCombinedLabel: String?
    let outputCurrencyName: String
    let amountDescription: String?

    @ViewBuilder
    func body(content: Content) -> some View {
        if isOutput {
            content
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(AppLocale.string("Équivalent \(outputCurrencyName)"))
                .accessibilityValue(amountDescription ?? "—")
                .accessibilityHint(AppLocale.string("Montant calculé automatiquement, non modifiable."))
        } else {
            content
                .accessibilityElement(children: .combine)
                .accessibilityLabel(inputCombinedLabel ?? "")
        }
    }
}

#Preview {
    @Previewable @FocusState var converterFocus: CurrencySettingView.ConverterField?
    ScrollView {
        CurrencySettingView(converterFocus: $converterFocus)
    }
    .background(Color.appBackground)
    .environment(AppState())
    .environment(UserSettingsStore())
}
