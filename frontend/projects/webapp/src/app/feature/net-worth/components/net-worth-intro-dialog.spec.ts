import { formatNumber } from '@angular/common';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { ANALYTICS_EVENTS } from 'pulpe-shared';
import { describe, expect, it, vi } from 'vitest';
import { PostHogService } from '@core/analytics';
import { UserSettingsStore } from '@core/user-settings';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import {
  NetWorthIntroDialog,
  type NetWorthIntroDialogData,
  type NetWorthIntroResult,
} from './net-worth-intro-dialog';

/** The app writes whole CHF amounts with the Swiss apostrophe, the code after the figure. */
const chf = (value: number) => `${formatNumber(value, 'de-CH', '1.0-0')} CHF`;

describe('NetWorthIntroDialog', () => {
  const captureEvent = vi.fn();
  let closed: Subject<NetWorthIntroResult>;
  let close: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<NetWorthIntroDialog>;

  const byTestId = (id: string) =>
    fixture.nativeElement.querySelector(
      `[data-testid="${id}"]`,
    ) as HTMLElement | null;

  async function setup(data: NetWorthIntroDialogData): Promise<void> {
    vi.clearAllMocks();
    closed = new Subject<NetWorthIntroResult>();
    close = vi.fn((result: NetWorthIntroResult) => closed.next(result));
    TestBed.configureTestingModule({
      imports: [NetWorthIntroDialog],
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        {
          provide: MatDialogRef,
          useValue: { close, afterClosed: () => closed },
        },
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: PostHogService, useValue: { captureEvent } },
        { provide: UserSettingsStore, useValue: { currency: signal('CHF') } },
      ],
    });
    fixture = TestBed.createComponent(NetWorthIntroDialog);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function tapPrimary(times = 1): Promise<void> {
    for (let i = 0; i < times; i++) {
      byTestId('net-worth-intro-primary')?.click();
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }

  const endEvents = () =>
    captureEvent.mock.calls.filter(
      ([event]) => event !== ANALYTICS_EVENTS.NET_WORTH_INTRO_VIEWED,
    );

  it('should report the opening with its source', async () => {
    await setup({ source: 'help', isEmpty: false });

    expect(captureEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.NET_WORTH_INTRO_VIEWED,
      { source: 'help' },
    );
  });

  it('should read each example as one sentence with the validated amounts', async () => {
    await setup({ source: 'auto', isEmpty: false });
    const caption = () =>
      fixture.nativeElement
        .querySelector('p.sr-only')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim();

    expect(caption()).toBe(
      `Exemple : compte courant ${chf(4000)}, compte épargne ${chf(1000)} et voiture ${chf(5000)}, ${chf(10000)} en tout.`,
    );
    await tapPrimary();
    expect(caption()).toBe(
      `Exemple : ${chf(10000)} moins un crédit de ${chf(3000)}, fortune nette ${chf(7000)}.`,
    );
    await tapPrimary();
    expect(caption()).toBe(
      `Exemple : dans ton budget de décembre, ton épargne de ${chf(1000)} est prise sur ton compte courant et versée sur ton compte épargne. Tu la pointes : dans Mon patrimoine, le compte courant perd ${chf(1000)} et passe de ${chf(4000)} à ${chf(3000)}, le compte épargne gagne ${chf(1000)} et passe de ${chf(1000)} à ${chf(2000)}.`,
    );
  });

  it('should show on slide 3 the budget line taken from one account and paid into the other, with what each one loses and gains', async () => {
    await setup({ source: 'auto', isEmpty: false });
    await tapPrimary(2);
    const scene = byTestId('net-worth-intro-scene') as HTMLElement;
    const text = (el: Element | null) =>
      el?.textContent?.replace(/\s+/g, ' ').trim();
    const swaps = [...scene.querySelectorAll('.s-swap')].map((el) =>
      [el.querySelector('.s-out'), el.querySelector('.s-in')].map(text),
    );

    expect(text(scene)).toMatch(/Mon budget · décembre ?Exemple/);
    expect(text(scene.querySelector('.line'))).toMatch(
      new RegExp(`Épargne.*${chf(1000)}$`),
    );
    expect(text(scene.querySelector('.hub-title'))).toBe('Mon patrimoine');
    expect(
      [...scene.querySelectorAll('.account')].map((account) =>
        [...account.children].slice(1, 3).map(text),
      ),
    ).toEqual([
      ['Pris sur', 'Compte courant'],
      ['Versée sur', 'Compte épargne'],
    ]);
    expect([...scene.querySelectorAll('.sign')].map(text)).toEqual(['−', '+']);
    expect([...scene.querySelectorAll('.delta')].map(text)).toEqual([
      '−1’000',
      '+1’000',
    ]);
    expect(swaps).toEqual([
      ['À pointer', 'Pointé'],
      ['Soldes avant pointage', 'Soldes après pointage'],
      [chf(4000), chf(3000)],
      [chf(1000), chf(2000)],
    ]);
    expect(scene.textContent).not.toContain('Ma fortune nette');
  });

  it('should explain on slide 3 that checking moves the money, and on slide 1 how to fix a balance', async () => {
    await setup({ source: 'auto', isEmpty: false });
    const page = () => text(fixture.nativeElement);
    const text = (el: Element) => el.textContent?.replace(/\s+/g, ' ');

    expect(page()).toContain(
      'Ta banque affiche un autre montant ? Tape le nouveau.',
    );
    await tapPrimary(2);
    expect(page()).toContain("Pointer déplace l'argent");
    expect(page()).toContain(
      `Ton épargne de ${chf(1000)} est prise sur ton compte courant et versée sur ton compte épargne. Quand tu la pointes, Pulpe fait ce mouvement.`,
    );
  });

  it('should walk the three steps and drop « Plus tard » on the last one', async () => {
    await setup({ source: 'auto', isEmpty: false });
    expect(byTestId('net-worth-intro-skip')).not.toBeNull();

    await tapPrimary(2);

    expect(byTestId('net-worth-intro-skip')).toBeNull();
    expect(close).not.toHaveBeenCalled();
  });

  it('should close with "close" from a filled net worth and send one completed event', async () => {
    await setup({ source: 'auto', isEmpty: false });

    await tapPrimary(2);
    expect(byTestId('net-worth-intro-primary')?.textContent?.trim()).toBe(
      'Compris',
    );
    await tapPrimary();

    expect(close).toHaveBeenCalledWith('close');
    expect(endEvents()).toEqual([
      [
        ANALYTICS_EVENTS.NET_WORTH_INTRO_COMPLETED,
        { source: 'auto', action: 'close' },
      ],
    ]);
  });

  it('should close with "add" from an empty net worth', async () => {
    await setup({ source: 'auto', isEmpty: true });

    await tapPrimary(2);
    expect(byTestId('net-worth-intro-primary')?.textContent?.trim()).toBe(
      'Ajouter mon premier compte',
    );
    await tapPrimary();

    expect(close).toHaveBeenCalledWith('add');
    expect(endEvents()).toEqual([
      [
        ANALYTICS_EVENTS.NET_WORTH_INTRO_COMPLETED,
        { source: 'auto', action: 'add_asset' },
      ],
    ]);
  });

  it('should count Escape or a backdrop click as skipped at the current step', async () => {
    await setup({ source: 'auto', isEmpty: false });
    await tapPrimary(1);

    closed.next(undefined);

    expect(endEvents()).toEqual([
      [ANALYTICS_EVENTS.NET_WORTH_INTRO_SKIPPED, { source: 'auto', step: 1 }],
    ]);
  });
});
