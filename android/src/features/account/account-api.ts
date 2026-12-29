import {
  deleteAccountResponseSchema,
  type UpdateProfile,
  updateProfileSchema,
  userProfileResponseSchema,
} from "pulpe-shared";

import { api } from "@/core/api/api";
import { ENDPOINTS } from "@/core/api/endpoints";

export async function fetchUserProfile() {
  return (await api.get(ENDPOINTS.userProfile, userProfileResponseSchema)).user;
}

export async function updateUserProfile(changes: UpdateProfile) {
  return (
    await api.put(
      ENDPOINTS.userProfileUpdate,
      changes,
      userProfileResponseSchema,
      updateProfileSchema,
    )
  ).user;
}

/**
 * Schedules the account for deletion rather than performing it: the response
 * carries the date it becomes irreversible, which is what the confirmation
 * has to state.
 */
export function deleteAccount() {
  return api.delete(ENDPOINTS.userAccount, deleteAccountResponseSchema);
}
