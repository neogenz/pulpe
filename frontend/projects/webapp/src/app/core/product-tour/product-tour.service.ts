import { Dialog } from '@angular/cdk/dialog';
import { DOCUMENT } from '@angular/common';
import { inject, InjectionToken, Service } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthStore } from '@core/auth/auth-store';
import { STORAGE_KEYS, StorageService } from '@core/storage';
import { TranslocoService } from '@jsverse/transloco';
import { driver, type Config, type Driver, type DriveStep } from 'driver.js';
import { createProductTourSteps, type TourPageId } from './product-tour.steps';

/**
 * The driver.js entry point, reached through DI so a spec can hand back a double.
 *
 * `vi.mock('driver.js')` cannot do that job here: the specs share one module
 * registry (`isolate` defaults to false under `@angular/build:unit-test`), and
 * `main-layout.spec.ts` pulls this service — and with it the real `driver.js` —
 * into that registry before the mock is ever registered. Whichever file the
 * runner happens to schedule first then decides whether the mock takes, which is
 * a coin flip on a loaded machine.
 */
export const DRIVER_FACTORY = new InjectionToken<typeof driver>(
  'DRIVER_FACTORY',
  { providedIn: 'root', factory: () => driver },
);

const SCROLL_CONTAINER_SELECTORS = [
  '[data-testid="page-content"]',
  '[data-testid="main-content"] > div',
] as const;

export type { TourPageId } from './product-tour.steps';

export const TOUR_START_DELAY = 500;
const TOUR_TARGET_TIMEOUT = 10_000;

@Service()
export class ProductTourService {
  readonly #document = inject(DOCUMENT);
  readonly #driver = inject(DRIVER_FACTORY);
  readonly #storageService = inject(StorageService);
  readonly #authStore = inject(AuthStore);
  readonly #transloco = inject(TranslocoService);
  readonly #steps = createProductTourSteps(this.#transloco);

  #activeDriver: Driver | null = null;

