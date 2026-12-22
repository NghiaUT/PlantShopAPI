---
name: validate-current-task
description: >-
  Use this skill when the user asks to validate, review, or verify the codebase
  against the current task in the PlantShop API repository (the task the user
  names, e.g. "validate T-108", or otherwise the "Task tiếp theo" on the
  progress.md dashboard) before marking it done. Read-only: checks the code
  matches the task, runs format/lint/build/test:cov, hunts logic flaws in
  rounds from 6 fixed angles, ranks findings Critical/Threat/Minor/Info, stops
  early at 5 Critical, and drafts updates for progress.md and task.md.
---

# Validate Current Task (PlantShop API)

**Read-only** validation skill: verifies the codebase against the current task, runs compile/test checks, hunts logic flaws across multiple scan rounds, ranks findings by severity, and drafts updates for `progress.md` / `docs/planning/task.md`.

> **Source of Truth (per `AGENTS.md`):** `PRD.md` > `requirements/*.md` > `architecture/*.md` > `planning/*.md` > current source code. Code diverging from documentation is a code bug, unless docs contradict each other — in that case, record the conflict and ask the user.
>
> **Reference Loading Rule:** Only open files in `references/` when the corresponding step is triggered.
>
> **Output Language Rule:** Always reply to the user in the user's language (e.g., Vietnamese when the user writes in Vietnamese), while keeping drafted `progress.md` Session Log entries in the repository's established Vietnamese template.

> **Hard Prohibitions (Read-only):**
> - Never create, edit, or delete any file in the repository (including `progress.md`, `docs/planning/task.md`, or report files).
> - Never run `npm run format`, `lint:fix`, `npm install`, migrations, or `git add`/`commit`/`stash`/`checkout`.
> - Only report results directly observed from command output; never fabricate or extrapolate coverage numbers.

---

## Step 1 — Identify Task & Check Codebase Match (Gate)

1. **Determine task:** If the user specifies a task ID (e.g., `T-108`), use that ID; otherwise, read `Task tiếp theo (Next Unblocked)` from `progress.md`. **Must read ONLY the top of `progress.md` with `StartLine: 1, EndLine: 65`** (Dashboard + 1–2 latest Session Logs for notes/blockers) — **never read the entire `progress.md`** regardless of whether the user specified a task ID.
2. Read the task's row in `docs/planning/task.md`: `Trạng thái` (Status), `Refs`, `Depends on`, `Acceptance Criteria`. (If the task is already `[x]`, still validate as a re-check and note that clearly in the report.)
3. **Codebase does NOT match the task** when at least one of the following holds:
   - (a) Any task in `Depends on` is not `[x]`.
   - (b) The main file/module for the task is missing per the `src/` layout in `docs/architecture/architecture.md` (e.g., `T-108` missing `src/modules/categories/`).
   - (c) Unfinished task markers remain in `src/` or `test/`: `TODO(T-xxx)`, `throw new Error('Not implemented')` in task files, or `it.todo(` in task specs. Suggested command:
     ```powershell
     git grep -n --untracked -e "TODO(T-xxx)" -e "Not implemented" -e "it.todo(" -- src test
     ```
4. If mismatched → **output the Gate report** (template in [references/severity-and-report.md](./references/severity-and-report.md) Section 3) listing the exact missing/unfinished items with `file:line`, then **exit** without running subsequent steps.

## Step 2 — Progressive Context Discovery (Context Map & Review Scope)

Read [references/context-discovery.md](./references/context-discovery.md) and execute **Angle-Driven Lazy Loading**:

1. **Do not load full docs for all 6 angles at this step** — only build an internal Context Map from Step 1 data (`Refs`, `Depends on`, `Acceptance Criteria`).
2. **Determine code files in review scope (run `git` first, read files after):**
   - **First:** Run `git status --short` and `git diff --stat` to identify newly added/modified files and line regions (do not limit review strictly to the diff, but use it to avoid opening large unchanged files in full).
   - For files > 200 lines in tasks extending existing modules: use `git diff` / `git grep -n` to read the relevant line regions first; open the rest only when checking cross-cutting impacts.
   - Integration scope: the task's main module, `src/app.module.ts`, `src/common/*` files used/modified by the task, related migrations/entities for the task's tables, and caller/callee modules (e.g., `T-110` → `categories`, `uploads`).
3. All doc lookups (from Step 4 onward) use `git grep -n` / `Select-String` + `read_file(StartLine, EndLine)`, skipping `docs/DRAFT.md` and opening `docs/PRD.md` only when resolving conflicts.

## Step 3 — Compile & Test Verification (Filtered by Changed Files & Same-Session Reuse)

Determine the **Change Set** from `git status --short` + `git diff --name-only` in Step 2 *(if the working tree is clean because you are re-checking an already-committed task, derive the task's file set from `git show --stat` / the task's module scope to apply the matrix below)*.

**Command Matrix** (on Windows PowerShell use `npm.cmd` / `npx.cmd` if ExecutionPolicy blocks scripts):

