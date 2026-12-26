import SwiftUI

// MARK: - Custom Environment Values
// `@Entry` replaces manual EnvironmentKey (Xcode 16+).

extension EnvironmentValues {
    @Entry var amountsHidden: Bool = false
}

// MARK: - Sensitive Amount Modifier

private struct SensitiveAmountModifier: ViewModifier {
    let applies: Bool
    @Environment(\.amountsHidden) private var amountsHidden

    func body(content: Content) -> some View {
        let hidden = amountsHidden && applies
        content
            .blur(radius: hidden ? DesignTokens.Blur.sensitiveAmount : 0)
            .accessibilityHidden(hidden)
            .animation(.easeInOut(duration: DesignTokens.Animation.fast), value: hidden)
    }
}

extension View {
    /// Blur this view when amounts are hidden (shake-to-hide feature)
    /// `applies: false` for a view that carries no amount.
    func sensitiveAmount(_ applies: Bool = true) -> some View {
        modifier(SensitiveAmountModifier(applies: applies))
    }
}

// MARK: - Shake Gesture Detection

/// Invisible UIViewControllerRepresentable that stays first responder to receive motion events.
/// Motion events (shake) are delivered to the first responder and forwarded up the responder chain.
/// Without an active first responder, UIKit silently drops shake events — this VC ensures one always exists.
/// It re-claims first responder after returning from background via UIScene.didActivateNotification.
private struct ShakeDetectorRepresentable: UIViewControllerRepresentable {
    let action: () -> Void

    func makeUIViewController(context: Context) -> ShakeDetectorViewController {
        ShakeDetectorViewController(action: action)
    }

    func updateUIViewController(_ uiViewController: ShakeDetectorViewController, context: Context) {
        uiViewController.action = action
    }
}

private class ShakeDetectorViewController: UIViewController {
    var action: () -> Void
    private var activationObserver: NSObjectProtocol?

    init(action: @escaping () -> Void) {
        self.action = action
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    override var canBecomeFirstResponder: Bool { true }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        claimFirstResponderIfNeeded()

        // Re-claim first responder when app returns from background —
        // UIKit may have dropped the first responder during the transition.
        activationObserver = NotificationCenter.default.addObserver(
            forName: UIScene.didActivateNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated {
                self?.claimFirstResponderIfNeeded()
            }
        }
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        if let observer = activationObserver {
            NotificationCenter.default.removeObserver(observer)
            activationObserver = nil
        }
    }

    override func motionEnded(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {
        guard motion == .motionShake else {
            super.motionEnded(motion, with: event)
            return
        }
        action()
    }

    /// Only become first responder if nobody else holds it (avoids stealing keyboard focus)
    private func claimFirstResponderIfNeeded() {
        guard !isFirstResponder,
              view?.window?.findFirstResponder() == nil
        else { return }
        becomeFirstResponder()
    }
}

private extension UIView {
    /// Walk the view hierarchy to find the current first responder, if any
    func findFirstResponder() -> UIResponder? {
        if isFirstResponder { return self }
        for subview in subviews {
            if let responder = subview.findFirstResponder() {
                return responder
            }
        }
        return nil
    }
}

extension View {
    /// Detect device shake gesture
    func onShake(perform action: @escaping () -> Void) -> some View {
        background(ShakeDetectorRepresentable(action: action))
    }
}

extension View {
    /// Apply modifier if value is not nil
    @ViewBuilder
    func ifLet<T, Content: View>(_ value: T?, transform: (Self, T) -> Content) -> some View {
        if let value {
            transform(self, value)
        } else {
            self
        }
    }

    /// Apply loading overlay
    func loadingOverlay(_ isLoading: Bool, message: String? = nil) -> some View {
        overlay {
            LoadingOverlay(isLoading: isLoading, message: message)
        }
    }

    /// Standard content card styling: spacing + flat surface background.
    func pulpeCard() -> some View {
        self
            .padding(DesignTokens.Spacing.lg)
            .pulpeCardBackground()
    }

