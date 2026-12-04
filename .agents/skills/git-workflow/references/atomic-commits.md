# Atomic Commit Workflow

Use when splitting changes into commits or creating commits.

## 1. Plan first

Read `change-analysis.md` and `git-safety.md`.

One commit should represent one coherent logical purpose. Optimize for
reviewability, traceability, reversibility, and bisectability—not commit count.

A good commit:
- Has one clear responsibility.
- Contains related implementation and tests.
- Does not mix unrelated changes.
- Leaves the repository in a valid state.
- Is independently understandable.

Order commits by dependency. Avoid intermediate commits that do not build
or leave the project in an invalid state. Keep tests with implementation
when separating them would make either commit misleading or invalid.

## 2. Present an approval plan

Before staging, show a table:

| # | Proposed message | Files / hunks | Dependencies | Validation |
|---|---|---|---|---|

Also list:
- Changes excluded from the plan.
- Existing staged changes.
- Risks or assumptions.
- Any files containing mixed concerns.

Wait for explicit approval. Approval covers only the exact plan.

## 3. Stage each approved commit

For whole files:

```bash
git add -- path/to/file1 path/to/file2
```

For partial changes, use interactive staging only when a real interactive
terminal is available. Otherwise create a precise patch outside the repository
and apply it to the index:

```bash
git apply --cached /tmp/atomic-commit.patch
```

If hunks cannot be separated safely, explain why and propose keeping them
together. Never discard unrelated hunks.

## 4. Inspect and validate

Before each commit:

```bash
git diff --cached --stat
git diff --cached
git diff --cached --check
```

Confirm that only approved content is staged.

Run relevant tests, lint, or typecheck. Be clear that tests run against the
working tree may include unstaged changes from later work. For strict
per-commit validation, use an isolated temporary worktree at that commit.

If a hook fails, inspect its output, fix the cause, re-stage intended changes,
and inspect again. Never bypass the hook.

## 5. Commit and verify

Use the approved message:

```bash
git commit -m "type(scope): concise description"
```

After each successful commit:

```bash
git show --stat --oneline HEAD
git status --short
```

Confirm the commit exists and unrelated changes remain untouched before
continuing to the next planned commit.

If execution deviates from the approved plan, stop and ask.

## 6. Final report

Report:
- Planned and created commits, including short hashes.
- Checks actually run and their outcomes.
- Remaining staged, unstaged, or untracked changes.
- Commits or checks not completed and why.

Do not push unless explicitly requested.
