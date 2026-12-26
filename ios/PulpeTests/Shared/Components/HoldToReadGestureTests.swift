@testable import Pulpe
import Testing
import UIKit

@MainActor
struct HoldToReadGestureTests {
    private let page = Page()
    private let hold = Hold()
    private let coordinator = HoldToReadGesture.Coordinator()

    private func startReading() {
        #expect(coordinator.gestureRecognizer(hold, shouldRecognizeSimultaneouslyWith: page.pan))
        hold.state = .began
        #expect(coordinator.reads(under: hold))
        hold.state = .changed
    }

    @Test func holdOnThePlot_leavesOnlyThePageScrollRunning() {
        let otherGesture = UITapGestureRecognizer()
        page.addGestureRecognizer(otherGesture)

        #expect(coordinator.gestureRecognizer(hold, shouldRecognizeSimultaneouslyWith: page.pan))
        #expect(!coordinator.gestureRecognizer(hold, shouldRecognizeSimultaneouslyWith: otherGesture))
    }

    @Test func pageScrollingUnderTheFinger_endsTheReading() {
        startReading()
        page.pan.state = .began

        #expect(!coordinator.reads(under: hold))
    }

    @Test func fingerGoneSideways_keepsReadingAndDropsThePagesTouch() {
        startReading()
        hold.fingerX = hold.allowableMovement
        #expect(coordinator.reads(under: hold))
        #expect(page.pan.droppedTouches == 0)

        hold.fingerX += 1
        #expect(coordinator.reads(under: hold))
        #expect(page.pan.droppedTouches == 1)
        #expect(page.pan.isEnabled)
    }

    // MARK: - Touches, without a screen

    private final class Page: UIScrollView {
        let pan = PagePan()
        override var panGestureRecognizer: UIPanGestureRecognizer { pan }

        init() {
            super.init(frame: .zero)
            addGestureRecognizer(pan)
        }

        @available(*, unavailable)
        required init?(coder: NSCoder) { nil }
    }

    private final class PagePan: UIPanGestureRecognizer {
        private var stubbedState = State.possible
        private(set) var droppedTouches = 0
        override var state: State {
            get { stubbedState }
            set { stubbedState = newValue }
        }
        override var isEnabled: Bool {
            didSet { if !isEnabled { droppedTouches += 1 } }
        }
    }

    private final class Hold: UILongPressGestureRecognizer {
        private var stubbedState = State.possible
        var fingerX: CGFloat = 0
        override var state: State {
            get { stubbedState }
            set { stubbedState = newValue }
        }
        override func location(in view: UIView?) -> CGPoint { CGPoint(x: fingerX, y: 0) }
    }
}
