# Error Loop Protocol & Board Discipline

Error-fix loop protocol and shared message board discipline (designed repo-agnostically so it can be reused as a Global Template).

---

## 1. Error Code Convention (`ERR-<TASK>-<SOURCE>-<NNN>`)

| Discovery Source | Error Code Format | Example |
| :--- | :--- | :--- |
| **Tester** (Pre-flight finds leftover `TODO`/`Not implemented`, or spec-compliant unit test fails due to `src/` bug) | `ERR-<TASK>-TEST-<NNN>` | `ERR-T207-TEST-001` |
| **Validator** (6 scan angles or Gate/Build/Lint/Coverage failure) | `ERR-<TASK>-VAL-<ANGLE>-<NNN>` (`<ANGLE>` ∈ `GATE`, `BUILD`, `AC`, `SEC`, `CONC`, `VAL`, `DATA`, `TEST`) | `ERR-T207-VAL-SEC-001`, `ERR-T207-VAL-TEST-002` |
| **E2E Gate** (Integration/E2E test fails when DB is reachable) | `ERR-<TASK>-E2E-<NNN>` | `ERR-T209-E2E-001` |

---

## 2. Mandatory Error Ticket Structure

Whenever routing errors back to `implementer` or `tester`, the post **must** follow this exact structure:

```text
@<target-worker> [error-loop #<round>] <count> issue(s) to fix for <TASK_ID>:
- Code: ERR-<TASK>-<SOURCE>-<NNN> | Severity: Critical/Threat/Minor | Location: <file:line>
  - Expected by spec: <FR/BR/NFR/ADR/API/Test Plan ref>
  - Actual: <wrong behavior or failing test/lint/build output>
  - Minimal fix hint: <smallest spec-compliant fix>
```

---

## 3. Classification & Routing Matrix

| Finding Type | Triggers Loop? | Target Worker | Notes |
| :--- | :---: | :--- | :--- |
| Missing file, leftover `TODO` / `Not implemented` / `it.todo` | Yes | `@implementer-<slug>` (if in `src/`) or `@tester-<slug>` (if only `it.todo` remains in tests) | Blocks immediately at Gate |
| `format:check`, `lint`, `build`, or `test:cov < 70%` failure | Yes | `@implementer-<slug>` (or `@tester-<slug>` if only test formatting/lint failed) | Include exact command output |
| Any `Critical` in any angle (`AC`, `SEC`, `CONC`, `VAL`, `DATA`, `TEST`) | Yes | `@implementer-<slug>` if ≥ 1 defect touches `src/`; `@tester-<slug>` if 100% of defects are in tests | Any `src/` edit must re-run `implementer -> tester -> validator` |
| `Threat` / `Minor` that is a concrete logic bug, spec mismatch, or missing test case | Yes | Same routing as above (`@implementer-<slug>` or `@tester-<slug>`) | Must show concrete input X -> wrong outcome Y |
| `Info` or style preference | **No** | Record in final report | Do not trigger extra loop rounds |
| Spec conflict between docs / unmet `Depends on` / business ambiguity | **Stop immediately** | `@coordinator [blocked]` | Never guess |

---

## 4. Loop Safety Cap

1. **Per-error-code cap:** If the **same error code** (or same root cause) repeats across **> 3 fix rounds** without resolution → worker or coordinator **stops immediately** and posts `@coordinator [blocked]` with `#seq` history.
2. **Per-task cap:** If total `[error-loop]` rounds for **one task exceed 5** → **stop immediately** and post `@coordinator [blocked]` for user intervention.
3. **Never weaken tests:** When `tester` or `validator` finds `src/` diverging from the spec, keep the spec-compliant assertion intact and route the error to `implementer`.

---

## 5. Message Board Communication Discipline

- **Tag only the next acting peer:** `@name` is a wakeup doorbell costing a turn. Never CC `@coordinator` on intermediate handoffs; tag `@coordinator` only on `[blocked]` or final `validator` `[done]`.
- **Cite `#seq`:** Reference earlier posts by sequence number (`#6`, `#8`) instead of copy-pasting long reports.
- **Clear status prefixes:** Start handoffs with `[done]`, `[error-loop #N]`, or `[blocked]`.
- **Avoid `swarm add` errors:** Inside `brief`, always wrap abstract `` `@mention` `` placeholders in backticks; use bare `@name` only for real roster members.