    /// DA-compliant section header styling
    func pulpeSectionHeader() -> some View {
        self
            .font(PulpeTypography.headline)
            .foregroundStyle(Color.textPrimary)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// Unified app background: neutral system background to let glass cards and hero card stand out
    func pulpeBackground() -> some View {
        modifier(PulpeBackgroundModifier())
    }

    /// Applied to an action menu's content so each row's SF Symbol matches its
    /// own title colour. `PulpeApp` tints the whole app `Color.pulpePrimary`,
    /// and SwiftUI paints menu icons with that tint while leaving titles at the
    /// label colour — green pictos next to black text. A row that carries its
    /// own colour (`DeleteMenuButton`) overrides this with a nearer `.tint`.
    ///
    /// Not for selection menus: a tinted `checkmark` is the system convention
    /// there, and neutralising it would read as "nothing selected".
    func pulpeMenuContent() -> some View {
        tint(Color.textPrimary)
    }
}

// MARK: - Background Modifiers

private struct PulpeBackgroundModifier: ViewModifier {
    func body(content: Content) -> some View {
        content.background {
            Color.appBackground.ignoresSafeArea()
        }
    }
}

// MARK: - Keyboard Extensions

extension View {
    /// Dismiss keyboard when tapping outside text fields.
    /// Uses a UIKit gesture recognizer that does not cancel touches in the view,
    /// avoiding gesture disambiguation delays with TextFields.
    func dismissKeyboardOnTap() -> some View {
        background(KeyboardDismissView())
    }
}

private struct KeyboardDismissView: UIViewRepresentable {
    func makeUIView(context: Context) -> UIView {
        let view = UIView()
        view.backgroundColor = .clear
        let tap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.dismiss))
        tap.cancelsTouchesInView = false
        view.addGestureRecognizer(tap)
        return view
    }

    func updateUIView(_ uiView: UIView, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator() }

    @MainActor final class Coordinator {
        @objc func dismiss() {
            UIApplication.shared.sendAction(
                #selector(UIResponder.resignFirstResponder),
                to: nil,
                from: nil,
                for: nil
            )
        }
    }
}

// MARK: - Sheet Presentation

extension View {
    /// Standard sheet presentation used across all form sheets
    func standardSheetPresentation(
        detents: Set<PresentationDetent> = [.large]
    ) -> some View {
        self
            .presentationDetents(detents)
            .presentationDragIndicator(.visible)
            .presentationCornerRadius(DesignTokens.CornerRadius.xl)
            .presentationBackground(Color.sheetBackground)
    }

    /// Sheet auto-sized to its intrinsic content height. Use for short, single-purpose
    /// sheets (pickers, confirmations) where a fixed pixel detent leaves dead space.
    func intrinsicSheetPresentation() -> some View {
        modifier(IntrinsicSheetPresentationModifier())
    }
}

private struct IntrinsicSheetContentHeightKey: PreferenceKey {
    static let defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
        value = max(value, nextValue())
    }
}

private struct IntrinsicSheetPresentationModifier: ViewModifier {
    @State private var contentHeight: CGFloat = 0

    func body(content: Content) -> some View {
        // Scrolls once the largest text sizes make it taller than the screen, so its buttons stay reachable.
        ScrollView {
            content.background(
                GeometryReader { proxy in
                    Color.clear.preference(
                        key: IntrinsicSheetContentHeightKey.self,
                        value: proxy.size.height
                    )
                }
            )
        }
        .scrollBounceBehavior(.basedOnSize)
        .onPreferenceChange(IntrinsicSheetContentHeightKey.self) { contentHeight = $0 }
        // Fall back to a 1pt detent (effectively hidden) instead of `.medium`
        // so the first frame doesn't flash to half-screen before the geometry
        // preference resolves the intrinsic height.
        .presentationDetents(contentHeight > 0 ? [.height(contentHeight)] : [.height(1)])
        .presentationDragIndicator(.visible)
        .presentationCornerRadius(DesignTokens.CornerRadius.xl)
        .presentationBackground(Color.sheetBackground)
    }
}

// MARK: - List Row Styling

extension View {
    /// Modifier for self-styled cards in List context.
    /// Use this when a card applies its own glass/background and shouldn't get List section styling.
    func listRowCustomStyled(
        insets: EdgeInsets = EdgeInsets(top: 8, leading: 16, bottom: 16, trailing: 16)
    ) -> some View {
        self
            .listRowInsets(insets)
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
    }
}

// MARK: - Card Modifiers

