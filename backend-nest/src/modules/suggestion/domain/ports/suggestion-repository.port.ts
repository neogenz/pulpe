import type { SuggestionCreate } from 'pulpe-shared';

export const SUGGESTION_REPOSITORY = Symbol('SUGGESTION_REPOSITORY');

export interface NewSuggestion extends SuggestionCreate {
  id: string;
  userId: string;
}

export interface SuggestionRepositoryPort {
  insert(suggestion: NewSuggestion): Promise<void>;
  countSince(userId: string, since: Date): Promise<number>;
  setLinearIssueId(suggestionId: string, linearIssueId: string): Promise<void>;
}
