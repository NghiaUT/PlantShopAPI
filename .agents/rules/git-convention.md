---
trigger: always_on
---

# Git Conventions

## Commit Message

Follow Conventional Commits:

<type>(<scope>): <description>

Allowed types:

- feat
- fix
- refactor
- perf
- test
- docs
- build
- ci
- chore
- style
- revert

Rules:

- Use imperative, concise descriptions.
- One commit should represent one logical change.
- Avoid mixing unrelated changes.
- Include scope when meaningful.
- Reference issue IDs when available.

## Atomic Commits

- Prefer small, independently understandable commits.
- Each commit must have a coherent purpose.
- Each commit should leave the codebase in a valid state.
- Separate feature implementation, tests, refactoring,
  documentation, and configuration when they are
  independently meaningful.
- Do not split changes artificially just to increase
  the number of commits.
- Do not include unrelated changes in a commit.

## Pull Requests

PR title:

- Follow Conventional Commits.
- Describe the overall purpose of the PR.

PR description:

- Summary
- Changes
- Testing
- Breaking Changes (if applicable)

## Safety

- Never stage all files blindly.
- Never include unrelated pre-existing changes.
- Never invent test results.
- Never commit secrets or credentials.
- Never amend, reset, rebase, force-push or push
  without explicit approval.
- Always inspect staged diff before committing.
- Ask for approval before creating commits.
