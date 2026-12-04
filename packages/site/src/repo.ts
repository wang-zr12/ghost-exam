// The canonical public repository. One source of truth for every link into the
// repo (the footer source link, and any task or trace link that points at a file
// in the repo), so no screen carries a bare or stale github.com URL.
export const REPO_URL = "https://github.com/wang-zr12/ghost-exam" as const;

// A link to a file in the repo on the default branch, e.g. a JSONL trace under
// `runs/` or a task YAML under `exam/v1/`. The path is taken verbatim (already a
// repo-relative POSIX path) with any leading slash trimmed.
export function repoFileUrl(repoRelativePath: string): string {
  const clean = repoRelativePath.replace(/^\/+/, "");
  return `${REPO_URL}/blob/main/${clean}`;
}
