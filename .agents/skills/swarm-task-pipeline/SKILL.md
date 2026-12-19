---
name: swarm-task-pipeline
description: >-
  Use this skill when the user asks to run the 4-agent swarm pipeline
  (scaffolder -> implementer -> tester -> validator + monitor) to execute one
  PlantShop API task (T-xxx or "Next Unblocked" from progress.md) or a
  sequential chain of tasks (e.g. T-207..T-209) with an automated ERR-<TASK>-*
  error-fix loop, npm-install approval gate, DB/E2E gate, and automatic
  task.md/progress.md updates on clean pass.
---

# Swarm Task Pipeline (PlantShop API)

Orchestration skill for running a **4-agent sequential pipeline (`scaffolder` → `implementer` → `tester` → `validator`) + `monitor`** over the shared message board to complete either a single `T-xxx` task or a sequential chain of tasks (e.g., `T-207..T-209`) with an automated error-fix loop.

> **Swarm Tool Authorization:** When the user activates this skill (even without typing `/swarm`), the Coordinator **is authorized** to call `swarm`, `post_message`, `read_board`, and `swarm_wait` directly.
>
> **2-Layer Architecture (ready to extract as a Global Template):**
> - *Core Protocol (generic, repo-agnostic):* this `SKILL.md` + [references/error-loop-protocol.md](./references/error-loop-protocol.md).
> - *Project Adapter (PlantShop API-specific):* [references/worker-briefs.md](./references/worker-briefs.md) + [references/special-task-gates.md](./references/special-task-gates.md).
>
> **Output & Board Language Rules:**
> - **Internal swarm board** (briefs, peer handoffs, error tickets, `plan.json`): use **English** for token efficiency across multi-agent turns.
> - **User replies:** always reply in the user's language (e.g., Vietnamese when the user writes in Vietnamese).
> - **Repository docs:** preserve `progress.md` Session Log / Dashboard updates in the repository's established Vietnamese template.

---

## 6-Step Orchestration Workflow

### Step 1 — Pre-flight & Resolve Task Chain

1. Read `progress.md` (**ONLY `StartLine: 1, EndLine: 65`**) and `docs/planning/task.md`.
2. Resolve the ordered list of target tasks:
   - A single task (`T-207`), or `Task tiếp theo (Next Unblocked)` from the Dashboard.
   - A sequential chain (e.g., `T-207..T-209` or `T-207, T-208`).
3. Verify prerequisites:
   - All `Depends on` entries of the first task must already be `[x]`.
   - For subsequent tasks in a chain, `Depends on` may be `[x]` already or be an earlier task in the same chain; if an external prerequisite is unmet → **stop and ask the user immediately**.
   - If a target task is already `[x]` → **stop and ask the user** to confirm before re-running.

### Step 2 — Prepare Swarm & Spawn Workers for Current Task (`<TASK_ID>`, lowercase `<slug>` e.g. `t207`)

1. Load the `swarm_pane` skill before adding the first worker (do not add a `narrator`).
2. Name the swarm with `swarm{action:"title", title:"<TASK_ID> <short title>"}` (or chain title).
3. Check `swarm{action:"status"}` if the swarm is already active from an earlier task:
   - If the previous task's 4 workers (`scaffolder-<prev>`, `implementer-<prev>`, `tester-<prev>`, `validator-<prev>`) exist, call `swarm{action:"kill", name:"..."}` on all 4 so the next task starts with fresh context (**never kill `monitor`**).
   - If `monitor` does not exist yet and `swarm_monitor` is in the available skills list → add `monitor` via `swarm{action:"add"}`.