/// Flat card surface — depth via color contrast, not shadows (Liquid Glass era)
private struct CardBackgroundModifier: ViewModifier {
    let cornerRadius: CGFloat

    func body(content: Content) -> some View {
        content
            .background(Color.surfaceContainerLowest, in: .rect(cornerRadius: cornerRadius))
            .clipShape(.rect(cornerRadius: cornerRadius))
            .pulpeCardBorder(cornerRadius: cornerRadius)
    }
}

/// Liquid Glass for navigation-layer elements (tab bar, floating buttons, toasts)
private struct GlassEffectModifier: ViewModifier {
    let cornerRadius: CGFloat

    func body(content: Content) -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            content.glassEffect(.regular, in: .rect(cornerRadius: cornerRadius))
        } else {
            content.background(.ultraThinMaterial, in: .rect(cornerRadius: cornerRadius))
        }
        #else
        content.background(.ultraThinMaterial, in: .rect(cornerRadius: cornerRadius))
        #endif
    }
}

extension View {
    /// Flat card background for content (white in light, dark gray in dark mode, where the
    /// hairline of `pulpeCardBorder` keeps it apart from the page).
    func pulpeCardBackground(cornerRadius: CGFloat = DesignTokens.CornerRadius.lg) -> some View {
        modifier(CardBackgroundModifier(cornerRadius: cornerRadius))
    }

    /// The dark-mode boundary of a card, and nothing else — no fill, no shadow.
    /// Named for the card and not for the row: its callers are two hero cards at
    /// `CornerRadius.xl` and a skeleton that carries no shadow, so `pulpeRowCard()`
    /// would impose on all three what only one of them wants.
    /// `Color.rowCardBorder` holds why the trait exists at all.
    ///
    /// The radius has no default: every call site knows its own, and two of them
    /// contradict the row card's. `strokeBorder` and not `stroke`, so the trait
    /// insets inward and `pulpeCardBackground`'s `clipShape` can't halve it.
    func pulpeCardBorder(cornerRadius: CGFloat) -> some View {
        overlay {
            RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                .strokeBorder(Color.rowCardBorder, lineWidth: DesignTokens.BorderWidth.hairline)
        }
    }

    /// The surface a ledger row sits on: the flat card, plus the lift that detaches it
    /// from the page. Paired here because a card with no lift and a lift with no card
    /// are each half a boundary, and the call sites shouldn't have to remember both.
    /// The shadow carries the separation in light mode; it renders on nothing over
    /// `appBackground`'s dark tone, where the card background's own border takes over.
    func pulpeRowCard(cornerRadius: CGFloat = DesignTokens.CornerRadius.card) -> some View {
        pulpeCardBackground(cornerRadius: cornerRadius)
            .shadow(DesignTokens.Shadow.subtle)
    }

    /// Bottom inset of a root tab screen's scrolling content: clears the tab bar and the
    /// floating add button so the last row is never hidden under them.
    func pulpeRootBottomInset() -> some View {
        contentMargins(.bottom, DesignTokens.Layout.rootBottomInset, for: .scrollContent)
    }

    /// For a root tab page that does not scroll: keeps its bottom button above the floating "+".
    func clearsFloatingAddButton() -> some View {
        safeAreaPadding(.bottom, DesignTokens.Control.fabTabBarGap + DesignTokens.Control.fab)
    }

    /// A root tab screen hides its navigation bar title, so iOS draws no scroll edge effect
    /// there: this blur keeps scrolled content from running bare under the status bar.
    /// It spans the top inset, not a fixed height: the open iPhone Duo moves the status bar
    /// into a side column and leaves a thin top inset, where a taller blur lands on the title.
    func pulpeStatusBarBlur() -> some View {
        overlay(alignment: .top) {
            GeometryReader { proxy in
                ProgressiveBlurEdge(edge: .top, height: proxy.safeAreaInsets.top)
            }
            .ignoresSafeArea(edges: .top)
        }
    }

    /// V2 card shadow, both layers (`0 1px 2px` contact, `0 6px 20px -10px` ambient).
    func pulpeSurfaceShadow() -> some View {
        shadow(DesignTokens.Shadow.surfaceContact)
            .shadow(DesignTokens.Shadow.surfaceAmbient)
    }

