import {
  type FeedbackCreate,
  feedbackCreateSchema,
  feedbackStatusResponseSchema,
} from "pulpe-shared";

import { api } from "@/core/api/api";
import { ENDPOINTS } from "@/core/api/endpoints";

export function submitFeedback(feedback: FeedbackCreate): Promise<void> {
  return api.postVoid(ENDPOINTS.feedback, feedback, feedbackCreateSchema);
}

/** Whether the account already answered, on any platform. */
export async function fetchHasSubmittedFeedback() {
  return (await api.get(ENDPOINTS.feedbackStatus, feedbackStatusResponseSchema))
    .hasSubmitted;
}
