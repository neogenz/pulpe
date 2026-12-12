import { formatNumber } from '@angular/common';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { ANALYTICS_EVENTS } from 'pulpe-shared';
import { describe, expect, it, vi } from 'vitest';
import { AnalyticsService } from '@core/analytics';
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
        { provide: AnalyticsService, useValue: { captureEvent } },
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
      `Exemple : tu coches une épargne de ${chf(1000)} dans ton budget. Le compte courant passe de ${chf(4000)} à ${chf(3000)}, le compte épargne de ${chf(1000)} à ${chf(2000)}.`,
    );
  });

  it('should show on slide 3 the checked line and the two accounts moving, no net worth and no dashed box', async () => {
    await setup({ source: 'auto', isEmpty: false });
    await tapPrimary(2);
    const scene = byTestId('net-worth-intro-scene') as HTMLElement;
    const swaps = [...scene.querySelectorAll('.s-swap')].map((el) =>
      [el.querySelector('.s-out'), el.querySelector('.s-in')].map((n) =>
        n?.textContent?.replace(/\s+/g, ' ').trim(),
      ),
    );

    expect(swaps).toEqual([
      [chf(4000), chf(3000)],
      [chf(1000), chf(2000)],
    ]);
    expect(scene.textContent).toContain('Compte épargne');
    expect(scene.textContent).toContain('Par défaut');
    expect(scene.querySelector('.mover')?.textContent?.trim()).toBe(chf(1000));
    expect(scene.textContent).not.toContain('Ma fortune nette');
    expect(scene.querySelector('.hint')).toBeNull();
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

    await tapPrimary(3);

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

    await tapPrimary(3);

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
