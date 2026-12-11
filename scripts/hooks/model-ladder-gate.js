#!/usr/bin/env node
// Size budget: 12 KB. Check: wc -c; gate: token-budget.mjs --check.
"use strict";

// Model-ladder enforcement, on BOTH ends of the ladder.
//
//   PreModelSwitch     — blocks a switch to Fable during security/regulated work (unchanged).
//   PreToolUse(Agent)  — resolves the spawn's role to its ladder and the model that ladder
//                        picks on THIS install, minus any tier that has hit its plan limit
//                        (lib/model-exhaustion.js). A built-in spawn (general-purpose, Explore)
//                        that names no model where its ladder is cheaper is refused with the
//                        model to pass; one that asked for an exhausted tier is refused with the
//                        rung to use instead; one that named a model is told, not overruled.
//
// WHY BUILT-IN SPAWNS ARE REFUSED. One without a model runs on the session's, the costliest,
// and general-purpose spawns alone were over a third of the account's usage while the advice
// went unread. Setting the model here would need `updatedInput` with "allow", and "allow" also
// skips the permission check (code.claude.com/docs/en/hooks, read 2026-12-11), so the caller
// passes it: one more call. The Council's own agents carry theirs in their files. Quality
// decides where the line falls: research, review, design and decisions keep the session model
// (lib/model-ladders.js). Fable stays out of the security ladder: its classifiers refuse cyber work.
//
// CLAUDE_MODEL_LADDER=off disables. =advise only says which model. Otherwise it also refuses, with the model and
// effort to pass, a built-in spawn without a model on a cheaper ladder and a strategic spawn that would run below its
// ladder's best (=strict, kept as a name, behaves the same).

const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { homedir } = require("node:os");
const exhaustion = require("./lib/model-exhaustion");
const { LADDERS, EFFORT, roleFor } = require("./lib/model-ladders");

// Ladders whose first rung costs less than the session model a spawn without one would inherit.
const CHEAPER = new Set([
  "search-explore",
  "general-task",
  "mechanical-build-fix",
  "doc-codemap",
]);
// The agent types Claude Code builds in, which have no file to name a model ("" is general-purpose).
const BUILT_IN = ["", "general-purpose", "Explore"];

const SECURITY =
  /\b(security|vulnerab|exploit|cve|owasp|auth|credential|secret|pci|hipaa|gdpr|compliance|sanction|aml|kyc)\b/i;

// What this install can field: CLAUDE_MODEL_AVAILABILITY (comma-separated), else ~/.claude/.local/model-availability,
// each an operator pinning a known set; else detected from the plan.
function available() {
  const env = String(process.env.CLAUDE_MODEL_AVAILABILITY || "").trim();
  if (env) {
    const models = env
      .split(",")
      .map((m) => m.trim().toLowerCase())
      .filter(Boolean);
    if (models.length) return models;
  }
  try {
    const raw = readFileSync(
      join(homedir(), ".claude", ".local", "model-availability"),
      "utf8",
    );
    const models = raw
      .split("\n")
      .map((l) => l.split("#", 1)[0].trim().toLowerCase())
      .filter(Boolean);
    if (models.length) return models;
  } catch (error) {
    // Absent is a valid install state: the documented default follows. Anything else is said.
    if (error.code !== "ENOENT")
      process.stderr.write(
        `[model-ladder] model-availability unread: ${error.code}\n`,
      );
  }
  return ["opus", "sonnet", "haiku", ...offered()]; // the paid plans' models, plus what this plan adds
}

// The models this plan adds beyond the paid plans' three, as Claude Code caches them for its /model picker
// (~/.claude.json additionalModelOptionsCache). Undocumented, so anything unreadable means none: the default
// stays the safe one, since a spawn on a model the plan lacks fails.
function offered() {
  try {
    const cache = JSON.parse(readFileSync(join(homedir(), ".claude.json"), "utf8")).additionalModelOptionsCache;
    const ids = Array.isArray(cache) ? cache.map((option) => String(option?.value || "")) : [];
    return ids.some((id) => id.startsWith("claude-fable")) ? ["fable"] : [];
  } catch (error) {
    if (error.code !== "ENOENT") process.stderr.write(`[model-ladder] plan's models unread: ${error.code || error.name}\n`);
    return [];
  }
}

// The model a Council agent's own file names, which a spawn passing none runs on. Read from the agents directory of
// the install this hook belongs to, so it is the file that spawn will use; a name outside the pattern reads nothing.
function declared(type) {
  const name = String(type || "").trim();
  if (!/^[a-z0-9-]+$/.test(name)) return "";
  try {
    const text = readFileSync(join(__dirname, "..", "..", "agents", `${name}.md`), "utf8");
    return text.match(/^model:\s*(\S+)\s*$/m)?.[1] || "";
  } catch (error) {
    if (error.code !== "ENOENT") process.stderr.write(`[model-ladder] ${name} definition unread: ${error.code}\n`);
    return "";
  }
}

const resolve = (ladder, have) => ladder.find((m) => have.includes(m)) || null;

// Capability order, weakest first. Used only to fall UP past an exhausted rung.
const CAPABILITY = ["haiku", "sonnet", "opus", "fable"];

