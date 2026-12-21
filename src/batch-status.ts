// Status for models routed through the openrouter-batch extension (batch API, not chat):
// detection, the footer's "waiting" timer, and the tag/label fragments shown in the footer and turn line.
import { fmtDuration } from "./ui/format.ts";
import { DOT, R, cyan, orange } from "./ui/theme.ts";

export function isBatchModel(provider?: string, id?: string): boolean {
  return id?.endsWith(":batch") || false;
}

// Tag shown next to the model name in the footer and on batch turn lines.
export const BATCH_TAG = `${cyan}batch${R}`;

// Footer fragment while a batch turn is pending, e.g. " · waiting 4m 12s". Empty when not waiting.
export function waitingPart(elapsedMs: number | undefined): string {
  return elapsedMs === undefined ? "" : `${DOT}${orange}waiting ${fmtDuration(elapsedMs)}${R}`;
}

// Tracks how long a batch turn has been pending. While running, it calls `redraw`
// every second so the footer's waiting timer keeps moving.
export class BatchWaitTimer {
  private since: number | undefined;
  private ticker: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly redraw: () => void,
    private readonly intervalMs = 1000,
  ) {}

  start(now = Date.now()): void {
    this.since = now;
    clearInterval(this.ticker);
    this.ticker = setInterval(this.redraw, this.intervalMs);
  }

  stop(): void {
    this.since = undefined;
    clearInterval(this.ticker);
    this.ticker = undefined;
  }

  // Milliseconds since start(), or undefined when no batch turn is pending.
  elapsed(now = Date.now()): number | undefined {
    return this.since === undefined ? undefined : now - this.since;
  }
}
