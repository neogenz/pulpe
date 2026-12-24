import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  provideZonelessChangeDetection,
  PendingTasks,
  ApplicationRef,
  signal,
  type Signal,
  type WritableSignal,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, NavigationEnd, ActivatedRoute } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { ScrollDispatcher } from '@angular/cdk/scrolling';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Component, input, NO_ERRORS_SCHEMA } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatListModule } from '@angular/material/list';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterModule } from '@angular/router';
import { Subject, EMPTY } from 'rxjs';
import { FEATURE_FLAGS } from 'pulpe-shared';
import { HttpClient } from '@angular/common/http';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { createMockPostHogService } from '@app/testing/mock-posthog';
import { PostHogService } from '../core/analytics/posthog';
import MainLayout from './main-layout';
import { AuthStore } from '../core/auth/auth-store';
import { LoadingIndicator } from '../core/loading/loading-indicator';
import { ProductTourService } from '../core/product-tour/product-tour.service';
import { LogoutFlow } from '@pattern/logout/logout-flow';
import {
  FeedbackPrompt,
  WHATS_NEW_ANNOUNCING,
} from '../core/feedback/feedback-prompt';
import { FeedbackDialog } from './feedback-dialog';
import { BreadcrumbState } from '../core/shell/breadcrumb-state';
import { ROUTES } from '../core/routing/routes-constants';

// Type for testing protected members (using unknown cast)
type MainLayoutWithPrivates = MainLayout & {
  isHandset(): boolean;
  closeDrawerOnMobile(drawer: { close: () => void }): void;
  requestPageTour(): void;
  startRequestedPageTour(): void;
};

// Mock PulpeBreadcrumb component
@Component({
  selector: 'pulpe-breadcrumb',
  template: '<div>Mock Breadcrumb</div>',
})
class MockPulpeBreadcrumbComponent {
  readonly items = input<unknown[]>([]);
}

interface MockAuthStore {
  signOut: ReturnType<typeof vi.fn>;
  user: WritableSignal<unknown>;
  session: Signal<null>;
  isLoading: Signal<boolean>;
  isAuthenticated: Signal<boolean>;
  isEarlyAdopter: Signal<boolean>;
  isOAuthOnly: Signal<boolean>;
  isDemo: WritableSignal<boolean>;
}

