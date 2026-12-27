import {
  tagCreateSchema,
  tagListResponseSchema,
  tagResponseSchema,
  tagUpdateSchema,
} from "pulpe-shared";

import { api } from "@/core/api/api";
import { ENDPOINTS } from "@/core/api/endpoints";

export async function fetchTags() {
  return (await api.get(ENDPOINTS.tags, tagListResponseSchema)).data;
}

export async function createTag(name: string) {
  return (
    await api.post(ENDPOINTS.tags, { name }, tagResponseSchema, tagCreateSchema)
  ).data;
}

export async function renameTag(input: { tagId: string; name: string }) {
  return (
    await api.patch(
      ENDPOINTS.tag(input.tagId),
      { name: input.name },
      tagResponseSchema,
      tagUpdateSchema,
    )
  ).data;
}

/**
 * Deleting a tag detaches it everywhere it was used; the forecasts and
 * operations themselves stay where they are.
 */
export function deleteTag(tagId: string): Promise<void> {
  return api.deleteVoid(ENDPOINTS.tag(tagId));
}
