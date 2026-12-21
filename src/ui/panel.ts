// Generic floating info panel. Feature modules supply the title and rows.
import type { Component } from "@earendil-works/pi-tui";
import { truncateToWidth } from "@earendil-works/pi-tui";
import { R, blue, dim, visibleWidth, white } from "./theme.ts";

export interface KeyMatcher {
  matches(data: string, action: string): boolean;
}

const LABEL_WIDTH = 18;

// Overlays must be given this width: Pi pads overlays to 80 columns by default,
// and that padding paints over the editor's top rule.
export const PANEL_WIDTH = 60;

// One "label  value" line inside a panel.
export function row(label: string, value: string): string {
  return `${dim}${label.padEnd(LABEL_WIDTH)}${R}${white}${value}${R}`;
}

function pad(text: string, width: number): string {
  return text + " ".repeat(Math.max(0, width - visibleWidth(text)));
}

export class InfoPanel implements Component {
  constructor(
    private readonly title: string,
    private readonly getRows: () => string[],
    private readonly keybindings: KeyMatcher,
    private readonly onClose: () => void,
  ) {}

  handleInput(data: string): void {
    if (this.keybindings.matches(data, "tui.select.cancel") || this.keybindings.matches(data, "tui.select.confirm")) {
      this.onClose();
    }
  }

  invalidate(): void {}

  render(width: number): string[] {
    // The panel always fills the width it is given, so the box edges line up.
    const inner = Math.max(20, width - 4);
    // Every line is exactly inner + 4 columns: "│ " + content + " │".
    const edge = (line: string) => `${dim}│${R} ${pad(truncateToWidth(line, inner), inner)} ${dim}│${R}`;
    const title = `${blue}${this.title}${R}`;
    // Top edge: "╭─ " + title + " " + fill + "╮" must also be inner + 4 columns.
    const fill = Math.max(0, inner - visibleWidth(title) - 1);
    return [
      `${dim}╭─${R} ${title} ${dim}${"─".repeat(fill)}╮${R}`,
      ...this.getRows().map(edge),
      `${dim}├${"─".repeat(inner + 2)}┤${R}`,
      edge(`${dim}esc to close${R}`),
      `${dim}╰${"─".repeat(inner + 2)}╯${R}`,
    ];
  }
}
