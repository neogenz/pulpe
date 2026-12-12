import { formatNumber } from '@angular/common';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { ANALYTICS_EVENTS } from 'pulpe-shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AnalyticsService } from '@core/analytics';
import { CURRENCY_CONFIG } from '@core/currency';
import { UserSettingsStore } from '@core/user-settings';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import {
  SeparatedGuideDialog,
  type SeparatedGuideDialogData,
  type SeparatedGuideResult,
} from './separated-guide-dialog';
import {
  SEPARATED_GUIDE_SAMPLE,
  separatedGuideFigures,
} from './separated-guide.model';

const figures = separatedGuideFigures(SEPARATED_GUIDE_SAMPLE);
const fmt = (value: number, currency: 'CHF' | 'EUR' = 'CHF') =>
  formatNumber(value, CURRENCY_CONFIG[currency].numberLocale, '1.0-0');

describe('SeparatedGuideDialog', () => {
  const captureEvent = vi.fn();
  let closed: Subject<SeparatedGuideResult>;
  let close: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<SeparatedGuideDialog>;

  const byTestId = (id: string) =>
    fixture.nativeElement.querySelector(
      `[data-testid="${id}"]`,
    ) as HTMLElement | null;
  const text = (element: Element | null) =>
    element?.textContent?.replace(/\s+/g, ' ').trim();
  const scene = () => text(fixture.nativeElement.querySelector('.scene'));
  /** A figure that changes is replaced in place: the old one fades out, the new one fades in. */
  const swaps = () =>
    [...fixture.nativeElement.querySelectorAll('.swap')].map((el) => [
      text(el.querySelector('.out')),
      text(el.querySelector('.in')),
    ]);

  async function setup(
    data: SeparatedGuideDialogData = { source: 'auto' },
    currency: 'CHF' | 'EUR' = 'CHF',
  ): Promise<void> {
    vi.clearAllMocks();
    TestBed.resetTestingModule();
    closed = new Subject<SeparatedGuideResult>();
    close = vi.fn((result: SeparatedGuideResult) => closed.next(result));
    TestBed.configureTestingModule({
      imports: [SeparatedGuideDialog],
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        {
          provide: MatDialogRef,
          useValue: { close, afterClosed: () => closed },
        },
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: AnalyticsService, useValue: { captureEvent } },
        {
          provide: UserSettingsStore,
          useValue: { currency: signal(currency) },
        },
      ],
    });
    fixture = TestBed.createComponent(SeparatedGuideDialog);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function press(id: string): Promise<void> {
    byTestId(id)?.click();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const endEvents = () =>
    captureEvent.mock.calls.filter(
      ([event]) => event !== ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_VIEWED,
    );

  beforeEach(() => vi.clearAllMocks());

  it('should report the opening with its source', async () => {
    await setup({ source: 'help' });

    expect(captureEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_VIEWED,
      { source: 'help' },
    );
  });

  it('should announce the scene text to a screen reader when it changes', async () => {
    await setup();
    const live = byTestId('separated-guide-live')!;

    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.contains(byTestId('separated-guide-title'))).toBe(true);
  });

  it('should walk the three scenes with their title, sentence, button and step label', async () => {
    await setup();
    const expected = [
      [
        "De l'argent à suivre, pas à dépenser",
        "Un compte commun, l'argent d'un chantier : je le suis ici, mais il ne compte pas dans ton disponible.",
        'Suivant',
        'Étape 1 sur 3',
      ],
      [
        'Le loyer ne touche pas ton disponible',
        `Choisis le compte commun pour ton loyer de ${fmt(2000)} : il baisse, ton disponible ne bouge pas.`,
        'Suivant',
        'Étape 2 sur 3',
      ],
      [
        'Ta part sort de ton budget',
        `Ta part de ${fmt(1000)} est une dépense de ton budget, versée sur le compte commun : ton disponible baisse une fois, le compte commun monte.`,
        'Compris',
        'Étape 3 sur 3',
      ],
    ];

    expect(
      fixture.nativeElement.querySelector('p.sentence')?.textContent,
    ).toContain('chantier\u00a0:');

    for (const [index, [title, body, primary, dots]] of expected.entries()) {
      expect(text(fixture.nativeElement.querySelector('h2'))).toBe(title);
      expect(text(fixture.nativeElement.querySelector('p.sentence'))).toBe(
        body,
      );
      expect(text(byTestId('separated-guide-primary'))).toBe(primary);
      expect(byTestId('separated-guide-dots')?.getAttribute('aria-label')).toBe(
        dots,
      );
      expect(byTestId('separated-guide-skip')).not.toBeNull();
      if (index < 2) await press('separated-guide-primary');
    }
  });

  it('should show on scene 1 the available and the separated account with its badge', async () => {
    await setup();

    expect(scene()).toContain('Disponible à dépenser');
    expect(scene()).toContain('Compte commun');
    expect(scene()).toContain(fmt(4000));
    expect(scene()).toContain(fmt(3000));
    expect(scene()).toContain('Séparé du budget');
    expect(byTestId('separated-guide-badge')?.className).toContain(
      'bg-surface-container-high',
    );
  });

  it('should put the rent in the separated account card on scene 2, the available still', async () => {
    await setup();
    await press('separated-guide-primary');

    expect(swaps()).toEqual([[fmt(3000), fmt(figures.accountAfterRent)]]);
    expect(scene()).toContain(fmt(4000));
    expect(scene()).toContain('Ton disponible ne bouge pas');
    const rent = text(fixture.nativeElement.querySelector('.account .rent'));
    expect(rent).toContain(`−${fmt(2000)}`);
    expect(rent).toContain('Loyer');
    expect(scene()).not.toMatch(/[↗↘→]/);
  });

  it('should move both figures on scene 3 and show the share pill', async () => {
    await setup();
    await press('separated-guide-primary');
    await press('separated-guide-primary');

    expect(swaps()).toEqual([
      [fmt(4000), fmt(figures.availableAfterShare)],
      [fmt(figures.accountAfterRent), fmt(figures.accountAfterShare)],
    ]);
    expect(text(fixture.nativeElement.querySelector('.pill'))).toContain(
      `Ta part ${fmt(1000)}`,
    );
    expect(scene()).not.toContain('→');
  });

  it('should read each example as one sentence, with the figures of the currency', async () => {
    await setup({ source: 'auto' }, 'EUR');
    await press('separated-guide-primary');

    expect(text(fixture.nativeElement.querySelector('p.sr-only'))).toBe(
      `Exemple : le loyer de ${fmt(2000, 'EUR')} fait passer le compte commun de ${fmt(3000, 'EUR')} à ${fmt(1000, 'EUR')}, ton disponible ne bouge pas.`.replace(
        /\s+/g,
        ' ',
      ),
    );
  });

  it('should hide the drawing from screen readers, never the sentence', async () => {
    await setup();

    const drawing = fixture.nativeElement.querySelector('.scene');
    expect(drawing.getAttribute('aria-hidden')).toBe('true');
    expect(
      drawing.contains(fixture.nativeElement.querySelector('p.sr-only')),
    ).toBe(false);
  });

  it('should close with "completed" on « Compris » and send one completed event', async () => {
    await setup({ source: 'help' });
    await press('separated-guide-primary');
    await press('separated-guide-primary');

    await press('separated-guide-primary');

    expect(close).toHaveBeenCalledWith('completed');
    expect(endEvents()).toEqual([
      [ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_COMPLETED, { source: 'help' }],
    ]);
  });

  it('should send a single skipped event for « Passer » then Escape', async () => {
    await setup();
    await press('separated-guide-primary');

    await press('separated-guide-skip');
    closed.next(undefined);

    expect(endEvents()).toEqual([
      [ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_SKIPPED, { source: 'auto' }],
    ]);
  });

  it('should count Escape or a click outside as skipped', async () => {
    await setup();

    closed.next(undefined);

    expect(endEvents()).toEqual([
      [ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_SKIPPED, { source: 'auto' }],
    ]);
  });
});
