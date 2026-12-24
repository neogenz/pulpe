import { Service } from '@angular/core';
import { DataCache } from 'ngx-ziflux';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export const MONEY_KEYS = [
  ['budget'],
  ['templates'],
  ['savings-goals'],
  ['assets'],
];

/** Months, templates, goals and accounts: the server computes each from the others, so one write ages them all. */
@Service()
export class MoneyCache extends DataCache {
  constructor() {
    // Invalidating an entry past its expiry empties the page still showing it, so an open page keeps its figures for a day.
    super({ name: 'money', staleTime: 30_000, expireTime: ONE_DAY_MS });
  }

  /** After an accepted write, or a failed one the server may have committed. */
  written(): void {
    for (const key of MONEY_KEYS) this.invalidate(key);
  }

  /** After a check: no name, amount or month total moves, so the lists and the charts stay. */
  checked(): void {
    this.invalidate(['budget', 'dashboard']);
    this.invalidate(['budget', 'details']);
    this.invalidate(['budget', 'spread']);
    this.invalidate(['savings-goals', 'progress']);
    this.invalidate(['savings-goals', 'contributions']);
    this.invalidate(['savings-goals', 'withdrawals']);
    this.invalidate(['savings-goals', 'withdrawal-options']);
    this.invalidate(['assets']);
  }
}
