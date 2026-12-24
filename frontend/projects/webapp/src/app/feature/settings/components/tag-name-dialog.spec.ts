import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { describe, expect, it, vi } from 'vitest';
import type { Tag } from 'pulpe-shared';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { ApiError } from '@core/api/api-error';
import { TagNameDialog, type TagNameDialogData } from './tag-name-dialog';

const tag: Tag = {
  id: 'tag-1',
  userId: 'user-1',
  name: 'Restos',
  createdAt: '2026-07-01T00:00:00.000Z',
  updatedAt: '2026-07-01T00:00:00.000Z',
};

describe('TagNameDialog', () => {
  let fixture: ComponentFixture<TagNameDialog>;
  let dialogRef: { close: ReturnType<typeof vi.fn>; disableClose: boolean };

  async function render(data: TagNameDialogData): Promise<void> {
    dialogRef = { close: vi.fn(), disableClose: false };
    TestBed.configureTestingModule({
      imports: [TagNameDialog],
      providers: [
        provideZonelessChangeDetection(),
        provideAnimationsAsync('noop'),
        ...provideTranslocoForTest(),
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: data },
      ],
    });
    fixture = TestBed.createComponent(TagNameDialog);
    await settle();
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const byTestId = <T extends HTMLElement>(testId: string): T =>
    fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const input = () => byTestId<HTMLInputElement>('tag-name-input');
  const submitButton = () =>
    byTestId<HTMLButtonElement>('tag-name-submit-button');
  const alertText = () =>
    fixture.nativeElement.querySelector('[role="alert"]').textContent.trim();

  async function type(value: string): Promise<void> {
    input().value = value;
    input().dispatchEvent(new Event('input'));
    await settle();
  }

  function pressEnter(): void {
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  }

  it('should save the trimmed name of a new tag and close', async () => {
    const save = vi.fn().mockResolvedValue(null);
    await render({ save });
    expect(submitButton().disabled).toBe(true);

    await type('  Sorties  ');
    submitButton().click();
    await settle();

    expect(save).toHaveBeenCalledWith('Sorties');
    expect(dialogRef.close).toHaveBeenCalledOnce();
  });

  it('should start from the current name and refuse to save it unchanged', async () => {
    const save = vi.fn();
    await render({ tag, save });

    expect(input().value).toBe('Restos');
    expect(submitButton().disabled).toBe(true);
    pressEnter();
    expect(save).not.toHaveBeenCalled();
  });

  it('should stay open and announce the reason until the name changes', async () => {
    const save = vi
      .fn()
      .mockRejectedValue(
        new ApiError('Conflict', 'ERR_TAG_ALREADY_EXISTS', 409, undefined),
      );
    await render({ tag, save });

    await type('restaurants');
    pressEnter();
    await settle();

    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(alertText()).toContain('Un tag porte déjà ce nom');
    expect(input().value).toBe('restaurants');

    await type('restaurant');
    expect(alertText()).toBe('');
  });

  it('should block closing and a second save while saving', async () => {
    let refuse: (error: Error) => void = () => undefined;
    const save = vi.fn(
      () => new Promise<void>((_, reject) => (refuse = reject)),
    );
    await render({ save });
    await type('Sorties');

    pressEnter();
    pressEnter();
    fixture.detectChanges();

    expect(save).toHaveBeenCalledOnce();
    expect(dialogRef.disableClose).toBe(true);
    expect(byTestId<HTMLButtonElement>('tag-name-cancel-button').disabled).toBe(
      true,
    );

    refuse(new Error('refused'));
    await settle();

    expect(dialogRef.disableClose).toBe(false);
    expect(byTestId<HTMLButtonElement>('tag-name-cancel-button').disabled).toBe(
      false,
    );
  });
});
