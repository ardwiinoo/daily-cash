import { readAnswer, type Receipt } from "@/lib/domain/receipt";
import { ModelCheck } from "./models";
import { chatReader, type Image, type ReceiptReader } from "./reader";
import { Rests } from "./rest";
import { scanSettings, type Link, type ScanSettings } from "./settings";

const ATTEMPT_MS = 20_000;
const TOTAL_MS = 35_000;
/** With less time than this left, another attempt cannot succeed. */
const LEAST_MS = 3_000;
const MAX_ATTEMPTS = 4;
/** Photos held in memory at the same time. */
const SLOTS = 4;

export type Outcome = { kind: "read"; value: Receipt } | { kind: "unreadable" } | { kind: "failed" } | { kind: "cancelled" };
export type Log = (line: string) => void;

/** One line per attempt. Provider and model come from our own settings; nothing from the photo, the answer, or the user. */
const attemptLine = (l: Link, result: string, ms: number) => JSON.stringify({ ev: "scan.try", provider: l.provider, model: l.model, result, ms: Math.round(ms) });
const warnLine = (why: string, l?: Link) => JSON.stringify({ ev: "scan.warn", why, ...(l ? { provider: l.provider, model: l.model } : {}) });

type Parts = { http?: typeof fetch; now?: () => number; log?: Log; reader?: ReceiptReader };

/** Everything a scan needs besides the user: the chain, which models rest, and the free places. */
export class Scanner {
  readonly rests: Rests;
  readonly models: ModelCheck;
  private reader: ReceiptReader;
  private now: () => number;
  private log: Log;
  private busy = 0;

  constructor(readonly settings: ScanSettings, o: Parts = {}) {
    this.now = o.now ?? Date.now;
    this.log = o.log ?? console.log;
    const http = o.http ?? fetch;
    this.reader = o.reader ?? chatReader(http, this.now);
    this.rests = new Rests(this.now);
    this.models = new ModelCheck(settings, http, this.now, (why, l) => this.log(warnLine(why, l)));
  }

  private ready = (l: Link) => this.models.usable(l) && this.rests.ready(l);

  /** Whether a scan would have any model to ask. */
  available(): boolean {
    return this.settings.chain.some(this.ready);
  }

  /** Runs `work` in one of the places, or answers null when all are taken. */
  async inSlot<T>(work: () => Promise<T>): Promise<T | null> {
    if (this.busy >= SLOTS) return null;
    this.busy++;
    try {
      return await work();
    } finally {
      this.busy--;
    }
  }

  /** Asks the models in order until one gives an answer in the agreed form. */
  async read(image: Image, today: string, cancel?: AbortSignal): Promise<Outcome> {
    const end = this.now() + TOTAL_MS;
    let attempts = 0;
    for (const link of this.settings.chain) {
      if (cancel?.aborted) return { kind: "cancelled" };
      const left = end - this.now();
      if (attempts >= MAX_ATTEMPTS || left < LEAST_MS) break;
      if (!this.ready(link)) continue;
      attempts++;
      this.rests.called(link);
      const t0 = this.now();
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), Math.min(ATTEMPT_MS, left));
      const onCancel = () => stop.abort();
      cancel?.addEventListener("abort", onCancel);
      const reply = await this.reader({ endpoint: this.settings.endpoints[link.provider]!, model: link.model, image, signal: stop.signal });
      clearTimeout(timer);
      cancel?.removeEventListener("abort", onCancel);
      const answer = reply.ok ? readAnswer(reply.text, today) : null;
      const result = cancel?.aborted ? "cancelled" : reply.ok ? answer!.kind : reply.why;
      this.log(attemptLine(link, result, this.now() - t0));
      if (cancel?.aborted) return { kind: "cancelled" };
      if (answer && answer.kind !== "garbled") return answer;
      if (!reply.ok) {
        this.rests.failed(link, reply.why, reply.retryAfter);
        if (reply.why === "ours") break;
      }
    }
    return { kind: "failed" };
  }
}

/** One per process. Next bundles the start hook and the routes apart, so it is kept on globalThis and not in a module. */
const HOLDER = Symbol.for("kas.scanner");
type Holder = { [HOLDER]?: { scanner: Scanner | null } };

export function sharedScanner(): Scanner | null {
  const g = globalThis as Holder;
  if (!g[HOLDER]) {
    const settings = scanSettings(process.env, (why) => console.log(warnLine(why)));
    g[HOLDER] = { scanner: settings ? new Scanner(settings) : null };
  }
  return g[HOLDER].scanner;
}
