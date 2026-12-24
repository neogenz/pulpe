import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ERROR_DEFINITIONS } from './error-definitions';

// iOS expects this name for TEMPLATE_LIMIT_EXCEEDED: the backend never sent it.
const NEVER_SENT = 'ERR_TEMPLATE_LIMIT_REACHED';

describe('ERROR_DEFINITIONS', () => {
  // Here and not in the clients: CI runs only the backend tests when only the
  // backend changes, which is all it takes to rename an entry.
  it.each([
    'ios/Pulpe/Core/Network/APIError.swift',
    'frontend/projects/webapp/src/app/core/api/api-error-localizer.ts',
  ])('sends every code that %s reads', (path) => {
    // @ts-expect-error Bun supports import.meta.dir; production TS targets CommonJS.
    const file = resolve(import.meta.dir, '../../../..', path);
    const read = readFileSync(file, 'utf8').match(/\bERR_\w+/g) ?? [];
    const sent = Object.values(ERROR_DEFINITIONS).map(({ code }) => `${code}`);

    expect(read.length).toBeGreaterThan(30);
    expect(
      read.filter((code) => code !== NEVER_SENT && !sent.includes(code)),
    ).toEqual([]);
  });
});
