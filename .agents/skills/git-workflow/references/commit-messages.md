# Commit Message Generation

Use when generating or reviewing commit messages. Read repository commit
history and configuration first; follow established conventions over defaults.

## Conventional Commits format

```text
<type>(<scope>): <subject>

<body>

<footer>
```

Common types:
- `feat`: new feature
- `fix`: bug fix
- `refactor`: code restructuring
- `perf`: performance improvement
- `test`: tests
- `docs`: documentation
- `style`: formatting
- `build`: build system or dependencies
- `ci`: CI configuration
- `chore`: maintenance
- `revert`: revert

Use only types allowed by the repository when configured.

## Subject

- Be concise and specific.
- Use imperative mood.
- Avoid a trailing period.
- Aim for 50 characters; do not exceed 72.
- Use a scope when meaningful and consistent with repository history.
- Match the repository's established language; default to English.

## Body and footers

Explain why the change exists and important non-obvious decisions. Omit the
body when the subject is sufficient.

Use `!` for breaking changes and include a migration-oriented footer:

```text
feat(api)!: change authentication response format

BREAKING CHANGE: Clients must update response parsing.
```

Use `Closes #123` or `Refs #123` only when the issue is known and verified.
Do not invent issue IDs, co-author identities, or sign-offs.

## Output

For each logical change, provide:
- Recommended message.
- Optional alternative if the scope/type is uncertain.
- Brief rationale when useful.

Do not create commits unless the user also requests execution and approves
the commit plan.
