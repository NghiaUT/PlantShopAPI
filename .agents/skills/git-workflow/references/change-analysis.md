# Change Analysis

Use this workflow when the user asks to inspect, summarize, classify, or
organize current Git changes, or when another workflow needs working-tree
context.

## 1. Read repository guidance

Inspect relevant files when present:
- `AGENTS.md`, `GEMINI.md`, `CONTRIBUTING.md`
- Commitlint configuration and `.gitmessage`
- PR templates and project-specific instructions

Repository conventions take precedence over these defaults.

## 2. Inspect state

Run as appropriate:

```bash
git status --short --branch
git branch --show-current
git diff
git diff --cached
git ls-files --others --exclude-standard
git log --oneline -20
```

Read relevant untracked files. Do not assume they belong to the task.

Check for an in-progress merge, rebase, or cherry-pick. Note existing staged
changes and ask before incorporating them when ownership is unclear.

## 3. Establish intent and validation

Use the user's description, issue/task context, branch name, and code.
Do not infer business intent from diffs alone.

Discover project validation commands from instructions, package scripts,
Makefiles, build files, or CI configuration. Do not invent commands.

## 4. Classify changes

Group by logical purpose:
- Feature
- Bug fix
- Refactoring
- Tests
- Documentation
- Configuration
- Build / CI
- Formatting

For each group, record:
- Purpose
- Files or individual hunks
- Dependencies
- Validation required
- Potential commit type and scope

Special cases:
- Keep lockfiles with the dependency change that caused them.
- Keep tracked generated artifacts with their source change when required.
- Keep renames together with their path changes.
- Separate formatting-only changes when they are independently meaningful.
- Do not split a file's changes if safe partial staging is not possible.

## 5. Report

Summarize the working tree, logical groups, dependencies, validation options,
pre-existing changes, and risks. Do not stage or commit as part of analysis.
