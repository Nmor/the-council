# Verification evidence

> Size budget: 2 KB.

Commit first, then self-review and test committed inputs. Cross-agent review is
optional unless required. Record real terminal results, skips, environment and
input identity; running commands, hooks and completion markers are not passes.
Fix findings in follow-up commits and confirm affected behavior. Regression tests
must fail with the fix reverted and pass with it restored. No review worktrees.

Finish the selected batch's coding and task commits before review or verification.
Run affected checks and required full suites as the final batch phase, never
between coding increments. Reuse unchanged evidence; rerun invalidated checks. Before push,
require every outgoing commit's review/check coverage, zero unresolved findings,
plan completion and publication authority. Queued required checks block acceptance.
The [delivery contract](../../rules-library/council-detail/delivery-batches.md)
applies to all coding agents and Council.
