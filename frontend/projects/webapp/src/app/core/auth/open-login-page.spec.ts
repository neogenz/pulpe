import { DOCUMENT } from '@angular/common';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PAGE_RELOAD } from '../page-reload';
import { OPEN_LOGIN_PAGE } from './open-login-page';

describe('OPEN_LOGIN_PAGE', () => {
  const page = Object.assign(new EventTarget(), {
    location: { href: '/dashboard' },
  });
  const reload = vi.fn();

  beforeEach(() => {
    reload.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: DOCUMENT, useValue: { defaultView: page } },
        { provide: PAGE_RELOAD, useValue: reload },
      ],
    });
  });

  it.each([
    [undefined, '/login'],
    [{ reason: 'session_expired' }, '/login?reason=session_expired'],
  ])('should load the login page (%o)', (queryParams, url) => {
    TestBed.inject(OPEN_LOGIN_PAGE)(queryParams);

    expect(page.location.href).toBe(url);
  });

  it('should reload when the Back button brings the page of the account back', () => {
    TestBed.inject(OPEN_LOGIN_PAGE)();

    page.dispatchEvent(new Event('pageshow'));
    expect(reload).not.toHaveBeenCalled();

    page.dispatchEvent(
      Object.assign(new Event('pageshow'), { persisted: true }),
    );
    expect(reload).toHaveBeenCalled();
  });
});
