# Special Task Gates (Package Install, DB/E2E, Docker & Parallel Lane Merge)

---

## Gate A — Installing New Packages (`npm install`)

1. `builder-<slug>` **must not** edit `package.json` or run `npm install`. It posts `@coordinator [blocked]` with exact `npm install ...` command and spec rationale.
2. Coordinator asks the user for approval; only after user approval does Coordinator authorize `builder-<slug>` to run `npm.cmd install ...` and continue.

---

## Gate B — PostgreSQL Connectivity Probe & E2E / Migration Execution

Triggered ONLY when task AC explicitly requires live PostgreSQL E2E tests or `migration:run`/`revert`, and ONLY after `validator-<slug>` passes static checks + `test:cov >= 70%` + 6 audit angles with `0` actionable errors.

### Read-Only DB Connectivity Probe (Windows PowerShell)
```powershell
node -e "const fs=require('fs'),path=require('path'),dotenv=require('dotenv'),{Client}=require('pg');const p=['.env.test','.env'].map(f=>path.resolve(f)).find(f=>fs.existsSync(f));if(p)dotenv.config({path:p,quiet:true});const url=process.env.DATABASE_URL;if(!url){console.error('MISSING_DATABASE_URL');process.exit(2);}const c=new Client({connectionString:url,connectionTimeoutMillis:3000});c.connect().then(()=>c.query('SELECT 1')).then(()=>{console.log('DB_OK');return c.end();}).catch(e=>{console.error('DB_ERR:',e.message);process.exit(1);});"
```

- **Exit `0` (`DB_OK`):** `validator-<slug>` runs `npm.cmd run test:e2e` (or `migration:run`/`revert` cycle for migration tasks). On failure, emit `ERR-<TASK>-E2E-<NNN>`.
- **Exit `!= 0`:** Stop and post `@coordinator [blocked]`; do NOT start Docker automatically and do NOT mark `[x]`.

---

## Gate C — Destructive Docker Reset (`docker compose down -v && docker compose up --build`)

Always stop and ask the user for confirmation before running `-v` (wipes local PostgreSQL volumes), or let the user run it manually.

---

## Gate D — Parallel Lane Merge (`workspace:"share"`)

When running 2 independent lanes concurrently via `workspace:"share"`:
1. **NEVER call `swarm{action:"kill"}` on a `workspace:"share"` worker BEFORE integrating its edits** — killing immediately deletes its isolated working copy!
2. When `builder-<slug>` posts `@coordinator [done]` with its share workspace path / git diff:
   - Coordinator inspects the diff/changed files from the share workspace and copies/merges them cleanly into the main workspace (`d:\Desktop\Intern\graduate-project`), resolving any trivial shared wiring (e.g., `src/app.module.ts` imports) without losing edits from the other lane.
   - Verify all intended files exist in the main workspace.
3. Only AFTER confirming all changes are safely landed in the main workspace, `kill` `builder-<slug>` (freeing its share workspace) and spawn `validator-<slug>` on `workspace:"inherit"` to run the full 6-angle 0-Critical audit on the main workspace!
