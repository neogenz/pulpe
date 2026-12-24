import { createSeenOnce } from "@/core/ui/seen-once";

export const {
  hasSeen: hasSeenReconcileGuide,
  markSeen: markReconcileGuideSeen,
  useHasSeen: useHasSeenReconcileGuide,
} = createSeenOnce("pulpe-reconcile", "pulpe-reconcile-guide-seen");
