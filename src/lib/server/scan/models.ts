import type { Link, Provider, ScanSettings } from "./settings";

const LIST_MS = 10_000;
const AGAIN_MS = 10 * 60_000;

type Listed = { images: boolean | undefined; toggle: boolean };

/** True, false, or undefined when the list does not say. */
function acceptsImages(m: Record<string, unknown>): boolean | undefined {
  const input = (m.modalities as { input?: unknown } | undefined)?.input;
  return Array.isArray(input) ? input.some((x) => x === "image" || (typeof x === "string" && x.startsWith("image/"))) : undefined;
}

/** Compares the chain with each provider's public model list. A list that cannot be read never stops anything. */
export class ModelCheck {
  private lists = new Map<Provider, Map<string, Listed>>();
  private tried = new Map<Provider, number>();
  constructor(private settings: ScanSettings, private http: typeof fetch, private now: () => number, private warn: (why: string, link?: Link) => void) {}

  async refresh(): Promise<void> {
    await Promise.all(
      (Object.keys(this.settings.endpoints) as Provider[]).map(async (p) => {
        if (this.lists.has(p) || this.now() - (this.tried.get(p) ?? -Infinity) < AGAIN_MS) return;
        this.tried.set(p, this.now());
        try {
          const res = await this.http(this.settings.endpoints[p]!.models, { redirect: "error", signal: AbortSignal.timeout(LIST_MS), headers: { accept: "application/json", "user-agent": "receipt-reader" } });
          const body = (await res.json()) as { data?: unknown };
          if (!res.ok || !Array.isArray(body.data)) throw new Error("no list");
          this.lists.set(p, new Map(body.data.map((m: Record<string, unknown>) => [String(m.id), { images: acceptsImages(m), toggle: m.reasoning_toggle === true }])));
        } catch {
          return this.warn(`${p}_list_unavailable`);
        }
        for (const l of this.settings.chain) if (l.provider === p && !this.usable(l)) this.warn(this.lists.get(p)!.has(l.model) ? "model_without_images" : "model_not_listed", l);
      }),
    );
  }

  usable(l: Link): boolean {
    const list = this.lists.get(l.provider);
    return !list || (list.has(l.model) && list.get(l.model)!.images !== false);
  }

  /** The provider lists an on/off switch for reasoning. */
  hasToggle(l: Link): boolean {
    return this.lists.get(l.provider)?.get(l.model)?.toggle === true;
  }
}
