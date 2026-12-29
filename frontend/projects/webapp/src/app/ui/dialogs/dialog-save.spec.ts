import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { describe, expect, it, vi } from 'vitest';
import { injectDialogSave } from './dialog-save';

function setup() {
  const dialogRef = { disableClose: false };
  TestBed.configureTestingModule({
    providers: [{ provide: MatDialogRef, useValue: dialogRef }],
  });
  return {
    dialogRef,
    save: TestBed.runInInjectionContext(() => injectDialogSave()),
  };
}

describe('injectDialogSave', () => {
  it('locks the dialog while writing, ignores a second write and stays locked once saved', async () => {
    const { dialogRef, save } = setup();
    const second = vi.fn(async () => true);

    const pending = save.run(async () => true);

    expect(save.isSaving()).toBe(true);
    expect(dialogRef.disableClose).toBe(true);
    expect(await save.run(second)).toBe(false);
    expect(await pending).toBe(true);
    expect(await save.run(second)).toBe(false);
    expect(second).not.toHaveBeenCalled();
    expect(dialogRef.disableClose).toBe(true);
  });

  it.each([
    ['refused', async () => false],
    ['failed', () => Promise.reject(new Error('network'))],
  ])('lets the person leave or retry after a %s write', async (_, write) => {
    const { dialogRef, save } = setup();

    const answer = await save.run(write).catch((error: Error) => error.message);

    expect([false, 'network']).toContain(answer);
    expect(save.isSaving()).toBe(false);
    expect(dialogRef.disableClose).toBe(false);
  });
});
