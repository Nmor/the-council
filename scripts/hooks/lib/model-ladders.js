// Size budget: 6 KB. Check: wc -c; gate: token-budget.mjs --check.
"use strict";

// Which ladder a spawn climbs (model-tier-selection.md): its declared type first; for a general-purpose spawn,
// its task. Used by model-ladder-gate.js.

// Ladders, from model-tier-selection.md. Best first, floor last.
// `fable` appears in exactly one ladder by design — reserving it for the work where
// first-shot correctness offsets the premium is what stops it inflating routine cost.
const LADDERS = new Map(
  Object.entries({
    "strategic-deep-reasoning": ["fable", "opus", "sonnet"],
    "security-and-regulated-review": ["opus", "sonnet"], // fable EXCLUDED: its classifiers refuse cyber work
    "deep-review-general": ["opus", "sonnet"],
    "standard-review": ["opus", "sonnet"],
    "general-task": ["sonnet", "opus"],
    "mechanical-build-fix": ["sonnet", "haiku"],
    "search-explore": ["haiku", "sonnet"],
    "doc-codemap": ["haiku", "sonnet"],
  }),
);

// The effort each ladder's work runs at (Anthropic's guidance: low for lookups and simple subagents, high as the
// quality-to-tokens sweet spot, xhigh where correctness outweighs cost, Fable 5.2 starting at high). The agent files
// declare the same value in their frontmatter, so it applies with no step at spawn time; built-in spawns are told it.
const EFFORT = new Map(
  Object.entries({
    "strategic-deep-reasoning": "high",
    "security-and-regulated-review": "xhigh",
    "deep-review-general": "high",
    "standard-review": "high",
    "general-task": "medium",
    "mechanical-build-fix": "medium",
    "search-explore": "low",
    "doc-codemap": "low",
  }),
);

// Role resolution is by subagent_type, a declared fact about the spawn. Plans, designs and strategy are done once
// and every later step builds on them, so these roles always take the strategic ladder: they are spawned rarely,
// and the premium is small next to reworking a weak plan.
const BY_AGENT = new Map(
  Object.entries({
    architect: "strategic-deep-reasoning",
    planner: "strategic-deep-reasoning",
    "strategy-reviewer": "strategic-deep-reasoning",

    "security-reviewer": "security-and-regulated-review",
    "compliance-reviewer": "security-and-regulated-review",
    "payments-reviewer": "security-and-regulated-review",
    "health-reviewer": "security-and-regulated-review",
    "education-reviewer": "security-and-regulated-review",
    "risk-reviewer": "security-and-regulated-review",

    "code-reviewer": "deep-review-general",
    "database-reviewer": "deep-review-general",
    "ai-ethics-reviewer": "deep-review-general",

    "go-reviewer": "standard-review",
    "python-reviewer": "standard-review",
    "java-reviewer": "standard-review",
    "mobile-reviewer": "standard-review",
    "ux-reviewer": "standard-review",
    "accessibility-reviewer": "standard-review",

    "build-error-resolver": "mechanical-build-fix",
    "go-build-resolver": "mechanical-build-fix",
    "python-build-resolver": "mechanical-build-fix",
    "rust-build-resolver": "mechanical-build-fix",
    "java-build-resolver": "mechanical-build-fix",
    "dotnet-build-resolver": "mechanical-build-fix",
    "ruby-build-resolver": "mechanical-build-fix",
    "php-build-resolver": "mechanical-build-fix",
    "swift-build-resolver": "mechanical-build-fix",
    "refactor-cleaner": "mechanical-build-fix",

    Explore: "search-explore",

    "doc-updater": "doc-codemap",
  }),
);

// A general-purpose spawn is whatever its task is. Research, review, design, planning and decisions keep the
// session model: a cheaper one there spends quality, which efficiency may not. A lookup climbs the search ladder;
// anything else sonnet's. Both patterns are wide on purpose, the first wins: a doubtful task keeps the session model.
const KEEPS_SESSION =
  /\b(research\w*|report\w*|synthes\w*|review\w*|audit\w*|design\w*|architect\w*|plan\w*|root cause|investigat\w*|decid\w*|decision\w*|recommend\w*|judg\w*|security|threat\w*)\b/i;
const LOOKUP =
  /\b(find|search\w*|grep|locate|list|look ?up|where (?:is|are|does|do)|which files?|map (?:the|out)|read[- ]only)\b/i;

function roleFor(input) {
  const type = String(input.subagent_type || "").trim() || "general-purpose"; // the Agent tool's own default
  const text = `${input.description || ""} ${input.prompt || ""}`;
  if (type === "general-purpose") {
    if (KEEPS_SESSION.test(text)) return null;
    return LOOKUP.test(text) ? "search-explore" : "general-task";
  }
  return BY_AGENT.get(type) || null;
}

module.exports = { LADDERS, EFFORT, BY_AGENT, roleFor };
