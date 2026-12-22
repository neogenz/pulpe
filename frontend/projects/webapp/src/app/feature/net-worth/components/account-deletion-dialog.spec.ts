import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AccountDeletionDialog,
  type AccountDeletionDialogData,
} from './account-deletion-dialog';

describe('AccountDeletionDialog', () => {
  const close = vi.fn();

  function render(data: Partial<AccountDeletionDialogData> = {}) {
    TestBed.configureTestingModule({
      imports: [AccountDeletionDialog],
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        { provide: MatDialogRef, useValue: { close } },
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            title: 'Supprimer Chantier Dupont ?',
            message: 'annonce\nhistorique',
            canArchive: true,
            ...data,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(AccountDeletionDialog);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  const button = (root: HTMLElement, id: string) =>
    root.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);

  beforeEach(() => {
    TestBed.resetTestingModule();
    close.mockClear();
  });

  it('shows the title and the message', () => {
    const root = render();
    expect(root.querySelector('h2')?.textContent).toContain(
      'Supprimer Chantier Dupont ?',
    );
    expect(root.textContent).toContain('annonce');
  });

  it('closes with the choice made', () => {
    const root = render();
    expect(
      button(root, 'account-deletion-archive-button')?.textContent,
    ).toContain('Archiver plutôt');

    button(root, 'account-deletion-delete-button')!.click();
    expect(close).toHaveBeenLastCalledWith('delete');
    button(root, 'account-deletion-archive-button')!.click();
    expect(close).toHaveBeenLastCalledWith('archive');
    button(root, 'account-deletion-cancel-button')!.click();
    expect(close).toHaveBeenLastCalledWith(undefined);
  });

  it('paints the delete button with the error color', () => {
    const root = render();
    expect(button(root, 'account-deletion-delete-button')?.classList).toContain(
      'warn-theme',
    );
  });

  it('offers no « Archiver plutôt » for an archived account', () => {
    const root = render({ canArchive: false });
    expect(button(root, 'account-deletion-archive-button')).toBeNull();
    expect(button(root, 'account-deletion-delete-button')).not.toBeNull();
  });
});
