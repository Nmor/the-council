# Context and session cost

Council uses a short working contract and reads detailed standards on demand.
Correctness, security and required tests still apply; fixed speeches, repeated intake,
recursive reviews and automatic agent fan-out are not substitutes for those checks.

## Defaults

- Do routine work in the main session. Use at most one helper at a time for a concrete
  independent task. Keep its prompt scoped and output concise; no recursive delegation.
- Read the existing plan's current handoff and relevant task sections. Keep the full
  history in that same file; do not inject it into every helper's context.
- Investigate once, implement, verify the changed behavior and finish. Reopen analysis
  when new evidence warrants it. Do not redo valid checks merely because a turn changed.
- Save a compact handoff before compaction. Use a fresh session for unrelated work.
  Compaction itself consumes tokens; avoid repeatedly compacting unchanged material.
- Keep the user's chosen primary model. Model downgrades are not a substitute for
  reducing unnecessary context or delegation. Use smaller helpers only for suitable tasks.

Full rule text and examples remain under `rules-library/council-detail/`. Current
`CLAUDE.md` and short rules govern their procedural interpretation. No automatic `@`
imports pull the detailed library back into startup context.

## Bounded plan reads and recovery

Line limits alone do not bound context: a single plan line can contain a whole log.
Read a named section with a UTF-8 output limit instead:

```bash
python3 scripts/plan-context.py /path/to/plan.md --heading 'Current handoff'
```

The response is at most 8 KB, including metadata. If `next_offset` is present,
continue with `--offset` set to that value; the offset counts Unicode characters.
The installed Codex copy is under `~/.codex/council/resources/scripts/`.
This is a read-only view of the authoritative plan, not a replacement plan.
Keep recovery handoffs to the goal, task state, paths, commits, evidence and next
concrete edit (target 300–600 words). Keep function inventories and investigation
notes in linked artifacts, and fetch only the part needed for the next edit.
These are workflow/output bounds, not a guarantee about compaction frequency.

## Claude

Fresh installs enable auto-compaction at the window tuned by Claude Code for the chosen
model, small workflow guidance, no automatic dynamic workflows, and one level of subagents. Ordinary specialists
remain available. These are session controls, not a global limit on all your open
terminals or apps. Existing runs keep going; the installer does not kill them.

The migration removes an exact numeric `autoCompactWindow: 100000`, including an
explicit personal setting with that value; other explicit windows are preserved.
The 100K target leaves little working space when static instructions, tool definitions
and the compaction buffer are substantial. It no longer asks for manual compaction
after a fixed number of edits. Native auto-compaction stays enabled.
See [Claude's model and compaction configuration](https://code.claude.com/docs/en/model-config#context-window-and-auto-compaction).
Before each compaction the Council's brief tells the summary what to keep (the owner's words, the active
task, decisions, state, unresolved errors) and what to drop (anything that can be re-read), and session hooks
say when to start fresh or compact; see [session hygiene](../rules-library/council-detail/session-hygiene.md).

