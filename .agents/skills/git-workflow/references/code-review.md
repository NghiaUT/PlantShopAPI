# Code Review Assessment and Replies

Use when analyzing reviewer feedback or drafting replies. Read the complete
thread and inspect the referenced code when available.

## 1. Obtain context

Use comments pasted by the developer. If repository access is available and
the developer requests it, retrieve PR comments with the appropriate CLI/API.
Do not assume a partial comment represents the whole discussion.

## 2. Classify each comment

Possible classifications:
- Blocking bug
- Design or architecture concern
- Improvement
- Nit / style
- Question
- Disagreement
- Praise

## 3. Assess the concern

For each comment:
1. Identify the underlying concern.
2. Inspect the relevant code and surrounding behavior.
3. Verify the technical claim against implementation, tests, or specifications.
4. Decide: valid, partly valid, disagree, or needs clarification.
5. Explain the reasoning without automatically agreeing.

## 4. Decide and verify

If a change is warranted, propose or implement it according to the user's
request. If implementation creates commits, follow `atomic-commits.md` and
`git-safety.md`.

Run relevant tests after changes. Never say an issue is fixed or resolved
without verifying the change.

## 5. Draft replies

Provide one concise, professional reply per thread. A reply should:
- Acknowledge the concern.
- Explain what changed or why no change is needed.
- Reference evidence when useful.
- Mention a commit hash only when it exists.
- Avoid claiming verification that did not occur.

Present a table:

| Reviewer comment | Assessment | Action | Draft reply |
|---|---|---|---|

Do not post replies, resolve threads, or push changes unless explicitly
requested.
