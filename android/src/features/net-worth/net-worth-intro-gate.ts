import { createSeenOnce } from "@/core/ui/seen-once";

export const {
  hasSeen: hasSeenNetWorthIntro,
  markSeen: markNetWorthIntroSeen,
} = createSeenOnce("pulpe-net-worth", "pulpe-net-worth-intro-seen");
