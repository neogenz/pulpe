import { create } from "zustand";

/** What the month says once a prévision it no longer holds has gone. */
export interface RemovedLineNotice {
  /** « Courses · disponible inchangé » */
  caption: string;
}

/**
 * The prévision's own page closes the moment it is deleted, so the message
 * that confirms it is left here for the month underneath to show.
 */
export const useRemovedLineNotice = create<{
  notice: RemovedLineNotice | null;
}>(() => ({ notice: null }));

export function announceRemovedLine(notice: RemovedLineNotice): void {
  useRemovedLineNotice.setState({ notice });
}

export function clearRemovedLine(): void {
  useRemovedLineNotice.setState({ notice: null });
}
