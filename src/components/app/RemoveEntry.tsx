"use client";

import { useToast } from "@/components/Toast";
import { nowDate, nowMs } from "@/lib/client/clock";
import { sealEntry } from "@/lib/client/entries";
import { categoryName } from "@/lib/domain/categories";
import { dayLabel, todayLocal } from "@/lib/domain/dates";
import type { EntryView } from "@/lib/domain/history";
import styles from "./app.module.css";
import { useApp } from "./AppProvider";
import { DeleteQuestion } from "./DeleteQuestion";
import { useMoney } from "./money";

export type Readable = EntryView & { content: NonNullable<EntryView["content"]> };

/** The only way to delete an entry: asks, deletes through the queue, and offers to put the same one back under the same id. */
export function RemoveEntry({ entry, onClose, onDone }: { entry: Readable; onClose: () => void; onDone?: () => void }) {
  const app = useApp();
  const toast = useToast();
  const { rp } = useMoney();
  const c = entry.content;

  async function remove() {
    const { ctx } = app;
    if (!ctx) return;
    onClose();
    onDone?.();
    await app.save({ id: entry.id, kind: "delete", ts: nowMs() });
    toast("Catatan dihapus.", {
      label: "Urungkan",
      onClick: () => void sealEntry(ctx, entry.id, entry.occurredOn, c, false, nowMs()).then(app.save),
    });
  }

  return (
    <DeleteQuestion title="Hapus catatan ini?" onYes={remove} onClose={onClose}>
      <p className={styles.flush}>
        <strong>{categoryName(app.vault?.categories ?? [], c.cat)}</strong> · {dayLabel(entry.occurredOn, todayLocal(nowDate()))} · <span className={styles.nowrap}>{rp(c.amt)}</span>
      </p>
      <p className={styles.muted}>{c.sub ? "Langganannya tetap ada, dan tagihannya kembali belum dibayar." : "Hanya catatan ini yang dihapus. Yang lain tetap ada."}</p>
    </DeleteQuestion>
  );
}
