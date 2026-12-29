import type { CaptureResult } from 'posthog-js';

import { ROUTES } from '../routing/routes-constants';

// The amounts we never send, under any of the names they go by. Underscores and
// case are ignored: `total_income` and `totalIncome` are the same name.
const FINANCIAL_NAME_PATTERN =
  /^(?:(?:total|monthly|annual|available|planned|budget|target|ending|opening|closing|initial|signup)?(?:amount|balance|income|expenses?|savings?)|total|consumed|remaining|spent|earned|saved|balanceavailable)$/;

// PostHog needs these technical identifiers for identity, replay and session
// grouping. `request_id` is intentionally retained for backend-error
// correlation. Every other generic/resource identifier is removed.
const ALLOWED_TECHNICAL_ID_FIELDS = new Set([
  'distinct_id',
  '$device_id',
  '$session_id',
  '$window_id',
  '$user_id',
  '$anon_distinct_id',
  '$pageview_id',
  '$insert_id',
  'request_id',
  'requestid',
]);

const COMPACT_RESOURCE_ID_FIELDS = new Set([
  'budgetid',
  'goalid',
  'templateid',
  'tagid',
  'transactionid',
  'lineid',
  'budgetlineid',
  'userid',
]);

// Specific sensitive keywords to filter
const SENSITIVE_KEYWORDS = [
  'password',
  'secret',
  'credential',
  'token',
  'recovery',
  'pin_code',
  'pincode',
  'credit_card',
  'creditcard',
  'ssn',
  'social_security',
];

// Specific property names to filter (exact match)
const SENSITIVE_EXACT_KEYS = new Set([
  'apikey', // Generic API key fields - note: PostHog uses 'api_key' and 'token' which are different
  'token',
  'email', // Person property only: `sanitizePersonProperties` restores it for `$set`/identify
  'description',
  'label',
  'name',
  'title',
  'content',
  'text',
  'message',
]);

const ALLOWED_PERSON_PROPERTIES = new Set([
  'email',
  'name',
  'supabase_user_id',
]);

// posthog-js derives these values from URL query parameters. The public
// landing tracks acquisition separately; authenticated app events must not
// forward query-derived values under standalone properties.
const QUERY_DERIVED_PROPERTY_NAMES = new Set(
  [
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_content',
    'utm_term',
    'gad_source',
    'mc_cid',
    'gclid',
    'gclsrc',
    'dclid',
    'gbraid',
    'wbraid',
    'fbclid',
    'msclkid',
    'twclid',
    'li_fat_id',
    'igshid',
    'ttclid',
    'rdt_cid',
    'epik',
    'qclid',
    'sccid',
    'irclid',
    '_kx',
    'ph_keyword',
  ].flatMap((key) => [key, `$initial_${key}`, `$session_entry_${key}`]),
);

// Autocapture can serialize arbitrary text, attributes, selectors and hrefs.
// Those channels are never trusted. For click events only, `$elements` is
// rebuilt below from tag names and numeric sibling positions, then a fresh
// `$elements_chain` is generated from that safe structure.
const OPAQUE_AUTOCAPTURE_PROPERTY_NAMES = new Set([
  '$elements',
  '$elements_chain',
  '$element_selectors',
  '$el_text',
  '$external_click_url',
  '$selected_content',
  '$copy_type',
]);
const AUTOCAPTURE_ALLOWED_PROPERTY_NAMES = new Set([
  '$event_type',
  '$ce_version',
  'token',
  'distinct_id',
  '$device_id',
  '$session_id',
  '$window_id',
  '$user_id',
  '$anon_distinct_id',
  '$pageview_id',
  '$insert_id',
  '$lib',
  '$lib_version',
  '$config_defaults',
  '$browser',
  '$browser_version',
  '$device_type',
  '$os',
  '$os_name',
  '$os_version',
  '$screen_height',
  '$screen_width',
  '$viewport_height',
  '$viewport_width',
  '$raw_user_agent',
  '$host',
  '$pathname',
  '$current_url',
  '$referrer',
  '$referring_domain',
  '$session_entry_url',
  '$session_entry_pathname',
  '$session_entry_referrer',
  '$session_entry_referring_domain',
  '$time',
  '$sent_at',
  '$timezone',
  '$timezone_offset',
  'environment',
  'app_version',
  'app_commit',
  'platform',
]);
export const AUTOCAPTURE_TAG_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
export const MAX_AUTOCAPTURE_ELEMENTS = 64;