// The ladder's pick once tiers that hit a plan limit are taken out. Per
// model-tier-selection.md an unavailable rung falls UP to the nearest more capable model, so
// an outage costs money rather than quality; only when nothing above is left does it walk
// down the ladder. Fable never enters the security ladder this way either.
function pick(role, have, gone) {
  const ladder = LADDERS.get(role);
  const planned = resolve(ladder, have);
  if (!planned || !gone.includes(planned)) return planned;
  const usable = have.filter((m) => !gone.includes(m));
  const up = CAPABILITY.slice(CAPABILITY.indexOf(planned) + 1).find(
    (m) =>
      usable.includes(m) &&
      !(m === "fable" && role === "security-and-regulated-review"),
  );
  return (
    up ||
    ladder.slice(ladder.indexOf(planned) + 1).find((m) => usable.includes(m)) ||
    null
  );
}

function emit(obj) {
  process.stdout.write(JSON.stringify(obj));
  process.exit(0);
}

let data = "";
process.stdin.on("data", (c) => {
  data += c;
});
function ladderAdvice(input, role, best, asked, gone) {
  const ladder = LADDERS.get(role).join(" -> ");
  const outage = gone.length ? ` (plan limit reached: ${gone.join(", ")})` : "";
  if (asked) {
    return (
      `${input.subagent_type} resolves to the ${role} ladder [${ladder}]; the best model ` +
      `available on this install is "${best}"${outage}, not "${asked}".`
    );
  }
  // A built-in agent has no file to name a model, so without one it runs on the session's.
  const fallback = BUILT_IN.includes(String(input.subagent_type || "").trim())
    ? "No model was passed, so this spawn inherits the session model instead of the ladder's choice."
    : "No model was passed: the agent's own file names it, or the session's is used.";
  return (
    `${input.subagent_type || "general-purpose"} resolves to the ${role} ladder [${ladder}]; on this install ` +
    `that is model: "${best}"${outage}. ${fallback}`
  );
}

function routeInput(input, mode) {
  if (input.tool_name !== "Agent" && input.tool_name !== "Task") {
    return;
  }
  const ti = input.tool_input || {};
  const role = roleFor(ti);
  if (!role) process.exit(0); // an agent type with no declared ladder is not ours to route

  const have = available();
  const gone = exhaustion.exhausted();
  const best = pick(role, have, gone);
  if (!best) process.exit(0); // no rung of this ladder is available here; nothing to say
  const asked = String(ti.model || "")
    .trim()
    .toLowerCase();

  // A tier that hit its plan limit fails every spawn until the window resets, and Claude
  // Code's own fallback skips limit errors. Refusing here, with the rung to use instead, is
  // what makes the switch automatic: the Council re-spawns on the named model.
  const askedTier = exhaustion.tierOf(asked);
  if (askedTier && gone.includes(askedTier)) {
    emit({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          `"${asked}" has hit its plan limit on this account, so this spawn would fail. ` +
          `Re-spawn with model: "${best}", the next available rung of the ${role} ladder. ` +
          "Say so in the reply: the work is running on a different model than planned.",
      },
    });
  }

  // The one unambiguous policy violation: Fable on the security/regulated ladder.
  if (asked === "fable" && role === "security-and-regulated-review") {
    emit({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          "model-tier-selection.md excludes Fable from the security-and-regulated-review " +
          "ladder: its classifiers refuse cyber work, so this spawn buys a refusal, not " +
          `capability. Use model: "${best}".`,
      },
    });
  }

  if (asked === best) process.exit(0); // already on the right rung

  const line = ladderAdvice(ti, role, best, asked, gone);

  // A built-in spawn naming no model where its ladder is cheaper: refused with the model to pass (see the header).
  const builtIn = BUILT_IN.includes(String(ti.subagent_type || "").trim());
  if (builtIn && !asked && CHEAPER.has(role) && mode !== "advise") {
    emit({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          `${line} Re-spawn it with model: "${best}", effort: "${EFFORT.get(role)}". A task that needs the ` +
          "session's own model (research, review, design, a decision) passes that model instead.",
      },
    });
  }

  // A strategic spawn that would run below its ladder's best, on the model it passed or else the one its agent file
  // names, is refused with the model and effort to pass: a plan or a design is done once, and that rung is the
  // entire reason the ladder exists.
  if (role === "strategic-deep-reasoning" && mode !== "advise" && (asked || declared(ti.subagent_type)) !== best) {
    emit({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: `${line} Re-spawn with model: "${best}", effort: "${EFFORT.get(role)}".`,
      },
    });
  }

  emit({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      additionalContext: `[model-ladder] ${line}`,
    },
  });
}

function routeSwitch(input) {
  // ---- PreModelSwitch: the DENY half, unchanged in behaviour ----
  const target = String(input.to_model || input.model || "").toLowerCase();
  if (!target.includes("fable")) process.exit(0);

  // Only the session's own signals — never a network call, which would put a hook on the
  // critical path of every model switch.
  const haystack = [input.prompt, input.reason, input.transcript_excerpt]
    .filter(Boolean)
    .join(" ");
  if (!SECURITY.test(haystack)) process.exit(0);

  process.stderr.write(
    "[model-ladder] BLOCKED: switch to Fable during security/regulated work. " +
      "model-tier-selection.md excludes Fable from the security-and-regulated-review " +
      "ladder: its classifiers refuse cyber work, so the switch buys a refusal, not " +
      "capability. Use opus (or mythos where provisioned).\n",
  );
  process.exit(2); // blocking: this is a policy violation, not advice
}

process.stdin.on("end", () => {
  const mode = (process.env.CLAUDE_MODEL_LADDER || "on").toLowerCase();
  if (mode === "off") return;
  let input;
  try {
    input = JSON.parse(data || "{}");
  } catch {
    return;
  }
  routeInput(input, mode);
  routeSwitch(input);
});
