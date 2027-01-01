---
name: swarm-task-pipeline-v2
description: >-
  High-efficiency 2-agent swarm pipeline (builder -> validator + lightweight
  monitor) with optional 2-lane parallel execution via workspace:"share" and
  role-based model tiering for PlantShop API tasks (T-xxx, sequential chains,
  or parallel waves like T-405..T-406 // T-410). Cuts wall-clock time and quota
  by ~40-50% while preserving the strictly read-only 0-Critical validator gate,
  automated ERR-<TASK>-* fix loop, npm-install/DB/E2E gates, and automatic
  task.md/progress.md updates.
---

# Swarm Task Pipeline v2 (2-Agent + Parallel Lanes + Model Tiering)

Next-generation orchestration skill for executing PlantShop API tasks faster and with ~40–50% lower quota consumption than v1 (`swarm-task-pipeline`), while keeping the **strictly read-only 0-Critical `validator` gate** intact.

> **Swarm Tool Authorization:** When the user activates this skill (even without typing `/swarm`), the Coordinator **is authorized** to call `swarm`, `post_message`, `read_board`, and `swarm_wait` directly.
>
> **Key Upgrades over v1:**
> 1. **2-Agent Pipeline (`builder` → `validator`):** Collapses `scaffolder` + `implementer` + `tester` into one hot-context `builder-<slug>` (eliminating 2 full spec re-reads and 2 redundant lint/build/jest cycles per task), followed by an independent, strictly read-only `validator-<slug>`.
> 2. **2-Lane Parallel Execution (`workspace:"share"`):** Runs up to 2 dependency-independent task lanes concurrently in isolated working copies, then merges each lane cleanly into the main workspace after `validator` passes.
> 3. **Role-Based Model Tiering:** Runs `monitor` on the lightest `Low` model; runs `builder` & `validator` on `Medium`/`High` by default, escalating to `High`/`XHigh` only for high-risk concurrency/security tasks (e.g., `T-412`).
>
> **Language Rules:**
> - **Internal swarm board** (briefs, handoffs, error tickets, `plan.json`): **English**.
> - **User replies:** user's language (Vietnamese when user writes in Vietnamese).
> - **Repository docs:** preserve `progress.md` Dashboard & Session Log in Vietnamese.

---

## Phase 4 Parallel Execution Wave Map (`T-405`..`T-417`)

When the user requests a multi-task range or wave, schedule independent lanes in parallel (max **2 concurrent lanes**):

| Wave | Lane A (`workspace:"share"`) | Lane B (`workspace:"share"`) | Merge / Sync Point |
| :--- | :--- | :--- | :--- |
| **Wave 1** | `T-405` (`ShoppingPlansModule`) → `T-406` (`POST /orders { shoppingPlanId }`) | `T-410` (`CareScheduleService` + `CarePlansModule`) | Merge both into main (`src/app.module.ts` trivial merge) |
| **Wave 2** | `T-407` → `T-408` → `T-409` (`mcp-server/` standalone) | `T-412` (`OrdersModule` Agent COD + `AGENT_ORDER_PLACED`) *(escalate to High/XHigh)* | Zero file overlap (`mcp-server/` vs `src/modules/orders/`) |
| **Wave 3** | `T-411` (MCP Care Tools) → `T-413` (MCP Order Tools) → `T-414` (`/llms.txt`, Docker, Swagger) | *(sequential — single lane on `workspace:"inherit"`)* | OpenAPI types synced |
| **Wave 4** | `T-415` (`frontend/` Phase 4 pages) | `T-416` (`test/*.e2e-spec.ts` `IT-05`..`IT-08`) | Zero file overlap (`frontend/` vs `test/`) |
| **Wave 5** | `T-417` (`README.md`, Full Regression, Coverage Gate & Fresh Docker Build) | *(single lane on `workspace:"inherit"`)* | M4 Acceptance |

---

## 6-Step Orchestration Workflow

### Step 1 — Pre-flight, DAG Resolution & Model Selection

1. Read `progress.md` (**ONLY `StartLine: 1, EndLine: 65`**) and `docs/planning/task.md`.
2. Resolve the target task(s) into either:
   - **Single lane** (`workspace:"inherit"`): 1 task or a strictly dependent sequential chain.
   - **2 parallel lanes** (`workspace:"share"`): 2 independent branches whose `Depends on` are already `[x]` (e.g., `T-405..T-406` // `T-410`).
3. Verify prerequisites:
   - Any unmet external `Depends on` → **stop and ask the user**.
   - Any target task already `[x]` → **stop and ask the user** before re-running.
4. Call `swarm{action:"models"}` (when starting a new swarm) to pick exact available model IDs:
   - `monitor`: lightest `Low` model (e.g., `Gemini Neon (Low)` / `Gemini Helium (Low)`).
   - `builder` & `validator`: `Medium` (or `High`) for standard CRUD/UI/MCP tasks; `High`/`XHigh` for high-risk concurrency/security tasks (`T-412`, auth/locking/payments).

### Step 2 — Spawn Workers & Write `plan.json`

1. Load `swarm_pane` skill before adding the first worker (never add a `narrator`).
2. Call `swarm{action:"title", title:"..."}`.
3. Add `monitor` once per swarm (on `Low` model, `workspace:"inherit"`). **Never kill `monitor`.**
4. Read [references/worker-briefs.md](./references/worker-briefs.md) for `builder-<slug>`, `validator-<slug>`, and `plan.json` templates.
5. For each active lane (`<TASK_ID>`, lowercase `<slug>` e.g. `t405`):
   - **Single-lane mode:** `workspace:"inherit"`.
   - **2-lane parallel mode:** spawn `builder-<slug>` with `workspace:"share"` and `validator-<slug>` with `workspace:"inherit"`? **NO — IMPORTANT:** `validator-<slug>` must inspect the exact files edited by `builder-<slug>`! Therefore, in 2-lane parallel mode, spawn **`validator-<slug>` with `workspace:"inherit"` ONLY AFTER merging**, OR better: have `builder-<slug>` run in `workspace:"share"` and when `builder-<slug>` posts `[done]`, Coordinator either:
     - **Option A (Recommended — Zero-conflict full isolation):** Run `builder-<slug>` + `validator-<slug>` sequentially inside the lane's `workspace:"share"`? Note: each `swarm{action:"add", workspace:"share"}` creates a *separate* working copy, so two separate `add` calls with `workspace:"share"` do NOT share files with each other!
     - **Therefore (Mandatory `workspace:"share"` Rule):**
       - In **2-lane parallel mode**, spawn **`builder-<slugA>`** (`workspace:"share"`) and **`builder-<slugB>`** (`workspace:"share"`) in parallel!
       - As soon as either `builder-<slug>` finishes and posts `@coordinator [done]` (reporting its branch/workspace path and verification outputs), Coordinator **merges/integrates** that lane's changes into the main workspace, **kills** that `builder` only AFTER confirming changes are landed (see Gate D in [references/special-task-gates.md](./references/special-task-gates.md)), and immediately spawns **`validator-<slug>`** on `workspace:"inherit"` to run the full 6-angle 0-Critical audit on the main workspace!
       - If `validator-<slug>` finds any `ERR-<TASK>-*` defect, Coordinator spawns/reuses a fixer (`builder-<slug>-fix` on `workspace:"inherit"`) or routes to `builder` before closing the task.
       - In **single-lane mode** (`workspace:"inherit"`), spawn `validator-<slug>` FIRST (parks immediately), then `builder-<slug>` LAST so `builder` → `validator` runs peer-to-peer with zero coordinator turns!
6. Write `<appData>/brain/<conversation-id>/.system_generated/swarm/plan.json`.
7. **On the initial swarm creation turn only:** end your reply with the verbatim `open_board` string and end the turn.

### Step 3 — Peer-to-Peer Error Loop (`ERR-<TASK>-*`)

Load [references/error-loop-protocol.md](./references/error-loop-protocol.md) when inspecting or intervening in an error loop.

1. **Single-lane flow:** `builder-<slug>` → `@validator-<slug>` → `@coordinator [done]`.
2. **Error-loop:** On any `Critical`, `Gate`/`Build`/`Lint`/`Format`/`Coverage` fail, or concrete `Threat`/`Minor` bug/spec mismatch/missing test → `validator-<slug>` posts `@builder-<slug> [error-loop #N]` with `ERR-<TASK>-VAL-<ANGLE>-<NNN>` tickets → `builder-<slug>` fixes & re-verifies → `@validator-<slug> [done]`.
3. **Loop Safety Cap:** Stop and post `@coordinator [blocked]` if the **same error code repeats > 3 rounds**, or **total fix rounds for one task exceed 5**, or a spec conflict arises.
4. **Quota / Stall:** On `@coordinator [stall]` or quota warning, call `swarm{action:"model", ...}` to switch a waiting/stopped worker to an available model (never kill & re-add; never reply to `monitor` on the board).

### Step 4 — Special Gates (`npm install`, DB/E2E, Docker, Lane Merge)

Load [references/special-task-gates.md](./references/special-task-gates.md) for:
- **Gate A (`npm install`):** `builder` stops at `@coordinator [blocked]` with exact command; Coordinator gets user approval before authorizing `npm.cmd install`.
- **Gate B (PostgreSQL / E2E / Migration):** Read-only `SELECT 1` probe before `test:e2e` or `migration:run`/`revert`.
- **Gate C (Destructive Docker `-v`):** Always confirm with user before `docker compose down -v`.
- **Gate D (Parallel Lane Merge):** Integrate `workspace:"share"` changes cleanly into main workspace BEFORE killing the `builder` worker!

### Step 5 — Post-Task State Update & Wave Continuation

When `validator-<slug>` posts `@coordinator [done]` (0 Critical, 0 actionable Threat/Minor, and DB/E2E passed if required by AC):

1. Mark `[x]` in `docs/planning/task.md`.
2. Update Live Status Dashboard & prepend Session Log (Vietnamese) in `progress.md`.
3. If more tasks remain in the chain/wave: `kill` the finished task's workers (keep `monitor`), advance to the next task or wave (Step 2).

### Step 6 — Session Completion & Handoff

When the final task completes:
1. Post a single line `[done] <short summary>` (NO `@`) on the board so `monitor` goes quiet.
2. Keep final task's workers in `waiting` state and keep `monitor` alive.
3. **Never run `git add` / `git commit` / `git push` automatically** unless the user explicitly approves. Summarize observed metrics and propose atomic Conventional Commit(s).

---

## Hard Prohibitions

- Coordinator must not write business/test code directly (except resolving trivial merge conflicts like `src/app.module.ts` when integrating parallel `workspace:"share"` lanes, and updating `task.md`/`progress.md`).
- Never install packages, run `docker compose down -v`, or run `git add`/`commit`/`push` without explicit user approval.
- Never weaken test assertions, exclude business files from `collectCoverageFrom`, or fabricate verification metrics.
- Never kill `monitor`; never reuse a killed worker name (append `-r2` if respawning).
- Never kill a `workspace:"share"` worker BEFORE integrating its edits into the main workspace (killing deletes its share workspace!).
