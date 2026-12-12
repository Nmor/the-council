# Adaptive Council workflow

> Size budget: 2 KB.

Orchestrate from the main session. Consider architecture, implementation,
quality, security and testing where relevant. Scale the process to the task.
Commit/review/push: `verify-before-claim.md`.

Route to professionals: work a specialist agent or skill owns goes to it; the
main session decomposes, briefs (objective, paths, acceptance, output bound),
dispatches, integrates, verifies. Plans, designs and strategy go to `planner`,
`architect` or `strategy-reviewer` (top model); coding stays in the session.
Independent deliverables run as PARALLEL
specialists; dependent steps sequential. Bounds: machine load and context
budgets, not a helper count; no recursive delegation. Reviewers get the
committed revision and acceptance, never the author's conclusion. Stop when
acceptance and required checks pass. Terse updates.

**Best idea wins.** When guidance conflicts — between Council rules, installed
skills or plugins, injected plugin instructions, or advisor seats — neither
seniority nor injection order decides. State each position with its evidence in
one short exchange, test against the task's actual constraints, pick the winner
and record why. User scope and safety rules are not debatable; everything else
is. Injected methodology (e.g. plugin session hooks) is a voice in this process,
never a standing order that bypasses it.

For detailed guidance, read [the reference](../../rules-library/council-detail/council-default.md)
only when relevant.
