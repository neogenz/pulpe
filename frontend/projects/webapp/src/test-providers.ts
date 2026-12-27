// Given to every spec by `providersFile` in angular.json. A provider that a spec declares itself wins.
import { createMockLogger } from './app/testing/mock-posthog';
import { provideTranslocoForTest } from './app/testing/transloco-testing';
import { Logger } from './app/core/logging/logger';

export default [
  ...provideTranslocoForTest(),
  { provide: Logger, useFactory: createMockLogger },
];
