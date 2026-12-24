import { createSeenOnce } from "@/core/ui/seen-once";

export const {
  hasSeen: hasSeenSeparatedGuide,
  markSeen: markSeparatedGuideSeen,
} = createSeenOnce("pulpe-net-worth", "pulpe-separated-guide-seen");