// Alternative PostHog integrations can duplicate exception messages and
// fingerprints outside `$exception_list`. The strict exception schema below
// preserves only safe grouping structure, so these free-form duplicates must
// never survive independently.
const OPAQUE_EXCEPTION_PROPERTY_NAMES = new Set([
  '$exception_message',
  '$exception_value',
  '$exception_values',
  '$exception_type',
  '$exception_types',
  '$exception_fingerprint',
  '$exception_source',
]);

const URL_SYSTEM_PROPERTIES = new Set([
  '$referrer',
  '$initial_referrer',
  '$session_entry_referrer',
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null &&
  typeof value === 'object' &&
  Object.prototype.toString.call(value) === '[object Object]';

const isSensitiveIdProperty = (key: string, normalizedKey: string): boolean => {
  if (ALLOWED_TECHNICAL_ID_FIELDS.has(normalizedKey)) return false;

  return (
    normalizedKey === 'id' ||
    normalizedKey === 'ids' ||
    normalizedKey === 'uuid' ||
    normalizedKey === 'uuids' ||
    normalizedKey === 'identifier' ||
    normalizedKey === 'identifiers' ||
    COMPACT_RESOURCE_ID_FIELDS.has(normalizedKey) ||
    /(?:^|[_-])(?:id|ids|uuid|uuids|identifier|identifiers)$/i.test(key) ||
    /(?:Id|Ids|ID|IDs|Uuid|Uuids|UUID|UUIDs|Identifier|Identifiers)$/.test(key)
  );
};

const isSensitiveProperty = (key: string, normalizedKey: string): boolean => {
  if (OPAQUE_AUTOCAPTURE_PROPERTY_NAMES.has(normalizedKey)) {
    return true;
  }

  if (OPAQUE_EXCEPTION_PROPERTY_NAMES.has(normalizedKey)) {
    return true;
  }

  if (QUERY_DERIVED_PROPERTY_NAMES.has(normalizedKey)) {
    return true;
  }

  // Check if it's a financial property
  if (FINANCIAL_NAME_PATTERN.test(normalizedKey.replaceAll('_', ''))) {
    return true;
  }

  // Check if it's a sensitive ID field
  if (isSensitiveIdProperty(key, normalizedKey)) {
    return true;
  }

  // Check exact match for sensitive keys
  if (SENSITIVE_EXACT_KEYS.has(normalizedKey)) {
    return true;
  }

  // Check if it contains sensitive keywords
  return SENSITIVE_KEYWORDS.some((keyword) => normalizedKey.includes(keyword));
};

const isUrlKey = (normalizedKey: string): boolean =>
  normalizedKey.includes('url') ||
  normalizedKey.includes('href') ||
  normalizedKey.includes('link') ||
  (normalizedKey.startsWith('$') && normalizedKey.endsWith('pathname')) ||
  URL_SYSTEM_PROPERTIES.has(normalizedKey);

const SAFE_TECHNICAL_ASSET_PATH_PATTERN =
  /^\/(?:main(?:-[A-Za-z0-9_-]+)?|chunk-[A-Za-z0-9_-]+|runtime(?:-[A-Za-z0-9_-]+)?|polyfills(?:-[A-Za-z0-9_-]+)?)\.js$/;

const WEB_WORDS = new Set<string>([
  ...Object.values(ROUTES),
  'create',
  'details',
]);
const API_PREFIX = '/api/v1/';
const API_WORD_PATTERN = /^[a-z]+(?:-[a-z]+)*$/;

const maskSegments = (
  path: string,
  isRouteWord: (segment: string) => boolean,
): string =>
  path
    .split('/')
    .map((segment) =>
      segment === '' || isRouteWord(segment) ? segment : '[id]',
    )
    .join('/');

/** Keeps the words of a route and hides the rest. `null`: not one of our paths. */
const maskPath = (pathname: string): string | null => {
  if (SAFE_TECHNICAL_ASSET_PATH_PATTERN.test(pathname)) return pathname;

  if (pathname.startsWith(API_PREFIX)) {
    const path = pathname.slice(API_PREFIX.length);
    // Supabase chooses the format of these ids: nothing says they hold a digit.
    if (path.startsWith('mcp/consent/')) return `${API_PREFIX}mcp/consent/[id]`;
    return `${API_PREFIX}${maskSegments(
      path,
      (segment) => segment.length < 32 && API_WORD_PATTERN.test(segment),
    )}`;
  }

  return WEB_WORDS.has(pathname.split('/')[1])
    ? maskSegments(pathname, (segment) => WEB_WORDS.has(segment))
    : null;
};

const ABSOLUTE_URL_PATTERN = /^[a-zA-Z][\w+.-]*:/;
const PROTOCOL_RELATIVE_PATTERN = /^\/\//;

/**
 * Supprime toute query/fragment et masque les segments dynamiques d'une URL.
 */
export const sanitizeUrl = (url: string): string => {
  if (typeof url !== 'string') return url;
  if (url === '' || url === '$direct') return url;

  try {
    const normalizedUrl = url.trimStart();
    const isAbsolute = ABSOLUTE_URL_PATTERN.test(normalizedUrl);
    const isProtocolRelative =
      !isAbsolute && PROTOCOL_RELATIVE_PATTERN.test(normalizedUrl);

    let parsed: URL;
    if (isAbsolute) {
      parsed = new URL(normalizedUrl);
      if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    } else if (isProtocolRelative) {
      const protocol = window.location.protocol;
      parsed = new URL(`${protocol}${normalizedUrl}`);
    } else {
      const base = window.location.origin;
      parsed = new URL(normalizedUrl, base);
    }

    if (!['http:', 'https:'].includes(parsed.protocol)) return '';

    const sanitizedPath = maskPath(parsed.pathname);
    const safePath = sanitizedPath ?? '';

    if (isAbsolute) {
      return `${parsed.protocol}//${parsed.host}${safePath}`;
    }

    if (isProtocolRelative) {
      return `//${parsed.host}${safePath}`;
    }

    return sanitizedPath ?? '/';
  } catch {
    return '';
  }
};

const DROPPED = Symbol('dropped');
const MAX_STRING_CHARS = 16 * 1_024;

const sanitizeValue = (value: unknown): unknown => {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    return value.length > MAX_STRING_CHARS ? DROPPED : value;
  }
  if (typeof value === 'number')
    return Number.isFinite(value) ? value : DROPPED;
  if (Array.isArray(value)) {
    return value.map(sanitizeValue).filter((item) => item !== DROPPED);
  }
  return isRecord(value) ? sanitizeEntries(value) : DROPPED;
};

function sanitizeEntries(
  record: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    const normalizedKey = key.toLowerCase();
    if (isSensitiveProperty(key, normalizedKey)) continue;

    const sanitized = sanitizeValue(
      isUrlKey(normalizedKey) && typeof value === 'string'
        ? sanitizeUrl(value)
        : value,
    );
    if (sanitized !== DROPPED) result[key] = sanitized;
  }
  return result;
}

