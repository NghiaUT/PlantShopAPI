# Special Task Gates (Package Install, PostgreSQL/E2E & Docker)

Standard rules for handling special gates on tasks that require installing external packages or running against a real DB/Docker environment (`T-209`, `T-302`, `T-303`, `T-304`, `T-306`, ...).

---

## Gate A — Installing New Packages (`npm install`)

Applies when `scaffolder-<slug>` detects a task needs a package not yet in `package.json` (e.g., `google-auth-library` in `T-302`, `nodemailer` in `T-303`):

1. `scaffolder-<slug>` **must not** edit `package.json` or run `npm install`. Instead, it posts `@coordinator [blocked]` with the package list, `npm install ...` command, and `ADR`/spec rationale.
2. Coordinator stops and asks the user for installation approval.
3. After user approval:
   - Coordinator posts to `@implementer-<slug>` listing the approved packages, authorizing `npm.cmd install ...`, and resuming implementation.
   - If the user declines or prefers to install manually: remain paused until the user confirms completion.

---

## Gate B — PostgreSQL Connectivity Probe & E2E Execution (`T-209`, `T-304`, `T-306`)

Triggered only when the task's `Acceptance Criteria` require running Integration/E2E tests against a real PostgreSQL instance, and **only after** `validator-<slug>` passes static checks (`format:check`, `lint`, `build`, `test:cov >= 70%`) and all 6 audit angles with `0` actionable defects.

### 1. Read-Only DB Connectivity Probe (Windows PowerShell)

Matches the `.env.test` / `.env` loading order of `test/utils/e2e-test-app.helper.ts`, 3-second timeout, zero writes:

```powershell
node -e "const fs=require('fs'),path=require('path'),dotenv=require('dotenv'),{Client}=require('pg');const p=['.env.test','.env'].map(f=>path.resolve(f)).find(f=>fs.existsSync(f));if(p)dotenv.config({path:p,quiet:true});const url=process.env.DATABASE_URL;if(!url){console.error('MISSING_DATABASE_URL');process.exit(2);}const c=new Client({connectionString:url,connectionTimeoutMillis:3000});c.connect().then(()=>c.query('SELECT 1')).then(()=>{console.log('DB_OK');return c.end();}).catch(e=>{console.error('DB_ERR:',e.message);process.exit(1);});"
```

### 2. Outcome Branching

- **Exit code `0` (`DB_OK`):**
  - `validator-<slug>` runs `npm.cmd run test:e2e`.
  - If **Pass:** include verbatim metrics (`Test Suites`, `Tests`, elapsed time) in the `[done]` report to `@coordinator`; Coordinator updates `progress.md` + marks `[x]` in `docs/planning/task.md`.
  - If **Fail:** diagnose root cause:
    - Bug in `src/` → create `ERR-<TASK>-E2E-<NNN>` and route to `@implementer-<slug> [error-loop]`.
    - Bug strictly in `test/*.e2e-spec.ts` → create `ERR-<TASK>-E2E-<NNN>` and route to `@tester-<slug> [error-loop]`.
- **Exit code `!= 0` (`MISSING_DATABASE_URL` or `DB_ERR`):**
  - **Do not** start Docker automatically and **do not** mark `[x]`.
  - `validator-<slug>` posts `@coordinator [blocked]` with the DB connection error.
  - Coordinator stops and asks the user to start PostgreSQL/Docker (e.g., `docker compose up -d postgres`) and confirm before running `npm.cmd run test:e2e`.

---

## Gate C — Destructive Docker Reset Command (`docker compose down -v && docker compose up --build`, e.g., `T-306`)

- Because `-v` wipes all local PostgreSQL data volumes, **always stop and ask the user for confirmation** before running it, or let the user run it manually and confirm `/health` passes before marking `T-306` as `[x]`.
