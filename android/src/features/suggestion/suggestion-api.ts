import { type SuggestionCreate, suggestionCreateSchema } from "pulpe-shared";

import { api } from "@/core/api/api";
import { ENDPOINTS } from "@/core/api/endpoints";

export function sendSuggestion(body: SuggestionCreate): Promise<void> {
  return api.postVoid(ENDPOINTS.suggestions, body, suggestionCreateSchema);
}
