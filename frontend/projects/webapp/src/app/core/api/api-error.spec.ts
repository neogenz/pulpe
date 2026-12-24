import { describe, expect, it } from 'vitest';
import { isTransientStatus } from './api-error';

describe('isTransientStatus', () => {
  it('tells a request without a verdict from a refusal', () => {
    const statuses = [0, 400, 401, 404, 408, 409, 422, 429, 500, 503];

    expect(statuses.filter(isTransientStatus)).toEqual([0, 408, 429, 500, 503]);
  });
});
