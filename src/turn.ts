// Per-turn line rendered below each assistant response: status, batch tag, time, usage.
import type { AssistantMessage } from "@earendil-works/pi-ai";
import { BATCH_TAG } from "./batch-status.ts";
import { fmtCost, fmtDuration, fmtK } from "./ui/format.ts";
import { DOT, R, dim, green, orange, red, white } from "./ui/theme.ts";

export const TURN_ENTRY = "pi-statusline-turn-cache";
// Entries saved before the rename; still rendered so old sessions keep their lines.
export const LEGACY_TURN_ENTRY = "openrouter-turn-cache";

export type TurnSnapshot = Pick<AssistantMessage, "usage" | "stopReason" | "errorMessage"> & {
  durationMs?: number;
  batch?: boolean;
};

// A warning when a turn stopped abnormally (error, aborted, or length limit).
function abnormalPart(m: TurnSnapshot): string | undefined {
  const stop = m.stopReason;
  if (stop !== "error" && stop !== "aborted" && stop !== "length") return undefined;
  const label = stop === "error" && m.errorMessage ? `error: ${m.errorMessage.replace(/\s+/g, " ").slice(0, 60)}` : stop;
  return `${stop === "error" ? red : orange}${label}${R}`;
}

// Token breakdown, HIT/MISS, and cost of one turn.
function usageParts(u: AssistantMessage["usage"]): string[] {
  const turn = u.cacheRead > 0 ? `${green}HIT${R}` : `${red}MISS${R}`;
  const field = (name: string, value: string) => `${dim}${name} ${R}${white}${value}${R}`;
  const fields: [string, number][] = [
    ["input", u.input],
    ["cacheRead", u.cacheRead],
    ["cacheWrite", u.cacheWrite],
    ["output", u.output],
  ];
  return [
    ...fields.filter(([, n]) => n > 0).map(([name, n]) => field(name, fmtK(n))),
    turn,
    `${orange}${fmtCost(u.cost.total)}${R}`,
  ];
}

// Line shown below a turn's response: batch tag, status, elapsed time, then usage.
export function turnText(m: TurnSnapshot): string {
  const parts: string[] = [];
  if (m.batch) parts.push(BATCH_TAG);
  const warning = abnormalPart(m);
  if (warning) parts.push(warning);
  else if (m.stopReason === "stop") parts.push(`${green}done${R}`);
  else if (m.stopReason === "toolUse") parts.push(`${dim}tool call${R}`);
  if (m.durationMs !== undefined) parts.push(`${dim}took ${R}${white}${fmtDuration(m.durationMs)}${R}`);
  if (m.usage.input + m.usage.cacheRead + m.usage.cacheWrite + m.usage.output > 0) parts.push(...usageParts(m.usage));
  return parts.join(DOT);
}
