import { inject, Service, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';

import {
  AuthSessionService,
  OPEN_LOGIN_PAGE,
  type SignOutSource,
} from '@core/auth';
import { Logger } from '@core/logging/logger';
import { LogoutDialog } from '@ui/dialogs/logout-dialog';

/** A sign-out the user asked for, from any page that offers it. */
@Service()
export class LogoutFlow {
  readonly #authSession = inject(AuthSessionService);
  readonly #dialog = inject(MatDialog);
  readonly #logger = inject(Logger);
  readonly #openLoginPage = inject(OPEN_LOGIN_PAGE);

  readonly #isRunning = signal(false);
  /** Never goes back to false: the flow ends with the page it runs on. */
  readonly isRunning = this.#isRunning.asReadonly();

  async run(source: SignOutSource): Promise<void> {
    if (this.#isRunning()) return;

    this.#isRunning.set(true);
    this.#dialog.open(LogoutDialog, { disableClose: true });

    try {
      await this.#authSession.signOut(source);
    } catch (error) {
      this.#logger.error('Erreur lors de la déconnexion:', error);
    }
    this.#openLoginPage();
  }
}