describe('MainLayout', () => {
  let component: MainLayout;
  let fixture: ComponentFixture<MainLayout>;
  let mockAuthStore: MockAuthStore;
  let logoutFlow: {
    run: ReturnType<typeof vi.fn>;
    isRunning: WritableSignal<boolean>;
  };
  let mockRouter: {
    navigate: ReturnType<typeof vi.fn>;
    events: Subject<NavigationEnd>;
    currentNavigation: ReturnType<typeof vi.fn>;
    url: string;
    createUrlTree: ReturnType<typeof vi.fn>;
    serializeUrl: ReturnType<typeof vi.fn>;
  };
  let mockBreakpointObserver: {
    observe: ReturnType<typeof vi.fn>;
    isMatched: ReturnType<typeof vi.fn>;
  };
  let mockBreadcrumbState: {
    breadcrumbs: ReturnType<typeof vi.fn>;
  };
  let mockScrollDispatcher: {
    scrolled: ReturnType<typeof vi.fn>;
    register: ReturnType<typeof vi.fn>;
    deregister: ReturnType<typeof vi.fn>;
  };
  let mockHttpClient: {
    get: ReturnType<typeof vi.fn>;
  };
  let mockDialog: {
    openDialogs: unknown[];
    open: ReturnType<typeof vi.fn>;
  };
  let mockProductTourService: {
    hasSeenIntro: ReturnType<typeof vi.fn>;
    isActive: ReturnType<typeof vi.fn>;
    startPageTour: ReturnType<typeof vi.fn>;
  };
  let mockFeedbackPrompt: {
    recordActiveDay: ReturnType<typeof vi.fn>;
    activeDay: WritableSignal<string>;
    claimAutomaticPrompt: ReturnType<typeof vi.fn>;
  };
  let breakpointSubject: Subject<{ matches: boolean }>;
  let mockPostHog: ReturnType<typeof createMockPostHogService>;

  afterEach(() => {
    fixture?.destroy();
  });

  beforeEach(async () => {
    TestBed.resetTestingModule();

    mockPostHog = createMockPostHogService();

    // Create observables for breakpoint changes
    breakpointSubject = new Subject<{ matches: boolean }>();

    // Create mocks
    mockAuthStore = {
      signOut: vi.fn().mockResolvedValue(undefined),
      user: signal({ email: 'test@example.com' } as unknown),
      session: signal(null),
      isLoading: signal(false),
      isAuthenticated: signal(true),
      isEarlyAdopter: signal(false),
      isOAuthOnly: signal(false),
      isDemo: signal(false),
    };
    logoutFlow = { run: vi.fn(), isRunning: signal(false) };
    mockRouter = {
      navigate: vi.fn().mockResolvedValue(true),
      events: new Subject<NavigationEnd>(),
      currentNavigation: vi.fn().mockReturnValue(null),
      url: `/${ROUTES.DASHBOARD}`,
      createUrlTree: vi.fn().mockReturnValue({}),
      serializeUrl: vi.fn().mockReturnValue('/test-url'),
    };
    mockBreakpointObserver = {
      observe: vi.fn().mockReturnValue(breakpointSubject.asObservable()),
      isMatched: vi.fn().mockReturnValue(false),
    };
    mockBreadcrumbState = {
      breadcrumbs: vi.fn().mockReturnValue([]),
    };
    mockScrollDispatcher = {
      scrolled: vi.fn().mockReturnValue(EMPTY),
      register: vi.fn(),
      deregister: vi.fn(),
    };
    mockHttpClient = {
      get: vi.fn().mockReturnValue(EMPTY),
    };
    mockDialog = {
      openDialogs: [],
      open: vi.fn().mockReturnValue({ afterClosed: () => EMPTY }),
    };
    mockProductTourService = {
      hasSeenIntro: vi.fn().mockReturnValue(true),
      isActive: vi.fn().mockReturnValue(false),
      startPageTour: vi.fn(),
    };

    mockFeedbackPrompt = {
      recordActiveDay: vi.fn(),
      activeDay: signal('2026-10-20'),
      claimAutomaticPrompt: vi.fn().mockResolvedValue(null),
    };

    // Configure TestBed
    TestBed.configureTestingModule({
      imports: [
        MainLayout,
        NoopAnimationsModule,
        MatSidenavModule,
        MatToolbarModule,
        MatButtonModule,
        MatIconModule,
        MatMenuModule,
        MatListModule,
        MatTooltipModule,
        RouterModule,
        MockPulpeBreadcrumbComponent,
      ],
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        { provide: AuthStore, useValue: mockAuthStore },
        { provide: LogoutFlow, useValue: logoutFlow },
        { provide: Router, useValue: mockRouter },
        { provide: ActivatedRoute, useValue: {} },
        { provide: BreakpointObserver, useValue: mockBreakpointObserver },
        { provide: BreadcrumbState, useValue: mockBreadcrumbState },
        { provide: ScrollDispatcher, useValue: mockScrollDispatcher },
        { provide: HttpClient, useValue: mockHttpClient },
        { provide: MatDialog, useValue: mockDialog },
        {
          provide: ProductTourService,
          useValue: mockProductTourService,
        },
        {
          provide: LoadingIndicator,
          useValue: { isLoading: signal(false) },
        },
        { provide: FeedbackPrompt, useValue: mockFeedbackPrompt },
        { provide: PostHogService, useValue: mockPostHog },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    });

    // Override component: mock imports + empty styles (jsdom cannot parse modern CSS)
    TestBed.overrideComponent(MainLayout, {
      set: {
        imports: [
          MatSidenavModule,
          MatToolbarModule,
          MatButtonModule,
          MatIconModule,
          MatMenuModule,
          MatListModule,
          MatTooltipModule,
          RouterModule,
          MockPulpeBreadcrumbComponent,
          TranslocoPipe,
        ],
        styles: [],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });

    await TestBed.compileComponents();

    fixture = TestBed.createComponent(MainLayout);
    component = fixture.componentInstance;
  });

  describe('Component Initialization', () => {
    it('should create successfully', () => {
      expect(component).toBeTruthy();
    });

    it('should initialize with correct default states', () => {
      expect((component as unknown as MainLayoutWithPrivates).isHandset()).toBe(
        false,
      ); // Default for desktop
    });

    it('should observe breakpoints on initialization', () => {
      fixture.detectChanges();
      expect(mockBreakpointObserver.observe).toHaveBeenCalled();
    });
  });

  describe('Responsive Behavior', () => {
    it('should detect mobile breakpoints', () => {
      // Simulate mobile breakpoint
      breakpointSubject.next({ matches: true });
      fixture.detectChanges();

      expect((component as unknown as MainLayoutWithPrivates).isHandset()).toBe(
        true,
      );
    });

    it('should detect desktop breakpoints', () => {
      // Simulate desktop breakpoint
      breakpointSubject.next({ matches: false });
      fixture.detectChanges();

      expect((component as unknown as MainLayoutWithPrivates).isHandset()).toBe(
        false,
      );
    });

    it('should observe breakpoint changes', () => {
      fixture.detectChanges();
      expect(mockBreakpointObserver.observe).toHaveBeenCalled();
    });

    it('constrains the mobile breadcrumb while its contents remain scrollable', () => {
      mockBreadcrumbState.breadcrumbs.mockReturnValue([
        { label: 'Objectifs', url: '/savings-goals' },
        {
          label: 'Voyage familial en Nouvelle-Zélande avec un nom très long',
          url: '/savings-goals/goal-id',
        },
      ]);
      breakpointSubject.next({ matches: true });
      fixture.detectChanges();

      const breadcrumb = fixture.nativeElement.querySelector(
        '.breadcrumb-mobile',
      ) as HTMLElement;
      expect(breadcrumb).toBeTruthy();
      expect(breadcrumb.classList).toContain('min-w-0');
      expect(breadcrumb.classList).toContain('overflow-hidden');
    });

    it('anchors the navigation tour to the visible desktop or handset control', () => {
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="desktop-navigation"][data-tour="navigation"]',
        ),
      ).toBeTruthy();
      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="menu-toggle"][data-tour="navigation"]',
        ),
      ).toBeNull();

      breakpointSubject.next({ matches: true });
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="desktop-navigation"][data-tour="navigation"]',
        ),
      ).toBeNull();
      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="menu-toggle"][data-tour="navigation"]',
        ),
      ).toBeTruthy();
    });
  });

  describe('net worth navigation entry', () => {
    const desktopLabels = (): string[] =>
      Array.from(
        fixture.nativeElement.querySelectorAll(
          '[data-testid="desktop-navigation"] a',
        ) as NodeListOf<HTMLElement>,
      ).map((link) => link.textContent?.trim() ?? '');

    it('shows « Patrimoine » after the savings goals entry when the flag is on', () => {
      mockPostHog.isFeatureEnabled.mockImplementation(
        (key: string) => key === FEATURE_FLAGS.NET_WORTH,
      );
      fixture.detectChanges();

      const labels = desktopLabels();
      const savingsGoals = labels.findIndex((label) =>
        label.includes('Objectifs'),
      );
      expect(savingsGoals).toBeGreaterThanOrEqual(0);
      expect(labels[savingsGoals + 1]).toContain('Patrimoine');
    });

    it('hides the entry when the flag is off', () => {
      fixture.detectChanges();

      expect(
        desktopLabels().some((label) => label.includes('Patrimoine')),
      ).toBe(false);
    });

    it('shows the entry once PostHog resolves the flag', () => {
      const isResolved = signal(false);
      mockPostHog.isFeatureEnabled.mockImplementation(() => isResolved());
      fixture.detectChanges();
      isResolved.set(true);
      fixture.detectChanges();

      expect(
        desktopLabels().some((label) => label.includes('Patrimoine')),
      ).toBe(true);
    });
  });

  describe('feedback invitation', () => {
    beforeEach(() => {
      mockFeedbackPrompt.claimAutomaticPrompt.mockImplementation(
        async (canOpen: () => boolean) => (canOpen() ? 1 : null),
      );
    });

    it.each(['/dashboard', '/budget/123', '/settings', '/savings-goals'])(
      'offers feedback after navigation to %s',
      async (url) => {
        mockRouter.events.next(new NavigationEnd(1, url, url));
        await fixture.whenStable();

        await vi.waitFor(() => {
          expect(mockDialog.open).toHaveBeenCalledExactlyOnceWith(
            FeedbackDialog,
            {
              data: { promptNumber: 1 },
              width: '660px',
              maxWidth: '100dvw',
              height: 'min(840px, calc(100dvh - 48px))',
              maxHeight: '100dvh',
              panelClass: '',
            },
          );
        });
      },
    );

    it('waits for page loading to finish', async () => {
      const finishLoading = TestBed.inject(PendingTasks).add();
      fixture.detectChanges();
      await Promise.resolve();
      expect(mockDialog.open).not.toHaveBeenCalled();
      finishLoading();
      await fixture.whenStable();
      expect(mockDialog.open).toHaveBeenCalledOnce();
    });

    it.each(['dialog', 'news', 'intro', 'tour', 'navigation'])(
      'preserves the %s presentation guard',
      async (blocker) => {
        if (blocker === 'dialog') mockDialog.openDialogs.push({});
        if (blocker === 'news') TestBed.inject(WHATS_NEW_ANNOUNCING).set(true);
        if (blocker === 'intro')
          mockProductTourService.hasSeenIntro.mockReturnValue(false);
        if (blocker === 'tour')
          mockProductTourService.isActive.mockReturnValue(true);
        if (blocker === 'navigation')
          mockRouter.currentNavigation.mockReturnValue({});
        await fixture.whenStable();
        expect(mockDialog.open).not.toHaveBeenCalled();
      },
    );

    it.each(['/budget/123', '/settings'])(
      'does not require the dashboard introduction on %s',
      async (url) => {
        mockProductTourService.hasSeenIntro.mockReturnValue(false);
        mockRouter.events.next(new NavigationEnd(1, url, url));
        await fixture.whenStable();
        await vi.waitFor(() => expect(mockDialog.open).toHaveBeenCalledOnce());
      },
    );

    it('rechecks on a new active day, not on unrelated renders', async () => {
      mockFeedbackPrompt.claimAutomaticPrompt.mockResolvedValue(null);
      await fixture.whenStable();
      expect(mockFeedbackPrompt.claimAutomaticPrompt).toHaveBeenCalledTimes(1);
      mockAuthStore.user.set({ email: 'changed@example.com' });
      await fixture.whenStable();
      expect(mockFeedbackPrompt.claimAutomaticPrompt).toHaveBeenCalledTimes(1);
      mockFeedbackPrompt.activeDay.set('2026-10-21');
      await fixture.whenStable();
      expect(mockFeedbackPrompt.claimAutomaticPrompt).toHaveBeenCalledTimes(2);
    });

    it('defers a blocked invitation until the next navigation', async () => {
      const announcing = TestBed.inject(WHATS_NEW_ANNOUNCING);
      announcing.set(true);
      await fixture.whenStable();
      expect(mockDialog.open).not.toHaveBeenCalled();

      announcing.set(false);
      await fixture.whenStable();
      expect(mockDialog.open).not.toHaveBeenCalled();

      mockRouter.events.next(new NavigationEnd(2, '/budget', '/budget'));
      await fixture.whenStable();
      await vi.waitFor(() => expect(mockDialog.open).toHaveBeenCalledOnce());
    });

    it('does not present when the layout is destroyed while loading', async () => {
      const finishLoading = TestBed.inject(PendingTasks).add();
      fixture.detectChanges();
      fixture.destroy();
      finishLoading();
      await TestBed.inject(ApplicationRef).whenStable();
      expect(mockDialog.open).not.toHaveBeenCalled();
    });
  });

  describe('Product Tour Routing', () => {
    it.each([
      ['/budget-templates', 'templates-list'],
      ['/budget-templates/', 'templates-list'],
      ['/budget-templates?source=menu', 'templates-list'],
      ['/budget', 'budget-list'],
      ['/budget/123', 'budget-details'],
    ] as const)('maps %s to the %s tour', async (url, expectedPageId) => {
      mockRouter.url = url;
      mockRouter.events.next(new NavigationEnd(1, url, url));
      const layout = component as unknown as MainLayoutWithPrivates;
      layout.requestPageTour();
      layout.startRequestedPageTour();

      expect(mockProductTourService.startPageTour).toHaveBeenCalledWith(
        expectedPageId,
        undefined,
      );
    });

    it.each([
      '/budget-templates/create',
      '/budget-templates/details/template-123',
    ])('does not expose the templates list tour on %s', (url) => {
      mockRouter.url = url;
      mockRouter.events.next(new NavigationEnd(1, url, url));
      const layout = component as unknown as MainLayoutWithPrivates;
      layout.requestPageTour();
      layout.startRequestedPageTour();

      expect(mockProductTourService.startPageTour).not.toHaveBeenCalled();
    });
  });

  describe('Navigation Interaction', () => {
    it('should have closeDrawerOnMobile method', () => {
      expect(
        typeof (component as unknown as MainLayoutWithPrivates)
          .closeDrawerOnMobile,
      ).toBe('function');
    });

    it('should close drawer on mobile when isHandset is true', () => {
      // Set mobile mode
      breakpointSubject.next({ matches: true });
      fixture.detectChanges();

      const mockDrawer = { close: vi.fn() };
      (component as unknown as MainLayoutWithPrivates).closeDrawerOnMobile(
        mockDrawer,
      );

      expect(mockDrawer.close).toHaveBeenCalled();
    });

    it('should not close drawer on desktop when isHandset is false', () => {
      // Set desktop mode
      breakpointSubject.next({ matches: false });
      fixture.detectChanges();

      const mockDrawer = { close: vi.fn() };
      (component as unknown as MainLayoutWithPrivates).closeDrawerOnMobile(
        mockDrawer,
      );

      expect(mockDrawer.close).not.toHaveBeenCalled();
    });
  });

  describe('Leaving the account', () => {
    const testid = (id: string) =>
      document.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement;

    it('should sign out from the user menu', async () => {
      fixture.detectChanges();
      testid('user-menu-trigger').click();
      await fixture.whenStable();

      testid('logout-button').click();

      expect(logoutFlow.run).toHaveBeenCalledExactlyOnceWith('user_initiated');
    });

    it('should sign out as a demo exit from the demo banner', () => {
      mockAuthStore.isDemo.set(true);
      fixture.detectChanges();

      const exit = [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll('button'),
      ].find((button) => button.textContent?.includes('Quitter'));
      exit!.click();

      expect(logoutFlow.run).toHaveBeenCalledExactlyOnceWith('demo_exit');
    });

    it('should say so while it runs, and lock the menu', () => {
      const announced = () =>
        fixture.nativeElement
          .querySelector('.sr-only[aria-live="polite"][aria-atomic="true"]')
          .textContent.trim();
      fixture.detectChanges();
      const menu = testid('user-menu-trigger');
      expect(menu.disabled).toBe(false);
      expect(menu.getAttribute('aria-label')).toBe('Menu utilisateur');
      expect(announced()).toBe('');

      logoutFlow.isRunning.set(true);
      fixture.detectChanges();

      expect(menu.disabled).toBe(true);
      expect(menu.getAttribute('aria-label')).toBe('Déconnexion en cours...');
      expect(announced()).toBe('Déconnexion en cours, un instant...');
    });
  });

  describe('Template Rendering', () => {
    beforeEach(() => {
      fixture.detectChanges();
    });

    it('should render sidenav container', () => {
      const sidenavContainer = fixture.nativeElement.querySelector(
        'mat-sidenav-container',
      );
      expect(sidenavContainer).toBeTruthy();
    });

    it('should render toolbar with user menu', () => {
      const toolbar = fixture.nativeElement.querySelector('mat-toolbar');
      const userMenuButton = fixture.nativeElement.querySelector(
        '[data-testid="user-menu-trigger"]',
      );

      expect(toolbar).toBeTruthy();
      expect(userMenuButton).toBeTruthy();
    });

    it('renders the OAuth profile picture when Supabase provides one', () => {
      mockAuthStore.user.set({
        email: 'test@example.com',
        user_metadata: { avatar_url: 'https://example.com/avatar.jpg' },
      });
      fixture.detectChanges();

      const avatar = fixture.nativeElement.querySelector(
        '[data-testid="user-avatar-image"]',
      ) as HTMLImageElement;
      expect(avatar.src).toBe('https://example.com/avatar.jpg');
      expect(avatar.alt).toBe('');
    });

    it('falls back to the email initial when no profile picture is available', () => {
      const fallback = fixture.nativeElement.querySelector(
        '[data-testid="user-avatar-fallback"]',
      ) as HTMLElement;

      expect(fallback.textContent?.trim()).toBe('T');
    });
  });

  describe('Accessibility', () => {
    beforeEach(() => {
      fixture.detectChanges();
    });

    it('should have aria-hidden on decorative icons when menu is open', async () => {
      const userMenuButton = fixture.nativeElement.querySelector(
        '[data-testid="user-menu-trigger"]',
      );
      userMenuButton.click();
      fixture.detectChanges();
      await fixture.whenStable();

      const icon = fixture.nativeElement.querySelector(
        'mat-icon[matMenuItemIcon]',
      );
      if (icon) {
        expect(icon.getAttribute('aria-hidden')).toBe('true');
      }
    });
  });
});