    /// V2 card: white surface, 22pt radius, soft shadow.
    func pulpeSurfaceCard() -> some View {
        pulpeCardBackground(cornerRadius: DesignTokens.CornerRadius.surface)
            .pulpeSurfaceShadow()
    }

    /// Glass effect for floating navigation elements (toasts, overlays)
    func pulpeFloatingGlass(cornerRadius: CGFloat = DesignTokens.CornerRadius.md) -> some View {
        modifier(GlassEffectModifier(cornerRadius: cornerRadius))
    }
}

// MARK: - Shimmer Effect

extension View {
    /// Apply subtle opacity pulse animation for skeleton loading states.
    /// Mimics the standard iOS skeleton pattern (gentle fade in/out).
    @ViewBuilder
    func shimmering(active: Bool = true) -> some View {
        if active {
            self.modifier(ShimmerModifier())
        } else {
            self
        }
    }
}

private struct ShimmerModifier: ViewModifier {
    @State private var isAnimating = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .animation(
                reduceMotion ? nil : .easeInOut(duration: 1.0).repeatForever(autoreverses: true)
            ) {
                $0.opacity(isAnimating ? 0.4 : 1.0)
            }
            .onAppear {
                guard !reduceMotion else { return }
                isAnimating = true
            }
            .onChange(of: reduceMotion) { _, reduced in
                if reduced { isAnimating = false }
            }
    }
}

/// Pins a primary CTA at the bottom of a push page. The chrome's opaque
/// background extends through the bottom safe area so scroll content cannot
/// peek between the CTA and the keyboard / home indicator.
private struct PulpeStickyBottomCTAModifier<CTA: View>: ViewModifier {
    let cta: () -> CTA

    func body(content: Content) -> some View {
        content
            .safeAreaInset(edge: .bottom, spacing: 0) {
                // A page whose button comes and goes passes nothing: padding nothing would still
                // paint a patch of paper over the page.
                Group(subviews: cta()) { subviews in
                    if !subviews.isEmpty { chrome(subviews) }
                }
            }
    }

    private func chrome(_ cta: some View) -> some View {
        cta
            // As wide as the cards above it, on the same paper: no rule cuts the sheet in two.
            .padding(.horizontal, DesignTokens.Spacing.xl)
            .padding(.vertical, DesignTokens.Spacing.md)
            // Down under the keyboard too: the form scrolled under the button would show between the
            // button and the keys.
            .background(Color.appBackground.ignoresSafeArea(edges: .bottom))
    }
}

extension View {
    /// Pin a primary CTA above the system safe area with project-standard chrome.
    /// A page that owns no field opts out of the keyboard entirely through
    /// `ignoresForeignKeyboardInset()` at its call site, so the CTA needs no say here.
    func pulpeStickyBottomCTA<CTA: View>(
        @ViewBuilder _ cta: @escaping () -> CTA
    ) -> some View {
        modifier(PulpeStickyBottomCTAModifier(cta: cta))
    }

    /// Refuses a keyboard inset that belongs to another screen.
    ///
    /// Two screens pushed on the same `NavigationStack` share its bottom safe-area
    /// inset. When the keyboard closes during a pop, the deflated inset is delivered
    /// to the screen that is leaving and never re-delivered to the one coming back:
    /// the parent keeps a dead band exactly one keyboard tall, which scrolls but
    /// holds nothing. Five bugs have been filed on that band under different names.
    ///
    /// Apply it to every navigation screen that raises **no keyboard of its own from the
    /// bottom**. A screen that does (`MovementSheet`)
    /// stays bare: it needs the inset it raises. A field in the top search drawer
    /// (`BudgetDetailsView`) is not one — nothing of its own sits under the keyboard, so
    /// refusing the bottom inset hides nothing. Sheets don't count either: they are their
    /// own presentation hosts and never share the stack's inset.
    ///
    /// It goes on the screen at its **call site** — where the destination or the stack
    /// root is declared — so it wraps that screen's whole modifier chain, overlays
    /// included. Written inside a body it can land above an `.overlay` and silently
    /// exempt it, which is exactly how PUL-284 shipped a fix that fixed nothing.
    func ignoresForeignKeyboardInset() -> some View {
        ignoresSafeArea(.keyboard, edges: .bottom)
    }
}
