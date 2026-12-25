"use client";

import { useToast } from "@/components/Toast";
import { nowMs } from "@/lib/client/clock";
import { sealEntry } from "@/lib/client/entries";
import type { EntryView } from "@/lib/domain/history";
import { useApp } from "./AppProvider";

export type Readable = EntryView & { content: NonNullable<EntryView["content"]> };

/** Deletes one entry through the queue and offers to put the same one back under the same id. */
export function useRemove() {
  const app = useApp();
  const toast = useToast();
  return async (entry: Readable) => {
    const { ctx } = app;
    if (!ctx) return;
    await app.save({ id: entry.id, kind: "delete", ts: nowMs() });
    toast("Catatan dihapus.", {
      label: "Urungkan",
      onClick: () => void sealEntry(ctx, entry.id, entry.occurredOn, entry.content, false, nowMs()).then(app.save),
    });
  };
}
