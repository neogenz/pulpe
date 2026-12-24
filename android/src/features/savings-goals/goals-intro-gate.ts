import { createSeenOnce } from "@/core/ui/seen-once";

export const { hasSeen: hasSeenGoalsIntro, markSeen: markGoalsIntroSeen } =
  createSeenOnce("pulpe-savings-goals", "pulpe-savings-goals-intro-seen");