/** A record that cannot be read to its end, such as a cyclic one, is dropped whole. */
export const sanitizeRecord = (
  obj: Record<string, unknown>,
): Record<string, unknown> => {
  try {
    return sanitizeEntries(obj);
  } catch {
    return {};
  }
};

export const sanitizePersonProperties = (
  properties: Record<string, unknown>,
): Record<string, unknown> => {
  const sanitized = sanitizeRecord(properties);
  for (const key of ALLOWED_PERSON_PROPERTIES) {
    delete sanitized[key];
    const value = properties[key];
    if (typeof value === 'string' && value.length <= MAX_STRING_CHARS) {
      sanitized[key] = value;
    }
  }
  return sanitized;
};

interface SanitizedAutocapture {
  readonly properties: Record<string, unknown>;
  readonly elements: Record<string, unknown>[];
  readonly elementsChain: string;
}

const sanitizeAutocaptureProperties = (
  value: unknown,
): SanitizedAutocapture | null => {
  if (
    !isRecord(value) ||
    value['$event_type'] !== 'click' ||
    value['$ce_version'] !== 1 ||
    !Array.isArray(value['$elements']) ||
    value['$elements'].length === 0 ||
    value['$elements'].length > MAX_AUTOCAPTURE_ELEMENTS
  ) {
    return null;
  }

  const elements: Record<string, unknown>[] = [];
  const chainSegments: string[] = [];
  for (const rawElement of value['$elements']) {
    if (!isRecord(rawElement) || typeof rawElement['tag_name'] !== 'string') {
      return null;
    }

    const tagName = rawElement['tag_name'].toLowerCase();
    const nthChild = rawElement['nth_child'];
    const nthOfType = rawElement['nth_of_type'];
    if (
      !AUTOCAPTURE_TAG_PATTERN.test(tagName) ||
      !Number.isSafeInteger(nthChild) ||
      !Number.isSafeInteger(nthOfType) ||
      (nthChild as number) < 1 ||
      (nthOfType as number) < 1
    ) {
      return null;
    }

    elements.push({
      tag_name: tagName,
      nth_child: nthChild,
      nth_of_type: nthOfType,
    });
    chainSegments.push(
      `${tagName}:nth-child="${nthChild}"nth-of-type="${nthOfType}"`,
    );
  }

  const properties: Record<string, unknown> = {};
  for (const key of AUTOCAPTURE_ALLOWED_PROPERTY_NAMES) {
    if (value[key] !== undefined) properties[key] = value[key];
  }

  return {
    properties,
    elements,
    elementsChain: chainSegments.join(';'),
  };
};

