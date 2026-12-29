import { describe, expect, it } from 'vitest';

import { ROUTES } from '@core/routing/routes-constants';
import type { CaptureResult } from 'posthog-js';

import {
  sanitizeRecord,
  sanitizeUrl,
  sanitizeEventPayload,
} from './posthog-sanitizer';

const ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

describe('posthog-sanitizer', () => {
  describe('sanitizeUrl', () => {
    it('drops every query parameter and hash fragment', () => {
      expect(
        sanitizeUrl(
          `/budget/${ID}?email=private%40example.test&unknown=private#details`,
        ),
      ).toBe('/budget/[id]');
    });

    it.each(Object.values(ROUTES))('keeps the page /%s', (path) => {
      expect(sanitizeUrl(`/${path}`)).toBe(`/${path}`);
    });

    it.each([
      [`/budget/${ID}`, '/budget/[id]'],
      [`/net-worth/${ID}`, '/net-worth/[id]'],
      [`/savings-goals/${ID}`, '/savings-goals/[id]'],
      ['/budget-templates/create', '/budget-templates/create'],
      [`/budget-templates/details/${ID}`, '/budget-templates/details/[id]'],
      ['/settings/connections', '/settings/connections'],
      ['/legal/cgu', '/legal/cgu'],
      ['/budget/private-user-value', '/budget/[id]'],
      ['/api/v1/budgets', '/api/v1/budgets'],
      [`/api/v1/budgets/${ID}`, '/api/v1/budgets/[id]'],
      [
        `/api/v1/budgets/${ID}/earlier-separated-movements`,
        '/api/v1/budgets/[id]/earlier-separated-movements',
      ],
      [
        `/api/v1/budget-templates/${ID}/lines/${ID}`,
        '/api/v1/budget-templates/[id]/lines/[id]',
      ],
      [
        `/api/v1/budget-templates/${ID}/lines/bulk-operations`,
        '/api/v1/budget-templates/[id]/lines/bulk-operations',
      ],
      ['/api/v1/assets/transfers', '/api/v1/assets/transfers'],
      [`/api/v1/assets/transfers/${ID}`, '/api/v1/assets/transfers/[id]'],
      ['/api/v1/whats-new/ios', '/api/v1/whats-new/ios'],
      ['/api/v1/tags/2026', '/api/v1/tags/[id]'],
      ['/api/v1/tags/Vacances', '/api/v1/tags/[id]'],
      ['/api/v1/tags/v%C3%A9lo', '/api/v1/tags/[id]'],
      [`/api/v1/tags/${'a'.repeat(32)}`, '/api/v1/tags/[id]'],
      ['/api/v1/mcp/consent/letters-only-id', '/api/v1/mcp/consent/[id]'],
      [`/api/v1/mcp/consent/${ID}/approve`, '/api/v1/mcp/consent/[id]'],
    ])(
      'keeps the words of the route and hides the rest: %s',
      (url, expected) => {
        expect(sanitizeUrl(url)).toBe(expected);
      },
    );

    it.each([
      'data:text/plain,private',
      'javascript:private',
      '\njavascript:private',
      '\tdata:text/plain,private',
      'java\nscript:private',
      'java\tscript:private',
      '\u0000javascript:private',
    ])('fails closed for unsupported URL schemes', (url) => {
      expect(sanitizeUrl(url)).toBe('');
    });

    it.each(['', '$direct'])(
      'preserves the non-sensitive PostHog referrer sentinel %j',
      (value) => {
        expect(sanitizeUrl(value)).toBe(value);
      },
    );

    it.each([
      [
        `https://app.local/api/v1/budgets/${ID}?access_token=a&keep=1#details`,
        'https://app.local/api/v1/budgets/[id]',
      ],
      [`//app.local/budget/${ID}?password=c&keep=1`, '//app.local/budget/[id]'],
      ['/main-AB12cd.js?v=1', '/main-AB12cd.js'],
    ])('keeps the format of %s', (url, expected) => {
      expect(sanitizeUrl(url)).toBe(expected);
    });

    it.each([
      [
        'https://external.example/private-user-value?source=private#details',
        'https://external.example',
      ],
      ['//cdn.example.com/assets?token=abc', '//cdn.example.com'],
      ['/future/private-user-value?source=private', '/'],
      ['/private-prefix/budget/private-budget-id', '/'],
      [`/budgets/${ID}`, '/'],
    ])('says nothing of a path that is not ours: %s', (url, expected) => {
      expect(sanitizeUrl(url)).toBe(expected);
    });

    it('fails closed when the URL cannot be parsed', () => {
      expect(sanitizeUrl('http://[invalid')).toBe('');
    });
  });

  describe('sanitizeRecord', () => {
    it('filters sensitive fields while keeping safe properties', () => {
      const sanitized = sanitizeRecord({
        apiKey: 'secret',
        amount: 1200,
        journeyKey: 'stay-visible',
        profileUrl: '/budget/999?token=abc',
      });

      expect(sanitized).toEqual({
        journeyKey: 'stay-visible',
        profileUrl: '/budget/[id]',
      });
    });

    // Each name also goes without its underscores, and in any case.
    it.each([
      'amount',
      'balance',
      'total',
      'income',
      'expense',
      'expenses',
      'saving',
      'savings',
      'consumed',
      'remaining',
      'spent',
      'earned',
      'saved',
      'available_amount',
      'planned_amount',
      'budget_amount',
      'target_amount',
      'signup_amount',
      'ending_balance',
      'opening_balance',
      'closing_balance',
      'initial_balance',
      'available_balance',
      'balance_available',
      'total_amount',
      'total_income',
      'total_expenses',
      'total_balance',
      'total_savings',
      'monthly_amount',
      'monthly_income',
      'monthly_expenses',
      'monthly_balance',
      'monthly_savings',
      'annual_amount',
      'annual_income',
      'annual_expenses',
      'annual_savings',
    ])('removes the amount named %s', (name) => {
      expect(
        sanitizeRecord({
          [name]: 1,
          [name.replaceAll('_', '')]: 2,
          [name.toUpperCase()]: 3,
        }),
      ).toEqual({});
    });

    it('keeps the properties that only resemble an amount', () => {
      const safe = {
        has_savings: true,
        has_savings_goal: true,
        charges_count: 5,
        total_steps: 3,
        spent_seconds: 12,
      };

      expect(sanitizeRecord(safe)).toEqual(safe);
    });

    it('removes fields containing sensitive keywords', () => {
      const sanitized = sanitizeRecord({
        password: 'secret123',
        user_password: 'also_secret',
        secret_key: 'hidden',
        api_credential: 'token',
        credit_card: '1234-5678',
        creditcard: '4321-8765',
        ssn: '123-45-6789',
        social_security_number: '987-65-4321',
        safe_name: 'John',
      });

      expect(sanitized).toEqual({
        safe_name: 'John',
      });
    });

    it('removes protected query parameters and sensitive IDs', () => {
      const sanitized = sanitizeRecord({
        budgetid: 'bud-123',
        transactionid: 'tx-456',
        templateid: 'tpl-789',
        token: 'auth-token',
        description: 'Personal budget label',
      });

      expect(sanitized).toEqual({});
    });

    it('preserves the request_id correlation id (snake_case and camelCase)', () => {
      const requestId = 'feedf00d-dead-beef-cafe-1234567890ab';
      const sanitized = sanitizeRecord({
        request_id: requestId,
        requestId,
        source: 'http_interceptor',
      });

      expect(sanitized).toEqual({
        request_id: requestId,
        requestId,
        source: 'http_interceptor',
      });
    });

    it('preserves the PostHog technical and request correlation identifiers', () => {
      const identifiers = {
        distinct_id: 'technical-distinct-id',
        $device_id: 'technical-device-id',
        $session_id: 'technical-session-id',
        $window_id: 'technical-window-id',
        $user_id: 'technical-user-id',
        $anon_distinct_id: 'technical-anonymous-id',
        $pageview_id: 'technical-pageview-id',
        $insert_id: 'technical-insert-id',
        request_id: 'technical-request-id',
        requestId: 'technical-request-id',
      };

      expect(sanitizeRecord(identifiers)).toEqual(identifiers);
    });

    it('removes singular, plural, UUID and identifier-shaped business keys', () => {
      const sanitized = sanitizeRecord({
        id: 'private-id',
        ids: ['private-id'],
        budget_ids: ['private-budget-id'],
        goalIds: ['private-goal-id'],
        templateUUID: 'private-template-uuid',
        resource_uuid: 'private-resource-uuid',
        identifier: 'private-identifier',
        externalIdentifiers: ['private-external-identifier'],
        $budget_id: 'private-prefixed-budget-id',
        valid: true,
        grid: 'month',
        paid: false,
      });

      expect(sanitized).toEqual({
        valid: true,
        grid: 'month',
        paid: false,
      });
    });

    it('recursively sanitizes nested objects', () => {
      const sanitized = sanitizeRecord({
        budget: {
          id: 'bud-123',
          name: 'Monthly Budget',
          amount: 5000,
          balance: 3000,
        },
        metadata: {
          created: '2026-02-01',
          safe_info: 'keep',
        },
      });

      expect(sanitized).toEqual({
        budget: {},
        metadata: {
          created: '2026-02-01',
          safe_info: 'keep',
        },
      });
    });

    it('recursively sanitizes arrays of objects', () => {
      const sanitized = sanitizeRecord({
        transactions: [
          { id: 'tx-1', amount: 100, description: 'Grocery' },
          { id: 'tx-2', amount: 200, description: 'Gas' },
        ],
      });

      expect(sanitized).toEqual({ transactions: [{}, {}] });
    });

    it('drops a cyclic record whole', () => {
      const cyclic: Record<string, unknown> = { safe_state: 'completed' };
      cyclic['loop'] = cyclic;

      expect(sanitizeRecord(cyclic)).toEqual({});
    });

    it('drops what an event cannot carry', () => {
      expect(
        sanitizeRecord({
          missing: undefined,
          callback: () => 1,
          ratio: Number.NaN,
          created: new Date(0),
          long: 'a'.repeat(16 * 1024 + 1),
          list: [1, undefined, 'kept', Number.POSITIVE_INFINITY],
          kept: null,
        }),
      ).toEqual({ list: [1, 'kept'], kept: null });
    });

    it('sanitizes URLs in record properties', () => {
      const sanitized = sanitizeRecord({
        budget_url: '/budget/123?token=abc',
        profile_link: '/api/v1/transactions/456?transactionId=xyz',
        homepage: 'https://example.com/path',
        safe_property: 'keep',
      });

      expect(sanitized).toEqual({
        budget_url: '/budget/[id]',
        profile_link: '/api/v1/transactions/[id]',
        homepage: 'https://example.com/path',
        safe_property: 'keep',
      });
    });
  });

  describe('sanitizeEventPayload', () => {
    it('sanitizes event properties', () => {
      const event = {
        event: 'budget_created',
        properties: {
          budget_id: 'bud-123',
          planned_amount: 5000,
          description: 'Monthly',
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized?.properties).toEqual({});
    });

    it('sanitizes $set properties while keeping intentional person metadata', () => {
      const event = {
        event: 'user_updated',
        $set: {
          user_id: 'user-123',
          email: 'user@example.test',
          name: 'First name',
          supabase_user_id: 'technical-user-id',
          currency: 'CHF',
          balance: 5000,
          monthly_income: 6000,
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized?.$set).toEqual({
        email: 'user@example.test',
        name: 'First name',
        supabase_user_id: 'technical-user-id',
        currency: 'CHF',
      });
    });

    it('drops email from ordinary event properties while keeping it as a person property', () => {
      const event = {
        event: 'signup_completed',
        properties: {
          method: 'email',
          email: 'private@example.test',
        },
        $set: {
          email: 'private@example.test',
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized?.properties).toEqual({ method: 'email' });
      expect(sanitized?.$set).toEqual({ email: 'private@example.test' });
    });

    it('sanitizes $set_once properties', () => {
      const event = {
        event: 'user_created',
        $set_once: {
          user_id: 'user-456',
          initial_balance: 0,
          signup_amount: 100,
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized?.$set_once).toEqual({});
    });

    it('sanitizes $current_url system property', () => {
      const event = {
        event: '$pageview',
        properties: {
          $current_url: 'https://app.local/budget/123?token=abc&safe=1',
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized?.properties?.['$current_url']).toBe(
        'https://app.local/budget/[id]',
      );
    });

    it('drops the visible document title added by PostHog pageviews', () => {
      const event = {
        event: '$pageview',
        properties: {
          title: 'PRIVATE_VISIBLE_PAGE_TITLE',
          $pathname: '/budget/example-budget-id',
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized?.properties?.['title']).toBeUndefined();
      expect(sanitized?.properties?.['$pathname']).toBe('/budget/[id]');
      expect(JSON.stringify(sanitized)).not.toContain(
        'PRIVATE_VISIBLE_PAGE_TITLE',
      );
    });

    it('masks dynamic resource IDs in the $pathname system property', () => {
      const event = {
        event: '$pageview',
        properties: {
          $pathname: '/budget/example-budget-id',
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized?.properties?.['$pathname']).toBe('/budget/[id]');
    });

    it.each(['$prev_pageview_pathname', '$initial_pathname'])(
      'masks dynamic resource IDs in the %s system property',
      (property) => {
        const event = {
          event: '$pageview',
          properties: {
            [property]: '/budget-templates/details/example-template-id',
          },
        } as unknown as CaptureResult;

        const sanitized = sanitizeEventPayload(event);

        expect(sanitized?.properties?.[property]).toBe(
          '/budget-templates/details/[id]',
        );
      },
    );

    it.each([
      '$referrer',
      '$initial_referrer',
      '$session_entry_referrer',
      '$session_entry_url',
    ])('sanitizes the %s system URL property', (property) => {
      const event = {
        event: '$pageview',
        properties: {
          [property]:
            'https://app.local/savings-goals/example-goal-id?email=private%40example.test#details',
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized?.properties?.[property]).toBe(
        'https://app.local/savings-goals/[id]',
      );
    });

    it('drops query-derived campaign and search values from authenticated app events', () => {
      const event = {
        event: '$pageview',
        properties: {
          utm_source: 'private-source-value',
          gclid: 'private-click-value',
          ph_keyword: 'private-search-value',
          $initial_utm_campaign: 'private-campaign-value',
          $session_entry_utm_source: 'private-session-source-value',
          $session_entry_gclid: 'private-session-click-value',
          $session_entry_ph_keyword: 'private-session-search-value',
          environment: 'production',
          platform: 'web',
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized?.properties).toEqual({
        environment: 'production',
        platform: 'web',
      });
    });

    it('rebuilds useful autocapture structure without DOM text or attributes', () => {
      const privateSentinels = [
        'example-budget-id',
        'private-token',
        'Private budget label',
        'private-css-class',
        'private-selector',
      ];
      const event = {
        event: '$autocapture',
        properties: {
          $event_type: 'click',
          $ce_version: 1,
          $elements_chain:
            'a.private-css-class:nth-child="2"nth-of-type="1"attr__href="/budgets/example-budget-id?token=private-token"',
          $elements: [
            {
              tag_name: 'a',
              classes: ['private-css-class'],
              nth_child: 2,
              nth_of_type: 1,
              attr__id: 'example-budget-id',
              attr__href: '/budgets/example-budget-id?token=private-token',
              $el_text: 'Private budget label',
            },
            {
              tag_name: 'nav',
              classes: ['private-css-class'],
              nth_child: 1,
              nth_of_type: 1,
            },
          ],
          $element_selectors: ['#private-selector'],
          $el_text: 'Private budget label',
          $external_click_url:
            'https://app.local/budgets/example-budget-id?token=private-token',
          private_context: 'Private budget label',
          environment: 'production',
          platform: 'web',
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);
      const serialized = JSON.stringify(sanitized);

      expect(sanitized?.properties).toEqual({
        $event_type: 'click',
        $ce_version: 1,
        $elements: [
          { tag_name: 'a', nth_child: 2, nth_of_type: 1 },
          { tag_name: 'nav', nth_child: 1, nth_of_type: 1 },
        ],
        $elements_chain:
          'a:nth-child="2"nth-of-type="1";nav:nth-child="1"nth-of-type="1"',
        environment: 'production',
        platform: 'web',
      });
      for (const sentinel of privateSentinels) {
        expect(serialized).not.toContain(sentinel);
      }
    });

    it.each(['change', 'submit', 'copy', 'cut'])(
      'drops unsupported %s autocapture events',
      (eventType) => {
        const event = {
          event: '$autocapture',
          properties: {
            $event_type: eventType,
            $ce_version: 1,
            $elements: [{ tag_name: 'input', nth_child: 1, nth_of_type: 1 }],
            environment: 'production',
          },
        } as unknown as CaptureResult;

        expect(sanitizeEventPayload(event)).toBeNull();
      },
    );

    it('drops malformed autocapture element structures', () => {
      const event = {
        event: '$autocapture',
        properties: {
          $event_type: 'click',
          $ce_version: 1,
          $elements: [
            {
              tag_name: 'button',
              nth_child: 'private-position',
              nth_of_type: 1,
            },
          ],
        },
      } as unknown as CaptureResult;

      expect(sanitizeEventPayload(event)).toBeNull();
    });

    it('drops autocapture events with missing properties', () => {
      const event = {
        event: '$autocapture',
        properties: null,
      } as unknown as CaptureResult;

      expect(sanitizeEventPayload(event)).toBeNull();
    });

    it('leaves PostHog replay internals untouched', () => {
      const event = {
        event: '$snapshot',
        properties: {
          $snapshot_bytes: 42,
          $snapshot_data: [{ type: 2, data: { sdk_internal: true } }],
        },
      } as unknown as CaptureResult;

      expect(sanitizeEventPayload(event)).toBe(event);
    });

    it('preserves business properties that merely contain pathname in their key', () => {
      const event = {
        event: 'navigation_diagnostic',
        properties: {
          pathname_strategy: 'history based',
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized?.properties?.['pathname_strategy']).toBe(
        'history based',
      );
    });

    it('handles null or missing properties gracefully', () => {
      const event = {
        event: 'test_event',
        properties: null,
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized).toEqual(event);
    });

    it('returns null when event is null', () => {
      const sanitized = sanitizeEventPayload(null);

      expect(sanitized).toBeNull();
    });

    it('preserves PostHog SDK token through sanitization', () => {
      const event = {
        event: 'test_event',
        properties: {
          token: 'phc_sdk_project_token',
          planned_amount: 5000,
          safe_property: 'keep',
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized?.properties?.['token']).toBe('phc_sdk_project_token');
      expect(sanitized?.properties?.['planned_amount']).toBeUndefined();
      expect(sanitized?.properties?.['safe_property']).toBe('keep');
    });

    it('removes exception values and source context while preserving grouping frames', () => {
      const sentinel = 'PRIVATE_EXCEPTION_SENTINEL';
      const event = {
        event: '$exception',
        properties: {
          $exception_message: sentinel,
          $exception_values: [sentinel],
          $exception_types: [sentinel],
          $exception_fingerprint: sentinel,
          $exception_level: 'error',
          $exception_list: [
            {
              type: 'TypeError',
              value: sentinel,
              mechanism: {
                type: 'generic',
                handled: true,
                source: sentinel,
              },
              stacktrace: {
                type: 'raw',
                frames: [
                  {
                    platform: 'web:javascript',
                    filename: `/main.js?input=${sentinel}`,
                    function: 'loadBudget',
                    lineno: 12,
                    colno: 4,
                    context_line: sentinel,
                    pre_context: [sentinel],
                    vars: { payload: sentinel },
                  },
                ],
              },
            },
          ],
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);
      const output = JSON.stringify(sanitized);
      const exception = (
        sanitized?.properties?.['$exception_list'] as Record<string, unknown>[]
      )[0];

      expect(output).not.toContain(sentinel);
      expect(sanitized?.properties?.['$exception_message']).toBeUndefined();
      expect(sanitized?.properties?.['$exception_values']).toBeUndefined();
      expect(sanitized?.properties?.['$exception_types']).toBeUndefined();
      expect(sanitized?.properties?.['$exception_fingerprint']).toBeUndefined();
      expect(sanitized?.properties?.['$exception_level']).toBe('error');
      expect(exception).not.toHaveProperty('value');
      expect(exception).toMatchObject({
        type: 'TypeError',
        mechanism: { type: 'generic', handled: true },
        stacktrace: {
          frames: [
            {
              platform: 'web:javascript',
              filename: '/main.js',
              function: 'loadBudget',
              lineno: 12,
              colno: 4,
            },
          ],
        },
      });
    });

    it('drops malformed exception payloads instead of sending them', () => {
      const event = {
        event: '$exception',
        properties: {
          $exception_list: [{ type: 'Error', stacktrace: 'raw stack' }],
        },
      } as unknown as CaptureResult;

      expect(sanitizeEventPayload(event)).toBeNull();
    });

    it('does not copy arbitrary strings from exception grouping fields', () => {
      const sentinel = 'PRIVATE_GROUPING_SENTINEL';
      const event = {
        event: '$exception',
        properties: {
          $exception_list: [
            {
              type: sentinel,
              module: sentinel,
              mechanism: {
                type: sentinel,
                handled: true,
                synthetic: false,
              },
              stacktrace: {
                frames: [
                  {
                    platform: sentinel,
                    function: sentinel,
                    module: sentinel,
                    instruction_addr: sentinel,
                    addr_mode: sentinel,
                    chunk_id: sentinel,
                    filename: `/main.js?q=${sentinel}`,
                    lineno: 12,
                    colno: 4,
                    in_app: true,
                  },
                ],
              },
            },
          ],
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);
      const output = JSON.stringify(sanitized);
      const exception = (
        sanitized?.properties?.['$exception_list'] as Record<string, unknown>[]
      )[0];

      expect(output).not.toContain(sentinel);
      expect(exception).toMatchObject({
        type: 'Error',
        mechanism: { type: 'generic', handled: true, synthetic: false },
        stacktrace: {
          frames: [
            {
              platform: 'web:javascript',
              filename: '/main.js',
              lineno: 12,
              colno: 4,
              in_app: true,
            },
          ],
        },
      });
    });
  });

  describe('Real component data flow scenarios', () => {
    it('sanitizes budget creation event with amount data', () => {
      const event = {
        event: 'budget_created',
        properties: {
          budget_id: 'bud-001',
          month: '2026-02',
          planned_amount: 5000,
          has_savings_goal: true,
          template_id: 'tpl-123',
          charges_count: 5,
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized?.properties).toEqual({
        month: '2026-02',
        has_savings_goal: true,
        charges_count: 5,
      });
    });

    it('sanitizes transaction recording with amount and balance', () => {
      const event = {
        event: 'transaction_added',
        properties: {
          transaction_id: 'tx-789',
          amount: 250.5,
          description: 'Grocery shopping',
          budget_line_id: 'line-123',
          balance: 4750.5,
          kind: 'expense',
          budget_id: 'bud-456',
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized?.properties).toEqual({
        kind: 'expense',
      });
    });

    it('sanitizes dashboard view event with all financial data', () => {
      const event = {
        event: 'dashboard_viewed',
        properties: {
          total_income: 6000,
          total_expenses: 4000,
          total_savings: 2000,
          balance_available: 1500,
          months_visible: 6,
          has_template: true,
          environment: 'production',
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized?.properties).toEqual({
        months_visible: 6,
        has_template: true,
        environment: 'production',
      });
    });

    it('sanitizes deeply nested budget object with arrays', () => {
      const event = {
        event: 'budget_exported',
        properties: {
          budget: {
            id: 'bud-123',
            name: 'Monthly',
            amount: 5000,
            balance: 3000,
            lines: [
              { id: 'line-1', name: 'Groceries', amount: 1000 },
              { id: 'line-2', name: 'Transport', amount: 500 },
            ],
          },
          export_format: 'csv',
          user_id: 'usr-456',
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized?.properties).toEqual({
        budget: { lines: [{}, {}] },
        export_format: 'csv',
      });
    });

    it('sanitizes encrypted DB fields and derived financial values', () => {
      const event = {
        event: 'savings_goal_viewed',
        properties: {
          goal_id: 'sg-001',
          target_amount: 10000,
          ending_balance: 4500,
          consumed: 300,
          remaining: 700,
          spent: 250,
          earned: 3000,
          saved: 500,
          name: 'Emergency Fund',
          status: 'ACTIVE',
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized?.properties).toEqual({
        status: 'ACTIVE',
      });
    });

    it('sanitizes event with mixed sensitive and safe fields at multiple levels', () => {
      const event = {
        event: 'budget_details_viewed',
        properties: {
          budget_id: 'bud-123',
          planned_amount: 5000,
          available_amount: 3000,
          total_income: 8000,
          transactions: [
            { id: 'tx-1', amount: 100, label: 'food', balance: 2900 },
            { id: 'tx-2', amount: 50, label: 'transport', balance: 2850 },
          ],
          view_duration_seconds: 45,
          has_savings: true,
        },
      } as unknown as CaptureResult;

      const sanitized = sanitizeEventPayload(event);

      expect(sanitized?.properties).toEqual({
        transactions: [{}, {}],
        view_duration_seconds: 45,
        has_savings: true,
      });
    });

    it('strips recovery keys, tokens, and typed business text recursively', () => {
      const sanitized = sanitizeRecord({
        recovery_key: 'PULPE-SECRET-KEY',
        accessToken: 'jwt',
        label: 'Loyer',
        nested: {
          title: 'Vacances',
          content: 'Texte saisi librement',
          safe_state: 'completed',
        },
      });

      expect(sanitized).toEqual({
        nested: {
          safe_state: 'completed',
        },
      });
    });
  });
});
