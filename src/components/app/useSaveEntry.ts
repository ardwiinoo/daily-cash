import { useToast } from "@/components/Toast";
import { nowDate, nowIso, nowMs } from "@/lib/client/clock";
import { newEntryId, sealEntry } from "@/lib/client/entries";
import { todayLocal } from "@/lib/domain/dates";
import { useApp } from "./AppProvider";

type Draft = { amt: number; type: "in" | "out"; cat: string; note: string; date: string };

/** Saves one new entry the way Catat does: encrypted here, checked against the targets, and with "Urungkan". Done once it is stored; the message follows. */
export function useSaveEntry() {
  const app = useApp();
  const toast = useToast();
  return async ({ amt, type, cat, note, date }: Draft) => {
    if (!app.ctx) return;
    const today = todayLocal(nowDate());
    const id = newEntryId();
    await app.save(await sealEntry(app.ctx, id, date, { amt, type, cat, note: note.trim(), ts: nowIso() }, true, nowMs()));
    void tell(id, type, date, today);
  };

  async function tell(id: string, type: Draft["type"], date: string, today: string) {
    let message = "Tersimpan.";
    const v = app.vault;
    // Only expenses in the current month can cross a target; the check code loads only when a target exists.
    if (app.ctx && v && type === "out" && date.slice(0, 7) === today.slice(0, 7) && (v.target > 0 || Object.keys(v.catTargets).length > 0)) {
      const { checkAfterSaving, recordAlerts } = await import("@/lib/client/summary-data");
      const res = await checkAfterSaving(app.ctx, await app.store.all(), v, today).catch(() => null);
      if (res?.message) {
        message = `Tersimpan. ${res.message}`;
        void recordAlerts(app.changeVault, res.record, today);
      }
    }
    toast(message, { label: "Urungkan", onClick: () => void app.save({ id, kind: "delete", ts: nowMs() }) });
  }
}
