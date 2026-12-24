import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  MAT_DIALOG_DATA,
  type MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { TranslocoService } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import {
  confirm,
  ConfirmationDialog,
  type ConfirmationDialogData,
} from './confirmation-dialog';

// eslint-disable-next-line boundaries/no-unknown -- JSON asset, not a layer import
import en from '../../../../public/i18n/en.json';

async function render(data: ConfirmationDialogData) {
  TestBed.configureTestingModule({
    imports: [ConfirmationDialog],
    providers: [
      provideZonelessChangeDetection(),
      ...provideTranslocoForTest({ en }),
      { provide: MatDialogRef, useValue: { close: vi.fn() } },
      { provide: MAT_DIALOG_DATA, useValue: data },
    ],
  });
  TestBed.inject(TranslocoService).setActiveLang('en');

  const fixture = TestBed.createComponent(ConfirmationDialog);
  fixture.detectChanges();
  await fixture.whenStable();

  const label = (testId: string): string | undefined =>
    fixture.nativeElement
      .querySelector(`[data-testid="${testId}"]`)
      ?.textContent.trim();

  return {
    labels: {
      cancel: label('confirmation-cancel-button'),
      confirm: label('confirmation-confirm-button'),
    },
    confirmButton: fixture.nativeElement.querySelector(
      '[data-testid="confirmation-confirm-button"]',
    ) as HTMLButtonElement,
  };
}

describe('ConfirmationDialog', () => {
  it('should label the buttons in the active language when the caller passes none', async () => {
    const { labels } = await render({ title: 'Delete?', message: 'Sure?' });

    expect(labels).toEqual({ cancel: 'Cancel', confirm: 'Confirm' });
  });

  it('should keep the labels the caller passes', async () => {
    const { labels } = await render({
      title: 'Delete?',
      message: 'Sure?',
      cancelText: 'Keep',
      confirmText: 'Delete',
    });

    expect(labels).toEqual({ cancel: 'Keep', confirm: 'Delete' });
  });

  it('should paint the confirm button with the error color when the caller asks for warn', async () => {
    const { confirmButton } = await render({
      title: 'Delete?',
      message: 'Sure?',
      confirmColor: 'warn',
    });

    expect(confirmButton.classList).toContain('warn-theme');
  });

  it('should keep the theme color on the confirm button otherwise', async () => {
    const { confirmButton } = await render({
      title: 'Save?',
      message: 'Sure?',
    });

    expect(confirmButton.classList).not.toContain('warn-theme');
  });
});

describe('confirm', () => {
  const data = { title: 'Delete?', message: 'Sure?' };
  const dialogAnswering = (answer: unknown) => {
    const open = vi.fn(() => ({ afterClosed: () => of(answer) }));
    return { open, dialog: { open } as unknown as MatDialog };
  };

  it.each([
    [true, true],
    [false, false],
    [undefined, false],
  ])('should read the answer %s as %s', async (answer, expected) => {
    expect(await confirm(dialogAnswering(answer).dialog, data)).toBe(expected);
  });

  it('should be 400px wide unless the caller says otherwise', async () => {
    const { dialog, open } = dialogAnswering(true);

    await confirm(dialog, data);
    await confirm(dialog, data, { width: '500px', maxWidth: '90vw' });

    expect(open.mock.calls).toEqual([
      [ConfirmationDialog, { width: '400px', data }],
      [ConfirmationDialog, { width: '500px', maxWidth: '90vw', data }],
    ]);
  });
});
