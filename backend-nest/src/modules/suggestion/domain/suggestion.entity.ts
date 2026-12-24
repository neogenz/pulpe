import type { SuggestionCreate } from 'pulpe-shared';

export interface ErrorReportContext {
  operation: string;
  suggestionId: string;
}

export interface LinearIssueInput {
  id: string;
  teamId: string;
  stateId: string;
  labelIds: string[];
  title: string;
  description: string;
}

export interface NewSuggestion extends SuggestionCreate {
  id: string;
  userId: string;
}
