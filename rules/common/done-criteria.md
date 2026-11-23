# Completion criteria

> Size budget: 2 KB.

The commit-review-test-push contract is defined once in `verify-before-claim.md`.

Distinguish built, committed, reviewed, tested, integrated and deployed — claim
only the levels actually reached.

Review scope: report every CRITICAL, HIGH, MEDIUM and LOW finding in one round.
The implementing agent reviews its committed code, consumers and relevant
security risks. Self-review is sufficient by default; cross-agent review is
optional unless explicitly required. Never label self-review independent.

Deliver complete task outcomes; checkpoints do not end authorized work. Required
full suites run on the integrated final batch, not every internal commit.
[Batch workflow](../../rules-library/council-detail/delivery-batches.md).

Git's native pre-push hook enforces commit- or batch-bound evidence:
[proof protocol](../../rules-library/common/review-proof-protocol.md);
the commit hooks no longer require review, coverage or tests. Review scope detail:
[deep-review reference](../../rules-library/council-detail/pre-commit-deep-review.md).