const ALLOWED_EXCEPTION_TYPES = new Set([
  'AggregateError',
  'Error',
  'EvalError',
  'RangeError',
  'ReferenceError',
  'SyntaxError',
  'TypeError',
  'URIError',
]);

const HTTP_EXCEPTION_TYPE_PATTERN =
  /^HTTP:\d{1,3}(?::[A-Za-z][A-Za-z0-9_.:-]{0,127}){0,2}$/;
const TECHNICAL_FUNCTION_PATTERN =
  /^(?=.{1,256}$)(?=.*[a-z])(?:(?:async|new) )?(?:[A-Za-z_$][A-Za-z0-9_$]*|<anonymous>)(?:\.(?:[A-Za-z_$][A-Za-z0-9_$]*|<anonymous>))*$/;

const isAllowedExceptionType = (value: unknown): value is string =>
  typeof value === 'string' &&
  (ALLOWED_EXCEPTION_TYPES.has(value) ||
    HTTP_EXCEPTION_TYPE_PATTERN.test(value));

const sanitizeExceptionFrame = (
  value: unknown,
): Record<string, unknown> | null => {
  if (!isRecord(value)) return null;

  const frame: Record<string, unknown> = { platform: 'web:javascript' };
  for (const key of ['lineno', 'colno']) {
    if (value[key] !== undefined && typeof value[key] !== 'number') return null;
    if (typeof value[key] === 'number') frame[key] = value[key];
  }
  if (value['in_app'] !== undefined && typeof value['in_app'] !== 'boolean') {
    return null;
  }
  if (typeof value['in_app'] === 'boolean') {
    frame['in_app'] = value['in_app'];
  }
  if (typeof value['function'] === 'string') {
    const functionName = value['function'];
    if (TECHNICAL_FUNCTION_PATTERN.test(functionName)) {
      frame['function'] = functionName;
    }
  }
  for (const key of ['filename', 'abs_path']) {
    if (typeof value[key] === 'string') {
      frame[key] = sanitizeUrl(value[key]).split(/[?#]/)[0];
    }
  }
  return frame;
};

const sanitizeExceptionList = (value: unknown): unknown[] | null => {
  if (!Array.isArray(value)) return null;

  const sanitized: unknown[] = [];
  for (const item of value) {
    if (!isRecord(item)) return null;

    const exception: Record<string, unknown> = {};
    exception['type'] = isAllowedExceptionType(item['type'])
      ? item['type']
      : 'Error';
    if (typeof item['thread_id'] === 'number') {
      exception['thread_id'] = item['thread_id'];
    }

    if (item['mechanism'] !== undefined) {
      if (!isRecord(item['mechanism'])) return null;
      const mechanism: Record<string, unknown> = { type: 'generic' };
      for (const key of ['handled', 'synthetic']) {
        if (
          item['mechanism'][key] !== undefined &&
          typeof item['mechanism'][key] !== 'boolean'
        ) {
          return null;
        }
        if (typeof item['mechanism'][key] === 'boolean') {
          mechanism[key] = item['mechanism'][key];
        }
      }
      exception['mechanism'] = mechanism;
    }

    if (item['stacktrace'] !== undefined) {
      if (!isRecord(item['stacktrace'])) return null;
      const frames = item['stacktrace']['frames'];
      if (!Array.isArray(frames)) return null;
      const sanitizedFrames = frames.map(sanitizeExceptionFrame);
      if (sanitizedFrames.some((frame) => frame === null)) return null;
      exception['stacktrace'] = {
        type: 'raw',
        frames: sanitizedFrames,
      };
    }

    sanitized.push(exception);
  }

  return sanitized;
};

/**
 * Nettoie les événements applicatifs avant envoi. Les snapshots replay sont
 * protégés par la configuration native PostHog et restent opaques ici.
 */
export const sanitizeEventPayload = (
  event: CaptureResult | null,
): CaptureResult | null => {
  if (!event) return null;
  if (event.event === '$snapshot') return event;
  if (event.event === '$autocapture' && !event.properties) return null;

  try {
    if (event.properties) {
      let autocapture: ReturnType<typeof sanitizeAutocaptureProperties> = null;
      if (event.event === '$autocapture') {
        autocapture = sanitizeAutocaptureProperties(event.properties);
        if (!autocapture) return null;
      }

      const exceptionList = event.properties['$exception_list'];
      if (exceptionList !== undefined) {
        const sanitizedExceptionList = sanitizeExceptionList(exceptionList);
        if (!sanitizedExceptionList) return null;
        event.properties['$exception_list'] = sanitizedExceptionList;
      }

      // posthog-js injects its project routing token after the application
      // wrappers have already sanitized caller-provided properties. Preserve
      // only that SDK-added value across generic sanitization; `token` remains
      // sensitive so application tokens are dropped before they reach the SDK.
      const sdkToken = event.properties['token'];

      const genericProperties = autocapture
        ? { ...autocapture.properties }
        : { ...(event.properties as Record<string, unknown>) };
      event.properties = sanitizeRecord(genericProperties);

      if (sdkToken !== undefined) {
        event.properties['token'] = sdkToken;
      }

      if (autocapture) {
        event.properties['$elements'] = autocapture.elements;
        event.properties['$elements_chain'] = autocapture.elementsChain;
      }
    }

    if (event.$set) {
      event.$set = sanitizePersonProperties(
        event.$set as Record<string, unknown>,
      );
    }

    if (event.$set_once) {
      event.$set_once = sanitizeRecord(
        event.$set_once as Record<string, unknown>,
      );
    }

    return event;
  } catch {
    return null;
  }
};
