import { inject, signal } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';

/**
 * The lock of a dialog that stays open until its write is accepted. It stays on once
 * saved: a busy button still takes clicks, and so does the dialog while it fades out.
 * Leaving (Annuler, Échap, the backdrop) is blocked meanwhile, or the write would land
 * after the user thought it cancelled. Call it from an injection context.
 */
export function injectDialogSave() {
  const dialogRef = inject(MatDialogRef);
  const isSaving = signal(false);

  const setSaving = (isLocked: boolean) => {
    isSaving.set(isLocked);
    dialogRef.disableClose = isLocked;
  };

  return {
    isSaving: isSaving.asReadonly(),
    /** Answers whether the write was accepted; a call while another write runs does nothing. */
    async run(write: () => Promise<boolean>): Promise<boolean> {
      if (isSaving()) return false;
      setSaving(true);
      let isSaved = false;
      try {
        isSaved = await write();
      } finally {
        setSaving(isSaved);
      }
      return isSaved;
    },
  };
}
