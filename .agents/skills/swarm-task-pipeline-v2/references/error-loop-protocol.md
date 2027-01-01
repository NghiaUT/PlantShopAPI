# Error Loop Protocol & Board Discipline (v2 — 2-Agent)

Streamlined error-fix loop protocol for the 2-agent (`builder` → `validator`) pipeline.

---

## 1. Error Code Convention (`ERR-<TASK>-<SOURCE>-<NNN>`)

| Discovery Source | Error Code Format | Example |
| :--- | :--- | :--- |
| **Validator** (6 scan angles or Gate/Build/Lint/Format/Coverage failure) | `ERR-<TASK>-VAL-<ANGLE>-<NNN>` (`<ANGLE>` ∈ `GATE`, `BUILD`, `AC`, `SEC`, `CONC`, `VAL`, `DATA`, `TEST`) | `ERR-T405-VAL-SEC-001`, `ERR-T405-VAL-TEST-002` |
| **E2E / DB Gate** (Integration/E2E or Migration failure on live PostgreSQL) | `ERR-<TASK>-E2E-<NNN>` | `ERR-T416-E2E-001` |

---

## 2. Mandatory Error Ticket Structure

```text
@<target-worker> [error-loop #<round>] <count> issue(s) to fix for <TASK_ID>:
- Code: ERR-<TASK>-<SOURCE>-<NNN> | Severity: Critical/Threat/Minor | Location: <file:line>
  - Expected by spec: <FR/BR/NFR/ADR/API/Test Plan ref>
  - Actual: <wrong behavior or failing test/lint/build output>
  - Minimal fix hint: <smallest spec-compliant fix>
```

---

## 3. Classification & Routing Matrix

| Finding Type | Triggers Loop? | Target |
| :--- | :---: | :--- |
| Missing file, leftover `TODO` / `Not implemented` / `it.todo` | Yes | `@builder-<slug>` |
| `format:check`, `lint`, `tsc --noEmit`, `build`, or `test:cov < 70%` fail | Yes | `@builder-<slug>` |
| Any `Critical` in any angle (`AC`, `SEC`, `CONC`, `VAL`, `DATA`, `TEST`) | Yes | `@builder-<slug>` |
| `Threat` / `Minor` that is a concrete bug, spec mismatch, or missing test case | Yes | `@builder-<slug>` |
| `Info` or style preference | **No** | Record in final report |
| Spec conflict / unmet `Depends on` / business ambiguity | **Stop** | `@coordinator [blocked]` |

*(In parallel 2-lane mode where `builder-<slug>` was already killed after merging its share workspace, `validator-<slug>` posts `@coordinator [error-loop #N]` and Coordinator spawns a fresh `builder-<slug>-fix` on `workspace:"inherit"` to apply the fix and hand back to `@validator-<slug>`.)*

---

## 4. Loop Safety Cap & Board Discipline

1. **Per-error-code cap:** Same error code repeats across **> 3 rounds** → STOP and post `@coordinator [blocked]`.
2. **Per-task cap:** Total `[error-loop]` rounds for one task exceed **5** → STOP and post `@coordinator [blocked]`.
3. **Never weaken tests** to bypass `src/` bugs.
4. **Tag only the next acting peer**; cite `#seq`; wrap abstract `` `@mention` `` placeholders in backticks inside `brief` strings.
