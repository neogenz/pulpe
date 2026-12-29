import {
  type UpdateUserSettings,
  updateUserSettingsSchema,
  userSettingsResponseSchema,
} from "pulpe-shared";

import { api } from "@/core/api/api";
import { ENDPOINTS } from "@/core/api/endpoints";

export async function fetchUserSettings() {
  return (await api.get(ENDPOINTS.userSettings, userSettingsResponseSchema))
    .data;
}

export async function updateUserSettings(settings: UpdateUserSettings) {
  return (
    await api.put(
      ENDPOINTS.userSettings,
      settings,
      userSettingsResponseSchema,
      updateUserSettingsSchema,
    )
  ).data;
}