  #pendingTour: {
    observer: MutationObserver;
    timeoutId: number;
  } | null = null;

  readonly #scrollPositions = new Map<HTMLElement, number>();

  constructor() {
    // driver.js sets `pointer-events: none` on everything but its popover and the
    // highlighted element, so a dialog opened from that element (MatDialog and
    // MatBottomSheet open through `Dialog` too) took no click while the tour ran.
    inject(Dialog)
      .afterOpened.pipe(takeUntilDestroyed())
      .subscribe(() => this.cancelActiveTour());
  }

  isAuthenticated(): boolean {
    return !!this.#authStore.user()?.id;
  }

  hasSeenIntro(): boolean {
    const state = this.#storageService.get(STORAGE_KEYS.TOUR_INTRO);
    // Earlier versions told a finished tour from a dismissed one.
    return state === 'true' || state === 'completed' || state === 'dismissed';
  }

  isActive(): boolean {
    return this.#activeDriver !== null;
  }

  cancelActiveTour(): void {
    this.#cancelPendingTour();
    if (this.#activeDriver) {
      this.#activeDriver.destroy();
      this.#activeDriver = null;
    }
  }

  #cancelPendingTour(): void {
    if (!this.#pendingTour) return;

    this.#pendingTour.observer.disconnect();
    this.#document.defaultView?.clearTimeout(this.#pendingTour.timeoutId);
    this.#pendingTour = null;
  }

  #rememberScrollPositions(): void {
    this.#scrollPositions.clear();
    for (const selector of SCROLL_CONTAINER_SELECTORS) {
      const element = this.#document.querySelector<HTMLElement>(selector);
      if (element) {
        this.#scrollPositions.set(element, element.scrollTop);
      }
    }
  }

  #restoreScrollPositions(): void {
    this.#scrollPositions.forEach((scrollTop, element) => {
      element.scrollTop = scrollTop;
    });
    this.#scrollPositions.clear();
  }

  startFirstRunTour(): void {
    if (!this.isAuthenticated() || this.hasSeenIntro() || this.#activeDriver) {
      return;
    }

    this.#prepareTour(this.#steps.intro);
  }

  startPageTour(pageId: TourPageId, focusTarget?: HTMLElement): void {
    if (!this.isAuthenticated() || this.#activeDriver) {
      return;
    }

    this.#prepareTour(this.#steps[pageId], focusTarget);
  }

  #prepareTour(
    steps: DriveStep[],
    focusTarget: Element | null = this.#document.activeElement,
  ): void {
    this.#cancelPendingTour();

    const firstPageTarget = steps.find(
      (step) => typeof step.element === 'string',
    )?.element;

    if (
      typeof firstPageTarget === 'string' &&
      !this.#document.querySelector(firstPageTarget)
    ) {
      const view = this.#document.defaultView;
      if (!view) return;

      const observer = new view.MutationObserver(() => {
        if (!this.#document.querySelector(firstPageTarget)) return;

        this.#cancelPendingTour();
        this.#startTour(steps, focusTarget);
      });
      const timeoutId = view.setTimeout(
        () => this.#cancelPendingTour(),
        TOUR_TARGET_TIMEOUT,
      );

      this.#pendingTour = { observer, timeoutId };
      observer.observe(this.#document.body, { childList: true, subtree: true });
      return;
    }

    this.#startTour(steps, focusTarget);
  }

  #startTour(steps: DriveStep[], focusTarget: Element | null): void {
    const availableSteps = steps.filter(
      (step) =>
        typeof step.element !== 'string' ||
        !!this.#document.querySelector(step.element),
    );
    if (availableSteps.length === 0) return;

    const tourDriver = this.#driver();
    this.#activeDriver = tourDriver;
    this.#rememberScrollPositions();

    // A refresh during a step change would pin the new popover to the previous target.
    let isChangingStep = false;
    const stopFollowing = () => {
      pageObserver.disconnect();
      this.#document.removeEventListener('scroll', followTarget, true);
    };
    const followTarget = () => {
      // driver.js skips onDestroyed when destroyed before its first step settles.
      if (!tourDriver.isActive()) return stopFollowing();
      if (!isChangingStep) tourDriver.refresh();
    };
    // driver.js re-measures its target only when the window resizes or scrolls,
    // so a banner loaded above the target or a scroll inside <main> left the
    // highlight behind.
    const pageObserver = new MutationObserver(followTarget);
    pageObserver.observe(this.#document.body, {
      childList: true,
      subtree: true,
    });
    this.#document.addEventListener('scroll', followTarget, {
      capture: true,
      passive: true,
    });

    const driverConfig: Config = {
      showProgress: true,
      showButtons: ['next', 'previous', 'close'],
      progressText: this.#transloco
        .translate('productTour.controls.progress', {
          current: '__driver_current__',
          total: '__driver_total__',
        })
        .replace('__driver_current__', '{{current}}')
        .replace('__driver_total__', '{{total}}'),
      nextBtnText: this.#transloco.translate('productTour.controls.next'),
      prevBtnText: this.#transloco.translate('productTour.controls.previous'),
      doneBtnText: this.#transloco.translate('productTour.controls.done'),
      allowClose: true,
      overlayColor: '#000',
      overlayOpacity: this.#document.documentElement.classList.contains(
        'dark-theme',
      )
        ? 0.7
        : 0.55,
      smoothScroll: true,
      animate: !this.#document.defaultView?.matchMedia?.(
        '(prefers-reduced-motion: reduce)',
      ).matches,
      disableActiveInteraction: false,
      stagePadding: 8,
      stageRadius: 24,
      popoverOffset: 16,
      onPopoverRender: (popover) => {
        popover.closeButton.setAttribute(
          'aria-label',
          this.#transloco.translate('productTour.controls.close'),
        );
      },
      onHighlightStarted: () => {
        isChangingStep = true;
      },
      onHighlighted: () => {
        isChangingStep = false;
        tourDriver.refresh();
      },
      onDestroyed: () => {
        stopFollowing();
        this.#activeDriver = null;
        setTimeout(() => this.#restoreScrollPositions());
        if (steps === this.#steps.intro) {
          this.#storageService.set(STORAGE_KEYS.TOUR_INTRO, 'true');
        }
        if (focusTarget instanceof HTMLElement && focusTarget.isConnected) {
          focusTarget.focus();
        }
      },
    };

    tourDriver.setConfig(driverConfig);
    tourDriver.setSteps(availableSteps);
    tourDriver.drive();
  }
}
