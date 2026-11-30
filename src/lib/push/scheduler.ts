import { getPrisma } from "@/lib/db";
import { logEvent } from "@/lib/api/http";
import { REMINDER_PAYLOAD } from "./payload";
import { getSender, type PushSub, type Sender } from "./sender";

// Penjadwal pengingat (PRD 10). Berjalan di dalam proses aplikasi, ticker tiap menit.
// Semua akses lintas pengguna lewat fungsi SECURITY DEFINER yang sempit (reminders_due, reminder_mark_sent,
// push_subscription_ok, push_subscription_delete); tidak ada akses tabel penuh.
//
// Aturan (semuanya dipaksa di SQL atau di sini, dan diuji dengan jam palsu):
//  - hanya pada hari yang dipilih, di zona waktu pengguna, dalam jendela 30 menit sejak jam pengingat;
//  - sekali per hari per pengguna: klaim ATOMIK (last_sent_on) SEBELUM mengirim, jadi restart atau dua
//    instance tidak mengirim ganda (konsekuensi: paling banyak sekali, tidak diulang bila layanan push gagal);
//  - dilewati bila sudah ada entri hari itu (hanya metadata occurred_on);
//  - respons 404/410 dari layanan push = langganan dihapus.

export type DueRow = { user_id: string; local_date: Date | string; endpoint: string; p256dh: string; auth: string };

export type SchedulerDeps = {
  listDue: (now: Date) => Promise<DueRow[]>;
  claim: (userId: string, localDate: string) => Promise<boolean>;
  markOk: (endpoint: string) => Promise<void>;
  dropDead: (endpoint: string) => Promise<void>;
  send: Sender;
  log?: (event: string, fields?: Record<string, string | number | boolean>) => void;
};

export type TickResult = { users: number; claimed: number; sent: number; removed: number; failed: number };

const dateOf = (d: Date | string) => (typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10));

export async function runTick(now: Date, deps: SchedulerDeps): Promise<TickResult> {
  const log = deps.log ?? (() => {});
  const res: TickResult = { users: 0, claimed: 0, sent: 0, removed: 0, failed: 0 };
  const rows = await deps.listDue(now);
  const byUser = new Map<string, { date: string; subs: PushSub[] }>();
  for (const r of rows) {
    const g = byUser.get(r.user_id) ?? { date: dateOf(r.local_date), subs: [] };
    g.subs.push({ endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth });
    byUser.set(r.user_id, g);
  }
  res.users = byUser.size;

  for (const [userId, g] of byUser) {
    if (!(await deps.claim(userId, g.date))) continue; // sudah terkirim hari ini (atau instance lain mengklaim)
    res.claimed++;
    for (const sub of g.subs) {
      try {
        const { status } = await deps.send(sub, REMINDER_PAYLOAD);
        if (status >= 200 && status < 300) {
          res.sent++;
          await deps.markOk(sub.endpoint);
        } else if (status === 404 || status === 410) {
          res.removed++;
          await deps.dropDead(sub.endpoint);
          log("push_subscription_removed", { status });
        } else {
          res.failed++;
          log("push_failed", { status });
        }
      } catch {
        res.failed++;
        log("push_failed", { status: -1 });
      }
    }
  }
  return res;
}

/** Dependensi produksi: fungsi SQL sempit lewat peran aplikasi. */
export function prismaDeps(send: Sender = getSender()): SchedulerDeps {
  const prisma = getPrisma();
  return {
    listDue: (now) => prisma.$queryRaw<DueRow[]>`SELECT * FROM reminders_due(${now})`,
    claim: async (userId, localDate) => {
      const r = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT reminder_mark_sent(${userId}::uuid, ${localDate}::date) AS ok`;
      return r[0]?.ok === true;
    },
    markOk: async (endpoint) => {
      await prisma.$queryRaw`SELECT push_subscription_ok(${endpoint})`;
    },
    dropDead: async (endpoint) => {
      await prisma.$queryRaw`SELECT push_subscription_delete(${endpoint})`;
    },
    send,
    log: (event, fields) => logEvent(event, fields),
  };
}
