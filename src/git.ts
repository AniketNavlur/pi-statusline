import { execFileSync } from "node:child_process";

export interface GitInfo {
  branch: string | null;
  staged: number;
  modified: number;
  untracked: number;
}

export function emptyGitInfo(): GitInfo {
  return { branch: null, staged: 0, modified: 0, untracked: 0 };
}

export function readGit(cwd: string): GitInfo {
  const info = emptyGitInfo();
  try {
    const opts = { cwd, timeout: 300, encoding: "utf8" as const, stdio: ["ignore", "pipe", "ignore"] as ("ignore" | "pipe")[] };
    info.branch = execFileSync(
      "git",
      ["--no-optional-locks", "symbolic-ref", "--short", "HEAD"],
      opts,
    ).trim() || null;
    if (info.branch) {
      const status = execFileSync("git", ["--no-optional-locks", "status", "--porcelain"], opts);
      for (const line of status.split("\n")) {
        if (!line) continue;
        const x = line[0];
        const y = line[1];
        if (line.startsWith("??")) info.untracked++;
        else {
          if (x === "M" || x === "A" || x === "D" || x === "R" || x === "C") info.staged++;
          if (y === "M" || y === "D") info.modified++;
        }
      }
    }
  } catch {
    // not a git repo, git missing, or timed out - leave defaults
  }
  return info;
}
