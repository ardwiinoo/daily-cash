import { readAnswer, type Receipt } from "@/lib/domain/receipt";
import { ModelCheck } from "./models";
import { chatReader, type Facts, type Image, type Reasoning, type ReceiptReader, type Reply } from "./reader";
import { Rests } from "./rest";
import { scanSettings, type Link, type ScanSettings } from "./settings";

/** With less time than this left, another attempt cannot succeed. */
const LEAST_MS = 3_000;
const MAX_ATTEMPTS = 4;
/** Photos held in memory at the same time. */
const SLOTS = 4;

export type Outcome = { kind: "read"; value: Receipt } | { kind: "unreadable" } | { kind: "failed" } | { kind: "cancelled" };
export type Log = (line: string) => void;

/** One finished attempt. `answer` is there when the model sent any text. */
export type Attempt = { result: string; answer: ReturnType<typeof readAnswer> | null; reply: Reply; ms: number };

/** One line per request. Provider and model come from our own settings; nothing from the photo, the answer, or the user. */
const attemptLine = (l: Link, result: string, f: Facts | undefined, ms: number) =>
  JSON.stringify({ ev: "scan.try", provider: l.provider, model: l.model, result, http: f?.http, code: f?.code, finish: f?.finish, empty: f?.empty, ms: Math.round(ms) });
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
  /** How many reasoning settings each model has refused. */
  private refused = new Map<string, number>();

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

  /** What to say about reasoning, in the order to try it. OpenCode documents no field for it, so nothing is sent there. */
  private reasoning(l: Link): Reasoning[] {
    const { effort } = this.settings;
    if (l.provider !== "kenari" || effort === null) return [null];
    if (effort !== "none") return [effort, null];
    return [this.models.hasToggle(l) ? "switch-off" : "none", "low", null];
  }

  /** Asks one model. A refused reasoning setting is dropped and the model asked again, all within `limit`. */
  async attempt(link: Link, image: Image, today: string, limit = this.settings.tryMs, cancel?: AbortSignal): Promise<Attempt> {
    const stop = new AbortController();
    const onStop = () => stop.abort();
    const timer = setTimeout(onStop, limit);
    cancel?.addEventListener("abort", onStop);
    const id = `${link.provider}=${link.model}`;
    const steps = this.reasoning(link);
    const start = this.now();
    try {
      for (;;) {
        const step = Math.min(this.refused.get(id) ?? 0, steps.length - 1);
        const t0 = this.now();
        this.rests.called(link);
        const reply = await this.reader({ endpoint: this.settings.endpoints[link.provider]!, model: link.model, image, reasoning: steps[step], signal: stop.signal });
        const answer = reply.ok ? readAnswer(reply.text, today) : null;
        const result = cancel?.aborted ? "cancelled" : reply.ok ? answer!.kind : reply.why;
        this.log(attemptLine(link, result, reply.facts, this.now() - t0));
        const refused = !reply.ok && reply.why === "param";
        if (refused) this.refused.set(id, step + 1);
        if (!refused || step === steps.length - 1 || stop.signal.aborted || this.rests.freeWait(link) > 0) return { result, answer, reply, ms: this.now() - start };
      }
    } finally {
      clearTimeout(timer);
      cancel?.removeEventListener("abort", onStop);
    }
  }

  /** Asks the models in order until one gives an answer in the agreed form. */
  async read(image: Image, today: string, cancel?: AbortSignal): Promise<Outcome> {
    const { tryMs, budgetMs, chain } = this.settings;
    const end = this.now() + budgetMs;
    let attempts = 0;
    for (const link of chain) {
      if (cancel?.aborted) return { kind: "cancelled" };
      const left = end - this.now();
      if (attempts >= MAX_ATTEMPTS || left < LEAST_MS) break;
      if (!this.ready(link)) continue;
      attempts++;
      const { answer, reply } = await this.attempt(link, image, today, Math.min(tryMs, left), cancel);
      if (cancel?.aborted) return { kind: "cancelled" };
      if (answer && answer.kind !== "garbled") return answer;
      if (!reply.ok) {
        // A model that was cut short by the end of the scan did not get its full time, so it does not rest.
        if (reply.why !== "timeout" || left >= tryMs) this.rests.failed(link, reply.why, reply.retryAfter);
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
