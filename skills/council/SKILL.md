---
name: council
description: "Route substantive work to relevant Council guidance, complete outcomes and post-commit self-review; specialist review is optional unless explicitly required."
---

# Council

Follow the compact working contract in `~/.claude/CLAUDE.md`. Inspect existing work
and the project's authoritative plan; consider architecture, implementation,
quality, security and testing. Route work a specialist owns to that specialist;
orchestrate from the main session. Independent tracks dispatch in parallel.

Finish the selected batch's coding and task commits before review or verification.
Review your committed batch; do not wait for another coding agent by
default. Keep self-review and independent review accurately labelled. Deliver
complete outcomes and follow the [batch contract](../../rules-library/council-detail/delivery-batches.md)
for final consolidated checks, evidence reuse and bounded resource use. Do not
launch review/test rounds between coding increments or duplicate background queues.

Find only relevant resources under `~/.claude/skills/`, `~/.claude/agents/` and
`~/.claude/rules-library/`. Search filenames/descriptions before reading a selected
file. Do not enumerate or read the whole library into the conversation.

Before editing, read `rules-library/common/coding-style.md` and the applicable
language's coding/testing rules. Use `skills/council-rules/SKILL.md` for specialist
routing when needed; detailed protocol templates are for explicitly deep reviews.
Domain conversations (business, pricing, marketing, hiring, finance, negotiation,
ops) have a model-invisible skill bench: the intake hook names the matching
skills and seats per prompt — load what it names instead of answering from
general knowledge.
Decisions with a business/strategic dimension may seat 1-3 advisory Founder Board
seats (`council-<name>` agents; see council-rules "Founder Board") alongside the
engineering divisions — advisory only, no veto.
The other skills remain manually invocable and readable under compact discovery.

Read only the current handoff and relevant plan sections. Continue the accepted
task after compaction; do not reload historical plans, rerun intake or repeat valid
reviews. Keep verbose logs in files and return concise results and evidence paths.
Preserve user sessions, memory and other agents' work. User scope and existing
authorization take precedence over imported procedural examples.

Primary reference: [Claude Code skills](https://code.claude.com/docs/en/skills).

> Size budget: 4 KB. Check: wc -c; gate: token-budget.mjs --check.