4. Read [references/worker-briefs.md](./references/worker-briefs.md) for standard briefs and `plan.json`.
5. Spawn the 4 workers with `workspace:"inherit"` and **leave `model` unset** (runs on the session's model unless the user specifies another):
   1. **Add `implementer-<slug>`, `tester-<slug>`, `validator-<slug>` FIRST** (all 3 park immediately on their first turn without reading/editing files or posting).
   2. **Add `scaffolder-<slug>` LAST** so all peers are already on the roster before `scaffolder` starts.
   *(Pitfall note: never write unquoted placeholder `@mention` strings in `swarm{action:"add"}` briefs, or the tool rejects them as invalid placeholder mentions.)*
6. Write/update `<appData>/brain/<conversation-id>/.system_generated/swarm/plan.json` using the template in `references/worker-briefs.md` (`goal.title` 4–8 words, `goal.line` ≤ 12 words, `threads` grouped by outcome covering all active workers).
7. **On the initial swarm creation turn only:** end your reply with the verbatim `open_board` string returned by `swarm{action:"add"}` and end the turn (do not call `post_message`/`read_board`/`swarm_wait` because board tools appear on the next turn).

### Step 3 — Peer-to-Peer Loop & Error Code Handling

Load [references/error-loop-protocol.md](./references/error-loop-protocol.md) when inspecting or intervening in an error loop.

1. **Standard flow:** `scaffolder-<slug>` → `@implementer-<slug>` → `@tester-<slug>` → `@validator-<slug>` → `@coordinator [done]`.
2. **Error-loop triggers:**
   - Triggered when `Critical` > 0, `Gate`/`Build`/`Lint`/`Format`/`Coverage` fails, or `Threat`/`Minor` is a concrete bug, spec mismatch, or missing test case (do not loop on `Info` or style preferences).
   - Defects touching `src/` (or both `src/` & tests) → `@implementer-<slug> [error-loop]` → re-runs `tester-<slug>` → `validator-<slug>`.
   - Defects strictly inside `src/**/*.spec.ts` / `test/*.e2e-spec.ts` (`0` defects in `src/`) → route directly to `@tester-<slug> [error-loop]` → `validator-<slug>`.
3. **Loop Safety Cap:** Stop and post `@coordinator [blocked]` to ask the user if the **same error code repeats for > 3 fix rounds**, or **total fix rounds for one task exceed 5**, or a spec conflict / business ambiguity arises in any round.
4. **Handling `[stall]` & quota:** When receiving `@coordinator [stall]` from `monitor` or a quota error, inspect the cited `#seq`, call `swarm{action:"model"}` if a worker ran out of quota, or nudge the stalled `@worker` (**never reply to `monitor` on the board**).

### Step 4 — Special Gates (`npm install` & DB/E2E)

Load [references/special-task-gates.md](./references/special-task-gates.md) when a task requires installing external packages or has Acceptance Criteria requiring Integration/E2E/Docker.

1. **New package install (`npm install`):** `scaffolder-<slug>` always stops at `@coordinator [blocked]` with the exact `npm install ...` command. Coordinator asks the user for approval; only after user approval does Coordinator instruct `@implementer-<slug>` to run `npm.cmd install` and continue.
2. **DB / E2E Gate (`T-209`, `T-304`, `T-306`...):** After `validator-<slug>` confirms static checks + `test:cov` + all 6 angles pass with `0 Critical`, run the read-only `SELECT 1` probe against `DATABASE_URL` (`.env.test`/`.env`):
   - **DB reachable:** allow `validator-<slug>` to run `npm.cmd run test:e2e`; if it fails → create `ERR-<TASK>-E2E-<NNN>` and enter the error loop; if it passes → include observed metrics in the `[done]` report.
   - **DB unreachable:** post `@coordinator [blocked]` asking the user to start PostgreSQL/Docker; do not mark `[x]` or proceed to the next task until E2E passes.

### Step 5 — Post-Task State Update & Chain Continuation

When `validator-<slug>` posts `@coordinator [done]` (0 Critical, 0 actionable Threat/Minor defects, and E2E passed if required by AC):

1. Update [docs/planning/task.md](../../../docs/planning/task.md): mark `[x]` for `<TASK_ID>`.
2. Update [progress.md](../../../progress.md): update the **Live Status Dashboard** and prepend a new **Session Log** entry (in the repository's Vietnamese template) with observed metrics (`format:check`, `lint`, `build`, `test:cov`, and `test:e2e` if run).
3. If **another task remains in the chain**: `kill` the 4 workers of the finished task (`scaffolder-<slug>`, `implementer-<slug>`, `tester-<slug>`, `validator-<slug>` — keep `monitor`), then return to **Step 2** to spawn 4 fresh-context workers for the next task.

### Step 6 — Session Completion & Handoff

When the final task in the request completes:

1. Post a single line `[done] <short summary>` (**containing no `@`**) on the board so `monitor` goes quiet.
2. **Keep the final task's 4 workers in `waiting` state** (0 tokens) and keep `monitor` alive so quick follow-up adjustments remain easy if the user requests changes during review.
3. **Never run `git add` / `git commit` / `git push` automatically.** Summarize all completed tasks and observed verification metrics to the user, and propose **atomic Conventional Commit message(s)** (per `git-workflow`) awaiting user approval.

---

## Hard Prohibitions

- Coordinator must not write/edit business code or test files directly; delegate technical work to workers and only coordinate, review results, and update `docs/planning/task.md` + `progress.md` on task completion.
- Never install external packages, run `docker compose down -v`, or run `git add`/`commit`/`push` without explicit user approval.
- Never weaken test assertions to bypass `src/` bugs; never exclude business files from `collectCoverageFrom`; never fabricate verification metrics.
- Never kill `monitor`; never reuse a killed worker name (if respawning a failed worker on the same task, append `-r2`, e.g., `implementer-t207-r2`).
