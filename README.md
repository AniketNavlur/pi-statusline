# pi-statusline

A footer statusline extension for [Pi](https://pi.dev) with OpenRouter budget and credit information.

- **Footer, line 1:** model, thinking level, context usage, session cost, and the OpenRouter budget block (limit, daily spend, credits left, last update).
- **Footer, line 2:** current directory, git branch, and working-tree counts (staged, modified, untracked).
- **Under each response:** token breakdown, cache hit or miss, cost, and a warning when a turn errored, was aborted, or hit the length limit.
- **Clickable labels:** clicking the model name opens a panel with model metadata, pricing, and this session's usage for the model. Clicking the OpenRouter label opens a panel with every usage stat, including ones hidden from the footer.

## Requirements

- Pi with `@earendil-works/pi-*` 1.x.
- An OpenRouter provider configured in Pi (API key via `/login` or Pi's auth file). The extension reads the key and base URL through Pi, so no extra environment variables are needed.

## Install

From git:

```bash
pi install git:github.com/AniketNavlur/pi-statusline
```

From a local checkout:

```bash
pi install ./pi-statusline
```

Try it for one run without installing:

```bash
pi -e git:github.com/AniketNavlur/pi-statusline
```

## Usage

The footer appears on session start. Use `/pi-statusline` to toggle it off (restores Pi's default footer) and on again.

| Action | Result |
|---|---|
| Click the model name | Opens the model panel |
| Click the `OpenRouter` label | Opens the usage panel |
| Click outside an open panel | Closes it |
| `Esc` | Closes an open panel |

The OpenRouter key endpoint is refreshed at most once a minute, and the last successful value is cached in `~/.pi/agent/pi-statusline/usage.json`, so the block still shows something at startup.

### Notes and limitations

- **Mouse needs fullscreen mode.** Pi's default `tuiMode` is `fullscreen`, where clicks reach the extension. In `regular` mode the terminal keeps the mouse, so the labels don't respond; `Esc` and `/pi-statusline` still work.
- **Click-outside detection uses a private Pi method.** Pi's TUI consumes mouse input internally and gives extensions no outside-click hook. This extension wraps the TUI's `handleTerminalInput` to watch left-button presses. If a Pi update renames that method, the watcher is skipped with no error: the panels still open and close with `Esc`, but clicking away stops working. See `src/ui/outside-click.ts`.
- The OpenRouter budget block needs a key with access to `GET /auth/key`. Account credits come from `GET /credits`; if that call is not permitted for your key, credits are hidden and the rest of the block still shows.
- The panel width is fixed at 60 columns. Pi pads overlays to 80 columns by default, so the width is set explicitly to avoid painting over the editor's top rule.

## Development

```bash
npm install
npm run typecheck
pi install ./   # or: pi -e ./
```

Source is in `src/`. Pi loads `src/index.ts` as declared in `package.json` under `pi.extensions`. Run `/reload` in Pi after editing files.

## Layout

| Path | Purpose |
|---|---|
| `src/index.ts` | Extension entry: footer, click targets, turn hooks, command |
| `src/providers/openrouter.ts` | OpenRouter auth via Pi, usage and credits fetch, cache, footer block, panel rows |
| `src/model-stats.ts` | Model panel rows |
| `src/turn.ts` | Per-turn line under each response |
| `src/git.ts` | Branch and working-tree status |
| `src/ui/panel.ts` | Floating panel component |
| `src/ui/outside-click.ts` | Click-away detection |
| `src/ui/format.ts`, `src/ui/theme.ts` | Formatting helpers and ANSI palette |

## License

MIT. See [LICENSE](LICENSE).