The Artifact publishing tool is off by default (`enableArtifact: false`); its large
tool definition is unnecessary for ordinary repository work. Existing explicit
Artifact choices in the migrated settings file are preserved. To use publishing,
remove or change every applicable `enableArtifact: false` to `true`, clear any
`disableArtifact: true` or `CLAUDE_CODE_DISABLE_ARTIFACT=1`, and start a fresh session.
A project-level `true` cannot override a global `false`. No published artifacts,
plugins, memory, model choice or effort setting are removed. This option is
documented in [Claude's environment and settings reference](https://code.claude.com/docs/en/env-vars).

The automatic prompt-improver hook is removed from default registration: duplicating
every request and demanding a fresh questionnaire consumed context even on follow-ups.
The prompt-improver skill remains available when clarification is actually needed.

Automatic Council skill discovery now exposes one short `council` router. Other Council
skills use `disable-model-invocation: true`: their full bodies and references stay on
disk, and explicit slash invocation or a targeted file read still works. This removes
their descriptions from automatic discovery. External plugins and personal skills
outside the Council catalog are unchanged. The migration preserves customized Council
skill bodies; unsupported custom flag syntax is refused before any files are changed.

Lifecycle hooks return at most 2,048 UTF-8 bytes of recovery guidance. Startup never
replays a shared session export. Compaction replaces a checkpoint scoped to the project
and session instead of appending to the newest global session file. Resume guidance
points to the active plan and memory index; it does not demand reading full memory or
plan history. The PR-created hook returns only a matched PR link and review command,
never the original Bash payload. Oversized hook input is drained and skipped with a
short diagnostic. Required security and verification hooks remain registered.

The completion gate attributes dirty files by transcript start time. When no
transcript is persisted, it uses the session's Edit/Write markers instead of counting
all pre-existing changes as new work. Proven broken memory references are still
checked after an evidenced edit. Bash-only edits without a transcript or marker
cannot be attributed at Stop; the commit and push gates still enforce their checks.

An existing conversation can retain previously loaded context. After installing the
fix, start a fresh Claude session from the existing plan's current handoff. Do not
delete project memory or session history to recover. If thrashing continues, inspect
`/context` and the last tool result, then use bounded searches and file chunks; project
instructions, external plugins and ordinary tool output can still contribute context.

For an existing installation, preview and apply the additive migration:

```bash
python3 bootstrap/context.py apply --claude-home ~/.claude --dry-run
python3 bootstrap/context.py apply --claude-home ~/.claude
```

It backs up changed files, preserves unrelated settings and local runtime data, and
refuses to overwrite modified managed files. Local-only differences in original
instructions are retained in the private backup for review; the new short contract
keeps the single-plan and project-memory behavior. Start a fresh session to load it.
For an exceptional large workflow, explicitly choose the workflow/model and budget
instead of making every task run that way. `disableWorkflows: false` re-enables dynamic
workflows; do not confuse the small-size guideline with an enforced global agent cap.

The documented workflow concurrency environment limit requires Claude Code 2.1.269+;
it is not applied to older clients. These defaults are intended for Claude Code
2.1.261+, the version used for this migration. The auto-compact window is a target,
not a guarantee that one large tool result cannot temporarily exceed it.
In an already open session, `/autocompact auto` applies the tuned window immediately;
start a fresh session to ensure tool definitions are reloaded. Check for higher-priority project, CLI or environment overrides, especially
`DISABLE_AUTO_COMPACT`, `DISABLE_COMPACT` and `CLAUDE_CODE_AUTO_COMPACT_WINDOW`.
The old `env.autoCompactEnabled` entry was not a supported environment variable;
the migration replaces it with the actual boolean settings key.

## Codex

The native installer now defaults to compact skill discovery: one `council` router,
all source skills/commands/references in the catalog, and all 39 native specialist
roles. This keeps the full library accessible without advertising 153 skill entries
on every request. Full discovery remains an explicit option:

```bash
python3 bootstrap/codex.py install --skill-profile compact
python3 bootstrap/codex.py install --skill-profile full
```

Subsequent installs retain the selected profile. Installations from before profiles
were introduced migrate to compact discovery unless `--skill-profile full` is given.

Apply optional runtime cost controls separately:

```bash
python3 bootstrap/context.py apply --codex-home ~/.codex --dry-run
python3 bootstrap/context.py apply --codex-home ~/.codex
```

This limits concurrent spawned agents to one. It preserves an explicit compaction
window; when none is set, the runtime chooses its model-aware default. It preserves
the primary model, effort and unrelated configuration.
A supported runtime must enforce those settings; instructions alone do not impose a
hard global limit across independently launched sessions. Restart active sessions.

## Restore

```bash
python3 bootstrap/context.py restore --claude-home ~/.claude --dry-run
python3 bootstrap/context.py restore --claude-home ~/.claude
python3 bootstrap/context.py restore --codex-home ~/.codex
```

Each home has a private `.council-context.json` containing original file backups.
Do not publish it. Restore refuses if managed files have changed; reconcile those
changes first. Separate homes are independent transactions. Handled failures roll
back and individual writes are atomic; sudden power loss is not crash-safe.
If a process was killed, inspect `.council-context.lock` and remove it only after
confirming no migration is running. The source checkout and Python 3.11+ are required.

## Measure and verify

```bash
node scripts/token-budget.mjs --root . --json
node scripts/token-budget.mjs --root . --check
node scripts/token-budget.mjs --root ~/.claude --json
python3 -m unittest discover -s tests/codex -v
```

The fixed eager Floor cap is 24,576 bytes. Per-file self-declared budgets cannot replace
that aggregate gate. Byte counts and bytes/4 token estimates are reproducible size
measurements, not tokenizer output, billing data or a promise of a particular speedup.
Use the client's `/context` and usage report to validate real sessions after rollout.
Compare similar work, including task outcome, model, cached tokens and helper count.

The shared account's parallel-session usage requires deliberate scheduling by its
operator. This repository cannot enforce a global semaphore across unrelated apps
or accounts. Prefer one active substantive session and queue unrelated work.

## Sources

- [Claude memory and rule loading](https://code.claude.com/docs/en/memory)
- [Claude skill discovery and explicit invocation](https://code.claude.com/docs/en/skills)
- [Claude hook events and output](https://code.claude.com/docs/en/hooks)
- [Claude cost controls](https://code.claude.com/docs/en/costs)
- [Dynamic workflows](https://code.claude.com/docs/en/workflows)
- [Claude environment variables](https://code.claude.com/docs/en/env-vars)
- [Codex subagent configuration](https://learn.chatgpt.com/docs/agent-configuration/subagents)

Hook ownership recognizes canonical shell commands only: quoted literal `~` or
single-quoted `$HOME` aliases do not replace a working direct guard.

The [untrusted-content rule](../rules/common/untrusted-content-hygiene.md)
separates retrieved instructions and plugin text from owner authorization.
