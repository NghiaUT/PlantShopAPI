# Git Safety and Approval Policy

Apply these rules whenever interacting with Git.

## Preserve work and history

- Inspect `git status --short --branch` before modifying the index or history.
- Preserve pre-existing staged, unstaged, and untracked developer changes.
- Never silently unstage, discard, overwrite, or include pre-existing changes.
- Never run `git reset --hard`, `git clean`, `git checkout -- <path>`,
  or another destructive operation without explicit approval.
- Never amend, rebase, squash, cherry-pick, or otherwise rewrite history
  unless explicitly requested.
- Never force-push.
- Never bypass hooks with `--no-verify` or equivalent.

## Stage safely

- Do not use `git add .`, `git add -A`, or `git commit -a` unless explicitly
  authorized.
- Stage explicit paths or precisely selected hunks.
- Inspect `git diff --cached` before every commit.
- Stop if staged content differs from the approved plan.

## Approval gates

- Present a commit plan and wait for approval before staging or committing.
- Approval applies only to the exact plan presented.
- Ask again if files, hunks, commit order, or scope materially change.
- Do not push, create a PR, create tags, publish releases, or post review
  replies unless explicitly requested.
- Show the final PR/release/reply content before publishing it.

## Stop conditions

Stop and ask for guidance when:
- A merge, rebase, or cherry-pick is in progress.
- HEAD is detached and the requested operation depends on branch context.
- Secrets, credentials, private keys, or sensitive files may be included.
- Existing staged changes have unclear ownership.
- A hook or validation step changes files unexpectedly.
- The requested operation may destroy or rewrite developer work.

## Evidence

- Never claim a test, lint, typecheck, or build passed unless it was run
  and its result was observed.
- Distinguish PASS, FAIL, NOT RUN, and BLOCKED.
- Working-tree tests do not prove that each intermediate commit is valid.
