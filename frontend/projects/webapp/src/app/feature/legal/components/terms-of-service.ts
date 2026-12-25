import { Component } from '@angular/core';
import { ROUTES } from '@core/routing';
import { LegalDocument, type LegalSection } from './legal-document';

const SECTIONS: LegalSection[] = [
  { key: 'acceptance', blocks: [{ p: 'body' }] },
  {
    key: 'service',
    blocks: [
      { p: 'intro' },
      { under: 'items', ul: ['plan', 'track', 'savings', 'templates', 'demo'] },
    ],
  },
  {
    key: 'account',
    blocks: [
      { p: 'intro' },
      { under: 'items', ul: ['password', 'activity', 'unauthorized'] },
    ],
  },
  {
    key: 'data',
    blocks: [
      { p: 'intro' },
      { under: 'items', ul: ['improve', 'security', 'bugs', 'analytics'] },
      { p: { strong: 'analyticsLabel', after: 'analyticsBody' } },
    ],
  },
  {
    key: 'aiAssistants',
    id: 'ai-assistants',
    blocks: [
      { p: 'intro' },
      {
        under: 'items',
        ul: ['authority', 'responsibility', 'editor', 'figures', 'revocation'],
        class: 'mt-4',
      },
    ],
  },
  { key: 'source', blocks: [{ p: 'body' }] },
  {
    key: 'liability',
    blocks: [
      { p: 'intro' },
      { under: 'items', ul: ['availability', 'errors', 'accuracy'] },
      { p: { strong: 'warning' } },
      {
        under: 'items',
        ul: ['advice', { strong: 'loss' }, 'decisions', 'advisor'],
      },
    ],
  },
  { key: 'termination', blocks: [{ p: 'body' }] },
  { key: 'changes', blocks: [{ p: 'body' }] },
  { key: 'law', blocks: [{ p: 'body' }] },
  { key: 'contact', blocks: [{ p: { before: 'body', mail: true } }] },
];

@Component({
  selector: 'pulpe-terms-of-service',
  imports: [LegalDocument],
  host: { class: 'contents' },
  template: `
    <pulpe-legal-document
      titleKey="pageTitle.legalTerms"
      updatedOn="2026-01-27"
      [textKey]="textKey"
      [sections]="SECTIONS"
      footerKey="legal.termsFooter"
      otherLabelKey="legal.privacyLink"
      [otherRoute]="ROUTES.LEGAL_PRIVACY"
    />
  `,
})
export default class TermsOfServiceComponent {
  protected readonly SECTIONS = SECTIONS;
  protected readonly ROUTES = ROUTES;
  // `catalog-parity.spec.ts` finds the keys this page uses by reading this prefix.
  protected readonly textKey = (path: string) => `legal.terms.${path}`;
}
