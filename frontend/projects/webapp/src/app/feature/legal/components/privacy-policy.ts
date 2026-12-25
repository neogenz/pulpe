import { Component } from '@angular/core';
import { ROUTES } from '@core/routing';
import { LegalDocument, type LegalSection } from './legal-document';

const SECTIONS: LegalSection[] = [
  { key: 'introduction', blocks: [{ p: 'body' }] },
  {
    key: 'collected',
    blocks: [
      { h3: 'providedTitle' },
      {
        under: 'provided',
        ul: [
          'email',
          'google',
          'financial',
          'preferences',
          'feedback',
          'suggestion',
        ],
      },
      { h3: 'automaticTitle' },
      { under: 'automatic', ul: ['pages', 'duration', 'errors', 'device'] },
    ],
  },
  {
    key: 'use',
    blocks: [
      { p: 'intro' },
      {
        under: 'items',
        ul: [
          'service',
          'sync',
          'improve',
          'communication',
          'security',
          'feedback',
          'suggestion',
        ],
      },
    ],
  },
  {
    key: 'analytics',
    blocks: [
      { p: { name: 'PostHog', after: 'intro' } },
      { under: 'goals', ul: ['understand', 'resolve', 'improve'] },
      { p: { strong: 'sentTitle' } },
      {
        under: 'sent',
        ul: [
          'user',
          'firstName',
          'preferences',
          'earlyAdopter',
          'pages',
          'errors',
        ],
      },
      { p: { strong: 'notSentTitle' } },
      { under: 'notSent', ul: ['amounts', 'auth', 'recovery', 'content'] },
      { p: { strong: 'replayTitle', after: 'replayBody' } },
      { p: { strong: 'legalBasisTitle', after: 'legalBasisBody' } },
      { p: { strong: 'dpaTitle', after: 'dpaBody' } },
      {
        p: {
          before: 'optOutBefore',
          strong: 'optOutSetting',
          after: 'optOutAfter',
        },
      },
    ],
  },
  {
    key: 'infrastructure',
    blocks: [
      { p: 'intro', class: 'mb-4' },
      {
        ul: [
          { name: 'Supabase', after: 'supabase' },
          { name: 'Railway', after: 'railway' },
          { name: 'Vercel', after: 'vercel' },
          { name: 'PostHog', after: 'posthog' },
          { name: 'Cloudflare Turnstile', after: 'cloudflare' },
          { name: 'Linear', after: 'linear' },
          { name: 'Google', after: 'google' },
        ],
      },
      { p: { strong: 'noteTitle', after: 'noteBody' } },
    ],
  },
  {
    key: 'security',
    blocks: [
      { under: 'items', ul: ['https', 'passwords', 'jwt', 'rls', 'backups'] },
    ],
  },
  {
    key: 'sharing',
    blocks: [
      { p: { strong: 'neverSell' } },
      { p: 'privateBody' },
      { p: 'processors' },
    ],
  },
  {
    key: 'retention',
    blocks: [
      {
        under: 'items',
        ul: [
          'account',
          'financial',
          'analytics',
          'deletion',
          'demo',
          'feedback',
          'suggestion',
        ],
      },
      {
        p: { strong: 'analyticsDeletionTitle', after: 'analyticsDeletionBody' },
      },
    ],
  },
  {
    key: 'rights',
    blocks: [
      { p: { strong: 'introTitle', after: 'introBody' }, class: 'mb-4' },
      {
        under: 'items',
        ul: ['access', 'rectification', 'erasure', 'portability', 'objection'],
      },
      { p: { before: 'contactBefore', mail: true, after: 'contactAfter' } },
      { p: 'controller', class: 'mt-2' },
    ],
  },
  {
    key: 'cookies',
    blocks: [
      { p: 'intro' },
      { under: 'items', ul: ['session', 'preferences', 'security'] },
      { p: { strong: 'trackersTitle' } },
      { under: 'trackers', ul: ['automatic', 'identifiable', 'perDevice'] },
    ],
  },
  { key: 'children', blocks: [{ p: 'body' }] },
  { key: 'changes', blocks: [{ p: 'body' }] },
  {
    key: 'aiAssistants',
    id: 'ai-assistants',
    blocks: [
      { p: 'intro' },
      {
        under: 'items',
        ul: ['data', 'purpose', 'recipients', 'key', 'retention', 'withdrawal'],
        class: 'mt-4',
      },
    ],
  },
  {
    key: 'contact',
    blocks: [
      { p: 'intro' },
      {
        ul: [
          { before: 'emailLabel', mail: true },
          { before: 'githubLabel', github: 'githubText' },
          'location',
        ],
      },
    ],
  },
];

@Component({
  selector: 'pulpe-privacy-policy',
  imports: [LegalDocument],
  host: { class: 'contents' },
  template: `
    <pulpe-legal-document
      titleKey="pageTitle.legalPrivacy"
      updatedOn="2026-12-12"
      [textKey]="textKey"
      [sections]="SECTIONS"
      footerKey="legal.privacyFooter"
      otherLabelKey="legal.termsLink"
      [otherRoute]="ROUTES.LEGAL_TERMS"
    />
  `,
})
export default class PrivacyPolicyComponent {
  protected readonly SECTIONS = SECTIONS;
  protected readonly ROUTES = ROUTES;
  // `catalog-parity.spec.ts` finds the keys this page uses by reading this prefix.
  protected readonly textKey = (path: string) => `legal.privacy.${path}`;
}
