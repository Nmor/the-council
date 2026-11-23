# Verification evidence

> Size budget: 2 KB.

Commit the completed implementation first. Review and run required tests afterward
against that exact committed revision. Never claim reviewed, tested or done merely
because a local commit exists. Inspect terminal status, failures and skips; bind
evidence to the commit, inputs and environment. A running command is not a pass.

Fix failures in follow-up commits, then recheck affected behavior and confirm fixes.
A regression test proves itself red-green: with the fix reverted it MUST fail,
restored it passes — a test never seen failing proves nothing.
The implementing agent reviews its own committed work; another coding agent's
review is optional unless explicitly required by the owner/project. Label
self-review accurately. Review the coherent task/batch, collect all findings in
one pass, then confirm corrections. Run affected checks at checkpoints and
required full suites on the integrated final code batch, not every commit.
Reuse valid evidence for unchanged inputs; rerun invalidated checks. Do not create review worktrees.
Hooks and agent-completion markers are not proof that tests or reviews passed.

Before any push, require review and required checks covering every outgoing
commit (individually or in a bound batch), no unresolved findings, plan completion
and explicit publication authority. A queued required check still blocks acceptance.
The same contract governs every coding agent and Council.

[Complete-outcome workflow](../../rules-library/council-detail/delivery-batches.md).
