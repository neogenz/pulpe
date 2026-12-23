import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { ANALYTICS_EVENTS, API_ERROR_CODES } from 'pulpe-shared';
import { describe, expect, it, vi } from 'vitest';

import { AnalyticsService } from '@core/analytics';
import { PostHogService } from '@core/analytics/posthog';
import { ApiError } from '@core/api/api-error';
import { AuthStore } from '@core/auth/auth-store';
import { DemoModeService } from '@core/demo/demo-mode.service';
import { Logger } from '@core/logging/logger';
import { SuggestionApi } from '@core/suggestion/suggestion-api';
import { UserSettingsStore } from '@core/user-settings/user-settings-store';
import {
  createMockLogger,
  createMockPostHogService,
} from '@app/testing/mock-posthog';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { SuggestionDialog } from './suggestion-dialog';

async function setup(apiSend: () => Promise<void> = () => Promise.resolve()) {
  const dialogRef = { close: vi.fn(), disableClose: false };
  const snackBar = { open: vi.fn() };
  const api = { send: vi.fn(apiSend) };
  const posthog = createMockPostHogService();
  TestBed.configureTestingModule({
    imports: [SuggestionDialog],
    providers: [
      provideZonelessChangeDetection(),
      provideAnimationsAsync(),
      ...provideTranslocoForTest(),
      AnalyticsService,
      { provide: PostHogService, useValue: posthog },
      { provide: AuthStore, useValue: { authState: signal({}) } },
      { provide: Logger, useValue: createMockLogger() },
      { provide: DemoModeService, useValue: { isDemoMode: signal(false) } },
      { provide: UserSettingsStore, useValue: { settings: signal(null) } },
      { provide: MatDialogRef, useValue: dialogRef },
      { provide: MAT_DIALOG_DATA, useValue: { screen: '/budget/2026-12' } },
      { provide: SuggestionApi, useValue: api },
      { provide: MatSnackBar, useValue: snackBar },
    ],
  });
  const fixture = TestBed.createComponent(SuggestionDialog);
  await fixture.whenStable();
  const el: HTMLElement = fixture.nativeElement;
  const byId = <T extends HTMLElement>(id: string) =>
    el.querySelector<T>(`[data-testid="${id}"]`)!;
  const click = async (id: string) => {
    byId(id).click();
    await fixture.whenStable();
  };
  const type = async (text: string) => {
    const textarea = byId<HTMLTextAreaElement>('message-input');
    textarea.value = text;
    textarea.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const send = async () => {
    byId('send-button').click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  const pressed = () =>
    ['idea', 'problem', 'question'].filter(
      (value) =>
        byId(`category-${value}`).getAttribute('aria-pressed') === 'true',
    );
  const sendDisabled = () => byId<HTMLButtonElement>('send-button').disabled;
  return {
    api,
    dialogRef,
    snackBar,
    posthog,
    el,
    byId,
    click,
    type,
    send,
    pressed,
    sendDisabled,
  };
}

describe('SuggestionDialog', () => {
  it('should open with the intro, three unselected choices, an empty field and Envoyer disabled', async () => {
    const { el, byId, pressed, sendDisabled } = await setup();

    expect(el.textContent).toContain(
      'Maxime, créateur de Pulpe. Je lis chaque message et je te réponds par e-mail.',
    );
    expect(el.textContent).toContain('Une idée ? Un souci ?');
    expect(
      ['idea', 'problem', 'question'].map((v) =>
        byId(`category-${v}`).textContent!.trim(),
      ),
    ).toEqual(['Une idée', 'Un problème', 'Une question']);
    expect(pressed()).toEqual([]);
    expect(byId<HTMLTextAreaElement>('message-input').value).toBe('');
    expect(sendDisabled()).toBe(true);
  });

  it('should keep Envoyer disabled for blanks and enable it for a letter', async () => {
    const { type, sendDisabled } = await setup();

    await type('   ');
    expect(sendDisabled()).toBe(true);
    await type('a');
    expect(sendDisabled()).toBe(false);
  });

  it('should not accept a 2001st code point', async () => {
    const { type, byId } = await setup();

    await type('a'.repeat(2001));
    expect(byId<HTMLTextAreaElement>('message-input').value).toHaveLength(2000);

    await type('😀'.repeat(2001));
    expect(
      Array.from(byId<HTMLTextAreaElement>('message-input').value),
    ).toHaveLength(2000);
  });

  it('should trim the inserted text, not the end of a full message', async () => {
    const { type, byId } = await setup();
    const start = '😀'.repeat(10);
    const end = 'b'.repeat(1980);
    await type(start + end);

    const textarea = byId<HTMLTextAreaElement>('message-input');
    textarea.setRangeText('é'.repeat(15), start.length, start.length, 'select');
    textarea.dispatchEvent(new Event('input'));

    const kept = start + 'é'.repeat(10);
    expect(textarea.value).toBe(kept + end);
    expect(textarea.selectionStart).toBe(kept.length);
    expect(textarea.selectionEnd).toBe(kept.length);
  });

  it('should select, switch and deselect the category', async () => {
    const { click, pressed } = await setup();

    await click('category-idea');
    expect(pressed()).toEqual(['idea']);
    await click('category-problem');
    expect(pressed()).toEqual(['problem']);
    await click('category-problem');
    expect(pressed()).toEqual([]);
  });

  it('should close, thank the user and capture the event without the text on success', async () => {
    const { api, dialogRef, snackBar, posthog, click, type, send } =
      await setup();

    await click('category-idea');
    await type('  Une super idée  ');
    await send();

    expect(api.send).toHaveBeenCalledWith({
      category: 'idea',
      message: '  Une super idée  ',
      screen: '/budget/2026-12',
    });
    expect(dialogRef.close).toHaveBeenCalled();
    expect(snackBar.open).toHaveBeenCalledWith(
      'Merci ! Ton message est bien arrivé. Je te réponds par e-mail.',
      'Fermer',
      expect.anything(),
    );
    expect(posthog.captureEvent).toHaveBeenCalledTimes(1);
    expect(posthog.captureEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.SUGGESTION_SENT,
      { category: 'idea' },
      undefined,
    );
  });

  it('should capture the event without category when none is chosen', async () => {
    const { posthog, type, send } = await setup();

    await type('Bonjour');
    await send();

    expect(posthog.captureEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.SUGGESTION_SENT,
      {},
      undefined,
    );
  });

  it('should stay open and keep the text and category when the send fails', async () => {
    const {
      dialogRef,
      snackBar,
      posthog,
      el,
      byId,
      click,
      type,
      send,
      pressed,
    } = await setup(() => Promise.reject(new Error('offline')));

    await click('category-question');
    await type('Comment faire ?');
    await send();

    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(snackBar.open).not.toHaveBeenCalled();
    expect(posthog.captureEvent).not.toHaveBeenCalled();
    expect(pressed()).toEqual(['question']);
    expect(byId<HTMLTextAreaElement>('message-input').value).toBe(
      'Comment faire ?',
    );
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      "Ton message n'est pas parti. Réessaie.",
    );
  });

  it('should show the daily limit text once the daily limit is reached', async () => {
    const { el, dialogRef, type, send } = await setup(() =>
      Promise.reject(
        new ApiError(
          'Too many',
          API_ERROR_CODES.SUGGESTION_DAILY_LIMIT,
          429,
          undefined,
        ),
      ),
    );

    await type('Encore un');
    await send();

    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      "Tu as déjà envoyé 5 messages aujourd'hui. Réessaie demain.",
    );
  });

  it('should not claim 5 messages were sent on the hourly throttle', async () => {
    const { el, type, send } = await setup(() =>
      Promise.reject(new ApiError('Too many', 'HTTP_429', 429, undefined)),
    );

    await type('Encore un');
    await send();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Trop de tentatives — réessaie plus tard',
    );
  });
});
