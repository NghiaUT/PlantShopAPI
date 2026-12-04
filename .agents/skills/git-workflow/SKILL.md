---
name: git-workflow
description: >
  Safely manage Git changes and development communication.
  Analyze working-tree changes, plan and create atomic commits,
  generate Conventional Commit messages, prepare pull request
  titles and descriptions, write release notes and changelogs,
  and respond to code review feedback. Use when the user asks
  to commit, stage, split commits, organize Git changes, write
  commit messages, create or prepare a PR, generate release notes,
  update a changelog, or respond to reviewer comments.
metadata:
  author: NghiaUT - 2TrNghia
  version: "2.0"
compatibility: Antigravity-first.
---

# Git Workflow

Use this skill as a router. Do not load every workflow or execute every phase
by default.

## 1. Identify the requested task

| User intent                              | Read                            |
| ---------------------------------------- | ------------------------------- |
| Inspect working tree or organize changes | `references/change-analysis.md` |
| Split changes or create atomic commits   | `references/atomic-commits.md`  |
| Generate commit messages                 | `references/commit-messages.md` |
| Prepare PR title or description          | `references/pull-requests.md`   |
| Generate release notes or changelog      | `references/release-notes.md`   |
| Assess review comments or draft replies  | `references/code-review.md`     |

For any task that stages, commits, rewrites history, pushes, or publishes,
also read `references/git-safety.md`.

For combined requests, read only the relevant files. Read
`references/change-analysis.md` when understanding the current working tree
or branch changes is necessary.

## 2. Execute the selected workflow

1. Read the selected reference file(s) completely.
2. Follow the workflow and its approval gates.
3. Respect repository-specific instructions and conventions.
4. Do not perform unrelated phases.
5. If the request is only to draft text, do not modify the repository.

## 3. Shared rules

- Reply in the user's language.
- Write Git artifacts in the repository's established language and style;
  use English when no convention is evident.
- Prefer repository instructions over defaults in these references.
- Preserve existing developer changes.
- Never invent files, issue IDs, test results, review outcomes, or release data.
- Report what was actually inspected, changed, tested, and left untouched.

## 4. Completion

Give a concise report containing only relevant outcomes:

- Drafts produced or commits created.
- Checks actually executed and their results.
- Remaining changes and unresolved concerns.
- Actions deliberately not performed.
