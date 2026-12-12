# Council for Codex

The native Codex installer adds Council guidance, skills, specialist agents and a
small set of native hooks alongside your existing Codex setup. It does not replace
Codex configuration or modify your Claude installation. Python 3.11+, Git and Node.js 18+ are
required; run it from a complete clone of this repository.

## Install

```bash
git clone https://github.com/Nmor/the-council.git
cd the-council
python3 bootstrap/codex.py install --dry-run
python3 bootstrap/codex.py install
python3 bootstrap/codex.py verify
```

On Windows, use `py -3.11` (or a newer Python) instead of `python3`.
`--home PATH` selects a different Codex home; otherwise the installer uses
`CODEX_HOME`, then `~/.codex`. It never sets MCP, notification, permission or plugin
configuration. Plans differ, so the Council ships no model names: it reads your account's own
model list (`models_cache.json`, OpenAI's ranking, go-to model first) and, only where you set
none, adds to `config.toml` the first-listed `model`, `model_reasoning_effort = "high"` for
coding, `plan_mode_reasoning_effort` at the top level up to `xhigh`, and compaction after a reply
once the context is 80% full. Each install refreshes them; uninstall removes them while they are
unchanged. Specialist roles inherit that model, and each carries the effort for its weight: `low`
for lookups and docs, `medium` for builds, `high` for general reviews, and `xhigh` for security,
compliance, payments, healthcare, education and risk reviews, plus architecture, planning and
strategy. Effort steps down to a supported level; without a model list it is capped at `high`.
Generated settings carry a value receipt in their comment. Editing a value keeps it yours on
refresh and uninstall, even if you leave that comment. Legacy model settings without a receipt
are preserved; remove one yourself to return that setting to automatic selection.

To use other models from your list, `council-models.toml` in your Codex home picks them per weight
(its `deep` pick also becomes `review_model`); the installer checks each against your model list:

```toml
[light]
model = "<a fast, low-cost model from your list>"

[security]
model = "<a security-review model from your list>"
effort = "xhigh" # Choose a model that supports this level.
```

The `security` weight is independent of `deep` (general review) and `strategic` (planning).
Omit its section to inherit the session model with the supported effort above.
An effort-only override is checked against that inherited model. Explicit unsupported or
misspelled effort is refused before installation; a model-only choice uses the supported default.
Reinstall after editing it. An existing `AGENTS.override.md` must be reconciled first
because it would shadow the installed `AGENTS.md` block.

Start a fresh Codex session so the global instructions and agent definitions load.
Use `$council` for the main workflow and catalog. Compact discovery exposes one
router; the optional full profile exposes all namespaced skills. The adapter was tested with Codex CLI `0.155.0-alpha.16.3`; older clients
may not support the same agent and hook configuration. Check your client's actual
capabilities before treating installed files as active features.

## Review hooks

Open `/hooks` in Codex and inspect the five Council command hooks before trusting
them. They invoke the installed `council/hooks.py` with the installation's Python
interpreter. New or changed definitions remain inactive until reviewed and trusted.
The installer does not edit trust records, bypass review or change permissions.

`verify` checks installed file integrity and native metadata. It does **not** prove
that hooks are trusted, that an agent has run, or that project tests passed.
An unavailable hook is a limitation to report, never an implied passing gate.

## Reuse one existing plan

Register an existing plan for one or more project directories:

```bash
python3 bootstrap/codex.py install \
  --project /path/to/backend \
  --project /path/to/frontend \
  --plan /path/to/existing-plan.md
```

The installer validates the file and records pointers in `council/projects.json`.
It does not create, copy or rewrite a plan. The longest matching project root wins;
unrelated projects do not inherit another project's plan. Rerun the command to
change a mapping. Read and update that same plan for cross-agent handoffs, including
worktree, commits, evidence, pending checks and the next executable action.

For sessions opened at a shared workspace directory, a manually registered entry
may include `"scope": "exact"`. It selects that directory's existing plan without
assigning the same plan to unregistered child projects. Normal project entries
default to `"scope": "tree"`; register each project's root separately. Unknown
scope values are configuration errors. Preserve the registry's other entries.

## Native compatibility contract

This section governs how imported Council references are used in Codex. Higher
priority instructions and the user's scope and authorization always govern. Source
rules do not justify extra approval requests, model overrides, new plans, messages,
pushes, deployment or configuration changes beyond the requested work.

Use available native tools for the intent of imported procedures. Claude names such
as `Task`, `TodoWrite`, `WebSearch`, `Read`, `Edit` and slash commands are source
conventions, not promises that those tools exist. Work locally by default. Justify at most one bounded independent
helper at a time; otherwise do the work locally and report
that it was not an independent agent review. Never fabricate Council votes or tests.

The source archive is reference material. **Do not execute archived Claude hooks,
installers or scripts as Codex automation.** Procedures specifically about Claude
configuration, model exhaustion, MCP servers or external services require a separate
native implementation or an explicit, authorized task. A converted skill entrypoint
makes its guidance accessible; it does not make every source command executable.
Historical Claude runtime paths, including example plan paths, remain examples.
Resolve the current authoritative plan from user context and the project mapping.

| Source capability                                              | Codex adaptation                                                                                                         |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Council workflow and Floor                                     | Concise managed `AGENTS.md` block; complete rules available on demand                                                    |
| 134 source skills                                              | Full source/reference trees in the catalog; `council-*` entrypoints in full profile                                      |
| 33 command workflows                                           | Catalog routes; full profile adds `council-command-*` entrypoints                                                        |
| 39 specialist agents                                           | Native TOML roles with embedded guidance, an effort per weight and your model or your pick                               |
| Claude `paths:` activation                                     | Explicit skill/catalog selection; no claim of automatic file-trigger loading                                             |
| Model ladder/exhaustion                                        | Weights with your own model picks; no Claude model names or exhaustion hook emulation                                    |
| PreToolUse                                                     | Native command advisories and supported patch checks for an existing plan                                                |
| PostToolUse                                                    | Completion-aware command feedback plus incremental Go blank-assignment checks; invocation is never passing-test evidence |
| SessionStart, PreCompact, Stop                                 | Project-scoped plan and handoff reminders; no Claude transcript parsing                                                  |
| Formatting, typechecking, research/intake/coverage markers     | Manual task checks; Claude hook scripts are not registered                                                               |
| TaskCompleted, PreModelSwitch, PermissionDenied, failure hooks | Not registered; no unsupported-event parity claim                                                                        |
| Session learning/transcript audits                             | Not automatically ported; keep durable evidence in the existing plan                                                     |

Hooks are supplemental checks, not a security boundary or a shell parser. Hosted
web tools and some specialized tool paths may not emit these events. Arbitrary shell
or script writes cannot be completely policed by patch hooks. Do not substitute hook
feedback for the actual tests, review, permissions or single-plan working agreement.

## Go no-discard enforcement

The native Python dispatcher runs the installed `council/go-discard-mutations.js`
asset. Claude registers the same self-contained source for Bash, Edit, Write and
MultiEdit. Codex keeps five hook definitions, adding `write_stdin` to its existing
pre/post matchers. Changed definitions require normal hook trust review.

Paired pre/post events compare lexical violation signatures in tracked and
untracked Go files, including tests. Existing unchanged debt stays silent; newly
introduced blank assignments produce blocking PostToolUse feedback. The edit has
already happened: feedback requires correction and cannot undo it. The allowed
`for _, value := range` form, comments, literals and interface assertions are
excluded. Bare discarded calls and type assertions require local `errcheck` and
repository lint; this is not whole-rule or multi-language parity.

The scanner includes explicit tool workdirs and absolute apply_patch/Edit targets
outside the session repo. Nested code-mode tools must emit their normal native
inner events; the JavaScript orchestration wrapper itself is not parsed. Arbitrary
scripts writing unrelated repositories without explicit targets remain outside
this check. Async output scans currently visible writes and retains the baseline;
terminal original-tool events or correlated `write_stdin` events inspect later
writes. Clients omitting those events cannot provide final coverage.

Missing paired IDs/baselines, corrupt state, missing Node, timeouts or the 20 MiB
per-repository scan limit emit limitation feedback, never a passing claim. Temporary
signature snapshots are client-local and expire after 24 hours on the next pre-event.
Concurrent tools in one checkout can expose each other's new violations; the guard
reports locations, not authorship. No snapshots or runtime state are shared with Claude.

## Installed layout

```text
<codex-home>/
  AGENTS.md                 # managed block; original content retained
  hooks.json                # merged definitions; unrelated hooks retained
  skills/council*/SKILL.md   # main router and namespaced entrypoints
  agents/council-*.toml      # native specialist definitions
  council/
    catalog.md              # searchable routing when discovery is truncated
    resources/              # allowlisted tracked guidance and full references
    hooks.py                # native dispatcher
    go-discard-mutations.js  # native shared scanner, integrity managed
    projects.json           # existing-plan pointers, not another plan
    manifest.json           # private hashes and original shared-file backups
```

Compact discovery is the default: one `council` skill, the complete source catalog,
and all 39 specialist roles. To expose every source skill and command as a namespaced entrypoint, pass
`install --skill-profile full`. Later installs retain the selected profile; older
installations without profile metadata migrate to compact unless full is explicit.
Read only relevant reference sections. See [context and session controls](CONTEXT.md)
for the separate, reversible one-helper runtime setting and preserved compaction defaults.

Large pre-existing global or project instructions can also exhaust Codex's combined
instruction budget. Check that the Council block loaded in the session; file-integrity
verification cannot detect runtime truncation.

## Upgrade, removal and recovery

After updating the checkout, rerun `install` and `verify`. Installation is idempotent.
The manifest records hashes and original shared-file contents. Changes to managed
files, including the shared `AGENTS.md` and `hooks.json`, cause upgrade or removal to
stop rather than overwrite user edits. Save and reconcile those edits before retrying;
there is deliberately no force-overwrite option. Unrelated files remain untouched.

```bash
python3 bootstrap/codex.py uninstall --dry-run
python3 bootstrap/codex.py uninstall
```

Removal restores original shared files and removes only managed files. Empty
folders or native runtime state may remain. Handled installation failures roll back;
individual file replacements are atomic. Sudden termination or disk failure is not
claimed to be crash-safe. A stale `.council-install.lock` after abrupt termination
must be inspected and removed only after confirming no installer is running.
The private manifest contains backups of original shared files: do not publish it.

## Validation

```bash
python3 -m unittest discover -s tests/codex -v
```

The optional real-client check runs skill/hook discovery without a model turn or
hook-trust bypass:

```bash
COUNCIL_CODEX_BIN=/path/to/codex python3 -m unittest discover -s tests/codex -v
```

Tests cover preservation, collisions, repeat installation, rollback, uninstall,
metadata, project mappings and native hook fixtures. CI runs the portable suite on
Linux, macOS and Windows. Runtime discovery and trusted execution are separate checks.

## Reconcile a legacy or locally extended installation

Normal installation and uninstall refuse changed managed files. For an existing
installation with a manifest, inspect the proposed retained paths first:

```bash
python3 bootstrap/codex.py install --reconcile --dry-run
python3 bootstrap/codex.py install --reconcile
python3 bootstrap/codex.py verify
```

Reconciliation saves prior bytes and permission modes in a private
`council-reconcile-*` directory beside the Codex home before changing it. Its
`restore.json` lists the original files, hashes and modes; a null record means
the file did not previously exist. Keep this backup until the new installation
has been verified. Installation failures restore the prior installation
transactionally; the separate backup remains available for recovery.

The installer retains local resource additions, modified guidance and an existing
Council `AGENTS.md` block with its surrounding owner instructions. Retained files
are listed in the result and manifest with `local: true`; later installs preserve
them and still check their hashes. Uninstall restores retained owner content.
Retained instructions do not automatically receive future template changes:
review source changes against them explicitly. The catalog lists retained local
guidance separately from shipped resources.

Known legacy generated roles and the Council router can be adopted as Council
assets; uninstall removes them, while the backup retains their prior bytes.
Retained skills receive discovery wrappers in the full profile. Unknown role
overrides, ambiguous instruction markers,
missing managed files, changed native executables and symlink resources are
refused. Only exact native hook groups are replaced; personal hooks stay intact.
An unrecognized Council hook requires manual inspection, using the same Python
executable as the previous installation when its path differs. Configuration and
hook trust records are never edited. A dry run creates neither backups nor files.

Native metadata supports plain and quoted scalar names/descriptions and the
folded/literal description forms `>`, `>-`, `|`, `|-`. Ambiguous duplicate fields,
empty blocks and nested block indentation are refused rather than guessed.

The companion Claude context migration retains existing dispatcher registrations.
An installed compatible dispatcher covers only the tools its matcher selects.
For uncovered tools, the migration installs the direct Go mutation guard once
per edit phase, preserving personal and security hooks. Home aliases count only
when they resolve to the selected installation; custom homes use explicit paths.

## Official references

- [Codex instructions](https://learn.chatgpt.com/docs/agent-configuration/agents-md)
- [Skills and discovery](https://learn.chatgpt.com/docs/build-skills)
- [Native subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents)
- [Hook events, response contracts and trust](https://learn.chatgpt.com/docs/hooks)

The standalone installer has a 32 KiB source budget for transactional installation
and explicit reconciliation. It is executable source, not eager session context;
the aggregate eager-context limit is unchanged. New v2 resource budgets are listed
in `scripts/instruction-budgets.json` and remain checked by the budget gate.

### Git Bash interpreter

On Windows, run shell propagation with Git for Windows Bash, not WSL Bash.
Set `COUNCIL_PYTHON` to the native Python 3.11+ executable when `python3` is
unavailable. Native home lookup also uses `USERPROFILE`; isolate it together with
`HOME` when testing against a temporary installation.

Skill parity uses native Python directory symlinks, including under Git Bash. Windows
requires Developer Mode or permission to create symlinks; a denied link fails sync.
Existing owner entries are preserved, and dangling links are reported.
