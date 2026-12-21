// — 256-color ANSI palette (256-color, works on most terminals) —
export const R = "\x1b[0m";
export const orange = "\x1b[38;5;214m";
export const blue = "\x1b[38;5;45m";
export const green = "\x1b[38;5;82m";
export const white = "\x1b[38;5;255m";
export const dim = "\x1b[38;5;242m";
export const cyan = "\x1b[38;5;36m";
export const red = "\x1b[38;5;203m";
export const DOT = `${dim} · ${R}`;

export function stripAnsi(text: string): string {
  return text.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "");
}

export function visibleWidth(text: string): number {
  return stripAnsi(text).length;
}

// Right-aligned line, used for per-turn lines under a response.
export function rightAligned(text: string) {
  return {
    render(width: number): string[] {
      return [" ".repeat(Math.max(0, width - visibleWidth(text))) + text];
    },
    invalidate() {},
  };
}
