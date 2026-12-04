# Release Notes and Changelog

Use when generating release notes or updating a changelog.

## 1. Determine the release range

Use the range specified by the developer. Otherwise inspect the latest tag:

```bash
git describe --tags --abbrev=0
```

If there is no tag or the range is ambiguous, ask for clarification.

## 2. Gather changes

```bash
git log <previous-tag>..HEAD --no-merges
```

When requested and available, inspect merged PRs for context. Read commit
bodies for `BREAKING CHANGE` footers. For non-standard commit messages,
inspect the relevant diff instead of guessing from the subject.

## 3. Classify

Use relevant sections:
1. Breaking Changes
2. Features
3. Bug Fixes
4. Improvements
5. Deprecations
6. Security

Exclude internal-only changes by default:
- Tests only
- CI-only changes
- Internal refactoring
- Developer tooling

Include them when internal release notes are requested. Combine multiple
commits that represent one user-facing change.

## 4. Write for the audience

- Describe user-visible impact, not implementation detail.
- Include migration steps for breaking changes.
- Link PRs/issues only when verified.
- Flag uncertain entries for developer confirmation.
- Match the project's existing changelog format and tone.

## 5. Versioning and file updates

Suggest a version bump; do not decide or publish automatically:
- Breaking change: major
- New feature: minor
- Bug fix or maintenance: patch

Modify `CHANGELOG.md`, create tags, or publish releases only when explicitly
requested. Never claim a release has been published unless verified.
