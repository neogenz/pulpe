import { test, expect } from '../../fixtures/test-fixtures';
import { readCspEntries } from '../../../scripts/csp-entries';

interface CspViolation {
  directive: string;
  blockedURI: string;
  sourceFile: string;
  line: number;
  sample: string;
}

declare global {
  interface Window {
    __cspViolations?: CspViolation[];
  }
}

const CRITICAL_ROUTES = ['/', '/login', '/welcome'] as const;
const PRODUCTION_HOST = 'app.pulpe.app';

const LOCAL_BACKEND_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:4200',
  'http://localhost:54321',
  'ws://localhost:3000',
];

const VITE_DEV_PATH_FRAGMENTS = [
  '/.angular/cache/',
  '/vite/deps/',
  '/@vite/',
  '/@fs/',
];

function containsViteDevPath(value: string): boolean {
  return VITE_DEV_PATH_FRAGMENTS.some((fragment) => value.includes(fragment));
}

function isViteDevArtifact(violation: CspViolation): boolean {
  return (
    containsViteDevPath(violation.sourceFile) ||
    containsViteDevPath(violation.blockedURI)
  );
}

function readProductionCspFromVercel(): string {
  const [production, ...others] = readCspEntries().filter(
    ({ onlyHosts }) =>
      onlyHosts !== undefined &&
      new RegExp(`^(?:${onlyHosts})$`).test(PRODUCTION_HOST),
  );
  if (!production || others.length > 0) {
    throw new Error(
      `vercel.json must hold exactly one Content-Security-Policy conditioned on host ${PRODUCTION_HOST}, found ${production ? others.length + 1 : 0}.`,
    );
  }
  return production.value;
}

function withLocalOrigins(csp: string): string {
  const extra = LOCAL_BACKEND_ORIGINS.join(' ');
  const pattern = /(connect-src [^;]+)/;
  if (!pattern.test(csp)) {
    throw new Error(
      'connect-src directive not found in vercel.json CSP — cannot inject local backend origins for e2e.',
    );
  }
  return csp.replace(
    pattern,
    (_, directive: string) => `${directive} ${extra}`,
  );
}

test.describe('CSP — no violations on critical routes', () => {
  const cspValue = withLocalOrigins(readProductionCspFromVercel());

  test.beforeEach(async ({ page }) => {
    await page.route('**/*', async (route) => {
      if (route.request().resourceType() !== 'document') {
        await route.fallback();
        return;
      }
      const response = await route.fetch();
      const body = await response.body();
      await route.fulfill({
        response,
        body,
        headers: {
          ...response.headers(),
          'content-security-policy': cspValue,
        },
      });
    });
  });

  for (const route of CRITICAL_ROUTES) {
    test(`should emit zero CSP violations on ${route}`, async ({ page }) => {
      await page.addInitScript(() => {
        window.__cspViolations = [];
        document.addEventListener('securitypolicyviolation', (event) => {
          window.__cspViolations?.push({
            directive: event.violatedDirective,
            blockedURI: event.blockedURI,
            sourceFile: event.sourceFile,
            line: event.lineNumber,
            sample: event.sample,
          });
        });
      });

      // The first page of a run also waits for the dev server to build its modules.
      await page.goto(route, { waitUntil: 'networkidle', timeout: 25_000 });

      const violations = (
        await page.evaluate(() => window.__cspViolations ?? [])
      ).filter((v) => !isViteDevArtifact(v));

      expect(
        violations,
        `CSP violations on ${route}:\n${JSON.stringify(violations, null, 2)}`,
      ).toEqual([]);
    });
  }
});
