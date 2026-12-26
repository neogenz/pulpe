import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';

/** Waits until the stores have loaded and their effects have run. Never resolves while a mocked request stays open. */
export const settled = (): Promise<void> =>
  TestBed.inject(ApplicationRef).whenStable();
