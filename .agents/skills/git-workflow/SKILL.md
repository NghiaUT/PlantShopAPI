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
---

# Git Workflow

## Purpose

Turn code changes into clean, reviewable Git history and produce
accurate development artifacts.

Priorities:

1. Preserve developer changes.
2. Keep commits atomic and logically independent.
3. Follow existing repository conventions.
4. Verify changes before making claims.
5. Require approval before consequential Git operations.

Follow the workflow selectively. Never execute every phase
when the user only requests one deliverable.

## 1. Request Routing

Identify the user's actual request before taking action.

| User request                      | Workflow                   |
| --------------------------------- | -------------------------- |
| Generate commit messages          | Phase 1-2 + Commit Message |
| Split changes into atomic commits | Phase 1-4                  |
| Create commits                    | Phase 1-4                  |
| Generate PR title/description     | Phase 1 + Phase 5          |
| Generate release notes            | Phase 6                    |
| Update changelog                  | Phase 6                    |
| Respond to review comments        | Phase 7                    |
| Complete Git workflow             | All relevant phases        |

If the user only requests text generation, do not modify
the repository or execute Git operations unnecessarily.

If the request is ambiguous, ask one concise question.

## 2. Global Safety Rules

These rules apply to every phase.

### Preserve Git history

- Never run `git reset --hard`.
- Never run `git push --force`.
- Never run `git commit --amend` unless explicitly requested.
- Never rebase, squash or rewrite history unless explicitly requested.
- Never delete or overwrite developer changes.
- Never bypass Git hooks using `--no-verify`.

### Protect developer changes

- Never blindly run `git add .`, `git add -A` or `git commit -a`.
- Stage only files or hunks belonging to the approved commit.
- Preserve pre-existing staged and unstaged changes.
- Never include unrelated files in a commit.
- Stop if secrets, credentials or sensitive files are detected.
- Stop if a merge, rebase or cherry-pick is in progress.

### Control Git operations

- Never push without explicit approval.
- Never create a PR without explicit approval.
- Never create tags or publish releases without approval.
- Never execute destructive Git commands without approval.
- Approval of a commit plan authorizes only the exact commits
  listed in that plan.
- If unexpected changes occur, stop and request guidance.

### Evidence-based reporting

- Never claim tests passed without executing them.
- Never invent test results, file changes or issue references.
- Distinguish between verified, not run and blocked checks.
- Never claim a review comment is resolved without verification.

## 3. Phase 1 — Understand Repository State

Before preparing Git operations:

### 3.1 Read project instructions

Inspect relevant files when present:

- `AGENTS.md`
- `GEMINI.md`
- `CONTRIBUTING.md`
- `README.md`
- Commitlint configuration
- `.gitmessage`
- Pull request templates
- Existing project-specific Git instructions

Repository conventions take precedence over this skill's defaults.

### 3.2 Inspect Git state

Run:

```bash
git status --short --branch
git branch --show-current
git diff
git diff --cached
git ls-files --others --exclude-standard
git log --oneline -20
```

Inspect relevant untracked files before including them.

### 3.3 Check repository safety

Determine:

- Current branch and working-tree state.
- Whether staged changes already exist.
- Whether Git operations are in progress.
- Whether the current branch is protected.
- Whether unrelated changes exist.
- Whether the repository has uncommitted developer work.

If the current branch is `main`, `master`, `develop`
or a release branch, warn before creating commits.

Do not silently switch branches.

### 3.4 Understand task intent

Use available context:

1. User's task description.
2. Related issue or task information.
3. Branch name.
4. Existing code and architecture.
5. Relevant project documentation.

Do not infer business requirements from Git diffs alone.

### 3.5 Identify validation commands

Inspect project configuration to identify:

- Unit tests
- Integration tests
- Lint
- Typecheck
- Build
- Other relevant CI checks

Do not assume commands exist without checking.

## 4. Phase 2 — Analyze and Classify Changes

Analyze the complete relevant diff.

Group changes by logical purpose:

