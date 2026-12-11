# Session hygiene

> Size budget: 1.5 KB.

Every turn re-reads all a session holds, so long sessions are the largest drain on the
account. One task per session: at a task boundary, checkpoint the plan's handoff and
commits, then ask the owner in one line to `/clear` (Codex: a new thread) and give the
line to paste after it. Before an idle stretch, suggest `/compact`. Hooks can't run
either; `session-hygiene.js` says when they would help.

A compaction keeps what continues the work at the same standard and drops what can be
re-read; the PreCompact brief tells the summary which is which. After one, read only the
plan's current handoff, not the whole plan or the library again.

Name a model when spawning a built-in agent: haiku for lookups, sonnet for routine work,
the session's own for research, review, design and decisions; the ladder gate refuses a
built-in spawn without one and resolves names against the models this install has.
`/verify` runs forked on sonnet. Codex roles carry an effort per weight and the owner's
own model picks (`council-models.toml`).
