// OpenRouter statusline: footer with model/context/cost, OpenRouter budget, and cwd/git info.
// Clicking the model name or the OpenRouter label opens a floating stats panel.
import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { truncateToWidth } from "@earendil-works/pi-tui";
import { fmtCost, fmtK, shortCwd } from "./ui/format.ts";
import { type GitInfo, emptyGitInfo, readGit } from "./git.ts";
import { InfoPanel, PANEL_WIDTH } from "./ui/panel.ts";
import { watchPresses } from "./ui/outside-click.ts";
import { modelRows } from "./model-stats.ts";
import * as openrouter from "./providers/openrouter.ts";
import type { OpenRouterUsage } from "./providers/openrouter.ts";
import { DOT, R, blue, cyan, dim, green, orange, red, rightAligned, visibleWidth, white } from "./ui/theme.ts";
import { LEGACY_TURN_ENTRY, TURN_ENTRY, type TurnSnapshot, turnText } from "./turn.ts";
import { BATCH_TAG, BatchWaitTimer, isBatchModel, waitingPart } from "./batch-status.ts";

// A clickable region on the first footer line, in screen columns.
interface ClickTarget {
  col: number;
  width: number;
  open: () => void;
}

export default function (pi: ExtensionAPI) {
  let git: GitInfo = emptyGitInfo();
  let orUsage: OpenRouterUsage | null = openrouter.readCachedUsage();
  let refreshOpenRouter: (() => void) | undefined;
  let enabled = true;
  let panelOpen = false;
  // Timing for the per-turn line.
  let turnStart: number | undefined;
  // Live "waiting" timer while a batch model runs; redraws the footer each second.
  let footerTui: { requestRender(): void } | undefined;
  const batchWait = new BatchWaitTimer(() => footerTui?.requestRender());

  const refreshGit = (cwd: string) => {
    git = readGit(cwd);
  };

  // One floating panel at a time. Esc closes it.
  const openPanel = (
    ctx: ExtensionContext,
    title: string,
    getRows: () => string[],
    side: "left" | "right",
  ) => {
    if (panelOpen) return;
    panelOpen = true;
    let handle: { getBounds(): { row: number; col: number; width: number; height: number } | undefined } | undefined;
    let unwatch: (() => void) | undefined;
    void ctx.ui
      .custom<void>(
        (tui, _theme, keybindings, done) => {
          const close = () => done(undefined);
          // A left press outside the panel closes it. Presses inside go to the panel as usual.
          unwatch = watchPresses(tui, (x, y) => {
            const b = handle?.getBounds();
            if (!b) return;
            const inside = x >= b.col && x < b.col + b.width && y >= b.row && y < b.row + b.height;
            if (!inside) close();
          });
          return new InfoPanel(title, getRows, keybindings, close);
        },
        {
          overlay: true,
          overlayOptions: {
            width: PANEL_WIDTH,
            anchor: side === "left" ? "bottom-left" : "bottom-right",
            margin: side === "left" ? { bottom: 3, left: 1 } : { bottom: 3, right: 1 },
          },
          onHandle: (h) => {
            handle = h;
          },
        },
      )
      .finally(() => {
        panelOpen = false;
        unwatch?.();
      });
  };

  const install = (ctx: ExtensionContext) => {
    refreshGit(ctx.cwd);
    ctx.ui.setFooter((tui, _theme, footerData) => {
      footerTui = tui;
      let usageRequest: Promise<void> | undefined;
      let lastRefresh = 0;
      // Set on each render: where the model name and OpenRouter label sit on line 1.
      let clickTargets: ClickTarget[] = [];

      refreshOpenRouter = () => {
        // Throttle the key endpoint to at most once per minute.
        if (Date.now() - lastRefresh < 60_000 || usageRequest) return;
        lastRefresh = Date.now();
        usageRequest = openrouter.fetchUsage(ctx).then((usage) => {
          // Keep the last successful value visible through transient errors.
          if (usage) {
            orUsage = usage;
            openrouter.cacheUsage(usage);
          }
          tui.requestRender();
        }).finally(() => { usageRequest = undefined; });
      };
      refreshOpenRouter();
      const unsub = footerData.onBranchChange(() => {
        refreshGit(ctx.cwd);
        tui.requestRender();
      });
      return {
        dispose: unsub,
        invalidate() {},
        render(width: number): string[] {
          // — cumulative session cost (sum of assistant usage) —
          let cost = 0;
          for (const e of ctx.sessionManager.getBranch()) {
            if (e.type === "message" && e.message.role === "assistant") {
              cost += (e.message as AssistantMessage).usage.cost.total;
            }
          }

          clickTargets = [];

          // — Line 1: model · context · cost … OpenRouter budget (right-aligned) —
          let line1 = " ";
          const model = ctx.model;
          if (model) {
            const name = model.name || model.id;
            line1 += `${blue}${name}${R}`;
            clickTargets.push({
              col: 1,
              width: visibleWidth(name),
              open: () => openPanel(ctx, "Model", () => modelRows(ctx), "left"),
            });
            const level = ctx.thinkingLevel;
            if (level && level !== "off") line1 += `${dim} (${level})${R}`;
            if (isBatchModel(model.provider, model.id)) line1 += `${DOT}${BATCH_TAG}`;
            line1 += waitingPart(batchWait.elapsed());
          }

          const usage = ctx.getContextUsage();
          if (usage && usage.percent != null && usage.percent > 0) {
            const pct = Math.round(usage.percent);
            const used = fmtK(usage.tokens ?? 0);
            const size = fmtK(usage.contextWindow);
            line1 += `${DOT}${dim}ctx ${orange}${pct}%${R} ${dim}(${white}${used}${dim}/${white}${size}${dim})${R}`;
          }

          if (cost > 0) {
            line1 += `${DOT}${dim}cost: ${R}${orange}${fmtCost(cost)}${R}`;
          }

          if (orUsage) {
            const block = openrouter.usageBlock(orUsage);
            const gap = width - visibleWidth(line1) - visibleWidth(block);
            const blockCol = gap > 0 ? width - visibleWidth(block) : visibleWidth(line1) + visibleWidth(DOT);
            clickTargets.push({
              col: blockCol,
              width: openrouter.LABEL.length,
              open: () => openPanel(ctx, "OpenRouter usage", () => openrouter.usageRows(orUsage), "right"),
            });
            line1 = gap > 0 ? line1 + " ".repeat(gap) + block : `${line1}${DOT}${block}`;
          }

          // — Line 2: cwd · branch · working tree —
          let line2 = `${cyan}${shortCwd(ctx.cwd)}${R}`;
          const branch = footerData.getGitBranch() ?? git.branch;
          if (branch) {
            line2 += `${DOT}${orange}∠ ${branch}${R}`;
            if (git.staged > 0) line2 += ` ${green}+${git.staged}${R}`;
            if (git.modified > 0) line2 += ` ${orange}~${git.modified}${R}`;
            if (git.untracked > 0) line2 += ` ${red}?${git.untracked}${R}`;
          }

          return [truncateToWidth(line1, width), truncateToWidth(line2, width)];
        },
        handleMouse(event) {
          if (event.type !== "click" || event.y !== 0) return undefined;
          const target = clickTargets.find((t) => event.x >= t.col && event.x < t.col + t.width);
          if (!target) return undefined;
          target.open();
          return { handled: true, render: true };
        },
      };
    });
  };

  pi.on("session_start", async (_event, ctx) => {
    if (enabled) install(ctx);
  });

  // Keep working-tree counts fresh around each turn, and time each turn.
  pi.on("turn_start", async (_event, ctx) => {
    refreshGit(ctx.cwd);
    turnStart = Date.now();
    // Batch turns wait for minutes; the wait timer keeps the footer countdown moving.
    if (isBatchModel(ctx.model?.provider, ctx.model?.id)) batchWait.start(turnStart);
  });
  pi.on("turn_end", async (event, ctx) => {
    refreshGit(ctx.cwd);
    refreshOpenRouter?.();
    batchWait.stop();
    const m = event.message;
    if (!enabled || m.role !== "assistant") return;
    const snapshot: TurnSnapshot = {
      usage: m.usage,
      stopReason: m.stopReason,
      errorMessage: m.errorMessage,
      durationMs: turnStart !== undefined ? Date.now() - turnStart : undefined,
      batch: isBatchModel(m.provider, m.model),
    };
    if (turnText(snapshot)) pi.appendEntry<TurnSnapshot>(TURN_ENTRY, snapshot);
  });

  // Render the per-turn line under the turn's response. Custom entries stay out of model context.
  for (const name of [TURN_ENTRY, LEGACY_TURN_ENTRY]) {
    pi.registerEntryRenderer<TurnSnapshot>(name, (entry) => {
      const text = entry.data ? turnText(entry.data) : "";
      return text ? rightAligned(text) : undefined;
    });
  }

  pi.registerCommand("pi-statusline", {
    description: "Toggle the OpenRouter statusline footer",
    handler: async (_args, ctx) => {
      enabled = !enabled;
      if (enabled) {
        install(ctx);
        ctx.ui.notify("OpenRouter statusline enabled", "info");
      } else {
        ctx.ui.setFooter(undefined);
        ctx.ui.notify("Default footer restored", "info");
      }
    },
  });
}
