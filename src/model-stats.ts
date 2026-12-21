// Rows for the model panel: model metadata, pricing, and this session's usage for the model.
import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { fmtCost, fmtK } from "./ui/format.ts";
import { row } from "./ui/panel.ts";
import { R, dim } from "./ui/theme.ts";

export function modelRows(ctx: ExtensionContext): string[] {
  const m = ctx.model;
  if (!m) return [`${dim}No model selected.${R}`];

  // Session totals for the active model, from assistant turns in the current branch.
  let turns = 0;
  let input = 0;
  let output = 0;
  let cacheRead = 0;
  let cacheWrite = 0;
  let cost = 0;
  for (const e of ctx.sessionManager.getBranch()) {
    if (e.type !== "message" || e.message.role !== "assistant") continue;
    const a = e.message as AssistantMessage;
    if (a.model !== m.id) continue;
    turns++;
    input += a.usage.input;
    output += a.usage.output;
    cacheRead += a.usage.cacheRead;
    cacheWrite += a.usage.cacheWrite;
    cost += a.usage.cost.total;
  }

  const perMillion = (rate: number) => `$${rate.toFixed(2)} / 1M tok`;
  const rows = [
    row("Provider", m.provider),
    row("Model ID", m.id),
    row("API", m.api),
    row("Reasoning", m.reasoning ? "yes" : "no"),
    row("Input types", m.input.join(", ")),
    row("Context window", fmtK(m.contextWindow)),
    row("Max output", fmtK(m.maxTokens)),
    row("Input price", perMillion(m.cost.input)),
    row("Output price", perMillion(m.cost.output)),
    row("Cache-read price", perMillion(m.cost.cacheRead)),
  ];

  if (turns === 0) {
    rows.push(row("This session", "no turns yet"));
    return rows;
  }
  const promptTokens = input + cacheRead + cacheWrite;
  const hitRate = promptTokens > 0 ? `${((cacheRead / promptTokens) * 100).toFixed(1)}%` : "n/a";
  rows.push(
    row("Session turns", String(turns)),
    row("Session tokens in", fmtK(promptTokens)),
    row("Session tokens out", fmtK(output)),
    row("Cache hit rate", hitRate),
    row("Session cost", fmtCost(cost)),
  );
  return rows;
}
