import {
  type BudgetTemplateCreate,
  budgetTemplateCreateSchema,
  budgetTemplateListResponseSchema,
  budgetTemplateResponseSchema,
  type BudgetTemplateUpdate,
  budgetTemplateUpdateSchema,
  type TemplateLine,
  templateLineCreateSchema,
  templateLineCreateWithoutTemplateIdSchema,
  templateLinesResponseSchema,
  type SeparatedTemplateLines,
  templateLineResponseSchema,
  type TemplateLinesBulkOperations,
  templateLinesBulkOperationsResponseSchema,
  templateLinesBulkOperationsSchema,
  type TemplateLineUpdate,
  templateLineUpdateSchema,
  templateUsageResponseSchema,
} from "pulpe-shared";

import type { z } from "zod";

import { api } from "@/core/api/api";
import { ENDPOINTS } from "@/core/api/endpoints";

/** `pulpe-shared` exports the schema but not its inferred type. */
export type TemplateLineCreate = z.infer<typeof templateLineCreateSchema>;

export async function fetchTemplates() {
  return (await api.get(ENDPOINTS.templates, budgetTemplateListResponseSchema))
    .data;
}

export async function fetchTemplate(templateId: string) {
  return (
    await api.get(ENDPOINTS.template(templateId), budgetTemplateResponseSchema)
  ).data;
}

/** The budget's lines, and apart from them the lines of each separated account. */
export interface TemplateLinesView {
  lines: TemplateLine[];
  separatedAccounts: SeparatedTemplateLines[];
}

export function fetchTemplateLines(
  templateId: string,
): Promise<TemplateLinesView> {
  return api
    .get(ENDPOINTS.templateLines(templateId), templateLinesResponseSchema)
    .then((response) => ({
      lines: response.data,
      separatedAccounts: response.separatedAccounts,
    }));
}

/**
 * Which budgets were generated from this model. Read before any edit: it is
 * what decides whether the user is asked to propagate.
 */
export async function fetchTemplateUsage(templateId: string) {
  return (
    await api.get(
      ENDPOINTS.templateUsage(templateId),
      templateUsageResponseSchema,
    )
  ).data;
}

export async function createTemplate(payload: BudgetTemplateCreate) {
  return (
    await api.post(
      ENDPOINTS.templates,
      payload,
      budgetTemplateResponseSchema,
      budgetTemplateCreateSchema,
    )
  ).data;
}

export async function updateTemplate(input: {
  templateId: string;
  changes: BudgetTemplateUpdate;
}) {
  return (
    await api.patch(
      ENDPOINTS.template(input.templateId),
      input.changes,
      budgetTemplateResponseSchema,
      budgetTemplateUpdateSchema,
    )
  ).data;
}

export function deleteTemplate(templateId: string): Promise<void> {
  return api.deleteVoid(ENDPOINTS.template(templateId));
}

export async function createTemplateLine(payload: TemplateLineCreate) {
  const { templateId, ...body } = payload;

  return (
    await api.post(
      ENDPOINTS.templateLines(templateId),
      body,
      templateLineResponseSchema,
      templateLineCreateWithoutTemplateIdSchema,
    )
  ).data;
}

export async function updateTemplateLine(input: {
  templateId: string;
  lineId: string;
  changes: TemplateLineUpdate;
}) {
  return (
    await api.patch(
      ENDPOINTS.templateLine(input.templateId, input.lineId),
      input.changes,
      templateLineResponseSchema,
      templateLineUpdateSchema,
    )
  ).data;
}

export function deleteTemplateLine(input: {
  templateId: string;
  lineId: string;
}): Promise<void> {
  return api.deleteVoid(ENDPOINTS.templateLine(input.templateId, input.lineId));
}

/**
 * The only path that reaches the budgets already generated from the model.
 * Everything else stops at the model itself.
 */
export async function bulkTemplateLines(input: {
  templateId: string;
  operations: TemplateLinesBulkOperations;
}) {
  return (
    await api.post(
      ENDPOINTS.templateLinesBulk(input.templateId),
      input.operations,
      templateLinesBulkOperationsResponseSchema,
      templateLinesBulkOperationsSchema,
    )
  ).data;
}
