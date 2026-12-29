import { readFileSync } from 'node:fs';
import { join } from 'node:path';

interface VercelRouteCondition {
  type: 'host' | 'header' | 'cookie' | 'query';
  key?: string;
  value?: string;
}

interface VercelHeadersBlock {
  source: string;
  has?: VercelRouteCondition[];
  missing?: VercelRouteCondition[];
  headers: { key: string; value: string }[];
}

/** One Content-Security-Policy of vercel.json, with the hosts it is served to. */
export interface CspEntry {
  value: string;
  /** Host pattern the entry requires. */
  onlyHosts?: string;
  /** Host pattern the entry excludes. */
  exceptHosts?: string;
}

const VERCEL_JSON_PATH = join(__dirname, '..', '..', 'vercel.json');

function hostPattern(
  conditions: VercelRouteCondition[] | undefined,
): string | undefined {
  return conditions?.find((condition) => condition.type === 'host')?.value;
}

export function readCspEntries(): CspEntry[] {
  const vercel = JSON.parse(readFileSync(VERCEL_JSON_PATH, 'utf-8')) as {
    headers: VercelHeadersBlock[];
  };
  return vercel.headers.flatMap((block) =>
    block.headers
      .filter((header) => header.key === 'Content-Security-Policy')
      .map((header) => ({
        value: header.value,
        onlyHosts: hostPattern(block.has),
        exceptHosts: hostPattern(block.missing),
      })),
  );
}