| Category      | Examples                                    |
| ------------- | ------------------------------------------- |
| Feature       | New API, authentication, business logic     |
| Bug fix       | Validation, incorrect behavior, edge cases  |
| Refactoring   | Extract services, simplify logic            |
| Tests         | Unit tests, integration tests               |
| Documentation | README, API documentation                   |
| Configuration | Environment variables, application settings |
| Build / CI    | Dependencies, pipelines, scripts            |
| Style         | Formatting-only changes                     |

For every group, identify:

- Purpose and expected outcome.
- Files or specific diff hunks.
- Dependencies on other changes.
- Required validation.
- Proposed commit type and scope.

### Special handling

- Keep formatting-only changes separate from business logic.
- Keep dependency changes and their lockfile updates together.
- Keep renamed files together with their rename operations.
- Include generated files only when tracked and required.
- Keep tests with their implementation when they form one
  coherent change.
- Do not commit temporary files, build artifacts or secrets.
- Do not split a file artificially if its changes cannot
  be safely separated.

## 5. Phase 3 — Plan Atomic Commits

The primary objective is to produce small, meaningful,
independently understandable commits.

### 5.1 Atomic commit principles

One commit should represent one logical purpose.

Every commit should:

- Have a clear and specific responsibility.
- Be independently understandable.
- Avoid unrelated modifications.
- Include necessary tests and implementation.
- Leave the codebase in a valid state.
- Pass relevant checks when evaluated at that commit.

Do not optimize for the number of commits.

Optimize for:

- Reviewability.
- Traceability.
- Reversibility.
- Maintainability.
- Bisectability.

### 5.2 Dependency ordering

Order commits according to their dependencies.

Example:

1. Add required configuration.
2. Implement domain/business logic.
3. Integrate API endpoints.
4. Add or complete tests.
5. Update documentation.

This is only an example. Keep implementation and tests
together when separating them would create an invalid
intermediate commit.

### 5.3 Multiple changes in one file

When one file contains multiple independent changes:

1. Inspect individual diff hunks.
2. Determine whether they belong to different commits.
3. Use partial staging when separation is safe.
4. If separation is unsafe, keep them together.
5. Explain the trade-off to the developer.

Never discard unrelated hunks to simplify staging.

### 5.4 Present the commit plan

Before staging or committing, present:

| #   | Proposed commit   | Files / hunks  | Validation       |
| --- | ----------------- | -------------- | ---------------- |
| 1   | `feat(auth): ...` | Relevant files | Unit tests       |
| 2   | `fix(auth): ...`  | Relevant files | Regression tests |
| 3   | `docs(auth): ...` | Documentation  | Review           |

Also report:

- Changes intentionally excluded.
- Pre-existing staged changes.
- Potentially sensitive files.
- Dependencies between commits.
- Validation risks.
- Any assumptions.

Wait for explicit developer approval.

Approval authorizes only the presented plan.
Any material deviation requires renewed approval.

## 6. Phase 4 — Execute Atomic Commits

Execute commits sequentially according to the approved plan.

### 6.1 Stage intended changes

For complete files:

```bash
git add -- path/to/file1 path/to/file2
```

For partial file changes:

Prefer creating a precise patch and applying it
to the index:

```bash
git apply --cached /tmp/atomic-commit.patch
```

Use interactive staging only when a real interactive
terminal is available.

Never stage unrelated hunks.

### 6.2 Inspect staged changes

Before every commit, run:

```bash
git diff --cached --stat
git diff --cached
git diff --cached --check
```

Verify:

- Only approved changes are staged.
- No secrets or credentials are included.
- No unrelated modifications are present.
- The staged changes match the commit message.

If the staged diff does not match the approved plan,
stop and request guidance.

### 6.3 Validate changes

Run relevant tests, lint and typecheck.

Important:

Tests executed in the working tree may be influenced by
unstaged changes from subsequent commits.

Do not claim an intermediate commit independently passes
tests unless it has actually been validated in isolation.

When strict validation is required, use a temporary
Git worktree at the specific commit.

### 6.4 Generate and create commit

Generate a message following the repository conventions.

After the approved plan:

```bash
git commit -m "feat(auth): add Google OAuth login"
```

If a commit hook fails:

1. Read the failure output.
2. Identify the cause.
3. Fix the issue.
4. Re-stage only intended changes.
5. Inspect the staged diff again.
6. Retry without bypassing hooks.

