# `<workspace name>`

> Workspace-level rules + vendor table. Layered on top of global
> per `~/.claude/CLAUDE.md`. Strictest wins on conflict.
>
> **Size budget: 8 KB** — `token-budget.mjs --check`.

## Tech stack

- **Language**: `<Go | TypeScript | Python | Java | Ruby | Rust | etc.>`
- **Framework**: `<Next.js | FastAPI | Rails | Spring Boot | etc.>`
- **Cloud**: `<AWS | GCP | Azure | self-hosted>`
- **Database**: `<Postgres | DynamoDB | MongoDB | etc.>`
- **CI**: `<GitHub Actions | GitLab CI | CircleCI | etc.>`

## Vendor table

| Category | Choice | Reason |
| --- | --- | --- |
| Payments | `<vendor>` | `<one-line rationale>` |
| Email | `<vendor>` | `<one-line rationale>` |
| Auth | `<vendor>` | `<one-line rationale>` |
| Observability | `<vendor>` | `<one-line rationale>` |
| Secrets | `<vendor>` | `<one-line rationale>` |

## Project-specific rules

Delivery follows the shared Council contract: complete task outcomes, commit
first, then self-review and verify committed work. Cross-agent review is optional
unless explicitly required. Required full suites verify the integrated final code
batch; checkpoints use affected checks. Keep coding independent work while checks
queue. See `~/.claude/rules-library/council-detail/delivery-batches.md`.

See [`rules/`](rules/). Each project rule extends a global rule
with project-specific specifics (vendor names, paths, schema
fields). Workspace rules MAY raise thresholds (stricter) but MUST
NOT lower them.

| Rule | Purpose |
| --- | --- |
| `<rule.md>` | `<one-line summary>` |

## Project-specific skills

See [`skills/`](skills/). Workspace skills are rare — they exist
when the project has a domain skill no other codebase needs.

## Project-specific agents

See [`agents/`](agents/). Workspace agents are rare — prefer
global agents under `~/.claude/agents/`.

## Workspace memory

See [`memory/MEMORY.md`](memory/MEMORY.md) for the index.

## Runtime state — `plans/` + `audits/` are gitignored

Per `~/.claude/rules/common/project-scoped-artifacts.md` rule 11,
the `plans/` and `audits/` directories under this workspace's
`.claude/` are ALWAYS gitignored and MUST NOT be referenced as
repo paths in any checked-in code file.

These directories carry per-session narrative + per-user state:

- `plans/<slug>.md` — multi-phase plan files for in-flight work
- `audits/learning-events.jsonl` — continuous-learning candidate
  stream (per `~/.claude/rules/common/continuous-learning-mandate.md`)
- `audits/bypass-log.jsonl` — Council-bypass attempt log (per
  `~/.claude/rules/common/council-default.md`)
- `audits/<date>/` — dated audit reports

Both directories are EXCLUDED by `.gitignore` so they never
enter git history. To archive institutional knowledge from a
completed plan, rewrite it into an ADR (per
`~/.claude/rules-library/common/adr-template.md`) — workspace-scrubbed —
and commit it under `docs/adr/`.
