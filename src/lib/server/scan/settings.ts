/** Where scans go. Everything comes from the environment; no model id is written in the code. */
export type Provider = "opencode" | "kenari";
export type Link = { provider: Provider; model: string };
export type Endpoint = { chat: string; models: string; key: string };

/** kenari's levels. "none" asks for no reasoning; null means that nothing about it is sent. */
const EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];

export type ScanSettings = { cap: number; userCap: number; effort: string | null; tryMs: number; budgetMs: number; chain: Link[]; endpoints: Partial<Record<Provider, Endpoint>> };

type Env = Record<string, string | undefined>;

const PROVIDERS: Record<Provider, { url: string; key: string; base: string; models: (base: string) => string }> = {
  // OpenCode's list lives next to its per-protocol addresses: /inference/v1/models and /inference/openai/v1.
  opencode: { url: "OPENCODE_BASE_URL", key: "OPENCODE_API_KEY", base: "https://opencode.ai/inference/openai/v1", models: (b) => `${b.replace(/\/openai\/v1$/, "/v1")}/models` },
  kenari: { url: "KENARI_BASE_URL", key: "KENARI_API_KEY", base: "https://kenari.id/v1", models: (b) => `${b}/models` },
};

/** "provider=model" items in order. Bad items are reported by position only: what is in them may be a misplaced secret. */
export function parseChain(text: string): { chain: Link[]; bad: number[] } {
  const chain: Link[] = [];
  const bad: number[] = [];
  text.split(/[\s,]+/).filter(Boolean).forEach((item, i) => {
    const at = item.indexOf("=");
    const provider = item.slice(0, Math.max(0, at)).toLowerCase();
    const model = item.slice(at + 1);
    if (at < 1 || !model || !Object.hasOwn(PROVIDERS, provider)) bad.push(i + 1);
    else chain.push({ provider: provider as Provider, model });
  });
  return { chain, bad };
}

function readNumber(env: Env, name: string, fallback: number, warn: (why: string) => void, min = 0, max = 999_999): number {
  const v = env[name]?.trim();
  if (!v) return fallback;
  if (/^\d{1,6}$/.test(v) && Number(v) >= min && Number(v) <= max) return Number(v);
  warn(`${name.toLowerCase()}_invalid`);
  return fallback;
}

/** Not set means "none"; set but empty means that nothing is sent. */
function readEffort(env: Env, warn: (why: string) => void): string | null {
  const v = env.SCAN_REASONING_EFFORT?.trim().toLowerCase();
  if (v === "") return null;
  if (v === undefined || EFFORTS.includes(v)) return v ?? "none";
  warn("scan_reasoning_effort_invalid");
  return "none";
}

const usableUrl = (raw: string, env: Env) => {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || (u.protocol === "http:" && env.KAS_E2E === "1");
  } catch {
    return false;
  }
};

/** Null means the feature is off: not switched on, or nothing in the chain can be used. */
export function scanSettings(env: Env = process.env, warn: (why: string) => void = () => undefined): ScanSettings | null {
  if (env.SCAN_ENABLED?.trim() !== "1") return null;
  const { chain, bad } = parseChain(env.SCAN_CHAIN ?? "");
  for (const n of bad) warn(`chain_item_${n}_invalid`);
  const endpoints: ScanSettings["endpoints"] = {};
  for (const p of new Set(chain.map((l) => l.provider))) {
    const conf = PROVIDERS[p];
    const key = env[conf.key]?.trim();
    const base = (env[conf.url]?.trim() || conf.base).replace(/\/+$/, "");
    if (!key) warn(`${conf.key.toLowerCase()}_missing`);
    else if (!usableUrl(base, env)) warn(`${conf.url.toLowerCase()}_invalid`);
    else endpoints[p] = { key, chat: `${base}/chat/completions`, models: conf.models(base) };
  }
  const usable = chain.filter((l) => endpoints[l.provider]);
  if (usable.length === 0) {
    warn("chain_empty");
    return null;
  }
  return {
    cap: readNumber(env, "SCAN_DAILY_CAP", 25, warn),
    userCap: readNumber(env, "SCAN_USER_DAILY_CAP", 3, warn),
    effort: readEffort(env, warn),
    tryMs: readNumber(env, "SCAN_TRY_TIMEOUT_MS", 20_000, warn, 3_000, 45_000),
    budgetMs: readNumber(env, "SCAN_BUDGET_MS", 35_000, warn, 5_000, 50_000), // the phone gives up after 60 s
    chain: usable,
    endpoints,
  };
}

export const scanEnabled = (env: Env = process.env) => scanSettings(env) !== null;
