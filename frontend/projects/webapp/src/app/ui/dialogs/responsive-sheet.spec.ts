import { BreakpointObserver } from '@angular/cdk/layout';
import {
  Component,
  createEnvironmentInjector,
  DestroyRef,
  EnvironmentInjector,
  provideZonelessChangeDetection,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ResponsiveSheet } from './responsive-sheet';

@Component({ template: '' })
class Body {}

const SIZE = { width: '480px', maxHeight: 'calc(100dvh - 48px)' };
const CONFIG = {
  data: { gap: 12 },
  ariaLabel: 'Autres raisons',
  panelClass: 'a-sheet',
  disableClose: true,
};

function setup(isHandset: boolean) {
  const closed = new Subject<string | undefined>();
  const finish = (answer?: string) => {
    closed.next(answer);
    closed.complete();
  };
  const ref = {
    afterDismissed: () => closed,
    afterClosed: () => closed,
    dismiss: vi.fn(finish),
    close: vi.fn(finish),
  };
  const openSheet = vi.fn(() => ref);
  const openDialog = vi.fn(() => ref);
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: MatBottomSheet, useValue: { open: openSheet } },
      { provide: MatDialog, useValue: { open: openDialog } },
      { provide: BreakpointObserver, useValue: { isMatched: () => isHandset } },
    ],
  });
  return { ref, openSheet, openDialog, sheet: TestBed.inject(ResponsiveSheet) };
}

describe('ResponsiveSheet', () => {
  it('should fill the phone with a bottom sheet, without the size of the dialog', async () => {
    const { ref, openSheet, openDialog, sheet } = setup(true);

    const answer = sheet.open(Body, { ...CONFIG, dialogSize: SIZE });
    ref.dismiss('leave');

    await expect(answer).resolves.toBe('leave');
    expect(openSheet).toHaveBeenCalledExactlyOnceWith(Body, CONFIG);
    expect(openDialog).not.toHaveBeenCalled();
  });

  it('should open a dialog of the given size on a wider screen', async () => {
    const { ref, openSheet, openDialog, sheet } = setup(false);

    const answer = sheet.open(Body, { ...CONFIG, dialogSize: SIZE });
    ref.close('leave');

    await expect(answer).resolves.toBe('leave');
    expect(openDialog).toHaveBeenCalledExactlyOnceWith(Body, {
      ...CONFIG,
      ...SIZE,
      maxWidth: 'calc(100vw - 48px)',
    });
    expect(openSheet).not.toHaveBeenCalled();
  });

  it.each([
    { frame: 'bottom sheet', isHandset: true },
    { frame: 'dialog', isHandset: false },
  ])(
    'should close its own $frame when the step that opened it goes',
    async ({ isHandset }) => {
      const { ref, sheet } = setup(isHandset);
      const owner = createEnvironmentInjector(
        [],
        TestBed.inject(EnvironmentInjector),
      );

      const answer = sheet.open(
        Body,
        { ...CONFIG, dialogSize: SIZE },
        owner.get(DestroyRef),
      );
      owner.destroy();

      await expect(answer).resolves.toBeUndefined();
      expect(isHandset ? ref.dismiss : ref.close).toHaveBeenCalledTimes(1);
      expect(isHandset ? ref.close : ref.dismiss).not.toHaveBeenCalled();
    },
  );
});