### 6.5 Verify every commit

After each successful commit:

```bash
git show --stat --oneline HEAD
git status --short
```

Confirm the commit exists and the remaining changes
are preserved.

If the result differs from the plan, stop.

## 7. Commit Message Convention

Follow the repository's existing commit convention.

Default to Conventional Commits:

```text
<type>(<scope>): <subject>

<body>

<footer>
```

### Supported types

| Type     | Purpose                      |
| -------- | ---------------------------- |
| feat     | New feature                  |
| fix      | Bug fix                      |
| refactor | Code restructuring           |
| perf     | Performance improvement      |
| test     | Test changes                 |
| docs     | Documentation                |
| style    | Formatting changes           |
| build    | Build system or dependencies |
| ci       | CI configuration             |
| chore    | Maintenance                  |
| revert   | Reverting changes            |

Follow repository-specific allowed types when available.

### Subject rules

- Use imperative mood.
- Be concise and specific.
- Prefer lowercase.
- Avoid trailing periods.
- Aim for 50 characters.
- Never exceed 72 characters.
- Use a scope when meaningful.

### Body rules

Explain:

- Why the change is necessary.
- Important implementation decisions.
- Non-obvious behavior.
- Relevant constraints.

Avoid repeating the subject.

### Breaking changes

Use `!` after the type or scope:

```text
feat(api)!: change authentication response format
```

Include a footer:

```text
BREAKING CHANGE: Clients must update their response
parsing logic to use the new response structure.
```

### Issue references

Only include issue references that are verified:

```text
Closes #123
Refs #456
```

Never invent issue numbers.

## 8. Phase 5 — Generate Pull Request

### 8.1 Determine the comparison range

Use the developer-specified base branch.

Otherwise inspect the remote default branch:

```bash
git symbolic-ref refs/remotes/origin/HEAD
```

If unavailable, inspect repository branches and ask
when the correct base branch is ambiguous.

### 8.2 Analyze the complete branch

Do not generate a PR description from the last commit alone.

Inspect:

```bash
git log --oneline BASE..HEAD
git diff --stat BASE...HEAD
git diff BASE...HEAD
```

Focus on the overall behavior and purpose of the branch.

### 8.3 PR title

Use:

```text
<type>(<scope>): <description>
```

Rules:

- Describe the overall purpose.
- Keep it concise.
- Follow repository conventions.
- Prefer a maximum of 72 characters.

### 8.4 PR description

Use the existing repository PR template when available.

Otherwise:

```markdown
## Summary

Explain why this change is needed.

## Changes

- Main implementation change.
- Supporting changes.
- Important architectural decisions.

## Testing

- [x] Verified checks with actual execution evidence.
- [ ] Checks not yet performed.

## Breaking Changes

Describe migration requirements or write None.

## Related Issues

Closes #123

## Notes for Reviewers

Mention risky areas, important decisions and follow-ups.
```

Only mark checks as completed when they were actually run
and passed.

### 8.5 Submission

Present the PR title and complete description for review.

Do not create or submit a PR unless explicitly requested.

## 9. Phase 6 — Release Notes and Changelog

### 9.1 Determine release range

Use the range specified by the developer.

Otherwise inspect the latest tag:

```bash
git describe --tags --abbrev=0
```

If no tag exists, ask for the intended comparison range.

### 9.2 Collect changes

Inspect:

```bash
git log <previous-tag>..HEAD --no-merges
```

When GitHub CLI is available and requested,
inspect merged PRs for additional context.

Read commit bodies for breaking-change footers.

### 9.3 Classify changes

Organize entries into:

1. Breaking Changes
2. Features
3. Bug Fixes
4. Improvements
5. Deprecations
6. Security

Exclude internal-only changes by default:

- Tests only.
- CI-only changes.
- Internal refactoring.
- Developer tooling.

Include them when internal release notes are requested.

### 9.4 Writing guidelines

- Describe user-visible outcomes, not implementation details.
- Combine multiple commits representing the same feature.
- Include migration instructions for breaking changes.
- Link issues and PRs only when verified.
- Flag ambiguous changes for developer review.

### 9.5 Version recommendation

