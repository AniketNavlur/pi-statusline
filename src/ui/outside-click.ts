// Click-away detection for floating panels.
//
// Pi's TUI consumes mouse input in its own input handler, and overlays only receive clicks inside
// their rectangle, so extensions never see a click outside a panel. This module wraps the TUI's
// `handleTerminalInput` on the live instance to observe left-button presses first.
//
// This relies on a private Pi method. If it is missing, watching is skipped without an error and
// Esc still closes the panel.

type Press = (x: number, y: number) => void; // zero-based screen coordinates

interface InputTui {
  handleTerminalInput?: (data: string) => unknown;
}

const PRESS = /^\x1b\[<(\d+);(\d+);(\d+)M$/; // SGR mouse press (1-based coordinates)
const WRAPPED = Symbol.for("pi-statusline.outside-click");

let listener: Press | undefined;

function install(tui: InputTui): boolean {
  const original = tui.handleTerminalInput;
  if (typeof original !== "function") return false;
  if ((tui as unknown as Record<symbol, unknown>)[WRAPPED]) return true;

  tui.handleTerminalInput = function (this: unknown, data: string) {
    const press = PRESS.exec(data);
    // Left-button press only: no motion (32) or wheel (64) bits, and button 0.
    if (press && listener) {
      const code = Number(press[1]);
      if ((code & 96) === 0 && (code & 3) === 0) listener(Number(press[2]) - 1, Number(press[3]) - 1);
    }
    return original.call(this, data);
  };
  (tui as unknown as Record<symbol, unknown>)[WRAPPED] = true;
  return true;
}

// Calls `onPress` for every left-button press anywhere on screen until the returned function runs.
export function watchPresses(tui: unknown, onPress: Press): () => void {
  if (!install(tui as InputTui)) return () => {};
  listener = onPress;
  return () => {
    if (listener === onPress) listener = undefined;
  };
}
