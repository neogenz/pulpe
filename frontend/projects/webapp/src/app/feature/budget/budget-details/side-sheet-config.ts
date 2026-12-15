import type { MatDialogConfig } from '@angular/material/dialog';

// Material's own zoom-fade enter is switched off because the panel slides in
// through `.side-sheet-panel` (styles.scss); the exit duration matches its
// slide-out so the pane stays until it has left.
export const SIDE_SHEET_CONFIG = {
  panelClass: 'side-sheet-panel',
  position: { right: '0', top: '0' },
  height: '100vh',
  width: '480px',
  maxWidth: '90vw',
  enterAnimationDuration: '0ms',
  exitAnimationDuration: '160ms',
} satisfies MatDialogConfig;