Suggest:

| Change                | Version |
| --------------------- | ------- |
| Breaking change       | Major   |
| New feature           | Minor   |
| Bug fix / maintenance | Patch   |

This is a recommendation, not an automatic decision.

Never create tags, publish releases or update
CHANGELOG.md unless explicitly requested.

## 10. Phase 7 — Respond to Code Review

### 10.1 Understand feedback

Use comments provided by the developer.

When repository access is available and requested,
inspect the complete PR discussion using GitHub CLI.

Read the relevant implementation before responding.

### 10.2 Classify each comment

| Category       | Meaning                                  |
| -------------- | ---------------------------------------- |
| Blocking bug   | Must be addressed                        |
| Design concern | Architectural or maintainability concern |
| Improvement    | Recommended enhancement                  |
| Nit            | Minor style or naming issue              |
| Question       | Requires clarification                   |
| Disagreement   | Feedback may not be technically correct  |
| Praise         | Positive feedback                        |

### 10.3 Evaluate feedback

For each comment:

1. Understand the underlying concern.
2. Inspect the relevant code.
3. Verify the technical claim.
4. Decide whether the feedback is valid.
5. Propose a correction when necessary.
6. Run relevant tests after modifications.

Do not automatically agree with every reviewer.

If disagreeing, explain politely using technical evidence.

### 10.4 Draft review replies

Keep replies concise and professional.

A reply should:

- Acknowledge the concern.
- Explain the decision or correction.
- Reference relevant code or behavior.
- Mention verification when available.
- Avoid claiming resolution without evidence.

Example:

```text
Good catch. I've updated the transaction handling
to prevent concurrent requests from creating duplicate
records. Added a regression test covering this scenario.
```

Present:

| Reviewer comment | Assessment | Action | Proposed reply |
| ---------------- | ---------- | ------ | -------------- |

Do not post replies, resolve threads or push changes
unless explicitly requested.

## 11. Edge Cases

### Nothing to commit

Report the current Git status.
Do not create an empty commit.

### Large changeset

If dozens of files are changed:

- Group changes into high-level modules.
- Present a coarse commit plan first.
- Ask how granular the developer wants the history.

### Mixed concerns in one file

If partial staging is unsafe:

- Explain the problem.
- Propose a combined commit.
- Wait for the developer's decision.

### Monorepo

Use package, service or application names as scopes.

Example:

```text
feat(auth-service): add Google OAuth login
```

### Submodules

Do not modify submodule pointers unless explicitly
included in the approved plan.

### Existing staged changes

Never silently unstage or overwrite them.
Ask whether they belong to the intended work.

### Failed commit

Do not assume the commit succeeded.
Inspect Git status, hook output and HEAD.

### Commit already created incorrectly

Do not amend or rewrite history automatically.
Propose a corrective commit or request explicit
authorization for history rewriting.

## 12. Final Report

Report only sections relevant to the requested task.

### Commits

- Planned commits.
- Successfully created commits.
- Short hashes and commit messages.
- Remaining uncommitted changes.

### Validation

| Check             | Result                |
| ----------------- | --------------------- |
| Unit tests        | PASS / FAIL / NOT RUN |
| Integration tests | PASS / FAIL / NOT RUN |
| Lint              | PASS / FAIL / NOT RUN |
| Typecheck         | PASS / FAIL / NOT RUN |
| Build             | PASS / FAIL / NOT RUN |

Include actual commands and relevant results.

### Deliverables

Include applicable artifacts:

- Commit messages.
- PR title and description.
- Release notes.
- Changelog entries.
- Review replies.

### Open concerns

Report:

- Unverified assumptions.
- Failed checks.
- Unstaged changes.
- Outstanding reviewer feedback.
- Actions requiring developer approval.

### Not performed

Explicitly state actions intentionally not performed:

- Push.
- PR creation.
- Tag creation.
- Release publication.
- Review thread resolution.

---

## Final Operating Principle

The developer owns the repository and its history.

The agent is responsible for analysis, planning,
execution within approved boundaries and verification.

Prefer a small number of meaningful, valid and
reviewable commits over a large number of artificial
commits.

Never trade repository safety for automation speed.
