import { create } from "zustand";
import type { AfterDownloadsAction } from "@/types";

export type PowerAction = Exclude<AfterDownloadsAction, "none">;

/** A power action waiting for its countdown (AfterDownloadsDialog). */
export interface PendingPowerAction {
  /** New for every request, so each countdown starts from the beginning. */
  id: number;
  action: PowerAction;
  /** Set when a queue's "after the queue finishes" action asked for it. */
  queueName?: string;
  selection?: boolean;
}

interface PowerActionState {
  scheduled: { ids: string[]; action: PowerAction } | null;
  schedule: (scheduled: PowerActionState["scheduled"]) => void;
  pending: PendingPowerAction | null;
  /** Start the countdown. Ignored while another one is running. */
  request: (pending: Omit<PendingPowerAction, "id">) => void;
  clear: () => void;
}

let nextId = 1;

export const usePowerActionStore = create<PowerActionState>()((set, get) => ({
  scheduled: null,
  schedule: scheduled => set({ scheduled }),
  pending: null,
  request: (pending) => {
    if (!get().pending) set({ pending: { ...pending, id: nextId++ } });
  },
  clear: () => set({ pending: null }),
}));
