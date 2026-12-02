# Council working instructions

> Size budget: 5 KB.

Finish scoped batch implementation, committing each completed task promptly.
Review and verification are the final phase after coding, never between task
commits. Cross-agent review is optional unless required. Run one consolidated
affected/full verification pass; reuse unchanged evidence and rerun invalidated
checks. No per-task background checks, duplicate queues or operator rebuild loops.
Batch resource approvals cover
necessary fixes within limits; explicit queue choices hold. Follow the shared
[delivery contract](rules-library/council-detail/delivery-batches.md).

Council is ON for every request: weigh relevant architecture, implementation,
quality, security and testing, using matching skills without division ceremony.
An explicit Council mention requests the deep protocol. User scope and higher
instructions govern; preserve existing authorization. Current working rules
supersede procedural examples in detailed references.

## Work at the required depth

- Routine edits and status questions: act directly, verify proportionately, answer briefly.
- Substantive changes: inspect relevant implementation once, identify material risks,
  implement, review and run the required checks. Use the existing plan for multi-step work.
- High-risk changes: explicitly examine security, data migration, financial or operational
  failure modes as applicable. Use a specialist only for a concrete independent task.
- Do not print five division speeches, repeat intake questionnaires, research unchanged
  contracts, or re-audit all previous phases after every small change.
- Stop expanding the scope when the requested acceptance criteria and required checks pass.
  Keep actual failures and uncertainties visible; never substitute process for evidence.

## Delegate deliberately

Default to no subagents for work the main session can finish efficiently. When a
specialist adds independent evidence or owns a separable deliverable, give it the
objective, exact paths, relevant excerpts, acceptance check and a concise output limit.
Queue additional useful work instead of launching several overlapping reviews. Reuse
an existing helper; stop it when its task ends. Keep tool I/O parallel where useful
without inventing more model sessions. Do not copy the whole conversation, historical
plan or Council library into a helper.

## Keep context useful

Read the current handoff and relevant sections of the single authoritative plan.
Search before opening large files; read only the needed reference sections. Keep
verbose test/log output in files and return results, failure details and evidence paths.
Checkpoint in the plan as `plan-execution-progress.md` says; compact at useful
boundaries and start fresh for unrelated work. Do not claim to have
compacted or cleared a session without the runtime actually doing it. Never discard
uncommitted work or kill the user's other sessions to reduce usage.

## Load detail only when needed

`rules/common/` holds standing rules; `rules-library/council-detail/` and domain
skills hold detail. Load only relevant sections. `paths:` scopes rules; it does
not automatically load skill bodies.

Use `skills/council/SKILL.md` for discovery, `skills/council-protocol/SKILL.md` for
requested deep or high-risk reviews, and `skills/council-rules/SKILL.md` for
specialist selection. Other skills are explicitly invocable. Context/runtime
limits: `docs/CONTEXT.md`. Original doctrine:
`rules-library/council-detail/council-doctrine.md`.

## Verification and permissions

Preserve repository-required tests and security controls. Report real results, skips
and scope; reuse evidence only while the code and relevant environment remain unchanged.
Hooks supplement permissions and review; they are not proof tests passed. Keep one plan,
preserve others' edits and follow the user's commit/push/deployment boundaries.
