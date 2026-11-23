# Post-commit deep review

> Size budget: 4 KB.
> Historical filename retained for existing links. Owner policy, 2026-11-09:
> commit first; review and test afterward; enforce acceptance before push.

A complete implementation is committed promptly. Only committed revisions enter
review and testing. No review rounds in worktrees: inspect the named commit and
its consumers directly. Use a temporary source archive for isolated test execution
when necessary; remove it afterward.

The implementing agent reviews its own committed task or coherent batch.
Cross-agent review is optional unless explicitly required; never label self-review
independent. Read every constituent diff and consumers, trace a complete path, and check
authorization, tenant isolation, idempotency, partial failure, wiring and tests.
Give reviewers the acceptance and revision rather than the author's conclusion.
Collect all severities in one round. Fix findings in follow-up commits and request
a short fix confirmation instead of repeating the whole review.

A commit passing static checks can still contain privilege escalation or expose a
credential. Post-commit review examines that risk after the checkpoint is durable
and before anyone publishes it. Local history is allowed to contain pending review;
publication is not.

Every outgoing commit needs post-commit verification and review, individually or
within an exact accepted batch. Required full suites run on the integrated final
code batch, not each internal commit. Confirm affected corrections without
repeating unchanged review or tests. Preserve explicit project review requirements.
Follow the [agent-neutral protocol](../common/review-proof-protocol.md).
