// OpenRouter gateway: auth via Pi, usage/credits fetching, on-disk cache, and the footer block.
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fmtAge, fmtCost } from "../ui/format.ts";
import { row } from "../ui/panel.ts";
import { DOT, R, blue, dim, green, orange, red, white } from "../ui/theme.ts";

export const LABEL = "OpenRouter";

export interface OpenRouterUsage {
  totalUsd: number; // lifetime spend on this key
  dailyUsd?: number;
  monthlyUsd?: number;
  limitUsd: number | null; // key spending limit, if one is set
  limitReset: string | null; // "daily" | "weekly" | "monthly" | null
  isFreeTier?: boolean;
  creditsTotalUsd?: number; // account-wide purchased credits
  creditsUsedUsd?: number; // account-wide credits consumed
  updatedAt: number;
}

// Keep the cache alongside Pi's state, including installations that override
// the default with PI_CODING_AGENT_DIR.
const AGENT_DIR = process.env.PI_CODING_AGENT_DIR ?? join(homedir(), ".pi", "agent");
const USAGE_CACHE = join(AGENT_DIR, "pi-statusline", "usage.json");

export function readCachedUsage(): OpenRouterUsage | null {
  try {
    if (!existsSync(USAGE_CACHE)) return null;
    const value = JSON.parse(readFileSync(USAGE_CACHE, "utf8")) as OpenRouterUsage;
    if (Number.isFinite(value.totalUsd) && Number.isFinite(value.updatedAt)) return value;
  } catch {
    // Ignore a missing or malformed cache.
  }
  return null;
}

export function cacheUsage(usage: OpenRouterUsage): void {
  try {
    mkdirSync(dirname(USAGE_CACHE), { recursive: true });
    writeFileSync(USAGE_CACHE, JSON.stringify(usage), "utf8");
  } catch {
    // A cache is best-effort; the live value is still displayed.
  }
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

// Uses Pi's own provider auth (API key, headers, base URL) so it matches the requests Pi makes.
export async function fetchUsage(ctx: ExtensionContext): Promise<OpenRouterUsage | null> {
  let base: string;
  let headers: Record<string, string>;
  try {
    const resolved = await ctx.modelRegistry.getProviderAuth("openrouter");
    const apiKey = resolved?.auth.apiKey;
    if (!apiKey) return null;
    base = (resolved?.auth.baseUrl ?? "https://openrouter.ai/api/v1").replace(/\/+$/, "");
    headers = { ...resolved?.auth.headers, Authorization: `Bearer ${apiKey}` };
  } catch {
    return null;
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      // GET /key returns usage and limit info for the calling API key.
      const res = await fetch(`${base}/auth/key`, { headers, signal: controller.signal });
      if (!res.ok) return null;
      const { data } = (await res.json()) as {
        data?: {
          usage?: number;
          usage_daily?: number;
          usage_monthly?: number;
          limit?: number | null;
          limit_reset?: string | null;
          is_free_tier?: boolean;
        };
      };
      const totalUsd = num(data?.usage);
      if (totalUsd === undefined) return null;

      // GET /credits gives account-wide credit totals. Optional: failures leave them undefined.
      let creditsTotalUsd: number | undefined;
      let creditsUsedUsd: number | undefined;
      try {
        const credits = await fetch(`${base}/credits`, { headers, signal: controller.signal });
        if (credits.ok) {
          const body = (await credits.json()) as { data?: { total_credits?: number; total_usage?: number } };
          creditsTotalUsd = num(body.data?.total_credits);
          creditsUsedUsd = num(body.data?.total_usage);
        }
      } catch {
        // ignore; the key-level usage is still shown
      }

      return {
        creditsTotalUsd,
        creditsUsedUsd,
        totalUsd,
        dailyUsd: num(data?.usage_daily),
        monthlyUsd: num(data?.usage_monthly),
        limitUsd: num(data?.limit) ?? null,
        limitReset: data?.limit_reset ?? null,
        isFreeTier: data?.is_free_tier,
        updatedAt: Date.now(),
      };
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    return null;
  }
}

// Every stat OpenRouter reports, including ones hidden from the footer. Used by the stats panel.
export function usageRows(u: OpenRouterUsage | null): string[] {
  if (!u) return [`${dim}No usage data yet.${R}`];
  const rows: string[] = [row("Total spent", fmtCost(u.totalUsd))];
  if (u.dailyUsd !== undefined) rows.push(row("Today", fmtCost(u.dailyUsd)));
  if (u.monthlyUsd !== undefined) rows.push(row("This month", fmtCost(u.monthlyUsd)));

  if (u.limitUsd !== null && u.limitUsd > 0) {
    const pct = (u.totalUsd / u.limitUsd) * 100;
    const color = pct >= 90 ? red : orange;
    const period = u.limitReset ? ` (${u.limitReset} reset)` : "";
    rows.push(row("Key limit", `${fmtCost(u.totalUsd)} / ${fmtCost(u.limitUsd)} ${color}${pct.toFixed(1)}%${R}${dim}${period}`));
  } else {
    rows.push(row("Key limit", "none"));
  }

  if (u.creditsTotalUsd !== undefined && u.creditsUsedUsd !== undefined) {
    const left = Math.max(0, u.creditsTotalUsd - u.creditsUsedUsd);
    const color = left < 1 ? red : green;
    rows.push(row("Credits left", `${color}${fmtCost(left)}${R}${white} of ${fmtCost(u.creditsTotalUsd)}`));
  }

  if (u.isFreeTier !== undefined) rows.push(row("Free tier", u.isFreeTier ? "yes" : "no"));
  rows.push(row("Updated", fmtAge(u.updatedAt)));
  return rows;
}

// Compact OpenRouter budget block for the top footer line.
export function usageBlock(u: OpenRouterUsage): string {
  let s = `${blue}${LABEL}${R}`;
  // Monthly-reset limits are hidden here; the stats panel still lists them.
  if (u.limitUsd !== null && u.limitUsd > 0 && u.limitReset !== "monthly") {
    const pct = (u.totalUsd / u.limitUsd) * 100;
    const color = pct >= 90 ? red : orange;
    const period = u.limitReset ? ` ${u.limitReset}` : "";
    s += `${DOT}${dim}limit${period} ${R}${color}${pct.toFixed(1)}%${R} ${dim}(${white}${fmtCost(u.totalUsd)}${dim}/${white}${fmtCost(u.limitUsd)}${dim})${R}`;
  }
  if (u.creditsTotalUsd !== undefined && u.creditsUsedUsd !== undefined) {
    const left = Math.max(0, u.creditsTotalUsd - u.creditsUsedUsd);
    const color = left < 1 ? red : green;
    s += `${DOT}${dim}credits ${R}${color}${fmtCost(left)}${R}${dim} left${R}`;
  }
  if (u.dailyUsd !== undefined) s += `${DOT}${dim}today ${R}${white}${fmtCost(u.dailyUsd)}${R}`;
  if (u.monthlyUsd !== undefined) s += `${DOT}${dim}month ${R}${white}${fmtCost(u.monthlyUsd)}${R}`;
  s += `${DOT}${dim}updated ${fmtAge(u.updatedAt)}${R}`;
  return s;
}
