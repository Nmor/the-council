# Deliver complete outcomes

> **Size budget: 8 KB** — `token-budget.mjs --check`.

This shared contract applies to Claude, Codex and other coding agents. The owner
policy of 2026-12-02 puts verification last, after the selected batch is built and
committed. It supersedes per-task verification during coding. Security, required tests,
honest evidence and publication authorization remain mandatory.

## Finish the feature

The delivery unit is an accepted user outcome, such as a complete existing task
ID, not a helper, endpoint, document or individual commit. Map affected consumers,
wiring, UI states, permissions, migration, documentation and failure paths before
implementation. Keep these as internal steps under that outcome. Split only at a
real independent outcome, ownership, authorization or unresolved design boundary.
Do not rename five implementation steps as five completed tasks.

Commit completed scoped implementation promptly, one task per commit; follow-up
commits may complete or correct the same task. A batch can collect a coherent set
of these commits without squashing or rewriting published history. A checkpoint
is not a reason to yield. Finish the selected batch's scoped implementation before
starting its review or verification. Do not interleave coding increments with
builds, tests, lint, security scans or review rounds. A commit queues acceptance
work in the plan; it does not automatically launch a check process.

## Review after committing

The implementing agent reviews its own committed changes and affected consumers
against the plan and acceptance, including security and failure behavior. Record
this honestly as `review_mode: self` with the agent's actual identity. Codex can
review Codex's work; the same applies to Claude, Gemini, Grok and other agents.
Completion does not wait for another coding agent by default. An external or
independent review is optional unless the owner or an applicable project policy
explicitly requires it; record that requirement rather than invent one. Do not
describe self-review as independent review or fabricate reviewer identities.

Review one coherent committed task or batch, all constituent diffs and consumers,
not only its final aggregate diff: a later revert can hide a risky intermediate
change. Report all severities together. Fix related findings in one follow-up
pass. Confirm the fixes and affected seams, widening review when new evidence
shows wider impact. Keep unresolved findings explicit; none may be published.

## Verify the integrated batch

After implementation is complete, freeze the committed batch and run one coherent
review plus affected tests, strict lint, security checks and required full suites
as the final phase. Do not run verification after every task or helper commit. A
necessary correction reruns checks whose inputs or behavior it invalidates; an
unrelated docs change does not restart backend coverage. Existing required suite,
coverage and runtime acceptance criteria are preserved. A required full run that
is queued or blocked is not a pass or an accepted task.

Reuse evidence only with its actual revision, command, result and relevant input
identity. Include dependency/configuration/generator changes in that identity;
when uncertain, rerun the affected check. Keep successful code evidence bound to
its code commit; later docs-only commits can have separate docs evidence. Do not
relabel old results as tests of a new tree. A batch receipt binds the full commit
range and final tree, and cannot approve later unreviewed descendants.

Use one shared heavy-test slot across agents/IDEs. Record its PID, owner, batch,
command and limits in the existing plan; inspect the process before claiming or
reclaiming it. Never kill another agent's run. Do not launch duplicate queued runs
or repeatedly rebuild test operators while the selected batch is still changing.
Reuse existing runners and fixtures. An owner-approved bounded exception covers
the named batch and necessary fixes within the approved limits; it is not tied
to one SHA. Recheck resource conditions before each run. A change of batch, hard
limit, authorization or the owner's explicit queue choice needs a fresh decision.

## Close without expanding scope

Freeze observable acceptance before the build. Fix discovered defects needed for
that acceptance; record optional enhancements separately. Mark the outcome done
once the agreed implementation, review and required tests pass. Track committed,
review-pending, test-pending, accepted, pushed and deployed separately. Neither a
receipt nor a local acceptance claim grants push, merge, deployment or spend.

Report completed user outcomes, material blockers and the next action. Keep
commit inventories and detailed logs in the existing plan. Avoid repeated tiny
milestone reports and asking the owner to say “next” for already authorized work.

See the [proof protocol](../common/review-proof-protocol.md) for batch receipts and
the [resource rules](resource-discipline.md) for hard limits and cleanup.
