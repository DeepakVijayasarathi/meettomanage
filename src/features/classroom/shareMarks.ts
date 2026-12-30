import { createContext } from "react";
import type { SlideMarkOp, SlideMarksStore } from "./slideMarks";

/**
 * Marks drawn over a shared screen (a presentation, usually) by the teacher or by a student the
 * teacher has given the pen. Same ops and store as the Slides tab (slide 0 = the shared picture),
 * with positions as fractions of the shared picture, so a mark lands on the same word on every
 * device. Carried over the hub's live Annotation channel; cleared when the share stops.
 */
export interface ShareMarksValue {
  store: SlideMarksStore;
  canDraw: boolean;
  /** Teacher: may wipe everyone's marks. */
  canClear: boolean;
  onOp: (op: SlideMarkOp) => void;
}

export const ShareMarksContext = createContext<ShareMarksValue | null>(null);

/**
 * Between the teacher's two tabs. A student's marks reach the class tab over the hub; the teacher,
 * though, is looking at the tab being shared (ResourceViewer), so the class tab passes them on.
 */
export const SHARE_CHANNEL = "trn-share-marks";
export type ShareChannelMessage =
  | { type: "op"; op: SlideMarkOp }
  /** The presentation tab turned the page: old marks no longer match what is on screen. */
  | { type: "clear" }
  /** The teacher rubbed marks out on the presentation tab: the class must lose them too. */
  | { type: "erase"; op: SlideMarkOp };

export function openShareChannel(): BroadcastChannel | null {
  return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(SHARE_CHANNEL);
}
