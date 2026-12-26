import {
  skipToken,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { useVaultStore } from "@/core/vault/vault-store";
import { budgetKeys } from "@/features/budgets/budget-queries";
import { goalKeys } from "@/features/savings-goals/goals-queries";

import {
  bulkTemplateLines,
  createTemplate,
  createTemplateLine,
  deleteTemplate,
  deleteTemplateLine,
  fetchTemplate,
  fetchTemplateLines,
  fetchTemplates,
  fetchTemplateUsage,
  updateTemplate,
  updateTemplateLine,
} from "./template-api";
import { templateAvailable, templateLineCount } from "./template-vm";

export const templateKeys = {
  all: ["templates"] as const,
  list: () => ["templates", "list"] as const,
  detail: (templateId: string) => ["templates", "detail", templateId] as const,
  lines: (templateId: string) => ["templates", "lines", templateId] as const,
  usage: (templateId: string) => ["templates", "usage", templateId] as const,
};

function useUnlocked(): boolean {
  return useVaultStore((state) => state.status === "unlocked");
}

export function useTemplates() {
  const isUnlocked = useUnlocked();

  return useQuery({
    queryKey: templateKeys.list(),
    queryFn: fetchTemplates,
    enabled: isUnlocked,
  });
}

export function useTemplate(templateId: string) {
  const isUnlocked = useUnlocked();

  return useQuery({
    queryKey: templateKeys.detail(templateId),
    queryFn: () => fetchTemplate(templateId),
    enabled: isUnlocked,
  });
}

export function useTemplateLines(templateId: string | undefined) {
  const isUnlocked = useUnlocked();

  return useQuery({
    queryKey: templateKeys.lines(templateId ?? ""),
    queryFn:
      templateId === undefined
        ? skipToken
        : () => fetchTemplateLines(templateId),
    enabled: isUnlocked,
  });
}

export interface TemplateSummary {
  /** What the model leaves to spend at the start of a month. */
  available: number;
  lineCount: number;
}

/**
 * What each model leaves to spend and how many lines it holds, by template id.
 * One read of the lines per model (the list is capped); a model whose lines
 * fail to load has no entry.
 */
export function useTemplateSummaries(
  templateIds: string[],
): Map<string, TemplateSummary> {
  const isUnlocked = useUnlocked();
  const results = useQueries({
    queries: templateIds.map((templateId) => ({
      queryKey: templateKeys.lines(templateId),
      queryFn: () => fetchTemplateLines(templateId),
      enabled: isUnlocked,
    })),
  });

  return new Map(
    templateIds.flatMap((templateId, index) => {
      const view = results[index]?.data;
      return view === undefined
        ? []
        : [
            [
              templateId,
              {
                available: templateAvailable(view.lines),
                lineCount: templateLineCount(view),
              },
            ] as const,
          ];
    }),
  );
}

export function useTemplateUsage(templateId: string) {
  const isUnlocked = useUnlocked();

  return useQuery({
    queryKey: templateKeys.usage(templateId),
    queryFn: () => fetchTemplateUsage(templateId),
    enabled: isUnlocked,
  });
}

/**
 * A model edit can reach the budgets generated from it, so the budget prefix
 * is swept rather than narrowed with `invalidateAfterBudgetWrite`.
 */
function useTemplateMutation<TInput, TResult>(
  mutationFn: (input: TInput) => Promise<TResult>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: templateKeys.all });
      void queryClient.invalidateQueries({ queryKey: budgetKeys.all });
      // A propagated line hands its goal to the budgets it lands in.
      void queryClient.invalidateQueries({ queryKey: goalKeys.all });
    },
  });
}

export function useCreateTemplate() {
  return useTemplateMutation(createTemplate);
}

export function useUpdateTemplate() {
  return useTemplateMutation(updateTemplate);
}

export function useDeleteTemplate() {
  return useTemplateMutation(deleteTemplate);
}

export function useCreateTemplateLine() {
  return useTemplateMutation(createTemplateLine);
}

export function useUpdateTemplateLine() {
  return useTemplateMutation(updateTemplateLine);
}

export function useDeleteTemplateLine() {
  return useTemplateMutation(deleteTemplateLine);
}

export function useBulkTemplateLines() {
  return useTemplateMutation(bulkTemplateLines);
}
