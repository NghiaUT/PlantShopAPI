# Pull Request Preparation

Use when drafting a PR title or description. Read `git-safety.md` if creating
or submitting a PR.

## 1. Determine the branch range

Use the base branch named by the developer. Otherwise inspect the remote
default branch:

```bash
git symbolic-ref refs/remotes/origin/HEAD
```

If unavailable or ambiguous, ask rather than guessing.

Analyze the whole branch, not only the latest commit:

```bash
git log --oneline <base>..HEAD
git diff --stat <base>...HEAD
git diff <base>...HEAD
```

Read the repository PR template when present.

## 2. Title

- Describe the overall purpose of the PR.
- Follow repository conventions.
- Use Conventional Commit style when appropriate.
- Keep it concise (preferably no more than 72 characters).

## 3. Description

Use the repository template. Otherwise use:

```markdown
## Summary

Why this change is needed.

## Changes

- Main implementation changes.
- Supporting changes and important decisions.

## Testing

- [x] Checks actually run and passed.
- [ ] Checks not run or still pending.

## Breaking Changes

Describe migration requirements, or state None.

## Related Issues

Closes #123

## Notes for Reviewers

Risk areas, follow-ups, or review guidance.

## Screen Shots

(Only when the change affect Frontend)
Related Screenshot for new crafted pages.
```

Only include verified issue references. Do not mark tests as passed without
execution evidence. Distinguish tests not run from tests that failed.

## 4. Submission

Present the title and complete description for review. Create or submit the
PR only when explicitly requested. If using `gh` or `glab`, inspect the
target repository and base branch before submission.
