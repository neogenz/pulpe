import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { describe, expect, it, vi } from 'vitest';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { NameDialog, type NameDialogData } from './name-dialog';

describe('NameDialog', () => {
  let fixture: ComponentFixture<NameDialog>;
  let dialogRef: { close: ReturnType<typeof vi.fn>; disableClose: boolean };

  async function render(
    data: Pick<NameDialogData, 'save'> & Partial<NameDialogData>,
  ): Promise<void> {
    dialogRef = { close: vi.fn(), disableClose: false };
    TestBed.configureTestingModule({
      imports: [NameDialog],
      providers: [
        provideZonelessChangeDetection(),
        provideAnimationsAsync('noop'),
        ...provideTranslocoForTest(),
        { provide: MatDialogRef, useValue: dialogRef },
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            titleKey: 'settings.tags.rename',
            labelKey: 'settings.tags.nameLabel',
            maxLength: 30,
            testId: 'tag-name',
            ...data,
          } satisfies NameDialogData,
        },
      ],
    });
    fixture = TestBed.createComponent(NameDialog);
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

    await vi.waitFor(() => expect(dialogRef.close).toHaveBeenCalledOnce());
    expect(save).toHaveBeenCalledWith('Sorties');
  });

  it('should start from the current name and refuse to save it unchanged', async () => {
    const save = vi.fn();
    await render({ name: 'Restos', save });

    expect(input().value).toBe('Restos');
    expect(submitButton().disabled).toBe(true);
    pressEnter();
    expect(save).not.toHaveBeenCalled();
  });

  it('should stay open and announce the reason until the name changes', async () => {
    const save = vi.fn().mockResolvedValue('Un tag porte déjà ce nom');
    await render({ name: 'Restos', save });

    await type('restaurants');
    pressEnter();
    await settle();

    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(alertText()).toContain('Un tag porte déjà ce nom');
    expect(input().value).toBe('restaurants');

    await type('restaurant');
    expect(alertText()).toBe('');
  });

  it('should drop the last reason while the same name is saved again', async () => {
    const save = vi.fn().mockResolvedValueOnce('Hors ligne');
    await render({ save });
    await type('Sorties');
    pressEnter();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(alertText()).toContain('Hors ligne');
    });

    save.mockReturnValueOnce(new Promise(vi.fn()));
    pressEnter();
    fixture.detectChanges();

    expect(save).toHaveBeenCalledTimes(2);
    expect(alertText()).toBe('');
  });

  it('should block closing and a second save while saving', async () => {
    let refuse!: (reason: string) => void;
    const save = vi.fn(
      () => new Promise<string>((resolve) => (refuse = resolve)),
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

    refuse('Hors ligne');
    await vi.waitFor(() => expect(dialogRef.disableClose).toBe(false));
    await settle();

    expect(byTestId<HTMLButtonElement>('tag-name-cancel-button').disabled).toBe(
      false,
    );
  });

  it('should never record the name, and keep only the always readable ones out of the blur', async () => {
    await render({ save: vi.fn() });
    expect(input().maxLength).toBe(30);
    expect(input().classList).toContain('ph-no-capture');
    expect(input().classList).not.toContain('amounts-visible');

    TestBed.resetTestingModule();
    await render({ save: vi.fn(), isAlwaysReadable: true });
    expect(input().classList).toContain('ph-no-capture');
    expect(input().classList).toContain('amounts-visible');
  });
});
