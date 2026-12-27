import type { MatDialogConfig } from '@angular/material/dialog';

/** Full screen on a phone, where a centred card would not fit above the keyboard; `desktop` elsewhere. */
export function dialogFrame(
  isHandset: boolean,
  desktop: MatDialogConfig,
): MatDialogConfig {
  if (!isHandset) return desktop;
  return {
    panelClass: 'full-screen-dialog',
    width: '100dvw',
    minWidth: '100dvw',
    // Material keeps 80vw otherwise: margins on a phone.
    maxWidth: '100dvw',
    height: '100dvh',
    minHeight: '100dvh',
    maxHeight: '100dvh',
  };
}
