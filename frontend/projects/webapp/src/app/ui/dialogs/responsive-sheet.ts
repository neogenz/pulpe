import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import type { ComponentType } from '@angular/cdk/portal';
import { inject, Service, type DestroyRef } from '@angular/core';
import {
  MAT_BOTTOM_SHEET_DATA,
  MatBottomSheet,
  MatBottomSheetRef,
} from '@angular/material/bottom-sheet';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  type MatDialogConfig,
  MatDialogRef,
} from '@angular/material/dialog';
import { filter, firstValueFrom, merge, type Observable } from 'rxjs';

export interface ResponsiveSheetConfig<TData> extends Pick<
  MatDialogConfig,
  'ariaLabel' | 'autoFocus' | 'disableClose' | 'panelClass'
> {
  data: TData;
  /** Only the dialog has a size: the bottom sheet fills the phone. */
  dialogSize: Pick<MatDialogConfig, 'width' | 'maxHeight'>;
}

/** One body in two frames: a bottom sheet on a phone, a dialog on a wider screen. */
@Service()
export class ResponsiveSheet {
  readonly #dialog = inject(MatDialog);
  readonly #bottomSheet = inject(MatBottomSheet);
  readonly #breakpoints = inject(BreakpointObserver);

  /** With an `owner`, the sheet closes when it goes: it never outlives the step whose figures it shows. */
  open<TComponent, TData, TResult>(
    component: ComponentType<TComponent>,
    { dialogSize, ...config }: ResponsiveSheetConfig<TData>,
    owner?: DestroyRef,
  ): Promise<TResult | undefined> {
    let closed: Observable<TResult | undefined>;
    let close: () => void;
    if (this.#breakpoints.isMatched(Breakpoints.Handset)) {
      const ref = this.#bottomSheet.open<TComponent, TData, TResult>(
        component,
        config,
      );
      closed = ref.afterDismissed();
      close = () => ref.dismiss();
    } else {
      const ref = this.#dialog.open<TComponent, TData, TResult>(component, {
        ...config,
        maxWidth: 'calc(100vw - 48px)',
        ...dialogSize,
      });
      closed = ref.afterClosed();
      close = () => ref.close();
    }
    const stop = owner?.onDestroy(close);
    return firstValueFrom(closed).finally(stop);
  }
}

/** For the body: its data and its ways out, whichever frame holds it. */
export function injectSheet<TData, TResult = never>() {
  const dialogRef = inject<MatDialogRef<unknown, TResult>>(MatDialogRef, {
    optional: true,
  });
  const ref =
    dialogRef ?? inject<MatBottomSheetRef<unknown, TResult>>(MatBottomSheetRef);
  return {
    data: inject<TData>(dialogRef ? MAT_DIALOG_DATA : MAT_BOTTOM_SHEET_DATA),
    isBottomSheet: !dialogRef,
    close: (result?: TResult): void =>
      'close' in ref ? ref.close(result) : ref.dismiss(result),
    /** Escape and a click outside, for a body opened with `disableClose`. */
    closeRequests: (): Observable<unknown> =>
      merge(
        ref.backdropClick(),
        ref.keydownEvents().pipe(filter((event) => event.key === 'Escape')),
      ),
  };
}