| Changed File Set | `format:check` & `lint` | `build` / `tsc` | `test:cov` |
| :--- | :--- | :--- | :--- |
| Only `docs/**`, `*.md`, `.env.example`, `docker-compose.yml`, `Dockerfile`, `.agents/**` | Skip | Skip | Skip |
| Only `test/**/*.ts` or `scripts/**/*.ts` | Targeted on `<changed-ts-files>` | `npx.cmd tsc --noEmit` (skip `build`) | Skip |
| Only `src/**/*.spec.ts` | Targeted on `<changed-ts-files>` | Skip (`tsconfig.build.json` excludes `**/*spec.ts`) | Full `npm.cmd run test:cov` |
| Has local non-spec `src/**/*.ts` within 1 module | Targeted `prettier --check <files>` & `eslint <files>` | Full `npm.cmd run build` | Full `npm.cmd run test:cov` |
| Has shared files (`src/common/*`, `src/config/*`, `eslint.config.mjs`, `tsconfig*.json`, `package.json`) or milestone sign-off task (`T-209`, `T-306`) | Full `npm.cmd run format:check` & `npm.cmd run lint` | Full `npm.cmd run build` | Full `npm.cmd run test:cov` |

- **Same-Session Reuse:** If immediately prior **in the same chat session**, a command with an equivalent (or broader) scope already ran and passed, **AND you confirm no relevant files changed since then** → you may reuse the directly observed result instead of re-running; you must explicitly note *"Reused from same session — no relevant files changed"* in the report & drafted Session Log. Never reuse results from another session or after files were edited.
- Any applicable command failing, or `lines`/`statements` < `70%`, or any business file excluded from `collectCoverageFrom` → record **🔴 Critical** (angle `BUILD`), with quoted error output. Continue to Step 4 if total Critical < 5.
- Every command skipped because no relevant files changed must state the reason in Section `2` and Section `4b. Not Checked` of the report.
- If running verification commands in the background in parallel with reading code/docs, **wait for system completion notification** — do not poll status repeatedly.
- `npm.cmd run test:e2e` / `docker compose` **only** runs when the task's Acceptance Criteria require it (e.g., `T-118`, `T-209`, `T-306`), and **must ask the user first** (requires running PostgreSQL/Docker). If not run, state "Not run" clearly in the report.

## Step 4 — Hunt Logic Flaws in Scan Rounds (Loop Step 4 ↔ 5)

Read [references/review-angles.md](./references/review-angles.md) and [references/severity-and-report.md](./references/severity-and-report.md) before scanning.

Scan sequentially across **6 fixed angles**, one angle per round — **at each new round, `git grep` & read only that angle's doc sections** per [references/context-discovery.md](./references/context-discovery.md) Section 3 (do not re-read sections loaded in earlier rounds):

| Round | Scan Angle | Code |
| :---: | :--- | :---: |
| 1 | Acceptance Criteria & API contract | `AC` |
| 2 | Security & authorization | `SEC` |
| 3 | Concurrency & transactions | `CONC` |
| 4 | Validation/DTO & error codes | `VAL` |
| 5 | Data model / entity vs migration | `DATA` |
| 6 | Tests & coverage | `TEST` |

- Record every finding in the 4-part format from [references/severity-and-report.md](./references/severity-and-report.md) Section 2: What this is / Problem / How to fix / If ignored.
- Record each defect once (if spotted again in another angle, append the angle code to the existing finding rather than double-counting).
- **Without a concrete scenario, it is not a defect** (applies to all 4 severities): you must show "input/situation X leads to wrong outcome Y". Unverified suspicions go into **Not Checked**, not the defect log.
- Before concluding code is dead/unused, `git grep` the entire repo (including tests and config).
- Do not log style preferences, "should consider", or vague concerns.
- Proposed fixes must be the **smallest possible change** that solves the issue; prefer removing code over adding unnecessary layers/frameworks/configs.
- Scope boundary: this skill only validates code against **one task's** spec. Do not audit repo-wide lean code or speed optimizations — that belongs to `/ponytail-audit`.

## Step 5 — Critical Loop & Stop Conditions

After each scan round:
1. **If total 🔴 Critical ≥ 5 → STOP IMMEDIATELY** (Step 7), do not scan further angles.
2. If the round uncovered new Critical findings → record them, proceed to Step 4 with the next angle, and **re-read code adjacent to those Critical findings** (Critical bugs often cluster in the same function, transaction flow, or DTO).
3. Exit the loop when **all 6 angles have been scanned AND the final round produced no new Criticals**. If round 6 still produces a new Critical, run **exactly 1 confirmation round** focused on the code areas of those new Criticals (still respecting the ≥ 5 stop threshold).

## Step 6 — Report & Draft Updates for `progress.md` / `task.md`

Output the report directly in the response using the template in [references/severity-and-report.md](./references/severity-and-report.md) Section 4 (do not create a file):
- **0 Critical** → propose marking `[x]` for the task in `docs/planning/task.md`, a drafted Session Log matching `progress.md` Section 3's Vietnamese template (with real lint/build/test:cov numbers), and the updated Dashboard (`Task tiếp theo`, progress `x / 33`, last updated date).
- **Has Critical** → do **not** propose `[x]`; instead propose updating the Dashboard's `Blockers / Open Decisions` field and a prioritized fix checklist.
- End with a reminder: the user applies these updates manually; they can re-run the skill after fixing.

## Step 7 — Early Stop at Critical ≥ 5

- Stop scanning immediately upon recording the 5th Critical.
- Still output the full report of everything found so far (5 Criticals + any recorded Threat/Minor/Info), with the banner **`⛔ STOPPED EARLY — unscanned angles: ...`** and list unscanned angles under **Not Checked**.
- Propose recording a Blocker in `progress.md` and advise fixing the Criticals before re-running the skill. Do not continue automated work.
