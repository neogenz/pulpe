import { startOfDay } from 'date-fns';
import { tz } from '@date-fns/tz';
import type { SuggestionCategory, SuggestionCreate } from 'pulpe-shared';
import { DEFAULT_BUSINESS_TIMEZONE } from '@common/utils/business-calendar-date';
import type { LinearIssueInput } from './ports/linear-issue.port';

export const SUGGESTION_DAILY_LIMIT = 5;

const ISSUE_TITLE_MAX_LENGTH = 60;

// Not secrets: Linear ids of the PUL team, its Triage state and the labels of
// the « Retour utilisateur » group.
export const LINEAR_TARGET = {
  TEAM_ID: '0555f61b-9e68-4d5b-bc75-11b5b8a7c3d0',
  TRIAGE_STATE_ID: 'b13e9a95-abec-421d-967d-30bb5d7bc04b',
} as const;

const CATEGORY_LABELS = {
  idea: { id: 'b34fc073-37c2-4602-b2f3-671816831b60', name: 'Une idée' },
  problem: { id: '9d52ff4a-6bd2-4c77-b9da-0332c12973fb', name: 'Un problème' },
  question: {
    id: 'd43e8f07-3603-4c22-a4ce-d476c8a065f1',
    name: 'Une question',
  },
  none: { id: 'd3e1ca84-a992-424a-a51b-7ce4a19d5444', name: 'Non classé' },
} as const;

const categoryLabel = (category?: SuggestionCategory) =>
  CATEGORY_LABELS[category ?? 'none'];

// Format created by `supabase-demo-credentials.adapter.ts`.
export const isDemoEmail = (email: string): boolean =>
  /^demo-[0-9a-f-]{36}@pulpe\.app$/.test(email);

export const startOfZurichDay = (now: Date): Date =>
  new Date(startOfDay(now, { in: tz(DEFAULT_BUSINESS_TIMEZONE) }).getTime());

export function issueTitle(message: string): string {
  const firstLine =
    message
      .split('\n')
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .find((line) => line.length > 0) ?? '';
  // Code points, so an emoji at the boundary is never split in half.
  const characters = Array.from(firstLine);
  if (characters.length <= ISSUE_TITLE_MAX_LENGTH) return firstLine;

  const head = characters.slice(0, ISSUE_TITLE_MAX_LENGTH).join('');
  const lastSpace = head.lastIndexOf(' ');
  return `${lastSpace > 0 ? head.slice(0, lastSpace) : head}…`;
}

export function issueDescription(
  suggestion: SuggestionCreate,
  suggestionId: string,
  email: string,
): string {
  return [
    suggestion.message,
    '',
    '---',
    `Catégorie : ${categoryLabel(suggestion.category).name}`,
    `E-mail : ${email}`,
    `Plateforme : ${suggestion.platform}`,
    `Version : ${suggestion.appVersion}`,
    `Écran : ${suggestion.screen}`,
    `Message : ${suggestionId}`,
  ].join('\n');
}

export function suggestionIssueInput(
  suggestion: SuggestionCreate,
  suggestionId: string,
  email: string,
): LinearIssueInput {
  return {
    // Account deletion finds the ticket by this id when its number was never
    // saved, for example when Linear created it after our timeout.
    id: suggestionId,
    teamId: LINEAR_TARGET.TEAM_ID,
    stateId: LINEAR_TARGET.TRIAGE_STATE_ID,
    labelIds: [categoryLabel(suggestion.category).id],
    title: issueTitle(suggestion.message),
    description: issueDescription(suggestion, suggestionId, email),
  };
}
