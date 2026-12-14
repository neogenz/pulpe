import { formatNumber } from '@angular/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ANALYTICS_EVENTS } from 'pulpe-shared';

import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { PostHogService } from '@core/analytics/posthog';
import { UserSettingsStore } from '@core/user-settings';
import { ReconcileGuide } from './reconcile-guide';
import {
  GUIDE_SCENES,
  guideAction,
  type GuideOutcome,
  type GuideSource,
} from './reconcile-guide.model';

function setup(source: GuideSource = 'auto') {
  const postHog = { captureEvent: vi.fn() };
  TestBed.configureTestingModule({
    imports: [ReconcileGuide],
    providers: [
      provideZonelessChangeDetection(),
      ...provideTranslocoForTest(),
      { provide: PostHogService, useValue: postHog },
      { provide: UserSettingsStore, useValue: { currency: signal('CHF') } },
    ],
  });
  const fixture = TestBed.createComponent(ReconcileGuide);
  fixture.componentRef.setInput('source', source);
  const finished: GuideOutcome[] = [];
  fixture.componentInstance.finished.subscribe((outcome) =>
    finished.push(outcome),
  );
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const byTestId = <T extends HTMLElement = HTMLElement>(id: string) =>
    host.querySelector<T>(`[data-testid="${id}"]`);
  const click = async (id: string) => {
    byTestId(id)?.click();
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const endEvents = () =>
    postHog.captureEvent.mock.calls.filter(
      ([name]) =>
        name === ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_COMPLETED ||
        name === ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_SKIPPED,
    );
  return { fixture, host, postHog, finished, byTestId, click, endEvents };
}

/** The app writes whole CHF amounts with the Swiss apostrophe. */
const n = (value: number) => formatNumber(value, 'de-CH', '1.0-0');

const text = (element: HTMLElement | null) =>
  element?.textContent?.replace(/\s+/g, ' ').trim();

describe('ReconcileGuide', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('should list the three scenes and end on « Comparer maintenant »', () => {
    expect(GUIDE_SCENES).toEqual(['same', 'gap', 'card']);
    expect(guideAction(0)).toBe('next');
    expect(guideAction(1)).toBe('next');
    expect(guideAction(2)).toBe('start');
  });

  it('should walk the three scenes, each with its title and sentence, the drawing hidden', async () => {
    const view = setup();
    const expected = [
      [
        'Pulpe et ta banque doivent dire pareil',
        'Tout ce que tu pointes dans Pulpe est déjà passé sur ton compte. Les deux totaux sont donc égaux.',
        'Suivant',
        'Étape 1 sur 3',
      ],
      [
        "Un écart ? Pulpe te montre d'où il vient",
        "Souvent, c'est une dépense pas encore pointée. Tu la pointes ici, c'est réglé.",
        'Suivant',
        'Étape 2 sur 3',
      ],
      [
        'Carte de crédit : le débit arrive plus tard',
        "Tu as pointé un achat payé par carte, mais il n'est pas encore sorti de ton compte en banque. Ajoute ta carte en Je dois avec ce montant.",
        'Comparer maintenant',
        'Étape 3 sur 3',
      ],
    ];

    for (const [index, [title, body, primary, dots]] of expected.entries()) {
      expect(text(view.host.querySelector('h2'))).toBe(title);
      expect(view.host.querySelector('p.sentence')?.textContent?.trim()).toBe(
        body,
      );
      expect(
        view.byTestId('reconcile-guide-scene')?.getAttribute('aria-hidden'),
      ).toBe('true');
      expect(text(view.byTestId('reconcile-guide-primary'))).toBe(primary);
      expect(
        view.byTestId('reconcile-guide-dots')?.getAttribute('aria-label'),
      ).toBe(dots);
      if (index < 2) await view.click('reconcile-guide-primary');
    }
  });

  it('should focus the title on open, with the sentence as its description', async () => {
    const view = setup();
    await view.fixture.whenStable();

    const title = view.byTestId('reconcile-guide-title');
    expect(document.activeElement).toBe(title);
    expect(title?.getAttribute('aria-describedby')).toBe(
      view.host.querySelector('p.sentence')?.id,
    );
  });

  it('should chain 1000, 900, 800 on the three scenes, whole numbers with the thousands separator', async () => {
    const view = setup();
    const scene = () => text(view.byTestId('reconcile-guide-scene'));
    const arrivals = () =>
      [...view.host.querySelectorAll('.swap .in')].map((el) =>
        text(el as HTMLElement),
      );
    const sentence = () => text(view.host.querySelector('p.sr-only'));

    expect(scene()).toContain(n(1000));
    expect(scene()).not.toContain('.00');
    expect(sentence()).toBe(
      `Exemple : ta banque affiche ${n(1000)}, Pulpe a ${n(1000)} de pointé. Pareil des deux côtés.`,
    );

    await view.click('reconcile-guide-primary');
    expect(scene()).toContain('Essence');
    expect(arrivals()).toEqual(['900']);
    expect(sentence()).toBe(
      `Exemple : ta banque affiche 900, Pulpe ${n(1000)}. Tu pointes l'essence de 100 : 900 des deux côtés.`,
    );

    await view.click('reconcile-guide-primary');
    expect(scene()).toContain('Carte de crédit');
    expect(scene()).toContain('Je dois 100');
    expect(scene()).toContain('Restaurant, pas encore sorti du compte');
    expect(arrivals()).toEqual(['800']);
    expect(sentence()).toBe(
      "Exemple : tu as pointé le restaurant de 100 payé par carte. Côté banque, il n'est pas encore sorti du compte : Pulpe affiche 800, ta banque 900. Tu ajoutes ta carte de crédit en Je dois, 100 : 800 des deux côtés.",
    );
  });

  it('should open with the source and end once as completed on « Comparer maintenant »', async () => {
    const view = setup('help');
    await view.click('reconcile-guide-primary');
    await view.click('reconcile-guide-primary');

    await view.click('reconcile-guide-primary');
    view.fixture.destroy();

    expect(view.postHog.captureEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_VIEWED,
      { source: 'help' },
    );
    expect(view.endEvents()).toEqual([
      [
        ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_COMPLETED,
        { source: 'help' },
      ],
    ]);
    expect(view.finished).toEqual(['completed']);
  });

  it('should end once as skipped on « Passer », from any scene', async () => {
    const view = setup();
    await view.click('reconcile-guide-primary');

    await view.click('reconcile-guide-skip');
    view.fixture.destroy();

    expect(view.endEvents()).toEqual([
      [
        ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_SKIPPED,
        { source: 'auto' },
      ],
    ]);
    expect(view.finished).toEqual(['skipped']);
  });

  it('should count a close from outside (Escape, backdrop) as skipped', () => {
    const view = setup();

    view.fixture.destroy();

    expect(view.endEvents()).toEqual([
      [
        ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_SKIPPED,
        { source: 'auto' },
      ],
    ]);
    expect(view.finished).toEqual([]);
  });
});
