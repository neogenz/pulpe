import {
  Component,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { StepGuide } from './step-guide';

@Component({
  imports: [StepGuide],
  template: `
    <pulpe-step-guide
      [(step)]="step"
      [count]="3"
      doneLabel="Compris"
      [skipLabel]="skipLabel()"
      testIdPrefix="guide"
      (completed)="completed = completed + 1"
      (skipped)="skipped = skipped + 1"
    >
      <ng-template #scene let-index
        ><span class="drawing">scene {{ index }}</span></ng-template
      >
      <ng-template #title let-index>Titre {{ index }}</ng-template>
      <ng-template #body let-index>Texte {{ index }}</ng-template>
    </pulpe-step-guide>
  `,
})
class Host {
  readonly step = signal(0);
  readonly skipLabel = signal<string | null>('Passer');
  completed = 0;
  skipped = 0;
}

describe('StepGuide', () => {
  let fixture: ComponentFixture<Host>;
  let host: HTMLElement;
  let finishAnimations: () => void;
  let cancelAnimations: () => void;
  let reducedMotion: boolean;

  const byTestId = (id: string) =>
    host.querySelector<HTMLElement>(`[data-testid="guide-${id}"]`);
  const drawing = () => host.querySelector('.drawing');
  const settle = async () => {
    // Animation promises settle on the microtask queue, then the signal change needs a render.
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const press = async (id: string) => {
    byTestId(id)?.click();
    await settle();
  };

  beforeEach(async () => {
    reducedMotion = false;
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: reducedMotion })),
    );
    // Each scene build starts one animation that ends when the test says so.
    Element.prototype.getAnimations = vi.fn(() => {
      const finished = new Promise<void>((resolve, reject) => {
        finishAnimations = resolve;
        cancelAnimations = () => reject(new Error('cancelled'));
      });
      return [
        { finished, effect: { getComputedTiming: () => ({ iterations: 1 }) } },
      ] as unknown as Animation[];
    });
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
      ],
    });
    fixture = TestBed.createComponent(Host);
    host = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (Element.prototype as { getAnimations?: unknown }).getAnimations;
  });

  it('should advance with the main button and emit completed on the last step', async () => {
    const label = () => byTestId('primary')?.textContent?.trim();
    expect(host.querySelector('h2')?.textContent).toContain('Titre 0');
    expect(label()).toBe('Suivant');

    await press('primary');
    expect(label()).toBe('Suivant');
    await press('primary');
    expect(label()).toBe('Compris');
    expect(fixture.componentInstance.step()).toBe(2);
    expect(fixture.componentInstance.completed).toBe(0);
    expect(host.querySelector('p.sentence')?.textContent).toContain('Texte 2');

    await press('primary');
    expect(fixture.componentInstance.step()).toBe(2);
    expect(fixture.componentInstance.completed).toBe(1);
  });

  it('should hide Retour on step 1, show it after, and rebuild the scene when going back', async () => {
    expect(byTestId('back')).toBeNull();

    await press('primary');
    const before = drawing();
    expect(byTestId('back')?.textContent).toContain('Retour');

    await press('back');
    expect(fixture.componentInstance.step()).toBe(0);
    expect(drawing()).not.toBe(before);
    expect(drawing()?.textContent).toBe('scene 0');
    expect(byTestId('back')).toBeNull();
  });

  it('should offer Rejouer only once the animations are done, and replay without changing step', async () => {
    expect(byTestId('replay')).toBeNull();

    finishAnimations();
    await settle();
    const replay = byTestId('replay');
    expect(replay?.getAttribute('aria-label')).toBe("Rejouer l'animation");
    expect(replay?.closest('[aria-hidden="true"]')).toBeNull();

    const before = drawing();
    await press('replay');
    expect(fixture.componentInstance.step()).toBe(0);
    expect(drawing()).not.toBe(before);
    expect(byTestId('replay')).toBeNull();

    finishAnimations();
    await settle();
    expect(byTestId('replay')).not.toBeNull();
  });

  it('should keep the keyboard focus on the title when Rejouer or Retour leaves the page', async () => {
    // Focus only lands on an element that is in the document.
    document.body.append(host);
    finishAnimations();
    await settle();
    byTestId('replay')?.focus();
    await press('replay');
    expect(document.activeElement).toBe(byTestId('title'));

    await press('primary');
    byTestId('back')?.focus();
    await press('back');
    expect(byTestId('back')).toBeNull();
    expect(document.activeElement).toBe(byTestId('title'));

    await press('primary');
    await press('primary');
    byTestId('back')?.focus();
    await press('back');
    expect(document.activeElement).toBe(byTestId('back'));
    host.remove();
  });

  it('should keep Rejouer hidden when the animations were cancelled by a replay', async () => {
    cancelAnimations();
    await settle();

    expect(byTestId('replay')).toBeNull();
  });

  it('should never offer Rejouer under prefers-reduced-motion', async () => {
    reducedMotion = true;
    await press('primary');
    finishAnimations();
    await settle();

    expect(byTestId('replay')).toBeNull();
  });

  it('should announce the step on dots that nothing can click or focus', () => {
    const dots = byTestId('dots')!;

    expect(dots.getAttribute('role')).toBe('img');
    expect(dots.getAttribute('aria-label')).toBe('Étape 1 sur 3');
    expect(dots.children).toHaveLength(3);
    expect(dots.querySelectorAll('button, [tabindex], a')).toHaveLength(0);
  });

  it('should show the skip button only when the guide gives a label', async () => {
    expect(byTestId('skip')?.textContent).toContain('Passer');
    await press('skip');
    expect(fixture.componentInstance.skipped).toBe(1);

    fixture.componentInstance.skipLabel.set(null);
    await settle();
    expect(byTestId('skip')).toBeNull();
  });

  it('should keep every step text in the layout, hidden from screen readers', () => {
    const sizers = host.querySelectorAll('.text-sizer');

    expect(sizers).toHaveLength(3);
    expect(sizers[2].getAttribute('aria-hidden')).toBe('true');
    expect(sizers[2].textContent).toContain('Texte 2');
  });
});
